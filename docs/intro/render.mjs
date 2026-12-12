// Run in docs/intro with Node 20+, Chrome (or CHROME_BIN), and FFmpeg on PATH.
// npm ci && npm run render   — rebuild the MP4 and looping WebP
// node render.mjs --width 1280 --preview 0,2.9,5.2,7.8   — stills in target/intro-render
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const work = join(root, 'target/intro-render');
const { values } = parseArgs({ options: {
  width: { type: 'string', default: '1920' },
  fps: { type: 'string', default: '60' },
  preview: { type: 'string' },
} });
const width = Number(values.width), height = width * 9 / 16, fps = Number(values.fps);
if (!(width > 0 && width % 32 === 0 && fps > 0 && Number.isInteger(fps))) {
  throw new Error('Use a positive multiple of 32 for width and a positive integer for fps.');
}
await mkdir(work, { recursive: true });

// Serve modules and textures in memory. The renderer never needs a listening port.
const html = `<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{
  "three":"/node_modules/three/build/three.module.js",
  "three/addons/":"/node_modules/three/examples/jsm/"
}}</script>`;
const browser = await chromium.launch({
  ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }),
  args: ['--enable-gpu'],
});
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://localhost') return route.abort();
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
    if (/^\/(docs|assets)\/[\w.-]+\.png$/.test(pathname)) {
      return route.fulfill({ path: join(root, pathname) });
    }
    if (/^\/(node_modules\/three\/[\w./-]+|[\w.-]+)\.js$/.test(pathname)) {
      return route.fulfill({ path: join(here, pathname), contentType: 'text/javascript' });
    }
    return route.abort();
  });
  await page.goto('http://localhost/');
  const renderer = await page.evaluate(async ([w, h]) => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) throw new Error('WebGL 2 is unavailable');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const { createIntro } = await import('./scene.js');
    window.draw = await createIntro(w, h);
    return name;
  }, [width, height]);
  console.log(renderer);

  async function frame(t) {
    const png = await page.evaluate(time => window.draw(time).toDataURL('image/png').split(',')[1], t);
    return Buffer.from(png, 'base64');
  }
  if (values.preview !== undefined) {
    for (const t of values.preview.split(',').map(Number)) {
      if (!(t >= 0 && t <= 10)) throw new Error('Preview times must be in [0, 10].');
      const name = join(work, `frame-${t}.png`);
      await writeFile(name, await frame(t));
      console.log(name);
    }
  } else {
    const output = join(work, 'nstats-intro.partial.mp4');
    const ffmpeg = spawn('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps),
      '-c:v', 'png', '-i', 'pipe:0', '-an', '-vf', 'scale=out_color_matrix=bt709:out_range=tv',
      '-c:v', 'libx264', '-crf', '15', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', output,
    ], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
    async function* frames() {
      for (let i = 0; i < fps * 10; i++) {
        yield await frame(i / fps);
        if ((i + 1) % fps === 0) console.log(`${(i + 1) / fps} / 10 s`);
      }
    }
    const [[code]] = await Promise.all([once(ffmpeg, 'close'), pipeline(frames(), ffmpeg.stdin)]);
    if (code !== 0) throw new Error(`FFmpeg exited with code ${code}`);
    await rename(output, join(root, 'docs/nstats-intro.mp4'));
  }
} finally {
  await browser.close();
}
