import { z } from "zod";
import { locales } from "@/i18n/locales.generated";
import { expectedName, NEON_STORAGE_VARIABLES, resolveNeonStorage } from "@/lib/storage/neon-env";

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
    // Tâches planifiées (/api/jobs/*) : secret attendu dans « Authorization: Bearer … ». Absent : tâches désactivées.
    CRON_SECRET: z.preprocess((value) => (value === "" ? undefined : value), z.string().min(PLATE_KEY_BYTES).optional()),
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
// Région de signature S3 (ex. eu-central-1) et nom de compartiment S3.
const storageRegion = z.preprocess(emptyToUndefined, z.string().regex(/^[a-z]{2}-[a-z]+-\d$/, "région (ex. eu-central-1)").optional());
export const bucketName = z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, "nom de compartiment S3");
const optionalUrl = z.preprocess(
  emptyToUndefined,
  z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, "")).optional(),
);
/**
 * Expéditeur alphanumérique d'un SMS : 11 caractères au plus (limite des réseaux mobiles), lettres et chiffres
 * seulement (en France, les caractères spéciaux sont interdits), au moins une lettre.
 */
export const smsSender = z.string().regex(/^(?=.*[A-Za-z])[A-Za-z0-9]{1,11}$/, "11 lettres ou chiffres au plus, dont une lettre");

/**
 * Clé d'un compte de service Google Cloud (fichier JSON téléchargé dans la console), encodée en base64 pour tenir sur
 * une ligne : on n'en garde que l'adresse du compte, la clé privée et l'adresse d'échange du jeton.
 */
const serviceAccountKey = z.base64().transform((value, ctx) => {
  const parsed = z
    .object({ client_email: z.email(), private_key: z.string().includes("PRIVATE KEY"), token_uri: z.url({ protocol: /^https$/ }) })
    .safeParse((() => {
      try {
        return JSON.parse(Buffer.from(value, "base64").toString("utf8"));
      } catch {
        return null;
      }
    })());
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "clé de compte de service invalide (fichier JSON de Google Cloud, en base64)" });
    return z.NEVER;
  }
  return { clientEmail: parsed.data.client_email, privateKey: parsed.data.private_key, tokenUri: parsed.data.token_uri };
});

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
  // Envoi des SMS : « console » (développement et tests), « ovh » (OVHcloud SMS, France), « twilio » (région IE1) ou
  // « disabled » (aucun SMS : ouverture sans compte SMS ; l'e-mail devient obligatoire si WhatsApp est aussi désactivé).
  NOTIFY_SMS_ADAPTER: z.enum(["console", "ovh", "twilio", "disabled"]),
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
  // Envoi WhatsApp : « console » (développement et tests), « meta » (API WhatsApp Cloud de Meta, modèles « utility »)
  // ou « disabled » (aucun message WhatsApp, case d'accord masquée dans le formulaire de contact).
  NOTIFY_WHATSAPP_ADAPTER: z.enum(["console", "meta", "disabled"]),
  // Meta : adresse de l'API Graph avec sa version (ex. https://graph.facebook.com/v23.0), identifiant du numéro
  // WhatsApp Business, jeton d'accès d'un utilisateur système (droit whatsapp_business_messaging).
  WHATSAPP_API_URL: optionalUrl,
  WHATSAPP_PHONE_NUMBER_ID: z.preprocess(emptyToUndefined, z.string().regex(/^\d+$/, "identifiant numérique du numéro WhatsApp").optional()),
  WHATSAPP_ACCESS_TOKEN: optionalText,
  // IA (lib/ai) : « fake » (développement et tests : réponses factices, aucun appel) ou « vertex » (Gemini sur
  // Vertex AI, multirégion UE ; cahier des charges, annexe A).
  AI_ADAPTER: z.enum(["fake", "vertex"]),
  // Vertex AI : adresse de l'API de la multirégion UE (https://aiplatform.eu.rep.googleapis.com/v1), projet Google
  // Cloud, emplacement (« eu »), modèle (ex. gemini-3.5-flash-lite) et clé du compte de service (JSON en base64).
  VERTEX_API_URL: optionalUrl,
  VERTEX_PROJECT_ID: z.preprocess(emptyToUndefined, z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/, "identifiant de projet Google Cloud").optional()),
  VERTEX_LOCATION: z.preprocess(emptyToUndefined, z.string().regex(/^[a-z0-9-]+$/, "emplacement Vertex AI (ex. « eu »)").optional()),
  VERTEX_MODEL: z.preprocess(emptyToUndefined, z.string().regex(/^[a-z0-9.-]+$/, "identifiant de modèle (ex. gemini-3.5-flash-lite)").optional()),
  VERTEX_SERVICE_ACCOUNT_KEY: z.preprocess(emptyToUndefined, serviceAccountKey.optional()),
  // Stockage des photos et messages vocaux (lib/storage) : « memory » par défaut (développement et tests : en mémoire,
  // perdu au redémarrage) ou « neon » (stockage objet de Neon, compatible S3 ; cahier des charges, annexe A).
  STORAGE_ADAPTER: z.preprocess(emptyToUndefined, z.enum(["memory", "neon"]).default("memory")),
  // Neon : point d'accès S3 de la branche (https://<branche>.storage.<…>.aws.neon.tech), région de signature, clé
  // d'accès et secret (droits storage:read et storage:write). Chaque valeur peut aussi venir du nom AWS_* standard
  // que `neon deploy` écrit dans .env.local (AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID,
  // AWS_SECRET_ACCESS_KEY) ; NEON_STORAGE_* est prioritaire (lib/storage/neon-env.ts).
  NEON_STORAGE_ENDPOINT: optionalUrl,
  NEON_STORAGE_REGION: storageRegion,
  // Compartiment : facultatif, paramètre media.storage_bucket par défaut (compartiment déclaré dans neon.ts).
  NEON_STORAGE_BUCKET: z.preprocess(emptyToUndefined, bucketName.optional()),
  NEON_STORAGE_ACCESS_KEY_ID: optionalText,
  NEON_STORAGE_SECRET_ACCESS_KEY: optionalText,
  AWS_ENDPOINT_URL_S3: optionalUrl,
  AWS_REGION: storageRegion,
  AWS_ACCESS_KEY_ID: optionalText,
  AWS_SECRET_ACCESS_KEY: optionalText,
  // Facultatif (tests e2e) : dossier où l'adaptateur « console » écrit aussi chaque message (un fichier JSON).
  NOTIFY_OUTBOX_DIR: optionalText,
}).superRefine((env, ctx) => {
  const required: Record<string, readonly (keyof typeof env)[]> = {
    resend: ["NOTIFY_EMAIL_FROM", "RESEND_API_URL", "RESEND_API_KEY"],
    ovh: ["NOTIFY_SMS_SENDER", "OVH_API_URL", "OVH_APPLICATION_KEY", "OVH_APPLICATION_SECRET", "OVH_CONSUMER_KEY", "OVH_SMS_SERVICE_NAME"],
    twilio: ["NOTIFY_SMS_SENDER", "TWILIO_API_URL", "TWILIO_ACCOUNT_SID", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET"],
    meta: ["WHATSAPP_API_URL", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN"],
    vertex: ["VERTEX_API_URL", "VERTEX_PROJECT_ID", "VERTEX_LOCATION", "VERTEX_MODEL", "VERTEX_SERVICE_ACCOUNT_KEY"],
  };
  const adapters = [env.NOTIFY_EMAIL_ADAPTER, env.NOTIFY_SMS_ADAPTER, env.NOTIFY_WHATSAPP_ADAPTER, env.AI_ADAPTER, env.STORAGE_ADAPTER];
  for (const adapter of adapters) {
    for (const key of required[adapter] ?? []) {
      if (env[key] === undefined) ctx.addIssue({ code: "custom", path: [key], message: `obligatoire avec l'adaptateur « ${adapter} »` });
    }
  }
  if (env.STORAGE_ADAPTER === "neon") {
    for (const field of resolveNeonStorage(env).missing) {
      ctx.addIssue({ code: "custom", path: [NEON_STORAGE_VARIABLES[field][0]], message: `obligatoire avec l'adaptateur « neon » : ${expectedName(field)}` });
    }
  }
});

export type IntegrationEnv = z.infer<typeof integrationEnvSchema>;

export function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
}
