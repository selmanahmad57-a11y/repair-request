import { and, count, desc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { appointments, garages, quotes, requests } from "@/lib/db/schema";
import type { CancelReason, Party } from "./appointment";

const appointmentColumns = {
  id: appointments.id,
  requestId: appointments.requestId,
  quoteId: appointments.quoteId,
  garageId: appointments.garageId,
  startsAt: appointments.startsAt,
  status: appointments.status,
  cancelledBy: appointments.cancelledBy,
  cancelReason: appointments.cancelReason,
  cancelledAt: appointments.cancelledAt,
  garageName: garages.name,
  garageSlug: garages.slug,
  garageAddress: garages.address,
  garagePostalCode: garages.postalCode,
  garageCity: garages.city,
  garageEmail: garages.email,
  garageLanguage: garages.language,
};

/** Rendez-vous d'une demande, du plus récent au plus ancien (confirmé ou annulés). */
export async function listAppointments(requestId: string) {
  return getDb()
    .select(appointmentColumns)
    .from(appointments)
    .innerJoin(garages, eq(garages.id, appointments.garageId))
    .where(eq(appointments.requestId, requestId))
    .orderBy(desc(appointments.createdAt));
}

export type Appointment = Awaited<ReturnType<typeof listAppointments>>[number];

/** Adresse du garage sur une ligne (notifications, page de suivi). */
export const garageAddress = (appointment: Pick<Appointment, "garageAddress" | "garagePostalCode" | "garageCity">) =>
  [appointment.garageAddress, [appointment.garagePostalCode, appointment.garageCity].filter(Boolean).join(" ")].filter(Boolean).join(", ");

/**
 * F6 — rendez-vous confirmé : la demande passe de « répondue » à « rendez-vous confirmé » (une seule fois), puis le
 * rendez-vous est créé. Renvoie son id, ou null si la demande n'attend plus de choix.
 */
export async function confirmAppointment(requestId: string, quoteId: string, startsAt: Date): Promise<string | null> {
  const db = getDb();
  const [quote] = await db
    .select({ garageId: quotes.garageId })
    .from(quotes)
    .where(and(eq(quotes.id, quoteId), eq(quotes.requestId, requestId)))
    .limit(1);
  if (!quote) return null;
  const [moved] = await db
    .update(requests)
    .set({ status: "appointment_confirmed", updatedAt: sql`now()` })
    .where(and(eq(requests.id, requestId), eq(requests.status, "answered")))
    .returning({ id: requests.id });
  if (!moved) return null;
  const [created] = await db
    .insert(appointments)
    .values({ requestId, quoteId, garageId: quote.garageId, startsAt })
    .returning({ id: appointments.id });
  return created?.id ?? null;
}

/**
 * F6 — annulation avant l'heure du rendez-vous. Par le client : la demande est annulée. Par le garage : la demande
 * revient à « répondue » (le client choisit un autre devis ; celui de ce garage est retiré).
 */
export async function cancelAppointment(appointmentId: string, by: Party, reason: CancelReason): Promise<boolean> {
  const db = getDb();
  const [cancelled] = await db
    .update(appointments)
    .set({ status: "cancelled", cancelledBy: by, cancelReason: reason, cancelledAt: sql`now()` })
    .where(and(eq(appointments.id, appointmentId), eq(appointments.status, "confirmed"), gt(appointments.startsAt, sql`now()`)))
    .returning({ requestId: appointments.requestId });
  if (!cancelled) return false;
  await db
    .update(requests)
    .set({ status: by === "customer" ? "cancelled" : "answered", updatedAt: sql`now()` })
    .where(and(eq(requests.id, cancelled.requestId), eq(requests.status, "appointment_confirmed")));
  return true;
}

/** Rendez-vous confirmé d'un garage pour une demande (vue du garage), ou le dernier annulé, ou null. */
export async function garageAppointment(garageId: number, requestId: string): Promise<Appointment | null> {
  const rows = await listAppointments(requestId);
  return rows.find((row) => row.garageId === garageId) ?? null;
}

/**
 * Rappels dus (F6) : rendez-vous confirmés commençant d'ici `hoursBefore` heures, sans rappel. Chacun est marqué
 * « rappelé » avant l'envoi (un rappel n'est jamais envoyé deux fois, même si deux tâches tournent en même temps).
 */
export async function claimDueReminders(hoursBefore: number) {
  return getDb()
    .update(appointments)
    .set({ reminderSentAt: sql`now()` })
    .where(
      and(
        eq(appointments.status, "confirmed"),
        isNull(appointments.reminderSentAt),
        gt(appointments.startsAt, sql`now()`),
        lte(appointments.startsAt, sql`now() + make_interval(hours => ${hoursBefore})`),
      ),
    )
    .returning({ id: appointments.id, requestId: appointments.requestId });
}

/** Annulations par garage (indicateur de fiabilité, non public en V1 ; tableau des indicateurs F9). */
export async function cancellationsByGarage() {
  return getDb()
    .select({ garageId: appointments.garageId, by: appointments.cancelledBy, cancellations: count() })
    .from(appointments)
    .where(eq(appointments.status, "cancelled"))
    .groupBy(appointments.garageId, appointments.cancelledBy);
}
