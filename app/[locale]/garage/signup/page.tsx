import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiretForm } from "@/components/garage/SiretForm";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";

/** F8 — inscription d'un garage, étape 1 : SIRET. */
export default async function GarageSignupPage({ params, searchParams }: PageProps<"/[locale]/garage/signup">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Garage.signup");
  const siret = (await searchParams).siret;
  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>
      <SiretForm defaultSiret={typeof siret === "string" ? siret : undefined} />
      <p>
        {t("haveAccount")} <Link href="/garage/login">{t("loginLink")}</Link>
      </p>
    </>
  );
}
