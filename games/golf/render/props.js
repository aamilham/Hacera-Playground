// Shared props that several worlds use: foliage, birds, cloth, chains of lights.
import { THREE, fxMat, mat, mulberry } from './gl.js';
import * as geo from './geo.js';

/** Leaf material for leafBall geometry. Light from behind shines through. */
export function leafMat({ color = '#5f8f3a', tip = '#c8d86a', glow = 0.6, sway = 0.05, cut = 0.5 } = {}) {
  return mat({
    color: '#ffffff', roughness: 0.75, side: THREE.DoubleSide, vertexColors: true,
    uniforms: { uL1: { value: new THREE.Color(color) }, uL2: { value: new THREE.Color(tip) } },
    vpars: 'varying vec2 vLuv; varying vec3 vLn;', pars: 'varying vec2 vLuv; varying vec3 vLn; uniform vec3 uL1, uL2;',
    vert: `vLuv = uv; vLn = normalize((viewMatrix * vec4(mat3(modelMatrix) * normal, 0.0)).xyz); transformed += vec3(sin(uT * 1.7 + wp0.x * 1.3 + wp0.z), sin(uT * 2.3 + wp0.z * 2.0) * 0.5, cos(uT * 1.4 + wp0.y)) * ${sway.toFixed(3)};`,
    surf: `vec2 q = (vLuv - 0.5) * 2.0; float a = atan(q.y, q.x), r = length(q); float leaf = r - ${cut.toFixed(2)} - 0.42 * abs(sin(a * 2.5 + nz(vLuv * 0.02).a * 6.0)); if (leaf > 0.0) discard;
      normal = normalize(vLn); wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); diffuseColor.rgb = mix(uL1, uL2, sat(wn.y * 0.6 + 0.35 + (nz(vWp.xz * 0.2).r - 0.5))) * vColor.rgb;
      float th = pow(sat(dot(normalize(vWp - cameraPosition), uFogC.xyz)), 3.0); totalEmissiveRadiance += diffuseColor.rgb * uFogB.rgb * th * ${glow.toFixed(2)} * uDark.x;`
  });
}

/** A clump of leaves: quads on a sphere shell with round normals. */
export function leafBall(seed, r = 1, n = 60, size = 0.55, squash = 0.75) {
  const rand = mulberry(seed * 31 + 3), pos = [], nor = [], uv = [], col = [];
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const z = rand() * 2 - 1, a = rand() * 6.283, k = Math.sqrt(1 - z * z), d = [Math.cos(a) * k, z, Math.sin(a) * k], m = r * (0.72 + rand() * 0.34), s = size * (0.7 + rand() * 0.6) * 0.5;
    q.setFromEuler(new THREE.Euler(rand() * 6.3, rand() * 6.3, rand() * 6.3));
    const c = 0.6 + rand() * 0.4 + d[1] * 0.18;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      v.set(x * s, y * s, 0).applyQuaternion(q);
      pos.push(d[0] * m + v.x, d[1] * m * squash + v.y, d[2] * m + v.z); nor.push(...d); uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5); col.push(c, c, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Tree with a bent trunk and leaf clumps. Adds to a batch. */
export function tree(b, bark, leaves, [x, y, z], { h = 2.6, seed = 1, spread = 1.1, clumps = 6, size = 0.9, tint } = {}) {
  const rand = mulberry(seed * 77 + 1), lean = (rand() - 0.5) * 0.8, m = geo.matrix([x, y, z], rand() * 6.3);
  const top = [lean, h * 0.72, (rand() - 0.5) * 0.6];
  b.add(geo.tube([[0, -0.1, 0], [lean * 0.2, h * 0.25, 0.1], [lean * 0.7, h * 0.5, -0.05], top], (t) => 0.17 * h * 0.4 * (1 - t * 0.6), 10, 6), bark, m);
  for (let i = 0; i < clumps; i++) {
    const a = (i / clumps) * 6.283 + rand(), r = spread * (0.4 + rand() * 0.6), c = [top[0] + Math.cos(a) * r, h * (0.78 + rand() * 0.3), top[2] + Math.sin(a) * r];
    b.add(geo.tube([top, [(top[0] + c[0]) / 2, (top[1] + c[1]) / 2 + 0.1, (top[2] + c[2]) / 2], c], (t) => 0.06 * (1.2 - t), 5, 5), bark, m);
    b.add(leafBall(seed * 10 + i, size * (0.7 + rand() * 0.5), 46, size * 0.62), leaves, m.clone().multiply(geo.matrix(c)), 0, 1, tint);
  }
}

/** Grass blades. The blade height is in uv.y, so the wind bends only the tips. */
export const grassMat = ({ color = '#38541f', tip = '#b8c456', glow = 0.8 } = {}) => mat({
  color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide, vertexColors: true, uniforms: { uL1: { value: new THREE.Color(color) }, uL2: { value: new THREE.Color(tip) } },
  vpars: 'varying float vH;', pars: 'varying float vH; uniform vec3 uL1, uL2;', vert: 'vH = uv.y; transformed.xz += vec2(sin(uT * 1.8 + wp0.x * 0.9 + wp0.z * 0.6), cos(uT * 1.3 + wp0.z)) * 0.07 * vH * vH;',
  surf: `diffuseColor.rgb = mix(uL1, uL2, vH) * vColor.rgb * (0.6 + 0.8 * nz(vWp.xz * 0.13).b); normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); float th = pow(sat(dot(normalize(vWp - cameraPosition), uFogC.xyz)), 3.0); totalEmissiveRadiance += diffuseColor.rgb * uFogB.rgb * th * vH * ${glow.toFixed(2)} * uDark.x;`
});
const blades = [];
/** Adds grass blades to a batch: at(rand) returns [x, y, z], or null to skip. */
export function grass(b, material, n, at, seed = 1, size = 0.34) {
  if (!blades.length) for (let s = 0; s < 6; s++) {
    const r = mulberry(s + 40), pos = [], uv = [];
    for (let i = 0; i < 9; i++) { const a = r() * 6.283, d = r() * 0.35, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.6 + r() * 0.8, w = 0.07, q = r() * 6.283, l = 0.25 + r() * 0.35; pos.push(x - Math.cos(q) * w, 0, z - Math.sin(q) * w, x + Math.cos(q) * w, 0, z + Math.sin(q) * w, x + Math.cos(a) * l, h, z + Math.sin(a) * l); uv.push(0, 0, 1, 0, 0.5, 1); }
    blades.push(geo.fromTris(pos, uv));
  }
  const rand = mulberry(seed * 13 + 7);
  for (let i = 0; i < n; i++) { const p = at(rand); if (p) b.add(blades[i % 6], material, p, rand() * 6.3, size * (0.6 + rand() * 0.8)); }
}

/** Flock that flies in a circle. */
export function birds({ n = 14, center = [0, 14, 60], radius = 18, size = 0.7, color = '#2a1830', speed = 0.12 } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.3, 1, 0, -0.15, 0, 0, 0.35, -1, 0, -0.15, 0, 0, -0.3], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); g.computeVertexNormals();
  const m = new THREE.InstancedMesh(g, fxMat({ transparent: false, depthWrite: true, uniforms: { uC: { value: new THREE.Color(color) } }, pars: 'uniform vec3 uC;',
    vert: `float id = instanceMatrix[3][0]; float a = uT * ${speed.toFixed(3)} + id * 0.35; float rr = ${radius.toFixed(1)} + sin(id * 7.0) * 4.0;
      p.y += abs(p.x) * sin(uT * (6.0 + sin(id) * 2.0) + id) * 0.7; p *= ${size.toFixed(2)}; vec3 fw = vec3(-sin(a), 0.0, cos(a)), rt = vec3(cos(a), 0.0, sin(a));
      p = vec3(${center.map((v) => v.toFixed(1)).join()}) + vec3(cos(a) * rr, sin(id * 3.0 + uT * 0.3) * 2.0, sin(a) * rr) + rt * p.x + vec3(0.0, p.y, 0.0) + fw * p.z; M = mat4(1.0);`,
    frag: 'col = uC;' }), n);
  for (let i = 0; i < n; i++) m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i + 0.5, 0, 0));
  m.frustumCulled = false;
  return m;
}

/** Hanging cloth that moves in the wind. The top edge is at y = 0. */
export function cloth(w, h, material) {
  const g = new THREE.PlaneGeometry(w, h, 4, 10); g.translate(0, -h / 2, 0);
  const m = new THREE.Mesh(g, material); m.castShadow = true;
  return m;
}
export const clothMat = (o) => mat({ side: THREE.DoubleSide, roughness: 0.8, vert: 'float ck = -position.y; transformed.z += sin(ck * 2.6 - uT * 2.4 + wp0.x * 2.0 + wp0.z) * 0.1 * ck; transformed.x += sin(ck * 1.8 - uT * 1.7 + wp0.z) * 0.04 * ck;', ...o });

/** Rope between two points with a sag. Returns [geometry, points]. */
export function rope(a, b, sag = 0.6, r = 0.02, n = 9) {
  const pts = Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t]; });
  return [geo.tube(pts, r, 14, 4), pts];
}
