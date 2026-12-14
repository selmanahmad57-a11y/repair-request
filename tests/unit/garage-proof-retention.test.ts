import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * §9, F9 — purge des justificatifs et suppression d'un garage : chaque fichier stocké est supprimé AVANT sa ligne en
 * base (une erreur du stockage ne laisse jamais de fichier sans ligne pour le retrouver). Base, configuration et
 * stockage remplacés par des faux qui consignent l'ordre des opérations.
 */
const state = vi.hoisted(() => ({
  log: [] as string[],
  rows: [] as { id: string; storageKey: string }[],
  failStorage: false,
}));

vi.mock("@/lib/config", () => ({
  getConfig: () => ({
    getSetting: async (key: string) => ({ "retention.garage_proof_days_after_review": 90, "retention.purge_batch_size": 500 })[key],
  }),
}));
vi.mock("@/lib/storage/provider", () => ({
  getStorage: async () => ({
    delete: async (key: string) => {
      if (state.failStorage) throw new Error("stockage indisponible");
      state.log.push(`storage:${key}`);
    },
  }),
}));
vi.mock("@/lib/db/client", () => {
  /** Requête factice « thenable » : chaque méthode renvoie la chaîne ; l'attente rend les lignes préparées. */
  const query = (result: () => unknown) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["from", "leftJoin", "where", "limit", "returning"]) chain[method] = () => chain;
    chain.then = (resolve: (value: unknown) => void) => resolve(result());
    return chain;
  };
  return {
    getDb: () => ({
      select: () => query(() => state.rows),
      delete: () =>
        query(() => {
          state.log.push("db:delete");
          return [{ id: 1 }];
        }),
    }),
  };
});

const { deleteGarage, purgeGarageProofs } = await import("@/lib/retention/garage-proofs");

beforeEach(() => {
  state.log = [];
  state.failStorage = false;
  state.rows = [
    { id: "a", storageKey: "garages/1/proof/a" },
    { id: "b", storageKey: "garages/1/proof/b" },
  ];
});

describe("conservation des justificatifs des garages", () => {
  it("purge : fichiers supprimés du stockage, puis les lignes", async () => {
    expect(await purgeGarageProofs()).toBe(2);
    expect(state.log).toEqual(["storage:garages/1/proof/a", "storage:garages/1/proof/b", "db:delete"]);
  });

  it("purge sans justificatif expiré : rien n'est supprimé", async () => {
    state.rows = [];
    expect(await purgeGarageProofs()).toBe(0);
    expect(state.log).toEqual([]);
  });

  it("suppression d'un garage : ses fichiers d'abord, puis ses justificatifs et le garage", async () => {
    expect(await deleteGarage(1)).toBe(true);
    expect(state.log).toEqual(["storage:garages/1/proof/a", "storage:garages/1/proof/b", "db:delete", "db:delete"]);
  });

  it("stockage en échec : rien n'est supprimé en base (opération à relancer)", async () => {
    state.failStorage = true;
    await expect(deleteGarage(1)).rejects.toThrow("stockage indisponible");
    expect(state.log).toEqual([]);
  });
});
