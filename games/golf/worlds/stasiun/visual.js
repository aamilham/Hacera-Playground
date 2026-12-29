// Stasiun Antariksa: a white orbital station above a huge blue planet. Style and scenery only. Rules are in course.js.
// Signature effect: the planet. A shader bakes continents, storms, and city lights once. The sky shader lights them.
const RAD = Math.PI / 180, RHO = 40 * RAD; // radius of the planet in the sky
const v3 = (a) => `vec3(${a.map((n) => n.toFixed(4)).join()})`, unit = (a) => { const l = Math.hypot(...a); return a.map((n) => n / l); };
// Direction to the planet, and its sunlight. az: turn of the best view of a hole.
const toPlanet = (az) => { const c = Math.cos(47 * RAD); return [Math.sin(az) * c, -Math.sin(47 * RAD), Math.cos(az) * c]; }, toSun = (az) => { const x = 0.60, z = 0.42, c = Math.cos(az), s = Math.sin(az); return unit([x * c + z * s, 0.70, z * c - x * s]); };

// Tileable planet map. r: height, g: clouds, b: city lights, a: climate.
const BAKE = /* glsl */`precision highp float; varying vec2 v;
float h1(vec2 i) { vec3 q = fract(vec3(i.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 i) { float a = h1(i) * 6.2832; return vec2(cos(a), sin(a)); }
float gn(vec2 q, float P, float s) { vec2 i = floor(q), f = fract(q), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define AT(o) dot(h2(mod(i + o, P) + s), f - o)
  return mix(mix(AT(vec2(0.0)), AT(vec2(1.0, 0.0)), u.x), mix(AT(vec2(0.0, 1.0)), AT(vec2(1.0)), u.x), u.y); }
float fb(vec2 q, float P, float s) { float a = 0.0, k = 0.62; for (int i = 0; i < 8; i++) { a += gn(q * P, P, s) * k; k *= 0.53; P *= 2.0; s += 17.0; } return a; }
float town(vec2 q, float P, float s, float r) { q *= P; vec2 i = floor(q), f = fract(q); float o = 0.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 c = vec2(float(x), float(y)), k = mod(i + c, P) + s; float w = h1(k + 5.0); float e = length(f - c - vec2(h1(k), h1(k + 9.0))); o += exp(-e * e / (r * r * (0.3 + w))) * w * w; } return o; }
void main() {
  vec2 w = vec2(fb(v, 4.0, 1.0), fb(v, 4.0, 90.0)); float h = fb(v + w * 0.09, 3.0, 40.0) + 0.10 * fb(v, 24.0, 7.0);
  vec2 q = v; // storms turn the clouds
  for (int i = 0; i < 9; i++) { float n = float(i); vec2 c = vec2(h1(vec2(n, 3.0)), h1(vec2(n, 8.0))), e = fract(v - c + 0.5) - 0.5; float s = 0.028 + 0.035 * h1(vec2(n, 1.0)), a = (h1(vec2(n, 6.0)) < 0.5 ? 1.0 : -1.0) * 3.6 * exp(-dot(e, e) / (s * s)); q += mat2(cos(a), -sin(a), sin(a), cos(a)) * e - e; }
  vec2 z = vec2(fb(q, 7.0, 11.0), fb(q, 7.0, 23.0)); float big = fb(q + z * 0.05, 6.0, 60.0), mid = fb(q + z * 0.07, 17.0, 71.0), fine = fb(v + z * 0.03, 46.0, 33.0), rid = 0.5 - abs(fb(v + z * 0.05, 23.0, 81.0)) * 3.0;
  float cl = smoothstep(0.0, 0.62, big * 1.25 + mid * 0.95 + fine * 0.85 + rid * 0.10 + 0.02);
  float pop = smoothstep(0.02, 0.42, fb(v, 7.0, 130.0) + 0.12), way = smoothstep(0.018, 0.0, abs(fb(v + w * 0.02, 11.0, 140.0))) + smoothstep(0.012, 0.0, abs(fb(v, 17.0, 150.0))) * 0.7;
  float ci = town(v, 40.0, 3.0, 0.10) * 1.3 + town(v, 110.0, 50.0, 0.17) * 0.9 + town(v, 300.0, 90.0, 0.26) * 0.8 * pop + way * 0.32;
  gl_FragColor = vec4(clamp(0.5 + h, 0.0, 1.0), cl, clamp(ci * pop, 0.0, 1.0), clamp(0.5 + fb(v, 3.0, 200.0) * 1.2, 0.0, 1.0));
}`;

const SKY = /* glsl */`
uniform sampler2D uPlanet; uniform float uStorm; uniform vec3 uPc, uPs;
#define PC uPc
#define PS uPs
vec3 sky(vec3 d) {
  const float SR = ${Math.sin(RHO).toFixed(5)}, CR2 = ${(Math.cos(RHO) ** 2).toFixed(5)}; vec3 A = ${v3(unit([0.93, 0.30, 0.20]))}, B = normalize(cross(A, vec3(0.0, 1.0, 0.0))), C = cross(A, B);
  float cg = dot(d, PC), dsc = cg * cg - CR2, on = step(0.0, dsc) * step(0.0, cg);
  vec3 n = normalize(d * (cg - sqrt(max(dsc, 0.0))) - PC); float nl = dot(n, PS);
  // Space: stars, a dust band, and the sun
  float bd = dot(d, ${v3(unit([0.55, 0.62, -0.42]))}), nb = fbm(d.xy * 0.42 + d.z * 0.3), nc = nz(d.zy * 0.9 + 0.2).r, band = exp(-bd * bd * 5.0);
  float dust = smoothstep(0.62, 0.40, nz(d.xz * 0.55 + d.y * 0.4).b); vec3 c = vec3(0.0025, 0.0035, 0.010) + band * (vec3(0.085, 0.035, 0.20) * smoothstep(0.38, 0.78, nb) + vec3(0.02, 0.12, 0.17) * smoothstep(0.45, 0.78, nc) + vec3(0.20, 0.06, 0.10) * smoothstep(0.62, 0.85, nb * 0.6 + nc * 0.5)) * dust;
  c += vec3(0.85, 0.92, 1.15) * (max(stars(d, 0.012), 0.0) * 2.6 + max(stars(d.zxy * 0.71 + 0.13, 0.016 + 0.06 * band), 0.0) * 0.9);
  float m = max(dot(d, uSun), 0.0); c += vec3(1.0, 0.93, 0.82) * (pow(m, 2600.0) * 60.0 + pow(m, 220.0) * 0.55 + pow(m, 18.0) * 0.05);
  // A dust cloud and a moon on the side away from the planet
  float bk = smoothstep(0.80, -0.10, d.z) * (0.62 + 0.38 * smoothstep(0.2, -0.9, d.z)), n2 = fbm(d.xy * 0.75 + 0.4), n3 = nz(d.yx * 1.9 + n2 * 0.15).r; c += bk * dust * (vec3(0.13, 0.05, 0.26) * smoothstep(0.36, 0.72, n2) + vec3(0.03, 0.15, 0.20) * smoothstep(0.42, 0.70, n3) + vec3(0.34, 0.10, 0.14) * smoothstep(0.52, 0.78, n2 * 0.6 + n3 * 0.45));
  const vec3 MD = vec3(-0.30, -0.12, -0.94635); float mc = dot(d, MD), ms = mc * mc - 0.98901; if (mc > 0.0) { vec3 mn = normalize(d * (mc - sqrt(max(ms, 0.0))) - MD); float mk = smoothstep(0.0, 0.0006, ms), ml = clamp(dot(mn, uSun) * 1.6 + 0.05, 0.0, 1.0); c = mix(c, vec3(0.62, 0.60, 0.58) * ml * (0.55 + 0.75 * nz(mn.xy * 0.42 + 0.2).r) * (0.75 + 0.35 * smoothstep(0.05, 0.22, nz(mn.xy * 0.33).g)) + vec3(0.006, 0.010, 0.022), mk); }
  // Atmosphere outside of the disk
  float lim = max(acos(clamp(cg, -1.0, 1.0)) - ${RHO.toFixed(5)}, 0.0), dl = smoothstep(-0.12, 0.42, nl), tw = exp(-pow((nl - 0.02) / 0.13, 2.0));
  vec3 air = mix(vec3(0.10, 0.36, 1.05), vec3(1.5, 0.42, 0.10), tw * 0.75) * smoothstep(-0.22, 0.30, nl);
  c += air * (exp(-lim * 30.0) * 0.6 * (1.0 - tw * 0.6) + exp(-lim * 170.0) * 1.7) * (1.0 - on);
  // Surface
  vec2 q = vec2(atan(dot(n, B), dot(n, C)), asin(clamp(dot(n, A), -1.0, 1.0))) * ${(3 / 6.2832).toFixed(4)}; vec2 qs = q + vec2(uT * 0.00055, 0.0), qc = q + vec2(uT * 0.00095, uT * 0.0001);
  vec4 t = texture2D(uPlanet, qs); float cl = texture2D(uPlanet, qc).g; vec2 so = vec2(dot(PS, C), dot(PS, A)) * 0.0045; float sh = texture2D(uPlanet, qc + vec2(so.x, -so.y)).g, hi = texture2D(uPlanet, qs - so).r;
  cl = smoothstep(0.22, 0.95, cl); sh = smoothstep(0.22, 0.95, sh); float land = smoothstep(0.545, 0.555, t.r), relief = clamp((t.r - hi) * 14.0, -0.6, 0.8);
  vec3 sea = mix(vec3(0.004, 0.022, 0.095), vec3(0.012, 0.16, 0.26), smoothstep(0.42, 0.55, t.r));
  vec3 soil = mix(vec3(0.030, 0.075, 0.030), vec3(0.34, 0.20, 0.09), smoothstep(0.45, 0.62, t.a)); soil = mix(soil, vec3(0.30, 0.27, 0.24), smoothstep(0.66, 0.80, t.r)); soil *= 1.0 + relief;
  vec3 w = mix(sea, soil, land) * (1.0 - sh * 0.55), sunC = mix(vec3(2.3, 2.2, 2.1), vec3(2.6, 0.85, 0.28), tw * 0.85) * smoothstep(-0.06, 0.50, nl);
  vec3 base = w; w = base * sunC + (base * 0.6 + vec3(0.03)) * vec3(0.08, 0.15, 0.32); w += sunC * pow(max(dot(reflect(d, n), PS), 0.0), 42.0) * vec3(0.9, 0.85, 0.75) * (1.0 - land) * (1.0 - cl) * 0.45;
  float puff = 0.75 + 0.5 * clamp((cl - sh) * 2.0, -0.5, 0.7); w = mix(w, vec3(0.50, 0.53, 0.58) * sunC * puff + vec3(0.012, 0.018, 0.040) * (0.5 + cl), cl);
  w += (vec3(1.9, 0.95, 0.32) * t.b * t.b * 3.2 + vec3(0.6, 0.24, 0.06) * t.b * 0.34) * land * (1.0 - cl * 0.8) * smoothstep(0.10, -0.16, nl);
  float lp = pow(1.0 - max(-dot(n, d), 0.0), 2.6); w = mix(w, air * 1.15, clamp(lp * 0.95 + 0.05 * dl, 0.0, 1.0)); w += air * pow(lp, 5.0) * 1.2;
  return mix(c, w, on);
}`;

function bakePlanet(THREE, renderer, n) {
  const rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false }), sc = new THREE.Scene(), was = renderer.getRenderTarget();
  const m = new THREE.ShaderMaterial({ depthTest: false, vertexShader: 'varying vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: BAKE });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; sc.add(q);
  renderer.setRenderTarget(rt); renderer.render(sc, new THREE.Camera());
  // Keep a copy in memory, so that the browser can restore it after a lost graphics context
  const px = new Uint8Array(n * n * 4); renderer.readRenderTargetPixels(rt, 0, 0, n, n, px); renderer.setRenderTarget(was);
  rt.dispose(); m.dispose(); q.geometry.dispose();
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// Hull plates of different sizes. x: distance to the nearest seam, y: random value of the plate.
const PANEL = /* glsl */`
float hs(vec2 i) { return fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 plate(vec2 q, float s) { q /= s; vec2 i = floor(q), f = fract(q), z = vec2(s); float h = hs(i); if (h < 0.34) { f.x *= 2.0; i.x += floor(f.x) * 0.37; f.x = fract(f.x); z.x *= 0.5; } else if (h < 0.62) { f.y *= 2.0; i.y += floor(f.y) * 0.37; f.y = fract(f.y); z.y *= 0.5; } vec2 e = min(f, 1.0 - f) * z; return vec2(min(e.x, e.y), hs(i + 7.3)); }`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, rand, view: V } = k, TAU = Math.PI * 2;
  const uPc = { value: new THREE.Vector3(...toPlanet(-0.1)) }, uPs = { value: new THREE.Vector3(...toSun(0)) };
  const uAlarm = { value: 0 }, uStorm = { value: 0 }, uPlanet = { value: bakePlanet(THREE, V.renderer, 1536) };
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const CY = '#35dcff', OR = '#ff7a1c', LO = '#ffb05a', VI = '#9a6cff', WHITE = '#e6ebf2';

  // ---------- Materials ----------
  const RIM = ['#6fb4ff', 0.55, 2.6], OWN = { vpars: 'varying vec3 vLp, vLo;', vert: 'vLp = position; vLo = normal;' };
  const PLATES = `vec3 an = abs(vLo); vec2 hp = an.y > max(an.x, an.z) ? vLp.xz : an.x > an.z ? vLp.zy : vLp.xy; float cd = length(vWp - cameraPosition), far = smoothstep(9.0, 34.0, cd);`;
  // Light of the planet on everything that looks down
  const BLUE = 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.05, 0.10, 0.20) * sat(0.45 - wn.y * 0.65) * uDark.x;';
  const hull = mat({ color: '#ffffff', vertexColors: true, roughness: 0.42, metalness: 0.05, envMapIntensity: 0.9, rim: RIM, ...OWN, pars: `varying vec3 vLp, vLo; ${PANEL}`,
    surf: `${PLATES} vec2 pl = plate(hp + 0.17, 0.92); float seam = smoothstep(0.022 + cd * 0.0012, 0.004, pl.x) * (1.0 - far * 0.7), gr = nz(vLp.xz * 0.21 + vLp.y * 0.17).b;
      diffuseColor.rgb *= (0.90 + 0.16 * (pl.y - 0.5)) * (0.86 + 0.24 * gr); diffuseColor.rgb *= 1.0 - seam * 0.62; roughnessFactor = mix(0.34, 0.62, gr * 0.6 + pl.y * 0.4); ${BLUE}` });
  const dark = mat({ color: '#ffffff', vertexColors: true, roughness: 0.5, metalness: 0.55, envMapIntensity: 1.1, rim: RIM, ...OWN, pars: `varying vec3 vLp, vLo; ${PANEL}`,
    surf: `${PLATES} vec2 pl = plate(hp, 0.46); float seam = smoothstep(0.02 + cd * 0.0012, 0.003, pl.x) * (1.0 - far); diffuseColor.rgb *= (0.8 + 0.45 * pl.y) * (1.0 - seam * 0.5); ${BLUE}` });
  const foil = mat({ color: '#f0a63a', vertexColors: true, roughness: 0.28, metalness: 1, envMapIntensity: 1.7, rim: ['#ffd890', 0.6, 2.2], ...OWN, pars: 'varying vec3 vLp, vLo;',
    surf: 'float f1 = nz(vLp.xy * 0.55 + vLp.z * 0.41).g, f2 = nz(vLp.zy * 0.8 + vLp.x * 0.5).g; normal = normalize(normal + (viewMatrix * vec4(f1 - 0.4, f2 - 0.4, f1 - f2, 0.0)).xyz * 0.75); totalEmissiveRadiance += diffuseColor.rgb * 0.06;' });
  const pane = mat({ color: '#0a1626', vertexColors: true, roughness: 0.08, metalness: 0.4, envMapIntensity: 2.2, rim: ['#8fd0ff', 0.8, 2.4] });
  // Everything that shines: the vertex color is the light color.
  const lamp = fxMat({ uniforms: { uAlarm }, transparent: false, depthWrite: true, side: THREE.FrontSide, vertexColors: true, fog: false, vpars: 'varying vec3 vK;', pars: 'varying vec3 vK; uniform float uAlarm;', vert: 'vK = color.rgb;', frag: 'float al = pow(0.5 + 0.5 * sin(uT * 7.0 + vWp.z * 0.35), 2.0); col = mix(vK * vK * 2.6, vec3(4.2, 0.55, 0.06) * (0.12 + al), uAlarm);' });
  const holo = fxMat({ transparent: false, depthWrite: true, side: THREE.FrontSide, vertexColors: true, fog: false, vpars: 'varying vec3 vK;', pars: 'varying vec3 vK;', vert: 'vK = color.rgb;', frag: 'float wv = pow(0.5 + 0.5 * sin(vWp.z * 0.9 + vWp.x * 0.5 - uT * 2.2), 6.0); col = vK * vK * (1.15 + 1.9 * wv);' });
  // Breakable wall: air leaks through glowing cracks
  const broken = mat({ color: '#dfe5ec', vertexColors: true, roughness: 0.5, rim: RIM, ...OWN, pars: `varying vec3 vLp, vLo; ${PANEL}
      float crack(vec2 q, float n, float s) { float l = length(q), a = atan(q.y, q.x) / 6.2832 * n + (nz(vec2(l * 0.55, s)).b - 0.5) * 1.5 + s; float w = abs(fract(a) - 0.5) * l * 6.2832 / n, e = 0.35 + 0.65 * hs(vec2(floor(a), s * 9.0)); return w + step(e * 1.25, l) + 0.018 * l; }`,
    surf: `vec2 hq = vec2(vLp.x, vLp.y - 0.5); vec2 pl = plate(vec2(vLp.x, vLp.y) + 0.4, 0.9); float c1 = min(crack(hq + vec2(0.55, 0.06), 9.0, 0.31), crack(hq - vec2(0.72, -0.10), 8.0, 0.77)), ck = smoothstep(0.034, 0.012, c1), so = smoothstep(0.20, 0.0, c1);
      float hole = min(length(hq + vec2(0.55, 0.06)), length(hq - vec2(0.72, -0.10))); ck = max(ck, smoothstep(0.10, 0.07, hole + (nz(hq * 1.7).b - 0.5) * 0.09)); diffuseColor.rgb *= (1.0 - so * 0.6) * (1.0 - ck) * (0.9 + 0.2 * pl.y) * (1.0 - 0.5 * smoothstep(0.02, 0.006, pl.x)); totalEmissiveRadiance += vec3(0.20, 0.85, 1.25) * ck * (1.3 + 0.8 * sin(uT * 4.0 + vLp.x * 5.0));` });
  const green = mat({ color: '#ffffff', vertexColors: true, roughness: 0.9, rim: ['#c8ffb0', 0.3, 2.4], surf: 'totalEmissiveRadiance += diffuseColor.rgb * 0.22;' });
  const cell = mat({ color: '#ffffff', vertexColors: true, roughness: 0.18, metalness: 0.5, envMapIntensity: 1.5, vpars: 'varying vec2 vC;', vert: 'vC = uv;', pars: 'varying vec2 vC;',
    surf: `vec2 cq = vC, ci = abs(fract(cq) - 0.5), cb = abs(fract(cq * 0.25) - 0.5); float aa = clamp(length(vWp - cameraPosition) * 0.004, 0.02, 0.4), ln = smoothstep(0.47 - aa, 0.5, max(ci.x, ci.y)), lb = smoothstep(0.482 - aa * 0.25, 0.5, max(cb.x, cb.y)); float ry = nz((floor(cq * 0.25) + 0.5) * 0.173).a;
      diffuseColor.rgb = mix(vec3(0.012, 0.045, 0.21) * (0.7 + 0.8 * ry), vec3(0.24, 0.34, 0.52), max(ln * 0.55, lb)); totalEmissiveRadiance += vec3(0.0, 0.03, 0.12) * (0.6 + ry) * uDark.x;` });

  const DECK = `float cd = length(vWp - cameraPosition), far = smoothstep(8.0, 30.0, cd); vec2 pl = plate(vWp.xz + vec2(0.75, 0.3), 1.5); float g1 = nz(vWp.xz * 0.045).r, g2 = nz(vWp.xz * 0.37).b, aw = 0.0016 * cd;
      float seam = smoothstep(0.018 + aw, 0.006, pl.x), lip = smoothstep(0.045 + aw, 0.03, pl.x) - seam;
      vec3 dk = mix(vec3(0.160, 0.182, 0.228), vec3(0.225, 0.250, 0.300), pl.y) * (0.84 + 0.32 * g1) * (0.93 + 0.14 * g2);
      dk = mix(dk, dk * vec3(1.24, 1.25, 1.27), step(0.90, pl.y)); dk = mix(dk, dk * vec3(0.72, 0.84, 1.02), step(pl.y, 0.09)); float shn = pow(1.0 - sat(dot(normalize(cameraPosition - vWp), vec3(0.0, 1.0, 0.0))), 4.0); totalEmissiveRadiance += vec3(0.02, 0.06, 0.13) * shn * uDark.x;
      vec2 gd = abs(fract(vWp.xz * 6.0) - 0.5); float grip = step(0.72, pl.y) * smoothstep(0.17, 0.10, length(gd)) * step(0.13, pl.x) * (1.0 - smoothstep(6.0, 15.0, cd)); dk *= 1.0 + grip * 0.35;
      dk = mix(dk, dk * 0.36, seam); dk += lip * 0.035 * (1.0 - far); diffuseColor.rgb = dk; roughnessFactor = mix(0.74, 0.90, g2); metalnessFactor = 0.0;`;
  // Hologram border: a fine line, short ticks, and a light that runs along the edge
  const BORDER = `float ln = smoothstep(0.030 + aw, 0.010, abs(de - 0.30)), tk = step(fract((vWp.x + vWp.z) * 1.6), 0.5) * smoothstep(0.075, 0.055, abs(de - 0.17)); float run = pow(0.5 + 0.5 * sin((vWp.x * 0.7 + vWp.z) * 0.8 - uT * 2.0), 8.0);
      totalEmissiveRadiance += vec3(0.05, 0.62, 0.85) * (ln * (0.75 + run * 2.2) + tk * 0.16 + smoothstep(0.55, 0.0, de) * 0.045);`;
  const deck = floorMat({ color: '#ffffff', roughness: 0.5, envMapIntensity: 0.75, pars: PANEL, surf: DECK + BORDER });
  // Ramp: chevrons run to the edge of the gap
  const ramp = floorMat({ color: '#ffffff', roughness: 0.5, envMapIntensity: 0.75, pars: PANEL, surf: `${DECK} diffuseColor.rgb = dk * vec3(0.66, 0.62, 0.95);
      float cv = fract((vWp.z + min(dw, 1.4) * 0.8) * 1.05 - uT * 1.4), ch = smoothstep(0.0, 0.05, cv) * smoothstep(0.42, 0.36, cv) * smoothstep(0.30, 0.42, dw); totalEmissiveRadiance += vec3(0.42, 0.20, 1.45) * (ch * (0.8 + 0.2 * sin(vWp.z * 80.0)) * 1.3 + smoothstep(0.5, 0.0, dw) * 0.12);` });
  // Glass floor: thin seams, slow reflections, and a light grid
  const glassF = fxMat({ depthWrite: true, side: THREE.FrontSide, frag: `vec3 R = reflect(-V, normalize(vN)); float fr = pow(1.0 - sat(V.y), 3.0), cd = length(vWp - cameraPosition); vec2 q = abs(fract(vWp.xz / vec2(0.7, 0.625) + vec2(0.0, -0.36)) - 0.5); float ln = smoothstep(0.47 - cd * 0.0012, 0.492, max(q.x, q.y));
      float gl = smoothstep(0.46, 0.60, nz(vec2(R.x * 0.5 + vWp.x * 0.05, R.z * 0.35 + vWp.z * 0.04)).r); col = mix(vec3(0.035, 0.12, 0.20), vec3(0.45, 0.85, 1.0), ln * 0.55 + gl * 0.35 + fr * 0.5); col += pow(sat(dot(R, uFogC.xyz)), 60.0) * vec3(3.0); alpha = sat(0.42 + ln * 0.4 + gl * 0.16 + fr * 0.3);` });
  // Bridge of light
  const light = fxMat({ depthWrite: true, side: THREE.FrontSide, frag: `vec2 q = vWp.xz * 2.2; vec2 a = mod(q, vec2(1.0, 1.732)) - vec2(0.5, 0.866), b = mod(q - vec2(0.5, 0.866), vec2(1.0, 1.732)) - vec2(0.5, 0.866), h = dot(a, a) < dot(b, b) ? a : b; float cd = length(vWp - cameraPosition), hx = max(abs(h.x), dot(abs(h), vec2(0.5, 0.866))), ln = smoothstep(0.41 - cd * 0.004, 0.49, hx);
      float w = pow(0.5 + 0.5 * sin(vWp.z * 1.3 - uT * 3.4), 10.0), sc = 0.9 + 0.1 * sin(vWp.z * 60.0 - uT * 6.0); col = mix(vec3(0.02, 0.17, 0.26), vec3(0.16, 0.95, 1.25), ln * (0.35 + w)) * sc; alpha = 0.72 + 0.2 * ln;` });

  // ---------- Shapes ----------
  const Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), A3 = (a) => new THREE.Vector3(...a);
  const cyls = Object.fromEntries([5, 8, 14].map((n) => [n, geo.cyl(1, 1, 1, n)])), boxes = new Map();
  const box = (w, h, d, c = 0.04) => { const q = [w, h, d, c].map((n) => Math.round(n * 200) / 200), id = q.join(); if (!boxes.has(id)) boxes.set(id, geo.box(...q)); return boxes.get(id); };
  const rod = (b, m, p, q, r, tint = WHITE, n = 5) => { const a = A3(p), e = A3(q).sub(a), l = e.length(); b.add(cyls[n], m, new THREE.Matrix4().compose(a, Q.setFromUnitVectors(Y, e.divideScalar(l)), new THREE.Vector3(r, l, r)), 0, 1, tint); };
  // A child batch: shapes in local coordinates, placed with one matrix
  const at = (b, pos, rot = 0, sc = 1) => { const M = geo.matrix(pos, rot, sc); return { add: (g, m, p, r, s, t) => b.add(g, m, M.clone().multiply(p?.isMatrix4 ? p : geo.matrix(p, r, s)), 0, 1, t) }; };
  // Closed shape below a convex outline. rings: [scale, y] from top to bottom
  const loft = (poly, rings) => {
    const c = poly.reduce((a, q) => [a[0] + q[0] / poly.length, a[1] + q[1] / poly.length], [0, 0]), R = rings.map(([s, y]) => poly.map((q) => [c[0] + (q[0] - c[0]) * s, y, c[1] + (q[1] - c[1]) * s])), pos = [], n = poly.length;
    for (let r = 0; r < R.length - 1; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; pos.push(...R[r][i], ...R[r][j], ...R[r + 1][j], ...R[r][i], ...R[r + 1][j], ...R[r + 1][i]); }
    const L = R[R.length - 1]; for (let i = 1; i + 1 < n; i++) pos.push(...L[0], ...L[i], ...L[i + 1]);
    return geo.fromTris(pos);
  };
  const truss = (b, a, c, w, { m = dark, tint = '#b8c2d0', r = 0.035 } = {}) => {
    const e = A3(c).sub(A3(a)), l = e.length(), n = Math.max(1, Math.round(l / (w * 1.15))); e.divideScalar(l); const s = new THREE.Vector3().crossVectors(e, Math.abs(e.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : Y).normalize(), u = new THREE.Vector3().crossVectors(s, e);
    const P = (t, i) => A3(a).addScaledVector(e, l * t).addScaledVector(s, (i === 0 || i === 3 ? -1 : 1) * w / 2).addScaledVector(u, (i < 2 ? -1 : 1) * w / 2).toArray();
    for (let i = 0; i < 4; i++) rod(b, m, P(0, i), P(1, i), r, tint);
    for (let j = 0; j <= n; j++) for (let i = 0; i < 4; i++) { rod(b, m, P(j / n, i), P(j / n, (i + 1) % 4), r * 0.8, tint); if (j < n) rod(b, m, P(j / n, (i + j) % 2 ? i : (i + 1) % 4), P((j + 1) / n, (i + j) % 2 ? (i + 1) % 4 : i), r * 0.7, tint); }
  };
  // Solar wing along local x: two blankets of cells beside a mast
  const wing = (b, pos, rot, len, w = 1.9) => {
    const L = at(b, pos, rot), n = Math.max(1, Math.round(len / 2.6)), q = len / n;
    L.add(box(len, 0.12, 0.14), dark, [len / 2, -0.06, 0], 0, 1, '#d8dde6');
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(q - 0.12, w).toNonIndexed(), uv = g.attributes.uv; g.rotateX(-Math.PI / 2); for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 8, uv.getY(j) * 8);
      const x = (i + 0.5) * q, z = s * (w / 2 + 0.16); L.add(g, cell, [x, 0.045, z]); L.add(box(q - 0.06, 0.06, w + 0.06, 0.015), dark, [x, -0.03, z], 0, 1, '#c9a45e');
    }
  };
  const moduleP = [[0, 0], [0.42, 0], [0.5, 0.1], [0.5, 0.3], [0.94, 0.62], [1, 0.72], [1, 0.95], [1.045, 0.97], [1.045, 1.07], [1, 1.09]];
  // Cylinder module along local +x. r: radius, len: length
  const pod = (b, pos, rot, r, len, { m = hull, tint = WHITE, band = OR, lit = 0.6 } = {}) => {
    const L = at(b, pos, rot), n = len / r, half = moduleP.map(([a, y]) => [a * r, y * r]), prof = [...half, ...half.map(([a, y]) => [a, len - y]).reverse()], T = (y, a, q = 1.02) => [y, Math.cos(a) * r * q, Math.sin(a) * r * q];
    L.add(geo.lathe(prof, 22, 0.5), m, [0, 0, 0], [0, 0, -Math.PI / 2], 1, tint);
    for (const y of [0.32, 0.68]) L.add(geo.torus(r * 1.012, r * 0.05, 26, 5), m === foil ? dark : hull, [len * y, 0, 0], [0, 0, Math.PI / 2], 1, y < 0.5 ? band : '#9aa6b8');
    for (let i = 0; i < 10; i++) { const a = 0.35 + i * 0.63, y = len * (0.42 + (i % 3) * 0.1); if (rand() < lit) L.add(box(0.24 * r, 0.03, 0.2 * r, 0.01), lamp, T(y, a), [a, 0, 0], 1, i % 4 ? '#ffd79a' : '#9fe8ff'); }
    for (const a of [0.2, 1.8, 3.6, 5]) rod(L, dark, T(len * 0.2, a, 1.05), T(len * 0.8, a, 1.05), 0.03 * r + 0.012, '#c4ccd8');
    if (n > 3) { L.add(box(0.5 * r, 0.34 * r, 0.6 * r, 0.05), dark, [len * 0.55, r * 0.9, 0], 0, 1, '#8792a6'); }
  };
  const dish = (b, pos, rot, r, tint = WHITE) => {
    const L = at(b, pos, rot); L.add(geo.lathe([[0.05, 0], [0.5, 0.1], [0.86, 0.32], [1, 0.52], [0.98, 0.54], [0.84, 0.36], [0.48, 0.14], [0, 0.05]].map((q) => [q[0] * r, q[1] * r]), 22, 0.9), hull, [0, 0, 0], 0, 1, tint);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; rod(L, dark, [Math.cos(a) * r * 0.86, r * 0.42, Math.sin(a) * r * 0.86], [0, r * 0.95, 0], 0.02 * r + 0.008, '#c4ccd8'); }
    L.add(cyls[8], hull, [0, r * 0.86, 0], 0, [r * 0.09, r * 0.16, r * 0.09], OR); L.add(cyls[8], dark, [0, -r * 0.3, 0], 0, [r * 0.12, r * 0.34, r * 0.12], '#a8b2c0');
  };
  const crate = (b, p, turn, s, tint = OR) => { const L = at(b, p, turn, s); L.add(box(1, 0.8, 0.8, 0.07), hull, [0, 0, 0], 0, 1, tint); for (const x of [-0.36, 0.36]) L.add(box(0.1, 0.86, 0.86, 0.03), dark, [x, -0.03, 0], 0, 1, '#586374'); L.add(box(0.3, 0.18, 0.02, 0.005), lamp, [0, 0.42, -0.41], 0, 1, '#9fe8ff'); };
  // Jointed robot arm through points. Bands in orange, a claw at the end
  const arm = (b, pts, r = 0.2) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1], e = A3(q).sub(A3(p)), M = (t) => A3(p).addScaledVector(e, t).toArray();
      rod(b, hull, M(0.06), M(0.94), r, WHITE, 14); rod(b, hull, M(0.16), M(0.22), r * 1.12, OR, 14); rod(b, hull, M(0.78), M(0.84), r * 1.12, OR, 14); rod(b, dark, M(0.3), M(0.7), r * 1.03, '#7f8a9e', 8);
      b.add(geo.ball(r * 1.5, 14, 10), dark, q, 0, 1, '#9aa5b6'); b.add(geo.ball(r * 1.5, 14, 10), dark, p, 0, 1, '#9aa5b6');
    }
    const e = pts[pts.length - 1]; for (let i = 0; i < 3; i++) { const a = i * 2.094; rod(b, dark, e, [e[0] + Math.cos(a) * r * 1.8, e[1] - r * 2, e[2] + Math.sin(a) * r * 1.8], r * 0.28, OR); rod(b, dark, [e[0] + Math.cos(a) * r * 1.8, e[1] - r * 2, e[2] + Math.sin(a) * r * 1.8], [e[0] + Math.cos(a) * r * 1.2, e[1] - r * 3.6, e[2] + Math.sin(a) * r * 1.2], r * 0.24, '#dfe5ee'); }
  };
  // Shuttle along local +x, about 9 units long
  const shuttle = (b, pos, rot, s = 1) => {
    const L = at(b, pos, rot, s), body = geo.paint(geo.lathe([[0, 0], [0.3, 0.05], [0.62, 0.35], [0.92, 1.1], [1.06, 2.1], [1.1, 3.2], [1.1, 7.4], [1.0, 8.1], [0.9, 8.15], [0, 8.1]], 28, 0.7).rotateZ(-Math.PI / 2), (x, y, z, nx, ny) => (y < -0.28 || x < 0.24 ? [0.10, 0.11, 0.14] : 1));
    L.add(body, hull, [0, 0, 0], 0, [1, 0.95, 1]);
    const wg = geo.extrude([[3.2, 0.9], [6.2, 3.4], [7.9, 3.6], [7.9, 0.9]], 0.16, 0.05).rotateX(Math.PI / 2);
    for (const z of [1, -1]) { L.add(wg, hull, [0, -0.5, 0], 0, [1, 1, z], '#dfe5ec'); L.add(box(1.4, 0.05, 2.2, 0.02), hull, [7.3, -0.46, z * 2.3], 0, 1, OR); L.add(geo.ball(0.42, 16, 10), hull, [7.2, 0.72, z * 0.62], 0, [2.3, 1, 1]); L.add(geo.lathe([[0.12, 0], [0.2, 0.1], [0.34, 0.5], [0.3, 0.5], [0, 0.2]], 14), dark, [8.05, 0.7, z * 0.62], [0, 0, -Math.PI / 2], 0.8, '#5a6476'); }
    L.add(geo.extrude([[5.9, 0.9], [7.3, 3.1], [8.3, 3.1], [7.9, 0.9]], 0.14, 0.05), hull, [0, 0, 0], 0, 1, '#e4e9f0'); L.add(geo.extrude([[7.0, 2.45], [7.4, 3.0], [8.2, 3.0], [8.1, 2.45]], 0.2, 0.02), hull, [0, 0, 0], 0, 1, OR);
    for (const [y, z] of [[0.45, 0], [-0.25, 0.42], [-0.25, -0.42]]) L.add(geo.lathe([[0.16, 0], [0.26, 0.15], [0.46, 0.75], [0.42, 0.75], [0, 0.2]], 16), dark, [8.05, y, z], [0, 0, -Math.PI / 2], 1, '#4a5364');
    for (const a of [-0.75, -0.26, 0.26, 0.75]) L.add(box(0.34, 0.05, 0.3, 0.02), pane, [1.42, Math.cos(a) * 0.86, Math.sin(a) * 0.95], [a, 0, 0.42]);
    for (const z of [1, -1]) { L.add(box(3.6, 0.09, 0.05, 0.02), hull, [5.0, 0.2, z * 1.09], 0, 1, OR); L.add(box(3.4, 0.03, 0.04, 0.01), dark, [4.6, 0.92, z * 0.42], 0, 1, '#6b7688'); }
  };
  // Satellite: a gold body with two wings and a dish
  const satellite = (b, pos, rot, s = 1) => {
    const L = at(b, pos, rot, s); L.add(box(2, 2.6, 2, 0.16), foil, [0, -1.3, 0]); L.add(box(2.2, 0.22, 2.2, 0.05), hull, [0, 1.3, 0]); L.add(box(2.2, 0.22, 2.2, 0.05), hull, [0, -1.5, 0]); L.add(box(1.1, 0.7, 0.1, 0.03), hull, [0, -0.3, -1.03], 0, 1, OR);
    for (const x of [1, -1]) { rod(L, dark, [x, 0, 0], [x * 2.2, 0, 0], 0.09, '#c4ccd8'); wing(L, [x * 2.1, 0, 0], [-1.1, x > 0 ? 0 : Math.PI, 0], 8, 1.5); }
    dish(L, [0, 2.2, 0], [-0.6, 0, 0.2], 1.3); for (const [x, z] of [[0.6, -1.02], [-0.6, -1.02]]) L.add(box(0.2, 0.1, 0.08, 0.02), lamp, [x, 0.9, z], 0, 1, '#9fe8ff');
  };
  const astronaut = () => {
    const g = new THREE.Group(), b = new geo.Batch(), limb = (pts, r) => b.add(geo.tube(pts, r, 8, 8), hull);
    b.add(geo.ball(0.3, 16, 12), hull, [0, 0.72, 0]); b.add(geo.ball(0.255, 16, 12), foil, [0, 0.73, -0.1], 0, [0.95, 0.85, 0.92]); b.add(box(0.56, 0.66, 0.4, 0.13), hull, [0, -0.02, 0]); b.add(box(0.6, 0.74, 0.3, 0.08), hull, [0, -0.02, 0.32], 0, 1, '#c8d0dc'); b.add(box(0.3, 0.2, 0.08, 0.02), dark, [0, 0.28, -0.22], 0, 1, '#566072'); b.add(box(0.06, 0.05, 0.03, 0.01), lamp, [0.08, 0.36, -0.27], 0, 1, LO);
    limb([[0.3, 0.5, 0], [0.62, 0.42, -0.14], [0.78, 0.72, -0.36]], 0.115); limb([[-0.3, 0.5, 0], [-0.6, 0.2, -0.08], [-0.66, 0.02, -0.42]], 0.115); limb([[0.16, 0.02, 0], [0.24, -0.42, -0.2], [0.2, -0.82, 0.05]], 0.14); limb([[-0.16, 0.02, 0], [-0.22, -0.46, -0.04], [-0.3, -0.84, 0.26]], 0.14);
    for (const [x, y, z] of [[0.79, 0.76, -0.4], [-0.67, -0.01, -0.47]]) { b.add(geo.ball(0.135, 12, 9), hull, [x, y, z], 0, [1, 1.1, 1], '#c8d0dc'); b.add(geo.ball(0.06, 8, 6), hull, [x - 0.09, y + 0.05, z - 0.08], 0, [1, 1.5, 1], '#c8d0dc'); }
    for (const [x, y, z, a] of [[0.2, -1.0, 0.0, 0.1], [-0.31, -1.0, 0.27, 0.7]]) b.add(box(0.27, 0.24, 0.42, 0.08), hull, [x, y, z], [a, 0, 0], 1, '#b9c3d1');
    b.add(geo.torus(0.24, 0.045, 18, 6), dark, [0, 0.52, 0], 0, 1, '#8d99ad'); b.add(box(0.5, 0.05, 0.42, 0.02), hull, [0, 0.1, -0.005], 0, 1.03, OR);
    for (const [x, y, z] of [[0.24, -0.4, -0.18], [-0.22, -0.44, -0.03], [0.62, 0.43, -0.13], [-0.59, 0.2, -0.08]]) b.add(geo.torus(0.13, 0.03, 14, 5), hull, [x, y, z], 0, 1, OR);
    b.build(g, { cast: false }); return g;
  };

  // ---------- Holograms ----------
  const volume = (U, vi) => fxMat({ add: true, fog: false, uniforms: U, pars: 'uniform float uK; uniform vec3 uH;', frag: `vec2 q = vUv, e = min(q, 1.0 - q); float y = vWp.y, sc = 0.6 + 0.4 * sin(y * 26.0 - uT * 3.0), ed = smoothstep(0.012, 0.0, e.x) + smoothstep(0.02, 0.0, e.y) * 0.8, n = nz(vec2(dot(vWp.xz, vec2(0.09)), y * 0.09 - uT * 0.03)).r;
      float hx = smoothstep(0.55, 0.8, nz(vec2(dot(vWp.xz, vec2(0.05)), y * 0.05 - uT * 0.05)).b); alpha = (0.030 + 0.075 * n * n + 0.05 * hx) * sc * (1.0 - smoothstep(0.35, 1.0, q.y)) + ed * 0.10; alpha *= uK * smoothstep(1.0, 6.0, length(vWp - cameraPosition)); col = uH * ${vi};` });
  // Rings of light in the flight path. list: [position, rotation]
  const ringG = geo.torus(0.95, 0.02, 48, 6).rotateX(Math.PI / 2), ringM = fxMat({ transparent: false, depthWrite: true, fog: false, uniforms: { uH: { value: new THREE.Color(VI) } }, pars: 'uniform vec3 uH;', frag: 'col = uH * (1.7 + 3.4 * pow(0.5 + 0.5 * sin(uT * 3.2 - vWp.z * 0.45), 8.0));' });
  const hoops = (g, list) => { const q = new geo.Batch(); for (const [p, r, s] of list) q.add(ringG, ringM, p, r, s); q.build(g, { cast: false }); };

  const style = {
    floor: (surf, f) => ({ landas: ramp, kaca: glassF, cahaya: light }[f.kind] || deck), side: null,
    colors: { cup: '#a8f3ff', flag: '#ff7a1c', portal: ['#35dcff', '#9a6cff'], coin: '#ffd23c', danger: '#ff6a1a' },
    // Outer wall of the station: a white plate, a band with pipes and lamps, and a grey plate
    edge(b, e) {
      const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], dz = e.b[2] - e.a[2], len = Math.hypot(dx, dz); if (len < 0.08) return;
      const ang = -Math.atan2(dz, dx), til = Math.atan2(dy, len), front = e.nz < -0.99 && e.a[2] === -2, n = front ? 3 : Math.max(1, Math.round(len / 1.5)), L = len / n, kind = e.f.kind, P = (t, o, y) => [e.a[0] + dx * t + e.nx * o, e.a[1] + dy * t + y, e.a[2] + dz * t + e.nz * o];
      if (kind === 'cahaya') { b.add(box(len, 0.05, 0.05, 0.015), holo, P(0.5, 0.02, -0.07), [0, ang, til], 1, CY); return; }
      if (kind === 'kaca') { b.add(box(len, 0.2, 0.12, 0.03), hull, P(0.5, 0.05, -0.22), [0, ang, til], 1, '#cfd7e2'); return; }
      const thin = e.f.rail === false;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, o = e.open ? 0.05 : 0.13, w = e.open ? 0.12 : 0.28;
        if (thin) { b.add(box(L - 0.02, 0.24, 0.12, 0.04), hull, P(t, 0.05, -0.27), [0, ang, til], 1, i % 2 ? WHITE : '#c9d2de'); b.add(box(L * 0.4, 0.04, 0.03, 0.01), lamp, P(t, 0.115, -0.18), [0, ang, til], 1, LO); continue; }
        b.add(box(L - 0.012, 0.2, w, 0.03), hull, P(t, o, -0.22), [0, ang, til], 1, WHITE);
        b.add(box(L + 0.02, 0.24, 0.12, 0.02), dark, P(t, o - 0.08, -0.42), [0, ang, til], 1, '#3a4457');
        b.add(box(L - 0.02, 0.62, w * 0.94, 0.035), hull, P(t, o - 0.01, -1.0), [0, ang, til], 1, pick(['#d3dae4', '#e2e7ee', '#c3ccd9', '#d9dfe8']));
        if (rand() < 0.62) b.add(box(L * 0.52, 0.07, 0.05, 0.02), lamp, P(t, o, -0.34), [0, ang, til], 1, pick(['#ffd79a', '#ffd79a', '#7fe4ff', LO])); else rod(b, hull, P(t - 0.42 / n, o + 0.03, -0.31), P(t + 0.42 / n, o + 0.03, -0.31), 0.045, OR);
        // Hatch, vent, or a stripe on the big plate
        const h = front ? (i === 1 ? 1 : 0.6) : rand(), f = o + w * 0.47;
        if (L > 0.9 && h < 0.3) for (let j = 0; j < 4; j++) b.add(box(0.5, 0.045, 0.03, 0.01), dark, P(t, f, -0.86 + j * 0.1), [0, ang, til], 1, '#39435a'); else if (L > 0.9 && h < 0.5) { b.add(box(0.44, 0.44, 0.04, 0.015), hull, P(t, f, -0.92), [0, ang, til], 1, '#aab6c7'); b.add(box(0.2, 0.035, 0.05, 0.01), hull, P(t, f + 0.02, -0.7), [0, ang, til], 1, OR); } else if (h < 0.68) b.add(box(L - 0.1, 0.07, 0.03, 0.01), hull, P(t, f, -0.93), [0, ang, til], 1, OR);
      }
      if (len > 1.2 && !e.open) rod(b, dark, P(0, 0.12, -1.08), P(1, 0.12, -1.08), 0.06, '#8d99ad');
    },
    under(b, f, i, off, mover) {
      if (mover || ['cahaya', 'kaca'].includes(f.kind)) return;
      const c = f.poly.reduce((a, p) => [a[0] + p[0] / f.poly.length, a[1] + p[1] / f.poly.length], [0, 0]), y = f.y + f.sx * (c[0] - f.ox) + f.sz * (c[1] - f.oz), size = Math.abs(f.poly.reduce((s, a, j) => { const q = f.poly[(j + 1) % f.poly.length]; return s + a[0] * q[1] - q[0] * a[1]; }, 0)) / 2;
      if (f.rail === false) { b.add(loft(f.poly, [[1, y - 0.12], [0.8, y - 0.5]]), dark, [0, 0, 0], 0, 1, '#59657a'); return; }
      b.add(loft(f.poly, size > 9 ? [[1, y - 0.95], [0.94, y - 1.3], [0.72, y - 1.95]] : [[1, y - 0.95], [0.8, y - 1.35]]), dark, [0, 0, 0], 0, 1, '#66728a');
      if (size > 14) { b.add(loft(f.poly, [[0.5, y - 1.85], [0.44, y - 2.5]]), hull, [0, 0, 0], 0, 1, '#aab5c6'); }
    },
    // White curb with a cyan light, and an orange handrail above it
    rail(b, s, len, ang, mid, til) {
      if (len < 0.06) return;
      const n = Math.max(1, Math.round(len / 1.7)), L = len / n, ux = Math.cos(ang), uz = -Math.sin(ang), P = (t, y, o = 0) => [s.ax + (s.bx - s.ax) * t - uz * o, s.ya + (s.yb - s.ya) * t + y, s.az + (s.bz - s.az) * t + ux * o];
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n; b.add(box(L - 0.02, 0.24, 0.25, 0.055), hull, P(t, -0.03), [0, ang, til], 1, i % 3 === 1 ? '#cdd6e1' : WHITE); b.add(box(L - 0.05, 0.045, 0.03, 0.01), holo, P(t, 0.055, 0.122), [0, ang, til], 1, CY);
        if (len > 0.5) rod(b, dark, P(t, 0.2), P(t, 0.37), 0.026, '#9aa6b8');
      }
      rod(b, hull, P(-0.03 / len, 0.37), P(1 + 0.03 / len, 0.37), 0.036, OR);
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az], r = s.r;
      if (kind === 'kutub') { // magnet pole: it throws balls back
        b.add(geo.lathe([[r * 1.12, 0], [r * 1.12, 0.06], [r * 0.86, 0.1], [r * 0.82, 0.54], [r * 0.98, 0.6], [r * 0.95, 0.74], [r * 0.5, 0.86], [0, 0.88]], 20, 0.5), hull, p, 0, 1, WHITE);
        for (const y of [0.16, 0.3, 0.44]) b.add(geo.torus(r * 0.9, 0.034, 28, 6), holo, [p[0], p[1] + y, p[2]], 0, 1, LO);
        for (let i = 0; i < 6; i++) b.add(box(0.05, 0.1, 0.03, 0.01), lamp, [p[0] + Math.cos(i * 1.047) * r * 0.97, p[1] + 0.63, p[2] + Math.sin(i * 1.047) * r * 0.97], -i * 1.047 + Math.PI / 2, 1, '#ffb070'); return null;
      }
      b.add(geo.lathe([[r * 1.1, 0], [r * 1.1, 0.07], [r, 0.1], [r, 0.44], [r * 0.8, 0.52], [0.09, 0.56], [0.07, 1.1], [0, 1.1]], 18, 0.5), hull, p, 0, 1, WHITE); b.add(geo.torus(r * 1.01, 0.03, 22, 5), hull, [p[0], p[1] + 0.3, p[2]], 0, 1, OR); dish(b, [p[0], p[1] + 1.2, p[2]], [0.7, 0.6, 0], 0.42); return null;
    },
    wall(kind, s, len, b) {
      const m = [(s.ax + s.bx) / 2, (s.ya + s.yb) / 2, (s.az + s.bz) / 2], ang = -Math.atan2(s.bz - s.az, s.bx - s.ax), L = at(b, m, ang);
      if (kind === 'palang') { L.add(geo.lathe([[0.3, 0], [0.3, 0.1], [0.2, 0.16], [0.2, 0.62], [0.26, 0.68], [0.14, 0.8], [0, 0.82]], 18, 0.5), hull, [0, 0, 0]); for (const x of [-1, 1]) { L.add(box(len / 2 - 0.1, 0.3, 0.2, 0.05), hull, [x * (len / 4 + 0.1), 0.16, 0], 0, 1, OR); L.add(box(len / 2 - 0.2, 0.06, 0.22, 0.02), dark, [x * (len / 4 + 0.1), 0.28, 0], 0, 1, '#2c3444'); L.add(geo.ball(0.15, 12, 8), hull, [x * len / 2, 0.31, 0], 0, 1, WHITE); L.add(box(0.05, 0.05, 0.24, 0.01), lamp, [x * (len / 2 - 0.12), 0.42, 0], 0, 1, '#fff0c0'); } return null; }
      if (kind === 'sekat') return cracked(s, len);
      const g = new THREE.Group(), q = new geo.Batch();
      if (kind === 'gerbang') {
        for (const x of [-1, 1]) { q.add(box(0.26, 1.2, 0.34, 0.06), hull, [x * len / 2, 0, 0]); q.add(box(0.3, 0.16, 0.38, 0.04), hull, [x * len / 2, 0.82, 0], 0, 1, OR); q.add(box(0.05, 0.6, 0.12, 0.01), lamp, [x * (len / 2 - 0.13), 0.12, 0], 0, 1, LO); }
        q.build(g); const beam = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.2, 0.9).translate(0, 0.5, 0), fxMat({ add: true, fog: false, frag: 'float l = abs(fract(vUv.y * 5.0) - 0.5), f = 0.85 + 0.15 * sin(uT * 40.0 + vUv.y * 20.0); alpha = (smoothstep(0.10, 0.02, l) * 1.6 + smoothstep(0.5, 0.0, l) * 0.22 + 0.05) * f; col = vec3(2.6, 0.62, 0.10);' })); beam.renderOrder = 930; g.add(beam); return g;
      }
      if (kind === 'tirai') { for (let i = 0; i < 5; i++) q.add(box(len, 0.17, 0.2, 0.04), dark, [0, i * 0.18, i % 2 * 0.02], 0, 1, i % 2 ? '#8b97ab' : '#a9b4c5'); for (const x of [-1, 1]) q.add(box(0.2, 1, 0.34, 0.05), hull, [x * len / 2, 0, 0], 0, 1, OR); for (let i = -2; i <= 2; i++) q.add(box(0.2, 0.05, 0.24, 0.01), lamp, [i * len / 6, 0.42, 0], 0, 1, LO); q.build(g); return g; }
      // Console with a radar picture
      q.add(box(len + 0.44, 0.5, 0.44, 0.08), hull, [0, 0, 0]); q.add(box(len + 0.2, 0.1, 0.5, 0.03), dark, [0, 0.12, 0], 0, 1, '#4b566a'); q.add(box(len + 0.3, 0.05, 0.36, 0.02), hull, [0, 0.5, 0], 0, 1, OR); for (let i = 0; i < 7; i++) q.add(box(0.16, 0.05, 0.02, 0.005), lamp, [(i - 3) * 0.34, 0.33, -0.225], 0, 1, i % 3 ? '#7fe4ff' : '#ffd79a'); q.build(g);
      const rad = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15).rotateX(-0.5).translate(0, 1.05, 0.05), fxMat({ add: true, fog: false, uniforms: { uStorm }, pars: 'uniform float uStorm;', frag: `vec2 q = (vUv - 0.5) * 2.0; float r = length(q), a = atan(q.y, q.x), sw = fract((a - uT * 1.4) / 6.2832); float ln = smoothstep(0.03, 0.0, abs(r - 0.94)) + smoothstep(0.018, 0.0, abs(r - 0.62)) * 0.6 + smoothstep(0.018, 0.0, abs(r - 0.31)) * 0.6 + smoothstep(0.012, 0.0, min(abs(q.x), abs(q.y))) * 0.35;
        float bl = 0.0; for (int i = 0; i < 6; i++) { float n = float(i); vec2 c = vec2(0.75 - fract(uT * 0.10 + n * 0.17) * 1.2, 0.1 + 0.75 * fract(n * 0.618) - fract(uT * 0.10 + n * 0.17) * 0.5); bl += smoothstep(0.085, 0.03, length(q - c)); }
        alpha = (ln * 0.8 + pow(sw, 6.0) * 0.55 + 0.05) * smoothstep(1.0, 0.96, r) * (0.8 + 0.2 * sin(vUv.y * 260.0)); col = mix(vec3(0.10, 0.85, 1.10), vec3(2.2, 0.45, 0.08), step(0.2, bl) * step(0.05, uStorm)); alpha += bl * step(r, 0.95) * step(0.05, uStorm);` })); rad.renderOrder = 931; g.add(rad);
      return g;
    },
    field(f) {
      const g = new THREE.Group(), [x0, z0, x1, z1] = f.shape, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, l = z1 - z0; g.position.set(cx, 0, cz);
      if (f.kind === 'bocor') return jet(g, f, w, l);
      const U = { uK: { value: 1 }, uH: { value: new THREE.Color(VI) } }, h = 5.2, y0 = -1.6;
      const vm = volume(U, '1.5'), sides = new geo.Batch(); for (const [px, pz, W, r] of [[0, -l / 2, w, 0], [0, l / 2, w, 0], [-w / 2, 0, l, Math.PI / 2], [w / 2, 0, l, Math.PI / 2]]) sides.add(new THREE.PlaneGeometry(W, h).toNonIndexed(), vm, [px, y0 + h / 2, pz], r); sides.build(g)[0].renderOrder = 926;
      g.add(fx.particles({ n: Math.round(w * l * 2.6), size: 0.075, box: [w, 5, l], center: [cx, 1.2, cz], vel: [0, 0.22, 0], wander: 0.35, color: '#b79bff', color2: '#7fe0ff', bright: 2.6, twinkle: 0.5, seed: Math.round(w * 7 + l) }));
      g.children[g.children.length - 1].position.set(-cx, 0, -cz);
      if (f.hoop) hoops(g, f.hoop.map(([x, y, z]) => [[x - cx, y, z - cz]]));
      return g;
    }
  };

  function cracked(s, len) {
    const g = new THREE.Group(), q = new geo.Batch(); q.add(box(len + 0.2, s.hi, 0.24, 0.03), broken, [0, 0, 0]); for (const x of [-1, 1]) q.add(box(0.22, s.hi + 0.1, 0.34, 0.04), hull, [x * (len / 2 + 0.02), 0, 0], 0, 1, OR); q.add(box(len, 0.08, 0.3, 0.03), hull, [0, s.hi, 0], 0, 1, OR); q.build(g); return g;
  }

  // Air that flows from `from` along dir. uK: strength
  const plume = (from, dir, { n = 46, len = 5, w = 0.8, size = 0.9, tint = '#dff2ff', bright = 0.5 } = {}) => {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; for (const key of ['position', 'uv', 'normal']) g.setAttribute(key, q.attributes[key]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => rand()), 4)); g.instanceCount = n;
    const U = { uK: { value: 0 }, uO: { value: new THREE.Vector3(...from) }, uDir: { value: new THREE.Vector3(...unit(dir)) }, uQ: { value: new THREE.Vector4(len, w, size, bright) }, uH: { value: new THREE.Color(tint) } };
    const m = new THREE.Mesh(g, fxMat({ add: true, fog: false, uniforms: U, vpars: 'attribute vec4 seed; uniform vec3 uO, uDir; uniform vec4 uQ; uniform float uK; varying vec2 vA;', pars: 'uniform vec3 uH; uniform vec4 uQ; uniform float uK; varying vec2 vA;',
      vert: `float u = fract(uT * (0.9 + seed.w * 0.8) + seed.x), e = 1.0 - (1.0 - u) * (1.0 - u); vec3 sd = normalize(cross(uDir, vec3(0.13, 1.0, 0.07))), sv = cross(sd, uDir); float a = seed.y * 6.2832, r = uQ.y * sqrt(seed.z) * (0.25 + e);
        vec3 c = uO + uDir * e * uQ.x * (0.55 + 0.45 * uK) + (sd * cos(a) + sv * sin(a)) * r, ax = normalize(uDir * 1.0 + (sd * cos(a) + sv * sin(a)) * 0.25), rt = normalize(cross(ax, c - cameraPosition)); float s = uQ.z * (0.3 + e) * (0.6 + seed.w * 0.7); vA = vec2(smoothstep(0.0, 0.08, u) * (1.0 - u) * (1.0 - u), seed.w);
        p = c + rt * position.x * s * 0.55 + ax * position.y * s * 1.8; M = mat4(1.0);`,
      frag: 'vec2 q = (vUv - 0.5) * 2.0; float n = nz(vUv * 0.35 + vA.y * 7.0 + vec2(0.0, -uT * 0.25)).r; alpha = pow(sat(1.0 - length(q)), 1.4) * smoothstep(0.30, 0.65, n) * vA.x * uK * uQ.w; col = uH;' }));
    m.frustumCulled = false; m.renderOrder = 932; return { m, U };
  };
  const jets = [];
  function jet(g, f, w, l) {
    const [dx, , dz] = f.push, s = Math.sign(dx), a = plume([-s * w * 0.35, 0.45, 0], [dx, 0, dz], { n: 60, len: w * 1.1, w: l * 0.42, size: 0.7, bright: 1.3 }), c = plume([s * (w / 2 + 0.5), 0.5, 0], [dx, 0.6, dz], { n: 60, len: 7, w: 1.3, size: 1.7, bright: 0.9 });
    // World space particles: move the origin, not the group
    for (const q of [a, c]) q.U.uO.value.add(g.position); g.position.set(0, 0, 0); g.add(a.m, c.m);
    const [x0, z0, x1, z1] = f.shape, m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.14, (z0 + z1) / 2), fxMat({ add: true, fog: false, uniforms: { uK: a.U.uK }, pars: 'uniform float uK;', frag: `float x = vWp.x * ${(-s).toFixed(1)}, y = abs(vUv.y - 0.5) * 2.0, c = fract((x - y * 0.45) * 0.9 + uT * 1.8); alpha = smoothstep(0.0, 0.06, c) * smoothstep(0.34, 0.26, c) * smoothstep(0.8, 0.6, y) * (0.12 + 0.55 * uK) * smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x); col = vec3(0.9, 1.5, 1.8);` })); m.renderOrder = 906; g.add(m);
    jets.push({ f, U: [a.U.uK, c.U.uK] }); return g;
  }

  // Gravity switch. uOn 0: gravity works, 1: gravity is off
  const uOn = { value: 0 }, STATE = 'vec3 stc = mix(vec3(0.10, 0.95, 1.25), vec3(0.85, 0.38, 2.4), uOn);';
  style.switch = (p) => {
    const g = new THREE.Group(), q = new geo.Batch(), r = p.r;
    q.add(geo.lathe([[r * 1.02, 0.012], [r * 1.05, 0.05], [r * 1.22, 0.05], [r * 1.3, 0]], 40, 0.4), hull, [0, 0, 0]); for (let i = 0; i < 8; i++) q.add(box(0.16, 0.02, 0.1, 0.008), hull, [Math.cos(i * 0.785 + 0.39) * r * 1.13, 0.045, Math.sin(i * 0.785 + 0.39) * r * 1.13], -i * 0.785 - 0.39 + Math.PI / 2, 1, OR); q.build(g);
    const top = new THREE.Mesh(new THREE.CircleGeometry(r * 1.03, 44).rotateX(-Math.PI / 2).translate(0, 0.022, 0), fxMat({ transparent: false, depthWrite: true, uniforms: { uOn }, pars: 'uniform float uOn;', frag: `${STATE} vec2 q = (vUv - 0.5) * 2.0; float l = length(q), a = atan(q.y, q.x), w = fract(l * 1.6 + uT * mix(-0.7, 0.7, uOn)); col = vec3(0.012, 0.02, 0.05) + stc * (smoothstep(0.05, 0.0, abs(l - 0.93)) * 1.5 + smoothstep(0.03, 0.0, abs(l - 0.45)) * 0.8 + pow(w, 6.0) * 0.55 * smoothstep(1.0, 0.5, l) + smoothstep(0.16, 0.0, l) * 1.4 + smoothstep(0.03, 0.0, abs(l - 0.7)) * step(0.5, fract(a * 2.546)) * 0.9);` })); g.add(top);
    const h = 2.1, col = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 0.8, h, 36, 1, true).translate(0, h / 2 + 0.05, 0), fxMat({ add: true, fog: false, uniforms: { uOn }, pars: 'uniform float uOn;', frag: `${STATE} float x = abs(fract(vUv.x * 5.0) - 0.5) * 2.0, y = vUv.y * 3.0, c = fract(mix(y + uT * 0.9 - x * 0.3, y - uT * 0.9 + x * 0.3, step(0.5, uOn))), ch = smoothstep(0.0, 0.08, c) * smoothstep(0.34, 0.26, c) * smoothstep(0.62, 0.5, x); alpha = (ch * 0.7 + 0.07 + 0.35 * pow(sat(1.0 - vUv.y), 6.0)) * (1.0 - vUv.y * vUv.y) * (0.75 + 0.25 * sin(vWp.y * 70.0)) * smoothstep(2.0, 6.0, length(vWp - cameraPosition)); col = stc * 1.2;` })); col.renderOrder = 931; g.add(col);
    for (const [w, on] of [[9, 0], [1, 1]]) { const t = new THREE.Mesh(word(w, 0.36).rotateY(Math.PI).translate(0, 2.6, 0), fxMat({ add: true, fog: false, uniforms: { uOn, uW: { value: words } }, pars: 'uniform float uOn; uniform sampler2D uW;', frag: `${STATE} alpha = texture2D(uW, vUv).r * (0.75 + 0.25 * sin(vWp.y * 90.0 - uT * 6.0)) * smoothstep(0.55, 0.9, ${on ? 'uOn' : '1.0 - uOn'}); col = stc * 1.5;` })); t.renderOrder = 934; g.add(t); }
    return g;
  };
  // Launch pad with its flight path
  style.pad = (p) => {
    const g = new THREE.Group(), q = new geo.Batch(), r = p.r, turn = -Math.atan2(p.v[1], p.v[0]);
    q.add(geo.lathe([[r * 1.0, 0.012], [r * 1.04, 0.05], [r * 1.2, 0.05], [r * 1.28, 0]], 36, 0.4), hull, [0, 0, 0]); q.add(geo.torus(r * 1.12, 0.03, 40, 5), holo, [0, 0.06, 0], 0, 1, VI); q.build(g);
    const top = new THREE.Mesh(new THREE.CircleGeometry(r * 1.01, 40).rotateX(-Math.PI / 2).translate(0, 0.02, 0), fxMat({ transparent: false, depthWrite: true, frag: 'vec2 q = (vUv - 0.5) * 2.0; float l = length(q), c = fract(q.x * 1.3 - abs(q.y) * 0.9 - uT * 1.6); col = vec3(0.03, 0.012, 0.09) + vec3(0.85, 0.40, 2.5) * (smoothstep(0.0, 0.06, c) * smoothstep(0.44, 0.36, c) * smoothstep(0.85, 0.7, l) * 0.9 + smoothstep(0.06, 0.0, abs(l - 0.92)) * 1.2);' })); top.rotation.y = turn; g.add(top);
    const n = 26, T = Math.hypot(p.to[0] - p.x, p.to[1] - p.z) / Math.hypot(...p.v), dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.055, 1), fxMat({ add: true, fog: false, frag: 'float u = fract(uT * 0.45 - vWp.z * 0.055); alpha = smoothstep(2.5, 6.0, length(vWp - cameraPosition)) * (0.35 + 1.3 * pow(u, 8.0)); col = vec3(1.1, 0.65, 2.6);' }), n);
    for (let i = 0; i < n; i++) { const t = ((i + 0.6) / n) * T; dots.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.v[0] * t, 0.3 + p.up * t - 1.5 * t * t, p.v[1] * t)); } dots.frustumCulled = false; dots.renderOrder = 941; g.add(dots);
    const way = new THREE.Object3D(); hoops(g, [0.2, 0.5, 0.8].map((u) => { const t = u * T; way.position.set(p.v[0] * t, 0.3 + p.up * t - 1.5 * t * t, p.v[1] * t); way.rotation.set(Math.atan2(-(p.up - 3 * t), Math.hypot(...p.v)), Math.atan2(p.v[0], p.v[1]), 0, 'YXZ'); way.updateMatrix(); return [way.matrix.clone()]; }));
    return g;
  };
  // Meteor: the engine moves it slowly. The shader makes the same path 2.4 times longer, so it is a fast streak.
  const FALL = 'vec3 mo = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float lf = max((mo.y - uY) / 19.0, 0.0); vec3 mx = vec3(7.0, 19.0, 12.0) * lf * 1.4;';
  style.strike = (s) => {
    const g = new THREE.Group(), uY = { value: 0 }; const r = new THREE.Mesh(geo.paint(geo.rock(31, 0.5, { detail: 2 }), () => 1), mat({ color: '#3a2a22', roughness: 1, uniforms: { uY }, vpars: 'uniform float uY; varying vec3 vLp;', pars: 'varying vec3 vLp;', vert: `vLp = position; ${FALL} transformed += transpose(mat3(modelMatrix)) * mx;`, surf: 'float mv = abs(nz(vLp.xy * 0.35 + vLp.z * 0.3).r - 0.5); totalEmissiveRadiance += mix(vec3(6.0, 2.2, 0.4), vec3(0.9, 0.10, 0.01), smoothstep(0.0, 0.07, mv)) * (0.5 + 0.8 * sat(-wn.y + 0.4));' })); r.frustumCulled = false;
    const tail = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 12).translate(0, 0.5, 0), fxMat({ add: true, fog: false, uniforms: { uY }, vpars: 'uniform float uY;', vert: `${FALL} vec3 dr = normalize(vec3(7.0, 19.0, 12.0)), hd = mo + mx, rt = normalize(cross(dr, hd - cameraPosition)); p = hd - dr * 0.7 + dr * position.y * 13.0 + rt * position.x * (1.7 - position.y * 1.2); M = mat4(1.0);`,
      frag: 'float x = abs(vUv.x - 0.5) * 2.0, y = vUv.y, n = nz(vec2(vUv.x * 0.3, y * 0.5 + uT * 1.7)).r; float hd = smoothstep(0.0, 0.05, y); alpha = pow(sat(1.0 - x), mix(1.2, 2.6, y)) * pow(sat(1.0 - y), 1.8) * hd * (0.7 + 0.6 * n); col = mix(vec3(7.0, 5.0, 3.2), vec3(4.0, 0.9, 0.12), smoothstep(0.0, 0.35, y + x * 0.25));' })); tail.frustumCulled = false; tail.renderOrder = 944;
    g.add(r, tail); uY.value = (s.y || 0) + 0.06; return g;
  };

  // Broken glass that drifts away without weight
  const shards = (() => {
    const N = 220, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.35, 0.55, 0, -0.2, 0.05, 0, 0.6], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    const O = new THREE.InstancedBufferAttribute(new Float32Array(N * 4).fill(-999), 4), W = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('aO', O); g.setAttribute('aV', W); g.instanceCount = N;
    const m = new THREE.Mesh(g, fxMat({ fog: false, depthWrite: true, vpars: 'attribute vec4 aO, aV;', vert: `float age = uT - aO.w, u = age / 6.0, s = u >= 0.0 && u < 1.0 ? aV.w * (1.0 - smoothstep(0.7, 1.0, u)) : 0.0; mat2 r1 = rot(aO.x * 9.0 + age * (1.0 + aV.w * 5.0)), r2 = rot(aO.z * 7.0 + age * 1.7); vec3 l = p * s, ln = n; l.xz = r1 * l.xz; l.xy = r2 * l.xy; ln.xz = r1 * ln.xz; ln.xy = r2 * ln.xy; n = ln; p = aO.xyz + aV.xyz * (1.0 - exp(-age * 0.9)) / 0.9 + l; M = mat4(1.0);`,
      frag: 'float fl = pow(abs(dot(normalize(vN), normalize(uFogC.xyz + V))), 24.0); col = mix(vec3(0.10, 0.42, 0.62), vec3(0.75, 1.1, 1.3), pow(1.0 - abs(dot(V, normalize(vN))), 2.0)) + vec3(5.0, 5.2, 5.4) * fl; alpha = 0.72 + 0.28 * fl;' })); m.frustumCulled = false; m.renderOrder = 928;
    let i = 0; return { m, add([x0, z0, x1, z1], y, n, T, sp = 2.4) { for (let j = 0; j < n; j++) { i = (i + 1) % N; const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0), cx = x - (x0 + x1) / 2, cz = z - (z0 + z1) / 2; O.setXYZW(i, x, y, z, T); W.setXYZW(i, cx * 0.8 + (Math.random() - 0.5) * sp, (Math.random() * 1.5 - 0.35) * sp, cz * 0.6 + (Math.random() - 0.5) * sp, 0.16 + Math.random() * 0.5); } O.needsUpdate = W.needsUpdate = true; } };
  })();

  // ---------- Signs: one picture with all texts ----------
  const WORDS = ['GRAVITASI RENDAH', 'GRAVITASI MATI', 'SAKLAR GRAVITASI', 'STASIUN ANTARIKSA', 'BAHAYA METEOR', 'GOLF RUSUH', '01', '02', '03', 'GRAVITASI NYALA'], ROW = 1 / 10;
  const words = (() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 1280; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'center';
    WORDS.forEach((w, i) => { let f = 104; do { f -= 2; x.font = `800 ${f}px Arial, sans-serif`; } while (x.measureText(w).width > 960); x.fillText(w, 512, i * 128 + 68); });
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
  })();
  const paintM = mat({ color: '#ffffff', alphaMap: words, transparent: true, depthWrite: false, vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, surf: 'diffuseColor.a *= 0.55 + 0.5 * smoothstep(0.30, 0.50, nz(vWp.xz * 0.6 + vWp.y).b);' });
  const lineM = mat({ color: '#ffffff', transparent: true, depthWrite: false, vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, surf: 'diffuseColor.a *= 0.5 + 0.5 * smoothstep(0.30, 0.50, nz(vWp.xz * 0.6 + vWp.y).b);' });
  // Plane with one word. h: height of the letters row
  const word = (i, h, part = 1) => { const g = new THREE.PlaneGeometry(h * 8 * part, h).toNonIndexed(), uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, 0.5 + (uv.getX(j) - 0.5) * part, 1 - (i + 1 - uv.getY(j)) * ROW); return g; };

  // ---------- Scenery ----------
  let wheel, spin = 0;
  const backdrop = (root) => {
    // Habitat ring. It turns to make gravity.
    const R = 15; wheel = new THREE.Group(); const w = new geo.Batch(), quad = new THREE.PlaneGeometry(1, 1).toNonIndexed();
    w.add(geo.torus(R, 1.5, 110, 12).rotateX(Math.PI / 2), hull, [0, 0, 0]); w.add(geo.torus(R, 1.56, 110, 4).rotateX(Math.PI / 2), dark, [0, 0, 0], 0, 1, '#5a677d'); w.add(geo.torus(6, 0.5, 60, 8).rotateX(Math.PI / 2), hull, [0, 0, 0], 0, 1, '#c4cedb');
    for (let i = 0; i < 90; i++) { const a = (i / 90) * TAU; if (i % 15 === 7) { w.add(box(1.4, 3.5, 3.5, 0.3), hull, [Math.cos(a) * R, Math.sin(a) * R, 0], [0, 0, a], [1, 1, 1], i % 30 === 7 ? OR : '#d5dde7'); continue; } for (const z of [-0.95, 0.95]) if (rand() < 0.8) w.add(quad, lamp, [Math.cos(a) * (R - 0.05), Math.sin(a) * (R - 0.05), z * 1.62], [z < 0 ? Math.PI : 0, 0, z < 0 ? -a : a], [0.42, 0.55, 1], rand() < 0.8 ? '#ffd08a' : '#8fe6ff'); }
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3, c = Math.cos(a), q = Math.sin(a); truss(w, [c * 1.6, q * 1.6, 0], [c * (R - 1.3), q * (R - 1.3), 0], 0.8, { m: hull, r: 0.09, tint: '#dfe5ec' }); }
    pod(w, [0, 0, -6], [0, -Math.PI / 2, 0], 2, 12); dish(w, [0, 0, -6.4], [-Math.PI / 2, 0, 0], 1.8); w.build(wheel, { cast: false, receive: false });
    const tilt = new THREE.Group(); tilt.add(wheel); tilt.position.set(-15, -9.5, 66); tilt.rotation.set(-0.42, -0.62, 0); root.add(tilt);
    // Power station: a long truss with solar wings
    const b = new geo.Batch(), S = at(b, [23, -17, 60], [0.35, 0.5, 0.16]); truss(S, [-18, 0, 0], [18, 0, 0], 1.3, { r: 0.09 }); for (const x of [-17, -11, 11, 17]) for (const z of [1, -1]) wing(S, [x, 0, z * 1.2], [0, -z * Math.PI / 2, 0], 13, 2.1); pod(S, [-6, 0, 0], 0, 1.7, 12, { m: foil }); pod(S, [0, -5, 0], [0, 0, Math.PI / 2], 1.4, 5);
    b.build(root, { cast: false, receive: false }); root.add(storm, shards.m);
    // Space dust near the course
    root.add(fx.particles({ n: 160, size: 0.06, box: [34, 14, 50], center: [0, 3, 14], vel: [0.12, 0.03, -0.16], wander: 0.3, color: '#cfe4ff', color2: '#ffffff', bright: 1.3, twinkle: 0.8 }));
  };
  // Meteor shower far away: long streaks that cross the sky. uStorm: share of the streaks that show
  const storm = (() => {
    const N = 90, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; for (const key of ['position', 'uv', 'normal']) g.setAttribute(key, q.attributes[key]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N * 4 }, () => rand()), 4)); g.instanceCount = N;
    const m = new THREE.Mesh(g, fxMat({ add: true, fog: false, uniforms: { uStorm }, vpars: 'attribute vec4 seed; uniform float uStorm; varying float vA;', pars: 'varying float vA;',
      vert: `float T = 1.1 + seed.w * 1.5, u = fract(uT / T + seed.x); vec3 dr = normalize(vec3(-0.62, -0.60, -0.10 + seed.y * 0.25)); vec3 st = vec3(mix(-14.0, 92.0, seed.x), mix(34.0, 62.0, seed.y), mix(30.0, 125.0, seed.z)); float sz = 0.5 + st.z / 60.0; vec3 c = st + dr * u * 130.0, rt = normalize(cross(dr, c - cameraPosition));
        vA = step(seed.w, uStorm * 1.02 - 0.01) * smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.75, u); p = c - dr * (position.y + 0.5) * (9.0 + seed.y * 13.0) * sz + rt * position.x * 0.8 * sz; M = mat4(1.0);`,
      frag: 'float x = abs(vUv.x - 0.5) * 2.0, y = vUv.y; alpha = pow(sat(1.0 - x), 1.8 + y * 2.0) * pow(sat(1.0 - y), 1.6) * smoothstep(0.0, 0.03, y) * vA; col = mix(vec3(7.0, 5.2, 3.6), vec3(3.4, 0.8, 0.12), smoothstep(0.0, 0.3, y + x * 0.2));' })); m.frustumCulled = false; m.renderOrder = 925; return m;
  })();
  // Gravity machine: rings turn around a bright core
  const gyros = [];
  const machine = (g, b, p, sc) => {
    const G2 = new THREE.Group(); G2.position.set(...p); G2.scale.setScalar(sc); g.add(G2);
    const rings = [2.1, 1.62, 1.16].map((r, i) => { const q = new geo.Batch(), n = new THREE.Group(); q.add(geo.torus(r, 0.1, 56, 8), hull, [0, 0, 0], 0, [1, 2.2, 1], i === 1 ? OR : WHITE); for (let j = 0; j < 8; j++) q.add(box(0.3, 0.3, 0.16, 0.04), dark, [Math.cos(j * 0.785) * r, -0.15, Math.sin(j * 0.785) * r], -j * 0.785 + Math.PI / 2, 1, '#69758c'); q.add(geo.torus(r - 0.1, 0.03, 48, 5), holo, [0, 0, 0], 0, 1, CY); q.build(n); G2.add(n); return n; });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.62, 32, 20), fxMat({ transparent: false, depthWrite: true, uniforms: { uOn }, pars: 'uniform float uOn;', frag: `${STATE} vec3 N = normalize(vN); float n = nz(vec2(atan(N.x, N.z) * 0.32 + uT * 0.05, N.y * 0.5 - uT * 0.08)).r, f = pow(1.0 - sat(dot(N, V)), 2.0); col = stc * (0.55 + 2.2 * smoothstep(0.42, 0.62, n) + 1.6 * f);` })), gl = [fx.glow(CY, 5, 0.7), fx.glow(VI, 5, 0.9)];
    G2.add(core, ...gl); b.add(geo.lathe([[0.4, -3.4], [1.1, -3.3], [1.2, -2.9], [0.8, -2.7], [0.55, -2.35], [0.8, -2.2], [0.7, -2.1], [0, -2.1]].map((q) => [q[0] * sc, q[1] * sc]), 24, 0.5), hull, p); gyros.push({ rings, core, gl });
  };
  // Garden dome
  const dome = (g, b, p, r) => {
    b.add(geo.lathe([[r * 0.7, -0.9], [r * 1.02, -0.5], [r * 1.06, 0], [r * 0.98, 0.12], [0, 0.12]], 32, 0.4), hull, p); b.add(geo.torus(r * 1.05, 0.05, 40, 5), lamp, [p[0], p[1] - 0.12, p[2]], 0, 1, '#ffd79a'); b.add(geo.lathe([[r * 0.95, 0.13], [r * 0.5, 0.4], [0, 0.55]], 20), green, p, 0, 1, '#3d6a34');
    for (let i = 0; i < 15; i++) { const a = rand() * TAU, q = r * 0.8 * Math.sqrt(rand()), h = 0.5 + rand() * 0.7 + (r - q) * 0.18, x = p[0] + Math.cos(a) * q, z = p[2] + Math.sin(a) * q; rod(b, green, [x, p[1] + 0.2, z], [x, p[1] + 0.3 + h, z], 0.05, '#6b4a34'); b.add(geo.rock(i % 5, 0.34 + rand() * 0.3, { detail: 1, cuts: 9, rough: 0.12 }), green, [x, p[1] + 0.4 + h, z], a, [1, 0.8, 1], pick(['#4f9a45', '#6fb84c', '#3f8a55', '#86c25a'])); }
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6, P = (t) => [p[0] + Math.cos(a) * Math.cos(t) * r, p[1] + 0.1 + Math.sin(t) * r * 0.92, p[2] + Math.sin(a) * Math.cos(t) * r]; b.add(geo.tube([0, 0.35, 0.7, 1.05, 1.4].map(P), 0.045, 12, 5), hull); }
    const m = new THREE.Mesh(new THREE.SphereGeometry(r * 0.99, 40, 20, 0, TAU, 0, Math.PI / 2).scale(1, 0.92, 1), fxMat({ fog: false, side: THREE.FrontSide, frag: 'vec3 N = normalize(vN), R = reflect(-V, N); float f = pow(1.0 - sat(dot(N, V)), 2.6), s = pow(sat(dot(R, uFogC.xyz)), 90.0); col = vec3(0.30, 0.62, 0.95) + vec3(4.0) * s; alpha = 0.07 + f * 0.6 + s;' })); m.position.set(p[0], p[1] + 0.1, p[2]); m.renderOrder = 927; g.add(m);
  };
  const VIEW = [-0.1, 0.5, 0.2]; // turn of the planet for each hole
  const enter = (i) => { uPc.value.set(...toPlanet(VIEW[i])); uPs.value.set(...toSun(VIEW[i] * 0.6)); };

  const decorate = (i, C, g) => {
    const b = new geo.Batch(), signs = new geo.Batch(), lights = [], men = [], leaks = [], smoke = [], gaps = [], mineJ = jets.splice(0), UPZ = [0, -Math.PI / 2, 0];
    const label = (w, h, p, turn = 0, tint = '#e8edf4', part = 1) => signs.add(word(w, h, part).rotateX(-Math.PI / 2).rotateY(Math.PI + turn), paintM, [p[0], p[1] + 0.012, p[2]], 0, 1, tint);
    const circle = (p, r, w, tint, a0 = 0, a1 = TAU) => signs.add(new THREE.RingGeometry(r - w, r, 48, 1, a0, a1).toNonIndexed().rotateX(-Math.PI / 2), lineM, [p[0], p[1] + 0.011, p[2]], 0, 1, tint);
    const man = (p, turn, sc = 1, base) => { const m = astronaut(); m.position.set(...p); m.rotation.set(0.15, turn, 0.12); m.scale.setScalar(sc); m.userData = { p, turn }; g.add(m); men.push(m); if (base) b.add(geo.tube([base, [(base[0] * 2 + p[0]) / 3, base[1] + 0.7, (base[2] * 2 + p[2]) / 3], [(base[0] + p[0] * 2) / 3, p[1] - 0.8, (base[2] + p[2] * 2) / 3 + 0.5], [p[0], p[1], p[2] + 0.3]], 0.022, 22, 5), hull, [0, 0, 0], 0, 1, OR); };
    const beacon = (p, c = LO) => { b.add(box(0.12, 0.14, 0.12, 0.03), lamp, p, 0, 1, c); lights.push([p[0], p[1] + 0.1, p[2], 1.1, c, 0.9]); };
    if (i === 0) {
      label(6, 1.5, [1.9, 0.9, -1.0], 0, '#dfe6ee', 0.2); label(0, 0.44, [0, 0.9, 3.75], 0, '#b79cff'); circle([0, 0, 18.2], 2.1, 0.12, '#dfe6ee'); for (let q = 0; q < 4; q++) circle([0, 0, 18.2], 2.5, 0.2, OR, q * TAU / 4 + 0.55, 0.47); signs.add(word(3, 0.23).rotateY(Math.PI), paintM, [0, 0.2, -2.272], 0, 1, '#2c3548');
      // The gap: a floating crane and a crate, an astronaut at work
      pod(b, [7.4, -1.6, 4.2], UPZ, 1.15, 6.4); arm(b, [[7.4, -0.4, 9.2], [6.9, 3.4, 10.4], [5.2, 2.6, 13.0]], 0.17); crate(b, [5.2, 1.1, 13.0], 0.5, 1.15); beacon([7.4, -0.3, 4.6]);
      man([-4.9, 2.1, 10.4], 0.5, 1.15, [-5.8, 0.55, 8.4]);
      // Behind the holes: modules and solar wings
      pod(b, [-1.4, -1.5, 21.4], UPZ, 1.35, 8.5); pod(b, [2.8, -1.7, 21.6], UPZ, 1.0, 5.4, { m: foil }); truss(b, [-14, -1.4, 31.4], [13, -1.4, 31.4], 0.9);
      for (const x of [-12.6, -7.4, 6.6, 11.8]) { wing(b, [x, -1.4, 32], [-0.42, -Math.PI / 2, 0], 9, 1.9); wing(b, [x, -1.4, 30.8], [-0.42, Math.PI / 2, 0], 4.6, 1.9); }
      shuttle(b, [6.6, 0.1, -9.6], UPZ, 0.95); dish(b, [11.6, 0.2, 23.6], [-0.5, 0, -0.5], 1.7); truss(b, [10.2, -1.2, 22], [11.6, -0.4, 23.6], 0.4); beacon([10.4, 0.3, 21.4], CY);
      satellite(b, [27, 0.6, 27], [0, 1.15, 0.18], 1.15); satellite(b, [-25, -1.5, 13], [0, -1.6, -0.15], 1); truss(b, [15, -3.4, 14], [40, -4.4, 20], 1.1, { r: 0.07 }); pod(b, [30, -4, 13], [0, -0.5, 0], 1.6, 9);
      pod(b, [-10.6, -1.0, 4], UPZ, 1.0, 7, { m: foil }); wing(b, [-9.3, -0.8, 9.6], [0, Math.PI, 0.1], 8, 1.9);
    }
    if (i === 1) {
      label(7, 1.4, [1.6, 0, -1.1], 0, '#dfe6ee', 0.2); label(2, 0.34, [0.9, 0, 5.5], 0, '#8ff0ff'); signs.add(word(3, 0.22).rotateY(Math.PI), paintM, [0, -0.7, -2.272], 0, 1, '#2c3548'); circle([0.3, 0.8, 21], 1.35, 0.1, '#dfe6ee'); for (let q = 0; q < 4; q++) circle([0.3, 0.8, 21], 1.7, 0.16, OR, q * TAU / 4 + 0.55, 0.47);
      // Cables from the switch: the lit one shows what is on
      const cable = (pts, on) => { const pos = [], uv = []; let l = 0; for (let q = 1; q < pts.length; q++) { const [ax, az] = pts[q - 1], [bx, bz] = pts[q], d = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / d * 0.07, nz = (bx - ax) / d * 0.07; pos.push(ax - nx, 0.02, az - nz, ax + nx, 0.02, az + nz, bx + nx, 0.02, bz + nz, ax - nx, 0.02, az - nz, bx + nx, 0.02, bz + nz, bx - nx, 0.02, bz - nz); uv.push(l, 0, l, 1, l + d, 1, l, 0, l + d, 1, l + d, 0); l += d; }
        const m = new THREE.Mesh(geo.fromTris(pos, uv), fxMat({ add: true, uniforms: { uOn }, pars: 'uniform float uOn;', frag: `float k = ${on ? 'uOn' : '1.0 - uOn'}, c = fract(vUv.x * 1.6 - uT * 1.8); alpha = 0.10 + k * (0.45 + 1.5 * smoothstep(0.0, 0.1, c) * smoothstep(0.55, 0.45, c)); col = ${on ? 'vec3(0.85, 0.38, 2.4)' : 'vec3(0.10, 0.95, 1.25)'};` })); m.renderOrder = 906; g.add(m); };
      cable([[1.75, 7.65], [1.2, 8.2], [-2.6, 8.2], [-2.6, 8.75]], 0); cable([[1.95, 7.85], [1.55, 8.4], [1.55, 8.85]], 1);
      machine(g, b, [-9.4, 1.4, 14.6], 1.25); truss(b, [-9.4, -2.4, 14.6], [-5, -1.4, 8], 0.7); truss(b, [-9.4, -2.4, 14.6], [-5.4, -0.8, 22], 0.7); pod(b, [-9.4, -3.4, 10.6], UPZ, 1.2, 8, { m: foil });
      // Projectors of the light bridge
      for (const [y, z] of [[0, 8.75], [0.8, 18.95]]) for (const x of [-3.55, -1.65]) { b.add(box(0.26, 0.5, 0.4, 0.05), hull, [x, y - 0.1, z]); b.add(box(0.12, 0.16, 0.42, 0.02), holo, [x, y + 0.14, z], 0, 1, CY); }
      dome(g, b, [4.6, -1.2, 34], 4.4); dome(g, b, [-4.8, -2, 32.4], 2.9); pod(b, [-0.6, -1.2, 27.2], UPZ, 1.3, 5.6); truss(b, [-13, -2.2, 38.6], [16, -2.2, 38.6], 0.9); for (const x of [-11.6, 13.6]) wing(b, [x, -2.2, 39.2], [-0.42, -Math.PI / 2, 0], 11, 2);
      satellite(b, [28, 0, 20], [0, 1.4, 0.15], 1.1); satellite(b, [-27, 1, 24], [0, -1.3, -0.2], 1.1);
      // Cargo beside the tube
      truss(b, [10.6, -0.9, 6], [10.6, -0.4, 22], 0.6); for (const [x, y, z, t, c] of [[11.4, -0.4, 8, 0.1, OR], [11.5, -0.3, 10.2, -0.1, '#dfe5ec'], [11.4, -0.2, 12.6, 0.05, '#4fb6d8'], [11.5, 0, 16.4, 0.1, OR], [11.4, 0.1, 18.8, -0.06, '#dfe5ec'], [11.5, 1.05, 16.8, 0.3, '#dfe5ec']]) crate(b, [x, y, z], t + Math.PI / 2, 1.5, c);
      shuttle(b, [10.8, -2.2, -6], [0, -Math.PI / 2 + 0.25, 0], 0.9); dish(b, [8.9, 0.2, 26.2], [-0.4, 0, -0.5], 1.5); man([4.4, 2.2, 13.4], 0.4, 1.1, [5.95, 0.65, 12]); beacon([-6, 0.9, 23.4], CY); beacon([5.2, 0.9, 25.4]);
    }
    if (i === 2) {
      label(8, 1.5, [1.9, 0, -1.0], 0, '#dfe6ee', 0.2); label(4, 0.3, [3.65, 0, 8.6], 0, OR); label(5, 0.8, [0, 0, 5.3], 0, '#c9d3df'); signs.add(word(3, 0.22).rotateY(Math.PI), paintM, [0, -0.7, -2.272], 0, 1, '#2c3548'); circle([4.2, 0.6, 22.6], 1.5, 0.1, '#dfe6ee'); for (let q = 0; q < 4; q++) circle([4.2, 0.6, 22.6], 1.85, 0.16, OR, q * TAU / 4 + 0.55, 0.47);
      satellite(b, [27, 1, 24], [0, 1.2, 0.15], 1.1); satellite(b, [-28, 0, 19], [0, -1.5, -0.2], 1.1);
      // Glass bridge: beams stay when the glass is gone
      for (const x of [-1.5, 1.5]) rod(b, hull, [x, -0.45, 9.6], [x, 0.15, 17.1], 0.09, '#cfd7e2', 8);
      shuttle(b, [8.6, -1.4, 31], [0, Math.PI / 2 - 0.35, 0], 1.15); pod(b, [2.4, -1.1, 26.4], UPZ, 1.4, 6); pod(b, [-3, -1.2, 26.4], UPZ, 1.1, 5, { m: foil });
      dish(b, [-7.6, 1.6, 33], [-0.95, 0.5, 0], 3.2); truss(b, [-7.6, -4, 34], [-7.6, 0.6, 33.4], 0.9); dish(b, [-2.2, 3, 37], [-0.8, -0.4, 0], 2); truss(b, [-2.2, -4, 38], [-2.2, 2.4, 37.4], 0.6); truss(b, [-13, -3.4, 36], [15, -3.4, 36], 0.9);
      pod(b, [-11.4, -1.4, 17.2], UPZ, 1.2, 8); wing(b, [-11, -0.8, 25.6], [-0.3, -Math.PI / 2 - 0.2, 0], 10, 1.9); arm(b, [[-13, -0.4, 11], [-13.4, 3, 13], [-12.4, 2.4, 16]], 0.19); crate(b, [-12.4, 0.7, 16], 0.3, 1.3); pod(b, [-13, -1.6, 7], UPZ, 1, 5, { m: foil });
      truss(b, [10.4, -1, 3], [10.4, -0.6, 25], 0.6); man([8.6, 1.4, 13.4], 0.9, 1.15, [10.2, -0.2, 11]); for (const [x, y, z, t, c] of [[11.2, -0.5, 6, 0.1, OR], [11.2, -0.4, 8.4, -0.1, '#dfe5ec'], [11.2, -0.1, 19, 0.1, '#4fb6d8']]) crate(b, [x, y, z], t + Math.PI / 2, 1.4, c);
      // Light at the two ends when the glass breaks before the event, and no shutter is there yet
      for (const [y, z, id] of [[0, 9.45, 'kaca0'], [0.6, 17.25, 'kaca2']]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.26).rotateX(-Math.PI / 2), fxMat({ add: true, fog: false, frag: 'float c = fract(vUv.x * 9.0 + vUv.y * 0.6 - uT * 0.8); alpha = 0.35 + step(0.5, c) * (0.8 + 0.4 * sin(uT * 8.0)); col = vec3(2.4, 0.75, 0.10);' })); m.position.set(0, y + 0.03, z); m.visible = false; m.renderOrder = 907; g.add(m); gaps.push({ m, id }); }
      beacon([-5.4, 0.7, 26.9]); beacon([6.4, 0.7, 26.9]); beacon([5.2, 0.1, 4.2]);
      // Air after the damage
      for (const [p, dir] of [[[0, -0.1, 9.9], [0.1, 0.5, 1]], [[0, 0.4, 16.8], [-0.2, 0.6, -1]], [[3.6, 0.3, 9.9], [0.3, 0.9, 1]]]) { const q = plume(p, dir, { n: 70, len: 6.5, w: 1.5, size: 1.9, bright: 0.9 }); g.add(q.m); leaks.push(q.U.uK); smoke.push(q.m); }
    }
    b.build(g); signs.build(g).forEach((m) => { m.receiveShadow = true; }); if (lights.length) g.add(fx.glows(lights, 0.8));
    g.traverse((o) => { if (o.material === lamp || o.material === holo) o.castShadow = false; });
    let since = null;
    return {
      update(dt, t, st, v) {
        wheel.rotation.z = v.time * 0.05;
        const e = C.hole.event, on = Boolean(e && st.flags[e.flag] !== undefined), near = e && !on && st.round === e.round - 1, soft = Math.min(1, dt * 3);
        // The hole clock stands still while players aim, so the show uses the time of the picture.
        if (!on) since = null; else since ??= v.time - (t - st.flags[e.flag]); const age = on ? (v.time - since + 3600) % 3600 : -1, wild = on && age < 6;
        uStorm.value += ((wild ? 1 : on ? 0.2 : near ? 0.2 : 0) - uStorm.value) * soft; uAlarm.value += ((wild ? 1 : near ? 0.35 : 0) - uAlarm.value) * soft;
        for (const q of gaps) q.m.visible = Boolean(st.broken[q.id]) && (!on || q.id === 'kaca2');
        storm.visible = uStorm.value > 0.02;
        leaks.forEach((u, j) => { const at = age - [1, 1.7, 2.4][j]; u.value += ((at > 0 ? 0.35 + 1.4 * Math.exp(-at * 0.5) : 0) - u.value) * Math.min(1, dt * 6); smoke[j].visible = u.value > 0.01; });
        for (const { f, U } of mineJ) { let u = (t + v.ahead) / f.pulse.period + (f.pulse.phase || 0); u -= Math.floor(u); const w = u < f.pulse.duty ? Math.min(1, 6 * Math.min(u, f.pulse.duty - u) / f.pulse.duty) : 0; for (const q of U) q.value += ((on ? 0.06 + w * 1.1 : 0) - q.value) * Math.min(1, dt * 9); }
        if (i === 1) {
          uOn.value += ((st.flags.nol !== undefined ? 1 : 0) - uOn.value) * Math.min(1, dt * 5);
          for (const { rings, core, gl } of gyros) { spin += dt * (1.5 - uOn.value * 1.25); rings.forEach((r, j) => r.rotation.set(spin * [0.7, -0.9, 1.2][j] + j, 0, spin * [0.5, 0.8, -0.6][j] + j * 2)); core.position.y = Math.sin(v.time * 1.6) * 0.12 * uOn.value; gl[0].scale.setScalar(1 - uOn.value * 0.999); gl[1].scale.setScalar(0.001 + uOn.value); gl[0].visible = uOn.value < 0.95; gl[1].visible = uOn.value > 0.05; }
        }
        men.forEach((m, j) => { const T = v.time * 0.5 + j * 2; m.position.y = m.userData.p[1] + Math.sin(T) * 0.16; m.rotation.set(0.15 + Math.sin(T * 0.7) * 0.12, m.userData.turn + Math.sin(T * 0.45) * 0.25, 0.12 + Math.cos(T * 0.6) * 0.1); });
      },
      onEvent(e, v) {
        if (e.k !== 'break') return;
        const f = C.floors.find((q) => q.id === e.id);
        if (f) { shards.add([-1.4, f.poly[0][1], 1.4, f.poly[1][1]], f.y + 0.1, 64, v.time); v.rings.add([e.x, f.y, e.z], { color: '#9fe8ff', r: 3, life: 0.7, fill: 1 }); }
        if (e.id === 'sekat' || e.id === 'panel') { shards.add([e.x - 1.2, e.z - 0.4, e.x + 1.2, e.z + 0.4], 0.6, 40, v.time, 4); v.bursts.add([e.x, 0.6, e.z], v.time, { n: 60, color: '#bfe8ff', color2: '#ffffff', speed: 3, up: 3, size: 0.6, life: 1.4, bright: 0.7, gravity: false, dir: [0, 0, 4] }); }
      }
    };
  };

  return {
    sky: SKY, skyUniforms: { uPlanet, uStorm, uPc, uPs }, sun: { dir: [0.72, 0.62, -0.30], color: '#fff4e2', intensity: 6.4 }, hemi: { sky: '#3a4668', ground: '#6f9fdc', intensity: 1.5 }, env: 0.7,
    fog: { color: '#0a1e48', sunColor: '#16356e', density: 0.0022, height: 0, falloff: 0.2, base: -6, start: 34, max: 0.5 },
    look: { exposure: 1.0, bloom: 0.2, contrast: 0.45, saturation: 1.1, tilt: 0.25, focus: 0.42, vignette: 0.7, grain: 0, rays: 0, rayThreshold: 9, shadowTint: [0.93, 0.98, 1.1], lightTint: [1.02, 1, 0.98] },
    debris: '#b9c4d4', splash: { color: '#9fe8ff', color2: '#ffffff', size: 0.3, bright: 3 },
    eventCam: { x: 0, y: 2.5, z: 15, yaw: Math.PI / 2, pitch: 0.32, dist: 22 },
    // Synth pulse in Dorian mode: an arpeggio like a data stream, radio signals, and a slow lead
    music: {
      bpm: 100, root: 52, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 0, 2, 2, 6, 6, 3, 3],
      layers: [
        { v: 'pad', p: '0---------------', o: 0, g: 0.06 }, { v: 'pad', p: '2---------------', o: 0, g: 0.045, pan: 0.25 }, { v: 'pad', p: '4---------------', o: -1, g: 0.055, pan: -0.25 },
        { v: 'pluck', p: ['0.4.7.9.7.4.9.7.', '0.4.7.b.9.7.4.2.'], o: 0, g: 0.05, pan: -0.3 }, { v: 'bass', p: '0.0.0..00.0.0...', o: -2, g: 0.15 }, { v: 'kick', p: '0.......0.......', g: 0.16 },
        { v: 'chime', p: ['............b.b.', '................', '..........9...b.', '................'], o: 1, g: 0.035, pan: 0.5 }, { v: 'glass', p: ['4-------7-------', '................'], o: 1, g: 0.05, pan: 0.2 },
        { v: 'lead', p: ['................', '................', '4-------7---6---', '4-----------2---', '0-------4---2---', '1---------------', '................', '................'], o: 0, g: 0.045 },
        { v: 'kick', p: '....0.......0.0.', g: 0.2, at: 1 }, { v: 'snare', p: '....0.......0...', g: 0.11, at: 1 }, { v: 'hat', p: '..0...0...0.0.0.', g: 0.06, at: 1, pan: 0.15 }, { v: 'mallet', p: ['7.4.0.4.7.4.2.4.', '7.4.0.4.9.7.4.2.'], o: 1, g: 0.05, at: 1, pan: 0.35 }
      ]
    },
    style, backdrop, decorate, enter
  };
}
