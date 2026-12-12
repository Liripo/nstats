import type { HistoryPoint, ProcessReading } from "./model";

type Capacity = { used: number; total: number };

export function usagePercent(item?: Partial<Capacity>) {
  if (item?.used === undefined || item.total === undefined || item.total <= 0) return undefined;
  return item.used / item.total * 100;
}

export function freeBytes(item?: Capacity & { free?: number }) {
  return item && (item.free ?? item.total - item.used);
}

export type ProcessMetric = "cpu" | "memory";

function processOrder(by: ProcessMetric) {
  return (a: ProcessReading, b: ProcessReading) => (b[by] ?? -1) - (a[by] ?? -1) || a.pid - b.pid;
}

export function rankProcesses(processes: readonly ProcessReading[] | undefined, by: ProcessMetric) {
  // Keep unmeasured processes at the bottom of the full list and preserve the sample's order.
  return [...(processes ?? [])].sort(processOrder(by));
}

export function topProcesses(processes: readonly ProcessReading[] | undefined, by: ProcessMetric, limit: number) {
  const top: ProcessReading[] = [];
  if (!processes || limit <= 0) return top;
  const compare = processOrder(by);
  // Cards show at most eight rows. Only insert candidates that make the cut.
  for (const item of processes) {
    if (item[by] === undefined || (top.length === limit && compare(item, top[limit - 1]) >= 0)) continue;
    let i = top.length;
    while (i && compare(item, top[i - 1]) < 0) i--;
    top.splice(i, 0, item);
    if (top.length > limit) top.pop();
  }
  return top;
}

export function nearestPoint(points: readonly HistoryPoint[], time: number): HistoryPoint | undefined {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].at < time) lo = mid + 1;
    else hi = mid;
  }
  const left = points[lo - 1], right = points[lo];
  return !right || (left && time - left.at <= right.at - time) ? left : right;
}

export function historyStats(points: readonly HistoryPoint[], key: Exclude<keyof HistoryPoint, "at">) {
  let peak: number | undefined;
  let sum = 0;
  let count = 0;
  for (const point of points) {
    const value = point[key];
    if (value === undefined) continue;
    if (peak === undefined || value > peak) peak = value;
    sum += value;
    count++;
  }
  return { peak, average: count ? sum / count : undefined };
}
