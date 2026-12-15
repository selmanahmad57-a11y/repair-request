import { getConfig } from "@/lib/config";
import { getIntegrationEnv } from "@/lib/env";
import type { IntegrationEnv } from "@/lib/env-schema";
import { createConsoleNotifier } from "./adapters/console";
import { createOvhSmsSender } from "./adapters/ovh";
import { createResendEmailSender } from "./adapters/resend";
import { createTwilioSmsSender } from "./adapters/twilio";
import { createMetaWhatsAppSender } from "./adapters/whatsapp-meta";
import { disabledChannels } from "./channels";
import { withSmsSegmentLimit } from "./sms-limit";
import { NotifyError, type EmailSender, type Notifier, type SmsSender, type WhatsAppSender } from "./types";

export { NotifyError } from "./types";
export type { EmailMessage, Notifier, SendResult, SmsMessage, WhatsAppMessage } from "./types";
export { CHANNELS, disabledChannels, NOTIFICATION_TYPES, usableChannels, type Channel, type NotificationType, type Reach } from "./channels";
export { countSmsSegments, type SmsSegments } from "./sms-segments";

let notifier: Notifier | undefined;

const timeoutMs = () => getConfig().getSetting("notify.timeout_ms");

/** Valeur obligatoire avec l'adaptateur choisi (déjà vérifiée par integrationEnvSchema). */
function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("configuration des notifications incomplète");
  return value;
}

function emailSender(env: IntegrationEnv, dev: Notifier): EmailSender {
  switch (env.NOTIFY_EMAIL_ADAPTER) {
    case "console":
      return dev;
    case "resend":
      return createResendEmailSender({
        apiUrl: required(env.RESEND_API_URL),
        apiKey: required(env.RESEND_API_KEY),
        from: required(env.NOTIFY_EMAIL_FROM),
        userAgent: new URL(env.APP_BASE_URL).host,
        timeoutMs,
      });
  }
}

/** Canal désactivé : jamais choisi par deliver() (voir enabledChannels) ; refuse l'envoi par sécurité. */
const disabledSender = (channel: string) => async (): Promise<never> => {
  throw new NotifyError(`${channel}-disabled`, null, "disabled", false);
};

function smsSender(env: IntegrationEnv, dev: Notifier): SmsSender {
  switch (env.NOTIFY_SMS_ADAPTER) {
    case "console":
      return dev;
    case "disabled":
      return { sendSms: disabledSender("sms") };
    case "ovh":
      return createOvhSmsSender({
        apiUrl: required(env.OVH_API_URL),
        applicationKey: required(env.OVH_APPLICATION_KEY),
        applicationSecret: required(env.OVH_APPLICATION_SECRET),
        consumerKey: required(env.OVH_CONSUMER_KEY),
        serviceName: required(env.OVH_SMS_SERVICE_NAME),
        sender: required(env.NOTIFY_SMS_SENDER),
        timeoutMs,
      });
    case "twilio":
      return createTwilioSmsSender({
        apiUrl: required(env.TWILIO_API_URL),
        accountSid: required(env.TWILIO_ACCOUNT_SID),
        apiKeySid: required(env.TWILIO_API_KEY_SID),
        apiKeySecret: required(env.TWILIO_API_KEY_SECRET),
        sender: required(env.NOTIFY_SMS_SENDER),
        timeoutMs,
      });
  }
}

function whatsAppSender(env: IntegrationEnv, dev: Notifier): WhatsAppSender {
  switch (env.NOTIFY_WHATSAPP_ADAPTER) {
    case "console":
      return dev;
    case "disabled":
      return { sendWhatsApp: disabledSender("whatsapp") };
    case "meta":
      return createMetaWhatsAppSender({
        apiUrl: required(env.WHATSAPP_API_URL),
        phoneNumberId: required(env.WHATSAPP_PHONE_NUMBER_ID),
        accessToken: required(env.WHATSAPP_ACCESS_TOKEN),
        timeoutMs,
      });
  }
}

/** Canaux joignables par téléphone qui sont actifs (formulaire de contact : e-mail obligatoire si aucun). */
export function contactChannels(): { sms: boolean; whatsapp: boolean } {
  const disabled = disabledChannels(getIntegrationEnv());
  return { sms: !disabled.includes("sms"), whatsapp: !disabled.includes("whatsapp") };
}

/**
 * Adaptateurs choisis par NOTIFY_EMAIL_ADAPTER (console | resend), NOTIFY_SMS_ADAPTER (console | ovh | twilio |
 * disabled) et NOTIFY_WHATSAPP_ADAPTER (console | meta | disabled).
 */
export function getNotifier(): Notifier {
  if (!notifier) {
    const env = getIntegrationEnv();
    const dev = createConsoleNotifier({ outboxDir: env.NOTIFY_OUTBOX_DIR });
    const email = emailSender(env, dev);
    const sms = withSmsSegmentLimit(smsSender(env, dev), () => getConfig().getSetting("notify.sms_max_segments"));
    const whatsApp = whatsAppSender(env, dev);
    notifier = {
      sendEmail: (message) => email.sendEmail(message),
      sendSms: (message) => sms.sendSms(message),
      sendWhatsApp: (message) => whatsApp.sendWhatsApp(message),
    };
  }
  return notifier;
}
