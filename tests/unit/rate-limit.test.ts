import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { clientIp } from "@/lib/http/client-ip";
import { hashSubject } from "@/lib/rate-limit/hash";

describe("limite par adresse IP", () => {
  const secret = randomBytes(32);

  it("ne garde de l'IP qu'une empreinte stable, dépendante du secret", () => {
    const hash = hashSubject("203.0.113.7", secret);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("203.0.113.7");
    expect(hashSubject("203.0.113.7", secret)).toBe(hash);
    expect(hashSubject("203.0.113.8", secret)).not.toBe(hash);
    expect(hashSubject("203.0.113.7", randomBytes(32))).not.toBe(hash);
  });

  it("lit l'IP dans l'en-tête paramétré (première adresse d'une liste)", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.7, 10.0.0.1",
      "x-real-ip": "198.51.100.2",
      "cf-connecting-ip": "192.0.2.9",
    });
    expect(clientIp(headers, "x-forwarded-for")).toBe("203.0.113.7");
    expect(clientIp(headers, "x-real-ip")).toBe("198.51.100.2");
    expect(clientIp(headers, "cf-connecting-ip")).toBe("192.0.2.9");
  });

  it("n'utilise pas un autre en-tête que celui paramétré", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7" }), "x-real-ip")).toBe("unknown");
    expect(clientIp(new Headers(), "x-forwarded-for")).toBe("unknown");
  });
});
