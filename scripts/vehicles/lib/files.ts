import path from "node:path";
import { z } from "zod";
import { ENERGIES } from "./transform";

export const SNAPSHOT_FILE = path.join(import.meta.dirname, "..", "snapshot.json");

const sourceSchema = z.object({
  name: z.string().min(1),
  license: z.string().min(1),
  licenseUrl: z.url(),
  url: z.url(),
});

export const configSchema = z.object({
  minYear: z.number().int(),
  wikidata: z.object({
    sparqlEndpoint: z.url(),
    userAgent: z.string().min(1),
    delayMs: z.number().int().nonnegative(),
    maxRetries: z.number().int().positive(),
    source: sourceSchema,
  }),
  ademe: z.object({
    csvUrl: z.url(),
    metadataUrl: z.url(),
    source: sourceSchema,
    energyMap: z.record(z.string(), z.enum(ENERGIES)),
  }),
});

export const curationSchema = z.object({
  excludeNamePatterns: z.array(
    z.string().refine((pattern) => {
      try {
        new RegExp(pattern, "iu");
        return true;
      } catch {
        return false;
      }
    }, "expression régulière invalide"),
  ),
  excludeByBrand: z.record(z.string(), z.array(z.string())),
});

export const brandsFileSchema = z.object({
  brands: z
    .array(
      z.object({
        key: z.string().regex(/^[a-z0-9-]+$/),
        name: z.string().min(1),
        rank: z.number().int().positive(),
        rankSource: z.string().min(1),
        wikidataIds: z.array(z.string().regex(/^Q\d+$/)).min(1),
        ademeNames: z.array(z.string()),
      }),
    )
    .min(1),
});

const year = z.number().int().nullable();
const variantSchema = z.object({
  externalId: z.string().min(1),
  label: z.string().min(1),
  energy: z.enum(ENERGIES),
  displacementCc: z.number().int().nullable(),
  powerKw: z.number().int().nullable(),
});

export const snapshotSchema = z.object({
  retrievedAt: z.iso.datetime(),
  minYear: z.number().int(),
  energies: z.array(z.enum(ENERGIES)),
  sources: z.object({
    wikidata: sourceSchema.extend({ sourceUpdatedAt: z.string().nullable() }),
    ademe: sourceSchema.extend({ sourceUpdatedAt: z.string().nullable() }),
  }),
  makes: z.array(
    z.object({
      key: z.string().min(1),
      name: z.string().min(1),
      sortOrder: z.number().int(),
      models: z.array(
        z.object({
          externalId: z.string().min(1),
          source: z.enum(["wikidata", "ademe"]),
          name: z.string().min(1),
          yearStart: year,
          yearEnd: year,
          generations: z.array(
            z.object({
              externalId: z.string().min(1),
              name: z.string().min(1),
              yearStart: year,
              yearEnd: year,
              variants: z.array(variantSchema),
            }),
          ),
          variants: z.array(variantSchema),
        }),
      ),
    }),
  ),
});

export type Snapshot = z.infer<typeof snapshotSchema>;
