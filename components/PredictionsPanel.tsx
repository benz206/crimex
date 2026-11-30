"use client";

import { memo, useMemo, useState } from "react";
import { getIncidentStyle } from "@/lib/incidentStyle";
import { Skeleton, SkeletonCardList } from "@/components/Skeleton";
import { Notice } from "@/components/Notice";
import { Term } from "@/components/Term";
import { computeStats } from "@/lib/predictions/domain/stats";
import { formatTorontoDateTime, formatTorontoRange } from "@/lib/time";

type PredictionRun = {
  id: string;
  shortId: string;
  runName: string;
  modelId: string;
  status: "pending" | "running" | "completed" | "failed";
  horizonHours: number;
  windowStartMs: number;
  windowEndMs: number;
  triggeredBy: "cron" | "manual";
  startedAtMs: number | null;
  completedAtMs: number | null;
  errorMessage: string | null;
  createdAtMs: number;
};

type Prediction = {
  id: string;
  runId: string;
  incidentType: string;
  city: string | null;
  predictedCount: number;
  actualCount: number | null;
  confidence: number | null;
  lat: number | null;
  lng: number | null;
  evaluatedAtMs: number | null;
  createdAtMs: number;
};

export type PredictionData = {
  run: PredictionRun;
  predictions: Prediction[];
};

const STATUS_COLORS: Record<string, string> = {
  pending: "text-yellow-400",
  running: "text-blue-400",
  completed: "text-green-400",
  failed: "text-red-400",
};

function scorePrediction(prediction: Prediction): boolean | null {
  if (prediction.actualCount == null) return null;
  const absError = Math.abs(prediction.predictedCount - prediction.actualCount);
  return absError <= 1;
}

const PredictionItem = memo(function PredictionItem({
  prediction,
  onPick,
  selected,
}: {
  prediction: Prediction;
  onPick: (p: Prediction) => void;
  selected: boolean;
}) {
  const s = getIncidentStyle(prediction.incidentType);
  const absError =
    prediction.actualCount != null
      ? Math.abs(prediction.predictedCount - prediction.actualCount)
      : null;
  const passed = scorePrediction(prediction);

  return (
    <button
      type="button"
      className={
        "ui-card relative cursor-pointer overflow-hidden text-left transition " +
        (selected ? "ring-2 ring-[#ff6ea0]/80 bg-[#ff6ea0]/8" : "")
      }
      onClick={() => onPick(prediction)}
      disabled={prediction.lat == null || prediction.lng == null}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 items-start">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-white/95">
            {prediction.incidentType}
          </div>
          <div className="mt-0.5 text-[11px] text-white/65">
            {prediction.city ?? "Unknown"}
          </div>
        </div>
        <div className="shrink-0 flex flex-col items-end gap-1">
          <div className="inline-flex rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-white/75 ring-1 ring-white/10">
            <span className="inline-flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span>{s.category}</span>
            </span>
          </div>
        </div>
        <div className="col-span-2 mt-1 flex items-center gap-3 text-[11px]">
          <span className="text-white/80">
            <span className="text-white/60">Expected </span>
            {prediction.predictedCount}
          </span>
          {prediction.actualCount != null && (
            <span className="text-white/80">
              <span className="text-white/60">Reported </span>
              {prediction.actualCount}
            </span>
          )}
          {prediction.confidence != null && (
            <span className="text-white/80">
              <span className="text-white/60">Confidence </span>
              {(prediction.confidence * 100).toFixed(0)}%
            </span>
          )}
          {absError != null && (
            <span className={passed ? "text-green-400" : "text-red-400"}>
              <span className="text-white/60">Off by </span>
              {absError}
            </span>
          )}
          {passed != null && (
            <span className={passed ? "text-green-400" : "text-red-400"}>
              {passed ? "Close" : "Missed"}
            </span>
          )}
        </div>
        <div className="col-span-2 text-[10px] text-white/55">
          Made {formatTorontoDateTime(prediction.createdAtMs)} · Checked{" "}
          {prediction.evaluatedAtMs ? formatTorontoDateTime(prediction.evaluatedAtMs) : "not yet"}
        </div>
      </div>
      <div
        className="absolute left-0 top-0 bottom-0 w-1"
        style={{ backgroundColor: s.color }}
      />
    </button>
  );
});

type Props = {
  data: PredictionData | null;
  loading: boolean;
  error: string | null;
  runs: PredictionRun[];
  selectedRunId: string | null;
  onRunId: (id: string) => void;
  onPick: (prediction: Prediction) => void;
  onRefresh: () => void;
  selectedPredictionId: string | null;
};

export function PredictionsPanel({
  data,
  loading,
  error,
  runs,
  selectedRunId,
  onRunId,
  onPick,
  onRefresh,
  selectedPredictionId,
}: Props) {
  const [sortKey, setSortKey] = useState<"count" | "confidence" | "type">(
    "count",
  );
  const [runSelectorOpen, setRunSelectorOpen] = useState(false);
  const [showAllRuns, setShowAllRuns] = useState(false);

  const stats = useMemo(
    () => (data ? computeStats(data.predictions) : null),
    [data],
  );

  const sorted = useMemo(() => {
    if (!data) return [];
    const arr = [...data.predictions];
    if (sortKey === "count")
      arr.sort((a, b) => b.predictedCount - a.predictedCount);
    else if (sortKey === "confidence")
      arr.sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
    else
      arr.sort((a, b) => a.incidentType.localeCompare(b.incidentType));
    return arr;
  }, [data, sortKey]);

  const visibleRuns = useMemo(
    () => (showAllRuns ? runs : runs.slice(0, 120)),
    [runs, showAllRuns],
  );

  const selectedRunName = selectedRunId
    ? (runs.find((r) => r.id === selectedRunId)?.runName ?? "Run")
    : "Select Run";

  return (
    <div className="flex h-full w-full flex-col" aria-busy={loading}>
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="hidden text-[25px] font-semibold text-white/95 md:block">
              Forecast
            </h2>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className="ui-btn h-8 min-w-0 px-2.5 text-[11px]"
              onClick={() => setRunSelectorOpen(true)}
              disabled={runs.length === 0}
              aria-label={`Choose forecast run: ${selectedRunName}`}
            >
              <span className="truncate">{selectedRunName}</span>
            </button>
            <button
              type="button"
              className="ui-btn h-8 shrink-0 px-2.5 text-[11px]"
              onClick={onRefresh}
              disabled={loading}
            >
              {loading && <span className="ui-spinner h-3 w-3" />}
              {loading ? "Refreshing" : "Refresh"}
            </button>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-4 text-white/60">
          Where the model expects incidents in the next few hours, based on past
          patterns. Pick one to see it on the map.
        </p>
      </div>

      {error && (
        <div className="px-4 pb-3">
          <Notice tone="error" onRetry={loading ? undefined : onRefresh}>
            {error}
          </Notice>
        </div>
      )}

      {!data && !loading && !error && (
        <div className="px-4 pb-3">
          <div className="ui-card text-[12px] text-white/60">
            No forecasts yet. A new one is made every 4 hours.
          </div>
        </div>
      )}

      {!data && loading && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 pb-3">
          <div className="ui-card">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton
                  key={i}
                  className={"h-2.5 " + (i % 2 === 0 ? "w-16" : "w-24 justify-self-end")}
                />
              ))}
            </div>
          </div>
          <SkeletonCardList rows={4} />
        </div>
      )}

      {data && (
        <>
          <div className="px-4 pb-3">
            <div className="ui-card">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                <span className="text-white/60">Model</span>
                <span className="text-white/90 text-right">{data.run.runName}</span>
                <span className="text-white/60">Run ID</span>
                <span className="text-white/90 text-right font-mono">{data.run.shortId}</span>
                <span className="text-white/60">Status</span>
                <span className={`text-right capitalize ${STATUS_COLORS[data.run.status] ?? "text-white/90"}`}>
                  {data.run.status}
                </span>
                <span className="text-white/60">Covers</span>
                <span className="text-white/90 text-right">{data.run.horizonHours} hours</span>
                <span className="text-white/60">Time window</span>
                <span className="text-white/90 text-right text-[10px]">
                  {formatTorontoRange(data.run.windowStartMs, data.run.windowEndMs)}
                </span>
                <span className="text-white/60">Made by</span>
                <span className="text-white/90 text-right">
                  {data.run.triggeredBy === "cron" ? "Schedule" : "Manual run"}
                </span>
                <span className="text-white/60">Created</span>
                <span className="text-white/90 text-right">
                  {formatTorontoDateTime(data.run.createdAtMs)}
                </span>
                <span className="text-white/60">Started</span>
                <span className="text-white/90 text-right">
                  {data.run.startedAtMs ? formatTorontoDateTime(data.run.startedAtMs) : "Not yet"}
                </span>
                <span className="text-white/60">Completed</span>
                <span className="text-white/90 text-right">
                  {data.run.completedAtMs ? formatTorontoDateTime(data.run.completedAtMs) : "Not yet"}
                </span>
              </div>
            </div>
          </div>

          {stats ? (
            <div className="px-4 pb-3">
              <div className="grid grid-cols-4 gap-1.5">
                <div className="ui-card px-1 py-2 text-center">
                  <div className="text-[15px] font-semibold text-white/95">
                    {stats.total}
                  </div>
                  <div className="text-[10px] text-white/60">Forecasts</div>
                </div>
                <div className="ui-card px-1 py-2 text-center">
                  <div className="text-[15px] font-semibold text-white/95">
                    {stats.evaluatedCount}
                  </div>
                  <div className="text-[10px] text-white/60">Checked</div>
                </div>
                <div className="ui-card px-1 py-2 text-center">
                  <div className="text-[15px] font-semibold text-white/95">
                    {stats.mae.toFixed(1)}
                  </div>
                  <div className="text-[10px] text-white/60">
                    <Term term="averageMiss">Avg miss</Term>
                  </div>
                </div>
                <div className="ui-card px-1 py-2 text-center">
                  <div className="text-[15px] font-semibold text-white/95">
                    {(stats.hitRate * 100).toFixed(0)}%
                  </div>
                  <div className="text-[10px] text-white/60">
                    <Term term="hitRate">Hit rate</Term>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="px-4 pb-3 text-[11px] leading-4 text-white/60">
              Not scored yet. Each forecast is checked against reported
              incidents 24 hours after its time window ends.
            </div>
          )}

          <div className="px-4 pb-2 flex items-center gap-2">
            <span className="text-[11px] text-white/60 shrink-0">Sort:</span>
            <div className="flex gap-1">
              {(
                [
                  ["count", "Count"],
                  ["confidence", "Confidence"],
                  ["type", "Type"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={
                    "rounded-full px-2.5 py-1 text-[11px] ring-1 ring-white/10 " +
                    (sortKey === key
                      ? "bg-white/10 text-white/90"
                      : "bg-white/5 text-white/55 hover:bg-white/8")
                  }
                  aria-pressed={sortKey === key}
                  onClick={() => setSortKey(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="ml-auto rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-white/80 ring-1 ring-white/10">
              {data.predictions.length} total
            </span>
          </div>

          <div className="ui-divider mx-4" />

          <div className="min-h-0 flex-1 overflow-auto px-3 pb-3 pt-3">
            <div className="flex flex-col gap-2">
              {sorted.map((p) => (
                <PredictionItem
                  key={p.id}
                  prediction={p}
                  onPick={onPick}
                  selected={selectedPredictionId === p.id}
                />
              ))}
            </div>
          </div>

        </>
      )}

      {runSelectorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 md:p-6"
          onClick={() => setRunSelectorOpen(false)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            setRunSelectorOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="forecast-run-title"
            className="ui-panel w-full max-w-[560px] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
              <h2 id="forecast-run-title" className="text-sm font-semibold text-white/90">
                Choose a forecast run
              </h2>
              <button
                type="button"
                className="ui-btn h-8 px-2.5 text-[11px]"
                autoFocus
                onClick={() => setRunSelectorOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="ui-divider mx-4" />
            <div className="max-h-[60dvh] overflow-auto p-4">
              {runs.length > 120 && (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-[11px] text-white/55">
                    Showing {visibleRuns.length} of {runs.length} runs
                  </div>
                  <button
                    type="button"
                    className="ui-btn h-8 px-2.5 text-[11px]"
                    onClick={() => setShowAllRuns((v) => !v)}
                  >
                    {showAllRuns ? "Show fewer" : "Show all"}
                  </button>
                </div>
              )}
              <div className="flex flex-col gap-2">
                {runs.length === 0 ? (
                  <div className="ui-card text-[12px] text-white/60">No forecast runs yet.</div>
                ) : (
                  visibleRuns.map((r) => {
                    const active = selectedRunId === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={
                          "ui-card text-left transition " +
                          (active ? "ring-2 ring-[#ff6ea0]/80 bg-[#ff6ea0]/8" : "")
                        }
                        onClick={() => {
                          onRunId(r.id);
                          setRunSelectorOpen(false);
                        }}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-white/90">
                              {r.runName}
                            </div>
                            <div className="mt-1 text-[11px] text-white/60">
                              #{r.shortId} • {r.modelId} • {r.horizonHours}h
                            </div>
                            <div className="mt-1 text-[10px] text-white/55">
                              {formatTorontoRange(r.windowStartMs, r.windowEndMs)}
                            </div>
                          </div>
                          <div className={`text-[11px] capitalize ${STATUS_COLORS[r.status] ?? "text-white/70"}`}>
                            {r.status}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
