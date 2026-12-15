import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { garageLoginTokens, garages, garageSessions } from "@/lib/db/schema";
import { getIntegrationEnv } from "@/lib/env";
import { getNotifier } from "@/lib/notify";
import { generateAccessToken, hashAccessToken } from "@/lib/requests/token";

/**
 * Connexion des garages par lien envoyé par e-mail (pas de mot de passe en V1, cahier des charges §11).
 * Lien : jeton aléatoire de 256 bits, empreinte seule en base, usage unique, durée garage.login_link_minutes.
 * Le lien ouvre une page de confirmation : c'est le bouton (POST) qui consomme le jeton, pour qu'un antivirus de
 * messagerie qui « visite » le lien ne le grille pas.
 */
export const GARAGE_SESSION_COOKIE = "garage_session";
// hardcode-ok: secondes par jour
const SECONDS_PER_DAY = 86400;

/** Garages qui peuvent se connecter (un garage refusé ou suspendu ne reçoit plus de lien). */
export const CAN_SIGN_IN = ["validated", "pending_review"] as const;

export async function sendLoginLink(garageId: number, email: string, locale: string): Promise<void> {
  const minutes = await getConfig().getSetting("garage.login_link_minutes");
  const token = generateAccessToken();
  const db = getDb();
  await db.batch([
    db.delete(garageLoginTokens).where(or(lt(garageLoginTokens.expiresAt, sql`now()`), eq(garageLoginTokens.garageId, garageId))),
    db.insert(garageLoginTokens).values({
      tokenHash: hashAccessToken(token),
      garageId,
      expiresAt: sql`now() + make_interval(mins => ${minutes})`,
    }),
  ]);
  const url = `${getIntegrationEnv().APP_BASE_URL}/${locale}/garage/auth?${new URLSearchParams({ token })}`;
  const t = await getTranslations({ locale: locale as Locale, namespace: "GarageEmail" });
  await getNotifier().sendEmail({
    to: email,
    language: locale,
    subject: t("loginSubject"),
    text: t("loginText", { url, minutes }),
  });
}

/** Consomme un jeton valable (non utilisé, non expiré) ; renvoie le garage, ou null. */
export async function consumeLoginToken(token: string): Promise<number | null> {
  const db = getDb();
  const [row] = await db
    .update(garageLoginTokens)
    .set({ usedAt: sql`now()` })
    .where(
      and(
        eq(garageLoginTokens.tokenHash, hashAccessToken(token)),
        isNull(garageLoginTokens.usedAt),
        gt(garageLoginTokens.expiresAt, sql`now()`),
      ),
    )
    .returning({ garageId: garageLoginTokens.garageId });
  if (!row) return null;
  const [garage] = await db.select({ status: garages.status }).from(garages).where(eq(garages.id, row.garageId));
  return garage && (CAN_SIGN_IN as readonly string[]).includes(garage.status) ? row.garageId : null;
}

/** Ouvre une session (cookie httpOnly, Secure, SameSite=Lax : le lien d'un e-mail doit ramener connecté). */
export async function openGarageSession(garageId: number) {
  const days = await getConfig().getSetting("garage.session_days");
  const token = generateAccessToken();
  const db = getDb();
  await db.batch([
    db.delete(garageSessions).where(lt(garageSessions.expiresAt, sql`now()`)),
    db.insert(garageSessions).values({
      tokenHash: hashAccessToken(token),
      garageId,
      expiresAt: sql`now() + make_interval(days => ${days})`,
    }),
    db.update(garages).set({ lastLoginAt: sql`now()` }).where(eq(garages.id, garageId)),
  ]);
  (await cookies()).set(GARAGE_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: days * SECONDS_PER_DAY,
  });
}

export async function closeGarageSession() {
  const store = await cookies();
  const token = store.get(GARAGE_SESSION_COOKIE)?.value;
  if (token) await getDb().delete(garageSessions).where(eq(garageSessions.tokenHash, hashAccessToken(token)));
  store.delete(GARAGE_SESSION_COOKIE);
}

/**
 * « Se déconnecter de tous les appareils » (§9) : supprime toutes les sessions du garage et ses liens de connexion
 * pas encore utilisés (un lien reçu par e-mail ne doit pas rouvrir une session), puis le cookie de cet appareil.
 */
export async function closeAllGarageSessions(garageId: number) {
  const db = getDb();
  await db.batch([
    db.delete(garageSessions).where(eq(garageSessions.garageId, garageId)),
    db.delete(garageLoginTokens).where(eq(garageLoginTokens.garageId, garageId)),
  ]);
  (await cookies()).delete(GARAGE_SESSION_COOKIE);
}

/** Garage de la session courante (session valable, garage ni refusé ni suspendu), ou null. Une lecture par requête. */
export const currentGarageId = cache(async (): Promise<number | null> => {
  const token = (await cookies()).get(GARAGE_SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await getDb()
    .select({ id: garages.id, status: garages.status })
    .from(garageSessions)
    .innerJoin(garages, eq(garages.id, garageSessions.garageId))
    .where(and(eq(garageSessions.tokenHash, hashAccessToken(token)), gt(garageSessions.expiresAt, sql`now()`)))
    .limit(1);
  return row && (CAN_SIGN_IN as readonly string[]).includes(row.status) ? row.id : null;
});

/** Exige un garage connecté, sinon page de connexion. Appelée par chaque page et action de l'espace garage. */
export async function requireGarage(locale: string): Promise<number> {
  const id = await currentGarageId();
  if (id === null) return redirect({ href: "/garage/login", locale: locale as Locale });
  return id;
}
