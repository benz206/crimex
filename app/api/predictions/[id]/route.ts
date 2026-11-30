import { getRunDetail } from "@/lib/predictions/application/usecases/getRunDetail";
import { SupabasePredictionRepo } from "@/lib/predictions/infrastructure/supabaseRepos";
import { httpErrorResponse, requireUuid } from "@/lib/http";
import { getAnonServerClient } from "@/lib/supabase";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const sb = getAnonServerClient();
    const predictionRepo = new SupabasePredictionRepo(sb);
    const result = await getRunDetail({ predictionRepo }, { runId: requireUuid(id, "runId") });
    return Response.json(result, {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (e) {
    return httpErrorResponse(e);
  }
}
