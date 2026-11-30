import { describe, expect, test } from "bun:test";
import { formatIncidentDate } from "@/lib/incidentStyle";

describe("formatIncidentDate", () => {
  test("shows the time in Toronto regardless of the viewer's zone", () => {
    expect(formatIncidentDate(Date.UTC(2026, 0, 15, 17, 0))).toMatch(/12:00/);
    expect(formatIncidentDate(Date.UTC(2026, 6, 15, 17, 0))).toMatch(/1:00/);
  });

  test("returns an empty string for missing or invalid dates", () => {
    expect(formatIncidentDate(undefined)).toBe("");
    expect(formatIncidentDate(Number.NaN)).toBe("");
  });
});
