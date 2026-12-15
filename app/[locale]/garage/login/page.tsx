import { getTranslations, setRequestLocale } from "next-intl/server";
import { LoginLinkForm } from "@/components/garage/LoginLinkForm";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { getConfig } from "@/lib/config";

/** F8 — connexion d'un garage : lien envoyé par e-mail, sans mot de passe. */
export default async function GarageLoginPage({ params, searchParams }: PageProps<"/[locale]/garage/login">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Garage.login");
  const query = await searchParams;
  const sent = query.sent === "1";
  const signedOutEverywhere = query.signedOut === "all";
  const minutes = await getConfig().getSetting("garage.login_link_minutes");
  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>
      <p role="status" className="admin-status">
        {sent ? t("sent", { minutes }) : signedOutEverywhere ? t("signedOutEverywhere") : null}
      </p>
      <LoginLinkForm />
      <p>
        <Link href="/garage/signup">{t("signupLink")}</Link>
      </p>
    </>
  );
}
