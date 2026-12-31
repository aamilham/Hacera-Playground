// The pos ronda at night: hut, lamp, props, chicken, palms, and lights. All shapes are built here. Unit: the width of one tile.
import * as THREE from '../golf/vendor/three.module.min.js';

export { THREE };
const PI = Math.PI;
const rand = ((s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; })(77);

/** Merge shapes into one geometry with a color for each vertex, so all of them need one draw call. Item: [geometry, color, [x, y, z], [rx, ry, rz], scale] */
export function bake(list) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
  for (const [geo, color, at = [0, 0, 0], turn = [0, 0, 0], size = 1] of list) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    m.compose(new THREE.Vector3(...at), q.setFromEuler(e.set(...turn)), Array.isArray(size) ? s.set(...size) : s.setScalar(size));
    g.applyMatrix4(m);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    c.set(color); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) out.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  return out;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, n = 14) => new THREE.SphereGeometry(r, n, Math.round(n * 0.7));
const lathe = (pts, n = 20) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const vivid = () => new THREE.MeshLambertMaterial({ vertexColors: true });

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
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
  for (let k = -len / 2 + 2; k < len / 2; k += 3.4) list.push([cyl(r * 1.14, r * 1.14, 0.18, 10), '#6d5a24', [at[0] + dir.x * k, at[1] + dir.y * k, at[2] + dir.z * k], turn]);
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
    this.scene = scene; this.time = 0;
    const glow = glowTexture(), add = (o, parent = scene) => { parent.add(o); return o; };
    const lit = (list, o = {}) => { const m = new THREE.Mesh(bake(list), vivid()); m.castShadow = o.cast ?? false; m.receiveShadow = o.receive ?? true; return m; };

    // Night: a dome with a gradient, the moon, and stars
    add(new THREE.Mesh(new THREE.SphereGeometry(320, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 v; void main() { v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 v; float h(vec3 p) { return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.7))) * 43758.5); }
        void main() { vec3 d = normalize(v); float y = d.y; vec3 c = mix(vec3(0.014, 0.024, 0.062), vec3(0.003, 0.006, 0.024), smoothstep(0.0, 0.55, y)); c = mix(c, vec3(0.048, 0.034, 0.052), exp(-abs(y) * 8.0) * 0.8); c = mix(c, vec3(0.003, 0.007, 0.010), smoothstep(0.02, -0.22, y));
          vec3 g = d * 90.0; float s = h(g); c += step(0.994, s) * smoothstep(0.34, 0.05, length(fract(g) - 0.5)) * smoothstep(0.03, 0.25, y) * vec3(0.55, 0.6, 0.7) * fract(s * 7919.0); vec3 m = normalize(vec3(-0.20, 0.33, -0.92)); float k = dot(d, m); c += vec3(0.95, 0.88, 0.7) * smoothstep(0.9988, 0.9991, k) + vec3(0.10, 0.10, 0.14) * pow(max(k, 0.0), 90.0);
          gl_FragColor = vec4(c, 1.0); #include <colorspace_fragment>
        }`.replace('#include', '\n#include') })));

    // Village lights in the valley. They are low, so the camera of the game sees them behind the table.
    const pts = [], cols = [], c = new THREE.Color();
    for (let i = 0; i < 190; i++) { const a = (rand() - 0.5) * 2.4, r = 70 + rand() * 120, far = i % 3 === 0; pts.push(...(far ? [(rand() - 0.5) * 190, -14 + rand() ** 2 * 17, -76 - rand() * 10] : [Math.sin(a) * r, -26 - r * 0.32 + rand() * 6, -Math.cos(a) * r])); c.set(['#ffb45a', '#ffd28a', '#ff8d4a', '#cfe4ff'][Math.floor(rand() * 4)]).multiplyScalar(0.5 + rand()); cols.push(c.r, c.g, c.b); }
    const village = new THREE.BufferGeometry(); village.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); village.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    add(new THREE.Points(village, new THREE.PointsMaterial({ size: 2.6, map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));

    // Dark hills, palms, and bushes behind the hut
    this.far = add(lit([
      ...[[-60, -48, 60], [10, -52, 74], [72, -48, 56]].map(([x, y, r]) => [ball(r, 18), '#0c1a18', [x, y - r * 0.55, -150]]),
      ...palm(-24, -34, 40, 1.2, ['#1c1a16', '#16301f']), ...palm(27, -40, 46, -1.4, ['#1c1a16', '#132b1d']), ...palm(-52, -60, 48, 0.8, ['#141512', '#0f231a']), ...palm(50, -62, 44, -0.6, ['#141512', '#0f231a']), ...palm(6, -74, 40, 0.7, ['#141512', '#0f231a']),
      ...Array.from({ length: 26 }, (_, i) => [ball(2.4 + rand() * 2.4, 8), ['#10251a', '#14301e', '#0d1f18'][i % 3], [(i - 13) * 5 + rand() * 3, -12 + rand() * 2, -24 - rand() * 10]])
    ], { receive: false }));

    // Rail, kentongan, and sarongs. They move with the size of the table (see fit).
    this.rail = add(new THREE.Group());
    const wood = '#b08a3e';
    this.rail.add(lit([
      ...pole(96, 0.42, wood, [0, 0, 0], [0, 0, PI / 2]), ...pole(96, 0.34, '#94722f', [0, -3.2, 0], [0, 0, PI / 2]),
      ...Array.from({ length: 33 }, (_, i) => [cyl(0.2, 0.2, 6, 7), '#8a6a2c', [(i - 16) * 3, -3.2, 0]]), [box(120, 0.7, 100), '#3a2817', [0, -6.6, 46]]
    ], { cast: true }));
    const batik = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#7a2434'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#e4b768'; g.lineWidth = 5;
      for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { const cx = x * 64 + (y % 2) * 32, cy = y * 64; for (let k = 0; k < 4; k++) { g.save(); g.translate(cx, cy); g.rotate((k * PI) / 2 + PI / 4); g.beginPath(); g.ellipse(17, 0, 13, 7, 0, 0, 7); g.stroke(); g.restore(); } }
    });
    const checks = canvasTexture(256, 256, (g) => { g.fillStyle = '#1f5c4a'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? 'rgba(240, 220, 160, 0.55)' : 'rgba(10, 30, 60, 0.5)'; g.fillRect(i * 32, 0, i % 2 ? 7 : 16, 256); g.fillRect(0, i * 32, 256, i % 2 ? 7 : 16); } });
    this.cloths = [[-6.2, batik, 3.6], [6.6, checks, 3.2]].map(([x, map, w]) => {
      const g = new THREE.PlaneGeometry(w, 7.4, 8, 12), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 3.7, fold = Math.sin(p.getX(i) * 3.4 + 1) * 0.14; p.setXYZ(i, p.getX(i), v < 2.6 ? 0.5 - (2.6 - v) : 0.5 - (v - 2.6), (v < 2.6 ? 0.52 : -0.52) + fold); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide })); m.position.x = x; m.castShadow = true; this.rail.add(m); return m;
    });

    // Posts, roof, and the kentongan
    this.posts = add(new THREE.Group());
    this.sides = [-1, 1].map((k) => { const m = lit([...pole(48, 0.8, '#a07c38', [0, 12, 0]), ...pole(30, 0.4, '#8a6a2c', [0, 30, 14], [PI / 2, 0, 0])], { cast: false }); m.userData.k = k; this.posts.add(m); return m; });
    this.kentongan = new THREE.Group();
    this.kentongan.add(lit([[cyl(0.95, 0.95, 5, 16), '#a8622a', [0, -3.4, 0]], [cyl(1.02, 1.02, 0.4, 16), '#6e3c16', [0, -1.1, 0]], [cyl(1.02, 1.02, 0.4, 16), '#6e3c16', [0, -5.7, 0]], [box(0.34, 3.6, 0.3), '#1a0d05', [0, -3.4, 0.87]], [cyl(0.05, 0.05, 1.2, 5), '#d8c9a0', [0, -0.4, 0]], [cyl(0.16, 0.16, 3.6, 8), '#d7a45a', [1.5, -3.2, 0.3], [0, 0, 0.25]], [ball(0.34, 8), '#d7a45a', [1.93, -1.5, 0.3]]]));
    this.posts.add(this.kentongan);
    const roof = new THREE.PlaneGeometry(110, 60, 220, 1), rp = roof.attributes.position; for (let i = 0; i < rp.count; i++) rp.setZ(i, Math.sin(rp.getX(i) * 2.2) * 0.45);
    roof.computeVertexNormals(); this.roof = add(new THREE.Mesh(roof, new THREE.MeshLambertMaterial({ color: '#5a636b', side: THREE.DoubleSide }))); this.roof.rotation.x = PI / 2 + 0.12; this.roof.position.set(0, 37, 0);

    // Lamp
    this.lamp = add(new THREE.Group()); this.lamp.position.set(0, 37, -3);
    const shade = lit([[lathe([[0.4, 1.9], [0.6, 1.7], [2.9, 0.1], [3, 0]], 24), '#2f6e5c'], [cyl(0.09, 0.09, 20, 6), '#15110d', [0, 11.8, 0]], [cyl(0.42, 0.42, 0.7, 10), '#c9a24a', [0, 1.9, 0]]], { receive: false }); shade.material.side = THREE.DoubleSide; shade.material.emissive.set('#3a1c06');
    this.bulb = new THREE.Mesh(ball(0.85, 14), new THREE.MeshBasicMaterial({ color: '#fff0c2', fog: false })); this.bulb.position.y = 0.35;
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ffb45e', transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.halo.scale.setScalar(17);
    this.hang = new THREE.Group(); this.hang.position.y = -20.5; this.hang.add(shade, this.bulb, this.halo); this.lamp.add(this.hang);
    this.light = add(new THREE.SpotLight('#ffd3a0', 2.5, 0, 0.78, 0.55, 0)); this.light.castShadow = true; this.light.shadow.bias = -0.0006; this.light.shadow.normalBias = 0.03; this.light.shadow.radius = 4; scene.add(this.light.target);
    add(new THREE.HemisphereLight('#8fa6d8', '#6a4a30', 1.15));
    const fill = add(new THREE.DirectionalLight('#ffe2bd', 0.75)); fill.position.set(-8, 26, 22);

    // Things on the table: coffee, the kerupuk tin, and a plate with peanuts
    const coffee = [[cyl(1.02, 0.86, 2.5, 20), '#3a1f10', [0, 1.3, 0]], [cyl(0.96, 0.96, 0.06, 20), '#1c0d06', [0, 2.56, 0]], [new THREE.TorusGeometry(1.03, 0.07, 6, 24), '#e8f0f2', [0, 2.8, 0], [PI / 2, 0, 0]], [new THREE.TorusGeometry(0.6, 0.13, 6, 16), '#d9e4e8', [1.25, 1.5, 0]], [cyl(1.75, 1.45, 0.22, 24), '#f3efe4', [0, 0.11, 0]]];
    this.props = add(new THREE.Group());
    this.set = [
      lit(coffee, { cast: true }), lit(coffee, { cast: true }),
      lit([[cyl(1.9, 1.9, 3.6, 24), '#d8332b', [0, 1.8, 0]], [cyl(1.93, 1.93, 0.9, 24), '#ffd23f', [0, 1.7, 0]], [cyl(2, 2, 0.4, 24), '#c9ced2', [0, 3.7, 0]], [cyl(0.4, 0.4, 0.4, 10), '#c9ced2', [0, 4.05, 0]], ...[0, 1, 2, 3, 4].map((i) => [ball(0.42, 9), ['#ffe9c9', '#ffb3c4', '#fff2dc'][i % 3], [Math.sin(i * 1.26) * 0.9 + 3, 0.2, Math.cos(i * 1.26) * 0.9 + 0.5], [0, i, 0], [1, 0.35, 1]])], { cast: true }),
      lit([[cyl(1.7, 1.2, 0.3, 24), '#e7ecef', [0, 0.16, 0]], ...Array.from({ length: 16 }, (_, i) => [ball(0.3, 7), i % 2 ? '#c98a4b' : '#b57439', [(rand() - 0.5) * 1.9, 0.42 + rand() * 0.2, (rand() - 0.5) * 1.9], [rand() * 3, rand() * 3, 0], [1, 0.75, 1.5]])], { cast: true })
    ];
    this.props.add(...this.set);
    this.steam = this.set.slice(0, 2).map((s) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#dfe6f2', transparent: true, opacity: 0.12, depthWrite: false })); m.scale.set(1.6, 3.2, 1); m.position.y = 4.2; s.add(m); return m; });

    this.chicken = new Chicken(scene);

    // Fireflies
    const f = new THREE.BufferGeometry(), n = 34; f.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, () => rand()), 3));
    this.flies = add(new THREE.Points(f, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uBox: { value: new THREE.Vector4() }, uPx: { value: 1 } },
      vertexShader: 'uniform float uT, uPx; uniform vec4 uBox; varying float a; void main() { vec3 s = position; vec3 p = vec3((s.x - 0.5) * 2.0 * uBox.x + sin(uT * 0.35 + s.y * 40.0) * 3.0, uBox.y + s.y * 13.0 + sin(uT * 0.6 + s.x * 50.0) * 1.2, uBox.z - s.z * 14.0 + cos(uT * 0.3 + s.x * 30.0) * 2.0); a = pow(0.5 + 0.5 * sin(uT * (1.0 + s.z) + s.x * 60.0), 3.0); vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * 420.0 / -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float a; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float k = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * (k * k * 0.7 + smoothstep(0.3, 0.1, d)) * a, 1.0); }' }))); this.flies.frustumCulled = false;
  }

  /** Size of the table: half width X, near edge Z1, and far edge Z0 (negative) */
  fit(X, Z0, Z1, wide) {
    this.table?.geometry.dispose(); this.table?.material.map.dispose(); this.table?.material.dispose(); this.table?.removeFromParent();
    const x = X + 0.8, z0 = Z0 - (wide ? 3.4 : 2.7), z1 = Z1 + 6, w = x * 2, d = z1 - z0, k = 1024 / Math.max(w, d);
    // Planks with a woven mat on top
    const map = canvasTexture(Math.round(w * k), Math.round(d * k), (g, W, H) => {
      const n = Math.round(w / 2.4); for (let i = 0; i < n; i++) { g.fillStyle = ['#5d3b20', '#6a4425', '#573619', '#63401f'][i % 4]; g.fillRect((i * W) / n, 0, W / n + 1, H); g.fillStyle = 'rgba(20, 8, 0, 0.55)'; g.fillRect((i * W) / n, 0, 2, H); }
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? '25, 10, 0' : '190, 130, 70'}, ${0.05 + rand() * 0.07})`; g.fillRect(rand() * W, rand() * H, 1 + rand() * 2, 30 + rand() * 160); }
      const m = 0.45 * k, y0 = (Z0 - 0.4 - z0) * k, h = (Z1 + 0.35 - z0) * k - y0; // the cloth
      g.fillStyle = '#e4b768'; g.fillRect(m, y0, W - 2 * m, h); g.fillStyle = '#4d1a2b'; g.fillRect(m + 5, y0 + 5, W - 2 * m - 10, h - 10); g.fillStyle = '#5c2234'; g.fillRect(m + 14, y0 + 14, W - 2 * m - 28, h - 28);
      g.strokeStyle = 'rgba(240, 190, 110, 0.12)'; g.lineWidth = 2; const q = 1.5 * k;
      for (let r = 0; r * q < h; r++) for (let c = 0; c * q < W; c++) { const cx = m + 14 + (c + (r % 2) / 2) * q, cy = y0 + 14 + r * q; if (cx < W - m - 20 && cy < y0 + h - 20) for (let a = 0; a < 4; a++) { g.save(); g.translate(cx, cy); g.rotate((a * PI) / 2 + PI / 4); g.beginPath(); g.ellipse(q * 0.24, 0, q * 0.19, q * 0.1, 0, 0, 7); g.stroke(); g.restore(); } }
    });
    this.table = new THREE.Mesh(box(w, 0.8, d), new THREE.MeshStandardMaterial({ map, roughness: 0.72 })); this.table.position.set(0, -0.4, (z0 + z1) / 2); this.table.receiveShadow = true; this.scene.add(this.table);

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
    if (!still) { this.steam.forEach((s, i) => { s.position.y = 4 + Math.sin(t * 0.9 + i) * 0.3; s.material.opacity = 0.1 + 0.05 * Math.sin(t * 0.7 + i * 2); }); this.cloths.forEach((c, i) => { c.rotation.x = Math.sin(t * 0.9 + i * 2) * 0.03; }); this.flies.material.uniforms.uT.value = t; }
    this.kentongan.rotation.z = this.knock > 0 ? Math.sin(t * 40) * 0.12 * this.knock : 0; if (this.knock > 0) this.knock -= dt * 1.2;
    this.flies.material.uniforms.uPx.value = px;
    this.chicken.update(dt, t);
  }
}
