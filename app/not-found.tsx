import Link from "next/link";
import { NavBar } from "@/components/NavBar";

export default function NotFound() {
  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
        <NavBar title="Page not found" />
        <div className="mt-4 ui-panel p-4">
          <p className="text-[13px] leading-5 text-white/75">
            We couldn&apos;t find that page. It may have moved, or the link may
            be wrong.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/" className="ui-btn-primary">
              Go to the map
            </Link>
            <Link href="/markets" className="ui-btn">
              Markets
            </Link>
            <Link href="/predictions" className="ui-btn">
              Predictions
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
