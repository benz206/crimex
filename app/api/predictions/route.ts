import { listRuns } from "@/lib/predictions/application/usecases/listRuns";
import { fetchForecastHistory, runPrediction } from "@/lib/predictions/application/usecases/runPrediction";
import { adHocWindow } from "@/lib/predictions/domain/windows";
import { getConsolidatedStats } from "@/lib/predictions/application/usecases/getConsolidatedStats";
import { SupabasePredictionRepo } from "@/lib/predictions/infrastructure/supabaseRepos";
import { ArcGISIncidentData } from "@/lib/predictions/infrastructure/incidentData";
import { getModel, listModels } from "@/lib/predictions/infrastructure/models/registry";
import { assertAdmin, httpErrorResponse, readJsonBody, requireInt, requireSupabaseUser } from "@/lib/http";
import { getAnonServerClient, getServiceRoleServerClient } from "@/lib/supabase";
import { ValidationError } from "@/lib/predictions/application/errors";
import type { RunStatus } from "@/lib/predictions/domain/types";
import type { CheckMode } from "@/lib/predictions/application/usecases/checkAndConsolidate";

const RUN_STATUSES: readonly string[] = ["pending", "running", "completed", "failed"] satisfies RunStatus[];
const DEFAULT_RUN_LIMIT = 100;
const MAX_RUN_LIMIT = 500;
const MAX_DATE_MS = 8_640_000_000_000_000;

export async function GET(req: Request) {
  try {
    const sb = getAnonServerClient();
    const predictionRepo = new SupabasePredictionRepo(sb);
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const modelId = url.searchParams.get("modelId");
    const startMs = url.searchParams.get("startMs");
    const endMs = url.searchParams.get("endMs");
    const includeModels = url.searchParams.get("includeModels");
    const limitRaw = url.searchParams.get("limit");
    if (status && !RUN_STATUSES.includes(status)) throw new ValidationError("Unknown status");
    if (modelId && !getModel(modelId)) throw new ValidationError("Unknown model");
    const runs = await listRuns(
      { predictionRepo },
      {
        ...(status ? { status: status as RunStatus } : {}),
        ...(modelId ? { modelId } : {}),
        ...(startMs ? { startMs: requireInt(Number(startMs), 0, MAX_DATE_MS) } : {}),
        ...(endMs ? { endMs: requireInt(Number(endMs), 0, MAX_DATE_MS) } : {}),
        limit: limitRaw ? requireInt(Number(limitRaw), 1, MAX_RUN_LIMIT) : DEFAULT_RUN_LIMIT,
      },
    );
    const includeStats = url.searchParams.get("includeStats");
    const responseBody: Record<string, unknown> = { runs };
    if (includeModels === "1" || includeModels === "true") {
      const snapshotMeta = await predictionRepo.listModelSnapshotsMeta();
      const snapshotsByModel = new Map<string, { horizons: number[]; latestMs: number }>();
      for (const s of snapshotMeta) {
        const cur = snapshotsByModel.get(s.modelId) ?? { horizons: [], latestMs: 0 };
        cur.horizons.push(s.horizonHours);
        cur.latestMs = Math.max(cur.latestMs, s.updatedAtMs);
        snapshotsByModel.set(s.modelId, cur);
      }
      responseBody.models = listModels().map((m) => {
        const snap = snapshotsByModel.get(m.id);
        return {
          id: m.id,
          trainable: m.trainable,
          hasSnapshot: !!snap,
          snapshotHorizons: snap ? [...snap.horizons].sort((a, b) => a - b) : [],
          snapshotUpdatedAtMs: snap ? snap.latestMs : null,
        };
      });
    }
    if (includeStats === "1" || includeStats === "true") {
      responseBody.stats = await getConsolidatedStats({ predictionRepo });
    }
    return Response.json(responseBody, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    assertAdmin(await requireSupabaseUser(req));
    const sb = getServiceRoleServerClient();
    const predictionRepo = new SupabasePredictionRepo(sb);
    const incidentData = new ArcGISIncidentData();
    const body = await readJsonBody(req);
    const action = typeof body.action === "string" ? body.action : "run";
    const modelId = typeof body.modelId === "string" ? body.modelId : "trained-v1";
    const horizonHours = typeof body.horizonHours === "number" ? body.horizonHours : NaN;
    const excludeRoadsideTests =
      typeof body.excludeRoadsideTests === "boolean" ? body.excludeRoadsideTests : true;
    const model = getModel(modelId);
    if (!model) throw new ValidationError(`Unknown model: ${modelId}`);
    if (action === "check") {
      const checkMode: CheckMode =
        typeof body.checkMode === "string" && (body.checkMode === "new_only" || body.checkMode === "all")
          ? body.checkMode
          : "all";
      // Job is created in pending state; /api/predictions/cron will pick it up.
      // Avoid fire-and-forget here: the job touches external APIs and can outlive
      // the serverless function, leaving the job stuck in pending on early termination.
      const checkJob = await predictionRepo.createCheckJob({ createdBy: null });
      return Response.json(
        {
          checkJob,
          checkMode,
          accepted: true,
          asynchronous: true,
        },
        { status: 202 },
      );
    }
    if (action === "check-job") {
      const checkJobId = typeof body.checkJobId === "string" ? body.checkJobId : "";
      if (!checkJobId) throw new ValidationError("checkJobId is required");
      const checkJob = await predictionRepo.getCheckJob(checkJobId);
      if (!checkJob) throw new ValidationError("check job not found");
      return Response.json({ checkJob });
    }
    const window = adHocWindow(Date.now(), horizonHours);
    const rawIncidents = await fetchForecastHistory(incidentData, window.windowStartMs, excludeRoadsideTests);
    const run = await runPrediction(
      { predictionRepo, model },
      { window, rawIncidents, triggeredBy: "manual", createdBy: null },
    );
    return Response.json({ run }, { status: 201 });
  } catch (e) {
    console.error("[POST /api/predictions]", e);
    return httpErrorResponse(e);
  }
}
