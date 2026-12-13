import { describe, expect, it } from "vitest";
import { findHardcodedValues } from "@/scripts/lib/hardcode";

const kinds = (code: string, file = "x.ts") => findHardcodedValues(file, code).map((f) => f.kind);

describe("findHardcodedValues", () => {
  it("signale un délai ou un plafond numérique", () => {
    expect(kinds("const expiry = 48 * 3600;")).toEqual(["number", "number"]);
  });

  it("accepte 0, 1 et les codes HTTP dans un statut", () => {
    expect(kinds("const a = [0, 1]; return Response.json({}, { status: 404 }); res.status(500);")).toEqual([]);
  });

  it("signale une URL", () => {
    expect(kinds('const api = "https://example.org/v1";')).toEqual(["url"]);
  });

  it("signale un code de monnaie", () => {
    expect(kinds('const currency = "EUR";')).toEqual(["currency"]);
  });

  it("signale une valeur avec unité métier dans un texte", () => {
    expect(kinds('const label = "TVA 20 %";')).toEqual(["unit"]);
    expect(kinds('const d = "48h";')).toEqual(["unit"]);
  });

  it("ignore les imports et les types littéraux", () => {
    expect(kinds('import x from "./v2"; type Two = 2;')).toEqual([]);
  });

  it("respecte l'exception justifiée", () => {
    expect(kinds("const ratio = 100; // hardcode-ok: conversion en pourcentage")).toEqual([]);
  });

  it("analyse le JSX", () => {
    expect(kinds("const el = <p>Prix : 99 €</p>;", "x.tsx")).toEqual(["unit"]);
  });
});
