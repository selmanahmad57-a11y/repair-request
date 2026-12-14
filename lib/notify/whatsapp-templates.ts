import { z } from "zod";
import { NOTIFICATION_TYPES } from "./channels";

/**
 * Modèles WhatsApp (F7), versionnés dans /templates/whatsapp/templates.json et soumis à Meta par
 * scripts/whatsapp-templates.ts. Règles de Meta vérifiées le 14/12/2026 (developers.facebook.com, « Template review »
 * et « Template categorization ») :
 * - nom : minuscules, chiffres et « _ » ; corps : 1 024 caractères au plus ; variables {{1}}, {{2}}… dans l'ordre ;
 * - le corps ne commence ni ne finit par une variable ; pas trop de variables pour la longueur du texte ;
 * - catégorie UTILITY : aucun contenu promotionnel ou incitatif (offre, remise, découverte, vente additionnelle).
 * Les contrôles ci-dessous appliquent ces règles avant toute soumission ; certains sont plus stricts que Meta
 * (texte entre deux variables, trois mots par variable, liste de termes promotionnels).
 */
const languageEntry = z.object({ body: z.string().min(1), example: z.array(z.string().min(1)) });

export const whatsAppTemplateSchema = z.object({
  type: z.enum(NOTIFICATION_TYPES),
  name: z.string().regex(/^[a-z0-9_]+$/, "minuscules, chiffres et « _ »"),
  category: z.literal("UTILITY"),
  parameters: z.array(z.string().min(1)),
  languages: z.record(z.string(), languageEntry),
});

export const whatsAppTemplateFileSchema = z.object({
  version: z.number().int().positive(),
  templates: z.array(whatsAppTemplateSchema),
});

export type WhatsAppTemplate = z.infer<typeof whatsAppTemplateSchema>;

// hardcode-ok: longueur maximale du corps d'un modèle WhatsApp (règle de Meta)
const MAX_BODY_LENGTH = 1024;
// hardcode-ok: au moins trois mots de texte par variable (règle interne, plus stricte que Meta)
const MIN_WORDS_PER_PARAMETER = 3;

/** Termes promotionnels interdits dans un modèle « utility » (par langue de l'interface ; « % » partout). */
const PROMOTIONAL: Record<string, RegExp> = {
  fr: /\b(promo\w*|offres?|réductions?|remises?|gratuit\w*|soldes|rabais|profitez|découvrez|exclusi\w*|cadeaux?|bons? plans?)\b|%/iu,
  en: /\b(promo\w*|offers?|discounts?|free|sales?|deals?|save|exclusive\w*|gifts?|coupons?|limited time|discover|upgrade)\b|%/iu,
  ar: /خصم|تخفيض|مجان|عرض خاص|هدي|حصري|اكتشف|تنزيلات|%/u,
  pt: /\b(promo\w*|ofertas?|descontos?|grátis|gratuit\w*|saldos|exclusiv\w*|presentes?|cupões|cupão|descubra|aproveite)\b|%/iu,
};
const EMOJI = /\p{Extended_Pictographic}/u;
const PLACEHOLDER = /\{\{\s*(\d+)\s*\}\}/g;
const PLACEHOLDER_SPLIT = /\{\{\s*\d+\s*\}\}/;
const LETTER = /\p{L}/u;

function promotionalPattern(language: string): RegExp | undefined {
  return PROMOTIONAL[language.split("_")[0] ?? language];
}

/** Problèmes d'un modèle (vide : conforme). `languages` : codes de langue Meta attendus pour chaque modèle. */
export function checkWhatsAppTemplate(template: WhatsAppTemplate, languages: readonly string[]): string[] {
  const issues: string[] = [];
  const count = template.parameters.length;
  const missing = languages.filter((language) => !template.languages[language]);
  if (missing.length) issues.push(`${template.name} : langue(s) manquante(s) ${missing.join(", ")}`);
  for (const [language, { body, example }] of Object.entries(template.languages)) {
    const where = `${template.name} (${language})`;
    if (!languages.includes(language)) issues.push(`${where} : langue non prévue`);
    if (body.length > MAX_BODY_LENGTH) issues.push(`${where} : corps trop long`);
    const numbers = [...body.matchAll(PLACEHOLDER)].map((match) => Number(match[1]));
    if (numbers.join(",") !== template.parameters.map((_, i) => i + 1).join(",")) {
      issues.push(`${where} : variables attendues {{1}} à {{${count}}}, dans l'ordre, une fois chacune`);
    }
    const pieces = body.split(PLACEHOLDER_SPLIT); // textes autour des variables
    if (count > 0 && pieces.some((piece) => !LETTER.test(piece))) {
      issues.push(`${where} : le texte ne doit ni commencer ni finir par une variable, ni en accoler deux`);
    }
    const words = pieces.join(" ").split(/\s+/).filter((word) => LETTER.test(word)).length;
    if (words < MIN_WORDS_PER_PARAMETER * count) issues.push(`${where} : trop de variables pour la longueur du texte`);
    if (example.length !== count) issues.push(`${where} : ${count} exemple(s) attendu(s)`);
    if (EMOJI.test(body)) issues.push(`${where} : émoji interdit`);
    const promotional = promotionalPattern(language);
    if (!promotional) issues.push(`${where} : pas de liste de termes promotionnels pour cette langue`);
    else if (promotional.test(body)) issues.push(`${where} : terme promotionnel (« ${body.match(promotional)?.[0]} »)`);
  }
  return issues;
}

/** Corps de la requête de création chez Meta (POST /{WABA-ID}/message_templates). */
export function toMetaTemplatePayload(template: WhatsAppTemplate, language: string) {
  const entry = template.languages[language];
  if (!entry) throw new Error(`${template.name} : langue ${language} absente`);
  return {
    name: template.name,
    language,
    category: template.category,
    parameter_format: "positional",
    components: [{ type: "BODY", text: entry.body, ...(entry.example.length ? { example: { body_text: [entry.example] } } : {}) }],
  };
}
