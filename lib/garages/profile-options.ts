import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { listMakes } from "@/lib/vehicles/repository";
import { ENERGIES } from "@/lib/vehicles/selection";
import { SPECIALTIES } from "./capabilities";
import type { ProfileOptions } from "./profile";

/** F8 — listes proposées par le formulaire du profil (catalogue, paramètres, marques), pour l'affichage et le contrôle. */
export async function loadProfileOptions(locale: string) {
  const config = getConfig();
  const [catalog, makes, spokenLanguages, radiusDefault, radiusMin, radiusMax, specialties, vehicleTypes, certifications] =
    await Promise.all([
      loadCatalog(locale),
      listMakes(),
      config.getSetting("garage.spoken_languages"),
      config.getSetting("garage.radius_default_km"),
      config.getSetting("garage.radius_min_km"),
      config.getSetting("garage.radius_max_km"),
      config.getSetting("garage.specialties"),
      config.getSetting("vehicle.types"),
      config.getSetting("garage.certifications"),
    ]);
  const options: ProfileOptions = {
    itemIds: new Set(catalog.items.map((item) => item.id)),
    spokenLanguages,
    radiusMin,
    radiusMax,
    // Ordre de la liste du code : un objet jsonb ne conserve pas l'ordre de ses clés.
    specialties: SPECIALTIES.filter((key) => key in specialties),
    energies: ENERGIES,
    vehicleTypes,
    makeIds: new Set(makes.map((make) => make.id)),
    certifications,
  };
  return { options, catalog, makes, radiusDefault };
}

/** Champs à choix multiples du formulaire (réaffichés tels que saisis après une erreur). */
export const PROFILE_LISTS = ["services", "languages", "specialties", "energies", "vehicleTypes", "brands", "certifications"] as const;
export type ProfileList = (typeof PROFILE_LISTS)[number];
