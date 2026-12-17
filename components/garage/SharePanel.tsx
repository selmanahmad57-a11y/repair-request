"use client";

import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";

interface Props {
  url: string;
  qrDataUrl: string;
  /** Nom du fichier du QR code téléchargé. */
  qrFileName: string;
  garageName: string;
}

const noSubscription = () => () => undefined;
/**
 * Partage natif disponible : toujours faux au rendu serveur et pendant l'hydratation (même HTML des deux côtés), puis
 * lu dans le navigateur. Le lire directement au rendu faisait diverger l'hydratation sur les navigateurs qui le
 * proposent (la plupart des téléphones).
 */
const useCanShare = () =>
  useSyncExternalStore(
    noSubscription,
    () => typeof navigator.share === "function",
    () => false,
  );

/** Lien de la page publique (copie, partage natif si disponible) et QR code téléchargeable. */
export function SharePanel({ url, qrDataUrl, qrFileName, garageName }: Props) {
  const t = useTranslations("GaragePage.share");
  const [status, setStatus] = useState<"copied" | "copyFailed" | null>(null);
  const canShare = useCanShare();

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("copyFailed");
    }
  }

  return (
    <div className="share">
      <div className="field">
        <label htmlFor="share-url">{t("linkLabel")}</label>
        <input id="share-url" type="url" readOnly value={url} dir="ltr" onFocus={(event) => event.currentTarget.select()} />
      </div>
      <p className="share__actions">
        <button type="button" className="button button--secondary" onClick={copy}>
          {t("copy")}
        </button>
        {canShare && (
          <button
            type="button"
            className="button button--secondary"
            onClick={() => navigator.share({ title: garageName, url }).catch(() => undefined)}
          >
            {t("share")}
          </button>
        )}
      </p>
      <p role="status" className="field__hint">
        {status ? t(status) : null}
      </p>
      <figure className="share__qr">
        {/* eslint-disable-next-line @next/next/no-img-element -- QR code généré (data: URL), pas d'optimisation d'image */}
        <img src={qrDataUrl} alt={t("qrAlt", { name: garageName })} data-testid="garage-qr" />
        <figcaption>
          <a href={qrDataUrl} download={qrFileName}>
            {t("downloadQr")}
          </a>
        </figcaption>
      </figure>
    </div>
  );
}
