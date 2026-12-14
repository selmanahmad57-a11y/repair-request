/** F9 — motifs de refus d'un garage (communiqués au garage, traduits dans sa langue). */
export const REJECTION_REASONS = ["company_inactive", "activity_not_eligible", "identity_not_proven", "proof_not_received", "other"] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

export function parseRejection(value: FormDataEntryValue | null): RejectionReason | null {
  return (REJECTION_REASONS as readonly string[]).includes(String(value)) ? (value as RejectionReason) : null;
}
