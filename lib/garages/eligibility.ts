import type { CompanyRecord } from "@/lib/company-registry/types";

export type ReviewReason =
  | "establishment_inactive"
  | "legal_unit_inactive"
  | "activity_not_allowed"
  | "not_in_registry"
  | "partial_diffusion";

export interface Eligibility {
  status: "validated" | "pending_review";
  reasons: ReviewReason[];
}

/** « 45.20A », « 4520a », « 45 20 A » → « 4520A » : comparaison indépendante de la présentation. */
const normalizeCode = (code: string) => code.replace(/[\s.]/g, "").toUpperCase();

/**
 * F8 — contrôles automatiques : établissement et entreprise actifs, code d'activité dans la liste autorisée du pays
 * (garage.allowed_activity_codes, dans l'une des nomenclatures publiées). Tout échec → vérification manuelle (F9).
 */
export function evaluateEligibility(record: CompanyRecord | null, allowedCodes: string[]): Eligibility {
  if (!record) return { status: "pending_review", reasons: ["not_in_registry"] };
  const reasons: ReviewReason[] = [];
  if (!record.establishmentActive) reasons.push("establishment_inactive");
  if (!record.legalUnitActive) reasons.push("legal_unit_inactive");
  const allowed = new Set(allowedCodes.map(normalizeCode));
  if (!record.activityCodes.some((code) => allowed.has(normalizeCode(code)))) reasons.push("activity_not_allowed");
  if (record.partialDiffusion) reasons.push("partial_diffusion");
  return { status: reasons.length === 0 ? "validated" : "pending_review", reasons };
}
