import { describe, expect, it } from "vitest";
import { ConfigError, createConfig } from "@/lib/config/config";
import type { ConfigSource, Country, Language, SettingRow } from "@/lib/config/types";

const LANGUAGES: Language[] = [
  { code: "pt", direction: "ltr", active: true, sortOrder: 4 },
  { code: "fr", direction: "ltr", active: true, sortOrder: 1 },
  { code: "ar", direction: "rtl", active: true, sortOrder: 3 },
  { code: "de", direction: "ltr", active: false, sortOrder: 5 },
];

const FRANCE: Country = {
  code: "FR",
  currency: "EUR",
  vatRatePercent: 20,
  platePattern: "^[A-Z]{2}-[0-9]{3}-[A-Z]{2}$",
  plateExample: "AB-123-CD",
  defaultLanguage: "fr",
  timezone: "Europe/Paris",
  active: true,
};

function fakeSource(
  settings: Record<string, Omit<SettingRow, "key">[]>,
): ConfigSource & { languageCalls: number; settingCalls: number; countryCalls: number } {
  const source = {
    languageCalls: 0,
    settingCalls: 0,
    countryCalls: 0,
    async listLanguages() {
      source.languageCalls++;
      return LANGUAGES;
    },
    async findCountry(code: string) {
      source.countryCalls++;
      return code === FRANCE.code ? FRANCE : null;
    },
    async listSettingRows() {
      source.settingCalls++;
      return Object.entries(settings).flatMap(([key, rows]) => rows.map((row) => ({ key, ...row })));
    },
  };
  return source;
}

describe("createConfig", () => {
  it("une seule lecture des paramètres et de chaque pays par instance (une instance par requête)", async () => {
    const source = fakeSource({
      "request.max_garages": [{ countryCode: null, value: 3 }],
      "search.min_query_length": [{ countryCode: null, value: 2 }],
    });
    const config = createConfig(source);
    await Promise.all([config.getSetting("request.max_garages"), config.getSetting("search.min_query_length")]);
    await config.getSetting("request.max_garages", "FR");
    await Promise.all([config.getCountry("FR"), config.getCountry("FR")]);
    expect(source.settingCalls).toBe(1);
    expect(source.countryCalls).toBe(1);
  });

  it("liste les langues actives dans l'ordre d'affichage", async () => {
    const config = createConfig(fakeSource({}));
    const codes = (await config.getActiveLanguages()).map((l) => l.code);
    expect(codes).toEqual(["fr", "ar", "pt"]);
  });

  it("donne le sens d'écriture d'une langue active et ignore les langues inactives", async () => {
    const config = createConfig(fakeSource({}));
    expect((await config.getActiveLanguage("ar"))?.direction).toBe("rtl");
    expect(await config.getActiveLanguage("de")).toBeNull();
    expect(await config.getActiveLanguage("xx")).toBeNull();
  });

  it("ne lit les langues qu'une fois par instance", async () => {
    const source = fakeSource({});
    const config = createConfig(source);
    await config.getActiveLanguages();
    await config.getActiveLanguage("fr");
    expect(source.languageCalls).toBe(1);
  });

  it("renvoie un pays connu et échoue sur un pays inconnu", async () => {
    const config = createConfig(fakeSource({}));
    expect((await config.getCountry("FR")).currency).toBe("EUR");
    await expect(config.getCountry("ZZ")).rejects.toBeInstanceOf(ConfigError);
  });

  it("préfère la valeur du pays à la valeur globale", async () => {
    const config = createConfig(
      fakeSource({
        "request.expiry_hours": [
          { countryCode: null, value: 48 },
          { countryCode: "BE", value: 72 },
        ],
      }),
    );
    expect(await config.getSetting("request.expiry_hours", "BE")).toBe(72);
    expect(await config.getSetting("request.expiry_hours", "FR")).toBe(48);
    expect(await config.getSetting("request.expiry_hours")).toBe(48);
  });

  it("échoue si le paramètre est absent", async () => {
    const config = createConfig(fakeSource({}));
    await expect(config.getSetting("request.max_garages")).rejects.toThrow(/request\.max_garages/);
  });

  it("échoue si la valeur ne respecte pas le schéma", async () => {
    const config = createConfig(fakeSource({ "request.max_garages": [{ countryCode: null, value: -2 }] }));
    await expect(config.getSetting("request.max_garages")).rejects.toBeInstanceOf(ConfigError);
  });

  it("n'utilise pas la valeur d'un autre pays comme repli", async () => {
    const config = createConfig(
      fakeSource({ "garage.allowed_activity_codes": [{ countryCode: "FR", value: ["45.20A"] }] }),
    );
    expect(await config.getSetting("garage.allowed_activity_codes", "FR")).toEqual(["45.20A"]);
    await expect(config.getSetting("garage.allowed_activity_codes", "BE")).rejects.toBeInstanceOf(ConfigError);
  });
});
