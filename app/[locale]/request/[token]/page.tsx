import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { VEHICLE_TYPES, type VehicleType } from "@/lib/garages/capabilities";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { isAcceptableToken } from "@/lib/requests/token";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Request" });
  // Le lien contient le jeton d'accès : jamais indexé, jamais transmis en Referer
  // (doublé par les en-têtes X-Robots-Tag et Referrer-Policy de next.config.ts).
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/**
 * Demande en cours (fin de F1), ouverte par son jeton d'accès (256 bits ; refusé sous 128 bits sans requête en base).
 * La plaque n'est jamais déchiffrée ici : seule sa présence est indiquée.
 */
export default async function RequestPage({ params }: PageProps<"/[locale]/request/[token]">) {
  const { locale, token } = await params;
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const request = await getRequestSummaryByToken(token);
  if (!request) notFound();

  const t = await getTranslations("Request");
  const tv = await getTranslations("Vehicle");
  const options = await getTranslations("GarageOptions");

  // Paramètre vehicle.types : une valeur retirée de la liste depuis n'est plus affichée.
  const vehicleTypeLabel = (VEHICLE_TYPES as readonly (string | null)[]).includes(request.vehicleType)
    ? options(`vehicleTypes.${request.vehicleType as VehicleType}`)
    : null;

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>

      <section className="summary" aria-labelledby="request-vehicle-title">
        <h2 id="request-vehicle-title">{t("vehicleTitle")}</h2>
        <ol className="summary__vehicle">
          {[request.makeName, request.modelName, request.generationName, tv(`energies.${request.energy}`), vehicleTypeLabel, request.variantLabel]
            .filter((part): part is string => Boolean(part))
            .map((part) => (
              <li key={part}>{part}</li>
            ))}
        </ol>
        <dl className="details">
          {request.displacementCc !== null && (
            <>
              <dt>{t("displacement")}</dt>
              <dd>{tv("displacementValue", { value: request.displacementCc })}</dd>
            </>
          )}
          {(request.powerKw !== null || request.powerHp !== null) && (
            <>
              <dt>{t("power")}</dt>
              <dd>
                {request.powerKw !== null
                  ? tv("powerKwValue", { value: request.powerKw })
                  : t("powerHpValue", { value: request.powerHp ?? 0 })}
              </dd>
            </>
          )}
          <dt>{t("plate")}</dt>
          <dd data-testid="plate-status">{request.hasPlate ? t("plateSaved") : t("plateNone")}</dd>
          {request.preferredGarageName && request.preferredGarageSlug && (
            <>
              <dt>{t("preferredGarage")}</dt>
              <dd data-testid="preferred-garage">
                <Link href={`/garages/${request.preferredGarageSlug}`}>{request.preferredGarageName}</Link>
              </dd>
            </>
          )}
        </dl>
      </section>

      <section aria-labelledby="next-step-title">
        <h2 id="next-step-title">{t("nextStepTitle")}</h2>
        <p>{t("nextStep")}</p>
        <Link href={`/request/${token}/repair`} className="button">
          {t("chooseRepair")}
        </Link>{" "}
        <Link href={`/request/${token}/describe`} className="button button--secondary">
          {t("describe")}
        </Link>
      </section>
    </>
  );
}
