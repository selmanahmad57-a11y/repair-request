import { describe, expect, it } from "vitest";
import { appEnvironment, ProductionConfigError, productionProblems } from "@/lib/production-guards";

const ready = {
  STORAGE_ADAPTER: "neon",
  // Noms écrits par `neon deploy` (repli des NEON_STORAGE_*).
  AWS_ENDPOINT_URL_S3: "https://br-x.storage.c-9.eu-central-1.aws.neon.tech",
  AWS_REGION: "eu-central-1",
  AWS_ACCESS_KEY_ID: "id",
  AWS_SECRET_ACCESS_KEY: "secret",
  AI_ADAPTER: "vertex",
  NOTIFY_EMAIL_ADAPTER: "resend",
  NOTIFY_SMS_ADAPTER: "ovh",
  NOTIFY_WHATSAPP_ADAPTER: "meta",
  CRON_SECRET: "x".repeat(64),
  PLATE_ENCRYPTION_KEY: "clé",
  PLATE_ENCRYPTION_KEY_ID: "2027-01",
};
const controller = { name: "Société", address: "1 rue X, Angers", email: "rgpd@exemple.fr" };
const check = (env: Record<string, string | undefined>, c: typeof controller | undefined = controller) =>
  productionProblems({ env, controller: c, cronSecretMinLength: 32 });

describe("garde-fous de production", () => {
  it("environnement : APP_ENV, sinon production sous next start", () => {
    expect(appEnvironment({ NODE_ENV: "production" })).toBe("production");
    expect(appEnvironment({ NODE_ENV: "development" })).toBe("development");
    expect(appEnvironment({ NODE_ENV: "production", APP_ENV: "test" })).toBe("test");
    expect(() => appEnvironment({ APP_ENV: "prod" })).toThrow(/APP_ENV/);
  });

  it("configuration complète : aucun problème", () => {
    expect(check(ready)).toEqual([]);
  });

  it("chaque configuration de développement est signalée avec la variable à corriger", () => {
    const cases: [Record<string, string | undefined>, RegExp][] = [
      [{ STORAGE_ADAPTER: "memory" }, /^STORAGE_ADAPTER/],
      [{ STORAGE_ADAPTER: undefined }, /^STORAGE_ADAPTER/],
      [{ AI_ADAPTER: "fake" }, /^AI_ADAPTER/],
      [{ NOTIFY_EMAIL_ADAPTER: "console" }, /^NOTIFY_EMAIL_ADAPTER/],
      [{ NOTIFY_SMS_ADAPTER: "console" }, /^NOTIFY_SMS_ADAPTER/],
      [{ NOTIFY_WHATSAPP_ADAPTER: "console" }, /^NOTIFY_WHATSAPP_ADAPTER/],
      [{ CRON_SECRET: undefined }, /^CRON_SECRET : absent/],
      [{ CRON_SECRET: "court" }, /^CRON_SECRET : trop court/],
      [{ PLATE_ENCRYPTION_KEY: "" }, /^PLATE_ENCRYPTION_KEY :/],
      [{ PLATE_ENCRYPTION_KEY_ID: undefined }, /^PLATE_ENCRYPTION_KEY_ID/],
      [{ NOTIFY_OUTBOX_DIR: "/tmp/outbox" }, /^NOTIFY_OUTBOX_DIR/],
    ];
    for (const [override, expected] of cases) {
      const problems = check({ ...ready, ...override });
      expect(problems, JSON.stringify(override)).toHaveLength(1);
      expect(problems[0]).toMatch(expected);
    }
  });

  it("stockage « neon » incomplet : le message nomme la variable attendue et son équivalent AWS_*", () => {
    expect(check({ ...ready, AWS_REGION: undefined })).toEqual([expect.stringMatching(/^NEON_STORAGE_REGION \(ou AWS_REGION\) : absente/)]);
    expect(check({ ...ready, AWS_SECRET_ACCESS_KEY: "", NEON_STORAGE_SECRET_ACCESS_KEY: " " })).toEqual([
      expect.stringMatching(/^NEON_STORAGE_SECRET_ACCESS_KEY \(ou AWS_SECRET_ACCESS_KEY\) : absente/),
    ]);
    expect(check({ ...ready, AWS_ENDPOINT_URL_S3: undefined, NEON_STORAGE_ENDPOINT: "https://br-x.storage.neon.tech" })).toEqual([]);
  });

  it("SMS et WhatsApp « disabled » : ouverture permise sans ces comptes (l'e-mail reste obligatoire)", () => {
    expect(check({ ...ready, NOTIFY_SMS_ADAPTER: "disabled", NOTIFY_WHATSAPP_ADAPTER: "disabled" })).toEqual([]);
    expect(check({ ...ready, NOTIFY_SMS_ADAPTER: "console" })).toEqual([expect.stringMatching(/« disabled » pour ouvrir sans SMS/)]);
  });

  it("responsable du traitement vide : champs nommés ; base illisible : pas de faux signalement", () => {
    expect(check(ready, { name: "", address: " ", email: "rgpd@exemple.fr" })).toEqual([
      expect.stringMatching(/^Paramètre legal\.controller .*name, address/),
    ]);
    expect(check(ready, undefined)).toEqual([]);
  });

  it("tous les problèmes dans un seul message", () => {
    const problems = check({ STORAGE_ADAPTER: "memory", AI_ADAPTER: "fake", NOTIFY_EMAIL_ADAPTER: "console" }, { name: "", address: "", email: "" });
    const message = new ProductionConfigError(problems).message;
    for (const name of ["STORAGE_ADAPTER", "AI_ADAPTER", "NOTIFY_EMAIL_ADAPTER", "CRON_SECRET", "PLATE_ENCRYPTION_KEY", "legal.controller"]) {
      expect(message).toContain(name);
    }
  });
});
