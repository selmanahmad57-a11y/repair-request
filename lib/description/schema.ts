import { z } from "zod";

/**
 * Sortie attendue de l'IA pour une description libre (prompt issue-analysis). Le schéma JSON transmis au fournisseur
 * en est dérivé ; toute réponse non conforme passe en mode dégradé. Les clés du catalogue sont vérifiées ensuite
 * (une clé inconnue est écartée, pas la réponse entière).
 */
export const garageSheetSchema = z.object({
  symptoms: z.array(z.string().min(1)),
  context: z.array(z.string().min(1)),
  probableParts: z.array(z.string().min(1)),
  urgency: z.enum(["low", "medium", "high"]),
});

export const customerEstimateSchema = z
  .object({
    probableCause: z.string().min(1),
    priceMin: z.number().nonnegative(),
    priceMax: z.number().nonnegative(),
  })
  .refine((estimate) => estimate.priceMin <= estimate.priceMax, "fourchette de prix inversée");

export const issueAnalysisSchema = z.object({
  detectedLanguage: z.string().regex(/^[a-z]{2,3}$/),
  garageTranslation: z.string().min(1),
  proposals: z.array(z.object({ key: z.string().min(1), confidence: z.number().min(0).max(1) })),
  garageSheet: garageSheetSchema,
  customerEstimate: customerEstimateSchema.nullable(),
});

export type GarageSheet = z.infer<typeof garageSheetSchema>;
export type CustomerEstimate = z.infer<typeof customerEstimateSchema>;
export type IssueAnalysisOutput = z.infer<typeof issueAnalysisSchema>;
