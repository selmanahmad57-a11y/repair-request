import { describe, expect, it } from "vitest";
import type { ChannelSettings } from "@/lib/notify/channels";
import { deliver, type DeliveryAttempt, type RenderedNotification } from "@/lib/notify/deliver";
import { NotifyError, type Notifier } from "@/lib/notify/types";

const settings = {
  channels: { "customer.request_sent": ["whatsapp", "email", "sms"] },
  whatsappTemplates: { "customer.request_sent": "request_sent" },
} as unknown as ChannelSettings;

const rendered: RenderedNotification = {
  email: { subject: "Sujet", text: "Texte", language: "fr" },
  sms: { text: "SMS", language: "fr" },
  whatsapp: { template: "request_sent", language: "fr", parameters: ["a"] },
};

function notifier(failing: string[] = []) {
  const sent: string[] = [];
  const attempt = (channel: string) => {
    if (failing.includes(channel)) return Promise.reject(new NotifyError("fake", 503, "unavailable", true));
    sent.push(channel);
    return Promise.resolve({ providerMessageId: `${channel}-1` });
  };
  const fake: Notifier = {
    sendEmail: () => attempt("email"),
    sendSms: () => attempt("sms"),
    sendWhatsApp: () => attempt("whatsapp"),
  };
  return { fake, sent };
}

async function run(target: Parameters<typeof deliver>[1], failing: string[] = [], message = rendered) {
  const { fake, sent } = notifier(failing);
  const log: DeliveryAttempt[] = [];
  const channel = await deliver("customer.request_sent", target, message, {
    notifier: fake,
    settings,
    log: async (entry) => {
      log.push(entry);
    },
  });
  return { channel, sent, log };
}

const everything = { email: "a@example.org", phone: "+33612345678", whatsappOptIn: true };

describe("F7 — envoi avec bascule", () => {
  it("envoie sur le premier canal joignable et journalise l'envoi", async () => {
    const { channel, sent, log } = await run(everything);
    expect(channel).toBe("whatsapp");
    expect(sent).toEqual(["whatsapp"]);
    expect(log).toEqual([{ channel: "whatsapp", status: "sent", providerMessageId: "whatsapp-1", errorCode: null }]);
  });

  it("bascule sur le canal suivant si l'envoi échoue, avec un code d'erreur sans donnée personnelle", async () => {
    const { channel, log } = await run(everything, ["whatsapp", "email"]);
    expect(channel).toBe("sms");
    expect(log.map((entry) => [entry.channel, entry.status, entry.errorCode])).toEqual([
      ["whatsapp", "failed", "fake:unavailable"],
      ["email", "failed", "fake:unavailable"],
      ["sms", "sent", null],
    ]);
  });

  it("saute WhatsApp sans accord ou sans modèle rédigé", async () => {
    expect((await run({ ...everything, whatsappOptIn: false })).channel).toBe("email");
    expect((await run(everything, [], { ...rendered, whatsapp: null })).channel).toBe("email");
  });

  it("journalise « injoignable » quand aucun canal n'est possible, et null si tout échoue", async () => {
    const nobody = await run({ email: null, phone: null, whatsappOptIn: false });
    expect(nobody.channel).toBeNull();
    expect(nobody.log).toEqual([{ channel: null, status: "skipped", providerMessageId: null, errorCode: "unreachable" }]);
    const allFail = await run({ email: "a@example.org", phone: null, whatsappOptIn: false }, ["email"]);
    expect(allFail.channel).toBeNull();
    expect(allFail.log).toHaveLength(1);
  });
});
