import type { IncidentDataPort, PredictionModelPort, PredictionRepo } from "../ports";
import { ValidationError } from "../errors";
import type { ActualIncident, ModelState, TriggerType } from "../../domain/types";
import type { ForecastWindow } from "../../domain/windows";

const PREDICTION_LOG_ENABLED = process.env.PREDICTION_DEBUG === "1";

function makeLogger(runShortId: string) {
  const t0 = Date.now();
  let lastTick = t0;
  const fmt = (ms: number) =>
    ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(2)}s`;
  return {
    phase(name: string, extra?: Record<string, unknown>) {
      if (!PREDICTION_LOG_ENABLED) return;
      const now = Date.now();
      const sinceStart = fmt(now - t0);
      const sinceLast = fmt(now - lastTick);
      lastTick = now;
      const tag = `[run ${runShortId}] [+${sinceStart} Δ${sinceLast}]`;
      if (extra) console.log(`${tag} ▶ ${name}`, extra);
      else console.log(`${tag} ▶ ${name}`);
    },
    info(msg: string, extra?: Record<string, unknown>) {
      if (!PREDICTION_LOG_ENABLED) return;
      const tag = `[run ${runShortId}]   `;
      if (extra) console.log(`${tag}${msg}`, extra);
      else console.log(`${tag}${msg}`);
    },
    warn(msg: string, extra?: unknown) {
      if (!PREDICTION_LOG_ENABLED) return;
      const tag = `[run ${runShortId}]   `;
      if (extra !== undefined) console.warn(`${tag}${msg}`, extra);
      else console.warn(`${tag}${msg}`);
    },
    done(name: string, extra?: Record<string, unknown>) {
      if (!PREDICTION_LOG_ENABLED) return;
      const total = fmt(Date.now() - t0);
      const tag = `[run ${runShortId}] [total ${total}]`;
      if (extra) console.log(`${tag} ✓ ${name}`, extra);
      else console.log(`${tag} ✓ ${name}`);
    },
    fail(name: string, err: unknown) {
      const total = fmt(Date.now() - t0);
      const tag = `[run ${runShortId}] [total ${total}]`;
      console.error(`${tag} ✗ ${name}`, err);
    },
  };
}

const HISTORY_WEEKS = 8;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function fetchForecastHistory(
  incidentData: IncidentDataPort,
  windowStartMs: number,
  excludeRoadsideTests = true,
): Promise<ActualIncident[]> {
  return incidentData.fetchActualRaw({
    windowStartMs: windowStartMs - HISTORY_WEEKS * WEEK_MS,
    windowEndMs: windowStartMs,
    excludeRoadsideTests,
  });
}

export async function runPrediction(
  deps: {
    predictionRepo: PredictionRepo;
    model: PredictionModelPort;
  },
  input: {
    window: ForecastWindow;
    rawIncidents: ActualIncident[];
    triggeredBy: TriggerType;
    createdBy: string | null;
    issuedAtMs?: number;
  },
) {
  const { horizonHours, windowStartMs, windowEndMs } = input.window;
  if (horizonHours < 1 || horizonHours > 24) {
    throw new ValidationError("horizonHours must be between 1 and 24");
  }

  if (PREDICTION_LOG_ENABLED) console.log(
    `[runPrediction] starting model=${deps.model.id} horizon=${horizonHours}h trigger=${input.triggeredBy}`,
  );

  const run = await deps.predictionRepo.createRun({
    modelId: deps.model.id,
    horizonHours,
    windowStartMs,
    windowEndMs,
    triggeredBy: input.triggeredBy,
    createdBy: input.createdBy,
  });

  const log = makeLogger(run.shortId);
  log.phase("run row created", { id: run.id, shortId: run.shortId });

  try {
    await deps.predictionRepo.updateRunStatus(run.id, "running");
    log.phase("status → running");

    let state: ModelState | null = null;
    if (deps.model.usesSnapshot) {
      log.phase("loading snapshot");
      const snapshot = await deps.predictionRepo.getModelStateSnapshot(deps.model.id, horizonHours);
      if (snapshot) {
        state = snapshot.state;
        log.info(`snapshot loaded from ${snapshot.source} (updated ${new Date(snapshot.updatedAtMs).toISOString()})`);
      } else {
        log.warn(`no snapshot found for ${deps.model.id} h=${horizonHours} — predict will return []`);
      }
    }

    log.phase("running model.predict()", { rawIncidents: input.rawIncidents.length });
    const rawOutputs = await deps.model.predict({
      horizonHours,
      windowStartMs,
      windowEndMs,
      issuedAtMs: input.issuedAtMs,
      rawIncidents: input.rawIncidents,
      state,
    });
    const outputs = rawOutputs.filter((o) => (o.predictedRate ?? o.predictedCount) > 0);
    log.info(`model produced ${rawOutputs.length} output(s), ${outputs.length} with a positive rate`);

    log.phase("inserting predictions");
    await deps.predictionRepo.insertPredictions(
      run.id,
      outputs.map((o) => ({
        runId: run.id,
        incidentType: o.incidentType,
        city: o.city,
        predictedCount: o.predictedCount,
        predictedRate: o.predictedRate ?? o.predictedCount,
        confidence: o.confidence,
        lat: o.lat,
        lng: o.lng,
      })),
    );

    await deps.predictionRepo.updateRunStatus(run.id, "completed");
    log.done("run completed", { predictionsWritten: outputs.length });
    return await deps.predictionRepo.getRun(run.id);
  } catch (e) {
    log.fail("run failed", e);
    const msg = e instanceof Error ? e.message : "Unknown error";
    await deps.predictionRepo.updateRunStatus(run.id, "failed", msg);
    throw e;
  }
}
