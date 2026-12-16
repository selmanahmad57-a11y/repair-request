import { getTranslations, setRequestLocale } from "next-intl/server";
import { EntryForm } from "@/components/admin/EntryForm";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireAdmin } from "@/lib/admin/session";
import { ENTRY_TYPES } from "@/lib/catalog/admin-input";
import { listOpenMisses } from "@/lib/catalog/admin-repository";
import { entryFormProps } from "../form-props";

/**
 * F9 — nouvelle entrée. Depuis une recherche sans résultat (?miss=<texte normalisé>), le libellé est prérempli
 * dans la langue de la recherche et la recherche est marquée traitée à l'enregistrement.
 */
export default async function NewEntryPage({ params, searchParams }: PageProps<"/[locale]/admin/entries/new">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  await requireAdmin(locale);
  const t = await getTranslations("Admin.entry");
  const query = await searchParams;
  const type = ENTRY_TYPES.find((candidate) => candidate === query.type) ?? "item";
  const [miss] = typeof query.miss === "string" ? await listOpenMisses(1, query.miss) : [];

  const props = await entryFormProps(
    locale,
    type,
    {
      key: "",
      systemId: null,
      active: true,
      labels: miss ? { [miss.language]: miss.example } : {},
      synonyms: {},
      energies: [],
      items: [],
      urgent: false,
    },
    { miss: miss?.normalizedQuery },
  );
  return (
    <>
      <p>
        <Link href="/admin">{t("back")}</Link>
      </p>
      <h1>{t("titleNew", { type })}</h1>
      {miss && <p className="lead">{t("fromMiss", { query: miss.example })}</p>}
      <EntryForm {...props} />
    </>
  );
}
