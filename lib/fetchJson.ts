import { userMessage } from "@/lib/userMessages";

export type FetchJsonResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; message: string };

const OFFLINE_MESSAGE =
  "We couldn't reach the server. Check your connection and try again.";
function rateLimitedMessage(retryAfter: string | null): string {
  const seconds = Number(retryAfter);
  if (!retryAfter || !Number.isFinite(seconds) || seconds <= 0) {
    return "You're doing that too often. Wait a moment and try again.";
  }
  const wait =
    seconds < 60
      ? `${Math.ceil(seconds)} seconds`
      : seconds < 120
        ? "a minute"
        : `${Math.ceil(seconds / 60)} minutes`;
  return `You're doing that too often. Please wait ${wait} and try again.`;
}

function errorMessage(res: Response, body: unknown, fallback: string): string {
  const b = (body ?? {}) as { message?: unknown; error?: unknown };
  if (typeof b.message === "string" && b.message) return b.message;
  if (typeof b.error === "string" && /\s/.test(b.error)) return b.error;
  if (res.status === 429)
    return rateLimitedMessage(res.headers.get("Retry-After"));
  return fallback;
}

export async function fetchJson<T>(
  input: string,
  init?: RequestInit,
  fallback = userMessage("INTERNAL"),
): Promise<FetchJsonResult<T>> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    return { ok: false, status: 0, message: OFFLINE_MESSAGE };
  }
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) return { ok: true, status: res.status, data: body as T };
  return {
    ok: false,
    status: res.status,
    message: errorMessage(res, body, fallback),
  };
}
