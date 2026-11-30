import { getServiceRoleServerClient } from "@/lib/supabase";
import { httpErrorResponse, requireCronSecret } from "@/lib/http";
import { resolveSeeds } from "@/lib/markets/auto/resolveSeeds";

const DEFAULT_MAX = 50;
const LATE_DATA_DELAY_MS = 24 * 60 * 60 * 1000;

type MarketSeedRow = {
  id: string;
  market_id: string;
  incident_type: string;
  city: string;
  threshold: number;
  window_start: string;
  window_end: string;
};

async function handleResolveAdmin(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);

    const url = new URL(req.url);
    const maxRaw = Number(url.searchParams.get("max") ?? DEFAULT_MAX);
    const max =
      Number.isFinite(maxRaw) && maxRaw > 0
        ? Math.min(200, Math.floor(maxRaw))
        : DEFAULT_MAX;

    const supabaseAdmin = getServiceRoleServerClient();

    const { data: pendingSeeds, error: fetchError } = await supabaseAdmin
      .from("market_seeds")
      .select("id,market_id,incident_type,city,threshold,window_start,window_end")
      .is("resolved_at", null)
      .lt("window_end", new Date(Date.now() - LATE_DATA_DELAY_MS).toISOString())
      .not("market_id", "is", null)
      .order("window_end", { ascending: true })
      .limit(max);

    if (fetchError) {
      return Response.json({ ok: false, error: fetchError.message }, { status: 500 });
    }

    const seeds = ((pendingSeeds ?? []) as MarketSeedRow[]).map((s) => ({
      id: s.id,
      marketId: s.market_id,
      incidentType: s.incident_type,
      city: s.city,
      threshold: s.threshold,
      windowStartMs: Date.parse(s.window_start),
      windowEndMs: Date.parse(s.window_end),
    }));

    const result = await resolveSeeds(
      {
        async countIncidents(seed) {
          const { data, error } = await supabaseAdmin.rpc("count_window_incidents_v1", {
            p_start_ms: seed.windowStartMs,
            p_end_ms: seed.windowEndMs,
            p_type: seed.incidentType,
            p_city: seed.city,
          });
          if (error) throw new Error(error.message);
          return Number(data);
        },
        async resolveMarket(marketId, outcome) {
          const { error } = await supabaseAdmin.rpc("resolve_parimutuel_admin_v1", {
            p_market_id: marketId,
            p_outcome: outcome,
          });
          if (error) throw new Error(error.message);
        },
        async markResolved(seedId, actualCount) {
          const { error } = await supabaseAdmin
            .from("market_seeds")
            .update({ resolved_at: new Date().toISOString(), actual_count: actualCount })
            .eq("id", seedId);
          if (error) throw new Error(error.message);
        },
      },
      seeds,
    );

    return Response.json({ ok: true, ...result });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function GET(req: Request) {
  return handleResolveAdmin(req);
}

export async function POST(req: Request) {
  return handleResolveAdmin(req);
}
