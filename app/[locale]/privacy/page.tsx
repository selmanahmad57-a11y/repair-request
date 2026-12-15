import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/locales.generated";
import { getConfig } from "@/lib/config";

/** Sections de la politique, dans l'ordre d'affichage ; chaque section a un titre et un texte traduits. */
const TEXT_SECTIONS = ["purposes", "ai", "recipients", "transfers", "security", "cookies"] as const;

export async function generateMetadata({ params }: PageProps<"/[locale]/privacy">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Privacy" });
  return { title: t("title") };
}

/**
 * §9 — politique de confidentialité. Les durées de conservation sont lues dans les paramètres (celles qu'applique la
 * purge planifiée), le responsable du traitement aussi (`legal.controller`). Tant que `legal.privacy_policy_reviewed`
 * est faux, la page s'annonce comme un projet en attente de relecture juridique.
 */
export default async function PrivacyPage({ params }: PageProps<"/[locale]/privacy">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Privacy");
  const format = await getFormatter();

  const config = getConfig();
  const [controller, updated, reviewed, draftDays, unfinishedMonths, plateDays, proofDays, missDays] = await Promise.all([
    config.getSetting("legal.controller"),
    config.getSetting("legal.privacy_policy_updated"),
    config.getSetting("legal.privacy_policy_reviewed"),
    config.getSetting("retention.draft_days"),
    config.getSetting("retention.unfinished_request_months"),
    config.getSetting("retention.plate_days_after_appointment"),
    config.getSetting("retention.garage_proof_days_after_review"),
    config.getSetting("retention.search_miss_days"),
  ]);
  const orToComplete = (value: string) => value || t("toComplete");

  const retention = [
    t("retention.draft", { days: draftDays }),
    t("retention.media"),
    t("retention.unfinished", { months: unfinishedMonths }),
    t("retention.completed", { value: t("toComplete") }),
    t("retention.plate", { days: plateDays }),
    t("retention.garage"),
    t("retention.proofs", { days: proofDays }),
    t("retention.searches", { days: missDays }),
    t("retention.sessions"),
  ];

  return (
    <article className="privacy" aria-labelledby="privacy-title">
      <h1 id="privacy-title">{t("title")}</h1>
      {!reviewed && (
        <p className="notice notice--warning" data-testid="privacy-draft">
          {t("draftNotice")}
        </p>
      )}
      <p>{t("updated", { date: format.dateTime(new Date(`${updated}T12:00:00Z`), { dateStyle: "long" }) })}</p>
      <p className="lead">{t("intro")}</p>

      <section aria-labelledby="privacy-controller">
        <h2 id="privacy-controller">{t("controller.title")}</h2>
        <ul>
          <li>{t("controller.name", { name: orToComplete(controller.name) })}</li>
          <li>{t("controller.address", { address: orToComplete(controller.address) })}</li>
          <li>
            {t("controller.contact")}{" "}
            {controller.email ? <a href={`mailto:${controller.email}`}>{controller.email}</a> : t("toComplete")}
          </li>
        </ul>
      </section>

      <section aria-labelledby="privacy-data">
        <h2 id="privacy-data">{t("data.title")}</h2>
        <ul>
          <li>{t("data.customer")}</li>
          <li>{t("data.garage")}</li>
          <li>{t("data.technical")}</li>
        </ul>
      </section>

      {TEXT_SECTIONS.map((key) => (
        <section key={key} aria-labelledby={`privacy-${key}`}>
          <h2 id={`privacy-${key}`}>{t(`${key}.title`)}</h2>
          <p>{t(`${key}.text`)}</p>
        </section>
      ))}

      <section aria-labelledby="privacy-retention">
        <h2 id="privacy-retention">{t("retention.title")}</h2>
        <p>{t("retention.intro")}</p>
        <ul data-testid="privacy-retention">
          {retention.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="privacy-rights">
        <h2 id="privacy-rights">{t("rights.title")}</h2>
        <p>{t("rights.text")}</p>
        <p>{t("rights.customer")}</p>
        <p>{t("rights.complaint")}</p>
      </section>
    </article>
  );
}
