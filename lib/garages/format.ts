import type { Weekday } from "./profile";

// hardcode-ok: durée d'un jour en millisecondes (calcul de dates, technique)
const DAY_MS = 86_400_000;
// hardcode-ok: le 1er janvier 1970 (date 0) est un jeudi, jour ISO 4
const EPOCH_WEEKDAY = 4;
// hardcode-ok: nombre de jours d'une semaine
const WEEK_DAYS = 7;

/** Date UTC tombant le jour ISO demandé : à formater avec { weekday: "long", timeZone: "UTC" }. */
export function weekdayDate(weekday: Weekday): Date {
  return new Date((((weekday - EPOCH_WEEKDAY) % WEEK_DAYS) + WEEK_DAYS) * DAY_MS);
}

/** « 08:30 » → date UTC à cette heure : à formater avec { hour: "numeric", minute: "2-digit", timeZone: "UTC" }. */
export function timeDate(hhmm: string): Date {
  const [hours = 0, minutes = 0] = hhmm.split(":").map(Number);
  const date = new Date(0);
  date.setUTCHours(hours, minutes);
  return date;
}
