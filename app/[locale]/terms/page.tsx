import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Fragment } from "react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { getConfig } from "@/lib/config";
import { loadTermsDraft, type Inline } from "@/lib/legal/draft";

/** Langue du projet de conditions (docs/juriste) : le français, seule version relue par le juriste. */
const DRAFT_LANGUAGE = "fr";

export async function generateMetadata({ params }: PageProps<"/[locale]/terms">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Terms" });
  return { title: t("title") };
}

function InlineText({ inlines }: { inlines: Inline[] }) {
  return inlines.map((part, index) =>
    part.kind === "strong" ? <strong key={index}>{part.text}</strong> : part.kind === "code" ? <code key={index}>{part.text}</code> : <Fragment key={index}>{part.text}</Fragment>,
  );
}

/**
 * Conditions d'utilisation : projet de docs/juriste affiché tel quel (français), avec le bandeau « projet » de la
 * politique de confidentialité tant que legal.terms_reviewed est faux. Une fois le texte validé, il deviendra des
 * traductions de l'interface et ce rendu disparaîtra.
 */
export default async function TermsPage({ params }: PageProps<"/[locale]/terms">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Terms");
  const reviewed = await getConfig().getSetting("legal.terms_reviewed");
  const blocks = loadTermsDraft();

  return (
    <article className="privacy" aria-labelledby="terms-title">
      <h1 id="terms-title">{t("title")}</h1>
      {!reviewed && (
        <p className="notice notice--warning" data-testid="terms-draft">
          {t("draftNotice")}
        </p>
      )}
      {locale !== DRAFT_LANGUAGE && <p data-testid="terms-language">{t("frenchOnly")}</p>}
      <p>
        <Link href="/privacy">{t("privacyLink")}</Link>
      </p>
      <div lang={DRAFT_LANGUAGE} dir="ltr" data-testid="terms-text">
        {blocks.map((block, index) =>
          block.kind === "h2" ? (
            <h2 key={index}>{block.text}</h2>
          ) : block.kind === "h3" ? (
            <h3 key={index}>{block.text}</h3>
          ) : block.kind === "ul" ? (
            <ul key={index}>
              {block.items.map((item, i) => (
                <li key={i}>
                  <InlineText inlines={item} />
                </li>
              ))}
            </ul>
          ) : (
            <p key={index}>
              <InlineText inlines={block.inlines} />
            </p>
          ),
        )}
      </div>
    </article>
  );
}
