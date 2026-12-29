// Pasar Malam: a night market in a flooded street. Style and scenery only.
// Signature: a real mirror picture of all lamps, stretched into streaks on wet paving and water.
import { rope } from '../../render/props.js';

const SKY = /* glsl */`
uniform float uBolt, uShow;
vec3 sky(vec3 d) {
  float h = d.y; vec2 q = normalize(d.xz + 1e-4);
  float mg = pow(sat(dot(q, vec2(0.2, 0.98))), 8.0) * 0.6, cy = pow(sat(dot(q, vec2(-0.78, 0.62))), 3.0), am = pow(sat(dot(q, vec2(0.95, 0.3))), 4.0);
  vec3 glow = vec3(0.17, 0.045, 0.17) * mg + vec3(0.03, 0.34, 0.42) * cy + vec3(0.42, 0.20, 0.06) * am;
  vec3 c = mix(vec3(0.016, 0.060, 0.095), vec3(0.005, 0.012, 0.032), smoothstep(0.0, 0.55, h)) + glow * exp(-max(h, 0.0) * 4.5) * 0.75;
  vec2 a = cloudLayer(d, 0.16, 0.38, 0.004, vec3(0.3, 0.3, 1.0)), b = cloudLayer(d, 0.31, 0.46, 0.007, vec3(0.3, 0.3, 1.0));
  vec3 lit = vec3(0.035, 0.085, 0.13) + glow * exp(-max(h, 0.0) * 2.4) * 0.85 + vec3(0.42, 0.62, 1.25) * uBolt * (0.35 + mg);
  c = mix(c, mix(vec3(0.010, 0.020, 0.042), lit, a.y), a.x * 0.9); c = mix(c, mix(vec3(0.012, 0.024, 0.05), lit, b.y), b.x * 0.55);
  c += vec3(0.20, 0.30, 0.75) * uBolt * 0.3;
  // Soft boxes for the environment map only: wet metal and wet cloth reflect them.
  vec2 s = vec2(atan(d.z, d.x), h); float r = step(0.05, h) * smoothstep(0.85, 0.6, h);
  c += uShow * r * (vec3(2.6, 0.2, 1.3) * step(0.72, sin(s.x * 5.0 + 1.0)) + vec3(0.1, 1.7, 2.1) * step(0.78, sin(s.x * 5.0 + 3.4)) + vec3(2.4, 1.3, 0.4) * step(0.9, sin(s.x * 9.0)));
  return mix(c, mix(uFogA.rgb, uFogB.rgb, 0.0) + glow * 0.35, smoothstep(0.03, -0.05, h));
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, maps, rand, G } = k;
  const WY = -0.72, TY = -0.34; // height of the water, height of the pavement below the stalls
  const CYAN = '#21e6ff', PINK = '#ff2a9c', WARM = '#ffb14a', RED = '#ff3a1c', LIME = '#8dff4a', VIOLET = '#a05cff';
  const uBolt = { value: 0 }, uShow = { value: 1 };
  const P = { uPow: { value: { x: 200, y: 0 } } }, L = { ...P, uLamp: { value: null }, uLb: { value: { x: 0, y: 0, z: 1, w: 1 } } };
  const M = { uMir: { value: null }, uStreak: { value: null }, uMirM: { value: new THREE.Matrix4() } };

  // ---------- Shader parts ----------
  // Power: lamps with z above uPow.x are off. uPow.y is the amount of flicker.
  const POW = `uniform vec2 uPow; float power(vec3 w) { float on = smoothstep(uPow.x + 1.2, uPow.x - 1.2, w.z + sin(w.x * 3.0) * 2.5), fl = fract(sin(floor(uT * 15.0) * 1.7 + floor(w.z * 0.4) * 5.1 + floor(w.x * 0.3) * 2.3) * 437.5); return on * mix(1.0, fl * fl, uPow.y); }`;
  const LAMP = `${POW} uniform sampler2D uLamp; uniform vec4 uLb; vec3 lampAt(vec3 w) { vec4 q = texture2D(uLamp, (w.xz - uLb.xy) * uLb.zw); return q.rgb * power(w) + vec3(1.0, 0.30, 0.07) * q.a * mix(1.9, 0.8, uDark.x); }`;
  // 0 for a point between the camera and the ball
  const NEAR = 'float seen(vec3 w) { if (uEye.w < 0.5) return 1.0; vec3 sf = uEye.xyz - cameraPosition, se = w - cameraPosition; float sL = length(sf); return max(smoothstep(0.8, 3.0, length(cross(se, sf / sL))), step(sL - 0.4, dot(se, sf / sL))); }';
  // uMir: sharp picture. uStreak: the same picture, stretched along the vertical direction. k: share of the streaks.
  const MIRROR = `uniform sampler2D uMir, uStreak; uniform mat4 uMirM;
    vec3 mirrorAt(vec3 w, vec3 N, float k, float lod) { vec3 R = reflect(normalize(w - cameraPosition), N); vec4 u = uMirM * vec4(w + vec3(R.x, max(R.y, 0.004), R.z) * 9.0, 1.0); vec2 v = u.xy / u.w; return mix(min(textureLod(uMir, v, lod).rgb, 4.0), textureLod(uStreak, v, lod * 0.6).rgb, k); }`;
  const RIPPLE = `float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec2 drops(vec2 p, float s) { vec2 q = p * s, i = floor(q), f = fract(q) - 0.5; float h = h1(i), t = fract(uT * (0.7 + h * 0.6) + h * 9.0); vec2 o = f - (vec2(h1(i + 3.1), h1(i + 7.7)) - 0.5) * 0.5; float r = length(o) - t * 0.34; return o * smoothstep(0.09, 0.0, abs(r)) * sin(r * 70.0) * (1.0 - t) * (1.0 - t) * 5.0; }`;

  // ---------- Materials ----------
  const RIMC = ['#6fdcff', 0.5, 2.6];
  const lit = ({ pars = '', surf = '', uniforms = {}, high = 2.8, ...o }) => mat({
    color: '#ffffff', vertexColors: true, rim: RIMC, ...o, uniforms: { ...L, ...uniforms }, pars: LAMP + pars,
    surf: `${surf} totalEmissiveRadiance += diffuseColor.rgb * lampAt(vWp) * (0.5 + 0.35 * sat(wn.y) + 0.35 * sat(-wn.z)) * exp(-max(vWp.y - ${high.toFixed(1)}, 0.0) * 0.5);`
  });
  const paint = lit({ roughness: 0.42, metalness: 0.12, envMapIntensity: 1.5, surf: 'float dg = nz(vWp.xz * 0.21 + vWp.y * 0.17).b; diffuseColor.rgb *= 0.72 + 0.5 * dg; roughnessFactor = mix(0.22, 0.65, dg);' });
  const steel = lit({ roughness: 0.3, metalness: 0.9, envMapIntensity: 1.7 });
  const wood = lit({ ...maps('kayu', 1, 'cn'), roughness: 0.55, envMapIntensity: 1.2, surf: 'diffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.9)) * 2.3; roughnessFactor = 0.35 + 0.4 * nz(vWp.xz * 0.3 + vWp.y * 0.2).b;' });
  const beton = lit({ roughness: 0.6, envMapIntensity: 1, rim: ['#6fdcff', 0.35, 3], surf: `float cn = nz(vWp.xz * 0.19 + vWp.y * 0.23).r, cf = nz(vWp.xz * 0.7 + vWp.y * 0.6).b; diffuseColor.rgb *= (0.6 + 0.7 * cn) * (0.8 + 0.4 * cf); float wl = smoothstep(0.0, 0.5, vWp.y - ${WY.toFixed(2)} - 0.1 + (cf - 0.5) * 0.3); diffuseColor.rgb *= mix(0.35, 1.0, wl); roughnessFactor = mix(0.15, 0.75, wl);` });
  // Cloth is thin: the bulbs below shine through.
  const cloth = lit({ roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.8, high: 4, surf: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.55, 0.25) * power(vWp) * 0.26;' });
  const paper = mat({ color: '#ffffff', vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, surf: 'totalEmissiveRadiance += diffuseColor.rgb * mix(2.6, 1.5, uDark.x) * (0.55 + 0.75 * sat(1.0 - abs(wn.y)));' });
  const coal = mat({ color: '#1a0c08', emissive: '#ff4a10', emissiveIntensity: 3.4, vertexColors: true });
  // Neon tubes and bulbs. The color is in the vertex.
  const tube = fxMat({ transparent: false, depthWrite: true, vertexColors: true, uniforms: P, pars: `varying vec3 vK; ${POW}`, vpars: 'varying vec3 vK;', vert: 'vK = color.rgb;', frag: 'float pw = power(vWp); float cr = sat(dot(normalize(vN), V)); col = vK * (0.05 + pw * (1.0 + 1.5 * cr * cr)) + pw * cr * cr * 0.35;' });

  // ---------- Pictures: neon letters and painted banners ----------
  const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; draw(x); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; };
  const FONT = '"Arial Rounded MT Bold", "Trebuchet MS", "Roboto", sans-serif';
  const fit = (x, s, w, px, f = FONT, st = '900') => { do { x.font = `${st} ${px}px ${f}`; px -= 3; } while (x.measureText(s).width > w); };
  const NEON = ['SATE', 'BAKSO', 'MARTABAK', 'KOPI', 'ES CENDOL', 'NASI GORENG', 'JAMU', 'PASAR MALAM', 'JAJANAN', 'BIANGLALA', 'SOTO', 'DANGDUT'];
  // Icons in a box of 100 x 100
  const ICON = [
    (x) => { x.beginPath(); x.arc(50, 48, 34, 0, Math.PI); x.closePath(); x.moveTo(36, 88); x.lineTo(64, 88); x.stroke(); for (const q of [36, 50, 64]) { x.beginPath(); x.moveTo(q, 38); x.bezierCurveTo(q - 9, 28, q + 9, 20, q, 8); x.stroke(); } }, // bowl
    (x) => { x.beginPath(); x.moveTo(10, 90); x.lineTo(92, 8); x.stroke(); for (const q of [32, 50, 68]) { x.beginPath(); x.ellipse(q, 100 - q, 13, 9, -0.78 + 1.57, 0, 6.3); x.stroke(); } }, // skewer
    (x) => { x.beginPath(); x.moveTo(24, 20); x.lineTo(32, 90); x.lineTo(68, 90); x.lineTo(76, 20); x.closePath(); x.moveTo(27, 44); x.lineTo(73, 44); x.moveTo(56, 40); x.lineTo(66, 4); x.stroke(); }, // glass
    (x) => { x.beginPath(); for (let i = 0; i <= 10; i++) { const a = i * 0.6283 - 1.571, r = i % 2 ? 18 : 42; x.lineTo(50 + Math.cos(a) * r, 52 + Math.sin(a) * r); } x.stroke(); } // star
  ];
  const neonT = canvas(1024, 1024, (x) => { // red: tube, green: glow
    x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 1024); x.globalCompositeOperation = 'lighter'; x.lineJoin = x.lineCap = 'round';
    const twice = (fn) => { x.strokeStyle = x.shadowColor = '#00c000'; x.shadowBlur = 26; x.lineWidth = 7; fn(); fn(); x.shadowBlur = 0; x.strokeStyle = '#ff0000'; x.lineWidth = 4.5; fn(); };
    NEON.forEach((s, i) => { x.save(); x.translate((i % 2) * 512 + 256, Math.floor(i / 2) * 128 + 66); fit(x, s, 440, 92); twice(() => x.strokeText(s, 0, 0)); x.restore(); });
    ICON.forEach((f, i) => { x.save(); x.translate(i * 256 + 28, 768 + 28); x.scale(2, 2); twice(() => { x.save(); x.lineWidth *= 0.62; f(x); x.restore(); }); x.restore(); });
  });
  const BANNER = [['SATE MADURA', 'Ayam  Kambing  Lontong', '#c4161c', '#ffe14a'], ['BAKSO URAT', 'Mie Ayam  Es Teh', '#0d6b53', '#fff3c4'], ['MARTABAK', 'Manis  Telur  Keju', '#5b1a8a', '#ffd23c'], ['WEDANG JAHE', 'Kopi  Susu  STMJ', '#8a3c0c', '#ffe9b0'], ['ES CENDOL', 'Dawet  Es Campur', '#0a5fa8', '#d8ffe9'], ['NASI GORENG', 'Pedas Gila  Kwetiau', '#b8380c', '#ffe9a0'], ['JAMU GENDONG', 'Sehat  Kuat  Segar', '#33691e', '#fff59d'], ['LEMPAR GELANG', 'Hadiah Boneka', '#c2185b', '#fff7d0'], ['PASAR MALAM', 'Setiap Malam', '#12306b', '#ffd23c'], ['GORENGAN', 'Tahu  Tempe  Pisang', '#a32a00', '#ffeeba']];
  const bannerT = canvas(1024, 1024, (x) => BANNER.forEach(([a, b, bg, ink], i) => {
    x.save(); x.translate((i % 2) * 512, Math.floor(i / 2) * 200); x.fillStyle = bg; x.fillRect(0, 0, 512, 200); x.fillStyle = ink; x.globalAlpha = 0.16; for (let j = -2; j < 12; j++) { x.beginPath(); x.moveTo(256, 260); const q = -3.1 + j * 0.31; x.lineTo(256 + Math.cos(q) * 600, 260 + Math.sin(q) * 600); x.lineTo(256 + Math.cos(q + 0.15) * 600, 260 + Math.sin(q + 0.15) * 600); x.fill(); } x.globalAlpha = 1;
    x.fillRect(0, 0, 512, 9); x.fillRect(0, 191, 512, 9); fit(x, a, 460, 104, '"Arial Black", Impact, "Roboto", sans-serif'); x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = 10; x.lineJoin = 'round'; x.strokeText(a, 256, 84); x.fillText(a, 256, 84); x.font = `700 30px ${FONT}`; x.fillText(b, 256, 158); x.restore();
  }));
  bannerT.colorSpace = THREE.SRGBColorSpace;
  // Flat plate in the XY plane, front to +z, with a cell of a picture. box: x, y, w, h in 0..1 from the top left.
  const plate = (w, h, [x, y, cw, ch]) => { const a = w / 2, u0 = x, u1 = x + cw, v0 = 1 - y - ch, v1 = 1 - y; return geo.fromTris([-a, 0, 0, a, 0, 0, a, h, 0, -a, 0, 0, a, h, 0, -a, h, 0], [u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1]); };
  const word = (s) => { const i = NEON.indexOf(s); return [(i % 2) * 0.5, Math.floor(i / 2) * 0.125, 0.5, 0.125]; }, icon = (i) => [i * 0.25, 0.75, 0.25, 0.25], bannerBox = (i) => [(i % 2) * 0.5, Math.floor(i / 2) * 0.1953, 0.5, 0.1953];
  const neon = fxMat({ add: true, vertexColors: true, uniforms: { ...P, uEye: G.uEye, uT0: { value: neonT } }, pars: `varying vec3 vK; uniform sampler2D uT0; uniform vec4 uEye; ${NEAR} ${POW}`, vpars: 'varying vec3 vK;', vert: 'vK = color.rgb;', frag: 'vec4 t = texture2D(uT0, vUv); col = (vK * t.g * 1.25 + mix(vK, vec3(1.0), 0.55) * t.r * 2.6) * power(vWp) + vK * t.r * 0.04; col *= seen(vWp);' });
  const banner = lit({ map: bannerT, vertexColors: false, roughness: 0.6, side: THREE.DoubleSide, rim: undefined, surf: 'totalEmissiveRadiance += diffuseColor.rgb * power(vWp) * 0.6;' });

  // ---------- Sprites: bulbs, glows, steam ----------
  // list: [x, y, z, size, color, brightness, kind]. kind 0: bulb with power, 1: always on, 2: glow only with power, 3: glow only, always on
  const quads = (n) => { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; for (const a of ['position', 'uv', 'normal']) g.setAttribute(a, q.attributes[a]); g.instanceCount = n; return g; };
  const inst = (g, name, list, n) => g.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(list.flat()), n));
  const FACE = 'vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x * sx + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y * sx';
  const uFat = { value: 1 }; // the mirror picture uses larger bulbs, so that their streaks are strong
  const lampM = fxMat({
    add: true, uniforms: { ...P, uFat }, vpars: `attribute vec4 aP, aK; varying vec4 vK; uniform float uFat; ${POW}`, pars: 'varying vec4 vK;',
    vert: `vec3 w0 = (M * vec4(aP.xyz, 1.0)).xyz; float al = step(0.5, mod(aK.w, 2.0)); vK = vec4(aK.rgb * mix(power(w0), mix(1.5, 1.0, uDark.x), al), step(aK.w, 1.5)); float sx = aP.w * mix(1.0, uFat, vK.a); p = w0 + ${FACE}; M = mat4(1.0);`,
    frag: 'float r = length(vUv - 0.5) * 2.0; col = vK.rgb * pow(sat(1.0 - r), 2.6) * 0.8 + (vK.rgb + max(vK.r, vK.g) * 0.5) * vK.a * smoothstep(0.26, 0.16, r) * 3.0;'
  });
  const sprites = (parent, list) => { const g = quads(list.length); inst(g, 'aP', list.map((l) => l.slice(0, 4)), 4); inst(g, 'aK', list.map((l) => [...new THREE.Color(l[4]).multiplyScalar(l[5] ?? 1).toArray(), l[6] ?? 0]), 4); const m = new THREE.Mesh(g, lampM); m.frustumCulled = false; m.renderOrder = 945; parent.add(m); return m; };
  const steamM = fxMat({
    uniforms: L, vpars: 'attribute vec4 aP; attribute float aQ; varying vec2 vR;', pars: `varying vec2 vR; ${LAMP}`,
    vert: `float u = fract(uT * 0.17 + aQ); vR = vec2(u, aQ * 3.7); vec3 w0 = aP.xyz + vec3(sin(u * 4.0 + aQ * 40.0) * 0.22 + u * 0.7, u * 2.1, 0.0) * aP.w; float sx = aP.w * (0.4 + u * 1.5); p = w0 + ${FACE}; M = mat4(1.0);`,
    frag: 'vec2 q = (vUv - 0.5) * 2.0; float n = nz(vUv * 0.35 + vR.y + vec2(0.0, -uT * 0.05)).r; alpha = smoothstep(0.1, 0.7, 1.0 - length(q) + (n - 0.5) * 1.1) * smoothstep(0.0, 0.2, vR.x) * (1.0 - vR.x) * 0.75; col = vec3(0.05, 0.08, 0.11) * (0.3 + uDark.x) + (lampAt(vWp) * 0.3 + vec3(0.62, 0.46, 0.34) * power(vWp)) * (0.4 + n);'
  });
  const steam = (parent, list) => { if (!list.length) return; const g = quads(list.length * 5); inst(g, 'aP', list.flatMap((l) => [0, 1, 2, 3, 4].map(() => l)), 4); inst(g, 'aQ', list.flatMap((_, i) => [0, 1, 2, 3, 4].map((j) => j / 5 + i * 0.13)), 1); const m = new THREE.Mesh(g, steamM); m.frustumCulled = false; m.renderOrder = 930; parent.add(m); };

  // ---------- Light map: colored pools of light around each lamp ----------
  // lamps: [x, height, z, color, strength, always]
  const LB = [-22, -14, 44, 60], LW = 132, LH = 180;
  const bake = (lamps) => {
    const f = new Float32Array(LW * LH * 4), d = new Uint16Array(f.length), c = new THREE.Color();
    for (const [x, h, z, tint, s, always] of lamps) {
      c.set(tint).multiplyScalar(s); const q = Math.max(0.35, h), R = q * 4, sx = LW / LB[2], sz = LH / LB[3];
      for (let j = Math.max(0, Math.floor((z - R - LB[1]) * sz)); j <= Math.min(LH - 1, (z + R - LB[1]) * sz); j++) for (let i = Math.max(0, Math.floor((x - R - LB[0]) * sx)); i <= Math.min(LW - 1, (x + R - LB[0]) * sx); i++) {
        const dx = (i + 0.5) / sx + LB[0] - x, dz = (j + 0.5) / sz + LB[1] - z, e = (dx * dx + dz * dz) / (q * q); if (e > 16) continue;
        const v = (1 + e) ** -1.5 - 0.0143, o = (j * LW + i) * 4;
        if (always) f[o + 3] += v * s; else { f[o] += v * c.r; f[o + 1] += v * c.g; f[o + 2] += v * c.b; }
      }
    }
    for (let i = 0; i < f.length; i++) d[i] = THREE.DataUtils.toHalfFloat(Math.max(0, f[i]));
    const t = new THREE.DataTexture(d, LW, LH, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  };
  L.uLb.value = { x: LB[0], y: LB[1], z: 1 / LB[2], w: 1 / LB[3] };
  const lampMaps = []; let pending = []; // lamps from the course style, before decorate() reads them

  // ---------- Floors ----------
  const WET = `float g1 = nz(vWp.xz * 0.05).r, g2 = nz(vWp.xz * 0.33).b, far = length(vWp - cameraPosition);`;
  const SHINE = (dry, wetK) => `vec2 rp = pd > 0.02 && far < 30.0 ? (drops(vWp.xz, 1.7) + drops(vWp.xz + 0.37, 2.6)) * smoothstep(30.0, 8.0, far) : vec2(0.0);
      vec3 Nw = normalize(mix(vec3(wn.x * 0.35, wn.y, wn.z * 0.35), vec3(0.0, 1.0, 0.0), pd) + vec3(rp.x, 0.0, rp.y) * pd * 0.5); float fr = pow(1.0 - sat(dot(Nw, normalize(cameraPosition - vWp))), 3.0);
      vec3 mi = mirrorAt(vWp, Nw, mix(1.0, 0.8, pd), mix(4.0, 1.0, pd)); totalEmissiveRadiance += mix(mi * vec3(0.52, 0.86, 0.92) * ${dry}, mi * ${wetK}, pd) * (0.45 + 1.1 * fr);`;
  const floor = floorMat({
    ...maps('ubin', 0.95, 'cn'), color: '#ffffff', roughness: 0.6, envMapIntensity: 0.9, uniforms: { ...L, ...M }, pars: LAMP + MIRROR + RIPPLE,
    surf: `${WET} float lu = dot(diffuseColor.rgb, vec3(0.33)); vec3 al = vec3(0.070, 0.148, 0.176) * (0.45 + lu * 2.2) * (0.72 + 0.56 * g1) * (0.88 + 0.24 * g2);
      float ln = smoothstep(0.05, 0.02, abs(de - 0.36)) * smoothstep(0.42, 0.55, g2 + 0.12); al = mix(al, vec3(0.75, 0.62, 0.22), ln * 0.75);
      float pd = smoothstep(0.525, 0.60, nz(vWp.xz * 0.062 + 0.13).r + (g2 - 0.5) * 0.10) * smoothstep(0.15, 0.6, de); al *= mix(1.0, 0.42, pd); diffuseColor.rgb = al; roughnessFactor = mix(0.42 + g2 * 0.2, 0.08, pd); normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), pd * 0.9));
      totalEmissiveRadiance += al * lampAt(vWp) * 0.85; ${SHINE('0.75', '2.3')}`
  });
  // Plank floors. dir: angle of the boards.
  const plank = (dir, tint) => floorMat({
    color: '#ffffff', roughness: 0.6, envMapIntensity: 1, uniforms: { ...L, ...M, uDir: { value: { x: Math.cos(dir), y: Math.sin(dir) } }, uTint: { value: new THREE.Color(tint) } }, pars: `${LAMP + MIRROR + RIPPLE} uniform vec2 uDir; uniform vec3 uTint;`,
    surf: `${WET} vec2 bq = vec2(dot(vWp.xz, uDir), dot(vWp.xz, vec2(-uDir.y, uDir.x))); float bi = floor(bq.y / 0.34), bf = fract(bq.y / 0.34), hb = h1(vec2(bi, 3.0)), gr = nz(vec2(bq.x * 0.10 + hb * 3.0, bq.y * 1.5)).r, gf = nz(vec2(bq.x * 0.35 + hb, bq.y * 4.5)).b;
      float px = fwidth(bq.y) / 0.34, gap = mix(smoothstep(0.03, 0.07 + px, bf) * smoothstep(1.0, 0.97 - px, bf), 0.86, sat(px * 5.0 - 0.5)); vec3 al = uTint * (0.62 + 0.6 * hb) * (0.6 + 0.85 * gr) * (0.75 + 0.5 * gf); al = mix(vec3(0.006, 0.007, 0.010), al, gap);
      float nail = smoothstep(0.03, 0.018, length(vec2(abs(fract(bq.x / 1.3) - 0.5) * 1.3 - 0.55, (abs(bf - 0.5) - 0.28) * 0.34))); al *= 1.0 - nail * 0.7;
      float pd = smoothstep(0.55, 0.62, nz(vWp.xz * 0.075 + 0.4).r + (gr - 0.5) * 0.25) * gap * 0.8; al *= mix(1.0, 0.5, pd); diffuseColor.rgb = al; roughnessFactor = mix(0.35 + gf * 0.3, 0.1, pd);
      totalEmissiveRadiance += al * lampAt(vWp) * 1.1; ${SHINE('0.5', '1.7')} totalEmissiveRadiance *= gap * 0.85 + 0.15;`
  });
  const planks = new Map(), plankFor = (f) => { const a = f.poly, d = f.round || f.kind === 'panggung' ? 0 : Math.atan2(a[2][1] - a[1][1], a[2][0] - a[1][0]), key = `${d.toFixed(2)}|${f.kind}`; if (!planks.has(key)) planks.set(key, plank(d, f.kind === 'panggung' ? '#6e5a50' : '#94744f')); return planks.get(key); };
  const water = fxMat({
    transparent: false, depthWrite: true, side: THREE.FrontSide, uniforms: { ...L, ...M }, pars: LAMP + MIRROR + RIPPLE,
    frag: `float far = length(vWp - cameraPosition), fd = smoothstep(60.0, 6.0, far); vec2 q = vWp.xz; vec2 wv = vec2(nz(q * 0.10 + uT * 0.012).r - 0.5, nz(q.yx * 0.12 - uT * 0.014).r - 0.5) * 0.22 + vec2(nz(q * 0.5 + uT * 0.03).b - 0.5, nz(q.yx * 0.5 - uT * 0.03).b - 0.5) * 0.10 * fd;
      if (far < 34.0) wv += (drops(q, 1.1) + drops(q + 0.41, 1.9)) * 0.42 * smoothstep(34.0, 8.0, far);
      vec3 N = normalize(vec3(wv.x * 0.8, 1.0, wv.y)); float fr = pow(1.0 - sat(dot(N, V)), 3.0); vec3 mi = mirrorAt(vWp, N, 0.55, 0.6);
      col = vec3(0.004, 0.016, 0.026) * (0.4 + 0.6 * uDark.x) + mix(vec3(0.010, 0.045, 0.070), uFogA.rgb, 0.4) * fr * uDark.x + lampAt(vWp) * vec3(0.022, 0.034, 0.042) + mi * vec3(0.85, 1.0, 1.05) * (0.24 + 1.0 * fr); alpha = 1.0;`
  });

  // ---------- Reusable shapes ----------
  const pole = (r, h) => geo.cyl(r, r, h, 6), seg6 = geo.cyl(1, 1, 1, 6);
  // Straight bar between two points
  const bar = (add, m, a, c, r, t) => { const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l = Math.hypot(...d), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(d[0] / l, d[1] / l, d[2] / l)); add(seg6, m, new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(r, l, r)), 0, 1, t); };
  // Striped awning. The back edge is high, the front edge (+z) is low and has scallops.
  const awning = (w, d, rise, n, c1, c2, drop = 0.26) => {
    const pos = [], col = [], C = [new THREE.Color(c1), new THREE.Color(c2)], sw = w / n, S = 5, y = (t) => rise * (1 - t) + Math.sin(t * Math.PI) * 0.1 * rise, tri = (c, ...p) => { pos.push(...p); for (let i = 0; i < 3; i++) col.push(c.r, c.g, c.b); };
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + i * sw, x1 = x0 + sw, c = C[i % 2];
      for (let j = 0; j < S; j++) { const t0 = j / S, t1 = (j + 1) / S, a = [x0, y(t0), t0 * d], b = [x1, y(t0), t0 * d], e = [x1, y(t1), t1 * d], f = [x0, y(t1), t1 * d]; tri(c, ...a, ...f, ...e); tri(c, ...a, ...e, ...b); }
      const y0 = y(1), m = drop * 0.45, top = [[x0, y0, d], [x1, y0, d], [x1, y0 - m, d + 0.03], [x0, y0 - m, d + 0.03]]; tri(c, ...top[0], ...top[3], ...top[2]); tri(c, ...top[0], ...top[2], ...top[1]);
      for (let j = 0; j < 6; j++) { const a = Math.PI * (j / 6), b = Math.PI * ((j + 1) / 6), q = (u) => [x0 + sw / 2 - Math.cos(u) * sw / 2, y0 - m - Math.sin(u) * (drop - m), d + 0.03]; tri(c, x0 + sw / 2, y0 - m, d + 0.03, ...q(a), ...q(b)); }
    }
    const g = geo.fromTris(pos); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
  };
  const lampion = geo.lathe([[0.1, -0.02], [0.2, 0.03], [0.29, 0.13], [0.32, 0.25], [0.29, 0.37], [0.2, 0.47], [0.1, 0.52]], 12, 0.9), cap = geo.lathe([[0, 0], [0.12, 0], [0.12, 0.05], [0, 0.05]], 8);
  const lantern = (S, [x, y, z], s = 1, tint = RED, light = 1) => {
    S.b.add(lampion, paper, [x, y - 0.6 * s, z], rand() * 3, s, tint); for (const h of [-0.66, -0.09]) S.b.add(cap, paint, [x, y + h * s, z], 0, s, '#d8a02c'); S.b.add(geo.box(0.05, 0.3, 0.05, 0.01), cloth, [x, y - 0.96 * s, z], 0.6, s, '#ffcf4a');
    S.dots.push([x, y - 0.35 * s, z, 2.1 * s, tint, 0.32, 3]); if (light) S.lamps.push([x, Math.max(0.6, y - 0.4), z, tint, 0.85 * light, 1]);
  };
  // Lantern on a bamboo pole that marks the edge of the course
  const marker = (S, x, z, y0 = 0, h = 1.9, lean = 0.45) => { const c = Math.sign(lean) || 1; bar((...a) => S.b.add(...a), wood, [x, WY - 0.3, z], [x, y0 + h, z], 0.045, '#c9a25c'); bar((...a) => S.b.add(...a), wood, [x, y0 + h - 0.02, z], [x - lean, y0 + h + 0.22, z], 0.035, '#c9a25c'); void c; lantern(S, [x - lean, y0 + h + 0.18, z], 0.95, rand() < 0.4 ? '#ff9a1e' : RED, 1.5); };
  // Rope with bulbs
  const string = (S, a, c, sag, n, tints = [WARM], size = 0.62, light = 0.55) => {
    const [g, pts] = rope(a, c, sag, 0.017, n + 2); S.b.add(g, paint, [0, 0, 0], 0, 1, '#10151c');
    pts.slice(1, -1).forEach((p, i) => { const t = tints[i % tints.length]; S.dots.push([p[0], p[1] - 0.1, p[2], size, t, 1, 0]); if (i % 3 === 1) S.lamps.push([p[0], Math.max(1.4, p[1] * 0.75), p[2], t, light * 0.55]); });
  };
  const tone = (l) => l[Math.floor(rand() * l.length)];

  // A food stall. The front is +z in local coordinates.
  const STRIPE = [['#d3202a', '#f4ead2'], ['#0f8f8a', '#f4ead2'], ['#f0a51e', '#f4ead2'], ['#2a5fd0', '#f4ead2'], ['#c42a7c', '#f7d9a0'], ['#2f9a4a', '#f4ead2']];
  const warung = (S, x, z, dir, { menu = 0, sign, tint = PINK, st = 0, w = 3.2, d = 1.9, y = TY, food = 'panci', up = 0 }) => {
    const m = geo.matrix([x, y, z], dir), add = (g, q, p, r, s, t) => S.b.add(g, q, m.clone().multiply(p?.isMatrix4 ? p : geo.matrix(p, r, s)), 0, 1, t), at = (px, py, pz) => { const v = new THREE.Vector3(px, py, pz).applyMatrix4(m); return [v.x, v.y, v.z]; };
    const [c1, c2] = STRIPE[st % STRIPE.length], h = 2.25, a = w / 2;
    add(geo.box(w + 0.2, 0.14, d + 0.2, 0.03), wood, [0, 0, 0], 0, 1, '#a88460');
    for (const q of [-1, 1]) { add(pole(0.05, h + 0.75), paint, [q * a, 0.1, -d / 2], 0, 1, '#4c5a66'); add(pole(0.045, h), paint, [q * a, 0.1, d / 2], 0, 1, '#4c5a66'); }
    add(geo.box(w, 2.3, 0.06, 0.02), cloth, [0, 0.4, -d / 2 + 0.02], 0, 1, tone(['#2467b8', '#d8792a', '#1f8a78'])); for (const q of [-1, 1]) add(geo.box(0.05, 1.5, d * 0.7, 0.02), cloth, [q * a, 0.9, -d * 0.14], 0, 1, '#2f6aa8');
    add(geo.box(w - 0.1, 0.82, 0.5, 0.04), paint, [0, 0.14, d / 2 - 0.28], 0, 1, '#8d4a26'); add(geo.box(w + 0.06, 0.07, 0.72, 0.02), paint, [0, 0.95, d / 2 - 0.26], 0, 1, '#efe2c4'); add(plate(w - 0.16, 0.74, bannerBox(menu)), banner, [0, 0.17, d / 2 - 0.01]);
    // Shelf with jars at the back
    for (const q of [1.15, 1.62]) { add(geo.box(w - 0.3, 0.05, 0.3, 0.01), wood, [0, q, -d / 2 + 0.22], 0, 1, '#c79a68'); for (let i = 0; i < 7; i++) { const jh = 0.2 + rand() * 0.16; add(geo.cyl(0.075, 0.07, jh, 8), rand() < 0.35 ? cloth : paint, [(-0.5 + (i + 0.5) / 7) * (w - 0.5), q + 0.05, -d / 2 + 0.22], 0, 1, tone(['#e2572e', '#f0b52e', '#6ac04a', '#f3e6c8', '#c7356a', '#3fa8c8'])); } }
    if (food === 'panci') { add(geo.lathe([[0, 0], [0.3, 0], [0.34, 0.08], [0.34, 0.42], [0.37, 0.45], [0.31, 0.45], [0.3, 0.36], [0, 0.34]], 16), steel, [-a * 0.45, 1.02, d / 2 - 0.3], 0, 1, '#cfd6da'); S.steam.push([...at(-a * 0.45, 1.5, d / 2 - 0.3), 0.8]); for (let i = 0; i < 5; i++) add(geo.lathe([[0.05, 0], [0.13, 0.09], [0.11, 0.09], [0, 0.05]], 10), paint, [0.1 + i * 0.27, 1.02, d / 2 - 0.2 - (i % 2) * 0.16], 0, 1, i % 2 ? '#f4efe2' : '#3f8fd0'); } else if (food === 'bara') {
      add(geo.box(1.3, 0.16, 0.34, 0.03), steel, [-a * 0.3, 1.02, d / 2 - 0.26], 0, 1, '#6a6f76'); for (let i = 0; i < 9; i++) add(geo.rock(i % 4, 0.075, { detail: 0, cuts: 6 }), coal, [-a * 0.3 - 0.55 + i * 0.137, 1.17, d / 2 - 0.26 + (i % 2) * 0.1 - 0.05], i); for (let i = 0; i < 10; i++) { add(geo.box(0.022, 0.018, 0.56, 0.004), wood, [-a * 0.3 - 0.56 + i * 0.125, 1.25, d / 2 - 0.18], 0, 1, '#f0d8a0'); add(geo.box(0.06, 0.05, 0.3, 0.02), paint, [-a * 0.3 - 0.56 + i * 0.125, 1.24, d / 2 - 0.26], 0, 1, '#7a3412'); }
      S.steam.push([...at(-a * 0.3, 1.35, d / 2 - 0.3), 1]); S.dots.push([...at(-a * 0.3, 1.25, d / 2 - 0.2), 1.5, '#ff5a14', 0.5, 3]); S.lamps.push([...at(-a * 0.3, 0, d / 2 + 0.3).map((v, i) => (i === 1 ? 1 : v)), RED, 0.7, 1]);
    } else for (let i = 0; i < 6; i++) { const q = -a + 0.35 + i * (w - 0.7) / 5; add(geo.lathe([[0, 0], [0.13, 0], [0.15, 0.3], [0.1, 0.36], [0.11, 0.4], [0, 0.4]], 10), cloth, [q, 1.02, d / 2 - 0.28], 0, 1, ['#58d66a', '#ff7ab0', '#ffb52e', '#c9f2ff', '#a45cff', '#ff5a3c'][i]); }
    add(awning(w + 0.6, d + 1.15, 0.72, Math.round(w * 2.6), c1, c2), cloth, [0, h - 0.02, -d / 2 - 0.12]);
    const nb = Math.round(w * 1.6); for (let i = 0; i < nb; i++) S.dots.push([...at((-0.5 + (i + 0.5) / nb) * (w + 0.3), h - 0.36, d / 2 + 0.92), 0.5, '#ffc873', 1.1, 0]);
    S.dots.push([...at(0, 1.55, d * 0.15), 3.6, '#ff9434', 0.34, 2]); S.lamps.push([...at(0, 0, d * 0.75).map((v, i) => (i === 1 ? 1.7 : v)), '#ff9438', 0.85]);
    if (sign !== undefined) {
      const isWord = typeof sign === 'string', sw = isWord ? Math.min(3, 0.55 + sign.length * 0.3) : 1.05, sh = isWord ? sw * 0.25 : 1.05, sy = h + 0.78 + up;
      add(geo.box(sw + 0.14, sh + 0.12, 0.1, 0.03), paint, [0, sy, 0.1], 0, 1, '#10131c'); for (const q of [-1, 1]) add(pole(0.03, 0.6 + up), paint, [q * sw * 0.36, h + 0.3, 0.05], 0, 1, '#39424c'); add(plate(sw, sh, isWord ? word(sign) : icon(sign)), neon, [0, sy + 0.06, 0.17], 0, 1, tint);
      const e = 0.03, y0 = sy + 0.02, y1 = sy + sh + 0.1; for (const [p, q] of [[[-sw / 2, y0], [sw / 2, y0]], [[sw / 2, y0], [sw / 2, y1]], [[sw / 2, y1], [-sw / 2, y1]], [[-sw / 2, y1], [-sw / 2, y0]]]) bar(add, tube, [...p, 0.17], [...q, 0.17], e, tint === PINK ? CYAN : tint === CYAN ? PINK : WARM);
      S.dots.push([...at(0, sy + sh / 2, 0.4), sw * 1.9, tint, 0.2, 2]); S.lamps.push([...at(0, 0, 1.6).map((v, i) => (i === 1 ? 2.2 : v)), tint, 0.62]);
    }
  };

  // Three-wheeled becak. It faces +x in local coordinates.
  const becak = (S, x, y, z, dir, c1 = '#1f8fc8', c2 = '#f2c52e') => {
    const m = geo.matrix([x, y, z], dir), add = (g, q, p, r, s, t) => S.b.add(g, q, m.clone().multiply(p?.isMatrix4 ? p : geo.matrix(p, r, s)), 0, 1, t);
    for (const [wx, wz] of [[0.5, -0.58], [0.5, 0.58], [-1.25, 0]]) { add(wheelG, paint, [wx, 0.44, wz], [Math.PI / 2, 0, 0], 1.18, '#12151a'); for (let i = 0; i < 6; i++) add(geo.box(0.02, 0.82, 0.02, 0.004), steel, [wx + Math.sin(i * 0.5236) * 0.41, 0.44 - Math.cos(i * 0.5236) * 0.41, wz], [0, 0, i * 0.5236], 1, '#d5dce2'); }
    add(geo.box(0.95, 0.5, 0.92, 0.08), paint, [0.4, 0.38, 0], 0, 1, c1); add(geo.box(0.5, 0.1, 0.9, 0.04), paint, [0.9, 0.34, 0], [0, 0, -0.2], 1, c2); add(geo.box(0.6, 0.16, 0.84, 0.06), paint, [0.42, 0.86, 0], 0, 1, '#b8202c'); add(geo.box(0.14, 0.75, 0.88, 0.05), paint, [0.02, 0.9, 0], [0, 0, 0.18], 1, '#b8202c');
    for (const q of [-1, 1]) { add(geo.box(0.8, 0.09, 0.03, 0.01), paint, [0.4, 0.66, q * 0.47], 0, 1, c2); for (const u of [0, 0.8]) bar(add, steel, [u, 0.9, q * 0.45], [u, 1.82 - u * 0.25, q * 0.45], 0.02, '#d5dce2'); }
    add(awning(1.0, 1.05, 0.34, 6, c1, c2, 0.14), cloth, [-0.1, 1.62, 0], Math.PI / 2); bar(add, paint, [0.1, 0.5, 0], [-1.25, 0.44, 0], 0.035, c2); bar(add, paint, [-0.75, 0.46, 0], [-0.95, 1.0, 0], 0.03, c2); add(geo.box(0.34, 0.09, 0.2, 0.04), paint, [-0.95, 1.0, 0], 0, 1, '#1a1a1e'); bar(add, steel, [-0.12, 1.12, -0.32], [-0.12, 1.12, 0.32], 0.022, '#d5dce2');
  };
  const crates = (S, x, y, z, n = 3) => { for (let i = 0; i < n; i++) { const p = [x + (i % 2) * 0.66 - (i > 1 ? 0.3 : 0), y + (i > 1 ? 0.52 : 0), z + (i % 2) * 0.12], r = (rand() - 0.5) * 0.4; S.b.add(geo.box(0.56, 0.44, 0.56, 0.02), wood, p, r, 1, '#6a4a30'); for (const h of [0.02, 0.19, 0.36]) S.b.add(geo.box(0.62, 0.12, 0.62, 0.02), wood, [p[0], p[1] + h, p[2]], r, 1, '#d8a868'); } };
  // Stack of loudspeakers with neon rings
  const speakers = (S, x, y, z, dir, n = 3) => { const m = geo.matrix([x, y, z], dir), add = (g, q, p, r, s, t) => S.b.add(g, q, m.clone().multiply(geo.matrix(p, r, s)), 0, 1, t); for (let i = 0; i < n; i++) { add(geo.box(1.5, 1.16, 1, 0.06), paint, [0, i * 1.18, 0], 0, 1, '#181b24'); for (const [u, h, r] of [[-0.34, 0.5, 0.32], [0.38, 0.5, 0.32], [0, 0.98, 0.1]]) { add(geo.lathe([[r, 0], [r * 0.5, -0.12], [r * 0.3, -0.05], [0, -0.03]], 16), steel, [u, i * 1.18 + h, 0.53], [Math.PI / 2, 0, 0], 1, '#4a505c'); add(geo.torus(r, 0.028, 20, 5), tube, [u, i * 1.18 + h, 0.52], [Math.PI / 2, 0, 0], 1, i % 2 ? CYAN : PINK); } } const c = new THREE.Vector3(0, 1.4, 1.4).applyMatrix4(m); S.lamps.push([c.x, 1.6, c.z, PINK, 0.5]); };
  // Street pole with loose cables. trafo: with a transformer
  const pylon = (S, x, z, trafo) => { S.b.add(geo.cyl(0.15, 0.1, 9, 8), beton, [x, WY - 0.3, z], 0, 1, '#8b98a0'); for (const h of [7.4, 8]) S.b.add(geo.box(1.9, 0.1, 0.1, 0.02), steel, [x, h, z], 0, 1, '#7a8894'); for (const u of [-0.8, 0, 0.8]) S.b.add(geo.cyl(0.05, 0.05, 0.2, 6), paint, [x + u, 8.1, z], 0, 1, '#e8e0d0'); if (trafo) { S.b.add(geo.cyl(0.42, 0.42, 1.1, 14), steel, [x, 5.7, z - 0.55], 0, 1, '#6f7f8a'); for (let i = 0; i < 10; i++) S.b.add(geo.box(0.05, 0.8, 0.16, 0.01), steel, [x + Math.cos(i * 0.628) * 0.46, 5.85, z - 0.55 + Math.sin(i * 0.628) * 0.46], -i * 0.628, 1, '#5a6872'); for (const u of [-0.2, 0.2]) S.b.add(geo.cyl(0.05, 0.03, 0.4, 6), paint, [x + u, 6.8, z - 0.55], 0, 1, '#e8e0d0'); } };
  const wire = (S, a, c, sag) => { for (const o of [-0.8, 0, 0.8]) S.b.add(rope([a[0] + o, a[1], a[2]], [c[0] + o, c[1], c[2]], sag * (0.8 + rand() * 0.5), 0.018, 9)[0], paint, [0, 0, 0], 0, 1, '#0c1016'); };
  // Lantern that floats on the water
  const float = (S, x, z) => { S.b.add(geo.box(0.6, 0.08, 0.6, 0.03), wood, [x, WY - 0.02, z], rand() * 3, 1, '#c99a5c'); lantern(S, [x, WY + 0.66, z], 0.95, rand() < 0.5 ? '#ff9a1e' : RED, 1); };

  // Rubber ring with the shape of the cart wall: 2.4 x 1.0
  const ringPts = Array.from({ length: 25 }, (_, i) => { const u = i / 24 * 6.2832, c = Math.cos(u), s = Math.sin(u); return [Math.sign(c) * 0.7 * Math.min(1, Math.abs(c) * 2.4) + c * 0.42, 0, s * 0.42]; });
  const ring = geo.tube(ringPts, 0.085, 40, 7), wheelG = geo.torus(0.36, 0.035, 18, 5), tyre = geo.torus(0.34, 0.062, 20, 7);
  const MENU = { sate: [0, '#c9202a', '#f6ead0', '#ff5a2a', 1], bakso: [1, '#0f8f7a', '#f6ead0', CYAN, 0], martabak: [2, '#7a2ab0', '#ffd23c', PINK, 3] };
  const cart = (menu) => {
    const g = new THREE.Group(), b = new geo.Batch(), [cell, c1, c2, tint, ic] = MENU[menu], dots = [];
    b.add(ring, paint, [0, 0.26, 0], 0, 1, '#15181e'); b.add(ring, paint, [0, 0.42, 0], 0, [0.97, 0.7, 0.95], '#ffc51e');
    b.add(geo.box(1.72, 0.1, 0.74, 0.03), paint, [0, 0.42, 0], 0, 1, '#9a7048'); b.add(geo.box(1.6, 0.52, 0.68, 0.04), paint, [0, 0.5, 0], 0, 1, c1); b.add(geo.box(1.78, 0.07, 0.86, 0.02), paint, [0, 1.0, 0], 0, 1, '#f1e6ca');
    for (const q of [-1, 1]) { b.add(plate(1.5, 0.46, bannerBox(cell)), banner, [0, 0.53, q * 0.352], q < 0 ? Math.PI : 0); b.add(tyre, paint, [0.36, 0.38, q * 0.5], [Math.PI / 2, 0, 0], 1, '#1b2028'); b.add(geo.torus(0.29, 0.022, 18, 5), paint, [0.36, 0.38, q * 0.52], [Math.PI / 2, 0, 0], 1, '#e8edf0'); b.add(geo.cyl(0.07, 0.07, 0.1, 10), paint, [0.36, 0.38, q * 0.5 - 0.05], [Math.PI / 2, 0, 0], 1, '#ffc51e'); for (let i = 0; i < 4; i++) b.add(geo.box(0.04, 0.58, 0.03, 0.008), paint, [0.36 + Math.sin(i * 0.7854) * 0.29, 0.38 - Math.cos(i * 0.7854) * 0.29, q * 0.5], [0, 0, i * 0.7854], 1, '#e8edf0'); }
    for (const x of [-0.8, 0.8]) for (const z of [-0.36, 0.36]) b.add(pole(0.028, 0.95), paint, [x, 1.05, z], 0, 1, '#aeb8c0');
    // Glass box with warm light and food
    b.add(geo.box(0.9, 0.5, 0.62, 0.02), cloth, [-0.38, 1.07, 0], 0, [1, 1, 0.12], '#ffe6b0'); for (const y of [1.08, 1.32]) for (let i = 0; i < 5; i++) for (const q of [-1, 1]) b.add(geo.rock(i % 3, 0.085, { detail: 1, cuts: 5 }), paint, [-0.72 + i * 0.17, y + 0.08, q * 0.2], i, 1, menu === 'bakso' ? '#c79a78' : menu === 'sate' ? '#8a3c16' : '#f2b83c');
    for (const y of [1.06, 1.3, 1.56]) b.add(geo.box(0.95, 0.025, 0.66, 0.005), paint, [-0.38, y, 0], 0, 1, '#dfe6ea'); b.add(geo.lathe([[0, 0], [0.2, 0], [0.22, 0.26], [0.25, 0.28], [0, 0.22]], 14), paint, [0.42, 1.06, 0], 0, 1, '#d5dce0');
    b.add(awning(2.15, 0.62, 0.2, 8, c1, c2, 0.17), cloth, [0, 1.93, 0]); b.add(awning(2.15, 0.62, 0.2, 8, c1, c2, 0.17), cloth, [0, 1.93, 0], Math.PI);
    b.add(geo.box(0.8, 0.62, 0.09, 0.03), paint, [0, 2.08, 0], 0, 1, '#10131c'); for (const q of [-1, 1]) b.add(plate(0.6, 0.6, icon(ic)), neon, [0, 2.09, q * 0.06], q < 0 ? Math.PI : 0, 1, tint);
    for (const q of [-1, 1]) for (let i = 0; i < 5; i++) dots.push([-0.9 + i * 0.45, 1.78, q * 0.62, 0.42, WARM, 1, 0]); dots.push([0, 1.3, 0, 2.6, '#ff9a3c', 0.22, 2]);
    b.build(g); sprites(g, dots);
    return g;
  };

  // Ferris wheel cabin: an open boat with a roof. The floor is at y = 0.
  const cabin = (() => { const b = new geo.Batch(), g = new THREE.Group(), pal = (m, ...a) => b.add(a[0], m, ...a.slice(1)); pal(paint, geo.lathe([[0, 0], [0.42, 0], [0.56, 0.16], [0.6, 0.38], [0.64, 0.4], [0.62, 0.45], [0.54, 0.4], [0.5, 0.18], [0, 0.05]], 14), [0, -0.02, 0]); for (let i = 0; i < 4; i++) pal(paint, pole(0.022, 0.95), [Math.cos(i * 1.571 + 0.785) * 0.56, 0.36, Math.sin(i * 1.571 + 0.785) * 0.56], 0, 1, '#d8d2c0'); pal(paint, geo.lathe([[0.74, 0], [0.7, 0.07], [0.4, 0.24], [0.08, 0.33], [0, 0.4]], 14), [0, 1.24, 0]); b.build(g); return g.children[0].geometry; })();
  const TINTS = ['#ff4a5e', '#ffc93a', '#35d0e6', '#a86aff'];

  // ---------- Course style ----------
  const LEDGE = ['#e6dfcc', '#1f2a36']; let kerbN = 0;
  const skirt = (b, e, m, out = 0) => { const [ax, ay, az] = e.a, [bx, by, bz] = e.b, X = e.nx * out, Z = e.nz * out, y = WY - 0.4; b.add(geo.fromTris([ax + X, ay - 0.05, az + Z, bx + X, by - 0.05, bz + Z, bx + X, y, bz + Z, ax + X, ay - 0.05, az + Z, bx + X, y, bz + Z, ax + X, y, az + Z]), m, [0, 0, 0], 0, 1, m === beton ? '#5c6a74' : '#8a6a4c'); };
  const style = {
    floor: (surf, f) => (surf === 'wood' ? plankFor(f) : floor), side: beton, sideDepth: 0.1,
    colors: { cup: '#fff0a8', flag: '#ff3d6e', portal: [CYAN, PINK], coin: '#ffa01c', danger: '#ff3a1a' },
    edge(b, e) {
      const dx = e.b[0] - e.a[0], dz = e.b[2] - e.a[2], len = Math.hypot(dx, dz), ang = -Math.atan2(dz, dx), t = Math.atan2(e.b[1] - e.a[1], len), mid = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, (e.a[2] + e.b[2]) / 2];
      if (len < 0.1) return;
      if (e.f.kind === 'papan') { // ends of loose boards
        const n = Math.max(1, Math.round(len / 0.34)); for (let i = 0; i < n; i++) { const q = (i + 0.5) / n, o = -0.06 + rand() * 0.13; b.add(geo.box(len / n - 0.03, 0.09, 0.3, 0.015), wood, [e.a[0] + dx * q + e.nx * o, e.a[1] + (e.b[1] - e.a[1]) * q - 0.105, e.a[2] + dz * q + e.nz * o], [0, ang, t], 1, tone(['#d8ab74', '#b98a56', '#e6c08c'])); } return;
      }
      if (e.f.kind === 'panggung') { // wooden stage with a cloth skirt
        b.add(geo.box(len + 0.04, 0.2, 0.12, 0.03), wood, [mid[0] + e.nx * 0.03, mid[1] - 0.23, mid[2] + e.nz * 0.03], [0, ang, t], 1, '#d29a62'); skirt(b, e, wood, -0.06); if (e.a[1] > 1) { const n = Math.max(1, Math.round(len / 0.5)); for (let i = 0; i < n; i++) { const q = (i + 0.5) / n; b.add(geo.box(len / n - 0.02, 0.95, 0.03, 0.01), cloth, [e.a[0] + dx * q + e.nx * 0.02, e.a[1] - 1.15, e.a[2] + dz * q + e.nz * 0.02], [0, ang, 0], 1, i % 2 ? '#b01c3c' : '#e8a02a'); } }
        return;
      }
      skirt(b, e, beton, 0.12); b.add(geo.box(len + 0.06, 0.16, 0.3, 0.03), beton, [mid[0] + e.nx * 0.08, mid[1] - 0.2, mid[2] + e.nz * 0.08], [0, ang, t], 1, '#8b98a0');
    },
    under(b, f, i, off, mover) {
      if (mover || f.kind !== 'papan') return;
      // Bamboo legs and oil drums carry the planks
      const xs = f.poly.map((p) => p[0]), zs = f.poly.map((p) => p[1]), cx = xs.reduce((a, c) => a + c) / xs.length, cz = zs.reduce((a, c) => a + c) / zs.length, a = f.poly[0], c = f.poly[1], long = f.round ? 0 : Math.hypot(c[0] - a[0], c[1] - a[1]), n = f.round ? 1 : Math.max(2, Math.round(long / 2.1)), ux = f.round ? 1 : (c[0] - a[0]) / long, uz = f.round ? 0 : (c[1] - a[1]) / long, w = f.round ? f.round[2] * 0.7 : 0.5, H = (x, z) => f.y + f.sx * (x - f.ox) + f.sz * (z - f.oz);
      for (let j = 0; j < n; j++) { const q = f.round ? 0 : ((j + 0.5) / n - 0.5) * long, x = cx + ux * q, z = cz + uz * q, y = H(x, z) - 0.12; for (const s of [-1, 1]) bar((...p) => b.add(...p), wood, [x - uz * w * s * 1.25, WY - 0.5, z + ux * w * s * 1.25], [x - uz * w * s * 0.9, y, z + ux * w * s * 0.9], 0.055, '#c9a25c'); bar((...p) => b.add(...p), wood, [x - uz * w * 1.3, y - 0.1, z + ux * w * 1.3], [x + uz * w * 1.3, y - 0.1, z - ux * w * 1.3], 0.05, '#c9a25c'); if (y > 0.9) for (const s of [-1, 1]) bar((...p) => b.add(...p), wood, [x - uz * w * s * 1.2, WY, z + ux * w * s * 1.2], [x + uz * w * s, y - 0.1, z - ux * w * s], 0.035, '#c9a25c'); }
    },
    // Painted kerb stones with a light hose on top: cyan on the left, magenta on the right.
    rail(b, s, len, ang, m, tilt) {
      if (len < 0.08) return;
      const stage = s.surf === 'wood', n = Math.max(1, Math.round(len / 0.62)), nx = (s.bz - s.az) / len, nz = (s.ax - s.bx) / len, tint = nx < -0.35 ? CYAN : nx > 0.35 ? PINK : '#ffa62e';
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, p = [s.ax + (s.bx - s.ax) * t, s.ya + (s.yb - s.ya) * t, s.az + (s.bz - s.az) * t];
        if (stage) { b.add(geo.box(len / n - 0.01, 0.12, 0.13, 0.03), wood, [p[0], p[1] + 0.22, p[2]], [0, ang, tilt], 1, '#e0ac70'); b.add(geo.box(0.11, 0.3, 0.13, 0.02), wood, [p[0], p[1] - 0.04, p[2]], ang, 1, '#c08850'); } else b.add(geo.box(len / n - 0.025, 0.36, 0.25, 0.045), beton, [p[0], p[1] - 0.05, p[2]], [0, ang, tilt], 1, LEDGE[kerbN++ % 2]);
        if (i % 2 === 0) pending.push([p[0], 0.4, p[2], tint, 0.62]);
      }
      b.add(geo.box(len + 0.02, 0.055, 0.055, 0.015), tube, [m[0], m[1] + (stage ? 0.335 : 0.3), m[2]], [0, ang, tilt], 1, tint);
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az];

      if (kind === 'kaki') { b.add(geo.lathe([[0, 0], [0.22, 0], [0.22, 0.1], [0.15, 0.16], [0.13, 0.3], [0, 0.3]], 10), steel, p, 0, 1, '#d2465e'); return null; }
      if (kind === 'drum') { const g = geo.lathe([[0, 0], [0.38, 0], [0.4, 0.04], [0.4, 0.28], [0.42, 0.31], [0.4, 0.34], [0.4, 0.6], [0.42, 0.63], [0.4, 0.66], [0.4, 0.9], [0.42, 0.93], [0.36, 0.93], [0.36, 0.9], [0, 0.9]], 18); b.add(g, paint, p, 0, 1, '#1c78a8'); b.add(geo.cyl(0.408, 0.408, 0.2, 18), paint, [p[0], p[1] + 0.37, p[2]], 0, 1, '#f3c23a'); return null; }
      // Woven basket with fruit
      b.add(geo.lathe([[0, 0], [0.34, 0], [0.42, 0.3], [0.43, 0.56], [0.46, 0.6], [0.4, 0.62], [0.36, 0.5], [0, 0.46]], 16, 0.4), wood, p, 0, 1, '#e2b36c'); for (const y of [0.12, 0.28, 0.44]) b.add(geo.torus(0.365 + y * 0.13, 0.03, 16, 5), wood, [p[0], p[1] + y, p[2]], 0, 1, '#a8743c');
      for (let i = 0; i < 11; i++) { const a = i * 2.4, r = i < 7 ? 0.25 : 0.12, y = i < 7 ? 0.58 : 0.72; b.add(geo.ball(0.125, 8, 6), paint, [p[0] + Math.cos(a) * r, p[1] + y, p[2] + Math.sin(a) * r], 0, 1, i % 4 === 3 ? '#b8d046' : '#ff8a1e'); }
      return null;
    },
    wall(kind, s, len) {
      if (kind.startsWith('gerobak')) return cart(kind.slice(8));
      const g = new THREE.Group(), q = new geo.Batch();
      if (kind === 'pagar') { for (const y of [0.18, 0.5]) for (let i = 0; i < 6; i++) q.add(geo.box(len / 6 + 0.04, 0.2, 0.06, 0.01), paint, [(-0.5 + (i + 0.5) / 6) * (len + 0.1), y, 0], 0, 1, i % 2 ? '#f3ead6' : '#d8202c'); for (const x of [-0.5, 0.5]) q.add(geo.box(0.07, 0.8, 0.2, 0.02), paint, [x * len, 0, 0], 0, 1, '#dfe4e6'); q.add(geo.ball(0.09, 8, 6), tube, [0, 0.8, 0], 0, 1, '#ff9a1e'); }
      q.build(g); return g;
    },
    mover(m) {
      if (m.kind === 'gerobak') { const g = cart(m.menu); g.userData.solo = true; return g; }
      if (m.kind !== 'gerbang') return null;
      const g = new THREE.Group(), b = new geo.Batch(), w = 2.42; b.add(geo.cyl(0.1, 0.1, 1.5, 10), steel, [0, -0.1, 0], 0, 1, '#dfe6ea'); b.add(geo.ball(0.14, 10, 8), tube, [0, 1.46, 0], 0, 1, RED);
      for (const y of [0.1, 0.92]) b.add(geo.box(w, 0.1, 0.12, 0.02), steel, [w / 2, y, 0], 0, 1, '#b9c4cc'); for (let i = 0; i < 9; i++) b.add(pole(0.032, 0.86), steel, [0.24 + i * 0.27, 0.12, 0], 0, 1, '#b9c4cc'); b.add(geo.box(0.08, 1.0, 0.13, 0.02), steel, [w, 0.05, 0], 0, 1, '#b9c4cc');
      for (const y of [0.3, 0.75]) b.add(geo.box(w - 0.2, 0.045, 0.045, 0.01), tube, [w / 2, y, -0.08], 0, 1, RED); b.add(geo.box(0.95, 0.3, 0.05, 0.02), paint, [w / 2, 0.4, -0.06], 0, 1, '#c8161e'); b.add(geo.box(0.66, 0.08, 0.06, 0.01), paint, [w / 2, 0.51, -0.07], 0, 1, '#fff3e0');
      b.build(g); return g;
    },
    carry(c) { return kincir(c); }
  };

  // ---------- Ferris wheel on the course ----------
  const wheels = [];
  const rimM = fxMat({ transparent: false, depthWrite: true, vertexColors: true, uniforms: { ...P, uEye: G.uEye }, pars: `varying vec3 vK; varying vec3 vL; uniform vec4 uEye; ${NEAR} ${POW}`, vpars: 'varying vec3 vK; varying vec3 vL;', vert: 'vK = color.rgb; vL = position;', frag: 'float a = atan(vL.y, vL.x), r = length(vL.xy), w = 0.5 + 0.5 * sin(a * 12.0 + r * 3.0 - uT * 5.0); col = vK * (0.06 + power(vWp) * (0.7 + 1.5 * w)); if (0.15 + 0.85 * seen(vWp) < fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;' });
  const kincir = (c) => {
    const out = new THREE.Group(), g = new THREE.Group(), turn = new THREE.Group(), b = new geo.Batch(), f = new geo.Batch(), q = c.q, H = 1.62, hub = q + H, add = f.add.bind(f);
    g.position.set(c.at[0], c.y, c.at[1]); g.rotation.y = Math.PI / 2 - c.yaw + (c.side > 0 ? 0 : Math.PI); // local +x: the side on which the cabin goes up
    for (const z of [-0.62, 0.62]) {
      b.add(geo.torus(q, 0.05, 48, 6), rimM, [0, 0, z], [Math.PI / 2, 0, 0], 1, z < 0 ? PINK : CYAN); b.add(geo.torus(q * 0.62, 0.035, 36, 5), rimM, [0, 0, z], [Math.PI / 2, 0, 0], 1, '#ffb52e');
      for (let i = 0; i < 8; i++) { const a = i * 0.7854; bar((...p) => b.add(...p), i % 2 ? rimM : steel, [0, 0, z], [Math.cos(a) * q, Math.sin(a) * q, z], 0.03, i % 2 ? '#ffb52e' : '#dbe2e8'); }
      for (const x of [-1, 1]) bar(add, steel, [x * 1.6, 0.2, z * 1.16], [0, hub, z * 1.3], 0.075, '#e0506a'); bar(add, tube, [-0.92, hub * 0.44, z * 1.24], [0.92, hub * 0.44, z * 1.24], 0.03, z < 0 ? WARM : CYAN);
    }
    for (let i = 0; i < 4; i++) { const a = i * 1.5708; bar((...p) => b.add(...p), steel, [Math.cos(a) * q, Math.sin(a) * q, -0.66], [Math.cos(a) * q, Math.sin(a) * q, 0.66], 0.04, '#dbe2e8'); }
    f.add(geo.cyl(0.16, 0.16, 1.7, 12), steel, [0, hub, -0.85], [Math.PI / 2, 0, 0], 1, '#ffd070'); f.add(plate(0.95, 0.95, icon(3)), neon, [0, hub - 0.48, -0.88], Math.PI, 1, '#ffd23c'); f.build(g); b.build(turn); turn.position.y = hub; g.add(turn);
    const cab = new THREE.InstancedMesh(cabin, paint, c.cabins); cab.castShadow = true; cab.frustumCulled = false; for (let i = 0; i < c.cabins; i++) cab.setColorAt(i, new THREE.Color(TINTS[i])); g.add(cab);
    // Clock on the ground: it fills while the next cabin comes, then it is green.
    const U = { ...P, uK: { value: 0 }, uOn: { value: 0 }, uLive: { value: 1 } }, dial = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1).rotateX(-Math.PI / 2), fxMat({ add: true, uniforms: U, pars: `uniform float uK, uOn, uLive; ${POW}`, frag: 'vec2 q = (vUv - 0.5) * 2.0; float r = length(q), a = atan(q.x, -q.y) / 6.2832 + 0.5, ri = smoothstep(0.06, 0.03, abs(r - 0.86)); col = mix(vec3(1.4, 0.45, 0.08), vec3(0.2, 2.2, 0.7), uOn); alpha = (ri * (0.2 + 0.9 * max(step(a, uK), uOn)) + smoothstep(0.86, 0.3, r) * 0.28 * uOn + smoothstep(0.05, 0.0, abs(r - 0.62)) * uOn * 0.5) * uLive * power(vWp);' })); dial.position.y = 0.035; g.add(dial);
    // Dots show the way of the ball
    const [vx, vy, vz] = c.out, e = c.path[c.path.length - 1], pts = c.path.slice(1).map((p) => [p[0], p[1] + 0.35, p[2]]); for (let i = 1; i < 8; i++) { const t = i * 0.075; pts.push([e[0] + vx * t, e[1] + 0.35 + vy * t - 10 * t * t, e[2] + vz * t]); }
    const arc = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 1), fxMat({ add: true, uniforms: U, pars: `uniform float uLive; varying float vI; ${POW}`, vpars: 'varying float vI;', vert: 'vI = float(gl_InstanceID);', frag: 'alpha = (0.25 + 0.9 * pow(0.5 + 0.5 * sin(uT * 5.0 - vI * 0.55), 4.0)) * uLive * power(vWp); col = vec3(0.4, 1.5, 0.9);' }), pts.length); pts.forEach((p, i) => arc.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...p))); arc.frustumCulled = false; arc.renderOrder = 941;
    out.add(g, arc); wheels.push({ c, out, turn, cab, U, q, hub, H, speed: 1, ang: 0 }); return out;
  };
  const spinWheel = (w, t, live) => {
    const { c } = w, u = ((t % c.every) + c.every) % c.every, base = live ? ((t - c.open / 2) / c.turn) * Math.PI * 2 : w.ang; w.ang = base; w.turn.rotation.z = base;
    const m = new THREE.Matrix4(); for (let i = 0; i < c.cabins; i++) { const a = base + (i / c.cabins) * Math.PI * 2; m.makeTranslation(Math.sin(a) * w.q, w.hub - Math.cos(a) * w.q - w.H + 0.02, 0); w.cab.setMatrixAt(i, m); } w.cab.instanceMatrix.needsUpdate = true;
    w.U.uOn.value = u < c.open ? 1 : 0; w.U.uK.value = (u - c.open) / (c.every - c.open);
  };

  // ---------- Scenery that all holes share ----------
  let big, board; const mirrorSet = new Set([tube, neon, lampM, paper, coal, rimM, cloth, banner, beton, paint]);
  const reflectable = (root) => root.traverse((o) => { if (o.material && mirrorSet.has(o.material)) o.layers.enable(1); });
  const crowdG = (() => { const g = new THREE.Group(), b = new geo.Batch(); b.add(geo.lathe([[0.24, 0], [0.3, 0.06], [0.24, 0.5], [0.17, 0.85], [0.08, 1.02], [0, 1.02]], 9), paint, [0, 0.12, 0]); b.add(geo.ball(0.125, 9, 7), paint, [0, 1.2, 0], 0, 1, '#a8724e'); b.add(geo.lathe([[0.1, -0.14], [0.17, -0.06], [0.165, 0.08], [0.1, 0.18], [0, 0.22]], 9), paint, [0, 1.2, -0.045], [-0.22, 0, 0]); for (const x of [-0.09, 0.09]) b.add(geo.cyl(0.05, 0.05, 0.2, 6), paint, [x, 0, 0], 0, 1, '#1a1d26'); b.build(g); return g.children[0].geometry; })();
  const umbG = (() => { const g = geo.lathe([[0.62, 0], [0.45, 0.13], [0.22, 0.23], [0, 0.28]], 8, 0.3), p = geo.cyl(0.014, 0.014, 0.85, 5); const b = new geo.Batch(), q = new THREE.Group(); b.add(g, paint, [0.1, 1.42, -0.05], [0.12, 0, -0.1]); b.add(p, paint, [0.1, 0.72, -0.05], 0, 1, '#222'); b.build(q); return q.children[0].geometry; })();
  const crowd = (parent, list) => { if (!list.length) return; const a = new THREE.InstancedMesh(crowdG, paint, list.length), u = new THREE.InstancedMesh(umbG, paint, list.length); list.forEach(([x, z, y = TY], i) => { const m = geo.matrix([x, y, z], rand() * 6.28, 0.95 + rand() * 0.2); a.setMatrixAt(i, m); a.setColorAt(i, new THREE.Color(tone(['#2b6fb0', '#c8a02a', '#8a2f5a', '#2f8a6a', '#b8432a', '#44506a']))); const s = rand() < 0.62 ? 1 : 0.0001; u.setMatrixAt(i, s === 1 ? m : m.clone().scale(new THREE.Vector3(s, s, s))); u.setColorAt(i, new THREE.Color(tone(['#e0344a', '#f2c02e', '#1fa3c4', '#8a4ad0', '#2fb070', '#f28ab4']))); }); for (const m of [a, u]) { m.castShadow = false; m.computeBoundingSphere(); parent.add(m); } };

  const WZ = 60, WR = 15, WH = 17.5;
  const cityM = mat({ color: '#ffffff', vertexColors: true, roughness: 0.9, uniforms: P, rim: ['#2a6a8a', 0.4, 3], pars: `${POW} float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`, surf: 'vec2 cq = vec2(abs(wn.x) > 0.5 ? vWp.z : vWp.x, vWp.y) * vec2(0.62, 0.5), ci = floor(cq), cf = fract(cq); float hw = h1(ci), win = step(0.58, hw) * step(0.25, cf.x) * step(cf.x, 0.75) * step(0.3, cf.y) * step(cf.y, 0.78) * step(abs(wn.y), 0.3) * step(0.8, vWp.y); totalEmissiveRadiance += mix(vec3(1.0, 0.55, 0.2), vec3(0.3, 0.8, 1.0), step(0.86, hw)) * win * 0.75 * power(vec3(vWp.x, vWp.y, min(vWp.z, 90.0))) + vec3(0.030, 0.026, 0.055) * smoothstep(70.0, 110.0, vWp.z) * uDark.x;' });
  const backdrop = (root) => {
    uShow.value = 0;
    const wg = new THREE.PlaneGeometry(320, 320).rotateX(-Math.PI / 2), wm = new THREE.Mesh(wg, water); wm.position.set(0, WY, 40); root.add(wm);
    wg.addEventListener('dispose', () => { freeMirror(); mirror.blur.dispose(); mirror.scene.children[0].geometry.dispose(); neonT.dispose(); bannerT.dispose(); lampMaps.forEach((t) => t.dispose()); });
    // Big Ferris wheel
    const b = new geo.Batch(), f = new geo.Batch(), S = { b: f, dots: [], lamps: [], steam: [] }; big = new THREE.Group(); big.position.set(0, WH, WZ);
    for (const z of [-1, 1]) {
      for (const [r, t, c] of [[WR, 0.17, PINK], [WR * 0.93, 0.09, CYAN], [WR * 0.62, 0.11, '#ffb52e'], [WR * 0.3, 0.1, PINK]]) b.add(geo.torus(r, t, 96, 5), rimM, [0, 0, z], [Math.PI / 2, 0, 0], 1, c);
      for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, r0 = i % 2 ? WR * 0.3 : 0.6; bar((...p) => b.add(...p), rimM, [Math.cos(a) * r0, Math.sin(a) * r0, z], [Math.cos(a) * WR, Math.sin(a) * WR, z], 0.055, i % 4 === 0 ? CYAN : i % 4 === 2 ? '#ffb52e' : VIOLET); }
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, c = (r, o) => [Math.cos(a + o) * r, Math.sin(a + o) * r, z]; bar((...p) => b.add(...p), rimM, c(WR * 0.62, 0), c(WR * 0.93, 0.196), 0.05, PINK); bar((...p) => b.add(...p), rimM, c(WR * 0.93, 0.196), c(WR * 0.62, 0.393), 0.05, PINK); }
    }
    b.build(big, { cast: false }); const bulbs = []; for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2; bulbs.push([Math.cos(a) * WR, Math.sin(a) * WR, -1.2, 1.3, i % 2 ? '#fff0c0' : '#ffd070', 1, 0]); } sprites(big, bulbs); root.add(big);
    const cabs = new THREE.InstancedMesh(cabin, lit({ roughness: 0.5, high: 60, uniforms: P, surf: 'totalEmissiveRadiance += diffuseColor.rgb * (0.7 + smoothstep(-0.2, 0.4, wn.y)) * 0.8 * power(vWp);' }), 16); cabs.frustumCulled = false; for (let i = 0; i < 16; i++) cabs.setColorAt(i, new THREE.Color(['#ff3a5e', '#ffc93a', '#21c8ea', '#b06aff'][i % 4])); root.add(cabs); big.userData.cabs = cabs; cabs.layers.enable(1);
    const add = f.add.bind(f); for (const z of [-2.2, 2.2]) for (const x of [-1, 1]) { bar(add, steel, [x * 8.5, WY, WZ + z], [0, WH, WZ + z * 0.7], 0.32, '#7a8894'); bar(add, tube, [x * 8.2, 1, WZ + z - 0.4], [x * 0.3, WH - 0.4, WZ + z * 0.7 - 0.4], 0.07, CYAN); }
    f.add(geo.cyl(1.1, 1.1, 4, 20), steel, [0, WH, WZ - 2], [Math.PI / 2, 0, 0], 1, '#4a3a52'); f.add(plate(3.4, 3.4, icon(3)), neon, [0, WH - 1.75, WZ - 2.2], Math.PI, 1, '#ffd23c'); { const q = new geo.Batch(); q.add(plate(13, 3.25, word('BIANGLALA')), neon, [0, 2.2, WZ - 4], Math.PI, 1, PINK); q.add(geo.box(13.6, 3.6, 0.3, 0.05), paint, [0, 2, WZ - 3.7], 0, 1, '#0d1018'); board = new THREE.Group(); q.build(board, { cast: false }); root.add(board); } // only hole 1 shows this sign
    S.dots.push([0, WH, WZ - 3, 44, '#7a2ab0', 0.16, 2], [0, 4, WZ - 5, 20, PINK, 0.2, 2]);
    // Carousel tent
    const tent = (x, z, r, h, c1, c2) => { for (let i = 0; i < 16; i++) { const a0 = (i / 16) * 6.2832, a1 = ((i + 1) / 16) * 6.2832, p = (a, q, y) => [x + Math.cos(a) * q, y, z + Math.sin(a) * q], t = i % 2 ? c1 : c2; f.add(geo.fromTris([...p(a0, r, h), ...p(a1, r * 0.35, h + r * 0.42), ...p(a1, r, h), ...p(a0, r, h), ...p(a0, r * 0.35, h + r * 0.42), ...p(a1, r * 0.35, h + r * 0.42), ...p(a0, r * 0.35, h + r * 0.42), x, h + r * 0.95, z, ...p(a1, r * 0.35, h + r * 0.42)]), cloth, [0, 0, 0], 0, 1, t); f.add(geo.fromTris([...p(a0, r, h), ...p(a1, r, h), ...p((a0 + a1) / 2, r * 1.02, h - r * 0.2)]), cloth, [0, 0, 0], 0, 1, t); f.add(pole(0.08, h - WY), steel, [x + Math.cos(a0) * r * 0.96, WY, z + Math.sin(a0) * r * 0.96], 0, 1, '#ffd070'); S.dots.push([x + Math.cos(a0) * r, h, z + Math.sin(a0) * r, 1.1, WARM, 1, 0]); } f.add(geo.cyl(r * 0.94, r * 0.94, 0.5, 24), paint, [x, WY + 0.2, z], 0, 1, '#a01c3c'); f.add(geo.cyl(r * 0.3, r * 0.3, h, 12), cloth, [x, WY, z], 0, 1, '#ffd23c'); S.dots.push([x, h * 0.6, z - r * 0.4, r * 3, '#ff9a3c', 0.35, 2]); };
    tent(-19, 45, 5.4, 4.2, '#d3202a', '#f4ead2'); tent(18.5, 48, 4.6, 3.8, '#1f6fd0', '#ffd23c');
    // Kampung houses and far towers
    const roof = (x, z, w, d, h, r, t) => { f.add(geo.box(w, h, d, 0.02), cityM, [x, WY, z], r, 1, '#2c3a46'); f.add(geo.extrude([[-w * 0.62, 0], [w * 0.62, 0], [w * 0.34, w * 0.24], [-w * 0.34, w * 0.24]], d * 1.2, 0.02), paint, [x, WY + h, z], r, 1, t); };
    for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1, z = 30 + rand() * 34, x = s * (19 + rand() * 24 + Math.max(0, 44 - z) * 0.5); roof(x, z, 5 + rand() * 4, 4 + rand() * 3, 3 + rand() * 3.4, (rand() - 0.5) * 0.7, tone(['#5a2a20', '#6a3424', '#40302e', '#4a2620'])); }
    for (let i = 0; i < 26; i++) { const a = -1.15 + (i / 25) * 2.3 + (rand() - 0.5) * 0.06, r = 92 + rand() * 50, h = (12 + rand() * rand() * 50) * (0.45 + Math.min(0.55, Math.abs(a))), w = 6 + rand() * 7; f.add(geo.box(w, h, w, 0.05), cityM, [Math.sin(a) * r, WY, 10 + Math.cos(a) * r], rand(), 1, '#141d2a'); if (rand() < 0.4) S.dots.push([Math.sin(a) * r, h + 1, 10 + Math.cos(a) * r, 3, RED, 0.8, 0]); }
    f.build(root, { cast: false, receive: false }); sprites(root, S.dots);
    // Lightning that hits the big wheel
    const zig = new geo.Batch(), path = (a, c, n, j) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), e = i && i < n - 1 ? j : 0; return [a[0] + (c[0] - a[0]) * t + (rand() - 0.5) * e, a[1] + (c[1] - a[1]) * t, a[2] + (rand() - 0.5) * e]; });
    const boltM = fxMat({ add: true, fog: false, uniforms: { uBolt }, pars: 'uniform float uBolt;', frag: 'alpha = uBolt; col = vec3(5.0, 6.0, 9.0);' }), way = path([13, 74, WZ + 4], [0.5, WH + WR, WZ], 13, 5.5); for (let i = 1; i < way.length; i++) bar((...p) => zig.add(...p), boltM, way[i - 1], way[i], 0.24, '#fff'); for (const [i, x, y] of [[3, 24, 40], [6, -9, 36], [8, 13, 30]]) { const w = path(way[i], [x, y, WZ], 6, 3.4); for (let j = 1; j < w.length; j++) bar((...p) => zig.add(...p), boltM, w[j - 1], w[j], 0.1, '#fff'); }
    big.userData.bolt = zig.build(root, { cast: false }); big.userData.bolt.forEach((m) => { m.renderOrder = 946; m.layers.enable(1); });
    // Rain
    root.add(fx.particles({ n: 1300, size: 0.026, stretch: 30, box: [26, 15, 38], center: [0, 6.6, 10], vel: [-2.2, -27, 0.8], wander: 0, color: '#7fb4d8', color2: '#bfe4ff', bright: 0.5, shape: 'streak' }));
    reflectable(root);
  };

  // ---------- Mirror ----------
  const mirror = { cam: new THREE.PerspectiveCamera(), y: 0, rt: null, scene: new THREE.Scene(), blur: new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main() { vec3 c = vec3(0.0); float ws = 0.0; for (int i = -14; i <= 14; i++) { float s = float(i) / 14.0, k = exp(-s * s * 3.0); c += min(textureLod(t, v + vec2(0.0, s * 0.19), 2.0).rgb, 9.0) * k; ws += k; } gl_FragColor = vec4(c / ws, 1.0); }' }) };
  { const tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), mirror.blur); tri.frustumCulled = false; mirror.scene.add(tri); }
  const freeMirror = () => { mirror.rt?.dispose(); mirror.streak?.dispose(); };
  const drawMirror = (v) => {
    const { renderer: r, camera: c } = v; if (!v.sun.shadow.map) return;
    const H = v.level === 'low' ? 360 : 560, W = Math.round(H * v.w / v.h);
    if (!mirror.rt || mirror.rt.width !== W || mirror.rt.height !== H) { freeMirror(); const o = { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }; mirror.rt = new THREE.WebGLRenderTarget(W, H, { ...o, samples: v.level === 'low' ? 0 : 4 }); mirror.streak = new THREE.WebGLRenderTarget(W >> 1, H >> 2, { ...o, depthBuffer: false }); M.uMir.value = mirror.blur.uniforms.t.value = mirror.rt.texture; M.uStreak.value = mirror.streak.texture; }
    const ball = v.balls[v.me], fy = ball?.on ? v.hole.C.top(ball.x, ball.z) : 0; mirror.y += (fy - mirror.y) * 0.1;
    const m = mirror.cam, y = mirror.y, d = c.getWorldDirection(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion);
    m.position.set(c.position.x, 2 * y - c.position.y, c.position.z); m.up.set(up.x, -up.y, up.z); m.lookAt(m.position.x + d.x, m.position.y - d.y, m.position.z + d.z); m.updateMatrixWorld(); m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse); m.layers.set(1);
    M.uMirM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const eye = G.uEye.value.w, haze = G.uFogB.value.w, sh = r.shadowMap.autoUpdate; G.uEye.value.w = 0; G.uFogB.value.w = 0; r.shadowMap.autoUpdate = false; uFat.value = 2.4; v.sun.layers.enable(1); v.hemi.layers.enable(1);
    for (const b of v.balls) b.mesh.layers.enable(1); mirror.scene.children[0].layers.enable(1);
    r.setRenderTarget(mirror.rt); r.render(v.scene, m); r.setRenderTarget(mirror.streak); r.render(mirror.scene, m); r.setRenderTarget(null); G.uEye.value.w = eye; G.uFogB.value.w = haze; r.shadowMap.autoUpdate = sh; uFat.value = 1;
  };

  // ---------- Holes ----------
  const pavement = (S, x, z, w, d, r = 0) => { S.b.add(geo.box(w, 1.2, d, 0.06), beton, [x, TY - 1.2, z], r, 1, '#6f7f8a'); };
  const decorate = (i, C, g) => {
    const S = { b: new geo.Batch(), lamps: pending.splice(0), dots: [], steam: [], crowd: [] }, mine = wheels.splice(0); float(S, 1.5, -2.95); float(S, -2.2, -3.3); const face = (dx, dz) => Math.atan2(dx, dz);
    if (i === 0) {
      pavement(S, 6.9, 9.4, 3.6, 21); pavement(S, 1.2, 21.4, 10, 5.4); pavement(S, -5.2, 21.5, 3, 5); pavement(S, -10, 25.4, 14, 3.4); pavement(S, -16, 15, 2.8, 16);
      warung(S, 6.9, 4.6, face(-1, -0.75), { menu: 1, sign: 'BAKSO', tint: CYAN, st: 1 }); warung(S, 6.9, 9, face(-1, -0.6), { menu: 0, sign: 'SATE', tint: PINK, st: 0, food: 'bara' }); warung(S, 6.6, 13.6, face(-1, -0.9), { menu: 4, sign: 2, tint: LIME, st: 2, food: 'gelas' }); warung(S, 4.4, 18.8, face(-0.5, -1), { menu: 2, sign: 'MARTABAK', tint: '#ffc02e', st: 4 });
      warung(S, 0.2, 20.6, face(-0.15, -1), { menu: 5, sign: 'NASI GORENG', tint: PINK, st: 3 }); warung(S, -5.1, 23.2, face(0, -1), { menu: 3, sign: 'KOPI', tint: CYAN, st: 5 }); warung(S, -10, 24.8, face(0.1, -1), { menu: 8, sign: 'PASAR MALAM', tint: PINK, st: 0 }); warung(S, -15.4, 17, face(1, -0.4), { menu: 6, sign: 'JAMU', tint: LIME, st: 1, food: 'gelas' }); warung(S, -15.4, 12.4, face(1, -0.7), { menu: 9, sign: 1, tint: '#ffb52e', st: 2, food: 'bara' });
      for (const [x, z, l] of [[-3.75, 0.4, -0.45], [3.75, 1.2, 0.45], [4.3, 11.9, 0.45], [-4.3, 7.6, -0.4], [-6.3, 12.3, 0.4], [-1, 17.6, 0.3], [-14.1, 20.6, -0.4], [-6.1, 20.2, 0.4]]) marker(S, x, z, x < -6 ? 0.6 : 0, 1.9, l);
      string(S, [5.2, 3.4, 2.6], [5.2, 3.6, 16.4], 0.5, 13); string(S, [5.2, 6.8, 7], [-6.4, 6.6, 8.6], 0.6, 13, [WARM, PINK, CYAN]); string(S, [5.2, 7, 14.2], [-6.4, 6.8, 13.4], 0.6, 13); string(S, [-3.8, 5, 19], [-14, 6.4, 21.6], 0.5, 11, [WARM, CYAN]); string(S, [-6.4, 6.6, 8.6], [-14, 6.4, 21.6], 0.8, 14);
      pavement(S, -9.4, 3.2, 3.6, 5); becak(S, -9.2, TY, 4, -0.9); crates(S, -8.6, TY, 1.8); float(S, -4.9, 1.2); float(S, -9.6, 9); float(S, -3.6, 12.9);
      pylon(S, 9.2, 7.4); pylon(S, 8.4, 20); wire(S, [9.2, 8.1, 7.4], [8.4, 8.1, 20], 1); wire(S, [9.2, 8.1, 7.4], [9.6, 8, -8], 0.8);
      for (const [x, z] of [[5.2, 7], [5.2, 14.2], [-6.4, 13.4]]) bar((...a) => S.b.add(...a), wood, [x, WY - 0.3, z], [x, 7.1, z], 0.075, '#6d5a48');
      S.crowd.push([5.35, 6.4], [5.6, 7], [5.3, 10.9], [5.6, 11.6], [5.4, 15.4], [5.9, 16.1], [2.6, 19.2], [2.2, 19.6], [-1.6, 19.1], [-2, 19.7], [-3.8, 21.4], [-7.4, 24.2], [-7.9, 24.4], [-12.6, 24.2], [-14.9, 14.7], [-15, 15.3], [-14.9, 10.6]);
      for (let j = 0; j < 14; j++) S.crowd.push(tone([[8.5, 2 + rand() * 14], [-3 + rand() * 9, 23.4], [-14 + rand() * 10, 26.7]]));
    } else if (i === 1) {
      pavement(S, -6.9, 7.4, 3.2, 19); pavement(S, -7.2, 20, 3.2, 5); pavement(S, 12.9, 10.4, 3.4, 22); pavement(S, 0, 27.4, 24, 4.4);
      warung(S, -6.7, 2.6, face(1, -0.9), { menu: 3, sign: 'KOPI', tint: CYAN, st: 5 }); warung(S, -6.7, 7.2, face(1, -0.7), { menu: 4, sign: 2, tint: LIME, st: 1, food: 'gelas' }); warung(S, -6.7, 11.8, face(1, -0.9), { menu: 0, sign: 'SATE', tint: '#ff5a2a', st: 0, food: 'bara' }); warung(S, -6.8, 16.2, face(1, -1), { menu: 7, sign: 3, tint: PINK, st: 4, food: 'gelas' });
      warung(S, 12.9, 4.8, face(-1, -0.8), { menu: 9, sign: 1, tint: '#ffb52e', st: 2, food: 'bara' }); warung(S, 12.9, 9.4, face(-1, -0.8), { menu: 1, sign: 'BAKSO', tint: PINK, st: 3 }); warung(S, 12.9, 14, face(-1, -0.8), { menu: 6, sign: 'JAMU', tint: LIME, st: 1, food: 'gelas' }); warung(S, 12.4, 18.6, face(-1, -1), { menu: 2, sign: 'MARTABAK', tint: '#ffc02e', st: 4 }); warung(S, 9, 26.4, face(-0.4, -1), { menu: 8, sign: 'JAJANAN', tint: CYAN, st: 5 }); warung(S, -9, 26.6, face(0.4, -1), { menu: 5, sign: 'SOTO', tint: PINK, st: 2 });
      // Stage behind the hole
      speakers(S, -4, TY, 26, Math.PI + 0.25, 4); speakers(S, 4, TY, 26, Math.PI - 0.25, 4); for (const x of [-2.9, 2.9]) bar((...a) => S.b.add(...a), steel, [x, TY, 26.4], [x, 5.4, 26.4], 0.09, '#c0c8d0'); S.b.add(geo.box(6.2, 1.6, 0.16, 0.04), paint, [0, 3.7, 26.4], 0, 1, '#10131c'); S.b.add(plate(5.6, 1.4, word('DANGDUT')), neon, [0, 3.8, 26.28], Math.PI, 1, PINK); for (const [a, c] of [[[-3, 3.75], [3, 3.75]], [[-3, 5.25], [3, 5.25]], [[-3, 3.75], [-3, 5.25]], [[3, 3.75], [3, 5.25]]]) bar((...p) => S.b.add(...p), tube, [...a, 26.26], [...c, 26.26], 0.045, CYAN); S.dots.push([0, 4.5, 26, 9, PINK, 0.3, 2]); S.lamps.push([0, 3, 23.4, PINK, 0.8], [0, 2.6, 13, WARM, 0.4]);
      for (const [x, z, y, l] of [[-3.7, -0.6, 0, -0.45], [-2.9, 6.4, 0, -0.35], [3, 6.2, 0, 0.35], [5.1, 9, 0, -0.4], [10.9, 5.4, 0, 0.4], [10.9, 12.6, 0, 0.4], [6.1, 15.8, 0.6, -0.3], [-5.1, 12.2, 1.3, -0.4], [-5.1, 20.4, 1.3, -0.4], [10.2, 21.6, 1.3, 0.4], [5.2, 23.8, 1.3, 0.4]]) marker(S, x, z, y, 1.9, l);
      string(S, [-5.1, 6.9, 3], [11, 6.9, 5], 0.6, 17, [WARM, PINK, CYAN]); string(S, [-5.1, 7.2, 14.6], [11, 7, 15], 0.6, 17); string(S, [-5.1, 7, 21.6], [10.4, 7, 21], 0.6, 16, [WARM, CYAN]); for (const [x, z] of [[-5.1, 3], [11, 5], [-5.1, 14.6], [11, 15]]) bar((...a) => S.b.add(...a), wood, [x, WY - 0.3, z], [x, 7.4, z], 0.075, '#6d5a48');
      pavement(S, 3.9, 9.6, 1.9, 4.4); crates(S, 3.7, TY, 8.4); crates(S, 3.8, TY, 10.6, 4); becak(S, -6.8, TY, -0.8, -0.5); float(S, 4.2, 5.2); float(S, -3.6, 9.4); pylon(S, 14.8, 7); pylon(S, 14.8, 20); wire(S, [14.8, 8.1, 7], [14.8, 8.1, 20], 1); wire(S, [14.8, 8.1, 20], [-9.4, 8.1, 24.6], 1.2); pylon(S, -9.4, 24.6);
      S.crowd.push([-5.5, 4.9], [-5.6, 5.4], [-5.5, 9.4], [-5.7, 9.9], [-5.4, 14], [-5.7, 14.4], [-5.6, 18.6], [11.5, 7], [11.6, 7.5], [11.4, 11.6], [11.7, 12.1], [11.5, 16.2], [10.9, 20.4], [2, 25.8], [1.4, 26], [-1.6, 25.8], [-0.9, 26.1], [0.4, 25.7], [6.6, 25.7], [-6.6, 25.7]);
    } else {
      pavement(S, 8.9, 8.6, 3.6, 24); pavement(S, 9.2, 24.6, 3.6, 6.4); pavement(S, 0, 30.2, 24, 4); pavement(S, -13, 12.6, 3.2, 20); pavement(S, -8.2, 24.6, 3, 5);
      warung(S, 9, 2, face(-1, -0.9), { menu: 9, sign: 1, tint: '#ffb52e', st: 2, food: 'bara' }); warung(S, 9, 6.6, face(-1, -0.7), { menu: 1, sign: 'BAKSO', tint: CYAN, st: 1 }); warung(S, 9, 11.2, face(-1, -0.8), { menu: 4, sign: 'ES CENDOL', tint: LIME, st: 5, food: 'gelas' }); warung(S, 9, 16, face(-1, -0.9), { menu: 0, sign: 'SATE', tint: '#ff5a2a', st: 0, food: 'bara' }); warung(S, 9.2, 23, face(-1, -1), { menu: 2, sign: 3, tint: PINK, st: 4 });
      warung(S, -13, 6, face(1, -0.8), { menu: 6, sign: 'JAMU', tint: LIME, st: 1, food: 'gelas' }); warung(S, -13, 10.8, face(1, -0.8), { menu: 5, sign: 'SOTO', tint: PINK, st: 3 }); warung(S, -13, 15.6, face(1, -0.8), { menu: 3, sign: 'KOPI', tint: CYAN, st: 2 }); warung(S, -8.4, 24.4, face(1, -1), { menu: 7, sign: 0, tint: CYAN, st: 4, food: 'gelas' });
      warung(S, -6, 29.8, face(0.3, -1), { menu: 5, sign: 'NASI GORENG', tint: PINK, st: 0 }); warung(S, 6, 29.8, face(-0.3, -1), { menu: 8, sign: 'JAJANAN', tint: CYAN, st: 3 });
      // Entrance arch behind the hole
      for (const x of [-3, 3]) { bar((...a) => S.b.add(...a), paint, [x, TY, 29], [x, 5.2, 29], 0.16, '#c9202a'); for (const h of [1, 2.2, 3.4]) S.b.add(geo.torus(0.18, 0.035, 14, 5), tube, [x, h, 29], 0, 1, '#ffb52e'); } S.b.add(geo.box(7, 1.7, 0.2, 0.05), paint, [0, 3.8, 29], 0, 1, '#10131c'); S.b.add(plate(6.2, 1.55, word('PASAR MALAM')), neon, [0, 3.86, 28.87], Math.PI, 1, '#ffc02e'); for (const h of [3.85, 5.45]) bar((...p) => S.b.add(...p), tube, [-3.4, h, 28.86], [3.4, h, 28.86], 0.045, PINK); S.dots.push([0, 4.6, 28.6, 9, '#ffb52e', 0.24, 2]); S.lamps.push([0, 3, 26, '#ffb52e', 0.8]);
      for (const [x, z, y, l] of [[-3.7, -0.8, 0, -0.45], [3.7, 0.2, 0, 0.45], [3.8, 3.4, 0, 0.3], [6.2, 6, 0, 0.35], [6.2, 11.6, 0, 0.35], [-6.2, 7.4, 0, 0.3], [-6.2, 11.8, 0, 0.3], [-5.6, 15.4, 0.3, -0.3], [-1.9, 14.6, 0.2, 0.3], [1.9, 16.6, 0.4, -0.3], [5.6, 15.4, 0.3, 0.3], [6.2, 20, 0.6, 0.35], [6.2, 25.6, 0.6, 0.35], [-6.2, 22.4, 0.6, -0.35], [-6.2, 26, 0.6, -0.35], [-7, 9.4, 1.7, 0.2], [-9.8, 13.4, 1, -0.3], [-10.2, 17.8, 0.6, -0.3], [-5.6, 4.6, 0, -0.3], [-11.4, 5.8, 0, -0.35]]) marker(S, x, z, y, 1.9, l);
      float(S, 0.9, 13.6); float(S, -0.95, 17.4); float(S, -5.4, 0.2); float(S, -10.6, 9.8); float(S, 4.6, 1.6);
      string(S, [6.8, 6.9, 5.4], [-6.8, 6.9, 8.6], 0.6, 15, [WARM, PINK, CYAN]); string(S, [6.8, 7, 13], [-10.8, 7, 14.6], 0.7, 18); string(S, [6.8, 7, 21.6], [-6.6, 7, 20.8], 0.6, 14, [WARM, CYAN]); for (const [x, z] of [[6.8, 5.4], [6.8, 13], [6.8, 21.6], [-10.8, 14.6], [-6.7, 20.8]]) bar((...a) => S.b.add(...a), wood, [x, WY - 0.3, z], [x, 7.4, z], 0.075, '#6d5a48');
      pylon(S, 7, 18.8, true); pylon(S, 10.8, 5); wire(S, [7, 8.1, 18.8], [10.8, 8.1, 5], 1); wire(S, [7, 8.1, 18.8], [-10, 8.1, 27.6], 1.3); pylon(S, -10, 27.6); becak(S, 8.6, TY, -1.4, -2.4, '#c2305c', '#ffd23c'); crates(S, 7.8, TY, 19.8, 4); crates(S, -12, TY, 19.6, 4);
      S.crowd.push([7.4, 4.2], [7.7, 4.7], [7.5, 8.8], [7.6, 9.4], [7.4, 13.4], [7.8, 14], [7.6, 21], [7.7, 25.6], [-11.6, 8.2], [-11.7, 8.7], [-11.6, 13], [-11.8, 13.5], [-11.6, 18], [-3.6, 28.8], [-2.2, 28.9], [1.6, 28.8], [2.2, 29.1], [3.9, 28.8], [-7.2, 26.4]);
    }
    S.b.build(g); sprites(g, S.dots); steam(g, S.steam); crowd(g, S.crowd);
    // Arrows on the floor show the path of each cart.
    for (const m of C.movers) if (m.kind === 'gerobak') {
      const to = m.motion[0].to, l = Math.hypot(to[0], to[2]) + 2.6, a = new THREE.Mesh(new THREE.PlaneGeometry(l, 1.1).rotateX(-Math.PI / 2), fxMat({ uniforms: { ...P, uD: { value: 1 } }, pars: `uniform float uD; ${POW}`, frag: `float x = vUv.x * ${l.toFixed(2)}, y = abs(vUv.y - 0.5) * 2.0, s = fract((x * uD - y * 0.35 - uT * 1.1) / 0.7); alpha = (smoothstep(0.0, 0.08, s) * smoothstep(0.42, 0.34, s) * smoothstep(0.62, 0.5, y) * 0.5 + smoothstep(0.06, 0.02, abs(y - 0.9)) * 0.7) * smoothstep(0.0, 0.06, min(vUv.x, 1.0 - vUv.x)) * (0.12 + 0.88 * power(vWp)); col = vec3(1.0, 0.68, 0.12) * (0.25 + 0.75 * power(vWp));` }));
      a.position.set(m.x + to[0] / 2, 0.02, m.z + to[2] / 2); a.rotation.y = -Math.atan2(to[2], to[0]); a.renderOrder = 903; g.add(a); a.userData.m = m; (g.userData.arrows ||= []).push(a);
    }
    reflectable(g); lampMaps[i] = bake(S.lamps);
    return {
      update(dt, t, st, v) {
        const off = st.flags.padam !== undefined, age = off ? t - st.flags.padam : 0;
        for (const w of mine) { spinWheel(w, t + v.later, !off || age < 0.9); w.U.uLive.value = off ? 0 : 1; }
        for (const a of g.userData.arrows || []) { const k = a.userData.m.motion[0], u = (((t / k.period + (k.phase || 0)) % 1) + 1) % 1; a.material.uniforms.uD.value = u < 0.5 ? 1 : -1; a.visible = !(a.userData.m.when && off); }
      }
    };
  };

  const enter = (i) => { L.uLamp.value = lampMaps[i]; board.visible = i === 0; };
  const update = (dt, t, st, v) => {
    if (st.flags.padam === undefined) big.userData.hit = 0;
    const a = v.time * 0.09, m = new THREE.Matrix4(), e = v.hole.C.hole.event, on = e && st.flags[e.flag] !== undefined, near = e && !on && st.round === e.round - 1, age = on ? t - st.flags[e.flag] : 0;
    if (!on) { big.rotation.z = a; for (let i = 0; i < 16; i++) { const q = a + (i / 16) * Math.PI * 2; m.makeScale(1.5, 1.5, 1.5).setPosition(Math.cos(q) * WR, WH + Math.sin(q) * WR - 2.2, WZ); big.userData.cabs.setMatrixAt(i, m); } big.userData.cabs.instanceMatrix.needsUpdate = true; }
    // Lightning, a short blackout, a weak return, and then the lamps die from the big wheel to the start.
    let x = 200, y = 0, dim = 1, bolt = 0;
    if (on) {
      bolt = age < 0.5 ? 1 - age * 1.6 + 0.3 * Math.sin(age * 70) : 0;
      if (age < 0.4) y = -1.4; else if (age < 0.75) { x = -99; dim = 0.12; } else if (age < 1.25) { y = 0.75; dim = 0.75; } else { x = age > 3.3 ? -99 : age < 1.5 ? 46 : 36 - (age - 1.5) * 23; y = 0.3; dim = Math.max(0.06, 0.95 - (age - 1.25) * 0.5); }
      // Sparks at the top of the big wheel and at the transformer
      if (age < 0.4 && !big.userData.hit) { big.userData.hit = 1; v.flash = 0.35; v.cam.shake = 0.5; for (const [q, n, s] of [[[0, WH + WR, WZ - 2], 160, 1.5], [[7, 6.2, 18.2], 120, 0.3]]) v.bursts.add(q, v.time, { n, color: '#ffb52e', color2: '#fff6d0', speed: s * 6, up: s * 7, size: s * 0.7, life: 1.9, bright: 6 }); }
    } else if (near) { const s = Math.sin(v.time * 1.3) + Math.sin(v.time * 3.1); y = s > 1.2 ? 0.7 : 0; bolt = Math.max(0, Math.sin(v.time * 0.9) - 0.96) * 6; }
    P.uPow.value.x = x; P.uPow.value.y = y; uBolt.value = bolt < 0.01 ? 0 : bolt; big.userData.bolt.forEach((q) => { q.visible = on && bolt > 0.05; }); v.dim(dim);
    drawMirror(v);
  };

  return {
    sky: SKY, skyUniforms: { uBolt, uShow }, sun: { dir: [-0.5, 0.85, -0.4], color: '#8fc8ff', intensity: 1.7 }, hemi: { sky: '#3f86b0', ground: '#4a2a6a', intensity: 0.9 }, env: 0.7,
    fog: { color: '#0b2634', sunColor: '#1a2f4a', density: 0.0085, height: 0.03, falloff: 0.25, base: -3, start: 16, max: 0.9 },
    look: { exposure: 1.15, bloom: 0.2, contrast: 0.42, saturation: 1.12, tilt: 0.35, focus: 0.42, vignette: 0.8, grain: 0, rays: 0, shadowTint: [0.88, 1, 1.12], lightTint: [1.05, 1, 0.95] },
    debris: '#8a6a4c', splash: { color: '#7fe0ff', color2: '#ffffff', size: 0.22, bright: 2 },
    eventCam: { x: 0, y: 8.4, z: 24, yaw: Math.PI / 2, pitch: 0.09, dist: 33 },
    music: {
      // Dangdut koplo: a bouncing bass, organ on the off-beat, kendang, and a suling melody in harmonic minor
      bpm: 132, root: 57, scale: [0, 2, 3, 5, 7, 8, 11], chords: [0, 0, 3, 3, 4, 4, 0, 4],
      layers: [
        { v: 'kick', p: '0.......0.......', g: 0.24 }, { v: 'bass', p: ['0..0..4.0..0..4.', '0..0..4.0.2.4.2.'], o: -2, g: 0.17 }, { v: 'hat', p: '..0...0...0...00', g: 0.05, pan: 0.2 },
        ...[0, 2, 4].map((d) => ({ v: 'organ', p: `..${d}...${d}...${d}..${d}${d}.`, o: 0, g: 0.022, pan: -0.25 })),
        { v: 'drum', p: ['4..4..0...4..00.', '4..4..0..04.0.00'], o: -1, g: 0.2, fix: 1, pan: 0.1 }, { v: 'wood', p: '..0..0..0.0..0..', o: 0, g: 0.05, pan: 0.3 },
        { v: 'flute', p: ['4---..4.5.4.2---', '0---..2.1.0.....', '5---..5.7.5.3---', '5.4.3-------....', '6---..6.7.6.4---', '8---7.6.4-------', '7-----6.4.5.4.2.', '4-------........'], o: 1, g: 0.075, fix: 1, pan: -0.1 },
        { v: 'clap', p: '....0.......0..0', g: 0.1, at: 1 }, { v: 'pluck', p: ['7.4.2.4.7.4.2.4.', '7.4.2.4.9.7.4.2.'], o: 0, g: 0.05, pan: 0.35, at: 1 }, { v: 'shaker', p: '0.000.000.000.00', g: 0.05, at: 1 }
      ]
    },
    style, backdrop, decorate, enter, update
  };
}
