import QRCode from "qrcode";
import { getIntegrationEnv } from "@/lib/env";

/**
 * Lien à partager vers la page publique, sans langue : chaque visiteur est redirigé vers sa langue (en-tête
 * Accept-Language, puis cookie de langue), si bien qu'un même QR code sert à tous les clients du garage.
 */
export function publicGarageUrl(slug: string): string {
  return `${getIntegrationEnv().APP_BASE_URL}/garages/${encodeURIComponent(slug)}`;
}

/** QR code du lien, en SVG (vectoriel : imprimable à toute taille), sous forme d'URL data:. */
export async function qrCodeDataUrl(url: string): Promise<string> {
  const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
