"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { filterCatalog } from "@/lib/catalog/applicability";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { getServerEnv } from "@/lib/env";
import { geocodeAddress } from "@/lib/geocoding";
import { clientIp } from "@/lib/http/client-ip";
import { contactChannels } from "@/lib/notify";
import { consumeRateLimit } from "@/lib/rate-limit";
import { parseContact, parseCoordinates, parseGarageSelection, parseIssueSelection, roundCoordinate, type ContactErrors } from "@/lib/requests/journey";
import { markRequestSent, saveGarageSelection, saveRequestItems, saveRequestLocation } from "@/lib/requests/journey-repository";
import { candidatesFor, loadJourney, notifySentRequest } from "@/lib/requests/journey-service";
import { isAcceptableToken } from "@/lib/requests/token";
import { redactPersonalData } from "@/lib/text/redact";

/** Demande en brouillon ouverte par son jeton (champ caché « token ») ; null sinon. */
async function draftFrom(form: FormData) {
  const token = String(form.get("token") ?? "");
  if (!isAcceptableToken(token)) return null;
  const journey = await loadJourney(token);
  return journey && journey.request.status === "draft" ? { token, journey } : null;
}

const back = async (token: string, path: string, query: Record<string, string> = {}) =>
  redirect({ href: { pathname: `/request/${token}${path}`, query }, locale: await getLocale() });

/** Étape 1 — pannes cochées dans le catalogue (filtré pour le véhicule). */
export async function saveIssuesAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  const found = await draftFrom(form);
  if (!found) return redirect({ href: "/", locale });
  const { request } = found.journey;
  const config = getConfig();
  const [catalog, max] = await Promise.all([loadCatalog(locale), config.getSetting("request.max_issues")]);
  const known = new Set(
    filterCatalog(catalog, request.energy).flatMap((system) => [
      ...system.items.map((item) => `item:${item.key}`),
      ...system.symptoms.map((symptom) => `symptom:${symptom.key}`),
    ]),
  );
  const parsed = parseIssueSelection(form.getAll("issue"), known, max);
  if (!parsed.ok) return back(found.token, "/repair", { error: parsed.error });
  await saveRequestItems(request.id, parsed.keys);
  return back(found.token, "/location");
}

/** Étape 2 — ville (géocodée) ou position du navigateur, arrondie (request.location_decimals). */
export async function saveLocationAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  const found = await draftFrom(form);
  if (!found) return redirect({ href: "/", locale });
  const { request } = found.journey;
  const config = getConfig();
  const decimals = await config.getSetting("request.location_decimals");
  const coordinates = parseCoordinates(form);
  if (coordinates) {
    await saveRequestLocation(request.id, {
      latitude: roundCoordinate(coordinates.latitude, decimals),
      longitude: roundCoordinate(coordinates.longitude, decimals),
      label: null,
    });
    return back(found.token, "/garages");
  }
  const city = String(form.get("city") ?? "").trim();
  if (!city) return back(found.token, "/location", { error: "required" });
  const result = await geocodeAddress(request.countryCode, { address: city, postalCode: null, city: null });
  if (result.status !== "found") return back(found.token, "/location", { error: result.status === "not_found" ? "notFound" : "unavailable", city });
  await saveRequestLocation(request.id, {
    latitude: roundCoordinate(result.point.latitude, decimals),
    longitude: roundCoordinate(result.point.longitude, decimals),
    label: result.point.label,
  });
  return back(found.token, "/garages");
}

/** Étape 3 — garages cochés, uniquement parmi ceux proposés (vérifiés de nouveau ici). */
export async function saveGaragesAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  const found = await draftFrom(form);
  if (!found) return redirect({ href: "/", locale });
  const [matches, max] = await Promise.all([candidatesFor(found.journey), getConfig().getSetting("request.max_garages")]);
  const parsed = parseGarageSelection(form.getAll("garage"), new Set(matches.map((match) => match.garage.id)), max);
  if (!parsed.ok) return back(found.token, "/garages", { error: parsed.error });
  await saveGarageSelection(
    found.journey.request.id,
    matches.filter((match) => parsed.ids.includes(match.garage.id)),
  );
  return back(found.token, "/contact");
}

export interface ContactState {
  errors?: ContactErrors;
  error?: "rateLimited" | "selectionChanged";
  retryMinutes?: number;
  /** Saisie réaffichée après une erreur (jamais journalisée). */
  values?: Record<string, string>;
}

/**
 * Étape 4 — coordonnées et envoi. Les garages choisis sont vérifiés de nouveau (zone, profil, pannes) ; ensuite la
 * demande part : garages prévenus (garage.new_request), lien de suivi envoyé à l'automobiliste (customer.request_sent).
 */
export async function sendRequestAction(_previous: ContactState, form: FormData): Promise<ContactState> {
  const locale = await getLocale();
  const found = await draftFrom(form);
  if (!found) return redirect({ href: "/", locale });
  const values = Object.fromEntries(
    ["name", "email", "phone", "availability"].map((name) => [name, String(form.get(name) ?? "")]),
  );
  const config = getConfig();
  const [nameMaxLength, availabilityMaxLength, callingCode, termsVersion, expiryHours, limit, windowMinutes, country] = await Promise.all([
    config.getSetting("request.name_max_length"),
    config.getSetting("request.availability_max_length"),
    config.getSetting("phone.calling_code", found.journey.request.countryCode),
    config.getSetting("customer.terms_version"),
    config.getSetting("request.expiry_hours"),
    config.getSetting("request.send_limit_per_ip"),
    config.getSetting("request.send_limit_window_minutes"),
    config.getCountry(found.journey.request.countryCode),
  ]);
  const parsed = parseContact(form, { nameMaxLength, availabilityMaxLength, callingCode, channels: contactChannels() });
  if (!parsed.ok) return { errors: parsed.errors, values };

  // Les garages choisis doivent toujours être proposés (profil, zone et pannes ont pu changer depuis le choix).
  const proposed = new Set((await candidatesFor(found.journey)).map((match) => match.garage.id));
  if (found.journey.recipients.length === 0 || found.journey.recipients.some((recipient) => !proposed.has(recipient.garageId))) {
    return { error: "selectionChanged", values };
  }
  const allowed = await consumeRateLimit(
    { action: "request.send", limit, windowMinutes },
    clientIp(await headers(), getServerEnv().CLIENT_IP_HEADER),
  );
  if (!allowed) return { error: "rateLimited", retryMinutes: windowMinutes, values };

  // Disponibilités : texte libre transmis au garage, nettoyé des données personnelles.
  const availability = parsed.value.availability ? redactPersonalData(parsed.value.availability, country.platePattern) : null;
  const sent = await markRequestSent(found.journey.request.id, {
    contact: { ...parsed.value, availability },
    language: locale,
    termsVersion,
    expiryHours,
  });
  if (sent) after(() => notifySentRequest(found.token));
  return back(found.token, "", { sent: "1" });
}
