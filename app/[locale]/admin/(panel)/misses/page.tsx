import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ignoreMissAction } from "@/app/[locale]/admin/actions";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireAdmin } from "@/lib/admin/session";
import { listOpenMisses } from "@/lib/catalog/admin-repository";
import { getConfig } from "@/lib/config";

/** F9 — recherches sans résultat à traiter : ajouter au catalogue (synonyme ou nouvelle entrée) ou ignorer. */
export default async function AdminMissesPage({ params, searchParams }: PageProps<"/[locale]/admin/misses">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  await requireAdmin(locale);
  const t = await getTranslations("Admin.misses");
  const format = await getFormatter();
  const misses = await listOpenMisses(await getConfig().getSetting("admin.misses_max_rows"));
  const done = (await searchParams).done === "1";
  const names = new Intl.DisplayNames([locale], { type: "language" });

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>
      <p role="status" className="admin-status">
        {done ? t("done") : null}
      </p>
      {misses.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <div className="admin-table__wrapper">
          <table className="admin-table">
            <caption className="visually-hidden">{t("caption")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("query")}</th>
                <th scope="col">{t("count")}</th>
                <th scope="col">{t("languages")}</th>
                <th scope="col">{t("lastSeen")}</th>
                <th scope="col">{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {misses.map((miss) => (
                <tr key={miss.normalizedQuery} data-miss={miss.normalizedQuery}>
                  <th scope="row" lang={miss.language}>
                    {miss.example}
                  </th>
                  <td>{format.number(miss.count)}</td>
                  <td>{format.list(miss.languages.map((code) => names.of(code) ?? code))}</td>
                  <td>{format.dateTime(miss.lastSeen, { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td>
                    <div className="admin-row-actions">
                      <Link
                        href={{ pathname: "/admin/misses/add", query: { miss: miss.normalizedQuery } }}
                        className="button"
                        aria-label={t("addLabel", { query: miss.example })}
                      >
                        {t("add")}
                      </Link>
                      <form action={ignoreMissAction}>
                        <input type="hidden" name="miss" value={miss.normalizedQuery} />
                        <button
                          type="submit"
                          className="button button--secondary"
                          aria-label={t("ignoreLabel", { query: miss.example })}
                        >
                          {t("ignore")}
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
