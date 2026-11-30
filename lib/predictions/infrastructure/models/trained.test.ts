import { describe, expect, test } from "bun:test";
import { countFeatures, TrainedModel } from "./trained";

const anchorMs = Date.parse("2026-11-04T19:00:00Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const incidentTimes = [
  anchorMs - HOUR,
  anchorMs,
  anchorMs - 2 * DAY,
  anchorMs - 7 * DAY + 30 * 60 * 1000,
  Date.parse("2026-10-14T18:10:00Z"),
  Date.parse("2026-09-30T18:20:00Z"),
  anchorMs - 9 * 7 * DAY,
];

describe("countFeatures", () => {
  test("matches the training notebook's semi-open windows and Toronto weekday/hour", () => {
    expect(countFeatures(incidentTimes, anchorMs)).toEqual({ c24h: 1, c7d: 3, c4w: 1, c8w: 2 });
  });

  test("with a lead cutoff counts only data before issue time but matches the window's weekday and hour", () => {
    const windowStartMs = Date.parse("2026-12-01T05:00:00Z");
    const issuedAtMs = windowStartMs - 12 * HOUR;
    const times = [
      issuedAtMs - HOUR,
      issuedAtMs + HOUR,
      issuedAtMs - 20 * HOUR,
      Date.parse("2026-11-24T05:30:00Z"),
      Date.parse("2026-10-20T04:10:00Z"),
    ];
    expect(countFeatures(times, windowStartMs, issuedAtMs)).toEqual({ c24h: 2, c7d: 3, c4w: 1, c8w: 2 });
  });
});

describe("TrainedModel.predict", () => {
  const snapshot = {
    format: "lightgbm-treedump-v1",
    feature_names: [
      "dow_sin",
      "dow_cos",
      "hour_sin",
      "hour_cos",
      "month_sin",
      "month_cos",
      "count_4w_same_dow_hour",
      "count_8w_same_dow_hour",
      "count_24h",
      "count_7d",
      "type_id",
      "city_id",
    ],
    categorical: { incident_type: { "THEFT UNDER": 0 }, city: { OAKVILLE: 0 } },
    trees: [
      {
        tree_structure: {
          split_feature: 9,
          threshold: 2.5,
          decision_type: "<=",
          left_child: { leaf_value: 0 },
          right_child: { leaf_value: Math.log(5) },
        },
      },
    ],
    init_score: 0,
    objective: "poisson",
    horizons: [4],
  };

  const incident = (dateMs: number, city = "OAKVILLE", incidentType = "THEFT UNDER") => ({
    incidentType,
    city,
    lat: 43.45,
    lng: -79.68,
    dateMs,
  });

  test("feeds raw counts to the trees, as training does", async () => {
    const outputs = await new TrainedModel().predict({
      horizonHours: 4,
      windowStartMs: anchorMs,
      windowEndMs: anchorMs + 4 * HOUR,
      rawIncidents: [incident(anchorMs - HOUR), incident(anchorMs - 2 * DAY), incident(anchorMs - 3 * DAY)],
      state: { snapshot },
    });
    expect(outputs).toHaveLength(1);
    expect(outputs[0]?.predictedRate).toBeCloseTo(5);
  });

  test("ignores incidents after issuedAtMs when forecasting with a lead", async () => {
    const rawIncidents = [incident(anchorMs - HOUR), incident(anchorMs - 2 * HOUR), incident(anchorMs - 3 * HOUR)];
    const input = { horizonHours: 4, windowStartMs: anchorMs, windowEndMs: anchorMs + 4 * HOUR, rawIncidents, state: { snapshot } };
    const atStart = await new TrainedModel().predict(input);
    const lead = await new TrainedModel().predict({ ...input, issuedAtMs: anchorMs - 12 * HOUR });
    expect(atStart[0]?.predictedRate).toBeCloseTo(5);
    expect(lead[0]?.predictedRate).toBeCloseTo(1);
  });

  test("skips groups the model was not trained on", async () => {
    const outputs = await new TrainedModel().predict({
      horizonHours: 4,
      windowStartMs: anchorMs,
      windowEndMs: anchorMs + 4 * HOUR,
      rawIncidents: [incident(anchorMs - HOUR, "ACTON"), incident(anchorMs - HOUR, "OAKVILLE", "ARSON")],
      state: { snapshot },
    });
    expect(outputs).toEqual([]);
  });

  test("returns nothing without a snapshot", async () => {
    const outputs = await new TrainedModel().predict({
      horizonHours: 4,
      windowStartMs: anchorMs,
      windowEndMs: anchorMs + 4 * HOUR,
      rawIncidents: [incident(anchorMs - HOUR)],
      state: null,
    });
    expect(outputs).toEqual([]);
  });
});
