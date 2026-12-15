import { describe, expect, it } from "vitest";
import { createS3Storage } from "@/lib/storage/adapters/s3";
import { authorizationHeader, presignUrl, sha256Hex } from "@/lib/storage/adapters/sigv4";
import { integrationEnvSchema } from "@/lib/env-schema";
import { resolveNeonStorage } from "@/lib/storage/neon-env";

// Exemples publiés par AWS (documentation S3 « Signature Version 4 »), clés d'exemple officielles.
const aws = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" };
const awsScope = { region: "us-east-1", service: "s3", amzDate: "20130524T000000Z" };

describe("SigV4 — exemples officiels AWS", () => {
  it("GET Object (en-tête Range)", () => {
    const empty = sha256Hex("");
    const header = authorizationHeader(
      {
        method: "GET",
        url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
        headers: { range: "bytes=0-9", "x-amz-content-sha256": empty, "x-amz-date": awsScope.amzDate },
        payloadHash: empty,
      },
      aws,
      awsScope,
    );
    expect(header).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });

  it("PUT Object (caractère spécial dans la clé, corps signé)", () => {
    const body = sha256Hex("Welcome to Amazon S3.");
    expect(body).toBe("44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072");
    const header = authorizationHeader(
      {
        method: "PUT",
        url: new URL("https://examplebucket.s3.amazonaws.com/test$file.text"),
        headers: {
          date: "Fri, 24 May 2013 00:00:00 GMT",
          "x-amz-storage-class": "REDUCED_REDUNDANCY",
          "x-amz-content-sha256": body,
          "x-amz-date": awsScope.amzDate,
        },
        payloadHash: body,
      },
      aws,
      awsScope,
    );
    expect(header).toMatch(/SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class, Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd$/);
  });

  it("URL présignée (24 h)", () => {
    const url = presignUrl({ method: "GET", url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"), expiresInSeconds: 86400 }, aws, awsScope);
    expect(url).toBe(
      "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });
});

describe("stockage objet de Neon (compatible S3, adresse par chemin)", () => {
  const endpoint = "https://br-test-123.storage.c-2.eu-central-1.aws.neon.tech";
  const key = "requests/7c9e6679-7425-40de-944b-e07fc1f90ae7/photo/16fd2706-8baf-433b-82eb-8c7fada847da";
  function storage(responses: Response[]) {
    const calls: { url: string; init: RequestInit }[] = [];
    const queue = [...responses];
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return queue.shift() ?? new Response(null, { status: 500 });
    }) as typeof fetch;
    const s3 = createS3Storage({
      endpoint: `${endpoint}/`,
      region: "eu-central-1",
      bucket: "media",
      credentials: { accessKeyId: "nak_live_test", secretAccessKey: "nsk_live_test" },
      forcePathStyle: true,
      timeoutMs: 1000,
      fetch: fetchFn,
      now: () => new Date("2026-12-14T10:00:00Z"),
    });
    return { s3, calls };
  }

  it("écriture : PUT /compartiment/clé, corps haché et signé, type de contenu", async () => {
    const { s3, calls } = storage([new Response(null, { status: 200 })]);
    const body = new Uint8Array([1, 2, 3]);
    await s3.put(key, body, "image/jpeg");
    expect(calls[0]!.url).toBe(`${endpoint}/media/${key}`);
    expect(calls[0]!.init.method).toBe("PUT");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers["x-amz-content-sha256"]).toBe(sha256Hex(body));
    expect(headers["x-amz-date"]).toBe("20261214T100000Z");
    expect(headers["content-type"]).toBe("image/jpeg");
    expect(headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=nak_live_test\/20261214\/eu-central-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });

  it("lecture : contenu et type ; objet absent → null ; suppression idempotente", async () => {
    const { s3, calls } = storage([
      new Response(new Uint8Array([9, 8]), { status: 200, headers: { "content-type": "audio/webm" } }),
      new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 }),
      new Response(null, { status: 204 }),
      new Response(null, { status: 404 }),
    ]);
    expect(await s3.get(key)).toEqual({ body: new Uint8Array([9, 8]), contentType: "audio/webm" });
    expect(await s3.get(key)).toBeNull();
    await expect(s3.delete(key)).resolves.toBeUndefined();
    await expect(s3.delete(key)).resolves.toBeUndefined();
    expect(calls.map((c) => c.init.method)).toEqual(["GET", "GET", "DELETE", "DELETE"]);
  });

  it("erreurs : message sans la clé ni le contenu", async () => {
    const { s3 } = storage([new Response(null, { status: 403 }), new Response(null, { status: 500 })]);
    await expect(s3.put(key, new Uint8Array([1]), "image/jpeg")).rejects.toThrow(/^stockage : écriture refusée \(HTTP 403\)$/);
    await expect(s3.get(key)).rejects.toThrow(/^stockage : lecture refusée \(HTTP 500\)$/);
  });

  it("lien temporaire : présigné sur le compartiment, 7 jours au plus", async () => {
    const { s3, calls } = storage([]);
    const url = new URL(await s3.signedUrl(key, { expiresInSeconds: 300 }));
    expect(`${url.origin}${url.pathname}`).toBe(`${endpoint}/media/${key}`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    await expect(s3.signedUrl(key, { expiresInSeconds: 604801 })).rejects.toThrow();
    await expect(s3.signedUrl(key, { expiresInSeconds: 0 })).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe("STORAGE_ADAPTER", () => {
  const base = {
    APP_BASE_URL: "https://exemple.fr",
    COMPANY_REGISTRY_FR_URL: "https://recherche-entreprises.api.gouv.fr",
    COMPANY_REGISTRY_USER_AGENT: "service",
    GEOCODER_FR_URL: "https://data.geopf.fr/geocodage",
    GEOCODER_USER_AGENT: "service",
    NOTIFY_EMAIL_ADAPTER: "console",
    NOTIFY_SMS_ADAPTER: "console",
    NOTIFY_WHATSAPP_ADAPTER: "console",
    AI_ADAPTER: "fake",
  };

  it("désactivé par défaut : stockage en mémoire", () => {
    expect(integrationEnvSchema.parse(base).STORAGE_ADAPTER).toBe("memory");
    expect(integrationEnvSchema.parse({ ...base, STORAGE_ADAPTER: "" }).STORAGE_ADAPTER).toBe("memory");
  });

  const neon = {
    ...base,
    STORAGE_ADAPTER: "neon",
    NEON_STORAGE_ENDPOINT: "https://br-test-123.storage.c-2.eu-central-1.aws.neon.tech",
    NEON_STORAGE_REGION: "eu-central-1",
    NEON_STORAGE_BUCKET: "request-media",
    NEON_STORAGE_ACCESS_KEY_ID: "nak_live_x",
    NEON_STORAGE_SECRET_ACCESS_KEY: "nsk_live_x",
  };
  // Noms écrits par `neon deploy` dans .env.local.
  const aws = {
    AWS_ENDPOINT_URL_S3: "https://br-other-456.storage.c-9.eu-central-1.aws.neon.tech",
    AWS_REGION: "eu-west-3",
    AWS_ACCESS_KEY_ID: "aws_key",
    AWS_SECRET_ACCESS_KEY: "aws_secret",
  };

  it("« neon » : point d'accès, région et clés obligatoires ; le message nomme la variable attendue", () => {
    expect(integrationEnvSchema.safeParse(neon).success).toBe(true);
    for (const missing of ["NEON_STORAGE_ENDPOINT", "NEON_STORAGE_REGION", "NEON_STORAGE_ACCESS_KEY_ID", "NEON_STORAGE_SECRET_ACCESS_KEY"]) {
      const result = integrationEnvSchema.safeParse({ ...neon, [missing]: "" });
      expect(result.success, missing).toBe(false);
      expect(result.error?.issues[0]?.path, missing).toEqual([missing]);
      expect(result.error?.issues[0]?.message, missing).toMatch(new RegExp(`${missing} \\(ou AWS_`));
    }
    expect(integrationEnvSchema.safeParse({ ...neon, NEON_STORAGE_BUCKET: "Mon Compartiment" }).success).toBe(false);
  });

  it("« neon » : compartiment facultatif (paramètre media.storage_bucket par défaut)", () => {
    expect(integrationEnvSchema.safeParse({ ...neon, NEON_STORAGE_BUCKET: "" }).success).toBe(true);
  });

  it("« neon » : à défaut de NEON_STORAGE_*, les variables AWS_* de `neon deploy` suffisent", () => {
    const rest = Object.fromEntries(Object.entries(neon).filter(([name]) => !name.startsWith("NEON_STORAGE_") || name === "NEON_STORAGE_BUCKET"));
    const parsed = integrationEnvSchema.parse({ ...rest, ...aws });
    expect(resolveNeonStorage(parsed)).toEqual({
      values: { endpoint: aws.AWS_ENDPOINT_URL_S3, region: "eu-west-3", accessKeyId: "aws_key", secretAccessKey: "aws_secret" },
      missing: [],
    });
    expect(integrationEnvSchema.safeParse({ ...rest, ...aws, AWS_REGION: "Francfort" }).success).toBe(false);
  });

  it("« neon » : NEON_STORAGE_* est prioritaire, variable par variable", () => {
    const parsed = integrationEnvSchema.parse({ ...neon, ...aws, NEON_STORAGE_REGION: "" });
    expect(resolveNeonStorage(parsed).values).toEqual({
      endpoint: neon.NEON_STORAGE_ENDPOINT,
      region: "eu-west-3",
      accessKeyId: "nak_live_x",
      secretAccessKey: "nsk_live_x",
    });
  });
});
