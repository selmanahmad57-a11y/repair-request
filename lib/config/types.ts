export type TextDirection = "ltr" | "rtl";

export interface Language {
  code: string;
  direction: TextDirection;
  active: boolean;
  sortOrder: number;
}

export interface Country {
  code: string;
  currency: string;
  vatRatePercent: number;
  platePattern: string;
  /** Exemple de plaque affiché (format du pays) ; null : aucun exemple. */
  plateExample: string | null;
  defaultLanguage: string;
  timezone: string;
  active: boolean;
}

export interface SettingRow {
  key: string;
  countryCode: string | null;
  value: unknown;
}

/** Origine des données de configuration (base en production, faux en test). */
export interface ConfigSource {
  listLanguages(): Promise<Language[]>;
  findCountry(code: string): Promise<Country | null>;
  /** Tous les paramètres (table courte) : une seule lecture par instance de configuration. */
  listSettingRows(): Promise<SettingRow[]>;
}
