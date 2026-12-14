/** Message e-mail, déjà rédigé dans la langue du destinataire. Texte brut en V1 (HTML en S10). */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Langue du message (attribut lang du futur HTML, en-tête Content-Language). */
  language: string;
}

/** Envoi des notifications. Un adaptateur par fournisseur ; aucun appel direct à un fournisseur ailleurs. */
export interface Notifier {
  sendEmail(message: EmailMessage): Promise<void>;
}
