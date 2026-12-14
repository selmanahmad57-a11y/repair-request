import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ProfileForm } from "@/components/garage/ProfileForm";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireGarage } from "@/lib/garages/auth";
import { weekdayDate } from "@/lib/garages/format";
import { WEEKDAYS } from "@/lib/garages/profile";
import { loadProfileOptions } from "@/lib/garages/profile-options";
import { getGarageProfile } from "@/lib/garages/profile-repository";
import { getGarage } from "@/lib/garages/repository";

/** F8 — profil du garage : horaires (pause de midi), prestations, type et spécialités, énergies et véhicules acceptés, marques, certifications, langues, rayon. */
export default async function GarageProfilePage({ params, searchParams }: PageProps<"/[locale]/garage/profile">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const garageId = await requireGarage(locale);
  const [garage, profile, { options, catalog, makes, radiusDefault }] = await Promise.all([
    getGarage(garageId),
    getGarageProfile(garageId),
    loadProfileOptions(locale),
  ]);
  if (!garage) notFound();
  const t = await getTranslations("Garage.profile");
  const format = await getFormatter();
  const languageNames = new Intl.DisplayNames([locale], { type: "language" });
  const collator = new Intl.Collator(locale);

  return (
    <>
      <p>
        <Link href="/garage">{t("back")}</Link>
      </p>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>
      {(await searchParams).saved === "1" && (
        <p role="status" className="notice" data-testid="profile-saved">
          {t("saved")}
        </p>
      )}
      <ProfileForm
        weekdays={WEEKDAYS.map((weekday) => ({
          weekday,
          name: format.dateTime(weekdayDate(weekday), { weekday: "long", timeZone: "UTC" }),
        }))}
        systems={catalog.systems.map((system) => ({
          id: system.id,
          label: system.label,
          items: catalog.items
            .filter((item) => item.systemId === system.id)
            .map((item) => ({ id: item.id, label: item.label })),
        }))}
        languages={options.spokenLanguages
          .map((code) => ({ code, name: languageNames.of(code) ?? code }))
          .sort((a, b) => collator.compare(a.name, b.name))}
        radius={{ min: options.radiusMin, max: options.radiusMax }}
        specialties={options.specialties}
        energies={options.energies}
        vehicleTypes={options.vehicleTypes}
        makes={makes}
        certifications={options.certifications}
        initial={{
          ...profile,
          radiusKm: profile.radiusKm ?? radiusDefault,
          // Jamais renseigné : tout est accepté, donc tout est coché.
          acceptedEnergies: profile.acceptedEnergies ?? [...options.energies],
          acceptedVehicleTypes: profile.acceptedVehicleTypes ?? [...options.vehicleTypes],
          brandMakeIds: profile.brands.map((brand) => brand.id),
        }}
      />
    </>
  );
}
