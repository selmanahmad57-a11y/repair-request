// Exécuté une fois au démarrage du serveur Next.js : échoue tôt si l'environnement est invalide, et refuse une
// configuration de développement en production (lib/startup.ts, lib/production-guards.ts).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { checkStartup } = await import("@/lib/startup");
    await checkStartup();
  }
}
