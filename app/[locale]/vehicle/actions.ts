"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getConfig } from "@/lib/config";
import { checkPlate, sealPlate } from "@/lib/plate";
import { createDraftRequest } from "@/lib/requests/repository";
import { resolveVehicleSelection } from "@/lib/vehicles/resolve";
import { parseVehicleSelection } from "@/lib/vehicles/selection";

export interface VehicleFormState {
  error?: "invalidPlate" | "invalidVehicle";
  /** Saisie renvoyée pour la réafficher après une erreur (jamais loggée). */
  plate?: string;
}

/**
 * Fin de F1 : valide le véhicule (contre le référentiel, pas contre le formulaire) et la plaque facultative
 * (format du pays, en configuration), chiffre la plaque, crée la demande en brouillon puis redirige vers elle.
 */
export async function createRequestAction(_previous: VehicleFormState, form: FormData): Promise<VehicleFormState> {
  const fields = Object.fromEntries([...form.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const { vehicle } = await resolveVehicleSelection(parseVehicleSelection(fields));
  if (!vehicle) return { error: "invalidVehicle" };

  const config = getConfig();
  const country = await config.getCountry(await config.getSetting("platform.default_country"));
  const rawPlate = fields.plate ?? "";
  let plateEncrypted: string | null = null;
  if (rawPlate.trim() !== "") {
    const check = checkPlate(rawPlate, country.platePattern);
    if (!check.ok) return { error: "invalidPlate", plate: rawPlate };
    plateEncrypted = sealPlate(check.plate);
  }

  const locale = await getLocale();
  const id = await createDraftRequest({ language: locale, countryCode: country.code, vehicle, plateEncrypted });
  redirect({ href: `/request/${id}`, locale });
  return {};
}
