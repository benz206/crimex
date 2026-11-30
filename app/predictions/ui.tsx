"use client";

import { useAccessToken } from "@/lib/useAccessToken";
import { getSupabaseClient } from "@/lib/supabase";
import Link from "next/link";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { NavBar } from "@/components/NavBar";
import { Notice, type NoticeMessage } from "@/components/Notice";
import { Skeleton, SkeletonCardList } from "@/components/Skeleton";
import { Term } from "@/components/Term";
import { fetchJson } from "@/lib/fetchJson";
import { formatTorontoDateTime, formatTorontoRange } from "@/lib/time";
import {
  CalibrationChart,
  PredictedVsActualChart,
  type CalibrationPoint,
  type DailyPoint,
} from "@/components/PerformanceCharts";

export type PredictionRun = {
  id: string;
  shortId: string;
  runName: string;
  modelId: string;
  status: "pending" | "running" | "completed" | "failed";
  horizonHours: number;
  windowStartMs: number;
  windowEndMs: number;
  triggeredBy: "cron" | "manual";
  createdBy: string | null;
  startedAtMs: number | null;
  completedAtMs: number | null;
  errorMessage: string | null;
  createdAtMs: number;
};

type PredictionModelOption = {
  id: string;
  trainable: boolean;
  hasSnapshot: boolean;
  snapshotHorizons: number[];
  snapshotUpdatedAtMs: number | null;
};

type ConsolidationResponse = {
  checked?: number;
  consolidated?: number;
  rechecked?: number;
  reconsolidated?: number;
  totalConsolidated?: number;
  expiredRunCount?: number;
};

type CheckJob = {
  id: string;
  status: "running" | "completed" | "failed";
  phase: "check" | "recheck" | "done";
  expiredRunCount: number;
  checked: number;
  consolidated: number;
  rechecked: number;
  reconsolidated: number;
  totalConsolidated: number;
  activeRun: {
    id: string;
    runName: string;
    shortId: string;
  } | null;
  lastConsolidatedRun: {
    id: string;
    runName: string;
    shortId: string;
  } | null;
  errorMessage: string | null;
  completedAtMs: number | null;
};

type CheckMode = "new_only" | "all";

type RunScore = ConsolidatedStats["recentRunScores"][number];

type ConsolidatedStats = {
  totalRuns: number;
  completedRuns: number;
  evaluatedRuns: number;
  totalPredictions: number;
  evaluatedPredictions: number;
  overallAvgScore: number | null;
  overallMAE: number | null;
  overallHitRate: number | null;
  scoreDistribution: {
    excellent: number;
    good: number;
    fair: number;
    poor: number;
  };
  byModel: Array<{
    modelId: string;
    runCount: number;
    avgScore: number | null;
    mae: number | null;
    hitRate: number | null;
  }>;
  byIncidentType: Array<{
    incidentType: string;
    totalPredictions: number;
    evaluatedPredictions: number;
    avgScore: number | null;
    mae: number | null;
    hitRate: number | null;
  }>;
  recentRunScores: Array<{
    runId: string;
    runName: string;
    shortId: string;
    modelId: string;
    avgScore: number | null;
    mae: number | null;
    hitRate: number | null;
    completedAtMs: number | null;
  }>;
  calibration: CalibrationPoint[];
  daily: DailyPoint[];
  pendingEvaluation: {
    runs: number;
    predictions: number;
    nextWindowEndMs: number | null;
  };
};

type ListResponse = {
  runs?: PredictionRun[];
  models?: PredictionModelOption[];
  stats?: ConsolidatedStats;
};

function scoreColor(score: number | null): string {
  if (score == null) return "bg-white/10";
  if (score >= 0.8) return "bg-[color:var(--success)]";
  if (score >= 0.6) return "bg-[color:var(--success)]";
  if (score >= 0.4) return "bg-[color:var(--warning)]";
  return "bg-[color:var(--danger)]";
}

export function scoreTextColor(score: number | null): string {
  if (score == null) return "text-white/60";
  if (score >= 0.8) return "text-[color:var(--success)]";
  if (score >= 0.6) return "text-[color:var(--success)]";
  if (score >= 0.4) return "text-[color:var(--warning)]";
  return "text-[color:var(--danger)]";
}

export function pct(v: number | null): string {
  if (v == null) return "—";
  return `${(v * 100).toFixed(0)}%`;
}

export function count(v: number): string {
  return v.toLocaleString("en-CA");
}

function relativeTime(ms: number | null): string {
  if (ms == null) return "never";
  const diffSec = Math.max(0, (Date.now() - ms) / 1000);
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function runStatusLabel(
  run: PredictionRun,
  avgScore: number | null,
): { text: string; className: string } {
  if (run.status === "failed") return { text: "Failed", className: "text-(--danger)" };
  if (run.status === "pending") return { text: "Queued", className: "text-(--warning)" };
  if (run.status === "running") return { text: "Running", className: "text-(--info)" };
  if (avgScore != null) return { text: `${pct(avgScore)} accuracy`, className: scoreTextColor(avgScore) };
  if (run.windowEndMs > Date.now()) return { text: "Window still open", className: "text-(--info)" };
  return { text: "Waiting to be scored", className: "text-white/75" };
}

export function StatusBadge({ text, className }: { text: string; className: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium ${className}`}
    >
      {text}
    </span>
  );
}

export function StatCard({ label, value, sub }: { label: React.ReactNode; value: string; sub?: string }) {
  return (
    <div className="ui-card flex flex-col items-center justify-center px-3 py-3 text-center">
      <div className="text-[20px] font-bold leading-tight text-white/95">{value}</div>
      <div className="mt-0.5 text-[11px] text-white/70">{label}</div>
      {sub && <div className="mt-0.5 text-[10px] leading-3.5 text-white/55">{sub}</div>}
    </div>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-[13px] font-semibold text-white/90">{children}</h2>;
}

export function SectionIntro({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-[11px] leading-4 text-white/60">{children}</p>;
}

function ScoreBar({ score, height = 28 }: { score: number | null; height?: number }) {
  const w = score != null ? Math.max(2, score * 100) : 0;
  return (
    <div
      className="w-full overflow-hidden rounded bg-white/5"
      style={{ height }}
    >
      <div
        className={`h-full transition-all duration-300 ${scoreColor(score)}`}
        style={{ width: `${w}%`, opacity: score != null ? 0.85 : 0.2 }}
      />
    </div>
  );
}

const ScoreTrendChart = React.memo(function ScoreTrendChart({
  runs,
}: {
  runs: ConsolidatedStats["recentRunScores"];
}) {
  const scored = runs.filter((r) => r.avgScore != null);
  if (scored.length < 2) return null;
  const display = scored.slice(0, 30).reverse();
  const maxBars = display.length;
  return (
    <div className="flex items-end gap-px" style={{ height: 56 }}>
      {display.map((r) => {
        const h = Math.max(2, (r.avgScore ?? 0) * 56);
        const label = `${r.completedAtMs != null ? formatTorontoDateTime(r.completedAtMs) : r.runName}: ${pct(r.avgScore)}`;
        return (
          <div
            key={r.runId}
            role="img"
            aria-label={label}
            className="group relative flex-1"
            style={{ minWidth: 4, maxWidth: maxBars < 15 ? 16 : 8 }}
          >
            <div
              className={`w-full rounded-t transition-all ${scoreColor(r.avgScore)}`}
              style={{ height: h, opacity: 0.8 }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-black/90 px-2 py-1 text-[10px] text-white/80 group-hover:block">
              {label}
            </div>
          </div>
        );
      })}
    </div>
  );
});

const IncidentTypeTable = React.memo(function IncidentTypeTable({
  types,
}: {
  types: ConsolidatedStats["byIncidentType"];
}) {
  const [expanded, setExpanded] = useState(false);
  const display = expanded ? types : types.slice(0, 8);
  if (types.length === 0) return null;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px] text-[11px]">
          <thead>
            <tr className="border-b border-white/10 text-left text-white/60">
              <th scope="col" className="pb-1.5 pr-3 font-medium">Incident type</th>
              <th scope="col" className="pb-1.5 pr-3 text-right font-medium">Scored</th>
              <th scope="col" className="pb-1.5 pr-3 text-right font-medium">Accuracy</th>
              <th scope="col" className="pb-1.5 pr-3 text-right font-medium">Average miss</th>
              <th scope="col" className="pb-1.5 text-right font-medium">Hit rate</th>
            </tr>
          </thead>
          <tbody>
            {display.map((t) => (
              <tr key={t.incidentType} className="border-b border-white/5">
                <td className="py-1.5 pr-3 text-white/85">{t.incidentType}</td>
                <td className="py-1.5 pr-3 text-right whitespace-nowrap text-white/70">
                  {count(t.evaluatedPredictions)} of {count(t.totalPredictions)}
                </td>
                <td className={`py-1.5 pr-3 text-right font-medium ${scoreTextColor(t.avgScore)}`}>
                  {pct(t.avgScore)}
                </td>
                <td className="py-1.5 pr-3 text-right text-white/70">
                  {t.mae != null ? t.mae.toFixed(2) : "—"}
                </td>
                <td className="py-1.5 text-right text-white/70">{pct(t.hitRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {types.length > 8 && (
        <button
          type="button"
          className="mt-2 text-[11px] text-white/65 underline-offset-2 hover:text-white/85 hover:underline"
          aria-expanded={expanded}
          onClick={() => setExpanded((p) => !p)}
        >
          {expanded ? "Show fewer" : `Show all ${types.length} types`}
        </button>
      )}
    </div>
  );
});

const RunCard = React.memo(function RunCard({
  run,
  score,
}: {
  run: PredictionRun;
  score: RunScore | undefined;
}) {
  const status = runStatusLabel(run, score?.avgScore ?? null);
  return (
    <Link
      href={`/predictions/${run.id}`}
      className="ui-card flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-white/90">
          {formatTorontoRange(run.windowStartMs, run.windowEndMs)}
        </div>
        <div className="mt-1 text-[11px] leading-4 text-white/65">
          {run.horizonHours}-hour forecast · {run.triggeredBy === "cron" ? "Scheduled" : "Run by an admin"} ·{" "}
          <span className="font-mono">#{run.shortId}</span>
        </div>
        {score?.avgScore != null && (
          <div className="mt-2">
            <ScoreBar score={score.avgScore} height={4} />
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 sm:flex-col sm:items-end">
        <StatusBadge text={status.text} className={status.className} />
        {score?.mae != null && (
          <span className="text-[11px] text-white/65">Average miss {score.mae.toFixed(2)}</span>
        )}
      </div>
    </Link>
  );
});

function ScoreboardSkeleton() {
  return (
    <div className="ui-panel p-4">
      <Skeleton className="h-3.5 w-56" />
      <Skeleton className="mt-2 h-2.5 w-full max-w-[520px]" />
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="ui-card flex flex-col items-center gap-1.5 px-3 py-3">
            <Skeleton className="h-5 w-12" />
            <Skeleton className="h-2.5 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function PredictionsClient() {
  const token = useAccessToken();
  const authHeaders = useMemo<Record<string, string> | undefined>(
    () => (token ? { Authorization: `Bearer ${token}` } : undefined),
    [token],
  );
  const horizonId = useId();
  const checkModeId = useId();
  const statusFilterId = useId();
  const runLimitId = useId();

  const [runs, setRuns] = useState<PredictionRun[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [horizonHours, setHorizonHours] = useState(4);
  const modelId = "trained-v1";
  const [excludeRoadsideTests, setExcludeRoadsideTests] = useState(true);
  const [checking, setChecking] = useState(false);
  const [checkProgress, setCheckProgress] = useState<{
    label: string;
    done: number;
    total: number;
    percent: number;
  } | null>(null);
  const [checkJobId, setCheckJobId] = useState<string | null>(null);
  const [checkLiveRun, setCheckLiveRun] = useState<{
    active: CheckJob["activeRun"];
    lastConsolidated: CheckJob["lastConsolidatedRun"];
  } | null>(null);
  const finalizedCheckJobIdRef = useRef<string | null>(null);
  const [checkMode, setCheckMode] = useState<CheckMode>("new_only");
  const [models, setModels] = useState<PredictionModelOption[]>([
    { id: "baseline-v1", trainable: true, hasSnapshot: false, snapshotHorizons: [], snapshotUpdatedAtMs: null },
  ]);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<NoticeMessage | null>(null);
  const [runLimit, setRunLimit] = useState(5);
  const [stats, setStats] = useState<ConsolidatedStats | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    const url = new URL("/api/predictions", window.location.origin);
    if (statusFilter) url.searchParams.set("status", statusFilter);
    url.searchParams.set("limit", String(runLimit));
    url.searchParams.set("includeModels", "1");
    url.searchParams.set("includeStats", "1");
    setListLoading(true);
    try {
      const res = await fetchJson<ListResponse>(url.toString(), { cache: "no-store", signal });
      if (!res.ok) {
        setLoadError(res.message);
        return;
      }
      setLoadError(null);
      setRuns(res.data.runs ?? []);
      if (Array.isArray(res.data.models) && res.data.models.length > 0) {
        setModels(res.data.models);
      }
      if (res.data.stats) setStats(res.data.stats);
      setLoaded(true);
    } catch {
      return;
    } finally {
      if (!signal?.aborted) setListLoading(false);
    }
  }, [statusFilter, runLimit]);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      void load(controller.signal);
    }, 0);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [load]);

  const retryLoad = useCallback(() => {
    void load();
  }, [load]);

  const scoreByRunId = useMemo(
    () => new Map((stats?.recentRunScores ?? []).map((s) => [s.runId, s])),
    [stats],
  );

  const resetAll = useCallback(async () => {
    if (!token) return;
    setResetting(true);
    setMsg(null);
    try {
      const res = await fetchJson<{
        deletedRuns?: number;
        deletedPredictions?: number;
        deletedCheckJobs?: number;
        deletedActualCache?: number;
      }>("/api/predictions/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
        body: JSON.stringify({ confirm: true }),
      });
      if (!res.ok) {
        setMsg({ tone: "error", text: res.message });
        return;
      }
      const j = res.data;
      setMsg({
        tone: "success",
        text: `Reset complete — deleted ${j.deletedRuns ?? 0} runs, ${j.deletedPredictions ?? 0} predictions, ${j.deletedCheckJobs ?? 0} check jobs, ${j.deletedActualCache ?? 0} cached actuals.`,
      });
      setResetConfirm(false);
      await load();
    } finally {
      setResetting(false);
    }
  }, [token, authHeaders, load]);

  const triggerRun = useCallback(async () => {
    if (!token) return;
    setMsg(null);
    setRunning(true);
    try {
      const res = await fetchJson<{ run: PredictionRun }>("/api/predictions", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
        body: JSON.stringify({ modelId, horizonHours, excludeRoadsideTests }),
      });
      if (!res.ok) {
        setMsg({ tone: "error", text: res.message });
        return;
      }
      setMsg({ tone: "success", text: "Forecast created. It will be scored about a day after its window closes." });
      await load();
    } finally {
      setRunning(false);
    }
  }, [token, authHeaders, modelId, horizonHours, excludeRoadsideTests, load]);

  const checkAndConsolidate = useCallback(async () => {
    if (!token) return;
    setChecking(true);
    setMsg(null);
    setCheckProgress({ label: "Waiting for the scoring job to start", done: 0, total: 0, percent: 0 });
    try {
      const res = await fetchJson<
        | { checkJob?: CheckJob; message?: string }
        | (ConsolidationResponse & { message?: string })
      >("/api/predictions", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
        body: JSON.stringify({ action: "check", checkMode, modelId, horizonHours, excludeRoadsideTests }),
      });
      if (!res.ok) {
        setMsg({ tone: "error", text: res.message });
        setCheckProgress(null);
        return;
      }
      const j = res.data;
      const maybeJob = "checkJob" in j ? j.checkJob : null;
      if (!maybeJob?.id) {
        const fallback = j as ConsolidationResponse;
        setMsg({
          tone: "success",
          text: `Checked ${fallback.checked ?? 0}/${fallback.expiredRunCount ?? fallback.checked ?? 0} expired runs, consolidated ${fallback.consolidated ?? 0}, rechecked ${fallback.rechecked ?? 0}, reconsolidated ${fallback.reconsolidated ?? 0}. Total consolidations: ${fallback.totalConsolidated ?? 0}.`,
        });
        setCheckProgress({ label: "Done", done: 100, total: 100, percent: 100 });
        await load();
        return;
      }
      setCheckJobId(maybeJob.id);
      finalizedCheckJobIdRef.current = null;
      setMsg({ tone: "info", text: "Scoring job queued. Progress shows below once it starts." });
    } finally {
      setChecking(false);
    }
  }, [token, authHeaders, checkMode, modelId, horizonHours, excludeRoadsideTests, load]);

  const stopWatchingCheck = useCallback(() => {
    setCheckProgress(null);
    setCheckLiveRun(null);
    setCheckJobId(null);
  }, []);

  const applyCheckJobSnapshot = useCallback(
    async (job: CheckJob) => {
      const total = Math.max(1, job.expiredRunCount * 2);
      const doneRaw = job.checked + job.rechecked;
      const done = Math.max(0, Math.min(total, doneRaw));
      const percent = Math.round((done / total) * 100);
      const phaseLabel =
        job.phase === "recheck"
          ? "Rechecking runs"
          : job.phase === "done"
            ? "Finalizing"
            : "Checking runs";
      setCheckProgress({
        label: phaseLabel,
        done,
        total,
        percent,
      });
      setCheckLiveRun({
        active: job.activeRun ?? null,
        lastConsolidated: job.lastConsolidatedRun ?? null,
      });
      if (job.status !== "completed" && job.status !== "failed") return;
      if (finalizedCheckJobIdRef.current === job.id) return;
      finalizedCheckJobIdRef.current = job.id;
      if (job.status === "completed") {
        setMsg({
          tone: "success",
          text: `Checked ${job.checked}/${job.expiredRunCount} expired runs, consolidated ${job.consolidated}, rechecked ${job.rechecked}, reconsolidated ${job.reconsolidated}. Total consolidations: ${job.totalConsolidated}.`,
        });
        await load();
      } else {
        setMsg({ tone: "error", text: job.errorMessage ?? "Check & consolidate failed." });
      }
      setTimeout(() => {
        setCheckProgress(null);
        setCheckLiveRun(null);
        setCheckJobId(null);
      }, 1200);
    },
    [load],
  );

  useEffect(() => {
    if (!checkJobId) return;
    const sb = getSupabaseClient();
    if (!sb) return;
    const table = "prediction_check_jobs";
    const channel = sb
      .channel(`prediction-check-job:${checkJobId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table,
          filter: `id=eq.${checkJobId}`,
        },
        async (payload) => {
          const row = payload.new as Record<string, unknown>;
          const activeRun =
            row.active_run_id && row.active_run_name && row.active_run_short_id
              ? {
                  id: String(row.active_run_id),
                  runName: String(row.active_run_name),
                  shortId: String(row.active_run_short_id),
                }
              : null;
          const lastConsolidatedRun =
            row.last_consolidated_run_id &&
            row.last_consolidated_run_name &&
            row.last_consolidated_run_short_id
              ? {
                  id: String(row.last_consolidated_run_id),
                  runName: String(row.last_consolidated_run_name),
                  shortId: String(row.last_consolidated_run_short_id),
                }
              : null;
          await applyCheckJobSnapshot({
            id: checkJobId,
            status: String(row.status ?? "running") as CheckJob["status"],
            phase: String(row.phase ?? "check") as CheckJob["phase"],
            expiredRunCount: Number(row.expired_run_count ?? 0),
            checked: Number(row.checked ?? 0),
            consolidated: Number(row.consolidated ?? 0),
            rechecked: Number(row.rechecked ?? 0),
            reconsolidated: Number(row.reconsolidated ?? 0),
            totalConsolidated: Number(row.total_consolidated ?? 0),
            activeRun,
            lastConsolidatedRun,
            errorMessage: row.error_message ? String(row.error_message) : null,
            completedAtMs: row.completed_at ? Date.parse(String(row.completed_at)) : null,
          });
        },
      )
      .subscribe();
    return () => {
      void sb.removeChannel(channel);
    };
  }, [applyCheckJobSnapshot, checkJobId]);

  useEffect(() => {
    if (!checkJobId || !token) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetchJson<{ checkJob?: CheckJob }>("/api/predictions", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(authHeaders ?? {}) },
          body: JSON.stringify({ action: "check-job", checkJobId }),
        });
        if (!res.ok || !res.data.checkJob || cancelled) return;
        await applyCheckJobSnapshot(res.data.checkJob);
      } catch {}
    };
    void tick();
    const interval = setInterval(() => {
      void tick();
    }, 1500);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [applyCheckJobSnapshot, authHeaders, checkJobId, token]);

  const currentModel = models.find((m) => m.id === modelId);
  const scoredRunCount = stats?.recentRunScores.filter((r) => r.avgScore != null).length ?? 0;

  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
        <NavBar
          title="Predictions"
          subtitle="How well our crime forecasts match what was really reported."
        />

        {loadError && (
          <Notice tone="error" className="mt-4" onRetry={retryLoad}>
            {loadError}
          </Notice>
        )}

        <div className="mt-4 space-y-3" aria-busy={!loaded && listLoading}>
          {!loaded && listLoading && <ScoreboardSkeleton />}

          {stats && (
            <div className="ui-panel p-4">
              <SectionTitle>How accurate are the forecasts?</SectionTitle>
              <SectionIntro>
                Every 4 hours, and once a day at midnight (Toronto time), the model forecasts how many
                incidents of each type will be reported in each city during that{" "}
                <Term term="forecastWindow">window</Term>. About a day after a window closes, the
                forecast is scored against what was actually reported.
              </SectionIntro>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <StatCard
                  label={<Term term="accuracyScore">Accuracy score</Term>}
                  value={pct(stats.overallAvgScore)}
                  sub={stats.overallAvgScore != null ? "100% is perfect" : "Not scored yet"}
                />
                <StatCard
                  label={<Term term="averageMiss">Average miss</Term>}
                  value={stats.overallMAE != null ? stats.overallMAE.toFixed(2) : "—"}
                  sub={stats.overallMAE != null ? "incidents per forecast" : "Not scored yet"}
                />
                <StatCard
                  label={<Term term="hitRate">Hit rate</Term>}
                  value={pct(stats.overallHitRate)}
                  sub={stats.overallHitRate != null ? "higher is better" : "Not scored yet"}
                />
                <StatCard label="Forecast runs" value={count(stats.totalRuns)} sub={`${count(stats.completedRuns)} finished`} />
                <StatCard
                  label="Runs scored"
                  value={count(stats.evaluatedRuns)}
                  sub={`of ${count(stats.completedRuns)} finished`}
                />
                <StatCard
                  label="Forecasts scored"
                  value={count(stats.evaluatedPredictions)}
                  sub={`of ${count(stats.totalPredictions)} made`}
                />
              </div>
            </div>
          )}

          {stats && stats.evaluatedRuns === 0 && (
            <div className="ui-panel p-4">
              <SectionTitle>Nothing scored yet</SectionTitle>
              <SectionIntro>
                {stats.totalRuns === 0
                  ? "No forecasts have been made yet. The first one is made automatically at the start of the next forecast window."
                  : "A forecast can only be scored about a day after its window closes, once late-reported incidents are in."}
                {stats.pendingEvaluation.runs > 0 && (
                  <>
                    {" "}
                    <span className="text-white/85">
                      {count(stats.pendingEvaluation.runs)} run
                      {stats.pendingEvaluation.runs === 1 ? "" : "s"}
                    </span>{" "}
                    ({count(stats.pendingEvaluation.predictions)} forecasts) are waiting.
                  </>
                )}
                {stats.pendingEvaluation.nextWindowEndMs != null && (
                  <>
                    {" "}
                    The earliest window closes{" "}
                    <span className="text-white/85">
                      {formatTorontoDateTime(stats.pendingEvaluation.nextWindowEndMs)}
                    </span>
                    .
                  </>
                )}
              </SectionIntro>
            </div>
          )}

          {stats && stats.evaluatedRuns > 0 && (
            <>
              <div className="ui-panel p-4">
                <SectionTitle>Expected vs. reported incidents</SectionTitle>
                <SectionIntro>
                  For each day, the total number of incidents the forecasts expected next to how many
                  were actually reported. The closer the two lines, the better.
                </SectionIntro>
                <div className="mt-3">
                  <PredictedVsActualChart daily={stats.daily} />
                </div>
              </div>

              <div className="ui-panel p-4">
                <SectionTitle>
                  <Term term="calibration">Calibration</Term>
                </SectionTitle>
                <div className="mt-2">
                  <CalibrationChart bins={stats.calibration} />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="ui-panel p-4">
                  <SectionTitle>How runs scored</SectionTitle>
                  <SectionIntro>Each scored run, grouped by its accuracy score.</SectionIntro>
                  <div className="mt-3 space-y-2">
                    {([
                      ["Excellent (80% or more)", stats.scoreDistribution.excellent, "bg-[color:var(--success)]"],
                      ["Good (60–79%)", stats.scoreDistribution.good, "bg-[color:var(--success)]"],
                      ["Fair (40–59%)", stats.scoreDistribution.fair, "bg-[color:var(--warning)]"],
                      ["Poor (under 40%)", stats.scoreDistribution.poor, "bg-[color:var(--danger)]"],
                    ] as const).map(([label, n, color]) => {
                      const total = stats.evaluatedRuns || 1;
                      return (
                        <div key={label}>
                          <div className="mb-1 flex items-center justify-between text-[11px]">
                            <span className="text-white/70">{label}</span>
                            <span className="text-white/85">{count(n)} runs</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded bg-white/5">
                            <div
                              className={`h-full rounded transition-all ${color}`}
                              style={{ width: `${(n / total) * 100}%`, opacity: 0.8 }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="ui-panel p-4">
                  <SectionTitle>Recent scores</SectionTitle>
                  <SectionIntro>One bar per scored run, oldest on the left.</SectionIntro>
                  <div className="mt-3">
                    <ScoreTrendChart runs={stats.recentRunScores} />
                    {scoredRunCount < 2 && (
                      <div className="text-[11px] text-white/60">
                        The trend appears once at least 2 runs are scored.
                      </div>
                    )}
                  </div>
                  {stats.byModel.length > 0 && (
                    <>
                      <h3 className="mt-4 text-[12px] font-semibold text-white/85">By model</h3>
                      <div className="mt-2 space-y-2">
                        {stats.byModel.map((m) => (
                          <div key={m.modelId}>
                            <div className="mb-1 flex items-center justify-between text-[11px]">
                              <span className="text-white/75">{m.modelId}</span>
                              <span className={`font-medium ${scoreTextColor(m.avgScore)}`}>
                                {pct(m.avgScore)}
                              </span>
                            </div>
                            <ScoreBar score={m.avgScore} height={8} />
                            <div className="mt-1 text-[11px] text-white/60">
                              {count(m.runCount)} runs · Average miss {m.mae?.toFixed(2) ?? "—"} · Hit rate {pct(m.hitRate)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {stats.byIncidentType.length > 0 && (
                <div className="ui-panel p-4">
                  <SectionTitle>Accuracy by incident type</SectionTitle>
                  <div className="mt-3">
                    <IncidentTypeTable types={stats.byIncidentType} />
                  </div>
                </div>
              )}
            </>
          )}

          <div className="ui-panel p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <SectionTitle>Recent forecast runs</SectionTitle>
                <SectionIntro>Open a run to see each forecast next to what was reported.</SectionIntro>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:w-[300px]">
                <div>
                  <label htmlFor={statusFilterId} className="ui-label">
                    Status
                  </label>
                  <select
                    id={statusFilterId}
                    className="ui-select mt-1"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="">All</option>
                    <option value="pending">Queued</option>
                    <option value="running">Running</option>
                    <option value="completed">Finished</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={runLimitId} className="ui-label">
                    Show latest
                  </label>
                  <select
                    id={runLimitId}
                    className="ui-select mt-1"
                    value={runLimit}
                    onChange={(e) => setRunLimit(Number(e.target.value))}
                  >
                    <option value={5}>5</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={250}>250</option>
                    <option value={500}>500</option>
                  </select>
                </div>
              </div>
            </div>
            <div
              className={`mt-3 flex flex-col gap-2 transition-opacity ${loaded && listLoading ? "opacity-60" : ""}`}
              aria-busy={listLoading}
            >
              {!loaded ? (
                listLoading ? (
                  <SkeletonCardList rows={5} />
                ) : (
                  <div className="ui-card text-[12px] text-white/70">
                    Forecast runs couldn&apos;t be loaded.
                  </div>
                )
              ) : runs.length === 0 ? (
                <div className="ui-card text-[12px] text-white/70">
                  {statusFilter
                    ? "No runs match this status. Choose “All” to see every run."
                    : "No forecast runs yet. New ones are made automatically every 4 hours."}
                </div>
              ) : (
                runs.map((r) => <RunCard key={r.id} run={r} score={scoreByRunId.get(r.id)} />)
              )}
            </div>
            {loaded && runs.length >= runLimit && (
              <div className="mt-2 text-[11px] text-white/60">
                Showing the latest {runLimit} runs. Choose a larger number above to see more.
              </div>
            )}
          </div>

          <details className="ui-panel group p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg [&::-webkit-details-marker]:hidden">
              <div className="min-w-0">
                <h2 className="text-[13px] font-semibold text-white/90">Admin tools</h2>
                <p className="mt-1 text-[11px] leading-4 text-white/60">
                  Run a forecast by hand, re-score past runs, or reset everything. Requires an admin
                  account.
                </p>
              </div>
              <span aria-hidden className="shrink-0 text-[18px] leading-none text-white/70 transition-transform group-open:rotate-180">
                ▾
              </span>
            </summary>

            <div className="mt-4 space-y-3">
              {!token && (
                <div className="ui-card text-[12px] text-white/75">
                  <Link href="/login" className="text-white/90 underline underline-offset-2">
                    Sign in
                  </Link>{" "}
                  with an admin account to use these tools.
                </div>
              )}

              {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

              <div className="text-[11px] leading-4 text-white/65">
                Model {modelId}:{" "}
                {!currentModel ? (
                  "status unknown"
                ) : currentModel.hasSnapshot ? (
                  <span className="text-(--success)">
                    snapshot loaded ({currentModel.snapshotHorizons.join("h, ")}h), updated{" "}
                    {relativeTime(currentModel.snapshotUpdatedAtMs)}
                  </span>
                ) : !currentModel.trainable ? (
                  <span className="text-(--warning)">no snapshot — upload one from the Kaggle notebook</span>
                ) : (
                  "no snapshot yet — train in-app to populate"
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="ui-card flex flex-col gap-2">
                  <h3 className="text-[12px] font-semibold text-white/85">Run a forecast now</h3>
                  <div>
                    <label htmlFor={horizonId} className="ui-label">
                      Window length (hours, 1–24)
                    </label>
                    <input
                      id={horizonId}
                      className="ui-input mt-1"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={24}
                      value={horizonHours}
                      onChange={(e) => setHorizonHours(Number(e.target.value))}
                      disabled={!token || running}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[12px] text-white/75">
                    <input
                      type="checkbox"
                      className="ui-checkbox"
                      checked={excludeRoadsideTests}
                      onChange={(e) => setExcludeRoadsideTests(e.target.checked)}
                      disabled={!token || running}
                    />
                    Exclude roadside tests
                  </label>
                  <button
                    type="button"
                    className="ui-btn-primary"
                    onClick={() => void triggerRun()}
                    disabled={!token || running}
                    aria-busy={running}
                  >
                    {running && <span className="ui-spinner" aria-hidden />}
                    {running ? "Running forecast…" : "Run forecast"}
                  </button>
                </div>

                <div className="ui-card flex flex-col gap-2">
                  <h3 className="text-[12px] font-semibold text-white/85">Score finished runs</h3>
                  <div>
                    <label htmlFor={checkModeId} className="ui-label">
                      Which runs
                    </label>
                    <select
                      id={checkModeId}
                      className="ui-select mt-1"
                      value={checkMode}
                      onChange={(e) => setCheckMode(e.target.value as CheckMode)}
                      disabled={!token || checking || Boolean(checkJobId)}
                    >
                      <option value="new_only">Only runs not scored yet</option>
                      <option value="all">Re-score every run</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    className="ui-btn"
                    onClick={() => void checkAndConsolidate()}
                    disabled={!token || checking || Boolean(checkJobId)}
                    aria-busy={checking || Boolean(checkJobId)}
                  >
                    {(checking || checkJobId) && <span className="ui-spinner" aria-hidden />}
                    {checking || checkJobId ? "Scoring…" : "Check & consolidate"}
                  </button>
                  {checkProgress && (
                    <div role="status" className="text-[11px] text-white/75">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span>{checkProgress.label}</span>
                        {checkProgress.total > 0 && (
                          <span>
                            {checkProgress.done}/{checkProgress.total}
                          </span>
                        )}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded bg-white/10">
                        <div
                          className="h-full bg-(--accent) transition-all"
                          style={{
                            width: `${checkProgress.percent}%`,
                          }}
                        />
                      </div>
                      {(checkLiveRun?.active || checkLiveRun?.lastConsolidated) && (
                        <div className="mt-2 space-y-1">
                          {checkLiveRun.active && (
                            <div className="text-white/80">
                              Scoring: {checkLiveRun.active.runName}{" "}
                              <span className="font-mono text-white/60">#{checkLiveRun.active.shortId}</span>
                            </div>
                          )}
                          {checkLiveRun.lastConsolidated && (
                            <div className="text-white/70">
                              Last scored: {checkLiveRun.lastConsolidated.runName}{" "}
                              <span className="font-mono text-white/60">
                                #{checkLiveRun.lastConsolidated.shortId}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                      {checkJobId && (
                        <button
                          type="button"
                          className="mt-2 text-[11px] text-white/65 underline underline-offset-2 hover:text-white/85"
                          onClick={stopWatchingCheck}
                        >
                          Stop waiting
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="ui-divider" />

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[12px] font-semibold text-(--danger)">Danger zone</h3>
                  <p className="mt-1 text-[11px] leading-4 text-white/65">
                    Delete every forecast run, forecast, scoring job, and cached result. This cannot be
                    undone.
                  </p>
                </div>
                {!resetConfirm ? (
                  <button
                    type="button"
                    className="ui-btn shrink-0 text-(--danger)"
                    onClick={() => setResetConfirm(true)}
                    disabled={!token || resetting}
                  >
                    Reset all predictions
                  </button>
                ) : (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      className="ui-btn"
                      onClick={() => setResetConfirm(false)}
                      disabled={resetting}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="ui-btn-primary"
                      style={{ background: "var(--danger)" }}
                      onClick={() => void resetAll()}
                      disabled={!token || resetting}
                      aria-busy={resetting}
                    >
                      {resetting && <span className="ui-spinner" aria-hidden />}
                      {resetting ? "Resetting…" : "Confirm reset"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
