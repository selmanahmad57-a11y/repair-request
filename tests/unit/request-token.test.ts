import { describe, expect, it } from "vitest";
import { generateAccessToken, hashAccessToken, isAcceptableToken, MIN_TOKEN_BITS, tokenBits } from "@/lib/requests/token";

describe("jeton d'accès d'une demande", () => {
  it("porte au moins 128 bits (256 générés) et reste unique", () => {
    const tokens = new Set(Array.from({ length: 1000 }, generateAccessToken));
    expect(tokens.size).toBe(1000);
    for (const token of tokens) {
      expect(tokenBits(token)).toBeGreaterThanOrEqual(MIN_TOKEN_BITS);
      expect(tokenBits(token)).toBe(256);
      expect(isAcceptableToken(token)).toBe(true);
    }
  });

  it("refuse un jeton trop court ou mal formé", () => {
    const bytes = (n: number) => Buffer.alloc(n, 7).toString("base64url");
    expect(isAcceptableToken(bytes(15))).toBe(false); // 120 bits
    expect(isAcceptableToken(bytes(16))).toBe(true); // 128 bits
    expect(isAcceptableToken("pas-un-jeton")).toBe(false);
    expect(isAcceptableToken("")).toBe(false);
    expect(isAcceptableToken(`${bytes(32)}=`)).toBe(false); // remplissage
    expect(isAcceptableToken(`${bytes(32)}/`)).toBe(false); // hors base64url
    expect(isAcceptableToken(`${bytes(32).slice(0, -1)}B`)).toBe(false); // non canonique (bits parasites)
  });

  it("n'est stocké que sous forme d'empreinte", () => {
    const token = generateAccessToken();
    expect(hashAccessToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashAccessToken(token)).not.toContain(token);
  });
});
