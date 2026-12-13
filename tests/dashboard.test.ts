import { expect, open, test } from "nsh/test";
import { taskbarTint } from "../src/taskbar-theme";

function openPaused(width: number, platform: "windows" | "macos" = "windows", saved: Record<string, unknown> = {}) {
  return open("../App.tsx", {
    locale: "zh-CN",
    platform,
    // The process module reports the host OS independently of the simulated desktop.
    modules: { process: { platform } },
    width, height: 748,
    storage: { "monitor-settings": JSON.stringify({ ...saved, paused: true }) },
  });
}

test("the overview opens the selected module and every detail pane", async () => {
  const app = await openPaused(1030);
  await app.waitFor("text:已暂停");
  expect(app.count("id:logo-highlight")).toBe(0);
  await app.press("id:heading-memory");
  await app.waitFor("id:pick-cpu");
  await app.waitFor("id:heading-memory");
  for (const name of ["cpu", "disk", "gpu", "combined", "network"]) {
    await app.press("id:pick-" + name);
    await app.waitFor("id:heading-" + name);
  }
  await app.press("text:进程");
  await app.press("text:内存优先");
  expect(app.texts()).toContain("活跃进程");
});

test("the overview keeps all six cards and five history charts at each layout width", async () => {
  for (const width of [1140, 840, 540]) {
    const app = await openPaused(width);
    await app.waitFor("id:pick-combined");
    for (const name of ["cpu", "memory", "gpu", "network", "disk"]) {
      expect(app.count("id:card-" + name)).toBe(1);
      expect(app.count("id:chart-" + name)).toBe(1);
    }
    expect(app.count("id:card-processes")).toBe(1);
    if (width === 1140) expect(app.texts()).toContain("其他");
    for (const name of ["battery", "sensors", "bluetooth"]) {
      expect(app.count("id:pick-" + name)).toBe(0);
    }
    await app.press("id:pick-combined");
    await app.waitFor("id:heading-combined");
  }
});

test("the sidebar can collapse and expand while the dashboard reflows and remembers the choice", async () => {
  const app = await openPaused(1000);
  const toggle = "id:toggle-sidebar";
  const navigationWidth = () => app.layout("id:pick-overview")!.width;
  const sameCardRow = () => app.layout("id:card-cpu")!.y === app.layout("id:card-gpu")!.y;
  await app.waitFor("id:card-gpu");
  const wide = navigationWidth();
  function checkFooter() {
    const settings = app.layout("id:pick-settings")!;
    const button = app.layout(toggle)!;
    const status = app.layout("id:dashboard-footer >> text:已暂停")!;
    const center = (element: { y: number; height: number }) => element.y + element.height / 2;
    expect(button.x >= settings.x + settings.width).toBe(true);
    expect(Math.abs(center(button) - center(settings)) < 1).toBe(true);
    expect(Math.abs(center(button) - center(status)) < 1).toBe(true);
  }
  expect(sameCardRow()).toBe(false);
  expect(app.accessibility(toggle)?.expanded).toBe(true);
  checkFooter();

  await app.press(toggle);
  expect(navigationWidth() < wide).toBe(true);
  expect(sameCardRow()).toBe(true);
  expect(app.accessibility(toggle)?.expanded).toBe(false);
  checkFooter();
  expect(JSON.parse(app.storage()["monitor-settings"]).sidebarCollapsed).toBe(true);
  await app.window("main").pressClose();
  await app.reopen();
  await app.waitFor(toggle);
  expect(app.accessibility(toggle)?.expanded).toBe(false);

  await app.press(toggle);
  expect(navigationWidth()).toBe(wide);
  await app.setViewport(540, 748);
  expect(navigationWidth() < wide).toBe(true);
  expect(app.count(toggle)).toBe(0);
  await app.setViewport(1000, 748);
  expect(navigationWidth()).toBe(wide);
  expect(app.accessibility(toggle)?.expanded).toBe(true);
});

test("the overview fits the desktop and scrolls when the cards need more space", async () => {
  for (const platform of ["windows", "macos"] as const) {
    const app = await openPaused(1140, platform);
    await app.waitFor("id:card-processes");
    for (const [width, height] of [[1140, 748], [1140, 719], [1360, 600], [1360, 900], [840, 868]]) {
      await app.setViewport(width, height);
      const last = app.layout("id:card-processes")!;
      expect(last.y + last.height + 16 <= height - 40 - 2).toBe(true);
      expect(last.clipped).toBe(false);
      for (const name of ["cpu", "memory", "gpu", "network", "disk"]) {
        const chart = app.layout("id:chart-" + name)!;
        expect(chart.height >= 40).toBe(true);
        expect(chart.clipped).toBe(false);
      }
    }
    for (const width of [1140, 840, 540]) {
      await app.setViewport(width, 460);
      const before = app.layout("id:chart-cpu")!.y;
      await app.scroll("id:chart-cpu", 200);
      expect(app.layout("id:chart-cpu")!.y < before).toBe(true);
    }
  }
});

for (const id of ["cpu", "memory"]) {
  test(id + " details fit on one page on desktop and remain scrollable in a small window", async () => {
    for (const platform of ["windows", "macos"] as const) {
      const app = await openPaused(1140, platform);
      await app.press("id:pick-" + id);
      const chart = "id:chart-" + id;
      const top = () => app.layout(chart)!.y;
      for (const [width, height] of [[1140, 748], [1360, 640], [1360, 900]]) {
        await app.setViewport(width, height);
        const content = app.layout("id:analytics-" + id)!;
        expect(content.y + content.height + 16 <= height - 40).toBe(true);
        expect(content.clipped).toBe(false);
        expect(app.layout("text:峰值使用率")?.clipped).toBe(false);
        expect(app.layout("text:占用最高的进程")?.clipped).toBe(false);
        expect(app.layout("id:open-processes-" + id)?.clipped).toBe(false);
      }
      for (const width of [1140, 540]) {
        await app.setViewport(width, 460);
        const before = top();
        await app.scroll(chart, 200);
        expect(top() < before).toBe(true);
      }
    }
  });
}

test("upload and download start at a fixed left edge as their lengths change", async () => {
  const app = await open("./fixtures/taskbar.tsx", { platform: "windows", locale: "zh-CN", clock: {}, width: 1140, height: 748 });
  await app.waitFor("id:taskbar-quick");
  const left = app.layout("id:taskbar-upload")!.x;
  const cpu = app.layout("id:taskbar-cpu")!.x;
  const percent = app.layout("id:taskbar-cpu-value")!.x;
  expect(app.layout("id:taskbar-memory")!.x).toBe(cpu);
  expect(app.layout("id:taskbar-memory-value")!.x).toBe(percent);
  expect(app.texts()).toContain("48.82 KB/s");
  expect(app.texts()).toContain("3.29 KB/s");
  expect(app.layout("id:taskbar-download")!.x).toBe(left);
  await app.press("id:wide");
  expect(app.texts()).toContain("1023.99 MB/s");
  expect(app.layout("id:taskbar-upload")!.x).toBe(left);
  expect(app.layout("id:taskbar-download")!.x).toBe(left);
  expect(app.layout("id:taskbar-cpu")!.x).toBe(cpu);
  expect(app.layout("id:taskbar-cpu-value")!.x).toBe(percent);
  expect(app.layout("id:taskbar-memory-value")!.x).toBe(percent);
});

test("right-clicking a taskbar reading offers to quit and dismissing keeps the app running", async () => {
  const app = await open("./fixtures/taskbar.tsx", { platform: "windows", locale: "zh-CN", clock: {}, width: 1140, height: 748 });
  await app.waitFor("id:taskbar-quick");
  await app.rightClick("id:taskbar-upload");
  expect(app.menu()?.map(item => item.label)).toEqual(["打开主界面", "设置", "退出 NStats"]);
  await app.closeMenu();
  expect(app.quit()).toBe(false);
  await app.rightClick("id:taskbar-cpu-value");
  await app.chooseMenuItem("退出 NStats");
  expect(app.quit()).toBe(true);
});

test("the optional GPU column updates live and keeps the meter anchored at the notification area", async () => {
  const app = await open("./fixtures/taskbar.tsx", { platform: "windows", locale: "zh-CN", clock: {}, width: 1140, height: 748 });
  await app.waitFor("id:taskbar-quick");
  const meter = () => app.window("taskbar-meter").state()!.bounds;
  const original = meter();
  expect(app.count("id:taskbar-gpu")).toBe(0);
  const speedWidth = app.layout("id:taskbar-upload")!.width;
  await app.press("id:gpu");
  await app.waitFor("id:taskbar-gpu-value");
  expect(app.texts()).toContain("9%");
  const expanded = meter();
  expect(expanded.size.width > original.size.width).toBe(true);
  expect(expanded.origin.x + expanded.size.width).toBe(original.origin.x + original.size.width);
  expect(expanded.size.height).toBe(original.size.height);
  expect(app.layout("id:taskbar-upload")!.width).toBe(speedWidth);
  await app.press("id:wide");
  expect(app.count("id:taskbar-gpu >> text:100%")).toBe(1);
  expect(app.layout("id:taskbar-gpu-value")!.clipped).toBe(false);
  await app.press("id:recovered");
  expect(app.count("id:taskbar-gpu >> text:—")).toBe(1);
  await app.press("id:gpu");
  expect(app.count("id:taskbar-gpu")).toBe(0);
  expect(meter().size).toEqual(original.size);
});

test("taskbar position survives missed samples but expires and respects explicit hiding", async () => {
  const app = await open("./fixtures/taskbar.tsx", { platform: "windows", locale: "zh-CN", clock: {}, width: 1140, height: 748 });
  const meter = () => app.window("taskbar-meter").state();
  await app.waitFor("id:taskbar-quick");
  const start = meter()!.bounds.origin.x;
  await app.press("id:missing");
  await app.wait(1200);
  expect(meter()?.bounds.origin.x).toBe(start);
  expect(app.texts()).toContain("20%");
  await app.press("id:recovered");
  await app.wait(2600);
  expect(meter()?.bounds.origin.x).toBe(start - 50);
  await app.press("id:missing");
  await app.wait(1500);
  await app.press("id:missingAgain");
  await app.wait(1200);
  expect(app.windowIds()).toEqual(["main"]);
  await app.press("id:recovered");
  await app.waitFor("id:taskbar-quick");
  await app.press("id:hidden");
  expect(app.windowIds()).toEqual(["main"]);
  await app.press("id:recovered");
  await app.waitFor("id:taskbar-quick");
  await app.press("id:disable");
  expect(app.windowIds()).toEqual(["main"]);
});

test("the Windows preview keeps a compact column gap and two rows of rectangular swatches below it", async () => {
  const app = await openPaused(540);
  await app.press("id:pick-settings");
  await app.waitFor("id:taskbar-preview");
  const preview = app.layout("id:taskbar-preview")!;
  expect(app.count("id:color-all")).toBe(0);
  const first = app.layout("id:swatch-upload")!;
  expect(first.y >= preview.y + preview.height).toBe(true);
  for (const [top, bottom] of [["upload", "download"], ["cpu", "memory"]]) {
    const upper = app.layout("id:swatch-" + top)!;
    const lower = app.layout("id:swatch-" + bottom)!;
    expect(upper.y).toBe(first.y);
    expect(lower.x).toBe(upper.x);
    expect(lower.y >= upper.y + upper.height).toBe(true);
    expect(upper.width > upper.height).toBe(true);
    expect(lower.clipped).toBe(false);
  }
  const left = app.layout("id:preview-upload")!;
  const right = app.layout("id:preview-cpu")!;
  expect(Math.round(right.x - left.x - left.width)).toBe(8);
  for (const [appearance, arrows, upload, download] of [
    ["浅色", "#124B78", "#B6382C", "#13734D"], ["深色", "#9CDEFF", "#FF9286", "#68DB9A"],
  ]) {
    await app.press("text:" + appearance);
    for (const arrow of ["↑:", "↓:"]) {
      expect(app.spanStyle("id:taskbar-preview >> text:" + arrow).color.slice(0, 7).toUpperCase()).toBe(arrows);
    }
    expect(app.viewStyle("id:swatch-upload")?.backgroundColor?.slice(0, 7).toUpperCase()).toBe(upload);
    expect(app.viewStyle("id:swatch-download")?.backgroundColor?.slice(0, 7).toUpperCase()).toBe(download);
    for (const metric of ["cpu", "memory"]) {
      const ink = appearance === "浅色" ? "#000000" : "#FFFFFF";
      expect(app.viewStyle("id:swatch-" + metric)?.backgroundColor?.slice(0, 7).toUpperCase()).toBe(ink);
      expect(app.spanStyle("id:preview-" + metric + " >> text:—").color.slice(0, 7).toUpperCase()).toBe(ink);
    }
  }
});

test("Windows GPU is opt-in, shares preview colors and remembers its color when hidden", async () => {
  const app = await openPaused(540, "windows", { appearance: "light" });
  const saved = () => JSON.parse(app.storage()["monitor-settings"]);
  await app.press("id:pick-settings");
  await app.waitFor("id:taskbar-gpu-enabled");
  expect(app.count("id:preview-gpu")).toBe(0);
  expect(app.count("id:color-gpu")).toBe(0);
  await app.press("id:taskbar-gpu-enabled");
  await app.waitUntil(() => saved().taskbarGpu === true);
  await app.waitFor("id:preview-gpu-value");
  expect(app.viewStyle("id:swatch-gpu")?.backgroundColor?.slice(0, 7)).toBe("#000000");
  await app.press("id:color-gpu");
  await app.press("id:color-gpu-124B78");
  await app.keyboard.press("Escape");
  await app.waitUntil(() => saved().taskbarColors?.gpu === "#124B78");
  await app.window("settings").pressClose();
  await app.press("id:pick-settings");
  await app.waitFor("id:preview-gpu-value");
  expect(app.spanStyle("id:preview-gpu-value >> text:—").color.slice(0, 7).toUpperCase()).toBe("#124B78");
  await app.press("id:taskbar-gpu-enabled");
  await app.waitUntil(() => saved().taskbarGpu === false);
  expect(app.count("id:preview-gpu")).toBe(0);
  expect(saved().taskbarColors.gpu).toBe("#124B78");
});

test("the preview background persists independently of all readout colors", async () => {
  const app = await openPaused(540, "windows", {
    appearance: "light", taskbarPreviewBackground: "#fff", taskbarColors: { cpu: "#FFADA9" },
  });
  const settings = () => JSON.parse(app.storage()["monitor-settings"]);
  const background = () => app.viewStyle("id:taskbar-preview")?.backgroundColor?.slice(0, 7).toUpperCase();
  await app.press("id:pick-settings");
  expect(background()).toBe("#FFFFFF");
  await app.press("id:color-background");
  await app.press("id:color-background-222222");
  expect(app.count("text:完成")).toBe(0);
  await app.press("id:close-color", { position: { x: 6, y: 6 } });
  await app.waitUntil(() => !app.count("id:reset-background"));
  await app.waitUntil(() => settings().taskbarPreviewBackground === "#222222");
  expect(background()).toBe("#222222");
  expect(settings().taskbarColors).toEqual({ cpu: "#FFADA9" });
  await app.press("id:color-download");
  await app.press("id:color-download-9CEBC6");
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.count("id:reset-download"));
  await app.window("settings").pressClose();
  await app.press("id:pick-settings");
  expect(background()).toBe("#222222");
  await app.press("id:color-background");
  await app.press("id:reset-background");
  await app.waitUntil(() => settings().taskbarPreviewBackground === undefined);
  expect(background()).toBe("#F0EEE6");
  expect(settings().taskbarColors).toEqual({ cpu: "#FFADA9", download: "#9CEBC6" });
});

test("a narrow window exposes sampling, appearance and per-metric color controls", async () => {
  const app = await openPaused(540);
  await app.press("id:pick-settings");
  expect(app.window("settings").state()?.contentBounds.size.width).toBe(488);
  await app.press("text:深色");
  await app.press("text:5 秒");
  const settings = () => JSON.parse(app.storage()["monitor-settings"]);
  await app.waitUntil(() => settings().interval === 5);
  expect(taskbarTint(settings(), true, "cpu")).toBe("#000000");
  expect(taskbarTint(settings(), false, "memory")).toBe("#FFFFFF");
  await app.press("id:color-upload");
  await app.waitFor("id:dropper-upload");
  expect(app.count("text:完成")).toBe(0);
  await app.press("id:color-upload-FFADA9");
  await app.waitUntil(() => settings().taskbarColors?.upload === "#FFADA9");
  expect(taskbarTint(settings(), true, "upload")).toBe("#FFADA9");
  expect(taskbarTint(settings(), true, "download")).toBe("#13734D");
  expect(app.spanStyle("id:taskbar-preview >> text:↑:").color.slice(0, 7).toUpperCase()).toBe("#9CDEFF");
  await app.press("id:reset-upload");
  await app.waitUntil(() => settings().taskbarColors.upload === undefined);
  expect(taskbarTint(settings(), true, "upload")).toBe("#B6382C");
  await app.window("settings").pressClose();
  await app.waitFor("text:默认每 5 秒采样");
});

test("desktop controls persist font, taskbar mode, palette and independent timing", async () => {
  const app = await openPaused(1140);
  const settings = () => JSON.parse(app.storage()["monitor-settings"]);
  await app.press("id:pick-settings");
  await app.waitFor("id:settings-panel");
  await app.press("id:taskbar-enabled");
  await app.waitUntil(() => settings().taskbarWidget === false);
  await app.press("id:taskbar-enabled");
  await app.waitUntil(() => settings().taskbarWidget === true);
  await app.press("id:app-font");
  await app.press("text:Consolas");
  await app.waitUntil(() => settings().fontFamily === "Consolas");
  expect(app.spanStyle("text:系统概览").fontFamily?.split(",")[0]).toBe("Consolas");
  expect(app.spanStyle("text:全局字体").fontFamily?.split(",")[0]).toBe("Consolas");
  expect(app.spanStyle("id:preview-cpu >> text:—").fontFamily?.split(",")[0]).toBe("Consolas");
  await app.press("id:color-memory");
  await app.press("id:color-memory-FFADA9");
  await app.press("id:close-color", { position: { x: 6, y: 6 } });
  await app.press("id:color-cpu");
  await app.press("id:color-cpu-124B78");
  await app.press("id:close-color", { position: { x: 6, y: 6 } });
  await app.waitUntil(() => settings().taskbarColors.cpu === "#124B78");
  expect(settings().taskbarColors).toEqual({ memory: "#FFADA9", cpu: "#124B78" });
  await app.press("text:按模块设置");
  await app.press("id:period-memory");
  await app.press("text:15 秒");
  await app.waitUntil(() => settings().intervals.memory === 15);
  expect(settings().interval).toBe(1);
  await app.window("settings").pressClose();
  await app.press("id:pick-memory");
  await app.waitFor("text:每 15 秒采样");
  await app.press("id:pick-cpu");
  await app.waitFor("text:每 1 秒采样");
  await app.press("id:pick-settings");
  await app.press("text:按模块设置");
  await app.press("text:恢复默认间隔");
  await app.waitUntil(() => !Object.keys(settings().intervals).length);
  expect(settings().fontFamily).toBe("Consolas");
});

test("settings omit the footer and retired metrics on both platforms, including older saved configurations", async () => {
  for (const platform of ["windows", "macos"] as const) {
    const app = await openPaused(1140, platform, {
      trayMetric: "battery", intervals: { battery: 10, sensors: 15, bluetooth: 30, processes: 5 },
    });
    await app.press("id:pick-settings");
    for (const label of ["立即刷新", "暂停采样", "继续采样", "退出 NStats", "电池", "传感器", "蓝牙"]) {
      expect(app.count("id:settings-panel >> text:" + label)).toBe(0);
    }
    await app.press("text:按模块设置");
    await app.waitFor("id:period-processes");
    for (const name of ["battery", "sensors", "bluetooth"]) {
      expect(app.count("id:period-" + name)).toBe(0);
    }
    await app.press("text:浅色");
    await app.waitUntil(() => JSON.parse(app.storage()["monitor-settings"]).appearance === "light");
    const saved = JSON.parse(app.storage()["monitor-settings"]);
    expect(saved.trayMetric).toBe("cpu");
    expect(saved.intervals).toEqual({ processes: 5 });
  }
});

test("macOS saves the global font and menu bar choice without Windows taskbar controls", async () => {
  const app = await openPaused(1140, "macos");
  const settings = () => JSON.parse(app.storage()["monitor-settings"]);
  await app.waitFor("text:已暂停");
  expect(app.spanStyle("text:系统概览").fontFamily?.split(",")[0]).toBe("Songti SC");
  await app.press("id:pick-settings");
  await app.waitFor("id:app-font");
  expect(app.spanStyle("text:外观").fontFamily?.split(",")[0]).toBe("PingFang SC");
  expect(app.count("id:taskbar-enabled")).toBe(0);
  expect(app.count("id:taskbar-gpu-enabled")).toBe(0);
  expect(app.count("id:color-background")).toBe(0);
  await app.press("id:app-font");
  await app.press("text:Menlo");
  await app.waitUntil(() => settings().fontFamily === "Menlo");
  expect(app.spanStyle("text:系统概览").fontFamily?.split(",")[0]).toBe("Menlo");
  await app.press("text:仅图标");
  await app.waitUntil(() => settings().trayMetric === "icon");
  expect(settings().fontFamily).toBe("Menlo");
  await app.press("id:app-font");
  await app.press("text:应用默认");
  await app.waitUntil(() => settings().fontFamily === "system");
  expect(app.spanStyle("text:系统概览").fontFamily?.split(",")[0]).toBe("Songti SC");
  expect(app.spanStyle("text:全局字体").fontFamily?.split(",")[0]).toBe("PingFang SC");
  expect(settings().trayMetric).toBe("icon");
});

test("Windows loads a legacy taskbar font as the dashboard font", async () => {
  const app = await openPaused(1140, "windows", { taskbarFont: "Consolas" });
  await app.waitFor("text:已暂停");
  expect(app.spanStyle("text:系统概览").fontFamily?.split(",")[0]).toBe("Consolas");
});

test("settings opens in its own window and preserves the current module", async () => {
  const app = await openPaused(1140);
  await app.press("id:pick-gpu");
  await app.press("id:pick-settings");
  await app.waitFor("id:settings-panel");
  expect(app.windowIds()).toEqual(["main", "settings"]);
  await app.window("settings").pressClose();
  await app.waitFor("id:heading-gpu");
  expect(app.windowIds()).toEqual(["main"]);
  expect(app.texts().includes("速览")).toBe(false);
  expect(app.texts().includes("时钟")).toBe(false);
});
