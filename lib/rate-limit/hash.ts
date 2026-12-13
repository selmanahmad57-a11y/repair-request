import { createHmac } from "node:crypto";

/** Empreinte HMAC-SHA256 de l'IP : permet de compter sans jamais stocker l'adresse en clair. */
export function hashSubject(subject: string, secret: Buffer): string {
  return createHmac("sha256", secret).update(subject, "utf8").digest("hex");
}
