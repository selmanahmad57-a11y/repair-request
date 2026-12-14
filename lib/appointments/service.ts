import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales.generated";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { requests } from "@/lib/db/schema";
import { getIntegrationEnv } from "@/lib/env";
import { sendNotification } from "@/lib/notify/send";
import { requestIssues } from "@/lib/requests/journey";
import { getCustomer, latestConfirmation, listRequestItems } from "@/lib/requests/journey-repository";
import { describeFor, trackingLink } from "@/lib/requests/journey-service";
import { getRequestSummaryById } from "@/lib/requests/repository";
import type { CancelReason } from "./appointment";
import { claimDueReminders, garageAddress, listAppointments, type Appointment } from "./repository";

/**
 * F6, F7 — notifications des rendez-vous, chacune dans la langue de son destinataire : date et heure dans le fuseau du
 * pays, motif d'annulation traduit, lien personnel du client ou lien de la demande dans l'espace garage.
 */
async function loadContext(requestId: string, appointmentId: string) {
  const [request, customer, appointment, [token], items, analysis] = await Promise.all([
    getRequestSummaryById(requestId),
    getCustomer(requestId),
    listAppointments(requestId).then((rows) => rows.find((row) => row.id === appointmentId) ?? null),
    getDb().select({ value: requests.accessTokenEncrypted }).from(requests).where(eq(requests.id, requestId)).limit(1),
    listRequestItems(requestId),
    latestConfirmation(requestId),
  ]);
  if (!request || !appointment) return null;
  const country = await getConfig().getCountry(request.countryCode);
  const when = (language: string) =>
    new Intl.DateTimeFormat(language, { dateStyle: "full", timeStyle: "short", timeZone: country.timezone }).format(appointment.startsAt);
  const reason = async (language: string, value: CancelReason | null) =>
    value ? (await getTranslations({ locale: language as Locale, namespace: "Appointments" }))(`cancelReasons.${value}`) : "";
  const issues = requestIssues(items, analysis);
  const garageLink = `${getIntegrationEnv().APP_BASE_URL}/${appointment.garageLanguage}/garage/requests/${requestId}`;
  return { request, customer, appointment, token: token?.value ?? null, issues, when, reason, garageLink };
}

type Context = NonNullable<Awaited<ReturnType<typeof loadContext>>>;

async function toCustomer(context: Context, type: "customer.appointment_confirmed" | "customer.appointment_reminder" | "customer.appointment_cancelled") {
  const { customer, appointment, request } = context;
  if (!customer) return;
  await sendNotification(
    type,
    { ...customer, requestId: request.id },
    {
      garage: appointment.garageName,
      datetime: context.when(customer.language),
      address: garageAddress(appointment),
      reason: await context.reason(customer.language, appointment.cancelReason),
      link: trackingLink(customer.language, context.token),
    },
  );
}

async function toGarage(context: Context, type: "garage.appointment_confirmed" | "garage.appointment_reminder" | "garage.appointment_cancelled") {
  const { appointment, request } = context;
  const language = appointment.garageLanguage;
  const { vehicle } = await describeFor(language, request, context.issues);
  await sendNotification(
    type,
    { language, email: appointment.garageEmail, phone: null, whatsappOptIn: false, requestId: request.id, garageId: appointment.garageId },
    { datetime: context.when(language), vehicle, reason: await context.reason(language, appointment.cancelReason), link: context.garageLink },
  );
}

/** Rendez-vous confirmé : le client et le garage sont prévenus. */
export async function notifyAppointmentConfirmed(requestId: string, appointmentId: string) {
  const context = await loadContext(requestId, appointmentId);
  if (!context) return;
  await toCustomer(context, "customer.appointment_confirmed");
  await toGarage(context, "garage.appointment_confirmed");
}

/** Annulation : l'autre partie est prévenue, avec le motif. */
export async function notifyAppointmentCancelled(requestId: string, appointmentId: string) {
  const context = await loadContext(requestId, appointmentId);
  if (!context) return;
  if (context.appointment.cancelledBy === "customer") await toGarage(context, "garage.appointment_cancelled");
  else await toCustomer(context, "customer.appointment_cancelled");
}

/** Tâche planifiée : rappels dus (appointment.reminder_hours_before), au client et au garage. Renvoie leur nombre. */
export async function sendDueReminders(): Promise<number> {
  const hoursBefore = await getConfig().getSetting("appointment.reminder_hours_before");
  const due = await claimDueReminders(hoursBefore);
  for (const row of due) {
    const context = await loadContext(row.requestId, row.id);
    if (!context) continue;
    await toCustomer(context, "customer.appointment_reminder");
    await toGarage(context, "garage.appointment_reminder");
  }
  return due.length;
}

export type { Appointment };
