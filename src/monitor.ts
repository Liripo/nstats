import { batch, cleanup, effect, signal, untracked } from "nsh";
import { platform } from "process";
import { sampleMac } from "./macos";
import { sampleWindows } from "./windows";
import type { HistoryPoint, Reading, Sampler, Settings, Status } from "./model";
import { mergeReadings, metrics, NetworkRate, recordSample, Schedule, secondsFor } from "./sampling";

export function createMonitor(settings: () => Settings, initialized: () => boolean, ranksVisible: () => boolean) {
  const sample = platform === "macos" ? sampleMac : platform === "windows" ? sampleWindows : null;
  const reading = signal<Reading | null>(null);
  const history = signal<HistoryPoint[]>([]);
  const updatedAt = signal<number | null>(null);
  const status = signal<Status>(sample ? "loading" : "unavailable");
  const rates = new NetworkRate();
  let stopped = false;
  let version = 0;
  let processVersion = 0;
  let ranksActive = false;

  // Windows uses one native sampler. Keep macOS top independent of network and disk sampling.
  function samplingLoop(keys: Sampler[]) {
    const plan = new Schedule(keys, platform === "windows");
    let timer: number | undefined;
    let running = false;
    let lastProcessVersion = -1;
    let lastError = "";

    function schedule() {
      clearTimeout(timer);
      if (!sample || stopped || running || settings().paused) return;
      const delay = plan.delay(performance.now());
      if (Number.isFinite(delay)) timer = setTimeout(collect, delay);
    }

    async function collect() {
      if (!sample || stopped || running || settings().paused) return;
      const due = plan.take(performance.now());
      if (!due.size) return schedule();
      running = true;
      const requestVersion = version;
      const rankVersion = processVersion;
      try {
        const next = await sample(due, lastProcessVersion !== rankVersion);
        if (stopped || requestVersion !== version) return;
        if (due.has("processes")) {
          lastProcessVersion = rankVersion;
          if (rankVersion !== processVersion || !ranksActive) due.delete("processes");
        }
        if (!due.size) return;
        if (due.has("network")) {
          next.network = rates.read(next.network, performance.now(), secondsFor(settings(), "network"));
        }
        const now = Date.now();
        batch(() => {
          reading.update(previous => mergeReadings(previous, next, due));
          history.update(points => recordSample(points, next, due, now));
          if ([...due].some(key => key !== "taskbar" && next[key] !== undefined)) {
            updatedAt.set(now);
            status.set("live");
          } else if (due.has("memory") && due.has("cpu") && due.has("network")) {
            status.set("unavailable");
          }
        });
        lastError = "";
      } catch (error) {
        if (stopped || requestVersion !== version) return;
        const message = String(error);
        if (message !== lastError) console.warn("NStats could not sample system metrics", message);
        lastError = message;
        if (due.has("network")) rates.reset();
        if (due.has("taskbar")) reading.update(prev => prev && { ...prev, taskbar: undefined });
        if (platform === "windows" || !reading()) status.set("unavailable");
      } finally {
        running = false;
        schedule();
      }
    }
    return {
      configure(value: Settings) { plan.configure(value, ranksActive); schedule(); },
      stop() { clearTimeout(timer); },
    };
  }
  const loops = platform === "macos"
    ? [samplingLoop(["cpu", "memory", "processes"]), samplingLoop(["network", "diskIO", "disks", "gpu"])]
    : [samplingLoop([...metrics, "taskbar"])];
  let paused = false;
  effect(() => {
    if (!initialized()) return;
    const value = settings();
    const wanted = !value.paused && ranksVisible();
    untracked(() => {
      if (value.paused !== paused) {
        paused = value.paused;
        version++;
        rates.reset();
        status.set(paused ? "paused" : sample ? "loading" : "unavailable");
      }
      if (wanted !== ranksActive) {
        ranksActive = wanted;
        processVersion++;
        if (!wanted && !paused && reading()?.processes) {
          reading.update(previous => ({ ...previous, processes: undefined }));
        }
      }
      for (const loop of loops) loop.configure(value);
    });
  });

  cleanup(() => {
    stopped = true;
    for (const loop of loops) loop.stop();
  });
  return { reading, history, status, updatedAt };
}
