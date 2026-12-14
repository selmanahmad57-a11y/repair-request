import { describe, expect, it } from "vitest";
import { decide, parsePeriod, perRequest, perWeek, percentOf, smsCost, sumByCurrency } from "@/lib/admin/kpi";
import { parseRejection, REJECTION_REASONS } from "@/lib/admin/rejection";
import { garageRejectionReason } from "@/lib/db/schema";
import { checkProof } from "@/lib/garages/proof-check";
import { SERVER_ACTION_BODY_LIMIT_BYTES } from "@/lib/media/transport";
import { readSeedData } from "@/scripts/seed/data";

const MAX = 1000;
const withSignature = (signature: number[], size = 100) => {
  const bytes = new Uint8Array(size);
  bytes.set(signature);
  return bytes;
};

describe("justificatif d'un garage (F9)", () => {
  const pdf = (body: string) => new TextEncoder().encode(body);

  it("accepte un PDF complet, un JPEG ou un PNG d'après leur contenu", () => {
    expect(checkProof(pdf("%PDF-1.4\n1 0 obj << >> endobj\n%%EOF\n"), MAX)).toEqual({ ok: true, kind: "pdf" });
    expect(checkProof(withSignature([0xff, 0xd8, 0xff]), MAX)).toEqual({ ok: true, kind: "image" });
    expect(checkProof(withSignature([0x89, 0x50, 0x4e, 0x47]), MAX)).toEqual({ ok: true, kind: "image" });
  });

  it("refuse un fichier vide, trop lourd ou d'un autre type", () => {
    expect(checkProof(new Uint8Array(0), MAX)).toEqual({ ok: false, error: "required" });
    expect(checkProof(withSignature([0x25, 0x50, 0x44, 0x46, 0x2d], MAX + 1), MAX)).toEqual({ ok: false, error: "tooLarge" });
    expect(checkProof(new TextEncoder().encode("<html><script>"), MAX)).toEqual({ ok: false, error: "unsupported" });
  });

  it("refuse un fichier qui commence comme un PDF sans en être un (tronqué ou déguisé)", () => {
    expect(checkProof(pdf("%PDF-1.4\n<html><script>alert(1)</script></html>"), MAX)).toEqual({ ok: false, error: "unsupported" });
    // Le nom et le type annoncé ne comptent pas : seul le contenu est lu (voir aussi admin-garages.spec.ts).
    expect(checkProof(pdf("GIF89a"), MAX)).toEqual({ ok: false, error: "unsupported" });
  });

  it("a une taille maximale qui passe la limite des actions serveur", () => {
    const max = readSeedData().settings.find((setting) => setting.key === "garage.proof_max_bytes")?.value;
    expect(typeof max).toBe("number");
    expect(max as number).toBeLessThan(SERVER_ACTION_BODY_LIMIT_BYTES);
  });
});

describe("motif de refus d'un garage (F9)", () => {
  it("n'accepte que les motifs connus, identiques à l'énumération en base", () => {
    expect([...REJECTION_REASONS]).toEqual(garageRejectionReason.enumValues);
    expect(parseRejection("company_inactive")).toBe("company_inactive");
    expect(parseRejection("autre chose")).toBeNull();
    expect(parseRejection(null)).toBeNull();
  });
});

describe("indicateurs (§10)", () => {
  const thresholds = { stopMinActiveGarages: 5, stopMinRequests: 30, goMinActiveGarages: 10, goMinQuickAnswerPercent: 30 };

  it("choisit une période proposée, sinon la plus longue", () => {
    expect(parsePeriod("30", [7, 30, 90])).toBe(30);
    expect(parsePeriod("31", [7, 30, 90])).toBe(90);
    expect(parsePeriod(undefined, [7, 30, 90])).toBe(90);
    expect(parsePeriod(["7"], [7, 30, 90])).toBe(90);
  });

  it("calcule pourcentages et moyennes hebdomadaires", () => {
    expect(percentOf(3, 12)).toBe(25);
    expect(percentOf(0, 0)).toBeNull();
    expect(perWeek(60, 30)).toBe(14);
  });

  it("additionne les coûts par monnaie, sans conversion, puis par demande", () => {
    const totals = sumByCurrency([
      { currency: "USD", amount: 0.5 },
      { currency: "EUR", amount: 1 },
      { currency: "USD", amount: 0.25 },
    ]);
    expect(totals).toEqual([
      { currency: "EUR", amount: 1 },
      { currency: "USD", amount: 0.75 },
    ]);
    expect(perRequest(totals, 4)).toEqual([
      { currency: "EUR", amount: 0.25 },
      { currency: "USD", amount: 0.1875 },
    ]);
    expect(perRequest(totals, 0)).toEqual([]);
  });

  it("chiffre les SMS avec le coût unitaire de chaque pays", () => {
    const unit = (code: string) => (code === "FR" ? { currency: "EUR", amount: 0.06 } : null);
    const cost = smsCost(
      [
        { countryCode: "FR", count: 10 },
        { countryCode: "XX", count: 3 },
      ],
      unit,
    );
    expect(cost).toHaveLength(1);
    expect(cost[0]!.currency).toBe("EUR");
    expect(cost[0]!.amount).toBeCloseTo(0.6);
  });

  it("applique les seuils d'arrêt et de feu vert", () => {
    expect(decide({ activeGarages: 4, requests: 100, quickAnswerPercent: 80 }, thresholds)).toBe("stop");
    expect(decide({ activeGarages: 12, requests: 29, quickAnswerPercent: 80 }, thresholds)).toBe("stop");
    expect(decide({ activeGarages: 10, requests: 30, quickAnswerPercent: 30 }, thresholds)).toBe("go");
    expect(decide({ activeGarages: 10, requests: 30, quickAnswerPercent: 29 }, thresholds)).toBe("between");
    expect(decide({ activeGarages: 7, requests: 50, quickAnswerPercent: null }, thresholds)).toBe("between");
  });
});
