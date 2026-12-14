import { describe, expect, it } from "vitest";
import { hashPassword, normalizeEmail, verifyPassword } from "@/lib/admin/password";

describe("mots de passe administrateur (scrypt)", () => {
  it("vérifie le bon mot de passe et refuse un autre", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash).toMatch(/^scrypt\$\d+\$\d+\$\d+\$[\w-]+\$[\w-]+$/);
    expect(hash).not.toContain("correct horse");
    await expect(verifyPassword("correct horse battery staple", hash)).resolves.toBe(true);
    await expect(verifyPassword("correct horse battery stapl", hash)).resolves.toBe(false);
  });

  it("sel aléatoire : deux empreintes différentes pour le même mot de passe", async () => {
    expect(await hashPassword("même mot de passe")).not.toBe(await hashPassword("même mot de passe"));
  });

  it("empreinte mal formée : refusée sans erreur", async () => {
    for (const stored of ["", "bcrypt$x", "scrypt$a$b$c$d$e", "scrypt$16$8$2$$"]) {
      await expect(verifyPassword("x", stored)).resolves.toBe(false);
    }
  });

  it("normalise l'e-mail (espaces, casse)", () => {
    expect(normalizeEmail("  Admin@Example.FR ")).toBe("admin@example.fr");
  });
});
