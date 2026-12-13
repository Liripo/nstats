import { expect, open, test } from "nsh/test";

const toggle = "id:launch-at-login";
const initial = { "monitor-settings": JSON.stringify({ paused: true, updateMode: "manual" }) };

async function monitor(platform: "windows" | "macos", options: {
  development?: boolean;
  storage?: Record<string, string>;
  system?: { enabled: boolean; approval?: boolean; fail?: boolean };
} = {}) {
  const system = options.system ?? { enabled: false };
  const changes: boolean[] = [];
  let reads = 0;
  const app = await open("../App.tsx", {
    platform, locale: "zh-CN", storage: options.storage ?? initial,
    modules: {
      process: { platform },
      nsh: { appInfo: { development: !!options.development, version: "0.1.0" } },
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
  return { app, settings, changes, system, reads: () => reads, checked: () => app.accessibility(toggle)?.checked };
}

for (const platform of ["windows", "macos"] as const) {
  test(platform + " defaults to launch at login once and keeps a manual opt-out after restart", async () => {
    const first = await monitor(platform);
    await first.app.waitUntil(() => first.system.enabled);
    expect(first.changes).toEqual([true]);
    await first.settings();
    expect(first.checked()).toBe("true");
    await first.app.press(toggle);
    await first.app.waitUntil(() => first.checked() === "false");
    expect(first.changes).toEqual([true, false]);

    const next = await monitor(platform, { storage: first.app.storage() });
    expect(next.reads()).toBe(0);
    await next.settings();
    expect(next.checked()).toBe("false");
    expect(next.changes).toEqual([]);
    await next.app.press(toggle);
    await next.app.waitUntil(() => next.checked() === "true");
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
    const dev = await monitor(platform, { development: true });
    await dev.settings();
    expect(dev.app.enabled(toggle)).toBe(false);
    expect(dev.reads()).toBe(0);
    expect(dev.changes).toEqual([]);
    const release = await monitor(platform, { storage: dev.app.storage() });
    await release.app.waitUntil(() => release.system.enabled);
    expect(release.changes).toEqual([true]);
  });
}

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
