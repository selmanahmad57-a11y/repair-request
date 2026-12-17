import { describe, expect, it } from "vitest";
import { isAuthorizedJob } from "@/lib/jobs/secret";
import { contentSecurityPolicy, generateNonce, OWN_POLICY_PATH, SECURITY_HEADERS } from "@/lib/security/headers";

describe("tâches planifiées : secret comparé en temps constant", () => {
  const secret = "s".repeat(40);

  it("n'accepte que « Bearer <secret> »", () => {
    expect(isAuthorizedJob(`Bearer ${secret}`, secret)).toBe(true);
    expect(isAuthorizedJob(secret, secret)).toBe(false);
    expect(isAuthorizedJob(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAuthorizedJob(null, secret)).toBe(false);
  });

  it("ne lève jamais d'erreur, quelle que soit la longueur ou l'encodage de l'en-tête", () => {
    expect(() => isAuthorizedJob("Bearer é", secret)).not.toThrow();
    expect(isAuthorizedJob(`Bearer ${"é".repeat(20)}`, "e".repeat(40))).toBe(false);
    expect(isAuthorizedJob("", secret)).toBe(false);
  });
});

describe("en-têtes de sécurité", () => {
  it("CSP des pages : nonce, aucune source en ligne ni externe, pas d'eval hors développement", () => {
    const policy = contentSecurityPolicy("abc123", { dev: false });
    expect(policy).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy).toContain("style-src 'self' 'nonce-abc123'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toMatch(/https?:/);
  });

  it("CSP du serveur de développement : eval et styles en ligne autorisés, scripts toujours limités au nonce", () => {
    const policy = contentSecurityPolicy("abc123", { dev: true });
    expect(policy).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic' 'unsafe-eval'");
    // Un nonce dans style-src ferait ignorer 'unsafe-inline' par le navigateur.
    expect(policy).toContain("style-src 'self' 'unsafe-inline';");
    expect(policy).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(policy).not.toMatch(/https?:/);
  });

  it("nonce aléatoire de 128 bits", () => {
    const nonce = generateNonce();
    expect(Buffer.from(nonce, "base64")).toHaveLength(16);
    expect(generateNonce()).not.toBe(nonce);
  });

  it("les routes de fichiers gardent leur propre politique", () => {
    expect(OWN_POLICY_PATH.test("/fr/admin/garages/12/documents/0b6f2b4e-5a4c-4d1e-9a39-2e1b6f0e7a11")).toBe(true);
    expect(OWN_POLICY_PATH.test("/ar/garage/requests/x/media/y")).toBe(true);
    expect(OWN_POLICY_PATH.test("/en/request/tok/media/y")).toBe(true);
    expect(OWN_POLICY_PATH.test("/fr/request/tok")).toBe(false);
  });

  it("durcissement commun : HSTS, nosniff, pas d'intégration dans un cadre, micro et position limités au site", () => {
    const headers = Object.fromEntries(SECURITY_HEADERS.map(({ key, value }) => [key, value]));
    expect(headers["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Permissions-Policy"]).toContain("microphone=(self)");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
  });
});
