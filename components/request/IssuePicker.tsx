"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { entryIndex, selectedByTheme, type PickerEntry, type PickerTheme } from "@/lib/catalog/picker";
import type { CatalogSearchResult } from "@/lib/catalog/search";

// hardcode-ok: délai d'attente de frappe avant la requête (confort d'interface, sans signification métier)
const DEBOUNCE_MS = 250;
// hardcode-ok: même point de rupture que globals.css (écran étroit : un seul thème ouvert à la fois)
const NARROW_SCREEN = "(max-width: 30rem)";
const FORM_ID = "issues-form";

const noSubscription = () => () => {};
/** Vrai une fois le composant hydraté (JavaScript actif), faux au rendu serveur. */
const useHydrated = () => useSyncExternalStore(noSubscription, () => true, () => false);
/** Écran étroit (media query), faux au rendu serveur. */
function useNarrowScreen() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(NARROW_SCREEN);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(NARROW_SCREEN).matches,
    () => false,
  );
}

interface Props {
  token: string;
  locale: string;
  energy: string;
  themes: PickerTheme[];
  frequent: PickerEntry[];
  /** Alertes de sécurité de chaque thème, rendues par le serveur (clé : thème). */
  safety: Record<string, ReactNode>;
  initialSelected: string[];
  max: number;
  /** Demande encore modifiable : cases, sélection et envoi ; sinon consultation seule. */
  draft: boolean;
  action: (form: FormData) => Promise<void>;
  error: "required" | "tooMany" | null;
  initialQuery: string;
  /** Résultats calculés par le serveur après validation du formulaire de recherche (sans JavaScript), ou null. */
  initialResults: CatalogSearchResult[] | null;
  minQueryLength: number;
  /** Pièces probables citées par carte (paramètre catalog.probable_items_shown), y compris dans les résultats. */
  probableShown: number;
}

/**
 * F2, F4 étape 1 — choix des pannes : recherche (synonymes, fautes, 4 langues) qui filtre en direct, sélection en
 * étiquettes retirables, symptômes fréquents, thèmes repliés (un seul ouvert à la fois sur écran étroit), cartes
 * entièrement cliquables. Sans JavaScript : cases nommées « issue » dans le formulaire, recherche par GET, thèmes
 * repliables natifs (<details>).
 */
export function IssuePicker(props: Props) {
  const { token, locale, energy, themes, frequent, safety, max, draft, error, minQueryLength } = props;
  const t = useTranslations("Repair");
  const tj = useTranslations("Journey");
  const format = useFormatter();
  const index = useMemo(() => entryIndex(themes), [themes]);
  const [selected, setSelected] = useState(() => new Set(props.initialSelected.filter((id) => index.has(id))));
  const hydrated = useHydrated();
  const narrow = useNarrowScreen();
  const [limitReached, setLimitReached] = useState(false);
  const [query, setQuery] = useState(props.initialQuery);
  const [results, setResults] = useState(props.initialResults);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inflight = useRef<AbortController>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      inflight.current?.abort();
    },
    [],
  );

  /** Plafond request.max_issues : au-delà, la case reste décochée et le plafond est annoncé. */
  const toggle = (id: string, checked: boolean) => {
    if (checked && !selected.has(id) && selected.size >= max) {
      setLimitReached(true);
      return;
    }
    setLimitReached(false);
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const onSearch = (value: string) => {
    setQuery(value);
    clearTimeout(timer.current);
    inflight.current?.abort();
    const trimmed = value.trim();
    if (trimmed.length < minQueryLength) {
      setResults(null);
      return;
    }
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      inflight.current = controller;
      try {
        const response = await fetch(`/api/catalog/search?${new URLSearchParams({ q: trimmed, locale, energy })}`, { signal: controller.signal });
        if (response.ok) setResults(((await response.json()) as { results: CatalogSearchResult[] }).results);
      } catch {
        // Requête annulée par une nouvelle frappe, ou réseau indisponible : le formulaire GET reste utilisable.
      }
    }, DEBOUNCE_MS);
  };

  const counts = selectedByTheme(selected, index);
  const searching = results !== null && results.length > 0;
  const probableHint = (entry: Pick<PickerEntry, "probable">) =>
    entry.probable.length > 0 ? t("probableShort", { items: format.list(entry.probable, { type: "conjunction" }) }) : undefined;

  /** Carte : toute la carte est le <label> de sa case ; nom accessible = libellé seul, pièces probables en description. */
  const card = (section: string, entry: { id: string; key: string; label: string }, hint?: string, badge?: string) => {
    const domId = `${section}-${entry.id.replace(":", "-")}`;
    const checked = selected.has(entry.id);
    const text = (
      <span className="issue-card__text">
        <span id={`${domId}-label`} className="issue-card__label">
          {entry.label}
        </span>
        {badge && <span className="issue-card__badge">{badge}</span>}
        {hint && (
          <span id={`${domId}-hint`} className="issue-card__hint">
            {hint}
          </span>
        )}
      </span>
    );
    return (
      <li key={entry.id} className="issue-card" data-key={entry.key}>
        {draft ? (
          <label className="issue-card__body" data-checked={checked || undefined}>
            <input
              type="checkbox"
              id={domId}
              form={FORM_ID}
              // Avec JavaScript, la sélection part par les champs cachés du formulaire (une seule fois par panne).
              name={hydrated ? undefined : "issue"}
              value={entry.id}
              checked={checked}
              onChange={(event) => toggle(entry.id, event.target.checked)}
              aria-labelledby={`${domId}-label`}
              aria-describedby={hint ? `${domId}-hint` : undefined}
            />
            {text}
          </label>
        ) : (
          <div className="issue-card__body">{text}</div>
        )}
      </li>
    );
  };

  return (
    <div className="issue-picker">
      {draft && (
        <section className="issue-picker__selection" aria-labelledby="selection-title" data-testid="selection">
          <h2 id="selection-title">{t("selectionTitle")}</h2>
          <p id="issues-hint" className="field__hint">
            {tj("issues.hint", { max })}
          </p>
          {error && (
            <p className="field__error" role="alert" data-testid="issues-error">
              {tj(`issues.errors.${error}`, { max })}
            </p>
          )}
          {selected.size === 0 ? (
            <p className="issue-picker__empty">{t("selectionEmpty")}</p>
          ) : (
            <ul className="chips" aria-label={t("selectionTitle")}>
              {[...selected].map((id) => (
                <li key={id} className="chip" data-key={id}>
                  <span>{index.get(id)?.label}</span>
                  {hydrated && (
                    <button type="button" className="chip__remove" onClick={() => toggle(id, false)} aria-label={t("remove", { label: index.get(id)?.label ?? "" })} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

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
              onChange={(event) => onSearch(event.target.value)}
            />
            <button type="submit" className="button">
              {t("searchSubmit")}
            </button>
          </div>
        </form>
        <p role="status" className="vehicle-search__status">
          {results === null ? null : results.length === 0 ? t("searchNoResults") : t("searchResults", { count: results.length })}
        </p>
        {searching && (
          <ul className="issue-cards" data-testid="search-results">
            {results.map((result) =>
              card(
                "search",
                { id: `${result.type}:${result.key}`, key: result.key, label: result.label },
                [result.matchedTerm ? t("matchedVia", { system: result.systemLabel, term: result.matchedTerm }) : result.systemLabel, probableHint({ probable: result.probableItems.slice(0, props.probableShown).map((item) => item.label) })]
                  .filter(Boolean)
                  .join(" · "),
                t(result.type === "symptom" ? "typeSymptom" : "typeItem"),
              ),
            )}
          </ul>
        )}
        <p className="issue-picker__describe">
          <Link href={`/request/${token}/describe`} data-testid="not-found-link">
            {t("notFoundLink")}
          </Link>
        </p>
      </section>

      {!searching && (
        <>
          {frequent.length > 0 && (
            <section aria-labelledby="frequent-title">
              <h2 id="frequent-title">{t("frequentTitle")}</h2>
              <ul className="issue-cards" data-testid="frequent">
                {frequent.map((entry) => card("frequent", entry, probableHint(entry)))}
              </ul>
            </section>
          )}

          <section aria-labelledby="themes-title">
            <h2 id="themes-title">{t("themesTitle")}</h2>
            <p className="field__hint">{t("themesHint")}</p>
            <div className="themes" data-testid="themes">
              {themes.map((theme) => {
                const count = counts.get(theme.key) ?? 0;
                return (
                  <details key={theme.key} className="theme" name={narrow ? "repair-themes" : undefined} data-testid={`theme-${theme.key}`}>
                    <summary className="theme__summary">
                      <span className="theme__label">{theme.label}</span>
                      {count > 0 && (
                        <span className="theme__count" data-testid="theme-count">
                          {t("themeChosen", { count })}
                        </span>
                      )}
                    </summary>
                    <div className="theme__panel">
                      {safety[theme.key]}
                      {theme.symptoms.length > 0 && (
                        <ul className="issue-cards" aria-label={t("themeSymptoms", { theme: theme.label })}>
                          {theme.symptoms.map((entry) => card(`theme-${theme.key}`, entry, probableHint(entry)))}
                        </ul>
                      )}
                      {theme.items.length > 0 && (
                        <details className="theme__items" data-testid={`items-${theme.key}`}>
                          <summary>{t("themeItems", { count: theme.items.length })}</summary>
                          <ul className="issue-cards">{theme.items.map((entry) => card(`items-${theme.key}`, entry))}</ul>
                        </details>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          </section>
        </>
      )}

      {draft && (
        <>
          <form id={FORM_ID} action={props.action} aria-describedby="issues-hint">
            <input type="hidden" name="token" value={token} />
            {hydrated && [...selected].map((id) => <input key={id} type="hidden" name="issue" value={id} />)}
          </form>
          <div className="issue-picker__bar">
            <p id="selection-count" className="issue-picker__count" aria-live="polite" data-testid="selection-count">
              {limitReached ? tj("issues.errors.tooMany", { max }) : t("selectionCount", { count: selected.size, max })}
            </p>
            <button type="submit" form={FORM_ID} className="button" aria-describedby="selection-count" data-testid="issues-submit">
              {t("continue")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
