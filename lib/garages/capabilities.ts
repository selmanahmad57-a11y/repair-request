/**
 * F4, F8 — listes de référence des capacités d'un garage. Les clés sont fixées ici (libellés traduits dans
 * /messages, espace « GarageOptions ») ; les listes proposées et le contenu de chaque domaine sont des paramètres :
 * - vehicle.types : types de véhicules proposés (le premier est présélectionné à la création d'une demande) ;
 * - garage.specialties : domaines de spécialité proposés → entrées du catalogue qui en relèvent ;
 * - garage.certifications : certifications que le garage peut déclarer.
 */
export const GARAGE_KINDS = ["general", "specialist"] as const;
export type GarageKind = (typeof GARAGE_KINDS)[number];

export const VEHICLE_TYPES = ["car", "van", "four_by_four", "motorhome"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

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
