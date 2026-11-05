import { timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/errors";
import { getServiceRoleServerClient } from "@/lib/supabase";
import { userMessage } from "@/lib/userMessages";

const STATUS_BY_CODE: Record<string, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  ORDER_NOT_FOUND: 404,
  VALIDATION: 400,
  INVALID_MARKET_TYPE: 400,
  INVALID_AMOUNT: 400,
  INVALID_PRICE: 400,
  INVALID_QTY: 400,
  INVALID_OUTCOME: 400,
  INVALID_SIDE: 400,
  INVALID_TITLE: 400,
  AMOUNT_EXCEEDS_PER_CALL_CAP: 400,
  DAILY_FUND_CAP_EXCEEDED: 409,
  MARKET_CLOSED: 409,
  INSUFFICIENT_FUNDS: 409,
  BONUS_COOLDOWN: 409,
  MARKET_ALREADY_RESOLVED: 409,
};

export function httpErrorResponse(e: unknown): Response {
  if (e instanceof AppError) {
    const status = STATUS_BY_CODE[e.code] ?? 500;
    return Response.json({ error: e.code, message: userMessage(e.code) }, { status });
  }
  console.error(e);
  return Response.json({ error: "INTERNAL", message: userMessage("INTERNAL") }, { status: 500 });
}

export function requireBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) throw new AppError("UNAUTHORIZED", "Missing bearer token");
  return m[1]!;
}

export function requireCronSecret(req: Request): void {
  const secret = process.env.CRON_SECRET ?? process.env.PREDICTIONS_CRON_SECRET;
  if (!secret) throw new AppError("INTERNAL", "Cron secret not configured");
  const provided = requireBearerToken(req);
  const secretBuf = Buffer.from(secret);
  const providedBuf = Buffer.from(provided);
  if (
    secretBuf.length !== providedBuf.length ||
    !timingSafeEqual(secretBuf, providedBuf)
  ) {
    throw new AppError("UNAUTHORIZED", "Invalid cron secret");
  }
}

export async function callStep(
  handler: (req: Request) => Promise<Response>,
  path: string,
  auth: string,
): Promise<{ status: number; body: unknown }> {
  const childReq = new Request(`http://internal${path}`, {
    method: "GET",
    headers: { authorization: auth },
  });
  const res = await handler(childReq);
  let body: unknown = null;
  try {
    body = await res.clone().json();
  } catch {
    body = await res.text().catch(() => null);
  }
  return { status: res.status, body };
}

export async function requireSupabaseUser(
  req: Request,
): Promise<{ userId: string; email: string | null }> {
  const token = requireBearerToken(req);
  const { data } = await getServiceRoleServerClient().auth.getUser(token);
  if (!data.user) throw new AppError("UNAUTHORIZED", "Invalid token");
  return { userId: data.user.id, email: data.user.email ?? null };
}

export function assertAdmin(email: string | null | undefined): void {
  const allowList = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!email || !allowList.includes(email.toLowerCase())) {
    throw new AppError("UNAUTHORIZED", "Admin access required");
  }
}
