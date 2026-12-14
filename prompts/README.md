# Prompts IA versionnés

Un dossier par prompt, un fichier par version : `/prompts/<nom>/v<version>.md` (ex. `issue-analysis/v1.md`).

- Le code charge un prompt par son nom et sa version avec `loadPrompt` (`lib/ai/prompts.ts`) ; sans version, la plus récente.
- Variables : `{{nom}}`, remplacées par `renderPrompt` (une variable manquante ou inutilisée est une erreur).
- Modifier un prompt = créer la version suivante (l'ancienne reste, pour retrouver les analyses passées), puis passer le
  jeu de test qualité (S13). Chaque analyse enregistre le nom et la version du prompt utilisé.
- Jamais de donnée personnelle dans un prompt : le texte de l'automobiliste passe d'abord par `redactForAi`.

Les premiers prompts (analyse d'une description de panne) arrivent en S11.
