const isDev = Boolean(
  typeof import.meta !== "undefined" &&
    (import.meta as { env?: Record<string, unknown> }).env?.DEV
);

const canUsePerf =
  isDev &&
  typeof performance !== "undefined" &&
  typeof performance.mark === "function" &&
  typeof performance.measure === "function";

export function perfMark(name: string): void {
  if (!canUsePerf) return;
  try {
    performance.mark(`br:${name}`);
  } catch {
    // ignore invalid mark names
  }
}

export function perfMeasure(
  measureName: string,
  startMark: string,
  endMark?: string
): number | null {
  if (!canUsePerf) return null;
  try {
    const start = `br:${startMark}`;
    const end = endMark ? `br:${endMark}` : undefined;
    if (performance.getEntriesByName(start).length === 0) return null;
    if (end && performance.getEntriesByName(end).length === 0) return null;
    const entry = performance.measure(`br:${measureName}`, start, end);
    const ms = Math.round(entry.duration);
    if (ms >= 0) {
      console.debug(`[BriefReady:Perf] ${measureName}: ${ms}ms`);
    }
    return ms;
  } catch {
    return null;
  }
}
