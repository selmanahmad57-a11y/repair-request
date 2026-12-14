import { getIntegrationEnv } from "@/lib/env";
import { createConsoleNotifier } from "./adapters/console";
import type { Notifier } from "./types";

export type { EmailMessage, Notifier } from "./types";

let notifier: Notifier | undefined;

/** Adaptateur choisi par NOTIFY_EMAIL_ADAPTER (seul « console » existe avant S10). */
export function getNotifier(): Notifier {
  if (!notifier) {
    const env = getIntegrationEnv();
    switch (env.NOTIFY_EMAIL_ADAPTER) {
      case "console":
        notifier = createConsoleNotifier({ outboxDir: env.NOTIFY_OUTBOX_DIR });
        break;
    }
  }
  return notifier;
}
