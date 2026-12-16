/**
 * Icônes des tuiles de thème (étape « panne », F2). Le catalogue (catalog.json, colonne repair_systems.icon) choisit
 * l'icône de chaque système parmi ces noms ; le dessin est dans components/request/ThemeIcon.tsx.
 */
export const THEME_ICONS = ["engine", "plug", "brake", "steering", "battery", "gearbox", "snowflake", "exhaust", "car", "wrench"] as const;

export type ThemeIconName = (typeof THEME_ICONS)[number];

/** Icône par défaut (valeur par défaut de la colonne) : utilisée aussi pour un nom inconnu. */
export const DEFAULT_THEME_ICON: ThemeIconName = "wrench";

export function themeIcon(name: string): ThemeIconName {
  return (THEME_ICONS as readonly string[]).includes(name) ? (name as ThemeIconName) : DEFAULT_THEME_ICON;
}
