import { describe, expect, test } from "bun:test";
import { poissonTailGE, seedTerms } from "./marketSeed";

describe("seedTerms", () => {
  test("prices the threshold with the unrounded rate", () => {
    const { threshold, predictedProbability } = seedTerms(2.6);
    expect(threshold).toBe(3);
    expect(predictedProbability).toBeCloseTo(1 - Math.exp(-2.6) * (1 + 2.6 + 2.6 ** 2 / 2));
    expect(predictedProbability).not.toBeCloseTo(poissonTailGE(3, 3));
  });

  test("keeps a threshold of at least one for low rates", () => {
    const { threshold, predictedProbability } = seedTerms(0.3);
    expect(threshold).toBe(1);
    expect(predictedProbability).toBeCloseTo(1 - Math.exp(-0.3));
  });
});
