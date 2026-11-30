"use client";

import dynamic from "next/dynamic";

export const CrimeMap = dynamic(() => import("@/components/CrimeMap").then((m) => m.CrimeMap), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="flex h-full w-full items-center justify-center gap-2 bg-black text-[13px] text-white/70"
    >
      <span className="ui-spinner" />
      <span>Loading map…</span>
    </div>
  ),
});
