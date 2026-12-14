import { randomBytes, randomInt } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { sql } from "./support";

/**
 * Outils des tests garage (F8). Registre et géocodage : serveur factice tests/e2e/mocks/external-services.mjs (scénario
 * choisi par le 4e chiffre du SIRET) ; e-mails : dossier NOTIFY_OUTBOX_DIR (adaptateur console).
 */
export type Scenario = "active" | "closed" | "otherActivity" | "unknown" | "rateLimited";
const SCENARIO_DIGIT: Record<Scenario, string> = { active: "1", closed: "2", otherActivity: "3", unknown: "4", rateLimited: "5" };

/** Garages d'un fichier de tests : adresses e-mail sur un domaine propre, SIRET retenus, nettoyage. */
export function garageRun() {
  const run = Array.from(randomBytes(8), (b) => String.fromCharCode(97 + (b % 26))).join("");
  const domain = `garage-${run}.example.test`;
  const sirets: string[] = [];
  let count = 0;
  return {
    newEmail: () => `garage-${count++}-${randomInt(1e6)}@${domain}`,
    /** SIRET valide (clé de Luhn) au préfixe « 999 » + chiffre du scénario, jamais réutilisé. */
    newSiret(scenario: Scenario): string {
      const body = `999${SCENARIO_DIGIT[scenario]}${Array.from({ length: 9 }, () => randomInt(10)).join("")}`;
      const siret = Array.from({ length: 10 }, (_, d) => `${body}${d}`).find((candidate) => {
        const sum = [...candidate]
          .reverse()
          .map(Number)
          .map((digit, index) => (index % 2 === 0 ? digit : digit * 2 > 9 ? digit * 2 - 9 : digit * 2))
          .reduce((total, digit) => total + digit, 0);
        return sum % 10 === 0;
      })!;
      sirets.push(siret);
      return siret;
    },
    async cleanup() {
      const db = sql();
      await db.query("delete from requests where preferred_garage_id in (select id from garages where email like $1)", [`%@${domain}`]);
      await db.query("delete from garages where email like $1", [`%@${domain}`]);
      await db.query("delete from company_lookups where registry_id = any($1::text[])", [sirets]);
    },
  };
}

function outboxDir(): string {
  const dir = process.env.NOTIFY_OUTBOX_DIR;
  if (!dir) throw new Error("NOTIFY_OUTBOX_DIR manquante pour les tests e2e");
  return dir;
}

/** Messages reçus par une adresse (dossier de l'adaptateur console), du plus ancien au plus récent. */
export async function inbox(email: string): Promise<{ subject: string; text: string; language: string }[]> {
  const files = (await readdir(outboxDir()).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).sort();
  const messages = await Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(outboxDir(), f), "utf8"))));
  return messages.filter((m) => m.to === email);
}

/** Chemin du dernier lien de connexion reçu (sans l'origine : APP_BASE_URL peut différer du serveur de test). */
export async function lastLoginPath(email: string, expectedCount = 1): Promise<string> {
  await expect.poll(async () => (await inbox(email)).length).toBeGreaterThanOrEqual(expectedCount);
  const messages = await inbox(email);
  const url = /https?:\/\/\S+\/garage\/auth\?token=[A-Za-z0-9_-]+/.exec(messages.at(-1)!.text)?.[0];
  expect(url).toBeTruthy();
  const parsed = new URL(url!);
  return `${parsed.pathname}${parsed.search}`;
}

export async function startSignup(page: Page, siret: string, locale = "fr") {
  await page.goto(`/${locale}/garage/signup`);
  await page.locator("#siret").fill(siret.replace(/(\d{3})(\d{3})(\d{3})(\d{5})/, "$1 $2 $3 $4"));
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/garage/signup/details\\?siret=${siret}$`));
}

export async function submitAccount(page: Page, email: string) {
  await page.locator("#email").fill(email);
  await page.locator("#terms").check();
  await page.locator("form button[type=submit]").click();
}

export async function signIn(page: Page, loginPath: string, locale = "fr") {
  await page.goto(loginPath);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/garage$`));
}

/** Inscription complète (SIRET du registre factice) puis connexion ; renvoie le SIRET. */
export async function signUpAndSignIn(page: Page, run: ReturnType<typeof garageRun>, scenario: Scenario = "active") {
  const siret = run.newSiret(scenario);
  const email = run.newEmail();
  await startSignup(page, siret);
  await submitAccount(page, email);
  await expect(page).toHaveURL(/\/fr\/garage\/signup\/sent/);
  await signIn(page, await lastLoginPath(email));
  return { siret, email };
}

export const fillHours = async (page: Page, day: number, slot: number, open: string, close: string) => {
  await page.locator(`#hours-${day}-${slot}-open`).fill(open);
  await page.locator(`#hours-${day}-${slot}-close`).fill(close);
};

/**
 * Profil type (complet) : généraliste, diesel et électrique, voitures, lundi avec pause de midi, samedi matin,
 * deux prestations du premier système, anglais et arabe, 25 km.
 */
export async function fillProfile(page: Page): Promise<string[]> {
  await page.goto("/fr/garage/profile");
  await page.locator("#kind-general").check();
  for (const energy of ["diesel", "electric"]) await page.locator(`#energies-${energy}`).check();
  await page.locator("#vehicleTypes-car").check();
  await fillHours(page, 1, 0, "08:00", "12:00");
  await fillHours(page, 1, 1, "14:00", "18:30");
  await fillHours(page, 6, 0, "09:00", "12:00");
  const system = page.locator("details.checklist").first();
  await system.locator("summary").click();
  const boxes = system.locator("input[type=checkbox]");
  const labels: string[] = [];
  for (const index of [0, 1]) {
    await boxes.nth(index).check();
    labels.push((await system.locator("label").nth(index).innerText()).trim());
  }
  await page.locator("#language-en").check();
  await page.locator("#language-ar").check();
  await page.locator("#radiusKm").fill("25");
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/fr\/garage\/profile\?saved=1$/);
  await expect(page.getByTestId("profile-saved")).toBeVisible();
  return labels;
}
