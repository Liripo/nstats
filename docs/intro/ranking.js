const rows = [
  ['Code', '6.2%', '1.6 GiB'],
  ['node', '5.1%', '810 MiB'],
  ['msedge', '3.6%', '1.2 GiB'],
  ['explorer', '1.4%', '393 MiB'],
  ['dwm', '0.9%', '131 MiB'],
  ['OneDrive', '0.7%', '185 MiB'],
  ['SearchHost', '0.6%', '240 MiB'],
  ['Terminal', '0.4%', '153 MiB'],
];
const memoryOrder = [0, 2, 1, 3, 6, 5, 7];
const bright = '#faf9f5', dim = '#c5c3b9';
const tint = t => `rgb(${197 + 53 * t}, ${195 + 54 * t}, ${185 + 60 * t})`;

export function paintRanking(ctx, mix) {
  ctx.save();
  ctx.fillStyle = '#292824';
  ctx.fillRect(0, 0, 364, 387);
  ctx.textBaseline = 'alphabetic';
  function label(text, x, y, color, align = 'left', size = 15, weight = 400) {
    ctx.font = `${weight} ${size}px 'Segoe UI', 'Microsoft YaHei', sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  }

  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 1.65;
  ctx.strokeStyle = dim;
  ctx.stroke(new Path2D('M21.5 35.5H27L30 27L34 41L37 33.5H41'));
  ctx.strokeStyle = '#aaa89d';
  ctx.lineWidth = 1.5;
  ctx.stroke(new Path2D('M331.5 29L336.5 34L331.5 39'));
  label('进程排行', 52.5, 42, bright, 'left', 20, 700);

  ctx.fillStyle = '#373630';
  ctx.beginPath();
  ctx.roundRect(20 + 63 * mix, 62, 57, 40, 20);
  ctx.fill();
  const cpu = tint(1 - mix), ram = tint(mix);
  const cpuWeight = mix < .5 ? 600 : 400, ramWeight = mix < .5 ? 400 : 600;
  label('CPU', 48, 89, cpu, 'center', 16.25, cpuWeight);
  label('内存', 111.5, 89, ram, 'center', 16.25, ramWeight);
  label('进程名称', 20, 128, dim);
  label('CPU', 245.5, 128, dim, 'right');
  label('内存', 344, 128, dim, 'right');

  memoryOrder.forEach((next, i) => {
    ctx.fillStyle = '#44433d';
    ctx.fillRect(20, 141 + i * 33.6, 324, 1.25);
    const phase = Math.max(0, Math.min(1, (mix - (i < 4 ? .05 : .35)) / .6));
    const [name, usage, size] = rows[phase < .5 ? i : next];
    const shift = i === next ? 0 : (phase < .5 ? phase : phase - 1) * 2;
    const y = 162.5 + 33.6 * i - 6 * shift;
    ctx.globalAlpha = 1 - shift * shift;
    label(name, 20, y + .5, bright, 'left', 16.25);
    label(usage, 245.5, y, cpu, 'right', 15, cpuWeight);
    label(size, 344, y, ram, 'right', 15, ramWeight);
    ctx.globalAlpha = 1;
  });
  ctx.restore();
}
