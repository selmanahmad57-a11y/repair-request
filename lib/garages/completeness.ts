/**
 * F4, F8 — profil complet : type choisi (généraliste ou spécialiste), au moins une énergie, au moins un type de véhicule,
 * au moins une plage d'horaires. Sans profil complet, un garage n'est jamais proposé aux automobilistes et sa page
 * publique n'est pas visible ; son tableau de bord indique ce qui manque.
 */
export const PROFILE_PARTS = ["kind", "energies", "vehicleTypes", "hours"] as const;
export type ProfilePart = (typeof PROFILE_PARTS)[number];

export interface ProfileCompleteness {
  kind: string | null;
  acceptedEnergies: readonly string[] | null;
  acceptedVehicleTypes: readonly string[] | null;
  hoursCount: number;
}

/** Parties manquantes du profil, dans l'ordre du formulaire ; vide = profil complet. */
export function missingProfileParts(profile: ProfileCompleteness): ProfilePart[] {
  const present: Record<ProfilePart, boolean> = {
    kind: profile.kind !== null,
    energies: (profile.acceptedEnergies?.length ?? 0) > 0,
    vehicleTypes: (profile.acceptedVehicleTypes?.length ?? 0) > 0,
    hours: profile.hoursCount > 0,
  };
  return PROFILE_PARTS.filter((part) => !present[part]);
}
