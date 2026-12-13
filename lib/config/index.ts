import { cache } from "react";
import { getDb } from "@/lib/db/client";
import { createConfig, type Config } from "./config";
import { createDbConfigSource } from "./db-source";

export { ConfigError, createConfig, type Config } from "./config";
export { settingSchemas, type SettingKey, type SettingValue } from "./settings";
export type { ConfigSource, Country, Language, TextDirection } from "./types";

/**
 * Point d'accès unique à la configuration côté serveur.
 * Mis en cache pour la durée d'une requête (React cache).
 */
export const getConfig = cache((): Config => createConfig(createDbConfigSource(getDb())));
