"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getConfig } from "@/lib/config";
import { confirmDescriptionAnalysis, countDescriptionAnalyses } from "@/lib/description/repository";
import { describeIssue } from "@/lib/description/service";
import { getServerEnv } from "@/lib/env";
import { clientIp } from "@/lib/http/client-ip";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { isAcceptableToken } from "@/lib/requests/token";

export interface DescribeState {
  error?: "tooShort" | "tooLong" | "rateLimited" | "limitReached" | "notFound";
  retryMinutes?: number;
  /** Texte saisi, réaffiché après une erreur (jamais journalisé). */
  description?: string;
}

async function requestFrom(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (!isAcceptableToken(token)) return null;
  const request = await getRequestSummaryByToken(token);
  return request ? { token, request } : null;
}

/** F3 — description libre par texte : contrôles, plafonds, analyse IA (ou mode dégradé), puis retour à la page. */
export async function describeIssueAction(_: DescribeState, formData: FormData): Promise<DescribeState> {
  const description = String(formData.get("description") ?? "");
  const found = await requestFrom(formData);
  if (!found) return { error: "notFound" };
  const config = getConfig();
  const [minLength, maxLength, maxAnalyses, limit, windowMinutes] = await Promise.all([
    config.getSetting("ai.description_min_length"),
    config.getSetting("ai.description_max_length"),
    config.getSetting("ai.max_analyses_per_request"),
    config.getSetting("ai.analysis_limit_per_ip"),
    config.getSetting("ai.analysis_limit_window_minutes"),
  ]);
  const length = description.trim().length;
  if (length < minLength) return { error: "tooShort", description };
  if (length > maxLength) return { error: "tooLong", description };
  if ((await countDescriptionAnalyses(found.request.id)) >= maxAnalyses) return { error: "limitReached", description };
  const allowed = await consumeRateLimit(
    { action: "ai.analysis", limit, windowMinutes },
    clientIp(await headers(), getServerEnv().CLIENT_IP_HEADER),
  );
  if (!allowed) return { error: "rateLimited", retryMinutes: windowMinutes, description };

  const locale = await getLocale();
  const { request } = found;
  const vehicle = [request.makeName, request.modelName, request.generationName, request.energy]
    .filter((part): part is string => Boolean(part))
    .join(" ");
  await describeIssue({ id: request.id, countryCode: request.countryCode, energy: request.energy, vehicle }, description, locale);
  return redirect({ href: `/request/${found.token}/describe`, locale });
}

/** F3 — l'automobiliste valide ou corrige les propositions (cases décochées = écartées). */
export async function confirmProposalsAction(formData: FormData): Promise<void> {
  const locale = await getLocale();
  const found = await requestFrom(formData);
  if (!found) return redirect({ href: "/", locale });
  const analysisId = Number(formData.get("analysisId"));
  const keys = formData.getAll("proposal").map(String);
  const saved = Number.isSafeInteger(analysisId) && (await confirmDescriptionAnalysis(found.request.id, analysisId, keys));
  return redirect({ href: { pathname: `/request/${found.token}/describe`, query: saved ? { confirmed: "1" } : {} }, locale });
}
