import { placeOrder } from "@/lib/markets/application/usecases/placeOrder";
import { createAuthedSupabaseClient } from "@/lib/markets/infrastructure/supabaseAuthedClient";
import { SupabaseTradingRepo } from "@/lib/markets/infrastructure/supabaseRepos";
import { httpErrorResponse, optionalText, readJsonBody, requireBearerToken, requireInt, requireUuid } from "@/lib/http";

const MAX_ORDER_QTY = 100_000;

export async function POST(req: Request) {
  try {
    const token = requireBearerToken(req);
    const sb = createAuthedSupabaseClient(token);
    const tradingRepo = new SupabaseTradingRepo(sb);
    const b = await readJsonBody(req);
    const res = await placeOrder(
      { tradingRepo },
      { userId: "authed" },
      {
        clientOrderId: optionalText(b.clientOrderId, 100),
        marketId: requireUuid(b.marketId, "marketId"),
        outcome: b.outcome as "YES" | "NO",
        side: b.side as "buy" | "sell",
        priceCents: requireInt(b.priceCents, 0, 100, "INVALID_PRICE"),
        qty: requireInt(b.qty, 1, MAX_ORDER_QTY, "INVALID_QTY"),
      },
    );
    return Response.json(res, { status: 201 });
  } catch (e) {
    return httpErrorResponse(e);
  }
}
