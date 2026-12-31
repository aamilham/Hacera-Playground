// The pos ronda at night: hut, lamp, props, chicken, palms, and lights. Unit: the width of one tile.
// The materials, the sky, the lamp, the cups, and the fruit come from Poly Haven (see ASSETS.md). The other shapes are built here.
import * as THREE from '../golf/vendor/three.module.min.js';

export { THREE };
const PI = Math.PI;
const rand = ((s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; })(77);

/** Merge shapes into one geometry with a color for each vertex, so all of them need one draw call. Item: [geometry, color, [x, y, z], [rx, ry, rz], scale] */
export function bake(list) {
  const pos = [], nor = [], col = [], uvs = [], c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
  for (const [geo, color, at = [0, 0, 0], turn = [0, 0, 0], size = 1] of list) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    m.compose(new THREE.Vector3(...at), q.setFromEuler(e.set(...turn)), Array.isArray(size) ? s.set(...size) : s.setScalar(size));
    g.applyMatrix4(m);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    const [u, v] = geo.userData.uv || [1, 1], uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uvs.push(uv.getX(i) * u, uv.getY(i) * v);
    c.set(color); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) out.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return out;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 14) => { const g = new THREE.CylinderGeometry(a, b, h, n); g.userData.uv = [Math.max(1, Math.round(b * 2)), Math.max(1, h / 5)]; return g; }; // the picture repeats along the length
const ball = (r, n = 14) => new THREE.SphereGeometry(r, n, Math.round(n * 0.7));
const vivid = () => new THREE.MeshLambertMaterial({ vertexColors: true });

// ---------- Pictures and models from files ----------

const PATH = '/games/mahjong/assets/', loader = new THREE.TextureLoader();
/** Put a picture on a material when it arrives. Until then, and when the download fails, the material keeps its plain color. */
function skin(mat, name, { slot = 'map', color = '#ffffff', model = false } = {}) {
  loader.load(`${PATH}${name}.webp`, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.flipY = !model; if (slot === 'map') { t.colorSpace = THREE.SRGBColorSpace; mat.color.set(color); }
    mat[slot] = t; mat.needsUpdate = true;
  });
  return mat;
}
/** Load a packed model. File: number of vertices, number of indices, size; then positions (int16 x4), normals (int8 x4), uv (uint16 x2), and indices (uint16). */
async function model(name, parent, scale, at = [0, 0, 0], glow = null) {
  const res = await fetch(`${PATH}${name}.bin`).catch(() => null); if (!res?.ok) return; // the game works without this thing
  const b = await res.arrayBuffer(), [nv, ni] = new Uint32Array(b, 0, 2), [size] = new Float32Array(b, 8, 1), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(b, 12, nv * 4), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, 12 + nv * 8, nv * 4), 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(b, 12 + nv * 12, nv * 2), 2, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, 12 + nv * 16, ni), 1));
  const m = new THREE.Mesh(g, skin(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), name, { model: true })); m.scale.setScalar(size * scale); m.position.set(...at); m.castShadow = m.receiveShadow = !glow; if (glow) m.material.emissive.set(glow); parent.add(m);
}

// A soft white dot. Raw data, because a transparent canvas gives colored noise in Safari.
function glowTexture(n = 64) {
  const data = new Uint8Array(n * n * 4).fill(255);
  for (let i = 0; i < n * n; i++) { const d = Math.min(1, Math.hypot((i % n) + 0.5 - n / 2, Math.floor(i / n) + 0.5 - n / 2) / (n / 2)); data[i * 4 + 3] = 255 * (d < 0.25 ? 1 - d * 2 : (0.5 * (1 - d)) / 0.75); }
  const t = new THREE.DataTexture(data, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// Bamboo pole with rings
function pole(len, r, color, at, turn) {
  const list = [[cyl(r, r, len, 10), color, at, turn]], dir = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...(turn || [0, 0, 0])));
  for (let k = -len / 2 + 2; k < len / 2; k += 3.4) list.push([cyl(r * 1.14, r * 1.14, 0.18, 10), '#95834f', [at[0] + dir.x * k, at[1] + dir.y * k, at[2] + dir.z * k], turn]);
  return list;
}

function palm(x, z, h, lean, tone) {
  const top = [x + lean * 3.2, -14 + h, z], curve = new THREE.CatmullRomCurve3([[x, -16], [x + lean * 0.3, -14 + h * 0.4], [x + lean * 1.5, -14 + h * 0.75], top].map(([a, b]) => new THREE.Vector3(a, b, z)));
  const list = [[new THREE.TubeGeometry(curve, 14, 0.42, 6), tone[0]]];
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * PI * 2 + rand();
    const g = new THREE.PlaneGeometry(1.5, 9, 1, 5), p = g.attributes.position; // a leaf that hangs down
    for (let i = 0; i < p.count; i++) { const v = (p.getY(i) + 4.5) / 9; p.setXYZ(i, p.getX(i) * (1 - v * 0.75), 1.3 * v - 5.4 * v * v, v * 7.6); }
    g.computeVertexNormals(); list.push([g, tone[1], top, [0, a, 0]]);
  }
  for (const [dx, dz] of [[0.6, 0.3], [-0.5, 0.5], [0.1, -0.6]]) list.push([ball(0.55, 8), '#2c3a16', [top[0] + dx, top[1] - 0.6, top[2] + dz]]);
  return list;
}

// ---------- Chicken ----------

export class Chicken {
  constructor(parent) {
    const mat = vivid();
    this.root = new THREE.Group(); this.root.scale.setScalar(1.05); parent.add(this.root);
    const mesh = (list, at) => { const m = new THREE.Mesh(bake(list), mat); m.castShadow = true; if (at) m.position.set(...at); return m; };
    this.body = mesh([
      [ball(1, 18), '#f4e3c0', [0, 0, 0], [0, 0, 0], [0.86, 0.84, 1.15]], [ball(0.6, 12), '#c96a2c', [0, 0.18, -0.72], [0.5, 0, 0], [0.7, 0.8, 1]],
      ...[-0.45, -0.15, 0.15, 0.45].map((a) => [cyl(0.02, 0.3, 1.5, 6), a > 0 ? '#2f6b4a' : '#8c2f1e', [a * 0.8, 0.85, -1.25], [-0.75, 0, -a * 1.1], [1, 1, 0.35]])
    ]);
    this.wings = [-1, 1].map((k) => { const w = mesh([[ball(0.72, 12), '#c96a2c', [0, -0.35, -0.1], [0.25, 0, 0], [0.22, 0.75, 1.05]]], [k * 0.82, 0.25, 0]); this.body.add(w); return w; });
    this.head = mesh([
      [cyl(0.3, 0.52, 1.1, 12), '#e9a94a', [0, 0.35, 0.05]], [ball(0.45, 14), '#f4d9a0', [0, 1, 0.1]], [cyl(0, 0.17, 0.45, 8), '#f08a1c', [0, 0.95, 0.66], [PI / 2, 0, 0]],
      ...[-0.22, 0, 0.22].map((z, i) => [ball(0.19, 8), '#e02b2b', [0, 1.45 + (i === 1 ? 0.1 : 0), z + 0.08], [0, 0, 0], [0.5, 1.2, 1]]), [ball(0.15, 8), '#e02b2b', [0, 0.66, 0.52], [0, 0, 0], [0.7, 1.4, 0.7]]
    ], [0, 0.42, 0.72]);
    const eyes = [-1, 1].flatMap((k) => [[ball(0.1, 8), '#1a1410', [k * 0.36, 1.1, 0.32]]]);
    this.open = mesh(eyes); this.closed = mesh([-1, 1].map((k) => [box(0.05, 0.045, 0.24), '#5b4326', [k * 0.41, 1.06, 0.3]])); this.head.add(this.open, this.closed);
    this.legs = [-1, 1].map((k) => { const l = mesh([[cyl(0.07, 0.07, 0.85, 6), '#f08a1c', [0, -0.42, 0]], [box(0.34, 0.07, 0.5), '#f08a1c', [0, -0.84, 0.14]]], [k * 0.34, -0.62, 0]); this.body.add(l); return l; });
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

// ---------- The hut ----------

export class Hut {
  constructor(scene) {
    this.scene = scene; this.time = 0; this.table = {};
    const glow = glowTexture(), add = (o, parent = scene) => { parent.add(o); return o; };
    const lit = (list, o = {}) => { const m = new THREE.Mesh(bake(list), vivid()); if (o.skin) skin(m.material, o.skin); m.castShadow = o.cast ?? false; m.receiveShadow = o.receive ?? true; return m; };

    // Night: trees, stars, and the lights of a village far away. The picture covers 160 degrees, and the rest is dark.
    const rad = PI / 180, sky = add(new THREE.Mesh(new THREE.SphereGeometry(320, 40, 20, 190 * rad, 160 * rad, 40 * rad, 85 * rad), skin(new THREE.MeshBasicMaterial({ color: '#05070f', side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }), 'sky', { color: '#6f7fae' }))); sky.scale.x = -1; sky.renderOrder = -1; sky.position.y = -52; // the hut stands on a hill, so the horizon is low

    // Dark palms behind the hut
    add(lit([...palm(-24, -34, 40, 1.2, ['#1c1a16', '#16301f']), ...palm(27, -40, 46, -1.4, ['#1c1a16', '#132b1d']), ...palm(-52, -60, 48, 0.8, ['#141512', '#0f231a']), ...palm(50, -62, 44, -0.6, ['#141512', '#0f231a'])], { receive: false }));

    // Rail, kentongan, and sarongs. They move with the size of the table (see fit).
    this.rail = add(new THREE.Group());
    const wood = '#ecdcae';
    this.rail.add(lit([
      ...pole(96, 0.42, wood, [0, 0, 0], [0, 0, PI / 2]), ...pole(96, 0.34, '#d2bf8c', [0, -3.2, 0], [0, 0, PI / 2]),
      ...Array.from({ length: 33 }, (_, i) => [cyl(0.2, 0.2, 6, 7), '#c4b07c', [(i - 16) * 3, -3.2, 0]])
    ], { cast: true, skin: 'bamboo' }));
    const floor = new THREE.PlaneGeometry(120, 100); floor.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 5; });
    const ground = add(new THREE.Mesh(floor, skin(new THREE.MeshLambertMaterial({ color: '#3a2817' }), 'floor', { color: '#8a7a68' })), this.rail); ground.rotation.x = -PI / 2; ground.position.set(0, -6.3, 46); ground.receiveShadow = true;
    this.cloths = [[-6.2, 'sarong2', 3.6], [6.6, 'sarong1', 3.2]].map(([x, name, w]) => {
      const g = new THREE.PlaneGeometry(w, 7.4, 8, 12), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 3.7, fold = Math.sin(p.getX(i) * 3.4 + 1) * 0.14; p.setXYZ(i, p.getX(i), v < 2.6 ? 0.5 - (2.6 - v) : 0.5 - (v - 2.6), (v < 2.6 ? 0.52 : -0.52) + fold); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, skin(new THREE.MeshLambertMaterial({ color: '#5a2432', side: THREE.DoubleSide }), name)); m.position.x = x; m.castShadow = true; this.rail.add(m); return m;
    });

    // Posts, roof, and the kentongan
    this.posts = add(new THREE.Group());
    this.sides = [-1, 1].map((k) => { const m = lit([...pole(48, 0.8, '#e2d09c', [0, 12, 0]), ...pole(30, 0.4, '#c4b07c', [0, 30, 14], [PI / 2, 0, 0])], { skin: 'bamboo' }); m.userData.k = k; this.posts.add(m); return m; });
    this.kentongan = new THREE.Group();
    this.kentongan.add(lit([[cyl(0.95, 0.95, 5, 16), '#d99a62', [0, -3.4, 0]], [cyl(1.02, 1.02, 0.4, 16), '#8a5a34', [0, -1.1, 0]], [cyl(1.02, 1.02, 0.4, 16), '#8a5a34', [0, -5.7, 0]], [box(0.34, 3.6, 0.3), '#24140a', [0, -3.4, 0.87]], [cyl(0.05, 0.05, 1.2, 5), '#d8c9a0', [0, -0.4, 0]], [cyl(0.16, 0.16, 3.6, 8), '#d7a45a', [1.5, -3.2, 0.3], [0, 0, 0.25]], [ball(0.34, 8), '#d7a45a', [1.93, -1.5, 0.3]]], { skin: 'bamboo' }));
    this.posts.add(this.kentongan);
    const roof = new THREE.PlaneGeometry(110, 60, 220, 1), rp = roof.attributes.position; for (let i = 0; i < rp.count; i++) rp.setZ(i, Math.sin(rp.getX(i) * 2.2) * 0.45);
    roof.computeVertexNormals(); roof.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 3 : 6); }); this.roof = add(new THREE.Mesh(roof, skin(new THREE.MeshLambertMaterial({ color: '#5a636b', side: THREE.DoubleSide }), 'roof', { color: '#c9b8ad' }))); this.roof.rotation.x = PI / 2 + 0.12; this.roof.position.set(0, 37, 0);

    // Lamp
    this.lamp = add(new THREE.Group()); this.lamp.position.set(0, 37, -3);
    const cable = lit([[cyl(0.09, 0.09, 18, 6), '#15110d', [0, 24, 0]]], { receive: false });
    this.bulb = new THREE.Mesh(ball(0.85, 14), new THREE.MeshBasicMaterial({ color: '#fff0c2', fog: false })); this.bulb.position.y = 0.35;
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ffb45e', transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.halo.scale.setScalar(17);
    this.hang = new THREE.Group(); this.hang.position.y = -20.5; this.hang.add(cable, this.bulb, this.halo); model('lamp', this.hang, 11, [0, 14.1, 0], '#5a3a1a'); this.lamp.add(this.hang);
    this.light = add(new THREE.SpotLight('#ffd3a0', 2.5, 0, 0.78, 0.55, 0)); this.light.castShadow = true; this.light.shadow.bias = -0.0006; this.light.shadow.normalBias = 0.03; this.light.shadow.radius = 4; scene.add(this.light.target);
    add(new THREE.HemisphereLight('#8fa6d8', '#6a4a30', 1.15));
    const fill = add(new THREE.DirectionalLight('#ffe2bd', 0.75)); fill.position.set(-8, 26, 22);

    // Things on the table: coffee, the kerupuk tin, and a plate with bananas
    const coffee = [[cyl(0.93, 0.93, 0.04, 20), '#1c0d06', [0, 1.2, 0]]];
    this.props = add(new THREE.Group());
    this.set = [
      lit(coffee, { cast: true }), lit(coffee, { cast: true }),
      lit([[cyl(1.9, 1.9, 3.6, 24), '#d8332b', [0, 1.8, 0]], [cyl(1.93, 1.93, 0.9, 24), '#ffd23f', [0, 1.7, 0]], [cyl(2, 2, 0.4, 24), '#c9ced2', [0, 3.7, 0]], [cyl(0.4, 0.4, 0.4, 10), '#c9ced2', [0, 4.05, 0]], ...[0, 1, 2, 3, 4].map((i) => [ball(0.42, 9), ['#ffe9c9', '#ffb3c4', '#fff2dc'][i % 3], [Math.sin(i * 1.26) * 0.9 + 3, 0.2, Math.cos(i * 1.26) * 0.9 + 0.5], [0, i, 0], [1, 0.35, 1]])], { cast: true }),
      new THREE.Group()
    ];
    for (const c of this.set.slice(0, 2)) model('cup', c, 22); model('plate', this.set[3], 15); model('banana', this.set[3], 15);
    this.props.add(...this.set);
    this.steam = this.set.slice(0, 2).map((s) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#dfe6f2', transparent: true, opacity: 0.12, depthWrite: false })); m.scale.set(1.6, 3.2, 1); m.position.y = 3; s.add(m); return m; });

    this.chicken = new Chicken(scene);

    // Fireflies
    const f = new THREE.BufferGeometry(), n = 34; f.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, () => rand()), 3));
    this.flies = add(new THREE.Points(f, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uBox: { value: new THREE.Vector4() }, uPx: { value: 1 } },
      vertexShader: 'uniform float uT, uPx; uniform vec4 uBox; varying float a; void main() { vec3 s = position; vec3 p = vec3((s.x - 0.5) * 2.0 * uBox.x + sin(uT * 0.35 + s.y * 40.0) * 3.0, uBox.y + s.y * 13.0 + sin(uT * 0.6 + s.x * 50.0) * 1.2, uBox.z - s.z * 14.0 + cos(uT * 0.3 + s.x * 30.0) * 2.0); a = pow(0.5 + 0.5 * sin(uT * (1.0 + s.z) + s.x * 60.0), 3.0); vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * 420.0 / -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float a; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float k = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * (k * k * 0.7 + smoothstep(0.3, 0.1, d)) * a, 1.0); }' }))); this.flies.frustumCulled = false;
  }

  /** Size of the table: half width X, near edge Z1, and far edge Z0 (negative) */
  fit(X, Z0, Z1, wide) {
    const x = X + 0.8, z0 = Z0 - (wide ? 3.4 : 2.7), z1 = Z1 + 6;
    // A wooden table with a cloth on it. The pictures repeat in table units, so they keep their size.
    const part = (k, geo, mat, y, z, size) => { const old = this.table[k], { position: p, uv } = geo.attributes; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / size, p.getX(i) / size); old?.geometry.dispose(); const m = old || add(new THREE.Mesh(geo, mat())); m.geometry = geo; m.position.set(0, y, z); m.receiveShadow = true; this.table[k] = m; };
    const add = (m) => { this.scene.add(m); return m; }, sheet = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-PI / 2), mid = (Z0 + Z1) / 2 - 0.02, w = x * 2 - 0.9, d = Z1 - Z0 + 0.75;
    part('wood', box(x * 2, 0.8, z1 - z0), () => skin(skin(new THREE.MeshStandardMaterial({ color: '#5d3b20', roughness: 0.7 }), 'wood', { color: '#e8cdb8' }), 'wood_n', { slot: 'normalMap' }), -0.4, (z0 + z1) / 2, 13);
    part('edge', sheet(w, d), () => new THREE.MeshStandardMaterial({ color: '#c9984a', roughness: 0.8 }), 0.008, mid, 1);
    part('cloth', sheet(w - 0.26, d - 0.26), () => skin(new THREE.MeshStandardMaterial({ color: '#5a1f30', roughness: 0.85 }), 'fabric_n', { slot: 'normalMap' }), 0.016, mid, 12); this.table.cloth.material.normalScale.setScalar(3);

    const back = z0 - 0.8, up = wide ? 0.7 : 0; this.rail.position.set(0, up, back);
    this.cloths[0].position.x = -x * (wide ? 0.82 : 0.66); this.cloths[1].position.x = x * (wide ? 0.84 : 0.7);
    this.posts.position.z = back + 0.6; this.sides.forEach((s) => { s.position.x = s.userData.k * (x + 2); }); this.kentongan.position.set(x + (wide ? 0.4 : -0.6), 13, 1.2);
    const pz = Z0 - (wide ? 1.8 : 1.35), at = wide ? [[-X * 0.62, pz], [X * 0.38, pz - 0.4], [X * 0.66, pz], [-X * 0.36, pz]] : [[-X * 0.7, pz], [X * 0.42, pz], [X * 0.8, pz], [-X * 0.36, pz]];
    this.set.forEach((s, i) => { s.position.set(at[i][0], 0, at[i][1]); s.scale.setScalar(wide ? 0.66 : 0.56); }); this.set[1].rotation.y = 2; this.set[2].rotation.y = wide ? 0 : PI * 0.9;
    this.chicken.home.set(X * (wide ? 0.08 : 0.04), up + 0.4, back); this.chicken.homeTurn = 0.35; if (this.chicken.mode === 'sleep') this.chicken.rest();
    this.flies.material.uniforms.uBox.value.set(X * 2.2, -3, z0 - 1, 0);
    const L = this.light, r = Math.hypot(X + 3, (Z1 - Z0) / 2 + 3); this.aim = new THREE.Vector3(0, 0, (Z0 + Z1) / 2); L.angle = Math.atan2(r + 3, 33); L.target.position.copy(this.aim); L.target.updateMatrixWorld(); L.shadow.camera.near = 8; L.shadow.camera.far = 70;
  }

  update(dt, still, px, eye) {
    this.roof.visible = this.lamp.visible = eye.y < 32; // the camera of the game looks from above
    this.time += dt; const t = this.time, a = still ? 0 : Math.sin(t * 0.8) * 0.05, b = still ? 0 : Math.cos(t * 0.63) * 0.035;
    this.lamp.rotation.set(b, 0, a);
    const flick = 1 + (still ? 0 : Math.sin(t * 11) * 0.008 + Math.sin(t * 5.3) * 0.012);
    this.light.position.set(this.aim.x + Math.sin(a) * 34 + 2, 33, this.aim.z - 7 + Math.sin(b) * 34); this.light.intensity = 2.5 * flick * (this.flash || 1);
    if (!still) { this.steam.forEach((s, i) => { s.position.y = 2.9 + Math.sin(t * 0.9 + i) * 0.3; s.material.opacity = 0.1 + 0.05 * Math.sin(t * 0.7 + i * 2); }); this.cloths.forEach((c, i) => { c.rotation.x = Math.sin(t * 0.9 + i * 2) * 0.03; }); this.flies.material.uniforms.uT.value = t; }
    this.kentongan.rotation.z = this.knock > 0 ? Math.sin(t * 40) * 0.12 * this.knock : 0; if (this.knock > 0) this.knock -= dt * 1.2;
    this.flies.material.uniforms.uPx.value = px;
    this.chicken.update(dt, t);
  }
}
