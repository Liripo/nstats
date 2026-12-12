import * as THREE from 'three';
import { canvas, enter, lerp, panel, phase, shadow, travel } from './studio.js';
import { paintRanking } from './ranking.js';
import { pointer } from './taskbar.js';

// The six modules share coordinates with the 1423 × 964 sample in docs/.
const regions = [
  [265, 100, 364, 386], [649, 100, 365, 386], [1034, 100, 364, 386],
  [265, 506, 364, 387], [649, 506, 365, 387], [1034, 506, 364, 387],
];

export function makeDashboard(image) {
  const backing = canvas(image.width, image.height);
  backing.drawImage(image, 0, 0);
  backing.fillStyle = '#201f1d';
  backing.fillRect(259, 97, 1147, 801);
  const board = panel(backing.canvas, image.width, image.height, 33, 46, 6).piece;
  const cards = regions.map(([x, y, w, h], index) => {
    const ctx = canvas(w, h, index === 5 ? 3 : 1);
    const { piece, map } = panel(ctx.canvas, w, h, 22, 15, 2);
    const shade = shadow(board, w, h, 22, 17, .55);
    if (index !== 5) board.add(piece);
    let previous;
    function update(progress) {
      if (progress === previous) return;
      previous = progress;
      if (index === 5) paintRanking(ctx, progress);
      else {
        ctx.drawImage(image, x, y, w, h, 0, 0, w, h);
        const left = 19 + progress * (w - 38);
        ctx.fillStyle = '#292824';
        ctx.fillRect(left, 230, w - 19 - left, 94);
      }
      map.needsUpdate = true;
    }
    return { piece, shade, update, x: x+w/2-image.width/2, y: image.height/2-y-h/2 };
  });
  const rank = cards[5].piece;
  const cursor = pointer(rank);
  const destination = new THREE.Vector3();
  const angle = new THREE.Quaternion();
  return (t, layer) => {
    if (t < 3.54 || t > 8.96) return;
    const arrival = 1 - enter(t, 3.62, 4.92);
    const zoom = travel(t, 5.61, 6.84);
    const exit = travel(t, 8.18, 9.34);
    const yaw = -.48 + .162 * (t-4.12);
    board.rotation.set(-.105 + .05*(t-4.12), yaw - .52*arrival + .33*zoom, .046*arrival + .015*(5-t));
    board.position.set(282 + 170*arrival - 134*zoom, 0, -63 - 760*arrival - 570*zoom);
    board.scale.setScalar(.825);
    board.updateMatrixWorld(true);
    cards.forEach(({ piece, shade, x, y, update }, i) => {
      const local = t - i * .055;
      const spread = 1 - travel(local, 3.53, 4.96);
      const z = 17 + spread * (320 - (i%3)*56);
      piece.position.set(x + (i%3 - 1)*49*spread, y + (i<3 ? 40 : -40)*spread, z);
      piece.rotation.set(-.06*spread, .15*spread, 0);
      shade.position.set(x+7*spread, y-8-spread*33, .8);
      shade.material.opacity = (.68 - spread*.52) * (i === 5 ? 1-zoom : 1);
      update(i === 5 ? travel(t, 7.03, 7.69) : enter(local, 3.72, 5.46));
    });
    const visible = phase(t,3.63,3.78);
    layer(board, visible * (1-phase(t,5.98,6.56)));

    // Detach the process card in world space so that the close-up is one continuous shot.
    board.localToWorld(rank.position);
    rank.quaternion.premultiply(board.quaternion);
    destination.set(351, 3 + 13*Math.sin((t-6.6)*2), 134 - 245*exit);
    rank.position.lerp(destination, zoom);
    angle.setFromEuler(new THREE.Euler(-.09 + .05*(t-7), -.46 + .16*(t-6.4) + 1.63*exit, .035 - .04*(t-6.75)));
    rank.quaternion.slerp(angle, zoom);
    rank.scale.setScalar(lerp(.825, 2.01, zoom));
    const move = enter(t, 6.51, 7.25);
    const click = travel(t,7.1,7.28) - enter(t,7.28,7.45);
    cursor(lerp(61, -61, move), lerp(26, 105, move), .49-.08*click, phase(t,6.55,6.85)*(1-phase(t,7.48,7.78)));
    layer(rank, visible * (1-phase(t,8.71,8.84)));
  };
}
