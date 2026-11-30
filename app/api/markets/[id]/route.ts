import { getMarketDetail } from "@/lib/markets/application/usecases/getMarketDetail";
import {
  SupabaseMarketRepo,
  SupabaseParimutuelRepo,
  SupabaseTradingRepo,
} from "@/lib/markets/infrastructure/supabaseRepos";
import { httpErrorResponse, requireUuid } from "@/lib/http";
import { getAnonServerClient } from "@/lib/supabase";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const sb = getAnonServerClient();
    const marketRepo = new SupabaseMarketRepo(sb);
    const tradingRepo = new SupabaseTradingRepo(sb);
    const parimutuelRepo = new SupabaseParimutuelRepo(sb);
    const res = await getMarketDetail(
      { marketRepo, tradingRepo, parimutuelRepo },
      { marketId: requireUuid(id, "marketId") },
    );
    return Response.json(res, {
      headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=10" },
    });
  } catch (e) {
    return httpErrorResponse(e);
  }
}
