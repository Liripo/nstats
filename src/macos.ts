import { run } from "process";
import type { ProcessReading, Reading, Sampler } from "./model";

const command = {
  top: "/usr/bin/top",
  sysctl: "/usr/sbin/sysctl",
  df: "/bin/df",
  netstat: "/usr/sbin/netstat",
  route: "/sbin/route",
  ioreg: "/usr/sbin/ioreg",
  profiler: "/usr/sbin/system_profiler",
};

async function output(path: string, args: string[], timeoutMs = 2500, allowPartial = false): Promise<string> {
  try {
    const result = await run(path, args, { timeoutMs });
    return result.code === 0 || allowPartial ? result.stdout : "";
  } catch {
    return "";
  }
}

function number(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const result = Number(value.includes(",") ? value.replace(",", ".") : value);
  return Number.isFinite(result) ? result : undefined;
}

function percent(value: number | undefined): number | undefined {
  return value !== undefined && value >= 0 && value <= 100 ? value : undefined;
}

function bytes(value: string | undefined): number | undefined {
  const amount = value?.match(/^([\d.,]+)\s*([BKMGTPE]?)B?(?:[+-])?$/i);
  if (!amount) return undefined;
  const size = number(amount[1]);
  const exponent = Math.max(0, "BKMGTPE".indexOf(amount[2].toUpperCase()));
  return size === undefined ? undefined : size * 1024 ** exponent;
}

type Volume = NonNullable<Reading["disks"]>[number];
type StorageDetails = { name?: string; health?: string };
let storageDetails = new Map<string, StorageDetails>();

// top prints CPU time as MM:SS.hh, HH:MM:SS or whole hours for long-running processes.
function cpuSeconds(time: string) {
  const minutes = time.match(/^(\d+):(\d+(?:[.,]\d+)?)$/);
  if (minutes) return Number(minutes[1]) * 60 + Number(minutes[2].replace(",", "."));
  const clock = time.match(/^(\d+):(\d+):(\d+)$/);
  if (clock) return (Number(clock[1]) * 60 + Number(clock[2])) * 60 + Number(clock[3]);
  const hours = time.match(/^(\d+)\s+hrs$/);
  return hours ? Number(hours[1]) * 3600 : undefined;
}

function parseProcesses(sample: string, hasCpu: boolean): ProcessReading[] {
  const sampledAt = Date.now();
  const processes: ProcessReading[] = [];
  const processRow = /^\s*(\d+)\s+(\d+|-)\s+([\d.,]+%?|-|N\/A)\s+(\S+)\s+(\S+)\s+(\d+\s+hrs|\S+)\s+(.+?)\s*$/;
  for (const line of sample.split("\n")) {
    const row = processRow.exec(line);
    if (!row) continue;
    const [, pid, parent, cpu, memory, threads, time, name] = row;
    processes.push({
      pid: Number(pid), parentPid: number(parent), name, sampledAt,
      cpu: hasCpu ? number(cpu.endsWith("%") ? cpu.slice(0, -1) : cpu) : undefined,
      memory: bytes(memory),
      threads: number(threads.match(/^\d+/)?.[0]),
      cpuSeconds: cpuSeconds(time),
    });
  }
  return processes;
}

function uptimeFromSysctl(text: string): number | undefined {
  const match = text.match(/^kern\.boottime:[ \t]*\{\s*sec\s*=\s*(\d+),\s*usec\s*=\s*(\d+)\s*\}/m);
  if (!match) return undefined;
  const seconds = Number(match[1]);
  const microseconds = Number(match[2]);
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || microseconds >= 1_000_000) return undefined;
  const elapsed = (Date.now() - seconds * 1_000 - microseconds / 1_000) / 1_000;
  return elapsed >= 0 ? Math.floor(elapsed) : undefined;
}

function parseTop(top: string, totals: string, rank: boolean): Pick<Reading, "cpu" | "cpuDetail" | "memory" | "processes"> {
  const samples = Array.from(top.matchAll(/^CPU usage:/gm));
  const cpuSample = samples.length > 1 ? top.slice(samples[samples.length - 1].index) : "";
  const cpuLine = cpuSample.match(/^CPU usage:([^\n]*)/m)?.[1];
  const user = percent(number(cpuLine?.match(/(?:^|,)\s*([+-]?[\d.,]+)%\s+user\b/)?.[1]));
  const system = percent(number(cpuLine?.match(/(?:^|,)\s*([+-]?[\d.,]+)%\s+sys\b/)?.[1]));
  const idle = percent(number(cpuLine?.match(/(?:^|,)\s*([+-]?[\d.,]+)%\s+idle\b/)?.[1]));
  const hasLoad = user !== undefined || system !== undefined || idle !== undefined;
  const uptimeSeconds = uptimeFromSysctl(totals);
  const physical = (cpuSample || top).match(/^PhysMem:([^\n]*)/m)?.[1];
  const used = bytes(physical?.match(/^\s*([\d.,]+[BKMGTPE]?)\s+used/i)?.[1]);
  const free = bytes(physical?.match(/([\d.,]+[BKMGTPE]?)\s+unused/i)?.[1]);
  const logicalCores = number(totals.match(/^hw\.logicalcpu:\s*(\d+)$/m)?.[1]);
  const model = totals.match(/^machdep\.cpu\.brand_string:\s*(.+)$/m)?.[1]?.trim();
  const frequency = number(totals.match(/^hw\.cpufrequency:\s*(\d+)$/m)?.[1]);
  const total = number(totals.match(/^hw\.memsize:\s*(\d+)$/m)?.[1]);
  const swap = totals.match(/^vm\.swapusage:.*?\bused\s*=\s*([\d.,]+[BKMGTPE])/im);
  const pressureLevel = totals.match(/^kern\.memorystatus_vm_pressure_level:\s*(\d+)$/m)?.[1];
  const pressure = ({ "1": "Normal", "2": "Elevated", "4": "Critical" } as Record<string, string>)[pressureLevel ?? ""];
  return {
    cpu: idle === undefined ? undefined : 100 - idle,
    cpuDetail: model || logicalCores || frequency || hasLoad || uptimeSeconds !== undefined ? {
      model,
      logicalCores,
      frequencyMHz: frequency ? frequency / 1_000_000 : undefined,
      system,
      user,
      idle,
      uptimeSeconds,
    } : undefined,
    memory: total && used !== undefined ? {
      used: Math.min(used, total),
      total,
      free: free === undefined ? undefined : Math.min(free, total),
      swapUsed: bytes(swap?.[1]),
      pressure,
    } : undefined,
    processes: rank && top ? parseProcesses(cpuSample || top, !!cpuSample) : undefined,
  };
}

function disksFromDf(text: string): Volume[] | undefined {
  if (!text.trim()) return undefined;
  const volumes: Volume[] = [];
  for (const line of text.split("\n")) {
    const row = line.match(/^\/dev\/(disk\S+)\s+(\d+)\s+\d+\s+(-?\d+)\s+\d+%\s+(.+?)\s*$/);
    if (!row) continue;
    const [, device, totalBlocks, freeBlocks, mount] = row;
    if (mount !== "/" && mount !== "/System/Volumes/Data" && !mount.startsWith("/Volumes/")) continue;
    const total = Number(totalBlocks) * 1024;
    const free = Math.max(0, Math.min(Number(freeBlocks) * 1024, total));
    if (!total) continue;
    const details = storageDetails.get(`${device}:${mount}`);
    volumes.push({
      name: details?.name ?? (mount.startsWith("/Volumes/") ? mount.slice("/Volumes/".length) : "Startup disk"),
      mount,
      used: total - free,
      total,
      health: details?.health,
    });
  }
  return volumes.some((disk) => disk.mount === "/System/Volumes/Data")
    ? volumes.filter((disk) => disk.mount !== "/")
    : volumes;
}

function networkFromNetstat(table: string, route: string): Reading["network"] {
  const lines = table.trim().split("\n");
  const header = lines.shift()?.trim().split(/\s+/) ?? [];
  const receiveColumn = header.indexOf("Ibytes");
  const sendColumn = header.indexOf("Obytes");
  if (receiveColumn === -1 || sendColumn === -1) return undefined;

  const name = route.match(/^\s*interface:\s*(\S+)\s*$/m)?.[1];
  if (!name) return undefined;
  let link: string[] | undefined;
  const addresses: string[] = [];
  for (const line of lines) {
    const text = line.trimStart();
    if (!text.startsWith(name)) continue;
    const row = text.trimEnd().split(/\s+/);
    if (row[0] !== name) continue;
    if (row[2]?.startsWith("<Link#")) link ??= row;
    else if (row[3]) addresses.push(row[3]);
  }
  if (!link) return undefined;
  // Tunnel and loopback link rows omit the Address column.
  const offset = link.length === header.length - 1 ? -1 : 0;
  const received = number(link[receiveColumn + offset]);
  const sent = number(link[sendColumn + offset]);
  if (received === undefined || sent === undefined || received < 0 || sent < 0) return undefined;
  const address = addresses.find((value) => /^\d+\.\d+\.\d+\.\d+$/.test(value))
    ?? addresses.find((value) => value.includes(":") && !value.startsWith("fe80:"))
    ?? addresses.find((value) => value.includes(":"));
  return { name, address, received, sent, source: `${name}:${link[2]}` };
}

// Only fixed ioreg field names are cached. matchAll keeps the cursor local to each scan.
const registryPatterns = new Map<string, RegExp>();

function registryNumbers(text: string, key: string): number[] {
  let pattern = registryPatterns.get(key);
  if (!pattern) {
    const literal = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    pattern = new RegExp(`"${literal}"\\s*=\\s*(0x[\\da-f]+|[+-]?\\d+(?:\\.\\d+)?)\\b`, "gi");
    registryPatterns.set(key, pattern);
  }
  const matches = text.matchAll(pattern);
  return Array.from(matches, (match) => Number(match[1])).filter(Number.isFinite);
}

function registryNumber(text: string, key: string): number | undefined {
  return registryNumbers(text, key)[0];
}

type DiskCounters = { read: number; write: number; devices: string; time: number };
let previousDiskCounters: DiskCounters | undefined;

function diskActivity(text: string): Reading["diskIO"] {
  const reads = registryNumbers(text, "Bytes (Read)");
  const writes = registryNumbers(text, "Bytes (Write)");
  const devices = Array.from(text.matchAll(/<class[^>]+\bid (0x[\da-f]+)/gi), (match) => match[1]).sort().join(",");
  const previous = previousDiskCounters;
  if (reads.length === 0 || reads.length !== writes.length) {
    previousDiskCounters = undefined;
    return undefined;
  }
  const current = {
    time: Date.now(),
    devices,
    read: reads.reduce((sum, value) => sum + value, 0),
    write: writes.reduce((sum, value) => sum + value, 0),
  };
  previousDiskCounters = current;
  if (!previous || devices !== previous.devices || current.read < previous.read || current.write < previous.write) {
    return undefined;
  }
  const seconds = (current.time - previous.time) / 1000;
  return seconds > 0 ? {
    read: (current.read - previous.read) / seconds,
    write: (current.write - previous.write) / seconds,
  } : undefined;
}

type Info = Record<string, unknown>;

function object(value: unknown): Info {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Info : {};
}

function string(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function gpuNamesFromProfiler(text: string): string[] {
  let data: Info;
  try {
    data = object(JSON.parse(text));
  } catch {
    return [];
  }
  const displays = Array.isArray(data.SPDisplaysDataType) ? data.SPDisplaysDataType : [];
  return displays.flatMap((entry) => {
    const info = object(entry);
    const name = string(info.sppci_model) ?? string(info._name);
    return name ? [name] : [];
  });
}

function storageFromProfiler(text: string): Map<string, StorageDetails> {
  const result = new Map<string, StorageDetails>();
  let storage: unknown;
  try {
    storage = object(JSON.parse(text)).SPStorageDataType;
  } catch {
    return result;
  }
  if (!Array.isArray(storage)) return result;
  for (const rawEntry of storage) {
    const entry = object(rawEntry);
    const mount = string(entry.mount_point);
    const device = string(entry.bsd_name);
    if (!mount || !device) continue;
    result.set(`${device}:${mount}`, {
      name: string(entry._name),
      health: string(object(entry.physical_drive).smart_status),
    });
  }
  return result;
}

let gpuNames: string[] = [];
let nextGpuScan = 0;
let nextStorageScan = 0;

function refreshProfile(due: ReadonlySet<Sampler>) {
  const now = Date.now();
  if (due.has("gpu") && now >= nextGpuScan) {
    nextGpuScan = now + 30_000;
    void output(command.profiler, ["-json", "-detailLevel", "mini", "SPDisplaysDataType"], 8000)
      .then((text) => {
        gpuNames = gpuNamesFromProfiler(text);
      });
  }
  if (due.has("disks") && now >= nextStorageScan) {
    nextStorageScan = now + 30_000;
    void output(command.profiler, ["-json", "SPStorageDataType"], 8000)
      .then((text) => {
        storageDetails = storageFromProfiler(text);
      });
  }
}

function gpuFromRegistry(text: string): Reading["gpu"] {
  const devices = Array.from(text.matchAll(/"PerformanceStatistics"\s*=\s*(.*)/g), (match) => ({
    statistics: match[1],
    usage: percent(registryNumber(match[1], "Device Utilization %"))
      ?? percent(registryNumber(match[1], "GPU Core Utilization %"))
      ?? percent(registryNumber(match[1], "GPU Activity(%)")),
  }));
  const busiest = devices.sort((a, b) => (b.usage ?? -1) - (a.usage ?? -1))[0];
  const statistics = busiest?.statistics ?? "";
  const usedVram = registryNumber(statistics, "vramUsedBytes");
  const freeVram = registryNumber(statistics, "vramFreeBytes");
  const memoryUsed = registryNumber(statistics, "In use system memory") ?? usedVram;
  const model = gpuNames.length === 1 ? gpuNames[0] : undefined;
  if (!statistics && !model) return undefined;
  return {
    name: model ?? "GPU",
    usage: busiest?.usage,
    memoryUsed,
    memoryTotal: freeVram !== undefined && usedVram !== undefined ? freeVram + usedVram : undefined,
  };
}

async function defaultRoute(): Promise<string> {
  const route = await output(command.route, ["-n", "get", "default"]);
  return route || output(command.route, ["-n", "get", "-inet6", "default"]);
}

export async function sampleMac(due: ReadonlySet<Sampler>): Promise<Reading> {
  const sample: Reading = {};
  const rank = due.has("processes");
  const cpu = due.has("cpu");
  const memory = due.has("memory");
  refreshProfile(due);

  // One unrestricted sample covers both rankings. Hide the process table when only totals are needed.
  const columns = "pid,ppid,cpu,mem,threads,time,command";
  const [top, totals, df, net, route, storage, gpu] = await Promise.all([
    cpu || rank ? output(command.top, ["-l", "2", "-s", "1",
      ...(rank ? ["-stats", columns] : ["-n", "0"])], 4000)
      : memory ? output(command.top, ["-l", "1", "-n", "0"]) : "",
    cpu || memory ? output(command.sysctl, [
      ...(cpu ? ["hw.logicalcpu", "machdep.cpu.brand_string", "hw.cpufrequency", "kern.boottime"] : []),
      ...(memory ? ["hw.memsize", "vm.swapusage", "kern.memorystatus_vm_pressure_level"] : []),
    ], 2500, true) : "",
    due.has("disks") ? output(command.df, ["-klP"]) : "",
    due.has("network") ? output(command.netstat, ["-ibnW"]) : "",
    due.has("network") ? defaultRoute() : "",
    due.has("diskIO") ? output(command.ioreg, ["-l", "-r", "-d", "1", "-w", "0", "-c", "IOBlockStorageDriver"]) : "",
    due.has("gpu") ? output(command.ioreg, ["-l", "-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"]) : "",
  ]);
  if (cpu || memory || rank) {
    const result = parseTop(top, totals, rank);
    if (cpu) { sample.cpu = result.cpu; sample.cpuDetail = result.cpuDetail; }
    if (memory) sample.memory = result.memory;
    if (rank) sample.processes = result.processes;
  }
  if (due.has("disks")) sample.disks = disksFromDf(df);
  if (due.has("diskIO")) sample.diskIO = diskActivity(storage);
  if (due.has("network")) sample.network = networkFromNetstat(net, route);
  if (due.has("gpu")) sample.gpu = gpuFromRegistry(gpu);
  return sample;
}
