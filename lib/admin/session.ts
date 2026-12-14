import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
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

export interface Admin {
  id: number;
  email: string;
}

const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** Ouvre une session (cookie + empreinte en base) et purge les sessions expirées. À appeler depuis une action serveur. */
export async function openAdminSession(adminUserId: number) {
  const hours = await getConfig().getSetting("admin.session_hours");
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const db = getDb();
  await db.batch([
    db.delete(adminSessions).where(lt(adminSessions.expiresAt, sql`now()`)),
    db.insert(adminSessions).values({
      tokenHash: hashToken(token),
      adminUserId,
      expiresAt: sql`now() + make_interval(hours => ${hours})`,
    }),
    db.update(adminUsers).set({ lastLoginAt: sql`now()` }).where(eq(adminUsers.id, adminUserId)),
  ]);
  (await cookies()).set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: hours * SECONDS_PER_HOUR,
  });
}

/** Ferme la session courante (base et cookie). */
export async function closeAdminSession() {
  const store = await cookies();
  const token = store.get(ADMIN_SESSION_COOKIE)?.value;
  if (token) await getDb().delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(token)));
  store.delete(ADMIN_SESSION_COOKIE);
}

/** Administrateur de la session courante (session non expirée, compte actif), ou null. Une lecture par requête. */
export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await getDb()
    .select({ id: adminUsers.id, email: adminUsers.email })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminUserId))
    .where(and(eq(adminSessions.tokenHash, hashToken(token)), gt(adminSessions.expiresAt, sql`now()`), eq(adminUsers.active, true)))
    .limit(1);
  return row ?? null;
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
