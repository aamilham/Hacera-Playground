// The night road. The player stays at z = 0 and the world moves toward +z. Positions are on a straight road;
// the vertex shader bends them (see bend). Only the headlights are a real light. Street lamps are a formula in the
// shaders (see lamps), and vehicle lights are additive sprites.
import { THREE, G, LIB, mat, mulberry } from '/games/golf/render/gl.js';
import { Batch, box, cyl, extrude, matrix } from '/games/golf/render/geo.js';
import { Post, makeSky } from '/games/golf/render/post.js';
import { GLTFLoader } from './vendor/GLTFLoader.min.js';
import { CURVE, HILL, KMH, LOOP, TUNNEL, TYPES, curvature, inTunnel, wrap } from './engine.js';

const GAP = 40, LAMP_X = [4.4, 9.6], LAMP_Y = 9.3, FAR = 900;
const DARK = [5000, 7400]; // part of the loop without street lamps and buildings
const isDark = (s) => { const q = wrap(s); return q > DARK[0] && q < DARK[1]; };
const noLamp = (s) => isDark(s) || inTunnel(s);
const HIGH = [900, 2100], DROP = 13; // elevated road: the land and the city are this much lower
const BRIDGES = [460, 2460, 4460, 6460, 7460], RAMP = 160, HILL_H = 17;
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Height of the land. The shader of the land has the same formula. */
const ground = (x, s) => { const q = wrap(s); return HILL_H * smooth(TUNNEL[0] - RAMP, TUNNEL[0], q) * (1 - smooth(TUNNEL[1], TUNNEL[1] + RAMP, q)) * smooth(0, 26, Math.max(-8.8 - x, x - 20.8)) - DROP * smooth(HIGH[0], HIGH[0] + RAMP, q) * (1 - smooth(HIGH[1] - RAMP, HIGH[1], q)); };
const hash = (i, k = 0) => mulberry(((i % 4000) + 4000) % 4000 * 97 + k * 7919 + 5)();
const f = (n) => { const t = String(n); return /[.e]/.test(t) ? t : `${t}.0`; };

// ---------- Shader code for all materials ----------

G.uBend = { value: { x: 0, y: 0, z: 0, w: 0 } };
G.uRoad = { value: { x: 0, y: 0, z: 0, w: 0 } }; // x: s in the loop, y: wetness, z: rain
const wave = (c, ph) => `${f(c.a)} * (sin(${ph} + ${f(c.w)} * d) - sin(${ph}) - ${f(c.w)} * d * cos(${ph}))`;
const ROAD = /* glsl */`
#ifndef ROAD_LIB
#define ROAD_LIB
uniform vec4 uBend, uRoad;
float sq(float x) { return x * x; }
vec3 bend(float z) {
  float d = -z, k = smoothstep(3.0, 9.0, abs(d));
  return vec3(${wave(CURVE[0], 'uBend.x')} + ${wave(CURVE[1], 'uBend.y')}, ${wave(HILL[0], 'uBend.z')} + ${wave(HILL[1], 'uBend.w')}, 0.0) * k;
}
vec3 unbend(vec3 p) { return p - bend(p.z); }
float lampOn(float s) { s = mod(s, ${f(LOOP)}); return 1.0 - step(${f(DARK[0])}, s) * step(s, ${f(DARK[1])}) - step(${f(TUNNEL[0])}, s) * step(s, ${f(TUNNEL[1])}); }
float tunnel(float s) { s = mod(s, ${f(LOOP)}); return smoothstep(${f(TUNNEL[0])}, ${f(TUNNEL[0]+12)}, s) * (1.0 - smoothstep(${f(TUNNEL[1]-12)}, ${f(TUNNEL[1])}, s)); }
// Light from the street lamps at a point on the straight road.
vec3 lamps(vec3 p, vec3 n) {
  float s = uRoad.x - p.z, c = floor(s / ${f(GAP)} + 0.5) * ${f(GAP)}, sum = 0.0;
  for (int i = -1; i <= 1; i++) {
    float q = c + float(i) * ${f(GAP)};
    vec3 L = vec3((p.x < 7.0 ? ${f(LAMP_X[0])} : ${f(LAMP_X[1])}) - p.x, ${f(LAMP_Y)} - p.y, s - q);
    float r = length(L);
    sum += lampOn(q) * (0.12 + 0.88 * max(dot(n, L) / r, 0.0)) * pow(max(L.y / r, 0.0), 1.5) / (r * r + 4.0);
  }
  float m = mod(s, 12.0) - 6.0; // lamps on the ceiling of the tunnel
  return vec3(1.0, 0.52, 0.19) * sum * 62.0 + vec3(1.0, 0.74, 0.44) * tunnel(s) * (0.62 + 0.38 * n.y) * (0.16 + 0.42 * exp(-m * m * 0.09));
}
#endif
`;
const C = THREE.ShaderChunk;
C.common += ROAD;
C.project_vertex = C.project_vertex.replace('mvPosition = modelViewMatrix * mvPosition;', 'vec4 wB = modelMatrix * mvPosition; wB.xyz += bend(wB.z); mvPosition = viewMatrix * wB;');
for (const k in THREE.ShaderLib) Object.assign(THREE.ShaderLib[k].uniforms, { uBend: G.uBend, uRoad: G.uRoad });

// ---------- Textures: photos from Poly Haven, see ASSETS.md ----------

const loader = new THREE.TextureLoader();
const photo = (name, color) => { const x = loader.load(new URL(`./textures/${name}.webp`, import.meta.url).href); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; if (color) x.colorSpace = THREE.SRGBColorSpace; return x; };
// Bends the normal with a normal map. T and B: world directions of the texture's u and v.
const BUMP = 'vec3 bump(vec3 n, vec3 T, vec3 B, vec3 m, float k) { m = m * 2.0 - 1.0; return normalize(n + (T * m.x + B * m.y) * k); }';

const LIT = 'outgoingLight += diffuseColor.rgb * lamps(unbend(vWp), wn);';
const CABIN = 'outgoingLight += diffuseColor.rgb * (lamps(unbend(vWp) + vec3(0.0, 0.0, -1.2), normalize(wn + vec3(0.0, 0.5, 0.6))) * 4.5 + vec3(0.30, 0.34, 0.45));'; // inside the car
const lit = (o = {}) => mat({ solid: true, roughness: 0.7, ...o, final: (o.final || '') + LIT });

// ---------- Strips along the road ----------

const ZS = []; for (let z = 200; z > -FAR; z -= z > -30 && z < 30 ? 3 : z > -250 ? 6 : 14) ZS.push(z);
/** Sweeps a profile [[x, y], ...] along the road. The visible side is on the left when you walk along the profile. */
function strip(profile) {
  const pos = [], nor = [], idx = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [x0, y0] = profile[i], [x1, y1] = profile[i + 1], l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l, ny = (x1 - x0) / l, o = pos.length / 3;
    ZS.forEach((z, k) => {
      pos.push(x0, y0, z, x1, y1, z); nor.push(nx, ny, 0, nx, ny, 0);
      if (k) { const a = o + k * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

const ROAD_SURF = /* glsl */`
  vec3 u = unbend(vWp); float s = uRoad.x - u.z, wet = uRoad.y * (1.0 - tunnel(s)); vec2 q = vec2(u.x, s);
  float far = length(vWp - cameraPosition), grain = nz(q * vec2(0.9, 0.35)).b, big = fbm(q * vec2(0.05, 0.0125));
  float lane = abs(fract((u.x < 7.0 ? u.x + 1.8 : u.x - 8.6) / 3.6) - 0.5) * 3.6; // from the middle of the lane
  float track = exp(-sq((lane - 0.8) / 0.32));
  vec3 base = texture2D(uAc, q / 4.0).rgb * (0.7 + 1.3 * texture2D(uAc, q.yx / 16.0).g) * vec3(0.27, 0.265, 0.27) * (0.7 + 0.6 * big) * (1.0 - 0.18 * track);
  float seam = smoothstep(0.12, 0.0, abs(mod(s, 50.0) - 25.0)) * step(far, 120.0); base *= 1.0 - 0.6 * seam;
  float px = max(fwidth(u.x), 0.004), py = max(fwidth(s), 0.01), line = 0.0;
  #define LINE(X) (1.0 - smoothstep(0.075 - px * 0.5, 0.075 + px, abs(u.x - (X)))) * min(1.0, 0.15 / px)
  float dash = smoothstep(0.0, py, mod(s, 10.0)) * (1.0 - smoothstep(4.0, 4.0 + py, mod(s, 10.0)));
  dash = mix(dash, 0.4, sat(py / 5.0));
  line += LINE(-5.4) + LINE(5.4) + LINE(8.6) + LINE(19.4) + dash * (LINE(-1.8) + LINE(1.8) + LINE(12.2) + LINE(15.8));
  line = sat(line) * (0.65 + 0.35 * smoothstep(0.3, 0.6, grain));
  float pool = smoothstep(0.42, 0.66, big + 0.1 * track) * wet;
  diffuseColor.rgb = mix(base * mix(1.0, 0.5, wet), vec3(0.62), line);
  roughnessFactor = mix(0.88, mix(0.42, 0.12, pool), wet);
  wn = bump(wn, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, -1.0), texture2D(uAn, q / 4.0).rgb, 1.1 * (1.0 - pool) * exp(-far * 0.02)); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
`;
// Mirror image of the street lamps on the asphalt: where does the reflected ray reach the height of the lamps?
const ROAD_FINAL = /* glsl */`
  vec3 e = normalize(vWp - cameraPosition); float ry = max(-e.y, 0.003), t = ${f(LAMP_Y)} / ry;
  float hs = s - e.z * t, hx = u.x + e.x * t + (nz(q * vec2(0.5, 0.12)).r - 0.5) * t * 0.05 * (1.0 - pool);
  float hc = floor(hs / ${f(GAP)} + 0.5) * ${f(GAP)}, wx = 0.35 + t * mix(0.022, 0.008, pool), wz = 1.5 + t * mix(0.2, 0.05, pool);
  float hit = (exp(-sq((hx - ${f(LAMP_X[0])}) / wx)) + exp(-sq((hx - ${f(LAMP_X[1])}) / wx))) * exp(-sq((hs - hc) / wz)) * lampOn(hc);
  float fres = 0.03 + 0.97 * pow(max(1.0 - ry, 0.0), 5.0);
  outgoingLight += vec3(1.0, 0.5, 0.17) * hit * fres * mix(0.12, mix(1.6, 4.0, pool), wet) * exp(-t * 0.004);
  outgoingLight += vec3(1.0, 0.45, 0.2) * 0.02 * wet * fres * lampOn(s);
`;

// ---------- Vehicles: GLB models, see ASSETS.md. In the game the front is at -z and the origin is on the ground in the middle ----------

// rear, front: x and height of the lights in meters. flip: the model looks to +z. key: which color of the texture is the paint.
const WHITE = 'smoothstep(0.3, 0.55, lo) * (1.0 - smoothstep(0.12, 0.3, hi - lo))';
const PAINTS = [0xc9ccd0, 0xd9d9d6, 0x17181b, 0x6d7278, 0x3a3d41, 0x6a1418, 0x1b2c4e, 0xa9aba8], TRUCKS = [0xc8c9c6, 0xb98a35, 0x3d6c8e, 0x8a3a30, 0x55805c];
const MODELS = {
  mpv: { rear: [0.68, 1.08], front: [0.7, 0.85], flip: true, key: WHITE, glass: 0.25, paints: PAINTS },
  sedan: { rear: [0.68, 0.9], front: [0.62, 0.74], flip: true, key: WHITE, glass: 0.25, paints: PAINTS },
  hatch: { rear: [0.68, 0.95], front: [0.6, 0.74], flip: true, key: 'smoothstep(0.02, 0.09, a.b - a.r)', glass: 0.35, paints: [0x24467f, 0x8c1a1c, 0xb9bcc0, 0xc98f1d, 0x26282c] },
  angkot: { rear: [0.68, 0.92], front: [0.61, 0.8], flip: true, key: 'smoothstep(0.08, 0.2, a.g - max(a.r, a.b))', glass: 0.35, paints: [0x3f9a2c, 0x2a63a8, 0xb3261e, 0xd2a21c] },
  truk: { rear: [1.05, 0.85], front: [0.8, 0.95], key: WHITE, glass: 1, paints: TRUCKS },
  bus: { rear: [1.05, 1.0], front: [0.95, 0.8], flip: true, key: WHITE, glass: 0.4, paints: [0xd5d6d4, 0xc7b27a, 0x7d1f22, 0x2b4f86] }
};
const glb = new GLTFLoader(), modelUrl = (name) => new URL(`./models/${name}.glb`, import.meta.url).href;

/** Loads a model and puts it in game units: size meters along the axis, on the ground, front at -z. */
async function loadModel(name, size, axis, flip) {
  const { scene } = await glb.loadAsync(modelUrl(name)); scene.updateMatrixWorld(true);
  let mesh; scene.traverse((o) => { if (o.isMesh) mesh = o; });
  const src = mesh.geometry, n = src.attributes.position.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), v = new THREE.Vector3(), turn = new THREE.Matrix4().makeRotationY(flip ? Math.PI : 0).multiply(mesh.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(turn);
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(turn).toArray(pos, i * 3); v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(nm).normalize().toArray(nor, i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', src.attributes.uv); g.setIndex(src.index);
  g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), k = size / b.getSize(new THREE.Vector3())[axis];
  g.translate(-c.x, axis === 'z' ? -b.min.y : -c.y, -c.z); g.scale(k, k, k);
  const { map, normalMap, roughnessMap, metalnessMap, side } = mesh.material; if (map) map.anisotropy = 4;
  return { g, maps: { map, normalMap, roughnessMap, metalnessMap, side } };
}

const SAYINGS = ['DEMI ANAK ISTRI', 'PULANG MALU\nTAK PULANG RINDU', 'KUTUNGGU JANDAMU', 'JANGAN KLAKSON\nSAYA LAGI MIKIR', 'RINDU TERHALANG\nMACET', 'UTAMAKAN SELAMAT'];

function textTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.redraw = (...a) => { const x = c.getContext('2d'); x.clearRect(0, 0, w, h); draw(x, ...a); t.needsUpdate = true; };
  return t;
}

// ---------- Sprites for lights ----------

const MAX = 420;
/** Additive quads. flat: false faces the camera, true lies on the road as a reflection that runs to the camera. */
class Lights {
  constructor(parent, flat) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    g.setAttribute('aPos', this.a); g.setAttribute('aCol', this.c); this.g = g; this.flat = flat;
    const m = new THREE.ShaderMaterial({
      uniforms: G, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `${ROAD} attribute vec4 aPos; attribute vec3 aCol; varying vec2 vQ; varying vec3 vC; varying float vHide;
        void main() { vQ = position.xy; vec3 p = aPos.xyz; float D = length(p - cameraPosition);
          ${flat ? `
          float y = position.y * 0.5 + 0.5; vec2 to = normalize(cameraPosition.xz - p.xz), sd = vec2(-to.y, to.x);
          vec2 w = p.xz + to * y * D * 0.8 + sd * position.x * (aPos.w + D * 0.006) * (0.6 + y);
          vC = aCol * uRoad.y * (1.0 - tunnel(uRoad.x - p.z)) / (1.0 + D * 0.012); vec3 q = vec3(w.x, 0.02, w.y); vHide = p.x > 7.0 ? 7.4 - w.x : -1.0; // the middle barrier blocks oncoming light
          gl_Position = projectionMatrix * viewMatrix * vec4(q + bend(q.z), 1.0); gl_Position.z -= 0.0004 * gl_Position.w;` : `
          vec4 v = viewMatrix * vec4(p + bend(p.z), 1.0); float r = aPos.w * (1.0 + D * 0.011); vHide = 0.0;
          vC = aCol * exp(-D * 0.0022); v.xyz *= 1.0 - min(0.4 / D, 0.2); v.xy += position.xy * r; gl_Position = projectionMatrix * v;`}
        }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vC; varying float vHide;
        void main() { ${flat ? 'if (vHide > 0.0) discard; float y = vQ.y * 0.5 + 0.5, k = exp(-vQ.x * vQ.x * 5.0) * smoothstep(0.0, 0.12, y) * pow(max(1.0 - y, 0.0), 1.6);' : 'float d = length(vQ), k = max(0.0, 1.0 - d); k = k * k * k * 0.5 + exp(-d * d * 60.0) * 2.0;'} gl_FragColor = vec4(vC * k, 1.0); }`
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 950 + (flat ? 0 : 1); parent.add(this.mesh); this.n = 0;
  }
  add(x, y, z, size, r, g, b) { if (this.n >= MAX) return; this.a.setXYZW(this.n, x, y, z, size); this.c.setXYZ(this.n++, r, g, b); }
  flush() { this.g.instanceCount = this.n; this.a.needsUpdate = this.c.needsUpdate = true; this.n = 0; }
}

// ---------- Scenery that repeats: one or more copies for each step along the road ----------

class Row {
  constructor(scene, geometry, material, step, back, count, fill) {
    Object.assign(this, { step, back, count, fill, base: null });
    this.mesh = new THREE.InstancedMesh(geometry, material, count); this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  update(s) {
    const base = Math.floor((s - this.back) / this.step) + 1;
    this.mesh.position.z = s - base * this.step;
    if (base === this.base) return;
    this.base = base;
    for (let i = 0; i < this.count; i++) this.mesh.setMatrixAt(i, this.fill(base + i, -i * this.step) || HIDE);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

const SKY = /* glsl */`
vec3 sky(vec3 d) {
  float h = max(d.y, 0.0), city = pow(1.0 - h, 7.0) * (0.75 + 0.25 * sin(atan(d.x, d.z) * 2.0 + 1.0));
  vec3 c = mix(vec3(0.010, 0.014, 0.032), vec3(0.002, 0.004, 0.013), sqrt(h)) + vec3(0.105, 0.045, 0.022) * city;
  vec2 k = cloudLayer(d, 0.35, 0.5, 0.002, uSun);
  c = mix(c + vec3(0.8, 0.85, 1.0) * stars(d, 0.004) * smoothstep(0.05, 0.4, h) * (1.0 - uRain), vec3(0.030, 0.021, 0.024) * (0.5 + k.y) * (0.5 + 1.5 * city), k.x * 0.75);
  float m = dot(d, uSun);
  c += (vec3(1.0, 0.93, 0.8) * smoothstep(0.99985, 0.9999, m) * 1.6 + vec3(0.09, 0.09, 0.12) * pow(max(m, 0.0), 260.0)) * (1.0 - uRain) * (1.0 - k.x * 0.8);
  return c;
}`;

// mp: largest number of rendered megapixels. The browser scales the picture up to the window.
const LEVELS = [
  { mp: 0.4, dpr: 1, msaa: 0, bloomLevels: 4, rays: false }, { mp: 0.95, dpr: 1.5, msaa: 2, bloomLevels: 5, rays: false },
  { mp: 1.7, dpr: 1.5, msaa: 4, bloomLevels: 5, rays: false }, { mp: 3.7, dpr: 2, msaa: 4, bloomLevels: 6, rays: false }
];

const EYE = { x: 0, y: 1.48, z: 0.32 }; // the rider's eye, from the middle of the motorcycle on the ground

export class Scene {
  constructor(canvas, { touch = false, reduced = false } = {}) {
    this.canvas = canvas; this.reduced = reduced; this.time = 0; this.frame = 0; this.slow = 0; this.shake = 0; this.level = touch ? 1 : 2;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    this.post = new Post(r);
    this.post.setLook({ exposure: 1.4, bloom: 0.22, contrast: 0.22, saturation: 1.08, tilt: 0, vignette: 0.75, grain: 0.02, shadowTint: [0.93, 0.98, 1.1], lightTint: [1.03, 1, 0.96] });
    const scene = this.scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0, 0.01);
    this.cam = new THREE.PerspectiveCamera(58, 1, 0.12, 1300); this.cam.layers.enable(1); this.cam.rotation.order = 'YXZ';
    Object.assign(G.uFogC.value, { x: -0.36, y: 0.3, z: -0.883, w: 0.2 }); Object.assign(G.uFogD.value, { x: -5, y: 20, z: 1 });

    this.uRain = { value: 0 };
    this.sky = makeSky(`uniform float uRain;${SKY}`, { uRain: this.uRain }); scene.add(this.sky);
    const env = new THREE.Scene(); env.add(new THREE.Mesh(this.sky.geometry, this.sky.material));
    for (let i = 0; i < 5; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.4, 1.5), fog: false })); q.position.set(1.2, 2.4, -6 + i * 3); env.add(q); }
    const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(env, 0.02, 0.1, 20).texture; scene.environmentIntensity = 0.7; pm.dispose();
    scene.add(new THREE.HemisphereLight(0x33405e, 0x1a120c, 0.5));
    this.head = new THREE.SpotLight(0xfff0d8, 78, 170, 0.62, 1, 0.82); this.head.target.position.set(0, 0, -40); scene.add(this.head, this.head.target);

    this.buildRoad(); this.buildSides(); this.buildPlaces(); this.buildTraffic(); this.buildCar(); this.buildMotor(); this.buildRain();
    this.glow = new Lights(scene, false); this.streak = new Lights(scene, true);
    this.resize();
    this.ready = this.loadModels();
  }

  add(g, m) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.scene.add(o); return o; }

  buildRoad() {
    this.add(strip([[-8.6, 0], [20.6, 0]]), mat({ solid: true, color: 0xffffff, pars: `uniform sampler2D uAc, uAn; ${BUMP}`, uniforms: { uAc: { value: photo('aspal_c', true) }, uAn: { value: photo('aspal_n') } }, surf: ROAD_SURF, final: ROAD_FINAL + LIT }));
    // Concrete barriers with reflectors that shine in the headlights.
    const wall = lit({ color: 0xffffff, roughness: 0.85, pars: `uniform sampler2D uCc, uCn; ${BUMP}`, uniforms: { uCc: { value: photo('beton_c', true) }, uCn: { value: photo('beton_n') } }, surf: `
      vec3 u = unbend(vWp); float s = uRoad.x - u.z, D = length(vWp - cameraPosition);
      vec2 cq = vec2(s, u.y) / 2.0; diffuseColor.rgb = mix(vec3(dot(texture2D(uCc, cq).rgb, vec3(0.333))), texture2D(uCc, cq).rgb, 0.45) * 2.4 * (0.6 + 0.7 * fbm(vec2(s * 0.03, u.y * 0.3))) * (1.0 - 0.5 * smoothstep(0.5, 0.0, u.y)) * mix(1.0, 0.65, uRoad.y);
      diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(0.05, 0.0, abs(mod(s, 4.0) - 2.0)) * step(D, 90.0);
      wn = bump(wn, vec3(0.0, 0.0, -1.0), vec3(0.0, 1.0, 0.0), texture2D(uCn, cq).rgb, 0.9 * exp(-D * 0.03)); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
      float e = smoothstep(0.06, 0.04, length(vec2(mod(s, 8.0) - 4.0, (u.y - 0.78) * 1.3)));
      totalEmissiveRadiance += (u.x > 6.0 ? vec3(1.0, 0.45, 0.06) : vec3(0.9, 0.9, 0.85)) * e * 2.2 * exp(-D * 0.012);` });
    const shape = (x) => [[x + 0.34, 0], [x + 0.2, 0.3], [x + 0.12, 1.0], [x - 0.12, 1.0], [x - 0.2, 0.3], [x - 0.34, -0.9]].reverse();
    for (const x of [-8.6, 7, 20.6]) this.add(strip(shape(x)), wall);
    const land = lit({ color: 0xffffff, roughness: 1, vert: `{ float q = mod(uRoad.x - wp0.z, ${f(LOOP)}), d = max(-8.8 - wp0.x, wp0.x - 20.8);
      transformed.y += ${f(HILL_H)} * smoothstep(${f(TUNNEL[0] - RAMP)}, ${f(TUNNEL[0])}, q) * (1.0 - smoothstep(${f(TUNNEL[1])}, ${f(TUNNEL[1] + RAMP)}, q)) * smoothstep(0.0, 26.0, d) - ${f(DROP)} * smoothstep(${f(HIGH[0])}, ${f(HIGH[0] + RAMP)}, q) * (1.0 - smoothstep(${f(HIGH[1] - RAMP)}, ${f(HIGH[1])}, q)); }`, surf: 'vec3 u = unbend(vWp); vec2 q = vec2(u.x, uRoad.x - u.z); diffuseColor.rgb = mix(vec3(0.010, 0.014, 0.008), vec3(0.030, 0.034, 0.018), fbm(q * 0.0125 * vec2(2.0, 2.0)));' });
    this.add(strip([-420, -60, -35, -27, -20, -14, -8.8].map((x) => [x, -0.7])), land); this.add(strip([20.8, 26, 32, 39, 47, 72, 420].map((x) => [x, -0.7])), land);
  }

  buildPlaces() {
    // Tunnel: two tubes along the whole visible road. The shader keeps only the part inside the tunnel.
    const tube = (l, r) => [[r, 0.7], [r, 4.9], [r - 0.8, 6.2], [l + 0.8, 6.2], [l, 4.9], [l, 0.2]];
    const inside = lit({ color: 0xffffff, roughness: 0.6, surf: `
      vec3 u = unbend(vWp); float s = uRoad.x - u.z, q = mod(s, ${f(LOOP)}); if (q < ${f(TUNNEL[0])} || q > ${f(TUNNEL[1])}) discard;
      float far = length(vWp - cameraPosition), line = smoothstep(0.05, 0.02, abs(mod(s, 6.0) - 3.0)) * step(far, 90.0), panel = step(u.y, 3.4) * step(abs(wn.y), 0.5);
      diffuseColor.rgb = mix(vec3(0.16, 0.155, 0.15), vec3(0.42, 0.41, 0.38), panel) * (0.65 + 0.6 * fbm(vec2(s * 0.04, u.y * 0.2))) * (1.0 - 0.5 * line) * (1.0 - 0.45 * smoothstep(1.8, 0.8, u.y));
      float side = min(abs(u.x + 4.6), min(abs(u.x - 2.8), min(abs(u.x - 10.6), abs(u.x - 17.0))));
      float lamp = step(wn.y, -0.9) * smoothstep(0.26, 0.2, side) * smoothstep(1.7, 1.5, abs(mod(s, 12.0) - 6.0));
      totalEmissiveRadiance += vec3(1.0, 0.8, 0.52) * lamp * 5.0 + vec3(0.1, 0.9, 0.35) * smoothstep(0.32, 0.28, max(abs(mod(s, 60.0) - 30.0), abs(u.y - 3.9) * 1.8)) * panelTop(u) * 0.9;`, pars: 'float panelTop(vec3 u) { return step(3.5, u.y) * step(u.y, 4.4); }' });
    this.tubes = [tube(-8.75, 6.9), tube(7.1, 20.75)].map((p) => this.add(strip(p), inside));
    // Entrances
    const concrete = lit({ color: 0x6b6862, roughness: 0.9, surf: 'vec3 u = unbend(vWp); diffuseColor.rgb *= (0.55 + 0.8 * fbm(u.xy * 0.05)) * (1.0 - 0.35 * smoothstep(0.06, 0.03, abs(mod(u.y, 3.0) - 1.5)));' });
    const face = new THREE.Shape([[-42, -1], [54, -1], [54, 17.5], [-42, 17.5]].map((p) => new THREE.Vector2(...p)));
    for (const [l, r] of [[-8.75, 6.9], [7.1, 20.75]]) face.holes.push(new THREE.Path([[l, -0.9], [l, 4.9], [l + 0.8, 6.2], [r - 0.8, 6.2], [r, 4.9], [r, -0.9]].map((p) => new THREE.Vector2(...p))));
    const board = (w, h, text, back) => { const t = textTexture(1024, Math.round((1024 * h) / w), (x) => { x.fillStyle = back; x.fillRect(0, 0, 1024, 400); x.fillStyle = '#f3efe6'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${Math.round((760 * h) / w)}px "Arial Narrow", Arial, sans-serif`; x.fillText(text, 512, (512 * h) / w, 980); }); t.redraw(); return new THREE.Mesh(new THREE.PlaneGeometry(w, h), lit({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22, roughness: 0.6 })); };
    const wall = new THREE.ExtrudeGeometry(face, { depth: 0.9, bevelEnabled: false });
    this.gates = TUNNEL.map((s, i) => { const o = new THREE.Group(), m = new THREE.Mesh(wall, concrete); m.position.z = i ? -0.9 : 0; o.add(m); if (!i) { const b = board(16, 2, 'TEROWONGAN SEMOGA SAMPAI', '#0a5c38'); b.position.set(-0.9, 8.4, 0.95); o.add(b); } o.userData.s = s; return o; });
    // A road that crosses above
    const b = new Batch(); b.add(box(130, 1.5, 9), concrete, [7, 8.2, 0]); for (const z of [-4.3, 4.3]) b.add(box(130, 0.9, 0.25), concrete, [7, 9.3, z]); for (const x of [-11.5, 7, 25.5]) b.add(cyl(0.6, 0.6, 9, 12), concrete, [x, -0.9, 0]);
    this.bridge = new THREE.Group(); b.build(this.bridge); const text = board(13, 1.4, 'NGANTUK? NGOPI DULU', '#14181c'); text.position.set(-0.9, 8.25, 4.55); this.bridge.add(text);
    for (const o of [...this.gates, this.bridge]) { o.traverse((c) => { c.frustumCulled = false; }); this.scene.add(o); }
  }

  buildSides() {
    const S = this.scene, metal = lit({ color: 0x4a4e52, roughness: 0.5, metalness: 0.4 }), back = 120;
    // Street lamps
    const b = new Batch(), k = {}; b.add(cyl(0.13, 0.08, 9.4, 8), k, [7, 0.9, 0]);
    for (const x of [-1, 1]) { b.add(box(2.6, 0.08, 0.08), k, [7 + x * 1.3, 9.55, 0], [0, 0, x * 0.05]); b.add(box(0.8, 0.12, 0.3), k, [7 + x * 2.6, 9.52, 0]); }
    const t = new THREE.Group(); b.build(t);
    this.rows = [new Row(S, t.children[0].geometry, metal, GAP, back, Math.ceil((FAR + back) / GAP), (i, z) => !noLamp(i * GAP) && matrix([0, 0, z]))];
    // Buildings
    const tower = mat({ solid: true, color: 0xffffff, roughness: 0.6, vpars: 'varying vec3 vB; varying float vS;', pars: 'varying vec3 vB; varying float vS; float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + vS * 7.7) * 43758.5453); }',
      vert: 'vB = transformed * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vS = fract(instanceMatrix[3].x * 0.137) * 10.0;',
      surf: `
        vec2 q = abs(wn.x) > 0.5 ? vB.zy : vB.xy; vec2 size = vec2(1.7 + fract(vS * 3.1) * 1.2, 3.0), c = floor(q / size), fr = fract(q / size);
        float wall = step(abs(wn.y), 0.5), rnd = h2(c), flr = h2(vec2(3.0, c.y));
        float on = step(rnd, 0.16 + 0.22 * fract(vS * 1.7) + 0.25 * step(0.9, flr)) * wall;
        vec2 aa = fwidth(q / size); float soft = sat(max(aa.x, aa.y) * 1.4 - 0.25);
        float pane = smoothstep(0.14, 0.14 + aa.x + 0.02, fr.x) * smoothstep(0.88, 0.86 - aa.x, fr.x) * smoothstep(0.22, 0.24 + aa.y, fr.y) * smoothstep(0.82, 0.80 - aa.y, fr.y);
        vec3 tone = mix(vec3(1.0, 0.62, 0.28), vec3(0.62, 0.8, 1.0), step(0.72, h2(c + 9.0)));
        diffuseColor.rgb = vec3(0.045, 0.048, 0.055); roughnessFactor = mix(0.8, 0.25, pane * wall);
        totalEmissiveRadiance += tone * mix(on * pane * (0.25 + 0.9 * h2(c + 5.0)), 0.075 * wall, soft) + vec3(0.010, 0.006, 0.005) * exp(-vB.y * 0.03);` });
    for (const sd of [-1, 1]) for (const ring of [0, 1]) {
      const step = ring ? 34 : 24, o = sd * 10 + ring * 100;
      this.rows.push(new Row(S, box(1, 1, 1, 0.001), tower, step, back, Math.ceil((FAR + back) / step), (i, z) => {
        const s = i * step, q = wrap(s); if (isDark(s) || (q > TUNNEL[0] - RAMP && q < TUNNEL[1] + RAMP) || hash(i, o) < (ring ? 0.15 : 0.35)) return null;
        const h = ring ? 35 + hash(i, o + 1) ** 2 * 110 : 7 + hash(i, o + 1) ** 2 * 32, w = 13 + hash(i, o + 2) * 9, x = ring ? 95 + hash(i, o + 3) * 90 : 38 + hash(i, o + 3) * 22;
        return matrix([sd * x + 6, -1 + ground(sd * x + 6, s), z], 0, [w, h, w]);
      }));
    }
    // Trees
    const leaf = new Batch(), lk = {}, blob = new THREE.IcosahedronGeometry(1, 1), rand = mulberry(4);
    for (let i = 0; i < 6; i++) leaf.add(blob, lk, [(rand() - 0.5) * 2.2, 3.4 + rand() * 2.4, (rand() - 0.5) * 2.2], [rand() * 6, rand() * 6, 0], [1.2 + rand() * 0.7, 1 + rand() * 0.6, 1.2 + rand() * 0.7]);
    leaf.add(cyl(0.18, 0.12, 4, 6), lk, [0, 0, 0]);
    const lg = new THREE.Group(); leaf.build(lg);
    const green = lit({ color: 0x1c2a12, roughness: 1, surf: 'diffuseColor.rgb *= 0.4 + 1.2 * nz(vWp.xy * 0.4).b;' });
    for (const sd of [-1, 1]) this.rows.push(new Row(S, lg.children[0].geometry, green, 11, back, 70, (i, z) => (inTunnel(i * 11) || hash(i, sd + 40) < (isDark(i * 11) ? 0.12 : 0.55) ? null : matrix([sd * (18 + hash(i, sd + 41) * 12) + 6, -0.8 + ground(sd * (18 + hash(i, sd + 41) * 12) + 6, i * 11), z + hash(i, 42) * 6], hash(i, 43) * 6, 0.9 + hash(i, sd + 44) * 0.9))));
    // Green direction signs above the road
    const fr = new Batch(), fk = {}; for (const x of [-8.7, 6.95]) fr.add(cyl(0.16, 0.14, 7.9, 8), fk, [x, 0, 0]); for (const y of [6.0, 7.6]) fr.add(box(15.7, 0.14, 0.14), fk, [-0.87, y, 0]);
    this.sign = new THREE.Group(); fr.build(this.sign); this.sign.children[0].material = metal;
    this.signText = textTexture(1024, 320, (x, n) => {
      const km = (d) => Math.max(1, ((d - n * 1.6) % d + d) % d).toFixed(0);
      const board = (l, w, rows) => { x.fillStyle = '#0a5c38'; x.fillRect(l, 0, w, 320); x.strokeStyle = '#e8efe9'; x.lineWidth = 7; x.strokeRect(l + 12, 12, w - 24, 296); x.fillStyle = '#f2f6f2'; x.font = '700 66px "Arial Narrow", Arial, sans-serif'; rows.forEach(([a, d], i) => { const y = 128 + i * 108; x.textAlign = 'left'; x.fillText(a, l + 42, y); x.textAlign = 'right'; x.fillText(d, l + w - 42, y); }); };
      board(0, 500, n % 3 === 1 ? [['Rest Area', ''], ['KM 57', `${km(9)} km`]] : [['Bekasi', `${km(21)}`], ['Karawang', `${km(58)}`]]);
      board(524, 500, [['Bandung', `${km(148)}`], ['Cirebon', `${km(219)}`]]);
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 3.375), lit({ color: 0xffffff, map: this.signText, emissive: 0xffffff, emissiveMap: this.signText, emissiveIntensity: 0.16, roughness: 0.6 })); panel.position.set(-1, 6.8, 0.12);
    this.sign.add(panel); this.sign.children.forEach((o) => { o.frustumCulled = false; }); S.add(this.sign);
  }

  buildTraffic() {
    this.types = {}; // filled by loadModels
    this.texts = SAYINGS.map((line) => {
      const t = textTexture(512, 256, (x) => { x.textAlign = 'center'; x.fillStyle = '#8f1d14'; x.font = '900 52px "Arial Black", Arial, sans-serif'; line.split('\n').forEach((l, i, a) => x.fillText(l, 256, 146 + (i - (a.length - 1) / 2) * 66, 490)); }); t.redraw();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), lit({ map: t, transparent: true, roughness: 0.6 })); m.frustumCulled = false; m.visible = false; this.scene.add(m); return m;
    });
    // Oncoming traffic is only scenery. Each lane has one speed, so its vehicles never meet.
    const r = mulberry(9), names = ['mpv', 'sedan', 'hatch', 'truk', 'angkot', 'bus', 'mpv'];
    this.span = 1000;
    this.oncoming = Array.from({ length: 21 }, (_, i) => { const lane = i % 3; return { id: i, s: Math.floor(i / 3) * (this.span / 7) + r() * 90, x: 10.4 + lane * 3.6, v: (100 - lane * 14) * KMH, type: lane ? names[(i * 5) % 7] : i % 2 ? 'mpv' : 'sedan', tint: r() }; });
  }

  /** The start screen waits for this. */
  async loadModels() {
    await Promise.all([...Object.entries(MODELS).map(async ([type, M]) => {
      const { l } = TYPES[type], { g, maps } = await loadModel(type, l, 'z', M.flip), max = 40;
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('aTint', tint); // color of the paint, and the brightness of the rear lights
      const m = lit({ ...maps, roughness: 1, metalness: 1, envMapIntensity: 1.6, vpars: 'attribute vec4 aTint; varying vec4 vTint; varying float vZ;', vert: 'vTint = aTint; vZ = transformed.z;', pars: 'varying vec4 vTint; varying float vZ;', surf: `
        vec3 a = diffuseColor.rgb; float hi = max(a.r, max(a.g, a.b)), lo = min(a.r, min(a.g, a.b)), key = ${M.key};
        float glass = (1.0 - smoothstep(0.03, 0.08, hi - lo)) * smoothstep(0.03, 0.08, lo) * (1.0 - smoothstep(0.25, 0.4, lo));
        float red = smoothstep(0.03, 0.2, a.r - 1.7 * max(a.g, a.b)) * step(${f(l * 0.3)}, vZ);
        diffuseColor.rgb = mix(a * mix(1.0, ${f(M.glass)}, glass), vTint.rgb * min(hi * 1.25, 1.0), key * (1.0 - red));
        roughnessFactor = mix(roughnessFactor, 0.28, key); metalnessFactor = mix(metalnessFactor, 0.2, key);
        totalEmissiveRadiance += vec3(1.0, 0.05, 0.015) * red * vTint.a;` });
      const o = new THREE.InstancedMesh(g, m, max); o.frustumCulled = false; o.count = 0; o.userData.tint = tint; this.scene.add(o); this.types[type] = o;
    }), (async () => {
      const { g, maps } = await loadModel('setir', 0.375, 'x', false);
      const o = new THREE.Mesh(g, mat({ solid: true, ...maps, roughness: 1, metalness: 0.6, final: CABIN })); o.layers.set(1); o.frustumCulled = false; this.wheel.add(o);
    })(), (async () => {
      const { g, maps } = await loadModel('motor', 2.05, 'z', true);
      // The glass of the two mirrors shows the picture of the rear camera. Each mirror shows its own side of the road.
      const o = new THREE.Mesh(g, lit({ ...maps, roughness: 1, metalness: 1, envMapIntensity: 1.4, uniforms: { uRear: { value: this.rearRT.texture } }, vpars: 'varying vec3 vP, vN;', vert: 'vP = position; vN = normal;', pars: 'varying vec3 vP, vN; uniform sampler2D uRear;', final: `
        outgoingLight += diffuseColor.rgb * vec3(0.10, 0.11, 0.14);
        vec2 mq = vec2((abs(vP.x) - 0.36) / 0.18, (vP.y - 1.355) / 0.125); float glass = step(0.0, mq.x) * step(0.0, mq.y) * step(0.6, normalize(vN).z);
        if (vP.x < 0.0) mq.x = 1.0 - mq.x;
        outgoingLight = mix(outgoingLight, texture2D(uRear, vec2(1.0 - (mq.x * 0.55 + (vP.x < 0.0 ? 0.0 : 0.45)), mq.y * 0.75)).rgb * 1.6, glass);` }));
      o.layers.set(1); o.frustumCulled = false; this.motor.add(o);
    })()]);
  }

  buildCar() {
    // Right-hand drive. The origin is the driver's eye; the middle of the car is at x = -0.37.
    const car = this.car = new THREE.Group(), b = new Batch(), M = -0.37, leather = photo('kulit_n'); leather.repeat.set(9, 9);
    const inside = mat({ solid: true, vertexColors: true, color: 0xffffff, roughness: 0.62, normalMap: leather, normalScale: new THREE.Vector2(0.9, 0.9), final: CABIN, surf: 'diffuseColor.rgb *= 0.8 + 0.4 * nz(vUvX * 9.0).a;', vpars: 'varying vec2 vUvX;', pars: 'varying vec2 vUvX;', vert: 'vUvX = uv;' });
    const dark = 0x26272b, soft = 0x34363b;
    b.add(extrude([[-1.32, -0.33], [-0.62, -0.255], [-0.56, -0.29], [-0.6, -0.62], [-1.32, -0.62]], 1.54, 0.03).rotateY(-Math.PI / 2), inside, [M, 0, 0], 0, 1, dark); // dashboard
    b.add(box(0.44, 0.08, 0.3, 0.035), inside, [0, -0.275, -0.76], 0, 1, soft); // hood of the instruments
    b.add(box(0.3, 0.24, 0.1, 0.03), inside, [M, -0.5, -0.58], [-0.2, 0, 0], 1, soft);
    for (const x of [-1, 1]) {
      const g = box(0.05, 0.98, 0.08, 0.02), p0 = new THREE.Vector3(x * 0.86, -0.3, -1.3), p1 = new THREE.Vector3(x * 0.68, 0.27, -0.42), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      b.add(g, inside, new THREE.Matrix4().compose(p0.setX(p0.x + M), q, new THREE.Vector3(1, p1.clone().setX(p1.x + M).distanceTo(p0) / 0.98, 1)), 0, 1, soft); // pillars
      b.add(box(0.1, 0.5, 2.6, 0.03), inside, [M + x * 0.83, -0.76, 0], 0, 1, dark); // doors
    }
    b.add(box(1.5, 0.05, 1.0, 0.02), inside, [M, 0.25, 0.08], 0, 1, soft); // roof
    b.add(box(0.02, 0.1, 0.02, 0.004), inside, [M + 0.08, 0.17, -0.57], 0, 1, dark); b.add(box(0.27, 0.085, 0.03, 0.012), inside, [M + 0.08, 0.105, -0.56], [0, 0.3, 0], 1, dark);
    b.build(car);
    // Air vents and the center display
    for (const x of [M - 0.13, M + 0.13, M - 0.68]) { b.add(box(0.15, 0.07, 0.03, 0.012), inside, [x, -0.385, -0.535], [-0.1, 0, 0], 1, 0x101113); for (let i = 0; i < 4; i++) b.add(box(0.13, 0.004, 0.02, 0.001), inside, [x, -0.373 + i * 0.015, -0.52], 0, 1, 0x4a4c52); }
    b.build(car);
    const nav = textTexture(320, 176, (x) => { x.fillStyle = '#0b1420'; x.fillRect(0, 0, 320, 176); x.strokeStyle = '#1f3348'; x.lineWidth = 5; for (const [a, c] of [[20, 90], [120, 10], [250, 60], [60, 170]]) { x.beginPath(); x.moveTo(a, 0); x.lineTo(c, 176); x.stroke(); x.beginPath(); x.moveTo(0, a / 1.6); x.lineTo(320, c); x.stroke(); } x.strokeStyle = '#4fa3ff'; x.lineWidth = 11; x.lineCap = 'round'; x.beginPath(); x.moveTo(160, 176); x.bezierCurveTo(160, 110, 200, 90, 190, 0); x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(161, 112); x.lineTo(174, 142); x.lineTo(161, 134); x.lineTo(148, 142); x.fill(); }); nav.redraw();
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.115), new THREE.MeshBasicMaterial({ map: nav, fog: false, color: new THREE.Color(0.5, 0.5, 0.5) })); screen.position.set(M, -0.215, -0.585); screen.rotation.y = 0.25;
    const bezel = new THREE.Mesh(box(0.225, 0.13, 0.014, 0.006), new THREE.MeshBasicMaterial({ color: 0x050506, fog: false })); bezel.position.set(0, -0.065, -0.009); screen.add(bezel); car.add(screen);
    // Bonnet
    const bonnet = new THREE.Mesh(extrude([[-2.35, -0.5], [-2.2, -0.36], [-1.9, -0.315], [-1.3, -0.3], [-1.3, -0.5]], 1.5, 0.05).rotateY(-Math.PI / 2), lit({ color: 0x20262e, roughness: 0.5, metalness: 0.2 })); bonnet.position.x = M; car.add(bonnet);
    // Steering wheel
    const tilt = new THREE.Group(); tilt.position.set(0, -0.345, -0.5); tilt.rotation.x = -0.35; this.wheel = new THREE.Group(); tilt.add(this.wheel); car.add(tilt);
    // Instruments and the center display
    this.dial = textTexture(512, 192, (x, kmh, clock, rain, gear) => {
      const arc = (cx, v, label, big) => {
        x.lineWidth = 9; x.strokeStyle = '#24313d'; x.beginPath(); x.arc(cx, 104, 74, 2.4, 7.03); x.stroke(); x.strokeStyle = '#ff9b45'; x.beginPath(); x.arc(cx, 104, 74, 2.4, 2.4 + 4.63 * Math.min(1, v)); x.stroke();
        x.fillStyle = '#eef4fa'; x.textAlign = 'center'; x.font = '600 58px system-ui, sans-serif'; x.fillText(big, cx, 122); x.fillStyle = '#8fa3b5'; x.font = '500 20px system-ui, sans-serif'; x.fillText(label, cx, 154);
      };
      arc(130, kmh / 220, 'km/jam', Math.round(kmh)); arc(382, 0.12 + 0.58 * (kmh / 34 / gear), 'gigi', kmh < 1 ? 'N' : gear);
      x.font = '500 24px system-ui, sans-serif'; x.fillText(clock, 256, 60); x.fillText(rain ? 'Hujan' : '27°C', 256, 162);
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.1125), new THREE.MeshBasicMaterial({ map: this.dial, transparent: true, fog: false, color: new THREE.Color(0.8, 0.8, 0.8) })); face.position.set(0, -0.236, -0.525); face.rotation.x = -0.4; car.add(face);
    // Mirror: a small second render that looks back
    this.rear = new THREE.PerspectiveCamera(17, 3.4, 0.5, 500); this.rearRT = new THREE.WebGLRenderTarget(408, 120, { type: THREE.HalfFloatType });
    const mg = new THREE.PlaneGeometry(0.25, 0.07); const uv = mg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const mirror = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ map: this.rearRT.texture, fog: false, color: new THREE.Color(1.6, 1.6, 1.6) })); mirror.position.set(M + 0.085, 0.1475, -0.543); mirror.rotation.y = 0.3; car.add(mirror);
    // Rain on the glass, cleared by the wipers
    const glass = new THREE.Group(); glass.position.set(M, -0.29, -1.27); glass.rotation.x = 0.98; this.glass = glass;
    this.uDrops = { value: new THREE.Vector4() }; // x: seconds, y: amount, z: phase of the wipers, w: speed
    const drops = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.05), new THREE.ShaderMaterial({
      uniforms: { ...G, uD: this.uDrops }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy + vec2(0.0, 0.525); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${ROAD}${LIB} varying vec2 vP; uniform vec4 uD;
        vec2 h(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
        // Seconds since a wiper passed this point
        float since(vec2 p) { float best = 1.6;
          for (int i = 0; i < 2; i++) { vec2 q = p - vec2(i == 0 ? -0.52 : 0.12, 0.02); float a = atan(q.y, q.x) / 1.75; if (length(q) > 0.66 || a < 0.0 || a > 1.0) continue;
            float k = acos(1.0 - 2.0 * a) / 6.2832; best = min(best, min(fract(uD.z - k), fract(uD.z - 1.0 + k)) * 1.6); }
          return best; }
        float layer(vec2 p, float n, float t) { vec2 g = p * n, c = floor(g), r = h(c); float seed = floor(t * 0.7 + r.x * 9.0); r = h(c + seed);
          vec2 d = fract(g) - 0.5 - (r - 0.5) * 0.6; float sz = 0.10 + 0.16 * r.y; return smoothstep(sz, sz * 0.35, length(d)) * (0.35 + smoothstep(0.02, 0.10, dot(d, vec2(0.4, 0.7)))) * step(r.x * 0.75 + 0.1, since(p) / 1.6) * step(r.y, uD.y * 0.6); }
        void main() { vec2 p = vP + vec2(0.0, -uD.x * 0.012 * uD.w); float s = uRoad.x; vec3 warm = lamps(vec3(0.0, 1.3, -1.0), vec3(0.0, 1.0, 0.0));
          float k = layer(vP, 46.0, uD.x) + layer(vP + 3.7, 78.0, uD.x + 4.0) * 0.6;
          gl_FragColor = vec4((warm * 0.35 + vec3(0.03, 0.035, 0.045)) * k * uD.y, 1.0); }`
    })); drops.position.y = 0.525; glass.add(drops);
    this.wipers = [-0.52, 0.12].map((x) => { const p = new THREE.Group(); p.position.set(x, 0.02, -0.015); const m = new THREE.Mesh(box(0.66, 0.012, 0.01, 0.002), new THREE.MeshBasicMaterial({ color: 0x020203, fog: false })); m.position.x = 0.33; p.add(m); glass.add(p); return p; });
    car.add(glass);
    car.traverse((o) => { o.layers.set(1); o.frustumCulled = false; });
    this.scene.add(car);
  }

  buildMotor() {
    // The origin is on the ground, in the middle of the motorcycle, so it leans around the tires. loadModels adds the model.
    this.motor = new THREE.Group();
    this.dialMotor = textTexture(320, 192, (x, kmh, clock, rain, gear) => {
      x.fillStyle = '#05070a'; x.beginPath(); x.roundRect(0, 0, 320, 192, 22); x.fill();
      const p = Math.min(1, kmh / 200); for (let i = 0; i < 20; i++) { x.fillStyle = i / 20 < p ? (i > 15 ? '#ff5a3c' : '#ff9b45') : '#1d2832'; x.fillRect(20 + i * 14.2, 20, 10, 24); }
      x.fillStyle = '#eef4fa'; x.textAlign = 'center'; x.font = '600 104px system-ui, sans-serif'; x.fillText(Math.round(kmh), 160, 142);
      x.fillStyle = '#8fa3b5'; x.font = '500 24px system-ui, sans-serif'; x.fillText('km/jam', 160, 176); x.textAlign = 'left'; x.fillText(clock, 18, 176); x.textAlign = 'right'; x.fillText(kmh < 1 ? 'N' : gear, 302, 176);
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.165, 0.099), new THREE.MeshBasicMaterial({ map: this.dialMotor, transparent: true, fog: false, color: new THREE.Color(0.8, 0.8, 0.8) })); face.position.set(0, 1.215, -0.49); face.rotation.x = -0.4;
    const pod = new THREE.Mesh(box(0.18, 0.114, 0.03, 0.012), lit({ color: 0x0b0c0e, roughness: 0.6 })); pod.position.z = -0.0165; face.add(pod); this.motor.add(face);
    this.motor.traverse((o) => { o.layers.set(1); o.frustumCulled = false; });
    this.scene.add(this.motor);
  }

  buildRain() {
    const n = 1100, pos = new Float32Array(n * 6), r = mulberry(3);
    for (let i = 0; i < n; i++) { const a = [r(), r(), r()]; pos.set([...a, ...a], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('end', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => i % 2), 1));
    this.uFall = { value: new THREE.Vector4() }; // xyz: how far the rain has moved, w: speed of the player
    this.rainMesh = this.add(g, null);
    this.rainMesh.material = new THREE.ShaderMaterial({
      uniforms: { ...G, uF: this.uFall }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `${ROAD} attribute float end; uniform vec4 uF; varying float vA;
        void main() { vec3 B = vec3(26.0, 9.0, 34.0), p = fract(position + vec3(0.0, uF.y, uF.z) / B) * B; p += vec3(-13.0, -0.5, -36.5);
          p += vec3(cameraPosition.x, 0.0, 0.0) + end * vec3(0.0, 0.25, -uF.w * 0.022); float d = length(p - vec3(cameraPosition.x, 1.0, 0.0));
          vA = uRoad.z * (0.10 + 0.5 * exp(-abs(p.x - cameraPosition.x) * 0.35) * exp(-d * 0.06)) * smoothstep(2.0, 5.0, d);
          gl_Position = projectionMatrix * viewMatrix * vec4(p + bend(p.z), 1.0); }`,
      fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(vec3(0.85, 0.8, 0.78) * vA * 0.5, 1.0); }'
    });
    const lines = new THREE.LineSegments(g, this.rainMesh.material); lines.frustumCulled = false; lines.layers.set(1); lines.renderOrder = 960; this.scene.remove(this.rainMesh); this.scene.add(lines); this.rainMesh = lines;
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, q = LEVELS[this.level], dpr = Math.min(devicePixelRatio || 1, q.dpr, Math.sqrt((q.mp * 1e6) / (w * h)));
    this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); this.post.resize(w * dpr, h * dpr, q);
    this.cam.aspect = w / h; this.cam.fov = w / h > 1.4 ? 56 : 66; this.cam.updateProjectionMatrix();
  }

  put(c, z, ry, me, brake) {
    const o = this.types[c.type]; if (!o || o.count >= 40) return;
    const i = o.count++, { paints } = MODELS[c.type]; COL.setHex(paints[Math.floor(c.tint * paints.length)]);
    o.setMatrixAt(i, matrix([c.x, 0, z], ry)); o.userData.tint.setXYZW(i, COL.r, COL.g, COL.b, brake ? 5 : 1.3);
  }

  /** dt: seconds since the last frame. g: game state. */
  render(g, dt) {
    const me = g.me, t = this.time += dt, S = this.scene, s = wrap(me.s), P2 = Math.PI * 2;
    Object.assign(G.uBend.value, { x: (CURVE[0].w * me.s) % P2, y: (CURVE[1].w * me.s) % P2, z: (HILL[0].w * me.s) % P2, w: (HILL[1].w * me.s) % P2 });
    // No rain in the tunnel
    this.rain = (this.rain ?? 0) + ((inTunnel(me.s) ? 0 : g.rain) - (this.rain ?? 0)) * (1 - Math.exp(-7 * dt)); const rain = this.rain;
    Object.assign(G.uRoad.value, { x: s, y: g.wet, z: rain }); G.uFogD.value.w = t % 3600; this.uRain.value = g.rain;
    const haze = 0.0021 + g.rain * 0.0022; Object.assign(G.uFogA.value, { x: 0.021 + g.rain * 0.008, y: 0.017 + g.rain * 0.006, z: 0.021 + g.rain * 0.005, w: haze }); Object.assign(G.uFogB.value, { x: 0.026, y: 0.022, z: 0.028 });
    for (const r of this.rows) r.update(me.s);
    const n = Math.floor((me.s + 120) / 1600); // the next sign, or the one that is just behind
    if (n !== this.signNo) { this.signNo = n; this.signText.redraw(n); }
    this.sign.position.z = -(n * 1600 + 700 - me.s); if (this.sign.position.z > 120) this.sign.position.z = -(n * 1600 + 2300 - me.s); this.sign.visible = this.sign.position.z > -FAR;

    const ahead = (at) => wrap(at - me.s + 150) - 150, place = (o, d) => { o.position.z = -d; o.visible = d < FAR; };
    for (const o of this.gates) place(o, ahead(o.userData.s)); place(this.bridge, Math.min(...BRIDGES.map(ahead)));
    for (const o of this.tubes) o.visible = inTunnel(me.s - 130) || ahead(TUNNEL[0]) < FAR;

    // Vehicles
    for (const k in this.types) this.types[k].count = 0;
    for (const m of this.texts) m.visible = false;
    const G_ = this.glow, K = this.streak, blinkOn = t % 0.75 < 0.4;
    for (const c of g.cars) {
      if (c.s < -1e5) continue;
      const z = -(c.s - me.s), [x, y] = MODELS[c.type].rear, [fx, fy] = MODELS[c.type].front, l = c.l / 2 - 0.08, brake = c.a < -1.1, p = brake ? 1 : 0.36;
      this.put(c, z, c.move > 0 && c.move < 1 ? -(c.lane - c.from) * 0.09 * Math.sin(c.move * Math.PI) : 0, me, brake);
      for (const d of [-1, 1]) {
        if (z < 0) { G_.add(c.x + d * x, y, z + l + 0.05, brake ? 0.62 : 0.42, 2.6 * p, 0.16 * p, 0.05 * p); K.add(c.x + d * x, y, z + l + 0.1, 0.2, 1.5 * p, 0.09 * p, 0.03 * p); }
        else { G_.add(c.x + d * fx, fy, z - l, 0.6, 1.8, 1.6, 1.25); }
        if (c.blink === d && blinkOn) { G_.add(c.x + d * (x + 0.1), y - 0.05, z + l + 0.08, 0.55, 2.6, 1.0, 0.08); K.add(c.x + d * x, y, z + l + 0.1, 0.2, 1.2, 0.45, 0.03); }
      }
      if (c.type === 'truk') { const m = this.texts[c.id % this.texts.length]; if (!m.visible || z > m.position.z) { m.visible = z < 6; m.position.set(c.x, 2.35, z + 3.44); } }
    }
    for (const c of this.oncoming) {
      c.s -= c.v * dt; const d = c.s - me.s; c.s = me.s - 110 + ((((d + 110) % this.span) + this.span) % this.span);
      const z = -(c.s - me.s), l = TYPES[c.type].l / 2 - 0.08, [fx, fy] = MODELS[c.type].front, [x, y] = MODELS[c.type].rear; if (z < -FAR + 40) continue;
      this.put(c, z, Math.PI, me, false);
      for (const d2 of [-1, 1]) if (z < 0) { G_.add(c.x + d2 * fx, fy, z + l, 0.62, 2.0, 1.75, 1.35); K.add(c.x + d2 * fx, fy, z + l + 0.2, 0.25, 1.1, 0.95, 0.75); } else G_.add(c.x + d2 * x, y, z - l, 0.4, 1, 0.06, 0.02);
    }
    for (const k in this.types) { const o = this.types[k]; o.instanceMatrix.needsUpdate = o.userData.tint.needsUpdate = true; }
    for (let i = Math.ceil((me.s - 110) / GAP); i * GAP < me.s + FAR; i++) if (!noLamp(i * GAP)) for (const x of LAMP_X) G_.add(x, LAMP_Y + 0.1, -(i * GAP - me.s), 0.9, 3.2, 1.55, 0.5);
    G_.flush(); K.flush();

    // Camera and the vehicle of the player
    for (const e of g.events) if (e.k === 'bump' || e.k === 'scrape') this.shake = Math.min(1, this.shake + 0.15 + e.v * 0.03);
    this.shake *= Math.exp(-4 * dt);
    const v = me.v, calm = this.reduced ? 0 : 1, yaw = -Math.atan2(me.vx, Math.max(v, 8)) * 0.9, hum = calm * Math.min(1, v / 50) * 0.0016, j = calm * this.shake * 0.05;
    this.accel = (this.accel || 0) + (((v - (this.lastV ?? v)) / Math.max(dt, 1e-3)) - (this.accel || 0)) * (1 - Math.exp(-4 * dt)); this.lastV = v;
    const bike = g.mode === 'motor', cam = this.cam; this.car.visible = !bike; this.motor.visible = bike;
    if (bike) {
      // The motorcycle leans into a bend and into the player's steering. The rider's head leans less.
      const want = calm * Math.max(-0.42, Math.min(0.42, me.steer * 0.24 * Math.min(1, v / 20) + (curvature(me.s) * v * v) / 9.8));
      this.lean = (this.lean || 0) + (want - (this.lean || 0)) * (1 - Math.exp(-6 * dt)); const a = this.lean, wind = hum * 1.6;
      this.motor.position.set(me.x, 0, -EYE.z); this.motor.rotation.set(0, yaw, -a, 'YXZ');
      cam.position.set(me.x + Math.sin(a) * EYE.y + Math.sin(t * 61) * j + Math.sin(t * 23) * wind, Math.cos(a) * EYE.y + Math.sin(t * 47) * wind + Math.sin(t * 53) * j, 0);
      cam.rotation.set(-0.13 + calm * this.accel * 0.0018, yaw, -a * 0.7);
    } else {
      cam.position.set(me.x + 0.37 + Math.sin(t * 61) * j, 1.24 + Math.sin(t * 47) * hum + Math.sin(t * 53) * j, 0);
      cam.rotation.set(-0.025 + calm * this.accel * 0.0012, yaw, -me.steer * 0.012 * calm);
    }
    this.car.position.set(me.x + 0.37, 1.24, 0); this.car.rotation.y = yaw; this.wheel.rotation.z = -me.steer * 1.5;
    this.head.position.set(me.x, 0.75, -2.4); this.head.target.position.set(me.x - Math.sin(yaw) * 40 - 0.8, -0.2, -42);
    this.dialT = (this.dialT || 0) - dt; if (this.dialT <= 0) { this.dialT = 0.12; (bike ? this.dialMotor : this.dial).redraw(v / KMH, g.clock || '00:00', g.rain > 0.3, me.gear); }

    // Rain
    const F = this.uFall.value; F.y = (F.y + 9 * dt) % 9; F.z = (F.z + v * dt) % 34; F.w = v; this.rainMesh.visible = rain > 0.02;
    const D = this.uDrops.value; D.x = (D.x + dt) % 900; D.y = rain; D.w = Math.min(1, v / 30);
    if (rain > 0.08 || D.z > 0.01) { D.z += dt / 1.6; if (D.z >= 1) D.z = rain > 0.08 ? D.z % 1 : 0; }
    for (const w of this.wipers) w.rotation.z = 1.75 * (0.5 - 0.5 * Math.cos(D.z * P2));

    const r = this.r;
    this.odd = !this.odd;
    if (this.odd) { this.rear.position.set(me.x, 1.3, 0.6); this.rear.rotation.set(0, Math.PI, 0); r.setRenderTarget(this.rearRT); r.render(S, this.rear); }
    this.post.render(S, this.cam, t);
    this.adapt(dt);
  }

  // Lower the resolution when the device is too slow.
  adapt(dt) {
    if (++this.frame < 60 || dt > 0.09) return; // very long frames come from a hidden window, not from a slow device
    this.slow += (dt - this.slow) * 0.015; // average seconds for a frame
    if (this.slow > 0.0195 && this.level > 0) { this.level--; this.slow = 0; this.frame = 0; this.resize(); }
  }
}
const COL = new THREE.Color();
