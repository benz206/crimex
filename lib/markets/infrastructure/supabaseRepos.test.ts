import { describe, expect, test } from "bun:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseWalletRepo } from "./supabaseRepos";
import { InsufficientFundsError } from "../application/errors";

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

  test("keeps the database message for unmapped errors", async () => {
    const repo = new SupabaseWalletRepo(clientReturningRpcError({ message: "daily_fund_cap_exceeded" }));
    await expect(repo.fund("user", 100)).rejects.toThrow("daily_fund_cap_exceeded");
  });
});
