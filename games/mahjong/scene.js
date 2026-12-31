// The pos ronda at night, on a hill above rice terraces. Unit: the width of one tile.
// It uses the render toolkit of Golf Rusuh: materials with rim light and fog, merged shapes, glow, and the sky dome.
// Some materials and things come from Poly Haven (see ASSETS.md). The other shapes are built here.
import { THREE, G, fxMat, hdr, mat, mulberry } from '../golf/render/gl.js';
import * as geo from '../golf/render/geo.js';
import * as fx from '../golf/render/fx.js';
import { makeSky } from '../golf/render/post.js';

export { THREE };
const PI = Math.PI, MOON = new THREE.Vector3(-0.155, 0.165, -0.974).normalize();
const WARM = '#ffb45c', COOL = ['#7fb2ff', 0.5, 3]; // light of the bulbs, and the rim light of the moon

// ---------- Pictures and models from files ----------

const PATH = '/games/mahjong/assets/', loader = new THREE.TextureLoader();
/** Put a picture on a material when it arrives. Until then, and when the download fails, the material keeps its plain color. */
export function skin(m, name, { slot = 'map', color = '#ffffff', model = false, repeat = 1 } = {}) {
  loader.load(`${PATH}${name}.webp`, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.flipY = !model; t.repeat.setScalar(repeat); if (slot === 'map') { t.colorSpace = THREE.SRGBColorSpace; m.color.set(color); }
    m[slot] = t; m.needsUpdate = true;
  });
  return m;
}
/** Load a packed model. File: number of vertices, number of indices, size; then positions (int16 x4), normals (int8 x4), uv (uint16 x2), and indices (uint16). */
async function model(name, parent, scale, material, { at = [0, 0, 0], cast = true } = {}) {
  const res = await fetch(`${PATH}${name}.bin`).catch(() => null); if (!res?.ok) return; // the game works without this thing
  const b = await res.arrayBuffer(), [nv, ni] = new Uint32Array(b, 0, 2), [size] = new Float32Array(b, 8, 1), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(b, 12, nv * 4), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, 12 + nv * 8, nv * 4), 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(b, 12 + nv * 12, nv * 2), 2, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, 12 + nv * 16, ni), 1));
  const m = new THREE.Mesh(g, skin(material, name, { model: true })); m.scale.setScalar(size * scale); m.position.set(...at); m.castShadow = cast; m.receiveShadow = cast; parent.add(m);
}

// ---------- Sky: a full moon, thin clouds, and a volcano with smoke ----------

const SKY = /* glsl */`
uniform float uShow;
float ridge(float az, float s, float k) { return nz(vec2(az * s, k)).r * 0.6 + nz(vec2(az * s * 2.7, k + 0.31)).b * 0.4; }
vec3 sky(vec3 d) {
  float h = d.y, az = atan(d.x, -d.z), md = dot(d, uSun);
  vec3 haze = mix(vec3(0.026, 0.066, 0.130), vec3(0.090, 0.140, 0.220), pow(sat(md), 9.0));
  vec3 c = mix(vec3(0.030, 0.070, 0.155), vec3(0.006, 0.013, 0.046), smoothstep(0.0, 0.5, h));
  c = mix(c, haze, exp(-max(h, 0.0) * 9.0) * 0.8);
  c += vec3(0.75, 0.88, 1.1) * stars(d, 0.022) * smoothstep(0.04, 0.22, h) * 1.3;
  c += vec3(0.16, 0.22, 0.32) * pow(sat(md), 40.0) + vec3(0.55, 0.60, 0.62) * pow(sat(md), 500.0);
  // The moon with its dark spots
  vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uSun)), my = cross(uSun, mx); vec2 mp = vec2(dot(d, mx), dot(d, my)) / 0.046; float mr = length(mp);
  float spots = smoothstep(0.45, 0.70, nz(mp * 0.115 + 0.21).r * 0.7 + nz(mp * 0.31 + 0.5).b * 0.3);
  c = mix(c, vec3(3.0, 2.75, 2.25) * mix(0.50, 1.0, 1.0 - spots) * (1.0 - 0.3 * mr * mr), smoothstep(1.0, 0.965, mr) * step(0.0, md));
  // Clouds: the moon lights their edges
  vec2 a = cloudLayer(d, 0.24, 0.44, 0.0035, uSun), b = cloudLayer(d, 0.5, 0.5, 0.006, uSun); float near = pow(sat(md), 12.0), clear = 1.0 - 0.88 * smoothstep(1.5, 0.95, mr) * step(0.0, md); a.x *= clear; b.x *= clear;
  c = mix(c, mix(vec3(0.020, 0.042, 0.092), vec3(0.060, 0.100, 0.175) + vec3(0.62, 0.62, 0.60) * near, a.y), a.x * 0.72);
  c = mix(c, vec3(0.055, 0.095, 0.165) + vec3(0.5, 0.5, 0.48) * near * b.y, b.x * 0.4);
  // Volcano: concave slopes, a flat crater, gullies, and a bright side toward the moon
  float x = az - 0.17, ax = abs(x), top = 0.148, y = top * pow(sat(1.0 - ax / 0.62), 2.3); y = min(y, top * 0.93 + nz(vec2(x * 2.0, 0.7)).r * 0.004) + (ridge(az, 1.6, 0.2) - 0.5) * 0.012 * smoothstep(0.02, 0.2, ax);
  float sm = nz(vec2((x + (h - top) * 0.55) * 1.3 + uT * 0.0012, h * 1.5 - uT * 0.004)).r, plume = smoothstep(0.034 + (h - top) * 0.42, 0.0, abs(x + (h - top) * 0.55 + (sm - 0.5) * 0.09 * smoothstep(top, top + 0.12, h))) * smoothstep(top * 0.9, top * 1.02, h) * smoothstep(0.42, 0.15, h);
  c = mix(c, vec3(0.10, 0.15, 0.24) + vec3(0.30, 0.31, 0.32) * sm, plume * 0.62 * smoothstep(0.25, 0.65, sm));
  float v = smoothstep(y + 0.0022, y - 0.0022, h);
  float gully = nz(vec2(x / max(top * 1.12 - h, 0.02) * 0.05 + 0.3, h * 0.6)).b, lit = sat(0.45 - x * 4.0 + (gully - 0.5) * 2.4);
  vec3 vc = mix(vec3(0.012, 0.030, 0.070), vec3(0.085, 0.135, 0.215), lit); vc += vec3(1.5, 0.36, 0.06) * smoothstep(top * 0.80, top, h) * smoothstep(0.030, 0.0, ax) * (0.55 + 0.45 * sin(uT * 0.7));
  c = mix(c, mix(vc, haze, smoothstep(0.085, 0.0, h) * 0.9), v);
  // Hills with trees, lighter with the distance
  float h2 = 0.020 + (ridge(az, 0.55, 0.62) - 0.45) * 0.085, h3 = 0.002 + (ridge(az, 0.9, 0.83) - 0.45) * 0.06 + nz(vec2(az * 14.0, 0.4)).b * 0.004;
  c = mix(c, mix(vec3(0.020, 0.048, 0.092), haze, 0.55 + 0.3 * smoothstep(0.03, -0.02, h)), smoothstep(h2 + 0.0016, h2 - 0.0016, h));
  c = mix(c, mix(vec3(0.010, 0.028, 0.050), haze, 0.26 + 0.35 * smoothstep(0.015, -0.03, h)), smoothstep(h3 + 0.0014, h3 - 0.0014, h));
  c = mix(c, vec3(0.012, 0.026, 0.044), smoothstep(-0.03, -0.12, h));
  // Only for reflections: the lamp above the table and the row of bulbs
  c += uShow * (vec3(9.0, 5.4, 2.3) * smoothstep(0.90, 0.985, dot(d, normalize(vec3(0.05, 0.82, -0.50)))) + vec3(3.0, 1.6, 0.6) * smoothstep(0.10, 0.0, abs(h - 0.34)) * step(0.45, sin(az * 14.0)) * step(0.0, -d.z));
  return c;
}`;

// ---------- The valley: rice terraces, a village, palms, and mist ----------

const VALLEY = -13;
function height(x, z) { // smooth height of the slope, before the terraces cut it
  const far = Math.max(0, -z - 24), w = Math.sin(x * 0.041 + 1.3) * 3.4 + Math.sin(x * 0.093 - z * 0.035) * 1.7 + Math.sin(z * 0.061 + x * 0.02 + 2) * 2.2;
  return VALLEY - 1.5 + w * Math.min(1, 0.35 + far / 90) + far * 0.074 + (far > 95 ? (far - 95) * 0.03 : 0) - 7 * Math.exp(-(((x - 8) / 26) ** 2)) * Math.min(1, far / 60);
}
const STEP = 1.55;

function valley() {
  const nx = 90, nz = 80, pos = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const v = j / nz, z = -21 - v * v * 215 - v * 12, x = (i / nx - 0.5) * (150 + v * 190);
    pos.push(x, height(x, z), z);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  // The ground is smooth. The shader cuts the terraces for each pixel, so the edges of the fields are always sharp.
  return new THREE.Mesh(g, fxMat({ transparent: false, depthWrite: true, side: THREE.DoubleSide, pars: /* glsl */`
    float hill(vec2 p) { float x = p.x, z = p.y, far = max(0.0, -z - 24.0), w = sin(x * 0.041 + 1.3) * 3.4 + sin(x * 0.093 - z * 0.035) * 1.7 + sin(z * 0.061 + x * 0.02 + 2.0) * 2.2, gx = (x - 8.0) / 26.0; return ${(VALLEY - 1.5).toFixed(2)} + w * min(1.0, 0.35 + far / 90.0) + far * 0.074 + max(far - 95.0, 0.0) * 0.03 - 7.0 * exp(-gx * gx) * min(1.0, far / 60.0); }
    float hash1(float n) { return fract(sin(n * 91.7) * 43758.5); }`,
  frag: /* glsl */`
    float q = hill(vWp.xz) / ${STEP}, f = fract(q), n = floor(q), field = n + floor(vWp.x / 23.0 + sin(n * 2.4) * 2.0) * 7.13, k = hash1(field), dist = length(vWp - cameraPosition), aa = fwidth(q) * 1.2;
    vec3 R = reflect(-V, normalize(vec3((nz(vWp.xz * 0.05 + uT * 0.006).rb - 0.5) * 0.05, 1.0).xzy)); float md = sat(dot(R, uFogC.xyz));
    vec3 water = mix(vec3(0.030, 0.066, 0.125), vec3(0.115, 0.190, 0.300), pow(1.0 - sat(R.y), 3.0)) + vec3(0.75, 0.72, 0.62) * pow(md, 24.0) * 0.16 + vec3(2.4, 2.2, 1.8) * pow(md, 420.0) * 0.8;
    float rows = 0.5 + 0.5 * sin((vWp.x + vWp.z * 0.35) * 3.2); vec3 rice = mix(vec3(0.020, 0.062, 0.058), vec3(0.060, 0.135, 0.105), nz(vWp.xz * 0.06).r * 0.8 + rows * 0.25 * smoothstep(120.0, 40.0, dist));
    vec3 soil = mix(vec3(0.010, 0.022, 0.026), vec3(0.036, 0.062, 0.058), nz(vWp.xz * 0.17).b);
    col = mix(water, rice, smoothstep(0.40, 0.46, k) * (0.86 + 0.14 * rows));
    col = mix(col, soil, smoothstep(0.80 - aa, 0.80 + aa, f)); // the wall of the terrace
    float bund = smoothstep(0.725 - aa, 0.74, f) * smoothstep(0.81 + aa, 0.79, f); col = mix(col, vec3(0.105, 0.160, 0.170), bund * 0.75); // its path catches the moon
    float side = abs(fract(vWp.x / 23.0 + sin(n * 2.4) * 2.0) - 0.5) * 23.0; col = mix(vec3(0.085, 0.130, 0.140), col, smoothstep(0.25, 0.55 + dist * 0.004, side) * 0.75 + 0.25);` }));
}

// A coconut palm: a bent trunk and a crown of fronds. uv.y above 1 marks the trunk.
function palmGeometry(seed, tall) {
  const r = mulberry(seed), pos = [], uv = [], lean = (r() - 0.5) * 3.4, top = [lean, tall, (r() - 0.5) * 2], trunk = geo.tube([[0, -1, 0], [lean * 0.12, tall * 0.35, 0], [lean * 0.5, tall * 0.72, top[2] * 0.5], top], (t) => 0.34 - t * 0.14, 12, 6);
  pos.push(...trunk.attributes.position.array); for (let i = 0; i < trunk.attributes.position.count; i++) uv.push(0, 2);
  for (let k = 0; k < 17; k++) {
    const a = k * 2.4 + r() * 0.5, up = 0.95 - (k / 17) * 1.35 + r() * 0.2, len = 4.6 + r() * 1.5, dx = Math.cos(a), dz = Math.sin(a), at = (t, s) => { const o = t * len, y = Math.sin(up) * o - 0.17 * o * o * (0.75 + (1 - up) * 0.3), w = 1.15 * Math.sin(Math.min(1, t * 1.15 + 0.1) * PI) ** 0.6 * s; return [top[0] + dx * o * Math.cos(up * 0.7) - dz * w, top[1] + y - Math.abs(s) * 0.55 * t, top[2] + dz * o * Math.cos(up * 0.7) + dx * w]; };
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const t0 = i / 7, t1 = (i + 1) / 7, A = at(t0, 0), B = at(t1, 0), C = at(t0, s), D = at(t1, s); pos.push(...A, ...B, ...C, ...B, ...D, ...C); uv.push(0, t0, 0, t1, 1, t0, 0, t1, 1, t1, 1, t0); }
  }
  return geo.fromTris(pos, uv);
}
const palmMat = () => fxMat({ transparent: false, depthWrite: true, vert: 'float sway = sat(uv.y) * step(uv.y, 1.5); p.x += sin(uT * 0.9 + wp0.x) * 0.22 * sway; p.y += sin(uT * 1.3 + wp0.z) * 0.12 * sway;',
  frag: `float leaf = step(vUv.y, 1.5); if (leaf > 0.5) { float c = fract(vUv.y * 15.0 - vUv.x * 0.9); if (vUv.x > 0.10 && c > 0.62) discard; }
    vec3 N2 = normalize(vN); float l = sat(dot(faceforward(N2, -V, N2), uFogC.xyz)), back = pow(sat(dot(-V, uFogC.xyz)), 5.0);
    col = mix(vec3(0.014, 0.024, 0.030), vec3(0.012, 0.036, 0.038), leaf) + vec3(0.038, 0.070, 0.092) * l + vec3(0.10, 0.13, 0.12) * back * leaf * 0.5;` });

// ---------- Chicken ----------

// One feather: a leaf that bends, with the tip to -z.
function feather(len, wide, bend = 0.12) {
  const pos = [], at = (t, s) => [s * wide * Math.sin(Math.min(1, t * 0.82 + 0.16) * PI) ** 0.75, bend * Math.sin(t * PI) - Math.abs(s) * wide * 0.35, -t * len];
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const A = at(i / 4, 0), B = at((i + 1) / 4, 0), C = at(i / 4, s), D = at((i + 1) / 4, s); if (s > 0) pos.push(...A, ...C, ...B, ...B, ...C, ...D); else pos.push(...A, ...B, ...C, ...B, ...D, ...C); }
  return geo.paint(geo.flat(geo.fromTris(pos), 1.2), (x, y, z) => 0.62 + 0.5 * (-z / len));
}

export class Chicken {
  constructor(parent) {
    const coat = mat({ solid: true, vertexColors: true, roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.9, rim: ['#ffc98a', 0.5, 2.6] }), skinM = mat({ solid: true, vertexColors: true, roughness: 0.35, envMapIntensity: 1, rim: ['#ff9a80', 0.45, 2.4] });
    const r = mulberry(5); this.root = new THREE.Group(); this.root.scale.setScalar(1.05); parent.add(this.root);
    const part = (f, at) => { const g = new THREE.Group(), b = new geo.Batch(); f(b); b.build(g); if (at) g.position.set(...at); return g; };
    // Rows of feathers over an egg shape
    const cover = (b, [a, c, d], rows, tint, { from = 0.16, to = 0.95, len = 0.5, wide = 0.2, lift = 0.24, off = [0, 0, 0] } = {}) => {
      for (let i = 0; i < rows; i++) {
        const u = from + ((to - from) * i) / (rows - 1), z = Math.cos(u * PI), q = Math.sin(u * PI), n = Math.max(4, Math.round(15 * q));
        for (let k = 0; k < n; k++) {
          const p = ((k + (i % 2) / 2) / n) * PI * 2, N = new THREE.Vector3((Math.cos(p) * q) / a, (Math.sin(p) * q) / c, z / d).normalize(), P = new THREE.Vector3(Math.cos(p) * q * a, Math.sin(p) * q * c, z * d), back = new THREE.Vector3(0, -0.18, -1).addScaledVector(N, -new THREE.Vector3(0, -0.18, -1).dot(N) + lift).normalize(), X = new THREE.Vector3().crossVectors(N, back).normalize();
          const m = new THREE.Matrix4().makeBasis(X, new THREE.Vector3().crossVectors(back, X).normalize(), back.negate()).setPosition(P.x + off[0], P.y + off[1], P.z + off[2]);
          b.add(feather(len * (0.85 + r() * 0.3), wide), coat, m, 0, 1, new THREE.Color(tint(u, p, r())));
        }
      }
    };
    const mix = (a, c, t) => `#${new THREE.Color(a).lerp(new THREE.Color(c), Math.min(1, Math.max(0, t))).getHexString()}`;
    this.body = part((b) => {
      b.add(geo.ball(1, 18, 12), coat, [0, 0, 0], 0, [0.8, 0.76, 1.06], '#d9a867');
      cover(b, [0.84, 0.8, 1.12], 11, (u, p, q) => (Math.sin(p) < -0.25 ? mix('#f3dfb8', '#d8a35c', q * 0.5) : mix('#d9822f', '#8f3216', u * 0.9 + q * 0.35)));
      // Tail: long bent feathers, dark green and blue
      for (let i = 0; i < 15; i++) { const s = (i % 5) - 2, row = Math.floor(i / 5), len = 1.55 + row * 0.28 - Math.abs(s) * 0.1; b.add(feather(len, 0.19, -0.42), coat, [s * 0.12, 0.42 + row * 0.08, -0.82], [0.98 + row * 0.16, -s * 0.2, 0], 1, ['#0f5a46', '#12395f', '#0c2f2c', '#1d6b4c', '#38215c'][(i * 2) % 5]); }
      for (const k of [-1, 1]) b.add(geo.ball(0.36, 12, 8), coat, [k * 0.36, -0.5, 0.02], 0, [0.8, 1.05, 0.95], '#e9c894');
    });
    this.wings = [-1, 1].map((k) => { const w = part((b) => {
      b.add(geo.ball(0.6, 14, 9), coat, [0, -0.3, -0.05], [0.2, 0, 0], [0.24, 0.72, 1.08], '#8f3a18');
      for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) b.add(feather(0.62 + row * 0.16, 0.15), coat, [k * (0.17 - row * 0.02), -0.02 - i * 0.115, 0.44 - row * 0.34], [0.1 + i * 0.03, 0, k * (PI / 2 - 0.15)], 1, row === 2 ? ['#123c3a', '#17324f'][i % 2] : mix('#d8812c', '#7c2a12', row * 0.4 + r() * 0.4));
    }, [k * 0.76, 0.22, 0]); this.body.add(w); return w; });
    this.head = part((b) => {
      b.add(geo.ball(0.5, 14, 10), coat, [0, 0.32, 0.02], 0, [0.82, 1.5, 0.82], '#e8a23c');
      cover(b, [0.46, 0.44, 0.5], 5, (u, p, q) => mix('#ffc65a', '#d9761c', u * 0.7 + q * 0.4), { len: 0.62, wide: 0.13, lift: 0.1, from: 0.24, off: [0, 0.62, 0.02] });
      for (let row = 0; row < 4; row++) for (let k = 0; k < 12; k++) { const a = ((k + (row % 2) / 2) / 12) * PI * 2, R = 0.36 + row * 0.055; b.add(feather(0.62, 0.12, 0.05), coat, new THREE.Matrix4().makeRotationY(a).multiply(geo.matrix([0, 0.92 - row * 0.25, -R], [-1.25 + row * 0.08, 0, 0])), 0, 1, mix('#ffcf6a', '#c2590f', row * 0.2 + r() * 0.35)); }
      b.add(geo.ball(0.43, 18, 12), coat, [0, 1.02, 0.1], 0, [0.92, 0.95, 1], '#f2b04e');
      b.add(geo.lathe([[0, 0.5], [0.1, 0.3], [0.17, 0.06], [0.16, 0]], 12), skinM, [0, 0.99, 0.46], [PI / 2 + 0.12, 0, 0], [1, 1, 0.85], '#f39a1e'); b.add(geo.lathe([[0, 0.32], [0.09, 0.16], [0.13, 0]], 10), skinM, [0, 0.89, 0.46], [PI / 2 + 0.3, 0, 0], [1, 1, 0.6], '#d9790f');
      // Comb, wattles, and red cheeks
      b.add(geo.extrude([[-0.36, 0], [-0.44, 0.2], [-0.33, 0.44], [-0.24, 0.2], [-0.13, 0.56], [-0.03, 0.24], [0.1, 0.6], [0.17, 0.24], [0.31, 0.48], [0.33, 0.14], [0.4, -0.02], [0.2, -0.1], [-0.2, -0.1]], 0.1, 0.05), skinM, [0, 1.4, 0.1], [0, -PI / 2, 0], 1, '#e3201b');
      for (const k of [-1, 1]) { b.add(geo.ball(0.13, 10, 8), skinM, [k * 0.1, 0.66, 0.46], [0.15, 0, k * 0.15], [0.62, 1.5, 0.7], '#e3201b'); b.add(geo.ball(0.2, 12, 8), skinM, [k * 0.27, 1.0, 0.3], 0, [0.6, 0.9, 0.9], '#e8483a'); }
    }, [0, 0.42, 0.72]);
    const eye = mat({ solid: true, vertexColors: true, roughness: 0.08, envMapIntensity: 2 });
    this.open = part((b) => { for (const k of [-1, 1]) { b.add(geo.ball(0.125, 12, 9), eye, [k * 0.325, 1.12, 0.33], 0, 1, '#f7c23c'); b.add(geo.ball(0.095, 12, 9), eye, [k * 0.365, 1.125, 0.365], 0, 1, '#0c0806'); b.add(geo.ball(0.03, 8, 6), eye, [k * 0.41, 1.17, 0.43], 0, 1, '#ffffff'); } });
    this.closed = part((b) => { for (const k of [-1, 1]) b.add(geo.ball(0.13, 12, 8), skinM, [k * 0.325, 1.11, 0.33], 0, 1, '#d98a4e'); }); this.head.add(this.open, this.closed);
    this.legs = [-1, 1].map((k) => { const l = part((b) => { b.add(geo.cyl(0.075, 0.09, 0.85, 8), skinM, [0, -0.85, 0], 0, 1, '#f0a01e'); for (const a of [-0.55, 0, 0.55, PI]) b.add(geo.tube([[0, -0.8, 0], [Math.sin(a) * 0.16, -0.77, Math.cos(a) * 0.18], [Math.sin(a) * 0.3, -0.86, Math.cos(a) * 0.36]], (t) => 0.065 - t * 0.035, 5, 5), skinM, [0, 0, 0], 0, a === PI ? 0.7 : 1, '#f0a01e'); }, [k * 0.34, -0.62, 0]); this.body.add(l); return l; });
    this.body.add(this.head); this.body.position.y = 1.5; this.root.add(this.body);
    this.mode = 'sleep'; this.t = 0; this.path = null; this.home = new THREE.Vector3(); this.homeTurn = 0;
  }

  rest() { this.mode = 'sleep'; this.path = null; this.root.position.copy(this.home); this.root.rotation.set(0, this.homeTurn, 0); }
  wake(sec = 2.2) { if (this.mode === 'sleep') { this.mode = 'awake'; this.t = 0; this.until = sec; } }

  /** Run along points: [[x, y, z], ...]. at: called when it lays the egg. */
  run(points, sec, at) {
    this.path = new THREE.CatmullRomCurve3([this.root.position.clone(), ...points.map((p) => new THREE.Vector3(...p))]);
    this.mode = 'run'; this.t = 0; this.sec = sec; this.at = at;
  }

  update(dt, time) {
    this.t += dt;
    const { body, head, wings, legs, root } = this, awake = this.mode !== 'sleep';
    this.open.visible = awake; this.closed.visible = !awake;
    let duck = 0, flap = 0, nod = 0, step = 0;
    if (this.mode === 'sleep') { duck = 0.62 + Math.sin(time * 1.6) * 0.03; nod = 0.85; }
    if (this.mode === 'awake') { flap = Math.max(0, 1 - this.t) * (0.6 + 0.5 * Math.sin(this.t * 40)); nod = Math.sin(this.t * 9) * 0.16; body.rotation.y = Math.sin(this.t * 3) * 0.35; if (this.t > this.until) { this.mode = 'sleep'; body.rotation.y = 0; } }
    if (this.mode === 'run') {
      const u = Math.min(1, this.t / this.sec), p = this.path.getPointAt(u), d = this.path.getTangentAt(Math.min(0.999, u));
      root.position.copy(p); root.rotation.y = Math.atan2(d.x, d.z); body.rotation.y = 0;
      step = Math.sin(this.t * 26); flap = 0.45 + 0.35 * Math.sin(this.t * 34); nod = Math.sin(this.t * 26) * 0.18;
      if (u >= 1) { this.mode = 'lay'; this.t = 0; }
    }
    if (this.mode === 'lay') {
      duck = Math.sin(Math.min(1, this.t / 0.7) * PI) * 0.5; flap = this.t > 0.35 && this.t < 0.9 ? 0.5 + 0.5 * Math.sin(this.t * 45) : 0;
      if (this.t > 0.42 && this.at) { this.at(root.position); this.at = null; }
      nod = this.t > 0.8 ? Math.sin(this.t * 7) * 0.2 : 0;
    }
    body.position.y = 1.5 - duck + Math.abs(step) * 0.16; head.rotation.x = nod; head.position.y = 0.42 - (this.mode === 'sleep' ? 0.42 : 0);
    wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * flap * 1.5; });
    legs.forEach((l, i) => { l.rotation.x = (i ? 1 : -1) * step * 0.95; l.position.y = -0.62 + duck; });
  }
}

// ---------- The cloth on the table: dark red batik with gold threads ----------

const BATIK = { pars: 'uniform vec4 uCloth; float oval(vec2 p, float a, vec2 r) { p = rot(a) * p; return length(p / r) - 1.0; }', surf: /* glsl */`
  vec2 bp = vWp.xz - uCloth.xy, be = uCloth.zw - abs(bp); float ed = min(be.x, be.y), px = max(length(fwidth(bp)), 0.004);
  // Kawung: four seeds around each point
  vec2 kc = (fract(bp / 1.9 + 0.5) - 0.5) * 1.9, kd = (fract(bp / 1.9) - 0.5) * 1.9; float kw = 9.0;
  for (int i = 0; i < 4; i++) { float an = 0.7854 + float(i) * 1.5708; vec2 o = vec2(cos(an), sin(an)) * 0.47; kw = min(kw, abs(oval(kc - o, an, vec2(0.40, 0.235))) * 0.25); kw = min(kw, max(abs(oval(kc - o, an, vec2(0.17, 0.05))) * 0.08, 0.0)); }
  kw = min(kw, abs(length(kd) - 0.10)); float gold = smoothstep(0.022 + px, 0.022 - px * 0.3, kw) * 0.20;
  // Round flower in the middle
  float mr = length(bp), ma = atan(bp.y, bp.x), MR = min(uCloth.z, uCloth.w) * 0.62, mu = mr / MR; if (mu < 1.04) {
    float fl = 9.0; fl = min(fl, abs(mu - 0.985) - 0.006); fl = min(fl, abs(mu - (0.80 + 0.13 * abs(sin(ma * 12.0)))) - 0.006); fl = min(fl, abs(mu - 0.74) - 0.004); fl = min(fl, abs(mu - (0.46 + 0.22 * pow(abs(cos(ma * 8.0)), 0.7))) - 0.006); fl = min(fl, abs(mu - (0.40 + 0.16 * pow(abs(cos(ma * 8.0)), 0.8))) - 0.004); fl = min(fl, abs(mu - (0.18 + 0.15 * abs(sin(ma * 6.0)))) - 0.006); fl = min(fl, abs(mu - 0.10) - 0.012);
    gold = smoothstep(px / MR, -px / MR * 0.4, fl) * 0.30; }
  // Border: lines and a row of triangles (tumpal)
  vec2 bs = be.x < be.y ? vec2(bp.y, be.x) : vec2(bp.x, be.y); float tw = 0.86, tx = abs(fract(bs.x / tw) - 0.5) * 2.0, ty = (bs.y - 0.34) / 0.92, band = step(bs.y, 1.52);
  float tri = tx - (1.0 - ty), tg = max(smoothstep(0.05, -0.02, abs(tri) - 0.055), max(smoothstep(0.04, -0.03, abs(tri + 0.34) - 0.05), smoothstep(0.02, -0.04, tri + 0.72))) * step(0.0, ty) * step(ty, 1.0);
  float ln = max(smoothstep(px, -px, abs(bs.y - 0.17) - 0.075), max(smoothstep(px, -px, abs(bs.y - 0.32) - 0.02), smoothstep(px, -px, abs(bs.y - 1.40) - 0.055)));
  gold = mix(gold, max(tg * 0.92, ln), band);
  float thread = 0.72 + 0.28 * sin((vWp.x + vWp.z) * 38.0) * smoothstep(0.05, 0.01, px); vec3 red = mix(vec3(0.072, 0.008, 0.017), vec3(0.125, 0.014, 0.026), nz(vWp.xz * 0.045).r) * (0.86 + 0.28 * nz(vWp.xz * 0.9).b); red = mix(red, vec3(0.040, 0.010, 0.028), band * 0.75);
  diffuseColor.rgb = mix(red, vec3(0.80, 0.47, 0.13) * thread, gold); metalnessFactor = gold * 0.75; roughnessFactor = mix(0.82, 0.38, gold);` };

// ---------- The hut ----------

export class Hut {
  constructor(scene, renderer) {
    this.scene = scene; this.time = 0; this.table = {}; this.moon = MOON;
    const add = (o, parent = scene) => { parent.add(o); return o; }, r = mulberry(77);
    scene.fog = new THREE.FogExp2(0xffffff, 0.01); // the color and the density are in G (see gl.js of Golf Rusuh)
    const set = (u, x, y, z, w) => Object.assign(u.value, { x, y, z, w });
    set(G.uFogA, 0.022, 0.054, 0.108, 0.0026); set(G.uFogB, 0.105, 0.155, 0.225, 0.006); set(G.uFogC, MOON.x, MOON.y, MOON.z, 0.09); set(G.uFogD, -16, 62, 0.92, 0); set(G.uDark, 1, 0, 0, 0); set(G.uEye, 0, 0, 0, 0);

    this.uShow = { value: 1 }; this.sky = makeSky(SKY, { uShow: this.uShow }); const env = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer); env.add(new THREE.Mesh(this.sky.geometry, this.sky.material)); scene.environment = pm.fromScene(env, 0.03, 0.1, 10).texture; pm.dispose(); scene.environmentIntensity = 0.6; this.uShow.value = 0; add(this.sky);

    // ---- The valley
    add(valley());
    const wall = mat({ solid: true, vertexColors: true, roughness: 0.8, rim: COOL }), lightM = fxMat({ transparent: false, depthWrite: true, fog: false, vertexColors: true, vpars: 'varying vec3 vK;', pars: 'varying vec3 vK;', vert: 'vK = color.rgb;', frag: 'col = vK * vec3(5.2, 2.7, 0.85);' }), b = new geo.Batch(), glows = [];
    const roofG = geo.extrude([[-1.75, 0], [0, 1.25], [1.75, 0], [1.5, 0], [0, 1.02], [-1.5, 0]], 3.5, 0.03), house = (x, z, s, turn) => {
      const y = height(x, z), m = geo.matrix([x, y, z], turn, s), at = (g, mt, p, rot, sc, t) => b.add(g, mt, m.clone().multiply(geo.matrix(p, rot, sc)), 0, 1, t);
      for (const [px, pz] of [[-1.1, -1.2], [1.1, -1.2], [-1.1, 1.2], [1.1, 1.2]]) at(geo.box(0.16, 0.7, 0.16), wall, [px, -0.1, pz], 0, 1, '#2a2420'); at(geo.box(2.5, 1.5, 2.8), wall, [0, 0.55, 0], 0, 1, '#4a3c34'); at(roofG, wall, [0, 1.98, 0], 0, 1, '#5c3a30'); at(geo.box(2.45, 0.9, 0.05), wall, [0, 2.0, 1.36], 0, [0.6, 1, 1], '#3c302a');
      for (const [px, pz, rot] of [[-0.62, 1.42, 0], [0.62, 1.42, 0], [1.27, 0.5, PI / 2], [-1.27, 0.5, PI / 2]]) at(geo.box(0.6, 0.62, 0.05, 0.01), lightM, [px, 0.95, pz], rot, 1, r() < 0.2 ? '#3a2c1c' : '#ffffff');
      const p = new THREE.Vector3(0, 1.3, 1.6).applyMatrix4(m); glows.push([p.x, p.y, p.z, 7.5 * s, WARM, 0.62]);
    };
    // A village with a street that climbs the slope, and some lonely houses
    for (let i = 0; i < 30; i++) { const t = i / 30, x = -30 + t * 78 + Math.sin(i * 1.7) * 9, z = -78 - ((i * 37) % 30) * 3.0; house(x, z, 1.5 + r() * 0.5, (r() - 0.5) * 0.9); }
    for (const [x, z] of [[-52, -70], [-70, -112], [-16, -44], [24, -38], [68, -90], [86, -132], [-44, -150], [10, -178], [44, -170], [-9, -31]]) house(x, z, 1.55, (r() - 0.5) * 1.2);
    for (let i = 0; i < 26; i++) { const x = -34 + r() * 90, z = -40 - r() * 130, y = height(x, z) + 2.6; glows.push([x, y, z, 3.4, r() < 0.8 ? WARM : '#cfe6ff', 1.6]); }
    b.build(scene, { cast: false, receive: false }); add(fx.glows(glows, 0.05));
    const pm1 = palmMat(), trees = (seed, tall, list) => add(geo.scatter(scene, palmGeometry(seed, tall), pm1, list, { cast: false, receive: false })), on = (n, f) => Array.from({ length: n }, () => { const [x, z] = f(); return [[x, height(x, z), z], r() * 6.3, 0.8 + r() * 0.55]; });
    trees(3, 11, on(34, () => [(r() - 0.5) * 190, -52 - r() * 120])); trees(8, 14, on(26, () => [(r() - 0.5) * 230, -66 - r() * 130]));
    this.near = add(geo.scatter(scene, palmGeometry(21, 27), pm1, [[[-19, -14, -30], 0.4, 1.05], [[25, -14, -36], 2.6, 1.15], [[-36, -14, -44], 4, 1.1], [[41, -14, -50], 1, 1.1]], { cast: false, receive: false }));
    add(fx.puffs([[-46, -6, -96, 30], [-8, -7, -88, 26], [34, -6, -104, 34], [70, -4, -120, 34], [-84, -2, -130, 38], [8, 1, -150, 40], [-34, 2, -165, 38], [60, 4, -178, 42]], { light: '#9fc0e6', dark: '#2c4a72', bright: 0.26, alpha: 0.24 }));
    this.flies = add(fx.particles({ n: 90, size: 0.62, box: [90, 20, 46], center: [0, 3, -42], vel: [0.1, 0.05, 0], wander: 2.4, color: '#d8ff5a', color2: '#ffe07a', bright: 5, twinkle: 1 }));

    // ---- Bamboo rail, posts, and roof
    const bamboo = skin(mat({ solid: true, vertexColors: true, color: '#c9a45e', roughness: 0.42, envMapIntensity: 0.9, rim: COOL }), 'bamboo', { color: '#e2c184', repeat: 0.9 }), knot = (len, R, rot = 0) => { const pts = [[0, 0], [R, 0]]; for (let y = 2.4; y < len - 0.6; y += 3.1) pts.push([R * 0.97, y - 0.24], [R * 1.13, y - 0.1], [R * 1.13, y + 0.02], [R * 0.9, y + 0.1], [R * 0.98, y + 0.28]); pts.push([R, len], [R * 0.72, len], [0, len - 0.3]); return geo.paint(geo.lathe(pts, 14, 0.7), (x, y) => { const k = Math.abs((((y - 2.4) % 3.1) + 3.1) % 3.1); return (k < 0.12 || k > 2.9 ? 0.45 : 0.86) + rot + 0.14 * Math.sin(y * 0.7); }); };
    this.rail = add(new THREE.Group()); const rb = new geo.Batch();
    rb.add(knot(96, 0.46), bamboo, [48, 0, 0], [0, 0, PI / 2]); rb.add(knot(96, 0.36), bamboo, [48, -3.4, 0.05], [0, 0, PI / 2], 1, '#d8c8a0');
    for (let i = -16; i <= 16; i++) { rb.add(knot(6.4, 0.24), bamboo, [i * 3, -6.3, 0], i, 1, i % 2 ? '#d9c79a' : '#f0e2bc'); if (i % 3 === 0) rb.add(geo.torus(0.5, 0.075, 14, 6), mat({ solid: true, color: '#3b2415', roughness: 0.9 }), [i * 3, 0, 0], [0, 0, PI / 2 + 0.5]); }
    rb.build(this.rail);
    const floor = new THREE.PlaneGeometry(130, 110); floor.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 7; });
    const ground = add(new THREE.Mesh(floor, skin(mat({ solid: true, color: '#3a2817', roughness: 0.75 }), 'floor', { color: '#a98d6c' })), this.rail); ground.rotation.x = -PI / 2; ground.position.set(0, -6.3, 51); ground.receiveShadow = true;
    // Sarongs on the rail
    this.cloths = [[-6.2, 'sarong2', 4.2], [6.6, 'sarong1', 3.7]].map(([x, name, w]) => {
      const g = new THREE.PlaneGeometry(w, 8.4, 22, 24), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 4.2, k = p.getX(i), side = v < 3 ? 1 : -1, d = Math.abs(v - 3), fold = (Math.sin(k * 5.2 + 1) * 0.13 + Math.sin(k * 2.1) * 0.1) * Math.min(1, d * 0.6); p.setXYZ(i, k * (1 - Math.min(0.12, d * 0.04)), 0.56 - d, 0.55 * side + fold); }
      g.computeVertexNormals(); const m = new THREE.Mesh(g, skin(mat({ solid: true, color: '#5a2432', roughness: 0.85, side: THREE.DoubleSide, rim: COOL }), name)); m.position.x = x; m.castShadow = m.receiveShadow = true; this.rail.add(m); return m;
    });
    this.posts = add(new THREE.Group());
    this.sides = [-1, 1].map((k) => { const g = new THREE.Group(), pb = new geo.Batch(); pb.add(knot(46, 0.95), bamboo, [0, -8, 0], k); pb.add(knot(30, 0.42), bamboo, [0, 17.2, -1], [PI / 2, 0, 0]); for (const y of [0.1, 0.5, 0.9, 16.8, 17.3]) pb.add(geo.torus(1.02, 0.12, 18, 6), mat({ solid: true, color: '#4a2c16', roughness: 0.9 }), [0, y, 0], [0.14 * k, 0, 0.1]); pb.build(g); g.userData.k = k; this.posts.add(g); return g; });
    // Edge of the tin roof with a wooden beam
    const wave = new THREE.PlaneGeometry(110, 46, 440, 1); { const p = wave.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.1) * 0.42); wave.computeVertexNormals(); wave.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 3 : 7); }); }
    this.roof = add(new THREE.Mesh(wave, skin(mat({ solid: true, color: '#5a636b', roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide, rim: COOL }), 'roof', { color: '#d9c2b4' })), this.posts); this.roof.rotation.x = PI / 2 - 0.24; this.roof.position.set(0, 24.2, 19);
    { const eb = new geo.Batch(); eb.add(knot(110, 0.62), bamboo, [55, 17.9, -1.1], [0, 0, PI / 2], 1, '#d9b070'); eb.build(this.posts); }

    // ---- Strings of bulbs: one under the roof, one on the rail. Red and white flags hang between them.
    const wire = mat({ solid: true, color: '#0d0b0a', roughness: 0.8 }), bulbM = fxMat({ transparent: false, depthWrite: true, fog: false, uniforms: {}, frag: 'float k = sat(dot(normalize(vN), V)); col = mix(vec3(3.2, 1.35, 0.35), vec3(9.0, 5.8, 2.7), k * k) * (0.92 + 0.08 * sin(uT * 3.0 + vWp.x * 2.0));' });
    const flagM = mat({ solid: true, vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, vert: 'transformed.z += sin(uT * 2.2 + wp0.x * 1.4) * 0.16 * sat(17.5 - wp0.y) * 0.3;', surf: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.85, 0.7) * 0.26;' });
    const string = (parent, a, c, sag, n, { flags = false, size = 0.24 } = {}) => {
      const g = new geo.Batch(), pts = [], hang = (t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - Math.sin(t * PI) * sag, a[2] + (c[2] - a[2]) * t]; g.add(geo.tube(Array.from({ length: 13 }, (_, i) => hang(i / 12)), 0.05, 40, 4), wire);
      for (let i = 0; i < n; i++) { const p = hang((i + 0.5) / n); g.add(geo.cyl(size * 0.42, size * 0.42, size * 0.9, 8), wire, [p[0], p[1] - size * 1.1, p[2]]); g.add(geo.ball(size, 10, 8), bulbM, [p[0], p[1] - size * 1.9, p[2]], 0, [1, 1.2, 1]); pts.push([p[0], p[1] - size * 1.9, p[2], size * 9, WARM, 0.55]); }
      if (flags) for (let i = 1; i < n * 2; i++) { if (i % 2 === 0) { const p = hang(i / (n * 2)); g.add(geo.paint(geo.fromTris([-0.55, 0, 0, 0, -1.5, 0, 0.55, 0, 0]), () => 1), flagM, [p[0], p[1], p[2] + 0.05], 0, 1, (i / 2) % 2 ? '#f2ece0' : '#c4141c'); } }
      g.build(parent, { cast: false, receive: false }); add(fx.glows(pts, 0.06), parent);
    };
    this.lines = [new THREE.Group(), new THREE.Group()]; this.lines.forEach((l) => this.posts.add(l)); string(this.lines[0], [-1, 17, 0.4], [1, 17, 0.4], 0, 1, {}); this.string = string; // fit() hangs them between the posts

    // ---- Kentongan: a slit drum with a painted band
    const drum = mat({ solid: true, vertexColors: true, roughness: 0.38, envMapIntensity: 1.1, rim: COOL }), kb = new geo.Batch(); skin(drum, 'bamboo', { repeat: 0.6 });
    this.kentongan = new THREE.Group();
    kb.add(geo.lathe([[0, 0], [0.86, 0.02], [1.0, 0.2], [1.0, 0.7], [0.92, 0.82], [0.92, 4.5], [1.0, 4.62], [1.0, 5.1], [0.84, 5.3], [0, 5.32]], 28), drum, [0, -6, 0], 0, 1, '#b5652a'); kb.add(geo.cyl(0.945, 0.945, 0.5, 28), drum, [0, -5.0, 0], 0, 1, '#a11d1a'); kb.add(geo.cyl(0.945, 0.945, 0.5, 28), drum, [0, -2.0, 0], 0, 1, '#a11d1a'); for (const y of [-5.05, -4.52, -2.05, -1.52]) kb.add(geo.torus(0.95, 0.04, 28, 6), drum, [0, y, 0], 0, 1, '#ffcf5a');
    kb.add(geo.box(0.34, 2.3, 0.3, 0.1), wire, [0, -4.45, 0.82]); kb.add(geo.torus(0.3, 0.07, 14, 6), wire, [0, -0.55, 0], [PI / 2, 0, 0]); kb.add(geo.tube([[0, -0.4, 0], [0.05, 0.6, 0], [0, 1.6, 0]], 0.06, 6, 5), wire);
    kb.add(geo.lathe([[0, 0], [0.13, 0.02], [0.13, 2.9], [0.32, 3.05], [0.34, 3.4], [0.2, 3.62], [0, 3.66]], 12), drum, [1.35, -5.0, 0.25], [0, 0, -0.2], 1, '#e8b56a'); kb.build(this.kentongan); this.posts.add(this.kentongan);

    // ---- Lamp with its light and a cone of dust
    this.lamp = add(new THREE.Group()); this.lamp.position.set(0, 34, -3); this.hang = new THREE.Group(); this.lamp.add(this.hang);
    const cable = new geo.Batch(); cable.add(geo.cyl(0.08, 0.08, 14, 6), wire, [0, -10, 0]); cable.build(this.hang, { cast: false });
    model('lamp', this.hang, 9, mat({ solid: true, roughness: 0.45, metalness: 0.4, side: THREE.DoubleSide, emissive: '#ff9a3c', emissiveIntensity: 0.16, rim: ['#ffc07a', 0.5, 2.4] }), { at: [0, -8.4, 0], cast: false });
    this.bulb = add(new THREE.Mesh(geo.ball(0.82, 18, 12), fxMat({ transparent: false, depthWrite: true, fog: false, frag: 'col = vec3(9.0, 5.6, 2.5);' })), this.hang); this.bulb.position.y = -19.2; this.halo = add(fx.glow(WARM, 11, 0.55), this.hang); this.halo.position.y = -19.4;
    this.cone = add(fx.shaft(WARM, { r0: 2.2, r1: 11, h: 15.5, bright: 0.055, dust: 1.2, tail: 0.96, far: 8 }), this.hang); this.cone.position.y = -35;
    this.dust = add(fx.particles({ n: 90, size: 0.2, box: [16, 14, 16], center: [0, 8, -3], vel: [0.1, -0.12, 0.05], wander: 1.6, color: '#ffd9a0', bright: 1.5, twinkle: 0.7 }));
    this.light = add(new THREE.SpotLight('#ffc07a', 3.3, 0, 0.78, 0.9, 0)); this.light.castShadow = true; this.light.shadow.bias = -0.0006; this.light.shadow.normalBias = 0.03; this.light.shadow.radius = 4; scene.add(this.light.target);
    add(new THREE.HemisphereLight('#5a86d0', '#4a2c20', 0.62));
    const moon = add(new THREE.DirectionalLight('#8fb8ff', 1.0)); moon.position.copy(MOON).multiplyScalar(60).setY(26); const fill = add(new THREE.DirectionalLight('#ffd9ae', 0.5)); fill.position.set(-8, 26, 22);
    this.near2 = add(new THREE.PointLight('#ff9d45', 22, 16, 1.6)); // light of the bulbs on the rail

    // ---- Things on the table
    this.props = add(new THREE.Group()); const china = () => mat({ solid: true, roughness: 0.16, envMapIntensity: 1.25, side: THREE.DoubleSide, rim: COOL }), coffeeM = mat({ solid: true, color: '#1a0a04', roughness: 0.12, envMapIntensity: 0.45 });
    const cup = () => { const g = new THREE.Group(), c = add(new THREE.Mesh(new THREE.CircleGeometry(0.94, 28), coffeeM), g); c.rotation.x = -PI / 2; c.position.y = 1.2; model('cup', g, 22, china()); return g; };
    const fruit = new THREE.Group(); model('plate', fruit, 15, mat({ solid: true, roughness: 0.5 })); model('banana', fruit, 15, mat({ solid: true, roughness: 0.42, rim: COOL }));
    // Kerupuk tin: painted metal with a window. The crackers are visible inside.
    const tin = new THREE.Group(), tb = new geo.Batch(), paint = mat({ solid: true, vertexColors: true, roughness: 0.24, metalness: 0.25, envMapIntensity: 1.3, rim: COOL }), steel = mat({ solid: true, vertexColors: true, roughness: 0.22, metalness: 0.95, envMapIntensity: 1.5 }), snack = mat({ solid: true, vertexColors: true, roughness: 0.7, rim: ['#ffd9a0', 0.5, 2], surf: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * 0.10;' });
    for (const [w, h, d, p] of [[0.36, 4.3, 0.36, [-1.6, 0, 1.4]], [0.36, 4.3, 0.36, [1.6, 0, 1.4]], [3.5, 0.9, 0.36, [0, 0, 1.4]], [3.5, 0.55, 0.36, [0, 3.75, 1.4]], [3.5, 4.3, 0.2, [0, 0, -1.5]], [0.2, 4.3, 3, [-1.68, 0, -0.05]], [0.2, 4.3, 3, [1.68, 0, -0.05]]]) tb.add(geo.box(w, h, d, 0.06), paint, p, 0, 1, '#c21d1f');
    tb.add(geo.box(3.56, 0.16, 3.2, 0.05), paint, [0, 0.9, 0], 0, 1, '#ffc93c'); tb.add(geo.box(3.56, 0.16, 3.2, 0.05), paint, [0, 3.7, 0], 0, 1, '#ffc93c'); tb.add(geo.box(3.64, 0.26, 3.28, 0.08), paint, [0, 4.25, 0], 0, 1, '#1f4fa8'); tb.add(geo.box(3.2, 0.1, 2.8), paint, [0, 0.95, 0], 0, 1, '#f3e6cc');
    for (let i = 0; i < 8; i++) tb.add(geo.extrude([[0, 0.34], [0.09, 0.09], [0.34, 0], [0.09, -0.09], [0, -0.34], [-0.09, -0.09], [-0.34, 0], [-0.09, 0.09]], 0.03, 0.01), paint, [-1.4 + i * 0.4, 0.46, 1.6], [0, 0, 0], 0.55, i % 2 ? '#ffffff' : '#ffc93c');
    tb.add(geo.lathe([[0, 0], [1.42, 0], [1.42, 0.36], [1.3, 0.5], [0.4, 0.62], [0.34, 0.8], [0.46, 0.92], [0.3, 1.08], [0, 1.1]], 32), steel, [0, 4.48, 0], 0, 1, '#dfe3e8');
    for (let i = 0; i < 34; i++) { const inTin = i < 27, px = inTin ? (r() - 0.5) * 2.6 : 2.5 + r() * 1.5, py = inTin ? 1.2 + r() * 2.3 : 0.12 + (i % 3) * 0.1, pz = inTin ? 0.2 + r() * 0.85 : -0.3 + r() * 2.2, t = ['#fff0d2', '#ffb9c6', '#ffe6b4', '#fff7e6'][i % 4], rot = inTin ? [PI / 2 + (r() - 0.5) * 1.4, r() * 6, r() * 2] : [(r() - 0.5) * 0.5, r() * 6, 0]; for (const [R, a] of [[0.4, 0], [0.24, 1], [0.1, 2]]) tb.add(geo.torus(R, 0.085, 14, 5), snack, [px, py, pz], [rot[0], rot[1] + a, rot[2]], 1, t); }
    tb.build(tin);
    this.set = [cup(), cup(), tin, fruit]; this.set.forEach((s) => this.props.add(s));
    const steamM = fxMat({ vert: 'vec3 c0 = (M * vec4(0.0, 2.7, 0.0, 1.0)).xyz; p = c0 + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x * 1.3 + vec3(0.0, position.y * 2.6, 0.0); M = mat4(1.0);', frag: 'float n = nz(vec2(vUv.x * 0.30 + sin(vUv.y * 5.0 - uT * 0.8) * 0.02, vUv.y * 0.22 - uT * 0.045)).r; float x = abs(vUv.x - 0.5) * 2.0; alpha = smoothstep(0.42, 0.75, n) * smoothstep(1.0, 0.1, x) * smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.35, vUv.y) * 0.42; col = vec3(0.85, 0.72, 0.60);' });
    for (const s of this.set.slice(0, 2)) { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), steamM), s); m.renderOrder = 930; m.frustumCulled = false; }

    this.chicken = new Chicken(scene);
  }

  /** Size of the table: half width X, near edge Z1, and far edge Z0 (negative) */
  fit(X, Z0, Z1, wide) {
    const x = X + 0.8, z0 = Z0 - (wide ? 3.4 : 2.7), z1 = Z1 + 6, add = (m) => { this.scene.add(m); return m; };
    const part = (k, g, material, y, z, size) => { const old = this.table[k], { position: p, uv } = g.attributes; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / size, p.getX(i) / size); old?.geometry.dispose(); const m = old || add(new THREE.Mesh(g, material())); m.geometry = g; m.position.set(0, y, z); m.receiveShadow = true; this.table[k] = m; };
    const w = x * 2 - 0.7, d = Z1 - Z0 + 0.95, mid = (Z0 + Z1) / 2 - 0.02, sheet = new THREE.PlaneGeometry(w, d).rotateX(-PI / 2);
    part('wood', geo.box(x * 2, 0.9, z1 - z0, 0.16), () => skin(skin(mat({ solid: true, color: '#5d3b20', roughness: 0.34, envMapIntensity: 0.9 }), 'wood', { color: '#f0cfae' }), 'wood_n', { slot: 'normalMap' }), -0.9, (z0 + z1) / 2, 13);
    this.uCloth ||= { value: new THREE.Vector4() }; this.uCloth.value.set(0, mid, w / 2, d / 2);
    part('cloth', sheet, () => skin(mat({ solid: true, color: '#ffffff', roughness: 0.8, envMapIntensity: 0.8, uniforms: { uCloth: this.uCloth }, ...BATIK }), 'fabric_n', { slot: 'normalMap' }), 0.012, mid, 7);

    const back = z0 - 0.8, up = wide ? 0.7 : 0; this.rail.position.set(0, up, back);
    this.cloths[0].position.x = -x * (wide ? 0.82 : 0.66); this.cloths[1].position.x = x * (wide ? 0.84 : 0.7);
    this.posts.position.z = back + 0.6; this.sides.forEach((s) => { s.position.x = s.userData.k * (x + 2.2); }); this.kentongan.position.set(x + (wide ? 0.2 : -0.9), wide ? 14.2 : 12.4, 1.2);
    for (const l of this.lines) { l.traverse((o) => { o.geometry?.dispose(); }); l.clear(); }
    this.string(this.lines[0], [-x - 2, 16.6, 0.5], [x + 2, 16.4, 0.5], wide ? 3 : 2.6, wide ? 19 : 9, { flags: true, size: 0.27 }); this.string(this.lines[1], [-x - 2, up + 1.6, 0.2], [x + 2, up + 1.6, 0.2], 0.55, wide ? 26 : 13, { size: 0.15 });
    const pz = Z0 - (wide ? 1.8 : 1.35), at = wide ? [[-X * 0.62, pz], [X * 0.38, pz - 0.4], [X * 0.66, pz], [-X * 0.36, pz]] : [[-X * 0.7, pz], [X * 0.42, pz], [X * 0.8, pz], [-X * 0.36, pz]];
    this.set.forEach((s, i) => { s.position.set(at[i][0], 0, at[i][1]); s.scale.setScalar(wide ? 0.66 : 0.56); }); this.set[1].rotation.y = 2; this.set[2].rotation.y = wide ? -0.12 : -0.2;
    this.near2.position.set(0, up + 3.4, back - 2);
    this.moon.set(wide ? -0.215 : -0.10, wide ? 0.105 : 0.150, -0.974).normalize(); Object.assign(G.uFogC.value, { x: this.moon.x, y: this.moon.y, z: this.moon.z });
    this.chicken.home.set(X * (wide ? 0.08 : 0.04), up + 0.46, back); this.chicken.homeTurn = 1.05; if (this.chicken.mode === 'sleep') this.chicken.rest();
    const L = this.light, r = Math.hypot(X + 3, (Z1 - Z0) / 2 + 3); this.aim = new THREE.Vector3(0, 0, (Z0 + Z1) / 2); L.angle = Math.atan2(r + 2.5, 33); L.target.position.copy(this.aim); L.target.updateMatrixWorld(); L.shadow.camera.near = 8; L.shadow.camera.far = 70;
  }

  update(dt, still, eye) {
    const above = eye.y > 28; this.roof.visible = this.lamp.visible = this.dust.visible = !above; // the camera of the game looks from above
    this.time += dt; const t = this.time, a = still ? 0 : Math.sin(t * 0.8) * 0.05, b = still ? 0 : Math.cos(t * 0.63) * 0.035;
    G.uFogD.value.w = still ? 1 : t % 3600; this.sky.position.copy(eye); this.lamp.rotation.set(b, 0, a);
    const flick = 1 + (still ? 0 : Math.sin(t * 11) * 0.008 + Math.sin(t * 5.3) * 0.012);
    this.light.position.set(this.aim.x + Math.sin(a) * 34 + 2, 33, this.aim.z - 7 + Math.sin(b) * 34); this.light.intensity = 3.3 * flick;
    if (!still) this.cloths.forEach((c, i) => { c.rotation.x = Math.sin(t * 0.9 + i * 2) * 0.03; });
    this.kentongan.rotation.z = this.knock > 0 ? Math.sin(t * 40) * 0.12 * this.knock : 0; if (this.knock > 0) this.knock -= dt * 1.2;
    this.chicken.update(dt, t);
  }
}
