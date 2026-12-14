import type { FormFields } from "@/lib/garages/profile";

/**
 * F5 — réponse d'un garage (fonctions pures, testées) : prix ferme TTC, décomposition facultative, pièces, créneaux,
 * commentaire ; ou refus avec motif. Plafonds et délais passés en options (paramètres quote.*).
 */

export const PARTS_AVAILABILITY = ["available", "to_order", "unavailable"] as const;
export type PartsAvailability = (typeof PARTS_AVAILABILITY)[number];

export const DECLINE_REASONS = ["no_capacity", "outside_expertise", "parts_unavailable", "too_far", "other"] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

// hardcode-ok: durées techniques (millisecondes par minute, heure et jour)
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS; // hardcode-ok: minutes par heure
const DAY_MS = 24 * HOUR_MS; // hardcode-ok: heures par jour

/** Chiffres après la virgule de la monnaie (EUR : 2), d'après Intl. */
export function minorDigits(currency: string): number {
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 0;
}

/**
 * Montant saisi (« 1 234,50 », « 1234.5 », « 89 ») → unités mineures (centimes), ou null s'il est mal formé ou a trop
 * de décimales pour la monnaie.
 */
export function parseAmount(raw: string, currency: string): number | null {
  const compact = raw.replace(/[\s  ]/g, "").replace(",", ".");
  const digits = minorDigits(currency);
  const groups = /^(?<units>\d+)(?:\.(?<fraction>\d+))?$/.exec(compact)?.groups;
  if (!groups || (groups.fraction ?? "").length > digits) return null;
  const minor = Number(groups.units) * 10 ** digits + Number((groups.fraction ?? "").padEnd(digits, "0") || "0"); // hardcode-ok: base décimale
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Prix hors taxes (unités mineures, arrondi) d'un prix TTC. */
export function priceExclVat(priceMinor: number, vatRatePercent: number): number {
  return Math.round(priceMinor / (1 + vatRatePercent / 100)); // hardcode-ok: pourcentage
}

/** Décalage (ms) du fuseau à un instant donné : heure locale affichée − UTC. */
function zoneOffset(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  const local = Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!, +parts.second!);
  return local - Math.floor(instant / 1000) * 1000; // hardcode-ok: millisecondes par seconde
}

/**
 * Heure locale du pays (« 2026-12-15T09:30 », champ datetime-local) → instant UTC, ou null. Une heure qui n'existe pas
 * (passage à l'heure d'été) est refusée.
 */
export function zonedLocalToUtc(local: string, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(asUtc);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || hour > 23 || minute > 59) return null; // hardcode-ok: bornes d'une heure
  let instant = asUtc - zoneOffset(asUtc, timeZone);
  instant = asUtc - zoneOffset(instant, timeZone);
  return zoneOffset(instant, timeZone) === asUtc - instant ? new Date(instant) : null;
}

/** Date locale (« AAAA-MM-JJ ») d'un instant dans le fuseau du pays. */
export function localDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/** Date locale décalée de n jours (calendrier, sans fuseau). */
function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10); // hardcode-ok: longueur « AAAA-MM-JJ »
}

export interface SlotRules {
  now: Date;
  timeZone: string;
  minHoursAhead: number;
  maxDaysAhead: number;
}

export type SlotError = "invalid" | "tooSoon" | "tooLate" | "beforeParts";

/**
 * Règle anti-annulation (F5) : un créneau n'est possible que si les pièces sont disponibles, ou à commander et le
 * créneau tombe au plus tôt le jour où elles arrivent (aujourd'hui + délai, dans le fuseau du pays). Pièces
 * indisponibles : aucun créneau.
 */
export function slotError(slot: Date, parts: PartsAvailability, delayDays: number | null, rules: SlotRules): SlotError | null {
  if (parts === "unavailable") return "beforeParts";
  if (slot.getTime() < rules.now.getTime() + rules.minHoursAhead * HOUR_MS) return "tooSoon";
  if (slot.getTime() > rules.now.getTime() + rules.maxDaysAhead * DAY_MS) return "tooLate";
  if (parts === "to_order" && localDate(slot, rules.timeZone) < addDays(localDate(rules.now, rules.timeZone), delayDays ?? 0)) {
    return "beforeParts";
  }
  return null;
}

export interface QuoteOptions extends SlotRules {
  currency: string;
  maxSlots: number;
  partsDelayMaxDays: number;
  priceMax: number;
  commentMaxLength: number;
}

export interface QuoteInput {
  priceMinor: number;
  partsMinor: number | null;
  laborMinor: number | null;
  partsAvailability: PartsAvailability;
  partsDelayDays: number | null;
  comment: string | null;
  slots: Date[];
}

export interface QuoteErrors {
  price?: "required" | "invalid" | "tooHigh";
  breakdown?: "invalid" | "mismatch";
  parts?: "required" | "unavailable";
  partsDelay?: "required" | "invalid" | "tooLong";
  slots?: "required" | "duplicate";
  /** Erreur par créneau, à sa position dans le formulaire. */
  slot?: Record<number, SlotError>;
  comment?: "tooLong";
}

const text = (fields: FormFields, name: string) => {
  const value = fields.get(name);
  return typeof value === "string" ? value.trim() : "";
};

/** Devis saisi par le garage : erreurs par champ (la saisie est réaffichée), ou devis prêt à enregistrer. */
export function parseQuote(fields: FormFields, options: QuoteOptions): { ok: true; value: QuoteInput } | { ok: false; errors: QuoteErrors } {
  const errors: QuoteErrors = {};
  const digits = minorDigits(options.currency);

  const rawPrice = text(fields, "price");
  const priceMinor = rawPrice ? parseAmount(rawPrice, options.currency) : null;
  if (!rawPrice) errors.price = "required";
  else if (priceMinor === null || priceMinor === 0) errors.price = "invalid";
  else if (priceMinor > options.priceMax * 10 ** digits) errors.price = "tooHigh"; // hardcode-ok: base décimale

  const rawParts = text(fields, "partsAmount");
  const rawLabor = text(fields, "laborAmount");
  const partsMinor = rawParts ? parseAmount(rawParts, options.currency) : null;
  const laborMinor = rawLabor ? parseAmount(rawLabor, options.currency) : null;
  if ((rawParts && partsMinor === null) || (rawLabor && laborMinor === null)) errors.breakdown = "invalid";
  else if (priceMinor !== null && (partsMinor ?? 0) + (laborMinor ?? 0) > priceMinor) errors.breakdown = "mismatch";
  else if (priceMinor !== null && partsMinor !== null && laborMinor !== null && partsMinor + laborMinor !== priceMinor) {
    errors.breakdown = "mismatch";
  }

  const parts = text(fields, "parts") as PartsAvailability;
  const knownParts = (PARTS_AVAILABILITY as readonly string[]).includes(parts);
  if (!knownParts) errors.parts = "required";
  else if (parts === "unavailable") errors.parts = "unavailable";

  let partsDelayDays: number | null = null;
  if (parts === "to_order") {
    const raw = text(fields, "partsDelay");
    if (!raw) errors.partsDelay = "required";
    else if (!/^\d+$/.test(raw)) errors.partsDelay = "invalid";
    else if (Number(raw) > options.partsDelayMaxDays) errors.partsDelay = "tooLong";
    else partsDelayDays = Number(raw);
  }

  const slots: Date[] = [];
  const slotErrors: Record<number, SlotError> = {};
  for (let index = 0; index < options.maxSlots; index += 1) {
    const raw = text(fields, `slot-${index}`);
    if (!raw) continue;
    const slot = zonedLocalToUtc(raw, options.timeZone);
    const checkable = knownParts && parts !== "unavailable" && !errors.partsDelay;
    const error = slot ? (checkable ? slotError(slot, parts, partsDelayDays, options) : null) : "invalid";
    if (error) slotErrors[index] = error;
    else if (slot) slots.push(slot);
  }
  if (Object.keys(slotErrors).length > 0) errors.slot = slotErrors;
  else if (slots.length === 0 && parts !== "unavailable") errors.slots = "required";
  else if (new Set(slots.map((slot) => slot.getTime())).size !== slots.length) errors.slots = "duplicate";

  const comment = text(fields, "comment") || null;
  if (comment && comment.length > options.commentMaxLength) errors.comment = "tooLong";

  if (Object.keys(errors).length > 0 || priceMinor === null || !knownParts) return { ok: false, errors };
  return {
    ok: true,
    value: {
      priceMinor,
      partsMinor,
      laborMinor,
      partsAvailability: parts,
      partsDelayDays,
      comment,
      slots: slots.sort((a, b) => a.getTime() - b.getTime()),
    },
  };
}

/** Motif de refus coché, ou null. */
export function parseDecline(fields: FormFields): DeclineReason | null {
  const reason = text(fields, "reason");
  return (DECLINE_REASONS as readonly string[]).includes(reason) ? (reason as DeclineReason) : null;
}

/** Instant → valeur d'un champ datetime-local dans le fuseau du pays (« AAAA-MM-JJTHH:MM »). */
export function toLocalInput(instant: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Bornes des créneaux (heure locale du pays), pour les champs du formulaire. */
export function slotBounds(rules: SlotRules): { slotMin: string; slotMax: string } {
  return {
    slotMin: toLocalInput(new Date(rules.now.getTime() + rules.minHoursAhead * HOUR_MS), rules.timeZone),
    slotMax: toLocalInput(new Date(rules.now.getTime() + rules.maxDaysAhead * DAY_MS), rules.timeZone),
  };
}
