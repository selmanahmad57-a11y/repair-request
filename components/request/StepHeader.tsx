import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons/Icon";
import { Link } from "@/i18n/navigation";
import { JOURNEY_STEPS, type JourneyStep } from "@/lib/requests/journey";

/** Étapes affichées dans la barre de progression (l'envoi n'en est pas une). */
export const PROGRESS_STEPS = JOURNEY_STEPS.filter((step) => step !== "sent");

/**
 * En-tête des pages du parcours de demande, d'après la maquette : bouton de retour, « Étape n sur N · Nom » et barre
 * de progression (décorative : l'étape est dite en toutes lettres). Sans `step` (page du véhicule, suivi), `label`
 * remplace l'étape et la barre n'est pas affichée.
 */
export function StepHeader({
  back,
  step,
  label,
}: {
  back?: { href: string; label: string };
  step?: Exclude<JourneyStep, "sent">;
  label?: string;
}) {
  const t = useTranslations("Journey");
  const current = step ? PROGRESS_STEPS.indexOf(step) + 1 : 0;

  return (
    <header className="step-header">
      {back && (
        <Link href={back.href} className="step-header__back" aria-label={back.label} data-testid="back-to-request">
          <Icon name="chevron" className="icon--flip" />
        </Link>
      )}
      <div className="step-header__progress">
        <p className="step-header__step">
          {step ? t("progress", { current, total: PROGRESS_STEPS.length, name: t(`steps.${step}`) }) : label}
        </p>
        {step && (
          <ol className="step-header__bars" aria-hidden="true">
            {PROGRESS_STEPS.map((item, index) => (
              <li key={item} data-done={index < current || undefined} />
            ))}
          </ol>
        )}
      </div>
    </header>
  );
}
