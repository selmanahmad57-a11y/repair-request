import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  hotp,
  matchTotp,
  normalizeTotpCode,
  otpauthUri,
  totpCode,
  totpStep,
  TOTP_PERIOD_SECONDS,
} from "@/lib/admin/totp";

// Secret des vecteurs de test de la RFC 6238 (annexe B), SHA-1 ; codes réduits aux 6 derniers chiffres.
const RFC_SECRET = Buffer.from("12345678901234567890", "ascii");
const SECOND = 1000;

describe("TOTP (RFC 6238)", () => {
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("vecteur de la RFC à t=%i : %s", (seconds, code) => {
    expect(totpCode(RFC_SECRET, seconds * SECOND)).toBe(code);
  });

  it("HOTP (RFC 4226, annexe D) : compteurs 0 et 9", () => {
    expect(hotp(RFC_SECRET, 0)).toBe("755224");
    expect(hotp(RFC_SECRET, 9)).toBe("520489");
  });

  it("base32 : vecteurs RFC 4648 et aller-retour", () => {
    expect(base32Encode(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
    expect(base32Decode("mzxw 6ytb oi").toString()).toBe("foobar");
    const secret = generateTotpSecret();
    expect(base32Decode(base32Encode(secret)).equals(secret)).toBe(true);
    expect(() => base32Decode("MZXW1")).toThrow();
  });

  it("code saisi : espaces tolérés, 6 chiffres exactement", () => {
    expect(normalizeTotpCode(" 287 082 ")).toBe("287082");
    expect(normalizeTotpCode("28708")).toBeNull();
    expect(normalizeTotpCode("28708a")).toBeNull();
  });

  describe("vérification", () => {
    const now = 1234567890 * SECOND;
    const step = totpStep(now);
    const codeAt = (offset: number) => hotp(RFC_SECRET, step + offset);

    it("accepte le pas courant et ±fenêtre, refuse au-delà", () => {
      const check = { nowMs: now, windowSteps: 1, lastStep: null };
      expect(matchTotp(RFC_SECRET, codeAt(0), check)).toBe(step);
      expect(matchTotp(RFC_SECRET, codeAt(-1), check)).toBe(step - 1);
      expect(matchTotp(RFC_SECRET, codeAt(1), check)).toBe(step + 1);
      expect(matchTotp(RFC_SECRET, codeAt(2), check)).toBeNull();
      expect(matchTotp(RFC_SECRET, codeAt(1), { ...check, windowSteps: 0 })).toBeNull();
    });

    it("anti-rejeu : un code d'un pas déjà utilisé (ou antérieur) est refusé", () => {
      expect(matchTotp(RFC_SECRET, codeAt(0), { nowMs: now, windowSteps: 1, lastStep: step })).toBeNull();
      expect(matchTotp(RFC_SECRET, codeAt(-1), { nowMs: now, windowSteps: 1, lastStep: step - 1 })).toBeNull();
      expect(matchTotp(RFC_SECRET, codeAt(1), { nowMs: now, windowSteps: 1, lastStep: step })).toBe(step + 1);
    });

    it("refuse un code faux", () => {
      const wrong = String((Number(codeAt(0)) + 1) % 1_000_000).padStart(6, "0");
      expect(matchTotp(RFC_SECRET, wrong, { nowMs: now, windowSteps: 0, lastStep: null })).toBeNull();
    });
  });

  it("lien otpauth pour le QR code", () => {
    const uri = new URL(otpauthUri("repair-request", "admin@example.test", RFC_SECRET));
    expect(uri.protocol).toBe("otpauth:");
    expect(uri.host).toBe("totp");
    expect(decodeURIComponent(uri.pathname)).toBe("/repair-request:admin@example.test");
    expect(uri.searchParams.get("secret")).toBe(base32Encode(RFC_SECRET));
    expect(uri.searchParams.get("period")).toBe(String(TOTP_PERIOD_SECONDS));
    expect(uri.searchParams.get("digits")).toBe("6");
  });
});
