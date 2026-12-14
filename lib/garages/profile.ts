/**
 * F8 — profil du garage : lecture et contrôle du formulaire (fonctions pures, testées).
 * Horaires : jours ISO (1 = lundi … 7 = dimanche), jusqu'à deux plages par jour (matin et après-midi : pause de midi).
 */
import type { Energy } from "@/lib/vehicles/selection";
import { GARAGE_KINDS, type Certification, type GarageKind, type Specialty, type VehicleType } from "./capabilities";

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
  /** Généraliste, ou spécialiste de ses domaines (F4 : ne reçoit que les demandes qui en relèvent). */
  kind: GarageKind;
  /** Vide pour un généraliste. */
  specialties: Specialty[];
  acceptedEnergies: Energy[];
  acceptedVehicleTypes: VehicleType[];
  /** Marques de spécialité (facultatif) : tri des garages proposés, sans exclusion. */
  brandMakeIds: number[];
  /** Déclarées par le garage, non vérifiées. */
  certifications: Certification[];
}

export type HoursError = "invalid" | "incomplete" | "order" | "overlap";
export interface ProfileErrors {
  hours?: Partial<Record<Weekday, HoursError>>;
  radius?: "invalid" | "range";
  kind?: "required";
  specialties?: "required";
  energies?: "required";
  vehicleTypes?: "required";
}

export interface ProfileOptions {
  itemIds: ReadonlySet<number>;
  spokenLanguages: readonly string[];
  radiusMin: number;
  radiusMax: number;
  /** Clés du paramètre garage.specialties. */
  specialties: readonly Specialty[];
  energies: readonly Energy[];
  /** Paramètre vehicle.types. */
  vehicleTypes: readonly VehicleType[];
  makeIds: ReadonlySet<number>;
  /** Paramètre garage.certifications. */
  certifications: readonly Certification[];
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

/** Valeurs cochées qui figurent dans la liste proposée, dans l'ordre de cette liste. */
function among<T extends string>(fields: FormFields, name: string, allowed: readonly T[]): T[] {
  const checked = new Set(fields.getAll(name));
  return allowed.filter((value) => checked.has(value));
}

function ids(fields: FormFields, name: string, allowed: ReadonlySet<number>): number[] {
  return [
    ...new Set(
      fields
        .getAll(name)
        .map((value) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN))
        .filter((id) => allowed.has(id)),
    ),
  ];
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
  const serviceIds = ids(fields, "services", options.itemIds);
  const languages = among(fields, "languages", options.spokenLanguages);

  const rawKind = text(fields, "kind");
  // Choix obligatoire (profil complet) : aucune valeur par défaut.
  const kind = (GARAGE_KINDS as readonly string[]).includes(rawKind) ? (rawKind as GarageKind) : null;
  if (kind === null) errors.kind = "required";
  const specialties = kind === "specialist" ? among(fields, "specialties", options.specialties) : [];
  if (kind === "specialist" && specialties.length === 0) errors.specialties = "required";
  const acceptedEnergies = among(fields, "energies", options.energies);
  if (acceptedEnergies.length === 0) errors.energies = "required";
  const acceptedVehicleTypes = among(fields, "vehicleTypes", options.vehicleTypes);
  if (acceptedVehicleTypes.length === 0) errors.vehicleTypes = "required";
  const brandMakeIds = ids(fields, "brands", options.makeIds);
  const certifications = among(fields, "certifications", options.certifications);

  if (Object.keys(errors).length > 0 || kind === null) return { ok: false, errors };
  return {
    ok: true,
    value: { hours, serviceIds, languages, radiusKm, kind, specialties, acceptedEnergies, acceptedVehicleTypes, brandMakeIds, certifications },
  };
}

/** Plages d'un jour, dans l'ordre. */
export function intervalsOf(hours: readonly OpeningInterval[], weekday: Weekday): OpeningInterval[] {
  return hours.filter((interval) => interval.weekday === weekday).sort((a, b) => a.slot - b.slot);
}
