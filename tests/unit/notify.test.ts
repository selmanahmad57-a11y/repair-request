import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createConsoleNotifier } from "@/lib/notify/adapters/console";
import { createResendEmailSender } from "@/lib/notify/adapters/resend";
import { createTwilioSmsSender } from "@/lib/notify/adapters/twilio";
import { isE164, maskEmail, maskPhone } from "@/lib/notify/mask";
import { NotifyError } from "@/lib/notify/types";

const message = { to: "garage.dupont@exemple.fr", subject: "Connexion", text: "Lien : https://x/fr/garage/auth?token=abc", language: "fr" };

describe("notifications — adaptateur console", () => {
  it("affiche le message, destinataire masqué", async () => {
    const lines: string[] = [];
    await createConsoleNotifier({ log: (line) => lines.push(line) }).sendEmail(message);
    expect(lines.join("\n")).toContain("Lien : https://x/fr/garage/auth?token=abc");
    expect(lines.join("\n")).toContain("g***@exemple.fr");
    expect(lines.join("\n")).not.toContain("garage.dupont");
  });

  it("écrit aussi le message dans le dossier de boîte d'envoi (tests e2e)", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "outbox-"));
    try {
      await createConsoleNotifier({ outboxDir: dir, log: () => undefined }).sendEmail(message);
      const [file] = await readdir(dir);
      expect(JSON.parse(await readFile(path.join(dir, file!), "utf8"))).toEqual(message);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("masquage des adresses", () => {
    expect(maskEmail("a@b.fr")).toBe("a***@b.fr");
    expect(maskEmail("pas-une-adresse")).toBe("***");
  });
});

describe("notifications — SMS (adaptateur console) et masquage des numéros", () => {
  const sms = { to: "+33612345678", text: "Votre devis est prêt", language: "fr" };

  it("affiche le SMS, numéro masqué, et l'écrit dans la boîte d'envoi avec channel « sms »", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "outbox-"));
    const lines: string[] = [];
    try {
      await createConsoleNotifier({ outboxDir: dir, log: (line) => lines.push(line) }).sendSms(sms);
      expect(lines.join("\n")).toContain("+33*******78");
      expect(lines.join("\n")).not.toContain("612345678");
      const [file] = await readdir(dir);
      expect(JSON.parse(await readFile(path.join(dir, file!), "utf8"))).toEqual({ channel: "sms", ...sms });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("masque et valide les numéros", () => {
    expect(maskPhone("+33612345678")).toBe("+33*******78");
    expect(maskPhone("0612345678")).toBe("********78");
    expect(maskPhone("123")).toBe("***");
    expect(isE164("+33612345678")).toBe(true);
    expect(isE164("0612345678")).toBe(false);
    expect(isE164("+0612345678")).toBe(false);
  });
});

type FetchCall = { url: string; init: RequestInit };
function fakeFetch(status: number, body: unknown) {
  const calls: FetchCall[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { fn, calls };
}
const timeoutMs = async () => 1000;

describe("notifications — adaptateur Resend", () => {
  const options = { apiUrl: "https://api.resend.test", apiKey: "re_test", from: "Service <n@notif.exemple.fr>", userAgent: "exemple.fr", timeoutMs };

  it("envoie le message au bon format et renvoie l'identifiant", async () => {
    const { fn, calls } = fakeFetch(200, { id: "49a3999c" });
    const sender = createResendEmailSender({ ...options, fetch: fn });
    const result = await sender.sendEmail({ ...message, idempotencyKey: "login-42" });
    expect(result).toEqual({ providerMessageId: "49a3999c" });
    expect(calls[0]!.url).toBe("https://api.resend.test/emails");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test");
    expect(headers["Idempotency-Key"]).toBe("login-42");
    expect(headers["User-Agent"]).toBe("exemple.fr");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      from: options.from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      headers: { "Content-Language": "fr" },
    });
  });

  it("limite de débit : erreur à retenter, sans le destinataire dans le message d'erreur", async () => {
    const { fn } = fakeFetch(429, { name: "rate_limit_exceeded", message: "Too many requests" });
    const error = await createResendEmailSender({ ...options, fetch: fn })
      .sendEmail(message)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NotifyError);
    expect(error).toMatchObject({ provider: "resend", status: 429, code: "rate_limit_exceeded", retryable: true });
    expect(String(error)).not.toContain("garage.dupont");
  });

  it("erreur de validation : définitive ; panne réseau : à retenter", async () => {
    const { fn } = fakeFetch(422, { name: "validation_error" });
    await expect(createResendEmailSender({ ...options, fetch: fn }).sendEmail(message)).rejects.toMatchObject({ retryable: false });
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    await expect(createResendEmailSender({ ...options, fetch: down }).sendEmail(message)).rejects.toMatchObject({ code: "network", retryable: true });
  });
});

describe("notifications — adaptateur Twilio", () => {
  const options = {
    apiUrl: "https://api.dublin.ie1.twilio.test",
    accountSid: "AC00000000000000000000000000000000",
    apiKeySid: "SK00000000000000000000000000000000",
    apiKeySecret: "secret",
    sender: "RepairReq",
    timeoutMs,
  };
  const sms = { to: "+33612345678", text: "Votre devis est prêt", language: "fr" };

  it("envoie le SMS (formulaire To / From / Body, authentification par clé d'API)", async () => {
    const { fn, calls } = fakeFetch(201, { sid: "SM123", status: "queued" });
    expect(await createTwilioSmsSender({ ...options, fetch: fn }).sendSms(sms)).toEqual({ providerMessageId: "SM123" });
    expect(calls[0]!.url).toBe(`https://api.dublin.ie1.twilio.test/2010-04-01/Accounts/${options.accountSid}/Messages.json`);
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${Buffer.from(`${options.apiKeySid}:secret`).toString("base64")}`);
    const body = calls[0]!.init.body as URLSearchParams;
    expect(Object.fromEntries(body)).toEqual({ To: sms.to, From: "RepairReq", Body: sms.text });
  });

  it("refuse un numéro qui n'est pas au format international, sans appel", async () => {
    const { fn, calls } = fakeFetch(201, { sid: "SM123", status: "queued" });
    await expect(createTwilioSmsSender({ ...options, fetch: fn }).sendSms({ ...sms, to: "0612345678" })).rejects.toMatchObject({
      code: "invalid_recipient",
    });
    expect(calls).toHaveLength(0);
  });

  it("erreur Twilio : code repris, numéro absent du message d'erreur", async () => {
    const { fn } = fakeFetch(400, { code: 21211, message: "Invalid 'To' Phone Number: +336123XXXX", status: 400 });
    const error = await createTwilioSmsSender({ ...options, fetch: fn })
      .sendSms(sms)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ provider: "twilio", status: 400, code: "21211", retryable: false });
    expect(String(error)).not.toContain("612345678");
    const { fn: busy } = fakeFetch(503, {});
    await expect(createTwilioSmsSender({ ...options, fetch: busy }).sendSms(sms)).rejects.toMatchObject({ retryable: true });
  });
});
