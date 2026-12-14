import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { maskEmail } from "../mask";
import type { EmailMessage, Notifier } from "../types";

/**
 * Adaptateur de développement : affiche le message dans la console du serveur (destinataire masqué, règle « aucune
 * donnée personnelle en clair dans les journaux »), sans rien envoyer. Le lien de connexion est dans le texte.
 * Si `outboxDir` est donné (tests e2e), chaque message est aussi écrit en JSON dans ce dossier, destinataire compris.
 */
export function createConsoleNotifier(options: { outboxDir?: string; log?: (line: string) => void } = {}): Notifier {
  const log = options.log ?? ((line: string) => console.info(line));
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
      if (options.outboxDir) {
        await mkdir(options.outboxDir, { recursive: true });
        const file = path.join(options.outboxDir, `${Date.now()}-${randomUUID()}.json`);
        await writeFile(file, JSON.stringify(message), "utf8");
      }
    },
  };
}
