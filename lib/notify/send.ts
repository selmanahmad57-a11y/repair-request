import { getTranslations } from "next-intl/server";
import templatesFile from "@/templates/whatsapp/templates.json";
import type { Locale } from "@/i18n/locales.generated";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { getIntegrationEnv } from "@/lib/env";
import { notificationsLog } from "@/lib/db/schema";
import { disabledChannels } from "./channels";
import { deliver, type NotificationTarget } from "./deliver";
import { getNotifier } from "./index";

/**
 * F7 — notifications rédigées depuis les traductions (espace « Notifications » : objet, e-mail, SMS par type), dans la
 * langue du destinataire, puis envoyées avec bascule (lib/notify/deliver.ts). Les paramètres WhatsApp suivent l'ordre
 * du modèle versionné (templates/whatsapp/templates.json).
 */
export const MESSAGE_TYPES = [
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
export type MessageType = (typeof MESSAGE_TYPES)[number];

/** Valeurs des variables des messages (noms des paramètres des modèles WhatsApp : vehicle, repair, link…). */
export type MessageParams = Record<string, string>;

const templateParameters = new Map<string, string[]>(templatesFile.templates.map((template) => [template.type, template.parameters]));

export interface NotificationRecipient extends NotificationTarget {
  language: string;
  /** Pour l'historique (notifications_log) : demande et garage concernés. */
  requestId?: string | null;
  garageId?: number | null;
}

export async function sendNotification(type: MessageType, recipient: NotificationRecipient, params: MessageParams) {
  const config = getConfig();
  const [channels, whatsappTemplates, whatsappLanguages] = await Promise.all([
    config.getSetting("notify.channels"),
    config.getSetting("notify.whatsapp_templates"),
    config.getSetting("notify.whatsapp_languages"),
  ]);
  const t = await getTranslations({ locale: recipient.language as Locale, namespace: "Notifications" });
  const template = whatsappTemplates[type];
  const whatsappLanguage = whatsappLanguages[recipient.language];
  const parameters = templateParameters.get(type);
  return deliver(
    type,
    recipient,
    {
      email: { subject: t(`${type}.subject`, params), text: t(`${type}.email`, params), language: recipient.language },
      sms: { text: t(`${type}.sms`, params), language: recipient.language },
      whatsapp:
        template && whatsappLanguage && parameters
          ? { template, language: whatsappLanguage, parameters: parameters.map((name) => params[name] ?? "") }
          : null,
    },
    {
      notifier: getNotifier(),
      settings: { channels, whatsappTemplates, disabled: disabledChannels(getIntegrationEnv()) },
      log: async (attempt) => {
        await getDb()
          .insert(notificationsLog)
          .values({ type, ...attempt, requestId: recipient.requestId ?? null, garageId: recipient.garageId ?? null });
      },
    },
  );
}
