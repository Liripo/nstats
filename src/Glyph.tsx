import { Canvas, type CanvasRenderingContext2D } from "nsh";

export type GlyphName = "language" | "appearance" | "font" | "power" | "taskbar" | "pulse" | "cpu" | "ram" | "disk" | "net" | "gpu" | "clock" | "settings" | "play" | "pause" | "expand" | "combo" | "right" | "up" | "down" | "refresh" | "download" | "search" | "close" | "expand-sidebar" | "collapse-sidebar";

function drawGlyph(ctx: CanvasRenderingContext2D, name: GlyphName) {
  ctx.beginPath();
  switch (name) {
    case "language":
      ctx.arc(8, 8, 6.5, 0, Math.PI * 2);
      ctx.moveTo(1.5, 8);
      ctx.lineTo(14.5, 8);
      ctx.moveTo(8, 1.5);
      ctx.bezierCurveTo(4, 5, 4, 11, 8, 14.5);
      ctx.bezierCurveTo(12, 11, 12, 5, 8, 1.5);
      break;
    case "appearance":
      ctx.arc(8, 8, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(8, 8, 6, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      break;
    case "font":
      ctx.moveTo(2.5, 5);
      ctx.lineTo(2.5, 2.5);
      ctx.lineTo(13.5, 2.5);
      ctx.lineTo(13.5, 5);
      ctx.moveTo(8, 2.5);
      ctx.lineTo(8, 13.5);
      ctx.moveTo(5.5, 13.5);
      ctx.lineTo(10.5, 13.5);
      break;
    case "power":
      ctx.arc(8, 8.5, 5.75, -Math.PI / 3, Math.PI * 4 / 3);
      ctx.moveTo(8, 1.5);
      ctx.lineTo(8, 8);
      break;
    case "taskbar":
      ctx.roundRect(1, 2.5, 14, 11, 2);
      ctx.moveTo(1, 10.5);
      ctx.lineTo(15, 10.5);
      break;
    case "combo":
      for (const x of [2.5, 9]) for (const y of [2.5, 9]) ctx.roundRect(x, y, 4.5, 4.5, 1);
      break;
    case "refresh":
      ctx.arc(8, 8, 5.5, 0.08, Math.PI * 1.81);
      ctx.moveTo(12.6, 1.5);
      ctx.lineTo(12.6, 5);
      ctx.lineTo(9.1, 5);
      break;
    case "download":
      ctx.moveTo(8, 1.75);
      ctx.lineTo(8, 10);
      ctx.moveTo(4.75, 6.75);
      ctx.lineTo(8, 10);
      ctx.lineTo(11.25, 6.75);
      ctx.moveTo(2.25, 10.25);
      ctx.lineTo(2.25, 13.5);
      ctx.lineTo(13.75, 13.5);
      ctx.lineTo(13.75, 10.25);
      break;
    case "expand":
      ctx.moveTo(4, 12);
      ctx.lineTo(12, 4);
      ctx.moveTo(5, 4);
      ctx.lineTo(12, 4);
      ctx.lineTo(12, 11);
      break;
    case "right":
      ctx.moveTo(6, 4);
      ctx.lineTo(10, 8);
      ctx.lineTo(6, 12);
      break;
    case "search":
      ctx.arc(7, 7, 4.25, 0, Math.PI * 2);
      ctx.moveTo(10, 10);
      ctx.lineTo(14, 14);
      break;
    case "close":
      ctx.moveTo(4.5, 4.5);
      ctx.lineTo(11.5, 11.5);
      ctx.moveTo(11.5, 4.5);
      ctx.lineTo(4.5, 11.5);
      break;
    case "expand-sidebar":
    case "collapse-sidebar": {
      ctx.roundRect(1.5, 3, 13, 10, 2);
      ctx.moveTo(5.5, 3);
      ctx.lineTo(5.5, 13);
      const expand = name === "expand-sidebar";
      ctx.moveTo(expand ? 8.5 : 11.5, 5.75);
      ctx.lineTo(expand ? 11 : 9, 8);
      ctx.lineTo(expand ? 8.5 : 11.5, 10.25);
      break;
    }
    case "up":
    case "down": {
      const end = name === "up" ? 2 : 14;
      ctx.moveTo(8, 16 - end);
      ctx.lineTo(8, end);
      ctx.moveTo(3.5, 8);
      ctx.lineTo(8, end);
      ctx.lineTo(12.5, 8);
      break;
    }
    case "pulse":
      ctx.moveTo(1, 9);
      ctx.lineTo(4.5, 9);
      ctx.lineTo(7, 3);
      ctx.lineTo(10, 13);
      ctx.lineTo(12.4, 7.5);
      ctx.lineTo(16, 7.5);
      break;
    case "cpu":
      ctx.rect(4, 4, 8, 8);
      ctx.rect(6.7, 6.7, 2.6, 2.6);
      for (const offset of [6, 10]) {
        ctx.moveTo(offset, 2);
        ctx.lineTo(offset, 4);
        ctx.moveTo(offset, 12);
        ctx.lineTo(offset, 14);
        ctx.moveTo(2, offset);
        ctx.lineTo(4, offset);
        ctx.moveTo(12, offset);
        ctx.lineTo(14, offset);
      }
      break;
    case "ram":
      ctx.rect(2, 4.5, 12, 6);
      ctx.rect(4.3, 6.5, 2, 2);
      ctx.rect(9.7, 6.5, 2, 2);
      for (const x of [4, 7, 9, 12]) {
        ctx.moveTo(x, 10.5);
        ctx.lineTo(x, 12.6);
      }
      break;
    case "disk":
      ctx.rect(2.5, 3.5, 11, 9);
      ctx.moveTo(2.5, 9.4);
      ctx.lineTo(13.5, 9.4);
      ctx.moveTo(10.4, 11);
      ctx.lineTo(11.4, 11);
      break;
    case "net":
      ctx.moveTo(5.3, 3.4);
      ctx.lineTo(5.3, 12.5);
      ctx.moveTo(2.8, 6.1);
      ctx.lineTo(5.3, 3.4);
      ctx.lineTo(7.8, 6.1);
      ctx.moveTo(10.7, 3.4);
      ctx.lineTo(10.7, 12.5);
      ctx.moveTo(8.2, 9.8);
      ctx.lineTo(10.7, 12.5);
      ctx.lineTo(13.2, 9.8);
      break;
    case "gpu":
      ctx.rect(2.3, 4, 11.4, 8);
      ctx.moveTo(8.3, 8);
      ctx.arc(6.3, 8, 2, 0, 2 * Math.PI);
      ctx.moveTo(10.6, 7.5);
      ctx.lineTo(12, 7.5);
      ctx.moveTo(1, 4);
      ctx.lineTo(1, 12);
      break;
    case "clock":
      ctx.arc(8, 8, 5.8, 0, 2 * Math.PI);
      ctx.moveTo(8, 4.5);
      ctx.lineTo(8, 8.1);
      ctx.lineTo(10.5, 9.4);
      break;
    case "settings":
      for (const [y, x] of [[4, 5], [8, 10.5], [12, 6.5]]) {
        ctx.moveTo(2.5, y);
        ctx.lineTo(13.5, y);
        ctx.moveTo(x, y - 1.5);
        ctx.lineTo(x, y + 1.5);
      }
      break;
    case "play":
      ctx.moveTo(6, 3.5);
      ctx.lineTo(12, 8);
      ctx.lineTo(6, 12.5);
      ctx.closePath();
      break;
    case "pause":
      ctx.moveTo(6, 4);
      ctx.lineTo(6, 12);
      ctx.moveTo(10, 4);
      ctx.lineTo(10, 12);
      break;
  }
}

export function Glyph(props: { name: GlyphName; tint: string; size?: number }) {
  const size = props.size ?? 16;
  return (
    <Canvas
      style={{ width: size, height: size, flexShrink: 0 }}
      draw={(ctx) => {
        ctx.scale(size / 16, size / 16);
        ctx.lineWidth = 1.15;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.strokeStyle = props.tint;
        ctx.fillStyle = props.tint;
        drawGlyph(ctx, props.name);
        ctx.stroke();
      }}
    />
  );
}
