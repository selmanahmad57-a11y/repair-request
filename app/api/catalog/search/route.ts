import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { serverTiming } from "@/lib/http/server-timing";
import { routing } from "@/i18n/routing";
import { searchCatalog } from "@/lib/catalog/search";
import { ENERGIES } from "@/lib/vehicles/selection";

// hardcode-ok: garde-fou technique contre les requêtes démesurées (la longueur utile est search.max_query_length)
const MAX_RAW_CHARS = 1000;
const paramsSchema = z.object({
  q: z.string().max(MAX_RAW_CHARS),
  locale: z.enum(routing.locales),
  energy: z.enum(ENERGIES),
});

/**
 * Suggestions du catalogue (F2) pendant la frappe : GET /api/catalog/search?q=…&locale=fr&energy=diesel
 * Aucune donnée personnelle en paramètre. Les recherches sans résultat ne sont pas enregistrées ici (frappe en cours),
 * seulement à la validation du formulaire (page du catalogue).
 */
export async function GET(request: NextRequest) {
  const started = performance.now();
  const parsed = paramsSchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ tooShort: true, results: [], themes: [] }, { status: 400 });
  const { tooShort, results, themes } = await searchCatalog(parsed.data.q, parsed.data.locale, parsed.data.energy);
  return NextResponse.json({ tooShort, results, themes }, { headers: { "Cache-Control": "no-store", "Server-Timing": serverTiming(started) } });
}
