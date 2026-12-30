"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  children: ReactNode;
  /** Envoi en cours, pour un bouton placé hors de son formulaire (attribut form) : useFormStatus ne le voit pas. */
  pending?: boolean;
  /** Texte pendant l'envoi ; par défaut « Envoi en cours… ». */
  pendingLabel?: string;
};

/**
 * Bouton d'envoi d'un formulaire à action serveur :
 * - pendant l'envoi, état « en cours » (texte, aria-busy, aspect désactivé) ;
 * - anti-double envoi : tant que l'envoi n'est pas terminé, toute nouvelle soumission du formulaire est ignorée
 *   (double clic, Entrée répétée). Le bouton n'est pas `disabled` pendant l'envoi : il garde le focus ;
 * - sans JavaScript : bouton ordinaire (le serveur reste seul juge : envoi refusé s'il a déjà eu lieu).
 */
export function SubmitButton({ children, pending: pendingProp, pendingLabel, className, onClick, ...rest }: Props) {
  const t = useTranslations("Form");
  const status = useFormStatus();
  const pending = pendingProp ?? status.pending;
  const ref = useRef<HTMLButtonElement>(null);
  // État « en cours » lu par l'écouteur natif ci-dessous (toujours la dernière valeur rendue).
  const pendingRef = useRef(pending);
  // Soumission qui vient de partir : couvre l'instant entre l'événement et le rendu « en cours ». Relâché à la tâche
  // suivante, pour ne jamais rester bloqué si l'envoi a été annulé (validation, autre gestionnaire).
  const justSubmitted = useRef(false);

  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = (event: SubmitEvent) => {
      if (pendingRef.current || justSubmitted.current) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      justSubmitted.current = true;
      setTimeout(() => {
        justSubmitted.current = false;
      });
    };
    // Phase de capture : avant le gestionnaire de React (au niveau de la racine), qui lancerait l'action.
    form.addEventListener("submit", onSubmit, { capture: true });
    return () => form.removeEventListener("submit", onSubmit, { capture: true });
  }, []);

  return (
    <button
      {...rest}
      ref={ref}
      type="submit"
      className={[className, pending ? "is-pending" : null].filter(Boolean).join(" ") || undefined}
      aria-busy={pending || undefined}
      aria-disabled={pending || rest.disabled || undefined}
      onClick={(event) => {
        if (pending) event.preventDefault();
        else onClick?.(event);
      }}
    >
      {pending ? (pendingLabel ?? t("pending")) : children}
    </button>
  );
}

/** Placé dans un formulaire : signale son envoi en cours, pour un bouton rattaché de l'extérieur (attribut form). */
export function PendingProbe({ onChange }: { onChange: (pending: boolean) => void }) {
  const { pending } = useFormStatus();
  useEffect(() => onChange(pending), [pending, onChange]);
  return null;
}
