"use client";

import type { IncidentFeature } from "@/lib/types";
import {
  formatCity,
  formatIncidentDate,
  formatIncidentDescription,
  getIncidentStyle,
} from "@/lib/incidentStyle";
import { memo, useMemo, useState } from "react";
import { CustomSelect } from "@/components/CustomSelect";
import { SkeletonCardList } from "@/components/Skeleton";
import { Notice } from "@/components/Notice";

const SidebarItem = memo(function SidebarItem({
  feature,
  onPick,
}: {
  feature: IncidentFeature;
  onPick: (item: IncidentFeature) => void;
}) {
  const s = getIncidentStyle(feature.properties.DESCRIPTION);
  return (
    <button
      key={String(feature.properties.OBJECTID)}
      type="button"
      className="ui-card relative cursor-pointer overflow-hidden"
      onClick={() => onPick(feature)}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] grid-rows-2 gap-x-3 gap-y-1 items-start">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-white/95">
            {formatIncidentDescription(feature.properties.DESCRIPTION) || "Incident"}
          </div>
        </div>
        <div className="shrink-0 justify-self-end">
          <div className="inline-flex rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-white/75 ring-1 ring-white/10">
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              <span>{s.category}</span>
            </span>
          </div>
        </div>
        <div className="min-w-0 text-[11px] text-white/65">
          <div className="truncate">{formatCity(feature.properties.CITY) || ""}</div>
        </div>
        <div className="shrink-0 justify-self-end text-[11px] text-white/65">
          {formatIncidentDate(feature.properties.DATE)}
        </div>
      </div>
      <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: s.color }} />
    </button>
  );
});

type Props = {
  items: IncidentFeature[];
  onPick: (item: IncidentFeature) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
};

export function Sidebar({ items, onPick, loading = false, error = null, onRetry }: Props) {
  const [sortKey, setSortKey] = useState<
    | "date_desc"
    | "date_asc"
    | "city_asc"
    | "city_desc"
    | "type_asc"
    | "type_desc"
    | "category_asc"
    | "category_desc"
  >("date_desc");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);

  const sorted = useMemo(() => {
    const normalize = (v: unknown) =>
      String(v ?? "")
        .trim()
        .toUpperCase();
    const withKeys = items.map((f) => {
      const rawDesc =
        typeof f.properties.DESCRIPTION === "string"
          ? f.properties.DESCRIPTION
          : "";
      const rawCity =
        typeof f.properties.CITY === "string" ? f.properties.CITY : "";
      const date = Number(f.properties.DATE ?? 0);
      const type = normalize(formatIncidentDescription(rawDesc) || rawDesc);
      const city = normalize(formatCity(rawCity) || rawCity);
      const category = normalize(getIncidentStyle(rawDesc).category);
      return { f, date, type, city, category };
    });

    const dir = sortKey.endsWith("_desc") ? -1 : 1;
    const key = sortKey.replace(/_(asc|desc)$/, "");

    withKeys.sort((a, b) => {
      if (key === "date") return (a.date - b.date) * dir;
      if (key === "city") return a.city.localeCompare(b.city) * dir;
      if (key === "type") return a.type.localeCompare(b.type) * dir;
      return a.category.localeCompare(b.category) * dir;
    });

    return withKeys.map((x) => x.f);
  }, [items, sortKey]);

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const safePage = Math.min(Math.max(1, page), totalPages);

  const start = (safePage - 1) * pageSize;
  const paged = sorted.slice(start, start + pageSize);

  return (
    <div className="flex h-full w-full flex-col" aria-busy={loading}>
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="hidden text-[25px] font-semibold text-white/95 md:block">
              Incidents
            </h2>
          </div>
          <div
            role="status"
            className="shrink-0 mb-auto inline-flex items-center gap-2 rounded-full bg-white/10 px-2.5 py-1 text-xs text-white/80 ring-1 ring-white/10"
          >
            {loading && <span className="ui-spinner h-3 w-3" />}
            <span>
              {loading && total === 0
                ? "Loading…"
                : error && total === 0
                  ? "Not loaded"
                  : `${paged.length} of ${total} in view`}
            </span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="ui-label">Sort</span>
            <CustomSelect
              value={sortKey}
              onValue={(v) => {
                setSortKey(v as typeof sortKey);
                setPage(1);
              }}
              buttonClassName="h-9 text-[13px]"
              options={[
                { value: "date_desc", label: "Date (newest)" },
                { value: "date_asc", label: "Date (oldest)" },
                { value: "city_asc", label: "City (A–Z)" },
                { value: "city_desc", label: "City (Z–A)" },
                { value: "type_asc", label: "Type (A–Z)" },
                { value: "type_desc", label: "Type (Z–A)" },
                { value: "category_asc", label: "Category (A–Z)" },
                { value: "category_desc", label: "Category (Z–A)" },
              ]}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="ui-label">Per page</span>
            <CustomSelect
              value={String(pageSize)}
              onValue={(v) => {
                setPageSize(Number(v) || 25);
                setPage(1);
              }}
              buttonClassName="h-9 text-[13px]"
              options={[
                { value: "10", label: "10" },
                { value: "25", label: "25" },
                { value: "50", label: "50" },
                { value: "100", label: "100" },
              ]}
            />
          </label>
        </div>
      </div>
      <div className="ui-divider mx-4" />
      <div className="min-h-0 flex-1 overflow-auto px-3 pb-3 pt-3">
        {error && (
          <Notice tone="error" onRetry={loading ? undefined : onRetry} className="mb-2">
            {error}
          </Notice>
        )}
        {total === 0 ? (
          error ? null : loading ? (
            <SkeletonCardList rows={6} />
          ) : (
            <div className="ui-card text-[12px] text-white/60">
              No incidents match. Try zooming out, picking a longer date range, or clearing filters.
            </div>
          )
        ) : (
          <div
            className={
              "flex flex-col gap-2 transition-opacity " +
              (loading ? "opacity-60" : "opacity-100")
            }
          >
            {paged.map((f) => (
              <SidebarItem
                key={String(f.properties.OBJECTID)}
                feature={f}
                onPick={onPick}
              />
            ))}
          </div>
        )}
      </div>

      <div className="ui-divider mx-4" />
      <div className="px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] text-white/60">
            Page {safePage} / {totalPages}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="ui-btn h-9 px-3 text-[13px] disabled:opacity-50"
              disabled={safePage <= 1}
              onClick={() => setPage(Math.max(1, safePage - 1))}
            >
              Prev
            </button>
            <button
              type="button"
              className="ui-btn h-9 px-3 text-[13px] disabled:opacity-50"
              disabled={safePage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
