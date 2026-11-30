import { fetchForecastHistory, runPrediction } from "@/lib/predictions/application/usecases/runPrediction";
import { forecastWindowsStartingAt, leadWindowIssuedAt } from "@/lib/predictions/domain/windows";
import { SupabasePredictionRepo } from "@/lib/predictions/infrastructure/supabaseRepos";
import { ArcGISIncidentData } from "@/lib/predictions/infrastructure/incidentData";
import { listModels } from "@/lib/predictions/infrastructure/models/registry";
import { httpErrorResponse, requireCronSecret } from "@/lib/http";
import { getServiceRoleServerClient } from "@/lib/supabase";

async function handleCron(req: Request) {
  try {
    requireCronSecret(req);
    const nowMs = Date.now();
    const lead = new URL(req.url).searchParams.get("lead") === "1";
    const leadWindow = lead ? leadWindowIssuedAt(nowMs) : null;
    const windows = lead ? (leadWindow ? [leadWindow] : []) : forecastWindowsStartingAt(nowMs);
    if (windows.length === 0) return Response.json({ opened: [], skipped: [] });

    const triggeredBy = lead ? "lead" : "cron";
    const issuedAtMs = lead ? nowMs : undefined;
    const predictionRepo = new SupabasePredictionRepo(getServiceRoleServerClient());
    const rawIncidents = await fetchForecastHistory(new ArcGISIncidentData(), issuedAtMs ?? windows[0]!.windowStartMs);

    const opened: string[] = [];
    const skipped: string[] = [];
    for (const model of listModels()) {
      for (const window of windows) {
        const label = `${model.id}:${window.horizonHours}h`;
        if (await predictionRepo.findRun(model.id, window.horizonHours, window.windowStartMs, triggeredBy)) {
          skipped.push(label);
          continue;
        }
        await runPrediction(
          { predictionRepo, model },
          { window, rawIncidents, triggeredBy, createdBy: null, issuedAtMs },
        );
        opened.push(label);
      }
    }

    return Response.json({
      windowStartMs: windows[0]!.windowStartMs,
      historyIncidents: rawIncidents.length,
      opened,
      skipped,
    });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function GET(req: Request) {
  return handleCron(req);
}

export async function POST(req: Request) {
  return handleCron(req);
}
