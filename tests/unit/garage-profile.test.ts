import { describe, expect, it } from "vitest";
import { queryText, toGeoPoint } from "@/lib/geocoding/adapters/fr-geoplateforme";
import { timeDate, weekdayDate } from "@/lib/garages/format";
import { hoursFieldName, normalizeTime, parseProfileForm, type FormFields, type ProfileOptions } from "@/lib/garages/profile";
import { ENERGIES } from "@/lib/vehicles/selection";
import { missingProfileParts } from "@/lib/garages/completeness";
import { garageSlugBase, slugify } from "@/lib/garages/slug";

describe("adresse de la page publique", () => {
  it("translittère et simplifie", () => {
    expect(slugify("Garage de l'Étoile — Mécanique & Co")).toBe("garage-de-l-etoile-mecanique-co");
    expect(slugify("  --  ")).toBe("");
  });

  it("ajoute la ville sauf si le nom la contient déjà", () => {
    expect(garageSlugBase("Garage des Essais", "ANGERS")).toBe("garage-des-essais-angers");
    expect(garageSlugBase("Angers Auto Services", "Angers")).toBe("angers-auto-services");
    expect(garageSlugBase("Garage Saint-Serge", "Angers")).toBe("garage-saint-serge-angers");
  });

  it("nom en écriture non latine : « garage » suivi de la ville", () => {
    expect(garageSlugBase("مرآب النور", "Angers")).toBe("garage-angers");
    expect(garageSlugBase("مرآب النور", null)).toBe("garage");
  });

  it("limite la longueur sans couper un mot", () => {
    const slug = slugify("garage ".repeat(20));
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
    expect(slug.split("-").every((word) => word === "garage")).toBe(true);
  });
});

function fields(entries: Record<string, string | string[]>): FormFields {
  return {
    get: (name) => {
      const value = entries[name];
      return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
    },
    getAll: (name) => {
      const value = entries[name];
      return value === undefined ? [] : Array.isArray(value) ? value : [value];
    },
  };
}

const options: ProfileOptions = {
  itemIds: new Set([10, 11, 12]),
  spokenLanguages: ["fr", "en", "ar"],
  radiusMin: 1,
  radiusMax: 50,
  specialties: ["bodywork", "injection"],
  energies: ENERGIES,
  vehicleTypes: ["car", "van", "motorhome"],
  makeIds: new Set([3, 4]),
  certifications: ["electrical_qualification", "refrigerant_handling"],
};
/** Champs obligatoires (type de garage, au moins une énergie, un type de véhicule). */
const accepted = { kind: "general", energies: ["diesel"], vehicleTypes: ["car"] };
const capabilities = {
  kind: "general",
  specialties: [],
  acceptedEnergies: ["diesel"],
  acceptedVehicleTypes: ["car"],
  brandMakeIds: [],
  certifications: [],
};

describe("profil du garage : lecture du formulaire", () => {
  it("horaires avec pause de midi, journée continue, jour fermé", () => {
    const result = parseProfileForm(
      fields({
        [hoursFieldName(1, 0, "open")]: "08:00",
        [hoursFieldName(1, 0, "close")]: "12:00",
        [hoursFieldName(1, 1, "open")]: "14:00",
        [hoursFieldName(1, 1, "close")]: "18:30",
        // Samedi : une seule plage, saisie dans la colonne « après-midi » → journée continue (plage 0).
        [hoursFieldName(6, 1, "open")]: "9:00",
        [hoursFieldName(6, 1, "close")]: "17:00:00",
        radiusKm: "20",
        services: ["10", "12", "12", "99", "x"],
        languages: ["fr", "ar", "xx"],
        ...accepted,
      }),
      options,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        hours: [
          { weekday: 1, slot: 0, opensAt: "08:00", closesAt: "12:00" },
          { weekday: 1, slot: 1, opensAt: "14:00", closesAt: "18:30" },
          { weekday: 6, slot: 0, opensAt: "09:00", closesAt: "17:00" },
        ],
        serviceIds: [10, 12],
        languages: ["fr", "ar"],
        radiusKm: 20,
        ...capabilities,
      },
    });
  });

  it("erreurs par jour : incomplet, ordre, chevauchement, heure invalide", () => {
    const result = parseProfileForm(
      fields({
        [hoursFieldName(1, 0, "open")]: "08:00",
        [hoursFieldName(2, 0, "open")]: "12:00",
        [hoursFieldName(2, 0, "close")]: "08:00",
        [hoursFieldName(3, 0, "open")]: "08:00",
        [hoursFieldName(3, 0, "close")]: "13:00",
        [hoursFieldName(3, 1, "open")]: "12:30",
        [hoursFieldName(3, 1, "close")]: "18:00",
        [hoursFieldName(4, 0, "open")]: "25:00",
        [hoursFieldName(4, 0, "close")]: "26:00",
        radiusKm: "20",
        ...accepted,
      }),
      options,
    );
    expect(result).toEqual({ ok: false, errors: { hours: { 1: "incomplete", 2: "order", 3: "overlap", 4: "invalid" } } });
  });

  it("rayon : entier dans les bornes des paramètres", () => {
    expect(parseProfileForm(fields({ radiusKm: "0", ...accepted }), options)).toEqual({ ok: false, errors: { radius: "range" } });
    expect(parseProfileForm(fields({ radiusKm: "51", ...accepted }), options)).toEqual({ ok: false, errors: { radius: "range" } });
    expect(parseProfileForm(fields({ radiusKm: "12.5", ...accepted }), options)).toEqual({ ok: false, errors: { radius: "invalid" } });
    expect(parseProfileForm(fields(accepted), options)).toEqual({ ok: false, errors: { radius: "invalid" } });
    expect(parseProfileForm(fields({ radiusKm: "50", ...accepted }), options).ok).toBe(true);
  });

  it("spécialiste : domaines proposés uniquement, au moins un ; généraliste : domaines ignorés", () => {
    const specialist = parseProfileForm(
      fields({ radiusKm: "20", ...accepted, kind: "specialist", specialties: ["injection", "bodywork", "turbo"] }),
      options,
    );
    // « turbo » n'est pas proposé par le paramètre : ignoré. Ordre : celui du paramètre.
    expect(specialist.ok && specialist.value).toMatchObject({ kind: "specialist", specialties: ["bodywork", "injection"] });
    expect(parseProfileForm(fields({ radiusKm: "20", ...accepted, kind: "specialist", specialties: ["turbo"] }), options)).toEqual({
      ok: false,
      errors: { specialties: "required" },
    });
    const general = parseProfileForm(fields({ radiusKm: "20", ...accepted, kind: "general", specialties: ["injection"] }), options);
    expect(general.ok && general.value).toMatchObject({ kind: "general", specialties: [] });
    // Type obligatoire, sans valeur par défaut.
    expect(parseProfileForm(fields({ radiusKm: "20", ...accepted, kind: "admin" }), options)).toEqual({
      ok: false,
      errors: { kind: "required" },
    });
    expect(parseProfileForm(fields({ radiusKm: "20", energies: ["diesel"], vehicleTypes: ["car"] }), options)).toEqual({
      ok: false,
      errors: { kind: "required" },
    });
  });

  it("énergies et types de véhicules : au moins un de chaque, valeurs proposées uniquement", () => {
    expect(parseProfileForm(fields({ radiusKm: "20", kind: "general", energies: ["coal"], vehicleTypes: ["four_by_four"] }), options)).toEqual({
      ok: false,
      errors: { energies: "required", vehicleTypes: "required" },
    });
    const result = parseProfileForm(
      fields({ radiusKm: "20", kind: "general", energies: ["electric", "petrol"], vehicleTypes: ["van", "car"] }),
      options,
    );
    expect(result.ok && result.value).toMatchObject({ acceptedEnergies: ["petrol", "electric"], acceptedVehicleTypes: ["car", "van"] });
  });

  it("marques (facultatives) et certifications déclarées : valeurs connues uniquement", () => {
    const result = parseProfileForm(
      fields({ radiusKm: "20", ...accepted, brands: ["4", "4", "99", "x"], certifications: ["refrigerant_handling", "iso9001"] }),
      options,
    );
    expect(result.ok && result.value).toMatchObject({ brandMakeIds: [4], certifications: ["refrigerant_handling"] });
  });

  it("normalise les heures", () => {
    expect(normalizeTime("8:05")).toBe("08:05");
    expect(normalizeTime("08:05:00")).toBe("08:05");
    expect(normalizeTime("24:00")).toBeNull();
    expect(normalizeTime("8h")).toBeNull();
  });
});

describe("formatage des jours et heures", () => {
  it("jour ISO → date du bon jour de la semaine", () => {
    const names = ([1, 2, 3, 4, 5, 6, 7] as const).map((day) =>
      new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" }).format(weekdayDate(day)),
    );
    expect(names).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
  });
  it("heure « HH:MM » formatée selon la langue", () => {
    const options = { hour: "numeric", minute: "2-digit", timeZone: "UTC" } as const;
    expect(new Intl.DateTimeFormat("fr", options).format(timeDate("14:30"))).toBe("14:30");
    expect(new Intl.DateTimeFormat("en-US", options).format(timeDate("14:30"))).toMatch(/^2:30\sPM$/);
  });
});

describe("géocodage (Géoplateforme / Base Adresse Nationale)", () => {
  const payload = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [-0.558533, 47.468412] },
        properties: { label: "2 Boulevard du Roi René 49100 Angers", score: 0.9775, type: "housenumber" },
      },
    ],
    query: "2 boulevard du roi rene",
  };

  it("coordonnées [longitude, latitude] → latitude et longitude", () => {
    expect(toGeoPoint(payload, 0.5)).toEqual({
      latitude: 47.468412,
      longitude: -0.558533,
      score: 0.9775,
      label: "2 Boulevard du Roi René 49100 Angers",
    });
  });

  it("score insuffisant, aucun résultat ou réponse invalide : null", () => {
    expect(toGeoPoint(payload, 0.99)).toBeNull();
    expect(toGeoPoint({ features: [] }, 0.5)).toBeNull();
    expect(toGeoPoint({ erreur: "x" }, 0.5)).toBeNull();
  });

  it("complète l'adresse du code postal et de la ville s'ils manquent", () => {
    expect(queryText({ address: "12 RUE DES ESSAIS 49000 ANGERS", postalCode: "49000", city: "ANGERS" })).toBe(
      "12 RUE DES ESSAIS 49000 ANGERS",
    );
    expect(queryText({ address: "3 rue des Essais", postalCode: "49000", city: "Angers" })).toBe("3 rue des Essais 49000 Angers");
  });
});

describe("profil complet (F4, F8)", () => {
  const complete = { kind: "general", acceptedEnergies: ["diesel"], acceptedVehicleTypes: ["car"], hoursCount: 1 };

  it("complet : type choisi, au moins une énergie, un type de véhicule et une plage d'horaires", () => {
    expect(missingProfileParts(complete)).toEqual([]);
  });

  it("garage existant sans profil enregistré : tout manque (il n'accepte plus « tout »)", () => {
    expect(missingProfileParts({ kind: null, acceptedEnergies: null, acceptedVehicleTypes: null, hoursCount: 0 })).toEqual([
      "kind",
      "energies",
      "vehicleTypes",
      "hours",
    ]);
  });

  it("indique chaque partie manquante", () => {
    expect(missingProfileParts({ ...complete, kind: null })).toEqual(["kind"]);
    expect(missingProfileParts({ ...complete, acceptedEnergies: [] })).toEqual(["energies"]);
    expect(missingProfileParts({ ...complete, acceptedVehicleTypes: null })).toEqual(["vehicleTypes"]);
    expect(missingProfileParts({ ...complete, hoursCount: 0 })).toEqual(["hours"]);
  });
});
