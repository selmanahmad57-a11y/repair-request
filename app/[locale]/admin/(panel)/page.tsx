import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireAdmin } from "@/lib/admin/session";
import { listEntries, listSystems } from "@/lib/catalog/admin-repository";

/** F9 — liste des entrées du catalogue (pièces, prestations, symptômes), filtrable par système. */
export default async function AdminCatalogPage({ params, searchParams }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  await requireAdmin(locale);
  const t = await getTranslations("Admin");
  const rawSystem = (await searchParams).system;
  const [systems, entries] = await Promise.all([listSystems(locale), listEntries(locale)]);
  const system = systems.find((s) => s.key === rawSystem);
  const shown = system ? entries.filter((entry) => entry.systemId === system.id) : entries;
  const systemLabel = new Map(systems.map((s) => [s.id, s.label]));

  return (
    <>
      <h1>{t("catalog.title")}</h1>
      <p className="lead">{t("catalog.intro")}</p>
      <p className="admin-actions">
        <Link href={{ pathname: "/admin/entries/new", query: { type: "item" } }} className="button">
          {t("catalog.newItem")}
        </Link>
        <Link href={{ pathname: "/admin/entries/new", query: { type: "symptom" } }} className="button">
          {t("catalog.newSymptom")}
        </Link>
      </p>
      <form method="get" className="admin-filter">
        <div className="field">
          <label htmlFor="system">{t("catalog.filterSystem")}</label>
          <select id="system" name="system" defaultValue={system?.key ?? ""}>
            <option value="">{t("catalog.allSystems")}</option>
            {systems.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="button button--secondary">
          {t("catalog.filter")}
        </button>
      </form>
      <p role="status">{t("catalog.count", { count: shown.length })}</p>
      <div className="admin-table__wrapper">
        <table className="admin-table">
          <caption className="visually-hidden">{t("catalog.caption")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("catalog.label")}</th>
              <th scope="col">{t("catalog.type")}</th>
              <th scope="col">{t("catalog.system")}</th>
              <th scope="col">{t("catalog.key")}</th>
              <th scope="col">{t("catalog.status")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((entry) => {
              const label = entry.label ?? t("catalog.missingLabel");
              return (
                <tr key={`${entry.type}-${entry.id}`} data-key={entry.key}>
                  <th scope="row">
                    <Link href={`/admin/entries/${entry.type}/${entry.id}`} aria-label={t("catalog.editLabel", { label })}>
                      {label}
                    </Link>
                  </th>
                  <td>{t(`types.${entry.type}`)}</td>
                  <td>{systemLabel.get(entry.systemId)}</td>
                  <td>
                    <code dir="ltr">{entry.key}</code>
                  </td>
                  <td>
                    {entry.active ? t("catalog.active") : t("catalog.inactive")}
                    {entry.adminEdited && <span className="admin-badge">{t("catalog.adminEdited")}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
