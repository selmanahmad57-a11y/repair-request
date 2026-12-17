import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons/Icon";
import { Link } from "@/i18n/navigation";
import { PROGRESS_STEPS, type ProgressStep } from "@/lib/requests/journey";

/**
 * En-tête de chaque page du parcours de demande, d'après la maquette : bouton de retour, « Étape n sur 4 · Nom » et
 * barre de progression (décorative : l'étape est dite en toutes lettres).
 */
export function StepHeader({ back, step }: { back?: { href: string; label: string }; step: ProgressStep }) {
  const t = useTranslations("Journey");
  const current = PROGRESS_STEPS.indexOf(step) + 1;

  return (
    <header className="step-header">
      {back && (
        <Link href={back.href} className="step-header__back" aria-label={back.label} data-testid="back-to-request">
          <Icon name="chevron" className="icon--flip" />
        </Link>
      )}
      <div className="step-header__progress">
        <p className="step-header__step" data-testid="step-progress">
          {t("progress", { current, total: PROGRESS_STEPS.length, name: t(`progressSteps.${step}`) })}
        </p>
        <ol className="step-header__bars" aria-hidden="true">
          {PROGRESS_STEPS.map((item, index) => (
            <li key={item} data-done={index < current || undefined} />
          ))}
        </ol>
      </div>
    </header>
  );
}
