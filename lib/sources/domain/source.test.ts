import { describe, expect, test } from "bun:test";
import { INCIDENT_TYPE_CHOICES } from "@/lib/incidentTypes";
import { halton } from "../halton";
import { categoryFor, normalizeFeature } from "./source";
import { scanWindowEndingAt } from "../application/ingestSource";

describe("normalizeFeature", () => {
  test("maps a Halton feature to a normalized incident", () => {
    expect(
      normalizeFeature(halton, {
        attributes: {
          OBJECTID: 42,
          DATE: 1762272000000,
          DESCRIPTION: " THEFT FROM AUTO",
          CITY: "OAKVILLE",
          CASE_NO: "2026-123456",
        },
        geometry: { x: -79.68, y: 43.45 },
      }),
    ).toEqual({
      sourceKey: "42",
      objectId: 42,
      dateMs: 1762272000000,
      area: "OAKVILLE",
      rawType: " THEFT FROM AUTO",
      caseNumber: "2026-123456",
      category: "theft_from_vehicle",
      lng: -79.68,
      lat: 43.45,
    });
  });

  test("keeps incidents without coordinates so they are not mistaken for removals", () => {
    const incident = normalizeFeature(halton, { attributes: { OBJECTID: 7, DATE: 1, DESCRIPTION: " ROBBERY" } });
    expect(incident).toMatchObject({ sourceKey: "7", lng: null, lat: null, category: "robbery" });
  });

  test("rejects features without a key or a date", () => {
    expect(normalizeFeature(halton, { attributes: { DATE: 1 } })).toBeNull();
    expect(normalizeFeature(halton, { attributes: { OBJECTID: 1, DATE: "2026-11-04" } })).toBeNull();
  });
});

describe("categoryFor", () => {
  test("every Halton incident type has a category", () => {
    for (const choice of INCIDENT_TYPE_CHOICES) {
      expect(categoryFor(halton, choice.value)).not.toBe("other");
    }
  });

  test("unknown types fall back to other", () => {
    expect(categoryFor(halton, "SOMETHING NEW")).toBe("other");
  });
});

describe("scanWindowEndingAt", () => {
  test("aligns both ends to whole seconds so ArcGIS and Postgres see the same window", () => {
    expect(scanWindowEndingAt(1_000_999, 2_500)).toEqual({ startMs: 997_000, endMs: 1_000_000 });
  });
});
