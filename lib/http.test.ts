import { afterEach, describe, expect, test } from "bun:test";
import { httpErrorResponse, requireCronSecret } from "@/lib/http";
import { MarketClosedError } from "@/lib/markets/application/errors";
import { ValidationError } from "@/lib/predictions/application/errors";

const originalCronSecret = process.env.CRON_SECRET;

afterEach(() => {
  process.env.CRON_SECRET = originalCronSecret;
});

describe("httpErrorResponse", () => {
  test("maps market errors to their status", async () => {
    const res = httpErrorResponse(new MarketClosedError());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "MARKET_CLOSED", message: "Market is not open" });
  });

  test("maps prediction errors to their status", () => {
    expect(httpErrorResponse(new ValidationError()).status).toBe(400);
  });

  test("maps non-app errors to 500", () => {
    expect(httpErrorResponse(new Error("boom")).status).toBe(500);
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
