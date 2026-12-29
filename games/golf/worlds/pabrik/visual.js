// Pabrik Robot: a golden machine hall that builds toy robots. Style and scenery only. Rules are in course.js.
// Signature effect: brushed metal. The highlight is a long streak across the lines in the metal, and it moves with the lamps.
const FL = -5.4; // height of the hall floor

// Sunlight falls through the glass roof. beam() is 1 in the light of a pane.
const BEAM = /* glsl */`
float beam(vec3 w) {
  vec2 q = (w.xz + uFogC.xz / uFogC.y * (24.0 - w.y)) / vec2(8.0, 12.0) + vec2(0.18, 0.30), f = abs(fract(q) - 0.5), b = abs(fract(q * vec2(2.0, 3.0)) - 0.5);
  return smoothstep(0.35, 0.28, f.x) * smoothstep(0.43, 0.385, f.y) * (0.55 + 0.45 * smoothstep(0.49, 0.43, b.x) * smoothstep(0.49, 0.44, b.y));
}`;
const LOGAM = /* glsl */`uniform float uOver; ${BEAM}
// Long highlight of brushed metal. T: direction of the lines in the metal. Lights: sun, a lamp that travels through the hall, and the core.
float strip(vec3 T, vec3 N, vec3 V, vec3 L, float k) { vec3 H = normalize(V + L); float a = dot(T, H), n = sat(dot(N, H)); return exp(-(a * a * k + sat(1.0 - a * a - n * n) * 2.6) / (n * n + 0.03)); }
vec3 shine(vec3 T, vec3 N, vec3 w) {
  vec3 V = normalize(cameraPosition - w), P = vec3(sin(uT * 0.37) * 15.0, 9.0, w.z - 4.0 + 9.0 * sin(uT * 0.23)) - w;
  return vec3(2.3, 1.55, 0.8) * strip(T, N, V, uFogC.xyz, 60.0) * (0.2 + 0.8 * beam(w)) + vec3(1.7, 1.75, 1.6) * strip(T, N, V, normalize(P), 150.0)
    + mix(vec3(0.75, 0.52, 0.22), vec3(2.2, 0.22, 0.05), uOver) * strip(T, N, V, vec3(0.0, 0.24, 0.97), 40.0);
}
vec3 bump(vec3 N, float h, float s) { vec3 sx = dFdx(vWp), sy = dFdy(vWp), r1 = cross(sy, N), r2 = cross(N, sx); float dt = dot(sx, r1); vec3 q = sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(dt) * N - s * q); }`;
const COOKIE = 'float bm = beam(vWp); outgoingLight += (reflectedLight.directDiffuse + reflectedLight.directSpecular) * (mix(0.30, 1.25, bm) - 1.0);';

// The hall is a box. The shader meets its walls, windows, glass roof, and floor with the view ray, so no mesh is necessary.
const SKY = /* glsl */`
uniform float uOver; ${BEAM}
// soft: 1 for the blurred reflection in the floor
vec3 hall(vec3 o, vec3 d, float soft, out vec3 p, out float t, out float ground) {
  vec3 lo = vec3(-38.0, ${FL.toFixed(1)}, -40.0), hi = vec3(38.0, 25.0, 100.0), s = mix(vec3(-1.0), vec3(1.0), step(0.0, d)), t3 = (mix(lo, hi, step(0.0, d)) - o) / (s * max(abs(d), 1e-4));
  t = min(t3.x, min(t3.y, t3.z)); p = o + d * t; ground = 0.0; vec3 c;
  if (t == t3.y) {
    if (d.y < 0.0) {
      ground = 1.0; vec2 q = p.xz / 3.2, e = min(fract(q), 1.0 - fract(q)); float seam = smoothstep(0.0, 0.035 + t * 0.0006, min(e.x, e.y)), n = nz(p.xz * 0.03).r, m = nz(p.xz * 0.21).b;
      c = vec3(0.022, 0.034, 0.066) * (0.5 + n) * (0.8 + 0.4 * m) * mix(0.35, 1.0, seam); c += vec3(0.62, 0.38, 0.16) * beam(p) * (0.36 + 0.40 * n) * mix(0.5, 1.0, seam);
      float ln = smoothstep(0.22, 0.12, abs(abs(p.x) - 15.0)); c = mix(c, vec3(0.75, 0.42, 0.07) * 0.5, ln * 0.7);
    } else {
      vec2 q = p.xz / vec2(8.0, 12.0) + vec2(0.18, 0.30), f = abs(fract(q) - 0.5), b = abs(fract(q * vec2(2.0, 3.0)) - 0.5);
      float pane = smoothstep(0.35, 0.32, f.x) * smoothstep(0.43, 0.40, f.y) * smoothstep(0.48, 0.45, b.x) * smoothstep(0.48, 0.46, b.y);
      c = mix(vec3(0.05, 0.045, 0.06), vec3(3.4, 2.5, 1.45), pane);
    }
  } else {
    float side = step(t3.x, t3.z), u = mix(p.x, p.z, side), h = p.y - ${FL.toFixed(1)}, id = floor(u / 10.0), f = (fract(u / 10.0) - 0.5) * 10.0;
    float a = length(vec2(f, max(h - 19.0, 0.0))), win = smoothstep(2.9 + soft, 2.75 - soft, a) * smoothstep(6.6 - soft, 6.8 + soft * 2.0, h), fr = smoothstep(3.5, 3.3, a) * smoothstep(5.9, 6.1, h);
    vec2 b = abs(fract(vec2(f / 1.45 + 0.5, h / 2.3)) - 0.5); float bar = smoothstep(0.485, 0.45, b.x) * smoothstep(0.49, 0.465, b.y); bar = mix(bar, 0.8, soft);
    c = mix(vec3(0.050, 0.026, 0.020), vec3(0.022, 0.030, 0.055), smoothstep(4.2, 4.6, abs(f))) * (0.55 + 0.9 * nz(vec2(u, h) * 0.05).r) * (0.8 + 0.4 * nz(vec2(u, h * 3.0) * 0.11).b);
    c += vec3(0.50, 0.23, 0.06) * exp(-max(a - 2.8, 0.0) * 0.8) * smoothstep(2.0, 7.0, h) * 0.5;
    c = mix(c, vec3(0.05, 0.05, 0.07), fr); float lit = side > 0.5 && d.x > 0.0 ? 1.0 : 0.6;
    c = mix(c, mix(vec3(1.7, 0.85, 0.30), vec3(3.2, 2.2, 1.15), sat((h - 6.0) / 17.0)) * (0.7 + 0.6 * nz(vec2(u, h) * 0.02).r) * lit * (0.12 + 0.88 * bar), win);
    c *= 1.0 - 0.75 * smoothstep(0.12, 0.05, abs(h - 5.4)) ;
  }
  return c;
}
vec3 sky(vec3 d) {
  vec3 o = cameraPosition, p, q; float t, g, t2, g2; o.y = max(o.y, ${(FL + 0.5).toFixed(1)});
  vec3 c = hall(o, d, 0.0, p, t, g), haze = mix(uFogA.rgb, uFogB.rgb, pow(sat(dot(d, normalize(vec3(uSun.x, 0.15, 1.0)))), 3.0));
  if (g > 0.5) { // polished floor
    vec3 r = vec3(d.x, -d.y, d.z), rc = hall(p + vec3(0.0, 0.01, 0.0), r, 1.0, q, t2, g2);
    c += min(rc, vec3(2.0)) * (0.03 + 0.8 * pow(1.0 - sat(-d.y), 4.0)) * (0.5 + 0.7 * nz(p.xz * 0.04).r) * mix(1.0, 0.3, nz(p.xz * vec2(0.02, 0.3)).b);
  }
  c = mix(c, haze, 1.0 - exp(-pow(t * 0.0125, 1.3)));
  float sh = 0.0; for (int i = 0; i < 8; i++) { float s = 4.0 + float(i) * 7.0; if (s > t) break; vec3 w = o + d * s; sh += beam(w) * (0.55 + 0.9 * nz(w.xy * 0.03 + w.z * 0.02 + uT * 0.004).r) * exp(-float(i) * 0.14); }
  c += vec3(0.42, 0.25, 0.10) * sh * 0.052 * smoothstep(-0.25, 0.2, d.y);
  return mix(c, c * vec3(1.05, 0.45, 0.36), uOver * 0.75);
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, maps, rand, G } = k, PI = Math.PI, TAU = PI * 2;
  const uOver = { value: 0 }, uGo = { value: 0 }, uPress = { value: 0.3 }, V = (x, y, z) => new THREE.Vector3(x, y, z), at = (p, r, s) => geo.matrix(p, r, s);
  const BRASS = '#e8a63c', COPPER = '#c98452', STEEL = '#5b7aa8', NAVY = '#34486e', IRON = '#76808f', DARK = '#262c3c', CREAM = '#f3e3bd', TEAL = '#1fa8a0', AMBER = '#f0902c';

  // ---------- Materials ----------
  const RIM = ['#a8d8ff', 0.28, 3], LU = { uniforms: { uOver }, pars: LOGAM, final: COOKIE };
  // Brushed lines go around round shapes and along flat tops.
  const LINES = `bool flatTop = abs(wn.y) > 0.9; vec3 bT = flatTop ? vec3(1.0, 0.0, 0.0) : normalize(cross(wn, vec3(0.0, 1.0, 0.0))); float ln = nz(flatTop ? vec2(vWp.x * 0.03, vWp.z * 1.3) : vec2(dot(vWp.xz, bT.xz) * 0.03, vWp.y * 1.3)).b, dirt = nz(vWp.xz * 0.10 + vWp.y * 0.13).r;
    float low = smoothstep(-0.8, ${FL.toFixed(1)}, vWp.y); diffuseColor.rgb *= (0.70 + 0.55 * ln) * mix(0.55, 1.12, smoothstep(0.34, 0.58, dirt)) * (1.0 - low * 0.45); roughnessFactor += (0.5 - dirt) * 0.55;`;
  const logam = mat({ color: '#ffffff', vertexColors: true, metalness: 0.88, roughness: 0.40, envMapIntensity: 1.15, rim: RIM, ...LU, surf: `${LINES} totalEmissiveRadiance += diffuseColor.rgb * shine(bT, wn, vWp) * (0.25 + 0.8 * ln);` });
  const cat = mat({ color: '#ffffff', vertexColors: true, metalness: 0.05, roughness: 0.32, envMapIntensity: 0.9, rim: ['#ffe2b0', 0.4, 2.6], ...LU, surf: 'float dirt = nz(vWp.xz * 0.12 + vWp.y * 0.17).r; diffuseColor.rgb *= mix(0.72, 1.05, smoothstep(0.3, 0.55, dirt)); roughnessFactor += (0.5 - dirt) * 0.3;' });
  // Control lights. The teal ones blink red in an overload.
  const nyala = mat({ color: '#000000', vertexColors: true, roughness: 0.4, uniforms: { uOver }, pars: 'uniform float uOver;', surf: 'float tl = step(vColor.r, vColor.g * 0.6); vec3 lc = mix(vColor.rgb, vec3(1.0, 0.04, 0.01) * (0.55 + 0.6 * step(0.0, sin(uT * 9.0 + vWp.z))), tl * smoothstep(0.12, 0.40, uOver)); totalEmissiveRadiance += lc * 2.3;' });
  const roda = mat({
    color: '#ffffff', vertexColors: true, metalness: 0.88, roughness: 0.34, envMapIntensity: 1.6, rim: ['#ffd9a0', 0.45, 2.4], ...LU, vpars: 'varying vec3 vGc, vGa;', pars: `varying vec3 vGc, vGa; ${LOGAM}`,
    vert: `#ifdef USE_INSTANCING
      mat4 gm = modelMatrix * instanceMatrix;
      #else
      mat4 gm = modelMatrix;
      #endif
      vGc = gm[3].xyz; vGa = normalize(gm[1].xyz);`,
    surf: `vec3 gr = vWp - vGc; gr -= vGa * dot(gr, vGa); float rr = length(gr); vec3 bT = abs(dot(wn, vGa)) > 0.6 ? cross(vGa, gr / max(rr, 1e-3)) : vGa; float ln = nz(vec2(rr * 1.1, 0.37)).b, dirt = nz(vWp.xz * 0.05 + vWp.y * 0.07).r;
      float low = smoothstep(-0.8, ${FL.toFixed(1)}, vWp.y); diffuseColor.rgb *= (0.66 + 0.6 * ln) * mix(0.6, 1.1, smoothstep(0.34, 0.6, dirt)) * (1.0 - low * 0.35); totalEmissiveRadiance += diffuseColor.rgb * (vec3(0.17, 0.15, 0.14) * uDark.x + shine(bT, wn, vWp) * (0.55 + 1.3 * ln));`
  });
  const FLOOR = `vec2 pq = vWp.xz / 1.7 + 0.5, id = floor(pq), fq = fract(pq), e2 = min(fq, 1.0 - fq) * 1.7; float ck = mod(id.x + id.y, 2.0), se = min(e2.x, e2.y), hs = nz(id * 0.137 + 0.03).a, g1 = nz(vWp.xz * 0.045).r, g2 = nz(vWp.xz * 0.27).b;
      vec3 bT = ck > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0); float ln = nz(ck > 0.5 ? vec2(vWp.x * 0.02, vWp.z * 2.1 + hs) : vec2(vWp.z * 0.02, vWp.x * 2.1 + hs)).b;
      float seam = smoothstep(0.012, 0.04, se), riv = smoothstep(0.065, 0.04, length(e2 - 0.16));
      normal = bump(normal, smoothstep(0.0, 0.06, se) * 0.02 + riv * 0.02, 1.0); wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);`;
  const plate = floorMat({
    color: '#ffffff', metalness: 0.45, roughness: 0.46, envMapIntensity: 0.8, ...LU, surf: `${FLOOR}
      diffuseColor.rgb = mix(vec3(0.080, 0.125, 0.225), vec3(0.120, 0.170, 0.280), hs) * (0.82 + 0.40 * ln) * (0.7 + 0.6 * g1) * mix(0.32, 1.0, seam) * (1.0 + riv * 0.5); roughnessFactor = 0.36 + 0.25 * g2;
      float rim_ = smoothstep(0.56, 0.52, de); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.24, 0.075) * (0.6 + 0.7 * ln), smoothstep(0.045, 0.03, abs(de - 0.50))); diffuseColor.rgb *= 1.0 - 0.35 * rim_ * smoothstep(0.44, 0.40, de);
      float an = atan(vWp.z - uCup.z, vWp.x - uCup.x), cog = smoothstep(0.0, 0.04, 1.32 + 0.11 * smoothstep(-0.25, 0.25, sin(an * 18.0)) - dc) * smoothstep(1.02, 1.06, dc); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.27, 0.085) * (0.6 + 0.7 * ln), cog * 0.85);
      totalEmissiveRadiance += diffuseColor.rgb * shine(bT, wn, vWp) * (0.12 + 0.55 * ln);`
  });
  const tread = floorMat({ ...maps('alur', 2.2, 'n'), color: '#ffffff', metalness: 0.5, roughness: 0.5, envMapIntensity: 0.8, ...LU, surf: 'float g1 = nz(vWp.xz * 0.07).r, g2 = nz(vWp.xz * 0.4).b; diffuseColor.rgb = vec3(0.15, 0.17, 0.215) * (0.6 + 0.7 * g1) * (0.8 + 0.4 * g2); totalEmissiveRadiance += diffuseColor.rgb * shine(vec3(1.0, 0.0, 0.0), wn, vWp) * 0.4;' });

  // Conveyor belt: rubber with ribs and arrows. They move with the speed of the belt.
  const belts = [];
  const beltMat = (f) => {
    const p = f.poly, c = [(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2], along = (q) => Math.abs((q[0] - c[0]) * f.dir[0] + (q[1] - c[1]) * f.dir[1]), half = Math.max(...p.map(along)), wide = Math.max(...p.map((q) => Math.abs((q[0] - c[0]) * -f.dir[1] + (q[1] - c[1]) * f.dir[0])));
    const U = { uB: { value: new THREE.Vector4(c[0], c[1], half, wide) }, uD: { value: new THREE.Vector2(...f.dir) }, uPh: { value: 0 }, uBad: { value: 0 }, uS: { value: 1 }, uP: { value: half < 1.2 ? 0.75 : 1.5 } };
    belts.push({ f, U, c });
    return floorMat({
      color: '#ffffff', metalness: 0.05, roughness: 0.62, envMapIntensity: 0.5, ...LU, uniforms: { ...U, uOver }, pars: `uniform vec4 uB; uniform vec2 uD; uniform float uPh, uBad, uS, uP; ${LOGAM}`,
      surf: `vec2 bq = vWp.xz - uB.xy; float al = dot(bq, uD), ac = dot(bq, vec2(-uD.y, uD.x)), m = al - uPh, rb = abs(fract(m * 4.0) - 0.5);
        float ends = uB.z - abs(al), sideD = uB.w - abs(ac); normal = bump(normal, smoothstep(0.12, 0.3, rb) * 0.018, 1.0); wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float s = fract((m * uS + abs(ac) * 0.75 * min(1.0, uP)) / uP), w = fwidth(m) + 0.02, arrow = smoothstep(0.0, w, s) * smoothstep(0.36 + w, 0.36, s) * smoothstep(uB.w - 0.30, uB.w - 0.36, abs(ac));
        vec3 tint = mix(vec3(0.05, 0.62, 0.56), vec3(0.95, 0.20, 0.03), uBad);
        diffuseColor.rgb = vec3(0.052, 0.058, 0.078) * (0.6 + 0.8 * smoothstep(0.12, 0.3, rb)) * (0.7 + 0.7 * nz(vec2(m / 6.0, ac * 0.2)).r); diffuseColor.rgb = mix(diffuseColor.rgb, tint * 0.42, arrow); totalEmissiveRadiance += tint * arrow * (0.16 + 0.22 * s);
        float comb = max(smoothstep(0.17, 0.15, ends), smoothstep(0.17, 0.15, sideD)); float bl = nz(vec2(al, ac) * 0.7).b; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.30, 0.10) * (0.6 + 0.8 * bl), comb); metalnessFactor = mix(0.05, 0.85, comb); totalEmissiveRadiance *= 1.0 - comb;
        totalEmissiveRadiance += diffuseColor.rgb * shine(abs(uD.x) > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0), wn, vWp) * comb * 0.7;`
    });
  };

  // ---------- Shapes ----------
  // One geometry from many shapes. Batch reads colors as three floats, so the result can go into another batch.
  const fuse = (fn) => { const b = new geo.Batch(), g = new THREE.Group(); fn(b); const q = b.build(g)[0].geometry, c = q.attributes.color; if (c) q.setAttribute('color', new THREE.Float32BufferAttribute(Float32Array.from({ length: c.count * 3 }, (_, i) => c.array[Math.floor(i / 3) * 4 + (i % 3)] / 255), 3)); return q; };
  const circle = (r, n = 28, x = 0, y = 0) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r]);
  const PIPE = geo.cyl(1, 1, 1, 12); PIPE.translate(0, -0.5, 0); PIPE.rotateZ(-PI / 2); // length 1 along x
  const THIN = geo.lathe([[1, -0.5], [1, 0.5]], 6, 1.2); THIN.rotateZ(-PI / 2);
  const LONG = geo.cyl(1, 1, 1, 12), DOME = geo.lathe([[0.5, 0], [0.42, 0.28], [0, 0.44]], 6, 1.2), BOLT = geo.lathe([[0.5, 0], [0.5, 0.45], [0.36, 0.6], [0, 0.6]], 6, 0.3);
  const bar = (b, m, a, c, r, tint) => { const d = V(c[0] - a[0], c[1] - a[1], c[2] - a[2]), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d.normalize()); b.add(r < 0.13 || l > 30 ? THIN : PIPE, m, new THREE.Matrix4().compose(V((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2), q, V(l, r, r)), 0, 1, tint); };

  // Gears. Unit module: pitch radius = teeth / 2. All gears of a train have the same scale.
  const cog = (n, inner = false) => { const s = TAU / n, R = n / 2, o = inner ? -1 : 1, out = []; for (let i = 0; i < n; i++) for (const [f, r] of [[-0.31, -1.15], [-0.235, 0], [-0.12, 0.95], [0.12, 0.95], [0.235, 0], [0.31, -1.15]]) { const a = (i + f) * s, q = R + r * o; out.push([Math.cos(a) * q, Math.sin(a) * q]); } return out; };
  const gearGeo = (n, holes, t = 1.7) => fuse((b) => {
    const R = n / 2, ri = R * 0.72, lay = [-PI / 2, 0, 0], hub = R * 0.24, hr = (ri - hub) * 0.34, hc = (ri + hub) / 2;
    b.add(geo.extrude(cog(n), t, 0.14, [circle(ri, 40)]), roda, [0, 0, 0], lay);
    b.add(geo.extrude(circle(ri + 0.05, 40), t * 0.45, 0.08, Array.from({ length: holes }, (_, i) => circle(hr, 16, Math.cos((i / holes) * TAU) * hc, Math.sin((i / holes) * TAU) * hc))), roda, [0, 0, 0], lay, 1, '#c4c4cc');
    b.add(geo.lathe([[hub, -t * 0.7], [hub, t * 0.7], [hub * 0.86, t * 0.85], [hub * 0.55, t * 0.85], [hub * 0.5, t * 1.15], [0, t * 1.2]], 20), roda, [0, 0, 0], 0, 1, '#e6e6ea');
    for (let i = 0; i < holes; i++) { const a = ((i + 0.5) / holes) * TAU; b.add(BOLT, roda, [Math.cos(a) * hc, t * 0.3, Math.sin(a) * hc], 0, 1.1, '#8f94a4'); }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.add(BOLT, roda, [Math.cos(a) * (ri + R - 1.2) / 2, t * 0.55, Math.sin(a) * (ri + R - 1.2) / 2], 0, 0.8, '#8f94a4'); }
  });
  const GEAR = { 14: gearGeo(14, 0), 22: gearGeo(22, 5), 36: gearGeo(36, 6), 18: gearGeo(18, 4), 24: gearGeo(24, 0) };
  // Gear that meshes with gear g at direction th
  const next = (g, th, n, tint) => { const pA = ((th - g.a) * g.n) / TAU, d = ((g.n + n) / 2) * g.m; return { n, m: g.m, P: g.P, u: g.u + Math.cos(th) * d, v: g.v + Math.sin(th) * d, a: th + PI - ((0.5 - pA) * TAU) / n, w: (-g.w * g.n) / n, tint }; };
  const FLAT = (x, y, z) => at([x, y, z]), FACE = (x, y, z, yaw = 0) => at([x, y, z], [0, yaw, 0]).multiply(at([0, 0, 0], [-PI / 2, 0, 0]));
  // Turns with uGo. One draw call for each size.
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Mr = new THREE.Matrix4(), Ms = new THREE.Matrix4();
  const gearSet = (root, list, cast = true, geos = GEAR) => {
    const sets = Object.keys(geos).map((n) => { const L = list.filter((g) => g.n === +n); if (!L.length) return null; const mesh = new THREE.InstancedMesh(geos[n], roda, L.length); L.forEach((g, i) => mesh.setColorAt(i, new THREE.Color(g.tint || BRASS))); mesh.frustumCulled = false; mesh.castShadow = cast; mesh.receiveShadow = true; root.add(mesh); return { mesh, L }; }).filter(Boolean);
    return (go) => { for (const { mesh, L } of sets) { L.forEach((g, i) => { M.copy(g.P).multiply(M2.makeTranslation(g.u, 0, g.v)).multiply(Mr.makeRotationY(-(g.a + g.w * go))).multiply(Ms.makeScale(g.m, g.m, g.m)); mesh.setMatrixAt(i, M); }); mesh.instanceMatrix.needsUpdate = true; } };
  };

  // Toy robot. It is 1.7 high and looks to -z. stage 0: legs and body, 1: with a head, 2: with arms.
  const robot = (b, m, stage, col, X = at([0, 0, 0]), Q = 1) => {
    const N = (n) => Math.round(n * Q);
    const A = (g, mt, p, r, s, t) => b.add(g, mt, X.clone().multiply(at(p, r, s)), 0, 1, t);
    for (const s of [-1, 1]) { A(geo.lathe([[0, 0], [0.2, 0], [0.22, 0.05], [0.18, 0.15], [0.09, 0.2], [0.09, 0.34], [0, 0.34]], N(12)), m.cat, [s * 0.21, 0, -0.03], 0, [1, 1, 1.25], NAVY); A(geo.torus(0.1, 0.025, N(12), 4), m.logam, [s * 0.21, 0.27, 0], 0, 1, BRASS); }
    A(geo.lathe([[0, 0.3], [0.3, 0.3], [0.41, 0.36], [0.47, 0.5], [0.48, 0.78], [0.42, 0.93], [0.28, 1], [0, 1]], N(22)), m.cat, [0, 0, 0], 0, [1, 1, 0.86], col);
    A(geo.torus(0.475, 0.03, N(26), 4), m.logam, [0, 0.52, 0], 0, [1, 1, 0.86], BRASS); A(geo.torus(0.44, 0.03, N(26), 4), m.logam, [0, 0.9, 0], 0, [1, 1, 0.86], BRASS);
    A(geo.cyl(0.17, 0.17, 0.06, N(18)), m.logam, [0, 0.71, -0.38], [-PI / 2, 0, 0], 1, BRASS); A(geo.cyl(0.13, 0.13, 0.02, N(18)), m.nyala, [0, 0.71, -0.435], [-PI / 2, 0, 0], 1, '#12e6d2');
    A(geo.cyl(0.13, 0.13, 0.16, N(12)), m.logam, [0, 0.98, 0], 0, 1, IRON);
    if (stage < 1) return void [[-0.07, 0.03], [0.05, -0.05], [0.02, 0.07]].forEach(([x, z], i) => A(geo.tube([[x, 1.1, z], [x * 1.5, 1.24, z], [x * 3, 1.3 + i * 0.05, z * 2.4]], 0.018, 5, 4), m.logam, [0, 0, 0], 0, 1, i ? COPPER : BRASS));
    A(geo.lathe([[0, 1.1], [0.3, 1.1], [0.41, 1.17], [0.44, 1.32], [0.42, 1.5], [0.32, 1.63], [0.14, 1.7], [0, 1.71]], N(22)), m.cat, [0, 0, 0], 0, [1, 1, 0.9], CREAM); // head
    A(geo.lathe([[0, 0], [0.29, 0], [0.31, 0.04], [0.29, 0.08], [0, 0.1]], N(20)), m.cat, [0, 1.37, -0.33], [-PI / 2, 0, 0], [1.08, 1, 0.62], '#10141f');
    for (const s of [-1, 1]) { A(geo.ball(0.072, N(12), N(8)), m.nyala, [s * 0.13, 1.38, -0.415], 0, [1, 1.25, 0.5], '#12e6d2'); A(geo.cyl(0.11, 0.09, 0.1, N(14)), m.logam, [s * 0.42, 1.36, 0], [0, 0, -s * PI / 2], 1, BRASS); }
    A(geo.cyl(0.018, 0.018, 0.22, 6), m.logam, [0, 1.69, 0], 0, 1, IRON); A(geo.ball(0.06, N(10), N(7)), m.nyala, [0, 1.95, 0], 0, 1, '#ffae2a');
    if (stage < 2) return;
    for (const s of [-1, 1]) { A(geo.ball(0.13, N(12), N(8)), m.logam, [s * 0.5, 0.84, 0], 0, 1, BRASS); A(geo.tube([[s * 0.52, 0.82, 0], [s * 0.66, 0.68, -0.02], [s * 0.66, 0.5, -0.16]], 0.055, N(8), N(7)), m.logam, [0, 0, 0], 0, 1, IRON); A(geo.lathe([[0, 0], [0.1, 0], [0.12, 0.08], [0.08, 0.16], [0, 0.16]], N(12)), m.cat, [s * 0.66, 0.36, -0.2], [0.5, 0, 0], 1, col); for (const q of [-1, 1]) A(geo.box(0.045, 0.14, 0.07, 0.015), m.logam, [s * 0.66 + q * 0.06, 0.27, -0.25], [0.5, 0, q * 0.25], 1, BRASS); }
  };
  const PARTS = { cat, logam, nyala };

  // Assembly line along z. Every robot has its start place in uv.x, so one mesh moves all of them.
  const LINE = { vpars: 'uniform float uGo; uniform vec2 uL;', vert: 'transformed.z += mod(uv.x + uGo * uL.y, uL.x) - uv.x;' };
  const lineOf = (root, X, L, gap, tints, speed = 0.8) => {
    const uL = { value: new THREE.Vector2(L, speed) };
    const jalan = mat({ color: '#ffffff', vertexColors: true, metalness: 0.1, roughness: 0.34, envMapIntensity: 0.95, rim: ['#ffe2b0', 0.4, 2.6], ...LINE, uniforms: { uOver, uGo, uL }, pars: LOGAM, final: COOKIE,
      surf: 'float mt = 1.0 - smoothstep(0.16, 0.30, vColor.b / max(vColor.r, 0.01)); metalnessFactor = mt * 0.85; float eye = step(vColor.r, vColor.g * 0.12), tip = step(0.95, vColor.r) * step(vColor.b, 0.1); totalEmissiveRadiance += (mix(vColor.rgb, vec3(1.0, 0.04, 0.01), smoothstep(0.12, 0.40, uOver)) * eye + vColor.rgb * tip) * 2.3; diffuseColor.rgb *= 1.0 - eye;' });
    const kinds = [0, 1, 2].map((s) => tints.map((c) => fuse((b) => robot(b, { cat, logam: cat, nyala: cat }, s, c, undefined, 0.6)))), b = new geo.Batch(), n = Math.floor(L / gap);
    for (let i = 0; i < n; i++) { const g = kinds[Math.min(2, Math.floor((i / n) * 3.4))][i % tints.length].clone(), z = i * (L / n), u = g.attributes.uv.array; for (let j = 0; j < u.length; j += 2) u[j] = z; g.translate(0, 0, 0); b.add(g, jalan, at([0, 0.06, z], [0, 0.0, 0])); b.add((() => { const q = geo.cyl(0.62, 0.62, 0.07, 14); const w = q.attributes.uv.array; for (let j = 0; j < w.length; j += 2) w[j] = z; return q; })(), jalan, [0, 0, z], 0, 1, IRON); }
    const g = new THREE.Group(); g.matrixAutoUpdate = false; g.matrix.copy(X); b.build(g, { cast: false }).forEach((m) => { m.frustumCulled = false; });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(1.7, L).rotateX(-PI / 2).translate(0, 0, L / 2), mat({ color: '#2a3040', roughness: 0.7, uniforms: { uOver, uGo, uL }, vpars: 'varying float vLz;', pars: `varying float vLz; uniform float uGo; uniform vec2 uL; ${LOGAM}`, vert: 'vLz = position.z;', final: COOKIE, surf: 'float q = abs(fract((vLz - uGo * uL.y) * 1.6) - 0.5); diffuseColor.rgb *= 0.35 + 0.9 * smoothstep(0.04, 0.10, q);' })); g.add(top);
    const s = new geo.Batch(); for (const x of [-1, 1]) { s.add(geo.box(0.16, 0.34, L, 0.04), logam, [x * 0.95, -0.22, L / 2], 0, 1, STEEL); s.add(geo.box(0.05, 0.05, L, 0.01), nyala, [x * 1.04, -0.02, L / 2], 0, 1, '#0a9c90'); }
    for (let z = 1; z < L; z += 4.2) for (const x of [-0.8, 0.8]) s.add(geo.box(0.2, 4, 0.2, 0.03), logam, [x, -4.2, z], 0, 1, NAVY); s.build(g, { cast: false }); root.add(g);
  };

  // ---------- Particles ----------
  const quads = (attrs, n, m, order) => { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; for (const a of ['position', 'uv', 'normal']) g.setAttribute(a, q.attributes[a]); for (const a in attrs) g.setAttribute(a, new THREE.InstancedBufferAttribute(Float32Array.from(attrs[a]), attrs[a].length / n)); g.instanceCount = n; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; return o; };
  // Welding sparks that bounce. list: [x, y, z, ground y, phase]. Phase 2: only in an overload.
  const sparks = (list, each = 34) => {
    const a = [], s = []; for (const e of list) for (let i = 0; i < each; i++) { a.push(e[0], e[1], e[2], e[3]); s.push(rand(), rand(), rand(), e[4]); }
    return quads({ aO: a, aS: s }, list.length * each, fxMat({ add: true, uniforms: { uOver }, vpars: 'attribute vec4 aO, aS; uniform float uOver; varying float vK;', pars: 'varying float vK;',
      vert: `float life = 0.9 + aS.x * 0.7, tt = uT / life + aS.y, t = fract(tt) * life, r = fract(aS.z + floor(tt) * 0.618), r2 = fract(r * 7.31 + aS.x), born = uT - t; vK = (1.0 - fract(tt)) * (aS.w > 1.5 ? step(0.45, uOver) * step(fract(born * 0.9 + aO.x * 0.37 + aO.z * 0.21), 0.6) : step(fract(born / 2.6 + aS.w), 0.55 + uOver * 0.45));
        float an = r * 6.283; vec3 v = vec3(cos(an) * (0.8 + 2.6 * r2), 1.0 + 3.0 * fract(r2 * 5.7), sin(an) * (0.8 + 2.6 * r2)), c = aO.xyz; float h = aO.y - aO.w;
        for (int i = 0; i < 3; i++) { float th = (v.y + sqrt(v.y * v.y + 19.6 * h)) / 9.8; if (t < th) break; t -= th; c.xz += v.xz * th; c.y = aO.w; v = vec3(v.x * 0.62, 0.46 * sqrt(v.y * v.y + 19.6 * h), v.z * 0.62); h = 0.0; }
        c += v * t - vec3(0.0, 4.9 * t * t, 0.0); vec3 ve = v - vec3(0.0, 9.8 * t, 0.0), ud = normalize(ve + 1e-3), rd = normalize(cross(ud, c - cameraPosition)); p = c + (rd * position.x * 0.055 + ud * position.y * (0.08 + 0.045 * length(ve))) * step(0.01, vK); M = mat4(1.0);`,
      frag: 'alpha = pow(sat(1.0 - abs(vUv.x - 0.5) * 2.0), 1.5) * smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.85, vUv.y) * smoothstep(0.0, 0.3, vK); col = mix(vec3(4.5, 1.1, 0.12), vec3(7.0, 5.2, 2.8), vK);' }), 948);
  };
  // Steam jets. They glow where they cross the sunlight. list: [x, y, z, dx, dy, dz, size, phase]
  const steam = (list, each = 13) => {
    const a = [], d = [], s = []; for (const e of list) for (let i = 0; i < each; i++) { a.push(e[0], e[1], e[2], e[6]); d.push(e[3], e[4], e[5], e[7]); s.push(i / each, rand(), rand()); }
    return quads({ aO: a, aD: d, aS: s }, list.length * each, fxMat({ uniforms: { uOver }, vpars: 'attribute vec4 aO, aD; attribute vec3 aS; uniform float uOver; varying vec3 vK;', pars: `varying vec3 vK; uniform float uOver; ${BEAM}`,
      vert: `float u = fract(uT * (0.34 + uOver * 0.25) + aS.x), born = uT - u / 0.34, on = max(smoothstep(0.15, 0.45, sin(born * 1.1 + aD.w * 6.283)), uOver * 0.9); float s = aO.w * (0.22 + 1.1 * sqrt(u)); vK = vec3(on * smoothstep(0.0, 0.10, u) * (1.0 - u) * (1.0 - u), aS.y, u);
        vec3 c = aO.xyz + aD.xyz * (1.0 - exp(-u * 2.4)) + vec3((aS.y - 0.5) * u * 0.7, u * u * 0.9, (aS.z - 0.5) * u * 0.7) * aO.w; p = c + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * s * step(0.004, vK.x); M = mat4(1.0);`,
      frag: `float r = length(vUv - 0.5) * 2.0, n = nz(vUv * 0.42 + vK.y * 7.0 + vec2(0.0, -uT * 0.03)).r * 0.65 + nz(vUv * 1.1 + vK.y * 3.0).b * 0.35; alpha = smoothstep(0.0, 0.55, 1.0 - r + (n - 0.5) * 1.1) * vK.x * 0.85;
        float l = beam(vWp); col = mix(vec3(0.20, 0.23, 0.31), vec3(1.55, 1.12, 0.66), l * (0.55 + 0.6 * n)) * (0.75 + 0.5 * vUv.y); col = mix(col, col * vec3(1.5, 0.5, 0.35), uOver * 0.7);` }), 930);
  };

  // ---------- Machines ----------
  const DIAL = new THREE.CircleGeometry(1, 28).toNonIndexed(); DIAL.rotateY(PI);
  const dialMat = mat({ color: '#000000', roughness: 1, uniforms: { uPress }, vpars: 'varying float vI; varying vec2 vDu;', pars: 'uniform float uPress; varying float vI; varying vec2 vDu;', vert: 'vDu = uv; vI = 0.5;\n#ifdef USE_INSTANCING\n vI = fract(instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 0.73);\n#endif',
    surf: `vec2 q = (vDu - 0.5) * 2.0; float r = length(q), a = atan(q.x, q.y); vec3 col = vec3(0.92, 0.80, 0.56); float tick = smoothstep(0.10, 0.05, abs(fract(a * 3.1831 + 0.5) - 0.5)) * step(0.68, r) * step(r, 0.86) * step(abs(a), 2.3);
      float na = -2.1 + 4.0 * sat(uPress + (vI - 0.5) * 0.2 + 0.03 * sin(uT * (7.0 + vI * 9.0)) * (1.0 + uPress * 3.0)); vec2 nd = vec2(sin(na), cos(na)); float ne = smoothstep(0.075, 0.035, abs(q.x * nd.y - q.y * nd.x)) * step(-0.15, dot(q, nd)) * step(r, 0.74);
      col = mix(col, vec3(0.75, 0.05, 0.02), step(1.2, a) * step(a, 2.3) * step(0.72, r) * step(r, 0.84)); col = mix(col, vec3(0.03, 0.03, 0.05), max(tick, max(ne, smoothstep(0.17, 0.14, r)))); totalEmissiveRadiance += col * 0.85 * uDark.x * (1.0 - 0.3 * smoothstep(0.7, 1.0, r));` });
  const dials = [], dialMesh = (root) => { const l = dials.splice(0), m = new THREE.InstancedMesh(DIAL, dialMat, l.length); l.forEach((X, j) => m.setMatrixAt(j, X)); m.frustumCulled = false; root.add(m); };
  const gauge = (b, X, r = 0.3) => { b.add(geo.lathe([[0, 0], [r * 1.18, 0], [r * 1.2, r * 0.25], [r * 1.02, r * 0.42], [r * 1.0, r * 0.3], [0, r * 0.3]], 22), logam, X.clone().multiply(at([0, 0, 0], [-PI / 2, 0, 0])), 0, 1, BRASS); dials.push(X.clone().multiply(at([0, 0, -r * 0.33], 0, r))); };
  // Pipe with flanges at every corner. pts: corner points
  const pipe = (b, pts, r = 0.16, tint = COPPER) => {
    for (let i = 0; i + 1 < pts.length; i++) { bar(b, logam, pts[i], pts[i + 1], r, tint); if (i) b.add(geo.ball(r * 1.22, 14, 10), logam, pts[i], 0, 1, tint); const L = Math.hypot(...pts[i].map((v, j) => pts[i + 1][j] - v)), n = Math.max(1, Math.round(L / 2.4)); for (let j = 0; j <= n; j++) { const t = Math.min(0.97, Math.max(0.03, j / n)), c = pts[i].map((v, q) => v + (pts[i + 1][q] - v) * t), d = V(...pts[i + 1].map((v, q) => v - pts[i][q])).normalize(); b.add(geo.cyl(1, 1, 1, 12), logam, new THREE.Matrix4().compose(V(...c), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d), V(r * 1.45, r * 0.55, r * 1.45)), 0, 1, BRASS); } }
  };
  // Standing boiler with bands, rivets, a dome, and a gauge
  const boiler = (b, [x, y, z], r, h, tint = COPPER, face = 0) => {
    b.add(geo.lathe([[r * 1.12, 0], [r * 1.12, 0.18], [r, 0.26], [r, h], [r * 0.94, h + r * 0.24], [r * 0.7, h + r * 0.48], [r * 0.3, h + r * 0.6], [r * 0.3, h + r * 0.78], [r * 0.38, h + r * 0.8], [r * 0.38, h + r * 0.9], [0, h + r * 0.92]], 30), logam, [x, y, z], 0, 1, tint);
    for (const t of [0.12, 0.5, 0.93]) { b.add(geo.lathe([[r * 0.99, 0], [r * 1.035, 0.02], [r * 1.035, 0.2], [r * 0.99, 0.22]], 30), logam, [x, y + h * t, z], 0, 1, BRASS); for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; b.add(DOME, logam, [x + Math.cos(a) * r * 1.03, y + h * t + 0.11, z + Math.sin(a) * r * 1.03], [0, -a, -PI / 2], 0.1, IRON); } }
    gauge(b, at([x, y + h * 0.72, z], [0, face, 0]).multiply(at([0, 0, -r * 1.02])), Math.min(0.42, r * 0.34));
  };
  const LAMP = fuse((b) => { b.add(geo.lathe([[0.62, 0], [0.66, 0.03], [0.4, 0.3], [0.16, 0.44], [0.13, 0.62], [0, 0.64]], 22), logam, [0, 0, 0], 0, 1, BRASS); b.add(geo.lathe([[0, 0.05], [0.6, 0.05], [0.36, 0.28], [0, 0.4]].reverse(), 22), logam, [0, 0, 0], 0, 1, CREAM); });
  const lampAt = [], glowAt = [];
  const lamp = (b, x, y, z, s = 1) => { bar(b, logam, [x, y + 0.6 * s, z], [x, 24, z], 0.025, DARK); b.add(LAMP, logam, [x, y, z], 0, s); b.add(geo.ball(0.2, 12, 8), nyala, [x, y + 0.1 * s, z], 0, s, '#ffc060'); lampAt.push([x, y, z, s]); glowAt.push([x, y, z, 2.6 * s, '#ffb050', 0.75]); };
  const leg = (b, x, y, z) => { b.add(geo.box(0.3, y - FL, 0.3, 0.05), logam, [x, FL, z], 0, 1, NAVY); b.add(geo.box(0.62, 0.16, 0.62, 0.04), logam, [x, FL, z], 0, 1, IRON); b.add(geo.box(0.5, 0.14, 0.5, 0.04), logam, [x, y - 0.14, z], 0, 1, BRASS); };

  // Welding arm: base [x, y, z] and the place of the weld. Two parts that always reach the tip.
  const ARM = [1.9, 1.7].map((l, i) => fuse((b) => { b.add(geo.box(l, 0.34 - i * 0.08, 0.3 - i * 0.06, 0.06), logam, [l / 2, -0.17 + i * 0.04, 0], 0, 1, AMBER); b.add(geo.cyl(0.25, 0.25, 0.46, 16), logam, [0, 0, -0.23], [PI / 2, 0, 0], 1, IRON); b.add(geo.box(l * 0.6, 0.08, 0.36, 0.02), logam, [l * 0.52, -0.04, 0], 0, 1, DARK); if (i) { b.add(geo.cyl(0.13, 0.04, 0.5, 12), logam, [l - 0.12, 0, 0], [0, 0, -PI / 2], 1, COPPER); } }));
  const armSet = (root, b, list) => {
    if (!list.length) return () => {};
    const parts = ARM.map((g) => { const m = new THREE.InstancedMesh(g, logam, list.length); m.frustumCulled = false; root.add(m); return m; }), gl = list.map((e) => { const q = fx.glow('#bfe8ff', 2.4, 1); q.position.set(...e.to); root.add(q); return q; });
    for (const { at: p } of list) { b.add(geo.lathe([[0.62, 0], [0.62, 0.22], [0.44, 0.34], [0.34, 0.8], [0, 0.8]], 18), logam, p, 0, 1, IRON); }
    root.add(sparks(list.map((e) => [...e.to, e.ground, e.ph])));
    return () => { const T = G.uFogD.value.w; list.forEach((e, i) => {
      const on = ((T / 2.6 + e.ph) % 1) < 0.55 || uOver.value > 0.5, j = on ? 0.05 : 0.45, tx = e.to[0] + Math.sin(T * 2.1 + e.ph * 9) * j, ty = e.to[1] + (on ? 0.05 : 0.35 + 0.2 * Math.sin(T * 1.7)), tz = e.to[2] + Math.cos(T * 1.6 + e.ph * 5) * j;
      const bx = e.at[0], by = e.at[1] + 0.85, bz = e.at[2], yaw = -Math.atan2(tz - bz, tx - bx), d = Math.hypot(tx - bx, tz - bz), h = ty - by, L = Math.min(3.55, Math.hypot(d, h)), base = Math.atan2(h, d), A = Math.acos((1.9 ** 2 + L * L - 1.7 ** 2) / (2 * 1.9 * L)), up = base + A;
      parts[0].setMatrixAt(i, at([bx, by, bz], [0, yaw, up])); const ex = Math.cos(up) * 1.9, ey = Math.sin(up) * 1.9; parts[1].setMatrixAt(i, at([bx + Math.cos(yaw) * ex, by + ey, bz - Math.sin(yaw) * ex], [0, yaw, Math.atan2(h - ey, d - ex)]));
      gl[i].visible = on; gl[i].scale.setScalar(on ? 0.7 + 0.5 * Math.abs(Math.sin(T * 41) * Math.sin(T * 17)) : 0.01);
    }); parts.forEach((m) => { m.instanceMatrix.needsUpdate = true; }); };
  };
  // Steam engine: rods go up and down in a row of cylinders. list: [x, y, z, scale, phase]
  const ROD = fuse((b) => { b.add(geo.lathe([[0.16, -1.6], [0.16, 0], [0.34, 0.02], [0.36, 0.2], [0.3, 0.28], [0, 0.3]], 16), logam, [0, 0, 0], 0, 1, '#dfe6f2'); b.add(geo.torus(0.3, 0.05, 16, 6), logam, [0, 0.12, 0], 0, 1, BRASS); });
  const engine = (root, b, list) => {
    for (const [x, y, z, s] of list) { b.add(geo.lathe([[0.62, 0], [0.62, 0.2], [0.5, 0.26], [0.5, 1.5], [0.58, 1.54], [0.58, 1.74], [0.3, 1.8], [0.24, 1.94], [0, 1.94]], 22), logam, [x, y, z], 0, s, STEEL); b.add(geo.torus(0.53, 0.05, 22, 6), logam, [x, y + 0.9 * s, z], 0, s, BRASS); for (let i = 0; i < 8; i++) b.add(BOLT, logam, [x + Math.cos(i * 0.785) * 0.46 * s, y + 1.74 * s, z + Math.sin(i * 0.785) * 0.46 * s], 0, 0.1 * s, BRASS); }
    const m = new THREE.InstancedMesh(ROD, logam, list.length); m.frustumCulled = false; root.add(m);
    return (go) => { list.forEach(([x, y, z, s, ph], i) => m.setMatrixAt(i, at([x, y + (2.5 + 0.55 * Math.sin(go * 2.4 + ph * TAU)) * s, z], 0, s))); m.instanceMatrix.needsUpdate = true; };
  };

  // ---------- Course style ----------
  const cranes = [], beacons = [];
  const WEB = (l) => geo.box(l, 0.44, 0.1, 0.02);
  const beaconMat = mat({ color: '#0c0f16', roughness: 0.15, uniforms: { uOver }, pars: 'uniform float uOver;', envMapIntensity: 1.5, surf: 'float sw = pow(sat(0.5 + 0.5 * dot(normalize(wn.xz + 1e-4), vec2(cos(uT * 5.0), sin(uT * 5.0)))), 4.0); totalEmissiveRadiance += mix(vec3(0.03, 0.75, 0.66), vec3(3.8, 0.10, 0.03) * (0.15 + sw), smoothstep(0.1, 0.45, uOver));' });
  const style = {
    floor: (surf, f) => (f.kind === 'ban' ? beltMat(f) : f.kind === 'papan' ? tread : plate), side: null,
    colors: { cup: '#ffdf8a', flag: '#ff5a3c', portal: ['#7ff6ff', '#ffb14a'], coin: '#ffd23c', danger: '#ff3a1a' },
    // Girder with a brass top, a line of control lights, and rivets
    edge(b, e) {
      const dx = e.b[0] - e.a[0], dz = e.b[2] - e.a[2], len = Math.hypot(dx, dz), ang = -Math.atan2(dz, dx), tilt = Math.atan2(e.b[1] - e.a[1], len), belt = e.f.kind === 'ban';
      if (len < 0.05) return;
      const X = at([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, (e.a[2] + e.b[2]) / 2], [0, ang, tilt]), o = (d) => (Math.sin(ang) * e.nx + Math.cos(ang) * e.nz) * d; // local z of the outer side
      const A = (g, m, x, y, d, t, r = 0, s = 1) => b.add(g, m, X.clone().multiply(at([x, y, o(d)], r, s)), 0, 1, t);
      A(geo.box(len + (len > 0.7 ? 0.24 : 0.02), 0.1, 0.26, 0.03), logam, 0, -0.105, 0.13, belt ? IRON : BRASS);
      A(WEB(len + 0.1), logam, 0, -0.56, 0.12, belt ? NAVY : STEEL); A(geo.box(len + 0.16, 0.08, 0.26, 0.02), logam, 0, -0.64, 0.13, belt ? IRON : COPPER);
      if (belt) { const n = Math.max(1, Math.round(len / 0.5)); for (let i = 0; i < n; i++) A(geo.cyl(0.13, 0.13, 0.08, 12), logam, ((i + 0.5) / n - 0.5) * len, -0.34, 0.16, BRASS, [o(1) * PI / 2, 0, 0]); return; }
      A(geo.box(Math.max(0.05, len - 0.16), 0.045, 0.03, 0.01), nyala, 0, -0.30, 0.18, '#0cb8a8');
      if (len < 0.7) return;
      const n = Math.max(1, Math.round(len / 1.15)); for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (len - 0.1); A(geo.box(0.07, 0.4, 0.2, 0.02), logam, x, -0.56, 0.13, NAVY); }
      const q = Math.round(len / 0.3); for (let i = 0; i < q; i++) A(DOME, logam, ((i + 0.5) / q - 0.5) * len, -0.45, 0.165, BRASS, [o(1) * PI / 2, 0, 0], 0.075);
    },
    under(b, f, i, off, mover) {
      if (mover || f.kind === 'ban') return;
      const p = f.poly, c = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]), y = (x, z) => f.y + f.sx * (x - f.ox) + f.sz * (z - f.oz) - 0.62, spots = p.length > 6 || f.kind === 'papan' ? [c] : p.map((q) => [c[0] + (q[0] - c[0]) * 0.86, c[1] + (q[1] - c[1]) * 0.9]);
      for (const [x, z] of spots) leg(b, x, y(x, z), z);
      if (spots.length > 3) for (let j = 0; j < 4; j++) { const a = spots[j], q = spots[(j + 1) % 4]; bar(b, logam, [a[0], y(...a) - 0.2, a[1]], [q[0], FL + 1.4, q[1]], 0.07, IRON); bar(b, logam, [q[0], y(...q) - 0.2, q[1]], [a[0], FL + 1.4, a[1]], 0.07, IRON); }
      const x0 = Math.min(...p.map((q) => q[0])), x1 = Math.max(...p.map((q) => q[0])), z0 = Math.min(...p.map((q) => q[1])), z1 = Math.max(...p.map((q) => q[1]));
      if (spots.length > 3) for (let z = z0 + 0.8; z < z1; z += 2.2) b.add(geo.box(x1 - x0, 0.3, 0.2, 0.03), logam, [c[0], y(c[0], z) - 0.05, z], 0, 1, NAVY);
    },
    // Copper pipe on a steel curb
    rail(b, s, len, ang, m, tilt) {
      if (len < 0.04) return;
      const X = at(m, [0, ang, tilt]), A = (g, mt, p, t, r = 0, sc = 1) => b.add(g, mt, X.clone().multiply(at(p, r, sc)), 0, 1, t);
      A(geo.box(len + 0.06, 0.2, 0.19, 0.045), logam, [0, -0.02, 0], STEEL); A(PIPE, logam, [0, 0.3, 0], COPPER, 0, [len + 0.04, 0.095, 0.095]);
      if (len < 0.5) return;
      const n = Math.max(1, Math.round(len / 1.3)); for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (len - 0.12); A(geo.box(0.13, 0.36, 0.23, 0.04), logam, [x, 0, 0], BRASS); A(DOME, logam, [x, 0.36, 0], BRASS, 0, 0.17); }
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az], r = s.r;
      if (kind === 'lampu') {
        b.add(geo.lathe([[r * 1.05, 0], [r * 1.05, 0.12], [r * 0.82, 0.2], [r * 0.7, 0.5], [r * 0.86, 0.56], [r * 0.86, 0.68], [0, 0.68]], 22), logam, p, 0, 1, BRASS);
        const d = new THREE.Mesh(geo.lathe([[r * 0.68, 0], [r * 0.68, 0.24], [r * 0.5, 0.42], [r * 0.2, 0.5], [0, 0.51]], 20), beaconMat); d.position.set(p[0], p[1] + 0.68, p[2]); beacons.push(p); const g = new THREE.Group(); g.add(d); g.position.set(-p[0], 0, -p[2]); const o = new THREE.Group(); o.add(g); g.position.y = -(s.ya + s.yb) / 2; return o;
      }
      b.add(geo.lathe([[r * 1.1, 0], [r * 1.1, 0.1], [r * 0.98, 0.16], [r * 0.98, 0.85], [r * 0.86, 1.02], [r * 0.5, 1.14], [r * 0.3, 1.16], [r * 0.3, 1.28], [0, 1.3]], 26), logam, p, 0, 1, COPPER);
      for (const y of [0.2, 0.78]) b.add(geo.torus(r, 0.035, 26, 6), logam, [p[0], p[1] + y, p[2]], 0, 1, BRASS); b.add(geo.torus(r * 1.0, 0.03, 26, 6), nyala, [p[0], p[1] + 0.5, p[2]], 0, 1, '#0cd0be');
      gauge(b, at([p[0], p[1] + 0.95, p[2]], [0.5, 0, 0]).multiply(at([0, 0.02, -r * 0.72])), 0.17);
      return null;
    },
    // Mouth of a piston: a steel frame with a round hole. The housing behind it is in decorate().
    wall(kind, s, len, q) {
      if (kind !== 'mulut') return null;
      const X = at([(s.ax + s.bx) / 2, (s.ya + s.yb) / 2, (s.az + s.bz) / 2], [0, -Math.atan2(s.bz - s.az, s.bx - s.ax), 0]), b = { add: (g, m, p, t, k, c) => q.add(g, m, X.clone().multiply(at(p, t, k)), 0, 1, c) };
      b.add(geo.extrude([[-0.95, -0.25], [0.95, -0.25], [0.95, 1.05], [0.66, 1.34], [-0.66, 1.34], [-0.95, 1.05]], 0.2, 0.04, [circle(0.62, 28, 0, 0.57)]), logam, [0, 0, 0], 0, 1, STEEL);
      b.add(geo.lathe([[0.61, -0.18], [0.76, -0.18], [0.8, -0.1], [0.8, 0.1], [0.76, 0.18], [0.61, 0.18]], 30), logam, [0, 0.57, 0], [PI / 2, 0, 0], 1, BRASS);
      for (const [x, y] of [[-0.8, 0], [0.8, 0], [-0.78, 1.0], [0.78, 1.0]]) for (const z of [-1, 1]) b.add(DOME, logam, [x, y, z * 0.12], [z * PI / 2, 0, 0], 0.15, BRASS);
      return null;
    },
    // Polished ram with a round nose. The housing stands still.
    mover(m) {
      const g = new THREE.Group(), b = new geo.Batch(), q = new THREE.Group(); q.rotation.y = -m.dir; g.add(q);
      const L = m.out + 0.5, n = 7, nose = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * PI / 2; return [Math.cos(a) * 0.55, -0.02 + Math.sin(a) * 0.55]; });
      b.add(geo.lathe([[0.5, -L], [0.5, -0.32], [0.55, -0.3], ...nose], 28), logam, [0, 0.57, 0], [0, 0, -PI / 2], 1, '#dbe4f2');
      for (const x of [-0.16, -0.95, -1.9, -2.85]) if (x > -L) b.add(geo.lathe([[0.5, -0.07], [0.565, -0.05], [0.565, 0.05], [0.5, 0.07]], 28), logam, [x, 0.57, 0], [0, 0, -PI / 2], 1, x === -0.16 ? BRASS : COPPER);
      b.build(q); return g;
    },
    field: () => null,
    strike() { const g = new THREE.Group(), b = new geo.Batch(); b.add(BOLT, logam, [0, 0, 0], 0, 0.9, BRASS); b.add(geo.cyl(0.2, 0.2, 0.9, 10), logam, [0, -0.6, 0], 0, 1, IRON); b.build(g); g.add(fx.glow('#ff9a3a', 2.4, 1.2)); return g; },
    // Magnet crane: pad, rail, and horseshoe magnets. The first magnet follows the clock. The others help when several balls fly.
    carry(c) {
      const g = new THREE.Group(), b = new geo.Batch(), n = c.path.length - 1, a = c.path[0], z = c.path[n], top = Math.max(...c.path.map((p) => p[1])) + 2.5, yaw = -Math.atan2(z[2] - a[2], z[0] - a[0]), len = Math.hypot(z[0] - a[0], z[2] - a[2]) + 2.6, mid = [(a[0] + z[0]) / 2, top, (a[2] + z[2]) / 2];
      const X = at(mid, [0, yaw, 0]), A = (q, m, p, t, r = 0, s = 1) => b.add(q, m, X.clone().multiply(at(p, r, s)), 0, 1, t);
      for (const s of [-0.3, 0.3]) { A(geo.box(len, 0.3, 0.1, 0.02), logam, [0, 0, s], STEEL); A(geo.box(len, 0.06, 0.24, 0.02), logam, [0, -0.03, s], BRASS); }
      for (let x = -len / 2 + 0.6; x < len / 2; x += 1.5) A(geo.box(0.1, 0.12, 0.7, 0.02), logam, [x, 0.12, 0], IRON);
      for (const x of [-len / 2 + 0.2, len / 2 - 0.2]) bar(b, logam, [mid[0] + Math.cos(yaw) * x, top + 0.2, mid[2] - Math.sin(yaw) * x], [mid[0] + Math.cos(yaw) * x, 24, mid[2] - Math.sin(yaw) * x], 0.05, DARK);
      b.add(geo.lathe([[0.55, 0], [0.62, 0.015], [0.86, 0.015], [0.95, 0]], 34), logam, [a[0], c.y + 0.01, a[2]], 0, 1, BRASS); b.build(g);
      const uK = { value: 0 }, uQ = { value: 0 };
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1).rotateX(-PI / 2), fxMat({ uniforms: { uK, uQ }, pars: 'uniform float uK, uQ;', frag: 'vec2 q = (vUv - 0.5) * 2.1; float r = length(q), a = atan(q.x, -q.y) / 6.2832 + 0.5; float arc = smoothstep(0.03, 0.0, abs(r - 0.74)) * step(a, uQ), w = fract(uT * 0.9), pull = smoothstep(0.05, 0.0, abs(r - 0.55 * (1.0 - w))) * w, disc = smoothstep(0.55, 0.52, r); vec3 on = vec3(0.1, 1.5, 1.35), off = vec3(1.4, 0.35, 0.05); col = mix(off, on, uK); alpha = arc * 0.95 + disc * (0.16 + 0.24 * uK) + pull * uK * 0.8;' })); pad.position.set(a[0], c.y + 0.045, a[2]); pad.renderOrder = 906; g.add(pad);
      cranes.push({ c, g, uK, uQ, top, yaw, path: c.path, rides: [], down: a[1] + 0.62, up: a[1] + 3.1 });
      return g;
    }
  };
  // Horseshoe magnet with its trolley. The origin is the point between the tips.
  const MAG = fuse((b) => {
    b.add(geo.tube([[-0.36, 0.1, 0], [-0.36, 0.42, 0], [-0.25, 0.72, 0], [0, 0.85, 0], [0.25, 0.72, 0], [0.36, 0.42, 0], [0.36, 0.1, 0]], 0.15, 22, 10), logam, [0, 0, 0], 0, 1, '#e2432a');
    for (const s of [-1, 1]) b.add(geo.cyl(0.165, 0.165, 0.2, 14), logam, [s * 0.36, -0.06, 0], 0, 1, '#e8eef8'); b.add(geo.cyl(0.13, 0.13, 0.16, 12), logam, [0, 0.95, 0], 0, 1, BRASS); b.add(geo.torus(0.09, 0.03, 12, 6), logam, [0, 1.16, 0], [PI / 2, 0, 0], 1, IRON);
  });
  const TROLLEY = fuse((b) => { b.add(geo.box(0.7, 0.3, 0.86, 0.05), logam, [0, 0.1, 0], 0, 1, AMBER); for (const x of [-0.22, 0.22]) for (const z of [-0.36, 0.36]) b.add(geo.cyl(0.12, 0.12, 0.1, 12), logam, [x, 0.06, z], [PI / 2, 0, 0], 1, IRON); b.add(geo.cyl(0.16, 0.16, 0.5, 14), logam, [0, 0.0, -0.25], [PI / 2, 0, 0], 1, BRASS); });
  const HEADS = 3;
  const craneKit = (root, list) => {
    if (!list.length) return null;
    const N = list.length * HEADS, inst = (g, m) => { const o = new THREE.InstancedMesh(g, m, N); o.frustumCulled = false; o.castShadow = true; root.add(o); return o; }, mag = inst(MAG, logam), tro = inst(TROLLEY, logam), rope = inst(LONG, logam);
    for (let i = 0; i < N; i++) { mag.setColorAt(i, new THREE.Color('#fff')); rope.setColorAt(i, new THREE.Color(DARK)); }
    const uA = { value: 0 }, arc = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 0.9), fxMat({ add: true, uniforms: { uA }, frag: 'vec2 q = vec2((vUv.x - 0.5) * 2.0, vUv.y); float n = nz(vec2(q.x * 0.22, uT * 1.3)).r - 0.5, n2 = nz(vec2(q.x * 0.5, uT * 2.1 + 0.4)).b - 0.5; float y = 0.62 + n * 0.5 + n2 * 0.2; float e = smoothstep(0.10, 0.0, abs(q.y - y)) + smoothstep(0.4, 0.0, abs(q.y - y)) * 0.25; alpha = e * smoothstep(0.75, 0.5, abs(q.x)) ; col = vec3(0.35, 2.4, 2.6);' }), N); arc.frustumCulled = false; arc.renderOrder = 946; root.add(arc);
    // See-through copy of the magnet for the next seconds
    const uK = { value: 0 }, ghost = new THREE.Mesh(MAG, fxMat({ fog: false, side: THREE.FrontSide, depthWrite: true, uniforms: { uK }, pars: 'uniform float uK;', frag: 'float e = 1.0 - abs(dot(V, normalize(vN))); col = mix(vec3(0.25, 0.75, 1.0), vec3(0.85, 1.0, 1.0), e); alpha = uK * (0.3 + 0.6 * e);' })); ghost.renderOrder = 903; root.add(ghost);
    const zero = at([0, -99, 0], 0, 0.001), sm = (u) => { const q = Math.min(1, Math.max(0, u)); return q * q * (3 - 2 * q); };
    // Height part (0 up, 1 down) at time t. The magnet is down while the pad works.
    const low = (c, t) => { const u = (((t + (c.phase || 0)) % c.every) + c.every) % c.every; return u <= c.open ? 1 : Math.max(1 - sm((u - c.open) / 0.6), sm((u - c.every + 0.9) / 0.8)); };
    const put = (i, q, x, y, z, live) => { mag.setMatrixAt(i, at([x, y, z], [0, q.yaw, 0])); tro.setMatrixAt(i, at([x, q.top - 0.02, z], [0, q.yaw, 0])); rope.setMatrixAt(i, at([x, y + 1.2, z], 0, [0.025, q.top - y - 1.2, 0.025])); arc.setMatrixAt(i, live ? at([x, y - 0.42, z], [0, q.yaw, 0]) : zero); };
    return (dt, t, st, v) => {
      list.forEach((q, j) => {
        const { c } = q, on = !c.when || (c.when[0] === '!' ? st.flags[c.when.slice(1)] === undefined : st.flags[c.when] !== undefined), now = t + v.later, soon = t + v.ahead, u = (((soon + (c.phase || 0)) % c.every) + c.every) % c.every, open = u <= c.open;
        q.uK.value = on && open ? 1 : 0; q.uQ.value = on ? (open ? 1 - u / c.open : (u - c.open) / (c.every - c.open)) : 0;
        q.rides = q.rides.filter((r) => { r.t += dt; const b = v.balls[r.b]; return v.play_ && b && !b.gone && r.t < c.time + 0.02; });
        const k = on ? low(c, now) : 0; q.back = (q.back ?? 1) + dt / 1.1; // the first magnet returns after its flight
        for (let i = 0; i < HEADS; i++) {
          const n = j * HEADS + i, r = q.rides.find((e) => e.head === i);
          if (r) { const b = v.balls[r.b]; put(n, q, b.x, b.y + 0.4, b.z, true); if (!i) q.last = [b.x, b.y + 0.4, b.z], q.back = 0; } else if (i) { for (const m of [mag, tro, rope, arc]) m.setMatrixAt(n, zero); } else {
            const e = q.last ? 1 - sm(q.back) : 0, y = q.down + (q.up - q.down) * (1 - k), x0 = c.at[0], z0 = c.at[1]; if (e <= 0) q.last = null; put(n, q, x0 + (e ? (q.last[0] - x0) * e : 0), e ? Math.max(y, q.up) : y, z0 + (e ? (q.last[2] - z0) * e : 0), on && k > 0.95 && !e);
          }
        }
        if (!j) { const g = low(c, soon); uK.value = on && v.fade ? v.fade * Math.min(1, Math.abs(g - k) * 3) : 0; ghost.visible = uK.value > 0.01; ghost.position.set(c.at[0], q.down + (q.up - q.down) * (1 - g), c.at[1]); ghost.rotation.y = q.yaw; }
      });
      for (const m of [mag, tro, rope, arc]) m.instanceMatrix.needsUpdate = true;
    };
  };

  // ---------- Scenery ----------
  let coreSpin, coreU, roof;
  const backdrop = (root) => {
    const b = new geo.Batch(), top = new geo.Batch(), CY = 7.6, CZ = 62, m = 0.42, P = FACE(0, CY, CZ);
    // The core: a planetary gear as large as a house
    const sun = { n: 24, m, P, u: 0, v: 0, a: 0, w: 0.5, tint: COPPER }, planets = [0, 1, 2].map((i) => next(sun, PI / 2 + (i * TAU) / 3, 18, BRASS));
    const RING = { 60: fuse((q) => { q.add(geo.extrude(circle(35, 90), 2.4, 0.3, [cog(60, true)]), roda, [0, 0, 0], [-PI / 2, 0, 0], 1, '#b8c4dc'); for (let i = 0; i < 30; i++) q.add(BOLT, roda, [Math.cos((i / 30) * TAU) * 33.2, 1.3, Math.sin((i / 30) * TAU) * 33.2], 0, 1.4, '#ffd28a'); }) };
    const th = PI / 2, ring = { n: 60, m, P, u: 0, v: 0, tint: STEEL, w: (-sun.w * 24) / 60 }; ring.a = th - ((0.5 + ((th - planets[0].a) * 18) / TAU) * TAU) / 60;
    const s1 = gearSet(root, [sun, ...planets], false), s2 = gearSet(root, [ring], false, RING); coreSpin = (go) => { s1(go); s2(go); };
    const F = (g, mt, p, r, s, t) => b.add(g, mt, at([0, CY, CZ]).multiply(at(p, r, s)), 0, 1, t);
    F(geo.lathe([[15.2, -1.2], [16.6, -1.2], [17, -0.8], [17, 0.8], [16.6, 1.2], [15.2, 1.2], [14.8, 0.6], [14.8, -0.6]], 72), logam, [0, 0, 0], [-PI / 2, 0, 0], 1, NAVY); F(geo.torus(15.9, 0.32, 72, 8), logam, [0, 0, -1.25], [-PI / 2, 0, 0], 1, BRASS);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; F(geo.box(1, 0.7, 2.9, 0.12), logam, [Math.cos(a) * 16.9, Math.sin(a) * 16.9 - 0, 0], [0, 0, a - PI / 2], 1, i % 2 ? BRASS : IRON); }
    F(geo.cyl(13.4, 13.4, 0.4, 48), logam, [0, 0, 2.6], [-PI / 2, 0, 0], 1, DARK); for (const p of planets) F(geo.cyl(1.2, 1.0, 1.6, 20), logam, [p.u, p.v, 0], [-PI / 2, 0, 0], 1, IRON);
    coreU = { uOver }; const lens = new THREE.Mesh(new THREE.CircleGeometry(3.1, 48).rotateY(PI), fxMat({ transparent: false, depthWrite: true, uniforms: coreU, pars: 'uniform float uOver;', frag: `vec2 q = (vUv - 0.5) * 2.0; float r = length(q), a = atan(q.y, q.x); float s = nz(vec2(a / 6.283 * 2.0 + r * 0.6 - uT * 0.05, r * 0.5 - uT * 0.09)).r, w = pow(0.5 + 0.5 * sin(a * 6.0 + r * 9.0 - uT * 2.0), 3.0);
      float ov = smoothstep(0.1, 0.45, uOver); vec3 A = mix(vec3(0.25, 2.2, 2.0), vec3(3.2, 0.25, 0.04), ov), B = mix(vec3(3.6, 2.5, 1.0), vec3(6.0, 2.2, 0.5), ov); col = mix(A * (0.35 + s + w * 0.5), B, smoothstep(0.55, 0.0, r + (s - 0.5) * 0.4)) * (1.0 + uOver * 0.5 * sin(uT * 14.0)); col = mix(col, vec3(0.30, 0.17, 0.05), smoothstep(0.90, 0.93, r));` })); lens.position.set(0, CY, CZ - 1.35); root.add(lens);
    const cg = fx.glow('#46e0d0', 26, 0.34); cg.position.set(0, CY, CZ - 4); root.add(cg); coreU.glow = cg.material.uniforms.uC;
    // Boilers, pipes, and two large robots beside the core
    for (const s of [-1, 1]) { boiler(b, [s * 21.5, FL, 58], 2.6, 13, COPPER); boiler(b, [s * 27.5, FL, 55], 2.1, 9.5, STEEL); pipe(b, [[s * 21.5, 11, 58], [s * 21.5, 17, 58], [s * 10, 19.6, 62]], 0.55); pipe(b, [[s * 27.5, 6.6, 55], [s * 27.5, 13.5, 55], [s * 16.6, 13.5, 61]], 0.42, BRASS); robot(b, PARTS, 2, s > 0 ? TEAL : AMBER, at([s * 16.5, FL, 44], [0, s * 0.35, 0], 5.6)); }
    // Racks with robot heads, springs, and crates between the lines and the columns
    const head = fuse((q) => { q.add(geo.lathe([[0, 0], [0.3, 0], [0.43, 0.1], [0.44, 0.3], [0.3, 0.53], [0, 0.6]], 12), cat, [0, 0, 0], 0, 1, CREAM); q.add(geo.ball(0.3, 10, 6), cat, [0, 0.27, -0.24], 0, [1.05, 0.62, 0.7], '#10141f'); for (const s of [-1, 1]) q.add(geo.cyl(0.11, 0.09, 0.1, 8), cat, [s * 0.42, 0.27, 0], [0, 0, -s * PI / 2], 1, BRASS); });
    const eye = geo.ball(0.075, 8, 5);
    const rack = (x, z, yaw) => { const X = at([x, FL, z], [0, yaw, 0]), Q = (g, mt, p, r, s, t) => b.add(g, mt, X.clone().multiply(at(p, r, s)), 0, 1, t); for (const px of [-2.6, 0, 2.6]) for (const pz of [-0.5, 0.5]) Q(geo.box(0.14, 5.6, 0.14, 0.02), logam, [px, 0, pz], 0, 1, AMBER); for (let j = 0; j < 4; j++) { Q(geo.box(5.5, 0.12, 1.3, 0.02), logam, [0, 0.5 + j * 1.6, 0], 0, 1, STEEL); if (j < 3) for (let c = 0; c < 4; c++) { const px = -1.95 + c * 1.3; if ((j * 5 + c * 3 + Math.round(z)) % 4 === 3) Q(geo.box(0.95, 0.8, 0.9, 0.05), cat, [px, 0.62 + j * 1.6, 0], 0, 1, c % 2 ? TEAL : AMBER); else { Q(head, cat, [px, 0.64 + j * 1.6, 0], 0, 1.35); for (const s of [-1, 1]) Q(eye, nyala, [px + s * 0.17, 0.64 + j * 1.6 + 0.38, -0.6], 0, [1.3, 1.6, 0.6], '#0fc4b4'); } } } };
    const spring = (x, z, tint) => { b.add(geo.tube(Array.from({ length: 41 }, (_, i) => [Math.cos(i * 0.785) * 0.8, 0.3 + i * 0.085, Math.sin(i * 0.785) * 0.8]), 0.12, 80, 6), logam, [x, FL, z], 0, 1, tint); };
    for (const s of [-1, 1]) for (const [z, y] of [[3, 0.9], [15, 0.7], [28, 0.5]]) { rack(s * 17.4, z, s * y); spring(s * 17.8, z + 5, COPPER); spring(s * 16, z + 6.4, STEEL); boiler(b, [s * 19.4, FL, z + 7.4], 1.2, 5.6 + (z % 4), z % 2 ? COPPER : STEEL, s * 0.8); }
    // Columns, catwalks, and trusses
    for (const s of [-1, 1]) { for (let z = -8; z < 90; z += 14) { b.add(geo.box(0.9, 30, 1.1, 0.1), logam, [s * 23, FL, z], 0, 1, NAVY); for (const y of [FL + 0.2, 1.5, 8, 15]) b.add(geo.box(1.2, 0.5, 1.4, 0.08), logam, [s * 23, y, z], 0, 1, BRASS); bar(b, logam, [s * 23, 14, z], [s * 17, 20.6, z], 0.22, NAVY); }
      b.add(geo.box(2.4, 0.22, 104, 0.05), logam, [s * 21.2, 4.2, 40], 0, 1, IRON); for (const y of [0.55, 1.05]) bar(b, logam, [s * 20.1, 4.4 + y, -10], [s * 20.1, 4.4 + y, 90], 0.05, BRASS); for (let z = -10; z < 90; z += 2.4) b.add(geo.box(0.07, 1.1, 0.07, 0.01), logam, [s * 20.1, 4.4, z], 0, 1, BRASS); }
    for (let z = -8; z < 90; z += 14) { bar(top, logam, [-38, 20.6, z], [38, 20.6, z], 0.24, NAVY); bar(top, logam, [-38, 23.6, z], [38, 23.6, z], 0.2, NAVY); for (let x = -36; x < 37; x += 4) { bar(top, logam, [x, 20.6, z], [x + 2, 23.6, z], 0.1, IRON); bar(top, logam, [x + 2, 23.6, z], [x + 4, 20.6, z], 0.1, IRON); } }
    b.build(root, { cast: false, receive: false }); dialMesh(root); roof = new THREE.Group(); root.add(roof); top.build(roof, { cast: false, receive: false });
    // Shafts of light below the glass roof
    const d = V(0.62, 0.74, 0.26).normalize(), sl = []; for (const [x, z] of [[10, 22], [-6, 34], [18, 46], [-22, 22], [2, 58], [-14, 46]]) { const X = (Math.floor(x / 8) + 0.32) * 8, Z = (Math.floor(z / 12) + 0.2) * 12; sl.push([X, 24, Z]); }
    const sg = new THREE.CylinderGeometry(2.6, 2.6, 1, 20, 1, true); sg.translate(0, -0.5, 0); const sh = new THREE.InstancedMesh(sg, fxMat({ add: true, uniforms: { uOver }, pars: 'uniform float uOver;', frag: 'float e = pow(abs(dot(normalize(vN), V)) + 1e-4, 2.2); alpha = e * smoothstep(0.02, 0.45, vUv.y) * (0.45 + 0.9 * nz(vWp.xy * 0.06 + vWp.z * 0.03 + uT * 0.006).r) * smoothstep(8.0, 20.0, length(vWp - cameraPosition)); col = mix(vec3(0.20, 0.125, 0.055), vec3(0.24, 0.05, 0.02), uOver * 0.7);' }), sl.length);
    sl.forEach((p, i) => sh.setMatrixAt(i, new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d), V(1, 42, 1.6)))); sh.frustumCulled = false; sh.renderOrder = 922; roof.add(sh);
    root.add(fx.particles({ n: 240, size: 0.055, box: [30, 12, 44], center: [0, 4, 14], vel: [0.12, 0.05, 0.05], wander: 0.8, color: '#ffd9a0', color2: '#fff2d8', bright: 0.9, twinkle: 0.8 }));
  };

  const decorate = (i, C, g, view) => {
    const b = new geo.Batch(), run = [], jets = [], arms = [], rods = [], gears = [];
    const add = (...l) => gears.push(...l), A = (o) => arms.push(o);
    // Housings of the pistons
    for (const m of C.movers) {
      const L = m.out + 1.1, X = at([m.x, 0.57, m.z], [0, -m.dir, 0]), H = (q, p, t, r = [0, 0, -PI / 2], s = 1) => b.add(q, logam, X.clone().multiply(at(p, r, s)), 0, 1, t);
      H(geo.lathe([[0, 0], [0.7, 0], [0.86, 0.1], [0.86, 0.36], [0.78, 0.42], [0.78, L - 0.55], [0.86, L - 0.5], [0.86, L - 0.2], [0.8, L - 0.12], [0, L - 0.12]], 28), [-0.55 - L, 0, 0], STEEL);
      for (let j = 1; j < 4; j++) H(geo.torus(0.79, 0.05, 28, 6), [-0.55 - (L * j) / 4, 0, 0], BRASS); for (let j = 0; j < 10; j++) H(BOLT, [-0.55 - L, Math.cos(j * 0.628) * 0.6, Math.sin(j * 0.628) * 0.6], BRASS, [0, 0, PI / 2], 0.13);
      gauge(b, X.clone().multiply(at([-0.55 - L * 0.4, 0.72, 0], [0, m.dir - 0.0, 0])).multiply(at([0, 0.32, 0], [0.45, 0, 0])), 0.32);
      const e = V(-0.55 - L * 0.75, 0.6, 0).applyMatrix4(X), q = V(-0.55 - L * 0.75, -0.7, 0).applyMatrix4(X); pipe(b, [[e.x, e.y, e.z], [e.x, e.y + 0.9, e.z], [e.x + Math.cos(m.dir) * -1.6, e.y + 0.9, e.z], [e.x + Math.cos(m.dir) * -1.6, FL, e.z]], 0.13); leg(b, q.x, q.y, q.z); const w = V(-1.2, -0.7, 0).applyMatrix4(X); leg(b, w.x, w.y, w.z);
      jets.push([e.x, e.y + 0.95, e.z, 0, 1.6, 0, 0.8, rand()]);
    }
    if (i === 0) {
      const a = { n: 36, m: 0.16, P: FLAT(0, -2.3, 0), u: 6.7, v: 3.0, a: 0, w: 0.5, tint: BRASS }, c = next(a, 1.25, 22, COPPER), e = next(c, 0.5, 14, STEEL); add(a, c, e);
      const f = { n: 36, m: 0.15, P: FLAT(0, -1.7, 0), u: -4.1, v: 9.3, a: 0, w: 0.45, tint: BRASS }, h = next(f, -2.3, 22, COPPER), j = next(f, 2.5, 14, STEEL); add(f, h, j);
      const p = { n: 36, m: 0.2, P: FACE(1.5, 1.2, 22.4), u: 0, v: 0, a: 0, w: 0.4, tint: BRASS }, q = next(p, 0.35, 22, STEEL), r = next(p, 2.7, 22, COPPER), s = next(q, -0.9, 14, BRASS); add(p, q, r, s);
      lineOf(g, at([10.4, -1.3, -6]), 42, 2.3, [TEAL, AMBER]);
      boiler(b, [-10.2, FL, 2.6], 1.7, 5.4); boiler(b, [-13.6, FL, 6], 1.3, 6.6, STEEL); pipe(b, [[-10.2, 1.6, 2.6], [-10.2, 2.6, 2.6], [-13.6, 2.6, 6]], 0.17); pipe(b, [[-8.6, -2, 2.4], [-6.4, -2, 2.4], [-6.4, FL, 2.4]], 0.2, BRASS); jets.push([5.6, FL, 8.4, 0.4, 5, 0, 2.4, 0.2], [-1.6, FL, 20.4, 0, 6, 0, 2.6, 0.7], [-10.2, 1.9, 2.6, 0, 2.2, 0, 1.1, 0.1], [-13.6, 3, 6, 0, 2, 0, 1, 0.6]);
      for (let q2 = 0; q2 < 3; q2++) rods.push([-16.2, -3.6, 11 + q2 * 2.1, 1.5, q2 / 3]);
      b.add(geo.cyl(2.2, 2.0, 5.2, 24), logam, [-9.8, FL, 23.4], 0, 1, NAVY); robot(b, PARTS, 1, TEAL, at([-9.8, -0.2, 23.4], [0, -0.3, 0], 1.7)); A({ at: [-12.6, -0.2, 22.6], to: [-10.6, 1.6, 23], ground: -0.2, ph: 0 }); A({ at: [-7.0, -0.2, 22.8], to: [-9.0, 1.7, 23], ground: -0.2, ph: 0.5 }); for (const x of [-12.6, -7.0]) b.add(geo.cyl(0.8, 0.7, 5.2, 16), logam, [x, FL, 22.7], 0, 1, IRON);
      lamp(b, 5.6, 5.2, 9.5); lamp(b, -5.6, 5.4, 19.4); lamp(b, -14.6, 5.2, 13.4); lamp(b, 6.4, 5.4, 19);
    } else if (i === 1) {
      const a = { n: 36, m: 0.16, P: FLAT(0, -2.4, 0), u: -6.8, v: 2.4, a: 0, w: 0.5, tint: BRASS }, c = next(a, 2.4, 22, STEEL), e = next(a, 0.75, 14, COPPER); add(a, c, e);
      const f = { n: 36, m: 0.17, P: FLAT(0, -2.6, 0), u: 6.4, v: 3.4, a: 0, w: 0.4, tint: COPPER }, h = next(f, 0.5, 22, BRASS), j = next(f, -1.9, 14, STEEL); add(f, h, j);
      const p = { n: 36, m: 0.24, P: FACE(0, 2.0, 31.5), u: 0, v: 0, a: 0, w: 0.4, tint: STEEL }, q = next(p, 0.3, 22, BRASS), r = next(p, 2.84, 22, COPPER); add(p, q, r);
      lineOf(g, at([-11.4, -1.3, -6]), 42, 2.3, [AMBER, TEAL]);
      boiler(b, [12.8, FL, 9.6], 1.8, 6.4); boiler(b, [13.4, FL, 15], 1.4, 7.4, STEEL); pipe(b, [[12.8, 2.6, 9.6], [12.8, 3.6, 9.6], [13.4, 3.6, 15]], 0.18); jets.push([-7.6, FL, 12.6, 0, 5.4, 0, 2.4, 0.2], [6.6, FL, 23, 0, 6, 0, 2.6, 0.6], [12.8, 3, 9.6, 0, 2.2, 0, 1.1, 0.3], [7.6, 1.6, 20.6, 0, 1.8, 0, 0.9, 0.7]);
      for (let q2 = 0; q2 < 4; q2++) rods.push([7.6 + (q2 % 2) * 1.8, -3.4, 17.4 + q2 * 1.7, 1.4, q2 / 4]);
      for (const x of [-8.2]) { b.add(geo.cyl(2, 1.8, 6.6, 24), logam, [x, FL, 24.6], 0, 1, NAVY); robot(b, PARTS, 1, AMBER, at([x, 1.2, 24.6], [0, -0.5, 0], 1.5)); A({ at: [x - 2.6, 1.2, 23.6], to: [x - 0.6, 2.7, 24.1], ground: 1.2, ph: 0.2 }); b.add(geo.cyl(0.8, 0.7, 6.6, 16), logam, [x - 2.6, FL, 23.6], 0, 1, IRON); }
      lamp(b, -8, 5.6, 15.5); lamp(b, 7.0, 5.8, 10.2); lamp(b, -6.6, 6, 28); lamp(b, 7, 6, 27.6);
    } else {
      const a = { n: 36, m: 0.16, P: FLAT(0, -2.2, 0), u: 0, v: 18.2, a: 0, w: 0.5, tint: BRASS }; add(a, next(a, 0.9, 14, STEEL), next(a, 2.3, 14, COPPER));
      const f = { n: 36, m: 0.16, P: FLAT(0, -2.5, 0), u: 7.6, v: 5.6, a: 0, w: 0.4, tint: COPPER }, h = next(f, 1.3, 22, BRASS), j = next(f, -0.9, 14, STEEL); add(f, h, j);
      const n = { n: 36, m: 0.16, P: FLAT(0, -2.4, 0), u: -7.8, v: 4.6, a: 0, w: 0.45, tint: BRASS }, o = next(n, 1.7, 22, STEEL); add(n, o, next(o, 0.4, 14, COPPER), { n: 22, m: 0.13, P: FLAT(0, -2.0, 0), u: 0, v: 7.6, a: 0, w: 0.7, tint: COPPER });
      lineOf(g, at([11.4, -1.3, -6]), 42, 2.3, [TEAL, AMBER]); lineOf(g, at([-13.4, -1.3, 6]), 30, 2.3, [AMBER, TEAL]);
      boiler(b, [8.2, FL, 13], 1.6, 6.8, COPPER, 0.6); boiler(b, [-8.4, FL, 13], 1.5, 6.2, STEEL, -0.6); jets.push([-6.4, FL, 9, 0, 5, 0, 2.4, 0.15], [6.4, FL, 17.4, 0, 5, 0, 2.4, 0.65], [8.2, 2.6, 13, 0, 2.2, 0, 1.1, 0.3], [-8.4, 2, 13, 0, 2.2, 0, 1.1, 0.8], [6.8, 0.2, 19, 0, 1.6, 0, 0.9, 0.5], [-6.8, 0.2, 19, 0, 1.6, 0, 0.9, 0]);
      for (let q2 = 0; q2 < 4; q2++) rods.push([(q2 - 1.5) * 2.4, -2.6, 30.5, 1.5, q2 / 4]);
      g.add(sparks([[4.6, 0.5, 11.6, 0, 2], [-4.6, 0.5, 11.6, 0, 2], [0, 1.7, 17.4, 0, 2], [4.7, 1.2, 20.4, 0.7, 2], [-4.7, 1.2, 20.4, 0.7, 2], [1.8, 0.4, 3.7, 0, 2], [-1.8, 0.4, 3.7, 0, 2]], 40));
      lamp(b, 6.6, 5.6, 9.4); lamp(b, -6.4, 5.6, 9); lamp(b, 6.8, 6, 23); lamp(b, -6.8, 6, 23);
    }
    const turn = gearSet(g, gears, false), weld = armSet(g, b, arms), pump = rods.length ? engine(g, b, rods) : () => {}; b.build(g);
    g.add(steam(jets), fx.glows(glowAt.splice(0), 0.04));
    dialMesh(g);
    const cones = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.55, 2.6, 6, 24, 1, true).translate(0, -3, 0), fxMat({ add: true, frag: 'alpha = pow(abs(dot(normalize(vN), V)) + 1e-4, 1.8) * pow(sat(vUv.y), 1.6) * (0.7 + 0.6 * nz(vWp.xy * 0.1 + uT * 0.01).r) * smoothstep(3.0, 9.0, length(vWp - cameraPosition)); col = vec3(0.34, 0.20, 0.075);' }), lampAt.length); lampAt.splice(0).forEach(([x, y, z, s], j) => cones.setMatrixAt(j, at([x, y, z], 0, s))); cones.frustumCulled = false; cones.renderOrder = 936; g.add(cones);
    const mine = belts.splice(0), cr = cranes.splice(0), crane = craneKit(g, cr), bc = beacons.splice(0), alarm = [];
    for (const p of bc) { const q = fx.glow('#ff2a10', 4.5, 1); q.position.set(p[0], p[1] + 0.95, p[2]); g.add(q); alarm.push(q); }
    for (const { f, U, c } of mine) { const dx = C.cup.x - c[0], dz = C.cup.z - c[1]; f.good = (dx * f.dir[0] + dz * f.dir[1]) / Math.hypot(dx, dz) > 0.3; U.uBad.value = f.good ? 0 : 1; }
    let was = 0;
    return {
      update(dt, t, st, v) {
        const e = C.hole.event, on = Boolean(e) && st.flags[e.flag] !== undefined, near = Boolean(e) && st.round === e.round - 1, age = on ? t - st.flags[e.flag] : 0, T = G.uFogD.value.w;
        const to = on ? (age < 6 ? 1 : 0.62) : near ? 0.6 * Math.max(0, Math.sin(T * 2.2)) ** 2 : 0; uOver.value += (to - uOver.value) * Math.min(1, dt * (near ? 7 : 2.6)); uPress.value += ((on ? 0.96 : near ? 0.74 : 0.34) - uPress.value) * Math.min(1, dt * 1.6);
        uGo.value += dt * (on ? (age < 6 ? -2.6 : -1.5) : near ? 1.0 + 0.5 * Math.sin(T * 9) : 1); const go = uGo.value; coreSpin(go); turn(go); weld(); pump(go); crane?.(dt, t, st, v);
        coreU.glow.value.setRGB(0.05 + uOver.value * 1.0, 0.36 * (1 - uOver.value) + 0.03, 0.33 * (1 - uOver.value) + 0.01).multiplyScalar(1 + uOver.value * 0.6);
        for (const { f, U } of mine) { const s = f.rev && on ? -1 : 1, w = Math.min(1, dt * 5); U.uPh.value = (U.uPh.value + dt * f.speed * U.uS.value + 60) % 6; U.uS.value = s; U.uBad.value += (((s > 0) === f.good ? 0 : 1) - U.uBad.value) * w; }
        for (const q of alarm) { q.visible = uOver.value > 0.03; q.material.uniforms.uC.value.setRGB(1, 0.06, 0.02).multiplyScalar(uOver.value * (0.5 + 0.8 * Math.max(0, Math.sin(T * 5 + q.position.x)))); }
        v.dim(on ? (age < 5 ? 0.66 : 0.84) : 1);
        if (on && was < 0.4 && age >= 0.4 && age < 2) v.cam.shake = 0.4; was = age;
      },
      onEvent(e, v) {
        if (e.k === 'carry') { const q = cr[e.i], used = q.rides.map((r) => r.head), head = [0, 1, 2].find((h) => !used.includes(h)) ?? 2; q.rides.push({ b: e.b, t: 0, head }); v.rings.add([q.c.at[0], q.c.y + 0.05, q.c.at[1]], { color: '#3ff0dc', r: 2, life: 0.6, fill: 0.8 }); v.bursts.add([q.c.at[0], q.c.y + 0.6, q.c.at[1]], v.time, { n: 34, color: '#6ff6ff', color2: '#ffffff', speed: 2.6, up: 2, size: 0.12, life: 0.5, bright: 3 }); }
        if (e.k === 'wall' && e.m === 'piston') { const q = v.balls[e.b]; v.bursts.add([q.x, q.y, q.z], v.time, { n: 26, color: '#ffb040', color2: '#fff4d0', speed: 3.4, up: 2.6, size: 0.1, life: 0.6, bright: 5 }); }
      }
    };
  };

  return {
    sky: SKY, skyUniforms: { uOver }, sun: { dir: [0.62, 0.74, 0.26], color: '#ffd9a2', intensity: 6 }, hemi: { sky: '#90a8e0', ground: '#a8643a', intensity: 1.15 }, env: 0.9,
    fog: { color: '#4a3436', sunColor: '#b0713a', density: 0.0078, height: 0, falloff: 0.2, base: -6, start: 18, max: 0.9 },
    look: { exposure: 1.0, bloom: 0.2, contrast: 0.45, saturation: 1.12, tilt: 0.35, focus: 0.42, vignette: 0.8, grain: 0, rays: 0, shadowTint: [0.93, 0.97, 1.1], lightTint: [1.04, 1.0, 0.94] },
    debris: '#8a7a5a', splash: { color: '#ffb040', color2: '#fff0c8', size: 0.2, bright: 3 },
    eventCam: { x: 0, y: 6.4, z: 22, yaw: PI / 2, pitch: 0.17, dist: 30 },
    // Clockwork march: wood ticks, metal hits on the beat, and a cheerful tune in a Mixolydian mode.
    music: {
      bpm: 126, root: 55, scale: [0, 2, 4, 5, 7, 9, 10], chords: [0, 0, 6, 3, 0, 0, 4, 6],
      layers: [
        { v: 'kick', p: '0...0...0...0...', g: 0.22 }, { v: 'clank', p: ['..0...0...0..00.', '..0...0..0..0.0.'], o: 0, g: 0.045, pan: 0.45 }, { v: 'wood', p: '0.00.00.0.00.0.0', o: 2, g: 0.04, pan: -0.45 },
        { v: 'bass', p: ['0..0..4.0..0.24.', '0..0..4.0.4.2.1.'], o: -2, g: 0.18 }, { v: 'organ', p: '0-..0-..0-..0-0.', o: 0, g: 0.05, pan: 0.15 }, { v: 'organ', p: '2-..2-..4-..4-4.', o: 0, g: 0.045, pan: -0.15 },
        { v: 'mallet', p: ['4.2.0.2.4.4.4...', '7.6.4.2.4...2.0.', '4.2.0.2.4.7.9.7.', '6.4.2.1.0.......'], o: 1, g: 0.085, pan: -0.2 }, { v: 'pad', p: '0---------------', o: -1, g: 0.045 },
        { v: 'lead', p: ['................', '....4-5-6-4-2---', '................', '7---6-4-5---4---'], o: 1, g: 0.035, at: 1 }, { v: 'snare', p: '....0.......0..0', g: 0.12, at: 1 }, { v: 'hat', p: '0.0.0.0.0.0.0.00', g: 0.07, at: 1, pan: 0.3 }, { v: 'gong', p: ['0---------------', '................', '................', '................'], o: -2, g: 0.13, fix: 1 }
      ]
    },
    style, backdrop, decorate,
    update: (dt, t, st, v) => { roof.visible = v.camera.position.y < 14; } // the high camera looks through the roof
  };
}
