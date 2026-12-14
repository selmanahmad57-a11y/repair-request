import { z } from "zod";
import type { CompanyRecord, CompanyRegistry, RegistryLookup } from "../types";

/**
 * France — API Recherche d'entreprises (DINUM, https://recherche-entreprises.api.gouv.fr, documentation /openapi.json).
 * Conditions vérifiées le 14/12/2026 : accès libre sans clé ; au plus 7 requêtes/s par IP (et 30/s par ASN), réponse
 * HTTP 429 avec Retry-After au-delà ; User-Agent explicite recommandé ; entreprises non diffusibles absentes de l'API.
 * Recherche directe par SIRET : q = 14 chiffres. Les réponses sont mises en cache (lib/company-registry/index.ts).
 */
const nullableString = z.string().nullish().transform((value) => value ?? null);

const establishmentSchema = z.object({
  siret: z.string(),
  activite_principale: nullableString,
  activite_principale_naf25: nullableString,
  adresse: nullableString,
  code_postal: nullableString,
  libelle_commune: nullableString,
  latitude: nullableString,
  longitude: nullableString,
  etat_administratif: nullableString,
  liste_enseignes: z.array(z.string()).nullish(),
  nom_commercial: nullableString,
  statut_diffusion_etablissement: nullableString,
});

const responseSchema = z.object({
  results: z.array(
    z.object({
      nom_complet: nullableString,
      nom_raison_sociale: nullableString,
      etat_administratif: nullableString,
      statut_diffusion: nullableString,
      siege: establishmentSchema.nullish(),
      matching_etablissements: z.array(establishmentSchema).nullish(),
    }),
  ),
});

const ACTIVE = "A";
const PARTIAL_DIFFUSION = "P";

const coordinate = (value: string | null) => {
  const number = value === null || value.trim() === "" ? Number.NaN : Number(value);
  return Number.isFinite(number) ? number : null;
};

/** Réponse de l'API → établissement demandé, ou null s'il n'y figure pas. */
export function toCompanyRecord(payload: unknown, siret: string): CompanyRecord | null {
  const parsed = responseSchema.safeParse(payload);
  if (!parsed.success) return null;
  for (const unit of parsed.data.results) {
    const establishment = [...(unit.matching_etablissements ?? []), ...(unit.siege ? [unit.siege] : [])].find(
      (candidate) => candidate.siret === siret,
    );
    if (!establishment) continue;
    const tradeName = establishment.liste_enseignes?.find((name) => name.trim()) ?? establishment.nom_commercial;
    return {
      siret,
      legalName: unit.nom_raison_sociale ?? unit.nom_complet ?? "",
      tradeName: tradeName?.trim() || null,
      address: establishment.adresse ?? "",
      postalCode: establishment.code_postal,
      city: establishment.libelle_commune,
      latitude: coordinate(establishment.latitude),
      longitude: coordinate(establishment.longitude),
      activityCodes: [establishment.activite_principale, establishment.activite_principale_naf25].filter(
        (code): code is string => Boolean(code),
      ),
      establishmentActive: establishment.etat_administratif === ACTIVE,
      legalUnitActive: unit.etat_administratif === ACTIVE,
      partialDiffusion:
        unit.statut_diffusion === PARTIAL_DIFFUSION || establishment.statut_diffusion_etablissement === PARTIAL_DIFFUSION,
    };
  }
  return null;
}

export function createFrenchRegistry(options: { baseUrl: string; userAgent: string; timeoutMs: number }): CompanyRegistry {
  return {
    async lookup(siret: string): Promise<RegistryLookup> {
      const url = new URL("/search", options.baseUrl);
      url.search = new URLSearchParams({
        q: siret,
        per_page: "1",
        minimal: "true",
        include: "siege,matching_etablissements",
      }).toString();
      try {
        const response = await fetch(url, {
          headers: { "User-Agent": options.userAgent, Accept: "application/json" },
          signal: AbortSignal.timeout(options.timeoutMs),
          cache: "no-store",
        });
        if (!response.ok) return { status: "unavailable" };
        const record = toCompanyRecord(await response.json(), siret);
        return record ? { status: "found", record } : { status: "not_found" };
      } catch {
        return { status: "unavailable" };
      }
    },
  };
}
