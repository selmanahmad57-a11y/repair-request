/**
 * F4, F8 — listes de référence des capacités d'un garage. Les clés sont fixées ici (libellés traduits dans
 * /messages, espace « GarageOptions ») ; les listes proposées et le contenu de chaque domaine sont des paramètres :
 * - vehicle.types : catégories de véhicules proposées, dans l'ordre (la première est présélectionnée à la création
 *   d'une demande). Chaque clé a un libellé (GarageOptions.vehicleTypes) et une définition (Vehicle.vehicleTypeHints)
 *   dans chaque langue, vérifiés par les tests ;
 * - garage.specialties : domaines de spécialité proposés → entrées du catalogue qui en relèvent ;
 * - garage.certifications : certifications que le garage peut déclarer.
 */
export const GARAGE_KINDS = ["general", "specialist"] as const;
export type GarageKind = (typeof GARAGE_KINDS)[number];

/** Clé d'une catégorie de véhicule (paramètre vehicle.types). */
export const VEHICLE_TYPE_KEY = /^[a-z][a-z0-9_]*$/;
export type VehicleType = string;

export const SPECIALTIES = [
  "bodywork",
  "glazing",
  "injection",
  "turbo",
  "automatic_gearbox",
  "air_conditioning",
  "electrical",
  "ev_hybrid",
  "tyres",
  "exhaust",
  "lpg",
] as const;
export type Specialty = (typeof SPECIALTIES)[number];

export const CERTIFICATIONS = ["electrical_qualification", "refrigerant_handling"] as const;
export type Certification = (typeof CERTIFICATIONS)[number];

/** Entrée du catalogue référencée par un paramètre : tout un système, une pièce ou un symptôme. */
export const CATALOG_REFERENCE = /^(system|item|symptom):[a-z0-9_]+$/;

/**
 * Clés de traduction d'une catégorie de véhicule : libellé (espace GarageOptions) et définition (espace Vehicle).
 * Les catégories viennent du paramètre vehicle.types ; les tests vérifient que chacune a les deux textes dans chaque
 * langue active (le type indiqué ne sert qu'au contrôle des clés de next-intl).
 */
export const vehicleTypeLabelKey = (key: VehicleType) => `vehicleTypes.${key}` as "vehicleTypes.car";
export const vehicleTypeHintKey = (key: VehicleType) => `vehicleTypeHints.${key}` as "vehicleTypeHints.car";
