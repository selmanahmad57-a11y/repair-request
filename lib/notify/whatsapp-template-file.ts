import { readFileSync } from "node:fs";
import path from "node:path";
import { whatsAppTemplateFileSchema } from "./whatsapp-templates";

/** Lit et valide /templates/whatsapp/templates.json (scripts et tests seulement). */
export function readWhatsAppTemplates(file = path.join(process.cwd(), "templates", "whatsapp", "templates.json")) {
  return whatsAppTemplateFileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}
