"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { decideGarage, requestProof } from "@/lib/admin/garage-review";
import { parseRejection } from "@/lib/admin/rejection";
import { requireAdmin } from "@/lib/admin/session";

const idFrom = (form: FormData) => {
  const raw = String(form.get("garageId") ?? "");
  return /^\d+$/.test(raw) ? Number(raw) : null;
};

/**
 * F9 — décision sur un garage à vérifier : « validate », « reject » (motif obligatoire) ou « proof » (demande de
 * justificatif). Chaque action vérifie la session administrateur ; le résultat revient par l'adresse.
 */
export async function reviewGarageAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  const admin = await requireAdmin(locale);
  const id = idFrom(form);
  if (id === null) return redirect({ href: "/admin/garages", locale });
  const back = (query: Record<string, string>) => redirect({ href: { pathname: `/admin/garages/${id}`, query }, locale });
  const decision = String(form.get("decision") ?? "");
  if (decision === "proof") return back({ done: (await requestProof(id)) ? "proof" : "closed" });
  if (decision === "validate") {
    if (!(await decideGarage(id, admin.id, { validate: true }))) return back({ done: "closed" });
    return redirect({ href: { pathname: "/admin/garages", query: { done: "validated" } }, locale });
  }
  if (decision === "reject") {
    const reason = parseRejection(form.get("reason"));
    if (!reason) return back({ error: "reasonRequired" });
    if (!(await decideGarage(id, admin.id, { validate: false, reason }))) return back({ done: "closed" });
    return redirect({ href: { pathname: "/admin/garages", query: { done: "rejected" } }, locale });
  }
  return back({});
}
