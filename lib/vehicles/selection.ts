import { z } from "zod";
import { vehicleEnergy } from "@/lib/db/schema";

export const ENERGIES = vehicleEnergy.enumValues;
export type Energy = (typeof ENERGIES)[number];

/** Valeur du champ « génération » quand l'automobiliste ne la connaît pas. */
export const UNKNOWN_GENERATION = "unknown";

const id = z.coerce.number().int().positive();
const optionalPositive = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : value),
  z.coerce.number().int().positive().optional(),
);
const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);

/** Sélection du véhicule lue dans l'URL (paramètres GET). Tout champ invalide est ignoré. */
export const vehicleSelectionSchema = z.object({
  make: id.optional().catch(undefined),
  model: id.optional().catch(undefined),
  generation: z.union([id, z.literal(UNKNOWN_GENERATION)]).optional().catch(undefined),
  energy: z.enum(ENERGIES).optional().catch(undefined),
  variant: id.optional().catch(undefined),
  displacementCc: optionalPositive.catch(undefined),
  powerHp: optionalPositive.catch(undefined),
});

export type VehicleSelection = z.infer<typeof vehicleSelectionSchema>;

export function parseVehicleSelection(params: Record<string, string | string[] | undefined>): VehicleSelection {
  return vehicleSelectionSchema.parse(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, first(v)])));
}
