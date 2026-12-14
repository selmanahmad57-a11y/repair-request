"use server";

import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { parseCancel, parseChoice } from "@/lib/appointments/appointment";
import { cancelAppointment, confirmAppointment, listAppointments } from "@/lib/appointments/repository";
import { notifyAppointmentCancelled, notifyAppointmentConfirmed } from "@/lib/appointments/service";
import { listQuotes } from "@/lib/quotes/repository";
import { loadJourney } from "@/lib/requests/journey-service";
import { isAcceptableToken } from "@/lib/requests/token";

/** Demande ouverte par son jeton (champ caché « token »), ou null. */
async function journeyFrom(form: FormData) {
  const token = String(form.get("token") ?? "");
  if (!isAcceptableToken(token)) return null;
  const journey = await loadJourney(token);
  return journey ? { token, journey } : null;
}

const back = async (token: string, query: Record<string, string>) =>
  redirect({ href: { pathname: `/request/${token}`, query }, locale: await getLocale() });

/** F6 — le client choisit un devis et l'un de ses créneaux : rendez-vous confirmé, client et garage prévenus. */
export async function chooseQuoteAction(form: FormData): Promise<void> {
  const found = await journeyFrom(form);
  if (!found) return redirect({ href: "/", locale: await getLocale() });
  const { journey, token } = found;
  if (journey.request.status !== "answered") return back(token, {});
  const [quotes, history] = await Promise.all([listQuotes(journey.request.id), listAppointments(journey.request.id)]);
  const withdrawn = new Set(history.filter((row) => row.cancelledBy === "garage").map((row) => row.garageId));
  const choice = parseChoice(
    form,
    quotes.map((quote) => ({ id: quote.id, slots: quote.slots, withdrawn: withdrawn.has(quote.garageId) })),
    new Date(),
  );
  if (!choice.ok) return back(token, { choice: choice.error });
  const appointmentId = await confirmAppointment(journey.request.id, choice.quoteId, choice.startsAt);
  if (!appointmentId) return back(token, { choice: "unavailable" });
  after(() => notifyAppointmentConfirmed(journey.request.id, appointmentId));
  return back(token, { confirmed: "1" });
}

/** F6 — le client annule son rendez-vous (avant l'heure), avec un motif : la demande est annulée, le garage prévenu. */
export async function cancelByCustomerAction(form: FormData): Promise<void> {
  const found = await journeyFrom(form);
  if (!found) return redirect({ href: "/", locale: await getLocale() });
  const { journey, token } = found;
  const reason = parseCancel(form, "customer");
  if (!reason) return back(token, { cancel: "reasonRequired" });
  const [active] = (await listAppointments(journey.request.id)).filter((row) => row.status === "confirmed");
  if (!active || !(await cancelAppointment(active.id, "customer", reason))) return back(token, { cancel: "closed" });
  after(() => notifyAppointmentCancelled(journey.request.id, active.id));
  return back(token, { cancelled: "1" });
}
