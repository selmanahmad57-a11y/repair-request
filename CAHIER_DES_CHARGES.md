# Cahier des charges — Première version (MVP)

> Plateforme multilingue de demande de réparation automobile.
> L'automobiliste décrit sa panne avec ses mots, dans sa langue ; le garage reçoit une fiche claire et répond avec un prix ferme.

Version : 0.1 — décembre 2026
Ville de lancement : Angers (France). Architecture prête pour plusieurs pays, activité lancée pays par pays.

---

## 1. Objectif de la première version

Faire **une seule chose parfaitement** :

> Un automobiliste identifie son véhicule, trouve ou décrit sa panne (liste, texte, voix ou photo, dans sa langue), et un garage indépendant reçoit une fiche claire dans sa langue, puis répond avec un **prix ferme**, la **disponibilité des pièces** et un **créneau**.

### Dans le périmètre
- Identification du véhicule (modèle + plaque facultative)
- Catalogue de pannes avec recherche intelligente
- Description libre (texte, voix, photo) analysée par IA
- Demande de devis envoyée à un ou plusieurs garages
- Réponse du garage : prix ferme, pièces disponibles, créneaux
- Confirmation du rendez-vous
- Page gratuite pour chaque garage
- Notifications e-mail et SMS
- Espace d'administration minimal
- Interface multilingue

### Hors périmètre (versions suivantes)
Paiement en ligne, avis clients, application mobile native, rappels d'entretien, invitation automatique des garages non inscrits, décodage automatique de la plaque, lancement dans d'autres pays.

---

## 2. Utilisateurs

| Rôle | Compte | Besoin principal |
|---|---|---|
| Automobiliste | Non obligatoire (lien de suivi par e-mail ou SMS) | Se faire comprendre et obtenir un prix ferme sans annulation |
| Garage | Oui | Recevoir des demandes claires, répondre vite, remplir son planning |
| Administrateur | Oui | Gérer le catalogue, les garages, voir les recherches sans résultat |

---

## 3. Parcours automobiliste

1. Choisit sa langue (détection automatique du navigateur, modifiable).
2. Identifie son véhicule (F1).
3. Cherche sa panne dans le catalogue (F2) **ou** clique « Je ne trouve pas ma panne » (F3).
4. Indique sa ville ou se géolocalise (avec son accord).
5. Choisit un ou plusieurs garages proches parmi les inscrits.
6. Laisse un moyen de contact (e-mail et/ou téléphone) et accepte les conditions.
7. Reçoit un lien de suivi.
8. Reçoit les réponses des garages (prix ferme, pièces, créneaux), traduites dans sa langue.
9. Choisit une réponse et un créneau → rendez-vous confirmé.

## 4. Parcours garage

1. S'inscrit : saisit son **SIRET** → nom, adresse et code d'activité remplis automatiquement (API publique Recherche d'entreprises) ; puis e-mail, téléphone, langue, horaires, prestations proposées, langues parlées et **rayon d'intervention** (voir F8).
2. Reçoit sa page publique gratuite et son lien/QR code à partager (fiche Google, site, WhatsApp).
3. Reçoit une demande (e-mail + SMS) avec une fiche claire dans sa langue.
4. Répond : prix ferme TTC, pièces disponibles (oui / non / délai), 1 à 3 créneaux, commentaire.
5. Peut refuser une demande avec un motif.
6. Voit le rendez-vous confirmé.

---

## 5. Fonctionnalités détaillées

### F1 — Identification du véhicule
- Sélection en cascade : **marque → modèle → génération/année → motorisation** (énergie, cylindrée, puissance).
- Barre de recherche : « clio 4 diesel » doit proposer les bonnes motorisations.
  - Tolérante aux accents et aux fautes de frappe (similarité de trigrammes) ; chiffres romains et arabes équivalents (« Clio IV » = « clio 4 »).
  - L'énergie est reconnue dans la requête, y compris par les codes moteur courants (« dCi », « TDI », « PureTech »…) et dans les langues actives ; liste en base.
  - Chaque suggestion pré-remplit la sélection en cascade (marque, modèle, génération, énergie), que l'automobiliste peut compléter ou corriger.
  - Fonctionne sans JavaScript ; avec JavaScript, suggestions en direct.
- Champ **plaque d'immatriculation facultatif** :
  - transmis tel quel au garage, **non décodé** ;
  - format validé selon le pays (règle en configuration) ; un exemple de format est affiché ;
  - chiffrée avant l'écriture en base, avec l'identifiant de la clé (changement de clé possible sans perte) ; jamais réaffichée à l'automobiliste après saisie (seule sa présence est indiquée) ;
  - donnée personnelle : visible uniquement par les garages destinataires, supprimée selon la durée de conservation (§9).
- **Motorisation simplifiée** : énergie obligatoire (essence, diesel, hybride, électrique, GPL), cylindrée et puissance facultatives. Quand des versions précises sont connues (source ADEME), l'automobiliste peut en choisir une, ce qui renseigne cylindrée et puissance.
- La génération est facultative : choix « Je ne sais pas » possible.
- Catalogue des véhicules stocké en base, jamais dans le code. Import reproductible depuis Wikidata et ADEME (voir §12) ; les sources et leurs licences sont mentionnées sur la page de choix du véhicule.
- Fin de F1 : la demande est créée en brouillon ; les étapes suivantes la complètent.
  - Lien de suivi par jeton aléatoire d'au moins 128 bits (256 générés), stocké uniquement sous forme d'empreinte ; page non indexée, sans transmission du lien en Referer.
  - Nombre de demandes créées par adresse IP limité sur une fenêtre de temps (valeurs en paramètres) ; l'IP n'est conservée que sous forme d'empreinte, le temps de la fenêtre ; elle est lue dans l'en-tête fixé par l'hébergeur (`CLIENT_IP_HEADER`, voir §12).
- Le véhicule choisi **filtre le catalogue de pannes** (ex. pas de vidange pour une voiture électrique).

### F2 — Catalogue de pannes et recherche
**Structure à 3 niveaux :**
- **Système** : moteur, freinage, embrayage/transmission, direction/suspension, échappement, électricité, climatisation, carrosserie/vitrage, entretien…
- **Pièce / prestation** : collecteur d'admission, vanne EGR, alternateur, vidange + 3 filtres…
- **Symptôme** : bruit au freinage, fumée noire, voyant moteur, la voiture tire à gauche…

Le client peut chercher par **pièce** ou par **symptôme**. Un symptôme renvoie vers les pièces probables.

**Barre de recherche :**
- tolérance aux fautes (« colecteur dadmision » → collecteur d'admission) ;
- insensible aux accents et à la casse ;
- synonymes (« pipe d'admission » = « collecteur d'admission ») ;
- suggestions dès 2 caractères ;
- recherche dans la langue de l'utilisateur ;
- résultats filtrés selon le véhicule (énergie, boîte, etc.).

**Recherches sans résultat :** chaque recherche sans résultat est enregistrée (texte, langue, véhicule, date) et visible dans l'administration pour enrichir le catalogue.

**Catalogue initial :** 300 à 500 entrées courantes, construites manuellement (TecDoc est sous licence payante, à envisager plus tard).

**Données et filtrage (S5) :**
- Catalogue versionné dans `scripts/catalog/catalog.json` (clés stables, libellés dans toutes les langues actives, synonymes par langue), chargé en base par `pnpm catalog:import` ; jamais dans le code. Première version : 10 systèmes, 63 pièces / prestations, 39 symptômes.
- Filtrage par énergie : une pièce ou un symptôme peut être réservé à certaines énergies (ex. vidange : pas pour l'électrique ; batterie de traction : électrique et hybride). Un symptôme n'est proposé que s'il lui reste au moins une pièce probable compatible ; un système, que s'il lui reste une entrée.
- Consultation depuis la demande (`/request/<jeton>/repair`) : par symptôme (avec ses pièces probables, présentées comme une indication et non un diagnostic) ou par pièce, groupés par système.

**Recherche (S6) :**
- Index `catalog_search_entries` (libellés et synonymes, par langue, texte normalisé : casse, accents, apostrophes — « d'admission » = « dadmission » —, variantes de lettres et article « ال » en arabe), reconstruit par `pnpm catalog:import`.
- Similarité de trigrammes (`pg_trgm`) dans les deux sens : la requête dans le terme (fautes de frappe) et le terme dans la requête (phrase en langage courant : « la voiture tire à gauche » trouve « tire à gauche »). Les systèmes sont des rubriques, pas des résultats ; un symptôme affiche ses pièces probables.
- Seuls les résultats proches du meilleur score sont gardés, ce score étant calculé sur tout le catalogue avant le filtrage par véhicule. Tous les seuils sont en paramètres (`search.catalog_*`, `search.min_query_length`, `search.max_query_length`).
- Suggestions pendant la frappe (sans enregistrement) ; une recherche **validée** sans résultat est enregistrée dans `search_misses` (texte, texte normalisé, langue, marque, modèle, génération, énergie, date ; aucun lien vers la demande), avec une limite par adresse IP (`search.miss_limit_*`). Avant l'enregistrement, ce qui ressemble à un e-mail, un numéro de téléphone ou une plaque (format du pays) est remplacé par `[email]`, `[phone]`, `[plate]`. Conservation : 90 jours (paramètre, tâche planifiée en S18).

**Catalogue et administration (S7) :**
- `catalog.json` v2 : 10 systèmes, 188 pièces / prestations, 125 symptômes (313 entrées), libellés et synonymes dans les 4 langues (relecture native pt / ar prévue en S19).
- Une entrée créée ou modifiée dans l'administration (F9) est marquée `admin_edited_at` : la base fait alors foi pour elle, l'import du fichier ne la modifie ni ne la désactive plus. `pnpm catalog:export` la réécrit dans `catalog.json` : Git reste la sauvegarde du catalogue.

### F3 — « Je ne trouve pas ma panne » : description libre
- Saisie par **texte**, **message vocal** (60 s max) ou **photos** (3 max) ; combinables.
- Dans n'importe quelle langue supportée.
- L'IA :
  1. transcrit la voix ;
  2. détecte la langue ;
  3. propose 1 à 3 entrées du catalogue les plus proches (avec score de confiance) ;
  4. produit une **fiche garage** structurée dans la langue du garage : symptômes, contexte (depuis quand, à chaud/froid, bruit…), pièces probables, urgence estimée ;
  5. produit pour l'automobiliste une **cause probable** et une **fourchette de prix indicative**.
- L'automobiliste valide ou corrige la proposition avant envoi.
- Si la confiance est faible : la demande part quand même, avec la description originale + traduction, marquée « à préciser ».

**Garde-fous obligatoires :**
- tout résultat IA est affiché comme **« estimation indicative »**, jamais comme un diagnostic ;
- le **prix ferme vient toujours du garage** ;
- pour les systèmes de sécurité (freinage, direction, pneus), message d'alerte : « ne roulez pas si… » ;
- la description originale est toujours conservée et transmise au garage à côté de la traduction ;
- coût IA plafonné par demande (paramètre).

### F4 — Demande de devis
- Contenu : véhicule, plaque (si fournie), panne(s) catalogue et/ou fiche IA, photos, description originale + traduction, ville, disponibilités souhaitées, contact.
- Envoi à **1 à 3 garages** choisis (nombre maximal en paramètre).
- **Garages proposés** : garages validés et actifs dont le **rayon d'intervention couvre la position du client** (distance calculée depuis les coordonnées GPS du garage) et qui proposent au moins une des prestations demandées ; tri par distance. Les garages parlant la langue du client sont signalés.
- Statuts : `brouillon` → `envoyée` → `répondue` → `acceptée` → `rdv_confirmé` / `annulée` / `expirée`.
- Expiration automatique si aucune réponse après un délai (paramètre, ex. 48 h).

### F5 — Réponse du garage
- Prix ferme TTC (et HT selon le pays), décomposition facultative pièces / main-d'œuvre.
- Pièces : disponibles / à commander (délai en jours) / indisponibles.
- 1 à 3 créneaux proposés.
- Commentaire libre (traduit pour l'automobiliste).
- Refus possible avec motif.
- **Règle anti-annulation** : un créneau ne peut être proposé que si les pièces sont disponibles ou si le délai de commande est compatible avec la date.

### F6 — Confirmation du rendez-vous
- L'automobiliste choisit une réponse et un créneau.
- Confirmation envoyée aux deux parties, rappel la veille (délai en paramètre).
- Annulation possible des deux côtés avec motif ; les annulations sont comptées par garage (indicateur de fiabilité, non public en V1).

### F7 — Notifications
- E-mail et SMS, dans la langue de chaque destinataire.
- Modèles de messages en fichiers de traduction, jamais dans le code.
- Événements : nouvelle demande, nouvelle réponse, rendez-vous confirmé, rappel, annulation, expiration.

### F8 — Inscription et page gratuite du garage

**Inscription (objectif : moins de 5 minutes)**
- Saisie du **SIRET** → appel à l'API publique Recherche d'entreprises → remplissage automatique du nom, de l'adresse et du code d'activité (NAF).
- Contrôles automatiques :
  - établissement **actif** ;
  - code NAF dans la liste autorisée (paramètre par pays ; en France : `45.20A` entretien et réparation de véhicules automobiles légers, `45.20B` autres véhicules, et leurs équivalents NAF 2025 `95.31G` et `95.31H`, déjà publiés par le registre).
- Si les deux contrôles passent → garage **validé automatiquement**. Sinon → statut `à_vérifier`, validation manuelle dans l'administration (F9).
- Connexion par lien envoyé par e-mail (pas de mot de passe).
- Profil : horaires, prestations (cases à cocher tirées du catalogue F2), langues parlées, **rayon d'intervention en km** (valeur par défaut et maximum en paramètres).
- Acceptation des conditions, dont : « le devis envoyé engage le garage ».
- Vérifier avant développement les conditions d'utilisation de l'API (limites de requêtes, données renvoyées).
- **Mise en œuvre (S8)** :
  - API Recherche d'entreprises (DINUM), conditions vérifiées le 14/12/2026 : accès libre sans clé ; au plus 7 requêtes/s par adresse IP et 30/s par réseau (ASN), HTTP 429 au-delà ; User-Agent explicite recommandé (`COMPANY_REGISTRY_USER_AGENT`) ; entreprises non diffusibles absentes. Recherche directe par SIRET (`/search?q=<14 chiffres>`).
  - Réponses mises en cache en base (`company_lookups`, durée `garage.registry_cache_hours`), y compris « inconnu » ; jamais une erreur du registre (429, délai `garage.registry_timeout_ms` dépassé). L'étape 2 lit uniquement le cache.
  - SIRET vérifié avant tout appel (14 chiffres, clé de Luhn, exception La Poste).
  - Contrôles automatiques : établissement actif, entreprise active, code d'activité autorisé (l'une ou l'autre nomenclature). Diffusion partielle ou SIRET absent du registre (l'adresse est alors saisie par le garage) → `à_vérifier`. Les motifs sont enregistrés (`review_reasons`) et affichés au garage.
  - Statuts en base : `validated` (validé), `pending_review` (à vérifier), `rejected` (refusé), `suspended` (suspendu). Un garage à vérifier peut se connecter ; il n'est pas visible des automobilistes avant validation (F9).
  - Lien de connexion : jeton aléatoire, empreinte seule en base, usage unique, durée `garage.login_link_minutes` ; un nouveau lien annule le précédent. Ouvrir le lien ne le consomme pas (antivirus de messagerie) : un bouton le confirme. Réponse identique que l'adresse soit connue ou non. Session par cookie `httpOnly`, `Secure`, `SameSite=Lax` (l'arrivée depuis un e-mail est une navigation externe), durée `garage.session_days`.
  - Limites par adresse IP : recherche de SIRET, inscription et demande de lien (`garage.<action>_limit_per_ip` / `_window_minutes`).
  - E-mails via `/lib/notify` ; en S8, adaptateur de développement `console` (message affiché dans la console du serveur, destinataire masqué). Fournisseur réel choisi en S10.
  - Version des conditions acceptées (`garage.terms_version`) et date d'acceptation enregistrées.
- **Profil et page publique (S9)** :
  - Profil (`/garage/profile`) : horaires par jour en une ou deux plages (pause de midi), jour vide = fermé ; prestations cochées dans le catalogue F2, par système ; langues parlées parmi `garage.spoken_languages` (codes ISO 639-1, noms affichés dans la langue du visiteur) ; rayon d'intervention entre `garage.radius_min_km` et `garage.radius_max_km`, `garage.radius_default_km` par défaut.
  - Géocodage de l'adresse à l'inscription (puis à l'enregistrement du profil tant qu'elle n'est pas localisée) : service de géocodage de la Géoplateforme, qui intègre l'API Adresse de la Base Adresse Nationale. Conditions vérifiées le 14/12/2026 : gratuit, sans clé ; 50 requêtes/s par IP, puis HTTP 429 pendant 5 s ; données BAN sous Licence Ouverte 2.0 (stockage autorisé, source citée sur la page publique) ; l'ancienne adresse api-adresse.data.gouv.fr est dépréciée. Réponses en cache (`geocode_lookups`, `geocoder.cache_days`) ; résultat retenu au-dessus de `geocoder.min_score`. Adresse introuvable : coordonnées du registre conservées s'il y en a.
  - Page publique `/<langue>/garages/<adresse>` : adresse lisible « nom-ville » fixée à l'inscription (les liens et QR codes restent valables), visible **uniquement pour un garage `validated`** (sinon 404). Contenu : adresse, horaires, prestations, langues parlées, zone d'intervention, données structurées schema.org `AutoRepair`, versions linguistiques déclarées (hreflang). Indexable.
  - Partage : lien sans langue (`/garages/<adresse>`), chaque visiteur arrive dans sa langue ; QR code SVG téléchargeable, généré sur le serveur. Copie du lien et partage natif du téléphone si disponible.
  - « Demander un devis » : le garage est retenu (cookie de session, sans donnée personnelle) pendant le parcours F1, affiché avec la possibilité de le retirer, puis enregistré avec la demande (`requests.preferred_garage_id`). Son usage dans l'envoi des demandes est défini en F4.

**Page publique**
- URL publique : nom, adresse, horaires, prestations, langues parlées.
- Bouton « Demander un devis » qui ouvre le parcours avec ce garage présélectionné.
- QR code et lien à partager.
- Le garage peut l'utiliser avec ses propres clients, même sans trafic venant de la plateforme.

### F9 — Administration
- Gestion du catalogue (pannes, synonymes, traductions) et des véhicules.
- Liste des recherches sans résultat, avec bouton « ajouter au catalogue ».
- **Accès (S7)** : réservé aux comptes administrateurs, créés uniquement en ligne de commande (`pnpm admin:create`, aucune inscription en ligne). Mot de passe haché (scrypt), longueur minimale en paramètre ; connexion limitée par adresse IP, même message pour un e-mail inconnu ou un mot de passe faux ; session par cookie `httpOnly`, `Secure`, `SameSite=Strict`, durée en paramètre, empreinte du jeton seule en base. Chaque page et chaque action vérifie la session. Pages jamais indexées ni mises en cache.
- **Catalogue (S7)** : liste des entrées par système ; création et modification d'une pièce / prestation ou d'un symptôme (système, activation, libellés et synonymes dans chaque langue active, énergies, pièces probables ordonnées). L'index de recherche est mis à jour dans la même transaction.
- **Recherches sans résultat (S7)** : regroupées par texte normalisé, les plus fréquentes d'abord ; « ajouter au catalogue » comme synonyme d'une entrée existante ou comme nouvelle entrée préremplie, ou « ignorer ». La recherche est alors marquée traitée (`resolved_at`).
- File des garages au statut `à_vérifier` (SIRET inactif ou code NAF hors liste) : valider ou refuser avec motif. Les garages qui passent les contrôles automatiques de F8 n'y apparaissent pas.
- Tableau de bord des indicateurs (§10).

### F10 — Multilingue
- Langues de départ : français, anglais, arabe, portugais (liste en configuration).
- **Arabe : interface de droite à gauche (RTL)** à prévoir dès le départ.
- Toutes les chaînes d'interface dans des fichiers de traduction.
- Catalogue, synonymes et messages traduits en base.
- Ajouter une langue = ajouter des fichiers et des lignes en base, **sans modifier le code**.

---

## 6. Architecture technique

| Élément | Choix |
|---|---|
| Application | Next.js (App Router) + TypeScript strict |
| Base de données | **Neon** (PostgreSQL serverless), région UE |
| Accès base | Drizzle ORM + driver serverless Neon |
| Migrations | drizzle-kit, versionnées dans le dépôt |
| Recherche | PostgreSQL : extensions `pg_trgm` (fautes) et `unaccent` (accents) + table de synonymes |
| Traductions | next-intl |
| Fichiers (photos, audio) | Stockage objet compatible S3 hébergé en UE (Neon ne stocke pas de fichiers) |
| Authentification garages | Lien magique par e-mail (pas de mot de passe en V1) |
| E-mail / SMS | Fournisseur UE (ex. Brevo) derrière une interface interne |
| IA | Fournisseur derrière une interface interne (transcription, traduction, vision, structuration) — remplaçable |
| Hébergement | Région UE |

**Neon — points à respecter :**
- utiliser une **branche Neon par environnement** (production, préproduction) et des branches éphémères pour la CI si possible ;
- activer `pg_trgm` et `unaccent` par migration ;
- connexions via le pooler pour les fonctions serverless ;
- vérifier la région UE du projet avant la mise en production.

---

## 7. Modèle de données (aperçu)

| Table | Rôle |
|---|---|
| `countries` | Pays : code, monnaie, taux de TVA, format de plaque, langue par défaut, actif |
| `languages` | Langues actives, sens d'écriture (ltr/rtl) |
| `settings` | Paramètres globaux et par pays (délais, plafonds, nombre de garages max…) |
| `vehicle_makes`, `vehicle_models`, `vehicle_generations`, `vehicle_variants` | Marques, modèles, générations (années), versions connues (énergie, cylindrée, puissance) ; chaque ligne garde sa source et son identifiant externe |
| `data_sources` | Sources des données externes : licence, adresse, date de mise à jour (mention obligatoire) |
| `vehicle_search_entries` | Index de recherche des véhicules (texte normalisé par modèle et génération), reconstruit à chaque import |
| `vehicle_energy_terms` | Mots désignant une énergie dans la recherche (« diesel », « dCi », « ديزل »…) |
| `repair_systems`, `repair_items`, `symptoms` | Catalogue à 3 niveaux |
| `symptom_items` | Liens symptôme → pièces probables |
| `catalog_translations` | Libellés traduits (entité, langue, texte) |
| `catalog_synonyms` | Synonymes par langue |
| `item_vehicle_rules`, `symptom_vehicle_rules` | Règles de filtrage : énergies auxquelles la pièce ou le symptôme s'applique (aucune règle = toutes ; ex. pas de vidange pour électrique) |
| `garages` | Garage : SIRET (identifiant du registre, unique par pays), codes d'activité, date de vérification, motifs de vérification, adresse, coordonnées GPS et leur origine (géocodage ou registre), adresse de la page publique, **rayon d'intervention (km)**, e-mail, langue, pays, version des conditions acceptées, statut (`validated`, `pending_review`, `rejected`, `suspended`) |
| `garage_login_tokens`, `garage_sessions` | Liens de connexion (empreinte du jeton, expiration, date d'utilisation) et sessions des garages (empreinte du jeton, expiration) |
| `company_lookups` | Cache des réponses du registre des entreprises (pays, SIRET, établissement ou « inconnu », date) |
| `garage_languages` | Langues parlées dans le garage (codes ISO 639-1) |
| `garage_hours`, `garage_services` | Horaires (jour ISO, une ou deux plages) et prestations proposées (pièces / prestations du catalogue) |
| `geocode_lookups` | Cache du géocodage des adresses (adresse normalisée, coordonnées et score ou « introuvable », date) |
| `customers` | Automobiliste : contact, langue (minimum de données) |
| `requests` | Demande : véhicule, plaque (chiffrée), statut, langue, ville, dates, empreinte du jeton d'accès, garage choisi depuis sa page publique |
| `rate_limit_hits` | Limites anti-abus : action, empreinte HMAC de l'IP, date (purgé à la fin de la fenêtre) |
| `request_items` | Pannes du catalogue sélectionnées |
| `request_media` | Photos et audio (références au stockage objet) |
| `request_ai_analysis` | Transcription, traduction, propositions, confiance, coût, version du prompt |
| `request_recipients` | Garages destinataires et statut par garage |
| `quotes` | Réponse garage : prix, disponibilité pièces, délai, commentaire |
| `quote_slots` | Créneaux proposés |
| `appointments` | Rendez-vous confirmés, annulations, motifs |
| `catalog_search_entries` | Index de recherche du catalogue (libellés et synonymes normalisés, par langue), reconstruit à chaque import |
| `search_misses` | Recherches sans résultat : texte (masqué), langue, véhicule (marque, modèle, génération, énergie), date, date de traitement |
| `admin_users`, `admin_sessions` | Comptes administrateurs (e-mail, empreinte scrypt du mot de passe) et sessions (empreinte du jeton, expiration) |
| `notifications_log` | Historique des envois |
| `audit_log` | Actions sensibles (admin, suppression de données) |

Aucune donnée Google Maps / Places n'est stockée.

---

## 8. IA — règles de mise en œuvre
- Toutes les consignes (prompts) sont **versionnées dans le dépôt** (`/prompts`), jamais écrites en dur dans le code.
- Chaque analyse enregistre : fournisseur, modèle, version du prompt, coût, durée.
- Sortie structurée validée par un schéma (Zod) ; en cas d'échec → mode dégradé (description originale + traduction simple).
- Nom, téléphone et plaque **ne sont jamais envoyés à l'IA**.
- Plafond de coût par demande et par jour (paramètres).
- Jeu de test de 100 descriptions réelles anonymisées pour mesurer la qualité avant chaque changement de prompt ou de modèle.

---

## 9. Exigences non fonctionnelles

**RGPD**
- Minimisation : seulement ce qui sert à la demande.
- Plaque chiffrée en base, visible uniquement par les garages destinataires.
- Durées de conservation en paramètres (ex. demandes non abouties : 6 mois ; plaque : supprimée 30 jours après le rendez-vous).
- Registre des traitements, politique de confidentialité, mentions sur l'usage de l'IA.
- Hébergement et sous-traitants en UE, ou garanties équivalentes.

**Accessibilité**
- Objectif WCAG 2.1 niveau AA (RGAA en France).
- Gros boutons, contrastes suffisants, parcours en peu d'étapes, compatible lecteurs d'écran, saisie vocale.

**Performance**
- Pages principales utilisables sur mobile 4G ; suggestions de recherche en moins de 300 ms côté serveur.

**Sécurité**
- Secrets uniquement en variables d'environnement.
- Limitation du nombre de demandes par contact et par adresse IP.
- Liens de suivi non devinables et expirants.

**Juridique**
- Conditions d'utilisation et politique de confidentialité relues par un juriste avant lancement.
- Mentions claires : la plateforme ne fait ni diagnostic ni réparation ; le devis engage le garage.

---

## 10. Indicateurs et seuils de décision

| Indicateur | Mesure |
|---|---|
| Garages actifs | Ont répondu à au moins 1 demande sur 30 jours |
| Demandes | Nombre par semaine, par langue, par canal (plateforme / page garage) |
| Taux de réponse | Demandes ayant au moins un devis |
| Délai de réponse | Médiane entre envoi et premier devis |
| Taux de rendez-vous | Demandes aboutissant à un rendez-vous |
| Annulations | Par garage et par motif |
| Recherches sans résultat | Volume et thèmes |
| Coût IA et SMS | Par demande |

**Seuils (3 mois après le lancement à Angers) :**
- **Arrêt** : moins de 5 garages actifs ou moins de 30 demandes.
- **Feu vert** : au moins 10 garages actifs et au moins 30 % des demandes avec un devis en moins de 24 h.

**Condition avant de coder la mise en relation (F4 à F6) :** au moins 5 garages engagés.

---

## 11. Ordre de développement

1. Socle : dépôt, CI, Neon, migrations, i18n (dont RTL), configuration pays/paramètres.
2. F1 Identification du véhicule + données de base.
3. F2 Catalogue et recherche (avec tests de tolérance aux fautes et synonymes).
4. F8 Page garage + inscription garage.
5. F3 Description libre IA (texte, puis voix, puis photo).
6. F4 → F6 Demande, réponse, rendez-vous.
7. F7 Notifications.
8. F9 Administration et indicateurs.
9. Accessibilité, RGPD, relecture juridique, lancement.

---

## 12. Points à valider avant le développement
- Fournisseur IA (prix, hébergement UE, conditions sur les données).
- Fournisseur SMS et coût par message.
- Stockage objet UE pour les photos et l'audio.
- Région UE du projet Neon et extensions disponibles.
- ~~Liste initiale des véhicules (source et licence).~~ **Décidé (décembre 2026)** :
  - **Wikidata** (CC0) pour les marques, modèles et générations, limité aux 40 marques les plus vendues en France (rangs 1 à 20 : immatriculations 2025, PFA ; rangs 21 à 40 : complément à valider) ;
  - **ADEME Car Labelling** (Licence Ouverte v2.0, Etalab) en complément pour les versions des modèles récents, avec mention de la source et de la date de mise à jour ;
  - import reproductible versionné dans `/scripts/vehicles` (`vehicles:fetch` → instantané `snapshot.json` → `vehicles:import`), qui écrit en base et jamais dans le code ; règles de nettoyage dans `curation.json` ;
  - limite connue : Wikidata n'a pas de dates pour la plupart des modèles, la liste contient donc des modèles anciens ; à masquer progressivement via l'administration (F9) et `curation.json`.
  - **Option payante pour plus tard** : cars-data.com (licence d'affichage public) ou Auto-Data.net, pour des motorisations détaillées et des données plus complètes.
- Hébergeur à choisir avant le lancement (Vercel région Francfort, Scaleway ou Clever Cloud), en vérifiant comment il transmet la vraie adresse IP. Le nom de l'en-tête lu est paramétrable (`CLIENT_IP_HEADER`) ; il doit être un en-tête que l'hébergeur écrase lui-même, sinon la limite par IP peut être contournée.
- Relecture juridique des conditions d'utilisation.
