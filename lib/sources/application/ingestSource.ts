import type { NormalizedIncident, SourceConfig } from "../domain/source";

export type ScanWindow = { startMs: number; endMs: number };

export type IngestResult = {
  fetched: number;
  added: number;
  existing: number;
  changed: number;
  removed: number;
};

export interface IncidentFeed {
  fetch(source: SourceConfig, window: ScanWindow): Promise<NormalizedIncident[]>;
}

export interface IncidentStore {
  ingest(
    source: SourceConfig,
    incidents: NormalizedIncident[],
    scan: ScanWindow & { watch: boolean },
  ): Promise<IngestResult>;
}

export function scanWindowEndingAt(endMs: number, lookbackMs: number): ScanWindow {
  const end = Math.floor(endMs / 1000) * 1000;
  return { startMs: end - Math.ceil(lookbackMs / 1000) * 1000, endMs: end };
}

export async function ingestSource(
  deps: { feed: IncidentFeed; store: IncidentStore },
  input: { source: SourceConfig; window: ScanWindow; watch: boolean },
): Promise<IngestResult> {
  const incidents = await deps.feed.fetch(input.source, input.window);
  return deps.store.ingest(input.source, incidents, { ...input.window, watch: input.watch });
}
