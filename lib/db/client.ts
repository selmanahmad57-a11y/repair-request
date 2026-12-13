import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { getServerEnv } from "@/lib/env";
import * as schema from "./schema";

function createDb(url: string) {
  return drizzle({ client: neon(url), schema });
}

export type Db = ReturnType<typeof createDb>;

let db: Db | undefined;

/** Connexion Neon (driver serverless, via le pooler). Créée au premier appel. */
export function getDb(): Db {
  db ??= createDb(getServerEnv().DATABASE_URL);
  return db;
}

export { createDb };
