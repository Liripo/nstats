import { t } from "nsh/i18n";
import { View, computed, signal } from "nsh";
import { Card } from "../components/ui/card";
import { coreCount, CoreBars, HistoryChart, Ring } from "./Charts";
import { hardware, type DashboardProps, type Hardware } from "./model";
import { freeBytes, historyStats, topProcesses, usagePercent, type ProcessMetric } from "./readings";
import { CpuBreakdown, Legend, Rate, Volumes, frequency, modules, pressureLabel, uptime, type Module } from "./Modules";
import { Button, Field, Glyph, IconButton, Text, UsageBar, between, bytes, colors, contentWidth, dashboardFooterHeight, dashboardSize, empty, focusRing, heading, panel, percent, row, tabular } from "./ui";

const tiles = [...hardware, "processes"] as const;

function availableRowHeight(rows: number) {
  // Reserve the header, footer, bottom padding, row gaps and two points for pixel rounding.
  return Math.floor(dashboardSize().height) - 80 - dashboardFooterHeight - 16 - (rows - 1) * 16 - 2;
}

function summaryColor(id: Hardware) {
  const c = colors();
  return { cpu: c.cpu, memory: c.green, gpu: c.violet, disk: c.warning, network: c.cpu }[id];
}

function Snapshot(props: DashboardProps & { id: Hardware; height?: number }) {
  const height = () => props.height ?? 100;
  const cpu = () => props.reading()?.cpuDetail;
  const capacity = () => props.id === "memory" ? props.reading()?.memory : props.reading()?.disks?.[0];
  const gpu = () => props.reading()?.gpu;
  const net = () => props.reading()?.network;
  const load = computed(() => historyStats(props.history(), "gpu"));
  if (props.id === "network") return (
    <View style={{ height: height(), gap: 9, justifyContent: "center" }}>
      <View style={{ ...row, gap: 5 }}>
        <Rate value={net()?.upload} upload />
        <Rate value={net()?.download} />
      </View>
      <Field name={t("network.interface")} value={net()?.name ?? empty} />
    </View>
  );
  const value = () => props.id === "cpu" ? props.reading()?.cpu
    : props.id === "gpu" ? gpu()?.usage : usagePercent(capacity());
  return (
    <View style={{ ...row, gap: 17, height: height() }}>
      <Ring value={value()} size={height() - 6} system={props.id === "cpu" ? cpu()?.system : undefined} tint={summaryColor(props.id)} />
      <View style={{ flex: 1, minWidth: 0, gap: 9 }}>
        {props.id === "cpu" && <CpuBreakdown detail={cpu()} />}
        {(props.id === "memory" || props.id === "disk") && <>
          <Field name={t("capacity.used")} value={bytes(capacity()?.used)} />
          <Field name={t("capacity.free")} value={bytes(freeBytes(capacity()))} />
          <Field name={t("capacity.total")} value={bytes(capacity()?.total)} />
        </>}
        {props.id === "gpu" && <>
          <Field name={t("chart.current")} value={percent(gpu()?.usage)} />
          <Field name={t("chart.average")} value={percent(load().average)} />
          <Field name={t("chart.peak")} value={percent(load().peak)} />
        </>}
      </View>
    </View>
  );
}

function Footnote(props: DashboardProps & { id: Hardware }) {
  const reading = props.reading;
  const cpu = () => reading()?.cpuDetail;
  const ram = () => reading()?.memory;
  const net = () => reading()?.network;
  const io = () => reading()?.diskIO;
  switch (props.id) {
    case "cpu": return <Field name={coreCount(cpu()?.logicalCores ?? empty)}
      value={frequency(cpu()?.frequencyMHz, uptime(cpu()?.uptimeSeconds))} />;
    case "gpu": return <Text style={{ color: colors().secondary, fontSize: 12, numberOfLines: 1 }}>
      {reading()?.gpu?.name ?? t("gpu.noInfo")}
    </Text>;
    case "memory": return <UsageBar used={ram()?.used ?? 0} total={ram()?.total ?? 0} tint={colors().green} />;
    case "network": return <View style={between}>
      <Legend label={t("network.sent")} tint={colors().red} value={bytes(net()?.sent)} />
      <Legend label={t("network.received")} tint={colors().blue} value={bytes(net()?.received)} />
    </View>;
    case "disk": return <View style={between}>
      <Legend label={t("disk.read")} tint={colors().blue} value={bytes(io()?.read, true)} />
      <Legend label={t("disk.write")} tint={colors().red} value={bytes(io()?.write, true)} />
    </View>;
  }
}

function Rankings(props: DashboardProps & { by?: ProcessMetric; limit: number }) {
  const sort = signal<ProcessMetric>("cpu");
  const processes = computed(() => props.reading()?.processes);
  const rows = computed(() => topProcesses(processes(), props.by ?? sort(), props.limit));
  return (
    <View style={{ gap: 5, flex: 1 }}>
      {!props.by && <View style={{ ...row, gap: 5 }}>
        <Button title="CPU" selected={sort() === "cpu"} onPress={() => sort.set("cpu")} />
        <Button title={t("metric.memory")} selected={sort() === "memory"} onPress={() => sort.set("memory")} />
      </View>}
      <View style={{ ...row, gap: 6, marginVertical: 3 }}>
        <Text style={{ color: colors().muted, flex: 1, fontSize: 12 }}>{t("process.name")}</Text>
        <Text style={{ color: colors().muted, width: 51, textAlign: "right", fontSize: 12 }}>CPU</Text>
        <Text style={{ color: colors().muted, width: 73, textAlign: "right", fontSize: 12 }}>{t("metric.memory")}</Text>
      </View>
      <Each of={rows()} key="index">{item => (
        <View style={{ ...row, gap: 6, flex: 1, minHeight: 19, borderTopWidth: 1, borderTopColor: colors().border }}>
          <Text style={{ color: colors().text, flex: 1, numberOfLines: 1, fontSize: 13 }}>{item().name}</Text>
          <Text style={{ ...tabular, fontSize: 12, textAlign: "right", width: 51, color: colors().text, fontWeight: "500" }}>{percent(item().cpu)}</Text>
          <Text style={{ ...tabular, fontSize: 12, textAlign: "right", width: 73, color: colors().secondary }}>{bytes(item().memory)}</Text>
        </View>
      )}</Each>
      {!rows().length && <Text style={{ color: colors().muted, fontSize: 13 }}>
        {props.settings().paused ? t("status.pausedSampling") : props.status() === "unavailable" ? t("process.unavailable") : t("process.fetching")}
      </Text>}
    </View>
  );
}

function overviewLayout(columns: number) {
  const rows = tiles.length / columns;
  const minimum = 223; // Two rows fit in a 600-point viewport with a readable chart.
  const normal = 298;
  const height = columns === 1 ? normal : Math.max(minimum, Math.floor(availableRowHeight(rows) / rows));
  const scale = Math.min(1, (height - minimum) / (normal - minimum));
  const paddingVertical = 8 + Math.floor(7 * scale);
  const gap = 3 + Math.floor(5 * scale);
  const snapshot = 78 + Math.floor(22 * scale);
  const body = height - 2 * (paddingVertical + 1) - 28 - gap;
  const chart = body - snapshot - 26 - 21 - 2 * gap; // Chart caption and footnote.
  const limit = Math.min(8, Math.floor((body - 61) / 24)); // Sort controls, header, then 19 + 5 per row.
  return { height, paddingVertical, gap, snapshot, chart, limit };
}

export function Overview(props: DashboardProps & { select: (id: Module) => void; processes: () => void }) {
  const columns = computed(() => contentWidth() >= 810 ? 3 : contentWidth() >= 544 ? 2 : 1);
  const layout = computed(() => overviewLayout(columns()));
  const groups = computed(() => {
    const count = columns();
    return Array.from({ length: tiles.length / count }, (_, i) => tiles.slice(i * count, (i + 1) * count));
  });
  return (
    <View style={{ gap: 16 }}>
      {groups().map(group => (
        <View style={{ flexDirection: "row", gap: 16 }}>
          {group.map(id => (
            <Card testID={"card-" + id} style={{ ...panel(), flex: 1, height: layout().height, minWidth: 0,
              paddingVertical: layout().paddingVertical, paddingHorizontal: contentWidth() / columns() < 292 ? 11 : 15,
              gap: layout().gap }}>
              <View testID={"heading-" + id} role="button" accessibilityLabel={id === "processes" ? t("nav.ranking") : t("app.details", { name: t(modules[id][0]) })}
                style={{ ...row, height: 28, gap: 9, borderRadius: 8, cursor: "pointer" }}
                hoverStyle={{ backgroundColor: colors().inset }} focusVisibleStyle={focusRing()}
                onPress={() => id === "processes" ? props.processes() : props.select(id)}>
                <Glyph name={id === "processes" ? "pulse" : modules[id][1]} size={18} tint={colors().secondary} />
                <Text style={{ ...heading(), flex: 1 }}>{id === "processes" ? t("nav.ranking") : t(modules[id][0])}</Text>
                <Glyph name="right" size={16} tint={colors().subtle} />
              </View>
              {id === "processes" ? (
                <Rankings {...props} limit={layout().limit} />
              ) : (
                <>
                  <Snapshot {...props} id={id} height={layout().snapshot} />
                  <HistoryChart kind={id} history={props.history} height={layout().chart}
                    title={id === "network" ? t("network.activity") : id === "disk" ? t("disk.activity") : t("chart.history")} />
                  <View style={{ justifyContent: "center", height: 21 }}><Footnote {...props} id={id} /></View>
                </>
              )}
            </Card>
          ))}
        </View>
      ))}
    </View>
  );
}

function GpuEngines(props: Pick<DashboardProps, "reading">) {
  const engines = computed(() => Object.entries(props.reading()?.gpu?.engines ?? {}).sort(([a], [b]) => a.localeCompare(b)));
  const labels: Record<string, () => string> = {
    VideoDecode: () => t("gpu.decode"), VideoEncode: () => t("gpu.encode"), Copy: () => t("gpu.copy"), Compute: () => t("gpu.compute"),
    VideoProcessing: () => t("gpu.processing"), "High Priority Compute": () => t("gpu.priorityCompute"), "High Priority 3D": () => t("gpu.priority3d"),
  };
  return (
    <Card style={{ ...panel(), gap: 15 }}>
      <Text style={heading()}>{t("gpu.engines")}</Text>
      {engines().length > 0
        ? <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 15, justifyContent: "space-between" }}>
            {engines().map(([engine, value]) => (
              <View style={{ width: contentWidth() >= 590 ? "48%" : "100%", gap: 7 }}>
                <Field name={labels[engine]?.() ?? engine} value={percent(value)} />
                <UsageBar used={value} total={100} tint={colors().violet} />
              </View>
            ))}
          </View>
        : <Text style={{ fontSize: 13, color: colors().muted }}>{t("gpu.noEngines")}</Text>}
    </Card>
  );
}

function TransferStats(props: Pick<DashboardProps, "history"> & { disk: boolean }) {
  const directions = props.disk ? ["diskRead", "diskWrite"] as const : ["download", "upload"] as const;
  const labels = { diskRead: "disk.read", diskWrite: "disk.write", download: "network.download", upload: "network.upload" } as const;
  return (
    <Card style={{ ...panel(), flex: contentWidth() >= 640 ? 1 : undefined, gap: 14 }}>
      <Text style={heading()}>{t("chart.stats")}</Text>
      {directions.map((key, i) => {
        const data = computed(() => historyStats(props.history(), key));
        const tint = () => i === 0 ? colors().blue : colors().red;
        return (
          <View style={{ gap: 10 }}>
            <Legend label={t("chart.avgRate", { metric: t(labels[key]) })} value={bytes(data().average, true)} tint={tint()} />
            <Field name={t("chart.peakRate", { metric: t(labels[key]) })} value={bytes(data().peak, true)} />
            <UsageBar used={data().average ?? 0} total={data().peak ?? 0} tint={tint()} />
          </View>
        );
      })}
    </Card>
  );
}

export function Analytics(props: DashboardProps & { id: Hardware; onProcesses: (by: ProcessMetric) => void }) {
  const id = props.id;
  const read = props.reading;
  const cpu = () => read()?.cpuDetail;
  const gpu = () => read()?.gpu;
  const tall = () => Math.max(0, dashboardSize().height - 748);
  const split = () => contentWidth() >= 640;
  const ranks = id === "cpu" || id === "memory";
  const data = computed(() => historyStats(props.history(), id === "gpu" || id === "memory" ? id : "cpu"));
  const transfer = id === "network" || id === "disk";
  const rankedRows = computed(() => {
    if (!ranks || !split()) return;
    const available = availableRowHeight(2);
    const details = Math.max(286, Math.ceil(available / 2) + 30); // Room for all eight processes.
    const history = Math.max(120, available - details - 34 - 26); // Card insets and chart caption.
    return { details, history, gap: Math.min(15, 9 + Math.floor((details - 286) / 10)) };
  });
  const coreHeight = signal(48);
  const chartHeight = () => rankedRows()?.history ?? (split() ? (transfer ? 315 : 218) + Math.floor(tall() * 0.5) : 150);
  return (
    <View testID={"analytics-" + id} style={{ gap: 16 }}>
      <Card style={{ ...panel(), paddingVertical: 16, gap: 14 }}>
        <View style={{ flexDirection: split() ? "row" : "column", gap: 32, alignItems: "stretch" }}>
          <View style={{ width: split() ? 280 : undefined, justifyContent: "center", gap: 14 }}>
            <Snapshot {...props} id={id} />
            {id === "gpu" ? <>
              {gpu()?.usage === undefined && <Field name={t("chart.usage")} value={t("chart.unavailable")} />}
              {gpu()?.dedicatedUsed !== undefined && <Field name={t("gpu.dedicated")} value={bytes(gpu()?.dedicatedUsed)} />}
              {gpu()?.sharedUsed !== undefined && <Field name={t("gpu.shared")} value={bytes(gpu()?.sharedUsed)} />}
              {gpu()?.memoryUsed !== undefined && <Field name={t("gpu.used")} value={bytes(gpu()?.memoryUsed)} />}
              {gpu()?.memoryTotal !== undefined && <Field name={t("gpu.total")} value={bytes(gpu()?.memoryTotal)} />}
            </> : <Footnote {...props} id={id} />}
          </View>
          <View style={{ flex: split() ? 1 : undefined, minWidth: 0 }}>
            <HistoryChart kind={id} history={props.history} height={chartHeight()}
              title={id === "network" ? t("network.activity") : id === "disk" ? t("disk.activity") : t("chart.history")} />
          </View>
        </View>
      </Card>
      {id === "gpu" ? <GpuEngines reading={read} /> : (
        <View style={{ flexDirection: split() ? "row" : "column", gap: 16, height: rankedRows()?.details }}>
          <Card style={{ ...panel(), flex: split() ? 1 : undefined, minWidth: 0, gap: rankedRows()?.gap ?? 15 }}>
            <Text style={heading()}>
              {{cpu:t("cpu.load"),memory:t("memory.allocation"),network:t("network.interface"),disk:t("disk.volumes")}[id]}
            </Text>
            {id === "cpu" && <>
              {!!cpu()?.cores?.length && (
                <View style={rankedRows() ? { flex: 1, minHeight: 74 } : {}}
                  onLayout={({ bounds }) => coreHeight.set(Math.max(48, Math.floor(bounds.size.height) - 26))}>
                  <CoreBars cores={cpu()?.cores ?? []} classes={cpu()?.coreClasses}
                    height={rankedRows() ? coreHeight() : 111 + Math.floor(tall() * 0.5)} />
                </View>
              )}
              <Field name={t("cpu.uptime")} value={uptime(cpu()?.uptimeSeconds)} />
              {cpu()?.frequencyMHz && <Field name={t("cpu.frequency")} value={frequency(cpu()?.frequencyMHz)} />}
            </>}
            {id === "memory" && <>
              <Field name={t("memory.physical")} value={bytes(read()?.memory?.total)} />
              <Legend tint={colors().green} label={t("capacity.used")} value={bytes(read()?.memory?.used)} />
              <Legend tint={colors().track} label={t("capacity.free")} value={bytes(freeBytes(read()?.memory))} />
              {read()?.memory?.swapUsed !== undefined && <Field name={t("memory.swap")} value={bytes(read()?.memory?.swapUsed)} />}
              {read()?.memory?.pressure && <Field name={t("memory.pressure")} value={pressureLabel(read()!.memory!.pressure!)} />}
            </>}
            {ranks && <>
              <Field name={t("chart.averageUsage")} value={percent(data().average)} />
              <Field name={t("chart.peakUsage")} value={percent(data().peak)} />
            </>}
            {id === "network" && <>
              <Field name={t("network.adapter")} value={read()?.network?.name ?? empty} />
              <Field name={t("network.address")} value={read()?.network?.address ?? empty} />
              <Legend tint={colors().red} label={t("network.totalSent")} value={bytes(read()?.network?.sent)} />
              <Legend tint={colors().blue} label={t("network.totalReceived")} value={bytes(read()?.network?.received)} />
            </>}
            {id === "disk" && <Volumes disks={read()?.disks} />}
          </Card>
          {transfer && <TransferStats history={props.history} disk={id === "disk"} />}
          {ranks && <Card style={{ ...panel(), flex: split() ? 1 : undefined, minWidth: 0,
            minHeight: rankedRows() ? undefined : 324 + Math.floor(tall() * 0.5), gap: 11 }}>
            <View style={{ ...between, height: 22 }}>
              <Text style={heading()}>{t("process.top")}</Text>
              <IconButton id={"open-processes-" + id} icon="expand" tooltipAlign="end" label={t("process.open", { metric: t(modules[id][0]) })}
                onPress={() => props.onProcesses(id)} />
            </View>
            <Rankings {...props} by={id} limit={8} />
          </Card>}
        </View>
      )}
    </View>
  );
}
