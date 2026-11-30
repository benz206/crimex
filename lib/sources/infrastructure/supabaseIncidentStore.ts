import type { SupabaseClient } from "@supabase/supabase-js";
import type { IncidentStore, IngestResult, ScanWindow } from "../application/ingestSource";
import type { NormalizedIncident, SourceConfig } from "../domain/source";

export class SupabaseIncidentStore implements IncidentStore {
  constructor(private readonly sb: SupabaseClient) {}

  async ingest(
    source: SourceConfig,
    incidents: NormalizedIncident[],
    scan: ScanWindow & { watch: boolean },
  ): Promise<IngestResult> {
    const { data, error } = await this.sb.rpc("ingest_incidents_v1", {
      p_source: { id: source.id, region: source.region, kind: source.kind, live: source.live },
      p_rows: incidents.map((i) => ({
        source_key: i.sourceKey,
        objectid: i.objectId,
        date_ms: i.dateMs,
        city: i.area,
        description: i.rawType,
        case_no: i.caseNumber,
        category: i.category,
        lng: i.lng,
        lat: i.lat,
      })),
      p_scan_start_ms: scan.startMs,
      p_scan_end_ms: scan.endMs,
      p_watch: scan.watch,
    });
    if (error) throw new Error(`ingest_incidents_v1 (${source.id}): ${error.message}`);
    return data as IngestResult;
  }
}
