"use client";

import { getSupabaseClient } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { NavBar } from "@/components/NavBar";
import { Notice } from "@/components/Notice";

export function LoginClient({ redirectTo }: { redirectTo?: string }) {
  const router = useRouter();
  const safeRedirectTo = useMemo(() => {
    const raw = redirectTo || "/profile";
    return raw.startsWith("/") ? raw : "/profile";
  }, [redirectTo]);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const sb = getSupabaseClient();

  useEffect(() => {
    if (!sb) return;
    void sb.auth.getSession().then(({ data }) => {
      if (data.session) router.replace(safeRedirectTo);
    });
  }, [sb, router, safeRedirectTo]);

  const signInWithGoogle = async () => {
    if (!sb || busy) return;
    setMsg(null);
    setBusy(true);
    try {
      const redirectUrl = new URL("/auth/callback", window.location.origin);
      redirectUrl.searchParams.set("redirectTo", safeRedirectTo);

      const { error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectUrl.toString() },
      });
      if (error) throw error;
    } catch {
      setMsg("We couldn't start Google sign-in. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
        <NavBar title="Sign in" />

        <div className="mx-auto mt-6 w-full max-w-[440px] ui-panel p-5">
          {!sb ? (
            <div className="ui-card">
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
          ) : (
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-[15px] font-semibold text-white/95">Welcome</h2>
                <p className="mt-1 text-[12px] leading-5 text-white/70">
                  Sign in to get a free play-money wallet, trade in markets and create your own.
                  You don&apos;t need an account to browse the map or the forecasts.
                </p>
              </div>

              {msg && <Notice tone="error">{msg}</Notice>}

              <button
                type="button"
                className="ui-btn-primary w-full"
                disabled={busy}
                onClick={() => void signInWithGoogle()}
              >
                {busy && <span className="ui-spinner" aria-hidden />}
                {busy ? "Opening Google…" : "Continue with Google"}
              </button>

              <p className="text-[11px] leading-4 text-white/60">
                Play money has no cash value and can&apos;t be bought or cashed out.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
