import { z } from "zod";
import { locales } from "@/i18n/locales.generated";

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_DEFAULT_LOCALE: z.enum(locales),
});

// hardcode-ok: taille de clé imposée par AES-256 (technique, sans signification métier)
export const PLATE_KEY_BYTES = 32;

const plateKey = z.base64().refine((value) => Buffer.from(value, "base64").length === PLATE_KEY_BYTES, {
  message: "une clé de plaque doit faire 32 octets (openssl rand -base64 32).",
});
// Identifiant de clé : court, sans « : » (séparateur du format stocké), ex. « 2026-12 » ou « k1 ».
const keyId = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/, "identifiant de clé : lettres, chiffres, « - » ou « _ »");

/** « id:clé,id:clé » → [{ id, key }] (anciennes clés, conservées pour déchiffrer après une rotation). */
const previousPlateKeys = z
  .string()
  .default("")
  .transform((value, ctx) =>
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const separator = entry.indexOf(":");
        const parsed = z
          .object({ id: keyId, key: plateKey })
          .safeParse({ id: entry.slice(0, separator), key: entry.slice(separator + 1) });
        if (separator < 1 || !parsed.success) {
          ctx.addIssue({ code: "custom", message: "format attendu : id:clé_base64,id:clé_base64" });
          return z.NEVER;
        }
        return parsed.data;
      }),
  );

export const serverEnvSchema = z
  .object({
    // Règle Neon : l'application passe par le pooler (hôte "...-pooler...").
    DATABASE_URL: z
      .url({ protocol: /^postgres(ql)?$/ })
      .refine((value) => new URL(value).hostname.includes("-pooler"), {
        message: "DATABASE_URL doit utiliser l'hôte pooler de Neon (\"-pooler\").",
      }),
    // Plaques (AES-256-GCM) : clé active et son identifiant, inscrit dans chaque plaque chiffrée.
    PLATE_ENCRYPTION_KEY: plateKey,
    PLATE_ENCRYPTION_KEY_ID: keyId,
    // Anciennes clés, après une rotation : « id:clé,id:clé » (facultatif).
    PLATE_ENCRYPTION_PREVIOUS_KEYS: previousPlateKeys,
    // En-tête HTTP qui porte l'adresse IP réelle du client, écrasé par l'hébergeur (ex. « x-forwarded-for »,
    // « x-real-ip », « cf-connecting-ip »). Dépend de l'hébergeur : voir le cahier des charges, §12.
    CLIENT_IP_HEADER: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/, "nom d'en-tête HTTP invalide (lettres, chiffres et « - »)"),
    // Secret du hachage (HMAC) des adresses IP pour la limite de création de demandes : l'IP n'est jamais stockée en clair.
    RATE_LIMIT_IP_SECRET: z.base64().refine((value) => Buffer.from(value, "base64").length >= PLATE_KEY_BYTES, {
      message: "RATE_LIMIT_IP_SECRET doit faire au moins 32 octets (openssl rand -base64 32).",
    }),
  })
  .superRefine((env, ctx) => {
    const ids = [env.PLATE_ENCRYPTION_KEY_ID, ...env.PLATE_ENCRYPTION_PREVIOUS_KEYS.map((k) => k.id)];
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: "custom",
        path: ["PLATE_ENCRYPTION_PREVIOUS_KEYS"],
        message: "identifiants de clé en double (la clé active ne doit pas figurer parmi les anciennes)",
      });
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Intégrations (inscription des garages, F8) : validées au démarrage du serveur (instrumentation.ts), mais pas par
 * les scripts de données, qui n'en ont pas besoin.
 */
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optionalText = z.preprocess(emptyToUndefined, z.string().trim().min(1).optional());
const optionalUrl = z.preprocess(
  emptyToUndefined,
  z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, "")).optional(),
);
/**
 * Expéditeur alphanumérique d'un SMS : 11 caractères au plus (limite des réseaux mobiles), lettres et chiffres
 * seulement (en France, les caractères spéciaux sont interdits), au moins une lettre.
 */
export const smsSender = z.string().regex(/^(?=.*[A-Za-z])[A-Za-z0-9]{1,11}$/, "11 lettres ou chiffres au plus, dont une lettre");

export const integrationEnvSchema = z.object({
  // Adresse publique du site, pour les liens envoyés par e-mail (ex. https://exemple.fr, http://localhost:3000).
  APP_BASE_URL: z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, "")),
  // Registre des entreprises, France : API Recherche d'entreprises (https://recherche-entreprises.api.gouv.fr).
  COMPANY_REGISTRY_FR_URL: z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, "")),
  // User-Agent explicite, recommandé par l'API (nom du service et moyen de contact).
  COMPANY_REGISTRY_USER_AGENT: z.string().trim().min(1),
  // Géocodage des adresses, France : service de géocodage de la Géoplateforme (Base Adresse Nationale),
  // https://data.geopf.fr/geocodage (l'ancienne adresse api-adresse.data.gouv.fr est dépréciée).
  GEOCODER_FR_URL: z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, "")),
  // User-Agent des requêtes de géocodage (nom du service et moyen de contact).
  GEOCODER_USER_AGENT: z.string().trim().min(1),
  // Envoi des e-mails (lib/notify) : « console » (développement et tests : message affiché dans la console du serveur,
  // rien n'est envoyé) ou « resend » (Resend, envoi depuis l'Irlande ; voir le cahier des charges, §6).
  NOTIFY_EMAIL_ADAPTER: z.enum(["console", "resend"]),
  // Expéditeur des e-mails, ex. « Nom du service <notifications@notif.exemple.fr> » (domaine vérifié chez Resend).
  NOTIFY_EMAIL_FROM: optionalText,
  // Resend : adresse de l'API (https://api.resend.com) et clé d'API (droit « envoi » seulement).
  RESEND_API_URL: optionalUrl,
  RESEND_API_KEY: optionalText,
  // Envoi des SMS : « console » (développement et tests), « ovh » (OVHcloud SMS, France) ou « twilio » (région IE1).
  NOTIFY_SMS_ADAPTER: z.enum(["console", "ovh", "twilio"]),
  // Expéditeur alphanumérique des SMS (France : obligatoire pour les SMS d'entreprise, sans caractère spécial).
  NOTIFY_SMS_SENDER: z.preprocess(emptyToUndefined, smsSender.optional()),
  // OVHcloud : adresse de l'API (Europe : https://eu.api.ovh.com/1.0), clés d'application et de consommateur
  // (droit POST /sms/*/jobs seulement), nom du service SMS (« sms-xx00000-1 »).
  OVH_API_URL: optionalUrl,
  OVH_APPLICATION_KEY: optionalText,
  OVH_APPLICATION_SECRET: optionalText,
  OVH_CONSUMER_KEY: optionalText,
  OVH_SMS_SERVICE_NAME: z.preprocess(emptyToUndefined, z.string().regex(/^sms-[a-z0-9-]+$/, "nom du service SMS OVHcloud (sms-…)").optional()),
  // Twilio : adresse de l'API de la région (IE1 : https://api.dublin.ie1.twilio.com), compte, clé d'API de la région.
  TWILIO_API_URL: optionalUrl,
  TWILIO_ACCOUNT_SID: z.preprocess(emptyToUndefined, z.string().regex(/^AC[0-9a-f]{32}$/, "identifiant de compte Twilio (AC…)").optional()),
  TWILIO_API_KEY_SID: z.preprocess(emptyToUndefined, z.string().regex(/^SK[0-9a-f]{32}$/, "identifiant de clé d'API Twilio (SK…)").optional()),
  TWILIO_API_KEY_SECRET: optionalText,
  // Envoi WhatsApp : « console » (développement et tests) ou « meta » (API WhatsApp Cloud de Meta, modèles « utility »).
  NOTIFY_WHATSAPP_ADAPTER: z.enum(["console", "meta"]),
  // Meta : adresse de l'API Graph avec sa version (ex. https://graph.facebook.com/v23.0), identifiant du numéro
  // WhatsApp Business, jeton d'accès d'un utilisateur système (droit whatsapp_business_messaging).
  WHATSAPP_API_URL: optionalUrl,
  WHATSAPP_PHONE_NUMBER_ID: z.preprocess(emptyToUndefined, z.string().regex(/^\d+$/, "identifiant numérique du numéro WhatsApp").optional()),
  WHATSAPP_ACCESS_TOKEN: optionalText,
  // Facultatif (tests e2e) : dossier où l'adaptateur « console » écrit aussi chaque message (un fichier JSON).
  NOTIFY_OUTBOX_DIR: optionalText,
}).superRefine((env, ctx) => {
  const required: Record<string, readonly (keyof typeof env)[]> = {
    resend: ["NOTIFY_EMAIL_FROM", "RESEND_API_URL", "RESEND_API_KEY"],
    ovh: ["NOTIFY_SMS_SENDER", "OVH_API_URL", "OVH_APPLICATION_KEY", "OVH_APPLICATION_SECRET", "OVH_CONSUMER_KEY", "OVH_SMS_SERVICE_NAME"],
    twilio: ["NOTIFY_SMS_SENDER", "TWILIO_API_URL", "TWILIO_ACCOUNT_SID", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET"],
    meta: ["WHATSAPP_API_URL", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN"],
  };
  for (const adapter of [env.NOTIFY_EMAIL_ADAPTER, env.NOTIFY_SMS_ADAPTER, env.NOTIFY_WHATSAPP_ADAPTER]) {
    for (const key of required[adapter] ?? []) {
      if (env[key] === undefined) ctx.addIssue({ code: "custom", path: [key], message: `obligatoire avec l'adaptateur « ${adapter} »` });
    }
  }
});

export type IntegrationEnv = z.infer<typeof integrationEnvSchema>;

export function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
}
