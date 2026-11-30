import { placeParimutuelBet } from "@/lib/markets/application/usecases/placeParimutuelBet";
import { createAuthedSupabaseClient } from "@/lib/markets/infrastructure/supabaseAuthedClient";
import { SupabaseParimutuelRepo } from "@/lib/markets/infrastructure/supabaseRepos";
import { httpErrorResponse, readJsonBody, requireBearerToken, requireInt, requireUuid } from "@/lib/http";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const token = requireBearerToken(req);
    const sb = createAuthedSupabaseClient(token);
    const parimutuelRepo = new SupabaseParimutuelRepo(sb);
    const b = await readJsonBody(req);
    const res = await placeParimutuelBet(
      { parimutuelRepo },
      { userId: "authed" },
      {
        marketId: requireUuid(id, "marketId"),
        outcome: b.outcome as "YES" | "NO",
        amountCents: requireInt(b.amountCents, 1, Number.MAX_SAFE_INTEGER, "INVALID_AMOUNT"),
      },
    );
    return Response.json(res, { status: 201 });
  } catch (e) {
    return httpErrorResponse(e);
  }
}
