import { countSmsSegments } from "./sms-segments";
import { NotifyError, type SmsMessage, type SmsSender } from "./types";

/**
 * Plafond de coût d'un SMS : au-delà de notify.sms_max_segments segments (un SMS en arabe passe vite à 2 ou 3),
 * l'envoi est refusé avant tout appel, et le canal suivant de notify.channels prend le relais.
 */
export function withSmsSegmentLimit(sender: SmsSender, maxSegments: () => Promise<number>): SmsSender {
  return {
    async sendSms(message: SmsMessage) {
      if (countSmsSegments(message.text).segments > (await maxSegments())) {
        throw new NotifyError("sms", null, "too_many_segments", false);
      }
      return sender.sendSms(message);
    },
  };
}
