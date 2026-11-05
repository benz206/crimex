import { describe, expect, test } from "bun:test";
import { forecastWindowsStartingAt } from "./windows";

const HOUR = 60 * 60 * 1000;
const at = (iso: string) => Date.parse(iso);

describe("forecastWindowsStartingAt", () => {
  test("opens a 4h and a 24h window at Toronto midnight (EST)", () => {
    expect(forecastWindowsStartingAt(at("2026-11-05T05:00:30Z"))).toEqual([
      { horizonHours: 4, windowStartMs: at("2026-11-05T05:00:00Z"), windowEndMs: at("2026-11-05T09:00:00Z") },
      { horizonHours: 24, windowStartMs: at("2026-11-05T05:00:00Z"), windowEndMs: at("2026-11-06T05:00:00Z") },
    ]);
  });

  test("opens only a 4h window at the other 4-hour boundaries", () => {
    expect(forecastWindowsStartingAt(at("2026-11-05T21:07:00Z"))).toEqual([
      { horizonHours: 4, windowStartMs: at("2026-11-05T21:00:00Z"), windowEndMs: at("2026-11-06T01:00:00Z") },
    ]);
  });

  test("opens nothing between boundaries", () => {
    expect(forecastWindowsStartingAt(at("2026-11-05T06:00:00Z"))).toEqual([]);
  });

  test("follows Toronto time across daylight saving (EDT midnight is 04:00Z)", () => {
    const windows = forecastWindowsStartingAt(at("2026-07-01T04:00:00Z"));
    expect(windows.map((w) => w.horizonHours)).toEqual([4, 24]);
    expect(windows[1]!.windowEndMs - windows[1]!.windowStartMs).toBe(24 * HOUR);
  });
});
