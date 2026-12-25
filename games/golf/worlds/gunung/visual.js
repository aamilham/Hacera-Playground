// Gunung Api: a volcano at night. Basalt columns stand in a lake of lava. Style and scenery only.
const SKY = /* glsl */`
uniform float uErupt;
vec3 sky(vec3 d) {
  float h = d.y, f = max(dot(normalize(d.xz + 1e-4), vec2(0.0, 1.0)), 0.0), heat = pow(f, 2.5) * (1.0 + uErupt * 1.2);
  vec3 c = mix(vec3(0.030, 0.045, 0.115), vec3(0.008, 0.011, 0.040), smoothstep(0.05, 0.75, h));
  c += vec3(1.05, 0.20, 0.035) * exp(-max(h, 0.0) * 7.0) * (0.22 + heat * 0.9) + vec3(0.5, 0.05, 0.02) * exp(-max(h, 0.0) * 2.6) * heat * 0.5;
  c += vec3(0.75, 0.88, 1.2) * stars(d, 0.018) * smoothstep(0.12, 0.5, h) * 1.4;
  float m = max(dot(d, uSun), 0.0); c += vec3(0.35, 0.5, 0.9) * pow(m, 24.0) * 0.35 + vec3(3.4, 3.9, 4.8) * smoothstep(0.9989, 0.9993, m);
  vec2 a = cloudLayer(d, 0.13, 0.44, 0.003, vec3(0.0, 0.35, 1.0)), b = cloudLayer(d, 0.24, 0.52, 0.005, vec3(0.0, 0.35, 1.0));
  vec3 lit = vec3(1.5, 0.30, 0.06) * (0.25 + heat * 1.1), dark = vec3(0.022, 0.020, 0.034);
  c = mix(c, mix(dark, lit, a.y * exp(-h * 2.2)), a.x * 0.92); c = mix(c, mix(dark * 1.3, lit, b.y * exp(-h * 2.6)), b.x * 0.6);
  return mix(c, mix(uFogA.rgb, uFogB.rgb, pow(m, 3.0)) * (0.8 + heat * 0.9), smoothstep(0.02, -0.06, h));
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, maps, rand } = k;
  const uErupt = { value: 0 }, LY = -1.15;

  // ---------- Materials ----------
  const RIM = ['#86b4ff', 0.75, 2.4];
  // Light from the lava lake on everything that is near it
  const HEAT = `float lh = exp(-max(vWp.y + 1.15, 0.0) * 1.15) * (0.6 + 0.4 * sat(-wn.y + 0.7)); totalEmissiveRadiance += vec3(1.0, 0.21, 0.03) * lh * (0.55 + 0.35 * nz(vWp.xz * 0.06 + uT * 0.01).r);`;
  const veins = (scale, k1, w = 0.03) => `float vn = abs(nz(vWp.xz * ${scale} + vWp.y * 0.13).r - 0.5) + abs(nz(vWp.zx * ${scale} * 1.9 + 0.3).b - 0.5) * 0.35; float vv = smoothstep(${w}, 0.0, vn); totalEmissiveRadiance += mix(vec3(1.3, 0.16, 0.01), vec3(2.6, 1.15, 0.22), vv) * vv * ${k1} * (0.75 + 0.25 * sin(uT * 1.8 + vWp.x + vWp.z)); diffuseColor.rgb *= 1.0 - vv * 0.6;`;
  const slab = maps('ubin', 0.95, 'cn'), rockT = maps('tebing', 0.8, 'cn');
  const FLOOR = `float g1 = nz(vWp.xz * 0.05).r, g2 = nz(vWp.xz * 0.33).b; float lu = dot(diffuseColor.rgb, vec3(0.33));
      diffuseColor.rgb = mix(vec3(lu), diffuseColor.rgb, 0.35) * vec3(4.0, 4.25, 5.0) * (0.72 + 0.6 * g1) * (0.85 + 0.3 * g2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.115, 0.16), 0.3); roughnessFactor = mix(0.42, 0.85, g2);`;
  const EDGE = `float em = smoothstep(0.46, 0.0, de + (g2 - 0.5) * 0.45); float seam = smoothstep(0.10, 0.03, lu * 2.4) ; totalEmissiveRadiance += vec3(1.5, 0.26, 0.03) * em * seam * 1.5 + vec3(1.0, 0.16, 0.02) * em * 0.10;`;
  const floor = floorMat({ ...slab, color: '#ffffff', roughness: 0.7, envMapIntensity: 0.7, surf: FLOOR + EDGE });
  const cold = floorMat({ ...rockT, color: '#ffffff', roughness: 0.4, envMapIntensity: 1.2, surf: `float g2 = nz(vWp.xz * 0.33).b; diffuseColor.rgb = diffuseColor.rgb * 2.6 + vec3(0.05, 0.045, 0.06); roughnessFactor = 0.3 + g2 * 0.4; ${veins('0.16', '1.1', '0.045')}` });
  const tiles = [0, 1, 2, 3].map(() => { const u = { value: 0 }; const m = floorMat({ ...slab, color: '#ffffff', roughness: 0.7, uniforms: { uHeat: u }, pars: 'uniform float uHeat;', surf: `${FLOOR} diffuseColor.rgb *= vec3(1.1, 0.92, 0.82); ${EDGE} float ck = smoothstep(0.02 + uHeat * 0.07, 0.0, abs(nz(vWp.xz * 0.21).r - 0.5) + abs(nz(vWp.zx * 0.37).b - 0.5) * 0.3); totalEmissiveRadiance += vec3(2.2, 0.6, 0.08) * ck * (0.35 + uHeat * 2.2); diffuseColor.rgb *= 1.0 - ck * 0.7;` }); m.userData.heat = u; return m; });
  const basalt = mat({ ...rockT, color: '#ffffff', vertexColors: true, roughness: 0.8, rim: RIM, surf: `diffuseColor.rgb = (diffuseColor.rgb * 1.5 + vec3(0.035, 0.036, 0.05)) * vColor.rgb * (0.8 + 0.5 * sat(wn.y)); ${HEAT}` });
  const magma = mat({ ...rockT, color: '#ffffff', vertexColors: true, roughness: 0.9, surf: `diffuseColor.rgb = diffuseColor.rgb * 1.6 + vec3(0.03); vec3 qq = vWp * 0.24; float vn = abs(nz(qq.xy + qq.z * 0.7).r - 0.5) + abs(nz(qq.zy * 1.7 + 0.3).b - 0.5) * 0.35; float vv = smoothstep(0.075, 0.0, vn); totalEmissiveRadiance += mix(vec3(1.6, 0.2, 0.01), vec3(3.4, 1.7, 0.4), vv) * vv * (1.5 + 0.4 * sin(uT * 3.0)); ${HEAT}` });
  const bronze = mat({ color: '#a8683a', metalness: 0.95, roughness: 0.34, vertexColors: true, envMapIntensity: 1.6, rim: ['#ffb27a', 0.9, 2.2], surf: `float pt = nz(vWp.xz * 0.2 + vWp.y * 0.3).r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.22, 0.20), smoothstep(0.56, 0.7, pt) * 0.7); roughnessFactor += smoothstep(0.5, 0.7, pt) * 0.35; ${HEAT}` });
  const iron = mat({ color: '#3a3c46', metalness: 0.8, roughness: 0.5, vertexColors: true, envMapIntensity: 1.3, rim: RIM, surf: HEAT });
  const coal = mat({ color: '#1a0c08', emissive: '#ff5a14', emissiveIntensity: 3.2, vertexColors: true });
  const glass = mat({ color: '#14121c', metalness: 0.3, roughness: 0.12, vertexColors: true, envMapIntensity: 2.4, rim: ['#a9c8ff', 1.1, 2], surf: HEAT });

  // ---------- Shapes ----------
  const hex = geo.lathe([[0, 0], [1, 0], [1, 0.97], [0.86, 1], [0, 1]], 6, 0.3);
  const TINT = ['#ffffff', '#d8dcea', '#b9bccb', '#e9e4e4', '#c8cede'];
  const column = (b, x, z, top, r, depth, m = basalt, turn = 0) => b.add(hex, m, [x, top - depth, z], turn, [r, depth, r], TINT[Math.floor(rand() * 5)]);
  // Cluster of columns, like organ pipes. height(d) gets 0 in the middle and 1 at the edge.
  const pipes = (b, x, y, z, r, h, size = 0.5, base = LY - 0.5) => {
    const dx = size * 1.74, dz = size * 1.5;
    for (let j = -Math.ceil(r / dz); j <= r / dz; j++) for (let i = -Math.ceil(r / dx) - 1; i <= r / dx + 1; i++) {
      const px = (i + (j & 1) * 0.5) * dx, pz = j * dz, d = Math.hypot(px, pz) / r;
      if (d > 1 + (rand() - 0.5) * 0.3) continue;
      const top = y + h * (1 - d * d * 0.75) * (0.72 + rand() * 0.42);
      if (top > base + 0.15) column(b, x + px, z + pz, top, size * 1.0, top - base);
    }
  };
  const spike = (b, x, y, z, h, seed) => { const s = geo.lathe([[0, 0], [0.5, 0], [0.34, h * 0.45], [0.2, h * 0.75], [0, h]], 5, 0.2); b.add(s, glass, [x, y, z], [(rand() - 0.5) * 0.5, seed, (rand() - 0.5) * 0.5]); };
  const brazier = (b, [x, y, z], s = 1) => {
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; b.add(geo.tube([[Math.cos(a) * 0.34 * s, 0, Math.sin(a) * 0.34 * s], [Math.cos(a) * 0.1 * s, 0.45 * s, Math.sin(a) * 0.1 * s], [Math.cos(a) * 0.3 * s, 0.95 * s, Math.sin(a) * 0.3 * s]], 0.035 * s, 6, 5), iron, [x, y, z]); }
    b.add(geo.lathe([[0, 0], [0.16, 0.02], [0.34, 0.18], [0.38, 0.32], [0.32, 0.32], [0.26, 0.2], [0, 0.18]].map((p) => [p[0] * s, p[1] * s]), 12), bronze, [x, y + 0.72 * s, z]);
    for (let i = 0; i < 5; i++) b.add(geo.rock(i + 2, 0.12 * s, { detail: 0, cuts: 6 }), coal, [x + Math.cos(i * 1.3) * 0.15 * s, y + 0.98 * s, z + Math.sin(i * 1.3) * 0.15 * s], i);
  };
  const chain = (b, a, c, sag, link = 0.17) => {
    const len = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) + sag * 0.8, n = Math.round(len / (link * 1.5)), g = geo.torus(link, link * 0.27, 8, 5), ang = -Math.atan2(c[2] - a[2], c[0] - a[0]);
    for (let i = 0; i <= n; i++) { const t = i / n, y = a[1] + (c[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, sl = Math.atan2((c[1] - a[1]) - Math.PI * Math.cos(Math.PI * t) * sag, Math.hypot(c[0] - a[0], c[2] - a[2])); b.add(g, iron, [a[0] + (c[0] - a[0]) * t, y, a[2] + (c[2] - a[2]) * t], [i % 2 ? Math.PI / 2 : 0, ang, sl], [1.35, 1, 0.85]); }
  };

  const area = (p) => Math.abs(p.reduce((s, a, j) => { const q = p[(j + 1) % p.length]; return s + a[0] * q[1] - q[0] * a[1]; }, 0)) / 2;
  const cannons = [];

  // ---------- Course style ----------
  const style = {
    floor: (surf, f) => (f.kind === 'ubin' ? tiles[+f.id.slice(1)] : f.kind === 'beku' ? cold : floor), side: basalt, sideDepth: 0.35,
    colors: { cup: '#ffe9a0', flag: '#35d6ff', portal: ['#ffd36a', '#ff5a1a'], coin: '#ffd23c', danger: '#ff3a1a' },
    // Basalt columns stand along every outer edge.
    edge(b, e) {
      const dx = e.b[0] - e.a[0], dz = e.b[2] - e.a[2], len = Math.hypot(dx, dz), n = Math.max(1, Math.round(len / 0.52)), tile = e.f.kind === 'ubin' || e.f.kind === 'jembatan', cooled = e.f.kind === 'beku';
      if (len < 0.12) return;
      if (tile) return void b.add(geo.box(len, 0.26, 0.14, 0.04), basalt, [(e.a[0] + e.b[0]) / 2 - e.nx * 0.02, (e.a[1] + e.b[1]) / 2 - 0.3, (e.a[2] + e.b[2]) / 2 - e.nz * 0.02], [0, -Math.atan2(dz, dx), Math.atan2(e.b[1] - e.a[1], len)], 1, '#c9cede');
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, y = e.a[1] + (e.b[1] - e.a[1]) * t, r = 0.29 + rand() * 0.07, o = 0.1 + rand() * 0.05;
        if (cooled) { b.add(geo.rock(Math.floor(rand() * 9), 0.34, { detail: 1 }), magma, [e.a[0] + dx * t + e.nx * o, y - 0.34, e.a[2] + dz * t + e.nz * o], rand() * 6, [1, 0.9, 1]); continue; }
        column(b, e.a[0] + dx * t + e.nx * o, e.a[2] + dz * t + e.nz * o, y - (e.open ? 0.05 : 0.04) - rand() * 0.05, r, y - LY + 0.5, basalt, rand());
        if (rand() < 0.55) column(b, e.a[0] + dx * t + e.nx * (o + 0.48), e.a[2] + dz * t + e.nz * (o + 0.48), y - 0.35 - rand() * 0.6, r * 1.05, 1.6, basalt, rand());
      }
    },
    under(b, f, i, off, mover) {
      if (mover) return;
      const c = f.poly.reduce((a, p) => [a[0] + p[0] / f.poly.length, a[1] + p[1] / f.poly.length], [0, 0]), y = f.y + f.sx * (c[0] - f.ox) + f.sz * (c[1] - f.oz);
      if (f.kind === 'ubin' || f.kind === 'jembatan') { b.add(geo.underside(f.poly.map((p) => [c[0] + (p[0] - c[0]) * 0.94, c[1] + (p[1] - c[1]) * 0.94]), f.kind === 'ubin' ? 0.75 : 1.1, i + 3, { rows: 3 }), magma, [off[0], y - 0.3, off[2]]); return; }
      if (area(f.poly) > 6) { const n = Math.round(area(f.poly) / 6); for (let j = 0; j < n; j++) column(b, c[0] + (rand() - 0.5) * 2, c[1] + (rand() - 0.5) * 2, y - 0.3, 0.6, y - LY + 0.3); }
    },
    rail(b, s, len, ang, m) {
      if (len < 0.1) return;
      const n = Math.max(1, Math.round(len / 0.36));
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; column(b, s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, s.ya + (s.yb - s.ya) * t + 0.24 + rand() * 0.16, 0.17 + rand() * 0.035, 0.7, basalt, rand()); }
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az];
      if (kind === 'obor') { brazier(b, p, 1.15); return null; }
      if (kind === 'gelinding') return null;
      if (kind === 'bom') { b.add(geo.rock(5 + Math.round(s.ax * 3), s.r * 1.25, { detail: 2, rough: 0.12 }), magma, [p[0], p[1] + s.r * 0.75, p[2]], rand() * 6); for (let i = 0; i < 6; i++) b.add(geo.rock(i, 0.16, { detail: 0, cuts: 7 }), magma, [p[0] + Math.cos(i * 1.05) * s.r * 1.3, p[1] + 0.05, p[2] + Math.sin(i * 1.05) * s.r * 1.3], i); return null; }
      const q = s.r / 1.9; column(b, p[0], p[2], p[1] + s.hi * 1.25, q, s.hi * 1.4, basalt, 0.2); // basalt group
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.2 + Math.PI / 6; column(b, p[0] + Math.cos(a) * q * 1.72, p[2] + Math.sin(a) * q * 1.72, p[1] + s.hi * (0.45 + rand() * 0.6), q * 0.98, s.hi, basalt, 0.2); }
      return null;
    },
    wall(kind, s, len) {
      const g = new THREE.Group(), b = new geo.Batch();
      for (let i = 0; i < 7; i++) b.add(geo.rock(i + 11, 0.34 + (i % 3) * 0.07, { detail: 1 }), magma, [(-0.5 + (i + 0.5) / 7) * len, 0.16 + (i % 2) * 0.22, (i % 3 - 1) * 0.12], i);
      b.build(g); return g;
    },
    mover(m) {
      if (m.kind !== 'gelinding') return null;
      const g = new THREE.Group(), r = new THREE.Mesh(geo.paint(geo.rock(23, 0.6, { detail: 3, rough: 0.09, cuts: 20 }), () => 1), magma), gl = fx.glow('#ff5a14', 3.2, 0.5);
      r.castShadow = true; r.position.y = 0.55; gl.position.y = 0.5; g.add(r, gl);
      let last = null; g.userData.update = (dt, t, st, o) => { if (last !== null) r.rotation.z -= (o.x - last) / 0.58; last = o.x; };
      return g;
    },
    strike() {
      const g = new THREE.Group(), r = new THREE.Mesh(geo.paint(geo.rock(31, 0.62, { detail: 2 }), () => 1), magma); g.add(r, fx.glow('#ff7a1e', 5, 1.6)); return g;
    },
    // Bronze mortar with a glowing throat. The ball rolls into the collar.
    carry(c) {
      const g = new THREE.Group(), b = new geo.Batch(), n = c.path.length - 1, dir = Math.atan2(c.path[n][2] - c.at[1], c.path[n][0] - c.at[0]);
      g.position.set(c.at[0], c.y, c.at[1]); g.rotation.y = -dir;
      b.add(geo.lathe([[0.56, 0.02], [0.62, 0.09], [0.78, 0.1], [0.84, 0.04], [0.9, 0]], 24), bronze); for (let i = 0; i < 10; i++) b.add(geo.ball(0.045, 8, 6), iron, [Math.cos(i * 0.628) * 0.71, 0.1, Math.sin(i * 0.628) * 0.71]);
      const barrel = new THREE.Group(), q = new geo.Batch(); barrel.position.set(0.1, 0.2, 0); barrel.rotation.z = -0.5;
      q.add(geo.lathe([[0.5, -0.1], [0.66, -0.05], [0.7, 0.25], [0.6, 0.42], [0.58, 0.95], [0.64, 1.0], [0.64, 1.1], [0.57, 1.15], [0.56, 1.5], [0.72, 1.62], [0.74, 1.8], [0.62, 1.86], [0.5, 1.8], [0.46, 0.4], [0, 0.3]], 26, 0.4), bronze);
      for (const h of [0.3, 1.05, 1.7]) q.add(geo.torus(h === 0.3 ? 0.68 : h > 1.5 ? 0.735 : 0.64, 0.05, 26, 6), iron, [0, h, 0]);
      for (let i = 0; i < 8; i++) q.add(geo.box(0.05, 0.4, 0.09, 0.02), iron, [Math.cos(i * 0.785) * 0.59, 0.5, Math.sin(i * 0.785) * 0.59], -i * 0.785);
      for (const z of [-1, 1]) { q.add(geo.cyl(0.16, 0.16, 0.3, 12), bronze, [0, 0.7, z * 0.55], [z * Math.PI / 2, 0, 0]); b.add(geo.extrude([[-0.75, 0], [0.75, 0], [0.42, 0.95], [0.12, 1.02], [-0.3, 0.75]], 0.14, 0.03), iron, [0.25, 0, z * 0.86]); }
      q.build(barrel); b.build(g); g.add(barrel);
      const thr = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2), fxMat({ side: THREE.DoubleSide, transparent: false, depthWrite: true, frag: 'float r = length(vUv - 0.5) * 2.0; float n = nz(vUv * 0.4 + uT * 0.05).r; col = mix(vec3(3.6, 1.5, 0.3), vec3(1.2, 0.12, 0.01), r * 0.8 + n * 0.4); alpha = 1.0;' })); thr.position.y = 1.35; barrel.add(thr);
      const hole = new THREE.Mesh(thr.geometry, thr.material); hole.position.y = 0.05; hole.scale.setScalar(1.12); g.add(hole);
      const gl = fx.glow('#ff8a2a', 2.6, 0.7); gl.position.y = 1.9; barrel.add(gl);
      // Dotted arc that shows the flight
      const pts = c.path.slice(2).filter((_, i) => i % 2 === 0), arc = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 1), fxMat({ add: true, frag: 'alpha = smoothstep(3.0, 6.0, length(vWp - cameraPosition)) * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uT * 5.0 - vWp.y * 1.4 - vWp.x * 0.6 - vWp.z * 0.6), 3.0)); col = vec3(1.8, 0.8, 0.2);' }), pts.length);
      pts.forEach((p, i) => arc.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p[0], p[1], p[2]))); arc.frustumCulled = false; arc.renderOrder = 941;
      const out = new THREE.Group(); out.add(g, arc); out.userData.barrel = barrel; out.userData.kick = 0; cannons.push(out);
      return out;
    }
  };

  // ---------- Scenery ----------
  const VZ = 84, VH = 34, coneR = (y) => 8 + (1 - y) ** 2.1 * 52; // y: 0 at the base, 1 at the crater
  let fountain, smoke;
  const backdrop = (root) => {
    const lava = fx.surface('lava', [420, 420], LY, { deep: '#160403', mid: '#e02a04', light: '#ff9a1e', bright: 1.15, scale: 0.042, amp: 0.12, seg: 40, speed: 2.4 }); lava.position.z = 40; root.add(lava);
    // The mountain. Lava rivers follow its ridges.
    const cg = new THREE.CylinderGeometry(1, 1, 1, 96, 36, true), p = cg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + 0.5, a = Math.atan2(p.getZ(i), p.getX(i)), rg = Math.sin(a * 9 + y * 2) * 0.05 + Math.sin(a * 17 - y * 5) * 0.03 + Math.sin(a * 5 + 1) * 0.06, r = coneR(y) * (1 + rg * (1.2 - y));
      p.setXYZ(i, Math.cos(a) * r, y * VH + (y > 0.96 ? Math.sin(a * 7) * 1.2 + Math.sin(a * 3) * 1.4 : 0), Math.sin(a) * r);
    }
    cg.computeVertexNormals();
    const cone = new THREE.Mesh(cg, mat({
      color: '#1b1a24', roughness: 1, side: THREE.DoubleSide, uniforms: { uErupt }, pars: 'uniform float uErupt;', rim: ['#6f8fd8', 0.35, 2.5],
      surf: `vec3 q = vWp - vec3(0.0, ${LY.toFixed(2)}, ${VZ.toFixed(1)}); float yy = q.y / ${VH.toFixed(1)}, an = atan(q.z, q.x); diffuseColor.rgb *= 0.6 + 1.0 * nz(vec2(an * 1.6, yy * 1.2)).r;
        float w = nz(vec2(an * 1.3, yy * 0.8)).r - 0.5, w2 = nz(vec2(an * 4.0, yy * 2.4)).b - 0.5, pa = abs(nz(vec2(an * 0.9 + w * 0.22 + w2 * 0.05, yy * 0.22 + 0.21)).r - 0.5), pb = abs(nz(vec2(an * 1.7 - w * 0.2 + w2 * 0.08 + 0.4, yy * 0.4 + 0.6)).b - 0.5); float wd = mix(0.007, 0.020, yy) * (1.0 + uErupt * 1.1); float ri = max(smoothstep(wd, wd * 0.3, pa), smoothstep(wd * 0.7, wd * 0.15, pb) * 0.75) * smoothstep(0.0, 0.05, yy);
        float fl = 0.65 + 0.6 * nz(vec2(an * 4.0, yy * 2.2 + uT * 0.05)).b; totalEmissiveRadiance += mix(vec3(1.9, 0.20, 0.012), vec3(3.2, 1.05, 0.16), ri * fl) * ri * fl * (1.0 + uErupt * 0.8) + vec3(1.6, 0.26, 0.03) * smoothstep(0.86, 1.02, yy) * (0.5 + uErupt) + vec3(0.9, 0.12, 0.015) * exp(-yy * 13.0) * 0.55;`
    })); cone.position.set(0, LY, VZ); root.add(cone);
    const throat = new THREE.Mesh(new THREE.CircleGeometry(8.3, 32).rotateX(-Math.PI / 2), fxMat({ transparent: false, depthWrite: true, frag: 'col = mix(vec3(3.0, 0.5, 0.05), vec3(6.0, 2.6, 0.6), nz(vUv * 0.5 + uT * 0.02).r);' })); throat.position.set(0, VH - 3.5, VZ); root.add(throat);
    // Lava fountain above the crater
    const N = 420, fg = new THREE.InstancedBufferGeometry(), qd = new THREE.PlaneGeometry(1, 1); fg.index = qd.index; for (const key of ['position', 'uv', 'normal']) fg.setAttribute(key, qd.attributes[key]);
    fg.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N * 4 }, () => rand()), 4)); fg.instanceCount = N;
    fountain = new THREE.Mesh(fg, fxMat({ add: true, fog: false, uniforms: { uErupt }, vpars: 'attribute vec4 seed; uniform float uErupt; varying float vA;', pars: 'varying float vA;',
      vert: `float life = 2.6 + seed.y * 2.2, u = fract(uT / life + seed.x), t = u * life; float pw = mix(0.42, 1.0, uErupt); float a = seed.z * 6.283, sp = (1.5 + seed.w * 7.5) * pw, up = (13.0 + seed.y * 14.0) * pw;
        vec3 c = vec3(cos(a) * (sp * t + 2.0), ${(VH - 3).toFixed(1)} + up * t - 4.6 * t * t, ${VZ.toFixed(1)} + sin(a) * (sp * t + 2.0)); float s = (0.7 + seed.w * 1.2) * mix(0.7, 1.25, uErupt); vA = (1.0 - u) * smoothstep(0.0, 0.06, u);
        vec3 vel = vec3(cos(a) * sp, up - 9.2 * t, sin(a) * sp); vec3 ud = normalize(vel), rd = normalize(cross(ud, c - cameraPosition)); p = c + rd * position.x * s * 0.5 + ud * position.y * s * 1.9; M = mat4(1.0);`,
      frag: 'float r = length((vUv - 0.5) * 2.0); alpha = pow(sat(1.0 - r), 1.5) * vA; col = mix(vec3(3.5, 0.5, 0.04), vec3(7.0, 3.4, 0.9), vA);' })); fountain.frustumCulled = false; fountain.renderOrder = 925; root.add(fountain);
    const cg2 = fx.glow('#ff5a14', 60, 0.65); cg2.position.set(0, VH, VZ - 9); root.add(cg2); smoke = cg2;
    const pl = []; for (let i = 0; i < 30; i++) { const t = i / 30; pl.push([-t * t * 46 + (rand() - 0.5) * 9 * (0.5 + t), VH + 2 + t * 40 + rand() * 4, VZ - 2 + (rand() - 0.5) * 8, 12 + t * 26]); } root.add(fx.puffs(pl, { light: '#b8401a', dark: '#0d0a12', bright: 1, alpha: 0.82 }));
    // Basalt islands, lava falls, and spikes around the course
    const far = new geo.Batch();
    [[-24, 40, 8, 9], [26, 46, 9, 11], [-40, 20, 9, 12], [40, 14, 8, 9], [-13, 58, 6, 5], [15, 62, 7, 6], [-52, 56, 12, 15], [54, 62, 12, 14], [-30, -4, 6, 6], [28, -8, 6, 5]].forEach(([x, z, r, h]) => pipes(far, x, LY + 0.5, z, r, h, 1.25));
    for (let i = 0; i < 26; i++) { const a = rand() * 6.283, d = 24 + rand() * 40; spike(far, Math.cos(a) * d, LY - 0.4, 14 + Math.sin(a) * d, 1.5 + rand() * 5, a); }
    far.build(root, { cast: false });
    for (const [x, z, w, h, r] of [[-20.6, 34.5, 3, 8, 0.4], [21, 40, 3.4, 9, -0.35], [-36, 12.5, 3, 10, 0.7], [34.5, 9, 2.8, 7.5, -0.8], [11.5, 57, 2.6, 5, 0]]) { const f = fx.waterfall(w, h, { color: '#ffd04a', shade: '#ff3206', bright: 2, out: 1.6, speed: 0.32 }); f.position.set(x, LY + h * 0.96, z); f.rotation.y = Math.PI + r; root.add(f); }
    const mist = []; for (let i = 0; i < 26; i++) { const a = rand() * 6.283, d = 20 + rand() * 46; mist.push([Math.cos(a) * d, LY + 1.5 + rand() * 2.5, 16 + Math.sin(a) * d, 9 + rand() * 11]); } root.add(fx.puffs(mist, { light: '#c2441a', dark: '#160c14', bright: 0.75, alpha: 0.42 }));
    root.add(fx.particles({ n: 260, size: 0.085, box: [34, 13, 46], center: [0, 4.8, 13], vel: [0.35, 0.95, -0.2], wander: 0.9, color: '#ff4a10', color2: '#ffc04a', bright: 4, twinkle: 0.7 }));
    root.add(fx.particles({ n: 140, size: 0.1, box: [30, 12, 44], center: [0, 5, 13], vel: [0.3, -0.35, 0.1], wander: 0.7, color: '#565468', color2: '#2e2c3a', shape: 'petal', add: false }));
  };

  const decorate = (i, C, g, view) => {
    const b = new geo.Batch(), lights = [], fires = [], bub = [];
    for (const s of C.segs) if (s.kind === 'obor') { fires.push([s.ax, s.ya + 1.05, s.az, 0.75]); lights.push([s.ax, s.ya + 1.4, s.az, 3.4, '#ff8a2a', 0.6]); }
    const torch = (x, y, z, sc = 1.4) => { column(b, x, z, y, 0.5, y - LY + 0.5); brazier(b, [x, y, z], sc); fires.push([x, y + 0.92 * sc, z, 0.65 * sc]); lights.push([x, y + 1.2 * sc, z, 3.6, '#ff8a2a', 0.6]); };
    const P = (x, z, r, h, s = 0.55) => pipes(b, x, LY + 0.4, z, r, h, s);
    if (i === 0) {
      P(-5.4, 3.4, 1.7, 3.2); P(-5.2, 13.6, 2, 5.4); P(3.6, 10.2, 1.2, 1.1, 0.4); P(12.6, 8.4, 1.9, 4); P(14, 17, 2, 6); P(4.6, 21.6, 1.9, 5); P(11, 22.6, 2.2, 7.4); P(-1.4, 18.4, 1.7, 3.4); P(5, -1.6, 1.5, 2.4);
      torch(-3.9, 0.5, 6.8); torch(3.9, 0.3, 6.9, 1.2); torch(12.2, 1.2, 19.6); chain(b, [-4.8, 5.2, 13.2], [4.2, 4.6, 21.2], 1.6); chain(b, [10.6, 7.2, 22], [13.8, 5.6, 17.4], 1.1);
    } else if (i === 1) {
      P(5.2, 7.6, 2, 5); P(-9.4, 6, 1.8, 4.4); P(-8.4, 12.6, 1.6, 2.6); P(-6.2, 18, 1.9, 5.6); P(6.4, 20, 1.8, 3.2); P(6.4, 26.6, 2.2, 7); P(-6.4, 26, 2.2, 6.2); P(0, 31, 2.4, 6.4); P(4.6, 0.6, 1.5, 2.4); P(-4.8, 1, 1.5, 3);
      torch(-2.7, 0.2, 5.1, 1.1); torch(2.4, 0.2, 5, 1.1); torch(4.7, 0.7, 17.6); chain(b, [4.6, 4.6, 8.2], [-9, 4, 6.4], 0.9); chain(b, [-6.2, 5.8, 18], [-6.4, 6.4, 26], 1.4); chain(b, [6.2, 6.8, 26.4], [0.6, 6, 30.4], 1.2);
    } else {
      P(5.4, 3, 1.8, 4); P(-5, -1.2, 1.4, 2.2); P(-8.4, 11, 2, 5.6); P(8.2, 10.6, 1.9, 4.4); P(-7.4, 18, 1.6, 3); P(7.8, 18.4, 1.9, 5); P(-8, 25, 2.2, 7); P(8.2, 25.4, 2.2, 6.4); P(0, 30.8, 1.8, 2.2, 0.5);
      torch(-1.9, 0.2, 5.8, 1.1); torch(1.9, 0.2, 5.8, 1.1); chain(b, [-8, 6.6, 24.6], [-7.6, 5.2, 11.2], 1.8); chain(b, [8, 6, 25], [8, 4.2, 11], 1.6);
    }
    for (let j = 0; j < 9; j++) spike(b, C.bounds[0] + rand() * (C.bounds[2] - C.bounds[0]), LY - 0.3, C.bounds[1] - 3 + rand() * 3 + (j % 2) * (C.bounds[3] - C.bounds[1] + 3), 1 + rand() * 1.6, j);
    b.build(g); g.add(fx.glows(lights, 0.35)); if (fires.length) g.add(fx.flames(fires));
    const mine = cannons.splice(0), th = tiles;
    return {
      update(dt, t, st) {
        const e = C.hole.event, on = e && st.flags[e.flag] !== undefined, near = e && st.round === e.round - 1;
        const age = on ? t - st.flags[e.flag] : 0, to = on ? (age < 6 ? 1 : 0.55) : near ? 0.35 : 0;
        uErupt.value += (to - uErupt.value) * Math.min(1, dt * 2.2);
        smoke.material.uniforms.uC.value.setRGB(1, 0.105, 0.007).multiplyScalar(0.65 + uErupt.value * 1.1);
        if (i === 1) for (let j = 0; j < 4; j++) { const u = th[j].userData.heat; u.value += ((st.uses?.[`u${j}`] ? 1 : 0) - u.value) * Math.min(1, dt * 4); }
        for (const c of mine) { c.userData.kick *= Math.exp(-dt * 5); c.userData.barrel.position.x = 0.1 - c.userData.kick * 0.35; }
      },
      onEvent(e, v) {
        if (e.k === 'crack' && i === 1) v.st.uses = { ...v.st.uses, [e.id]: e.n };
        if (e.k === 'carry') { const c = mine[e.i], m = C.carries[e.i]; c.userData.kick = 1; v.bursts.add([m.at[0], m.y + 1.6, m.at[1]], v.time, { n: 70, color: '#ff7a1e', color2: '#fff0b0', speed: 3.4, up: 6, size: 0.26, life: 0.9, bright: 5 }); v.rings.add([m.at[0], m.y + 0.1, m.at[1]], { color: '#ffb347', r: 2.4, life: 0.5, fill: 1.2 }); v.cam.shake = Math.max(v.cam.shake, 0.3); }
      }
    };
  };

  return {
    sky: SKY, skyUniforms: { uErupt }, sun: { dir: [-0.75, 0.72, -0.25], color: '#9dbcff', intensity: 4.6 }, hemi: { sky: '#6478c8', ground: '#ff5a1c', intensity: 1.7 }, env: 1.1,
    fog: { color: '#4a1510', sunColor: '#1c2748', density: 0.0095, height: 0.06, falloff: 0.32, base: -3, start: 16, max: 0.92 },
    look: { exposure: 1.12, bloom: 0.24, contrast: 0.5, saturation: 1.12, tilt: 0.35, focus: 0.42, vignette: 0.85, grain: 0, rays: 0, rayThreshold: 9, shadowTint: [0.92, 0.95, 1.14], lightTint: [1.05, 1, 0.93] },
    debris: '#5a4a4c', splash: { color: '#ff6a14', color2: '#ffe08a', size: 0.34, bright: 5 },
    eventCam: { x: 0, y: 12.5, z: 24, yaw: Math.PI / 2, pitch: 0.02, dist: 30 },
    // War drums and forge hammers in a dark Phrygian mode.
    music: {
      bpm: 116, root: 50, scale: [0, 1, 3, 5, 7, 8, 10], chords: [0, 0, 1, 0, 0, 3, 1, 1],
      layers: [
        { v: 'drum', p: ['0..0..0...0.0...', '0..0..0...0.0.00'], o: -1, g: 0.3 }, { v: 'kick', p: '0.......0.0.....', g: 0.26 }, { v: 'clank', p: '....0.......0..0', g: 0.07, pan: 0.4 },
        { v: 'bass', p: '0.00..0.0.00..2.', o: -2, g: 0.17 }, { v: 'pad', p: '0---------------', o: 0, g: 0.06 }, { v: 'pad', p: '4---------------', o: -1, g: 0.06 },
        { v: 'pluck', p: ['0.7.4.7.2.7.4.7.', '0.7.4.7.5.7.4.2.'], o: 0, g: 0.05, pan: -0.35, at: 1 }, { v: 'gong', p: ['0---------------', '................', '................', '................'], o: -2, g: 0.24, fix: 1 },
        { v: 'lead', p: ['................', '0-----1-0---....', '................', '4-----3-1-0-----'], o: 0, g: 0.06 }, { v: 'shaker', p: '0.000.000.000.00', g: 0.05, at: 1 }, { v: 'snare', p: '....0.......0...', g: 0.12, at: 1 }
      ]
    },
    style, backdrop, decorate
  };
}
