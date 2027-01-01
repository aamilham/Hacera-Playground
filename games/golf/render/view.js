// The 3D view: renderer, world loading, camera, replay playback, aim display, and quality levels.
import { THREE, G, fxMat, mat, mulberry, noiseTexture } from './gl.js';
import * as geo from './geo.js';
import * as fx from './fx.js';
import { Post, makeSky } from './post.js';
import { CourseView, cardBomb, cardWall, floorMat, ghostMat, icePatch, pullLine } from './course.js';
import { BallView, COLORS } from './balls.js';
import { AREA, DT, R, SLOW_RATE, compile, decodePath, isOn, navPath, pathAt, pose, previewShot } from '../engine.js';

export const QUALITY = {
  high: { dpr: 2, msaa: 4, shadow: 2048, bloomLevels: 6, rays: true, particles: 1 },
  medium: { dpr: 1.5, msaa: 4, shadow: 1024, bloomLevels: 5, rays: true, particles: 0.6 },
  low: { dpr: 1, msaa: 0, shadow: 1024, bloomLevels: 4, rays: false, particles: 0.35 }
};
const LEVELS = ['low', 'medium', 'high'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (u) => u * u * (3 - 2 * u);
const HIGH = 1; // pitch of the shared camera, 57 degrees
const AHEAD = 4; // seconds of movement that the see-through copies show
// Three.js keeps the last map of its shared shadow material. A material for each world ends with the world.
const ownDepth = (o, m) => { if (o.castShadow) o.customDepthMaterial ||= m; };

export class View {
  constructor(canvas, { reduced = false, onEvent = () => {}, onQuality = () => {} } = {}) {
    this.canvas = canvas; this.reduced = reduced; this.onEvent = onEvent; this.onQuality = onQuality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.info.autoReset = false;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(0xffffff, 0.01);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.025; this.sun.shadow.radius = 3.5;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.post = new Post(this.renderer);
    this.live = new THREE.Group(); this.scene.add(this.live); // balls and effects, for all worlds
    this.bursts = new fx.Bursts(this.live); this.rings = new fx.Rings(this.live);
    this.debris = new Debris(this.live);
    this.time = 0; this.clock = 0; this.light = 1; this.lightTo = 1;
    this.cam = { x: 0, y: 1, z: 0, yaw: Math.PI / 2, pitch: 0.4, dist: 8, shake: 0 };
    this.want = { x: 0, y: 1, z: 0, yaw: Math.PI / 2, pitch: 0.4, dist: 8 };
    this.mode = 'idle'; this.balls = []; this.user = { yaw: 0, pitch: 0, zoom: 1 };
    this.world = null; this.play_ = null; this.aim = null; this.lift = 0;
    this.level = 'high'; this.auto = true; this.frames = [];
    this.buildAim();
    this.setQuality('medium', true);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; onEvent('lost'); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; onEvent('restored'); });
    this.tick = this.tick.bind(this);
  }

  start() { if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(this.tick); } }
  stop() { this.running = false; }

  // ---------- Quality and size ----------

  setQuality(level, auto = false) {
    this.level = level; this.auto = auto; this.q = QUALITY[level]; this.frames.length = 0;
    this.sun.shadow.mapSize.setScalar(this.q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.resize();
    this.world?.group.traverse((o) => { if (o.userData.count) o.geometry.instanceCount = Math.ceil(o.userData.count * this.q.particles); });
    this.onQuality(level, auto);
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, dpr = Math.min(devicePixelRatio || 1, this.q.dpr), size = `${w} ${h} ${dpr} ${this.level}`;
    if (size === this.size) return;
    this.size = size;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.w = w; this.h = h;
    this.camera.aspect = w / h; this.camera.fov = w < h ? 58 : 44; this.camera.updateProjectionMatrix();
    this.post.resize(w * dpr, h * dpr, this.q);
  }

  // Lower the quality when frames are slow for some seconds.
  watch(ms) {
    if (!this.auto || document.hidden || ms > 250) return;
    this.frames.push(ms);
    if (this.frames.length < 100) return;
    const mid = [...this.frames].sort((a, b) => a - b)[60];
    this.frames.length = 0;
    const i = LEVELS.indexOf(this.level);
    if (mid <= 21 || i === 0 || (this.capped && mid < 40)) return;
    // A phone in low power mode shows 30 frames per second, but the picture can still be cheap.
    if (this.measure() < 14) this.capped = true; else this.setQuality(LEVELS[i - 1], true);
  }

  // Milliseconds that one frame needs
  measure() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4);
    let ms = 0;
    for (let i = 0; i < 4; i++) { const t = performance.now(); this.render(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i) ms += (performance.now() - t) / 3; }
    return ms;
  }

  // Measure real GPU time for some frames and choose a start level.
  probe() {
    if (!this.auto) return;
    this.setQuality('high', true); this.capped = false;
    const ms = this.measure();
    this.setQuality(ms < 11 ? 'high' : ms < 26 ? 'medium' : 'low', true);
    this.probeMs = ms;
  }

  // ---------- World ----------

  // files: Map name -> ImageBitmap. visual: the world module.
  async buildWorld(id, course, visual, files, onStep = () => {}) {
    this.building = true; // the frame loop waits
    try { return await this.build(id, course, visual, files, onStep); } finally { this.building = false; }
  }

  async build(id, course, visual, files, onStep) {
    this.dropWorld();
    const textures = [], rand = mulberry(11), view = this;
    const k = {
      THREE, geo, fx, mat, fxMat, G, rand, depth: new THREE.MeshDepthMaterial(), noise: noiseTexture, view, floorU: { uMap: { value: null }, uBox: { value: null }, uCup: { value: null }, uMarks: { value: noiseTexture } },
      floorMat: (o) => floorMat(k, o),
      tex: (name, { srgb = false, repeat = 1 } = {}) => {
        const t = new THREE.Texture(files.get(name));
        t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(repeat); t.anisotropy = 4;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true; textures.push(t);
        return t;
      },
      // Material maps from <name>_c, <name>_n and <name>_r (ao, roughness, metalness)
      maps: (name, repeat = 1, use = 'cnr') => ({
        ...(use.includes('c') ? { map: k.tex(`${name}_c.webp`, { srgb: true, repeat }) } : {}),
        ...(use.includes('n') ? { normalMap: k.tex(`${name}_n.webp`, { repeat }) } : {}),
        ...(use.includes('r') ? { roughnessMap: k.tex(`${name}_r.webp`, { repeat }) } : {})
      })
    };
    const group = new THREE.Group(), spec = visual.default(k);
    this.scene.add(group);
    const W = this.world = { id, course, spec, group, textures, k, holes: [] };
    this.applyMood(spec);
    const sky = makeSky(spec.sky, spec.skyUniforms); group.add(sky); W.sky = sky;
    const env = new THREE.Scene(); env.add(new THREE.Mesh(sky.geometry, sky.material));
    const pm = new THREE.PMREMGenerator(this.renderer); W.env = pm.fromScene(env, 0.02, 0.1, 10); pm.dispose();
    this.scene.environment = W.env.texture; this.scene.environmentIntensity = spec.env ?? 0.6;
    await onStep(0.2);
    spec.backdrop?.(group);
    await onStep(0.35);
    for (let i = 0; i < course.holes.length; i++) {
      const C = compile(course.holes[i]), g = new THREE.Group(), view = new CourseView(k, C, spec.style);
      g.add(view.root); g.visible = false; group.add(g);
      const deco = spec.decorate?.(i, C, g, view) || {};
      W.holes.push({ C, group: g, view, deco });
      await onStep(0.35 + 0.35 * ((i + 1) / course.holes.length));
    }
    if (spec.soft) W.marks = new Marks(this.renderer);
    group.traverse((o) => { if (o.userData.count) o.geometry.instanceCount = Math.ceil(o.userData.count * this.q.particles); ownDepth(o, k.depth); });
    // Compile every shader and upload every texture before the first shot.
    for (const t of textures) this.renderer.initTexture(t);
    // One ball of each color stays, so the browser keeps the compiled ball shaders.
    this.samples ||= COLORS.map((_, i) => new BallView(this.live, i, true));
    this.samples.forEach((b) => b.visible(true));
    // The same for the things that cards create.
    this.cardKit ||= [cardBomb(), cardWall(), icePatch(1), pullLine({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 })].map((m) => { m.visible = false; this.live.add(m); return m; });
    for (let i = 0; i < W.holes.length; i++) {
      this.enterHole(i);
      this.renderer.setRenderTarget(this.post.main); // shaders depend on the output format
      const ready = this.renderer.compileAsync(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      await ready;
      this.render(0.016);
      await onStep(0.7 + 0.25 * ((i + 1) / W.holes.length));
    }
    this.enterHole(0);
    this.probe();
    this.samples.forEach((b) => b.visible(false));
    await onStep(1);
    return W;
  }

  applyMood(s) {
    const d = new THREE.Vector3(...s.sun.dir).normalize(), A = new THREE.Color(s.fog.color), B = new THREE.Color(s.fog.sunColor || s.fog.color);
    const set = (u, x, y, z, w) => Object.assign(u.value, { x, y, z, w });
    set(G.uFogA, A.r, A.g, A.b, s.fog.density ?? 0.01); set(G.uFogB, B.r, B.g, B.b, s.fog.height ?? 0);
    set(G.uFogC, d.x, d.y, d.z, s.fog.falloff ?? 0.2); set(G.uFogD, s.fog.base ?? -5, s.fog.start ?? 12, s.fog.max ?? 1, this.time);
    set(G.uDark, 1, 0, 0, 0);
    this.sunDir = d; this.post.sunDir = d; this.post.setLook(s.look);
    this.sun.color.set(s.sun.color); this.sunPower = s.sun.intensity ?? 3; this.sun.castShadow = s.sun.shadow !== false;
    this.hemi.color.set(s.hemi?.sky || '#ffffff'); this.hemi.groundColor.set(s.hemi?.ground || '#444444'); this.hemiPower = s.hemi?.intensity ?? 0.6;
    this.envPower = s.env ?? 0.6; this.light = this.lightTo = 1;
  }

  // 1: normal light. Close to 0: power failure.
  dim(v) { this.lightTo = v; }

  dropWorld() {
    const W = this.world;
    if (!W) return;
    this.world = null; this.clearBalls(); this.play_ = null;
    this.scene.remove(W.group); this.scene.environment = null;
    const mats = new Set();
    for (const h of W.holes) h.view.dispose();
    W.group.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [].concat(o.material || [])) mats.add(m); });
    // Textures are in material maps and in shader uniforms.
    for (const m of mats) { for (const t of [...Object.values(m), ...[...Object.values(m.uniforms || {}), ...Object.values(m.userData.u || {})].map((u) => u?.value)]) if (t?.isTexture && t !== noiseTexture) t.dispose(); m.dispose(); }
    W.k.depth.dispose();
    W.textures.forEach((t) => { t.dispose(); t.source.data?.close?.(); }); W.env.dispose(); W.marks?.dispose();
    this.renderer.renderLists.dispose();
  }

  enterHole(i) {
    const W = this.world;
    this.cut();
    W.holes.forEach((h, j) => { h.group.visible = i === j; });
    this.hole = W.holes[i]; this.holeIndex = i; this.clock = 0;
    this.st = { t: 0, round: 1, flags: {}, broken: {}, taken: [], extras: [], balls: [] };
    W.marks?.clear(this.hole.C.bounds);
    this.hole.view.activate(W.marks?.rt.texture);
    this.path = navPath(this.hole.C.hole, { flags: {}, broken: {} }, this.hole.C.hole.spawn[0], this.hole.C.hole.spawn[1], this.hole.C.top(this.hole.C.hole.spawn[0], this.hole.C.hole.spawn[1])).map((q) => [q.x, q.y, q.z]);
    W.spec.enter?.(i, this);
    this.fitShadow();
    this.camera.position.set(this.path[0]?.[0] || 0, 8, (this.path[0]?.[2] || 0) - 8);
  }

  fitShadow() {
    const [x0, z0, x1, z1] = this.hole.C.bounds, S = this.sun, c = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), cam = S.shadow.camera;
    S.target.position.copy(c); S.position.copy(c).addScaledVector(this.sunDir, 60); S.target.updateMatrixWorld(); S.updateMatrixWorld();
    const view = new THREE.Matrix4().lookAt(S.position, c, new THREE.Vector3(0, 1, 0)).setPosition(S.position).invert(), b = new THREE.Box3();
    for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [this.hole.C.yMin - 1, 4.5]) b.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(view));
    Object.assign(cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: 1, far: -b.min.z + 8 });
    cam.updateProjectionMatrix();
  }

  // ---------- State ----------

  // players: [{ color, me }]. st: hole state from the room.
  setPlayers(players) {
    this.clearBalls();
    this.balls = players.map((p) => new BallView(this.live, p.color, p.me));
    this.me = players.findIndex((p) => p.me);
  }
  clearBalls() { this.balls.forEach((b) => b.dispose()); this.balls = []; }

  setState(st) {
    this.st = st;
    if (this.play_) return;
    this.clock = st.t;
    this.place(st, 0);
  }

  setExtras(extras) { this.st = { ...this.st, extras }; }

  place(st, dt) {
    st.balls.forEach((b, i) => this.putBall(i, b.x, b.y, b.z, !b.done, dt, false));
  }

  floorAt(x, z, y) {
    let best = -999;
    for (const f of this.hole.C.cell(x, z).f) {
      if (!isOn(f, this.st.flags) || (f.id && this.st.broken[f.id])) continue;
      const p = f.poly;
      let inside = true;
      for (let i = 0; i < p.length && inside; i++) { const a = p[i], b = p[(i + 1) % p.length]; if ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < -0.02) inside = false; }
      if (!inside) continue;
      const h = this.hole.C.height(f, x, z);
      if (h < y + 0.1 && h > best) best = h;
    }
    return best === -999 ? (y - R > -2 && this.st ? this.moverFloor(x, z, y) : -999) : best;
  }
  moverFloor(x, z, y) {
    const o = {};
    for (const m of this.hole.C.movers) if (m.floors.length && isOn(m, this.st.flags)) { pose(m, this.clock, this.st.flags, o); if (Math.hypot(x - o.x, z - o.z) < m.reach) return Math.min(y - R, o.y); }
    return -999;
  }

  putBall(i, x, y, z, on, dt, moving) {
    const b = this.balls[i];
    if (!b) return;
    if (b.node.visible !== on) b.visible(on);
    b.on = on; b.x = x; b.y = y; b.z = z;
    const o = on && this.off?.[i]; // movement in the reveal
    if (o) { x = b.x += o[0]; y = b.y += o[1]; z = b.z += o[2]; }
    if (on) b.set(x, y, z, this.floorAt(x, z, y), dt, this.camera, moving);
  }

  // ---------- Replay ----------

  /** Play a replay. o: { onDone, focus: ball index, cine: true for the best-shot camera, speed } */
  play(replay, o = {}) {
    const paths = replay.paths.map((p) => (p ? decodePath(p) : null));
    if (this.rev) this.endReveal();
    this.play_ = { r: replay, paths, t: 0, next: 0, o, idx: paths.map(() => 0), ahead: paths.map(() => 0), focus: o.focus ?? this.me, seen: {} };
    this.aim = null; this.showAim(null);
    this.balls.forEach((b, i) => { b.heavy = false; b.ghost(false); const p = paths[i]; b.gone = false; if (p) this.putBall(i, p[0][1], p[0][2], p[0][3], true, 0, false); });
    this.mode = o.cine ? 'cine' : 'over'; this.modeT = 0;
    if (o.cam) this.setMode('show', o.cam);
  }

  // End a replay at once. The next state from the room is the truth.
  cut() { this.endReveal(); this.dropProps(); this.play_ = null; this.chain = []; this.slowmo = false; this.balls.forEach((b) => { b.gone = false; b.moving = false; b.ghost(false); b.heavy = false; }); }

  at(path, k, t, idx = this.play_.idx) {
    let i = idx[k];
    if (path[i][0] > t) i = 0;
    while (i < path.length - 1 && path[i + 1][0] <= t) i++;
    idx[k] = i;
    return pathAt(path, i, t);
  }

  stepPlay(dt) {
    const P = this.play_, r = P.r, slow = P.o.cine && !this.reduced && r.slow && P.t >= r.slow[0] && P.t < r.slow[1];
    P.t += dt * (slow ? SLOW_RATE : 1) * (P.o.speed || 1);
    this.slowmo = slow;
    this.clock = r.t0 + Math.min(P.t, r.dur);
    while (P.next < r.events.length && r.events[P.next].t <= P.t) this.fire(r.events[P.next++], r);
    P.paths.forEach((path, i) => {
      if (!path || !this.balls[i]) return;
      const b = this.balls[i];
      if (b.gone) return;
      const [x, y, z, mv] = this.at(path, i, P.t);
      this.putBall(i, x, y, z, true, dt, mv);
      b.moving = mv;
      if (mv && this.world.marks) this.world.marks.add(i, x, z, y - R - this.floorAt(x, z, y) < 0.06);
    });
    if (P.t >= r.dur + 0.05) {
      this.cut();
      this.clock = r.t0 + r.dur;
      P.o.onDone?.();
    }
  }

  // Visual reaction to a simulation event. Sound and vibration are in the callback.
  fire(e, r) {
    const T = this.time, b = this.balls[e.b], p = b ? [b.x, b.y, b.z] : [e.x || 0, 0.3, e.z || 0], c = COLORS[b?.i ?? 5], st = this.st, C = this.hole.C;
    const ground = (x, z) => [x, C.top(x, z), z];
    if (e.k === 'card' && e.id === 'rantai' && !e.fail && !this.play_?.o.revealed) this.chain.push([e.b, e.to]);
    if (e.k === 'snap') this.chain = this.chain.filter(([i, j]) => !(i === e.b && j === e.c));
    if (e.k === 'gas') { const back = [p[0] - Math.cos(e.a) * 0.7, p[1], p[2] - Math.sin(e.a) * 0.7]; this.bursts.add(back, T, { n: 90, color: '#b9d84a', color2: '#7f9a2a', speed: 2.6, up: 1.6, size: 0.42, life: 1.3, bright: 0.9 }); this.rings.add([back[0], back[1] - R, back[2]], { color: '#c6e05a', r: 2.6, life: 0.6, fill: 1 }); }
    if (e.k === 'steal') { const q = this.balls[e.on]; this.bursts.add([q.x, q.y + 0.4, q.z], T, { n: 16, color: '#ffc93c', color2: '#fff4c4', speed: 1.6, up: 2.8, size: 0.12 }); }
    if (e.k === 'card' && this.play_?.o.revealed) { if (e.id === 'hantu') b.ghost(true); if (e.id === 'berat') b.heavy = true; return; } // everybody saw this card in the reveal
    if (e.k === 'boom') this.dropProps();
    if (e.k === 'shot') { this.rings.add([p[0], p[1] - R, p[2]], { color: c, r: 0.6 + e.p * 0.9, life: 0.45 }); this.bursts.add(p, T, { n: 8 + e.p * 16, color: c, speed: 1.5 + e.p * 2, up: 1.4, size: 0.09 }); b.squash(0.5 + e.p * 0.5); if (b.i === this.balls[this.me]?.i) this.cam.shake = Math.max(this.cam.shake, e.p * 0.12); }
    if (e.k === 'wall' || e.k === 'bounce') { b.squash(Math.min(1, e.v / 9)); this.bursts.add(p, T, { n: Math.min(18, 3 + e.v), color: e.k === 'bounce' ? c : '#ffe9c0', speed: 1 + e.v * 0.16, up: 1, size: 0.07, life: 0.45 }); if (e.k === 'bounce') this.rings.add(p, { color: c, r: 0.9, life: 0.4 }); }
    if (e.k === 'land') { b.squash(Math.min(1, e.v / 7)); this.rings.add([p[0], p[1] - R, p[2]], { color: '#ffffff', bright: 0.7, r: 0.5 + e.v * 0.06, life: 0.4 }); }
    if (e.k === 'clack') { const q = this.balls[e.c]; b.squash(Math.min(1, e.v / 8)); q?.squash(Math.min(1, e.v / 8)); const m = q ? [(p[0] + q.x) / 2, p[1], (p[2] + q.z) / 2] : p; this.bursts.add(m, T, { n: 6 + e.v * 1.6, color: c, color2: COLORS[q?.i ?? 5], speed: 1.4 + e.v * 0.2, up: 1.6, size: 0.1, life: 0.5 }); this.rings.add(m, { color: '#ffffff', r: 0.35 + e.v * 0.05, life: 0.3 }); this.cam.shake = Math.max(this.cam.shake, Math.min(0.2, e.v * 0.014)); }
    if (e.k === 'sink') { b.gone = true; b.visible(false); const q = [C.cup.x, C.cup.y + 0.2, C.cup.z]; this.bursts.add(q, T, { n: 90, color: c, color2: '#fff1b8', speed: 2.6, up: 6.5, size: 0.17, life: 1.5, bright: 4 }); this.rings.add(q, { color: c, r: 2.6, life: 0.9, fill: 0.8 }); this.rings.add(q, { color: '#fff1b8', r: 1.6, life: 0.6 }); }
    if (e.k === 'coin') { const k = C.coins[e.i]; st.taken = [...new Set([...st.taken, e.i])]; this.bursts.add([k.x, k.y + 0.4, k.z], T, { n: 22, color: '#ffc93c', color2: '#fff4c4', speed: 1.8, up: 2.6, size: 0.11 }); }
    if (e.k === 'fall' || e.k === 'splash') { b.gone = true; b.visible(false); const s = this.world.spec.splash || {}; this.bursts.add([e.x, e.y, e.z], T, { n: 46, color: s.color || c, color2: s.color2 || '#ffffff', speed: 2.2, up: 5, size: s.size || 0.2, life: 1, bright: s.bright || 2 }); this.rings.add([e.x, e.y, e.z], { color: s.color || c, r: 1.8, life: 0.8 }); }
    if (e.k === 'boom' || e.k === 'strike') { const q = ground(e.x, e.z); this.rings.add(q, { color: '#ffb347', r: e.r * 1.25, life: 0.65, fill: 1.6, bright: 3 }); this.rings.add(q, { color: '#ffffff', r: e.r * 0.8, life: 0.35, bright: 3 }); this.bursts.add([q[0], q[1] + 0.3, q[2]], T, { n: 110, color: '#ff8a2b', color2: '#ffe08a', speed: 5.5, up: 5.5, size: 0.24, life: 0.9, bright: 5 }); this.debris.add(q, 14, this.world.spec.debris || '#a08060', T); this.cam.shake = Math.max(this.cam.shake, 0.5); this.flash = 0.25; }
    if (e.k === 'break' && e.id === 'tembok') st.extras = st.extras.filter((q) => q.type !== 'tembok' || Math.hypot(q.x - e.x, q.z - e.z) > 0.1); // a broken wall is gone at once
    if (e.k === 'break') { st.broken = { ...st.broken, [e.id]: 1 }; const q = ground(e.x, e.z); this.debris.add(q, e.id === 'tembok' ? 34 : 22, e.id === 'tembok' ? '#e0703a' : this.world.spec.debris || '#a08060', T); this.bursts.add([q[0], q[1] + 0.3, q[2]], T, { n: 26, color: this.world.spec.debris || '#d0b090', speed: 2.4, up: 2.5, size: 0.3, life: 0.8, bright: 0.6 }); this.cam.shake = Math.max(this.cam.shake, 0.2); }
    if (e.k === 'portal') { const k = C.portals[e.i], pc = this.world.spec.style.colors?.portal || ['#7ff6ff', '#8a5cff']; for (const [at, y, q] of [[k.a, k.ya, pc[0]], [k.b, k.yb, pc[1]]]) { this.rings.add([at[0], y, at[1]], { color: q, r: 1.8, life: 0.6, fill: 1 }); this.bursts.add([at[0], y + 0.3, at[1]], T, { n: 34, color: q, speed: 2, up: 4.5, size: 0.13, life: 0.9 }); } b.trail.clear(); }
    if (e.k === 'pad' || e.k === 'release') { this.rings.add([p[0], p[1] - R, p[2]], { color: c, r: 1.4, life: 0.5, fill: 0.6 }); this.bursts.add(p, T, { n: 30, color: '#ffffff', color2: c, speed: 2.4, up: 3, size: 0.16 }); if (e.k === 'release') this.cam.shake = Math.max(this.cam.shake, 0.16); }
    if (e.k === 'switch') { const s = C.switches[e.i]; if (e.on) st.flags = { ...st.flags, [s.flag]: this.clock }; else { const f = { ...st.flags }; delete f[s.flag]; st.flags = f; } this.rings.add(ground(s.x, s.z), { color: '#9ff', r: 2.2, life: 0.8, fill: 0.8 }); }
    if (e.k === 'card') { if (e.id === 'hantu') b.ghost(true); if (e.id === 'berat') b.heavy = true; const own = b; this.rings.add([own.x, own.y - R, own.z], { color: c, r: 1.6, life: 0.7, fill: 0.7 }); if (e.id === 'tukar' && !e.fail) { const q = this.balls[e.to]; this.rings.add([q.x, q.y - R, q.z], { color: COLORS[q.i], r: 1.6, life: 0.7, fill: 0.7 }); } if (e.id === 'tembok' || e.id === 'es') st.extras = [...st.extras, { type: e.id, x: e.x, z: e.z, r: 1.9, a: this.wallAngle(e.x, e.z), until: st.round + 1 }]; }
    this.world.spec.onEvent?.(e, this);
    this.hole.deco.onEvent?.(e, this);
    this.onEvent(e.k, e, r);
  }

  wallAngle(x, z) {
    const p = navPath(this.hole.C.hole, this.st, x, z, this.hole.C.top(x, z)), q = p[Math.min(4, p.length - 1)];
    return (q && p.length > 1 ? Math.atan2(q.z - p[0].z, q.x - p[0].x) : 0) + Math.PI / 2;
  }

  // ---------- Aim ----------

  buildAim() {
    // The spawn area before the first shot
    this.area = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), fxMat({ fog: false, uniforms: { uC: { value: new THREE.Color('#7dffb0') }, uS: { value: new THREE.Vector2(1, 1) } }, pars: 'uniform vec3 uC; uniform vec2 uS;', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      frag: 'vec2 p = abs(vUv - 0.5) * uS, h = uS * 0.5 - 0.3; vec2 q = max(p - h, 0.0); float d = length(q) - 0.28; float line = smoothstep(0.045, 0.0, abs(d)); vec2 g = abs(fract(vUv * uS / 0.5) - 0.5); float dot_ = smoothstep(0.1, 0.05, length(g)); float pulse = 0.5 + 0.5 * sin(uT * 3.0); col = uC * (1.0 + line * 0.6); alpha = (line + smoothstep(0.0, -0.05, d) * (0.2 + 0.07 * pulse + dot_ * 0.4)) * step(d, 0.05);' }));
    this.area.renderOrder = 903; this.area.visible = false; this.live.add(this.area);
    this.dots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), fxMat({ add: false, fog: false, uniforms: { uC: { value: new THREE.Color('#fff') } }, pars: 'uniform vec3 uC;', depthTest: true,
      frag: 'float r = length(vUv - 0.5) * 2.0; alpha = smoothstep(1.0, 0.72, r); col = mix(uC, vec3(0.03, 0.02, 0.06), smoothstep(0.62, 0.72, r)); alpha *= mix(1.0, 0.55, smoothstep(0.62, 0.72, r));' }), 40);
    this.dots.renderOrder = 965; this.dots.frustumCulled = false; this.dots.visible = false;
    const shape = [[-0.1, 0], [-0.1, 1], [-0.3, 1], [0, 1.45], [0.3, 1], [0.1, 1], [0.1, 0]];
    const tri = []; for (const [a, b, c] of [[0, 1, 6], [1, 5, 6], [2, 3, 4]]) for (const i of [a, b, c]) tri.push(shape[i][0], 0, shape[i][1]);
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3)); ag.setAttribute('uv', new THREE.Float32BufferAttribute(tri.filter((_, i) => i % 3 !== 1), 2)); ag.computeVertexNormals();
    this.arrow = new THREE.Mesh(ag, fxMat({ fog: false, uniforms: { uC: { value: new THREE.Color('#fff') } }, pars: 'uniform vec3 uC;', frag: 'col = uC * (1.0 + 0.35 * sin(vUv.y * 14.0 - uT * 9.0)); alpha = 0.92;' }));
    this.arrow.renderOrder = 966; this.arrow.visible = false;
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), fxMat({ fog: false, uniforms: { uC: { value: new THREE.Color('#ffd34d') } }, pars: 'uniform vec3 uC;',
      frag: 'float r = length(vUv - 0.5) * 2.0, a = atan(vUv.y - 0.5, vUv.x - 0.5); alpha = smoothstep(0.05, 0.0, abs(r - 0.92)) * step(0.0, sin(a * 8.0 + uT * 3.0)) + smoothstep(1.0, 0.0, r) * 0.28 + smoothstep(0.03, 0.0, min(abs(vUv.x - 0.5), abs(vUv.y - 0.5))) * step(r, 0.2); col = uC * 1.5;' }));
    this.spot.renderOrder = 964; this.spot.visible = false;
    // The own ball at the moment of its shot, when a moving floor or the wind takes it away before that
    this.echo = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), ghostMat()); this.echo.material.uniforms.uK.value = 1; this.echo.renderOrder = 967; this.echo.visible = false;
    this.live.add(this.dots, this.arrow, this.spot, this.echo);
    // Links between two balls, for the Rantai card
    this.links = new THREE.InstancedMesh(new THREE.TorusGeometry(0.1, 0.034, 6, 12), mat({ color: '#c9d2dc', metalness: 0.9, roughness: 0.3, emissive: '#51606e', emissiveIntensity: 0.6 }), 180); this.links.castShadow = true; this.links.frustumCulled = false; this.links.count = 0; this.live.add(this.links);
    this.chain = []; // pairs of ball indexes
    // One arrow for each color, with a dark edge. The reveal shows them.
    const edge = fxMat({ fog: false, depthTest: false, frag: 'col = vec3(0.03, 0.01, 0.05); alpha = 0.72;' });
    this.aims = COLORS.map((c) => {
      const g = new THREE.Group(), top = new THREE.Mesh(ag, fxMat({ fog: false, depthTest: false, uniforms: { uC: { value: new THREE.Color(c) } }, pars: 'uniform vec3 uC;', frag: 'col = uC * (1.15 + 0.35 * sin(vUv.y * 11.0 - uT * 8.0)); alpha = 0.96;' })), low = new THREE.Mesh(ag, edge);
      low.scale.set(1.45, 1, 1.07); low.position.z = -0.045; low.renderOrder = 967; top.renderOrder = 968; g.add(low, top); g.visible = false; this.live.add(g);
      return g;
    });
  }

  // aim: { a, p, d, card } or null
  showAim(aim) {
    this.aim = aim;
    this.arrow.visible = this.dots.visible = !!aim && aim.p > 0;
    if (!aim || !(aim.p > 0)) { this.aimKey = ''; return; }
    const c = aim.card, key = `${aim.a.toFixed(3)}|${aim.p.toFixed(3)}|${aim.d}|${JSON.stringify(c)}`;
    const col = new THREE.Color().setHSL(0.36 - aim.p * 0.36, 0.95, 0.56);
    this.arrow.material.uniforms.uC.value.copy(col).multiplyScalar(1.3); this.dots.material.uniforms.uC.value.copy(col).lerp(new THREE.Color('#fff'), 0.55).multiplyScalar(1.25);
    if (key === this.aimKey) return;
    this.aimKey = key;
    const st = this.st, me = this.me, pts = previewShot(this.hole.C.hole, st, me, aim);
    this.aimStart = pts[0] || [st.balls[me].x, st.balls[me].y, st.balls[me].z];
    let k = 0, walk = 0, last = pts[0];
    const m = new THREE.Matrix4(), gap = 0.42;
    for (const p of pts) {
      walk += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]); last = p;
      if (walk < gap || k >= 40) continue;
      walk = 0; const s = 0.21 * (1 - k * 0.022);
      m.makeScale(s, 1, s).setPosition(p[0], p[1] - R + 0.07, p[2]); this.dots.setMatrixAt(k++, m);
    }
    this.dots.count = k; this.dots.instanceMatrix.needsUpdate = true;
  }

  // The own card while aiming. c: entry of cardPlan(). Walls and ice are part of the state. moving: the player still moves it.
  /** Show or hide the spawn area. */
  showArea(on) {
    this.area.visible = on; if (!on) return;
    const { spawn: [x, z, a = Math.PI / 2] } = this.hole.C.hole, mid = (AREA.front - AREA.back) / 2, w = AREA.side * 2 + R * 2, d = AREA.front + AREA.back + R * 2;
    this.area.position.set(x + Math.cos(a) * mid, this.hole.C.top(x, z) + 0.03, z + Math.sin(a) * mid); this.area.rotation.y = -a + Math.PI / 2; this.area.scale.set(w, 1, d); this.area.material.uniforms.uS.value.set(w, d);
  }
  showCard(c, moving = false) {
    const bomb = this.cardKit[0], r = { bom: 2.8, es: 2.1, tembok: 1.6 }[c?.id];
    bomb.visible = c?.id === 'bom'; this.spot.visible = bomb.visible || Boolean(moving && r);
    if (!r) return;
    const y = this.hole.C.top(c.x, c.z);
    bomb.position.set(c.x, y, c.z); this.spot.position.set(c.x, y + 0.07, c.z); this.spot.scale.setScalar(r);
    this.spot.material.uniforms.uC.value.set({ bom: '#ff6a3d', es: '#7fe3ff', tembok: '#ffb36b' }[c.id]);
  }

  // The time stands still between two rolls, so every part waits exactly where the next roll starts.
  // See-through copies show the next seconds, from the moment of the own shot (hold: delay of that shot).
  stepIdle(dt) {
    const st = this.st, d = this.hold || 0;
    if (!st.balls.length) { this.clock = this.reduced ? 0 : this.clock + dt; return; }
    this.place(st, dt);
    if (this.rev || this.mode === 'show') return;
    this.later = d;
    if (d !== this.held) { this.held = d; this.soon = 0; }
    this.soon = (this.soon + dt) % (AHEAD + 1);
    this.ahead = d + (this.reduced ? 0 : clamp(this.soon - 0.5, 0, AHEAD));
    this.fade = this.reduced ? 1 : clamp((AHEAD + 0.8 - this.soon) / 0.3, 0, 1);
  }

  // ---------- Camera ----------

  // aim: behind the own ball. map: the whole hole from above. over: all balls from above, the same for every player.
  get high() { return this.mode === 'over' || this.mode === 'map'; }

  // o.keep: go back to the last direction of the aim view
  setMode(mode, o = {}) {
    this.mode = mode; this.modeT = 0; this.modeO = o;
    if (mode === 'aim' && !o.keep) {
      const b = this.st.balls[this.me] || this.st.balls[0], p = navPath(this.hole.C.hole, this.st, b.x, b.z, b.y - R), q = p[Math.min(9, p.length - 1)] || this.hole.C.cup;
      this.user = { yaw: Math.atan2(q.z - b.z, q.x - b.x), pitch: 0.5, zoom: this.user.zoom || 1 };
      const { look, spawn } = this.hole.C.hole; if (look && Math.hypot(b.x - spawn[0], b.z - spawn[1]) < 1.5) [this.user.yaw, this.user.pitch] = look;
      if (o.put) this.user.pitch = 0.95;
      if (o.snap) this.snap = true;
    }
  }

  orbit(dx, dy) { this.user.yaw += dx * 0.0062; this.user.pitch = clamp(this.user.pitch + dy * 0.0045, 0.1, 1.35); }
  zoom(k) { if (this.mode === 'map') this.map.dist = clamp(this.map.dist * k, 9, this.far); else this.user.zoom = clamp(this.user.zoom * k, 0.6, 2.4); }

  stepCamera(dt) {
    // Balls that are far from the shared camera are drawn larger, so they stay easy to see.
    const big = this.high ? clamp(this.cam.dist / 17, 1, 1.7) : 1; for (const q of this.balls) q.show += (big - q.show) * Math.min(1, dt * 4);
    const w = this.want, c = this.cam, C = this.hole.C, tall = this.w < this.h;
    this.modeT += dt;
    let stiff = 5;
    const b = this.balls[this.me];
    if (this.mode === 'aim' && b) {
      // While the player puts the ball down, the camera looks at the area and stands still.
      const u = this.user, put = this.modeO.put && this.hole.C.hole.spawn, { x, z } = put ? { x: put[0], z: put[1] } : this.st.balls[this.me], ahead = (put ? 1.2 : 2.9) * u.zoom * Math.cos(u.pitch);
      Object.assign(w, { x: x + Math.cos(u.yaw) * ahead, y: this.st.balls[this.me].y + 0.3, z: z + Math.sin(u.yaw) * ahead, yaw: u.yaw, pitch: u.pitch, dist: (tall ? 10.4 : 8) * u.zoom });
      stiff = this.modeT < 0.9 ? 3.5 : 12;
    } else if (this.high) {
      // The same picture for every player: high, toward the hole, with all balls in view
      const map = this.mode === 'map', F = map ? this.whole() : this.rev?.focus || { pts: this.inPlay(), pitch: HIGH };
      if (F.pts.length) Object.assign(w, map ? this.map : this.fit(F), { yaw: Math.PI / 2, pitch: F.pitch });
      G.uBalls.value.forEach((u, i) => { const p = F.pts[i]; u.w = p ? 1 : 0; if (p) { u.x = p.x; u.y = p.y; u.z = p.z; } });
      this.low = F.pts.reduce((m, p) => Math.min(m, p.y), F.pts[0]?.y ?? this.low ?? 0);
      stiff = F.stiff || 2.8;
    } else if (this.mode === 'cine') {
      // Low chase camera for the best shot
      const f = this.balls[this.play_?.focus ?? 0], q = [C.cup.x, C.cup.y, C.cup.z];
      if (f && !f.gone) { const yaw = Math.atan2(q[2] - f.z, q[0] - f.x); Object.assign(w, { x: lerp(f.x, q[0], 0.25), y: f.y + 0.35, z: lerp(f.z, q[2], 0.25), yaw: yaw + 0.55 * Math.sin(this.modeT * 0.45), pitch: 0.2, dist: clamp(Math.hypot(q[0] - f.x, q[2] - f.z) * 0.55 + 3, 3.4, 8) }); } else { w.yaw += dt * 0.5; w.dist = 4; w.pitch = 0.3; w.x = q[0]; w.y = q[1] + 0.4; w.z = q[2]; }
      stiff = 4;
    } else if (this.mode === 'fly') {
      const P = this.path, T = this.modeO.dur || 5.5, u = clamp(this.modeT / T, 0, 1), k = 1 - ease(clamp(u * 1.08, 0, 1)), at = (f) => { const i = clamp(f, 0, 1) * (P.length - 1), a = P[Math.floor(i)], q = P[Math.min(P.length - 1, Math.ceil(i))], g = i - Math.floor(i); return [lerp(a[0], q[0], g), lerp(a[1], q[1], g), lerp(a[2], q[2], g)]; };
      const p = at(k), q = at(k + 0.12), r = at(k - 0.12), yaw = Math.atan2(q[2] - r[2], q[0] - r[0]);
      if (this.reduced) { const m = at(0.45); Object.assign(w, { x: m[0], y: 0, z: m[2], yaw: Math.PI / 2, pitch: 0.95, dist: 26 }); } else Object.assign(w, { x: p[0], y: p[1] + 0.5, z: p[2], yaw: this.modeT < 0.05 ? yaw : w.yaw + wrap(yaw - w.yaw) * Math.min(1, dt * 1.6), pitch: lerp(0.52, 0.4, u), dist: lerp(15, 8.5, ease(u)) });
      if (this.modeT < 0.05) this.snap = true;
      stiff = 3;
    } else if (this.mode === 'show') {
      // Fixed view for events and menus: { x, y, z, yaw, pitch, dist, spin }
      const o = this.modeO; Object.assign(w, { x: o.x, y: o.y, z: o.z, yaw: o.yaw + (this.reduced ? 0 : (o.spin || 0) * this.modeT), pitch: o.pitch, dist: o.dist }); stiff = 2.6;
    }
    const k = this.snap ? 1 : 1 - Math.exp(-stiff * dt);
    this.snap = false;
    for (const n of ['x', 'y', 'z', 'pitch', 'dist']) c[n] += (w[n] - c[n]) * k;
    c.yaw += wrap(w.yaw - c.yaw) * k;
    c.shake *= Math.exp(-dt * 5.5);
    const s = this.reduced ? 0 : c.shake, sx = Math.sin(this.time * 61) * s * 0.35, sy = Math.sin(this.time * 53 + 1) * s * 0.35, cp = Math.cos(c.pitch) * c.dist;
    this.camera.position.set(c.x - Math.cos(c.yaw) * cp + sx, c.y + Math.sin(c.pitch) * c.dist + sy, c.z - Math.sin(c.yaw) * cp);
    this.camera.lookAt(c.x + sx * 0.5, c.y + sy * 0.5, c.z);
    Object.assign(G.uEye.value, { x: c.x, y: c.y, z: c.z, w: this.mode === 'show' || this.mode === 'fly' ? 0 : 1 });
    if (this.mode === 'aim' && b?.on) Object.assign(G.uEye.value, { x: b.x, y: b.y, z: b.z });
    if (this.high) Object.assign(G.uEye.value, { y: this.low, w: 2 });
    // The blur at the top and bottom would hide balls in the high view.
    const g1 = this.post.final.uniforms.g1.value, tilt = (this.post.look.tilt ?? 0.7) * (this.high ? 0.15 : 1); g1.x += (tilt - g1.x) * Math.min(1, dt * 3);
    // Move the picture up while a panel covers the bottom of the screen
    this.lift += ((this.liftTo || 0) - this.lift) * Math.min(1, dt * 4);
    if (this.lift > 0.002) this.camera.setViewOffset(this.w, this.h, 0, this.h * this.lift, this.w, this.h); else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }

  // Balls in play, and where they are 0.6 s later, so the camera moves early. A ball that falls off the course does not count.
  inPlay() {
    const P = this.play_, low = this.hole.C.yMin - 0.5, on = this.balls.filter((b) => b.on && !b.gone && b.y > low), pts = on.map((b) => ({ x: b.x, y: b.y, z: b.z }));
    if (P) for (const b of on) { const i = this.balls.indexOf(b), p = P.paths[i]; if (p) { const q = this.at(p, i, P.t + 0.6, P.ahead); if (q[1] > low) pts.push({ x: q[0], y: q[1], z: q[2] }); } }
    return pts;
  }

  // Map while aiming. The player can move and zoom it. pts: start with these places, the first one is the most important. Without it: the whole course.
  openMap(pts) {
    const F = this.whole(), near = (p) => this.fit({ ...F, pts: p, min: 19, top: 0.4 });
    this.map = this.fit(F); this.far = this.map.dist;
    if (pts) { const all = near(pts); this.map = all.dist < 30 ? all : near([pts[0]]); }
    this.setMode('map');
  }
  pan(dx, dy) {
    const [x0, z0, x1, z1] = this.hole.C.bounds, k = (2 * this.map.dist * Math.tan((this.camera.fov * Math.PI) / 360)) / this.h;
    this.map.x = clamp(this.map.x + dx * k, x0 - 2, x1 + 2); this.map.z = clamp(this.map.z + (dy * k) / Math.sin(1.2), z0 - 4, z1 + 3);
  }

  // The whole course, above the buttons of the aim phase
  whole() {
    const [x0, z0, x1, z1] = this.hole.C.bounds, y = this.hole.C.cup.y;
    return { pts: [...this.balls.filter((b) => b.on).map((b) => ({ x: b.x, y: b.y, z: b.z })), { x: x0, y, z: z0 }, { x: x1, y, z: z0 }, { x: x0, y, z: z1 }, { x: x1, y, z: z1 }], pitch: 1.2, side: 0.94, top: 0.66, bottom: -0.58, stiff: 9 };
  }

  // Camera target and distance that show all points, for a camera that looks toward +z. Limits are parts of half a screen.
  fit({ pts, pitch, side = 0.78, top = 0.62, bottom = -0.8, min = 12 }) {
    const th = Math.tan((this.camera.fov * Math.PI) / 360), tw = th * this.camera.aspect, s = Math.sin(pitch), c = Math.cos(pitch), mid = (a, f) => (Math.min(...a.map(f)) + Math.max(...a.map(f))) / 2;
    const o = { x: mid(pts, (p) => p.x), y: Math.min(...pts.map((p) => p.y)), z: mid(pts, (p) => p.z), dist: min };
    for (let k = 0; k < 5; k++) {
      const v = pts.map((p) => { const y = p.y - o.y, z = p.z - o.z; return { x: o.x - p.x, y: y * c + z * s, f: z * c - y * s }; }), far = (q) => Math.max(1, o.dist + q.f);
      o.dist = clamp(Math.max(...v.map((q) => Math.max(Math.abs(q.x) / (tw * side), q.y / (th * (q.y > 0 ? top : bottom))) - q.f)), min, 50);
      o.x -= mid(v, (q) => q.x / far(q)) * o.dist;
      o.z += ((mid(v, (q) => q.y / far(q)) - (th * (top + bottom)) / 2) * o.dist) / s;
    }
    return o;
  }

  // ---------- Reveal: cards one after the other, then all aims ----------

  /** o: { plan: cardPlan(), shots, card: seconds for each card, time: function that returns the seconds since the start, onCard, onEffect, onAims } */
  reveal(o) {
    this.showAim(null); this.showCard(null); this.hold = 0; this.off = {}; this.chain = [];
    this.rev = { ...o, seen: 0, done: 0, focus: null, turn: {} }; this.setMode('over');
  }

  stepReveal() {
    const V = this.rev, t = V.time(), n = V.plan.length, k = Math.min(n, Math.floor(t / V.card)), c = V.plan[k];
    while (V.done < k) this.cardOn(V.plan[V.done++], V.seen < V.done); // the card is over, or a late client missed it
    if (this.rev !== V) return;
    this.props?.forEach((p) => p.userData.update?.(this.time));
    this.off = {};
    if (c) {
      if (V.seen <= k) { V.seen = k + 1; this.hidePulls(); V.focus = { ...this.cardView(c), stiff: 5 }; V.onCard?.(c); }
      const u = (t - k * V.card) / V.card, at = 0.4; // the camera arrives first
      if (c.id === 'tukar' && !c.fail) { const e = ease(clamp((u - at + 0.1) / 0.4, 0, 1)), a = this.st.balls[c.b], b = this.st.balls[c.to]; if (V.done === k) for (const [i, p, q, h] of [[c.b, a, b, 2.1], [c.to, b, a, 1.2]]) this.off[i] = [(q.x - p.x) * e, (q.y - p.y) * e + Math.sin(e * Math.PI) * h, (q.z - p.z) * e]; if (u >= 0.72 && V.done === k) { this.off = {}; this.cardOn(c); V.done++; } } else if (u >= at && V.done === k) { this.cardOn(c); V.done++; }
      if (c.id === 'lompat' && u > at) this.off[c.b] = [0, Math.abs(Math.sin((u - at) * Math.PI * 4)) * 0.6 * (1.15 - u), 0];
      if (c.id === 'berat' && u < at + 0.12) this.off[c.b] = [0, u < at ? 1.5 * ease(clamp(u / at, 0, 1)) : 1.5 * (1 - (u - at) / 0.12) ** 2, 0];
      if (c.id === 'berat' && u >= at + 0.12 && !c.thud) { c.thud = true; const b = this.balls[c.b]; b.squash(1); this.rings.add([b.x, b.y - R, b.z], { color: '#ffffff', r: 2.2, life: 0.6, fill: 0.8 }); this.cam.shake = 0.35; V.onEffect?.(c); }
      for (const p of this.props || []) { if (p.userData.pull) p.material.uniforms.uK.value = clamp((u - at) / 0.35, 0, 1); if (p.userData.drop) p.position.y = p.userData.y + (1 - ease(clamp((u - at) / 0.2, 0, 1))) * 4; }
      return;
    }
    // All aims at the same time, in the high view
    const list = V.shots.map((s, i) => (s && this.balls[i]?.on ? { s, i } : null)).filter(Boolean), L = (s) => 1 + s.p * 2.6;
    if (!V.aims) { V.aims = true; V.t0 = t; this.hidePulls(); V.onAims?.(); }
    const at = (i, d, a = 0) => { const b = this.balls[i]; return { x: b.x + Math.cos(a) * d, y: b.y, z: b.z + Math.sin(a) * d }; };
    V.focus = { pts: [...this.inPlay(), ...list.map(({ s, i }) => at(i, L(s) * 1.45 + 0.5, s.a))], pitch: HIGH, bottom: -0.5, top: 0.5, side: 0.8, stiff: 3.4 };
    const g = ease(clamp((t - V.t0 - 0.35) / 0.5, 0, 1));
    this.aims.forEach((m) => { m.visible = false; });
    for (const { s, i } of list) { const w = ease(clamp((t - V.t0 - 0.9) / 0.7, 0, 1)), a = s.a + (V.turn[i] || 0) * w + (V.turn[i] ? Math.sin(t * 13) * 0.3 * (1 - w) : 0), m = this.aims[this.balls[i].i], p = at(i, 0.62, a); // Pusing turns the aim
      m.visible = g > 0.01; m.position.set(p.x, p.y - R + 0.1, p.z); m.rotation.y = Math.PI / 2 - a; m.scale.set(1.25, 1, L(s) * g); }
  }
  hidePulls() { this.props?.forEach((p) => { if (p.userData.pull) p.visible = false; }); }

  // Points that the camera shows for one card
  cardView(c) {
    const b = this.st.balls[c.b], C = this.hole.C, p = (q) => ({ x: q.x, y: q.y ?? C.top(q.x, q.z) + R, z: q.z });
    if (c.x !== undefined) return { pts: [p({ x: c.x, z: c.z })], pitch: 0.72, min: 9 };
    if (c.to !== undefined) return { pts: [p(b), p(this.st.balls[c.to])], pitch: 0.8, min: 9, side: 0.6 };
    if (c.id === 'magnet') return { pts: [p(b), { x: C.cup.x, y: C.cup.y, z: C.cup.z }], pitch: 0.85, min: 9, side: 0.7 };
    return { pts: [p(b)], pitch: 0.55, min: 5.6 };
  }

  // A card takes effect on the picture. quiet: without effects.
  cardOn(c, quiet = false) {
    const V = this.rev, st = this.st, b = this.balls[c.b], T = this.time, col = COLORS[b?.i ?? 5], y = c.x === undefined ? 0 : this.hole.C.top(c.x, c.z);
    if (c.id === 'rantai' && !c.fail) this.chain.push([c.b, c.to]);
    if (c.id === 'pusing') V.turn[c.hit] = (V.turn[c.hit] || 0) + c.turn;
    if (c.id === 'tukar' && !c.fail) { const at = (q, p) => ({ ...q, x: p.x, y: p.y, z: p.z }), A = st.balls[c.b], B = st.balls[c.to]; this.st = { ...st, balls: st.balls.map((q, i) => (i === c.b ? at(q, B) : i === c.to ? at(q, A) : q)) }; }
    if (c.extra) this.st = { ...st, extras: [...st.extras, c.extra] };
    if (c.id === 'hantu') b.ghost(true);
    if (c.id === 'berat') b.heavy = true;
    if (c.id === 'bom') { const m = cardBomb(), r = this.spot.clone(); m.position.set(c.x, y, c.z); Object.assign(m.userData, { drop: !quiet, y }); r.material = this.spot.material.clone(); r.material.uniforms.uC.value.set('#ff6a3d'); r.position.set(c.x, y + 0.07, c.z); r.scale.setScalar(2.8); r.visible = true; (this.props ||= []).push(m, r); this.live.add(m, r); }
    if (c.id === 'magnet' && !quiet) { const p = this.st.balls[c.b], C = this.hole.C.cup, m = pullLine({ x: p.x, y: p.y - R + 0.12, z: p.z }, { x: C.x, y: C.y + 0.12, z: C.z }); m.userData.pull = true; (this.props ||= []).push(m); this.live.add(m); }
    if (quiet || c.id === 'berat') return;
    V.onEffect?.(c);
    const on = c.id === 'pusing' ? this.balls[c.hit] : b, q = c.x !== undefined ? [c.x, y, c.z] : [on.x, on.y - R, on.z];
    this.rings.add(q, { color: col, r: c.id === 'es' ? 2.6 : c.id === 'tembok' ? 2 : 1.7, life: 0.7, fill: 0.7 });
    this.bursts.add([q[0], q[1] + 0.3, q[2]], T, { n: 34, color: { es: '#bff0ff', tembok: '#e8b080', bom: '#ffb347' }[c.id] || col, color2: '#ffffff', speed: 2, up: 3, size: 0.15, life: 0.8 });
    if (c.id === 'tembok') { this.debris.add(q, 10, '#d8693a', T); this.cam.shake = 0.3; }
  }

  // Show the remaining cards at once and clear the arrows. The roll starts.
  endReveal() {
    const V = this.rev;
    if (!V) return;
    while (V.done < V.plan.length) this.cardOn(V.plan[V.done++], true);
    this.rev = null; this.off = null; this.aims.forEach((m) => { m.visible = false; });
  }
  dropProps() { this.props?.forEach((p) => { p.removeFromParent(); p.traverse((o) => { o.geometry !== this.spot.geometry && o.geometry?.dispose(); o.material?.dispose?.(); }); }); this.props = null; }

  // ---------- Frame ----------

  tick(now) {
    if (!this.running) return;
    requestAnimationFrame(this.tick);
    if (this.lost || document.hidden) { this.last = now; return; }
    const ms = now - this.last; this.last = now;
    if (!this.world || !this.hole || this.building) return;
    this.watch(ms);
    this.frame(Math.min(0.05, ms / 1000), Math.min(0.25, ms / 1000));
  }

  // real: time since the last frame. A replay must keep up with the room on a slow phone.
  frame(dt, real = dt) {
    this.ahead = 0; this.later = 0; this.fade = 0; // seconds after the clock: see-through copies, delay of the own shot
    if (this.rev) this.stepReveal();
    if (this.play_) this.stepPlay(real); else if (this.rev) this.stepIdle(dt); else if (this.mode === 'aim' || this.mode === 'map' || this.mode === 'fly' || this.mode === 'show') this.stepIdle(dt); else if (this.st.balls.length) this.place(this.st, dt);
    this.stepCamera(dt);
    this.onEvent('frame', dt);
    this.render(dt);
  }

  render(dt) {
    this.time = (this.time + dt) % 3600; // small numbers keep the shader animations smooth
    G.uFogD.value.w = this.time;
    this.light += (this.lightTo - this.light) * Math.min(1, dt * 3.5);
    G.uDark.value.x = this.light;
    this.sun.intensity = this.sunPower * this.light; this.hemi.intensity = this.hemiPower * (0.12 + 0.88 * this.light); this.scene.environmentIntensity = this.envPower * (0.1 + 0.9 * this.light);
    const h = this.hole;
    h.view.update(dt, this.clock, this.st, this.ahead, this.fade); h.view.tilt(dt, this.balls);
    h.deco.update?.(dt, this.clock, this.st, this); this.world.spec.update?.(dt, this.clock, this.st, this);
    this.rings.update(dt); this.debris.update(this.time);
    if (this.cardKit?.[0].visible) this.cardKit[0].userData.update(this.time);
    const own = this.balls[this.me], at = own && this.arrow.visible && this.later && this.aimStart; this.echo.visible = Boolean(at) && Math.hypot(at[0] - own.x, at[2] - own.z) > 0.15; if (this.echo.visible) { this.echo.position.set(...at); this.echo.material.uniforms.uC.value.set(COLORS[own.i]); }
    this.drawChain();
    this.world.marks?.render();
    this.world.sky.position.copy(this.camera.position);
    if (this.arrow.visible && this.aim) {
      const s = this.aimStart, p = this.aim.p;
      this.arrow.position.set(s[0] + Math.cos(this.aim.a) * 0.38, s[1] - R + 0.09, s[2] + Math.sin(this.aim.a) * 0.38); this.arrow.rotation.y = Math.PI / 2 - this.aim.a; this.arrow.scale.set(0.8 + p * 0.8, 1, 0.35 + p * 1.7);
    }
    this.flash = Math.max(0, (this.flash || 0) - dt * 1.6); this.post.final.uniforms.flash.value = this.reduced ? 0 : this.flash;
    this.renderer.info.reset();
    this.post.render(this.scene, this.camera, this.time);
  }

  drawChain() {
    let k = 0;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const [i, j] of this.chain) {
      const a = this.balls[i], b = this.balls[j];
      if (!a?.on || !b?.on || a.gone || b.gone) continue;
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.min(30, Math.ceil(len / 0.17)), yaw = Math.atan2(b.x - a.x, b.z - a.z), sag = Math.min(0.12, 0.6 / (len + 1));
      for (let s = 1; s < n && k < 180; s++) { const u = s / n; q.setFromEuler(e.set(s % 2 ? Math.PI / 2 : 0, yaw + Math.PI / 2, 0, 'YXZ')); this.links.setMatrixAt(k++, m.compose(new THREE.Vector3(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * sag, a.z + (b.z - a.z) * u), q, new THREE.Vector3(1, 1.35, 1))); }
    }
    this.links.count = k; this.links.instanceMatrix.needsUpdate = true;
  }

  // Screen position in CSS pixels
  screen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h, on: v.z < 1 };
  }

  // Point on the course below a screen position
  pick(px, py) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((px / this.w) * 2 - 1, 1 - (py / this.h) * 2), this.camera);
    let y = this.st.balls[this.me]?.y - R || 0, p = null;
    for (let i = 0; i < 4; i++) { const t = (y - ray.ray.origin.y) / ray.ray.direction.y; if (t < 0) return null; p = ray.ray.at(t, new THREE.Vector3()); y = this.hole.C.top(p.x, p.z); }
    return p;
  }
}

// ---------- Debris: small boxes, moved in the vertex shader ----------

class Debris {
  constructor(parent, n = 90) {
    const g = new THREE.InstancedBufferGeometry(), b = geo.box(1, 1, 1, 0.12); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, b.attributes[k]);
    const at = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.o = at(); this.v = at(); this.c = at(); this.o.array.fill(-999); g.setAttribute('aO', this.o); g.setAttribute('aV', this.v); g.setAttribute('aC', this.c); g.instanceCount = n;
    this.n = n; this.i = 0;
    this.mesh = new THREE.Mesh(g, mat({ color: '#fff', roughness: 0.9, vpars: 'attribute vec4 aO, aV, aC; varying vec3 vK;', pars: 'varying vec3 vK;', surf: 'diffuseColor.rgb *= vK;',
      vert: 'float age = uT - aO.w, u = age / 1.6; vK = aC.rgb; float r = aC.w * 40.0 + age * 7.0; mat2 q = rot(r); vec3 l = transformed; l.xy = q * l.xy; l.yz = q * l.yz; float s = u >= 0.0 && u < 1.0 ? aV.w * (1.0 - u * u * u) : 0.0; transformed = aO.xyz + aV.xyz * age + vec3(0.0, max(-0.0 - age * age * 7.0, -9.0), 0.0) + l * s;' }));
    this.mesh.frustumCulled = false; parent.add(this.mesh);
  }
  add([x, y, z], n, tint, T) {
    const c = new THREE.Color(tint);
    for (let k = 0; k < n; k++) {
      const i = this.i = (this.i + 1) % this.n, a = Math.random() * 6.283, s = 1 + Math.random() * 3, m = 0.7 + Math.random() * 0.6;
      this.o.setXYZW(i, x + Math.cos(a) * 0.4, y + 0.3 + Math.random() * 0.5, z + Math.sin(a) * 0.4, T); this.v.setXYZW(i, Math.cos(a) * s, 3 + Math.random() * 4, Math.sin(a) * s, 0.1 + Math.random() * 0.22); this.c.setXYZW(i, c.r * m, c.g * m, c.b * m, Math.random());
    }
    this.o.needsUpdate = this.v.needsUpdate = this.c.needsUpdate = true;
  }
  update(T) { this.mesh.visible = T - Math.max(this.o.array[this.i * 4 + 3], -900) < 2; }
}

// ---------- Marks: tracks on soft ground, drawn into a top-down texture ----------

class Marks {
  constructor(renderer, size = 1024) {
    this.r = renderer; this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    const g = new THREE.PlaneGeometry(1, 1), m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 v; void main() { float r = length(v - 0.5) * 2.0; gl_FragColor = vec4(smoothstep(1.0, 0.35, r)); }' });
    this.quads = Array.from({ length: 24 }, () => { const q = new THREE.Mesh(g, m); q.visible = false; q.frustumCulled = false; this.scene.add(q); return q; });
    this.used = 0; this.lastPos = {};
  }
  clear(bounds) {
    const [x0, z0, x1, z1] = bounds; this.b = bounds; this.lastPos = {};
    Object.assign(this.cam, { left: x0, right: x1, bottom: z0, top: z1 }); this.cam.updateProjectionMatrix();
    const t = this.r.getRenderTarget(); this.r.setRenderTarget(this.rt); this.r.setClearColor(0, 0); this.r.clear(); this.r.setClearColor(0, 1); this.r.setRenderTarget(t);
  }
  add(i, x, z, ground) {
    const l = this.lastPos[i];
    this.lastPos[i] = [x, z];
    if (!ground || !l) return;
    const d = Math.hypot(x - l[0], z - l[1]); if (d > 2) return;
    for (let k = Math.min(4, Math.ceil(d / 0.12)); k > 0 && this.used < 24; k--) { const q = this.quads[this.used++], f = k / Math.ceil(d / 0.12); q.visible = true; q.position.set(l[0] + (x - l[0]) * f, l[1] + (z - l[1]) * f, 0); q.scale.setScalar(R * 1.7); }
  }
  render() {
    if (!this.used) return;
    this.r.autoClear = false; this.r.setRenderTarget(this.rt); this.r.render(this.scene, this.cam); this.r.setRenderTarget(null); this.r.autoClear = true;
    this.quads.forEach((q) => { q.visible = false; }); this.used = 0;
  }
  dispose() { this.rt.dispose(); this.quads[0].geometry.dispose(); this.quads[0].material.dispose(); }
}
