import { describe, expect, test } from "bun:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseMarketRepo, SupabaseTradingRepo, SupabaseWalletRepo } from "./supabaseRepos";
import { AppError, ForbiddenError, InsufficientFundsError, InvalidMarketTypeError, MarketAlreadyResolvedError } from "../application/errors";
import { RateLimitedError } from "@/lib/errors";
import { httpErrorResponse } from "@/lib/http";

function clientReturningRpcError(error: { message: string; code?: string }) {
  return {
    rpc: async () => ({ data: null, error }),
  } as unknown as SupabaseClient;
}

describe("Supabase RPC error mapping", () => {
  test("maps a PostgREST error object to its AppError", async () => {
    const repo = new SupabaseWalletRepo(clientReturningRpcError({ message: "insufficient_funds", code: "P0001" }));
    await expect(repo.fund("user", 100)).rejects.toBeInstanceOf(InsufficientFundsError);
  });

  test("maps raw database codes to AppErrors with their own codes", async () => {
    const cases: [string, string][] = [
      ["daily_fund_cap_exceeded", "DAILY_FUND_CAP_EXCEEDED"],
      ["amount_exceeds_per_call_cap", "AMOUNT_EXCEEDS_PER_CALL_CAP"],
      ["invalid_price", "INVALID_PRICE"],
      ["invalid_qty", "INVALID_QTY"],
      ["invalid_amount", "INVALID_AMOUNT"],
      ["invalid_outcome", "INVALID_OUTCOME"],
      ["invalid_side", "INVALID_SIDE"],
      ["invalid_title", "INVALID_TITLE"],
      ["order_not_found", "ORDER_NOT_FOUND"],
      ["forbidden", "FORBIDDEN"],
    ];
    for (const [message, code] of cases) {
      const repo = new SupabaseWalletRepo(clientReturningRpcError({ message }));
      const err = await repo.fund("user", 100).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(code);
    }
  });

  test("maps an order on a parimutuel market to InvalidMarketTypeError", async () => {
    const repo = new SupabaseTradingRepo(clientReturningRpcError({ message: "invalid_market_type", code: "P0001" }));
    const input = { marketId: "m1", outcome: "YES" as const, side: "buy" as const, priceCents: 50, qty: 1 };
    await expect(repo.placeOrder("user", input)).rejects.toBeInstanceOf(InvalidMarketTypeError);
  });

  test("maps forbidden to ForbiddenError", async () => {
    const repo = new SupabaseWalletRepo(clientReturningRpcError({ message: "forbidden" }));
    await expect(repo.fund("user", 100)).rejects.toBeInstanceOf(ForbiddenError);
  });

  test("keeps the database message for unmapped errors", async () => {
    const repo = new SupabaseWalletRepo(clientReturningRpcError({ message: "connection reset" }));
    await expect(repo.fund("user", 100)).rejects.toThrow("connection reset");
  });
});

describe("rate limit and duplicate errors from database triggers", () => {
  test("maps rate_limited to RateLimitedError carrying the retry time", async () => {
    const repo = new SupabaseWalletRepo(
      clientReturningRpcError({ message: "rate_limited retry_after=125", code: "P0001" }),
    );
    const err = await repo.fund("user", 100).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitedError);
    expect((err as RateLimitedError).retryAfterSeconds).toBe(125);
    const res = httpErrorResponse(err);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("125");
    expect((await res.json()).message).toBe("You're doing that too often. Please wait 3 minutes and try again.");
  });

  test("maps duplicate_submission to a 409", async () => {
    const repo = new SupabaseWalletRepo(clientReturningRpcError({ message: "duplicate_submission" }));
    const err = await repo.fund("user", 100).catch((e: unknown) => e);
    expect((err as AppError).code).toBe("DUPLICATE_SUBMISSION");
    expect(httpErrorResponse(err).status).toBe(409);
  });
});

describe("SupabaseMarketRepo.create", () => {
  test("calls create_market_v1 with exactly its five parameters", async () => {
    let call: { fn: string; args: Record<string, unknown> } | null = null;
    const sb = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        call = { fn, args };
        return {
          data: { id: "m1", title: "t", status: "open", created_by: "u", created_at: "2026-11-30T00:00:00Z" },
          error: null,
        };
      },
    } as unknown as SupabaseClient;
    await new SupabaseMarketRepo(sb).create("u", { title: "t", marketType: "orderbook" });
    expect(call!.fn).toBe("create_market_v1");
    expect(Object.keys(call!.args).sort()).toEqual(["category", "close_time", "description", "open_time", "title"]);
  });
});

describe("SupabaseMarketRepo resolution", () => {
  function recordingClient() {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const sb = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        return { data: null, error: null };
      },
    } as unknown as SupabaseClient;
    return { sb, calls };
  }

  test("resolves order-book markets through the admin RPC", async () => {
    const { sb, calls } = recordingClient();
    await new SupabaseMarketRepo(sb).resolve("m1", "YES", "admin");
    expect(calls).toEqual([{ fn: "resolve_market_admin_v1", args: { p_market_id: "m1", p_outcome: "YES", p_resolved_by: "admin" } }]);
  });

  test("resolves parimutuel markets through the admin RPC", async () => {
    const { sb, calls } = recordingClient();
    await new SupabaseMarketRepo(sb).resolveParimutuel("m1", "NO", "admin");
    expect(calls).toEqual([{ fn: "resolve_parimutuel_admin_v1", args: { p_market_id: "m1", p_outcome: "NO", p_resolved_by: "admin" } }]);
  });

  test("maps a second resolution to MarketAlreadyResolvedError", async () => {
    const repo = new SupabaseMarketRepo(clientReturningRpcError({ message: "market_already_resolved", code: "P0001" }));
    await expect(repo.resolve("m1", "YES", "admin")).rejects.toBeInstanceOf(MarketAlreadyResolvedError);
  });
});
