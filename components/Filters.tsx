"use client";

import { useEffect, useRef, useState } from "react";
import {
  mapTilerGeocode,
  STYLE_CHOICES,
  type MapTilerGeocodeResult,
  type MapTilerStyleId,
} from "@/lib/maptiler";
import type { IncidentFilters } from "@/lib/types";
import { CustomSelect } from "@/components/CustomSelect";
import { INCIDENT_TYPE_FILTER_OPTIONS } from "@/lib/incidentTypes";
import {
  formatTorontoDatetimeLocal,
  parseTorontoDatetimeLocalToMs,
} from "@/lib/time";

type Props = {
  styleId: MapTilerStyleId;
  onStyleId: (v: MapTilerStyleId) => void;
  heatmapEnabled: boolean;
  onHeatmapSettingsOpen: () => void;
  filters: IncidentFilters;
  onFilters: (next: IncidentFilters) => void;
  onSearchPick: (center: [number, number], label: string) => void;
};

export function Filters({
  styleId,
  onStyleId,
  heatmapEnabled,
  onHeatmapSettingsOpen,
  filters,
  onFilters,
  onSearchPick,
}: Props) {
  const inferredRangeValue = (() => {
    const start = filters.startMs;
    const end = filters.endMs;
    if (typeof start !== "number" || typeof end !== "number") return "all";
    const days = Math.round((end - start) / (24 * 60 * 60 * 1000));
    if (days <= 8) return "7d";
    if (days <= 35) return "1m";
    if (days <= 70) return "2m";
    if (days <= 200) return "6m";
    if (days <= 400) return "1y";
    return "all";
  })();
  const rangeValue = filters.timePreset ?? inferredRangeValue;
  const showCustom = rangeValue === "custom";

  const maptilerKey = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? "";
  const abortRef = useRef<AbortController | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MapTilerGeocodeResult[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);

  useEffect(() => {
    if (!maptilerKey) return;

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    const t = setTimeout(() => {
      void (async () => {
        try {
          const r = await mapTilerGeocode({
            query,
            key: maptilerKey,
            signal: ac.signal,
          });
          setResults(r);
          setSearchFailed(false);
          setSearching(false);
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") return;
          setResults([]);
          setSearchFailed(true);
          setSearching(false);
        }
      })();
    }, 250);

    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [query, maptilerKey]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = searchWrapRef.current;
      if (!el) return;
      if (e.target instanceof Node && !el.contains(e.target)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown, { capture: true });
    return () =>
      window.removeEventListener("pointerdown", onDown, { capture: true });
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="ui-title">Heatmap</div>
          <div className="mt-1 text-[11px] leading-4 text-white/60">
            {heatmapEnabled
              ? "On. Brighter areas had more incidents."
              : "Shade the map by where incidents cluster."}
          </div>
        </div>
        <button
          type="button"
          className={
            heatmapEnabled ? "ui-btn-primary shrink-0" : "ui-btn shrink-0"
          }
          aria-haspopup="dialog"
          onClick={onHeatmapSettingsOpen}
        >
          Heatmap
        </button>
      </div>

      <div ref={searchWrapRef} className="relative">
        <label className="flex flex-col gap-1">
          <span className="ui-label">Search</span>
          <div className="relative">
            <input
              className="ui-input pr-10 placeholder:text-white/35"
              value={query}
              placeholder="Search Halton address/place"
              autoComplete="off"
              onChange={(e) => {
                setQuery(e.target.value);
                setSearching(e.target.value.trim().length > 0);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={(e) => {
                if (e.key !== "Escape" || !open || !query.trim()) return;
                e.preventDefault();
                setOpen(false);
              }}
            />
            {query.length > 0 && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-sm text-white/70 hover:bg-white/10"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setResults([]);
                  setSearching(false);
                  setOpen(false);
                }}
              >
                ×
              </button>
            )}
          </div>
        </label>
        {open && query.trim().length > 0 && (
          <div
            aria-live="polite"
            className="ui-panel-strong absolute z-10 mt-2 w-full overflow-hidden"
          >
            {searching ? (
              <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-white/70">
                <span className="ui-spinner" />
                Searching…
              </div>
            ) : searchFailed ? (
              <div className="px-3 py-2.5 text-sm text-(--danger)">
                Search isn&apos;t working right now. Try again in a moment.
              </div>
            ) : results.length === 0 ? (
              <div className="px-3 py-2.5 text-sm text-white/70">
                No places found. Try a street name or town.
              </div>
            ) : results.map((r) => (
              <button
                key={r.id}
                type="button"
                className="w-full px-3 py-2.5 text-left text-sm text-white/95 hover:bg-white/10"
                onClick={() => {
                  onSearchPick(r.center, r.label);
                  setQuery(r.label);
                  setOpen(false);
                }}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <label className="flex flex-col gap-1">
        <span className="ui-label">Basemap</span>
        <CustomSelect
          value={String(styleId)}
          onValue={(v) => onStyleId(v)}
          options={STYLE_CHOICES.map((s) => ({
            value: String(s.id),
            label: s.label,
          }))}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="ui-label">Time Range</span>
        <CustomSelect
          value={rangeValue}
          onValue={(v) => {
            if (v === "all") {
              const next = { ...filters };
              delete next.startMs;
              delete next.endMs;
              next.timePreset = "all";
              onFilters(next);
              return;
            }

            if (v === "custom") {
              if (
                typeof filters.startMs === "number" &&
                typeof filters.endMs === "number"
              ) {
                onFilters({ ...filters, timePreset: "custom" });
                return;
              }
              const endMs = Date.now();
              const startMs = endMs - 7 * 24 * 60 * 60 * 1000;
              onFilters({ ...filters, startMs, endMs, timePreset: "custom" });
              return;
            }

            const endMs = Date.now();
            const startMs =
              v === "7d"
                ? endMs - 7 * 24 * 60 * 60 * 1000
                : v === "2m"
                  ? endMs - 60 * 24 * 60 * 60 * 1000
                  : v === "6m"
                    ? endMs - 180 * 24 * 60 * 60 * 1000
                    : v === "1y"
                      ? endMs - 365 * 24 * 60 * 60 * 1000
                      : endMs - 30 * 24 * 60 * 60 * 1000;
            onFilters({
              ...filters,
              startMs,
              endMs,
              timePreset: v as IncidentFilters["timePreset"],
            });
          }}
          options={[
            { value: "7d", label: "7 days" },
            { value: "1m", label: "1 month" },
            { value: "2m", label: "2 months" },
            { value: "6m", label: "6 months" },
            { value: "1y", label: "1 year" },
            { value: "custom", label: "Custom…" },
            { value: "all", label: "All" },
          ]}
        />
      </label>

      {showCustom && (
        <div className="grid grid-cols-1 gap-2">
          <label className="flex flex-col gap-1">
            <span className="ui-label">From (Toronto time)</span>
            <input
              type="datetime-local"
              className="ui-input"
              value={
                typeof filters.startMs === "number"
                  ? formatTorontoDatetimeLocal(filters.startMs)
                  : ""
              }
              onChange={(e) => {
                const raw = e.target.value;
                if (!raw) {
                  const next = { ...filters };
                  delete next.startMs;
                  next.timePreset = "custom";
                  onFilters(next);
                  return;
                }
                const ms = parseTorontoDatetimeLocalToMs(raw);
                if (ms == null) return;
                const next: IncidentFilters = {
                  ...filters,
                  startMs: ms,
                  timePreset: "custom",
                };
                if (
                  typeof next.endMs === "number" &&
                  typeof next.startMs === "number" &&
                  next.startMs > next.endMs
                ) {
                  next.endMs = next.startMs;
                }
                onFilters(next);
              }}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="ui-label">To (Toronto time)</span>
            <input
              type="datetime-local"
              className="ui-input"
              value={
                typeof filters.endMs === "number"
                  ? formatTorontoDatetimeLocal(filters.endMs)
                  : ""
              }
              onChange={(e) => {
                const raw = e.target.value;
                if (!raw) {
                  const next = { ...filters };
                  delete next.endMs;
                  next.timePreset = "custom";
                  onFilters(next);
                  return;
                }
                const ms = parseTorontoDatetimeLocalToMs(raw);
                if (ms == null) return;
                const next: IncidentFilters = {
                  ...filters,
                  endMs: ms,
                  timePreset: "custom",
                };
                if (
                  typeof next.endMs === "number" &&
                  typeof next.startMs === "number" &&
                  next.endMs < next.startMs
                ) {
                  next.startMs = next.endMs;
                }
                onFilters(next);
              }}
            />
          </label>
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="ui-label">Municipality</span>
        <CustomSelect
          multiple
          value={filters.city ?? []}
          onValue={(v) =>
            onFilters({ ...filters, city: v.length ? v : undefined })
          }
          options={[
            { value: "", label: "All" },
            { value: "ACTON", label: "Acton" },
            { value: "BURLINGTON", label: "Burlington" },
            { value: "GEORGETOWN", label: "Georgetown" },
            { value: "HALTON HILLS", label: "Halton Hills" },
            { value: "MILTON", label: "Milton" },
            { value: "OAKVILLE", label: "Oakville" },
          ]}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="ui-label">Incident / Crime Types</span>
        <CustomSelect
          multiple
          value={filters.description ?? []}
          onValue={(v) =>
            onFilters({ ...filters, description: v.length ? v : undefined })
          }
          menuClassName="max-h-[22rem]"
          options={INCIDENT_TYPE_FILTER_OPTIONS}
        />
      </label>
    </div>
  );
}
