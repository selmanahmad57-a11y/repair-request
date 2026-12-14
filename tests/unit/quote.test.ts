import { describe, expect, it } from "vitest";
import { localDate, parseAmount, parseDecline, parseQuote, priceExclVat, slotError, zonedLocalToUtc, type QuoteOptions } from "@/lib/quotes/quote";

const PARIS = "Europe/Paris";
// Lundi 14 décembre 2026, 10 h à Paris (UTC+1).
const now = new Date("2026-12-14T09:00:00Z");
const options: QuoteOptions = {
  now,
  timeZone: PARIS,
  minHoursAhead: 2,
  maxDaysAhead: 60,
  currency: "EUR",
  maxSlots: 3,
  partsDelayMaxDays: 30,
  priceMax: 20000,
  commentMaxLength: 20,
};

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.append(name, value);
  return data;
}

describe("F5 — montants", () => {
  it("lit les montants saisis en unités mineures", () => {
    expect(parseAmount("1 234,50", "EUR")).toBe(123450);
    expect(parseAmount("89", "EUR")).toBe(8900);
    expect(parseAmount("89.5", "EUR")).toBe(8950);
    expect(parseAmount("12,345", "EUR")).toBeNull();
    expect(parseAmount("-5", "EUR")).toBeNull();
    expect(parseAmount("1200", "JPY")).toBe(1200);
  });

  it("calcule le prix hors taxes", () => {
    expect(priceExclVat(12000, 20)).toBe(10000);
    expect(priceExclVat(9990, 20)).toBe(8325);
  });
});

describe("F5 — créneaux dans le fuseau du pays", () => {
  it("convertit l'heure locale en UTC, été comme hiver", () => {
    expect(zonedLocalToUtc("2026-12-15T09:30", PARIS)?.toISOString()).toBe("2026-12-15T08:30:00.000Z");
    expect(zonedLocalToUtc("2027-07-01T09:30", PARIS)?.toISOString()).toBe("2027-07-01T07:30:00.000Z");
    expect(zonedLocalToUtc("2027-03-28T02:30", PARIS)).toBeNull();
    expect(zonedLocalToUtc("2026-02-30T09:00", PARIS)).toBeNull();
    expect(zonedLocalToUtc("demain", PARIS)).toBeNull();
    expect(localDate(new Date("2026-12-14T23:30:00Z"), PARIS)).toBe("2026-12-15");
  });

  it("règle anti-annulation : pièces disponibles, à commander, indisponibles", () => {
    const at = (local: string) => zonedLocalToUtc(local, PARIS)!;
    expect(slotError(at("2026-12-14T11:00"), "available", null, options)).toBe("tooSoon");
    expect(slotError(at("2026-12-14T14:00"), "available", null, options)).toBeNull();
    expect(slotError(at("2027-03-01T14:00"), "available", null, options)).toBe("tooLate");
    expect(slotError(at("2026-12-16T09:00"), "to_order", 3, options)).toBe("beforeParts");
    expect(slotError(at("2026-12-17T09:00"), "to_order", 3, options)).toBeNull();
    expect(slotError(at("2026-12-17T09:00"), "unavailable", null, options)).toBe("beforeParts");
  });
});

describe("F5 — devis", () => {
  const valid = { price: "450,00", parts: "to_order", partsDelay: "2", "slot-0": "2026-12-17T08:30", "slot-1": "2026-12-16T14:00" };

  it("accepte un devis complet, créneaux triés", () => {
    const result = parseQuote(form({ ...valid, partsAmount: "300", laborAmount: "150", comment: "Pièce d'origine" }), options);
    expect(result).toEqual({
      ok: true,
      value: {
        priceMinor: 45000,
        partsMinor: 30000,
        laborMinor: 15000,
        partsAvailability: "to_order",
        partsDelayDays: 2,
        comment: "Pièce d'origine",
        slots: [new Date("2026-12-16T13:00:00Z"), new Date("2026-12-17T07:30:00Z")],
      },
    });
  });

  it("signale chaque erreur", () => {
    expect(parseQuote(form({}), options)).toEqual({ ok: false, errors: { price: "required", parts: "required", slots: "required" } });
    const result = parseQuote(
      form({ price: "30000", partsAmount: "100", laborAmount: "abc", parts: "to_order", partsDelay: "1", "slot-0": "2026-12-14T15:00", comment: "x".repeat(21) }),
      options,
    );
    expect(result).toEqual({ ok: false, errors: { price: "tooHigh", breakdown: "invalid", slot: { 0: "beforeParts" }, comment: "tooLong" } });
  });

  it("décomposition incohérente, délai manquant, créneaux en double", () => {
    expect(parseQuote(form({ ...valid, partsAmount: "300", laborAmount: "100" }), options)).toMatchObject({ errors: { breakdown: "mismatch" } });
    expect(parseQuote(form({ ...valid, partsDelay: "" }), options)).toMatchObject({ errors: { partsDelay: "required" } });
    expect(parseQuote(form({ ...valid, partsDelay: "31" }), options)).toMatchObject({ errors: { partsDelay: "tooLong" } });
    expect(parseQuote(form({ ...valid, "slot-1": valid["slot-0"] }), options)).toMatchObject({ errors: { slots: "duplicate" } });
  });

  it("pièces indisponibles : pas de devis, refuser plutôt", () => {
    expect(parseQuote(form({ price: "100", parts: "unavailable", "slot-0": "2026-12-17T08:30" }), options)).toEqual({
      ok: false,
      errors: { parts: "unavailable" },
    });
  });

  it("motif de refus dans la liste fermée", () => {
    expect(parseDecline(form({ reason: "too_far" }))).toBe("too_far");
    expect(parseDecline(form({ reason: "autre chose" }))).toBeNull();
  });
});
