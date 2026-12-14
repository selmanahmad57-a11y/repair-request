import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales.generated";
import type { MediaRecord, StoredAnalysis } from "@/lib/description/repository";

/**
 * F3 — fiche transmise au garage : description (données personnelles retirées), message vocal, photos, traduction,
 * symptômes, contexte, pièces probables, urgence. Montrée à l'automobiliste (aperçu) et au garage destinataire (F5).
 */
export async function GarageSheet({
  analysis,
  photos,
  voice,
  mediaUrl,
  locale,
}: {
  analysis: StoredAnalysis;
  photos: MediaRecord[];
  voice: MediaRecord | undefined;
  mediaUrl: (id: string) => string;
  /** Langue des intitulés (langue du garage). */
  locale: string;
}) {
  const ts = await getTranslations({ locale: locale as Locale, namespace: "Describe.sheet" });
  return (
        <div lang={analysis.garageLanguage} data-testid="garage-sheet">
          <h3>{ts("title")}</h3>
          {analysis.status !== "analyzed" && <p className="admin-badge">{ts("toClarify")}</p>}
          <dl className="details">
            {analysis.description && (
              <>
                <dt>{ts("original")}</dt>
                <dd data-testid="sheet-original">{analysis.description}</dd>
              </>
            )}
            {voice && (
              <>
                <dt>{analysis.transcript ? ts("transcript") : ts("transcriptFailed")}</dt>
                <dd>
                  {analysis.transcript && <p data-testid="sheet-transcript">{analysis.transcript}</p>}
                  <audio controls preload="none" src={mediaUrl(voice.id)} data-testid="sheet-voice" />
                </dd>
              </>
            )}
            {photos.length > 0 && (
              <>
                <dt>{ts("photos")}</dt>
                <dd>
                  <ul className="media-previews" data-testid="sheet-photos">
                    {photos.map((photo, index) => (
                      <li key={photo.id}>
                        <a href={mediaUrl(photo.id)}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- photo privée servie par la route de la demande, sans cache */}
                          <img src={mediaUrl(photo.id)} alt={ts("photoAlt", { n: index + 1 })} width={photo.width ?? undefined} height={photo.height ?? undefined} />
                        </a>
                      </li>
                    ))}
                  </ul>
                </dd>
              </>
            )}
            {analysis.garageTranslation && (
              <>
                <dt>{ts("translation")}</dt>
                <dd>{analysis.garageTranslation}</dd>
              </>
            )}
            {analysis.garageSheet && (
              <>
                <dt>{ts("symptoms")}</dt>
                <dd>{analysis.garageSheet.symptoms.join(" ; ")}</dd>
                {analysis.garageSheet.context.length > 0 && (
                  <>
                    <dt>{ts("context")}</dt>
                    <dd>{analysis.garageSheet.context.join(" ; ")}</dd>
                  </>
                )}
                {analysis.garageSheet.probableParts.length > 0 && (
                  <>
                    <dt>{ts("probableParts")}</dt>
                    <dd>{analysis.garageSheet.probableParts.join(" ; ")}</dd>
                  </>
                )}
                <dt>{ts("urgency")}</dt>
                <dd>{ts(`urgencyLevels.${analysis.garageSheet.urgency}`)}</dd>
              </>
            )}
          </dl>
        </div>
  );
}
