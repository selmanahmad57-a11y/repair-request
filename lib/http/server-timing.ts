/**
 * En-tête Server-Timing (durée de traitement côté serveur, en millisecondes) : mesure l'exigence du §9
 * (suggestions de recherche en moins de 300 ms côté serveur), lisible dans les outils du navigateur et par le test
 * tests/e2e/performance.spec.ts. Aucune donnée personnelle.
 */
export function serverTiming(startedAt: number, name = "app"): string {
  return `${name};dur=${(performance.now() - startedAt).toFixed(1)}`;
}
