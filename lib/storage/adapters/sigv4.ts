import { createHash, createHmac } from "node:crypto";

/**
 * Signature AWS Signature Version 4 (en-têtes ou paramètres d'URL), utilisée par les stockages compatibles S3 (Neon).
 * Référence : documentation AWS « Signature Version 4 signing process » ; vérifiée par les exemples publiés par AWS.
 */
export interface SigV4Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

export interface SigV4Scope {
  region: string;
  service: string;
  /** Date et heure de signature, format AAAAMMJJTHHMMSSZ. */
  amzDate: string;
}

export const UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD";
const ALGORITHM = "AWS4-HMAC-SHA256";

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

/** Date au format SigV4 (AAAAMMJJTHHMMSSZ). */
export function amzDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Encodage RFC 3986 (tout sauf A-Z a-z 0-9 - . _ ~), comme l'exige SigV4. */
function encode(value: string): string {
  // hardcode-ok: base hexadécimale de l'encodage en pourcentage
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function canonicalPath(pathname: string): string {
  return pathname
    .split("/")
    .map((segment) => encode(decodeURIComponent(segment)))
    .join("/");
}

function canonicalQuery(params: URLSearchParams): string {
  return [...params]
    .map(([key, value]) => [encode(key), encode(value)] as const)
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

function credentialScope(scope: SigV4Scope): string {
  // hardcode-ok: longueur de la date AAAAMMJJ dans la portée SigV4
  return `${scope.amzDate.slice(0, 8)}/${scope.region}/${scope.service}/aws4_request`;
}

function signature(credentials: SigV4Credentials, scope: SigV4Scope, canonicalRequest: string): string {
  const stringToSign = [ALGORITHM, scope.amzDate, credentialScope(scope), sha256Hex(canonicalRequest)].join("\n");
  // hardcode-ok: longueur de la date AAAAMMJJ dans la portée SigV4
  const dateKey = hmac(`AWS4${credentials.secretAccessKey}`, scope.amzDate.slice(0, 8));
  const signingKey = hmac(hmac(hmac(dateKey, scope.region), scope.service), "aws4_request");
  return createHmac("sha256", signingKey).update(stringToSign).digest("hex");
}

function canonicalRequest(method: string, url: URL, headers: Record<string, string>, payloadHash: string) {
  const entries = Object.entries({ ...headers, host: url.host })
    .map(([name, value]) => [name.toLowerCase(), value.trim().replace(/\s+/g, " ")] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const signedHeaders = entries.map(([name]) => name).join(";");
  const request = [
    method,
    canonicalPath(url.pathname),
    canonicalQuery(url.searchParams),
    entries.map(([name, value]) => `${name}:${value}\n`).join(""),
    signedHeaders,
    payloadHash,
  ].join("\n");
  return { request, signedHeaders };
}

/**
 * Signe une requête par en-tête Authorization. `headers` doit contenir x-amz-date (= scope.amzDate) et, pour S3,
 * x-amz-content-sha256 (= payloadHash) ; l'en-tête host est déduit de l'URL. Renvoie la valeur d'Authorization.
 */
export function authorizationHeader(
  input: { method: string; url: URL; headers: Record<string, string>; payloadHash: string },
  credentials: SigV4Credentials,
  scope: SigV4Scope,
): string {
  const { request, signedHeaders } = canonicalRequest(input.method, input.url, input.headers, input.payloadHash);
  return `${ALGORITHM} Credential=${credentials.accessKeyId}/${credentialScope(scope)}, SignedHeaders=${signedHeaders}, Signature=${signature(credentials, scope, request)}`;
}

/** URL présignée (paramètres X-Amz-*), signée sur l'en-tête host seulement, corps non signé. */
export function presignUrl(
  input: { method: string; url: URL; expiresInSeconds: number },
  credentials: SigV4Credentials,
  scope: SigV4Scope,
): string {
  const url = new URL(input.url);
  url.searchParams.set("X-Amz-Algorithm", ALGORITHM);
  url.searchParams.set("X-Amz-Credential", `${credentials.accessKeyId}/${credentialScope(scope)}`);
  url.searchParams.set("X-Amz-Date", scope.amzDate);
  url.searchParams.set("X-Amz-Expires", String(input.expiresInSeconds));
  url.searchParams.set("X-Amz-SignedHeaders", "host");
  const { request } = canonicalRequest(input.method, url, {}, UNSIGNED_PAYLOAD);
  return `${url.origin}${url.pathname}?${canonicalQuery(url.searchParams)}&X-Amz-Signature=${signature(credentials, scope, request)}`;
}
