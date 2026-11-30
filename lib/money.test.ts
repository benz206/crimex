import { describe, expect, test } from "bun:test";
import { dollarsToCents, formatCents } from "@/lib/money";

describe("formatCents", () => {
  test("formats cents as dollars with two decimals", () => {
    expect(formatCents(1234)).toBe("$12.34");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(100000)).toBe("$1000.00");
  });
});

describe("dollarsToCents", () => {
  test("converts a dollar string to whole cents", () => {
    expect(dollarsToCents("12.34")).toBe(1234);
    expect(dollarsToCents(" 10 ")).toBe(1000);
    expect(dollarsToCents("0.005")).toBe(1);
  });

  test("rejects empty, zero, negative and non-numeric input", () => {
    expect(dollarsToCents("")).toBeNaN();
    expect(dollarsToCents("0")).toBeNaN();
    expect(dollarsToCents("-5")).toBeNaN();
    expect(dollarsToCents("ten")).toBeNaN();
  });
});
