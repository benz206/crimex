import { formatTorontoRange } from "@/lib/time";

export function poissonTailGE(lambda: number, k: number): number {
  if (k <= 0) return 1;
  if (lambda <= 0) return 0;
  const kMax = Math.min(k, 200);
  let term = Math.exp(-lambda);
  let cdf = term;
  for (let i = 1; i < kMax; i++) {
    term *= lambda / i;
    cdf += term;
  }
  return Math.max(0, Math.min(1, 1 - cdf));
}

export function seedTerms(predictedRate: number) {
  const threshold = Math.max(1, Math.round(predictedRate));
  return { threshold, predictedProbability: poissonTailGE(predictedRate, threshold) };
}

export function buildMarketTitle(input: {
  threshold: number;
  city?: string;
  incidentType?: string;
  windowStartMs: number;
  windowEndMs: number;
}) {
  const typePart = input.incidentType?.trim() || "incident";
  const cityPart = input.city ? ` in ${input.city}` : "";
  return `Will ${input.threshold}+ ${typePart}${cityPart} occur ${formatTorontoRange(input.windowStartMs, input.windowEndMs)}?`;
}

export function buildMarketDescription(input: {
  expected: number;
  threshold: number;
  city?: string;
  incidentType?: string;
}) {
  return `Forecast: ${input.expected.toFixed(1)} incidents expected. Threshold: ${input.threshold}. Betting closes when the window starts.${input.city ? ` City: ${input.city}.` : ""}${input.incidentType ? ` Type: ${input.incidentType}.` : ""}`;
}
