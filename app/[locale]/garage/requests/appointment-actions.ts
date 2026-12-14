"use server";

import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { parseCancel } from "@/lib/appointments/appointment";
import { cancelAppointment, garageAppointment } from "@/lib/appointments/repository";
import { notifyAppointmentCancelled } from "@/lib/appointments/service";
import { requireGarage } from "@/lib/garages/auth";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * F6 — le garage annule le rendez-vous (avant l'heure), avec un motif : le client est prévenu et peut choisir un autre
 * devis ; l'annulation est comptée pour ce garage.
 */
export async function cancelByGarageAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  const garageId = await requireGarage(locale);
  const requestId = String(form.get("requestId") ?? "");
  if (!UUID.test(requestId)) return redirect({ href: "/garage/requests", locale });
  const back = (query: Record<string, string>) => redirect({ href: { pathname: `/garage/requests/${requestId}`, query }, locale });
  const reason = parseCancel(form, "garage");
  if (!reason) return back({ cancel: "reasonRequired" });
  const appointment = await garageAppointment(garageId, requestId);
  if (!appointment || appointment.status !== "confirmed" || !(await cancelAppointment(appointment.id, "garage", reason))) {
    return back({ cancel: "closed" });
  }
  after(() => notifyAppointmentCancelled(requestId, appointment.id));
  return back({ cancelled: "1" });
}
