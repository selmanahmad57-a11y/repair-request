import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { serverEnvSchema } from "@/lib/env-schema";
import { decryptPlate, encryptPlate, plateKeyId, rewrapPlate, type PlateKeyring } from "@/lib/plate/crypto";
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
  it("l'exemple affiché de chaque pays respecte son format (fiche du pays)", () => {
    for (const country of readSeedData().countries) {
      if (country.plateExample !== null) expect(checkPlate(country.plateExample, country.platePattern), country.code).toMatchObject({ ok: true });
    }
    expect(france?.plateExample).toBeTruthy();
  });
});

function keyring(activeId: string, active: Buffer, previous: Record<string, Buffer> = {}): PlateKeyring {
  return { active: { id: activeId, key: active }, keys: new Map([...Object.entries(previous), [activeId, active]]) };
}

describe("plaque : chiffrement", () => {
  const key = randomBytes(32);
  const ring = keyring("k1", key);

  it("chiffre sans laisser la plaque en clair, avec l'id de clé, et déchiffre", () => {
    const stored = encryptPlate("AB-123-CD", ring);
    expect(stored).toMatch(/^v1:k1:[\w-]+:[\w-]+:[\w-]+$/);
    expect(plateKeyId(stored)).toBe("k1");
    expect(stored).not.toContain("AB-123-CD");
    expect(stored).not.toContain("AB123CD");
    expect(decryptPlate(stored, ring)).toBe("AB-123-CD");
  });
  it("produit un chiffré différent à chaque fois (IV aléatoire)", () => {
    expect(encryptPlate("AB-123-CD", ring)).not.toBe(encryptPlate("AB-123-CD", ring));
  });
  it("refuse une clé inconnue, une mauvaise clé ou un chiffré altéré", () => {
    const stored = encryptPlate("AB-123-CD", ring);
    expect(() => decryptPlate(stored, keyring("k2", randomBytes(32)))).toThrow("Clé de plaque inconnue");
    expect(() => decryptPlate(stored, keyring("k1", randomBytes(32)))).toThrow();
    const [format, id, iv, tag, data] = stored.split(":");
    const tampered = [format, id, iv, tag, `${data?.startsWith("A") ? "B" : "A"}${data?.slice(1)}`].join(":");
    expect(() => decryptPlate(tampered, ring)).toThrow();
    expect(() => decryptPlate("v1:k1:abc", ring)).toThrow("Format");
  });
});

describe("plaque : rotation de clé", () => {
  const oldKey = randomBytes(32);
  const newKey = randomBytes(32);
  const before = keyring("k1", oldKey);
  const after = keyring("k2", newKey, { k1: oldKey });

  it("les anciennes plaques restent lisibles après le changement de clé", () => {
    const old = encryptPlate("AB-123-CD", before);
    expect(decryptPlate(old, after)).toBe("AB-123-CD");
    expect(plateKeyId(encryptPlate("EF-456-GH", after))).toBe("k2");
  });
  it("rechiffre une ancienne plaque avec la clé active", () => {
    const old = encryptPlate("AB-123-CD", before);
    const rewrapped = rewrapPlate(old, after);
    expect(plateKeyId(rewrapped)).toBe("k2");
    expect(decryptPlate(rewrapped, keyring("k2", newKey))).toBe("AB-123-CD");
    expect(rewrapPlate(rewrapped, after)).toBe(rewrapped);
  });
});

describe("variables d'environnement des plaques", () => {
  const base = {
    DATABASE_URL: "postgresql://u:p@ep-test-123-pooler.eu-central-1.aws.neon.tech/db",
    PLATE_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    PLATE_ENCRYPTION_KEY_ID: "k2",
    RATE_LIMIT_IP_SECRET: randomBytes(32).toString("base64"),
    CLIENT_IP_HEADER: "x-forwarded-for",
  };
  it("exige une clé de 32 octets et un identifiant", () => {
    expect(serverEnvSchema.safeParse(base).success).toBe(true);
    expect(serverEnvSchema.safeParse({ ...base, PLATE_ENCRYPTION_KEY: randomBytes(16).toString("base64") }).success).toBe(false);
    expect(serverEnvSchema.safeParse({ ...base, PLATE_ENCRYPTION_KEY_ID: undefined }).success).toBe(false);
    expect(serverEnvSchema.safeParse({ ...base, PLATE_ENCRYPTION_KEY_ID: "k:2" }).success).toBe(false);
  });
  it("lit les anciennes clés « id:clé,id:clé »", () => {
    const k0 = randomBytes(32).toString("base64");
    const k1 = randomBytes(32).toString("base64");
    const parsed = serverEnvSchema.parse({ ...base, PLATE_ENCRYPTION_PREVIOUS_KEYS: `k0:${k0}, k1:${k1}` });
    expect(parsed.PLATE_ENCRYPTION_PREVIOUS_KEYS).toEqual([
      { id: "k0", key: k0 },
      { id: "k1", key: k1 },
    ]);
    expect(serverEnvSchema.parse(base).PLATE_ENCRYPTION_PREVIOUS_KEYS).toEqual([]);
  });
  it("refuse une ancienne clé mal formée ou un identifiant en double", () => {
    expect(serverEnvSchema.safeParse({ ...base, PLATE_ENCRYPTION_PREVIOUS_KEYS: "k1" }).success).toBe(false);
    expect(serverEnvSchema.safeParse({ ...base, PLATE_ENCRYPTION_PREVIOUS_KEYS: `k2:${base.PLATE_ENCRYPTION_KEY}` }).success).toBe(false);
  });
  it("exige le secret de hachage des IP", () => {
    expect(serverEnvSchema.safeParse({ ...base, RATE_LIMIT_IP_SECRET: undefined }).success).toBe(false);
  });
});
