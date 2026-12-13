export type Messages = { [key: string]: string | Messages };

export interface I18nIssue {
  locale: string;
  key: string;
  problem: "missing" | "extra" | "empty" | "not-a-string" | "placeholders";
  detail?: string;
}

/** Aplatit { a: { b: "x" } } en { "a.b": "x" }. Les valeurs non textuelles sont conservées telles quelles. */
export function flattenMessages(messages: unknown, prefix = ""): Map<string, unknown> {
  const out = new Map<string, unknown>();
  if (messages === null || typeof messages !== "object" || Array.isArray(messages)) {
    out.set(prefix, messages);
    return out;
  }
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [k, v] of flattenMessages(value, path)) out.set(k, v);
    } else {
      out.set(path, value);
    }
  }
  return out;
}

/** Noms des arguments ICU de premier niveau : "Bonjour {name}, {count, plural, ...}" → name, count. */
export function placeholderNames(message: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (let i = 0; i < message.length; i++) {
    const char = message[i];
    if (char === "{") {
      if (depth === 0) {
        const match = /^\{\s*([A-Za-z_][\w]*)/.exec(message.slice(i));
        if (match?.[1]) names.add(match[1]);
      }
      depth++;
    } else if (char === "}") {
      depth = Math.max(0, depth - 1);
    }
  }
  return [...names].sort();
}

/**
 * Compare les fichiers de traduction entre eux : chaque clé doit exister dans toutes les langues,
 * être une chaîne non vide et utiliser les mêmes arguments ICU.
 */
export function compareMessages(byLocale: Record<string, unknown>): I18nIssue[] {
  const issues: I18nIssue[] = [];
  const flat = Object.fromEntries(Object.entries(byLocale).map(([locale, m]) => [locale, flattenMessages(m)]));
  const allKeys = new Set(Object.values(flat).flatMap((map) => [...map.keys()]));

  for (const key of [...allKeys].sort()) {
    const present = Object.entries(flat).filter(([, map]) => map.has(key));
    for (const [locale, map] of Object.entries(flat)) {
      if (!map.has(key)) {
        issues.push({ locale, key, problem: "missing", detail: `présente en ${present.map(([l]) => l).join(", ")}` });
        continue;
      }
      const value = map.get(key);
      if (typeof value !== "string") issues.push({ locale, key, problem: "not-a-string" });
      else if (value.trim() === "") issues.push({ locale, key, problem: "empty" });
    }

    const signatures = present
      .map(([locale, map]) => {
        const value = map.get(key);
        return [locale, typeof value === "string" ? placeholderNames(value).join(",") : ""] as const;
      });
    const reference = signatures[0];
    for (const [locale, signature] of signatures.slice(1)) {
      if (reference && signature !== reference[1]) {
        issues.push({
          locale,
          key,
          problem: "placeholders",
          detail: `{${signature}} au lieu de {${reference[1]}} (${reference[0]})`,
        });
      }
    }
  }
  return issues;
}
