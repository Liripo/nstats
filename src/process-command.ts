import { platform, run } from "process";
import { ProcessInfo } from "nstats-native";
import type { ProcessReading } from "./model";

async function macCommand(pid: number, sampledAt?: number) {
  if (sampledAt === undefined) return;
  const now = Date.now();
  const result = await run("/bin/ps", ["-ww", "-p", String(pid), "-o", "etime=", "-o", "command="], { timeoutMs: 1500 });
  if (result.code !== 0) return;
  // Reject a reused PID when ps reports a process younger than the frozen sample.
  const row = result.stdout.trim().match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s+(.+)$/);
  if (!row) return;
  const [, days, hours, minutes, seconds, command] = row;
  const age = Number(days ?? 0) * 86400 + Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
  if (age >= Math.floor(now / 1000) - Math.floor(sampledAt / 1000)) return command;
}

export async function readProcessCommand(item: ProcessReading) {
  if (!Number.isSafeInteger(item.pid) || item.pid <= 0) return;
  if (platform === "windows") {
    // Keep .NET ticks as decimal text, beyond JavaScript's exact integer range.
    if (item.pid > 0xffffffff || !item.startTicks || !/^\d{1,19}$/.test(item.startTicks)) return;
    return (await ProcessInfo.command(item.pid, item.startTicks)) ?? undefined;
  }
  if (platform === "macos") return macCommand(item.pid, item.sampledAt);
}
