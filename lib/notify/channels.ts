/**
 * Canaux de notification (F7). Le paramètre `notify.channels` donne, pour chaque type de notification, les canaux
 * par ordre de préférence ; on retient le premier que le destinataire peut recevoir, et les suivants servent de
 * secours si l'envoi échoue.
 */
export const CHANNELS = ["email", "sms", "whatsapp"] as const;
export type Channel = (typeof CHANNELS)[number];

/** Événements de F7, par destinataire. */
export const NOTIFICATION_TYPES = [
  "garage.login_link",
  "garage.proof_requested",
  "garage.validated",
  "garage.rejected",
  "garage.new_request",
  "garage.appointment_confirmed",
  "garage.appointment_reminder",
  "garage.appointment_cancelled",
  "customer.request_sent",
  "customer.new_quote",
  "customer.appointment_confirmed",
  "customer.appointment_reminder",
  "customer.appointment_cancelled",
  "customer.request_expired",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Ce que le destinataire peut recevoir. WhatsApp exige un numéro et son accord explicite (règles de Meta). */
export interface Reach {
  email: boolean;
  phone: boolean;
  whatsappOptIn: boolean;
}

export interface ChannelSettings {
  channels: Record<NotificationType, readonly Channel[]>;
  /** Modèle WhatsApp approuvé par Meta pour ce type ; sans modèle, WhatsApp est sauté. */
  whatsappTemplates: Partial<Record<NotificationType, string>>;
}

/** Canaux utilisables pour ce type et ce destinataire, dans l'ordre de préférence (vide : personne à joindre). */
export function usableChannels(type: NotificationType, reach: Reach, settings: ChannelSettings): Channel[] {
  return settings.channels[type].filter((channel) => {
    switch (channel) {
      case "email":
        return reach.email;
      case "sms":
        return reach.phone;
      case "whatsapp":
        return reach.phone && reach.whatsappOptIn && settings.whatsappTemplates[type] !== undefined;
    }
  });
}
