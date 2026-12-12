import { expect, open, test } from "nsh/test";

const codeCommand = '/Applications/Code Helper --file "/tmp/示例 文件.ts" --inspect';

function openProcesses(width: number, extraRows = 0, lookups: string[] = [], locale = "zh-CN") {
  let sample = 0;
  function run(command: string, args: string[]) {
    let stdout = "";
    if (command === "/usr/bin/top") {
      stdout = "CPU usage: 100% idle\nCPU usage: 75% idle\nPhysMem: 2G used, 6G unused.\n";
      if (args.includes("pid,cpu,mem,threads,time,command") && !args.includes("-n")) {
        sample++;
        stdout += "456 - 2G 31 125 hrs Background Service\n";
        stdout += sample === 1 ? "123 117.5 512M 14/2 01:02.45 Code Helper" : "789 5.0 256M 8 03:04:05 Editor";
        if (sample === 2) stdout += "\n321 1.0 32M 4 00:03.00 Worker";
        for (let i = 1; i <= extraRows; i++) stdout += "\n" + (1000 + i) + " 0 " + i + "M 1 00:01.23 Task " + i;
      }
    }
    if (command === "/bin/ps") {
      const pid = args[args.indexOf("-p") + 1];
      lookups.push(pid);
      if (pid === "123") stdout = "   03-04:10:32  " + codeCommand + "\n";
      if (pid === "456") stdout = " 00:00 /different/process --reused-pid";
      if (pid === "789") stdout = " 02:18 /usr/bin/editor --test";
    }
    if (command === "/usr/sbin/sysctl") stdout = "hw.memsize: " + (sample <= 1 ? 8 : 16) * 1024 ** 3;
    return { code: 0, stdout, stderr: "" };
  }
  return open("../App.tsx", {
    locale,
    platform: "macos", clock: {}, width, height: 748,
    modules: { process: { platform: "macos", run } },
  });
}

test("English process controls fit a narrow window and leave the original command intact", async () => {
  const app = await openProcesses(540, 0, [], "en-US");
  await app.press("id:pick-processes");
  await app.waitFor("id:process-row-1 >> text:Code Helper");
  await app.press("id:toggle-process-pause");
  await app.waitFor("text:List paused");
  expect(app.layout("id:toggle-process-pause")?.clipped).toBe(false);
  await app.hover("id:process-row-1");
  await app.waitFor("text:Command line");
  await app.waitUntil(() => app.texts().includes(codeCommand));
  expect(app.layout("id:process-details")?.clipped).toBe(false);
});

test("the overview keeps the process preview inside its card as the window resizes", async () => {
  const app = await openProcesses(1140, 8);
  await app.waitFor("id:card-processes >> text:Code Helper");
  await app.press("id:toggle-pause");
  for (const [height, count] of [[600, 4], [900, 8], [748, 7]]) {
    await app.setViewport(1140, height);
    const card = app.layout("id:card-processes")!;
    const rows = app.texts().filter(name => name === "Code Helper" || /^Task \d+$/.test(name));
    expect(rows.length).toBe(count);
    const last = app.layout("id:card-processes >> text:" + rows[rows.length - 1])!;
    expect(last.y + last.height < card.y + card.height).toBe(true);
    expect(last.clipped).toBe(false);
  }
});

test("process shortcut hints stay within the window at the right edge", async () => {
  for (const width of [1140, 540]) {
    const app = await openProcesses(width);
    for (const [metric, name] of [["memory", "内存"], ["cpu", "CPU"]]) {
      await app.press("id:pick-" + metric);
      await app.hover("id:open-processes-" + metric);
      const label = "text:查看进程排行（" + name + "优先）";
      await app.waitFor(label);
      const hint = app.layout(label)!;
      expect(hint.x >= 0 && hint.x + hint.width <= width).toBe(true);
    }
  }
});

test("memory and CPU cards open the full ranking with the corresponding sort order", async () => {
  for (const width of [1140, 540]) {
    const app = await openProcesses(width);
    for (const [metric, first] of [["memory", "Background Service"], ["cpu", "Code Helper"]]) {
      await app.press("id:pick-" + metric);
      const target = "id:open-processes-" + metric;
      await app.waitFor(target);
      const title = app.layout("text:占用最高的进程")!;
      const button = app.layout(target)!;
      expect(button.x > title.x + title.width).toBe(true);
      expect(Math.abs(button.y + button.height / 2 - title.y - title.height / 2) < 2).toBe(true);
      await app.press(target);
      await app.waitFor("id:heading-processes");
      await app.waitFor("id:process-row-1 >> text:" + first);
    }
    await app.press("id:pick-memory");
    await app.press("id:open-processes-memory");
    await app.press("text:CPU 优先");
    expect(app.count("id:process-row-1 >> text:Code Helper")).toBe(1);
    await app.press("id:pick-overview");
    await app.press("id:pick-processes");
    expect(app.count("id:process-row-1 >> text:Code Helper")).toBe(1);
  }
});

test("expanding memory shows every process by size with the controls still visible at the last row", async () => {
  const app = await openProcesses(1140, 120);
  await app.press("id:pick-memory");
  await app.waitFor("text:Background Service");
  expect(app.count("text:Task 1")).toBe(0);
  await app.press("id:open-processes-memory");
  await app.waitFor("id:process-row-1 >> text:Background Service");
  expect(app.texts()).toContain("122 个");
  await app.press("id:toggle-process-pause");
  await app.scroll("id:process-list", 6000);
  await app.waitFor("id:process-row-122 >> text:Task 1");
  expect(app.count("id:process-row-122 >> text:1.0 MiB")).toBe(1);
  expect(app.layout("id:toggle-process-pause")?.clipped).toBe(false);
  expect(app.layout("id:process-header")?.clipped).toBe(false);
});

test("pausing the process list freezes both sort orders and hover details independently of sampling", async () => {
  const lookups: string[] = [];
  const app = await openProcesses(540, 0, lookups);
  await app.press("id:pick-processes");
  await app.waitFor("id:process-row-1 >> text:Code Helper");
  expect(app.layout("id:toggle-process-pause")?.clipped).toBe(false);
  await app.press("id:toggle-process-pause");
  await app.waitFor("text:列表已暂停");
  expect(app.texts()).toContain("暂停采样");
  expect(lookups).toEqual([]);
  await app.hover("id:process-row-1");
  await app.wait(1500);
  expect(lookups).toEqual(["123"]);
  expect(app.texts()).toContain(codeCommand);
  expect(app.count("id:process-details >> text:Code Helper")).toBe(1);
  for (const text of ["PID 123", "117.50%", "00:01:02", "14", "512 MiB", "6.25%"]) {
    expect(app.count("id:process-details >> text:" + text)).toBe(1);
  }
  await app.hover("id:process-header");
  await app.waitUntil(() => app.count("id:process-details") === 0, { timeout: 500 });
  await app.press("text:内存优先");
  expect(app.count("id:process-row-1 >> text:Background Service")).toBe(1);
  expect(app.count("id:process-row-2 >> text:Code Helper")).toBe(1);
  await app.hover("id:process-row-1");
  await app.waitFor("id:process-details >> text:125:00:00");
  await app.waitFor("text:无法读取启动命令");
  expect(lookups).toEqual(["123", "456"]);
  expect(app.count("id:process-details >> text:—")).toBe(1);
  await app.press("text:继续刷新");
  expect(app.count("id:process-row-2 >> text:Editor")).toBe(1);
  expect(app.count("text:Code Helper")).toBe(0);
});

test("hover follows the row on refresh and a list pause ends on leaving the page", async () => {
  const lookups: string[] = [];
  const app = await openProcesses(1140, 0, lookups);
  await app.press("id:pick-processes");
  await app.waitFor("id:process-row-1 >> text:Code Helper");
  await app.hover("id:process-row-1");
  await app.waitFor("id:process-details >> text:Code Helper");
  await app.waitUntil(() => app.texts().includes(codeCommand));
  // Follow the actual second and third snapshots, including the asynchronous command lookup.
  await app.waitFor("id:process-row-2 >> text:Worker", { timeout: 1500 });
  await app.waitUntil(() => app.texts().includes("/usr/bin/editor --test"), { timeout: 500 });
  expect(app.count("id:process-row-2 >> text:Worker")).toBe(1);
  expect(app.count("id:process-details >> text:Editor")).toBe(1);
  expect(app.count("id:process-details >> text:03:04:05")).toBe(1);
  expect(app.texts()).toContain("/usr/bin/editor --test");
  expect(app.texts().includes(codeCommand)).toBe(false);
  expect(app.count("id:process-row-3")).toBe(1);
  await app.waitUntil(() => app.count("id:process-row-3") === 0, { timeout: 1500 });
  expect(app.count("id:process-row-3")).toBe(0);
  expect(app.count("id:process-details >> text:Editor")).toBe(1);
  expect(lookups).toEqual(["123", "789"]);
  await app.press("id:toggle-process-pause");
  await app.press("id:pick-memory");
  await app.press("id:pick-processes");
  expect(app.texts()).toContain("暂停列表");
});

test("global pause leaves the last process details available for inspection", async () => {
  const app = await openProcesses(540);
  await app.press("id:pick-processes");
  await app.waitFor("id:process-row-1 >> text:Code Helper");
  await app.press("id:toggle-pause");
  expect(app.enabled("id:toggle-process-pause")).toBe(false);
  await app.hover("id:process-row-1");
  await app.wait(1500);
  expect(app.count("id:process-details >> text:PID 123")).toBe(1);
  await app.press("id:toggle-pause");
  await app.waitFor("id:process-row-1 >> text:Editor");
  expect(app.enabled("id:toggle-process-pause")).toBe(true);
});
