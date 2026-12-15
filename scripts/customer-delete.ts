/**
 * Droit à l'effacement (RGPD, art. 17) : supprime toutes les demandes d'un automobiliste retrouvées par son e-mail
 * ou son téléphone, avec leurs fichiers stockés (fichiers d'abord, puis les lignes : lib/retention/purge.ts).
 * Irréversible ; confirmation demandée. À utiliser après avoir vérifié l'identité de la personne.
 *
 * Usage : pnpm customer:delete <e-mail ou téléphone>
 */
import { createInterface } from "node:readline/promises";
import { config as loadEnv } from "dotenv";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getConfig } = await import("@/lib/config");
const { normalizePhone } = await import("@/lib/requests/journey");
const { customerRequestIds, parseContact } = await import("@/lib/retention/customer-data");
const { deleteRequests } = await import("@/lib/retention/purge");

const config = getConfig();
const callingCode = await config.getSetting("phone.calling_code", await config.getSetting("platform.default_country"));
const contact = parseContact(process.argv[2] ?? "", (value) => normalizePhone(value, callingCode));
if (!contact) {
  console.error("Usage : pnpm customer:delete <e-mail ou téléphone>");
  process.exit(1);
}
const ids = await customerRequestIds(contact);
if (ids.length === 0) {
  console.log("Aucune demande pour ce contact.");
  process.exit(0);
}
const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`Supprimer définitivement ${ids.length} demande(s) et leurs fichiers ? Tapez « supprimer » : `);
rl.close();
if (answer.trim() !== "supprimer") {
  console.log("Annulé.");
  process.exit(0);
}
await deleteRequests(ids);
console.log(`${ids.length} demande(s) supprimée(s), fichiers compris.`);
