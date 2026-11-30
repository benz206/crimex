import { getServiceRoleServerClient } from "@/lib/supabase";
import { requireCronSecret, httpErrorResponse } from "@/lib/http";
import { seedTerms } from "@/lib/markets/auto/marketSeed";

const DEFAULT_MAX = 20;

async function handleGenerateSeeds(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);

    const url = new URL(req.url);
    const maxRaw = Number(url.searchParams.get("max") ?? DEFAULT_MAX);
    const max =
      Number.isFinite(maxRaw) && maxRaw > 0
        ? Math.min(100, Math.floor(maxRaw))
        : DEFAULT_MAX;

    const sb = getServiceRoleServerClient();

    const { data: runRows, error: runErr } = await sb
      .from("prediction_runs")
      .select("id, model_id, window_start, window_end, completed_at")
      .eq("model_id", "trained-v1")
      .eq("horizon_hours", 24)
      .eq("triggered_by", "lead")
      .eq("status", "completed")
      .gt("window_start", new Date().toISOString())
      .order("completed_at", { ascending: false, nullsFirst: false })
      .limit(1);

    if (runErr) {
      return Response.json({ ok: false, error: runErr.message }, { status: 500 });
    }
    if (!runRows || runRows.length === 0) {
      return Response.json({ ok: true, generated: 0, reason: "no upcoming trained-v1 lead run" });
    }

    const run = runRows[0];
    if (!run) return Response.json({ ok: true, generated: 0, reason: "no upcoming trained-v1 lead run" });

    const { data: predRows, error: predErr } = await sb
      .from("predictions")
      .select("incident_type, city, predicted_rate, confidence")
      .eq("run_id", run.id);

    if (predErr) {
      return Response.json({ ok: false, error: predErr.message }, { status: 500 });
    }
    if (!predRows || predRows.length === 0) {
      return Response.json({ ok: true, generated: 0, reason: "no predictions" });
    }

    const candidates = predRows
      .filter((p) => (p.predicted_rate ?? 0) > 0)
      .map((p) => ({ ...p, score: (p.confidence ?? 0.5) * p.predicted_rate }))
      .sort((a, b) => b.score - a.score)
      .slice(0, max);

    const rows = candidates.map((p) => {
      const { threshold, predictedProbability } = seedTerms(p.predicted_rate);
      return {
        incident_type: p.incident_type,
        city: p.city ?? "",
        threshold,
        window_start: run.window_start,
        window_end: run.window_end,
        predicted_count: p.predicted_rate,
        predicted_probability: predictedProbability,
        model_id: "trained-v1",
      };
    });

    const errors: string[] = [];
    const { error: upsertErr } = await sb
      .from("market_seeds")
      .upsert(rows, {
        onConflict: "incident_type,city,window_start,window_end",
        ignoreDuplicates: true,
      });

    if (upsertErr) {
      errors.push(upsertErr.message);
    }

    return Response.json({ ok: true, run_id: run.id, generated: rows.length, errors });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function GET(req: Request) {
  return handleGenerateSeeds(req);
}

export async function POST(req: Request) {
  return handleGenerateSeeds(req);
}
