import { describe, expect, test } from "bun:test";
import { forecastWindowsStartingAt, leadWindowIssuedAt } from "./windows";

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

describe("leadWindowIssuedAt", () => {
  test("at Toronto noon (EST) issues tomorrow's midnight-to-midnight 24h window", () => {
    expect(leadWindowIssuedAt(at("2026-11-30T17:05:00Z"))).toEqual({
      horizonHours: 24,
      windowStartMs: at("2026-12-01T05:00:00Z"),
      windowEndMs: at("2026-12-02T05:00:00Z"),
    });
  });

  test("at Toronto noon (EDT) the gate fires at 16:00Z", () => {
    expect(leadWindowIssuedAt(at("2026-07-01T16:00:00Z"))?.windowStartMs).toBe(at("2026-07-02T04:00:00Z"));
    expect(leadWindowIssuedAt(at("2026-07-01T17:00:00Z"))).toBeNull();
  });

  test("is closed outside the Toronto noon hour", () => {
    expect(leadWindowIssuedAt(at("2026-11-30T16:59:59Z"))).toBeNull();
    expect(leadWindowIssuedAt(at("2026-11-30T18:00:00Z"))).toBeNull();
  });

  test("on the fall-back day it targets the same window the midnight cron opens", () => {
    const lead = leadWindowIssuedAt(at("2026-11-01T17:00:00Z"));
    expect(lead?.windowStartMs).toBe(at("2026-11-02T05:00:00Z"));
    expect(forecastWindowsStartingAt(lead!.windowStartMs).find((w) => w.horizonHours === 24)).toEqual(lead!);
  });

  test("on the spring-forward day it targets the same window the midnight cron opens", () => {
    const lead = leadWindowIssuedAt(at("2026-03-08T16:00:00Z"));
    expect(lead?.windowStartMs).toBe(at("2026-03-09T04:00:00Z"));
    expect(forecastWindowsStartingAt(lead!.windowStartMs).find((w) => w.horizonHours === 24)).toEqual(lead!);
  });
});
