import type { Metadata } from "next";
import { vehicleTypeLabelKey } from "@/lib/garages/capabilities";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { requestQuoteFromGarageAction } from "@/app/[locale]/garages/actions";
import { SharePanel } from "@/components/garage/SharePanel";
import { locales, type Locale } from "@/i18n/locales.generated";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { getIntegrationEnv } from "@/lib/env";
import { timeDate, weekdayDate } from "@/lib/garages/format";
import { intervalsOf, WEEKDAYS } from "@/lib/garages/profile";
import { getPublicGarage } from "@/lib/garages/profile-repository";
import { publicGarageUrl, qrCodeDataUrl } from "@/lib/garages/share";
import { SubmitButton } from "@/components/SubmitButton";

// hardcode-ok: identifiant du vocabulaire schema.org (espace de noms des données structurées, pas un service appelé)
const SCHEMA_ORG = "https://schema.org";

/** Une seule lecture par requête (métadonnées et page). Seuls les garages validés sont visibles. */
const loadGarage = cache((slug: string) => getPublicGarage(decodeURIComponent(slug)));

export async function generateMetadata({ params }: PageProps<"/[locale]/garages/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const garage = await loadGarage(slug);
  if (!garage) return {};
  const t = await getTranslations({ locale: locale as Locale, namespace: "GaragePage" });
  const base = getIntegrationEnv().APP_BASE_URL;
  const path = (language: string) => `${base}/${language}/garages/${garage.slug}`;
  return {
    title: garage.city ? t("metaTitleCity", { name: garage.name, city: garage.city }) : garage.name,
    description: t("metaDescription", { name: garage.name, city: garage.city ?? "" }),
    alternates: {
      canonical: path(locale),
      languages: Object.fromEntries(locales.map((language) => [language, path(language)])),
    },
  };
}

/**
 * F8 — page publique gratuite du garage : adresse, horaires, prestations, type et spécialités, énergies et véhicules
 * acceptés, marques, certifications (« déclarées par le garage »), langues parlées, zone d'intervention,
 * « Demander un devis » (parcours avec ce garage choisi), lien et QR code à partager. Libellés dans la langue du visiteur.
 */
export default async function GaragePublicPage({ params }: PageProps<"/[locale]/garages/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale as Locale);
  const garage = await loadGarage(slug);
  if (!garage) notFound();

  const t = await getTranslations("GaragePage");
  const options = await getTranslations("GarageOptions");
  const vehicle = await getTranslations("Vehicle");
  const format = await getFormatter();
  const [catalog, radiusDefault] = await Promise.all([loadCatalog(locale), getConfig().getSetting("garage.radius_default_km")]);
  const { profile } = garage;
  const radiusKm = profile.radiusKm ?? radiusDefault;
  const services = new Set(profile.serviceIds);
  const systems = catalog.systems
    .map((system) => ({
      ...system,
      items: catalog.items.filter((item) => item.systemId === system.id && services.has(item.id)),
    }))
    .filter((system) => system.items.length > 0);
  const languageNames = new Intl.DisplayNames([locale], { type: "language" });
  const time = (hhmm: string) => format.dateTime(timeDate(hhmm), { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  const url = publicGarageUrl(garage.slug);

  const schemaDay = new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" });
  // Données structurées (schema.org AutoRepair) : nom, adresse, coordonnées, horaires.
  const structuredData = {
    "@context": SCHEMA_ORG,
    "@type": "AutoRepair",
    name: garage.name,
    url,
    address: {
      "@type": "PostalAddress",
      streetAddress: garage.address,
      postalCode: garage.postalCode ?? undefined,
      addressLocality: garage.city ?? undefined,
      addressCountry: garage.countryCode,
    },
    geo:
      garage.latitude !== null && garage.longitude !== null
        ? { "@type": "GeoCoordinates", latitude: garage.latitude, longitude: garage.longitude }
        : undefined,
    openingHoursSpecification: profile.hours.map((interval) => ({
      "@type": "OpeningHoursSpecification",
      // Jours schema.org : noms anglais (https://schema.org/Monday…), indépendants de la langue du visiteur.
      dayOfWeek: `${SCHEMA_ORG}/${schemaDay.format(weekdayDate(interval.weekday))}`,
      opens: interval.opensAt,
      closes: interval.closesAt,
    })),
  };

  return (
    <article className="garage-page">
      <script
        type="application/ld+json"
        // Échappement de « < » : le contenu (nom, adresse) ne peut pas fermer la balise script.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
      />
      <h1>{garage.name}</h1>
      <p className="lead" data-testid="garage-address">
        {garage.address}
      </p>
      <form action={requestQuoteFromGarageAction}>
        <input type="hidden" name="slug" value={garage.slug} />
        <SubmitButton className="button" data-testid="request-quote">
          {t("requestQuote")}
        </SubmitButton>
      </form>

      <section aria-labelledby="hours-title">
        <h2 id="hours-title">{t("hoursTitle")}</h2>
        {profile.hours.length === 0 ? (
          <p>{t("hoursUnknown")}</p>
        ) : (
          <table className="hours-table" data-testid="garage-hours">
            <tbody>
              {WEEKDAYS.map((weekday) => {
                const intervals = intervalsOf(profile.hours, weekday);
                return (
                  <tr key={weekday}>
                    <th scope="row">{format.dateTime(weekdayDate(weekday), { weekday: "long", timeZone: "UTC" })}</th>
                    <td>
                      {intervals.length === 0
                        ? t("closed")
                        : format.list(
                            intervals.map((interval) => t("interval", { opens: time(interval.opensAt), closes: time(interval.closesAt) })),
                            { type: "unit" },
                          )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {systems.length > 0 && (
        <section aria-labelledby="services-title">
          <h2 id="services-title">{t("servicesTitle")}</h2>
          {systems.map((system) => (
            <div key={system.id}>
              <h3>{system.label}</h3>
              <ul data-testid={`services-${system.key}`}>
                {system.items.map((item) => (
                  <li key={item.id}>{item.label}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <section aria-labelledby="kind-title">
        <h2 id="kind-title">{t("kindTitle")}</h2>
        <p data-testid="garage-kind">
          {profile.kind === "specialist" && profile.specialties.length > 0
            ? t("specialistOf", { specialties: format.list(profile.specialties.map((key) => options(`specialties.${key}`))) })
            : options("kinds.general")}
        </p>
      </section>

      {profile.acceptedEnergies && (
        <section aria-labelledby="energies-title">
          <h2 id="energies-title">{t("energiesTitle")}</h2>
          <p data-testid="garage-energies">{format.list(profile.acceptedEnergies.map((energy) => vehicle(`energies.${energy}`)))}</p>
        </section>
      )}

      {profile.acceptedVehicleTypes && (
        <section aria-labelledby="vehicle-types-title">
          <h2 id="vehicle-types-title">{t("vehicleTypesTitle")}</h2>
          <p data-testid="garage-vehicle-types">
            {format.list(
              // Catégorie retirée du paramètre vehicle.types depuis (et donc des traductions) : plus affichée.
              profile.acceptedVehicleTypes.filter((type) => options.has(vehicleTypeLabelKey(type))).map((type) => options(vehicleTypeLabelKey(type))),
            )}
          </p>
        </section>
      )}

      {profile.brands.length > 0 && (
        <section aria-labelledby="brands-title">
          <h2 id="brands-title">{t("brandsTitle")}</h2>
          <p data-testid="garage-brands">{format.list(profile.brands.map((brand) => brand.name))}</p>
        </section>
      )}

      {profile.certifications.length > 0 && (
        <section aria-labelledby="certifications-title">
          <h2 id="certifications-title">{t("certificationsTitle")}</h2>
          <ul data-testid="garage-certifications">
            {profile.certifications.map((certification) => (
              <li key={certification}>{t("declared", { certification: options(`certifications.${certification}`) })}</li>
            ))}
          </ul>
        </section>
      )}

      {profile.languages.length > 0 && (
        <section aria-labelledby="languages-title">
          <h2 id="languages-title">{t("languagesTitle")}</h2>
          <p data-testid="garage-languages">
            {format.list(profile.languages.map((code) => languageNames.of(code) ?? code))}
          </p>
        </section>
      )}

      <section aria-labelledby="zone-title">
        <h2 id="zone-title">{t("zoneTitle")}</h2>
        <p data-testid="garage-zone">
          {garage.city ? t("zoneCity", { km: radiusKm, city: garage.city }) : t("zone", { km: radiusKm })}
        </p>
      </section>

      <section aria-labelledby="share-title">
        <h2 id="share-title">{t("share.title")}</h2>
        <SharePanel url={url} qrDataUrl={await qrCodeDataUrl(url)} qrFileName={`qr-${garage.slug}.svg`} garageName={garage.name} />
      </section>

      {garage.locationSource === "geocoder" && <p className="field__hint">{t("sourceGeocoder")}</p>}
    </article>
  );
}
