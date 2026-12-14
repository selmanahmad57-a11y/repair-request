import { eq } from "drizzle-orm";
import { redactForAi } from "@/lib/ai";
import { getAiProvider } from "@/lib/ai/provider";
import { getConfig, type Config } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { garages, requests } from "@/lib/db/schema";
import { getIntegrationEnv } from "@/lib/env";
import { sendNotification } from "@/lib/notify/send";
import { openAccessToken } from "@/lib/plate";
import { getCustomer } from "@/lib/requests/journey-repository";
import { getRequestSummaryById } from "@/lib/requests/repository";
import type { QuoteInput, QuoteOptions } from "./quote";
import { saveQuote, type CommentTranslation } from "./repository";

/**
 * F5 — contexte d'une réponse : demande, langue du garage, pays (monnaie, TVA, fuseau) et règles du devis
 * (paramètres quote.*), lus avec une seule instance de configuration.
 */
export async function quoteContext(requestId: string, garageId: number, config: Config = getConfig()) {
  const request = await getRequestSummaryById(requestId);
  if (!request) return null;
  const code = request.countryCode;
  const [country, [garage], maxSlots, minHoursAhead, maxDaysAhead, partsDelayMaxDays, priceMax, commentMaxLength, showExclVat] =
    await Promise.all([
      config.getCountry(code),
      getDb().select({ language: garages.language, name: garages.name }).from(garages).where(eq(garages.id, garageId)).limit(1),
      config.getSetting("quote.max_slots", code),
      config.getSetting("quote.slot_min_hours_ahead", code),
      config.getSetting("quote.slot_max_days_ahead", code),
      config.getSetting("quote.parts_delay_max_days", code),
      config.getSetting("quote.price_max", code),
      config.getSetting("quote.comment_max_length", code),
      config.getSetting("quote.show_price_excl_vat", code),
    ]);
  if (!garage) return null;
  const options: QuoteOptions = {
    now: new Date(),
    timeZone: country.timezone,
    currency: country.currency,
    maxSlots,
    minHoursAhead,
    maxDaysAhead,
    partsDelayMaxDays,
    priceMax,
    commentMaxLength,
  };
  return { request, country, garage, options, showExclVat };
}

/**
 * Commentaire du garage traduit dans la langue du client (IA, données personnelles masquées). Même langue : pas de
 * traduction. Échec : null + motif (le client voit l'original, signalé comme non traduit).
 */
async function translateComment(comment: string, from: string, to: string, platePattern: string): Promise<CommentTranslation | null> {
  if (from === to) return null;
  const provider = await getAiProvider();
  const result = await provider.translate({ text: redactForAi(comment, platePattern), targetLanguage: to, sourceLanguage: from });
  const call = result.call;
  return {
    language: to,
    text: result.ok ? result.value.text : null,
    failure: result.ok ? null : result.reason,
    provider: call?.provider ?? provider.name,
    model: call?.model ?? null,
    promptVersion: call?.promptVersion ?? null,
    cost: call?.cost.amount ?? null,
    costCurrency: call?.cost.currency ?? null,
    durationMs: call?.durationMs ?? null,
  };
}

/** Enregistre le devis (commentaire traduit) ; false si le garage ne peut plus répondre. */
export async function submitQuote(context: NonNullable<Awaited<ReturnType<typeof quoteContext>>>, garageId: number, quote: QuoteInput) {
  const { request, country, garage } = context;
  const translation = quote.comment ? await translateComment(quote.comment, garage.language, request.language, country.platePattern) : null;
  return saveQuote({
    garageId,
    requestId: request.id,
    quote,
    currency: country.currency,
    vatRatePercent: country.vatRatePercent,
    commentLanguage: garage.language,
    translation,
  });
}

/** Nouveau devis : l'automobiliste est prévenu dans sa langue, avec son lien de suivi. */
export async function notifyNewQuote(requestId: string, garageName: string): Promise<void> {
  const [customer, [row]] = await Promise.all([
    getCustomer(requestId),
    getDb().select({ token: requests.accessTokenEncrypted }).from(requests).where(eq(requests.id, requestId)).limit(1),
  ]);
  if (!customer || !row?.token) return;
  const base = getIntegrationEnv().APP_BASE_URL;
  await sendNotification(
    "customer.new_quote",
    { ...customer, requestId },
    { garage: garageName, link: `${base}/${customer.language}/request/${openAccessToken(row.token)}` },
  );
}
