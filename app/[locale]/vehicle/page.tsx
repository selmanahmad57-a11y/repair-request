import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import {
  listDataSources,
  listGenerations,
  listMakes,
  listModels,
  listVariants,
} from "@/lib/vehicles/repository";
import { ENERGIES, parseVehicleSelection, UNKNOWN_GENERATION } from "@/lib/vehicles/selection";

export async function generateMetadata({ params }: PageProps<"/[locale]/vehicle">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Vehicle" });
  return { title: t("metaTitle") };
}

/**
 * F1 — Identification du véhicule : marque › modèle › génération › énergie (› version facultative).
 * Formulaire GET sans JavaScript : chaque « Continuer » recharge la page avec l'étape suivante.
 * Toute valeur incohérente avec l'étape précédente (ex. modèle d'une autre marque) est ignorée.
 */
export default async function VehiclePage({ params, searchParams }: PageProps<"/[locale]/vehicle">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Vehicle");
  const format = await getFormatter();
  const selection = parseVehicleSelection(await searchParams);

  const makes = await listMakes();
  const make = makes.find((m) => m.id === selection.make);
  const models = make ? await listModels(make.id) : [];
  const model = models.find((m) => m.id === selection.model);
  const generations = model ? await listGenerations(model.id) : [];
  const generation = generations.find((g) => g.id === selection.generation);
  const generationDecided =
    model !== undefined && (generations.length === 0 || generation !== undefined || selection.generation === UNKNOWN_GENERATION);
  const energy = generationDecided ? selection.energy : undefined;
  const variants =
    model && energy && (generations.length === 0 || generation)
      ? await listVariants(model.id, generation?.id ?? null, energy)
      : [];
  const variant = variants.find((v) => v.id === selection.variant);
  const complete = make !== undefined && model !== undefined && generationDecided && energy !== undefined;
  const sources = await listDataSources();

  const variantLabel = (v: { label: string; displacementCc: number | null; powerKw: number | null }) =>
    [
      v.label,
      v.displacementCc !== null ? t("displacementValue", { value: v.displacementCc }) : null,
      v.powerKw !== null ? t("powerKwValue", { value: v.powerKw }) : null,
    ]
      .filter(Boolean)
      .join(" — ");

  const generationLabel = (g: { name: string; yearStart: number | null; yearEnd: number | null }) =>
    g.yearStart !== null && g.yearEnd !== null
      ? t("generationYears", { name: g.name, start: String(g.yearStart), end: String(g.yearEnd) })
      : g.yearStart !== null
        ? t("generationFrom", { name: g.name, start: String(g.yearStart) })
        : g.name;

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>

      {complete && (
        <section className="summary" aria-labelledby="summary-title" role="status">
          <h2 id="summary-title">{t("summaryTitle")}</h2>
          <ol className="summary__vehicle">
            {[make.name, model.name, generation?.name, t(`energies.${energy}`), variant?.label]
              .filter((part): part is string => Boolean(part))
              .map((part) => (
                <li key={part}>{part}</li>
              ))}
          </ol>
          <Link href="/vehicle" className="button button--secondary">
            {t("change")}
          </Link>
        </section>
      )}

      <form method="get" className="form">
        <fieldset>
          <legend>{t("legend")}</legend>

          <div className="field">
            <label htmlFor="make">{t("make")}</label>
            <select id="make" name="make" required defaultValue={make?.id ?? ""}>
              <option value="" disabled>
                {t("choose")}
              </option>
              {makes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {make && models.length === 0 && <p className="field__hint">{t("noModels")}</p>}

          {make && models.length > 0 && (
            <div className="field">
              <label htmlFor="model">{t("model")}</label>
              <select id="model" name="model" required defaultValue={model?.id ?? ""}>
                <option value="" disabled>
                  {t("choose")}
                </option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {model && generations.length > 0 && (
            <div className="field">
              <label htmlFor="generation">{t("generation")}</label>
              <p id="generation-hint" className="field__hint">
                {t("generationHint")}
              </p>
              <select
                id="generation"
                name="generation"
                required
                aria-describedby="generation-hint"
                defaultValue={generation?.id ?? (selection.generation === UNKNOWN_GENERATION ? UNKNOWN_GENERATION : "")}
              >
                <option value="" disabled>
                  {t("choose")}
                </option>
                {generations.map((g) => (
                  <option key={g.id} value={g.id}>
                    {generationLabel(g)}
                  </option>
                ))}
                <option value={UNKNOWN_GENERATION}>{t("generationUnknown")}</option>
              </select>
            </div>
          )}

          {generationDecided && (
            <fieldset className="field">
              <legend>{t("energy")}</legend>
              <div className="choices">
                {ENERGIES.map((value) => (
                  <label key={value} className="choice">
                    <input type="radio" name="energy" value={value} required defaultChecked={energy === value} />
                    {t(`energies.${value}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {energy && variants.length > 0 && (
            <div className="field">
              <label htmlFor="variant">{t("variant")}</label>
              <select id="variant" name="variant" defaultValue={variant?.id ?? ""}>
                <option value="">{t("variantUnknown")}</option>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {variantLabel(v)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {energy && !variant && (
            <div className="field-row">
              <div className="field">
                <label htmlFor="displacementCc">{t("displacement")}</label>
                <input
                  id="displacementCc"
                  name="displacementCc"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  defaultValue={selection.displacementCc}
                />
              </div>
              <div className="field">
                <label htmlFor="powerHp">{t("power")}</label>
                <input id="powerHp" name="powerHp" type="number" inputMode="numeric" min={1} defaultValue={selection.powerHp} />
              </div>
            </div>
          )}
        </fieldset>

        <button type="submit" className="button">
          {t("continue")}
        </button>
      </form>

      {sources.length > 0 && (
        <section className="sources" aria-labelledby="sources-title">
          <h2 id="sources-title">{t("sourcesTitle")}</h2>
          <ul>
            {sources.map((source) => (
              <li key={source.key}>
                <a href={source.url}>{source.name}</a>
                <a href={source.licenseUrl} className="sources__license">
                  {source.sourceUpdatedAt
                    ? t("sourceUpdated", {
                        license: source.license,
                        date: format.dateTime(source.sourceUpdatedAt, { dateStyle: "long" }),
                      })
                    : t("sourceLicense", { license: source.license })}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
