"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { cachedLookup, lookupCompany } from "@/lib/company-registry";
import { isValidSiret, normalizeSiret } from "@/lib/company-registry/siret";
import { getConfig, type Config } from "@/lib/config";
import { getServerEnv } from "@/lib/env";
import { closeAllGarageSessions, closeGarageSession, consumeLoginToken, CAN_SIGN_IN, openGarageSession, sendLoginLink } from "@/lib/garages/auth";
import { evaluateEligibility } from "@/lib/garages/eligibility";
import { locateGarage } from "@/lib/garages/location";
import { parseProfileForm, type ProfileErrors } from "@/lib/garages/profile";
import { loadProfileOptions, PROFILE_LISTS, type ProfileList } from "@/lib/garages/profile-options";
import { saveGarageProfile } from "@/lib/garages/profile-repository";
import { createGarage, findGarageByEmail, garageExists, getGarage } from "@/lib/garages/repository";
import { requireGarage } from "@/lib/garages/auth";
import { clientIp } from "@/lib/http/client-ip";
import { consumeRateLimit } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/text/email";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};

type LimitedAction = "lookup" | "signup" | "login";

/** Limite par adresse IP (paramètres garage.<action>_limit_*) ; renvoie la fenêtre en minutes si elle est atteinte. */
async function rateLimited(action: LimitedAction, config: Config): Promise<number | null> {
  const [limit, windowMinutes] = await Promise.all([
    config.getSetting(`garage.${action}_limit_per_ip`),
    config.getSetting(`garage.${action}_limit_window_minutes`),
  ]);
  const allowed = await consumeRateLimit(
    { action: `garage.${action}`, limit, windowMinutes },
    clientIp(await headers(), getServerEnv().CLIENT_IP_HEADER),
  );
  return allowed ? null : windowMinutes;
}

const defaultCountry = (config: Config) => config.getSetting("platform.default_country");

export interface LookupState {
  error?: "invalidSiret" | "rateLimited" | "registryUnavailable";
  retryMinutes?: number;
  siret?: string;
}

/** Étape 1 : SIRET → registre des entreprises (avec cache), puis étape 2 préremplie. */
export async function lookupSiretAction(_previous: LookupState, form: FormData): Promise<LookupState> {
  const locale = await getLocale();
  const raw = field(form, "siret");
  const siret = normalizeSiret(raw);
  if (!isValidSiret(siret)) return { error: "invalidSiret", siret: raw };
  // Une seule instance de configuration pour toute l'action (paramètres lus une fois).
  const config = getConfig();
  const [retryMinutes, country] = await Promise.all([rateLimited("lookup", config), defaultCountry(config)]);
  if (retryMinutes !== null) return { error: "rateLimited", retryMinutes, siret: raw };

  if (!(await garageExists(country, siret))) {
    const result = await lookupCompany(country, siret, config);
    if (result.status === "unavailable") return { error: "registryUnavailable", siret: raw };
  }
  return redirect({ href: { pathname: "/garage/signup/details", query: { siret } }, locale });
}

export type SignupField = "name" | "email" | "terms" | "address" | "postalCode" | "city";

export interface SignupState {
  error?: "rateLimited" | "lookupExpired" | "alreadyRegistered" | "emailTaken";
  retryMinutes?: number;
  fieldErrors?: Partial<Record<SignupField, "required" | "tooLong" | "invalid">>;
  values?: Record<string, string>;
}

/**
 * Étape 2 : création du garage. Statut « validé » si les contrôles automatiques passent (établissement et entreprise
 * actifs, code d'activité autorisé), sinon « à vérifier » (F9). Puis envoi du lien de connexion par e-mail.
 */
export async function signupAction(_previous: SignupState, form: FormData): Promise<SignupState> {
  const locale = await getLocale();
  const values = Object.fromEntries(
    ["siret", "name", "email", "address", "postalCode", "city"].map((name) => [name, field(form, name)]),
  );
  const config = getConfig();
  const [retryMinutes, country] = await Promise.all([rateLimited("signup", config), defaultCountry(config)]);
  if (retryMinutes !== null) return { error: "rateLimited", retryMinutes, values };

  const siret = normalizeSiret(values.siret ?? "");
  const lookup = isValidSiret(siret) ? await cachedLookup(country, siret, config) : null;
  if (!lookup || lookup.status === "unavailable") return { error: "lookupExpired", values };
  if (await garageExists(country, siret)) return { error: "alreadyRegistered", values };

  const [maxLength, termsVersion, allowedCodes] = await Promise.all([
    config.getSetting("garage.text_max_length"),
    config.getSetting("garage.terms_version"),
    config.getSetting("garage.allowed_activity_codes", country),
  ]);
  const record = lookup.status === "found" ? lookup.record : null;
  const fieldErrors: SignupState["fieldErrors"] = {};
  const textFields: SignupField[] = record ? ["name"] : ["name", "address", "postalCode", "city"];
  for (const name of textFields) {
    const value = values[name] ?? "";
    if (!value) fieldErrors[name] = "required";
    else if (value.length > maxLength) fieldErrors[name] = "tooLong";
  }
  const email = normalizeEmail(values.email ?? "");
  if (!z.email().safeParse(email).success) fieldErrors.email = values.email ? "invalid" : "required";
  if (form.get("terms") !== "on") fieldErrors.terms = "required";
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors, values };
  if (await findGarageByEmail(email)) return { error: "emailTaken", values };

  const eligibility = evaluateEligibility(record, allowedCodes);
  let garageId: number;
  try {
    garageId = await createGarage({
      countryCode: country,
      registryId: siret,
      name: values.name!,
      email,
      language: locale,
      termsVersion,
      record,
      manualAddress: record
        ? undefined
        : { address: values.address!, postalCode: values.postalCode!, city: values.city! },
      eligibility,
    });
  } catch (error) {
    // Inscription simultanée (contraintes d'unicité SIRET ou e-mail) ; toute autre erreur remonte.
    if (await garageExists(country, siret)) return { error: "alreadyRegistered", values };
    if (await findGarageByEmail(email)) return { error: "emailTaken", values };
    throw error;
  }
  // Coordonnées GPS (géocodage de l'adresse) : un échec n'empêche pas l'inscription, on réessaiera (profil).
  await locateGarage(garageId).catch(() => "unavailable");
  await sendLoginLink(garageId, email, locale);
  return redirect({ href: { pathname: "/garage/signup/sent", query: { status: eligibility.status } }, locale });
}

export interface LoginLinkState {
  error?: "rateLimited" | "invalidEmail";
  retryMinutes?: number;
  email?: string;
}

/** Demande d'un lien de connexion. Réponse identique que l'adresse soit connue ou non. */
export async function requestLoginLinkAction(_previous: LoginLinkState, form: FormData): Promise<LoginLinkState> {
  const locale = await getLocale();
  const email = normalizeEmail(field(form, "email"));
  if (!z.email().safeParse(email).success) return { error: "invalidEmail", email };
  const retryMinutes = await rateLimited("login", getConfig());
  if (retryMinutes !== null) return { error: "rateLimited", retryMinutes, email };

  const garage = await findGarageByEmail(email);
  if (garage && (CAN_SIGN_IN as readonly string[]).includes(garage.status)) await sendLoginLink(garage.id, email, locale);
  return redirect({ href: { pathname: "/garage/login", query: { sent: "1" } }, locale });
}

/** Bouton de la page du lien : consomme le jeton et ouvre la session. */
export async function confirmLoginAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  const garageId = await consumeLoginToken(field(form, "token"));
  if (garageId === null) redirect({ href: { pathname: "/garage/auth", query: { invalid: "1" } }, locale });
  else {
    await openGarageSession(garageId);
    redirect({ href: "/garage", locale });
  }
}

export async function logoutGarageAction(): Promise<void> {
  const locale = await getLocale();
  await closeGarageSession();
  redirect({ href: "/garage/login", locale });
}

/** §9 — déconnexion de tous les appareils du garage (sessions et liens de connexion en attente). */
export async function logoutEverywhereGarageAction(): Promise<void> {
  const locale = await getLocale();
  const garageId = await requireGarage(locale);
  await closeAllGarageSessions(garageId);
  redirect({ href: { pathname: "/garage/login", query: { signedOut: "all" } }, locale });
}

export interface ProfileState {
  errors?: ProfileErrors;
  /** Saisie renvoyée après une erreur. */
  values?: { fields: Record<string, string>; lists: Record<ProfileList, string[]> };
}

/** F8 — enregistrement du profil (horaires, prestations, langues parlées, rayon d'intervention). */
export async function saveProfileAction(_previous: ProfileState, form: FormData): Promise<ProfileState> {
  const locale = await getLocale();
  const garageId = await requireGarage(locale);
  const { options } = await loadProfileOptions(locale);
  const parsed = parseProfileForm(form, options);
  if (!parsed.ok) {
    const fields = Object.fromEntries(
      [...form.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string" && !entry[0].startsWith("$")),
    );
    return {
      errors: parsed.errors,
      values: {
        fields,
        lists: Object.fromEntries(
          PROFILE_LISTS.map((name) => [name, form.getAll(name).filter((v): v is string => typeof v === "string")]),
        ) as Record<ProfileList, string[]>,
      },
    };
  }
  await saveGarageProfile(garageId, parsed.value);
  // Adresse pas encore localisée (service indisponible à l'inscription, ou introuvable) : nouvel essai, sans appel
  // inutile au service tant que la réponse « introuvable » est en cache (geocoder.cache_days).
  const garage = await getGarage(garageId);
  if (garage && (!garage.geocodedAt || garage.locationSource === null)) await locateGarage(garageId).catch(() => "unavailable");
  return redirect({ href: { pathname: "/garage/profile", query: { saved: "1" } }, locale });
}
