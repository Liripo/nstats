import * as THREE from 'three';
import { canvas, enter, makeIcon, phase, travel } from './studio.js';
import { backdrop } from './backdrop.js';
import { makeTray } from './taskbar.js';
import { makeDashboard } from './dashboard.js';

async function load(path) {
  const image = new Image();
  image.src = path;
  await image.decode();
  return image;
}

function captions(ctx, logo, t) {
  const mint = '#9df498';
  const white = '#f5faf9';
  const block = (from, to, paint) => {
    const start = enter(t, from, from + .65);
    const end = travel(t, to - .66, to);
    const opacity = phase(t, from, from + .27) * (1 - phase(t, to - .45, to - .13));
    if (opacity <= 0) return;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(130, 58 * (1 - start) - 42 * end);
    paint();
    ctx.restore();
  };
  const label = (str, x, y, size, weight, color, spacing = 0) => {
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px Georgia, "Noto Serif SC", SimSun, "Songti SC", serif';
    ctx.letterSpacing = spacing + 'px';
    ctx.fillText(str, x, y);
  };
  const hero = () => {
    label('NStats', -6, 515, 179, 400, white, -5);
    label('桌面系统监视器', 0, 632, 64, 600, white, 4);
    label('Windows  ·  macOS', 2, 720, 39, 400, mint, .3);
  };
  block(-1, 1.68, hero);
  block(8.82, 11.68, hero);
  block(1.53, 8.95, () => {
    ctx.drawImage(logo, 0, 331, 68, 68);
    label('NStats', 85, 383, 48, 400, mint, -1);
  });
  const chapter = (from, to, heading, lines) => block(from, to, () => {
    label(heading, -5, 548, 96, 650, white, 1);
    lines.forEach((line, i) => label(line, 0, 645 + i * 64, 41, 500, '#d2dfdf'));
  });
  chapter(1.60, 3.80, '任务栏速览', ['查看实时网速', '点击展开 CPU 详情']);
  chapter(3.67, 6.27, '系统概览', ['CPU、内存和 GPU 占用', '网速与磁盘读写趋势']);
  chapter(6.21, 8.92, '进程排行', ['按 CPU 或内存排序', '找出占用最高的进程']);
}

export async function createIntro(width, height) {
  const [logo, overview, quick] = await Promise.all([
    load('/assets/app.png'), load('/docs/overview-dark.png'), load('/docs/cpu-quick-view.png'),
  ]);
  const ctx = canvas(1920, 1080, width / 1920);
  ctx.imageSmoothingQuality = 'high';
  const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  gl.setSize(width * 1.5, height * 1.5, false);
  const camera = new THREE.PerspectiveCamera(2 * Math.atan(540 / 2400) * 180 / Math.PI, 16/9, 10, 7000);
  camera.position.z = 2400;
  const sky = backdrop();
  const icon = makeIcon();
  const tray = makeTray(overview, quick);
  const dashboard = makeDashboard(overview);
  function layer(object, opacity = 1) {
    if (opacity <= 0) return;
    gl.render(object, camera);
    ctx.globalAlpha = opacity;
    ctx.drawImage(gl.domElement, 0, 0, 1920, 1080);
    ctx.globalAlpha = 1;
  }

  return (seconds) => {
    const t = seconds % 10;
    sky.material.uniforms.time.value = t;
    layer(sky);
    const u = t > 5 ? t - 10 : t;
    if (u > -1.32 && u < 1.76) {
      const arrival = 1 - enter(u, -1.31, -.34);
      const exit = travel(u, .91, 2.05);
      icon.rotation.set(-.22 + .095 * u, -.57 + .195 * u - 1.61 * arrival + 1.82 * exit, .105 - .048 * u);
      icon.position.set(385, 22 * Math.sin(u*1.65), 30 - 140 * arrival - 300 * exit);
      layer(icon, phase(u, -1.23, -1.12) * (1 - phase(u, 1.52, 1.64)));
    }
    tray(t, layer);
    dashboard(t, layer);
    captions(ctx, logo, t);
    return ctx.canvas;
  };
}
