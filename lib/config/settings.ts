import { z } from "zod";
import { bucketName } from "@/lib/env-schema";
import { CHANNELS, NOTIFICATION_TYPES } from "@/lib/notify/channels";
import { CATALOG_REFERENCE, CERTIFICATIONS, SPECIALTIES, VEHICLE_TYPE_KEY } from "@/lib/garages/capabilities";
import { SAFETY_TOPICS } from "@/lib/safety/topics";

/**
 * Registre des paramètres métier : uniquement les clés et la forme attendue.
 * Les VALEURS sont en base (table settings), jamais dans le code.
 * Ajouter un paramètre = une entrée ici + une ligne de seed/migration de données.
 */
const positiveInteger = z.number().int().positive();
/** Intervalle d'entiers positifs, bornes comprises. */
const integerRange = z
  .object({ min: positiveInteger, max: positiveInteger })
  .refine((range) => range.min < range.max, "min doit être inférieur à max");

export const settingSchemas = {
  /** Anti-abus — nombre maximal de demandes créées par adresse IP dans la fenêtre ci-dessous. */
  "request.create_limit_per_ip": positiveInteger,
  /** Anti-abus — durée de la fenêtre de la limite par adresse IP. */
  "request.create_limit_window_minutes": positiveInteger,
  /** F4 — délai avant expiration d'une demande sans réponse. */
  "request.expiry_hours": positiveInteger,
  /** F4 — nombre maximal de garages destinataires d'une demande. */
  "request.max_garages": positiveInteger,
  /** F4 — nombre maximal de pannes du catalogue dans une demande. */
  "request.max_issues": positiveInteger,
  /** F4 — décimales conservées de la position du client (2 ≈ 1 km) : jamais la position exacte. */
  // hardcode-ok: au-delà de 6 décimales (≈ 10 cm), la précision n'a plus de sens
  "request.location_decimals": z.number().int().min(0).max(6),
  /** F4 — longueur maximale (caractères) du nom et des disponibilités saisis à l'étape contact. */
  "request.name_max_length": positiveInteger,
  "request.availability_max_length": positiveInteger,
  /** Anti-abus — envois de demandes par adresse IP dans la fenêtre. */
  "request.send_limit_per_ip": positiveInteger,
  "request.send_limit_window_minutes": positiveInteger,
  /** F4 — version des conditions acceptées par l'automobiliste à l'envoi. */
  "customer.terms_version": z.string().min(1),
  /** F4 — indicatif téléphonique du pays (sans « + ») : un numéro national « 0… » devient « +<indicatif>… ». */
  // Texte de chiffres : la colonne jsonb, relue par Drizzle, peut le rendre sous forme de nombre (« "33" » → 33).
  "phone.calling_code": z.coerce.string().regex(/^[1-9]\d{0,3}$/),
  /** F5 — nombre maximal de créneaux proposés dans un devis. */
  "quote.max_slots": positiveInteger,
  /** F5 — un créneau commence au plus tôt ce nombre d'heures après la réponse… */
  "quote.slot_min_hours_ahead": positiveInteger,
  /** F5 — … et au plus tard ce nombre de jours après. */
  "quote.slot_max_days_ahead": positiveInteger,
  /** F5 — délai de commande des pièces maximal (jours). */
  "quote.parts_delay_max_days": positiveInteger,
  /** F5 — prix maximal d'un devis, en unités de la monnaie du pays (garde-fou contre les fautes de frappe). */
  "quote.price_max": positiveInteger,
  /** F5 — longueur maximale du commentaire du garage. */
  "quote.comment_max_length": positiveInteger,
  /** F5 — afficher aussi le prix hors taxes au client (selon le pays). */
  "quote.show_price_excl_vat": z.boolean(),
  /** F9 — taille maximale du justificatif d'un garage (Kbis, avis INSEE), en octets. */
  "garage.proof_max_bytes": positiveInteger,
  /** §10 — un garage est « actif » s'il a répondu à une demande dans ce nombre de jours. */
  "kpi.active_garage_days": positiveInteger,
  /** §10 — périodes proposées dans le tableau des indicateurs (jours). */
  "kpi.periods_days": z.array(positiveInteger).min(1),
  /** §10 — réponse « rapide » : premier devis en moins de ce nombre d'heures. */
  "kpi.quick_answer_hours": positiveInteger,
  /** §10 — nombre de recherches sans résultat les plus fréquentes affichées. */
  "kpi.top_misses": positiveInteger,
  /** §10 — seuils de décision (3 mois après le lancement) : arrêt et feu vert. */
  "kpi.stop_min_active_garages": positiveInteger,
  "kpi.stop_min_requests": positiveInteger,
  "kpi.go_min_active_garages": positiveInteger,
  // hardcode-ok: pourcentage
  "kpi.go_min_quick_answer_percent": positiveInteger.max(100),
  /** §10 — coût estimé d'un SMS envoyé (montant et monnaie), pour le coût par demande. */
  "notify.sms_unit_cost": z.object({ amount: z.number().nonnegative(), currency: z.string().regex(/^[A-Z]{3}$/) }),
  /** F6 — délai du rappel avant le rendez-vous. */
  "appointment.reminder_hours_before": positiveInteger,
  /** §9 — conservation des demandes non abouties. */
  "retention.unfinished_request_months": positiveInteger,
  /** §9, F9 — suppression des justificatifs des garages, en jours après la décision de vérification. */
  "retention.garage_proof_days_after_review": positiveInteger,
  /** §9 — suppression des brouillons de demande abandonnés (sans modification depuis ce nombre de jours). */
  "retention.draft_days": positiveInteger,
  /** §9 — suppression des recherches sans résultat, en jours après la recherche. */
  "retention.search_miss_days": positiveInteger,
  /** §9 — nombre maximal d'éléments supprimés par passage de la purge (la suite au passage suivant). */
  "retention.purge_batch_size": positiveInteger,
  /** §9 — suppression de la plaque après le rendez-vous. */
  "retention.plate_days_after_appointment": positiveInteger,
  /**
   * §9 — responsable du traitement affiché dans la politique de confidentialité. Champ vide : « à compléter » est
   * affiché, tant que l'entité qui exploitera la plateforme n'est pas fixée.
   */
  "legal.controller": z.object({ name: z.string(), address: z.string(), email: z.union([z.literal(""), z.email()]) }),
  /** §9 — date de dernière mise à jour de la politique de confidentialité (AAAA-MM-JJ). */
  "legal.privacy_policy_updated": z.iso.date(),
  /** §9 — politique relue par un juriste : tant que ce n'est pas le cas, la page l'indique comme projet. */
  "legal.privacy_policy_reviewed": z.boolean(),
  /** §9 — conditions d'utilisation relues par un juriste : tant que ce n'est pas le cas, la page les annonce comme projet. */
  "legal.terms_reviewed": z.boolean(),
  /** F3 — durée maximale d'un message vocal. */
  "media.voice_max_seconds": positiveInteger,
  /** F3 — nombre maximal de photos. */
  "media.photos_max": positiveInteger,
  /** F3 — taille maximale d'une photo reçue (octets, après réduction dans le navigateur). */
  "media.photo_max_bytes": positiveInteger,
  /** F3 — plus grand côté d'une photo (pixels), dans le navigateur puis à l'enregistrement. */
  "media.photo_max_dimension": positiveInteger,
  /** F3 — qualité JPEG des photos enregistrées (1 à 100). */
  // hardcode-ok: borne de l'échelle de qualité JPEG
  "media.photo_jpeg_quality": positiveInteger.max(100),
  /** F3 — taille maximale d'un message vocal reçu (octets). */
  "media.voice_max_bytes": positiveInteger,
  /** F3 — délai maximal d'un appel au stockage objet, en millisecondes. */
  "media.storage_timeout_ms": positiveInteger,
  /** Stockage — compartiment du stockage objet de Neon (déclaré dans neon.ts), si NEON_STORAGE_BUCKET est absente. */
  "media.storage_bucket": bucketName,
  /** F2 — longueur minimale avant suggestions. */
  "search.min_query_length": positiveInteger,
  /**
   * F2 — symptômes fréquents affichés d'emblée à l'étape « panne », par ordre de priorité (clés du catalogue). Ceux qui
   * ne conviennent pas au véhicule sont sautés ; on en garde au plus catalog.frequent_symptoms_max.
   */
  "catalog.frequent_symptoms": z.array(z.string().regex(/^[a-z0-9_]+$/)).min(1),
  /** F2 — nombre de symptômes « Les plus demandés » affichés. */
  "catalog.frequent_symptoms_max": positiveInteger,
  /**
   * F2 — mots vides ignorés par la recherche du catalogue, par langue (« ça », « quand », « je »…), retirés de la
   * requête et des libellés après normalisation (accents, casse).
   */
  "search.stop_words": z.record(z.string(), z.array(z.string().trim().min(1))),
  /** F1 — nombre maximal de suggestions de la recherche véhicule. */
  "search.max_suggestions": positiveInteger,
  /** F1 — similarité minimale (pg_trgm word_similarity, entre 0 et 1) pour proposer un véhicule. */
  "search.vehicle_min_similarity": z.number().gt(0).lte(1),
  /** F1 — longueur minimale d'un mot pour tolérer une faute de frappe sur l'énergie (« disel »). */
  "search.typo_min_word_length": positiveInteger,
  /** F2 — similarité minimale (pg_trgm word_similarity, entre 0 et 1) pour proposer une entrée du catalogue. */
  "search.catalog_min_similarity": z.number().gt(0).lte(1),
  /** F2 — ne garder que les résultats dont le score atteint cette part du meilleur score (entre 0 et 1). */
  "search.catalog_relative_cutoff": z.number().gt(0).lte(1),
  /**
   * F2 — poids du sens inverse (un libellé ou synonyme contenu dans une phrase plus longue : « la voiture tire à gauche »
   * contient « tire à gauche »), entre 0 et 1, et longueur minimale du terme pour l'appliquer.
   */
  "search.catalog_reverse_weight": z.number().gt(0).lte(1),
  "search.catalog_reverse_min_length": positiveInteger,
  /** F2 — nombre maximal de résultats de la recherche dans le catalogue. */
  "search.catalog_max_results": positiveInteger,
  /** F2 — longueur maximale (caractères) d'une recherche dans le catalogue ; au-delà, elle est tronquée. */
  "search.max_query_length": positiveInteger,
  /** F2 — anti-abus : recherches sans résultat enregistrées au plus par adresse IP dans la fenêtre ci-dessous. */
  "search.miss_limit_per_ip": positiveInteger,
  /** F2 — anti-abus : durée de la fenêtre de la limite d'enregistrement des recherches sans résultat. */
  "search.miss_limit_window_minutes": positiveInteger,
  /** F9 — durée d'une session d'administration. */
  "admin.session_hours": positiveInteger,
  /** F9 — anti-abus : tentatives de connexion à l'administration par adresse IP dans la fenêtre ci-dessous. */
  "admin.login_limit_per_ip": positiveInteger,
  /** F9 — anti-abus : durée de la fenêtre de la limite de connexion. */
  "admin.login_limit_window_minutes": positiveInteger,
  /** §9 — durée laissée pour saisir le code TOTP après le mot de passe (session en attente). */
  "admin.totp_challenge_minutes": positiveInteger,
  /** §9 — anti-abus : codes TOTP essayés au plus par compte dans la fenêtre admin.login_limit_window_minutes. */
  "admin.totp_attempts_limit": positiveInteger,
  /** §9 — pas de 30 s acceptés de part et d'autre du pas courant (décalage d'horloge du téléphone). */
  "admin.totp_window_steps": z.number().int().min(0),
  /** F9 — longueur minimale du mot de passe d'un administrateur. */
  "admin.password_min_length": positiveInteger,
  /** F9 — nombre maximal de pièces probables proposées pour un symptôme dans le formulaire. */
  "admin.max_probable_items": positiveInteger,
  /** F9 — longueur maximale (caractères) d'un libellé ou d'un synonyme du catalogue. */
  "admin.label_max_length": positiveInteger,
  /** F9 — nombre maximal de recherches sans résultat (regroupées) affichées. */
  "admin.misses_max_rows": positiveInteger,
  /** Pays de la plateforme (format de plaque, monnaie…) tant qu'un seul pays est ouvert. */
  "platform.default_country": z.string().regex(/^[A-Z]{2}$/, "code pays ISO 3166-1 alpha-2"),
  /** F8 — durée de validité d'une réponse du registre des entreprises en cache. */
  "garage.registry_cache_hours": positiveInteger,
  /** F8 — délai maximal d'une requête au registre des entreprises, en millisecondes. */
  "garage.registry_timeout_ms": positiveInteger,
  /** F8 — anti-abus : recherches de SIRET par adresse IP dans la fenêtre ci-dessous. */
  "garage.lookup_limit_per_ip": positiveInteger,
  "garage.lookup_limit_window_minutes": positiveInteger,
  /** F8 — anti-abus : inscriptions par adresse IP dans la fenêtre ci-dessous. */
  "garage.signup_limit_per_ip": positiveInteger,
  "garage.signup_limit_window_minutes": positiveInteger,
  /** F8 — anti-abus : demandes de lien de connexion par adresse IP dans la fenêtre ci-dessous. */
  "garage.login_limit_per_ip": positiveInteger,
  "garage.login_limit_window_minutes": positiveInteger,
  /** F8 — durée de validité d'un lien de connexion envoyé par e-mail. */
  "garage.login_link_minutes": positiveInteger,
  /** F8 — durée d'une session de garage. */
  "garage.session_days": positiveInteger,
  /** F8 — longueur maximale (caractères) d'un champ saisi à l'inscription (nom, adresse, ville). */
  "garage.text_max_length": positiveInteger,
  /** F8 — version des conditions d'utilisation acceptées à l'inscription (enregistrée avec le garage). */
  "garage.terms_version": z.string().min(1),
  /** F8 — codes d'activité autorisés pour la validation automatique (par pays). */
  "garage.allowed_activity_codes": z.array(z.string().min(1)).min(1),
  /** F8 — rayon d'intervention proposé par défaut, minimal et maximal (km). */
  "garage.radius_default_km": positiveInteger,
  "garage.radius_min_km": positiveInteger,
  "garage.radius_max_km": positiveInteger,
  /** F8 — langues que le garage peut déclarer parler (codes ISO 639-1, noms affichés par Intl dans la langue du visiteur). */
  /**
   * F1, F4, F8 — catégories de véhicules proposées, dans l'ordre (la première est présélectionnée à la création d'une
   * demande). Elles ne se chevauchent pas : une par genre de la carte grise (voiture, utilitaire, camping-car…).
   */
  "vehicle.types": z
    .array(z.string().regex(VEHICLE_TYPE_KEY))
    .min(1)
    .refine((types) => new Set(types).size === types.length, "catégorie en double"),
  /** F1 — bornes acceptées pour la cylindrée (cm³) et la puissance (ch) saisies à la main, comprises. */
  "vehicle.displacement_cc_range": integerRange,
  "vehicle.power_hp_range": integerRange,
  /**
   * F4, F8 — domaines de spécialité proposés aux garages, et entrées du catalogue qui relèvent de chacun
   * (« system:<clé> », « item:<clé> », « symptom:<clé> ») ; un spécialiste ne reçoit que les demandes de ses domaines.
   */
  "garage.specialties": z.partialRecord(z.enum(SPECIALTIES), z.array(z.string().regex(CATALOG_REFERENCE)).min(1)),
  /** F8 — certifications que le garage peut déclarer (affichées « déclarées par le garage », non vérifiées). */
  "garage.certifications": z.array(z.enum(CERTIFICATIONS)),
  "garage.spoken_languages": z.array(z.string().regex(/^[a-z]{2,3}$/, "code ISO 639")).min(1),
  /** F8 — durée de validité d'un résultat de géocodage en cache. */
  "geocoder.cache_days": positiveInteger,
  /** F8 — délai maximal d'une requête au service de géocodage, en millisecondes. */
  "geocoder.timeout_ms": positiveInteger,
  /** F8 — score minimal (entre 0 et 1) pour accepter le premier résultat du géocodage. */
  "geocoder.min_score": z.number().gt(0).lte(1),
  /** F7 — délai maximal d'une requête au fournisseur d'e-mail ou de SMS, en millisecondes. */
  "notify.timeout_ms": positiveInteger,
  /** F7 — canaux par type de notification, par ordre de préférence (le premier joignable ; les suivants en secours). */
  "notify.channels": z.record(
    z.enum(NOTIFICATION_TYPES),
    z
      .array(z.enum(CHANNELS))
      .min(1)
      .refine((list) => new Set(list).size === list.length, "canal en double"),
  ),
  /** F7 — nombre maximal de segments par SMS (coût) : un SMS plus long est refusé, le canal suivant prend le relais. */
  "notify.sms_max_segments": positiveInteger,
  /** F7 — modèles WhatsApp (catégorie « utility ») approuvés par Meta, par type de notification. */
  "notify.whatsapp_templates": z.partialRecord(z.enum(NOTIFICATION_TYPES), z.string().regex(/^[a-z0-9_]+$/, "nom de modèle WhatsApp")),
  /** F7 — code de langue des modèles WhatsApp pour chaque langue de l'interface (ex. pt → pt_PT). */
  "notify.whatsapp_languages": z.record(z.string(), z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/, "code de langue WhatsApp")),
  /** F3 — longueur minimale et maximale (caractères) d'une description libre. */
  "ai.description_min_length": positiveInteger,
  "ai.description_max_length": positiveInteger,
  /** F3 — nombre maximal d'entrées du catalogue proposées par l'IA. */
  "ai.max_proposals": positiveInteger,
  /** F3 — confiance minimale (entre 0 et 1) pour proposer une entrée ; en dessous, la demande est « à préciser ». */
  "ai.min_confidence": z.number().gt(0).lte(1),
  /** F3 — plafond de coût par demande : nombre maximal d'analyses IA d'une même demande. */
  "ai.max_analyses_per_request": positiveInteger,
  /** F3 — anti-abus : analyses IA par adresse IP dans la fenêtre ci-dessous. */
  "ai.analysis_limit_per_ip": positiveInteger,
  "ai.analysis_limit_window_minutes": positiveInteger,
  /**
   * F2, F3 — alertes de sécurité « ne roulez pas si… », par thème (freinage, direction, pneus) : entrées du catalogue qui
   * déclenchent chaque alerte (« system:<clé> » pour tout un système, « item:<clé> », « symptom:<clé> »).
   */
  "safety.alerts": z.record(z.enum(SAFETY_TOPICS), z.array(z.string().regex(CATALOG_REFERENCE)).min(1)),
  /** F3 — délai maximal d'un appel au fournisseur d'IA, en millisecondes. */
  "ai.timeout_ms": positiveInteger,
  /** §8 — version utilisée de chaque prompt de /prompts (changer de version = changer ce paramètre). */
  "ai.prompt_versions": z.record(z.string().regex(/^[a-z0-9-]+$/), positiveInteger),
  /** §8 — prix des modèles, pour enregistrer le coût de chaque analyse. */
  "ai.model_prices": z.record(
    z.string().min(1),
    z.object({
      currency: z.string().regex(/^[A-Z]{3}$/),
      inputPerMillionTokens: z.number().nonnegative(),
      outputPerMillionTokens: z.number().nonnegative(),
      audioPerMinute: z.number().nonnegative(),
    }),
  ),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingSchemas)[K]>;

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(settingSchemas, key);
}
