import type { Metadata } from "next";
import { MarketsClient } from "./ui";

export const metadata: Metadata = { title: "Markets" };

export default function MarketsPage() {
  return <MarketsClient />;
}
