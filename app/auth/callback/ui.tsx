"use client";

import { getSupabaseClient } from "@/lib/supabase";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Notice } from "@/components/Notice";

export function AuthCallbackClient({
  code,
  redirectTo,
}: {
  code: string | null;
  redirectTo?: string;
}) {
  const router = useRouter();
  const sb = getSupabaseClient();

  const safeRedirectTo = useMemo(() => {
    const raw = redirectTo || "/profile";
    return raw.startsWith("/") ? raw : "/profile";
  }, [redirectTo]);

  const [msg, setMsg] = useState<string | null>(() =>
    code ? null : "This sign-in link is incomplete or has already been used.",
  );

  useEffect(() => {
    if (!sb) return;
    if (!code) return;

    let alive = true;
    void sb.auth
      .exchangeCodeForSession(code)
      .then(({ error }) => {
        if (!alive) return;
        if (error) {
          setMsg("We couldn't finish signing you in. The link may have expired.");
          return;
        }
        router.replace(safeRedirectTo);
      })
      .catch(() => {
        if (!alive) return;
        setMsg("We couldn't finish signing you in. Please try again.");
      });

    return () => {
      alive = false;
    };
  }, [sb, code, router, safeRedirectTo]);

  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto flex min-h-dvh w-full max-w-[440px] items-center justify-center p-3">
        <div className="ui-panel w-full p-5">
          <h1 className="text-[20px] font-semibold text-white/95">
            {msg ? "Sign-in didn't finish" : "Signing you in"}
          </h1>

          {!sb ? (
            <div className="mt-4 ui-card">
              <div className="text-[13px] font-semibold text-white/90">
                Supabase not configured
              </div>
              <div className="mt-1 text-[11px] leading-4 text-white/60">
                Set <span className="font-mono">NEXT_PUBLIC_SUPABASE_URL</span>{" "}
                and{" "}
                <span className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</span>{" "}
                in <span className="font-mono">.env.local</span>.
              </div>
            </div>
          ) : msg ? (
            <div className="mt-4 flex flex-col gap-3">
              <Notice tone="error">{msg}</Notice>
              <div className="flex flex-wrap gap-2">
                <Link
                  className="ui-btn-primary"
                  href={`/login?redirectTo=${encodeURIComponent(safeRedirectTo)}`}
                >
                  Try signing in again
                </Link>
                <Link className="ui-btn" href="/">
                  Go to the map
                </Link>
              </div>
            </div>
          ) : (
            <div
              className="mt-3 flex items-center gap-2 text-[12px] text-white/70"
              role="status"
              aria-live="polite"
            >
              <span className="ui-spinner" aria-hidden />
              Finishing Google sign-in…
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
