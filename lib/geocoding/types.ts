/** Adresse à géocoder (champs tels qu'enregistrés pour le garage). */
export interface AddressQuery {
  address: string;
  postalCode: string | null;
  city: string | null;
}

/** Point trouvé : coordonnées WGS 84, score de confiance (0 à 1) et adresse reconnue. */
export interface GeoPoint {
  latitude: number;
  longitude: number;
  score: number;
  label: string;
}

export type GeocodeResult =
  | { status: "found"; point: GeoPoint }
  /** Aucune adresse reconnue (ou score sous geocoder.min_score). */
  | { status: "not_found" }
  /** Service indisponible (limite de requêtes, délai dépassé, erreur) : rien n'est mis en cache. */
  | { status: "unavailable" };

export interface Geocoder {
  geocode(query: AddressQuery): Promise<GeocodeResult>;
}
