import type { HistoryPoint, Interval, Metric, NetworkReading, Reading, Sampler, Settings } from "./model";
import { usagePercent } from "./readings";

export const intervals: Interval[] = [1, 2, 5, 10, 15, 30, 60];
export const metricLabels = {
  cpu: "metric.cpu", memory: "metric.memory", network: "metric.network", gpu: "metric.gpu",
  diskIO: "metric.diskIO", disks: "metric.disks", processes: "nav.ranking",
} as const satisfies Record<Metric, string>;
export const metrics = Object.keys(metricLabels) as Metric[];
const slower: Partial<Record<Metric, Interval>> = { disks: 10 };
const earlyWindowsRates = new Set<Sampler>(["cpu", "gpu", "network", "processes"]);
type Timing = Pick<Settings, "interval" | "intervals">;

export function validTiming(value: Partial<Timing> | null): Timing {
  // The original UI saved 2 seconds even when the user only changed appearance.
  const legacyDefault = !value?.intervals && value?.interval === 2;
  const interval = !legacyDefault && value?.interval && intervals.includes(value.interval) ? value.interval : 1;
  const overrides: Timing["intervals"] = {};
  for (const key of metrics) {
    const seconds = value?.intervals?.[key];
    if (seconds && intervals.includes(seconds)) overrides[key] = seconds;
  }
  return { interval, intervals: overrides };
}

export function secondsFor(settings: Timing, key: Sampler): Interval {
  if (key === "taskbar") return 1;
  return settings.intervals[key] ?? slower[key] ?? settings.interval;
}

export function processDemand(page: string) {
  return page === "overview" || page === "processes" || page === "cpu" || page === "memory";
}

// Coalesce readers with the same deadline without rounding slower readers to the fastest interval.
export class Schedule {
  private next = new Map<Sampler, number>();
  private periods = new Map<Sampler, number>();
  private baselines = new Map<Sampler, number>();

  constructor(private keys: Sampler[], private primeWindowsRates = false) {}

  configure(settings: Timing & Pick<Settings, "taskbarWidget" | "paused">, processes: boolean) {
    for (const key of this.keys) {
      const enabled = !settings.paused && (key !== "processes" || processes)
        && (key !== "taskbar" || settings.taskbarWidget);
      const period = secondsFor(settings, key) * 1000;
      if (!enabled) {
        this.next.delete(key);
        this.periods.delete(key);
        this.baselines.delete(key);
      } else if (this.periods.get(key) !== period) {
        if (this.primeWindowsRates && !this.periods.has(key) && earlyWindowsRates.has(key)) {
          this.baselines.set(key, 0);
        }
        this.periods.set(key, period);
        this.next.set(key, 0);
      }
    }
  }

  take(now: number) {
    const due = new Set<Sampler>();
    for (const [key, deadline] of this.next) {
      // One early delta after activation. Leave regular deadlines aligned with the taskbar.
      const baseline = this.baselines.get(key);
      if (baseline === 0) this.baselines.set(key, now + 400);
      else if (baseline !== undefined && baseline <= now + 15) {
        this.baselines.delete(key);
        due.add(key);
      }
      if (deadline > now + 15) continue;
      const period = this.periods.get(key)!;
      due.add(key);
      const start = deadline > 0 && now - deadline < 100 ? deadline : now;
      this.next.set(key, start + period);
    }
    return due;
  }

  delay(now: number) {
    return Math.max(0, Math.min(...this.next.values(), ...this.baselines.values()) - now);
  }
}

export function mergeReadings(previous: Reading | null, update: Reading, due: Set<Sampler>) {
  const result = { ...previous };
  for (const key of due) {
    // A requested but unavailable reading must clear its previous value.
    delete result[key];
    if (key === "cpu") result.cpuDetail = update.cpuDetail;
    if (update[key] !== undefined) Object.assign(result, { [key]: update[key] });
  }
  return result;
}

export class NetworkRate {
  private last?: { data: NetworkReading; time: number };

  reset() { this.last = undefined; }

  read(network: NetworkReading | undefined, now: number, interval: number) {
    const previous = this.last;
    this.last = network ? { data: network, time: now } : undefined;
    if (!network || !previous) return network;
    const data = previous.data;
    const elapsed = (now - previous.time) / 1000;
    if (elapsed <= 0 || elapsed > Math.max(10, interval * 3) ||
        (network.source ?? network.name) !== (data.source ?? data.name) ||
        network.received < data.received || network.sent < data.sent) return network;
    return {
      ...network,
      download: (network.received - data.received) / elapsed,
      upload: (network.sent - data.sent) / elapsed,
    };
  }
}

export function recordSample(points: HistoryPoint[], data: Reading, due: Set<Sampler>, at: number) {
  const point: HistoryPoint = { at };
  if (due.has("cpu")) point.cpu = data.cpu;
  if (due.has("memory")) point.memory = usagePercent(data.memory);
  if (due.has("gpu")) point.gpu = data.gpu?.usage;
  if (due.has("network")) {
    point.upload = data.network?.upload;
    point.download = data.network?.download;
  }
  if (due.has("diskIO")) {
    point.diskRead = data.diskIO?.read;
    point.diskWrite = data.diskIO?.write;
  }
  if (Object.keys(point).length === 1) return points;
  // Samples are ordered. Normally only one entry expires, even for a full five-minute window.
  let start = 0, end = points.length;
  while (start < end && points[start].at <= at - 300000) start++;
  while (end > start && points[end - 1].at > at) end--;
  const next = points.slice(start, end);
  next.push(point);
  return next;
}
