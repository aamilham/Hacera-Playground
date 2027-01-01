// Builds the playable course from course data. A world gives a style, so each world looks different.
import { THREE, G, fxMat, mat } from './gl.js';
import * as geo from './geo.js';
import * as fx from './fx.js';
import { CUP_R, fallEdges, isOn, strikeOn, liquidLevel, pose } from '../engine.js';

// ---------- Floor top: clip each polygon to a grid, so that hills are smooth ----------

function clip(poly, axis, value, keepLow) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[axis] - value) * (keepLow ? 1 : -1), db = (b[axis] - value) * (keepLow ? 1 : -1);
    if (da <= 0) out.push(a);
    if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

export function floorGeo(f, height, bumps, lift = 0) {
  const xs = f.poly.map((p) => p[0]), zs = f.poly.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), pos = [], uv = [];
  const bumpy = bumps.some((b) => b.x + b.r > x0 && b.x - b.r < x1 && b.z + b.r > z0 && b.z - b.r < z1), c = bumpy ? 0.3 : 2.5;
  for (let i = 0; i * c < x1 - x0; i++) {
    const col = clip(clip(f.poly, 0, x0 + (i + 1) * c, true), 0, x0 + i * c, false);
    if (col.length < 3) continue;
    for (let j = 0; j * c < z1 - z0; j++) {
      const q = clip(clip(col, 1, z0 + (j + 1) * c, true), 1, z0 + j * c, false);
      for (let k = 1; k + 1 < q.length; k++) for (const p of [q[0], q[k + 1], q[k]]) { pos.push(p[0], height(f, p[0], p[1]) + lift, p[1]); uv.push(p[0] * 0.25, p[1] * 0.25); }
    }
  }
  const g = geo.fromTris(pos, uv);
  if (!bumpy) return g;
  // Smooth normals from the height function
  const n = g.attributes.normal, e = 0.02;
  for (let i = 0; i < n.count; i++) {
    const x = pos[i * 3], z = pos[i * 3 + 2], dx = (height(f, x + e, z) - height(f, x - e, z)) / (2 * e), dz = (height(f, x, z + e) - height(f, x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz);
    n.setXYZ(i, -dx / l, 1 / l, -dz / l);
  }
  return g;
}

// Top-down distance map. r: distance to walls and posts, g: distance to outer edges. Range 0 to 2 units.
function courseMap(C) {
  const [x0, z0, x1, z1] = C.bounds, s = 8, w = Math.ceil((x1 - x0) * s), h = Math.ceil((z1 - z0) * s), d = new Uint8Array(w * h * 4).fill(255);
  const draw = (ch, ax, az, bx, bz, r) => {
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - 2 - r - x0) * s)), i1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx) + 2 + r - x0) * s));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - 2 - r - z0) * s)), j1 = Math.min(h - 1, Math.ceil((Math.max(az, bz) + 2 + r - z0) * s));
    const ex = bx - ax, ez = bz - az, L = ex * ex + ez * ez || 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) / s - ax, z = z0 + (j + 0.5) / s - az, t = Math.max(0, Math.min(1, (x * ex + z * ez) / L));
      const v = Math.max(0, Math.hypot(x - ex * t, z - ez * t) - r) * 127.5, k = (j * w + i) * 4 + ch;
      if (v < d[k]) d[k] = v;
    }
  };
  for (const q of C.segs) if (q.kind !== 'cliff' && !q.when && !q.brk) draw(0, q.ax, q.az, q.bx, q.bz, q.r);
  for (const e of C.edges) draw(1, e.a[0], e.a[2], e.b[0], e.b[2], 0);
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return { t, box: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) };
}

/**
 * Floor material. Extra shader inputs for surf code:
 *   dw: distance to the nearest wall (0 to 2), de: distance to the outer edge (0 to 2), dc: distance to the cup.
 *   marks: tracks that balls leave (soft surfaces only).
 */
export function floorMat(ctx, o = {}) {
  const { surf = '', ao = 0.55, uniforms = {}, soft = false, pars = '', ...rest } = o;
  return mat({
    solid: true, ...rest, uniforms: { ...uniforms, ...ctx.floorU },
    pars: `uniform sampler2D uMap; uniform vec4 uBox; uniform vec3 uCup; ${soft ? 'uniform sampler2D uMarks;' : ''} ${pars}`,
    surf: `vec4 cm = texture2D(uMap, (vWp.xz - uBox.xy) * uBox.zw); float dw = cm.r * 2.0, de = cm.g * 2.0;
      float dc = length(vWp.xz - uCup.xz); if (dc < ${CUP_R.toFixed(2)} && abs(vWp.y - uCup.y) < 0.5) discard;
      ${soft ? `vec2 mu = (vWp.xz - uBox.xy) * uBox.zw; float marks = texture2D(uMarks, mu).r; vec2 me = vec2(0.0035); vec2 mg = vec2(texture2D(uMarks, mu + vec2(me.x, 0.0)).r - marks, texture2D(uMarks, mu + vec2(0.0, me.y)).r - marks);
      normal = normalize(normal + (viewMatrix * vec4(mg.x * 2.2, 0.0, mg.y * 2.2, 0.0)).xyz);` : ''}
      ${surf}
      float aoK = 1.0 - ${ao.toFixed(2)} * pow(sat(1.0 - dw / 0.75), 2.0); diffuseColor.rgb *= aoK;
      diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(0.62, ${CUP_R.toFixed(2)}, dc);`
  });
}

const SPIN = new THREE.Object3D();
const COIN = (() => { let g; return () => (g ||= geo.lathe([[0, -0.045], [0.2, -0.045], [0.2, -0.06], [0.27, -0.06], [0.29, -0.03], [0.29, 0.03], [0.27, 0.06], [0.2, 0.06], [0.2, 0.045], [0, 0.045]], 22)); })();

// Red and white stripes on the floor mean the same in every world: there is no wall here, and a ball can fall.
const STRIPE = 0.36;
let stripes;
const stripeMat = () => (stripes ||= fxMat({ transparent: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  frag: 'float s = fract(vUv.x * 1.25 + vUv.y * 0.45), w = max(fwidth(vUv.x) * 1.25, 0.02); col = mix(vec3(0.95, 0.9, 0.82), vec3(0.85, 0.03, 0.03), smoothstep(0.5 - w, 0.5 + w, s) * smoothstep(1.0, 1.0 - w * 2.0, s)) * (0.4 + 0.6 * uDark.x);' }));

export const ghostMat = () => fxMat({ fog: false, side: THREE.FrontSide, depthWrite: true, uniforms: { uK: { value: 0 }, uC: { value: new THREE.Color(0.25, 0.75, 1) } }, pars: 'uniform float uK; uniform vec3 uC;',
  frag: 'float e = 1.0 - abs(dot(V, normalize(vN))); col = mix(uC, vec3(0.85, 1.0, 1.0), e); alpha = uK * (0.3 + 0.6 * e);' });

// See-through copy of a moving part. It has the same shapes without the glow.
function ghostOf(node) {
  const g = new THREE.Group(), m = ghostMat();
  node.updateMatrixWorld(true);
  node.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.material.transparent) return;
    const c = new THREE.Mesh(o.geometry, m); c.matrixAutoUpdate = false; c.matrix.copy(o.matrixWorld); g.add(c);
    c.renderOrder = 903 - new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(o.matrixWorld).max.y * 0.01; // the top first, so it hides what is below
  });
  g.visible = false;
  return { g, k: m.uniforms.uK };
}

/**
 * style:
 *   floor: { [surface]: material } or function(surface, floor)
 *   side: material, sideDepth, edge(batch, edge): extra detail on outer edges
 *   under(batch, floor, index): what hangs below a floor
 *   rail(batch, seg, length, angle, middle), wall(kind, seg), post(kind, seg), mover(mover)
 *   carry, pad, switch, field, strike: functions that return an Object3D or null
 *   colors: { cup, portal: [a, b], coin }
 */
export class CourseView {
  constructor(ctx, C, style) {
    this.C = C; this.style = style; this.ctx = ctx;
    this.root = new THREE.Group();
    this.parts = []; // { el, node, on }
    this.time = 0;
    const map = courseMap(C);
    this.mapTexture = map.t;
    Object.assign(ctx.floorU, {}); // the shared uniform objects stay, only values change per hole
    this.values = { uMap: map.t, uBox: map.box, uCup: new THREE.Vector3(C.cup.x, C.cup.y, C.cup.z) };
    this.build();
  }

  // Point the shared floor uniforms at this hole.
  activate(marks) {
    for (const k in this.values) this.ctx.floorU[k].value = this.values[k];
    if (marks) this.ctx.floorU.uMarks.value = marks;
  }

  group(el) {
    const id = el.brk || el.id || '', key = `${el.when || ''}|${id}`;
    this.groups ||= new Map();
    if (!this.groups.has(key)) {
      const node = new THREE.Group(), b = new geo.Batch();
      this.root.add(node);
      this.groups.set(key, { node, b });
      if (key !== '|') this.parts.push({ when: el.when, id, node, k: 1, el });
    }
    return this.groups.get(key);
  }

  floorMaterial(f) {
    const s = this.style.floor;
    return typeof s === 'function' ? s(f.surf, f) : s[f.surf] || s.stone;
  }

  build() {
    const { C, style } = this, depth = style.sideDepth ?? 0.5;
    this.tilts = [];
    C.floors.forEach((f, i) => {
      let { b, node } = this.group(f);
      if (f.tilt) { node = new THREE.Group(); node.position.set(f.cx, 0, f.cz); this.root.add(node); b = new geo.Batch(); this.tilts.push({ f, node, b, sx: 0, sz: 0 }); }
      const g = floorGeo(f, C.height, C.bumps, i * 0.0006);
      if (f.tilt) g.translate(-f.cx, 0, -f.cz);
      b.add(g, this.floorMaterial(f));
      style.under?.(b, f, i, f.tilt ? [-f.cx, 0, -f.cz] : [0, 0, 0]);
    });
    for (const e of C.edges) if (!e.f.tilt) this.edge(this.group(e.f).b, e, depth);
    for (const { e, when } of fallEdges(C)) {
      const tilt = this.tilts.find((t) => t.f === e.f);
      this.stripe(tilt ? tilt.b : this.group({ ...e.f, when }).b, e, tilt ? [-e.f.cx, 0, -e.f.cz] : undefined);
    }
    for (const s of C.segs) {
      if (s.kind === 'cliff') continue;
      this.solid(s, (el) => this.group(el));
    }
    this.movers = C.movers.map((m) => {
      const node = new THREE.Group();
      const custom = style.mover?.(m);
      if (custom) node.add(custom);
      if (!custom || custom.userData.more) {
        const b = new geo.Batch(), grab = () => ({ b, node });
        const flat = (f, x, z) => f.y + f.sx * (x - f.ox) + f.sz * (z - f.oz);
        m.floors.forEach((f, i) => { b.add(floorGeo(f, flat, []), this.floorMaterial(f)); style.under?.(b, f, i + 100, [0, 0, 0], m); });
        for (const e of m.edges) this.edge(b, e, Math.min(depth, 0.45));
        for (const s of m.segs) if (s.kind !== 'cliff') this.solid(s, grab);
        b.build(node);
      }
      this.root.add(node);
      const part = { when: m.when, id: m.id, node, k: 1, el: m };
      if (m.when || m.id) this.parts.push(part);
      const ghost = m.motion.some((k) => k.type !== 'once') ? ghostOf(node) : null;
      if (ghost) this.root.add(ghost.g);
      return { m, node, custom, ghost };
    });
    for (const { b, node } of this.groups.values()) b.build(node);
    for (const t of this.tilts) t.b.build(t.node);
    this.extras();
  }

  stripe(b, e, pos) {
    const [ax, , az] = e.a, [bx, , bz] = e.b, len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 0.4), tri = [], uv = [];
    const last = this.lastStripe, from = last && Math.hypot(last.x - ax, last.z - az) < 0.05 ? last.d : 0; // the pattern continues around a curve
    const p = (u, v) => { const x = ax + (bx - ax) * u - e.nx * STRIPE * v, z = az + (bz - az) * u - e.nz * STRIPE * v; tri.push(x, this.C.height(e.f, x, z) + 0.022, z); uv.push(from + len * u, v); };
    for (let i = 0; i < n; i++) { const s = i / n, t = (i + 1) / n; p(s, 0); p(s, 1); p(t, 1); p(s, 0); p(t, 1); p(t, 0); }
    this.lastStripe = { x: bx, z: bz, d: from + len };
    b.add(geo.fromTris(tri, uv), stripeMat(), pos);
  }

  edge(b, e, depth) {
    const { style } = this;
    if (style.edge) style.edge(b, e, depth);
    if (!style.side) return;
    const [ax, ay, az] = e.a, [bx, by, bz] = e.b, d = depth;
    b.add(geo.fromTris([ax, ay, az, bx, by, bz, bx, by - d, bz, ax, ay, az, bx, by - d, bz, ax, ay - d, az]), style.side);
  }

  solid(s, group) {
    const { style } = this, len = Math.hypot(s.bx - s.ax, s.bz - s.az), ang = -Math.atan2(s.bz - s.az, s.bx - s.ax), y = (s.ya + s.yb) / 2;
    const mid = [(s.ax + s.bx) / 2, y, (s.az + s.bz) / 2], tilt = Math.atan2(s.yb - s.ya, len || 1), { b, node } = group(s);
    if (s.kind === 'rail') { style.rail(b, s, len, ang, mid, tilt); return; }
    const made = len < 1e-6 ? style.post?.(s.kind, s, b) : style.wall?.(s.kind, s, len, b);
    if (made?.isObject3D) { made.position.set(...mid); made.rotation.y = ang; node.add(made); }
  }

  extras() {
    const { C, style } = this, c = style.colors || {}, hole = C.hole;
    // Cup, flag, and light
    const cup = new THREE.Group(); cup.position.set(C.cup.x, C.cup.y, C.cup.z);
    const well = new THREE.Mesh(new THREE.CylinderGeometry(CUP_R, CUP_R * 0.92, 0.6, 32, 1, true), fxMat({
      side: THREE.BackSide, transparent: false, depthWrite: true, uniforms: { uC: { value: new THREE.Color(c.cup || '#ffe28a') } }, pars: 'uniform vec3 uC;',
      frag: 'col = mix(vec3(0.004), uC * 1.6, pow(vUv.y, 7.0)) + uC * 0.05;' }));
    well.position.y = -0.3;
    const lip = new THREE.Mesh(geo.torus(CUP_R + 0.02, 0.03, 40, 6), mat({ color: '#fff', emissive: c.cup || '#ffe28a', emissiveIntensity: 1.7, roughness: 0.4 }));
    lip.position.y = 0.01;
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#050404' })); bottom.position.y = -0.5;
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), fxMat({ add: true, uniforms: { uC: { value: new THREE.Color(c.cup || '#ffe28a') } }, pars: 'uniform vec3 uC;',
      frag: 'float r = length(vUv - 0.5) * 2.6; float w = fract(uT * 0.45); alpha = smoothstep(0.07, 0.0, abs(r - 0.44 - w * 0.75)) * (1.0 - w) * 0.8 + smoothstep(0.9, 0.42, r) * 0.22; col = uC;' }));
    ring.position.y = 0.05;
    const beam = fx.shaft(c.cup || '#ffe28a', { r0: 0.4, r1: 0.26, h: 5.8, bright: 0.24, dust: 0.6, tail: 0.35, far: 17 });
    beam.scale.y = -1; beam.position.y = 8;
    cup.add(well, lip, bottom, ring, beam, this.flag(c.flag || '#ff4d5e'));
    this.root.add(cup); this.cup = cup;

    // Coins
    const gold = mat({ color: c.coin || '#ffc93c', metalness: 0.95, roughness: 0.22, emissive: c.coin || '#ffb020', emissiveIntensity: 0.55, rim: ['#fff2c0', 0.8, 2] });
    // All coins are one draw call. A big coin has a glow.
    this.gold = new THREE.InstancedMesh(COIN(), gold, Math.max(1, C.coins.length)); this.gold.castShadow = true; this.gold.frustumCulled = false; this.gold.count = C.coins.length; this.root.add(this.gold);
    this.coins = C.coins.map((p) => { const glow = p.v > 1 && fx.glow(c.coin || '#ffc93c', 2.4, 0.5); if (glow) this.root.add(glow); return { k: 1, glow }; });

    const put = (fn, list, place) => list.map((el, i) => { const o = fn?.(el, i); if (!o) return null; place?.(o, el); this.root.add(o); if (el.when) this.parts.push({ when: el.when, id: '', node: o, k: 1, el }); return o; });
    const pc = c.portal || ['#7ff6ff', '#8a5cff'];
    for (const p of C.portals.filter((q) => !q.isBack)) {
      for (const [at, y, a, b] of [[p.a, p.ya, pc[0], pc[1]], [p.b, p.yb, pc[1], pc[0]]]) {
        const o = style.portal?.(p, a, b) || fx.portal(a, b, p.r);
        o.position.set(at[0], y, at[1]); this.root.add(o);
        if (p.when) this.parts.push({ when: p.when, id: '', node: o, k: 1, el: p });
      }
    }
    this.fieldNodes = put(style.field, hole.fields || []);
    put(style.carry, C.carries);
    put(style.pad, C.pads, (o, p) => o.position.set(p.x, p.y, p.z));
    this.switchNodes = put(style.switch, C.switches, (o, p) => o.position.set(p.x, p.y, p.z));

    // Targets for scheduled explosions
    this.targets = C.strikes.map((s) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), fxMat({ add: true, uniforms: { uC: { value: new THREE.Color(c.danger || '#ff4a2a').multiplyScalar(1.6) } }, pars: 'uniform vec3 uC;',
        frag: 'float r = length(vUv - 0.5) * 2.0; float p = fract(-uT * 0.8); alpha = smoothstep(0.06, 0.0, abs(r - 0.93)) + smoothstep(0.05, 0.0, abs(r - p)) * p * 0.7 + smoothstep(1.0, 0.0, r) * 0.18 + step(0.93, max(abs(cos(atan(vUv.y - 0.5, vUv.x - 0.5) * 2.0)), 0.0)) * smoothstep(1.0, 0.98, r) * step(0.75, r) * 0.6; col = uC;' }));
      m.scale.setScalar(s.r); m.position.set(s.x, C.top(s.x, s.z) + 0.06, s.z); m.visible = false; this.root.add(m);
      const fall = style.strike?.(s); // object that falls from the sky on the target
      if (fall) { fall.visible = false; this.root.add(fall); }
      return { s, m, fall, y: m.position.y };
    });

    // Cards on the course: ice patches and walls
    this.cards = [];
  }

  flag(tint) {
    const g = new THREE.Group(), pole = new THREE.Mesh(geo.cyl(0.035, 0.028, 2.5, 8), mat({ color: '#f4efe6', roughness: 0.4, metalness: 0.2 }));
    pole.castShadow = true;
    const cg = new THREE.PlaneGeometry(1, 0.62, 14, 4); cg.translate(0.5, 0, 0);
    const cloth = new THREE.Mesh(cg, mat({ color: tint, roughness: 0.7, side: THREE.DoubleSide, emissive: tint, emissiveIntensity: 0.25, vert: 'transformed.z += sin(position.x * 7.0 - uT * 6.0) * 0.11 * position.x; transformed.y += sin(position.x * 5.0 - uT * 4.0) * 0.04 * position.x; transformed.y *= 1.0 - position.x * 0.35;' }));
    cloth.position.set(0.02, 2.13, 0);
    g.add(pole, cloth);
    this.flagNode = g;
    return g;
  }

  syncCards(extras) {
    const key = JSON.stringify(extras);
    if (key === this.cardKey) return;
    this.cardKey = key;
    // Keep a wall or ice patch that is still there. The own card (mine) moves while the player places it.
    const old = [...this.cards], same = (p, e) => p.type === e.type && !p.mine === !e.mine && (e.mine || (p.x === e.x && p.z === e.z));
    this.cards = extras.map((e) => {
      const i = old.findIndex((q) => same(q.userData.e, e)), n = i < 0 ? (e.type === 'es' ? icePatch(e.r) : cardWall()) : old.splice(i, 1)[0];
      if (i < 0) { n.userData.born = this.time; this.root.add(n); }
      n.userData.e = e; n.position.set(e.x, this.C.top(e.x, e.z), e.z); n.rotation.y = -(e.a || 0);
      return n;
    });
    for (const n of old) { this.root.remove(n); n.traverse((o) => { if (o.geometry && !o.userData.keep) o.geometry.dispose(); o.material?.dispose?.(); }); }
  }

  // clock: hole time. st: hole state (flags, broken, taken, extras, round).
  // ahead: seconds from now that the see-through copies show. fade: 0 hides them.
  update(dt, clock, st, ahead = 0, fade = 0) {
    const { C } = this;
    this.time += dt;
    for (const p of this.parts) {
      const on = isOn(p, st.flags) && !(p.id && st.broken[p.id]);
      p.k += ((on ? 1 : 0) - p.k) * Math.min(1, dt * 7);
      p.node.visible = p.k > 0.02;
      if (p.el?.poly || p.el?.brk) p.node.position.y = (1 - p.k) * -2.5; else p.node.scale.setScalar(Math.max(0.001, p.k));
    }
    const o = {};
    for (const { m, node, custom, ghost } of this.movers) {
      pose(m, clock, st.flags, o);
      node.position.set(o.x, o.y, o.z); node.rotation.y = -o.a;
      custom?.userData.update?.(dt, clock, st, o);
      if (!ghost) continue;
      const { x, z, a } = o; pose(m, clock + ahead, st.flags, o);
      ghost.k.value = fade * Math.min(1, (Math.hypot(o.x - x, o.z - z) + Math.abs(o.a - a) * 2) / 0.5); // no copy on top of the part itself
      ghost.g.visible = ghost.k.value > 0.01 && node.visible;
      ghost.g.position.set(o.x, o.y, o.z); ghost.g.rotation.y = -o.a;
    }
    this.coins.forEach((c, i) => {
      const on = !st.taken.includes(i), p = C.coins[i], big = p.v > 1;
      c.k += ((on ? 1 : 0) - c.k) * Math.min(1, dt * 9);
      const k = (c.k > 0.03 ? (on ? c.k : 1 + (1 - c.k) * 0.6) : 0) * (big ? 1.75 : 1);
      SPIN.position.set(p.x, p.y + (big ? 0.62 : 0.42) + Math.sin(this.time * 2 + i) * 0.06 + (on ? 0 : (1 - c.k) * 1.2), p.z); SPIN.rotation.set(Math.PI / 2, 0, this.time * (big ? -1.6 : -2.4) - i); SPIN.scale.setScalar(k); SPIN.updateMatrix(); this.gold.setMatrixAt(i, SPIN.matrix);
      if (c.glow) { c.glow.position.copy(SPIN.position); c.glow.visible = on; }
    });
    this.gold.instanceMatrix.needsUpdate = true;
    for (const { s, m, fall, y } of this.targets) {
      const left = s.t - (clock - st.t), on = strikeOn(C.hole, s, st);
      m.visible = on && left > 0;
      if (fall && (fall.visible = on && left > 0 && left < 1.6)) { fall.position.set(s.x + left * 7, y + left * 19, s.z + left * 12); fall.rotation.set(left * 5, left * 4, 0); }
    }
    for (const c of this.cards) { const k = Math.min(1, (this.time - c.userData.born) * 4); c.scale.set(1, c.userData.flat ? 1 : k * (2 - k), 1); if (c.userData.flat) c.scale.set(k, 1, k); }
    this.syncCards(st.extras);
  }

  // Tilting floors follow the balls, like in the engine.
  tilt(dt, balls) {
    for (const t of this.tilts) {
      let tx = 0, tz = 0;
      for (const b of balls) if (b.on && Math.hypot(b.x - t.f.cx, b.z - t.f.cz) < (t.f.round?.[2] ?? 2) + 0.1 && Math.abs(b.y - t.f.y) < 1) { tx += b.x - t.f.cx; tz += b.z - t.f.cz; }
      const l = Math.hypot(tx, tz), k = l ? Math.min(t.f.tilt.max, l * t.f.tilt.k) / l : 0, w = Math.min(1, dt * 3);
      t.sx += (-tx * k - t.sx) * w; t.sz += (-tz * k - t.sz) * w;
      t.node.rotation.set(Math.atan(t.sz), 0, -Math.atan(t.sx));
      t.node.position.y = t.f.y * (1 - Math.cos(t.node.rotation.x));
    }
  }

  liquid(clock, st) { return liquidLevel(this.C.hole, clock, st.flags); }

  dispose() {
    this.mapTexture.dispose();
    this.root.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
  }
}

export function icePatch(r) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2), fxMat({ frag: `
    float d = length(vUv - 0.5) * 2.0, n = nz(vWp.xz * 0.16).g, f = nz(vWp.xz * 0.5).b; vec3 N = normalize(vec3((f - 0.5) * 0.3, 1.0, (n - 0.5) * 0.3));
    float s = pow(sat(dot(reflect(-V, N), uFogC.xyz)), 40.0), fr = pow(1.0 - sat(dot(N, V)), 3.0);
    col = mix(vec3(0.35, 0.72, 0.95), vec3(0.85, 0.97, 1.0), smoothstep(0.35, 0.1, abs(n - 0.4)) * 0.6 + fr * 0.6) * (0.5 + 0.7 * uDark.x) + s * 2.0 + smoothstep(0.93, 0.985, d) * vec3(0.5, 0.9, 1.0);
    alpha = smoothstep(1.0, 0.96 - n * 0.08, d) * 0.72;` }));
  m.position.y = 0.03; m.renderOrder = 904;
  const g = new THREE.Group(); g.add(m); g.userData.flat = true;
  return g;
}

/** Bomb of a card. It lies on its target with a lit fuse. */
export function cardBomb() {
  const g = new THREE.Group(), b = new geo.Batch(), iron = mat({ color: '#4a5070', roughness: 0.3, metalness: 0.3, rim: ['#ffb070', 1.6, 2], solid: true });
  b.add(geo.ball(0.42, 26, 18), iron, [0, 0.42, 0]); b.add(geo.cyl(0.15, 0.15, 0.14, 14), iron, [0, 0.8, 0]); b.build(g);
  const spark = fx.glow('#ffb52e', 1.1, 2.6); spark.position.set(0.05, 1.08, 0); g.add(spark);
  g.userData.update = (T) => spark.scale.setScalar(0.8 + 0.35 * Math.abs(Math.sin(T * 23) * Math.sin(T * 9.1)));
  return g;
}

/** Line of moving arrows from a ball to the hole, for the Magnet card. */
export function pullLine(a, c) {
  const len = Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z), m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, len).rotateX(-Math.PI / 2), fxMat({ add: false, fog: false, depthTest: false, uniforms: { uL: { value: len }, uK: { value: 0 } }, pars: 'uniform float uL, uK;',
    frag: 'float x = abs(vUv.x - 0.5) * 2.0, y = vUv.y * uL * 1.6, s = fract(y + x * 0.55 + uT * 2.4); alpha = smoothstep(0.42, 0.34, s) * smoothstep(1.0, 0.8, x) * step(1.0 - vUv.y, uK); col = mix(vec3(1.0, 0.25, 0.38), vec3(1.0, 0.85, 0.75), smoothstep(0.3, 0.0, s)) * 1.6;' }));
  m.position.set((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2); m.lookAt(c.x, c.y, c.z); m.renderOrder = 963;
  return m;
}

let brick;
export function cardWall() {
  const g = new THREE.Group(), b = new geo.Batch();
  brick ||= mat({ color: '#ffffff', vertexColors: true, roughness: 0.75, rim: ['#ffd9a0', 0.5] });
  const m = brick.clone(); m.onBeforeCompile = brick.onBeforeCompile; m.customProgramCacheKey = brick.customProgramCacheKey;
  for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) {
    const w = 0.54, x = (i - 2) * w + (r % 2 ? 0.27 : 0) - 0.13;
    if (Math.abs(x) < 1.35) b.add(geo.box(w - 0.03, 0.28, 0.34, 0.04), m, [x, r * 0.3, 0], 0, 1, ['#e8703a', '#d85a30', '#f0854a'][(i + r * 2) % 3]);
  }
  b.build(g);
  return g;
}
