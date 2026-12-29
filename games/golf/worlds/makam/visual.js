// Makam Pasir: a dark tomb that sand fills. Shafts of sunlight fall through holes in the roof. Style and scenery only. Rules are in course.js.
const SUN = [-0.55, 0.8, 0.12];
const GY = -1.15, ROOF = 20, HUB = [0, 9.7]; // sand level, roof height, center of the event
const F = 'putar';

const SKY = /* glsl */`
vec3 sky(vec3 d) {
  float h = d.y; vec3 c = mix(vec3(0.150, 0.082, 0.040), vec3(0.012, 0.010, 0.018), smoothstep(-0.05, 0.55, h));
  c = mix(c, vec3(0.34, 0.19, 0.085), smoothstep(0.0, -0.5, h));
  vec2 q = d.xz / max(h, 0.08), f = abs(fract(q * vec2(0.9, 0.7) + 0.2) - 0.5);
  return c + vec3(9.0, 6.4, 3.4) * smoothstep(0.17, 0.12, max(f.x, f.y)) * smoothstep(0.2, 0.45, h);
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, maps, rand } = k;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ---------- Light: a map of the sunlit places on the ground. Floors, props, dust, and beams all read the same map ----------
  const BOX = [-32, -16, 64, 96], MW = 384, MH = 576;
  // pools: [x, z, width, length, turn, strength]. r: sunlight, g: soft light around it
  const lightMap = (pools) => {
    const A = new Float32Array(MW * MH * 2), D = new Uint8Array(MW * MH * 4), n = (x, z) => Math.sin(x * 3.1 + z * 1.7) * Math.sin(z * 2.6 - x * 1.3) * 0.13 + Math.sin(x * 7.3 - z * 4.1) * 0.06;
    for (const [px, pz, w, l, a, s = 1] of pools) {
      const c = Math.cos(a), q = Math.sin(a), R = Math.hypot(w, l) / 2 + 6, u = (v, o, z, m) => clamp(Math.floor(((v - o) / z) * m), 0, m - 1);
      for (let j = u(pz - R, BOX[1], BOX[3], MH); j <= u(pz + R, BOX[1], BOX[3], MH); j++) for (let i = u(px - R, BOX[0], BOX[2], MW); i <= u(px + R, BOX[0], BOX[2], MW); i++) {
        const x = BOX[0] + ((i + 0.5) / MW) * BOX[2] - px, z = BOX[1] + ((j + 0.5) / MH) * BOX[3] - pz, dx = Math.abs(x * c + z * q) - w / 2, dz = Math.abs(-x * q + z * c) - l / 2;
        const d = Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) + n(x + px, z + pz), o = (j * MW + i) * 2;
        A[o] = Math.max(A[o], s * ss(0.2, -0.14, d)); A[o + 1] += s * Math.exp(-Math.max(d + 0.3, 0) / 1.5) * Math.min(1, (w * l) / 7);
      }
    }
    for (let i = 0; i < MW * MH; i++) { D[i * 4] = A[i * 2] * 255; D[i * 4 + 1] = Math.min(1, A[i * 2 + 1]) * 255; }
    const t = new THREE.DataTexture(D, MW, MH, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  };

  // ---------- Signs: own invented picture writing, as a height map (r: sharp, g: soft) ----------
  const signs = () => {
    const S = 128, cv = document.createElement('canvas'); cv.width = S * 8; cv.height = S * 4;
    const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 0.085; c.lineCap = c.lineJoin = 'round';
    const L = (...p) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); }, P = (...p) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.fill(); }, O = (x, y, r, a = 0, b = 6.3) => { c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); }, B = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); };
    const list = [
      () => { O(0.5, 0.32, 0.2); L(0.3, 0.62, 0.2, 0.9); L(0.5, 0.64, 0.5, 0.92); L(0.7, 0.62, 0.8, 0.9); }, () => { L(0.1, 0.35, 0.3, 0.2, 0.5, 0.35, 0.7, 0.2, 0.9, 0.35); L(0.1, 0.6, 0.3, 0.45, 0.5, 0.6, 0.7, 0.45, 0.9, 0.6); L(0.1, 0.85, 0.9, 0.85); },
      () => { B(0.5, 0.55, 0.2); B(0.5, 0.26, 0.11); for (const s of [-1, 1]) { L(0.5, 0.5, 0.5 + s * 0.3, 0.34, 0.5 + s * 0.36, 0.2); L(0.5, 0.6, 0.5 + s * 0.38, 0.6); L(0.5, 0.68, 0.5 + s * 0.3, 0.86); } }, () => { L(0.3, 0.1, 0.3, 0.9); L(0.7, 0.1, 0.7, 0.9); for (const y of [0.25, 0.5, 0.75]) L(0.3, y, 0.7, y); },
      () => { O(0.5, 0.42, 0.3, 0.2, 2.94); B(0.5, 0.26, 0.09); L(0.5, 0.72, 0.5, 0.92); }, () => P(0.36, 0.12, 0.64, 0.12, 0.6, 0.28, 0.8, 0.5, 0.62, 0.9, 0.38, 0.9, 0.2, 0.5, 0.4, 0.28),
      () => { O(0.5, 0.5, 0.36, 0, 5); O(0.52, 0.5, 0.17, 1, 6.6); }, () => { L(0.5, 0.95, 0.5, 0.1); for (const y of [0.2, 0.36, 0.52, 0.68]) { L(0.5, y + 0.12, 0.26, y); L(0.5, y + 0.12, 0.74, y); } },
      () => P(0.1, 0.9, 0.1, 0.7, 0.25, 0.7, 0.25, 0.5, 0.4, 0.5, 0.4, 0.28, 0.6, 0.28, 0.6, 0.5, 0.75, 0.5, 0.75, 0.7, 0.9, 0.7, 0.9, 0.9), () => { O(0.5, 0.72, 0.42, 3.8, 5.62); O(0.5, 0.12, 0.42, 0.66, 2.48); B(0.5, 0.42, 0.11); for (const x of [0.3, 0.5, 0.7]) L(x, 0.7, x, 0.9); },
      () => { L(0.5, 0.9, 0.5, 0.5); for (const x of [0.2, 0.4, 0.6, 0.8]) L(x, 0.12, x, 0.42); L(0.2, 0.42, 0.8, 0.42); }, () => { L(0.15, 0.8, 0.3, 0.6, 0.5, 0.78, 0.7, 0.58, 0.78, 0.3); B(0.76, 0.22, 0.12); },
      () => { P(0.2, 0.1, 0.8, 0.1, 0.5, 0.5); P(0.5, 0.5, 0.8, 0.9, 0.2, 0.9); }, () => { for (let i = 0; i < 6; i++) L(0.5, 0.5, 0.5 + Math.cos(i * 1.047 + 0.52) * 0.4, 0.5 + Math.sin(i * 1.047 + 0.52) * 0.4); },
      () => { O(0.5, 0.45, 0.38, 0.35, 2.79); L(0.5, 0.75, 0.5, 0.12, 0.76, 0.42, 0.5, 0.46); }, () => { O(0.32, 0.3, 0.17); L(0.45, 0.42, 0.85, 0.86); L(0.66, 0.66, 0.8, 0.52); L(0.77, 0.78, 0.9, 0.66); },
      () => { for (const x of [0.22, 0.5, 0.78]) B(x, 0.35, 0.1); L(0.12, 0.65, 0.88, 0.65); L(0.25, 0.85, 0.75, 0.85); }, () => { P(0.12, 0.3, 0.5, 0.42, 0.86, 0.2, 0.6, 0.66, 0.3, 0.6); L(0.45, 0.62, 0.4, 0.9); L(0.58, 0.6, 0.6, 0.9); },
      () => { O(0.5, 0.3, 0.34, 0.1, 3.04); L(0.5, 0.64, 0.5, 0.9); L(0.3, 0.9, 0.7, 0.9); B(0.5, 0.24, 0.13); }, () => L(0.85, 0.15, 0.15, 0.15, 0.15, 0.85, 0.85, 0.85, 0.85, 0.36, 0.38, 0.36, 0.38, 0.62, 0.62, 0.62),
      () => { P(0.1, 0.5, 0.4, 0.25, 0.75, 0.5, 0.4, 0.75); P(0.7, 0.5, 0.92, 0.3, 0.92, 0.7); }, () => { O(0.45, 0.34, 0.24, 2.6, 6.6); L(0.68, 0.4, 0.6, 0.8, 0.3, 0.86); L(0.4, 0.6, 0.6, 0.6); },
      () => { L(0.5, 0.92, 0.5, 0.5); P(0.5, 0.1, 0.62, 0.34, 0.5, 0.55, 0.38, 0.34); P(0.14, 0.24, 0.4, 0.42, 0.44, 0.58, 0.2, 0.5); P(0.86, 0.24, 0.6, 0.42, 0.56, 0.58, 0.8, 0.5); }, () => { L(0.18, 0.92, 0.18, 0.2, 0.82, 0.2, 0.82, 0.92); L(0.38, 0.92, 0.38, 0.45, 0.62, 0.45, 0.62, 0.92); },
      () => { B(0.5, 0.2, 0.12); P(0.3, 0.38, 0.7, 0.38, 0.6, 0.7, 0.4, 0.7); L(0.42, 0.7, 0.36, 0.94); L(0.58, 0.7, 0.66, 0.94); L(0.3, 0.42, 0.1, 0.24); L(0.7, 0.42, 0.9, 0.24); }, () => { O(0.3, 0.5, 0.18); O(0.7, 0.5, 0.18); L(0.1, 0.12, 0.9, 0.12); L(0.1, 0.88, 0.9, 0.88); },
      () => { L(0.5, 0.94, 0.5, 0.3); O(0.32, 0.3, 0.18, 3.14, 6.28); O(0.68, 0.3, 0.18, 3.14, 6.28); L(0.3, 0.7, 0.7, 0.7); }, () => { for (const y of [0.2, 0.42, 0.64, 0.86]) L(0.5 - y * 0.4, y, 0.5 + y * 0.4, y); },
      () => { P(0.5, 0.08, 0.66, 0.5, 0.5, 0.92, 0.34, 0.5); B(0.14, 0.5, 0.07); B(0.86, 0.5, 0.07); }, () => { O(0.5, 0.5, 0.36); B(0.5, 0.5, 0.13); L(0.5, 0.14, 0.5, 0.02); L(0.5, 0.86, 0.5, 0.98); },
      () => { L(0.14, 0.3, 0.4, 0.14, 0.4, 0.86, 0.14, 0.7); L(0.86, 0.3, 0.6, 0.14, 0.6, 0.86, 0.86, 0.7); }, () => { L(0.2, 0.15, 0.8, 0.85); L(0.8, 0.15, 0.2, 0.85); B(0.5, 0.16, 0.08); B(0.5, 0.84, 0.08); }
    ];
    list.forEach((f, i) => { c.save(); c.translate((i % 8) * S + S * 0.09, Math.floor(i / 8) * S + S * 0.09); c.scale(S * 0.82, S * 0.82); f(); c.restore(); });
    const W = cv.width, H = cv.height, src = c.getImageData(0, 0, W, H).data; let a = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) a[i] = src[i * 4];
    for (let pass = 0; pass < 2; pass++) for (const [s, m, o, e] of [[1, W, W, H], [W, H, 1, W]]) { const b = new Float32Array(W * H); for (let j = 0; j < e; j++) for (let i = 0; i < m; i++) { let v = 0; for (let q = -3; q <= 3; q++) v += a[j * o + ((i + q + m) % m) * s]; b[j * o + i * s] = v / 7; } a = b; }
    const D = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { D[i * 4] = src[i * 4]; D[i * 4 + 1] = a[i]; D[i * 4 + 3] = 255; }
    const t = new THREE.DataTexture(D, W, H, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  };

  // ---------- Shared shader code ----------
  const CK = { uCk: { value: null }, uCb: { value: new THREE.Vector4(BOX[0], BOX[1], 1 / BOX[2], 1 / BOX[3]) }, uSw: { value: new THREE.Vector4(HUB[0], HUB[1], 1, 0) }, uFr: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uAw: { value: 0 } };
  const GL = { uGl: { value: signs() } }, SD = { uSd: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 0)) } };
  // flo: the ground point that the sunbeam through w reaches. The roof can turn around the hub.
  const LIGHT = /* glsl */`
uniform sampler2D uCk; uniform vec4 uCb, uSw;
vec2 flo(vec3 w) { vec2 q = w.xz - uFogC.xz / uFogC.y * w.y - uSw.xy; return vec2(q.x * uSw.z + q.y * uSw.w, -q.x * uSw.w + q.y * uSw.z) + uSw.xy; }
vec4 ckAt(vec3 w) { return texture2D(uCk, (flo(w) - uCb.xy) * uCb.zw); }
`;
  const PARS = LIGHT + /* glsl */`
uniform vec4 uFr[6]; uniform float uAw;
vec3 firelight(vec3 w, vec3 n) { float s = 0.0; for (int i = 0; i < 6; i++) { vec3 d = uFr[i].xyz - w; float l = dot(d, d); s += uFr[i].w / (0.5 + l) * (0.35 + 0.65 * sat(dot(n, d) / sqrt(l + 0.01))); } return vec3(0.10, 0.42, 1.25) * s * (0.88 + 0.12 * sin(uT * 9.0 + w.x) * sin(uT * 5.3)); }
`;
  const RELIEF = /* glsl */`
uniform sampler2D uGl;
vec4 sign_(vec2 p, vec2 gx, vec2 gy) { vec2 c = floor(p), f = fract(p); float h = floor(fract(sin(dot(c, vec2(12.99, 78.23))) * 437.5) * 32.0); return textureGrad(uGl, (vec2(mod(h, 8.0), floor(h / 8.0)) + vec2(f.x, 1.0 - f.y)) / vec2(8.0, 4.0), gx, gy); }
// Presses the signs into the surface. p: place in cells. Returns the sign mask.
float carve(inout vec3 n, vec3 vp, vec2 p, float deep) {
  vec2 a = dFdx(p), b = dFdy(p), s = vec2(8.0, -4.0); vec3 dx = dFdx(vp), dy = dFdy(vp); float det = a.x * b.y - a.y * b.x; if (abs(det) < 1e-9) return 0.0;
  vec4 h = sign_(p, a / s, b / s); vec3 T = (dx * b.y - dy * a.y) / det, B = (dy * a.x - dx * b.x) / det;
  float hx = sign_(p + vec2(0.03, 0.0), a / s, b / s).g - h.g, hy = sign_(p + vec2(0.0, 0.03), a / s, b / s).g - h.g;
  n = normalize(n + deep / 0.03 * (hx * T / dot(T, T) + hy * B / dot(B, B))); return h.r;
}`;
  const GLOW = 'vec4 ck_ = ckAt(vWp); totalEmissiveRadiance += diffuseColor.rgb * (vec3(1.0, 0.58, 0.26) * ck_.g * 0.36 + firelight(vWp, wn) * 1.5);';
  // Sunlight reaches a surface only below a hole in the roof.
  const lit = (m) => { const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old(s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= mix(0.05, 1.0, ckAt(vWp).r);')); }; return m; };
  const wrap = (make) => ({ surf = '', pars = '', uniforms = {}, ...o }) => lit(make({ ...o, uniforms: { ...CK, ...uniforms }, pars: PARS + pars, surf: `${surf}\n${GLOW}` }));
  const M = wrap(mat), FM = wrap(floorMat);

  // ---------- Materials ----------
  const RIM = ['#ffc58a', 0.35, 3], batu = maps('batu', 0.75, 'cn'), pasirN = k.tex('pasir_n.webp', { repeat: 0.62 }), N2 = (v) => new THREE.Vector2(v, v);
  const TONE = 'float g1 = nz(vWp.xz * 0.043 + vWp.y * 0.05).r, g2 = nz(vWp.xz * 0.29 + vWp.y * 0.21).b; float lu = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));';
  const DUSTY = 'float st_ = smoothstep(0.7, 0.96, wn.y) * smoothstep(0.42, 0.62, g2 * 0.6 + g1 * 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.325, 0.175), st_ * 0.75); diffuseColor.rgb *= 0.42 + 0.58 * smoothstep(-1.5, 0.5, vWp.y);';
  const stone = M({ ...batu, normalScale: N2(1.3), color: '#ffffff', vertexColors: true, roughness: 0.88, rim: RIM, surf: `${TONE} diffuseColor.rgb = mix(vec3(lu), diffuseColor.rgb, 0.82) * (0.62 + 0.62 * g1); ${DUSTY}` });
  // Carved stone: signs from the uv attribute (4 units for uv 1), old paint in the cuts.
  const ukir = (cell, o = {}) => M({
    ...batu, normalScale: N2(0.9), color: '#ffffff', vertexColors: true, roughness: 0.85, rim: RIM, uniforms: { ...GL }, vpars: 'varying vec2 vG;', vert: 'vG = uv;', pars: `${RELIEF} varying vec2 vG;`,
    surf: `${TONE} diffuseColor.rgb = mix(vec3(lu), diffuseColor.rgb, 0.82) * (0.66 + 0.58 * g1);
      if (${o.top ? 'wn.y > 0.7' : 'abs(wn.y) < 0.75'}) { vec2 gp = vG * ${(4 / cell).toFixed(3)}; float cut = carve(normal, -vViewPosition, gp, ${(0.085 * cell).toFixed(4)}); float row = abs(fract(gp.y) - 0.5) * 2.0; float ln = smoothstep(0.93, 0.965, row);
        vec3 paint = mix(vec3(0.03, 0.10, 0.34), vec3(0.62, 0.36, 0.09), step(0.55, fract(floor(gp.x) * 0.37 + floor(gp.y) * 0.61)));
        float pt_ = cut * smoothstep(0.36, 0.54, g2) * ${(o.paint ?? 0.7).toFixed(2)}, fo_ = pt_ * step(0.55, paint.r * 1.0) * ${(o.foil ?? 0).toFixed(2)}; diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - cut * 0.6), mix(paint, vec3(1.0, 0.66, 0.24), fo_), pt_); metalnessFactor = fo_; roughnessFactor = mix(roughnessFactor, 0.3, fo_); diffuseColor.rgb *= 1.0 - ln * 0.55; totalEmissiveRadiance += vec3(0.10, 0.45, 1.5) * cut * uAw * (0.5 + 0.5 * sin(uT * 3.0 - vWp.y * 1.5 + floor(gp.x))); wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); }
      ${DUSTY}`, ...o.more
  });
  const relief = ukir(0.62), reliefBig = ukir(1.5), frieze = ukir(0.36, { paint: 0.95 }), reliefWall = ukir(3.4), band = ukir(0.52, { paint: 1, foil: 0.9 }), ringTop = ukir(1.62, { paint: 0.9, top: true });
  // Metal, blue stone, and glowing crystal are one material, so they need one draw call. The tint selects the part.
  const trim = M({ color: '#ffffff', vertexColors: true, roughness: 0.3, envMapIntensity: 1.2, rim: ['#ffd890', 0.55, 2.6], surf: `float g2 = nz(vWp.xz * 0.35 + vWp.y * 0.3).b, fl_ = nz(vWp.xz * 0.9 + vWp.y * 0.7).b, isG = step(vColor.b, vColor.r), isC = step(0.9, vColor.b) * (1.0 - isG);
      diffuseColor.rgb = mix(mix(vColor.rgb, vec3(0.9, 0.62, 0.2), smoothstep(0.66, 0.72, fl_) * 0.6), vColor.rgb, isG) * (0.72 + 0.45 * g2) * (1.0 - isC * 0.8); metalnessFactor = mix(0.1, 1.0, isG); roughnessFactor = 0.2 + 0.32 * g2;
      totalEmissiveRadiance += mix(vec3(0.02, 0.10, 0.42) * (0.25 + uAw), vec3(0.20, 0.10, 0.02) * (0.35 + 0.65 * sat(wn.y)), isG) + vec3(0.05, 0.55, 2.0) * isC;` });
  const gold = { trim, tint: '#ffb648' }, lapis = { trim, tint: '#123a9c' }, crystal = { trim, tint: '#0000ff' };
  const A = (b, g, m, p, r, s, t) => b.add(g, m.trim || m, p, r, s, m.tint || t);
  const hoard = M({ color: '#d8902e', metalness: 1, roughness: 0.34, envMapIntensity: 1.2, surf: 'vec2 hp = vWp.xz * 0.62 + vWp.y * 0.2; float hc = nz(hp).g, hx = nz(hp + vec2(0.006, 0.0)).g - hc, hy = nz(hp + vec2(0.0, 0.006)).g - hc; normal = normalize(normal + (viewMatrix * vec4(hx, 0.0, hy, 0.0)).xyz * 9.0); diffuseColor.rgb *= 1.15 - 0.8 * hc; totalEmissiveRadiance += vec3(0.12, 0.055, 0.01) * (1.0 - hc);' });

  // Color of deep sand with long ripples. mk: ball tracks
  const TONE_S = 'vec3 sandTone(vec2 p, float mk) { float a = nz(p * 0.043).r, b = nz(p * 0.29).b, rip = sin(p.x * 2.6 + p.y * 8.5 + nz(p * 0.09).r * 16.0 + b * 3.0) * 0.5 + 0.5; return vec3(0.74, 0.46, 0.22) * (0.70 + 0.36 * a + 0.3 * (b - 0.5) + 0.26 * rip * (1.0 - mk)) * (1.0 - mk * 0.5); }\n';
  // Floor slabs with joints, sand drifts, and a painted border. band: 1 on wide floors
  const SLAB = (band) => `${TONE}
      vec2 sp = vWp.xz / vec2(1.62, 1.18); sp.x += mod(floor(sp.y), 2.0) * 0.5 + nz(vec2(floor(sp.y) * 0.17, 0.3)).a * 0.3; vec2 sf = fract(sp), si = floor(sp);
      float jd = min(min(sf.x, 1.0 - sf.x) * 1.62, min(sf.y, 1.0 - sf.y) * 1.18) + (g2 - 0.5) * 0.05, jt = smoothstep(0.05, 0.012, jd), tn = fract(sin(dot(si, vec2(12.99, 78.23))) * 437.5);
      diffuseColor.rgb = mix(vec3(lu), diffuseColor.rgb, 0.62) * vec3(0.69, 0.68, 0.73) * (0.66 + 0.22 * tn + 0.36 * g1); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.185, 0.095), jt * 0.8) * (0.86 + 0.14 * smoothstep(0.03, 0.16, jd)); roughnessFactor = 0.62 + 0.3 * g2;
      ${band ? `float bn = smoothstep(0.20, 0.215, de) * smoothstep(0.545, 0.53, de), gln = max(smoothstep(0.03, 0.012, abs(de - 0.20)), smoothstep(0.03, 0.012, abs(de - 0.55))), zz = abs(fract((vWp.x + vWp.z) * 1.35) - 0.5) * 2.0, tr = step(zz, (de - 0.2) / 0.35), wear = smoothstep(0.30, 0.46, g2 * 0.7 + g1 * 0.35);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.022, 0.075, 0.27), vec3(0.30, 0.17, 0.065), tr), bn * wear * 0.9); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.58, 0.18), gln * wear); metalnessFactor = gln * wear * 0.85; roughnessFactor = mix(roughnessFactor, 0.32, gln * wear);` : ''}
      float sd = 9.0; for (int i = 0; i < 3; i++) if (uSd[i].z > 0.0) sd = min(sd, (length((vWp.xz - uSd[i].xy) / uSd[i].zw) - 1.0) * min(uSd[i].z, uSd[i].w));
      float dr = max(smoothstep(0.5, -0.02, sd + (g2 - 0.5) * 0.7), smoothstep(0.42, 0.0, dw + (g2 - 0.42) * 0.8 + 0.06) * 0.85); vec3 snd = sandTone(vWp.xz, 0.0); totalEmissiveRadiance += snd * vec3(0.10, 0.075, 0.06) * dr;
      diffuseColor.rgb = mix(diffuseColor.rgb, snd, dr); roughnessFactor = mix(roughnessFactor, 0.95, dr); metalnessFactor *= 1.0 - dr; normal = normalize(mix(normal, nonPerturbedNormal, dr * 0.8));`;
  const slabMat = (band) => FM({ ...batu, normalScale: N2(0.8), color: '#ffffff', roughness: 0.8, envMapIntensity: 0.6, uniforms: SD, pars: `uniform vec4 uSd[3];${TONE_S}`, surf: SLAB(band) });
  const floorA = slabMat(true), floorB = slabMat(false);
  const sand = FM({ normalMap: pasirN, normalScale: N2(1.9), color: '#ffffff', roughness: 0.95, soft: true, ao: 0.3, pars: TONE_S, surf: 'diffuseColor.rgb = sandTone(vWp.xz, marks); totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 0.075, 0.06); float gli = nz(vWp.xz * 1.9).a; totalEmissiveRadiance += vec3(1.0, 0.7, 0.3) * step(0.985, gli) * 0.25 * ckAt(vWp).r;' });
  for (const m of [floorA, floorB, sand]) m.userData.flat = true; // floor tops need no shadow of their own
  // Sand that fills the hall. It flows slowly.
  const desert = M({ normalMap: pasirN, normalScale: N2(1.6), color: '#ffffff', roughness: 0.96, surf: `float g1 = nz(vWp.xz * 0.02 + uT * 0.0012).r, g2 = nz(vWp.xz * 0.12 - uT * 0.004).b, g3 = nz(vWp.xz * 0.45 + vec2(uT * 0.012, 0.0)).b;
      diffuseColor.rgb = vec3(0.47, 0.295, 0.155) * (0.55 + 0.55 * g1 + 0.35 * g2); diffuseColor.rgb *= 0.86 + 0.24 * g3; totalEmissiveRadiance += vec3(1.0, 0.7, 0.3) * step(0.986, nz(vWp.xz * 1.3).a) * 0.3 * ckAt(vWp).r;` });

  // ---------- Shapes ----------
  const shiftUV = (g, u, v = 0) => { const a = g.attributes.uv.array; for (let i = 0; i < a.length; i += 2) { a[i] += u; a[i + 1] += v; } return g; };
  const memo = new Map(), once = (key, f) => { if (!memo.has(key)) memo.set(key, f()); return memo.get(key); };
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const TINT = ['#fff6ea', '#e9d8c4', '#d6c2ac', '#f4e2c8', '#c9b6a4'];
  // Stone block with one of 6 sign offsets. The origin is the center of the bottom.
  const block = (b, m, pos, rot, [w, h, d], c = 0.04, tint = pick(TINT)) => { const q = Math.max(0.3, Math.round(w * 4) / 4), i = Math.floor(rand() * 6); A(b, once(`b${q},${h},${d},${c},${i}`, () => shiftUV(geo.box(q, h, d, c), i * 1.37, i * 0.73)), m, pos, rot, [w / q, 1, 1], tint); };
  // Profile [[x, y], ...] pulled along a length. The origin is the middle.
  const PROFILE = [[-0.15, 0], [0.15, 0], [0.135, 0.17], [0.15, 0.22], [0.185, 0.28], [0.185, 0.34], [-0.185, 0.34], [-0.185, 0.28], [-0.15, 0.22], [-0.135, 0.17]];
  const bar = (len, s = [1, 1]) => { const q = Math.max(0.12, Math.round(len * 10) / 10), i = Math.floor(rand() * 4); return [once(`r${q},${s},${i}`, () => shiftUV(geo.extrude(PROFILE.map(([x, y]) => [x * s[0], y * s[1]]), q - 0.03, 0.014), i * 1.31)), len / q]; };
  const pyramid = (w, h) => once(`p${w},${h}`, () => { const g = geo.lathe([[0, 0], [w * 0.707, 0], [0, h]], 4, 0.2); g.rotateY(Math.PI / 4); return g; });
  const taper = (w0, w1, h, i = 0) => once(`t${w0},${w1},${h},${i}`, () => { const g = geo.lathe([[0, 0], [w0 * 0.707, 0], [w1 * 0.707, h], [0, h]], 4, 0.2); g.rotateY(Math.PI / 4); return shiftUV(geo.boxUV(g), i * 1.37); });
  const obelisk = (b, [x, y, z], w, h, turn = 0, i = 0) => { block(b, stone, [x, y - 0.1, z], turn, [w * 1.7, 0.22, w * 1.7]); A(b, taper(w, w * 0.7, h, i), relief, [x, y + 0.1, z], turn); A(b, pyramid(w * 0.74, w * 0.95), gold, [x, y + 0.1 + h, z], turn); };
  // Pillar: bundle shaft with carved signs, rings, and an open flower on top. cut: height of a broken pillar
  const pillarGeo = (h, r, cut) => once(`c${h},${r},${cut}`, () => {
    const pts = [[0, 0], [r * 1.5, 0], [r * 1.5, 0.35], [r * 1.38, 0.5], [r * 0.95, 0.5], [r * 1.06, 1.3], [r * 1.02, h * 0.4]];
    if (cut) pts.push([r, cut], [r * 0.6, cut + 0.3], [0, cut + 0.1]);
    else { pts.push([r * 0.88, h - r * 3.2]); for (let i = 0; i < (r > 1.2 ? 1 : 4); i++) { const y = h - r * 3.2 + i * 0.16; pts.push([r * 0.98, y + 0.02], [r * 0.98, y + 0.12], [r * 0.87, y + 0.14]); } pts.push([r * 0.92, h - r * 2.3], [r * 1.1, h - r * 1.2], [r * 1.75, h - 0.25], [r * 1.78, h - 0.1], [r * 1.2, h], [0, h]); }
    const g = geo.lathe(pts, r > 1.2 ? 16 : 20, 0.5), p = g.attributes.position.array, uv = g.attributes.uv.array;
    for (let t = 0; t < p.length / 9; t++) { const A = [0, 1, 2].map((j) => Math.atan2(p[t * 9 + j * 3 + 2], p[t * 9 + j * 3])); if (Math.max(...A) - Math.min(...A) > 3) for (let j = 0; j < 3; j++) if (A[j] < 0) A[j] += 6.2832; for (let j = 0; j < 3; j++) { uv[t * 6 + j * 2] = A[j] * r * 0.25; uv[t * 6 + j * 2 + 1] = p[t * 9 + j * 3 + 1] * 0.25; } }
    return g;
  });
  const pillar = (b, x, z, y0, h, r, cut = 0, m = relief) => { A(b, pillarGeo(h, r, cut), m, [x, y0, z], rand() * 6, 1, pick(TINT)); if (!cut) block(b, stone, [x, y0 + h, z], 0, [r * 2.4, 0.7, r * 2.4], 0.06); };

  // ---------- Sculptures: smooth meshes of distance fields ----------
  let PART = 0, best = 9;
  const ln = Math.hypot, near = (d, p) => { if (d < best) { best = d; PART = p; } return d; };
  const mix2 = (a, b, r) => { const h = Math.max(r - Math.abs(a - b), 0) / r; return Math.min(a, b) - h * h * r * 0.25; };
  const qBox = (x, y, z, cx, cy, cz, hx, hy, hz, r = 0.05) => { const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r; return ln(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r; };
  const qEll = (x, y, z, cx, cy, cz, rx, ry, rz) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, l = ln(a, b, c), m = ln(a / rx, b / ry, c / rz); return m < 1e-6 ? -Math.min(rx, ry, rz) : (l * (l - 1)) / m; };
  const qCap = (x, y, z, ax, ay, az, bx, by, bz, r0, r1 = r0) => { const ex = bx - ax, ey = by - ay, ez = bz - az, t = clamp(((x - ax) * ex + (y - ay) * ey + (z - az) * ez) / (ex * ex + ey * ey + ez * ez), 0, 1); return ln(x - ax - ex * t, y - ay - ey * t, z - az - ez * t) - r0 - (r1 - r0) * t; };
  // Colors of the parts: r: striped cloth, g: gold, b: stone, all 0: glowing eye
  const PC = [[0, 0, 1], [1, 0, 0], [0, 1, 0], [0, 0, 0], [0, 0, 0.8]];
  const sculpt = (f, [x0, y0, z0], [x1, y1, z1], s) => {
    const nx = Math.ceil((x1 - x0) / s) + 1, ny = Math.ceil((y1 - y0) / s) + 1, nz = Math.ceil((z1 - z0) / s) + 1, D = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), V = [], at = (i, j, q) => (q * ny + j) * nx + i;
    for (let q = 0; q < nz; q++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[at(i, j, q)] = f(x0 + i * s, y0 + j * s, z0 + q * s);
    for (let q = 0; q < nz - 1; q++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let n = 0, a = 0, b = 0, c = 0; const v = []; for (let e = 0; e < 8; e++) v.push(D[at(i + (e & 1), j + ((e >> 1) & 1), q + (e >> 2))]);
      for (let e = 0; e < 8; e++) for (const m of [1, 2, 4]) { if (e & m) continue; const g = e | m; if (v[e] < 0 === v[g] < 0) continue; const t = v[e] / (v[e] - v[g]); a += (e & 1) + (m === 1 ? t : 0); b += ((e >> 1) & 1) + (m === 2 ? t : 0); c += (e >> 2) + (m === 4 ? t : 0); n++; }
      if (!n) continue;
      const x = x0 + (i + a / n) * s, y = y0 + (j + b / n) * s, z = z0 + (q + c / n) * s, h = 0.02, gx = f(x + h, y, z) - f(x - h, y, z), gy = f(x, y + h, z) - f(x, y - h, z), gz = f(x, y, z + h) - f(x, y, z - h), l = ln(gx, gy, gz) || 1;
      best = 9; f(x, y, z); id[at(i, j, q)] = V.length; V.push([x, y, z, gx / l, gy / l, gz / l, ...PC[PART]]);
    }
    const pos = [], nor = [], col = [], tri = (...t) => { for (const i of t) { const v = V[i]; pos.push(v[0], v[1], v[2]); nor.push(v[3], v[4], v[5]); col.push(v[6], v[7], v[8]); } };
    for (let q = 1; q < nz - 1; q++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const d = D[at(i, j, q)] < 0; for (const [m, u, w] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
      if (D[at(i + m[0], j + m[1], q + m[2])] < 0 === d) continue;
      const g = (a, b) => id[at(i - a * u[0] - b * w[0], j - a * u[1] - b * w[1], q - a * u[2] - b * w[2])], A = g(0, 0), B = g(1, 0), C = g(1, 1), E = g(0, 1); if (d) tri(A, B, C, A, C, E); else tri(A, C, B, A, E, C);
    } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.boxUV(g); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  };
  const HEADS = {
    // Desert dog: long muzzle and tall ears
    anjing: (x, y, z) => { let d = near(qEll(x, y, z, 0, 3.98, -0.16, 0.31, 0.29, 0.38), 0); d = mix2(d, near(qCap(x, y, z, 0, 3.92, 0.1, 0, 3.78, 0.78, 0.19, 0.095), 0), 0.12); d = mix2(d, near(qCap(x, y, z * 0.9, 0.19, 4.16, -0.22, 0.27, 4.98, -0.2, 0.15, 0.03), 0), 0.08); d = Math.min(d, near(qEll(x, y, z, 0, 3.81, 0.86, 0.075, 0.06, 0.05), 2)); return Math.min(d, near(qEll(x, y, z, 0.17, 4.03, 0.16, 0.055, 0.04, 0.07), 3)); },
    // Falcon with a sun disc
    elang: (x, y, z) => { let d = near(qEll(x, y, z, 0, 3.98, -0.14, 0.35, 0.36, 0.38), 0); d = mix2(d, near(qCap(x, y, z, 0, 3.98, 0.18, 0, 3.72, 0.5, 0.15, 0.035), 2), 0.05); d = Math.min(d, near(Math.max(ln(x, y - 4.92) - 0.52, Math.abs(z + 0.16) - 0.09), 2), near(Math.abs(ln(x, y - 4.92) - 0.52) + Math.abs(z + 0.16) * 0.7 - 0.13, 1)); return Math.min(d, near(qEll(x, y, z, 0.21, 4.05, 0.17, 0.065, 0.055, 0.06), 3)); },
    // Cat with a round face
    kucing: (x, y, z) => { let d = near(qEll(x, y, z, 0, 3.96, -0.14, 0.38, 0.33, 0.36), 0); d = mix2(d, near(qEll(x, y, z, 0, 3.86, 0.2, 0.17, 0.13, 0.16), 0), 0.1); d = mix2(d, near(qCap(x, y, z * 0.8, 0.24, 4.2, -0.2, 0.32, 4.62, -0.18, 0.15, 0.03), 0), 0.08); d = Math.min(d, near(qEll(x, y, z, 0, 3.92, 0.36, 0.05, 0.035, 0.03), 2), near(ln(ln(x - 0.46, y - 4.28) - 0.08, z + 0.12) - 0.025, 2)); return Math.min(d, near(qEll(x, y, z, 0.17, 4.02, 0.17, 0.075, 0.045, 0.06), 3)); }
  };
  const seated = (head) => (X, y, z) => {
    const x = Math.abs(X), g = clamp((4.25 - y) / 1.3, 0, 1);
    let d = Math.min(near(qBox(x, y, z, 0, -0.05, 0.3, 1.05, 0.16, 1.75), 4), near(qBox(x, y, z, 0, 0.72, -0.45, 0.92, 0.72, 0.85), 4), near(qBox(x, y, z, 0, 1.5, -1.16, 0.92, 0.95, 0.15), 4), near(qBox(x, y, z, 0, 1.44, -0.45, 0.96, 0.06, 0.88), 2));
    let q = near(qBox(x, y, z, 0.36, 0.8, 0.98, 0.205, 0.78, 0.23, 0.12), 0); q = mix2(q, near(qBox(x, y, z, 0.36, 0.2, 1.42, 0.17, 0.11, 0.42, 0.08), 0), 0.1); q = mix2(q, near(qBox(x, y, z, 0.35, 1.66, 0.35, 0.25, 0.21, 0.85, 0.15), 0), 0.12); d = Math.min(d, q, near(qBox(x, y, z, 0, 1.5, 0.75, 0.17, 0.34, 0.42, 0.04), 1), near(qBox(x, y, z, 0.36, 0.42, 1.0, 0.24, 0.055, 0.27, 0.05), 2));
    let t = near(qEll(x, y, z, 0, 2.15, -0.38, 0.5, 0.75, 0.36), 0); t = mix2(t, near(qEll(x, y, z, 0, 2.86, -0.38, 0.7, 0.5, 0.4), 0), 0.18); t = mix2(t, near(qCap(x, y, z, 0.8, 3.02, -0.38, 0.86, 2.15, -0.34, 0.215, 0.17), 0), 0.12); t = mix2(t, near(qCap(x, y, z, 0.86, 2.13, -0.3, 0.44, 1.97, 0.8, 0.165, 0.12), 0), 0.08); t = mix2(t, near(qBox(x, y, z, 0.41, 1.92, 1.0, 0.13, 0.07, 0.24, 0.06), 0), 0.06);
    t = Math.min(t, near(ln(ln(x - 0.83, (z + 0.36) * 1) - 0.19, y - 2.62) - 0.055, 2), near(qBox(x, y, z, 0, 1.98, -0.36, 0.56, 0.085, 0.44, 0.07), 2));
    // Collar, then the striped cloth of the head
    t = Math.min(t, near(Math.max(qEll(x, y, z, 0, 3.12, -0.34, 0.8, 0.46, 0.5), 2.8 - y - x * 0.1), 2)); d = Math.min(d, t);
    d = Math.min(d, near(Math.max(qBox(x, y, z, 0, 3.7, -0.33 - g * 0.05, 0.38 + g * 0.24, 0.62, 0.3, 0.1), -qBox(x, y, z, 0, 3.8, 0.2, 0.2, 0.7, 0.3, 0.05)), 1), near(qBox(x, y, z, 0.34, 3.06, 0.13, 0.12, 0.44, 0.1, 0.05), 1), near(qBox(x, y, z, 0, 4.2, -0.2, 0.4, 0.045, 0.36, 0.04), 2));
    return Math.min(d, head(x, y, z));
  };
  const SCULPTED = (base) => `vec3 pk = vColor.rgb; float g1 = nz(vL.xz * 0.21 + vL.y * 0.17).r, g2 = nz(vL.xy * 0.9 + vL.z * 0.6).b; float bd = smoothstep(0.42, 0.56, abs(fract(vL.y * 4.2 + abs(vL.x) * 0.9) - 0.5) * 2.0); float eye = smoothstep(0.55, 0.2, pk.r + pk.g + pk.b);
      vec3 clo = mix(vec3(0.014, 0.055, 0.25), vec3(0.95, 0.58, 0.17), bd), gol = vec3(1.0, 0.64, 0.22) * (0.7 + 0.5 * g2); float co = smoothstep(2.72, 2.78, vL.y) * smoothstep(3.46, 3.40, vL.y) * pk.g, cr = fract(length(vec3(vL.x, (vL.y - 3.42) * 1.25, vL.z * 0.6 + 0.2)) * 6.0), ci = co * smoothstep(0.50, 0.54, cr) * smoothstep(0.98, 0.94, cr); gol = mix(gol, vec3(0.014, 0.06, 0.28), ci); float ms = max(pk.g * (1.0 - ci), pk.r * bd); diffuseColor.rgb = (${base}) * pk.b + clo * pk.r + gol * pk.g;
      metalnessFactor = ms * 0.95; roughnessFactor = mix(0.42 + 0.3 * g2, 0.24 + 0.25 * g2, max(ms, pk.r)); totalEmissiveRadiance += vec3(0.25, 0.75, 1.9) * eye * (1.1 + uAw * 3.0) + vec3(0.13, 0.065, 0.013) * ms;`;
  const figure = (base, o = {}) => M({ color: '#ffffff', vertexColors: true, roughness: 0.5, envMapIntensity: 1, rim: ['#ffbe78', 0.55, 2.6], vpars: 'varying vec3 vL;', vert: 'vL = position;', pars: 'varying vec3 vL;', surf: `${SCULPTED(base)} float gd = smoothstep(0.85, 1.0, wn.y) * smoothstep(0.4, 0.6, g1); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.30, 0.165), gd * 0.7); metalnessFactor *= 1.0 - gd; roughnessFactor = mix(roughnessFactor, 0.95, gd);`, ...o });
  const granite = figure('mix(vec3(0.030, 0.027, 0.034), vec3(0.085, 0.072, 0.066), g1) * (0.8 + 0.5 * g2)'), sandy = figure('vec3(0.52, 0.34, 0.19) * (0.55 + 0.5 * g1 + 0.25 * g2)');
  const STATUE = (kind, s = 0.095) => once(`s${kind}${s}`, () => sculpt(seated(HEADS[kind]), [-1.25, -0.3, -1.45], [1.25, 5.55, 2.2], s));
  // Beetle: split wing covers, shield, shovel head, and six legs. Length about 2.
  const beetle = () => once('beetle', () => sculpt((X, y, z) => {
    const x = Math.abs(X); let d = near(Math.max(qEll(x, y, z, 0, 0.3, -0.28, 0.64, 0.5, 0.84), 0.028 - x + Math.max(0, z - 0.3)), 1); d = Math.min(d, near(qEll(x, y, z, 0, 0.32, 0.5, 0.56, 0.36, 0.3), 2)); d = Math.min(d, near(qEll(x, y, z, 0, 0.24, 0.86, 0.3, 0.2, 0.24), 2), near(qCap(x, y, z, 0.12, 0.2, 1.0, 0.3, 0.26, 1.2, 0.07, 0.035), 2));
    for (const [a, bz, cz] of [[0.42, 0.72, 1.05], [0.4, 0.02, 0.15], [0.42, -0.6, -1.0]]) d = Math.min(d, near(qCap(x, y, z, a, 0.2, bz, 0.86, 0.34, (bz + cz) / 2, 0.08, 0.06), 2), near(qCap(x, y, z, 0.86, 0.34, (bz + cz) / 2, 1.02, 0.02, cz, 0.06, 0.04), 2));
    return d;
  }, [-1.2, -0.12, -1.3], [1.2, 0.95, 1.45], 0.075));
  // Coffin in the shape of a person. It lies on its back along z.
  const coffin = () => once('coffin', () => sculpt((X, y, z) => {
    const x = Math.abs(X), w = z > 1.05 ? 0.36 + 0.06 * Math.cos((z - 1.4) * 4) : 0.62 - 0.26 * ss(0.9, -1.5, z), e = Math.max(Math.abs(z) - 1.72 + 0.2, 0);
    let d = near(Math.max(ln(Math.max(x - w + 0.24, 0), Math.max(Math.abs(y - 0.35) - 0.12, 0), e) - 0.24, 0.04 - Math.abs(y - 0.34)), 1); d = Math.min(d, near(ln(Math.max(x - w + 0.2, 0), Math.max(Math.abs(y - 0.34) - 0.02, 0), e) - 0.2, 2));
    d = Math.min(d, near(qEll(x, y, z, 0, 0.62, 1.32, 0.2, 0.17, 0.27), 2), near(qBox(x, y, z, 0, 0.62, 0.45, 0.36, 0.09, 0.1, 0.06), 2), near(qBox(x, y, z, 0, -0.05, 0, 0.8, 0.12, 1.95, 0.05), 4)); return Math.min(d, near(qCap(x, y, z, 0.42, 0.6, 0.75, 0.1, 0.7, 0.62, 0.085, 0.07), 2), near(qEll(x, y, z, 0.075, 0.755, 1.36, 0.035, 0.03, 0.02), 3));
  }, [-0.95, -0.25, -2.1], [0.95, 0.95, 2.1], 0.08));

  const VASE = once('vase', () => geo.lathe([[0, 0], [0.2, 0], [0.24, 0.05], [0.42, 0.42], [0.45, 0.62], [0.36, 0.86], [0.2, 1.0], [0.18, 1.1], [0.27, 1.2], [0.28, 1.24], [0.15, 1.2], [0, 1.0]], 20, 0.7));
  const DISH = once('dish', () => geo.lathe([[0, 0], [0.24, 0], [0.26, 0.05], [0.1, 0.12], [0.07, 0.5], [0.1, 0.56], [0.075, 0.62], [0.12, 0.78], [0.36, 0.98], [0.42, 1.12], [0.37, 1.12], [0.28, 1.0], [0, 0.95]], 18, 0.6));
  const brazier = (b, [x, y, z], s = 1) => { A(b, DISH, gold, [x, y, z], 0, s); A(b, geo.torus(0.4, 0.035, 18, 5), lapis, [x, y + 1.06 * s, z], 0, s); for (let i = 0; i < 6; i++) A(b, once('leaf', () => geo.extrude([[-0.09, 0], [0.09, 0], [0.12, 0.2], [0, 0.36], [-0.12, 0.2]], 0.03, 0.01)), lapis, [x + Math.cos(i * 1.047) * 0.26 * s, y + 0.74 * s, z + Math.sin(i * 1.047) * 0.26 * s], [0.5, Math.PI / 2 - i * 1.047, 0], s); };

  // ---------- Course style ----------
  const falls = []; // sand that trickles over an edge: [x, z, top, bottom, width]
  const style = {
    floor: (surf, f) => (surf === 'sand' ? sand : f.kind === 'tepi' || f.rail === false ? floorB : floorA), side: stone, sideDepth: 0.3,
    colors: { cup: '#ffc870', flag: '#2f7dff', portal: ['#7fc0ff', '#ffb648'], coin: '#ffc22e', danger: '#ff3a1a' },
    // Layers of heavy blocks down to the sand: cornice, sign band, rough base
    edge(b, e) {
      const dx = e.b[0] - e.a[0], dz = e.b[2] - e.a[2], len = Math.hypot(dx, dz), ang = -Math.atan2(dz, dx), slope = (e.b[1] - e.a[1]) / (len || 1); if (len < 0.1) return;
      const back = e.open && e.f.rail !== false ? -0.34 : 0, thin = e.f.rail === false, row = (m, size, h, d, top, off, jit = 0, c = 0.04) => { const n = Math.max(1, Math.round(len / size)), l = len / n; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, o = off + back + (rand() - 0.5) * jit; block(b, m, [e.a[0] + dx * t + e.nx * o, e.a[1] + (e.b[1] - e.a[1]) * t - top - h - rand() * jit * 0.3, e.a[2] + dz * t + e.nz * o], [0, ang, Math.atan(slope)], [l - 0.012, h, d], c); } };
      if (thin) { row(stone, 0.85, 0.24, 0.3, 0.012, -0.13, 0.03, 0.035); return; }
      row(stone, 1.15, 0.24, 0.42, 0.012, 0.13, 0.02, 0.05); row(gold, 1.5, 0.05, 0.36, 0.25, 0.06, 0, 0.015); row(band, 1.5, 0.52, 0.3, 0.3, 0.04, 0, 0.02); row(lapis, 1.5, 0.05, 0.36, 0.82, 0.06, 0, 0.015); row(stone, 0.95, 0.7, 0.4, 0.87, 0.16, 0.12, 0.07);
      if (len > 1.2 && !back && rand() < 0.75) { const t = 0.2 + rand() * 0.6; falls.push([e.a[0] + dx * t + e.nx * 0.41, e.a[2] + dz * t + e.nz * 0.41, e.a[1] + (e.b[1] - e.a[1]) * t + 0.02, GY, 0.25 + rand() * 0.5]); }
    },
    // A ledge stands on short pillars.
    under(b, f, i, off, mover) {
      if (mover || f.surf === 'sand' || f.rail !== false) return;
      const [p, q, r, s] = f.poly, a = [(p[0] + s[0]) / 2, (p[1] + s[1]) / 2], c = [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2], len = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(len / 2.6)), ang = -Math.atan2(c[1] - a[1], c[0] - a[0]);
      for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t, y = f.y + f.sx * (x - f.ox) + f.sz * (z - f.oz); block(b, stone, [x, y - 0.52, z], ang, [1, 0.27, 1.1], 0.05); A(b, taper(0.95, 0.72, y - 0.5 - GY + 0.4, j % 3), relief, [x, GY - 0.4, z], ang, 1, pick(TINT)); }
    },
    rail(b, s, len, ang) {
      const n = Math.max(1, Math.round(len / 0.72)), l = len / n, dir = Math.atan2(s.bz - s.az, s.bx - s.ax); if (len < 0.06) return;
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, [g, q] = bar(l); A(b, g, frieze, [s.ax + (s.bx - s.ax) * t, s.ya + (s.yb - s.ya) * t - 0.01 - rand() * 0.02, s.az + (s.bz - s.az) * t], [0, Math.PI / 2 - dir, 0], [1, 1, q], pick(TINT)); }
      if (len > 1.5) for (const t of [0.16 / len, 1 - 0.16 / len]) { const p = [s.ax + (s.bx - s.ax) * t, s.ya + (s.yb - s.ya) * t, s.az + (s.bz - s.az) * t]; block(b, stone, p, ang, [0.36, 0.46, 0.4], 0.035); A(b, pyramid(0.3, 0.17), gold, [p[0], p[1] + 0.46, p[2]], ang); }
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az];
      if (kind === 'obelisk') obelisk(b, p, s.r * 1.45, 1.9, 0.3, 2);
      if (kind === 'api') brazier(b, p, 0.95);
      if (kind === 'guci') { A(b, VASE, lapis, p, 0.4, 0.92); for (const y of [0.4, 0.56, 1.1]) A(b, geo.torus(y > 1 ? 0.26 : 0.435, 0.03, 20, 5), gold, [p[0], p[1] + y, p[2]]); }
      return null;
    },
    wall(kind, s, len, b) { // stone gate
      const x = (s.ax + s.bx) / 2, z = (s.az + s.bz) / 2, y = Math.min(s.ya, s.yb); block(b, relief, [x, y - 0.4, z], -Math.atan2(s.bz - s.az, s.bx - s.ax), [len + 0.2, 1.35, 0.34], 0.05); block(b, gold, [x, y + 0.95, z], -Math.atan2(s.bz - s.az, s.bx - s.ax), [len + 0.24, 0.09, 0.4], 0.03);
      return null;
    },
    mover: (m) => (m.kind === 'palang' ? turnstile(m) : room(m))
  };

  // ---------- Rotating rooms ----------
  const rooms = [];
  // Floor of a room: sun star, gold way between the doors, and a ring of light that fills until the next turn
  const discMat = (m, u) => {
    const R = m.r, bent = m.kind === 'siku', K = `vec2(${R.toFixed(2)}, ${(-R).toFixed(2)})`;
    const way = bent ? `abs(length(q - ${K}) - ${R.toFixed(2)})` : m.doors.length === 2 ? 'abs(q.x)' : 'min(abs(q.x), 9.0)';
    return M({
      ...batu, normalScale: N2(0.7), color: '#ffffff', roughness: 0.7, solid: true, envMapIntensity: 0.7, uniforms: { ...u }, vpars: 'varying vec3 vL;', vert: 'vL = position;', pars: 'varying vec3 vL; uniform float uPh, uGo;',
      surf: `${TONE} vec2 q = vL.xz; float r = length(q), a = atan(q.y, q.x), wy = ${way}; g1 = nz(q * 0.05 + 0.3).r; g2 = nz(q * 0.29).b;
        float ri = floor(r / 0.92), rf = fract(r / 0.92) * 0.92, cnt = max(6.0, floor(ri * 5.0 + 5.0)), sg = a / 6.2832 * cnt + ri * 0.37, sgf = fract(sg), jd = min(min(rf, 0.92 - rf), min(sgf, 1.0 - sgf) * 6.2832 * r / cnt) + (g2 - 0.5) * 0.04, jt = smoothstep(0.045, 0.012, jd), tn = fract(sin(dot(vec2(ri, floor(sg)), vec2(12.99, 78.23))) * 437.5);
        diffuseColor.rgb = mix(vec3(lu), diffuseColor.rgb, 0.6) * vec3(0.67, 0.67, 0.73) * (0.62 + 0.2 * tn + 0.36 * g1) * (1.0 - jt * 0.65); roughnessFactor = 0.55 + 0.35 * g2;
        float wear = smoothstep(0.28, 0.42, g2 * 0.7 + g1 * 0.35), sp = abs(fract(a / 6.2832 * 16.0) - 0.5) * 2.0, star = step(r, ${(R * 0.26).toFixed(2)} + ${(R * 0.13).toFixed(2)} * sp) * step(${(R * 0.13).toFixed(2)}, r), rg = smoothstep(0.035, 0.015, abs(r - ${(R * 0.44).toFixed(2)})) + smoothstep(0.03, 0.012, abs(r - ${(R * 0.13).toFixed(2)}));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.026, 0.085, 0.30), step(r, ${(R * 0.42).toFixed(2)}) * wear * 0.62); float gd = max(star * 0.85, sat(rg)) * wear;
        ${m.doors.length < 3 ? `gd = max(gd, (smoothstep(0.03, 0.012, abs(wy - 0.95)) ) * step(${(R * 0.44).toFixed(2)}, r) * wear);` : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.44, 0.14), gd * 0.8); metalnessFactor = gd * 0.7; roughnessFactor = mix(roughnessFactor, 0.36, gd);
        float rim_ = smoothstep(0.022, 0.0, abs(r - ${(R - 0.56).toFixed(2)}) - 0.05), arc_ = fract(a / 6.2832 * ${m.doors.length < 3 ? '4.0' : '1.0'} + 0.5); totalEmissiveRadiance += vec3(0.07, 0.36, 1.15) * rim_ * mix(0.10 + 1.5 * step(arc_, uPh), 1.1 * step(0.5, fract(a / 6.2832 * 24.0 - uT * 1.6)), uGo);
        float drf = smoothstep(${(R - 0.75).toFixed(2)}, ${(R - 0.2).toFixed(2)}, r + (g2 - 0.5) * 0.5) * (1.0 - rim_); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.30, 0.17) * (0.7 + 0.5 * g1), drf * 0.55); metalnessFactor *= 1.0 - drf;`
    });
  };
  // One copy as an instance: the see-through copy of a moving part leaves instances out, so the floor stays clean.
  const single = (g, m, node, y) => { const q = new THREE.InstancedMesh(g, m, 1); q.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, y, 0)); q.receiveShadow = true; q.castShadow = false; q.frustumCulled = false; node.add(q); return q; };
  const ringWall = (b, s) => { const len = Math.hypot(s.bx - s.ax, s.bz - s.az), dir = Math.atan2(s.bz - s.az, s.bx - s.ax), p = [(s.ax + s.bx) / 2, 0, (s.az + s.bz) / 2], [g, q] = bar(len + 0.05, [1.28, 1.78]); A(b, g, frieze, p, [0, Math.PI / 2 - dir, 0], [1, 1, q], pick(TINT)); A(b, once('strip', () => geo.box(0.15, 0.03, 1, 0.01)), gold, [p[0], 0.605, p[2]], [0, Math.PI / 2 - dir, 0], [1, 1, len + 0.02]); };
  const room = (m) => {
    const node = new THREE.Group(), b = new geo.Batch(), u = { uPh: { value: 0 }, uGo: { value: 0 } }, q = m.r - 0.2, half = Math.asin(1.4 / q), at = (a, r) => [Math.cos(a) * r, Math.sin(a) * r], beads = [];
    single(new THREE.CircleGeometry(m.r - 0.02, 64).rotateX(-Math.PI / 2), discMat(m, u), node, 0.03);
    for (const s of m.segs) if (s.kind !== 'rail' && s.kind !== 'cliff') ringWall(b, s);
    // Gate posts: they show from far away where the doors are.
    for (const d of m.doors) for (const s of [-1, 1]) { const a = (d * Math.PI) / 180 + s * half, [x, z] = at(a, q); A(b, taper(0.5, 0.4, 0.98), frieze, [x, 0, z], -a); A(b, taper(0.46, 0.52, 0.09), gold, [x, 0.96, z], -a); A(b, pyramid(0.4, 0.3), gold, [x, 1.05, z], -a); A(b, once('bead', () => geo.ball(0.085, 10, 8)), crystal, [x, 1.4, z]); beads.push([x, 1.4, z, 0.9, '#3a94ff', 0.9]); }
    if (m.kind === 'siku') {
      // Solid stone fills the room outside of the bent corridor. A gold beetle sits on it.
      const R = m.r, pts = (r, a0, a1, n, cx = 0, cz = 0) => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(a0 + ((a1 - a0) * i) / n) * r, cz + Math.sin(a0 + ((a1 - a0) * i) / n) * r]);
      const solve = (r) => { let a = Math.PI; while (Math.hypot(R + Math.cos(a) * r, -R + Math.sin(a) * r) > q) a -= 0.005; return a; }, fill = (r, big) => {
        const a0 = solve(r), a1 = 1.5 * Math.PI - a0, S = pts(r, a0, a1, 14, R, -R), g0 = Math.atan2(S[14][1], S[14][0]), g1 = Math.atan2(S[0][1], S[0][0]), o = [...S, ...pts(q, g0, big ? g1 + 2 * Math.PI : g1, big ? 30 : 6).slice(1, -1)], g = geo.extrude(o, 0.6, 0); g.rotateX(Math.PI / 2); g.translate(0, 0.3, 0); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.72), 3)); single(g, stone, node, 0).castShadow = true;
      };
      fill(R + 1.4, true); fill(R - 1.4, false); const c = -0.98; geo.scatter(node, beetle(), figure0, [[[c, 0.6, -c], -Math.PI / 4, 0.92]]);
    }
    b.build(node); const gl = fx.glows(beads, 0.2); node.add(gl); rooms.push({ m, u }); return node;
  };
  const figure0 = figure('vec3(0.5)');
  // Bar that sweeps around in the middle of the big chamber
  const turnstile = (m) => {
    const node = new THREE.Group(), b = new geo.Batch(), R = 1.9;
    single(new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2), M({ ...batu, normalScale: N2(0.7), color: '#ffffff', roughness: 0.6, solid: true, vpars: 'varying vec3 vL;', vert: 'vL = position;', pars: 'varying vec3 vL;', surf: `${TONE} vec2 q = vL.xz; float r = length(q), a = atan(q.y, q.x); g2 = nz(q * 0.29).b; float wear = smoothstep(0.26, 0.4, g2), sw = fract(a / 6.2832 * 8.0 - r * 0.9); diffuseColor.rgb = mix(vec3(lu), diffuseColor.rgb, 0.6) * mix(vec3(0.75), vec3(0.030, 0.10, 0.36), step(0.5, sw) * wear); float gd = smoothstep(0.03, 0.012, abs(r - ${(R - 0.1).toFixed(2)})) + smoothstep(0.05, 0.02, abs(sw - 0.5)) * wear; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.52, 0.17), sat(gd)); metalnessFactor = sat(gd) * 0.8; roughnessFactor = 0.4 + 0.3 * g2;` }), node, 0.06);
    for (const s of m.segs) if (s.kind === 'palang') { const len = Math.hypot(s.bx - s.ax, s.bz - s.az); for (const d of [-1, 1]) { A(b, bar(len / 2, [1, 1.7])[0], frieze, [d * len / 4, 0.05, 0], [0, Math.PI / 2, 0], 1); A(b, taper(0.4, 0.3, 0.75), gold, [d * len / 2, 0.05, 0]); A(b, once('bead2', () => geo.ball(0.13, 12, 8)), crystal, [d * len / 2, 0.88, 0]); } }
    A(b, geo.cyl(0.3, 0.26, 0.8, 16), stone, [0, 0.05, 0]); A(b, once('capg', () => geo.lathe([[0, 0], [0.34, 0], [0.36, 0.08], [0.2, 0.2], [0, 0.5]], 16, 0.4)), gold, [0, 0.84, 0]);
    b.build(node); node.add(fx.glows([[-1.2, 0.9, 0, 1, '#3a94ff', 0.9], [1.2, 0.9, 0, 1, '#3a94ff', 0.9]], 0.2)); return node;
  };

  // ---------- Beams, falling sand, dust ----------
  const inst = (g, n, at) => { const q = new THREE.InstancedBufferGeometry(); q.index = g.index; for (const a of ['position', 'uv', 'normal']) q.setAttribute(a, g.attributes[a]); for (const [name, size, data] of at) q.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(data), size)); q.instanceCount = n; return q; };
  // Real volume: the shader walks through each beam and adds up the dust in the light.
  const beams = (pools) => {
    const list = pools.filter((p) => p[2] * p[3] > 0.6), g = inst(new THREE.BoxGeometry(2, 1, 2), list.length, [['aP', 4, list.flatMap((p) => [p[0], p[1], p[2] / 2 + 0.3, p[3] / 2 + 0.3])], ['aQ', 3, list.flatMap((p) => [p[4], p[6] ?? GY, p[5] ?? 1])]]);
    const m = new THREE.Mesh(g, fxMat({
      add: true, side: THREE.FrontSide, uniforms: CK, vpars: `${LIGHT} attribute vec4 aP; attribute vec3 aQ; varying vec4 vP; varying vec3 vQ;`, pars: `${LIGHT} varying vec4 vP; varying vec3 vQ;
        vec3 inBeam(vec3 w) { vec2 q = flo(w) - vP.xy; float c = cos(vQ.x), s = sin(vQ.x); return vec3(vec2(q.x * c + q.y * s, -q.x * s + q.y * c) / vP.zw, w.y); }`,
      vert: `vP = aP; vQ = aQ; float y = mix(aQ.y, ${ROOF.toFixed(1)}, position.y + 0.5), c = cos(aQ.x), s = sin(aQ.x); vec2 l = position.xz * aP.zw, q = aP.xy + vec2(l.x * c - l.y * s, l.x * s + l.y * c) - uSw.xy;
        q = vec2(q.x * uSw.z - q.y * uSw.w, q.x * uSw.w + q.y * uSw.z) + uSw.xy; p = vec3(q.x, 0.0, q.y) + vec3(uFogC.x / uFogC.y, 1.0, uFogC.z / uFogC.y) * y; M = mat4(1.0);`,
      frag: `vec3 rd = -V, e = inBeam(vWp), d = inBeam(vWp + rd) - e; vec3 lo = vec3(-1.0, -1.0, vQ.y), hi = vec3(1.0, 1.0, ${ROOF.toFixed(1)}); d = mix(d, vec3(1e-4), lessThan(abs(d), vec3(1e-4))); vec3 t3 = (mix(lo, hi, step(0.0, d)) - e) / d; float tx = clamp(min(t3.x, min(t3.y, t3.z)), 0.0, 14.0);
        float jit = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))), acc = 0.0; for (int i = 0; i < 6; i++) { vec3 w = vWp + rd * tx * (float(i) + jit) / 6.0; float n = nz(w.xz * 0.055 + vec2(uT * 0.006, w.y * 0.045 - uT * 0.010)).r * 0.65 + nz(w.zx * 0.17 + vec2(w.y * 0.13 + uT * 0.012, uT * 0.008)).b * 0.5; acc += ckAt(w).r * smoothstep(0.30, 0.78, n) * (0.55 + 0.6 * exp(-(w.y + 1.0) * 0.12)); }
        alpha = (1.0 - exp(-acc / 6.0 * tx * 0.13)) * vQ.z * smoothstep(1.5, 6.0, length(vWp - cameraPosition)); col = vec3(1.0, 0.53, 0.20) * 0.68 * (0.75 + 0.7 * pow(sat(dot(rd, uFogC.xyz)), 3.0));`
    })); m.frustumCulled = false; m.renderOrder = 936; return m;
  };
  // Streams of sand. list: [x, z, top, bottom, width]
  const streams = (list) => {
    const g = inst(new THREE.PlaneGeometry(1, 1, 1, 14), list.length, [['aP', 4, list.flatMap((p) => p.slice(0, 4))], ['aW', 1, list.map((p) => p[4])]]);
    const m = new THREE.Mesh(g, fxMat({
      uniforms: CK, vpars: 'attribute vec4 aP; attribute float aW; varying vec3 vK;', pars: `${LIGHT} varying vec3 vK;`,
      vert: `float u = 0.5 - position.y, h = aP.z - aP.w; vK = vec3(fract(aP.x * 0.37 + aP.y * 0.61), u * h, h); vec3 c0 = vec3(aP.x, aP.z - u * h, aP.y); vec2 e = normalize(cameraPosition.xz - c0.xz); float wq = aW * (0.55 + 0.45 * sqrt(u) + smoothstep(0.93, 1.0, u) * 0.9); p = c0 + vec3(-e.y, 0.0, e.x) * position.x * wq; p.xz += vec2(sin(uT * 0.9 + u * 5.0), cos(uT * 0.7 + u * 4.0)) * 0.03 * u; M = mat4(1.0);`,
      frag: `float low = step(vK.z, 4.0), sq = sqrt(vK.y + 0.05); float n = nz(vec2(vUv.x * 0.20 + vK.x, sq * 0.42 - uT * 0.62)).r, f = nz(vec2(vUv.x * 0.42 + vK.x, sq * 0.85 - uT * 1.15)).r * 0.6 + nz(vec2(vUv.x * 0.9 - vK.x, sq * 1.9 - uT * 1.9)).b * 0.4, e = 1.0 - abs(vUv.x - 0.5) * 2.0; float bd = smoothstep(0.02, 0.5, e + (n - 0.5) * 1.1);
        alpha = bd * smoothstep(0.22, 0.55, n * 0.55 + f * 0.6 + e * 0.2 + low * 0.1) * smoothstep(0.0, 0.05, vK.y); col = mix(vec3(0.44, 0.24, 0.10), vec3(0.80, 0.47, 0.20), smoothstep(0.32, 0.68, f)) * (0.72 + 0.4 * e) * (0.55 + 1.8 * ckAt(vWp).r + 0.6 * ckAt(vWp).g);`
    })); m.frustumCulled = false; m.renderOrder = 916; return m;
  };
  // Dust that shines only inside the light
  const motes = (n, box, center) => {
    const m = new THREE.Mesh(inst(new THREE.PlaneGeometry(1, 1), n, [['seed', 4, Array.from({ length: n * 4 }, () => rand())]]), fxMat({
      add: true, uniforms: CK, vpars: `${LIGHT} attribute vec4 seed; varying float vA;`, pars: 'varying float vA;',
      vert: `vec3 bx = vec3(${box.map((v) => v.toFixed(1)).join()}), c = seed.xyz * bx + vec3(0.10, -0.16, 0.07) * uT * (0.5 + seed.w) + vec3(sin(uT * 0.4 + seed.x * 40.0), sin(uT * 0.3 + seed.z * 30.0) * 0.6, cos(uT * 0.35 + seed.y * 40.0)) * 0.7; vec3 at = mod(c, bx) - bx * 0.5 + vec3(${center.map((v) => v.toFixed(1)).join()});
        vA = ckAt(at).r * (0.4 + 0.6 * sin(uT * (1.0 + seed.x * 3.0) + seed.y * 60.0)); float s = vA > 0.05 ? 0.045 + 0.08 * seed.w * seed.w : 0.0; p = at + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * s; M = mat4(1.0);`,
      frag: 'float r = length(vUv - 0.5) * 2.0; alpha = pow(sat(1.0 - r), 1.6) * sat(vA) * smoothstep(1.5, 4.0, length(vWp - cameraPosition)); col = vec3(3.2, 2.1, 1.0);'
    })); m.frustumCulled = false; m.renderOrder = 950; m.userData.count = n; return m;
  };

  // ---------- Scenery of one hole ----------
  const PLAN = [
    { // Pintu Berputar
      pools: [[-0.6, 1.0, 4.4, 3.2, 0.25, 1, 0], [0.4, 10.4, 4.2, 4.6, 0.1, 1, 0], [2.4, 20.6, 4.2, 3.6, -0.2, 1, 0], [-7.6, 9.5, 3.6, 4.6, 0.3], [-9, 22, 4, 3, 0], [9.5, 6.5, 3, 4, 0.5], [11, 19, 4, 5, 0.2], [1, 31, 7, 5, 0.1, 0.6], [-12, 36, 6, 7, 0.3], [13, 40, 6, 7, 0], [0, 50, 12, 8, 0, 0.4], [6.7, 9, 0.5, 5, 0.1, 0.9, 0], [-2.2, 17.5, 0.35, 5, 0.6, 0.9, 0]],
      statues: [['anjing', -6.4, 11.4, 0.92, 0.35, 0], ['elang', 0, 30.4, 1.25, 0, 1], ['anjing', -7.2, 27.6, 1, 0.2, 0], ['anjing', 7.2, 27.6, 1, -0.2, 0], ['kucing', 10.4, 15.5, 1, -0.5, 0]], falls: [[-1.0, 18.1, 0.26, 0.16], [-8.4, 17.6, 0, 0.5], [9.6, 23.4, 0, 0.45], [4.6, 7.4, 0, 0.3]],
      heaps: [[-6.2, 6.4, 1.6, 0.9], [2.4, 27, 1.9, 1.1], [9.4, 10.6, 1.4, 0.8], [-3.8, -4.6, 1.5, 0.75]], pillars: [[-10.5, 4, 0], [-10.5, 15, 3.4], [-10.5, 30, 0], [10.5, 30, 0], [11.5, 3, 2.6], [12.5, 11, 0]], obelisks: [[-4.4, 26.2, 0.75, 4], [4.4, 26.2, 0.75, 4]], coffins: [[-7.6, 1.6, 0.9, 0.3], [8.6, 21, -0.5, 0.2]], beetles: [[-4.8, 4.2, 2.4, 0.5]], stairs: [[7.6, 0.5, -0.5]], fires: [[-4.2, 6.6], [4.1, 14.2]]
    },
    { // Lorong Siku
      pools: [[0.4, 0.6, 4.2, 3.4, -0.2, 1, 0], [-0.6, 8.8, 4.6, 4.2, 0.2, 1, 0], [-0.9, 20.4, 4.4, 4.0, 0.2, 1, 0.6], [8.2, 9.8, 4.4, 4.0, 0.4, 1, 0], [-10.5, 6, 3.4, 4, 0.2], [-11, 19, 4, 4, 0.4], [12.5, 19, 4, 5, 0.2], [0, 31, 9, 5, 0, 0.45], [-12, 38, 6, 7, 0.3], [13, 42, 6, 7, 0], [0, 50, 12, 8, 0, 0.4], [4.2, 15.4, 0.45, 5, -0.5, 0.9, 0.2]],
      statues: [['kucing', -10.6, 10.6, 1, 0.55, 0], ['anjing', -4.4, 28.2, 1.15, 0.12, 0], ['anjing', 4.8, 28.2, 1.15, -0.12, 0], ['elang', 14.4, 14.6, 1.05, -0.6, 1]], falls: [[2.8, 21.3, 0.8, 0.16], [-4.2, 4.6, 0, 0.35], [11.6, 3.8, 0, 0.5], [-9.4, 24, 0, 0.5]],
      heaps: [[4.7, 4.4, 1.6, 0.95], [-5.6, 4.6, 1.5, 0.8], [0.2, 26.4, 1.8, 1.1], [10.4, 16.4, 1.7, 0.9]], pillars: [[-12, 2, 0], [-12, 16, 2.8], [-9, 29, 0], [9.4, 29, 0], [14, 7, 0], [6, 0.4, 2.2]], obelisks: [[-7.8, 22.4, 0.7, 3.8], [8.2, 22, 0.7, 3.8]], coffins: [[-6.6, -0.6, 0.7, 0.3], [6.6, 26.6, -0.4, 0.2]], beetles: [[4.4, 14.4, 0.9, 0.45]], stairs: [[-7.2, 25.6, 0.5]], fires: [[-3.9, 5], [4.4, 11.6]]
    },
    { // Makam Berputar: these beams move with the roof
      pools: [[0.2, 1.4, 4.6, 3.6, 0.1, 1, 0], [0.4, 9.9, 5.4, 5.0, 0.3, 1, 0], [0.3, 21.4, 5.2, 4.2, 0, 1, 0.5], [10.9, 2.1, 5.2, 4.4, 0.6], [-6.8, 14.5, 4.4, 3.8, 0.4], [0.1, 16.4, 2.4, 2.6, 0, 1, 0], [-13, 3, 4, 6, 0.4], [13, 22, 5, 6, 0.6], [-12, 24, 5, 5, 0], [0, 34, 6, 5, 0, 0.55], [0, 50, 12, 8, 0, 0.4], [-14, 40, 6, 7, 0.3], [14, 40, 6, 7, 0]],
      statues: [], falls: [[-2.8, 20.7, 0.7, 0.16], [3.4, 23.4, 0.7, 0.14], [-9.6, 1.5, 0, 0.45], [10.6, 17.4, 0, 0.5]],
      heaps: [[-6.4, -0.6, 1.4, 0.8], [5.4, 3.6, 1.7, 1.0], [-7.6, 21.6, 1.8, 1.0], [7.6, 21.4, 1.8, 1.1]], pillars: [], obelisks: [[-6.4, 25, 0.75, 4], [6.4, 25, 0.75, 4]], coffins: [[6.4, -0.8, -0.7, 0.3], [-9.2, 17.6, 0.5, 0.2]], beetles: [[5.6, 8, -0.6, 0.45]], stairs: [], fires: [[-2.6, 4.7], [2.6, 4.7]]
    }
  ];
  const decorate = (i, C, g) => {
    const P = PLAN[i], turn = C.movers[0].motion[0].turn || 0, b = new geo.Batch(), far = i === 2 ? b : new geo.Batch(), map = lightMap(P.pools), rnd = rand, fires = [], lights = [], strips = falls.splice(0), mine = rooms.splice(0), whirl = i === 2 ? new THREE.Group() : null;
    // Sand: flat next to the course, dunes behind it, a heap below every stream
    const edges = C.floors.flatMap((f) => f.poly.map((p, j) => [p, f.poly[(j + 1) % f.poly.length]])), dist = (x, z) => { let d = 1e9; for (const [p, q] of edges) { const ex = q[0] - p[0], ez = q[1] - p[1], t = clamp(((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez), 0, 1), a = x - p[0] - ex * t, c = z - p[1] - ez * t; d = Math.min(d, a * a + c * c); } return Math.sqrt(d); };
    const cones = P.falls.filter((p) => !p[2]).map(([x, z, , w]) => [x, z, 1.9 + w * 1.6, 0.8 + w]), calm = whirl ? (x, z) => ss(23.5, 26, Math.hypot(x - HUB[0], z - HUB[1])) : () => 1;
    const H = (x, z) => { let h = GY + ss(1.4, 6, dist(x, z)) * calm(x, z) * (0.55 + Math.sin(x * 0.31 + z * 0.17 + i) * 0.7 + Math.sin(z * 0.23 - x * 0.13 + i * 2) * 0.6 + Math.sin(x * 0.7 + z * 0.55) * 0.18); for (const [a, c, r, q] of cones) { const d = Math.hypot(x - a, z - c); if (d < r) h = Math.max(h, GY + q * (1 - d / r) + 0.02); } return h; };
    const nx = 72, nz = 110, tg = new THREE.PlaneGeometry(60, 100, nx, nz).rotateX(-Math.PI / 2); tg.translate(0, 0, 12); { const p = tg.attributes.position, uv = tg.attributes.uv; for (let j = 0; j < p.count; j++) { const x = p.getX(j), z = p.getZ(j); p.setY(j, H(x, z)); uv.setXY(j, x * 0.22 + z * 0.05, z * 0.22 - x * 0.05); } tg.computeVertexNormals(); }
    const ground = new THREE.Mesh(tg, desert); ground.receiveShadow = true; g.add(ground);
    tg.addEventListener('dispose', () => map.dispose()); // only the map of the current hole is in a material
    // Statues
    const kinds = {}; const put = (kind, x, y, z, s, turn, m) => ((kinds[`${kind}${m}${whirl || dist(x, z) > 3.5 ? '-' : '+'}`] ||= []).push([[x, y, z], turn, s]));
    for (const [kind, x, z, s, turn, m] of P.statues) { const y = H(x, z) - 0.15; block(dist(x, z) > 4 ? far : b, stone, [x, y - 1.2, z + 0.3 * s], Math.PI + turn, [2.7 * s, 1.35, 4.3 * s], 0.08); put(kind, x, y + 0.3, z, s, Math.PI + turn, m); }
    const seat = (parent) => { for (const key in kinds) geo.scatter(parent, STATUE(key.slice(0, -2), key.endsWith('+') ? 0.095 : 0.11), key.at(-2) === '1' ? sandy : granite, kinds[key], { cast: key.endsWith('+') }); };
    if (!whirl) seat(g);
    // Treasure: coins on a mound, with vessels
    const coinAt = [], sparks = []; for (const [x, z, r, h] of P.heaps) {
      const y = H(x, z) - 0.1; A(b, once('mound', () => geo.lathe([[1, 0], [0.86, 0.12], [0.6, 0.42], [0.34, 0.76], [0.12, 0.96], [0, 1]], 18, 0.9)), hoard, [x, y, z], rnd() * 6, [r, h, r]);
      for (let j = 0; j < 125 * r; j++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 1.28, t = Math.min(1, d), hh = d < 1 ? (1 - t) * (1 + t * 0.55) : 0, px = x + Math.cos(a) * d * r, pz = z + Math.sin(a) * d * r; coinAt.push([[px, (d < 1 ? y + hh * h : H(px, pz)) + 0.035, pz], [(rnd() - 0.5) * 1.3 + Math.sin(a) * 0.5 * (d < 1), rnd() * 6, (rnd() - 0.5) * 1.3 - Math.cos(a) * 0.5 * (d < 1)], 0.8 + rnd() * 0.5]); }
      const at = (a, d) => [x + Math.cos(a) * d * r, y + Math.max(0, (1 - d) * (1 + d * 0.55)) * h - 0.08, z + Math.sin(a) * d * r]; A(b, VASE, gold, at(rnd() * 6, 0.35), [0.5, rnd() * 6, 0.3], 0.62); A(b, VASE, lapis, at(4.4, 0.8), [0.25, 1, -0.3], 0.55); A(b, DISH, gold, at(rnd() * 6, 0.6), [-0.7, rnd() * 6, 0.6], 0.6); A(b, DISH, gold, at(5.2, 0.62), [0.3, 2, 0.2], 0.7);
      for (let j = 0; j < 5; j++) A(b, once('gem', () => geo.lathe([[0, 0], [0.16, 0.16], [0.11, 0.25], [0, 0.25]], 7, 0.1)), pick([lapis, crystal, lapis]), at(rnd() * 6.3, 0.3 + rnd() * 0.7), [rnd(), rnd() * 6, rnd()], 0.7 + rnd() * 0.6);
      for (let j = 0; j < 5; j++) { const p = at(rnd() * 6.3, rnd() * 0.9); sparks.push([p[0], p[1] + 0.12, p[2], 0.35 + rnd() * 0.3, '#ffe2a0', 1.8]); }
    }
    for (let j = 0; j < 170; j++) { const x = C.bounds[0] + rnd() * (C.bounds[2] - C.bounds[0]), z = C.bounds[1] - 2 + rnd() * (C.bounds[3] - C.bounds[1] + 3), d = dist(x, z); if (d > 0.7 && d < 3.5 && !C.cell(x, z).f.length) coinAt.push([[x, H(x, z) + 0.01, z], [(rnd() - 0.5) * 1.2, rnd() * 6, (rnd() - 0.5) * 1.2], 0.8 + rnd() * 0.5]); }
    geo.scatter(g, once('koin', () => geo.lathe([[0, 0], [0.105, 0], [0.105, 0.03], [0, 0.03]], 8, 0.3)), goldInst, coinAt, { cast: false });
    for (const [x, z, h, m] of P.pillars.map(([x, z, c]) => [x, z, c, relief])) pillar(dist(x, z) > 4 ? far : b, x, z, H(x, z) - 0.8, 17, 1.05, h, m);
    for (const [x, z, w, h] of P.obelisks) obelisk(z > C.bounds[3] - 1 ? far : b, [x, H(x, z) - 0.2, z], w, h, 0, Math.floor(rnd() * 4));
    const lying = P.coffins.map(([x, z, turn, tip]) => [[x, H(x, z) + 0.12, z], [tip, turn, 0.08], 0.95]); geo.scatter(g, coffin(), sandyGold, lying);
    geo.scatter(g, beetle(), figure0, P.beetles.map(([x, z, turn, s]) => [[x, H(x, z) - 0.05, z], turn, s * 1.5]));
    for (const [x, z, turn] of P.stairs) for (let j = 0; j < 5; j++) { const q = j * 0.62; if (j === 3) continue; block(b, stone, [x + Math.sin(turn) * q, H(x, z) - 0.7 + j * 0.34 - (j === 4 ? 0.12 : 0), z + Math.cos(turn) * q], [0, turn + (j === 4 ? 0.12 : 0), j === 4 ? 0.06 : 0], [2.6 - (j % 2) * 0.3, 0.75, 0.7], 0.06); }
    // Fallen blocks and pillar drums
    for (let j = 0; j < 44; j++) { const x = C.bounds[0] - 3 + rnd() * (C.bounds[2] - C.bounds[0] + 6), z = C.bounds[1] - 2 + rnd() * (C.bounds[3] - C.bounds[1] + 8); if (dist(x, z) < 1.1 || C.cell(x, z).f.length || (whirl && Math.abs(Math.hypot(x - HUB[0], z - HUB[1]) - 19) < 3)) continue; const s = 0.3 + rnd() * rnd() * 0.9; if (j % 7) block(b, j % 3 ? stone : relief, [x, H(x, z) - 0.25 * s, z], [(rnd() - 0.5) * 0.6, rnd() * 6, (rnd() - 0.5) * 0.6], [s * 1.5, s, s * 1.1], 0.07); else A(b, once('drum', () => geo.cyl(0.95, 0.95, 1.1, 20)), stone, [x, H(x, z) + 0.45, z], [1.5, 0, rnd() * 3], 0.8, pick(TINT)); }
    // Blue fire
    const flame = (x, y, z, s) => { fires.push([x, y, z, s * 0.75]); lights.push([x, y + 0.25, z, s * 3.2, '#2f8cff', 0.5]); };
    for (const s of C.segs) if (s.kind === 'api') flame(s.ax, s.ya + 1.0, s.az, 1);
    for (const [x, z] of P.fires) { const y = -0.05; block(b, relief, [x, GY - 0.5, z], 0, [0.8, y - GY + 0.5, 0.8], 0.05); brazier(b, [x, y, z], 1.15); flame(x, y + 1.2, z, 1.2); }
    const fr = fires.map((f) => new THREE.Vector4(f[0], f[1] + 0.35, f[2], 0.55)); while (fr.length < 6) fr.push(new THREE.Vector4());
    // Streams from the roof
    for (const [x, z, y, w] of P.falls) strips.push([x, z, ROOF, y || H(x, z) - 0.05, w * 1.5]);
    g.add(streams(strips), beams(P.pools), motes(520, [26, 9, 34], [0, 3.6, 12]), fx.flames(fires, { hot: '#d8f4ff', mid: '#2f9dff', cool: '#1c2fe0', bright: 2.1 }), fx.glows(lights, 0.3), fx.glows(sparks, 0.95));
    g.add(fx.puffs(P.falls.filter((p) => !p[2]).map(([x, z, , w]) => [x, H(x, z) + 0.35, z, 1.6 + w * 2]), { light: '#a8794a', dark: '#3a2718', alpha: 0.4 }));
    crawlers(g, C, H, i);
    // The great ring with five seated gods turns around the chamber in the event.
    if (whirl) {
      whirl.position.set(HUB[0], 0, HUB[1]); g.add(whirl); const w = new geo.Batch(), RR = 19;
      for (const [r, wd, n, y, m] of [[RR, 5, 44, GY + 0.12, ringTop], [RR - 2.9, 0.7, 60, GY + 0.3, frieze], [RR + 2.9, 0.7, 72, GY + 0.3, frieze]]) for (let j = 0; j < n; j++) { const a = ((j + 0.5) / n) * 6.2832, l = (6.2832 * r) / n; A(w, once(`g${wd},${n}`, () => { const h = wd / 2, q = [r - h, r + h].map((v) => (3.1416 * v) / n - 0.03), e = geo.extrude([[-q[1], -h], [q[1], -h], [q[0], h], [-q[0], h]], 0.96, 0.03); return e.rotateX(-Math.PI / 2).translate(0, 0.5, 0); }), m, [Math.cos(a) * r, y - 1 + (rnd() - 0.5) * 0.05, Math.sin(a) * r], Math.PI / 2 - a, 1, pick(TINT)); }
      ['elang', 'anjing', 'kucing', 'anjing', 'kucing'].forEach((kind, j) => { const a = Math.PI / 2 + [0, 1.05, -1.05, 2.1, -2.1][j], x = Math.cos(a) * RR, z = Math.sin(a) * RR; put(kind, x, GY + 0.55, z, j ? 1.05 : 1.3, -Math.PI / 2 - a, j ? 0 : 1); block(w, stone, [x, GY - 0.3, z], -Math.PI / 2 - a, [3.4, 0.75, 4.8], 0.08); });
      for (let j = 0; j < 5; j++) { const a = Math.PI / 2 + [0.52, -0.52, 1.57, -1.57, 2.62][j]; obelisk(w, [Math.cos(a) * RR, GY + 0.1, Math.sin(a) * RR], 0.8, 4.4, -a, j); }
      seat(whirl); w.build(whirl, { cast: false });
    }
    b.build(g); if (far !== b) far.build(g, { cast: false });
    g.traverse((o) => { if (o.isMesh && (o.material.userData.flat || o.material === trim || o.material.isShaderMaterial)) o.castShadow = false; });
    // While the tomb turns: more sand falls, and dust rises along the walls
    const quake = new THREE.Group(), dustK = { value: 0 }; if (whirl) {
      const q = [[-8.4, 6.6], [6.4, 7.6], [-3.6, 15.6], [8, 13], [-9.4, 15], [3.4, 27.6], [-5, 28], [10.4, 2], [-10, 26]].map(([x, z], j) => [x, z, ROOF, GY, 0.3 + (j % 3) * 0.28]); quake.add(streams(q)); g.add(quake);
      const n = 46, dust = new THREE.Mesh(inst(new THREE.PlaneGeometry(1, 1), n, [['aP', 4, Array.from({ length: n }, (_, j) => { const a = rnd() * 6.283, r = j % 3 ? 4.9 + rnd() * 0.8 : 16 + rnd() * 1.5; return [HUB[0] + Math.cos(a) * r, 0.1 + rnd() * 0.5, HUB[1] + Math.sin(a) * r, 1.4 + rnd() * 1.6]; }).flat()]]), fxMat({
        uniforms: { ...CK, uK: dustK }, vpars: 'attribute vec4 aP; varying vec3 vK; uniform float uK;', pars: `${LIGHT} varying vec3 vK;`,
        vert: 'float u = fract(uT * 0.45 + aP.x * 1.7 + aP.z); vK = vec3(fract(aP.xz * 0.37), sin(u * 3.14) * uK); vec3 c0 = aP.xyz + vec3(0.0, u * 1.3, 0.0); p = c0 + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * aP.w * (0.6 + u); M = mat4(1.0);',
        frag: 'float n = nz(vUv * 0.5 + vK.xy + uT * 0.02).r * 0.6 + nz(vUv * 1.3 + vK.yx).b * 0.4, r = length(vUv - 0.5) * 2.0; alpha = smoothstep(0.1, 0.7, 1.0 - r + (n - 0.5) * 1.1) * vK.z * 0.62; col = vec3(0.66, 0.37, 0.155) * (0.35 + 0.5 * n + 1.1 * ckAt(vWp).r);'
      })); dust.frustumCulled = false; dust.renderOrder = 921; quake.add(dust);
    }
    let last = 0;
    return {
      update(dt, t, st, v) {
        const e = C.hole.event, on = e && st.flags[F] !== undefined, soon = e && st.round === e.round - 1, u = on ? clamp((t - st.flags[F] - 0.3) / 3, 0, 1) : 0, a = turn * ss(0, 1, u), moving = on && u > 0 && u < 1;
        CK.uCk.value = map; CK.uSw.value.set(HUB[0], HUB[1], Math.cos(a), Math.sin(a)); CK.uFr.value = fr;
        CK.uAw.value += ((moving ? 1.3 : on ? 0.35 : soon ? 0.55 : 0) - CK.uAw.value) * Math.min(1, dt * 3);
        const pits = C.floors.filter((f) => f.patch); SD.uSd.value.forEach((q, j) => { const p = pits[j]?.patch; if (p) q.set(...p); else q.set(0, 0, 0, 0); });
        for (const { m, u: q } of mine) { const k0 = m.motion[0]; if (k0.type === 'spin') { const p = ((((t + v.ahead) / k0.period) % 1) * k0.steps) % 1; q.uPh.value = Math.min(1, p / k0.hold); q.uGo.value = p > k0.hold ? 1 : 0; } else { q.uPh.value = soon ? 0.5 + 0.5 * Math.sin(v.time * 5) : 1; q.uGo.value = moving ? 1 : 0; } }
        if (whirl) { whirl.rotation.y = a; dustK.value += ((moving ? 1 : 0) - dustK.value) * Math.min(1, dt * 4); quake.visible = dustK.value > 0.03; }
        if (moving && v.time - last > 0.09) { // grinding stone
          last = v.time; v.cam.shake = Math.max(v.cam.shake, 0.12); const q = Math.random() * 6.283, z = Math.random() < 0.6 ? 4.7 : 16.2, at = [HUB[0] + Math.cos(q) * z, 0.4, HUB[1] + Math.sin(q) * z]; v.bursts.add(at, v.time, { n: 6, color: '#ffb04a', color2: '#ff7a1e', speed: 2.4, up: 3.4, size: 0.13, life: 0.7, bright: 3 }); if (Math.random() < 0.4) v.debris.add(at, 2, '#a07848', v.time);
        }
      }
    };
  };
  const goldInst = M({ color: '#ffb340', metalness: 1, roughness: 0.28, envMapIntensity: 1.5, rim: ['#ffe0a0', 0.6, 2], surf: 'totalEmissiveRadiance += vec3(0.24, 0.12, 0.02) * (0.3 + 0.7 * sat(wn.y));' });
  const sandyGold = figure('vec3(0.42, 0.28, 0.16) * (0.6 + 0.5 * g1)');
  // Small beetles that walk over the sand in lines
  const crawlers = (g, C, H, i) => {
    const path = [[[-4.4, -4], [-4.6, 3], [-5.2, 9]], [[5.4, -4], [4.6, 2.6], [5.2, 6]], [[-4.2, -4], [-3.9, 0.6], [-9, 3]]][i], n = 16, y = path.map(([x, z]) => H(x, z) + 0.02), f = (v) => v.toFixed(2);
    const m = new THREE.InstancedMesh(once('kumbang', () => sculpt((X, y2, z) => { const x = Math.abs(X); let d = near(qEll(x, y2, z, 0, 0.3, -0.25, 0.6, 0.45, 0.8), 1); d = Math.min(d, near(qEll(x, y2, z, 0, 0.3, 0.6, 0.45, 0.3, 0.35), 1)); for (const [bz, cz] of [[0.6, 1], [0, 0.1], [-0.5, -0.9]]) d = Math.min(d, near(qCap(x, y2, z, 0.4, 0.2, bz, 1.0, 0.05, cz, 0.09, 0.07), 4)); return d; }, [-1.2, -0.2, -1.3], [1.2, 0.9, 1.3], 0.2)), M({
      color: '#0c1c50', metalness: 0.7, roughness: 0.25, envMapIntensity: 1.6, rim: ['#4a90ff', 1.4, 1.8], surf: 'totalEmissiveRadiance += vec3(0.01, 0.05, 0.2);',
      vert: `float id = instanceMatrix[3][0], u = fract(uT * 0.022 + id / ${n}.0) * 2.0, w = 0.0; vec3 A = vec3(${f(path[0][0])}, ${f(y[0])}, ${f(path[0][1])}), B = vec3(${f(path[1][0])}, ${f(y[1])}, ${f(path[1][1])}), D = vec3(${f(path[2][0])}, ${f(y[2])}, ${f(path[2][1])}); vec3 c = u < 1.0 ? mix(A, B, u) : mix(B, D, u - 1.0), h = normalize(u < 1.0 ? B - A : D - B); c.xz += vec2(sin(id * 5.0 + u * 14.0), cos(id * 3.0 + u * 11.0)) * 0.35; w = sin(id * 5.0 + u * 14.0) * 0.3;
        vec3 l = transformed * 0.15; l.y += abs(sin(uT * 16.0 + id * 2.0 + position.x * 3.0)) * 0.012; h = normalize(h + vec3(w, 0.0, 0.0)); transformed = c + vec3(h.z, 0.0, -h.x) * l.x + vec3(0.0, l.y, 0.0) + h * l.z - vec3(id, 0.0, 0.0);`
    }), n);
    for (let j = 0; j < n; j++) m.setMatrixAt(j, new THREE.Matrix4().makeTranslation(j, 0, 0)); m.frustumCulled = false; m.receiveShadow = true; g.add(m);
  };

  // ---------- Hall that all holes share ----------
  const backdrop = (root) => {
    const b = new geo.Batch();
    for (let j = 0; j < 9; j++) for (const s of [-1, 1]) { const z = -8 + j * 10.5; pillar(b, s * 17, z, GY - 1, 19.5, 1.5, 0, reliefBig); if (z > 30) pillar(b, s * 28, z + 4, GY - 1, 19.5, 1.5, 0, reliefBig); }
    for (const s of [-1, 1]) { A(b, once('side', () => geo.box(1.2, 22, 110, 0.05)), reliefWall, [s * 33, GY - 2, 34]); for (let j = 0; j < 10; j++) block(b, stone, [s * 17, ROOF - 1.6, -8 + j * 10.5], 0, [2.4, 1.6, 10.4], 0.1); }
    // End of the hall: a gate between two huge gods
    block(b, reliefWall, [0, GY - 2, 84], 0, [70, 23, 1.5], 0.1); for (const s of [-1, 1]) { A(b, taper(9, 7, 17), reliefWall, [s * 9.5, GY - 1, 76]); A(b, once('korn', () => geo.box(8.4, 1.1, 8.4, 0.3)), stone, [s * 9.5, 15.8, 76]); } block(b, reliefBig, [0, 10, 76], 0, [13, 3, 4], 0.2);
    for (let j = 0; j < 7; j++) block(b, stone, [0, GY - 1 + j * 0.5, 62 + j * 1.6], 0, [16 - j * 0.6, 1.2, 1.7], 0.06);
    b.build(root, { cast: false, receive: false });
    const G2 = (kind, m, list) => geo.scatter(root, STATUE(kind, 0.12), m, list, { cast: false, receive: false });
    G2('anjing', granite, [[[-11, GY - 0.6, 56], Math.PI - 0.15, 3.1], [[11, GY - 0.6, 56], Math.PI + 0.15, 3.1]]);
    // Roof: only visible from below. The sun shines through its holes.
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(70, 116, 1, 1).rotateX(Math.PI / 2), M({ color: '#3a2a20', roughness: 1, side: THREE.FrontSide, surf: `float g2 = nz(vWp.xz * 0.12).b; diffuseColor.rgb *= 0.5 + 0.8 * g2; vec2 bm = abs(fract(vWp.xz / vec2(5.2, 10.5)) - 0.5); diffuseColor.rgb *= 0.35 + 0.65 * smoothstep(0.46, 0.40, max(bm.x, bm.y)); totalEmissiveRadiance += vec3(6.0, 4.4, 2.6) * smoothstep(0.35, 0.8, ckAt(vWp).r) + vec3(0.5, 0.28, 0.1) * ckAt(vWp).g * 0.35;` })); roof.position.set(0, ROOF, 34); root.add(roof);
    const dusty = []; for (let j = 0; j < 26; j++) dusty.push([(rand() - 0.5) * 50, GY + 1 + rand() * 7, 30 + rand() * 46, 12 + rand() * 12]); root.add(fx.puffs(dusty, { light: '#4a2f1c', dark: '#0e090b', bright: 0.45, alpha: 0.4 }));
  };

  return {
    sky: SKY, sun: { dir: SUN, color: '#ffd29a', intensity: 7.6 }, hemi: { sky: '#4c62e6', ground: '#7a4020', intensity: 0.75 }, env: 0.3,
    fog: { color: '#0f0a0e', sunColor: '#3a2212', density: 0.0125, height: 0.02, falloff: 0.3, base: -2, start: 16, max: 0.93 },
    look: { exposure: 1.05, bloom: 0.2, contrast: 0.42, saturation: 1.08, tilt: 0.35, focus: 0.42, vignette: 0.8, grain: 0, rays: 0, shadowTint: [0.95, 0.95, 1.1], lightTint: [1.05, 1.0, 0.92] },
    debris: '#a07848', splash: { color: '#d8a25a', color2: '#8a5a2c', size: 0.42, bright: 0.9 }, soft: true,
    eventCam: { x: 0, y: 2, z: 12, yaw: Math.PI / 2, pitch: 0.42, dist: 27 },
    // Frame drums, lute, and reed flute in a slow desert mode
    music: {
      bpm: 94, root: 50, scale: [0, 1, 4, 5, 7, 8, 10], chords: [0, 0, 0, 1, 0, 3, 1, 0], swing: 0.12,
      layers: [
        { v: 'drum', p: ['0..0..0.0...0...', '0..0..0.0..00.0.'], o: -1, g: 0.3 }, { v: 'wood', p: ['...4..4...4...4.', '..44..4...4..44.'], o: 1, g: 0.06, pan: 0.35 }, { v: 'shaker', p: '0.0.0.0.0.0.0.00', g: 0.035, pan: -0.4 },
        { v: 'bass', p: '0-----0.0---4---', o: -2, g: 0.17 }, { v: 'pad', p: '0---------------', o: -1, g: 0.075 }, { v: 'glass', p: ['4-------7-------', '................'], o: 1, g: 0.05 },
        { v: 'pluck', p: ['0.12.1.0..4.3.1.', '4.3.4.5.4.3.1...', '0.12.4.5..4.3.1.', '................'], o: 0, g: 0.075, pan: -0.3 }, { v: 'flute', p: ['................', '................', '7---8-7-5---4---', '5-4-3-1-0-------'], o: 0, g: 0.09, pan: 0.2 },
        { v: 'gong', p: ['0---------------', '................', '................', '................'], o: -2, g: 0.2, fix: 1 }, { v: 'kick', p: '0.......0..0....', g: 0.2, at: 1 }, { v: 'clap', p: '....0.......0...', g: 0.05, at: 1 }, { v: 'chime', p: '7..4..8..5..7..4', o: 1, g: 0.03, at: 1 }
      ]
    },
    style, backdrop, decorate
  };
}
