// Ladang Sawit: a palm oil plantation in the late afternoon, after rain. Style and scenery only.
import { grass, grassMat, rope } from '../../render/props.js';
import { mulberry } from '../../render/gl.js';

// Sky after rain. The mud, the puddles, and the ditch use the same function for their reflections.
const DUSK = /* glsl */`
vec3 dusk(vec3 d) {
  float h = max(d.y, 0.0), m = max(dot(d, uFogC.xyz), 0.0);
  vec3 c = mix(vec3(1.35, 0.78, 0.36), vec3(1.05, 0.66, 0.44), smoothstep(0.0, 0.07, h)); c = mix(c, vec3(0.30, 0.54, 0.60), smoothstep(0.05, 0.24, h)); c = mix(c, vec3(0.07, 0.30, 0.47), smoothstep(0.25, 0.85, h));
  c += vec3(1.3, 0.60, 0.18) * pow(m, 5.0) * 0.45 + vec3(2.0, 1.25, 0.55) * pow(m, 48.0) * 0.7;
  vec2 p = d.xz / (h + 0.14) * 0.15 + uT * 0.0012, s = uFogC.xz * 0.09; float n = fbm(p) * 0.68 + nz(p * 3.3 + 0.2).r * 0.32, q = fbm(p + s) * 0.68 + nz((p + s) * 3.3 + 0.2).r * 0.32;
  float cv = smoothstep(0.49, 0.63, n) * smoothstep(0.01, 0.10, h), lit = sat(0.5 + (n - q) * 3.0);
  return mix(c, mix(vec3(0.40, 0.29, 0.34), vec3(1.9, 1.08, 0.56), lit * lit * (0.45 + 0.55 * m) + pow(m, 6.0) * 0.25), cv * 0.9);
}`;
const SKY = `${DUSK}
vec3 sky(vec3 d) {
  vec3 c = dusk(d); float m = max(dot(d, uSun), 0.0);
  c += vec3(6.0, 4.4, 2.4) * smoothstep(0.9982, 0.9990, m) * smoothstep(0.7, 0.4, nz(d.xz * 0.6).r);
  return mix(c, mix(uFogA.rgb, uFogB.rgb, pow(m, 5.0)), smoothstep(0.045, -0.015, d.y));
}`;
// What a wet surface mirrors: the sky, and the crowns of the palms that stand above the point.
const MIRROR = `${DUSK}
// Rings of late rain drops. Returns the slope of the water.
vec2 drip(vec2 p) {
  p *= 0.9; vec2 i = floor(p), f = fract(p) - 0.5; float h = fract(sin(dot(i, vec2(41.3, 289.1))) * 43758.5), t = fract(uT * 0.42 + h * 7.0); f -= (vec2(fract(h * 13.1), fract(h * 29.7)) - 0.5) * 0.4;
  float l = length(f), w = (l - t * 0.42) * 62.0; return f / max(l, 0.01) * sin(w) * exp(-w * w * 0.045) * (1.0 - t) * step(0.45, h);
}
vec3 mirror(vec3 wp, vec3 n, float palms) {
  vec3 r = reflect(normalize(wp - cameraPosition), n); r.y = abs(r.y) + 0.02; r = normalize(r); vec3 c = dusk(r);
  vec2 q = (wp.xz + r.xz / r.y * 6.0) / 6.2, i = floor(q), f = fract(q) - 0.5; float j = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5); f += vec2(j - 0.5, fract(j * 7.3) - 0.5) * 0.3;
  float a = atan(f.y, f.x) + j * 6.3, l = length(f), k = 0.24 + 0.24 * abs(sin(a * 4.5)) * (0.8 + 0.2 * sin(a * 3.0 + j * 9.0));
  return mix(c, vec3(0.055, 0.085, 0.035), smoothstep(k + 0.015, k - 0.035, l) * palms * step(0.2, j) * 0.85);
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, maps, tex, rand } = k;
  const { box, cyl, lathe, extrude, ball, torus, tube } = geo, TAU = Math.PI * 2, SUN = [0.40, 0.60, 0.80], WY = -0.95;
  const pick = (a) => a[Math.floor(rand() * a.length)], lerp = (a, b, t) => a + (b - a) * t, sat = (v) => Math.min(1, Math.max(0, v)), step = (a, b, v) => { const u = sat((v - a) / (b - a)); return u * u * (3 - 2 * u); };

  // ---------- Materials ----------
  const RIM = ['#ffcf8a', 0.5, 3], MUD = 'vec3(0.150, 0.052, 0.024)';
  const soil = maps('tanah', 1.25, 'cn'), wood = maps('kayu', 1.3, 'cn'), bark = maps('kulit', 2.4, 'n');
  // Wet laterite. The puddles collect at the edges, so the middle of the road stays calm.
  const WET = (edge, off = 'uBox.xy * 3.7') => `vec2 sp = vWp.xz + ${off}; float g1 = nz(sp * 0.043 + 0.13).r, g2 = nz(vWp.xz * 0.19).b, g3 = nz(vWp.xz * 0.55 + 0.4).r, lu = dot(diffuseColor.rgb, vec3(0.45, 0.35, 0.2));
    float g4 = nz(sp * 0.105 + 0.71).r, pf = g1 * 0.55 + g4 * 0.42 + (g3 - 0.5) * 0.035 + ${edge}, pd = smoothstep(0.575, 0.592, pf); vec3 mud = mix(vec3(0.240, 0.066, 0.026), vec3(0.350, 0.112, 0.044), smoothstep(0.3, 0.7, g2)) * (0.55 + lu * 3.1) * (0.82 + 0.36 * g1);`;
  const POOL = `mud *= 1.0 - 0.5 * smoothstep(0.515, 0.58, pf); vec3 V = normalize(cameraPosition - vWp); vec2 dr = drip(vWp.xz) * 0.12 * smoothstep(12.5, 7.0, length(cameraPosition - vWp)); vec3 wv = normalize(vec3((nz(vWp.xz * 0.35 + uT * 0.012).r - 0.5) * 0.06 + dr.x, 1.0, (nz(vWp.zx * 0.31 - uT * 0.010).r - 0.5) * 0.06 + dr.y));
    normal = normalize(mix(normal, (viewMatrix * vec4(wv, 0.0)).xyz, pd)); diffuseColor.rgb = mix(mud, ${MUD} * 0.35, pd * 0.92); roughnessFactor = mix(0.66 - 0.2 * g4, 0.30, pd);
    float fre = 0.52 + 0.48 * pow(1.0 - sat(dot(V, wv)), 2.5); totalEmissiveRadiance += mirror(vWp, wv, 1.0) * pd * fre * 0.95 * uDark.x;`;
  const CALM = 'float hl = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); outgoingLight *= 1.0 / (1.0 + max(hl - 0.8, 0.0) * 0.75);'; // glints stay below the bloom level
  const mudEdge = 'smoothstep(0.95, 0.10, de) * 0.12 - 0.02';
  const TRACK = 'float mk = marks; mud *= 1.0 - 0.38 * mk;';
  const tanah = floorMat({ ...soil, soft: true, final: CALM, color: '#ffffff', envMapIntensity: 0.85, normalScale: new THREE.Vector2(0.55, 0.55), pars: MIRROR, surf: `${WET(mudEdge)} ${TRACK} ${POOL}` });
  // Steep wet clay with thin streams of water
  const licin = floorMat({ ...soil, soft: true, final: CALM, color: '#ffffff', envMapIntensity: 0.9, normalScale: new THREE.Vector2(0.6, 0.6), pars: MIRROR, surf: `${WET('-0.2')} ${TRACK}
    vec2 q = vec2(vWp.x + (nz(vWp.xz * 0.045).r - 0.5) * 1.1, vWp.z); float r1 = nz(vec2(q.x * 0.26, q.y * 0.022 - uT * 0.035)).b, r2 = nz(vec2(q.x * 0.7, q.y * 0.05 - uT * 0.09) + 0.3).r; float st = smoothstep(0.61, 0.66, r1 * 0.74 + r2 * 0.30);
    vec3 V = normalize(cameraPosition - vWp), wv = normalize(wn + vec3((r2 - 0.5) * 0.35, 0.0, (r1 - 0.5) * 0.35)); mud *= 1.0 - 0.38 * smoothstep(0.52, 0.66, r1 * 0.74 + r2 * 0.30); diffuseColor.rgb = mud; roughnessFactor = mix(0.44 - 0.14 * g3, 0.14, st);
    totalEmissiveRadiance += mirror(vWp, wv, 0.4) * st * (0.09 + 0.13 * pow(1.0 - sat(dot(V, wv)), 3.0)) * uDark.x;` });
  // Short grass around the hole. Mud shows at the borders.
  const rumput = floorMat({ ...soil, soft: true, final: CALM, color: '#ffffff', envMapIntensity: 0.5, normalScale: new THREE.Vector2(0.5, 0.5), pars: MIRROR, surf: `${WET('smoothstep(0.6, 0.1, de) * 0.06 - 0.1')} ${TRACK} ${POOL}
    float fi = nz(vWp.xz * 1.7).b, gr = smoothstep(0.36, 0.52, g2 * 0.5 + fi * 0.28 + smoothstep(0.05, 0.9, de) * 0.30) * (1.0 - 0.55 * mk); vec3 gc = mix(vec3(0.040, 0.092, 0.020), vec3(0.150, 0.215, 0.042), fi * 0.75 + (g1 - 0.4) * 0.7);
    diffuseColor.rgb = mix(diffuseColor.rgb, gc, gr); roughnessFactor = mix(roughnessFactor, 0.85, gr); totalEmissiveRadiance *= 1.0 - gr;` });
  // Deep mud: thick ripples and a noisy border
  const lumpurM = (f) => floorMat({ ...soil, soft: true, final: CALM, color: '#ffffff', envMapIntensity: 1.3, uniforms: { uAt: { value: new THREE.Vector3(...f.round) } }, pars: `uniform vec3 uAt; ${MIRROR}`, surf: `vec2 q = vWp.xz - uAt.xy; float a0 = atan(q.y, q.x), rr = length(q) / uAt.z, bn = nz(vec2(cos(a0), sin(a0)) * 0.21 + uAt.xy * 0.13).r;
    if (rr > 0.82 + bn * 0.32) discard; vec2 mq = vWp.xz * 0.21 + uAt.xy * 0.37; float w1 = nz(mq).r, wx = nz(mq + vec2(0.03, 0.0)).r - w1, wz = nz(mq + vec2(0.0, 0.03)).r - w1; vec3 wv = normalize(vec3(-wx * 3.4, 1.0, -wz * 3.4));
    normal = normalize((viewMatrix * vec4(wv, 0.0)).xyz + (normal - (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) * 0.7); float rim = smoothstep(0.62, 0.80, rr - bn * 0.32); diffuseColor.rgb = mix(vec3(0.060, 0.020, 0.010), vec3(0.17, 0.056, 0.025), rim * 0.8 + sat(w1 * 2.0 - 0.7) * 0.5) * (1.0 - marks * 0.3); roughnessFactor = 0.42;
    vec3 V = normalize(cameraPosition - vWp); totalEmissiveRadiance += mirror(vWp, wv, 0.7) * (0.07 + 0.42 * pow(1.0 - sat(dot(V, wv)), 3.0)) * smoothstep(0.55, 0.42, w1) * (1.0 - rim) * uDark.x;` });
  const papanM = (f) => { const [a, b, , d] = f.poly, ox = (a[0] + d[0]) / 2, oz = (a[1] + d[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]); return floorMat({ color: '#ffffff', roughness: 0.62, envMapIntensity: 0.8, uniforms: { uWood: { value: wood.map }, uLane: { value: new THREE.Vector4(ox, oz, (b[0] - a[0]) / l, (b[1] - a[1]) / l) } }, pars: 'uniform sampler2D uWood; uniform vec4 uLane;',
    surf: `vec2 e = vWp.xz - uLane.xy; float u = dot(e, uLane.zw) / 0.34, w = dot(e, vec2(-uLane.w, uLane.z)), id = floor(u), fu = fract(u), h1 = fract(sin(id * 12.99) * 43758.5); vec3 wd = texture2D(uWood, vec2(w * 0.5 + h1 * 3.0, (fu * 0.22 + floor(h1 * 7.0) * 0.143))).rgb;
      float ga = smoothstep(0.0, 0.05, fu) * smoothstep(1.0, 0.95, fu); diffuseColor.rgb = wd * vec3(1.65, 1.35, 1.05) * (0.72 + h1 * 0.5) * mix(0.12, 1.0, ga); normal = normalize(normal + (viewMatrix * vec4(uLane.z, 0.0, uLane.w, 0.0)).xyz * ((1.0 - smoothstep(0.0, 0.12, fu)) * -0.5 + smoothstep(0.88, 1.0, fu) * 0.5 + (h1 - 0.5) * 0.08)); roughnessFactor = 0.42 + 0.3 * h1;
      diffuseColor.rgb = mix(diffuseColor.rgb, ${MUD} * 1.3, smoothstep(0.52, 0.62, nz(vWp.xz * 0.23).b) * 0.6);` }); };
  const gumpal = mat({ ...soil, color: '#e08a5a', roughness: 0.45, envMapIntensity: 0.9, solid: true });
  // Ground around the course
  const lahan = mat({ ...soil, solid: true, final: CALM, color: '#ffffff', envMapIntensity: 0.8, vpars: 'attribute float aRoad; varying float vRoad;', vert: 'vRoad = aRoad;', pars: `varying float vRoad; ${MIRROR}`, normalScale: new THREE.Vector2(0.9, 0.9), surf: `float gy = (vec4(normalize(vNormal), 0.0) * viewMatrix).y; ${WET('(gy - 1.0) * 1.6 - 0.045 + vRoad * 0.02', 'vec2(0.0)')} ${POOL}
    float fi = nz(vWp.xz * 0.9).b, gr = smoothstep(0.42, 0.52, g2 * 0.42 + nz(vWp.xz * 0.075 + 0.6).r * 0.45 + fi * 0.20 - pd - vRoad * 0.6) * smoothstep(0.55, 0.85, wn.y) * smoothstep(-1.1, -0.55, vWp.y); vec3 gc = mix(vec3(0.022, 0.066, 0.012), vec3(0.115, 0.200, 0.030), fi * 0.8 + (g4 - 0.5));
    diffuseColor.rgb = mix(diffuseColor.rgb, gc, gr * 0.9); roughnessFactor = mix(roughnessFactor, 0.9, gr); diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(-1.2, -0.5, vWp.y));` });
  const tebing = mat({ ...soil, solid: true, color: '#ffffff', envMapIntensity: 0.6, rim: ['#ffb070', 0.25, 3], surf: `float lu = dot(diffuseColor.rgb, vec3(0.45, 0.35, 0.2)), g2 = nz(vec2(vWp.x + vWp.z, vWp.y * 2.4) * 0.17).b, ly = nz(vec2((vWp.x - vWp.z) * 0.03, vWp.y * 0.42)).r;
    diffuseColor.rgb = mix(vec3(0.25, 0.080, 0.032), vec3(0.42, 0.165, 0.070), ly) * (0.5 + lu * 3.4) * (0.7 + 0.6 * g2); roughnessFactor = 0.55 + g2 * 0.3; float moss = smoothstep(0.55, 0.9, wn.y) * smoothstep(0.42, 0.6, g2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.13, 0.026), moss * 0.85);` });
  const parit = fxMat({ transparent: false, depthWrite: true, side: THREE.FrontSide, pars: MIRROR, frag: `vec2 q = vWp.xz; vec3 n = normalize(vec3((nz(q * 0.10 + uT * 0.006).r - 0.5) * 0.22 + (nz(q * 0.33 - uT * 0.011).b - 0.5) * 0.09, 1.0, (nz(q.yx * 0.11 - uT * 0.007).r - 0.5) * 0.22 + (nz(q.yx * 0.30 + uT * 0.012).b - 0.5) * 0.09));
    float fre = 0.45 + 0.55 * pow(1.0 - sat(dot(V, n)), 2.4), de = nz(q * 0.045).r; vec3 deep = mix(vec3(0.115, 0.042, 0.018), vec3(0.200, 0.080, 0.032), de) * (0.5 + 0.5 * uDark.x); col = mix(deep, mirror(vWp, n, 1.0) * uDark.x, fre * 0.86);
    float al = smoothstep(0.605, 0.625, nz(q * 0.085 + 0.2).r * 0.8 + nz(q * 0.8).r * 0.22); col = mix(col, mix(vec3(0.05, 0.10, 0.015), vec3(0.16, 0.24, 0.04), nz(q * 1.7).b), al * 0.9); alpha = 1.0;` });

  // Leaves: light from behind shines through
  const daun = mat({ color: '#ffffff', vertexColors: true, roughness: 0.5, envMapIntensity: 0.75, side: THREE.DoubleSide, vpars: 'varying vec3 vLn; varying vec2 vFr;', pars: 'varying vec3 vLn; varying vec2 vFr;',
    vert: `vFr = uv; mat3 lm = mat3(modelMatrix);
      #ifdef USE_INSTANCING
        lm = lm * mat3(instanceMatrix);
      #endif
      vLn = normalize(mat3(viewMatrix) * (lm * normal)); float sw = uv.x * uv.x; transformed += vec3(sin(uT * 1.1 + wp0.x * 0.6 + wp0.z * 0.4), sin(uT * 1.8 + wp0.z * 0.9 + uv.x * 3.0) * 0.8, cos(uT * 0.9 + wp0.z * 0.5)) * sw * 0.10;`,
    surf: `normal = normalize(vLn); wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); vec3 vd = normalize(vWp - cameraPosition); float th = pow(sat(dot(vd, uFogC.xyz) * 0.6 + 0.4), 3.0);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.35, 1.35, 0.35) * th * (0.30 + 0.70 * vFr.x) * 0.8 * uDark.x; diffuseColor.rgb *= 0.55 + 0.6 * vFr.x;` });
  const batang = mat({ ...bark, color: '#ffffff', vertexColors: true, roughness: 0.85, envMapIntensity: 0.5, rim: RIM, surf: 'float mo = nz(vWp.xz * 0.21 + vWp.y * 0.17).b; diffuseColor.rgb *= 0.75 + 0.5 * mo; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.12, 0.030), smoothstep(0.55, 0.7, mo) * 0.35);' });
  const LOGP = 'varying vec2 vS; float scar(vec2 q) { q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = fract(q) - vec2(0.5, 0.0); return smoothstep(0.52, 0.30, abs(f.x) + f.y * 0.28) * (0.25 + 0.75 * f.y); }';
  const gelondong = mat({ color: '#ffffff', vertexColors: true, roughness: 0.8, envMapIntensity: 0.55, rim: RIM, vpars: 'varying vec2 vS;', vert: 'vS = uv;', pars: LOGP,
    surf: `float h0 = scar(vS), mo = nz(vWp.xz * 0.21 + vWp.y * 0.17).b; roughnessFactor = 0.95;
      diffuseColor.rgb *= (0.26 + 1.25 * h0) * (0.75 + 0.5 * mo); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.13, 0.030), smoothstep(0.54, 0.68, mo) * smoothstep(0.1, 0.8, wn.y) * 0.6);` });
  // Painted steel, painted wood, fruit, and glass of the trucks and tools. Mud sticks to the lower parts.
  const cat = mat({ color: '#ffffff', vertexColors: true, roughness: 0.42, envMapIntensity: 0.9, rim: RIM, vpars: 'varying vec3 vL;', pars: 'varying vec3 vL;', vert: 'vL = position;',
    surf: `float gls = step(diffuseColor.r, 0.012) * step(0.02, diffuseColor.b); roughnessFactor = mix(0.34 + 0.25 * nz(vL.xy * 0.5 + vL.z).b, 0.05, gls); metalnessFactor = 0.0; float md = smoothstep(0.92, 0.18, vL.y + (nz(vL.xy * 0.45 + vL.z * 0.31).b - 0.5) * 1.1); diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.4 * nz(vL.xy * 0.33 + vL.z * 0.2).r), vec3(0.17, 0.062, 0.028), md * 0.82 * (1.0 - gls));
      totalEmissiveRadiance += vec3(0.75, 0.62, 0.42) * gls * pow(sat(wn.y * 0.8 + 0.3), 2.0) * 0.5 * uDark.x;` });
  const alat = mat({ color: '#ffffff', vertexColors: true, roughness: 0.6, envMapIntensity: 0.7, rim: RIM, surf: 'diffuseColor.rgb *= 0.78 + 0.44 * nz(vWp.xz * 0.3 + vWp.y * 0.41).b;' });
  const kayuM = mat({ ...wood, color: '#ffffff', vertexColors: true, roughness: 0.75, envMapIntensity: 0.6, rim: RIM, surf: 'diffuseColor.rgb *= vec3(1.9, 1.6, 1.3);' });
  const buahM = mat({ color: '#ffffff', vertexColors: true, roughness: 0.26, envMapIntensity: 1.0, rim: ['#ffb060', 0.7, 2.5], surf: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.45, 0.2) * 0.16 * uDark.x;' });
  const lampu = mat({ color: '#000000', vertexColors: true, roughness: 0.3, surf: 'totalEmissiveRadiance += vColor.rgb * 3.4;' });
  const ilalang = grassMat({ color: '#2c4a16', tip: '#c9c050', glow: 0.9 });

  // ---------- Shapes ----------
  const Soup = () => {
    const p = [], n = [], u = [], c = [], S = { p, n, u, c };
    S.tri = (pts, nor, uv, col) => { for (let i = 0; i < 3; i++) { p.push(...pts[i]); n.push(...(nor[0].length ? nor[i] : nor)); u.push(...uv[i]); c.push(...(col[0].length ? col[i] : col)); } };
    S.make = () => { const g = new THREE.BufferGeometry(); for (const [key, a, s] of [['position', p, 3], ['normal', n, 3], ['uv', u, 2], ['color', c, 3]]) g.setAttribute(key, new THREE.Float32BufferAttribute(a, s)); return g; };
    return S;
  };
  const rgb = (c, m = 1) => new THREE.Color(c).multiplyScalar(m).toArray();
  // Crown of an oil palm: long arched fronds with leaflets. Old fronds hang low.
  const crown = (seed, { n = 24, len = 3, pairs = 18, leaf = 0.85, wide = 0.1, hi = 1.3, lo = -0.45, droop = 1.55, dead = 3, N = 8, single = false } = {}) => {
    const r = mulberry(seed * 97 + 5), S = Soup();
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), a = i * 2.39996 + r() * 0.3, old = i >= n - dead, ca = Math.cos(a), sa = Math.sin(a), L = len * (0.66 + 0.34 * Math.sin(0.5 + f * 2)) * (0.9 + r() * 0.2) * (old ? 0.75 : 1), e0 = old ? -0.95 - r() * 0.3 : lerp(hi, lo, f ** 0.85), dr = droop * (0.75 + r() * 0.5) * (old ? 0.5 : 1), side = [-sa, 0, ca];
      const base = old ? rgb('#8a6a34', 0.8 + r() * 0.3) : new THREE.Color('#74b42a').lerp(new THREE.Color('#136026'), sat(f * 1.5)).multiplyScalar(0.8 + r() * 0.35).toArray(), up = [ca * 0.45, 0.85, sa * 0.45];
      const P = [[ca * 0.1, 0, sa * 0.1]], T = []; for (let s = 0; s < N; s++) { const el = e0 - dr * ((s + 0.5) / N) ** 1.5, q = P[s], d = [ca * Math.cos(el), Math.sin(el), sa * Math.cos(el)]; T.push(d); P.push(q.map((v, j) => v + (d[j] * L) / N)); } T.push(T[N - 1]);
      const at = (t) => { const x = Math.min(N - 1e-4, t * N), j = Math.floor(x), w = x - j; return [P[j].map((v, q) => lerp(v, P[j + 1][q], w)), T[j]]; };
      const stem = old ? rgb('#6a4a24') : rgb('#a89a48');
      for (let s = 0; s < N; s++) { const w0 = 0.055 * (1 - s / N) + 0.012, w1 = 0.055 * (1 - (s + 1) / N) + 0.012, q = (p, w) => p.map((v, j) => v + side[j] * w), A = q(P[s], -w0), B = q(P[s], w0), C = q(P[s + 1], w1), D = q(P[s + 1], -w1), u0 = [s / N, 0.5], u1 = [(s + 1) / N, 0.5]; S.tri([A, B, C], up, [u0, u0, u1], stem); S.tri([A, C, D], up, [u0, u1, u1], stem); }
      for (let j = 0; j < pairs; j++) for (const sd of [-1, 1]) {
        const t = 0.13 + (0.87 * (j + 0.5 + (r() - 0.5) * 0.4)) / pairs, [p, d] = at(t), l = leaf * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.15 + 0.1) * 2.7)) * (0.8 + r() * 0.35) * (len / 3), fw = 0.55 + t * 0.5, tilt = (r() - 0.45) * 0.75 - (old ? 0.7 : 0.12), dir = [0, 1, 2].map((q) => side[q] * sd * 0.85 + d[q] * fw), dl = Math.hypot(...dir); dir[1] += tilt * dl;
        const tip = p.map((v, q) => v + (dir[q] / dl) * l), mid = p.map((v, q) => v + (dir[q] / dl) * l * 0.48); tip[1] -= l * 0.26; const w = wide * (0.75 + r() * 0.4) * (len / 3), M0 = mid.map((v, q) => v + d[q] * w), M1 = mid.map((v, q) => v - d[q] * w), sh = 0.72 + r() * 0.5, c0 = base.map((v) => v * sh * 0.75), c1 = base.map((v) => v * sh), c2 = old ? c1 : [c1[0] * 1.5 + 0.03, c1[1] * 1.3 + 0.02, c1[2]];
        const nn = [up[0] + side[0] * sd * 0.45, up[1], up[2] + side[2] * sd * 0.45], v0 = [t * 0.85, 0], v1 = [t, 0.5], v2 = [Math.min(1, t + 0.12), 1];
        if (single) S.tri([p.map((v, q) => v + d[q] * w), p.map((v, q) => v - d[q] * w), tip], nn, [v0, v0, v2], [c0, c0, c2]); else { S.tri([p, M0, M1], nn, [v0, v1, v1], [c0, c1, c1]); S.tri([M0, tip, M1], nn, [v1, v2, v1], [c1, c2, c1]); }
      }
    }
    return S.make();
  };
  // Trunk with spiral rows of old leaf bases. Height h, body radius r.
  const trunk = (seed, h, r0, r1, rowH = 0.2, per = 7) => {
    const r = mulberry(seed * 31 + 9), b = lathe([[r0 * 1.25, -0.4], [r0 * 1.1, 0.05], [r0, h * 0.2], [r1, h], [0, h + 0.05]], 9, 1), S = Soup(), P = b.attributes.position, Nn = b.attributes.normal, U = b.attributes.uv, dark = rgb('#3a261b');
    for (let i = 0; i < P.count; i++) { S.p.push(P.getX(i), P.getY(i), P.getZ(i)); S.n.push(Nn.getX(i), Nn.getY(i), Nn.getZ(i)); S.u.push(U.getX(i), U.getY(i)); S.c.push(...dark); }
    const rows = Math.floor(h / rowH);
    for (let j = 0; j < rows; j++) for (let i = 0; i < per; i++) {
      const a = ((i + (j % 2) * 0.5) / per) * TAU + j * 0.09, y = (j + r() * 0.25) * rowH, R0 = lerp(r0 * 1.02, r1, y / h), w = ((TAU * R0) / per) * 0.46, hh = rowH * (1.15 + r() * 0.35), o = 0.055 + r() * 0.045, ca = Math.cos(a), sa = Math.sin(a), at = (rr, s, yy) => [ca * rr - sa * s, yy, sa * rr + ca * s];
      const A = at(R0 - 0.02, -w, y), B = at(R0 - 0.02, w, y), C = at(R0 + o, w * 0.55, y + hh), D = at(R0 + o, -w * 0.55, y + hh), E = at(R0 - 0.03, 0, y + hh * 1.02), nf = [ca * 0.95, -0.3, sa * 0.95], c0 = rgb('#4a3122', 0.7 + r() * 0.5), c1 = rgb(pick(['#8a6644', '#7a5a3c', '#9a7a52']), 0.8 + r() * 0.4), ct = rgb('#c09a68', 0.7 + r() * 0.5);
      S.tri([A, C, B], nf, [[a, y], [a + 0.2, y + hh], [a + 0.2, y]], [c0, c1, c0]); S.tri([A, D, C], nf, [[a, y], [a, y + hh], [a + 0.2, y + hh]], [c0, c1, c1]); S.tri([D, E, C], [ca * 0.2, 1, sa * 0.2], [[a, y], [a, y], [a, y]], ct);
      S.tri([A, E, D], [-sa * -0.9, 0.2, ca * -0.9], [[a, y], [a, y], [a, y]], c0); S.tri([B, C, E], [-sa * 0.9, 0.2, ca * 0.9], [[a, y], [a, y], [a, y]], c0);
    }
    return S.make();
  };
  // Fruit bunch: many buds with dark tips
  const bunch = (seed, n = 46, sides = 5, spikes = false) => {
    const r = mulberry(seed * 53 + 1), S = Soup(), v = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), core = new THREE.IcosahedronGeometry(1, n > 20 ? 1 : 0), P = core.attributes.position;
    for (let i = 0; i < P.count; i++) { S.p.push(P.getX(i) * 0.78, P.getY(i) * 0.98, P.getZ(i) * 0.78); S.n.push(P.getX(i), P.getY(i), P.getZ(i)); S.u.push(0, 0); S.c.push(...rgb('#5a1408')); }
    for (let i = 0; i < n; i++) {
      const yy = 1 - ((i + 0.5) / n) * 2, q = Math.sqrt(1 - yy * yy), a = i * 2.39996; v.set(Math.cos(a) * q, yy, Math.sin(a) * q); x.set(-v.z, 0.01, v.x).normalize(); y.crossVectors(v, x);
      const o = [v.x * 0.72, v.y * 0.92, v.z * 0.72], rr = (spikes ? 1.75 : 2.15) / Math.sqrt(n) * (0.85 + r() * 0.3), ripe = r(), c0 = rgb(ripe < 0.75 ? '#ff8a1c' : '#e8a020'), c1 = rgb(ripe < 0.75 ? pick(['#ff4408', '#ff5a0c', '#e82a08']) : '#b01c08'), c2 = rgb('#2a0705');
      const ring = (h, w, j) => { const t = (j / sides) * TAU; return [0, 1, 2].map((e) => o[e] + v.getComponent(e) * h + (x.getComponent(e) * Math.cos(t) + y.getComponent(e) * Math.sin(t)) * w * rr); }, nr = (j) => { const t = (j / sides) * TAU; return [0, 1, 2].map((e) => v.getComponent(e) * 0.55 + (x.getComponent(e) * Math.cos(t) + y.getComponent(e) * Math.sin(t)) * 0.85); }, top = o.map((e, j) => e + v.getComponent(j) * (spikes ? 0.42 : 0.40));
      for (let j = 0; j < sides; j++) { const A = ring(0.0, 0.80, j), B = ring(0.0, 0.80, j + 1), C = ring(0.17, 0.86, j + 1), D = ring(0.17, 0.86, j), z = [0, 0]; if (spikes) { S.tri([ring(-0.05, 1.05, j), ring(-0.05, 1.05, j + 1), top], [nr(j), nr(j + 1), v.toArray()], [z, z, z], [c1, c0, c2]); continue; } S.tri([A, B, C], [nr(j), nr(j + 1), nr(j + 1)], [z, z, z], [c0, c0, c1]); S.tri([A, C, D], [nr(j), nr(j + 1), nr(j)], [z, z, z], [c0, c1, c1]); S.tri([D, C, top], [nr(j), nr(j + 1), v.toArray()], [z, z, z], [c1, c1, c2]); }
    }
    return S.make();
  };
  const tandanA = bunch(1, 52), tandanB = bunch(2, 52, 5, true), tandanC = bunch(3, 18, 3, true), tandanD = bunch(4, 38, 4, true);
  const crownNear = crown(1, { n: 24, pairs: 14, N: 5, wide: 0.13 }), crownMid = crown(3, { n: 18, pairs: 11, wide: 0.15, leaf: 0.95, dead: 2, N: 4, single: true }), crownFar = crown(4, { n: 11, pairs: 6, wide: 0.24, leaf: 1.1, dead: 1, N: 3, single: true }), pakis = crown(6, { n: 9, pairs: 9, len: 0.75, leaf: 0.85, wide: 0.17, hi: 1.1, lo: 0.25, droop: 1.7, dead: 0, N: 4, single: true });
  const trunkTall = trunk(1, 5, 0.27, 0.24, 0.24, 6), trunkMid = trunk(3, 5, 0.29, 0.25, 0.42, 5), trunkShort = trunk(2, 1.6, 0.34, 0.33, 0.22, 7), trunkFar = lathe([[0.31, 0], [0.27, 5]], 6, 2);
  { const q = trunkFar.attributes.position, u = trunkFar.attributes.uv; for (let i = 0; i < q.count; i++) { const t = i - (i % 6), s = Math.floor(t / 6); u.setXY(i, Math.abs(Math.atan2(q.getZ(i), q.getX(i)) - ((s + 0.5) / 6) * TAU + (s > 2 ? TAU : 0)) < 0.01 ? s : s + (Math.sin(Math.atan2(q.getZ(i), q.getX(i)) - ((s + 0.5) / 6) * TAU) > 0 ? 1 : 0), q.getY(i) / 0.34); } }
  // Stump of a cut palm: the pins on the hill. White lime paint makes it easy to see.
  const merge = (list) => { const b = new geo.Batch(), q = new THREE.Group(); for (const [g, p, r, s, t] of list) b.add(g, batang, p, r, s, t); b.build(q); return q.children[0].geometry; };
  const stump = merge([[trunk(7, 1.25, 0.25, 0.25, 0.21, 7), [0, 0, 0]], [lathe([[0.315, 0], [0.335, 0.02], [0.335, 0.2], [0.315, 0.22]], 12, 0.8), [0, 0.62, 0], 0, 1, '#fff8ea'], [lathe([[0.27, 0], [0.33, 0.06], [0.325, 0.12], [0.27, 0.14]], 12, 0.7), [0, 1.2, 0], 0, 1, '#ff8a24'], ...[[0.27, '#f6deb0'], [0.2, '#d8a868'], [0.13, '#f0d09a'], [0.06, '#b07a44']].map(([r, t], i) => [cyl(r, r, 0.012, 12), [0, 1.32 + i * 0.008, 0], 0, 1, t])]);
  // Log of a palm trunk along x. Length 1 of n sizes.
  const LOGS = [0.5, 1, 1.7, 2.6].map((l, i) => { const g = lathe([[0, -l / 2], [0.9, -l / 2], [1, -l / 2 + 0.03], ...Array.from({ length: Math.round(l * 2.6) }, (_, j) => [j % 2 ? 0.92 : 1.06, -l / 2 + 0.05 + ((l - 0.1) * (j + 0.5)) / Math.round(l * 2.6)]), [1, l / 2 - 0.03], [0.9, l / 2], [0, l / 2]].map(([r, y]) => [r * 0.165, y]), 8, 0.8); geo.paint(g, (x, y, z, nx, ny) => (Math.abs(ny) > 0.9 ? rgb('#c8a070') : rgb(i % 2 ? '#83603f' : '#947050'))); const q = g.attributes.position, u = g.attributes.uv, nn = g.attributes.normal; for (let t = 0; t < q.count; t += 3) { const m = Math.atan2(q.getZ(t) + q.getZ(t + 1) + q.getZ(t + 2), q.getX(t) + q.getX(t + 1) + q.getX(t + 2)); for (let j = t; j < t + 3; j++) { let a = Math.atan2(q.getZ(j), q.getX(j)); if (a - m > Math.PI) a -= TAU; if (m - a > Math.PI) a += TAU; if (Math.abs(nn.getY(j)) > 0.9) u.setXY(j, 0.5, 0.95); else u.setXY(j, (a / TAU) * 6, q.getY(j) / 0.2 + 40); } } g.rotateZ(Math.PI / 2); return [l, g]; });
  const log = (b, a, c, r = 1, m = gelondong) => { const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], l = Math.hypot(dx, dy, dz), n = Math.max(1, Math.round(l / 1.9)), yaw = -Math.atan2(dz, dx), pitch = Math.asin(dy / l); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, s = l / n, [L, g] = LOGS.reduce((q, w) => (Math.abs(w[0] - s) < Math.abs(q[0] - s) ? w : q)); b.add(g, m, geo.matrix([a[0] + dx * t, a[1] + dy * t, a[2] + dz * t], 0, 1).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeRotationZ(pitch)).multiply(new THREE.Matrix4().makeRotationX(i * 2.1 + a[0])).multiply(new THREE.Matrix4().makeScale((s + 0.02) / L, r, r)), 0, 1, pick(['#ffffff', '#e2d8cc', '#f4e6d6'])); } };
  const bar = (b, m, a, c, r, tint, seg = 7) => { const d = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]), l = d.length(); b.add(cyl(1, 1, 1, seg), m, new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(r, l, r)), 0, 1, tint); };
  const BAMBU = ['#8f7a38', '#7d6a30', '#a08a48'];
  const bambu = (b, a, c, r = 0.05) => { bar(b, alat, a, c, r, pick(BAMBU)); const n = Math.round(Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) / 0.42); for (let i = 1; i < n; i++) { const t = i / n; b.add(ball(r * 1.18, 7, 4), alat, a.map((v, j) => lerp(v, c[j], t)), 0, [1, 0.45, 1], '#8a7434'); } };

  // ---------- Painted pictures: tailgates, signs, and texts ----------
  const SIZE = 1024, cv = document.createElement('canvas'); cv.width = cv.height = SIZE;
  const art = cv.getContext('2d'), FONT = '"Arial Black", Impact, "Roboto Condensed", sans-serif', reg = {};
  const cell = (name, x, y, w, h, draw) => { reg[name] = [x + 2, y + 2, w - 4, h - 4]; art.save(); art.beginPath(); art.rect(x, y, w, h); art.clip(); art.translate(x, y); draw(art, w, h); art.restore(); };
  const word = (t, x, y, w, h, fill, line, lw = 0.16) => { art.textAlign = 'center'; art.textBaseline = 'middle'; art.lineJoin = 'round'; art.font = `900 100px ${FONT}`; const s = Math.min(h / 82, w / art.measureText(t).width); art.save(); art.translate(x, y); art.scale(s, s); art.lineWidth = 100 * lw; art.strokeStyle = line; art.strokeText(t, 0, 4); art.fillStyle = fill; art.fillText(t, 0, 0); art.restore(); };
  const rays = (cx, cy, c1, c2, r = 700, n = 18) => { art.fillStyle = c2; art.fillRect(0, 0, 1024, 1024); art.fillStyle = c1; for (let i = 0; i < n; i++) { const a = (i / n) * TAU; art.beginPath(); art.moveTo(cx, cy); art.arc(cx, cy, r, a, a + Math.PI / n); art.fill(); } };
  const kembang = (x, y, r, c, m) => { art.fillStyle = c; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; art.beginPath(); art.ellipse(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.46, r * 0.25, a, 0, TAU); art.fill(); } art.fillStyle = m; art.beginPath(); art.arc(x, y, r * 0.32, 0, TAU); art.fill(); };
  const TAIL = [['SABAR INI UJIAN', '#ffd23c', '#c0261c', '#ff9a2a', '#0f6a7a'], ['PELAN ASAL SAMPAI', '#ffffff', '#14507a', '#ffb52e', '#2a7a3a'], ['JANGAN BAPER BANG', '#ffe45a', '#7a1f6a', '#ff6a4a', '#123a6a'], ['REM? NANTI DULU', '#ffffff', '#b8201a', '#ffc93c', '#5a1a14'], ['NUMPANG SILAKAN', '#ffd23c', '#0f5a3a', '#ff8a2a', '#143a5a']];
  TAIL.forEach(([t, c, line, s1, hill], i) => cell(`bak${i}`, (i % 2) * 512, Math.floor(i / 2) * 208, 512, 208, (x, w, h) => {
    rays(256, 128, s1, new THREE.Color(s1).lerp(new THREE.Color('#fff2c0'), 0.45).getStyle(), 420); x.fillStyle = '#fff0b0'; x.beginPath(); x.arc(256, 118, 46, 0, TAU); x.fill();
    x.fillStyle = hill; x.beginPath(); x.moveTo(0, 150); x.lineTo(96, 66); x.lineTo(180, 140); x.lineTo(250, 118); x.lineTo(330, 140); x.lineTo(410, 58); x.lineTo(512, 146); x.lineTo(512, 208); x.lineTo(0, 208); x.fill(); x.fillStyle = 'rgba(255,255,255,0.8)'; for (const [a, b] of [[96, 66], [410, 58]]) { x.beginPath(); x.moveTo(a, b); x.lineTo(a - 18, b + 20); x.lineTo(a, b + 13); x.lineTo(a + 17, b + 19); x.fill(); }
    word(t, 256, 128, 440, 84, c, line, 0.2); x.lineWidth = 13; x.strokeStyle = line; x.strokeRect(8, 8, w - 16, h - 16); x.lineWidth = 4; x.strokeStyle = '#fff3d0'; x.strokeRect(18, 18, w - 36, h - 36); for (const [a, b] of [[34, 34], [478, 34], [34, 174], [478, 174]]) kembang(a, b, 24, c, line);
  }));
  [['#d8371e', '#ffd23c', '#ffffff'], ['#157a8a', '#ffb52e', '#fff3d0']].forEach(([a, b, c], i) => cell(`sisi${i}`, 512 + i * 256, 416, 256, 208, (x, w, h) => { x.fillStyle = a; x.fillRect(0, 0, w, h); x.fillStyle = b; for (let j = 0; j < 4; j++) { x.beginPath(); x.moveTo(128, 104); x.lineTo(j < 2 ? 14 : 242, j % 2 ? 14 : 194); x.lineTo(128, j % 2 ? 14 : 194); x.fill(); } x.fillStyle = a; x.beginPath(); x.ellipse(128, 104, 74, 60, 0, 0, TAU); x.fill(); kembang(128, 104, 62, c, b); x.lineWidth = 10; x.strokeStyle = c; x.strokeRect(7, 7, w - 14, h - 14); }));
  [['ANAK KEBUN', '#ffd23c', '#101820'], ['DOA IBU', '#ffffff', '#a01c18'], ['RAJA LUMPUR', '#ffe45a', '#0f4a3a'], ['REM PAKEM', '#ffffff', '#14305a'], ['OJEK BOLA', '#ffd23c', '#5a1450']].forEach(([t, c, b], i) => cell(`topi${i}`, (i % 2) * 512, 624 + Math.floor(i / 2) * 72, 512, 72, (x, w, h) => { x.fillStyle = b; x.fillRect(0, 0, w, h); x.fillStyle = c; x.fillRect(0, 0, w, 5); x.fillRect(0, h - 5, w, 5); word(t, 256, 37, 430, 44, c, b, 0.05); for (const a of [30, 482]) kembang(a, 36, 20, c, b); }));
  cell('karet', 512, 768, 256, 72, (x, w, h) => { x.fillStyle = '#14161a'; x.fillRect(0, 0, w, h); word('PERMISI', 128, 38, 210, 44, '#f2ead8', '#14161a', 0.02); });
  cell('awas', 768, 768, 256, 72, (x, w, h) => { x.fillStyle = '#ffc21c'; x.fillRect(0, 0, w, h); x.lineWidth = 6; x.strokeStyle = '#1a1410'; x.strokeRect(6, 6, w - 12, h - 12); word('AWAS TRUK', 128, 38, 210, 40, '#1a1410', '#ffc21c', 0.02); });
  // Ground signs at the end of the palm hill. Lime paint on mud: the shape must be easy to read from above.
  const TANDA = [['NUMPANG', '#ff8a1e', (x) => { x.fillRect(38, 62, 78, 46); x.beginPath(); x.moveTo(122, 72); x.lineTo(148, 72); x.lineTo(164, 90); x.lineTo(164, 108); x.lineTo(122, 108); x.fill(); for (const a of [62, 142]) { x.beginPath(); x.arc(a, 112, 14, 0, TAU); x.fill(); } }], ['KOIN', '#ffc81e', (x) => { x.beginPath(); x.arc(102, 86, 38, 0, TAU); x.fill(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(102, 86, 28, 0, TAU); x.lineWidth = 6; x.stroke(); x.globalCompositeOperation = 'source-over'; }], ['LUBANG', '#f4f7ec', (x) => { x.fillRect(84, 40, 9, 88); x.beginPath(); x.moveTo(93, 42); x.lineTo(146, 60); x.lineTo(93, 80); x.fill(); x.beginPath(); x.ellipse(90, 128, 40, 10, 0, 0, TAU); x.fill(); }], ['PARIT', '#4fd0e8', (x) => { x.lineWidth = 13; x.lineCap = 'round'; for (const y of [58, 86, 114]) { x.beginPath(); for (let a = 0; a <= 130; a += 5) x[a ? 'lineTo' : 'moveTo'](38 + a, y + Math.sin(a * 0.097) * 11); x.stroke(); } }]];
  TANDA.forEach(([t, c, d], i) => cell(`tanda${i}`, i * 204, 840, 204, 184, (x) => { x.fillStyle = x.strokeStyle = c; d(x); word(t, 102, 156, 176, 34, c, 'rgba(0,0,0,0)', 0.001); }));
  const seniT = new THREE.CanvasTexture(cv); seniT.colorSpace = THREE.SRGBColorSpace; seniT.anisotropy = 8;
  const seni = mat({ map: seniT, color: '#ffffff', roughness: 0.4, envMapIntensity: 0.6, surf: 'diffuseColor.rgb *= 0.82 + 0.3 * nz(vWp.xy * 0.4 + vWp.z * 0.3).b; totalEmissiveRadiance += diffuseColor.rgb * 0.20 * uDark.x;' });
  const plate = (name, w, h) => { const [x, y, a, b] = reg[name], u0 = x / SIZE, u1 = (x + a) / SIZE, v1 = 1 - y / SIZE, v0 = 1 - (y + b) / SIZE, X = w / 2, Y = h / 2; return geo.fromTris([-X, -Y, 0, X, -Y, 0, X, Y, 0, -X, -Y, 0, X, Y, 0, -X, Y, 0], [u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1]); };
  // ---------- Trucks ----------
  const beam = fx.shaft('#ffdf9a', { r0: 0.07, r1: 0.62, h: 3.4, bright: 0.30, dust: 0.8, far: 6 }), beamG = beam.geometry.toNonIndexed(), ringG = lathe([[0.075, 0], [0.12, 0], [0.13, 0.05], [0.1, 0.07], [0.075, 0.03]], 14), lensG = lathe([[0.1, 0], [0.09, 0.035], [0, 0.05]], 14);
  // Lamps and pictures: no shadow, and no see-through copy (the game does not copy instanced meshes).
  const quiet = (g) => { for (const m of [...g.children]) if (m.material === lampu || m.material === seni) { g.remove(m); geo.scatter(g, m.geometry, m.material, [[[0, 0, 0]]], { cast: false }); } };
  const wheel = (b, z, w, hub) => {
    b.add(lathe([[0.13, -w / 2], [0.25, -w / 2], [0.3, -w / 2 + 0.05], [0.3, w / 2 - 0.05], [0.25, w / 2], [0.13, w / 2]], 18, 0.5), cat, [0, 0, z], [Math.PI / 2, 0, 0], 1, '#191614'); b.add(lathe([[0, -w / 2 + 0.03], [0.15, -w / 2 + 0.05], [0.15, w / 2 - 0.05], [0, w / 2 - 0.03]], 14), cat, [0, 0, z], [Math.PI / 2, 0, 0], 1, hub);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; b.add(box(0.075, 0.05, w * 0.94, 0.012), cat, [Math.cos(a) * 0.285, Math.sin(a) * 0.285, z], [0, 0, a - Math.PI / 2], 1, '#24201c'); } for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; for (const s of [-1, 1]) b.add(cyl(0.022, 0.022, 0.03, 5), cat, [Math.cos(a) * 0.09, Math.sin(a) * 0.09, z + s * (w / 2 - 0.035)], [Math.PI / 2, 0, 0], 1, '#d8d0b8'); }
  };
  const PAINT = [{ cab: '#e8a818', trim: '#c8281c', a: '#1c6f86', b: '#d9451e', c: '#f2c230' }, { cab: '#1d7f8c', trim: '#f0b429', a: '#c23a1e', b: '#e8b93a', c: '#236a4a' }, { cab: '#d23a24', trim: '#f4e3b8', a: '#e0a426', b: '#1d6d7d', c: '#a82c3c' }, { cab: '#2c6fb4', trim: '#ffc928', a: '#b8261c', b: '#f0b830', c: '#1f5f9a' }, { cab: '#3f8a3a', trim: '#ffd23c', a: '#d8682a', b: '#2a7a80', c: '#e8c040' }];
  // The front points to +x. Wheels turn by themselves when the truck moves.
  const truck = (v, { load = 17, loose = false } = {}) => {
    const g = new THREE.Group(), body = new THREE.Group(), b = new geo.Batch(), c = PAINT[v], wheels = [], steel = '#2b2a2c', glass = '#02222c', add = (...a) => b.add(a[0], cat, a[1], a[2] || 0, 1, a[3]);
    add(box(3.3, 0.13, 0.62, 0.02), [-0.05, 0.4, 0], 0, steel); for (const z of [-0.5, 0.5]) add(box(1.0, 0.1, 0.3, 0.03), [0.05, 0.3, z], 0, '#4a4644');
    // Cab
    add(extrude([[0.68, 0.46], [1.0, 0.46], [1.04, 0.62], [1.18, 0.7], [1.36, 0.7], [1.5, 0.62], [1.54, 0.46], [1.68, 0.46], [1.74, 0.56], [1.76, 0.98], [1.54, 1.60], [1.44, 1.70], [0.76, 1.72], [0.68, 1.64]], 1.36, 0.035), [0, 0, 0], 0, c.cab);
    add(box(0.05, 0.50, 1.20, 0.02), [1.768, 0.985, 0], [0, 0, 0.342], '#14181a'); add(box(0.05, 0.43, 1.11, 0.015), [1.783, 1.015, 0], [0, 0, 0.342], glass); for (const z of [-0.28, 0.28]) add(box(0.02, 0.32, 0.02, 0.004), [1.822, 1.02, z], [z > 0 ? 0.7 : 0.5, 0, 0.342], '#0c0e10');
    for (const z of [-1, 1]) {
      add(extrude([[0.92, 1.04], [1.52, 1.04], [1.38, 1.5], [0.92, 1.5]], 0.03, 0.01), [0, 0, z * 0.712], 0, glass); add(box(0.92, 0.10, 0.03, 0.01), [1.22, 0.80, z * 0.72], 0, c.trim); add(box(0.92, 0.03, 0.03, 0.01), [1.22, 0.74, z * 0.72], 0, '#f4ead0'); add(box(0.11, 0.03, 0.03, 0.01), [0.86, 0.94, z * 0.73], 0, '#d8d0c0');
      add(box(0.05, 0.03, 0.2, 0.01), [1.62, 1.28, z * 0.8], 0, steel); add(box(0.05, 0.3, 0.14, 0.03), [1.62, 1.12, z * 0.92], 0, steel); add(box(0.24, 0.06, 0.2, 0.02), [1.24, 0.32, z * 0.66], 0, steel);
      b.add(ringG, cat, [1.755, 0.74, z * 0.50], [0, 0, -Math.PI / 2], 1, '#e8e4d8'); b.add(lensG, lampu, [1.765, 0.74, z * 0.50], [0, 0, -Math.PI / 2], 1, '#ffe7b0'); b.add(box(0.03, 0.07, 0.13, 0.01), lampu, [1.77, 0.57, z * 0.52], 0, 1, '#ff7a10');
      b.add(beamG, beam.material, [1.82 + 3.35, 0.44, z * 0.50], [0, 0, Math.PI / 2 - 0.09]);
    }
    for (let i = 0; i < 4; i++) add(box(0.04, 0.03, 0.66, 0.008), [1.775, 0.62 + i * 0.065, 0], 0, i % 2 ? '#d8d4c8' : steel);
    add(box(0.13, 0.19, 1.46, 0.035), [1.80, 0.30, 0], 0, c.trim); for (let i = -3; i <= 3; i++) add(box(0.012, 0.13, 0.07, 0.004), [1.868, 0.33, i * 0.19], [0.5, 0, 0], '#fff0c0'); add(box(0.02, 0.10, 0.36, 0.01), [1.872, 0.345, 0], 0, '#101418');
    add(box(0.34, 0.035, 1.40, 0.012), [1.60, 1.665, 0], [0, 0, -0.28], c.trim); b.add(plate(`topi${v}`, 1.30, 0.19), seni, [1.71, 1.56, 0], [0, Math.PI / 2, 0]); 
    for (let i = -2; i <= 2; i++) b.add(ball(0.035, 7, 5), lampu, [1.52, 1.76, i * 0.26], 0, [1.3, 0.9, 1], i % 2 ? '#ff9a20' : '#ffd070'); for (const z of [-0.12, 0.12]) { b.add(lathe([[0.02, 0], [0.025, 0.24], [0.08, 0.34], [0, 0.3]], 9), cat, [1.02, 1.80, z], [0, 0, -Math.PI / 2], 1, '#e8dcb0'); }
    // Painted wooden bed
    const X0 = -1.78, X1 = 0.60, L = X1 - X0, M = (X0 + X1) / 2; add(box(L, 0.09, 1.46, 0.02), [M, 0.60, 0], 0, '#6a4426');
    for (const z of [-1, 1]) {
      [c.a, c.b, c.a].forEach((t, i) => add(box(L, 0.215, 0.05, 0.014), [M, 0.68 + i * 0.235, z * 0.735], 0, t)); add(box(L + 0.06, 0.07, 0.10, 0.02), [M, 1.385, z * 0.735], 0, c.c); add(box(L + 0.04, 0.05, 0.08, 0.015), [M, 0.60, z * 0.745], 0, '#fff0c8');
      for (let i = 0; i < 4; i++) add(box(0.075, 0.80, 0.055, 0.015), [X0 + 0.06 + (i * (L - 0.12)) / 3, 0.62, z * 0.775], 0, c.c); for (let i = 0; i < 3; i++) b.add(plate(`sisi${(v + i) % 2}`, 0.58, 0.47), seni, [X0 + 0.06 + ((i + 0.5) * (L - 0.12)) / 3, 1.03, z * 0.768], z > 0 ? 0 : Math.PI);
      for (let i = 0; i < 2; i++) b.add(ball(0.03, 6, 4), lampu, [X0 + 0.45 + i * 1.5, 0.60, z * 0.80], 0, 1, '#ff8a18');
    }
    add(box(0.07, 1.06, 1.52, 0.02), [X1, 0.62, 0], 0, c.b); add(box(0.10, 0.08, 1.58, 0.02), [X1, 1.66, 0], 0, c.c); add(box(0.07, 0.72, 1.46, 0.02), [X0, 0.64, 0], 0, c.b); b.add(plate(`bak${v}`, 1.46, 0.70), seni, [X0 - 0.045, 1.0, 0], [0, -Math.PI / 2, 0]);
    add(box(0.08, 0.12, 1.4, 0.02), [X0 - 0.02, 0.40, 0], 0, steel); for (const z of [-1, 1]) { b.add(box(0.03, 0.09, 0.2, 0.01), lampu, [X0 - 0.07, 0.42, z * 0.54], 0, 1, '#e8180c'); add(box(0.02, 0.34, 0.36, 0.008), [X0 + 0.12, 0.10, z * 0.5], [0, 0, -0.06], '#15161a'); b.add(plate('karet', 0.32, 0.1), seni, [X0 + 0.105, 0.26, z * 0.5], [0, -Math.PI / 2, 0.0]); add(extrude([[-1.36, 0.42], [-1.28, 0.62], [-0.78, 0.62], [-0.70, 0.42], [-0.76, 0.42], [-0.82, 0.57], [-1.24, 0.57], [-1.30, 0.42]], 0.4, 0.008), [0, 0, z * 0.54], 0, '#8a8478'); }
    if (load) { b.add(box(L - 0.12, 0.5, 1.36, 0.1), cat, [M, 0.72, 0], 0, 1, '#2a0c06'); for (let i = 0; i < load; i++) { const lay = i < load * 0.62 ? 0 : 1, n = lay ? load - Math.ceil(load * 0.62) : Math.ceil(load * 0.62), j = lay ? i - Math.ceil(load * 0.62) : i, cols = lay ? 4 : 5, rows = Math.max(1, Math.ceil(n / cols)); b.add(tandanD, cat, [lerp(X0 + (lay ? 0.5 : 0.28), X1 - (lay ? 0.5 : 0.28), (j % cols) / (cols - 1)), (lay ? 1.52 : 1.27) + rand() * 0.07, rows > 1 ? lerp(lay ? -0.3 : -0.5, lay ? 0.3 : 0.5, Math.floor(j / cols) / (rows - 1)) : 0], [rand() * 6, rand() * 6, rand() * 6], 0.235 + rand() * 0.05, pick(['#ffffff', '#ffd8c8', '#d8b0a0'])); } } else { b.add(box(L - 0.14, 0.05, 1.34, 0.01), alat, [M, 0.69, 0], 0, 1, '#a87a4a'); for (let i = 0; i < 6; i++) b.add(torus(0.17, 0.05, 12, 5), alat, [M + (i % 3 - 1) * 0.75, 0.76, i < 3 ? -0.5 : 0.5], 0, 1, '#2a2624'); }
    b.build(body); g.add(body); if (loose) { const q = new geo.Batch(), n = new THREE.Group(); n.position.y = 0.7; for (let i = 0; i < 22; i++) q.add(tandanD, buahM, [lerp(X0 + 0.28, X1 - 0.28, (i % 6) / 5) , 0.55 + (i > 11 ? 0.26 : 0) + rand() * 0.08, i % 2 ? 0.34 - (i > 11) * 0.12 : -0.34 + (i > 11) * 0.12], [rand() * 6, rand() * 6, rand() * 6], 0.27); q.build(n); body.add(n); g.userData.load = n; } quiet(body); body.children.forEach((m) => { if (m.material === beam.material) m.renderOrder = 935; });
    for (const [x, z, w] of [[1.27, 0.56, 0.22], [-1.03, 0.52, 0.38]]) { const q = new geo.Batch(), n = new THREE.Group(); wheel(q, -z, w, c.trim); wheel(q, z, w, c.trim); q.add(cyl(0.05, 0.05, 1, 6), cat, [0, 0, -0.5], [Math.PI / 2, 0, 0], 1, steel); q.build(n); n.position.set(x, 0.3, 0); n.children.forEach((m) => { m.castShadow = false; }); body.add(n); wheels.push(n); }
    g.userData = { ...g.userData, body, wheels };
    return g;
  };
  // Distance that a node moved since the last frame. Jumps do not count.
  const travel = () => { let p = null; return (x, y, z) => { const d = p ? Math.hypot(x - p[0], y - p[1], z - p[2]) : 0; p = [x, y, z]; return d > 1.5 ? 0 : d; }; };
  const drive = (g) => { const go = travel(); let bob = 0; return (dt, t, st, o) => { const d = go(o.x, o.y, o.z); g.userData.wheels.forEach((w) => { w.rotation.z -= d / 0.3; }); bob += d; g.userData.body.position.y = Math.sin(bob * 2.3) * 0.022; g.userData.body.rotation.x = Math.sin(bob * 1.4) * 0.022; return d; }; };
  const orang = (b, m, shirt, o = {}) => { // plantation worker with a cone hat
    const a = (g, p, q, t, s = 1) => b.add(g, alat, m.clone().multiply(geo.matrix(p, q, s)), 0, 1, t);
    if (!o.sit) for (const s of [-0.07, 0.07]) { a(cyl(0.06, 0.055, 0.42, 7), [0, 0.06, s], 0, '#34405a'); a(box(0.2, 0.09, 0.1, 0.03), [0.03, 0, s], 0, '#1c1a18'); }
    a(lathe([[0.1, 0], [0.13, 0.1], [0.15, 0.3], [0.1, 0.42], [0, 0.45]], 10), [0, 0.44, 0], 0, shirt); a(ball(0.1, 10, 8), [0.01, 0.99, 0], 0, '#8a5a3a'); a(lathe([[0.27, 0], [0.265, 0.02], [0, 0.19]], 14), [0, 1.03, 0], [0, 0, 0.08], '#d8b468');
    for (const s of [-1, 1]) a(tube([[0, 0.8, s * 0.13], [0.09, 0.66, s * 0.2], o.sit ? [0.32, 0.66, s * 0.17] : [0.12, 0.5, s * 0.21]], 0.038, 5, 5), [0, 0, 0], 0, shirt);
  };
  const motor = (b, m0, rider = true) => {
    const a = (g, mt, p, q = 0, t = '#fff', s = 1) => b.add(g, mt, m0.clone().multiply(geo.matrix(p, q, s)), 0, 1, t);
    for (const x of [-0.48, 0.5]) { a(torus(0.19, 0.045, 18, 6), alat, [x, 0.23, 0], [Math.PI / 2, 0, 0], '#1a1816'); a(cyl(0.05, 0.05, 0.1, 8), alat, [x, 0.23, -0.05], [Math.PI / 2, 0, 0], '#c8c4b8'); for (let i = 0; i < 6; i++) a(cyl(0.008, 0.008, 0.36, 4), alat, [x - Math.sin(i * 0.52) * 0.18, 0.23 - Math.cos(i * 0.52) * 0.18, 0], [0, 0, -i * 0.52], '#d8d4c8'); }
    a(tube([[-0.45, 0.3, 0], [-0.1, 0.38, 0], [0.24, 0.56, 0], [0.34, 0.62, 0]], 0.05, 8, 6), alat, [0, 0, 0], 0, '#c8281c'); a(tube([[0.5, 0.23, 0], [0.4, 0.5, 0], [0.32, 0.78, 0]], 0.03, 6, 5), alat, [0, 0, 0], 0, '#d8d4c8'); a(box(0.3, 0.2, 0.2, 0.05), alat, [0, 0.2, 0], 0, '#4a4644'); a(box(0.34, 0.15, 0.17, 0.06), alat, [0.16, 0.48, 0], [0, 0, 0.2], '#c8281c'); a(box(0.52, 0.09, 0.2, 0.04), alat, [-0.22, 0.56, 0], 0, '#1c1a18'); a(cyl(0.018, 0.018, 0.5, 6), alat, [0.3, 0.8, -0.25], [Math.PI / 2, 0, 0], '#28241f');
    a(lensG, lampu, [0.42, 0.66, 0], [0, 0, -Math.PI / 2], '#ffe7b0', 0.8); a(box(0.24, 0.03, 0.09, 0.01), alat, [0.5, 0.43, 0], [0, 0, -0.1], '#c8281c');
    for (const s of [-1, 1]) { a(lathe([[0.14, 0], [0.2, 0.3], [0.215, 0.31], [0.19, 0.33], [0.15, 0.25], [0, 0.2]], 12, 0.4), alat, [-0.36, 0.3, s * 0.27], 0, '#b08a4a'); for (const y of [0.08, 0.17, 0.26]) a(torus(0.155 + y * 0.17, 0.012, 14, 4), alat, [-0.36, 0.3 + y, s * 0.27], 0, '#7a5a2a'); a(tandanB, alat, [-0.36, 0.64, s * 0.27], [s, 1, 0], '#fff', 0.17); }
    if (rider) { orang(b, m0.clone().multiply(geo.matrix([-0.16, 0.16, 0])), '#2a7a8a', { sit: true }); for (const s of [-1, 1]) a(tube([[-0.12, 0.62, s * 0.08], [0.14, 0.6, s * 0.14], [0.12, 0.3, s * 0.13]], 0.05, 6, 6), alat, [0, 0, 0], 0, '#34405a'); }
  };

  // ---------- Course style ----------
  const jemput = [];
  const style = {
    floor: (surf, f) => (f.kind === 'lumpur' ? lumpurM(f) : f.kind === 'papan' ? papanM(f) : surf === 'grass' ? rumput : f.kind === 'lereng' ? licin : tanah),
    colors: { cup: '#ffe08a', flag: '#ffd21e', coin: '#ffcf30', danger: '#ff5a1e' },
    // Plank roads: beams, loose plank ends, and posts in the water
    under(b, f) {
      if (f.kind === 'lumpur') { // soft rim that the wheels pushed up
        const [x, z, r] = f.round, n = 40, pos = [], P = (i, j) => { const a = (i / n) * TAU, w = Math.sin(a * 3 + x) * 0.05 + Math.sin(a * 7 + z) * 0.035 + Math.sin(a * 13 + x * 2) * 0.02, q = r * ([0.80, 0.88, 0.97, 1.07, 1.17][j] + w), h = [-0.01, 0.045, 0.062, 0.03, -0.012][j] * (j % 4 ? 1 + Math.sin(a * 5 + z * 3) * 0.45 + Math.sin(a * 11 + x) * 0.25 : 1); return [x + Math.cos(a) * q, f.y + h, z + Math.sin(a) * q]; };
        for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1); pos.push(...A, ...B, ...C, ...A, ...C, ...D); } b.add(geo.boxUV(geo.flat(geo.fromTris(pos), 1.5), 0.5), gumpal); return;
      }
      if (f.kind === 'lereng') { // the parts of a bend do not meet exactly, so a short skirt closes the gaps
        const pos = [], uv = [], h = (p) => f.y + f.sx * (p[0] - f.ox) + f.sz * (p[1] - f.oz); f.poly.forEach((p, i) => { const q = f.poly[(i + 1) % f.poly.length], a = h(p), c = h(q); for (const [r, y] of [[p, a], [q, c], [q, c - 0.12], [p, a], [q, c - 0.12], [p, a - 0.12]]) { pos.push(r[0], y, r[1]); uv.push(r[0] * 0.25, r[1] * 0.25); } });
        const g = geo.fromTris(pos, uv), n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); b.add(g, licin); return;
      }
      if (f.kind !== 'papan') return;
      const [p0, p1, p2, p3] = f.poly, a = [(p0[0] + p3[0]) / 2, (p0[1] + p3[1]) / 2], c = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, w = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]), yaw = -Math.atan2(uz, ux), Y = (d) => f.y + f.sx * (a[0] + ux * d - f.ox) + f.sz * (a[1] + uz * d - f.oz), pitch = Math.atan2(Y(l) - Y(0), l);
      for (let d = 0.17; d < l; d += 0.34) { const e = (rand() - 0.5) * 0.12; b.add(box(0.315, 0.075, w + 0.12 + rand() * 0.12, 0.014), kayuM, [a[0] + ux * d - uz * e, Y(d) - 0.082, a[1] + uz * d + ux * e], [0, yaw + (rand() - 0.5) * 0.02, pitch], 1, pick(['#ffffff', '#d8c8b8', '#b8a898'])); }
      for (const s of [-1, 1]) log(b, [a[0] - uz * s * 0.42, Y(0) - 0.2, a[1] + ux * s * 0.42], [c[0] - uz * s * 0.42, Y(l) - 0.2, c[1] + ux * s * 0.42], 0.75);
      for (let d = 1; d < l; d += 2.2) for (const s of [-1, 1]) { const x = a[0] + ux * d - uz * s * 0.6, z = a[1] + uz * d + ux * s * 0.6; bar(b, batang, [x + (rand() - 0.5) * 0.1, -1.7, z], [x, Y(d) + 0.16 + rand() * 0.14, z], 0.075, '#8a6a4c', 8); if (s > 0) bar(b, batang, [x, Y(d) - 0.45, z], [x + uz * 1.2, Y(d) - 0.3, z - ux * 1.2], 0.05, '#7a5c40', 6); }
    },
    // Logs of old palms lie along the road.
    rail(b, s, len) {
      if (len < 0.06) return;
      const y = 0.13; log(b, [s.ax, s.ya + y, s.az], [s.bx, s.yb + y, s.bz], 1 + rand() * 0.1);
      if (len > 1) for (let i = 0, n = Math.round(len / 1.9); i <= n; i++) { const t = sat((i + 0.02) / (n + 0.04)), x = s.ax + (s.bx - s.ax) * t, z = s.az + (s.bz - s.az) * t, yy = s.ya + (s.yb - s.ya) * t; bar(b, alat, [x, yy - 0.3, z], [x + (rand() - 0.5) * 0.05, yy + 0.42 + rand() * 0.07, z + (rand() - 0.5) * 0.05], 0.05, pick(BAMBU), 7); b.add(torus(0.062, 0.018, 9, 4), alat, [x, yy + 0.30, z], 0, 1, '#4a3826'); }
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az];
      if (kind === 'drum') { drum(b, p, s.r / 0.38, pick(['#1f6f92', '#c8641c', '#2a7a4a'])); return null; }
      if (kind === 'ban') for (let i = 0; i < 3; i++) { const o = [p[0] + (i % 2) * 0.03, p[1] + 0.15 + i * 0.27, p[2] - (i % 2) * 0.02]; b.add(torus(s.r - 0.15, 0.15, 24, 9), alat, o, i, [1, 0.95, 1], ['#23211f', '#f4efe2', '#23211f'][i]); b.add(torus(s.r - 0.155, 0.105, 24, 6), alat, [o[0], o[1] + 0.066, o[2]], i, [1, 0.8, 1], ['#ffc21c', '#23211f', '#ffc21c'][i]); for (let j = 0; j < 14; j++) { const a = (j / 14) * TAU; b.add(box(0.05, 0.16, 0.07, 0.01), alat, [o[0] + Math.cos(a) * (s.r - 0.015), o[1] - 0.08, o[2] + Math.sin(a) * (s.r - 0.015)], -a, 1, i === 1 ? '#d8d0bc' : '#35312d'); } }
      return null;
    },
    wall(kind, s, len, b) {
      const at = (t, y) => [s.ax + (s.bx - s.ax) * t, s.ya + (s.yb - s.ya) * t + y, s.az + (s.bz - s.az) * t];
      if (kind === 'sekat') { for (const y of [0.12, 0.34]) bambu(b, at(0, y), at(1, y), 0.075); for (const t of [0.02, 0.35, 0.68, 0.99]) { const q = at(t, -0.2), e = at(t, 0.62); bar(b, alat, q, e, 0.1, '#e8e0cc', 9); b.add(ball(0.13, 10, 7), alat, e, 0, [1, 0.8, 1], ['#ff8a1e', '#ffc81e', '#ffc81e', '#4fd0e8'][Math.min(3, Math.round((s.ax + 3.6) / 2.4))]); } }
      if (kind === 'gerbang') { for (const y of [0.2, 0.62]) bambu(b, at(0, y), at(1, y), 0.06); for (let i = 0; i <= 6; i++) bambu(b, at(i / 6, -0.1), at(i / 6, 0.85 + (i % 2) * 0.06), 0.05); b.add(plate('awas', 1.1, 0.31), seni, [s.ax - 0.12, s.ya + 0.46, (s.az + s.bz) / 2], [0, -Math.PI / 2, 0]); b.add(plate('awas', 1.1, 0.31), seni, [s.ax + 0.12, s.ya + 0.46, (s.az + s.bz) / 2], [0, Math.PI / 2, 0]); }
      return null;
    },
    mover(m) {
      if (m.kind === 'motor') { const g = new THREE.Group(), b = new geo.Batch(); motor(b, new THREE.Matrix4()); b.build(g); quiet(g); const go = travel(); let q = 0; g.userData.update = (dt, t, st, o) => { q += go(o.x, o.y, o.z); g.position.y = Math.abs(Math.sin(q * 3)) * 0.03; g.rotation.x = 0.12; }; return g; }
      if (!m.rem) { const g = truck(m.cat); g.userData.update = drive(g); return g; }
      // The truck without brakes: it shakes one round before, tips over the hill, and ends as a wreck.
      const g = truck(m.cat, { load: 0, loose: true }), roll = drive(g), B = g.userData.body; let y0 = null, tip = 0, T = 0, wreck = 0;
      g.userData.update = (dt, t, st, o) => {
        T += dt; const d = roll(dt, t, st, o), f = st.flags.blong, on = f !== undefined, age = on ? t - f : 0, near = !on && st.round === 2; if (y0 !== null && d > 0.01) tip += (Math.asin(Math.max(-1, Math.min(1, (o.y - y0) / d))) - tip) * Math.min(1, dt * 9); y0 = o.y; if (!on) tip *= 0.9;
        wreck += ((age > 3.1 ? 1 : 0) - wreck) * Math.min(1, dt * 7); if (!on) wreck = 0; B.rotation.z = tip - wreck * 0.05; B.rotation.x += wreck * 0.13 + (on && age < 3.4 ? Math.sin(T * 17) * 0.03 : 0); B.position.x = near ? Math.sin(T * 2.6) * 0.16 + Math.sin(T * 21) * 0.02 : 0; B.position.y += near ? Math.abs(Math.sin(T * 9)) * 0.03 : -wreck * 0.05;
        g.userData.load.scale.set(1, on ? lerp(1, 0.12, step(2.3, 3.4, age)) : 1, 1);
      };
      return g;
    },
    carry(c) { const pool = [0, 1, 2].map((i) => { const g = truck(4, { load: 0 }); g.rotation.y = -Math.PI / 2; g.position.set(c.at[0], 0, 24); g.visible = !i; return { g, roll: drive(g), t: -1 }; }), out = new THREE.Group(); pool.forEach((p) => out.add(p.g)); jemput.push({ c, pool }); return out; }
  };
  const drum = (b, [x, y, z], s = 1, tint = '#1f6f92') => { b.add(lathe([[0, 0], [0.36, 0], [0.37, 0.03], [0.35, 0.05], [0.35, 0.3], [0.375, 0.33], [0.35, 0.36], [0.35, 0.62], [0.375, 0.65], [0.35, 0.68], [0.35, 0.93], [0.37, 0.95], [0.36, 0.98], [0.33, 0.96], [0, 0.94]].map((p) => [p[0] * s, p[1] * s]), 20, 0.5), alat, [x, y, z], rand() * 6, 1, tint); b.add(cyl(0.05, 0.05, 0.03, 8), alat, [x + 0.18 * s, y + 0.93 * s, z], 0, s, '#c8c0a8'); };
  // ---------- Ground, banks, and plants ----------
  const inside = (p, x, z) => p.every((a, i) => { const b = p[(i + 1) % p.length]; return (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) >= -0.01; });
  const near = (ax, az, bx, bz, x, z) => { const ex = bx - ax, ez = bz - az, t = sat(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)); return [Math.hypot(x - ax - ex * t, z - az - ez * t), t]; };
  // land(x, z): height far from the course. roads: [{ p: [[x, z, y], ...], w }]. The ditch follows the edge of the course.
  const site = (C, land, roads = []) => {
    const E = C.edges.map((e) => [e.a[0], e.a[2], e.b[0], e.b[2]]), F = C.floors.map((f) => f.poly);
    const dist = (x, z) => { for (const p of F) if (inside(p, x, z)) return 0; let d = 99; for (const e of E) d = Math.min(d, near(...e, x, z)[0]); return d; };
    const road = (x, z) => { let best = [99, 0]; for (const r of roads) for (let i = 1; i < r.p.length; i++) { const a = r.p[i - 1], b = r.p[i], [d, t] = near(a[0], a[1], b[0], b[1], x, z), q = d - r.w; if (q < best[0]) best = [q, lerp(a[2] || 0, b[2] || 0, t)]; } return best; };
    const H = (x, z) => {
      const d = dist(x, z), base = land(x, z), n = Math.sin(x * 0.7 + z * 0.31) * Math.sin(z * 0.53 - x * 0.2) * 0.17 + Math.sin(x * 1.9 + 2) * Math.sin(z * 1.7) * 0.06, h = lerp(base - 1.75, base + n, step(1.25, 2.9, d + n * 1.5)), [rd, ry] = road(x, z);
      return lerp(h, ry - 0.03, step(1.1, 0.1, rd));
    };
    return { H, dist, road };
  };
  const terrain = (g, S, [x0, z0, x1, z1] = [-34, -14, 34, 60], c = 0.95) => {
    const nx = Math.round((x1 - x0) / c), nz = Math.round((z1 - z0) / c), m = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(-Math.PI / 2); m.translate((x0 + x1) / 2, 0, (z0 + z1) / 2); const p = m.attributes.position, uv = m.attributes.uv, ro = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, S.H(x, z)); uv.setXY(i, x * 0.25, z * 0.25); ro[i] = step(1.3, 0.2, S.road(x, z)[0]); }
    m.setAttribute('aRoad', new THREE.BufferAttribute(ro, 1));
    m.computeVertexNormals(); const q = new THREE.Mesh(m, lahan); q.receiveShadow = true; g.add(q);
  };
  // Clay banks below the edges of the course. Neighbors share their corner points.
  const banks = (g, C) => {
    const list = C.edges.filter((e) => e.f.kind !== 'papan' && !e.f.when && Math.hypot(e.b[0] - e.a[0], e.b[2] - e.a[2]) > 0.15);
    // The game gives no edge where planks touch the ground, but the bank goes on below them.
    const deck = C.floors.filter((f) => f.kind === 'papan'), solid = C.floors.filter((f) => f.kind !== 'papan');
    for (const f of solid) f.poly.forEach((a, i) => {
      const c = f.poly[(i + 1) % f.poly.length], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz), nx = dz / len, nz = -dx / len, n = Math.ceil(len / 0.1), at = (t) => [a[0] + dx * t, a[1] + dz * t]; let from = -1;
      for (let j = 0; j <= n; j++) { const [x, z] = at((j + 0.5) / n), on = j < n && deck.some((d) => inside(d.poly, x + nx * 0.08, z + nz * 0.08)) && !solid.some((d) => d !== f && inside(d.poly, x + nx * 0.08, z + nz * 0.08)); if (on && from < 0) from = j; if (!on && from >= 0) { const p = at(from / n), q = at(j / n); list.push({ a: [p[0], C.height(f, ...p), p[1]], b: [q[0], C.height(f, ...q), q[1]], nx, nz, f, low: 0.12 }); from = -1; } }
    });
    const key = (p) => `${Math.round(p[0] * 20)},${Math.round(p[2] * 20)}`, sum = new Map(), pos = [], put = [];
    for (const e of list) for (const p of [e.a, e.b]) { const q = sum.get(key(p)) || [0, 0]; q[0] += e.nx; q[1] += e.nz; sum.set(key(p), q); }
    const miter = (p, e) => { const q = sum.get(key(p)), l = Math.hypot(...q) || 1, a = [q[0] / l, q[1] / l], d = Math.max(0.45, a[0] * e.nx + a[1] * e.nz); return [a[0] / d, a[1] / d]; };
    const ROW = [[-0.03, 0.005], [0.27, 0.0], [0.40, -0.10], [0.50, -0.42], [0.68, -0.85], [1.05, -1.6]];
    for (const e of list) {
      const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], dz = e.b[2] - e.a[2], len = Math.hypot(dx, dz), n = Math.max(1, Math.round(len / 0.45)), A = miter(e.a, e), B = miter(e.b, e), rows = [];
      for (let i = 0; i <= n; i++) { const t = i / n, N = i === 0 ? A : i === n ? B : [e.nx, e.nz], x = e.a[0] + dx * t, y = e.a[1] + dy * t, z = e.a[2] + dz * t; rows.push(ROW.map(([o, h], j) => { const w = j > 1 ? (Math.sin(x * 3.1 + z * 2.3 + j * 1.7) + Math.sin(x * 1.3 - z * 4.1 + j)) * 0.07 : 0; return [x + N[0] * (o + w), y + h + (j > 1 ? w * 0.7 : 0) - (e.low || 0), z + N[1] * (o + w)]; })); if (len > 0.3 && !e.low) put.push([x + N[0] * 0.42, y - 0.12, z + N[1] * 0.42, e]); }
      for (let i = 0; i < n; i++) for (let j = 0; j < ROW.length - 1; j++) { const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1]; pos.push(...a, ...b, ...c, ...a, ...c, ...d); }
    }
    const m = geo.flat(geo.boxUV(geo.fromTris(pos), 0.35), 0.9), q = new THREE.Mesh(m, tebing); q.receiveShadow = true; q.castShadow = true; g.add(q);
    return put;
  };
  // Tire tracks that lie on the ground: paths [[x, z], ...], y(x, z)
  const banM = mat({ final: CALM, color: '#ffffff', vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, solid: true, envMapIntensity: 0.9, vpars: 'varying vec2 vT; varying vec3 vK;', pars: `varying vec2 vT; varying vec3 vK; ${MIRROR}`, vert: 'vT = uv; vK = color.rgb;',
    surf: `float u = vT.x, c1 = abs(abs(u) - 0.62), gv = smoothstep(0.21, 0.15, c1), rg = smoothstep(0.15, 0.21, c1) * smoothstep(0.34, 0.24, c1), tr = smoothstep(0.18, 0.34, abs(fract(vT.y * 5.0 + c1 * 3.0) - 0.5)), wr = smoothstep(0.30, 0.55, nz(vWp.xz * 0.12 + 0.7).b);
      vec3 L = normalize(vec3(vK.x * 2.0 - 1.0, 0.0, vK.z * 2.0 - 1.0)); float sl = (gv * tr * 0.35 + rg * 0.6) * sign(u) * sign(abs(u) - 0.62); normal = normalize(normal + (viewMatrix * vec4(L * sl * 0.35, 0.0)).xyz); vec3 V = normalize(cameraPosition - vWp), wv = normalize(vec3(L.x * sl * 0.2, 1.0, L.z * sl * 0.2));
      diffuseColor.rgb = mix(vec3(0.150, 0.048, 0.021), vec3(0.27, 0.095, 0.042), rg); roughnessFactor = mix(0.5, 0.7, rg); float pl = smoothstep(0.19, 0.12, c1) * smoothstep(0.57, 0.60, nz(vWp.xz * 0.09 + 0.3).r); normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, pl)); wv = vec3(0.0, 1.0, 0.0); totalEmissiveRadiance += mirror(vWp, wv, 0.8) * pl * (0.22 + 0.7 * pow(1.0 - sat(dot(V, wv)), 3.0)) * uDark.x; diffuseColor.a = (gv * (0.60 + 0.16 * tr) + rg * 0.5) * wr * smoothstep(0.0, 1.2, vT.y);` });
  const tracks = (g, list, y) => {
    const S = Soup();
    for (const pts of list) {
      const cu = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1]))), l = cu.getLength(), n = Math.round(l / 0.35), rows = [];
      for (let i = 0; i <= n; i++) { const p = cu.getPointAt(i / n), t = cu.getTangentAt(i / n), sx = -t.z, sz = t.x, col = [sx * 0.5 + 0.5, 0.5, sz * 0.5 + 0.5]; rows.push([-1, 0, 1].map((u) => { const x = p.x + sx * u * 0.84, z = p.z + sz * u * 0.84; return { p: [x, y(x, z) + 0.016, z], u: [u, (i / n) * l], c: col }; })); }
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1]; for (const T of [[a, c, b], [a, d, c]]) S.tri(T.map((q) => q.p), [0, 1, 0], T.map((q) => q.u), T.map((q) => q.c)); }
    }
    const m = new THREE.Mesh(S.make(), banM); m.receiveShadow = true; m.material.side = THREE.DoubleSide; g.add(m);
  };
  const water = (g, x0, z0, x1, z1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), parit); m.position.set((x0 + x1) / 2, WY, (z0 + z1) / 2); g.add(m); };

  // Palms. Each list entry: [x, y, z, size, kind]. kind: 'muda' (short trunk), 'tua' (tall), 'jauh' (far)
  const palms = (g, list, { cast = true, ferns = [] } = {}) => { // ferns: more plants for the same draw call
    const sets = new Map(), put = (geom, m, p, r, s, c, sh = cast) => { const key = geom.uuid + sh; if (!sets.has(key)) sets.set(key, { geom, m, a: [], sh }); sets.get(key).a.push([p, r, s, c]); };
    for (const [x, y, z, s, kind, lod = 0] of list) {
      const r = rand() * TAU, lean = [(rand() - 0.5) * 0.06, r, (rand() - 0.5) * 0.06], tone = pick(['#ffffff', '#e8f0d0', '#fff2c8', '#d8e8d8']), h = kind === 'muda' ? 1.6 : 5;
      if (kind === 'jauh') { put(trunkFar, gelondong, [x, y, z], r, [s, s * 1.1, s], '#c89a74', false); put(crownFar, daun, [x, y + 5.4 * s, z], r, s * 1.12, tone, false); continue; }
      put(kind === 'muda' ? trunkShort : lod ? trunkMid : trunkTall, batang, [x, y, z], lean, s, '#ffffff', cast && kind !== 'muda' && !lod);
      put(lod ? crownMid : crownNear, daun, [x, y + (h - 0.05) * s, z], lean, s, tone, cast && !lod);
      for (let i = 0; i < (lod ? 2 : 3); i++) { const a = r + i * 1.7, q = (kind === 'muda' ? 0.42 : 0.33) * s; put(tandanC, buahM, [x + Math.cos(a) * q, y + (h - 0.18) * s, z + Math.sin(a) * q], [rand(), a, 0.5], 0.27 * s, pick(['#ffffff', '#ffe0c0', '#b08070']), false); }
      if (kind !== 'muda' && !lod) for (let i = 0; i < 2; i++) { const a = rand() * TAU, hh = (0.8 + rand() * 3) * s; put(pakis, daun, [x + Math.cos(a) * 0.27, y + hh, z + Math.sin(a) * 0.27], [Math.sin(a) * 0.7, rand() * 6, -Math.cos(a) * 0.7], 0.42 + rand() * 0.25, '#e8ffc8', false); }
    }
    for (const f of ferns) put(pakis, daun, f[0], f[1], f[2], f[3], false);
    for (const { geom, m, a, sh } of sets.values()) geo.scatter(g, geom, m, a, { cast: sh, receive: sh });
  };
  // Plantation rows around the course
  const rows = (S, C, { x = 30, z = [-10, 46], keep = () => true, step: q = 5.6, min = 3.4 } = {}) => {
    const out = [];
    for (let i = -Math.ceil(x / q); i <= x / q; i++) for (let zz = z[0] + (i & 1) * q * 0.45; zz < z[1]; zz += q * 0.9) {
      const px = i * q + (rand() - 0.5) * 0.5, pz = zz + (rand() - 0.5) * 0.5, d = S.dist(px, pz); if (d < min || (pz < -3 && Math.abs(px) < 9) || S.road(px, pz)[0] < 1.3 || !keep(px, pz)) continue;
      const small = d < 5.2, far = d > 13 || pz > 38; out.push([px, S.H(px, pz) - 0.1, pz, small ? 0.62 + rand() * 0.14 : 0.92 + rand() * 0.2, small ? 'muda' : rand() < 0.35 ? 'muda' : 'tua', d > 7.5 || pz > 30 ? 1 : 0]); if (far) out[out.length - 1][4] = 'jauh';
    }
    return out;
  };
  // Grass on the banks, ferns, and small plants
  const greens = (g, S, edge, n = 300) => {
    const b = new geo.Batch(); grass(b, ilalang, n, (r) => { const [x, y, z, e] = edge[Math.floor(r() * edge.length)], o = r() * 0.35; return [x + e.nx * o, y - o * 0.8 - 0.05, z + e.nz * o]; }, 3, 0.36); grass(b, ilalang, n, (r) => { const x = (r() - 0.5) * 34, z = r() * 44 - 5, d = S.dist(x, z); return d < 1.9 || d > 9 || S.road(x, z)[0] < 0.4 ? null : [x, S.H(x, z) - 0.04, z]; }, 5, 0.62); b.build(g, { cast: false });
  };
  const ferns = (S) => { const f = []; for (let i = 0; i < 700 && f.length < 42; i++) { const x = (rand() - 0.5) * 32, z = rand() * 42 - 4, d = S.dist(x, z); if (d > 1.55 && d < 6 && S.road(x, z)[0] > 0.5) f.push([[x, S.H(x, z), z], rand() * 6, 0.8 + rand() * 1.0, pick(['#ffffff', '#e8ffd0', '#d8f0c0'])]); } return f; };
  const shafts = (g, list) => { const s = fx.shaft('#ffc878', { r0: 0.5, r1: 1.5, h: 17, bright: 0.15, dust: 1.6, tail: 0.6, far: 16 }), G2 = s.geometry.toNonIndexed(), b = new geo.Batch(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...SUN).normalize()); for (const [x, y, z, w = 1] of list) b.add(G2, s.material, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, 1, w))); b.build(g).forEach((m) => { m.renderOrder = 934; m.frustumCulled = false; }); };
  // Steam and smoke: [x, y, z, size, height, drift x]
  const steam = (list, { light = '#fff0d8', dark = '#a88a80', alpha = 0.6, per = 9, speed = 0.1, on } = {}) => {
    const n = list.length * per, gg = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); gg.index = q.index; for (const key of ['position', 'uv', 'normal']) gg.setAttribute(key, q.attributes[key]);
    gg.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(Array.from({ length: n }, (_, i) => list[Math.floor(i / per)].slice(0, 4)).flat()), 4)); gg.setAttribute('aQ', new THREE.InstancedBufferAttribute(Float32Array.from(Array.from({ length: n }, (_, i) => [(i % per) / per, list[Math.floor(i / per)][4], list[Math.floor(i / per)][5] || 0, rand()]).flat()), 4)); gg.instanceCount = n;
    const m = new THREE.Mesh(gg, fxMat({ uniforms: { uA: { value: new THREE.Color(light) }, uB: { value: new THREE.Color(dark) }, uOn: on || { value: 1 } }, vpars: 'attribute vec4 aP, aQ; varying vec3 vR;', pars: 'uniform vec3 uA, uB; uniform float uOn; varying vec3 vR;',
      vert: `float u = fract(aQ.x + uT * ${speed.toFixed(3)}); vR = vec3(u, aQ.w, aQ.w * 7.0); vec3 c = (M * vec4(aP.xyz, 1.0)).xyz + vec3(aQ.z * u * u + sin(u * 5.0 + aQ.w * 9.0) * aP.w * 0.25, aQ.y * u, cos(u * 4.0 + aQ.w * 9.0) * aP.w * 0.25); float s = aP.w * (0.5 + u * 2.2); p = c + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * s; M = mat4(1.0);`,
      frag: `vec2 q = (vUv - 0.5) * 2.0; float n = nz(vUv * 0.42 + vR.yz + vec2(0.0, -uT * 0.02)).r * 0.6 + nz(vUv * 1.1 + vR.zy).b * 0.4, d = 1.0 - length(q); alpha = smoothstep(0.05, 0.6, d + (n - 0.5) * 1.1) * ${alpha.toFixed(2)} * smoothstep(0.0, 0.12, vR.x) * pow(1.0 - vR.x, 1.4) * uOn; float l = sat(0.4 + q.y * 0.4 + (n - 0.5) * 1.8 + q.x * -0.25); col = mix(uB, uA, l) * uDark.x;` }));
    m.frustumCulled = false; m.renderOrder = 921; return m;
  };
  // Egrets stand near the water. They fly up when it gets loud: uUp is the time since the start, or -1.
  const uUp = { value: -1 };
  const bird = (() => { const q = new THREE.Group(), b = new geo.Batch(), w = '#ffffff', a = (g, p, r, s, t = w) => b.add(g, alat, p, r, s, t); a(lathe([[0, -0.24], [0.07, -0.16], [0.1, 0], [0.07, 0.14], [0, 0.22]], 9), [0, 0.42, 0], [0, 0, -1.15], 1); a(tube([[0.15, 0.50, 0], [0.25, 0.60, 0], [0.19, 0.74, 0], [0.26, 0.84, 0]], (t) => 0.036 - t * 0.012, 8, 6), [0, 0, 0], 0, 1); a(ball(0.045, 8, 6), [0.275, 0.85, 0], 0, [1.3, 0.9, 0.9]); a(lathe([[0.016, 0], [0, 0.16]], 5), [0.31, 0.85, 0], [0, 0, -1.65], 1, '#ffb020'); for (const z of [-0.035, 0.035]) a(cyl(0.01, 0.01, 0.36, 4), [-0.02, 0, z], 0, 1, '#2a2420'); b.build(q); return q.children[0].geometry; })();
  const wing = geo.fromTris([0.12, 0.44, 0, -0.16, 0.44, 0, 0.02, 0.44, 0.42, -0.16, 0.44, 0, -0.14, 0.44, 0.40, 0.02, 0.44, 0.42, 0.02, 0.44, 0.42, -0.14, 0.44, 0.40, -0.12, 0.44, 0.80, 0.12, 0.44, 0, 0.02, 0.44, -0.42, -0.16, 0.44, 0, -0.16, 0.44, 0, 0.02, 0.44, -0.42, -0.14, 0.44, -0.40, 0.02, 0.44, -0.42, -0.12, 0.44, -0.80, -0.14, 0.44, -0.40]); geo.paint(wing, () => 1);
  const FLY = 'float id = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2], go = uUp < 0.0 ? 0.0 : max(uUp - fract(id) * 0.7, 0.0), bk = go > 9.0 ? smoothstep(9.0, 10.0, go) : 1.0; if (go > 9.0) go = 0.0; ', AWAY = 'transformed *= bk; transformed += vec3(go * (1.2 + fract(id * 3.1) * 1.1), go * 0.95 + min(go, 1.0) * 0.5, sin(go * 1.3 + id) * 0.4 * min(go, 1.0));';
  const birdM = mat({ color: '#ffffff', vertexColors: true, roughness: 0.7, rim: ['#ffd9a0', 0.9, 2], uniforms: { uUp }, vpars: 'uniform float uUp;', vert: `${FLY}${AWAY}` }), wingM = mat({ color: '#ffffff', roughness: 0.7, side: THREE.DoubleSide, emissive: '#ffe0b0', emissiveIntensity: 0.25, uniforms: { uUp }, vpars: 'uniform float uUp;', vert: `${FLY} transformed.y += abs(position.z) * sin(uT * 13.0 + id) * 0.7; transformed = mix(vec3(0.0, 0.44, 0.0), transformed, step(0.001, go)); ${AWAY}` });
  const egrets = (g, S, list) => { const a = list.map(([x, z, r = rand() * 6]) => [[x, Math.max(S.H(x, z), WY - 0.12), z], r, 1.05 + rand() * 0.3]); for (const [q, m] of [[bird, birdM], [wing, wingM]]) geo.scatter(g, q, m, a, { cast: false }).frustumCulled = false; };

  // ---------- Buildings and tools ----------
  const roof = (b, x, y, z, w, d, h, tint, m = alat) => { // steep roof with a curved ridge, along x
    const n = 8, P = (i, s, k2) => { const t = i / n * 2 - 1, rise = t * t * h * 0.42; return [x + t * w / 2, y + (k2 ? h + rise : 0), z + (k2 ? 0 : s * d / 2)]; }, pos = [];
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const A = P(i, s, 0), B = P(i + 1, s, 0), C = P(i + 1, s, 1), D = P(i, s, 1); if (s > 0) pos.push(...A, ...B, ...C, ...A, ...C, ...D); else pos.push(...B, ...A, ...D, ...B, ...D, ...C); }
    b.add(geo.fromTris(pos), m, [0, 0, 0], 0, 1, tint);
  };
  const house = (b, m0, L) => { // rumah panggung
    const q = { add: (g, m, p, r, s, t) => b.add(g, m, m0.clone().multiply(p?.isMatrix4 ? p : geo.matrix(p, r, s)), 0, 1, t) }, D = THREE.DoubleSide;
    for (const x of [-1.9, 0, 1.9]) for (const z of [-1.3, 1.3]) { q.add(cyl(0.1, 0.1, 1.7, 7), alat, [x, -0.4, z], 0, 1, '#6a4a30'); q.add(box(0.4, 0.22, 0.4, 0.04), alat, [x, -0.3, z], 0, 1, '#a89a88'); }
    q.add(box(4.6, 0.14, 3.4, 0.03), alat, [0, 1.2, 0], 0, 1, '#8a6844'); q.add(box(3.6, 1.7, 2.3, 0.03), alat, [0.3, 1.34, 0.4], 0, 1, '#5fa898'); for (let i = 0; i < 9; i++) q.add(box(0.05, 1.7, 0.04, 0.01), alat, [-1.4 + i * 0.43, 1.34, -0.77], 0, 1, '#4a8a80');
    for (const x of [-0.7, 1.35]) { q.add(box(0.72, 0.8, 0.06, 0.02), alat, [x, 1.95, -0.78], 0, 1, '#f0e2c0'); q.add(box(0.56, 0.64, 0.06, 0.01), lampu, [x, 2.03, -0.80], 0, 1, '#8a5a1c'); q.add(box(0.05, 0.68, 0.05, 0.01), alat, [x, 2.0, -0.84], 0, 1, '#f0e2c0'); } q.add(box(0.7, 1.35, 0.06, 0.02), alat, [0.32, 1.36, -0.78], 0, 1, '#8a4a2a');
    for (let i = 0; i < 6; i++) q.add(box(0.9, 0.06, 0.26, 0.015), alat, [0.32, 0.12 + i * 0.2, -2.7 + i * 0.19], 0, 1, '#8a6c4c'); for (const x of [-2.2, 2.2]) for (const z of [-1.62]) q.add(cyl(0.05, 0.05, 1.9, 6), alat, [x, 1.3, z], 0, 1, '#f0e2c0'); for (let i = 0; i < 12; i++) if (Math.abs(-2.1 + i * 0.38 - 0.3) > 0.5) q.add(box(0.05, 0.5, 0.05, 0.01), alat, [-2.1 + i * 0.38, 1.34, -1.62], 0, 1, '#f0e2c0'); q.add(box(1.7, 0.06, 0.07, 0.01), alat, [-1.35, 1.84, -1.62], 0, 1, '#f0e2c0'); q.add(box(1.4, 0.06, 0.07, 0.01), alat, [1.5, 1.84, -1.62], 0, 1, '#f0e2c0');
    roof(q, 0, 3.05, -0.1, 5.4, 4.2, 1.35, '#a8583a'); q.add(extrude([[-1.9, 0], [1.9, 0], [0, 1.3]], 0.08, 0.01), alat, [-2.2, 3.02, -0.1], [0, Math.PI / 2, 0], 1, '#e0d0a8'); q.add(extrude([[-1.9, 0], [1.9, 0], [0, 1.3]], 0.08, 0.01), alat, [2.2, 3.02, -0.1], [0, Math.PI / 2, 0], 1, '#e0d0a8'); for (const s of [-1, 1]) for (const r of [-0.7, 0.7]) q.add(box(0.09, 0.9, 0.05, 0.01), alat, [s * 2.68, 4.75, -0.1], [r, 0, 0], 1, '#f0e2c0');
    if (L) { const v = new THREE.Vector3(0.32, 2.4, -1.4).applyMatrix4(m0); L.push([v.x, v.y, v.z, 5, '#ffb050', 0.4]); }
  };
  const post0 = (b, m0) => { // bamboo watch post
    const q = { add: (g, m, p, r, s, t) => b.add(g, m, m0.clone().multiply(p?.isMatrix4 ? p : geo.matrix(p, r, s)), 0, 1, t) };
    for (const x of [-0.8, 0.8]) for (const z of [-0.8, 0.8]) bambu(q, [x * 1.2, -0.5, z * 1.2], [x, 3.3, z], 0.07); for (let i = 0; i < 9; i++) q.add(cyl(0.05, 0.05, 1.9, 6), alat, [-0.95, 1.65, -0.8 + i * 0.2], [0, 0, -Math.PI / 2], 1, pick(BAMBU)); for (const y of [2.05, 2.35]) for (const s of [-0.85, 0.85]) { bambu(q, [-0.9, y, s], [0.9, y, s], 0.045); if (s > 0) bambu(q, [s, y, -0.9], [s, y, 0.9], 0.045); }
    for (let i = 0; i < 7; i++) bambu(q, [-0.86 - (1 - i / 7) * 0.7, 0.1 + i * 0.24, -0.3], [-0.86 - (1 - i / 7) * 0.7, 0.1 + i * 0.24, 0.3], 0.035); for (const z of [-0.3, 0.3]) bambu(q, [-1.62, -0.2, z], [-0.86, 1.75, z], 0.045); q.add(lathe([[1.55, 0], [1.5, 0.04], [0.8, 0.62], [0.1, 1.15], [0, 1.15]], 9, 0.4), alat, [0, 3.15, 0], 0.3, 1, '#a8905a'); for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; q.add(box(0.3, 0.02, 0.16, 0.005), alat, [Math.cos(a) * 1.5, 3.1, Math.sin(a) * 1.5], [0, -a, -0.75], 1, pick(['#8a7444', '#b89c60', '#c8ae70'])); }
    q.add(cyl(0.09, 0.09, 0.5, 9), alat, [0.55, 2.5, -0.75], 0, 1, '#7a4a26'); orang(b, m0.clone().multiply(geo.matrix([0.1, 1.72, 0], Math.PI)), '#d8682a');
  };
  const pile = (b, x, y, z, n = 9, s = 0.3) => { for (let i = 0; i < n; i++) { const r = Math.sqrt(i / n) * s * 2.6, a = i * 2.4; b.add(tandanD, buahM, [x + Math.cos(a) * r, y + s * 0.62 + Math.max(0, s * 1.5 - r) * 0.75, z + Math.sin(a) * r], [rand() * 6, rand() * 6, rand() * 6], s * (0.85 + rand() * 0.3), pick(['#ffffff', '#ffe0d0', '#c8a090'])); } };
  const barrow = (b, x, y, z, r, tint = '#2a7a5a') => { const m = geo.matrix([x, y, z], r), q = (g, mt, p, rr, t, s = 1) => b.add(g, mt, m.clone().multiply(geo.matrix(p, rr, s)), 0, 1, t); q(lathe([[0.36, 0], [0.56, 0.32], [0.6, 0.34], [0.55, 0.36], [0.34, 0.06], [0, 0.04]], 4, 0.3), alat, [0, 0.34, 0], [0, 0.785, 0], tint, [1.15, 1, 0.8]); q(torus(0.16, 0.05, 14, 6), alat, [0.62, 0.2, 0], [Math.PI / 2, 0, 0], '#1c1a18'); for (const s of [-1, 1]) { q(tube([[0.62, 0.2, s * 0.08], [0.1, 0.34, s * 0.25], [-0.9, 0.52, s * 0.3]], 0.03, 6, 5), alat, [0, 0, 0], 0, '#d8a83a'); q(cyl(0.025, 0.025, 0.36, 5), alat, [-0.35, 0, s * 0.26], 0, '#d8a83a'); } for (let i = 0; i < 5; i++) q(tandanB, buahM, [(i % 3 - 1) * 0.24, 0.72 + (i > 2 ? 0.2 : 0), (i % 2 - 0.5) * 0.24], [i, i * 2, 0], '#ffffff', 0.21); };
  const papanAwas = (b, [x, y, z], r) => { const m = geo.matrix([x, y, z], r); for (const s of [-0.55, 0.55]) b.add(cyl(0.045, 0.045, 1.5, 6), alat, m.clone().multiply(geo.matrix([s, -0.3, 0])), 0, 1, '#d8ccb0'); b.add(box(1.5, 0.48, 0.05, 0.015), alat, m.clone().multiply(geo.matrix([0, 0.82, 0])), 0, 1, '#1a1410'); b.add(plate('awas', 1.44, 0.42), seni, m.clone().multiply(geo.matrix([0, 1.06, -0.035], Math.PI))); };
  const jemuran = (b, a, c) => { const [r, pts] = rope(a, c, 0.18, 0.012); b.add(r, alat, [0, 0, 0], 0, 1, '#f0e8d0'); for (const p of [a, c]) bambu(b, [p[0], p[1] - 1.9, p[2]], [p[0], p[1] + 0.15, p[2]], 0.045); ['#c8323c', '#f0e6d0', '#2a7f9a', '#e8a828', '#7a3a86'].forEach((t, i) => { const p = pts[2 + i], h = 0.55 + (i % 3) * 0.2; b.add(box(0.36, h, 0.02, 0.005), alat, [p[0], p[1] - h, p[2]], [0.06, -Math.atan2(c[2] - a[2], c[0] - a[0]), 0], 1, t); }); };
  // Log bridge for trucks across the ditch
  const jembatan = (b, a, c) => { const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l; for (const s of [-0.68, -0.42, 0.42, 0.68]) log(b, [a[0] - uz * s, -0.17, a[1] + ux * s], [c[0] - uz * s, -0.17, c[1] + ux * s], 0.88); for (let d = 0.5; d < l; d += 1.5) { const x = a[0] + ux * d, z = a[1] + uz * d; log(b, [x - uz * 1.05, -0.42, z + ux * 1.05], [x + uz * 1.05, -0.42, z - ux * 1.05], 0.7); for (const s of [-0.85, 0.85]) bar(b, batang, [x - uz * s, -1.8, z + ux * s], [x - uz * s, -0.4, z + ux * s], 0.09, '#6a4c36', 7); } };

  // ---------- Scenery that all holes share ----------
  const backdrop = (root) => {
    // Far ground: four fields around the area that each hole builds by itself
    const gp = []; for (const [x0, z0, x1, z1] of [[-120, 59.5, 120, 190], [-120, -60, 120, -13.5], [-120, -13.5, -33.5, 59.5], [33.5, -13.5, 120, 59.5]]) gp.push(x0, -0.4, z0, x1, -0.4, z1, x1, -0.4, z0, x0, -0.4, z0, x0, -0.4, z1, x1, -0.4, z1); root.add(new THREE.Mesh(geo.fromTris(gp), lahan));
    // Hills on the horizon
    const hg = new THREE.CylinderGeometry(175, 175, 46, 64, 1, true, -1.25, 2.5); hg.translate(0, 21, 10);
    root.add(new THREE.Mesh(hg, fxMat({ fog: false, side: THREE.DoubleSide, frag: `float a = atan(vWp.x, vWp.z), y = vWp.y; vec3 V2 = -V; vec3 hz = mix(uFogA.rgb, uFogB.rgb, pow(max(dot(V2, uFogC.xyz), 0.0), 5.0));
      float h1 = 9.0 + (nz(vec2(a * 0.55, 0.13)).r - 0.4) * 40.0, h2 = 5.0 + (nz(vec2(a * 0.95, 0.57)).r - 0.4) * 26.0 + nz(vec2(a * 9.0, 0.3)).b * 1.0, h3 = 2.6 + (nz(vec2(a * 1.6, 0.81)).r - 0.4) * 12.0 + abs(fract(a * 46.0) - 0.5) * 1.3 + nz(vec2(a * 22.0, 0.3)).b * 1.2;
      float m1 = smoothstep(h1 + 0.25, h1 - 0.25, y), m2 = smoothstep(h2 + 0.15, h2 - 0.15, y), m3 = smoothstep(h3 + 0.15, h3 - 0.15, y); col = mix(hz, vec3(0.22, 0.30, 0.38), 0.42); col = mix(col, mix(hz, vec3(0.12, 0.20, 0.22), 0.52), m2); col = mix(col, mix(hz, vec3(0.06, 0.12, 0.07), 0.62), m3); col = mix(col, hz, smoothstep(6.0, -1.0, y) * 0.75); col *= uDark.x; alpha = max(m1, max(m2, m3));` })));
    // Palm rows that fade into the haze
    const far = []; for (let i = -7; i <= 7; i++) for (let z = 48 + (i & 1) * 3.2; z < 104; z += 6.4) { const x = i * 7 + (rand() - 0.5) * 0.9; if ((Math.abs(x + 8) < 17 && z > 64) || Math.abs(x - 9) < 2.4) continue; far.push([x, -0.5, z + (rand() - 0.5), 0.95 + rand() * 0.25, 'jauh']); } for (let i = 0; i < 18; i++) { const s = i % 2 ? 1 : -1; far.push([s * (36 + rand() * 26), -0.5, -8 + rand() * 60, 1 + rand() * 0.2, 'jauh']); } palms(root, far, { cast: false });
    // The mill
    const b = new geo.Batch(), [MX, MZ] = [-8, 82], iron = '#5f7a80', rust = '#8a5236', add = (g, p, r, t, m = alat) => b.add(g, m, [MX + p[0], p[1] - 0.5, MZ + p[2]], r, 1, t);
    add(box(20, 7, 12, 0.1), [0, 0, 0], 0, iron); for (let i = 0; i < 4; i++) add(extrude([[-2.5, 0], [2.5, 0], [2.5, 0.4], [-2.5, 2.6]], 12.4, 0.05), [-7.5 + i * 5, 7, 0], 0, i % 2 ? rust : '#7a5a48'); add(box(7, 13, 8, 0.1), [12.5, 0, 1], 0, '#4d666e'); add(extrude([[-4, 0], [4, 0], [0, 2.4]], 8.6, 0.05), [12.5, 13, 1], 0, rust); add(box(4, 9.5, 5, 0.1), [-12.6, 0, -1], 0, '#6a7f7c');
    for (const [x, h, r] of [[8.6, 27, 1.0], [4.2, 22, 0.8]]) { add(lathe([[r * 1.5, 0], [r * 1.2, 4], [r, h], [r * 1.18, h], [r * 1.18, h + 0.7], [r * 0.8, h + 0.7], [r * 0.8, h - 1]], 16), [x, 0, 5], 0, '#a89484'); for (const y of [0.72, 0.84, 0.95]) add(cyl(r * 1.2, r * 1.18, 0.9, 16), [x, h * y, 5], 0, rust); }
    for (let i = 0; i < 3; i++) { add(cyl(2.3, 2.3, 5.4, 20), [-17.5 - i * 5.2, 0, 2 + i], 0, i === 1 ? '#c8c0ac' : '#8fa39c'); add(lathe([[2.4, 0], [0, 0.9]], 20), [-17.5 - i * 5.2, 5.4, 2 + i], 0, '#9aa8a0'); }
    const A = [MX - 4, 0.2, MZ - 20], B = [MX + 11, 12.6, MZ - 2.4]; { const d = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]), l = d.length(); b.add(box(l, 1.4, 1.7, 0.05), alat, new THREE.Matrix4().compose(new THREE.Vector3((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()), new THREE.Vector3(1, 1, 1)), 0, 1, rust); for (const t of [0.3, 0.55, 0.8]) for (const s of [-0.9, 0.9]) bar(b, alat, [lerp(A[0], B[0], t) + s, -0.5, lerp(A[2], B[2], t)], [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)], 0.16, '#4a4644', 5); }
    for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) if (rand() < 0.8) add(box(1.1, 0.9, 0.2, 0.02), [-8.6 + i * 2.1, 1.8 + j * 2.6, -6.05], 0, '#ffb14a', lampu); for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) add(box(1.2, 1.0, 0.2, 0.02), [11 + i * 2.8, 2 + j * 2.8, -3.05], 0, '#ff9a3a', lampu);
    b.build(root, { cast: false, receive: false });
    root.add(steam([[MX + 8.6, 27, MZ + 5, 5, 22, 15], [MX + 4.2, 22, MZ + 5, 4, 19, 13], [MX - 6, 8, MZ - 2, 1.5, 6, 3], [MX + 14, 14, MZ - 2, 1.5, 7, 4]], { light: '#fff6e6', dark: '#c8a898', alpha: 0.9, per: 14, speed: 0.045 }));
    // Low mist between the rows, and warm dust in the light
    const mist = []; for (let i = 0; i < 24; i++) mist.push([(rand() - 0.5) * 70, 0.8 + rand() * 1.6, 34 + rand() * 40, 7 + rand() * 8]); root.add(fx.puffs(mist, { light: '#ffd9a0', dark: '#c08a60', bright: 1, alpha: 0.26 }));
    root.add(fx.particles({ n: 190, size: 0.05, box: [24, 7, 40], center: [0, 3, 14], vel: [0.18, 0.05, -0.08], wander: 0.7, color: '#ffce7a', color2: '#fff0c0', bright: 1.5, twinkle: 0.6 }));
  };

  // ---------- Event: the truck breaks a row of palms and loses its load ----------
  const Q = (axis, a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).normalize(), a), UPQ = new THREE.Quaternion();
  const event = (g, C, S) => {
    const pagar = C.segs.filter((s) => s.kind === 'pagar'), fall = pagar.map(() => 0), P = 0.74, kids = [[trunkTall, batang, 0], [crownNear, daun, 4.95]].map(([q, m, y]) => { const n = geo.scatter(g, q, m, pagar.map((s) => [[s.ax, s.ya, s.az], 0, P])); n.frustumCulled = false; return [n, y]; });
    const rest = [[2.5, 14.6, 0.10], [3.1, 13.9, -0.12], [-2.4, 14.2, 0.06], [-3.1, 14.8, -0.10]], m = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3();
    // Loose fruit: [start time, end x, y, z, size]
    const heap = Array.from({ length: 13 }, (_, i) => [2.95 + rand() * 0.45, -6.45 + (i % 7) * 0.4 + (i > 6 ? 0.2 : 0), i > 6 ? 0.62 : 0.24, 13.62 + (i % 2 - 0.5) * 0.34, 0.31]), rocks = C.segs.filter((s) => s.kind === 'tandan').map((s, i) => [2.55 + i * 0.12, s.ax, s.ya + 0.34, s.az, 0.42]), stray = [[-3.2, 15.4], [2.4, 14], [3, 15.6], [-2.5, 18], [7, 14.4], [7.6, 11], [-9.6, 12], [-9.4, 15], [2.2, 18.4]].map(([x, z]) => [2.2 + rand() * 0.9, x, Math.max(S.H(x, z), WY) + 0.12, z, 0.27]), all = [...heap, ...rocks, ...stray];
    const fruit = geo.scatter(g, tandanA, buahM, all.map((a) => [[a[1], a[2], a[3]], 0, 0.001, pick(['#ffffff', '#ffe0d0', '#e0b0a0'])])); fruit.frustumCulled = false; const spin = all.map(() => [rand() * 6, rand() * 6, rand() * 6]), rem = C.movers.find((e) => e.rem).motion;
    const pos = (t) => { let x = 9, y = 5, z = 44; for (const e of rem) if (e.to) { const u = step(0, 1, (t - e.wait) / e.dur); x += e.to[0] * u; y += e.to[1] * u; z += e.to[2] * u; } return [x, y, z]; };
    let last = null; const uOn = { value: 0 }, smoke = steam([[-6.7, 1.1, 12.5, 0.55, 3.4, 0.8]], { light: '#ffffff', dark: '#b09a8c', alpha: 0.75, per: 14, speed: 0.42, on: uOn }), skid = new THREE.Group(); g.add(smoke, skid); tracks(skid, [[[6.3, 12.9], [4.6, 12.6], [1, 12.5], [-3.2, 12.62]]], (x, z) => (Math.abs(x) < 6 ? C.top(x, z) : S.H(x, z)) + 0.004); let hot = 0;
    return {
      update(dt, t, st, v) {
        const f = st.flags.blong, on = f !== undefined, age = on ? t - f : -1;
        pagar.forEach((s, i) => { const broke = Boolean(st.broken?.[s.brk]); fall[i] = broke ? Math.min(1, fall[i] + dt * 1.25) : 0; });
        const key = `${fall.map((e) => e.toFixed(3))}|${on ? Math.min(age, 5).toFixed(3) : ''}`, moves = key !== last; last = key; // a still picture needs no work
        if (moves) for (const [n, up] of kids) {
          pagar.forEach((s, i) => {
            const u = fall[i], w = u * u * (3 - 2 * u), [ex, ez, yaw] = rest[i], a = w * 1.62; UPQ.setFromAxisAngle(v3.set(0, 1, 0), i * 1.7); q.copy(Q([0, 1, 0], yaw)).multiply(Q([1, 0, 0], a)).multiply(Q([0, 0, 1], Math.sin(w * Math.PI) * 0.7)).multiply(UPQ);
            v3.set(lerp(s.ax, ex, w), lerp(s.ya, -0.62, w) + Math.sin(w * Math.PI) * 1.5, lerp(s.az, ez, w)); if (up) v3.add(sc.set(0, up * P, 0).applyQuaternion(q)); const z = P * (up ? lerp(1, 0.55, w) : 1); n.setMatrixAt(i, m.compose(v3, q, sc.set(z, z, z)));
          }); n.instanceMatrix.needsUpdate = true;
        }
        if (moves) { all.forEach((a, i) => { const u = sat((age - a[0]) / 0.75), p = pos(a[0]), z = age > a[0] ? a[4] : 0.0001; q.setFromEuler(new THREE.Euler(spin[i][0] + (1 - u) * 7, spin[i][1], spin[i][2] + (1 - u) * 5)); m.compose(v3.set(lerp(p[0], a[1], u), lerp(p[1] + 1.4, a[2], u) + Math.sin(u * Math.PI) * 1.4, lerp(p[2], a[3], u)), q, sc.set(z, z, z)); fruit.setMatrixAt(i, m); }); fruit.instanceMatrix.needsUpdate = true; }
        uOn.value += ((age > 3.1 ? 1 : 0) - uOn.value) * Math.min(1, dt * 3); if (!on) uOn.value = 0; fruit.visible = on; smoke.visible = uOn.value > 0.01; skid.visible = age > 2.5;
        // Dust and mud behind the wheels
        if (on && age < 3.4 && age > 0.2 && (hot += dt) > 0.05) { hot = 0; const p = pos(age); v.bursts.add([p[0], p[1] + 0.2, p[2]], v.time, { n: 7, color: '#c8743a', color2: '#ffd090', speed: 2.4, up: 2.6, size: 0.55, spread: 0.7, life: 0.7, bright: 0.42 }); v.cam.shake = Math.max(v.cam.shake, 0.06 + age * 0.03); }
      },
      onEvent(e, v) { if (e.k === 'break' && e.id[0] === 'p') v.bursts.add([e.x, 2.6, e.z], v.time, { n: 40, color: '#7ab83a', color2: '#e8d060', speed: 4, up: 4, size: 0.3, life: 1.3, bright: 1.2 }); }
    };
  };

  // ---------- Holes ----------
  const flat = () => -0.38;
  const decorate = (i, C, g) => {
    const b = new geo.Batch(), L = [], mine = jemput.splice(0);
    const far = new geo.Batch(); let S, edge, ev = null;
    if (i === 0) {
      const LOOP = C.movers[0].motion[0].pts, R0 = LOOP.filter((p) => p[0] > 7.2), R1 = LOOP.filter((p) => p[0] < -8), road = [{ p: [[7.2, 7.8], ...R0, [7.2, 13.2]], w: 1.0 }, { p: [[-7.4, 13.2], ...R1, [-7.4, 7.8]], w: 1.0 }];
      S = site(C, flat, road); terrain(g, S); edge = banks(g, C); water(g, -16, -8, 18, 32);
      for (const z of [7.8, 13.2]) { jembatan(b, [-0.25, z], [z < 9 ? 2.0 : 3.9, z]); jembatan(b, [z < 9 ? 3.1 : 5.2, z], [7.6, z]); jembatan(b, [-7.8, z], [-5.35, z]); }
      const Y = (x, z) => (C.floors.some((f) => f.kind !== 'lumpur' && inside(f.poly, x, z)) ? C.top(x, z) : S.H(x, z) + 0.02);
      tracks(g, [[[-5.4, 7.8], [-0.2, 7.8]], [[-0.2, 13.2], [-5.4, 13.2]], [...R0.map((p) => p)], [...R1.map((p) => p)], [[-0.6, -1.4], [-1.2, 2], [-2.5, 5.6], [-3.1, 9.6], [-2.7, 14.6], [-3.0, 17.6], [-1.6, 19.4], [0.6, 19.7], [2.9, 19.6]]], Y);
      palms(g, [...rows(S, C, { min: 3.3, x: 22 }), [6.2, S.H(6.2, 1.2) - 0.1, 1.4, 0.62, 'muda', 0], [-7.8, S.H(-7.8, 3.6) - 0.1, 3.6, 0.7, 'muda', 0], [-6.9, S.H(-6.9, 18.6) - 0.1, 19.6, 0.66, 'muda', 0], [-2.6, S.H(-2.6, 25.8) - 0.1, 25.8, 0.72, 'muda', 0], [12.8, S.H(12.8, 19) - 0.1, 19, 0.7, 'muda', 0], [2.4, S.H(2.4, 26) - 0.1, 26.6, 1.05, 'tua', 0]], { ferns: ferns(S) });
      house(far, geo.matrix([-7.6, S.H(-7.6, 29) + 0.1, 29.5], 0.35, 1.05), L); post0(far, geo.matrix([6.4, S.H(6.4, 26.6), 27.2], -0.3)); pile(b, -7.2, S.H(-7.2, 10.5), 10.5, 11, 0.32); pile(b, 8.0, S.H(8, 10.5), 10.5, 13, 0.34); barrow(b, -4.6, S.H(-4.6, 24.6), 24.6, 0.6); drum(b, [11.9, S.H(11.9, 22), 22.4], 1, '#c8641c'); drum(b, [12.6, S.H(12.6, 21.6), 21.7]); motor(b, geo.matrix([-4.2, S.H(-4.2, 26.4), 26.6], -0.6), false);
      jemuran(far, [-3.6, S.H(-3, 29) + 2.1, 29.4], [0.4, S.H(0, 30) + 2.1, 30]);
      egrets(g, S, [[-7.2, 1.4], [5.6, 3.4], [6.4, 6.2, 2], [-1.4, 24.4], [1.6, 24.8], [12.4, 15.2], [-7.4, 15.6], [2.2, 10.4]]); shafts(g, [[-6.4, -0.6, 10.5, 1], [-9, -0.6, 17.5, 1.3], [8.8, -0.6, 8, 1.1], [2, -0.6, 25, 1.4], [-3.4, -0.6, 27, 1], [11, -0.6, 24, 1.5]]);
    } else if (i === 1) {
      const hz = (z) => (z < 2.2 ? 6 : z < 19.2 ? 6 - ((z - 2.2) / 17) * 5.55 : z < 22 ? 0.45 - ((z - 19.2) / 2.8) * 0.45 : 0), land = (x, z) => lerp(-0.38, hz(z) - 0.35, step(30, 15, Math.abs(x - 2)));
      S = site(C, land, [{ p: [[-4.8, 22.6], [-4.8, 26.7]], w: 1.0 }]); terrain(g, S); edge = banks(g, C); water(g, -16, 16, 18, 40);
      palms(g, rows(S, C, { min: 3.4, x: 28 }), { ferns: ferns(S) });
      const pins = C.segs.filter((s) => s.kind === 'sawit'); geo.scatter(g, stump, batang, pins.map((s) => [[s.ax, s.ya, s.az], rand() * 6, [1, 0.94 + rand() * 0.14, 1]])); geo.scatter(g, pakis, daun, pins.filter((_, j) => j % 2).map((s) => [[s.ax + 0.05, s.ya + 1.34, s.az], rand() * 6, 0.5 + rand() * 0.15, '#f0ffc0']), { cast: false });
      const sg = new geo.Batch(), signM = mat({ map: seniT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, solid: true, color: '#ffffff', roughness: 0.6, surf: 'diffuseColor.a *= 0.6 + 0.4 * smoothstep(0.35, 0.55, nz(vWp.xz * 0.5).b); totalEmissiveRadiance += diffuseColor.rgb * 0.3 * uDark.x;' });
      [[0, -4.8], [1, -2.4], [2, 0], [1, 2.6], [3, 5]].forEach(([t, x]) => sg.add(plate(`tanda${t}`, 1.85, 1.67), signM, [x, 0.29, 20.75], [-Math.PI / 2 + 0.16, 0, Math.PI])); sg.build(g).forEach((m) => { m.receiveShadow = true; });
      house(far, geo.matrix([8.2, S.H(8.2, 35), 36], -0.3, 1.05), L); post0(far, geo.matrix([-7.4, S.H(-7.4, 1.5), 1.5], 0.4)); pile(far, -7.8, S.H(-7.8, 25.6), 25.6, 13, 0.32); barrow(far, -7.4, S.H(-7.4, 28.6), 28.6, 2.4, '#c8641c'); drum(far, [-8.4, S.H(-8.4, 23), 23], 1, '#c8641c'); drum(far, [-7.7, S.H(-7.7, 22.4), 22.4]);
      tracks(g, [[[-4.8, 22.2], [-4.8, 24], [-4.8, 27.2]], [[0, 22.3], [0.1, 24.5], [0, 27.3]]], (x, z) => (C.floors.some((f) => f.kind !== 'lumpur' && inside(f.poly, x, z)) ? C.top(x, z) : S.H(x, z) + 0.02));
      egrets(g, S, [[-8.6, 24], [7.0, 25], [6.2, 24.4], [6.6, 23.2]]); shafts(g, [[-8, 0, 12, 1.2], [8, 0, 18, 1.2], [-7, 0, 24, 1.4], [3, 0, 33, 1.4]]);
    } else {
      // The road of the truck: the same curves as in the course data
      const [mz, my, mx] = C.movers[0].motion, at = (m, t) => step(0, 1, (t - m.wait) / m.dur), way = [[9.4, 62, 6.8], [9.1, 53, 5.6]]; for (let t = 0.2; t <= 2.32; t += 0.1) way.push([9 + mx.to[0] * at(mx, t), 44 + mz.to[2] * at(mz, t), 5 + my.to[1] * at(my, t)]);
      const hill = (z) => { for (let j = 1; j < way.length; j++) if (z >= way[j][1]) return lerp(way[j][2], way[j - 1][2], sat((z - way[j][1]) / (way[j - 1][1] - way[j][1] || 1))); return 0; };
      S = site(C, (x, z) => { const h = hill(z); return -0.38 + h * step(13, 3, Math.abs(x - 9.5)); }, [{ p: way, w: 1.15 }]); terrain(g, S); edge = banks(g, C); water(g, -20, -8, 18, 34);
      const Y = (x, z) => (C.floors.some((f) => f.kind !== 'lumpur' && inside(f.poly, x, z)) ? C.top(x, z) : S.H(x, z) + 0.03);
      tracks(g, [way.map((p) => [p[0], p[1]]), [[0, -1.4], [-0.2, 2], [-0.6, 6], [-2.6, 9.6], [-4.8, 12.4], [-6.2, 15.6], [-7.6, 18.4], [-7, 22]]], Y);
      palms(g, [...rows(S, C, { min: 3.3, keep: (x, z) => !(Math.abs(x - 9) < 2.6 && z > 12) }), [-3.4, S.H(-3.4, 31.4) - 0.1, 31.4, 1.0, 'tua', 0], [2.8, S.H(2.8, 31.2) - 0.1, 31, 0.72, 'muda', 0]], { ferns: ferns(S) });
      post0(far, geo.matrix([-5.8, S.H(-5.8, 30), 30], 0.2)); house(far, geo.matrix([-10.8, S.H(-10.8, 34), 35], 0.5, 1.05), L); pile(far, 6.2, S.H(6.2, 30.4), 30.4, 12, 0.32); drum(far, [7, S.H(7, 29.6), 29.4], 1, '#c8641c'); barrow(far, -10.8, S.H(-10.8, 21), 21, 0.4); papanAwas(b, [7.6, S.H(7.6, 15.4), 15.6], -0.5); papanAwas(b, [6.6, S.H(6.6, 10.4), 10.2], 0.4);
      egrets(g, S, [[2.6, 16.2], [-2.6, 17], [6.9, 21], [-10, 14.6], [4.8, 2.4]]); shafts(g, [[-8, -0.6, 10, 1.1], [7.4, -0.6, 19, 1.2], [-2.6, -0.6, 30, 1.4], [5.4, -0.6, 30, 1.2], [-11, -0.6, 22, 1.4]]);
      ev = event(g, C, S);
    }
    greens(g, S, edge); far.build(g, { cast: false, receive: false });
    b.build(g); g.traverse((m) => { if (m.material === lampu || m.material === seni) m.castShadow = false; }); if (L.length) g.add(fx.glows(L, 0.05));
    return {
      update(dt, t, st, v) {
        if (uUp.value >= 0) { uUp.value += dt; if (uUp.value > 11) uUp.value = -1; }
        ev?.update(dt, t, st, v); for (const { c, pool } of mine) for (const p of pool) {
          if (p.t >= 0) p.t += dt; const u = p.t < 0 ? 0 : p.t < c.time ? sat((p.t - 0.75) / (c.time - 0.75)) : Math.max(0, 1 - (p.t - c.time - 0.7) / 1.4); if (p.t > c.time + 2.2) p.t = -1;
          p.g.position.z = 24 + 1.5 * u; p.roll(dt, t, st, p.g.position); p.g.userData.body.rotation.z = p.t > c.time && p.t < c.time + 0.5 ? -0.09 * Math.sin((p.t - c.time) * 6.3) : 0;
        }
      },
      onEvent(e, v) {
        ev?.onEvent(e, v); if ((e.k === 'shot' && e.p > 0.45) || e.k === 'strike' || e.k === 'boom') { if (uUp.value < 0) uUp.value = 0; }
        if (e.k === 'carry' && mine.length) { const p = mine[0].pool[0]; if (p.t < 0 || p.t > mine[0].c.time) p.t = 0; }
      }
    };
  };

  return {
    sky: SKY, sun: { dir: SUN, color: '#ffd09a', intensity: 4.4 }, hemi: { sky: '#84c4ea', ground: '#8a5230', intensity: 1.55 }, env: 0.75,
    fog: { color: '#e6b48a', sunColor: '#ffd392', density: 0.0105, height: 0.02, falloff: 0.32, base: -1, start: 20, max: 0.93 },
    look: { exposure: 0.98, bloom: 0.2, contrast: 0.52, saturation: 1.22, tilt: 0.35, focus: 0.42, vignette: 0.75, grain: 0, rays: 0.35, rayThreshold: 1.7, shadowTint: [0.88, 1.0, 1.12], lightTint: [1.04, 1.0, 0.94] },
    debris: '#7a4226', splash: { color: '#a85a2c', color2: '#e8c090', size: 0.26, bright: 1.1 },
    eventCam: { x: -0.8, y: 1.5, z: 17, yaw: Math.PI / 2, pitch: 0.28, dist: 31 },
    // Zapin from the coast of Sumatra: a plucked gambus, an accordion, and hand drums in harmonic minor
    music: {
      bpm: 104, swing: 0.14, root: 55, scale: [0, 2, 3, 5, 7, 8, 11], chords: [0, 0, 3, 0, 4, 4, 0, 0],
      layers: [
        { v: 'pluck', p: ['0.0.4.3.2.3.4.2.', '4.4.5.4.3.2.1.2.', '0.0.2.4.5.4.2.0.', '4.3.2.1.0...0.4.'], o: 0, g: 0.075, pan: -0.3 }, { v: 'bass', p: ['0.....0.4.....4.', '0.....0.4...2.0.'], o: -2, g: 0.16 },
        { v: 'drum', p: ['0..0..2.0..0.2.2', '0..0..2.0.22.2.2'], o: -1, g: 0.2, fix: 1, pan: 0.15 }, { v: 'wood', p: '..0...0...0..00.', o: 1, g: 0.045, pan: 0.35 }, { v: 'shaker', p: '0.00..000.00..00', g: 0.045, pan: -0.15 },
        { v: 'organ', p: ['................', '7---6-5-4-------', '................', '4---5-4-2-1-0---'], o: 0, g: 0.05, pan: 0.2 }, { v: 'organ', p: '..2...2...2...2.', o: 0, g: 0.018 }, { v: 'organ', p: '..4...4...4...4.', o: 0, g: 0.018 },
        { v: 'clap', p: '....0..0....0...', g: 0.08, at: 1 }, { v: 'kick', p: '0.....0.0.......', g: 0.2, at: 1 }, { v: 'pluck', p: ['7.9.8.7.9.8.7.4.', '7.7.6.5.4.5.7.9.'], o: 0, g: 0.045, pan: 0.35, at: 1 }
      ]
    },
    soft: true, style, backdrop, decorate
  };
}
