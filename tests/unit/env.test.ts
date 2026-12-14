import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { integrationEnvSchema, publicEnvSchema, serverEnvSchema } from "@/lib/env-schema";

const SECRETS = {
  PLATE_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  PLATE_ENCRYPTION_KEY_ID: "k1",
  RATE_LIMIT_IP_SECRET: randomBytes(32).toString("base64"),
  CLIENT_IP_HEADER: "x-forwarded-for",
};

describe("serverEnvSchema", () => {
  it("accepte une URL Neon passant par le pooler", () => {
    const result = serverEnvSchema.safeParse({
      DATABASE_URL: "postgresql://u:p@ep-test-123-pooler.eu-central-1.aws.neon.tech/db?sslmode=require",
      ...SECRETS,
    });
    expect(result.success).toBe(true);
  });

  it("refuse une URL directe (sans pooler)", () => {
    const result = serverEnvSchema.safeParse({
      DATABASE_URL: "postgresql://u:p@ep-test-123.eu-central-1.aws.neon.tech/db?sslmode=require",
      ...SECRETS,
    });
    expect(result.success).toBe(false);
  });

  it("refuse une variable absente", () => {
    expect(serverEnvSchema.safeParse({}).success).toBe(false);
  });
});

describe("CLIENT_IP_HEADER", () => {
  const env = {
    DATABASE_URL: "postgresql://u:p@ep-test-123-pooler.eu-central-1.aws.neon.tech/db?sslmode=require",
    ...SECRETS,
  };
  it("est obligatoire et normalisé en minuscules", () => {
    expect(serverEnvSchema.parse({ ...env, CLIENT_IP_HEADER: " X-Real-IP " }).CLIENT_IP_HEADER).toBe("x-real-ip");
    expect(serverEnvSchema.safeParse({ ...env, CLIENT_IP_HEADER: undefined }).success).toBe(false);
  });
  it("refuse un nom d'en-tête invalide", () => {
    expect(serverEnvSchema.safeParse({ ...env, CLIENT_IP_HEADER: "x forwarded: for" }).success).toBe(false);
  });
});

describe("publicEnvSchema", () => {
  it("n'accepte comme langue par défaut qu'une langue ayant un fichier de traduction", () => {
    expect(publicEnvSchema.safeParse({ NEXT_PUBLIC_DEFAULT_LOCALE: "fr" }).success).toBe(true);
    expect(publicEnvSchema.safeParse({ NEXT_PUBLIC_DEFAULT_LOCALE: "xx" }).success).toBe(false);
  });
});

describe("integrationEnvSchema", () => {
  const env = {
    APP_BASE_URL: "https://exemple.fr/",
    COMPANY_REGISTRY_FR_URL: "https://recherche-entreprises.api.gouv.fr",
    COMPANY_REGISTRY_USER_AGENT: "service (contact@exemple.fr)",
    GEOCODER_FR_URL: "https://data.geopf.fr/geocodage/",
    GEOCODER_USER_AGENT: "service (contact@exemple.fr)",
    NOTIFY_EMAIL_ADAPTER: "console",
    NOTIFY_SMS_ADAPTER: "console",
    NOTIFY_WHATSAPP_ADAPTER: "console",
    AI_ADAPTER: "fake",
  };
  it("accepte une configuration complète, sans « / » final", () => {
    expect(integrationEnvSchema.parse(env).APP_BASE_URL).toBe("https://exemple.fr");
    expect(integrationEnvSchema.parse(env).GEOCODER_FR_URL).toBe("https://data.geopf.fr/geocodage");
  });
  it("refuse un adaptateur d'e-mail inconnu ou une URL invalide", () => {
    expect(integrationEnvSchema.safeParse({ ...env, NOTIFY_EMAIL_ADAPTER: "smtp" }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...env, APP_BASE_URL: "exemple.fr" }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...env, GEOCODER_FR_URL: undefined }).success).toBe(false);
  });
  it("NOTIFY_OUTBOX_DIR vide (comme dans .env.example) : considéré comme absent", () => {
    expect(integrationEnvSchema.parse({ ...env, NOTIFY_OUTBOX_DIR: "" }).NOTIFY_OUTBOX_DIR).toBeUndefined();
  });

  it("NOTIFY_SMS_ADAPTER est obligatoire", () => {
    expect(integrationEnvSchema.safeParse({ ...env, NOTIFY_SMS_ADAPTER: undefined }).success).toBe(false);
  });
  it("Resend : URL, clé et expéditeur obligatoires", () => {
    expect(integrationEnvSchema.safeParse({ ...env, NOTIFY_EMAIL_ADAPTER: "resend", RESEND_API_KEY: "re_x" }).success).toBe(false);
    const resend = {
      ...env,
      NOTIFY_EMAIL_ADAPTER: "resend",
      RESEND_API_URL: "https://api.resend.com/",
      RESEND_API_KEY: "re_x",
      NOTIFY_EMAIL_FROM: "Service <n@notif.exemple.fr>",
    };
    expect(integrationEnvSchema.parse(resend).RESEND_API_URL).toBe("https://api.resend.com");
  });
  it("Twilio : identifiants au bon format et expéditeur alphanumérique sans caractère spécial", () => {
    const twilio = {
      ...env,
      NOTIFY_SMS_ADAPTER: "twilio",
      TWILIO_API_URL: "https://api.dublin.ie1.twilio.com",
      TWILIO_ACCOUNT_SID: `AC${"0".repeat(32)}`,
      TWILIO_API_KEY_SID: `SK${"0".repeat(32)}`,
      TWILIO_API_KEY_SECRET: "secret",
      NOTIFY_SMS_SENDER: "RepairReq",
    };
    expect(integrationEnvSchema.safeParse(twilio).success).toBe(true);
    expect(integrationEnvSchema.safeParse({ ...twilio, NOTIFY_SMS_SENDER: "Repair-Req" }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...twilio, NOTIFY_SMS_SENDER: "RepairRequest" }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...twilio, NOTIFY_SMS_SENDER: "12345" }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...twilio, TWILIO_ACCOUNT_SID: "AC123" }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...twilio, TWILIO_API_KEY_SECRET: "" }).success).toBe(false);
  });
  it("OVHcloud : clés, nom du service et expéditeur obligatoires", () => {
    const ovh = {
      ...env,
      NOTIFY_SMS_ADAPTER: "ovh",
      OVH_API_URL: "https://eu.api.ovh.com/1.0",
      OVH_APPLICATION_KEY: "ak",
      OVH_APPLICATION_SECRET: "as",
      OVH_CONSUMER_KEY: "ck",
      OVH_SMS_SERVICE_NAME: "sms-ab12345-1",
      NOTIFY_SMS_SENDER: "RepairReq",
    };
    expect(integrationEnvSchema.safeParse(ovh).success).toBe(true);
    expect(integrationEnvSchema.safeParse({ ...ovh, NOTIFY_SMS_SENDER: "" }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...ovh, OVH_SMS_SERVICE_NAME: "mon-service" }).success).toBe(false);
  });
  it("WhatsApp (Meta) : adresse de l'API, numéro et jeton obligatoires", () => {
    const meta = {
      ...env,
      NOTIFY_WHATSAPP_ADAPTER: "meta",
      WHATSAPP_API_URL: "https://graph.facebook.com/v23.0",
      WHATSAPP_PHONE_NUMBER_ID: "106540352242922",
      WHATSAPP_ACCESS_TOKEN: "EAAG",
    };
    expect(integrationEnvSchema.safeParse(meta).success).toBe(true);
    expect(integrationEnvSchema.safeParse({ ...meta, WHATSAPP_ACCESS_TOKEN: undefined }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...env, NOTIFY_WHATSAPP_ADAPTER: undefined }).success).toBe(false);
  });
});
