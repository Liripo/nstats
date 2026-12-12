import { t } from "nsh/i18n";
import { List, Scroll, View, computed, resource, signal, windowSize, type TextStyle } from "nsh";
import { HoverCard } from "nsh/base";
import { Card } from "../components/ui/card";
import type { ProcessReading, Reading } from "./model";
import { readProcessCommand } from "./process-command";
import { rankProcesses, usagePercent, type ProcessMetric } from "./readings";
import { Action } from "./PreferenceControls";
import {
  Button, Empty, Fact, Glyph, Text, between, bytes, colors, empty, heading, panel, percent, row, tabular,
} from "./ui";

export function Processes(props: { reading: () => Reading | null; paused: boolean; initialSort: ProcessMetric }) {
  const sort = signal<ProcessMetric>(props.initialSort);
  // Samples are replaced on collection. Keep the entire ranking for both sort orders.
  const frozen = signal<Reading | null>(null);
  const current = computed(() => frozen() ?? props.reading());
  const processes = computed(() => current()?.processes);
  const hasRows = computed(() => !!processes()?.length);
  const ranked = computed(() => rankProcesses(processes(), sort()));

  return (
    <Card style={{ ...panel(), flex: 1, minHeight: 0 }}>
      <View style={between}>
        <View style={{ ...row, gap: 8 }}>
          <Glyph name={frozen() ? "pause" : "pulse"} tint={frozen() ? colors().clay : colors().secondary} />
          <Text style={heading()}>{frozen() ? t("process.paused") : t("process.active")}</Text>
          {hasRows() && <Text testID="process-count" style={{ ...tabular, color: colors().muted, fontSize: 12 }}>{t("process.count", { count: ranked().length })}</Text>}
        </View>
        <View style={{ ...row, gap: 4 }}>
          <Button title={t("process.cpu")} selected={sort() === "cpu"} onPress={() => sort.set("cpu")} />
          <Button title={t("process.memory")} selected={sort() === "memory"} onPress={() => sort.set("memory")} />
          <View style={{ width: 1, height: 16, marginHorizontal: 6, backgroundColor: colors().border }} />
          <Action testID="toggle-process-pause" icon={frozen() ? "play" : "pause"}
            title={frozen() ? t("process.resume") : t("process.pause")} disabled={props.paused || !hasRows()}
            onPress={() => frozen.set(frozen() ? null : props.reading())} />
        </View>
      </View>
      {!hasRows() ? <Empty>{props.paused ? t("status.pausedSampling") : t("process.empty")}</Empty> : (
        <View style={{ flex: 1, minHeight: 0 }}>
          <ProcessRow sort={sort()} />
          <List testID="process-list" each={ranked()} estimatedItemSize={40} style={{ flex: 1, minHeight: 0 }}
            keyExtractor={(_, index) => String(index)}>
            {(item, index) => (
              <ProcessRow rank={index() + 1} sort={sort()} item={item()} totalMemory={current()?.memory?.total} />
            )}
          </List>
        </View>
      )}
    </Card>
  );
}

function cpuTime(seconds?: number) {
  if (seconds === undefined) return empty;
  return [seconds / 3600, seconds / 60 % 60, seconds % 60]
    .map(value => String(Math.floor(value)).padStart(2, "0")).join(":");
}

function ProcessDetails(props: { item: ProcessReading; totalMemory?: number }) {
  const share = () => usagePercent({ used: props.item.memory, total: props.totalMemory });
  const target = computed(() => props.item, {
    equals: (a, b) => a.pid === b.pid && a.name === b.name && a.startTicks === b.startTicks,
  });
  const command = resource(target, readProcessCommand);
  const visibleLines = () => Math.max(3, Math.min(7, Math.floor((windowSize().height / 2 - 178) / 18)));
  const lineCount = signal(0);
  return (
    <View testID="process-details" style={{ width: Math.min(440, windowSize().width - 88), gap: 8 }}>
      <View style={{ ...between, gap: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors().border }}>
        <Text style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: "600", color: colors().text }}>{props.item.name}</Text>
        <Text style={{ ...tabular, fontSize: 12, color: colors().muted }}>PID {props.item.pid}</Text>
      </View>
      <View style={between}>
        <Fact label={t("process.usage")} value={percent(props.item.cpu, 2)} />
        <Fact label={t("process.time")} value={cpuTime(props.item.cpuSeconds)} />
        <Fact label={t("process.threads")} value={String(props.item.threads ?? empty)} />
        <Fact label={t("process.ram")} value={bytes(props.item.memory)} />
        <Fact label={t("process.share")} value={percent(share(), 2)} />
      </View>
      <View style={{ gap: 4 }}>
        <View style={between}>
          <Text style={{ color: colors().muted, fontSize: 12 }}>{t("process.command")}</Text>
          {lineCount() > visibleLines() && <Text style={{ color: colors().muted, fontSize: 12 }}>{t("process.scroll")}</Text>}
        </View>
        <View style={{ padding: 8, backgroundColor: colors().inset, borderRadius: 6 }}>
          <Scroll style={{ maxHeight: visibleLines() * 18 }}>
            <View selectable>
              <Text testID="process-command" style={{ fontSize: 12, lineHeight: 18, color: colors().text }}
                onTextLayout={({ lines }) => lineCount.set(lines.length)}>
                {command.loading() ? t("process.reading") : (!command.error() && command()) || t("process.denied")}
              </Text>
            </View>
          </Scroll>
        </View>
      </View>
    </View>
  );
}

type ProcessRowProps = { sort: ProcessMetric } & (
  | { rank: number; item: ProcessReading; totalMemory?: number }
  | { rank?: undefined; item?: undefined }
);

function ProcessRow(props: ProcessRowProps) {
  const heading = props.rank === undefined;
  const placement = signal<"top" | "bottom">("bottom");
  const dataStyle = (key: "pid" | ProcessMetric): TextStyle => ({
    ...tabular, width: key === "pid" ? "12%" : "17%", minWidth: key === "pid" ? 54 : key === "cpu" ? 62 : 82,
    textAlign: "right", fontSize: heading ? 12 : 14, numberOfLines: 1,
    fontWeight: props.sort === key ? "600" : "400",
    color: props.sort === key ? colors().text : heading || key === "pid" ? colors().muted : colors().secondary,
  });
  const trigger = (
    <View testID={heading ? "process-header" : "process-row-" + props.rank}
      hoverStyle={heading ? undefined : { backgroundColor: colors().inset }}
      onMouseEnter={heading ? undefined : ({ pagePosition }) => placement.set(pagePosition.y < windowSize().height / 2 ? "bottom" : "top")}
      style={{ ...row, gap: 10, minHeight: heading ? 32 : 40, borderTopWidth: 1, borderTopColor: colors().border }}>
      <Text style={{ ...tabular, width: 32, color: colors().muted, fontSize: 12 }}>
        {heading ? "#" : String(props.rank).padStart(2, "0")}
      </Text>
      <Text style={{ numberOfLines: 1, color: heading ? colors().muted : colors().text, fontSize: heading ? 12 : 14, flex: 1, minWidth: 0 }}>
        {props.item?.name ?? t("process.column")}
      </Text>
      <Text style={dataStyle("pid")}>{heading ? "PID" : String(props.item.pid)}</Text>
      <Text style={dataStyle("cpu")}>{heading ? "CPU" : percent(props.item.cpu)}</Text>
      <Text style={dataStyle("memory")}>{heading ? t("metric.memory") : bytes(props.item.memory)}</Text>
    </View>
  );
  if (heading) return trigger;
  return (
    <HoverCard trigger={trigger} openDelay={150} closeDelay={100} placement={placement()} offset={4}
      popupStyle={{ padding: 12, borderRadius: 12, backgroundColor: colors().panel,
        borderWidth: 1, borderColor: colors().border, boxShadow: [{ x: 0, y: 4, blur: 16, color: "#00000026" }] }}>
      <ProcessDetails item={props.item} totalMemory={props.totalMemory} />
    </HoverCard>
  );
}
