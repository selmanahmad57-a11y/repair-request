import { usableChannels, type Channel, type ChannelSettings, type NotificationType } from "./channels";
import { NotifyError, type Notifier } from "./types";

/**
 * F7 — envoi d'une notification avec bascule : le premier canal joignable (paramètre notify.channels), puis les
 * suivants si l'envoi échoue. Chaque tentative est journalisée sans donnée personnelle (ni adresse, ni texte).
 */

export interface NotificationTarget {
  email: string | null;
  /** E.164. */
  phone: string | null;
  whatsappOptIn: boolean;
}

/** Messages déjà rédigés dans la langue du destinataire. WhatsApp : null s'il n'y a pas de modèle utilisable. */
export interface RenderedNotification {
  email: { subject: string; text: string; language: string };
  sms: { text: string; language: string };
  whatsapp: { template: string; language: string; parameters: string[] } | null;
}

export interface DeliveryAttempt {
  channel: Channel | null;
  status: "sent" | "failed" | "skipped";
  providerMessageId: string | null;
  errorCode: string | null;
}

/** Code d'erreur journalisable (jamais le message d'un fournisseur, qui pourrait citer le destinataire). */
function errorCode(error: unknown): string {
  if (error instanceof NotifyError) return `${error.provider}:${error.code ?? error.status ?? "error"}`;
  return "error";
}

export async function deliver(
  type: NotificationType,
  target: NotificationTarget,
  rendered: RenderedNotification,
  deps: { notifier: Notifier; settings: ChannelSettings; log: (attempt: DeliveryAttempt) => Promise<void> },
): Promise<Channel | null> {
  const reach = { email: target.email !== null, phone: target.phone !== null, whatsappOptIn: target.whatsappOptIn };
  const channels = usableChannels(type, reach, deps.settings).filter((channel) => channel !== "whatsapp" || rendered.whatsapp);
  if (channels.length === 0) {
    await deps.log({ channel: null, status: "skipped", providerMessageId: null, errorCode: "unreachable" });
    return null;
  }
  for (const channel of channels) {
    try {
      const result =
        channel === "email"
          ? await deps.notifier.sendEmail({ to: target.email!, ...rendered.email })
          : channel === "sms"
            ? await deps.notifier.sendSms({ to: target.phone!, ...rendered.sms })
            : await deps.notifier.sendWhatsApp({ to: target.phone!, ...rendered.whatsapp! });
      await deps.log({ channel, status: "sent", providerMessageId: result.providerMessageId, errorCode: null });
      return channel;
    } catch (error) {
      await deps.log({ channel, status: "failed", providerMessageId: null, errorCode: errorCode(error) });
    }
  }
  return null;
}
