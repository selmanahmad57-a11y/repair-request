import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/** Règle 6 : jamais de fichier .env commité ; .neon (lien local vers le projet Neon, écrit par le CLI) non plus. */
describe("secrets jamais suivis par Git", () => {
  it("seul .env.example est suivi ; ni .env.local ni .neon", () => {
    const tracked = execFileSync("git", ["ls-files", "--", ".env", ".env.*", "**/.env", "**/.env.*", ".neon", "**/.neon"], { encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
    expect(tracked).toEqual([".env.example"]);
  });

  it(".env.local et .neon sont ignorés", () => {
    const ignored = execFileSync("git", ["check-ignore", "--no-index", ".env.local", ".neon"], { encoding: "utf8" }).split("\n").filter(Boolean);
    expect(ignored).toEqual([".env.local", ".neon"]);
  });
});
