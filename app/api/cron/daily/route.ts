import { GET as ingestGET } from "@/app/api/incidents/ingest/route";
import { GET as evaluateGET } from "@/app/api/predictions/evaluate/route";
import { callStep, httpErrorResponse, requireCronSecret } from "@/lib/http";

async function handleDailyCron(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);
    const auth = req.headers.get("authorization") ?? "";

    const ingest = await callStep(ingestGET, "/api/incidents/ingest?lookbackDays=30", auth);
    const evaluate = await callStep(evaluateGET, "/api/predictions/evaluate", auth);

    return Response.json({ ok: true, steps: { ingest, evaluate } });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function GET(req: Request) {
  return handleDailyCron(req);
}

export async function POST(req: Request) {
  return handleDailyCron(req);
}
