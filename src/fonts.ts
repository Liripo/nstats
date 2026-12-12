import { t } from "nsh/i18n";
import { platform } from "process";

const windows = ["Segoe UI", "Microsoft YaHei UI", "SimSun", "Consolas", "Cascadia Mono", "Arial", "Tahoma"];
const mac = ["PingFang SC", "Songti SC", "Helvetica Neue", "Menlo", "Arial", "Monaco"];
const titles: Record<string, () => string> = {
  "Microsoft YaHei UI": () => t("settings.yahei"), SimSun: () => t("settings.simsun"),
  "PingFang SC": () => t("settings.pingfang"), "Songti SC": () => t("settings.songti"),
};

const defaults = platform === "macos" ? {
  title: "Songti SC, STSong, Noto Serif SC, New York, Georgia, serif",
  figure: "New York, Georgia, Songti SC, serif",
  body: "PingFang SC, SF Pro Text, system-ui",
} : {
  title: "Noto Serif SC, Source Han Serif SC, SimSun, Georgia, serif",
  figure: "Georgia, Noto Serif SC, SimSun, serif",
  body: "Segoe UI, Microsoft YaHei UI, Noto Sans SC, system-ui",
};

export function fontChoices(os: string) {
  return [
    { value: "system", title: t("settings.defaultFont") },
    ...(os === "macos" ? mac : windows).map(value => ({ value, title: titles[value]?.() ?? value })),
  ];
}

export function savedFont(value: unknown, os: string) {
  return typeof value === "string" && (os === "macos" ? mac : windows).includes(value) ? value : "system";
}

export type FontRole = keyof typeof defaults;

export function fontStack(name: string, role: FontRole = "body") {
  return name === "system" ? defaults[role] : name + ", " + defaults.body;
}
