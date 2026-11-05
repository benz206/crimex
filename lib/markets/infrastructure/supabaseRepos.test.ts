import { describe, expect, test } from "bun:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseWalletRepo } from "./supabaseRepos";
import { AppError, ForbiddenError, InsufficientFundsError } from "../application/errors";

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

  test("maps forbidden to ForbiddenError", async () => {
    const repo = new SupabaseWalletRepo(clientReturningRpcError({ message: "forbidden" }));
    await expect(repo.fund("user", 100)).rejects.toBeInstanceOf(ForbiddenError);
  });

  test("keeps the database message for unmapped errors", async () => {
    const repo = new SupabaseWalletRepo(clientReturningRpcError({ message: "connection reset" }));
    await expect(repo.fund("user", 100)).rejects.toThrow("connection reset");
  });
});
