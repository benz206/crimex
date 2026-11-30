import { resolveMarket } from "@/lib/markets/application/usecases/resolveMarket";
import { createAuthedSupabaseClient } from "@/lib/markets/infrastructure/supabaseAuthedClient";
import { SupabaseMarketRepo } from "@/lib/markets/infrastructure/supabaseRepos";
import { assertAdmin, httpErrorResponse, readJsonBody, requireBearerToken, requireSupabaseUser, requireUuid } from "@/lib/http";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const token = requireBearerToken(req);
    const user = await requireSupabaseUser(req);
    assertAdmin(user);
    const sb = createAuthedSupabaseClient(token);
    const marketRepo = new SupabaseMarketRepo(sb);
    const b = await readJsonBody(req);
    const res = await resolveMarket(
      { marketRepo },
      { userId: user.userId },
      {
        marketId: requireUuid(id, "marketId"),
        resolvedOutcome: b.resolvedOutcome as "YES" | "NO",
        marketType: b.marketType as "orderbook" | "parimutuel" | undefined,
      },
    );
    return Response.json(res);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("market_already_resolved")) {
      return Response.json({ error: "already_resolved" }, { status: 409 });
    }
    return httpErrorResponse(e);
  }
}
