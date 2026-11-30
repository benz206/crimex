import { afterEach, describe, expect, test } from "bun:test";
import { RateLimitedError } from "@/lib/errors";
import {
  assertAdmin,
  httpErrorResponse,
  optionalText,
  readJsonBody,
  requireCronSecret,
  requireInt,
  requireUuid,
} from "@/lib/http";
import { AppError, ForbiddenError, MarketClosedError } from "@/lib/markets/application/errors";
import { ValidationError } from "@/lib/predictions/application/errors";

const originalCronSecret = process.env.CRON_SECRET;
const originalAdminEmails = process.env.ADMIN_EMAILS;

afterEach(() => {
  process.env.CRON_SECRET = originalCronSecret;
  process.env.ADMIN_EMAILS = originalAdminEmails;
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

describe("rate limiting", () => {
  test("maps RateLimitedError to 429 with Retry-After and a plain message", async () => {
    const res = httpErrorResponse(new RateLimitedError(30));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(await res.json()).toEqual({
      error: "RATE_LIMITED",
      message: "You're doing that too often. Please wait a minute and try again.",
    });
  });
});

describe("input bounds", () => {
  const post = (body: string, headers: Record<string, string> = {}) =>
    new Request("http://internal/api/orders", { method: "POST", body, headers });

  async function statusOf(fn: () => unknown): Promise<number> {
    try {
      await fn();
      return 200;
    } catch (e) {
      return httpErrorResponse(e).status;
    }
  }

  test("readJsonBody accepts a small JSON object", async () => {
    expect(await readJsonBody(post('{"qty":1}'))).toEqual({ qty: 1 });
  });

  test("readJsonBody rejects oversized, malformed and non-object bodies with 400", async () => {
    expect(await statusOf(() => readJsonBody(post(JSON.stringify({ t: "x".repeat(20_000) }))))).toBe(400);
    expect(await statusOf(() => readJsonBody(post("{}", { "content-length": "999999" })))).toBe(400);
    expect(await statusOf(() => readJsonBody(post("{not json")))).toBe(400);
    expect(await statusOf(() => readJsonBody(post("[1,2]")))).toBe(400);
    expect(await statusOf(() => readJsonBody(post("null")))).toBe(400);
  });

  test("requireUuid rejects anything but a UUID", async () => {
    expect(requireUuid("0b5c2f9e-3d4a-4c1b-9e8f-1a2b3c4d5e6f", "id")).toBe("0b5c2f9e-3d4a-4c1b-9e8f-1a2b3c4d5e6f");
    expect(await statusOf(() => requireUuid("1 or 1=1", "id"))).toBe(400);
    expect(await statusOf(() => requireUuid(42, "id"))).toBe(400);
  });

  test("requireInt enforces integer range with the given code", async () => {
    expect(requireInt(50, 0, 100, "INVALID_PRICE")).toBe(50);
    for (const bad of [-1, 101, 50.5, NaN, "50", 1e300]) {
      const res = httpErrorResponse((() => {
        try {
          requireInt(bad, 0, 100, "INVALID_PRICE");
        } catch (e) {
          return e;
        }
      })());
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("INVALID_PRICE");
    }
  });

  test("optionalText caps length and ignores non-strings", async () => {
    expect(optionalText("hello", 10)).toBe("hello");
    expect(optionalText(7, 10)).toBeNull();
    expect(await statusOf(() => optionalText("x".repeat(11), 10))).toBe(400);
  });
});

describe("assertAdmin", () => {
  test("requires an allow-listed and confirmed email", () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    expect(() => assertAdmin({ email: "Admin@example.com", emailConfirmed: true })).not.toThrow();
    expect(() => assertAdmin({ email: "admin@example.com", emailConfirmed: false })).toThrow(AppError);
    expect(() => assertAdmin({ email: "someone@example.com", emailConfirmed: true })).toThrow(AppError);
    expect(() => assertAdmin({ email: null, emailConfirmed: true })).toThrow(AppError);
  });

  test("rejects a signed-in non-admin with 403", () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    let thrown: unknown;
    try {
      assertAdmin({ email: "someone@example.com", emailConfirmed: true });
    } catch (e) {
      thrown = e;
    }
    expect(httpErrorResponse(thrown).status).toBe(403);
  });
});
