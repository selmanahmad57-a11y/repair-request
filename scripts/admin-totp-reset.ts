/**
 * Réinitialise la double authentification (TOTP) d'un administrateur qui a perdu son téléphone : efface son secret
 * et ferme toutes ses sessions. À sa prochaine connexion, il enrôle une nouvelle application (QR code).
 * À n'utiliser qu'après avoir vérifié l'identité de la personne par un autre moyen.
 *
 * Usage : pnpm admin:totp-reset <adresse e-mail>
 */
import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { eq } = await import("drizzle-orm");
const { getDb } = await import("@/lib/db/client");
const { adminSessions, adminUsers } = await import("@/lib/db/schema");
const { normalizeEmail } = await import("@/lib/admin/password");

const email = z.email().safeParse(normalizeEmail(process.argv[2] ?? ""));
if (!email.success) {
  console.error("Usage : pnpm admin:totp-reset <adresse e-mail>");
  process.exit(1);
}

const db = getDb();
const [user] = await db
  .update(adminUsers)
  .set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null })
  .where(eq(adminUsers.email, email.data))
  .returning({ id: adminUsers.id });
if (!user) {
  console.error("Aucun compte administrateur avec cette adresse.");
  process.exit(1);
}
await db.delete(adminSessions).where(eq(adminSessions.adminUserId, user.id));
console.log("Double authentification réinitialisée ; sessions fermées. Nouvel enrôlement à la prochaine connexion.");
