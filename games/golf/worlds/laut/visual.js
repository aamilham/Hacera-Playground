// Laut Dalam: a sunken harbor above a dark trench. Style and scenery only. Rules are in course.js.
// Signature effect: caustics. A small photon simulation makes the texture, and the shader adds it to the direct sun light only.
const CAUS = /* glsl */`uniform sampler2D uCaus;
float caus(vec3 w) {
  vec2 q = (w.xz - uFogC.xz / uFogC.y * w.y) * 0.155; vec2 k = (vec2(nz(q * 0.35 + uT * 0.006).r, nz(q.yx * 0.35 - uT * 0.005).r) - 0.5) * 0.22;
  float a = texture2D(uCaus, q + k + uT * vec2(0.011, 0.016)).r, b = texture2D(uCaus, rot(0.9) * q * 0.83 - k + uT * vec2(-0.014, 0.009)).g;
  return (a * a * 0.60 + b * b * 0.40) * 5.0; // average 1
}`;
const SKY = /* glsl */`
uniform sampler2D uCaus; uniform float uDread;
vec3 sky(vec3 d) {
  float h = d.y, f = max(dot(normalize(d.xz + 1e-4), vec2(0.12, 0.99)), 0.0);
  vec3 c = mix(uFogA.rgb, vec3(0.012, 0.17, 0.31), smoothstep(0.0, 0.30, h));
  c = mix(c, vec3(0.06, 0.62, 0.72), smoothstep(0.22, 0.95, h));
  c += vec3(0.06, 0.52, 0.62) * exp(-abs(h - 0.10) * 5.5) * pow(f, 5.0) * 0.85;
  float a = atan(d.x, d.z), r = nz(vec2(a * 0.55 + h * 0.10, uT * 0.006)).r * nz(vec2(a * 1.4 - h * 0.12, 0.4 - uT * 0.008)).b;
  c += vec3(0.25, 0.95, 0.95) * smoothstep(0.24, 0.46, r) * smoothstep(-0.02, 0.35, h) * (0.10 + 0.35 * h);
  vec2 p = d.xz / (h + 0.22) * 0.32; float w = min(texture2D(uCaus, p + uT * 0.008).r, texture2D(uCaus, p.yx * 1.2 - uT * 0.007).g);
  c += vec3(0.7, 1.5, 1.4) * w * w * 3.0 * smoothstep(0.35, 0.9, h);
  c *= 1.0 - uDread * 0.45;
  return mix(c, vec3(0.003, 0.018, 0.045), smoothstep(0.0, -0.35, h));
}`;

// Tileable caustics: light rays pass through waves and pile up on the floor. Channels r and g hold two patterns.
function causticTexture(THREE, rand, n = 256) {
  const out = new Uint8Array(n * n * 4).fill(255), m = 460;
  for (let ch = 0; ch < 2; ch++) {
    const waves = Array.from({ length: 13 }, () => { const a = rand() * 6.283, k = 2 + rand() * 4.5, x = Math.round(Math.cos(a) * k), y = Math.round(Math.sin(a) * k); return [x, y, rand() * 6.283, 0.0135 / Math.max(1.4, Math.hypot(x, y)) ** 0.9]; });
    const acc = new Float32Array(n * n);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const u = i / m, v = j / m; let x = u, y = v;
      for (const [kx, ky, ph, am] of waves) { const c = Math.cos((kx * u + ky * v) * 6.2832 + ph) * am; x += kx * c; y += ky * c; }
      const X = (x + 2) * n, Y = (y + 2) * n, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0, a = x0 % n, b = (x0 + 1) % n, c = (y0 % n) * n, d = ((y0 + 1) % n) * n;
      acc[c + a] += (1 - fx) * (1 - fy); acc[c + b] += fx * (1 - fy); acc[d + a] += (1 - fx) * fy; acc[d + b] += fx * fy;
    }
    const mean = (m * m) / (n * n);
    for (let i = 0; i < n * n; i++) out[i * 4 + ch] = Math.min(255, Math.sqrt(acc[i] / mean / 5) * 255);
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, maps, rand, G } = k;
  const uCaus = { value: causticTexture(THREE, rand) }, uDread = { value: 0 }, V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = 6.2832;
  const pick = (a) => a[Math.floor(rand() * a.length)], mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ---------- Materials ----------
  const RIM = ['#7deaff', 0.5, 2.8];
  // Caustics on lit parts. Deep parts sink into the dark blue of the trench.
  const seaFin = (s) => 'float cz = caus(vWp); float cf = smoothstep(46.0, 16.0, length(vWp - cameraPosition)) * smoothstep(-9.0, -1.5, vWp.y); outgoingLight += reflectedLight.directDiffuse * mix(vec3(0.0), (cz * vec3(0.92, 1.06, 1.04) - 0.60) * ' + s.toFixed(2) + ', 0.25 + 0.75 * cf) * uDark.x; outgoingLight = mix(outgoingLight, vec3(0.004, 0.026, 0.062), smoothstep(-2.5, -12.5, vWp.y));';
  const BUMP = 'vec3 bump(vec3 N, float h, float s) { vec3 sx = dFdx(vWp), sy = dFdy(vWp), r1 = cross(sy, N), r2 = cross(N, sx); float dt = dot(sx, r1); vec3 q = sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(dt) * N - s * q); }';
  const AU = { vpars: 'varying vec2 vAu;', pars: 'varying vec2 vAu;', vert: 'vAu = uv;' };
  const sea = (o = {}) => mat({ rim: RIM, ...o, uniforms: { uCaus, ...o.uniforms }, pars: `${CAUS} ${BUMP} ${o.pars || ''}`, final: seaFin(1) + (o.final || '') });
  const slab = maps('lantai', 0.92, 'cn'), rockT = maps('karang', 0.85, 'cn');

  const floor = floorMat({
    ...slab, color: '#ffffff', roughness: 0.82, envMapIntensity: 0.55, uniforms: { uCaus }, pars: `${CAUS} ${BUMP}
      // Scallop shell in the range -1 to 1. x: shape, y: ribs.
      vec2 shell(vec2 p) { p.y += 0.62; float r = length(p), a = atan(p.x, p.y), e = 1.28 + 0.05 * cos(a * 15.0) - 0.22 * a * a; float s = smoothstep(0.03, -0.03, r - e) * smoothstep(1.05, 0.98, abs(a)); s = max(s, smoothstep(0.03, 0.0, max(abs(p.x) - 0.26, abs(p.y - 0.06) - 0.10))); return vec2(s, (0.5 + 0.5 * cos(a * 15.0)) * (0.55 + 0.45 * smoothstep(0.03, 0.0, abs(fract(r * 3.2) - 0.5) - 0.38))); }`,
    surf: `float g1 = nz(vWp.xz * 0.045).r, g2 = nz(vWp.xz * 0.31).b; float lu = dot(diffuseColor.rgb, vec3(0.33)); float cd = length(vWp - cameraPosition);
      diffuseColor.rgb = mix(vec3(lu), diffuseColor.rgb, 0.45) * mix(vec3(1.35, 1.62, 1.62), vec3(2.05, 1.62, 1.30), smoothstep(0.36, 0.62, g1 * 0.6 + g2 * 0.4)) * (0.80 + 0.45 * g1) * (0.84 + 0.3 * g2);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.16, 0.15), smoothstep(0.55, 0.75, g1 * 0.7 + g2 * 0.4) * 0.45);
      float bed = min(dw, de);
      // Mosaic band of shell pieces along the edge
      float bd = smoothstep(0.40, 0.43, de) * smoothstep(0.74, 0.71, de); vec2 tq = vWp.xz / 0.155, ti = floor(tq), tf = abs(fract(tq) - 0.5); float th = nz(ti * 0.0831 + 0.5 / 256.0).a, gr = smoothstep(0.5, 0.40, max(tf.x, tf.y));
      vec3 tc = th < 0.34 ? vec3(0.80, 0.72, 0.62) : th < 0.62 ? vec3(0.09, 0.42, 0.44) : th < 0.84 ? vec3(0.72, 0.28, 0.24) : vec3(0.42, 0.62, 0.62); tc = mix(tc * (0.35 + 0.65 * gr), vec3(0.42, 0.44, 0.42), smoothstep(10.0, 26.0, cd));
      float wear = smoothstep(0.36, 0.52, nz(vWp.xz * 0.17 + 0.3).b); diffuseColor.rgb = mix(diffuseColor.rgb, tc, bd * wear * 0.85); roughnessFactor = mix(roughnessFactor, 0.35, bd * wear * gr);
      // Shell inlays in some slabs
      vec2 sc = vWp.xz / 2.3 + 0.37, si = floor(sc); vec4 sr = nz(si * 0.137 + 0.5 / 256.0); vec2 sp = rot(floor(sr.a * 8.0) * 0.785) * ((fract(sc) - 0.5) * 2.3 / 0.44);
      if (sr.a > 0.62 && bed > 0.85) { vec2 sh = shell(sp); vec3 pearl = mix(vec3(0.74, 0.70, 0.64), 0.55 + 0.3 * cos(vec3(0.0, 1.6, 3.2) + sh.y * 2.0 + dot(vWp - cameraPosition, vec3(0.6))), 0.35); float on = sh.x * smoothstep(0.85, 1.05, bed) * 0.72; diffuseColor.rgb = mix(diffuseColor.rgb, pearl * (0.55 + 0.45 * sh.y), on); roughnessFactor = mix(roughnessFactor, 0.28, on); }
      // Sand collects at the walls, coral crust grows over the edge
      float sd = smoothstep(0.62, 0.05, dw + (g2 - 0.5) * 0.9); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.36, 0.27) * (0.8 + 0.4 * nz(vWp.xz * 1.9).b), sd * 0.75); normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), sd * 0.7));
      float cr = smoothstep(0.42, 0.06, de + (nz(vWp.xz * 0.42).b - 0.5) * 1.1), cq = nz(vWp.xz * 0.09 + 0.6).r, po = smoothstep(0.30, 0.12, nz(vWp.xz * 1.3).g); vec3 cc = mix(vec3(0.92, 0.16, 0.26), vec3(0.98, 0.36, 0.08), smoothstep(0.42, 0.58, cq));
      diffuseColor.rgb = mix(diffuseColor.rgb, cc * (0.55 + 0.6 * po), cr); totalEmissiveRadiance += cc * cr * (0.05 + po * 0.22);`,
    final: seaFin(0.62)
  });
  const block = sea({ name: 'block', ...rockT, normalScale: new THREE.Vector2(0.55, 0.55), color: '#ffffff', vertexColors: true, roughness: 0.85, surf: 'float g2 = nz(vWp.xz * 0.27 + vWp.y * 0.19).b; diffuseColor.rgb = (vec3(dot(diffuseColor.rgb, vec3(0.33))) * 0.7 + 0.16) * vec3(1.18, 1.02, 0.86) * vColor.rgb * (0.7 + 0.6 * g2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.20, 0.20), smoothstep(0.52, 0.70, g2 + sat(wn.y) * 0.08 - 0.04) * 0.5);' });
  const blockE = block.clone(); // the lower stones cast no shadow
  Object.assign(blockE, { onBeforeCompile: block.onBeforeCompile, customProgramCacheKey: block.customProgramCacheKey, name: 'blockE' });
  const rockM = sea({ name: 'rockM', ...rockT, color: '#ffffff', vertexColors: true, roughness: 0.95, surf: `vec3 cq = vWp * 0.21; float g1 = nz(cq.xz + cq.y).r, g2 = nz(cq.zy * 1.7 + 0.3).b; diffuseColor.rgb = diffuseColor.rgb * mix(vec3(0.52, 0.62, 0.78), vec3(0.95, 0.95, 0.9), sat(wn.y)) * vColor.rgb * (0.7 + 0.6 * g1);
    float cr = smoothstep(0.50, 0.62, nz(cq.xz * 0.8 + cq.y * 0.7).b * 0.55 + g2 * 0.25 + sat(wn.y) * 0.22 - 0.03); vec3 cc = mix(vec3(0.60, 0.10, 0.16), vec3(0.66, 0.24, 0.07), smoothstep(0.44, 0.54, g1)) * (0.6 + 0.8 * smoothstep(0.35, 0.10, nz(vWp.xz * 0.9 + vWp.y * 0.6).g)); diffuseColor.rgb = mix(diffuseColor.rgb, cc, cr * 0.7); totalEmissiveRadiance += cc * cr * 0.05;` });
  // Living coral: the tint is in the vertex color, uv.x is the way to the tip.
  const coral = sea({ name: 'coral', color: '#ffffff', vertexColors: true, roughness: 0.75, ...AU, rim: ['#ffd0c8', 0.35, 2.4], surf: 'float po = smoothstep(0.28, 0.10, nz(vWp.xz * 1.7 + vWp.y * 1.3).g), tp = smoothstep(0.45, 1.0, vAu.x); diffuseColor.rgb = mix(vColor.rgb * (0.62 + 0.5 * po), vec3(1.0, 0.90, 0.80), tp * 0.62); totalEmissiveRadiance += vColor.rgb * (0.07 + tp * 0.30) * uDark.x;' });
  const brain = sea({ name: 'brain', color: '#ffffff', vertexColors: true, roughness: 0.7, rim: ['#ffd0c8', 0.35, 2.4], surf: 'vec3 bq = vWp * 0.62; vec3 bw = abs(wn); float bn = nz(bq.xz).r * bw.y + nz(bq.xy).r * bw.z + nz(bq.zy).r * bw.x; bn /= bw.x + bw.y + bw.z; float gv = 0.5 + 0.5 * sin(bn * 95.0 + nz(bq.xz * 2.0).b * 3.0); normal = normalize((viewMatrix * vec4(bump(wn, gv, 0.035), 0.0)).xyz); diffuseColor.rgb = mix(vColor.rgb * 0.28, vColor.rgb * 1.05, smoothstep(0.12, 0.6, gv)); totalEmissiveRadiance += vColor.rgb * smoothstep(0.35, 0.0, gv) * 0.16;' });
  const fanM = sea({ name: 'fanM', color: '#ffffff', vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, ...AU, rim: null, vert: 'vAu = uv; transformed += normal * sin(uT * 0.9 + wp0.x * 0.7 + wp0.z) * 0.10 * uv.y * uv.y;',
    surf: `vec2 q = vec2((vAu.x - 0.5) * 2.0, vAu.y); float r = length(q), a = atan(q.x, q.y + 0.02), rn = nz(vec2(a * 0.32 + vColor.r, 0.3)).b; if (r > 0.80 + (rn - 0.5) * 0.7) discard;
      float n = 4.0; float v1 = abs(fract(a * 1.9 + (nz(q * 0.25).r - 0.5) * 0.8) - 0.5) * r, v2 = abs(fract(a * 5.0 + (nz(q * 0.4 + 0.3).r - 0.5) * 1.6) - 0.5) * r; float vein = max(smoothstep(0.075, 0.03, v1) , smoothstep(0.05, 0.02, v2) * smoothstep(0.18, 0.4, r)); float net = nz(q * 0.72 + vColor.gb * 0.3).g;
      float fd = smoothstep(16.0, 34.0, length(vWp - cameraPosition)); if (vein < 0.3 && net < mix(0.40, 0.12, fd)) discard; diffuseColor.rgb = vColor.rgb * mix(0.6, 1.1, vein); totalEmissiveRadiance += vColor.rgb * (0.10 + 0.16 * r) * uDark.x;` });
  const anemM = sea({ name: 'anemM', color: '#ffffff', vertexColors: true, roughness: 0.5, ...AU, vert: 'vAu = uv; float aw = uv.x * uv.x; transformed.x += sin(uT * 1.7 + wp0.x * 3.0 + wp0.z * 2.0) * 0.09 * aw; transformed.z += cos(uT * 1.4 + wp0.z * 3.0) * 0.09 * aw;', rim: ['#ffb0c8', 0.5, 2.2], surf: 'float tp = smoothstep(0.62, 1.0, vAu.x); diffuseColor.rgb = vColor.rgb * (0.35 + 0.75 * vAu.x); totalEmissiveRadiance += (vColor.rgb * (0.10 + 0.30 * vAu.x) + mix(vColor.rgb, vec3(1.0, 0.95, 0.7), 0.6) * tp * (1.3 + 0.5 * sin(uT * 2.6 + vWp.x * 2.0 + vWp.z * 2.0))) * uDark.x;' });
  const wood = sea({ name: 'wood', ...maps('kayu', 1.1, 'c'), color: '#ffffff', vertexColors: true, roughness: 0.92, surf: 'float g1 = nz(vWp.xz * 0.13 + vWp.y * 0.17).r, g2 = nz(vWp.xy * 0.4 + vWp.z * 0.2).b; float nr = mix(4.2, 1.0, smoothstep(14.0, 38.0, length(vWp - cameraPosition))); diffuseColor.rgb = nr * diffuseColor.rgb * vColor.rgb * vec3(2.6, 2.0, 1.55) * (0.55 + 0.7 * g2) + vec3(0.17, 0.10, 0.058) * (0.5 + 0.8 * g2) * vColor.rgb; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.24, 0.20), smoothstep(0.56, 0.72, g1 + sat(wn.y) * 0.10) * 0.45);' });
  const clay = sea({ name: 'clay', color: '#c4623a', vertexColors: true, roughness: 0.7, surf: 'float g2 = nz(vWp.xz * 0.4 + vWp.y * 0.35).b; diffuseColor.rgb *= vColor.rgb * (0.7 + 0.6 * g2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.42, 0.34), smoothstep(0.56, 0.7, g2) * 0.7);' });
  const gold = sea({ name: 'gold', color: '#ffc45a', metalness: 0.95, roughness: 0.28, emissive: '#ff9a20', emissiveIntensity: 0.35, vertexColors: true });
  const iron = sea({ name: 'iron', color: '#6a5648', metalness: 0.45, roughness: 0.75, vertexColors: true, surf: 'float g2 = nz(vWp.xz * 0.5 + vWp.y * 0.4).b; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.17, 0.07), smoothstep(0.42, 0.62, g2) * 0.8); metalnessFactor *= 1.0 - smoothstep(0.42, 0.62, g2);' });
  const sandM = sea({ name: 'sandM', color: '#ffffff', roughness: 1, rim: null, surf: `float g1 = nz(vWp.xz * 0.021).r, g2 = nz(vWp.xz * 0.17).b; float rp = sin((vWp.x * 0.5 + vWp.z * 0.9 + nz(vWp.xz * 0.05).r * 9.0) * 2.6); normal = normalize((viewMatrix * vec4(bump(wn, rp, 0.05), 0.0)).xyz);
    diffuseColor.rgb = mix(vec3(0.17, 0.18, 0.16), vec3(0.06, 0.08, 0.11), smoothstep(0.86, 0.68, wn.y + (g2 - 0.5) * 0.2)) * (0.7 + 0.6 * g1); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.06, 0.09), smoothstep(0.60, 0.72, g2 * 0.7 + g1 * 0.4) * 0.6);` });
  const kelpM = sea({ name: 'kelpM', color: '#ffffff', roughness: 0.6, side: THREE.DoubleSide, ...AU, rim: null, vert: 'vAu = uv; float kh = position.y; transformed.x += (sin(uT * 0.8 + wp0.x * 0.4 + wp0.z * 0.3 + kh * 4.0) * 0.55 + 0.35) * kh * kh; transformed.z += cos(uT * 0.65 + wp0.x * 0.3 + kh * 5.0) * 0.4 * kh * kh;', surf: 'diffuseColor.rgb = mix(vec3(0.05, 0.13, 0.07), vec3(0.34, 0.40, 0.09), sat(vAu.y * 0.9 + vAu.x * 0.3)); totalEmissiveRadiance += vec3(0.10, 0.20, 0.05) * vAu.y * 0.9 * uDark.x;' });

  // ---------- Coral and reef shapes ----------
  const PINK = ['#ff4a68', '#ff6a50', '#ff7a2c', '#ff9a34', '#f03a60', '#ff5c7a', '#ff6040'], WARM = ['#ff5a78', '#ff7a50', '#ff9a3c'];
  const zeroUV = (g) => { g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };
  // Merge shapes into one geometry, and keep uv.
  const join = (list) => { const n = list.reduce((s, [g]) => s + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0; for (const [g0, m] of list) { const g = m ? g0.clone().applyMatrix4(m) : g0; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); return g; };
  const staghorn = (levels, seg, rad, stems = 3) => {
    const parts = [];
    const grow = (p, d, len, r, l, u0) => {
      const bend = V(rand() - 0.5, 0.35, rand() - 0.5).multiplyScalar(len * 0.5), m = p.clone().addScaledVector(d, len * 0.5).add(bend.clone().multiplyScalar(0.25)), q = p.clone().addScaledVector(d, len).add(bend), last = l === 0, u1 = u0 + (1 - u0) * (last ? 1 : 0.45);
      const g = geo.tube([p.toArray(), m.toArray(), q.toArray()], (t) => r * (1 - t * (last ? 0.45 : 0.25)), seg, rad), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + (u1 - u0) * uv.getX(i)); parts.push([g]);
      if (last) return;
      const n = 2 + (rand() < 0.45 ? 1 : 0), a0 = rand() * TAU; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, e = V(Math.cos(a) * 0.85, 0.75 + rand() * 0.5, Math.sin(a) * 0.85).addScaledVector(d, 0.7).normalize(); grow(q, e, len * (0.7 + rand() * 0.2), r * 0.74, l - 1, u1); }
    };
    for (let i = 0; i < stems; i++) { const a = (i / stems) * TAU + rand(); grow(V(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08), V(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6).normalize(), 0.34, stems > 3 ? 0.062 : 0.085, levels, 0); }
    return join(parts);
  };
  const horns = [0, 1, 2].map(() => staghorn(2, 2, 5)), hornsLo = [0, 1].map(() => staghorn(2, 1, 3)), tufts = [0, 1, 2].map(() => staghorn(1, 2, 4, 4));
  const pipeShape = (h, r, seg) => { const g = geo.lathe([[r * 0.7, 0], [r, h * 0.94], [r * 0.9, h], [r * 0.68, h * 0.97], [r * 0.6, h * 0.6]], seg, 1.15), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const q = Math.hypot(p.getX(i), p.getZ(i)); uv.setXY(i, p.getY(i) > h * 0.9 ? 0.85 : q < r * 0.66 ? 0 : p.getY(i) / h * 0.4, 0); } return g; };
  const [tubes, tubesLo] = [[5, 7], [5, 4]].map(([n, seg]) => [0, 1].map(() => join(Array.from({ length: n }, (_, i) => { const a = i * 2.4, d = i ? 0.14 + i * 0.028 : 0; return [pipeShape(0.35 + rand() * 0.55, 0.095 + rand() * 0.05, seg), geo.matrix([Math.cos(a) * d, 0, Math.sin(a) * d], [Math.sin(a) * d * 1.3, 0, -Math.cos(a) * d * 1.3])]; }))));
  let lo = false; // the background uses lighter shapes
  const plate = zeroUV((() => { const g = geo.lathe([[0.07, 0], [0.12, 0.2], [0.98, 0.35], [1, 0.4], [0.5, 0.38], [0, 0.33]], 16, 0.8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), w = 1 + (Math.sin(a * 5) * 0.08 + Math.sin(a * 9 + 1) * 0.05) * r; p.setXYZ(i, x * w, p.getY(i) + Math.sin(a * 7) * 0.035 * r * r, z * w); } return geo.flat(g, 0.8); })());
  const dome = (() => { const g = new THREE.SphereGeometry(1, 16, 7, 0, TAU, 0, 1.75).toNonIndexed(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 + 0.07 * Math.sin(x * 4 + 1) * Math.sin(z * 5); p.setXYZ(i, x * k, p.getY(i) * 0.78 * k, z * k); } return geo.flat(g, 1.4); })();
  const fan = (() => { const g = new THREE.PlaneGeometry(2, 1, 8, 5).toNonIndexed(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setXYZ(i, x * 0.95, p.getY(i) + 0.5, x * x * 0.22); } g.computeVertexNormals(); return g; })();
  const anem = (n, seg, rad, r0, w) => join(Array.from({ length: n }, (_, i) => { const a = i * 2.4, r = r0 * Math.sqrt(i + 0.6), l = 0.5 + rand() * 0.22, o = r * 1.6; return [geo.tube([[Math.cos(a) * r, 0.1, Math.sin(a) * r], [Math.cos(a) * (r + o * 0.25), 0.1 + l * 0.5, Math.sin(a) * (r + o * 0.25)], [Math.cos(a) * (r + o), 0.1 + l * (1 - r * 0.7), Math.sin(a) * (r + o)]], (t) => w * (1.15 - t * 0.35), seg, rad)]; })), anemone = anem(34, 3, 5, 0.055, 0.036), anemLo = anem(15, 2, 3, 0.082, 0.05);
  const anemFoot = zeroUV(geo.lathe([[0.3, 0], [0.36, 0.05], [0.3, 0.22], [0.36, 0.3], [0.1, 0.32], [0, 0.3]], 14, 0.8));
  const star = (() => { const o = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, r = i % 2 ? 0.075 : 0.22; o.push([Math.cos(a) * r, Math.sin(a) * r]); } const g = geo.extrude(o, 0.03, 0.025); g.rotateX(-Math.PI / 2); return zeroUV(g); })();
  const shellG = (() => { const pos = [], n = 11; for (let i = 0; i < n; i++) { const at = (j, r, y) => { const a = -1.15 + (2.3 * j) / n; return [Math.sin(a) * r, y + (j % 2 ? 0.03 : 0) * r * 3, Math.cos(a) * r]; }; const A = [0, 0, 0], B = at(i, 0.13, 0.07), C = at(i + 1, 0.13, 0.07), D = at(i, 0.24, 0.015), E = at(i + 1, 0.24, 0.015); pos.push(...A, ...B, ...C, ...B, ...D, ...E, ...B, ...E, ...C); } return zeroUV(geo.flat(geo.fromTris(pos), 0.5)); })();
  // Coral on a spot. kind: 0 horn, 1 tubes, 2 brain, 3 plate, 4 fan, 5 anemone
  const reef = (b, kind, p, s, tint = pick(PINK), turn = rand() * TAU) => {
    if (kind === 0) b.add(pick(lo ? hornsLo : horns), coral, p, turn, s, tint); else if (kind === 1) b.add(pick(lo ? tubesLo : tubes), coral, p, [(rand() - 0.5) * 0.2, turn, (rand() - 0.5) * 0.2], s, tint);
    else if (kind === 2) b.add(dome, brain, [p[0], p[1] - s * 0.12, p[2]], turn, s * 0.55, tint); else if (kind === 3) { b.add(plate, coral, p, turn, s * 0.75, tint); b.add(plate, coral, [p[0] + s * 0.2, p[1] + s * 0.24, p[2] - s * 0.12], turn + 2, s * 0.5, tint); }
    else if (kind === 4) b.add(fan, fanM, p, turn, [s, s * 1.25, s], tint); else { b.add(anemLo, anemM, p, turn, s, tint); b.add(anemFoot, coral, p, turn, s, '#a04a68'); }
  };
  // Pillar of coral rock that stands in the trench
  const crag = (() => {
    const list = [];
    for (let q = 0; q < 4; q++) {
      const g = new THREE.CylinderGeometry(1, 1, 1, 15, 12).toNonIndexed(), p = g.attributes.position, f = [rand() * 6, rand() * 6, rand() * 6];
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5, a = Math.atan2(p.getZ(i), p.getX(i)), r0 = Math.hypot(p.getX(i), p.getZ(i)), r = r0 * (1 + 0.75 * (1 - y) ** 1.6 - 0.24 * sm(0.93, 1, y)) * (1 + 0.16 * Math.sin(a * 3 + f[0] + y * 3) + 0.12 * Math.sin(a * 5 - y * 9 + f[1]) + 0.035 * Math.sin(y * 34 + f[2])); p.setXYZ(i, Math.cos(a) * r, y + (r0 < 0.5 ? 0.012 : 0) + Math.sin(a * 2 + f[1]) * 0.012 * r0, Math.sin(a) * r); }
      list.push(geo.boxUV(geo.flat(g, 0.75)));
    }
    return list;
  })();
  // Shapes that get a large scale need their texture size again.
  const sized = (g, s) => geo.boxUV(g.clone().applyMatrix4(geo.matrix([0, 0, 0], 0, s)));
  const FLOORY = -15;
  // Reef island: rock pillar with a garden on top
  const island = (b, x, y, z, r, n = 6, o = {}) => {
    b.add(sized(pick(crag), [r, y - FLOORY, r]), rockM, [x, FLOORY, z], rand() * TAU, 1, pick(['#ffffff', '#dfe6ee', '#cfd6e2']));
    for (let i = 0; i < 4; i++) { const a = rand() * TAU; b.add(geo.rock(i + 3, 0.5, { detail: 1 }), rockM, [x + Math.cos(a) * r * 0.75, y - 0.1 - rand() * 0.4, z + Math.sin(a) * r * 0.75], a, r * (0.35 + rand() * 0.35)); }
    for (let i = 0; i < n; i++) { const a = i * 2.4 + rand(), d = r * 0.82 * Math.sqrt((i + 0.4) / n), kind = o.kinds ? pick(o.kinds) : pick([0, 0, 1, 2, 2, 3, 4, 5]); reef(b, kind, [x + Math.cos(a) * d, y - 0.06, z + Math.sin(a) * d], (o.size || 1) * (0.75 + rand() * 0.6) * (kind === 4 ? 1.3 : 1), undefined, kind === 4 ? (rand() - 0.5) * 1.2 : undefined); }
    for (let i = 0; i < n * 0.7; i++) { const a = rand() * TAU, h = 0.25 + rand() * 0.45, q = r * (1.0 + 0.75 * h ** 1.6 * 0.4); reef(b, pick([1, 2, 3, 3]), [x + Math.cos(a) * q, y - h * 6, z + Math.sin(a) * q], 0.6 + rand() * 0.6); }
  };
  const amphora = join([[zeroUV(geo.lathe([[0, 0], [0.1, 0.01], [0.13, 0.08], [0.3, 0.42], [0.36, 0.66], [0.3, 0.86], [0.13, 1.0], [0.11, 1.16], [0.19, 1.24], [0.19, 1.3], [0.12, 1.3], [0.08, 1.1]], 16, 0.7))], ...[-1, 1].map((q) => [zeroUV(geo.tube([[q * 0.1, 1.16, 0], [q * 0.3, 1.18, 0], [q * 0.36, 0.98, 0], [q * 0.28, 0.82, 0]], 0.035, 8, 5))])]);
  const urn = (b, p, s = 1, rot = rand() * TAU) => { b.add(amphora, clay, p, rot, s, pick(['#ffffff', '#e8c8b0', '#ffd8b8'])); };

  // ---------- Course style ----------
  const area = (p) => Math.abs(p.reduce((s, a, j) => { const q = p[(j + 1) % p.length]; return s + a[0] * q[1] - q[0] * a[1]; }, 0)) / 2;
  const PALE = ['#ffffff', '#efe9dc', '#dfe4d8', '#f4eee6', '#cfd8d2'];
  // Stack of round stones from the trench up to y. r: radius
  const pier = (b, x, y, z, r) => { const n = 5, h = 1.25, g = drumG; for (let i = 0; i < n; i++) b.add(g, blockE, [x + (rand() - 0.5) * 0.06, y - (i + 1) * h, z + (rand() - 0.5) * 0.06], rand() * TAU, [r * (1 + i * 0.03), h, r * (1 + i * 0.03)], pick(['#9fb0b8', '#aebcc0', '#8fa2ac'])); b.add(g, blockE, [x, FLOORY, z], 0, [r * 1.18, y - n * h - FLOORY, r * 1.18], '#8fa2ac'); };
  const drumG = geo.lathe([[0.86, 0], [1, 0.06], [1, 0.94], [0.86, 1]], 14, 0.5);
  const vents = [], flows = [];
  const flowU = () => ({ uPh: { value: 0 }, uK: { value: 1 }, uS: { value: 1 } });

  // Small bubbles and plankton lines that run with a current. geo is in the local frame: x along, z across.
  const drift = (n, L, W, H, U, swirl = 0) => {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; for (const key of ['position', 'uv', 'normal']) g.setAttribute(key, q.attributes[key]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => rand()), 4)); g.instanceCount = n;
    const place = swirl ? `float rr = mix(${W.toFixed(2)}, ${L.toFixed(2)}, seed.y), an = seed.x * 6.2832 + ph / rr; vec3 c = vec3(cos(an) * rr, 0.1 + seed.z * ${H.toFixed(2)}, sin(an) * rr), dr = vec3(-sin(an), 0.0, cos(an)); float ed = 1.0;`
      : `float u = fract(seed.x + ph / ${L.toFixed(2)}); vec3 c = vec3(u * ${L.toFixed(2)}, 0.1 + seed.z * ${H.toFixed(2)}, (seed.y - 0.5) * ${W.toFixed(2)} + sin(u * 9.0 + seed.z * 30.0) * 0.08), dr = vec3(1.0, 0.0, 0.0); float ed = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.86, u);`;
    const m = new THREE.Mesh(g, fxMat({ add: true, uniforms: U, vpars: 'attribute vec4 seed; uniform float uPh, uK, uS; varying vec2 vQ;', pars: 'varying vec2 vQ;',
      vert: `float ph = uPh * (0.7 + seed.w * 0.6); ${place} float line = step(0.42, fract(seed.w * 7.3)); c.y += sin(uT * 3.0 + seed.x * 50.0) * 0.05; vec3 wc = (M * vec4(c, 1.0)).xyz, wd = normalize(mat3(M) * dr), sd = normalize(cross(wd, wc - cameraPosition));
        vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); float s = 0.06 + seed.w * 0.11;
        p = line > 0.5 ? wc + wd * position.x * (0.5 + seed.z * 0.7) + sd * position.y * 0.05 : wc + (rt * position.x + up * position.y) * s * 1.5; vQ = vec2(line, ed * uK); M = mat4(1.0);`,
      frag: `float r = length(vUv - 0.5) * 2.0; float bb = smoothstep(1.0, 0.88, r) * (0.12 + 0.88 * smoothstep(0.55, 0.95, r)) + smoothstep(0.3, 0.0, length(vUv - vec2(0.33, 0.67))); float ln = sat(1.0 - abs(vUv.y - 0.5) * 2.0) * smoothstep(0.0, 0.8, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
        alpha = mix(bb, ln, vQ.x) * vQ.y * smoothstep(1.5, 4.0, length(vWp - cameraPosition)); col = mix(vec3(0.75, 1.25, 1.3), vec3(0.45, 1.5, 1.4), vQ.x); if (alpha < 0.004) discard;` }));
    m.frustumCulled = false; m.renderOrder = 944;
    return m;
  };
  const bubbleMat = (U = {}) => fxMat({ side: THREE.FrontSide, uniforms: U, vpars: 'varying float vF;', pars: `varying float vF; ${U.uA ? 'uniform float uA;' : 'const float uA = 1.0;'}`,
    vert: 'p *= 1.0 + 0.035 * sin(uT * 3.2 + position.y * 5.0 + wp0.x) + 0.03 * sin(uT * 2.3 + position.x * 6.0);',
    frag: `float nv = abs(dot(normalize(vN), V)), fr = pow(1.0 - nv, 2.4); vec3 ir = 0.6 + 0.4 * cos(vec3(0.0, 2.1, 4.2) + fr * 7.0 + nz(vN.xy * 0.2 + uT * 0.03).r * 5.0); vec3 rf = reflect(-V, normalize(vN));
      float sp = pow(sat(dot(rf, normalize(vec3(-0.35, 0.8, -0.5)))), 60.0) * 3.0 + pow(sat(dot(rf, normalize(vec3(0.5, -0.6, -0.4)))), 14.0) * 0.35; col = mix(vec3(0.25, 0.85, 0.95), ir * vec3(0.9, 1.3, 1.35), 0.55) * (0.45 + fr * 1.3) + sp; alpha = sat(0.10 + fr * 0.85 + sp) * uA;` });
  const bigBall = new THREE.SphereGeometry(1, 32, 20);

  const style = {
    floor: () => floor, side: blockE, sideDepth: 1.05,
    colors: { cup: '#fff0a8', flag: '#ff4a62', portal: ['#7ff6ff', '#ff8ac0'], coin: '#ffd03c', danger: '#ff4a62' },
    // Harbor blocks along the edge. Coral grows on a lower ledge.
    edge(b, e) {
      const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], dz = e.b[2] - e.a[2], len = Math.hypot(dx, dz), ang = -Math.atan2(dz, dx), tilt = Math.atan2(dy, len);
      if (len < 0.12) return;
      const n = Math.max(1, Math.round(len / 0.62)), at = (t, o, y) => [e.a[0] + dx * t + e.nx * o, e.a[1] + dy * t + y, e.a[2] + dz * t + e.nz * o];
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; b.add(geo.box(len / n - 0.025, 0.3, 0.34, 0.05), blockE, at(t, 0.05 + rand() * 0.05, -0.335 - rand() * 0.02), [0, ang + (rand() - 0.5) * 0.04, tilt], 1, pick(PALE)); }
      const m = Math.max(1, Math.round(len / 0.85)); for (let i = 0; i < m; i++) { const t = (i + 0.5) / m; b.add(geo.box(len / m - 0.03, 0.42, 0.6, 0.07), blockE, at(t, 0.12 + rand() * 0.08, -0.8), [0, ang + (rand() - 0.5) * 0.05, tilt], 1, pick(['#b9c4c4', '#a9b6ba', '#c8cec8'])); }
      const q = Math.max(1, Math.round(len / 0.62)); for (let i = 0; i < q; i++) { if (rand() < 0.22) continue; const t = (i + rand()) / q, k = rand(), p = at(t, 0.38 + rand() * 0.12, -0.42), s = e.open ? 0.62 : 0.9;
        if (k < 0.50) b.add(pick(tufts), coral, p, rand() * TAU, s * (0.75 + rand() * 0.3), pick(PINK)); else if (k < 0.70) b.add(dome, brain, [p[0], p[1] - 0.05, p[2]], rand() * TAU, s * (0.18 + rand() * 0.14), pick(PINK)); else if (k < 0.9) b.add(pick(tubes), coral, p, rand() * TAU, s * (0.42 + rand() * 0.22), pick(PINK)); else reef(b, 5, p, s * 0.55, pick(WARM)); }
    },
    under(b, f, i, off, mover) {
      if (mover) return;
      const c = f.poly.reduce((a, p) => [a[0] + p[0] / f.poly.length, a[1] + p[1] / f.poly.length], [0, 0]), y = f.y + f.sx * (c[0] - f.ox) + f.sz * (c[1] - f.oz), A = area(f.poly);
      if (A < 2.2 && f.rail !== false) { if (i % 4 === 0) pier(b, c[0], y - 0.8, c[1], 0.85); return; }
      b.add(geo.underside(f.poly.map((p) => [c[0] + (p[0] - c[0]) * 1.03, c[1] + (p[1] - c[1]) * 1.03]), A > 9 ? 3.4 + Math.sqrt(A) * 0.3 : 2.2, i + 4, { rows: 5 }), rockM, [0, y - 1, 0]);
      const n = Math.max(1, Math.round(A / 11)); for (let j = 0; j < n; j++) { pier(b, c[0] + (j - (n - 1) / 2) * 1.9, y - 2, c[1] + (rand() - 0.5) * 2, 0.75 + rand() * 0.25); }
    },
    // Low wall of worn stones
    rail(b, s, len, ang, m, tilt) {
      if (len < 0.1) return;
      const n = Math.max(1, Math.round(len / 0.5)), at = (t, y) => [s.ax + (s.bx - s.ax) * t, s.ya + (s.yb - s.ya) * t + y, s.az + (s.bz - s.az) * t];
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, h = 0.27 + rand() * 0.1; b.add(geo.box(len / n - 0.012, h, 0.25, 0.055), block, at(t, -0.03), [0, ang + (rand() - 0.5) * 0.08, tilt + (rand() - 0.5) * 0.05], 1, pick(PALE)); const k = rand(); if (k < 0.16) b.add(star, coral, at(t, h - 0.02), rand() * TAU, 0.75, pick(WARM)); else if (k < 0.3) b.add(shellG, coral, at(t, h - 0.03), rand() * TAU, 0.8, '#ffe2d0'); }
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az];
      if (kind === 'anemon') { b.add(anemone, anemM, [p[0], p[1] + 0.06, p[2]], 0, [1.12, 1.25, 1.12], '#ff5c8a'); b.add(anemFoot, coral, p, 0, 1.18, '#ff8a4a'); return null; }
      if (kind === 'amfora') { b.add(amphora, clay, [p[0], p[1] - 0.02, p[2]], rand() * 3, 1.12); for (let i = 0; i < 5; i++) { const a = i * 1.26 + rand(); b.add(geo.rock(i + 2, 0.15, { detail: 0, cuts: 7 }), rockM, [p[0] + Math.cos(a) * 0.3, p[1] + 0.03, p[2] + Math.sin(a) * 0.3], a); } return null; }
      return null;
    },
    // Piece of a ship side: planks on two ribs
    wall(kind, s, len) {
      if (kind !== 'kapal') return null;
      const g = new THREE.Group(), b = new geo.Batch();
      for (let j = 0; j < 4; j++) { const w = len * (0.86 + rand() * 0.2) + 0.25; b.add(geo.box(w, 0.25, 0.11, 0.025), wood, [(rand() - 0.5) * 0.2, j * 0.25 - 0.02, -0.1 - j * 0.015], [0, 0, (rand() - 0.5) * 0.03], 1, pick(['#ffffff', '#d8c8b8', '#b8a898'])); }
      for (const x of [-0.42, 0, 0.42]) b.add(geo.tube([[x * len, -0.1, 0.06], [x * len, 0.6, 0.05], [x * len, 1.15, -0.06], [x * len, 1.6 + x * 0.5, -0.32]], (t) => (t > 0.99 ? 0.01 : 0.12 * (1 - t * 0.35)), 8, 5), wood, [0, 0, 0], 0, 1, '#c8b09a');
      reef(b, 0, [len * 0.38, 0.9, 0.05], 0.5, '#ff7a50'); reef(b, 2, [-len * 0.3, 0.98, 0], 0.4, '#ffb04a');
      b.build(g); return g;
    },
    mover: (m) => (m.kind === 'lengan' ? laneArm(m) : null),
    field(f) {
      const g = new THREE.Group(), U = flowU();
      if (f.kind === 'pusar') {
        // Whirlpool: a flat ring on the floor and a funnel in the gap
        const pr = [[5.55, 0.035], [2.95, 0.035], [2.8, -0.15], [2.45, -0.55], [2.05, -1.3], [1.75, -2.6], [1.6, -4.4]], pos = [], uv = [], N = 72;
        for (let i = 0; i < pr.length - 1; i++) for (let j = 0; j < N; j++) for (const [q, w] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { const a = (w / N) * TAU; pos.push(Math.cos(a) * pr[q][0], pr[q][1], Math.sin(a) * pr[q][0]); uv.push(pr[q][0], pr[q][1]); }
        const m = new THREE.Mesh(geo.fromTris(pos, uv), fxMat({ uniforms: U, pars: 'uniform float uPh, uK;', frag: `float r = vUv.x, a = atan(vWp.z - ${f.shape.z.toFixed(2)}, vWp.x - ${f.shape.x.toFixed(2)}), dp = sat(-vUv.y * 0.3), sw = a - uPh / 4.4 * (1.0 + dp); float an = sw / 6.2832;
          float s1 = nz(vec2(an * 3.0 + r * 0.05 + vUv.y * 0.12, r * 0.42 + vUv.y * 0.25)).r, s2 = nz(vec2(an * 6.0 - r * 0.04, r * 0.8 + vUv.y * 0.5)).b; float fo = smoothstep(0.50, 0.74, s1 * 0.6 + s2 * 0.5);
          float on = step(2.9, r), ch = abs(fract(an * 9.0 - abs(r - 4.2) * 0.13) - 0.5); float ar = smoothstep(0.11, 0.06, ch) * smoothstep(0.80, 0.6, abs(r - 4.2)) * on;
          vec3 lo = mix(vec3(0.0, 0.16, 0.30), vec3(0.0, 0.42, 0.50), on); col = mix(lo, vec3(0.20, 1.45, 1.30), max(fo, ar)); alpha = mix(0.80 + fo * 0.20, smoothstep(5.55, 5.2, r) * (0.34 + fo * 0.40 + ar * 0.55), on) * uK * (1.0 - dp * 0.45);` }));
        m.renderOrder = 907; g.add(m, drift(150, 5.4, 1.5, 0.7, U, 1)); g.position.set(f.shape.x, 0, f.shape.z);
        flows.push({ f, U, swirl: 1 }); return g;
      }
      const dx = f.b[0] - f.a[0], dz = f.b[1] - f.a[1], dy = (f.b[2] || 0) - (f.a[2] || 0), L = Math.hypot(dx, dz), W = f.w;
      const pg = new THREE.PlaneGeometry(L, W).rotateX(-Math.PI / 2).translate(L / 2, 0.035, 0);
      const m = new THREE.Mesh(pg, fxMat({ uniforms: U, pars: 'uniform float uPh, uK, uS;', frag: `float x = vUv.x * ${L.toFixed(2)}, y = (vUv.y - 0.5) * ${W.toFixed(2)}; float n = nz(vec2((x - uPh) * 0.075, y * 0.36 + sin(x * 0.7) * 0.03)).r, n2 = nz(vec2((x - uPh * 1.25) * 0.11, y * 0.7 + 0.4)).b; float st = smoothstep(0.52, 0.74, n * 0.6 + n2 * 0.48);
        float c = fract((x - uPh * 0.8 + abs(y) * 0.75 * uS) / 1.55); float ch = smoothstep(0.0, 0.05, c) * smoothstep(0.26, 0.20, c) * smoothstep(${(W * 0.36).toFixed(2)}, ${(W * 0.24).toFixed(2)}, abs(y)); float ed = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x) * smoothstep(0.0, 0.10, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
        col = mix(vec3(0.0, 0.42, 0.50), vec3(0.20, 1.45, 1.30), max(st * 0.7, ch)); alpha = sat(0.36 + st * 0.30 + ch * 0.60) * ed * uK;` }));
      m.renderOrder = 905;
      g.position.set(f.a[0], f.a[2] || 0, f.a[1]); g.rotation.set(0, -Math.atan2(dz, dx), Math.atan2(dy, L), 'YZX'); g.add(m, drift(70, L, W * 0.9, 0.75, U));
      flows.push({ f, U }); return g;
    },
    // Bubble vent. The bubble grows on the vent, and an empty bubble shows the way.
    carry(c) {
      const out = new THREE.Group(), b = new geo.Batch(), [x, z] = c.at, y = c.y, S = c.r * 1.02;
      b.add(geo.lathe([[0.62, 0], [0.7, 0.05], [0.86, 0.05], [0.92, 0]], 24, 0.4), gold, [x, y + 0.005, z]);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; b.add(shellG, coral, [x + Math.cos(a) * 0.98, y + 0.02, z + Math.sin(a) * 0.98], [0, Math.PI / 2 - a, 0], 0.95, i % 2 ? '#ffd8c4' : '#ff9a86'); }
      b.build(out);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(0.68, 28).rotateX(-Math.PI / 2), fxMat({ frag: 'vec2 q = (vUv - 0.5) * 2.0; float r = length(q), n = nz(q * 0.22 + uT * 0.03).g, w = fract(r * 1.6 - uT * 0.55); col = mix(vec3(0.05, 0.45, 0.60), vec3(0.9, 1.9, 1.7), pow(sat(1.0 - r), 1.5) + smoothstep(0.12, 0.0, abs(w - 0.5)) * 0.4 + n * 0.3); alpha = smoothstep(1.0, 0.9, r) * 0.85;' })); pool.position.set(x, y + 0.045, z); pool.renderOrder = 906;
      const main = new THREE.Mesh(bigBall, bubbleMat()), uA = { value: 0 }, ghost = new THREE.Mesh(bigBall, bubbleMat({ uA })); main.renderOrder = ghost.renderOrder = 955; main.position.set(x, y + S * 0.92, z);
      const n = 22, dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 2), fxMat({ side: THREE.FrontSide, vpars: 'varying float vI;', pars: 'varying float vI;', vert: 'vI = float(gl_InstanceID); p *= 0.75 + 0.7 * pow(0.5 + 0.5 * sin(uT * 4.0 - vI * 0.55), 3.0);', frag: 'float fr = pow(1.0 - abs(dot(normalize(vN), V)), 1.6); float w = pow(0.5 + 0.5 * sin(uT * 4.0 - vI * 0.55), 3.0); col = vec3(0.6, 1.5, 1.6) * (0.4 + fr + w); alpha = (0.25 + 0.6 * fr + 0.3 * w) * smoothstep(3.0, 6.0, length(vWp - cameraPosition));' }), n);
      const curve = new THREE.CatmullRomCurve3(c.path.map((p) => V(...p))); for (let i = 0; i < n; i++) dots.setMatrixAt(i, new THREE.Matrix4().setPosition(curve.getPointAt(0.12 + (i / (n - 1)) * 0.86).add(V(0, 0.25, 0)))); dots.frustumCulled = false; dots.renderOrder = 941;
      const jet = fx.particles({ n: 34, size: 0.13, box: [0.9, 2.6, 0.9], center: [x, y + 1.3, z], vel: [0, 1.5, 0], wander: 0.12, color: '#bff6ff', bright: 0.9, shape: 'bubble', seed: 4 });
      out.add(pool, main, ghost, dots, jet); vents.push({ c, main, ghost, uA, S, curve, ride: null });
      return out;
    }
  };

  // ---------- Octopus ----------
  // Skin: warm red with cream spots. Waves of color run over it. uv.x runs along an arm, uv.y goes around it (0: suckers). uv.y above 1.5: sucker.
  const uMood = { value: 0 }, uHide = { value: 0 };
  const skin = sea({ name: 'skin', color: '#ffffff', roughness: 0.48, envMapIntensity: 0.45, rim: ['#7fdcff', 0.5, 2.6], uniforms: { uMood, uHide }, ...AU, pars: 'varying vec2 vAu; varying vec3 vSk; uniform float uMood, uHide;', final: 'outgoingLight = mix(outgoingLight, vec3(0.004, 0.030, 0.060), uHide);', vpars: 'varying vec2 vAu; varying vec3 vSk; attribute vec3 sk;',
    vert: 'vAu = uv; vSk = sk; transformed += normal * sin(uT * 1.3 + sk.z) * sk.y; transformed.y += sin(uT * 1.1 - uv.x * 7.0 + sk.z) * sk.x * uv.x;',
    surf: `float isA = step(0.001, vSk.x + step(1.4, vAu.y)); vec3 q = vWp * mix(0.075, 0.16, isA); vec3 bw = abs(wn); bw /= bw.x + bw.y + bw.z; float n1 = nz(q.xz).r * bw.y + nz(q.xy).r * bw.z + nz(q.zy).r * bw.x, n2 = nz(q.xz * 3.1).b * bw.y + nz(q.xy * 3.1).b * bw.z + nz(q.zy * 3.1).b * bw.x, ce = nz(q.xz * 1.9).g * bw.y + nz(q.xy * 1.9).g * bw.z + nz(q.zy * 1.9).g * bw.x;
      float und = step(vAu.y, 1.4) * step(0.0, vSk.x - 0.0001) * smoothstep(0.15, 0.08, min(vAu.y, 1.0 - vAu.y)), cup = step(1.5, vAu.y); float wv = 0.5 + 0.5 * sin(vWp.y * 0.75 + vWp.x * 0.35 + n1 * 11.0 - uT * 2.3); wv = smoothstep(0.35, 0.95, wv);
      vec3 base = mix(vec3(0.42, 0.022, 0.016), vec3(0.82, 0.10, 0.018), smoothstep(0.34, 0.64, n1 * 0.55 + n2 * 0.5)); base = mix(base, vec3(1.0, 0.30, 0.03), wv * 0.55);
      float sp = smoothstep(0.30, 0.20, ce) * smoothstep(0.36, 0.48, n1), rg = smoothstep(0.09, 0.0, abs(ce - 0.35)) * smoothstep(0.36, 0.48, n1); base = mix(base, vec3(0.30, 0.012, 0.012), rg * 0.55); base = mix(base, vec3(1.0, 0.46, 0.12), sp * 0.75); base = mix(base, vec3(0.80, 0.27, 0.17), und * 0.85); base = mix(base, mix(vec3(0.62, 0.13, 0.10), vec3(0.96, 0.60, 0.44), smoothstep(1.6, 2.0, vAu.y)), cup);
      diffuseColor.rgb = base; normal = normalize((viewMatrix * vec4(bump(wn, (n2 * 0.8 + sp * 0.18) * (1.0 - cup), mix(0.22, 0.10, isA)), 0.0)).xyz); roughnessFactor = mix(0.42, 0.24, n2);
      totalEmissiveRadiance += base * (0.10 + 0.32 * wv * (0.4 + uMood) + 0.22 * und + 0.16 * cup) + vec3(0.9, 0.12, 0.02) * pow(1.0 - sat(dot(normal, normalize(vViewPosition))), 2.5) * 0.20;` });
  const withSkin = (g, sway, breath, phase) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([sway, breath, phase], i * 3); g.setAttribute('sk', new THREE.BufferAttribute(a, 3)); return g; };
  // Arm along points. rf(u): radius. face: side with the suckers.
  const armGeo = (pts, rf, { seg = 60, rad = 12, face = [0, 0, -1], n = 20, from = 0.06, sway = 0.12, phase = 0 } = {}) => {
    const cv = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'centripetal'), F = V(...face), fr = (u) => { const c = cv.getPointAt(u), T = cv.getTangentAt(u), S = F.clone().addScaledVector(T, -F.dot(T)).normalize(); return { c, T, S, B: T.clone().cross(S) }; };
    const pos = [], uv = [], rows = []; let last = null;
    for (let i = 0; i <= seg; i++) { const u = i / seg, f = fr(u); if (last && f.S.dot(last) < 0 && f.S.dot(last) < -0.2) { f.S.negate(); f.B.negate(); } last = f.S; const r = rf(u) * Math.sqrt(Math.min(1, Math.min(u, 1 - u) / 0.03) + 1e-4); rows.push(Array.from({ length: rad + 1 }, (_, j) => { const a = (j / rad) * TAU, q = 1 - 0.16 * Math.max(0, Math.cos(a)) ** 3; return f.c.clone().addScaledVector(f.S, Math.cos(a) * r * q).addScaledVector(f.B, Math.sin(a) * r).toArray(); })); }
    for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const [A, B, D, E] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]], u0 = i / seg, u1 = (i + 1) / seg, v0 = j / rad, v1 = (j + 1) / rad; pos.push(...A, ...D, ...B, ...A, ...E, ...D); uv.push(u0, v0, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1); }
    const tube = geo.flat(geo.fromTris(pos, uv), 1.6), cups = [], cp = [[1, 0], [1.06, 0.35], [0.9, 0.52], [0.55, 0.3], [0, 0.2]], M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const u = from + (0.97 - from) * (i / n) ** 0.85, f = fr(u), r = rf(u); for (const q of [-1, 1]) { const s = r * 0.34, P = f.c.clone().addScaledVector(f.S, r * 0.74).addScaledVector(f.B, q * r * 0.42).addScaledVector(f.T, q * s * 0.55), N = f.S.clone().multiplyScalar(0.92).addScaledVector(f.B, q * 0.36).normalize(); M.makeBasis(f.T, N, f.T.clone().cross(N)); M.setPosition(P); M.scale(V(s, s, s)); cups.push([suckG, M.clone(), u]); } }
    const list = [[tube]]; for (const [g, m, u] of cups) { const c = g.clone().applyMatrix4(m), t = c.attributes.uv; for (let i = 0; i < t.count; i++) t.setX(i, u); list.push([c]); }
    return withSkin(join(list), sway, 0, phase);
  };
  const suckG = (() => { const g = geo.lathe([[0.85, -0.3], [1, 0], [1.04, 0.34], [0.86, 0.46], [0.5, 0.22], [0, 0.12]], 9, 1), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0, Math.hypot(p.getX(i), p.getZ(i)) < 0.7 ? 1.55 : 2.1); return g; })();
  function laneArm(m) {
    const g = new THREE.Group(), n = m.pts.length, P = m.pts, a = P[0], b1 = P[1], dx = Math.sign(a[0] - b1[0]), end = P[n - 1], pr = P[n - 2], ex = Math.sign(end[0] - pr[0]), ry = (i) => m.r0 + (m.r1 - m.r0) * (i / (n - 1));
    // The root comes from the dark, the arm lies on the floor, the tip curls up.
    const pts = [[a[0] + dx * 7, -9, a[1] + 9], [a[0] + dx * 4.6, -3.6, a[1] + 4.6], [a[0] + dx * 2, 0.1, a[1] + 1.4], ...P.map(([x, z], i) => [x, ry(i) * 0.86 + (i < 2 ? 0.42 : 0.1), z]), [end[0] + ex * 0.28, 0.42, end[1]], [end[0] + ex * 0.42, 0.92, end[1] + 0.02], [end[0] + ex * 0.12, 1.3, end[1] + 0.06], [end[0] - ex * 0.26, 1.12, end[1] + 0.1], [end[0] - ex * 0.2, 0.84, end[1] + 0.12]];
    const mesh = new THREE.Mesh(armGeo(pts, (u) => (u < 0.42 ? mix(0.95, m.r0 * 1.08, u / 0.42) : mix(m.r0 * 1.08, m.r1 * 0.95, (u - 0.42) / 0.45)) * (1 - 0.8 * sm(0.86, 1, u)), { seg: 84, rad: 12, face: [0, -0.35, -1], n: 34, from: 0.22, sway: 0.05, phase: m.x }), skin);
    mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
    return g;
  }
  const octopus = () => {
    const g = new THREE.Group(), prof = [[-4.6, 7.4], [-3.4, 5.6], [-2.2, 4.3], [-0.9, 3.5], [0.6, 3.25], [2, 3.2], [3.2, 2.95], [4.4, 3.3], [6, 4.3], [8, 5.0], [10, 5.0], [11.8, 4.35], [13.2, 3.35], [14.2, 2.3], [14.8, 1.2], [15, 0]].map(([y, r]) => V(r, y, 0)), pc = new THREE.CatmullRomCurve3(prof), NA = 60, NV = 58, rows = [];
    for (let i = 0; i <= NV; i++) { const c = pc.getPoint(i / NV), y = c.y, row = []; for (let j = 0; j <= NA; j++) { const a = (j / NA) * TAU, sx = Math.sin(a), cz = -Math.cos(a); let r = Math.max(0, c.x); // a = 0 looks at the course (-z)
      const w = sm(-0.6, -4, y); r *= 1 + w * 0.2 * Math.cos(a * 8); const m = sm(3.5, 8, y); r *= 1 + m * (0.05 * Math.sin(a * 3 + y * 0.5) + 0.035 * Math.sin(a * 5 - y * 0.8) + 0.03 * Math.sin(y * 2.2 + Math.sin(a * 2) * 2));
      for (const q of [-1, 1]) { const da = Math.atan2(Math.sin(a - q * 0.68), Math.cos(a - q * 0.68)); r += 1.15 * Math.exp(-((da / 0.42) ** 2) - ((y - 1.7) / 1.35) ** 2); }
      row.push([sx * r * (1 + m * 0.08), y - w * 0.5 * Math.cos(a * 8), cz * r + sm(2, 14, y) * 3.4]); } rows.push(row); }
    const pos = [], uv = []; for (let i = 0; i < NV; i++) for (let j = 0; j < NA; j++) { const [A, B, D, E] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]]; pos.push(...A, ...B, ...D, ...A, ...D, ...E); const u = 0; uv.push(u, 0.5, u, 0.5, u, 0.5, u, 0.5, u, 0.5, u, 0.5); }
    const body = withSkin(geo.flat(geo.fromTris(pos, uv), 1.7), 0, 0.09, 0), list = [];
    // Arms. Two rise beside the head, two hold the reef, the others hang into the trench.
    const T = (p, r0, r1, o) => list.push(armGeo(p, (u) => mix(r0, r1, u ** 0.8) * (1 - 0.6 * sm(0.93, 1, u)), { seg: 74, n: 34, from: 0.1, sway: 0.35, ...o }));
    for (const q of [-1, 1]) {
      T([[q * 1.6, -1.8, -1], [q * 6.4, -3.6, -4], [q * 9.2, -0.4, -4.6], [q * 9.4, 5, -3.6], [q * 7.8, 9.6, -3], [q * 8.6, 13.4, -3.2], [q * 11, 14.6, -3.8], [q * 12.4, 12.8, -4.2], [q * 11.4, 11.4, -4.4], [q * 10.5, 12.2, -4.5], [q * 10.9, 12.9, -4.5]], 1.45, 0.2, { face: [q * 0.25, 0, -1], phase: q });
      T([[q * 1.4, -2.2, -1.4], [q * 5, -5.8, -6], [q * 7.4, -4.6, -9], [q * 7.8, -2.6, -11], [q * 7.4, -1.2, -14], [q * 8.6, -0.8, -16.6], [q * 9.8, 0.6, -17], [q * 9.7, 1.7, -16.6], [q * 9.0, 1.5, -16.2], [q * 9.1, 0.9, -16.2]], 1.3, 0.18, { face: [-q * 0.8, 0.2, -0.6], phase: q * 2 + 1 });
      T([[q * 1.8, -2.2, 0], [q * 9, -5, 1], [q * 14, -3, 1], [q * 17, 1.4, -1], [q * 16.4, 5.4, -3], [q * 13.6, 6, -4.4], [q * 13, 4, -4.6], [q * 14.4, 3.4, -4.6]], 1.3, 0.2, { face: [0, 0.3, -1], phase: q * 3 + 2 });
    }
    const all = [body, ...list], tot = join(all.map((x) => [x])), sk = new Float32Array(tot.attributes.position.count * 3); let o = 0; for (const x of all) { sk.set(x.attributes.sk.array, o); o += x.attributes.sk.array.length; } tot.setAttribute('sk', new THREE.BufferAttribute(sk, 3));
    const mesh = new THREE.Mesh(tot, skin); mesh.frustumCulled = false; g.add(mesh);
    // Eyes: gold with a flat pupil. The lids are skin.
    const eyeM = mat({ color: '#ffffff', roughness: 0.08, envMapIntensity: 1.6, uniforms: { uMood }, vpars: 'varying vec3 vE;', vert: 'vE = position;', pars: 'varying vec3 vE; uniform float uMood;', surf: `vec3 e = normalize(vE); vec2 p = e.xy; float r = length(p), a = atan(p.y, p.x), f = step(e.z, 0.0); float pu = smoothstep(0.04, -0.04, pow(pow(abs(p.x) / 0.56, 2.6) + pow(abs(p.y + p.x * p.x * 0.18) / 0.20, 2.6), 0.385) - 1.0); float ir = nz(vec2(a * 0.9, r * 0.25)).b;
      vec3 c = mix(vec3(1.0, 0.72, 0.16), vec3(0.95, 0.26, 0.03), smoothstep(0.25, 0.78, r + (ir - 0.5) * 0.35)); c = mix(c, vec3(0.10, 0.01, 0.01), smoothstep(0.74, 0.86, r)); c = mix(c, vec3(0.004), pu); diffuseColor.rgb = c * f; totalEmissiveRadiance += c * f * (0.20 + uMood * 0.85) * (1.0 - pu) + vec3(1.0, 0.95, 0.85) * f * (smoothstep(0.15, 0.11, length(p - vec2(-0.26, 0.34))) * 1.5 + smoothstep(0.08, 0.05, length(p - vec2(0.24, -0.30))) * 0.7);` });
    const eyes = [-1, 1].map((q) => { const e = new THREE.Group(), s = new THREE.Mesh(new THREE.SphereGeometry(1.36, 34, 24), eyeM); e.position.set(q * 2.72, 2.0, -3.25); e.add(s); g.add(e);
      const lid = new THREE.Mesh(withSkin(new THREE.SphereGeometry(1.52, 30, 9, 0, TAU, 0, 1.02).toNonIndexed(), 0, 0, 0), skin), low = new THREE.Mesh(withSkin(new THREE.SphereGeometry(1.48, 30, 7, 0, TAU, 0, 0.85).toNonIndexed(), 0, 0, 0), skin);
      lid.position.copy(e.position); lid.rotation.set(-0.12, 0, q * 0.42, 'YXZ'); low.position.copy(e.position); low.rotation.set(Math.PI + 0.12, 0, 0); g.add(lid, low); return { s, lid, e, q }; });
    const gl = eyes.map(({ e }) => { const l = fx.glow('#ffb030', 6, 0); l.position.set(e.position.x, e.position.y, e.position.z - 1.6); g.add(l); return l; });
    const ink = fx.particles({ n: 120, size: 0.34, box: [22, 24, 9], center: [0, 4, 33], vel: [0, 3.2, 0], wander: 0.5, color: '#bff4ff', bright: 0.8, shape: 'bubble', seed: 12 });
    g.userData = { y: -21, eyes, gl, ink, k: 0 };
    return g;
  };

  // ---------- Wreck of a pinisi ----------
  const hullAt = (s, t, side) => { const a = Math.abs(s), W = 4.3 * (1 - a ** (s > 0 ? 2.3 : 3.6)) ** 0.75 + 0.12, ky = (s > 0 ? 5 : 3) * a ** 4, gy = 5.4 + s * s * (s > 0 ? 3.4 : 2), y = ky + (gy - ky) * t; return [17 * s + (s > 0 ? 3.4 : -1.4) * t * a ** 3, y, side * W * (1 - Math.max(0, 1 - t) ** 2.5) ** 0.8]; };
  const ribShape = (s, side, top) => geo.tube(Array.from({ length: 7 }, (_, i) => hullAt(s, (i / 6) * top, side).map((v, j) => (j === 2 ? v * 0.93 : v))), (u) => (u > 0.99 ? 0.02 : 0.27 * (1 - u * 0.35)), 9, 5);
  const wreck = (b, M) => {
    const slabs = [], R0 = 9, C0 = 20;
    for (const side of [-1, 1]) for (let j = 0; j < R0; j++) for (let i = 0; i < C0; i++) {
      const s0 = -0.96 + (1.92 * i) / C0, s1 = s0 + 1.92 / C0 - 0.004, t0 = j / R0, t1 = t0 + 0.88 / R0, sc = (s0 + s1) / 2, hole = Math.sin(sc * 9 + 1) * 0.12 + Math.sin(sc * 23) * 0.07;
      if (side < 0 && sc > -0.30 && sc < 0.42 && t0 > 0.30 + hole + Math.abs(sc - 0.06) * 0.9) continue; if (j > 6 && rand() < 0.34) continue; if (rand() < 0.05) continue;
      const q = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]].map(([s, t]) => hullAt(s, t, side)), o = side * 0.16, w = (rand() - 0.5) * 0.06, B = q.map((p) => [p[0], p[1], p[2] + o + w]), F = [B, q], pos = [], quad = (a, c, d, e) => pos.push(...a, ...c, ...d, ...a, ...d, ...e);
      if (side > 0) { quad(...F[0]); quad(F[1][3], F[1][2], F[1][1], F[1][0]); } else { quad(F[0][3], F[0][2], F[0][1], F[0][0]); quad(...F[1]); } for (let e = 0; e < 4; e++) { const n = (e + 1) % 4; if (side > 0) quad(F[0][n], F[0][e], F[1][e], F[1][n]); else quad(F[0][e], F[0][n], F[1][n], F[1][e]); }
      b.add(geo.boxUV(geo.fromTris(pos), 0.22), wood, M, 0, 1, pick(['#ffffff', '#d8c8b8', '#b0a090', '#c8a890']));
    }
    for (let i = 0; i < 17; i++) for (const side of [-1, 1]) b.add(ribShape(-0.86 + i * 0.107, side, side < 0 && i > 5 && i < 13 ? 1.02 + rand() * 0.28 : 1.05 + rand() * 0.1), wood, M, 0, 1, '#a89078');
    const L = (pts, r, tint = '#b8a088', seg = 10) => b.add(geo.tube(pts, r, seg, 6), wood, M, 0, 1, tint);
    L([[-17, 3, 0], [-12, 0.2, 0], [0, -0.2, 0], [12, 0.6, 0], [17, 5, 0], [20.6, 9.4, 0]], 0.42, '#a89078', 22); L([[17.5, 7.6, 0], [22, 10.4, 0.2], [28, 13.6, 0]], (t) => 0.34 * (1 - t * 0.6));
    for (let i = 0; i < 9; i++) if (i !== 4 && i !== 5) b.add(geo.box(1.6, 0.2, 7.2 - Math.abs(i - 4) * 0.7, 0.05), wood, M.clone().multiply(geo.matrix([-11 + i * 2.6, 4.7 + Math.abs(i - 4) * 0.16, 0], [0, (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.12])));
    // Masts, spars, and ropes
    L([[-5, 0.5, 0], [-5.3, 10, 0], [-5.9, 23, 0]], (t) => 0.42 * (1 - t * 0.6)); L([[7, 0.8, 0], [7.5, 7, 0.1], [8.0, 13, 0.3]], (t) => 0.42 * (1 - t * 0.35)); L([[8.1, 12.6, 0.2], [9.6, 9.8, -3.2], [11.4, 6.4, -6]], (t) => 0.36 * (1 - t * 0.6));
    L([[-5.6, 16, 0.2], [-10.5, 19.4, 0.5], [-15, 22.2, 0.6]], (t) => 0.2 * (1 - t * 0.5)); L([[-5.3, 7.2, 0.2], [-10.5, 7.6, 0.4], [-14.6, 7.9, 0.4]], 0.17); L([[-5.9, 21.4, 0], [1, 17, 0], [7.9, 12.8, 0.2]], 0.05); L([[-5.9, 22.6, 0], [8, 18.4, 0], [27.6, 13.4, 0]], 0.05, '#907a68', 14); L([[-15, 22.2, 0.6], [-15.4, 14, 0.3], [-16.4, 7.2, 0]], 0.05);
    for (const z of [-3.8, 3.8]) for (let i = 0; i < 4; i++) L([[-5.8, 19, 0], [-6.5 + i * 0.9, 12, z * 0.55], [-7 + i * 1.3, 5.6, z]], 0.045);
    for (let i = 0; i < 26; i++) { const s = -0.85 + rand() * 1.7, p = hullAt(s, 0.35 + rand() * 0.65, -1), q = V(p[0], p[1], p[2] - 0.2).applyMatrix4(M); reef(b, pick([0, 1, 2, 3, 0]), q.toArray(), 1 + rand() * 1.3); }
  };
  const sail = fxMatSail();
  function fxMatSail() { return sea({ color: '#ffffff', roughness: 1, side: THREE.DoubleSide, rim: null, ...AU, vert: 'vAu = uv; transformed.z += sin(uT * 0.7 + position.x * 0.6 + position.y * 0.4) * 0.5 * (0.3 + sat(1.0 - uv.y)); transformed.x += sin(uT * 0.5 + position.y * 0.5) * 0.2;', surf: 'float n = nz(vAu * vec2(0.42, 0.5) + 0.2).r, m = nz(vAu * 1.4).b; float tr = n * 0.65 + m * 0.4 - (1.0 - vAu.y) * 0.18 - smoothstep(0.85, 1.0, vAu.x) * 0.2; if (tr < 0.36) discard; diffuseColor.rgb = mix(vec3(0.44, 0.16, 0.10), vec3(0.62, 0.48, 0.34), step(0.5, fract(vAu.y * 4.0))) * (0.6 + 0.7 * m); totalEmissiveRadiance += diffuseColor.rgb * 0.10;' }); }

  // ---------- Animals ----------
  const quads = (n) => { const a = new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => rand()), 4); return a; };
  const fishG = (() => {
    const pos = [], ring = [[-0.5, 0.02, 0.03], [-0.3, 0.09, 0.10], [0.05, 0.13, 0.20], [0.32, 0.09, 0.13], [0.5, 0, 0.02]], N = 6; // z, half width, half height
    for (let i = 0; i < ring.length - 1; i++) for (let j = 0; j < N; j++) { const P = (q, w) => { const a = (w / N) * TAU; return [Math.cos(a) * ring[q][1], Math.sin(a) * ring[q][2], ring[q][0]]; }, A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1); pos.push(...A, ...D, ...C, ...A, ...C, ...B); }
    const g = geo.flat(geo.fromTris(pos), 1.6), fin = geo.fromTris([0, 0, -0.44, 0, 0.2, -0.78, 0, 0, -0.64, 0, 0, -0.44, 0, 0, -0.64, 0, -0.2, -0.78, 0, 0.16, 0.18, 0, 0.12, -0.2, 0, 0.32, -0.12]);
    return join([[g], [fin]]);
  })();
  // School that swims on an ellipse. o: center, rx, rz, speed, spread (angle), wide, tall, size, a, b: colors
  const school = (n, o) => {
    const g = new THREE.InstancedBufferGeometry(); for (const key of ['position', 'normal', 'uv']) g.setAttribute(key, fishG.attributes[key]); g.setAttribute('seed', quads(n)); g.instanceCount = n;
    const c = (v) => { const q = new THREE.Color(v); return { value: q }; };
    const m = new THREE.Mesh(g, fxMat({ transparent: false, depthWrite: true, uniforms: { uA: c(o.a), uB: c(o.b), uE: { value: new THREE.Vector4(o.rx, o.rz, o.speed, o.spread ?? 0.9) }, uC: { value: V(...o.center) }, uW: { value: V(o.wide ?? 2, o.tall ?? 1.5, o.size ?? 0.4) } },
      vpars: 'attribute vec4 seed; uniform vec4 uE; uniform vec3 uC, uW; varying vec3 vL;', pars: 'uniform vec3 uA, uB; varying vec3 vL;',
      vert: `vL = position; float a = uT * uE.z + seed.x * uE.w + sin(uT * 0.4 + seed.y * 20.0) * 0.05, sg = sign(uE.z); vec2 of = (seed.yz - 0.5) * vec2(uW.x, uW.y) + vec2(sin(uT * 0.8 + seed.w * 30.0), cos(uT * 0.6 + seed.x * 30.0)) * 0.22;
        vec3 at = uC + vec3(cos(a) * (uE.x + of.x), of.y + sin(a * 2.0 + 0.5) * 0.9, sin(a) * (uE.y + of.x)); vec3 fw = normalize(vec3(-sin(a) * uE.x, 0.25 * cos(a * 2.0 + 0.5), cos(a) * uE.y)) * sg, rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw)), up = cross(fw, rt);
        float s = uW.z * (0.75 + seed.w * 0.5); vec3 l = position; l.x += sin(uT * 9.0 + seed.w * 40.0 + l.z * 5.0) * 0.10 * (0.55 - l.z); p = at + (rt * l.x + up * l.y + fw * l.z) * s; n = rt * normal.x + up * normal.y + fw * normal.z; M = mat4(1.0);`,
      frag: `float st = smoothstep(0.02, 0.0, abs(vL.z - 0.16) - 0.05) + smoothstep(0.02, 0.0, abs(vL.z + 0.16) - 0.045); vec3 b = mix(uA, uB, sat(st + smoothstep(0.02, -0.12, vL.y) * 0.7)); b = mix(b, vec3(0.01), smoothstep(0.05, 0.03, length(vL.yz - vec2(0.05, 0.36)))); vec3 N = normalize(vN); col = b * (0.30 + 0.85 * sat(N.y * 0.5 + 0.55)) * vec3(0.75, 1.0, 1.0) * uDark.x + vec3(0.5, 1.0, 1.0) * pow(1.0 - abs(dot(N, V)), 3.0) * 0.35;` }));
    m.frustumCulled = false; m.userData.x = o.center[0]; return m;
  };
  const jellyG = (() => {
    const pos = [], uv = [], N = 28, prof = Array.from({ length: 11 }, (_, i) => { const t = i / 10, a = t * 1.75; return [Math.sin(a) * (1 + 0.04 * t), Math.cos(a) * 0.86 - (t > 0.9 ? 0.02 : 0), t]; });
    for (let i = 0; i < 10; i++) for (let j = 0; j < N; j++) for (const [q, w] of [[i, j], [i + 1, j + 1], [i + 1, j], [i, j], [i, j + 1], [i + 1, j + 1]]) { const a = (w / N) * TAU, r = prof[q][0] * (q === 10 ? 1 + 0.06 * (w % 2) : 1); pos.push(Math.cos(a) * r, prof[q][1], Math.sin(a) * r); uv.push(w / N, prof[q][2]); }
    // Thin arms at the rim, wide frilled arms in the middle. uv.y goes from 2 to 3.
    const strip = (a, r, len, wd, seg) => { for (let i = 0; i < seg; i++) { const at = (q, s) => { const t = q / seg, rr = r * (1 - t * 0.35), w = wd * (1 - t * 0.7) * s; return [[Math.cos(a) * rr - Math.sin(a) * w, -0.12 - t * len, Math.sin(a) * rr + Math.cos(a) * w], [s * 0.5 + 0.5, 2 + t]]; }; for (const [q, s] of [[i, -1], [i + 1, -1], [i + 1, 1], [i, -1], [i + 1, 1], [i, 1]]) { const [p, u] = at(q, s); pos.push(...p); uv.push(...u); } } };
    for (let i = 0; i < 16; i++) strip((i / 16) * TAU, 0.92, 2.2 + (i % 3) * 0.7, 0.025, 9); for (let i = 0; i < 5; i++) strip((i / 5) * TAU + 0.3, 0.28, 2.3 + (i % 2) * 0.6, 0.17, 10);
    return geo.fromTris(pos, uv);
  })();
  // Smooth normals for the bell
  { const p = jellyG.attributes.position, n = jellyG.attributes.normal, u = jellyG.attributes.uv; for (let i = 0; i < p.count; i++) if (u.getY(i) < 1.5) { const q = V(p.getX(i), p.getY(i) * 1.2 + 0.1, p.getZ(i)).normalize(); n.setXYZ(i, q.x, q.y, q.z); } }
  // list: [[x, y, z, size, hue 0..1], ...]
  const jellies = (list) => {
    const m = new THREE.InstancedMesh(jellyG, fxMat({ add: false, vpars: 'varying vec2 vJ;', pars: 'varying vec2 vJ;',
      vert: `vec3 o = instanceMatrix[3].xyz; float ph = o.x * 0.9 + o.z * 0.7, tm = uT * 1.5 + ph; vJ = vec2(fract(o.x * 0.137 + o.z * 0.271), 0.0); float v = uv.y, pl = sin(tm - min(v, 1.0) * 1.1) ; vJ.y = 0.5 + 0.5 * sin(tm);
        if (v < 1.5) { p.xz *= 1.0 + 0.17 * pl * smoothstep(0.15, 1.0, v); p.y += -0.10 * pl * (1.0 - v); } else { float t = v - 2.0; p.xz *= 1.0 + 0.17 * sin(tm - 1.1) * (1.0 - t); p.x += sin(uT * 1.2 + t * 6.0 + ph + position.z * 2.0) * 0.22 * t; p.z += cos(uT * 1.0 + t * 5.0 + ph + position.x * 2.0) * 0.22 * t; }
        p += vec3(sin(uT * 0.21 + ph) * 0.8, sin(uT * 0.33 + ph * 2.0) * 0.7 + 0.12 * pl, cos(uT * 0.17 + ph) * 0.6);`,
      frag: `vec3 c1 = vJ.x < 0.45 ? vec3(1.3, 0.16, 0.34) : vJ.x < 0.7 ? vec3(0.10, 0.75, 1.15) : vec3(1.35, 0.42, 0.10), c2 = vJ.x < 0.45 ? vec3(0.50, 0.12, 0.75) : vJ.x < 0.7 ? vec3(0.10, 0.35, 0.95) : vec3(1.0, 0.16, 0.30); float fr = pow(1.0 - abs(dot(normalize(vN), V)), 1.5), gl = 0.75 + 0.6 * vJ.y;
        if (vUv.y < 1.5) { float a = vUv.x * 6.2832, rb = smoothstep(0.35, 0.0, abs(sin(a * 8.0))) * smoothstep(0.2, 0.6, vUv.y), or = smoothstep(0.18, 0.0, abs(vUv.y - 0.36 - 0.12 * abs(cos(a * 2.0)))) , rim = smoothstep(0.86, 0.98, vUv.y); col = mix(c2, c1, sat(fr * 1.3)) * (0.42 + fr * 0.75 + rb * 0.25 + rim * 0.9) * gl + mix(c1, vec3(1.0, 0.8, 0.6), 0.3) * or * 0.8 * gl; alpha = sat(0.34 + fr * 0.5 + rb * 0.15 + or * 0.35 + rim * 0.4); }
        else { float t = vUv.y - 2.0; col = mix(c1, c2, t) * (1.2 - t * 0.5) * gl; alpha = (1.0 - t) * 0.55 * smoothstep(0.0, 0.3, 0.5 - abs(vUv.x - 0.5) + 0.15); }` }), list.length);
    list.forEach(([x, y, z, s], i) => m.setMatrixAt(i, geo.matrix([x, y, z], i, s))); m.frustumCulled = false; m.renderOrder = 952; return m;
  };
  // Kelp: a thin stem with long bent leaves. Height 1.
  const kelpG = (() => {
    const pos = [], uv = [], n = 15, tri = (...v) => { for (const [p, u] of v) { pos.push(...p); uv.push(...u); } };
    for (let i = 0; i < n; i++) {
      const y0 = i / n, y1 = (i + 1) / n, w = 0.035; tri([[-w, y0, 0], [0, y0]], [[w, y0, 0], [0, y0]], [[w, y1, 0], [0, y1]], [[-w, y0, 0], [0, y0]], [[w, y1, 0], [0, y1]], [[-w, y1, 0], [0, y1]]);
      const a = i * 2.4, c = Math.cos(a), q = Math.sin(a), l = 0.95 - y0 * 0.35, at = (t, side) => { const d = 0.09 * Math.sin(Math.min(1, t * 1.15 + 0.12) * 3.1) * side; return [[c * l * t - q * d, y0 + 0.075 * Math.sin(t * 2.4) + 0.02 * side * Math.sin(t * 9), q * l * t + c * d], [0.3 + t * 0.7, y0]]; };
      for (let k = 0; k < 4; k++) { const A = at(k / 4, -1), B = at((k + 1) / 4, -1), D = at((k + 1) / 4, 1), E = at(k / 4, 1); tri(A, B, D, A, D, E); }
    }
    return geo.fromTris(pos, uv);
  })();
  const kelp = (parent, list) => { geo.scatter(parent, kelpG, kelpM, list.map(([x, y, z, h]) => [[x, y, z], rand() * TAU, [0.9 + rand() * 0.6, h, 0.9 + rand() * 0.6]]), { cast: false }).frustumCulled = false; };

  // ---------- Scenery ----------
  const ground = (x, z) => {
    const w = x - Math.sin(z * 0.11) * 2.2, n = Math.sin(x * 0.21 + 1) * Math.sin(z * 0.17) + 0.5 * Math.sin(x * 0.47 + z * 0.31), e = Math.max(sm(11, 21, Math.abs(w) + n * 1.2), sm(49, 58, z + n * 1.5), sm(-10, -20, z + n * 1.5)), far = sm(20, 60, Math.abs(x)) * 9 - sm(66, 90, z) * 6 + sm(-22, -40, z) * 8;
    return mix(FLOORY - 6, -4.6 + n * 1.1 + far, e);
  };
  const SX = 3, SZ = 60; // place of the wreck
  let reefFish, laneFish;
  const backdrop = (root) => {
    const pg = new THREE.PlaneGeometry(190, 180, 90, 86).rotateX(-Math.PI / 2); pg.translate(0, 0, 50); const p = pg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i))); pg.computeVertexNormals();
    const sand = new THREE.Mesh(pg, sandM); sand.receiveShadow = false; root.add(sand);
    lo = true; const b = new geo.Batch(); wreck(b, geo.matrix([SX, -6.2, SZ], [0.24, 0.30, 0.10]));
    for (const [x, y, z, r] of [[-17, -2, 30, 3.2], [18, -1, 34, 3.6], [-25, 1, 46, 4.6], [27, 2, 50, 5], [-20, -3, 8, 2.8], [21, -2, 14, 3], [-33, 3, 26, 5], [34, 2, 28, 5], [-13, -1, 52, 3], [23, -2, 64, 4], [-7, -1, -16, 3], [8, 0, -19, 3.4], [0, 2, -28, 4.5], [-16, 1, -22, 4], [18, 1, -10, 3.2]]) island(b, x, y, z, r, 6, { size: 1.8 });
    for (let i = 0; i < 80; i++) { const q = rand() < 0.5 ? -1 : 1, x = q * (13 + rand() * 24), z = -18 + rand() * 84; reef(b, rand() < 0.7 ? 4 : 3, [x, ground(x, z) - 0.15, z], 1.6 + rand() * 2.2, undefined, (rand() - 0.5) * 1.6); }
    b.build(root, { cast: false }); lo = false;
    const S = new THREE.Group(); S.position.set(SX, -6.2, SZ); S.rotation.set(0.24, 0.30, 0.10); const sg = new THREE.PlaneGeometry(1, 1, 12, 12), sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) { const u = sp.getX(i) + 0.5, v = sp.getY(i) + 0.5; sp.setXYZ(i, mix(-5.5 - v * 0.2, mix(-14.4, -14.8, v), 1 - u), mix(mix(7.9, 7.3, u), mix(22, 16.2, u), v), Math.sin(u * 3.1) * Math.sin(v * 3.1) * 1.3 + 0.4); } sg.computeVertexNormals(); S.add(new THREE.Mesh(sg, sail)); root.add(S);
    const ks = []; for (let i = 0; i < 66; i++) { const q = rand() < 0.5 ? -1 : 1, x = q * (16 + rand() * 22), z = -26 + rand() * 94; ks.push([x, ground(x, z) - 0.3, z, 5 + rand() * 7]); } kelp(root, ks.concat([[-6, -1.4, -15, 8], [-8, -1.4, -17, 9], [7, -0.4, -18, 10], [9, -0.4, -20, 8], [-1, 1.4, -27, 9]]));
    // Light from the surface: long soft planes that face the camera
    const sh = []; for (let i = 0; i < 15; i++) sh.push([(rand() - 0.5) * 60, 0, 22 + rand() * 60, 2.5 + rand() * 5]); sh.push([-9, 0, 15, 2.2], [10, 0, 19, 2.6], [0, 0, 40, 6], [7, 0, 46, 5]);
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1, 1, 6); g.index = q.index; for (const key of ['position', 'uv', 'normal']) g.setAttribute(key, q.attributes[key]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(sh.flat()), 4)); g.instanceCount = sh.length;
    const rays = new THREE.Mesh(g, fxMat({ add: true, vpars: 'attribute vec4 aP; varying float vR;', pars: 'varying float vR;', vert: 'vR = aP.x; vec3 ax = normalize(vec3(-0.30, 1.0, 0.16)), c = aP.xyz + ax * (position.y + 0.5) * 62.0 - vec3(0.0, 9.0, 0.0), sd = normalize(cross(ax, c - cameraPosition)); p = c + sd * position.x * aP.w * (1.35 - uv.y * 0.6); M = mat4(1.0);',
      frag: 'float n = nz(vec2(vUv.x * 0.16 + vR * 0.13 + uT * 0.004, uT * 0.013 + vR)).r, m = nz(vec2(vUv.x * 0.5 + vR * 0.7 - uT * 0.007, 0.3)).b; float e = smoothstep(0.0, 0.4, vUv.x) * smoothstep(1.0, 0.6, vUv.x); alpha = e * smoothstep(0.34, 0.80, n * 0.62 + m * 0.45) * smoothstep(0.02, 0.6, vUv.y) * smoothstep(1.0, 0.75, vUv.y) * smoothstep(8.0, 20.0, length(vWp - cameraPosition)) * 0.42 * uDark.x; col = vec3(0.30, 1.0, 0.98);' })); rays.frustumCulled = false; rays.renderOrder = 936; root.add(rays);
    reefFish = school(46, { center: [-6, 4.5, 31], rx: 15, rz: 9, speed: -0.17, spread: 1.1, wide: 3, tall: 2.4, size: 0.62, a: '#ff8a1e', b: '#fff2dc' });
    root.add(reefFish, school(70, { center: [SX - 4, 9, SZ - 8], rx: 13, rz: 7, speed: 0.13, spread: 1.6, wide: 4, tall: 4, size: 1.1, a: '#e8f6ff', b: '#4a90c8' }));
    root.add(jellies([[-13, 5, 27, 1.5], [14, 7.5, 31, 1.9], [-19, 9, 44, 2.6], [22, 10, 48, 2.8], [-8, 13, 50, 2.2], [11, 4, 40, 1.4], [-27, 6, 34, 2], [30, 6, 38, 2.2]]));
    root.add(fx.particles({ n: 260, size: 0.07, box: [34, 14, 46], center: [0, 3.5, 13], vel: [0.12, 0.05, -0.05], wander: 0.8, color: '#9ff4ff', color2: '#ffd8b8', bright: 1.3, twinkle: 0.8 }));
    root.add(fx.particles({ n: 90, size: 0.2, box: [30, 16, 44], center: [0, 3, 15], vel: [0.05, 0.9, 0], wander: 0.35, color: '#a8ecff', bright: 0.7, shape: 'bubble' }));
  };

  // Broken frame of a small ship next to the lane
  const ribs = (b, M, n = 7) => { for (let i = 0; i < n; i++) for (const q of [-1, 1]) { const w = 1.5 * (1 - ((i - 3) / 5.2) ** 2), h = 2.4 + Math.sin(i * 1.7 + q) * 0.55; b.add(geo.tube([[i * 0.95, 0, q * 0.12], [i * 0.95, 0.3, q * w * 0.8], [i * 0.95 + 0.05, h * 0.55, q * w * 1.12], [i * 0.95 + 0.1, h, q * w]], (t) => (t > 0.99 ? 0.01 : 0.13 * (1 - t * 0.45)), 9, 5), wood, M, 0, 1, '#c8b09a'); } b.add(geo.tube([[-0.8, 0.5, 0], [0, 0, 0], [6, 0, 0], [7.2, 1.2, 0], [7.8, 2.9, 0]], 0.17, 14, 6), wood, M, 0, 1, '#b8a088'); for (let j = 0; j < 4; j++) b.add(geo.box(3.4 - j * 0.5, 0.26, 0.09, 0.02), wood, M.clone().multiply(geo.matrix([1.6 + j * 0.3, 0.22 + j * 0.3, 1.12 + j * 0.13], [0.35 - j * 0.09, 0, 0.02 * j])), 0, 1, '#e8d8c8'); };
  const anchor = (b, M, s = 1) => { const m = M.clone().multiply(geo.matrix([0, 0, 0], 0, s)), A = (g, p, r) => b.add(g, iron, m.clone().multiply(geo.matrix(p, r))); A(geo.cyl(0.13, 0.1, 3, 8), [0, 0.2, 0]); A(geo.tube([[-1.3, 1.2, 0], [-0.95, 0.5, 0], [0, 0.1, 0], [0.95, 0.5, 0], [1.3, 1.2, 0]], (t) => 0.15 * (1 - Math.abs(t - 0.5)), 14, 7), [0, 0, 0]); for (const q of [-1, 1]) A(geo.extrude([[-0.3, 0], [0.3, 0], [0, 0.55]], 0.1, 0.03), [q * 1.28, 1.0, 0], [0, 0, q * -0.3]); A(geo.cyl(0.08, 0.08, 1.7, 8), [-0.85, 2.75, 0], [0, 0, -Math.PI / 2]); A(geo.torus(0.28, 0.06, 16, 6), [0, 3.45, 0], [Math.PI / 2, 0, 0]); };
  const chest = (b, M) => { const A = (g, m, p, r, s, t) => b.add(g, m, M.clone().multiply(geo.matrix(p, r, s)), 0, 1, t); A(geo.box(1.5, 0.75, 0.95, 0.04), wood, [0, 0, 0], 0, 1, '#d8b898'); const lid = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; lid.push([Math.cos(a) * 0.48, Math.sin(a) * 0.36]); } A(geo.extrude(lid, 1.44, 0.03), wood, [0, 0.98, 0.72], [-1.0, Math.PI / 2, 0, 'YXZ'], 1, '#c8a888'); for (const x of [-0.6, 0, 0.6]) A(geo.box(0.1, 0.8, 1.0, 0.02), gold, [x, -0.02, 0]); const ball = geo.ball(0.42, 14, 8); A(ball, gold, [0, 0.62, 0], 0, [1.55, 0.6, 0.95]); for (let i = 0; i < 26; i++) { const a = rand() * TAU, d = 0.2 + rand() * 1.3; A(geo.cyl(0.11, 0.11, 0.03, 9), gold, d < 0.65 ? [Math.cos(a) * d * 0.9, 0.86 - d * 0.18, Math.sin(a) * d * 0.5] : [Math.cos(a) * d, 0.02, Math.sin(a) * d], [rand() * 0.8 - 0.4, 0, rand() * 0.8 - 0.4]); } };

  const decorate = (i, C, g, view) => {
    const b = new geo.Batch(), glow = [], I = (x, y, z, r, n, o) => island(b, x, y, z, r, n, o);
    for (const s of C.segs) if (s.kind === 'anemon') glow.push([s.ax, s.ya + 0.6, s.az, 2.2, '#ff5c90', 0.32]);
    let oct = null;
    if (i === 0) {
      I(-0.9, -0.9, 9.2, 1.15, 6); I(6.4, -0.4, 6.4, 1.6, 8); I(-9.4, -1.6, 7.4, 1.6, 7, { size: 0.8 }); I(-9.6, 0.4, 15.6, 1.8, 8); I(5.9, 0.2, 13, 1.5, 7); I(8.8, 0.9, 19.6, 1.9, 8); I(-5.6, 1, 21, 1.9, 8); I(2, 0.9, 27.4, 2.2, 8); I(5, -1.4, -0.6, 1.4, 5); I(-5.4, -1.2, 1.4, 1.4, 5);
      ribs(b, geo.matrix([5.6, -0.5, 9.4], [0.1, -0.5, 0.12], 1)); anchor(b, geo.matrix([-9.4, 0.3, 15.2], [0.2, 0.7, 0.35]), 1.1); chest(b, geo.matrix([-0.9, -0.95, 9.0], 0.5, 0.9));
      kelp(g, [[-10.4, 0, 16.4, 7], [-9.4, 0, 16.9, 6], [9.4, 0, 20, 7], [8.6, 0, 20.6, 8], [-5.8, 0, 21.8, 7], [-6.4, 0, 20.8, 6]]);
      g.add(jellies([[-9.4, 4.2, 19.6, 0.85], [8.8, 3.6, 13.6, 0.75], [4.4, 6.4, 25.6, 1.1]]), school(38, { center: [1, 4.6, 21], rx: 8.5, rz: 5, speed: 0.24, spread: 0.9, wide: 1.4, tall: 1, size: 0.36, a: '#ff7a14', b: '#fff4e0' }));
    } else if (i === 1) {
      for (const [x, y, z, r] of [[-6.9, -0.4, 4.6, 1.6], [7, -0.5, 4.8, 1.6], [-8, 0.1, 11.6, 1.6], [8.1, 0.2, 13, 1.7], [-5.4, 0.4, 18.2, 1.5], [5.2, 0.3, 18.6, 1.5], [-6.8, 1, 24.8, 1.9], [6.8, 1.2, 25.6, 1.9], [0, 1, 31, 2.2], [4.4, -1.3, 0.2, 1.3], [-4.4, -1.4, -0.4, 1.3]]) I(x, y, z, r, 8);
      anchor(b, geo.matrix([5.4, 0.2, 18.4], [0.1, -0.5, -0.3]), 1); ribs(b, geo.matrix([-9.4, -0.6, 8], [0, 1.9, 0.15], 0.9)); chest(b, geo.matrix([-6.2, 0.95, 24.0], 0.9, 0.85)); urn(b, [7.2, 0.1, 12.2], 1.2); urn(b, [7.7, 0.1, 11.9], 1);
      kelp(g, [[-8.4, -0.5, 11, 7], [-8.8, -0.5, 12.4, 6], [8.6, -0.4, 13.4, 7], [8.9, -0.4, 12.6, 5], [6.9, 0.6, 26.6, 8], [-7, 0.5, 25.8, 7]]);
      g.add(jellies([[-9.4, 4.4, 17.4, 0.9], [9.6, 4, 12, 0.7], [-6, 6.2, 31, 1.1], [8.6, 5.6, 23.6, 0.8]]), school(40, { center: [0, 4.8, 22], rx: 8.6, rz: 6, speed: 0.3, spread: 1, wide: 1.6, tall: 1.2, size: 0.36, a: '#ffd21e', b: '#2a5cff' }));
    } else {
      for (const [x, y, z, r] of [[-5.6, -1.2, 0, 1.3], [5.4, -0.8, 1.4, 1.5], [-9.8, -0.4, 6.4, 1.6], [7.8, -0.5, 9.4, 1.6], [-3.6, -0.6, 17, 1], [3.8, -0.4, 16.8, 1], [11.4, 0.2, 17.6, 1.7], [-10, 0, 14.4, 1.6], [8.8, 0.6, 24.6, 1.6], [-8.4, -0.4, 29.6, 1.7], [8.2, -0.6, 30, 1.7]]) I(x, y, z, r, 7);
      ribs(b, geo.matrix([9.6, 0, 18.6], [0, -1.2, 0.1], 0.9)); urn(b, [-10, -0.1, 14], 1.3); urn(b, [-9.4, -0.1, 14.6], 1); chest(b, geo.matrix([8.4, 0.55, 24.2], -0.7, 0.85));
      kelp(g, [[-10.4, -0.6, 6.4, 6], [-9.6, -0.6, 7.2, 7], [12, 0, 18.2, 7], [11.2, 0, 18.6, 6], [-10.6, -0.2, 15.2, 7]]);
      g.add(jellies([[-10.4, 4.2, 19.4, 0.9], [12.4, 4.6, 16, 0.85], [-11, 5, 11, 0.7]]), laneFish = school(34, { center: [0, 4.6, 24], rx: 9, rz: 5, speed: -0.24, spread: 0.9, wide: 1.4, tall: 1.2, size: 0.36, a: '#ff5a8a', b: '#ffe9c0' }));
      oct = octopus(); g.add(oct, oct.userData.ink);
    }
    for (const m of b.build(g)) m.castShadow = [wood, clay, iron].includes(m.material);
    view.root.traverse((m) => { if ([coral, brain, blockE, rockM].includes(m.material)) m.castShadow = false; }); if (glow.length) g.add(fx.glows(glow, 0.2));
    const mine = vents.splice(0), fl = flows.splice(0), P = V(0, 0, 0);
    let was = 0;
    return {
      update(dt, t, st, v) {
        const T = G.uFogD.value.w, e = C.hole.event;
        const soon = t + v.ahead; // a player who aims sees the next seconds
        for (const { f, U, swirl } of fl) {
          const on = !f.when || (f.when[0] === '!' ? st.flags[f.when.slice(1)] === undefined : st.flags[f.when] !== undefined), s = f.rev && st.flags[f.rev] !== undefined ? -1 : 1;
          let w = on ? 1 : 0; if (f.pulse) { let u = soon / f.pulse.period + (f.pulse.phase || 0); u -= Math.floor(u); w *= u < f.pulse.duty ? 1 : 0.12; }
          U.uK.value += (w - U.uK.value) * Math.min(1, dt * 7); U.uS.value += (s - U.uS.value) * Math.min(1, dt * 2); U.uPh.value += dt * U.uS.value * (swirl ? 3.4 : 3.6) * (0.25 + 0.75 * U.uK.value);
        }
        for (const q of mine) {
          const c = q.c; let size = 1, ph;
          if (c.every) { const u = (soon + (c.phase || 0)) % c.every; if (u > c.open) size = 0.12 + 0.88 * ((u - c.open) / (c.every - c.open)) ** 1.5; ph = u > c.open ? (u - c.open) / Math.min(c.time, c.every - c.open) : 2; } else ph = (T % 4.6) / c.time;
          if (q.ride) { const r = q.ride; r.t += dt; const ball = v.balls[r.b]; if (!ball || r.t > c.time + 0.05 || !v.play_) q.ride = null; else { q.ghost.position.set(ball.x, ball.y, ball.z); q.uA.value = 1; q.ghost.scale.setScalar(0.52); size = Math.min(size, 0.1 + r.t * 0.3); } }
          if (!q.ride) { const on = ph < 1; q.uA.value = on ? Math.min(1, ph * 6) * sm(1, 0.8, ph) * 0.8 : 0; if (on) { const m = ph * ph * (3 - 2 * ph); q.curve.getPointAt(Math.min(1, m), P); q.ghost.position.set(P.x, P.y + 0.3, P.z); q.ghost.scale.setScalar(0.5); } }
          q.ghost.visible = q.uA.value > 0.01; q.main.scale.setScalar(q.S * size); q.main.position.y = c.y + q.S * size * 0.92;
        }
        if (!oct) return void v.dim(1);
        const u = oct.userData, on = st.flags[e.flag] !== undefined, near = st.round === e.round - 1, age = on ? t - st.flags[e.flag] : 0, to = on ? 1 : near ? 0.55 : 0;
        uMood.value += (to - uMood.value) * Math.min(1, dt * 2); uDread.value += ((on ? (age < 5 ? 1 : 0.6) : near ? 0.7 : 0) - uDread.value) * Math.min(1, dt * 1.5);
        const y = on ? (age < 0.5 ? -13 : mix(-13, 3.2, sm(0.4, 2.2, age))) : near ? -1.2 : -34; u.y += (y - u.y) * Math.min(1, dt * (on ? 7 : 1.6)); if (!on && !near) u.y = -34; if (near && u.y < -16) u.y = -16;
        uHide.value += ((on ? 0 : 0.94) - uHide.value) * Math.min(1, dt * 3); v.dim(on ? (age < 5 ? 0.74 : 0.88) : near ? 0.8 : 1);
        oct.visible = u.y > -30; oct.position.set(Math.sin(T * 0.4) * 0.35, u.y + Math.sin(T * 0.9) * 0.18, 38); oct.rotation.z = Math.sin(T * 0.5) * 0.02;
        u.ink.visible = on ? age < 6 || T % 12 < 5 : near;
        for (const m of [reefFish, laneFish]) m.material.uniforms.uC.value.x = m.userData.x - (on ? Math.min(60, age * age * 5) : 0); // the fish flee
        // The eyes look at the point of interest
        for (const { s, lid, e: eye, q } of u.eyes) { P.set(v.cam.x, v.cam.y, v.cam.z).sub(oct.position).sub(eye.position); s.rotation.set(Math.atan2(-P.y, -P.z) * -0.6 - 0.05, Math.atan2(-P.x, -P.z) * 0.8, 0, 'YXZ'); const bl = Math.max(0, 1 - Math.abs(((T + 0.03 * q) % 5.2) - 2.6) * 9); lid.rotation.x = -0.12 - bl * 0.9; }
        u.gl.forEach((l) => { l.material.uniforms.uC.value.setRGB(1, 0.46, 0.06).multiplyScalar(uMood.value * 0.38); });
        if (on && was < 1.7 && age >= 1.7 && age < 3) v.cam.shake = 0.45; if (on && was < 0.2 && age >= 0.2 && age < 1) v.cam.shake = 0.3; was = age;
      },
      onEvent(e, v) {
        if (e.k === 'carry') { mine[e.i].ride = { b: e.b, t: 0 }; const m = C.carries[e.i]; v.bursts.add([m.at[0], m.y + 0.4, m.at[1]], v.time, { n: 40, color: '#bff6ff', color2: '#ffffff', speed: 1.6, up: 2.4, size: 0.12, life: 0.9, bright: 1.6, gravity: false }); v.rings.add([m.at[0], m.y + 0.05, m.at[1]], { color: '#7ff0ff', r: 1.8, life: 0.6, fill: 0.6 }); }
        if (e.k === 'release') { const x = v.balls[e.b]; if (x) v.bursts.add([x.x, x.y, x.z], v.time, { n: 46, color: '#d8fbff', color2: '#8fe8ff', speed: 2.6, up: 1.6, size: 0.13, life: 0.7, bright: 2, gravity: false }); }
      }
    };
  };

  return {
    sky: SKY, skyUniforms: { uCaus, uDread }, sun: { dir: [-0.42, 1, -0.22], color: '#dcf4ff', intensity: 5.6 }, hemi: { sky: '#4aa8f0', ground: '#1c3f9a', intensity: 1.15 }, env: 0.5,
    fog: { color: '#0a5080', sunColor: '#1c8fa8', density: 0.0135, height: 0, falloff: 0.2, base: -6, start: 13, max: 0.94 },
    look: { exposure: 1.05, bloom: 0.2, contrast: 0.45, saturation: 1.14, tilt: 0.35, focus: 0.42, vignette: 0.8, grain: 0, rays: 0, shadowTint: [0.9, 0.98, 1.12], lightTint: [1.03, 1.01, 0.97] },
    debris: '#c8b8a0', splash: { color: '#8fe8ff', color2: '#ffffff', size: 0.24, bright: 1.6 },
    eventCam: { x: 0, y: 5.4, z: 20, yaw: Math.PI / 2, pitch: 0.2, dist: 29 },
    // Slow glass pads and chimes in a Lydian mode. A deep call answers from far away.
    music: {
      bpm: 84, root: 53, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 0, 4, 4, 2, 2, 5, 1],
      layers: [
        { v: 'glass', p: ['0-------4-------', '2-------6-------'], o: 1, g: 0.07, pan: -0.3 }, { v: 'pad', p: '0---------------', o: -1, g: 0.075 }, { v: 'pad', p: '4---------------', o: -1, g: 0.055 },
        { v: 'chime', p: ['..4...6...9...7.', '..7...4.....2...', '..6...9...b...9.', '......7...4.....'], o: 1, g: 0.045, pan: 0.4 }, { v: 'bass', p: '0-------..0-4---', o: -2, g: 0.15 },
        { v: 'flute', p: ['................', '................', '4-------3---2---', '0---------------'], o: 0, g: 0.08, pan: -0.2 }, { v: 'gong', p: ['0---------------', '................', '................', '................'], o: -2, g: 0.16, fix: 1 },
        { v: 'mallet', p: ['0.4.7.4.2.4.7.9.', '0.4.6.4.2.6.4.2.'], o: 0, g: 0.07, at: 1, pan: 0.2 }, { v: 'drum', p: '0.....0...0.....', o: -1, g: 0.2, at: 1 }, { v: 'shaker', p: '..0...0...0..00.', g: 0.05, at: 1 }, { v: 'wood', p: '....0..0....0...', o: 1, g: 0.05, at: 1, pan: -0.4 }
      ]
    },
    style, backdrop, decorate
  };
}
