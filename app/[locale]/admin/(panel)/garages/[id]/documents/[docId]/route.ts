import { currentAdmin } from "@/lib/admin/session";
import { getProof } from "@/lib/garages/proof";
import { getStorage } from "@/lib/storage/provider";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// hardcode-ok: code HTTP « introuvable »
const NOT_FOUND = 404;

/** F9 — justificatif d'un garage, pour un administrateur connecté seulement (sinon 404). Jamais mis en cache partagé. */
export async function GET(_: Request, { params }: RouteContext<"/[locale]/admin/garages/[id]/documents/[docId]">) {
  const { id, docId } = await params;
  if (!/^\d+$/.test(id) || !UUID.test(docId) || !(await currentAdmin())) return new Response(null, { status: NOT_FOUND });
  const proof = await getProof(Number(id), docId);
  const object = proof ? await (await getStorage()).get(proof.storageKey) : null;
  if (!proof || !object) return new Response(null, { status: NOT_FOUND });
  return new Response(object.body as BodyInit, {
    headers: {
      "Content-Type": proof.contentType,
      "Content-Length": String(object.body.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Referrer-Policy": "no-referrer",
      // Un PDF reçu ne peut ni exécuter de script ni charger de ressource dans la page de l'administration.
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    },
  });
}
