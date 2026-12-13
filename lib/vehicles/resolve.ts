import { listGenerations, listMakes, listModels, listVariants } from "./repository";
import { UNKNOWN_GENERATION, type VehicleSelection } from "./selection";

/**
 * Confronte une sélection (URL ou formulaire) au référentiel : toute valeur incohérente avec l'étape
 * précédente (ex. modèle d'une autre marque) est ignorée. Utilisé par la page et par l'action serveur,
 * qui ne fait jamais confiance aux champs reçus.
 */
export async function resolveVehicleSelection(selection: VehicleSelection) {
  const makes = await listMakes();
  const make = makes.find((m) => m.id === selection.make);
  const models = make ? await listModels(make.id) : [];
  const model = models.find((m) => m.id === selection.model);
  const generations = model ? await listGenerations(model.id) : [];
  const generation = generations.find((g) => g.id === selection.generation);
  const generationDecided =
    model !== undefined && (generations.length === 0 || generation !== undefined || selection.generation === UNKNOWN_GENERATION);
  const energy = generationDecided ? selection.energy : undefined;
  const variants =
    model && energy && (generations.length === 0 || generation)
      ? await listVariants(model.id, generation?.id ?? null, energy)
      : [];
  const variant = variants.find((v) => v.id === selection.variant);
  const vehicle =
    make && model && generationDecided && energy
      ? {
          make,
          model,
          generation,
          energy,
          variant,
          // Une version connue fixe cylindrée et puissance ; sinon, valeurs saisies (facultatives).
          displacementCc: variant ? variant.displacementCc : (selection.displacementCc ?? null),
          powerHp: variant ? null : (selection.powerHp ?? null),
        }
      : undefined;
  return { makes, make, models, model, generations, generation, generationDecided, energy, variants, variant, vehicle };
}

export type ResolvedVehicle = NonNullable<Awaited<ReturnType<typeof resolveVehicleSelection>>["vehicle"]>;
