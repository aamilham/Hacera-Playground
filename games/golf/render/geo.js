// Procedural geometry. Every builder returns a non-indexed BufferGeometry with position, normal, and uv.
import { THREE, mulberry } from './gl.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = V(0, 0, 0), S = V(1, 1, 1);

export function fromTris(pos, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); else boxUV(g);
  return g;
}

// Non-indexed copy. crease: largest angle (radians) that stays smooth. 0 gives flat shading.
export function flat(geo, crease = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  g.computeVertexNormals();
  if (!crease) return g;
  const p = g.attributes.position.array, n = g.attributes.normal.array, map = new Map(), dot = Math.cos(crease);
  const key = (i) => `${Math.round(p[i * 3] * 1e3)},${Math.round(p[i * 3 + 1] * 1e3)},${Math.round(p[i * 3 + 2] * 1e3)}`;
  const area = [];
  for (let i = 0; i < p.length / 3; i += 3) {
    const ax = p[i * 3 + 3] - p[i * 3], ay = p[i * 3 + 4] - p[i * 3 + 1], az = p[i * 3 + 5] - p[i * 3 + 2];
    const bx = p[i * 3 + 6] - p[i * 3], by = p[i * 3 + 7] - p[i * 3 + 1], bz = p[i * 3 + 8] - p[i * 3 + 2];
    const N = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    for (let j = 0; j < 3; j++) { area.push(N); const k = key(i + j); (map.get(k) || map.set(k, []).get(k)).push(i + j); }
  }
  const src = n.slice(), out = new Float32Array(n.length);
  for (let i = 0; i < p.length / 3; i++) {
    let x = 0, y = 0, z = 0;
    for (const j of map.get(key(i))) {
      if (src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2] < dot) continue;
      x += area[j][0]; y += area[j][1]; z += area[j][2];
    }
    const l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

// Box projection: choose the texture plane from the face normal. s: tiles per unit.
export function boxUV(g, s = 0.25, ox = 0, oz = 0) {
  const p = g.attributes.position.array, uv = new Float32Array((p.length / 3) * 2);
  for (let i = 0; i < p.length / 9; i++) {
    const a = i * 9;
    const ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2], vx = p[a + 6] - p[a], vy = p[a + 7] - p[a + 1], vz = p[a + 8] - p[a + 2];
    const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
    for (let j = 0; j < 3; j++) {
      const x = p[a + j * 3] + ox, y = p[a + j * 3 + 1], z = p[a + j * 3 + 2] + oz, k = i * 6 + j * 2;
      if (ny >= nx && ny >= nz) { uv[k] = x * s; uv[k + 1] = z * s; } else if (nx >= nz) { uv[k] = z * s; uv[k + 1] = y * s; } else { uv[k] = x * s; uv[k + 1] = y * s; }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// Box with chamfered edges, so that edges catch the light. The origin is the center of the bottom.
export function box(w, h, d, c = 0.04) {
  c = Math.min(c, w / 2.01, h / 2.01, d / 2.01);
  const x = w / 2, y = h / 2, z = d / 2, pos = [];
  const quad = (a, b, e, f) => pos.push(...a, ...b, ...e, ...a, ...e, ...f);
  const ax = [[0, 1, 2], [1, 2, 0], [2, 0, 1]], H = [x, y, z];
  for (const [i, j, k] of ax) for (const s of [1, -1]) {
    const mk = (u, v) => { const q = []; q[i] = s * H[i]; q[j] = u * (H[j] - c); q[k] = v * (H[k] - c); return q; };
    const q = [mk(-1, -1), mk(1, -1), mk(1, 1), mk(-1, 1)];
    if (s > 0) quad(...q); else quad(q[3], q[2], q[1], q[0]);
    // Edge between +/- i and +/- j
    for (const t of [1, -1]) {
      const e = (v, side) => { const r = []; r[i] = s * (side ? H[i] : H[i] - c); r[j] = t * (side ? H[j] - c : H[j]); r[k] = v * (H[k] - c); return r; };
      if (s * t > 0) quad(e(-1, 1), e(-1, 0), e(1, 0), e(1, 1)); else quad(e(1, 1), e(1, 0), e(-1, 0), e(-1, 1));
    }
  }
  for (const a of [1, -1]) for (const b of [1, -1]) for (const e of [1, -1]) {
    const A = [a * x, b * (y - c), e * (z - c)], B = [a * (x - c), b * y, e * (z - c)], D = [a * (x - c), b * (y - c), e * z];
    if (a * b * e > 0) pos.push(...A, ...B, ...D); else pos.push(...A, ...D, ...B);
  }
  const g = fromTris(pos);
  g.translate(0, y, 0);
  return g;
}

// Turned shape. pts: [radius, y] from bottom to top. Sharp corners stay sharp.
export function lathe(pts, seg = 20, crease = 0.6) {
  const pos = [];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2, [r0, y0] = pts[i], [r1, y1] = pts[i + 1];
    const p = (r, t, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
    const A = p(r0, a, y0), B = p(r0, b, y0), D = p(r1, b, y1), F = p(r1, a, y1);
    if (r0 > 1e-5) pos.push(...A, ...D, ...B);
    if (r1 > 1e-5) pos.push(...A, ...F, ...D);
  }
  return boxUV(flat(fromTris(pos), crease));
}

export const cyl = (r0, r1, h, seg = 16) => lathe([[0, 0], [r0, 0], [r1, h], [0, h]], seg, 0.7);
export const ball = (r, w = 16, h = 10) => { const g = new THREE.SphereGeometry(r, w, h).toNonIndexed(); return g; };
export const torus = (r, t, seg = 24, tube = 8) => { const g = new THREE.TorusGeometry(r, t, tube, seg).toNonIndexed(); g.rotateX(Math.PI / 2); return g; };

// Tube along points [[x, y, z], ...]. r can be a number or a function of 0..1.
export function tube(pts, r = 0.1, seg = 24, rad = 7) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
  const f = typeof r === 'function' ? r : () => r, fr = curve.computeFrenetFrames(seg), rows = [];
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), row = [];
    for (let k = 0; k <= rad; k++) {
      const a = (k / rad) * Math.PI * 2, q = c.clone().addScaledVector(fr.normals[i], Math.cos(a) * f(i / seg)).addScaledVector(fr.binormals[i], Math.sin(a) * f(i / seg));
      row.push(q.toArray());
    }
    rows.push(row);
  }
  const pos = [], uv = [];
  for (let i = 0; i < seg; i++) for (let k = 0; k < rad; k++) {
    const [A, B, D, F] = [rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]];
    pos.push(...A, ...D, ...B, ...A, ...F, ...D);
    const u0 = i / seg, u1 = (i + 1) / seg, v0 = k / rad, v1 = (k + 1) / rad;
    uv.push(u0, v0, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1);
  }
  const g = flat(fromTris(pos, uv), 1.2);
  return g;
}

// Flat outline [[x, y], ...] with depth and a bevel. It stands in the XY plane.
export function extrude(outline, depth, bevel = 0.03, holes = []) {
  const sh = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  return boxUV(flat(g, 0.5));
}

// Faceted rock: a sphere cut by random planes, plus noise.
export function rock(seed, r = 1, o = {}) {
  const { cuts = 14, detail = 3, squash = 1, rough = 0.06, crease = 0.35 } = o, rand = mulberry(seed * 7919 + 13);
  const planes = Array.from({ length: cuts }, () => { const z = rand() * 2 - 1, a = rand() * 6.283, q = Math.sqrt(1 - z * z); return [Math.cos(a) * q, z, Math.sin(a) * q, 0.62 + rand() * 0.34]; });
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  const ph = [rand() * 9, rand() * 9, rand() * 9];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let k = 1;
    for (const [a, b, c, h] of planes) { const d = x * a + y * b + z * c; if (d > 0) k = Math.min(k, h / d); }
    k *= 1 + rough * (Math.sin(x * 5 + ph[0]) * Math.sin(y * 6 + ph[1]) + Math.sin(z * 7 + ph[2]) * 0.6);
    p.setXYZ(i, x * k * r, y * k * r * squash, z * k * r);
  }
  return boxUV(flat(g, crease));
}

// Hanging rock below a platform. outline: [[x, z], ...]. It narrows down to a ragged point.
export function underside(outline, depth = 5, seed = 1, o = {}) {
  const rand = mulberry(seed * 101 + 5), { rows = 6, spread = 0.12, top = 0 } = o, pts = [];
  const n0 = outline.length;
  for (let i = 0; i < n0; i++) {
    const a = outline[i], b = outline[(i + 1) % n0], len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(len / 1.1));
    for (let j = 0; j < k; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  const n = pts.length, cx = pts.reduce((s, p) => s + p[0], 0) / n, cz = pts.reduce((s, p) => s + p[1], 0) / n;
  const tx = cx + (rand() - 0.5) * 1.2, tz = cz + (rand() - 0.5) * 1.2, wob = Array.from({ length: n }, () => rand());
  const ring = [];
  for (let r = 0; r <= rows; r++) {
    const f = r / rows, s = r === 0 ? 1 : (1 + spread * Math.sin(f * 3)) * Math.pow(1 - f, 0.72);
    ring.push(pts.map((p, i) => {
      const w = wob[i] * 0.5 + wob[(i + r) % n] * 0.5, k = s * (r === 0 ? 1 : 0.8 + w * 0.42), m = f * f;
      return [cx + (p[0] - cx) * k + (tx - cx) * m, top - depth * f * (r === rows ? 1 : 0.72 + w * 0.5), cz + (p[1] - cz) * k + (tz - cz) * m];
    }));
  }
  const pos = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = ring[r][i], B = ring[r][j], D = ring[r + 1][j], F = ring[r + 1][i];
    pos.push(...A, ...B, ...D, ...A, ...D, ...F);
  }
  return boxUV(flat(fromTris(pos), 0.3));
}

// Multiply vertex colors: fn(x, y, z, nx, ny, nz) returns a THREE.Color, a number, or [r, g, b].
export function paint(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const q = fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
    if (typeof q === 'number') c.fill(q, i * 3, i * 3 + 3); else c.set(q.isColor ? [q.r, q.g, q.b] : q, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export function matrix(pos = [0, 0, 0], rot = 0, scale = 1) {
  E.set(...(typeof rot === 'number' ? [0, rot, 0] : rot)); Q.setFromEuler(E);
  if (typeof scale === 'number') S.set(scale, scale, scale); else S.set(...scale);
  return new THREE.Matrix4().compose(P.set(...pos), Q, S);
}

/**
 * Collects many small shapes and merges them into one mesh for each material.
 *   b.add(geometry, material, [x, y, z], rotationYOr[x, y, z], scale, tint)
 */
export class Batch {
  constructor(o = {}) { this.sets = new Map(); this.uv = o.uv ?? 0; }
  add(g, material, pos, rot, scale, tint) {
    const m = pos && pos.isMatrix4 ? pos : matrix(pos, rot, scale);
    if (!this.sets.has(material)) this.sets.set(material, []);
    this.sets.get(material).push([g, m, tint === undefined ? [1, 1, 1] : new THREE.Color(tint).toArray()]);
    return this;
  }
  // Adds meshes to parent. cast and receive control shadows.
  build(parent, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [material, list] of this.sets) {
      let n = 0;
      for (const [g] of list) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Uint8Array(n * 4);
      let o = 0;
      const nm = new THREE.Matrix3(), v = V(0, 0, 0);
      for (const [g, m, tint] of list) {
        const p = g.attributes.position, q = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color, flip = m.determinant() < 0;
        nm.getNormalMatrix(m);
        for (let i = 0; i < p.count; i++) {
          const s = flip ? i - (i % 3) + (2 - (i % 3)) : i, k = o + i;
          v.fromBufferAttribute(p, s).applyMatrix4(m).toArray(pos, k * 3);
          v.fromBufferAttribute(q, s).applyMatrix3(nm).normalize().toArray(nor, k * 3);
          if (u) { uv[k * 2] = u.getX(s); uv[k * 2 + 1] = u.getY(s); }
          for (let j = 0; j < 3; j++) col[k * 4 + j] = Math.min(255, Math.max(0, (c ? c.array[s * 3 + j] : 1) * tint[j] * 255));
          col[k * 4 + 3] = 255;
        }
        o += p.count;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (material.vertexColors) g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = cast && !material.transparent; mesh.receiveShadow = receive && !material.transparent;
      parent.add(mesh); out.push(mesh);
    }
    this.sets.clear();
    return out;
  }
}

// Many copies of one shape. list: [[pos, rot, scale, tint], ...]
export function scatter(parent, g, material, list, { cast = true, receive = true } = {}) {
  const mesh = new THREE.InstancedMesh(g, material, list.length);
  list.forEach(([p, r, s, tint], i) => { mesh.setMatrixAt(i, matrix(p, r, s)); if (tint !== undefined) mesh.setColorAt(i, new THREE.Color(tint)); });
  mesh.castShadow = cast; mesh.receiveShadow = receive;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}
