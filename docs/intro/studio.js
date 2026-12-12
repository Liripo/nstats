import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const lerp = THREE.MathUtils.lerp;
export const phase = (t, a, b) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);

// Invert the time coordinate of a cubic Bézier with two control points.
function curve(x, x1, y1, x2, y2) {
  if (x === 0 || x === 1) return x;
  const at = (u, a, b) => 3 * u * (1 - u) * ((1 - u) * a + u * b) + u ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; ++i) {
    const u = (lo + hi) / 2;
    if (at(u, x1, x2) < x) lo = u;
    else hi = u;
  }
  return at((lo + hi) / 2, y1, y2);
}
export const travel = (t, a, b) => curve(phase(t, a, b), 0.77, 0, 0.175, 1);
export const enter = (t, a, b) => curve(phase(t, a, b), 0.23, 1, 0.32, 1);

export function canvas(w, h, scale = 1) {
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  return ctx;
}

function roundedRect(w, h, r) {
  const shape = new THREE.Shape();
  shape.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2);
  shape.absarc(r - w / 2, h / 2 - r, r, Math.PI / 2, Math.PI);
  shape.absarc(r - w / 2, r - h / 2, r, Math.PI, Math.PI * 1.5);
  shape.absarc(w / 2 - r, r - h / 2, r, Math.PI * 1.5, 2 * Math.PI);
  shape.closePath();
  return shape;
}

// Local +Z faces the viewer. Put the graphic on z = 0 and extrude away from it.
export function surface(parent, image, w, h, r = 0) {
  const geo = r ? new THREE.ShapeGeometry(roundedRect(w, h, r), 24) : new THREE.PlaneGeometry(w, h);
  const { position, uv } = geo.attributes;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, 0.5 + position.getX(i) / w, 0.5 + position.getY(i) / h);
  }
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, transparent: !r, depthWrite: !!r }));
  parent.add(mesh);
  return mesh;
}

// Model the long softboxes reflected in the machined bevels in view space.
function finish(style) {
  return new THREE.ShaderMaterial({
    defines: { [style]: 1 },
    vertexShader: `
      varying vec3 n, v, p;
      void main() {
        vec4 pos = modelViewMatrix * vec4(position, 1.);
        v = -pos.xyz;
        p = position;
        n = normalMatrix * normal;
        gl_Position = projectionMatrix * pos;
      }`,
    fragmentShader: `
      varying vec3 n, v, p;
      float strip(float v, float width) { return exp(-v*v / (width*width)); }
      void main() {
        vec3 N = normalize(n), V = normalize(v);
        vec3 R = reflect(-V,N);
        float fresnel = pow(1. - clamp(dot(N,V),0.,1.), 3.);
        float soft = strip(R.x*.58 + R.y*.80 - .63, .36);
        float key = strip(R.y + .34*R.x - .64, .085);
        float edge = strip(R.x - .27*R.y + .87, .05);
        float bounce = strip(R.y + R.x*.25 + .80, .16);
        vec3 mint = vec3(.45, 1., .82);
        vec3 shine = vec3(.90,.96,1.) * (key*.83 + soft*.44)
                    + mint*(edge*.95 + bounce*.50);
        #if defined(MARK)
          float d = clamp(.5 + (p.x*.82+p.y*.52)/460.,0.,1.);
          vec3 color = mix(vec3(.74,.99,.44), vec3(.22,.96,.64), d);
          color *= .57 + .43*max(N.z,0.) + .13*N.y;
          color += shine*.34 + .12*fresnel + .14*strip(R.x+.3*R.y+.25,.18);
        #elif defined(GLASS)
          vec3 color = vec3(.024,.033,.042) + shine*.097 + vec3(.18,.22,.21)*fresnel;
          color += vec3(.053,.062,.07)*smoothstep(.3,.82, R.y-.54*R.x);
        #else
          vec3 color = vec3(.085,.112,.12) + shine*.70 + .28*fresnel + max(0.,N.y)*.07;
        #endif
        gl_FragColor = vec4(color,1.);
      }`,
  });
}

function extrude(parent, shape, depth, bevel, style, z) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 8, curveSegments: 24,
  });
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const smooth = mergeVertices(geo);
  smooth.computeVertexNormals();
  const part = new THREE.Mesh(smooth, finish(style));
  part.position.z = z - depth + bevel;
  parent.add(part);
}

function shell(parent, w, h, radius, depth, bevel, style, front) {
  extrude(parent, roundedRect(w - 2 * bevel, h - 2 * bevel, radius - bevel), depth, bevel, style, front);
}

export function panel(image, w, h, r, depth, rim) {
  const piece = new THREE.Group();
  shell(piece, w + rim * 2, h + rim * 2, r + rim, depth, rim, 'METAL', -0.4);
  const face = surface(piece, image, w, h, r);
  return { piece, map: face.material.map };
}

export function shadow(parent, w, h, r, blur, opacity) {
  const pad = blur * 2;
  const ctx = canvas(w + 2 * pad, h + 2 * pad);
  ctx.filter = 'blur(' + blur + 'px)';
  ctx.fillStyle = 'black';
  ctx.beginPath();
  ctx.roundRect(pad, pad, w, h, r);
  ctx.fill();
  const mesh = surface(parent, ctx.canvas, ctx.canvas.width, ctx.canvas.height);
  mesh.material.opacity = opacity;
  return mesh;
}

// The monitor trace from assets/logo.svg. Expand the stroke into a closed solid.
export function makeIcon() {
  const icon = new THREE.Group();
  shell(icon, 626, 626, 153, 112, 21, 'METAL', -6);
  shell(icon, 623, 623, 151, 42, 13, 'GLASS', 0);
  shell(icon, 606, 606, 144, 16, 7, 'GLASS', 6);
  const glow = canvas(620, 620);
  glow.scale(6.2, 6.2);
  glow.lineWidth = 11.2;
  glow.lineJoin = glow.lineCap = 'round';
  const logo = new Path2D('M17 71H26L36 28L64 72L74 29H83');
  for (const [blur, color] of [[45, '#42ff8950'], [14, '#66ff912e']]) {
    glow.filter = 'blur(' + blur + 'px)';
    glow.strokeStyle = color;
    glow.stroke(logo);
  }
  surface(icon, glow.canvas, 620, 620).position.z = 6.2;
  const path = new THREE.Shape();
  const points = [[17, 71], [26, 71], [36, 28], [64, 72], [74, 29], [83, 29]]
    .map(([x,y]) => new THREE.Vector2((x - 50) * 6.2, (50 - y) * 6.2));
  const r = 28;
  for (const line of [points, [...points].reverse()]) {
    let angle = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      let next = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
      if (next - angle < -Math.PI) next += Math.PI * 2;
      if (next - angle > Math.PI) next -= Math.PI * 2;
      if (i === 1) path.absarc(a.x, a.y, r, next + Math.PI, next, true);
      else if (next < angle) path.absarc(a.x, a.y, r, angle, next, true);
      else {
        const offset = r / Math.cos((next - angle) / 2);
        const m = (angle + next) / 2;
        path.lineTo(a.x + Math.cos(m) * offset, a.y + Math.sin(m) * offset);
      }
      angle = next;
    }
  }
  path.closePath();
  extrude(icon, path, 42, 6.7, 'MARK', 46);
  return icon;
}
