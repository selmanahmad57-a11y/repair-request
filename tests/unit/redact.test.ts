import { describe, expect, it } from "vitest";
import { REDACTED, redactPersonalData } from "@/lib/text/redact";
import { readSeedData } from "@/scripts/seed/data";

const fr = readSeedData().countries.find((c) => c.code === "FR")?.platePattern ?? "^$";
const redact = (text: string) => redactPersonalData(text, fr);

describe("masquage des données personnelles", () => {
  it("masque les e-mails", () => {
    expect(redact("contact jean.dupont+auto@example.fr svp")).toBe(`contact ${REDACTED.email} svp`);
  });

  it("masque les numéros de téléphone, français et internationaux", () => {
    for (const phone of ["06 12 34 56 78", "0612345678", "06.12.34.56.78", "+33 6 12 34 56 78", "0033 612345678", "+351 912 345 678"]) {
      expect(redact(`appelez ${phone} merci`), phone).toBe(`appelez ${REDACTED.phone} merci`);
    }
  });

  it("masque les plaques (SIV et ancien format), quelle que soit la casse", () => {
    expect(redact("ma voiture AB-123-CD fait du bruit")).toBe(`ma voiture ${REDACTED.plate} fait du bruit`);
    expect(redact("ab123cd frein")).toBe(`${REDACTED.plate} frein`);
    expect(redact("plaque 1234 AB 49")).toBe(`plaque ${REDACTED.plate}`);
  });

  it("laisse intactes les recherches ordinaires (nombres courts, codes, pièces)", () => {
    for (const text of [
      "vidange + 3 filtres",
      "batterie 12 v",
      "clio 4 1.5 dci 90ch",
      "code défaut p0420",
      "pneus 205/55 r16",
      "courroie de distribution 120000 km",
    ]) {
      expect(redact(text), text).toBe(text);
    }
  });

  it("masque plusieurs données dans le même texte", () => {
    expect(redact("AB-123-CD, 06 12 34 56 78, a@b.fr")).toBe(`${REDACTED.plate}, ${REDACTED.phone}, ${REDACTED.email}`);
  });
});
