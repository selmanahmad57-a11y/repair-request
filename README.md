# repair-request

Plateforme multilingue de demande de réparation automobile.
Cahier des charges : [CAHIER_DES_CHARGES.md](CAHIER_DES_CHARGES.md) · Règles du dépôt : [CLAUDE.md](CLAUDE.md) · Planning : [ROADMAP.md](ROADMAP.md)

## Démarrer en local

Prérequis : Node 24 (`.nvmrc`), pnpm 10, un projet Neon en région UE.

```sh
pnpm install
cp .env.example .env.local   # renseigner les URL Neon (pooler + directe)
pnpm db:migrate              # applique /drizzle (extensions pg_trgm, unaccent, tables de configuration)
pnpm db:seed                 # langues, pays, paramètres (scripts/seed/data/*.json)
pnpm dev                     # http://localhost:3000
```

## Contrôles (identiques à la CI)

```sh
pnpm check       # lint, typecheck, test, i18n:check, hardcode:check, db:check, build
pnpm test:e2e    # parcours Playwright (nécessite une base Neon migrée et seedée)
```

| Commande | Rôle |
|---|---|
| `pnpm lint` | ESLint ; interdit les textes en dur dans le JSX (`react/jsx-no-literals` + attributs `aria-label`, `alt`, `title`…) |
| `pnpm i18n:check` | Mêmes clés, non vides, mêmes arguments ICU dans toutes les langues ; langues du seed = fichiers `/messages` |
| `pnpm hardcode:check` | Nombres autres que 0/1, URL, codes de monnaie, valeurs avec unité (`48h`, `20 %`…) dans `app`, `components`, `lib`, `i18n` |
| `pnpm db:check` | Migrations cohérentes et aucun changement de schéma sans migration |

Exception justifiée à `hardcode:check` : commentaire `// hardcode-ok: raison` sur la ligne concernée.

## Configuration

- **Paramètres métier** (délais, plafonds, nombre de garages, durées de conservation, codes d'activité…) : table `settings`, lus via `getConfig().getSetting(clé, pays?)`. Une valeur par pays surcharge la valeur globale.
  Ajouter un paramètre : déclarer sa clé et son schéma dans [lib/config/settings.ts](lib/config/settings.ts), puis sa valeur dans [scripts/seed/data/settings.json](scripts/seed/data/settings.json).
- **Pays** (monnaie, TVA, format de plaque, fuseau) : table `countries`.
- **Langues** (activation, sens d'écriture) : table `languages`.

## Ajouter une langue (sans modifier le code)

1. Créer `messages/<code>.json` avec toutes les clés.
2. Ajouter la langue dans `scripts/seed/data/languages.json` (`direction` : `ltr` ou `rtl`).
3. `pnpm i18n:generate` (régénère `i18n/locales.generated.ts`), puis `pnpm db:seed`.

## CI (GitHub Actions)

À configurer dans *Settings › Secrets and variables › Actions* :

| Nom | Type | Valeur |
|---|---|---|
| `NEXT_PUBLIC_DEFAULT_LOCALE` | Variable | `fr` |
| `NEON_PROJECT_ID` | Variable | identifiant du projet Neon |
| `NEON_CI_PARENT_BRANCH` | Variable | branche Neon parente des branches de CI (`preproduction`, jamais `production`) |
| `NEON_API_KEY` | Secret | clé API Neon |

Les e2e (sur `main`) créent une branche Neon éphémère, supprimée automatiquement après 1 h.
