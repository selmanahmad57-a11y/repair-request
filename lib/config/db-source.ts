import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { countries, languages, settings } from "@/lib/db/schema";
import type { ConfigSource } from "./types";

export function createDbConfigSource(db: Db): ConfigSource {
  return {
    async listLanguages() {
      return db.select().from(languages);
    },
    async findCountry(code) {
      const [row] = await db.select().from(countries).where(eq(countries.code, code)).limit(1);
      return row ?? null;
    },
    async listSettingRows(key) {
      return db
        .select({ countryCode: settings.countryCode, value: settings.value })
        .from(settings)
        .where(eq(settings.key, key));
    },
  };
}
