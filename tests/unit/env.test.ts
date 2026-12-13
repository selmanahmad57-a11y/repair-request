import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { publicEnvSchema, serverEnvSchema } from "@/lib/env-schema";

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
