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

1. S'inscrit : saisit son **SIRET** → nom, adresse et code d'activité remplis automatiquement (API publique Recherche d'entreprises) ; puis e-mail, téléphone, langue, horaires, prestations proposées, type (généraliste ou spécialiste) et domaines, énergies et véhicules acceptés, marques de spécialité, certifications, langues parlées et **rayon d'intervention** (voir F8).
2. Reçoit sa page publique gratuite et son lien/QR code à partager (fiche Google, site, WhatsApp).
3. Reçoit une demande (e-mail + SMS) avec une fiche claire dans sa langue.
4. Répond : prix ferme TTC, pièces disponibles (oui / non / délai), 1 à 3 créneaux, commentaire.
5. Peut refuser une demande avec un motif.
6. Voit le rendez-vous confirmé.

---

## 5. Fonctionnalités détaillées

### F1 — Identification du véhicule
- Sélection en cascade : **marque → modèle → génération/année → motorisation** (énergie, cylindrée, puissance).
  - Marque et modèle : **champs à saisie avec suggestions** (motif « combobox » accessible : flèches, Entrée, Échap, nombre de suggestions annoncé), sans accents ni casse requis (« citroen » trouve « Citroën ») ; sans JavaScript, le nom tapé est retrouvé par le serveur.
  - Chaque choix **s'applique aussitôt**, sans bouton « Mettre à jour » ; sans JavaScript, le seul bouton de la page fait avancer la sélection.
- Barre de recherche : « clio 4 diesel » doit proposer les bonnes motorisations.
  - Tolérante aux accents et aux fautes de frappe (similarité de trigrammes) ; chiffres romains et arabes équivalents (« Clio IV » = « clio 4 »).
  - L'énergie est reconnue dans la requête, y compris par les codes moteur courants (« dCi », « TDI », « PureTech »…) et dans les langues actives ; liste en base.
  - Chaque suggestion pré-remplit la sélection en cascade (marque, modèle, génération, énergie), que l'automobiliste peut compléter ou corriger.
  - Fonctionne sans JavaScript ; avec JavaScript, suggestions en direct.
- **Catégorie de véhicule**, enregistrée avec la demande (`requests.vehicle_type`) et utilisée en F4 :
  - catégories **sans chevauchement**, une par genre de la carte grise (case J.1) : voiture (VP, SUV et 4x4 compris), utilitaire léger (CTTE, 3,5 t au plus), camping-car (VASP) ; « 4x4 » n'est plus une catégorie (décembre 2026 : demandes et profils de garage existants rattachés à « voiture ») ;
  - liste et ordre en paramètre (`vehicle.types`), la première présélectionnée ; chaque catégorie a un libellé et une définition dans chaque langue active (vérifié par les tests).
- Champ **plaque d'immatriculation facultatif** :
  - transmis tel quel au garage, **non décodé** ;
  - format validé selon le pays (règle en configuration) ; un exemple au format du pays est affiché (aide et champ), tiré de la fiche du pays (`countries.plate_example`, vérifié contre `plate_pattern`) ;
  - chiffrée avant l'écriture en base, avec l'identifiant de la clé (changement de clé possible sans perte) ; jamais réaffichée à l'automobiliste après saisie (seule sa présence est indiquée) ;
  - donnée personnelle : visible uniquement par les garages destinataires, supprimée selon la durée de conservation (§9).
- **Motorisation simplifiée** : énergie obligatoire (essence, diesel, hybride, électrique, GPL), cylindrée et puissance facultatives. Quand des versions précises sont connues (source ADEME), l'automobiliste peut en choisir une, ce qui renseigne cylindrée et puissance. Cylindrée et puissance saisies à la main : entre des bornes réalistes, en paramètres (`vehicle.displacement_cc_range`, `vehicle.power_hp_range`) ; hors bornes, la valeur est signalée sous le champ et **n'est jamais enregistrée** (le navigateur refuse l'envoi ; sans JavaScript, le serveur renvoie à la page avec l'erreur). Les valeurs hors bornes enregistrées avant cette règle ont été effacées (migration 0023). Les deux champs sont alignés côte à côte quand la largeur le permet ; les énergies sont présentées en grille régulière.
- **Présentation** : étape 1 sur 4 du parcours (voir F4). En-tête avec retour et progression, titre, puis, une fois le véhicule choisi, son récapitulatif avec **« Changer de véhicule »**, qui réunit la recherche d'un autre véhicule et la sélection pas à pas, **replié par défaut** (ouvert seulement si une valeur est à corriger), la catégorie et la plaque, et **un seul bouton d'action « Continuer ma demande »**. Sans JavaScript, un véhicule tout juste complété réaffiche la page avec la catégorie et la plaque avant de créer la demande. Titres dans l'ordre (un seul h1, aucun niveau sauté). Changer de langue conserve la sélection.
- La génération est facultative : choix « Je ne sais pas » possible.
- Catalogue des véhicules stocké en base, jamais dans le code. Import reproductible depuis Wikidata et ADEME (voir §12) ; les sources et leurs licences sont mentionnées sur une page « Sources des données » (`/sources`), liée depuis le pied de chaque page.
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
- Similarité de trigrammes (`pg_trgm`) dans les deux sens : la requête dans le terme (fautes de frappe) et le terme dans la requête (phrase en langage courant : « la voiture tire à gauche » trouve « tire à gauche »). Un symptôme apporte ses pièces probables.
- **Mots vides** (paramètre `search.stop_words`, par langue : « ça », « quand », « je »…) retirés de la requête et des termes de l'index avant la comparaison, après normalisation : « ça grince quand je freine » cherche « grince freine ». Retirés à la volée côté base (pas de réindexation quand la liste change) ; une requête faite seulement de mots vides n'est pas lancée.
- **Thèmes** : le nom d'un système et ses synonymes (catalogue) sont cherchés aussi ; un thème trouvé est rendu à part, comme un raccourci qui ouvre le thème. Quand c'est un synonyme qui correspond, il est indiqué (« trouvé avec « frein qui grince » »).
- Seuls les résultats proches du meilleur score sont gardés, ce score étant calculé sur tout le catalogue avant le filtrage par véhicule. Tous les seuils sont en paramètres (`search.catalog_*`, `search.min_query_length`, `search.max_query_length`).
- Suggestions pendant la frappe (sans enregistrement) ; une recherche **validée** sans résultat est enregistrée dans `search_misses` (texte, texte normalisé, langue, marque, modèle, génération, énergie, date ; aucun lien vers la demande), avec une limite par adresse IP (`search.miss_limit_*`). Avant l'enregistrement, ce qui ressemble à un e-mail, un numéro de téléphone ou une plaque (format du pays) est remplacé par `[email]`, `[phone]`, `[plate]`. Conservation : 90 jours (paramètre, tâche planifiée en S18).

**Catalogue et administration (S7) :**
- `catalog.json` v2 : 10 systèmes, 188 pièces / prestations, 125 symptômes (313 entrées), libellés et synonymes dans les 4 langues (relecture native pt / ar prévue en S19).
- `catalog.json` v3 (étape « panne » d'après la maquette) : ordre des systèmes = ordre des tuiles ; chaque système a une **icône** (nom parmi `lib/catalog/icons.ts`, colonne `repair_systems.icon`), **3 exemples** par langue affichés sur sa tuile (`catalog_translations.examples`) et des synonymes ; un symptôme peut être **urgent** (`symptoms.urgent`, badge « Urgent » ; modifiable dans l'administration et réécrit par `catalog:export`). Nouveau symptôme « Préparer le contrôle technique ». 132 symptômes.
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
- **Les photos ne sont jamais envoyées à l'IA**, seulement au garage (décision du 14/12/2026, §12). L'IA n'analyse que le texte saisi et la transcription du message vocal. Il faut donc un texte ou un message vocal : des photos seules ne suffisent pas.

**Garde-fous obligatoires :**
- tout résultat IA est affiché comme **« estimation indicative »**, jamais comme un diagnostic ;
- le **prix ferme vient toujours du garage** ;
- pour les systèmes de sécurité (freinage, direction, pneus), message d'alerte : « ne roulez pas si… » ;
- la description originale est toujours conservée et transmise au garage à côté de la traduction ;
- coût IA plafonné par demande (paramètre).

**Mise en œuvre — texte (S11, décembre 2026) :**
- Page `/request/<jeton>/describe`, accessible depuis le catalogue (« Décrire ma panne ») et depuis la demande. Longueur minimale et maximale, nombre d'analyses par demande et limite par adresse IP : paramètres `ai.*`.
- Le texte est **toujours** nettoyé avant l'appel (e-mails, téléphones, plaques selon le format du pays → `[email]`, `[phone]`, `[plate]`). Seule cette version nettoyée est envoyée à l'IA, enregistrée et montrée au garage.
- Un seul appel (prompt `issue-analysis`, version fixée par `ai.prompt_versions`). Le catalogue filtré selon l'énergie du véhicule est fourni dans la langue du garage, qui est la langue par défaut du pays. La réponse est validée par Zod : langue détectée, traduction pour le garage, propositions, fiche garage, estimation indicative.
- Propositions : clés inconnues écartées, confiance minimale `ai.min_confidence`, au plus `ai.max_proposals`. Sans proposition, la demande est « à préciser ». Si la réponse est invalide ou l'IA indisponible, c'est le **mode dégradé** : description nettoyée et traduction simple si possible.
- L'automobiliste coche ou décoche les propositions, puis valide. Les clés retenues sont enregistrées avec l'analyse.
- Alerte « ne roulez pas si… » quand une proposition déclenche un thème du paramètre `safety.alerts` (voir S12).
- Chaque analyse (table `request_ai_analyses`) enregistre fournisseur, modèle, prompt et version, jetons, coût (tarifs `ai.model_prices`) et durée.
- Adaptateurs : factice (`AI_ADAPTER=fake`, développement et CI) et Vertex AI (`AI_ADAPTER=vertex`, codé mais pas encore activé : compte Google Cloud à créer). Voix et photos : S12.

**Mise en œuvre — voix et photos (S12, décembre 2026) :**
- Message vocal : enregistré dans le navigateur, avec arrêt automatique à `media.voice_max_seconds` (60 s) et un débit calculé pour rester sous `media.voice_max_bytes`. On peut aussi choisir un fichier audio : sa durée est contrôlée dans le navigateur, sa taille et son type réel sur le serveur. Consigne affichée : ne dire ni son nom, ni son numéro, ni sa plaque.
- Transcription : appel séparé (prompt `transcription` v2, qui remplace aussi les données personnelles par `[phone]`, `[email]`, `[plate]` ou `[name]`). La transcription est ensuite nettoyée par le même filtre que le texte, puis analysée avec le texte saisi. Si la transcription échoue, le message reste joint au garage et l'analyse se fait sur le reste.
- Photos : au plus `media.photos_max` (3).
  - Dans le navigateur, elles sont réduites à `media.photo_max_dimension` en JPEG, ce qui garde l'envoi léger.
  - Sur le serveur, chaque photo est contrôlée (`media.photo_max_bytes`, type réel lu dans le contenu), puis **réencodée avant tout stockage**. Les photos ne sont jamais envoyées à l'IA (§12) : un test unitaire passe par le vrai service avec texte, message vocal et 3 photos, et vérifie que l'adaptateur IA ne reçoit aucune image. Le réencodage supprime toutes les métadonnées : EXIF (dont la position GPS, l'appareil et la date), XMP, IPTC et profil ICC. L'orientation est appliquée aux pixels avant suppression. Un test unitaire et un test e2e vérifient l'absence de ces données.
- **Consigne de cadrage** affichée au-dessus du choix des photos : photographier la panne de près, sans la plaque d'immatriculation ni personne.
- **Floutage automatique des plaques : évalué, non retenu.** Aucune solution gratuite, exécutable sur notre serveur et fiable n'a été trouvée (évaluation du 14/12/2026) :
  - le meilleur détecteur libre publié (open-image-models, YOLOv9, licence MIT) annonce un rappel de 0,917, soit environ une plaque sur douze non floutée, sans validation publiée sur les plaques européennes ;
  - la licence est ambiguë : poids sous MIT, mais architecture YOLOv9 de référence sous GPL-3.0 ;
  - le détecteur européen EULPR est sous une licence « MIT modifiée » avec la mention « All Rights Reserved » ;
  - il faudrait un moteur ONNX natif sur un hébergement sans serveur.
  - Un floutage qui oublie des plaques donnerait une fausse garantie. Décision (§12) : pas de floutage, consigne de cadrage pour le garage, et **aucune photo envoyée à l'IA**.
- Prompt `issue-analysis` v3 (en service) : il annonce la transcription du message vocal et ne mentionne aucune photo. La v2, qui prévoyait des photos, reste dans le dépôt mais n'est plus utilisée.
- Fichiers dans le stockage objet (`/lib/storage`), sous la clé `requests/<id>/<photo|audio>/<uuid>`, sans donnée personnelle ni nom d'origine. Ils sont référencés dans `request_media` et servis à l'automobiliste par une route protégée par le jeton de la demande (sans cache partagé). Adaptateurs :
  - `memory` par défaut (développement et CI) ;
  - `neon` (stockage objet de Neon, compatible S3, signature SigV4, adressage par chemin, liens présignés de 7 jours au plus), activé par `STORAGE_ADAPTER=neon`. Compartiment déclaré dans `neon.ts` (un par branche Neon) ; nom : `NEON_STORAGE_BUCKET`, sinon le paramètre `media.storage_bucket`. Accès : variables `NEON_STORAGE_*`, ou à défaut les variables `AWS_*` écrites par `neon deploy`.
- **Alertes de sécurité** par thème (paramètre `safety.alerts`) :
  - les thèmes sont le freinage (tout le système), la direction (crémaillère, assistance, rotules, symptômes de direction) et les pneus (pneus, crevaison, jantes, symptômes de pneus) ;
  - chaque thème a son propre message ;
  - les alertes s'affichent dans le résultat de l'analyse et dans le catalogue (en tête du thème ouvert, pour ses symptômes et ses pièces).

### F4 — Demande de devis
- Contenu : véhicule, plaque (si fournie), panne(s) catalogue et/ou fiche IA, photos, description originale + traduction, ville, disponibilités souhaitées, contact.
- Envoi à **1 à 3 garages** choisis (nombre maximal en paramètre).
- **Garages proposés** : garages validés et actifs, au **profil complet** (F8), dont le **rayon d'intervention couvre la position du client** (distance calculée depuis les coordonnées GPS du garage), **compatibles** avec le véhicule et qui **couvrent au moins une des pannes** demandées. Les garages parlant la langue du client sont signalés.
  - **Compatibilité** : un garage ne reçoit que les demandes dont l'énergie et le type de véhicule figurent dans ses listes acceptées (profil F8). Profil jamais enregistré : rien n'est accepté, le garage n'est jamais proposé ; demande antérieure sans type de véhicule : pas de filtre sur le type.
  - **Domaines de spécialité** : chaque domaine (paramètre `garage.specialties`) regroupe des entrées du catalogue F2 : tout un système (`system:<clé>`), une pièce (`item:<clé>`) ou un symptôme (`symptom:<clé>`). Une panne relève d'un domaine si elle-même, son système, l'une de ses pièces probables (symptôme) ou le système de celles-ci y figure.
  - **Couverture d'une panne** : le garage propose la pièce, ou l'une des pièces probables du symptôme, **et** il est généraliste, ou spécialiste d'un des domaines dont relève la panne. Un spécialiste ne reçoit donc jamais une demande hors de ses domaines, même s'il a coché la prestation (ex. une demande de carrosserie n'est jamais proposée à un spécialiste de l'injection). Panne « à préciser » (non classée) : généralistes seulement.
  - **Demande à plusieurs pannes** : un garage est proposé s'il couvre au moins une panne ; la liste et sa réponse (F5) indiquent ce qu'il couvre (« couvre 1 sur 2 »).
  - **Tri** : d'abord les spécialistes d'un domaine demandé, puis le nombre de pannes couvertes, puis les garages dont la marque du véhicule est une marque de spécialité (sans exclure les autres), puis la distance.
  - **Mise en œuvre** : moteur de sélection en fonctions pures (`lib/garages/matching.ts`, testé) et chargement depuis la base (`lib/garages/candidates.ts`), branchés sur l'écran de choix des garages.
- **Présentation commune du parcours** (véhicule, pannes, description, lieu, garages, coordonnées, page de la demande) :
  - progression **« Étape n sur 4 »** et barre sur chaque page : 1 Véhicule (F1), 2 Pannes, 3 Garages (le lieu en fait partie : il sert à les trouver), 4 Coordonnées ;
  - **ordinateur (≥ 1024 px)** : contenu centré, formulaire à gauche, **résumé de la demande à droite** (à gauche en arabe) : véhicule, étape en cours, état de chaque étape (fait, en cours, à faire, avec ce qui est déjà renseigné) et étapes restantes ; le bouton principal est **à la fin du formulaire** ;
  - **mobile** : une colonne, sans résumé (l'en-tête et la page de la demande donnent ces informations) ; le bouton principal est dans une **barre fixée en bas de l'écran**, qui ne cache jamais de contenu (un champ qui reçoit le focus défile au-dessus d'elle) ;
  - vérifié par des captures à 320, 390, 1280 et 1440 px, sur chaque étape et dans les 4 langues (`tests/e2e/layout.spec.ts`).
- **Parcours (S14)**, depuis la page de la demande (lien personnel) ; chaque étape n'est accessible que si les précédentes sont faites, et une demande envoyée ne se modifie plus :
  1. **Pannes** (au plus `request.max_issues`) ; les propositions de l'IA confirmées s'y ajoutent ; une description analysée sans entrée du catalogue devient une panne « à préciser ». Présentation de l'étape (maquette : accueil, thème ouvert, recherche), de haut en bas :
     - **en-tête** : retour à la demande, « Étape 2 sur 4 · Pannes » et barre de progression, titre, véhicule (marque, génération, version, énergie) ; pas de lien « Modifier » tant qu'aucun écran ne permet de changer le véhicule d'une demande ;
     - **recherche** en direct (libellés, synonymes, noms des thèmes ; accents et mots vides ignorés, 4 langues ; F2) ; un résultat trouvé par un synonyme affiche « trouvé avec « mot » » ; tant que la recherche a une réponse, elle remplace l'accueil ; Entrée enregistre une recherche sans résultat (`search_misses`, action serveur ; formulaire GET sans JavaScript) ;
     - **sélection** : les pannes choisies en étiquettes sous la recherche, retirables d'un appui ; le plafond est annoncé quand il est atteint ;
     - **« Les plus demandés »** : 6 symptômes (`catalog.frequent_symptoms_max`) en pastilles cochables, dans l'ordre du paramètre `catalog.frequent_symptoms`, ceux qui ne conviennent pas au véhicule étant remplacés par les suivants de la liste. *Plus tard* : une liste propre au modèle du véhicule (par exemple un paramètre ou une table par modèle, la liste globale restant la valeur par défaut) pourra être passée à la même fonction (`frequentEntries`, `lib/catalog/picker.ts`) ; non codé ;
     - **thèmes** : les systèmes du catalogue filtré en tuiles sur 2 colonnes (icône, 3 exemples, nombre de pannes choisies ; icône, exemples et ordre viennent du catalogue) — 9 thèmes pour l'essence, le diesel et l'électrique, 10 pour l'hybride ; un appui ouvre le thème **à la place de la grille** (alertes de sécurité, symptômes, puis « Pièces et prestations » repliées) avec « Tous les thèmes » pour revenir ; sans JavaScript, lien `?theme=` ;
     - **cartes** : la carte entière est le `<label>` de sa case (case dans la carte, focus visible sur la carte), badge « Urgent » pour un symptôme urgent du catalogue ;
     - carte **« Je ne trouve pas mon problème »** vers la description libre (texte, voix, photo), toujours visible sous le contenu ; son titre devient « Décrivez-le avec vos mots » quand la recherche ne trouve rien ;
     - bouton **« Continuer · N symptômes »** (fixé en bas de l'écran sur mobile), désactivé tant que rien n'est choisi (actif sans JavaScript : le serveur répond « Cochez au moins une panne »), suivi de « Étape suivante : où se trouve le véhicule ».
  2. **Lieu** : ville ou code postal (géocodage, F8) ou position du navigateur, avec son accord. Seule une position **arrondie** est enregistrée (`request.location_decimals`, 2 décimales ≈ 1 km).
  3. **Garages** : liste des garages proposés (distance, couverture « couvre 1 sur 2 » et pannes couvertes, spécialiste, marque, langue, lien vers la page publique) ; 1 à `request.max_garages` garages cochés ; le garage choisi depuis sa page publique est précoché, ou un message dit pourquoi il ne peut pas recevoir la demande. Changer de pannes ou de lieu efface le choix.
  4. **Coordonnées** : récapitulatif, nom, e-mail et/ou téléphone (format international E.164 ; numéro national complété par l'indicatif du pays `phone.calling_code`), accord WhatsApp (seulement avec un téléphone), disponibilités facultatives (données personnelles masquées), acceptation des conditions (`customer.terms_version`). Avant l'envoi, les garages choisis sont vérifiés de nouveau ; limite d'envois par IP (`request.send_limit_per_ip` sur `request.send_limit_window_minutes`).
  5. **Envoi** : statut `envoyée`, date d'expiration (`request.expiry_hours`), notifications (F7) : `garage.new_request` à chaque garage (lien vers la demande dans son espace, sans les coordonnées du client) et `customer.request_sent` au client (lien de suivi). Page de suivi : statut, dates, garages destinataires et leur statut.
- **Côté garage (S14, lecture seule)** : « Demandes reçues » dans son espace (liste et détail : véhicule, plaque, pannes couvertes ou non, lieu et distance, disponibilités, coordonnées du client). La réponse (F5) arrive en S15.
- Statuts : `brouillon` → `envoyée` → `répondue` → `acceptée` → `rdv_confirmé` / `annulée` / `expirée`. Statut par garage destinataire : `choisi`, `envoyée`, `répondue`, `refusée`, `expirée`.
- Expiration automatique si aucune réponse après un délai (`request.expiry_hours`) : à l'ouverture de la demande, et par la tâche planifiée `POST /api/jobs/expire-requests` (en-tête `Authorization: Bearer <CRON_SECRET>`) ; le client reçoit `customer.request_expired` avec son lien.
- Le jeton d'accès est conservé **chiffré** (même trousseau que la plaque) en plus de son empreinte, pour pouvoir remettre le lien de suivi dans les notifications.

### F5 — Réponse du garage
- Prix ferme TTC (et HT selon le pays), décomposition facultative pièces / main-d'œuvre.
- Pièces : disponibles / à commander (délai en jours) / indisponibles.
- 1 à 3 créneaux proposés.
- Commentaire libre (traduit pour l'automobiliste).
- Refus possible avec motif.
- **Règle anti-annulation** : un créneau ne peut être proposé que si les pièces sont disponibles ou si le délai de commande est compatible avec la date.
- **Mise en œuvre (S15)** — dans l'espace garage, page de la demande reçue (`/garage/requests/<id>`) :
  - le garage voit la fiche de la demande (F3 : description sans données personnelles, transcription, photos servies seulement aux garages destinataires connectés, traduction, symptômes, pièces probables, urgence) ;
  - **devis** : prix ferme TTC (unités mineures de la monnaie du pays, plafond `quote.price_max` contre les fautes de frappe), décomposition pièces / main-d'œuvre facultative (si les deux sont indiquées, leur somme égale le prix), pièces disponibles / à commander (délai en jours, au plus `quote.parts_delay_max_days`) / indisponibles, 1 à `quote.max_slots` créneaux saisis à l'heure locale du pays (fuseau de `countries`), au plus tôt `quote.slot_min_hours_ahead` heures et au plus tard `quote.slot_max_days_ahead` jours après la réponse, commentaire (au plus `quote.comment_max_length` caractères) ;
  - **règle anti-annulation appliquée** : pièces à commander → chaque créneau tombe au plus tôt le jour d'arrivée (aujourd'hui + délai, dans le fuseau du pays) ; pièces indisponibles → aucun devis possible, le garage refuse avec le motif « pièces indisponibles » ;
  - **refus** : motif dans une liste fermée et traduite (pas de disponibilité, hors de nos compétences, pièces indisponibles, trop loin, autre raison) ;
  - une seule réponse par garage, tant que la demande n'a pas expiré ; la première réponse fait passer la demande à « répondue » (elle n'expire plus) ; à l'échéance, les garages qui n'ont pas répondu passent à « expirée ».
- **Traduction du commentaire** : par l'IA (`lib/ai`, données personnelles masquées), de la langue du garage vers celle du client ; fournisseur, modèle, version du prompt, coût et durée enregistrés avec le devis. Même langue : pas de traduction. Échec : le client voit l'original, signalé comme non traduit.
- **Vue du client** (page de suivi) : devis du moins cher au plus cher : garage, couverture, prix TTC (et HT avec le taux de TVA si `quote.show_price_excl_vat` pour le pays), décomposition, pièces, créneaux dans le fuseau du pays, commentaire traduit avec l'original consultable ; refus avec leur motif. Notification `customer.new_quote` (F7). Le choix d'un devis et d'un créneau relève de F6 (S16).

### F6 — Confirmation du rendez-vous
- L'automobiliste choisit une réponse et un créneau.
- Confirmation envoyée aux deux parties, rappel la veille (délai en paramètre).
- Annulation possible des deux côtés avec motif ; les annulations sont comptées par garage (indicateur de fiabilité, non public en V1).
- **Mise en œuvre (S16)** :
  - sur la page de suivi, chaque devis propose ses créneaux encore à venir ; le choix d'un créneau **confirme aussitôt** le rendez-vous (le garage l'a proposé) : demande « rendez-vous confirmé », un seul rendez-vous confirmé par demande ;
  - confirmation au client (`customer.appointment_confirmed` : garage, date et heure dans le fuseau du pays, adresse, lien) et au garage (`garage.appointment_confirmed`) ;
  - **rappel** au client et au garage `appointment.reminder_hours_before` heures avant (24 h), par la tâche planifiée `POST /api/jobs/appointment-reminders` (`CRON_SECRET`), un seul rappel par rendez-vous ;
  - **annulation** avant l'heure, avec un motif d'une liste fermée propre à chaque partie (client : plus disponible, autre solution trouvée, réparation plus nécessaire, autre ; garage : plus disponible, problème de pièces, autre) ; l'autre partie est prévenue avec le motif traduit ;
  - annulation par le client : la demande est annulée ; annulation par le garage : la demande revient à « répondue », le devis de ce garage est retiré et le client choisit un autre devis ;
  - les annulations sont enregistrées par garage et par partie (`appointments`), pour le tableau des indicateurs (F9).

### F7 — Notifications
- E-mail, SMS et WhatsApp, dans la langue de chaque destinataire.
- **Canal par type de notification** : le paramètre `notify.channels` donne, pour chaque type (ex. `customer.new_quote`, `garage.new_request`), les canaux par ordre de préférence.
  - Le premier canal que le destinataire peut recevoir est utilisé ; les suivants servent de secours en cas d'échec.
  - WhatsApp suppose un numéro, l'accord explicite du destinataire et un modèle approuvé (`notify.whatsapp_templates`, langues dans `notify.whatsapp_languages`).
  - Le lien de connexion des garages part toujours par e-mail.
  - **Canaux désactivables** : SMS et WhatsApp peuvent être désactivés par l'exploitant (`NOTIFY_SMS_ADAPTER` / `NOTIFY_WHATSAPP_ADAPTER` = `disabled`), pour ouvrir avant d'avoir les comptes des fournisseurs. Un canal désactivé est toujours sauté. Sans WhatsApp, la case d'accord WhatsApp n'est pas proposée ; sans SMS ni WhatsApp, l'e-mail devient obligatoire à l'étape contact (le téléphone reste facultatif, transmis aux garages choisis). L'e-mail ne peut pas être désactivé.
- **Modèles WhatsApp** : 36 modèles (9 types × 4 langues, catégorie « utility ») versionnés dans `templates/whatsapp/templates.json`.
  - Ils sont contrôlés automatiquement : variables, longueur, aucun terme promotionnel ni émoji, toutes les langues.
  - Ils sont soumis à Meta par `pnpm whatsapp:templates --submit` une fois le compte créé.
  - Un modèle soumis n'est jamais modifié : on crée une nouvelle version (`_v2`).
- **SMS** : nombre de segments calculé avant l'envoi (alphabet GSM : 160 puis 153 caractères ; Unicode, dont l'arabe : 70 puis 67), et plafonné par `notify.sms_max_segments`.
- Modèles de messages en fichiers de traduction, jamais dans le code.
- Événements : nouvelle demande, demande envoyée (client), nouvelle réponse, rendez-vous confirmé, rappel, annulation, expiration.
- **Envoi** (`lib/notify/send.ts`, `lib/notify/deliver.ts`) : message rédigé dans la langue du destinataire (espace de traduction `Notifications`), premier canal joignable puis bascule en cas d'échec ; envoi après la réponse à l'utilisateur. Chaque tentative est journalisée dans `notifications_log` (type, canal, statut, identifiant du fournisseur, code d'erreur), sans adresse ni texte. Les garages n'ayant pas de téléphone en V1, ils sont joints par e-mail.

### F8 — Inscription et page gratuite du garage

**Inscription (objectif : moins de 5 minutes)**
- Saisie du **SIRET** → appel à l'API publique Recherche d'entreprises → remplissage automatique du nom, de l'adresse et du code d'activité (NAF).
- Contrôles automatiques :
  - établissement **actif** ;
  - code NAF dans la liste autorisée (paramètre par pays ; en France : `45.20A` entretien et réparation de véhicules automobiles légers, `45.20B` autres véhicules, et leurs équivalents NAF 2025 `95.31G` et `95.31H`, déjà publiés par le registre).
- Si les deux contrôles passent → garage **validé automatiquement**. Sinon → statut `à_vérifier`, validation manuelle dans l'administration (F9).
- Connexion par lien envoyé par e-mail (pas de mot de passe).
- Profil : horaires, prestations (cases à cocher tirées du catalogue F2), langues parlées, **rayon d'intervention en km** (valeur par défaut et maximum en paramètres).
- **Type de garage** : généraliste, ou spécialiste qui coche ses domaines (au moins un ; liste en paramètre `garage.specialties`) et ne reçoit que les demandes qui en relèvent (F4).
- **Énergies acceptées** (essence, diesel, hybride, électrique, GPL) et **types de véhicules acceptés** (paramètre `vehicle.types`) : au moins un de chaque ; un garage ne reçoit que les demandes compatibles. Rien n'est présélectionné.
- **Profil complet** : type choisi (généraliste ou spécialiste), au moins une énergie, au moins un type de véhicule et au moins une plage d'horaires. Sans profil complet, le garage n'est **jamais proposé** aux automobilistes, sa **page publique n'est pas visible** (404) et « Demander un devis » est impossible ; son tableau de bord affiche « Complétez votre profil pour recevoir des demandes » avec la liste de ce qui manque. Les garages inscrits avant cette règle, sans profil enregistré, sont incomplets (aucune acceptation implicite).
- **Marques de spécialité** (facultatif) : utilisées pour trier les garages proposés, sans exclure les autres.
- **Certifications déclarées** (paramètre `garage.certifications` : habilitation électrique, attestation de capacité fluides frigorigènes) : affichées sur la page publique comme « déclarées par le garage », non vérifiées par la plateforme.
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
  - Page publique `/<langue>/garages/<adresse>` : adresse lisible « nom-ville » fixée à l'inscription (les liens et QR codes restent valables), visible **uniquement pour un garage `validated` au profil complet** (sinon 404). Contenu : adresse, horaires, prestations, type de garage et domaines de spécialité, énergies et véhicules acceptés, marques de spécialité, certifications « déclarées par le garage », langues parlées, zone d'intervention, données structurées schema.org `AutoRepair`, versions linguistiques déclarées (hreflang). Indexable.
  - Partage : lien sans langue (`/garages/<adresse>`), chaque visiteur arrive dans sa langue ; QR code SVG téléchargeable, généré sur le serveur. Copie du lien et partage natif du téléphone si disponible.
  - « Demander un devis » : le garage est retenu (cookie de session, sans donnée personnelle) pendant le parcours F1, affiché avec la possibilité de le retirer, puis enregistré avec la demande (`requests.preferred_garage_id`). Son usage dans l'envoi des demandes est défini en F4.

**Page publique**
- URL publique : nom, adresse, horaires, prestations, langues parlées. Visible seulement quand le profil est complet.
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
- **Vérification manuelle (S17)** : fiche du garage (SIRET, codes d'activité, adresse, origine des informations, motifs de vérification). L'administrateur peut **demander un justificatif** (extrait Kbis ou avis de situation INSEE) : le garage est prévenu par e-mail et l'envoie depuis son tableau de bord (PDF, JPEG ou PNG, type lu dans le contenu et non dans le nom ; photo réencodée sans métadonnées ; taille maximale en paramètre). Le justificatif n'est visible que par un administrateur connecté (jamais mis en cache, ouvert dans un bac à sable). Un PDF doit commencer par `%PDF-` et se terminer par `%%EOF`. Le justificatif est supprimé 90 jours après la décision (paramètre `retention.garage_proof_days_after_review`). Décision : **valider** ou **refuser** avec un motif parmi une liste (entreprise fermée, activité hors réparation automobile, identité non prouvée, justificatif non reçu, autre) ; le garage reçoit un e-mail dans sa langue avec le motif traduit. Date et auteur de la décision enregistrés.
- **Tableau de bord des indicateurs (§10, S17)** : calculé à la demande sur une période glissante choisie parmi celles du paramètre (7, 30, 90 jours par défaut), sans aucune donnée personnelle ; affiche la position par rapport aux seuils d'arrêt et de feu vert (en paramètres).
- **Export du catalogue (S17)** : `pnpm catalog:export --release` rend la main au fichier pour les entrées exportées (`admin_edited_at` effacé).

### F10 — Multilingue
- Langues de départ : français, anglais, arabe, portugais (liste en configuration).
- **Arabe : interface de droite à gauche (RTL)** à prévoir dès le départ.
- Toutes les chaînes d'interface dans des fichiers de traduction.
- **Choix de la langue** dans l'en-tête : menu (icône globe et langue actuelle) qui déplie les langues actives, chacune écrite dans sa propre langue ; utilisable au clavier (Entrée, Échap) et au toucher, et sans JavaScript ; la page et ses paramètres sont conservés.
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
| Fichiers (photos, audio) | Stockage objet compatible S3 hébergé en UE, derrière une interface interne (`/lib/storage`) — choix en annexe A |
| Authentification garages | Lien magique par e-mail (pas de mot de passe en V1) |
| E-mail / SMS / WhatsApp | **Resend** (e-mail, envoi depuis l'Irlande), **WhatsApp Cloud de Meta** (modèles « utility ») et **OVHcloud SMS** (Twilio conservé en secours), derrière une interface interne (`/lib/notify`) ; adaptateur « console » en développement et en test |
| IA | Fournisseur derrière une interface interne (`/lib/ai` : transcription, traduction, vision, structuration) — remplaçable ; choix en annexe A |
| Hébergement | Région UE |

**Neon — points à respecter :**
- utiliser une **branche Neon par environnement** (production, préproduction) et des branches éphémères pour la CI si possible ;
- activer `pg_trgm` et `unaccent` par migration ;
- connexions via le pooler pour les fonctions serverless ;
- vérifier la région UE du projet avant la mise en production.

**E-mail — Resend** (vérifié le 14 décembre 2026 sur resend.com : documentation, tarifs, DPA, sous-traitants)
- **Région** : l'envoi depuis l'Irlande (`eu-west-1`) est disponible sur toutes les offres, gratuite comprise. Elle se choisit à l'ajout du domaine ; en changer impose de supprimer puis de recréer le domaine.
- **Limite importante** : la région ne règle que le lieu d'envoi. Les données du compte (métadonnées des e-mails, journaux, historique de l'API) sont **stockées aux États-Unis**, quelle que soit la région. Tous les sous-traitants listés sont américains (AWS pour l'envoi).
- **DPA** : il s'applique dès l'acceptation des conditions, sans signature séparée. Il contient les clauses contractuelles types de l'UE (décision 2021/914 ; modules 2 et 3), et Resend est certifié au Data Privacy Framework UE–États-Unis. Les sous-traitants sont annoncés 14 jours à l'avance, et les données sont supprimées dans les 90 jours après la fin du compte.
- **Prix** :
  - offre gratuite à 0 $ : 3 000 e-mails par mois, **100 par jour**, 3 domaines, journaux conservés 30 jours ;
  - offre Pro à 20 $ par mois : 50 000 e-mails, sans limite journalière, puis 0,90 $ les 1 000 e-mails supplémentaires.
  - L'offre gratuite suffit pour le développement et les essais ; l'offre Pro sera nécessaire au lancement, car 100 e-mails par jour sont vite atteints (3 garages par demande).
- **API** :
  - `POST https://api.resend.com/emails`, clé en `Bearer`, `User-Agent` obligatoire ;
  - clé d'idempotence (256 caractères au plus, valable 24 h) ;
  - 10 requêtes par seconde par équipe, puis erreur 429 avec `Retry-After`.
- **Réglages DNS** (à faire sur le domaine d'envoi ; Resend recommande un sous-domaine, ex. `notif.exemple.fr`) :
  - **SPF** : enregistrement TXT sur le sous-domaine de retour (`send` par défaut, ex. `send.notif.exemple.fr`), valeur `v=spf1 include:amazonses.com ~all` ;
  - **MX** du même sous-domaine de retour : `feedback-smtp.eu-west-1.amazonses.com`, priorité 10 (retours et rebonds) ;
  - **DKIM** : enregistrement TXT `resend._domainkey` (ex. `resend._domainkey.notif.exemple.fr`), avec la clé publique donnée par Resend ;
  - Resend indique que les domaines créés après août 2026 peuvent recevoir des enregistrements CNAME à la place : recopier exactement ce qu'affiche le tableau de bord ;
  - le nom du sous-domaine de retour est fixé à la création et ne peut plus changer. La vérification prend souvent 15 minutes ; la propagation DNS, jusqu'à 72 h ;
  - **DMARC** : TXT `_dmarc.exemple.fr`, d'abord `v=DMARC1; p=none; rua=mailto:<adresse de rapports>;`, puis `p=quarantine`, puis `p=reject` quand les rapports sont propres. SPF et DKIM doivent passer avant (c'est le cas d'un domaine vérifié).

**SMS — Twilio** (vérifié le 14 décembre 2026 sur twilio.com : règles pour la France, tarifs, DPA, région IE1). **Jugé trop cher** : son adaptateur est conservé, mais OVHcloud est retenu (comparatif ci-dessous). Les règles d'envoi en France ci-dessous viennent des opérateurs et valent pour tous les fournisseurs.
- **Prix France** : **0,0798 $ par SMS** sortant, quel que soit l'opérateur (Orange, SFR, Bouygues, Free…), par segment de 160 caractères (70 en Unicode : arabe, emoji).
  - Les messages en échec sont facturés 0,001 $. L'expéditeur alphanumérique est gratuit, sans abonnement mensuel.
  - Des frais d'opérateur peuvent s'ajouter.
- **Règles d'envoi en France** :
  - **expéditeur alphanumérique obligatoire** pour les SMS d'entreprise ; les numéros internationaux ne sont pas acceptés par les opérateurs français ;
  - pas d'enregistrement préalable demandé par les opérateurs ;
  - **aucun caractère spécial** (risque de non-distribution et d'amendes), 11 caractères au plus ;
  - pas de nom générique (« SMS », « Info », « Verify », « Support »…) ; une lettre d'autorisation peut être exigée pour certains noms sensibles ;
  - l'expéditeur alphanumérique est à sens unique : le destinataire ne peut pas répondre, le SMS renvoie donc vers un lien ;
  - chez NRJ Mobile et Truphone, l'expéditeur est remplacé par un numéro court aléatoire ;
  - **horaires** : les SMS **commerciaux** ne partent que du lundi au samedi, de 8 h à 21 h 30, hors jours fériés. Les SMS **transactionnels** (nos notifications de demande, réponse, rendez-vous, rappel) en sont exemptés ;
  - consentement du destinataire, mention STOP (ou lien de désinscription) pour tout message commercial. Respect du code de conduite AF2M ;
  - contenus interdits (adultes, substances contrôlées) ; liens sur notre propre domaine plutôt que des raccourcisseurs, filtrés par les agrégateurs.
- **Région Irlande (IE1)** :
  - ouverte à tout client. Le texte et le numéro du destinataire y sont traités et stockés jusqu'à la remise aux opérateurs ;
  - le support (« follow-the-sun ») peut y accéder depuis l'extérieur de l'UE, et les opérateurs peuvent traiter les données hors UE ;
  - clés d'API propres à la région ; API `https://api.dublin.ie1.twilio.com`.
- **DPA** : il fait partie du contrat et contient les clauses contractuelles types de l'UE. Twilio dispose de règles d'entreprise contraignantes (BCR).
- **Ordre de grandeur** : 2 SMS par demande et 500 demandes par mois donnent 1 000 SMS, soit environ 80 $ par mois chez Twilio. **Le SMS est le premier coût variable**, d'où le comparatif suivant.

**SMS et WhatsApp — comparatif pour environ 1 000 messages par mois** (pages officielles lues le 14 décembre 2026 ; prix hors taxes)

| Option | Prix unitaire en France | 1 000 messages / mois | Frais fixes | Hébergement des données | DPA |
|---|---|---|---|---|---|
| **WhatsApp Cloud (Meta), modèle « utility »** | **≈ 0,0248 €** par message remis, quelle que soit sa longueur (grille Meta en euros au 1er octobre 2026, relevée chez plusieurs revendeurs ; le fichier de Meta n'a pas pu être lu) | **≈ 25 €** | Aucun (Meta en direct, sans intermédiaire) | Meta (société américaine). Stockage local UE possible (Allemagne) ; traitement « en cours » possiblement hors UE (60 min au plus) ; carnet de contacts chez Meta | Conditions de traitement WhatsApp Business : Meta sous-traitant ; transferts par avenant (WhatsApp Ireland) |
| **OVHcloud SMS** | **0,058 €** (pack de 1 000 SMS à 58 €, 100 SMS à 6 €, 10 000 à 540 €) ; 1 crédit = 1 SMS de 160 caractères en France métropolitaine | **58 €** | Aucun (packs prépayés, sans abonnement ; 20 crédits offerts) | OVHcloud, société française, cloud européen (centre de données de la plateforme SMS non indiqué sur les pages lues) | Inclus dans le contrat OVHcloud (version française non lue : à confirmer à la commande) |
| Octopush | 0,061 € (pack de 1 000 à 61 €) ; abonnement 9 € par mois + 0,045 € par SMS, engagement de 12 mois | 61 € (pack) ou 54 € (abonnement) | Abonnement : oui, **écarté** (forfait et engagement) | « Vos données restent en France » | Annexe aux CGS (art. 12.2) ; modèle incomplet sur la page |
| SMSFactor | 0,066 € (pack de 1 000 à 66 €, crédits valables 1 an) | 66 € | Aucun | Non indiqué | Non trouvé |
| Twilio | 0,0798 $ | ≈ 80 $ | Aucun | Irlande (IE1) | CCT + BCR |

- **Arabe et longueur** : un SMS en arabe passe en Unicode (70 caractères pour un segment, puis 67 par segment). Un message de 120 caractères en arabe coûte donc 2 SMS (0,116 € chez OVHcloud), contre un seul message WhatsApp (≈ 0,025 €). Le nombre de segments est calculé avant l'envoi (`countSmsSegments`) et plafonné par le paramètre `notify.sms_max_segments` : au-delà, le canal suivant prend le relais.
- **OVHcloud SMS — API** (vérifiée sur la description officielle `eu.api.ovh.com/1.0/sms.json` et le client officiel) :
  - `POST /sms/{service}/jobs` avec `message`, `receivers`, `sender`, `noStopClause` (permis pour un message non publicitaire) ;
  - signature SHA-1 des clés d'application et de consommateur ;
  - l'expéditeur alphanumérique est déclaré par `POST /sms/{service}/senders` puis validé par un modérateur d'OVHcloud.
- **Octopush et SMSFactor** :
  - API simples (clé en en-tête), mode simulation, expéditeur de 3 à 11 caractères ;
  - SMSFactor exige en France l'enregistrement de l'expéditeur, des liens et du contenu, et ajoute la mention STOP ;
  - plus chers qu'OVHcloud à ce volume.
- **WhatsApp — conditions** (developers.facebook.com, lu le 14 décembre 2026) :
  - facturation par message remis, depuis juillet 2025 ; monnaie (EUR) choisie à la création du compte, non modifiable ;
  - **depuis le 1er octobre 2026**, un modèle « utility » envoyé dans une conversation ouverte par le client est facturé, alors qu'il était gratuit auparavant. Les 1 000 premiers messages de service par mois restent gratuits ;
  - **accord explicite du destinataire obligatoire** pour recevoir des messages WhatsApp : une case à cocher à l'étape contact (F4), enregistrée avec la demande ;
  - hors conversation ouverte par le client, seuls des **modèles approuvés** peuvent être envoyés ;
  - validation automatique à la création, jusqu'à 24 h. Un modèle « utility » doit être non promotionnel, et propre à la demande ou indispensable au client ;
  - Meta peut reclasser un modèle en « marketing » (prévenu un jour avant), donc plus cher ; un abus répété peut suspendre les modèles ;
  - **un modèle par langue** : 9 types × 4 langues = 36 modèles, sous la limite de 250 d'un compte non vérifié ;
  - nouveau compte limité à **250 destinataires distincts par 24 h** (hors conversations ouvertes), puis 2 000 après la vérification de l'entreprise ;
  - le destinataire doit avoir WhatsApp : SMS ou e-mail en secours.
- **Recommandation** :
  - **WhatsApp en premier** pour les automobilistes qui l'acceptent : c'est 2,3 fois moins cher qu'un SMS d'OVHcloud, 4,7 fois pour un message arabe de 2 segments ;
  - **OVHcloud SMS en secours** : c'est le SMS le moins cher sans forfait, d'une société française ;
  - l'e-mail, gratuit, pour le reste.
  - Exemple pour 1 000 messages par mois, dont 70 % par WhatsApp : 700 × 0,0248 € + 300 × 0,058 € ≈ **35 € HT par mois**, contre environ 80 $ en tout-Twilio.
  - À confirmer à l'ouverture des comptes : la grille de prix de Meta en euros, le DPA français d'OVHcloud et le délai de validation de l'expéditeur.

**Interfaces (S10)** :
- `/lib/notify` : `sendEmail`, `sendSms` et `sendWhatsApp`.
  - Adaptateurs : `console` (développement et tests), `resend` (e-mail), `ovh` et `twilio` (SMS), `meta` (WhatsApp).
  - Ils sont choisis par les variables `NOTIFY_EMAIL_ADAPTER`, `NOTIFY_SMS_ADAPTER` et `NOTIFY_WHATSAPP_ADAPTER`.
  - Aucun destinataire en clair dans les journaux ni dans les erreurs.
- `/lib/ai` : transcription, traduction, sortie structurée (validée par un schéma Zod, sinon mode dégradé), coût et traçabilité de chaque appel. Le texte envoyé à l'IA passe obligatoirement par le masquage des données personnelles.
- `/lib/storage` : écriture, lecture, suppression, lien temporaire ; vérification du type réel des fichiers. Clés sans donnée personnelle.
- `/prompts` : un fichier par version.
- Adaptateurs factices pour l'IA et le stockage. IA : adaptateur Vertex AI (Gemini, point d'accès multirégion `eu`, compte de service, sortie JSON contrainte par schéma) codé en S11, activé par `AI_ADAPTER=vertex` une fois le compte créé. Stockage : adaptateur du stockage objet de Neon codé en S12 (`STORAGE_ADAPTER=neon`), désactivé par défaut (stockage en mémoire).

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
| `garages` | Garage : SIRET (identifiant du registre, unique par pays), codes d'activité, date de vérification, motifs de vérification, adresse, coordonnées GPS et leur origine (géocodage ou registre), adresse de la page publique, **rayon d'intervention (km)**, type (`general`, `specialist` ; vide = profil jamais enregistré), domaines de spécialité, énergies et types de véhicules acceptés (vide = profil jamais enregistré : garage incomplet), certifications déclarées, e-mail, langue, pays, version des conditions acceptées, statut (`validated`, `pending_review`, `rejected`, `suspended`), date de demande de justificatif, date et auteur de la décision, motif du refus |
| `garage_documents` | Justificatifs d'un garage à vérifier (F9) : garage (vide si le garage a été supprimé, en attente de purge), clé dans le stockage objet (sans nom de fichier d'origine), type de contenu, taille, date ; supprimés 90 jours après la décision (paramètre) |
| `garage_login_tokens`, `garage_sessions` | Liens de connexion (empreinte du jeton, expiration, date d'utilisation) et sessions des garages (empreinte du jeton, expiration) |
| `company_lookups` | Cache des réponses du registre des entreprises (pays, SIRET, établissement ou « inconnu », date) |
| `garage_languages` | Langues parlées dans le garage (codes ISO 639-1) |
| `garage_brands` | Marques de spécialité du garage (tri des garages proposés) |
| `garage_hours`, `garage_services` | Horaires (jour ISO, une ou deux plages) et prestations proposées (pièces / prestations du catalogue) |
| `geocode_lookups` | Cache du géocodage des adresses (adresse normalisée, coordonnées et score ou « introuvable », date) |
| `customers` | Automobiliste, un par demande envoyée : nom, e-mail, téléphone (E.164), accord WhatsApp, langue (minimum de données) |
| `requests` | Demande : véhicule, type de véhicule, plaque (chiffrée), statut, langue, position arrondie et libellé du lieu, disponibilités (masquées), version des conditions acceptées, dates (envoi, expiration), empreinte et version chiffrée du jeton d'accès, garage choisi depuis sa page publique |
| `rate_limit_hits` | Limites anti-abus : action, empreinte HMAC de l'IP, date (purgé à la fin de la fenêtre) |
| `request_items` | Pannes du catalogue sélectionnées (clé `item:` ou `symptom:`, ordre) |
| `request_media` | Photos et messages vocaux : demande (vide si la demande a été supprimée, en attente de purge), analyse, type, ordre, clé dans le stockage objet (sans donnée personnelle), type de contenu, taille, dimensions ; photos sans métadonnées |
| `request_ai_analyses` | Analyses IA d'une demande : statut (`analyzed`, `to_clarify`, `degraded`), description nettoyée, langue détectée, langue et traduction pour le garage, propositions avec confiance, fiche garage, estimation indicative et monnaie, motif d'échec, fournisseur, modèle, prompt et version, jetons, coût, durée, propositions validées et date ; transcription nettoyée du message vocal et motif d'échec de la transcription |
| `request_recipients` | Garages destinataires : statut par garage (`selected`, `sent`, `answered`, `declined`, `expired`), pannes couvertes, distance, dates d'envoi et de réponse, motif du refus |
| `quotes` | Devis d'un garage (un par demande et par garage) : prix TTC en unités mineures, monnaie, taux de TVA retenu, décomposition pièces / main-d'œuvre, disponibilité des pièces et délai, commentaire et sa langue, traduction pour le client (langue, motif d'échec, fournisseur, modèle, version du prompt, coût, durée) |
| `quote_slots` | Créneaux proposés (ordre, début en UTC ; affichés dans le fuseau du pays) |
| `appointments` | Rendez-vous : demande, devis, garage, début (UTC), statut (`confirmed`, `cancelled` ; un seul confirmé par demande), partie et motif de l'annulation, date du rappel envoyé |
| `catalog_search_entries` | Index de recherche du catalogue (libellés et synonymes normalisés, par langue), reconstruit à chaque import |
| `search_misses` | Recherches sans résultat : texte (masqué), langue, véhicule (marque, modèle, génération, énergie), date, date de traitement |
| `admin_users`, `admin_sessions` | Comptes administrateurs (e-mail, empreinte scrypt du mot de passe) et sessions (empreinte du jeton, expiration) |
| `notifications_log` | Historique des envois : type, canal, statut (`sent`, `failed`, `skipped`), demande, garage, identifiant du fournisseur, code d'erreur (aucune adresse ni texte) |
| `audit_log` | Actions sensibles (admin, suppression de données) |

Aucune donnée Google Maps / Places n'est stockée.

---

## 8. IA — règles de mise en œuvre
- Toutes les consignes (prompts) sont **versionnées dans le dépôt** (`/prompts`), jamais écrites en dur dans le code.
- Chaque analyse enregistre : fournisseur, modèle, version du prompt, coût, durée.
- Sortie structurée validée par un schéma (Zod) ; en cas d'échec → mode dégradé (description originale + traduction simple).
- Nom, téléphone et plaque **ne sont jamais envoyés à l'IA**. Les photos non plus, car une plaque pourrait y figurer (§12).
- Plafond de coût par demande et par jour (paramètres).
- Jeu de test de 100 descriptions réelles anonymisées pour mesurer la qualité avant chaque changement de prompt ou de modèle.

---

## 9. Exigences non fonctionnelles

**RGPD**
- Minimisation : seulement ce qui sert à la demande.
- Plaque chiffrée en base, visible uniquement par les garages destinataires.
- Durées de conservation en paramètres (ex. demandes non abouties : 6 mois ; plaque : supprimée 30 jours après le rendez-vous ; **justificatifs des garages : supprimés 90 jours après la décision de vérification**, dont la date et le résultat restent enregistrés). Appliquées par une tâche planifiée de purge (`/api/jobs/purge`), qui supprime d'abord le fichier stocké, puis la ligne en base.
- Suppression d'un garage : ses fichiers stockés (justificatifs) sont supprimés avec lui ; un justificatif resté sans garage est supprimé à la purge suivante.
- **Droits des automobilistes** : export JSON de toutes leurs demandes (accès, portabilité) et effacement, retrouvées par e-mail ou téléphone, en ligne de commande après vérification d'identité (`pnpm customer:export`, `pnpm customer:delete`).
- **Purge (S18)**, par la même tâche planifiée, durées en paramètres :
  - photos et messages vocaux : supprimés dès que la demande expire, ou quand elle est supprimée ;
  - brouillons abandonnés : 7 jours ;
  - demandes non abouties (expirées, annulées, ou envoyées sans rendez-vous) : 6 mois, avec le client, les fichiers, les devis et l'historique des notifications ;
  - plaque : 30 jours après le rendez-vous ;
  - recherches sans résultat : 90 jours ;
  - caches du registre des entreprises et du géocodage : selon leur durée de validité ;
  - liens de connexion et sessions : à expiration.

  Les demandes abouties (rendez-vous confirmé) n'ont pas encore de durée de conservation : à fixer.
- Registre des traitements (`docs/registre-des-traitements.md`), politique de confidentialité, mentions sur l'usage de l'IA.
- **Conditions d'utilisation** : page `/<langue>/terms` affichant le projet de `docs/juriste/conditions-utilisation-projet.md` (en français, avec une mention traduite dans les autres langues), bandeau « projet » tant que `legal.terms_reviewed` est faux ; liée depuis les cases d'acceptation (demande, inscription garage) et le pied de page. Une fois validé, le texte deviendra des traductions de l'interface.
- **Politique de confidentialité** : page `/<langue>/privacy` dans toutes les langues actives, liée depuis le pied de page et depuis les cases d'acceptation (demande, inscription garage). Les durées affichées sont lues dans les paramètres appliqués par la purge ; le responsable du traitement vient du paramètre `legal.controller` (« à compléter » tant qu'il est vide) ; la page s'annonce comme un projet tant que `legal.privacy_policy_reviewed` est faux (relecture juridique, S19).
- Hébergement et sous-traitants en UE, ou garanties équivalentes.

**Accessibilité**
- Objectif WCAG 2.1 niveau AA (RGAA en France).
- Contrôle automatisé de chaque page dans chaque langue (axe, 320 px sans défilement horizontal, focus visible), rejoué en CI ; rapport : `docs/audit-accessibilite.md`.
- Gros boutons, contrastes suffisants, parcours en peu d'étapes, compatible lecteurs d'écran, saisie vocale.
- Boutons d'envoi : pendant l'envoi, état « en cours » visible et annoncé (« Envoi en cours… », `aria-busy`) ; un second clic ou une seconde validation est ignoré tant que la réponse n'est pas arrivée (anti-double envoi). Le bouton garde le focus. Côté serveur, les envois restent idempotents (une demande déjà envoyée ne l'est pas deux fois).

**Performance**
- Pages principales utilisables sur mobile 4G ; suggestions de recherche en moins de 300 ms côté serveur.
- Mesure rejouée (S19) : 4G lente émulée, processeur ralenti 4 fois, sans cache ; budgets LCP < 4 s et JavaScript < 350 Ko par page ; durée serveur des suggestions exposée par l'en-tête `Server-Timing`. Rapport : `docs/performance-mobile.md`.

**Sécurité**
- Secrets uniquement en variables d'environnement.
- Limitation du nombre de demandes par contact et par adresse IP.
- Liens de suivi non devinables et expirants.
- **En-têtes HTTP** : Content-Security-Policy stricte sur toutes les pages (nonce propre à chaque requête, aucun script ni style en ligne sans nonce, aucune origine externe, `frame-ancestors 'none'`), assouplie uniquement sur le serveur de développement (`eval` et styles en ligne, nécessaires à ses outils) ; fichiers reçus (photos, messages vocaux, justificatifs) servis dans un bac à sable (`sandbox`) ; API sans contenu exécutable ; HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` (aucun Referer depuis les pages à jeton), `Permissions-Policy` (micro et position pour ce site seulement).
- Tâches planifiées protégées par un secret (`CRON_SECRET`) comparé en temps constant (empreintes SHA-256 comparées par `timingSafeEqual`).
- **Garde-fous de production** : en production (`APP_ENV`, ou `next start` sans `APP_ENV`), le serveur refuse de démarrer avec une configuration de développement (stockage en mémoire, IA factice, notifications « console », stockage `neon` incomplet, `CRON_SECRET` absent ou trop court, clé des plaques absente, `legal.controller` incomplet) ; le message nomme chaque variable à corriger. SMS et WhatsApp peuvent être `disabled` (F7) ; l'e-mail réel est obligatoire.
- Fichiers stockés : si l'enregistrement en base échoue après l'écriture d'un fichier (photo, message vocal, justificatif), le fichier est supprimé aussitôt (sinon, sans ligne qui le référence, la purge ne le retrouverait jamais).
- **Administrateurs : double authentification obligatoire** (TOTP, RFC 6238, compatible avec les applications d'authentification courantes). Le mot de passe seul n'ouvre qu'une session en attente, limitée dans le temps, qui ne donne accès qu'à la saisie du code ; le code validé la remplace par une session complète sous un nouveau jeton. Enrôlement par QR code à la première connexion ; secret chiffré en base ; chaque code ne sert qu'une fois ; essais limités par compte ; réinitialisation en ligne de commande seulement (`pnpm admin:totp-reset`).
- **Garages : « Se déconnecter de tous les appareils »** dans l'espace garage : supprime toutes les sessions du garage et ses liens de connexion pas encore utilisés.

**Juridique**
- Conditions d'utilisation et politique de confidentialité relues par un juriste avant lancement.
- Mentions claires : la plateforme ne fait ni diagnostic ni réparation ; le devis engage le garage.

---

## 10. Indicateurs et seuils de décision

| Indicateur | Mesure |
|---|---|
| Garages actifs | Ont répondu (devis ou refus motivé) à au moins 1 demande sur 30 jours (paramètre) |
| Demandes | Nombre par semaine, par langue, par canal (plateforme / page garage) |
| Taux de réponse | Demandes ayant au moins un devis |
| Délai de réponse | Médiane entre envoi et premier devis |
| Taux de rendez-vous | Demandes aboutissant à un rendez-vous |
| Annulations | Par garage et par motif |
| Recherches sans résultat | Volume et thèmes |
| Coût IA et SMS | Par demande : analyses et traductions IA (coûts enregistrés), SMS envoyés × coût unitaire du pays (paramètre) ; chaque monnaie à part, sans conversion |

**Seuils (3 mois après le lancement à Angers) :**
- **Arrêt** : moins de 5 garages actifs ou moins de 30 demandes.
- **Feu vert** : au moins 10 garages actifs et au moins 30 % des demandes avec un devis en moins de 24 h.

**Condition avant le lancement :** au moins 5 garages engagés à la bêta (S20), sinon pas de lancement. (Décision de décembre 2026 : cette condition ne bloque plus le développement de la mise en relation F4 à F6, codée avec l'IA factice en attendant les tests de qualité de l'IA.)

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
- Fournisseur IA : **recommandation en annexe A, à valider** (Gemini Flash-Lite sur Vertex AI, région UE).
- ~~Fournisseur SMS et coût par message.~~ **Recommandé (décembre 2026)** : WhatsApp Cloud de Meta (≈ 0,025 € par message « utility ») en premier, OVHcloud SMS (0,058 € HT) en secours ; Twilio (0,0798 $) conservé mais jugé trop cher (§6). E-mail : Resend (§6).
- Stockage objet UE pour les photos et l'audio : **recommandation en annexe A, à valider** (stockage objet de Neon, Francfort). Adaptateur codé (S12) ; à activer une fois le compartiment et la clé créés.
- ~~Plaques visibles sur les photos~~ — **décidé le 14/12/2026 : les photos ne sont jamais envoyées à l'IA, seulement au garage.** L'IA n'analyse que le texte saisi et la transcription vocale.
  - Raison : aucun floutage automatique gratuit et fiable (F3, S12). Une plaque visible malgré la consigne de cadrage ne doit pas partir vers l'IA (§8).
  - Conséquences : une demande avec photos seules est refusée (il faut un texte ou un message vocal) ; prompt `issue-analysis` v3 sans photo ; la consigne de cadrage reste affichée pour le garage ; un test unitaire vérifie qu'aucune photo n'atteint l'adaptateur IA.
  - Options écartées : consigne seule avec photos envoyées à l'IA (risque résiduel) ; case « ma photo ne montre pas la plaque » ; service de floutage payant en UE.
- Région UE du projet Neon et extensions disponibles.
- ~~Liste initiale des véhicules (source et licence).~~ **Décidé (décembre 2026)** :
  - **Wikidata** (CC0) pour les marques, modèles et générations, limité aux 40 marques les plus vendues en France (rangs 1 à 20 : immatriculations 2025, PFA ; rangs 21 à 40 : complément à valider) ;
  - **ADEME Car Labelling** (Licence Ouverte v2.0, Etalab) en complément pour les versions des modèles récents, avec mention de la source et de la date de mise à jour ;
  - import reproductible versionné dans `/scripts/vehicles` (`vehicles:fetch` → instantané `snapshot.json` → `vehicles:import`), qui écrit en base et jamais dans le code ; règles de nettoyage dans `curation.json` ;
  - limite connue : Wikidata n'a pas de dates pour la plupart des modèles, la liste contient donc des modèles anciens ; à masquer progressivement via l'administration (F9) et `curation.json`.
  - **Option payante pour plus tard** : cars-data.com (licence d'affichage public) ou Auto-Data.net, pour des motorisations détaillées et des données plus complètes.
- Hébergeur à choisir avant le lancement (Vercel région Francfort, Scaleway ou Clever Cloud), en vérifiant comment il transmet la vraie adresse IP. Le nom de l'en-tête lu est paramétrable (`CLIENT_IP_HEADER`) ; il doit être un en-tête que l'hébergeur écrase lui-même, sinon la limite par IP peut être contournée.
- Relecture juridique des conditions d'utilisation.

---

## Annexe A — IA et stockage : comparatif (14 décembre 2026)

Offres à l'usage, sans forfait mensuel fixe. Les offres qui réutilisent les données envoyées pour l'entraînement sont écartées. Sources : pages de prix et conditions des fournisseurs, lues le 14 décembre 2026 ; les prix sont en dollars, hors taxes.

**Hypothèses pour 500 demandes par mois** :
- chaque demande compte 3 photos réduites à 1 024 px de côté (environ 250 Ko chacune), un message vocal d'une minute (environ 64 kbit/s, soit 0,5 Mo), un prompt d'environ 4 000 tokens (consignes, extrait du catalogue, description) et une réponse d'environ 600 tokens ;
- tokens par photo : Gemini, 258 par tuile de 768 px (2 tuiles par photo) ; Mistral, largeur × hauteur / 784 ; Claude, environ largeur × hauteur / 750. Pour OpenAI, faute de chiffre publié pour ce modèle, on suppose environ 1 000 tokens par photo ;
- audio Gemini : 32 tokens par seconde.

### IA (transcription, traduction, photos, sortie structurée)

| Option | Prix | Coût estimé / mois | Hébergement du traitement | Entraînement sur nos données |
|---|---|---|---|---|
| **Gemini 3.5 Flash-Lite — Vertex AI, multirégion `eu`** (un seul appel : voix + photos + texte → JSON) | Monde : 0,30 $ / M tokens en entrée (texte, image, audio), 2,50 $ en sortie. En `eu`, environ 0,33 $ / 2,75 $ (prix relevé chez des revendeurs ; la page de Google n'a pas pu être lue : à confirmer dans la console) | **≈ 2,1 $** | **UE** (traitement dans la multirégion `eu`, disponible en paiement à l'usage d'après la fiche du modèle) | Non : Google ne s'en sert pas sans autorisation ; cache effacé sous 24 h, désactivable |
| Mistral — point d'accès UE `api.eu.mistral.ai` (+10 %) : Ministral 3 8B (photos, JSON) + Voxtral Mini Transcribe 3 | 0,15 $ / 0,15 $ par M tokens ; transcription 0,0035 $ par minute ; +10 % en UE | ≈ 2,6 $ | **UE / AELE** (société européenne). Modèles servis en UE à vérifier par `models.list` avec une clé | Non (conditions commerciales, §4.2), sauf accord ou modèles « Labs » |
| Gemini 2.5 Flash-Lite — API Gemini, offre payante | 0,10 $ en entrée (0,30 $ pour l'audio), 0,40 $ en sortie | ≈ 0,7 $ | Mondial (pas d'UE). Modèle ancien : Vertex annonce son retrait, l'API Gemini non | Non en offre payante. **L'offre gratuite est exclue** : données réutilisées et interdite pour des utilisateurs dans l'EEE |
| OpenAI gpt-6-luna + gpt-4o-mini-transcribe | 0,10 $ / 0,50 $ par M tokens ; 0,003 $ par minute | ≈ 2,0 $ | Mondial. Région Europe seulement après validation commerciale (+10 % pour les modèles récents) | Non par défaut ; journaux 30 jours (aucun pour la transcription) |
| Claude Haiku 5.5 (Anthropic) + transcription séparée (Claude ne lit pas l'audio) | 0,10 $ / 0,50 $ par M tokens + 0,0035 $ par minute (Voxtral) | ≈ 2,3 $ | Mondial ou États-Unis seulement sur l'API d'Anthropic | Non par défaut ; données supprimées sous 30 jours |

À ce volume, toutes les options coûtent entre 1 et 3 $ par mois : **le critère décisif est l'hébergement, pas le prix**. Les modèles légers de Mistral ne sont pas plus chers que les autres ; ce sont ses grands modèles qui le sont.

### Stockage objet (photos et audio)

Volume : environ 1,25 Mo par demande, soit 0,63 Go par mois. Avec une conservation de 6 mois (paramètre `retention.unfinished_request_months`), le stock se stabilise vers **4 Go**, et 7,5 Go sur 12 mois. Sortie de données : chaque fichier est lu par l'IA et par au plus 3 garages, soit environ 2,5 Go par mois.

| Option | Prix | Coût estimé / mois | Hébergement | Remarques |
|---|---|---|---|---|
| **Stockage objet de Neon** | 5 Go par projet inclus dans l'offre gratuite ; ensuite 0,023 $ par Go-mois, sans frais par opération | **0 $** (≈ 0,10 $ au-delà de l'offre gratuite) | **Francfort** (`aws-eu-central-1`), dans la région du projet, sans réplication | Compatible S3, liens présignés. Les fichiers suivent les branches de la base (copie à l'écriture) : dev, préproduction et CI isolées sans effort. **Aucun nouveau sous-traitant.** La sortie de données compte dans le transfert du projet : 5 Go par mois en offre gratuite (partagés avec la base, puis HTTP 402), 500 Go en offre Launch. Aucune mention de version bêta ni de disponibilité générale |
| Cloudflare R2, juridiction `eu` | 10 Go et 1 million d'écritures par mois gratuits ; ensuite 0,0185 $ par Go-mois (au 1er janvier 2027, contre 0,015 $ avant) ; sortie gratuite | 0 $ | **UE garantie** (bucket créé en juridiction `eu`, point d'accès `<compte>.eu.r2.cloudflarestorage.com`) | Nouveau sous-traitant (société américaine). Juridiction non modifiable après création |
| Backblaze B2, région EU Central | 6,95 $ par To-mois ; 10 Go gratuits ; sortie gratuite jusqu'à 3 fois le volume stocké | 0 $ | **Amsterdam** (région choisie à la création du compte, non modifiable) | Nouveau sous-traitant (société américaine) |
| Écartés | Hetzner : forfait de base de 6,49 € par mois. OVHcloud : prix illisible sur son site, non vérifié. Scaleway : jugé trop cher | — | — | — |

### Recommandation

- **IA : Gemini 3.5 Flash-Lite sur Vertex AI, multirégion `eu`**. C'est l'option la moins chère hébergée en UE, environ **2 $ par mois** pour 500 demandes.
  - Un seul appel suffit, car le modèle lit la voix, les photos et le texte et rend une sortie structurée (JSON). *Mise à jour du 14/12/2026 : les photos ne sont finalement jamais envoyées à l'IA (§12), et la voix est transcrite par un appel séparé (F3, S12).*
  - Le traitement reste dans l'UE, les données ne servent pas à l'entraînement, et la facturation est à l'usage.
  - Le prix UE est à confirmer dans la console Google Cloud au moment de créer le compte.
  - **Alternative** : Mistral, point d'accès UE, environ 2,6 $ par mois. C'est une société européenne, mais il faut deux appels et vérifier quels modèles sont servis en UE.
- **Stockage : le stockage objet de Neon**, à Francfort. Il coûte **0 $** tant que l'on reste sous 5 Go, n'ajoute aucun fournisseur et suit les branches de la base.
  - **Alternative** : Cloudflare R2 en juridiction `eu`, également 0 $. À préférer si le projet Neon reste en offre gratuite et que le transfert mensuel de 5 Go devient juste.
- **Total IA et stockage : environ 2 $ par mois** pour 500 demandes. Par comparaison, les messages WhatsApp et SMS coûtent environ 35 € HT (80 $ en tout-Twilio) et Resend Pro 20 $ (§6).
- Ces deux recommandations restent conformes au RGPD avec un DPA et une région UE. Les fournisseurs américains restent soumis au droit américain (CLOUD Act) ; seul Mistral y échappe.
