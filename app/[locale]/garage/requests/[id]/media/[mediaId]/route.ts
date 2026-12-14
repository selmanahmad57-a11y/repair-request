import { CSP_HEADER, FILE_CONTENT_SECURITY_POLICY } from "@/lib/security/headers";
import { getRequestMedia } from "@/lib/description/repository";
import { currentGarageId } from "@/lib/garages/auth";
import { isRecipient } from "@/lib/garages/received-requests";
import { getStorage } from "@/lib/storage/provider";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// hardcode-ok: code HTTP « introuvable »
const NOT_FOUND = 404;

/**
 * F5 — photo ou message vocal d'une demande, pour un garage destinataire connecté seulement (sinon 404, sans dire si
 * la demande existe). Jamais mis en cache partagé.
 */
export async function GET(_: Request, { params }: RouteContext<"/[locale]/garage/requests/[id]/media/[mediaId]">) {
  const { id, mediaId } = await params;
  if (!UUID.test(id) || !UUID.test(mediaId)) return new Response(null, { status: NOT_FOUND });
  const garageId = await currentGarageId();
  const media = garageId !== null && (await isRecipient(garageId, id)) ? await getRequestMedia(id, mediaId) : null;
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
