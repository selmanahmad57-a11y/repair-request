import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { PROGRESS_STEPS, type ProgressStep } from "@/lib/requests/journey";

export interface JourneySummary {
  /** Véhicule (marque, modèle, génération, énergie…) ; vide tant qu'il n'est pas choisi. */
  vehicle: string[];
  current: ProgressStep;
  done: readonly ProgressStep[];
  /** Ce qui est déjà renseigné pour une étape (ex. « 2 pannes », « Angers · 3 garages »). */
  details?: Partial<Record<ProgressStep, string>>;
}

/**
 * Mise en page des étapes du parcours. Sur ordinateur (≥ 1024 px, globals.css) : contenu centré, formulaire à gauche
 * et résumé de la demande à droite (véhicule, étape en cours, éléments restants). Sur mobile, le résumé n'est pas
 * affiché : l'en-tête de l'étape et la page de la demande donnent les mêmes informations.
 */
export function JourneyLayout({ summary, children }: { summary?: JourneySummary; children: ReactNode }) {
  return (
    <div className="journey-layout" data-with-aside={summary ? "true" : undefined}>
      <div className="journey">{children}</div>
      {summary && <JourneyAside {...summary} />}
    </div>
  );
}

function JourneyAside({ vehicle, current, done, details = {} }: JourneySummary) {
  const t = useTranslations("Journey");
  const remaining = PROGRESS_STEPS.filter((step) => !done.includes(step)).length;
  const state = (step: ProgressStep) => (step === current ? "current" : done.includes(step) ? "done" : "todo");

  return (
    <aside className="journey-aside" aria-labelledby="journey-aside-title" data-testid="journey-aside">
      <h2 id="journey-aside-title">{t("aside.title")}</h2>
      <p className="journey-aside__vehicle">{vehicle.length > 0 ? vehicle.join(t("aside.vehicleSeparator")) : t("aside.noVehicle")}</p>
      <p className="journey-aside__step">
        {t("progress", {
          current: PROGRESS_STEPS.indexOf(current) + 1,
          total: PROGRESS_STEPS.length,
          name: t(`progressSteps.${current}`),
        })}
      </p>
      <ol className="journey-aside__steps">
        {PROGRESS_STEPS.map((step) => (
          <li key={step} data-state={state(step)} aria-current={step === current ? "step" : undefined}>
            <span className="journey-aside__name">{t(`progressSteps.${step}`)}</span>
            <span className="journey-aside__state">{t(`aside.states.${state(step)}`)}</span>
            {details[step] && <span className="journey-aside__detail">{details[step]}</span>}
          </li>
        ))}
      </ol>
      <p className="journey-aside__remaining">{t("aside.remaining", { count: remaining })}</p>
    </aside>
  );
}
