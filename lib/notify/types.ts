/** Message e-mail, déjà rédigé dans la langue du destinataire. Texte brut en V1. */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Langue du message (en-tête Content-Language). */
  language: string;
  /**
   * Facultatif : clé d'idempotence (un même envoi retenté avec la même clé n'est envoyé qu'une fois, si le
   * fournisseur le permet). Ne doit contenir aucune donnée personnelle.
   */
  idempotencyKey?: string;
}

/** SMS, déjà rédigé dans la langue du destinataire. */
export interface SmsMessage {
  /** Numéro au format international E.164 (ex. +33612345678). */
  to: string;
  text: string;
  language: string;
}

/**
 * Message WhatsApp : hors conversation ouverte par le destinataire, seuls les modèles approuvés par Meta sont permis.
 * Le texte est celui du modèle, dans sa langue ; seuls les paramètres ({{1}}, {{2}}…) sont fournis, dans l'ordre.
 */
export interface WhatsAppMessage {
  /** Numéro au format international E.164. */
  to: string;
  /** Nom du modèle chez Meta (paramètre notify.whatsapp_templates). */
  template: string;
  /** Code de langue du modèle chez Meta (paramètre notify.whatsapp_languages, ex. « pt_PT »). */
  language: string;
  parameters: string[];
}

/** Résultat d'un envoi accepté par le fournisseur : son identifiant du message (null pour l'adaptateur console). */
export interface SendResult {
  providerMessageId: string | null;
}

export interface EmailSender {
  sendEmail(message: EmailMessage): Promise<SendResult>;
}

export interface SmsSender {
  sendSms(message: SmsMessage): Promise<SendResult>;
}

export interface WhatsAppSender {
  sendWhatsApp(message: WhatsAppMessage): Promise<SendResult>;
}

/** Envoi des notifications. Un adaptateur par fournisseur ; aucun appel direct à un fournisseur ailleurs. */
export interface Notifier extends EmailSender, SmsSender, WhatsAppSender {}

/**
 * Échec d'un envoi. Le message d'erreur ne contient jamais le destinataire ni le texte (règle « aucune donnée
 * personnelle en clair dans les journaux ») : seulement le fournisseur, le statut HTTP et le code d'erreur.
 * `retryable` : l'envoi peut être retenté plus tard (limite de débit, panne, délai dépassé).
 */
export class NotifyError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number | null,
    readonly code: string | null,
    readonly retryable: boolean,
  ) {
    super(`envoi refusé par ${provider} (statut ${status ?? "aucun"}, code ${code ?? "aucun"})`);
    this.name = "NotifyError";
  }
}
