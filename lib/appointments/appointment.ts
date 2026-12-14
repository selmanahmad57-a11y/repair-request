import type { FormFields } from "@/lib/garages/profile";

/** F6 — choix d'un devis et d'un créneau, annulation (fonctions pures, testées). */

export const CANCEL_REASONS = ["unavailable", "found_elsewhere", "no_longer_needed", "parts_issue", "other"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

/** Motifs proposés à chaque partie : le client ne commande pas les pièces, le garage n'a pas « trouvé ailleurs ». */
export const CANCEL_REASONS_BY_PARTY = {
  customer: ["unavailable", "found_elsewhere", "no_longer_needed", "other"],
  garage: ["unavailable", "parts_issue", "other"],
} as const satisfies Record<"customer" | "garage", readonly CancelReason[]>;
export type Party = keyof typeof CANCEL_REASONS_BY_PARTY;

// hardcode-ok: millisecondes par heure
const HOUR_MS = 3_600_000;

export interface ChoosableQuote {
  id: string;
  slots: Date[];
  /** Le garage a annulé un rendez-vous pour cette demande : son devis ne peut plus être choisi. */
  withdrawn: boolean;
}

export type ChoiceError = "required" | "unavailable";

/**
 * Devis et créneau choisis (champs quoteId et slot = position du créneau) : seulement un devis de la demande, non
 * retiré, et un créneau encore à venir.
 */
export function parseChoice(
  fields: FormFields,
  quotes: readonly ChoosableQuote[],
  now: Date,
): { ok: true; quoteId: string; startsAt: Date } | { ok: false; error: ChoiceError } {
  const quoteId = fields.get("quoteId");
  const slot = fields.get("slot");
  const quote = quotes.find((candidate) => candidate.id === quoteId);
  if (!quote || typeof slot !== "string" || !/^\d+$/.test(slot)) return { ok: false, error: "required" };
  const startsAt = quote.slots[Number(slot)];
  if (!startsAt) return { ok: false, error: "required" };
  if (quote.withdrawn || startsAt.getTime() <= now.getTime()) return { ok: false, error: "unavailable" };
  return { ok: true, quoteId: quote.id, startsAt };
}

/** Motif d'annulation coché, seulement parmi ceux proposés à cette partie. */
export function parseCancel(fields: FormFields, party: Party): CancelReason | null {
  const reason = fields.get("reason");
  return (CANCEL_REASONS_BY_PARTY[party] as readonly string[]).includes(String(reason)) ? (reason as CancelReason) : null;
}

/** Un rendez-vous s'annule tant qu'il n'a pas commencé. */
export function canCancel(startsAt: Date, now: Date): boolean {
  return startsAt.getTime() > now.getTime();
}

/** Rappel dû : rendez-vous à venir, dans moins de `hoursBefore` heures (paramètre appointment.reminder_hours_before). */
export function reminderDue(startsAt: Date, now: Date, hoursBefore: number): boolean {
  return startsAt.getTime() > now.getTime() && startsAt.getTime() - now.getTime() <= hoursBefore * HOUR_MS;
}
