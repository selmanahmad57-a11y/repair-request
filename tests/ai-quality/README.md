# Jeu de test de qualité de l'IA (S13)

Préparé en décembre 2026. **Non exécuté** : il le sera dès que le compte Google Cloud sera créé (porte de décision S13).

## Contenu

`descriptions.json` contient 100 descriptions libres de pannes, 25 par langue active : français, anglais, arabe et portugais. On y trouve :

- des fautes de frappe (étiquette `typo`) ;
- du dialecte (`dialect`), dont de l'arabe écrit en caractères latins (`arabizi`) ;
- du portugais du Brésil (`pt-BR`) ;
- des descriptions **floues** (`vague`), qui doivent aboutir au statut « à préciser » (`to_clarify`).

Les textes ne contiennent aucune donnée personnelle : ni nom, ni e-mail, ni téléphone, ni plaque. Le test unitaire `tests/unit/ai-quality-dataset.test.ts` vérifie le jeu à chaque CI :

- le format ;
- la répartition par langue ;
- les clés du catalogue et leur applicabilité à l'énergie du véhicule ;
- l'absence de données personnelles.

## Résultat attendu, pour chaque cas

| Champ | Sens |
|---|---|
| `expected.status` | `analyzed` (au moins une proposition au-dessus de `ai.min_confidence`) ou `to_clarify` |
| `expected.detectedLanguage` | Langue que l'IA doit détecter |
| `expected.anyOfKeys` | Au moins une de ces clés du catalogue doit figurer dans les propositions retenues (vide pour un cas flou) |
| `expected.urgency` | Urgence attendue de la fiche garage (`low`, `medium`, `high`) ; le freinage, la direction et les pneus sont en `high` |

## Mesures prévues (S13)

À calculer par langue et au total, avec le prompt et le modèle en vigueur (`ai.prompt_versions`) :

1. **Réponses valides** : part des réponses conformes au schéma Zod (sans mode dégradé).
2. **Langue** : part des langues correctement détectées.
3. **Pertinence** : pour les cas `analyzed`, part de ceux où une clé de `anyOfKeys` figure parmi les propositions retenues.
4. **Statut** : part des statuts corrects ; en particulier, un cas flou ne doit pas recevoir de proposition sûre.
5. **Urgence** : part des urgences correctes ; aucune urgence `high` ne doit être sous-estimée.
6. **Coût et durée** : coût moyen par description (en euros) et durée moyenne, relevés dans `request_ai_analyses`.

Le script d'exécution (`pnpm ai:quality`) sera écrit en S13. Il appellera `lib/ai` comme en production, sans données personnelles, et produira le rapport de qualité.

Toute modification d'un prompt incrémente sa version et repasse ce jeu (CLAUDE.md, règle IA).
