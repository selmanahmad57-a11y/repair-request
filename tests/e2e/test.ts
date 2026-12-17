import { test as base, expect, type Browser, type BrowserContext } from "@playwright/test";

export { expect };
export type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * `test` de Playwright, avec un garde-fou automatique : le test échoue si une page affiche une erreur dans la console
 * du navigateur (dont les violations de Content-Security-Policy, que le navigateur y signale) ou lève une exception non
 * rattrapée. Tous les onglets sont surveillés, y compris ceux des contextes ouverts par `browser.newContext()`
 * (client et garage dans deux navigateurs).
 *
 * Page visitée exprès en erreur (ex. 404 d'un jeton inconnu) : Chrome signale l'échec du document principal dans la
 * console ; ce message-là est ignoré (le test vérifie la page elle-même). Une ressource de la page en échec (script,
 * style, image, icône) reste une erreur. Toute autre erreur attendue se déclare avec `consoleErrors.allow(/motif/)`.
 */
export interface ConsoleErrors {
  /** Erreur attendue dans ce test : les messages qui correspondent au motif sont ignorés. */
  allow(pattern: RegExp): void;
}

export const test = base.extend<{ consoleErrors: ConsoleErrors }>({
  consoleErrors: [
    async ({ context, browser }, provide) => {
      const errors: { text: string; source: string }[] = [];
      const allowed: RegExp[] = [];
      // Documents principaux reçus en erreur (navigation vers une page 404, 410…).
      const failedDocuments = new Set<string>();
      const watch = (watched: BrowserContext) => {
        watched.on("response", (response) => {
          const request = response.request();
          if (response.status() >= 400 && request.isNavigationRequest() && request.frame() === request.frame().page().mainFrame()) {
            failedDocuments.add(response.url());
          }
        });
        watched.on("console", (message) => {
          if (message.type() !== "error") return;
          const where = message.page()?.url() ?? message.location().url;
          errors.push({ text: `${message.text()} (${where})`, source: message.location().url });
        });
        watched.on("weberror", (error) => errors.push({ text: `Exception : ${error.error().message} (${error.page()?.url() ?? ""})`, source: "" }));
      };
      watch(context);

      // Contextes ouverts par le test lui-même (browser.newContext, browser.newPage) : surveillés aussi.
      const newContext = browser.newContext.bind(browser);
      const patched: Browser["newContext"] = async (options) => {
        const opened = await newContext(options);
        watch(opened);
        return opened;
      };
      browser.newContext = patched;
      try {
        await provide({ allow: (pattern) => allowed.push(pattern) });
      } finally {
        browser.newContext = newContext;
      }

      const unexpected = errors
        .filter(({ text, source }) => !(text.startsWith("Failed to load resource") && failedDocuments.has(source)))
        .map(({ text }) => text)
        .filter((text) => !allowed.some((pattern) => pattern.test(text)));
      expect(unexpected, "erreurs dans la console du navigateur (ou violations de CSP)").toEqual([]);
    },
    { auto: true },
  ],
});
