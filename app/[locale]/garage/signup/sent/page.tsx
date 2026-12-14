import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/locales.generated";
import { getConfig } from "@/lib/config";

/** F8 — fin de l'inscription : lien envoyé, statut annoncé. */
export default async function GarageSignupSentPage({ params, searchParams }: PageProps<"/[locale]/garage/signup/sent">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Garage.sent");
  const minutes = await getConfig().getSetting("garage.login_link_minutes");
  const status = (await searchParams).status;
  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("text", { minutes })}</p>
      {status === "validated" && <p>{t("validated")}</p>}
      {status === "pending_review" && <p>{t("pending")}</p>}
    </>
  );
}
