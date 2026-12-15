"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getDummyHash, normalizeEmail, verifyPassword } from "@/lib/admin/password";
import { consumeTotpCode } from "@/lib/admin/second-factor";
import { closeAdminSession, completeAdminSession, openPendingAdminSession, pendingAdmin, requireAdmin } from "@/lib/admin/session";
import { normalizeTotpCode } from "@/lib/admin/totp";
import { ENTRY_TYPES, parseEntryForm, type EntryFieldError, type EntryType } from "@/lib/catalog/admin-input";
import { getEntry, keyExists, listEntries, listOpenMisses, listSystems, resolveMisses, saveEntry } from "@/lib/catalog/admin-repository";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { adminUsers } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";
import { clientIp } from "@/lib/http/client-ip";
import { consumeRateLimit } from "@/lib/rate-limit";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};

export interface LoginState {
  error?: "invalid" | "rateLimited";
  retryMinutes?: number;
  email?: string;
}

/**
 * Connexion à l'administration : limite par adresse IP (paramètres admin.login_limit_*), message identique que l'e-mail
 * soit inconnu ou le mot de passe faux, et même durée de vérification (empreinte factice).
 */
export async function loginAction(_previous: LoginState, form: FormData): Promise<LoginState> {
  const locale = await getLocale();
  const email = normalizeEmail(field(form, "email"));
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : "";

  const config = getConfig();
  const [limit, windowMinutes] = await Promise.all([
    config.getSetting("admin.login_limit_per_ip"),
    config.getSetting("admin.login_limit_window_minutes"),
  ]);
  const allowed = await consumeRateLimit(
    { action: "admin.login", limit, windowMinutes },
    clientIp(await headers(), getServerEnv().CLIENT_IP_HEADER),
  );
  if (!allowed) return { error: "rateLimited", retryMinutes: windowMinutes, email };

  const [user] = await getDb()
    .select({ id: adminUsers.id, passwordHash: adminUsers.passwordHash, active: adminUsers.active })
    .from(adminUsers)
    .where(eq(adminUsers.email, email))
    .limit(1);
  const valid = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !user.active || !valid) return { error: "invalid", email };

  await openPendingAdminSession(user.id);
  return redirect({ href: "/admin/login/totp", locale });
}

export interface TotpState {
  error?: "invalid" | "rateLimited";
  retryMinutes?: number;
}

/**
 * Seconde authentification (§9) : code TOTP de l'application d'authentification, après le mot de passe. Limite par
 * compte (admin.totp_attempts_limit dans la fenêtre admin.login_limit_window_minutes), code à usage unique.
 */
export async function totpAction(_previous: TotpState, form: FormData): Promise<TotpState> {
  const locale = await getLocale();
  const admin = await pendingAdmin();
  if (!admin) return redirect({ href: "/admin/login", locale });

  const config = getConfig();
  const [limit, windowMinutes] = await Promise.all([
    config.getSetting("admin.totp_attempts_limit"),
    config.getSetting("admin.login_limit_window_minutes"),
  ]);
  const allowed = await consumeRateLimit({ action: "admin.totp", limit, windowMinutes }, `admin:${admin.id}`);
  if (!allowed) return { error: "rateLimited", retryMinutes: windowMinutes };

  const code = normalizeTotpCode(field(form, "code"));
  if (!code || !(await consumeTotpCode(admin.id, code))) return { error: "invalid" };

  await completeAdminSession(admin.id);
  return redirect({ href: "/admin", locale });
}

export async function logoutAction(): Promise<void> {
  const locale = await getLocale();
  await closeAdminSession();
  redirect({ href: "/admin/login", locale });
}

export interface EntryFormState {
  errors?: Record<string, EntryFieldError | "keyTaken">;
  /** Saisie renvoyée pour la réafficher après une erreur. */
  values?: Record<string, string | string[]>;
}

function formValues(form: FormData): Record<string, string | string[]> {
  const values: Record<string, string | string[]> = {};
  for (const name of new Set(form.keys())) {
    const all = form.getAll(name).filter((v): v is string => typeof v === "string");
    values[name] = name === "energies" ? all : (all[0] ?? "");
  }
  return values;
}

/** Règles de validation du formulaire : langues actives, paramètres, systèmes et pièces existants. */
async function entryRules(locale: string) {
  const config = getConfig();
  const [languages, labelMaxLength, maxProbableItems, systems, entries] = await Promise.all([
    config.getActiveLanguages(),
    config.getSetting("admin.label_max_length"),
    config.getSetting("admin.max_probable_items"),
    listSystems(locale),
    listEntries(locale),
  ]);
  return {
    languages: languages.map((language) => language.code),
    labelMaxLength,
    maxProbableItems,
    systemIds: systems.map((system) => system.id),
    itemIds: entries.filter((entry) => entry.type === "item").map((entry) => entry.id),
  };
}

/** Création ou modification d'une entrée du catalogue (F9). */
export async function saveEntryAction(_previous: EntryFormState, form: FormData): Promise<EntryFormState> {
  const locale = await getLocale();
  await requireAdmin(locale);

  const id = /^[1-9]\d*$/.test(field(form, "id")) ? Number(field(form, "id")) : null;
  const type = ENTRY_TYPES.find((candidate) => candidate === field(form, "type"));
  const existing = id !== null && type ? await getEntry(type, id) : null;
  if (id !== null && !existing) return { errors: { type: "typeInvalid" }, values: formValues(form) };

  const parsed = parseEntryForm(form, await entryRules(locale), existing ?? undefined);
  if (!parsed.ok) return { errors: parsed.errors, values: formValues(form) };
  if (!existing && (await keyExists(parsed.value.type, parsed.value.key))) {
    return { errors: { key: "keyTaken" }, values: formValues(form) };
  }

  const miss = field(form, "miss");
  const savedId = await saveEntry(parsed.value, existing?.id ?? null, miss || undefined);
  return redirect({ href: { pathname: `/admin/entries/${parsed.value.type}/${savedId}`, query: { saved: "1" } }, locale });
}

/** Ignore une recherche sans résultat (toutes ses occurrences ouvertes). */
export async function ignoreMissAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  await requireAdmin(locale);
  const normalized = field(form, "miss");
  if (normalized) await resolveMisses(normalized);
  redirect({ href: { pathname: "/admin/misses", query: { done: "1" } }, locale });
}

export interface AddSynonymState {
  error?: "targetInvalid" | "missResolved";
}

/** Ajoute une recherche sans résultat comme synonyme d'une entrée existante, et la marque traitée. */
export async function addSynonymFromMissAction(_previous: AddSynonymState, form: FormData): Promise<AddSynonymState> {
  const locale = await getLocale();
  await requireAdmin(locale);

  const [miss] = await listOpenMisses(1, field(form, "miss"));
  if (!miss) return { error: "missResolved" };
  const [rawType, rawId] = field(form, "target").split(":");
  const type = ENTRY_TYPES.find((candidate): candidate is EntryType => candidate === rawType);
  const entry = type && /^[1-9]\d*$/.test(rawId ?? "") ? await getEntry(type, Number(rawId)) : null;
  const languages = (await getConfig().getActiveLanguages()).map((language) => language.code);
  const language = field(form, "language");
  if (!entry || !languages.includes(language)) return { error: "targetInvalid" };

  const synonyms = { ...entry.synonyms, [language]: [...(entry.synonyms[language] ?? []), miss.example] };
  await saveEntry({ ...entry, synonyms }, entry.id, miss.normalizedQuery);
  return redirect({ href: { pathname: `/admin/entries/${entry.type}/${entry.id}`, query: { saved: "1" } }, locale });
}
