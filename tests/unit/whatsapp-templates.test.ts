import { describe, expect, it } from "vitest";
import { settingSchemas } from "@/lib/config/settings";
import { NOTIFICATION_TYPES } from "@/lib/notify/channels";
import { readWhatsAppTemplates } from "@/lib/notify/whatsapp-template-file";
import { checkWhatsAppTemplate, toMetaTemplatePayload, type WhatsAppTemplate } from "@/lib/notify/whatsapp-templates";
import { readSeedData } from "@/scripts/seed/data";

const seed = new Map(readSeedData().settings.map((s) => [s.key, s.value]));
const languages = Object.values(settingSchemas["notify.whatsapp_languages"].parse(seed.get("notify.whatsapp_languages")));
const file = readWhatsAppTemplates();

describe("modèles WhatsApp — fichier versionné", () => {
  it("36 modèles conformes : 9 types × 4 langues, aucun texte promotionnel", () => {
    expect(languages).toEqual(["fr", "en", "ar", "pt_PT"]);
    expect(file.templates).toHaveLength(9);
    expect(file.templates.flatMap((t) => checkWhatsAppTemplate(t, languages))).toEqual([]);
  });

  it("un modèle pour chaque type où WhatsApp est prévu, et les mêmes noms que notify.whatsapp_templates", () => {
    const channels = settingSchemas["notify.channels"].parse(seed.get("notify.channels"));
    const names = settingSchemas["notify.whatsapp_templates"].parse(seed.get("notify.whatsapp_templates"));
    const withWhatsApp = NOTIFICATION_TYPES.filter((type) => channels[type].includes("whatsapp"));
    expect(file.templates.map((t) => t.type).sort()).toEqual([...withWhatsApp].sort());
    for (const template of file.templates) expect(names[template.type]).toBe(template.name);
    expect(new Set(file.templates.map((t) => t.name)).size).toBe(file.templates.length);
  });
});

describe("modèles WhatsApp — contrôles", () => {
  const base: WhatsAppTemplate = {
    type: "customer.new_quote",
    name: "customer_new_quote_v9",
    category: "UTILITY",
    parameters: ["garage", "link"],
    languages: Object.fromEntries(
      languages.map((l) => [l, { body: "Le garage {{1}} a répondu à votre demande. Détails ici : {{2}}. Ce lien est personnel.", example: ["A", "B"] }]),
    ),
  };
  const withBody = (body: string, language = "fr"): WhatsAppTemplate => ({
    ...base,
    languages: { ...base.languages, [language]: { body, example: ["A", "B"] } },
  });

  it("refuse les termes promotionnels, dans chaque langue", () => {
    expect(checkWhatsAppTemplate(withBody("Le garage {{1}} vous offre une remise de 10 %. Détails ici : {{2}}. Profitez-en vite."), languages).join()).toMatch(
      /promotionnel/,
    );
    expect(checkWhatsAppTemplate(withBody("The garage {{1}} has a special discount for you. Details: {{2}}. Book now.", "en"), languages).join()).toMatch(
      /promotionnel/,
    );
    expect(checkWhatsAppTemplate(withBody("لدى المرآب {{1}} خصم خاص لك. التفاصيل هنا: {{2}}. هذا الرابط شخصي.", "ar"), languages).join()).toMatch(/promotionnel/);
    expect(checkWhatsAppTemplate(withBody("A oficina {{1}} tem um desconto para si. Detalhes: {{2}}. Esta ligação é pessoal.", "pt_PT"), languages).join()).toMatch(
      /promotionnel/,
    );
  });

  it("refuse une variable en début ou en fin, deux variables accolées, une variable manquante, un émoji", () => {
    expect(checkWhatsAppTemplate(withBody("{{1}} a répondu à votre demande de devis. Détails ici : {{2}}. Ce lien est personnel."), languages)).not.toEqual([]);
    expect(checkWhatsAppTemplate(withBody("Le garage a répondu à votre demande de devis, voici {{1}} et le lien {{2}}"), languages)).not.toEqual([]);
    expect(checkWhatsAppTemplate(withBody("Le garage a répondu à votre demande de devis : {{1}} {{2}}. Ce lien est personnel."), languages)).not.toEqual([]);
    expect(checkWhatsAppTemplate(withBody("Le garage {{1}} a répondu à votre demande. Ce lien est personnel, merci."), languages)).not.toEqual([]);
    expect(checkWhatsAppTemplate(withBody("Le garage {{1}} a répondu 🚗 à votre demande. Détails ici : {{2}}. Ce lien est personnel."), languages)).not.toEqual([]);
  });

  it("refuse une langue manquante ou trop peu de texte pour le nombre de variables", () => {
    expect(checkWhatsAppTemplate({ ...base, languages: { fr: base.languages.fr! } }, languages).join()).toMatch(/manquante/);
    expect(checkWhatsAppTemplate(withBody("Garage {{1}}, lien {{2}}, merci."), languages).join()).toMatch(/trop de variables/);
  });

  it("corps de la requête Meta : catégorie, variables positionnelles et exemples", () => {
    const [template] = file.templates;
    const payload = toMetaTemplatePayload(template!, "ar");
    expect(payload).toMatchObject({ name: template!.name, language: "ar", category: "UTILITY", parameter_format: "positional" });
    expect(payload.components[0]).toEqual({
      type: "BODY",
      text: template!.languages.ar!.body,
      example: { body_text: [template!.languages.ar!.example] },
    });
  });
});
