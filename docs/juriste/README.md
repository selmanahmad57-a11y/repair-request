# Dossier pour le juriste (S19)

> **À envoyer au juriste.** Les textes de ce dossier sont des **projets rédigés par l'équipe technique**, sans valeur juridique tant qu'ils n'ont pas été relus. Ils décrivent fidèlement le fonctionnement de la plateforme au 15 décembre 2026.

## Contenu

| Document | Objet | Où il apparaît |
|---|---|---|
| [conditions-utilisation-projet.md](conditions-utilisation-projet.md) | Conditions d'utilisation : partie commune, automobilistes, garages | Case « J'accepte les conditions d'utilisation » (demande de devis, inscription garage) — **pas encore de page publiée** |
| Politique de confidentialité | Version en ligne, 4 langues, marquée « projet » | `/fr/privacy` ; texte source : `messages/fr.json`, espace `Privacy` |
| [Registre des traitements](../registre-des-traitements.md) | Article 30 | interne |
| [Audit RGPD](../audit-rgpd.md) | Ce que fait le logiciel, ce qui reste à décider | interne |

## Contexte en bref

- Plateforme gratuite, sans paiement en ligne, sans commission en V1. Lancement : Angers (France).
- Un automobiliste décrit une panne (liste, texte, voix, photo), choisit 1 à 3 garages inscrits proches, laisse un contact ; les garages répondent par un **devis ferme** (prix TTC, disponibilité des pièces, 1 à 3 créneaux) ; l'automobiliste choisit un créneau, le rendez-vous est confirmé aussitôt.
- Aucun compte pour l'automobiliste (lien de suivi personnel) ; compte sans mot de passe pour le garage (lien de connexion par e-mail).
- Une IA propose des pannes probables et une « estimation indicative », et traduit les échanges ; jamais présentée comme un diagnostic.
- Interface en français, anglais, portugais et arabe.

## Questions pour le juriste

1. **Qualification** : la plateforme est-elle un « opérateur de plateforme en ligne » (art. L111-7 du Code de la consommation) ? Quelles informations afficher (critères de classement des garages, absence de lien capitalistique ou de rémunération) ? Le tri actuel est décrit à l'article G4 du projet.
2. **Règlement P2B (UE 2019/1150)** vis-à-vis des garages (utilisateurs professionnels) : contenu obligatoire des conditions (paramètres de classement, motifs de suspension ou de refus, délai de préavis, traitement des réclamations, médiateurs) — le projet prévoit des articles à valider.
3. **Règlement sur les services numériques (DSA)** : obligations applicables à une petite plateforme (point de contact, signalement de contenus illicites, exposé des motifs de suspension) ?
4. **Valeur du « devis ferme »** envoyé par un garage via la plateforme : vaut-il devis au sens de l'arrêté du 2 mars 1990 (prestations de dépannage, de réparation et d'entretien automobile) ? Mentions obligatoires manquantes (taux horaire, durée de validité, frais de devis) ?
5. **Responsabilité** de la plateforme en cas d'annulation, de retard, de malfaçon ou de différence de prix chez le garage ; clauses limitatives opposables aux consommateurs.
6. **Médiation de la consommation** : obligatoire pour la plateforme, gratuite pour l'automobiliste ? Et pour les garages (chacun son médiateur) ?
7. **Estimation indicative de l'IA** : formulation suffisante pour écarter toute qualification de diagnostic ou de conseil ? Mentions sur l'usage de l'IA (règlement européen sur l'IA, obligation de transparence) ?
8. **Données personnelles** : responsable unique ou responsables conjoints avec les garages pour les données des automobilistes qu'ils reçoivent ? Durée de conservation des demandes abouties (non fixée aujourd'hui) ; AIPD nécessaire ou non.
9. **Langues** : la version française fait-elle foi ? Les traductions des conditions doivent-elles être relues par un traducteur juré ?
10. **Mentions légales** (LCEN) : éditeur, directeur de la publication, hébergeur — l'entité exploitante reste à créer ou à désigner.

## Après la relecture

- Les textes validés deviennent les traductions de l'interface (4 langues) et une page `/<langue>/terms`.
- La version acceptée est enregistrée avec chaque demande et chaque inscription (`customer.terms_version`, `garage.terms_version`) : toute modification incrémente la version.
- Politique de confidentialité : paramètre `legal.privacy_policy_reviewed` à `true` (le bandeau « projet » disparaît).
