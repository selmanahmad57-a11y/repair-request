"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { CatalogSearchResult } from "@/lib/catalog/search";

// hardcode-ok: délai d'attente de frappe avant la requête (confort d'interface, sans signification métier)
const DEBOUNCE_MS = 250;

interface Props {
  locale: string;
  energy: string;
  initialQuery: string;
  /** Résultats calculés par le serveur après validation du formulaire (sans JavaScript), ou null. */
  initialResults: CatalogSearchResult[] | null;
  minQueryLength: number;
  /** F4 — formulaire de choix des pannes (attribut form) : une case par résultat ; absent = consultation seule. */
  selectForm?: string;
  selectedKeys?: string[];
}

/**
 * Recherche dans le catalogue de pannes (F2). Sans JavaScript : formulaire GET, résultats rendus par le serveur
 * (et recherche sans résultat enregistrée). Avec JavaScript : suggestions dès {minQueryLength} caractères.
 */
export function CatalogSearch({ locale, energy, initialQuery, initialResults, minQueryLength, selectForm, selectedKeys = [] }: Props) {
  const t = useTranslations("Repair");
  const tj = useTranslations("Journey");
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState(initialResults);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inflight = useRef<AbortController>(undefined);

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
      setResults(null);
      return;
    }
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      inflight.current = controller;
      try {
        const response = await fetch(`/api/catalog/search?${new URLSearchParams({ q: trimmed, locale, energy })}`, {
          signal: controller.signal,
        });
        if (response.ok) setResults(((await response.json()) as { results: CatalogSearchResult[] }).results);
      } catch {
        // Requête annulée par une nouvelle frappe, ou réseau indisponible : le formulaire GET reste utilisable.
      }
    }, DEBOUNCE_MS);
  };

  return (
    <section className="catalog-search" aria-labelledby="catalog-search-title">
      <h2 id="catalog-search-title">{t("searchTitle")}</h2>
      <form method="get" role="search" className="vehicle-search__form">
        <label htmlFor="catalog-search-input">{t("searchLabel")}</label>
        <p id="catalog-search-hint" className="field__hint">
          {t("searchHint")}
        </p>
        <div className="vehicle-search__row">
          <input
            id="catalog-search-input"
            name="q"
            type="search"
            autoComplete="off"
            aria-describedby="catalog-search-hint"
            value={query}
            onChange={(event) => onChange(event.target.value)}
          />
          <button type="submit" className="button">
            {t("searchSubmit")}
          </button>
        </div>
      </form>

      <p role="status" className="vehicle-search__status">
        {results === null ? null : results.length === 0 ? t("searchNoResults") : t("searchResults", { count: results.length })}
      </p>
      {results !== null && results.length > 0 && (
        <ul className="catalog-search__results">
          {results.map((result) => (
            <li key={`${result.type}-${result.key}`} className="catalog-search__result" data-key={result.key}>
              <p className="catalog-search__head">
                {selectForm && (
                  <input
                    type="checkbox"
                    form={selectForm}
                    name="issue"
                    value={`${result.type}:${result.key}`}
                    id={`search-${result.type}-${result.key}`}
                    defaultChecked={selectedKeys.includes(`${result.type}:${result.key}`)}
                    aria-label={tj("issues.choose", { label: result.label })}
                  />
                )}
                <span className="catalog-search__label">{result.label}</span>
                <span className="catalog-search__type">{t(result.type === "symptom" ? "typeSymptom" : "typeItem")}</span>
              </p>
              <p className="catalog-search__meta">
                {result.matchedTerm ? t("matchedVia", { system: result.systemLabel, term: result.matchedTerm }) : result.systemLabel}
              </p>
              {result.probableItems.length > 0 && (
                <>
                  <p className="catalog__probable-title">{t("probableItems")}</p>
                  <ul>
                    {result.probableItems.map((item) => (
                      <li key={item.key} data-key={item.key}>
                        {item.label}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
