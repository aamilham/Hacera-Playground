// Kuil Melayang: a floating temple at sunset. Style and scenery only. Rules are in course.js.
import { birds, cloth, clothMat, grass, grassMat, leafMat, tree } from '../../render/props.js';

const SKY = /* glsl */`
vec3 sky(vec3 d) {
  float h = d.y, sd = max(dot(d, uSun), 0.0);
  vec3 c = mix(vec3(1.25, 0.50, 0.20), vec3(0.72, 0.24, 0.36), smoothstep(-0.02, 0.2, h));
  c = mix(c, vec3(0.13, 0.10, 0.33), smoothstep(0.12, 0.62, h));
  c += vec3(1.5, 0.62, 0.22) * pow(sd, 5.0) * 0.55 + vec3(2.6, 1.4, 0.6) * pow(sd, 70.0) * 0.9 + vec3(16.0, 9.0, 4.2) * smoothstep(0.9983, 0.9991, sd);
  c += vec3(0.9, 0.9, 1.2) * stars(d, 0.012) * smoothstep(0.3, 0.8, h);
  vec2 a = cloudLayer(d, 0.11, 0.47, 0.0016, uSun), b = cloudLayer(d, 0.2, 0.5, 0.0024, uSun);
  vec3 lit = mix(vec3(1.5, 0.55, 0.42), vec3(3.0, 1.55, 0.75), pow(sd, 3.0)), dark = vec3(0.30, 0.14, 0.34);
  c = mix(c, mix(dark, lit, a.y), a.x * 0.8); c = mix(c, mix(dark * 1.2, lit, b.y), b.x * 0.55);
  return mix(c, mix(uFogA.rgb, uFogB.rgb, pow(sd, 5.0)), smoothstep(0.03, -0.08, h));
}`;

// Kawung, a batik pattern: four seeds around each point of a grid. 1 on the outline and on the core of a seed.
const KAWUNG = /* glsl */`
float kawung(vec2 p) {
  p = abs(fract(p) - 0.5);
  vec2 q = vec2(p.x + p.y - 0.5, p.x - p.y) * 0.7071;
  float e = length(q / vec2(0.31, 0.15));
  return max(smoothstep(0.24, 0.10, abs(e - 0.86)), smoothstep(0.034, 0.018, abs(q.y)) * smoothstep(0.13, 0.10, abs(q.x)));
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, maps, rand } = k;

  // ---------- Materials ----------
  const RIM = ['#ffb27a', 0.55, 2.6];
  const PALE = 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))) * vec3(1.15, 1.0, 0.86) * 1.5, diffuseColor.rgb, 0.4);';
  const MOSS = 'float ms = smoothstep(0.52, 0.72, fbm(vWp.xz * 0.11 + vWp.y * 0.07) + (sat(wn.y) - 0.5) * 0.35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.26, 0.10), ms * 0.75);';
  const slab = maps('lantai', 0.8);
  const floor = floorMat({
    ...slab, color: '#ffffff', roughness: 0.9, envMapIntensity: 0.9, rim: ['#ffb27a', 0.25, 4], uniforms: { uGold: { value: new THREE.Color('#ffc565') } }, pars: `uniform vec3 uGold; ${KAWUNG}`,
    surf: `float g1 = nz(vWp.xz * 0.045).r, g2 = nz(vWp.xz * 0.31).b;
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))) * vec3(1.22, 1.04, 0.76) * 1.75, diffuseColor.rgb * 1.2, 0.3) * mix(vec3(0.8, 0.78, 0.9), vec3(1.14, 1.06, 0.95), g1) * (0.86 + 0.28 * g2);
      float band = smoothstep(0.30, 0.33, de) * smoothstep(0.60, 0.57, de); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.42, 0.44), band);
      float nr = smoothstep(17.0, 9.0, length(vWp - cameraPosition));
      float kb = kawung(vWp.xz / 1.5) * smoothstep(0.75, 1.0, de) * smoothstep(0.3, 0.55, g2 + g1 * 0.25); diffuseColor.rgb *= 1.0 - kb * 0.17;
      float gl = smoothstep(0.035, 0.02, abs(de - 0.30)) + smoothstep(0.035, 0.02, abs(de - 0.60)) + kawung(vWp.xz / 0.3) * step(0.33, de) * step(de, 0.57) * nr * 0.8;
      gl *= smoothstep(0.25, 0.5, g2 + 0.12); diffuseColor.rgb = mix(diffuseColor.rgb, uGold, gl * 0.85); metalnessFactor = mix(metalnessFactor, 0.9, gl); roughnessFactor = mix(roughnessFactor, 0.32, gl); totalEmissiveRadiance += uGold * gl * 0.10;
      float ms = smoothstep(0.62, 0.8, g1 * 0.75 + g2 * 0.35 + smoothstep(0.5, 0.0, min(dw, de)) * 0.2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.40, 0.10) * (0.7 + g2 * 0.7), ms * 0.75); roughnessFactor = mix(roughnessFactor, 1.0, ms);`
  });
  const carved = mat({ ...maps('ukir', 0.75, 'cn'), color: '#d99a78', roughness: 0.92, vertexColors: true, rim: RIM, surf: PALE + MOSS });
  const plain = mat({ ...slab, color: '#dba07c', vertexColors: true, roughness: 0.85, rim: RIM, surf: `${PALE} diffuseColor.rgb *= 0.8 + 0.4 * nz(vWp.xz * 0.3 + vWp.y * 0.21).b; ${MOSS}` });
  const rockM = mat({ ...maps('batu', 0.9, 'cn'), color: '#c08f90', vertexColors: true, roughness: 1, rim: ['#ff9d6a', 0.6, 2.4], surf: `${PALE} diffuseColor.rgb *= mix(vec3(0.62, 0.5, 0.75), vec3(1.15), smoothstep(-6.0, 0.5, vWp.y)); ${MOSS}` });
  const gold = mat({ color: '#ffc45e', metalness: 1, roughness: 0.28, emissive: '#ff9a2e', emissiveIntensity: 0.25, vertexColors: true });
  const lamp = mat({ color: '#ffdca0', emissive: '#ff9b3d', emissiveIntensity: 5, vertexColors: true });
  const runes = mat({ color: '#20344a', emissive: '#4fe8ff', emissiveIntensity: 3.2, vertexColors: true });
  const bark = mat({ color: '#6b4a3c', roughness: 1, vertexColors: true, rim: RIM });
  const pink = leafMat({ color: '#d2476e', tip: '#ffb3a8', glow: 1.3 }), green = leafMat({ color: '#3f6b32', tip: '#a8bf4e', glow: 0.9 });
  const red = clothMat({ color: '#c8202f', emissive: '#7a0b14', emissiveIntensity: 0.5, surf: 'float st = step(0.93, fract(vWp.y * 1.6)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.72, 0.25), st);' });
  // The guardian's stone. The carvings glow from the feet to the head when it wakes.
  const idol = mat({
    ...maps('ukir', 0.75, 'cn'), color: '#d99a78', roughness: 0.92, vertexColors: true, rim: RIM, uniforms: { uWake: { value: 0 } }, vpars: 'varying vec3 vP;', vert: 'vP = position;', pars: `varying vec3 vP; uniform float uWake; ${KAWUNG}`,
    surf: `${PALE} float kw = kawung((abs(wn.y) > 0.75 ? vP.xz : vec2(atan(vP.x, 0.35 - vP.z) * 1.9, vP.y)) * 0.8) * smoothstep(4.9, 4.5, vP.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.36, 0.16), kw * 0.6); roughnessFactor = mix(roughnessFactor, 0.5, kw); // no carvings on the face
      float up = smoothstep(0.0, 1.2, uWake * 9.5 - vP.y) * smoothstep(0.12, 0.7, uWake); totalEmissiveRadiance += vec3(1.0, 0.40, 0.10) * kw * up * (1.5 + 0.9 * sin(vP.y * 1.6 - uT * 3.5));`
  });
  const eyes = mat({ color: '#2a1208', emissive: '#ff3a12', emissiveIntensity: 0.4 });
  const crack = mat({ ...maps('ukir', 0.75, 'cn'), color: '#b98d80', roughness: 0.95, vertexColors: true, rim: RIM, surf: 'float cr = smoothstep(0.05, 0.0, abs(nz(vec2(vWp.x + vWp.z, vWp.y) * 0.42).r - 0.5)); diffuseColor.rgb *= 1.0 - cr * 0.7; totalEmissiveRadiance += vec3(1.0, 0.42, 0.12) * cr * (0.7 + 0.4 * sin(uT * 3.0));' });

  // ---------- Reusable shapes ----------
  const finial = geo.lathe([[0, 0], [0.13, 0], [0.13, 0.05], [0.09, 0.08], [0.12, 0.13], [0.1, 0.2], [0.05, 0.25], [0.035, 0.36], [0, 0.42]], 10);
  const bell = geo.lathe([[0, 0], [1.2, 0], [1.2, 0.12], [1.08, 0.16], [1.08, 0.28], [0.98, 0.34], [0.95, 0.5], [0.9, 0.85], [0.72, 1.15], [0.45, 1.3], [0.34, 1.33], [0.34, 1.5], [0.24, 1.54], [0.2, 1.75], [0.1, 2.15], [0, 2.3]], 28);
  const lattice = (b, m) => { // dark diamonds on the bell, like the stupas of Borobudur
    for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) { const a = ((i + r * 0.5) / 12) * 6.283, y = [0.5, 0.74, 0.97][r], q = [0.93, 0.915, 0.85][r]; b.add(geo.box(0.15, 0.15, 0.06, 0.01), dark, m.clone().multiply(geo.matrix([Math.cos(a) * q, y, Math.sin(a) * q], [r === 2 ? -0.4 : 0, Math.PI / 2 - a, Math.PI / 4]))); }
  };
  const dark = mat({ color: '#2a1620', roughness: 1, vertexColors: true });
  const stupa = (b, p, s = 1, holes = true, m = plain) => { const M = geo.matrix(p, 0, s); b.add(bell, m, M); if (holes) lattice(b, M); };

  // Stacked temple tower
  const tower = (b, [x, y, z], s, tiers, m = carved, detail = true) => {
    let h = y, w = 2.2 * s;
    b.add(geo.box(w * 1.35, 0.5 * s, w * 1.35, 0.06 * s), m, [x, h, z]); h += 0.5 * s;
    for (let i = 0; i < tiers; i++) {
      const t = (i === 0 ? 1.5 : 0.85) * s * (1 - i * 0.07);
      b.add(geo.box(w, t, w, 0.05 * s), m, [x, h, z]);
      if (detail) for (const [dx, dz, r] of [[0, 1, 0], [0, -1, 0], [1, 0, 1], [-1, 0, 1]]) { b.add(geo.box(w * 0.42, t * 0.86, 0.12 * s, 0.03 * s), m, [x + dx * w * 0.5, h, z + dz * w * 0.5], r * Math.PI / 2, 1, '#e8c0a0'); b.add(geo.box(w * 0.22, t * 0.62, 0.14 * s, 0.02 * s), dark, [x + dx * w * 0.515, h, z + dz * w * 0.515], r * Math.PI / 2); }
      h += t;
      b.add(geo.box(w * 1.2, 0.13 * s, w * 1.2, 0.04 * s), m, [x, h, z]); b.add(geo.box(w * 1.08, 0.12 * s, w * 1.08, 0.04 * s), m, [x, h + 0.13 * s, z]); h += 0.25 * s;
      if (detail || i < 2) for (const a of [-1, 1]) for (const c of [-1, 1]) b.add(finial, m, [x + a * w * 0.52, h, z + c * w * 0.52], 0, 1.25 * s * (1 - i * 0.1));
      w *= 0.74;
    }
    b.add(bell, m, [x, h, z], 0, w * 0.55); b.add(finial, gold, [x, h + w * 1.2, z], 0, w * 1.1);
    return h;
  };
  // Split gate (candi bentar): two mirrored halves
  const gate = (b, [x, y, z], s, gap = 2.6) => {
    for (const q of [-1, 1]) for (let i = 0; i < 7; i++) {
      const w = (2.5 - i * 0.34) * s, h = [0.6, 1.5, 0.75, 0.7, 0.65, 0.6, 0.6][i] * s, y0 = [0, 0.6, 2.1, 2.85, 3.55, 4.2, 4.8][i] * s, cx = x + q * (gap / 2 + w / 2);
      b.add(geo.box(w, h, (1.5 - i * 0.12) * s, 0.05 * s), carved, [cx, y + y0, z]); b.add(geo.box(w + 0.16 * s, 0.13 * s, (1.68 - i * 0.12) * s, 0.04 * s), plain, [cx + q * 0.08 * s, y + y0 + h - 0.06 * s, z], 0, 1, '#ffd8b0');
      if (i > 0 && i < 6) b.add(finial, plain, [x + q * (gap / 2 + w - 0.05 * s), y + y0 + h, z], 0, 1.1 * s);
    }
    for (const q of [-1, 1]) b.add(finial, gold, [x + q * (gap / 2 + 0.25 * s), y + 5.35 * s, z], 0, 1.7 * s);
  };
  const lantern = (b, [x, y, z], s = 1) => {
    b.add(geo.box(0.5 * s, 0.14 * s, 0.5 * s, 0.03), plain, [x, y, z]); b.add(geo.cyl(0.13 * s, 0.1 * s, 0.6 * s, 8), plain, [x, y + 0.14 * s, z]); b.add(geo.box(0.46 * s, 0.1 * s, 0.46 * s, 0.03), plain, [x, y + 0.7 * s, z]);
    b.add(geo.box(0.26 * s, 0.3 * s, 0.26 * s, 0.03), lamp, [x, y + 0.8 * s, z]);
    for (const a of [-1, 1]) for (const c of [-1, 1]) b.add(geo.box(0.06 * s, 0.3 * s, 0.06 * s, 0.01), plain, [x + a * 0.17 * s, y + 0.8 * s, z + c * 0.17 * s]);
    b.add(geo.lathe([[0, 0], [0.36, 0], [0.3, 0.07], [0.14, 0.2], [0.05, 0.3], [0, 0.4]].map((p) => [p[0] * s, p[1] * s]), 4), plain, [x, y + 1.1 * s, z], Math.PI / 4);
  };
  const island = (b, [x, y, z], r, depth, seed) => {
    const N = 26, f = [rand() * 6, rand() * 6, rand() * 6], rad = (a) => r * (0.94 + 0.13 * Math.sin(a * 2 + f[0]) + 0.09 * Math.sin(a * 3 + f[1]) + 0.05 * Math.sin(a * 7 + f[2]));
    const out = Array.from({ length: N }, (_, i) => { const a = (i / N) * 6.283, q = rad(a); return [Math.cos(a) * q, Math.sin(a) * q]; });
    b.add(geo.underside(out, depth, seed, { rows: 7 }), rockM, [x, y, z]);
    // Domed top: rings from the center to the edge
    const top = [], ring = (k, i) => { const p = out[i % N]; return [p[0] * k, 0.05 + 0.22 * r * 0.25 * (1 - k * k) - (k === 1 ? 0.12 : 0), p[1] * k]; };
    for (let j = 0; j < 4; j++) for (let i = 0; i < N; i++) { const [A, B, D, E] = [ring(j / 4, i), ring(j / 4, i + 1), ring((j + 1) / 4, i + 1), ring((j + 1) / 4, i)]; top.push(...A, ...D, ...E); if (j) top.push(...A, ...B, ...D); }
    b.add(geo.flat(geo.fromTris(top), 0.9), grassM, [x, y, z]);
    if (r < 5) grass(b, bladeM, Math.round(26 + r * 46), (R) => { const a = R() * 6.283, k = Math.sqrt(R()) * 0.97; return [x + Math.cos(a) * rad(a) * k, y + 0.03 + 0.055 * r * (1 - k * k), z + Math.sin(a) * rad(a) * k]; }, seed, 0.3);
  };
  const bladeM = grassMat({ color: '#2f4a1c', tip: '#c9c95e', glow: 1.1 });
  const grassM = mat({ color: '#55702f', roughness: 1, vertexColors: true, rim: ['#ffb060', 0.5, 2], surf: 'diffuseColor.rgb *= 0.6 + 0.9 * nz(vWp.xz * 0.12).b;' });

  // ---------- Course style ----------
  const style = {
    floor: { stone: floor }, side: carved, sideDepth: 0.55,
    colors: { cup: '#ffd98a', flag: '#e8232f', portal: ['#6ff2ff', '#a267ff'], coin: '#ffc93c', danger: '#ff5a2a' },
    edge(b, e) {
      const dx = e.b[0] - e.a[0], dz = e.b[2] - e.a[2], len = Math.hypot(dx, dz), ang = -Math.atan2(dz, dx), m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, (e.a[2] + e.b[2]) / 2], t = Math.atan2(e.b[1] - e.a[1], len);
      if (len < 0.12) return;
      b.add(geo.box(len + 0.05, 0.13, 0.16, 0.03), plain, [m[0] + e.nx * 0.05, m[1] - (e.open ? 0.12 : 0.16), m[2] + e.nz * 0.05], [0, ang, t], 1, '#ffd9b8');
      b.add(geo.box(len + 0.03, 0.1, 0.14, 0.02), plain, [m[0] + e.nx * 0.04, m[1] - 0.52, m[2] + e.nz * 0.04], [0, ang, t], 1, '#e0b090');
    },
    under(b, f, i, off, mover) {
      if (mover) { for (let j = 0; j < 5; j++) b.add(geo.rock(j + 3, 0.5, { squash: 1.6, detail: 1, cuts: 8 }), j % 2 ? runes : rockM, [(j % 2 ? 0.6 : -0.6), -0.7 - (j % 3) * 0.2, -2 + j], j, j % 2 ? 0.45 : 1); return; }
      const c = f.poly.reduce((a, p) => [a[0] + p[0] / f.poly.length, a[1] + p[1] / f.poly.length], [0, 0]), y = f.y + f.sx * (c[0] - f.ox) + f.sz * (c[1] - f.oz);
      const area = Math.abs(f.poly.reduce((s, p, j) => { const q = f.poly[(j + 1) % f.poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
      const wide = area > 9, pull = f.poly.map((p) => [c[0] + (p[0] - c[0]) * (wide ? 0.97 : 0.8), c[1] + (p[1] - c[1]) * (wide ? 0.97 : 0.8)]);
      b.add(geo.underside(pull, wide ? 3.2 + Math.sqrt(area) * 0.55 : 1.5, i + 4), rockM, [off[0], y - 0.5, off[2]]);
    },
    rail(b, s, len, ang, m, tilt) {
      if (len < 0.1) return;
      b.add(geo.box(len + 0.12, 0.24, 0.2, 0.03), carved, [m[0], m[1] - 0.02, m[2]], [0, ang, tilt], 1, '#f2cdb0'); b.add(geo.box(len + 0.16, 0.1, 0.28, 0.035), plain, [m[0], m[1] + 0.22, m[2]], [0, ang, tilt], 1, '#ffe2c4');
      const n = Math.max(1, Math.round(len / 2.4)), ends = len > 0.9;
      if (ends) for (let i = 0; i <= n; i++) { const t = i / n; b.add(geo.box(0.3, 0.42, 0.3, 0.04), plain, [s.ax + (s.bx - s.ax) * t, s.ya + (s.yb - s.ya) * t - 0.02, s.az + (s.bz - s.az) * t], ang, 1, '#f6d0b0'); b.add(finial, plain, [s.ax + (s.bx - s.ax) * t, s.ya + (s.yb - s.ya) * t + 0.4, s.az + (s.bz - s.az) * t], 0, 0.62, '#ffdcb8'); }
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az];
      if (kind === 'stupa') { b.add(geo.lathe([[0, 0], [1.24, 0], [1.24, 0.22], [1.12, 0.26], [0, 0.26]], 28), carved, p); stupa(b, [p[0], p[1] + 0.2, p[2]], 0.92); return null; }
      if (kind === 'lentera') { lantern(b, p, 1.15); return null; }
      if (kind === 'tinju') return null;
      b.add(geo.box(s.r * 2.2, 0.2, s.r * 2.2, 0.04), plain, p); b.add(geo.cyl(s.r * 0.85, s.r * 0.72, s.hi * 1.2, 12), carved, [p[0], p[1] + 0.2, p[2]]); b.add(geo.box(s.r * 2, 0.16, s.r * 2, 0.04), plain, [p[0], p[1] + s.hi * 1.2 + 0.2, p[2]]); b.add(finial, gold, [p[0], p[1] + s.hi * 1.2 + 0.36, p[2]], 0, 1.2);
      return null;
    },
    wall(kind, s, len) {
      const g = new THREE.Group(), b = new geo.Batch();
      if (kind === 'retak') { for (let i = 0; i < 5; i++) b.add(geo.rock(i + 9, 0.42, { detail: 2 }), crack, [(-0.5 + (i + 0.5) / 5) * len, 0.28 + (i % 2) * 0.32, (i % 3 - 1) * 0.08], i, [1, 1.1, 0.9]); } else if (kind === 'penjaga') {
        b.add(geo.box(len + 0.5, 0.95, 0.56, 0.06), carved, [0, 0, 0]); b.add(geo.box(len + 0.66, 0.16, 0.72, 0.05), plain, [0, 0.92, 0], 0, 1, '#ffd9b4'); b.add(geo.box(len + 0.6, 0.18, 0.68, 0.05), plain, [0, -0.02, 0], 0, 1, '#e8b894');
        for (let i = 0; i < 4; i++) { const x = (-0.5 + (i + 0.5) / 4) * len; b.add(geo.box(0.62, 0.5, 0.64, 0.05), plain, [x, 0.27, 0], 0, 1, '#ffcfa8'); b.add(geo.box(0.34, 0.07, 0.68, 0.02), eyes, [x, 0.56, 0]); b.add(geo.box(0.12, 0.2, 0.7, 0.02), dark, [x, 0.32, 0]); b.add(finial, plain, [x, 1.06, 0], 0, 0.9); }
      } else { b.add(geo.box(len + 0.3, s.hi - 0.1, 0.3, 0.05), carved); b.add(geo.box(len + 0.4, 0.12, 0.4, 0.04), plain, [0, s.hi - 0.12, 0], 0, 1, '#ffe0c0'); }
      b.build(g);
      return g;
    },
    mover(m) {
      if (m.kind !== 'tinju') return null;
      // The guardian's fist
      const g = new THREE.Group(), b = new geo.Batch();
      for (let i = 0; i < 4; i++) { b.add(geo.box(0.36, 0.62, 0.95, 0.12), carved, [-0.57 + i * 0.38, 0.45, -0.18], [0.1, 0, 0]); b.add(geo.box(0.33, 0.42, 0.42, 0.1), carved, [-0.57 + i * 0.38, 0.12, -0.52], [0.5, 0, 0], 1, '#e0b8a0'); }
      b.add(geo.box(1.5, 0.9, 0.9, 0.16), carved, [0, 0.25, 0.35]); b.add(geo.box(0.42, 0.9, 0.42, 0.12), carved, [-0.85, 0.2, -0.05], [0.3, 0, 0.25]); b.add(geo.cyl(0.55, 0.7, 0.7, 12), plain, [0, 0.3, 0.75], [1.3, 0, 0]); b.add(geo.torus(0.62, 0.1, 20), gold, [0, 0.55, 0.95], [1.3, 0, 0]);
      b.build(g);
      const gl = fx.glow('#ff5a20', 2.6, 0.55); gl.position.y = 0.5; g.add(gl);
      g.userData.update = (dt, t) => { g.position.y = Math.abs(Math.sin(t * 5)) * 0.12; };
      return g;
    },
    field(f) {
      const [x0, z0, x1, z1] = f.shape, g = new THREE.Group();
      const p = fx.particles({ n: 90, size: 0.09, stretch: 16, box: [x1 - x0, 1.6, z1 - z0], center: [(x0 + x1) / 2, 0.9, (z0 + z1) / 2], vel: [5.5, 0.01, 0], wander: 0.05, color: '#ffe9d0', bright: 0.55, shape: 'streak', seed: 5 });
      const q = fx.particles({ n: 40, size: 0.16, box: [x1 - x0, 1.8, z1 - z0], center: [(x0 + x1) / 2, 0.9, (z0 + z1) / 2], vel: [3.6, 0.05, 0], wander: 0.3, color: '#ff9fb4', color2: '#ffd0c0', bright: 0.9, shape: 'petal', add: false, seed: 9 });
      g.add(p, q); g.userData.wind = [p, q];
      return g;
    }
  };

  // ---------- Guardian statue (Dwarapala) ----------
  const guardian = () => {
    const g = new THREE.Group(), b = new geo.Batch(), S = geo.ball(1, 14, 10), L = (pts, n = 8) => geo.lathe(pts, n, 0.35), add = (geom, p, r, s, t = '#e6bd9c') => b.add(geom, idol, p, r, s, t), trim = (geom, p, r, s, t = '#ffd9b0') => b.add(geom, plain, p, r, s, t);
    // Limb from point a to point c, with a radius at each end
    const limb = (B, m, a, c, r0, r1, t) => { const A = new THREE.Vector3(...a), D = new THREE.Vector3(...c).sub(A), h = D.length(); B.add(L([[0, 0], [r0 * 0.8, 0], [r0, h * 0.14], [r1, h * 0.86], [r1 * 0.8, h], [0, h]]), m, new THREE.Matrix4().compose(A, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize()), new THREE.Vector3(1, 1, 1)), 0, 1, t); };
    add(geo.box(7.4, 1.2, 5, 0.12), [0, -1.2, 0.4]); trim(geo.box(8, 0.35, 5.6, 0.1), [0, -0.1, 0.4]); for (let i = 0; i < 7; i++) trim(geo.box(0.7, 0.7, 0.2, 0.06), [-3 + i, -0.95, -2.15]);
    // Torso, belt, chest plate
    add(L([[0, 0.2], [1.75, 0.2], [2.0, 0.9], [1.8, 1.7], [1.95, 2.7], [2.15, 3.5], [1.7, 4.2], [0.8, 4.5], [0, 4.5]], 10), [0, 0.1, 0.35], Math.PI / 10, [1, 1, 0.82]);
    b.add(L([[1.7, 0], [2.06, 0.04], [2.06, 0.36], [1.7, 0.4]], 10), gold, [0, 1.45, 0.35], Math.PI / 10, [1, 1, 0.82]); b.add(L([[0, 0], [0.5, 0.02], [0.42, 0.14], [0.2, 0.18], [0, 0.26]], 8), gold, [0, 1.66, -1.28], [-Math.PI / 2, 0, 0]);
    trim(geo.box(1.1, 1.5, 0.2, 0.06), [0, 0.1, -1.45], [-0.12, 0, 0]); b.add(geo.box(0.7, 1.3, 0.1, 0.03), red, [0, 0.16, -1.6], [-0.12, 0, 0]);
    b.add(L([[1.35, 0], [1.95, -0.32], [1.98, -0.2], [1.4, 0.16]], 14), gold, [0, 4.35, 0.3], 0, [1, 1, 0.8]); b.add(L([[0, 0], [0.42, 0.02], [0.34, 0.12], [0.16, 0.16], [0, 0.26]], 8), gold, [0, 3.6, -1.38], [-Math.PI / 2 + 0.1, 0, 0]);
    for (const q of [-1, 1]) {
      // Crossed legs with knees and feet
      limb(b, idol, [q * 1.0, 0.75, 0.2], [q * 2.7, 0.8, -1.5], 0.85, 0.72, '#dfb494'); limb(b, idol, [q * 2.75, 0.62, -1.6], [q * 0.65, 0.45, -2.15], 0.66, 0.46, '#e9c2a2'); add(geo.box(0.7, 0.55, 1.1, 0.18), [q * 0.5, 0.2, -2.4], [0, q * 0.9, 0]);
      b.add(geo.torus(0.6, 0.1, 10), gold, [q * 1.35, 0.52, -1.98], [0, 0, 1.45]);
      // Shoulders
      add(geo.box(1.7, 1.35, 1.6, 0.36), [q * 2.3, 3.35, 0.25], [0, 0, q * -0.18]); b.add(L([[1.05, 0], [1.12, 0.12], [0.85, 0.46], [0.4, 0.66], [0, 0.72]], 8), gold, [q * 2.42, 4.42, 0.25], [0, 0.4, q * -0.25], [0.95, 0.9, 0.95]);
      // Face: brows, eyes in sockets, tusks, ears, moustache
      add(geo.box(0.85, 0.26, 0.42, 0.1), [q * 0.5, 6.72, -1.12], [0.15, 0, q * 0.3], 1, '#c99a80'); b.add(S, dark, [q * 0.48, 6.5, -1.0], 0, [0.36, 0.3, 0.2]); b.add(S, eyes, [q * 0.48, 6.5, -1.1], 0, [0.25, 0.21, 0.2]);
      b.add(L([[0, 0], [0.12, 0], [0.09, 0.25], [0, 0.55]], 6), plain, [q * 0.42, 5.62, -1.28], [-0.2, 0, q * -0.12], 1, '#fff4e0'); trim(geo.tube([[q * 0.12, 5.98, -1.32], [q * 0.5, 5.92, -1.36], [q * 0.85, 6.06, -1.2], [q * 1.02, 6.3, -1.02]], (t) => 0.13 * (1.15 - t), 8, 6), [0, 0, 0], 0, 1, '#a97860');
      add(geo.box(0.3, 1.1, 0.5, 0.1), [q * 1.25, 5.7, 0]); b.add(L([[0, 0], [0.26, 0.1], [0.26, 0.34], [0, 0.44]], 8), gold, [q * 1.27, 5.3, 0]);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) b.add(S, dark, [q * (0.95 + j * 0.1 - i * 0.02), 6.85 - j * 0.42, -0.35 + i * 0.34], 0, 0.25); // curls
    }
    add(geo.box(2.15, 1.75, 1.9, 0.42), [0, 5.4, 0.05]); add(geo.box(1.7, 0.62, 0.8, 0.2), [0, 5.2, -0.85], 0, 1, '#d9a98c'); add(geo.box(0.62, 0.5, 0.55, 0.18), [0, 6.06, -1.1], [0.25, 0, 0], 1, '#d9a98c'); b.add(geo.box(1.2, 0.3, 0.3, 0.06), dark, [0, 5.55, -1.16]); for (let i = 0; i < 4; i++) b.add(geo.box(0.17, 0.17, 0.1, 0.03), plain, [-0.27 + i * 0.18, 5.68, -1.31], 0, 1, '#fff4e0');
    add(L([[0, 0], [0.95, 0], [0.8, 0.5], [0, 0.5]], 8), [0, 4.75, 0.2]);
    // Crown
    b.add(L([[1.1, 0], [1.36, 0.02], [1.42, 0.36], [1.2, 0.42]], 12), gold, [0, 7.0, 0.05]); trim(L([[0, 0], [1.15, 0], [1.2, 0.3], [0.95, 0.36], [0.95, 0.7], [0.7, 0.76], [0.68, 1.1], [0.42, 1.16], [0.36, 1.6], [0, 2.0]], 12), [0, 7.35, 0.05]); b.add(finial, gold, [0, 9.2, 0.05], 0, 1.8);
    for (let i = -2; i <= 2; i++) b.add(L([[0, 0], [0.24, 0.1], [0.2, 0.4], [0, 0.85 - Math.abs(i) * 0.12]], 5), gold, [Math.sin(i * 0.5) * 1.3, 7.3, 0.05 - Math.cos(i * 0.5) * 1.3], [-0.1, 0, i * -0.12]);
    b.build(g);
    const arm = (q) => {
      const a = new THREE.Group(), c = new geo.Batch(); a.position.set(q * 2.75, 4.0, 0.2);
      limb(c, idol, [0, 0.1, 0], [q * 0.45, -1.75, -0.5], 0.66, 0.56, '#dfb494'); limb(c, idol, [q * 0.45, -1.7, -0.5], [q * 0.15, -2.35, -2.0], 0.6, 0.46, '#e9c2a2'); c.add(geo.box(0.95, 0.85, 0.9, 0.24), idol, [q * 0.1, -2.8, -2.4], [0.25, 0, 0], 1, '#e9c2a2');
      for (let i = 0; i < 4; i++) c.add(geo.box(0.22, 0.6, 0.3, 0.08), plain, [q * 0.1 - 0.36 + i * 0.24, -2.75, -2.88], [0.1, 0, 0], 1, '#f0cdb0');
      c.add(geo.torus(0.62, 0.12, 10), gold, [q * 0.24, -0.85, -0.25], [0.25, 0, q * 0.2]); c.add(geo.torus(0.52, 0.12, 10), gold, [q * 0.18, -2.22, -1.75], [1.15, 0, 0]);
      if (q > 0) { c.add(L([[0, 0], [0.2, 0], [0.2, 2.9], [0.34, 3.0], [0.34, 3.2], [0.75, 3.5], [0.98, 4.2], [0.88, 5.0], [0.4, 5.5], [0, 5.7]], 8), plain, [q * 0.1, -4.1, -2.55], 0, 1, '#e8b48c'); for (const h of [-1.0, 0.95]) c.add(L([[0.3, 0], [0.62, 0.02], [0.62, 0.2], [0.3, 0.22]], 8), gold, [q * 0.1, h, -2.55], 0, h > 0 ? 1.45 : 0.7); }
      c.build(a); g.add(a);
      return a;
    };
    const R0 = arm(1), L0 = arm(-1);
    const gl = [-1, 1].map((q) => { const l = fx.glow('#ff4a1a', 3, 0); l.position.set(q * 0.48, 6.5, -1.5); g.add(l); return l; });
    g.userData.update = (dt, awake, t) => {
      const u = g.userData; u.k = (u.k || 0) + (awake - (u.k || 0)) * Math.min(1, dt * 1.8);
      idol.userData.u.uWake.value = u.k; eyes.emissiveIntensity = 0.5 + u.k * 9 * (0.85 + 0.15 * Math.sin(t * 9)); gl.forEach((l) => { l.material.uniforms.uC.value.setRGB(3 * u.k, 0.7 * u.k, 0.15 * u.k); });
      L0.rotation.x = -u.k * 1.5 + Math.sin(t * 1.3) * 0.08 * u.k; L0.rotation.z = -u.k * 0.3; R0.rotation.x = -u.k * 0.35; g.rotation.x = -u.k * 0.09; g.position.y = g.userData.y0 + Math.sin(t * 1.1) * 0.06 * u.k;
    };
    return g;
  };

  // ---------- Scenery ----------
  const backdrop = (root) => {
    root.add(fx.surface('clouds', [560, 560], -13, { deep: '#33305f', mid: '#a5648f', light: '#ffc58a', bright: 1.5, scale: 0.012, amp: 4.5, seg: 110, speed: 2 }));
    const far = new geo.Batch(), falls = [];
    const spots = [[-26, -2, 34, 5.5, 1.6, 4], [24, -5, 42, 6, 1.9, 4], [-15, 3, 68, 6, 2.1, 5], [30, 6, 78, 8, 2.6, 5], [-46, 4, 72, 9, 2.8, 5], [4, 1, 100, 10, 3.6, 6], [-30, -7, 6, 4, 1.1, 3], [22, -6, 12, 3.6, 1, 3], [60, 0, 60, 10, 2.8, 5], [-70, -3, 40, 9, 2.4, 4]];
    spots.forEach(([x, y, z, r, s, t], i) => {
      island(far, [x, y, z], r, r * 1.5, i + 20); tower(far, [x, y + 0.15, z], s, t, i % 2 ? carved : plain, i < 4);
      for (const q of [-1, 1]) if (i % 3 !== 2) tower(far, [x + q * r * 0.58, y + 0.1, z - r * 0.15], s * 0.42, 3, carved, false);
      for (let j = 0; j < 3; j++) tree(far, bark, j % 2 ? pink : green, [x + Math.cos(j * 2.4 + i) * r * 0.72, y, z + Math.sin(j * 2.4 + i) * r * 0.72], { h: 1.6 + r * 0.14, seed: i * 4 + j, clumps: 4, size: 0.8 + r * 0.06, spread: 1 });
      if (i % 2 === 0 || i === 3) { const w = fx.waterfall(r * 0.32, 15 + y, { color: '#ffe6d6', shade: '#b36d8e', bright: 1.15, out: 1.6 }); w.position.set(x - r * 0.35, y + 0.05, z - r * 0.8); w.rotation.y = Math.PI; falls.push(w); }
    });
    far.build(root, { cast: false }); falls.forEach((w) => root.add(w));
    const cl = []; for (let i = 0; i < 46; i++) { const a = rand() * 6.283, d = 26 + rand() * 80; cl.push([Math.cos(a) * d, -11 + rand() * 5, 14 + Math.sin(a) * d, 13 + rand() * 16]); }
    root.add(fx.puffs(cl, { light: '#ffc08a', dark: '#7a3f74', bright: 1.15, alpha: 0.75 }));
    root.add(birds({ center: [6, 13, 58], radius: 16, color: '#331528' }), birds({ n: 9, center: [-16, 9, 40], radius: 9, speed: -0.16, color: '#331528', size: 0.55 }));
    root.add(fx.particles({ n: 150, size: 0.17, box: [34, 12, 46], center: [0, 4, 13], vel: [0.7, -0.5, -0.3], wander: 0.8, color: '#ff8fa8', color2: '#ffd7c4', shape: 'petal', add: false, bright: 1 }));
    root.add(fx.particles({ n: 170, size: 0.06, box: [30, 9, 44], center: [0, 3.5, 13], vel: [0.2, 0.12, 0], wander: 0.7, color: '#ffce8a', bright: 1.6, twinkle: 1 }));
  };

  const bank = (b, x, y, z, r, seed, o = {}) => {
    island(b, [x, y, z], r, r * 1.7, seed);
    if (o.tree) tree(b, bark, o.tree === 'pink' ? pink : green, [x, y + 0.1, z], { h: o.h || 3, seed, size: 1, spread: 1.2 });
    if (o.stupa) stupa(b, [x, y + 0.15, z], o.stupa);
    if (o.tower) tower(b, [x, y + 0.15, z], o.tower, 3);
    for (let i = 0; i < 3; i++) b.add(geo.rock(seed + i, 0.35 + rand() * 0.4, { detail: 1 }), rockM, [x + (rand() - 0.5) * r * 1.3, y + 0.15, z + (rand() - 0.5) * r * 1.3], rand() * 6);
  };
  const banner = (g, b, x, y, z, h = 3.4) => {
    b.add(geo.tube([[x, y, z], [x, y + h * 0.7, z], [x + 0.2, y + h, z], [x + 0.75, y + h * 1.06, z]], (t) => 0.05 * (1.2 - t * 0.7), 12, 6), bark);
    const c = cloth(0.5, h * 0.62, red); c.position.set(x + 0.5, y + h * 0.99, z); g.add(c);
  };

  const decorate = (i, C, g) => {
    const b = new geo.Batch(), glow = [];
    const lit = (p, s = 2.2) => glow.push([p[0], p[1] + 1.15, p[2], s, '#ff9a45', 0.55]);
    for (const s of C.segs) if (s.kind === 'lentera') lit([s.ax, s.ya, s.az]);
    if (i === 0) {
      gate(b, [11.5, 0.8, 24.6], 0.95, 2.7); island(b, [11.5, 0.3, 25], 4.4, 6, 61);
      bank(b, -5.4, 0.1, 13.4, 2.2, 31, { tree: 'pink', h: 3.4 }); bank(b, 7.4, -0.4, 10.4, 1.9, 32, { stupa: 0.75 }); bank(b, 5.4, -0.8, 2.5, 1.9, 33, { tree: 'green', h: 2.8 }); bank(b, -7, -1.6, 0.2, 1.7, 34, { stupa: 0.6 }); bank(b, 17.6, 0, 18.6, 2.4, 35, { tree: 'pink', h: 3.8 }); bank(b, 4.4, 0.6, 22.6, 2, 36, { tower: 0.62 });
      [[-3.7, 0, 7.6], [3.7, 0, 7.6]].forEach((p) => { lantern(b, p, 1.3); lit(p); island(b, [p[0], p[1], p[2]], 0.7, 1.6, p[0] + 50); });
      banner(g, b, -3.9, -0.1, 5); banner(g, b, 4, -0.1, 5.2); banner(g, b, 8, 0.7, 23.3, 3); banner(g, b, 15, 0.7, 23.3, 3);
      const w = fx.waterfall(1.5, 16, { color: '#ffeadb', shade: '#b8789a', bright: 1.1 }); w.position.set(-5.8, 0.1, 11.4); w.rotation.y = Math.PI; g.add(w);
    } else if (i === 1) {
      gate(b, [0, 0, 30.6], 0.9, 2.4); island(b, [0, -0.4, 31], 4, 6, 62);
      bank(b, -4.6, -0.2, 2.6, 1.8, 41, { tree: 'pink', h: 3 }); bank(b, 5, -0.6, 7, 1.7, 42, { stupa: 0.7 }); bank(b, 6.9, 0, 14, 1.9, 43, { tree: 'green', h: 3.2 }); bank(b, -7.4, -0.8, 11.6, 2.1, 44, { tower: 0.62 }); bank(b, 6.6, -0.4, 23.6, 2.2, 45, { tree: 'pink', h: 3.8 }); bank(b, -8.6, 0.2, 24.6, 2.2, 46, { stupa: 0.95 });
      banner(g, b, 3.3, -0.1, 4.8); banner(g, b, -4.9, -0.1, 15); banner(g, b, 4.9, -0.1, 10.4);
      for (const x of [-8.4, 5]) { const w = fx.waterfall(1.4, 16, { color: '#ffeadb', shade: '#b8789a', bright: 1.1 }); w.position.set(x, -0.2, x < 0 ? 9.6 : 21.8); w.rotation.y = Math.PI; g.add(w); }
    } else {
      const s = guardian(); s.userData.y0 = 1.1; s.position.set(0, 1.1, 32.4); g.add(s); island(b, [0, -0.3, 32.6], 6, 8, 63);
      bank(b, -7.4, -0.3, 6, 2, 51, { tree: 'pink', h: 3.4 }); bank(b, -7.8, 0, 13.6, 2.1, 52, { stupa: 0.95 }); bank(b, -6.6, 0.2, 21, 2.1, 53, { tree: 'green', h: 3.4 }); bank(b, 10.4, -1, 8, 1.9, 54, { stupa: 0.7 }); bank(b, 8, 0.2, 20.4, 2.4, 55, { tree: 'pink', h: 3.8 });
      for (const q of [-1, 1]) { lantern(b, [q * 4.8, 0.7, 21], 1.4); lit([q * 4.8, 0.7, 21], 3); island(b, [q * 4.8, 0.7, 21], 0.8, 1.8, q + 70); banner(g, b, q * 3.6, -0.1, 3.4); banner(g, b, q * 5.4, -0.1, 16.8, 3.8); tower(b, [q * 6.4, 0.2, 28.6], 0.8, 4); island(b, [q * 6.4, 0.1, 28.6], 2.2, 4, q + 80); }
      b.build(g); g.add(fx.glows(glow, 0.2));
      return { update: (dt, t, st) => { const e = C.hole.event, on = st.flags[e.flag] !== undefined; s.userData.update(dt, on ? 1 : st.round === e.round - 1 ? 0.22 : 0, k.G.uFogD.value.w); } };
    }
    b.build(g); g.add(fx.glows(glow, 0.2));
    const wind = g.children[0]?.children.filter((o) => o.userData.wind) || [], f = C.fields.find((q) => q.pulse);
    return { update: (dt, t, st, v) => { if (!f) return; let u = (t + v.ahead) / f.pulse.period; u -= Math.floor(u); const on = u < f.pulse.duty ? 1 : 0; for (const w of wind) for (const p of w.userData.wind) { const c = p.material.uniforms.uP.value; p.userData.s ??= c.x; c.x += (p.userData.s * on - c.x) * Math.min(1, dt * 5); } } };
  };

  return {
    sky: SKY, sun: { dir: [0.4, 0.42, 1], color: '#ffb469', intensity: 8.5 }, hemi: { sky: '#a59ff2', ground: '#9a5548', intensity: 1.25 }, env: 0.8,
    fog: { color: '#8a4a78', sunColor: '#ff9a55', density: 0.0085, height: 0.055, falloff: 0.3, base: -8, start: 14, max: 0.94 },
    look: { exposure: 1.02, bloom: 0.2, contrast: 0.55, saturation: 1.14, tilt: 0.4, focus: 0.42, vignette: 0.75, grain: 0, rays: 0.32, rayThreshold: 1.6, shadowTint: [0.96, 0.93, 1.1], lightTint: [1.04, 1, 0.95] },
    debris: '#c89878', splash: { color: '#ffd0a8', color2: '#ffffff', size: 0.5, bright: 0.9 },
    eventCam: { x: 0, y: 3, z: 19, yaw: Math.PI / 2, pitch: 0.24, dist: 17 },
    // Gamelan at sunset: metal bells in a slendro-like scale, a gong on each phrase, and a soft flute.
    music: {
      bpm: 92, root: 57, scale: [0, 2, 5, 7, 10], chords: [0, 0, 3, 3, 1, 1, 4, 2],
      layers: [
        { v: 'bell', p: ['0.2.4.2.0.3.4.2.', '4.2.0.2.3.2.1.0.'], o: 1, g: 0.09, pan: -0.35 }, { v: 'bell', p: ['..4...5...7...5.', '..7...5...4...2.'], o: 2, g: 0.05, pan: 0.4 },
        { v: 'gong', p: ['0---------------', '................'], o: -2, g: 0.26, fix: 1 }, { v: 'pad', p: '0---------------', o: 0, g: 0.06 }, { v: 'pad', p: '2---------------', o: 0, g: 0.05 },
        { v: 'bass', p: '0-----..0---..2.', o: -1, g: 0.13 }, { v: 'flute', p: ['................', '4-----5-7-----..', '................', '5---4---2-------'], o: 1, g: 0.09 },
        { v: 'drum', p: '0..0..2.0.2.0..0', o: -1, g: 0.2, at: 1 }, { v: 'shaker', p: '..0...0...0...00', g: 0.07, at: 1 }, { v: 'mallet', p: '0.4.2.4.0.5.2.5.', o: 1, g: 0.08, at: 1 }
      ]
    },
    style, backdrop, decorate
  };
}
