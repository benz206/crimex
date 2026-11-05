import { describe, expect, test } from "bun:test";
import { formatCents } from "@/lib/money";

describe("formatCents", () => {
  test("formats cents as dollars with two decimals", () => {
    expect(formatCents(1234)).toBe("$12.34");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(100000)).toBe("$1000.00");
  });
});
