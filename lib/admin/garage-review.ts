import { and, asc, count, eq, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales.generated";
import { getDb } from "@/lib/db/client";
import { garageDocuments, garages } from "@/lib/db/schema";
import { getIntegrationEnv } from "@/lib/env";
import { sendNotification } from "@/lib/notify/send";
import type { RejectionReason } from "./rejection";

/**
 * F9 — file des garages à vérifier (statut pending_review : contrôles automatiques de F8 non concluants) :
 * justificatif demandé (Kbis ou avis de situation INSEE), puis validation ou refus avec motif. Le garage est prévenu.
 */


const reviewColumns = {
  id: garages.id,
  name: garages.name,
  registryId: garages.registryId,
  activityCodes: garages.activityCodes,
  fromRegistry: garages.fromRegistry,
  address: garages.address,
  postalCode: garages.postalCode,
  city: garages.city,
  email: garages.email,
  language: garages.language,
  status: garages.status,
  reviewReasons: garages.reviewReasons,
  proofRequestedAt: garages.proofRequestedAt,
  reviewedAt: garages.reviewedAt,
  rejectionReason: garages.rejectionReason,
  createdAt: garages.createdAt,
};

/** Garages à vérifier, les plus anciens d'abord, avec le nombre de justificatifs reçus. */
export async function listPendingGarages() {
  return getDb()
    .select({ ...reviewColumns, documents: count(garageDocuments.id) })
    .from(garages)
    .leftJoin(garageDocuments, eq(garageDocuments.garageId, garages.id))
    .where(eq(garages.status, "pending_review"))
    .groupBy(garages.id)
    .orderBy(asc(garages.createdAt));
}

export async function getGarageForReview(id: number) {
  const [row] = await getDb().select(reviewColumns).from(garages).where(eq(garages.id, id)).limit(1);
  return row ?? null;
}

const dashboardLink = (language: string) => `${getIntegrationEnv().APP_BASE_URL}/${language}/garage`;

async function notifyGarage(id: number, type: "garage.proof_requested" | "garage.validated" | "garage.rejected", reason?: RejectionReason) {
  const garage = await getGarageForReview(id);
  if (!garage) return;
  const t = await getTranslations({ locale: garage.language as Locale, namespace: "AdminGarages" });
  await sendNotification(
    type,
    { language: garage.language, email: garage.email, phone: null, whatsappOptIn: false, garageId: id },
    { garage: garage.name, link: dashboardLink(garage.language), reason: reason ? t(`rejectionReasons.${reason}`) : "" },
  );
}

/** Demande de justificatif (une demande déjà faite peut être renouvelée). */
export async function requestProof(id: number): Promise<boolean> {
  const updated = await getDb()
    .update(garages)
    .set({ proofRequestedAt: sql`now()` })
    .where(and(eq(garages.id, id), eq(garages.status, "pending_review")))
    .returning({ id: garages.id });
  if (updated.length === 0) return false;
  await notifyGarage(id, "garage.proof_requested");
  return true;
}

/** Décision : validé (le garage peut recevoir des demandes si son profil est complet) ou refusé avec motif. */
export async function decideGarage(id: number, adminId: number, decision: { validate: true } | { validate: false; reason: RejectionReason }): Promise<boolean> {
  const updated = await getDb()
    .update(garages)
    .set({
      status: decision.validate ? "validated" : "rejected",
      reviewedAt: sql`now()`,
      reviewedBy: adminId,
      rejectionReason: decision.validate ? null : decision.reason,
    })
    .where(and(eq(garages.id, id), eq(garages.status, "pending_review")))
    .returning({ id: garages.id });
  if (updated.length === 0) return false;
  await notifyGarage(id, decision.validate ? "garage.validated" : "garage.rejected", decision.validate ? undefined : decision.reason);
  return true;
}
