import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { garages, quoteSlots, quotes, requestRecipients, requests } from "@/lib/db/schema";
import type { DeclineReason, QuoteInput } from "./quote";

/** Traduction du commentaire (IA) et sa trace : fournisseur, modèle, prompt, coût, durée. */
export interface CommentTranslation {
  language: string;
  text: string | null;
  failure: string | null;
  provider: string | null;
  model: string | null;
  promptVersion: number | null;
  cost: number | null;
  costCurrency: string | null;
  durationMs: number | null;
}

// hardcode-ok: code d'erreur PostgreSQL « unique_violation »
const UNIQUE_VIOLATION = "23505";

/** Un garage ne répond qu'à une demande qu'il a reçue, pas encore répondue, et dans le délai. */
const canAnswer = (garageId: number, requestId: string) =>
  and(
    eq(requestRecipients.garageId, garageId),
    eq(requestRecipients.requestId, requestId),
    eq(requestRecipients.status, "sent"),
    sql`exists (select 1 from ${requests} where ${requests.id} = ${requestId}
      and ${requests.status} in ('sent', 'answered') and ${requests.expiresAt} > now())`,
  );

/**
 * F5 — devis : enregistré d'un bloc (transaction) avec ses créneaux ; destinataire « répondu », demande « répondue »
 * (si elle ne l'était pas). Renvoie false si le garage ne peut plus répondre (déjà répondu, expirée…).
 */
export async function saveQuote(input: {
  garageId: number;
  requestId: string;
  quote: QuoteInput;
  currency: string;
  vatRatePercent: number;
  commentLanguage: string | null;
  translation: CommentTranslation | null;
}): Promise<boolean> {
  const db = getDb();
  const [open] = await db.select({ garageId: requestRecipients.garageId }).from(requestRecipients).where(canAnswer(input.garageId, input.requestId)).limit(1);
  if (!open) return false;
  const id = randomUUID();
  const { quote, translation } = input;
  try {
    await db.batch([
      db.insert(quotes).values({
        id,
        requestId: input.requestId,
        garageId: input.garageId,
        priceMinor: quote.priceMinor,
        currency: input.currency,
        vatRatePercent: input.vatRatePercent,
        partsMinor: quote.partsMinor,
        laborMinor: quote.laborMinor,
        partsAvailability: quote.partsAvailability,
        partsDelayDays: quote.partsDelayDays,
        comment: quote.comment,
        commentLanguage: quote.comment ? input.commentLanguage : null,
        commentTranslation: translation?.text ?? null,
        translationLanguage: translation?.language ?? null,
        translationFailure: translation?.failure ?? null,
        translationProvider: translation?.provider ?? null,
        translationModel: translation?.model ?? null,
        translationPromptVersion: translation?.promptVersion ?? null,
        translationCost: translation?.cost === null || translation?.cost === undefined ? null : String(translation.cost),
        translationCostCurrency: translation?.costCurrency ?? null,
        translationDurationMs: translation?.durationMs ?? null,
      }),
      db.insert(quoteSlots).values(quote.slots.map((startsAt, position) => ({ quoteId: id, position, startsAt }))),
      db
        .update(requestRecipients)
        .set({ status: "answered", respondedAt: sql`now()` })
        .where(and(eq(requestRecipients.garageId, input.garageId), eq(requestRecipients.requestId, input.requestId))),
      db
        .update(requests)
        .set({ status: "answered", updatedAt: sql`now()` })
        .where(and(eq(requests.id, input.requestId), eq(requests.status, "sent"))),
    ]);
  } catch (error) {
    // Double envoi : l'index unique (demande, garage) refuse le second devis, rien n'est enregistré.
    const code = (error as { code?: string; cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code;
    if (code === UNIQUE_VIOLATION) return false;
    throw error;
  }
  return true;
}

/** F5 — refus avec motif ; false si le garage ne peut plus répondre. */
export async function declineRequest(garageId: number, requestId: string, reason: DeclineReason): Promise<boolean> {
  const updated = await getDb()
    .update(requestRecipients)
    .set({ status: "declined", declineReason: reason, respondedAt: sql`now()` })
    .where(canAnswer(garageId, requestId))
    .returning({ garageId: requestRecipients.garageId });
  return updated.length > 0;
}

const quoteColumns = {
  id: quotes.id,
  garageId: quotes.garageId,
  priceMinor: quotes.priceMinor,
  currency: quotes.currency,
  vatRatePercent: quotes.vatRatePercent,
  partsMinor: quotes.partsMinor,
  laborMinor: quotes.laborMinor,
  partsAvailability: quotes.partsAvailability,
  partsDelayDays: quotes.partsDelayDays,
  comment: quotes.comment,
  commentLanguage: quotes.commentLanguage,
  commentTranslation: quotes.commentTranslation,
  translationLanguage: quotes.translationLanguage,
  createdAt: quotes.createdAt,
};

async function withSlots<Q extends { id: string }>(rows: Q[]): Promise<(Q & { slots: Date[] })[]> {
  if (rows.length === 0) return [];
  const slots = await getDb()
    .select({ quoteId: quoteSlots.quoteId, startsAt: quoteSlots.startsAt })
    .from(quoteSlots)
    .where(
      inArray(
        quoteSlots.quoteId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(quoteSlots.startsAt));
  return rows.map((row) => ({ ...row, slots: slots.filter((slot) => slot.quoteId === row.id).map((slot) => slot.startsAt) }));
}

/** Devis d'une demande (vue du client), avec le garage et ses créneaux, du moins cher au plus cher. */
export async function listQuotes(requestId: string) {
  const rows = await getDb()
    .select({ ...quoteColumns, garageName: garages.name, garageSlug: garages.slug, garageCity: garages.city })
    .from(quotes)
    .innerJoin(garages, eq(garages.id, quotes.garageId))
    .where(eq(quotes.requestId, requestId))
    .orderBy(asc(quotes.priceMinor), asc(quotes.createdAt));
  return withSlots(rows);
}

export type CustomerQuote = Awaited<ReturnType<typeof listQuotes>>[number];

/** Devis d'un garage pour une demande (vue du garage), ou null. */
export async function getGarageQuote(garageId: number, requestId: string) {
  const rows = await getDb()
    .select(quoteColumns)
    .from(quotes)
    .where(and(eq(quotes.garageId, garageId), eq(quotes.requestId, requestId)))
    .limit(1);
  return (await withSlots(rows))[0] ?? null;
}

/** Destinataires d'une demande encore en attente (pour l'expiration d'une demande déjà répondue). */
export async function expireUnansweredRecipients(): Promise<number> {
  const updated = await getDb()
    .update(requestRecipients)
    .set({ status: "expired" })
    .where(
      and(
        eq(requestRecipients.status, "sent"),
        sql`exists (select 1 from ${requests} where ${requests.id} = ${requestRecipients.requestId}
          and ${requests.status} <> 'sent' and ${requests.expiresAt} <= now())`,
      ),
    )
    .returning({ garageId: requestRecipients.garageId });
  return updated.length;
}
