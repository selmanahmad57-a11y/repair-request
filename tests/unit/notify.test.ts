import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createConsoleNotifier } from "@/lib/notify/adapters/console";
import { maskEmail } from "@/lib/notify/mask";

const message = { to: "garage.dupont@exemple.fr", subject: "Connexion", text: "Lien : https://x/fr/garage/auth?token=abc", language: "fr" };

describe("notifications — adaptateur console", () => {
  it("affiche le message, destinataire masqué", async () => {
    const lines: string[] = [];
    await createConsoleNotifier({ log: (line) => lines.push(line) }).sendEmail(message);
    expect(lines.join("\n")).toContain("Lien : https://x/fr/garage/auth?token=abc");
    expect(lines.join("\n")).toContain("g***@exemple.fr");
    expect(lines.join("\n")).not.toContain("garage.dupont");
  });

  it("écrit aussi le message dans le dossier de boîte d'envoi (tests e2e)", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "outbox-"));
    try {
      await createConsoleNotifier({ outboxDir: dir, log: () => undefined }).sendEmail(message);
      const [file] = await readdir(dir);
      expect(JSON.parse(await readFile(path.join(dir, file!), "utf8"))).toEqual(message);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("masquage des adresses", () => {
    expect(maskEmail("a@b.fr")).toBe("a***@b.fr");
    expect(maskEmail("pas-une-adresse")).toBe("***");
  });
});
