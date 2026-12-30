import { getTranslations, setRequestLocale } from "next-intl/server";
import { logoutAction } from "@/app/[locale]/admin/actions";
import { TotpForm } from "@/components/admin/TotpForm";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { enrollmentSecret } from "@/lib/admin/second-factor";
import { currentAdmin, pendingAdmin } from "@/lib/admin/session";
import { base32Encode, otpauthUri, TOTP_DIGITS, TOTP_PERIOD_SECONDS } from "@/lib/admin/totp";
import { qrCodeDataUrl } from "@/lib/garages/share";
import { SubmitButton } from "@/components/SubmitButton";

// hardcode-ok: groupes de 4 caractères pour recopier la clé à la main (présentation)
const KEY_GROUP = /.{1,4}/g;

/**
 * Seconde authentification des administrateurs (§9), après le mot de passe. Premier passage : enrôlement (QR code
 * et clé à saisir dans une application d'authentification), puis premier code. Ensuite : code seul.
 */
export default async function AdminTotpPage({ params }: PageProps<"/[locale]/admin/login/totp">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  if (await currentAdmin()) redirect({ href: "/admin", locale: locale as Locale });
  const admin = await pendingAdmin();
  if (!admin) return redirect({ href: "/admin/login", locale: locale as Locale });

  const t = await getTranslations("Admin.totp");
  const secret = admin.totpEnabled ? null : await enrollmentSecret(admin.id);
  const brand = (await getTranslations("Layout"))("brand");

  return (
    <>
      <h1>{secret ? t("enrollTitle") : t("title")}</h1>
      {secret ? (
        <section aria-labelledby="totp-enroll">
          <h2 id="totp-enroll">{t("enrollSubtitle")}</h2>
          <ol className="steps">
            <li>{t("enrollInstall")}</li>
            <li>
              {t("enrollScan")}
              {/* eslint-disable-next-line @next/next/no-img-element -- QR code généré (data: URL), pas d'optimisation d'image */}
              <img
                className="totp-qr"
                src={await qrCodeDataUrl(otpauthUri(brand, admin.email, secret))}
                alt={t("qrAlt")}
              />
            </li>
            <li>
              {t("enrollManual")}{" "}
              <code dir="ltr" data-testid="totp-secret">
                {base32Encode(secret).match(KEY_GROUP)?.join(" ")}
              </code>
            </li>
            <li>{t("enrollConfirm", { digits: TOTP_DIGITS })}</li>
          </ol>
        </section>
      ) : (
        <p>{t("intro", { digits: TOTP_DIGITS })}</p>
      )}
      <TotpForm digits={TOTP_DIGITS} seconds={TOTP_PERIOD_SECONDS} />
      <form action={logoutAction}>
        <SubmitButton className="button button--secondary">
          {t("cancel")}
        </SubmitButton>
      </form>
    </>
  );
}
