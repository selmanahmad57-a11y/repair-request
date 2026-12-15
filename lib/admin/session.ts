import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { adminSessions, adminUsers } from "@/lib/db/schema";

/** Nom du cookie de session d'administration (httpOnly, SameSite=Strict, Secure). */
export const ADMIN_SESSION_COOKIE = "admin_session";
// hardcode-ok: taille du jeton de session (256 bits aléatoires), technique
const TOKEN_BYTES = 32;
// hardcode-ok: secondes par heure
const SECONDS_PER_HOUR = 3600;
// hardcode-ok: secondes par minute
const SECONDS_PER_MINUTE = 60;

export interface Admin {
  id: number;
  email: string;
}

const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

function setSessionCookie(store: Awaited<ReturnType<typeof cookies>>, token: string, maxAgeSeconds: number) {
  store.set(ADMIN_SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: maxAgeSeconds });
}

/**
 * Après le mot de passe : ouvre une session « en attente » (cookie + empreinte, `verified_at` vide), valable
 * admin.totp_challenge_minutes, qui ne donne accès qu'à la saisie du code TOTP. Purge les sessions expirées.
 */
export async function openPendingAdminSession(adminUserId: number) {
  const minutes = await getConfig().getSetting("admin.totp_challenge_minutes");
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const db = getDb();
  await db.batch([
    db.delete(adminSessions).where(lt(adminSessions.expiresAt, sql`now()`)),
    db.insert(adminSessions).values({
      tokenHash: hashToken(token),
      adminUserId,
      expiresAt: sql`now() + make_interval(mins => ${minutes})`,
    }),
  ]);
  setSessionCookie(await cookies(), token, minutes * SECONDS_PER_MINUTE);
}

/**
 * Code TOTP validé : remplace la session en attente par une session complète, sous un nouveau jeton (le jeton vu avant
 * la seconde authentification ne vaut jamais une session complète).
 */
export async function completeAdminSession(adminUserId: number) {
  const hours = await getConfig().getSetting("admin.session_hours");
  const store = await cookies();
  const pending = store.get(ADMIN_SESSION_COOKIE)?.value;
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const db = getDb();
  await db.batch([
    db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(pending ?? ""))),
    db.insert(adminSessions).values({
      tokenHash: hashToken(token),
      adminUserId,
      expiresAt: sql`now() + make_interval(hours => ${hours})`,
      verifiedAt: sql`now()`,
    }),
    db.update(adminUsers).set({ lastLoginAt: sql`now()` }).where(eq(adminUsers.id, adminUserId)),
  ]);
  setSessionCookie(store, token, hours * SECONDS_PER_HOUR);
}

/** Ferme la session courante (base et cookie). */
export async function closeAdminSession() {
  const store = await cookies();
  const token = store.get(ADMIN_SESSION_COOKIE)?.value;
  if (token) await getDb().delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(token)));
  store.delete(ADMIN_SESSION_COOKIE);
}

export interface PendingAdmin extends Admin {
  /** Seconde authentification déjà enrôlée (sinon : enrôlement, QR code). */
  totpEnabled: boolean;
}

async function sessionAdmin(verified: boolean) {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await getDb()
    .select({ id: adminUsers.id, email: adminUsers.email, totpEnabledAt: adminUsers.totpEnabledAt })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminUserId))
    .where(
      and(
        eq(adminSessions.tokenHash, hashToken(token)),
        gt(adminSessions.expiresAt, sql`now()`),
        eq(adminUsers.active, true),
        verified ? isNotNull(adminSessions.verifiedAt) : isNull(adminSessions.verifiedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Administrateur de la session courante (session complète, non expirée, compte actif), ou null. Une session en
 * attente du code TOTP ne compte pas. Une lecture par requête.
 */
export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const row = await sessionAdmin(true);
  return row && { id: row.id, email: row.email };
});

/** Administrateur dont le mot de passe a été vérifié et qui doit encore saisir son code TOTP, ou null. */
export const pendingAdmin = cache(async (): Promise<PendingAdmin | null> => {
  const row = await sessionAdmin(false);
  return row && { id: row.id, email: row.email, totpEnabled: row.totpEnabledAt !== null };
});

/**
 * Exige un administrateur connecté, sinon redirige vers la page de connexion.
 * Appelée par chaque page ET chaque action serveur de l'administration (une action est appelable directement).
 */
export async function requireAdmin(locale: string): Promise<Admin> {
  const admin = await currentAdmin();
  if (!admin) return redirect({ href: "/admin/login", locale: locale as Locale });
  return admin;
}
