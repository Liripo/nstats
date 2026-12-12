import { t } from "nsh/i18n";
import { Text, View, colorScheme, computed, effect, signal } from "nsh";
import type { Bounds, TextStyle } from "nsh";
import { Menu, Window, type MenuItem } from "nsh/desktop";
import type { Reading, Settings, TaskbarBounds, TaskbarMetric } from "./model";
import { taskbarArrowTint, taskbarTint } from "./taskbar-theme";
import { fontStack } from "./fonts";
import { usagePercent } from "./readings";
import { empty, percent } from "./ui";

const gpuWidth = 32;
const columnGap = 8;
const widgetWidth = (showGpu: boolean) => 148 + (showGpu ? columnGap + gpuWidth : 0);
const textStyle: TextStyle = {
  numberOfLines: 1,
  fontSize: 12,
  lineHeight: 14,
  textAlign: "left",
  fontVariant: ["tabular-nums"],
};

export function lightTaskbar(reading: Reading | null) {
  return reading?.taskbar?.light ?? colorScheme() === "light";
}

function placement(bar: TaskbarBounds | undefined, width: number): Bounds | undefined {
  if (!bar?.visible || bar.dpi <= 0) return;
  const scale = bar.dpi / 96;
  const height = Math.min(34, Math.floor(bar.height / scale) - 4);
  const x = Math.floor(bar.trayX / scale) - width - 2;
  if (height < 28 || x < bar.x / scale) return;
  return {
    origin: { x, y: Math.round((bar.y + bar.height / 2) / scale - height / 2) },
    size: { width, height },
  };
}

function rate(value: number | undefined): string {
  if (value === undefined) return empty;
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB/s`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(2)} MB/s`;
  return `${(value / 1024).toFixed(2)} KB/s`;
}

export function TaskbarWidget(props: {
  reading: () => Reading | null;
  settings: () => Settings;
  enabled: () => boolean;
  onPress: (bounds: Bounds) => void;
  menu: readonly MenuItem[];
}) {
  const bounds = signal<Bounds | undefined>(undefined);
  const taskbar = computed(() => props.reading()?.taskbar);
  const anchor = computed(() => {
    const bar = taskbar();
    if (!props.enabled() || bar?.visible === false) return null;
    return placement(bar, widgetWidth(props.settings().taskbarGpu));
  });

  effect(() => {
    const sample = anchor();
    // Unknown geometry can be transient while Explorer rebuilds the notification area.
    // A deliberate hide (null) takes effect immediately.
    if (sample === undefined) {
      const timer = setTimeout(() => bounds.set(undefined), 2500);
      return () => clearTimeout(timer);
    }
    bounds.set(sample ?? undefined);
  });

  effect(() => {
    const target = bounds();
    if (!target) return;
    const window = Window.get("taskbar-meter");
    const state = window?.state();
    if (!window || !state) return;
    if (!state.visible || state.minimized) window.show();
    const actual = state.bounds;
    if (Math.abs(actual.origin.x - target.origin.x) > 1 || Math.abs(actual.origin.y - target.origin.y) > 1
      || Math.abs(actual.size.width - target.size.width) > 1 || Math.abs(actual.size.height - target.size.height) > 1) {
      window.setBounds(target);
    }
  });

  return (
    <Window
      id="taskbar-meter"
      title="NStats.Taskbar"
      kind="overlay"
      open={!!bounds()}
      defaultPosition={bounds()?.origin}
      defaultSize={bounds()?.size}
      minSize={null}
      frame="none"
      level="aboveDock"
      activate={false}
      focusable={false}
      closeOnBlur={false}
      closeOnEscape={false}
      minimizable={false}
      taskbar={false}
      pointerEvents="auto"
      transparent
      shadow={false}
    >
      <View testID="taskbar-quick" role="button" accessibilityLabel={t("app.quick")}
        style={{ flex: 1, cursor: "pointer" }}
        onContextMenu={() => {
          // NSH on Windows offsets an explicit point from the main window, not the overlay.
          void Menu.popup(props.menu);
        }}
        onPress={() => {
          const anchor = bounds();
          if (anchor) props.onPress(anchor);
        }}>
        <TaskbarReadings reading={props.reading} settings={props.settings} />
      </View>
    </Window>
  );
}

export function TaskbarReadings(props: {
  reading: () => Reading | null;
  settings: () => Settings;
  idPrefix?: "preview" | "picker";
}) {
  const cpu = computed(() => percent(props.reading()?.cpu, 0));
  const gpu = computed(() => percent(props.reading()?.gpu?.usage, 0));
  const memory = computed(() => percent(usagePercent(props.reading()?.memory), 0));
  const upload = computed(() => rate(props.reading()?.network?.upload));
  const download = computed(() => rate(props.reading()?.network?.download));
  const light = computed(() => lightTaskbar(props.reading()));
  const metricStyle = (metric?: TaskbarMetric): TextStyle => ({
    ...textStyle, fontFamily: fontStack(props.settings().fontFamily),
    color: metric ? taskbarTint(props.settings(), light(), metric) : taskbarArrowTint(light()),
  });
  const id = (metric: TaskbarMetric) => (props.idPrefix ?? "taskbar") + "-" + metric;
  return (
    <View style={{
      width: widgetWidth(props.settings().taskbarGpu), height: "100%", flexDirection: "row", alignItems: "center", paddingHorizontal: 2,
      backgroundColor: "transparent",
    }}>
      <View style={{ width: 14, paddingRight: 2 }}>
        <Text adjustsFontSizeToFit style={metricStyle()}>↑:</Text>
        <Text adjustsFontSizeToFit style={metricStyle()}>↓:</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text testID={id("upload")} accessibilityLabel={t("taskbar.upload", { rate: upload() })} adjustsFontSizeToFit style={metricStyle("upload")}>{upload()}</Text>
        <Text testID={id("download")} accessibilityLabel={t("taskbar.download", { rate: download() })} adjustsFontSizeToFit style={metricStyle("download")}>{download()}</Text>
      </View>
      <View style={{ width: 58, marginLeft: columnGap }}>
        {(["cpu", "memory"] as const).map(metric => (
          <View testID={id(metric)} style={{ flexDirection: "row", alignItems: "center", gap: 2, height: 14 }}>
            <Text adjustsFontSizeToFit style={{ ...metricStyle(metric), width: 27 }}>{metric === "cpu" ? "CPU:" : t("taskbar.ram")}</Text>
            <Text testID={id(metric) + "-value"} adjustsFontSizeToFit style={{ ...metricStyle(metric), flex: 1 }}>
              {metric === "cpu" ? cpu() : memory()}
            </Text>
          </View>
        ))}
      </View>
      {props.settings().taskbarGpu && (
        <View testID={id("gpu")} style={{ width: gpuWidth, marginLeft: columnGap }}>
          <Text adjustsFontSizeToFit style={metricStyle("gpu")}>GPU:</Text>
          <Text testID={id("gpu") + "-value"} adjustsFontSizeToFit style={metricStyle("gpu")}>{gpu()}</Text>
        </View>
      )}
    </View>
  );
}
