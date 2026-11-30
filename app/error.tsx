"use client";

import Link from "next/link";

export default function Error({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto flex min-h-dvh w-full max-w-[520px] items-center justify-center p-3">
        <div className="ui-panel w-full p-4" role="alert">
          <h1 className="text-[20px] font-semibold text-white/95">
            Something went wrong
          </h1>
          <p className="mt-2 text-[13px] leading-5 text-white/70">
            This page hit an unexpected problem. Trying again usually fixes it.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="ui-btn-primary" onClick={retry}>
              Try again
            </button>
            <Link href="/" className="ui-btn">
              Go to the map
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
