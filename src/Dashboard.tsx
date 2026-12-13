import { t } from "nsh/i18n";
import { Scroll, View, colorScheme, effect, signal, windowSize, type Signal, type Size } from "nsh";
import { Tooltip } from "nsh/base";
import { currentWindow } from "nsh/desktop";
import { Card } from "../components/ui/card";
import { Logo } from "./Logo";
import { Action } from "./PreferenceControls";
import { processDemand, secondsFor } from "./sampling";
import type { ProcessMetric } from "./readings";
import { Analytics, Overview } from "./Insights";
import { Processes } from "./Processes";
import { ModuleContent, metric, moduleKeys, modules, type Module } from "./Modules";
import {
  Button, DashboardLayout, Glyph, IconButton, PageTitle, Text, between, colors, dashboardFooterHeight, dashboardSize, expandedSidebarMinWidth,
  focusRing, gutter, heading, localTime, panel, row, sidebarWidth, tabular,
} from "./ui";
import { hardware, type DashboardProps } from "./model";

export type Page = "overview" | "processes" | Module;
const pages = {
  ...modules,
  overview: ["nav.overview", "combo"],
  processes: ["nav.processes", "pulse"],
} as const;

const extras = ["combined"] as const;
type Navigation = { current: () => Page; select: (id: Page) => void; onSettings: () => void };

function SidebarItem(props: Navigation & { id: Page | "settings"; value?: string }) {
  const [label, icon] = props.id === "settings" ? ["app.settings", "settings"] as const : pages[props.id];
  const selected = () => props.current() === props.id;
  const compact = () => sidebarWidth() < 100;
  const tint = () => selected() ? colors().text : colors().secondary;
  return (
    <View testID={"pick-" + props.id} role="button" accessibilityLabel={t(label)} accessibilityState={{ selected: selected() }}
      onPress={() => props.id === "settings" ? props.onSettings() : props.select(props.id)}
      tooltip={compact() ? <Tooltip style={{ backgroundColor: colors().text, padding: 6, borderRadius: 3 }}>
        <Text style={{ color: colors().panel, fontSize: 12 }}>{t(label)}{props.value ? "  " + props.value : ""}</Text>
      </Tooltip> : undefined}
      style={{ ...row, paddingHorizontal: compact() ? 0 : 9, height: props.id === "settings" ? 32 : compact() ? 36 : 40,
        gap: 9, borderRadius: 10,
        backgroundColor: selected() ? colors().inset : "transparent",
        justifyContent: compact() ? "center" : "flex-start", cursor: "pointer" }}
      hoverStyle={{ backgroundColor: colors().inset }}
      focusVisibleStyle={focusRing()}>
      <Glyph name={icon} tint={tint()} size={17} />
      {!compact() && <>
        <Text style={{ flex: 1, color: tint(), fontSize: 14,
          fontWeight: selected() ? "600" : "400", numberOfLines: 1 }}>{t(label)}</Text>
        {!!props.value && <Text style={{ ...tabular, color: tint(), fontSize: 12, numberOfLines: 1, maxWidth: sidebarWidth() < 180 ? 70 : 88 }}>{props.value}</Text>}
      </>}
    </View>
  );
}

function Sidebar(props: Navigation & Pick<DashboardProps, "reading" | "status">) {
  const compact = () => sidebarWidth() < 100;
  return (
    <View style={{ width: sidebarWidth(), flexShrink: 0, borderRightWidth: 1, borderRightColor: colors().border, backgroundColor: colors().page }}>
      <View style={{ ...row, height: 80, gap: 10, paddingHorizontal: compact() ? 13 : 20 }}>
        <Logo live={props.status() === "live"} />
        {!compact() && <Text face="title" style={{ color: colors().text, fontSize: 20, fontWeight: "600",
          letterSpacing: -0.4, numberOfLines: 1 }}>NStats</Text>}
      </View>
      <View style={{ gap: 2, paddingHorizontal: compact() ? 8 : 12, paddingTop: 4 }}>
        <SidebarItem {...props} id="overview" />
        <SidebarItem {...props} id="processes" />
      </View>
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 2, paddingHorizontal: compact() ? 8 : 12, paddingTop: 2, paddingBottom: 4 }}>
        {([hardware, extras] as const).map((ids, index) => (
          <>
            {!compact()
              ? <Text style={{ color: colors().subtle, fontSize: 12, paddingLeft: 9, marginTop: 24, marginBottom: 6 }}>
                  {index === 0 ? t("nav.hardware") : t("nav.other")}
                </Text>
              : <View style={{ height: 1, marginVertical: 5, backgroundColor: colors().border }} />}
            {ids.map(id => <SidebarItem {...props} id={id} value={metric(id, props.reading())} />)}
          </>
        ))}
      </Scroll>
    </View>
  );
}

function SidebarFooter(props: Navigation & { onToggle: () => void }) {
  const compact = () => sidebarWidth() < 100;
  const canToggle = () => dashboardSize().width >= expandedSidebarMinWidth;
  return (
    <View style={{ ...row, width: sidebarWidth(), flexShrink: 0, alignSelf: "stretch", gap: 2,
      paddingHorizontal: !compact() ? 12 : canToggle() ? 2 : 8, borderRightWidth: 1, borderRightColor: colors().border }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <SidebarItem {...props} id="settings" />
      </View>
      {canToggle() && <IconButton id="toggle-sidebar" icon={compact() ? "expand-sidebar" : "collapse-sidebar"}
        width={compact() ? 24 : 32} label={t(compact() ? "nav.expandSidebar" : "nav.collapseSidebar")}
        expanded={!compact()} onPress={props.onToggle} />}
    </View>
  );
}

const statusLook = {
  loading: { label: "status.sampling", get tint() { return colors().subtle; } },
  live: { label: "status.live", get tint() { return colors().clay; } },
  unavailable: { label: "status.unavailable", get tint() { return colors().subtle; } },
  paused: { label: "status.paused", get tint() { return colors().subtle; } },
} as const;

export function QuickView(props: DashboardProps & { onOpenDashboard: (id: Module) => void }) {
  const preferred = props.settings().trayMetric;
  const current = signal<Module>(preferred === "icon" ? "cpu" : preferred);
  effect(() => props.onProcessDemand?.(processDemand(current())));
  return (
    <View style={{ flex: 1, backgroundColor: colorScheme() === "light" ? colors().page : colors().panel }}>
      {moduleKeys.map((id) => current() === id && (
        <View style={{ flex: 1, minHeight: 0 }}>
          <View style={{ ...between, paddingLeft: 16, paddingRight: 9, paddingVertical: 8 }}>
            <Text style={heading()}>{t(modules[id][0])}</Text>
            <Button testID={"open-main-" + id} icon="expand" title={t("app.open")} onPress={() => props.onOpenDashboard(id)} />
          </View>
          {props.status() !== "live" && <Text style={{ color: colors().muted, fontSize: 12, textAlign: "center" }}>{t(statusLook[props.status()].label)}</Text>}
          <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 5, paddingBottom: 14, gap: 8 }}>
            <ModuleContent {...props} module={id} />
          </Scroll>
        </View>
      ))}
      <View style={{ ...between, paddingVertical: 6, paddingHorizontal: 11, borderTopWidth: 1, borderTopColor: colors().border }}>
        {moduleKeys.map((id) => (
          <IconButton id={"quick-" + id} label={t(modules[id][0])} icon={modules[id][1]} selected={current() === id} onPress={() => current.set(id)} />
        ))}
      </View>
    </View>
  );
}

type UpdateNotice = { updateNotice?: string; onUpdate?: () => void };

function PageHeader(props: DashboardProps & Pick<Navigation, "current"> & UpdateNotice) {
  const title = () => {
    const id = props.current();
    if (id === "overview") return t("nav.summary");
    if (id === "processes") return t("nav.ranking");
    return t(pages[id][0]);
  };
  const subtitle = () => {
    const reading = props.reading();
    switch (props.current()) {
      case "cpu": return reading?.cpuDetail?.model;
      case "memory": return t("memory.physical");
      case "gpu": return reading?.gpu?.name;
      case "network": return reading?.network?.name;
      case "disk": return reading?.disks?.[0]?.name;
    }
  };
  return (
    <View style={{ ...between, height: 80, paddingHorizontal: gutter(), gap: 16 }}>
      <View style={{ ...row, gap: 16, flex: 1, minWidth: 0 }}>
        <PageTitle id={"heading-" + props.current()} title={title()} />
        {subtitle() && <Text style={{ flex: 1, color: colors().secondary, numberOfLines: 1, fontSize: 13 }}>{subtitle()}</Text>}
      </View>
      {props.updateNotice && props.onUpdate && <Action testID="update-notice" outline icon="refresh"
        title={props.updateNotice} onPress={props.onUpdate} />}
      <Action testID="toggle-pause" primary title={props.settings().paused ? t("status.resume") : t("status.pause")}
        icon={props.settings().paused ? "play" : "pause"}
        onPress={() => props.onSettingsChange({ paused: !props.settings().paused })} />
    </View>
  );
}

export function Dashboard(props: DashboardProps & UpdateNotice & { page: Signal<Page>; onSettings: () => void }) {
  const main = currentWindow();
  const measuredSize = signal<Size>();
  // After reopening, NSH can report the taskbar overlay's size through windowSize().
  const viewport = () => measuredSize() ?? main.state()?.contentBounds.size ?? windowSize();
  const page = props.page;
  const processSort = signal<ProcessMetric>("cpu");
  function openProcesses(by: ProcessMetric = "cpu") {
    processSort.set(by);
    page.set("processes");
  }
  const navigation: Navigation = {
    current: page,
    select: id => id === "processes" ? openProcesses() : page.set(id),
    onSettings: props.onSettings,
  };
  effect(() => props.onProcessDemand?.(processDemand(page())));
  const period = () => {
    const id = page();
    const settings = props.settings();
    if (id === "disk") return t("status.diskInterval", { io: secondsFor(settings, "diskIO"), capacity: secondsFor(settings, "disks") });
    if (id === "overview" || id === "combined") {
      return Object.keys(settings.intervals).length ? t("status.custom") : t("status.defaultInterval", { count: settings.interval });
    }
    return t("status.interval", { count: secondsFor(settings, id) });
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors().page }}
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0 && bounds.size.height > 0) measuredSize.set(bounds.size);
      }}>
      <DashboardLayout.Provider value={{ viewport, sidebarCollapsed: () => props.settings().sidebarCollapsed }}>
        <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
          <Sidebar {...navigation} reading={props.reading} status={props.status} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <PageHeader {...props} current={page} />
            {page() === "processes" && (
              <View style={{ flex: 1, minHeight: 0, paddingHorizontal: gutter(), paddingBottom: 16 }}>
                <Processes reading={props.reading} paused={props.settings().paused} initialSort={processSort()} />
              </View>
            )}
            {(["overview", ...moduleKeys] as const).map(id => page() === id && (
              <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: gutter(), paddingBottom: 16 }}>
                {id === "overview" ? <Overview {...props} select={page.set} processes={openProcesses} />
                  : id === "combined" ? <Card style={panel()}><ModuleContent {...props} module={id} /></Card>
                  : <Analytics {...props} id={id} onProcesses={openProcesses} />}
              </Scroll>
            ))}
          </View>
        </View>
        <View testID="dashboard-footer" style={{ ...row, height: dashboardFooterHeight, flexShrink: 0,
          borderTopWidth: 1, borderTopColor: colors().border }}>
          <SidebarFooter {...navigation} onToggle={() => props.onSettingsChange({ sidebarCollapsed: !props.settings().sidebarCollapsed })} />
          <View style={{ ...between, flex: 1, minWidth: 0, paddingHorizontal: gutter() }}>
            <View style={{ ...row, gap: 7 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: statusLook[props.status()].tint }} />
              <Text style={{ color: colors().secondary, fontSize: 12 }}>{t(statusLook[props.status()].label)}</Text>
              <Text style={{ color: colors().muted, fontSize: 12 }}>{period()}</Text>
            </View>
            <Text style={{ ...tabular, color: colors().muted, fontSize: 12 }}>
              {props.updatedAt() === null ? t("status.waiting") : t("status.updated", { time: localTime(new Date(props.updatedAt()!)) })}
            </Text>
          </View>
        </View>
      </DashboardLayout.Provider>
    </View>
  );
}
