"use client";

import { getSupabaseClient } from "@/lib/supabase";
import { LogOut, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NavBar } from "@/components/NavBar";
import { Notice } from "@/components/Notice";
import { Skeleton } from "@/components/Skeleton";
import { formatTorontoDateTime } from "@/lib/time";

type UserShape = { id: string; email: string | null; created_at?: string };

export function ProfileClient() {
  const router = useRouter();
  const sb = getSupabaseClient();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserShape | null>(null);
  const [busy, setBusy] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    if (!sb) return;

    let alive = true;
    void sb.auth.getSession().then(({ data }) => {
      if (!alive) return;
      const u = data.session?.user;
      if (!u) {
        router.replace("/login?redirectTo=/profile");
        return;
      }
      setUser({ id: u.id, email: u.email ?? null, created_at: u.created_at });
      setLoading(false);
    });

    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      if (!session) {
        router.replace("/login?redirectTo=/profile");
        return;
      }
      const u = session.user;
      setUser({ id: u.id, email: u.email ?? null, created_at: u.created_at });
      setLoading(false);
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [sb, router]);

  const signOut = async () => {
    if (!sb || busy) return;
    setBusy(true);
    try {
      await sb.auth.signOut();
      router.replace("/");
    } catch {
      setSignOutError("We couldn't sign you out. Please try again.");
      setBusy(false);
    }
  };

  const emailInitial = (user?.email?.trim()?.charAt(0) ?? "U").toUpperCase();

  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
        <NavBar title="Profile" />

        <div className="mx-auto mt-6 w-full max-w-[560px]">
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
          ) : loading || !user ? (
            <div className="ui-panel p-5" aria-busy="true" aria-label="Loading your profile">
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
                <div className="flex-1">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="mt-2 h-3 w-48" />
                </div>
              </div>
              <Skeleton className="mt-5 h-3 w-32" />
              <Skeleton className="mt-2 h-3 w-40" />
            </div>
          ) : (
            <div className="ui-panel flex flex-col gap-4 p-5">
              <div className="flex items-center gap-3">
                <div
                  className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-[18px] font-semibold text-white/90 ring-1 ring-white/15"
                  aria-hidden
                >
                  {emailInitial}
                </div>
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-white/95">Your account</div>
                  <div className="mt-0.5 truncate text-[12px] text-white/70">
                    {user.email ?? "No email on file"}
                  </div>
                </div>
              </div>

              <div className="ui-divider" />

              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="ui-label">Member since</dt>
                  <dd className="mt-1 text-[13px] text-white/85">
                    {user.created_at ? formatTorontoDateTime(Date.parse(user.created_at)) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="ui-label">Account ID</dt>
                  <dd className="mt-1 break-all font-mono text-[11px] text-white/70">{user.id}</dd>
                </div>
              </dl>

              <div className="flex items-center gap-2 text-[12px] text-white/70">
                <ShieldCheck size={14} className="shrink-0 text-(--success)" aria-hidden />
                <span>You&apos;re signed in. Your play-money wallet and trades are tied to this account.</span>
              </div>

              {signOutError && <Notice tone="error">{signOutError}</Notice>}

              <div className="flex flex-wrap items-center gap-2">
                <Link className="ui-btn-primary" href="/markets">
                  Go to markets
                </Link>
                <button
                  type="button"
                  className="ui-btn"
                  disabled={busy}
                  onClick={() => void signOut()}
                >
                  {busy ? <span className="ui-spinner" aria-hidden /> : <LogOut size={14} aria-hidden />}
                  <span>{busy ? "Signing out…" : "Sign out"}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
