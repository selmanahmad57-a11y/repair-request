/**
 * Variables du stockage objet de Neon. Chaque valeur est lue d'abord sous son nom NEON_STORAGE_* (choisi par
 * l'exploitant), puis, à défaut, sous le nom AWS_* standard que `neon deploy` / `neon env pull` écrivent dans
 * .env.local. Le compartiment vient de NEON_STORAGE_BUCKET, sinon du paramètre media.storage_bucket.
 */
export const NEON_STORAGE_VARIABLES = {
  endpoint: ["NEON_STORAGE_ENDPOINT", "AWS_ENDPOINT_URL_S3"],
  region: ["NEON_STORAGE_REGION", "AWS_REGION"],
  accessKeyId: ["NEON_STORAGE_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID"],
  secretAccessKey: ["NEON_STORAGE_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY"],
} as const;

export type NeonStorageField = keyof typeof NEON_STORAGE_VARIABLES;
type VariableName = (typeof NEON_STORAGE_VARIABLES)[NeonStorageField][number];

/** Nom à afficher quand une valeur manque : le nom attendu, puis son équivalent AWS_*. */
export function expectedName(field: NeonStorageField): string {
  const [preferred, fallback] = NEON_STORAGE_VARIABLES[field];
  return `${preferred} (ou ${fallback})`;
}

/** Valeurs retenues (NEON_STORAGE_* d'abord) et champs sans aucune valeur. Une chaîne vide compte comme absente. */
export function resolveNeonStorage(env: Partial<Record<VariableName, string | undefined>>): {
  values: Partial<Record<NeonStorageField, string>>;
  missing: NeonStorageField[];
} {
  const values: Partial<Record<NeonStorageField, string>> = {};
  const missing: NeonStorageField[] = [];
  for (const field of Object.keys(NEON_STORAGE_VARIABLES) as NeonStorageField[]) {
    const value = NEON_STORAGE_VARIABLES[field].map((name) => env[name]?.trim()).find((candidate) => candidate);
    if (value) values[field] = value;
    else missing.push(field);
  }
  return { values, missing };
}
