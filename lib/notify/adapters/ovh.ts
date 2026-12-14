import { createHash } from "node:crypto";
import { z } from "zod";
import { isE164 } from "../mask";
import { NotifyError, type SmsMessage, type SmsSender } from "../types";
import { isRetryableStatus } from "./http";

/**
 * SMS — OVHcloud SMS. Vérifié le 14/12/2026 sur la description officielle de l'API (eu.api.ovh.com/1.0/sms.json) et
 * le client officiel python-ovh :
 * - POST {OVH_API_URL}/sms/{serviceName}/jobs, corps JSON : message, receivers, sender, noStopClause, priority, charset ;
 *   réponse : ids, validReceivers, invalidReceivers, totalCreditsRemoved, creditsLeft ;
 * - noStopClause : pas de mention STOP, permis seulement pour un message non publicitaire (nos notifications) ;
 * - signature : en-tête X-Ovh-Signature = « $1$ » + SHA-1 hexadécimal de
 *   « secret+consumerKey+MÉTHODE+URL complète+corps+horodatage », avec X-Ovh-Application, X-Ovh-Consumer et
 *   X-Ovh-Timestamp (secondes, à l'heure du serveur OVH : GET /auth/time) ;
 * - expéditeur alphanumérique déclaré au préalable (POST /sms/{serviceName}/senders, validé par un modérateur).
 */
const responseSchema = z.object({
  ids: z.array(z.number()).default([]),
  invalidReceivers: z.array(z.string()).default([]),
});
const errorSchema = z.object({ errorCode: z.string(), message: z.string() }).partial();

// hardcode-ok: millisecondes par seconde
const MS_PER_SECOND = 1000;

export function ovhSignature(parts: { secret: string; consumerKey: string; method: string; url: string; body: string; timestamp: number }): string {
  const raw = [parts.secret, parts.consumerKey, parts.method.toUpperCase(), parts.url, parts.body, String(parts.timestamp)].join("+");
  // hardcode-ok: préfixe de version de la signature OVHcloud (« $1$ » = SHA-1), pas un montant
  return `$1$${createHash("sha1").update(raw, "utf8").digest("hex")}`;
}

export function createOvhSmsSender(options: {
  apiUrl: string;
  applicationKey: string;
  applicationSecret: string;
  consumerKey: string;
  serviceName: string;
  sender: string;
  timeoutMs: () => Promise<number>;
  now?: () => number;
  fetch?: typeof fetch;
}): SmsSender {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const url = `${options.apiUrl}/sms/${encodeURIComponent(options.serviceName)}/jobs`;
  return {
    async sendSms(message: SmsMessage) {
      if (!isE164(message.to)) throw new NotifyError("ovh", null, "invalid_recipient", false);
      const body = JSON.stringify({
        message: message.text,
        receivers: [message.to],
        sender: options.sender,
        noStopClause: true,
        priority: "high",
        charset: "UTF-8",
      });
      const timestamp = Math.floor(now() / MS_PER_SECOND);
      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Ovh-Application": options.applicationKey,
            "X-Ovh-Consumer": options.consumerKey,
            "X-Ovh-Timestamp": String(timestamp),
            "X-Ovh-Signature": ovhSignature({
              secret: options.applicationSecret,
              consumerKey: options.consumerKey,
              method: "POST",
              url,
              body,
              timestamp,
            }),
          },
          body,
          signal: AbortSignal.timeout(await options.timeoutMs()),
          cache: "no-store",
        });
      } catch {
        throw new NotifyError("ovh", null, "network", true);
      }
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const code = errorSchema.safeParse(payload).data?.errorCode ?? null;
        throw new NotifyError("ovh", response.status, code, isRetryableStatus(response.status));
      }
      const parsed = responseSchema.safeParse(payload);
      if (!parsed.success) throw new NotifyError("ovh", response.status, "unexpected_response", false);
      if (parsed.data.invalidReceivers.length > 0) throw new NotifyError("ovh", response.status, "invalid_recipient", false);
      const [id] = parsed.data.ids;
      if (id === undefined) throw new NotifyError("ovh", response.status, "unexpected_response", false);
      return { providerMessageId: String(id) };
    },
  };
}
