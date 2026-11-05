import { GET as ingestGET } from "@/app/api/incidents/ingest/route";
import { GET as forecastGET } from "@/app/api/predictions/cron/route";
import { callStep, httpErrorResponse, requireCronSecret } from "@/lib/http";

async function handleHourlyCron(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);
    const auth = req.headers.get("authorization") ?? "";

    const ingest = await callStep(ingestGET, "/api/incidents/ingest?lookbackDays=2", auth);
    const forecast = await callStep(forecastGET, "/api/predictions/cron", auth);

    return Response.json({ ok: true, steps: { ingest, forecast } });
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
