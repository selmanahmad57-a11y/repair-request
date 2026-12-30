import { getTranslations, setRequestLocale } from "next-intl/server";
import { logoutAction } from "@/app/[locale]/admin/actions";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireAdmin } from "@/lib/admin/session";
import { SubmitButton } from "@/components/SubmitButton";

/** Pages de l'administration réservées à un compte administrateur (chaque page et chaque action le vérifient aussi). */
export default async function AdminPanelLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const admin = await requireAdmin(locale);
  const t = await getTranslations("Admin");
  return (
    <>
      <nav aria-label={t("nav.label")} className="admin-nav">
        <ul className="admin-nav__links">
          <li>
            <Link href="/admin">{t("nav.catalog")}</Link>
          </li>
          <li>
            <Link href="/admin/misses">{t("nav.misses")}</Link>
          </li>
          <li>
            <Link href="/admin/garages">{t("nav.garages")}</Link>
          </li>
          <li>
            <Link href="/admin/indicators">{t("nav.indicators")}</Link>
          </li>
        </ul>
        <form action={logoutAction} className="admin-nav__account">
          <span>{t("signedInAs", { email: admin.email })}</span>
          <SubmitButton className="button button--secondary">
            {t("nav.logout")}
          </SubmitButton>
        </form>
      </nav>
      {children}
    </>
  );
}
