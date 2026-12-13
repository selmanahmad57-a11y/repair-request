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
  globalIgnores([".next/**", "node_modules/**", "drizzle/**", "playwright-report/**", "test-results/**", "next-env.d.ts"]),
]);
