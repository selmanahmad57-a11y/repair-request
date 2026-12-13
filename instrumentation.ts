// Exécuté une fois au démarrage du serveur Next.js : échoue tôt si l'environnement est invalide.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getServerEnv } = await import("@/lib/env");
    getServerEnv();
  }
}
