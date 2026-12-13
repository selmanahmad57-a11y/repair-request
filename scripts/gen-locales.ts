import { writeFileSync } from "node:fs";
import { GENERATED_LOCALES_FILE, listMessageLocales, renderLocalesModule } from "./lib/locales";

const locales = listMessageLocales();
writeFileSync(GENERATED_LOCALES_FILE, renderLocalesModule(locales));
console.log(`Langues générées : ${locales.join(", ")}`);
