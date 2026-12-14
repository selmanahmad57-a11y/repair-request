/**
 * F8 — profil du garage : lecture et contrôle du formulaire (fonctions pures, testées).
 * Horaires : jours ISO (1 = lundi … 7 = dimanche), jusqu'à deux plages par jour (matin et après-midi : pause de midi).
 */
// hardcode-ok: jours de la semaine ISO 8601 (1 = lundi … 7 = dimanche)
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
// hardcode-ok: deux plages par jour (matin, après-midi) pour la pause de midi
export const SLOTS = [0, 1] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type Slot = (typeof SLOTS)[number];

export interface OpeningInterval {
  weekday: Weekday;
  slot: Slot;
  /** « HH:MM » (24 h). */
  opensAt: string;
  closesAt: string;
}

export interface ProfileInput {
  hours: OpeningInterval[];
  serviceIds: number[];
  languages: string[];
  radiusKm: number;
}

export type HoursError = "invalid" | "incomplete" | "order" | "overlap";
export interface ProfileErrors {
  hours?: Partial<Record<Weekday, HoursError>>;
  radius?: "invalid" | "range";
}

export interface ProfileOptions {
  itemIds: ReadonlySet<number>;
  spokenLanguages: readonly string[];
  radiusMin: number;
  radiusMax: number;
}

/** Lecture minimale d'un FormData (permet de tester sans DOM). */
export interface FormFields {
  get(name: string): FormDataEntryValue | null;
  getAll(name: string): FormDataEntryValue[];
}

export const hoursFieldName = (weekday: Weekday, slot: Slot, edge: "open" | "close") => `hours-${weekday}-${slot}-${edge}`;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
// hardcode-ok: heures sur deux chiffres (« 8 » → « 08 »), format HH:MM
const HOUR_DIGITS = 2;

/** « 8:05 », « 08:05:00 » → « 08:05 » ; null si invalide. */
export function normalizeTime(raw: string): string | null {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(raw.trim());
  if (!match) return null;
  const [, hours = "", minutes = ""] = match;
  const value = `${hours.padStart(HOUR_DIGITS, "0")}:${minutes}`;
  return TIME.test(value) ? value : null;
}

const text = (fields: FormFields, name: string) => {
  const value = fields.get(name);
  return typeof value === "string" ? value.trim() : "";
};

function parseDay(fields: FormFields, weekday: Weekday): { intervals: OpeningInterval[] } | { error: HoursError } {
  const ranges: [string, string][] = [];
  for (const slot of SLOTS) {
    const open = text(fields, hoursFieldName(weekday, slot, "open"));
    const close = text(fields, hoursFieldName(weekday, slot, "close"));
    if (!open && !close) continue;
    if (!open || !close) return { error: "incomplete" };
    const opensAt = normalizeTime(open);
    const closesAt = normalizeTime(close);
    if (!opensAt || !closesAt) return { error: "invalid" };
    if (opensAt >= closesAt) return { error: "order" };
    ranges.push([opensAt, closesAt]);
  }
  // Une seule plage saisie (même dans la colonne « après-midi ») : journée continue, en plage 0.
  for (let index = 1; index < ranges.length; index++) {
    if (ranges[index - 1]![1] > ranges[index]![0]) return { error: "overlap" };
  }
  return {
    intervals: ranges.map(([opensAt, closesAt], index) => ({ weekday, slot: SLOTS[index]!, opensAt, closesAt })),
  };
}

export function parseProfileForm(
  fields: FormFields,
  options: ProfileOptions,
): { ok: true; value: ProfileInput } | { ok: false; errors: ProfileErrors } {
  const errors: ProfileErrors = {};
  const hours: OpeningInterval[] = [];
  for (const weekday of WEEKDAYS) {
    const day = parseDay(fields, weekday);
    if ("error" in day) errors.hours = { ...errors.hours, [weekday]: day.error };
    else hours.push(...day.intervals);
  }

  const rawRadius = text(fields, "radiusKm");
  const radiusKm = /^\d+$/.test(rawRadius) ? Number(rawRadius) : Number.NaN;
  if (!Number.isInteger(radiusKm)) errors.radius = "invalid";
  else if (radiusKm < options.radiusMin || radiusKm > options.radiusMax) errors.radius = "range";

  // Valeurs inconnues (formulaire modifié) : ignorées.
  const serviceIds = [
    ...new Set(
      fields
        .getAll("services")
        .map((value) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN))
        .filter((id) => options.itemIds.has(id)),
    ),
  ];
  const allowedLanguages = new Set(options.spokenLanguages);
  const languages = [
    ...new Set(fields.getAll("languages").filter((value): value is string => typeof value === "string" && allowedLanguages.has(value))),
  ];

  if (errors.hours || errors.radius) return { ok: false, errors };
  return { ok: true, value: { hours, serviceIds, languages, radiusKm } };
}

/** Plages d'un jour, dans l'ordre. */
export function intervalsOf(hours: readonly OpeningInterval[], weekday: Weekday): OpeningInterval[] {
  return hours.filter((interval) => interval.weekday === weekday).sort((a, b) => a.slot - b.slot);
}
