import { afterEach, describe, expect, test } from "bun:test";
import { fetchJson } from "@/lib/fetchJson";

const realFetch = globalThis.fetch;

function stubFetch(impl: () => Promise<Response>) {
  globalThis.fetch = impl as unknown as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("fetchJson", () => {
  test("returns parsed data on success", async () => {
    stubFetch(async () => Response.json({ markets: [1] }));
    const r = await fetchJson<{ markets: number[] }>("/x");
    expect(r).toEqual({ ok: true, status: 200, data: { markets: [1] } });
  });

  test("uses the API's plain message on app errors", async () => {
    stubFetch(async () =>
      Response.json(
        { error: "INSUFFICIENT_FUNDS", message: "Not enough." },
        { status: 409 },
      ),
    );
    const r = await fetchJson("/x");
    expect(r).toEqual({ ok: false, status: 409, message: "Not enough." });
  });

  test("uses the rate limiter's error text on 429", async () => {
    stubFetch(async () =>
      Response.json(
        { error: "Too many requests. Try again in 30 seconds." },
        { status: 429, headers: { "Retry-After": "30" } },
      ),
    );
    const r = await fetchJson("/x");
    expect(r).toEqual({
      ok: false,
      status: 429,
      message: "Too many requests. Try again in 30 seconds.",
    });
  });

  test("never shows a bare error code on 429", async () => {
    stubFetch(async () =>
      Response.json(
        { error: "RATE_LIMITED" },
        { status: 429, headers: { "Retry-After": "30" } },
      ),
    );
    const r = await fetchJson("/x");
    expect(r).toEqual({
      ok: false,
      status: 429,
      message:
        "You're doing that too often. Please wait 30 seconds and try again.",
    });
  });

  test("falls back on a 429 without a body or Retry-After", async () => {
    stubFetch(async () => new Response("", { status: 429 }));
    const r = await fetchJson("/x");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/wait a moment/i);
  });

  test("uses the server message on a duplicate submission", async () => {
    stubFetch(async () =>
      Response.json(
        {
          error: "DUPLICATE_SUBMISSION",
          message: "We already got that a moment ago.",
        },
        { status: 409 },
      ),
    );
    const r = await fetchJson("/x");
    expect(r).toEqual({
      ok: false,
      status: 409,
      message: "We already got that a moment ago.",
    });
  });

  test("uses the fallback when the error body isn't JSON", async () => {
    stubFetch(async () => new Response("<html>oops</html>", { status: 500 }));
    const r = await fetchJson("/x", undefined, "Couldn't load markets.");
    expect(r).toEqual({
      ok: false,
      status: 500,
      message: "Couldn't load markets.",
    });
  });

  test("reports network failures instead of throwing", async () => {
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    const r = await fetchJson("/x");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(0);
  });

  test("rethrows aborts so callers can ignore them", async () => {
    stubFetch(async () => {
      throw new DOMException("aborted", "AbortError");
    });
    await expect(fetchJson("/x")).rejects.toThrow("aborted");
  });
});
