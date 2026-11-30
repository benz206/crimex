import { GET as ingestGET } from "@/app/api/incidents/ingest/route";
import { GET as forecastGET } from "@/app/api/predictions/cron/route";
import { GET as resolveAdminGET } from "@/app/api/markets/auto/resolve-admin/route";
import { GET as generateSeedsGET } from "@/app/api/markets/auto/generate-seeds/route";
import { GET as seedGET } from "@/app/api/markets/auto/seed/route";
import { leadWindowIssuedAt } from "@/lib/predictions/domain/windows";
import { callStep, httpErrorResponse, requireCronSecret } from "@/lib/http";

async function handleHourlyCron(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);
    const auth = req.headers.get("authorization") ?? "";

    const ingest = await callStep(ingestGET, "/api/incidents/ingest?lookbackDays=2", auth);
    const forecast = await callStep(forecastGET, "/api/predictions/cron", auth);
    const resolve =
      ingest.status === 200 ? await callStep(resolveAdminGET, "/api/markets/auto/resolve-admin", auth) : null;
    const markets = leadWindowIssuedAt(Date.now())
      ? {
          leadForecast: await callStep(forecastGET, "/api/predictions/cron?lead=1", auth),
          generateSeeds: await callStep(generateSeedsGET, "/api/markets/auto/generate-seeds", auth),
          seed: await callStep(seedGET, "/api/markets/auto/seed", auth),
        }
      : null;

    return Response.json({ ok: true, steps: { ingest, forecast, resolve, markets } });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function GET(req: Request) {
  return handleHourlyCron(req);
}

export async function POST(req: Request) {
  return handleHourlyCron(req);
}
