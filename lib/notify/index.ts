import { getConfig } from "@/lib/config";
import { getIntegrationEnv } from "@/lib/env";
import type { IntegrationEnv } from "@/lib/env-schema";
import { createConsoleNotifier } from "./adapters/console";
import { createResendEmailSender } from "./adapters/resend";
import { createTwilioSmsSender } from "./adapters/twilio";
import type { EmailSender, Notifier, SmsSender } from "./types";

export { NotifyError } from "./types";
export type { EmailMessage, Notifier, SendResult, SmsMessage } from "./types";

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

function smsSender(env: IntegrationEnv, dev: Notifier): SmsSender {
  switch (env.NOTIFY_SMS_ADAPTER) {
    case "console":
      return dev;
    case "twilio":
      return createTwilioSmsSender({
        apiUrl: required(env.TWILIO_API_URL),
        accountSid: required(env.TWILIO_ACCOUNT_SID),
        apiKeySid: required(env.TWILIO_API_KEY_SID),
        apiKeySecret: required(env.TWILIO_API_KEY_SECRET),
        sender: required(env.TWILIO_SMS_SENDER),
        timeoutMs,
      });
  }
}

/** Adaptateurs choisis par NOTIFY_EMAIL_ADAPTER (console | resend) et NOTIFY_SMS_ADAPTER (console | twilio). */
export function getNotifier(): Notifier {
  if (!notifier) {
    const env = getIntegrationEnv();
    const dev = createConsoleNotifier({ outboxDir: env.NOTIFY_OUTBOX_DIR });
    const email = emailSender(env, dev);
    const sms = smsSender(env, dev);
    notifier = { sendEmail: (message) => email.sendEmail(message), sendSms: (message) => sms.sendSms(message) };
  }
  return notifier;
}
