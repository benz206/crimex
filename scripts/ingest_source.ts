#!/usr/bin/env bun
// Load a source's history into the incidents table, one 30-day window at a
// time. Runs as a baseline (watch = false): rows are stored without logging
// "added" changes or a first_seen_at, so Data Watch only measures what it has
// actually watched appear. Run it on your machine, not on Vercel.
//
//   bun scripts/ingest_source.ts halton 365
//   DRY=1 bun scripts/ingest_source.ts halton 30

import { ingestSource, scanWindowEndingAt } from "@/lib/sources/application/ingestSource";
import { ArcGISFeed } from "@/lib/sources/infrastructure/arcgisFeed";
import { SupabaseIncidentStore } from "@/lib/sources/infrastructure/supabaseIncidentStore";
import { getSource } from "@/lib/sources/registry";
import { getServiceRoleServerClient } from "@/lib/supabase";

const DAY_MS = 24 * 60 * 60 * 1000;
const CHUNK_DAYS = 30;

const [sourceId = "", daysArg = "365"] = process.argv.slice(2);
const source = getSource(sourceId);
if (!source) throw new Error(`unknown source: ${sourceId || "(none)"}`);
const days = Number(daysArg);
if (!Number.isFinite(days) || days <= 0) throw new Error(`invalid day count: ${daysArg}`);

const feed = new ArcGISFeed();
const now = scanWindowEndingAt(Date.now(), 0).endMs;

for (let end = now; end > now - days * DAY_MS; end -= CHUNK_DAYS * DAY_MS) {
  const window = { startMs: Math.max(now - days * DAY_MS, end - CHUNK_DAYS * DAY_MS), endMs: end };
  const label = `${new Date(window.startMs).toISOString().slice(0, 10)} → ${new Date(window.endMs).toISOString().slice(0, 10)}`;
  if (process.env.DRY === "1") {
    const incidents = await feed.fetch(source, window);
    console.log(`${label}: ${incidents.length} incidents (dry run)`, incidents[0] ?? "");
    continue;
  }
  const store = new SupabaseIncidentStore(getServiceRoleServerClient());
  const result = await ingestSource({ feed, store }, { source, window, watch: false });
  console.log(`${label}:`, result);
}
