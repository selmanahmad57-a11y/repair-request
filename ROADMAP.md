# Roadmap par semaine — Première version (MVP)

Hypothèse : développeur seul, **environ 15 h par semaine**. À temps plein, compter environ 2,5 fois plus vite (≈ 9 à 10 semaines jusqu'au lancement).
Référence : `CAHIER_DES_CHARGES.md` (sections F1 à F10).

Début : lundi 4 janvier 2027 — Lancement à Angers : lundi 31 mai 2027 — Décision finale : fin août 2027.

---

## Phase 0 — Socle (semaines 1-2)

| Semaine | Dates | Objectifs | Livrable vérifiable |
|---|---|---|---|
| **S1** | 4 janv. | Vérifier la marque (INPI, EUIPO) et acheter les domaines (.com, .fr). Créer le dépôt `repair-request`. Mettre en place la CI complète (lint, typecheck, tests, `i18n:check`, `hardcode:check`, `db:check`, build). Créer le projet Neon en région UE, branches production / préproduction. | CI verte sur un projet vide ; domaine acheté |
| **S2** | 11 janv. | Schéma Drizzle de base (`countries`, `languages`, `settings`) + migrations, extensions `pg_trgm` et `unaccent`. Lecture de la configuration (`/lib/config`). next-intl en français, anglais, arabe, portugais, avec affichage RTL. Mise en page accessible. | Page d'accueil dans les 4 langues, arabe de droite à gauche |

## Phase 1 — Véhicule et catalogue (semaines 3-7)

| Semaine | Dates | Objectifs | Livrable vérifiable |
|---|---|---|---|
| **S3** | 18 janv. | **F1** Tables véhicules (marques, modèles, motorisations), choix de la source de données, import initial. Sélection en cascade. | Choisir « Renault › Clio IV › 1.5 dCi » |
| **S4** | 25 janv. | **F1** Barre de recherche véhicule (« clio 4 diesel »). Champ plaque facultatif, validé selon le pays, chiffré en base. Tests. | Recherche véhicule + plaque enregistrée chiffrée |
| **S5** | 1er févr. | **F2** Catalogue à 3 niveaux (systèmes, pièces, symptômes), traductions, synonymes, règles de filtrage par véhicule. 100 premières entrées. | Catalogue consultable, filtré pour une voiture électrique |
| **S6** | 8 févr. | **F2** Recherche intelligente : fautes, accents, synonymes, suggestions dès 2 caractères, recherche par symptôme. Enregistrement des recherches sans résultat. Tests dédiés. | « colecteur dadmision » trouve « collecteur d'admission » |
| **S7** | 15 févr. | **F2** Catalogue porté à 300 entrées et traduit. Administration minimale du catalogue. **En parallèle : lister 20 garages indépendants d'Angers.** | 300 entrées en 4 langues ; liste de 20 garages |

## Phase 2 — Garages (semaines 8-9)

| Semaine | Dates | Objectifs | Livrable vérifiable |
|---|---|---|---|
| **S8** | 22 févr. | **F8** Inscription garage : SIRET → remplissage automatique (API Recherche d'entreprises), vérification du code NAF (liste autorisée, paramétrée par pays). Connexion par lien e-mail. | Inscription d'un garage test en moins de 5 min |
| **S9** | 1er mars | **F8** Profil (horaires, prestations, langues parlées, rayon). Page publique gratuite + QR code. | Page publique d'un garage partageable |

## Phase 3 — Description libre par IA (semaines 10-13)

| Semaine | Dates | Objectifs | Livrable vérifiable |
|---|---|---|---|
| **S10** | 8 mars | Choisir les fournisseurs (IA, stockage de fichiers UE, SMS). Interfaces `/lib/ai`, `/lib/storage`, `/lib/notify`. Prompts versionnés dans `/prompts`. ✅ Préparé en décembre 2026 : Resend et Twilio retenus et codés ; comparatif IA et stockage (cahier des charges, annexe A) en attente de décision. | Fournisseurs choisis, interfaces testées avec des faux |
| **S11** | 15 mars | **F3** Description par texte : détection de langue, propositions du catalogue, fiche garage en français, estimation indicative, validation Zod, mode dégradé. ✅ Fait en décembre 2026 avec l'adaptateur IA factice ; adaptateur Vertex AI (Gemini Flash-Lite, UE) codé, à activer une fois le compte créé. | Une description en arabe donne une fiche garage en français |
| **S12** | 22 mars | **F3** Voix (transcription, 60 s max) et photos (3 max). Messages d'alerte pour freinage, direction et pneus. ✅ Fait en décembre 2026 : EXIF et GPS supprimés avant stockage, consigne de cadrage (floutage automatique évalué, non retenu : aucune solution gratuite fiable), adaptateur du stockage objet de Neon codé et désactivé par défaut. | Message vocal + photo → fiche garage |
| **S13** | 29 mars | **F3** Jeu de test de 100 descriptions, mesure de la qualité, plafonds de coût par demande et par jour. Le jeu de test est préparé à l'avance (décembre 2026) ; son exécution attend le compte Google Cloud. | Rapport de qualité ; coût moyen par demande |

> **🚦 Porte de décision S13 :** **tests de qualité de l'IA sur les 100 descriptions**, dès que le compte Google Cloud est créé. En attendant, S14 à S17 avancent avec l'IA factice. (Décision de décembre 2026 : la condition « 5 garages engagés » est reportée à la bêta S20.)

## Phase 4 — Mise en relation (semaines 14-17)

| Semaine | Dates | Objectifs | Livrable vérifiable |
|---|---|---|---|
| **S14** | 5 avril | **F4** Parcours complet automobiliste : véhicule → panne → ville ou géolocalisation → choix de 1 à 3 garages → contact → lien de suivi. Statuts et expiration. Brancher le moteur de sélection déjà livré (`lib/garages/candidates.ts` : compatibilité énergie et type de véhicule, spécialistes, couverture « couvre 1 sur 2 », tri) et afficher la couverture dans la liste et dans la réponse (F5). ✅ Fait en décembre 2026, avec l'IA factice : parcours en 4 étapes (pannes cochées, lieu arrondi à ~1 km, garages, coordonnées), notifications `garage.new_request` et `customer.request_sent` (envoi avec bascule et journal `notifications_log`), demandes reçues dans l'espace garage (lecture seule), page de suivi, expiration à l'ouverture et par la route planifiée `/api/jobs/expire-requests`. | Une demande complète envoyée à un garage test |
| **S15** | 12 avril | **F5** Réponse garage : prix ferme, pièces (disponibles, à commander, délai), 1 à 3 créneaux, refus avec motif. Règle anti-annulation. ✅ Fait en décembre 2026, avec l'IA factice : devis (prix TTC et HT selon le pays, décomposition, pièces et délai, 1 à 3 créneaux dans le fuseau du pays), règle anti-annulation, refus avec motif, commentaire traduit pour le client, fiche IA et photos visibles du garage, notification `customer.new_quote`. | Le garage répond, l'automobiliste voit la réponse traduite |
| **S16** | 19 avril | **F6** Confirmation du rendez-vous, annulations, rappel la veille. **F7** Notifications e-mail et SMS dans la langue de chacun. ✅ Fait en décembre 2026, avec l'IA factice : choix du devis et du créneau (rendez-vous confirmé aussitôt), confirmation aux deux parties, rappel par la route planifiée `/api/jobs/appointment-reminders`, annulations des deux côtés avec motif (comptées par garage), les 10 types de notifications des parcours dans les 4 langues. | Parcours de bout en bout avec notifications |
| **S17** | 26 avril | **F9** Administration : validation des garages, recherches sans résultat, tableau des indicateurs. Option `pnpm catalog:export --release` : rendre la main au fichier pour les entrées exportées (sans urgence). Vérification manuelle des garages : demande et consultation d'un justificatif (Kbis ou avis de situation INSEE). ✅ Fait en décembre 2026 : file des garages à vérifier, demande et envoi du justificatif, validation ou refus avec motif (e-mails dans la langue du garage), tableau des indicateurs du §10 avec les seuils de décision, `pnpm catalog:export --release`. | Tableau de bord avec les indicateurs du §10 |

## Phase 5 — Qualité, conformité, bêta (semaines 18-21)

| Semaine | Dates | Objectifs | Livrable vérifiable |
|---|---|---|---|
| **S18** | 3 mai | RGPD (durées de conservation, suppression automatique, registre, politique de confidentialité) ; tâche planifiée de suppression des plaques, des brouillons abandonnés (7 jours) et des recherches sans résultat (90 jours), durées en paramètres ; purge des caches du registre des entreprises (`company_lookups`) et du géocodage (`geocode_lookups`), des liens de connexion et des sessions garage expirés ; purge des photos et messages vocaux dans le stockage objet (préfixe `requests/<id>/`, lignes `request_media`) quand une demande est supprimée ou expirée. Accessibilité WCAG AA. Sécurité (limites de demandes, liens expirants, double authentification (TOTP) pour les comptes administrateurs, bouton « se déconnecter de tous les appareils » pour les garages). ✅ Fait en décembre 2026 : purge quotidienne `/api/jobs/purge` (durées en paramètres), registre des traitements, politique de confidentialité dans les 4 langues, double authentification TOTP obligatoire des administrateurs, déconnexion de tous les appareils pour les garages, export et effacement des données d'un automobiliste (`pnpm customer:export`, `pnpm customer:delete`) ; audits automatisés rejoués en CI ([docs/audit-accessibilite.md](docs/audit-accessibilite.md), [docs/audit-rgpd.md](docs/audit-rgpd.md)). Restent hors logiciel : responsable du traitement, durée des demandes abouties, contrats de sous-traitance, test manuel avec lecteurs d'écran. | Audit accessibilité et RGPD passé |
| **S19** | 10 mai | Tests e2e complets, performance sur mobile 4G. Conditions d'utilisation envoyées au juriste. Relecture des traductions portugaises et arabes (interface et catalogue) par des locuteurs natifs. **📣 Début des réseaux sociaux** : vidéo de démonstration. ✅ Partie logicielle faite en décembre 2026 : couverture e2e récapitulée ([docs/couverture-e2e.md](docs/couverture-e2e.md)), mesure sur mobile 4G rejouée en CI ([docs/performance-mobile.md](docs/performance-mobile.md)), dossier pour le juriste ([docs/juriste/](docs/juriste/README.md)), outil de relecture des traductions (`pnpm i18n:review`). Restent hors logiciel : envoi au juriste, relecture par des locuteurs natifs, vidéo. | CI e2e verte ; première vidéo publiée |
| **S20** | 17 mai | **Bêta privée** : 5 garages et 10 à 20 automobilistes. Corrections. 📣 Publications + lien « Prévenez-moi au lancement ». | 20 vraies demandes traitées en bêta |

> **🚦 Porte de décision S20 :** **au moins 5 garages engagés avant le lancement, sinon pas de lancement.**
| **S21** | 24 mai | Corrections de la bêta, catalogue enrichi avec les recherches sans résultat. Inscription sur place de garages, objectif 10. 📣 Publications. | 10 garages inscrits ; CGU validées |

## Phase 6 — Lancement et suivi (semaine 22 et suivantes)

| Semaine | Dates | Objectifs |
|---|---|---|
| **S22** | 31 mai | **🚀 Lancement à Angers.** E-mail à tous les inscrits, publications, groupes Facebook locaux. |
| **S23 à S34** | juin → août | Suivi chaque semaine : garages actifs, demandes, délai de réponse, rendez-vous, annulations, coûts. Une amélioration par semaine, choisie d'après les indicateurs. |
| **Fin août** | — | **🚦 Décision finale** (voir ci-dessous). |

---

## Portes de décision

| Moment | Condition | Si non atteinte |
|---|---|---|
| S13 | Tests de qualité de l'IA sur 100 descriptions (dès la création du compte Google Cloud) | Pas d'activation de l'IA réelle ; corriger les prompts et refaire les tests |
| S20 | ≥ 5 garages engagés avant le lancement | **Pas de lancement** ; démarchage |
| S20 | Bêta : ≥ 20 demandes traitées sans blocage | Prolonger la bêta de 1 à 2 semaines |
| Fin août | **Feu vert** : ≥ 10 garages actifs et ≥ 30 % des demandes avec un devis en moins de 24 h | **Arrêt** si < 5 garages actifs ou < 30 demandes au total |

## Après le feu vert (hors MVP)
1. Autres villes en France, une par une
2. Paiement en ligne, avis clients
3. Invitation automatique des garages non inscrits
4. Décodage de plaque via un fournisseur agréé
5. International : Belgique → Maroc → Côte d'Ivoire et Sénégal
