# Performance sur mobile 4G (S19)

> Exigence (§9) : pages principales utilisables sur mobile 4G ; suggestions de recherche en moins de 300 ms côté serveur.
> Mesure rejouée par [tests/e2e/performance.spec.ts](../tests/e2e/performance.spec.ts) (projet « mobile », Pixel 7 émulé).

## Conditions

- Réseau : profil « Slow 4G » de Lighthouse (latence 150 ms, 1,6 Mbit/s descendant, 750 kbit/s montant), émulé par Chromium.
- Processeur ralenti 4 fois (téléphone d'entrée de gamme).
- **Cache désactivé** : chaque page est mesurée comme une première visite.
- Serveur : build de production (`next start`), base Neon de développement (UE).

## Résultats (15 décembre 2026, poste local)

| Page | LCP | JavaScript transféré |
|---|---|---|
| Accueil | 1,3 s | 192 Ko |
| Recherche du véhicule | 1,1 s | 195 Ko |
| Catalogue (résultats « clio 4 diesel ») | 0,9 s | 195 Ko |
| Pannes | 1,6 s | 194 Ko |
| Description | 1,1 s | 195 Ko |
| Choix des garages | 1,0 s | 192 Ko |
| Coordonnées | 1,0 s | 194 Ko |
| Page publique d'un garage | 0,9 s | 193 Ko |

Budgets du test : LCP < 4 s (seuil « médiocre » des Core Web Vitals) et JavaScript < 350 Ko par page. Toutes les pages sont rendues côté serveur : le texte s'affiche avant le chargement du JavaScript, et les formulaires fonctionnent sans lui.

| Suggestions (temps serveur, en-tête `Server-Timing`, 15 requêtes) | Médiane | Maximum |
|---|---|---|
| Catalogue de pannes (`/api/catalog/search`) | 204 ms (294 ms avant correction) | 253 ms |
| Véhicules (`/api/vehicles/search`) | 180 ms | 230 ms |

**Correction apportée** : la recherche dans le catalogue attendait la requête de similarité avant de charger le catalogue de la langue ; les deux sont maintenant lancées en parallèle (un aller-retour vers la base au lieu de deux).

En CI, les machines GitHub sont loin de la base (UE) : la durée serveur y est rapportée mais n'échoue pas le test ; le budget de 300 ms est vérifié sur le poste local. En production, serveur et base doivent être dans la même région UE.

## À surveiller

- Le temps serveur est dominé par l'aller-retour vers la base : héberger l'application dans la région de la base Neon.
- Tester sur un vrai téléphone en 4G au début de la bêta (S20).
