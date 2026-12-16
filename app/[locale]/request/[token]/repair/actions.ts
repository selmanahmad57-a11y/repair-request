"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { recordSearchMiss, searchCatalog } from "@/lib/catalog/search";
import { getServerEnv } from "@/lib/env";
import { clientIp } from "@/lib/http/client-ip";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { isAcceptableToken } from "@/lib/requests/token";

/**
 * F2 — recherche validée (touche Entrée) à l'étape « panne », avec JavaScript : la recherche est refaite ici et, si
 * elle ne trouve ni symptôme, ni pièce, ni thème, elle est enregistrée (search_misses) comme la recherche sans
 * JavaScript. Rien n'est renvoyé au navigateur.
 */
export async function recordRepairSearchMissAction(token: unknown, query: unknown): Promise<void> {
  if (typeof token !== "string" || typeof query !== "string" || !isAcceptableToken(token)) return;
  const request = await getRequestSummaryByToken(token);
  if (!request) return;
  const locale = await getLocale();
  const outcome = await searchCatalog(query, locale, request.energy);
  if (outcome.tooShort || outcome.results.length > 0 || outcome.themes.length > 0) return;
  await recordSearchMiss(
    query,
    { language: locale, makeId: request.makeId, modelId: request.modelId, generationId: request.generationId, energy: request.energy },
    clientIp(await headers(), getServerEnv().CLIENT_IP_HEADER),
  );
}
