"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * F4 — « Utiliser ma position » : position du navigateur, après l'accord de l'automobiliste (demande du navigateur).
 * Le serveur l'arrondit (request.location_decimals). Sans géolocalisation : seule la saisie de la ville est proposée.
 */
export function GeolocateButton({ token, action }: { token: string; action: (form: FormData) => Promise<void> }) {
  const t = useTranslations("Journey.location");
  const supported = useSyncExternalStore(noSubscribe, () => "geolocation" in navigator, () => false);
  const [status, setStatus] = useState<"idle" | "locating" | "denied">("idle");
  const form = useRef<HTMLFormElement>(null);
  const latitude = useRef<HTMLInputElement>(null);
  const longitude = useRef<HTMLInputElement>(null);
  if (!supported) return null;

  const locate = () => {
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        latitude.current!.value = String(position.coords.latitude);
        longitude.current!.value = String(position.coords.longitude);
        form.current!.requestSubmit();
      },
      () => setStatus("denied"),
    );
  };

  return (
    <form ref={form} action={action} className="geolocate">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="latitude" ref={latitude} />
      <input type="hidden" name="longitude" ref={longitude} />
      <button type="button" className="button button--secondary" onClick={locate} disabled={status === "locating"} data-testid="geolocate">
        {status === "locating" ? t("locating") : t("geolocate")}
      </button>
      <p className="field__hint">{t("geolocateHint")}</p>
      {status === "denied" && (
        <p className="field__error" role="alert">
          {t("denied")}
        </p>
      )}
    </form>
  );
}
