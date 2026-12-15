# Conditions d'utilisation — PROJET

> **Projet à faire relire par un juriste.** Les passages entre crochets [ ] sont à compléter. Les durées et limites citées sont les valeurs actuelles des paramètres de la plateforme (modifiables sans changer le code) : la version publiée les lira dans la configuration, comme la politique de confidentialité.
> Version : [à fixer, ex. 2027-01] — en vigueur le [date].

## Partie commune

### C1. Objet

[Nom de la plateforme] (« la plateforme ») met en relation des automobilistes et des garages indépendants inscrits : l'automobiliste décrit une panne et demande un devis à un à trois garages de son choix ; chaque garage peut répondre par un devis ferme et proposer des créneaux ; l'automobiliste peut confirmer un rendez-vous.

**La plateforme ne fait ni diagnostic ni réparation. Le devis engage le garage qui l'envoie.** Le contrat de réparation est conclu directement entre l'automobiliste et le garage ; la plateforme n'y est pas partie.

### C2. Éditeur

[Raison sociale, forme, capital, siège, RCS/SIREN, directeur de la publication, contact]. Hébergement : [hébergeur de l'application], base de données Neon (Union européenne).

### C3. Gratuité

L'utilisation de la plateforme est gratuite pour les automobilistes et les garages. Aucun paiement ne transite par la plateforme. [À confirmer : aucune commission en V1.]

### C4. Intelligence artificielle

Une intelligence artificielle propose des pannes probables et une **estimation indicative** à partir de la description de l'automobiliste, et traduit les échanges. Ces propositions ne sont **jamais un diagnostic** : seul le garage, après examen du véhicule le cas échéant, établit un devis. Les traductions automatiques peuvent comporter des erreurs ; le texte original reste consultable.

### C5. Données personnelles

Voir la politique de confidentialité ([lien]). Les coordonnées de l'automobiliste et sa plaque ne sont transmises qu'aux garages qu'il choisit.

### C6. Comportements interdits

Fausses demandes ou faux devis, usage automatisé, collecte des coordonnées à d'autres fins que la demande, contenus illicites, injurieux ou discriminatoires, contournement des limites techniques (nombre de demandes par contact et par adresse IP).

### C7. Disponibilité

La plateforme est fournie en l'état, sans garantie de disponibilité permanente. [Clause de limitation de responsabilité à rédiger par le juriste, opposable aux consommateurs.]

### C8. Modification des conditions

Toute modification fait l'objet d'une nouvelle version, acceptée lors de la demande suivante (automobiliste) ou à la connexion suivante (garage). [Préavis pour les garages : au moins 15 jours, règlement P2B.]

### C9. Droit applicable, litiges

Droit français. [Médiateur de la consommation : nom, adresse, site.] [Juridiction compétente pour les professionnels.] Plateforme européenne de règlement en ligne des litiges : [à vérifier, plateforme supprimée en 2025].

### C10. Langues

Les conditions sont proposées en français, anglais, portugais et arabe. [En cas de divergence, la version française fait foi — à valider.]

## Partie automobilistes

### A1. Demande de devis

L'automobiliste indique son véhicule (plaque facultative), sa ou ses pannes, son lieu (position arrondie à environ 1 km ou ville), choisit 1 à [3] garages et laisse un e-mail ou un téléphone. Il reçoit un lien de suivi personnel, à ne pas partager : toute personne disposant du lien peut consulter et gérer la demande.

### A2. Expiration

Une demande sans réponse expire après [48] heures. [Valeur : paramètre `request.expiry_hours`.]

### A3. Rendez-vous

Le choix d'un créneau proposé par un garage **confirme aussitôt** le rendez-vous. L'automobiliste s'engage à s'y présenter ou à l'annuler dès que possible depuis son lien de suivi, en indiquant un motif.

### A4. Exactitude

L'automobiliste décrit sa panne de bonne foi. Le devis est établi sur cette description : le garage peut le revoir s'il constate, à l'examen du véhicule, une panne différente [à encadrer : information et accord préalable de l'automobiliste].

## Partie garages

### G1. Inscription et vérification

Réservée aux entreprises immatriculées dont l'activité relève de l'entretien ou de la réparation automobile. Le SIRET est vérifié dans le registre public (API Recherche d'entreprises) ; à défaut, un justificatif (extrait Kbis ou avis de situation INSEE) peut être demandé. Le justificatif est supprimé [90] jours après la décision ; la décision et sa date sont conservées.

### G2. Profil et page publique

Le garage renseigne ses horaires, prestations, énergies et véhicules acceptés, spécialités, langues parlées et rayon d'intervention. Une page publique gratuite est créée ; le garage garantit l'exactitude des informations et des certifications déclarées.

### G3. Devis ferme

Le devis envoyé par la plateforme **engage le garage** : prix TTC [et HT], disponibilité des pièces, créneaux. Un créneau ne peut être proposé que si les pièces sont disponibles ou si leur délai de commande est compatible avec la date (règle appliquée par la plateforme). [Mentions de l'arrêté du 2 mars 1990 à intégrer.]

### G4. Classement des garages proposés

Ne sont proposés que les garages validés, au profil complet, dont le rayon d'intervention couvre la position de l'automobiliste, qui acceptent l'énergie et le type du véhicule et qui couvrent au moins une des pannes demandées. Ordre : d'abord les spécialistes d'un domaine demandé, puis le nombre de pannes couvertes, puis les garages spécialistes de la marque du véhicule, puis la distance. **Aucun garage ne peut payer pour être mieux classé.** Les garages parlant la langue de l'automobiliste sont signalés.

### G5. Annulations

Le garage peut annuler un rendez-vous avec un motif ; l'automobiliste est prévenu et peut choisir un autre devis. Les annulations sont comptées par garage (indicateur de fiabilité interne, non public en V1).

### G6. Données des automobilistes

Le garage n'utilise les coordonnées et la plaque reçues que pour répondre à la demande et réaliser la prestation. [Qualification : responsable de traitement distinct ou conjoint — question 8.]

### G7. Suspension, refus, suppression

La plateforme peut refuser une inscription (entreprise fermée, activité hors liste, justificatif non probant) ou suspendre un garage (fausses informations, devis non honorés, annulations répétées, plaintes) en indiquant le motif. [Préavis et voie de recours : règlement P2B.] Le garage peut se déconnecter de tous ses appareils et demander la suppression de son compte à tout moment ; ses fichiers sont alors supprimés.

### G8. Réclamations

[Système interne de traitement des réclamations des garages : adresse, délai de réponse — règlement P2B.]
