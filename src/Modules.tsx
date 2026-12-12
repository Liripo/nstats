import { t } from "nsh/i18n";
import { View, computed, signal, type JSX } from "nsh";
import type { DashboardProps, Reading } from "./model";
import { freeBytes, historyStats, topProcesses, usagePercent, type ProcessMetric } from "./readings";
import { Ring, Divider, HistoryChart, CoreBars } from "./Charts";
import {
  ColorSwatch, Empty, Fact, Field, Glyph, Text, UsageBar, between, bytes, colors,
  empty, heading, percent, row, tabular,
} from "./ui";

export const modules = {
  cpu: ["metric.cpu", "cpu"], memory: ["metric.memory", "ram"], network: ["metric.network", "net"],
  disk: ["metric.disk", "disk"], gpu: ["metric.gpu", "gpu"],
  combined: ["nav.combined", "combo"],
} as const;

export type Module = keyof typeof modules;
export const moduleKeys = Object.keys(modules) as Module[];
type Source = Pick<DashboardProps, "reading" | "history">;
type ContentProps = Source & { module: Module };

export function uptime(seconds?: number) {
  if (seconds === undefined) return empty;
  const hours = Math.floor(seconds / 3600);
  return hours >= 24
    ? t("time.days", { days: Math.floor(hours / 24), hours: hours % 24 })
    : t("time.hours", { hours, minutes: Math.floor(seconds / 60) % 60 });
}

export function frequency(mhz?: number, fallback = empty) {
  return mhz ? (mhz / 1000).toFixed(2) + " GHz" : fallback;
}

export function metric(id: Module, reading: Reading | null) {
  switch (id) {
    case "cpu": return percent(reading?.cpu, 0);
    case "memory": return percent(usagePercent(reading?.memory), 0);
    case "disk": return percent(usagePercent(reading?.disks?.[0]), 0);
    case "gpu": return percent(reading?.gpu?.usage);
    case "network": return bytes(reading?.network?.download, true);
    default: return "";
  }
}

export function Legend(props: { tint: string; label: string; value: string }) {
  return (
    <View style={{ ...row, gap: 8 }}>
      <ColorSwatch tint={props.tint} />
      <Text style={{ color: colors().secondary, fontSize: 13, flex: 1 }}>{props.label}</Text>
      <Text style={{ ...tabular, color: colors().text, fontWeight: "500", fontSize: 13 }}>{props.value}</Text>
    </View>
  );
}

export function CpuBreakdown(props: { detail: Reading["cpuDetail"] }) {
  return (
    <>
      <Legend tint={colors().red} label={t("cpu.system")} value={percent(props.detail?.system)} />
      <Legend tint={colors().blue} label={t("cpu.user")} value={percent(props.detail?.user)} />
      <Legend tint={colors().track} label={t("cpu.idle")} value={percent(props.detail?.idle)} />
    </>
  );
}

function Summary(props: { value?: number; system?: number; children: JSX.Element }) {
  return (
    <View style={{ ...row, gap: 20, paddingVertical: 4 }}>
      <Ring value={props.value} system={props.system} size={114} />
      <View style={{ gap: 8, minWidth: 0, flex: 1 }}>{props.children}</View>
    </View>
  );
}

function TopProcesses(props: { by: ProcessMetric; reading: Source["reading"]; limit: number }) {
  const processes = computed(() => props.reading()?.processes);
  const list = computed(() => topProcesses(processes(), props.by, props.limit));
  return (
    <View style={{ gap: 4 }}>
      <Divider title={t("process.top")} />
      {list().length === 0 && <Empty>{t("process.waiting")}</Empty>}
      <Each of={list()} key="index">{(item, index) => (
        <View style={{ ...row, gap: 8, minHeight: 25 }}>
          <Text style={{ ...tabular, width: 17, color: colors().muted, fontSize: 11 }}>{String(index() + 1).padStart(2, "0")}</Text>
          <Text style={{ flex: 1, minWidth: 0, color: colors().text, fontSize: 13, numberOfLines: 1 }}>{item().name}</Text>
          <View style={{ width: 44 }}>
            <UsageBar used={item()[props.by]!} total={list()[0]?.[props.by] ?? 0} tint={colors().blue} />
          </View>
          <Text style={{ ...tabular, width: props.by === "cpu" ? 54 : 75, fontSize: 12, color: colors().text, fontWeight: "500", textAlign: "right" }}>
            {props.by === "cpu" ? percent(item().cpu) : bytes(item().memory)}
          </Text>
        </View>
      )}</Each>
    </View>
  );
}

function Cpu(props: ContentProps) {
  const detail = () => props.reading()?.cpuDetail;
  const groups = computed(() => {
    const cores = detail()?.cores;
    const classes = detail()?.coreClasses;
    if (!classes || !cores || classes.length !== cores.length) return [];
    return [...new Set(classes)].sort((a, b) => a - b).map((level) => {
      const members = cores.filter((_, index) => classes[index] === level);
      return members.reduce((sum, member) => sum + member, 0) / members.length;
    });
  });
  return (
    <>
      <Summary value={props.reading()?.cpu} system={detail()?.system}>
        <Fact value={String(detail()?.logicalCores ?? empty)} label={t("cpu.logical")} />
        {detail()?.frequencyMHz
          ? <Fact value={frequency(detail()?.frequencyMHz)} label={t("cpu.frequency")} />
          : <Fact value={percent(historyStats(props.history(), "cpu").peak)} label={t("cpu.peak")} />}
        <Fact value={uptime(detail()?.uptimeSeconds)} label={t("cpu.uptime")} />
      </Summary>
      <HistoryChart kind="cpu" history={props.history} height={92} />
      {!!detail()?.cores?.length && <CoreBars cores={detail()?.cores ?? []} classes={detail()?.coreClasses} />}
      <Divider title={t("cpu.breakdown")} />
      <CpuBreakdown detail={detail()} />
      {groups().length === 2 && (
        <>
          <Legend tint={colors().aqua} label={t("cpu.efficiency")} value={percent(groups()[0])} />
          <Legend tint={colors().violet} label={t("cpu.performance")} value={percent(groups()[1])} />
        </>
      )}
      <TopProcesses by="cpu" reading={props.reading} limit={8} />
      {detail()?.model && <Field name={t("cpu.model")} value={detail()!.model!} />}
    </>
  );
}

export function pressureLabel(value: string) {
  switch (value) {
    case "Normal": return t("memory.normal");
    case "Elevated": return t("memory.elevated");
    case "Critical": return t("memory.critical");
    default: return value;
  }
}

function Memory(props: ContentProps) {
  const memory = () => props.reading()?.memory;
  const available = () => freeBytes(memory());
  return (
    <>
      <Summary value={usagePercent(memory())}>
        <Fact value={bytes(memory()?.used)} label={t("memory.used")} />
        <Fact value={bytes(available())} label={t("memory.free")} />
        <Fact value={bytes(memory()?.total)} label={t("memory.physical")} />
      </Summary>
      <HistoryChart kind="memory" history={props.history} height={92} />
      <View style={{ gap: 11 }}>
        <Divider title={t("memory.allocation")} />
        <View style={{ height: 11, backgroundColor: colors().track, borderRadius: 4, overflow: "hidden" }}>
          <View style={{ height: 11, width: (usagePercent(memory()) ?? 0) + "%" as `${number}%`, backgroundColor: colors().blue }} />
        </View>
        <Legend tint={colors().blue} label={t("capacity.used")} value={bytes(memory()?.used)} />
        <Legend tint={colors().track} label={t("capacity.free")} value={bytes(available())} />
        {memory()?.pressure && <Field name={t("memory.pressure")} value={pressureLabel(memory()!.pressure!)} />}
        {memory()?.swapUsed !== undefined && <Field name={t("memory.swapUsed")} value={bytes(memory()?.swapUsed)} />}
      </View>
      <TopProcesses by="memory" reading={props.reading} limit={8} />
    </>
  );
}

export function Rate(props: { upload?: boolean; value?: number }) {
  const tint = () => props.upload ? colors().red : colors().blue;
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
      <View style={{ ...row, gap: 6 }}>
        <ColorSwatch tint={tint()} />
        <Text style={{ fontSize: 12, color: colors().secondary }}>{props.upload ? t("network.upload") : t("network.download")}</Text>
      </View>
      <Text face="figure" style={{ ...tabular, fontSize: 17, letterSpacing: -0.25, fontWeight: "400", color: colors().text, numberOfLines: 1 }}>{bytes(props.value, true)}</Text>
    </View>
  );
}

function Network(props: ContentProps) {
  const net = () => props.reading()?.network;
  return (
    <>
      <View style={{ ...row, gap: 10, paddingVertical: 6 }}>
        <Rate value={net()?.upload} upload />
        <Rate value={net()?.download} />
      </View>
      <HistoryChart kind="network" history={props.history} title={t("network.activity")} height={126} />
      <Legend tint={colors().red} label={t("network.totalSent")} value={bytes(net()?.sent)} />
      <Legend tint={colors().blue} label={t("network.totalReceived")} value={bytes(net()?.received)} />
      <Divider title={t("network.interface")} />
      <Field name={t("network.adapter")} value={net()?.name ?? empty} />
      <Field name={t("network.address")} value={net()?.address ?? empty} />
    </>
  );
}

export function Volumes(props: { disks: Reading["disks"]; compact?: boolean }) {
  return (
    <>
      {props.disks?.map(disk => {
        const name = disk.name === disk.mount ? disk.name : disk.name + "  " + disk.mount;
        const capacity = bytes(disk.used) + " / " + bytes(disk.total);
        return (
          <View style={{ gap: props.compact ? 6 : 7 }}>
            <Field name={name} value={props.compact ? capacity : percent(usagePercent(disk))} />
            {!props.compact && <>
              <Field name={t("disk.free")} value={bytes(freeBytes(disk))} />
              <Field name={t("disk.capacity")} value={capacity} />
            </>}
            <UsageBar used={disk.used} total={disk.total} tint={colors().blue} />
            {disk.health && <Field name={t("disk.health")} value={disk.health} />}
          </View>
        );
      })}
    </>
  );
}

function Disk(props: ContentProps) {
  const disk = () => props.reading()?.disks?.[0];
  const io = () => props.reading()?.diskIO;
  return (
    <>
      <Summary value={usagePercent(disk())}>
        <Fact value={bytes(freeBytes(disk()))} label={t("disk.free")} />
        <Fact value={bytes(disk()?.used)} label={t("disk.used")} />
        <Fact value={bytes(disk()?.total)} label={t("disk.total")} />
      </Summary>
      {io() ? (
        <>
          <HistoryChart kind="disk" history={props.history} title={t("disk.activity")} height={115} />
          <Legend tint={colors().blue} label={t("disk.read")} value={bytes(io()?.read, true)} />
          <Legend tint={colors().red} label={t("disk.write")} value={bytes(io()?.write, true)} />
        </>
      ) : null}
      <Divider title={t("disk.volumes")} />
      <Volumes disks={props.reading()?.disks} compact />
      {!disk() && <Empty>{t("disk.empty")}</Empty>}
    </>
  );
}

function Gpu(props: ContentProps) {
  const gpu = () => props.reading()?.gpu;
  return (
    <>
      <Summary value={gpu()?.usage}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 11, color: colors().muted }}>{t("gpu.device")}</Text>
          <Text style={{ fontSize: 14, color: colors().text, fontWeight: "500" }}>{gpu()?.name ?? empty}</Text>
        </View>
        {gpu()?.memoryUsed !== undefined && <Fact value={bytes(gpu()?.memoryUsed)} label={t("gpu.used")} />}
        {gpu()?.memoryTotal !== undefined && <Fact value={bytes(gpu()?.memoryTotal)} label={t("gpu.total")} />}
      </Summary>
      {gpu()?.dedicatedUsed !== undefined && <Field name={t("gpu.dedicated")} value={bytes(gpu()?.dedicatedUsed)} />}
      {gpu()?.sharedUsed !== undefined && <Field name={t("gpu.shared")} value={bytes(gpu()?.sharedUsed)} />}
      <HistoryChart kind="gpu" history={props.history} height={113} />
      {gpu()?.usage === undefined && <Empty>{t("gpu.noUsage")}</Empty>}
    </>
  );
}

function Combined(props: ContentProps) {
  const items = ["cpu", "memory", "disk", "gpu", "network"] as const;
  const wide = signal(false);
  const volume = () => props.reading()?.disks?.[0];
  return (
    <View onLayout={({ bounds }) => wide.set(bounds.size.width >= 520)}>
      {items.map((id, index) => (
        <View style={{ flexDirection: wide() ? "row" : "column", alignItems: wide() ? "center" : "stretch",
          gap: wide() ? 20 : 6, paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderTopColor: colors().border }}>
          <View style={wide() ? { width: 160, gap: 4 } : between}>
            <View style={{ ...row, gap: 8 }}>
              <Glyph name={modules[id][1]} tint={colors().secondary} />
              <Text style={{ ...heading(), fontSize: 15 }}>{t(modules[id][0])}</Text>
            </View>
            <Text face="figure" style={{ ...tabular, color: colors().text, fontSize: wide() ? 22 : 17, fontWeight: "400", letterSpacing: -0.3 }}>
              {metric(id, props.reading())}
            </Text>
          </View>
          <View style={{ flex: wide() ? 1 : undefined, gap: 8, minWidth: 0 }}>
            {id === "disk" ? (
              <>
                {volume() && <Field name={volume()!.mount} value={bytes(volume()?.used) + " / " + bytes(volume()?.total)} />}
                <UsageBar used={volume()?.used ?? 0} total={volume()?.total ?? 0} tint={colors().blue} />
              </>
            ) : (
              <HistoryChart kind={id} history={props.history} height={42} title={id === "network" ? t("network.activity") : t("chart.usage")} />
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

export function ModuleContent(props: ContentProps) {
  switch (props.module) {
    case "cpu": return <Cpu {...props} />;
    case "memory": return <Memory {...props} />;
    case "network": return <Network {...props} />;
    case "disk": return <Disk {...props} />;
    case "gpu": return <Gpu {...props} />;
    case "combined": return <Combined {...props} />;
  }
}
