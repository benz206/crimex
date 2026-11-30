export type PendingSeed = {
  id: string;
  marketId: string;
  incidentType: string;
  city: string;
  threshold: number;
  windowStartMs: number;
  windowEndMs: number;
};

export type SeedResolutionDeps = {
  countIncidents(seed: PendingSeed): Promise<number>;
  resolveMarket(marketId: string, outcome: "YES" | "NO"): Promise<void>;
  markResolved(seedId: string, actualCount: number): Promise<void>;
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function resolveSeeds(deps: SeedResolutionDeps, seeds: PendingSeed[]) {
  let resolved = 0;
  let alreadyResolved = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const seed of seeds) {
    let actualCount: number;
    try {
      actualCount = await deps.countIncidents(seed);
    } catch (e) {
      console.error(`[resolve-admin] count failed for seed=${seed.id}, leaving it for the next run`, e);
      errors.push(`seed=${seed.id} count: ${message(e)}`);
      skipped++;
      continue;
    }

    try {
      await deps.resolveMarket(seed.marketId, actualCount >= seed.threshold ? "YES" : "NO");
      resolved++;
    } catch (e) {
      if (!message(e).includes("market_already_resolved")) {
        errors.push(`seed=${seed.id}: ${message(e)}`);
        continue;
      }
      alreadyResolved++;
    }

    try {
      await deps.markResolved(seed.id, actualCount);
    } catch (e) {
      errors.push(`seed=${seed.id} update: ${message(e)}`);
    }
  }

  return { attempted: seeds.length, resolved, alreadyResolved, skipped, errors };
}
