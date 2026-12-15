import { expect, test } from "@playwright/test";
import { seedGarage, signInGarage } from "./fixtures";
import { garageRun } from "./garage-support";
import { sha256, sql, useOwnIp } from "./support";

/** §9 (S18) — « Se déconnecter de tous les appareils » pour les garages. */
const run = garageRun();

test.afterAll(async () => run.cleanup());

test("toutes les sessions et les liens de connexion en attente sont supprimés", async ({ page, browser }) => {
  await useOwnIp(page);
  const garage = await seedGarage(run, { profile: "general" });
  await signInGarage(page, garage.id);

  // Deuxième appareil, et un lien de connexion reçu mais pas encore utilisé.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signInGarage(otherPage, garage.id);
  await sql().query("insert into garage_login_tokens (token_hash, garage_id, expires_at) values ($1, $2, now() + interval '1 hour')", [
    sha256(`pending-${garage.id}-${Date.now()}`),
    garage.id,
  ]);
  await otherPage.goto("/fr/garage");
  await expect(otherPage).toHaveURL(/\/fr\/garage$/);

  await page.goto("/fr/garage");
  await page.getByRole("button", { name: "Se déconnecter de tous les appareils" }).click();
  await expect(page).toHaveURL(/\/fr\/garage\/login\?signedOut=all$/);
  await expect(page.getByRole("status")).toHaveText(/déconnecté de tous vos appareils/);

  await otherPage.goto("/fr/garage");
  await expect(otherPage).toHaveURL(/\/fr\/garage\/login$/);
  const [counts] = await sql().query(
    `select (select count(*)::int from garage_sessions where garage_id = $1) as sessions,
            (select count(*)::int from garage_login_tokens where garage_id = $1) as tokens`,
    [garage.id],
  );
  expect(counts).toEqual({ sessions: 0, tokens: 0 });
  await other.close();
});
