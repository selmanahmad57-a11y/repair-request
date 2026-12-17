import type { ReactNode } from "react";
import type { ThemeIconName } from "@/lib/catalog/icons";

/**
 * Icônes de l'interface (traits, couleur du texte), décoratives : toujours masquées aux lecteurs d'écran, le texte
 * voisin porte le sens. Grille 24 × 24.
 */
export type IconName = ThemeIconName | "search" | "close" | "mic" | "chevron" | "check" | "globe" | "caret";

const PATHS: Record<IconName, ReactNode> = {
  // hardcode-ok: tracé SVG (commandes « h » du dessin, pas des heures)
  engine: <path d="M3 10v6M3 13h3M6 9h3l1-2h4l1 2h2l2 2h2v5h-2l-2 2H8l-2-2z" />,
  plug: <path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0zM12 17v5" />,
  brake: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  steering: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 14v7M10 12H3M14 12h7" />
    </>
  ),
  battery: <path d="M3 7h18v12H3zM7 4v3M17 4v3M6.5 13h3M14.5 13h3M16 11.5v3" />,
  gearbox: (
    <>
      <path d="M6 5v14M12 5v14M18 5v7M6 12h12" />
    </>
  ),
  snowflake: <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2" />,
  exhaust: <path d="M2 14h11v4H2zM16 15c1-1 3-1 4 0M16 11c1-1 3-1 4 0M17 7c1-1 2-1 3 0" />,
  car: (
    <>
      <path d="M3 13l2-6h14l2 6v4H3zM3 13h18" />
      <circle cx="7.5" cy="17" r="1.5" />
      <circle cx="16.5" cy="17" r="1.5" />
    </>
  ),
  wrench: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M16.5 16.5L21 21" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  mic: <path d="M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3" />,
  // Pointe vers le début de la ligne (gauche en français) : retournée en écriture de droite à gauche (globals.css).
  chevron: <path d="M15 6l-6 6 6 6" />,
  check: <path d="M5 12l5 5 9-10" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z" />
    </>
  ),
  // Pointe vers le bas (menu dépliant) : identique en RTL.
  caret: <path d="M6 9l6 6 6-6" />,
};

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={["icon", className].filter(Boolean).join(" ")}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
