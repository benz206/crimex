import { GET as ingestGET } from "@/app/api/incidents/ingest/route";
import { GET as evaluateGET } from "@/app/api/predictions/evaluate/route";
import { GET as generateSeedsGET } from "@/app/api/markets/auto/generate-seeds/route";
import { GET as seedGET } from "@/app/api/markets/auto/seed/route";
import { GET as resolveAdminGET } from "@/app/api/markets/auto/resolve-admin/route";
import { callStep, httpErrorResponse, requireCronSecret } from "@/lib/http";

async function handleDailyCron(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);
    const auth = req.headers.get("authorization") ?? "";

    const ingest = await callStep(ingestGET, "/api/incidents/ingest?lookbackDays=30", auth);
    const evaluate = await callStep(evaluateGET, "/api/predictions/evaluate", auth);
    const generateSeeds = await callStep(generateSeedsGET, "/api/markets/auto/generate-seeds", auth);
    const seed = await callStep(seedGET, "/api/markets/auto/seed", auth);
    const resolve = await callStep(resolveAdminGET, "/api/markets/auto/resolve-admin", auth);

    return Response.json({ ok: true, steps: { ingest, evaluate, generateSeeds, seed, resolve } });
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
