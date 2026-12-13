import { describe, expect, it } from "vitest";
import { normalizeText } from "@/lib/text/normalize";

describe("normalizeText", () => {
  it("retire casse, accents et ponctuation", () => {
    expect(normalizeText("  Pédale de FREIN — molle ! ")).toBe("pedale de frein molle");
    expect(normalizeText("Embraiagem / transmissão")).toBe("embraiagem transmissao");
  });
  it("recolle les élisions (apostrophes droites et typographiques)", () => {
    expect(normalizeText("Collecteur d'admission")).toBe("collecteur dadmission");
    expect(normalizeText("pipe d’admission")).toBe("pipe dadmission");
  });
  it("ne convertit pas les chiffres romains (« 12 V » reste « 12 v »)", () => {
    expect(normalizeText("Batterie 12 V")).toBe("batterie 12 v");
  });
  it("unifie les variantes de lettres arabes et retire les voyelles brèves", () => {
    expect(normalizeText("إطارات")).toBe(normalizeText("اطارات"));
    expect(normalizeText("بطارية")).toBe("بطاريه");
    expect(normalizeText("مُكَيِّف")).toBe("مكيف");
    expect(normalizeText("كهربائى")).toBe(normalizeText("كهربائي"));
  });
  it("retire l'article arabe « ال » en début de mot", () => {
    expect(normalizeText("الفرامل")).toBe("فرامل");
    expect(normalizeText("تيل الفرامل الأمامي")).toBe("تيل فرامل امامي");
    expect(normalizeText("ال")).toBe("ال");
  });
});
