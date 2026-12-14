import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales.generated";

/** Espace garage (F8) : inscription, connexion, tableau de bord. Jamais indexé (en-têtes aussi dans next.config.ts). */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Garage" });
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default function GarageLayout({ children }: { children: React.ReactNode }) {
  return children;
}
