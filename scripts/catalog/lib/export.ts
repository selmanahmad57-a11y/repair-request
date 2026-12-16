/**
 * Réécriture dans catalog.json des entrées gérées dans l'administration (`pnpm catalog:export`) : Git reste la
 * sauvegarde du catalogue. Fonction pure (sans base), testée par tests/unit/catalog-export.test.ts.
 */
export interface CatalogFileEntry {
  key: string;
  system: string;
  labels: Record<string, string>;
  synonyms?: Record<string, string[]>;
  energies?: string | string[];
  items?: string[];
  urgent?: boolean;
}

export interface CatalogFile {
  version: number;
  energyGroups: Record<string, string[]>;
  systems: { key: string; labels: Record<string, string>; [other: string]: unknown }[];
  items: CatalogFileEntry[];
  symptoms: CatalogFileEntry[];
  [other: string]: unknown;
}

/** Entrée lue en base (clés de système et de pièces déjà résolues). */
export interface AdminCatalogEntry {
  type: "item" | "symptom";
  key: string;
  system: string;
  active: boolean;
  labels: Record<string, string>;
  synonyms: Record<string, string[]>;
  energies: string[];
  /** Clés des pièces probables (symptôme), dans l'ordre. */
  items: string[];
  /** Symptôme urgent (badge) ; écrit seulement s'il est vrai. */
  urgent: boolean;
}

export interface ExportReport {
  added: string[];
  updated: string[];
  /** Entrées désactivées dans l'administration : retirées du fichier (l'import les désactive aussi). */
  removed: string[];
  /** Liens de symptôme retirés car la pièce n'est plus dans le fichier (désactivée). */
  droppedLinks: string[];
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((value) => b.includes(value));

function resolveEnergies(field: string | string[], groups: Record<string, string[]>): string[] {
  return Array.isArray(field) ? field : (groups[field] ?? []);
}

/** Énergies au format du fichier : nom du groupe s'il correspond exactement, sinon liste ; aucune = absent. */
function energiesField(energies: string[], groups: Record<string, string[]>): string | string[] | undefined {
  if (energies.length === 0) return undefined;
  const group = Object.entries(groups).find(([, members]) => sameSet(members, energies));
  return group ? group[0] : [...energies].sort();
}

/** Clés d'un objet par langue dans l'ordre du fichier (celui des libellés du premier système) : diff Git minimal. */
function ordered<T>(byLanguage: Record<string, T>, languages: string[]): Record<string, T> {
  const rank = (language: string) => (languages.includes(language) ? languages.indexOf(language) : languages.length);
  return Object.fromEntries(Object.entries(byLanguage).sort(([a], [b]) => rank(a) - rank(b)));
}

function toFileEntry(entry: AdminCatalogEntry, groups: Record<string, string[]>, languages: string[]): CatalogFileEntry {
  const synonyms = ordered(
    Object.fromEntries(Object.entries(entry.synonyms).filter(([, terms]) => terms.length > 0)),
    languages,
  );
  const energies = energiesField(entry.energies, groups);
  return {
    key: entry.key,
    system: entry.system,
    labels: ordered(entry.labels, languages),
    ...(entry.type === "symptom" ? { items: entry.items } : {}),
    ...(entry.type === "symptom" && entry.urgent ? { urgent: true } : {}),
    synonyms,
    ...(energies !== undefined ? { energies } : {}),
  };
}

/**
 * Remplace (à sa place) ou ajoute (à la fin) chaque entrée active de l'administration ; retire les inactives.
 * Les entrées gérées par le fichier ne changent pas.
 */
export function mergeAdminEntries(file: CatalogFile, entries: AdminCatalogEntry[]): { file: CatalogFile; report: ExportReport } {
  const report: ExportReport = { added: [], updated: [], removed: [], droppedLinks: [] };
  const next: CatalogFile = { ...file, items: [...file.items], symptoms: [...file.symptoms] };

  for (const entry of entries) {
    const list = entry.type === "item" ? next.items : next.symptoms;
    const index = list.findIndex((existing) => existing.key === entry.key);
    if (!entry.active) {
      if (index >= 0) {
        list.splice(index, 1);
        report.removed.push(entry.key);
      }
      continue;
    }
    const fileEntry = toFileEntry(entry, file.energyGroups, Object.keys(file.systems[0]?.labels ?? {}));
    // Même ensemble d'énergies que le fichier, sous une autre notation (deux groupes identiques) : notation conservée.
    const previous = index >= 0 ? list[index]?.energies : undefined;
    if (previous !== undefined && sameSet(resolveEnergies(previous, file.energyGroups), entry.energies)) {
      fileEntry.energies = previous;
    }
    if (index >= 0) {
      if (JSON.stringify(list[index]) !== JSON.stringify(fileEntry)) report.updated.push(entry.key);
      list[index] = fileEntry;
    } else {
      list.push(fileEntry);
      report.added.push(entry.key);
    }
  }

  // Un symptôme ne peut citer que des pièces présentes dans le fichier.
  const itemKeys = new Set(next.items.map((item) => item.key));
  next.symptoms = next.symptoms.map((symptom) => {
    const kept = (symptom.items ?? []).filter((key) => itemKeys.has(key));
    if (kept.length === (symptom.items ?? []).length) return symptom;
    for (const key of (symptom.items ?? []).filter((k) => !itemKeys.has(k))) report.droppedLinks.push(`${symptom.key} → ${key}`);
    return { ...symptom, items: kept };
  });

  if (report.added.length + report.updated.length + report.removed.length + report.droppedLinks.length > 0) {
    next.version = file.version + 1;
  }
  return { file: next, report };
}
