import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales.generated";
import { loadCatalog } from "@/lib/catalog/repository";
import { getIntegrationEnv } from "@/lib/env";
import { findGarageCandidates } from "@/lib/garages/candidates";
import { sendNotification } from "@/lib/notify/send";
import { expireUnansweredRecipients } from "@/lib/quotes/repository";
import { openAccessToken } from "@/lib/plate";
import { nextStep, requestIssues } from "./journey";
import {
  expireOverdueRequests,
  getCustomer,
  issueLabel,
  latestConfirmation,
  listRecipients,
  listRequestItems,
} from "./journey-repository";
import { getRequestSummaryByToken, getRequestSummaryById } from "./repository";

/**
 * F4 — état complet d'une demande pour le parcours (pannes, lieu, garages choisis), ouverte par son jeton.
 * Une demande envoyée dont le délai est passé est d'abord expirée (l'automobiliste est prévenu).
 */
export async function loadJourney(token: string) {
  let request = await getRequestSummaryByToken(token);
  if (!request) return null;
  if (request.status === "sent" && request.expiresAt && request.expiresAt <= new Date()) {
    await expireAndNotify(request.id);
    request = (await getRequestSummaryByToken(token)) ?? request;
  }
  const [items, analysis, recipients] = await Promise.all([
    listRequestItems(request.id),
    latestConfirmation(request.id),
    listRecipients(request.id),
  ]);
  const issues = requestIssues(items, analysis);
  const state = {
    status: request.status,
    issueCount: issues.length,
    hasLocation: request.latitude !== null && request.longitude !== null,
    selectedGarages: recipients.length,
  };
  return { request, items, issues, recipients, state, next: nextStep(state) };
}

export type Journey = NonNullable<Awaited<ReturnType<typeof loadJourney>>>;

/** Garages proposés pour la demande (moteur F4 : profil complet, zone, compatibilité, couverture, tri). */
export async function candidatesFor(journey: Journey) {
  const { request, issues } = journey;
  if (issues.length === 0 || request.latitude === null || request.longitude === null) return [];
  return findGarageCandidates({
    countryCode: request.countryCode,
    energy: request.energy,
    vehicleType: request.vehicleType,
    makeId: request.makeId,
    issues,
    position: { latitude: request.latitude, longitude: request.longitude },
  });
}

/** Véhicule et pannes rédigés dans la langue du destinataire (notifications). */
export async function describeFor(language: string, request: Journey["request"], issues: (string | null)[]) {
  const [catalog, tv, tj] = await Promise.all([
    loadCatalog(language),
    getTranslations({ locale: language as Locale, namespace: "Vehicle" }),
    getTranslations({ locale: language as Locale, namespace: "Journey" }),
  ]);
  const vehicle = [request.makeName, request.modelName, request.generationName, tv(`energies.${request.energy}`)]
    .filter((part): part is string => Boolean(part))
    .join(" ");
  const repair = issues.map((key) => issueLabel(key, catalog) ?? tj("toClarify")).join(", ");
  return { vehicle, repair };
}

/** Lien de suivi de l'automobiliste (jeton déchiffré), ou l'accueil pour une demande sans jeton chiffré. */
export function trackingLink(language: string, accessTokenEncrypted: string | null): string {
  const base = getIntegrationEnv().APP_BASE_URL;
  return accessTokenEncrypted ? `${base}/${language}/request/${openAccessToken(accessTokenEncrypted)}` : `${base}/${language}`;
}

/** Après l'envoi : chaque garage destinataire est prévenu dans sa langue, l'automobiliste reçoit son lien de suivi. */
export async function notifySentRequest(token: string): Promise<void> {
  const journey = await loadJourney(token);
  if (!journey || journey.request.status !== "sent") return;
  const { request, issues } = journey;
  const base = getIntegrationEnv().APP_BASE_URL;
  for (const recipient of journey.recipients.filter((r) => r.status === "sent")) {
    const { vehicle, repair } = await describeFor(recipient.language, request, issues);
    await sendNotification(
      "garage.new_request",
      { language: recipient.language, email: recipient.email, phone: null, whatsappOptIn: false, requestId: request.id, garageId: recipient.garageId },
      { vehicle, repair, link: `${base}/${recipient.language}/garage/requests/${request.id}` },
    );
  }
  const customer = await getCustomer(request.id);
  if (customer) {
    const { vehicle } = await describeFor(customer.language, request, issues);
    await sendNotification(
      "customer.request_sent",
      { ...customer, requestId: request.id },
      { vehicle, link: `${base}/${customer.language}/request/${token}` },
    );
  }
}

/**
 * Expiration des demandes sans réponse (une seule, ou toutes pour la tâche planifiée `pnpm requests:expire`) ;
 * l'automobiliste est prévenu (customer.request_expired). Renvoie le nombre de demandes expirées.
 */
export async function expireAndNotify(requestId?: string): Promise<number> {
  const expired = await expireOverdueRequests(requestId);
  // Tâche planifiée : les garages qui n'ont pas répondu à temps à une demande déjà répondue par d'autres (F5).
  if (!requestId) await expireUnansweredRecipients();
  for (const row of expired) {
    const [request, customer] = await Promise.all([getRequestSummaryById(row.id), getCustomer(row.id)]);
    if (!request || !customer) continue;
    const issues = requestIssues(await listRequestItems(row.id), await latestConfirmation(row.id));
    const { vehicle } = await describeFor(customer.language, request, issues);
    await sendNotification(
      "customer.request_expired",
      { ...customer, requestId: row.id },
      { vehicle, link: trackingLink(customer.language, row.accessTokenEncrypted) },
    );
  }
  return expired.length;
}
