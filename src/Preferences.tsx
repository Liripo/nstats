import { t } from "nsh/i18n";
import { Scroll, View, signal, type JSX } from "nsh";
import { currentWindow } from "nsh/desktop";
import { Button, ColorField, ColorPicker, ColorSwatch, Dialog } from "nsh/base";
import { ColorArea, ColorSlider } from "../components/ui/color-picker";
import { Icon, Pipette } from "../lib/ui/icons";
import { pickScreenColor } from "./eyedropper";
import { Switch } from "../components/ui/switch";
import { intervals, metricLabels, metrics, secondsFor } from "./sampling";
import type { DashboardProps, TaskbarMetric } from "./model";
import { normalizeTaskbarColor, previewBackground, previewInk, previewPalette, taskbarPalette, taskbarTint } from "./taskbar-theme";
import { Button as Segment, Glyph, PageTitle, Text, appTypeface, between, caption, colors, focusRing, heading, panel, row, type GlyphName } from "./ui";
import { fontChoices } from "./fonts";
import { Action, Choice } from "./PreferenceControls";
import { TaskbarReadings, lightTaskbar } from "./TaskbarWidget";
import { UpdateDialog } from "./UpdateDialog";
import type { Updates } from "./updates";
import type { LaunchAtLogin } from "./launch-at-login";

export const settingsSize = { width: 488, height: 548 };
const intervalChoices = [1, 2, 5, 10] as const;
const trayRows = [
  [["cpu", "metric.cpu"], ["gpu", "metric.gpu"], ["memory", "metric.memory"], ["disk", "metric.disk"]],
  [["network", "metric.network"], ["combined", "settings.menuMemory"], ["icon", "settings.iconOnly"]],
] as const;

function SettingLabel(props: { title: string; icon: GlyphName }) {
  return (
    <View style={{ ...row, gap: 10 }}>
      <Glyph name={props.icon} size={17} tint={colors().subtle} />
      <Text style={{ ...heading(), fontSize: 15, fontWeight: "500" }}>{props.title}</Text>
    </View>
  );
}

function Section(props: { children: JSX.Element }) {
  return (
    <View style={{ ...panel(), paddingVertical: 10, gap: 8 }}>
      {props.children}
    </View>
  );
}

function SamplingPreferences(props: DashboardProps) {
  const window = currentWindow();
  const expanded = signal(false);
  return (
    <Section>
      <View style={between}>
        <SettingLabel title={t("settings.interval")} icon="clock" />
        <View style={{ ...row, gap: 2 }}>
          {intervalChoices.map(interval => (
            <Segment title={t("time.seconds", { count: interval })} selected={props.settings().interval === interval}
              onPress={() => props.onSettingsChange({ interval })} />
          ))}
        </View>
      </View>
      <View style={{ ...between, paddingLeft: 27 }}>
        <Text style={caption()}>{props.platform === "macos" ? t("settings.menuHint") : t("settings.taskbarHint")}</Text>
        <Action title={expanded() ? t("settings.collapse") : t("settings.byMetric")} expanded={expanded()} onPress={() => expanded.set(!expanded())} />
      </View>
      {expanded() && (
        <View style={{ gap: 12, paddingTop: 8 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
            {metrics.map((id, index) => (
              <View style={{ ...between, ...((window.state()?.contentBounds.size ?? settingsSize).width >= 480
                ? { width: "50%" as const, paddingLeft: index % 2 ? 12 : 0, paddingRight: index % 2 ? 0 : 12 }
                : { width: "100%" as const }) }}>
                <Text style={{ fontSize: 13, color: colors().secondary }}>{t(metricLabels[id])}</Text>
                <Choice id={"period-" + id} name={t("settings.metricInterval", { name: t(metricLabels[id]) })} width={120}
                  items={[{ value: "auto", title: t("settings.defaultPeriod", { count: secondsFor({ interval: props.settings().interval, intervals: {} }, id) }) },
                    ...intervals.map(count => ({ value: String(count), title: t("time.seconds", { count }) }))]}
                  value={String(props.settings().intervals[id] ?? "auto")}
                  change={value => {
                    const next = { ...props.settings().intervals };
                    const period = intervals.find(t => String(t) === value);
                    if (period) next[id] = period;
                    else delete next[id];
                    props.onSettingsChange({ intervals: next });
                  }} />
              </View>
            ))}
          </View>
          <View style={between}>
            <Text style={caption()}>{t("settings.onDemand")}</Text>
            <Action title={t("settings.resetIntervals")} onPress={() => props.onSettingsChange({ interval: 1, intervals: {} })} />
          </View>
        </View>
      )}
    </Section>
  );
}

function ColorButton(props: DashboardProps & {
  target: TaskbarMetric | "background"; title: string;
  pick: (apply: (color: string) => void) => void;
}) {
  const target = props.target;
  const window = currentWindow();
  const size = () => window.state()?.contentBounds.size ?? settingsSize;
  const open = signal(false);
  const draft = signal<string | null>(null);
  const background = target === "background";
  const tint = () => {
    const light = lightTaskbar(props.reading());
    if (target === "background") return previewBackground(props.settings(), light);
    return taskbarTint(props.settings(), light, target);
  };
  function apply(color?: string) {
    draft.set(null);
    if (target === "background") {
      props.onSettingsChange({ taskbarPreviewBackground: color });
    } else {
      const next = { ...props.settings().taskbarColors };
      if (color) next[target] = color;
      else delete next[target];
      props.onSettingsChange({ taskbarColors: next });
    }
  }
  function close() {
    open.set(false);
    draft.set(null);
  }
  const title = () => background ? t("color.preview") : t("color.named", { name: props.title });
  const ink = () => previewInk(tint());
  return (
    <>
      {background ? (
        <Button testID="color-background" accessibilityLabel={title()} hasPopup onPress={() => open.set(true)}
          style={{ ...row, width: 74, height: 26, gap: 7, justifyContent: "center", borderRadius: 8,
            borderWidth: 1, borderColor: ink() + "35" }}
          hoverStyle={{ backgroundColor: ink() + "12" }} focusVisibleStyle={focusRing()}>
          <Text style={{ ...caption(), color: ink() }}>{props.title}</Text>
          <Glyph name="down" size={11} tint={ink()} />
        </Button>
      ) : (
        <Button testID={"color-" + target} accessibilityLabel={title()} hasPopup onPress={() => open.set(true)}
          style={{ ...row, gap: 8, height: 26, paddingHorizontal: 6, borderRadius: 7 }}
          hoverStyle={{ backgroundColor: colors().inset }} focusVisibleStyle={focusRing()}>
          <View testID={"swatch-" + target} style={{ width: props.settings().taskbarGpu ? 26 : 38, flexShrink: 1, height: 16, borderRadius: 4, backgroundColor: draft() ?? tint(),
            borderWidth: 1, borderColor: colors().text + "24" }} />
          <Text style={caption()}>{props.title}</Text>
        </Button>
      )}
      <Dialog open={open()} animation="fade" accessibilityLabel={title()} onOpenChange={close}
        backdropStyle={{ backgroundColor: "#14141355" }} backdropTestID="close-color"
        style={{ padding: 16, width: 312, borderWidth: 1, borderColor: colors().border, borderRadius: 18,
          backgroundColor: colors().panel, position: "absolute", left: (size().width - 312) / 2,
          top: (size().height - (background ? 320 : 308)) / 2 }}>
        <ColorPicker value={draft() ?? tint()} format="hex" style={{ gap: 12 }}
          onChange={({ formatted }) => draft.set(normalizeTaskbarColor(formatted) ?? null)}
          onChangeEnd={({ formatted }) => {
            const color = normalizeTaskbarColor(formatted);
            if (color) apply(color);
          }}>
          <View style={between}>
            <Text style={heading()}>{title()}</Text>
            <Action testID={"reset-" + target} title={background ? t("settings.system") : t("color.reset")}
              onPress={() => { apply(); close(); }} />
          </View>
          {background && (
            <View testID="background-sample" style={{ ...between, paddingHorizontal: 12, height: 40, borderRadius: 8,
              backgroundColor: draft() ?? tint() }}>
              <Text style={{ ...caption(), color: previewInk(draft() ?? tint()) }}>{t("color.sample")}</Text>
              <TaskbarReadings reading={props.reading} settings={props.settings} idPrefix="picker" />
            </View>
          )}
          <ColorArea testID={"area-" + target} accessibilityLabel={t("color.saturation", { name: title() })} style={{ height: background ? 84 : 124 }}
            panelStyle={{ borderRadius: 10 }} />
          <ColorSlider testID={"hue-" + target} channel="hue" colorSpace="hsb" accessibilityLabel={t("color.hue", { name: title() })} />
          <View style={between}>
            {(background ? previewPalette : taskbarPalette).map(({ label, color }) => (
              <ColorSwatch testID={"color-" + target + "-" + color.slice(1)} color={color} accessibilityLabel={t(label)}
                style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors().text + "33", cursor: "pointer" }}
                selectedStyle={focusRing()} hoverStyle={{ borderColor: colors().text }} focusVisibleStyle={focusRing()} />
            ))}
          </View>
          <View style={{ ...row, gap: 8 }}>
            <ColorSwatch style={{ width: 28, height: 28, borderColor: colors().text + "33", borderWidth: 1, borderRadius: 14 }} />
            <ColorField testID={"hex-" + target} accessibilityLabel={t("color.hex", { name: title() })} format="hex"
              class="text-[13px] text-foreground" focusVisibleStyle={focusRing()}
              style={{ ...appTypeface(), flex: 1, height: 32, paddingHorizontal: 10, borderWidth: 1, borderRadius: 9,
                backgroundColor: colors().panel, borderColor: colors().border }} />
            <Button testID={"dropper-" + target} accessibilityLabel={t("color.pick")}
              onPress={() => { close(); props.pick(apply); }}
              style={{ ...row, gap: 6, borderRadius: 16, paddingHorizontal: 10, height: 32, backgroundColor: colors().inset }}
              hoverStyle={{ backgroundColor: colors().border }} focusVisibleStyle={focusRing()}>
              <Icon icon={Pipette} size={15} tint={colors().text} />
              <Text style={{ fontSize: 13, color: colors().text }}>{t("color.dropper")}</Text>
            </Button>
          </View>
        </ColorPicker>
      </Dialog>
    </>
  );
}

function TaskbarOptions(props: DashboardProps) {
  const window = currentWindow();
  const compactPalette = () => props.settings().taskbarGpu && (window.state()?.contentBounds.size ?? settingsSize).width < 480;
  const background = () => previewBackground(props.settings(), lightTaskbar(props.reading()));
  const previewLabel = () => ({ ...caption(), color: previewInk(background()), width: 74, flexShrink: 1 });
  const picking = signal(false);
  const error = signal(false);
  async function pick(apply: (color: string) => void) {
    if (picking()) return;
    picking.set(true);
    error.set(false);
    try {
      const color = await pickScreenColor();
      if (color) apply(color);
    } catch {
      error.set(true);
    } finally {
      picking.set(false);
    }
  }
  return (
    <Section>
      <View style={{ ...between, height: 26 }}>
        <View style={{ ...row, gap: 12 }}>
          <SettingLabel title={t("settings.taskbar")} icon="taskbar" />
          <Switch testID="taskbar-enabled" accessibilityLabel={t("settings.taskbar")} checked={props.settings().taskbarWidget}
            trackStyle={{ backgroundColor: props.settings().taskbarWidget ? colors().text : colors().subtle }}
            thumbStyle={{ backgroundColor: colors().panel }}
            onCheckedChange={taskbarWidget => props.onSettingsChange({ taskbarWidget })} />
        </View>
        <View style={{ ...row, gap: 10 }}>
          <Text style={{ fontSize: 13, color: colors().secondary }}>{t("settings.gpu")}</Text>
          <Switch testID="taskbar-gpu-enabled" accessibilityLabel={t("settings.showUsage")} checked={props.settings().taskbarGpu}
            trackStyle={{ backgroundColor: props.settings().taskbarGpu ? colors().text : colors().subtle }}
            thumbStyle={{ backgroundColor: colors().panel }}
            onCheckedChange={taskbarGpu => props.onSettingsChange({ taskbarGpu })} />
        </View>
      </View>
      <View testID="taskbar-preview" style={{ ...between, paddingHorizontal: 12, height: 42, borderRadius: 10,
        backgroundColor: background() }}>
        <Text style={previewLabel()}>{t("settings.preview")}</Text>
        <TaskbarReadings reading={props.reading} settings={props.settings} idPrefix="preview" />
        <ColorButton {...props} target="background" title={t("settings.background")} pick={pick} />
      </View>
      <View style={{ ...row, paddingLeft: compactPalette() ? 0 : 12, gap: 12 }}>
        {!compactPalette() && <Text style={{ ...caption(), width: 74 }}>{t("settings.colors")}</Text>}
        <View style={{ flex: 1, flexDirection: "row", gap: 4 }}>
          <View style={{ flex: 1 }}>
            <ColorButton {...props} target="upload" title={t("network.upload")} pick={pick} />
            <ColorButton {...props} target="download" title={t("network.download")} pick={pick} />
          </View>
          <View style={{ flex: 1 }}>
            <ColorButton {...props} target="cpu" title="CPU" pick={pick} />
            <ColorButton {...props} target="memory" title={t("metric.memory")} pick={pick} />
          </View>
          {props.settings().taskbarGpu && (
            <View style={{ flex: 1 }}>
              <ColorButton {...props} target="gpu" title="GPU" pick={pick} />
            </View>
          )}
        </View>
      </View>
      {picking() && <Text style={caption()}>{t("settings.pick")}</Text>}
      {error() && <Text style={caption()}>{t("settings.failed")}</Text>}
    </Section>
  );
}

export function Preferences(props: DashboardProps & { updates: Updates; launchAtLogin: LaunchAtLogin }) {
  const login = props.launchAtLogin;
  void login.refresh();
  currentWindow().on("focusChange", ({ focused }) => {
    if (focused) void login.refresh();
  });
  return (
    <View style={{ flex: 1, backgroundColor: colors().page }}>
      <Scroll testID="settings-panel" style={{ flex: 1 }} contentStyle={{ paddingHorizontal: 20, paddingVertical: 12, gap: 12 }}>
        <View style={{ ...between, height: 44 }}>
          <View style={{ ...row, gap: 6, flex: 1, minWidth: 0 }}>
            <PageTitle title={t("app.settings")} />
            <View style={{ width: 7, height: 7, marginLeft: 6, borderRadius: 4, backgroundColor: props.status() === "live" ? colors().clay : colors().subtle }} />
            <Text style={{ ...caption(), flexShrink: 1, numberOfLines: 1 }}>{({ live: t("status.liveSampling"), loading: t("status.sampling"), paused: t("status.paused"), unavailable: t("status.unavailable") })[props.status()]}</Text>
          </View>
          <View style={{ ...row, gap: 12 }}>
            {props.updates.current && <Text style={{ ...caption(), maxWidth: 87, numberOfLines: 1 }}>v{props.updates.current}</Text>}
            <Action testID="check-updates" outline icon="refresh" title={props.updates.notice() ?? t("update.check")} onPress={props.updates.show} />
          </View>
        </View>
        <Section>
          <View style={between}>
            <SettingLabel title={t("settings.appearance")} icon="appearance" />
            <View style={{ ...row, gap: 4 }}>
              {(["system", "light", "dark"] as const).map((appearance) => (
                <Segment title={{ system: t("settings.system"), light: t("settings.light"), dark: t("settings.dark") }[appearance]}
                  selected={props.settings().appearance === appearance}
                  onPress={() => props.onSettingsChange({ appearance })} />
              ))}
            </View>
          </View>
          <View style={{ height: 1, marginLeft: 27, backgroundColor: colors().border }} />
          <View style={between}>
            <SettingLabel title={t("settings.language")} icon="language" />
            <View style={{ ...row, gap: 4 }}>
              {(["system", "zh", "en"] as const).map(language => (
                <Segment testID={"language-" + language}
                  title={language === "system" ? t("settings.system") : language === "zh" ? "简体中文" : "English"}
                  selected={props.settings().language === language}
                  onPress={() => props.onSettingsChange({ language })} />
              ))}
            </View>
          </View>
          <View style={{ height: 1, marginLeft: 27, backgroundColor: colors().border }} />
          <View style={between}>
            <SettingLabel title={t("settings.font")} icon="font" />
            <Choice id="app-font" name={t("settings.font")} width={192} items={fontChoices(props.platform)}
              value={props.settings().fontFamily} change={fontFamily => props.onSettingsChange({ fontFamily })} />
          </View>
          <View style={{ height: 1, marginLeft: 27, backgroundColor: colors().border }} />
          <View style={{ ...between, height: 26 }}>
            <SettingLabel title={t("settings.launchAtLogin")} icon="power" />
            <View style={{ ...row, gap: 10 }}>
              {!login.available() && <Text style={caption()}>{t("settings.releaseOnly")}</Text>}
              <Switch testID="launch-at-login" accessibilityLabel={t("settings.launchAtLogin")}
                disabled={!login.available() || login.busy()} checked={login.enabled()}
                trackStyle={{ backgroundColor: login.enabled() ? colors().text : colors().subtle }}
                thumbStyle={{ backgroundColor: colors().panel }} onCheckedChange={login.change} />
            </View>
          </View>
          {login.enabled() && (
            <View style={{ ...between, marginLeft: 27, height: 26 }}>
              <Text style={{ color: colors().secondary, fontSize: 14 }}>{t("settings.showMainAtLogin")}</Text>
              <Switch testID="show-main-at-login" accessibilityLabel={t("settings.showMainAtLogin")}
                disabled={login.busy()} checked={props.settings().showMainAtLogin}
                trackStyle={{ backgroundColor: props.settings().showMainAtLogin ? colors().text : colors().subtle }}
                thumbStyle={{ backgroundColor: colors().panel }}
                onCheckedChange={showMainAtLogin => props.onSettingsChange({ showMainAtLogin })} />
            </View>
          )}
          {login.issue() && (
            <Text style={{ ...caption(), marginLeft: 27 }}>
              {login.issue() === "approval" ? t("settings.loginApproval") : t("settings.loginFailed")}
            </Text>
          )}
        </Section>
        <SamplingPreferences {...props} />
        {props.platform === "macos" && (
          <Section>
            <SettingLabel title={t("settings.menuBar")} icon="taskbar" />
            {trayRows.map(choices => (
              <View style={between}>
                {choices.map(([trayMetric, title]) => (
                  <View style={{ flex: 1 }}>
                    <Segment compact title={t(title)} selected={props.settings().trayMetric === trayMetric}
                      onPress={() => props.onSettingsChange({ trayMetric })} />
                  </View>
                ))}
              </View>
            ))}
          </Section>
        )}
        {props.platform === "windows" && <TaskbarOptions {...props} />}
      </Scroll>
      <UpdateDialog updates={props.updates} />
    </View>
  );
}
