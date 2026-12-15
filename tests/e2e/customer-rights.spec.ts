import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { parisSlot, sealPlateForTest, seedGarage, seedQuote, seedSentRequest } from "./fixtures";
import { garageRun } from "./garage-support";
import { sha256, sql, trackRequests } from "./support";

/** §9 (S18) — droits d'accès, de portabilité et d'effacement d'un automobiliste (pnpm customer:export / customer:delete). */
const run = garageRun();
const requests = trackRequests();

test.afterAll(async () => {
  await requests.cleanup();
  await run.cleanup();
});

// hardcode-ok: délai de démarrage d'un script tsx (compilation à la volée)
const SCRIPT_TIMEOUT_MS = 60_000;
const script = (name: string, contact: string, input = "") =>
  execFileSync("pnpm", ["-s", name, contact], { input, encoding: "utf8", env: process.env, timeout: SCRIPT_TIMEOUT_MS });

test("export JSON complet sans jeton, puis effacement de toutes les demandes du contact", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "scripts en ligne de commande : un seul projet");
  test.setTimeout(SCRIPT_TIMEOUT_MS * 3);
  const garage = await seedGarage(run, { profile: "general" });
  const first = await seedSentRequest(garage, requests, "pt", { phone: "+33612345678" });
  await sql().query("update requests set plate_encrypted = $1 where id = $2", [sealPlateForTest("AB-123-CD"), first.requestId]);
  await seedQuote(garage, first.requestId, 240, [parisSlot(2, 10)]);
  // Deuxième demande du même client (même e-mail), et une demande d'un autre client qui doit rester.
  const second = await seedSentRequest(garage, requests);
  await sql().query("update customers set email = $1 where request_id = $2", [first.email, second.requestId]);
  const other = await seedSentRequest(garage, requests);

  const output = script("customer:export", first.email.toUpperCase());
  const exported = JSON.parse(output) as { requests: Record<string, unknown>[] };
  expect(exported.requests.map((r) => r.id).sort()).toEqual([first.requestId, second.requestId].sort());
  const withPlate = exported.requests.find((r) => r.id === first.requestId)!;
  expect(withPlate.plate).toBe("AB-123-CD");
  expect(withPlate.customer).toMatchObject({ name: "Ana", email: first.email, phone: "+33612345678" });
  expect((withPlate.quotes as { slots: unknown[] }[])[0]!.slots).toHaveLength(1);
  expect((withPlate.recipients as { garage: { name: string } }[])[0]!.garage.name).toBe(garage.name);
  // Ni jeton, ni empreinte, ni valeur chiffrée.
  expect(output).not.toContain(sha256(first.token));
  expect(output).not.toContain("access_token");
  expect(output).not.toContain("v1:");

  // Retrouvé aussi par le téléphone, au format national.
  expect((JSON.parse(script("customer:export", "06 12 34 56 78")) as { requests: unknown[] }).requests).toHaveLength(1);

  expect(script("customer:delete", first.email, "non\n")).toContain("Annulé");
  expect(script("customer:delete", first.email, "supprimer\n")).toContain("2 demande(s) supprimée(s)");
  const left = await sql().query("select id from requests where id = any($1::uuid[])", [[first.requestId, second.requestId, other.requestId]]);
  expect(left.map((r) => r.id)).toEqual([other.requestId]);
});
