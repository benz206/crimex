export type ForecastWindow = {
  horizonHours: number;
  windowStartMs: number;
  windowEndMs: number;
};

const HOUR_MS = 60 * 60 * 1000;

const torontoHour = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  hour: "numeric",
  hourCycle: "h23",
});

function window(startMs: number, horizonHours: number): ForecastWindow {
  return { horizonHours, windowStartMs: startMs, windowEndMs: startMs + horizonHours * HOUR_MS };
}

export function forecastWindowsStartingAt(nowMs: number): ForecastWindow[] {
  const hourStartMs = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const localHour = Number(torontoHour.format(new Date(hourStartMs))) % 24;
  const windows: ForecastWindow[] = [];
  if (localHour % 4 === 0) windows.push(window(hourStartMs, 4));
  if (localHour === 0) windows.push(window(hourStartMs, 24));
  return windows;
}

export function leadWindowIssuedAt(nowMs: number): ForecastWindow | null {
  const hourStartMs = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  if (Number(torontoHour.format(new Date(hourStartMs))) % 24 !== 12) return null;
  return window(hourStartMs + 12 * HOUR_MS, 24);
}

export function adHocWindow(nowMs: number, horizonHours: number): ForecastWindow {
  return window(nowMs, horizonHours);
}
