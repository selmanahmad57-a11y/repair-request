import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/locales.generated";
import { getRequestSummary } from "@/lib/requests/repository";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[id]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Request" });
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * Demande en cours (fin de F1). L'identifiant est un UUID aléatoire, non devinable.
 * La plaque n'est jamais déchiffrée ici : seule sa présence est indiquée.
 */
export default async function RequestPage({ params }: PageProps<"/[locale]/request/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale as Locale);
  if (!z.uuid().safeParse(id).success) notFound();
  const request = await getRequestSummary(id);
  if (!request) notFound();

  const t = await getTranslations("Request");
  const tv = await getTranslations("Vehicle");

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>

      <section className="summary" aria-labelledby="request-vehicle-title">
        <h2 id="request-vehicle-title">{t("vehicleTitle")}</h2>
        <ol className="summary__vehicle">
          {[request.makeName, request.modelName, request.generationName, tv(`energies.${request.energy}`), request.variantLabel]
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
        </dl>
      </section>
    </>
  );
}
