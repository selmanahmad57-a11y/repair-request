# Audit RGPD (S18)

> Date : décembre 2026. Contrôle de la plateforme au regard du §9 du cahier des charges et des principes du RGPD (art. 5, 13, 15 à 21, 25, 28, 30, 32).
> **Ce document n'est pas un avis juridique** : il recense ce que fait le logiciel et ce qui reste à décider ou à signer. À relire avec le juriste (S19), avec la politique de confidentialité et le registre des traitements.

## Synthèse

| Principe | Mise en œuvre | Vérifié par | Statut |
|---|---|---|---|
| Registre des traitements (art. 30) | [docs/registre-des-traitements.md](registre-des-traitements.md) : 7 traitements, finalités, bases légales, données, destinataires, durées | relecture | ✅ projet ; responsable « à compléter » |
| Information des personnes (art. 13) | Politique de confidentialité `/<langue>/privacy`, 4 langues, liée depuis le pied de page et les cases d'acceptation ; durées lues dans les paramètres | [tests/e2e/privacy.spec.ts](../tests/e2e/privacy.spec.ts) | ✅ projet, bandeau tant que `legal.privacy_policy_reviewed` est faux |
| Minimisation (art. 5.1.c) | Plaque facultative ; position arrondie ou ville ; téléphone ou e-mail (un seul suffit) ; métadonnées des photos supprimées (réencodage) ; aucune donnée Google Maps stockée | tests unitaires et e2e des parcours (F1, F3, F6) | ✅ |
| Limitation de la conservation (art. 5.1.e) | Purge quotidienne `/api/jobs/purge`, durées en paramètres (`retention.*`) : brouillons, demandes non abouties, plaques, fichiers, justificatifs, recherches sans résultat, caches, liens et sessions | [tests/e2e/retention.spec.ts](../tests/e2e/retention.spec.ts), [tests/unit/request-purge.test.ts](../tests/unit/request-purge.test.ts), [tests/unit/garage-proof-retention.test.ts](../tests/unit/garage-proof-retention.test.ts) | ⚠️ durée des **demandes abouties** à fixer |
| Sécurité (art. 32) | Plaque, jetons de suivi et secrets TOTP chiffrés (AES-256-GCM, rotation des clés) ; jetons et sessions stockés en empreinte seulement ; IP en empreinte HMAC ; CSP stricte, HSTS ; double authentification des administrateurs ; « se déconnecter de tous les appareils » pour les garages | [tests/unit/plate.test.ts](../tests/unit/plate.test.ts), [tests/unit/security.test.ts](../tests/unit/security.test.ts), [tests/e2e/security.spec.ts](../tests/e2e/security.spec.ts), [tests/e2e/admin-totp.spec.ts](../tests/e2e/admin-totp.spec.ts), [tests/e2e/garage-sessions.spec.ts](../tests/e2e/garage-sessions.spec.ts) | ✅ |
| Aucune donnée personnelle envoyée à l'IA (règle 4) | Texte nettoyé des e-mails, téléphones et plaques avant envoi ([lib/text/redact.ts](../lib/text/redact.ts)) ; photos jamais envoyées ; nom et coordonnées jamais transmis | [tests/unit/redact.test.ts](../tests/unit/redact.test.ts), [tests/unit/photos-not-sent-to-ai.test.ts](../tests/unit/photos-not-sent-to-ai.test.ts) | ✅ |
| Aucune donnée personnelle dans les journaux | Aucun `console.*` dans `lib/` ni `app/` hors adaptateur de développement ; historique des notifications sans adresse ni contenu ; noms de fichiers stockés sans donnée personnelle | recherche dans le code (décembre 2026) | ✅ |
| Cookies (directive ePrivacy) | Uniquement nécessaires : `NEXT_LOCALE` (langue choisie, cookie de session), `garage_session`, `admin_session` (`httpOnly`, `Secure`). Aucun traceur de mesure d'audience ni de publicité : pas de bandeau de consentement | [tests/e2e/admin.spec.ts](../tests/e2e/admin.spec.ts) (attributs du cookie) | ✅ |
| Droit d'accès et portabilité (art. 15, 20) | Automobiliste : lien de suivi (consultation) ; export JSON complet `pnpm customer:export <e-mail ou téléphone>` (plaque en clair, sans jeton). Garage : espace garage | [tests/e2e/customer-rights.spec.ts](../tests/e2e/customer-rights.spec.ts) | ✅ |
| Droit à l'effacement (art. 17) | Automobiliste : `pnpm customer:delete <e-mail ou téléphone>` (toutes ses demandes, fichiers d'abord). Garage : `pnpm garage:delete <id>` (justificatifs compris). Annulation d'une demande par le lien de suivi | [tests/e2e/customer-rights.spec.ts](../tests/e2e/customer-rights.spec.ts), [tests/e2e/admin-garages.spec.ts](../tests/e2e/admin-garages.spec.ts) | ✅ |
| Rectification, limitation, opposition (art. 16, 18, 21) | Sur demande écrite au contact de la politique ; traitement manuel par l'équipe (base, administration) | — | ⚠️ procédure à écrire |
| Sous-traitants (art. 28) | Neon (base et stockage, UE), Resend (e-mail), OVHcloud / Twilio (SMS), Meta (WhatsApp), fournisseur d'IA (Vertex AI, point d'accès UE), hébergeur de l'application | — | ⚠️ contrats (DPA) à accepter ou signer à la création des comptes |
| Transferts hors UE (chap. V) | Resend (métadonnées aux États-Unis : clauses types, Data Privacy Framework), Meta, Twilio (support) | — | ⚠️ à confirmer avec le juriste |
| Protection dès la conception (art. 25) | Données personnelles visibles uniquement par les garages destinataires ; pages privées non indexées et sans Referer ; liens de suivi non devinables et expirants ; limites de demandes par contact et par IP | e2e des parcours, [tests/e2e/request.spec.ts](../tests/e2e/request.spec.ts) | ✅ |

## Points à décider ou à faire (hors logiciel)

1. **Responsable du traitement** : raison sociale, adresse, contact → paramètre `legal.controller`, registre, politique.
2. **Durée de conservation des demandes abouties** (rendez-vous confirmé) : aucune suppression automatique aujourd'hui. Proposition à valider : alignée sur la durée des demandes non abouties, ou sur une durée de preuve (ex. litiges) fixée avec le juriste ; puis un paramètre `retention.*` et la purge.
3. **Relecture juridique** de la politique de confidentialité et des conditions d'utilisation (S19), puis `legal.privacy_policy_reviewed = true`.
4. **Contrats de sous-traitance** (DPA) à accepter lors de la création de chaque compte fournisseur.
5. **Procédure écrite** de traitement des demandes d'exercice des droits (délai d'un mois, vérification d'identité, commandes ci-dessus).
6. **Analyse d'impact (AIPD)** : a priori non requise (pas de traitement à grande échelle de données sensibles, pas de profilage) ; à confirmer avec le juriste.
7. **Délégué à la protection des données** : a priori non obligatoire ; à confirmer.
