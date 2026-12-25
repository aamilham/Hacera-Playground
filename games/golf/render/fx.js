// Reusable effects: particles, bursts, rings, portals, trails, shafts, water, and lava.
import { THREE, fxMat, mulberry } from './gl.js';

const RGB = (c, k = 1) => new THREE.Color(c).multiplyScalar(k);

/**
 * Ambient particles, moved fully on the GPU.
 * n, size, box [w, h, d], center [x, y, z], vel [x, y, z], wander, color, color2, bright, twinkle, shape: 'dot' | 'flake' | 'streak' | 'bubble' | 'petal'
 */
export function particles(o) {
  const { n = 200, size = 0.08, box = [30, 12, 40], center = [0, 4, 12], vel = [0, 0.2, 0], wander = 0.6, color = '#fff', color2 = color, bright = 1, twinkle = 0, shape = 'dot', add = true, stretch = 1, follow = false } = o;
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), rand = mulberry(o.seed ?? 3);
  g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.setAttribute('normal', q.attributes.normal);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => rand()), 4));
  g.instanceCount = n;
  const shapes = {
    dot: 'float r = length(vUv - 0.5) * 2.0; alpha = pow(sat(1.0 - r), 2.0);',
    flake: 'float r = length(vUv - 0.5) * 2.0; alpha = smoothstep(1.0, 0.35, r);',
    streak: 'alpha = sat(1.0 - abs(vUv.x - 0.5) * 2.0) * smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.8, vUv.y);',
    bubble: 'float r = length(vUv - 0.5) * 2.0; alpha = smoothstep(1.0, 0.9, r) * (0.15 + 0.85 * smoothstep(0.6, 0.95, r)) + smoothstep(0.25, 0.0, length(vUv - vec2(0.33, 0.67))) ;',
    petal: 'vec2 q = (vUv - 0.5) * 2.0; alpha = smoothstep(1.0, 0.8, length(q * vec2(1.0, 1.7 + q.x * 0.6)));'
  };
  const m = fxMat({
    add, vpars: 'attribute vec4 seed; uniform vec3 uBox, uCenter, uVel; uniform vec4 uP; varying vec4 vS;', pars: 'uniform vec3 uC1, uC2; uniform vec4 uP; varying vec4 vS;',
    uniforms: { uBox: { value: new THREE.Vector3(...box) }, uCenter: { value: new THREE.Vector3(...center) }, uVel: { value: new THREE.Vector3(...vel) }, uP: { value: new THREE.Vector4(size, wander, twinkle, stretch) }, uC1: { value: RGB(color, bright) }, uC2: { value: RGB(color2, bright) } },
    vert: `vS = seed;
      vec3 c = seed.xyz * uBox + uVel * uT * (0.6 + seed.w * 0.8);
      c += vec3(sin(uT * (0.3 + seed.w) + seed.x * 40.0), sin(uT * (0.2 + seed.y * 0.5) + seed.z * 40.0) * 0.5, cos(uT * (0.35 + seed.z) + seed.y * 40.0)) * uP.y;
      vec3 b = mod(c, uBox) - uBox * 0.5; vec3 at = b + uCenter;
      vec3 e = abs(b) / uBox * 2.0; vS.w = (1.0 - pow(max(e.x, max(e.y, e.z)), 6.0)) * mix(1.0, 0.5 + 0.5 * sin(uT * (2.0 + seed.x * 4.0) + seed.y * 60.0), uP.z);
      float s = uP.x * (0.45 + seed.w * 1.1);
      vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      ${shape === 'streak' ? 'up = normalize(uVel); rt = normalize(cross(up, at - cameraPosition));' : ''}
      ${shape === 'petal' ? 'float ro = uT * (1.0 + seed.x * 2.0) + seed.y * 30.0; vec3 r2 = rt * cos(ro) + up * sin(ro); up = (up * cos(ro) - rt * sin(ro)) * sin(ro * 0.7); rt = r2;' : ''}
      p = at + rt * position.x * s + up * position.y * s * uP.w; M = mat4(1.0);`,
    frag: `${shapes[shape]} alpha *= vS.w * smoothstep(1.5, 4.0, length(vWp - cameraPosition)); col = mix(uC1, uC2, vS.x); if (alpha < 0.004) discard;`
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 950;
  mesh.userData.center = m.uniforms.uCenter.value; mesh.userData.follow = follow;
  mesh.userData.count = n;
  return mesh;
}

/** Pool of short-lived sparks. The vertex shader moves them. */
export class Bursts {
  constructor(parent, n = 700) {
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = q.index; for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, q.attributes[k]);
    this.n = n; this.i = 0;
    const at = (s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.a = { o: at(4), v: at(4), c: at(4) }; // origin + birth, velocity + life, color + size
    g.setAttribute('aO', this.a.o); g.setAttribute('aV', this.a.v); g.setAttribute('aC', this.a.c);
    this.a.o.array.fill(-999);
    g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, fxMat({
      add: true, vpars: 'attribute vec4 aO, aV, aC; varying vec4 vC;', pars: 'varying vec4 vC;',
      vert: `float age = uT - aO.w, u = age / max(abs(aV.w), 0.01); float g = aV.w < 0.0 ? 0.0 : 9.0;
        vec3 c = aO.xyz + aV.xyz * (1.0 - exp(-age * 2.2)) / 2.2 - vec3(0.0, g * age * age * 0.35, 0.0);
        float s = u >= 0.0 && u < 1.0 ? aC.w * (1.0 - u * u) : 0.0; vC = vec4(aC.rgb, 1.0 - u);
        p = c + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * s; M = mat4(1.0);`,
      frag: 'float r = length(vUv - 0.5) * 2.0; alpha = pow(sat(1.0 - r), 1.6) * vC.a; col = vC.rgb;', fog: false
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 960;
    parent.add(this.mesh);
  }
  // o: { n, color, bright, speed, up, life, size, spread, gravity }
  add([x, y, z], time, o = {}) {
    const { n = 24, bright = 3, speed = 3, up = 2, life = 0.8, size = 0.14, spread = 0.1, gravity = true, dir } = o, c = RGB(o.color || '#fff', bright), c2 = RGB(o.color2 || o.color || '#fff', bright);
    for (let k = 0; k < n; k++) {
      const i = this.i; this.i = (i + 1) % this.n;
      const a = Math.random() * 6.283, s = speed * (0.35 + Math.random() * 0.8), m = Math.random(), t = 1 - Math.random() * 0.4;
      this.a.o.setXYZW(i, x + Math.cos(a) * spread, y + Math.random() * spread, z + Math.sin(a) * spread, time);
      this.a.v.setXYZW(i, Math.cos(a) * s + (dir ? dir[0] : 0), up * (0.3 + Math.random()) + (dir ? dir[1] : 0), Math.sin(a) * s + (dir ? dir[2] : 0), life * t * (gravity ? 1 : -1));
      this.a.c.setXYZW(i, c.r + (c2.r - c.r) * m, c.g + (c2.g - c.g) * m, c.b + (c2.b - c.b) * m, size * (0.5 + Math.random()));
    }
    for (const k in this.a) this.a[k].needsUpdate = true;
  }
}

/** Pool of flat expanding rings and flashes on the ground. */
export class Rings {
  constructor(parent, n = 14) {
    const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2);
    this.list = Array.from({ length: n }, () => {
      const m = new THREE.Mesh(g, fxMat({ add: true, pars: 'uniform vec4 uC; uniform float uK;', uniforms: { uC: { value: new THREE.Vector4() }, uK: { value: 0 } },
        frag: 'float r = length(vUv - 0.5) * 2.0; float w = mix(0.45, 0.08, uK); alpha = (smoothstep(1.0, 1.0 - w * 0.5, r) * smoothstep(1.0 - w * 2.2, 1.0 - w * 0.5, r) + uC.a * pow(sat(1.0 - r), 2.0)) * (1.0 - uK) * (1.0 - uK); col = uC.rgb;' }));
      m.visible = false; m.renderOrder = 940; parent.add(m);
      return { m, t: 0, d: 1, r: 1 };
    });
    this.i = 0;
  }
  add([x, y, z], o = {}) {
    const k = this.list[this.i = (this.i + 1) % this.list.length], c = RGB(o.color || '#fff', o.bright ?? 2);
    k.t = 0; k.d = o.life ?? 0.6; k.r = o.r ?? 1.5; k.m.visible = true;
    k.m.position.set(x, y + 0.04, z); k.m.material.uniforms.uC.value.set(c.r, c.g, c.b, o.fill ?? 0);
  }
  update(dt) {
    for (const k of this.list) {
      if (!k.m.visible) continue;
      k.t += dt; const f = Math.min(1, k.t / k.d);
      k.m.scale.setScalar(k.r * (1 - (1 - f) ** 3) + 0.01); k.m.material.uniforms.uK.value = f;
      if (f >= 1) k.m.visible = false;
    }
  }
}

/** Glowing swirl for a portal, on the ground with a light column. */
export function portal(c1, c2, r = 0.7) {
  const g = new THREE.Group();
  const d = new THREE.PlaneGeometry(2, 2); d.rotateX(-Math.PI / 2);
  const U = { uC1: { value: RGB(c1, 2.6) }, uC2: { value: RGB(c2, 1.6) } };
  const disk = new THREE.Mesh(d, fxMat({ uniforms: U, pars: 'uniform vec3 uC1, uC2;', frag: `
    vec2 q = (vUv - 0.5) * 2.0; float r = length(q), a = atan(q.y, q.x);
    float s = nz(vec2(a / 6.283 * 2.0 + r * 0.9 - uT * 0.16, r * 0.55 - uT * 0.22)).r;
    float s2 = nz(vec2(a / 6.283 * 3.0 - r * 1.3 + uT * 0.12, r * 0.8 - uT * 0.35)).b;
    float rim = smoothstep(0.72, 0.9, r) * smoothstep(1.0, 0.92, r);
    col = mix(uC2 * 0.25, uC1, pow(s * s2 * 3.0, 2.0)) + uC1 * rim * 1.6 + vec3(1.0) * pow(sat(1.0 - r * 1.6), 3.0) * 2.0;
    alpha = smoothstep(1.0, 0.93, r);` }));
  disk.scale.setScalar(r * 1.15); disk.position.y = 0.035;
  const h = 2.6, cg = new THREE.CylinderGeometry(r, r * 0.92, h, 28, 1, true); cg.translate(0, h / 2, 0);
  const col = new THREE.Mesh(cg, fxMat({ add: true, uniforms: U, pars: 'uniform vec3 uC1, uC2;', frag: `
    float n = nz(vec2(vUv.x * 3.0, vUv.y * 0.35 - uT * 0.25)).r * nz(vec2(vUv.x * 5.0 + 0.3, vUv.y * 0.6 - uT * 0.4)).b * 3.0;
    alpha = pow(sat(1.0 - vUv.y), 2.2) * n * n * 0.7 + pow(sat(1.0 - vUv.y), 8.0) * 0.4; alpha *= smoothstep(2.5, 7.0, length(vWp - cameraPosition)); col = mix(uC2, uC1, vUv.y);` }));
  g.add(disk, col);
  disk.renderOrder = 905; col.renderOrder = 930;
  return g;
}

/** Soft cone or shaft of light. tail: where the fade at the lower end starts. far: distance at which it has full strength. */
export function shaft(c, { r0 = 0.3, r1 = 1.6, h = 7, bright = 0.5, dust = 1, tail = 0.9, far = 7 } = {}) {
  const g = new THREE.CylinderGeometry(r0, r1, h, 26, 1, true); g.translate(0, h / 2, 0);
  const m = new THREE.Mesh(g, fxMat({ add: true, uniforms: { uC: { value: RGB(c, bright) } }, pars: 'uniform vec3 uC;', frag: `
    float e = pow(abs(dot(normalize(vN), V)) + 1e-4, 1.6);
    alpha = e * smoothstep(0.0, 0.35, vUv.y) * (0.75 + ${dust.toFixed(2)} * (nz(vWp.xy * 0.12 + uT * 0.02).r - 0.5)) ; alpha *= smoothstep(1.0, ${tail.toFixed(2)}, vUv.y) * smoothstep(${(far * 0.36).toFixed(2)}, ${far.toFixed(2)}, length(vWp - cameraPosition)); col = uC;` }));
  m.renderOrder = 935;
  return m;
}

/** Soft glow sprite that always faces the camera. */
export function glow(c, size = 1, bright = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat({
    add: true, uniforms: { uC: { value: RGB(c, bright) }, uS: { value: size } }, vpars: 'uniform float uS;', pars: 'uniform vec3 uC;',
    vert: 'vec3 c0 = (M * vec4(0.0, 0.0, 0.0, 1.0)).xyz; p = c0 + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * uS; M = mat4(1.0);',
    frag: 'float r = length(vUv - 0.5) * 2.0; alpha = pow(sat(1.0 - r), 2.4); col = uC;'
  }));
  m.renderOrder = 945;
  return m;
}

/** Many glow sprites in one draw call. list: [[x, y, z, size, color, bright], ...]. They flicker. */
export function glows(list, flicker = 0.15) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, q.attributes[k]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(0, 4))), 4));
  g.setAttribute('aK', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => RGB(l[4], l[5] ?? 1).toArray())), 3));
  g.instanceCount = list.length;
  const m = new THREE.Mesh(g, fxMat({
    add: true, vpars: 'attribute vec4 aP; attribute vec3 aK; varying vec3 vK;', pars: 'varying vec3 vK;',
    vert: `vK = aK * (1.0 + ${flicker.toFixed(2)} * sin(uT * 7.0 + aP.x * 9.0 + aP.z * 5.0) * sin(uT * 3.1 + aP.z)); vec3 w0 = (M * vec4(aP.xyz, 1.0)).xyz;
      p = w0 + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * aP.w; M = mat4(1.0);`,
    frag: 'float r = length(vUv - 0.5) * 2.0; alpha = pow(sat(1.0 - r), 2.4); col = vK;'
  }));
  m.frustumCulled = false; m.renderOrder = 945;
  return m;
}

/** Ribbon trail behind a ball. */
export class Trail {
  constructor(parent, c, width = 0.2, n = 28) {
    this.n = n; this.w = width; this.pts = [];
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(n * 4), idx = [];
    for (let i = 0; i < n; i++) { uv.set([i / (n - 1), 0, i / (n - 1), 1], i * 4); if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a - 1, a + 1, a); } }
    g.setAttribute('position', this.pos); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, fxMat({ add: true, uniforms: { uC: { value: RGB(c, 2.4) }, uK: { value: 1 } }, pars: 'uniform vec3 uC; uniform float uK;',
      frag: 'float e = 1.0 - abs(vUv.y - 0.5) * 2.0; float f = pow(sat(1.0 - vUv.x), 2.2); alpha = (e * e * 0.35 + pow(sat(e), 6.0) * 0.8) * f * uK; col = mix(uC, vec3(dot(uC, vec3(0.4))), 0.35 * f * e);' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 938;
    parent.add(this.mesh);
  }
  // Keep the last 0.36 s of the path. Resample it, so that the ribbon always ends in a thin tip.
  update(x, y, z, camera, dt) {
    const P = this.pts, h = P[0], n = this.n, a = this.pos.array, cp = camera.position;
    this.t = (this.t || 0) + dt;
    if (h && Math.hypot(h[0] - x, h[1] - y, h[2] - z) > 2.5) P.length = 0;
    P.unshift([x, y, z, this.t]);
    while (P.length > 2 && P[P.length - 1][3] < this.t - 0.36) P.pop();
    const m = P.length - 1, at = (i) => { const f = Math.min(m, Math.max(0, (i / (n - 1)) * m)), k = Math.min(m, Math.floor(f)), p = P[k], q = P[Math.min(m, k + 1)], g = f - k; return [p[0] + (q[0] - p[0]) * g, p[1] + (q[1] - p[1]) * g, p[2] + (q[2] - p[2]) * g]; };
    for (let i = 0; i < n; i++) {
      const p = at(i), q = at(i + 1), o = at(i - 1), dx = o[0] - q[0], dy = o[1] - q[1], dz = o[2] - q[2];
      const vx = cp.x - p[0], vy = cp.y - p[1], vz = cp.z - p[2], sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx;
      const l = Math.hypot(sx, sy, sz), w = l > 1e-5 ? (this.w * (1 - i / (n - 1))) / l : 0;
      a[i * 6] = p[0] + sx * w; a[i * 6 + 1] = p[1] + sy * w; a[i * 6 + 2] = p[2] + sz * w;
      a[i * 6 + 3] = p[0] - sx * w; a[i * 6 + 4] = p[1] - sy * w; a[i * 6 + 5] = p[2] - sz * w;
    }
    this.pos.needsUpdate = true;
  }
  clear() { this.pts.length = 0; }
}

/** Falling water strip. w: width, h: height. It hangs down from its origin and bends outward. */
export function waterfall(w, h, { color = '#dff3ff', shade = '#6f9fc8', bright = 1, out = 0.8, speed = 1 } = {}) {
  const g = new THREE.PlaneGeometry(w, h, 6, 24); g.translate(0, -h / 2, 0);
  const m = new THREE.Mesh(g, fxMat({
    uniforms: { uA: { value: RGB(color, bright) }, uB: { value: RGB(shade, bright) } }, pars: 'uniform vec3 uA, uB;',
    vert: `float k = -position.y / ${h.toFixed(2)}; p.z += sqrt(k + 0.002) * ${out.toFixed(2)}; p.x *= 1.0 + k * 0.35; p.x += sin(k * 9.0 + uT) * 0.04 * k;`,
    frag: `float y = (1.0 - vUv.y); float t = uT * ${(0.55 * speed).toFixed(2)};
      float n = nz(vec2(vUv.x * ${(w * 0.22).toFixed(2)}, y * ${(h * 0.03).toFixed(3)} - t)).r, f = nz(vec2(vUv.x * ${(w * 0.6).toFixed(2)} + 0.3, y * ${(h * 0.05).toFixed(3)} - t * 1.5)).b;
      float s = smoothstep(0.4, 0.75, n * 0.55 + f * 0.6); col = mix(uB, uA, s * 0.8 + pow(sat(y), 3.0) * 0.5 + smoothstep(0.06, 0.0, y) * 0.6);
      float e = min(vUv.x, 1.0 - vUv.x) * 2.0; alpha = smoothstep(0.0, 0.35, e + (n - 0.5) * 0.6) * (0.6 + 0.4 * s) * (1.0 - smoothstep(0.7, 1.0, y + (f - 0.5) * 0.3));`
  }));
  m.renderOrder = 915;
  return m;
}

/**
 * Large animated surface. kind: 'water' | 'lava' | 'clouds' | 'goo'. Colors: deep, mid, light.
 */
export function surface(kind, size, y, { deep, mid, light, bright = 1, scale = 0.05, speed = 1, seg = 60, amp = 0.3, alpha = 1, opaque = alpha === 1 } = {}) {
  const g = new THREE.PlaneGeometry(size[0], size[1], seg, seg); g.rotateX(-Math.PI / 2);
  const sc = scale.toFixed(4), sp = speed.toFixed(3);
  const frag = {
    water: `vec2 q = vWp.xz * ${sc}; vec2 w = vec2(nz(q * 0.7 + uT * 0.012 * ${sp}).r, nz(q * 0.8 - uT * 0.01 * ${sp}).r) - 0.5;
      vec2 a = q * 2.2 + w * 0.35; float n1 = nz(a + uT * 0.02 * ${sp}).r, n2 = nz(a * 1.9 - uT * 0.026 * ${sp}).b;
      vec3 N = normalize(vec3((n1 - 0.5) * 0.9 + (n2 - 0.5) * 0.6, 1.0, (nz(a.yx + uT * 0.02).r - 0.5) * 0.9));
      float fr = pow(1.0 - sat(dot(N, V)), 4.0); float sp_ = pow(sat(dot(reflect(-V, N), uFogC.xyz)), 220.0);
      float ca = pow(sat(1.0 - abs(n1 - n2) * 2.0), 9.0);
      col = mix(uDeep, uMid, sat(n1 * 1.2 - 0.2)) + uLight * ca * 0.35 + mix(uFogA.rgb, uFogB.rgb, 0.5) * fr * 0.7 + uFogB.rgb * sp_ * 6.0;`,
    lava: `vec2 q = vWp.xz * ${sc}; vec2 w = vec2(nz(q * 0.8 + uT * 0.006 * ${sp}).r, nz(q * 0.8 + 0.4 - uT * 0.005 * ${sp}).r) - 0.5;
      float n = nz(q * 1.6 + w * 0.7 + uT * 0.004 * ${sp}).r, c = nz(q * 2.4 + w * 0.9).g, d = nz(q * 7.0 + w).b;
      float crust = smoothstep(0.42, 0.72, n * 0.7 + c * 0.45 + (d - 0.5) * 0.3); float hot = pow(1.0 - crust, 2.0);
      col = mix(mix(uMid, uLight, hot), uDeep, crust) ; col += uMid * smoothstep(0.35, 0.0, abs(crust - 0.35)) * 0.6; col *= 0.85 + 0.3 * sin(uT * 0.8 + n * 9.0);`,
    clouds: `vec2 q = vWp.xz * ${sc}; float n = fbm(q + uT * 0.0025 * ${sp}) * 0.6 + nz(q * 2.3 - uT * 0.003 * ${sp}).r * 0.4, m = fbm(q + uFogC.xz * 0.05 + uT * 0.0025 * ${sp}) * 0.6 + nz((q + uFogC.xz * 0.05) * 2.3 - uT * 0.003 * ${sp}).r * 0.4;
      float l = sat(0.5 + (n - m) * 3.4); col = mix(uDeep, uMid, sat(n * 1.7 - 0.35)); col = mix(col, uLight, l * l * sat(n * 2.0 - 0.5));`,
    goo: `vec2 q = vWp.xz * ${sc}; float n = nz(q + uT * 0.006 * ${sp}).r, m = nz(q * 1.7 - uT * 0.004 * ${sp}).r; vec3 N = normalize(vec3((n - 0.5) * 1.6, 1.0, (m - 0.5) * 1.6));
      float s = pow(sat(dot(reflect(-V, N), uFogC.xyz)), 60.0), fr = pow(1.0 - sat(dot(N, V)), 3.0); col = mix(uDeep, uMid, sat(n + m - 0.5)) + uLight * (s * 2.0 + fr * 0.6 + smoothstep(0.52, 0.5, abs(n - m) * 6.0) * 0.05);`
  }[kind];
  const m = new THREE.Mesh(g, fxMat({
    uniforms: { uDeep: { value: RGB(deep, bright) }, uMid: { value: RGB(mid, bright) }, uLight: { value: RGB(light, bright) } }, pars: 'uniform vec3 uDeep, uMid, uLight;',
    vert: amp ? `p.y += (nz(wp0.xz * ${(scale * 0.6).toFixed(4)} + uT * 0.004 * ${sp}).r - 0.5) * ${(amp * 2).toFixed(3)} + sin(wp0.x * 0.35 + uT * ${sp}) * ${(amp * 0.12).toFixed(3)};` : '',
    frag: `${frag} alpha = ${alpha.toFixed(3)};`, transparent: !opaque, depthWrite: opaque, side: THREE.FrontSide
  }));
  m.position.y = y;
  if (!opaque) m.renderOrder = 910;
  return m;
}

/** Soft cloud puffs that face the camera. list: [[x, y, z, size], ...] */
export function puffs(list, { light = '#ffd9b0', dark = '#7a5f8f', bright = 1, alpha = 0.85 } = {}) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, q.attributes[k]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(list.flat()), 4));
  g.instanceCount = list.length;
  const m = new THREE.Mesh(g, fxMat({
    vpars: 'attribute vec4 aP; varying vec2 vR;', pars: 'uniform vec3 uA, uB; varying vec2 vR;', uniforms: { uA: { value: RGB(light, bright) }, uB: { value: RGB(dark, bright) } },
    vert: `vR = fract(aP.xz * 0.37); vec3 c0 = aP.xyz + vec3(sin(uT * 0.05 + aP.z) * 1.5, 0.0, 0.0);
      p = c0 + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x * 1.7 + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * aP.w; M = mat4(1.0);`,
    frag: `vec2 q = (vUv - 0.5) * 2.0; float n = nz(vUv * 0.55 + vR + uT * 0.002).r * 0.6 + nz(vUv * 1.4 + vR).b * 0.4; float d = 1.0 - length(q * vec2(1.0, 1.15));
      alpha = smoothstep(0.12, 0.62, d + (n - 0.5) * 1.15) * ${alpha.toFixed(2)}; float l = sat(0.35 + q.y * 0.5 + (n - 0.5) * 1.6 + dot(-V, uFogC.xyz) * 0.35); col = mix(uB, uA, l * l * (3.0 - 2.0 * l));`
  }));
  m.frustumCulled = false; m.renderOrder = 920;
  return m;
}

/** Flames that face the camera. list: [[x, y, z, size], ...] */
export function flames(list, { hot = '#fff0a0', mid = '#ff8a1e', cool = '#c81e08', bright = 2.4 } = {}) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, q.attributes[k]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(list.flat()), 4)); g.instanceCount = list.length;
  const m = new THREE.Mesh(g, fxMat({
    add: true, vpars: 'attribute vec4 aP; varying float vR;', pars: 'uniform vec3 uA, uB, uE; varying float vR;', uniforms: { uA: { value: RGB(hot, bright) }, uB: { value: RGB(mid, bright) }, uE: { value: RGB(cool, bright) } },
    vert: `vR = fract(aP.x * 0.73 + aP.z * 0.31); vec3 c0 = (M * vec4(aP.xyz, 1.0)).xyz; p = c0 + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x * aP.w + vec3(0.0, (position.y + 0.42) * aP.w * 1.7, 0.0); M = mat4(1.0);`,
    frag: `float y = vUv.y, n = nz(vec2(vUv.x * 0.35 + vR, y * 0.28 - uT * 0.55 + vR)).r, m = nz(vec2(vUv.x * 0.7 - vR, y * 0.45 - uT * 0.85)).b;
      float x = (vUv.x - 0.5) * 2.0 + (n - 0.5) * 1.1 * y; float w = mix(0.62, 0.05, pow(sat(y), 0.8)) * smoothstep(0.0, 0.12, y); float d = sat(1.0 - abs(x) / max(w, 0.01)) * sat(1.25 - y * 1.1 - (m - 0.4) * 1.1);
      alpha = smoothstep(0.02, 0.4, d); col = mix(uE, mix(uB, uA, smoothstep(0.45, 0.95, d)), smoothstep(0.05, 0.45, d));`
  }));
  m.frustumCulled = false; m.renderOrder = 942;
  return m;
}
