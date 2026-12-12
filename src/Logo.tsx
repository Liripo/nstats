import { Animated, Canvas, Image, Path2D, View, computed, createAnimatedValue, effect, reduceMotion } from "nsh";
import { currentWindow } from "nsh/desktop";
import logo from "../assets/logo.svg";

export function Logo(props: { live: boolean; size?: number }) {
  const size = props.size ?? 30;
  const window = currentWindow();
  const active = computed(() => props.live && !reduceMotion() && window.state()?.visible);
  return (
    <View style={{ width: size, height: size }}>
      <Image src={logo} style={{ width: size, height: size }} />
      {active() && <Highlight size={size} />}
    </View>
  );
}

function Highlight(props: { size: number }) {
  // In the SVG's 100-unit view box the line spans 158 units, plus a 36-unit tail.
  const offset = createAnimatedValue(1);
  const path = new Path2D("M17 71H26L36 28L64 72L74 29H83");
  effect(() => {
    const sweep = Animated.loop(Animated.sequence([
      Animated.timing(offset, { toValue: -195, duration: 1500, easing: "linear", frameRate: 30 }),
      Animated.delay(3500),
    ]));
    void sweep.start();
    return () => sweep.stop();
  });

  return (
    <Canvas testID="logo-highlight" style={{ position: "absolute", left: 0, top: 0, width: props.size, height: props.size }}
      draw={ctx => {
        ctx.scale(props.size / 100, props.size / 100);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = 11;
        // Overlapping dashes fade out behind the leading edge. NSH moves them natively.
        for (let length = 36; length > 0; length -= 3) {
          ctx.setLineDash([length, 220]);
          ctx.lineDashOffset = offset.add(length);
          ctx.strokeStyle = length === 3 ? "#F8FFEAA0" : "#ECFFD91D";
          ctx.stroke(path);
        }
      }} />
  );
}
