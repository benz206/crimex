import { GET as predictionsCronGET } from "@/app/api/predictions/cron/route";
import { GET as predictionsEvaluateGET } from "@/app/api/predictions/evaluate/route";
import { callStep, httpErrorResponse, requireCronSecret } from "@/lib/http";

async function handlePredictionsCron(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);
    const auth = req.headers.get("authorization") ?? "";

    const cron = await callStep(predictionsCronGET, "/api/predictions/cron?dailyTarget=100", auth);
    const evaluate = await callStep(predictionsEvaluateGET, "/api/predictions/evaluate", auth);

    return Response.json({ ok: true, steps: { cron, evaluate } });
  } catch (e) {
    return httpErrorResponse(e);
  }
}

export async function GET(req: Request) {
  return handlePredictionsCron(req);
}

export async function POST(req: Request) {
  return handlePredictionsCron(req);
}
