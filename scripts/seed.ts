/**
 * Charge les données de référence (langues, pays, paramètres, mots d'énergie) dans la base Neon.
 * Idempotent : relançable sans doublon (upsert).
 */
import { config as loadEnv } from "dotenv";
import { sql } from "drizzle-orm";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/lib/db/client");
const { countries, languages, settings, vehicleEnergyTerms } = await import("@/lib/db/schema");
const { readSeedData } = await import("./seed/data");

const data = readSeedData();
const db = getDb();

for (const language of data.languages) {
  await db
    .insert(languages)
    .values(language)
    .onConflictDoUpdate({
      target: languages.code,
      set: { direction: language.direction, active: language.active, sortOrder: language.sortOrder },
    });
}

for (const country of data.countries) {
  await db.insert(countries).values(country).onConflictDoUpdate({ target: countries.code, set: country });
}

for (const setting of data.settings) {
  await db
    .insert(settings)
    .values({ key: setting.key, countryCode: setting.countryCode, value: setting.value })
    .onConflictDoUpdate({
      target: [settings.key, settings.countryCode],
      set: { value: setting.value, updatedAt: sql`now()` },
    });
}

// Les mots d'énergie sont une liste fermée : on la remplace entièrement (suppressions comprises), en une transaction.
await db.batch([db.delete(vehicleEnergyTerms), db.insert(vehicleEnergyTerms).values(data.energyTerms)]);

console.log(
  `Seed OK : ${data.languages.length} langues, ${data.countries.length} pays, ${data.settings.length} paramètres, ${data.energyTerms.length} mots d'énergie.`,
);
