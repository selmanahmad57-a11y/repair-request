"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { PendingProbe, SubmitButton } from "@/components/SubmitButton";
import { Link } from "@/i18n/navigation";
import { entryIndex, selectedByTheme, type PickerEntry, type PickerTheme } from "@/lib/catalog/picker";
import type { CatalogSearchResult, CatalogThemeMatch } from "@/lib/catalog/search";

// hardcode-ok: délai d'attente de frappe avant la requête (confort d'interface, sans signification métier)
const DEBOUNCE_MS = 250;
const FORM_ID = "issues-form";
const THEME_TITLE_ID = "theme-title";

const noSubscription = () => () => {};
/** Vrai une fois le composant hydraté (JavaScript actif), faux au rendu serveur. */
const useHydrated = () => useSyncExternalStore(noSubscription, () => true, () => false);

interface SearchOutcome {
  results: CatalogSearchResult[];
  themes: CatalogThemeMatch[];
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
  /** Recherche validée (Entrée) : enregistrée par le serveur si elle ne trouve rien. */
  recordMiss: (token: string, query: string) => Promise<void>;
  error: "required" | "tooMany" | null;
  initialQuery: string;
  /** Résultats calculés par le serveur après validation du formulaire de recherche (sans JavaScript), ou null. */
  initialOutcome: SearchOutcome | null;
  /** Thème ouvert par le lien ?theme= (sans JavaScript), ou null. */
  initialTheme: string | null;
  minQueryLength: number;
}

/**
 * F2, F4 étape 1 — choix des pannes, d'après la maquette (accueil, thème ouvert, recherche) :
 * - recherche en direct (libellés, synonymes, thèmes ; accents et mots vides ignorés) ; « trouvé avec « mot » » quand
 *   c'est un synonyme qui correspond ;
 * - étiquettes des pannes choisies sous la recherche, retirables d'un appui ;
 * - « Les plus demandés » (paramètre), puis les thèmes en tuiles sur 2 colonnes ; un appui ouvre le thème à la place de
 *   la grille, « Tous les thèmes » y revient ;
 * - carte entièrement cliquable (<label> de sa case), badge « Urgent » venu du catalogue ;
 * - carte « Je ne trouve pas mon problème » toujours visible ; bouton « Continuer · N » fixé en bas, désactivé à 0.
 * Sans JavaScript : cases nommées « issue » dans le formulaire, recherche par GET (?q=), thèmes par lien (?theme=).
 */
export function IssuePicker(props: Props) {
  const { token, locale, energy, themes, frequent, safety, max, draft, error, minQueryLength } = props;
  const t = useTranslations("Repair");
  const tj = useTranslations("Journey");
  const format = useFormatter();
  const index = useMemo(() => entryIndex(themes), [themes]);
  const [selected, setSelected] = useState(() => new Set(props.initialSelected.filter((id) => index.has(id))));
  const hydrated = useHydrated();
  const [limitReached, setLimitReached] = useState(false);
  const [query, setQuery] = useState(props.initialQuery);
  const [outcome, setOutcome] = useState(props.initialOutcome);
  const [openTheme, setOpenTheme] = useState(props.initialTheme);
  // Envoi du formulaire des pannes en cours (le bouton est hors du formulaire : PendingProbe le signale).
  const [submitting, setSubmitting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inflight = useRef<AbortController>(undefined);
  /** Élément à focaliser après le prochain rendu (titre du thème ouvert, tuile au retour). */
  const focusNext = useRef<string>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      inflight.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = undefined;
  });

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

  const search = async (trimmed: string, validated: boolean) => {
    const controller = new AbortController();
    inflight.current = controller;
    try {
      const response = await fetch(`/api/catalog/search?${new URLSearchParams({ q: trimmed, locale, energy })}`, { signal: controller.signal });
      if (!response.ok) return;
      const found = (await response.json()) as SearchOutcome;
      setOutcome({ results: found.results, themes: found.themes });
      if (validated && found.results.length === 0 && found.themes.length === 0) await props.recordMiss(token, trimmed);
    } catch {
      // Requête annulée par une nouvelle frappe, ou réseau indisponible : le formulaire GET reste utilisable.
    }
  };

  const onSearch = (value: string) => {
    setQuery(value);
    clearTimeout(timer.current);
    inflight.current?.abort();
    const trimmed = value.trim();
    if (trimmed.length < minQueryLength) {
      setOutcome(null);
      return;
    }
    timer.current = setTimeout(() => void search(trimmed, false), DEBOUNCE_MS);
  };

  /** Entrée dans la recherche, avec JavaScript : recherche immédiate sans recharger la page (sélection conservée). */
  const onSubmitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearTimeout(timer.current);
    inflight.current?.abort();
    const trimmed = query.trim();
    if (trimmed.length >= minQueryLength) void search(trimmed, true);
  };

  const showTheme = (key: string | null, event?: MouseEvent) => {
    event?.preventDefault();
    if (key) {
      onSearch("");
      focusNext.current = THEME_TITLE_ID;
    } else if (openTheme) {
      focusNext.current = `tile-${openTheme}`;
    }
    setOpenTheme(key);
  };

  const counts = selectedByTheme(selected, index);
  const themeByKey = new Map(themes.map((theme) => [theme.key, theme]));
  const theme = openTheme ? themeByKey.get(openTheme) : undefined;
  const nothingFound = outcome !== null && outcome.results.length === 0 && outcome.themes.length === 0;
  const themeHref = (key: string | null) => ({ pathname: `/request/${token}/repair`, query: key ? { theme: key } : {} });
  const searched = query.trim();

  /**
   * Case d'une panne : toute la carte (ou la pastille) est le <label> de sa case ; nom accessible = libellé seul,
   * ligne secondaire et badge en description.
   */
  const choice = (section: string, entry: PickerEntry, options: { pill?: boolean; detail?: string } = {}) => {
    const domId = `${section}-${entry.id.replace(":", "-")}`;
    const checked = selected.has(entry.id);
    const described = [options.detail ? `${domId}-detail` : null, entry.urgent ? `${domId}-urgent` : null].filter(Boolean).join(" ") || undefined;
    const text = (
      <>
        <span className="issue-choice__text">
          <span id={`${domId}-label`} className="issue-choice__label">
            {entry.label}
          </span>
          {options.detail && (
            <span id={`${domId}-detail`} className="issue-choice__detail">
              {options.detail}
            </span>
          )}
        </span>
        {entry.urgent && (
          <span id={`${domId}-urgent`} className="issue-choice__urgent" data-testid="urgent">
            {t("urgent")}
          </span>
        )}
      </>
    );
    return (
      <li key={entry.id} className={options.pill ? "issue-choice issue-choice--pill" : "issue-choice issue-choice--card"} data-key={entry.key}>
        {draft ? (
          <label className="issue-choice__body">
            <input
              type="checkbox"
              id={domId}
              className="issue-choice__input"
              form={FORM_ID}
              // Avec JavaScript, la sélection part par les champs cachés du formulaire (une seule fois par panne).
              name={hydrated ? undefined : "issue"}
              value={entry.id}
              checked={checked}
              onChange={(event) => toggle(entry.id, event.target.checked)}
              aria-labelledby={`${domId}-label`}
              aria-describedby={described}
            />
            {text}
          </label>
        ) : (
          <div className="issue-choice__body">{text}</div>
        )}
      </li>
    );
  };

  let body: ReactNode;
  if (outcome !== null) {
    body = (
      <section aria-labelledby="results-title" className="issue-picker__results">
        <h2 id="results-title" className="issue-picker__count" data-testid="results-title">
          {/* Requête isolée (<bdi>) : une requête en lettres latines garde ses guillemets dans une page arabe. */}
          {outcome.results.length > 0
            ? t.rich("searchResults", { count: outcome.results.length, query: searched, term: (chunks) => <bdi>{chunks}</bdi> })
            : t.rich("searchNoResults", { query: searched, term: (chunks) => <bdi>{chunks}</bdi> })}
        </h2>
        {outcome.themes.length > 0 && (
          <ul className="theme-shortcuts" data-testid="search-themes">
            {outcome.themes.map((match) => {
              const target = themeByKey.get(match.key);
              return (
                <li key={match.key}>
                  <Link href={themeHref(match.key)} className="theme-shortcut" onClick={(event) => showTheme(match.key, event)}>
                    <span className="theme-tile__icon">
                      <Icon name={target?.icon ?? "wrench"} />
                    </span>
                    <span className="issue-choice__text">
                      <span className="issue-choice__label">{t("themeResult", { theme: match.label })}</span>
                      <span className="issue-choice__detail">
                        {[t("themeSymptomCount", { count: target?.symptoms.length ?? 0 }), match.matchedTerm ? t("matchedVia", { term: match.matchedTerm }) : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <Icon name="chevron" className="icon--end" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {outcome.results.length > 0 && (
          <ul className="issue-choices" data-testid="search-results">
            {/* Symptômes d'abord (l'étape porte sur les symptômes), pièces ensuite ; ordre de pertinence conservé. */}
            {[...outcome.results].sort((a, b) => Number(a.type === "item") - Number(b.type === "item")).map((result) =>
              choice(
                "search",
                { id: `${result.type}:${result.key}`, key: result.key, label: result.label, urgent: result.urgent },
                {
                  detail: [result.systemLabel, result.type === "item" ? t("typeItem") : null, result.matchedTerm ? t("matchedVia", { term: result.matchedTerm }) : null]
                    .filter(Boolean)
                    .join(" · "),
                },
              ),
            )}
          </ul>
        )}
      </section>
    );
  } else if (theme) {
    body = (
      <section aria-labelledby={THEME_TITLE_ID} className="theme-view" data-testid="theme-view" data-theme={theme.key}>
        <Link href={themeHref(null)} className="theme-view__back" onClick={(event) => showTheme(null, event)} data-testid="all-themes">
          <Icon name="chevron" className="icon--flip" />
          {t("allThemes")}
        </Link>
        <h2 id={THEME_TITLE_ID} tabIndex={-1}>
          {theme.label}
        </h2>
        <p className="field__hint">{t("themeHint")}</p>
        {safety[theme.key]}
        {theme.symptoms.length > 0 && (
          <ul className="issue-choices" aria-labelledby={THEME_TITLE_ID}>
            {theme.symptoms.map((entry) => choice(`theme-${theme.key}`, entry))}
          </ul>
        )}
        {theme.items.length > 0 && (
          <details className="theme-view__items" data-testid={`items-${theme.key}`}>
            <summary>{t("themeItems", { count: theme.items.length })}</summary>
            <ul className="issue-choices">{theme.items.map((entry) => choice(`items-${theme.key}`, entry))}</ul>
          </details>
        )}
      </section>
    );
  } else {
    body = (
      <>
        {frequent.length > 0 && (
          <section aria-labelledby="frequent-title">
            <h2 id="frequent-title">{t("frequentTitle")}</h2>
            <ul className="issue-choices issue-choices--pills" data-testid="frequent">
              {frequent.map((entry) => choice("frequent", entry, { pill: true }))}
            </ul>
          </section>
        )}
        <section aria-labelledby="themes-title">
          <h2 id="themes-title">{t("themesTitle")}</h2>
          <ul className="theme-grid" data-testid="themes">
            {themes.map((item) => {
              const count = counts.get(item.key) ?? 0;
              return (
                <li key={item.key}>
                  <Link
                    href={themeHref(item.key)}
                    id={`tile-${item.key}`}
                    className="theme-tile"
                    data-chosen={count > 0 || undefined}
                    data-testid={`theme-${item.key}`}
                    onClick={(event) => showTheme(item.key, event)}
                  >
                    <span className="theme-tile__icon">
                      <Icon name={item.icon} />
                    </span>
                    {count > 0 && (
                      <span className="theme-tile__count" data-testid="theme-count">
                        <span aria-hidden="true">{format.number(count)}</span>
                        <span className="visually-hidden">{t("themeChosen", { count })}</span>
                      </span>
                    )}
                    <span className="theme-tile__label">{item.label}</span>
                    <span className="theme-tile__examples">{item.examples.join(t("examplesSeparator"))}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </>
    );
  }

  return (
    <div className="issue-picker">
      <div className="issue-picker__top">
        <form method="get" role="search" className="issue-search" onSubmit={onSubmitSearch}>
          <label htmlFor="catalog-search-input" className="visually-hidden">
            {t("searchLabel")}
          </label>
          <Icon name="search" className="issue-search__icon" />
          <input
            id="catalog-search-input"
            name="q"
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            placeholder={t("searchPlaceholder")}
            value={query}
            onChange={(event) => onSearch(event.target.value)}
          />
          {hydrated && query && (
            <button type="button" className="issue-search__clear" aria-label={t("searchClear")} onClick={() => onSearch("")} data-testid="search-clear">
              <Icon name="close" />
            </button>
          )}
        </form>

        {draft && (
          <section className="issue-picker__selection" aria-labelledby="selection-title" data-testid="selection">
            <h2 id="selection-title" className="visually-hidden">
              {t("selectionTitle")}
            </h2>
            {error && (
              <p className="field__error" role="alert" data-testid="issues-error">
                {tj(`issues.errors.${error}`, { max })}
              </p>
            )}
            {selected.size > 0 && (
              <ul className="chips">
                {[...selected].map((id) => {
                  const label = index.get(id)?.label ?? "";
                  return (
                    <li key={id} data-key={id}>
                      {hydrated ? (
                        <button type="button" className="chip" onClick={() => toggle(id, false)} aria-label={t("remove", { label })}>
                          {label}
                          <Icon name="close" className="chip__remove" />
                        </button>
                      ) : (
                        <span className="chip">{label}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <p id="selection-count" className={limitReached ? "field__error" : "visually-hidden"} aria-live="polite" data-testid="selection-count">
              {limitReached ? tj("issues.errors.tooMany", { max }) : t("selectionCount", { count: selected.size, max })}
            </p>
          </section>
        )}
      </div>

      <div className="issue-picker__body">
        {body}
        <Link href={`/request/${token}/describe`} className="describe-card" data-testid="describe-link">
          <span className="describe-card__icon">
            <Icon name="mic" />
          </span>
          <span className="describe-card__text">
            <span className="describe-card__title" data-testid="describe-title">
              {nothingFound ? t("describeTitleNoResult") : t("describeTitle")}
            </span>
            <span>{nothingFound ? t("describeTextNoResult") : t("describeText")}</span>
          </span>
        </Link>
      </div>

      {draft && (
        <>
          <form id={FORM_ID} action={props.action}>
            <PendingProbe onChange={setSubmitting} />
            <input type="hidden" name="token" value={token} />
            {hydrated && [...selected].map((id) => <input key={id} type="hidden" name="issue" value={id} />)}
          </form>
          <div className="step-bar">
            <SubmitButton
              form={FORM_ID}
              pending={submitting}
              className="button step-bar__submit"
              // Sans JavaScript, le bouton reste actif : le serveur répond « Cochez au moins une panne ».
              disabled={hydrated && selected.size === 0}
              aria-describedby="issues-next"
              data-testid="issues-submit"
            >
              {t("continue", { count: selected.size })}
            </SubmitButton>
            <p id="issues-next" className="step-bar__next">
              {t("nextStep")}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
