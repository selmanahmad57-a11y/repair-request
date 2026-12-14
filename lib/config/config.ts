import { settingSchemas, type SettingKey, type SettingValue } from "./settings";
import type { ConfigSource, Country, Language, SettingRow } from "./types";

export class ConfigError extends Error {
  override name = "ConfigError";
}

export function createConfig(source: ConfigSource) {
  // Une seule lecture des langues, des paramètres et de chaque pays par instance (une instance par requête côté
  // serveur) : chaque lecture est un aller-retour réseau vers la base.
  let languagesPromise: Promise<Language[]> | undefined;
  const loadLanguages = () => (languagesPromise ??= source.listLanguages());
  let settingsPromise: Promise<Map<string, SettingRow[]>> | undefined;
  const loadSettings = () =>
    (settingsPromise ??= source.listSettingRows().then((rows) => {
      const byKey = new Map<string, SettingRow[]>();
      for (const row of rows) byKey.set(row.key, [...(byKey.get(row.key) ?? []), row]);
      return byKey;
    }));
  const countryPromises = new Map<string, Promise<Country | null>>();
  const loadCountry = (code: string) => {
    let promise = countryPromises.get(code);
    if (!promise) countryPromises.set(code, (promise = source.findCountry(code)));
    return promise;
  };

  return {
    /** Langues actives, dans l'ordre d'affichage. */
    async getActiveLanguages(): Promise<Language[]> {
      const all = await loadLanguages();
      return all.filter((language) => language.active).sort((a, b) => a.sortOrder - b.sortOrder);
    },

    /** Langue active correspondant au code, ou null si inconnue ou inactive. */
    async getActiveLanguage(code: string): Promise<Language | null> {
      const all = await loadLanguages();
      return all.find((language) => language.code === code && language.active) ?? null;
    },

    async getCountry(code: string): Promise<Country> {
      const country = await loadCountry(code);
      if (!country) throw new ConfigError(`Pays inconnu : ${code}`);
      return country;
    },

    /**
     * Valeur d'un paramètre : celle du pays si elle existe, sinon la valeur globale.
     * Échoue si le paramètre est absent ou ne respecte pas son schéma.
     */
    async getSetting<K extends SettingKey>(key: K, countryCode?: string): Promise<SettingValue<K>> {
      const rows = (await loadSettings()).get(key) ?? [];
      const row =
        (countryCode !== undefined ? rows.find((r) => r.countryCode === countryCode) : undefined) ??
        rows.find((r) => r.countryCode === null);
      if (!row) {
        throw new ConfigError(`Paramètre manquant : ${key}${countryCode ? ` (${countryCode})` : ""}`);
      }
      const parsed = settingSchemas[key].safeParse(row.value);
      if (!parsed.success) {
        throw new ConfigError(`Paramètre invalide : ${key} — ${parsed.error.issues[0]?.message ?? ""}`);
      }
      return parsed.data as SettingValue<K>;
    },
  };
}

export type Config = ReturnType<typeof createConfig>;
