"use client";

import { useAccessToken } from "@/lib/useAccessToken";
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { NavBar } from "@/components/NavBar";
import { Notice } from "@/components/Notice";
import { Skeleton } from "@/components/Skeleton";
import { Term } from "@/components/Term";
import { fetchJson } from "@/lib/fetchJson";
import { formatTorontoDateTime, formatTorontoRange } from "@/lib/time";
import { computeStats } from "@/lib/predictions/domain/stats";
import {
  SectionIntro,
  SectionTitle,
  StatCard,
  StatusBadge,
  count,
  pct,
  runStatusLabel,
  scoreTextColor,
  type PredictionRun,
} from "../ui";

type Prediction = {
  id: string;
  runId: string;
  incidentType: string;
  city: string | null;
  predictedCount: number;
  actualCount: number | null;
  confidence: number | null;
  score: number | null;
  lat: number | null;
  lng: number | null;
  actualLat: number | null;
  actualLng: number | null;
  evaluatedAtMs: number | null;
  createdAtMs: number;
};

const SCORING_DELAY_MS = 24 * 60 * 60 * 1000;

function DetailRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <>
      <dt className="text-white/60">{label}</dt>
      <dd className="min-w-0 text-white/90">{children}</dd>
    </>
  );
}

const PredictionRow = memo(function PredictionRow({ p }: { p: Prediction }) {
  const miss = p.actualCount != null ? Math.abs(p.predictedCount - p.actualCount) : null;
  return (
    <tr className="border-b border-white/5">
      <td className="py-2 pr-4 text-white/90">{p.incidentType}</td>
      <td className="py-2 pr-4 whitespace-nowrap text-white/75">{p.city ?? "—"}</td>
      <td className="py-2 pr-4 text-right text-white/90">{p.predictedCount}</td>
      <td className="py-2 pr-4 text-right text-white/90">{p.actualCount ?? "—"}</td>
      <td className="py-2 pr-4 text-right text-white/75">{miss ?? "—"}</td>
      <td className={`py-2 pr-4 text-right ${scoreTextColor(p.score)}`}>{pct(p.score)}</td>
      <td className="py-2 text-right text-white/75">{pct(p.confidence)}</td>
    </tr>
  );
});

function DetailSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <span className="sr-only" role="status">
        Loading forecast…
      </span>
      <div className="ui-panel p-4">
        <Skeleton className="h-3.5 w-48" />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="ui-card flex flex-col items-center gap-1.5 px-3 py-3">
              <Skeleton className="h-5 w-12" />
              <Skeleton className="h-2.5 w-20" />
            </div>
          ))}
        </div>
      </div>
      <div className="ui-panel p-4">
        <Skeleton className="h-3.5 w-32" />
        <div className="mt-3 grid grid-cols-[minmax(0,120px)_minmax(0,1fr)] gap-x-6 gap-y-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="contents">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-40" />
            </div>
          ))}
        </div>
      </div>
      <div className="ui-panel p-4">
        <Skeleton className="h-3.5 w-56" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-3 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function PredictionDetailClient({ runId }: { runId: string }) {
  useAccessToken();
  const [run, setRun] = useState<PredictionRun | null>(null);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError(null);
    try {
      const res = await fetchJson<{ run: PredictionRun; predictions?: Prediction[] }>(
        `/api/predictions/${runId}`,
        { cache: "no-store", signal },
      );
      if (!res.ok) {
        setError({ message: res.message, notFound: res.status === 404 });
        return;
      }
      setRun(res.data.run);
      setPredictions(res.data.predictions ?? []);
    } catch {
      return;
    }
  }, [runId]);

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

  const retry = useCallback(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => computeStats(predictions), [predictions]);

  const status = run ? runStatusLabel(run, stats?.avgScore ?? null) : null;

  return (
    <div className="min-h-dvh w-full bg-black">
      <div className="mx-auto min-h-dvh w-full max-w-[920px] p-3">
        <NavBar
          title={run ? `${run.horizonHours}-hour forecast` : "Forecast"}
          subtitle={run ? formatTorontoRange(run.windowStartMs, run.windowEndMs) : undefined}
          backHref="/predictions"
          backLabel="All forecasts"
        />

        {error ? (
          error.notFound ? (
            <Notice tone="info" className="mt-4">
              This forecast run doesn&apos;t exist or was deleted.{" "}
              <Link href="/predictions" className="underline underline-offset-2">
                See all forecasts
              </Link>
            </Notice>
          ) : (
            <Notice tone="error" className="mt-4" onRetry={retry}>
              {error.message}
            </Notice>
          )
        ) : !run || !status ? (
          <div className="mt-4">
            <DetailSkeleton />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="ui-panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionTitle>How did this forecast do?</SectionTitle>
                <StatusBadge text={status.text} className={status.className} />
              </div>
              {stats ? (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <StatCard
                    label={<Term term="accuracyScore">Accuracy score</Term>}
                    value={pct(stats.avgScore)}
                    sub="100% is perfect"
                  />
                  <StatCard
                    label={<Term term="averageMiss">Average miss</Term>}
                    value={stats.mae.toFixed(2)}
                    sub="incidents per forecast"
                  />
                  <StatCard
                    label={<Term term="hitRate">Hit rate</Term>}
                    value={pct(stats.hitRate)}
                    sub="higher is better"
                  />
                  <StatCard
                    label="Forecasts scored"
                    value={count(stats.evaluatedCount)}
                    sub={`of ${count(stats.total)} made`}
                  />
                </div>
              ) : (
                <SectionIntro>
                  {run.status === "failed"
                    ? "This run failed, so it has nothing to score."
                    : run.status !== "completed"
                      ? "This run hasn't finished yet."
                      : predictions.length === 0
                        ? "This run made no forecasts, so there is nothing to score."
                        : `Not scored yet. Forecasts are scored about a day after the window closes, so incidents reported late still count. Expected after ${formatTorontoDateTime(run.windowEndMs + SCORING_DELAY_MS)}.`}
                </SectionIntro>
              )}
            </div>

            <div className="ui-panel p-4">
              <SectionTitle>About this run</SectionTitle>
              <dl className="mt-3 grid grid-cols-[minmax(0,120px)_minmax(0,1fr)] gap-x-6 gap-y-2 text-[12px]">
                <DetailRow label={<Term term="forecastWindow">Window</Term>}>
                  {formatTorontoRange(run.windowStartMs, run.windowEndMs)}
                </DetailRow>
                <DetailRow label="Length">{run.horizonHours} hours</DetailRow>
                <DetailRow label="Model">{run.modelId}</DetailRow>
                <DetailRow label="Started by">
                  {run.triggeredBy === "cron" ? "Schedule" : "An admin"}
                </DetailRow>
                <DetailRow label="Created">{formatTorontoDateTime(run.createdAtMs)}</DetailRow>
                <DetailRow label="Finished">
                  {run.completedAtMs != null ? formatTorontoDateTime(run.completedAtMs) : "—"}
                </DetailRow>
                <DetailRow label="Reference">
                  <span className="font-mono">#{run.shortId}</span>
                </DetailRow>
                {run.errorMessage && (
                  <DetailRow label="Error">
                    <span className="text-(--danger)">{run.errorMessage}</span>
                  </DetailRow>
                )}
              </dl>
            </div>

            <div className="ui-panel p-4">
              <SectionTitle>Forecasts by incident type and city ({count(predictions.length)})</SectionTitle>
              <SectionIntro>
                Expected is how many incidents the model forecast. Reported is how many were really
                reported in the window. Miss is the difference.
              </SectionIntro>
              {predictions.length === 0 ? (
                <div className="mt-3 ui-card text-[12px] text-white/70">
                  This run made no forecasts.
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[560px] text-[12px]">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-white/60">
                        <th scope="col" className="pb-2 pr-4 font-medium">Incident type</th>
                        <th scope="col" className="pb-2 pr-4 font-medium">City</th>
                        <th scope="col" className="pb-2 pr-4 font-medium text-right">Expected</th>
                        <th scope="col" className="pb-2 pr-4 font-medium text-right">Reported</th>
                        <th scope="col" className="pb-2 pr-4 font-medium text-right">Miss</th>
                        <th scope="col" className="pb-2 pr-4 font-medium text-right">Score</th>
                        <th scope="col" className="pb-2 font-medium text-right">
                          <Term term="forecastConfidence">Confidence</Term>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {predictions.map((p) => (
                        <PredictionRow key={p.id} p={p} />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
