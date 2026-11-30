import type { CategoryId } from "./categories";

export type SourceKind = "reported_incidents" | "calls_for_service";

export type SourceConfig = {
  id: string;
  region: string;
  name: string;
  url: string;
  kind: SourceKind;
  live: boolean;
  fields: {
    key: string;
    date: string;
    type: string;
    area?: string;
    caseNumber?: string;
  };
  categories: Record<string, CategoryId>;
  attribution: string;
};

export type NormalizedIncident = {
  sourceKey: string;
  objectId: number | null;
  dateMs: number;
  area: string;
  rawType: string;
  caseNumber: string | null;
  category: CategoryId;
  lng: number | null;
  lat: number | null;
};

export type EsriFeature = {
  attributes?: Record<string, unknown>;
  geometry?: { x?: unknown; y?: unknown } | null;
};

function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

function coordinate(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function categoryFor(source: SourceConfig, rawType: string): CategoryId {
  return source.categories[rawType.trim().toUpperCase()] ?? "other";
}

export function normalizeFeature(source: SourceConfig, feature: EsriFeature): NormalizedIncident | null {
  const a = feature.attributes ?? {};
  const key = a[source.fields.key];
  const dateMs = a[source.fields.date];
  if ((typeof key !== "number" && typeof key !== "string") || key === "") return null;
  if (typeof dateMs !== "number" || !Number.isFinite(dateMs)) return null;

  const rawType = text(a[source.fields.type]);
  const caseNumber = source.fields.caseNumber ? text(a[source.fields.caseNumber]) : "";
  return {
    sourceKey: String(key),
    objectId: typeof key === "number" ? key : null,
    dateMs,
    area: source.fields.area ? text(a[source.fields.area]) : "",
    rawType,
    caseNumber: caseNumber || null,
    category: categoryFor(source, rawType),
    lng: coordinate(feature.geometry?.x),
    lat: coordinate(feature.geometry?.y),
  };
}
