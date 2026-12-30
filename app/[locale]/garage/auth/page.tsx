import { getTranslations, setRequestLocale } from "next-intl/server";
import { confirmLoginAction } from "@/app/[locale]/garage/actions";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * F8 — page du lien de connexion. Ouvrir le lien ne consomme pas le jeton (un antivirus de messagerie peut l'ouvrir) :
 * c'est le bouton qui le fait. L'URL porte le jeton : jamais transmise en Referer (en-têtes de next.config.ts).
 */
export default async function GarageAuthPage({ params, searchParams }: PageProps<"/[locale]/garage/auth">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Garage.auth");
  const query = await searchParams;
  const token = typeof query.token === "string" ? query.token : "";
  if (query.invalid === "1" || !token) {
    return (
      <>
        <h1>{t("title")}</h1>
        <p role="alert">{t("invalid")}</p>
        <p>
          <Link href="/garage/login" className="button">
            {t("newLink")}
          </Link>
        </p>
      </>
    );
  }
  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("text")}</p>
      <form action={confirmLoginAction}>
        <input type="hidden" name="token" value={token} />
        <SubmitButton className="button">
          {t("submit")}
        </SubmitButton>
      </form>
    </>
  );
}
