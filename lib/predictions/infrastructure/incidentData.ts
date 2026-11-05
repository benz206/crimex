import type { IncidentDataPort } from "../application/ports";
import type {
  ActualIncident,
  ActualQuery,
} from "../domain/types";
import { fetchIncidentsGeoJSON } from "@/lib/arcgis";

const normalizeIncidentType = (desc?: string) =>
  (desc ?? "").trim().toUpperCase() || "UNKNOWN";

const isRoadsideTest = (desc?: string) => {
  const d = (desc ?? "").trim().toUpperCase();
  return d === "ROADSIDE TEST" || d === "ROAD TEST" || d === "ROADTEST";
};

const isFederalStats = (desc?: string) => {
  const d = (desc ?? "").trim().toUpperCase();
  return d.startsWith("FEDERAL STATS");
};

const shouldExclude = (desc?: string) =>
  isRoadsideTest(desc) || isFederalStats(desc);

export class ArcGISIncidentData implements IncidentDataPort {
  async fetchActualRaw(params: ActualQuery): Promise<ActualIncident[]> {
    const fc = await fetchIncidentsGeoJSON({
      filters: { startMs: params.windowStartMs, endMs: params.windowEndMs },
    });
    const results: ActualIncident[] = [];
    for (const f of fc.features) {
      const dateMs = f.properties.DATE;
      if (typeof dateMs !== "number") continue;
      if (dateMs < params.windowStartMs || dateMs > params.windowEndMs) continue;
      if (params.excludeRoadsideTests && shouldExclude(f.properties.DESCRIPTION)) continue;
      const [lng, lat] = f.geometry.coordinates as [number, number];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      results.push({
        incidentType: normalizeIncidentType(f.properties.DESCRIPTION),
        city: f.properties.CITY ?? null,
        lat,
        lng,
        dateMs,
      });
    }
    return results;
  }
}
