import { describe, expect, it } from "vitest";
import { isValidSiret, normalizeSiret } from "@/lib/company-registry/siret";
import { toCompanyRecord } from "@/lib/company-registry/adapters/fr-recherche-entreprises";
import { evaluateEligibility } from "@/lib/garages/eligibility";
import type { CompanyRecord } from "@/lib/company-registry/types";

describe("SIRET", () => {
  it("normalise les séparateurs courants", () => {
    expect(normalizeSiret(" 732 829 320.00074 ")).toBe("73282932000074");
    expect(normalizeSiret("732-829-320-00074")).toBe("73282932000074");
  });

  it("vérifie longueur et clé de Luhn", () => {
    expect(isValidSiret("73282932000074")).toBe(true);
    expect(isValidSiret("73282932000075")).toBe(false);
    expect(isValidSiret("7328293200007")).toBe(false);
    expect(isValidSiret("7328293200007a")).toBe(false);
  });

  it("applique l'exception La Poste (somme des chiffres multiple de 5)", () => {
    expect(isValidSiret("35600000000010")).toBe(true);
    expect(isValidSiret("35600000000011")).toBe(false);
  });
});

const establishment = {
  siret: "99900000100019",
  activite_principale: "45.20A",
  activite_principale_naf25: "95.31G",
  adresse: "12 RUE DES TESTS 49000 ANGERS",
  code_postal: "49000",
  libelle_commune: "ANGERS",
  latitude: "47.47",
  longitude: "-0.55",
  etat_administratif: "A",
  liste_enseignes: ["GARAGE DU TEST"],
  nom_commercial: null,
  statut_diffusion_etablissement: "O",
};

const payload = (overrides: Record<string, unknown> = {}, unit: Record<string, unknown> = {}) => ({
  results: [
    {
      nom_complet: "SOCIETE TEST (GARAGE DU TEST)",
      nom_raison_sociale: "SOCIETE TEST",
      etat_administratif: "A",
      statut_diffusion: "O",
      siege: { ...establishment, siret: "99900000200017" },
      matching_etablissements: [{ ...establishment, ...overrides }],
      ...unit,
    },
  ],
  total_results: 1,
});

describe("toCompanyRecord (API Recherche d'entreprises)", () => {
  it("extrait l'établissement demandé", () => {
    expect(toCompanyRecord(payload(), "99900000100019")).toEqual({
      siret: "99900000100019",
      legalName: "SOCIETE TEST",
      tradeName: "GARAGE DU TEST",
      address: "12 RUE DES TESTS 49000 ANGERS",
      postalCode: "49000",
      city: "ANGERS",
      latitude: 47.47,
      longitude: -0.55,
      activityCodes: ["45.20A", "95.31G"],
      establishmentActive: true,
      legalUnitActive: true,
      partialDiffusion: false,
    });
  });

  it("retrouve aussi le siège", () => {
    expect(toCompanyRecord(payload(), "99900000200017")?.siret).toBe("99900000200017");
  });

  it("renvoie null si le SIRET n'y figure pas ou si la réponse est invalide", () => {
    expect(toCompanyRecord(payload(), "99900000300015")).toBeNull();
    expect(toCompanyRecord({ results: [] }, "99900000100019")).toBeNull();
    expect(toCompanyRecord({ erreur: "x" }, "99900000100019")).toBeNull();
  });

  it("signale fermeture, diffusion partielle et coordonnées absentes", () => {
    const record = toCompanyRecord(
      payload(
        { etat_administratif: "F", statut_diffusion_etablissement: "P", latitude: null, longitude: "", liste_enseignes: null, nom_commercial: "NOM" },
        { etat_administratif: "C" },
      ),
      "99900000100019",
    );
    expect(record).toMatchObject({
      establishmentActive: false,
      legalUnitActive: false,
      partialDiffusion: true,
      latitude: null,
      longitude: null,
      tradeName: "NOM",
    });
  });
});

const record = (overrides: Partial<CompanyRecord> = {}): CompanyRecord => ({
  siret: "99900000100019",
  legalName: "SOCIETE TEST",
  tradeName: null,
  address: "",
  postalCode: null,
  city: null,
  latitude: null,
  longitude: null,
  activityCodes: ["45.20A"],
  establishmentActive: true,
  legalUnitActive: true,
  partialDiffusion: false,
  ...overrides,
});

describe("evaluateEligibility", () => {
  const allowed = ["45.20A", "45.20B", "95.31G", "95.31H"];

  it("valide un établissement actif au code autorisé, quelle qu'en soit la présentation", () => {
    expect(evaluateEligibility(record(), allowed)).toEqual({ status: "validated", reasons: [] });
    expect(evaluateEligibility(record({ activityCodes: ["4520b"] }), allowed).status).toBe("validated");
    expect(evaluateEligibility(record({ activityCodes: ["47.11F", "95.31H"] }), allowed).status).toBe("validated");
  });

  it("met à vérifier avec les motifs", () => {
    expect(
      evaluateEligibility(
        record({ establishmentActive: false, legalUnitActive: false, activityCodes: ["47.11F"], partialDiffusion: true }),
        allowed,
      ),
    ).toEqual({
      status: "pending_review",
      reasons: ["establishment_inactive", "legal_unit_inactive", "activity_not_allowed", "partial_diffusion"],
    });
    expect(evaluateEligibility(record({ activityCodes: [] }), allowed).reasons).toEqual(["activity_not_allowed"]);
  });

  it("met à vérifier un SIRET absent du registre", () => {
    expect(evaluateEligibility(null, allowed)).toEqual({ status: "pending_review", reasons: ["not_in_registry"] });
  });
});
