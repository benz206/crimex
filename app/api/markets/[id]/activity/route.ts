import { httpErrorResponse, requireUuid } from "@/lib/http";
import { getAnonServerClient } from "@/lib/supabase";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const id = requireUuid((await params).id, "marketId");
    const sb = getAnonServerClient();
    const [tradesResult, betsResult] = await Promise.all([
      sb
        .from("trades")
        .select("id,outcome,price_cents,qty,created_at")
        .eq("market_id", id)
        .order("created_at", { ascending: false })
        .limit(20),
      sb
        .from("parimutuel_bets")
        .select("id,outcome,amount_cents,created_at")
        .eq("market_id", id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (tradesResult.error) throw tradesResult.error;
    if (betsResult.error) throw betsResult.error;

    const trades = (tradesResult.data ?? []).map((t) => ({
      ...t,
      maker_user_id: null,
      taker_user_id: null,
    }));
    const bets = (betsResult.data ?? []).map((b) => ({ ...b, user_id: null }));
    return Response.json(
      { trades, bets },
      { headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=10" } },
    );
  } catch (e) {
    return httpErrorResponse(e);
  }
}
