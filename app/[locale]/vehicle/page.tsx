import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { RequestForm, VEHICLE_FORM_ID } from "@/components/RequestForm";
import { JourneyLayout } from "@/components/request/JourneyLayout";
import { VehicleFields } from "@/components/VehicleFields";
import { StepHeader } from "@/components/request/StepHeader";
import { VehicleSearch } from "@/components/VehicleSearch";
import type { Locale } from "@/i18n/locales.generated";
import { forgetPreferredGarageAction } from "@/app/[locale]/garages/actions";
import { getConfig } from "@/lib/config";
import { preferredGarage } from "@/lib/garages/preferred";
import { resolveVehicleSelection } from "@/lib/vehicles/resolve";
import { searchVehicles } from "@/lib/vehicles/search";
import { engineFiguresOutOfRange, ENERGIES, parseVehicleSelection } from "@/lib/vehicles/selection";
import { SubmitButton } from "@/components/SubmitButton";

export async function generateMetadata({ params }: PageProps<"/[locale]/vehicle">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Vehicle" });
  return { title: t("metaTitle") };
}

/**
 * F1 — Identification du véhicule (étape 1 sur 4).
 * - Recherche (« clio 4 diesel ») : chaque suggestion pré-remplit la sélection.
 * - Sélection pas à pas : marque et modèle en champs à suggestions (sans accents requis), génération, énergie,
 *   version facultative. Chaque choix s'applique aussitôt ; sans JavaScript, le seul bouton de la page fait avancer la
 *   sélection. Toute valeur incohérente avec l'étape précédente est ignorée.
 * - Véhicule complet : récapitulatif, « Changer de véhicule » replié (recherche et sélection réunies), type et plaque
 *   facultative (exemple au format du pays), puis création de la demande par le seul bouton « Continuer ma demande ».
 * - Cylindrée et puissance saisies à la main : bornes en paramètres ; une valeur hors bornes est signalée et jamais
 *   enregistrée.
 */
export default async function VehiclePage({ params, searchParams }: PageProps<"/[locale]/vehicle">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Vehicle");
  const rawParams = await searchParams;
  const selection = parseVehicleSelection(rawParams);
  const query = typeof rawParams.q === "string" ? rawParams.q.trim() : "";

  const { makes, make, models, model, generations, generation, generationDecided, energy, variants, variant, vehicle } =
    await resolveVehicleSelection(selection);
  const config = getConfig();
  const [minQueryLength, country, suggestions, preferred, vehicleTypes, displacementRange, powerRange] = await Promise.all([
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

  const vehicleParts = [make?.name, model?.name, generation?.name, energy ? t(`energies.${energy}`) : undefined, variant?.label].filter(
    (part): part is string => Boolean(part),
  );

  /** Sélection pas à pas, rattachée au formulaire de la demande (un seul bouton dans la page). */
  const fields = (
    <fieldset form={VEHICLE_FORM_ID} className="vehicle-fields">
      <legend className="visually-hidden">{t("legend")}</legend>
      {/* La clé recrée les champs à chaque sélection (valeurs par défaut des champs déjà affichés). */}
      <VehicleFields
        key={formKey}
        form={VEHICLE_FORM_ID}
        selection={selection}
        makes={makes}
        make={make}
        models={make ? models : null}
        model={model}
        generations={generations.map((g) => ({ id: g.id, label: generationLabel(g) }))}
        generationDecided={generationDecided}
        energies={ENERGIES}
        energy={energy}
        variants={variants.map((v) => ({ id: v.id, label: variantLabel(v) }))}
        variant={variant?.id}
        ranges={ranges}
        outOfRange={[...outOfRange]}
      />
    </fieldset>
  );

  return (
    <JourneyLayout summary={{ vehicle: vehicleParts, current: "vehicle", done: [] }}>
      <StepHeader back={{ href: "/", label: t("backHome") }} step="vehicle" />
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>

      {preferred && (
        <div className="notice" data-testid="preferred-garage-banner">
          <p>{t("preferredGarage", { name: preferred.name })}</p>
          <form action={forgetPreferredGarageAction}>
            <SubmitButton className="button button--secondary">
              {t("forgetPreferredGarage")}
            </SubmitButton>
          </form>
        </div>
      )}

      {!vehicle && (
        <VehicleSearch key={query} initialQuery={query} initialSuggestions={suggestions} minQueryLength={minQueryLength} />
      )}

      {vehicle && (
        <section className="card" aria-labelledby="summary-title" data-testid="vehicle-summary">
          <h2 id="summary-title">{t("summaryTitle")}</h2>
          {/* Annonce la sélection après chaque choix (région « status » autour de la liste, qui garde son rôle). */}
          <div role="status" data-testid="vehicle-selection">
            <ol className="summary__vehicle">
              {vehicleParts.map((part) => (
                <li key={part}>{part}</li>
              ))}
            </ol>
          </div>
          {/* « Changer de véhicule » : recherche d'un autre véhicule et sélection pas à pas, réunies ; replié par
              défaut, ouvert si une valeur saisie est à corriger. L'état ouvert appartient ensuite à l'utilisateur. */}
          <details className="disclosure" open={outOfRange.size > 0 || undefined} data-testid="vehicle-change" suppressHydrationWarning>
            <summary id="change-title">{t("change")}</summary>
            <VehicleSearch initialQuery="" initialSuggestions={null} minQueryLength={minQueryLength} heading="h3" />
            {fields}
          </details>
        </section>
      )}

      <RequestForm vehicleChosen={vehicle !== undefined} plateExample={country.plateExample} vehicleTypes={vehicleTypes}>
        {!vehicle && (
          <section aria-labelledby="step-title">
            <h2 id="step-title">{t("stepTitle")}</h2>
            {fields}
          </section>
        )}
      </RequestForm>
    </JourneyLayout>
  );
}
