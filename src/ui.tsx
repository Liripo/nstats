import { Text as NativeText, View, colorScheme, context, split, windowSize,
  type TextProps, type TextStyle, type ViewStyle } from "nsh";
import { Button as BaseButton, Tooltip, type Align } from "nsh/base";
import { Glyph, type GlyphName } from "./Glyph";
import { usagePercent } from "./readings";
import { fontStack, type FontRole } from "./fonts";

export { Glyph, type GlyphName };

export const AppFont = context<() => string>(() => "system");
export const appTypeface = (role: FontRole = "body") => ({ fontFamily: fontStack(AppFont()(), role) });

export function Text(props: TextProps & { face?: FontRole }) {
  const [, rest] = split(props, ["style", "children", "face"]);
  return <NativeText {...rest} style={[appTypeface(props.face), props.style]}>{props.children}</NativeText>;
}

// Chart series keep their original colors so the legends match the data in both appearances.
const lightChart = {
  grid: "#E7EBF0", track: "#E0E4EA", inset: "#F4F6FA", muted: "#667180",
  cpu: "#066BD6", blue: "#0787FC", red: "#FF4249", green: "#159655", aqua: "#00B6C4",
  violet: "#6856F7", warning: "#B36100",
};
const darkChart = {
  grid: "#414650", track: "#494E57", inset: "#1C1F24", muted: "#A7B0BF",
  cpu: "#55AEFF", blue: "#319DFF", red: "#FF6464", green: "#54D687", aqua: "#34D3DA",
  violet: "#9D90FF", warning: "#FFBA61",
};
const light = {
  ...lightChart, page: "#FAF9F5", panel: "#FFFFFF", inset: "#F0EEE6", border: "#E6E3DA",
  text: "#141413", secondary: "#5E5D59", muted: "#5E5D59", subtle: "#8A8880", clay: "#D97757",
};
const dark = {
  ...darkChart, page: "#1F1E1B", panel: "#292824", inset: "#373630", border: "#44433D",
  text: "#FAF9F5", secondary: "#C5C3B9", muted: "#C5C3B9", subtle: "#ABA99F", clay: "#D97757",
};

export function colors() {
  return colorScheme() === "light" ? light : dark;
}

const lightPlots = { ...lightChart, text: "#171C25", panel: "#FFFFFF", border: "#DEE3EB" };
const darkPlots = { ...darkChart, text: "#F5F7FA", panel: "#25282E", border: "#3A3D45" };
export function chartColors() {
  return colorScheme() === "light" ? lightPlots : darkPlots;
}

export const focusRing = () => ({ outlineWidth: 1, outlineOffset: 2, outlineColor: colors().text });
export const heading = (): TextStyle => ({ fontSize: 16, lineHeight: 22, fontWeight: "600", color: colors().text });
export const caption = (): TextStyle => ({ fontSize: 12, lineHeight: 18, color: colors().secondary });

export function PageTitle(props: { title: string; id?: string }) {
  return (
    <Text testID={props.id} role="header" face="title"
      style={{ fontSize: 30, lineHeight: 40, fontWeight: "400", color: colors().text }}>{props.title}</Text>
  );
}

export const DashboardLayout = context({ viewport: windowSize, sidebarCollapsed: (): boolean => false });
export const dashboardSize = () => DashboardLayout().viewport();
export const expandedSidebarMinWidth = 800;
export const dashboardFooterHeight = 40;

export function sidebarWidth() {
  const width = dashboardSize().width;
  if (width < expandedSidebarMinWidth || DashboardLayout().sidebarCollapsed()) return 56;
  return width >= 1080 ? 192 : 168;
}

export const gutter = () => dashboardSize().width >= 800 ? 20 : 16;
export function contentWidth() {
  return dashboardSize().width - sidebarWidth() - 2 * gutter();
}

export const row: ViewStyle = { flexDirection: "row", alignItems: "center" };
export const between: ViewStyle = { ...row, justifyContent: "space-between" };
export const tabular: TextStyle = { fontVariant: ["tabular-nums"] };
export const panel = (): ViewStyle => ({
  backgroundColor: colors().panel, borderColor: colors().border, borderWidth: 1, borderRadius: 18,
  padding: 16, gap: 12, boxShadow: "none",
});

export function IconButton(props: {
  icon: GlyphName;
  label: string;
  tooltipAlign?: Align;
  selected?: boolean;
  expanded?: boolean;
  onPress: () => void;
  id?: string;
  width?: number;
}) {
  return (
    <View
      testID={props.id}
      role="button"
      accessibilityLabel={props.label}
      accessibilityState={props.expanded === undefined ? undefined : { expanded: props.expanded }}
      tooltip={<Tooltip align={props.tooltipAlign} style={{ backgroundColor: colors().text, padding: 6, borderRadius: 8 }}>
        <Text style={{ fontSize: 12, color: colors().panel }}>{props.label}</Text>
      </Tooltip>}
      onPress={props.onPress}
      style={{ width: props.width ?? 32, height: 32, alignItems: "center", justifyContent: "center",
        borderRadius: 16, cursor: "pointer" }}
      hoverStyle={{ backgroundColor: colors().inset }} focusVisibleStyle={focusRing()}
    >
      <Glyph name={props.icon} size={18} tint={props.selected ? colors().text : colors().secondary} />
      {props.selected && <View style={{ position: "absolute", top: 0, width: 4, height: 4, borderRadius: 2, backgroundColor: colors().text }} />}
    </View>
  );
}

export function Button(props: {
  title: string; testID?: string; icon?: GlyphName; selected?: boolean; compact?: boolean; onPress: () => void;
}) {
  const ink = () => props.selected ? colors().text : colors().secondary;
  return (
    <BaseButton testID={props.testID} accessibilityLabel={props.title} selected={props.selected} onPress={props.onPress}
      style={{ ...row, gap: 6, height: 32, minWidth: 44, paddingHorizontal: props.compact ? 4 : 10, borderRadius: 16,
        backgroundColor: props.selected ? colors().inset : "transparent", justifyContent: "center" }}
      hoverStyle={{ backgroundColor: colors().inset }} activeStyle={{ backgroundColor: colors().border }}
      focusVisibleStyle={focusRing()}>
      {props.icon && <Glyph name={props.icon} tint={ink()} size={15} />}
      <Text style={{ ...tabular, fontSize: 13, color: ink(), fontWeight: props.selected ? "600" : "400" }}>{props.title}</Text>
    </BaseButton>
  );
}

export function ColorSwatch(props: { tint: string }) {
  return <View style={{ width: 10, height: 10, flexShrink: 0, borderRadius: 3, borderWidth: 1, borderColor: colors().subtle + "70", backgroundColor: props.tint }} />;
}

export const empty = "—";

export function percent(value: number | undefined, precision = 1) {
  return value === undefined ? empty : value.toFixed(precision) + "%";
}

const units = ["B", "KiB", "MiB", "GiB", "TiB"];
export function bytes(value: number | undefined, rate = false) {
  if (value === undefined) return empty;
  let index = 0;
  while (index < units.length - 1 && value >= 1024) {
    value /= 1024;
    index += 1;
  }
  const shown = value.toFixed(index === 0 || value >= 100 ? 0 : 1);
  return `${shown} ${units[index]}${rate ? "/s" : ""}`;
}

export function localTime(date: Date) {
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map(n => String(n).padStart(2, "0")).join(":");
}

export function UsageBar(props: { used: number; total: number; tint: string }) {
  const width = () => `${Math.min(100, Math.max(0, usagePercent(props) ?? 0))}%` as const;
  return (
    <View style={{ height: 5, borderRadius: 3, overflow: "hidden", backgroundColor: colors().grid }}>
      <View style={{ height: 5, borderRadius: 3, backgroundColor: props.tint, width: width() }} />
    </View>
  );
}

export function Empty(props: { children: string }) {
  return <Text style={{ color: colors().muted, fontSize: 12, paddingVertical: 6 }}>{props.children}</Text>;
}

export function Fact(props: { value: string; label: string }) {
  return (
    <View style={{ gap: 1 }}>
      <Text style={{ fontSize: 11, color: colors().muted }}>{props.label}</Text>
      <Text style={{ ...tabular, fontWeight: "500", fontSize: 15, numberOfLines: 1, color: colors().text }}>{props.value}</Text>
    </View>
  );
}

export function Field(props: { name: string; value: string }) {
  return (
    <View style={{ ...between, gap: 12 }}>
      <Text style={{ numberOfLines: 1, fontSize: 13, color: colors().secondary, flexShrink: 1 }}>{props.name}</Text>
      <Text style={{ numberOfLines: 1, ...tabular, fontSize: 13, fontWeight: "500", color: colors().text, flexShrink: 1, textAlign: "right" }}>
        {props.value}
      </Text>
    </View>
  );
}
