import { getTranslations } from "next-intl/server";
import type { JourneySummary } from "@/components/request/JourneyLayout";
import { completedProgressSteps, type ProgressStep } from "./journey";
import type { Journey } from "./journey-service";

/** Résumé d'une demande pour la colonne de droite (ordinateur) : véhicule, étape en cours, ce qui est déjà renseigné. */
export async function journeySummary(journey: Journey, current: ProgressStep): Promise<JourneySummary> {
  const [tv, tj] = await Promise.all([getTranslations("Vehicle"), getTranslations("Journey")]);
  const { request, state, recipients } = journey;
  const garages = [
    state.hasLocation ? (request.locationLabel ?? tj("location.approximate")) : null,
    recipients.length > 0 ? tj("aside.garages", { count: recipients.length }) : null,
  ].filter((part): part is string => part !== null);
  return {
    vehicle: [request.makeName, request.modelName, request.generationName, tv(`energies.${request.energy}`)].filter(
      (part): part is string => Boolean(part),
    ),
    current,
    done: completedProgressSteps(state),
    details: {
      ...(state.issueCount > 0 && { issues: tj("aside.issues", { count: state.issueCount }) }),
      ...(garages.length > 0 && { garages: garages.join(tj("aside.vehicleSeparator")) }),
    },
  };
}
