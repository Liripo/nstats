import { appInfo, signal, Storage } from "nsh";
import { Application, isAvailable } from "nsh/desktop";
import { Startup } from "nstats-native";
import { platform } from "process";

const initializedKey = "launch-at-login-initialized";

export function createLaunchAtLogin() {
  const supported = isAvailable && (platform === "windows" || platform === "macos");
  const available = signal(supported && !appInfo().development);
  const startedAtLogin = available() && Startup.wasLoginLaunch();
  const enabled = signal(false);
  const busy = signal(false);
  const issue = signal<"approval" | "failed" | null>(null);

  async function sync(action: "initialize" | "refresh" | boolean) {
    if (!available() || busy()) return;
    busy.set(true);
    try {
      if (action === "initialize") {
        if (await Storage.getItem(initializedKey) === null) {
          // Only the first run applies a default. The OS owns the actual setting.
          await Storage.setItem(initializedKey, "1");
          action = true;
        } else if (platform !== "windows" || startedAtLogin) {
          return;
        }
      }
      if (typeof action === "boolean") await Application.setLaunchAtLogin(action);
      const actual = await Application.launchAtLogin();
      if (typeof action === "boolean" && actual !== action) {
        issue.set(action ? "approval" : "failed");
      } else if (actual && platform === "windows" && !Startup.markLoginItem()) {
        // Older releases registered the same executable without a login argument.
        issue.set("failed");
      } else if (action !== "refresh" || actual !== enabled()) {
        issue.set(null);
      }
      enabled.set(actual);
    } catch (error) {
      if ((error as { code?: string })?.code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM") {
        available.set(false);
        return;
      }
      issue.set("failed");
      console.warn("NStats could not sync launch at login", error);
    } finally {
      busy.set(false);
    }
  }

  const initialized = sync("initialize");
  return {
    startedAtLogin, available, enabled, busy, issue,
    refresh: () => initialized.then(() => sync("refresh")),
    change: (value: boolean) => sync(value),
  };
}

export type LaunchAtLogin = ReturnType<typeof createLaunchAtLogin>;
