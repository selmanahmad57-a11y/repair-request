/**
 * Supprime un garage (demande de suppression, RGPD) et ses justificatifs stockés : fichiers d'abord, puis la ligne
 * et tout ce qui en dépend (lib/retention/garage-proofs.ts). Irréversible ; confirmation demandée.
 *
 * Usage : pnpm garage:delete <identifiant du garage>
 */
import { createInterface } from "node:readline/promises";
import { config as loadEnv } from "dotenv";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/lib/db/client");
const { garages } = await import("@/lib/db/schema");
const { eq } = await import("drizzle-orm");
const { deleteGarage } = await import("@/lib/retention/garage-proofs");

const raw = process.argv[2] ?? "";
if (!/^\d+$/.test(raw)) {
  console.error("Usage : pnpm garage:delete <identifiant du garage>");
  process.exit(1);
}
const id = Number(raw);
const [garage] = await getDb().select({ name: garages.name, registryId: garages.registryId }).from(garages).where(eq(garages.id, id)).limit(1);
if (!garage) {
  console.error(`Aucun garage ${id}.`);
  process.exit(1);
}
const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`Supprimer définitivement « ${garage.name} » (${garage.registryId}) et ses justificatifs ? Tapez « supprimer » : `);
rl.close();
if (answer.trim() !== "supprimer") {
  console.log("Annulé.");
  process.exit(0);
}
console.log((await deleteGarage(id)) ? "Garage et justificatifs supprimés." : "Garage déjà supprimé.");
