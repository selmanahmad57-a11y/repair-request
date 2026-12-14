import { getTranslations, setRequestLocale } from "next-intl/server";
import { LoginForm } from "@/components/admin/LoginForm";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { currentAdmin } from "@/lib/admin/session";

export default async function AdminLoginPage({ params }: PageProps<"/[locale]/admin/login">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  if (await currentAdmin()) redirect({ href: "/admin", locale: locale as Locale });
  const t = await getTranslations("Admin.login");
  return (
    <>
      <h1>{t("title")}</h1>
      <LoginForm />
    </>
  );
}
