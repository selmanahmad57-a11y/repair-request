import { z } from "zod";
import { isE164 } from "../mask";
import { NotifyError, type SmsMessage, type SmsSender } from "../types";
import { isRetryableStatus } from "./resend";

/**
 * SMS — Twilio Programmable Messaging. Vérifié le 14/12/2026 (cahier des charges, §6) :
 * - POST {TWILIO_API_URL}/2010-04-01/Accounts/{AccountSid}/Messages.json, authentification HTTP Basic avec une clé
 *   d'API (SK…) ; en région Irlande (IE1) : https://api.dublin.ie1.twilio.com et une clé créée dans cette région ;
 * - corps de formulaire : To (E.164), From (expéditeur alphanumérique), Body ; réponse { sid, status } ;
 * - erreur : { code, message, status } ;
 * - France : expéditeur alphanumérique obligatoire pour les SMS d'entreprise, sans caractère spécial.
 */
const responseSchema = z.object({ sid: z.string().min(1), status: z.string() });
const errorSchema = z.object({ code: z.union([z.number(), z.string()]) }).partial();

export function createTwilioSmsSender(options: {
  apiUrl: string;
  accountSid: string;
  apiKeySid: string;
  apiKeySecret: string;
  sender: string;
  timeoutMs: () => Promise<number>;
  fetch?: typeof fetch;
}): SmsSender {
  const doFetch = options.fetch ?? fetch;
  const auth = Buffer.from(`${options.apiKeySid}:${options.apiKeySecret}`).toString("base64");
  const url = `${options.apiUrl}/2010-04-01/Accounts/${encodeURIComponent(options.accountSid)}/Messages.json`;
  return {
    async sendSms(message: SmsMessage) {
      if (!isE164(message.to)) throw new NotifyError("twilio", null, "invalid_recipient", false);
      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ To: message.to, From: options.sender, Body: message.text }),
          signal: AbortSignal.timeout(await options.timeoutMs()),
          cache: "no-store",
        });
      } catch {
        throw new NotifyError("twilio", null, "network", true);
      }
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const code = errorSchema.safeParse(payload).data?.code;
        throw new NotifyError("twilio", response.status, code === undefined ? null : String(code), isRetryableStatus(response.status));
      }
      const parsed = responseSchema.safeParse(payload);
      if (!parsed.success) throw new NotifyError("twilio", response.status, "unexpected_response", false);
      if (parsed.data.status === "failed") throw new NotifyError("twilio", response.status, "failed", false);
      return { providerMessageId: parsed.data.sid };
    },
  };
}
