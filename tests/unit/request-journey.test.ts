import { describe, expect, it } from "vitest";
import { settingSchemas } from "@/lib/config/settings";
import {
  canOpen,
  completedProgressSteps,
  nextStep,
  PROGRESS_STEPS,
  progressStepOf,
  normalizePhone,
  parseContact,
  parseCoordinates,
  parseGarageSelection,
  parseIssueSelection,
  requestIssues,
  roundCoordinate,
  type JourneyState,
} from "@/lib/requests/journey";

const draft: JourneyState = { status: "draft", issueCount: 0, hasLocation: false, selectedGarages: 0 };

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

const contactOptions = { nameMaxLength: 10, availabilityMaxLength: 20, callingCode: "33", channels: { sms: true, whatsapp: true } };

describe("F4 — étapes du parcours", () => {
  it("donne la prochaine étape à faire", () => {
    expect(nextStep(draft)).toBe("issues");
    expect(nextStep({ ...draft, issueCount: 1 })).toBe("location");
    expect(nextStep({ ...draft, issueCount: 1, hasLocation: true })).toBe("garages");
    expect(nextStep({ ...draft, issueCount: 1, hasLocation: true, selectedGarages: 2 })).toBe("contact");
    expect(nextStep({ ...draft, status: "sent" })).toBe("sent");
    expect(nextStep({ ...draft, status: "expired" })).toBe("sent");
  });

  it("n'ouvre une étape que si les précédentes sont faites", () => {
    const located = { ...draft, issueCount: 1, hasLocation: true };
    expect(canOpen("location", located)).toBe(true);
    expect(canOpen("garages", located)).toBe(true);
    expect(canOpen("contact", located)).toBe(false);
    expect(canOpen("location", draft)).toBe(false);
    expect(canOpen("garages", { ...located, status: "sent", selectedGarages: 1 })).toBe(false);
    expect(canOpen("sent", { ...located, status: "sent", selectedGarages: 1 })).toBe(true);
  });
});

describe("F1, F4 — « Étape n sur 4 »", () => {
  it("annonce quatre étapes : véhicule, pannes, garages (lieu compris), coordonnées", () => {
    expect(PROGRESS_STEPS).toEqual(["vehicle", "issues", "garages", "contact"]);
    expect(progressStepOf("vehicle")).toBe("vehicle");
    expect(progressStepOf("issues")).toBe("issues");
    expect(progressStepOf("location")).toBe("garages");
    expect(progressStepOf("garages")).toBe("garages");
    expect(progressStepOf("contact")).toBe("contact");
  });

  it("compte comme faites les étapes renseignées (le véhicule dès que la demande existe)", () => {
    expect(completedProgressSteps(draft)).toEqual(["vehicle"]);
    expect(completedProgressSteps({ ...draft, issueCount: 2, hasLocation: true })).toEqual(["vehicle", "issues"]);
    expect(completedProgressSteps({ ...draft, issueCount: 2, hasLocation: true, selectedGarages: 1 })).toEqual(["vehicle", "issues", "garages"]);
    expect(completedProgressSteps({ ...draft, status: "sent", issueCount: 1, hasLocation: true, selectedGarages: 1 })).toEqual([...PROGRESS_STEPS]);
  });
});

describe("F4 — pannes de la demande", () => {
  it("garde les entrées du catalogue puis les propositions confirmées, sans doublon", () => {
    expect(requestIssues(["item:a", "item:b"], { confirmedKeys: ["item:b", "symptom:c"] })).toEqual(["item:a", "item:b", "symptom:c"]);
  });

  it("une description analysée sans entrée du catalogue devient une panne « à préciser »", () => {
    expect(requestIssues([], { confirmedKeys: null })).toEqual([null]);
    expect(requestIssues([], null)).toEqual([]);
  });

  it("n'accepte que des clés connues, dans la limite", () => {
    const known = new Set(["item:brakes", "symptom:noise"]);
    expect(parseIssueSelection(["item:brakes", "item:brakes", "item:unknown", "symptom:noise"], known, 5)).toEqual({
      ok: true,
      keys: ["item:brakes", "symptom:noise"],
    });
    expect(parseIssueSelection(["item:unknown"], known, 5)).toEqual({ ok: false, error: "required" });
    expect(parseIssueSelection(["item:brakes", "symptom:noise"], known, 1)).toEqual({ ok: false, error: "tooMany" });
  });
});

describe("F4 — lieu", () => {
  it("arrondit la position", () => {
    expect(roundCoordinate(47.47361, 2)).toBe(47.47);
    expect(roundCoordinate(-0.55418, 2)).toBe(-0.55);
  });

  it("lit les coordonnées et refuse les valeurs hors bornes ou mal formées", () => {
    expect(parseCoordinates(form([["latitude", "47.47"], ["longitude", "-0.55"]]))).toEqual({ latitude: 47.47, longitude: -0.55 });
    expect(parseCoordinates(form([["latitude", "95"], ["longitude", "0"]]))).toBeNull();
    expect(parseCoordinates(form([["latitude", "1e3"], ["longitude", "0"]]))).toBeNull();
    expect(parseCoordinates(form([]))).toBeNull();
  });
});

describe("F4 — garages choisis", () => {
  it("ne garde que des garages proposés, dans la limite", () => {
    const proposed = new Set([1, 2, 3]);
    expect(parseGarageSelection(["1", "3", "3", "9", "x"], proposed, 3)).toEqual({ ok: true, ids: [1, 3] });
    expect(parseGarageSelection(["9"], proposed, 3)).toEqual({ ok: false, error: "required" });
    expect(parseGarageSelection(["1", "2", "3"], proposed, 2)).toEqual({ ok: false, error: "tooMany" });
  });
});

describe("F4 — coordonnées du client", () => {
  it("normalise le téléphone au format E.164", () => {
    expect(normalizePhone("06 12 34 56 78", "33")).toBe("+33612345678");
    expect(normalizePhone("+33 6.12.34.56.78", "33")).toBe("+33612345678");
    expect(normalizePhone("00351 912 345 678", "33")).toBe("+351912345678");
    expect(normalizePhone("612345678", "33")).toBeNull();
    expect(normalizePhone("06 12", "33")).toBeNull();
    expect(normalizePhone("abc", "33")).toBeNull();
  });

  it("accepte un e-mail ou un téléphone, WhatsApp seulement avec un téléphone", () => {
    const withEmail = parseContact(form([["name", "Ana"], ["email", "Ana@Example.org"], ["whatsapp", "on"], ["terms", "on"]]), contactOptions);
    expect(withEmail).toEqual({
      ok: true,
      value: { name: "Ana", email: "ana@example.org", phone: null, whatsappOptIn: false, availability: null },
    });
    const withPhone = parseContact(
      form([["name", "Ana"], ["phone", "06 12 34 56 78"], ["whatsapp", "on"], ["availability", "le soir"], ["terms", "on"]]),
      contactOptions,
    );
    expect(withPhone).toEqual({
      ok: true,
      value: { name: "Ana", email: null, phone: "+33612345678", whatsappOptIn: true, availability: "le soir" },
    });
  });

  it("SMS et WhatsApp désactivés : e-mail obligatoire, téléphone facultatif, pas d'accord WhatsApp", () => {
    const emailOnly = { ...contactOptions, channels: { sms: false, whatsapp: false } };
    expect(parseContact(form([["name", "Ana"], ["phone", "06 12 34 56 78"], ["terms", "on"]]), emailOnly)).toEqual({ ok: false, errors: { email: "required" } });
    expect(parseContact(form([["name", "Ana"], ["email", "ana@example.org"], ["phone", "06 12 34 56 78"], ["whatsapp", "on"], ["terms", "on"]]), emailOnly)).toEqual({
      ok: true,
      value: { name: "Ana", email: "ana@example.org", phone: "+33612345678", whatsappOptIn: false, availability: null },
    });
  });

  it("SMS actif, WhatsApp désactivé : téléphone seul accepté, accord WhatsApp ignoré", () => {
    const smsOnly = { ...contactOptions, channels: { sms: true, whatsapp: false } };
    expect(parseContact(form([["name", "Ana"], ["phone", "06 12 34 56 78"], ["whatsapp", "on"], ["terms", "on"]]), smsOnly)).toEqual({
      ok: true,
      value: { name: "Ana", email: null, phone: "+33612345678", whatsappOptIn: false, availability: null },
    });
  });

  it("signale chaque erreur", () => {
    expect(parseContact(form([]), contactOptions)).toEqual({ ok: false, errors: { name: "required", contact: "required", terms: "required" } });
    expect(
      parseContact(
        form([["name", "Un nom bien trop long"], ["email", "pas-un-email"], ["phone", "12"], ["availability", "x".repeat(21)], ["terms", "on"]]),
        contactOptions,
      ),
    ).toEqual({ ok: false, errors: { name: "tooLong", email: "invalid", phone: "invalid", availability: "tooLong" } });
  });
});

describe("F4 — paramètre phone.calling_code", () => {
  it("reste un texte même relu comme nombre depuis la colonne jsonb", () => {
    expect(settingSchemas["phone.calling_code"].parse(33)).toBe("33");
    expect(settingSchemas["phone.calling_code"].parse("351")).toBe("351");
    expect(settingSchemas["phone.calling_code"].safeParse("+33").success).toBe(false);
  });
});
