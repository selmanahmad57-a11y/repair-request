import { CSP_HEADER, FILE_CONTENT_SECURITY_POLICY } from "@/lib/security/headers";
import { getRequestMedia } from "@/lib/description/repository";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { isAcceptableToken } from "@/lib/requests/token";
import { getStorage } from "@/lib/storage/provider";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// hardcode-ok: code HTTP « introuvable »
const NOT_FOUND = 404;

/**
 * F3 — photo ou message vocal d'une demande, lu dans le stockage objet. Accessible seulement avec le jeton de la
 * demande (même règle que ses pages) ; jamais mis en cache partagé, jamais interprété autrement que son type réel.
 */
export async function GET(_: Request, { params }: RouteContext<"/[locale]/request/[token]/media/[id]">) {
  const { token, id } = await params;
  if (!isAcceptableToken(token) || !UUID.test(id)) return new Response(null, { status: NOT_FOUND });
  const request = await getRequestSummaryByToken(token);
  const media = request ? await getRequestMedia(request.id, id) : null;
  const object = media ? await (await getStorage()).get(media.storageKey) : null;
  if (!media || !object) return new Response(null, { status: NOT_FOUND });
  return new Response(object.body as BodyInit, {
    headers: {
      "Content-Type": media.contentType,
      "Content-Length": String(object.body.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Referrer-Policy": "no-referrer",
      [CSP_HEADER]: FILE_CONTENT_SECURITY_POLICY,
    },
  });
}
