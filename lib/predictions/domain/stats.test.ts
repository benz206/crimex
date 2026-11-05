import { describe, expect, test } from "bun:test";
import { computeStats } from "./stats";

describe("computeStats", () => {
  test("returns null when nothing has been evaluated", () => {
    expect(computeStats([{ predictedCount: 2, actualCount: null }])).toBeNull();
  });

  test("summarises evaluated predictions and ignores pending ones", () => {
    const stats = computeStats([
      { predictedCount: 2, actualCount: 3, score: 0.8 },
      { predictedCount: 0, actualCount: 1, score: 0.4 },
      { predictedCount: 1, actualCount: null, score: null },
    ]);
    expect(stats).toMatchObject({ total: 3, evaluatedCount: 2, mae: 1, hitRate: 0.5 });
    expect(stats?.avgScore).toBeCloseTo(0.6);
  });

  test("leaves avgScore null when predictions carry no score", () => {
    expect(computeStats([{ predictedCount: 1, actualCount: 1 }])?.avgScore).toBeNull();
  });
});
