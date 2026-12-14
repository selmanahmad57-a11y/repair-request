/**
 * Modèles WhatsApp (F7) : contrôle, puis soumission à Meta quand le compte WhatsApp Business existera.
 *
 * Usage :
 *   pnpm whatsapp:templates            contrôle le fichier et affiche ce qui serait soumis (aucun appel réseau)
 *   pnpm whatsapp:templates --status   état chez Meta de chaque modèle du fichier
 *   pnpm whatsapp:templates --submit   soumet les modèles absents chez Meta (jamais ceux qui existent déjà)
 *
 * Variables (--status, --submit) : WHATSAPP_API_URL (ex. https://graph.facebook.com/v23.0),
 * WHATSAPP_BUSINESS_ACCOUNT_ID (identifiant du compte WhatsApp Business, WABA), WHATSAPP_ACCESS_TOKEN
 * (jeton d'un utilisateur système avec le droit whatsapp_business_management).
 * Meta valide chaque modèle sous 24 h ; au plus 100 créations par heure (36 modèles ici).
 */
import { config as loadEnv } from "dotenv";
import { z } from "zod";
import { checkWhatsAppTemplate, toMetaTemplatePayload } from "@/lib/notify/whatsapp-templates";
import { readWhatsAppTemplates } from "@/lib/notify/whatsapp-template-file";
import { readSeedData } from "@/scripts/seed/data";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const mode = process.argv.includes("--submit") ? "submit" : process.argv.includes("--status") ? "status" : "check";

const file = readWhatsAppTemplates();
const seed = new Map(readSeedData().settings.map((s) => [s.key, s.value]));
const languages = Object.values(z.record(z.string(), z.string()).parse(seed.get("notify.whatsapp_languages")));
const issues = file.templates.flatMap((template) => checkWhatsAppTemplate(template, languages));
if (issues.length) {
  console.error(`Modèles WhatsApp non conformes :\n${issues.map((issue) => `  • ${issue}`).join("\n")}`);
  process.exit(1);
}
const payloads = file.templates.flatMap((template) => languages.map((language) => toMetaTemplatePayload(template, language)));
console.info(`Modèles WhatsApp conformes : ${file.templates.length} types × ${languages.length} langues = ${payloads.length} modèles.`);
if (mode === "check") {
  for (const payload of payloads) console.info(`  ${payload.name} (${payload.language})`);
  process.exit(0);
}

const env = z
  .object({
    WHATSAPP_API_URL: z.url().transform((value) => value.replace(/\/+$/, "")),
    WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().regex(/^\d+$/),
    WHATSAPP_ACCESS_TOKEN: z.string().min(1),
  })
  .safeParse(process.env);
if (!env.success) {
  console.error("Variables manquantes : WHATSAPP_API_URL, WHATSAPP_BUSINESS_ACCOUNT_ID, WHATSAPP_ACCESS_TOKEN.");
  process.exit(1);
}
const { WHATSAPP_API_URL: apiUrl, WHATSAPP_BUSINESS_ACCOUNT_ID: account, WHATSAPP_ACCESS_TOKEN: token } = env.data;
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

const listSchema = z.object({
  data: z.array(z.object({ name: z.string(), language: z.string(), status: z.string(), category: z.string().optional() })),
  paging: z.object({ next: z.url().optional() }).optional(),
});

/** Modèles existants chez Meta (toutes les pages). */
async function existingTemplates() {
  const found = new Map<string, { status: string; category?: string }>();
  let url: string | undefined = `${apiUrl}/${account}/message_templates?${new URLSearchParams({ fields: "name,language,status,category", limit: "100" })}`;
  while (url) {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`liste des modèles refusée par Meta (statut ${response.status})`);
    const page = listSchema.parse(await response.json());
    for (const template of page.data) found.set(`${template.name}/${template.language}`, template);
    url = page.paging?.next;
  }
  return found;
}

const existing = await existingTemplates();
if (mode === "status") {
  for (const payload of payloads) {
    const current = existing.get(`${payload.name}/${payload.language}`);
    console.info(`  ${payload.name} (${payload.language}) : ${current ? `${current.status} ${current.category ?? ""}` : "absent"}`);
  }
  process.exit(0);
}

let failures = 0;
for (const payload of payloads) {
  if (existing.has(`${payload.name}/${payload.language}`)) {
    console.info(`  ${payload.name} (${payload.language}) : déjà chez Meta, ignoré`);
    continue;
  }
  const response = await fetch(`${apiUrl}/${account}/message_templates`, { method: "POST", headers, body: JSON.stringify(payload) });
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const result = z.object({ id: z.string(), status: z.string(), category: z.string() }).partial().parse(body);
    console.info(`  ${payload.name} (${payload.language}) : soumis, ${result.status ?? "?"} ${result.category ?? ""}`);
    if (result.category && result.category !== "UTILITY") console.warn(`    attention : classé ${result.category} par Meta`);
  } else {
    failures += 1;
    const message = z.object({ error: z.object({ message: z.string() }).partial() }).partial().safeParse(body).data?.error?.message;
    console.error(`  ${payload.name} (${payload.language}) : refusé (statut ${response.status}) ${message ?? ""}`);
  }
}
process.exit(failures ? 1 : 0);
