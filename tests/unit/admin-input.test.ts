import { describe, expect, it } from "vitest";
import { parseEntryForm, type EntryFormRules } from "@/lib/catalog/admin-input";

const rules: EntryFormRules = {
  languages: ["fr", "en", "pt", "ar"],
  labelMaxLength: 30,
  maxProbableItems: 3,
  systemIds: [1, 2],
  itemIds: [10, 11, 12],
};

function form(fields: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const v of Array.isArray(value) ? value : [value]) data.append(name, v);
  }
  return data;
}

const labels = { "label.fr": "Vanne EGR", "label.en": "EGR valve", "label.pt": "Válvula EGR", "label.ar": "صمام EGR" };

describe("formulaire d'entrée du catalogue (administration)", () => {
  it("création d'une pièce : valeurs lues et nettoyées", () => {
    const result = parseEntryForm(
      form({
        type: "item",
        key: "egr_valve",
        systemId: "2",
        active: "on",
        ...labels,
        "synonyms.fr": "egr\n  vanne de recirculation \n\negr",
        energies: ["diesel", "petrol", "plutonium"],
      }),
      rules,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        type: "item",
        key: "egr_valve",
        systemId: 2,
        active: true,
        labels: { fr: "Vanne EGR", en: "EGR valve", pt: "Válvula EGR", ar: "صمام EGR" },
        synonyms: { fr: ["egr", "vanne de recirculation"], en: [], pt: [], ar: [] },
        energies: ["diesel", "petrol"],
        items: [],
        urgent: false,
      },
    });
  });

  it("« urgent » : case lue pour un symptôme, toujours faux pour une pièce", () => {
    const symptom = parseEntryForm(form({ type: "symptom", key: "soft_pedal", systemId: "1", ...labels, "item.0": "10", urgent: "on" }), rules);
    expect(symptom.ok && symptom.value.urgent).toBe(true);
    const item = parseEntryForm(form({ type: "item", key: "pads", systemId: "1", ...labels, urgent: "on" }), rules);
    expect(item.ok && item.value.urgent).toBe(false);
  });

  it("erreurs par champ : clé, système, libellé manquant ou trop long", () => {
    const result = parseEntryForm(
      form({ type: "item", key: "Vanne EGR", systemId: "9", "label.fr": "x".repeat(31), "label.en": "EGR", "label.pt": "EGR" }),
      rules,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual({
      key: "keyInvalid",
      systemId: "systemInvalid",
      "label.fr": "labelTooLong",
      "label.ar": "labelRequired",
    });
  });

  it("symptôme : pièces probables dans l'ordre, au moins une, sans doublon, existantes", () => {
    const base = { type: "symptom", key: "black_smoke", systemId: "1", ...labels };
    const ok = parseEntryForm(form({ ...base, "item.0": "12", "item.1": "", "item.2": "10" }), rules);
    expect(ok.ok && ok.value.items).toEqual([12, 10]);
    const none = parseEntryForm(form({ ...base, "item.0": "99" }), rules);
    expect(!none.ok && none.errors.items).toBe("itemsRequired");
    const twice = parseEntryForm(form({ ...base, "item.0": "11", "item.1": "11" }), rules);
    expect(!twice.ok && twice.errors.items).toBe("itemsDuplicate");
  });

  it("modification : type et clé imposés par l'entrée existante, inactive si la case est décochée", () => {
    const result = parseEntryForm(
      form({ type: "symptom", key: "autre_cle", systemId: "1", ...labels }),
      rules,
      { type: "item", key: "egr_valve" },
    );
    expect(result.ok && result.value).toMatchObject({ type: "item", key: "egr_valve", active: false });
  });

  it("synonyme trop long refusé", () => {
    const result = parseEntryForm(
      form({ type: "item", key: "k", systemId: "1", ...labels, "synonyms.en": "ok\n" + "y".repeat(31) }),
      rules,
    );
    expect(!result.ok && result.errors["synonyms.en"]).toBe("synonymTooLong");
  });
});
