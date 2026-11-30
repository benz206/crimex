import type {
  ActualIncident,
  PredictInput,
  PredictOutput,
  ModelState,
} from "../../domain/types";
import type { PredictionModelPort } from "../../application/ports";
import { average } from "./utils";

// ── Snapshot types ────────────────────────────────────────────────────────────

type CategoryMap = Record<string, number>; // label → encoded int id

type TrainedSnapshot = {
  format: "lightgbm-treedump-v1";
  feature_names: string[];
  categorical: {
    incident_type: CategoryMap;
    city: CategoryMap;
  };
  trees: unknown[];
  init_score: number;
  objective: string;
  horizons: number[];
};

function readSnapshot(state: ModelState | null): TrainedSnapshot | null {
  const raw = state?.["snapshot"];
  if (typeof raw !== "object" || raw === null) return null;
  if ((raw as Record<string, unknown>)["format"] !== "lightgbm-treedump-v1") return null;
  return raw as TrainedSnapshot;
}

// ── LightGBM tree-walking ─────────────────────────────────────────────────────

function evaluateTree(node: unknown, features: number[]): number {
  if (typeof node !== "object" || node === null) return 0;

  const n = node as Record<string, unknown>;

  // Leaf node: no split_feature present (or it is null/undefined)
  if (n["split_feature"] === undefined || n["split_feature"] === null) {
    return typeof n["leaf_value"] === "number" ? n["leaf_value"] : 0;
  }

  const featureIdx = n["split_feature"] as number;
  const threshold = n["threshold"] as number | string;
  const decisionType = n["decision_type"] as string | undefined;
  const featureValue = features[featureIdx] ?? 0;

  let goLeft: boolean;
  if (decisionType === "==") {
    // Categorical split: LightGBM dump encodes the left-side category set as
    // "v1||v2||..." (or a single integer as a degenerate fallback). Go left
    // iff the feature value (rounded toward zero, since cats are int ids) is
    // in the set. Unknown categories fall through to the right child, which
    // matches LightGBM's default behavior at inference time.
    let inSet: boolean;
    if (typeof threshold === "string") {
      const target = Math.trunc(featureValue);
      inSet = false;
      for (const part of threshold.split("||")) {
        if (Number(part) === target) {
          inSet = true;
          break;
        }
      }
    } else {
      inSet = Math.trunc(featureValue) === Number(threshold);
    }
    goLeft = inSet;
  } else {
    // Default: "<="
    goLeft = featureValue <= (threshold as number);
  }

  const child = goLeft ? n["left_child"] : n["right_child"];
  return evaluateTree(child, features);
}

function evaluateForest(trees: unknown[], features: number[]): number {
  let sum = 0;
  for (const tree of trees) {
    if (typeof tree !== "object" || tree === null) continue;
    const t = tree as Record<string, unknown>;
    sum += evaluateTree(t["tree_structure"], features);
  }
  return sum;
}

// ── Cyclical encoding helpers ─────────────────────────────────────────────────
// Value ranges must match the notebook encoder: dow 0..6, hour 0..23, month 1..12.

function cyclicalSin(value: number, period: number): number {
  return Math.sin((2 * Math.PI * value) / period);
}

function cyclicalCos(value: number, period: number): number {
  return Math.cos((2 * Math.PI * value) / period);
}

// ── Feature builder ───────────────────────────────────────────────────────────

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

const torontoFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  weekday: "short",
  hour: "numeric",
  month: "numeric",
  hourCycle: "h23",
});

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

function torontoCalendar(ms: number) {
  const parts = torontoFormat.formatToParts(new Date(ms));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return {
    dow: WEEKDAY_INDEX[get("weekday")] ?? 0,
    hour: Number(get("hour")) % 24,
    month: Number(get("month")) || 1,
  };
}

export type CountFeatures = { c4w: number; c8w: number; c24h: number; c7d: number };

export function countFeatures(incidentTimesMs: number[], anchorMs: number, cutoffMs = anchorMs): CountFeatures {
  const anchor = torontoCalendar(anchorMs);
  const counts: CountFeatures = { c4w: 0, c8w: 0, c24h: 0, c7d: 0 };
  for (const t of incidentTimesMs) {
    if (t >= cutoffMs || t < cutoffMs - 8 * WEEK_MS) continue;
    if (t >= cutoffMs - DAY_MS) counts.c24h++;
    if (t >= cutoffMs - 7 * DAY_MS) counts.c7d++;
    const local = torontoCalendar(t);
    if (local.dow !== anchor.dow || local.hour !== anchor.hour) continue;
    counts.c8w++;
    if (t >= cutoffMs - 4 * WEEK_MS) counts.c4w++;
  }
  return counts;
}

function buildFeatureVector(
  snapshot: TrainedSnapshot,
  incidentType: string,
  city: string,
  windowStartMs: number,
  counts: CountFeatures,
): number[] {
  const { dow, hour, month } = torontoCalendar(windowStartMs);

  // Categorical encoding: incident_type → type_id numeric, city → city_id numeric
  const typeId = snapshot.categorical.incident_type[incidentType] ?? -1;
  const cityId = snapshot.categorical.city[city] ?? -1;

  // Build numeric values for each feature_name in order
  const numericMap: Record<string, number> = {
    dow_sin: cyclicalSin(dow, 7),
    dow_cos: cyclicalCos(dow, 7),
    hour_sin: cyclicalSin(hour, 24),
    hour_cos: cyclicalCos(hour, 24),
    month_sin: cyclicalSin(month, 12),
    month_cos: cyclicalCos(month, 12),
    count_4w_same_dow_hour: counts.c4w,
    count_8w_same_dow_hour: counts.c8w,
    count_24h: counts.c24h,
    count_7d: counts.c7d,
    type_id: typeId,
    city_id: cityId,
  };

  return snapshot.feature_names.map((name) => numericMap[name] ?? 0);
}

type IncidentGroup = {
  incidentType: string;
  city: string;
  timesMs: number[];
  lats: number[];
  lngs: number[];
};

function groupIncidents(incidents: ActualIncident[]): IncidentGroup[] {
  const groups = new Map<string, IncidentGroup>();
  for (const inc of incidents) {
    const city = inc.city ?? "";
    const key = `${inc.incidentType}||${city}`;
    let g = groups.get(key);
    if (!g) {
      g = { incidentType: inc.incidentType, city, timesMs: [], lats: [], lngs: [] };
      groups.set(key, g);
    }
    g.timesMs.push(inc.dateMs);
    g.lats.push(inc.lat);
    g.lngs.push(inc.lng);
  }
  return [...groups.values()];
}

// ── TrainedModel class ────────────────────────────────────────────────────────

let _noSnapshotWarned = false;

export class TrainedModel implements PredictionModelPort {
  readonly id = "trained-v1";
  readonly trainable = false;
  readonly usesSnapshot = true;

  async predict(input: PredictInput): Promise<PredictOutput[]> {
    const snapshot = readSnapshot(input.state);

    if (snapshot === null) {
      if (!_noSnapshotWarned) {
        console.warn(
          "trained-v1 model has no snapshot — run the Kaggle notebook and upload.",
        );
        _noSnapshotWarned = true;
      }
      return [];
    }

    const results: PredictOutput[] = [];

    for (const g of groupIncidents(input.rawIncidents)) {
      if (!(g.incidentType in snapshot.categorical.incident_type)) continue;
      if (!(g.city in snapshot.categorical.city)) continue;

      const counts = countFeatures(g.timesMs, input.windowStartMs, input.issuedAtMs);
      const features = buildFeatureVector(
        snapshot,
        g.incidentType,
        g.city,
        input.windowStartMs,
        counts,
      );

      const rawScore =
        evaluateForest(snapshot.trees, features) + (snapshot.init_score ?? 0);

      // Poisson objective: link = exp(raw_score)
      const predictedRate = Math.max(0, Math.exp(rawScore));
      const predictedCount = Math.max(1, Math.round(predictedRate));

      const weeklyMean = counts.c8w / 8;
      const confidence =
        1 / (1 + Math.abs(rawScore - Math.log(weeklyMean + 1e-6)));

      results.push({
        incidentType: g.incidentType,
        city: g.city || null,
        predictedCount,
        predictedRate,
        confidence: Math.min(1, Math.max(0, confidence)),
        lat: average(g.lats),
        lng: average(g.lngs),
      });
    }

    return results;
  }
}
