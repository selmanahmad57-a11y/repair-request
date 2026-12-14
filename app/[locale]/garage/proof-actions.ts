"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getConfig } from "@/lib/config";
import { requireGarage } from "@/lib/garages/auth";
import { proofExpected, saveProof } from "@/lib/garages/proof";

/** F9 — le garage à vérifier envoie son justificatif (Kbis ou avis de situation INSEE), quand il lui est demandé. */
export async function uploadProofAction(form: FormData): Promise<void> {
  const locale = await getLocale();
  const garageId = await requireGarage(locale);
  const back = (proof: string) => redirect({ href: { pathname: "/garage", query: { proof } }, locale });
  if (!(await proofExpected(garageId))) return back("closed");
  const file = form.get("proof");
  const bytes = file instanceof Blob ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array();
  const config = getConfig();
  const [maxBytes, maxDimension, quality] = await Promise.all([
    config.getSetting("garage.proof_max_bytes"),
    config.getSetting("media.photo_max_dimension"),
    config.getSetting("media.photo_jpeg_quality"),
  ]);
  const error = await saveProof(garageId, bytes, { maxBytes, photo: { maxDimension, quality } });
  return back(error ?? "sent");
}
