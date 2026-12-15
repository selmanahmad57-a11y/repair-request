/**
 * Garde-fous de production : l'application refuse de démarrer en production avec une configuration de
 * développement (stockage en mémoire, IA factice, notifications affichées dans la console, tâches planifiées sans
 * secret, responsable du traitement non renseigné). Chaque problème nomme la variable ou le paramètre à corriger.
 *
 * Environnement : variable APP_ENV (development, test, preview, production). Absente, elle vaut « production »
 * dès que Next.js tourne en mode production (`next start`), « development » sinon : on ne peut pas oublier
 * d'activer les garde-fous ; les tests e2e et les déploiements de démonstration déclarent APP_ENV=test ou preview.
 */
import { expectedName, resolveNeonStorage, type NeonStorageField } from "@/lib/storage/neon-env";

export const APP_ENVIRONMENTS = ["development", "test", "preview", "production"] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];

export function appEnvironment(env: Record<string, string | undefined>): AppEnvironment {
  const declared = env.APP_ENV?.trim();
  if (declared) {
    if (!(APP_ENVIRONMENTS as readonly string[]).includes(declared)) {
      throw new Error(`APP_ENV : valeur « ${declared} » inconnue (attendu : ${APP_ENVIRONMENTS.join(", ")}).`);
    }
    return declared as AppEnvironment;
  }
  return env.NODE_ENV === "production" ? "production" : "development";
}

/** Rôle de chaque valeur du stockage objet, pour le message d'erreur. */
const STORAGE_VALUES: Record<NeonStorageField, string> = {
  endpoint: "point d'accès S3 de la branche Neon (neon deploy l'écrit dans AWS_ENDPOINT_URL_S3)",
  region: "région de signature du stockage, ex. eu-central-1",
  accessKeyId: "clé d'accès au stockage (droits storage:read et storage:write)",
  secretAccessKey: "secret de la clé d'accès au stockage",
};

export interface ProductionInputs {
  env: Record<string, string | undefined>;
  /** Paramètre legal.controller (table settings) ; undefined si la base n'a pas pu être lue (autre erreur signalée). */
  controller?: { name: string; address: string; email: string };
  /** Longueur minimale de CRON_SECRET. */
  cronSecretMinLength: number;
}

/** Problèmes qui interdisent le démarrage en production (liste vide : rien à corriger). */
export function productionProblems({ env, controller, cronSecretMinLength }: ProductionInputs): string[] {
  const problems: string[] = [];
  const value = (name: string) => env[name]?.trim() ?? "";

  const storage = value("STORAGE_ADAPTER") || "memory";
  if (storage === "memory") {
    problems.push(
      "STORAGE_ADAPTER : « memory » perd les photos, messages vocaux et justificatifs à chaque redémarrage ; mettre « neon » et renseigner NEON_STORAGE_* (ou les variables AWS_* écrites par neon deploy).",
    );
  }
  if (storage === "neon") {
    for (const field of resolveNeonStorage(env).missing) problems.push(`${expectedName(field)} : absente ; ${STORAGE_VALUES[field]}.`);
  }
  if (value("AI_ADAPTER") === "fake") {
    problems.push("AI_ADAPTER : « fake » renvoie des analyses factices ; mettre « vertex » et renseigner VERTEX_*.");
  }
  for (const [name, real] of [
    ["NOTIFY_EMAIL_ADAPTER", "« resend »"],
    ["NOTIFY_SMS_ADAPTER", "« ovh » ou « twilio », ou « disabled » pour ouvrir sans SMS"],
    ["NOTIFY_WHATSAPP_ADAPTER", "« meta », ou « disabled » pour ouvrir sans WhatsApp"],
  ] as const) {
    if (value(name) === "console") problems.push(`${name} : « console » n'envoie rien (message affiché dans le journal du serveur) ; mettre ${real}.`);
  }
  if (value("NOTIFY_OUTBOX_DIR")) {
    problems.push("NOTIFY_OUTBOX_DIR : réservé aux tests (copie des messages sur le disque) ; retirer cette variable.");
  }
  const cron = value("CRON_SECRET");
  if (cron.length < cronSecretMinLength) {
    problems.push(
      `CRON_SECRET : ${cron ? "trop court" : "absent"} ; les tâches planifiées (expiration, rappels, purge RGPD) seraient refusées. Au moins ${cronSecretMinLength} caractères (openssl rand -hex 32).`,
    );
  }
  if (!value("PLATE_ENCRYPTION_KEY")) {
    problems.push("PLATE_ENCRYPTION_KEY : absente ; les plaques ne peuvent pas être chiffrées (clé de 32 octets : openssl rand -base64 32).");
  }
  if (!value("PLATE_ENCRYPTION_KEY_ID")) {
    problems.push("PLATE_ENCRYPTION_KEY_ID : absent ; identifiant de la clé des plaques (ex. « 2027-01 »), inscrit dans chaque plaque chiffrée.");
  }
  const missing = controller ? (["name", "address", "email"] as const).filter((field) => !controller[field].trim()) : [];
  if (missing.length > 0) {
    problems.push(`Paramètre legal.controller (table settings) : ${missing.join(", ")} vide(s) ; le responsable du traitement doit figurer dans la politique de confidentialité.`);
  }
  return problems;
}

export class ProductionConfigError extends Error {
  constructor(problems: readonly string[]) {
    super(`Démarrage refusé : configuration de développement en production (APP_ENV absent sous next start, ou « production »).\n${problems.map((p) => `  • ${p}`).join("\n")}`);
    this.name = "ProductionConfigError";
  }
}
