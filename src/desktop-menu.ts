import { t } from "nsh/i18n";
import { Application, type MenuItem } from "nsh/desktop";

export function monitorMenu(actions: {
  platform: string;
  openDashboard: () => void;
  openSettings: () => void;
}): MenuItem[] {
  return [
    { label: t("app.open"), onSelect: actions.openDashboard },
    { label: t("app.settings"), onSelect: actions.openSettings },
    { type: "separator" },
    actions.platform === "windows"
      ? { label: t("app.quit"), onSelect: () => Application.quit() }
      : { role: "quit", label: t("app.quit") },
  ];
}
