import { z } from "zod";
import { locales } from "@/i18n/locales.generated";

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_DEFAULT_LOCALE: z.enum(locales),
});

// hardcode-ok: taille de clé imposée par AES-256 (technique, sans signification métier)
export const PLATE_KEY_BYTES = 32;

export const serverEnvSchema = z.object({
  // Règle Neon : l'application passe par le pooler (hôte "...-pooler...").
  DATABASE_URL: z
    .url({ protocol: /^postgres(ql)?$/ })
    .refine((value) => new URL(value).hostname.includes("-pooler"), {
      message: "DATABASE_URL doit utiliser l'hôte pooler de Neon (\"-pooler\").",
    }),
  // Clé de chiffrement des plaques (AES-256-GCM) : 32 octets encodés en base64 (`openssl rand -base64 32`).
  PLATE_ENCRYPTION_KEY: z
    .base64()
    .refine((value) => Buffer.from(value, "base64").length === PLATE_KEY_BYTES, {
      message: "PLATE_ENCRYPTION_KEY doit faire 32 octets (openssl rand -base64 32).",
    }),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
}
