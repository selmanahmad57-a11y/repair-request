import { getTranslations } from "next-intl/server";
import type { EntryFormProps } from "@/components/admin/EntryForm";
import type { EntryType } from "@/lib/catalog/admin-input";
import { listEntries, listSystems } from "@/lib/catalog/admin-repository";
import { getConfig } from "@/lib/config";
import { vehicleEnergy } from "@/lib/db/schema/vehicles";

/** Données communes du formulaire d'entrée (création et modification) : langues, systèmes, pièces, énergies, limites. */
export async function entryFormProps(
  locale: string,
  type: EntryType,
  defaults: EntryFormProps["defaults"],
  extra: { id?: number; miss?: string } = {},
): Promise<EntryFormProps> {
  const config = getConfig();
  const [languages, systems, entries, maxProbableItems, labelMaxLength, tv] = await Promise.all([
    config.getActiveLanguages(),
    listSystems(locale),
    listEntries(locale),
    config.getSetting("admin.max_probable_items"),
    config.getSetting("admin.label_max_length"),
    getTranslations("Vehicle"),
  ]);
  const names = new Intl.DisplayNames([locale], { type: "language" });
  const items = entries.filter((entry) => entry.type === "item" && (entry.active || defaults.items.includes(entry.id)));
  return {
    type,
    ...extra,
    defaults,
    languages: languages.map((language) => ({
      code: language.code,
      name: names.of(language.code) ?? language.code,
      dir: language.direction,
    })),
    systems: systems.map(({ id, label }) => ({ id, label })),
    itemGroups: systems
      .map((system) => ({
        label: system.label,
        items: items
          .filter((item) => item.systemId === system.id)
          .map((item) => ({ id: item.id, label: item.label ?? item.key })),
      }))
      .filter((group) => group.items.length > 0),
    energies: vehicleEnergy.enumValues.map((value) => ({ value, label: tv(`energies.${value}`) })),
    maxProbableItems,
    labelMaxLength,
  };
}
