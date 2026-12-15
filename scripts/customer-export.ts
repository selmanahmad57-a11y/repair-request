/**
 * Droit d'accès et à la portabilité (RGPD, art. 15 et 20) : exporte en JSON, sur la sortie standard, toutes les
 * demandes d'un automobiliste retrouvées par son e-mail ou son téléphone. À transmettre à la personne après avoir
 * vérifié son identité. Les photos et messages vocaux sont listés (fichiers à joindre à part si elle les demande).
 *
 * Usage : pnpm customer:export <e-mail ou téléphone> > export.json
 */
import { config as loadEnv } from "dotenv";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getConfig } = await import("@/lib/config");
const { normalizePhone } = await import("@/lib/requests/journey");
const { customerRequestIds, exportCustomerData, parseContact } = await import("@/lib/retention/customer-data");

const config = getConfig();
const callingCode = await config.getSetting("phone.calling_code", await config.getSetting("platform.default_country"));
const contact = parseContact(process.argv[2] ?? "", (value) => normalizePhone(value, callingCode));
if (!contact) {
  console.error("Usage : pnpm customer:export <e-mail ou téléphone>");
  process.exit(1);
}
const ids = await customerRequestIds(contact);
if (ids.length === 0) {
  console.error("Aucune demande pour ce contact.");
  process.exit(1);
}
console.log(JSON.stringify({ exportedAt: new Date().toISOString(), requests: await exportCustomerData(ids) }, null, 2));
