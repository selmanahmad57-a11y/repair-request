"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { VehicleType } from "@/lib/garages/capabilities";
import { getConfig } from "@/lib/config";
import { getServerEnv } from "@/lib/env";
import { clientIp } from "@/lib/http/client-ip";
import { forgetPreferredGarage, preferredGarage } from "@/lib/garages/preferred";
import { checkPlate, sealPlate } from "@/lib/plate";
import { consumeRateLimit } from "@/lib/rate-limit";
import { createDraftRequest } from "@/lib/requests/repository";
import { listMakes, listModels } from "@/lib/vehicles/repository";
import { resolveVehicleSelection } from "@/lib/vehicles/resolve";
import { matchChoice } from "@/lib/vehicles/choice";
import { engineFiguresOutOfRange, parseVehicleSelection, type VehicleSelection } from "@/lib/vehicles/selection";

export interface VehicleFormState {
  error?: "invalidPlate" | "rateLimited";
  /** Durée de la fenêtre de limite, pour le message « réessayez dans … ». */
  retryMinutes?: number;
  /** Saisie renvoyée pour la réafficher après une erreur (jamais loggée). */
  plate?: string;
  vehicleType?: VehicleType;
}

/**
 * Marque et modèle saisis sans JavaScript (champs texte makeName / modelName) : retrouvés par leur nom, sans accents
 * ni casse. Un nom qui ne correspond plus au choix précédent l'emporte sur lui, et tout ce qui en dépendait est oublié.
 */
async function withTypedNames(selection: VehicleSelection, fields: Record<string, string>): Promise<VehicleSelection> {
  let result = selection;
  const makes = await listMakes();
  const typedMake = fields.makeName?.trim() ? matchChoice(makes, fields.makeName) : undefined;
  if (fields.makeName?.trim() && typedMake?.id !== result.make) {
    result = { make: typedMake?.id, energy: result.energy };
  }
  if (result.make && fields.modelName?.trim()) {
    const typedModel = matchChoice(await listModels(result.make), fields.modelName);
    if (typedModel?.id !== result.model) result = { make: result.make, model: typedModel?.id, energy: result.energy };
  }
  return result;
}

/** Sélection en paramètres d'URL (page du véhicule), sans les champs vides. */
function selectionQuery(selection: VehicleSelection): Record<string, string> {
  return Object.fromEntries(
    Object.entries(selection)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  );
}

/**
 * Fin de F1 : valide le véhicule (contre le référentiel, pas contre le formulaire) et la plaque facultative
 * (format du pays, en configuration), applique la limite de création par adresse IP (paramètres), chiffre la plaque,
 * vérifie la cylindrée et la puissance (bornes en paramètres), crée la demande en brouillon puis redirige vers sa page (jeton d'accès).
 */
export async function createRequestAction(_previous: VehicleFormState, form: FormData): Promise<VehicleFormState> {
  const fields = Object.fromEntries([...form.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const selection = await withTypedNames(parseVehicleSelection(fields), fields);
  const { vehicle } = await resolveVehicleSelection(selection);
  const locale = await getLocale();
  const config = getConfig();
  const [country, vehicleTypes, displacementCc, powerHp] = await Promise.all([
    config.getSetting("platform.default_country").then((code) => config.getCountry(code)),
    config.getSetting("vehicle.types"),
    config.getSetting("vehicle.displacement_cc_range"),
    config.getSetting("vehicle.power_hp_range"),
  ]);
  // Retour à la page avec la sélection, qui affiche le champ suivant ou l'erreur, sans rien enregistrer, si :
  // - le véhicule est incomplet (sélection sans JavaScript) ;
  // - le véhicule vient d'être complété : type et plaque n'étaient pas encore proposés (champ vehicleType absent) ;
  // - la cylindrée ou la puissance sort des bornes réalistes (paramètres).
  if (!vehicle || fields.vehicleType === undefined || engineFiguresOutOfRange(selection, { displacementCc, powerHp }).length > 0) {
    redirect({ href: { pathname: "/vehicle", query: selectionQuery(selection) }, locale });
    return {};
  }
  // Type proposé par le paramètre vehicle.types ; sinon (formulaire modifié) le premier, présélectionné.
  const vehicleType = vehicleTypes.find((type) => type === fields.vehicleType) ?? vehicleTypes[0]!;
  const rawPlate = fields.plate ?? "";
  let plateEncrypted: string | null = null;
  if (rawPlate.trim() !== "") {
    const check = checkPlate(rawPlate, country.platePattern);
    if (!check.ok) return { error: "invalidPlate", plate: rawPlate, vehicleType };
    plateEncrypted = sealPlate(check.plate);
  }

  const [limit, windowMinutes] = await Promise.all([
    config.getSetting("request.create_limit_per_ip"),
    config.getSetting("request.create_limit_window_minutes"),
  ]);
  const allowed = await consumeRateLimit(
    { action: "request.create", limit, windowMinutes },
    clientIp(await headers(), getServerEnv().CLIENT_IP_HEADER),
  );
  if (!allowed) return { error: "rateLimited", retryMinutes: windowMinutes, plate: rawPlate, vehicleType };

  // Garage choisi depuis sa page publique (s'il est toujours validé) : enregistré avec la demande.
  const preferred = await preferredGarage();
  const token = await createDraftRequest({
    language: locale,
    countryCode: country.code,
    vehicle,
    vehicleType,
    plateEncrypted,
    preferredGarageId: preferred?.id ?? null,
  });
  if (preferred) await forgetPreferredGarage();
  redirect({ href: `/request/${token}`, locale });
  return {};
}
