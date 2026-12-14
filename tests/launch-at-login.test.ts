import { expect, open, test } from "nsh/test";

const toggle = "id:launch-at-login";
const showMain = "id:show-main-at-login";
const initial = { "monitor-settings": JSON.stringify({ paused: true, updateMode: "manual" }) };

async function monitor(platform: "windows" | "macos", options: {
  development?: boolean;
  login?: boolean;
  storage?: Record<string, string>;
  system?: { enabled: boolean; approval?: boolean; fail?: boolean };
} = {}) {
  const system = options.system ?? { enabled: false };
  const changes: boolean[] = [];
  let reads = 0;
  let marks = 0;
  const app = await open("../App.tsx", {
    platform, locale: "zh-CN", storage: options.storage ?? initial,
    modules: {
      process: { platform },
      nsh: { appInfo: { development: !!options.development, version: "0.1.0" } },
      "nstats-native": {
        "Startup.wasLoginLaunch": options.login ?? false,
        "Startup.markLoginItem"() { marks++; return true; },
      },
      "nsh/desktop": {
        "Application.launchAtLogin"() { reads++; return system.enabled; },
        "Application.setLaunchAtLogin"(value: boolean) {
          changes.push(value);
          if (system.fail) throw new Error("Denied");
          system.enabled = value && !system.approval;
        },
      },
    },
  });
  async function settings() {
    await app.press("id:pick-settings");
    await app.waitFor(toggle);
    if (!options.development) await app.waitUntil(() => app.enabled(toggle));
  }
  return { app, settings, changes, system, reads: () => reads, marks: () => marks, checked: () => app.accessibility(toggle)?.checked };
}

for (const platform of ["windows", "macos"] as const) {
  test(platform + " starts in the background only at login and can reopen normally", async () => {
    const system = { enabled: true };
    const storage = { ...initial, "launch-at-login-initialized": "1" };
    const login = await monitor(platform, { login: true, storage, system });
    expect(login.app.windowIds()).toEqual([]);
    expect(login.app.quit()).toBe(false);
    await login.app.reopen();
    await login.app.waitFor("id:heading-overview");
    await login.settings();
    expect(login.app.accessibility(showMain)?.checked).toBe("false");
    await login.app.press(showMain);
    await login.app.waitUntil(() => login.app.accessibility(showMain)?.checked === "true");
    expect(login.changes).toEqual([]);
    await login.app.window("main").pressClose();
    await login.app.waitUntil(() => !login.app.windowIds().includes("main"));
    const saved = login.app.storage();
    const visible = await monitor(platform, { login: true, storage: saved, system });
    await visible.app.waitFor("id:heading-overview");
    await visible.settings();
    expect(visible.app.accessibility(showMain)?.checked).toBe("true");
    await visible.app.press(showMain);
    await visible.app.waitUntil(() => visible.app.accessibility(showMain)?.checked === "false");
    expect(visible.app.windowIds().includes("main")).toBe(true);
    const manual = await monitor(platform, { storage: visible.app.storage(), system });
    await manual.app.waitFor("id:heading-overview");
    expect(manual.changes).toEqual([]);
    expect(manual.marks()).toBe(platform === "windows" ? 1 : 0);
  });

  test(platform + " defaults to launch at login once and keeps a manual opt-out after restart", async () => {
    const first = await monitor(platform);
    await first.app.waitUntil(() => first.system.enabled);
    expect(first.changes).toEqual([true]);
    await first.settings();
    expect(first.checked()).toBe("true");
    await first.app.press(toggle);
    await first.app.waitUntil(() => first.checked() === "false");
    expect(first.app.count(showMain)).toBe(0);
    expect(first.changes).toEqual([true, false]);

    const next = await monitor(platform, { storage: first.app.storage() });
    await next.settings();
    expect(next.marks()).toBe(0);
    expect(next.checked()).toBe("false");
    expect(next.changes).toEqual([]);
    await next.app.press(toggle);
    await next.app.waitUntil(() => next.checked() === "true");
    expect(next.app.accessibility(showMain)?.checked).toBe("false");
    expect(next.changes).toEqual([true]);
  });

  test(platform + " reads system changes without re-enabling a disabled login item", async () => {
    const first = await monitor(platform);
    await first.settings();
    await first.app.window("settings").pressClose();
    first.system.enabled = false;
    await first.settings();
    expect(first.checked()).toBe("false");
    expect(first.changes).toEqual([true]);
    const next = await monitor(platform, { storage: first.app.storage() });
    await next.settings();
    expect(next.changes).toEqual([]);
    expect(next.checked()).toBe("false");
    await next.app.window("settings").pressClose();
    next.system.enabled = true;
    await next.settings();
    expect(next.checked()).toBe("true");
    expect(next.changes).toEqual([]);
  });

  test(platform + " development runs leave the login item and first-run preference alone", async () => {
    const dev = await monitor(platform, { development: true, login: true });
    await dev.settings();
    expect(dev.app.count(showMain)).toBe(0);
    expect(dev.app.enabled(toggle)).toBe(false);
    expect(dev.reads()).toBe(0);
    expect(dev.changes).toEqual([]);
    const release = await monitor(platform, { storage: dev.app.storage() });
    await release.app.waitUntil(() => release.system.enabled);
    expect(release.changes).toEqual([true]);
  });
}

test("Windows background login shows live taskbar readings without opening the dashboard", async () => {
  const app = await open("../App.tsx", {
    platform: "windows", locale: "zh-CN",
    storage: {
      "launch-at-login-initialized": "1",
      "monitor-settings": JSON.stringify({ updateMode: "manual" }),
    },
    modules: {
      process: { platform: "windows" },
      nsh: { appInfo: { development: false, version: "0.2.1" } },
      "nstats-native": {
        "Startup.wasLoginLaunch": true,
        "WindowsMetrics.sample"() {
          return JSON.stringify({
            cpu: 15, memory: { used: 42, total: 100 },
            taskbar: { visible: true, x: 0, y: 720, width: 1200, height: 48, dpi: 96, trayX: 950 },
          });
        },
      },
    },
  });
  await app.waitFor("id:taskbar-quick");
  expect(app.windowIds()).toEqual(["taskbar-meter"]);
  await app.press("id:taskbar-quick");
  await app.waitFor("id:open-main-cpu");
  expect(app.windowIds().includes("main")).toBe(false);
  await app.press("id:open-main-cpu");
  await app.waitFor("id:heading-cpu");
});

test("pending approval and a failed change do not display a false success", async () => {
  const { app, settings, system, checked } = await monitor("macos", { system: { enabled: false, approval: true } });
  await settings();
  await app.waitFor("text:请在系统设置中允许 NStats 登录时启动。");
  expect(checked()).toBe("false");
  system.approval = false;
  system.fail = true;
  await app.press(toggle);
  await app.waitFor("text:无法更新开机自启设置，请重试。");
  expect(checked()).toBe("false");
  system.fail = false;
  await app.press(toggle);
  await app.waitUntil(() => checked() === "true");
  expect(app.count("text:无法更新开机自启设置，请重试。")).toBe(0);
});
