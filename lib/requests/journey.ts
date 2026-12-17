import { z } from "zod";
import type { FormFields } from "@/lib/garages/profile";

/**
 * F4 — parcours de la demande (fonctions pures, testées) : pannes → lieu → garages → contact → envoi.
 * Les valeurs (plafonds, longueurs, décimales, indicatif) viennent des paramètres, passés en options.
 */

export const JOURNEY_STEPS = ["issues", "location", "garages", "contact", "sent"] as const;
export type JourneyStep = (typeof JOURNEY_STEPS)[number];

/**
 * Étapes annoncées à l'automobiliste (« Étape n sur 4 ») : le véhicule, puis les pannes, les garages (lieu compris,
 * qui sert à les trouver) et les coordonnées. L'envoi n'en est pas une.
 */
export const PROGRESS_STEPS = ["vehicle", "issues", "garages", "contact"] as const;
export type ProgressStep = (typeof PROGRESS_STEPS)[number];

/** Étape annoncée pour une page du parcours (le lieu fait partie de l'étape « garages »). */
export function progressStepOf(step: Exclude<JourneyStep, "sent"> | "vehicle"): ProgressStep {
  return step === "location" ? "garages" : step;
}

/** Étapes annoncées déjà faites, d'après l'état d'une demande (le véhicule l'est dès que la demande existe). */
export function completedProgressSteps(state: JourneyState): ProgressStep[] {
  if (state.status !== "draft") return [...PROGRESS_STEPS];
  return PROGRESS_STEPS.filter(
    (step) => step === "vehicle" || (step === "issues" && state.issueCount > 0) || (step === "garages" && state.selectedGarages > 0),
  );
}

export interface JourneyState {
  status: string;
  issueCount: number;
  hasLocation: boolean;
  selectedGarages: number;
}

/** Prochaine étape à faire (« sent » une fois la demande envoyée, quel que soit son statut ensuite). */
export function nextStep(state: JourneyState): JourneyStep {
  if (state.status !== "draft") return "sent";
  if (state.issueCount === 0) return "issues";
  if (!state.hasLocation) return "location";
  if (state.selectedGarages === 0) return "garages";
  return "contact";
}

/**
 * Une étape n'est accessible que si les précédentes sont faites (sinon : retour à la prochaine étape à faire).
 * Une demande envoyée ne se modifie plus : seul son suivi s'ouvre.
 */
export function canOpen(step: JourneyStep, state: JourneyState): boolean {
  if (state.status !== "draft") return step === "sent";
  return JOURNEY_STEPS.indexOf(step) <= JOURNEY_STEPS.indexOf(nextStep(state));
}

/**
 * Pannes de la demande, dans l'ordre : entrées du catalogue choisies, puis propositions de l'IA confirmées par
 * l'automobiliste. Sans entrée du catalogue mais avec une description analysée : une panne « à préciser » (null),
 * transmise aux généralistes seulement (F4).
 */
export function requestIssues(itemKeys: readonly string[], analysis: { confirmedKeys: readonly string[] | null } | null): (string | null)[] {
  const keys = [...new Set([...itemKeys, ...(analysis?.confirmedKeys ?? [])])];
  if (keys.length > 0) return keys;
  return analysis ? [null] : [];
}

const CATALOG_KEY = /^(item|symptom):[a-z0-9_]+$/;

/** Pannes cochées : clés connues du catalogue (filtré pour le véhicule), sans doublon, dans l'ordre. */
export function parseIssueSelection(
  values: readonly FormDataEntryValue[],
  known: ReadonlySet<string>,
  max: number,
): { ok: true; keys: string[] } | { ok: false; error: "required" | "tooMany" } {
  const keys = [
    ...new Set(values.filter((value): value is string => typeof value === "string" && CATALOG_KEY.test(value) && known.has(value))),
  ];
  if (keys.length === 0) return { ok: false, error: "required" };
  if (keys.length > max) return { ok: false, error: "tooMany" };
  return { ok: true, keys };
}

/** Position arrondie (jamais la position exacte du client). */
export function roundCoordinate(value: number, decimals: number): number {
  const factor = 10 ** decimals; // hardcode-ok: base décimale
  return Math.round(value * factor) / factor;
}

// hardcode-ok: bornes WGS 84 (latitude ±90°, longitude ±180°)
const LATITUDE_MAX = 90;
// hardcode-ok: bornes WGS 84 (latitude ±90°, longitude ±180°)
const LONGITUDE_MAX = 180;

/** Coordonnées envoyées par la géolocalisation du navigateur (champs latitude / longitude), ou null. */
export function parseCoordinates(fields: FormFields): { latitude: number; longitude: number } | null {
  const read = (name: string) => {
    const value = fields.get(name);
    return typeof value === "string" && /^-?\d{1,3}(\.\d+)?$/.test(value.trim()) ? Number(value) : Number.NaN;
  };
  const latitude = read("latitude");
  const longitude = read("longitude");
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > LATITUDE_MAX || Math.abs(longitude) > LONGITUDE_MAX) return null;
  return { latitude, longitude };
}

/** Garages cochés : uniquement parmi ceux proposés, sans doublon ; entre 1 et le maximum. */
export function parseGarageSelection(
  values: readonly FormDataEntryValue[],
  proposed: ReadonlySet<number>,
  max: number,
): { ok: true; ids: number[] } | { ok: false; error: "required" | "tooMany" } {
  const ids = [
    ...new Set(
      values
        .map((value) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN))
        .filter((id) => proposed.has(id)),
    ),
  ];
  if (ids.length === 0) return { ok: false, error: "required" };
  if (ids.length > max) return { ok: false, error: "tooMany" };
  return { ok: true, ids };
}

// hardcode-ok: longueur d'un numéro E.164 (8 à 15 chiffres, norme UIT-T)
const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * Numéro de téléphone → E.164, ou null s'il est invalide. Accepte « +33 6 12 34 56 78 », « 0033 6… » et le format
 * national « 06 12 34 56 78 » (indicatif du pays : paramètre phone.calling_code).
 */
export function normalizePhone(raw: string, callingCode: string): string | null {
  const compact = raw.replace(/[\s.()-]/g, "");
  if (!/^\+?\d+$/.test(compact)) return null;
  let international: string;
  if (compact.startsWith("+")) international = compact;
  else if (compact.startsWith("00")) international = `+${compact.slice(2)}`; // hardcode-ok: longueur du préfixe « 00 »
  else if (compact.startsWith("0")) international = `+${callingCode}${compact.slice(1)}`;
  else return null;
  return E164.test(international) ? international : null;
}

export interface ContactInput {
  name: string;
  email: string | null;
  phone: string | null;
  whatsappOptIn: boolean;
  availability: string | null;
}

export type ContactField = "name" | "contact" | "email" | "phone" | "availability" | "terms";
export type ContactErrors = Partial<Record<ContactField, "required" | "invalid" | "tooLong">>;

export interface ContactOptions {
  nameMaxLength: number;
  availabilityMaxLength: number;
  callingCode: string;
  /** Canaux actifs (lib/notify : disabledChannels). Sans SMS ni WhatsApp, l'e-mail est le seul moyen de suivi. */
  channels: { sms: boolean; whatsapp: boolean };
}

/** L'e-mail est obligatoire quand aucune notification ne peut partir par téléphone. */
export const emailRequired = (channels: ContactOptions["channels"]) => !channels.sms && !channels.whatsapp;

const text = (fields: FormFields, name: string) => {
  const value = fields.get(name);
  return typeof value === "string" ? value.trim() : "";
};

/**
 * Étape contact : nom, e-mail et/ou téléphone (au moins un ; l'e-mail seul si SMS et WhatsApp sont désactivés),
 * accord WhatsApp (seulement avec un téléphone et si WhatsApp est actif), disponibilités facultatives, conditions
 * acceptées.
 */
export function parseContact(fields: FormFields, options: ContactOptions): { ok: true; value: ContactInput } | { ok: false; errors: ContactErrors } {
  const errors: ContactErrors = {};
  const name = text(fields, "name");
  if (!name) errors.name = "required";
  else if (name.length > options.nameMaxLength) errors.name = "tooLong";

  const rawEmail = text(fields, "email");
  const email = rawEmail ? rawEmail.toLowerCase() : null;
  if (email && !z.email().safeParse(email).success) errors.email = "invalid";

  const rawPhone = text(fields, "phone");
  const phone = rawPhone ? normalizePhone(rawPhone, options.callingCode) : null;
  if (rawPhone && !phone) errors.phone = "invalid";
  if (emailRequired(options.channels)) {
    if (!rawEmail) errors.email = "required";
  } else if (!rawEmail && !rawPhone) errors.contact = "required";

  const availability = text(fields, "availability") || null;
  if (availability && availability.length > options.availabilityMaxLength) errors.availability = "tooLong";
  if (fields.get("terms") !== "on") errors.terms = "required";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { name, email, phone, whatsappOptIn: options.channels.whatsapp && phone !== null && fields.get("whatsapp") === "on", availability },
  };
}
