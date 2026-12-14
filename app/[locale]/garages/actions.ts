"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { forgetPreferredGarage, rememberPreferredGarage } from "@/lib/garages/preferred";
import { getPublicGarage } from "@/lib/garages/profile-repository";

/** « Demander un devis » depuis la page publique : le garage est retenu, puis le parcours commence (F1). */
export async function requestQuoteFromGarageAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  const slug = form.get("slug");
  if (typeof slug === "string" && (await getPublicGarage(slug))) await rememberPreferredGarage(slug);
  redirect({ href: "/vehicle", locale });
}

/** Retire le garage choisi (bandeau du parcours). */
export async function forgetPreferredGarageAction(): Promise<void> {
  const locale = await getLocale();
  await forgetPreferredGarage();
  redirect({ href: "/vehicle", locale });
}
