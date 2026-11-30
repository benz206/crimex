"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import * as maplibregl from "maplibre-gl";
import {
  type ExpressionSpecification,
  type Map,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import {
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  DoorOpen,
  Home,
  ShieldAlert,
  ShoppingBag,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  DEFAULT_STYLE_ID,
  type MapTilerStyleId,
  mapTilerStyleUrl,
} from "@/lib/maptiler";
import { fetchIncidents } from "@/lib/incidents";
import { fetchJson } from "@/lib/fetchJson";
import type {
  IncidentFeature,
  IncidentFeatureCollection,
  IncidentFilters,
  HeatmapSettings,
} from "@/lib/types";
import { getIncidentStyle } from "@/lib/incidentStyle";
import { Filters } from "@/components/Filters";
import { Sidebar } from "@/components/Sidebar";
import { PredictionsPanel, type PredictionData } from "@/components/PredictionsPanel";
import { HeatmapSettingsPanel } from "@/components/HeatmapSettingsPanel";
import { IncidentPopupContent } from "@/components/IncidentPopupContent";
import { SearchPopupContent } from "@/components/SearchPopupContent";
import { MapOverlayControls } from "@/components/MapOverlayControls";

maplibregl.setWorkerUrl(
  new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString(),
);

type Props = {
  styleId?: MapTilerStyleId;
};

function findLabelAnchorLayerId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers ?? [];
  const withText = layers.filter((l) => {
    if (l.type !== "symbol") return false;
    const layout = l.layout as Record<string, unknown> | undefined;
    return Boolean(layout && layout["text-field"]);
  });
  if (!withText.length) return undefined;

  const preferred = withText.find((l) =>
    /(place|settlement|city|town|village|suburb|neigh|district|region|county|state|province|boundary|area)/i.test(
      l.id,
    ),
  );
  return (preferred ?? withText[0])!.id;
}

const isRoadsideTest = (desc?: string) => {
  const d = (desc ?? "").trim().toUpperCase();
  return d === "ROADSIDE TEST" || d === "ROAD TEST" || d === "ROADTEST";
};

const isFederalStats = (desc?: string) => {
  const d = (desc ?? "").trim().toUpperCase();
  return d.startsWith("FEDERAL STATS");
};

const decorateIncidents = (
  fc: IncidentFeatureCollection,
  f: IncidentFilters,
): IncidentFeatureCollection => {
  const features = fc.features
    .filter(
      (x) =>
        !f.hideRoadTests ||
        (!isRoadsideTest(x.properties.DESCRIPTION) &&
          !isFederalStats(x.properties.DESCRIPTION)),
    )
    .map((x) => {
      const s = getIncidentStyle(x.properties.DESCRIPTION);
      const iconId = categoryIconId[s.category] ?? categoryIconId.Other;
      const nextProps = {
        ...x.properties,
        __styleColor: s.color,
        __styleCategory: s.category,
        __iconId: iconId,
        __isRoadsideTest: isRoadsideTest(x.properties.DESCRIPTION),
      } as typeof x.properties;
      return { ...x, properties: nextProps };
    });
  return { ...fc, features };
};

const categoryIconId: Record<string, string> = {
  "Break & Enter": "lucide-break-enter",
  Violence: "lucide-violence",
  Theft: "lucide-theft",
  Traffic: "lucide-traffic",
  "Impaired/Checks": "lucide-checks",
  Property: "lucide-property",
  Other: "lucide-other",
};

const iconById: Record<string, LucideIcon> = {
  [categoryIconId["Break & Enter"]!]: DoorOpen,
  [categoryIconId["Violence"]!]: ShieldAlert,
  [categoryIconId["Theft"]!]: ShoppingBag,
  [categoryIconId["Traffic"]!]: Car,
  [categoryIconId["Impaired/Checks"]!]: CheckCircle2,
  [categoryIconId["Property"]!]: Home,
  [categoryIconId["Other"]!]: CircleHelp,
};

async function loadSvgAsImage(svg: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to load SVG image"));
  });
  return img;
}

async function ensureLucideImages(map: maplibregl.Map) {
  for (const id of Object.keys(iconById)) {
    if (map.hasImage(id)) continue;
    const Icon = iconById[id];
    if (!Icon) continue;
    const svg = renderToStaticMarkup(
      <Icon size={20} strokeWidth={2.25} color="rgba(255,255,255,0.92)" />,
    );
    const img = await loadSvgAsImage(svg);
    map.addImage(id, img, { pixelRatio: 2 });
  }
}

function popupWithReact(popup: maplibregl.Popup, node: ReactNode) {
  const el = document.createElement("div");
  const root = createRoot(el);
  root.render(node);
  popup.setDOMContent(el);
  popup.on("close", () => root.unmount());
  return popup;
}

const PREDICTIONS_ERROR_MESSAGE = "We couldn't load the forecast. Try again in a moment.";

type PredictionRun = PredictionData["run"];

type PredictionRow = {
  id: string;
  runId: string;
  lat: number | null;
  lng: number | null;
  incidentType: string;
  city: string | null;
  predictedCount: number;
  actualCount: number | null;
  confidence: number | null;
  score: number | null;
  evaluatedAtMs: number | null;
  createdAtMs: number;
};

type PredictionsResult =
  | { status: "runs-failed"; message: string }
  | { status: "no-runs" }
  | {
      status: "detail-failed";
      runs: PredictionRun[];
      targetRun: PredictionRun;
      message: string;
    }
  | {
      status: "loaded";
      runs: PredictionRun[];
      targetRun: PredictionRun;
      predictions: PredictionRow[];
    };

async function fetchPredictions(
  getSelectedRunId: () => string | null,
  signal?: AbortSignal,
): Promise<PredictionsResult> {
  const runsRes = await fetchJson<{ runs?: unknown }>(
    "/api/predictions",
    { cache: "no-store", signal },
    PREDICTIONS_ERROR_MESSAGE,
  );
  if (!runsRes.ok) return { status: "runs-failed", message: runsRes.message };
  const runs = (runsRes.data.runs ?? []) as PredictionRun[];
  const selectedRunId = getSelectedRunId();
  const targetRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];
  if (!targetRun) return { status: "no-runs" };
  const detailRes = await fetchJson<{ predictions?: unknown }>(
    `/api/predictions/${targetRun.id}`,
    { cache: "no-store", signal },
    PREDICTIONS_ERROR_MESSAGE,
  );
  if (!detailRes.ok) {
    return {
      status: "detail-failed",
      runs,
      targetRun,
      message: detailRes.message,
    };
  }
  const predictions = (detailRes.data.predictions ?? []) as PredictionRow[];
  return { status: "loaded", runs, targetRun, predictions };
}

const makeDefaultFilters = (): IncidentFilters => {
  const endMs = Date.now();
  const startMs = endMs - 30 * 24 * 60 * 60 * 1000;
  return { startMs, endMs, timePreset: "1m", hideRoadTests: true };
};

const INCIDENTS_ERROR_MESSAGE =
  "We couldn't load incidents from Halton police. Check your connection and try again.";

const DEFAULT_HEATMAP_SETTINGS: HeatmapSettings = {
  radius0: 12,
  radius12: 46,
  intensity0: 0.65,
  intensity12: 1.35,
  opacity: 0.78,
  outlineOpacity: 0.55,
};

const heatmapWeightExpr = [
  "interpolate",
  ["linear"],
  ["zoom"],
  0,
  0.2,
  12,
  1,
] as unknown as ExpressionSpecification;

const zoomExpr = (v0: number, v12: number) =>
  [
    "interpolate",
    ["linear"],
    ["zoom"],
    0,
    v0,
    12,
    v12,
    15,
    v12,
  ] as unknown as ExpressionSpecification;

const heatmapColorExpr = [
  "interpolate",
  ["linear"],
  ["heatmap-density"],
  0,
  "rgba(0,0,0,0)",
  0.12,
  "rgba(80,200,255,0.10)",
  0.28,
  "rgba(80,200,255,0.25)",
  0.45,
  "rgba(80,200,255,0.48)",
  0.62,
  "rgba(255,110,160,0.55)",
  0.82,
  "rgba(255,110,160,0.80)",
  1,
  "rgba(255,110,160,0.95)",
] as unknown as ExpressionSpecification;

const heatmapOutlineColorExpr = [
  "interpolate",
  ["linear"],
  ["heatmap-density"],
  0,
  "rgba(0,0,0,0)",
  0.22,
  "rgba(0,0,0,0.10)",
  0.55,
  "rgba(0,0,0,0.22)",
  1,
  "rgba(0,0,0,0.34)",
] as unknown as ExpressionSpecification;

const applyHeatmapSettings = (m: Map, s: HeatmapSettings) => {
  if (m.getLayer("heatmap")) {
    m.setPaintProperty(
      "heatmap",
      "heatmap-radius",
      zoomExpr(s.radius0, s.radius12),
    );
    m.setPaintProperty(
      "heatmap",
      "heatmap-intensity",
      zoomExpr(s.intensity0, s.intensity12),
    );
    m.setPaintProperty("heatmap", "heatmap-opacity", s.opacity);
    m.setPaintProperty("heatmap", "heatmap-color", heatmapColorExpr);
  }

  if (m.getLayer("heatmap-outline")) {
    m.setPaintProperty(
      "heatmap-outline",
      "heatmap-radius",
      zoomExpr(s.radius0 * 2, s.radius12 * 2),
    );
    m.setPaintProperty(
      "heatmap-outline",
      "heatmap-intensity",
      zoomExpr(s.intensity0, s.intensity12),
    );
    m.setPaintProperty("heatmap-outline", "heatmap-opacity", s.outlineOpacity);
    m.setPaintProperty(
      "heatmap-outline",
      "heatmap-color",
      heatmapOutlineColorExpr,
    );
  }
};

export function CrimeMap({ styleId = DEFAULT_STYLE_ID }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const searchMarkerRef = useRef<maplibregl.Marker | null>(null);
  const pulseRafRef = useRef<number | null>(null);
  const [loadingCount, setLoadingCount] = useState(0);
  const [loadedStyleUrl, setLoadedStyleUrl] = useState<string | null>(null);
  const [incidentError, setIncidentError] = useState<string | null>(null);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<
    "filters" | "incidents" | "predictions" | null
  >(null);
  const [heatmapEnabled, setHeatmapEnabled] = useState(false);
  const [predictionsEnabled, setPredictionsEnabled] = useState(false);
  const predictionsDataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const [predictionData, setPredictionData] = useState<PredictionData | null>(null);
  const [predictionLoadCount, setPredictionLoadCount] = useState(0);
  const [initialPredictionsLoaded, setInitialPredictionsLoaded] = useState(false);
  const predictionLoading = predictionLoadCount > 0 || !initialPredictionsLoaded;
  const [predictionError, setPredictionError] = useState<string | null>(null);
  const [predictionRuns, setPredictionRuns] = useState<PredictionRun[]>([]);
  const [selectedPredictionRunId, setSelectedPredictionRunId] = useState<string | null>(null);
  const selectedPredictionRunIdRef = useRef<string | null>(null);
  const [selectedPredictionId, setSelectedPredictionId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<"incidents" | "predictions">("incidents");
  const [groupingEnabled, setGroupingEnabled] = useState(true);
  const [heatmapSettingsOpen, setHeatmapSettingsOpen] = useState(false);
  const [filterResetConfirmOpen, setFilterResetConfirmOpen] = useState(false);
  const [heatmapSettings, setHeatmapSettings] = useState<HeatmapSettings>(
    DEFAULT_HEATMAP_SETTINGS,
  );
  const heatmapSettingsRef = useRef<HeatmapSettings>(DEFAULT_HEATMAP_SETTINGS);
  const [useIcons, setUseIcons] = useState(true);
  const [activeHelpOpen, setActiveHelpOpen] = useState(false);
  const [currentStyleId, setCurrentStyleId] =
    useState<MapTilerStyleId>(styleId);
  const [filters, setFilters] = useState<IncidentFilters>(makeDefaultFilters);
  const filtersRef = useRef<IncidentFilters>(filters);
  const [incidents, setIncidents] = useState<IncidentFeatureCollection>({
    type: "FeatureCollection",
    features: [],
  });

  const maptilerKey = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? "";
  const styleUrl = useMemo(() => {
    if (!maptilerKey) return "";
    return mapTilerStyleUrl(currentStyleId, maptilerKey);
  }, [maptilerKey, currentStyleId]);

  const mapLoading = styleUrl !== "" && loadedStyleUrl !== styleUrl;
  const isLoading = loadingCount > 0 || mapLoading;
  const startLoading = () => setLoadingCount((c) => c + 1);
  const stopLoading = () => setLoadingCount((c) => Math.max(0, c - 1));
  const isAbortError = (e: unknown) =>
    e instanceof DOMException && e.name === "AbortError";

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  useEffect(() => {
    heatmapSettingsRef.current = heatmapSettings;
  }, [heatmapSettings]);

  useEffect(() => {
    selectedPredictionRunIdRef.current = selectedPredictionRunId;
  }, [selectedPredictionRunId]);

  useEffect(() => {
    if (!containerRef.current) return;
    if (!styleUrl) return;

    let visibilityHandler: (() => void) | null = null;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: [-79.82, 43.46],
      zoom: 10,
      pitchWithRotate: true,
      dragRotate: true,
      touchPitch: true,
    });

    mapRef.current = map;

    const setQueryArea = () => {
      const m = mapRef.current;
      if (!m) return;
      if (!m.isStyleLoaded()) return;
      const src = m.getSource("query-area") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!src) return;

      const b = m.getBounds();
      const w = b.getWest();
      const s = b.getSouth();
      const e = b.getEast();
      const n = b.getNorth();

      src.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: {},
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [w, s],
                  [e, s],
                  [e, n],
                  [w, n],
                  [w, s],
                ],
              ],
            },
          },
        ],
      });
    };

    const refresh = async () => {
      const m = mapRef.current;
      if (!m) return;
      if (!m.isStyleLoaded()) return;
      if (!m.getSource("incidents")) return;
      if (!m.getSource("incidents-raw")) return;
      setQueryArea();

      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      const b = m.getBounds();
      const bbox = {
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
      };

      startLoading();
      try {
        const data = await fetchIncidents({
          bbox,
          filters: filtersRef.current,
          signal: ac.signal,
        });

        const src = m.getSource("incidents") as maplibregl.GeoJSONSource;
        const srcRaw = m.getSource("incidents-raw") as maplibregl.GeoJSONSource;
        const next = decorateIncidents(data, filtersRef.current);
        src.setData(next);
        srcRaw.setData(next);
        setIncidents(next);
        setIncidentError(null);
      } catch (e) {
        if (!isAbortError(e)) {
          setIncidentError(INCIDENTS_ERROR_MESSAGE);
        }
      } finally {
        stopLoading();
      }
    };

    const onMoveEnd = () => {
      void refresh();
    };

    map.on("load", () => {
      setLoadedStyleUrl(styleUrl);
      void ensureLucideImages(map);
      const beforeLabels = findLabelAnchorLayerId(map);
      map.addSource("incidents", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [],
        } as IncidentFeatureCollection,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 52,
      });

      map.addSource("incidents-raw", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [],
        } as IncidentFeatureCollection,
      });

      map.addSource("query-area", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [],
        },
      });

      map.addLayer(
        {
          id: "query-area-fill",
          type: "fill",
          source: "query-area",
          paint: {
            "fill-color": "rgba(80,200,255,0.12)",
            "fill-opacity": 0.9,
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "query-area-outline",
          type: "line",
          source: "query-area",
          paint: {
            "line-color": "rgba(80,200,255,0.70)",
            "line-width": 2,
            "line-blur": 0.2,
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "clusters",
          type: "circle",
          source: "incidents",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": [
              "step",
              ["get", "point_count"],
              "rgba(80,200,255,0.55)",
              50,
              "rgba(80,200,255,0.70)",
              250,
              "rgba(255,110,160,0.75)",
            ],
            "circle-radius": [
              "step",
              ["get", "point_count"],
              18,
              50,
              22,
              250,
              28,
            ],
            "circle-stroke-color": "rgba(255,255,255,0.10)",
            "circle-stroke-width": 1,
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "cluster-count",
          type: "symbol",
          source: "incidents",
          filter: ["has", "point_count"],
          layout: {
            "text-field": "{point_count_abbreviated}",
            "text-size": 12,
          },
          paint: {
            "text-color": "rgba(255,255,255,0.92)",
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "points",
          type: "circle",
          source: "incidents",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": [
              "coalesce",
              ["get", "__styleColor"],
              "rgba(148,163,184,0.90)",
            ],
            "circle-radius": 5,
            "circle-opacity": 0.92,
            "circle-stroke-color": "rgba(0,0,0,0.35)",
            "circle-stroke-width": 1.25,
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "points-icons",
          type: "symbol",
          source: "incidents",
          filter: ["!", ["has", "point_count"]],
          layout: {
            "icon-image": [
              "coalesce",
              ["get", "__iconId"],
              categoryIconId.Other,
            ] as ExpressionSpecification,
            "icon-size": 1,
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
          paint: {
            "icon-opacity": 0.95,
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "points-glow",
          type: "circle",
          source: "incidents",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": [
              "coalesce",
              ["get", "__styleColor"],
              "rgba(148,163,184,0.90)",
            ],
            "circle-radius": 5,
            "circle-opacity": 0.0,
            "circle-blur": 0.9,
            "circle-stroke-width": 0,
          },
        },
        "points",
      );

      map.addLayer(
        {
          id: "points-raw",
          type: "circle",
          source: "incidents-raw",
          paint: {
            "circle-color": [
              "coalesce",
              ["get", "__styleColor"],
              "rgba(148,163,184,0.90)",
            ],
            "circle-radius": 5,
            "circle-opacity": 0.92,
            "circle-stroke-color": "rgba(0,0,0,0.35)",
            "circle-stroke-width": 1.25,
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "points-raw-icons",
          type: "symbol",
          source: "incidents-raw",
          layout: {
            "icon-image": [
              "coalesce",
              ["get", "__iconId"],
              categoryIconId.Other,
            ] as ExpressionSpecification,
            "icon-size": 1,
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
          paint: {
            "icon-opacity": 0.95,
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "points-raw-glow",
          type: "circle",
          source: "incidents-raw",
          paint: {
            "circle-color": [
              "coalesce",
              ["get", "__styleColor"],
              "rgba(148,163,184,0.90)",
            ],
            "circle-radius": 5,
            "circle-opacity": 0.0,
            "circle-blur": 0.9,
            "circle-stroke-width": 0,
          },
        },
        "points-raw",
      );

      map.addLayer(
        {
          id: "heatmap-outline",
          type: "heatmap",
          source: "incidents-raw",
          maxzoom: 15,
          paint: {
            "heatmap-weight": heatmapWeightExpr,
            "heatmap-intensity": zoomExpr(
              DEFAULT_HEATMAP_SETTINGS.intensity0,
              DEFAULT_HEATMAP_SETTINGS.intensity12,
            ),
            "heatmap-radius": zoomExpr(
              DEFAULT_HEATMAP_SETTINGS.radius0 * 2,
              DEFAULT_HEATMAP_SETTINGS.radius12 * 2,
            ),
            "heatmap-opacity": DEFAULT_HEATMAP_SETTINGS.outlineOpacity,
            "heatmap-color": heatmapOutlineColorExpr,
          },
        },
        beforeLabels,
      );

      map.addLayer(
        {
          id: "heatmap",
          type: "heatmap",
          source: "incidents-raw",
          maxzoom: 15,
          paint: {
            "heatmap-weight": heatmapWeightExpr,
            "heatmap-intensity": zoomExpr(
              DEFAULT_HEATMAP_SETTINGS.intensity0,
              DEFAULT_HEATMAP_SETTINGS.intensity12,
            ),
            "heatmap-radius": zoomExpr(
              DEFAULT_HEATMAP_SETTINGS.radius0,
              DEFAULT_HEATMAP_SETTINGS.radius12,
            ),
            "heatmap-opacity": DEFAULT_HEATMAP_SETTINGS.opacity,
            "heatmap-color": heatmapColorExpr,
          },
        },
        beforeLabels,
      );

      map.setLayoutProperty("heatmap-outline", "visibility", "none");
      map.setLayoutProperty("heatmap", "visibility", "none");
      map.setLayoutProperty("query-area-fill", "visibility", "none");
      map.setLayoutProperty("query-area-outline", "visibility", "none");
      map.setLayoutProperty("points-raw", "visibility", "none");
      map.setLayoutProperty("points-raw-icons", "visibility", "none");
      map.setLayoutProperty("points-raw-glow", "visibility", "none");
      applyHeatmapSettings(map, heatmapSettingsRef.current);

      map.addSource("predictions", {
        type: "geojson",
        data: predictionsDataRef.current ?? { type: "FeatureCollection", features: [] },
      });

      map.addLayer(
        {
          id: "prediction-hotspots",
          type: "circle",
          source: "predictions",
          paint: {
            "circle-color": [
              "case",
              ["==", ["get", "success"], true],
              "#22c55e",
              ["==", ["get", "success"], false],
              "#ef4444",
              "#facc15",
            ],
            "circle-radius": [
              "interpolate", ["linear"], ["get", "predictedCount"],
              1, 8,
              10, 18,
              50, 30,
            ],
            "circle-opacity": 0.6,
            "circle-blur": 0.4,
            "circle-stroke-color": [
              "case",
              ["==", ["get", "success"], true],
              "#22c55e",
              ["==", ["get", "success"], false],
              "#ef4444",
              "#facc15",
            ],
            "circle-stroke-width": 1,
            "circle-stroke-opacity": 0.8,
          },
        },
        beforeLabels,
      );

      map.setLayoutProperty("prediction-hotspots", "visibility", "none");

      if (pulseRafRef.current != null) {
        cancelAnimationFrame(pulseRafRef.current);
        pulseRafRef.current = null;
      }

      const periodMs = 1400;
      let lastTick = 0;
      let pulseActive = true;
      const tick = (now: number) => {
        if (!mapRef.current || mapRef.current !== map) return;
        if (!pulseActive) return;
        if (
          !map.isStyleLoaded() ||
          (!map.getLayer("points-glow") && !map.getLayer("points-raw-glow"))
        ) {
          pulseRafRef.current = requestAnimationFrame(tick);
          return;
        }

        if (now - lastTick >= 33) {
          lastTick = now;
          const t = (now % periodMs) / periodMs;
          const eased = 1 - Math.pow(1 - t, 3);
          const radius = 5 + eased * 33;
          const opacity = (1 - eased) * 0.38;
          if (map.getLayer("points-glow") && map.getLayoutProperty("points-glow", "visibility") !== "none") {
            map.setPaintProperty("points-glow", "circle-radius", radius);
            map.setPaintProperty("points-glow", "circle-opacity", opacity);
            map.setPaintProperty(
              "points-glow",
              "circle-blur",
              0.9 + eased * 0.7,
            );
          }
          if (map.getLayer("points-raw-glow") && map.getLayoutProperty("points-raw-glow", "visibility") !== "none") {
            map.setPaintProperty("points-raw-glow", "circle-radius", radius);
            map.setPaintProperty("points-raw-glow", "circle-opacity", opacity);
            map.setPaintProperty(
              "points-raw-glow",
              "circle-blur",
              0.9 + eased * 0.7,
            );
          }
        }

        pulseRafRef.current = requestAnimationFrame(tick);
      };

      visibilityHandler = () => {
        if (document.hidden) {
          pulseActive = false;
          if (pulseRafRef.current != null) {
            cancelAnimationFrame(pulseRafRef.current);
            pulseRafRef.current = null;
          }
        } else {
          pulseActive = true;
          pulseRafRef.current = requestAnimationFrame(tick);
        }
      };
      document.addEventListener("visibilitychange", visibilityHandler);

      pulseRafRef.current = requestAnimationFrame(tick);
      const tryInitialRefresh = (tries: number) => {
        const c = map.getContainer();
        if (c.clientWidth <= 0 || c.clientHeight <= 0) {
          if (tries >= 30) {
            void refresh();
            return;
          }
          requestAnimationFrame(() => tryInitialRefresh(tries + 1));
          return;
        }
        if (
          !map.isStyleLoaded() ||
          !map.getSource("incidents") ||
          !map.getSource("incidents-raw")
        ) {
          if (tries >= 30) {
            void refresh();
            return;
          }
          requestAnimationFrame(() => tryInitialRefresh(tries + 1));
          return;
        }
        map.resize();
        const b = map.getBounds();
        const ok =
          Number.isFinite(b.getWest()) &&
          Number.isFinite(b.getSouth()) &&
          Number.isFinite(b.getEast()) &&
          Number.isFinite(b.getNorth());
        if (!ok) {
          if (tries >= 30) {
            void refresh();
            return;
          }
          requestAnimationFrame(() => tryInitialRefresh(tries + 1));
          return;
        }
        void refresh();
      };
      tryInitialRefresh(0);
    });

    map.on("moveend", onMoveEnd);

    return () => {
      if (visibilityHandler) document.removeEventListener("visibilitychange", visibilityHandler);
      abortRef.current?.abort();
      abortRef.current = null;
      popupRef.current?.remove();
      popupRef.current = null;
      searchMarkerRef.current?.remove();
      searchMarkerRef.current = null;
      if (pulseRafRef.current != null) {
        cancelAnimationFrame(pulseRafRef.current);
        pulseRafRef.current = null;
      }
      mapRef.current = null;
      map.remove();
    };
  }, [styleUrl]);

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;

    const apply = () => {
      if (!m.getLayer("heatmap") || !m.getLayer("heatmap-outline")) return;
      const pointRadius = useIcons ? 10 : 5;
      const pointStroke = useIcons ? 1.6 : 1.25;
      m.setLayoutProperty(
        "heatmap-outline",
        "visibility",
        heatmapEnabled ? "visible" : "none",
      );
      m.setLayoutProperty(
        "heatmap",
        "visibility",
        heatmapEnabled ? "visible" : "none",
      );
      m.setLayoutProperty(
        "query-area-fill",
        "visibility",
        heatmapEnabled ? "visible" : "none",
      );
      m.setLayoutProperty(
        "query-area-outline",
        "visibility",
        heatmapEnabled ? "visible" : "none",
      );
      m.setLayoutProperty(
        "clusters",
        "visibility",
        heatmapEnabled || !groupingEnabled ? "none" : "visible",
      );
      m.setLayoutProperty(
        "cluster-count",
        "visibility",
        heatmapEnabled || !groupingEnabled ? "none" : "visible",
      );
      m.setLayoutProperty(
        "points",
        "visibility",
        heatmapEnabled || !groupingEnabled ? "none" : "visible",
      );
      if (m.getLayer("points")) {
        m.setPaintProperty("points", "circle-radius", pointRadius);
        m.setPaintProperty("points", "circle-stroke-width", pointStroke);
      }
      if (m.getLayer("points-icons")) {
        m.setLayoutProperty(
          "points-icons",
          "visibility",
          !useIcons || heatmapEnabled || !groupingEnabled ? "none" : "visible",
        );
      }
      if (m.getLayer("points-glow")) {
        m.setLayoutProperty(
          "points-glow",
          "visibility",
          heatmapEnabled || !groupingEnabled ? "none" : "visible",
        );
      }
      if (m.getLayer("points-raw")) {
        m.setLayoutProperty(
          "points-raw",
          "visibility",
          heatmapEnabled || groupingEnabled ? "none" : "visible",
        );
        m.setPaintProperty("points-raw", "circle-radius", pointRadius);
        m.setPaintProperty("points-raw", "circle-stroke-width", pointStroke);
      }
      if (m.getLayer("points-raw-icons")) {
        m.setLayoutProperty(
          "points-raw-icons",
          "visibility",
          !useIcons || heatmapEnabled || groupingEnabled ? "none" : "visible",
        );
      }
      if (m.getLayer("points-raw-glow")) {
        m.setLayoutProperty(
          "points-raw-glow",
          "visibility",
          heatmapEnabled || groupingEnabled ? "none" : "visible",
        );
      }
      if (m.getLayer("prediction-hotspots")) {
        m.setLayoutProperty(
          "prediction-hotspots",
          "visibility",
          predictionsEnabled ? "visible" : "none",
        );
      }
    };

    if (m.isStyleLoaded()) {
      apply();
      return;
    }

    m.once("load", apply);
    return () => {
      m.off("load", apply);
    };
  }, [heatmapEnabled, groupingEnabled, predictionsEnabled, styleUrl, useIcons]);

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;

    const apply = () => {
      if (!m.getLayer("heatmap") || !m.getLayer("heatmap-outline")) return;
      applyHeatmapSettings(m, heatmapSettings);
    };

    if (m.isStyleLoaded()) {
      apply();
      return;
    }

    m.once("load", apply);
    return () => {
      m.off("load", apply);
    };
  }, [heatmapSettings, styleUrl]);

  const applyPredictions = useCallback((result: PredictionsResult) => {
    switch (result.status) {
      case "runs-failed":
        setPredictionError(result.message);
        return;
      case "no-runs":
        setPredictionRuns([]);
        setPredictionError(null);
        setPredictionData(null);
        setSelectedPredictionRunId(null);
        return;
      case "detail-failed":
        setPredictionRuns(result.runs);
        setSelectedPredictionRunId(result.targetRun.id);
        setPredictionError(result.message);
        return;
      case "loaded":
        break;
    }
    const { runs, targetRun, predictions } = result;
    setPredictionRuns(runs);
    setPredictionError(null);
    setSelectedPredictionRunId(targetRun.id);
    const features = predictions
      .filter((p) => p.lat != null && p.lng != null)
      .map((p) => {
        const success = p.score != null ? p.score >= 0.5 : null;
        return {
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [p.lng!, p.lat!] },
          properties: {
            incidentType: p.incidentType,
            city: p.city,
            predictedCount: p.predictedCount,
            confidence: p.confidence ?? 0,
            score: p.score,
            success,
          },
        };
      });
    const fc: GeoJSON.FeatureCollection = { type: "FeatureCollection", features };
    predictionsDataRef.current = fc;
    setPredictionData({ run: targetRun, predictions });
    setSelectedPredictionId((prev) =>
      prev && predictions.some((p) => p.id === prev) ? prev : null,
    );
    const m = mapRef.current;
    if (m && m.isStyleLoaded() && m.getSource("predictions")) {
      (m.getSource("predictions") as maplibregl.GeoJSONSource).setData(fc);
    }
  }, []);

  const requestPredictions = useCallback(
    (signal?: AbortSignal) =>
      fetchPredictions(() => selectedPredictionRunIdRef.current, signal)
        .then(applyPredictions)
        .catch(() => {}),
    [applyPredictions],
  );

  const loadPredictions = useCallback(() => {
    setPredictionLoadCount((c) => c + 1);
    void requestPredictions().finally(() =>
      setPredictionLoadCount((c) => Math.max(0, c - 1)),
    );
  }, [requestPredictions]);

  useEffect(() => {
    const ac = new AbortController();
    void requestPredictions(ac.signal).finally(() => {
      if (!ac.signal.aborted) setInitialPredictionsLoaded(true);
    });
    return () => ac.abort();
  }, [requestPredictions]);

  const refreshPredictions = useCallback(() => {
    loadPredictions();
  }, [loadPredictions]);

  const retryIncidents = useCallback(() => {
    setFilters((f) => ({ ...f }));
  }, []);

  const handleRunId = useCallback((id: string) => {
    setSelectedPredictionRunId(id);
    selectedPredictionRunIdRef.current = id;
    loadPredictions();
  }, [loadPredictions]);

  const flyToPrediction = useCallback(
    (p: {
      id?: string;
      lat: number | null;
      lng: number | null;
      incidentType: string;
      city: string | null;
      predictedCount: number;
      confidence: number | null;
    }) => {
      const m = mapRef.current;
      if (!m || p.lat == null || p.lng == null) return;
      const center: [number, number] = [p.lng, p.lat];
      m.easeTo({ center, zoom: Math.max(m.getZoom(), 13) });

      if (!predictionsEnabled) setPredictionsEnabled(true);
      if (typeof p.id === "string") {
        setSelectedPredictionId(p.id);
      }

      popupRef.current?.remove();
      popupRef.current = popupWithReact(
        new maplibregl.Popup({ closeButton: true, closeOnClick: true }).setLngLat(center),
        <div style={{ minWidth: 160 }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: "rgba(255,255,255,0.95)", marginBottom: 4 }}>
            {p.incidentType}
          </div>
          {p.city && (
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)", marginBottom: 6 }}>{p.city}</div>
          )}
          <div style={{ display: "flex", gap: 8, fontSize: 11 }}>
            <span style={{ color: "rgba(255,255,255,0.5)" }}>Expected: <span style={{ color: "rgba(255,255,255,0.85)" }}>{p.predictedCount}</span></span>
            {p.confidence != null && (
              <span style={{ color: "rgba(255,255,255,0.5)" }}>Confidence: <span style={{ color: "rgba(255,255,255,0.85)" }}>{(p.confidence * 100).toFixed(0)}%</span></span>
            )}
          </div>
        </div>,
      ).addTo(m);
    },
    [predictionsEnabled],
  );

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;

    const isLngLat = (v: unknown): v is [number, number] =>
      Array.isArray(v) &&
      v.length >= 2 &&
      Number.isFinite(v[0]) &&
      Number.isFinite(v[1]);

    const onClickCluster = async (e: MapLayerMouseEvent) => {
      const features = m.queryRenderedFeatures(e.point, {
        layers: ["clusters"],
      });
      const f = features?.[0];
      if (!f) return;
      const clusterId = f?.properties?.cluster_id;
      if (clusterId == null) return;

      const src = m.getSource("incidents") as maplibregl.GeoJSONSource;
      const getZoom = src as unknown as {
        getClusterExpansionZoom: (id: number) => Promise<number>;
      };

      const zoom = await getZoom.getClusterExpansionZoom(Number(clusterId));
      const coords = (f.geometry as GeoJSON.Point | undefined)?.coordinates;
      if (!isLngLat(coords)) return;
      m.easeTo({ center: coords, zoom });
    };

    const onClickPoint = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const coords = (f.geometry as GeoJSON.Point | undefined)?.coordinates;
      if (!isLngLat(coords)) return;

      const p = f.properties ?? {};
      popupWithReact(
        new maplibregl.Popup({
          closeButton: true,
          closeOnClick: true,
        }).setLngLat(coords),
        <IncidentPopupContent p={p} useIcons={useIcons} />,
      ).addTo(m);
    };

    m.on("click", "clusters", onClickCluster);
    m.on("click", "points", onClickPoint);
    m.on("click", "points-raw", onClickPoint);
    m.on("mouseenter", "clusters", () => {
      m.getCanvas().style.cursor = "pointer";
    });
    m.on("mouseleave", "clusters", () => {
      m.getCanvas().style.cursor = "";
    });
    m.on("mouseenter", "points", () => {
      m.getCanvas().style.cursor = "pointer";
    });
    m.on("mouseleave", "points", () => {
      m.getCanvas().style.cursor = "";
    });
    m.on("mouseenter", "points-raw", () => {
      m.getCanvas().style.cursor = "pointer";
    });
    m.on("mouseleave", "points-raw", () => {
      m.getCanvas().style.cursor = "";
    });

    return () => {
      m.off("click", "clusters", onClickCluster);
      m.off("click", "points", onClickPoint);
      m.off("click", "points-raw", onClickPoint);
    };
  }, [styleUrl, useIcons]);

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    if (!m.isStyleLoaded()) return;
    if (!m.getSource("incidents")) return;
    if (!m.getSource("incidents-raw")) return;

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    const b = m.getBounds();
    const bbox = {
      west: b.getWest(),
      south: b.getSouth(),
      east: b.getEast(),
      north: b.getNorth(),
    };

    void (async () => {
      startLoading();
      try {
        const data = await fetchIncidents({
          bbox,
          filters,
          signal: ac.signal,
        });
        const src = m.getSource("incidents") as maplibregl.GeoJSONSource;
        const srcRaw = m.getSource("incidents-raw") as maplibregl.GeoJSONSource;
        const next = decorateIncidents(data, filters);
        src.setData(next);
        srcRaw.setData(next);
        setIncidents(next);
        setIncidentError(null);
      } catch (e) {
        if (!isAbortError(e)) {
          setIncidentError(INCIDENTS_ERROR_MESSAGE);
        }
      } finally {
        stopLoading();
      }
    })();

    return () => {
      ac.abort();
    };
  }, [filters]);

  const flyToIncident = useCallback((f: IncidentFeature) => {
    const m = mapRef.current;
    if (!m) return;
    const c = f.geometry.coordinates;
    if (!Array.isArray(c) || c.length < 2) return;
    const center: [number, number] = [Number(c[0]), Number(c[1])];
    if (!Number.isFinite(center[0]) || !Number.isFinite(center[1])) return;
    m.easeTo({ center, zoom: Math.max(m.getZoom(), 14) });

    popupRef.current?.remove();
    popupRef.current = popupWithReact(
      new maplibregl.Popup({
        closeButton: true,
        closeOnClick: true,
      }).setLngLat(center),
      <IncidentPopupContent p={f.properties} useIcons={useIcons} />,
    ).addTo(m);
  }, [useIcons]);

  if (!maptilerKey) {
    return (
      <div className="relative h-full w-full bg-black">
        <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-white/80">
          Set NEXT_PUBLIC_MAPTILER_KEY in .env.local
        </div>
      </div>
    );
  }

  const onSearchPick = (center: [number, number], label: string) => {
    const m = mapRef.current;
    if (!m) return;

    searchMarkerRef.current?.remove();
    searchMarkerRef.current = new maplibregl.Marker({ color: "#50c8ff" })
      .setLngLat(center)
      .addTo(m);

    m.easeTo({ center, zoom: 14 });

    popupRef.current?.remove();
    popupRef.current = popupWithReact(
      new maplibregl.Popup({
        closeButton: true,
        closeOnClick: true,
      }).setLngLat(center),
      <SearchPopupContent label={String(label)} useIcons={useIcons} />,
    ).addTo(m);
  };

  return (
    <div className="relative h-full w-full">
      {leftCollapsed && (
        <button
          type="button"
          className="ui-panel absolute top-[70px] left-3 z-10 hidden items-center gap-2 px-3 py-2 text-[13px] font-medium text-white/85 hover:text-white md:inline-flex"
          onClick={() => setLeftCollapsed(false)}
          aria-label="Expand filters panel"
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>Filters</span>
          <ChevronRight className="h-4 w-4 text-white/50" />
        </button>
      )}

      <div
        className={
          "ui-panel absolute top-[70px] left-3 right-3 z-10 w-auto max-w-[400px] p-4 md:right-auto md:w-[340px] lg:w-[400px] " +
          (leftCollapsed ? "hidden" : "hidden md:block")
        }
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[22px] leading-7 font-semibold text-white/95">Halton Crime Map</h1>
            <p className="mt-1 text-[11px] leading-4 text-white/60">
              Incidents reported by Halton Regional Police.
            </p>
          </div>
          <button
            type="button"
            className="ui-btn inline-flex h-9 w-9 shrink-0 items-center justify-center p-0"
            onClick={() => setLeftCollapsed(true)}
            aria-label="Collapse filters panel"
            title="Collapse"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
        <div className="ui-divider mb-3" />
        <Filters
          styleId={currentStyleId}
          onStyleId={(v) => setCurrentStyleId(v)}
          heatmapEnabled={heatmapEnabled}
          onHeatmapSettingsOpen={() => setHeatmapSettingsOpen(true)}
          filters={filters}
          onFilters={setFilters}
          onSearchPick={onSearchPick}
        />
      </div>

      {rightCollapsed && (
        <button
          type="button"
          className="ui-panel absolute top-3 right-3 z-10 hidden items-center gap-2 px-3 py-2 text-[13px] font-medium text-white/85 hover:text-white md:inline-flex"
          onClick={() => setRightCollapsed(false)}
          aria-label="Expand results panel"
        >
          <ChevronLeft className="h-4 w-4 text-white/50" />
          <span>
            {rightTab === "incidents"
              ? `Incidents (${incidents.features.length})`
              : "Forecast"}
          </span>
          {isLoading && rightTab === "incidents" && (
            <span className="ui-spinner h-3 w-3" />
          )}
        </button>
      )}

      <div
        className={
          "ui-panel absolute top-auto right-3 bottom-3 left-3 z-10 h-[42dvh] w-auto overflow-hidden md:top-3 md:right-3 md:bottom-auto md:left-auto md:h-[calc(100%-54px)] md:w-[340px] lg:w-[400px] " +
          (rightCollapsed ? "hidden" : "hidden md:block")
        }
      >
        <div className="flex items-center border-b border-white/8">
          <button
            type="button"
            className={
              "flex-1 py-2.5 text-[13px] font-medium transition-colors " +
              (rightTab === "incidents"
                ? "text-white/95 border-b-2 border-white/80"
                : "text-white/60 hover:text-white/80")
            }
            aria-pressed={rightTab === "incidents"}
            onClick={() => setRightTab("incidents")}
          >
            Incidents
          </button>
          <button
            type="button"
            className={
              "flex-1 py-2.5 text-[13px] font-medium transition-colors " +
              (rightTab === "predictions"
                ? "text-[#22c55e] border-b-2 border-[#22c55e]"
                : "text-white/60 hover:text-white/80")
            }
            aria-pressed={rightTab === "predictions"}
            onClick={() => setRightTab("predictions")}
          >
            Forecast
          </button>
          <button
            type="button"
            className="mr-2 ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white/55 hover:bg-white/10 hover:text-white/85"
            onClick={() => setRightCollapsed(true)}
            aria-label="Collapse results panel"
            title="Collapse"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="h-[calc(100%-42px)] overflow-hidden">
          {rightTab === "incidents" ? (
            <Sidebar
              items={incidents.features}
              onPick={flyToIncident}
              loading={isLoading}
              error={incidentError}
              onRetry={retryIncidents}
            />
          ) : (
            <PredictionsPanel
              data={predictionData}
              loading={predictionLoading}
              error={predictionError}
              runs={predictionRuns}
              selectedRunId={selectedPredictionRunId}
              onRunId={handleRunId}
              onPick={flyToPrediction}
              onRefresh={refreshPredictions}
              selectedPredictionId={selectedPredictionId}
            />
          )}
        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-20 flex items-center gap-2 border-t border-white/10 bg-neutral-900/95 px-3 py-2 md:hidden">
        <button
          type="button"
          className={`flex-1 ${mobilePanel === "filters" ? "ui-btn-primary" : "ui-btn"} h-9 px-2 text-[13px]`}
          onClick={() =>
            setMobilePanel((p) => (p === "filters" ? null : "filters"))
          }
        >
          Filters
        </button>
        <button
          type="button"
          className={`flex-1 ${mobilePanel === "incidents" ? "ui-btn-primary" : "ui-btn"} h-9 px-2 text-[13px]`}
          onClick={() =>
            setMobilePanel((p) => (p === "incidents" ? null : "incidents"))
          }
        >
          {`Incidents (${incidents.features.length})`}
        </button>
        <button
          type="button"
          className={`flex-1 ${mobilePanel === "predictions" ? "ui-btn-primary" : "ui-btn"} h-9 px-2 text-[13px]`}
          onClick={() =>
            setMobilePanel((p) => (p === "predictions" ? null : "predictions"))
          }
        >
          Forecast
        </button>
      </div>

      {mobilePanel !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-panel-title"
          className="fixed inset-0 z-50 flex flex-col bg-neutral-900 md:hidden"
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.defaultPrevented) setMobilePanel(null);
          }}
        >
          <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 shrink-0">
            <h2 id="mobile-panel-title" className="text-sm font-semibold text-white/90">
              {mobilePanel === "filters"
                ? "Filters"
                : mobilePanel === "predictions"
                  ? "Forecast"
                  : "Incidents"}
            </h2>
            <button
              type="button"
              className="ui-btn h-9 w-9 p-0"
              aria-label="Close"
              autoFocus
              onClick={() => setMobilePanel(null)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="ui-divider mx-4 shrink-0" />
          <div className="min-h-0 flex-1 overflow-auto">
            {mobilePanel === "filters" ? (
              <div className="p-4">
                <Filters
                  styleId={currentStyleId}
                  onStyleId={(v) => setCurrentStyleId(v)}
                  heatmapEnabled={heatmapEnabled}
                  onHeatmapSettingsOpen={() => {
                    setHeatmapSettingsOpen(true);
                    setMobilePanel(null);
                  }}
                  filters={filters}
                  onFilters={setFilters}
                  onSearchPick={(center, label) => {
                    onSearchPick(center, label);
                    setMobilePanel(null);
                  }}
                />
              </div>
            ) : mobilePanel === "predictions" ? (
              <PredictionsPanel
                data={predictionData}
                loading={predictionLoading}
                error={predictionError}
                runs={predictionRuns}
                selectedRunId={selectedPredictionRunId}
                onRunId={handleRunId}
                onPick={(p) => {
                  flyToPrediction(p);
                  setMobilePanel(null);
                }}
                onRefresh={refreshPredictions}
                selectedPredictionId={selectedPredictionId}
              />
            ) : (
              <div className="h-full">
                <Sidebar
                  items={incidents.features}
                  loading={isLoading}
                  error={incidentError}
                  onRetry={retryIncidents}
                  onPick={(f) => {
                    flyToIncident(f);
                    setMobilePanel(null);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      <HeatmapSettingsPanel
        open={heatmapSettingsOpen}
        enabled={heatmapEnabled}
        onEnabled={setHeatmapEnabled}
        settings={heatmapSettings}
        onSettings={setHeatmapSettings}
        onClose={() => setHeatmapSettingsOpen(false)}
      />

      <MapOverlayControls
        activeHelpOpen={activeHelpOpen}
        setActiveHelpOpen={setActiveHelpOpen}
        predictionsEnabled={predictionsEnabled}
        setPredictionsEnabled={setPredictionsEnabled}
        heatmapEnabled={heatmapEnabled}
        groupingEnabled={groupingEnabled}
        setGroupingEnabled={setGroupingEnabled}
        useIcons={useIcons}
        setUseIcons={setUseIcons}
        filters={filters}
        setFilters={setFilters}
        filterResetConfirmOpen={filterResetConfirmOpen}
        setFilterResetConfirmOpen={setFilterResetConfirmOpen}
        loading={isLoading}
        error={incidentError}
        onRetry={retryIncidents}
      />

      <div ref={containerRef} className="h-[calc(100%-53px)] w-full md:h-full" />
    </div>
  );
}
