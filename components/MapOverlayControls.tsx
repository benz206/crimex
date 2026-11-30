"use client";

import { CircleHelp, RotateCcw } from "lucide-react";
import type { IncidentFilters } from "@/lib/types";
import { Notice } from "@/components/Notice";

const INCIDENT_ABBREVIATION_LEGEND: Array<{ abbr: string; meaning: string }> = [
  { abbr: "MVC", meaning: "Motor Vehicle Collision" },
  { abbr: "PI", meaning: "Personal Injury" },
];

export type MapOverlayControlsProps = {
  // chip bar + help button
  activeHelpOpen: boolean;
  setActiveHelpOpen: (v: boolean) => void;
  predictionsEnabled: boolean;
  setPredictionsEnabled: (fn: (v: boolean) => boolean) => void;
  heatmapEnabled: boolean;
  groupingEnabled: boolean;
  setGroupingEnabled: (fn: (v: boolean) => boolean) => void;
  useIcons: boolean;
  setUseIcons: (fn: (v: boolean) => boolean) => void;
  filters: IncidentFilters;
  setFilters: (fn: (f: IncidentFilters) => IncidentFilters) => void;
  // reset-confirm modal + trigger
  filterResetConfirmOpen: boolean;
  setFilterResetConfirmOpen: (v: boolean) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
};

export function MapOverlayControls({
  activeHelpOpen,
  setActiveHelpOpen,
  predictionsEnabled,
  setPredictionsEnabled,
  heatmapEnabled,
  groupingEnabled,
  setGroupingEnabled,
  useIcons,
  setUseIcons,
  filters,
  setFilters,
  filterResetConfirmOpen,
  setFilterResetConfirmOpen,
  loading,
  error,
  onRetry,
}: MapOverlayControlsProps) {
  return (
    <>
      {/* Active-settings chip bar */}
      <div className="pointer-events-none fixed top-[66px] right-3 left-3 z-40 flex flex-col-reverse items-start gap-2 md:top-auto md:right-auto md:bottom-3 md:flex-col">
        {error && (
          <Notice
            tone="error"
            onRetry={loading ? undefined : onRetry}
            className="pointer-events-auto w-full bg-(--surface) md:hidden"
          >
            {error}
          </Notice>
        )}

        {/* Reset-confirm modal */}
        {filterResetConfirmOpen && (
          <div
            role="dialog"
            aria-labelledby="reset-filters-title"
            className="ui-panel pointer-events-auto w-[280px] max-w-full p-3"
            onKeyDown={(e) => {
              if (e.key === "Escape") setFilterResetConfirmOpen(false);
            }}
          >
            <div id="reset-filters-title" className="text-[13px] font-semibold text-white/90">
              Reset filters?
            </div>
            <div className="mt-1 text-[11px] leading-4 text-white/60">
              Goes back to the last month and clears the municipality and type filters.
            </div>
            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                className="ui-btn h-8 px-2.5 text-[11px]"
                autoFocus
                onClick={() => setFilterResetConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ui-btn-primary h-8 px-2.5 text-[11px]"
                onClick={() => {
                  const endMs = Date.now();
                  const startMs = endMs - 30 * 24 * 60 * 60 * 1000;
                  setFilters(() => ({
                    startMs,
                    endMs,
                    timePreset: "1m",
                    hideRoadTests: true,
                  }));
                  setFilterResetConfirmOpen(false);
                }}
              >
                Reset
              </button>
            </div>
          </div>
        )}

        <div className="ui-panel pointer-events-auto flex max-w-full items-center gap-1 py-1 pr-1 pl-2 md:max-w-[min(560px,calc(100vw-376px))] lg:max-w-[min(560px,calc(100vw-436px))]">
          <div className="flex min-w-0 flex-nowrap gap-2 overflow-x-auto">
            <button
              type="button"
              className={
                "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] ring-1 ring-white/10 cursor-pointer sm:gap-2 sm:px-3 sm:text-[12px] " +
                (predictionsEnabled
                  ? "bg-[#22c55e]/20 text-[#22c55e] hover:bg-[#22c55e]/25"
                  : "bg-white/5 text-white/55 hover:bg-white/10")
              }
              aria-pressed={predictionsEnabled}
              onClick={() => setPredictionsEnabled((v) => !v)}
            >
              <span
                className={
                  "inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[10px] sm:h-4 sm:w-4 sm:text-[11px] " +
                  (predictionsEnabled
                    ? "border-[#22c55e]/50 text-[#22c55e]"
                    : "border-white/15 text-white/40")
                }
              >
                {predictionsEnabled ? "✓" : ""}
              </span>
              <span>Forecast</span>
            </button>

            <button
              type="button"
              className={
                "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] ring-1 ring-white/10 cursor-pointer sm:gap-2 sm:px-3 sm:text-[12px] " +
                (heatmapEnabled
                  ? "cursor-not-allowed bg-white/5 text-white/35"
                  : groupingEnabled
                    ? "bg-white/10 text-white/90 hover:bg-white/12"
                    : "bg-white/5 text-white/55 hover:bg-white/10")
              }
              disabled={heatmapEnabled}
              aria-pressed={groupingEnabled}
              onClick={() => setGroupingEnabled((v) => !v)}
            >
              <span
                className={
                  "inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[10px] sm:h-4 sm:w-4 sm:text-[11px] " +
                  (groupingEnabled
                    ? "border-white/35 text-white/85"
                    : "border-white/15 text-white/40")
                }
              >
                {groupingEnabled ? "✓" : ""}
              </span>
              <span>Grouping</span>
            </button>

            <button
              type="button"
              className={
                "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] ring-1 ring-white/10 cursor-pointer sm:gap-2 sm:px-3 sm:text-[12px] " +
                (useIcons
                  ? "bg-white/10 text-white/90 hover:bg-white/12"
                  : "bg-white/5 text-white/55 hover:bg-white/10")
              }
              aria-pressed={useIcons}
              onClick={() => setUseIcons((v) => !v)}
            >
              <span
                className={
                  "inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[10px] sm:h-4 sm:w-4 sm:text-[11px] " +
                  (useIcons
                    ? "border-white/35 text-white/85"
                    : "border-white/15 text-white/40")
                }
              >
                {useIcons ? "✓" : ""}
              </span>
              <span>Icons</span>
            </button>

            <button
              type="button"
              className={
                "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] ring-1 ring-white/10 cursor-pointer sm:gap-2 sm:px-3 sm:text-[12px] " +
                (filters.hideRoadTests
                  ? "bg-white/10 text-white/90 hover:bg-white/12"
                  : "bg-white/5 text-white/55 hover:bg-white/10")
              }
              aria-pressed={Boolean(filters.hideRoadTests)}
              onClick={() => setFilters((f) => ({ ...f, hideRoadTests: !f.hideRoadTests }))}
            >
              <span
                className={
                  "inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[10px] sm:h-4 sm:w-4 sm:text-[11px] " +
                  (filters.hideRoadTests
                    ? "border-white/35 text-white/85"
                    : "border-white/15 text-white/40")
                }
              >
                {filters.hideRoadTests ? "✓" : ""}
              </span>
              <span>Hide Tests/Stats</span>
            </button>
          </div>
          <span role="status" className="flex w-5 shrink-0 justify-center text-white/70">
            {loading && (
              <>
                <span className="ui-spinner" />
                <span className="sr-only">Updating incidents…</span>
              </>
            )}
          </span>
          <button
            type="button"
            className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-md text-white/65 hover:bg-white/10 hover:text-white/85"
            aria-label="What do these toggles do?"
            title="What do these toggles do?"
            onClick={() => setActiveHelpOpen(true)}
          >
            <CircleHelp size={16} />
          </button>
          <button
            type="button"
            className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-md text-white/65 hover:bg-white/10 hover:text-white/85"
            aria-label="Reset filters"
            title="Reset filters"
            aria-expanded={filterResetConfirmOpen}
            onClick={() => setFilterResetConfirmOpen(!filterResetConfirmOpen)}
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </div>

      {/* Help / info modal */}
      {activeHelpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 md:p-6"
          onClick={() => setActiveHelpOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setActiveHelpOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="map-options-title"
            className="ui-panel w-full max-w-[620px] max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
              <div className="min-w-0">
                <h2 id="map-options-title" className="text-sm font-semibold text-white/90">
                  Map options
                </h2>
                <div className="mt-1 text-[11px] leading-4 text-white/60">
                  Quick toggles that change what the map shows.
                </div>
              </div>
              <button
                type="button"
                className="ui-btn h-9 px-3 text-[13px]"
                autoFocus
                onClick={() => setActiveHelpOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="ui-divider mx-4" />
            <div className="p-4">
              <div className="flex flex-col gap-3">
                <div className="ui-card">
                  <div className="text-[13px] font-semibold text-white/90">
                    Forecast
                  </div>
                  <div className="mt-1 text-[11px] leading-4 text-white/60">
                    Shows the latest forecast as circles where our model expects
                    incidents in the next few hours. Bigger circles mean more
                    incidents expected. It&apos;s an estimate from past patterns,
                    not a warning.
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] leading-4 text-white/70">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#facc15]" />
                      Not checked yet
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" />
                      Turned out close
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444]" />
                      Turned out wrong
                    </span>
                  </div>
                </div>

                <div className="ui-card">
                  <div className="text-[13px] font-semibold text-white/90">
                    Grouping
                  </div>
                  <div className="mt-1 text-[11px] leading-4 text-white/60">
                    Combines nearby incidents into clusters when zoomed out.
                    Grouping is disabled while Heatmap is enabled.
                  </div>
                </div>

                <div className="ui-card">
                  <div className="text-[13px] font-semibold text-white/90">
                    Icons
                  </div>
                  <div className="mt-1 text-[11px] leading-4 text-white/60">
                    Shows a category icon on each incident dot and in its
                    popup.
                  </div>
                </div>

                <div className="ui-card">
                  <div className="text-[13px] font-semibold text-white/90">
                    Hide Tests/Stats
                  </div>
                  <div className="mt-1 text-[11px] leading-4 text-white/60">
                    Removes &quot;Roadside Test&quot; and &quot;Federal Stats&quot; entries from the
                    dataset.
                  </div>
                </div>

                <div className="ui-card">
                  <div className="text-[13px] font-semibold text-white/90">
                    Legend
                  </div>
                  <div className="mt-1 text-[11px] leading-4 text-white/60">
                    Common abbreviations you may see in incident names:
                  </div>
                  <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px] leading-4 text-white/70">
                    {INCIDENT_ABBREVIATION_LEGEND.map((x) => (
                      <div key={x.abbr} className="contents">
                        <div className="font-semibold text-white/85">
                          {x.abbr}
                        </div>
                        <div>{x.meaning}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
