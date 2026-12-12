import { expect, open, test } from "nsh/test";
import { freeBytes, historyStats, nearestPoint, rankProcesses, topProcesses, usagePercent } from "../src/readings";

test("small rankings match the full ordering for ties and incomplete samples", () => {
  const rows = Array.from({ length: 500 }, (_, i) => ({
    pid: 500 - i, name: String(i), cpu: i % 3 ? i % 7 : undefined, memory: i % 17,
  }));
  for (const key of ["cpu", "memory"] as const) {
    const ranked = rankProcesses(rows, key).filter(item => item[key] !== undefined);
    for (const n of [0, 1, 7, 8]) expect(topProcesses(rows, key, n)).toEqual(ranked.slice(0, n));
  }
});

test("chart inspection finds the closest measured time, preferring the earlier point on a tie", () => {
  const points = [{ at: 10 }, { at: 15 }, { at: 35 }];
  expect(nearestPoint([], 10)).toBe(undefined);
  for (const [time, index] of [[0, 0], [10, 0], [14, 1], [25, 1], [26, 2], [50, 2]]) {
    expect(nearestPoint(points, time)).toBe(points[index]);
  }
});

test("process rankings preserve the sample, break ties by PID and distinguish missing values from zero", () => {
  const rows = [
    { pid: 5, name: "new", memory: 90 },
    { pid: 4, name: "busy", cpu: 15, memory: 10 },
    { pid: 1, name: "idle", cpu: 0 },
    { pid: 3, name: "worker", cpu: 15, memory: 80 },
  ];
  expect(rankProcesses(rows, "cpu").map(p => p.pid)).toEqual([3, 4, 1, 5]);
  expect(topProcesses(rows, "cpu", 8).map(p => p.pid)).toEqual([3, 4, 1]);
  expect(topProcesses(rows, "memory", 2).map(p => p.pid)).toEqual([5, 3]);
  expect(rows.map(p => p.pid)).toEqual([5, 4, 1, 3]);
  expect(topProcesses(undefined, "cpu", 8)).toEqual([]);
});

test("capacity readings use reported free space and tolerate a missing or zero total", () => {
  expect(usagePercent({ used: 3, total: 8 })).toBe(37.5);
  expect(usagePercent({ used: 0, total: 8 })).toBe(0);
  expect(usagePercent({ used: 0, total: 0 })).toBe(undefined);
  expect(usagePercent({ total: 8 })).toBe(undefined);
  expect(usagePercent({ used: 3 })).toBe(undefined);
  expect(usagePercent()).toBe(undefined);
  expect(freeBytes({ used: 3, total: 8, free: 0 })).toBe(0);
  expect(freeBytes({ used: 3, total: 8 })).toBe(5);
  expect(freeBytes()).toBe(undefined);
});

test("macOS GPU refreshes respect custom one-minute disk intervals", async () => {
  const calls = { volumes: 0, counters: 0, storage: 0, displays: 0 };
  const app = await open("../App.tsx", {
    locale: "zh-CN",
    platform: "macos", clock: {},
    storage: { "monitor-settings": JSON.stringify({ updateMode: "manual", intervals: { disks: 60, diskIO: 60 } }) },
    modules: { process: {
      platform: "macos",
      run(command: string, args: string[]) {
        if (command === "/bin/df") calls.volumes++;
        if (args.includes("IOBlockStorageDriver")) calls.counters++;
        if (args.includes("SPStorageDataType")) calls.storage++;
        if (args.includes("SPDisplaysDataType")) calls.displays++;
        return { code: 0, stdout: "", stderr: "" };
      },
    } },
  });
  await app.waitUntil(() => calls.volumes === 1);
  await app.clock!.fastForward(31_000);
  await app.waitUntil(() => calls.displays === 2);
  expect(calls).toEqual({ volumes: 1, counters: 1, storage: 1, displays: 2 });
  await app.clock!.fastForward(30_000);
  await app.waitUntil(() => calls.volumes === 2);
  expect(calls.counters).toBe(2);
  expect(calls.storage).toBe(2);
});

test("macOS reads the exact tunnel interface and refreshes the busiest GPU on every sample", async () => {
  let gpuSamples = 0;
  const app = await open("../App.tsx", {
    locale: "zh-CN", platform: "macos", clock: {}, width: 1140, height: 748,
    modules: { process: {
      platform: "macos",
      run(command: string, args: string[]) {
        let stdout = "";
        if (command === "/sbin/route") stdout = "  interface: utun2\n";
        if (command === "/usr/sbin/netstat") stdout = [
          "Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll",
          "utun20 1500 <Link#3> 1 0 11 2 0 22 0",
          "utun20 1500 IPv4 192.0.2.20",
          "utun2 1500 IPv6 fe80::1",
          "utun2 1500 <Link#2> 1 0 2097152 2 0 5242880 0",
          "utun2 1500 IPv4 192.0.2.2",
        ].join("\n");
        if (args.includes("IOAccelerator")) stdout = [
          '"PerformanceStatistics" = {"Device Utilization %"=20,"In use system memory"=123}',
          '"PerformanceStatistics" = {"GPU Activity(%)"=52,"vramFreeBytes"=0x100000,"vramUsedBytes"='
            + (++gpuSamples === 1 ? 1048576 : 7340032) + '}',
        ].join("\n");
        return { code: 0, stdout, stderr: "" };
      },
    } },
  });
  await app.press("id:pick-network");
  await app.waitFor("text:192.0.2.2");
  expect(app.texts()).toContain("2.0 MiB");
  expect(app.texts()).toContain("5.0 MiB");
  await app.press("id:pick-gpu");
  await app.clock!.fastForward(1200);
  await app.waitFor("text:7.0 MiB");
  expect(app.texts()).toContain("8.0 MiB");
});

test("macOS memory views use the reported free memory and parse swap usage", async () => {
  const app = await open("../App.tsx", {
    locale: "zh-CN",
    platform: "macos", clock: {}, width: 1140, height: 748,
    modules: { process: {
      platform: "macos",
      run(command: string) {
        let stdout = "";
        if (command === "/usr/bin/top") stdout = "CPU usage: 99% idle\nCPU usage: 80% idle\nPhysMem: 3G used, 4G unused.\n";
        if (command === "/usr/sbin/sysctl") stdout = "hw.memsize: 8589934592\nvm.swapusage: total = 2048.00M  used = 512.00M  free = 1536.00M\n";
        return { code: 0, stdout, stderr: "" };
      },
    } },
  });
  await app.waitFor("id:card-memory >> text:4.0 GiB");
  await app.hover("id:chart-memory");
  await app.waitFor("id:cursor-memory");
  await app.hover("id:heading-overview");
  expect(app.count("id:cursor-memory")).toBe(0);
  await app.press("id:pick-memory");
  await app.waitFor("text:512 MiB");
  expect(app.count("text:4.0 GiB")).toBe(2);
});

test("history summaries include zero but ignore missing readings and unrelated samples", () => {
  const points = [{ at: 1, cpu: 0 }, { at: 2, gpu: 92 }, { at: 3, cpu: 20 }];
  expect(historyStats(points, "cpu")).toEqual({ average: 10, peak: 20 });
  expect(historyStats(points, "memory").peak).toBe(undefined);
  expect(historyStats([], "memory").average).toBe(undefined);
});
