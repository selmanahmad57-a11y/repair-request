import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { AddSynonymForm } from "@/components/admin/AddSynonymForm";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireAdmin } from "@/lib/admin/session";
import { listEntries, listOpenMisses, listSystems } from "@/lib/catalog/admin-repository";
import { getConfig } from "@/lib/config";

/**
 * F9 — « Ajouter au catalogue » depuis une recherche sans résultat : comme synonyme d'une entrée existante
 * (cas le plus fréquent : autre nom, faute de frappe), ou comme nouvelle entrée préremplie.
 */
export default async function AddMissPage({ params, searchParams }: PageProps<"/[locale]/admin/misses/add">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  await requireAdmin(locale);
  const t = await getTranslations("Admin");
  const format = await getFormatter();
  const rawMiss = (await searchParams).miss;
  const [miss] = typeof rawMiss === "string" ? await listOpenMisses(1, rawMiss) : [];
  const back = (
    <p>
      <Link href="/admin/misses">{t("addMiss.back")}</Link>
    </p>
  );
  if (!miss) {
    return (
      <>
        {back}
        <p role="alert">{t("addMiss.resolved")}</p>
      </>
    );
  }

  const [systems, entries, languages] = await Promise.all([
    listSystems(locale),
    listEntries(locale),
    getConfig().getActiveLanguages(),
  ]);
  const names = new Intl.DisplayNames([locale], { type: "language" });
  const groups = systems
    .map((system) => ({
      label: system.label,
      entries: entries
        .filter((entry) => entry.systemId === system.id && entry.active)
        .map((entry) => ({
          value: `${entry.type}:${entry.id}`,
          label: t("addMiss.entryOption", { label: entry.label ?? entry.key, type: t(`types.${entry.type}`) }),
        })),
    }))
    .filter((group) => group.entries.length > 0);

  return (
    <>
      {back}
      <h1>{t("addMiss.title", { query: miss.example })}</h1>
      <p className="lead">
        {t("addMiss.intro", { count: miss.count, date: format.dateTime(miss.lastSeen, { dateStyle: "long" }) })}
      </p>
      <AddSynonymForm
        miss={miss.normalizedQuery}
        groups={groups}
        languages={languages.map((language) => ({ code: language.code, name: names.of(language.code) ?? language.code }))}
        defaultLanguage={miss.language}
      />
      <section className="admin-section" aria-labelledby="new-entry-title">
        <h2 id="new-entry-title">{t("addMiss.newLegend")}</h2>
        <p className="field__hint">{t("addMiss.newHint")}</p>
        <p className="admin-actions">
          <Link href={{ pathname: "/admin/entries/new", query: { type: "symptom", miss: miss.normalizedQuery } }} className="button">
            {t("catalog.newSymptom")}
          </Link>
          <Link href={{ pathname: "/admin/entries/new", query: { type: "item", miss: miss.normalizedQuery } }} className="button">
            {t("catalog.newItem")}
          </Link>
        </p>
      </section>
    </>
  );
}
