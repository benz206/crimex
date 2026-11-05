import { afterEach, describe, expect, test } from "bun:test";
import { httpErrorResponse, requireCronSecret } from "@/lib/http";
import { AppError, ForbiddenError, MarketClosedError } from "@/lib/markets/application/errors";
import { ValidationError } from "@/lib/predictions/application/errors";

const originalCronSecret = process.env.CRON_SECRET;

afterEach(() => {
  process.env.CRON_SECRET = originalCronSecret;
});

describe("httpErrorResponse", () => {
  test("maps market errors to their status", async () => {
    const res = httpErrorResponse(new MarketClosedError());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "MARKET_CLOSED",
      message: "This market isn't open for bets or trades right now.",
    });
  });

  test("maps database cap and validation codes to their status and plain message", async () => {
    const cap = httpErrorResponse(new AppError("DAILY_FUND_CAP_EXCEEDED", "daily_fund_cap_exceeded"));
    expect(cap.status).toBe(409);
    expect((await cap.json()).message).toBe(
      "You've hit today's limit for adding play money. Try again tomorrow.",
    );
    expect(httpErrorResponse(new AppError("INVALID_PRICE", "invalid_price")).status).toBe(400);
    expect(httpErrorResponse(new ForbiddenError()).status).toBe(403);
  });

  test("hides developer messages on app errors", async () => {
    const res = httpErrorResponse(new ValidationError("amountCents must not exceed 100000"));
    expect((await res.json()).message).not.toContain("amountCents");
  });

  test("maps prediction errors to their status", () => {
    expect(httpErrorResponse(new ValidationError()).status).toBe(400);
  });

  test("maps non-app errors to a generic 500 and logs the original", async () => {
    const original = console.error;
    const logged: unknown[] = [];
    console.error = (...args: unknown[]) => {
      logged.push(...args);
    };
    try {
      const err = new Error("relation secret_table does not exist");
      const res = httpErrorResponse(err);
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error).toBe("INTERNAL");
      expect(body.message).not.toContain("secret_table");
      expect(logged).toContain(err);
    } finally {
      console.error = original;
    }
  });

  test("maps a rejected cron secret to 401", () => {
    process.env.CRON_SECRET = "expected-secret";
    const req = new Request("http://internal/api/cron/daily", {
      headers: { authorization: "Bearer wrong-secret" },
    });
    let caught: unknown;
    try {
      requireCronSecret(req);
    } catch (e) {
      caught = e;
    }
    expect(httpErrorResponse(caught).status).toBe(401);
  });
});
