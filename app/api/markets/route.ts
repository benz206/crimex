import { createMarket } from "@/lib/markets/application/usecases/createMarket";
import { listMarkets } from "@/lib/markets/application/usecases/listMarkets";
import { createAuthedSupabaseClient } from "@/lib/markets/infrastructure/supabaseAuthedClient";
import { SupabaseMarketRepo } from "@/lib/markets/infrastructure/supabaseRepos";
import { httpErrorResponse, optionalText, readJsonBody, requireBearerToken, requireInt } from "@/lib/http";
import { getAnonServerClient } from "@/lib/supabase";

const MAX_DATE_MS = 8_640_000_000_000_000;

export async function GET() {
  try {
    const sb = getAnonServerClient();
    const marketRepo = new SupabaseMarketRepo(sb);
    const markets = await listMarkets({ marketRepo });
    return Response.json({ markets }, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const token = requireBearerToken(req);
    const sb = createAuthedSupabaseClient(token);
    const marketRepo = new SupabaseMarketRepo(sb);
    const b = await readJsonBody(req);
    const market = await createMarket(
      { marketRepo },
      { userId: "me" },
      {
        title: optionalText(b.title, 200) ?? "",
        description: optionalText(b.description, 2000),
        category: optionalText(b.category, 100),
        openTimeMs: typeof b.openTimeMs === "number" ? requireInt(b.openTimeMs, 0, MAX_DATE_MS) : null,
        closeTimeMs: typeof b.closeTimeMs === "number" ? requireInt(b.closeTimeMs, 0, MAX_DATE_MS) : null,
        marketType:
          b.marketType === "parimutuel"
            ? "parimutuel"
            : b.marketType === "orderbook"
              ? "orderbook"
              : undefined,
      },
    );
    return Response.json({ market }, { status: 201 });
  } catch (e) {
    return httpErrorResponse(e);
  }
}
