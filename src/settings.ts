import { Storage, cleanup, signal } from "nsh";
import { platform } from "process";
import { savedFont } from "./fonts";
import { hardware, type Settings } from "./model";
import { validTiming } from "./sampling";
import { normalizeTaskbarColor, taskbarMetrics } from "./taskbar-theme";

const settingsKey = "monitor-settings";
const trayMetrics = new Set<Settings["trayMetric"]>([...hardware, "combined", "icon"]);

export function validSettings(value: (Partial<Settings> & { taskbarFont?: string }) | null): Settings {
  // The old Windows default was saved even if the font picker was never used.
  const legacyFont = value?.taskbarFont === "Segoe UI" ? "system" : value?.taskbarFont;
  const fontFamily = savedFont(value?.fontFamily ?? legacyFont, platform);
  const trayMetric = value?.trayMetric;
  const taskbarColors: Settings["taskbarColors"] = {};
  for (const metric of taskbarMetrics) {
    const color = normalizeTaskbarColor(value?.taskbarColors?.[metric]);
    if (color) taskbarColors[metric] = color;
  }
  return {
    ...validTiming(value),
    fontFamily,
    showMainAtLogin: value?.showMainAtLogin === true,
    sidebarCollapsed: value?.sidebarCollapsed === true,
    trayMetric: trayMetric && trayMetrics.has(trayMetric) ? trayMetric : "cpu",
    paused: value?.paused === true,
    taskbarWidget: value?.taskbarWidget !== false,
    taskbarGpu: value?.taskbarGpu === true,
    taskbarColors,
    taskbarPreviewBackground: normalizeTaskbarColor(value?.taskbarPreviewBackground),
    appearance: value?.appearance === "light" || value?.appearance === "dark" ? value.appearance : "system",
    language: value?.language === "zh" || value?.language === "en" ? value.language : "system",
    updateMode: value?.updateMode === "auto" || value?.updateMode === "manual" ? value.updateMode : "notify",
    skippedVersion: typeof value?.skippedVersion === "string" ? value.skippedVersion : undefined,
    lastUpdateCheck: typeof value?.lastUpdateCheck === "number" ? value.lastUpdateCheck : undefined,
  };
}

export function createSettings() {
  const settings = signal(validSettings(null));
  const initialized = signal(false);
  let settingsEdited = false;
  let stopped = false;

  function changeSettings(patch: Partial<Settings>) {
    const next = validSettings({ ...settings(), ...patch });
    settingsEdited = true;
    settings.set(next);
    void Storage.setItem(settingsKey, JSON.stringify(next)).catch((error) => {
      console.warn("NStats could not save settings", error);
    });
  }

  void Storage.getItem(settingsKey).then((value) => {
    if (value && !settingsEdited && !stopped) settings.set(validSettings(JSON.parse(value) as Partial<Settings>));
  }).catch((error) => {
    console.warn("NStats could not load settings", error);
  }).finally(() => {
    if (stopped) return;
    initialized.set(true);
  });
  cleanup(() => { stopped = true; });
  return { settings, initialized, changeSettings };
}
