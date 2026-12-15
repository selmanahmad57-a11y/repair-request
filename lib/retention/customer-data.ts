import { eq, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { customers } from "@/lib/db/schema";
import { openPlate } from "@/lib/plate";

/**
 * Droits des automobilistes (RGPD, art. 15, 17 et 20) : retrouver leurs demandes par e-mail ou téléphone, les
 * exporter, les supprimer. Utilisé par `pnpm customer:export` et `pnpm customer:delete`, après vérification de
 * l'identité de la personne. Jamais de jeton ni d'empreinte dans l'export ; la plaque y figure en clair (elle
 * appartient à la personne).
 */
export async function customerRequestIds(contact: { email?: string | null; phone?: string | null }): Promise<string[]> {
  const conditions = [
    contact.email ? eq(customers.email, contact.email) : undefined,
    contact.phone ? eq(customers.phone, contact.phone) : undefined,
  ].filter((condition) => condition !== undefined);
  if (conditions.length === 0) return [];
  const rows = await getDb()
    .select({ requestId: customers.requestId })
    .from(customers)
    .where(or(...conditions));
  return rows.map((row) => row.requestId);
}

/** Tables rattachées à une demande, exportées telles quelles (lignes JSON), sauf colonnes techniques retirées. */
const REQUEST_TABLES = [
  "customers",
  "request_items",
  "request_ai_analyses",
  "request_recipients",
  "quotes",
  "appointments",
  "notifications_log",
] as const;

type Row = Record<string, unknown>;

async function rows(query: ReturnType<typeof sql>): Promise<Row[]> {
  const result = await getDb().execute(query);
  return result.rows.map((row) => (row as { data: Row }).data);
}

export async function exportCustomerData(ids: readonly string[]): Promise<Row[]> {
  const list = [...ids];
  if (list.length === 0) return [];
  const requests = await rows(sql`
    select to_jsonb(r) - 'access_token_hash' - 'access_token_encrypted' - 'plate_encrypted'
           || jsonb_build_object('plate_encrypted_value', r.plate_encrypted) as data
    from requests r where r.id in ${list} order by r.created_at`);
  const related: Record<string, Row[]> = {};
  for (const table of REQUEST_TABLES) {
    related[table] = await rows(sql`select to_jsonb(t) as data from ${sql.identifier(table)} t where t.request_id in ${list}`);
  }
  const media = await rows(sql`
    select jsonb_build_object('id', m.id, 'request_id', m.request_id, 'kind', m.kind, 'created_at', m.created_at) as data
    from request_media m where m.request_id in ${list}`);
  const slots = await rows(sql`
    select to_jsonb(s) as data from quote_slots s join quotes q on q.id = s.quote_id where q.request_id in ${list}`);
  const garages = await rows(sql`
    select jsonb_build_object('id', g.id, 'name', g.name, 'address', g.address, 'city', g.city) as data
    from garages g where g.id in (select garage_id from request_recipients where request_id in ${list})`);

  return requests.map((request) => {
    const { plate_encrypted_value: sealed, ...rest } = request;
    const id = rest.id;
    const own = (items: Row[]) => items.filter((item) => item.request_id === id);
    const quotes = own(related.quotes ?? []);
    return {
      ...rest,
      plate: typeof sealed === "string" ? openPlate(sealed) : null,
      customer: own(related.customers ?? [])[0] ?? null,
      items: own(related.request_items ?? []),
      aiAnalyses: own(related.request_ai_analyses ?? []),
      media: own(media),
      recipients: own(related.request_recipients ?? []).map((recipient) => ({
        ...recipient,
        garage: garages.find((garage) => garage.id === recipient.garage_id) ?? null,
      })),
      quotes: quotes.map((quote) => ({ ...quote, slots: slots.filter((slot) => slot.quote_id === quote.id) })),
      appointments: own(related.appointments ?? []),
      notifications: own(related.notifications_log ?? []),
    };
  });
}

/** Contact saisi par l'opérateur : e-mail (minuscules) ou téléphone (E.164). */
export function parseContact(raw: string, normalizePhone: (value: string) => string | null): { email?: string; phone?: string } | null {
  const value = raw.trim();
  if (value.includes("@")) return { email: value.toLowerCase() };
  const phone = normalizePhone(value);
  return phone ? { phone } : null;
}
