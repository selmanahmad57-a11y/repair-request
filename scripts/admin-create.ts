/**
 * Crée (ou réinitialise) un compte administrateur (F9). Aucune inscription en ligne : c'est le seul moyen.
 * Le mot de passe est demandé sans être affiché (ou lu sur l'entrée standard), jamais passé en argument
 * (il resterait dans l'historique du shell) ; longueur minimale : paramètre admin.password_min_length.
 *
 * Usage : pnpm admin:create <adresse e-mail>
 */
import { createInterface } from "node:readline";
import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/lib/db/client");
const { adminUsers } = await import("@/lib/db/schema");
const { getConfig } = await import("@/lib/config");
const { hashPassword, normalizeEmail } = await import("@/lib/admin/password");

const email = z.email().safeParse(normalizeEmail(process.argv[2] ?? ""));
if (!email.success) {
  console.error("Usage : pnpm admin:create <adresse e-mail>");
  process.exit(1);
}

/** Lit une ligne sans l'afficher quand l'entrée est un terminal. */
function ask(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    const output = rl as unknown as { _writeToOutput?: (text: string) => void };
    rl.question(prompt, (answer) => {
      rl.close();
      if (process.stdin.isTTY) process.stdout.write("\n");
      resolve(answer);
    });
    if (process.stdin.isTTY) output._writeToOutput = () => undefined;
  });
}

const minLength = await getConfig().getSetting("admin.password_min_length");
const password = await ask("Mot de passe : ");
if (password.length < minLength) {
  console.error(`Mot de passe trop court (${minLength} caractères au moins).`);
  process.exit(1);
}
if (process.stdin.isTTY && (await ask("Confirmer : ")) !== password) {
  console.error("Les deux saisies diffèrent.");
  process.exit(1);
}

const passwordHash = await hashPassword(password);
await getDb()
  .insert(adminUsers)
  .values({ email: email.data, passwordHash })
  .onConflictDoUpdate({ target: adminUsers.email, set: { passwordHash, active: true } });
console.log("Compte administrateur prêt.");
