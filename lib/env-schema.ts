import { z } from "zod";
import { locales } from "@/i18n/locales.generated";

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_DEFAULT_LOCALE: z.enum(locales),
});

export const serverEnvSchema = z.object({
  // Règle Neon : l'application passe par le pooler (hôte "...-pooler...").
  DATABASE_URL: z
    .url({ protocol: /^postgres(ql)?$/ })
    .refine((value) => new URL(value).hostname.includes("-pooler"), {
      message: "DATABASE_URL doit utiliser l'hôte pooler de Neon (\"-pooler\").",
    }),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
}
