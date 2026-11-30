import { resolveMarket } from "@/lib/markets/application/usecases/resolveMarket";
import { SupabaseMarketRepo } from "@/lib/markets/infrastructure/supabaseRepos";
import { assertAdmin, httpErrorResponse, readJsonBody, requireSupabaseUser, requireUuid } from "@/lib/http";
import { getServiceRoleServerClient } from "@/lib/supabase";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const user = await requireSupabaseUser(req);
    assertAdmin(user);
    const marketRepo = new SupabaseMarketRepo(getServiceRoleServerClient());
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
