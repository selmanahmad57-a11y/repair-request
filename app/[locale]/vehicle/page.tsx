import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { RequestForm } from "@/components/RequestForm";
import { VehicleSearch } from "@/components/VehicleSearch";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { forgetPreferredGarageAction } from "@/app/[locale]/garages/actions";
import { getConfig } from "@/lib/config";
import { preferredGarage } from "@/lib/garages/preferred";
import { listDataSources } from "@/lib/vehicles/repository";
import { resolveVehicleSelection } from "@/lib/vehicles/resolve";
import { searchVehicles } from "@/lib/vehicles/search";
import { ENERGIES, parseVehicleSelection, UNKNOWN_GENERATION } from "@/lib/vehicles/selection";

export async function generateMetadata({ params }: PageProps<"/[locale]/vehicle">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Vehicle" });
  return { title: t("metaTitle") };
}

/**
 * F1 — Identification du véhicule.
 * - Recherche (« clio 4 diesel ») : chaque suggestion pré-remplit la sélection ci-dessous.
 * - Sélection pas à pas : marque › modèle › génération › énergie (› version facultative), formulaire GET
 *   sans JavaScript ; toute valeur incohérente avec l'étape précédente est ignorée.
 * - Véhicule complet : plaque facultative puis création de la demande (action serveur).
 */
export default async function VehiclePage({ params, searchParams }: PageProps<"/[locale]/vehicle">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Vehicle");
  const format = await getFormatter();
  const rawParams = await searchParams;
  const selection = parseVehicleSelection(rawParams);
  const query = typeof rawParams.q === "string" ? rawParams.q.trim() : "";

  const { makes, make, models, model, generations, generation, generationDecided, energy, variants, variant, vehicle } =
    await resolveVehicleSelection(selection);
  const config = getConfig();
  const country = await config.getSetting("platform.default_country");
  const [sources, minQueryLength, plateExample, suggestions, preferred, vehicleTypes] = await Promise.all([
    listDataSources(),
    config.getSetting("search.min_query_length"),
    config.getSetting("plate.example", country),
    vehicle || query === "" ? null : searchVehicles(query),
    preferredGarage(),
    config.getSetting("vehicle.types"),
  ]);

  const formKey = JSON.stringify(selection);

  // Sélection renvoyée au formulaire final, revalidée par l'action serveur.
  const requestFields = vehicle
    ? Object.fromEntries(
        Object.entries({
          make: vehicle.make.id,
          model: vehicle.model.id,
          generation: vehicle.generation?.id ?? (generations.length > 0 ? UNKNOWN_GENERATION : undefined),
          energy: vehicle.energy,
          variant: vehicle.variant?.id,
          displacementCc: vehicle.variant ? undefined : selection.displacementCc,
          powerHp: vehicle.variant ? undefined : selection.powerHp,
        })
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => [key, String(value)]),
      )
    : {};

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

      {preferred && (
        <div className="notice" data-testid="preferred-garage-banner">
          <p>{t("preferredGarage", { name: preferred.name })}</p>
          <form action={forgetPreferredGarageAction}>
            <button type="submit" className="button button--secondary">
              {t("forgetPreferredGarage")}
            </button>
          </form>
        </div>
      )}

      {!vehicle && (
        <VehicleSearch
          key={query}
          initialQuery={query}
          initialSuggestions={suggestions}
          minQueryLength={minQueryLength}
        />
      )}

      {vehicle && (
        <section className="summary" aria-labelledby="summary-title" role="status">
          <h2 id="summary-title">{t("summaryTitle")}</h2>
          <ol className="summary__vehicle">
            {[vehicle.make.name, vehicle.model.name, vehicle.generation?.name, t(`energies.${vehicle.energy}`), vehicle.variant?.label]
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

      {vehicle && (
        <section aria-labelledby="request-title">
          <h2 id="request-title">{t("requestTitle")}</h2>
          <RequestForm selection={requestFields} plateExample={plateExample} vehicleTypes={vehicleTypes} />
        </section>
      )}

      {/* La clé recrée le formulaire à chaque sélection : après une navigation côté client (ex. clic sur une
          suggestion), React n'appliquerait pas les nouvelles valeurs par défaut aux listes déjà affichées. */}
      <form key={formKey} method="get" className="form" aria-labelledby="step-title">
        <h2 id="step-title">{vehicle ? t("changeTitle") : t("stepTitle")}</h2>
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

          {/* Énergie déjà connue (ex. reconnue par la recherche) : conservée tant que la génération n'est pas choisie. */}
          {!generationDecided && selection.energy && <input type="hidden" name="energy" value={selection.energy} />}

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
