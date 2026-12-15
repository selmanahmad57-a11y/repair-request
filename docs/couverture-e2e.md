# Couverture des parcours e2e (S19)

> Suite Playwright, projets « desktop » (Chrome) et « mobile » (Pixel 7), rejouée sur chaque pull request et sur main, contre une branche Neon éphémère. Décembre 2026 : 23 fichiers, 248 tests réussis en local (16,8 min). Intégrations remplacées par des faux (registre des entreprises, géocodage, e-mail/SMS/WhatsApp écrits dans une boîte de test, IA factice, stockage en mémoire).

| Fonction (cahier des charges) | Ce qui est vérifié | Fichiers |
|---|---|---|
| F1 Véhicule | Recherche en direct, sélection pas à pas, « Je ne sais pas », plaque facultative chiffrée, RTL | `vehicle.spec.ts`, `vehicle-search.spec.ts`, `request.spec.ts` |
| F2 Catalogue | Recherche tolérante (fautes, synonymes, langues), filtrage par énergie, recherches sans résultat enregistrées | `catalog-search.spec.ts`, `repair-catalog.spec.ts` |
| F3 Description | Texte analysé (fiche, estimation indicative, mode dégradé), voix, photos sans métadonnées, alertes de sécurité | `describe.spec.ts`, `voice-recording.spec.ts` |
| F4 Demande | Parcours en 4 étapes, choix des garages, limites par IP, lien de suivi, expiration | `request-journey.spec.ts`, `request.spec.ts` |
| F5 Réponse garage | Devis ferme, règle anti-annulation, refus avec motif, traduction du commentaire | `garage-quote.spec.ts` |
| F6 Rendez-vous | Choix du créneau, confirmation, rappel, annulations des deux côtés | `appointments.spec.ts` |
| F7 Notifications | Messages dans la langue de chaque destinataire (boîte de test) | `request-journey.spec.ts`, `appointments.spec.ts`, `garage.spec.ts` |
| F8 Garage | Inscription par SIRET (cas du registre), connexion par lien, profil, page publique multilingue, QR code | `garage.spec.ts`, `garage-profile.spec.ts` |
| F9 Administration | Connexion, TOTP, catalogue, recherches sans résultat, vérification des garages et justificatifs, indicateurs | `admin.spec.ts`, `admin-totp.spec.ts`, `admin-garages.spec.ts` |
| F10 Multilingue | Langue détectée, sélecteur, RTL, toutes les pages dans les 4 langues | `home.spec.ts`, `accessibility.spec.ts` |
| §9 Sécurité | CSP sans violation, en-têtes, tâches planifiées protégées, sessions garage | `security.spec.ts`, `garage-sessions.spec.ts` |
| §9 RGPD | Purge, politique de confidentialité, export et effacement | `retention.spec.ts`, `privacy.spec.ts`, `customer-rights.spec.ts` |
| §9 Accessibilité, performance | WCAG 2.1 AA sur toutes les pages, mobile 4G | `accessibility.spec.ts`, `performance.spec.ts` |

## Non couvert par la suite (et pourquoi)

- **Fournisseurs réels** (Vertex AI, Resend, OVHcloud/Twilio, WhatsApp, stockage Neon) : comptes pas encore créés ; adaptateurs couverts par des tests unitaires avec réponses simulées. À vérifier à l'activation de chaque compte (S20).
- **Qualité de l'IA réelle** : jeu de test qualité (`tests/unit/ai-quality-dataset.test.ts`), à rejouer avec le vrai modèle.
- **Lecteurs d'écran et vrais téléphones** : vérification manuelle (voir `docs/audit-accessibilite.md`).
