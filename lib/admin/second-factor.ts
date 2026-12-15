import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { adminUsers } from "@/lib/db/schema";
import { openSecret, sealSecret } from "@/lib/plate";
import { generateTotpSecret, matchTotp } from "./totp";

/**
 * Secret TOTP d'un administrateur pas encore enrôlé : créé au premier affichage de la page d'enrôlement, puis
 * conservé (le QR code reste le même si la page est rechargée). Refuse un compte déjà enrôlé : son secret n'est
 * plus jamais affiché.
 */
export async function enrollmentSecret(adminUserId: number): Promise<Buffer | null> {
  const db = getDb();
  await db
    .update(adminUsers)
    .set({ totpSecret: sealSecret(generateTotpSecret()) })
    .where(and(eq(adminUsers.id, adminUserId), isNull(adminUsers.totpSecret), isNull(adminUsers.totpEnabledAt)));
  const [row] = await db
    .select({ secret: adminUsers.totpSecret, enabledAt: adminUsers.totpEnabledAt })
    .from(adminUsers)
    .where(eq(adminUsers.id, adminUserId));
  return row?.secret && !row.enabledAt ? openSecret(row.secret) : null;
}

/**
 * Vérifie un code TOTP et le consomme : le pas de temps utilisé est enregistré en une seule requête conditionnelle,
 * si bien qu'un même code ne passe qu'une fois, même envoyé deux fois en même temps. Le premier code valide active
 * la seconde authentification (enrôlement).
 */
export async function consumeTotpCode(adminUserId: number, code: string): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ secret: adminUsers.totpSecret, lastStep: adminUsers.totpLastStep })
    .from(adminUsers)
    .where(eq(adminUsers.id, adminUserId));
  if (!row?.secret) return false;
  const windowSteps = await getConfig().getSetting("admin.totp_window_steps");
  const step = matchTotp(openSecret(row.secret), code, { nowMs: Date.now(), windowSteps, lastStep: row.lastStep });
  if (step === null) return false;
  const updated = await db
    .update(adminUsers)
    .set({ totpLastStep: step, totpEnabledAt: sql`coalesce(${adminUsers.totpEnabledAt}, now())` })
    .where(and(eq(adminUsers.id, adminUserId), or(isNull(adminUsers.totpLastStep), lt(adminUsers.totpLastStep, step))))
    .returning({ id: adminUsers.id });
  return updated.length > 0;
}
