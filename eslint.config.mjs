import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

// Attributs JSX lus par l'utilisateur ou par un lecteur d'écran :
// leur valeur doit venir d'une traduction, jamais d'une chaîne en dur.
const USER_FACING_ATTRIBUTES = "^(alt|title|placeholder|label|aria-label|aria-description|aria-placeholder|aria-roledescription|aria-valuetext)$";

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    files: ["app/**/*.tsx", "components/**/*.tsx"],
    rules: {
      // Règle n° 1 du dépôt : aucune chaîne visible dans le JSX.
      "react/jsx-no-literals": ["error", { noStrings: true, ignoreProps: true, allowedStrings: [] }],
      "no-restricted-syntax": [
        "error",
        {
          selector: `JSXAttribute[name.name=/${USER_FACING_ATTRIBUTES}/] > Literal`,
          message: "Texte visible en dur : utiliser une clé de traduction (t('...')).",
        },
        {
          selector: `JSXAttribute[name.name=/${USER_FACING_ATTRIBUTES}/] > JSXExpressionContainer > Literal`,
          message: "Texte visible en dur : utiliser une clé de traduction (t('...')).",
        },
      ],
    },
  },
  {
    // Tests e2e : `test` vient de tests/e2e/test.ts, qui fait échouer le test sur toute erreur de console ou violation
    // de CSP. Importé directement de Playwright, il passerait outre ce garde-fou.
    files: ["tests/e2e/**/*.ts"],
    ignores: ["tests/e2e/test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@playwright/test",
              importNames: ["test"],
              message: "Importer `test` depuis ./test (garde-fou console et CSP).",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([".next/**", ".next-e2e-dev/**", "node_modules/**", "drizzle/**", "playwright-report/**", "test-results/**", "next-env.d.ts"]),
]);
