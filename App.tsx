import { t, setLocale } from "nsh/i18n";
import { cleanup, computed, effect, mount, setColorScheme, signal, untracked } from "nsh";
import type { Bounds, Point, Size } from "nsh";
import { Application, Tray, Window, displays, isAvailable } from "nsh/desktop";
import { platform } from "process";
// NSH treats SVG menu bar icons as monochrome templates on macOS. Keep the color PNG pair on both platforms.
import trayIcon from "./assets/tray.png";
import { Dashboard, QuickView, type Page } from "./src/Dashboard";
import { Preferences, settingsSize } from "./src/Preferences";
import { createLaunchAtLogin } from "./src/launch-at-login";
import { createUpdates } from "./src/updates";
import { createMonitor } from "./src/monitor";
import { createSettings } from "./src/settings";
import { TaskbarWidget } from "./src/TaskbarWidget";
import { monitorMenu } from "./src/desktop-menu";
import type { DashboardProps, Reading, Settings } from "./src/model";
import { usagePercent } from "./src/readings";
import { AppFont, empty, percent } from "./src/ui";

const traySize = { width: 350, height: 650 };

function trayRate(bytes?: number): string {
  if (bytes === undefined) return empty;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MiB/s`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KiB/s`;
  return `${Math.round(bytes)} B/s`;
}

function trayText(metric: Settings["trayMetric"], reading: Reading | null): string {
  switch (metric) {
    case "cpu":
      return `CPU ${percent(reading?.cpu, 0)}`;
    case "gpu":
      return `GPU ${percent(reading?.gpu?.usage, 0)}`;
    case "memory":
      return `RAM ${percent(usagePercent(reading?.memory), 0)}`;
    case "disk":
      return t("metric.disk") + " " + percent(usagePercent(reading?.disks?.[0]), 0);
    case "network":
      return `↓ ${trayRate(reading?.network?.download)}  ↑ ${trayRate(reading?.network?.upload)}`;
    case "combined":
      return `CPU ${percent(reading?.cpu, 0)}  RAM ${percent(usagePercent(reading?.memory), 0)}`;
    case "icon":
      return "";
  }
}

function trayPlacement(icon: Bounds): { position: Point; size: Size } {
  const center = {
    x: icon.origin.x + icon.size.width / 2,
    y: icon.origin.y + icon.size.height / 2,
  };
  const available = displays();
  const display = available.find(({ bounds }) =>
    center.x >= bounds.origin.x && center.x < bounds.origin.x + bounds.size.width
      && center.y >= bounds.origin.y && center.y < bounds.origin.y + bounds.size.height,
  ) ?? available.find((item) => item.primary);
  if (!display) return { position: { x: center.x - traySize.width / 2, y: center.y + 20 }, size: traySize };

  const area = display.visibleBounds;
  const size = {
    width: Math.min(area.size.width, traySize.width),
    height: Math.min(area.size.height, traySize.height),
  };
  const x = center.x - size.width / 2;
  const y = center.y < area.origin.y + area.size.height / 2
    ? icon.origin.y + icon.size.height + 6
    : icon.origin.y - size.height - 6;
  return {
    position: {
      x: Math.max(area.origin.x, Math.min(x, area.origin.x + area.size.width - size.width)),
      y: Math.max(area.origin.y, Math.min(y, area.origin.y + area.size.height - size.height)),
    },
    size,
  };
}

function App() {
  const { settings, changeSettings, initialized } = createSettings();
  const launchAtLogin = createLaunchAtLogin();
  const showMain = signal(!launchAtLogin.startedAtLogin);
  if (launchAtLogin.startedAtLogin) {
    // Read the preference once, before opening any dashboard. Later changes apply next login.
    effect(() => {
      if (initialized() && untracked(settings).showMainAtLogin) showMain.set(true);
    });
  }
  const page = signal<Page>("overview");
  const language = computed(() => settings().language);
  effect(() => setLocale(language() === "system" ? null : language() === "zh" ? "zh-CN" : "en-US"));
  effect(() => Window.get("settings")?.set({ title: t("app.settingsWindow") }));
  effect(() => Window.get("tray")?.set({ title: t("app.quickWindow") }));
  const appearance = computed(() => settings().appearance);
  const font = computed(() => settings().fontFamily);
  effect(() => setColorScheme(appearance()));
  const mainRanks = signal(false);
  const trayRanks = signal(false);
  function visible(id: string) {
    const state = Window.get(id)?.state();
    return !!state?.visible && !state.minimized;
  }
  const mainVisible = computed(() => showMain() && visible("main"));
  const meterEnabled = computed(() => settings().taskbarWidget && !settings().paused);
  const ranksVisible = computed(() => (mainRanks() && mainVisible()) || (trayRanks() && visible("tray")));
  const { reading, history, status, updatedAt } = createMonitor(settings, initialized, ranksVisible);
  const trayLabel = computed(() => {
    const { paused, trayMetric } = settings();
    if (paused && trayMetric !== "icon") return t("status.paused");
    return trayText(trayMetric, reading());
  });
  const updates = createUpdates(settings, changeSettings, initialized);
  const dashboard: DashboardProps = {
    reading, history, settings, status, updatedAt, platform,
    onSettingsChange: changeSettings,
    onProcessDemand: mainRanks.set,
  };

  function openSettings() {
    const existing = Window.get("settings");
    if (existing) {
      existing.show();
      existing.focus();
      return;
    }
    Window.open(() => <AppFont.Provider value={font}>
      <Preferences {...dashboard} updates={updates} launchAtLogin={launchAtLogin} />
    </AppFont.Provider>, {
      id: "settings", kind: "normal", title: t("app.settingsWindow"), defaultPosition: "center",
      defaultSize: settingsSize, minSize: { width: 420, height: 380 },
      movable: true, resizable: true,
    }).focus();
  }

  function openDashboard() {
    Window.get("tray")?.close();
    const main = Window.get("main");
    if (main) {
      main.show();
      main.focus();
    }
    else showMain.set(true);
  }

  function openTray(bounds: Bounds | null) {
    const popup = Window.get("tray");
    if (popup) {
      popup.close();
      return;
    }
    const { position, size } = bounds ? trayPlacement(bounds) : { position: "center" as const, size: traySize };
    Window.open(() => <AppFont.Provider value={font}>
      <QuickView {...dashboard} onProcessDemand={trayRanks.set}
        onOpenDashboard={id => { page.set(id); openDashboard(); }} />
    </AppFont.Provider>, {
      id: "tray", title: t("app.quickWindow"), kind: "popup", defaultSize: size, minSize: null,
      defaultPosition: position, closeOnBlur: true, closeOnEscape: true,
    }).focus();
  }

  const menu = computed(() => monitorMenu({ platform, openDashboard, openSettings }));
  const unsubscribe = isAvailable ? Application.on("reopen", openDashboard) : undefined;
  if (isAvailable) {
    const showTray = signal(platform !== "windows");
    if (platform === "windows") {
      effect(() => {
        if (!meterEnabled()) {
          showTray.set(true);
          return;
        }
        if (visible("taskbar-meter")) {
          showTray.set(false);
          return;
        }
        // Let Windows present the overlay before falling back to the tray icon.
        if (status() === "loading") return;
        const timer = setTimeout(() => showTray.set(true), 800);
        return () => clearTimeout(timer);
      });
    }
    effect(() => {
      if (!showTray()) {
        Tray.set(null);
        return;
      }
      const label = trayLabel();
      Tray.set({
        icon: trayIcon,
        title: label ? [{ text: label }] : [],
        tooltip: label ? `NStats · ${label}` : "NStats",
        onClick: ({ bounds }) => openTray(bounds),
        menu: menu(),
      });
    });
  }

  if (unsubscribe) cleanup(unsubscribe);

  return (
    <>
      <Window id="main" title="NStats" open={showMain()} restoreBounds
        onOpenChange={({ open }) => showMain.set(open)}>
        <AppFont.Provider value={font}>
          <Dashboard {...dashboard} page={page} onSettings={openSettings}
            updateNotice={updates.notice()} onUpdate={() => { openSettings(); updates.show(); }} />
        </AppFont.Provider>
      </Window>
      {platform === "windows" && isAvailable
        ? <TaskbarWidget reading={reading} settings={settings} onPress={openTray} menu={menu()}
            enabled={meterEnabled} />
        : null}
    </>
  );
}

mount(App);
