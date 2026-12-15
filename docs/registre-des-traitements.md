# Registre des activités de traitement (article 30 du RGPD)

> **Projet à compléter et à faire relire par un juriste avant le lancement** (S19). Les champs marqués « à compléter » dépendent de l'entité qui exploitera la plateforme. Les durées indiquées sont les valeurs par défaut des paramètres (`settings`) : en cas de modification d'un paramètre, mettre ce registre à jour.

**Responsable du traitement** : à compléter (raison sociale, adresse, SIREN), puis le reporter dans le paramètre `legal.controller` affiché par la politique de confidentialité (`/<langue>/privacy`).
**Contact pour les données personnelles** : à compléter (adresse e-mail dédiée).
**Délégué à la protection des données** : non désigné (à confirmer selon l'activité).
**Dernière mise à jour** : décembre 2026.

## Mesures communes à tous les traitements

- Hébergement des données en UE : base Neon (PostgreSQL, région UE), stockage objet Neon (région du projet), hébergement applicatif en UE.
- Plaque d'immatriculation chiffrée en base (AES-256-GCM, rotation des clés). Jetons d'accès, de connexion et de session stockés sous forme d'empreinte seulement.
- Adresses IP jamais stockées en clair : empreinte HMAC pour les limites anti-abus, supprimée à la fin de la fenêtre.
- Aucune donnée personnelle dans les journaux ni dans les noms de fichiers stockés.
- Aucune donnée personnelle (nom, téléphone, e-mail, plaque) envoyée au fournisseur d'IA ; les photos ne lui sont jamais envoyées.
- En-têtes de sécurité (CSP stricte, HSTS…), administration protégée par mot de passe haché (scrypt) et seconde authentification, pages privées jamais indexées ni mises en cache.
- Purge automatique quotidienne selon les durées ci-dessous (`/api/jobs/purge`).

## 1. Demandes de devis des automobilistes (F1 à F6)

| Rubrique | Contenu |
|---|---|
| Finalité | Transmettre une demande de réparation à des garages choisis, recevoir leurs devis, confirmer un rendez-vous |
| Base légale | Exécution de mesures précontractuelles à la demande de la personne (art. 6.1.b) |
| Personnes concernées | Automobilistes |
| Données | Nom, e-mail et/ou téléphone, accord WhatsApp, langue ; véhicule (marque, modèle, génération, énergie, type) ; plaque (facultative, chiffrée) ; pannes choisies ; description libre (nettoyée des coordonnées), message vocal et sa transcription, photos sans métadonnées ; position arrondie ou ville ; disponibilités ; devis reçus ; rendez-vous ; motifs d'annulation |
| Destinataires | Garages choisis par l'automobiliste (coordonnées, plaque, demande) ; sous-traitants : hébergement et stockage (Neon), e-mail (Resend), SMS (OVHcloud ; Twilio en secours), WhatsApp (Meta), géocodage (Base Adresse Nationale, sans donnée d'identification) |
| Transferts hors UE | Resend : métadonnées des e-mails stockées aux États-Unis (clauses contractuelles types, Data Privacy Framework) ; Meta (WhatsApp) : selon son DPA ; Twilio : support hors UE possible (BCR) |
| Durées | Brouillon abandonné : 7 jours ; photos et messages vocaux : jusqu'à l'expiration de la demande ; demande non aboutie (expirée, annulée ou sans rendez-vous) : 6 mois, avec toutes ses données ; plaque : 30 jours après le rendez-vous ; demande aboutie : **durée à fixer** (proposition : 3 ans après le rendez-vous, soumise au juriste) |

## 2. Analyse de la description par l'IA (F3)

| Rubrique | Contenu |
|---|---|
| Finalité | Proposer des pannes probables et une estimation indicative à partir de la description libre ; traduire la description et les commentaires des garages |
| Base légale | Exécution de mesures précontractuelles (art. 6.1.b) |
| Personnes concernées | Automobilistes, garages (commentaires de devis) |
| Données | Texte de la description et transcription du message vocal, **nettoyés** des coordonnées et de la plaque avant envoi ; véhicule ; langue. Aucune photo, aucun nom, téléphone, e-mail ni plaque |
| Destinataires | Fournisseur d'IA (Google Vertex AI, point d'accès UE ; IA factice tant que le compte n'est pas créé) |
| Durées | Résultat conservé avec la demande (voir traitement 1) ; coût, modèle et version du prompt pour le suivi |

## 3. Comptes des garages et page publique (F8)

| Rubrique | Contenu |
|---|---|
| Finalité | Inscription des garages, vérification de l'entreprise, connexion, page publique, réception des demandes |
| Base légale | Exécution du contrat (conditions d'utilisation acceptées, art. 6.1.b) ; intérêt légitime pour la vérification (lutte contre la fraude, art. 6.1.f) |
| Personnes concernées | Représentants des garages (souvent des entrepreneurs individuels : données personnelles) |
| Données | SIRET, nom, adresse, coordonnées GPS, codes d'activité, e-mail de connexion, langue, profil (horaires, prestations, langues parlées, certifications déclarées), version des conditions acceptées, dates de connexion |
| Destinataires | Public (page du garage) ; automobilistes (garages proposés) ; sous-traitants : Neon, Resend ; sources consultées : API Recherche d'entreprises (registre public), Base Adresse Nationale |
| Durées | Tant que le compte existe ; suppression sur demande (`pnpm garage:delete`) ; liens de connexion et sessions supprimés à expiration ; cache du registre et du géocodage : selon leur durée de validité |

## 4. Vérification manuelle des garages (F9)

| Rubrique | Contenu |
|---|---|
| Finalité | Vérifier un garage dont les contrôles automatiques n'ont pas suffi |
| Base légale | Intérêt légitime (fiabilité de la plateforme, lutte contre la fraude, art. 6.1.f) |
| Données | Justificatif envoyé (extrait Kbis, avis de situation INSEE ; photos réencodées sans métadonnées) ; décision, date, administrateur, motif d'un refus |
| Destinataires | Administrateurs de la plateforme uniquement (consultation dans un bac à sable, jamais mise en cache) |
| Durées | Justificatif : **90 jours après la décision** ; décision (statut, date, motif) : conservée avec le compte du garage |

## 5. Notifications (F7)

| Rubrique | Contenu |
|---|---|
| Finalité | Prévenir chaque partie des étapes de la demande (envoi, devis, rendez-vous, rappel, annulation, expiration, vérification) |
| Base légale | Exécution des mesures précontractuelles ou du contrat (art. 6.1.b) |
| Données | Adresse e-mail ou numéro de téléphone, langue ; historique d'envoi **sans adresse ni contenu** (type, canal, statut, identifiant du fournisseur) |
| Destinataires | Resend, OVHcloud (ou Twilio), Meta (WhatsApp, seulement avec l'accord de l'automobiliste) |
| Durées | Historique : avec la demande ou le garage concerné |

## 6. Administration et sécurité

| Rubrique | Contenu |
|---|---|
| Finalité | Gestion du catalogue, vérification des garages, indicateurs ; protection contre les abus |
| Base légale | Intérêt légitime (art. 6.1.f) |
| Données | Comptes administrateurs (e-mail, empreinte du mot de passe, secret de seconde authentification chiffré, sessions) ; empreintes HMAC des adresses IP (limites anti-abus) ; recherches sans résultat (texte nettoyé, langue, véhicule) |
| Durées | Sessions : à expiration ; empreintes d'IP : fin de la fenêtre de limite ; recherches sans résultat : 90 jours |

## 7. Indicateurs (§10)

Calculés à la demande à partir des données ci-dessus, **sans aucune donnée personnelle affichée** (nombres, noms de garages, textes de recherche). Pas de traitement distinct ni de conservation supplémentaire.

## Droits des personnes

Accès, rectification, effacement, limitation, opposition, portabilité : demande au contact ci-dessus, identité vérifiée, réponse sous un mois. Pour un automobiliste : le lien de suivi permet de consulter et d'annuler la demande ; export JSON de toutes ses demandes par `pnpm customer:export <e-mail ou téléphone>` (accès, portabilité) ; effacement par `pnpm customer:delete <e-mail ou téléphone>`. Pour un garage : `pnpm garage:delete <id>`. Réclamation possible auprès de la CNIL. Contrôle d'ensemble : [audit-rgpd.md](audit-rgpd.md).
