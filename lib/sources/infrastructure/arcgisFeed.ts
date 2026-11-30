import { ArcGISFeatureLayerClient, formatSqlTimestampUtc } from "@/lib/arcgis";
import type { IncidentFeed, ScanWindow } from "../application/ingestSource";
import { normalizeFeature, type EsriFeature, type NormalizedIncident, type SourceConfig } from "../domain/source";

const PAGE_SIZE = 1000;

type EsriQueryPage = {
  features?: EsriFeature[];
  exceededTransferLimit?: boolean;
  error?: { message?: string };
};

export class ArcGISFeed implements IncidentFeed {
  async fetch(source: SourceConfig, window: ScanWindow): Promise<NormalizedIncident[]> {
    const client = new ArcGISFeatureLayerClient(source.url);
    const { fields } = source;
    const where = `${fields.date} BETWEEN ${formatSqlTimestampUtc(window.startMs)} AND ${formatSqlTimestampUtc(window.endMs)}`;
    const outFields = [fields.key, fields.date, fields.type, fields.area, fields.caseNumber]
      .filter((f): f is string => Boolean(f))
      .join(",");

    const incidents: NormalizedIncident[] = [];
    let offset = 0;
    for (;;) {
      const page = (await client.query({
        format: "json",
        params: {
          where,
          outFields,
          orderByFields: `${fields.key} ASC`,
          returnGeometry: true,
          outSR: 4326,
          resultOffset: offset,
          resultRecordCount: PAGE_SIZE,
        },
      })) as EsriQueryPage;
      if (page.error) throw new Error(`ArcGIS ${source.id}: ${page.error.message ?? "query failed"}`);

      const features = page.features ?? [];
      for (const feature of features) {
        const incident = normalizeFeature(source, feature);
        if (incident) incidents.push(incident);
      }
      if (!page.exceededTransferLimit || features.length === 0) return incidents;
      offset += features.length;
    }
  }
}
