import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { garages } from "@/lib/db/schema";
import type { CompanyRecord } from "@/lib/company-registry/types";
import type { Eligibility } from "./eligibility";

export interface NewGarage {
  countryCode: string;
  registryId: string;
  name: string;
  email: string;
  language: string;
  termsVersion: string;
  /** Données du registre, ou null si le SIRET n'y figure pas (adresse saisie par le garage). */
  record: CompanyRecord | null;
  manualAddress?: { address: string; postalCode: string; city: string };
  eligibility: Eligibility;
}

export async function garageExists(countryCode: string, registryId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: garages.id })
    .from(garages)
    .where(and(eq(garages.countryCode, countryCode), eq(garages.registryId, registryId)))
    .limit(1);
  return rows.length > 0;
}

export async function findGarageByEmail(email: string) {
  const [row] = await getDb()
    .select({ id: garages.id, status: garages.status, language: garages.language })
    .from(garages)
    .where(eq(garages.email, email))
    .limit(1);
  return row ?? null;
}

/** Crée le garage avec le statut issu des contrôles automatiques. Renvoie son identifiant. */
export async function createGarage(input: NewGarage): Promise<number> {
  const { record, manualAddress } = input;
  const [row] = await getDb()
    .insert(garages)
    .values({
      countryCode: input.countryCode,
      registryId: input.registryId,
      name: input.name,
      legalName: record?.legalName ?? null,
      address: record?.address ?? manualAddress?.address ?? "",
      postalCode: record?.postalCode ?? manualAddress?.postalCode ?? null,
      city: record?.city ?? manualAddress?.city ?? null,
      latitude: record?.latitude ?? null,
      longitude: record?.longitude ?? null,
      activityCodes: record?.activityCodes ?? [],
      fromRegistry: record !== null,
      verifiedAt: record ? new Date() : null,
      status: input.eligibility.status,
      reviewReasons: input.eligibility.reasons,
      email: input.email,
      language: input.language,
      termsVersion: input.termsVersion,
      termsAcceptedAt: new Date(),
    })
    .returning({ id: garages.id });
  return row!.id;
}

export async function getGarage(id: number) {
  const [row] = await getDb()
    .select({
      id: garages.id,
      name: garages.name,
      registryId: garages.registryId,
      address: garages.address,
      status: garages.status,
      reviewReasons: garages.reviewReasons,
      email: garages.email,
    })
    .from(garages)
    .where(eq(garages.id, id))
    .limit(1);
  return row ?? null;
}
