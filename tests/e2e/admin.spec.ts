import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "../../lib/admin/password";
import { generateTotpSecret, totpCode } from "../../lib/admin/totp";
import { sealTotpSecret } from "./fixtures";
import { sql, useOwnIp, WCAG } from "./support";

/** Lettres seulement (un chiffre au hasard pourrait ressembler à une plaque et être masqué). */
const letters = (n: number) => Array.from(randomBytes(n), (b) => String.fromCharCode(97 + (b % 26))).join("");

const run = letters(8);
const email = `admin-${run}@example.test`;
const password = `${letters(12)}-${letters(12)}`;
// Préfixe distinct de celui des recherches « sans résultat » de catalog-search.spec.ts (« zqxw ») : les entrées
// créées ici ne doivent pas leur répondre quand les fichiers tournent en parallèle.
const missPrefix = `qjvx adm ${run}`;
/** Entrées créées par ce fichier, supprimées à la fin. */
const createdKeys: string[] = [];
const newKey = () => {
  const key = `e2e_${run}_${createdKeys.length}`;
  createdKeys.push(key);
  return key;
};

test.beforeAll(async () => {
  await sql().query("insert into admin_users (email, password_hash) values ($1, $2)", [email, await hashPassword(password)]);
});

/** Comptes créés par login() : un par connexion, pour qu'aucun code TOTP ne serve deux fois entre tests parallèles. */
const loginEmails: string[] = [];

test.afterAll(async () => {
  const db = sql();
  const items = (await db.query("select id from repair_items where key = any($1::text[])", [createdKeys])).map((r) => r.id);
  for (const table of ["catalog_search_entries", "catalog_synonyms", "catalog_translations"]) {
    await db.query(`delete from ${table} where entity_type = 'item' and entity_id = any($1::int[])`, [items]);
  }
  await db.query("delete from item_vehicle_rules where item_id = any($1::int[])", [items]);
  await db.query("delete from repair_items where id = any($1::int[])", [items]);
  await db.query("delete from search_misses where query like $1", [`${missPrefix}%`]);
  await db.query("delete from admin_users where email = any($1::text[])", [[email, ...loginEmails]]);
});

test.beforeEach(async ({ page }) => useOwnIp(page));

/** Connexion complète (mot de passe puis code TOTP) d'un administrateur déjà enrôlé, créé pour l'occasion. */
async function login(page: Page, locale = "fr") {
  const address = `admin-${run}-${loginEmails.length}-${letters(4)}@example.test`;
  loginEmails.push(address);
  const secret = generateTotpSecret();
  await sql().query("insert into admin_users (email, password_hash, totp_secret, totp_enabled_at) values ($1, $2, $3, now())", [
    address,
    await hashPassword(password),
    sealTotpSecret(secret),
  ]);
  await page.goto(`/${locale}/admin/login`);
  await page.locator("#email").fill(address);
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/admin/login/totp$`));
  await page.locator("#code").fill(totpCode(secret, Date.now()));
  await page.locator("form.form button[type=submit]").click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/admin$`));
}

async function search(page: Page, q: string, energy = "diesel") {
  const response = await page.request.get(`/api/catalog/search?${new URLSearchParams({ q, locale: "fr", energy })}`);
  return ((await response.json()) as { results: { key: string }[] }).results.map((r) => r.key);
}

/** Remplit les libellés obligatoires dans les 4 langues. */
async function fillLabels(page: Page, base: string) {
  for (const language of ["fr", "en", "pt", "ar"]) {
    const input = page.locator(`#label-${language}`);
    if ((await input.inputValue()) === "") await input.fill(`${base} ${language}`);
  }
}

test.describe("F9 — administration du catalogue", () => {
  test("réservée à un compte administrateur, jamais indexée", async ({ page }) => {
    for (const path of ["/fr/admin", "/fr/admin/misses", "/fr/admin/entries/new?type=item", "/fr/admin/entries/item/1"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/fr\/admin\/login$/);
    }
    const response = await page.goto("/fr/admin/login");
    expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    expect(response?.headers()["cache-control"]).toContain("no-store");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Connexion à l'administration");
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("mot de passe faux ou e-mail inconnu : même message, pas de session", async ({ page }) => {
    for (const [address, secret] of [
      [email, "mauvais mot de passe"],
      [`inconnu-${run}@example.test`, password],
    ]) {
      await page.goto("/fr/admin/login");
      await page.getByLabel("Adresse e-mail").fill(address!);
      await page.getByLabel("Mot de passe").fill(secret!);
      await page.getByRole("button", { name: "Se connecter" }).click();
      await expect(page.locator("form [role=alert]")).toHaveText("Adresse e-mail ou mot de passe incorrect.");
    }
    expect((await page.context().cookies()).map((c) => c.name)).not.toContain("admin_session");
  });

  test("créer une pièce, la retrouver dans la recherche, la modifier", async ({ page }) => {
    await login(page);
    const cookie = (await page.context().cookies()).find((c) => c.name === "admin_session");
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict" });

    await page.getByRole("link", { name: "Nouvelle pièce ou prestation" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nouvelle pièce ou prestation");
    const key = newKey();
    // Synonymes sans partie commune (la recherche est tolérante aux fautes).
    const synonym = `${letters(10)} bidule`;
    await page.getByLabel("Clé technique").fill(key);
    await page.getByLabel("Système").selectOption({ label: "Moteur" });
    await fillLabels(page, `Qjvx pièce ${run}`);
    await page.locator("#synonyms-fr").fill(synonym);
    await page.getByLabel("Diesel").check();
    await page.getByRole("button", { name: "Enregistrer" }).click();

    await expect(page).toHaveURL(/\/fr\/admin\/entries\/item\/\d+\?saved=1$/);
    await expect(page.getByRole("status")).toHaveText("Entrée enregistrée. La recherche en tient compte immédiatement.");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Modifier : Qjvx pièce ${run} fr`);
    expect(await search(page, synonym)).toContain(key);
    expect(await search(page, synonym, "electric")).not.toContain(key);

    // Modification : le nouveau synonyme remplace l'ancien dans l'index, l'entrée est marquée « gérée ici ».
    const renamed = `${letters(10)} machin`;
    await page.locator("#synonyms-fr").fill(renamed);
    await page.getByRole("button", { name: "Enregistrer" }).click();
    // Même URL qu'après la création : on attend l'effet de l'enregistrement dans la recherche.
    await expect.poll(() => search(page, renamed)).toContain(key);
    expect(await search(page, synonym)).not.toContain(key);
    await expect(page.getByRole("status")).toContainText("Entrée enregistrée");
    await expect(page.locator("#synonyms-fr")).toHaveValue(renamed);
    const [row] = await sql().query("select admin_edited_at from repair_items where key = $1", [key]);
    expect(row?.admin_edited_at).not.toBeNull();

    await page.getByRole("link", { name: "Retour au catalogue" }).click();
    await expect(page.locator(`tr[data-key="${key}"]`)).toContainText("Modifiée ici");
  });

  test("erreurs de validation : messages par champ, saisie conservée, accessible", async ({ page }) => {
    await login(page);
    await page.goto("/fr/admin/entries/new?type=symptom");
    await page.getByLabel("Clé technique").fill("Clé Invalide");
    await page.getByLabel("Système").selectOption({ label: "Moteur" });
    await page.locator("#label-fr").fill("Un symptôme");
    // Champs « required » contournés : la validation du serveur fait foi.
    await page.locator("form.admin-form").evaluate((form) => form.setAttribute("novalidate", ""));
    await page.getByRole("button", { name: "Enregistrer" }).click();

    await expect(page.locator("form [role=alert]")).toHaveText("Le formulaire contient des erreurs.");
    await expect(page.locator("#key-error")).toContainText("Clé invalide");
    await expect(page.locator("#label-en-error")).toHaveText("Libellé obligatoire.");
    await expect(page.getByText("Choisissez au moins une pièce probable.")).toBeVisible();
    await expect(page.getByLabel("Clé technique")).toHaveValue("Clé Invalide");
    await expect(page.locator("#label-fr")).toHaveValue("Un symptôme");
    await expect(page.locator("#label-en")).toHaveAttribute("aria-invalid", "true");
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("recherches sans résultat : nouvelle entrée, synonyme d'une entrée, ignorer", async ({ page }) => {
    const asEntry = `${missPrefix} a`;
    const asSynonym = `${missPrefix} b`;
    const ignored = `${missPrefix} c`;
    for (const query of [asEntry, asEntry, asSynonym, ignored]) {
      await sql().query("insert into search_misses (query, normalized_query, language, energy) values ($1, $1, 'fr', 'diesel')", [
        query,
      ]);
    }
    await login(page);
    await page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Recherches sans résultat" }).click();
    await expect(page.locator(`tr[data-miss="${asEntry}"]`)).toContainText("2");

    // 1. Nouvelle entrée, libellé prérempli dans la langue de la recherche.
    await page.getByRole("link", { name: `Ajouter « ${asEntry} » au catalogue` }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Ajouter « ${asEntry} » au catalogue`);
    await page.getByRole("link", { name: "Nouvelle pièce ou prestation" }).click();
    await expect(page.locator("#label-fr")).toHaveValue(asEntry);
    const key = newKey();
    await page.getByLabel("Clé technique").fill(key);
    await page.getByLabel("Système").selectOption({ label: "Freinage" });
    await fillLabels(page, `Qjvx manque ${run}`);
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page).toHaveURL(/\/fr\/admin\/entries\/item\/\d+\?saved=1$/);
    const id = /\/item\/(\d+)/.exec(page.url())?.[1];
    expect(await search(page, asEntry)).toContain(key);

    // 2. Comme synonyme de cette entrée.
    await page.goto("/fr/admin/misses");
    await expect(page.locator(`tr[data-miss="${asEntry}"]`)).toHaveCount(0);
    await page.getByRole("link", { name: `Ajouter « ${asSynonym} » au catalogue` }).click();
    await page.getByLabel("Entrée", { exact: true }).selectOption(`item:${id}`);
    await page.getByLabel("Langue du synonyme").selectOption("fr");
    await page.getByRole("button", { name: "Ajouter le synonyme" }).click();
    await expect(page).toHaveURL(new RegExp(`/fr/admin/entries/item/${id}\\?saved=1$`));
    await expect(page.locator("#synonyms-fr")).toHaveValue(asSynonym);
    expect(await search(page, asSynonym)).toContain(key);

    // 3. Ignorer.
    await page.goto("/fr/admin/misses");
    await page.getByRole("button", { name: `Ignorer « ${ignored} »` }).click();
    await expect(page.getByRole("status")).toHaveText("Recherche traitée.");
    await expect(page.locator(`tr[data-miss^="${missPrefix}"]`)).toHaveCount(0);
    const open = await sql().query("select count(*)::int as n from search_misses where query like $1 and resolved_at is null", [
      `${missPrefix}%`,
    ]);
    expect(open[0]?.n).toBe(0);
  });

  test("en arabe (RTL) : administration accessible", async ({ page }) => {
    await login(page, "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("كتالوج الأعطال");
    let results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
    await page.goto("/ar/admin/entries/new?type=symptom");
    await expect(page.locator("#label-ar")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("#label-fr")).toHaveAttribute("dir", "ltr");
    results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("déconnexion : session supprimée", async ({ page }) => {
    await login(page);
    const token = (await page.context().cookies()).find((c) => c.name === "admin_session")?.value ?? "";
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page).toHaveURL(/\/fr\/admin\/login$/);
    await page.goto("/fr/admin");
    await expect(page).toHaveURL(/\/fr\/admin\/login$/);
    // Le jeton n'est plus valable, même renvoyé à la main.
    await page.context().addCookies([{ name: "admin_session", value: token, url: page.url(), secure: true, sameSite: "Strict" }]);
    await page.goto("/fr/admin");
    await expect(page).toHaveURL(/\/fr\/admin\/login$/);
  });
});
