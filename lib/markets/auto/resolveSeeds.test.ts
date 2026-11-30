import { describe, expect, mock, spyOn, test } from "bun:test";
import { resolveSeeds, type PendingSeed, type SeedResolutionDeps } from "./resolveSeeds";

const seed = (id: string, threshold = 2): PendingSeed => ({
  id,
  marketId: `m-${id}`,
  incidentType: "THEFT UNDER",
  city: "OAKVILLE",
  threshold,
  windowStartMs: 0,
  windowEndMs: 1,
});

describe("resolveSeeds", () => {
  test("skips a seed whose count fails without resolving or marking it", async () => {
    const consoleError = spyOn(console, "error").mockImplementation(() => {});
    const resolveMarket = mock<SeedResolutionDeps["resolveMarket"]>(async () => {});
    const markResolved = mock<SeedResolutionDeps["markResolved"]>(async () => {});
    const result = await resolveSeeds(
      {
        countIncidents: async (s) => {
          if (s.id === "a") throw new Error("boom");
          return 3;
        },
        resolveMarket,
        markResolved,
      },
      [seed("a"), seed("b")],
    );
    consoleError.mockRestore();
    expect(resolveMarket.mock.calls).toEqual([["m-b", "YES"]]);
    expect(markResolved.mock.calls).toEqual([["b", 3]]);
    expect(result).toMatchObject({ attempted: 2, resolved: 1, skipped: 1 });
  });

  test("marks an already-resolved market but not one that failed to resolve", async () => {
    const markResolved = mock<SeedResolutionDeps["markResolved"]>(async () => {});
    const result = await resolveSeeds(
      {
        countIncidents: async () => 0,
        resolveMarket: async (marketId) => {
          throw new Error(marketId === "m-a" ? "market_already_resolved" : "deadlock");
        },
        markResolved,
      },
      [seed("a"), seed("b")],
    );
    expect(markResolved.mock.calls).toEqual([["a", 0]]);
    expect(result).toMatchObject({ resolved: 0, alreadyResolved: 1, skipped: 0 });
    expect(result.errors).toEqual(["seed=b: deadlock"]);
  });
});
