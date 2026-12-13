import ts from "typescript";

export interface HardcodeFinding {
  file: string;
  line: number;
  kind: "number" | "url" | "currency" | "unit";
  text: string;
}

/** Commentaire à placer sur la ligne pour accepter une valeur, avec justification : `// hardcode-ok: raison`. */
export const ALLOW_PRAGMA = "hardcode-ok";

const ALLOWED_NUMBERS = new Set([0, 1]);
const URL_PATTERN = /\bhttps?:\/\//i;
// Valeur suivie d'une unité métier : "48h", "20 %", "30 jours", "15 km", "9,99 €"…
const UNIT_PATTERN = /\d+(?:[.,]\d+)?\s*(?:%|€|\$|£|h|min|ms|km|jours?|days?|mois|months?|ans?|years?)(?![\p{L}\d])/iu;
const CURRENCY_CODES = new Set(Intl.supportedValuesOf("currency"));
const HTTP_STATUS_NAMES = new Set(["status", "statusCode"]);

function isHttpStatus(node: ts.NumericLiteral, value: number): boolean {
  if (value < 100 || value > 599) return false;
  const parent = node.parent;
  if (ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) return HTTP_STATUS_NAMES.has(parent.name.text);
  if (ts.isCallExpression(parent) && ts.isPropertyAccessExpression(parent.expression)) {
    return HTTP_STATUS_NAMES.has(parent.expression.name.text);
  }
  return false;
}

function isInTypePosition(node: ts.Node): boolean {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isTypeNode(current)) return true;
    if (ts.isStatement(current) || ts.isExpressionStatement(current)) return false;
  }
  return false;
}

function isModuleSpecifier(node: ts.Node): boolean {
  const parent = node.parent;
  return (
    ts.isImportDeclaration(parent) ||
    ts.isExportDeclaration(parent) ||
    ts.isExternalModuleReference(parent) ||
    (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword)
  );
}

/** Repère les valeurs métier écrites en dur dans un fichier TypeScript. */
export function findHardcodedValues(file: string, sourceText: string): HardcodeFinding[] {
  const source = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = sourceText.split("\n");
  const findings: HardcodeFinding[] = [];

  const report = (node: ts.Node, kind: HardcodeFinding["kind"]) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line;
    if (lines[line]?.includes(ALLOW_PRAGMA) || lines[line - 1]?.trim().startsWith(`// ${ALLOW_PRAGMA}`)) return;
    findings.push({ file, line: line + 1, kind, text: node.getText(source) });
  };

  const visit = (node: ts.Node) => {
    if (ts.isNumericLiteral(node) && !isInTypePosition(node)) {
      const value = Number(node.text);
      if (!ALLOWED_NUMBERS.has(value) && !isHttpStatus(node, value)) report(node, "number");
    } else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) {
      const text = node.text;
      if (!isModuleSpecifier(node) && !isInTypePosition(node)) {
        if (URL_PATTERN.test(text)) report(node, "url");
        else if (CURRENCY_CODES.has(text)) report(node, "currency");
        else if (UNIT_PATTERN.test(text)) report(node, "unit");
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
}
