// Adapted from shadcn-nsh v0.19.0 (MIT), packages/ui/color-picker.tsx.
// Derived from NSH examples/nsh-gallery-ui (Apache-2.0, © Longbridge). See licenses/shadcn-nsh.
// NStats keeps the area and sliders and uses a square trigger with a platform-specific eyedropper.

import { split, token, View, type StyleProp, type ViewStyle } from "nsh";
import {
  ColorArea as BaseColorArea,
  type ColorAreaProps as BaseColorAreaProps,
  ColorSlider as BaseColorSlider,
  type ColorSliderProps as BaseColorSliderProps,
} from "nsh/base";
import { rounded, shape, stroke, terminal, TERMINAL_ROW } from "../../lib/ui/theme";
import { joinClass, strokeWidthClass } from "../../lib/ui/look";
import { type Live, pointer, read } from "../../lib/ui/utils";


/** Props of `ColorArea`: `nsh/base`'s area, with `class` / `style` over the look. */
export interface ColorAreaProps extends BaseColorAreaProps {
  /** Tailwind classes on the area, after the look's. */
  class?: string;
  /** Tailwind classes toggled on the area. */
  classList?: Record<string, boolean | null | undefined>;
  /** Style over the area's look. `style` wins over `class`. */
  style?: StyleProp<ViewStyle>;
}

/** Props of `ColorSlider`: `nsh/base`'s slider, with `class` / `style` over the look. */
export interface ColorSliderProps extends BaseColorSliderProps {
  /** Tailwind classes on the slider, after the look's. */
  class?: string;
  /** Tailwind classes toggled on the slider. */
  classList?: Record<string, boolean | null | undefined>;
  /** Style over the slider's look. `style` wins over `class`. */
  style?: StyleProp<ViewStyle>;
}

/** The thumbs' side and the sliders' tracks' height: 16 and 12 with a pointer, 22 and 14 on a touch screen. */
// density: the picker's thumbs and tracks, 16 / 22 and 12 / 14; no theme's `slider.thumb.size` or
// `slider.height` is either pair on the picker's own sliders (they read one value, not a band).
const THUMB = pointer ? 16 : 22;

const TRACK = pointer ? 12 : 14;

/**
 * A thumb: the color in a white ring (2 points, the ring's own weight over any colour) with a
 * hairline outline and a small shadow, so it shows on any color under it (a color the user picks,
 * not the theme's, so the ring is white in either appearance).
 */
// fixed: a thumb's white ring is 2 points on every theme; it sits on a user colour, not on a face.
const thumbClass = `rounded-full border-2 border-white ring-1 ring-black/15 shadow-sm`; // color: edge and ring that read on any user colour

const thumbStyle = { width: THUMB, height: THUMB };

/** A hairline inside the edge of a field of colors, so the area's white corner and a track's light end show on the card. */
const EDGE = `${strokeWidthClass("all", stroke.hairline)} border-foreground/10`;

/**
 * The area's hairline: a frame laid over the colors. A border of the panel itself would show the hue under it (the
 * panel's own fill is the hue, its gradients lie inside the border), a saturated line round a white or black corner.
 */
export function AreaEdge() {
  return terminal ? null : (
    // structural: a terminal draws no hairline frame.
    <View
      class={`border-foreground/10 absolute inset-0 ${strokeWidthClass("all", stroke.hairline)}`}
      style={{ pointerEvents: "none", ...rounded(shape.control) }}
    />
  );
}

/**
 * The checkerboard under translucent colors, in the theme's tokens: the muted fill's squares over the page color
 * (spread it on an alpha `ColorSlider` or a `ColorSwatch`).
 */
function colorChecker() {
  return {
    get checkerboardColor(): string {
      return token("muted");
    },
    checkerboardSize: 4,
  };
}

function colorAreaLook(): {
  style: ViewStyle;
  panelStyle?: StyleProp<ViewStyle>;
  thumbClass?: string;
  thumbStyle?: ViewStyle;
  fillThumb?: boolean;
} {
  if (terminal) return { style: { height: 8 * TERMINAL_ROW } };
  return {
    // density: the area's 160 points with a pointer and 192 on a touch screen; no `metrics` step is
    // either, and a terminal's is its eight rows.
    style: { height: pointer ? 160 : 192 },
    get panelStyle(): ViewStyle {
      return { ...rounded(shape.control) };
    },
    thumbClass,
    thumbStyle,
    fillThumb: true,
  };
}

/**
 * A `ColorSlider`'s look: a round track (`alpha`: over the checkerboard), half a thumb free at each end so the thumb
 * stays inside, the thumb filled with the color. A terminal's slider is one row of its colors.
 */
function colorSliderLook(o?: { alpha?: Live<boolean> }): {
  style?: ViewStyle;
  trackClass?: string;
  trackStyle?: ViewStyle;
  thumbClass?: string;
  thumbStyle?: ViewStyle;
  fillThumb?: boolean;
  checkerboardColor?: string;
  checkerboardSize?: number;
} {
  if (terminal) return {};
  const alpha = () => !!read(o?.alpha);
  const checker = colorChecker();
  return {
    style: { height: THUMB, justifyContent: "center", paddingHorizontal: THUMB / 2 },
    get trackClass(): string {
      return `rounded-full ${EDGE}${alpha() ? " bg-background" : ""}`;
    },
    trackStyle: { height: TRACK },
    thumbClass,
    thumbStyle,
    fillThumb: true,
    get checkerboardColor(): string | undefined {
      return alpha() ? checker.checkerboardColor : undefined;
    },
    get checkerboardSize(): number | undefined {
      return alpha() ? checker.checkerboardSize : undefined;
    },
  };
}

export function ColorArea(props: ColorAreaProps) {
  const [, rest] = split(props, [
    "class",
    "classList",
    "style",
    "panelStyle",
    "thumbClass",
    "thumbStyle",
    "fillThumb",
  ]);
  const look = colorAreaLook();
  return (
    <BaseColorArea
      {...rest}
      class={props.class}
      classList={props.classList}
      style={[look.style, props.style ?? null]}
      panelStyle={[look.panelStyle, props.panelStyle ?? null]}
      thumbClass={joinClass(look.thumbClass, props.thumbClass)}
      thumbStyle={[look.thumbStyle, props.thumbStyle ?? null]}
      fillThumb={props.fillThumb ?? look.fillThumb}
    />
  );
}

/**
 * A slider of one channel (`channel`), wearing this library's look: a round track, half a thumb free at each end, the
 * thumb filled with the color; an alpha slider's track sits on the checkerboard. Every `nsh/base` prop passes
 * through (the look follows `channel`); `class` / `style` go over the look.
 */
export function ColorSlider(props: ColorSliderProps) {
  const [, rest] = split(props, [
    "class",
    "classList",
    "style",
    "trackClass",
    "trackStyle",
    "thumbClass",
    "thumbStyle",
    "fillThumb",
    "checkerboardColor",
    "checkerboardSize",
  ]);
  const look = colorSliderLook({ alpha: () => props.channel === "alpha" });
  return (
    <BaseColorSlider
      {...rest}
      class={props.class}
      classList={props.classList}
      style={[look.style, props.style ?? null]}
      trackClass={joinClass(look.trackClass, props.trackClass)}
      trackStyle={[look.trackStyle, props.trackStyle ?? null]}
      thumbClass={joinClass(look.thumbClass, props.thumbClass)}
      thumbStyle={[look.thumbStyle, props.thumbStyle ?? null]}
      fillThumb={props.fillThumb ?? look.fillThumb}
      checkerboardColor={
        props.checkerboardColor === undefined ? look.checkerboardColor : props.checkerboardColor
      }
      checkerboardSize={props.checkerboardSize ?? look.checkerboardSize}
    />
  );
}
