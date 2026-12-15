import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { serverTiming } from "@/lib/http/server-timing";
import { searchVehicles } from "@/lib/vehicles/search";

// hardcode-ok: garde-fou technique contre les requêtes démesurées (aucune signification métier)
const MAX_QUERY_CHARS = 200;
const querySchema = z.string().trim().max(MAX_QUERY_CHARS);

/** Suggestions de véhicules (F1) pour la recherche en direct : GET /api/vehicles/search?q=clio+4+diesel */
export async function GET(request: NextRequest) {
  const started = performance.now();
  const parsed = querySchema.safeParse(request.nextUrl.searchParams.get("q") ?? "");
  if (!parsed.success) return NextResponse.json({ suggestions: [] }, { status: 400 });
  const suggestions = await searchVehicles(parsed.data);
  return NextResponse.json({ suggestions }, { headers: { "Cache-Control": "no-store", "Server-Timing": serverTiming(started) } });
}
