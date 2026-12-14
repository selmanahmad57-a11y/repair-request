/** Établissement tel que renvoyé par le registre du pays, réduit aux champs utiles à l'inscription (F8). */
export interface CompanyRecord {
  siret: string;
  /** Dénomination de l'entreprise (ou nom de l'entrepreneur individuel). */
  legalName: string;
  /** Enseigne ou nom commercial de l'établissement, s'il existe. */
  tradeName: string | null;
  /** Adresse complète telle que publiée. */
  address: string;
  postalCode: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Codes d'activité de l'établissement, dans chaque nomenclature publiée (ex. NAF rév. 2 « 45.20A », NAF 2025 « 95.31G »). */
  activityCodes: string[];
  establishmentActive: boolean;
  legalUnitActive: boolean;
  /** Diffusion partielle : certaines données sont masquées par le registre. */
  partialDiffusion: boolean;
}

export type RegistryLookup =
  | { status: "found"; record: CompanyRecord }
  /** Inconnu, ou non diffusible (absent de l'API publique). */
  | { status: "not_found" }
  /** Registre indisponible (limite de requêtes, délai dépassé, erreur) : rien n'est mis en cache. */
  | { status: "unavailable" };

export interface CompanyRegistry {
  lookup(siret: string): Promise<RegistryLookup>;
}
