import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * §9 — suppression d'une demande par la purge : photos et messages vocaux supprimés du stockage AVANT leurs lignes et
 * la demande ; une erreur du stockage ne supprime rien en base (fichiers jamais perdus de vue).
 */
const state = vi.hoisted(() => ({ log: [] as string[], media: [] as { id: string; storageKey: string }[], failStorage: false }));

vi.mock("@/lib/config", () => ({ getConfig: () => ({ getSetting: async () => 1 }) }));
vi.mock("@/lib/retention/garage-proofs", () => ({ purgeGarageProofs: async () => 0 }));
vi.mock("@/lib/storage/provider", () => ({
  getStorage: async () => ({
    delete: async (key: string) => {
      if (state.failStorage) throw new Error("stockage indisponible");
      state.log.push(`storage:${key}`);
    },
  }),
}));
vi.mock("@/lib/db/client", () => {
  const query = (result: () => unknown) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["from", "leftJoin", "where", "limit", "returning"]) chain[method] = () => chain;
    chain.then = (resolve: (value: unknown) => void) => resolve(result());
    return chain;
  };
  return {
    getDb: () => ({
      select: () => query(() => state.media),
      delete: (table: { [key: symbol]: string }) =>
        query(() => {
          state.log.push(`db:delete:${String(table[Symbol.for("drizzle:Name")])}`);
          return [];
        }),
    }),
  };
});

const { deleteRequests } = await import("@/lib/retention/purge");

beforeEach(() => {
  state.log = [];
  state.failStorage = false;
  state.media = [
    { id: "p", storageKey: "requests/r/photo/p" },
    { id: "a", storageKey: "requests/r/audio/a" },
  ];
});

describe("purge d'une demande", () => {
  it("fichiers d'abord, puis leurs lignes, puis la demande", async () => {
    await deleteRequests(["r"]);
    expect(state.log).toEqual(["storage:requests/r/photo/p", "storage:requests/r/audio/a", "db:delete:request_media", "db:delete:requests"]);
  });

  it("stockage en échec : rien n'est supprimé en base", async () => {
    state.failStorage = true;
    await expect(deleteRequests(["r"])).rejects.toThrow("stockage indisponible");
    expect(state.log).toEqual([]);
  });

  it("aucune demande : rien à faire", async () => {
    await deleteRequests([]);
    expect(state.log).toEqual([]);
  });
});
