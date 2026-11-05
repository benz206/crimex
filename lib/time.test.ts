import { describe, expect, test } from "bun:test";
import { formatTorontoDateTime, formatTorontoRange } from "@/lib/time";

describe("formatTorontoDateTime", () => {
  test("formats a winter time in Toronto", () => {
    expect(formatTorontoDateTime(Date.UTC(2026, 10, 4, 19, 0))).toBe("Nov 4, 2:00 PM ET");
  });

  test("formats a summer time in Toronto", () => {
    expect(formatTorontoDateTime(Date.UTC(2026, 6, 4, 18, 5))).toBe("Jul 4, 2:05 PM ET");
  });

  test("handles midnight and noon", () => {
    expect(formatTorontoDateTime(Date.UTC(2026, 10, 4, 5, 0))).toBe("Nov 4, 12:00 AM ET");
    expect(formatTorontoDateTime(Date.UTC(2026, 10, 4, 17, 0))).toBe("Nov 4, 12:00 PM ET");
  });

  test("follows the spring-forward transition", () => {
    expect(formatTorontoDateTime(Date.UTC(2026, 2, 8, 6, 59))).toBe("Mar 8, 1:59 AM ET");
    expect(formatTorontoDateTime(Date.UTC(2026, 2, 8, 7, 0))).toBe("Mar 8, 3:00 AM ET");
  });

  test("follows the fall-back transition", () => {
    expect(formatTorontoDateTime(Date.UTC(2026, 10, 1, 5, 30))).toBe("Nov 1, 1:30 AM ET");
    expect(formatTorontoDateTime(Date.UTC(2026, 10, 1, 6, 30))).toBe("Nov 1, 1:30 AM ET");
    expect(formatTorontoDateTime(Date.UTC(2026, 10, 1, 7, 30))).toBe("Nov 1, 2:30 AM ET");
  });

  test("rejects non-finite input", () => {
    expect(() => formatTorontoDateTime(Number.NaN)).toThrow();
  });
});

describe("formatTorontoRange", () => {
  test("collapses a range within the same day and period", () => {
    expect(formatTorontoRange(Date.UTC(2026, 10, 4, 19, 0), Date.UTC(2026, 10, 4, 23, 0))).toBe(
      "Nov 4, 2:00–6:00 PM ET",
    );
  });

  test("shows both periods when AM/PM changes on the same day", () => {
    expect(formatTorontoRange(Date.UTC(2026, 10, 4, 15, 0), Date.UTC(2026, 10, 4, 19, 0))).toBe(
      "Nov 4, 10:00 AM – 2:00 PM ET",
    );
  });

  test("shows both dates when the range crosses midnight", () => {
    expect(formatTorontoRange(Date.UTC(2026, 10, 5, 3, 0), Date.UTC(2026, 10, 5, 7, 0))).toBe(
      "Nov 4, 10:00 PM – Nov 5, 2:00 AM ET",
    );
  });

  test("handles a range spanning the spring-forward transition", () => {
    expect(formatTorontoRange(Date.UTC(2026, 2, 8, 6, 30), Date.UTC(2026, 2, 8, 7, 30))).toBe(
      "Mar 8, 1:30–3:30 AM ET",
    );
  });
});
