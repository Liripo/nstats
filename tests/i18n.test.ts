import { expect, open, test } from "nsh/test";
import { validSettings } from "../src/settings";

function desktop(locale: string, language = "system", platform: "windows" | "macos" = "windows") {
  return open("../App.tsx", {
    locale, platform, width: 1140, height: 748,
    modules: { process: { platform } },
    storage: { "monitor-settings": JSON.stringify({ language, paused: true, interval: 5 }) },
  });
}

test("system language follows regional locales and falls back to English", async () => {
  expect(validSettings(null).language).toBe("system");
  expect(validSettings(JSON.parse('{"language":"unknown"}')).language).toBe("system");
  for (const locale of ["en-GB", "fr-FR", "zh-Hans-CN"]) {
    const app = await desktop(locale);
    await app.waitFor(locale.startsWith("zh") ? "text:默认每 5 秒采样" : "text:Default interval 5s");
    await app.press("id:pick-memory");
    await app.waitFor(locale.startsWith("zh") ? "text:内存分配" : "text:Memory allocation");
  }
});

test("changing language updates both windows and preserves the selected page and settings", async () => {
  const app = await desktop("en-US", "zh");
  await app.waitFor("text:已暂停");
  await app.press("id:pick-disk");
  await app.press("id:pick-settings");
  const saved = () => JSON.parse(app.storage()["monitor-settings"]);
  await app.press("id:language-en");
  await app.waitFor("text:Disk activity");
  await app.waitFor("text:Check for updates");
  await app.waitUntil(() => saved().language === "en");
  expect(saved().interval).toBe(5);
  expect(saved().paused).toBe(true);
  expect(app.texts()).toContain("I/O 5s · Space 10s");
  await app.press("id:language-zh");
  await app.waitFor("text:磁盘活动");
  await app.waitFor("text:检查更新");
  await app.press("id:language-system");
  await app.waitFor("text:Disk activity");
  await app.waitUntil(() => saved().language === "system");
  await app.window("settings").pressClose();
  await app.press("id:pick-settings");
  await app.waitFor("text:Language");
});

test("English is restored over a Chinese locale on macOS", async () => {
  const app = await desktop("zh-CN", "en", "macos");
  await app.waitFor("text:Paused");
  await app.press("id:pick-settings");
  await app.waitFor("text:Menu bar metrics");
  expect(app.texts()).toContain("Icon only");
  expect(app.texts()).toContain("CPU + RAM");
});

test("the Windows taskbar uses English labels and menu actions", async () => {
  const app = await open("./fixtures/taskbar.tsx", { platform: "windows", locale: "en-US", clock: {} });
  await app.waitFor("id:taskbar-quick");
  expect(app.texts()).toContain("RAM:");
  await app.rightClick("id:taskbar-upload");
  expect(app.menu()?.map(item => item.label)).toEqual(["Open NStats", "Settings", "Quit NStats"]);
});
