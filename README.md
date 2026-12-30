# repair-request

Plateforme multilingue de demande de réparation automobile.
Cahier des charges : [CAHIER_DES_CHARGES.md](CAHIER_DES_CHARGES.md) · Règles du dépôt : [CLAUDE.md](CLAUDE.md) · Planning : [ROADMAP.md](ROADMAP.md)

## Démarrer en local

Prérequis : Node 24 (`.nvmrc`), pnpm 10, un projet Neon en région UE.

```sh
pnpm install
cp .env.example .env.local   # renseigner les URL Neon (pooler + directe) et les secrets (openssl rand -base64 32)
pnpm db:migrate              # applique /drizzle (extensions pg_trgm, unaccent, tables de configuration)
pnpm db:seed                 # langues, pays, paramètres, mots d'énergie (scripts/seed/data/*.json)
pnpm vehicles:import         # référentiel véhicules + index de recherche (scripts/vehicles/snapshot.json)
pnpm catalog:import          # catalogue de pannes (scripts/catalog/catalog.json)
pnpm dev                     # http://localhost:3000
```

## Contrôles (identiques à la CI)

```sh
pnpm check       # lint, typecheck, test, i18n:check, hardcode:check, db:check, build
pnpm test:e2e      # parcours Playwright (nécessite une base Neon migrée et seedée)
pnpm test:e2e:dev  # parcours complet de la demande sur le serveur de développement (pnpm dev)
```

Navigateur des tests e2e : par défaut, celui de Playwright (`pnpm exec playwright install chromium`). Si Playwright n'en fournit
pas pour le système (macOS 12, par exemple), ajouter `PLAYWRIGHT_CHANNEL=chrome` dans `.env.local` pour utiliser Google Chrome
installé sur le poste. La CI ne définit pas cette variable.

Tests e2e en local, comme en CI et **quelle que soit la configuration de `.env.local`** :
- données de départ préparées en base par des fixtures ([tests/e2e/fixtures.ts](tests/e2e/fixtures.ts) : garage au profil complet ou vide, à vérifier, sessions garage et administrateur, demande envoyée, devis, limite par IP) ; l'inscription, le profil, la demande et le devis à l'écran ne sont parcourus que par les tests qui les vérifient. Délais par défaut de Playwright, sans `test.slow()` : un test trop long est découpé ;
- registre des entreprises et géocodage factices (`tests/e2e/mocks`), e-mails, SMS et WhatsApp écrits par l'adaptateur console, IA factice, stockage en mémoire. Ces valeurs sont imposées par [playwright.config.ts](playwright.config.ts) au serveur lancé et aux tests. Seules la base (`DATABASE_URL`, branche Neon dev) et les clés de `.env.local` sont utilisées ;
- Playwright compile l'application, puis la lance sur un port dédié (`E2E_PORT`, 3100 par défaut). Il ne réutilise jamais le serveur de développement du port 3000 ;
- avec `PLAYWRIGHT_BASE_URL`, Playwright teste un serveur déjà lancé. Il faut alors l'avoir démarré soi-même avec ces mêmes variables ;
- **erreurs de console** : chaque test importe `test` depuis [tests/e2e/test.ts](tests/e2e/test.ts) (règle ESLint). Il échoue dès qu'une page affiche une erreur dans la console du navigateur (violations de CSP comprises) ou lève une exception, dans tous les onglets du test. Une erreur voulue par un test se déclare avec `consoleErrors.allow(/motif/)` ;
- **serveur de développement** : `pnpm test:e2e:dev` parcourt la demande de bout en bout ([tests/e2e/full-journey.spec.ts](tests/e2e/full-journey.spec.ts)) sur `pnpm dev` (port 3200, dossier `.next-e2e-dev`), à côté du serveur de développement du poste. La CI le lance avant la suite complète.

| Commande | Rôle |
|---|---|
| `pnpm lint` | ESLint ; interdit les textes en dur dans le JSX (`react/jsx-no-literals` + attributs `aria-label`, `alt`, `title`…) |
| `pnpm i18n:check` | Mêmes clés, non vides, mêmes arguments ICU dans toutes les langues ; langues du seed = fichiers `/messages` |
| `pnpm hardcode:check` | Nombres autres que 0/1, URL, codes de monnaie, valeurs avec unité (`48h`, `20 %`…) dans `app`, `components`, `lib`, `i18n` |
| `pnpm db:check` | Migrations cohérentes et aucun changement de schéma sans migration |

Exception justifiée à `hardcode:check` : commentaire `// hardcode-ok: raison` sur la ligne concernée.

## Relecture des traductions (S19)

Pour les relecteurs natifs (portugais, arabe…) : un fichier CSV par langue, interface et catalogue (libellés et synonymes), à ouvrir dans un tableur.

1. `pnpm i18n:review export` → `translation-review/relecture-pt.csv` et `relecture-ar.csv` (dossier ignoré par Git). Autres langues : `pnpm i18n:review export <dossier> en pt ar`.
2. Le relecteur remplit seulement les colonnes « correction proposée » et « commentaire » (synonymes séparés par « ; »).
3. `pnpm i18n:review import <fichier.csv> <langue>` : contrôle chaque correction (clé connue, mêmes variables `{…}` que le français, accolades équilibrées) ; à la moindre erreur, rien n'est écrit. Sinon, `messages/<langue>.json` et `catalog.json` (version incrémentée) sont mis à jour.
4. Relire le diff, `pnpm check`, puis `pnpm catalog:import` pour charger le catalogue en base.

## Référentiel véhicules (F1)

Sources : **Wikidata** (CC0) pour marques, modèles et générations ; **ADEME Car Labelling** (Licence Ouverte v2.0) pour les versions des modèles récents. Les données sont en base, jamais dans le code.

```sh
pnpm vehicles:fetch    # interroge Wikidata et l'ADEME → scripts/vehicles/snapshot.json (à commiter)
pnpm vehicles:import   # charge l'instantané en base (idempotent ; les lignes disparues sont désactivées)
```

| Fichier | Rôle |
|---|---|
| `scripts/vehicles/brands.json` | Les 40 marques importées, leurs identifiants Wikidata et noms ADEME |
| `scripts/vehicles/curation.json` | Règles de nettoyage (motifs exclus, exclusions par marque) |
| `scripts/vehicles/config.json` | Année minimale, adresses des sources, correspondance des énergies ADEME |
| `scripts/vehicles/snapshot.json` | Instantané versionné : la CI et les tests l'importent sans appeler Wikidata |

### Recherche (« clio 4 diesel »)

- Index `vehicle_search_entries` : une entrée par modèle et par génération, texte normalisé (minuscules, sans accents, chiffres romains convertis : « Renault Clio IV » → « renault clio 4 »). Reconstruit par `vehicles:import`, en une transaction.
- Requête : même normalisation ([lib/vehicles/search-text.ts](lib/vehicles/search-text.ts)) ; les mots d'énergie (« diesel », « dCi », « gazole », « ديزل »…) sont retirés et donnent l'énergie, la cylindrée et la puissance (« 1.5 », « 90ch ») sont ignorées. Le reste est comparé par similarité de trigrammes (`pg_trgm`, fautes de frappe tolérées) ; les résultats contenant les nombres demandés (« 4 », « 208 ») passent en tête.
- Mots d'énergie : [scripts/seed/data/vehicle-energy-terms.json](scripts/seed/data/vehicle-energy-terms.json) (chargés par `db:seed`). Réglages : `search.min_query_length`, `search.max_suggestions`, `search.vehicle_min_similarity`, `search.typo_min_word_length`.

### Page du véhicule

- [Page](app/[locale]/vehicle/page.tsx) : recherche, puis sélection pas à pas ([VehicleFields](components/VehicleFields.tsx)) dont chaque choix s'applique aussitôt (navigation sans rechargement, focus conservé). Marque et modèle : champs à suggestions [Combobox](components/Combobox.tsx) (comparaison sans accents ni casse : [lib/vehicles/choice.ts](lib/vehicles/choice.ts)). Un seul formulaire et un seul bouton ([RequestForm](components/RequestForm.tsx)) ; les champs placés dans « Changer de véhicule » lui sont rattachés par l'attribut `form`. Sans JavaScript, l'[action](app/[locale]/vehicle/actions.ts) retrouve marque et modèle tapés et renvoie à la page tant que le véhicule n'est pas complet.
- Catégories de véhicule : paramètre `vehicle.types` (clés libres, sans chevauchement : genre de la carte grise) ; libellé `GarageOptions.vehicleTypes.<clé>` et définition `Vehicle.vehicleTypeHints.<clé>` dans chaque langue (test [vehicle-choice.test.ts](tests/unit/vehicle-choice.test.ts)).
- Sources des données et licences : page [/sources](app/[locale]/sources/page.tsx), liée depuis le pied de page.

### Plaque d'immatriculation

Facultative ; validée selon `countries.plate_pattern` du pays de la plateforme (`platform.default_country`), exemple affiché : `countries.plate_example` (fiche du pays, vérifié contre le format par le seed et les tests). Chiffrée en AES-256-GCM avant l'écriture en base (`requests.plate_encrypted`), au format `v1:<id de clé>:<iv>:<tag>:<chiffré>`. Jamais réaffichée à l'automobiliste après saisie, jamais loggée. **Une clé différente par environnement.**

Changer de clé (rotation), sans perdre les anciennes plaques :
1. ajouter l'ancienne clé à `PLATE_ENCRYPTION_PREVIOUS_KEYS` (`id:clé_base64`, séparées par des virgules) ;
2. mettre la nouvelle clé dans `PLATE_ENCRYPTION_KEY` avec un **nouvel** `PLATE_ENCRYPTION_KEY_ID` ;
3. redéployer : les nouvelles plaques utilisent la nouvelle clé, les anciennes restent lisibles grâce à l'id inscrit dans chaque valeur (`rewrapPlate` permet de les rechiffrer). Ne retirer une ancienne clé qu'une fois plus aucune plaque chiffrée avec elle.

### Demande et lien de suivi

- Lien `/<langue>/request/<jeton>` : jeton aléatoire de 256 bits (refusé sous 128 bits) ; en base, seule son empreinte SHA-256. Page servie avec `noindex`, `Referrer-Policy: no-referrer` et `Cache-Control: private, no-store`.
- Limite de création par adresse IP : `request.create_limit_per_ip` demandes par `request.create_limit_window_minutes`. L'IP n'est stockée qu'en empreinte HMAC (`RATE_LIMIT_IP_SECRET`), purgée à la fin de la fenêtre. L'IP est lue dans l'en-tête nommé par `CLIENT_IP_HEADER` (ex. `x-forwarded-for` sur Vercel), qui doit être écrasé par l'hébergeur : hébergeur à choisir, voir le cahier des charges §12.

Pour masquer un modèle ancien ou erroné : l'ajouter à `excludeByBrand` dans `curation.json`, puis `vehicles:fetch` et `vehicles:import`.

## Catalogue de pannes (F2)

Fichier versionné [scripts/catalog/catalog.json](scripts/catalog/catalog.json), chargé par `pnpm catalog:import` (idempotent : mise à jour par clé, désactivation de ce qui disparaît ; traductions, synonymes, liens et règles remplacés en une transaction).

- `systems`, `items` (pièces / prestations), `symptoms` (avec `items` : pièces probables, de la plus à la moins probable) ;
- `labels` : un libellé par langue du seed, **toutes obligatoires** ; `synonyms` : par langue (utilisés par la recherche, S6) ;
- `energies` : énergies auxquelles l'entrée s'applique, en liste ou par groupe nommé de `energyGroups` (`ice` = thermiques…) ; absent = toutes.

La validation (clés uniques, références, langues, énergies) est testée par `pnpm test` ; ajouter une langue impose donc ses libellés dans ce fichier.

### Recherche dans le catalogue (S6)

- `catalog:import` reconstruit aussi l'index `catalog_search_entries` (libellés + synonymes, normalisés par [lib/text/normalize.ts](lib/text/normalize.ts)).
- [lib/catalog/search.ts](lib/catalog/search.ts) : similarité `pg_trgm` dans les deux sens, filtrage par énergie, seuil relatif au meilleur score. Réglages : `search.catalog_min_similarity`, `search.catalog_relative_cutoff`, `search.catalog_reverse_weight`, `search.catalog_reverse_min_length`, `search.catalog_max_results`, `search.min_query_length`, `search.max_query_length`.
- `GET /api/catalog/search?q=…&locale=…&energy=…` : suggestions pendant la frappe. Une recherche validée sans résultat est enregistrée dans `search_misses` (limite par IP : `search.miss_limit_per_ip`, `search.miss_limit_window_minutes`), après masquage de ce qui ressemble à un e-mail, un téléphone (8 chiffres ou plus) ou une plaque au format du pays par défaut ([lib/text/redact.ts](lib/text/redact.ts)) : `[email]`, `[phone]`, `[plate]`.
- Pour améliorer un résultat : ajouter un synonyme dans `catalog.json`, puis `pnpm catalog:import`, ou passer par l'administration ; les cas de référence sont dans [tests/e2e/catalog-search.spec.ts](tests/e2e/catalog-search.spec.ts).

## Administration (F9)

- Créer un compte (aucune inscription en ligne) : `pnpm admin:create admin@exemple.fr`. Le mot de passe est demandé sans être affiché ; relancer la commande le réinitialise.
- **Double authentification obligatoire (TOTP, §9)** : après le mot de passe, la session reste « en attente » (`admin.totp_challenge_minutes`) et ne donne accès qu'à `/<langue>/admin/login/totp`. Au premier passage, l'administrateur scanne un QR code (ou recopie la clé) dans une application d'authentification, puis saisit un premier code ; ensuite, le code seul. Code à usage unique (anti-rejeu), tolérance d'horloge `admin.totp_window_steps`, essais limités par compte (`admin.totp_attempts_limit` par `admin.login_limit_window_minutes`). Secret chiffré avec le trousseau de la plaque ([lib/admin/totp.ts](lib/admin/totp.ts), [lib/admin/second-factor.ts](lib/admin/second-factor.ts)).
- Téléphone perdu : `pnpm admin:totp-reset admin@exemple.fr` efface le secret et ferme les sessions ; nouvel enrôlement à la connexion suivante. Vérifier l'identité de la personne par un autre moyen avant de l'utiliser.
- Pages : `/<langue>/admin` (catalogue), `/<langue>/admin/misses` (recherches sans résultat), `/<langue>/admin/garages` (garages à vérifier), `/<langue>/admin/indicators` (indicateurs du §10). Réglages : `admin.session_hours`, `admin.login_limit_per_ip`, `admin.login_limit_window_minutes`, `admin.password_min_length`, `admin.max_probable_items`, `admin.label_max_length`, `admin.misses_max_rows`.
- **Fichier ou base ?** Une entrée créée ou modifiée dans l'administration est marquée `admin_edited_at` : `pnpm catalog:import` la laisse telle quelle (et l'indique), même si sa clé figure dans `catalog.json`. Les autres entrées restent gérées par le fichier.
- **Sauvegarde dans Git : `pnpm catalog:export`.** Réécrit dans `catalog.json` les entrées gérées dans l'administration (base désignée par `DATABASE_URL`) :
  - entrée modifiée : remplacée à sa place ; nouvelle : ajoutée à la fin de sa liste ; désactivée : retirée du fichier (et des pièces probables des symptômes qui la citaient) ;
  - les entrées gérées par le fichier ne changent pas ; le numéro de `version` augmente s'il y a un changement ;
  - le fichier est validé comme à l'import avant d'être écrit, puis il reste à relire le diff et à le commiter ;
  - les entrées exportées restent gérées par l'administration (l'import ne les modifie toujours pas), sauf avec **`pnpm catalog:export --release`** : `admin_edited_at` est alors effacé pour les entrées exportées (sauf celle modifiée pendant l'export), et le fichier les gère de nouveau ; commiter `catalog.json` avant le prochain import ;
  - à faire après une série de modifications dans l'administration, au moins avant chaque fusion sur `main`.
- **Justificatifs** :
  - Le type est lu dans le contenu, jamais dans le nom ni dans le type annoncé :
    - PDF : signature `%PDF-` au début et marqueur `%%EOF` à la fin ;
    - JPEG et PNG : signature, puis l'image est décodée et réencodée.
  - Ils sont stockés par l'adaptateur `STORAGE_ADAPTER` : `memory` par défaut (développement et tests, perdu au redémarrage), `neon` en production (stockage objet de Neon), avec des clés `garages/<id>/proof/<uuid>`.
  - Ils sont supprimés (fichier puis ligne) `retention.garage_proof_days_after_review` jours (90 par défaut) après la décision, par la tâche `/api/jobs/purge`. La décision reste enregistrée : statut, date, auteur et motif d'un refus.
  - Pour supprimer un garage : `pnpm garage:delete <id>` (confirmation demandée). Ses fichiers sont supprimés d'abord. Un garage supprimé directement en base laisse ses justificatifs sans garage ; la purge suivante supprime alors leurs fichiers.
- **Garages à vérifier (S17)** : file des garages `pending_review` (contrôles automatiques de F8 non concluants). L'administrateur peut demander un justificatif (Kbis ou avis de situation INSEE), que le garage envoie depuis son tableau de bord (PDF, JPEG ou PNG, type lu dans le contenu, photos réencodées sans métadonnées, taille maximale `garage.proof_max_bytes`) et que seul un administrateur connecté peut ouvrir ; puis il valide ou refuse avec un motif. Le garage est prévenu par e-mail dans sa langue à chaque étape. Code : [lib/admin/garage-review.ts](lib/admin/garage-review.ts), [lib/garages/proof.ts](lib/garages/proof.ts).
- **Indicateurs (S17)** : calculés à la demande sur une période glissante (`kpi.periods_days`), sans donnée personnelle ; seuils d'arrêt et de feu vert en paramètres `kpi.*` ; coût d'un SMS : `notify.sms_unit_cost` (par pays). Code : [lib/admin/kpi.ts](lib/admin/kpi.ts) (calculs purs testés), [lib/admin/indicators.ts](lib/admin/indicators.ts).
- Code : [lib/admin](lib/admin) (mots de passe, sessions), [lib/catalog/admin-repository.ts](lib/catalog/admin-repository.ts), [app/[locale]/admin](app/[locale]/admin).

## Espace garage (F8)

- Inscription : `/<langue>/garage/signup` (SIRET → informations du registre → compte) ; connexion par lien e-mail : `/<langue>/garage/login` ; espace : `/<langue>/garage` ; profil : `/<langue>/garage/profile`.
- Page publique : `/<langue>/garages/<adresse>` (garages validés seulement). Lien à partager sans langue (`/garages/<adresse>`) et QR code dans l'espace garage.
- Capacités (F4, F8) : type généraliste ou spécialiste, domaines, énergies et types de véhicules acceptés, marques de spécialité, certifications déclarées. Listes de clés dans [lib/garages/capabilities.ts](lib/garages/capabilities.ts) (libellés dans l'espace de traduction `GarageOptions`) ; contenu des domaines (entrées `system:`, `item:`, `symptom:` du catalogue) dans `garage.specialties`, types proposés dans `vehicle.types`, certifications dans `garage.certifications`. Sélection des garages : [lib/garages/matching.ts](lib/garages/matching.ts) (fonctions pures) et [lib/garages/candidates.ts](lib/garages/candidates.ts) (chargement depuis la base).
- Registre des entreprises : [lib/company-registry](lib/company-registry) (France : API Recherche d'entreprises, sans clé, 7 requêtes/s par IP ; réponses en cache dans `company_lookups`). Contrôles automatiques : [lib/garages/eligibility.ts](lib/garages/eligibility.ts), codes autorisés dans `garage.allowed_activity_codes` (par pays).
- Géocodage : [lib/geocoding](lib/geocoding) (France : Géoplateforme / Base Adresse Nationale, sans clé, 50 requêtes/s par IP, Licence Ouverte 2.0 ; réponses en cache dans `geocode_lookups`).
- E-mails, SMS et WhatsApp : [lib/notify](lib/notify). Adaptateur `console` en développement et en test : le message, avec ses liens, s'affiche dans la console de `pnpm dev`, destinataire masqué ; `NOTIFY_OUTBOX_DIR` (facultatif) écrit aussi chaque message en JSON dans un dossier (utilisé par les tests e2e). En production : `NOTIFY_EMAIL_ADAPTER=resend`, `NOTIFY_SMS_ADAPTER=ovh` (ou `twilio`) et `NOTIFY_WHATSAPP_ADAPTER=meta` (comptes, DNS, modèles et règles d'envoi : cahier des charges §6). Pour ouvrir avant d'avoir les comptes SMS ou WhatsApp : `NOTIFY_SMS_ADAPTER=disabled` et/ou `NOTIFY_WHATSAPP_ADAPTER=disabled` ; le canal est alors toujours sauté, la case d'accord WhatsApp disparaît, et l'e-mail devient obligatoire dans le formulaire de contact si les deux sont désactivés. Canal par type de notification : paramètre `notify.channels` et `usableChannels` ([lib/notify/channels.ts](lib/notify/channels.ts)) ; segments d'un SMS : `countSmsSegments` ([lib/notify/sms-segments.ts](lib/notify/sms-segments.ts)).
- Variables d'environnement à ajouter à `.env.local` (voir `.env.example`) : `APP_BASE_URL`, `COMPANY_REGISTRY_FR_URL`, `COMPANY_REGISTRY_USER_AGENT`, `GEOCODER_FR_URL`, `GEOCODER_USER_AGENT`, `NOTIFY_EMAIL_ADAPTER`, `NOTIFY_SMS_ADAPTER`, `NOTIFY_WHATSAPP_ADAPTER`, `NOTIFY_OUTBOX_DIR` ; avec Resend : `NOTIFY_EMAIL_FROM`, `RESEND_API_URL`, `RESEND_API_KEY` ; avec OVHcloud : `NOTIFY_SMS_SENDER`, `OVH_API_URL`, `OVH_APPLICATION_KEY`, `OVH_APPLICATION_SECRET`, `OVH_CONSUMER_KEY`, `OVH_SMS_SERVICE_NAME` ; avec Twilio : `NOTIFY_SMS_SENDER`, `TWILIO_API_URL`, `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` ; avec Meta : `WHATSAPP_API_URL`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`. Elles sont vérifiées au démarrage du serveur.
- Tests e2e : Playwright lance des services externes factices ([tests/e2e/mocks/external-services.mjs](tests/e2e/mocks/external-services.mjs), port 3999) : registre (scénario selon le 4e chiffre du SIRET de test, préfixe `999`) et géocodage (`/geocodage`). Pour lancer les e2e en local : `COMPANY_REGISTRY_FR_URL=http://localhost:3999`, `GEOCODER_FR_URL=http://localhost:3999/geocodage`, et `NOTIFY_OUTBOX_DIR` renseigné.
- Réglages : `garage.registry_cache_hours`, `garage.registry_timeout_ms`, `garage.{lookup,signup,login}_limit_per_ip` et `_window_minutes`, `garage.login_link_minutes`, `garage.session_days`, `garage.text_max_length`, `garage.terms_version`, `garage.radius_{default,min,max}_km`, `garage.spoken_languages`, `garage.specialties`, `garage.certifications`, `vehicle.types`, `geocoder.cache_days`, `geocoder.timeout_ms`, `geocoder.min_score`, `notify.timeout_ms`, `notify.channels`, `notify.sms_max_segments`, `notify.whatsapp_templates`, `notify.whatsapp_languages`.

## Modèles WhatsApp (F7)

- Texte des 36 modèles (9 types × 4 langues, catégorie « utility ») : [templates/whatsapp/templates.json](templates/whatsapp/templates.json). Ne jamais modifier un modèle déjà soumis : créer `<nom>_v2`, puis mettre à jour `notify.whatsapp_templates`.
- `pnpm whatsapp:templates` contrôle le fichier sans appel réseau : variables, longueur, aucun texte promotionnel ni émoji, toutes les langues. Ces contrôles tournent aussi dans les tests unitaires.
- Quand le compte WhatsApp Business existera : `pnpm whatsapp:templates --submit` (soumet les modèles absents chez Meta), puis `--status` pour suivre leur validation (24 h au plus). Variables : `WHATSAPP_API_URL`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_ACCESS_TOKEN`.

## IA et stockage (interfaces, S10)

- [lib/ai](lib/ai) : interface `AiProvider` (transcription, traduction, sortie structurée), `analyze` (sortie validée par un schéma Zod, sinon mode dégradé), `redactForAi` (seule façon de produire le texte envoyé à l'IA : e-mails, téléphones et plaques masqués), `estimateCost`. Adaptateur factice : [lib/ai/adapters/fake.ts](lib/ai/adapters/fake.ts).
- [prompts](prompts) : un fichier par version (`/prompts/<nom>/v<version>.md`), chargé par `loadPrompt`.
- [lib/storage](lib/storage) : interface `ObjectStorage` (écriture, lecture, suppression, lien temporaire), clés sans donnée personnelle, type réel des fichiers vérifié sur leur contenu. Adaptateur factice en mémoire : [lib/storage/adapters/memory.ts](lib/storage/adapters/memory.ts).
- Fournisseurs réels : branchés en S11 et S12, après décision (cahier des charges, annexe A).

## Description libre (F3, S11)

- Page `/<locale>/request/<jeton>/describe` : [app/[locale]/request/[token]/describe](app/[locale]/request/[token]/describe), actions dans [app/[locale]/request/actions.ts](app/[locale]/request/actions.ts).
- Logique : [lib/description](lib/description). `analyzeDescription` nettoie le texte, rend le prompt `issue-analysis` avec le catalogue filtré, valide la sortie et choisit entre « analysé », « à préciser » et le mode dégradé. Enregistrement dans `request_ai_analyses`.
- Adaptateur IA choisi par `AI_ADAPTER` :
  - `fake` ([lib/ai/adapters/dev-fake.ts](lib/ai/adapters/dev-fake.ts)) : propositions par mots communs avec le catalogue et prix fictifs. Les mots `[ia-indisponible]` et `[ia-invalide]` dans le texte simulent une panne et une réponse invalide ;
  - `vertex` ([lib/ai/adapters/vertex.ts](lib/ai/adapters/vertex.ts)) : Gemini sur Vertex AI (multirégion `eu`), jeton OAuth signé avec la clé du compte de service ([lib/ai/adapters/google-auth.ts](lib/ai/adapters/google-auth.ts)). Variables `VERTEX_*` dans [.env.example](.env.example).
- Paramètres `ai.*` : longueurs, plafonds, confiance minimale, versions des prompts, tarifs des modèles.

## Message vocal, photos et alertes de sécurité (F3, S12)

- Formulaire : [components/describe](components/describe). L'enregistreur vocal s'arrête à `media.voice_max_seconds`. Les photos (`media.photos_max` au plus) sont réduites dans le navigateur et précédées de la consigne de cadrage.
- Serveur : [lib/description/media.ts](lib/description/media.ts) contrôle le nombre, la taille et le type réel, puis [lib/media/photo.ts](lib/media/photo.ts) réencode chaque photo **sans aucune métadonnée** (EXIF, GPS, XMP, IPTC, ICC) avant tout stockage. **Les photos ne sont jamais envoyées à l'IA** (cahier des charges §12) : seuls le texte et la transcription vocale sont analysés ([tests/unit/photos-not-sent-to-ai.test.ts](tests/unit/photos-not-sent-to-ai.test.ts)).
- Stockage : [lib/storage/provider.ts](lib/storage/provider.ts), choisi par `STORAGE_ADAPTER` :
  - `memory`, par défaut ;
  - `neon` ([lib/storage/adapters/s3.ts](lib/storage/adapters/s3.ts), signature SigV4 vérifiée par les exemples officiels d'AWS, adressage par chemin imposé : `forcePathStyle: true`). Le compartiment est déclaré dans [neon.ts](neon.ts) ; `neon deploy --branch <branche>` le crée et écrit `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` dans `.env.local`. Les variables `NEON_STORAGE_*` ([.env.example](.env.example)) ont la priorité, valeur par valeur ([lib/storage/neon-env.ts](lib/storage/neon-env.ts)). Compartiment : `NEON_STORAGE_BUCKET`, sinon le paramètre `media.storage_bucket`. Un compartiment par branche Neon (dev, préproduction, production).
- Fichiers servis par `/<locale>/request/<jeton>/media/<id>` (jeton de la demande obligatoire, sans cache).
- Alertes « ne roulez pas si… » : paramètre `safety.alerts` (thèmes freinage, direction, pneus → entrées du catalogue), [components/safety/SafetyAlerts.tsx](components/safety/SafetyAlerts.tsx).
- L'enregistrement vocal est testé avec le micro simulé de Chrome ([tests/e2e/voice-recording.spec.ts](tests/e2e/voice-recording.spec.ts)).

## Parcours de la demande et notifications (F4, F7, S14)

- Étapes : pannes ([page](app/[locale]/request/[token]/repair/page.tsx) et [IssuePicker](components/request/IssuePicker.tsx), d'après la maquette : recherche en direct avec mots vides `search.stop_words`, étiquettes retirables, « Les plus demandés » `catalog.frequent_symptoms`, thèmes en tuiles (icône, exemples et ordre du catalogue) ouverts à la place de la grille, badge « Urgent », bouton fixé en bas ; données préparées par [lib/catalog/picker.ts](lib/catalog/picker.ts), icônes [components/icons/Icon.tsx](components/icons/Icon.tsx)) → [lieu](app/[locale]/request/[token]/location/page.tsx) → [garages](app/[locale]/request/[token]/garages/page.tsx) → [coordonnées et envoi](app/[locale]/request/[token]/contact/page.tsx). Toutes les pages du parcours (véhicule compris) suivent le style de la maquette : mise en page [JourneyLayout](components/request/JourneyLayout.tsx) (sur ordinateur, ≥ 1024 px : formulaire à gauche, résumé de la demande à droite, préparé par [journey-summary.ts](lib/requests/journey-summary.ts)), classe `.journey` ([app/globals.css](app/globals.css)), en-tête commun [StepHeader](components/request/StepHeader.tsx) (« Étape n sur 4 » : véhicule, pannes, garages, coordonnées — `PROGRESS_STEPS` dans [lib/requests/journey.ts](lib/requests/journey.ts)), cartes, bouton principal (`.step-bar`) fixé en bas sur mobile et à la fin du formulaire sur ordinateur. Captures et contrôles de mise en page à 320, 390, 1280 et 1440 px, 4 langues : [tests/e2e/layout.spec.ts](tests/e2e/layout.spec.ts) (captures jointes au rapport Playwright ; `LAYOUT_SHOTS_DIR=<dossier>` les écrit aussi sur disque). Actions serveur : [journey-actions.ts](app/[locale]/request/journey-actions.ts) ; règles pures testées : [lib/requests/journey.ts](lib/requests/journey.ts).
- Notifications : [lib/notify/send.ts](lib/notify/send.ts) rédige le message (espace de traduction `Notifications`) et [lib/notify/deliver.ts](lib/notify/deliver.ts) l'envoie avec bascule ; chaque tentative est journalisée dans `notifications_log`. Envoi après la réponse (`after()`).
- Côté garage : `/<langue>/garage/requests` (lecture seule en S14 ; la réponse arrive en S15).
- Expiration : à l'ouverture de la demande, et par la tâche planifiée `/api/jobs/expire-requests` (voir « Tâches planifiées »).

## Réponse des garages (F5, S15)

- Page de la demande reçue : [app/[locale]/garage/requests/[id]/page.tsx](app/[locale]/garage/requests/[id]/page.tsx) (fiche IA et photos, devis ou refus) ; actions : [quote-actions.ts](app/[locale]/garage/requests/quote-actions.ts).
- Règles pures testées : [lib/quotes/quote.ts](lib/quotes/quote.ts) (montants, créneaux dans le fuseau du pays, règle anti-annulation) ; enregistrement atomique : [lib/quotes/repository.ts](lib/quotes/repository.ts) ; traduction du commentaire et notification : [lib/quotes/service.ts](lib/quotes/service.ts).
- Paramètres : `quote.max_slots`, `quote.slot_min_hours_ahead`, `quote.slot_max_days_ahead`, `quote.parts_delay_max_days`, `quote.price_max` (par pays), `quote.comment_max_length`, `quote.show_price_excl_vat` (par pays).

## Rendez-vous (F6, S16)

- Choix d'un devis et d'un créneau sur la page de suivi ([appointment-actions.ts](app/[locale]/request/appointment-actions.ts)) ; annulation par le client ou par le garage ([garage/requests/appointment-actions.ts](app/[locale]/garage/requests/appointment-actions.ts)).
- Règles pures testées : [lib/appointments/appointment.ts](lib/appointments/appointment.ts) ; notifications (confirmation, rappel, annulation) : [lib/appointments/service.ts](lib/appointments/service.ts).
- Rappel : tâche planifiée `/api/jobs/appointment-reminders` (voir « Tâches planifiées ») ; délai : `appointment.reminder_hours_before`.

## Tâches planifiées

Trois routes HTTP sont à appeler régulièrement par un planificateur extérieur à l'application. Aucun hébergeur n'est imposé : tout outil capable d'envoyer une requête HTTP à heure fixe convient.

| Route | Rôle | Fréquence conseillée |
|---|---|---|
| `/api/jobs/expire-requests` | Expire les demandes sans réponse (`request.expiry_hours`) et prévient l'automobiliste | toutes les heures |
| `/api/jobs/appointment-reminders` | Envoie le rappel avant le rendez-vous (`appointment.reminder_hours_before`) | toutes les 15 minutes |
| `/api/jobs/purge` | Applique les durées de conservation (`retention.*`, voir « Durées de conservation ») | une fois par jour |

**Règles communes**
- Chaque appel envoie l'en-tête `Authorization: Bearer <CRON_SECRET>`. Le secret fait au moins 32 caractères (`openssl rand -base64 32`) et se renseigne dans les variables d'environnement de l'application et dans le planificateur, jamais dans le code.
- Les routes acceptent `POST` et `GET`, car certains planificateurs n'envoient que des `GET`.
- Réponses :
  - 200 avec un résumé JSON, par exemple `{"expired":2}` ;
  - 401 si le secret est faux ;
  - 404 si `CRON_SECRET` n'est pas défini (tâches désactivées).
- Chaque route peut être appelée plusieurs fois sans effet en double : un rappel n'est envoyé qu'une fois, une demande n'expire qu'une fois. Un appel manqué est rattrapé au suivant. La purge traite au plus `retention.purge_batch_size` éléments par passage.
- Prévoir une alerte si un appel échoue (code autre que 200).

**Exemple d'appel** (adresse et secret à adapter) :
```sh
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://<adresse du site>/api/jobs/expire-requests
```

**Selon le type d'hébergement**
- **Plateforme avec tâches planifiées intégrées** (fichier de configuration ou console de l'hébergeur) : déclarer les trois routes avec leur fréquence. Si la plateforme ajoute elle-même l'en-tête `Authorization: Bearer <CRON_SECRET>` à partir d'une variable d'environnement nommée `CRON_SECRET`, il suffit de la définir. Sinon, configurer l'en-tête dans la tâche.
- **Serveur ou conteneur avec cron** : une ligne de crontab par route, avec la commande `curl` ci-dessus. Exemple :
  ```
  0 * * * *     curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://<adresse>/api/jobs/expire-requests
  */15 * * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://<adresse>/api/jobs/appointment-reminders
  30 3 * * *    curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://<adresse>/api/jobs/purge
  ```
- **Service de planification externe**, ou workflow planifié d'un outil d'intégration continue : requête HTTP programmée vers chaque route, avec l'en-tête d'autorisation stocké dans les secrets du service.
- **Sans planificateur** (développement local) : lancer la commande `curl` à la main au besoin. L'expiration se fait aussi à l'ouverture d'une demande.

## Durées de conservation (§9, S18)

La tâche `/api/jobs/purge` ([lib/retention/purge.ts](lib/retention/purge.ts)) supprime, par lots de `retention.purge_batch_size` :

| Élément | Durée (paramètre) | Défaut |
|---|---|---|
| Photos et messages vocaux d'une demande expirée (fichier puis ligne) | dès l'expiration | — |
| Brouillons de demande abandonnés | `retention.draft_days` après la dernière modification | 7 jours |
| Demandes non abouties (expirées, annulées, ou envoyées sans rendez-vous), avec client, fichiers, devis et historique | `retention.unfinished_request_months` | 6 mois |
| Plaque d'immatriculation | `retention.plate_days_after_appointment` après le rendez-vous | 30 jours |
| Recherches sans résultat | `retention.search_miss_days` | 90 jours |
| Cache du registre des entreprises / du géocodage | `garage.registry_cache_hours` / `geocoder.cache_days` | — |
| Liens de connexion des garages utilisés ou expirés, sessions garage et administrateur expirées | à expiration | — |
| Justificatifs des garages (décision conservée) | `retention.garage_proof_days_after_review` après la décision | 90 jours |

Un fichier stocké est toujours supprimé avant la ligne qui permet de le retrouver. Une demande ou un garage supprimés directement en base laissent leurs fichiers référencés sans propriétaire (`request_id` ou `garage_id` vide) : la purge suivante les supprime. Le registre des traitements est dans [docs/registre-des-traitements.md](docs/registre-des-traitements.md).

La politique de confidentialité (`/<langue>/privacy`, [app/[locale]/privacy/page.tsx](app/[locale]/privacy/page.tsx)) affiche ces mêmes durées, lues dans les paramètres : modifier un paramètre met la page à jour. Avant le lancement, renseigner :

- `legal.controller` (`name`, `address`, `email`) : responsable du traitement et contact, affichés « à compléter » tant qu'ils sont vides ;
- `legal.privacy_policy_updated` : date de la dernière modification du texte ;
- `legal.privacy_policy_reviewed` : passer à `true` une fois le texte relu par un juriste (le bandeau « projet » disparaît).

**Droits des automobilistes** (après vérification de l'identité de la personne) :

- accès et portabilité : `pnpm customer:export <e-mail ou téléphone> > export.json` (toutes ses demandes, plaque en clair, sans jeton) ;
- effacement : `pnpm customer:delete <e-mail ou téléphone>` (confirmation « supprimer » ; fichiers stockés puis lignes).

Audits S18 : [docs/audit-accessibilite.md](docs/audit-accessibilite.md) (WCAG 2.1 AA, rejoué par [tests/e2e/accessibility.spec.ts](tests/e2e/accessibility.spec.ts)) et [docs/audit-rgpd.md](docs/audit-rgpd.md).

## Sécurité (§9)

- En-têtes : [lib/security/headers.ts](lib/security/headers.ts). La CSP des pages, avec un nonce propre à chaque requête, est posée par [proxy.ts](proxy.ts) ; Next.js applique le nonce à ses scripts et styles, ce qui suppose des pages rendues à la demande (c'est le cas de toutes, sauf la 404 générique). Les en-têtes communs et la politique des API sont dans [next.config.ts](next.config.ts). Les routes de fichiers (photos, messages vocaux, justificatifs) posent leur propre politique (`sandbox`).
- Serveur de développement seulement (`pnpm dev`, jamais `next start`) : `'unsafe-eval'` pour les scripts et `'unsafe-inline'` pour les styles. Next.js y injecte des balises `<style>` sans nonce (outils de développement, mise à jour à chaud du CSS) ; avec la politique de production, le navigateur les bloquait. Vérifié par `pnpm test:e2e:dev`.
- Un script ou un style ajouté doit passer par Next.js (nonce automatique) : aucun attribut `style` ni script en ligne, aucune origine externe sans modifier la politique. Le test [tests/e2e/security.spec.ts](tests/e2e/security.spec.ts) échoue à la moindre violation.
- Tâches planifiées : secret comparé en temps constant ([lib/jobs/secret.ts](lib/jobs/secret.ts)).
- Formulaires : tout bouton d'envoi d'une action serveur passe par [components/SubmitButton.tsx](components/SubmitButton.tsx) (état « en cours », second envoi ignoré tant que le premier n'a pas abouti). Seuls les formulaires de recherche en GET n'en ont pas besoin.

## Mise en production : garde-fous

Au démarrage, en production, le serveur **refuse de démarrer** si une configuration de développement est active ([lib/production-guards.ts](lib/production-guards.ts), appelé par [instrumentation.ts](instrumentation.ts)). Le message liste chaque variable ou paramètre à corriger, puis le processus s'arrête (code 1) :

| Refusé | À mettre |
|---|---|
| `STORAGE_ADAPTER` absent ou `memory` | `neon` + `NEON_STORAGE_*` (ou les `AWS_*` de `neon deploy`) |
| `STORAGE_ADAPTER=neon` avec une valeur manquante | la variable nommée, ex. `NEON_STORAGE_REGION (ou AWS_REGION)` |
| `AI_ADAPTER=fake` | `vertex` + `VERTEX_*` |
| `NOTIFY_EMAIL_ADAPTER`, `NOTIFY_SMS_ADAPTER`, `NOTIFY_WHATSAPP_ADAPTER` à `console` | `resend` ; `ovh`, `twilio` ou `disabled` ; `meta` ou `disabled` |
| `NOTIFY_OUTBOX_DIR` défini | retirer (réservé aux tests) |
| `CRON_SECRET` absent ou de moins de 32 caractères | `openssl rand -hex 32` |
| `PLATE_ENCRYPTION_KEY` ou `PLATE_ENCRYPTION_KEY_ID` absente | clé de 32 octets et son identifiant |
| paramètre `legal.controller` incomplet (nom, adresse, e-mail) | table `settings` |

« Production » : `APP_ENV=production`, ou `APP_ENV` absent sous `next start`. Les tests e2e et la CI déclarent `APP_ENV=test` ; une démonstration avec des intégrations factices doit déclarer `APP_ENV=preview`.

**Stockage** : après `neon deploy` (ou avoir renseigné `NEON_STORAGE_*`) et `STORAGE_ADAPTER=neon`, `pnpm storage:check` vérifie l'écriture, la lecture, le lien présigné et la suppression d'un fichier de test.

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
| `NEON_API_KEY` | Secret | clé API Neon **limitée au projet** (voir ci-dessous) |

Les e2e génèrent aussi la clé des plaques et le secret de hachage des IP, propres à chaque exécution (aucun secret à configurer). Ils utilisent le registre des entreprises et le géocodage factices, et l'adaptateur e-mail `console` : aucun appel externe.

Les e2e (sur chaque pull request vers `main` et sur `main`) créent une branche Neon éphémère depuis `NEON_CI_PARENT_BRANCH`. Elle est supprimée à la fin de chaque exécution, même en cas d'échec ou d'annulation. Si cette suppression n'a pas pu s'exécuter (runner perdu), Neon la supprime automatiquement 1 h après sa création (`expires_at`). Sur une pull request, un nouveau push annule l'exécution en cours ; sa branche Neon est supprimée de la même façon.

### Migrations et données de référence de `preproduction`

Après chaque fusion sur `main`, quand les contrôles et les e2e sont verts, le job `migrate-preproduction` agit sur la branche Neon `NEON_CI_PARENT_BRANCH`, qui doit valoir `preproduction` (sinon le job échoue avant toute connexion : jamais la production) :

1. migrations en attente (`pnpm db:migrate`) ;
2. paramètres, langues et pays (`pnpm db:seed`), véhicules (`pnpm vehicles:import`, depuis l'instantané versionné) et catalogue (`pnpm catalog:import`, qui ne touche pas aux entrées gérées dans l'administration).

Il obtient les adresses de connexion (directe et via le pooler) avec `neonctl` et la clé `NEON_API_KEY` : aucun autre secret. La clé des plaques et le secret de hachage des IP, exigés par la validation de l'environnement mais inutilisés par ces scripts, sont des valeurs jetables propres à l'exécution. Une seule exécution à la fois, jamais annulée en cours. Pour le relancer à la main : *Actions › CI › Run workflow* sur `main` (les e2e sont alors facultatifs).

### Clé API Neon limitée au projet

Utiliser une clé **Project-scoped**, jamais une clé personnelle ni une clé d'organisation (qui donnent accès à tous les projets).

1. Console Neon : passer sur l'**organisation** qui contient le projet, puis **Settings › API keys**.
2. **Create new** → **Project-scoped** → choisir le projet `repair-request` → copier la clé (affichée une seule fois).
3. GitHub : l'enregistrer comme secret `NEON_API_KEY`.

Une clé limitée au projet a les droits *Editor* sur ce seul projet : elle peut créer et supprimer des branches, mais ne peut ni supprimer le projet, ni gérer les accès, ni toucher aux autres projets. Seul un administrateur de l'organisation peut la créer. Elle se révoque au même endroit. Documentation : <https://neon.com/docs/manage/api-keys>.
