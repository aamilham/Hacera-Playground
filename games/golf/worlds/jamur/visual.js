// Hutan Jamur: a night forest of glowing mushrooms above a dark pond. Style and scenery only.
// Color code: pink means bounce, cyan is the forest, amber is a home or the goal.
import { grass, grassMat } from '../../render/props.js';

const SKY = /* glsl */`
vec3 sky(vec3 d) {
  float h = d.y, m = max(dot(d, normalize(vec3(0.34, 0.44, 0.83))), 0.0), az = atan(d.x, d.z);
  vec3 c = mix(vec3(0.030, 0.115, 0.135), vec3(0.020, 0.018, 0.070), smoothstep(0.0, 0.6, h));
  c += vec3(0.10, 0.07, 0.24) * exp(-abs(h - 0.16) * 6.0) + vec3(0.24, 0.26, 0.52) * pow(m, 9.0) * 0.7;
  c += vec3(0.7, 0.9, 1.2) * stars(d, 0.02) * smoothstep(0.2, 0.6, h);
  c += vec3(2.4, 3.0, 3.3) * smoothstep(0.9955, 0.9962, m) * (0.72 + 0.4 * nz(d.xy * 1.6).r) + vec3(0.35, 0.7, 0.9) * pow(m, 90.0) * 0.8;
  float lf = nz(vec2(az * 0.62, h * 1.1)).r * 0.6 + nz(vec2(az * 2.0, h * 3.4)).b * 0.45; // canopy with gaps
  float cv = smoothstep(0.50, 0.58, lf + smoothstep(0.15, 0.75, h) * 0.34 - pow(m, 24.0) * 0.4 - 0.10);
  c = mix(c, vec3(0.004, 0.018, 0.026) + vec3(0.03, 0.10, 0.12) * pow(m, 5.0), cv * smoothstep(0.12, 0.34, h));
  return mix(c, mix(uFogA.rgb, uFogB.rgb, pow(max(dot(normalize(vec3(d.x, max(h, 0.0), d.z)), uSun), 0.0), 5.0)), smoothstep(0.17, 0.01, h));
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, rand, view } = k;
  const LY = -1.6, V2 = Math.hypot, TAU = Math.PI * 2;
  const ND = k.noise.image.data, N = (x, y, c = 0) => ND[(((Math.floor(y * 256) & 255) * 256) + (Math.floor(x * 256) & 255)) * 4 + c] / 255; // noise on the CPU
  const CY = '#2fe6da', PK = '#ff479f', AM = '#ffa53a';

  // ---------- Baked ground detail: normal in rg, height in b, tone in a ----------
  const bake = (n, cells, bump, extra) => {
    const H = new Float32Array(n * n), T = new Float32Array(n * n);
    const pts = cells.map(([c, keep, r]) => ({ c, r, p: Array.from({ length: c * c }, () => [rand(), rand(), rand() < keep ? 0.55 + rand() * 0.45 : 0, rand()]) }));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let h = N(x / n, y / n, 0) * 0.25 + N(x / n * 2, y / n * 2, 2) * 0.12, tone = 0.5;
      for (const { c, r, p } of pts) {
        const u = (x / n) * c, v = (y / n) * c, cx = Math.floor(u), cy = Math.floor(v);
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const q = p[((cy + j + c) % c) * c + ((cx + i + c) % c)];
          if (!q[2]) continue;
          const ca = Math.cos(q[3] * 6.28), sa = Math.sin(q[3] * 6.28), dx = cx + i + q[0] - u, dy = cy + j + q[1] - v, a = dx * ca - dy * sa, b = (dx * sa + dy * ca) * extra, w = 1 - (a * a + b * b) / (r * r * q[2] * q[2]);
          if (w > 0) { const z = 0.36 + Math.sqrt(w) * q[2] * bump; if (z > h) { h = z; tone = q[3]; } }
        }
      }
      H[y * n + x] = h; T[y * n + x] = tone;
    }
    const D = new Uint8Array(n * n * 4), at = (x, y) => H[((y + n) % n) * n + ((x + n) % n)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, s = n * 0.012; D[i] = Math.max(0, Math.min(255, 128 + (at(x - 1, y) - at(x + 1, y)) * s * 128)); D[i + 1] = Math.max(0, Math.min(255, 128 + (at(x, y - 1) - at(x, y + 1)) * s * 128)); D[i + 2] = Math.min(255, at(x, y) * 235); D[i + 3] = T[y * n + x] * 255; }
    const t = new THREE.DataTexture(D, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return { value: t };
  };
  const uMoss = bake(512, [[26, 1, 0.75], [44, 1, 0.7]], 0.55, 1), uEarth = bake(512, [[9, 0.4, 0.42], [22, 0.45, 0.42], [40, 0.4, 0.4]], 0.42, 1.5);

  // ---------- Light pools: near mushrooms light the ground, the roots, and the water ----------
  const NL = 14, uLp = { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -99, 0, 1)) }, uLc = { value: Array.from({ length: NL }, () => new THREE.Vector3()) };
  const LIGHTS = `uniform vec4 uLp[${NL}]; uniform vec3 uLc[${NL}];
    vec3 pools(vec3 q, vec3 n) { vec3 s = vec3(0.0); for (int i = 0; i < ${NL}; i++) { vec3 e = uLp[i].xyz - q; float r2 = dot(e, e); s += uLc[i] * sat(dot(n, e) * inversesqrt(r2 + 0.001) * 0.7 + 0.35) / (1.0 + r2 * uLp[i].w); } return s; }`;
  const BUMP = `vec3 bumpN(vec3 n0, float h, float k) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, n0), r2 = cross(n0, sx); float dt = dot(sx, r1) * (gl_FrontFacing ? 1.0 : -1.0); vec3 o0 = abs(dt) * n0 - k * sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2); float ol = length(o0); return ol > 1e-9 ? o0 / ol : n0; }`;
  const UVQ = { vpars: 'varying vec2 vQ;', vert: 'vQ = uv;' }, PQ = `varying vec2 vQ; ${LIGHTS} ${BUMP}`, UL = { uLp, uLc };
  const RE = 'wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);';
  const LIT = 'totalEmissiveRadiance += diffuseColor.rgb * pools(vWp, wn);';

  // ---------- Materials ----------
  const RIM = ['#8fd6ff', 0.55, 2.6];
  const MOSSC = 'mix(vec3(0.010, 0.050, 0.045), vec3(0.085, 0.27, 0.150), tm.b * tm.b * 1.3)';
  // Packed earth with moss at the edge. Moss glows where a ball rolled. Threads of mycelium pulse near the edge.
  const floor = floorMat({
    soft: true, color: '#ffffff', roughness: 0.95, envMapIntensity: 0.5, uniforms: { ...UL, uMoss, uEarth }, pars: `uniform sampler2D uMoss, uEarth; ${LIGHTS}`,
    surf: `float n1 = nz(vWp.xz * 0.055).r, n2 = nz(vWp.xz * 0.31).b;
      float mo = smoothstep(1.35, 0.45, de + (n1 - 0.5) * 2.6 + (n2 - 0.5) * 0.8); mo = max(mo, smoothstep(0.60, 0.70, n1 + (n2 - 0.5) * 0.2));
      vec4 tm = texture2D(uMoss, vWp.xz * 0.40), te = texture2D(uEarth, vWp.xz * 0.27); mo = smoothstep(0.25, 0.75, mo + (tm.b - te.b) * 0.7);
      vec3 eC = mix(vec3(0.085, 0.066, 0.088), vec3(0.235, 0.180, 0.190), te.b) * (0.78 + 0.5 * te.a); vec3 mC = ${MOSSC};
      diffuseColor.rgb = mix(eC, mC, mo) * (0.72 + 0.55 * n1);
      vec2 gn = mix(te.rg, tm.rg, mo) * 2.0 - 1.0; normal = normalize(normal + (viewMatrix * vec4(gn.x, 0.0, gn.y, 0.0)).xyz * 0.9); ${RE}
      float hy = min(abs(nz(vWp.xz * 0.17 + 0.3).r - 0.5), abs(nz(vWp.zx * 0.23).r - 0.5)), hw = pow(0.5 + 0.5 * sin(de * 5.0 + n1 * 14.0 + uT * 1.5), 3.0);
      totalEmissiveRadiance += vec3(0.05, 0.85, 0.75) * smoothstep(0.016, 0.003, hy) * smoothstep(1.3, 0.2, de) * (0.10 + 0.75 * hw);
      totalEmissiveRadiance += vec3(0.08, 0.95, 0.72) * marks * (0.05 + 0.55 * smoothstep(0.55, 0.85, tm.b)) * (0.7 + 0.3 * sin(uT * 2.0 + vWp.x * 3.0 + vWp.z * 2.0));
      ${LIT}`
  });
  const soil = mat({
    color: '#ffffff', vertexColors: true, roughness: 0.95, envMapIntensity: 0.4, rim: RIM, uniforms: { ...UL, uMoss, uEarth }, pars: `uniform sampler2D uMoss, uEarth; ${LIGHTS}`,
    surf: `vec3 aw = abs(wn); vec2 qs = aw.y > 0.6 ? vWp.xz : aw.x > aw.z ? vWp.zy : vWp.xy; vec4 tm = texture2D(uMoss, qs * 0.40), te = texture2D(uEarth, qs * 0.24);
      float up = smoothstep(-0.05, 0.5, wn.y + (nz(vWp.xz * 0.21 + vWp.y * 0.1).r - 0.5) * 1.2 + (tm.b - 0.5) * 0.5), wt = smoothstep(${(LY + 0.55).toFixed(2)}, ${LY.toFixed(2)}, vWp.y);
      diffuseColor.rgb = mix(mix(vec3(0.030, 0.022, 0.034), vec3(0.130, 0.090, 0.095), te.b), ${MOSSC}, up) * vColor.rgb * mix(1.0, 0.35, wt); roughnessFactor = mix(0.95, 0.25, wt);
      vec2 gn = mix(te.rg, tm.rg, up) * 2.0 - 1.0; vec3 bw = aw.y > 0.6 ? vec3(gn.x, 0.0, gn.y) : aw.x > aw.z ? vec3(0.0, gn.y, gn.x) : vec3(gn.x, gn.y, 0.0); normal = normalize(normal + (viewMatrix * vec4(bw, 0.0)).xyz * mix(0.45, 0.8, up)); ${RE}
      totalEmissiveRadiance += vec3(0.02, 0.42, 0.40) * exp(-max(vWp.y - ${LY.toFixed(2)}, 0.0) * 4.5) * (0.35 + 0.35 * sin(uT * 1.3 + vWp.x + vWp.z)); ${LIT}`
  });
  const bark = mat({
    color: '#ffffff', vertexColors: true, roughness: 0.9, envMapIntensity: 0.5, rim: RIM, uniforms: UL, ...UVQ, pars: PQ,
    surf: `float fb = nz(vec2(vQ.y + vQ.x * 0.09, vQ.x * 0.045)).r * 0.6 + nz(vec2(vQ.y * 2.0 + vQ.x * 0.18, vQ.x * 0.11)).r * 0.4; float fs = smoothstep(0.30, 0.68, fb);
      normal = bumpN(normal, fs, 0.02); ${RE} float ms = smoothstep(0.30, 0.75, wn.y + (nz(vWp.xz * 0.27 + vWp.y * 0.13).r - 0.5) * 1.5);
      diffuseColor.rgb = mix(mix(vec3(0.030, 0.022, 0.034), vec3(0.185, 0.125, 0.120), fs), mix(vec3(0.012, 0.055, 0.05), vec3(0.075, 0.24, 0.13), nz(vWp.xz * 1.3 + vWp.y).b), ms * 0.9) * vColor.rgb; ${LIT}`
  });
  // Light through a mushroom cap: the rim is thin, veins pulse from the stem to the rim, and gills show as lines.
  const CAPS = (a, t, tone) => `float qa = ${a}, qt = ${t}, ph = dot(vWp.xz, vec2(0.21, 0.13)); float s1 = nz(vec2(qa * 5.0, qt * 0.35)).b, s2 = nz(vec2(qa * 2.0, qt * 0.5 + 0.2)).r;
      float thin = smoothstep(0.25, 1.0, qt), gi = 0.5 + 0.5 * cos(qa * 6.28318 * 40.0), vn = abs(nz(vec2(qa * 2.0 + (s1 - 0.5) * 0.10, qt * 0.42)).r - 0.5), ve = smoothstep(0.050, 0.004, vn) * smoothstep(0.02, 0.3, qt);
      float wv = pow(0.5 + 0.5 * sin(qt * 7.0 - uT * 1.9 + ph * 6.0), 4.0); diffuseColor.rgb = ${tone} * (0.55 + 0.75 * s1) * (0.8 + 0.4 * s2) * (1.0 - 0.22 * gi * thin);
      float bk = pow(sat(dot(normalize(vWp - cameraPosition), uFogC.xyz) * 0.5 + 0.5), 4.0);`;
  // The tint chooses the glow: amber for orange caps, pink for red caps, cyan for the others.
  const GL = Object.fromEntries([['uCy', CY], ['uPk', PK], ['uAm', AM]].map(([n, c]) => [n, { value: new THREE.Color(c) }]));
  const cap = mat({
    color: '#ffffff', vertexColors: true, roughness: 0.38, envMapIntensity: 0.9, rim: ['#b8ecff', 0.5, 2.4], uniforms: { ...UL, ...GL }, ...UVQ, pars: `uniform vec3 uCy, uPk, uAm; ${PQ}`,
    surf: `vec3 uGl = vColor.g > vColor.b * 1.5 ? uAm : vColor.r > vColor.b ? uPk : uCy; ${CAPS('vQ.x', 'vQ.y', 'vColor.rgb')} float dt0 = step(vQ.y, 0.0005); normal = mix(bumpN(normal, s1 * 0.6 + ve * 0.25, 0.022), normal, dt0); ${RE}
      totalEmissiveRadiance += (uGl * (thin * thin * thin * (0.22 + 0.45 * gi) + ve * (0.10 + 1.35 * wv) + smoothstep(0.93, 1.0, qt) * 0.55) + (uGl * 0.5 + vColor.rgb) * bk * thin * 0.5) * (1.0 - dt0) * uDark.x + vColor.rgb * dt0 * 0.18; ${LIT}`
  });
  const gill = mat({
    color: '#ffffff', vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, uniforms: UL, ...UVQ, pars: PQ,
    surf: `float wv = 0.5 + 0.5 * sin(vQ.y * 6.0 - uT * 1.9 + dot(vWp.xz, vec2(0.21, 0.13)) * 6.0); diffuseColor.rgb = vColor.rgb * 0.35; totalEmissiveRadiance += vColor.rgb * (0.62 + 0.38 * cos(vQ.x * 6.28318 * 46.0)) * (0.30 + 0.85 * pow(sat(1.0 - vQ.y), 1.5) + 0.35 * wv) * (0.7 + 0.5 * nz(vec2(vQ.x * 9.0, vQ.y * 0.4)).b) * uDark.x;`
  });
  const stem = mat({
    color: '#ffffff', vertexColors: true, roughness: 0.6, envMapIntensity: 0.6, rim: ['#c8f4ff', 0.45, 2.2], uniforms: UL, ...UVQ, pars: PQ,
    surf: `float fb = nz(vec2(vQ.x * 4.0, vQ.y * 0.25)).b; normal = bumpN(normal, fb, 0.035); ${RE} diffuseColor.rgb = vec3(0.42, 0.44, 0.47) * (0.45 + 0.8 * fb) * mix(vec3(0.75, 0.72, 0.9), vec3(1.0), vQ.y);
      totalEmissiveRadiance += vColor.rgb * (pow(sat(vQ.y), 7.0) * 0.45 + 0.03 + 0.10 * smoothstep(0.55, 0.7, fb)) * uDark.x; ${LIT}`
  });
  const leafy = mat({
    color: '#ffffff', vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.6, uniforms: UL, vpars: 'varying vec2 vQ;', vert: 'vQ = uv; transformed += vec3(sin(uT * 1.3 + wp0.x * 1.1 + wp0.z), 0.0, cos(uT * 1.1 + wp0.z)) * 0.035 * uv.y;', pars: PQ,
    surf: `float rb = smoothstep(0.10, 0.0, abs(vQ.x - 0.5)); diffuseColor.rgb = mix(vec3(0.012, 0.065, 0.060), vec3(0.070, 0.280, 0.170), vQ.y * 0.7 + 0.3 * nz(vWp.xz * 0.4).b) * vColor.rgb * (1.0 + rb * 0.8);
      float bk = pow(sat(dot(normalize(vWp - cameraPosition), uFogC.xyz) * 0.5 + 0.5), 3.0); totalEmissiveRadiance += diffuseColor.rgb * vec3(0.5, 1.0, 1.0) * bk * 0.9 * uDark.x; ${LIT}`
  });
  const blade = grassMat({ color: '#07251f', tip: '#4fae7c', glow: 0.5 });
  const lamp = mat({ color: '#ffd9a0', emissive: '#ff9426', emissiveIntensity: 3.4, vertexColors: true });
  const wood = mat({ color: '#6a4632', roughness: 0.8, vertexColors: true, rim: RIM, uniforms: UL, pars: LIGHTS, surf: LIT });
  const shell = mat({ color: '#ffffff', vertexColors: true, roughness: 0.28, envMapIntensity: 1.3, rim: ['#ffd9f0', 0.7, 2.2], uniforms: UL, ...UVQ, pars: PQ, surf: `float bn = smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(vQ.x * 60.0)); diffuseColor.rgb = vColor.rgb * mix(0.45, 1.1, bn) * (0.8 + 0.4 * nz(vec2(vQ.x * 3.0, vQ.y)).b); totalEmissiveRadiance += vColor.rgb * smoothstep(0.10, 0.0, abs(vQ.y - 0.25)) * 0.25; ${LIT}` });

  // ---------- Shapes ----------
  // Surface of revolution, bottom to top. uv: x is the angle, y goes from t0 to t1. bend(p, t) can move points.
  const rev = (pts, seg, t0 = 0, t1 = 1, bend) => {
    const pos = [], uv = [], n = pts.length - 1, P = (i, j) => { const a = (j / seg) * TAU, t = t0 + ((t1 - t0) * i) / n, p = [Math.cos(a) * pts[i][0], pts[i][1], Math.sin(a) * pts[i][0]]; return bend ? bend(p, t, a) : p; };
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
      const A = P(i, j), B = P(i, j + 1), D = P(i + 1, j + 1), F = P(i + 1, j), u0 = j / seg, u1 = (j + 1) / seg, v0 = t0 + ((t1 - t0) * i) / n, v1 = t0 + ((t1 - t0) * (i + 1)) / n;
      if (pts[i][0] > 1e-5) { pos.push(...A, ...D, ...B); uv.push(u0, v0, u1, v1, u1, v0); }
      if (pts[i + 1][0] > 1e-5) { pos.push(...A, ...F, ...D); uv.push(u0, v0, u0, v1, u1, v1); }
    }
    return geo.flat(geo.fromTris(pos, uv), 1.1);
  };
  const zeroUV = (g) => { g.attributes.uv.array.fill(0); return g; };
  const wart = zeroUV(geo.ball(1, 8, 3)), drop = geo.ball(1, 10, 7);
  // Tube with uv.x in world units, so that bark has the same scale everywhere.
  const root = (pts, r, seg = 12, rad = 6) => { const g = geo.tube(pts, r, seg, rad), u = g.attributes.uv; let l = 0; for (let i = 1; i < pts.length; i++) l += V2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * l); return g; };

  const PROFILE = {
    payung: [[1, 0], [0.985, 0.10], [0.9, 0.30], [0.74, 0.52], [0.54, 0.72], [0.33, 0.87], [0.14, 0.97], [0, 1]],
    lonceng: [[1, 0], [0.93, 0.05], [0.82, 0.2], [0.7, 0.42], [0.55, 0.65], [0.36, 0.84], [0.16, 0.96], [0, 1]],
    datar: [[1, 0], [1.02, 0.18], [0.93, 0.42], [0.72, 0.62], [0.48, 0.74], [0.26, 0.86], [0.12, 0.97], [0, 1]],
    corong: [[1, 0], [0.96, 0.10], [0.8, 0.02], [0.6, -0.2], [0.38, -0.55], [0.18, -0.85], [0, -0.95]]
  };
  /** Mushroom parts for a height of 1. o: { p: profile, R: cap radius, c: cap height, r: stem radius, bend, seg, fins, ring, warts, wob } */
  const mushroom = (o) => {
    const { p, R, c, r = 0.07, bend = 0, seg = 23, fins = 0, ring, warts = 0, wob = 0.03, lobes = 5 } = o, prof = PROFILE[p].filter((_, i, a) => seg > 14 || i % 2 === 0 || i === a.length - 1), yR = 1 - c * (p === 'corong' ? 0.2 : 1), yT = yR + c * (p === 'corong' ? -0.55 : 0.3), out = [];
    const off = (y) => bend * Math.sin(Math.min(1.1, y) * 1.5), tilt = bend * 0.8, ct = Math.cos(tilt), st = Math.sin(tilt), ox = off(yT);
    const wave = (q, t, a) => { const w = wob * R * t * t * (Math.sin(a * lobes + 1) + 0.5 * Math.sin(a * (lobes * 2 + 1))); return [q[0], q[1] + w, q[2]]; };
    const place = (q) => { const y = q[1] - yT; return [q[0] * ct + y * st + ox, yT - q[0] * st + y * ct, q[2]]; };
    out.push([rev(prof.map(([a, b]) => [a * R, yR + b * c]), seg, 1, 0, (q, t, a) => place(wave(q, t, a))), 'cap']);
    const uy = (t) => yR + (yT - yR) * (1 - t) ** 0.8; // underside height, t: 0 at the stem
    if (p !== 'corong') out.push([rev([[r * 0.8, uy(0)], ...(seg > 14 ? [[r + (R - r) * 0.33, uy(0.33)], [r + (R - r) * 0.7, uy(0.7)]] : []), [R * 0.995, uy(1)]], seg, 0, 1, (q, t, a) => place(wave(q, t, a))), 'gill']);
    if (fins) {
      const pos = [], uv = [];
      for (let i = 0; i < fins; i++) for (let j = 0; j < 3; j++) {
        const a = (i / fins) * TAU, f = (t) => { const q = r + (R * 0.985 - r) * t; return [Math.cos(a) * q, Math.sin(a) * q]; }, dep = (t) => Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) * R * 0.13 + 0.004;
        const t0 = j / 3, t1 = (j + 1) / 3, [x0, z0] = f(t0), [x1, z1] = f(t1), W = (x, y, z, t) => place(wave([x, y, z], t, a)), A = W(x0, uy(t0), z0, t0), B = W(x1, uy(t1), z1, t1), D = W(x1, uy(t1) - dep(t1), z1, t1), E = W(x0, uy(t0) - dep(t0), z0, t0);
        pos.push(...A, ...B, ...D, ...A, ...D, ...E); uv.push(i / fins, t0, i / fins, t1, i / fins, t1, i / fins, t0, i / fins, t1, i / fins, t0);
      }
      out.push([geo.fromTris(pos, uv), 'gill']);
    }
    const sb = (q) => [q[0] + off(q[1]), q[1], q[2]], sk = Math.max(6, Math.round(seg * 0.46));
    out.push([rev(p === 'corong' ? [[r * 1.3, 0], [r, 0.12], [r * 0.95, 0.35], [r * 1.25, 0.6], [R * 0.34, yR - c * 0.55], [R * 0.72, yR - c * 0.05], [R * 0.99, yR]] : seg < 14 ? [[r * 1.5, -0.03], [r, 0.3], [r * 0.9, yT]] : [[r * 1.9, 0], [r * 1.75, 0.08], [r * 1.15, 0.18], [r * 0.95, 0.4], [r * 0.88, 0.7], [r * 1.05, yT]], sk, 0, 1, sb), 'stem']);
    if (ring) out.push([rev([[r * 2.7, ring - r * 1.5], [r * 2.5, ring - r * 1.2], [r * 1.6, ring - r * 0.3], [r * 0.9, ring + r * 0.1]], sk + 4, 0.9, 0.6, (q, t, a) => { const w = Math.sin(a * 7) * r * 0.3 * (t - 0.6) * 3; return sb([q[0], q[1] + w, q[2]]); }), 'ring']);
    for (let i = 0; i < warts; i++) {
      const t = 0.12 + 0.72 * Math.sqrt((i + 0.5) / warts), a = i * 2.4 + bend * 9, f = (1 - t) * (prof.length - 1), j = Math.min(prof.length - 2, Math.floor(f)), g = f - j, A = prof[j], B = prof[j + 1];
      const q = place([Math.cos(a) * (A[0] + (B[0] - A[0]) * g) * R, yR + (A[1] + (B[1] - A[1]) * g) * c, Math.sin(a) * (A[0] + (B[0] - A[0]) * g) * R]), nx = (B[1] - A[1]) * c, ny = (A[0] - B[0]) * R, th = Math.atan2(nx, ny), s = R * (0.055 + 0.055 * ((i * 7) % 5) / 5) * (1.15 - t * 0.5);
      out.push([wart.clone().applyMatrix4(geo.matrix(q, [0, -a, 0], 1).multiply(geo.matrix([0, 0, 0], [0, 0, -th], [s, s * 0.45, s]))), 'wart']);
    }
    return out;
  };
  const kinds = {
    // Fly agaric, parasol, bell, funnel, small bell, and small button. Two forms of each.
    agarik: [0.10, -0.14].map((bend, i) => mushroom({ p: 'payung', R: 0.5, c: 0.36, r: 0.075, bend, fins: 44, ring: 0.52, warts: 20 + i * 5 })),
    parasol: [0.08, -0.1].map((bend, i) => mushroom({ p: 'datar', R: 0.56 + i * 0.06, c: 0.17, r: 0.042, bend, fins: 52, ring: 0.6, warts: 26, wob: 0.07 })),
    lonceng: [0.22, -0.16].map((bend) => mushroom({ p: 'lonceng', R: 0.27, c: 0.4, r: 0.035, bend, seg: 20, fins: 22, wob: 0.09, lobes: 8 })),
    corong: [0.12, -0.2].map((bend, i) => mushroom({ p: 'corong', R: 0.44, c: 0.42, r: 0.075, bend, seg: 24, wob: 0.13, lobes: 4 + i })),
    kecil: [0.3, -0.2, 0.05].map((bend) => mushroom({ p: 'lonceng', R: 0.24, c: 0.42, r: 0.05, bend, seg: 9, wob: 0.05 })),
    kancing: [0.12, -0.1].map((bend) => mushroom({ p: 'payung', R: 0.36, c: 0.42, r: 0.09, bend, seg: 11 }))
  };
  const COLS = {
    ungu: { cap: '#5b2f9c', wart: '#c9d4ff', gl: CY }, laut: { cap: '#125a68', wart: '#a8f0e6', gl: CY }, mawar: { cap: '#7a2470', wart: '#ffd0ec', gl: PK }, madu: { cap: '#8a4518', wart: '#ffe0b0', gl: AM }
  };
  const grow = (b, kind, pos, s, col, turn = rand() * TAU, lean = 0) => {
    const c = COLS[col], M = geo.matrix(pos, [lean, turn, 0], s);
    for (const [g, part] of kinds[kind][Math.floor(rand() * kinds[kind].length)]) b.add(g, part === 'cap' || part === 'wart' ? cap : part === 'gill' ? gill : stem, M, 0, 1, part === 'cap' ? c.cap : part === 'wart' ? c.wart : c.gl);
  };
  // Clump of small mushrooms
  const clump = (b, [x, y, z], n, s, col, spread = 0.3) => { b = b.low || b; for (let i = 0; i < n; i++) { const a = rand() * TAU, q = Math.sqrt(rand()) * spread; grow(b, rand() < 0.7 ? 'kecil' : 'kancing', [x + Math.cos(a) * q, y - 0.03, z + Math.sin(a) * q], s * (0.5 + rand() * 0.8), col, a, 0.25 * (q / spread)); } };

  const frond = (() => { // fern leaf along +x
    const pos = [], uv = [], n = 13, P = (t) => [t * 1.0, Math.sin(t * 2.3) * 0.42 - t * t * 0.12, 0];
    for (let i = 1; i <= n; i++) for (const s of [-1, 1]) { const t = i / (n + 0.6), p = P(t), q = P(t + 0.05), l = 0.30 * Math.sin(Math.min(1, t * 1.25 + 0.1) * Math.PI) ** 0.7 + 0.02, w = 0.055; pos.push(p[0] - w, p[1], 0, p[0] + 0.10, p[1] - 0.05, s * l, q[0] + w * 0.4, q[1], 0); uv.push(0.2, t * 0.6, 0.5, 1, 0.8, t * 0.6); }
    for (let i = 0; i < 6; i++) { const a = P(i / 6), c = P((i + 1) / 6); pos.push(a[0], a[1], -0.012, a[0], a[1], 0.012, c[0], c[1], 0); uv.push(0.5, 0, 0.5, 0, 0.5, 0); }
    return geo.fromTris(pos, uv);
  })();
  const fern = (b, p, s, n = 7, tint = '#ffffff') => { b = b.low || b; for (let i = 0; i < n; i++) b.add(frond, leafy, p, [0, (i / n) * TAU + rand() * 0.5, (rand() - 0.3) * 0.5], s * (0.75 + rand() * 0.5), tint); };
  const spiral = (() => { const pts = [[0, 0, 0], [0.05, 0.4, 0.02], [0.02, 0.8, 0]]; for (let i = 0; i < 26; i++) { const a = -0.2 + i * 0.42, r = 0.30 * Math.exp(-i * 0.085); pts.push([0.32 - Math.cos(a) * r, 1.02 + Math.sin(a) * r, i * 0.004]); } return root(pts, (t) => 0.045 * (1.1 - t * 0.75), 40, 5); })();
  const vine = (b, p, s, turn = rand() * TAU) => b.add(spiral, bark, p, turn, s, '#8fd8a8');
  // Snail shell: a tube on a growing spiral
  const shellG = (() => { const pts = [], n = 40; for (let i = 0; i <= n; i++) { const a = i * 0.36, r = 0.035 * Math.exp(i * 0.064); pts.push([Math.cos(a) * r, Math.sin(a) * r, (1 - i / n) * 0.16]); } const g = geo.tube(pts, (t) => 0.026 * Math.exp(t * n * 0.064) * 0.88, 84, 9); return g; })();

  // Mossy mound that rises from the pond. Returns the height at a point.
  const mound = (b, x, z, r, h, seed = 1) => {
    const S = 26, J = 9, f = (a) => r * (0.86 + 0.3 * N(seed * 0.13 + 0.5 + Math.cos(a) * 0.11, seed * 0.07 + 0.5 + Math.sin(a) * 0.11)), Y = (q, a) => { const c = (Math.cos(Math.min(1, q) * Math.PI) + 1) / 2; return LY - 0.5 + (h - LY + 0.5) * c ** 0.62 + (N(0.5 + Math.cos(a) * q * 0.3 + seed * 0.2, 0.5 + Math.sin(a) * q * 0.3, 2) - 0.5) * 0.4 * (1 - q); };
    const P = (j, i) => { const q = j / J, a = (i / S) * TAU, w = f(a) * q; return [Math.cos(a) * w, Y(q, a), Math.sin(a) * w]; }, pos = [];
    for (let j = 0; j < J; j++) for (let i = 0; i < S; i++) { const A = P(j, i), B = P(j, i + 1), D = P(j + 1, i + 1), E = P(j + 1, i); pos.push(...A, ...D, ...E); if (j) pos.push(...A, ...B, ...D); }
    b.add(geo.flat(geo.fromTris(pos), 1.2), soil, [x, 0, z]);
    return (px, pz) => { const a = Math.atan2(pz - z, px - x); return Y(V2(px - x, pz - z) / f(a), a); };
  };
  // Mound with plants. list: [kind, dx, dz, size, color]
  const spots = [], buds = [];
  const lantern = (b, p, s) => { const a = rand() * TAU, c = [p[0] + Math.cos(a) * 0.32 * s, p[1] + 1.02 * s, p[2] - Math.sin(a) * 0.32 * s]; b.add(spiral, bark, p, a, s, '#8fd8a8'); b.add(geo.ball(0.13, 12, 9), lamp, c, 0, [s, s * 1.15, s]); b.add(geo.lathe([[0, 0.2], [0.09, 0.15], [0.17, 0.05], [0.12, 0.04], [0, 0.06]].reverse(), 8), wood, [c[0], c[1] + 0.04 * s, c[2]], 0, s, '#8fd8a8'); buds.push(c); };
  const nook = (b, x, z, r, h, list = [], o = {}) => {
    spots.push([x, z, r]);
    const y = mound(b, x, z, r, h, x * 3.1 + z), at = (q = 0.8) => { const a = rand() * TAU, d = Math.sqrt(rand()) * r * q; return [x + Math.cos(a) * d, 0, z + Math.sin(a) * d]; }, on = (p, up = 0) => { p[1] = y(p[0], p[2]) + up; return p; };
    for (const [kind, dx, dz, s, col] of list) { const p = on([x + dx, 0, z + dz], -0.05); if (kind === 'rumah') house(b, p, s, col); else if (kind === 'lentera') lantern(b, p, s); else if (kind === 'siput') b.add(shellG, shell, [p[0], p[1] + 0.27 * s, p[2]], [0, rand() * TAU, 0], s, col); else grow(b, kind, p, s, col); }
    for (let i = 0; i < (o.fern ?? Math.round(r * 1.5)); i++) { const p = on(at(0.75), -0.03); if (p[1] > LY + 0.3) fern(b, p, 0.55 + rand() * 0.6); }
    for (let i = 0; i < (o.small ?? Math.round(r * 1.6)); i++) { const p = on(at(0.8)); if (p[1] > LY + 0.2) clump(b, p, 3 + Math.floor(rand() * 4), 0.5, ['ungu', 'laut', 'mawar', 'madu'][Math.floor(rand() * 4)]); }
    if (rand() < 0.7) vine(b, on(at(0.6)), 0.7 + rand() * 0.7);
    for (let i = 0; i < Math.round(r * 1.6); i++) { const a = rand() * TAU, q = (t) => { const w = r * (0.35 + t * 0.75), c = a + Math.sin(t * 3 + i) * 0.25, X = x + Math.cos(c) * w, Z = z + Math.sin(c) * w; return [X, Math.max(LY - 0.4, y(X, Z)) + 0.03, Z]; }; (b.low || b).add(root([0, 0.25, 0.5, 0.75, 1].map(q), (t) => 0.11 * (1.15 - t * 0.7), 8, 5), bark); }
    grass(b, blade, Math.round(r * r * 7), (R) => { const a = R() * TAU, d = Math.sqrt(R()) * r * 0.85, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, Y = y(X, Z); return Y > LY + 0.25 ? [X, Y - 0.02, Z] : null; }, Math.round(x * 5 + z), 0.3);
  };

  // Tiny house in a mushroom. The door looks along -z in local space.
  const house = (b, p, s, col = 'madu', turn = 0) => {
    const c = COLS[col], M = geo.matrix(p, turn, s), add = (g, m, q, r, sc, t) => b.add(g, m, M.clone().multiply(geo.matrix(q, r, sc)), 0, 1, t);
    add(rev([[0.62, -0.1], [0.66, 0.1], [0.6, 0.4], [0.5, 0.85], [0.44, 1.2], [0.4, 1.35]], 18), stem, [0, 0, 0], 0, 1, AM);
    for (const [g, part] of houseCap) add(g, part === 'gill' ? gill : cap, [0, 0.05, 0], 0, 1, part === 'cap' ? c.cap : part === 'wart' ? c.wart : AM);
    const arch = (w, h) => { const q = [[-w, 0], [w, 0], [w, h]]; for (let i = 1; i < 8; i++) q.push([Math.cos((i / 8) * Math.PI) * w, h + Math.sin((i / 8) * Math.PI) * w]); q.push([-w, h]); return q; };
    add(geo.extrude(arch(0.21, 0.34), 0.08, 0.02), wood, [0, 0.03, -0.62], [0.08, 0, 0], 1, '#8a5a40'); add(geo.extrude(arch(0.16, 0.32), 0.1, 0.01), lamp, [0, 0.04, -0.635], [0.08, 0, 0], 1, '#a05028'); add(geo.ball(0.03, 6, 5), lamp, [0.09, 0.26, -0.71]);
    for (const [a, y, r] of [[0.95, 0.72, 0.13], [-0.95, 0.62, 0.14], [2.4, 0.7, 0.13], [0.1, 0.95, 0.1]]) { const q = 0.54 - y * 0.07, x = Math.sin(a) * q, z = -Math.cos(a) * q; add(geo.cyl(r, r, 0.06, 14), lamp, [x, y, z], [Math.PI / 2, 0, a + Math.PI], 1); add(geo.torus(r + 0.015, 0.03, 16, 5), wood, [x * 1.08, y, z * 1.08], [Math.PI / 2, 0, a + Math.PI], 1, '#9a6a50'); for (const t of [0, 1]) add(geo.box(t ? 0.02 : r * 2, 0.02, t ? r * 2 : 0.02, 0.004), wood, [x * 1.11, y, z * 1.11], [Math.PI / 2, 0, a + Math.PI], 1, '#6a4030'); }
    add(root([[0.5, 1.45, 0.1], [0.62, 1.8, 0.1], [0.56, 2.05, 0.14]], () => 0.085, 8, 7), wood, [0, 0, 0], 0, 1, '#b08a78'); add(geo.lathe([[0, 0.12], [0.17, 0], [0.15, -0.03], [0, -0.03]].reverse(), 10), wood, [0.56, 2.08, 0.14], 0, 1, '#c89a80');
    for (let i = 0; i < 3; i++) add(geo.cyl(0.3 - i * 0.06, 0.3 - i * 0.06, 0.07, 12), wood, [0, -0.02 - i * 0.05, -0.78 - i * 0.2], 0, [1, 1, 0.6], '#8a8090');
  };
  const houseCap = mushroom({ p: 'payung', R: 1.12, c: 0.95, r: 0.42, seg: 30, fins: 40, warts: 16, wob: 0.03 }).filter(([, q]) => q !== 'stem').map(([g, q]) => [g.clone().translate(0, 1.25, 0), q]);

  const merged = (parts) => { const b = new geo.Batch(), g = new THREE.Group(); for (const [q, m, M, tint] of parts) b.add(q, m, M || [0, 0, 0], 0, 1, tint); b.build(g); return g.children.map((o) => o.geometry); };
  const trunkM = mat({ color: '#ffffff', roughness: 1, envMapIntensity: 0.3, rim: ['#6fc4e0', 0.5, 2.2], ...UVQ, pars: PQ, uniforms: UL, surf: `float fb = nz(vec2(vQ.x * 4.0 + vQ.y * 0.01, vQ.y * 0.018)).r * 0.6 + nz(vec2(vQ.x * 9.0, vQ.y * 0.05)).r * 0.4, fs = smoothstep(0.30, 0.68, fb); normal = bumpN(normal, fs, 0.16); ${RE} float ms = smoothstep(0.50, 0.66, nz(vec2(vQ.x * 2.0, vQ.y * 0.06)).r + 0.30 * exp(-vQ.y * 0.35)); diffuseColor.rgb = mix(mix(vec3(0.018, 0.016, 0.028), vec3(0.125, 0.092, 0.110), fs), vec3(0.03, 0.12, 0.085) * (0.5 + fb), ms * 0.75); ${LIT}` });
  // Old trunk with wide roots. Height 1 is 30 units.
  const trunkG = [1, 2, 3].map((s) => { const pts = [[1, 0], [1, 0.012], [1, 0.03], [1, 0.06], [1, 0.12], [0.98, 0.25], [0.94, 0.5], [0.9, 1]]; return rev(pts, 15, 0, 30, ([x, y, z], t, a) => { const f = 1 + 2.3 * Math.exp(-y * 34) * (0.35 + 0.65 * Math.max(0, Math.sin(a * 6 + s) + Math.sin(a * 3 + s * 2) * 0.6)) + 0.09 * Math.sin(a * 11 + s) + Math.sin(a * 2 + y * 9 + s) * 0.08; return [x * f + Math.sin(y * 7 + s) * 0.9 * y ** 0.5, y * 30, z * f + Math.cos(y * 6 + s) * 0.7 * y ** 0.5]; }); }).map((g, s) => merged([[g, trunkM], ...[0, 1, 2].map((i) => { const a = i * 2.1 + s * 1.3, h = 4.2 + i * 3.3 + s, X = Math.cos(a), Z = Math.sin(a); return [root([[0, h, 0], [X * 1.6, h + 0.9, Z * 1.6], [X * 2.9, h + 1.4 + i * 0.4, Z * 2.6], [X * 3.9 + Z * 0.6, h + 3.4, Z * 3.4], [X * 4.6 + Z * 1.4, h + 4.2 + i, Z * 4.2]], (t) => 0.42 * (1.12 - t), 7, 4), trunkM]; }).map(([q, m]) => { const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), u.getX(i)); return [q, m]; })])[0]);
  const shelfG = rev([[0.02, -0.16], [0.7, -0.05], [1, 0], [0.98, 0.07], [0.7, 0.16], [0.35, 0.2], [0, 0.2]], 22, 0, 1);

  // ---------- Joined outlines: roots and earth banks follow them without breaks ----------
  const lines = (edges, step = 0.32) => {
    const left = edges.slice(), out = [], near = (p, q) => V2(p[0] - q[0], p[2] - q[2]) < 0.14 && Math.abs(p[1] - q[1]) < 0.25;
    while (left.length) {
      const c = [left.pop()];
      for (let go = true; go;) { go = false; for (let i = 0; i < left.length; i++) { if (near(c[c.length - 1].b, left[i].a)) c.push(left.splice(i, 1)[0]); else if (near(left[i].b, c[0].a)) c.unshift(left.splice(i, 1)[0]); else continue; go = true; break; } }
      const L = [0]; for (const e of c) L.push(L[L.length - 1] + V2(e.b[0] - e.a[0], e.b[2] - e.a[2]));
      const len = L[L.length - 1], n = Math.max(2, Math.round(len / step)), pts = [], loop = near(c[c.length - 1].b, c[0].a);
      for (let i = 0; i <= n; i++) {
        const s = (i / n) * len; let j = 0; while (j < c.length - 1 && L[j + 1] < s) j++;
        const e = c[j], f = (s - L[j]) / (L[j + 1] - L[j] || 1); let nx = 0, nz = 0;
        for (let q = 0; q < c.length; q++) { const m = (L[q] + L[q + 1]) / 2, dd = loop ? Math.min(Math.abs(m - s), len - Math.abs(m - s)) : Math.abs(m - s), w = Math.max(0, 0.75 - dd) * (L[q + 1] - L[q]) + (q === j ? 0.02 : 0); nx += c[q].nx * w; nz += c[q].nz * w; }
        const l = V2(nx, nz) || 1; pts.push({ p: [0, 1, 2].map((q) => e.a[q] + (e.b[q] - e.a[q]) * f), n: [nx / l, nz / l], s });
      }
      out.push({ pts, len, loop });
    }
    return out;
  };
  const bank = (b, { pts }) => {
    const rows = [[-0.02, -0.004], [0.10, -0.03], [0.24, -0.12], [0.30, -0.36], [0.36, -0.75], [0.62, -1.2], [1.0, -1.75], [1.25, -2.3]], pos = [];
    const P = (i, j) => { const { p, n } = pts[i], [o, y] = rows[j], w = (N(p[0] * 0.09 + j * 0.21, p[2] * 0.09 + y * 0.2) - 0.5) * (j < 2 ? 0 : 0.35 + j * 0.13), q = o + w; return [p[0] + n[0] * q, p[1] + (p[1] - LY + 0.4) / 2.0 * y + (j < 1 ? 0 : w * 0.25), p[2] + n[1] * q]; };
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < rows.length - 1; j++) { const A = P(i, j), B = P(i + 1, j), D = P(i + 1, j + 1), E = P(i, j + 1); pos.push(...A, ...B, ...D, ...A, ...D, ...E); }
    b.add(geo.flat(geo.fromTris(pos), 1.2), soil);
    for (let i = 2; i < pts.length - 2; i += 3 + Math.floor(rand() * 4)) { // roots that hang into the water
      const { p, n } = pts[i], sx = (rand() - 0.5) * 1.1, q = (o, y, k0) => [p[0] + n[0] * o - n[1] * sx * k0, p[1] + y, p[2] + n[1] * o + n[0] * sx * k0], d = p[1] - LY;
      (b.low || b).add(root([q(0.02, -0.02, 0), q(0.30, -0.10, 0.2), q(0.42, -d * 0.45, 0.6), q(0.62, -d * 0.85, 0.9), q(1.0, -d - 0.3, 1.2)], (t) => (0.05 + rand() * 0.01 + 0.05 * (1 - t)), 7, 5), bark);
    }
  };
  // Rail: two roots twist around each other on the line where the ball bounces.
  const rail = (b, { pts, len, loop }) => {
    const end = (s) => (loop ? 1 : Math.min(1, Math.min(s, len - s) / 0.45 + 0.12)), seg = Math.max(4, Math.round(len / 0.34)), seed = rand();
    const strand = (o, y, r, tw, amp) => { const P = pts.map(({ p, n, s }) => { const a = s * tw + seed * 9, e = end(s), q = o + Math.cos(a) * amp; return [p[0] + n[0] * q, p[1] - 0.05 + (y + Math.sin(a) * amp + (N(s * 0.07 + seed, 0.3) - 0.5) * 0.14) * e, p[2] + n[1] * q]; }); if (P.length > 2) b.add(root(P, (t) => r * (0.82 + 0.4 * N(t * len * 0.13 + seed, 0.7)) * end(t * len) ** 0.6, seg, 6), bark); };
    strand(0.16, 0.19, 0.155, 1.1, 0.03); if (len > 1) strand(0.17, 0.23, 0.075, 2.6, 0.13);
    for (const q of pts) {
      if (q.s < 0.5 || len - q.s < 0.5) continue;
      const x = q.p[0] + q.n[0] * 0.42, z = q.p[2] + q.n[1] * 0.42, u = rand();
      if (u < 0.15) clump(b, [x, q.p[1] - 0.12, z], 2 + Math.floor(rand() * 4), 0.42, ['laut', 'ungu', 'laut', 'mawar'][Math.floor(rand() * 4)], 0.16); else if (u < 0.27) fern(b, [x, q.p[1] - 0.1, z], 0.4 + rand() * 0.25, 5); else if (u < 0.3) vine(b, [x, q.p[1] - 0.1, z], 0.5 + rand() * 0.3);
    }
    grass(b, blade, Math.round(len * 5), (R) => { const q = pts[Math.floor(R() * pts.length)], o = 0.28 + R() * 0.25; return [q.p[0] + q.n[0] * o + (R() - 0.5) * 0.2, q.p[1] - 0.12, q.p[2] + q.n[1] * o + (R() - 0.5) * 0.2]; }, Math.round(len * 10), 0.26);
  };

  // ---------- Course style ----------
  const own = (f) => ['tudung', 'daun', 'daunjalan', 'akar'].includes(f.kind);
  const hidden = mat({ color: '#000' }); hidden.visible = false;
  const local = (f, r) => ({ ...UL, uC: { value: new THREE.Vector3(f.cx, f.cz, r) } });
  const POLAR = 'vec2 pq = vWp.xz - uC.xy; float pr = length(pq) / uC.z, pa = atan(pq.y, pq.x) / 6.28318;';
  const capFloor = (f) => floorMat({
    color: '#ffffff', roughness: 0.55, envMapIntensity: 0.7, uniforms: { ...local(f, f.round[2]), uGl: { value: new THREE.Color(CY) } }, pars: `uniform vec3 uC, uGl; ${LIGHTS}`,
    surf: `${POLAR} ${CAPS('pa', 'pr', 'vec3(0.30, 0.20, 0.42)')} float sp = nz(vWp.xz * 0.21).g, dots = smoothstep(0.20, 0.14, sp) * smoothstep(0.98, 0.7, pr); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.44, 0.60), dots * 0.6);
      totalEmissiveRadiance += uGl * (thin * thin * thin * (0.10 + 0.30 * gi) + ve * (0.05 + 0.6 * wv) * smoothstep(0.2, 0.7, qt) + smoothstep(0.90, 1.0, pr) * 0.7) ; ${LIT}`
  });
  const LEAFS = (gi) => `float sd = pow(abs(cos(pa * 6.28318 * 4.5)), 60.0 + 200.0 * pr) , s2 = pow(abs(cos(pa * 6.28318 * 9.0 + 1.5708)), 220.0 * pr + 20.0) * smoothstep(0.42, 0.6, pr), nr = max(sd, s2 * 0.7) * smoothstep(0.03, 0.14, pr), tx = nz(vec2(pa * 9.0, pr * 0.8)).b;
      float cr = smoothstep(0.06, 0.0, abs(fract(pr * 7.0 - abs(sin(pa * 6.28318 * 4.5)) * 1.2) - 0.5)) * 0.35;
      diffuseColor.rgb = mix(vec3(0.012, 0.085, 0.070), vec3(0.050, 0.235, 0.120), tx * 0.8 + 0.25 * nz(vWp.xz * 0.12).r) * (1.0 + cr * 0.6) * (1.12 - 0.45 * pr * pr); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.50, 0.32), nr * 0.6);
      float wv = pow(0.5 + 0.5 * sin(pr * 6.0 - uT * 1.7), 4.0); totalEmissiveRadiance += vec3(0.05, 0.75, 0.55) * (nr * (0.10 + ${gi} * wv) + smoothstep(0.90, 1.0, pr) * 0.35); roughnessFactor = 0.34 + 0.25 * tx;`;
  const leafFloor = (f) => floorMat({ color: '#ffffff', roughness: 0.4, envMapIntensity: 0.45, uniforms: local(f, f.round[2]), pars: `uniform vec3 uC; ${LIGHTS}`, surf: `${POLAR} ${LEAFS('0.7')} ${LIT}` });
  // Wood grain follows the root: xy is the start, zw the direction.
  const rootFloor = (f) => { const [a, c] = f.poly, l = V2(c[0] - a[0], c[1] - a[1]); return floorMat({ color: '#ffffff', roughness: 0.85, envMapIntensity: 0.5, uniforms: { ...UL, uD: { value: new THREE.Vector4(a[0], a[1], (c[0] - a[0]) / l, (c[1] - a[1]) / l) } }, pars: `uniform vec4 uD; ${LIGHTS} ${BUMP}`,
    surf: `vec2 e0 = vWp.xz - uD.xy; vec2 rq = vec2(dot(e0, uD.zw), dot(e0, vec2(-uD.w, uD.z))); rq.y += (nz(rq * 0.05).r - 0.5) * 0.8; float fb = nz(vec2(rq.y * 0.55, rq.x * 0.030)).r * 0.55 + nz(vec2(rq.y * 1.5 + 0.3, rq.x * 0.055)).r * 0.45, fs = smoothstep(0.32, 0.64, fb), ck = smoothstep(0.035, 0.0, abs(nz(vec2(rq.y * 0.40 + 0.6, rq.x * 0.022)).r - 0.5)); fs *= 1.0 - ck * 0.8;
      normal = bumpN(normal, fs, 0.03); ${RE} diffuseColor.rgb = mix(vec3(0.060, 0.040, 0.052), vec3(0.330, 0.225, 0.200), fs) * (0.8 + 0.4 * nz(vWp.xz * 0.1).r); float ms = smoothstep(0.55, 0.15, de + (nz(vWp.xz * 0.4).b - 0.5) * 0.7); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.19, 0.11) * (0.5 + fb), ms * 0.8);
      totalEmissiveRadiance += vec3(0.05, 0.85, 0.75) * smoothstep(0.05, 0.01, abs(de - 0.07)) * (0.15 + 1.1 * pow(0.5 + 0.5 * sin(rq.x * 2.2 - uT * 2.4), 6.0)); ${LIT}` }); };

  const style = {
    floor: (surf, f) => (f.kind === 'tudung' ? capFloor(f) : f.kind === 'daun' ? leafFloor(f) : f.kind === 'akar' ? rootFloor(f) : f.kind === 'daunjalan' ? hidden : floor), side: null,
    colors: { cup: '#ffd98a', flag: '#ff8a2a', portal: [CY, PK], coin: '#ffc93c', danger: PK },
    under(b, f, i, off, mover) {
      if (mover) return;
      const [ox, , oz] = off, x = f.cx + ox, z = f.cz + oz, y = f.y;
      if (f.kind === 'tudung') {
        const R = f.round[2], d = y - LY;
        b.add(rev([[R - 0.02, -0.005], [R + 0.07, 0.0], [R + 0.13, -0.07], [R + 0.10, -0.17], [R + 0.0, -0.20]].reverse(), 40, 0.9, 1), cap, [x, y, z], 0, 1, '#6a4a9c');
        b.add(rev([[0.3, -0.62], [R * 0.45, -0.5], [R * 0.8, -0.3], [R + 0.02, -0.18]], 40), gill, [x, y, z], 0, 1, CY);
        const n = 54, pos = [], uv = []; for (let j = 0; j < n; j++) for (let q = 0; q < 3; q++) { const a = (j / n) * TAU, r0 = 0.3 + (R - 0.3) * (q / 3), r1 = 0.3 + (R - 0.3) * ((q + 1) / 3), h = (r) => -0.62 + 0.44 * ((r - 0.3) / (R - 0.3)) ** 1.3, e = (r) => h(r) - 0.16 * Math.sin(Math.min(1, (r - 0.3) / (R - 0.3) + 0.12) * Math.PI), P = (r, v) => [Math.cos(a) * r, v, Math.sin(a) * r]; pos.push(...P(r0, h(r0)), ...P(r1, h(r1)), ...P(r1, e(r1)), ...P(r0, h(r0)), ...P(r1, e(r1)), ...P(r0, e(r0))); uv.push(j / n, q / 3, j / n, (q + 1) / 3, j / n, (q + 1) / 3, j / n, q / 3, j / n, (q + 1) / 3, j / n, q / 3); }
        b.add(geo.fromTris(pos, uv), gill, [x, y, z], 0, 1, CY); b.add(rev([[0.62, -d - 0.6], [0.5, -d], [0.36, -d * 0.7], [0.3, -0.55]], 14), stem, [x, y, z], 0, 1, CY);
      }
      if (f.kind === 'daun') {
        const R = f.round[2], d = y - LY, wv = (q, t, a) => { const w = (Math.sin(a * 5 + x) * 0.05 + Math.sin(a * 9) * 0.025) * t; return [q[0], q[1] + w, q[2]]; };
        b.add(rev([[0.05, -0.16], [R * 0.6, -0.12], [R + 0.05, -0.035], [R + 0.15, 0.05], [R + 0.13, 0.075], [R + 0.03, 0.0], [R - 0.03, -0.004]], 48, 0, 1, (q, t, a) => (V2(q[0], q[2]) > R - 0.01 ? wv(q, 1, a) : q)), leafy, [x, y, z], 0, 1, '#a8ffd8');
        b.add(root([[0, -0.1, 0], [0.1, -d * 0.4, 0.1], [0.45, -d * 0.8, -0.1], [0.5, -d - 0.6, -0.2]], (t) => 0.13 + t * 0.05, 14, 8), leafy, [x, y, z], 0, 1, '#7fd0b0');
        for (let j = 0; j < 9; j++) { const a = (j / 9) * TAU; b.add(root([[Math.cos(a) * 0.1, -0.19, Math.sin(a) * 0.1], [Math.cos(a) * R * 0.5, -0.15, Math.sin(a) * R * 0.5], [Math.cos(a) * R * 0.98, -0.06, Math.sin(a) * R * 0.98]], (t) => 0.06 * (1.1 - t), 6, 5), leafy, [x, y, z], 0, 1, '#7fd0b0'); }
      }
      if (f.kind === 'akar') {
        const [a, c, , e] = f.poly, w = V2(a[0] - e[0], a[1] - e[1]), m0 = [(a[0] + e[0]) / 2, y, (a[1] + e[1]) / 2], dx = c[0] - a[0], dz = c[1] - a[1], len = V2(dx, dz), rise = (f.sx * dx + f.sz * dz) / len, M = geo.matrix(m0, [0, -Math.atan2(dz, dx), 0]).multiply(geo.matrix([0, 0, 0], [0, 0, Math.atan(rise)]));
        b.add(root([[-0.1, 0, 0], [len * 0.33, -0.02, 0.05], [len * 0.66, -0.03, -0.05], [len + 0.1, 0, 0]], () => w * 0.5, 14, 14), bark, M.clone().multiply(geo.matrix([0, -w * 0.33 - 0.015, 0], 0, [1, 0.66, 1])), 0, 1, '#c8b8c0');
        for (const s of [-1, 1]) b.add(root(Array.from({ length: 7 }, (_, q) => [(q / 6) * len, -0.12 + Math.sin(q * 2.1 + s) * 0.04, s * (w * 0.5 + 0.04 + Math.sin(q * 1.7) * 0.05)]), (t) => 0.10 + Math.sin(t * 9) * 0.02, 18, 6), bark, M);
        for (let q = 0; q < 3; q++) b.add(root([[0, -0.3, 0], [0.2, -0.9, (q - 1) * 0.3], [0.1, -1.4, (q - 1) * 0.5], [0.4, -2.1, (q - 1) * 0.8]], (t) => 0.12 - t * 0.05, 8, 6), bark, M.clone().multiply(geo.matrix([len * (0.25 + q * 0.25), 0, 0])));
      }
    },
    rail(b, s, len) {
      if (s.when || len < 0.1) return; // static rails come from `lines`, leaves have their own curled edge
    },
    post: () => null, wall: () => null,
    mover: (m) => (m.kind === 'siput' ? snail() : new THREE.Group()),
    pad(p, i) { const o = pads[i] = launcher(p); return o.g; }
  };
  const pads = [];

  // Launch mushroom: rings run to the center, chevrons and spores show the flight.
  const launcher = (p) => {
    const g = new THREE.Group(), lid = new THREE.Group(), b = new geo.Batch(), R = p.r + 0.2, dir = Math.atan2(p.v[1], p.v[0]);
    b.add(rev([[R * 0.5, -0.02], [R * 0.96, 0.0], [R, 0.05], [R * 0.97, 0.10], [R * 0.86, 0.125], [R * 0.5, 0.10], [0, 0.09]], 36, 1, 0), cap, [0, 0, 0], 0, 1, '#b83a86');
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; b.add(wart, cap, [Math.cos(a) * R * 0.9, 0.115, Math.sin(a) * R * 0.9], a, [0.07, 0.035, 0.07], '#ffe0f2'); }
    b.build(lid);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(R * 1.7, R * 1.7).rotateX(-Math.PI / 2), fxMat({ add: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, frag: `vec2 q = (vUv - 0.5) * 2.0; float r = length(q), w = fract(r * 1.6 + uT * 0.8); float x = q.x * 1.7, y = abs(q.y) * 1.7, cv = smoothstep(0.10, 0.04, abs(fract((x + y * 0.9) * 1.25 - uT * 1.1) - 0.5) * 0.8) * smoothstep(0.62, 0.5, y) * smoothstep(1.0, 0.7, r);
      alpha = (smoothstep(0.8, 1.0, w) * 0.22 + cv * 0.9) * smoothstep(1.0, 0.9, r); col = mix(vec3(1.0, 0.16, 0.5), vec3(1.5, 0.9, 1.2), cv);` })); top.position.y = 0.135; top.rotation.y = -dir; lid.add(top); g.add(lid);
    const n = 15, T = (p.up + Math.sqrt(p.up * p.up - 40 * (p.dy || 0))) / 20, arc = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 1), fxMat({ add: true, frag: 'float id = vWp.y * 0.5 + vWp.z; alpha = smoothstep(3.0, 6.0, length(vWp - cameraPosition)) * (0.25 + 0.75 * pow(0.5 + 0.5 * sin(uT * 5.0 - length(vWp.xz - uA.xz) * 1.1), 4.0)); col = vec3(1.6, 0.35, 0.95);', uniforms: { uA: { value: new THREE.Vector3(p.x, 0, p.z) } }, pars: 'uniform vec3 uA;' }), n);
    for (let i = 0; i < n; i++) { const t = ((i + 1) / n) * T; arc.setMatrixAt(i, geo.matrix([p.v[0] * t, 0.2 + p.up * t - 10 * t * t, p.v[1] * t], 0, 1 - i * 0.03)); } arc.frustumCulled = false; arc.renderOrder = 941; g.add(arc);
    return { g, lid, k: 0, t: 0 };
  };

  // Bouncy mushroom, radius 1. The ball touches the cap at the widest place.
  const DOME = [[0.72, 0.20], [0.98, 0.24], [1.05, 0.42], [1.02, 0.66], [0.9, 0.92], [0.68, 1.12], [0.4, 1.24], [0, 1.28]];
  const bounceG = merged([[rev(DOME, 30, 1, 0), cap, null, '#c02a78'], ...Array.from({ length: 17 }, (_, i) => { const t = Math.sqrt((i + 0.6) / 17) * 0.86, a = i * 2.4, f = (1 - t) * 7, j = Math.min(6, Math.floor(f)), A = DOME[j], B = DOME[j + 1], q = f - j, r = A[0] + (B[0] - A[0]) * q, y = A[1] + (B[1] - A[1]) * q, th = Math.atan2(B[1] - A[1], A[0] - B[0]), s = 0.10 + 0.07 * ((i * 3) % 4) / 4; return [wart, cap, geo.matrix([Math.cos(a) * r, y, Math.sin(a) * r], [0, -a, 0]).multiply(geo.matrix([0, 0, 0], [0, 0, -th], [s, s * 0.45, s])), '#ffe6f4']; })])[0];

  // ---------- Animals ----------
  const eye = mat({ color: '#ffffff', vertexColors: true, roughness: 0.12, envMapIntensity: 1.6, emissive: '#ffffff', emissiveIntensity: 0.05, surf: 'totalEmissiveRadiance += vColor.rgb * 0.35;' });
  const snail = () => {
    const g = new THREE.Group(), b = new geo.Batch(), skin = '#c8b8ff';
    b.add(root([[-0.95, 0.02, 0], [-0.5, 0.10, 0], [0, 0.15, 0], [0.4, 0.17, 0], [0.68, 0.36, 0], [0.76, 0.66, 0]], (t) => 0.05 + 0.16 * Math.sin(Math.min(1, t * 1.25 + 0.05) * Math.PI) ** 0.6 + (t > 0.7 ? 0.05 : 0), 22, 10), stem, [0, 0, 0], 0, [1, 1, 1.25], '#7a5cff');
    b.add(geo.ball(0.19, 14, 10), stem, [0.8, 0.72, 0], 0, [1.1, 0.95, 1], '#7a5cff'); b.add(shellG, shell, [-0.12, 0.66, -0.04], [0, 0, 0.3], 1.28, '#ff9a4a');
    for (const z of [-1, 1]) { b.add(root([[0.82, 0.82, z * 0.07], [0.92, 1.0, z * 0.12], [0.96, 1.2, z * 0.17]], () => 0.032, 6, 6), stem, [0, 0, 0], 0, 1, '#7a5cff'); b.add(geo.ball(0.075, 10, 8), eye, [0.97, 1.24, z * 0.17], 0, 1, '#ffffff'); b.add(geo.ball(0.045, 8, 6), eye, [1.02, 1.25, z * 0.175], 0, 1, '#0a0612'); b.add(geo.ball(0.045, 8, 6), lamp, [0.93, 0.70, z * 0.13], 0, [0.6, 0.6, 0.6], '#ff6a90'); }
    b.build(g); const out = new THREE.Group(), gl = fx.glow('#ffa53a', 2.6, 0.22); gl.position.y = 0.6; out.add(g, gl); let last = null, to = 0;
    out.userData.update = (dt, t, st, o) => { const vx = last === null ? 0 : (o.x - last) / Math.max(dt, 1e-3); last = o.x; if (Math.abs(vx) > 0.05) to = vx > 0 ? 0 : Math.PI; g.rotation.y += (to - g.rotation.y) * Math.min(1, dt * 4); const w = Math.sin(view.time * 3.2); g.scale.set(1 + w * 0.035, 1 - w * 0.03, 1); };
    return out;
  };

  // Caterpillar fur: body, hair, and legs share one shape. uv.y: up to 1 body, 2 hair, 3 legs.
  const uWalk = { value: 0 }, uWake = { value: 0 };
  const fur = mat({
    color: '#ffffff', vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, envMapIntensity: 0.6, rim: ['#ffe9c0', 0.9, 2.0], uniforms: { ...UL, uWalk, uWake }, vpars: 'attribute float aPh; uniform float uWalk; varying vec2 vQ; varying vec3 vL;', pars: `varying vec2 vQ; varying vec3 vL; uniform float uWake; ${LIGHTS}`,
    vert: `vQ = uv; vL = position; float lg = step(2.5, uv.y) * step(uv.y, 3.5), hr = step(1.5, uv.y) * (1.0 - lg), lw = uT * 13.0 + aPh * 1.15 + step(0.0, position.z) * 0.6; transformed.x += lg * sin(lw) * 0.20 * uWalk * (0.55 - position.y); transformed.y += lg * max(0.0, cos(lw)) * 0.20 * uWalk;
      transformed += hr * fract(uv.x) * vec3(sin(uT * 2.1 + position.y * 7.0 + aPh), 0.4 * sin(uT * 1.7 + position.x * 9.0), cos(uT * 1.9 + position.x * 7.0)) * (0.035 + 0.05 * uWalk);`,
    surf: `vec3 ql = normalize(vL - vec3(0.0, 0.72, 0.0)); float hd = step(19.5, vQ.y), sh = vQ.y > 9.5 ? vQ.y - 10.0 - hd * 10.0 : -1.0, hr = step(1.5, vQ.y) * step(vQ.y, 2.5), lg = step(2.5, vQ.y) * step(vQ.y, 3.5);
      if (hd > 0.5 && ql.x + sh * 0.4 > 0.52) discard;
      if (sh >= 0.0) { vec2 cc = vec2(atan(ql.y, ql.z) / 6.28318 * 62.0, acos(clamp(ql.x, -1.0, 1.0)) * 11.0 + sh * 0.6), ci = floor(cc), cf = fract(cc) - 0.5; vec4 rn = texture2D(uNoise, (ci + 0.5) / 256.0); if (length(cf + (rn.ab - 0.5) * 0.5) > 0.62 * (1.0 - sh) * (0.55 + 0.6 * rn.a) + 0.04) discard; diffuseColor.rgb *= 0.55 + 0.75 * sh; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.86, 0.60), sh * sh * 0.75); } diffuseColor.rgb = vColor.rgb * mix(1.0, 0.55 + 0.75 * fract(vQ.x), hr) * mix(vec3(0.62, 0.40, 0.52), vec3(1.0), smoothstep(-0.7, 0.5, ql.y));
      float sp = min(length(ql - normalize(vec3(0.0, 0.62, 0.78))), length(ql - normalize(vec3(0.0, 0.62, -0.78)))), s2 = min(length(ql - normalize(vec3(0.0, 0.02, 1.0))), length(ql - normalize(vec3(0.0, 0.02, -1.0)))); float on = (smoothstep(0.24, 0.19, sp) + smoothstep(0.17, 0.12, s2)) * (1.0 - lg);
      totalEmissiveRadiance += diffuseColor.rgb * 0.16; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.25, 0.28), on * 0.9); totalEmissiveRadiance += vec3(0.03, 0.80, 0.74) * on * (0.30 + uWake * (0.6 + 0.3 * sin(uT * 4.0))); ${LIT}`
  });
  const hairs = (n, r, len, w, seed, sx = 1) => {
    const pos = [], nor = [], uv = [], rr = (() => { let q = seed; return () => { q = (q * 16807) % 2147483647; return q / 2147483647; }; })();
    for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 1.62, a = i * 2.39996 + rr() * 0.3, q = Math.sqrt(1 - y * y), d = [Math.cos(a) * q, y, Math.sin(a) * q], l = len * (0.6 + rr() * 0.8), u = [-Math.sin(a), 0, Math.cos(a)], lean = [(rr() - 0.5) * 0.35, -0.10 + (rr() - 0.5) * 0.2, (rr() - 0.5) * 0.35];
      for (const [e, s] of [[0, -1], [0, 1], [1, 0]]) { pos.push((d[0] * (r + l * e) + lean[0] * l * e * 2) * sx + u[0] * w * s, 0.72 + d[1] * (r * 0.92 + l * e) + lean[1] * l * e * 2, d[2] * (r + l * e) + lean[2] * l * e * 2 + u[2] * w * s); nor.push(...d); uv.push(e * 0.99, 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
  };
  const legs = (r) => [-1, 1].flatMap((z) => [-1, 1].map((x) => { const g = geo.lathe([[0, -0.02], [0.13, 0], [0.15, 0.06], [0.10, 0.16], [0.09, 0.34], [0, 0.36]], 9); g.translate(x * 0.24, 0, z * r * 0.62); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0, 3); return g; }));
  const one = (g, y = 0.5) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0, y); return g; };
  const caterpillar = (g, nodes) => {
    const n = nodes.length - 1, body = merged([[one(geo.ball(0.74, 18, 12).scale(0.92, 0.92, 1)).translate(0, 0.72, 0), fur], ...legs(0.74).map((q) => [q, fur, null, '#7a3a78']), [hairs(110, 0.74, 0.42, 0.012, 77, 0.95), fur, null, '#fff0c8']])[0], coat = merged(Array.from({ length: 8 }, (_, i) => { const h = (i + 1) / 9, q = 1 + h * 0.34; return [one(geo.ball(0.74, 13, 8).scale(0.92 * q, 0.92 * q, q), 10 + h).translate(0, 0.72 - h * 0.03, 0), fur]; }))[0];
    coat.setAttribute('aPh', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i + 1), 1));
    body.setAttribute('aPh', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i + 1), 1));
    const segs = geo.scatter(g, body, fur, Array.from({ length: n }, (_, i) => [[0, 0, 0], 0, 1, i % 2 ? '#ff9e3a' : '#ffd277'])); segs.frustumCulled = false; const wool = geo.scatter(g, coat, fur, Array.from({ length: n }, (_, i) => [[0, 0, 0], 0, 1, i % 2 ? '#ff9e3a' : '#ffd277']), { cast: false }); wool.frustumCulled = false;
    const head = new THREE.Group(), hb = new geo.Batch(), P = (x, y, z) => [x, 0.92 + y, z];
    hb.add(one(geo.ball(0.92, 24, 16).scale(0.96, 0.92, 1)), fur, P(0, 0, 0), 0, 1, '#ffc25a'); for (let i = 0; i < 8; i++) { const h = (i + 1) / 9, q = 1 + h * 0.24, sg = one(geo.ball(0.92, 16, 10).scale(0.96 * q, 0.92 * q, q), 20 + h).translate(-h * 0.10, 0.92, 0); hb.add(sg, fur, [0, 0, 0], 0, 1, '#ffc25a'); }
    for (const z of [-1, 1]) {
      hb.add(root([[0.30, 1.72, z * 0.28], [0.36, 2.12, z * 0.42], [0.62, 2.38, z * 0.56]], (t) => 0.055 - t * 0.02, 10, 7), eye, [0, 0, 0], 0, 1, '#5a2050'); hb.add(one(geo.ball(0.13, 12, 9)), gill, [0.66, 2.42, z * 0.58], 0, 1, z > 0 ? CY : PK);
      hb.add(geo.ball(0.16, 12, 8), eye, P(0.76, -0.20, z * 0.52), [0, -z * 0.55, 0], [0.35, 0.65, 1], '#ff5a80');
    }
    hb.add(geo.ball(0.11, 12, 8), eye, P(0.93, -0.02, 0), 0, [0.8, 0.75, 1.1], '#7a2f58'); hb.add(root(Array.from({ length: 9 }, (_, i) => { const a = -1.05 + i * 0.2625; return [0.90 - Math.abs(a) * 0.10, 0.68 - Math.cos(a) * 0.13 + 0.06, Math.sin(a) * 0.25]; }), () => 0.026, 16, 5), eye, [0, 0, 0], 0, 1, '#3a0f28');
    hb.build(head); const hm = head.children.find((m) => m.material === fur); hm.geometry.setAttribute('aPh', new THREE.Float32BufferAttribute(new Float32Array(hm.geometry.attributes.position.count), 1));
    for (const m of head.children) m.castShadow = m === hm;
    const eyes = new THREE.Group(), eb = new geo.Batch(); eyes.position.y = 1.12; head.add(eyes);
    for (const z of [-1, 1]) { const E = geo.matrix([0.72, 0, z * 0.36], [0, -z * 0.32, 0]), add = (rr, at, sc, c) => eb.add(geo.ball(rr, 14, 10), eye, E.clone().multiply(geo.matrix(at, 0, sc)), 0, 1, c); add(0.25, [0, 0, 0], [0.62, 1.12, 1], '#ffffff'); add(0.16, [0.095, -0.01, -z * 0.03], [0.6, 1.15, 1], '#140818'); add(0.055, [0.185, 0.085, -z * 0.03 + 0.05], 1, '#ffffff'); add(0.028, [0.19, -0.07, -z * 0.03 - 0.05], 1, '#ffffff'); }
    eb.build(eyes, { cast: false });
    g.add(head);
    const M = new THREE.Matrix4(), last = nodes.map(() => null), sp = nodes.map(() => 0); let yaw = 0, open = 0;
    return (dt, awake, look) => {
      const T = view.time, p = nodes.map((q) => q.position); let mv = 0;
      p.forEach((q, i) => { const d = last[i] ? V2(q.x - last[i][0], q.z - last[i][1]) / Math.max(dt, 1e-3) : 0; last[i] = [q.x, q.z]; sp[i] += (Math.min(1, d / 2.4) - sp[i]) * Math.min(1, dt * 14); mv = Math.max(mv, sp[i]); });
      uWalk.value += (mv - uWalk.value) * Math.min(1, dt * 8); uWake.value += ((awake ? 1 : 0.12) - uWake.value) * Math.min(1, dt * 2);
      const dir = (i) => { const a = p[Math.max(0, i - 1)], c = p[Math.min(n, i + 1)]; return -Math.atan2(a.z - c.z, a.x - c.x); };
      for (let i = 1; i <= n; i++) { const w = Math.sin(T * 1.5 - i * 0.55), hop = sp[i] * (0.10 + 0.24 * Math.abs(Math.sin(T * 9 - i * 0.9))), k0 = 1 + w * 0.028 + hop * 0.2, tp = i > n - 2 ? 0.92 - (i - n + 2) * 0.12 : 1; M.copy(geo.matrix([p[i].x, p[i].y + hop, p[i].z], [0, dir(i), 0], [tp * (1 - hop * 0.45), tp * k0, tp * (1 + w * 0.02)])); segs.setMatrixAt(i - 1, M); wool.setMatrixAt(i - 1, M); } segs.instanceMatrix.needsUpdate = wool.instanceMatrix.needsUpdate = true;
      const want = look ?? dir(0) - 0.35; yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * Math.min(1, dt * 3);
      head.position.set(p[0].x, p[0].y + sp[0] * 0.2 * Math.abs(Math.sin(T * 9)) + Math.sin(T * 1.5) * 0.03, p[0].z); head.rotation.set(awake ? Math.sin(T * 1.3) * 0.05 : 0.10, yaw, awake ? 0.05 : -0.16 + Math.sin(T * 1.2) * 0.02);
      open += ((awake ? (T % 3.7 < 0.13 ? 0.08 : 1) : 0.10) - open) * Math.min(1, dt * 16); eyes.scale.set(1, open, 1);
    };
  };

  // Long leaf that unrolls into a bridge. uFold 1: rolled up. 0: flat.
  const leafBridge = (g, a, c, w) => {
    const dx = c[0] - a[0], dz = c[1] - a[1], L = V2(dx, dz), rise = Math.atan2(c[2] - a[2], L), uFold = { value: 1 }, X = 40, cross = [[-1, 0.20, 0.36], [-1, 0.27, 0.22], [-1, 0.16, 0.06], [-1, -0.05, 0], [-0.5, 0, 0.004], [0, 0, 0.012], [0.5, 0, 0.004], [1, -0.05, 0], [1, 0.16, 0.06], [1, 0.27, 0.22], [1, 0.20, 0.36]], pos = [], uv = [];
    const P = (i, j) => { const t = -0.06 + (i / X) * 1.2, k0 = t < 0.06 ? 0.55 + t * 7.5 : t < 0.96 ? 1 : Math.max(0.02, 1 - ((t - 0.96) / 0.18) ** 1.6), [s, o, y] = cross[j], q = s * w / 2 + Math.sign(s) * o; const sm = (e0, e1) => { const v = Math.max(0, Math.min(1, (t - e0) / (e1 - e0))); return v * v * (3 - 2 * v); }, lift = c[2] > a[2] ? 0.085 * sm(0.62, 0.76) * Math.min(1, Math.max(0, (1 - t) / 0.24)) : 0.06 * sm(0, 0.13) * (1 - sm(0.17, 0.32)); return [[t * L, lift + y * Math.min(1, k0 * 1.05) + 0.012, q * Math.min(1, k0)], [t, q / w + 0.5]]; };
    for (let i = 0; i < X; i++) for (let j = 0; j < cross.length - 1; j++) { const [A, B, D, E] = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]; for (const q of [A, D, B, A, E, D]) { pos.push(...q[0]); uv.push(...q[1]); } }
    const m = mat({
      solid: true, color: '#ffffff', roughness: 0.78, side: THREE.DoubleSide, envMapIntensity: 0.45, rim: RIM, uniforms: { ...UL, uFold }, vpars: 'uniform float uFold; varying vec2 vQ;', pars: `uniform float uFold; ${PQ}`,
      vert: `vQ = uv; vec2 sp = vec2(0.0); float an = 0.0; for (int i = 0; i < 14; i++) { float sq = position.x * (float(i) + 0.5) / 14.0 / ${L.toFixed(2)}; an = uFold * 11.5 * pow(sat(sq), 2.0); sp += vec2(cos(an), sin(an)) * position.x / 14.0; } an = uFold * 11.5 * pow(sat(position.x / ${L.toFixed(2)}), 2.0);
        float ey = position.y * (1.0 - 0.55 * uFold); transformed = vec3(sp.x - sin(an) * ey, sp.y + cos(an) * ey, position.z * (1.0 - uFold * (0.62 - 0.25 * sat(position.x / ${L.toFixed(2)}))));`,
      surf: `if (uFold > 0.02) normal = normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition))); ${RE} float ax = abs(vQ.y - 0.5) * 2.0, mid = smoothstep(0.045, 0.015, ax), lv = smoothstep(0.10, 0.02, abs(fract(vQ.x * 9.0 - ax * 1.1) - 0.5)) * smoothstep(1.1, 0.2, ax), tx = nz(vQ * vec2(1.2, 0.8)).b; float nr = max(mid, lv * 0.75);
        diffuseColor.rgb = mix(vec3(0.020, 0.110, 0.070), vec3(0.075, 0.270, 0.130), tx * 0.8 + 0.2 * ax); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.54, 0.32), nr * 0.6); float wv = pow(0.5 + 0.5 * sin(vQ.x * 9.0 - uT * 2.4), 4.0);
        totalEmissiveRadiance += vec3(0.05, 0.75, 0.50) * (nr * (0.08 + 0.55 * wv) + smoothstep(1.02, 1.2, ax) * 0.30); ${LIT}`
    });
    const mesh = new THREE.Mesh(geo.flat(geo.fromTris(pos, uv), 1.2), m); mesh.receiveShadow = true; mesh.frustumCulled = false;
    const out = new THREE.Group(); out.position.set(a[0], a[2], a[1]); out.rotation.set(0, -Math.atan2(dz, dx), 0); out.add(mesh); g.add(out); let x = 1, vel = 0;
    return (dt, open) => { const to = open ? 0 : 1; vel += ((to - x) * 30 - vel * 6.5) * dt; x += vel * dt; const q = Math.max(0, x); uFold.value = q; mesh.rotation.z = rise + q * 1.05 + (open ? Math.max(0, -x) * 0.25 : 0); mesh.castShadow = q < 0.02; return x; };
  };

  // Water lily pads, and dew drops
  const lilyG = (() => { const pos = [], uv = [], n = 18; for (let i = 0; i < n; i++) { const a0 = 0.16 + (i / n) * (TAU - 0.32), a1 = 0.16 + ((i + 1) / n) * (TAU - 0.32); for (const [r0, r1, y0, y1] of [[0, 0.8, 0, 0], [0.8, 1, 0, 0.07]]) { const P = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r], A = P(r0, a0, y0), B = P(r0, a1, y0), D = P(r1, a1, y1), E = P(r1, a0, y1), u0 = a0 / TAU, u1 = a1 / TAU; pos.push(...A, ...D, ...E); uv.push(u0, r0, u1, r1, u0, r1); if (r0) { pos.push(...A, ...B, ...D); uv.push(u0, r0, u1, r0, u1, r1); } } } return geo.fromTris(pos, uv); })();
  const lilyM = mat({ color: '#ffffff', roughness: 0.4, side: THREE.DoubleSide, envMapIntensity: 0.9, uniforms: UL, ...UVQ, pars: PQ, surf: `float pa = vQ.x, pr = vQ.y; ${LEAFS('0.5')} diffuseColor.rgb *= 0.8; ${LIT}` });
  const petal = (() => { const g = rev([[0, 0], [0.13, 0.10], [0.17, 0.26], [0.10, 0.46], [0, 0.60]], 6, 1, 0); return merged(Array.from({ length: 13 }, (_, i) => [g, gill, geo.matrix([0, 0, 0], [0, i * 2.4, 0]).multiply(geo.matrix([0, 0, 0], [0, 0, i < 5 ? 0.25 : 0.85], [1, i < 5 ? 0.9 : 1.1, 0.5]))]))[0]; })();
  const dewM = fxMat({ side: THREE.FrontSide, frag: `vec3 Nn = normalize(vN); float fr = pow(1.0 - sat(dot(Nn, V)), 2.0), hs = pow(sat(dot(reflect(-V, Nn), uFogC.xyz)), 30.0); col = vec3(0.25, 0.75, 0.80) * (0.25 + fr * 1.1) + vec3(1.0) * hs * 2.6 + vec3(0.5, 1.0, 0.9) * pow(sat(-dot(Nn, uFogC.xyz)), 3.0) * 0.6; alpha = 0.30 + 0.6 * fr + hs;` });

  const pondU = k.floorU;
  const pond = () => new THREE.Mesh(new THREE.PlaneGeometry(230, 230).rotateX(-Math.PI / 2), fxMat({
    transparent: false, depthWrite: true, uniforms: { ...UL, uMap: pondU.uMap, uBox: pondU.uBox }, pars: `uniform sampler2D uMap; uniform vec4 uBox; uniform vec4 uLp[${NL}]; uniform vec3 uLc[${NL}];`,
    frag: `vec2 q = vWp.xz * 0.075; float n1 = nz(q + uT * 0.006).r - 0.5, n2 = nz(q.yx * 1.1 - uT * 0.005).r - 0.5, n3 = nz(q * 3.1 - uT * 0.012).b - 0.5; vec3 Nn = normalize(vec3(n1 * 0.34 + n3 * 0.13, 1.0, n2 * 0.34 - n3 * 0.13)); vec3 R = reflect(-V, Nn); R.y = abs(R.y);
      float fr = pow(1.0 - sat(dot(Nn, V)), 3.5); vec3 up = mix(uFogA.rgb * 1.5, vec3(0.020, 0.045, 0.10), sat(R.y * 1.5)); col = mix(vec3(0.003, 0.030, 0.038), up, 0.22 + 0.75 * fr) + vec3(0.6, 1.0, 1.2) * pow(sat(dot(R, uFogC.xyz)), 260.0) * smoothstep(0.52, 0.72, nz(vWp.xz * vec2(0.55, 1.7) + uT * vec2(0.02, 0.05)).b) * 1.5;
      for (int i = 0; i < ${NL}; i++) { vec3 e = uLp[i].xyz - vWp; float l2 = dot(e, e), il = inversesqrt(l2 + 0.01); col += uLc[i] * (pow(sat(dot(R, e * il)), 34.0) * 0.55 * il * 2.0 + 0.022 / (1.0 + l2 * 0.35)); }
      vec2 mu = (vWp.xz - uBox.xy) * uBox.zw; float e0 = all(greaterThan(mu, vec2(0.0))) && all(lessThan(mu, vec2(1.0))) ? texture2D(uMap, mu).g * 2.0 : 2.0; float rp = sin(e0 * 9.0 - uT * 1.5 + n1 * 16.0);
      col += vec3(0.03, 0.50, 0.46) * smoothstep(1.9, 0.75, e0) * (0.06 + 0.5 * smoothstep(0.35, 1.0, rp) * smoothstep(-0.10, 0.16, n1 + n3 * 0.6));
      float al = nz(vWp.xz * 0.9).a, ac = nz(vWp.xz * 0.35 + 0.1).g, pa = smoothstep(0.50, 0.70, nz(vWp.xz * 0.022 + 0.2).r + n1 * 0.15); col += vec3(0.05, 0.9, 0.8) * smoothstep(0.13, 0.02, ac) * pa * max(0.0, 0.35 + 0.65 * sin(uT * 1.4 + al * 6.28 + vWp.x)) * 0.8;`
  }));

  // ---------- Scenery ----------
  let shafts;
  const backdrop = (root0) => {
    const w = pond(); w.position.set(0, LY, 30); root0.add(w);
    const trunks = [[], [], []]; // near to far, more and thinner
    const put = (x, z, r, i) => trunks[i % 3].push([[x, LY - 0.6, z], [(rand() - 0.5) * 0.14, rand() * TAU, (rand() - 0.5) * 0.14], [r, 1.5 + rand() * 0.6, r]]);
    [[-17, 24, 1.7], [18, 19, 1.9], [-22, 8, 2], [22, 4, 1.8], [-14, 39, 2.1], [15, 37, 1.7], [-27, 30, 2.4], [28, 31, 2.3], [-15, -9, 1.6], [16, -11, 1.8]].forEach(([x, z, r], i) => put(x, z, r, i));
    for (let i = 0; i < 58; i++) { const a = rand() * TAU, q = 42 + rand() * 52; const x = Math.cos(a) * q, z = 18 + Math.sin(a) * q; if (Math.abs(x) < 5 && z > 0) continue; put(x, z, 1.2 + rand() * 2.2, i); }
    trunkG.forEach((g, i) => geo.scatter(root0, g, trunkM, trunks[i], { cast: false }));
    const b = new geo.Batch(), hal = [];
    // Giant mushrooms behind the course
    for (const [kind, x, z, s, col, t] of [['agarik', 9, 49, 19, 'ungu', 1], ['parasol', -12, 55, 23, 'mawar', 2.2], ['parasol', 24, 41, 14, 'laut', 0.5], ['agarik', -25, 42, 13, 'laut', 4], ['lonceng', -4, 43, 11, 'laut', 3], ['lonceng', 0.5, 46, 8.5, 'ungu', 1], ['corong', 17, 33, 6.5, 'madu', 2], ['corong', -18, 32, 7, 'madu', 5], ['agarik', 30, 60, 22, 'mawar', 3], ['parasol', -34, 66, 26, 'ungu', 1], ['agarik', -33, 14, 12, 'mawar', 1], ['agarik', 33, 12, 13, 'ungu', 2], ['parasol', -24, -12, 12, 'laut', 1], ['parasol', 25, -14, 12, 'mawar', 1]]) {
      mound(b, x, z, s * 0.28 + 1.2, LY + 0.9, x + z); grow(b, kind, [x, LY + 0.5, z], s, col, t); hal.push([x, LY + s * 0.72, z - s * 0.1, s * 1.5, COLS[col].gl, 0.17]);
      for (let i = 0; i < 3; i++) { const a = rand() * TAU, q = s * 0.2 + 1; grow(b, rand() < 0.6 ? 'kecil' : 'kancing', [x + Math.cos(a) * q, LY + 0.5, z + Math.sin(a) * q], s * (0.1 + rand() * 0.1), ['laut', 'ungu', 'mawar'][i % 3]); }
    }
    for (const [x, z, r] of [[-17, 24, 1.7], [18, 19, 1.9], [-22, 8, 2], [22, 4, 1.8], [-14, 39, 2.1], [15, 37, 1.7]]) for (let i = 0; i < 7; i++) { const a = Math.atan2(8 - z, -x) + (rand() - 0.5) * 2.2, y = 0.6 + i * 1.15 + rand() * 0.4, s = 0.7 + rand() * 0.8; b.add(shelfG, cap, [x + Math.cos(a) * r * 0.98, y, z + Math.sin(a) * r * 0.98], a, [s, s, s], i % 3 ? '#a85a22' : '#3a7a88'); }
    b.build(root0, { cast: false }); root0.add(fx.glows(hal, 0.05));
    const mist = []; for (let i = 0; i < 34; i++) { const a = rand() * TAU, q = 19 + rand() * 48, x = Math.cos(a) * q, z = 16 + Math.sin(a) * q; if (z > 8 || Math.abs(x) > 24) mist.push([x, LY + 1.4 + rand() * 2.6, z, 9 + rand() * 13]); } root0.add(fx.puffs(mist, { light: '#5fb4c4', dark: '#2a3f74', bright: 0.6, alpha: 0.42 }));
    shafts = new THREE.Group(); for (const [x, z, r, l] of [[6, 20, 1.6, 30], [-7, 27, 2.2, 34], [13, 34, 2.4, 36], [-15, 17, 1.6, 30], [0, 40, 2.8, 38]]) { const s = fx.shaft('#8fd0ff', { r0: r * 1.5, r1: r * 0.55, h: l, bright: 0.24, dust: 1.5 }); s.position.set(x, LY, z); s.rotation.set(0.62, 0, -0.42); shafts.add(s); } root0.add(shafts);
    root0.add(fx.particles({ n: 150, size: 0.17, box: [30, 6, 44], center: [0, 1.9, 15], vel: [0.12, 0.05, 0.08], wander: 1.6, color: '#ffb03a', color2: '#ffd97a', bright: 3.4, twinkle: 1 }));
    root0.add(fx.particles({ n: 240, size: 0.075, box: [34, 12, 46], center: [0, 4.2, 15], vel: [0.05, 0.42, 0.02], wander: 0.5, color: '#38f0e0', color2: '#ff66c0', bright: 2.2, twinkle: 0.4, seed: 8 }));
  };

  const decorate = (i, C, g, cv) => {
    const b = new geo.Batch(), lights = [], hal = [], st = {}; b.low = new geo.Batch(); // low: small plants without shadows
    const light = (x, y, z, c, power = 1, w = 0.22, halo = 0) => { lights.push([x, y, z, w, new THREE.Color(c).multiplyScalar(power)]); if (halo) hal.push([x, y, z, halo, c, 0.32]); };
    lines(C.edges.filter((e) => !own(e.f))).forEach((l) => bank(b, l)); lines(C.edges.filter((e) => !own(e.f) && !e.open)).forEach((l) => rail(b, l));
    // Bouncy mushrooms
    const bs = C.segs.filter((s) => s.kind === 'pantul').map((s) => ({ s, k: 0, t: 0 }));
    const caps = geo.scatter(g, bounceG, cap, bs.map(({ s }) => [[s.ax, s.ya, s.az], 0, s.r])); caps.frustumCulled = false; caps.castShadow = true;
    const rings = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), fxMat({ add: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, frag: 'float r = length(vUv - 0.5) * 2.0, w = fract(uT * 0.55 + vWp.x * 0.0); alpha = smoothstep(0.05, 0.0, abs(r - 0.50 - w * 0.42)) * (1.0 - w) * 0.9 + smoothstep(1.0, 0.42, r) * 0.16; col = vec3(1.0, 0.13, 0.48);' }), bs.length);
    bs.forEach(({ s }, j) => { rings.setMatrixAt(j, geo.matrix([s.ax, s.ya + 0.03, s.az], 0, s.r * 2.1)); b.add(rev([[0.95, -0.05], [0.7, 0.05], [0.55, 0.3]], 16), stem, [s.ax, s.ya, s.az], 0, s.r, PK); light(s.ax, s.ya + 0.45, s.az, PK, 1.5, 0.9); }); rings.frustumCulled = false; rings.renderOrder = 907; g.add(rings);
    C.pads.forEach((p) => light(p.x, p.y + 0.5, p.z, PK, 1.6, 0.7));
    spots.length = buds.length = 0; st.update = scene[i]({ b, C, g, light, hal, cv }); buds.forEach((q) => hal.push([...q, 2.4, AM, 0.5]));
    // Lily pads float where the pond is open. Dew lies on the edges of leaves and caps.
    const inside = (x, z, r0) => C.edges.some((e) => { const ex = e.b[0] - e.a[0], ez = e.b[2] - e.a[2], t = Math.max(0, Math.min(1, ((x - e.a[0]) * ex + (z - e.a[2]) * ez) / (ex * ex + ez * ez || 1))); return V2(x - e.a[0] - ex * t, z - e.a[2] - ez * t) < r0; }) || C.floors.some((f) => f.poly.every((q, j) => { const n = f.poly[(j + 1) % f.poly.length]; return (n[0] - q[0]) * (z - q[1]) - (n[1] - q[1]) * (x - q[0]) > 0; })) || spots.some(([sx, sz, sr]) => V2(x - sx, z - sz) < sr * 0.8 + r0 * 0.4);
    const pads0 = [], lily = [], [bx0, bz0, bx1, bz1] = C.bounds;
    for (let q = 0; q < 420 && pads0.length < 78; q++) { const x = bx0 - 5 + rand() * (bx1 - bx0 + 10), z = bz0 - 3 + rand() * (bz1 - bz0 + 10), s = 0.35 + rand() * rand() * 1.0; if (N(x * 0.05, z * 0.05) < 0.47 || inside(x, z, s + 0.9) || pads0.some((o) => V2(o[0][0] - x, o[0][2] - z) < (o[2] + s) * 0.86)) continue; pads0.push([[x, LY + 0.05 + rand() * 0.03, z], rand() * TAU, s]); if (rand() < 0.3) lily.push([[x + s * 0.7, LY + 0.08, z + s * 0.6], rand() * TAU, 0.7 + rand() * 0.6, rand() < 0.5 ? PK : CY]); }
    geo.scatter(g, lilyG, lilyM, pads0, { cast: false }); if (lily.length) { geo.scatter(g, petal, gill, lily, { cast: false }); lily.slice(0, 8).forEach(([q, , , c]) => hal.push([q[0], q[1] + 0.3, q[2], 1.8, c, 0.35])); }
    const drops = (f, x, z) => Array.from({ length: 22 }, () => { const a = rand() * TAU, s = 0.035 + rand() * 0.055, q = f.round[2] * (0.88 + rand() * 0.1); return [[x + Math.cos(a) * q, f.y + 0.01, z + Math.sin(a) * q], 0, [s, s * 0.75, s]]; }), dew = C.floors.filter((f) => f.kind === 'tudung' && !f.when).flatMap((f) => drops(f, f.cx, f.cz));
    if (dew.length) geo.scatter(g, drop, dewM, dew, { cast: false, receive: false });
    for (const t of cv.tilts) geo.scatter(t.node, drop, dewM, drops(t.f, 0, 0), { cast: false, receive: false });
    b.low.build(g, { cast: false }); for (const m of b.build(g)) if ([gill, blade, leafy, lamp].includes(m.material)) m.castShadow = false; cv.root.traverse((o) => { if (o.material === gill) o.castShadow = false; });
    if (hal.length) g.add(fx.glows(hal, 0.12));
    const mine = pads.splice(0), M = new THREE.Matrix4();
    const boing = (o, dt) => { o.t += dt; o.k *= Math.exp(-dt * 4.2); return o.k * Math.cos(o.t * 21); };
    return {
      update(dt, t, stt) {
        lights.forEach((l, j) => { if (j < NL) { uLp.value[j].set(l[0], l[1], l[2], l[3]); uLc.value[j].set(l[4].r, l[4].g, l[4].b); } }); for (let j = lights.length; j < NL; j++) uLc.value[j].set(0, 0, 0);
        bs.forEach((o, j) => { const q = boing(o, dt), br = Math.sin(view.time * 2 + j) * 0.02, r = o.s.r, xz = r * (1 + q * 0.24 - br * 0.5); caps.setMatrixAt(j, M.makeScale(xz, r * (1 - q * 0.42 + br), xz).setPosition(o.s.ax, o.s.ya, o.s.az)); }); caps.instanceMatrix.needsUpdate = true;
        for (const o of mine) { const q = boing(o, dt); o.lid.scale.set(1 + q * 0.12, 1 + Math.max(-0.5, q * 2.2), 1 + q * 0.12); }
        st.update?.(dt, t, stt);
      },
      onEvent(e, v) {
        if (e.k === 'bounce') { const p = v.balls[e.b]; let o = null, m = 9; for (const q of bs) { const l = V2(q.s.ax - p.x, q.s.az - p.z) - q.s.r; if (l < m) { m = l; o = q; } } if (o) { o.k = 1; o.t = 0; const q = [o.s.ax, o.s.ya + 0.5, o.s.az]; v.bursts.add(q, v.time, { n: 36, color: PK, color2: '#ffd0ec', speed: 2.6, up: 3.2, size: 0.13, life: 1.1, bright: 3.4 }); v.rings.add([o.s.ax, o.s.ya + 0.05, o.s.az], { color: PK, r: 2, life: 0.55, fill: 0.7 }); } }
        if (e.k === 'pad') { const o = mine[e.i], p = C.pads[e.i]; o.k = 1; o.t = 0; v.bursts.add([p.x, p.y + 0.2, p.z], v.time, { n: 80, color: PK, color2: '#ffe0f4', speed: 2.6, up: 6.5, size: 0.15, life: 1.2, bright: 3.6 }); v.rings.add([p.x, p.y + 0.1, p.z], { color: PK, r: 2.6, life: 0.6, fill: 1 }); }
      }
    };
  };

  // Plants, houses, and animals beside each hole
  const scene = [
    ({ b, light }) => {
      nook(b, -0.1, 9.9, 1.9, 0.1, [['agarik', -0.1, 0.5, 2.5, 'ungu'], ['kancing', -0.9, -0.5, 0.9, 'laut'], ['lonceng', 0.8, -0.6, 1.3, 'laut'], ['lentera', -0.9, 0.4, 1.3]]); light(0.2, 1.7, 10.2, CY, 2.0, 0.16);
      nook(b, -9.6, 14.6, 2.6, 0.5, [['parasol', -0.3, 0.3, 4.4, 'mawar'], ['corong', 1.2, -0.7, 1.3, 'madu'], ['siput', 0.6, -1.2, 1.1, '#e09a6a'], ['lentera', 1.5, 0.3, 1.6]]); light(-9.6, 3.2, 14.6, PK, 1.7, 0.12);
      nook(b, -6.1, 4.3, 1.9, 0.0, [['rumah', 0, 0.1, 1.0, 'ungu'], ['corong', 1.2, 0.5, 1.0, 'madu']]); light(-5.9, 0.9, 3.2, AM, 2.2, 0.35, 2.6);
      nook(b, 7.6, 16.6, 2.4, 0.3, [['agarik', 0.3, 0.6, 3.8, 'laut'], ['lonceng', -0.9, -0.9, 2.0, 'ungu'], ['lonceng', -0.3, -1.3, 1.4, 'ungu'], ['lentera', -1.3, 0.1, 1.5]]); light(7.6, 2.4, 16.8, CY, 1.8, 0.14);
      nook(b, 9.4, 7.6, 2.2, 0.2, [['corong', 0, 0, 2.2, 'madu'], ['lonceng', -0.9, -0.7, 1.5, 'laut'], ['siput', 0.9, -1, 0.9, '#c87ab0']]); light(9.2, 1.9, 7.6, AM, 1.4, 0.2);
      nook(b, -5.6, 26.4, 2.8, 0.9, [['parasol', 0, 0, 5.4, 'laut'], ['rumah', 1.7, -1.4, 0.95, 'mawar']]); light(-3.9, 1.9, 24.2, AM, 2, 0.3, 2.4);
      nook(b, 5.6, 26, 2.6, 0.8, [['agarik', 0, 0, 5, 'mawar'], ['lonceng', -1.4, -0.6, 2, 'ungu']]); light(5.2, 3.4, 25.4, PK, 1.6, 0.12);
    },
    ({ b, light }) => {
      nook(b, 5.4, 4.2, 2.2, 0.3, [['rumah', 0.2, 0.2, 1.05, 'mawar'], ['lonceng', -1.2, 0.6, 1.6, 'laut']]); light(5.2, 1.3, 3.2, AM, 2.2, 0.35, 2.6);
      nook(b, 6.3, 11.6, 2.5, 0.2, [['agarik', 0.2, 0.3, 4.0, 'ungu'], ['kancing', -1.4, -0.8, 1.1, 'laut'], ['siput', 1.2, -1.3, 1.1, '#e09a6a'], ['lentera', -1.2, 0.4, 1.5]]); light(5.6, 2.6, 11.4, CY, 2.0, 0.14);
      nook(b, -1.9, 10.9, 1.7, 0, [['corong', 0.1, 0.2, 2.0, 'madu'], ['lonceng', -0.7, -0.7, 1.2, 'ungu'], ['lentera', -0.5, 0.7, 1.2]]); light(-1.7, 1.6, 10.9, AM, 1.6, 0.25);
      nook(b, 6.6, 18.4, 2.0, 0.3, [['parasol', 0, 0.2, 3.6, 'mawar'], ['lonceng', -0.8, -0.9, 1.5, 'laut']]); light(6.4, 2.8, 18.4, PK, 1.6, 0.14);
      nook(b, -10.8, 6.6, 2.2, 0.6, [['parasol', 0, 0, 4.2, 'laut'], ['corong', 0.9, -1, 1.1, 'madu']]); light(-10.4, 3, 6.6, CY, 1.6, 0.14);
      nook(b, -11.6, 15, 2.4, 0.4, [['agarik', 0, 0.2, 4.2, 'mawar'], ['lonceng', 1.2, -0.8, 1.8, 'ungu'], ['lentera', 1.6, 0.4, 1.6]]); light(-11, 2.8, 15, PK, 1.6, 0.14);
      nook(b, -5.8, 27, 2.8, 0.4, [['lonceng', 0, 0, 5.4, 'laut'], ['lonceng', 1.6, -0.6, 3.4, 'laut'], ['kancing', 2.2, -1.4, 1.2, 'ungu']]); light(-5, 3, 26, CY, 1.8, 0.12);
      nook(b, 5.4, 27.2, 2.8, 0.4, [['agarik', 0.4, 0.4, 5.6, 'ungu'], ['rumah', -1.2, -1.1, 0.95, 'madu']]); light(4, 1.6, 25.2, AM, 2, 0.3, 2.4);
    },
    ({ b, C, g, light, cv }) => {
      nook(b, -6.6, 4.4, 2.0, 0, [['rumah', 0, 0.2, 1.0, 'ungu'], ['lonceng', 1.0, 0.9, 1.3, 'laut']]); light(-6.3, 0.9, 3.4, AM, 2.2, 0.35, 2.6);
      nook(b, 3.0, 17.2, 1.6, 0, [['lonceng', 0.2, 0, 2.6, 'laut'], ['kancing', -0.5, -0.6, 0.9, 'ungu'], ['lentera', -0.6, 0.4, 1.2]]); light(3, 1.6, 17.2, CY, 1.6, 0.2);
      nook(b, 10.6, 5.2, 2.2, 0.2, [['agarik', 0.4, 0, 3.4, 'ungu'], ['corong', -0.9, -0.9, 1.1, 'madu'], ['lentera', -0.6, 0.9, 1.6]]); light(10.2, 2.2, 5.2, CY, 1.6, 0.16);
      nook(b, -9.6, 10.4, 2.3, 0, [['lonceng', -0.7, 0.5, 1.3, 'mawar'], ['corong', 0.2, -0.7, 0.9, 'madu'], ['siput', 1.1, 0, 1.2, '#e09a6a']]); light(-9.4, 1.2, 10.4, PK, 1.5, 0.25); nook(b, -13.6, 5.6, 2.4, 0.3, [['parasol', 0, 0, 4.4, 'mawar']]);
      nook(b, -10.6, 19, 2.2, 0.3, [['agarik', 0, 0, 4.4, 'laut'], ['lonceng', 1, -0.8, 1.8, 'ungu'], ['lentera', 1.4, 0.3, 1.5]]); light(-10, 2.8, 19, CY, 1.6, 0.14);
      nook(b, 7.8, 21, 2.3, 0.4, [['parasol', 0, 0, 4.6, 'laut'], ['lonceng', -0.9, -1, 1.8, 'ungu'], ['lentera', -1.4, 0, 1.6]]); light(7.6, 3, 21, CY, 1.6, 0.14);
      nook(b, -5.4, 30, 2.6, 0.6, [['agarik', 0, 0, 5.2, 'mawar'], ['rumah', 1.6, -1.2, 0.9, 'madu']]); light(-4, 1.6, 28, AM, 2, 0.3, 2.4);
      nook(b, 5.2, 30.2, 2.6, 0.6, [['agarik', 0, 0, 5, 'ungu'], ['lonceng', -1.4, -0.8, 2.2, 'laut']]); light(4.8, 3.4, 29.6, CY, 1.6, 0.12);
      // The log where the caterpillar sleeps
      const log = [[6.4, -1.05, 12.95], [8.4, -0.88, 13.45], [10.4, -0.45, 13.85], [12.8, -0.2, 13.55], [15.4, -0.2, 12.6], [18.4, -0.2, 11.8], [23, -0.2, 11], [28, -0.6, 10.4]];
      b.add(root(log, (t) => 1.0 * Math.min(1, 0.5 + t * 6), 40, 14), bark); spots.push([9, 13.5, 1.6], [13, 13.4, 1.6], [17, 12.2, 1.6]);
      for (let i = 0; i < 9; i++) { const t = i * 2 + 7.4, z = i % 2 ? 1 : -1; b.add(shelfG, cap, [t, -0.35 + (t > 10 ? 0.4 : 0), 13.2 + z * 0.95 - (t > 13 ? (t - 13) * 0.24 : 0)], z > 0 ? -1.57 : 1.57, 0.4 + rand() * 0.3, i % 3 ? '#a85a22' : '#3a7a88'); }
      light(11, 2.6, 11.6, AM, 1.8, 0.14); nook(b, 13.4, 17, 2.4, 0.2, [['agarik', 0, 0, 3.8, 'mawar'], ['lonceng', -1, -1, 1.6, 'laut']]);
      const f = C.floors.filter((q) => q.kind === 'daunjalan'), end = (q, j) => { const [a, c, e, h] = q.poly, u = j ? c : a, w = j ? e : h, x = (u[0] + w[0]) / 2, z = (u[1] + w[1]) / 2; return [x, z, q.y + q.sx * (x - q.ox) + q.sz * (z - q.oz)]; };
      const leaves = [leafBridge(g, end(f[0], 1), end(f[0], 0), 2.4), leafBridge(g, end(f[1], 0), end(f[1], 1), 2.4)], crawl = caterpillar(g, cv.movers.map((m) => m.node)); let was = [1, 1];
      return (dt, t, st) => {
        const e = C.hole.event, on = st.flags[e.flag] !== undefined, age = on ? t - st.flags[e.flag] : 0, near = st.round >= e.round - 1;
        crawl(dt, on || near, on && age > 3 ? 1.9 : on ? 2.45 : near ? 2.2 : undefined); // the face looks at the players
        leaves.forEach((l, i) => { const x = l(dt, on && age > 1.5 + i * 0.5); if (x < 0 && was[i] >= 0 && on) { const q = end(f[i], i ? 1 : 0); view.bursts.add([q[0], q[2] + 0.2, q[1]], view.time, { n: 60, color: CY, color2: '#e0fff0', speed: 3, up: 3, size: 0.15, life: 1, bright: 3 }); view.rings.add([q[0], q[2] + 0.05, q[1]], { color: CY, r: 2.4, life: 0.6, fill: 0.7 }); view.cam.shake = Math.max(view.cam.shake, 0.2); } was[i] = x; });
      };
    }
  ];

  return {
    sky: SKY, sun: { dir: [0.42, 0.6, 0.66], color: '#b0dcff', intensity: 4.2 }, hemi: { sky: '#62b0cc', ground: '#6a44a8', intensity: 1.8 }, env: 1.0,
    fog: { color: '#174d5e', sunColor: '#7078d6', density: 0.0175, height: 0.05, falloff: 0.5, base: -2, start: 17, max: 0.94 },
    look: { exposure: 1.2, bloom: 0.26, contrast: 0.62, saturation: 1.18, tilt: 0.35, focus: 0.42, vignette: 0.85, grain: 0, rays: 0, rayThreshold: 9, shadowTint: [0.90, 1.0, 1.10], lightTint: [1.04, 1, 0.97] },
    debris: '#4a5a48', splash: { color: '#2fe6da', color2: '#d8fff6', size: 0.24, bright: 3 }, soft: true,
    eventCam: { x: -1.3, y: 1.6, z: 14, yaw: Math.PI / 2, pitch: 0.34, dist: 17 },
    // Glass bells and a slow flute in a Lydian mode.
    music: {
      bpm: 84, root: 57, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 0, 4, 3, 0, 5, 1, 4],
      layers: [
        { v: 'glass', p: '0---------------', o: 0, g: 0.10 }, { v: 'glass', p: '4---------------', o: 0, g: 0.08, pan: 0.3 },
        { v: 'chime', p: ['..7...4...9.....', '....b...7...4...', '..9.....7...b...', '....4...e.......'], o: 1, g: 0.05, pan: -0.35 },
        { v: 'mallet', p: ['0..2..4...2.4...', '0..4..2...4.7...'], o: 0, g: 0.10, pan: 0.2 }, { v: 'bass', p: '0-----..0---....', o: -2, g: 0.14 },
        { v: 'flute', p: ['................', '4-----2-4---....', '................', '7---6-4-2-------'], o: 1, g: 0.07 },
        { v: 'wood', p: '..0...0..0..0...', o: 1, g: 0.05, pan: -0.2, at: 1 }, { v: 'shaker', p: '..0...0...0...0.', g: 0.05, at: 1 }, { v: 'drum', p: '0.....0...0.....', o: -1, g: 0.16, at: 1 }
      ]
    },
    style, backdrop, decorate
  };
}
