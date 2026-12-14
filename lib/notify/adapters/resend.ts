import { z } from "zod";
import { NotifyError, type EmailMessage, type EmailSender } from "../types";

/**
 * E-mail — Resend (https://resend.com). Vérifié le 14/12/2026 (cahier des charges, §6) :
 * - POST {RESEND_API_URL}/emails, en-tête « Authorization: Bearer <clé> » ; un User-Agent est obligatoire (sinon 403) ;
 * - corps JSON : from, to, subject, text, headers ; réponse { id } ;
 * - en-tête Idempotency-Key facultatif (256 caractères au plus, valable 24 h) ;
 * - limite de débit par équipe (10 requêtes/s par défaut) : au-delà, 429 avec Retry-After ;
 * - erreurs 429 (débit ou quota) et 5xx : à retenter plus tard ; 4xx : erreur de configuration ou de message.
 * La région d'envoi (Irlande, eu-west-1) se choisit à l'ajout du domaine dans Resend, pas dans l'appel.
 */
const responseSchema = z.object({ id: z.string().min(1) });
const errorSchema = z.object({ name: z.string() }).partial();

// hardcode-ok: code HTTP « trop de requêtes »
const HTTP_TOO_MANY_REQUESTS = 429;
// hardcode-ok: code HTTP, début des erreurs serveur
const HTTP_SERVER_ERROR = 500;

export function isRetryableStatus(status: number): boolean {
  return status === HTTP_TOO_MANY_REQUESTS || status >= HTTP_SERVER_ERROR;
}

export function createResendEmailSender(options: {
  apiUrl: string;
  apiKey: string;
  from: string;
  userAgent: string;
  timeoutMs: () => Promise<number>;
  fetch?: typeof fetch;
}): EmailSender {
  const doFetch = options.fetch ?? fetch;
  return {
    async sendEmail(message: EmailMessage) {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": options.userAgent,
      };
      if (message.idempotencyKey) headers["Idempotency-Key"] = message.idempotencyKey;
      let response: Response;
      try {
        response = await doFetch(`${options.apiUrl}/emails`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            from: options.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            headers: { "Content-Language": message.language },
          }),
          signal: AbortSignal.timeout(await options.timeoutMs()),
          cache: "no-store",
        });
      } catch {
        throw new NotifyError("resend", null, "network", true);
      }
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const code = errorSchema.safeParse(payload).data?.name ?? null;
        throw new NotifyError("resend", response.status, code, isRetryableStatus(response.status));
      }
      const parsed = responseSchema.safeParse(payload);
      if (!parsed.success) throw new NotifyError("resend", response.status, "unexpected_response", false);
      return { providerMessageId: parsed.data.id };
    },
  };
}
