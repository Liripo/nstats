import { t } from "nsh/i18n";
import { Canvas, View, computed, signal, type CanvasRenderingContext2D } from "nsh";
import type { Hardware, HistoryPoint } from "./model";
import { nearestPoint } from "./readings";
import { Text, bytes, chartColors as colors, localTime, percent, row, tabular } from "./ui";

const tau = Math.PI * 2;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function Ring(props: { value?: number; system?: number; size: number; tint?: string }) {
  return (
    <View style={{ width: props.size, height: props.size, alignItems: "center", justifyContent: "center" }}>
      <Canvas
        style={{ position: "absolute", top: 0, left: 0, width: props.size, height: props.size }}
        draw={(ctx, size) => {
          const mid = size.width / 2;
          const stroke = size.width * 0.092;
          const radius = mid - stroke / 2 - 1;
          const origin = -Math.PI / 2;
          const arc = (start: number, end: number, tint: string) => {
            if (end <= start) return;
            ctx.beginPath();
            ctx.lineWidth = stroke;
            ctx.strokeStyle = tint;
            ctx.arc(mid, mid, radius, origin + start * tau, origin + end * tau);
            ctx.stroke();
          };
          ctx.lineCap = "round";
          arc(0, 1, colors().track);
          const busy = clamp((props.value ?? 0) / 100);
          const system = Math.min(busy, clamp((props.system ?? 0) / 100));
          arc(0, busy, props.tint ?? colors().blue);
          if (system > 0) {
            ctx.lineCap = "butt";
            arc(0, system, colors().red);
            ctx.fillStyle = colors().red;
            ctx.beginPath();
            ctx.arc(mid, mid - radius, stroke / 2, 0, tau);
            ctx.fill();
          }
        }}
      />
      <Text style={{ ...tabular, color: colors().text, fontSize: Math.round(props.size * 0.182), fontWeight: "700", letterSpacing: -0.7 }}>
        {percent(props.value, props.value && props.value < 1 ? 1 : 0)}
      </Text>
    </View>
  );
}

export function Divider(props: { title: string }) {
  return (
    <View style={{ ...row, gap: 10, height: 19 }}>
      <View style={{ height: 1, flex: 1, backgroundColor: colors().border }} />
      <Text style={{ color: colors().muted, fontSize: 12, fontWeight: "500" }}>{props.title}</Text>
      <View style={{ height: 1, flex: 1, backgroundColor: colors().border }} />
    </View>
  );
}

type NumericKey = Exclude<keyof HistoryPoint, "at">;

function trace(ctx: CanvasRenderingContext2D, points: [number, number][], base: number, top: number, tint: string) {
  if (!points.length) return;
  const [x, y] = points[0];
  const [lastX, lastY] = points[points.length - 1];
  if (points.length > 1) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = tint;
    ctx.stroke();
    ctx.lineTo(lastX, base);
    ctx.lineTo(x, base);
    ctx.closePath();
    const wash = ctx.createLinearGradient(0, top, 0, base);
    wash.addColorStop(0, tint + "E8");
    wash.addColorStop(1, tint + "47");
    ctx.fillStyle = wash;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.fillStyle = tint;
  ctx.arc(lastX, lastY, 2.1, 0, tau);
  ctx.fill();
}

export function HistoryChart(props: {
  kind: Hardware;
  history: () => HistoryPoint[];
  height: number;
  title?: string;
}) {
  const hover = signal<number | null>(null);
  const chartWidth = signal(0);
  const split = props.kind === "disk" || props.kind === "network";
  const keys: NumericKey[] = props.kind === "disk" ? ["diskWrite", "diskRead"]
    : props.kind === "network" ? ["upload", "download"] : [props.kind];
  const series = computed(() => {
    const points: HistoryPoint[] = [];
    let peak = 0;
    for (const point of props.history()) {
      const first = point[keys[0]], second = split ? point[keys[1]] : undefined;
      if (first === undefined && second === undefined) continue;
      points.push(point);
      peak = Math.max(peak, first ?? 0, second ?? 0);
    }
    const start = points[0]?.at ?? 0;
    const span = (points.at(-1)?.at ?? start) - start;
    const limit = split ? Math.max(1, peak * 1.05) : Math.min(100, Math.max(20, Math.ceil(peak / 10) * 10 + 5));
    const x = (point: HistoryPoint, width: number) => 2 + (span ? (point.at - start) / span : 1) * (width - 4);
    return { points, start, span, limit, x };
  });
  const inspected = computed(() => {
    const cursor = hover();
    if (cursor === null) return;
    const { points, start, span } = series();
    return nearestPoint(points, start + span * cursor);
  });
  const heading = () => {
    const point = inspected();
    if (!point) return props.title ?? t("chart.history");
    const values = split
      ? "↑ " + bytes(point[keys[0]], true) + "   ↓ " + bytes(point[keys[1]], true)
      : percent(point[keys[0]]);
    return localTime(new Date(point.at)) + "    " + values;
  };
  return (
    <View style={{ gap: 7 }}>
      <Divider title={heading()} />
      <View style={{ height: props.height, justifyContent: "center" }}>
        <Canvas
          testID={"chart-" + props.kind}
          style={{ height: props.height, cursor: "crosshair" }}
          onMouseMove={({ position }) => hover.set(clamp((position.x - 2) / Math.max(chartWidth() - 4, 1)))}
          onMouseLeave={() => hover.set(null)}
          draw={(ctx, { width, height }) => {
            chartWidth.set(width);
            const { points, limit, x } = series();
            const base = split ? height / 2 : height - 2;
            ctx.strokeStyle = colors().grid;
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            for (let index = 1; index < 4; index++) {
              ctx.moveTo(0, (height - 2) * index / 4);
              ctx.lineTo(width, (height - 2) * index / 4);
            }
            ctx.stroke();
            if (!points.length) return;
            for (const [index, key] of keys.entries()) {
              const edge = index === 0 ? 3 : height - 3;
              const tint = split && index === 0 ? colors().red : props.kind === "gpu" ? colors().violet
                : props.kind === "memory" ? colors().green : colors().blue;
              let line: [number, number][] = [];
              let previous = 0;
              for (const point of props.history()) {
                if (!(key in point)) continue;
                const value = point[key];
                if (value === undefined || point.at - previous > 90000) {
                  trace(ctx, line, base, edge, tint);
                  line = [];
                }
                if (value !== undefined) line.push([x(point, width), base + (edge - base) * clamp(value / limit)]);
                previous = point.at;
              }
              trace(ctx, line, base, edge, tint);
            }
          }}
        />
        <If when={inspected()}>{point => (
          <View testID={"cursor-" + props.kind} style={{ position: "absolute", pointerEvents: "none",
            left: series().x(point(), chartWidth()) - 0.5, width: 1, height: props.height, backgroundColor: colors().muted }} />
        )}</If>
        {!series().points.length && (
          <Text style={{ position: "absolute", alignSelf: "center", color: colors().muted, fontSize: 12, backgroundColor: colors().panel, paddingHorizontal: 6 }}>
            {props.history().length < 2 ? t("chart.waiting") : t("chart.empty")}
          </Text>
        )}
      </View>
    </View>
  );
}

export function coreCount(count: number | string) {
  return count === 1 ? t("cpu.oneCore") : t("cpu.cores", { count });
}

export function CoreBars(props: { cores: number[]; classes?: number[]; height?: number }) {
  const hovered = signal<number | null>(null);
  let width = 0;
  const label = () => {
    const core = hovered();
    if (core === null || core >= props.cores.length) return coreCount(props.cores.length);
    return t("cpu.core", { number: core + 1 }) + "   " + percent(props.cores[core]);
  };
  return (
    <View style={{ gap: 7 }}>
      <Divider title={label()} />
      <Canvas
        style={{ height: props.height ?? 48, cursor: "crosshair" }}
        onMouseMove={({ position }) => hovered.set(Math.floor(position.x / width * props.cores.length))}
        onMouseLeave={() => hovered.set(null)}
        draw={(ctx, size) => {
          width = size.width;
          const step = width / props.cores.length;
          const gap = Math.min(step * 0.2, 3);
          const radius = Math.min(3, step / 4);
          const high = props.classes && Math.max(...props.classes);
          for (const [index, value] of props.cores.entries()) {
            const left = index * step + gap / 2;
            ctx.fillStyle = hovered() === index ? colors().track : colors().inset;
            ctx.beginPath();
            ctx.roundRect(left, 0, step - gap, size.height, radius);
            ctx.fill();
            const h = Math.max(1, size.height * clamp(value / 100));
            const fill = ctx.createLinearGradient(0, size.height - h, 0, size.height);
            const tint = props.classes && props.classes[index] === high ? colors().violet : colors().aqua;
            fill.addColorStop(0, tint);
            fill.addColorStop(1, tint + "85");
            ctx.fillStyle = fill;
            ctx.beginPath();
            ctx.roundRect(left, size.height - h, step - gap, h, Math.min(radius, h / 2));
            ctx.fill();
          }
        }}
      />
    </View>
  );
}
