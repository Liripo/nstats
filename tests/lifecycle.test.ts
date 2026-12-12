import { expect, open, test } from "nsh/test";

for (const platform of ["windows", "macos"] as const) {
  for (const development of [true, false]) {
    const mode = development ? "development" : "release";
    test(`${platform} ${mode} stays in the background and reopens the last page after closing`, async () => {
      const app = await open("../App.tsx", {
        locale: "zh-CN",
        platform,
        modules: { process: { platform }, nsh: { appInfo: { development } } },
        storage: { "monitor-settings": JSON.stringify({ paused: true }) },
      });
      await app.waitFor("id:pick-settings");
      await app.press("id:pick-settings");
      await app.waitFor("id:settings-panel");
      await app.window("settings").pressClose();
      expect(app.quit()).toBe(false);
      expect(app.windowIds()).toEqual(["main"]);

      await app.press("id:pick-memory");
      await app.window("main").pressClose();
      expect(app.quit()).toBe(false);
      expect(app.windowIds()).toEqual([]);
      await app.reopen();
      await app.waitFor("id:analytics-memory");

      await app.press("id:pick-settings");
      await app.waitFor("id:settings-panel");
      await app.window("main").pressClose();
      expect(app.quit()).toBe(false);
      expect(app.windowIds()).toEqual(["settings"]);
      await app.window("settings").pressClose();
      expect(app.quit()).toBe(false);
      await app.reopen();
      await app.waitFor("id:analytics-memory");
      expect(app.windowIds()).toEqual(["main"]);
    });
  }
}
