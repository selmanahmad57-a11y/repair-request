import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { serverEnvSchema } from "@/lib/env-schema";
import { decryptPlate, encryptPlate } from "@/lib/plate/crypto";
import { checkPlate, normalizePlate } from "@/lib/plate/format";
import { readSeedData } from "@/scripts/seed/data";

const france = readSeedData().countries.find((c) => c.code === "FR");
const pattern = france?.platePattern ?? "$^";

describe("plaque : format", () => {
  it("normalise casse et espaces", () => {
    expect(normalizePlate("  ab-123-cd ")).toBe("AB-123-CD");
    expect(normalizePlate("1234   ab  49")).toBe("1234 AB 49");
  });
  it("valide selon le format du pays (seed FR)", () => {
    expect(checkPlate("ab-123-cd", pattern)).toEqual({ ok: true, plate: "AB-123-CD" });
    expect(checkPlate("123 abc 2a", pattern)).toEqual({ ok: true, plate: "123 ABC 2A" });
    expect(checkPlate("AB-12-CD", pattern)).toEqual({ ok: false });
    expect(checkPlate("", pattern)).toEqual({ ok: false });
  });
});

describe("plaque : chiffrement", () => {
  const key = randomBytes(32);

  it("chiffre sans laisser la plaque en clair, et déchiffre", () => {
    const stored = encryptPlate("AB-123-CD", key);
    expect(stored).toMatch(/^v1:/);
    expect(stored).not.toContain("AB-123-CD");
    expect(stored).not.toContain("AB123CD");
    expect(decryptPlate(stored, key)).toBe("AB-123-CD");
  });
  it("produit un chiffré différent à chaque fois (IV aléatoire)", () => {
    expect(encryptPlate("AB-123-CD", key)).not.toBe(encryptPlate("AB-123-CD", key));
  });
  it("refuse une mauvaise clé ou un chiffré altéré", () => {
    const stored = encryptPlate("AB-123-CD", key);
    expect(() => decryptPlate(stored, randomBytes(32))).toThrow();
    const [v, iv, tag, data] = stored.split(":");
    const tampered = [v, iv, tag, `${data?.startsWith("A") ? "B" : "A"}${data?.slice(1)}`].join(":");
    expect(() => decryptPlate(tampered, key)).toThrow();
  });
});

describe("PLATE_ENCRYPTION_KEY", () => {
  const url = "postgresql://u:p@ep-test-123-pooler.eu-central-1.aws.neon.tech/db";
  it("exige 32 octets en base64", () => {
    expect(serverEnvSchema.safeParse({ DATABASE_URL: url, PLATE_ENCRYPTION_KEY: randomBytes(32).toString("base64") }).success).toBe(true);
    expect(serverEnvSchema.safeParse({ DATABASE_URL: url, PLATE_ENCRYPTION_KEY: randomBytes(16).toString("base64") }).success).toBe(false);
    expect(serverEnvSchema.safeParse({ DATABASE_URL: url }).success).toBe(false);
  });
});
