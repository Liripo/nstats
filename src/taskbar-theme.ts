import type { Settings, TaskbarMetric } from "./model";

export function taskbarArrowTint(light: boolean) {
  return light ? "#124B78" : "#9CDEFF";
}

export function taskbarTint(settings: Settings, light: boolean, metric: TaskbarMetric) {
  const chosen = settings.taskbarColors[metric];
  if (chosen) return chosen;
  if (metric === "upload") return light ? "#B6382C" : "#FF9286";
  if (metric === "download") return light ? "#13734D" : "#68DB9A";
  return light ? "#000000" : "#FFFFFF";
}

export function previewBackground(settings: Settings, light: boolean) {
  return settings.taskbarPreviewBackground ?? (light ? "#F0EEE6" : "#373630");
}

export function previewInk(background: string) {
  const linear = (index: number) => {
    const channel = parseInt(background.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
  return luminance > 0.18 ? "#141413" : "#FFFFFF";
}

export const previewPalette = [
  { label: "color.white", color: "#FFFFFF" },
  { label: "color.ivory", color: "#F0EEE6" },
  { label: "color.lightGray", color: "#E4E6ED" },
  { label: "color.sand", color: "#F4DFD1" },
  { label: "color.warmGray", color: "#373630" },
  { label: "color.charcoal", color: "#222222" },
  { label: "color.ink", color: "#141413" },
] as const;

export const taskbarPalette = [
  { label: "color.black", color: "#000000" },
  { label: "color.red", color: "#B6382C" },
  { label: "color.green", color: "#13734D" },
  { label: "color.ice", color: "#9CDEFF" },
  { label: "color.navy", color: "#124B78" },
  { label: "color.mint", color: "#9CEBC6" },
  { label: "color.amber", color: "#FFD38B" },
  { label: "color.lavender", color: "#CEBAFF" },
  { label: "color.coral", color: "#FFADA9" },
  { label: "color.pearl", color: "#F1F5F9" },
] as const;

export const taskbarMetrics: TaskbarMetric[] = ["upload", "download", "cpu", "memory", "gpu"];

export function normalizeTaskbarColor(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const hex = value.trim().replace(/^#/, "");
  if (/^[\da-fA-F]{6}$/.test(hex)) return `#${hex.toUpperCase()}`;
  if (/^[\da-fA-F]{3}$/.test(hex)) {
    return `#${[...hex.toUpperCase()].map((digit) => digit.repeat(2)).join("")}`;
  }
}
