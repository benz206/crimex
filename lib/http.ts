import { timingSafeEqual } from "node:crypto";
import { AppError, RateLimitedError, ValidationError } from "@/lib/errors";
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
  DUPLICATE_SUBMISSION: 409,
  RATE_LIMITED: 429,
};

const MAX_BODY_BYTES = 16_384;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function waitPhrase(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes <= 1) return "a minute";
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? "an hour" : `${hours} hours`;
}

export function httpErrorResponse(e: unknown): Response {
  if (e instanceof RateLimitedError) {
    return Response.json(
      {
        error: e.code,
        message: `You're doing that too often. Please wait ${waitPhrase(e.retryAfterSeconds)} and try again.`,
      },
      { status: 429, headers: { "Retry-After": String(e.retryAfterSeconds) } },
    );
  }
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
): Promise<{ userId: string; email: string | null; emailConfirmed: boolean }> {
  const token = requireBearerToken(req);
  const { data } = await getServiceRoleServerClient().auth.getUser(token);
  if (!data.user) throw new AppError("UNAUTHORIZED", "Invalid token");
  return {
    userId: data.user.id,
    email: data.user.email ?? null,
    emailConfirmed: Boolean(data.user.email_confirmed_at),
  };
}

export function assertAdmin(user: { email: string | null; emailConfirmed: boolean }): void {
  const allowList = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!user.emailConfirmed || !user.email || !allowList.includes(user.email.toLowerCase())) {
    throw new AppError("UNAUTHORIZED", "Admin access required");
  }
}

export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    throw new ValidationError("Request body too large");
  }
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw new ValidationError("Request body too large");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ValidationError("Request body must be JSON");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object");
  }
  return body as Record<string, unknown>;
}

export function requireUuid(value: unknown, name: string): string {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new ValidationError(`${name} must be a UUID`);
  return value;
}

export function requireInt(value: unknown, min: number, max: number, code = "VALIDATION"): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new AppError(code, `expected an integer between ${min} and ${max}`);
  }
  return value;
}

export function optionalText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  if (value.length > maxLength) throw new ValidationError(`text must be at most ${maxLength} characters`);
  return value;
}
