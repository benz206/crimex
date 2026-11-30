import type { Prediction } from "./types";

type EvaluatablePrediction = Pick<Prediction, "predictedCount" | "actualCount"> &
  Partial<Pick<Prediction, "score">>;

export function computeStats(predictions: EvaluatablePrediction[]) {
  const evaluated = predictions.filter((p) => p.actualCount != null);
  if (evaluated.length === 0) return null;

  let totalAbsError = 0;
  let hits = 0;
  let scoreSum = 0;
  let scored = 0;
  for (const p of evaluated) {
    const actual = p.actualCount!;
    totalAbsError += Math.abs(p.predictedCount - actual);
    if (p.predictedCount > 0 && actual > 0) hits++;
    if (p.score != null) {
      scoreSum += p.score;
      scored++;
    }
  }

  return {
    total: predictions.length,
    evaluatedCount: evaluated.length,
    mae: totalAbsError / evaluated.length,
    hitRate: hits / evaluated.length,
    avgScore: scored > 0 ? scoreSum / scored : null,
  };
}
