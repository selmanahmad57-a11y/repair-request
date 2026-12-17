import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { RequestForm } from "@/components/RequestForm";
import { StepHeader } from "@/components/request/StepHeader";
import { VehicleSearch } from "@/components/VehicleSearch";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { forgetPreferredGarageAction } from "@/app/[locale]/garages/actions";
import { getConfig } from "@/lib/config";
import { preferredGarage } from "@/lib/garages/preferred";
import { listDataSources } from "@/lib/vehicles/repository";
import { resolveVehicleSelection } from "@/lib/vehicles/resolve";
import { searchVehicles } from "@/lib/vehicles/search";
import { engineFiguresOutOfRange, ENERGIES, parseVehicleSelection, UNKNOWN_GENERATION } from "@/lib/vehicles/selection";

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
 * - Véhicule complet : récapitulatif (« Modifier le véhicule » replié), type et plaque facultative (exemple au format
 *   du pays), puis création de la demande (action serveur) par le seul bouton « Continuer ma demande ».
 * - Cylindrée et puissance saisies à la main : bornes en paramètres ; une valeur hors bornes est signalée et ignorée.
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
  const [sources, minQueryLength, country, suggestions, preferred, vehicleTypes, displacementRange, powerRange] = await Promise.all([
    listDataSources(),
    config.getSetting("search.min_query_length"),
    config.getSetting("platform.default_country").then((code) => config.getCountry(code)),
    vehicle || query === "" ? null : searchVehicles(query),
    preferredGarage(),
    config.getSetting("vehicle.types"),
    config.getSetting("vehicle.displacement_cc_range"),
    config.getSetting("vehicle.power_hp_range"),
  ]);
  const ranges = { displacementCc: displacementRange, powerHp: powerRange };
  // Valeur hors bornes : signalée sous le champ, jamais transmise à la demande.
  const outOfRange = new Set(vehicle?.variant ? [] : engineFiguresOutOfRange(selection, ranges));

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
          displacementCc: vehicle.variant || outOfRange.has("displacementCc") ? undefined : selection.displacementCc,
          powerHp: vehicle.variant || outOfRange.has("powerHp") ? undefined : selection.powerHp,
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

  const rangeHint = (field: "displacementCc" | "powerHp") =>
    t(field === "displacementCc" ? "displacementRange" : "powerRange", { min: ranges[field].min, max: ranges[field].max });
  const rangeError = (field: "displacementCc" | "powerHp") =>
    t(field === "displacementCc" ? "displacementOutOfRange" : "powerOutOfRange", { min: ranges[field].min, max: ranges[field].max });

  /** Cylindrée ou puissance : bornes (paramètres) dans le champ et dans l'aide ; erreur si hors bornes. */
  const engineField = (field: "displacementCc" | "powerHp") => {
    const invalid = outOfRange.has(field);
    return (
      <div className="field">
        <label htmlFor={field}>{t(field === "displacementCc" ? "displacement" : "power")}</label>
        <p id={`${field}-hint`} className="field__hint">
          {rangeHint(field)}
        </p>
        <input
          id={field}
          name={field}
          type="number"
          inputMode="numeric"
          min={ranges[field].min}
          max={ranges[field].max}
          defaultValue={selection[field]}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${field}-hint ${field}-error` : `${field}-hint`}
        />
        {invalid && (
          <p id={`${field}-error`} className="field__error" role="alert">
            {rangeError(field)}
          </p>
        )}
      </div>
    );
  };

  /**
   * Sélection pas à pas (formulaire GET). Sans véhicule : c'est l'étape elle-même (« Continuer ») ; avec un véhicule :
   * elle se trouve dans « Modifier le véhicule », replié, et son bouton met à jour la sélection.
   */
  const stepForm = (
    // La clé recrée le formulaire à chaque sélection : après une navigation côté client (ex. clic sur une
    // suggestion), React n'appliquerait pas les nouvelles valeurs par défaut aux listes déjà affichées.
    <form key={formKey} method="get" className="form" aria-labelledby={vehicle ? "change-title" : "step-title"}>
      <fieldset>
        <legend className={vehicle ? "visually-hidden" : undefined}>{t("legend")}</legend>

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
            {engineField("displacementCc")}
            {engineField("powerHp")}
          </div>
        )}
      </fieldset>

      <button type="submit" className={vehicle ? "button button--secondary" : "button"} data-testid="vehicle-step-submit">
        {vehicle ? t("update") : t("continue")}
      </button>
    </form>
  );

  return (
    <div className="journey">
      <StepHeader back={{ href: "/", label: t("backHome") }} label={t("kicker")} />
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

      {!vehicle && (
        <section aria-labelledby="step-title">
          <h2 id="step-title">{t("stepTitle")}</h2>
          {stepForm}
        </section>
      )}

      {vehicle && (
        <section className="card" aria-labelledby="summary-title" data-testid="vehicle-summary">
          <h2 id="summary-title">{t("summaryTitle")}</h2>
          {/* Annonce la sélection après chaque choix (région « status » autour de la liste, qui garde son rôle). */}
          <div role="status">
            <ol className="summary__vehicle">
              {[vehicle.make.name, vehicle.model.name, vehicle.generation?.name, t(`energies.${vehicle.energy}`), vehicle.variant?.label]
                .filter((part): part is string => Boolean(part))
                .map((part) => (
                  <li key={part}>{part}</li>
                ))}
            </ol>
          </div>
          {/* Replié par défaut ; ouvert si une valeur saisie est à corriger. L'état ouvert appartient ensuite à
              l'utilisateur : ouvert avant l'hydratation, il ne doit pas être signalé comme une différence. */}
          <details className="disclosure" open={outOfRange.size > 0 || undefined} data-testid="vehicle-change" suppressHydrationWarning>
            <summary id="change-title">{t("changeTitle")}</summary>
            {stepForm}
            <p>
              <Link href="/vehicle">{t("searchAgain")}</Link>
            </p>
          </details>
        </section>
      )}

      {vehicle && (
        <section aria-labelledby="request-title">
          <h2 id="request-title">{t("requestTitle")}</h2>
          <RequestForm selection={requestFields} plateExample={country.plateExample} vehicleTypes={vehicleTypes} />
        </section>
      )}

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
    </div>
  );
}
