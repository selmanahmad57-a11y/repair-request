import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ProfileForm } from "@/components/garage/ProfileForm";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { requireGarage } from "@/lib/garages/auth";
import { weekdayDate } from "@/lib/garages/format";
import { WEEKDAYS } from "@/lib/garages/profile";
import { getGarageProfile } from "@/lib/garages/profile-repository";
import { getGarage } from "@/lib/garages/repository";

/** F8 — profil du garage : horaires (pause de midi), prestations du catalogue, langues parlées, rayon d'intervention. */
export default async function GarageProfilePage({ params, searchParams }: PageProps<"/[locale]/garage/profile">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const garageId = await requireGarage(locale);
  const config = getConfig();
  const [garage, profile, catalog, spokenLanguages, radiusDefault, radiusMin, radiusMax] = await Promise.all([
    getGarage(garageId),
    getGarageProfile(garageId),
    loadCatalog(locale),
    config.getSetting("garage.spoken_languages"),
    config.getSetting("garage.radius_default_km"),
    config.getSetting("garage.radius_min_km"),
    config.getSetting("garage.radius_max_km"),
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
        languages={spokenLanguages
          .map((code) => ({ code, name: languageNames.of(code) ?? code }))
          .sort((a, b) => collator.compare(a.name, b.name))}
        radius={{ min: radiusMin, max: radiusMax }}
        initial={{ ...profile, radiusKm: profile.radiusKm ?? radiusDefault }}
      />
    </>
  );
}
