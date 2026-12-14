import { and, desc, eq, ne } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { requestRecipients, requests, vehicleGenerations, vehicleMakes, vehicleModels } from "@/lib/db/schema";
import { latestDescriptionAnalysis, listAnalysisMedia } from "@/lib/description/repository";
import { openPlate } from "@/lib/plate";
import { getGarageQuote } from "@/lib/quotes/repository";
import { requestIssues } from "@/lib/requests/journey";
import { getCustomer, latestConfirmation, listRequestItems } from "@/lib/requests/journey-repository";
import { getRequestSummaryById } from "@/lib/requests/repository";

/** F4, F5 — demandes reçues par un garage (destinataire), les plus récentes d'abord. */
export async function listReceivedRequests(garageId: number) {
  return getDb()
    .select({
      requestId: requestRecipients.requestId,
      status: requestRecipients.status,
      covered: requestRecipients.covered,
      total: requestRecipients.total,
      sentAt: requestRecipients.sentAt,
      expiresAt: requests.expiresAt,
      makeName: vehicleMakes.name,
      modelName: vehicleModels.name,
      generationName: vehicleGenerations.name,
      energy: requests.energy,
      locationLabel: requests.locationLabel,
    })
    .from(requestRecipients)
    .innerJoin(requests, eq(requests.id, requestRecipients.requestId))
    .innerJoin(vehicleMakes, eq(vehicleMakes.id, requests.makeId))
    .innerJoin(vehicleModels, eq(vehicleModels.id, requests.modelId))
    .leftJoin(vehicleGenerations, eq(vehicleGenerations.id, requests.generationId))
    .where(and(eq(requestRecipients.garageId, garageId), ne(requestRecipients.status, "selected")))
    .orderBy(desc(requestRecipients.sentAt));
}

/**
 * Une demande reçue, vue par un garage destinataire seulement (sinon null) : véhicule, plaque déchiffrée (réservée aux
 * destinataires), pannes et couverture, lieu, disponibilités, contact.
 */
export async function getReceivedRequest(garageId: number, requestId: string) {
  const [recipient] = await getDb()
    .select()
    .from(requestRecipients)
    .where(and(eq(requestRecipients.garageId, garageId), eq(requestRecipients.requestId, requestId), ne(requestRecipients.status, "selected")))
    .limit(1);
  if (!recipient) return null;
  const [request, customer, items, analysis, [plateRow], description, quote] = await Promise.all([
    getRequestSummaryById(requestId),
    getCustomer(requestId),
    listRequestItems(requestId),
    latestConfirmation(requestId),
    getDb().select({ plate: requests.plateEncrypted }).from(requests).where(eq(requests.id, requestId)).limit(1),
    latestDescriptionAnalysis(requestId),
    getGarageQuote(garageId, requestId),
  ]);
  if (!request) return null;
  const media = description ? await listAnalysisMedia(requestId, description.id) : [];
  return {
    recipient,
    request,
    customer,
    issues: requestIssues(items, analysis),
    plate: plateRow?.plate ? openPlate(plateRow.plate) : null,
    description,
    media,
    quote,
  };
}

/** Le garage a reçu cette demande (destinataire, quel que soit son statut depuis l'envoi). */
export async function isRecipient(garageId: number, requestId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ garageId: requestRecipients.garageId })
    .from(requestRecipients)
    .where(and(eq(requestRecipients.garageId, garageId), eq(requestRecipients.requestId, requestId), ne(requestRecipients.status, "selected")))
    .limit(1);
  return Boolean(row);
}
