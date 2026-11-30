"use client";

import Link from "next/link";
import { useAccessToken } from "@/lib/useAccessToken";

export function HomeOverlayNav() {
  const token = useAccessToken();

  return (
    <nav
      aria-label="Primary"
      className="ui-panel absolute top-3 left-3 z-20 flex items-center gap-1 p-1"
    >
      <Link
        href="/"
        aria-current="page"
        className="ui-btn h-9 border-(--stroke-strong) bg-white/[0.16] px-3 text-[13px]"
      >
        Map
      </Link>
      <Link href="/markets" className="ui-btn h-9 px-3 text-[13px]">
        Markets
      </Link>
      <Link href="/predictions" className="ui-btn h-9 px-3 text-[13px]">
        Predictions
      </Link>
      <Link href={token ? "/profile" : "/login"} className="ui-btn h-9 px-3 text-[13px]">
        {token ? "Profile" : "Sign in"}
      </Link>
    </nav>
  );
}
