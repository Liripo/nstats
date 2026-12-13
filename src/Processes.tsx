import { t } from "nsh/i18n";
import { List, Scroll, View, cleanup, computed, resource, signal, type InputRef, type ListRef, type Size, type TextStyle } from "nsh";
import { HoverCard, Input } from "nsh/base";
import { platform } from "process";
import { Card } from "../components/ui/card";
import type { ProcessReading, Reading } from "./model";
import { readProcessCommand } from "./process-command";
import { processKey, processRows, type ProcessEntry } from "./process-rows";
import { rankProcesses, usagePercent, type ProcessMetric } from "./readings";
import { Action } from "./PreferenceControls";
import {
  Button, DashboardLayout, Empty, Fact, Glyph, IconButton, Text, appTypeface, between, bytes, colors, empty, focusRing, heading, panel,
  percent, row, tabular,
} from "./ui";

const rowHeight = 40;

export function Processes(props: { reading: () => Reading | null; paused: boolean; initialSort: ProcessMetric }) {
  const sort = signal<ProcessMetric>(props.initialSort);
  // Samples are replaced on collection. Keep the entire ranking for both sort orders.
  const frozen = signal<Reading | null>(null);
  const inspecting = signal<Reading | null>(null);
  const current = computed(() => frozen() ?? inspecting() ?? props.reading());
  const processes = computed(() => current()?.processes);
  const hasRows = computed(() => !!processes()?.length);
  const ranked = computed(() => rankProcesses(processes(), sort()));
  const expanded = signal(new Set<string>());
  const searchExpanded = signal(new Set<string>());
  const query = signal("");
  const search = computed(() => query().trim().toLowerCase());
  const matches = computed(() => {
    const term = search();
    if (!term) return undefined;
    const exactPid = /^\d+$/.test(term);
    // Windows samples omit the .exe extension.
    const name = platform === "windows" && term.length > 4 ? term.replace(/\.exe$/, "") : term;
    return new Set(ranked().filter(item => exactPid ? String(item.pid) === term : item.name.toLowerCase().includes(name)));
  });
  const rows = computed(() => processRows(ranked(), search() ? searchExpanded() : expanded(), matches()));
  let searchInput: InputRef | undefined;
  let list: ListRef | undefined;
  let offset = 0;
  let release: number | undefined;

  function inspect(active: boolean) {
    clearTimeout(release);
    if (active && !props.paused && !frozen()) inspecting.set(current());
    // Allow the pointer to cross the gap between the row and its hover card.
    else release = setTimeout(() => inspecting.set(null), 150);
  }
  cleanup(() => clearTimeout(release));

  function changeQuery(value: string) {
    const previous = search();
    query.set(value);
    if (search() === previous) return;
    if (searchExpanded().size) searchExpanded.set(new Set());
    inspecting.set(null);
    list?.scrollToOffset({ offset: 0, animated: false });
  }

  function toggle(entry: ProcessEntry, index: number) {
    const next = new Set<string>();
    for (const row of rows()) if (row.expanded && row !== entry) next.add(processKey(row.item));
    if (!entry.expanded) next.add(processKey(entry.item));
    const expansion = search() ? searchExpanded : expanded;
    expansion.set(next);
    // A child may have ranked above the parent. Keep the clicked row in place.
    const delta = rows().findIndex(row => row.item === entry.item) - index;
    if (delta) list?.scrollToOffset({ offset: Math.max(0, offset + delta * rowHeight), animated: false });
  }

  return (
    <Card style={{ ...panel(), flex: 1, minHeight: 0 }}>
      <View style={{ ...between, flexWrap: "wrap", columnGap: 10, rowGap: 8 }}>
        <View style={{ ...row, gap: 8, flexGrow: 1, flexShrink: 0 }}>
          <Glyph name={frozen() ? "pause" : "pulse"} tint={frozen() ? colors().clay : colors().secondary} />
          <Text style={heading()}>{frozen() ? t("process.paused") : inspecting() ? t("process.inspecting") : t("process.active")}</Text>
          {hasRows() && <Text testID="process-count" style={{ ...tabular, color: colors().muted, fontSize: 12 }}>
            {search() ? t("process.matches", { count: matches()?.size ?? 0, total: ranked().length })
              : t("process.count", { count: ranked().length })}
          </Text>}
        </View>
        <View style={{ ...row, gap: 4, flexShrink: 0 }}>
          <Button title={t("process.cpu")} selected={sort() === "cpu"} onPress={() => sort.set("cpu")} />
          <Button title={t("process.memory")} selected={sort() === "memory"} onPress={() => sort.set("memory")} />
          <View style={{ width: 1, height: 16, marginHorizontal: 6, backgroundColor: colors().border }} />
          <Action testID="toggle-process-pause" icon={frozen() ? "play" : "pause"}
            title={frozen() ? t("process.resume") : t("process.pause")} disabled={props.paused || !hasRows()}
            onPress={() => { frozen.set(frozen() ? null : current()); inspecting.set(null); }} />
        </View>
        <View style={{ ...row, gap: 6, flexBasis: 220, flexGrow: 1, maxWidth: 320, height: 34,
          paddingLeft: 10, paddingRight: 2, borderRadius: 10, borderWidth: 1, borderColor: colors().border,
          backgroundColor: colors().inset }} focusWithinStyle={{ borderColor: colors().subtle }}>
          <Glyph name="search" size={15} tint={colors().secondary} />
          <Input testID="process-search" ref={node => { searchInput = node; }}
            accessibilityLabel={t("process.search")} placeholder={t("process.search")}
            value={query()} onChange={({ value }) => changeQuery(value)}
            autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="search"
            style={{ ...appTypeface(), flex: 1, minWidth: 0, height: 26, paddingHorizontal: 4, borderWidth: 0,
              fontSize: 13, color: colors().text, placeholderColor: colors().muted }} />
          {query() !== "" && <IconButton id="clear-process-search" icon="close" label={t("process.clearSearch")}
            onPress={() => {
              changeQuery("");
              searchInput?.commitComposition();
              searchInput?.focus();
            }} />}
        </View>
      </View>
      {!hasRows() ? <Empty>{props.paused ? t("status.pausedSampling") : t("process.empty")}</Empty> : (
        <View style={{ flex: 1, minHeight: 0 }}>
          <ProcessRow sort={sort()} />
          <List testID="process-list" each={rows()} estimatedItemSize={rowHeight} style={{ flex: 1, minHeight: 0 }}
            ref={node => { list = node; }} onScroll={event => { offset = event.offset.y; }}
            empty={() => <Empty>{t("process.noMatches")}</Empty>}
            keyExtractor={(entry, index) => search() ? "search:" + processKey(entry.item) : String(index)}>
            {(item, index) => (
              <ProcessRow index={index()} sort={sort()} entry={item()} totalMemory={current()?.memory?.total}
                inspect={inspect} toggle={toggle} />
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

function ProcessDetails(props: {
  item: ProcessReading; parent?: ProcessReading; totalMemory?: number;
  inspect: (active: boolean) => void; viewport: () => Size;
}) {
  const share = () => usagePercent({ used: props.item.memory, total: props.totalMemory });
  const target = computed(() => props.item, {
    equals: (a, b) => a.pid === b.pid && a.name === b.name && a.startTicks === b.startTicks,
  });
  const command = resource(target, readProcessCommand);
  const visibleLines = () => Math.max(2, Math.min(7, Math.floor((props.viewport().height / 2 - (props.parent ? 204 : 178)) / 18)));
  const lineCount = signal(0);
  return (
    <View testID="process-details" style={{ width: Math.min(440, props.viewport().width - 88), gap: 8 }}
      onMouseEnter={() => props.inspect(true)} onMouseLeave={() => props.inspect(false)}>
      <View style={{ ...between, gap: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors().border }}>
        <Text style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: "600", color: colors().text }}>{props.item.name}</Text>
        <Text style={{ ...tabular, fontSize: 12, color: colors().muted }}>PID {props.item.pid}</Text>
      </View>
      {props.parent && (
        <View style={{ ...between, gap: 10 }}>
          <Text style={{ color: colors().muted, fontSize: 12 }}>{t("process.parent")}</Text>
          <Text style={{ color: colors().text, fontSize: 12, flexShrink: 1, numberOfLines: 1 }}>{props.parent.name} · PID {props.parent.pid}</Text>
        </View>
      )}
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
  | { index: number; entry: ProcessEntry; totalMemory?: number; inspect: (active: boolean) => void;
      toggle: (entry: ProcessEntry, index: number) => void }
  | { index?: undefined; entry?: undefined }
);

function ProcessRow(props: ProcessRowProps) {
  const { viewport } = DashboardLayout();
  const heading = props.index === undefined;
  const placement = signal<"top" | "bottom">("bottom");
  const open = signal(false);
  let clicked = false;
  const expandable = () => !!props.entry?.count;
  function toggle() {
    if (!props.entry?.count) return;
    clicked = true;
    open.set(false);
    props.toggle(props.entry, props.index);
  }
  const dataStyle = (key: "pid" | ProcessMetric): TextStyle => ({
    ...tabular, width: key === "pid" ? "12%" : "17%", minWidth: key === "pid" ? 54 : key === "cpu" ? 62 : 82,
    textAlign: "right", fontSize: heading ? 12 : 14, numberOfLines: 1,
    fontWeight: props.sort === key ? "600" : "400",
    color: props.sort === key ? colors().text : heading || key === "pid" ? colors().muted : colors().secondary,
  });
  const trigger = (
    <View testID={heading ? "process-header" : "process-row-" + (props.index + 1)}
      role={expandable() ? "button" : undefined}
      accessibilityState={expandable() ? { expanded: props.entry?.expanded } : undefined}
      accessibilityLabel={props.entry?.count ? (props.entry.expanded
        ? t("process.collapse", { name: props.entry.item.name })
        : t("process.expand", { name: props.entry.item.name, count: props.entry.count })) : undefined}
      onPress={expandable() ? toggle : undefined}
      hoverStyle={heading ? undefined : { backgroundColor: colors().inset }}
      focusVisibleStyle={expandable() ? focusRing() : undefined}
      onMouseEnter={heading ? undefined : ({ pagePosition }) => {
        clicked = false;
        props.inspect(true);
        placement.set(pagePosition.y < viewport().height / 2 ? "bottom" : "top");
      }}
      onMouseLeave={heading ? undefined : () => { clicked = false; props.inspect(false); }}
      style={{ ...row, gap: 6, height: heading ? 32 : rowHeight, borderTopWidth: 1, borderTopColor: colors().border,
        cursor: expandable() ? "pointer" : undefined }}>
      <Text style={{ ...tabular, width: 28, color: colors().muted, fontSize: 12 }}>
        {heading ? "#" : props.entry.depth === 0 ? String(props.entry.rank).padStart(2, "0") : ""}
      </Text>
      <View style={{ ...row, flex: 1, minWidth: 0, paddingLeft: Math.min(props.entry?.depth ?? 0, 4) * 12 }}>
        {!!props.entry?.depth && <View style={{ width: 8, height: 8, marginRight: 6, marginBottom: 5,
          borderLeftWidth: 1, borderBottomWidth: 1, borderColor: colors().subtle }} />}
        <Text style={{ numberOfLines: 1, color: heading ? colors().muted : colors().text, fontSize: heading ? 12 : 14, flex: 1, minWidth: 0 }}>
          {props.entry?.item.name ?? t("process.column")}
        </Text>
      </View>
      <Text style={dataStyle("pid")}>{heading ? "PID" : String(props.entry.item.pid)}</Text>
      <Text style={dataStyle("cpu")}>{heading ? "CPU" : percent(props.entry.item.cpu)}</Text>
      <Text style={dataStyle("memory")}>{heading ? t("metric.memory") : bytes(props.entry.item.memory)}</Text>
      <View style={{ ...row, width: 56, gap: 3, justifyContent: "flex-end" }}>
        {heading ? <Text style={{ fontSize: 12, color: colors().muted }}>{t("process.children")}</Text>
          : expandable() && <>
            <Text style={{ ...tabular, color: colors().secondary, fontSize: 13 }}>{String(props.entry.count)}</Text>
            <View style={{ transform: [{ rotate: props.entry.expanded ? "90deg" : "0deg" }] }}>
              <Glyph name="right" tint={colors().secondary} size={14} />
            </View>
          </>}
      </View>
    </View>
  );
  if (heading) return trigger;
  return (
    <HoverCard trigger={trigger} openDelay={150} closeDelay={100} placement={placement()} offset={4}
      open={open()} onOpenChange={event => open.set(event.open && !clicked)}
      popupStyle={{ padding: 12, borderRadius: 12, backgroundColor: colors().panel,
        borderWidth: 1, borderColor: colors().border, boxShadow: [{ x: 0, y: 4, blur: 16, color: "#00000026" }] }}>
      <ProcessDetails item={props.entry.item} parent={props.entry.parent} totalMemory={props.totalMemory}
        inspect={props.inspect} viewport={viewport} />
    </HoverCard>
  );
}
