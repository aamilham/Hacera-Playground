// The pos ronda at night, on a hill above rice terraces. Unit: the width of one tile.
// It uses the render toolkit of Golf Rusuh: materials with rim light and fog, merged shapes, glow, and the sky dome.
// Some materials and things come from Poly Haven (see ASSETS.md). The other shapes are built here.
// Everything that does not move alone is merged, so the whole scene needs about 20 draw calls, and about 35 with shadows and glow.
import { THREE, G, fxMat, mat, mulberry } from '../golf/render/gl.js';
import * as geo from '../golf/render/geo.js';
import * as fx from '../golf/render/fx.js';
import { makeSky } from '../golf/render/post.js';

export { THREE };
const PI = Math.PI, MOON = new THREE.Vector3(-0.155, 0.165, -0.974).normalize();
const WARM = '#ffb45c', COOL = ['#7fb2ff', 0.5, 3]; // light of the bulbs, and the rim light of the moon
const set = ({ value: v }, x, y, z, w) => { v.x = x; v.y = y; v.z = z; v.w = w; };

// ---------- Pictures and models from files ----------

const PATH = '/games/mahjong/assets/', loader = new THREE.TextureLoader();
/** Put a picture on a material when it arrives. Until then, and when the download fails, the material keeps its plain color. */
export function skin(m, name, { slot = 'map', color = '#ffffff', model = false, repeat = 1 } = {}) {
  loader.load(`${PATH}${name}.webp`, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.flipY = !model; t.repeat.setScalar(repeat); if (slot === 'map') { t.colorSpace = THREE.SRGBColorSpace; m.color.set(color); }
    m[slot]?.dispose(); m[slot] = t; m.needsUpdate = true;
  });
  return m;
}
const MODELS = ['lamp', 'cup', 'plate', 'banana', 'thermos'];
/** Load all models. File: number of models, and for each model the number of vertices and indices, its size, positions (int16 x4), normals (int8 x4), uv (uint16 x2), and indices (uint16, filled up to 4 bytes). */
async function models() {
  const res = await fetch(`${PATH}things.bin`), out = {}; if (!res.ok) return out;
  const b = await res.arrayBuffer(); let o = 4;
  for (const name of MODELS) {
    const [nv, ni] = new Uint32Array(b, o, 2), [size] = new Float32Array(b, o + 8, 1), g = new THREE.BufferGeometry(); o += 12;
    const index = new Uint16Array(b, o + nv * 16, ni), pull = (a, step, n, k) => { const r = new Float32Array(ni * n); index.forEach((v, i) => { for (let j = 0; j < n; j++) r[i * n + j] = a[v * step + j] * k; }); return new THREE.BufferAttribute(r, n); };
    g.setAttribute('position', pull(new Int16Array(b, o, nv * 4), 4, 3, size / 32767)); g.setAttribute('normal', pull(new Int8Array(b, o + nv * 8, nv * 4), 4, 3, 1 / 127)); g.setAttribute('uv', pull(new Uint16Array(b, o + nv * 12, nv * 2), 2, 2, 1 / 65535));
    g.picture = true; out[name] = g; o += nv * 16 + Math.ceil(ni / 2) * 4;
  }
  return out;
}

// ---------- One material and one picture for all things ----------

// Each vertex has its own roughness, metal, glow, and sway in the wind. So a cup, a tin, and a cloth fit in one draw call.
const LOOK = { solid: true, vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide, vpars: 'attribute vec4 aLook; varying vec4 vLook;', pars: 'varying vec4 vLook;',
  vert: 'vLook = aLook; transformed.z += sin(uT * 0.9 + wp0.x * 0.7) * 0.05 * max(0.0, 1.0 - wp0.y) * aLook.w;',
  surf: 'roughnessFactor = max(vLook.x, 0.05); metalnessFactor = vLook.y; totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.55, 0.22) * vLook.z * 6.0;',
  // The moon stands behind the things, so it draws a cold line around them.
  final: 'outgoingLight += vec3(0.42, 0.62, 1.0) * pow(1.0 - ndv, 3.0) * sat(dot(wn, uFogC.xyz) * 0.6 + 0.55) * 0.55;' };
// Cells of assets/things.webp: x, y, size (of 64), and a plain color for the time before it arrives. The last one is white, for painted shapes.
const CELLS = [[0, 0, 32, '#d8d0bd'], [32, 0, 32, '#70755e'], [32, 32, 32, '#5f9483'], [0, 32, 16, '#d0b030'], [16, 32, 16, '#8d7f64'], [0, 48, 16, '#51816c'], [16, 48, 16, '#456069'], [63, 63, 1, '#ffffff']], WHITE = 1016 / 1024;
function thingsMat() {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 64; for (const [a, b, s, color] of CELLS) { x.fillStyle = color; x.fillRect(a, b, s, s); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter;
  return skin(mat({ ...LOOK, map: t, envMapIntensity: 1.2 }), 'things', { model: true });
}
/** Merges shapes into one mesh. look: [roughness, metal, glow, sway]. place: position, rotation, scale, and tint, as in Batch. */
class Bag {
  constructor(material) { this.material = material; this.batch = new geo.Batch(); this.looks = []; }
  add(g, look, ...place) {
    const n = g.attributes.position.count; if (!g.picture) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).fill(WHITE), 2));
    this.batch.add(g, this.material, ...place); this.looks.push([n, look]); return this;
  }
  mesh(parent, shadow = true) {
    const [m] = this.batch.build(parent, { cast: shadow, receive: shadow }), a = new Uint8Array(m.geometry.attributes.position.count * 4); let o = 0;
    for (const [n, look] of this.looks) for (const end = o + n * 4; o < end; o += 4) for (let j = 0; j < 4; j++) a[o + j] = (look[j] || 0) * 255;
    m.geometry.setAttribute('aLook', new THREE.BufferAttribute(a, 4, true)); return m;
  }
}
const quads = (attributes, n, material, order) => { // n flat pictures that turn to the camera, in one draw call
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, q.attributes[k]);
  for (const k in attributes) g.setAttribute(k, new THREE.InstancedBufferAttribute(Float32Array.from(attributes[k]), attributes[k].length / n)); g.instanceCount = n;
  const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.renderOrder = order; return m;
};
const FACE = 'vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);';

// ---------- Sky: a full moon, the Milky Way, thin clouds, and a volcano with lava ----------

const SKY = /* glsl */`
uniform float uShow; uniform vec4 uPeak; // direction and height of the volcano
float ridge(float az, float s, float k) { return nz(vec2(az * s, k)).r * 0.6 + nz(vec2(az * s * 2.7, k + 0.31)).b * 0.4; }
vec3 sky(vec3 d) {
  float h = d.y, az = atan(d.x, -d.z), md = dot(d, uSun), near = pow(sat(md), 10.0);
  vec3 haze = mix(vec3(0.022, 0.078, 0.150), vec3(0.200, 0.175, 0.210), near);
  vec3 c = mix(vec3(0.020, 0.050, 0.180), vec3(0.010, 0.008, 0.055), smoothstep(0.02, 0.42, h));
  c = mix(c, haze, exp(-max(h, 0.0) * 9.0) * 0.85);
  float way = dot(d, vec3(0.62, 0.52, 0.587)), milk = exp(-way * way * 26.0) * smoothstep(0.35, 0.75, nz(vec2(az * 0.35, h * 0.6)).r * 0.6 + nz(vec2(az * 0.9, h * 1.7)).b * 0.5);
  c += vec3(0.085, 0.060, 0.170) * milk * smoothstep(0.05, 0.30, h);
  c += vec3(0.80, 0.90, 1.15) * stars(d, 0.022 + milk * 0.03) * smoothstep(0.05, 0.22, h) * 1.5;
  c += vec3(0.20, 0.19, 0.26) * pow(sat(md), 60.0) + vec3(0.46, 0.38, 0.28) * pow(sat(md), 420.0);
  // The moon with its dark seas
  vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uSun)), my = cross(uSun, mx); vec2 mp = vec2(dot(d, mx), dot(d, my)) / 0.057; float mr = length(mp), disc = smoothstep(1.0, 0.97, mr) * step(0.0, md);
  float spots = smoothstep(0.42, 0.66, nz(mp * 0.105 + 0.21).r * 0.75 + nz(mp * 0.33 + 0.5).b * 0.25);
  c = mix(c, vec3(1.75, 1.50, 1.12) * mix(0.42, 1.0, 1.0 - spots) * (1.0 - 0.25 * mr * mr), disc);
  // Clouds: the moon lights their edges
  vec2 a = cloudLayer(d, 0.20, 0.50, 0.0035, uSun), b = cloudLayer(d, 0.42, 0.55, 0.006, uSun); float clear = 1.0 - 0.8 * smoothstep(1.5, 0.95, mr) * step(0.0, md); a.x *= clear; b.x *= clear;
  c = mix(c, mix(vec3(0.022, 0.030, 0.095), vec3(0.075, 0.085, 0.200) + vec3(0.72, 0.60, 0.46) * near, a.y), a.x * 0.70);
  c = mix(c, vec3(0.055, 0.070, 0.170) + vec3(0.60, 0.50, 0.40) * near * b.y, b.x * 0.4);
  // Volcano: concave slopes, a flat crater, gullies, a bright side toward the moon, and lava that runs down
  float x = az - uPeak.x, ax = abs(x), top = uPeak.y, down = sat((top - h) / top), y = top * pow(sat(1.0 - ax / 0.66), 2.4); y = min(y, top * 0.94 + nz(vec2(x * 2.0, 0.7)).r * 0.004) + (ridge(az, 1.6, 0.2) - 0.5) * 0.012 * smoothstep(0.02, 0.2, ax);
  float lean = (h - top) * 0.6, sm = nz(vec2((x - lean) * 1.3 - uT * 0.0012, h * 1.5 - uT * 0.004)).r, plume = smoothstep(0.036 + (h - top) * 0.46, 0.0, abs(x - lean + (sm - 0.5) * 0.10 * smoothstep(top, top + 0.12, h))) * smoothstep(top * 0.92, top * 1.02, h) * smoothstep(0.46, 0.16, h);
  c += vec3(0.30, 0.060, 0.045) * exp(-length(vec2(x, (h - top) * 0.8)) * 14.0);
  c = mix(c, mix(vec3(0.95, 0.27, 0.09), vec3(0.085, 0.085, 0.170), smoothstep(top - 0.01, top + 0.085, h)) * (0.45 + 0.9 * sm), plume * 0.85 * smoothstep(0.22, 0.60, sm));
  float v = smoothstep(y + 0.0020, y - 0.0020, h), gully = nz(vec2(x / max(top * 1.12 - h, 0.02) * 0.05 + 0.3, h * 0.6)).b, lit = sat(0.42 - x * 4.0 + (gully - 0.5) * 2.6);
  vec3 vc = mix(vec3(0.012, 0.018, 0.062), vec3(0.075, 0.110, 0.210), lit);
  for (int i = 0; i < 4; i++) {
    float k = float(i), end = 0.42 + 0.16 * mod(k * 2.0, 3.0), path = (k - 1.4) * 0.026 * (0.35 + down * 3.0) + (nz(vec2(down * 0.55, k * 0.37 + 0.1)).r - 0.5) * 0.085 * down, wide = mix(0.0026, 0.0009, down / end), off = abs(x - path);
    float run = smoothstep(end, end * 0.55, down) * (0.55 + 0.45 * nz(vec2(down * 1.6 - uT * 0.012, k * 0.29)).b * 1.6);
    vc += (vec3(2.9, 0.62, 0.07) * smoothstep(wide, wide * 0.3, off) + vec3(0.34, 0.045, 0.012) * exp(-off * 110.0)) * run;
  }
  vc += vec3(1.7, 0.42, 0.07) * smoothstep(top * 0.86, top, h) * smoothstep(0.034, 0.0, ax) * (0.7 + 0.3 * sin(uT * 0.7));
  c = mix(c, mix(vc, haze, smoothstep(0.075, 0.0, h) * 0.85), v);
  // Hills with trees and some far lights, lighter with the distance
  float h2 = 0.020 + (ridge(az, 0.55, 0.62) - 0.45) * 0.085, h3 = 0.002 + (ridge(az, 0.9, 0.83) - 0.45) * 0.06 + nz(vec2(az * 14.0, 0.4)).b * 0.004;
  c = mix(c, mix(vec3(0.012, 0.040, 0.092), haze, 0.45 + 0.35 * smoothstep(0.03, -0.02, h)), smoothstep(h2 + 0.0016, h2 - 0.0016, h));
  float s3 = smoothstep(h3 + 0.0014, h3 - 0.0014, h); c = mix(c, mix(vec3(0.005, 0.022, 0.046), haze, 0.18 + 0.38 * smoothstep(0.015, -0.03, h)), s3);
  vec2 lp = vec2(az * 150.0, h * 190.0), li = floor(lp); float lk = hash(vec3(li, 3.0)); c += vec3(1.9, 0.95, 0.30) * step(0.955, lk) * smoothstep(0.42, 0.08, length(fract(lp) - 0.5)) * s3 * smoothstep(-0.05, -0.01, h) * fract(lk * 91.0);
  c = mix(c, vec3(0.008, 0.022, 0.042), smoothstep(-0.03, -0.12, h));
  // Only for reflections: the lamp above the table and the row of bulbs
  c += uShow * (vec3(9.0, 5.4, 2.3) * smoothstep(0.90, 0.985, dot(d, normalize(vec3(0.05, 0.82, -0.50)))) + vec3(3.0, 1.6, 0.6) * smoothstep(0.10, 0.0, abs(h - 0.34)) * step(0.45, sin(az * 14.0)) * step(0.0, -d.z));
  return c;
}`;

// ---------- The valley: rice terraces, a village, palms, and mist ----------

const VALLEY = -13, STEP = 1.55;
function height(x, z) { // smooth height of the slope, before the terraces cut it
  const far = Math.max(0, -z - 24), w = Math.sin(x * 0.041 + 1.3) * 3.4 + Math.sin(x * 0.093 - z * 0.035) * 1.7 + Math.sin(z * 0.061 + x * 0.02 + 2) * 2.2;
  return VALLEY - 1.5 + w * Math.min(1, 0.35 + far / 90) + far * 0.074 + (far > 95 ? (far - 95) * 0.03 : 0) - 7 * Math.exp(-(((x - 8) / 26) ** 2)) * Math.min(1, far / 60);
}

function valley() {
  const nx = 70, nz = 60, pos = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const v = j / nz, z = -21 - v * v * 215 - v * 12, x = (i / nx - 0.5) * (150 + v * 190);
    pos.push(x, height(x, z), z);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(), n = pos.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setIndex(idx);
  // The ground is smooth. The shader cuts the terraces for each pixel, so the edges of the fields are always sharp.
  return new THREE.Mesh(g, fxMat({ transparent: false, depthWrite: true, side: THREE.DoubleSide, pars: /* glsl */`
    float hill(vec2 p) { float x = p.x, z = p.y, far = max(0.0, -z - 24.0), w = sin(x * 0.041 + 1.3) * 3.4 + sin(x * 0.093 - z * 0.035) * 1.7 + sin(z * 0.061 + x * 0.02 + 2.0) * 2.2, gx = (x - 8.0) / 26.0; return ${(VALLEY - 1.5).toFixed(2)} + w * min(1.0, 0.35 + far / 90.0) + far * 0.074 + max(far - 95.0, 0.0) * 0.03 - 7.0 * exp(-gx * gx) * min(1.0, far / 60.0); }
    float hash1(float n) { return fract(sin(n * 91.7) * 43758.5); }`,
  frag: /* glsl */`
    float q = hill(vWp.xz) / ${STEP}, f = fract(q), n = floor(q), field = n + floor(vWp.x / 23.0 + sin(n * 2.4) * 2.0) * 7.13, k = hash1(field), dist = length(vWp - cameraPosition), aa = fwidth(q) * 1.2;
    vec3 M = uFogC.xyz; float toward = pow(sat(dot(-V, normalize(vec3(M.x, 0.0, M.z)))), 14.0); // the direction of the moon on the ground
    float village = exp(-dot((vWp.xz - vec2(8.0, -98.0)) * vec2(0.024, 0.034), (vWp.xz - vec2(8.0, -98.0)) * vec2(0.024, 0.034)));
    // Water: it shows the sky, the moon as a path of light, and the lights of the village
    float w1 = nz(vWp.xz * vec2(0.055, 0.12) + uT * 0.006).r, w2 = nz(vWp.xz * vec2(0.17, 0.42) - uT * 0.010).b;
    vec3 R = reflect(-V, normalize(vec3((w1 - 0.5) * 0.10 + (w2 - 0.5) * 0.06, 1.0, (w2 - 0.5) * 0.20))); float md = sat(dot(R, M));
    vec3 water = mix(vec3(0.012, 0.045, 0.110), vec3(0.075, 0.150, 0.290), pow(1.0 - sat(R.y), 3.0)) + vec3(0.62, 0.48, 0.36) * pow(md, 26.0) * 0.55 * smoothstep(0.38, 0.72, w2 * 0.7 + w1 * 0.3) + vec3(3.2, 2.4, 1.5) * pow(md, 260.0) * smoothstep(0.30, 0.65, w2) + vec3(0.75, 0.33, 0.09) * village * smoothstep(0.52, 0.78, w2 * 0.6 + w1 * 0.45) * 0.8;
    float rows = 0.5 + 0.5 * sin((vWp.x + vWp.z * 0.35) * 3.2) * smoothstep(120.0, 40.0, dist); vec3 rice = mix(vec3(0.006, 0.050, 0.050), vec3(0.030, 0.135, 0.075), nz(vWp.xz * 0.06).r * 0.75 + rows * 0.30) + vec3(0.10, 0.12, 0.07) * toward * (0.4 + 0.6 * rows);
    vec3 soil = mix(vec3(0.006, 0.014, 0.022), vec3(0.030, 0.045, 0.045), nz(vWp.xz * 0.17).b);
    col = mix(water, rice, smoothstep(0.47, 0.53, k) * (0.88 + 0.12 * rows)); col += vec3(0.42, 0.17, 0.04) * village * 0.16;
    col = mix(col, soil, smoothstep(0.80 - aa, 0.80 + aa, f)); // the wall of the terrace
    float bund = smoothstep(0.725 - aa, 0.74, f) * smoothstep(0.81 + aa, 0.79, f); col = mix(col, vec3(0.085, 0.150, 0.165) + vec3(0.34, 0.29, 0.21) * toward, bund * 0.8); // its path catches the moon
    float side = abs(fract(vWp.x / 23.0 + sin(n * 2.4) * 2.0) - 0.5) * 23.0; col = mix(vec3(0.060, 0.110, 0.120), col, smoothstep(0.25, 0.55 + dist * 0.004, side) * 0.75 + 0.25);` }));
}

/** The houses in one draw call. uv.x is above 1 on the windows. Returns the places of their light. */
function village(parent, r) {
  const M = fxMat({ transparent: false, depthWrite: true, vertexColors: true, vpars: 'varying vec3 vK;', pars: 'varying vec3 vK;', vert: 'vK = color.rgb;', frag: /* glsl */`
    float moonlit = sat(dot(vN, uFogC.xyz)), front = sat(vN.z), low = smoothstep(3.4, 0.4, vUv.y);
    col = vK * (vec3(0.050, 0.085, 0.190) * (0.6 + 0.4 * vN.y) + vec3(0.55, 0.72, 1.05) * moonlit * 1.2 + vec3(1.35, 0.60, 0.17) * front * low * 0.8);
    if (vUv.x > 1.0) col = vK * vec3(5.6, 2.7, 0.80);` });
  const b = new geo.Batch(), glows = [], box = (w, h, d, u = 0) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.attributes.uv.array.fill(u); return g; }, post = box(0.16, 0.8, 0.16), wall = box(2.5, 1.5, 2.8), gable = box(1.5, 0.9, 0.05), pane = box(0.6, 0.66, 0.05, 2);
  const roof = geo.extrude([[-1.95, -0.12], [-0.75, 0.62], [-0.42, 1.38], [0.42, 1.38], [0.75, 0.62], [1.95, -0.12], [1.7, -0.12], [0.6, 0.45], [-0.6, 0.45], [-1.7, -0.12]], 3.5, 0); roof.attributes.uv.array.fill(0);
  const house = (x, z, s, turn) => {
    const y = height(x, z), m = geo.matrix([x, y, z], turn, s), at = (g, p, t, rot, sc) => b.add(g, M, m.clone().multiply(geo.matrix(p, rot, sc)), 0, 1, t);
    for (const [px, pz] of [[-1.1, -1.2], [1.1, -1.2], [-1.1, 1.2], [1.1, 1.2]]) at(post, [px, 0.1, pz], '#1c1613');
    at(wall, [0, 1.25, 0], '#6a4a38'); at(gable, [0, 2.3, 1.38], '#4a3428'); at(roof, [0, 2.0, 0], ['#7d4334', '#5d3b3c', '#6d4a34'][Math.floor(r() * 3)]);
    for (const [px, pz, rot] of [[-0.62, 1.42, 0], [0.62, 1.42, 0], [1.27, 0.5, PI / 2], [-1.27, 0.5, PI / 2]]) at(pane, [px, 1.26, pz], r() < 0.2 ? '#3a2412' : '#ffffff', rot);
    const p = new THREE.Vector3(0, 1.3, 1.6).applyMatrix4(m); glows.push([p.x, p.y, p.z, 8 * s, WARM, 0.55]);
  };
  // A village with a street that climbs the slope, and some lonely houses
  for (let i = 0; i < 30; i++) { const t = i / 30; house(-30 + t * 78 + Math.sin(i * 1.7) * 9, -78 - ((i * 37) % 30) * 3.0, 1.5 + r() * 0.5, (r() - 0.5) * 0.9); }
  for (const [x, z] of [[-52, -70], [-70, -112], [-16, -44], [24, -38], [68, -90], [86, -132], [-44, -150], [10, -178], [44, -170]]) house(x, z, 1.55, (r() - 0.5) * 1.2);
  for (let i = 0; i < 26; i++) { const x = -34 + r() * 90, z = -40 - r() * 130; glows.push([x, height(x, z) + 2.6, z, 3.2, r() < 0.8 ? WARM : '#cfe6ff', 1.7]); }
  b.build(parent, { cast: false, receive: false }); return glows;
}

// A coconut palm: a bent trunk and a crown of fronds. uv.y above 1 marks the trunk.
function palmGeometry(seed, tall) {
  const r = mulberry(seed), pos = [], uv = [], lean = (r() - 0.5) * 3.4, top = [lean, tall, (r() - 0.5) * 2], trunk = geo.tube([[0, -1, 0], [lean * 0.12, tall * 0.35, 0], [lean * 0.5, tall * 0.72, top[2] * 0.5], top], (t) => 0.34 - t * 0.14, 8, 5);
  pos.push(...trunk.attributes.position.array); for (let i = 0; i < trunk.attributes.position.count; i++) uv.push(0, 2);
  for (let k = 0; k < 17; k++) {
    const a = k * 2.4 + r() * 0.5, up = 0.95 - (k / 17) * 1.35 + r() * 0.2, len = 4.6 + r() * 1.5, dx = Math.cos(a), dz = Math.sin(a), at = (t, s) => { const o = t * len, y = Math.sin(up) * o - 0.17 * o * o * (0.75 + (1 - up) * 0.3), w = 1.15 * Math.sin(Math.min(1, t * 1.15 + 0.1) * PI) ** 0.6 * s; return [top[0] + dx * o * Math.cos(up * 0.7) - dz * w, top[1] + y - Math.abs(s) * 0.55 * t, top[2] + dz * o * Math.cos(up * 0.7) + dx * w]; };
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const t0 = i / 6, t1 = (i + 1) / 6, A = at(t0, 0), B = at(t1, 0), C = at(t0, s), D = at(t1, s); pos.push(...A, ...B, ...C, ...B, ...D, ...C); uv.push(0, t0, 0, t1, 1, t0, 0, t1, 1, t1, 1, t0); }
  }
  return geo.fromTris(pos, uv);
}
const palmMat = () => fxMat({ transparent: false, depthWrite: true, vert: 'float sway = sat(uv.y) * step(uv.y, 1.5); p.x += sin(uT * 0.9 + wp0.x) * 0.24 * sway; p.y += sin(uT * 1.3 + wp0.z) * 0.14 * sway;',
  frag: `float leaf = step(vUv.y, 1.5); if (leaf > 0.5) { float c = fract(vUv.y * 15.0 - vUv.x * 0.9); if (vUv.x > 0.10 && c > 0.62) discard; }
    vec3 N2 = normalize(vN); float l = sat(dot(faceforward(N2, -V, N2), uFogC.xyz)), back = pow(sat(dot(-V, uFogC.xyz)), 6.0);
    l *= l; col = mix(vec3(0.005, 0.008, 0.018), vec3(0.003, 0.014, 0.024), leaf) + vec3(0.010, 0.046, 0.064) * l + vec3(0.24, 0.24, 0.15) * back * leaf * l;` });

// Leaves of banana plants behind the rail. One plant is 6 leaves. uBulb: height and depth of the bulbs that light them.
function plantGeometry() {
  const pos = [], uv = [], r = mulberry(4);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05 + r() * 0.5, len = 4.6 + r() * 1.8, out = 0.8 + r() * 1.5, c = Math.cos(a), s = Math.sin(a);
    const at = (t, e) => { const w = 0.92 * Math.sin(Math.min(1, t * 0.93 + 0.05) * PI) ** 0.7 * e, o = out * t * (0.4 + t * 1.5), y = len * t * (1 - 0.42 * t * t) + Math.abs(e) * 0.34 * Math.sin(t * PI); return [c * o - s * w, y, s * o + c * w]; };
    for (let i = 0; i < 6; i++) for (const e of [-1, 1]) { const t0 = i / 6, t1 = (i + 1) / 6, A = at(t0, 0), B = at(t1, 0), C = at(t0, e), D = at(t1, e); pos.push(...A, ...B, ...C, ...B, ...D, ...C); uv.push(0, t0, 0, t1, 1, t0, 0, t1, 1, t1, 1, t0); }
  }
  return geo.fromTris(pos, uv);
}
const plantMat = (uBulb) => fxMat({ transparent: false, depthWrite: true, uniforms: { uBulb }, pars: 'uniform vec4 uBulb;', vert: 'p.xz += vec2(sin(uT * 1.1 + wp0.x), cos(uT * 0.8 + wp0.x * 1.7)) * 0.16 * uv.y * uv.y;',
  frag: `if (vUv.x > 0.45 && fract(vUv.y * 6.0 + vUv.x * 0.4) > 0.93) discard; // wind tears the leaves
    vec3 N2 = normalize(vN); N2 = faceforward(N2, -V, N2); float l = sat(dot(N2, uFogC.xyz)), back = sat(-dot(N2, uFogC.xyz)), vein = 0.82 + 0.18 * sin((vUv.y * 13.0 - vUv.x * 2.2) * 6.283), rib = smoothstep(0.10, 0.03, vUv.x);
    float near = exp(-length(vWp.yz - uBulb.xy) * 0.24), warm = near * (0.35 + 0.65 * sat(dot(N2, normalize(vec3(0.0, uBulb.xy - vWp.yz)))));
    col = vec3(0.003, 0.016, 0.022) + vec3(0.014, 0.075, 0.085) * l * l * vein + vec3(0.014, 0.070, 0.048) * back * back * vein + vec3(0.62, 0.46, 0.07) * warm * warm * vein; col = mix(col, col * 1.8 + vec3(0.004, 0.02, 0.02), rib); col *= 0.12 + 0.88 * smoothstep(0.05, 0.6, vUv.y);` });

// Long banks of mist between the terraces. list: x, y, z, width
const mist = (list) => quads({ aP: list.flat() }, list.length, fxMat({ fog: false, vpars: 'attribute vec4 aP; varying float vR;', pars: 'varying float vR;',
  vert: `${FACE} vR = fract(aP.z * 0.37); p = aP.xyz + vec3(sin(uT * 0.035 + aP.z) * 5.0, 0.0, 0.0) + rt * position.x * aP.w + vec3(0.0, position.y * aP.w * 0.20, 0.0); M = mat4(1.0);`,
  frag: `float n = nz(vec2(vUv.x * 0.55 + vR + uT * 0.0016, vUv.y * 0.16 + vR)).r * 0.65 + nz(vec2(vUv.x * 1.5 - vR - uT * 0.0022, vUv.y * 0.40)).b * 0.45, y = vUv.y * 2.0 - 1.0;
    alpha = smoothstep(0.0, 0.30, vUv.x) * smoothstep(1.0, 0.70, vUv.x) * pow(max(1.0 - y * y, 1e-4), 1.6) * smoothstep(0.34, 0.86, n) * 0.55;
    float m = sat(dot(-V, uFogC.xyz)); col = mix(vec3(0.030, 0.090, 0.185), vec3(0.085, 0.150, 0.265), n) + vec3(0.26, 0.21, 0.17) * pow(m, 22.0);` }), 920);

// ---------- Chicken ----------

// One feather: a leaf that bends, with the tip to -z.
function feather(len, wide, bend = 0.12) {
  const pos = [], at = (t, s) => [s * wide * Math.sin(Math.min(1, t * 0.82 + 0.16) * PI) ** 0.75, bend * Math.sin(t * PI) - Math.abs(s) * wide * 0.35, -t * len];
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const A = at(i / 4, 0), B = at((i + 1) / 4, 0), C = at(i / 4, s), D = at((i + 1) / 4, s); if (s > 0) pos.push(...A, ...C, ...B, ...B, ...C, ...D); else pos.push(...A, ...B, ...C, ...B, ...D, ...C); }
  return geo.paint(geo.flat(geo.fromTris(pos), 1.2), (x, y, z) => 0.62 + 0.5 * (-z / len));
}
const COAT = [0.5], SKIN = [0.33], EYE = [0.06];
const BODY = 0, WING = [1, 2], HEAD = 3, LID = [4, 5], LEG = [6, 7];

/** The chicken on the rail. It is one skinned mesh: each part is a bone, so it needs one draw call. */
export class Chicken {
  constructor(parent) {
    const r = mulberry(5), bones = Array.from({ length: 8 }, () => new THREE.Bone()), bag = new Bag(mat({ ...LOOK, envMapIntensity: 1, rim: ['#ffc98a', 0.32, 2.6] })), index = [];
    const add = (bone, g, look, ...place) => { bag.add(g, look, ...place); index.push(bone); };
    this.root = new THREE.Group(); this.root.scale.setScalar(1.05); parent.add(this.root);
    // Rows of feathers over an egg shape
    const cover = (bone, [a, c, d], rows, tint, { from = 0.16, to = 0.95, len = 0.5, wide = 0.2, lift = 0.24, off = [0, 0, 0] } = {}) => {
      for (let i = 0; i < rows; i++) {
        const u = from + ((to - from) * i) / (rows - 1), z = Math.cos(u * PI), q = Math.sin(u * PI), n = Math.max(4, Math.round(15 * q));
        for (let k = 0; k < n; k++) {
          const p = ((k + (i % 2) / 2) / n) * PI * 2, N = new THREE.Vector3((Math.cos(p) * q) / a, (Math.sin(p) * q) / c, z / d).normalize(), P = new THREE.Vector3(Math.cos(p) * q * a, Math.sin(p) * q * c, z * d), back = new THREE.Vector3(0, -0.18, -1).addScaledVector(N, -new THREE.Vector3(0, -0.18, -1).dot(N) + lift).normalize(), X = new THREE.Vector3().crossVectors(N, back).normalize();
          const m = new THREE.Matrix4().makeBasis(X, new THREE.Vector3().crossVectors(back, X).normalize(), back.negate()).setPosition(P.x + off[0], P.y + off[1], P.z + off[2]);
          add(bone, feather(len * (0.85 + r() * 0.3), wide), COAT, m, 0, 1, new THREE.Color(tint(u, p, r())));
        }
      }
    };
    const mix = (a, c, t) => `#${new THREE.Color(a).lerp(new THREE.Color(c), Math.min(1, Math.max(0, t))).getHexString()}`;
    add(BODY, geo.ball(1, 18, 12), COAT, [0, 0, 0], 0, [0.8, 0.76, 1.06], '#d9a867');
    cover(BODY, [0.84, 0.8, 1.12], 11, (u, p, q) => (Math.sin(p) < -0.25 ? mix('#f3dfb8', '#d8a35c', q * 0.5) : mix('#d9822f', '#8f3216', u * 0.9 + q * 0.35)), { from: 0.05 });
    // Tail: long bent feathers, dark green and blue
    for (let i = 0; i < 15; i++) { const s = (i % 5) - 2, row = Math.floor(i / 5), len = 1.55 + row * 0.28 - Math.abs(s) * 0.1; add(BODY, feather(len, 0.19, -0.42), [0.3, 0.2], [s * 0.12, 0.42 + row * 0.08, -0.82], [0.98 + row * 0.16, -s * 0.2, 0], 1, ['#0f7a5a', '#164f8f', '#0c4a48', '#1d8b5c', '#4a2a86'][(i * 2) % 5]); }
    for (const k of [-1, 1]) add(BODY, geo.ball(0.36, 12, 8), COAT, [k * 0.36, -0.5, 0.02], 0, [0.8, 1.05, 0.95], '#e9c894');
    WING.forEach((bone, n) => {
      const k = n ? 1 : -1; add(bone, geo.ball(0.6, 14, 9), COAT, [0, -0.3, -0.05], [0.2, 0, 0], [0.24, 0.72, 1.08], '#8f3a18');
      for (const q of [k, -k]) for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) add(bone, feather(0.62 + row * 0.16, 0.15), COAT, [q * (0.17 - row * 0.02), -0.02 - i * 0.115, 0.44 - row * 0.34], [0.1 + i * 0.03, 0, q * (PI / 2 - 0.15)], 1, // outside and inside
        row === 2 ? ['#14504d', '#1b4270'][i % 2] : mix('#d8812c', '#7c2a12', row * 0.4 + r() * 0.4));
    });
    add(HEAD, geo.ball(0.5, 14, 10), COAT, [0, 0.32, 0.02], 0, [0.82, 1.5, 0.82], '#e8a23c');
    cover(HEAD, [0.46, 0.44, 0.5], 5, (u, p, q) => mix('#ffc65a', '#d9761c', u * 0.7 + q * 0.4), { len: 0.62, wide: 0.13, lift: 0.1, from: 0.24, off: [0, 0.62, 0.02] });
    for (let row = 0; row < 4; row++) for (let k = 0; k < 12; k++) { const a = ((k + (row % 2) / 2) / 12) * PI * 2, R = 0.36 + row * 0.055; add(HEAD, feather(0.62, 0.12, 0.05), COAT, new THREE.Matrix4().makeRotationY(a).multiply(geo.matrix([0, 0.92 - row * 0.25, -R], [-1.25 + row * 0.08, 0, 0])), 0, 1, mix('#ffcf6a', '#c2590f', row * 0.2 + r() * 0.35)); }
    add(HEAD, geo.ball(0.43, 18, 12), COAT, [0, 1.02, 0.1], 0, [0.92, 0.95, 1], '#f2b04e');
    add(HEAD, geo.lathe([[0, 0.5], [0.1, 0.3], [0.17, 0.06], [0.16, 0]], 12), SKIN, [0, 0.99, 0.46], [PI / 2 + 0.12, 0, 0], [1, 1, 0.85], '#f39a1e'); add(HEAD, geo.lathe([[0, 0.32], [0.09, 0.16], [0.13, 0]], 10), SKIN, [0, 0.89, 0.46], [PI / 2 + 0.3, 0, 0], [1, 1, 0.6], '#d9790f');
    // Comb, wattles, and red cheeks
    add(HEAD, geo.extrude([[-0.36, 0], [-0.44, 0.2], [-0.33, 0.44], [-0.24, 0.2], [-0.13, 0.56], [-0.03, 0.24], [0.1, 0.6], [0.17, 0.24], [0.31, 0.48], [0.33, 0.14], [0.4, -0.02], [0.2, -0.1], [-0.2, -0.1]], 0.1, 0.05), SKIN, [0, 1.4, 0.1], [0, -PI / 2, 0], 1, '#e3201b');
    for (const k of [-1, 1]) {
      add(HEAD, geo.ball(0.13, 10, 8), SKIN, [k * 0.1, 0.66, 0.46], [0.15, 0, k * 0.15], [0.62, 1.5, 0.7], '#e3201b'); add(HEAD, geo.ball(0.2, 12, 8), SKIN, [k * 0.27, 1.0, 0.3], 0, [0.6, 0.9, 0.9], '#e8483a');
      add(HEAD, geo.ball(0.125, 12, 9), EYE, [k * 0.325, 1.12, 0.33], 0, 1, '#f7c23c'); add(HEAD, geo.ball(0.095, 12, 9), EYE, [k * 0.365, 1.125, 0.365], 0, 1, '#0c0806'); add(HEAD, geo.ball(0.03, 8, 6), EYE, [k * 0.41, 1.17, 0.43], 0, 1, '#ffffff');
      add(LID[k > 0 ? 1 : 0], geo.ball(0.165, 12, 8), SKIN, [0, 0, 0], 0, 1, '#d98a4e');
    }
    LEG.forEach((bone) => { add(bone, geo.cyl(0.075, 0.09, 0.85, 8), SKIN, [0, -0.85, 0], 0, 1, '#f0a01e'); for (const a of [-0.55, 0, 0.55, PI]) add(bone, geo.tube([[0, -0.8, 0], [Math.sin(a) * 0.16, -0.77, Math.cos(a) * 0.18], [Math.sin(a) * 0.3, -0.86, Math.cos(a) * 0.36]], (t) => 0.065 - t * 0.035, 5, 5), SKIN, [0, 0, 0], 0, a === PI ? 0.7 : 1, '#f0a01e'); });

    const [body, w0, w1, head, l0, l1, g0, g1] = bones; this.bones = { body, w0, w1, head, l0, l1, g0, g1 }; this.root.add(body); body.add(w0, w1, head, g0, g1); head.add(l0, l1);
    w0.position.set(-0.76, 0.22, 0); w1.position.set(0.76, 0.22, 0); l0.position.set(-0.337, 1.125, 0.345); l1.position.set(0.337, 1.125, 0.345); g0.position.set(-0.34, -0.62, 0); g1.position.set(0.34, -0.62, 0);
    // The shapes are in the coordinates of their bones, so the inverse matrices do nothing.
    const skinned = new THREE.SkinnedMesh(), still = bag.mesh(this.root), n = still.geometry.attributes.position.count, at = new Uint8Array(n * 4), weight = new Uint8Array(n * 4); let o = 0;
    bag.looks.forEach(([count], i) => { for (let k = 0; k < count; k++, o += 4) { at[o] = index[i]; weight[o] = 255; } });
    still.geometry.setAttribute('skinIndex', new THREE.BufferAttribute(at, 4)); still.geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true)); this.root.remove(still);
    skinned.geometry = still.geometry; skinned.material = still.material; skinned.castShadow = skinned.receiveShadow = true; skinned.frustumCulled = false; this.root.add(skinned);
    skinned.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    body.rotation.order = 'YXZ'; this.t = 0; this.until = 0; this.up = 0;
  }

  /** Wake up for some seconds: flap, and then stand proud. */
  wake(sec = 2.2) { if (this.t >= this.until) this.t = 0; this.until = Math.max(this.until, this.t + sec); }
  rest() { this.until = 0; }

  update(dt, time, still) {
    this.t += dt; const awake = this.t < this.until, { body, w0, w1, head, l0, l1, g0, g1 } = this.bones; if (!awake && this.up < 0.001 && still) time = 0;
    this.up += ((awake ? 1 : 0) - this.up) * (still ? 1 : Math.min(1, dt * (awake ? 11 : 2.4))); const u = this.up, v = 1 - u, breath = Math.sin(time * 1.5);
    // It flaps when it gets up and once more at the end of the show. Between, it holds its wings a little open and looks around.
    const beat = still ? 0 : Math.max(sm(1.15, 0.7, this.t), sm(0.3, 0.55, this.t % 2.6 - 1.7) * sm(0.9, 0.75, this.t % 2.6 - 1.7) * 0.8) * u, flap = beat * (1.2 + 1.2 * Math.sin(this.t * 34)) + 0.16 * u, look = still ? 0.3 : Math.sin(this.t * 1.9) * 0.55;
    const duck = v * (0.62 + breath * 0.025); body.position.y = 1.5 - duck + beat * 0.12; body.rotation.set(-0.30 * u, -0.6 * u, 0); // awake, it turns to the player, so everybody sees the wings
    body.scale.setScalar(1 + v * breath * 0.012);
    head.position.set(0, 0.42 - v * 0.42 + u * 0.10, 0.72 - u * 0.06); head.rotation.set(v * (0.85 + breath * 0.02) - u * (0.02 - beat * 0.3), u * look, v * 0.12);
    w0.rotation.set(0, 0, -flap); w1.rotation.set(0, 0, flap); w0.scale.setScalar(1 + beat * 0.4); w1.scale.setScalar(1 + beat * 0.4); g0.position.y = g1.position.y = -0.62 + duck; g0.rotation.x = g1.rotation.x = 0.30 * u;
    // Asleep, one eye opens from time to time.
    const peek = time % 13, eye = Math.max(u, still ? 0 : sm(0, 0.25, peek) * sm(1.9, 1.7, peek)); l1.scale.setScalar(Math.max(0.01, 1 - eye)); l0.scale.setScalar(Math.max(0.01, 1 - u));
  }
}
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- The cloth on the table: batik with rain clouds and a border of gold ----------

const FIELD = ['#1450bb', '#1147aa', '#0f3e9a', '#0d368a', '#0b2f7b', '#0a286d'], GROUND = '#092d7c', LINE = '#2866c8', GOLD = '#c08c38', DARK = '#3a0c1c';
const LOBES = [[0, 0, 0.92], [-1.05, 0.16, 0.72], [1.10, 0.22, 0.68], [-1.95, 0.46, 0.46], [2.0, 0.5, 0.44], [-2.58, 0.68, 0.24], [2.62, 0.70, 0.22], [-0.52, -0.52, 0.56], [0.60, -0.50, 0.46], [0, 0.62, 0.40]];
/** Draw it once in a picture. Mega mendung: clouds in many layers. Parang: rows of bent knives. w, d: size of the cloth. */
function batik(w, d) {
  const c = document.createElement('canvas'), k = 2048 / Math.max(w, d), x = c.getContext('2d'), r = mulberry(12); c.width = Math.round(w * k); c.height = Math.round(d * k); x.scale(k, k); x.translate(w / 2, d / 2);
  x.fillStyle = GROUND; x.fillRect(-w, -d, w * 2, d * 2);
  const cloud = (cx, cy, s, sx, sy) => {
    x.save(); x.translate(cx, cy); x.scale(s * sx, s * sy);
    FIELD.forEach((tone, i) => { const f = 1 - i * 0.145; x.beginPath(); for (const [a, b, q] of LOBES) { x.moveTo((a + q) * f, b * f + (1 - f) * 0.7); x.arc(a * f, b * f + (1 - f) * 0.7, q * f, 0, 7); } x.lineWidth = i ? 0.03 : 0.07; x.strokeStyle = LINE; x.stroke(); x.fillStyle = tone; x.fill(); });
    x.restore();
  };
  for (let j = 0, y = -d / 2 + 1; y < d / 2 + 2; j++, y += 1.72) for (let i = -1; i < w / 4.6 + 1; i++) cloud(-w / 2 + (i + (j % 2) / 2) * 4.6 + r() * 0.4, y + r() * 0.25, 0.80 + r() * 0.16, r() < 0.5 ? 1 : -1, j % 2 ? -1 : 1);
  // The clouds get calm toward the middle, because the tiles lie there.
  x.save(); x.scale(w / 2, d / 2); const calm = x.createRadialGradient(0, 0, 0, 0, 0, 1.1); calm.addColorStop(0, '#0a3692bb'); calm.addColorStop(0.55, '#0a369270'); calm.addColorStop(1, '#0a369200'); x.fillStyle = calm; x.fillRect(-1, -1, 2, 2); x.restore();
  // A round flower in the middle: petals of kawung. It is a frame for the tray of the marker tile.
  const R = Math.min(w, d) * 0.23; x.save(); x.strokeStyle = GOLD; x.globalAlpha = 0.45; x.fillStyle = GROUND;
  const ring = (q, l) => { x.beginPath(); x.arc(0, 0, q, 0, 7); x.lineWidth = l; x.stroke(); }; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill(); ring(R, 0.07); ring(R * 0.94, 0.025);
  for (const [n, q, long, thick, turn] of [[16, 0.75, 0.165, 0.085, 0], [8, 0.36, 0.17, 0.095, 0.39]]) for (let i = 0; i < n; i++) { x.save(); x.rotate((i / n) * PI * 2 + turn); x.translate(R * q, 0); for (const [f, l] of [[1, 0.045], [0.5, 0.03]]) { x.beginPath(); x.ellipse(0, 0, R * long * f, R * thick * f, 0, 0, 7); x.lineWidth = l; x.stroke(); } x.restore(); }
  ring(R * 0.55, 0.03); ring(R * 0.16, 0.05); ring(R * 0.07, 0.05); x.restore();
  // The border on each side
  const B = 1.5, H = 0.80, top = 0.35;
  for (let s = 0; s < 4; s++) {
    const L = s % 2 ? d : w, D = s % 2 ? w : d; x.save(); x.rotate((s * PI) / 2); x.translate(0, -D / 2);
    x.beginPath(); x.moveTo(-L / 2, 0); x.lineTo(L / 2, 0); x.lineTo(L / 2 - B, B); x.lineTo(-L / 2 + B, B); x.clip(); x.fillStyle = DARK; x.fillRect(-L, 0, L * 2, B);
    const n = Math.round(L / 0.72), a = L / n;
    for (let i = -2; i < n + 2; i++) {
      const p = -L / 2 + i * a, knife = (o, t) => { x.beginPath(); x.moveTo(p + o, top + H); x.bezierCurveTo(p + o + 0.42, top + H * 0.85, p + o + 0.02, top + H * 0.42, p + o + 0.46, top + H * 0.42); x.bezierCurveTo(p + o + 0.80, top + H * 0.40, p + o + 0.55, top + H * 0.08, p + o + 0.98, top); x.lineWidth = t; x.stroke(); };
      x.strokeStyle = '#8d6330'; knife(0, 0.26); x.strokeStyle = DARK; knife(0, 0.15); x.strokeStyle = GOLD; knife(0, 0.05); x.fillStyle = LINE; x.save(); x.translate(p + 0.86, top + H * 0.52); x.rotate(-0.7); x.fillRect(-0.055, -0.11, 0.11, 0.22); x.restore();
    }
    x.fillStyle = GOLD; for (const [y, l] of [[0.05, 0.10], [0.21, 0.03], [B - 0.27, 0.03], [B - 0.10, 0.07]]) x.fillRect(-L, y, L * 2, l);
    x.restore();
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) { // a flower with 4 petals in each corner
    x.save(); x.translate(a * (w / 2 - B / 2 - 0.05), b * (d / 2 - B / 2 - 0.05)); x.fillStyle = DARK; x.fillRect(-0.7, -0.7, 1.4, 1.4); x.strokeStyle = GOLD; x.lineWidth = 0.05; x.strokeRect(-0.6, -0.6, 1.2, 1.2);
    for (let i = 0; i < 4; i++) { x.rotate(PI / 2); x.save(); x.rotate(PI / 4); x.beginPath(); x.ellipse(0.40, 0, 0.30, 0.17, 0, 0, 7); x.fillStyle = '#8d6330'; x.fill(); x.stroke(); x.beginPath(); x.ellipse(0.40, 0, 0.13, 0.05, 0, 0, 7); x.fillStyle = DARK; x.fill(); x.restore(); }
    x.restore();
  }
  x.fillStyle = GOLD; x.globalAlpha = 0.75; for (const [L, D, f] of [[w, d, 0], [d, w, 1]]) for (const s of [-1, 1]) for (let i = -L / 2 + B + 0.3; i < L / 2 - B - 0.2; i += 0.34) { x.beginPath(); x.arc(f ? s * (D / 2 - B - 0.2) : i, f ? i : s * (D / 2 - B - 0.2), 0.045, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------- Things: each function adds one thing to a bag. put(shape, look, position, rotation, scale, tint) ----------

const PAINT = [0.24, 0.2], STEEL = [0.2, 0.95], RUBBER = [0.6], WOOD = [0.42], SNACK = [0.65, 0, 0.05], CHINA = [0.14];

// Kerupuk tin: painted metal with a window. The crackers are visible inside.
function tin(put) {
  for (const [w, h, d, p] of [[0.36, 4.3, 0.36, [-1.6, 0, 1.4]], [0.36, 4.3, 0.36, [1.6, 0, 1.4]], [3.5, 0.9, 0.36, [0, 0, 1.4]], [3.5, 0.55, 0.36, [0, 3.75, 1.4]], [3.5, 4.3, 0.2, [0, 0, -1.5]], [0.2, 4.3, 3, [-1.68, 0, -0.05]], [0.2, 4.3, 3, [1.68, 0, -0.05]]]) put(geo.box(w, h, d, 0.06), PAINT, p, 0, 1, '#c21d1f');
  put(geo.box(3.56, 0.16, 3.2, 0.05), PAINT, [0, 0.9, 0], 0, 1, '#ffc93c'); put(geo.box(3.56, 0.16, 3.2, 0.05), PAINT, [0, 3.7, 0], 0, 1, '#ffc93c'); put(geo.box(3.64, 0.26, 3.28, 0.08), PAINT, [0, 4.25, 0], 0, 1, '#1f4fa8'); put(geo.box(3.2, 0.1, 2.8), PAINT, [0, 0.95, 0], 0, 1, '#f3e6cc');
  for (let i = 0; i < 8; i++) put(geo.extrude([[0, 0.34], [0.09, 0.09], [0.34, 0], [0.09, -0.09], [0, -0.34], [-0.09, -0.09], [-0.34, 0], [-0.09, 0.09]], 0.03, 0), PAINT, [-1.4 + i * 0.4, 0.46, 1.6], 0, 0.55, i % 2 ? '#ffffff' : '#ffc93c');
  put(geo.lathe([[0, 0], [1.42, 0], [1.42, 0.36], [1.3, 0.5], [0.4, 0.62], [0.34, 0.8], [0.46, 0.92], [0.3, 1.08], [0, 1.1]], 24), STEEL, [0, 4.48, 0], 0, 1, '#dfe3e8');
  const r = mulberry(9); for (let i = 0; i < 24; i++) { const rot = [PI / 2 + (r() - 0.5) * 1.4, r() * 6, r() * 2], at = [(r() - 0.5) * 2.6, 1.25 + (i / 24) * 2.2, 0.25 + r() * 0.85]; for (const [R, a] of [[0.4, 0], [0.24, 1], [0.1, 2]]) put(geo.torus(R, 0.085, 10, 4), SNACK, at, [rot[0], rot[1] + a, rot[2]], 1, ['#fff0d2', '#ffb0bf', '#ffe2a4', '#fff7e6'][i % 4]); }
}
/** Mosquito coil on its stand. Its end glows. */
function coil(put) {
  put(geo.lathe([[0, 0], [1.25, 0], [1.4, 0.16], [1.3, 0.16], [1.2, 0.08], [0, 0.08]], 24), STEEL, [0, 0, 0], 0, 1, '#b9c2c9'); put(geo.box(0.12, 0.62, 0.05, 0.01), STEEL, [0, 0.08, 0], 0, 1, '#c9d2d8');
  put(geo.tube(Array.from({ length: 34 }, (_, i) => { const a = i * 0.55, q = 0.14 + i * 0.029; return [Math.cos(a) * q, 0.72, Math.sin(a) * q]; }), 0.075, 80, 5), [0.85], [0, 0, 0], 0, 1, '#1f8a4c'); put(geo.ball(0.1, 8, 6), [0.8, 0, 1], [Math.cos(33 * 0.55) * 1.1, 0.72, Math.sin(33 * 0.55) * 1.1], 0, 1, '#ff5a1e');
}
/** Rubber sandals and a low stool of a player at the side. They lie on the floor. */
function seat(put, k) {
  const sole = geo.extrude([[-0.62, -1.7], [0, -1.95], [0.62, -1.7], [0.56, -0.4], [0.82, 0.9], [0.62, 1.75], [0, 2.05], [-0.62, 1.8], [-0.8, 0.9], [-0.52, -0.4]], 0.34, 0.06);
  for (const s of [-1, 1]) { const m = geo.matrix([k * 3.4 + s * 0.95, 0.24, 9.4 + s * 0.3], k * 0.25 + s * 0.08), at = (g, look, p, rot, t) => put(g, look, m.clone().multiply(geo.matrix(p, rot)), 0, 1, t); at(sole, RUBBER, [0, 0, 0], [PI / 2, 0, 0], '#e9eef2'); at(sole, RUBBER, [0, -0.12, 0], [PI / 2, 0, 0], '#1b6fc2'); for (const e of [-1, 1]) at(geo.tube([[0, 0.2, 0.95], [e * 0.42, 0.62, 0.35], [e * 0.66, 0.2, -0.5]], 0.11, 8, 5), RUBBER, [0, 0, 0], 0, '#1b6fc2'); }
  put(geo.box(4.4, 0.42, 5.4, 0.14), WOOD, [k * 3.9, 2.7, 0], 0, 1, '#8a5630'); for (const [x, z] of [[-1.7, -2.1], [1.7, -2.1], [-1.7, 2.1], [1.7, 2.1]]) put(geo.box(0.42, 2.7, 0.42, 0.06), WOOD, [k * 3.9 + x, 0, z], 0, 1, '#6b4022');
  put(geo.box(4.1, 0.62, 5.0, 0.28), [0.8], [k * 3.9, 3.1, 0], 0, 1, '#8c1f33'); for (const z of [-1.5, 0, 1.5]) put(geo.box(4.14, 0.64, 0.22, 0.05), [0.6], [k * 3.9, 3.1, z], 0, 1, '#d9a13e');
}
/** Kentongan: a slit drum with painted bands, and its stick */
function drum(put) {
  put(geo.lathe([[0, 0], [0.86, 0.02], [1.0, 0.2], [1.0, 0.7], [0.92, 0.82], [0.92, 4.5], [1.0, 4.62], [1.0, 5.1], [0.84, 5.3], [0, 5.32]], 24), [0.36], [0, -6, 0], 0, 1, '#a85a26'); for (const y of [-5.0, -2.0]) put(geo.cyl(0.945, 0.945, 0.5, 24), [0.36], [0, y, 0], 0, 1, '#b3211d'); for (const y of [-5.05, -4.52, -2.05, -1.52]) put(geo.torus(0.95, 0.045, 24, 5), [0.3, 0.6], [0, y, 0], 0, 1, '#ffcf5a');
  put(geo.box(0.34, 2.3, 0.3, 0.1), [0.9], [0, -4.45, 0.82], 0, 1, '#100a07'); put(geo.torus(0.3, 0.07, 14, 5), [0.9], [0, -0.55, 0], [PI / 2, 0, 0], 1, '#2a1a10'); put(geo.tube([[0, -0.4, 0], [0.05, 0.6, 0], [0, 1.6, 0]], 0.06, 6, 5), [0.9], [0, 0, 0], 0, 1, '#2a1a10');
  put(geo.lathe([[0, 0], [0.13, 0.02], [0.13, 2.9], [0.32, 3.05], [0.34, 3.4], [0.2, 3.62], [0, 3.66]], 12), [0.4], [1.35, -5.0, 0.25], [0, 0, -0.2], 1, '#e8b56a');
}

// ---------- The hut ----------

/** A bamboo pole with knots */
function pole(len, R, tone = 0, seg = 12) {
  const pts = [[0, 0], [R, 0]]; for (let y = 2.4; y < len - 0.6; y += 3.1) pts.push([R * 0.97, y - 0.24], [R * 1.13, y - 0.1], [R * 1.13, y + 0.02], [R * 0.9, y + 0.1], [R * 0.98, y + 0.28]); pts.push([R, len], [R * 0.72, len], [0, len - 0.3]);
  return geo.paint(geo.lathe(pts, seg, 0.7), (x, y) => { const k = Math.abs((((y - 2.4) % 3.1) + 3.1) % 3.1); return (k < 0.12 || k > 2.9 ? 0.45 : 0.86) + tone + 0.14 * Math.sin(y * 0.7); });
}
const empty = (group) => { for (const o of [...group.children]) { o.geometry.dispose(); group.remove(o); } };

export class Hut {
  constructor(scene, renderer) {
    this.scene = scene; this.time = 0; this.moon = MOON; this.knock = 0;
    const add = (o, parent = scene) => { parent.add(o); return o; }, r = mulberry(77);
    scene.fog = new THREE.FogExp2(0xffffff, 0.01); // the color and the density are in G (see gl.js of Golf Rusuh)
    set(G.uFogA, 0.016, 0.052, 0.115, 0.0024); set(G.uFogB, 0.095, 0.120, 0.195, 0.0035); set(G.uFogC, MOON.x, MOON.y, MOON.z, 0.09); set(G.uFogD, -16, 62, 0.92, 0); set(G.uDark, 1, 0, 0, 0); set(G.uEye, 0, 0, 0, 0);

    const uShow = { value: 1 }; this.uPeak = { value: new THREE.Vector4(0.17, 0.16) }; this.sky = makeSky(SKY, { uShow, uPeak: this.uPeak }); const env = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer); env.add(new THREE.Mesh(this.sky.geometry, this.sky.material)); scene.environment = pm.fromScene(env, 0.03, 0.1, 10).texture; pm.dispose(); scene.environmentIntensity = 0.6; uShow.value = 0; add(this.sky);

    // ---- The valley
    add(valley()); this.lights = village(scene, r);
    const on = (n, tall, f) => Array.from({ length: n }, () => { const [x, z] = f(), s = 0.8 + r() * 0.55; return [[x, height(x, z), z], r() * 6.3, [s, s * tall, s]]; });
    this.palms = add(geo.scatter(scene, palmGeometry(3, 12), palmMat(), [...on(30, 0.9, () => [(r() - 0.5) * 190, -52 - r() * 120]), ...on(22, 1.15, () => [(r() - 0.5) * 230, -66 - r() * 130]), ...Array(5).fill([[0, -99, 0], 0, 1])], { cast: false, receive: false })); this.palms.frustumCulled = false;
    this.uBulb = { value: new THREE.Vector4() }; this.plants = add(geo.scatter(scene, plantGeometry(), plantMat(this.uBulb), Array.from({ length: 74 }, () => [[0, 0, 0]]), { cast: false, receive: false })); this.plants.frustumCulled = false;
    add(mist([[-30, -9, -58, 90], [44, -10, -64, 100], [6, -9, -78, 110], [-62, -5, -98, 130], [30, -5, -108, 130], [-14, -1, -128, 150], [70, 1, -140, 150], [-60, 4, -158, 170], [22, 5, -172, 190]]));
    add(fx.particles({ n: 80, size: 0.42, box: [90, 18, 46], center: [0, 1, -42], vel: [0.1, 0.05, 0], wander: 2.4, color: '#c9ff4a', color2: '#ffe07a', bright: 7, twinkle: 1 }));

    // ---- Materials that stay when fit() builds the hut again
    const glow = 'vec3 lamp(float k) { float d = length((vWp - uLamp.xyz) * vec3(1.0, 1.3, 1.0)); return vec3(1.0, 0.50, 0.17) * k / (1.0 + d * d * 0.012); }'; // warm light of the lamp and the bulbs on the wood
    this.uLamp = { value: new THREE.Vector4() }; this.uTable = { value: new THREE.Vector4() }; const uniforms = { uLamp: this.uLamp, uTable: this.uTable };
    this.bamboo = skin(mat({ solid: true, vertexColors: true, color: '#c9a45e', roughness: 0.42, envMapIntensity: 0.9, rim: COOL, uniforms, pars: `uniform vec4 uLamp; ${glow}`, surf: 'totalEmissiveRadiance += diffuseColor.rgb * lamp(0.52);' }), 'bamboo', { color: '#e2c184', repeat: 0.9 });
    this.tinRoof = skin(mat({ solid: true, color: '#5a636b', roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide, uniforms, pars: `uniform vec4 uLamp; ${glow}`, surf: 'totalEmissiveRadiance += diffuseColor.rgb * lamp(1.3) * (0.55 + 0.45 * abs(wn.x)); diffuseColor.rgb *= 0.5;' }), 'roof', { color: '#d9c2b4' });
    this.wood = skin(skin(mat({ solid: true, color: '#5d3b20', roughness: 0.34, envMapIntensity: 0.9 }), 'wood', { color: '#f0cfae' }), 'wood_n', { slot: 'normalMap' });
    this.cloth = skin(mat({ solid: true, color: '#ffffff', roughness: 0.85, envMapIntensity: 0.8, surf: 'float gold = smoothstep(0.16, 0.34, diffuseColor.r - diffuseColor.b); diffuseColor.rgb *= 0.86 + 0.28 * nz(vWp.xz * 0.9).b; metalnessFactor = gold * 0.7; roughnessFactor = mix(0.85, 0.36, gold);' }), 'fabric_n', { slot: 'normalMap' });
    // Bulbs, their wire, and flags. uv.x: 0 wire, 1 bulb, 2 flag. uv.y: 1 at the tip of a flag.
    this.party = fxMat({ transparent: false, depthWrite: true, fog: false, vertexColors: true, vpars: 'varying vec3 vK;', pars: 'varying vec3 vK;', vert: 'vK = color.rgb; if (uv.x > 1.5) { p.z += sin(uT * 2.2 + wp0.x * 1.4) * 0.34 * uv.y; p.x += sin(uT * 1.7 + wp0.x) * 0.12 * uv.y; }',
      frag: `float k = sat(dot(normalize(vN), V)); col = vK * (0.4 + 0.6 * k);
        if (vUv.x > 0.5) col = vUv.x > 1.5 ? vK * (vec3(0.10, 0.12, 0.20) + vec3(1.05, 0.62, 0.34) * (0.42 + 0.58 * abs(vN.z)) * (1.0 - 0.35 * vUv.y)) : mix(vec3(3.2, 1.35, 0.35), vec3(9.0, 5.8, 2.7), k * k) * (0.92 + 0.08 * sin(uT * 3.0 + vWp.x * 2.0));` });

    // ---- The floor: split bamboo with a pandan mat. The table and the things on it make soft shadows.
    const plane = new THREE.PlaneGeometry(130, 110).rotateX(-PI / 2); plane.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 7; });
    this.floor = add(new THREE.Mesh(plane, skin(mat({ solid: true, color: '#3a2817', roughness: 0.75, uniforms, pars: `uniform vec4 uLamp, uTable; ${glow}`, surf: /* glsl */`
      vec2 fp = vWp.xz - vec2(0.0, (uTable.y + uTable.z) * 0.5), th = vec2(uTable.x, (uTable.z - uTable.y) * 0.5), md = abs(fp) - th - vec2(9.6, 3.0); float mat_ = max(md.x, md.y), e = -mat_;
      if (mat_ < 0.0) { // woven pandan: small squares, with bands of red, green, and purple
        vec2 w = rot(0.7854) * vWp.xz * 1.5, c = floor(w); float over = mod(c.x + c.y, 2.0), line = over > 0.5 ? w.x : w.y, fiber = 0.80 + 0.20 * sin(line * 25.0) * smoothstep(0.35, 0.05, fwidth(line * 4.0)); vec2 q = fract(w) - 0.5; float bump = 1.0 - 1.1 * pow(abs(over > 0.5 ? q.y : q.x) * 2.0, 4.0) * 0.5;
        vec3 straw = mix(vec3(0.36, 0.23, 0.095), vec3(0.50, 0.35, 0.16), fract(sin(dot(c, vec2(12.99, 78.23))) * 43758.5)) * mix(0.82, 1.0, over);
        float s1 = step(0.5, fract((c.x + c.y) * 0.125)), band = step(1.1, e) * step(e, 2.6) + step(3.3, e) * step(e, 3.7) + step(0.0, e) * step(e, 0.45); straw = mix(straw, s1 > 0.5 ? vec3(0.42, 0.035, 0.06) : vec3(0.05, 0.20, 0.13), band * 0.85);
        diffuseColor.rgb = straw * fiber * bump; roughnessFactor = 0.62; }
      vec2 td = abs(fp) - th; float near = length(max(td, 0.0)) + min(max(td.x, td.y), 0.0); diffuseColor.rgb *= mix(0.16, 1.0, smoothstep(-0.5, 6.5, near)) * mix(0.55, 1.0, smoothstep(0.0, 0.25, abs(mat_)));
      totalEmissiveRadiance += diffuseColor.rgb * lamp(0.9);` }), 'floor', { color: '#b8946a' }))); this.floor.receiveShadow = true;

    // ---- The lamp with its light, dust, and moths
    this.stuff = thingsMat(); this.lamp = add(new THREE.Group()); const smoke = fxMat({ add: true, fog: false, uniforms, vpars: 'attribute vec4 aS; uniform vec4 uLamp; varying vec2 vS;', pars: 'varying vec2 vS;', vert: /* glsl */`${FACE} vec3 at; float s; vS = aS.wx;
        if (aS.w > 0.92) { float a = (uT * (1.3 + aS.x * 1.6) + aS.y * 40.0) * (aS.z > 0.5 ? 1.0 : -1.0), q = 2.4 + aS.x * 1.8 + sin(uT * 1.7 + aS.y * 9.0) * 1.1; at = uLamp.xyz + vec3(cos(a) * q, sin(uT * 2.3 + aS.x * 20.0) * 1.3 - 0.6, sin(a) * q); s = 0.27; rt = (rt + up * sin(a * 2.0) * 0.5) * (0.30 + 0.70 * abs(sin(uT * 19.0 + aS.x * 9.0))); }
        else { vec3 b = mod(aS.xyz * vec3(17.0, 15.0, 17.0) + vec3(sin(uT * 0.3 + aS.y * 40.0), -uT * 0.12 * (0.5 + aS.w), cos(uT * 0.25 + aS.x * 40.0)), vec3(17.0, 15.0, 17.0)); at = uLamp.xyz + b - vec3(8.5, 16.0, 8.5); s = 0.07 + 0.13 * aS.w; }
        p = at + (rt * position.x + up * position.y) * s; M = mat4(1.0);`,
      frag: `vec2 q = abs(vUv - 0.5) * 2.0; if (vS.x > 0.92) { float y = vUv.y * 2.0 - 1.0; alpha = smoothstep(0.06, 0.0, q.x - 0.95 * (0.55 + 0.45 * y) * step(-0.75, y)) * smoothstep(0.95, 0.80, y + q.x * 0.25) * 0.9; col = vec3(0.80, 0.50, 0.26) * (0.6 + 0.4 * q.x); } else { alpha = pow(sat(1.0 - length(q)), 2.0) * (0.5 + 0.5 * sin(uT * (1.0 + vS.y * 2.0) + vS.y * 60.0)); col = vec3(1.7, 1.15, 0.55); }` }), rnd = mulberry(31);
    this.motes = add(quads({ aS: Array.from({ length: 100 * 4 }, rnd) }, 100, smoke, 950));
    this.halo = add(new THREE.Mesh(new THREE.PlaneGeometry(12, 12), fxMat({ add: true, fog: false, vert: `${FACE} p = (M * vec4(0.0, 0.0, 0.0, 1.0)).xyz + rt * position.x + up * position.y; M = mat4(1.0);`, frag: 'float r = length(vUv - 0.5) * 2.0; alpha = 1.0; col = vec3(1.0, 0.46, 0.11) * 0.62 * pow(sat(1.0 - r), 2.4) + vec3(9.0, 5.6, 2.5) * smoothstep(0.142, 0.118, r);' })), this.lamp); this.halo.position.y = -19.2; this.halo.renderOrder = 945;
    this.cone = add(fx.shaft(WARM, { r0: 2.2, r1: 10, h: 15.5, bright: 0.05, dust: 1.2, tail: 0.96, far: 8 }), this.lamp); this.cone.position.y = -35;
    this.light = add(new THREE.SpotLight('#ffc07a', 3.3, 0, 0.78, 0.9, 0)); this.light.castShadow = true; this.light.shadow.bias = -0.0006; this.light.shadow.normalBias = 0.03; this.light.shadow.radius = 4; add(this.light.target);
    add(new THREE.HemisphereLight('#5a86d0', '#4a2c20', 0.62));
    const moon = add(new THREE.DirectionalLight('#8fb8ff', 1.0)); moon.position.copy(MOON).multiplyScalar(60).setY(26); const fill = add(new THREE.DirectionalLight('#ffd9ae', 0.5)); fill.position.set(-8, 26, 22);
    this.bulbs = add(new THREE.PointLight('#ff9d45', 22, 16, 1.6)); // light of the bulbs on the rail

    this.frame = add(new THREE.Group()); this.top = add(new THREE.Group()); this.things = add(new THREE.Group()); this.air = add(new THREE.Group()); this.drum = add(new THREE.Group());
    { const bag = new Bag(this.stuff); drum((...a) => bag.add(...a)); bag.mesh(this.drum, false); }
    // Smoke of the coffee (aP.w 0) and of the mosquito coil (aP.w 1)
    this.steamM = fxMat({ vpars: 'attribute vec4 aP; varying float vR;', pars: 'varying float vR;', vert: `${FACE} vR = aP.w; float tall = mix(2.2, 7.5, aP.w); p = aP.xyz + normalize(vec3(rt.x, 0.0, rt.z)) * position.x * mix(1.0, 2.2, aP.w) + vec3(0.0, (position.y + 0.5) * tall, 0.0); M = mat4(1.0);`,
      frag: `float y = vUv.y, x = (vUv.x - 0.5) * 2.0, n = nz(vec2(vUv.x * 0.30 + sin(y * 5.0 - uT * 0.8) * 0.02, y * 0.22 - uT * 0.045)).r, cup = smoothstep(0.42, 0.75, n) * smoothstep(1.0, 0.1, abs(x)) * smoothstep(0.0, 0.2, y) * smoothstep(1.0, 0.35, y) * 0.42;
        float bend = (sin(y * 7.0 - uT * 0.9) * 0.22 + (nz(vec2(y * 0.5 - uT * 0.05, 0.3)).r - 0.5) * 1.5) * y, w = 0.05 + y * 0.30, line = (smoothstep(w, 0.0, abs(x - bend)) + 0.7 * smoothstep(w * 0.8, 0.0, abs(x + bend * 0.7 - 0.10 * y))) * smoothstep(0.0, 0.03, y) * pow(max(1.0 - y, 1e-4), 1.3) * 0.22;
        alpha = mix(cup, line, vR); col = mix(vec3(0.85, 0.68, 0.52), vec3(0.62, 0.66, 0.78), vR);` });
    this.chicken = new Chicken(scene); this.models = {};
    models().catch(() => ({})).then((m) => { this.models = m; if (m.lamp) { const bag = new Bag(this.stuff); bag.add(m.lamp, [0.42, 0.45, 0.02], [0, -8.4, 0], 0, 9); bag.add(geo.cyl(0.08, 0.08, 14, 6), [0.8], [0, -10, 0], 0, 1, '#0d0b0a'); bag.mesh(this.lamp, false); } if (this.size) this.dress(); }); // without the file, the scene has only the painted things
  }

  /** Size of the table: half width X, near edge Z1, and far edge Z0 (negative). It builds everything that depends on the size again. */
  fit(X, Z0, Z1, wide) {
    this.size = [X, Z0, Z1, wide]; const { frame, top, scene } = this, x = X + 0.8, z0 = Z0 - (wide ? 3.4 : 2.7), z1 = Z1 + 6, up = wide ? 0.7 : 0, back = z0 - 0.8, front = back + 0.6, far = wide ? 42 : 28, low = up - 6.3;
    for (const g of [frame, top, this.air]) empty(g);
    this.up = up; this.back = back; this.floor.position.set(0, low, back + 55); set(this.uTable, x, z0, z1, 0); set(this.uBulb, up + 1.6, back, 0, 0);
    // The table. The pictures of the wood and the cloth follow the size.
    const box = (g, m, y, z, size) => { const { position: p, uv } = g.attributes; if (size) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / size, p.getX(i) / size); const o = new THREE.Mesh(g, m); o.position.set(0, y, z); o.receiveShadow = true; frame.add(o); };
    const w = x * 2 - 0.7, d = Z1 - Z0 + 0.95; box(geo.box(x * 2, 0.9, z1 - z0, 0.16), this.wood, -0.9, (z0 + z1) / 2, 13);
    this.cloth.map?.dispose(); this.cloth.map = batik(w, d); this.cloth.normalScale.set(0.8, 0.8); box(new THREE.PlaneGeometry(w, d).rotateX(-PI / 2), this.cloth, 0.012, (Z0 + Z1) / 2 - 0.02);

    // ---- Bamboo: rail, posts, beam, and rafters
    const b = new geo.Batch(), rope = (R, t, p, rot) => b.add(geo.torus(R, t, 14, 5), this.bamboo, p, rot, 1, '#3a2314'), side = [0, 0, PI / 2], roof = new geo.Batch();
    b.add(pole(far * 2, 0.46), this.bamboo, [far, up, back], side); b.add(pole(far * 2, 0.36), this.bamboo, [far, up - 3.4, back + 0.05], side, 1, '#d8c8a0');
    for (let i = -Math.floor(far / 3); i <= far / 3; i++) { b.add(pole(6.4, 0.24, 0, 8), this.bamboo, [i * 3, low, back], i, 1, i % 2 ? '#d9c79a' : '#f0e2bc'); if (i % 3 === 0) rope(0.5, 0.075, [i * 3, up, back], [0, 0, PI / 2 + 0.5]); }
    for (const k of [-1, 1]) { b.add(pole(46, 0.95, 0, 16), this.bamboo, [k * (x + 2.2), -8, front], k); for (const y of [0.1, 0.5, 0.9]) rope(1.02, 0.12, [k * (x + 2.2), y + up, front], [0.14 * k, 0, 0.1]); for (const y of [16.8, 17.3]) rope(1.02, 0.12, [k * (x + 2.2), y, front], [0.14 * k, 0, 0.1]); }
    roof.add(pole(far * 2, 0.62), this.bamboo, [far, 17.9, front - 1.1], side, 1, '#d9b070'); for (let i = -5; i <= 5; i++) roof.add(pole(36, 0.34, 0, 8), this.bamboo, [i * (far / 5.5) + 1.2, 18.1, front - 1.6], [PI / 2 - 0.24, 0, 0], 1, '#c9b48a'); for (let i = 0; i < 3; i++) roof.add(pole(far * 2, 0.24, 0, 8), this.bamboo, [far, 19.6 + i * 1.9, front + 3 + i * 7.8], side, 1, '#b39c72');
    b.build(frame, { cast: false }); roof.build(top, { cast: false, receive: false });
    const wave = new THREE.PlaneGeometry(far * 2.3, 46, far * 7, 1); { const p = wave.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.1) * 0.42); wave.computeVertexNormals(); wave.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 3 : 7); }); }
    const sheet = new THREE.Mesh(wave, this.tinRoof); sheet.rotation.x = PI / 2 - 0.24; sheet.position.set(0, 24.9, front + 19); top.add(sheet);

    // ---- Two strings of bulbs: under the roof with flags, and on the rail
    const s = new geo.Batch(), glows = [...this.lights], kind = (g, u) => { g.attributes.uv.array.forEach((_, i, a) => { a[i] = i % 2 ? 0 : u; }); return g; }, flag = geo.fromTris([-0.62, 0, 0, -0.31, -0.85, 0, 0.31, -0.85, 0, -0.62, 0, 0, 0.31, -0.85, 0, 0.62, 0, 0, -0.31, -0.85, 0, 0, -1.7, 0, 0.31, -0.85, 0], [2, 0, 2, 0.5, 2, 0.5, 2, 0, 2, 0.5, 2, 0, 2, 0.5, 2, 1, 2, 0.5]);
    const string = (a, c, sag, n, size, flags) => {
      const hang = (t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - Math.sin(t * PI) * sag, a[2] + (c[2] - a[2]) * t]; s.add(kind(geo.tube(Array.from({ length: 13 }, (_, i) => hang(i / 12)), 0.05, 40, 4), 0), this.party, [0, 0, 0], 0, 1, '#15100e');
      for (let i = 0; i < n; i++) { const p = hang((i + 0.5) / n); s.add(kind(geo.cyl(size * 0.42, size * 0.42, size * 0.9, 6), 0), this.party, [p[0], p[1] - size * 1.1, p[2]], 0, 1, '#1a1412'); s.add(kind(geo.ball(size, 8, 6), 1), this.party, [p[0], p[1] - size * 1.9, p[2]], 0, [1, 1.2, 1]); glows.push([p[0], p[1] - size * 1.9, p[2], size * 9, WARM, 0.55]); }
      if (flags) for (let i = 1; i < n; i++) { const p = hang(i / n); s.add(flag, this.party, [p[0], p[1], p[2] + 0.05], 0, 1, i % 2 ? '#f2ece0' : '#c4141c'); }
    };
    string([-x - 2, 16.8, front + 0.5], [x + 2, 16.6, front + 0.5], wide ? 2.6 : 1.7, wide ? 19 : 9, 0.27, true); string([-x - 2, up + 1.6, back + 0.2], [x + 2, up + 1.6, back + 0.2], 0.55, wide ? 26 : 13, 0.15);
    s.build(frame, { cast: false, receive: false }); { const g = fx.glows(glows, 0.05); g.material = this.glow ??= g.material; this.air.add(g); } this.bulbs.position.set(0, up + 3.4, back - 2);

    // ---- Leaves behind the rail, and tall palms as a frame. They leave the view of the village free.
    const r = mulberry(5), M = new THREE.Matrix4(); for (let i = 0; i < this.plants.count; i++) { const row = i % 3, px = ((i + r()) / this.plants.count - 0.5) * far * 2.1, edge = Math.min(1, Math.abs(px) / (x + 4)), k = 0.95 + r() * 0.5; this.plants.setMatrixAt(i, M.copy(geo.matrix([px, up - 7.6 - row * 1.9 + edge ** 3 * 3.0 + r() * 1.2, back - 3.0 - row * 3.4 - r() * 1.4], r() * 6.3, k * 1.25))); } this.plants.instanceMatrix.needsUpdate = true;
    const tall = wide ? [[-24, -14, -34, 2.0], [-33, -14, -42, 2.1], [31, -14, -44, 2.0], [46, -14, -52, 2.2], [-52, -14, -52, 2.2]] : [[-13.5, -14, -40, 1.9], [21, -14, -40, 2.1], [-30, -14, -46, 2.1], [34, -14, -52, 2.1], [48, -14, -60, 2.2]];
    tall.forEach(([px, y, z, k], i) => this.palms.setMatrixAt(this.palms.count - 1 - i, M.copy(geo.matrix([px, y, z], i * 2.2 + 0.4, [1.15, k, 1.15])))); this.palms.instanceMatrix.needsUpdate = true;

    this.moon.set(wide ? -0.215 : -0.125, wide ? 0.108 : 0.099, -0.974).normalize(); Object.assign(G.uFogC.value, { x: this.moon.x, y: this.moon.y, z: this.moon.z }); set(this.uPeak, wide ? 0.13 : 0.07, wide ? 0.158 : 0.146, 0, 0);
    this.lamp.position.set(wide ? 1.2 : 0, 34.5, -3); this.drum.position.set(-x + (wide ? 0.4 : 0.9), wide ? 14.6 : 13.4, front + 1.2);
    this.chicken.root.position.set(X * (wide ? 0.02 : 0.80), up + 0.46, back); // the plates of the page leave these places free
    this.chicken.root.rotation.y = 1.05;
    const L = this.light, R = Math.hypot(X + 3, (Z1 - Z0) / 2 + 3); this.aim = new THREE.Vector3(0, 0, (Z0 + Z1) / 2); L.angle = Math.atan2(R + 2.5, 33); L.target.position.copy(this.aim); L.target.updateMatrixWorld(); L.shadow.camera.near = 8; L.shadow.camera.far = 70;
    this.dress();
  }

  /** Put all things on the table, the rail, and the floor. They are one mesh. */
  dress() {
    const [X, Z0, Z1, wide] = this.size, { up, back } = this, m = this.models, bag = new Bag(this.stuff), z = Z0 - (wide ? 1.8 : 1.35), k = wide ? 0.66 : 0.56, smoke = []; empty(this.things);
    // put(position of the thing, turn, scale) gives the function that adds the shapes of the thing
    const at = (p, turn = 0, s = k) => { const base = geo.matrix(p, turn, s); return (g, look, pos, rot, scale, tint) => g && bag.add(g, look, base.clone().multiply(pos.isMatrix4 ? pos : geo.matrix(pos, rot, scale)), 0, 1, tint); };
    const cup = (x, turn) => { const put = at([x, 0, z], turn); put(m.cup, CHINA, [0, 0, 0], 0, 22); if (m.cup) put(geo.lathe([[0.94, 0], [0, 0.01]], 20), [0.1], [0, 1.2, 0], 0, 1, '#1c0b05'); smoke.push(x, 1.2 * k, z, 0); };
    cup(wide ? -X * 0.62 : -X * 0.78, 0); cup(wide ? X * 0.34 : X * 0.78, 2);
    { const put = at([wide ? -X * 0.36 : -X * 0.44, 0, z], 0); put(m.plate, [0.5], [0, 0, 0], 0, 15); put(m.banana, [0.42], [0, 0, 0], 0, 15); }
    at([wide ? X * 0.55 : -X * 0.14, 0, z - 0.2], 2.4)(m.thermos, [0.3, 0.35], [0, 0, 0], 0, 15, '#b8fff0');
    tin(at([wide ? X * 0.7 : X * 0.12, 0, z], wide ? -0.12 : -0.1)); const cx = X * (wide ? -0.04 : 0.45); coil(at([cx, 0, z - 0.1], 0.6, k * 0.8)); smoke.push(cx + Math.cos(33 * 0.55 - 0.6) * 1.1 * k * 0.8, 0.8 * k * 0.8, z - 0.1 + Math.sin(33 * 0.55 - 0.6) * 1.1 * k * 0.8, 1);
    for (const q of [-1, 1]) seat(at([q * (X + 0.8), up - 6.3, -2], 0, 1), q);
    // Sarongs on the rail
    for (const [x, w, u] of [[-X * (wide ? 0.78 : 0.66), 4.2, 0.25], ...(wide ? [[X * 0.80, 3.7, 0]] : [])]) {
      const g = new THREE.PlaneGeometry(w, 8.4, 20, 14), p = g.attributes.position, t = g.attributes.uv; for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 4.2, q = p.getX(i), side = v < 3 ? 1 : -1, d = Math.abs(v - 3), fold = (Math.sin(q * 5.2 + 1) * 0.13 + Math.sin(q * 2.1) * 0.1) * Math.min(1, d * 0.6); p.setXYZ(i, q * (1 - Math.min(0.12, d * 0.04)), 0.56 - d, 0.55 * side + fold); t.setXY(i, u + 0.004 + t.getX(i) * 0.242, 0.754 + t.getY(i) * 0.242); }
      g.computeVertexNormals(); const cloth = g.toNonIndexed(); cloth.picture = true; bag.add(cloth, [0.85, 0, 0, 1], [x, up, back]);
    }
    bag.mesh(this.things); this.things.add(quads({ aP: smoke }, smoke.length / 4, this.steamM, 930));
  }

  update(dt, still, eye) {
    const above = eye.y > 28; this.top.visible = this.lamp.visible = this.motes.visible = !above; // the camera of the game looks from above
    this.time += dt; const t = this.time, a = still ? 0 : Math.sin(t * 0.8) * 0.05, b = still ? 0 : Math.cos(t * 0.63) * 0.035;
    G.uFogD.value.w = still ? 1 : t % 3600; this.sky.position.copy(eye); this.lamp.rotation.set(b, 0, a); const p = this.lamp.position; set(this.uLamp, p.x + a * 19, p.y - 19.2, p.z - b * 19, 0);
    const flick = 1 + (still ? 0 : Math.sin(t * 11) * 0.008 + Math.sin(t * 5.3) * 0.012);
    this.light.position.set(this.aim.x + Math.sin(a) * 34 + 2, 33, this.aim.z - 7 + Math.sin(b) * 34); this.light.intensity = 3.3 * flick;
    this.drum.rotation.z = this.knock > 0 && !still ? Math.sin(t * 40) * 0.12 * this.knock : 0; if (this.knock > 0) this.knock -= dt * 1.2;
    this.chicken.update(dt, t, still);
  }
}
