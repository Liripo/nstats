import { View } from "nsh";
import { Button, Select } from "nsh/base";
import { Glyph, Text, appTypeface, between, colors, focusRing, row, type GlyphName } from "./ui";

export function Action(props: {
  title: string; testID?: string; icon?: GlyphName; primary?: boolean; expanded?: boolean;
  outline?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const ink = () => props.primary ? colors().panel : colors().text;
  return (
    <Button testID={props.testID} accessibilityLabel={props.title} disabled={props.disabled}
      expanded={props.expanded} onPress={props.onPress}
      style={{ ...row, gap: 6, cursor: "pointer", height: props.primary ? 36 : props.outline ? 32 : 30,
        paddingHorizontal: props.primary ? 16 : props.outline ? 12 : 6, borderRadius: 10,
        borderWidth: props.outline ? 1 : 0, borderColor: colors().border,
        boxShadow: props.outline ? [{ x: 0, y: 1, blur: 2, color: "#0000000B" }] : "none",
        backgroundColor: props.primary ? colors().text : props.outline ? colors().panel : "transparent" }}
      hoverStyle={{ backgroundColor: props.primary ? colors().text + "DB" : colors().inset }}
      activeStyle={{ backgroundColor: props.primary ? colors().text + "C0" : colors().border }}
      disabledStyle={{ opacity: 0.45 }} focusVisibleStyle={focusRing()}>
      {props.icon && <Glyph name={props.icon} tint={ink()} size={15} />}
      <Text style={{ fontSize: 13, color: ink(), fontWeight: props.primary ? "600" : props.outline ? "500" : "400" }}>{props.title}</Text>
      {props.expanded != null && <Glyph name={props.expanded ? "up" : "down"} tint={ink()} size={13} />}
    </Button>
  );
}

export function Choice(props: {
  id: string; name: string; items: { value: string; title: string }[];
  value: string; width: number; change: (value: string) => void;
}) {
  return (
    <Select testID={props.id} accessibilityLabel={props.name} value={props.value} items={props.items}
      onChange={({ value }) => { if (value) props.change(value); }}
      style={{ width: props.width }}
      trigger={<View style={{ ...between, width: props.width, height: 30, paddingHorizontal: 10, cursor: "pointer",
        borderWidth: 1, borderRadius: 9, borderColor: colors().border, backgroundColor: colors().panel }}
        hoverStyle={{ borderColor: colors().secondary }} focusVisibleStyle={focusRing()}>
        <Text style={{ fontSize: 13, color: colors().text }}>{props.items.find(item => item.value === props.value)?.title}</Text>
        <Glyph name="down" size={12} tint={colors().secondary} />
      </View>}
      popupStyle={{ backgroundColor: colors().panel, borderRadius: 12, borderColor: colors().border, borderWidth: 1, padding: 4 }}
      itemClass="focus:bg-muted selected:font-semibold"
      itemStyle={{ ...appTypeface(), fontSize: 13, color: colors().text, padding: 7, borderRadius: 8 }}
    />
  );
}
