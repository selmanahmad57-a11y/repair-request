/** Thèmes des alertes de sécurité « ne roulez pas si… » (cahier des charges F3, garde-fous). */
export const SAFETY_TOPICS = ["brakes", "steering", "tyres"] as const;
export type SafetyTopic = (typeof SAFETY_TOPICS)[number];
