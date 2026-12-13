# Règles du dépôt

Plateforme multilingue de demande de réparation automobile. Le cahier des charges fait foi : `CAHIER_DES_CHARGES.md`. Planning : `ROADMAP.md`.

## Stack
- Next.js (App Router), TypeScript en mode `strict`
- Neon (PostgreSQL serverless, région UE) via Drizzle ORM et le driver serverless Neon
- Migrations : drizzle-kit, dans `/drizzle`
- Traductions : next-intl, fichiers dans `/messages/<langue>.json`
- Validation : Zod (entrées utilisateur, réponses IA, variables d'environnement)
- Tests : Vitest (unitaires), Playwright (parcours)
- Gestionnaire de paquets : pnpm

## Structure
```
/app                 Pages et routes (par locale : /app/[locale]/...)
/components          Composants d'interface
/lib/db              Schéma Drizzle et accès base
/lib/config          Lecture de la configuration (pays, paramètres) — source unique
/lib/search          Recherche catalogue (pg_trgm, unaccent, synonymes)
/lib/ai              Interface IA + adaptateurs fournisseurs
/lib/notify          Interface e-mail/SMS + adaptateurs
/lib/storage         Interface stockage objet + adaptateur
/messages            Traductions de l'interface
/prompts             Prompts IA versionnés
/drizzle             Migrations
/scripts             Scripts (seed, contrôles CI)
/tests               Tests unitaires et e2e
```

## Règles absolues

### 1. Aucune valeur en dur
- **Textes d'interface** : uniquement via des clés de traduction (`t('...')`). Aucune chaîne visible par l'utilisateur dans le JSX.
- **Taux, délais, plafonds, nombre de garages, durées de conservation, formats de plaque, monnaies, TVA** : uniquement via `/lib/config` (table `settings` / `countries`).
- **Catalogues** (véhicules, pannes, synonymes) : uniquement en base.
- **Prompts IA** : uniquement dans `/prompts`, chargés par nom et version.
- **URL, clés, identifiants** : uniquement en variables d'environnement, validées par Zod au démarrage.
- Exception : constantes techniques sans signification métier (ex. `0`, `1`, codes HTTP).

### 2. Multilingue
- Toute nouvelle clé de traduction est ajoutée dans **toutes** les langues actives (le contrôle CI échoue sinon).
- Les composants supportent le sens d'écriture RTL (utiliser les propriétés CSS logiques : `margin-inline-start`, etc.).
- Dates, nombres et montants formatés avec `Intl` selon la locale et la monnaie du pays.

### 3. Base de données (Neon)
- Toute modification du schéma passe par une migration drizzle-kit commitée. Jamais de modification manuelle en production.
- Une branche Neon par environnement ; la CI utilise une branche dédiée ou éphémère.
- Connexions serverless via le pooler Neon.
- Les extensions `pg_trgm` et `unaccent` sont activées par migration.
- La plaque d'immatriculation est chiffrée en base.

### 4. Données personnelles
- Ne jamais envoyer nom, téléphone, e-mail ou plaque à un fournisseur IA.
- Ne jamais stocker de données Google Maps / Places.
- Ne jamais logger de données personnelles en clair.
- Les durées de conservation viennent de la configuration et sont appliquées par une tâche planifiée.

### 5. IA
- Tout appel passe par `/lib/ai` (jamais d'appel direct à un fournisseur ailleurs).
- Toute sortie IA est validée par un schéma Zod ; en cas d'échec, mode dégradé.
- Chaque analyse enregistre fournisseur, modèle, version du prompt, coût, durée.
- Toute modification de prompt incrémente sa version et passe le jeu de test qualité.
- Les résultats IA sont présentés comme « estimation indicative », jamais comme un diagnostic.

### 6. Secrets
- Jamais de fichier `.env` commité. Fournir `.env.example` à jour, sans valeurs réelles.

### 7. Processus
- Ne jamais arrêter un processus qu'on n'a pas lancé soi-même. Arrêter uniquement ses propres processus, par leur numéro (PID).

## Contrôles CI obligatoires avant tout push / merge
1. `pnpm lint` — ESLint, avec règle interdisant les chaînes en dur dans le JSX
2. `pnpm typecheck` — `tsc --noEmit`
3. `pnpm test` — Vitest
4. `pnpm i18n:check` — toutes les clés présentes dans toutes les langues actives
5. `pnpm hardcode:check` — détection de valeurs métier en dur (taux, montants, délais, URL)
6. `pnpm db:check` — schéma et migrations cohérents (drizzle-kit)
7. `pnpm build`
8. `pnpm test:e2e` — parcours principaux (sur chaque pull request vers main et sur main)

Un push qui ne passe pas la CI n'est pas fusionné.

## Conventions
- Branches : `feat/...`, `fix/...`, `chore/...`
- Commits : Conventional Commits (`feat: ...`, `fix: ...`)
- Une fonctionnalité = une branche = une pull request, avec référence à la section du cahier des charges (ex. `F2`).
- Code et noms techniques en anglais ; commentaires et documentation en français acceptés.

## Définition de « terminé »
- Fonctionne dans toutes les langues actives, y compris en RTL
- Aucune valeur en dur
- Tests unitaires pour la logique métier, test e2e pour tout nouveau parcours
- Accessible au clavier, contrastes conformes
- CI verte
- Cahier des charges mis à jour si le comportement a changé
