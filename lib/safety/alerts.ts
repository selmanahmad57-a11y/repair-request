import { SAFETY_TOPICS, type SafetyTopic } from "./topics";

export { SAFETY_TOPICS, type SafetyTopic };

/** Entrée du catalogue : clé « symptom:<clé> » ou « item:<clé> » et clé de son système. */
export interface SafetyCandidate {
  key: string;
  systemKey: string;
}

/**
 * Thèmes d'alerte déclenchés par des entrées du catalogue (paramètre safety.alerts) : une entrée déclenche un thème si
 * sa clé y figure, ou si son système y figure (« system:<clé> »). Ordre stable (freinage, direction, pneus), sans doublon.
 */
export function safetyTopics(entries: readonly SafetyCandidate[], alerts: Record<SafetyTopic, readonly string[]>): SafetyTopic[] {
  return SAFETY_TOPICS.filter((topic) => {
    const triggers = new Set(alerts[topic]);
    return entries.some((entry) => triggers.has(entry.key) || triggers.has(`system:${entry.systemKey}`));
  });
}
