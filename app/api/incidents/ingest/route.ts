import { httpErrorResponse, requireCronSecret } from "@/lib/http";
import { getServiceRoleServerClient } from "@/lib/supabase";
import { ingestSource, scanWindowEndingAt, type IngestResult } from "@/lib/sources/application/ingestSource";
import { ArcGISFeed } from "@/lib/sources/infrastructure/arcgisFeed";
import { SupabaseIncidentStore } from "@/lib/sources/infrastructure/supabaseIncidentStore";
import { liveSources } from "@/lib/sources/registry";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LOOKBACK_DAYS = 7;
const MAX_LOOKBACK_DAYS = 90;

async function handleIngest(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);

    const lookbackDaysRaw = Number(new URL(req.url).searchParams.get("lookbackDays") ?? DEFAULT_LOOKBACK_DAYS);
    const lookbackDays =
      Number.isFinite(lookbackDaysRaw) && lookbackDaysRaw > 0
        ? Math.min(MAX_LOOKBACK_DAYS, lookbackDaysRaw)
        : DEFAULT_LOOKBACK_DAYS;

    const window = scanWindowEndingAt(Date.now(), lookbackDays * DAY_MS);
    const deps = {
      feed: new ArcGISFeed(),
      store: new SupabaseIncidentStore(getServiceRoleServerClient()),
    };

    const sources: Record<string, IngestResult> = {};
    for (const source of liveSources()) {
      sources[source.id] = await ingestSource(deps, { source, window, watch: true });
    }

    return Response.json({ ok: true, window, sources });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function GET(req: Request) {
  return handleIngest(req);
}

export async function POST(req: Request) {
  return handleIngest(req);
}
