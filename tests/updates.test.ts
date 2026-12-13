import { expect, open, test, type StubResponse } from "nsh/test";
import { validSettings } from "../src/settings";
import { isNewer } from "../src/updates";

const latest = "https://api.github.com/repos/Liripo/nstats/releases/latest";
const releases = "https://github.com/Liripo/nstats/releases";
const manifestUrl = releases + "/latest/download/latest.json";
const base = releases + "/download/v0.10.0/nstats-0.10.0-";
const update = { version: "0.10.0", canInstall: true, url: base + "windows-x64-update.zip" };
const manifest = {
  id: "com.liripo.nstats", version: update.version,
  platforms: {
    "windows-x86_64": { url: update.url, size: 100, sha256: "a".repeat(64) },
    "macos-aarch64": { url: base + "macos-arm64.tar.gz", size: 200, sha256: "b".repeat(64) },
  },
};
const day = 86_400_000;

async function monitor(options: {
  locale?: "zh-CN" | "en-US";
  mode?: "manual" | "notify" | "auto";
  development?: boolean;
  mac?: boolean;
  safe?: boolean;
  simulatedTransfer?: boolean;
  native?: typeof update | null | "unreachable";
  manifest?: StubResponse;
  systemManifest?: string;
  api?: () => StubResponse;
} = {}) {
  const calls: string[] = [];
  const platform = options.mac ? "macos" : "windows";
  const app = await open(options.simulatedTransfer ? "./fixtures/updates.tsx" : "../App.tsx", {
    locale: options.locale ?? "zh-CN",
    platform, width: options.simulatedTransfer ? 420 : 1140, height: options.simulatedTransfer ? 380 : 748, clock: {},
    storage: { "monitor-settings": JSON.stringify({ paused: true, updateMode: options.mode }) },
    modules: {
      process: { platform, arch: options.mac ? "aarch64" : "x86_64" },
      nsh: { appInfo: { id: manifest.id, development: !!options.development, version: "0.9.0" } },
      "nstats-native": {
        "UpdateSafety.canReplace": options.safe ?? true,
        "UpdateSafety.systemManifest": options.systemManifest ?? null,
      },
      "nsh/updater": {
        checkForUpdate() {
          calls.push("check");
          if (options.native === "unreachable") throw new Error("Connection refused");
          return options.native === undefined ? update : options.native;
        },
        downloadUpdate: null,
        installOnQuit() { calls.push("schedule"); },
        installAndRestart() { calls.push("restart"); },
      },
    },
    network: {
      [manifestUrl]: options.manifest ?? { status: 404 },
      [latest]: options.api ?? { error: "unexpected API request" },
    },
  });
  if (!options.simulatedTransfer) await app.waitFor(options.locale === "en-US" ? "text:Paused" : "text:已暂停");
  const saved = () => JSON.parse(app.storage()["monitor-settings"]);
  async function show() {
    await app.press("id:pick-settings");
    await app.press("id:check-updates");
  }
  return { app, calls, saved, show };
}

test("old or invalid settings default to notifications and keep valid update preferences", () => {
  const defaults = validSettings(null);
  expect(defaults.updateMode).toBe("notify");
  const legacy = validSettings(JSON.parse('{"taskbarFont":"Segoe UI","updateMode":"invalid","lastUpdateCheck":"bad","skippedVersion":42}'));
  expect(legacy).toEqual(defaults);
  const saved = { ...defaults, updateMode: "auto" as const, skippedVersion: update.version, lastUpdateCheck: 1234 };
  expect(validSettings(saved)).toEqual(saved);
});

test("only newer stable versions supersede the installed build", () => {
  expect(isNewer("1.10.0", "1.9.9")).toBe(true);
  expect(isNewer("1.2.0", "1.2.0-rc.1")).toBe(true);
  for (const version of ["1.9.1", "1.10.0", "2.0.0-rc.1", "03.0.0", "2.0.0/extra"]) {
    expect(isNewer(version, "1.10.0")).toBe(false);
  }
});

test("English update messages retain the release version and provide a localized retry", async () => {
  const { app } = await monitor({ locale: "en-US", simulatedTransfer: true });
  await app.waitFor("text:v0.10.0 is available");
  expect(app.layout("id:update-download")?.clipped).toBe(false);
  await app.press("id:update-download");
  await app.waitFor("text:Downloading v0.10.0");
  await app.press("id:update-cancel");
  await app.waitFor("id:update-download");
  await app.press("id:update-download");
  await app.waitFor("text:Download or verification failed. Retry or use Releases.");
  await app.press("id:update-download");
  await app.waitFor("text:v0.10.0 verified");
  expect(app.layout("id:update-restart")?.clipped).toBe(false);
});

test("manual downloads show progress, allow cancellation and require a verified retry before installation", async () => {
  const { app, calls } = await monitor({ simulatedTransfer: true });
  await app.waitFor("id:update-download");
  expect(app.layout("id:update-download")?.clipped).toBe(false);
  await app.press("id:update-download");
  await app.waitFor("text:512 B / 2.0 KiB");
  await app.press("id:update-cancel");
  await app.waitFor("id:update-download");
  await app.press("id:update-download");
  await app.waitFor("text:下载或校验失败，请重试或从发布页下载。");
  expect(app.count("id:update-restart")).toBe(0);
  await app.press("id:update-download");
  await app.waitFor("id:update-install-on-quit");
  expect(calls).toEqual(["check"]);
  await app.press("id:update-install-on-quit");
  await app.waitFor("text:v0.10.0 将在退出时安装");
  expect(calls).toEqual(["check", "schedule"]);
  await app.press("id:update-restart");
  await app.waitUntil(() => calls.includes("restart"));
});

test("daily notifications respect a skipped version and manual checks can still find it", async () => {
  const { app, calls, saved } = await monitor();
  await app.clock!.fastForward(11000);
  await app.waitFor("id:update-notice");
  expect(calls).toEqual(["check"]);
  await app.press("id:update-notice");
  await app.press("id:update-skip");
  await app.waitUntil(() => saved().skippedVersion === update.version);
  await app.clock!.fastForward(day - 1000);
  expect(calls).toEqual(["check"]);
  await app.clock!.fastForward(2000);
  await app.waitUntil(() => calls.length === 2);
  expect(app.count("id:update-notice")).toBe(0);
  await app.press("id:check-updates");
  await app.waitFor("id:update-download");
  await app.press("id:update-later");
  await app.waitUntil(() => !saved().skippedVersion);
  expect(calls).toEqual(["check", "check", "check"]);
});

test("automatic mode stages an update without restarting the running app", async () => {
  const { app, calls } = await monitor({ mode: "auto" });
  await app.clock!.fastForward(11000);
  await app.waitUntil(() => calls.includes("schedule"));
  expect(calls).toEqual(["check", "schedule"]);
  expect(app.quit()).toBe(false);
  await app.press("id:update-notice");
  await app.waitFor("id:update-restart");
});

test("switching to automatic updates still respects a skipped version found manually", async () => {
  const { app, calls, saved, show } = await monitor({ mode: "manual" });
  await show();
  await app.waitFor("id:update-skip");
  await app.press("id:update-skip");
  await app.waitUntil(() => saved().skippedVersion === update.version);
  await app.press("id:check-updates");
  await app.waitFor("id:update-download");
  await app.press("id:update-mode-auto");
  await app.waitUntil(() => saved().updateMode === "auto");
  expect(app.count("id:update-download")).toBe(1);
  expect(calls).toEqual(["check", "check"]);
  await app.press("id:update-download");
  await app.waitFor("id:update-install-on-quit");
  expect(calls).toEqual(["check", "check"]);
});

test("switching to automatic updates stages an available version once", async () => {
  const { app, calls, show } = await monitor({ mode: "manual" });
  await show();
  await app.waitFor("id:update-download");
  await app.press("id:update-mode-auto");
  await app.waitFor("text:v0.10.0 将在退出时安装");
  expect(calls).toEqual(["check", "schedule"]);
});

test("manual mode stays offline at startup and an up-to-date native check needs no API fallback", async () => {
  const { app, calls, saved, show } = await monitor({ mode: "manual", native: null });
  await app.clock!.fastForward(day);
  expect(calls).toEqual([]);
  await show();
  await app.waitFor("text:已是最新版本");
  expect(calls).toEqual(["check"]);
  expect(app.requests()).toEqual([]);
  for (const mode of ["notify", "auto", "manual"]) {
    await app.press("id:update-mode-" + mode);
    await app.waitUntil(() => saved().updateMode === mode);
  }
  await app.press("id:update-close");
  await app.clock!.fastForward(day);
  expect(calls).toEqual(["check"]);
});

test("development builds read the public manifest without relying on the GitHub API", async () => {
  for (const mac of [false, true]) {
    const { app, calls, show } = await monitor({ development: true, mode: "auto", mac, manifest: { body: manifest } });
    await show();
    await app.waitFor("id:update-installer");
    expect(app.requests().map(r => r.url)).toEqual([manifestUrl]);
    expect(calls).toEqual([]);
    expect(app.count("id:update-download")).toBe(0);
    await app.press("id:update-installer");
    expect(app.openedUrls()).toEqual([base + (mac ? "macos-arm64.dmg" : "windows-x64-setup.exe")]);
  }
});

test("Windows can read the manifest through system networking when the terminal proxy fails", async () => {
  const { app, show, calls } = await monitor({
    development: true, manifest: { error: "connection refused" }, systemManifest: JSON.stringify(manifest),
  });
  await show();
  await app.waitFor("id:update-installer");
  expect(app.requests().map(r => r.url)).toEqual([manifestUrl]);
  expect(calls).toEqual([]);
});

test("a system manifest after a failed native check never becomes an automatic update", async () => {
  const { app, show, calls } = await monitor({
    mode: "auto", native: "unreachable", systemManifest: JSON.stringify(manifest),
  });
  await show();
  await app.waitFor("id:update-installer");
  expect(app.requests()).toEqual([]);
  expect(app.count("id:update-download")).toBe(0);
  expect(calls).toEqual(["check"]);
});

test("a manifest for another app or archive cannot supply an installer", async () => {
  for (const body of [{ ...manifest, id: "other" }, { ...manifest, platforms: {} },
    { ...manifest, platforms: { "windows-x86_64": { ...manifest.platforms["windows-x86_64"], url: "https://example.org/file" } } }]) {
    const { app, show } = await monitor({ safe: false, manifest: { body }, api: () => ({ status: 404 }) });
    await show();
    await app.waitFor("text:暂无正式版本");
    expect(app.requests().map(r => r.url)).toEqual([manifestUrl, latest]);
    expect(app.count("id:update-installer")).toBe(0);
  }
});

test("development builds retry API failures and open only GitHub links for existing packages", async () => {
  let attempt = 0;
  const { app, calls, show } = await monitor({
    development: true,
    api: () => ++attempt === 1 ? { status: 429 } : {
      body: { tag_name: "v0.10.0", assets: [
        { name: "nstats-0.10.0-windows-x64-setup.exe", size: 20, browser_download_url: "https://example.org/file" },
        { name: "nstats-0.10.0-windows-x64-update.zip", size: 15 },
      ] },
    },
  });
  await app.clock!.fastForward(day);
  expect(app.requests()).toEqual([]);
  await show();
  await app.waitFor("text:GitHub 暂时限制了访问，请稍后再试。");
  await app.press("id:update-retry");
  await app.waitFor("id:update-installer");
  expect(app.count("text:下载安装包")).toBe(1);
  expect(app.count("id:update-download")).toBe(0);
  await app.press("id:update-installer");
  await app.press("id:update-releases");
  expect(app.openedUrls()).toEqual([base + "windows-x64-setup.exe", releases + "/tag/v0.10.0"]);
  expect(calls).toEqual([]);
});

test("a rate-limited API fallback shows GitHub's reset time in local time", async () => {
  const reset = new Date(2026, 11, 13, 9, 34, 19).getTime();
  const { app, show } = await monitor({
    development: true, api: () => ({ status: 403, headers: { "X-RateLimit-Reset": String(reset / 1000) } }),
  });
  await app.clock!.setSystemTime(reset - 60000);
  await show();
  await app.waitFor("text:GitHub 暂时限制了访问，请在 09:34:19 后重试。");
});

test("a read-only Windows installation only offers the setup program", async () => {
  const { app, calls, show } = await monitor({ mode: "auto", native: { ...update, canInstall: false } });
  await show();
  await app.waitFor("id:update-installer");
  expect(app.count("text:下载安装包")).toBe(1);
  expect(app.count("id:update-download")).toBe(0);
  await app.press("id:update-installer");
  expect(app.openedUrls()).toEqual([base + "windows-x64-setup.exe"]);
  expect(calls).toEqual(["check"]);
});

test("untrusted archives fall back to the platform DMG and browser errors stay visible", async () => {
  const { app, calls, show } = await monitor({
    mac: true, mode: "auto", native: { ...update, url: "https://example.org/other.tar.gz" },
    api: () => ({ body: { tag_name: "v0.10.0", assets: [{ name: "nstats-0.10.0-macos-arm64.dmg", size: 10 }] } }),
  });
  await show();
  await app.waitFor("id:update-installer");
  await app.failOpenUrls("*");
  await app.press("id:update-installer");
  await app.waitFor("text:无法打开浏览器，请稍后重试。");
  expect(app.openedUrls()).toEqual([base + "macos-arm64.dmg"]);
  expect(calls).toEqual(["check"]);
});

test("a mixed install directory bypasses native updates and rejects prereleases", async () => {
  const { app, calls, show } = await monitor({
    safe: false, api: () => ({ body: { tag_name: "v0.10.0", prerelease: true, assets: [] } }),
  });
  await show();
  await app.waitFor("text:未能识别 GitHub 发布信息。");
  expect(app.count("id:update-download")).toBe(0);
  expect(calls).toEqual([]);
});

test("a repository without a stable release is distinct from a network failure", async () => {
  let online = true;
  const { app, show } = await monitor({ development: true,
    api: () => online ? { status: 404 } : { error: "offline" } });
  await show();
  await app.waitFor("text:暂无正式版本");
  expect(app.count("id:update-installer")).toBe(0);
  online = false;
  await app.press("id:update-retry");
  await app.waitFor("text:检查更新失败");
  await app.waitFor("text:无法连接 GitHub，请检查网络和代理设置。");
});
