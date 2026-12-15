import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { parisSlot, seedGarage, seedQuote, seedSentRequest } from "./fixtures";
import { garageRun } from "./garage-support";
import { sql, trackRequests } from "./support";

/**
 * §9 (S18) — purge planifiée selon les durées de conservation (paramètres retention.*) : chaque sorte d'élément est
 * préparée en base, une fois expirée et une fois récente ; seule la première est supprimée.
 */
const run = garageRun();
const requests = trackRequests();

test.afterAll(async () => {
  await requests.cleanup();
  await run.cleanup();
});

const exists = async (table: string, column: string, value: unknown) =>
  (await sql().query(`select count(*)::int as n from ${table} where ${column} = $1`, [value]))[0]!.n === 1;

test("purge : brouillons, demandes non abouties, fichiers, plaques, recherches, caches, liens et sessions", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "purge globale : un seul projet");
  const db = sql();
  const garage = await seedGarage(run);

  // Demande expirée avec une photo : la photo (fichier puis ligne) est supprimée, la demande reste.
  const expired = await seedSentRequest(garage, requests);
  const photo = randomUUID();
  await db.query("update requests set status = 'expired' where id = $1", [expired.requestId]);
  await db.query(
    "insert into request_media (id, request_id, kind, position, storage_key, content_type, byte_size) values ($1, $2, 'photo', 0, $3, 'image/jpeg', 10)",
    [photo, expired.requestId, `requests/${expired.requestId}/photo/${photo}`],
  );

  // Brouillons : abandonné (8 jours) supprimé ; récent gardé. Demande annulée depuis 7 mois : supprimée.
  const oldDraft = await seedSentRequest(garage, requests);
  const recentDraft = await seedSentRequest(garage, requests);
  const oldCancelled = await seedSentRequest(garage, requests);
  await db.query("update requests set status = 'draft', sent_at = null, updated_at = now() - interval '8 days' where id = $1", [oldDraft.requestId]);
  await db.query("update requests set status = 'draft', sent_at = null, updated_at = now() - interval '1 day' where id = $1", [recentDraft.requestId]);
  await db.query("update requests set status = 'cancelled', updated_at = now() - interval '7 months' where id = $1", [oldCancelled.requestId]);

  // Plaque : effacée 30 jours après le rendez-vous ; gardée avant.
  const past = await seedSentRequest(garage, requests);
  const upcoming = await seedSentRequest(garage, requests);
  for (const [request, days] of [
    [past, -31],
    [upcoming, 3],
  ] as const) {
    const quoteId = await seedQuote(garage, request.requestId, 100, [parisSlot(days, 10)]);
    await db.query("update requests set plate_encrypted = 'chiffrée', status = 'appointment_confirmed' where id = $1", [request.requestId]);
    await db.query(
      "insert into appointments (request_id, quote_id, garage_id, starts_at) select $1, $2, $3, starts_at from quote_slots where quote_id = $2",
      [request.requestId, quoteId, garage.id],
    );
  }

  // Recherches sans résultat, caches, liens et sessions.
  const tag = randomUUID().slice(0, 8);
  const [oldMiss] = await db.query(
    "insert into search_misses (query, normalized_query, language, created_at) values ($1, $1, 'fr', now() - interval '91 days') returning id",
    [`purge ancienne ${tag}`],
  );
  const [recentMiss] = await db.query("insert into search_misses (query, normalized_query, language) values ($1, $1, 'fr') returning id", [
    `purge récente ${tag}`,
  ]);
  await db.query("insert into company_lookups (country_code, registry_id, fetched_at) values ('FR', $1, now() - interval '400 days')", [`purge-${tag}`]);
  await db.query("insert into geocode_lookups (country_code, query_key, fetched_at) values ('FR', $1, now() - interval '400 days')", [`purge-${tag}`]);
  const [usedToken] = await db.query(
    "insert into garage_login_tokens (token_hash, garage_id, expires_at, used_at) values ($1, $2, now() + interval '1 hour', now()) returning id",
    [`${tag}-used`.padEnd(64, "0"), garage.id],
  );
  const [validToken] = await db.query(
    "insert into garage_login_tokens (token_hash, garage_id, expires_at) values ($1, $2, now() + interval '1 hour') returning id",
    [`${tag}-valid`.padEnd(64, "0"), garage.id],
  );
  const [oldSession] = await db.query(
    "insert into garage_sessions (token_hash, garage_id, expires_at) values ($1, $2, now() - interval '1 minute') returning id",
    [`${tag}-session`.padEnd(64, "0"), garage.id],
  );

  const response = await page.request.post("/api/jobs/purge", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(response.status()).toBe(200);
  const report = await response.json();
  for (const kind of ["requestMedia", "drafts", "unfinishedRequests", "plates", "searchMisses", "companyLookups", "geocodeLookups", "garageLoginTokens", "garageSessions"]) {
    expect(report[kind], kind).toBeGreaterThanOrEqual(1);
  }

  expect(await exists("request_media", "id", photo)).toBe(false);
  expect(await exists("requests", "id", expired.requestId)).toBe(true);
  expect(await exists("requests", "id", oldDraft.requestId)).toBe(false);
  expect(await exists("requests", "id", recentDraft.requestId)).toBe(true);
  expect(await exists("requests", "id", oldCancelled.requestId)).toBe(false);
  // Données du client supprimées avec sa demande.
  expect(await exists("customers", "request_id", oldCancelled.requestId)).toBe(false);
  const plates = await db.query("select id, plate_encrypted from requests where id = any($1::uuid[])", [[past.requestId, upcoming.requestId]]);
  expect(Object.fromEntries(plates.map((row) => [row.id, row.plate_encrypted]))).toEqual({
    [past.requestId]: null,
    [upcoming.requestId]: "chiffrée",
  });
  expect(await exists("search_misses", "id", oldMiss!.id)).toBe(false);
  expect(await exists("search_misses", "id", recentMiss!.id)).toBe(true);
  expect(await exists("company_lookups", "registry_id", `purge-${tag}`)).toBe(false);
  expect(await exists("geocode_lookups", "query_key", `purge-${tag}`)).toBe(false);
  expect(await exists("garage_login_tokens", "id", usedToken!.id)).toBe(false);
  expect(await exists("garage_login_tokens", "id", validToken!.id)).toBe(true);
  expect(await exists("garage_sessions", "id", oldSession!.id)).toBe(false);
  await db.query("delete from search_misses where id = $1", [recentMiss!.id]);
});
