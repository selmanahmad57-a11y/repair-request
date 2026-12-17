"use client";

import { useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { filterChoices, matchChoice, type NamedChoice } from "@/lib/vehicles/choice";

interface Props {
  id: string;
  label: string;
  /** Aide sous le libellé ; par défaut, le mode d'emploi du champ ; null : aucune (ex. second champ du même genre). */
  hint?: string | null;
  /** Champ caché envoyé avec l'identifiant choisi (ex. « make »). */
  name: string;
  /** Champ texte envoyé avec la saisie (ex. « makeName ») : sans JavaScript, le serveur retrouve le choix par son nom. */
  textName: string;
  choices: readonly NamedChoice[];
  value?: NamedChoice;
  /** Formulaire auquel appartiennent les champs (attribut form). */
  form?: string;
  required?: boolean;
  onSelect: (choice: NamedChoice) => void;
}

/**
 * Champ à saisie avec suggestions (motif « combobox » ARIA 1.2, liste à saisie semi-automatique) : la saisie filtre
 * la liste sans tenir compte des accents ni de la casse ; flèches haut et bas pour parcourir, Entrée pour choisir,
 * Échap pour fermer. Le nombre de suggestions est annoncé. Un nom saisi en entier est choisi en quittant le champ.
 */
export function Combobox({ id, label, hint, name, textName, choices, value, form, required, onSelect }: Props) {
  const t = useTranslations("Combobox");
  const listId = useId();
  const hintId = `${id}-hint`;
  const [text, setText] = useState(value?.name ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [chosen, setChosen] = useState(value);
  const listRef = useRef<HTMLUListElement>(null);
  const matches = useMemo(() => filterChoices(choices, text), [choices, text]);
  // Le choix fait n'est plus valable dès que le texte ne correspond plus à son nom.
  const selected = chosen && chosen.name === text ? chosen : undefined;

  const choose = (choice: NamedChoice) => {
    setText(choice.name);
    setChosen(choice);
    setOpen(false);
    setActive(-1);
    if (choice.id !== value?.id) onSelect(choice);
  };

  const moveTo = (index: number) => {
    setActive(index);
    listRef.current?.children[index]?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      moveTo(Math.min(active + 1, matches.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(Math.max(active - 1, 0));
    } else if (event.key === "Enter" && open && matches[active]) {
      event.preventDefault();
      choose(matches[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  const onBlur = () => {
    setOpen(false);
    setActive(-1);
    if (selected) return;
    const match = matchChoice(choices, text);
    if (match) choose(match);
  };

  const expanded = open && matches.length > 0;

  return (
    <div className="field combobox">
      <label htmlFor={id}>{label}</label>
      {hint !== null && (
        <p id={hintId} className="field__hint">
          {hint ?? t("hint")}
        </p>
      )}
      <input type="hidden" name={name} value={selected?.id ?? ""} form={form} />
      <input
        id={id}
        name={textName}
        type="text"
        role="combobox"
        form={form}
        autoComplete="off"
        spellCheck={false}
        required={required}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
        aria-describedby={hint !== null ? hintId : undefined}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      />
      <ul id={listId} role="listbox" aria-label={t("listLabel", { field: label })} className="combobox__list" ref={listRef} hidden={!expanded}>
        {matches.map((choice, index) => (
          <li
            key={choice.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            className="combobox__option"
            // mousedown : choisi avant la perte du focus du champ (qui fermerait la liste).
            onMouseDown={(event) => {
              event.preventDefault();
              choose(choice);
            }}
          >
            {choice.name}
          </li>
        ))}
      </ul>
      <p className="visually-hidden" role="status">
        {open && text !== "" && !selected ? (matches.length > 0 ? t("results", { count: matches.length }) : t("noMatch")) : ""}
      </p>
    </div>
  );
}
