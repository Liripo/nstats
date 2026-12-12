import * as THREE from 'three';
import { canvas, enter, lerp, panel, phase, surface, travel } from './studio.js';

function label(ctx, text, x, y, size, color = '#fcfbfa', weight = 500) {
  ctx.fillStyle = color;
  ctx.font = weight + ' ' + size + 'px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText(text, x, y);
}

function meter(ctx, tick) {
  const glass = ctx.createLinearGradient(80, 0, 820, 340);
  glass.addColorStop(0, '#333a3b');
  glass.addColorStop(.56, '#232729');
  glass.addColorStop(1, '#192627');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, 1020, 188);
  const [up, down, cpu, ram] = [
    ['48.82 KB/s','3.29 KB/s',8,52], ['1.18 MB/s','4.56 MB/s',27,59], ['1.22 MB/s','4.63 MB/s',27,59],
  ][tick];
  label(ctx, '↑', 37, 78, 52, '#9cdeff');
  label(ctx, '↓', 37, 147, 52, '#9cdeff');
  label(ctx, up, 92, 77, 44, '#ff9286');
  label(ctx, down, 92, 145, 44, '#68db9a');
  label(ctx, 'CPU:', 370, 77, 44);
  label(ctx, '内存:', 370, 145, 42);
  label(ctx, cpu + '%', 490, 77, 44);
  label(ctx, ram + '%', 490, 145, 44);
  ctx.fillStyle = '#ffffff33';
  ctx.fillRect(630, 36, 2, 116);
  ctx.strokeStyle = '#f6f7f8';
  ctx.lineWidth = 5;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.stroke(new Path2D('M670 102l16-16 16 16 M740 84q24-22 48 0 M749 94q15-13 30 0 M759 105q5-5 10 0'));
  ctx.stroke(new Path2D('M820 87h9l12-12v38l-12-12h-9Z M852 85q8 9 0 18 M861 76q16 18 0 36'));
  label(ctx, '10:24', 901, 105, 35);
}

// The CPU quick view, with the scroll area showing the first chart.
function quickView(overview, quick) {
  const ctx = canvas(438, 460, 2);
  ctx.fillStyle = '#292824';
  ctx.fillRect(0, 0, 438, 460);
  label(ctx, 'CPU', 21, 42, 24, '#fff', 650);
  label(ctx, '↗  打开主界面', 294, 40, 17, '#c5c3b9');
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  function arc(start, length, color) {
    ctx.beginPath();
    ctx.arc(96, 150, 64, (2 * start - .5) * Math.PI, (2 * (start + length) - .5) * Math.PI);
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  arc(0, 1, '#494e56');
  arc(.08, .185, '#58acff');
  arc(0, .08, '#ff676d');
  label(ctx, '27%', 65, 160, 29, '#fff', 700);
  ['逻辑核心', '频率', '运行时间'].forEach((name, i) => {
    label(ctx, name, 207, 85 + 56*i, 15, '#c5c3b9');
    label(ctx, ['12','3.24 GHz','2 天 6 小时'][i], 207, 111 + 56*i, 19, '#fff', 600);
  });
  ctx.drawImage(overview, 285, 295, 324, 130, 20, 239, 398, 160);
  ctx.filter = 'invert(1) brightness(1.05)';
  ctx.drawImage(quick, 0, 757, 438, 56, 0, 411, 438, 56);
  return panel(ctx.canvas, 613, 644, 32, 32, 5).piece;
}

export function pointer(parent) {
  const ctx = canvas(80, 96, 2);
  const path = new Path2D('M14 12L17 69L32 54L44 80L56 74L43 50L65 49Z');
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#11161a';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = '#0007';
  ctx.shadowBlur = 10;
  ctx.stroke(path);
  ctx.fill(path);
  const cursor = surface(parent, ctx.canvas, 80, 96);
  return (x, y, scale, alpha) => {
    cursor.position.set(x + 26 * scale, y - 36 * scale, 14);
    cursor.scale.setScalar(scale);
    cursor.material.opacity = alpha;
    cursor.visible = alpha > 0;
  };
}

export function makeTray(overview, quick) {
  const group = new THREE.Group();
  const ctx = canvas(1020, 188, 2);
  const bar = panel(ctx.canvas, 1020, 188, 35, 60, 7);
  const popup = quickView(overview, quick);
  group.add(bar.piece, popup);
  const cursor = pointer(bar.piece);
  let previous;
  return (t, layer) => {
    if (t < 1.43 || t >= 3.97) return;
    const tick = t < 2.17 ? 0 : t < 3.17 ? 1 : 2;
    if (tick !== previous) {
      meter(ctx, tick);
      bar.map.needsUpdate = true;
      previous = tick;
    }
    const appear = 1 - enter(t, 1.54, 2.38);
    const depart = travel(t, 3.12, 4.24);
    const open = travel(t, 1.99, 2.78);
    const press = travel(t, 2.06, 2.18) - enter(t, 2.18, 2.34);
    group.rotation.set(-.12 + .08*open, -.60 + .22*(t-1.9) - .76*appear + .87*depart, .04 - .03*open);
    group.position.set(340 + 90*appear, 15 - 90*appear - 180*depart, -120 - 450*appear - 520*depart);
    bar.piece.position.set(0, -350*open, 65 - 16*press);
    const move = enter(t, 1.71, 2.23);
    cursor(lerp(290, 50, move), lerp(-200, 9, move), .91 - .15*press, phase(t,1.74,1.95)*(1-phase(t,2.34,2.63)));
    popup.visible = open > .01;
    popup.rotation.x = -1.49 * (1 - open);
    popup.position.set(-76, 129 * open, -20 + 322 * Math.sin(popup.rotation.x));
    popup.scale.setScalar(.9 + .1 * open);
    layer(group, phase(t,1.56,1.70) * (1-phase(t,3.56,3.74)));
  };
}
