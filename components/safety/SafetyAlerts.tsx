import { getTranslations } from "next-intl/server";
import type { SafetyTopic } from "@/lib/safety/topics";

interface Props {
  topics: readonly SafetyTopic[];
  /** Annonce immédiate aux lecteurs d'écran (résultat d'une analyse) ; sinon simple note (catalogue). */
  urgent?: boolean;
}

/** F2, F3 — alertes « ne roulez pas si… » (freinage, direction, pneus), déclenchées par le paramètre safety.alerts. */
export async function SafetyAlerts({ topics, urgent = false }: Props) {
  if (topics.length === 0) return null;
  const t = await getTranslations("Safety");
  return (
    <div className="notice notice--warning" role={urgent ? "alert" : "note"} data-testid="safety-alert">
      <p>
        <strong>{t("title")}</strong>
      </p>
      <ul className="safety__list">
        {topics.map((topic) => (
          <li key={topic} data-topic={topic}>
            {t(`topics.${topic}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}
