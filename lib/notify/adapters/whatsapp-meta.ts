import { z } from "zod";
import { isE164 } from "../mask";
import { NotifyError, type WhatsAppMessage, type WhatsAppSender } from "../types";
import { isRetryableStatus } from "./http";

/**
 * WhatsApp — API WhatsApp Cloud de Meta, directement (sans intermédiaire). Vérifié le 14/12/2026 :
 * - POST {WHATSAPP_API_URL}/{phone-number-id}/messages, « Authorization: Bearer <jeton d'utilisateur système> » ;
 * - modèle : { messaging_product: "whatsapp", recipient_type: "individual", to, type: "template",
 *   template: { name, language: { code }, components: [{ type: "body", parameters: [{ type: "text", text }] }] } } ;
 * - réponse : { messages: [{ id, message_status }] } ; erreur : { error: { code, message } } ;
 * - facturation par message remis ; modèles « utility » validés automatiquement par Meta (jusqu'à 24 h).
 */
const responseSchema = z.object({ messages: z.array(z.object({ id: z.string().min(1) })).min(1) });
const errorSchema = z.object({ error: z.object({ code: z.union([z.number(), z.string()]) }).partial() }).partial();

export function createMetaWhatsAppSender(options: {
  apiUrl: string;
  phoneNumberId: string;
  accessToken: string;
  timeoutMs: () => Promise<number>;
  fetch?: typeof fetch;
}): WhatsAppSender {
  const doFetch = options.fetch ?? fetch;
  const url = `${options.apiUrl}/${encodeURIComponent(options.phoneNumberId)}/messages`;
  return {
    async sendWhatsApp(message: WhatsAppMessage) {
      if (!isE164(message.to)) throw new NotifyError("whatsapp", null, "invalid_recipient", false);
      const components = message.parameters.length
        ? [{ type: "body", parameters: message.parameters.map((text) => ({ type: "text", text })) }]
        : [];
      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${options.accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: message.to,
            type: "template",
            template: { name: message.template, language: { code: message.language }, components },
          }),
          signal: AbortSignal.timeout(await options.timeoutMs()),
          cache: "no-store",
        });
      } catch {
        throw new NotifyError("whatsapp", null, "network", true);
      }
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const code = errorSchema.safeParse(payload).data?.error?.code;
        throw new NotifyError("whatsapp", response.status, code === undefined ? null : String(code), isRetryableStatus(response.status));
      }
      const parsed = responseSchema.safeParse(payload);
      if (!parsed.success) throw new NotifyError("whatsapp", response.status, "unexpected_response", false);
      return { providerMessageId: parsed.data.messages[0]!.id };
    },
  };
}
