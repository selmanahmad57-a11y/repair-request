// hardcode-ok: longueur maximale de la partie lisible d'une adresse de page publique (contrainte technique d'URL)
const SLUG_MAX_LENGTH = 60;
const FALLBACK = "garage";

/** « Garage de l'Étoile » → « garage-de-l-etoile » (lettres latines et chiffres seulement). */
export function slugify(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= SLUG_MAX_LENGTH) return slug;
  const cut = slug.slice(0, SLUG_MAX_LENGTH);
  const boundary = cut.lastIndexOf("-");
  return (boundary > 0 ? cut.slice(0, boundary) : cut).replace(/-+$/, "");
}

/**
 * Adresse lisible de la page publique : nom du garage suivi de la ville (sauf si le nom la contient déjà).
 * Écriture non latine (ex. arabe) : « garage » suivi de la ville, ou « garage » seul.
 */
export function garageSlugBase(name: string, city: string | null): string {
  const nameSlug = slugify(name);
  const citySlug = city ? slugify(city) : "";
  const parts = [nameSlug || FALLBACK];
  if (citySlug && !`-${nameSlug}-`.includes(`-${citySlug}-`)) parts.push(citySlug);
  return slugify(parts.join("-")) || FALLBACK;
}
