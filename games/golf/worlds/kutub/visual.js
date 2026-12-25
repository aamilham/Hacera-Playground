// Kutub Beku: polar twilight. The aurora moves in the sky and in the ice. Style and scenery only. Rules are in course.js.
import { rope } from '../../render/props.js';

const SEA = -1.7;
// Curtains of light: march through a layer of air. The footprint of each curtain comes from noise.
const aurora = (name, n, wide, rays) => /* glsl */`
vec3 ${name}(vec3 d, float jit) {
  vec2 b = d.xz / (max(d.y, 0.0) + 0.13); vec3 s = vec3(0.0);
  vec2 w = vec2(nz(b * 0.045 + uT * 0.0016).r, nz(b.yx * 0.04 - uT * 0.0013).r) - 0.5;
  for (int i = 0; i < ${n}; i++) {
    float f = (float(i) + jit) / ${n}.0; vec2 p = b * (0.8 + f * 0.62) + w * 2.2;
    float c = smoothstep(${wide}, 0.0, abs(nz(p * vec2(0.030, 0.058) + vec2(uT * 0.0011, 0.13)).r - 0.5));
    ${rays ? 'float ray = nz(p * 0.62 + vec2(uT * 0.004, 0.0)).b; c *= 0.12 + 3.4 * ray * ray * ray * 1.5;' : 'c *= 0.75;'}
    s += mix(mix(vec3(0.03, 1.0, 0.42), vec3(0.03, 0.62, 0.90), smoothstep(0.1, 0.45, f)), vec3(0.55, 0.12, 1.0), smoothstep(0.35, 0.85, f)) * c * smoothstep(0.0, 0.1, f + 0.02) * exp(-f * 2.1);
  }
  return s * ${(5.6 / n).toFixed(3)} * smoothstep(0.0, 0.16, d.y);
}`;
const TWILIGHT = /* glsl */`
vec3 twilight(vec3 d) {
  float h = max(d.y, 0.0), s = dot(normalize(d.xz + 1e-4), normalize(uFogC.xz)) * 0.5 + 0.5;
  vec3 c = mix(vec3(0.045, 0.135, 0.33), vec3(0.008, 0.022, 0.085), smoothstep(0.05, 0.7, h));
  c += mix(vec3(0.16, 0.10, 0.24), vec3(1.05, 0.34, 0.33), s * s) * exp(-h * 9.0) * 0.62 + vec3(1.2, 0.62, 0.36) * exp(-h * 22.0) * s * s * s * 0.5;
  return c;
}`;
const SKY = `${aurora('aurora', 14, '0.038', true)}${TWILIGHT}
vec3 sky(vec3 d) {
  vec3 c = twilight(d); float h = d.y;
  c += vec3(0.8, 0.9, 1.2) * stars(d, 0.014) * smoothstep(0.12, 0.5, h);
  vec2 a = cloudLayer(d, 0.10, 0.52, 0.0012, uSun); c = mix(c, mix(vec3(0.03, 0.06, 0.16), vec3(0.75, 0.36, 0.42), a.y * exp(-h * 3.0)), a.x * 0.5 * exp(-h * 2.5));
  c += aurora(d, fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) * 1.15;
  return mix(c, mix(uFogA.rgb, uFogB.rgb, pow(max(dot(d, uSun), 0.0), 5.0)), smoothstep(0.012, -0.05, h));
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, maps, rand, view: V3 } = k;
  const uAge = { value: -1 }, uSlide = { value: 0 }, uCrack = { value: 0 }, uSurf = { value: k.noise }, own = [];
  const { sin, cos, hypot, floor, PI, min, max, round, abs, sqrt, atan2 } = Math, TAU = PI * 2;
  // Smooth value noise, 0 to 1
  const hash = (i, j) => { const s = sin(i * 127.1 + j * 311.7) * 43758.5453; return s - floor(s); };
  const vn = (x, y) => { const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
  const step = (a, b, x) => { const u = min(1, max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

  // ---------- Inside of the ice: r cracks, g frost, b bubbles. Drawn one time, tileable ----------
  const iceTex = (() => {
    const N = 1024, cv = document.createElement('canvas'), c = cv.getContext('2d'), lines = [];
    cv.width = cv.height = N; c.fillStyle = '#000'; c.fillRect(0, 0, N, N); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    const grow = (x, y, a, len, w, lv) => {
      const p = [[x, y]];
      for (let s = 0; s < len; s += 16) {
        a += (rand() - 0.5) * 0.24 + (rand() < 0.1 ? (rand() - 0.5) * 1.1 : 0); x += cos(a) * 16; y += sin(a) * 16; p.push([x, y]);
        if (lv < 2 && rand() < 0.055) grow(x, y, a + (rand() < 0.5 ? -1 : 1) * (0.45 + rand() * 0.6), len * (0.2 + rand() * 0.35), w * 0.55, lv + 1);
      }
      lines.push([p, w]);
    };
    for (let i = 0; i < 7; i++) grow(rand() * N, rand() * N, rand() * TAU, 700 + rand() * 700, 3.4 + rand() * 2.4, 0);
    const bub = Array.from({ length: 26 }, () => [rand() * N, rand() * N]).flatMap(([x, y]) => Array.from({ length: 5 + floor(rand() * 10) }, () => [x + (rand() - 0.5) * 120, y + (rand() - 0.5) * 120, 2 + rand() ** 3 * 17]));
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      c.setTransform(1, 0, 0, 1, ox, oy);
      for (const [p, w] of lines) { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = 'rgba(255,0,0,0.9)'; c.lineWidth = w * 0.62; c.stroke(); c.strokeStyle = 'rgba(80,60,0,0.35)'; c.lineWidth = w * 4.5; c.stroke(); c.strokeStyle = 'rgba(0,60,0,0.3)'; c.lineWidth = w * 14; c.stroke(); }
      for (const [x, y, r] of bub) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = 'rgba(0,0,120,0.7)'; c.fill(); c.strokeStyle = 'rgba(0,0,255,0.8)'; c.lineWidth = 1.6; c.stroke(); }
    }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; own.push(t);
    return t;
  })();

  // ---------- Materials ----------
  const RIM = ['#9fd8ff', 0.55, 2.6], ICE_U = { uIce: { value: iceTex } };
  const INSIDE = /* glsl */`uniform sampler2D uIce;
    ${aurora('auroraLite', 5, '0.075', false)}
    // p: position on the surface. dv: sideways shift for each unit of depth.
    vec3 inIce(vec2 p, vec2 dv, vec3 deep, vec3 mid, float ck) {
      vec2 q = p * 0.115, s = dv * 0.115; float sh = 0.0, w = 0.75;
      for (int i = 1; i < 6; i++) { sh += texture2D(uIce, q + s * 0.15 * float(i), float(i) * 0.5).r * w; w *= 0.72; }
      float bu = texture2D(uIce, q + s * 0.32).b * 0.9 + texture2D(uIce, q + 0.37 + s * 0.75, 1.0).b * 0.55 + texture2D(uIce, q.yx + 0.71 + s * 1.3, 2.0).b * 0.35;
      float cl = nz(p * 0.05 + dv * 0.05).r, c2 = nz(p * 0.17 + dv * 0.09).b; vec4 t0 = texture2D(uIce, q);
      return mix(deep, mid, sat(cl * 1.9 - 0.5 + (c2 - 0.5) * 0.7)) + vec3(0.12, 0.52, 0.70) * sh * 0.20 + vec3(0.36, 0.76, 0.90) * bu * 0.20 + (vec3(0.72, 0.94, 1.0) * t0.r * 0.27 + vec3(0.3, 0.55, 0.68) * t0.g * 0.05) * ck;
    }`;
  const sn = maps('salju', 0.9, 'n'), rk = maps('tebing', 0.5, 'n'), wd = maps('papan', 1, 'cn');
  // Wind carries thin snow over the ground.
  const DRIFT = 'vec2 wq = vec2(dot(vWp.xz, vec2(-0.86, 0.5)), dot(vWp.xz, vec2(0.5, 0.86))); float wisp = smoothstep(0.50, 0.86, nz(vec2(wq.x * 0.055 - uT * 0.075, wq.y * 0.30 + nz(wq * 0.05 - uT * 0.03).r * 0.35)).r * 0.75 + nz(vec2(wq.x * 0.16 - uT * 0.19, wq.y * 0.9)).b * 0.35);';
  const SNOW = `float g1 = nz(vWp.xz * 0.06).r, g2 = nz(vWp.xz * 0.27).b, g3 = nz(vec2(wq.x * 0.075, wq.y * 0.24 + nz(wq * 0.05).r * 0.3)).r;
      vec3 snowC = mix(vec3(0.36, 0.47, 0.70), vec3(0.60, 0.70, 0.90), sat(g1 * 0.75 + (g3 - 0.5) * 0.55 + 0.22)) * (0.92 + 0.16 * g2);
      snowC = mix(snowC, vec3(0.17, 0.30, 0.58), marks * 0.62); vec2 sw = vec2(wq.x * 0.09, wq.y * 0.27 + nz(wq * 0.05).r * 0.35); float sq = nz(sw).r; vec2 sg = vec2(nz(sw + vec2(0.012, 0.0)).r, nz(sw + vec2(0.0, 0.034)).r) - sq; normal = normalize(normal - (viewMatrix * vec4(vec2(-0.86, 0.5) * sg.x + vec2(0.5, 0.86) * sg.y, 0.0, 0.0).xzyw).xyz * 1.2);`;
  const GLOW = 'vec3 aurL = mix(vec3(0.06, 0.85, 0.50), vec3(0.45, 0.25, 1.0), smoothstep(0.35, 0.65, nz(vWp.xz * 0.013 + uT * 0.004).r)) * smoothstep(0.38, 0.7, nz(vWp.xz * vec2(0.011, 0.022) - uT * 0.006).r);';
  // mode: map (both surfaces from the surface map), snow, ice, or plate (one breakable ice plate)
  const ground = (mode, u = {}) => floorMat({
    ...sn, normalScale: new THREE.Vector2(0.26, 0.26), color: '#ffffff', roughness: 0.85, envMapIntensity: 0.75, soft: true, ao: 0.34, final: 'float pk = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); if (pk > 0.85) outgoingLight *= mix(1.0, (0.85 + 0.3 * (1.0 - exp(-0.7 * (pk - 0.85)))) / pk, ik); // soft limit for the sun on the ice\n',
    uniforms: { ...ICE_U, uSurf, ...u }, pars: `${INSIDE} uniform sampler2D uSurf; ${mode === 'plate' ? 'uniform vec3 uCen; uniform float uHeat;' : mode === 'snow' ? 'uniform vec3 uHeap[2];' : ''}`,
    surf: `${DRIFT} ${SNOW} ${GLOW}
      ${mode === 'snow' ? 'vec2 h0 = vWp.xz - uHeap[0].xy, h1 = vWp.xz - uHeap[1].xy; float r0 = length(h0) - uHeap[0].z, r1 = length(h1) - uHeap[1].z, hr = min(r0, r1) + 0.05 + nz(vWp.xz * 0.24).r * 0.34 + (nz(vWp.xz * 0.7).b - 0.5) * 0.2; if (hr > 0.0) discard; normal = normalize(normal + (viewMatrix * vec4((r0 < r1 ? normalize(h0) : normalize(h1)) * smoothstep(-0.34, 0.0, hr), 0.0, 0.0).xzyw).xyz * 1.1); snowC *= 1.08;' : ''}
      float sd = ${{ map: '(texture2D(uSurf, (vWp.xz - uBox.xy) * uBox.zw).r - 0.5) * 4.0', snow: '-2.0', ice: 'min(de, 1.0)', plate: '1.0' }[mode]};
      float ik = smoothstep(-0.05, 0.06, sd + (nz(vWp.xz * 0.21).r - 0.5) * 0.9 + (nz(vWp.xz * 0.6).b - 0.5) * 0.4 - 0.05), cap = smoothstep(0.26, 0.0, min(dw, de) + (g2 - 0.62) * 0.7);
      ${mode === 'plate' ? 'cap *= 0.0;' : ''} ik *= 1.0 - cap;
      diffuseColor.rgb = snowC; roughnessFactor = 0.82; totalEmissiveRadiance += snowC * aurL * 0.30 * uDark.x;
      if (ik > 0.003) {
        vec3 rd = normalize(vWp - cameraPosition), rf = refract(rd, vec3(0.0, 1.0, 0.0), 0.76); vec2 dv = rf.xz / max(-rf.y, 0.25);
        vec3 body = inIce(vWp.xz, dv, vec3(0.002, 0.026, 0.072), vec3(0.008, 0.100, 0.185), 1.0); float inner = exp(-min(de, dw) * 2.1);
        body += vec3(0.03, 0.42, 0.55) * inner * 0.42; float shade = 0.0;
        ${mode === 'plate' ? `vec2 pq = vWp.xz - uCen.xy; float ed; if (uCen.z > 0.0) { vec2 h = abs(pq); ed = uCen.z - max(h.x, h.x * 0.5 + h.y * 0.8660); } else { vec2 h = vec2(0.7, 1.3) - abs(pq); ed = min(h.x, h.y); }
        ed += (nz(vWp.xz * 0.5).b - 0.5) * 0.10; body += vec3(0.06, 0.45, 0.55) * exp(-ed * 4.0) * 0.8 + vec3(0.8, 0.95, 1.0) * smoothstep(0.10, 0.05, ed) * smoothstep(0.0, 0.05, ed) * 0.55; body *= smoothstep(-0.02, 0.05, ed) * 0.85 + 0.15;
        // Star of cracks: rays from the middle, and broken rings between them
        float pr = length(pq), pa = atan(pq.y, pq.x) + (nz(pq * 0.33 + uCen.xy * 0.21).r - 0.5) * 1.5 + uCen.x, ry = abs(fract(pa * 1.4324) - 0.5) / 1.4324 * pr, rg = abs(fract(pr * 1.55 + (nz(vec2(floor(pa * 1.4324 + 0.0) * 0.37, uCen.y * 0.1)).b - 0.5) * 1.6 + (nz(pq * 0.6 + uCen.yx * 0.3).b - 0.5) * 0.5) - 0.5) / 1.55, cw = 0.012 + uHeat * 0.016;
        float ck = min(ry, rg), web = max(smoothstep(cw, cw * 0.3, ck), texture2D(uIce, vWp.xz * 0.31 + uCen.xy * 0.17).r) * smoothstep(0.0, 0.5, uHeat);
        body = mix(body, vec3(0.34, 0.56, 0.68), uHeat * 0.42 * smoothstep(0.25, 0.75, g2 + 0.35 * exp(-pr * 1.6))); body += vec3(0.95, 0.98, 1.0) * web * 0.8 + vec3(0.30, 0.62, 0.72) * smoothstep(0.16, 0.0, ck) * uHeat * 0.35;` : ''}
        vec3 N = normalize(vec3((nz(vWp.xz * 0.12).r - 0.5) * 0.16, 1.0, (nz(vWp.zx * 0.12 + 0.3).r - 0.5) * 0.16)); vec3 rl = auroraLite(reflect(rd, N), 0.5); float fr = 0.20 + 0.80 * pow(1.0 - sat(-rd.y), 3.0);
        body += rl * fr * 0.62;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.050, 0.125, 0.185), ik); roughnessFactor = mix(roughnessFactor, 0.16, ik); normal = normalize(mix(normal, nonPerturbedNormal, ik));
        totalEmissiveRadiance = mix(totalEmissiveRadiance, body * uDark.x, ik);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.74, 0.92), wisp * mix(0.35, 0.55, ik)); totalEmissiveRadiance *= 1.0 - wisp * 0.4 * ik;`
  });
  const floorM = ground('map'), floorSnow = ground('snow', { uHeap: { value: [new THREE.Vector3(-3.2, 8.6, 1.35), new THREE.Vector3(1.4, 11.4, 1.5)] } }), floorIce = ground('ice');
  // Solid ice: snow on the top faces, blue light and layers inside, a glow at the water line
  const solidIce = (glow, snowy, o = {}) => mat({
    ...rk, normalScale: new THREE.Vector2(0.35, 0.35), color: '#ffffff', roughness: 0.3, envMapIntensity: 1, vertexColors: true, rim: ['#c4efff', 0.55, 2.4], uniforms: ICE_U, pars: INSIDE, ...o,
    surf: `vec3 an = abs(wn), rd = normalize(vWp - cameraPosition), tv = rd - wn * dot(rd, wn); bool sx = an.x > an.z; vec2 fp = sx ? vWp.zy : vWp.xy, dv = (sx ? tv.zy : tv.xy) / max(-dot(rd, wn), 0.3);
      ${GLOW} vec3 body = inIce(fp * 0.7, dv, vec3(0.004, 0.050, 0.130), vec3(0.018, 0.180, 0.320), 0.22) * vColor.rgb; float lay = nz(vec2(fp.x * 0.012, fp.y * 0.16 + fp.x * 0.03)).r;
      float back = pow(sat(dot(rd, uFogC.xyz) * 0.5 + 0.55), 2.0), wl = exp(-max(vWp.y + 1.7, 0.0) * 1.5), thin = pow(1.0 - sat(-dot(rd, wn)), 1.6);
      float sk = smoothstep(${snowy}, wn.y + (nz(vWp.xz * 0.31 + vWp.y * 0.1).r - 0.5) * 0.45);
      diffuseColor.rgb = mix(mix(vec3(0.07, 0.20, 0.36), vec3(0.30, 0.48, 0.66), smoothstep(0.38, 0.62, lay)) * vColor.rgb, vec3(0.56, 0.68, 0.88), sk); roughnessFactor = mix(roughnessFactor, 0.85, sk); normal = normalize(mix(normal, nonPerturbedNormal, sk * 0.6));
      totalEmissiveRadiance += (body * (0.50 + 0.70 * back) + vec3(0.04, 0.36, 0.52) * vColor.rgb * thin * ${glow} + vec3(0.02, 0.50, 0.58) * wl * 0.75) * (1.0 - sk) * uDark.x + diffuseColor.rgb * aurL * 0.22 * sk * uDark.x;`
  });
  const ice = solidIce('0.55', '0.42, 0.66'), block = solidIce('0.9', '0.80, 0.97');
  const snow = mat({ ...sn, normalScale: new THREE.Vector2(0.7, 0.7), color: '#ffffff', roughness: 0.88, vertexColors: true, envMapIntensity: 0.8, rim: ['#b9d9ff', 0.4, 2.6],
    surf: `${GLOW} float g2 = nz(vWp.xz * 0.2 + vWp.y * 0.1).b; diffuseColor.rgb = mix(vec3(0.34, 0.47, 0.72), vec3(0.60, 0.71, 0.92), sat(wn.y * 0.6 + 0.25 + (g2 - 0.5) * 0.5)) * vColor.rgb; totalEmissiveRadiance += diffuseColor.rgb * (aurL * 0.26 + vec3(0.02, 0.06, 0.13)) * uDark.x;` });
  const floeM = mat({ color: '#8fa9d4', roughness: 0.9, rim: RIM });
  const crystal = mat({ color: '#ffffff', roughness: 0.12, metalness: 0.1, vertexColors: true, envMapIntensity: 1.8, rim: ['#e8fbff', 1.1, 1.8], uniforms: ICE_U, pars: 'uniform sampler2D uIce;',
    surf: 'vec3 cc = vColor.rgb; float vy = nz(vec2(vWp.x + vWp.z, vWp.y) * 0.10).r, fk = texture2D(uIce, vec2(vWp.x + vWp.z, vWp.y) * 0.09).r * 0.25; diffuseColor.rgb = cc * 0.35; totalEmissiveRadiance += cc * (0.42 + 1.5 * pow(sat(dot(normal, normalize(vViewPosition))), 2.0) * smoothstep(0.25, 0.75, vy)) + (cc * 0.6 + 0.4) * fk * 0.5;' });
  const wood = mat({ ...wd, color: '#ffffff', roughness: 0.85, vertexColors: true, rim: RIM, surf: `${GLOW} float fs = smoothstep(0.55, 0.9, wn.y + (nz(vWp.xz * 0.3).r - 0.5) * 0.5); diffuseColor.rgb = mix(diffuseColor.rgb * vColor.rgb * 2.3 + vec3(0.016, 0.018, 0.026), vec3(0.56, 0.68, 0.88), fs); totalEmissiveRadiance += diffuseColor.rgb * vec3(0.30, 0.34, 0.48) * uDark.x; roughnessFactor = mix(roughnessFactor, 0.9, fs);` });
  const iron = mat({ color: '#3b4252', metalness: 0.8, roughness: 0.5, vertexColors: true, envMapIntensity: 1.4, rim: RIM });
  const warm = mat({ color: '#ffd9a0', emissive: '#ff8a2b', emissiveIntensity: 3.4, vertexColors: true });
  const feather = mat({ color: '#ffffff', roughness: 0.55, vertexColors: true, rim: ['#a9dcff', 0.7, 2.2], surf: 'diffuseColor.rgb *= vColor.rgb; totalEmissiveRadiance += vColor.rgb * vec3(0.05, 0.08, 0.13);' });

  // ---------- Shapes ----------
  const spireG = [0, 1, 2, 3].map((s) => { const n = 5 + (s % 2), t = s * 0.7, p = [[0.72, 0], [1, 0.16], [0.82, 0.55], [0.44, 0.86], [0, 1]].map(([r, y], i) => [r * (1 - 0.1 * ((s + i) % 2)), y]); const q = geo.lathe(p, n, 0.2); q.rotateY(t); return q; });
  const spire = (b, x, y, z, h, r, lean = 0.2, m = ice, tint = '#ffffff') => b.add(spireG[floor(rand() * 4)], m, [x, y, z], [(rand() - 0.5) * lean * 2, rand() * 6, (rand() - 0.5) * lean * 2], [r, h, r], tint);
  // Group of spires around the tallest one
  const spires = (b, x, z, h, r, n = 6, y = SEA - 0.4, m = ice, tint) => { spire(b, x, y, z, h, r * 0.42, 0.08, m, tint); for (let i = 1; i < n; i++) { const a = i * 2.4 + rand(), d = r * (0.4 + rand() * 0.6); spire(b, x + cos(a) * d, y, z + sin(a) * d, h * (0.3 + rand() * 0.45), r * (0.2 + rand() * 0.16), 0.3, m, tint); } };
  // Iceberg with a flat snow top. Returns the height of the top.
  const berg = (b, x, z, r, h, seed = 1, sx = 1, sz = 1) => {
    const n = 18, rad = (i) => r * (0.8 + 0.42 * vn(cos(i / n * TAU) * 1.4 + seed * 7, sin(i / n * TAU) * 1.4 + 3)), rows = [[1.12, -1.0], [1.02, 0.25], [0.99, 0.55], [0.9, 0.85], [0.86, 1]], pos = [];
    const P = (j, i) => { i %= n; const a = i / n * TAU, q = rad(i) * rows[j][0] * (1 + (hash(i + seed * 13, j) - 0.5) * 0.14), y = rows[j][1] * h * (j > 1 ? 0.86 + 0.28 * vn(i * 0.5 + seed, j * 0.4) : 1); return [cos(a) * q * sx, j ? y : -0.9, sin(a) * q * sz]; };
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const A = P(j, i), B = P(j, i + 1), D = P(j + 1, i + 1), F = P(j + 1, i); pos.push(...A, ...D, ...B, ...A, ...F, ...D); }
    const c = [0, h * 1.06, 0]; for (let i = 0; i < n; i++) { const A = P(4, i), B = P(4, i + 1), m = (q, k2) => [q[0] * k2, q[1] * k2 + c[1] * (1 - k2) + 0.05, q[2] * k2]; const A2 = m(A, 0.55), B2 = m(B, 0.55); pos.push(...A, ...B2, ...B, ...A, ...A2, ...B2, ...A2, ...c, ...B2); }
    b.add(geo.boxUV(geo.flat(geo.fromTris(pos), 0.45)), ice, [x, SEA, z]); return SEA + h;
  };
  const rockG = [3, 8, 14, 21].map((s) => geo.rock(s, 1, { detail: 2, cuts: 13, rough: 0.05 }));
  const icicleG = geo.lathe([[0, -1], [0.3, -0.62], [0.62, -0.25], [1, 0]], 5, 0.9);
  const icicle = (b, x, y, z, h, r, m = ice) => b.add(icicleG, m, [x, y, z], rand() * 6, [r, h, r]);
  const lantern = (b, lights, [x, y, z], s = 1) => {
    b.add(geo.tube([[0, 0, 0], [0.02, 0.8, 0], [0, 1.55, 0.02]], 0.05, 6, 6), wood, [x, y, z], 0, s); b.add(geo.tube([[0, 1.5, 0], [0.2, 1.62, 0], [0.36, 1.5, 0]], 0.03, 6, 5), iron, [x, y, z], 0, s);
    b.add(geo.lathe([[0, 0], [0.13, 0], [0.13, 0.04], [0, 0.04]], 8), iron, [x + 0.36 * s, y + 1.08 * s, z], 0, s); b.add(geo.lathe([[0, 0], [0.085, 0.02], [0.1, 0.14], [0.08, 0.26], [0, 0.28]], 8), warm, [x + 0.36 * s, y + 1.12 * s, z], 0, s); b.add(geo.lathe([[0.15, 0], [0.13, 0.04], [0.04, 0.12], [0, 0.13]], 8), iron, [x + 0.36 * s, y + 1.38 * s, z], 0, s);
    for (let i = 0; i < 4; i++) b.add(geo.cyl(0.012, 0.012, 0.3, 4), iron, [x + (0.36 + cos(i * 1.571 + 0.78) * 0.11) * s, y + 1.1 * s, z + sin(i * 1.571 + 0.78) * 0.11 * s], 0, s);
    b.add(geo.ball(0.3, 10, 6), snow, [x, y, z], 0, [s, s * 0.6, s]); lights.push([x + 0.36 * s, y + 1.25 * s, z, 3.4 * s, '#ff9a3c', 0.75], [x + 0.36 * s, y + 0.25, z, 3.2 * s, '#ff7a20', 0.22]);
  };
  const penguin = (() => {
    const BK = [0.030, 0.045, 0.085], WH = [0.86, 0.90, 0.98], OR = [1.0, 0.42, 0.06], b = new geo.Batch(), h = new geo.Batch();
    const body = geo.paint(geo.lathe([[0, 0.03], [0.2, 0.05], [0.31, 0.18], [0.34, 0.34], [0.3, 0.52], [0.21, 0.68], [0.13, 0.78], [0, 0.82]], 16, 1.4), (x, y, z) => (x > 0.09 + abs(z) * 0.25 && y < 0.72 ? (y > 0.6 ? [0.95, 0.72, 0.25] : WH) : BK));
    b.add(body, feather, [0, 0, 0], 0, [0.95, 1, 1]);
    for (const s of [-1, 1]) { b.add(geo.paint(geo.ball(0.2, 8, 8), () => BK), feather, [-0.02, 0.43, s * 0.33], [s * 0.32, 0, 0.1], [0.5, 1.2, 0.22]); b.add(geo.paint(geo.ball(0.1, 8, 5), () => OR), feather, [0.12, 0.03, s * 0.13], 0, [1.5, 0.4, 0.9]); }
    b.add(geo.paint(geo.cyl(0.09, 0.02, 0.2, 6), () => BK), feather, [-0.3, 0.06, 0], [0, 0, 1.0]);
    h.add(geo.paint(geo.ball(0.185, 14, 10), (x, y, z) => (x < 0.1 && abs(z) > 0.1 && y < 0.05 && y > -0.12 && x > -0.08 ? [1.0, 0.62, 0.12] : BK)), feather, [0, 0.1, 0]);
    h.add(geo.paint(geo.cyl(0.055, 0.008, 0.2, 7), () => OR), feather, [0.15, 0.09, 0], [0, 0, -PI / 2 - 0.12], [0.8, 1, 1]);
    for (const s of [-1, 1]) { h.add(geo.paint(geo.ball(0.04, 8, 6), () => WH), feather, [0.13, 0.15, s * 0.095]); h.add(geo.paint(geo.ball(0.022, 6, 5), () => [0, 0, 0]), feather, [0.16, 0.153, s * 0.105]); }
    const g = new THREE.Group(), q = new THREE.Group(); b.build(g); h.build(q); return { body: g.children[0].geometry, head: q.children[0].geometry };
  })();

  // ---------- Course edges: snow banks, ice blocks, and ice cliffs. They need the joints, so decorate() builds them ----------
  const key = (f) => `${f.when || ''}|${f.id || ''}`, isArch = (f) => f.rail === false && !f.id && f.poly.length === 4;
  // Sweep a profile [[outward, height], ...] along an edge
  const sweep = (b, m, e, prof, len, crease, wob, tint, capped = prof === BANK) => {
    const n0 = max(1, round(len / (prof === BANK ? 0.3 : 0.42))), ts = Array.from({ length: n0 + 1 }, (_, i) => i / n0), c = min(0.24, len * 0.45) / len, add = (q) => ts.some((w) => abs(w - q) < 0.02) || ts.push(q); // round caps at free ends
    if (e.c0) { add(c * 0.3); add(c); } if (e.c1) { add(1 - c); add(1 - c * 0.3); } ts.sort((p, q) => p - q);
    const n = ts.length - 1, pos = [], P = (i, r) => {
      const t = ts[i], cap = sqrt(min(1, min(e.c0 ? t / c : 1, e.c1 ? (1 - t) / c : 1))), x = e.a[0] + (e.b[0] - e.a[0]) * t, y = e.a[1] + (e.b[1] - e.a[1]) * t, z = e.a[2] + (e.b[2] - e.a[2]) * t, d = i === 0 ? e.m0 : i === n ? e.m1 : [e.nx, e.nz];
      const [o, h, wo = 0, wh = 0] = prof[r], q = o + (vn(x * wob + r * 5.3, z * wob + 9) - 0.5) * wo, v = h + (vn(x * wob + 40, z * wob + r * 3.1) - 0.5) * wh;
      const w = v > 0 && capped ? 0.12 + (q - 0.12) * (0.25 + 0.75 * cap) : q; return [x + d[0] * w, y + (v > 0 && capped ? v * (0.1 + 0.9 * cap) : v), z + d[1] * w];
    };
    for (let r = 0; r < prof.length - 1; r++) for (let i = 0; i < n; i++) { const A = P(i, r), B = P(i + 1, r), D = P(i + 1, r + 1), F = P(i, r + 1); pos.push(...A, ...B, ...D, ...A, ...D, ...F); }
    b.add(geo.boxUV(geo.flat(geo.fromTris(pos), crease)), m, undefined, undefined, undefined, tint);
  };
  const BANK = [[-0.13, -0.01, 0.05], [-0.045, 0.13, 0.05, 0.03], [0.03, 0.26, 0.04, 0.06], [0.14, 0.36, 0.08, 0.2], [0.3, 0.34, 0.14, 0.22], [0.45, 0.17, 0.24, 0.2], [0.53, -0.08, 0.32, 0.26], [0.44, -0.27, 0.2, 0.26], [0.2, -0.26]];
  const LIP = [[-0.07, 0.012], [0.03, 0.03, 0.03, 0.03], [0.13, -0.03, 0.06, 0.05], [0.17, -0.13, 0.08, 0.08], [0.08, -0.22]];
  const CURB = [[-0.03, 0.004], [0.05, -0.03], [0.36, -0.05, 0.05], [0.42, -0.13, 0.08], [0.3, -0.3]];
  const CLIFF = (o) => [[o, -0.12], [o + 0.06, -0.36, 0.3, 0.14], [o - 0.1, -0.62, 0.42, 0.2], [o + 0.04, -0.98, 0.5, 0.26], [o - 0.04, -1.3, 0.5, 0.2], [o + 0.26, -1.62, 0.5, 0.12], [o + 0.5, -2.2, 0.4]];
  const buildEdges = (C, view, base) => {
    const sets = new Map([['|', base]]), E = C.edges.filter((e) => e.f.kind !== 'lempeng'), out = (f) => { const q = key(f); if (!sets.has(q)) sets.set(q, new geo.Batch()); return sets.get(q); };
    const joint = (e, q) => { if (!q) return [e.nx, e.nz]; const d = 1 + e.nx * q.nx + e.nz * q.nz; return d < 0.45 ? [e.nx, e.nz] : [(e.nx + q.nx) / d, (e.nz + q.nz) / d]; };
    const close = (p, q) => hypot(p[0] - q[0], p[2] - q[2]) < 0.13 && abs(p[1] - q[1]) < 0.25;
    for (const e of E) { const p = E.find((q) => q !== e && close(q.b, e.a)), n = E.find((q) => q !== e && close(q.a, e.b)), same = (q) => q && q.open === e.open && q.f.surf === e.f.surf; e.m0 = joint(e, p); e.m1 = joint(e, n); e.c0 = !same(p); e.c1 = !same(n); }
    for (const e of E) {
      const len = hypot(e.b[0] - e.a[0], e.b[2] - e.a[2]), b = out(e.f), icy = e.f.surf === 'ice'; if (len < 0.05) continue;
      const at = (t, o, y) => [e.a[0] + (e.b[0] - e.a[0]) * t + e.nx * o, e.a[1] + (e.b[1] - e.a[1]) * t + y, e.a[2] + (e.b[2] - e.a[2]) * t + e.nz * o];
      if (isArch(e.f)) { sweep(b, snow, e, LIP, len, 1, 1.7); continue; }
      if (e.open) sweep(b, icy ? ice : snow, e, LIP, len, 1, 1.7); else if (!icy) sweep(b, snow, e, BANK, len, 1.1, 1.15);
      else {
        // Cut ice blocks. They stand where the ball bounces.
        sweep(b, ice, e, CURB, len, 0.3, 1.3); const n = max(1, round(len / 0.66)), ang = -atan2(e.b[2] - e.a[2], e.b[0] - e.a[0]), tl = atan2(e.b[1] - e.a[1], len);
        for (let i = 0; i < n; i++) { const h = 0.42 + rand() * 0.2, w = len / n - 0.035, t = (i + 0.5) / n; b.add(geo.box(w, h, 0.3, 0.05), block, at(t, 0.17 + rand() * 0.02, -0.08), [0, ang + (rand() - 0.5) * 0.07, tl], 1, ['#ffffff', '#d5f1ff', '#bfe9ff'][i % 3]); if (rand() < 0.5) b.add(geo.ball(0.5, 9, 6), snow, at(t, 0.19, h - 0.1), ang, [w * 0.92, 0.13 + rand() * 0.07, 0.32]); }
      }
      sweep(b, ice, e, CLIFF(e.open ? 0.1 : 0.3), len, 0.16, 1.9);
      for (let i = 0; i < len / 0.13; i++) { const s = rand(); if (s < 0.8) { const q = at(rand(), (e.open ? 0.1 : icy ? 0.36 : 0.36) + rand() * 0.06, e.open ? -0.17 : -0.2); icicle(b, ...q, 0.12 + s ** 3 * 1.7, 0.03 + s * 0.06); } }
    }
    // Ice bridges: thick at the ends, thin in the middle
    for (const f of C.floors) if (isArch(f)) {
      const [p0, p1, , p3] = f.poly, L = hypot(p1[0] - p0[0], p1[1] - p0[1]), W = hypot(p3[0] - p0[0], p3[1] - p0[1]), ux = (p1[0] - p0[0]) / L, uz = (p1[1] - p0[1]) / L, n = round(L / 0.5), pos = [];
      const P = (i, r) => { const t = i / n, a = 0.34 + 1.9 * abs(2 * t - 1) ** 3 + vn(i * 0.8 + p0[0], r) * 0.2, [o, h] = [[0, -0.02], [-0.1, -0.12], [-0.02, -0.12 - a * 0.45], [W * 0.28, -0.14 - a], [W * 0.72, -0.14 - a], [W + 0.02, -0.12 - a * 0.45], [W + 0.1, -0.12], [W, -0.02]][r], q = o + (vn(i * 1.3, r * 4 + p0[1]) - 0.5) * 0.12, x = p0[0] + ux * L * t - uz * q, z = p0[1] + uz * L * t + ux * q; return [x, f.y + f.sx * (x - f.ox) + f.sz * (z - f.oz) + h, z]; };
      for (let r = 0; r < 7; r++) for (let i = 0; i < n; i++) { const A = P(i, r), B = P(i + 1, r), D = P(i + 1, r + 1), F = P(i, r + 1); pos.push(...A, ...B, ...D, ...A, ...D, ...F); }
      const b = out(f); b.add(geo.boxUV(geo.flat(geo.fromTris(pos), 0.4)), ice); for (let i = 0; i < L * 3; i++) { const q = P(floor(rand() * n), rand() < 0.5 ? 2 : 5), s = rand(); icicle(b, q[0], q[1] + 0.05, q[2], 0.12 + s * s * 0.6, 0.03 + s * 0.04); }
    }
    for (const [q, b] of sets) if (q !== '|') b.build(view.groups.get(q).node);
  };

  // ---------- Course style ----------
  const plateM = new Map(), plateOf = (f) => { if (!plateM.has(f.at + '')) { const u = { uCen: { value: new THREE.Vector3(f.at[0], f.at[1], f.poly.length === 6 ? f.poly[0][0] - f.at[0] : 0) }, uHeat: { value: 0 } }, m = ground('plate', u); m.userData.heat = u.uHeat; m.userData.id = f.id; plateM.set(f.at + '', m); } return plateM.get(f.at + ''); };
  const snowball = (b, x, y, z, r) => { b.add(geo.rock(round(x * 3) + 9, r * 1.12, { detail: 2, cuts: 24, rough: 0.09 }), snow, [x, y + r * 0.7, z], rand() * 6); for (let i = 0; i < 7; i++) { const a = i * 0.9 + rand(); b.add(rockG[i % 4], i % 3 ? snow : ice, [x + cos(a) * r * 1.25, y + 0.05, z + sin(a) * r * 1.25], a, 0.1 + rand() * 0.12); } };
  const style = {
    floor: (surf, f) => (f.kind === 'lempeng' ? plateOf(f) : f.kind === 'timbunan' ? floorSnow : f.kind === 'celah' ? floorIce : floorM), side: null, sideDepth: 0.4,
    colors: { cup: '#ffe2a8', flag: '#ff5c7a', coin: '#ffc62e', danger: '#ff4a3a' },
    // A plate stands on a thin pillar of ice.
    under(b, f) {
      if (f.kind !== 'lempeng') return;
      const n = f.poly.length, [cx, cz] = f.at, rows = [[0.985, 0], [0.99, -0.2], [0.8, -0.42], [0.42, -0.8], [0.3, -1.3], [0.46, -2.2]], pos = [], P = (r, i) => { const q = f.poly[i % n], s = rows[r][0]; return [cx + (q[0] - cx) * s, f.y + rows[r][1], cz + (q[1] - cz) * s]; };
      for (let r = 0; r < 5; r++) for (let i = 0; i < n; i++) { const A = P(r, i), B = P(r, i + 1), D = P(r + 1, i + 1), F = P(r + 1, i); pos.push(...A, ...B, ...D, ...A, ...D, ...F); }
      b.add(geo.boxUV(geo.flat(geo.fromTris(pos), 0.3)), ice);
      for (let i = 0; i < 9; i++) { const q = f.poly[i % n], w = f.poly[(i + 1) % n], t = rand(); icicle(b, cx + (q[0] + (w[0] - q[0]) * t - cx) * 0.93, -0.18, cz + (q[1] + (w[1] - q[1]) * t - cz) * 0.93, 0.15 + rand() * 0.35, 0.05); }
    },
    rail() {},
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az], r = s.r;
      if (kind === 'bongkah') { b.add(geo.rock(6 + round(abs(s.ax) * 2), r * 1.16, { detail: 2, cuts: 11, rough: 0.03 }), ice, [p[0], p[1] + r * 0.72, p[2]], rand() * 6, [1, 1.12, 1]); for (let i = 0; i < 6; i++) { const a = i * 1.05 + rand(); b.add(rockG[i % 4], i % 2 ? snow : ice, [p[0] + cos(a) * r * 1.1, p[1] + 0.04, p[2] + sin(a) * r * 1.1], a, [0.16, 0.12, 0.16]); } }
      if (kind === 'kristal') { for (let i = 0; i < 7; i++) { const a = i * 0.898, d = i ? r * 0.62 : 0; b.add(spireG[i % 4], crystal, [p[0] + cos(a) * d, p[1] - 0.05, p[2] + sin(a) * d], [sin(a) * 0.4 * (i ? 1 : 0), a, -cos(a) * 0.4 * (i ? 1 : 0)], [r * 0.4, i ? 0.6 + rand() * 0.6 : 1.5, r * 0.4], i % 3 === 1 ? '#a884ff' : '#4fe0ff'); } }
      if (kind === 'bola-salju') snowball(b, ...p, r);
      if (kind === 'lentera') { b.add(rockG[1], ice, [p[0], p[1] + 0.1, p[2]], 1, [0.34, 0.3, 0.34]); lantern(b, [], [p[0], p[1] + 0.2, p[2]], 1); }
      return null;
    },
    // Ice dam in front of the closed channel
    wall(kind, s, len) {
      const g = new THREE.Group(), b = new geo.Batch(); if (kind !== 'bendung') return null;
      for (let i = 0; i < 6; i++) b.add(geo.box(len / 6 + 0.04, 0.75 + hash(i, 3) * 0.5, 0.34, 0.07), block, [(-0.5 + (i + 0.5) / 6) * len, -0.1, (i % 2) * 0.05], (hash(i, 7) - 0.5) * 0.2, 1, i % 2 ? '#bfeaff' : '#ffffff'); b.build(g); return g;
    },
    mover(m) {
      const g = new THREE.Group();
      if (m.kind === 'pinguin') {
        const p = new THREE.Group(), body = new THREE.Mesh(penguin.body, feather), head = new THREE.Mesh(penguin.head, feather); head.position.set(0.02, 0.74, 0); head.rotation.z = 0.9; p.add(body, head); body.castShadow = head.castShadow = true;
        p.rotation.z = -PI / 2 + 0.1; p.position.set(-0.55, 0.36, 0); p.scale.setScalar(1.28); const t = new THREE.Group(); t.add(p); g.add(t); let last = null, face = 0;
        g.userData.update = (dt, clock, st, o) => { const v = last === null ? 0 : (o.x - last) / max(dt, 0.001); last = o.x; if (abs(v) > 0.05) face = v > 0 ? 0 : PI; t.rotation.y += (face - t.rotation.y) * min(1, dt * 6); p.rotation.x = sin(V3.time * 7) * 0.09; head.rotation.y = sin(V3.time * 2.3) * 0.25; };
      }
      if (m.kind === 'muka-longsor') {
        const b = new geo.Batch(), heap = field((x, z) => { const e = 1 - min(1, abs(x) / 1.72) ** 3, f = step(-0.72, -0.1, z) * (1 - 0.8 * step(0.3, 2.6, z)); return 1.5 * e * f * (0.72 + 0.55 * vn(x * 1.5 + 5, z * 1.5)) + (vn(x * 4, z * 4 + 7) - 0.5) * 0.34 * e * f - 0.12; }, -1.72, 1.72, -0.75, 2.8, 26, 26).toNonIndexed(); b.add(heap, snow);
        for (let i = 0; i < 22; i++) { const x = (hash(i, 1) - 0.5) * 3, q = 0.09 + hash(i, 2) ** 2 * 0.3; b.add(rockG[i % 4], i % 4 === 1 ? ice : snow, [x, 0.04 + (i % 3 === 0 ? 0.9 * (1 - abs(x) / 2) : 0), -0.62 - hash(i, 3) * 0.5 + (i % 3 === 0 ? 0.6 : 0)], i, q); }
        b.build(g); g.visible = false; g.userData.update = (dt, t, st, o) => { g.visible = uAge.value > 0.7; g.position.y = max(0, tongue(o.x, o.z) - o.y); g.scale.setScalar(1 + 0.12 * step(3.6, 2, uAge.value) * sin(V3.time * 23)); };
      }
      return g;
    },
    strike(s) { const g = new THREE.Group(), r = new THREE.Mesh(geo.paint(geo.rock(31, 0.62, { detail: 2, cuts: 22, rough: 0.09 }), () => 1), s.x > 0 ? snow : ice); g.add(r, fx.glow('#bfe6ff', 3.4, 0.7)); return g; }
  };

  // ---------- Mountain behind the course ----------
  const PEAK = [3, 90], ridge = (x, y) => 1 - abs(vn(x, y) * 2 - 1);
  const mountain = (x, z) => {
    const dx = x - PEAK[0], dz = (z - PEAK[1]) * 1.05, d = hypot(dx, dz), a = atan2(dz, dx), w = (vn(x * 0.05, z * 0.05) - 0.5) * 8;
    let h = 47 * max(0, 1 - (d + w) / 50) ** 1.45; h += h * 0.24 * (ridge(a * 2.6 + 3, d * 0.03) - 0.5) * min(1, d / 11) + ridge(x * 0.11, z * 0.11) * 2.6 * min(1, h / 8);
    for (const [px, pz, ph, pr] of [[-46, 98, 27, 36], [58, 100, 31, 40], [-84, 86, 22, 34], [98, 88, 24, 38], [-22, 104, 27, 28], [30, 106, 29, 30]]) { const q = hypot(x - px, z - pz) + w; h = max(h, ph * max(0, 1 - q / pr) ** 1.3 * (0.8 + 0.4 * ridge(atan2(z - pz, x - px) * 2.2, q * 0.04))); }
    const gully = Math.exp(-(((x - 3 - sin(z * 0.09) * 1.5) / 6) ** 2)) * step(50, 62, z) * step(82, 68, z); // channel for the avalanche
    return h * (1 - gully * 0.2) + 2.6 * step(44, 58, z) - 3;
  };
  // Snow slope between the mountain and the last hole
  const tongue = (x, z) => { const u = step(27, 54, z), e = max(0, abs(x - 1.8 - sin(z * 0.2) * 0.8) - (8.5 + u * 15)); return -0.25 + 4.4 * u ** 1.5 + ((vn(x * 0.5, z * 0.42) - 0.5) * 1.5 + (ridge(x * 0.16 + 4, z * 0.3) - 0.5) * 1.1) * step(28, 34, z) - e * e * 0.55 - e * 0.4; };
  const field = (f, x0, x1, z0, z1, nx, nz) => {
    const g = new THREE.PlaneGeometry(1, 1, nx, nz), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = x0 + (p.getX(i) + 0.5) * (x1 - x0), z = z0 + (0.5 - p.getY(i)) * (z1 - z0); p.setXYZ(i, x, f(x, z), z); }
    g.computeVertexNormals(); return g;
  };

  let slideMesh, puffM;
  const backdrop = (root) => {
    // Sea: reflections of the sky, pancake ice, and light from the ice below the water line
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(520, 520).rotateX(-PI / 2), fxMat({
      transparent: false, depthWrite: true, side: THREE.FrontSide, uniforms: { uMap: k.floorU.uMap, uBox: k.floorU.uBox }, pars: `uniform sampler2D uMap; uniform vec4 uBox; ${aurora('auroraLite', 5, '0.10', false)} ${TWILIGHT}`,
      frag: `vec2 q = vWp.xz; float dist = length(vWp - cameraPosition), n1 = nz(q * 0.07 + uT * 0.006).r, n2 = nz(q * 0.19 - uT * 0.009).b; float rp = 1.0 / (1.0 + dist * 0.03);
        vec3 N = normalize(vec3((n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.22 * rp, 1.0, (nz(q.yx * 0.08 + uT * 0.005).r - 0.5) * 0.34)); vec3 R = reflect(-V, N); R.y = abs(R.y); float fr = 0.05 + 0.95 * pow(1.0 - sat(dot(N, V)), 4.0);
        col = vec3(0.004, 0.030, 0.060) + (twilight(R) * 0.9 + auroraLite(R, 0.5) * 1.1) * (fr * 0.85 + 0.12); col += uFogB.rgb * pow(sat(dot(R, uFogC.xyz)), 90.0) * 2.0;
        vec2 u = (q - uBox.xy) * uBox.zw; float de = texture2D(uMap, u).g * 2.0, inb = step(0.0, min(min(u.x, u.y), min(1.0 - u.x, 1.0 - u.y))); float sh = inb * pow(smoothstep(1.9, 0.0, de + (n2 - 0.5) * 0.8 * smoothstep(2.0, 1.2, de)), 1.6); col = mix(col, vec3(0.02, 0.36, 0.44) + n2 * 0.08, sh * 0.72);
        vec2 dr = q + vec2(uT * 0.05, 0.0); float mask = smoothstep(0.44, 0.60, nz(dr * 0.012 + 0.2).r + smoothstep(30.0, 90.0, dist) * 0.05), c1 = nz(dr * 0.030).g, c2 = nz(dr * 0.075 + 0.4).g; float pa = max(smoothstep(0.60, 0.54, c1 + (n2 - 0.5) * 0.12), smoothstep(0.52, 0.46, c2) * 0.9) * mask * (1.0 - sh), rim = max(smoothstep(0.10, 0.0, abs(c1 - 0.55)), smoothstep(0.10, 0.0, abs(c2 - 0.47))) * mask;
        col = mix(col, mix(vec3(0.10, 0.20, 0.36), vec3(0.28, 0.42, 0.64), n1) + vec3(0.12, 0.13, 0.14) * rim, pa); alpha = 1.0;`
    })); sea.position.set(0, SEA, 40); root.add(sea);

    const mount = new THREE.Mesh(field(mountain, -135, 140, 44, 128, 150, 52), mat({
      ...rk, normalScale: new THREE.Vector2(0.9, 0.9), color: '#ffffff', roughness: 0.95, envMapIntensity: 0.7, uniforms: { uSlide, uCrack }, pars: 'uniform float uSlide, uCrack;', rim: ['#7fa8ff', 0.3, 2.6],
      surf: `${GLOW} vec3 gn = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz); float mn = nz(vWp.xz * 0.05).r, fa = atan(vWp.z - 90.0, vWp.x - 3.0), m2 = nz(vec2(fa * 1.7, vWp.y * 0.012)).b, m3 = nz(vec2(fa * 3.9 + vWp.y * 0.01, vWp.y * 0.045)).r, rockK = smoothstep(0.03, -0.05, gn.y - 0.60 + (m2 - 0.5) * 0.55 + (m3 - 0.5) * 0.75) * smoothstep(5.0, 17.0, vWp.y + (m3 - 0.5) * 12.0); vec3 sc = mix(vec3(0.40, 0.53, 0.80), vec3(0.62, 0.72, 0.93), mn);
        // Path of the avalanche: the moving front, and the scar behind it
        float px = vWp.x - 3.0 - sin(vWp.z * 0.09) * 1.5, s = (83.0 - vWp.z) / 32.0 + (nz(vec2(px * 0.08, 0.3)).r - 0.5) * 0.25, wdt = 3.0 + s * 6.0 + (nz(vWp.zz * 0.06).r - 0.5) * 4.0, inP = smoothstep(wdt, wdt - 1.6, abs(px)) * smoothstep(-0.03, 0.02, s), ps = inP * smoothstep(0.0, 0.06, uSlide * 1.25 - s);
        float str = nz(vec2(px * 0.16, vWp.z * 0.02)).r; sc = mix(sc, mix(vec3(0.20, 0.31, 0.55), vec3(0.50, 0.62, 0.86), str), ps * 0.85); rockK = mix(rockK, smoothstep(0.50, 0.60, str) * 0.7, ps);
        float ck = smoothstep(0.5, 0.0, abs(s * 32.0 - 0.6 + (nz(vWp.xx * 0.13).b - 0.5) * 3.0)) * smoothstep(9.0, 6.0, abs(px)) * uCrack; sc *= 1.0 - ck * 0.8; rockK *= 1.0 - ck;
        // Crevasses across the lower slopes: a dark crack with a lit lip
        float cv = vWp.y * 0.34 + sin(vWp.x * 0.115 + 0.8) * 0.75 + sin(vWp.x * 0.29 + vWp.z * 0.1) * 0.24 + (nz(vWp.xz * 0.05).b - 0.5) * 0.22, cd = (fract(cv) - 0.5) / 0.34, cm = smoothstep(0.05, 0.75, sin(vWp.x * (0.27 + 0.07 * sin(floor(cv) * 3.1)) + floor(cv) * 2.6)) * smoothstep(16.0, 9.0, vWp.y) * (1.0 - ps), cw = 0.46 * cm;
        rockK *= 1.0 - cm * 0.6; sc = mix(sc, vec3(0.86, 0.90, 1.0), smoothstep(cw + 0.8, cw, cd) * step(cw, cd) * cm * 0.8); float cr = smoothstep(cw, cw * 0.5, abs(cd)) * cm; sc = mix(sc, mix(vec3(0.05, 0.20, 0.42), vec3(0.10, 0.50, 0.66), sat(cd / max(cw, 0.01) * 0.5 + 0.4)), cr); rockK *= 1.0 - cr;
        diffuseColor.rgb = mix(sc, vec3(0.055, 0.075, 0.125) * (0.7 + m2), rockK); normal = normalize(mix(nonPerturbedNormal, normal, 0.35 + rockK * 0.65)); totalEmissiveRadiance += diffuseColor.rgb * aurL * 0.6 + vec3(0.10, 0.45, 0.60) * ck * 0.5;`
    })); mount.receiveShadow = false; root.add(mount);

    // Glacier front and distant icebergs
    const far = new geo.Batch();
    for (let i = 0; i < 46; i++) { const x = -92 + i * 4.1 + rand() * 2; if (abs(x - 2.5) < 11) continue; const h = 4 + rand() * 5.5; far.add(rockG[i % 4], ice, [x, SEA + h * 0.25, 46 + sin(x * 0.12) * 3 + rand() * 3], rand() * 6, [2.6 + rand() * 1.4, h * 0.85, 2.6]); }
    for (const [x, z, h, r] of [[-26, 30, 13, 4.6], [29, 34, 16, 5.4], [-38, 12, 11, 4.4], [40, 14, 12, 5], [-19, 41, 9, 3.4], [21, 43, 8, 3], [-30, -14, 10, 4.4], [30, -12, 11, 4.8]]) spires(far, x, z, h, r, 7);
    for (const [x, z, r, h] of [[-22, 18, 5, 2.6], [24, 21, 5.6, 3.2], [-50, 28, 9, 6], [54, 30, 10, 7], [-28, -2, 5, 2.4], [22, 0, 4, 1.8], [8, -34, 9, 5], [-16, -38, 8, 4]]) berg(far, x, z, r, h, x);
    far.build(root, { cast: false, receive: false });
    // Ice floes that drift
    const fl = []; for (let i = 0; i < 90; i++) { const a = rand() * TAU, d = 13 + rand() ** 0.7 * 46, x = cos(a) * d, z = 13 + sin(a) * d * 0.95; if (abs(x) < 11 && z > -5 && z < 32) continue; fl.push([[x, SEA + 0.02, z], rand() * 6, [0.7 + rand() * 1.7, 0.16 + rand() * 0.16, 0.7 + rand() * 1.4]]); }
    geo.scatter(root, geo.lathe([[0.9, -1], [1.06, 0], [1, 0.8], [0.88, 1], [0, 1.05]], 7, 0.5), floeM, fl, { cast: false, receive: false });

    // Powder cloud of the avalanche. uAge is the time since the event started.
    const N = 230, fg = new THREE.InstancedBufferGeometry(), qd = new THREE.PlaneGeometry(1, 1); fg.index = qd.index; for (const q of ['position', 'uv', 'normal']) fg.setAttribute(q, qd.attributes[q]);
    fg.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N * 4 }, () => rand()), 4)); fg.instanceCount = N;
    puffM = fxMat({ uniforms: { uAge }, vpars: 'attribute vec4 seed; uniform float uAge; varying float vA; varying vec2 vR;', pars: 'varying float vA; varying vec2 vR;',
      vert: `float lag = seed.x * 1.5, t = uAge - 0.35 - lag * 0.75, u = sat(t / 2.35), run = u * (0.55 + 0.45 * u) * (1.0 - seed.x * 0.22); float z = mix(82.0, 15.0, run), sp = 2.5 + run * 13.0;
        float sl = smoothstep(50.0, 84.0, z), y = -0.5 + 35.0 * sl + 5.5 * smoothstep(27.0, 52.0, z) * (1.0 - sl); float bl = (0.8 + seed.y * 5.5) * (0.35 + run) * (1.0 + 0.45 * sin(uT * 2.4 + seed.w * 40.0));
        float still = max(uAge - 3.0, 0.0); vec3 c = vec3(3.0 + sin(z * 0.09) * 1.5 + (seed.z * 2.0 - 1.0) * sp, y + bl + still * (0.25 + seed.y * 0.5), z - still * 1.2);
        float s = (2.4 + seed.w * 3.2) * (0.6 + run * 1.15) * (1.0 + still * 0.22); vA = step(0.0, t) * smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(2.9, 5.2, uAge + seed.y * 0.8)) * mix(1.0, 0.62, run); vR = seed.xz + vec2(uT * 0.02 * (seed.w - 0.5), 0.0);
        p = c + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x * 1.25 + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * s; M = mat4(1.0);`,
      frag: `vec2 q = (vUv - 0.5) * 2.0; float n = nz(vUv * 0.42 + vR + vec2(0.0, -uT * 0.05)).r * 0.6 + nz(vUv * 1.1 + vR.yx).b * 0.4, d = 1.0 - length(q); alpha = smoothstep(0.08, 0.5, d + (n - 0.5) * 1.1) * vA * 0.9 * smoothstep(3.0, 9.0, length(vWp - cameraPosition)); if (alpha < 0.004) discard;
        float l = sat(0.42 + dot(q, vec2(0.45, 0.42)) + (n - 0.5) * 1.7); col = mix(vec3(0.17, 0.27, 0.50), mix(vec3(0.62, 0.72, 0.95), vec3(1.15, 0.84, 0.86), l), l * l * (3.0 - 2.0 * l));` });
    slideMesh = new THREE.Mesh(fg, puffM); slideMesh.frustumCulled = false; slideMesh.renderOrder = 922; root.add(slideMesh);

    const haze = []; for (let i = 0; i < 22; i++) { const a = rand() * TAU, d = 26 + rand() * 40; haze.push([cos(a) * d, SEA + 1 + rand() * 2.2, 14 + sin(a) * d, 9 + rand() * 11]); } root.add(fx.puffs(haze, { light: '#8fb2e6', dark: '#27406e', bright: 0.8, alpha: 0.34 }));
    root.add(fx.particles({ n: 420, size: 0.075, box: [34, 14, 44], center: [0, 5.5, 12], vel: [-0.9, -0.95, 0.35], wander: 0.6, color: '#cfe4ff', color2: '#ffffff', bright: 0.75, shape: 'flake' }));
  };

  // ---------- Scenery props ----------
  const igloo = (b, lights, x, y, z, R, turn) => {
    const m0 = geo.matrix([x, y, z], turn);
    for (let r = 0; r < 6; r++) { const f0 = r * 0.25, f = f0 + 0.125, q = cos(f) * R, n = max(5, round(TAU * q / (R * 0.36))); for (let i = 0; i < n; i++) { const a = (i + (r % 2) * 0.5) / n * TAU; if (r < 2 && cos(a) > 0.9) continue; b.add(geo.box(TAU * q / n * 0.95, 0.25 * R * 0.94, 0.2, 0.045), r % 2 ? snow : block, m0.clone().multiply(geo.matrix([cos(a) * q, sin(f0) * R, sin(a) * q], PI / 2 - a)).multiply(geo.matrix([0, 0, 0], [-f, 0, 0])), 0, 1, ['#ffffff', '#dfefff', '#cfe6ff'][(i * 7 + r) % 3]); } }
    b.add(geo.ball(R * 0.16, 10, 6), snow, m0.clone().multiply(geo.matrix([0, R * 0.99, 0], 0, [1.6, 0.6, 1.6]))); b.add(geo.ball(R * 0.9, 18, 10), warm, m0);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * PI; b.add(geo.box(0.36 * R, 0.17, 0.28 * R, 0.04), snow, m0.clone().multiply(geo.matrix([R * (0.92 + j * 0.27), sin(a) * R * 0.44, cos(a) * R * 0.38])).multiply(geo.matrix([0, 0, 0], [PI / 2 - a, PI / 2, 0]))); }
    b.add(geo.box(0.06, R * 0.4, R * 0.62, 0.02), warm, m0.clone().multiply(geo.matrix([R * 1.02, 0, 0])));
    const d = new THREE.Vector3(R * 1.75, R * 0.3, 0).applyMatrix4(m0); lights.push([d.x, d.y, d.z, R * 3.6, '#ff8a2e', 0.7], [x, y + R * 0.6, z, R * 4.2, '#ff8a2e', 0.28]);
  };
  // Hull: sections along the keel. s runs from the stern (0) to the bow (1).
  const ship = (b, lights, m0, L = 12, W = 3.8) => {
    const wide = (s) => W / 2 * min(1, 0.62 + s * 1.6) * sqrt(max(0, 1 - max(0, (s - 0.45) / 0.55) ** 2.2)), top = (s) => 1.9 + 1.7 * (2 * s - 0.86) ** 2, ns = 26, nu = 9, T = (g, m, p, r, s, c) => b.add(g, m, m0.clone().multiply(geo.matrix(p, r, s)), 0, 1, c);
    const P = (i, j, sd) => { const s = i / ns, u = j / nu, t = top(s); return [(s - 0.5) * L + (s > 0.8 ? (1 - u) * (s - 0.8) * 5 : 0), t * (1 - u), sd * wide(s) * (1 - u ** 3 * 0.75) * (1 + sin(u * PI) * 0.14)]; };
    for (const sd of [-1, 1]) { const pos = [], uv = []; for (let i = 0; i < ns; i++) for (let j = 0; j < nu; j++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, c]) => [...P(a, c, sd), a / ns * L * 0.5, c / nu * 1.4]), t = sd > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; for (const h of t) { pos.push(...q[h].slice(0, 3)); uv.push(q[h][3], q[h][4]); } } b.add(geo.flat(geo.fromTris(pos, uv), 0.8), wood, m0, 0, 1, '#c98f74'); }
    for (const sd of [-1, 1]) for (const [dy, r] of [[0.02, 0.09], [-0.42, 0.06]]) b.add(geo.tube(Array.from({ length: 12 }, (_, i) => { const q = P(i / 11 * ns, 0, sd); return [q[0], q[1] + dy, q[2] * 1.02]; }), r, 30, 6), wood, m0, 0, 1, '#8a5a48');
    const deck = []; for (let i = 0; i < ns; i++) { const A = P(i, 0, -1), B = P(i, 0, 1), D = P(i + 1, 0, 1), F = P(i + 1, 0, -1); for (const q of [A, B, D, F]) q[1] -= 0.42; deck.push(...A, ...B, ...D, ...A, ...D, ...F); } b.add(geo.fromTris(deck), snow, m0);
    T(geo.box(2.5, 1.5, W * 0.66, 0.08), wood, [-L * 0.39, 2.1, 0], 0, 1, '#b57f66'); T(geo.box(2.8, 0.16, W * 0.76, 0.05), wood, [-L * 0.39, 3.6, 0]); T(geo.ball(1, 14, 7), snow, [-L * 0.39, 3.74, 0], 0, [1.45, 0.26, W * 0.4]);
    for (const z of [-0.8, 0, 0.8]) { T(geo.box(0.1, 0.52, 0.5, 0.03), warm, [-L * 0.39 - 1.24, 2.6, z]); T(geo.box(0.12, 0.62, 0.05, 0.01), iron, [-L * 0.39 - 1.26, 2.55, z]); }
    for (const sd of [-1, 1]) for (const x of [-0.7, 0.05, 0.8]) { T(geo.box(0.46, 0.46, 0.1, 0.03), warm, [-L * 0.39 + x, 2.6, sd * W * 0.325]); T(geo.box(0.05, 0.54, 0.12, 0.01), iron, [-L * 0.39 + x, 2.56, sd * W * 0.327]); T(geo.box(0.62, 0.07, 0.16, 0.02), wood, [-L * 0.39 + x, 2.5, sd * W * 0.33]); }
    const mast = (x, h, r) => { T(geo.cyl(r, r * 0.6, h, 9), wood, [x, 1.2, 0], 0, 1, '#a87a62'); T(geo.cyl(r * 1.5, r * 1.5, 0.16, 9), iron, [x, 2.2, 0]); }; mast(0.4, 8.6, 0.17); mast(3.4, 3.4, 0.16);
    T(geo.cyl(0.1, 0.06, 5.6, 7), wood, [0.4, 7.4, 2.8], [-PI / 2 + 0.12, 0, 0]); T(geo.cyl(0.09, 0.06, 4.2, 7), wood, [2.6, 2.3, -1.5], [0.4, 0.3, 1.2]); T(geo.cyl(0.14, 0.05, 3.6, 7), wood, [L * 0.5 + 0.3, 3.6, 0], [0, 0, -1.12]); T(geo.lathe([[0.3, 0], [0.42, 0.1], [0.46, 0.6], [0.4, 0.6], [0.36, 0.12]], 10), wood, [0.4, 8.2, 0]);
    for (const [a, c, sg] of [[[0.4, 9.6, 0], [L * 0.5 + 1.8, 4.9, 0], 0.5], [[0.4, 9.5, 0], [-L * 0.45, 3.9, 0], 0.7], [[0.4, 8, 0], [-0.6, 1.9, 1.7], 0.1], [[0.4, 8, 0], [1.2, 1.9, 1.7], 0.1], [[0.4, 8, 0], [-0.6, 1.9, -1.7], 0.1], [[0.4, 8, 0], [1.2, 1.9, -1.7], 0.1]]) { const [g, p] = rope(a, c, sg, 0.025, 9); b.add(g, iron, m0); for (const q of p.slice(1, -1)) if (rand() < 0.75) T(icicleG, ice, q, 0, [0.03, 0.18 + rand() * 0.3, 0.03]); }
    for (let i = 0; i < 26; i++) { const s = 0.1 + rand() * 0.8, q = P(s * ns, 0, rand() < 0.5 ? 1 : -1); T(icicleG, ice, [q[0], q[1] - 0.02, q[2] * 1.05], 0, [0.05, 0.2 + rand() * 0.6, 0.05]); }
    const w = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m0).toArray(); lights.push([...w(-L * 0.39 - 1.5, 2.8, 0), 4.6, '#ff8a2e', 0.8], [...w(-L * 0.39, 2.8, W * 0.4), 4.2, '#ff8a2e', 0.6], [...w(-L * 0.39, 2.8, -W * 0.4), 4.2, '#ff8a2e', 0.6]);
    lantern(b, lights, w(L * 0.36, 3.1, 0.4), 1.3);
  };
  const frozenFall = (b, x, z, w, y0, h, ang = 0) => { for (let j = 0; j < 3; j++) for (let i = 0; i < w * 2.4; i++) { const t = (i + rand()) / (w * 2.4) - 0.5, q = 0.26 + rand() * 0.26, d = (j - 1) * 0.5 - abs(t) * 0.7, hh = h * (0.62 + rand() * 0.45) * (1 - abs(t) * 0.35); b.add(icicleG, block, [x + cos(ang) * t * w + sin(ang) * d, y0 - j * 0.5 + rand() * 0.3, z - sin(ang) * t * w + cos(ang) * d], rand() * 6, [q, hh, q], ['#ffffff', '#b8ecff', '#9fe2ff'][i % 3]); } };
  const arch = (b, x0, x1, z, y, h, r, seed) => { b.add(geo.tube([[x0, SEA - 1, z], [x0 + (x1 - x0) * 0.04, y * 0.55, z + 0.3], [x0 + (x1 - x0) * 0.2, y + h * 0.7, z], [(x0 + x1) / 2, y + h, z - 0.3], [x1 - (x1 - x0) * 0.2, y + h * 0.7, z], [x1 - (x1 - x0) * 0.04, y * 0.55, z + 0.3], [x1, SEA - 1, z]], (t) => r * (0.75 + 1.3 * abs(t - 0.5) + 0.35 * vn(t * 9 + seed, seed)), 30, 7), ice); for (let i = 0; i < 34; i++) { const t = 0.2 + rand() * 0.6, s = rand() ** 2; icicle(b, x0 + (x1 - x0) * t, y + h * (1 - (2 * t - 1) ** 2 * 0.9) - r * 0.4, z + (rand() - 0.5) * r, 0.35 + s * 1.9, 0.08 + s * 0.12); } };

  // ---------- Holes ----------
  // Surface map: r is the signed distance to the border between snow (below 0.5) and ice (above 0.5).
  const surfMap = (C) => {
    const [x0, z0, x1, z1] = C.bounds, S = 8, w = Math.ceil((x1 - x0) * S), h = Math.ceil((z1 - z0) * S), kind = new Int8Array(w * h), d = [0, 1].map(() => new Float32Array(w * h).fill(99)), fl = C.floors.filter((f) => !f.when && f.kind !== 'lempeng');
    const inside = (p, x, z) => p.every((a, i) => { const q = p[(i + 1) % p.length]; return (q[0] - a[0]) * (z - a[1]) - (q[1] - a[1]) * (x - a[0]) >= -0.01; });
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let best = -99; for (const f of fl) { const x = x0 + (i + 0.5) / S, z = z0 + (j + 0.5) / S; if (!inside(f.poly, x, z)) continue; const y = C.height(f, x, z); if (y > best + 1e-6) { best = y; kind[j * w + i] = f.surf === 'ice' ? 2 : 1; } } if (kind[j * w + i]) d[kind[j * w + i] - 1][j * w + i] = 0; }
    for (const a of d) { const rel = (q, di, dj, c) => { const i = q % w + di, j = floor(q / w) + dj; if (i >= 0 && j >= 0 && i < w && j < h) a[q] = min(a[q], a[j * w + i] + c); }; for (let q = 0; q < w * h; q++) { rel(q, -1, 0, 1); rel(q, 0, -1, 1); rel(q, -1, -1, 1.414); rel(q, 1, -1, 1.414); } for (let q = w * h - 1; q >= 0; q--) { rel(q, 1, 0, 1); rel(q, 0, 1, 1); rel(q, 1, 1, 1.414); rel(q, -1, 1, 1.414); } }
    const o = new Uint8Array(w * h * 4); for (let q = 0; q < w * h; q++) o[q * 4] = max(0, min(255, 127.5 + (d[0][q] - d[1][q]) / S * 63.75));
    const t = new THREE.DataTexture(o, w, h, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; own.push(t); return t;
  };
  const surf = [], M4 = new THREE.Matrix4(), M5 = new THREE.Matrix4();

  const decorate = (i, C, g, cv) => {
    const b = new geo.Batch(), lights = [], birds = [];
    surf[i] = surfMap(C); buildEdges(C, cv, b);
    for (const s of C.segs) if (s.kind === 'lentera') lights.push([s.ax + 0.36, s.ya + 1.45, s.az, 3.6, '#ff9a3c', 0.8], [s.ax + 0.36, s.ya + 0.2, s.az, 3.4, '#ff7a20', 0.25]);
    const stand = (x, y, z, s = 1) => birds.push({ x, y, z, s, yaw: rand() * 6, hop: rand() * 6, up: 0 });
    let dam = null, wreck = null, roof = null;
    if (i === 0) {
      const y = berg(b, 9.4, 6.6, 3.5, 2.1, 3, 1, 1.25); igloo(b, lights, 9.8, y - 0.02, 5.6, 1.3, 2.7); lantern(b, lights, [8, y, 7.6], 1.25);
      stand(7.6, y + 0.02, 6.2); stand(7.4, y + 0.02, 5.2, 0.85); stand(7.8, y, 8.8, 0.95); const y2 = berg(b, 0.9, 20.2, 3.5, 2, 5, 1.1, 1); igloo(b, lights, 0.5, y2, 20.4, 1.5, 1.85); igloo(b, lights, 2.9, y2 - 0.04, 21.4, 0.95, 2.2); lantern(b, lights, [-1.7, y2, 19], 1.3); stand(-0.7, y2 + 0.03, 18, 1); stand(0.1, y2 + 0.05, 17.6, 0.8); stand(1.9, y2 + 0.05, 18.1, 1.05); stand(2.8, y2 + 0.02, 18.6, 0.9);
      const y3 = berg(b, -12.6, 11.6, 2.8, 1.5, 9, 1, 1.3); stand(-11, y3 + 0.03, 10.6, 0.95); stand(-11.4, y3 + 0.05, 12, 0.8); stand(-11.2, y3 + 0.04, 13, 1);
      spires(b, 5, 25.4, 8, 2.2, 7); spires(b, -13.4, 21.6, 8.4, 2.4, 7); spires(b, -13.6, 6, 5, 1.7, 6); spires(b, 12.6, 14.6, 7.4, 2.2, 7); spires(b, -6.2, 27.6, 6, 2.2, 6); spires(b, -5.6, 0.8, 1.9, 1, 5); berg(b, -0.8, 27.4, 3, 1.3, 12); spires(b, 7.2, -0.6, 2.4, 1.1, 5);
    } else if (i === 1) {
      const cols = ['#46dcff', '#8f7bff', '#5cf0e0', '#c07bff'], cr = (x, z, h, r, c, y = SEA) => { for (let j = 0; j < 7; j++) { const a = j * 0.9 + rand(), d = j ? r * (0.5 + rand() * 0.5) : 0; b.add(spireG[j % 4], crystal, [x + cos(a) * d, y - 0.2, z + sin(a) * d], [sin(a) * 0.36 * (j ? 1 : 0), a, -cos(a) * 0.36 * (j ? 1 : 0)], [r * 0.34, h * (j ? 0.4 + rand() * 0.4 : 1), r * 0.34], cols[(c + (j % 3 === 2 ? 1 : 0)) % 4]); } lights.push([x, y + h * 0.4, z, h * 2 + 2, cols[c], 0.34]); };
      for (const [x, z, h, r] of [[-10.6, 4, 7, 2.6], [-11.4, 9.5, 10, 3], [-11.2, 15.4, 9, 2.6], [-11.4, 21.6, 11, 3], [-8.4, 28, 9, 2.8], [11.6, 5, 8, 2.6], [12.4, 11, 11, 3], [11, 17, 10, 2.8], [9.4, 22.8, 10, 2.8], [7, 29, 9, 2.6]]) spires(b, x, z, h, r, 7);
      roof = new THREE.Group(); const rb = new geo.Batch(); arch(rb, -11.5, 12, 8.4, 6.8, 3, 0.95, 1); arch(rb, -11, 11, 16, 6.8, 3.2, 1.05, 5); arch(rb, -10.6, 9.6, 23.4, 7, 3, 1, 9); rb.build(roof); g.add(roof);
      cr(-5.6, 6.6, 2.8, 1, 0); cr(-5.4, 11.8, 2.2, 0.85, 1); cr(-8.9, 15.2, 2.6, 1, 2); cr(4.1, 9.4, 2, 0.9, 3); cr(5.6, 17.4, 3.4, 1.2, 0); cr(5.6, 22.6, 2.6, 1, 1); cr(-6.2, 25.6, 3, 1.1, 3); cr(-4.8, 1.4, 1.9, 0.8, 1); cr(5.2, 0.6, 2.2, 0.9, 2); cr(9, 9, 3, 1.1, 1);
      berg(b, 0, 36.6, 7, 7.4, 4, 1.3, 0.7); frozenFall(b, 0, 31.4, 10, 6.4, 8.6); for (let j = 0; j < 11; j++) { const x = (j - 5) * 1.25; b.add(rockG[j % 4], ice, [x, 6.9 - abs(x) * 0.12 + (j % 2) * 0.35, 32.3 + abs(x) * 0.1], j * 1.3, [1.35, 1.25 + (j % 3) * 0.3, 1.5]); } lights.push([0, 2.5, 30.6, 15, '#38d6ff', 0.4]);
      const y = berg(b, -9.4, 12.4, 1.4, 1.5, 6); stand(-9, y + 0.05, 12, 0.95); stand(-9.4, y + 0.05, 13, 0.8);
    } else {
      berg(b, -11.6, 8.2, 2.2, 1.35, 8, 0.9, 1.6); spires(b, -13.4, 12, 6.4, 2, 7);
      wreck = new THREE.Group(); const sb = new geo.Batch(), sl = []; ship(sb, sl, geo.matrix([0, 0, 0], [0, -0.42, 0]).multiply(geo.matrix([0, 0, 0], [-0.13, 0, 0.05]))); sb.build(wreck); wreck.add(fx.glows(sl, 0.12)); wreck.position.set(-2.8, -0.35, 33.4); g.add(wreck);
      const y = berg(b, 8.6, 8.6, 2.7, 1.9, 5, 0.8, 1.4); stand(7.4, y + 0.02, 7.4); stand(7.2, y + 0.04, 8.8, 0.85); stand(7.6, y + 0.03, 10, 1); stand(8.4, y + 0.05, 9.4, 0.8);
      stand(-10.4, -0.3, 6.6, 0.9); stand(-10.5, -0.3, 7.7, 1); stand(-10.3, -0.32, 9.4, 0.85);
      spires(b, 8, 17.2, 7.4, 2.2, 7); spires(b, -9.8, 19.8, 6.4, 2, 6); spires(b, 8.8, 25, 9, 2.6, 7); spires(b, -8.6, 26.8, 8, 2.4, 7); spires(b, 5.6, 1, 2.2, 1, 5); spires(b, -6, -1.4, 1.8, 0.9, 5); berg(b, 13.6, 12, 2.6, 3.4, 7);
      const t = new THREE.Mesh(field(tongue, -13, 17, 27.8, 56, 60, 56), snow); t.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(t.geometry.attributes.position.count * 3).fill(1), 3)); t.receiveShadow = true; g.add(t);
      // Blocks that close the channel until the avalanche breaks them
      dam = new THREE.Group(); const q = new geo.Batch(); for (let j = 0; j < 26; j++) { const z = 14.4 + hash(j, 1) * 5.2, x = -1.7 + (hash(j, 2) - 0.5) * 2.1; q.add(j % 4 === 3 ? spireG[j % 4] : rockG[j % 4], ice, [x, j % 4 === 3 ? -0.9 : -0.35 + hash(j, 5) * 0.5, z], [hash(j, 3) - 0.5, j, hash(j, 4) - 0.5], j % 4 === 3 ? [0.35, 1.7 + hash(j, 6), 0.35] : 0.55 + hash(j, 6) * 0.35); } q.build(dam); g.add(dam);
    }
    b.build(g); if (lights.length) g.add(fx.glows(lights, 0.12));
    // Penguins
    const IM = [penguin.body, penguin.head].map((q) => { const m = new THREE.InstancedMesh(q, feather, birds.length); m.castShadow = true; m.frustumCulled = false; g.add(m); return m; });
    const slide = C.movers.find((m) => m.kind === 'pinguin');
    if (slide) { // Polished groove that shows where the penguin slides
      const w = slide.motion[0].to[0] + 1.3, m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.9).rotateX(-PI / 2), fxMat({ frag: `float y = abs(vUv.y - 0.5) * 2.0, x = min(vUv.x, 1.0 - vUv.x) * ${w.toFixed(1)}; float gr = smoothstep(0.10, 0.0, abs(y - 0.62)) + smoothstep(0.55, 0.0, y) * 0.35 * nz(vec2(vUv.x * 0.9, vUv.y * 0.8)).b; float ch = smoothstep(0.10, 0.03, abs(fract(vUv.x * ${(w / 0.9).toFixed(1)} + y * 0.28 * sign(vUv.x - 0.5)) - 0.5)) * step(y, 0.5) * smoothstep(2.6, 0.4, x); alpha = (gr * 0.34 + ch * 0.5) * smoothstep(0.0, 0.35, x); col = vec3(0.70, 0.92, 1.0);` }));
      m.position.set(slide.x + slide.motion[0].to[0] / 2, 0.02, slide.z); m.renderOrder = 903; g.add(m);
    }
    const mine = [...plateM.values()].filter((m) => C.floors.some((f) => f.kind === 'lempeng' && plateM.get(f.at + '') === m)); let joy = 0, real = -1, broke = false, sprayT = 0, quake = 0;
    const late = i === 2 ? cv.parts.filter((p) => p.when === 'longsor') : [];
    return {
      update(dt, t, st, v) {
        // The kit fades objects between the camera and the player's ball. Stop that while the ball is behind the camera.
        const E = k.G.uEye.value, cp = v.camera.position; if ((E.x - cp.x) * (v.cam.x - cp.x) + (E.y - cp.y) * (v.cam.y - cp.y) + (E.z - cp.z) * (v.cam.z - cp.z) < 0.5 * v.cam.dist * v.cam.dist) E.w = 0;
        const e = C.hole.event, on = e && st.flags[e.flag] !== undefined, near = e && st.round === e.round - 1, clock = on ? t - st.flags[e.flag] : -1;
        // The hole clock stops between rounds, so the snow settles in real time.
        real = !on ? -1 : clock < 3 ? clock : max(clock, real + dt); const age = real; uAge.value = age; uCrack.value += ((near || (on && age < 1) ? 1 : 0) - uCrack.value) * min(1, dt * 2); const to = on ? step(0.3, 2.3, age) * 1.0 : 0; uSlide.value = on ? max(uSlide.value, to) : 0;
        slideMesh.visible = on && age < 6.2;
        // Sign in the round before: small slides behind the green
        if (near && (sprayT += dt) > 1.7) { sprayT = 0; quake = 1; const x = -5 + rand() * 8; v.debris.add([x, 1.6, 31], 7, '#7fb4dc', v.time); for (let q = 0; q < 3; q++) v.bursts.add([-6 + rand() * 7, 2.6 + rand() * 1.4, 31.4], v.time, { n: 22, color: '#dfeaff', color2: '#ffffff', speed: 0.9, up: 0.4, size: 0.3, life: 1.3, bright: 0.9 }); v.cam.shake = max(v.cam.shake, 0.09); }
        quake *= Math.exp(-dt * 2.4);
        for (const m of mine) { const u = m.userData.heat, n = st.uses?.[m.userData.id] || 0; u.value += ((n ? 1 : 0) - u.value) * min(1, dt * 5); }
        if (roof) roof.visible = v.mode !== 'over' || v.camera.position.y < 7; // the high camera looks down through the roof
        if (dam) { const q = on ? step(1.9, 2.7, age) : 0; dam.position.y = -4.4 * q; dam.rotation.z = q * 0.25; dam.visible = q < 0.98; if (on && age > 1.9 && age < 3 && !broke) { broke = true; for (const z of [15, 17, 19]) { v.bursts.add([-1.7, 0.6, z], v.time, { n: 46, color: '#bfeeff', color2: '#ffffff', speed: 3.6, up: 5.5, size: 0.24, life: 1, bright: 1.6 }); v.debris.add([-1.7, 0.4, z], 12, '#a8dcf4', v.time); } v.cam.shake = max(v.cam.shake, 0.7); } if (!on) broke = false; }
        if (wreck) { const q = on ? step(1.6, 2.9, age) : 0; wreck.rotation.x = -0.24 * q; wreck.rotation.y = 0.1 * q; wreck.position.set(-2.8 - 0.5 * q, -0.35 - 0.75 * q + (on && age < 3 ? sin(age * 31) * 0.05 * step(1.2, 1.7, age) : 0), 33.4 - 1.5 * q); wreck.rotation.z = sin(v.time * 26) * 0.012 * quake; }
        // New parts wait until the avalanche arrives.
        for (const p of late) { const q = on ? step(1.9, 2.5, age) : 0; p.node.position.y = (1 - q) * -3; p.node.visible = q > 0.01; }
        if (on && age > 0.3 && age < 3.2) { v.cam.shake = max(v.cam.shake, 0.16 + 0.22 * step(0.6, 2.2, age)); sprayT += dt; if (sprayT > 0.12 && age > 1.5) { sprayT = 0; const z = max(14, 46 - 31.6 * step(0.7, 3.3, age)); v.bursts.add([3.2, 0.8, z], v.time, { n: 12, color: '#dcebff', color2: '#ffffff', speed: 3, up: 4, size: 0.34, life: 0.9, bright: 0.8 }); } }
        // Penguins turn to the nearest moving ball, else to the player's ball.
        joy *= Math.exp(-dt * 0.9); const act = v.balls.filter((q) => q.on);
        birds.forEach((p, j) => {
          let q = v.balls[v.me], best = 1e9; for (const w of act) { const d = hypot(w.x - p.x, w.z - p.z) - (w.moving ? 30 : 0); if (d < best) { best = d; q = w; } }
          const want = q ? -atan2(q.z - p.z, q.x - p.x) : p.yaw; p.yaw += Math.atan2(sin(want - p.yaw), cos(want - p.yaw)) * min(1, dt * 3.2); const near2 = q?.moving ? step(12, 5, hypot(q.x - p.x, q.z - p.z)) : 0, jump = abs(sin(v.time * 6.5 + p.hop)) * (0.34 * joy + 0.1 * near2), sway = sin(v.time * 1.4 + p.hop) * 0.05;
          M4.copy(geo.matrix([p.x, p.y + jump, p.z], [0, p.yaw, 0], p.s)).multiply(M5.makeRotationX(sway)); IM[0].setMatrixAt(j, M4); M4.multiply(M5.makeTranslation(0.02, 0.74, 0)).multiply(M5.makeRotationY(sin(v.time * 0.8 + p.hop * 3) * 0.22)); IM[1].setMatrixAt(j, M4);
        });
        IM[0].instanceMatrix.needsUpdate = IM[1].instanceMatrix.needsUpdate = true;
      },
      onEvent(e, v) {
        if (e.k === 'crack') { v.st.uses = { ...v.st.uses, [e.id]: e.n }; v.bursts.add([e.x, 0.1, e.z], v.time, { n: 16, color: '#d6f6ff', speed: 1.6, up: 1.8, size: 0.12, life: 0.5, spread: 0.6, bright: 1.5 }); }
        if (e.k === 'sink') joy = 1; if (e.k === 'coin' || e.k === 'knock') joy = max(joy, 0.6);
        if (e.k === 'strike') { const q = [e.x, C.top(e.x, e.z) + 0.3, e.z]; v.bursts.add(q, v.time, { n: 60, color: '#dcecff', color2: '#ffffff', speed: 4.6, up: 5, size: 0.42, life: 1.1, bright: 0.9 }); }
      }
    };
  };

  return {
    sky: SKY, soft: true, sun: { dir: [0.78, 0.5, 0.36], color: '#ffbda4', intensity: 4.3 }, hemi: { sky: '#6a97f5', ground: '#2f7f9c', intensity: 0.85 }, env: 0.65,
    fog: { color: '#193462', sunColor: '#a8627c', density: 0.0072, height: 0.02, falloff: 0.3, base: -2, start: 18, max: 0.9 },
    look: { exposure: 1.05, bloom: 0.2, contrast: 0.66, saturation: 1.12, tilt: 0.3, focus: 0.42, vignette: 0.7, grain: 0, rays: 0, rayThreshold: 9, shadowTint: [0.93, 0.98, 1.1], lightTint: [1.03, 1, 0.98] },
    debris: '#b9dcf2', splash: { color: '#7fe0ff', color2: '#ffffff', size: 0.24, bright: 1.6 },
    enter(i, v) { uSurf.value = surf[i]; uSlide.value = 0; v.dim([1, 0.62, 1][i]); if (own.length) v.world.textures.push(...own.splice(0)); },
    eventCam: { x: 1.2, y: 11, z: 22, yaw: PI / 2, pitch: 0.04, dist: 30 },
    // Glass, chimes, and sleigh bells in a slow Lydian mode.
    music: {
      bpm: 88, swing: 0.12, root: 57, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 0, 4, 1, 5, 5, 1, 4],
      layers: [
        { v: 'glass', p: '0---------------', o: 0, g: 0.12, pan: -0.2 }, { v: 'glass', p: '4---------------', o: 0, g: 0.09, pan: 0.25 }, { v: 'pad', p: '2---------------', o: -1, g: 0.05 },
        { v: 'chime', p: ['0...4...7...4...', '2...4...8.....7.', '0...4...9...7...', '..4...2...7.....'], o: 1, g: 0.075, pan: 0.35 }, { v: 'bell', p: ['................', '........b...9...', '................', '....7.....4.....'], o: 1, g: 0.04, pan: -0.4 },
        { v: 'bass', p: '0-----0---4-----', o: -2, g: 0.14 }, { v: 'shaker', p: '0.000.0.0.000.00', g: 0.06, pan: 0.15 }, { v: 'kick', p: '0.......0.0.....', g: 0.14 },
        { v: 'flute', p: ['4-----2-0-------', '................', '7---6-4-2-------', '................'], o: 1, g: 0.05 }, { v: 'pluck', p: ['0.4.7.4.0.4.8.4.', '0.4.7.9.7.4.2.4.'], o: 0, g: 0.05, pan: -0.3, at: 1 }, { v: 'wood', p: '..0...0...0..00.', o: 1, g: 0.05, at: 1 }, { v: 'snare', p: '....0.......0...', g: 0.06, at: 1 }
      ]
    },
    style, backdrop, decorate
  };
}
