"use server";

import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { requireGarage } from "@/lib/garages/auth";
import { parseDecline, parseQuote, type QuoteErrors } from "@/lib/quotes/quote";
import { declineRequest } from "@/lib/quotes/repository";
import { notifyNewQuote, quoteContext, submitQuote } from "@/lib/quotes/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface QuoteState {
  errors?: QuoteErrors;
  /** La demande ne peut plus recevoir de réponse (déjà répondue, expirée, annulée). */
  error?: "closed";
  /** Saisie réaffichée après une erreur. */
  values?: Record<string, string>;
}

export interface DeclineState {
  error?: "reasonRequired" | "closed";
}

const requestIdFrom = (form: FormData) => {
  const id = String(form.get("requestId") ?? "");
  return UUID.test(id) ? id : null;
};

/** F5 — devis du garage : prix ferme, pièces, créneaux (règle anti-annulation), commentaire traduit pour le client. */
export async function quoteAction(_previous: QuoteState, form: FormData): Promise<QuoteState> {
  const locale = await getLocale();
  const garageId = await requireGarage(locale);
  const requestId = requestIdFrom(form);
  if (!requestId) return redirect({ href: "/garage/requests", locale });
  const context = await quoteContext(requestId, garageId);
  if (!context) return redirect({ href: "/garage/requests", locale });
  const values = Object.fromEntries(
    [...form.keys()].filter((name) => !name.startsWith("$") && name !== "requestId").map((name) => [name, String(form.get(name) ?? "")]),
  );
  const parsed = parseQuote(form, context.options);
  if (!parsed.ok) return { errors: parsed.errors, values };
  if (!(await submitQuote(context, garageId, parsed.value))) return { error: "closed" };
  after(() => notifyNewQuote(requestId, context.garage.name));
  return redirect({ href: { pathname: `/garage/requests/${requestId}`, query: { answered: "1" } }, locale });
}

/** F5 — refus avec motif (liste fermée). */
export async function declineAction(_previous: DeclineState, form: FormData): Promise<DeclineState> {
  const locale = await getLocale();
  const garageId = await requireGarage(locale);
  const requestId = requestIdFrom(form);
  if (!requestId) return redirect({ href: "/garage/requests", locale });
  const reason = parseDecline(form);
  if (!reason) return { error: "reasonRequired" };
  if (!(await declineRequest(garageId, requestId, reason))) return { error: "closed" };
  return redirect({ href: { pathname: `/garage/requests/${requestId}`, query: { declined: "1" } }, locale });
}
