import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { EntryForm } from "@/components/admin/EntryForm";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireAdmin } from "@/lib/admin/session";
import { ENTRY_TYPES } from "@/lib/catalog/admin-input";
import { getEntry } from "@/lib/catalog/admin-repository";
import { entryFormProps } from "../../form-props";

/** F9 — modification d'une entrée : libellés, synonymes, énergies, pièces probables, activation. */
export default async function EditEntryPage({ params, searchParams }: PageProps<"/[locale]/admin/entries/[type]/[id]">) {
  const { locale, type: rawType, id: rawId } = await params;
  setRequestLocale(locale as Locale);
  await requireAdmin(locale);
  const type = ENTRY_TYPES.find((candidate) => candidate === rawType);
  if (!type || !/^[1-9]\d*$/.test(rawId)) notFound();
  const entry = await getEntry(type, Number(rawId));
  if (!entry) notFound();

  const t = await getTranslations("Admin");
  const format = await getFormatter();
  const saved = (await searchParams).saved === "1";
  const props = await entryFormProps(locale, type, entry, { id: entry.id });
  const label = entry.labels[locale] ?? entry.key;
  return (
    <>
      <p>
        <Link href="/admin">{t("entry.back")}</Link>
      </p>
      <h1>{t("entry.titleEdit", { label })}</h1>
      <p className="lead">{t("entry.entryType", { type: t(`types.${type}`) })}</p>
      {entry.adminEditedAt && (
        <p>{t("entry.adminEdited", { date: format.dateTime(entry.adminEditedAt, { dateStyle: "long", timeStyle: "short" }) })}</p>
      )}
      <p role="status" className="admin-status">
        {saved ? t("entry.saved") : null}
      </p>
      <EntryForm {...props} />
    </>
  );
}
