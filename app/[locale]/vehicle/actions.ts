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
import { resolveVehicleSelection } from "@/lib/vehicles/resolve";
import { parseVehicleSelection } from "@/lib/vehicles/selection";

export interface VehicleFormState {
  error?: "invalidPlate" | "invalidVehicle" | "rateLimited";
  /** Durée de la fenêtre de limite, pour le message « réessayez dans … ». */
  retryMinutes?: number;
  /** Saisie renvoyée pour la réafficher après une erreur (jamais loggée). */
  plate?: string;
  vehicleType?: VehicleType;
}

/**
 * Fin de F1 : valide le véhicule (contre le référentiel, pas contre le formulaire) et la plaque facultative
 * (format du pays, en configuration), applique la limite de création par adresse IP (paramètres), chiffre la plaque,
 * crée la demande en brouillon puis redirige vers sa page (jeton d'accès).
 */
export async function createRequestAction(_previous: VehicleFormState, form: FormData): Promise<VehicleFormState> {
  const fields = Object.fromEntries([...form.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const { vehicle } = await resolveVehicleSelection(parseVehicleSelection(fields));
  if (!vehicle) return { error: "invalidVehicle" };

  const config = getConfig();
  const [country, vehicleTypes] = await Promise.all([
    config.getSetting("platform.default_country").then((code) => config.getCountry(code)),
    config.getSetting("vehicle.types"),
  ]);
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

  const locale = await getLocale();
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
