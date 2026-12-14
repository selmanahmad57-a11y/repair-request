import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { maskEmail, maskPhone } from "../mask";
import { countSmsSegments } from "../sms-segments";
import type { EmailMessage, Notifier, SmsMessage, WhatsAppMessage } from "../types";

/**
 * Adaptateur de développement et de test : affiche le message dans la console du serveur (destinataire masqué, règle
 * « aucune donnée personnelle en clair dans les journaux »), sans rien envoyer. Les liens sont dans le texte.
 * Si `outboxDir` est donné (tests e2e), chaque message est aussi écrit en JSON dans ce dossier, destinataire compris
 * (e-mail : le message tel quel ; SMS et WhatsApp : le message avec `channel: "sms"` ou `channel: "whatsapp"`).
 */
export function createConsoleNotifier(options: { outboxDir?: string; log?: (line: string) => void } = {}): Notifier {
  const log = options.log ?? ((line: string) => console.info(line));

  async function writeOutbox(content: object) {
    if (!options.outboxDir) return;
    await mkdir(options.outboxDir, { recursive: true });
    const file = path.join(options.outboxDir, `${Date.now()}-${randomUUID()}.json`);
    await writeFile(file, JSON.stringify(content), "utf8");
  }

  return {
    async sendEmail(message: EmailMessage) {
      log(
        [
          "── e-mail (adaptateur console, non envoyé) ──",
          `À : ${maskEmail(message.to)}`,
          `Langue : ${message.language}`,
          `Objet : ${message.subject}`,
          "",
          message.text,
          "──",
        ].join("\n"),
      );
      await writeOutbox(message);
      return { providerMessageId: null };
    },
    async sendSms(message: SmsMessage) {
      log(
        [
          "── SMS (adaptateur console, non envoyé) ──",
          `À : ${maskPhone(message.to)}`,
          `Langue : ${message.language}`,
          `Segments : ${countSmsSegments(message.text).segments}`,
          "",
          message.text,
          "──",
        ].join("\n"),
      );
      await writeOutbox({ channel: "sms", ...message });
      return { providerMessageId: null };
    },
    async sendWhatsApp(message: WhatsAppMessage) {
      log(
        [
          "── WhatsApp (adaptateur console, non envoyé) ──",
          `À : ${maskPhone(message.to)}`,
          `Modèle : ${message.template} (${message.language})`,
          `Paramètres : ${message.parameters.join(" | ")}`,
          "──",
        ].join("\n"),
      );
      await writeOutbox({ channel: "whatsapp", ...message });
      return { providerMessageId: null };
    },
  };
}
