import { assertAdmin, requireSupabaseUser, httpErrorResponse, readJsonBody } from "@/lib/http";
import { getServiceRoleServerClient } from "@/lib/supabase";
import { SupabasePredictionRepo } from "@/lib/predictions/infrastructure/supabaseRepos";
import { resetPredictions } from "@/lib/predictions/application/usecases/resetPredictions";

export async function POST(req: Request) {
  try {
    assertAdmin(await requireSupabaseUser(req));

    const body = await readJsonBody(req);
    if (body.confirm !== true) {
      return Response.json({ error: "Confirmation required" }, { status: 400 });
    }

    const predictionRepo = new SupabasePredictionRepo(getServiceRoleServerClient());
    const result = await resetPredictions({ predictionRepo });

    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("[POST /api/predictions/reset]", e);
    return httpErrorResponse(e);
  }
}
