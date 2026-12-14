import { describe, expect, it } from "vitest";
import { canCancel, parseCancel, parseChoice, reminderDue } from "@/lib/appointments/appointment";

const now = new Date("2026-12-14T09:00:00Z");
const later = new Date("2026-12-16T08:30:00Z");
const past = new Date("2026-12-14T08:00:00Z");
const quotes = [
  { id: "q1", slots: [past, later], withdrawn: false },
  { id: "q2", slots: [later], withdrawn: true },
];

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.append(name, value);
  return data;
}

describe("F6 — choix du devis et du créneau", () => {
  it("accepte un créneau à venir d'un devis de la demande", () => {
    expect(parseChoice(form({ quoteId: "q1", slot: "1" }), quotes, now)).toEqual({ ok: true, quoteId: "q1", startsAt: later });
  });

  it("refuse un choix absent, inconnu, passé ou d'un garage qui a annulé", () => {
    expect(parseChoice(form({ quoteId: "q1" }), quotes, now)).toEqual({ ok: false, error: "required" });
    expect(parseChoice(form({ quoteId: "autre", slot: "0" }), quotes, now)).toEqual({ ok: false, error: "required" });
    expect(parseChoice(form({ quoteId: "q1", slot: "5" }), quotes, now)).toEqual({ ok: false, error: "required" });
    expect(parseChoice(form({ quoteId: "q1", slot: "0" }), quotes, now)).toEqual({ ok: false, error: "unavailable" });
    expect(parseChoice(form({ quoteId: "q2", slot: "0" }), quotes, now)).toEqual({ ok: false, error: "unavailable" });
  });
});

describe("F6 — annulation et rappel", () => {
  it("motifs propres à chaque partie", () => {
    expect(parseCancel(form({ reason: "found_elsewhere" }), "customer")).toBe("found_elsewhere");
    expect(parseCancel(form({ reason: "found_elsewhere" }), "garage")).toBeNull();
    expect(parseCancel(form({ reason: "parts_issue" }), "garage")).toBe("parts_issue");
    expect(parseCancel(form({}), "customer")).toBeNull();
  });

  it("annulation avant l'heure seulement ; rappel dans la fenêtre", () => {
    expect(canCancel(later, now)).toBe(true);
    expect(canCancel(past, now)).toBe(false);
    expect(reminderDue(new Date("2026-12-15T08:00:00Z"), now, 24)).toBe(true);
    expect(reminderDue(later, now, 24)).toBe(false);
    expect(reminderDue(past, now, 24)).toBe(false);
  });
});
