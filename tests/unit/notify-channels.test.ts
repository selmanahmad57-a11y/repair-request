import { describe, expect, it } from "vitest";
import { createConsoleNotifier } from "@/lib/notify/adapters/console";
import { createOvhSmsSender, ovhSignature } from "@/lib/notify/adapters/ovh";
import { createMetaWhatsAppSender } from "@/lib/notify/adapters/whatsapp-meta";
import { disabledChannels, NOTIFICATION_TYPES, usableChannels, type ChannelSettings } from "@/lib/notify/channels";
import { withSmsSegmentLimit } from "@/lib/notify/sms-limit";
import { countSmsSegments } from "@/lib/notify/sms-segments";
import { readSeedData } from "@/scripts/seed/data";
import { settingSchemas } from "@/lib/config/settings";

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

describe("SMS — nombre de segments", () => {
  it("alphabet GSM : 160 caractères en un segment, puis 153 par segment", () => {
    expect(countSmsSegments("")).toEqual({ encoding: "gsm7", units: 0, segments: 0 });
    expect(countSmsSegments("a".repeat(160))).toEqual({ encoding: "gsm7", units: 160, segments: 1 });
    expect(countSmsSegments("a".repeat(161)).segments).toBe(2);
    expect(countSmsSegments("a".repeat(306)).segments).toBe(2);
    expect(countSmsSegments("a".repeat(307)).segments).toBe(3);
  });

  it("français courant (é è à ù) reste en GSM ; € et { } comptent double", () => {
    expect(countSmsSegments("Votre devis est prêt : 120 €, réparé à Angers").encoding).toBe("ucs2"); // « ê » n'est pas GSM
    expect(countSmsSegments("Votre devis est arrivé : 120 €, réparation à Angers")).toMatchObject({ encoding: "gsm7", units: 52 });
    expect(countSmsSegments("€".repeat(80)).segments).toBe(1);
    expect(countSmsSegments("€".repeat(81)).segments).toBe(2);
    // un caractère d'extension n'est jamais coupé : 152 « a » + « € » ne tient pas dans le premier segment de 153
    expect(countSmsSegments(`${"a".repeat(152)}€${"a".repeat(152)}`).segments).toBe(3);
  });

  it("arabe : UCS-2, 70 caractères en un segment, puis 67 par segment", () => {
    const arabic = "تم استلام عرض سعر جديد لسيارتك";
    expect(countSmsSegments(arabic)).toMatchObject({ encoding: "ucs2", units: arabic.length, segments: 1 });
    expect(countSmsSegments("ع".repeat(70)).segments).toBe(1);
    expect(countSmsSegments("ع".repeat(71)).segments).toBe(2);
    expect(countSmsSegments("ع".repeat(134)).segments).toBe(2);
    expect(countSmsSegments("ع".repeat(135)).segments).toBe(3);
  });

  it("un emoji compte pour deux unités et n'est pas coupé", () => {
    expect(countSmsSegments("🚗")).toEqual({ encoding: "ucs2", units: 2, segments: 1 });
    expect(countSmsSegments(`${"a".repeat(68)}🚗`).segments).toBe(1);
    // 134 unités, mais l'emoji ne peut pas être coupé entre deux segments de 67 : 3 segments, pas 2
    expect(countSmsSegments(`${"a".repeat(66)}🚗${"a".repeat(66)}`)).toMatchObject({ units: 134, segments: 3 });
  });

  it("plafond de segments : refus avant tout appel au fournisseur", async () => {
    const sent: string[] = [];
    const sender = withSmsSegmentLimit({ sendSms: async (m) => (sent.push(m.text), { providerMessageId: "1" }) }, async () => 2);
    await expect(sender.sendSms({ to: "+33612345678", text: "ع".repeat(135), language: "ar" })).rejects.toMatchObject({
      code: "too_many_segments",
      retryable: false,
    });
    await sender.sendSms({ to: "+33612345678", text: "ع".repeat(134), language: "ar" });
    expect(sent).toHaveLength(1);
  });
});

describe("canaux par type de notification", () => {
  const settings: ChannelSettings = {
    channels: NOTIFICATION_TYPES.reduce(
      (all, type) => ({ ...all, [type]: ["whatsapp", "sms", "email"] }),
      {} as ChannelSettings["channels"],
    ),
    whatsappTemplates: { "customer.new_quote": "customer_new_quote" },
  };

  it("ordre de préférence, limité à ce que le destinataire peut recevoir", () => {
    expect(usableChannels("customer.new_quote", { email: true, phone: true, whatsappOptIn: true }, settings)).toEqual(["whatsapp", "sms", "email"]);
    expect(usableChannels("customer.new_quote", { email: true, phone: true, whatsappOptIn: false }, settings)).toEqual(["sms", "email"]);
    expect(usableChannels("customer.new_quote", { email: true, phone: false, whatsappOptIn: true }, settings)).toEqual(["email"]);
    expect(usableChannels("customer.new_quote", { email: false, phone: false, whatsappOptIn: false }, settings)).toEqual([]);
  });

  it("canaux désactivés (NOTIFY_*_ADAPTER=disabled) : toujours sautés", () => {
    const reach = { email: true, phone: true, whatsappOptIn: true };
    expect(usableChannels("customer.new_quote", reach, { ...settings, disabled: ["whatsapp"] })).toEqual(["sms", "email"]);
    expect(usableChannels("customer.new_quote", reach, { ...settings, disabled: ["sms", "whatsapp"] })).toEqual(["email"]);
    expect(usableChannels("customer.new_quote", { ...reach, email: false }, { ...settings, disabled: ["sms", "whatsapp"] })).toEqual([]);
  });

  it("disabledChannels : l'e-mail n'est jamais désactivable", () => {
    expect(disabledChannels({ NOTIFY_SMS_ADAPTER: "disabled", NOTIFY_WHATSAPP_ADAPTER: "disabled" })).toEqual(["sms", "whatsapp"]);
    expect(disabledChannels({ NOTIFY_SMS_ADAPTER: "ovh", NOTIFY_WHATSAPP_ADAPTER: "disabled" })).toEqual(["whatsapp"]);
    expect(disabledChannels({ NOTIFY_SMS_ADAPTER: "console", NOTIFY_WHATSAPP_ADAPTER: "meta" })).toEqual([]);
  });

  it("sans modèle WhatsApp approuvé pour ce type, WhatsApp est sauté", () => {
    expect(usableChannels("customer.request_expired", { email: true, phone: true, whatsappOptIn: true }, settings)).toEqual(["sms", "email"]);
  });

  it("les valeurs par défaut couvrent chaque type, avec un modèle WhatsApp partout où WhatsApp est prévu", () => {
    const seed = new Map(readSeedData().settings.map((s) => [s.key, s.value]));
    const channels = settingSchemas["notify.channels"].parse(seed.get("notify.channels"));
    const templates = settingSchemas["notify.whatsapp_templates"].parse(seed.get("notify.whatsapp_templates"));
    for (const type of NOTIFICATION_TYPES) {
      expect(channels[type], type).toBeDefined();
      if (channels[type].includes("whatsapp")) expect(templates[type], type).toBeDefined();
    }
    expect(channels["garage.login_link"]).toEqual(["email"]);
    expect(() => settingSchemas["notify.channels"].parse({ ...channels, "garage.new_request": ["sms", "sms"] })).toThrow();
  });
});

describe("SMS — adaptateur OVHcloud", () => {
  const options = {
    apiUrl: "https://eu.api.ovh.com/1.0",
    applicationKey: "AK",
    applicationSecret: "AS",
    consumerKey: "CK",
    serviceName: "sms-ab12345-1",
    sender: "RepairReq",
    timeoutMs,
    now: () => 1_797_241_925_400,
  };
  const sms = { to: "+33612345678", text: "Votre devis est arrivé", language: "fr" };

  it("signature identique à celle du client officiel (python-ovh)", () => {
    expect(
      ovhSignature({ secret: "AS", consumerKey: "CK", method: "post", url: `${options.apiUrl}/sms/sms-ab12345-1/jobs`, body: '{"message":"x"}', timestamp: 1797241925 }),
    ).toBe("$1$34a492eec5bed35b76db096c1dfa1de2c6557050");
  });

  it("envoie le SMS signé, sans mention STOP (message non publicitaire)", async () => {
    const { fn, calls } = fakeFetch(200, { ids: [123456], validReceivers: [sms.to], invalidReceivers: [], totalCreditsRemoved: 1 });
    expect(await createOvhSmsSender({ ...options, fetch: fn }).sendSms(sms)).toEqual({ providerMessageId: "123456" });
    expect(calls[0]!.url).toBe("https://eu.api.ovh.com/1.0/sms/sms-ab12345-1/jobs");
    const headers = calls[0]!.init.headers as Record<string, string>;
    const body = calls[0]!.init.body as string;
    expect(JSON.parse(body)).toEqual({ message: sms.text, receivers: [sms.to], sender: "RepairReq", noStopClause: true, priority: "high", charset: "UTF-8" });
    expect(headers["X-Ovh-Application"]).toBe("AK");
    expect(headers["X-Ovh-Timestamp"]).toBe("1797241925");
    expect(headers["X-Ovh-Signature"]).toBe(
      ovhSignature({ secret: "AS", consumerKey: "CK", method: "POST", url: calls[0]!.url, body, timestamp: 1797241925 }),
    );
  });

  it("destinataire refusé par OVH ou erreur de l'API : erreur sans le numéro", async () => {
    const { fn } = fakeFetch(200, { ids: [], validReceivers: [], invalidReceivers: [sms.to] });
    const error = await createOvhSmsSender({ ...options, fetch: fn })
      .sendSms(sms)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ provider: "ovh", code: "invalid_recipient", retryable: false });
    expect(String(error)).not.toContain("612345678");
    const { fn: down } = fakeFetch(503, { message: "Service unavailable" });
    await expect(createOvhSmsSender({ ...options, fetch: down }).sendSms(sms)).rejects.toMatchObject({ status: 503, retryable: true });
  });
});

describe("WhatsApp — adaptateur Meta (API Cloud)", () => {
  const options = { apiUrl: "https://graph.facebook.com/v23.0", phoneNumberId: "106540352242922", accessToken: "EAAG", timeoutMs };
  const message = { to: "+33612345678", template: "customer_new_quote", language: "ar", parameters: ["Garage Dupont", "120 €"] };

  it("envoie un modèle avec ses paramètres et renvoie l'identifiant du message", async () => {
    const { fn, calls } = fakeFetch(200, { messaging_product: "whatsapp", messages: [{ id: "wamid.HBgL", message_status: "accepted" }] });
    expect(await createMetaWhatsAppSender({ ...options, fetch: fn }).sendWhatsApp(message)).toEqual({ providerMessageId: "wamid.HBgL" });
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v23.0/106540352242922/messages");
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer EAAG");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: message.to,
      type: "template",
      template: {
        name: "customer_new_quote",
        language: { code: "ar" },
        components: [{ type: "body", parameters: [{ type: "text", text: "Garage Dupont" }, { type: "text", text: "120 €" }] }],
      },
    });
  });

  it("erreur Meta : code repris, à retenter seulement si limite ou panne", async () => {
    const { fn } = fakeFetch(400, { error: { message: "Template name does not exist", code: 132001 } });
    await expect(createMetaWhatsAppSender({ ...options, fetch: fn }).sendWhatsApp(message)).rejects.toMatchObject({
      provider: "whatsapp",
      code: "132001",
      retryable: false,
    });
    const { fn: limited } = fakeFetch(429, { error: { code: 130429 } });
    await expect(createMetaWhatsAppSender({ ...options, fetch: limited }).sendWhatsApp(message)).rejects.toMatchObject({ retryable: true });
  });

  it("adaptateur console : numéro masqué, message écrit avec channel « whatsapp »", async () => {
    const lines: string[] = [];
    await createConsoleNotifier({ log: (line) => lines.push(line) }).sendWhatsApp(message);
    expect(lines.join("\n")).toContain("customer_new_quote (ar)");
    expect(lines.join("\n")).not.toContain("612345678");
  });
});
