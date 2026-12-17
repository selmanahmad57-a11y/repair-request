"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { UNKNOWN_GENERATION } from "@/lib/vehicles/constants";
import type { VehicleSuggestion } from "@/lib/vehicles/search";

// hardcode-ok: délai d'attente de frappe avant la requête (confort d'interface, sans signification métier)
const DEBOUNCE_MS = 250;

interface Props {
  initialQuery: string;
  /** Résultats calculés côté serveur (fonctionne sans JavaScript), ou null si aucune recherche. */
  initialSuggestions: VehicleSuggestion[] | null;
  minQueryLength: number;
  /** Élément du titre : h3 dans « Changer de véhicule », sous le titre « Votre véhicule ». */
  heading?: "h2" | "h3";
}

/**
 * Barre de recherche des véhicules (F1). Sans JavaScript : formulaire GET, résultats rendus par le serveur.
 * Avec JavaScript : suggestions en direct (API /api/vehicles/search), annoncées aux lecteurs d'écran.
 */
export function VehicleSearch({ initialQuery, initialSuggestions, minQueryLength, heading: Heading = "h2" }: Props) {
  const t = useTranslations("Vehicle");
  const [query, setQuery] = useState(initialQuery);
  const [suggestions, setSuggestions] = useState(initialSuggestions);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inflight = useRef<AbortController>(undefined);

  // Annule la frappe en attente et la requête en cours (nouvelle frappe ou démontage).
  const cancel = () => {
    clearTimeout(timer.current);
    inflight.current?.abort();
  };
  useEffect(() => cancel, []);

  const onChange = (value: string) => {
    setQuery(value);
    cancel();
    const trimmed = value.trim();
    if (trimmed.length < minQueryLength) {
      setSuggestions(null);
      return;
    }
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      inflight.current = controller;
      try {
        const response = await fetch(`/api/vehicles/search?${new URLSearchParams({ q: trimmed })}`, {
          signal: controller.signal,
        });
        if (response.ok) setSuggestions(((await response.json()) as { suggestions: VehicleSuggestion[] }).suggestions);
      } catch {
        // Requête annulée par une nouvelle frappe, ou réseau indisponible : le formulaire GET reste utilisable.
      }
    }, DEBOUNCE_MS);
  };

  const years = (s: VehicleSuggestion) =>
    s.yearStart !== null && s.yearEnd !== null
      ? t("suggestionYears", { start: String(s.yearStart), end: String(s.yearEnd) })
      : s.yearStart !== null
        ? t("suggestionFrom", { start: String(s.yearStart) })
        : null;

  return (
    <section className="vehicle-search" aria-labelledby="vehicle-search-title">
      <Heading id="vehicle-search-title">{t("searchTitle")}</Heading>
      <form method="get" role="search" className="vehicle-search__form">
        <label htmlFor="vehicle-search-input">{t("searchLabel")}</label>
        <p id="vehicle-search-hint" className="field__hint">
          {t("searchHint")}
        </p>
        <div className="vehicle-search__row">
          <input
            id="vehicle-search-input"
            name="q"
            type="search"
            autoComplete="off"
            aria-describedby="vehicle-search-hint"
            value={query}
            onChange={(event) => onChange(event.target.value)}
          />
          <button type="submit" className="button">
            {t("searchSubmit")}
          </button>
        </div>
      </form>

      <p role="status" className="vehicle-search__status">
        {suggestions === null
          ? null
          : suggestions.length === 0
            ? t("searchNoResults")
            : t("searchResults", { count: suggestions.length })}
      </p>
      {suggestions !== null && suggestions.length > 0 && (
        <ul className="vehicle-search__results">
          {suggestions.map((s) => (
            <li key={`${s.modelId}-${s.generationId ?? ""}`}>
              <Link
                className="vehicle-search__result"
                href={{
                  pathname: "/vehicle",
                  query: {
                    make: s.makeId,
                    model: s.modelId,
                    // Suggestion de modèle (sans génération) : « Je ne sais pas » par défaut, pour pouvoir
                    // créer la demande tout de suite ; la génération reste modifiable dans la sélection.
                    generation: s.generationId ?? UNKNOWN_GENERATION,
                    ...(s.energy !== null && { energy: s.energy }),
                  },
                }}
              >
                <span className="vehicle-search__name">
                  {[s.makeName, s.modelName, s.generationName].filter(Boolean).join(" ")}
                </span>
                {years(s) && <span className="vehicle-search__meta">{years(s)}</span>}
                {s.energy && <span className="vehicle-search__energy">{t(`energies.${s.energy}`)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
