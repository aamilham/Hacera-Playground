// The 3D view: tiles, layout, camera, and animations. It follows the public events of the room and never decides anything.
import { Post } from '../golf/render/post.js';
import { mat } from '../golf/render/gl.js';
import { box } from '../golf/render/geo.js';
import { THREE, Hut, skin } from './scene.js';
import { COLS, ROWS, sheetUrl } from './faces.js';
import { winGroups } from './engine.js';

const TW = 1, TH = 1.34, TD = 0.8, SPLIT = -0.06; // size of a tile, and the border between the two colors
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

// ---------- Tiles: two instanced meshes, one on the table and one in the hand of the player ----------

function tileGeometry(r = 0.1, n = 3) {
  const g = new THREE.BoxGeometry(TW, TH, TD, n * 2 + 1, n * 2 + 1, n * 2 + 1), p = g.attributes.position, N = g.attributes.normal, half = [TW / 2, TH / 2, TD / 2], v = V(0, 0, 0), c = V(0, 0, 0);
  // Move the rows of points into the rounded edge.
  const snap = (x, h) => { const k = Math.round(((x / h + 1) / 2) * (n * 2 + 1)); return k <= n ? -h + r * (1 - Math.cos((k / n) * (PI / 2))) : h - r * (1 - Math.cos(((n * 2 + 1 - k) / n) * (PI / 2))); };
  for (let i = 0; i < p.count; i++) {
    v.set(snap(p.getX(i), half[0]), snap(p.getY(i), half[1]), snap(p.getZ(i), half[2]));
    c.set(clamp(v.x, r - half[0], half[0] - r), clamp(v.y, r - half[1], half[1] - r), clamp(v.z, r - half[2], half[2] - r));
    v.sub(c); if (v.lengthSq() < 1e-9) v.set(N.getX(i), N.getY(i), N.getZ(i)); v.normalize();
    N.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
  }
  g.deleteAttribute('uv');
  return g;
}

// Colors of a tile: ivory with the picture in front, jade at the back. aFx: brightness, strength of the colored edge, darkness, color of the edge.
const TILE_V = 'attribute float aFace; attribute vec4 aFx; varying vec3 vP; varying vec3 vO; varying vec4 vFx; varying float vFace;';
const TILE_VM = 'vP = position; vO = normal; vFx = aFx; vFace = aFace;';
const TILE_F = /* glsl */`
uniform sampler2D uAtlas; varying vec3 vP; varying vec3 vO; varying vec4 vFx; varying float vFace;
vec3 edgeColor() { return vFx.w < 0.5 ? vec3(1.0, 0.62, 0.05) : vFx.w < 1.5 ? vec3(1.0, 0.25, 0.55) : vec3(0.15, 0.9, 0.45); }
float rim() { vec2 e = abs(vP.xy) / vec2(${(TW / 2).toFixed(3)}, ${(TH / 2).toFixed(3)}); return max(smoothstep(0.80, 0.87, e.x), smoothstep(0.85, 0.90, e.y)) * step(0.0, vP.z); }
vec3 tileColor() {
  vec2 uv = vP.xy / vec2(${TW.toFixed(2)}, ${TH.toFixed(2)}) + 0.5;
  float cell = max(vFace, 0.0), col = mod(cell, ${COLS}.0), line = floor(cell / ${COLS}.0);
  vec4 f = texture2D(uAtlas, vec2((col + clamp(uv.x, 0.01, 0.99)) / ${COLS}.0, 1.0 - (line + 1.0 - clamp(uv.y, 0.01, 0.99)) / ${ROWS}.0), -0.7);
  vec3 jade = mix(vec3(0.004, 0.120, 0.070), vec3(0.020, 0.330, 0.175), smoothstep(-0.42, 0.0, vP.z) * 0.6 + 0.4 * smoothstep(0.9, 0.2, length(vP.xy)));
  vec3 c = mix(jade, vec3(0.93, 0.87, 0.74), smoothstep(${SPLIT - 0.008}, ${SPLIT + 0.008}, vP.z)); c *= 1.0 - 0.45 * exp(-pow((vP.z - (${SPLIT})) / 0.018, 2.0));
  if (vFace >= 0.0) c = mix(c, f.rgb, f.a * smoothstep(0.55, 0.8, vO.z));
  c = mix(c, edgeColor(), rim() * vFx.y);
  return c * (1.0 - vFx.z);
}`;

function tileMaterials(atlas) {
  const uAtlas = { value: atlas };
  const table = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, envMapIntensity: 0.9 });
  table.onBeforeCompile = (s) => {
    s.uniforms.uAtlas = uAtlas;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${TILE_V}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${TILE_VM}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${TILE_F}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = tileColor();')
      // The picture side is matte, so the lamp never hides it. The edges and the green back shine, with cold moonlight on the far side.
      .replace('#include <roughnessmap_fragment>', 'float front = smoothstep(0.75, 0.95, vO.z); float roughnessFactor = mix(0.24, 0.72, front);')
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular *= 1.0 - front * 0.92; reflectedLight.indirectSpecular *= 1.0 - front * 0.9;')
      .replace('#include <emissivemap_fragment>', 'float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0); totalEmissiveRadiance += diffuseColor.rgb * (0.22 + vFx.x) + vec3(0.10, 0.16, 0.26) * fres * (1.0 - front) + edgeColor() * vFx.y * rim() * 0.9;');
  };
  // The own tiles are close to the eye. They have a fixed soft light, so they are always bright.
  const hand = new THREE.ShaderMaterial({
    uniforms: { uAtlas }, vertexShader: `${TILE_V} varying vec3 vN; void main() { ${TILE_VM} mat4 m = instanceMatrix; vN = normalize(normalMatrix * mat3(m) * normal); gl_Position = projectionMatrix * modelViewMatrix * m * vec4(position, 1.0); }`,
    fragmentShader: `${TILE_F} varying vec3 vN; void main() { vec3 n = normalize(vN), c = tileColor(); float l = 0.50 + 0.50 * max(dot(n, normalize(vec3(-0.25, 0.60, 0.80))), 0.0), front = smoothstep(0.75, 0.97, vO.z), h = pow(max(dot(n, normalize(vec3(-0.18, 0.62, 0.76))), 0.0), 38.0);
      c *= l * mix(vec3(0.98, 0.95, 0.90), vec3(1.10, 1.04, 0.94), 0.5 + 0.5 * vP.y) * (1.0 + vFx.x); // warm light from above
      c += (vec3(1.0, 0.86, 0.62) * h * 0.55 + vec3(0.05, 0.09, 0.17) * pow(1.0 - max(n.z, 0.0), 2.0)) * (1.0 - front * 0.85); // shine on the edges
      c += vec3(1.0, 0.95, 0.85) * front * 0.05 * smoothstep(0.10, 0.0, abs(vP.x * 0.55 + vP.y - 0.42)) ; gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}`
  });
  return [table, hand];
}

class Tiles extends THREE.InstancedMesh {
  constructor(geo, mat, n) {
    super(geo.clone(), mat, n);
    this.face = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.fx = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.geometry.setAttribute('aFace', this.face); this.geometry.setAttribute('aFx', this.fx);
    this.frustumCulled = false; this.n = 0;
    for (const a of [this.instanceMatrix, this.face, this.fx]) a.setUsage(THREE.DynamicDrawUsage);
  }
  begin() { this.n = 0; }
  put(m, s) { const i = this.n++; m.toArray(this.instanceMatrix.array, i * 16); this.face.array[i] = s.face; this.fx.array.set([s.light, s.edge, s.dim, s.hue], i * 4); }
  end() { this.count = this.n; this.visible = this.n > 0; for (const a of [this.instanceMatrix, this.face, this.fx]) a.needsUpdate = true; }
}

// ---------- Small particles: petals, dust, feathers, confetti ----------

class Bits extends THREE.Points {
  constructor(n = 160) {
    const g = new THREE.BufferGeometry();
    for (const [k, s] of [['position', 3], ['color', 3], ['look', 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s));
    super(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPx: { value: 1 } },
      vertexShader: 'attribute vec3 color, look; uniform float uPx; varying vec3 c, l; void main() { c = color; l = look; vec4 m = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * look.x * 1000.0 / -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying vec3 c, l; void main() { vec2 p = gl_PointCoord - 0.5; float a = l.z, s = sin(a), k = cos(a); p = mat2(k, -s, s, k) * p; float d = length(p * vec2(1.0, 1.9)); float e = smoothstep(0.5, 0.42, d) * l.y; if (e < 0.02) discard; gl_FragColor = vec4(c * (1.05 - d * 0.7), e);\n#include <colorspace_fragment>\n}' }));
    this.frustumCulled = false; this.list = []; this.max = n; this.color = new THREE.Color();
  }
  burst(at, colors, n, { up = 5, spread = 4, size = 0.4, life = 0.9, fall = 9 } = {}) {
    for (let i = 0; i < n && this.list.length < this.max; i++) this.list.push({ p: at.clone(), v: V((Math.random() - 0.5) * spread * 2, up * (0.5 + Math.random() * 0.7), (Math.random() - 0.5) * spread * 2), c: colors[i % colors.length], size: size * (0.6 + Math.random() * 0.7), t: 0, life: life * (0.7 + Math.random() * 0.5), a: Math.random() * 6, w: (Math.random() - 0.5) * 9, fall });
  }
  update(dt, px) {
    this.material.uniforms.uPx.value = px;
    this.list = this.list.filter((b) => { b.t += dt; b.v.y -= b.fall * dt; b.v.multiplyScalar(1 - dt * 1.6); b.p.addScaledVector(b.v, dt); b.a += b.w * dt; return b.t < b.life; });
    const { position, color, look } = this.geometry.attributes;
    this.list.forEach((b, i) => { b.p.toArray(position.array, i * 3); this.color.set(b.c).toArray(color.array, i * 3); look.array.set([b.size, Math.min(1, (1 - b.t / b.life) * 2.5), b.a], i * 3); });
    this.geometry.setDrawRange(0, this.list.length); this.visible = this.list.length > 0;
    for (const a of [position, color, look]) a.needsUpdate = true;
  }
}

// ---------- Layout: where every tile lies. Seats are relative: 0 me, 1 right, 2 opposite, 3 left ----------

const PX = 1.05, PZ = 1.42, RACK = 0.8, SET = 0.88; // distance of discards, and the scale of the racks and the sets
// Columns and rows of the discards in front of the player, and of the discards at the sides. Pairs of wall tiles on the long and short sides, and their scale.
const SHAPES = { wide: [[12, 2], [5, 5], [30, 6], 0.8], tall: [[8, 3], [3, 7], [11, 25], 0.8], short: [[9, 3], [4, 5], [14, 22], 0.7] };
class Layout {
  constructor(shape) {
    const wide = shape === 'wide'; this.shape = shape; this.wide = wide;
    [this.mid, this.side, this.walls, this.wallScale] = SHAPES[shape];
    const hs = this.side[1] * PZ, hm = this.mid[1] * PZ, wm = this.mid[0] * PX, ws = this.side[0] * PX;
    this.Zi = wide ? Math.max(hm + 0.15, hs / 2) : hs / 2 + 0.15 + hm; this.Xi = wide ? wm / 2 + 0.3 + ws : Math.max(wm / 2, ws + 0.3);
    this.midZ = wide ? 0.2 : hs / 2 + 0.15; // edge of the own discards next to the center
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
  discard(rel, i, n) {
    const [cols, rows] = rel % 2 ? this.side : this.mid, r = Math.min(rows - 1, Math.floor(i / cols)), c = i - r * cols, last = n - (rows - 1) * cols, width = cols * PX;
    const step = r === rows - 1 && last > cols ? (width - PX) / (last - 1) : PX; // the last row gets tighter when it is full
    const x = (c * step + PX / 2) - width / 2, y = TD / 2 + (step < PX ? c * 0.02 : 0);
    if (rel === 0) return { p: V(x, y, this.midZ + (r + 0.5) * PZ), q: UP, s: 1 };
    if (rel === 2) return { p: V(x, y, -this.midZ - (r + 0.5) * PZ), q: UP, s: 1 };
    return { p: V((rel === 1 ? 1 : -1) * (this.Xi - width / 2) + x, y, (r + 0.5 - rows / 2) * PZ), q: UP, s: 1 };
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
  /** Where the things of a player are, for the light on the table and the chicken */
  seat(rel) { return [V(0, 0, this.midZ + (this.mid[1] * PZ) / 2), V(this.Xi - (this.side[0] * PX) / 2, 0, 0), V(0, 0, -this.midZ - (this.mid[1] * PZ) / 2), V(-this.Xi + (this.side[0] * PX) / 2, 0, 0)][rel]; }
  area(rel) { return rel % 2 ? [this.side[0] * PX + 0.3, this.side[1] * PZ + 0.3] : [this.mid[0] * PX + 0.3, this.mid[1] * PZ + 0.3]; }
}

// ---------- The view ----------

export class View {
  constructor(canvas, { onEvent = () => {}, onFrame = () => {}, onQuality = () => {} } = {}) {
    Object.assign(this, { canvas, onEvent, onFrame, onQuality, still: false, sort: true, level: 'high', auto: true, frames: [], queue: [], free: 0, clock: 0, last: 0, key: '', seen: 0, picked: null, tip: null, hold: null, mode: 'home', shake: 0, expected: null, time: 0, sceneAt: null });
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setClearColor('#05070f'); r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 700); this.scene.add(this.camera);
    this.post = new Post(r); this.post.setLook(LOOKS.home); this.hut = new Hut(this.scene, r); this.post.sunDir = this.hut.moon; this.bits = new Bits(); this.scene.add(this.bits);
    this.atlas = new THREE.Texture(); this.atlas.colorSpace = THREE.SRGBColorSpace; this.atlas.anisotropy = 8;
    const geo = tileGeometry(), [a, b] = tileMaterials(this.atlas);
    this.table = new Tiles(geo, a, 170); this.table.castShadow = this.table.receiveShadow = true; this.scene.add(this.table);
    // The own tiles are drawn after the post-processing and in full sharpness. This eye never moves, so their places are fixed on the screen.
    this.hand = new Tiles(geo, b, 40); this.front = new THREE.Scene(); this.eye = new THREE.PerspectiveCamera(); this.front.add(this.hand);
    this.front.environment = this.scene.environment; this.front.environmentIntensity = 0.5; const key = new THREE.DirectionalLight('#ffd6a0', 2.4); key.position.set(-3, 8, 7); this.front.add(key, new THREE.HemisphereLight('#7f9bd0', '#3a2418', 0.9));
    this.rack = new THREE.Mesh(box(1, 1, 1, 0.02), skin(mat({ solid: true, color: '#4a2c18', roughness: 0.32 }), 'wood', { color: '#c79b78' })); this.front.add(this.rack); this.lips = [0, 1].map(() => { const m = new THREE.Mesh(this.rack.geometry, mat({ solid: true, color: '#c98a35', roughness: 0.3, metalness: 0.75 })); this.front.add(m); return m; });
    // The light on the side of the player whose turn it is
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } }, vertexShader: 'varying vec2 u; void main() { u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 u; uniform float uK; void main() { vec2 a = abs(u); float e = max(a.x, a.y); float line = smoothstep(0.90, 0.95, e) * smoothstep(1.0, 0.98, e); gl_FragColor = vec4(vec3(1.0, 0.50, 0.11) * (line * 0.75 + 0.030 * smoothstep(1.0, 0.2, e)) * uK, 1.0); }' }));
    this.spot.rotation.x = -PI / 2; this.spot.position.y = 0.03; this.scene.add(this.spot);
    this.blank(); this.resize();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.size = ''; this.resize(); });
    this.tick = this.tick.bind(this); requestAnimationFrame(this.tick);
  }

  blank() { this.M = { wall: [], hands: [[], [], [], []], melds: [[], [], [], []], flowers: [[], [], [], []], discards: [[], [], [], []], drawn: null, open: false, turn: -1, show: null }; this.all = []; }

  /** Take all tiles from the table: the match is over. */
  clear() { this.key = ''; this.queue = []; this.steps = null; this.dealing = 0; this.expected = null; this.picked = this.hold = this.tip = null; this.blank(); this.hut.chicken.rest(); }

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
    const q = QUALITY[level], L = this.hut.light;
    this.shadows ??= this.shadowsWork(); L.castShadow = this.shadows && q.shadow > 0; if (q.shadow) L.shadow.mapSize.setScalar(q.shadow); L.shadow.map?.dispose(); L.shadow.map = null;
    this.size = ''; this.resize(); this.onQuality(level, auto);
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, dpr = Math.min(devicePixelRatio || 1, QUALITY[this.level].dpr), size = `${w} ${h} ${dpr}`;
    if (size === this.size) return;
    this.size = size; this.w = w; this.h = h;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); { const q = QUALITY[this.level], k = Math.min(dpr, q.scene); this.post.resize(w * k, h * k, q); }
    this.grid();
    const wide = w > h, shape = wide ? 'wide' : (this.rows.bottom - this.rows.sky) / w > 1.15 ? 'tall' : 'short';
    if (this.L?.shape !== shape) { this.L = new Layout(shape); this.hut.fit(this.L.X, this.L.Z0, this.L.Z1, wide); }
    this.fit(); this.place(0);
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
    for (let i = 0; i < 4; i++) { const t = performance.now(); this.paint(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i) ms += (performance.now() - t) / 3; }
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
    this.play = { p: cam.position.clone(), q: cam.quaternion.clone(), f: cam.fov, ox: 0, oy: (box[1] + box[3]) / 2 - (top + bottom) / 2 };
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
    this.mode = mode; this.post.setLook(LOOKS[mode === 'home' ? 'home' : 'play']); if (!sec) { this.pan = null; this.view = this[mode]; return this.look(this.view); }
    this.pan = { from: { ...this.view, p: this.view.p.clone(), q: this.view.q.clone() }, t: 0, sec: this.still ? 0.01 : sec };
  }

  /** Place in CSS pixels of a point on the table */
  project(p) { const q = p.clone().project(this.camera); return { x: ((q.x + 1) / 2) * this.w, y: ((1 - q.y) / 2) * this.h }; }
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
  /** Place of tile i of n in CSS pixels. apart: the last tile is the drawn one. */
  slot(i, n, apart) {
    const { per, gap, tw, th, line, top, wide } = this.rows, first = wide ? n : Math.max(Math.ceil(n / 2), n - per), r = i < first ? 0 : 1, c = r ? i - first : i, count = r ? n - first : first;
    const extra = apart && (r || wide) ? this.rows.apart : 0, width = count * tw + (count - 1) * gap + extra, x = this.w / 2 - width / 2 + c * (tw + gap) + (apart && i === n - 1 ? extra : 0);
    return { x, y: top + (wide ? 0 : r * line), w: tw, h: th };
  }

  // ---------- Moving tiles ----------

  sprite(face = -1, pose = { p: V(0, 1, 0), q: DOWN, s: 1 }) { const s = { face, light: 0, edge: 0, dim: 0, hue: 0, ...clonePose(pose), to: null }; this.all.push(s); return s; }

  /** Move a tile to a pose. sec 0: at once. */
  move(s, to, sec = 0.3, { arc = 0, delay = 0, ease = smooth, spin = 0 } = {}) {
    const cam = Boolean(to.cam);
    if (cam !== Boolean(s.cam)) { // keep the place on the screen when the tile changes between the table and the hand
      const m = this.camera.matrixWorld, q = this.camera.quaternion;
      if (cam) { s.p.applyMatrix4(m.clone().invert()); s.q.premultiply(q.clone().invert()); } else { s.p.applyMatrix4(m); s.q.premultiply(q); }
      s.cam = cam;
    }
    if (this.still) { sec = Math.min(sec, 0.12); arc = 0; spin = 0; }
    if (sec <= 0) { s.p.copy(to.p); s.q.copy(to.q); s.s = to.s; s.to = null; return; }
    if (s.to && s.to.p.distanceToSquared(to.p) < 1e-6 && s.to.q.angleTo(to.q) < 1e-3 && !delay) { s.to.s = to.s; return; } // it is already on the way
    if (!s.to && s.p.distanceToSquared(to.p) < 1e-6 && s.q.angleTo(to.q) < 1e-3 && Math.abs(s.s - to.s) < 1e-4) return;
    s.to = { p: to.p.clone(), q: to.q.clone(), s: to.s, fp: s.p.clone(), fq: s.q.clone(), fs: s.s, t: -delay, sec, arc, ease, spin };
  }

  /** Give every tile its place. skip: tiles that already move in a special way. */
  place(sec = 0.28, skip = new Set()) {
    const { M, L } = this; if (!L || !this.all.length) return;
    const go = (s, pose, o) => { if (s && pose && !skip.has(s)) this.move(s, pose, sec, o); };
    M.wall.forEach((s) => go(s, L.wall(s.at)));
    for (let r = 0; r < 4; r++) {
      const n = M.discards[r].length; M.discards[r].forEach((s, i) => go(s, L.discard(r, i, n)));
      const own = L.own(r, M.melds[r], M.flowers[r], r ? M.hands[r] : [], M.open);
      M.melds[r].forEach((m, k) => m.t.forEach((s, i) => go(s, own.melds[k][i]))); M.flowers[r].forEach((s, i) => go(s, own.flowers[i]));
      if (r && !(M.show && M.show.rel === r)) M.hands[r].forEach((s, i) => go(s, own.hand[i]));
    }
    if (!(M.show && M.show.rel === 0)) this.placeHand(sec, skip);
    if (M.show) this.placeShow(sec);
  }

  placeHand(sec = 0.2, skip = new Set()) {
    const { M } = this, hand = M.hands[0], n = hand.length;
    hand.forEach((s, i) => {
      if (skip.has(s)) return;
      const r = this.slot(i, n, Boolean(M.drawn)), up = s === this.picked ? 1 : 0, drag = this.hold?.s === s ? this.hold : null;
      this.move(s, this.held(r.x + r.w / 2 + (drag?.dx || 0), r.y + r.h / 2 - up * r.h * 0.2 + (drag?.dy || 0), r.w * (up ? 1.1 : 1), this.v.you < 0 ? HIDDEN : HELD, up || drag ? 13 : 14), drag ? 0 : sec, { ease: out });
    });
  }

  // Order of the own tiles: sorted, with the drawn tile at the end. Without sorting, the order of the player stays.
  arrange() {
    const h = this.M.hands[0], d = this.M.drawn;
    if (this.sort) h.sort((a, b) => (a === d) - (b === d) || a.face - b.face);
    else if (d) { h.splice(h.indexOf(d), 1); h.push(d); }
  }

  // ---------- Following the room ----------

  /** v: the view of the room (see viewFor in room.js). Plays all new events, or shows the state at once. */
  sync(v) {
    this.v = v;
    if (v.status !== 'playing') { if (this.key) this.clear(); return; }
    const base = v.you >= 0 ? v.you : v.next ?? 0, key = `${v.code}|${v.match}|${v.round}|${base}`;
    this.base = base;
    const fresh = v.log.filter((e) => e.n > this.seen);
    if (key !== this.key) {
      this.key = key; this.queue = []; this.expected = null; this.seen = v.log.at(-1)?.n || 0;
      const flowers = v.log.filter((e) => e.k === 'flower').length; // show the deal only when it has just started
      if (v.phase === 'deal' && v.log[0]?.k === 'deal' && v.ends - v.now > 1900 + flowers * 700) { this.go('play', 1.4); return this.deal(v, v.log.slice(1)); }
      this.go('play', 0); return this.rebuild(v); // the page is new, or the person joined in the middle of a round
    }
    if (!fresh.length) return void (this.queue.length || this.check());
    if (fresh[0].n > this.seen + 1 || this.queue.length + fresh.length > 20) { this.seen = fresh.at(-1).n; return this.rebuild(v); }
    this.seen = fresh.at(-1).n; this.queue.push(...fresh.map((e) => ({ ...e, v })));
  }
  rel(s) { return (s - this.base + 4) % 4; }

  /** Show the state of the room without an animation. */
  rebuild(v = this.v) {
    this.queue = []; this.free = 0; this.expected = null; this.picked = this.hold = null; this.blank();
    const M = this.M, list = (tiles) => tiles.map((t) => this.sprite(t ?? -1)), front = 144 - v.wall.n - v.wall.back;
    if (!v.result) for (let i = front; i < 144 - v.wall.back; i++) { const s = this.sprite(); s.at = i; M.wall.push(s); }
    v.players.forEach((p, i) => {
      const r = this.rel(i);
      M.discards[r] = list(p.discards); M.flowers[r] = list(p.flowers); M.melds[r] = p.melds.map((m) => ({ k: m.k, closed: m.closed, t: list(m.t) }));
      M.hands[r] = i === v.you ? list(v.me.hand) : list(v.result ? v.result.hands[i] : Array(p.hand).fill(-1));
    });
    M.open = Boolean(v.result); M.last = v.last ? M.discards[this.rel(v.last.s)].at(-1) : null;
    this.mark(v); this.arrange(); this.place(0); this.onEvent('shown', { v });
  }
  mark(v) { const t = v.me?.drawn; this.M.drawn = t === null || t === undefined ? null : this.M.hands[0].findLast((s) => s.face === t) || null; }

  // The model must be the same as the room when nothing moves any more.
  check() {
    const { M, v } = this; if (!v || v.status !== 'playing' || this.expected) return;
    const same = (a, b) => a.length === b.length && a.every((s, i) => (b[i] ?? -1) === s.face), sorted = (a) => [...a].sort((x, y) => x - y).join();
    const ok = M.wall.length === (M.open ? 0 : v.wall.n) && v.players.every((p, i) => { const r = this.rel(i); return same(M.discards[r], p.discards) && same(M.flowers[r], p.flowers) && M.hands[r].length === p.hand && M.melds[r].length === p.melds.length && M.melds[r].every((m, k) => m.t.length === p.melds[k].t.length && (r || m.t.every((s) => p.melds[k].t.includes(s.face)))); })
      && (v.you < 0 || sorted(M.hands[0].map((s) => s.face)) === sorted(v.me.hand));
    if (!ok) { console.warn('mahjong: the picture did not match the room', v.phase, v.step); this.rebuild(v); return; }
    const d = M.drawn; this.mark(v); if (this.picked || this.hold) { if (d && M.hands[0].includes(d) && M.drawn?.face === d.face) M.drawn = d; } if (d !== M.drawn) { this.arrange(); this.place(0.2); }
  }

  // ---------- Events ----------

  deal(v, events) {
    // The hand before the flowers: go back through the events.
    const mine = v.me ? [...v.me.hand] : [], pull = (t) => mine.splice(mine.lastIndexOf(t), 1);
    for (const e of [...events].reverse()) if (e.s === v.you) { if (e.k === 'draw' && e.t !== undefined) pull(e.t); if (e.k === 'flower') mine.push(e.t); if (e.k === 'discard' || e.k === 'chow' || e.k === 'pong' || e.k === 'kong') return this.rebuild(v); }
    if (events.some((e) => !['draw', 'flower'].includes(e.k))) return this.rebuild(v);
    this.blank(); const M = this.M; this.picked = this.hold = null; this.hut.chicken.rest();
    const hands = [0, 1, 2, 3].map((r) => (this.rel(v.first) === r ? 14 : 13));
    for (let i = 0; i < 144; i++) {
      const a = i * 2.4, k = Math.sqrt(i / 144), s = this.sprite(-1, { p: V(Math.cos(a) * k * (this.L.Xi - 0.6), TD / 2 + (i % 3) * 0.05, Math.sin(a) * k * (this.L.Zi - 0.6)), q: DOWN.clone().premultiply(Q(0, i * 1.7, 0)), s: 1 }); s.at = i; M.wall.push(s);
    }
    this.onEvent('shuffle');
    if (this.still) { this.toHands(hands, mine, 0); this.free = this.clock + 0.4; }
    else {
      for (const s of M.wall) { const a = Math.random() * 6; this.move(s, { p: s.p.clone().applyAxisAngle(V(0, 1, 0), 1.5).add(V(Math.cos(a), 0, Math.sin(a))), q: s.q.clone().premultiply(Q(0, a, 0)), s: 1 }, 0.75, { delay: Math.random() * 0.1 }); }
      this.steps = [
        [0.85, () => { this.onEvent('build'); M.wall.forEach((s) => this.move(s, this.L.wall(s.at), 0.42, { arc: 2, delay: (s.at / 144) * 0.42 })); }],
        [1.78, () => { this.onEvent('deal'); this.toHands(hands, mine, 0.34); }]
      ].map(([t, f]) => [this.clock + t, f]);
      this.free = this.clock + 2.85;
    }
    this.queue = events.map((e) => ({ ...e, v })); this.dealing = this.free;
  }
  toHands(hands, mine, sec) {
    const M = this.M, order = [];
    for (let round = 0; round < 4; round++) for (let i = 0; i < 4; i++) { const r = (this.rel(this.v.first) + i) % 4; for (let n = 0; n < (round < 3 ? 4 : hands[r] - 12); n++) order.push([r, round * 4 + i]); }
    const delay = new Map(); for (const [r, d] of order) { const s = M.wall.shift(); M.hands[r].push(s); delay.set(s, d * 0.045); }
    if (this.v.you >= 0) M.hands[0].forEach((s, i) => { s.face = mine[i] ?? -1; });
    this.arrange();
    if (!sec) return this.place(0);
    const own = [1, 2, 3].map((r) => this.L.own(r, [], [], M.hands[r], false).hand);
    for (let r = 1; r < 4; r++) M.hands[r].forEach((s, i) => this.move(s, own[r - 1][i], sec, { arc: 3, delay: delay.get(s) }));
    M.hands[0].forEach((s, i) => { const b = this.slot(i, M.hands[0].length, false); this.move(s, this.held(b.x + b.w / 2, b.y + b.h / 2, b.w), sec, { delay: delay.get(s), ease: out }); });
  }
  /** Finish the shuffle, the wall, and the deal at once. Returns true when there was something to skip. */
  skip() {
    if (!(this.dealing > this.clock) && !this.queue.length) return false;
    if (this.steps) { for (const [, f] of this.steps) f(); this.steps = null; }
    this.dealing = 0; this.rebuild(this.v); return true;
  }

  // Take a tile from the wall. At the back end, the upper tile of the last pair comes first.
  pullWall(back) {
    const w = this.M.wall; if (!w.length) return this.sprite();
    if (!back) return w.shift();
    const a = w.at(-1), b = w.at(-2); return b && a.at >> 1 === b.at >> 1 ? w.splice(-2, 1)[0] : w.pop();
  }

  // Each event changes the model and starts its animation. Returns its length in seconds.
  play_(e) {
    const { M } = this, r = this.rel(e.s ?? 0), hand = M.hands[r], mine = r === 0 && this.v.you >= 0;
    const find = (t) => { const i = mine || M.open ? hand.findLastIndex((s) => s.face === t) : Math.floor(Math.random() * hand.length); const s = hand.splice(i < 0 ? hand.length - 1 : i, 1)[0] || this.sprite(); s.face = t ?? -1; return s; };
    if (e.k === 'draw') {
      const s = this.pullWall(e.back); s.face = e.t ?? -1; s.edge = 0; hand.push(s); M.turn = r; if (mine) { M.drawn = s; this.arrange(); } else M.drawn = null;
      this.onEvent('draw', { ...e, rel: r }); this.place(0.24); s.to && (s.to.arc = mine ? 0 : 2.4);
      return 0.25;
    }
    if (e.k === 'flower') {
      const s = find(e.t); if (M.drawn === s) M.drawn = null; M.flowers[r].push(s);
      const from = s.cam ? s.p.clone().applyMatrix4(this.camera.matrixWorld) : s.p.clone(), own = this.L.own(r, M.melds[r], M.flowers[r], r ? hand : [], M.open).flowers.at(-1);
      this.move(s, own, 0.44, { arc: r ? 4.5 : 1.5, ease: smooth, spin: 1 }); this.place(0.3, new Set([s]));
      const petals = e.t < 38 ? [['#ffffff', '#ffe9a8'], ['#ff5d73', '#d61f3c'], ['#ffd6e4', '#ffc531'], ['#c784ee', '#8a3fc0']][e.t - 34] : [['#8fc4ff', '#4b83c9'], ['#ffcf3a', '#f07c1d'], ['#a8d24a', '#5e8f1a'], ['#ff6b5e', '#ffd23f', '#3c86e0', '#34b36b']][e.t - 38];
      if (!this.still) { this.bits.burst(from, petals, 14, { up: 5, spread: 4, size: 0.62, life: 0.85, fall: 7 }); setTimeout(() => this.bits.burst(own.p.clone(), petals, 12, { up: 4, spread: 3, size: 0.5, life: 0.8, fall: 6 }), 380); }
      this.onEvent('flower', { ...e, rel: r }); return 0.43;
    }
    if (e.k === 'discard') {
      if (this.expected && mine && this.expected.t === e.t) { this.expected = null; return 0; } // the own tap already moved it
      if (this.expected && mine) { this.rebuild(); return 0; } // the time was over, and the room threw another tile
      this.throwTile(r, find(e.t), e); return 0.3;
    }
    if (['chow', 'pong', 'kong'].includes(e.k)) {
      let list;
      if (e.added) { const m = M.melds[r].find((q) => q.k === 'pong' && q.t[0].face === e.t), s = find(e.t); m.k = 'kong'; m.t.push(s); list = [s]; }
      else if (e.closed) { list = [0, 1, 2, 3].map(() => find(e.t)); M.melds[r].push({ k: 'kong', closed: true, t: list }); }
      else {
        const got = M.discards[this.rel(e.from)].pop() || this.sprite(); got.face = e.t; got.edge = 0;
        const need = [...e.tiles]; need.splice(need.indexOf(e.t), 1);
        list = [got, ...need.map(find)].sort((a, b) => a.face - b.face); M.melds[r].push({ k: e.k, t: list });
      }
      M.drawn = null; M.last = null; M.turn = r; if (mine) this.arrange();
      this.place(0.34); for (const s of list) if (s.to) { s.to.arc = 2.6; s.to.ease = slam; }
      setTimeout(() => this.thud(0.5), 320);
      this.onEvent(e.k, { ...e, rel: r }); return 0.45;
    }
    if (e.k === 'end') {
      const { result } = e.v; M.last = null; M.drawn = null; M.turn = -1; this.clearWall();
      if (e.s === null || !result?.hands) { M.open = Boolean(result?.hands); this.reveal(result); this.place(0.4); this.onEvent('empty', e); return 0.4; }
      if (e.how === 'discard') { const s = M.discards[this.rel(e.from)].pop() || this.sprite(e.t); s.edge = 0; hand.push(s); }
      if (e.how === 'kong') { const m = M.melds[this.rel(e.from)].find((q) => q.k === 'kong' && q.t[0].face === e.t); if (m) { m.k = 'pong'; hand.push(m.t.pop()); } }
      this.reveal(result); M.open = true; this.picked = this.hold = null;
      this.show(r, e, result); return 0.2;
    }
    return 0;
  }
  clearWall() { const w = new Set(this.M.wall); this.all = this.all.filter((s) => !w.has(s)); this.M.wall = []; }
  // The round is over, so the room shows all hands.
  reveal(result) { if (result?.hands) result.hands.forEach((h, i) => { const r = this.rel(i), list = this.M.hands[r]; if (i !== this.v.you) h.forEach((t, k) => { if (list[k]) list[k].face = t; }); list.sort((a, b) => a.face - b.face); }); }

  throwTile(r, s, e) {
    const { M } = this; M.discards[r].push(s); M.last = s; if (r === 0) { M.drawn = null; this.picked = null; this.arrange(); }
    const n = M.discards[r].length; this.move(s, this.L.discard(r, n - 1, n), 0.24, { arc: r ? 4 : 1.2, ease: slam }); this.place(0.24, new Set([s]));
    s.dim = 0; setTimeout(() => { this.thud(1); if (!this.still) this.bits.burst(this.L.discard(r, n - 1, n).p.clone().setY(0.1), ['#cdb48c', '#e8d6b0'], 7, { up: 1.6, spread: 3.4, size: 0.34, life: 0.4, fall: 2 }); }, this.still ? 100 : 225);
    this.onEvent('discard', { ...e, rel: r });
  }
  thud(k) { if (!this.still) this.shake = Math.max(this.shake, k); }
  /** The person discards: show it at once. The event of the room comes later. */
  discardNow(s) { this.expected = { t: s.face }; const h = this.M.hands[0]; h.splice(h.indexOf(s), 1); this.throwTile(0, s, { k: 'discard', s: this.v.you, t: s.face, now: true }); }

  // ---------- The win show ----------

  show(rel, e, result) {
    const { M } = this, hand = M.hands[rel], melds = M.melds[rel];
    // Sort the hand in its groups, with the winning tile marked.
    const groups = winGroups(hand.map((s) => s.face), melds.length) || [hand.map((s) => s.face)], pool = [...hand], list = [];
    for (const g of groups) { list.push(g.map((t) => pool.splice(pool.findIndex((s) => s.face === t), 1)[0]).filter(Boolean)); }
    const star = hand.findLast((s) => s.face === e.t);
    M.hands[rel] = list.flat(); M.show = { rel, groups: list, t0: this.clock, star };
    if (star) { star.edge = 1; star.hue = 0; }
    this.place(0.3); this.hut.chicken.wake(2.4); this.hut.knock = 1.4;
    this.onEvent('win', { ...e, rel });
    const seat = this.L.seat(rel), z = this.L.Z1 - 1, X = this.L.Xi, home = this.hut.chicken.home;
    if (this.still) return void setTimeout(() => this.onEvent('egg', { ...e, rel, at: seat }), 900);
    this.chase = this.clock + 1.75; this.path = [[home.x + 2, 2.4, this.L.Z0 - 1.6], [X * 0.55, 0, this.L.Z0 * 0.45], [-X * 0.6, 0, 0], [X * 0.35, 0, z * 0.55], [seat.x * 0.9, 0, seat.z * 0.9]]; this.egg = { ...e, rel };
  }
  placeShow(sec) {
    const { M, w, h } = this, { groups, t0 } = M.show, wide = w > h, flat = groups.flat(), n = flat.length, rows = wide || n < 8 ? 1 : 2, room = w * 0.94, late = this.clock - t0 > 0.05;
    // Split the groups over the rows.
    const lines = rows === 1 ? [groups] : groups.reduce((a, g) => { const half = a[0].flat().length + g.length <= Math.ceil(n / 2) + 1 && !a[1].length; a[half ? 0 : 1].push(g); return a; }, [[], []]);
    const most = Math.max(...lines.map((l) => l.flat().length + (l.length - 1) * 0.25)), tw = Math.min(wide ? h * 0.17 : 58, room / (most * 1.04)), cy = h * (wide ? 0.53 : 0.36);
    let k = 0;
    lines.forEach((l, r) => {
      let x = w / 2 - ((l.flat().length + (l.length - 1) * 0.25) * tw * 1.04) / 2;
      for (const g of l) { for (const s of g) { const at = this.held(x + tw / 2, cy + (r - (rows - 1) / 2) * tw * TH * 1.1, tw, HELD, 13); if (!s.shown) { s.shown = true; this.move(s, { ...at, q: HIDDEN }, 0.34, { ease: out }); s.flip = this.clock + 0.42 + k * 0.085; } else if (late || !sec) this.move(s, s.flip > this.clock ? { ...at, q: HIDDEN } : at, sec); x += tw * 1.04; k++; } x += tw * 0.26; }
    });
  }
  // Turn the tiles of the winner one after the other.
  flips() {
    const { M } = this; if (!M.show) return;
    M.show.groups.flat().forEach((s, i) => { if (s.flip && this.clock >= s.flip && s.shown !== 'up') { s.shown = 'up'; const p = (s.to || s).p.clone(), sc = (s.to || s).s; this.move(s, { p, q: HELD, s: sc, cam: true }, 0.24, { ease: smooth }); this.onEvent('flip', { i }); } });
  }
  endShow() { this.chase = 0; this.hut.chicken.rest(); }

  // ---------- Every frame ----------

  tick(now) {
    requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.last) / 1000 || 0.016), ms = now - this.last; this.last = now;
    if (this.lost) return;
    this.clock += dt;
    if (this.steps && this.steps.length && this.clock >= this.steps[0][0]) { this.steps.shift()[1](); if (!this.steps.length) this.steps = null; }
    if (this.queue.length && this.clock >= this.free) {
      const e = this.queue.shift(), hurry = this.queue.length > 4 && !(this.dealing > this.clock) ? 0.5 : 1; this.free = this.clock + this.play_(e) * hurry;
      if (!this.queue.length) this.settle = this.free;
    } else if (this.settle && this.clock >= this.settle && !this.queue.length) { this.settle = 0; this.check(); this.onEvent('shown', { v: this.v }); }
    this.flips();
    if (this.chase && this.clock >= this.chase) { this.chase = 0; this.onEvent('run'); const e = this.egg; this.hut.chicken.run(this.path, 2.1, (p) => { this.bits.burst(p.clone().setY(1), ['#f4e3c0', '#c96a2c', '#ffffff'], 14, { up: 5, spread: 4, size: 0.5, life: 1.1, fall: 5 }); this.onEvent('egg', { ...e, at: p.clone() }); }); }

    // Camera
    if (this.pan) { const { from, sec } = this.pan, to = this[this.mode === 'home' ? 'home' : 'play']; this.pan.t += dt; const u = smooth(clamp(this.pan.t / sec, 0, 1)); this.view = { p: from.p.clone().lerp(to.p, u), q: from.q.clone().slerp(to.q, u), f: from.f + (to.f - from.f) * u, ox: from.ox + (to.ox - from.ox) * u, oy: from.oy + (to.oy - from.oy) * u }; this.look(this.view); if (u >= 1) { this.pan = null; this.view = to; this.look(to); this.place(0); } }
    else if (this.mode === 'home') { const v = this.home, t = this.still ? 0 : this.clock; this.look({ ...v, p: v.p.clone().add(V(Math.sin(t * 0.16) * 1.3, Math.sin(t * 0.21) * 0.5, 0)) }); }
    else if (this.shake > 0.01) { const k = this.shake * 0.07; this.shake *= Math.exp(-dt * 16); this.look({ ...this.play, p: this.play.p.clone().add(V((Math.random() - 0.5) * k, (Math.random() - 0.5) * k * 1.6, 0)) }); if (this.shake <= 0.01) this.look(this.play); }

    this.draw(dt);
    const px = (this.renderer.getPixelRatio() * this.h) / 844, L = this.L, on = this.M.turn >= 0 && this.mode === 'play' && !(this.dealing > this.clock);
    this.hut.update(dt, this.still, this.camera.position); this.bits.update(dt, (px * this.post.main.height) / (this.renderer.getPixelRatio() * this.h));
    const k = this.spot.material.uniforms.uK; k.value += ((on ? 0.8 + (this.still ? 0 : Math.sin(this.clock * 4) * 0.2) : 0) - k.value) * Math.min(1, dt * 9); this.spot.visible = k.value > 0.02;
    if (on && this.spot.rel !== `${this.M.turn}${L.shape}`) { this.spot.rel = `${this.M.turn}${L.shape}`; const [a, b] = L.area(this.M.turn); this.spot.position.copy(L.seat(this.M.turn)).setY(0.03); this.spot.scale.set(a, b, 1); }
    this.paint(dt); this.onFrame(this.clock); this.watch(ms);
  }

  // The scene with glow and color grading, and then the own tiles on top.
  paint(dt) {
    const r = this.renderer; this.time = (this.time + dt) % 3600; r.info.reset();
    this.post.render(this.scene, this.camera, this.still ? 0 : this.time);
    this.setRack(); r.autoClear = false; r.clearDepth(); r.render(this.front, this.eye); r.autoClear = true;
  }
  // The wooden rack behind the own tiles, with a golden edge below each row
  setRack() {
    const { M, rows } = this, on = M.hands[0].length > 0 && !(M.show && M.show.rel === 0) && this.mode === 'play' && !this.pan; this.rack.visible = on; this.lips.forEach((l, i) => { l.visible = on && (i === 0 || !rows.wide); }); if (!on) return;
    const n = 14, a = this.slot(0, rows.wide ? n : 14, true), pad = rows.wide ? 9 : 6, wide = Math.min(this.w - 2, rows.per * rows.tw + (rows.per - 1) * rows.gap + rows.apart + pad * 2), top = rows.top - 5, bottom = this.h + 12, put = (m, x, y, w, h, z, d) => { const at = this.held(x, y + h, w, HELD, z); m.position.copy(at.p); m.quaternion.copy(HELD); m.scale.set(at.s, (at.s * h) / w, d); }; void a;
    put(this.rack, this.w / 2, top, wide, bottom - top, 15.4, 0.5);
    this.lips.forEach((l, i) => put(l, this.w / 2, rows.top + (i + 1) * rows.th + i * (rows.line - rows.th) + (rows.wide ? 2 : 1), wide, 5, 13.9, 0.5));
  }

  draw(dt) {
    const m = new THREE.Matrix4(), one = V(1, 1, 1), p = V(0, 0, 0), q = new THREE.Quaternion(), { M } = this, pulse = this.still ? 0.9 : 0.65 + 0.35 * Math.sin(this.clock * 5);
    const front = M.wall[0], back = M.wall.length ? M.wall.at(M.wall.length > 1 && M.wall.at(-1).at >> 1 === M.wall.at(-2).at >> 1 ? -2 : -1) : null, dealt = !(this.dealing > this.clock);
    this.table.begin(); this.hand.begin();
    for (const s of this.all) {
      if (s.to) {
        const o = s.to; o.t += dt; const u = clamp(o.t / o.sec, 0, 1), k = o.ease(u);
        s.p.lerpVectors(o.fp, o.p, k); s.p.y += Math.sin(u * PI) * o.arc * (s.cam ? 0 : 1); s.q.slerpQuaternions(o.fq, o.q, k); if (o.spin) s.q.premultiply(Q(0, Math.sin(u * PI) * 0.8, 0)); s.s = o.fs + (o.s - o.fs) * k;
        if (u >= 1) s.to = null;
      }
      const end = dealt && this.mode === 'play' && (s === front || s === back), hot = s === M.last || (M.show && s === M.show.star);
      s.edge = hot ? pulse : end ? 0.85 : s === this.tip ? 0.9 : 0; s.hue = hot || s === front ? 0 : s === back ? 1 : 2; s.light = hot ? 0.16 * pulse : s === this.picked ? 0.06 : 0;
      p.copy(s.p); q.copy(s.q); m.compose(p, q, one.setScalar(s.s));
      (s.cam ? this.hand : this.table).put(m, s);
    }
    this.table.end(); this.hand.end();
  }

  /** Places of the two ends of the wall on the screen */
  ends() {
    const w = this.M.wall; if (this.mode !== 'play' || this.pan || !w.length || this.dealing > this.clock) return null;
    return [w[0], w.at(-1)].map((s) => this.project(s.p.clone().setY(1.6)));
  }
}
const clonePose = ({ p, q, s, cam = false }) => ({ p: p.clone(), q: q.clone(), s, cam });
