// The 3D view: tiles, layout, camera, and animations. It follows the public events of the room and never decides anything.
import { Post } from '../golf/render/post.js';
import { mat } from '../golf/render/gl.js';
import { Batch, box, boxUV } from '../golf/render/geo.js';
import { THREE, Hut, skin } from './scene.js';
import { sheetUrl } from './faces.js';
import { TD, TH, TW, Tiles, tileGeometry, tileMaterials } from './tiles.js';

const MARK = 118; // place in the wall of the tile that shows the joker (competitive mode). Only for the picture.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const PI = Math.PI;
// Directions of a tile. UP: lies with the face up. DOWN: lies with the face down. The others stand with the face to their player.
const UP = Q(-PI / 2, 0, 0), DOWN = Q(PI / 2, 0, 0), STAND = [Q(0, 0, 0), Q(0, PI / 2, 0), Q(0, PI, 0), Q(0, -PI / 2, 0)], HELD = Q(-0.13, 0, 0), HIDDEN = Q(0, PI, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (u) => u * u * (3 - 2 * u), out = (u) => 1 - (1 - u) ** 3, slam = (u) => u ** 2.6;
// dpr: sharpness of the own tiles. scene: sharpness of the table behind them. The other values are for the post-processing of Golf Rusuh.
export const QUALITY = {
  high: { dpr: 3, scene: 2, shadow: 2048, msaa: 4, bloomLevels: 6, rays: true }, medium: { dpr: 2, scene: 1.5, shadow: 1024, msaa: 4, bloomLevels: 5, rays: true }, low: { dpr: 1.5, scene: 1, shadow: 512, msaa: 0, bloomLevels: 4, rays: false }
};
// Colors of the picture. In the game there is no blur, so all tiles stay sharp.
const LOOK = { exposure: 1.02, bloom: 0.16, contrast: 0.34, saturation: 1.16, tilt: 0, focus: 0.5, vignette: 0.62, grain: 0, rays: 0, shadowTint: [0.88, 0.97, 1.14], lightTint: [1.04, 1, 0.94] };
const LOOKS = { play: LOOK, home: { ...LOOK, exposure: 1.12, bloom: 0.24, contrast: 0.42, vignette: 0.8, rays: 0.2, rayThreshold: 0.9 } };
const LEVELS = ['low', 'medium', 'high'];
// Objects for the work of each frame, so that it makes no garbage.
const M1 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), V1 = V(0, 0, 0), S1 = V(1, 1, 1), AXIS_Y = V(0, 1, 0), CAM = { p: V(0, 0, 0) }, NONE = new Set(), FRONT = new THREE.Quaternion();

// ---------- Effects: sparks, petals, dust, rings, and light. One draw call for all of them. The shader moves them. ----------

const SPARK = 0, PETAL = 1, DUST = 2, RING = 3, RAYS = 4, POOL = 5; // the last three are flat: they lie on the table, or face the eye (front)
const GOLD = ['#ffc23d', '#ffe9a6', '#ff9a2e'], SILVER = ['#9cc8ff', '#e8f3ff'];
// Strength and colors of the sets, and colors of the flowers (34-41)
const SETS = { chow: [0.22, ['#6dffb0', '#d6ffe6']], pong: [0.42, ['#ff8a4a', '#ffd9b0']], kong: [0.8, GOLD] };
const PETALS = [['#ffffff', '#ffe9a8'], ['#ff5d73', '#d61f3c'], ['#ffd6e4', '#ffc531'], ['#c784ee', '#8a3fc0'], ['#8fc4ff', '#4b83c9'], ['#ffcf3a', '#f07c1d'], ['#a8d24a', '#5e8f1a'], ['#ff6b5e', '#ffd23f', '#3c86e0', '#34b36b']];
class Fx extends THREE.Mesh {
  constructor(n, front) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const a = ['aO', 'aV', 'aC', 'aK'].map((k) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; });
    super(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uNow: { value: 0 } },
      // aO: place, start. aV: speed, life. aC: color, size. aK: kind, turn per second, gravity, random number
      vertexShader: /* glsl */`attribute vec4 aO, aV, aC, aK; uniform float uNow; varying vec4 vC; varying vec4 vK;
        void main() {
          float t = uNow - aO.w, u = t / aV.w, k = aK.x, s = aC.w; vec3 c = aO.xyz; vec2 d = position.xy; vC = vec4(aC.rgb, u); vK = vec4(position.xy, k, aK.w); vec4 p;
          if (k < 2.5) {
            float slow = exp(-1.7 * t); c += aV.xyz * (1.0 - slow) / 1.7; c.y -= aK.z * t * t * 0.5;
            if (k > 0.5 && k < 1.5) { c.x += sin(t * 2.3 + aK.w * 6.0) * 0.4 * min(t, 1.0); c.z += cos(t * 1.9 + aK.w * 9.0) * 0.3 * min(t, 1.0); }
            p = viewMatrix * vec4(c, 1.0);
            if (k < 0.5) { vec2 w = (viewMatrix * vec4(aV.xyz * slow - vec3(0.0, aK.z * t, 0.0), 0.0)).xy; float l = length(w); vec2 e = l > 0.01 ? w / l : vec2(1.0, 0.0); d.x *= 1.0 + min(l * ${front ? '1.1' : '0.22'}, 3.5); d = mat2(e, vec2(-e.y, e.x)) * d; s *= 1.0 - u * u; }
            else if (k < 1.5) { float a = aK.w * 6.3 + aK.y * t, f = cos(t * 3.4 + aK.w * 20.0); vC.rgb *= 0.75 + 0.45 * abs(f); d.x *= 0.3 + 0.7 * abs(f); d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d; s *= smoothstep(0.0, 0.08, u); }
            else s *= 0.35 + 0.65 * sqrt(max(u, 0.0));
            p.xy += d * s;
          } else {
            float a = aK.w + aK.y * t; if (k < 3.5) s *= 1.0 - pow(1.0 - clamp(u, 0.0, 1.0), 3.0); else if (k < 4.5) { s *= smoothstep(-0.05, 0.16, u); d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d; }
            p = ${front ? 'viewMatrix * vec4(c, 1.0) + vec4(d * s, 0.0, 0.0)' : 'viewMatrix * vec4(c + vec3(d.x, 0.0, -d.y) * s, 1.0)'};
          }
          gl_Position = t < 0.0 || u > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */`varying vec4 vC; varying vec4 vK;
        void main() {
          vec2 q = vK.xy; float r = length(q), k = vK.z, u = vC.a, left = 1.0 - u, a = 0.0, solid = 0.0; vec3 c = vC.rgb;
          if (k < 0.5) { a = pow(max(1.0 - r, 0.0), 1.8) * min(1.0, left * 2.0); c += dot(c, vec3(0.33)) * smoothstep(0.45, 0.0, r); }
          else if (k < 1.5) { float w = 0.78 * sqrt(max(1.0 - q.y * q.y, 0.0)) * (0.72 + 0.30 * q.y) - 0.30 * smoothstep(0.72, 1.0, q.y) * smoothstep(0.30, 0.0, abs(q.x)); a = smoothstep(0.0, 0.10, w - abs(q.x)) * smoothstep(1.0, 0.75, u); c *= 0.80 + 0.28 * q.y - 0.22 * smoothstep(0.10, 0.0, abs(q.x)); solid = 1.0; }
          else if (k < 2.5) { a = pow(max(1.0 - r, 0.0), 1.5) * 0.42 * left; solid = 1.0; }
          else if (k < 3.5) { float w = mix(0.20, 0.05, sqrt(u)); a = smoothstep(1.0, 1.0 - w * 0.4, r) * smoothstep(1.0 - w * 2.0, 1.0 - w * 0.4, r) * left * left; }
          else if (k < 4.5) { float an = atan(q.y, q.x), f = 0.5 + 0.5 * sin(an * 17.0 + vK.w), g = 0.5 + 0.5 * sin(an * 10.0 - vK.w * 2.0); a = pow(f * 0.6 + g * 0.4, 3.2) * smoothstep(0.0, 0.16, r) * pow(max(1.0 - r, 0.0), 1.15) * smoothstep(1.0, 0.65, u); }
          else a = pow(max(1.0 - r, 0.0), 1.7) * smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.45, u);
          gl_FragColor = vec4(c * a, a * solid);
          #include <colorspace_fragment>
        }` }));
    Object.assign(this, { a, n, i: 0, most: 0, now: 0, end: 0, share: 1, frustumCulled: false, visible: false, renderOrder: 960 }); this.color = new THREE.Color();
  }
  /** Start n pieces at a point. push: speed away from the point. up: speed to the top. area: size of the place where they start. share: fewer pieces on a slow phone. */
  add(at, kind, colors, { n = 1, size = 0.3, push = 0, up = 0, fall = 0, life = 0.8, bright = 1, turn = 0, delay = 0, area = 0, dir = null, ball = false } = {}) {
    if (!this.visible) { this.now = this.i = this.most = 0; this.end = 0; this.visible = true; } // nothing lives: start the time again, so it stays exact
    const [o, v, c, k] = this.a, many = n > 4 ? Math.ceil(n * this.share) : n, r = Math.random;
    for (let j = 0; j < many; j++) {
      const i = this.i, a = r() * PI * 2, y = ball ? r() * 2 - 1 : 0, w = Math.sqrt(1 - y * y) * push * (0.35 + r() * 0.8), one = n > 1 ? 0.6 + r() * 0.7 : 1, sec = n > 1 ? life * (0.65 + r() * 0.5) : life; this.i = (i + 1) % this.n; this.most = Math.max(this.most, i + 1);
      o.setXYZW(i, at.x + (r() - 0.5) * area, at.y * (area ? 0.3 + r() * 0.8 : 1), at.z + (r() - 0.5) * area, this.now + delay * (n > 1 ? 0.8 + r() * 0.4 : 1));
      v.setXYZW(i, Math.cos(a) * w + (dir ? dir.x : 0), y * push + up * (0.45 + r() * 0.75) + (dir ? dir.y : 0), Math.sin(a) * w + (dir ? dir.z : 0), sec);
      this.color.set(colors[Math.floor(r() * colors.length)]); c.setXYZW(i, this.color.r * bright, this.color.g * bright, this.color.b * bright, size * one); k.setXYZW(i, kind, turn * (kind === PETAL ? r() * 2 - 1 : 1), fall, r());
      this.end = Math.max(this.end, this.now + delay * 1.2 + sec);
    }
    for (const b of this.a) b.needsUpdate = true;
    this.geometry.instanceCount = this.most;
  }
  update(dt) { if (!this.visible) return; this.now += dt; this.material.uniforms.uNow.value = this.now; if (this.now > this.end) this.visible = false; }
  clear() { this.visible = false; }
}

// ---------- Layout: where every tile lies. Seats are relative: 0 me, 1 right, 2 opposite, 3 left ----------

const PX = 1.05, PZ = 1.42, RACK = 0.8, SET = 0.88; // distance of discards, and the scale of the racks and the sets
// Columns and rows of the discards in front of the player, and of the discards at the sides. Pairs of wall tiles on the long and short sides, and their scale.
// The last number: scale of the marker tile in the middle of the table (competitive mode).
const SHAPES = { wide: [[12, 2], [5, 5], [30, 6], 0.8, 1.05], tall: [[8, 3], [3, 7], [11, 25], 0.8, 1.35], short: [[9, 3], [4, 5], [14, 22], 0.7, 0.92] };
class Layout {
  constructor(shape) {
    const wide = shape === 'wide'; this.shape = shape; this.wide = wide;
    [this.mid, this.side, this.walls, this.wallScale, this.markScale] = SHAPES[shape];
    const hs = this.side[1] * PZ, hm = this.mid[1] * PZ, wm = this.mid[0] * PX, ws = this.side[0] * PX;
    this.midZ = wide ? 0.9 : hs / 2 + 0.15; // edge of the own discards next to the center
    this.Zi = Math.max(this.midZ + hm, hs / 2); this.Xi = wide ? wm / 2 + 0.3 + ws : Math.max(wm / 2, ws + 0.64);
    const depth = this.wallScale * TH;
    this.xw = this.Xi + 0.2 + depth / 2; this.zw = this.Zi + 0.2 + depth / 2;
    this.strip = this.Xi + 0.35 + depth; this.X = this.strip + (wide ? 3 * SET * PX : 1.05); // the strip has the hand, sets, and flowers of a side player
    this.Z0 = -(this.Zi + 0.35 + depth + 1.75); // the wall must not hide the sets of the player behind it
    this.Z1 = this.Zi + 0.25 + TH;
  }
  wall(i) {
    const k = i >> 1, [nx, nz] = this.walls, ws = this.wallScale, y = (i % 2 ? 0.5 : 1.5) * TD * ws, w = ws * TW;
    const at = k < nx ? [(nx / 2 - k - 0.5) * w, this.zw, 0] : k < nx + nz ? [-this.xw, (nz / 2 - (k - nx) - 0.5) * w, 1] : k < nx * 2 + nz ? [(k - nx - nz + 0.5 - nx / 2) * w, -this.zw, 0] : [this.xw, (k - 2 * nx - nz + 0.5 - nz / 2) * w, 1];
    return { p: V(at[0], y, at[1]), q: at[2] ? Q(PI / 2, 0, PI / 2) : DOWN, s: ws };
  }
  /** One pile for all discards, in a fixed order: each suit has a line, each kind has a place. k: number of the copy. The copies lie half under each other. */
  spotOf(line, i) { const { wide, Xi, Zi } = this, w = (2 * Xi - 0.3) / (wide ? 9 : 4), h = (2 * Zi - 1) / (wide ? 4 : 9), [c, r] = wide ? [i, line] : [line, i]; return { x: (c + 0.5) * w - Xi + 0.15, z: (r + 0.5) * h - Zi + 0.5, w }; }
  discard(t, k) {
    const { x, z, w } = this.spotOf(Math.floor(t / 9), t % 9), step = Math.min(0.5, (w - PX) / 3);
    return { p: V(x - w / 2 + 0.52 + k * step, TD / 2 - k * 0.03, z), q: UP, s: 1 };
  }
  /** Places of the sets, the flowers, and the hand of one player. open: the hand lies face up. */
  own(rel, melds, flowers, hand, open) {
    const out = { melds: [], flowers: [], hand: [] }, y = (s) => (TD * s) / 2;
    // Pieces in a row: [size, function that places the piece at distance a from the start]
    const row = [], add = (size, f) => row.push([size, f]);
    const set = (m, k, i, q, p, s) => { (out.melds[k] ||= [])[i] = { p, q: m.closed && (rel !== 0 || i === 0 || i === 2) && !open ? DOWN : q, s }; };
    if (rel === 0 || rel === 2) {
      const z = rel ? this.Z0 + 0.7 : this.Z1 - TH / 2 - 0.02, ms = rel ? SET : 0.98, fs = rel ? 0.78 : 0.86, hs = RACK;
      if (rel) hand.forEach((_, i) => add(open ? hs * PX : hs * 1.02, (a) => { out.hand[i] = open ? { p: V(a, y(hs), z), q: UP, s: hs } : { p: V(a, (TH * hs) / 2, z), q: STAND[2], s: hs }; }));
      if (hand.length && rel) add(0.25, () => {});
      melds.forEach((m, k) => { for (let i = 0; i < 3; i++) add(ms * PX, (a) => { set(m, k, i, UP, V(a, y(ms), z), ms); if (i === 1 && m.t.length === 4) set(m, k, 3, UP, V(a, y(ms) * 3, z), ms); }); add(0.28, () => {}); });
      flowers.forEach((_, i) => add(fs * PX, (a) => { out.flowers[i] = { p: V(a, y(fs), z), q: UP, s: fs }; }));
      const total = row.reduce((n, r) => n + r[0], 0), room = rel || !this.wide ? 2 * this.X - 0.1 : this.X + 1, k = Math.min(1, room / total);
      let a = rel || !this.wide ? (-total * k) / 2 : this.X - 2.6 - total * k; // in landscape, the texts of the page need the left side
      for (const [size, f] of row) { f(a + (size * k) / 2); a += size * k; }
      return out;
    }
    const sign = rel === 1 ? 1 : -1, w = this.X - this.strip, mid = sign * (this.strip + w / 2), outer = sign * (this.X - 0.45), ms = this.wide ? SET : 0.92, fs = this.wide ? 0.8 : 0.84, line = (s) => s * TH * 1.05;
    if (open) {
      if (this.wide) for (let r = 0; r * 3 < hand.length; r++) add(line(ms), (a) => { for (let i = r * 3; i < Math.min(hand.length, r * 3 + 3); i++) out.hand[i] = { p: V(mid + ((i % 3) - 1) * ms * PX, y(ms), a), q: UP, s: ms }; });
      else hand.forEach((_, i) => add(line(ms), (a) => { out.hand[i] = { p: V(mid, y(ms), a), q: UP, s: ms }; }));
    } else hand.forEach((_, i) => add(RACK * 0.96, (a) => { out.hand[i] = { p: V(this.wide ? outer - sign * 0.6 : mid, (TH * RACK) / 2, a), q: STAND[rel], s: RACK }; }));
    if (hand.length) add(0.2, () => {});
    melds.forEach((m, k) => {
      if (this.wide) add(line(ms) + 0.05, (a) => { for (let i = 0; i < m.t.length; i++) set(m, k, i, UP, V(mid + ((i === 3 ? 1 : i) - 1) * ms * PX, y(ms) * (i === 3 ? 3 : 1), a), ms); });
      else { for (let i = 0; i < 3; i++) add(line(ms), (a) => { set(m, k, i, UP, V(mid, y(ms), a), ms); if (i === 1 && m.t.length === 4) set(m, k, 3, UP, V(mid, y(ms) * 3, a), ms); }); add(0.22, () => {}); }
    });
    if (this.wide) for (let r = 0; r * 3 < flowers.length; r++) add(line(fs), (a) => { for (let i = r * 3; i < Math.min(flowers.length, r * 3 + 3); i++) out.flowers[i] = { p: V(mid + ((i % 3) - 1) * fs * PX, y(fs), a), q: UP, s: fs }; });
    else flowers.forEach((_, i) => add(line(fs), (a) => { out.flowers[i] = { p: V(mid, y(fs), a), q: UP, s: fs }; }));
    const total = row.reduce((n, r) => n + r[0], 0), from = this.Z0 + (this.wide ? 0.5 : 1.5), room = this.Z1 - (this.wide ? 2 : 0) - from, k = Math.min(1, room / total);
    let a = from + Math.max(0, (room - total) / 2);
    for (const [size, f] of row) { f(a + (size * k) / 2); a += size * k; }
    return out;
  }
  /** The marker tile lies on a small brass tray in the free corner of the pile, after the dragons. */
  mark() { const { x, z } = this.spotOf(3, 7.5); return { p: V(x, 0.1 + (TD * this.markScale) / 2, z), q: UP, s: this.markScale }; }
  /** Where the discards of a player are: for the light on the table */
  seat(rel) { return [V(0, 0, this.Zi), V(this.Xi, 0, 0), V(0, 0, -this.Zi), V(-this.Xi, 0, 0)][rel]; }
  area(rel) { return rel % 2 ? [1, this.Zi * 2] : [this.Xi * 2, 1]; }
}

// The wood of the rack: a kawung pattern with a thin gold line, light of the lamp from above, and the soft shadow of the tiles.
// uRack: half width, half height of a tile, distance of the rows, place of the board. uSpan: left and right end of the tiles in both rows. All in CSS pixels.
const CARVED = { vpars: 'varying vec3 vL;', vert: 'vL = transformed;', pars: 'varying vec3 vL; uniform vec4 uRack, uSpan;', surf: /* glsl */`
  float low = step(vL.y, -uRack.z * 0.5), yc = vL.y + low * uRack.z, board = smoothstep(uRack.w + 9.0, uRack.w + 5.0, vL.z + yc * 0.13); vec2 sp = low > 0.5 ? uSpan.zw : uSpan.xy;
  vec2 kc = fract(vec2(vL.x, yc) / uRack.y + 0.5) - 0.5; float kw = 1.0; for (int i = 0; i < 4; i++) { float an = 0.7854 + float(i) * 1.5708; vec2 e = rot(an) * (kc - vec2(cos(an), sin(an)) * 0.345); kw = min(kw, abs(length(e / vec2(0.32, 0.17)) - 1.0) * 0.17); }
  float groove = smoothstep(0.042, 0.010, kw) * board, sd = length(max(vec2(max(sp.x - vL.x, vL.x - sp.y), abs(yc + 5.0) - uRack.y), 0.0)), dark = smoothstep(17.0, 0.0, sd) * step(sp.x + 1.0, sp.y) * board;
  float lamp = exp(-pow(vL.x / (uRack.x * 0.8), 2.0)) * (0.45 + 0.55 * smoothstep(-uRack.y, uRack.y, yc));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.46, 0.14), groove * (0.14 + 0.24 * lamp)) * (0.75 + 0.9 * lamp) * (1.0 - 0.75 * dark);
  metalnessFactor = groove * 0.4; totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.70, 0.40) * (0.16 + lamp * 0.34);` };

// The shadow of a tile needs only its 8 corners. These 12 triangles come after the others in the index, and only the shadow pass draws them.
function plainShadow(mesh) {
  const g = mesh.geometry, p = g.attributes.position, n = g.index.count, corner = [...Array(8).keys()].map((c) => { let best = 0, most = -9; for (let i = 0; i < p.count; i++) { const far = p.getX(i) * (c & 1 ? 1 : -1) + p.getY(i) * (c & 2 ? 1 : -1) + p.getZ(i) * (c & 4 ? 1 : -1); if (far > most) { most = far; best = i; } } return best; });
  g.setIndex([...g.index.array, ...[[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [0, 2, 3, 1]].flatMap(([a, b, c, d]) => [a, b, c, a, c, d]).map((c) => corner[c])]);
  g.setDrawRange(0, n); mesh.onBeforeShadow = () => g.setDrawRange(n, 36); mesh.onAfterShadow = () => g.setDrawRange(0, n);
}

// ---------- The view ----------

export class View {
  constructor(canvas, { onEvent = () => {}, onFrame = () => {} } = {}) {
    Object.assign(this, { canvas, onEvent, onFrame, still: false, manual: true, taken: 0, asking: 0, level: 'high', auto: true, frames: [], queue: [], free: 0, clock: 0, last: 0, key: '', seen: 0, picked: null, tip: null, hold: null, mode: 'home', shake: 0, kick: 0, flash: 0, lean: 0, leanTo: 0, dim: 0, dimTo: 0, rackK: 0, low: 0, later: [], pay: null, expected: null, time: 0, frame: 0, wave: { x: 0, z: 0, t: -9, a: 0, far: 0 }, marks: [{}, {}] });
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.setClearColor('#05070f'); r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 700); this.scene.add(this.camera);
    this.post = new Post(r); this.post.setLook(LOOKS.home); this.post.final.uniforms.flashColor.value.set('#ff9d2e'); this.hut = new Hut(this.scene, r); this.post.sunDir = this.hut.moon; this.fx = new Fx(420); this.scene.add(this.fx);
    this.atlas = new THREE.Texture(); this.atlas.colorSpace = THREE.SRGBColorSpace; this.atlas.anisotropy = 8;
    const geo = tileGeometry(), [a, b] = tileMaterials(this.atlas);
    this.table = new Tiles(geo, a, 170); this.table.castShadow = this.table.receiveShadow = true; plainShadow(this.table); this.scene.add(this.table);
    // The own tiles are drawn after the post-processing and in full sharpness. This eye never moves, so their places are fixed on the screen.
    this.hand = new Tiles(geo, b, 40); this.front = new THREE.Scene(); this.eye = new THREE.PerspectiveCamera(); this.near = new Fx(200, true); this.front.add(this.hand, this.near);
    this.front.environment = this.scene.environment; this.front.environmentIntensity = 0.5; const key = new THREE.DirectionalLight('#ffd6a0', 2.4); key.position.set(-3, 8, 7); this.front.add(key, new THREE.HemisphereLight('#7f9bd0', '#3a2418', 0.9));
    this.wood = skin(mat({ solid: true, vertexColors: true, color: '#5a3218', roughness: 0.36, uniforms: { uRack: { value: new THREE.Vector4() }, uSpan: { value: new THREE.Vector4() } }, ...CARVED }), 'wood', { color: '#d9a577' });
    this.brass = mat({ solid: true, vertexColors: true, color: '#e9a93e', roughness: 0.3, metalness: 0.85, envMapIntensity: 1.6, surf: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.20, 0.15, 0.08);' });
    this.rack = new THREE.Group(); this.front.add(this.rack); this.span = [0, 0, 0, 0];
    this.tray = new THREE.Group(); this.scene.add(this.tray); { const b = new Batch(), w = TW + 0.3, h = TH + 0.3; b.add(box(w, 0.08, h, 0.03), this.brass, [0, 0, 0], 0, 1, '#2c180a'); for (const k of [-1, 1]) { b.add(box(w + 0.1, 0.17, 0.1, 0.035), this.brass, [0, 0, (k * h) / 2]); b.add(box(0.1, 0.17, h + 0.1, 0.035), this.brass, [(k * w) / 2, 0, 0]); } b.build(this.tray); }
    // The light on the side of the player whose turn it is
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } }, vertexShader: 'varying vec2 u; void main() { u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 u; uniform float uK; void main() { vec2 a = 1.0 - u * u; gl_FragColor = vec4(vec3(1.0, 0.50, 0.11) * (a.x * a.y * 0.9) * uK, 1.0); }' }));
    this.spot.rotation.x = -PI / 2; this.spot.position.y = 0.03; this.scene.add(this.spot);
    this.blank(); this.resize();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.size = ''; this.resize(); });
    this.tick = this.tick.bind(this); requestAnimationFrame(this.tick);
  }

  blank() { this.M = { wall: [], hands: [[], [], [], []], melds: [[], [], [], []], flowers: [[], [], [], []], discards: [[], [], [], []], mark: null, jokers: [], drawn: null, open: false, turn: -1, show: null }; this.all = []; this.later = []; }

  /** Take all tiles from the table: the match is over. */
  clear() { this.v = this.focus = null; this.key = ''; this.queue = []; this.dealing = this.settle = 0; this.expected = this.pay = null; this.picked = this.hold = this.tip = null; this.blank(); this.fx.clear(); this.near.clear(); this.endShow(); }

  /** Load the pictures of the tiles, with or without the small number in the corner. */
  async corner(on) {
    const url = this.sheet = sheetUrl(on), image = new Image(); image.src = url; await image.decode();
    if (this.sheet !== url) return; // changed again in the meantime
    this.atlas.image = image; this.atlas.needsUpdate = true; document.documentElement.style.setProperty('--atlas', `url(${url})`);
  }

  // ---------- Quality and size ----------

  // Some systems cannot compare depth in a shader (for example the iPhone simulator). Then every surface is in shadow. This draws one lit plane to find out.
  shadowsWork() {
    const r = this.renderer, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10), light = new THREE.DirectionalLight('#ffffff', 3), plane = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshLambertMaterial()), target = new THREE.WebGLRenderTarget(4, 4), px = new Uint8Array(4);
    cam.position.z = light.position.z = 5; light.castShadow = plane.receiveShadow = true; light.shadow.mapSize.setScalar(16); scene.add(light, plane);
    r.setRenderTarget(target); r.render(scene, cam); r.readRenderTargetPixels(target, 1, 1, 1, 1, px); r.setRenderTarget(null);
    light.dispose(); plane.geometry.dispose(); plane.material.dispose(); target.dispose();
    return px[0] > 60;
  }

  setQuality(level, auto = false) {
    this.level = level; this.auto = auto; this.frames.length = 0;
    const q = QUALITY[level], L = this.hut.light; this.fx.share = this.near.share = level === 'low' ? 0.5 : 1;
    this.shadows ??= this.shadowsWork(); L.castShadow = this.shadows && q.shadow > 0; if (q.shadow) L.shadow.mapSize.setScalar(q.shadow); L.shadow.map?.dispose(); L.shadow.map = null;
    this.size = ''; this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, dpr = Math.min(devicePixelRatio || 1, QUALITY[this.level].dpr), size = `${w} ${h} ${dpr}`;
    if (size === this.size) return;
    this.size = size; this.w = w; this.h = h;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); { const q = QUALITY[this.level], k = Math.min(dpr, q.scene); this.post.resize(w * k, h * k, q); }
    this.grid();
    const wide = w > h, shape = wide ? 'wide' : (this.rows.bottom - this.rows.sky) / w > 1.15 ? 'tall' : 'short';
    if (this.L?.shape !== shape) { this.L = new Layout(shape); this.hut.fit(this.L.X, this.L.Z0, this.L.Z1, wide); this.tray.scale.setScalar(this.L.markScale); const { x, z } = this.L.mark().p; this.tray.children.forEach((c) => c.updateMatrix()); this.tray.position.x = x; this.tray.position.z = z; this.tray.updateMatrixWorld(true); }
    this.fit(); this.buildRack(); this.place(0);
  }

  // Lower the quality when frames are slow for some seconds.
  watch(ms) {
    if (!this.auto || document.hidden || ms > 250) return;
    this.frames.push(ms); if (this.frames.length < 90) return;
    const mid = this.frames.sort((a, b) => a - b)[54], i = LEVELS.indexOf(this.level); this.frames = [];
    if (mid > 24 && i > 0 && !(this.capped && mid < 40)) { if (this.measure() < 12) this.capped = true; else this.setQuality(LEVELS[i - 1], true); } // a phone in low power mode shows 30 frames, but the picture can still be cheap
  }
  measure() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4); let ms = 0;
    for (let i = 0; i < 4; i++) { const t = performance.now(); this.renderer.shadowMap.needsUpdate = true; this.paint(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i) ms += (performance.now() - t) / 3; }
    return ms;
  }
  probe() { this.setQuality('high', true); this.capped = false; const ms = this.measure(); this.setQuality(ms < 11 ? 'high' : ms < 26 ? 'medium' : 'low', true); }

  // ---------- Camera ----------

  // The game camera: the whole table fits between the top bar and the own tiles.
  fit() {
    const { w, h, L } = this, wide = L.wide, cam = new THREE.PerspectiveCamera(wide ? 22 : 30, w / h, 0.5, 700), pitch = wide ? 1.0 : 0.97;
    const { sky: top, bottom } = this.rows, side = wide ? 8 : 3;
    const pts = [[-L.X, 0, L.Z0 + 0.2], [L.X, 0, L.Z0 + 0.2], [-L.X, 1.1, L.Z0 + 0.2], [L.X, 1.1, L.Z0 + 0.2], ...(wide ? [[-L.X, 0, L.Z1 - 2], [L.X, 0, L.Z1 - 2], [0, 0, L.Z1]] : [[-L.X, 0, L.Z1], [L.X, 0, L.Z1]])].map((p) => V(...p)), aim = V(0, 0, (L.Z0 + L.Z1) / 2);
    let lo = 10, hi = 140, box;
    const see = (d) => {
      cam.position.set(0, Math.sin(pitch) * d, aim.z + Math.cos(pitch) * d); cam.lookAt(aim); cam.updateMatrixWorld();
      const b = [1e9, 1e9, -1e9, -1e9]; for (const p of pts) { const q = p.clone().project(cam), x = ((q.x + 1) / 2) * w, y = ((1 - q.y) / 2) * h; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
      return b;
    };
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; box = see(m); if (box[2] - box[0] > w - side * 2 || box[3] - box[1] > bottom - top) lo = m; else hi = m; }
    box = see(hi);
    this.play = { p: cam.position.clone(), q: cam.quaternion.clone(), f: cam.fov, ox: 0, oy: (box[1] + box[3]) / 2 - (top + bottom) / 2, dir: cam.getWorldDirection(V(0, 0, 0)), far: hi }; this.stage = this.play.p.clone(); this.lean = 0;
    const home = new THREE.PerspectiveCamera(wide ? 40 : 64, w / h);
    home.position.set(wide ? 4 : 2.2, wide ? 8.2 : 8.8, L.Z1 + (wide ? 15 : 9)); home.lookAt(wide ? 0 : 0.4, wide ? 8.6 : 6.2, L.Z0 - 6);
    this.home = { p: home.position.clone(), q: home.quaternion.clone(), f: home.fov, ox: wide ? -w * 0.2 : 0, oy: wide ? 0 : h * (h < 740 ? 0.24 : 0.2) };
    this.view = this[this.mode === 'home' ? 'home' : 'play']; this.look(this.view);
  }
  look({ p, q, f, ox, oy }) {
    const c = this.camera; c.position.copy(p); c.quaternion.copy(q); c.fov = f; c.aspect = this.w / this.h; c.setViewOffset(this.w, this.h, ox, oy, this.w, this.h); c.updateMatrixWorld(true); this.eye.projectionMatrix.copy(c.projectionMatrix); this.eye.projectionMatrixInverse.copy(c.projectionMatrixInverse);
  }
  go(mode, sec = 1.1) {
    if (mode === this.mode) return;
    this.mode = mode; this.lean = this.leanTo = this.dim = this.dimTo = 0; this.post.setLook(LOOKS[mode === 'home' ? 'home' : 'play']); if (!sec) { this.pan = null; this.view = this[mode]; return this.look(this.view); }
    this.pan = { from: { ...this.view, p: this.view.p.clone(), q: this.view.q.clone() }, t: 0, sec: this.still ? 0.01 : sec };
  }

  /** Place in CSS pixels of a point on the table */
  project(p, to = {}) { V1.copy(p).project(this.camera); to.x = ((V1.x + 1) / 2) * this.w; to.y = ((1 - V1.y) / 2) * this.h; return to; }
  // A pose in front of the camera: center x and y in pixels, width in pixels
  held(x, y, wide, q = HELD, depth = 14) {
    const c = this.camera, near = V((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, 0.5).applyMatrix4(c.projectionMatrixInverse), k = depth / -near.z;
    const px = this.h / (2 * Math.tan((this.play.f * PI) / 360) * depth);
    return { p: near.multiplyScalar(k), q, s: wide / px, cam: true };
  }

  // ---------- The own hand: 2 rows in portrait, 1 row in landscape ----------

  grid() {
    const { w, h } = this, wide = w > h, css = getComputedStyle(document.documentElement), safe = (k) => parseFloat(css.getPropertyValue(k)) || 0;
    const per = wide ? 14 : 7, gap = 2, apart = 12, room = Math.min(w - safe('--sl') - safe('--sr') - (wide ? 10 : 12), wide ? 900 : 520), tw = Math.min(wide ? h * 0.138 : 70, (room - apart - gap * (per - 1)) / per), th = tw * TH;
    const line = th + (wide ? 0 : 7), top = h - safe('--sb') - 8 - th - (wide ? 0 : line);
    // The table fits between sky and bottom. A short screen has no room for the things behind the table.
    this.rows = { per, gap, apart, tw, th, line, top, wide, sky: (wide ? 54 : h < 740 ? 84 : 140) + (wide ? 0 : safe('--st')), bottom: top - (wide ? 6 : 57) };
    document.documentElement.style.setProperty('--hand', `${(h - top + 7).toFixed(1)}px`); // the page puts its buttons above the hand
  }
  /** Tiles in the upper row. A short hand has only the lower row, and the rack goes down by one step. */
  upper(n) { const { per, wide } = this.rows; return wide ? n : n < 6 ? 0 : Math.max(Math.ceil(n / 2), n - per); }
  /** Place of tile i of n in CSS pixels. apart: the last tile is the drawn one. */
  slot(i, n, apart) {
    const { gap, tw, th, line, top, wide } = this.rows, first = this.upper(n), r = i < first ? 0 : 1, c = r ? i - first : i, count = r ? n - first : first;
    const extra = apart && (r || wide) ? this.rows.apart : 0, width = count * tw + (count - 1) * gap + extra, x = this.w / 2 - width / 2 + c * (tw + gap) + (apart && i === n - 1 ? extra : 0);
    return { x, y: top + (wide ? 0 : r * line), w: tw, h: th };
  }

  // ---------- Moving tiles ----------

  sprite(face = -1, pose = { p: V(0, 1, 0), q: DOWN, s: 1 }) { const s = { face, light: 0, edge: 0, dim: 0, hue: 0, joker: false, hot: 0, up: 0, ...clonePose(pose), to: null }; this.all.push(s); return s; }

  /** Move a tile to a pose. sec 0: at once. */
  move(s, to, sec = 0.3, { arc = 0, delay = 0, ease = smooth, spin = 0, pop = 0 } = {}) {
    const cam = Boolean(to.cam);
    if (cam !== Boolean(s.cam)) { // keep the place on the screen when the tile changes between the table and the hand
      const m = this.camera.matrixWorld, q = this.camera.quaternion;
      if (cam) { s.p.applyMatrix4(m.clone().invert()); s.q.premultiply(q.clone().invert()); } else { s.p.applyMatrix4(m); s.q.premultiply(q); }
      s.cam = cam;
    }
    if (this.still) { sec = Math.min(sec, 0.12); arc = spin = pop = 0; }
    if (sec <= 0) { s.p.copy(to.p); s.q.copy(to.q); s.s = to.s; s.to = null; return; }
    if (s.to && s.to.p.distanceToSquared(to.p) < 1e-6 && s.to.q.angleTo(to.q) < 1e-3 && !delay) { s.to.s = to.s; return; } // it is already on the way
    if (!s.to && s.p.distanceToSquared(to.p) < 1e-6 && s.q.angleTo(to.q) < 1e-3 && Math.abs(s.s - to.s) < 1e-4) return;
    s.to = { p: to.p.clone(), q: to.q.clone(), s: to.s, fp: s.p.clone(), fq: s.q.clone(), fs: s.s, t: -delay, sec, arc, ease, spin, pop };
  }

  /** Give every tile its place. skip: tiles that already move in a special way. */
  place(sec = 0.28, skip = NONE) {
    const { M, L } = this; if (!L || !this.all.length) return;
    const go = (s, pose, o) => { if (s && pose && !skip.has(s) && s !== this.focus?.s) this.move(s, pose, sec, o); }, open = M.open && !(M.show && !M.show.all);
    M.wall.forEach((s) => go(s, L.wall(s.at))); this.pile(go); if (M.mark) go(M.mark, L.mark());
    for (let r = 0; r < 4; r++) {
      const shown = M.show?.rel === r;
      const own = L.own(r, M.melds[r], M.flowers[r], r ? M.hands[r] : [], open);
      M.flowers[r].forEach((s, i) => go(s, own.flowers[i])); if (shown) continue;
      M.melds[r].forEach((m, k) => m.t.forEach((s, i) => go(s, own.melds[k][i])));
      if (r) M.hands[r].forEach((s, i) => go(s, own.hand[i]));
    }
    if (!(M.show && M.show.rel === 0)) this.placeHand(sec, skip);
    if (M.show) this.placeShow(sec);
  }

  // The newest tile lies on top of its copies.
  pile(go) { const n = {}; for (const s of [this.M.last, ...this.M.discards.flat()]) if (s && (s !== this.M.last || !n.last)) { if (s === this.M.last) n.last = true; n[s.face] = (n[s.face] ?? -1) + 1; go(s, this.L.discard(s.face, n[s.face])); } }

  placeHand(sec = 0.2, skip = NONE) {
    const { M } = this, hand = M.hands[0], n = hand.length;
    hand.forEach((s, i) => {
      if (skip.has(s)) return;
      const r = this.slot(i, n, Boolean(M.drawn)), up = s === this.picked ? 1 : 0, drag = this.hold?.s === s ? this.hold : null;
      this.move(s, this.held(r.x + r.w / 2 + (drag?.dx || 0), r.y + r.h / 2 - up * r.h * 0.2 + (drag?.dy || 0), r.w * (up ? 1.1 : 1), this.v.you < 0 ? HIDDEN : HELD, up || drag ? 13 : 14), drag ? 0 : sec, { ease: out });
    });
    this.shade(n);
  }
  // Left and right end of n tiles in both rows of the rack. The wood behind them gets a soft shadow.
  shade(n) {
    const { tw } = this.rows, first = this.upper(n), x = (i) => this.slot(i, n, Boolean(this.M.drawn)).x - this.w / 2;
    this.span = [[0, first], [first, n]].flatMap(([a, z]) => (z > a ? [x(a), x(z - 1) + tw] : [0, 0])); if (!n) return;
    this.low = first ? 0 : 1; if (this.low) this.span = [this.span[2], this.span[3], 0, 0];
  }

  // Order of the own tiles: jokers first, then sorted, with the drawn tile at the end. Without sorting, the order of the player stays.
  arrange() { const h = this.M.hands[0], d = this.M.drawn; if (d) { h.splice(h.indexOf(d), 1); h.push(d); } }
  /** The sorted order of the own hand: jokers first, the drawn tile last. */
  inOrder() { const { drawn: d, jokers, hands } = this.M, wild = (s) => jokers.includes(s.face); return [...hands[0]].sort((a, b) => (a === d) - (b === d) || wild(b) - wild(a) || a.face - b.face); }
  sortHand() { this.M.hands[0] = this.inOrder(); }
  get sorted() { const h = this.M.hands[0]; return this.inOrder().every((s, i) => s.face === h[i].face); }

  // The person takes the own tile from the wall with a tap. The room already knows the tile, but the picture waits. Nothing waits when the turn is over.
  get waiting() { const { v } = this, e = this.queue[0]; return Boolean(this.manual && e && e.k === 'draw' && !e.back && v?.you >= 0 && e.s === v.you && !v.me.auto && v.phase === 'turn' && v.step === e.v.step && this.taken !== e.n); }
  take() { if (!this.waiting) return false; this.taken = this.queue[0].n; return true; }

  // ---------- Following the room ----------

  /** v: the view of the room (see viewFor in room.js). Plays all new events, or shows the state at once. */
  sync(v) {
    this.v = v;
    if (v.status !== 'playing') { if (this.key) this.clear(); return; }
    const base = v.you >= 0 ? v.you : v.next ?? 0, key = `${v.code}|${v.match}|${v.round}|${base}`;
    this.base = base;
    const fresh = v.log.filter((e) => e.n > this.seen);
    if (key !== this.key) {
      this.blank(); this.key = key; this.queue = []; this.expected = this.pay = null; this.seen = v.log.at(-1)?.n || 0;
      const flowers = v.log.filter((e) => e.k === 'flower').length; // show the deal only when it has just started
      if (v.phase === 'deal' && v.log[0]?.k === 'deal' && v.ends - v.now > 1900 + flowers * 700 + (v.joker ? 1300 : 0)) { this.go('play', 1.4); return this.deal(v, v.log.slice(1)); }
      this.go('play', 0); return this.rebuild(v); // the page is new, or the person joined in the middle of a round
    }
    if (!fresh.length) return void (this.queue.length || this.check());
    if (fresh[0].n > this.seen + 1 || this.queue.length + fresh.length > 20) {
      const end = [...this.queue, ...fresh].find((e) => e.k === 'end'); this.seen = fresh.at(-1).n; this.rebuild(v);
      if (end) this.pay = { t: this.clock + 0.3, at: V(0, 0, 0) }; // the page still waits for the points
      return;
    }
    this.seen = fresh.at(-1).n; this.queue.push(...fresh.map((e) => ({ ...e, v })));
  }
  rel(s) { return (s - this.base + 4) % 4; }

  /** Do something after some seconds of the game clock. A new state of the table (blank) forgets it. */
  after(sec, f) { this.later.push({ t: this.clock + sec, f }); }

  /** Show the state of the room without an animation. */
  rebuild(v = this.v) {
    if (this.focus) { this.focus = null; this.onEvent('landed'); } this.queue = []; this.free = 0; this.expected = null; this.picked = this.hold = null; const old = this.M.hands[0].map((s) => s.face); this.blank();
    const M = this.M, list = (tiles) => tiles.map((t) => this.sprite(t ?? -1)); M.jokers = v.joker?.tiles || [];
    if (!v.result) {
      const wall = [...Array(144).keys()].filter((at) => !v.joker || at !== MARK).map((at) => ({ at })); wall.splice(0, wall.length - v.wall.n - v.wall.back); for (let i = 0; i < v.wall.back; i++) this.pullWall(wall, true);
      M.wall = wall.map(({ at }) => { const s = this.sprite(); s.at = at; return s; }); if (v.joker) M.mark = this.sprite(v.joker.mark);
    }
    v.players.forEach((p, i) => {
      const r = this.rel(i);
      M.discards[r] = list(p.discards); M.flowers[r] = list(p.flowers); M.melds[r] = p.melds.map((m) => ({ k: m.k, closed: m.closed, t: list(m.t) }));
      M.hands[r] = i === v.you ? list(v.me.hand) : list(v.result ? v.result.hands[i] : Array(p.hand).fill(-1));
    });
    M.open = Boolean(v.result); M.last = v.last ? M.discards[this.rel(v.last.s)].at(-1) : null; if (v.phase === 'turn') M.turn = this.rel(v.turn);
    this.mark(v); this.sortHand(); // keep the order of the person, new tiles go to the end
    if (old.length) { const at = new Map(M.hands[0].map((s) => { const i = old.indexOf(s.face); if (i >= 0) old[i] = null; return [s, i < 0 ? 99 : i]; })); M.hands[0].sort((a, b) => at.get(a) - at.get(b)); this.arrange(); }
    this.place(0); this.onEvent('shown', { v });
  }
  mark(v) { const t = v.me?.drawn; this.M.drawn = t === null || t === undefined ? null : this.M.hands[0].findLast((s) => s.face === t) || null; }

  // The model must be the same as the room when nothing moves any more.
  check() {
    const { M, v } = this; if (!v || v.status !== 'playing' || this.expected) return;
    const same = (a, b) => a.length === b.length && a.every((s, i) => (b[i] ?? -1) === s.face), sorted = (a) => [...a].sort((x, y) => x - y).join();
    const ok = M.wall.length === (M.open ? 0 : v.wall.n) && (M.open || (M.mark?.face ?? null) === (v.joker?.mark ?? null)) && v.players.every((p, i) => { const r = this.rel(i); return same(M.discards[r], p.discards) && same(M.flowers[r], p.flowers) && M.hands[r].length === p.hand && M.melds[r].length === p.melds.length && M.melds[r].every((m, k) => m.t.length === p.melds[k].t.length && (r || v.you < 0 || m.t.every((s) => p.melds[k].t.includes(s.face)))); })
      && (v.you < 0 || sorted(M.hands[0].map((s) => s.face)) === sorted(v.me.hand));
    if (!ok) { console.warn('mahjong: the picture did not match the room', v.phase, v.step); this.rebuild(v); return; }
    if (v.phase === 'turn') M.turn = this.rel(v.turn); // also in the first turn, which has no draw
    const d = M.drawn; this.mark(v); if (this.picked || this.hold) { if (d && M.hands[0].includes(d) && M.drawn?.face === d.face) M.drawn = d; } if (d !== M.drawn) { this.arrange(); this.place(0.2); }
  }

  // ---------- Events ----------

  deal(v, events) {
    // The hand before the flowers: go back through the events.
    const mine = v.me ? [...v.me.hand] : [], pull = (t) => mine.splice(mine.lastIndexOf(t), 1);
    for (const e of [...events].reverse()) if (e.s === v.you) { if (e.k === 'draw' && e.t !== undefined) pull(e.t); if (e.k === 'flower') mine.push(e.t); if (e.k === 'discard' || e.k === 'chow' || e.k === 'pong' || e.k === 'kong') return this.rebuild(v); }
    if (events.some((e) => !['joker', 'draw', 'flower'].includes(e.k))) return this.rebuild(v);
    this.blank(); const M = this.M; this.picked = this.hold = null; this.endShow();
    const hands = [0, 1, 2, 3].map((r) => (this.rel(v.first) === r ? 14 : 13));
    for (let i = 0; i < 144; i++) {
      const a = i * 2.4, k = Math.sqrt(i / 144), s = this.sprite(-1, { p: V(Math.cos(a) * k * (this.L.Xi - 0.6), TD / 2 + (i % 3) * 0.05, Math.sin(a) * k * (this.L.Zi - 0.6)), q: DOWN.clone().premultiply(Q(0, i * 1.7, 0)), s: 1 }); s.at = i; M.wall.push(s);
    }
    this.onEvent('shuffle');
    if (this.still) { this.toHands(hands, mine, 0); this.free = this.clock + 0.4; }
    else {
      for (const s of M.wall) { const a = Math.random() * 6; this.move(s, { p: s.p.clone().applyAxisAngle(V(0, 1, 0), 1.5).add(V(Math.cos(a), 0, Math.sin(a))), q: s.q.clone().premultiply(Q(0, a, 0)), s: 1 }, 0.75, { delay: Math.random() * 0.1 }); }
      this.after(0.85, () => { this.onEvent('build'); M.wall.forEach((s) => this.move(s, this.L.wall(s.at), 0.42, { arc: 2, delay: (s.at / 144) * 0.42 })); });
      this.after(1.78, () => { this.onEvent('deal'); this.toHands(hands, mine, 0.34); });
      this.free = this.clock + 2.85;
    }
    this.queue = events.map((e) => ({ ...e, v })); this.dealing = this.free;
  }
  toHands(hands, mine, sec) {
    const M = this.M, order = [];
    for (let round = 0; round < 4; round++) for (let i = 0; i < 4; i++) { const r = (this.rel(this.v.first) + i) % 4; for (let n = 0; n < (round < 3 ? 4 : hands[r] - 12); n++) order.push([r, round * 4 + i]); }
    const delay = new Map(); for (const [r, d] of order) { const s = M.wall.shift(); M.hands[r].push(s); delay.set(s, d * 0.045); }
    if (this.v.you >= 0) M.hands[0].forEach((s, i) => { s.face = mine[i] ?? -1; });
    this.sortHand(); this.shade(M.hands[0].length);
    if (!sec) return this.place(0);
    const own = [1, 2, 3].map((r) => this.L.own(r, [], [], M.hands[r], false).hand);
    for (let r = 1; r < 4; r++) M.hands[r].forEach((s, i) => this.move(s, own[r - 1][i], sec, { arc: 3, delay: delay.get(s) }));
    M.hands[0].forEach((s, i) => { const b = this.slot(i, M.hands[0].length, false); this.move(s, this.held(b.x + b.w / 2, b.y + b.h / 2, b.w), sec, { delay: delay.get(s), ease: out }); });
  }
  /** Finish the shuffle, the wall, and the deal at once. Returns true when there was something to skip. */
  skip() {
    if (!(this.dealing > this.clock) && !this.queue.length) return false;
    this.dealing = 0; this.rebuild(this.v); return true;
  }

  // Take a tile from the wall. At the back end, the upper tile of the last pair comes first.
  pullWall(w, back) {
    if (!w.length) return this.sprite();
    if (!back) return w.shift();
    const a = w.at(-1), b = w.at(-2); return b && a.at >> 1 === b.at >> 1 ? w.splice(-2, 1)[0] : w.pop();
  }

  // Each event changes the model and starts its animation. Returns its length in seconds.
  play_(e) {
    if (this.focus && e.k !== 'flower') this.land(SETS[e.k] || e.k === 'end');
    const { M } = this, r = this.rel(e.s ?? 0), hand = M.hands[r], mine = r === 0 && this.v.you >= 0;
    const find = (t) => { const i = mine || M.open ? hand.findLastIndex((s) => s.face === t) : Math.floor(Math.random() * hand.length); const s = hand.splice(i < 0 ? hand.length - 1 : i, 1)[0] || this.sprite(); s.face = t ?? -1; return s; };
    if (e.k === 'draw') {
      const s = this.pullWall(M.wall, e.back); s.face = e.t ?? -1; hand.push(s); M.turn = r; if (mine) { M.drawn = s; if (e.v.phase === 'deal') this.sortHand(); else this.arrange(); } else M.drawn = null;
      this.onEvent('draw', { ...e, rel: r }); this.place(0.24); s.to && (s.to.arc = mine ? 0 : 2.4); if (mine) s.hot = this.clock + 0.6;
      return 0.25;
    }
    if (e.k === 'joker') { this.openMarker(e, r); return 1.25; }
    if (e.k === 'flower') {
      const s = find(e.t); if (M.drawn === s) M.drawn = null; M.flowers[r].push(s);
      const from = s.cam ? s.p.clone().applyMatrix4(this.camera.matrixWorld) : s.p.clone(), own = this.L.own(r, M.melds[r], M.flowers[r], r ? hand : [], M.open).flowers.at(-1);
      this.move(s, own, 0.44, { arc: r ? 4.5 : 1.5, spin: 1 }); this.place(0.3, new Set([s]));
      const petals = PETALS[e.t - 34], to = own.p.clone();
      if (!this.still) {
        this.fx.add(from, PETAL, petals, { n: 12, size: 0.34, push: 3.4, up: 4.4, fall: 5, life: 1, turn: 5 });
        this.after(0.42, () => { this.fx.add(to, PETAL, petals, { n: 14, size: 0.36, push: 3.6, up: 4.6, fall: 4.6, life: 1.25, turn: 5 }); this.fx.add(to.setY(0.05), RING, [petals[0]], { size: 1.7, life: 0.45, bright: 0.8 }); });
      }
      s.hot = this.clock + 0.9; this.onEvent('flower', { ...e, rel: r }); return 0.43;
    }
    if (e.k === 'discard') {
      if (this.expected && mine && this.expected.t === e.t) { this.expected = null; return 0; } // the own tap already moved it
      if (this.expected && mine) { this.rebuild(); return 0; } // the time was over, and the room threw another tile
      this.throwTile(r, find(e.t), e); return 0.3;
    }
    if (SETS[e.k]) {
      let list;
      if (e.added) { const m = M.melds[r].find((q) => q.k === 'pong' && q.t[0].face === e.t), s = find(e.t); m.k = 'kong'; m.t.push(s); list = m.t; }
      else if (e.closed) { list = [0, 1, 2, 3].map(() => find(e.t)); M.melds[r].push({ k: 'kong', closed: true, t: list }); }
      else {
        const got = M.discards[this.rel(e.from)].pop() || this.sprite(); got.face = e.t;
        const need = [...e.tiles]; need.splice(need.indexOf(e.t), 1);
        list = [got, ...need.map(find)].sort((a, b) => a.face - b.face); M.melds[r].push({ k: e.k, t: list });
      }
      M.drawn = null; M.last = null; M.turn = r; if (mine) this.arrange();
      const slow = e.from === undefined ? 0.36 : 0.62; // a tile from another player flies slower, so everybody sees where it goes
      this.place(slow); for (const s of list) if (s.to) { s.to.arc = 3; s.to.ease = e.from === undefined ? slam : smooth; }
      // All tiles of the set hit the table at the same moment.
      const [k, colors] = SETS[e.k], mid = (list[1].to || list[1]).p.clone().setY(0.06);
      this.after(this.still ? 0.1 : slow - 0.02, () => { for (const s of list) s.hot = this.clock + 0.5 + k * 0.5; this.hit(mid, k, colors); if (e.k === 'kong') { this.hut.chicken.wake(1.8); if (!this.still) this.fx.add(mid, RAYS, ['#ffb52e'], { size: 6.5, life: 1, bright: 0.9, turn: 0.5 }); } });
      this.onEvent(e.k, { ...e, rel: r }); return slow + 0.2;
    }
    if (e.k === 'end') {
      const { result } = e.v, drawn = M.drawn; M.last = null; M.drawn = null; M.turn = -1; M.open = Boolean(result?.hands); this.picked = this.hold = null; this.clearWall(); this.reveal(e.v);
      if (e.s === null || !M.open) { this.place(0.4); this.onEvent('empty', e); this.pay = { t: this.clock + 0.7, at: V(0, 0, 0) }; return 0.4; }
      if (e.how === 'discard') { const s = M.discards[this.rel(e.from)].pop() || this.sprite(e.t); hand.push(s); }
      if (e.how === 'kong') { const m = M.melds[this.rel(e.from)].find((q) => q.k === 'kong' && q.t[0].face === e.t); if (m) { m.k = 'pong'; hand.push(m.t.pop()); } }
      this.show(r, e, result, e.how === 'draw' && mine ? drawn : null); return 0.2;
    }
    return 0;
  }
  clearWall() { const w = new Set([...this.M.wall, this.M.mark]); this.M.mark = null; this.all = this.all.filter((s) => !w.has(s)); this.M.wall = []; }
  // The round is over, so the room shows all hands and the concealed kongs.
  reveal({ players, result, you }) {
    if (result?.hands) players.forEach((p, i) => {
      const r = this.rel(i), list = this.M.hands[r], hand = [...result.hands[i]].sort((a, b) => a - b); if (i === result.s && list.length < hand.length) hand.splice(hand.indexOf(result.t), 1); // the winning tile comes to the hand later
      if (i !== you) list.forEach((s, k) => { s.face = hand[k] ?? -1; });
      p.melds.forEach((m, k) => this.M.melds[r][k]?.t.forEach((s, j) => { s.face = m.t[j] ?? s.face; }));
    });
  }

  throwTile(r, s, e) {
    const { M } = this; M.discards[r].push(s); M.last = s; if (r === 0) { M.drawn = null; this.picked = null; this.arrange(); }
    const to = this.L.discard(s.face, 0); s.hot = 0;
    if (r) { // the tile of another player first stops in the center, so there is one place to look at
      const c = this.stagePlace(); this.focus = { s, t: this.clock + 1.2 }; this.move(s, this.held(c.x, c.y, c.w, HELD, 11), 0.28, { ease: out }); this.place(0.24);
    } else { this.move(s, to, 0.24, { arc: 1.2, ease: slam }); this.place(0.24, new Set([s])); this.after(0.23, () => this.hit(to.p.setY(0.05), 0, ['#ffe2b0'])); }
    this.onEvent('discard', { ...e, rel: r });
  }
  /** The place in the center where the tile of another player stops, in CSS pixels */
  stagePlace() { const { tw, sky, bottom, wide } = this.rows, w = tw * (wide ? 1.15 : 1.4); return { x: this.w / 2, y: sky + (bottom - sky) * (wide ? 0.42 : 0.4), w, h: w * TH }; }
  /** Can this person take the tile in the center? Then it stays there until the answer. */
  asked() { const { v, focus } = this; return Boolean(focus && v?.phase === 'claim' && v.me?.can && v.me.can.t === focus.s.face); }
  // The tile in the center goes to its place. taken: another event moves it.
  land(taken) { const { s } = this.focus; this.focus = null; this.onEvent('landed'); if (!taken) { this.place(0.34); if (s.to) s.to.arc = 0.8; } }
  /** The person discards: show it at once. The event of the room comes later. */
  discardNow(s) { this.expected = { t: s.face }; const h = this.M.hands[0]; h.splice(h.indexOf(s), 1); this.throwTile(0, s, { k: 'discard', s: this.v.you, t: s.face, now: true }); }

  /** Something hits the table: a ring and dust, light and sparks when it is strong, and the tiles around it jump. k: 0 (a discard) to 1 (a win). */
  hit(at, k, colors) {
    if (this.still) return;
    const { fx } = this;
    fx.add(at, RING, colors, { size: 1.5 + k * 5, life: 0.32 + k * 0.45, bright: 0.7 + k * 2.4 });
    fx.add(at, DUST, ['#7d6a4e', '#8f7d60'], { n: Math.round(6 + k * 14), size: 0.55 + k * 0.8, push: 2.6 + k * 6, up: 0.6, life: 0.5 + k * 0.5 });
    if (k > 0.1) { fx.add(at, POOL, colors, { size: 2.5 + k * 6, life: 0.5 + k * 0.5, bright: 0.5 + k * 0.4 }); fx.add(at, SPARK, colors, { n: Math.round(12 + k * 50), size: 0.11 + k * 0.05, push: 4 + k * 6, up: 5 + k * 8, fall: 17, life: 0.6 + k * 0.4, bright: 4 }); }
    if (k > 0.6) { fx.add(at, RING, ['#ffffff'], { size: 3 + k * 6, life: 0.6 + k * 0.4, bright: 1.2, delay: 0.09 }); this.flash = 0.06 + k * 0.1; }
    Object.assign(this.wave, { x: at.x, z: at.z, t: this.clock, a: 0.09 + k * 0.45, far: 2.4 + k * 12 });
    this.shake = Math.max(this.shake, 0.35 + k * 1.5); this.kick = Math.max(this.kick, k * k * 1.1);
  }

  // The marker tile: it jumps out of the wall, turns over the table, and lands on its tray. Then the jokers of the own hand light up.
  openMarker(e, rel) {
    const { M, L } = this, s = M.wall.splice(M.wall.findIndex((x) => x.at === MARK), 1)[0], to = L.mark(), at = to.p.clone().setY(0.06); s.face = e.t; M.mark = s;
    this.move(s, to, 0.56, { arc: 6, spin: 1, ease: slam }); this.onEvent('joker', { ...e, rel });
    if (!this.still) this.fx.add(at, RAYS, ['#ffb52e'], { size: 7, life: 1.7, bright: 0.75, turn: 0.35, delay: 0.3 });
    this.after(this.still ? 0.15 : 0.55, () => { s.hot = this.clock + 1.1; this.hit(at, 0.62, GOLD); });
    this.after(0.72, () => {
      M.jokers = e.tiles; this.sortHand(); this.place(0.3);
      if (this.v.you >= 0) for (const s of M.hands[0]) if (M.jokers.includes(s.face)) this.after(0.26, () => { s.hot = this.clock + 1.2; this.glint(s, 16); });
    });
  }
  /** Sparks around a tile that is close to the eye (own hand, win show) */
  glint(s, n, o = {}) { if (!this.still && s.cam) this.near.add(V1.copy((s.to || s).p).setZ((s.to || s).p.z + 0.5), SPARK, GOLD, { n, size: 0.022, push: 0.9, ball: true, fall: 0.8, life: 0.7, bright: 1.3, ...o }); }

  // ---------- The win show: the winning tile slams on the table, the groups turn over with a rhythm, and the winning tile fills the last gap ----------

  show(rel, e, result, drawn) {
    const { M, L } = this, hand = M.hands[rel], pool = [...hand], star = drawn || hand.findLast((s) => s.face === e.t) || hand.at(-1), own = rel === 0 && this.v.you >= 0, still = this.still;
    pool.splice(pool.indexOf(star), 1); pool.push(star); // equal tiles: take the winning one last
    const groups = (result.groups || [hand.map((s) => s.face)]).map((g) => g.map((t) => pool.splice(pool.findIndex((s) => s.face === t), 1)[0]).filter(Boolean)).flatMap((g) => (g.length > 4 ? [g.slice(0, 5), g.slice(5, 10), g.slice(10)] : [g])).filter((g) => g.length);
    // The open sets come first. The group of the winning tile comes last.
    groups.sort((a, b) => a.includes(star) - b.includes(star)); const open = M.melds[rel].map((m) => m.t), all = [...open, ...groups];
    const show = M.show = { rel, own, star, all: false, groups: all, big: (result.score?.points || 0) >= 20 };
    for (const s of all.flat()) s.up = 0; // 0: not in the row yet, 1: in the row with its back to the player (the winning tile: it waits next to the rows), 2: open
    // First the winning tile jumps, so everybody sees where it comes from. It lands where the title and the hand do not hide it.
    const { w, h, rows } = this, half = rows.tw * 0.9, spot = own ? { x: w / 2, y: h } : this.project(L.seat(rel).multiplyScalar(0.8)), at = this.ground(clamp(spot.x, half, w - half), clamp(spot.y, h * 0.36 + half, rows.bottom - half));
    const lift = star.cam && !still ? 0.3 : 0, first = still ? 0.05 : lift ? 0.5 : 0.42, down = () => this.move(star, { p: at.clone().setY(TD), q: UP, s: 2 }, first - lift, { arc: lift ? 0.6 : 7, ease: slam, spin: lift ? 0 : 1 });
    if (lift) { this.move(star, this.held(this.w / 2, this.h * 0.6, this.rows.tw * 2.1, HELD, 11), lift, { ease: out }); this.after(lift, down); } else down();
    this.place(0.3, new Set([star])); star.hot = this.clock + 3.4;
    this.dimTo = own ? 0.6 : 1;
    this.after(first, () => {
      this.onEvent('win', { ...e, rel }); this.hut.chicken.wake(own ? 4.5 : 2.6); this.hut.knock = 1.4; this.pay = { t: this.clock + 2.6, at: null };
      this.hit(at, show.big ? 1.4 : 1, own ? GOLD : SILVER); this.after(0.2, () => { star.up = 1; this.toRow(star, 0.36); }); if (own) { this.shade(0); this.after(0.25, () => { show.away = true; }); }
      const beat = Math.min(0.27, 1.4 / all.length), start = 0.6;
      if (!still) {
        this.leanFor(rel, own);
        // Light behind the tiles. The light on another player comes from the side of that player.
        this.look({ ...this.play, p: this.stage }); const mid = this.ground(this.w / 2, this.showRows().mid); this.look(this.play);
        if (own) { this.fx.add(mid, RAYS, ['#ffb52e'], { size: show.big ? 18 : 15, life: 5, bright: show.big ? 1.6 : 1.15, turn: 0.13, delay: 0.25 }); this.fx.add(mid, POOL, ['#ff9a3c'], { size: 12, life: 5, bright: 0.45, delay: 0.25 }); }
        else { this.fx.add(L.seat(rel).multiplyScalar(1.25).setY(0.06), POOL, SILVER, { size: 8, life: 4.8, bright: 0.6, delay: 0.1 }); this.fx.add(mid, RAYS, ['#a9cfff'], { size: 11, life: 4.6, bright: 0.34, turn: -0.08, delay: 0.3 }); }
      }
      let k = 0;
      all.forEach((g, i) => {
        const t = start + i * beat, laid = i < open.length;
        g.forEach((s, j) => {
          const n = k++; if (s === star) return;
          this.after(laid ? Math.max(0, t - 0.3) : n * 0.022, () => { s.up = laid ? 2 : 1; this.toRow(s, still ? 0.12 : 0.3); });
          this.after(t + j * 0.05, () => { if (!laid) { s.up = 2; this.toRow(s, 0.26, 0.16); } s.hot = this.clock + 0.45; this.onEvent('flip', { i: n }); });
        });
        this.after(t + 0.18, () => { const s = g.find((q) => q !== star); if (s) this.glint(s, own ? 9 : 4, { push: 1.3 }); });
      });
      const last = start + all.length * beat + 0.06;
      this.after(last, () => { star.up = 2; this.toRow(star, still ? 0.12 : 0.34, 0.45); if (star.to) star.to.ease = slam; });
      this.after(last + (still ? 0.1 : 0.34), () => { this.onEvent('flip', { i: k - 1 }); this.finale(show); });
      this.after(3, () => { show.all = true; this.place(0.45); });
    });
  }
  // The last tile is in its place.
  finale({ star, own, big, groups }) {
    star.hot = this.clock + 1; if (this.still) return;
    const { fx, near } = this, { Xi, Zi, Z0 } = this.L, at = V1.copy((star.to || star).p).setZ(star.p.z + 0.3).clone();
    near.add(at, RING, own ? GOLD : SILVER, { size: 1.3, life: 0.55, bright: 0.8 }); this.glint(star, own ? 40 : 14, { push: 2.6, size: 0.03, life: 0.9, up: 0.5, fall: 1.6 }); this.shake = Math.max(this.shake, 0.6);
    groups.flat().forEach((s, i, all) => this.after((all.length - i) * 0.03, () => { s.hot = this.clock + 0.35; if (s !== star) this.toRow(s, 0.24, 0.07, true); })); // a wave of light over all tiles
    if (!own) return;
    for (const k of [-1, 1]) fx.add(V(k * Xi * 0.85, 0.2, Zi * 0.3), SPARK, GOLD, { n: 34, size: 0.16, push: 2.2, area: 1, up: 15, fall: 13, life: 1.5, bright: 5, dir: V(-k * 1.4, 0, -1) });
    fx.add(V(0, 9, Z0 * 0.2), PETAL, ['#ffffff', '#ffe08a', '#ff6b81', '#ffc531', '#ffd6e4'], { n: big ? 120 : 80, size: 0.4, area: Xi * 2.6, up: -1.2, push: 0.8, fall: 0.9, life: 3.2, turn: 4, delay: 0.25 });
    if (big) [0.35, 0.75, 1.15, 1.6].forEach((t, i) => this.after(t, () => { const p = V((i % 2 ? 1 : -1) * Xi * (0.35 + Math.random() * 0.5), 3.5, Z0 * (0.1 + Math.random() * 0.6)), c = [GOLD, ['#ff5d73', '#ffd0d8'], ['#7dffb4', '#e8ffe6'], ['#8fc4ff', '#ffffff']][i]; fx.add(p, SPARK, c, { n: 46, size: 0.17, push: 11, ball: true, fall: 7, life: 1.2, bright: 5 }); fx.add(p.setY(0.06), POOL, c, { size: 7, life: 0.7, bright: 1.2 }); this.flash = 0.1; this.shake = Math.max(this.shake, 0.7); }));
  }
  endShow() { this.hut.chicken.rest(); this.leanTo = this.dimTo = 0; }

  /** The rows of the show, below the title of the page: the center of each tile and its width in CSS pixels. Fewer rows are better when the tiles are not smaller. */
  showRows() {
    const { w, h, M } = this, wide = w > h, { groups, own } = M.show, top = h * (wide ? 0.35 : 0.375), low = own ? this.rows.top + this.rows.th : this.rows.bottom - 6, most = wide ? Math.min(112, h * (own ? 0.17 : 0.132)) : Math.min(96, w * 0.15) * (own ? 1 : 0.88), width = (l) => l.reduce((n, g) => n + g.length * 1.04 + 0.3, -0.3);
    let best = null;
    for (let rows = 1; rows <= 3; rows++) {
      const lines = [[]], total = groups.reduce((n, g) => n + g.length, 0);
      for (let cap = Math.ceil(total / rows); ; cap++) { lines.length = 1; lines[0] = []; for (const g of groups) { if (lines.at(-1).length && lines.at(-1).reduce((n, q) => n + q.length, g.length) > cap) lines.push([]); lines.at(-1).push(g); } if (lines.length <= rows) break; }
      const tw = Math.min(most, (w * 0.94) / Math.max(...lines.map(width)), (low - top) / (lines.length * TH * 1.1)); if (!best || tw > best.tw * 1.16) best = { lines: [...lines], tw };
    }
    const { lines, tw } = best, line = tw * TH * 1.1, y0 = top + line / 2 + Math.max(0, low - top - line * lines.length) * 0.15, foot = y0 + (lines.length - 0.5) * line, high = tw * 1.15 * TH; let end = 0;
    lines.forEach((l, r) => { let x = w / 2 - (width(l) * tw) / 2 + tw * 0.52; for (const g of l) { for (const s of g) { s.x = x; s.y = y0 + r * line; x += tw * 1.04; } end = x; x += tw * 0.3; } });
    // The winning tile waits below the rows, or at the end of the last row when there is no place.
    const wait = low - foot > high ? { x: w / 2, y: foot + Math.min((low - foot) / 2, high * 0.75) } : { x: Math.min(w - tw * 0.9, end + tw * 0.4), y: Math.min(foot - line * 0.3, low - high / 2) };
    return { tw, wait, mid: y0 + ((lines.length - 1) * line) / 2 };
  }
  // Move a tile of the winner to its place in the row. again: also when it is already there.
  toRow(s, sec, pop = 0, again = false) {
    const { show } = this.M; if (!show) return; const { star, wait, tw } = show, to = s === star && s.up === 1 ? this.held(wait.x, wait.y, tw * 1.15, HELD, 12) : this.held(s.x, s.y, tw, s.up === 2 ? HELD : HIDDEN, 13); if (again) s.s *= 0.999;
    this.move(s, to, sec, { ease: smooth, pop });
  }
  placeShow(sec) { const { show } = this.M; Object.assign(show, this.showRows()); if (!sec) for (const s of show.groups.flat()) if (s.up) this.toRow(s, 0); }
  /** The point of the table below a point of the screen */
  ground(x, y) { const c = this.camera, d = V((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, 0.5).unproject(c).sub(c.position); return c.position.clone().addScaledVector(d, -c.position.y / d.y).setY(0.07); }

  // ---------- Every frame ----------

  tick(now) {
    requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.last) / 1000 || 0.016), ms = now - this.last; this.last = now;
    if (this.lost) return;
    this.clock += dt;
    for (let i = 0; i < this.later.length; i++) if (this.clock >= this.later[i].t) this.later.splice(i--, 1)[0].f();
    if (this.waiting && this.clock >= this.free) { const { n } = this.queue[0]; if (this.asking !== n) { this.asking = n; if (this.focus) this.land(); this.M.turn = 0; this.onEvent('wait'); } }
    else if (this.queue.length && this.clock >= this.free) {
      const e = this.queue.shift(), hurry = this.queue.length > 4 && !(this.dealing > this.clock) ? 0.5 : 1; this.free = this.clock + this.play_(e) * hurry;
      if (!this.queue.length) this.settle = this.free;
    } else if (this.settle && this.clock >= this.settle && !this.queue.length) { this.settle = 0; this.check(); this.onEvent('shown', { v: this.v }); }
    if (this.pay && this.clock >= this.pay.t) { const s = this.M.show?.star, at = this.pay.at || (s ? s.p.clone().applyMatrix4(this.camera.matrixWorld) : V(0, 0, 0)); this.pay = null; this.onEvent('points', { at }); }

    if (this.focus && this.clock >= this.focus.t && !this.asked()) this.land();
    if (this.mode === 'play' && !this.M.show) { const { v } = this; this.dimTo = this.M.turn === 0 && v?.phase === 'turn' && v.turn === v.you && !this.expected && !this.queue.length ? 0.32 : 0; } // the own turn: the table gets calm, and the own tiles stand out
    this.film(dt); this.draw(dt);
    const L = this.L, on = this.M.turn >= 0 && this.mode === 'play' && !(this.dealing > this.clock);
    this.hut.update(dt, this.still, this.camera.position); this.fx.update(dt); this.near.update(dt);
    const k = this.spot.material.uniforms.uK; k.value += ((on ? 0.8 + (this.still || this.M.turn ? 0 : Math.sin(this.clock * 4) * 0.2) : 0) - k.value) * Math.min(1, dt * 9); this.spot.visible = k.value > 0.02;
    if (on && (this.spot.rel !== this.M.turn || this.spot.shape !== L.shape)) { this.spot.rel = this.M.turn; this.spot.shape = L.shape; const [a, b] = L.area(this.M.turn); this.spot.position.copy(L.seat(this.M.turn)).setY(0.03); this.spot.scale.set(a, b, 1); }
    this.paint(dt); this.onFrame(this.clock); this.watch(ms);
  }

  // The camera: it moves between the home page and the table, leans to the table in the win show, and shakes when something hits the table.
  film(dt) {
    const c = CAM, v = this.play;
    if (this.pan) { const { from, sec } = this.pan, to = this[this.mode === 'home' ? 'home' : 'play']; this.pan.t += dt; const u = smooth(clamp(this.pan.t / sec, 0, 1)); this.view = { p: from.p.clone().lerp(to.p, u), q: from.q.clone().slerp(to.q, u), f: from.f + (to.f - from.f) * u, ox: from.ox + (to.ox - from.ox) * u, oy: from.oy + (to.oy - from.oy) * u }; this.look(this.view); if (u >= 1) { this.pan = null; this.view = to; this.look(to); this.placeHand(0); } return; }
    if (this.mode === 'home') { const h = this.home, t = this.still ? 0 : this.clock; c.p.copy(h.p); c.p.x += Math.sin(t * 0.16) * 1.3; c.p.y += Math.sin(t * 0.21) * 0.5; c.q = h.q; c.f = h.f; c.ox = h.ox; c.oy = h.oy; return this.look(c); }
    const was = this.lean, moved = was !== this.leanTo || this.shake > 0 || this.kick > 0;
    if (moved) {
      this.lean += (this.leanTo - was) * (1 - Math.exp(-dt * (this.leanTo ? 5 : 3.5))); if (Math.abs(this.leanTo - this.lean) < 0.002) this.lean = this.leanTo;
      this.shake = this.shake < 0.02 ? 0 : this.shake * Math.exp(-dt * 13); this.kick = this.kick < 0.02 ? 0 : this.kick * Math.exp(-dt * 6);
      c.p.lerpVectors(v.p, this.stage, this.lean).addScaledVector(v.dir, this.kick); c.p.x += (Math.random() - 0.5) * this.shake * 0.07; c.p.y += (Math.random() - 0.5) * this.shake * 0.11; c.q = v.q; c.f = v.f; c.ox = v.ox; c.oy = v.oy; this.look(c);
    }
    // In the win show the table gets darker, so the tiles of the winner shine.
    const u = this.post.final.uniforms;
    if (this.dim !== this.dimTo) { this.dim += (this.dimTo - this.dim) * (1 - Math.exp(-dt * 6)); if (Math.abs(this.dimTo - this.dim) < 0.004) this.dim = this.dimTo; u.g0.value.x = LOOK.exposure * (1 - 0.45 * this.dim); u.g1.value.z = LOOK.vignette * (1 + 0.9 * this.dim); }
    if (this.flash > 0 || u.flash.value > 0) { this.flash = Math.max(0, this.flash - dt * 0.9); u.flash.value = this.still ? 0 : this.flash; }
  }
  // The place of the camera for the win show. The own table comes closer and lower, because the hand is gone. For another player the camera moves to that side.
  leanFor(rel, own) {
    const { p, dir, far, q, f } = this.play, side = [0, 1, 0, -1][rel], up = V(0, 1, 0).applyQuaternion(q), screen = 2 * Math.tan((f * PI) / 360) * far;
    this.stage.copy(p).addScaledVector(dir, far * (own ? 0.13 : 0.07)).addScaledVector(up, screen * (own ? 0.085 : rel === 2 ? 0.035 : 0.01)); this.stage.x += side * screen * 0.03; this.leanTo = 1;
  }

  // The scene with glow and color grading, and then the own tiles on top.
  paint(dt) {
    const r = this.renderer; this.time = (this.time + dt) % 3600; r.info.reset();
    this.post.render(this.scene, this.camera, this.still ? 0 : this.time);
    this.moveRack(dt); r.autoClear = false; r.clearDepth(); r.render(this.front, this.eye); r.autoClear = true;
  }

  // ---------- The rack of the own tiles: carved wood with a brass edge. One step for each row. ----------

  buildRack() {
    const { rows, h } = this, { tw, th, line, wide, per, gap, apart, top } = rows, W = per * tw + (per - 1) * gap + apart + Math.max(14, tw * 0.5), n = wide ? 1 : 2, back = -(tw * TD) / 2 - 7, face = (tw * TD) / 2, b = new Batch(), px = 1 / 340;
    this.rack.children.forEach((m) => m.geometry.dispose()); this.rack.clear();
    const add = (w, y, d, x, at, z, r, m, tint, c = 2) => b.add(boxUV(box(w, y, d, c), px, x, z), m, new THREE.Matrix4().makeTranslation(0, -r * line, 0).multiply(new THREE.Matrix4().makeRotationX(-0.13)).multiply(new THREE.Matrix4().makeTranslation(x, at, z)), 0, 1, tint);
    for (let r = 0; r < n; r++) {
      add(W, th + (r ? 2 : 11), 12, 0, -th / 2, back - 6, r, this.wood, '#ffffff'); if (!r) add(W + 2, 2.4, 14, 0, th / 2 + 11, back - 6, r, this.brass, '#ffd98a', 1);
      add(W, 5, tw * TD + 16, 0, -th / 2 - 5.5, 1, r, this.wood, '#c9a48c'); add(W, 7, 4, 0, -th / 2 - 5.5, face + 6, r, this.wood, '#e6cdb8', 1.5); add(W, 3, 1.8, 0, -th / 2 - 3, face + 8.2, r, this.brass, '#ffe0a0', 0.8);
    }
    const y1 = top + th / 2, foot = h - y1 - (n - 1) * line - th / 2 + 26; add(W, foot, 10, 0, -th / 2 - 5 - foot, face - 1, n - 1, this.wood, '#a8846c');
    for (const k of [-1, 1]) for (let r = 0; r < n; r++) { add(9, th + (r ? 9 : 20), tw * TD + 26, (k * (W + 9)) / 2, -th / 2 - 7, 1, r, this.wood, '#8a6248', 4); if (!r) add(10, 3, tw * TD + 27, (k * (W + 9)) / 2, th / 2 + 12.5, 1, r, this.brass, '#ffd98a', 1.2); }
    b.build(this.rack, { cast: false, receive: false }); this.wood.userData.u.uRack.value.set(W / 2, th / 2, line, back);
    this.look(this.play); const at = this.held(this.w / 2, y1, 1, FRONT); this.look(this.view); this.rack.scale.setScalar(at.s); this.rackAt = { y: at.p.y, down: (h - top + 60) * at.s, step: line / (h - top + 60) }; this.rack.position.copy(at.p); this.rack.position.y -= (1 - this.rackK) * this.rackAt.down;
  }
  // The rack comes from below when the game starts, and it goes away when the own tiles fly to the win show.
  moveRack(dt) {
    const { rackAt, span } = this, on = this.mode === 'play' && !this.pan && !this.M.show?.away ? 1 - this.low * rackAt.step : 0;
    if (this.rackK !== on) { this.rackK += (on - this.rackK) * (1 - Math.exp(-dt * (on ? 11 : 6))); if (Math.abs(on - this.rackK) < 0.003 || this.still) this.rackK = on; this.rack.position.y = rackAt.y - (1 - this.rackK) * rackAt.down; }
    this.rack.visible = this.rackK > 0.02; if (!this.rack.visible) return;
    const u = this.wood.userData.u.uSpan.value, k = Math.min(1, dt * 14); u.x += (span[0] - u.x) * k; u.y += (span[1] - u.y) * k; u.z += (span[2] - u.z) * k; u.w += (span[3] - u.w) * k;
  }

  draw(dt) {
    const { M, all, wave, clock, still } = this, w = M.wall, n = w.length, pulse = still ? 0.9 : 0.65 + 0.35 * Math.sin(clock * 5), ends = this.mode === 'play' && !(this.dealing > clock), star = M.show?.star || null, waves = clock - wave.t < 1;
    const front = n ? w[0] : null, back = n > 1 && w[n - 1].at >> 1 === w[n - 2].at >> 1 ? w[n - 2] : n ? w[n - 1] : null; let moving = waves;
    this.table.begin(); this.hand.begin();
    for (let i = 0; i < all.length; i++) {
      const s = all[i], o = s.to; let y = 0, size = 1;
      if (o) {
        moving = true; o.t += dt; const u = clamp(o.t / o.sec, 0, 1), k = o.ease(u), bow = Math.sin(u * PI);
        s.p.lerpVectors(o.fp, o.p, k); if (!s.cam) y = bow * o.arc; s.q.slerpQuaternions(o.fq, o.q, k); if (o.spin && u < 1) s.q.premultiply(Q1.setFromAxisAngle(AXIS_Y, bow * 0.8 * o.spin)); s.s = o.fs + (o.s - o.fs) * k; size += bow * o.pop;
        if (u >= 1) s.to = null;
      }
      if (waves && !s.cam) { const d = Math.hypot(s.p.x - wave.x, s.p.z - wave.z), t = (clock - wave.t - d / 26) / 0.2; if (t > 0 && t < 1 && d < wave.far) y += wave.a * Math.sin(t * PI) * (1 - d / wave.far); }
      if (s === front && this.asking === this.queue[0]?.n && this.waiting) { s.hot = clock + 0.5; if (!still) { y += 0.35 * Math.abs(Math.sin(clock * 4)); moving = true; } }
      const shown = s === this.focus?.s, hot = (shown ? this.asked() : s === M.last) || (s === star && s.up > 0), end = ends && (s === front || s === back), flare = s.hot > clock ? Math.min(1, (s.hot - clock) * 2) : 0;
      s.edge = Math.max(flare, hot ? pulse : end ? 0.85 : s === this.tip ? 0.9 : 0); s.hue = hot || flare || s === front ? 0 : s === back ? 1 : 2; s.light = (hot ? 0.16 * pulse : s === this.picked ? 0.06 : 0) + flare * 0.34; s.joker = s.face >= 0 && M.jokers.includes(s.face) && (s.cam ? 0.5 - s.q.x ** 2 - s.q.y ** 2 : s.q.y * s.q.z - s.q.w * s.q.x) > 0.05; // only while the face looks to the player or up: a hidden joker stays a secret
      V1.copy(s.p); V1.y += y; M1.compose(V1, s.q, S1.setScalar(s.s * size));
      (s.cam ? this.hand : this.table).put(M1, s);
    }
    this.table.end(); this.hand.end(); this.tray.visible = Boolean(M.mark);
    if (moving || this.frame++ % 3 === 0) this.renderer.shadowMap.needsUpdate = true; // the lamp swings slowly, so the shadows need fewer frames when no tile moves
  }

  /** Places of the two ends of the wall on the screen */
  ends() {
    const w = this.M.wall; if (this.mode !== 'play' || this.pan || !w.length || this.dealing > this.clock) return null;
    for (let i = 0; i < 2; i++) { const s = w[i ? w.length - 1 : 0]; V1.copy(s.p).setY(1.6); this.project(V1, this.marks[i]); }
    return this.marks;
  }
}
const clonePose = ({ p, q, s, cam = false }) => ({ p: p.clone(), q: q.clone(), s, cam });
