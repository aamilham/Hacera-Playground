// Kota Permen: a candy city in daylight above a river of chocolate. Style and scenery only.
// Color code: green jelly throws a ball up, purple jelly keeps its speed, amber caramel stops it, chocolate is the hazard.
import { inPoly } from '../../engine.js';

const SKY = /* glsl */`
vec3 sky(vec3 d) {
  float h = d.y; vec3 c = mix(vec3(0.74, 0.86, 1.02), vec3(0.17, 0.50, 0.95), smoothstep(-0.02, 0.62, h));
  c = mix(c, vec3(1.0, 0.70, 0.74), exp(-max(h, 0.0) * 9.0) * 0.75);
  // Sour belt rainbow
  float ra = acos(clamp(dot(d, normalize(vec3(0.05, -0.17, 1.0))), -1.0, 1.0)), rt = (ra - 0.47) / 0.10;
  if (rt > 0.0 && rt < 1.0) { float q = floor(rt * 5.0); vec3 rb = q < 1.0 ? vec3(0.62, 0.42, 0.95) : q < 2.0 ? vec3(0.30, 0.80, 0.72) : q < 3.0 ? vec3(1.0, 0.86, 0.30) : q < 4.0 ? vec3(1.0, 0.55, 0.25) : vec3(1.0, 0.32, 0.52);
    c = mix(c, rb, 0.60 * smoothstep(0.0, 0.05, rt) * smoothstep(1.0, 0.95, rt) * smoothstep(0.0, 0.18, h) * (0.8 + 0.3 * nz(d.xy * 9.0).b)); }
  vec2 a = cloudLayer(d, 0.16, 0.50, 0.0025, uSun), b = cloudLayer(d.zyx, 0.30, 0.56, 0.004, uSun);
  c = mix(c, mix(vec3(0.96, 0.60, 0.76), vec3(1.05, 1.0, 0.98), a.y), a.x * 0.85); c = mix(c, mix(vec3(0.72, 0.70, 0.96), vec3(1.05, 0.96, 0.98), b.y), b.x * 0.5);
  return mix(c, uFogA.rgb, smoothstep(0.03, -0.05, h));
}`;

export default function build(k) {
  const { THREE, geo, fx, mat, fxMat, floorMat, rand, view } = k;
  const TAU = Math.PI * 2, LY = -1.6, hyp = Math.hypot, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
  const hash = (i, j = 0) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
  const PINK = '#ff86ad', ROSE = '#f0527f', MINT = '#8fe3c6', LEMON = '#ffdf70', CREAM = '#fff0da', CHOC = '#5b2c18', MILK = '#94552f', SKYB = '#9fd4f5', LILAC = '#c3a2ee';
  const PASTEL = [PINK, MINT, LEMON, CREAM, SKYB, LILAC];

  // ---------- Candy shading ----------
  // wrapL: light that goes around the shadow edge, like in soft sugar. grains: sugar that sparkles when the camera moves.
  const CANDY = `
    float wrapL(vec3 n) { float l = dot(n, uFogC.xyz); return sat((l + 0.65) / 1.65) - sat(l); }
    vec3 bumpN(vec3 n0, float h, float k) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, n0), r2 = cross(n0, sx); float dt = dot(sx, r1) * (gl_FrontFacing ? 1.0 : -1.0); vec3 o0 = abs(dt) * n0 - k * sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2); float ol = length(o0); return ol > 1e-9 ? o0 / ol : n0; }
    float grains(vec2 q, vec3 w) { float a = nz(q * 1.9).a, b = nz(q * 2.7 + 0.37).a; vec3 e = normalize(cameraPosition - w); return smoothstep(0.70, 0.95, a) * pow(sat(sin(b * 40.0 + dot(e, vec3(31.0, 17.0, 23.0)))), 14.0); }
    vec2 side2(vec3 w, vec3 n) { vec3 a = abs(n); return a.y > 0.6 ? w.xz : a.x > a.z ? w.zy : w.xy; }`;
  const RE = 'wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);';
  const SOFT = (s, t = '1.0, 0.70, 0.62') => `totalEmissiveRadiance += diffuseColor.rgb * vec3(${t}) * wrapL(wn) * ${s} * uDark.x;`;
  // Broad highlight of a soft light box in front, above the scene
  const GLOSS = (s, w = '0.80, 0.93') => `vec3 gv = normalize(cameraPosition - vWp); float gb = smoothstep(${w}, dot(reflect(-gv, wn), normalize(vec3(-0.30, 0.72, 0.62)))); totalEmissiveRadiance += vec3(1.0, 0.97, 0.94) * gb * ${s} * uDark.x;`;
  const UV = { vpars: 'varying vec2 vQ;', vert: 'vQ = uv;' }, PQ = `varying vec2 vQ; ${CANDY}`;
  const RIM = ['#fff2ea', 0.26, 2.6];

  // ---------- Floor materials ----------
  // dt: exact distance to the border of a round or rounded-square cake. rim: icing at the border, but not across a doorway.
  const BATAS = `float dt; vec2 gd; float al;
    if (uBt.w > -90.0) { vec2 c = (uBt.xy + uBt.zw) * 0.5, h2 = (uBt.zw - uBt.xy) * 0.5, q = vWp.xz - c, a = abs(q) - h2; float l = length(max(a, 0.0)); dt = uRd - l - min(max(a.x, a.y), 0.0); gd = (l > 0.0 ? max(a, 0.0) / l : a.x > a.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * sign(q); al = vWp.x + vWp.z; }
    else { vec2 q = vWp.xz - uBt.xy; float l = length(q); dt = uBt.z - l; gd = q / max(l, 0.001); al = atan(q.y, q.x) * uBt.z; }
    float dd = max(dt, de);`;
  const kue = (f, krim) => floorMat({
    color: '#ffffff', roughness: 0.78, envMapIntensity: 0.55, ao: f.base ? 0 : 0.35,
    uniforms: { uBt: { value: f.round ? new THREE.Vector4(f.round[0], f.round[1], f.round[2], -99) : new THREE.Vector4(...(f.inti || [-99, -99, 99, 99])) }, uRd: { value: f.r || 1.1 }, uKr: { value: new THREE.Color(krim) }, uTn: { value: new THREE.Color(f.isi === 'coklat' ? '#d9c3b8' : '#ffffff') } },
    pars: `uniform vec4 uBt; uniform float uRd; uniform vec3 uKr, uTn; ${CANDY}`,
    surf: `${BATAS}
      vec2 p2 = vWp.xz; float g1 = nz(p2 * 0.045).r, g2 = nz(p2 * 0.31).b, g3 = nz(p2 * 1.3).b;
      // Biscuit tiles with round edges and nine holes in each
      vec2 tq = p2 / 1.86 + 0.5, id = floor(tq), tf = (fract(tq) - 0.5) * 1.86, ab = 0.93 - abs(tf); float ed = min(ab.x, ab.y), jo = smoothstep(0.012, 0.075, ed);
      vec2 hq = tf - clamp(floor(tf / 0.5 + 0.5), -1.0, 1.0) * 0.5; float hl = length(hq), ho = smoothstep(0.066, 0.036, hl);
      vec3 bc = mix(vec3(0.43, 0.215, 0.082), vec3(0.61, 0.345, 0.150), sat(g2 * 0.75 + g1 * 0.55 - 0.12)) * (0.93 + 0.14 * nz(id * 0.137 + 0.21).a) * (0.86 + 0.28 * g3);
      bc *= mix(0.80, 1.0, smoothstep(0.0, 0.34, ed)) * mix(0.50, 1.0, jo) * (1.0 - 0.50 * ho);
      vec2 tn = (ab.x < ab.y ? vec2(sign(tf.x), 0.0) : vec2(0.0, sign(tf.y))) * (1.0 - jo) * 0.75 - hq / max(hl, 0.01) * smoothstep(0.095, 0.05, hl) * (1.0 - ho) * 0.6;
      // Butter cookie around the hole
      float md = smoothstep(1.66, 1.62, dc) * step(abs(vWp.y - uCup.y), 0.5), an = atan(p2.y - uCup.z, p2.x - uCup.x), pt = abs(sin(an * 8.0));
      bc = mix(bc, mix(vec3(0.52, 0.285, 0.12), vec3(0.72, 0.45, 0.21), g2) * (0.84 + 0.22 * smoothstep(0.10, 0.45, pt)) * mix(0.7, 1.0, smoothstep(1.62, 1.35, dc)), md); tn *= 1.0 - md;
      bc *= uTn; float ic = smoothstep(0.018, -0.018, dd - 0.27 - 0.075 * abs(sin(al * 5.4))), sh = smoothstep(0.13, 0.0, dd - 0.27 - 0.075 * abs(sin(al * 5.4)));
      diffuseColor.rgb = mix(bc * (1.0 - 0.45 * sh), uKr * (0.90 + 0.16 * g2), ic); roughnessFactor = mix(0.80 - 0.15 * g2, 0.34, ic);
      tn = mix(tn, -gd * smoothstep(0.12, 0.33, dd) * 0.75, ic);
      normal = normalize(normal + (viewMatrix * vec4(tn.x + (g3 - 0.5) * 0.12 * (1.0 - ic), 0.0, tn.y, 0.0)).xyz); ${RE}
      totalEmissiveRadiance += vec3(1.0, 0.94, 0.86) * grains(p2, vWp) * (0.25 + 0.5 * ic) * uDark.x; ${SOFT('0.55')}`
  });
  const JALUR = `float al, la, tu; if (uJ.z > 0.0) { vec2 r = vWp.xz - uJ.xy; la = length(r) - uJ.z; tu = atan(r.y, r.x) / 6.28318 * floor(uJ.z * 3.14159 + 0.5) * uJ.w; al = tu * 2.0; } else { vec2 dj = vec2(cos(uJ.w), sin(uJ.w)), r = vWp.xz - uJ.xy; al = dot(r, dj); la = r.x * dj.y - r.y * dj.x; tu = al * 0.5; }`;
  const pakaiJalur = (f) => ({ value: new THREE.Vector4(...(f.jalur || [0, 0, 0, 0])) });
  // Glaze on a slide. Chevrons move down the slope.
  const glasir = (f) => floorMat({
    color: '#ffffff', roughness: 0.14, envMapIntensity: 0.9, ao: 0.4, uniforms: { uJ: pakaiJalur(f), uT4: { value: new THREE.Vector4(...(f.jalur?.[2] ? f.jalur.slice(4) : [0, 0, 0, 0])) } }, pars: `uniform vec4 uJ; ${CANDY}`,
    // The engine has flat pieces. The picture shows one smooth helix.
    vpars: 'uniform vec4 uJ, uT4;', vert: 'if (uJ.z > 0.0) { float ta = mod(atan(transformed.z - uJ.y, transformed.x - uJ.x) - uT4.x + 0.3, 6.28318) - 0.3; transformed.y = mix(uT4.z, uT4.w, ta / (uT4.y - uT4.x)) - 0.006; }',
    surf: `${JALUR} float g2 = nz(vWp.xz * 0.21).b, fr = fract(tu + abs(la) * 0.34 - uT * 0.55), ch = smoothstep(0.0, 0.05, fr) * smoothstep(0.42, 0.36, fr) * smoothstep(1.02, 0.78, abs(la));
      vec3 mi = mix(vec3(0.125, 0.40, 0.355), vec3(0.20, 0.52, 0.455), g2); diffuseColor.rgb = mix(mi, vec3(0.55, 0.80, 0.66), ch * 0.58) * mix(0.72, 1.0, smoothstep(1.22, 0.85, abs(la)));
      normal = normalize(normal + (viewMatrix * vec4((nz(vWp.xz * 0.12).r - 0.5) * 0.35, 0.0, (nz(vWp.zx * 0.12 + 0.3).r - 0.5) * 0.35, 0.0)).xyz); ${RE}
      totalEmissiveRadiance += vec3(0.30, 0.55, 0.45) * ch * 0.16; ${GLOSS('0.20', '0.88, 0.99')} ${SOFT('0.4', '0.7, 1.0, 0.85')}`
  });
  const WAFEL = `float cw = 0.42; vec2 wq = (fract(vec2(al, la + 0.21) / cw) - 0.5) * cw, wa = abs(wq); float pit = smoothstep(0.180, 0.130, max(wa.x, wa.y)), wall = smoothstep(0.115, 0.16, max(wa.x, wa.y)) * (1.0 - smoothstep(0.18, 0.195, max(wa.x, wa.y))); vec2 wn2 = (wa.x > wa.y ? vec2(sign(wq.x), 0.0) : vec2(0.0, sign(wq.y))) * wall * 0.8;`;
  const wafel = (f, a, b) => floorMat({
    color: '#ffffff', roughness: 0.7, envMapIntensity: 0.6, ao: 0.4, uniforms: { uJ: pakaiJalur(f), uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) } }, pars: `uniform vec4 uJ; uniform vec3 uA, uB; ${CANDY}`,
    surf: `${JALUR} ${WAFEL} float g2 = nz(vWp.xz * 0.37).b, g3 = nz(vWp.xz * 1.4).b; diffuseColor.rgb = mix(uB, uA, pit) * (0.72 + 0.45 * g2) * (0.86 + 0.28 * g3);
      vec2 dj = uJ.z > 0.0 ? vec2(1.0, 0.0) : vec2(cos(uJ.w), sin(uJ.w)); vec2 wv = -(dj * wn2.x + vec2(dj.y, -dj.x) * wn2.y); normal = normalize(normal + (viewMatrix * vec4(wv.x, 0.0, wv.y, 0.0)).xyz); ${RE} ${SOFT('0.5')}`
  });
  const makaronTop = (tint) => floorMat({
    color: tint, roughness: 0.6, envMapIntensity: 0.6, ao: 0.3, pars: CANDY,
    surf: `float g2 = nz(vWp.xz * 0.5).b, g3 = nz(vWp.xz * 1.7).b; diffuseColor.rgb *= (0.80 + 0.32 * g2) * (0.90 + 0.2 * g3); normal = normalize(normal + (viewMatrix * vec4(g3 - 0.5, 0.0, g2 - 0.5, 0.0)).xyz * 0.16); ${RE} totalEmissiveRadiance += vec3(1.0) * grains(vWp.xz, vWp) * 0.4; ${SOFT('0.6')}`
  });
  // Caramel: a thick drop with a round rim. It moves very slowly.
  const karamel = (f) => floorMat({
    color: '#ffffff', roughness: 0.07, envMapIntensity: 1.5, ao: 0, uniforms: { uBt: { value: new THREE.Vector4(...f.round, 0) } }, pars: `uniform vec4 uBt; ${CANDY}`,
    surf: `vec2 kq = vWp.xz - uBt.xy; float kl = length(kq), ka = atan(kq.y, kq.x), kr = uBt.z * (0.93 + 0.045 * sin(ka * 3.0 + uBt.x) + 0.035 * sin(ka * 5.0 + 2.0)), ke = kr - kl; if (ke < 0.0) discard;
      vec2 sw = kq * 0.35 + vec2(sin(kl * 5.0 - uT * 0.5), cos(kl * 4.0 - uT * 0.4)) * 0.05; float s1 = nz(sw + uBt.xy).r, s2 = nz(sw * 1.4 - uT * 0.004).r;
      diffuseColor.rgb = mix(vec3(0.42, 0.115, 0.008), vec3(0.80, 0.335, 0.035), sat(s1 * 1.2 - 0.25 + smoothstep(0.35, 0.0, ke) * 0.6)); float rb = smoothstep(0.20, 0.0, ke);
      normal = normalize(normal + (viewMatrix * vec4(kq.x / kl * rb * 1.2 + (s1 - 0.5) * 0.35, 0.0, kq.y / kl * rb * 1.2 + (s2 - 0.5) * 0.35, 0.0)).xyz); ${RE}
      totalEmissiveRadiance += vec3(0.85, 0.30, 0.02) * (0.10 + 0.22 * smoothstep(0.45, 0.65, s1)); ${GLOSS('0.34', '0.94, 0.99')}`
  });

  const simpan = new Map(), sekali = (key, make) => simpan.get(key) || simpan.set(key, make()).get(key); // one material for all pieces of a slide

  // ---------- Prop materials ----------
  const uLv = { value: LY };
  // Everything that stands in the river has a dark line of chocolate at the level.
  const CELUP = `float cz = vWp.y - uLv, cn = nz(vec2(vWp.x + vWp.z, vWp.y) * 0.21).b; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.034, 0.014), smoothstep(0.02, -0.02, cz - 0.15 - (cn - 0.5) * 0.22)); diffuseColor.rgb *= 0.72 + 0.28 * smoothstep(0.0, 1.1, cz);`;
  const cream = mat({ color: '#ffffff', vertexColors: true, roughness: 0.42, envMapIntensity: 0.55, rim: RIM, pars: CANDY, surf: `vec2 q2 = side2(vWp, wn); float c1 = nz(q2 * 0.21).r, c2 = nz(q2 * 0.9).b; diffuseColor.rgb *= 0.88 + 0.20 * c2; normal = bumpN(normal, c1 * 0.7 + c2 * 0.10, 0.05); ${RE} ${SOFT('0.9', '1.0, 0.74, 0.70')}` });
  // Cake side. vQ is (distance along the edge, depth below the top).
  const sponge = mat({
    color: '#ffffff', vertexColors: true, roughness: 0.92, envMapIntensity: 0.4, rim: RIM, ...UV, uniforms: { uLv }, pars: `uniform float uLv; ${PQ}`,
    surf: `float n1 = nz(vQ * 0.33).b, n2 = nz(vQ * 1.1).b, n3 = nz(vQ * 0.8 + 0.3).g, fy = fract(vQ.y / 0.58) + (n1 - 0.5) * 0.05; float cr = smoothstep(0.60, 0.635, fy) * smoothstep(0.99, 0.955, fy), jam = smoothstep(0.545, 0.575, fy) * smoothstep(0.63, 0.61, fy);
      vec3 sp = vColor.rgb * (0.60 + 0.34 * n1 + 0.34 * n2) * (1.0 - 0.42 * smoothstep(0.16, 0.05, n3)); diffuseColor.rgb = mix(mix(sp, sp * vec3(0.75, 0.22, 0.28), jam), vec3(0.94, 0.82, 0.68), cr);
      roughnessFactor = mix(0.95, 0.45, max(cr, jam)); normal = bumpN(normal, (n2 * 0.8 + n3 * 0.6) * (1.0 - cr) + cr * 0.3, 0.03); ${RE} ${CELUP} ${SOFT('0.8')}`
  });
  // Hard candy with stripes along a tube. vQ is (length, turn).
  const cane = mat({ color: '#ffffff', vertexColors: true, roughness: 0.13, envMapIntensity: 1.0, rim: RIM, ...UV, pars: PQ, surf: `float cf = fract(vQ.x * 1.25 + vQ.y), cw = fwidth(vQ.x * 1.25 + vQ.y) + 0.02, cs = smoothstep(0.5 - cw, 0.5 + cw, cf) * smoothstep(1.0, 1.0 - cw * 2.0, cf); diffuseColor.rgb = mix(vColor.rgb, vec3(0.95, 0.87, 0.78), cs); ${GLOSS('0.22', '0.90, 0.97')} ${SOFT('0.7')}` });
  // Lollipop disc. vQ is the position on the disc, -1 to 1.
  const swirl = mat({ color: '#ffffff', vertexColors: true, roughness: 0.10, envMapIntensity: 1.1, rim: RIM, ...UV, pars: PQ, surf: `float sr = length(vQ), sa = atan(vQ.y, vQ.x) / 6.28318, sf = fract(sa * 3.0 + sr * 1.5 - sr * sr * 0.45), sw = fwidth(sr) * 2.4 + 0.02, sm = smoothstep(0.5 - sw, 0.5 + sw, sf) * smoothstep(1.0, 1.0 - sw * 2.0, sf); diffuseColor.rgb = mix(vColor.rgb, vec3(0.97, 0.89, 0.80), sm); normal = bumpN(normal, sm * 0.5, 0.03); ${RE} ${GLOSS('0.32')} ${SOFT('0.9')}` });
  // Gummy: light goes in on the bright side and glows on the other side. Sugar grains cover it.
  const GUMMY = (g) => `float nv = sat(dot(normal, normalize(vViewPosition))), th = pow(1.0 - nv, 1.4), bk = sat(0.5 - 0.6 * dot(wn, uFogC.xyz)); vec3 gc = diffuseColor.rgb; diffuseColor.rgb *= 0.55 + 0.25 * nz(vWp.xz * 0.6 + vWp.y * 0.4).r; totalEmissiveRadiance += gc * (0.10 + 0.42 * th + 0.50 * bk * bk) * ${g} * uDark.x;`;
  const gummy = mat({ color: '#ffffff', vertexColors: true, roughness: 0.26, envMapIntensity: 0.9, rim: RIM, pars: CANDY, surf: `${GUMMY('1.0')} vec2 q2 = side2(vWp, wn); float sg = nz(q2 * 1.8).a; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), smoothstep(0.62, 0.9, sg) * 0.20); totalEmissiveRadiance += vec3(1.0) * grains(q2, vWp) * 0.8 * uDark.x; ${GLOSS('0.22')}` });
  const glaze = mat({ color: '#ffffff', vertexColors: true, roughness: 0.12, envMapIntensity: 1.1, rim: RIM, pars: CANDY, surf: `vec2 q2 = side2(vWp, wn); normal = bumpN(normal, nz(q2 * 0.16).r, 0.12); ${RE} ${GLOSS('0.30')} ${SOFT('0.7')}` });
  const roti = mat({ color: '#ffffff', vertexColors: true, roughness: 0.85, envMapIntensity: 0.45, rim: RIM, uniforms: { uLv }, pars: `uniform float uLv; ${CANDY}`, surf: `vec2 q2 = side2(vWp, wn); float n1 = nz(q2 * 0.25).b, n2 = nz(q2 * 1.2).b; diffuseColor.rgb *= (0.66 + 0.40 * n1) * (0.80 + 0.40 * n2); normal = bumpN(normal, n2 * 0.7 + n1 * 0.4, 0.03); ${RE} ${CELUP} ${SOFT('0.7')}` });
  // Waffle: vQ in units of one cell
  const waffle = mat({ color: '#ffffff', vertexColors: true, roughness: 0.75, envMapIntensity: 0.5, rim: RIM, ...UV, uniforms: { uLv }, pars: `uniform float uLv; ${PQ}`, surf: `vec2 wq = abs(fract(vQ) - 0.5); float wm = max(wq.x, wq.y), wd = fwidth(vQ.x) + fwidth(vQ.y), ri = smoothstep(0.33 - wd, 0.41 + wd, wm); float n1 = nz(vQ * 0.13).b; diffuseColor.rgb *= (0.72 + 0.40 * n1) * mix(0.62, 1.12, ri); normal = bumpN(normal, ri, 0.04); ${RE} ${CELUP} ${SOFT('0.7')}` });
  const kapas = mat({ color: '#ffffff', vertexColors: true, roughness: 1, envMapIntensity: 0.5, rim: ['#fff4fa', 0.55, 1.8], pars: CANDY, vert: 'transformed += normal * (sin(uT * 0.9 + wp0.x * 1.1 + wp0.z) * 0.012);', surf: `vec2 q2 = side2(vWp, wn); float fa = nz(q2 * 0.13).r * 6.0, f1 = nz(rot(fa) * q2 * vec2(0.22, 0.75)).b, f2 = nz(q2 * 0.35).r; diffuseColor.rgb *= 0.80 + 0.22 * f1 + 0.18 * f2; normal = bumpN(normal, f1 * 0.5 + f2, 0.05); ${RE} ${SOFT('1.3', '1.0, 0.78, 0.88')}` });
  const lampu = mat({ color: '#ffd98a', emissive: '#ffb43a', emissiveIntensity: 0.85, vertexColors: true, roughness: 0.2 });
  const bayang = mat({ color: '#ffffff', colorWrite: false, depthWrite: false }); // simple shapes that only cast shadows
  const sprink = mat({ color: '#ffffff', roughness: 0.25, envMapIntensity: 0.8, rim: RIM });
  // Chocolate that falls. vQ is (across, length along the fall).
  const uBanjir = { value: 0 };
  const tuang = mat({ color: '#ffffff', roughness: 0.28, envMapIntensity: 0.5, side: THREE.DoubleSide, ...UV, uniforms: { uBanjir }, vert: 'vQ = uv; transformed.x += uv.x * uBanjir * 0.5; transformed += normal * (sin(uv.y * 2.1 - uT * 5.0 + uv.x * 1.3) * 0.07 + sin(uv.y * 0.9 - uT * 3.1 + uv.x * 2.4) * 0.06) * (1.0 + uBanjir * 1.6);', vpars: 'varying vec2 vQ; uniform float uBanjir;', pars: `uniform float uBanjir; ${PQ}`,
    surf: `float bt = vQ.y - uT * 4.6, s1 = nz(vec2(vQ.x * 0.10, bt * 0.016)).r, s2 = nz(vec2(vQ.x * 0.20 + 0.3, bt * 0.026)).r;
      diffuseColor.rgb = mix(vec3(0.085, 0.024, 0.008), vec3(0.255, 0.086, 0.026), smoothstep(0.32, 0.70, s1)); vec3 fv = normalize(cameraPosition - vWp); vec3 fn = normalize(wn + vec3(s2 - 0.5, 0.0, 0.0) * 0.9); float kd = dot(reflect(-fv, fn), normalize(vec3(-0.42, 0.62, -0.66)));
      totalEmissiveRadiance += (vec3(1.0, 0.84, 0.70) * smoothstep(0.80, 0.98, kd) * 0.42 + vec3(0.62, 0.30, 0.20) * pow(1.0 - sat(dot(fv, wn)), 2.5) * 0.35) * uDark.x; ${SOFT('0.6')}` });

  // ---------- Shapes ----------
  // Smooth sheet: fn(u, v) returns [x, y, z, s, t]. u goes around or along, v goes from the top or center to the bottom.
  const sheet = (nu, nv, fn) => {
    const P = [], N = [], e = 2e-3, at = (u, v) => { const a = fn(u + e, v), b = fn(u - e, v), c = fn(u, v + e), d = fn(u, v - e), x1 = a[0] - b[0], y1 = a[1] - b[1], z1 = a[2] - b[2], x2 = c[0] - d[0], y2 = c[1] - d[1], z2 = c[2] - d[2], n = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2], l = hyp(...n); return l > 1e-10 ? n.map((q) => q / l) : null; };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; P.push(fn(u, v)); N.push(at(u, v) || at(u, v < 0.5 ? v + 0.02 : v - 0.02) || [0, 1, 0]); }
    const pos = [], nor = [], uv = [], add = (i) => { pos.push(P[i][0], P[i][1], P[i][2]); nor.push(...N[i]); uv.push(P[i][3] ?? 0, P[i][4] ?? 0); };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, c = a + nu + 1; for (const q of [a, a + 1, c + 1, a, c + 1, c]) add(q); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  };
  const knots = (pts) => (v) => { const f = clamp(v, 0, 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), g = f - i; return pts[i].map((q, m) => q + (pts[i + 1][m] - q) * g); };
  // Turned shape from a list of [radius, height], top to bottom. wob(angle, v) changes the radius.
  const turned = (pts, seg, nv, wob = () => 1, uvs = [1, 1]) => { const f = knots(pts); return sheet(seg, nv, (u, v) => { const a = u * TAU, [r, y] = f(v), q = r * wob(a, v); return [Math.cos(a) * q, y, Math.sin(a) * q, u * uvs[0], v * uvs[1]]; }); };
  // Closed shape around a distance function (surface nets)
  const cair = (sdf, [x0, y0, z0, x1, y1, z1], s) => {
    const nx = Math.ceil((x1 - x0) / s) + 1, ny = Math.ceil((y1 - y0) / s) + 1, nz = Math.ceil((z1 - z0) / s) + 1, F = new Float32Array(nx * ny * nz), id = (i, j, l) => (l * ny + j) * nx + i, V = new Map(), pos = [], nor = [];
    for (let l = 0; l < nz; l++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[id(i, j, l)] = sdf(x0 + i * s, y0 + j * s, z0 + l * s);
    const vert = (i, j, l) => {
      const key = id(i, j, l); if (V.has(key)) return V.get(key);
      let x = 0, y = 0, z = 0, n = 0;
      for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) { const p = [a & 1, (a >> 1) & 1, a >> 2], q = [b & 1, (b >> 1) & 1, b >> 2], fa = F[id(i + p[0], j + p[1], l + p[2])], fb = F[id(i + q[0], j + q[1], l + q[2])]; if (fa < 0 === fb < 0) continue; const t = fa / (fa - fb); x += p[0] + (q[0] - p[0]) * t; y += p[1] + (q[1] - p[1]) * t; z += p[2] + (q[2] - p[2]) * t; n++; }
      const p = [x0 + (i + x / n) * s, y0 + (j + y / n) * s, z0 + (l + z / n) * s], e = 0.01, g = [sdf(p[0] + e, p[1], p[2]) - sdf(p[0] - e, p[1], p[2]), sdf(p[0], p[1] + e, p[2]) - sdf(p[0], p[1] - e, p[2]), sdf(p[0], p[1], p[2] + e) - sdf(p[0], p[1], p[2] - e)], m = hyp(...g) || 1, r = [p, g.map((q) => q / m)];
      V.set(key, r); return r;
    };
    const quad = (a, b, c, d, flip) => { for (const v of flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) { pos.push(...v[0]); nor.push(...v[1]); } };
    for (let l = 1; l < nz - 1; l++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const f = F[id(i, j, l)] < 0;
      if (f !== F[id(i + 1, j, l)] < 0) quad(vert(i, j - 1, l - 1), vert(i, j, l - 1), vert(i, j, l), vert(i, j - 1, l), !f);
      if (f !== F[id(i, j + 1, l)] < 0) quad(vert(i - 1, j, l - 1), vert(i - 1, j, l), vert(i, j, l), vert(i, j, l - 1), !f);
      if (f !== F[id(i, j, l + 1)] < 0) quad(vert(i - 1, j - 1, l), vert(i, j - 1, l), vert(i, j, l), vert(i - 1, j, l), !f);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return geo.boxUV(g);
  };
  const smin = (a, b, h) => { const q = Math.max(h - Math.abs(a - b), 0) / h; return Math.min(a, b) - q * q * h * 0.25; };
  const bola = (x, y, z, c, r) => (Array.isArray(r) ? (hyp((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]) - 1) * Math.min(...r) : hyp(x - c[0], y - c[1], z - c[2]) - r);
  const kapsul = (x, y, z, a, b, r) => { const d = b.map((q, i) => q - a[i]), p = [x - a[0], y - a[1], z - a[2]], t = clamp((p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, 1); return hyp(p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t) - r; };
  // Tube with uv.x in world units
  const tabung = (pts, r, seg = 12, rad = 8) => { const g = geo.tube(pts, r, seg, rad), u = g.attributes.uv; let l = 0; for (let i = 1; i < pts.length; i++) l += hyp(...pts[i].map((q, j) => q - pts[i - 1][j])); for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * l); return g; };

  // Depth of the icing that runs down at distance s along an edge
  const lelehan = (s, k0 = 1) => {
    let d = 0.17 + 0.03 * Math.sin(s * 4.1);
    for (let i = Math.floor(s / 0.44) - 1; i <= Math.floor(s / 0.44) + 1; i++) { const c = (i + 0.5 + (hash(i, 1) - 0.5) * 0.5) * 0.44, w = 0.11 + 0.07 * hash(i, 2), q = Math.abs(s - c) / w; if (q < 1) d = Math.max(d, 0.17 + (0.08 + 0.62 * hash(i, 3) ** 2) * k0 * (1 - q ** 2.6) ** 0.45); }
    return d;
  };
  const LIP = (D) => knots([[-0.03, 0.012], [0.08, 0.045], [0.17, 0.02], [0.215, -0.07], [0.215, -0.07 - (D - 0.07) * 0.55], [0.205, -D + 0.05], [0.16, -D], [0.09, -D + 0.02]]);
  const ISI = (d) => { const q = ((d / 0.58) % 1 + 1) % 1; return q < 0.6 ? 0.045 + 0.05 * Math.sin((q / 0.6) * Math.PI) : 0.06 + 0.075 * Math.sin(((q - 0.6) / 0.4) * Math.PI); };

  // Piped cream: a star nozzle with a twist
  const olesan = (n, m) => [0, 1, 2].map((q) => sheet(n, m, (u, v) => { const a = u * TAU, r = 0.188 * Math.pow(clamp(v, 0.0005, 1), 0.6) * (1 - 0.12 * v * v) * (1 + 0.17 * Math.cos(a * 5 + (1 - v) * 2.6 + q) * Math.min(1, v * 2.5)), y = 0.37 * Math.pow(clamp(1 - v, 0, 1), 1.15) - 0.03, l = (1 - v) ** 2 * 0.07; return [Math.cos(a) * r + l * Math.cos(q * 2.1), y, Math.sin(a) * r + l * Math.sin(q * 2.1)]; })), oles = olesan(16, 4), olesJauh = olesan(10, 3);
  const kerucut = geo.lathe([[0, 0], [0.18, 0.02], [0.13, 0.2], [0, 0.35]], 5);
  const mutiara = geo.ball(1, 10, 7), butir = (() => { const g = turned([[0, 0.5], [0.13, 0.47], [0.17, 0.36], [0.17, -0.36], [0.13, -0.47], [0, -0.5]], 5, 3); return g; })();
  const marshG = turned([[0, 0.62], [0.7, 0.62], [0.95, 0.5], [1, 0.3], [1, -0.4], [0.9, -0.6]], 18, 8), cincinG = geo.torus(0.72, 0.34, 14, 6);
  const gumdropG = turned([[0, 1], [0.3, 0.985], [0.55, 0.9], [0.72, 0.72], [0.84, 0.42], [0.94, 0.12], [0.98, 0], [0.9, -0.06]], 22, 9), gumKecil = turned([[0, 1], [0.6, 0.88], [0.9, 0.4], [1, 0]], 9, 3);
  const macaronG = (() => {
    const kaki = (a, v) => 1 + 0.030 * Math.sin(a * 23) * Math.sin(a * 9 + 1), up = turned([[0, 0.5], [0.45, 0.485], [0.75, 0.42], [0.94, 0.30], [1.0, 0.18]], 28, 5), foot = turned([[1.0, 0.18], [1.05, 0.15], [1.055, 0.08], [0.98, 0.055]], 46, 2, kaki), fill = turned([[0.95, 0.07], [1.0, 0.03], [1.0, -0.03], [0.95, -0.07]], 28, 2), M = geo.matrix([0, 0, 0], [Math.PI, 0, 0]);
    return { shell: [[up, null], [foot, null], [up, M], [foot, M]], fill };
  })();
  const makaron = (b, p, r, tint, rot = 0, h = 1) => { const M = geo.matrix(p, rot, [r, r * h, r]); for (const [g, m] of macaronG.shell) b.add(g, cream, m ? M.clone().multiply(m) : M, 0, 1, tint); b.add(macaronG.fill, glaze, M, 0, 1, CREAM); };
  const permenG = (() => { const g = turned([[0, 0.17], [0.6, 0.165], [0.85, 0.12], [1, 0], [0.85, -0.12], [0.6, -0.165], [0, -0.17]], 26, 6); g.rotateX(Math.PI / 2); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), p.getY(i)); return g; })();
  // Lollipop: disc on a stick. r: radius of the disc, h: height of its center
  const lolipop = (b, [x, y, z], r, h, tint, turn = 0, lean = 0) => { const M = geo.matrix([x, y, z], [0, turn, lean]); b.add(tabung([[0, -0.3, 0], [0, h * 0.5, 0], [0, h, 0]], r * 0.085, 3, 8), cream, M); b.add(permenG, swirl, M.clone().multiply(geo.matrix([0, h, 0], 0, r)), 0, 1, tint); };
  const tongkat = (b, [x, y, z], h, tint, turn = 0, r = 0.09) => { const q = h * 0.22, pts = [[0, -0.4, 0], [0, h * 0.4, 0], [0, h - q, 0]]; for (let i = 1; i <= 6; i++) { const a = (i / 6) * 3.5; pts.push([q - Math.cos(a) * q, h - q + Math.sin(a) * q, 0]); } b.add(tabung(pts, r, 26, 9), cane, [x, y, z], turn, 1, tint); };
  const gumpalan = (sel) => [0, 1, 2].map((q) => { const c = Array.from({ length: 7 }, (_, i) => { const a = i * 2.4 + q, m = i ? 0.46 : 0; return [[Math.cos(a) * m, 0.1 + 0.42 * hash(i, q) - (i ? 0.1 : -0.15), Math.sin(a) * m], (i ? 0.40 : 0.55) + 0.12 * hash(i, q + 5)]; }); return cair((x, y, z) => { let d = 9; for (const [p, r] of c) d = smin(d, bola(x, y, z, p, r), 0.16); return d + 0.035 * Math.sin(x * 9 + q) * Math.sin(y * 8) * Math.sin(z * 9 + 1); }, [-1.3, -0.8, -1.3, 1.3, 1.4, 1.3], sel); }), gumpal = gumpalan(0.165), gumpalJauh = gumpalan(0.27);
  // Cotton candy tree on a wafer stick
  const pohon = (b, p, s, tint, h = 1.5, far = false) => { b.add(tabung([[0, -0.3, 0], [0.04, h * 0.5, 0.02], [0, h, 0]], (t) => 0.13 - t * 0.04, 6, 8), roti, p, rand() * 6, [s, s, s], '#b9713c'); b.add((far ? gumpalJauh : gumpal)[Math.floor(rand() * 3)], kapas, [p[0], p[1] + (h + 0.35) * s, p[2]], rand() * 6.3, [s, s * 1.08, s], tint); };
  const beruangG = cair((x, y, z) => {
    const m = Math.abs(x); let d = bola(x, y, z, [0, 0.62, 0.02], [0.40, 0.50, 0.35]);
    d = smin(d, bola(x, y, z, [0, 1.27, 0], [0.37, 0.34, 0.33]), 0.10); d = smin(d, bola(m, y, z, [0.26, 1.56, 0.02], [0.135, 0.135, 0.09]), 0.06); d = smin(d, bola(x, y, z, [0, 1.17, -0.29], [0.15, 0.115, 0.13]), 0.06);
    d = smin(d, kapsul(m, y, z, [0.34, 0.86, -0.06], [0.30, 0.72, -0.40], 0.115), 0.09); d = smin(d, kapsul(m, y, z, [0.25, 0.20, -0.08], [0.31, 0.16, -0.42], 0.16), 0.10);
    d = Math.max(d, -bola(m, y, z, [0.135, 1.33, -0.335], 0.05)); return d;
  }, [-0.62, -0.08, -0.72, 0.62, 1.8, 0.5], 0.052);
  const donat = (b, p, r, tint, rot = 0) => {
    const M = geo.matrix(p, rot, r), ring = (R, q, a0, a1, nv, wob) => sheet(30, nv, (u, v) => { const a = u * TAU, t = a0 + (wob ? a1 + 0.22 * Math.sin(a * 7) + 0.12 * Math.sin(a * 3 + 1) - a0 : a1 - a0) * v, w = R + Math.cos(t) * q; return [Math.cos(a) * w, Math.sin(t) * q, Math.sin(a) * w]; });
    b.add(ring(0.66, 0.34, Math.PI, -Math.PI, 12), roti, M, 0, 1, '#d9954f'); b.add(ring(0.66, 0.365, Math.PI * 1.02, -0.02, 9, true), glaze, M, 0, 1, tint);
    for (let i = 0; i < 26; i++) { const a = rand() * TAU, t = 0.6 + rand() * 1.9, w = 0.66 + Math.cos(t) * 0.375; b.add(butir, glaze, M.clone().multiply(geo.matrix([Math.cos(a) * w, Math.sin(t) * 0.375, Math.sin(a) * w], [Math.PI / 2, 0, rand() * 3], 0.11)), 0, 1, PASTEL[i % 6]); }
  };
  const scoopG = [0, 1].map((q) => sheet(26, 10, (u, v) => { const a = u * TAU, n = Math.sin(a * 5 + q) * 0.5 + Math.sin(a * 11 + q * 3) * 0.3 + Math.sin(a * 17) * 0.2, t = v * 1.95, sk = clamp((v - 0.74) / 0.26, 0, 1), r = Math.sin(Math.min(t, 1.62)) * (1 + 0.16 * Math.sin(sk * Math.PI) * (1 + n * 0.5)) - sk ** 2 * 0.12, y = Math.cos(t) * (1 + 0.02 * n) - sk * 0.05 * (1 + n); const m = 1 + 0.022 * Math.sin(a * 7 + t * 9) * Math.sin(t * 11 + q) + 0.016 * Math.sin(a * 13 - t * 6); return [Math.cos(a) * r * m, y * m, Math.sin(a) * r * m]; }));
  const swirlTop = (turns, seg = 40, nv = 26) => sheet(seg, nv, (u, v) => { const a = u * TAU, t = clamp(v, 0, 1), c = Math.pow(t, 0.72), ph = ((1 - t) * turns + u) * TAU, r = c * 0.92 + 0.115 * Math.sin(ph) * Math.min(1, t * 4), y = (1 - Math.pow(t, 1.25)) * 1.15 + 0.05 * Math.cos(ph) * Math.min(1, t * 4); return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  const krimG = swirlTop(3, 30, 18), krimJauh = swirlTop(3, 16, 10), wadahG = turned([[1, 1], [0.99, 0.96], [0.74, 0]], 72, 3, (a) => 1 + 0.035 * Math.sign(Math.sin(a * 24)));
  const cupcake = (b, [x, y, z], s, tint, cup, far) => { const t = rand() * 6; b.add(wadahG, cream, [x, y, z], t, [s, s * 0.95, s], cup); b.add(far ? krimJauh : krimG, cream, [x, y + 0.86 * s, z], t, s * 1.06, tint); b.add(mutiara, glaze, [x, y + 2.05 * s, z], 0, s * 0.2, '#e0315a'); };

  // Hill of cake layers: icing on top of each layer. Returns the height of the top.
  const meses = [], darat = [];
  const bukit = (b, x, z, r, h, col, o = {}) => {
    const { y = LY - 0.35, isi = '#e2ad62', seg = 40, kz = clamp(r / 2.6, 0.8, 4), n = 0, puncak = 0.10 } = o, p1 = rand() * 9, p2 = (darat.push([x, z, r]), rand() * 9), R = (a) => r * (1 + 0.075 * Math.sin(a * 2 + p1) + 0.05 * Math.sin(a * 3 + p2) + 0.022 * Math.sin(a * 7 + p1)), top = y + h, s0 = rand() * 50;
    b.add(sheet(o.far && r < 8 ? 26 : seg, Math.max(3, Math.round((h / (0.58 * kz)) * 3.4)), (u, v) => { const a = u * TAU, d = v * h, q = R(a) + ISI(d / kz) * kz - 0.05; return [x + Math.cos(a) * q, top - d, z + Math.sin(a) * q, a * r / kz + s0, d / kz]; }), sponge, [0, 0, 0], 0, 1, isi);
    const nu = Math.min(o.far ? (r > 8 ? 80 : 42) : 70, Math.round((TAU * r) / (0.085 * kz)));
    b.add(sheet(nu, o.far ? 7 : 9, (u, v) => {
      const a = u * TAU, q = R(a), D = lelehan((a * r) / kz + s0), dm = r * puncak;
      const [o1, y1] = v < 0.38 ? [q * (v / 0.38) * 0.93, dm * (1 - (v / 0.38) ** 2) + 0.045 * kz] : (() => { const [i, j] = LIP(D)((v - 0.38) / 0.62); return [q - 0.03 * kz + i * kz * 1.15, j * kz]; })();
      return [x + Math.cos(a) * o1, top + y1, z + Math.sin(a) * o1];
    }), cream, [0, 0, 0], 0, 1, col);
    for (let i = 0; i < n; i++) { const a = rand() * TAU, q = Math.sqrt(rand()) * 0.86; meses.push([[x + Math.cos(a) * R(a) * q, top + r * puncak * (1 - q * q) + 0.05 * kz, z + Math.sin(a) * R(a) * q], [Math.PI / 2 + (rand() - 0.5) * 0.4, 0, rand() * 6], 0.17 * Math.min(1.6, kz) * (0.8 + rand() * 0.4), PASTEL[Math.floor(rand() * 6)]]); }
    return top + 0.04 * kz;
  };
  const taburan = (parent, list, cast = false) => list.length && geo.scatter(parent, butir, sprink, list, { cast });

  // Gingerbread house. The front looks toward -z.
  const rumah = (b, [x, y, z], s, turn, atap = PINK) => {
    const M = geo.matrix([x, y, z], turn, s), at = (g, m, p, r = 0, sc = 1, t) => b.add(g, m, M.clone().multiply(geo.matrix(p, r, sc)), 0, 1, t), G = '#c07a3e', W = 1, H = 1.25, T = 2.1, D = 1.5;
    at(geo.extrude([[-W, -0.4], [W, -0.4], [W, H], [0, T], [-W, H]], D, 0.03), roti, [0, 0, 0], 0, 1, G);
    const an = Math.atan2(T - H, W), L = hyp(W, T - H) + 0.32;
    for (const q of [-1, 1]) {
      at(geo.box(L, 0.13, D + 0.42, 0.05), glaze, [q * (W + 0.1) * 0.5, (H + T) / 2 - 0.02, 0], [0, 0, -q * an], 1, atap);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) at(gumKecil, gummy, [q * (0.24 + i * 0.27), T + 0.10 - (0.24 + i * 0.27) * Math.tan(an), -0.66 + j * 0.44 + (i % 2) * 0.1], [0, 0, -q * an], [0.10, 0.08, 0.10], [LEMON, MINT, LILAC, CREAM][(i + j * 3) % 4]);
      for (const f of [-1, 1]) { const zf = f * (D / 2 + 0.22); at(tabung([[0, T + 0.10, zf], [q * W * 0.6, (T + 0.1) + (H - T) * 0.6, zf], [q * (W + 0.17), H - 0.06, zf]], 0.075, 8, 7), cream, [0, 0, 0], 0, 1, CREAM); }
      for (let i = 0; i < 6; i++) at(oles[0], cream, [q * (W + 0.17), H - 0.14, -0.86 + i * 0.345], [q * 0.2, 0, -q * 1.9], 0.62, CREAM);
      at(tabung([[q * W, -0.3, -D / 2 - 0.03], [q * W, 0.5, -D / 2 - 0.03], [q * W, H, -D / 2 - 0.03]], 0.08, 4, 8), cane, [0, 0, 0], 0, 1, q > 0 ? PINK : MINT);
      at(geo.box(0.42, 0.42, 0.07, 0.03), lampu, [q * 0.58, 0.55, -D / 2 - 0.02]);
      for (const [px, py, w, h] of [[0, 0.52, 0.52, 0.05], [0, 0.95, 0.52, 0.05], [-0.24, 0.55, 0.05, 0.42], [0.24, 0.55, 0.05, 0.42], [0, 0.55, 0.035, 0.42], [0, 0.74, 0.42, 0.035]]) at(geo.box(w, h, 0.08, 0.02), cream, [q * 0.58 + px, py, -D / 2 - 0.05], 0, 1, CREAM);
      at(geo.box(0.07, 0.5, 0.5, 0.03), lampu, [q * W, 0.5, 0.1]); 
    }
    for (let i = 0; i < 7; i++) at(oles[i % 3], cream, [0, T + 0.10, -0.9 + i * 0.3], 0, 0.8, CREAM);
    at(geo.extrude([[-0.22, 0], [0.22, 0], [0.22, 0.52], [0.13, 0.68], [0, 0.74], [-0.13, 0.68], [-0.22, 0.52]], 0.09, 0.02), glaze, [0, -0.02, -D / 2 - 0.04], 0, 1, CHOC); at(tabung([[-0.27, -0.05, -0.8], [-0.27, 0.52, -0.8], [-0.16, 0.74, -0.8], [0, 0.82, -0.8], [0.16, 0.74, -0.8], [0.27, 0.52, -0.8], [0.27, -0.05, -0.8]], 0.05, 18, 6), cream, [0, 0, 0], 0, 1, CREAM); at(mutiara, glaze, [0.13, 0.32, -D / 2 - 0.1], 0, 0.035, LEMON);
    at(permenG, swirl, [0, 1.42, -D / 2 - 0.05], 0, 0.25, ROSE); at(geo.box(0.3, 0.75, 0.3, 0.05), roti, [0.52, 1.6, 0.35], 0, 1, G); at(oles[1], cream, [0.52, 2.33, 0.35], 0, 1.05, CREAM);
  };
  // Chocolate that runs over an edge. pts: the middle line, w: width at both ends
  const curah = (b, pts, w0, w1, dir) => {
    const f = knots(pts), L = pts.reduce((n, p, i) => (i ? n + hyp(...p.map((q, j) => q - pts[i - 1][j])) : 0), 0), smooth = (v) => { const e = 0.05, a = f(v - e), c = f(v), d = f(v + e); return c.map((q, i) => (a[i] + 2 * q + d[i]) / 4); };
    const at = (u, v) => { const p = smooth(v), q = smooth(v + 0.01), dy = q[1] - p[1], dh = hyp(q[0] - p[0], q[2] - p[2]), n = hyp(dy, dh) || 1, w = mix(w0, w1, v), e = (u - 0.5) * 2, x = e * w / 2, t = w * (0.10 * Math.sqrt(Math.max(0, 1 - e * e)) + 0.035 * Math.abs(Math.cos(e * 7 + v * 2)) - 0.10), ox = Math.sin(dir), oz = -Math.cos(dir); return [p[0] + Math.cos(dir) * x + ox * t * (-dy / n), p[1] + t * (dh / n), p[2] + Math.sin(dir) * x + oz * t * (-dy / n), x, v * L]; };
    b.add(sheet(20, Math.round(L * 1.8), (u, v) => at(1 - u, v)), tuang, [0, 0, 0]);
  };

  // ---------- Course style ----------
  const jellies = [], KR = { pink: PINK, mint: MINT, lemon: LEMON, cream: CREAM, rose: ROSE, lilac: LILAC, coklat: MILK };
  const krim = (f) => KR[f.krim] || PINK, isi = (f) => ({ stroberi: '#ef93aa', coklat: '#7d4526' })[f.isi] || '#dda053';
  const normalAt = (f, x, z, e) => {
    if (f.round) { const l = hyp(x - f.round[0], z - f.round[1]); return [(x - f.round[0]) / l, (z - f.round[1]) / l]; }
    if (f.inti) { const px = clamp(x, f.inti[0], f.inti[2]), pz = clamp(z, f.inti[1], f.inti[3]), l = hyp(x - px, z - pz); if (l > 0.01) return [(x - px) / l, (z - pz) / l]; }
    if (f.jalur?.[2]) { const dx = x - f.jalur[0], dz = z - f.jalur[1], l = hyp(dx, dz) * Math.sign(dx * e.nx + dz * e.nz || 1); if (Math.abs(dx * e.nx + dz * e.nz) > 0.5 * hyp(dx, dz)) return [dx / l, dz / l]; }
    return [e.nx, e.nz];
  };
  const alas = (f, dy, out = 0.1) => { const n = f.poly.length, cx = f.poly.reduce((s, p) => s + p[0], 0) / n, cz = f.poly.reduce((s, p) => s + p[1], 0) / n, H = (x, z) => f.y + f.sx * (x - f.ox) + f.sz * (z - f.oz) + dy, Q = f.poly.map(([x, z]) => { const l = hyp(x - cx, z - cz); return [x + ((x - cx) / l) * out, z + ((z - cz) / l) * out]; }), pos = []; for (let i = 0; i < n; i++) { const a = Q[i], b = Q[(i + 1) % n]; pos.push(cx, H(cx, cz), cz, a[0], H(...a), a[1], b[0], H(...b), b[1]); } return geo.fromTris(pos); };
  const BIBIR = knots([[0, 0], [0, 0.10], [0.03, 0.17], [0.12, 0.20], [0.21, 0.17], [0.25, 0.08], [0.25, -0.22], [0.2, -0.32], [0, -0.36]]), WAFER = knots([[-0.02, 0.004], [0.05, -0.02], [0.05, -0.10], [0.02, -0.12], [0.03, -0.17], [0.02, -0.22], [0.05, -0.24], [0.05, -0.33], [-0.02, -0.36]]);
  let jejak = { x: 1e9, z: 0, s: 0 }, jr = { x: 1e9, z: 0, s: 0 }, dol = 0;
  const style = {
    floor: (surf, f) => sekali(`${f.kind}|${f.jalur || f.round || f.inti}`, () => (f.kind === 'karamel' ? karamel(f) : f.kind === 'luncur' ? glasir(f) : f.kind === 'papan' ? wafel(f, '#b87b40', '#8a5226') : f.kind === 'wafer' ? wafel(f, '#c98d4e', '#a0642e') : f.kind === 'makaron' ? makaronTop('#b48d58') : kue(f, krim(f)))),
    colors: { cup: '#fff0b8', flag: '#f0286a', coin: '#ffc52e', danger: '#ff3a5a' },
    edge(b, e) {
      const f = e.f, kd = f.kind || 'kue', [ax, ay, az] = e.a, [bx, by, bz] = e.b, L = hyp(bx - ax, bz - az);
      if (L < 0.03 || kd === 'makaron' || kd === 'karamel') return;
      const A = normalAt(f, ax, az, e), B = normalAt(f, bx, bz, e), s0 = hyp(jejak.x - ax, jejak.z - az) < 0.05 ? jejak.s : rand() * 40; jejak = { x: bx, z: bz, s: s0 + L };
      const P = (u, o, dy) => [ax + (bx - ax) * u + mix(A[0], B[0], u) * o, ay + (by - ay) * u + dy, az + (bz - az) * u + mix(A[1], B[1], u) * o];
      const strip = (prof, nv, m, tint, uv = (u, v) => [s0 + u * L, v]) => b.add(sheet(Math.max(1, Math.round(L / 1.2)), nv, (u, v) => { const [o, y] = prof(v); return [...P(u, o, y), ...uv(u, v)]; }), m, [0, 0, 0], 0, 1, tint);
      if (kd === 'luncur') { strip(BIBIR, 10, glaze, PINK); return; }
      if (kd === 'papan' || kd === 'wafer') { strip(WAFER, 9, sponge, '#c07a3c', (u, v) => [s0 + u * L, 0.2 + v * 0.58]); return; }
      const H = Math.min(ay, by) - (f.base ?? LY - 0.5);
      strip((v) => [ISI(v * H), -v * H], Math.max(4, Math.round((H / 0.58) * 5)), sponge, isi(f), (u, v) => [s0 + u * L, v * H]);
      const k0 = Math.min(1, H / 1.4); b.add(sheet(Math.max(2, Math.ceil(L / 0.075)), 8, (u, v) => { const [o, y] = LIP(lelehan(s0 + u * L, k0))(v); return P(u, o, y); }), glaze, [0, 0, 0], 0, 1, krim(f));
    },
    under(b, f, i, off, mover) {
      if (mover) return;
      if (f.kind === 'luncur') return void b.add(alas(f, -0.36), glaze, off, 0, 1, PINK);
      if (f.kind === 'papan' || f.kind === 'wafer') return void b.add(alas(f, -0.36, 0), roti, off, 0, 1, '#a8652c');
      if (f.kind !== 'makaron') return;
      const r = f.round[2], c = [f.cx, f.y, f.cz], T = KR[f.krim] || LILAC, kaki = (a) => 1 + 0.014 * Math.sin(a * 31) * Math.sin(a * 11 + 1), put = (pts, n, m, t, w) => b.add(turned(pts, 56, n, w), m, c, 0, 1, t);
      put([[r * 0.98, -0.006], [r + 0.05, -0.03], [r + 0.12, -0.12], [r + 0.13, -0.24]], 5, cream, T); put([[r + 0.13, -0.24], [r + 0.19, -0.28], [r + 0.19, -0.36], [r + 0.08, -0.4]], 5, cream, T, kaki); put([[r + 0.06, -0.38], [r + 0.12, -0.44], [r + 0.12, -0.54], [r + 0.06, -0.6]], 4, glaze, CREAM);
      put([[r + 0.08, -0.58], [r + 0.19, -0.62], [r + 0.19, -0.7], [r + 0.13, -0.74]], 5, cream, T, kaki); put([[r + 0.13, -0.74], [r + 0.10, -0.9], [r * 0.7, -1.06], [0, -1.1]], 6, cream, T);
    },
    rail(b, s, len) {
      if (len < 0.04) return;
      const s0 = hyp(jr.x - s.ax, jr.z - s.az) < 0.09 ? jr.s : rand() * 20; jr = { x: s.bx, z: s.bz, s: s0 + len };
      if (s.surf !== 'stone') {
        const d = [(s.bx - s.ax) / len, 0, (s.bz - s.az) / len], y = s.surf === 'wood' ? 0.17 : 0.27, r = s.surf === 'wood' ? 0.15 : 0.115, e = 0.012;
        b.add(sheet(1, 8, (u, v) => { const a = -v * TAU, t = mix(-e, 1 + e, u); return [s.ax + (s.bx - s.ax) * t - d[2] * Math.cos(a) * r, s.ya + (s.yb - s.ya) * t + y + Math.sin(a) * r, s.az + (s.bz - s.az) * t + d[0] * Math.cos(a) * r, s0 + t * len, v]; }), cane, [0, 0, 0], 0, 1, s.surf === 'wood' ? '#c06a28' : PINK);
        return;
      }
      const n = Math.max(1, Math.round(len / 0.32)); // piped cream
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, q = dol++; const at = [s.ax + (s.bx - s.ax) * t, s.ya + (s.yb - s.ya) * t + 0.02, s.az + (s.bz - s.az) * t]; b.add(kerucut, bayang, at); b.add(oles[q % 3], cream, at, Math.atan2(-(s.bz - s.az), s.bx - s.ax) + (q % 2) * 0.3, 1, q % 4 === 3 ? '#ffd3dc' : CREAM); }
    },
    post(kind, s, b) {
      const p = [s.ax, s.ya, s.az];
      if (kind === 'lolipop') { b.add(gumdropG, gummy, p, 0, [s.r * 1.08, 0.46, s.r * 1.08], LEMON); lolipop(b, [p[0], p[1] + 0.3, p[2]], 0.62, 1.45, ROSE, 0.25); }
      if (kind === 'gumdrop') b.add(gumdropG, gummy, p, 0.4, [s.r * 1.06, 0.78, s.r * 1.06], '#ff9a3c');
      if (kind === 'beruang') b.add(beruangG, gummy, p, 0, s.r * 2.05, '#ff7a35');
      return null;
    },
    mover(m) {
      if (m.kind === 'kincir') { // a wafer stick with two candy balls turns around a sugar dome
        const g = new THREE.Group(), b = new geo.Batch(), kepala = geo.ball(0.3, 18, 12), u = kepala.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * 3.2);
        b.add(tabung([[-1.2, 0, 0], [0, 0, 0], [1.2, 0, 0]], 0.17, 6, 12), cane, [0, 0.3, 0], 0, 1, LILAC); for (const q of [-1, 1]) b.add(kepala, cane, [q * 1.12, 0.32, 0], [0, 0, q * 0.4], 1.15, MILK); b.add(kepala, cane, [0, 0.34, 0], 0, [1.25, 1.3, 1.25], LEMON);
        b.build(g); return g;
      }
      if (m.kind !== 'karet') return null;
      const g = new THREE.Group(), q = geo.ball(0.62, 30, 20), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * 4.8);
      const r = new THREE.Mesh(geo.paint(q, () => new THREE.Color('#5fb8e8').toArray()), cane); r.castShadow = true; r.position.y = 0.62; g.add(r);
      let last = null; g.userData.update = (dt, t, st, o) => { if (last !== null) r.rotation.z -= (o.x - last) / 0.62; last = o.x; };
      return g;
    },
    // Jelly. Arrows on it show the direction of the throw. The trampoline has rings, because the ball chooses the direction.
    pad(p) {
      const g = new THREE.Group(), tr = Boolean(p.lompat), uK = { value: 0 }, a = p.v ? Math.atan2(p.v[1], p.v[0]) : 0;
      const m = mat({
        color: tr ? '#8d4be0' : '#54cf3a', roughness: 0.08, envMapIntensity: 1.3, rim: ['#ffffff', 0.35, 2.2], uniforms: { uK, uA: { value: new THREE.Vector4(Math.cos(a), Math.sin(a), p.r, tr ? 1 : 0) } }, vpars: 'uniform float uK; varying vec3 vL;',
        vert: 'vL = position; float jr = length(position.xz); transformed.y *= 1.0 + 0.10 * sin(uT * 2.6 + jr * 3.0) + uK * 2.2 * cos(uT * 26.0 - jr * 4.0); transformed.xz *= 1.0 + 0.014 * sin(uT * 2.6 + 1.5) - uK * 0.10 * cos(uT * 26.0);', pars: `uniform vec4 uA; uniform float uK; varying vec3 vL; ${CANDY}`,
        surf: `vec2 jq = vL.xz / uA.z; float jl = length(jq); vec2 jd = vec2(dot(jq, uA.xy), jq.x * uA.y - jq.y * uA.x); float fa = uA.w > 0.5 ? fract(jl * 2.2 - uT * 0.9) : fract(jd.x * 1.25 + abs(jd.y) * 0.9 - uT * 0.9); float ar = smoothstep(0.0, 0.08, fa) * smoothstep(0.50, 0.40, fa) * smoothstep(0.90, 0.72, jl) * (uA.w > 0.5 ? 1.0 : smoothstep(0.62, 0.48, abs(jd.y)));
          ${GUMMY('1.25')} float bb = smoothstep(0.70, 0.78, nz(vL.xz * 0.55 + 0.1).g) * 0.4; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 1.0, 0.75), ar * 0.75); totalEmissiveRadiance += mix(gc, vec3(1.0), 0.45) * (ar * 0.50 + bb * 0.18 + uK * 1.2) * uDark.x; ${GLOSS('0.5', '0.90, 0.97')}`
      });
      const j = new THREE.Mesh(sheet(40, 12, (() => { const f = knots([[0, 0.16], [0.4, 0.165], [0.72, 0.16], [0.88, 0.13], [0.97, 0.07], [1.0, 0]]); return (u, v) => { const [r, y] = f(v), q = u * TAU, w = r * p.r * (1 + 0.025 * Math.cos(q * 12) * v); return [Math.cos(q) * w, y, Math.sin(q) * w]; }; })()), m); j.receiveShadow = true; g.add(j);
      const n = Math.max(4, Math.round((p.time || 1) * 14)), arc = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 1), fxMat({ uniforms: { uC: { value: new THREE.Color(tr ? '#9a55f5' : '#5fe03a') } }, pars: 'uniform vec3 uC; varying float vI;', vpars: 'varying float vI;', vert: 'vI = float(gl_InstanceID);', frag: `float w = pow(0.5 + 0.5 * sin(vI * 0.55 - uT * 6.0), 3.0); alpha = smoothstep(3.0, 6.0, length(vWp - cameraPosition)) * (0.45 + 0.55 * w); col = mix(uC, vec3(1.0), 0.12 + 0.45 * w) * (0.85 + 0.25 * vN.y);` }), n);
      const v = p.v || [(p.to[0] - p.x) / p.time, (p.to[1] - p.z) / p.time], M = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { const t = ((i + 1) / (n + 0.5)) * p.time, q = 1.15 - 0.5 * (i / n); arc.setMatrixAt(i, M.makeScale(q, q, q).setPosition(v[0] * t, 0.25 + p.up * t - 10 * t * t, v[1] * t)); }
      arc.frustumCulled = false; arc.renderOrder = 941; g.add(arc);
      jellies.push({ g, uK, p }); return g;
    },
    // Curly straw
    carry(c) {
      const g = new THREE.Group(), pts = c.path.slice(1).map(([x, y, z]) => [x, y + 0.25, z]), R0 = 0.4, seg = 130, b = new geo.Batch();
      const tube = new THREE.Mesh(tabung(pts, (t) => R0 * (1 + 0.45 * Math.exp(-t * 60) + 0.12 * Math.exp((t - 1) * 60)), seg, 12), fxMat({
        frag: `vec3 N = normalize(vN); float e = 1.0 - abs(dot(V, N)), f = fract(vUv.x * 1.25 + vUv.y), w = fwidth(vUv.x) * 1.25 + 0.02, s = smoothstep(0.0, w, f) * smoothstep(0.30 + w, 0.30, f), fl = pow(sat(1.0 - abs(fract(vUv.x * 0.5 - uT * 1.1) - 0.5) * 5.0), 2.0), sp = pow(sat(dot(reflect(-V, N), normalize(vec3(-0.4, 0.8, -0.3)))), 30.0);
          col = mix(vec3(0.93, 0.98, 1.0), vec3(1.0, 0.24, 0.48), s) * (0.62 + 0.36 * N.y * 0.5 + 0.3) + sp * 0.9; alpha = mix(0.20 + 0.60 * e * e + fl * 0.30, 0.92, s) + sp * 0.6;` })); tube.renderOrder = 912; g.add(tube);
      const isap = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2), fxMat({ frag: 'float r = length(vUv - 0.5) * 2.0, a = atan(vUv.y - 0.5, vUv.x - 0.5), f = fract(r * 1.8 + a / 6.28318 * 3.0 + uT * 1.4); alpha = smoothstep(0.0, 0.1, f) * smoothstep(0.5, 0.4, f) * smoothstep(0.95, 0.6, r) * 0.85; col = mix(vec3(1.0, 0.30, 0.52), vec3(1.0, 0.95, 0.96), step(0.5, fract(a / 6.28318 * 3.0)));' })); isap.position.set(c.at[0], c.y + 0.05, c.at[1]); isap.renderOrder = 906; g.add(isap);
      b.add(geo.torus(0.6, 0.07, 26, 7), glaze, [pts[0][0], pts[0][1] + 0.02, pts[0][2]], 0, 1, ROSE);
      const tiang = (p, r) => b.add(tabung(p, r, 16, 9), cane, [0, 0, 0], 0, 1, MINT), q = pts[23], m = pts[0]; tiang([[q[0], LY - 0.4, q[2]], [q[0], q[1] / 2, q[2]], [q[0], q[1] - 0.36, q[2]]], 0.12); tiang([[m[0] + 1.8, LY - 0.4, m[2]], [m[0] + 1.8, m[1] - 0.5, m[2]], [m[0] + 1.35, m[1] + 0.04, m[2]], [m[0] + 0.55, m[1] + 0.02, m[2]]], 0.1);
      b.add(gumdropG, cream, [q[0], LY - 0.1, q[2]], 0, [0.36, 0.34, 0.36], CREAM);
      b.build(g, { cast: false }); return g;
    }
  };

  // ---------- Scenery ----------
  // The river. It flows from the castle toward the camera. uOmbak: place and height of the flood wave.
  const uOmbak = { value: new THREE.Vector4(60, 0, 0, 0) };
  const sungai = mat({
    color: '#ffffff', roughness: 0.42, envMapIntensity: 0.06, uniforms: { uOmbak }, vpars: 'uniform vec4 uOmbak;', pars: `${CANDY}
      float alir(vec2 q) { vec2 p = q * vec2(0.25, 0.115) + vec2(0.0, uT * 0.10); p += 0.60 * vec2(sin(p.y * 1.7 + uT * 0.11), cos(p.x * 1.3 - uT * 0.07)); p += 0.36 * vec2(sin(p.y * 2.9 - uT * 0.09 + 1.3), cos(p.x * 2.6 + uT * 0.08 + 0.7)); p += 0.17 * vec2(sin(p.y * 5.3 + uT * 0.13 + 2.1), cos(p.x * 4.7 + 4.0)); return 0.5 + 0.27 * sin(p.x * 2.1) + 0.23 * sin(p.y * 1.9 + p.x * 0.8); }`,
    vert: 'float oz = (wp0.z - uOmbak.x + 0.6 * sin(wp0.x * 0.35)) / 2.4; transformed.y += uOmbak.y * exp(-oz * oz) + (nz(wp0.xz * 0.016 + uT * 0.003).r - 0.5) * 0.10;',
    surf: `vec2 q = vWp.xz; float ds = length(vWp - cameraPosition), hd = smoothstep(75.0, 18.0, ds), h0 = alir(q), hx = alir(q + vec2(0.25, 0.0)), hz = alir(q + vec2(0.0, 0.25)), m0 = nz(q * 0.013 + 0.3).r;
      vec3 nn = normalize(normalize(wn) + vec3(h0 - hx, 0.0, h0 - hz) * 4.4 * hd), ev = normalize(cameraPosition - vWp), rf = reflect(-ev, nn); float aw = fwidth(h0) * 1.2;
      float mk = smoothstep(0.42, 0.60, m0), l1 = smoothstep(0.020 + aw, 0.006, abs(h0 - 0.34)), l2 = smoothstep(0.030 + aw, 0.008, abs(h0 - 0.72)), sw = max(l1 * 0.8, l2) * mk * hd;
      vec3 dasar = mix(vec3(0.056, 0.018, 0.007), vec3(0.200, 0.074, 0.028), smoothstep(0.15, 0.90, h0)); diffuseColor.rgb = mix(dasar, vec3(0.62, 0.33, 0.145), sw * 0.62);
      normal = normalize((viewMatrix * vec4(nn, 0.0)).xyz); ${RE}
      float fr = pow(1.0 - sat(dot(ev, nn)), 3.0), kd = dot(rf, normalize(vec3(-0.35, 0.66, 0.66))), lb = smoothstep(0.950, 0.990, kd) * 0.55 + smoothstep(0.80, 0.99, kd) * 0.09;
      totalEmissiveRadiance += (diffuseColor.rgb * vec3(0.62, 0.42, 0.34) + vec3(0.42, 0.155, 0.075) * fr * 0.50 + vec3(1.0, 0.74, 0.54) * lb * 0.50 * hd) * uDark.x;`
  });
  let laut;
  const CZ = 62; // center of the castle hill
  const backdrop = (root) => {
    const pg = new THREE.PlaneGeometry(260, 230, 30, 92); pg.rotateX(-Math.PI / 2); laut = new THREE.Mesh(pg, sungai); laut.position.set(0, LY, 45); laut.receiveShadow = true; laut.frustumCulled = false; root.add(laut);
    const b = new geo.Batch(), y1 = 4.2, y2 = 8.6, y3 = 12.4;
    // Castle on a cake with three tiers
    bukit(b, 0, CZ, 23, y1 - LY + 0.35, PINK, { far: true, seg: 72, kz: 3, puncak: 0.02, isi: '#e8b46c' }); bukit(b, 0, CZ + 2, 16.5, y2 - y1, CREAM, { far: true, y: y1, seg: 64, kz: 3, puncak: 0.02, isi: '#8a4a2a' }); bukit(b, 0, CZ + 3, 11, y3 - y2, MINT, { far: true, y: y2, seg: 56, kz: 2.6, puncak: 0.02, isi: '#e8b46c' });
    const menara2 = (x, z, y, r, h, col, atap) => {
      b.add(turned([[r * 1.16, h], [r * 1.18, h - 0.5], [r, h - 1.1], [r, 0.6], [r * 1.14, 0]], 28, 12, (a) => 1 + 0.02 * Math.cos(a * 12)), cream, [x, y, z], 0, 1, col);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.add(olesJauh[i % 3], cream, [x + Math.cos(a) * r * 1.08, y + h - 0.05, z + Math.sin(a) * r * 1.08], a, r * 1.35, CREAM); }
      b.add(turned([[0.02, r * 3.1], [r * 1.22, 0.1], [r * 1.12, -0.1]], 28, 8, () => 1, [16, 8]), waffle, [x, y + h, z], 0, 1, atap); b.add(krimJauh, cream, [x, y + h + r * 2.35, z], 0, [r * 0.55, r * 0.75, r * 0.55], PINK); b.add(mutiara, glaze, [x, y + h + r * 3.35, z], 0, r * 0.2, ROSE);
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i - 1) * 0.9; b.add(geo.extrude([[-0.3, 0], [0.3, 0], [0.3, 0.7], [0.18, 0.95], [0, 1.05], [-0.18, 0.95], [-0.3, 0.7]], 0.3, 0.05), lampu, [x + Math.cos(a) * r * 0.97, y + h * (0.55 + (i === 1 ? 0.12 : 0)), z + Math.sin(a) * r * 0.97], -a - Math.PI / 2, r * 0.55); }
    };
    menara2(0, CZ + 4, y3, 4.2, 13, '#ffd9e2', '#c97f3c'); menara2(-7, CZ + 1, y2, 2.6, 9.5, PINK, '#b8692e'); menara2(7, CZ + 1, y2, 2.6, 9.5, PINK, '#b8692e'); menara2(-13, CZ - 3, y1, 2.3, 7.4, MINT, '#c97f3c'); menara2(13, CZ - 3, y1, 2.3, 7.4, MINT, '#c97f3c'); menara2(-4.4, CZ + 10, y3, 2, 14, LILAC, '#b8692e'); menara2(4.8, CZ + 10, y3, 2, 12, LEMON, '#b8692e');
    // Gate. The chocolate river starts here.
    b.add(geo.extrude([[-3.4, 0], [-1.7, 0], [-1.7, 2.2], [-1.2, 3.2], [0, 3.7], [1.2, 3.2], [1.7, 2.2], [1.7, 0], [3.4, 0], [3.4, 5.4], [-3.4, 5.4]], 2, 0.15), cream, [0, y2, CZ - 7.4], 0, 1, '#ffe3cf'); b.add(geo.box(3.3, 3.6, 0.4, 0.1), glaze, [0, y2, CZ - 6.4], 0, 1, CHOC);
    for (let i = 0; i < 9; i++) b.add(oles[i % 3], cream, [-3.2 + i * 0.8, y2 + 5.4, CZ - 7.6], 0, 2.1, PINK); b.add(permenG, swirl, [0, y2 + 4.55, CZ - 8.55], 0, 0.75, ROSE);
    curah(b, [[0, y2 + 0.5, CZ - 6], [0, y2 + 0.55, CZ - 10], [0, y2 + 0.45, CZ - 14.6], [0, y2 - 0.7, CZ - 16.2], [0, y1 + 1.2, CZ - 16.9], [0, y1 + 0.6, CZ - 18.2], [0, y1 + 0.5, CZ - 21.6], [0, y1 - 0.8, CZ - 23.2], [0, 1, CZ - 24], [0, LY - 0.6, CZ - 24.6]], 3.2, 9, 0);
    for (const q of [-1, 1]) curah(b, [[q * 9.5, y1 + 0.6, CZ - 14], [q * 11.2, y1 + 0.55, CZ - 18.6], [q * 11.9, y1 - 0.6, CZ - 20.6], [q * 12.2, 1, CZ - 21.4], [q * 12.4, LY - 0.6, CZ - 21.9]], 2, 4.4, q * -0.42);
    // Ice cream mountains
    for (const [x, z, r, c, t] of [[-44, 74, 17, '#ffb3cb', 1], [42, 80, 19, '#aeead2', 0], [-72, 52, 16, '#fff0cf', 0], [70, 50, 17, '#ffe3a0', 1], [-26, 100, 18, '#d9c2f5', 0], [24, 104, 16, '#fff0cf', 1], [-92, 20, 15, '#aeead2', 1], [90, 14, 16, '#ffb3cb', 0]]) {
      b.add(scoopG[t], cream, [x, r * 0.12, z], x, [r, r * 0.95, r], c); b.add(sheet(40, 6, (u, v) => { const a = u * TAU, tt = v * (0.62 + 0.22 * Math.sin(a * 5 + x) + 0.13 * Math.sin(a * 11)), s = 1.055; return [Math.cos(a) * Math.sin(tt) * s, Math.cos(tt) * s, Math.sin(a) * Math.sin(tt) * s]; }), glaze, [x, r * 0.12, z], 0, [r, r * 0.95, r], t ? MILK : ROSE);
      b.add(mutiara, glaze, [x, r * 1.16, z], 0, r * 0.13, '#e0315a'); b.add(tabung([[0, 0, 0], [0, 1, 0]], 0.075, 2, 8), cane, [x + r * 0.35, r * 0.7, z], [0.2, 0, -0.35], [r, r * 0.95, r], MILK);
    }
    // Small hills between the course and the castle
    for (const [x, z, r, h, c] of [[-24, 40, 6, 4.2, MINT], [-19, 28, 4, 2.6, LEMON], [23, 38, 5.5, 3.6, PINK], [20, 26, 4, 3, LILAC], [-30, 18, 5.5, 3.4, PINK], [31, 16, 5, 3.2, MINT], [-26, 2, 4.5, 2.4, CREAM], [27, -2, 4.5, 2.6, LEMON], [-16, 48, 4, 3, CREAM], [15, 48, 4, 2.6, LEMON], [17, 5, 3.2, 1.8, CREAM], [19, 14, 3, 2.4, PINK], [-18, 9, 3.2, 2, LILAC], [-19, 20, 3, 2.6, PINK]]) { const t = bukit(b, x, z, r, h, c, { kz: 1.7, n: 8, far: true }); cupcake(b, [x + r * 0.2, t, z + r * 0.1], r * 0.34, c === PINK ? CREAM : PINK, c === MINT ? LILAC : MINT, true); pohon(b, [x - r * 0.5, t, z - r * 0.4], 1.5, c === MINT ? '#ffb0cc' : '#a8dcf5', 1.5, true); lolipop(b, [x + r * 0.45, t, z - r * 0.55], 0.9, 2.6, ROSE, 0.3); }
    b.build(root, { cast: false }); taburan(root, meses.splice(0));
    const pf = []; for (let i = 0; i < 26; i++) { const a = -0.35 + rand() * 3.84, d = 80 + rand() * 45; pf.push([Math.cos(a) * d, 10 + rand() * 34, 20 + Math.sin(a) * d, 16 + rand() * 20]); } root.add(fx.puffs(pf, { light: '#fffafa', dark: '#f3a9c6', bright: 0.92, alpha: 0.92 }));
    // Chocolate drops that jump from the falls. They are large while the river floods.
    const N = 300, fg = new THREE.InstancedBufferGeometry(), qd = new THREE.PlaneGeometry(1, 1); fg.index = qd.index; for (const key of ['position', 'uv', 'normal']) fg.setAttribute(key, qd.attributes[key]);
    fg.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N * 4 }, () => rand()), 4)); fg.instanceCount = N;
    const tetes = new THREE.Mesh(fg, fxMat({ uniforms: { uBanjir }, vpars: 'attribute vec4 seed; uniform float uBanjir;',
      vert: `float life = 1.5 + seed.y * 1.1, u = fract(uT / life + seed.x), t = u * life, k = floor(seed.w * 3.0) - 1.0, on = smoothstep(0.22, 0.27, uBanjir) * (0.75 + 0.25 * uBanjir) * step(seed.y * 0.0 + fract(seed.w * 13.0), 0.25 + uBanjir); vec3 o = vec3(k * 11.5, k == 0.0 ? ${(y2 + 0.8).toFixed(1)} : ${(y1 + 0.8).toFixed(1)}, ${(CZ - 14).toFixed(1)} - abs(k) * 4.5);
        float pw = 0.35 + 0.65 * uBanjir; vec3 v = vec3((seed.z - 0.5) * 11.0, 9.0 + seed.y * 11.0, -3.0 - fract(seed.z * 7.0) * 8.0) * pw; vec3 c = o + v * t - vec3(0.0, 8.0 * t * t, 0.0); float s = on * (0.35 + fract(seed.y * 9.0) * 0.9) * pw * smoothstep(0.0, 0.08, u) * (c.y < ${(LY + 0.2).toFixed(1)} ? 0.0 : 1.0);
        vec3 ud = normalize(v - vec3(0.0, 16.0 * t, 0.0)), rd = normalize(cross(ud, c - cameraPosition)); p = c + (rd * position.x * 0.8 + ud * position.y * (1.2 + 0.5 * seed.x)) * s; M = mat4(1.0);`,
      frag: 'vec2 q = (vUv - 0.5) * 2.0; float r = length(q); if (r > 1.0) discard; float nzz = sqrt(1.0 - r * r); alpha = smoothstep(1.0, 0.86, r); col = mix(vec3(0.060, 0.016, 0.005), vec3(0.30, 0.105, 0.032), sat(q.y * 0.6 + 0.4)) + vec3(1.0, 0.82, 0.66) * pow(sat(dot(vec3(q, nzz), normalize(vec3(-0.45, 0.6, 0.7)))), 26.0) * 0.8;' })); tetes.frustumCulled = false; tetes.renderOrder = 922; root.add(tetes);
    root.add(fx.particles({ n: 130, size: 0.10, box: [30, 14, 44], center: [0, 6, 13], vel: [0.12, -0.32, -0.08], wander: 0.8, color: '#ff7fb0', color2: '#fff0a8', shape: 'petal', add: false }));
  };

  const decorate = (i, C, g, course) => {
    course.root.traverse((o) => { if (o.material === glaze || o.material === cream) o.castShadow = false; });
    const b = new geo.Batch(), mine = jellies.splice(0);
    // Candy poles below slides, wafers, and macarons
    const kaki = (x, z, y, r, tint) => { let lo = LY - 0.4; for (const f of C.floors) if (f.y < y - 0.6 && hyp(f.cx - x, f.cz - z) < (f.round?.[2] || 0) - 0.2) lo = f.y; b.add(tabung([[0, 0, 0], [0, (y - lo) / 2, 0], [0, y - lo, 0]], r, 2, 10), cane, [x, lo, z], 0, 1, tint); b.add(gumdropG, cream, [x, Math.max(lo, LY - 0.1), z], 0, [r * 2.6, 0.34, r * 2.6], CREAM); };
    C.floors.forEach((f, j) => {
      const h = (x, z) => f.y + f.sx * (x - f.ox) + f.sz * (z - f.oz);
      if (f.kind === 'luncur' && f.jalur?.[2] && j % 4 === 1 || f.kind === 'papan') kaki(f.cx, f.cz, h(f.cx, f.cz) - 0.34, 0.15, f.kind === 'papan' ? MINT : PINK);
      if (f.kind === 'makaron') kaki(f.cx, f.cz, f.y - 1, 0.3, MINT);
    });
    const H = (x, z, r, h, c, o) => bukit(b, x, z, r, h, c, o), gum = (x, y, z, q, c) => b.add(gumdropG, gummy, [x, y, z], rand() * 6, [q, q * 1.2, q], c);
    if (i === 0) {
      let t = H(-7.6, 4.2, 2.7, 1.9, MINT, { n: 26 }); rumah(b, [-7.4, t, 4.9], 1.0, -0.75, PINK); lolipop(b, [-5.9, t, 3.1], 0.55, 1.7, ROSE, 0.5); tongkat(b, [-8.9, t, 2.9], 1.7, PINK, 0.6);
      t = H(8.6, 9.6, 1.9, 2.2, LEMON, { n: 14 }); pohon(b, [8.9, t, 9.9], 1.15, '#ffa9c8'); gum(7.6, t, 8.9, 0.4, '#ff8a4a');
      t = H(-8.4, 13.4, 2.8, 1.5, PINK, { n: 24 }); t = H(-8.6, 13.8, 1.9, 1.3, CREAM, { y: t - 0.05, n: 14, isi: '#7d4526' }); cupcake(b, [-8.6, t, 13.9], 1.0, '#ffa9c8', '#8fd8c0');
      t = H(-7.6, 22.4, 2.4, 2.0, LEMON, { n: 16 }); pohon(b, [-7.7, t, 22.6], 1.4, '#a5dcf7'); lolipop(b, [-6.4, t, 21.4], 0.6, 1.8, '#46b99a', 0.4);
      t = H(9.6, 21.8, 2.9, 1.8, MINT, { n: 26 }); donat(b, [9.4, t + 1.15, 21.9], 1.25, ROSE, [Math.PI / 2 - 0.15, 0, 0.4]); tongkat(b, [11.2, t, 20.8], 2, MINT, 2.4); gum(7.9, t, 20.7, 0.45, '#b070ff');
      t = H(0.4, 29, 3.2, 2.2, CREAM, { n: 26 }); rumah(b, [-0.9, t, 29.4], 0.95, 0.25, MINT); pohon(b, [2.1, t, 29], 1.3, '#ffa9c8');
      t = H(6.4, -2.6, 1.7, 1.0, PINK, { n: 12 }); makaron(b, [6.4, t + 0.42, -2.5], 0.8, MINT, 0.3); makaron(b, [6.5, t + 1.18, -2.5], 0.72, LEMON, 1);
    } else if (i === 1) {
      let t = H(-8.4, 1.8, 2.3, 1.7, LEMON, { n: 18 }); pohon(b, [-8.6, t, 2.2], 1.3, '#ffa9c8'); lolipop(b, [-7, t, 0.9], 0.55, 1.6, '#46b99a', 0.4);
      t = H(-10.4, 8.6, 2.6, 2.3, PINK, { n: 22 }); cupcake(b, [-10.4, t, 8.8], 1.05, CREAM, '#b49be8');
      t = H(-9.8, 18.4, 3, 2, MINT, { n: 26 }); rumah(b, [-9.4, t, 19], 1.05, -0.7, LEMON); tongkat(b, [-7.7, t, 17.2], 1.9, PINK, 0.6);
      t = H(-4.2, 21, 1.6, 1.1, CREAM, { n: 10 }); gum(-4.6, t, 21.2, 0.5, '#ff8a4a'); gum(-3.7, t, 20.5, 0.36, '#54cf3a');
      t = H(9.8, 9.6, 2.3, 2.4, MINT, { n: 18 }); donat(b, [9.8, t + 1.05, 9.8], 1.15, '#ffa9c8', [Math.PI / 2 - 0.12, 0, 0.45]);
      t = H(10.6, 17.4, 2.7, 1.8, CREAM, { n: 22 }); pohon(b, [10.8, t, 17.9], 1.5, '#a5dcf7'); lolipop(b, [9, t, 16.4], 0.6, 1.8, ROSE, -0.5);
      t = H(9.8, 26, 2.7, 2.1, PINK, { n: 20 }); makaron(b, [9.6, t + 0.45, 26], 0.9, LILAC, 0.3); makaron(b, [9.7, t + 1.32, 26], 0.84, LEMON, 1); makaron(b, [9.6, t + 2.1, 26], 0.76, MINT, 1);
      t = H(-5.6, 27.6, 2.6, 2.2, LEMON, { n: 20 }); cupcake(b, [-5.6, t, 27.6], 1.05, '#8fe3c6', '#ff9fc0');
      t = H(2.8, 31.4, 3, 1.9, MINT, { n: 24 }); pohon(b, [1.4, t, 31.4], 1.35, '#ffa9c8'); pohon(b, [4.2, t, 31.6], 1.1, '#fff0b0');
      t = H(10.4, 1.4, 1.8, 1.3, PINK, { n: 12 }); gum(10.2, t, 1.6, 0.6, '#b070ff'); gum(9.3, t, 0.8, 0.4, '#ffcf3a');
    } else {
      let t = H(-8.6, 3.4, 2.6, 3.1, PINK, { n: 22 }); rumah(b, [-8.4, t, 4], 1, -0.7, MINT); lolipop(b, [-6.9, t, 2.2], 0.55, 1.6, '#46b99a', 0.4);
      t = H(7.6, 4.6, 2.5, 2.8, MINT, { n: 20 }); pohon(b, [7.7, t, 5.2], 1.35, '#ffa9c8'); gum(6.4, t, 3.6, 0.45, '#ff8a4a');
      t = H(-9.6, 12.4, 2.8, 3.4, LEMON, { n: 22 }); cupcake(b, [-9.6, t, 12.6], 1.1, '#ffa9c8', '#8fd8c0');
      t = H(9.4, 13.4, 2.8, 3.2, CREAM, { n: 22 }); donat(b, [9.3, t + 1.15, 13.6], 1.25, ROSE, [Math.PI / 2 - 0.12, 0, 0.45]); tongkat(b, [7.6, t, 12.2], 1.9, MINT, 2.4);
      t = H(-9.4, 22.6, 2.8, 3.6, MINT, { n: 22 }); pohon(b, [-9.4, t, 23], 1.5, '#fff0b0'); lolipop(b, [-7.7, t, 21.2], 0.6, 1.8, ROSE, 0.4);
      t = H(9.2, 23.6, 2.8, 3.8, PINK, { n: 22 }); makaron(b, [9, t + 0.45, 23.6], 0.9, MINT, 0.3); makaron(b, [9.1, t + 1.32, 23.6], 0.84, LEMON, 1);
    }
    for (const [x, y, z, a, c] of [[[-7.9, 2.1 + LY, 22.4, 0.4, '#54cf3a'], [9.9, 0, 9.5, 0, '#ffcf3a']], [[-8.9, 1.7 + LY, 1.4, -0.4, '#ffcf3a'], [10.8, 2.4 + LY, 9.2, 0.5, '#54cf3a']], [[8.6, 2.8 + LY, 4.6, 0.5, '#ffcf3a'], [-10.3, 3.6 + LY, 22, -0.5, '#ff5a7a']]][i]) if (y) b.add(beruangG, gummy, [x, y - 0.35 + 0.16, z], a, 1.05, c);
    const api = [], lilin = (x, z, y, c) => { b.add(tabung([[0, -0.5, 0], [0, 0.5, 0], [0, 1.25, 0]], 0.085, 2, 9), cane, [x, y, z], 0, 1, c); api.push([x, y + 1.42, z, 0.34]); }; // birthday candles outside the rail
    const goal = C.floors.find((f) => f.kind === 'kue' && inPoly(f.poly, C.cup.x, C.cup.z)), cl = [PINK, MINT, LEMON, SKYB, LILAC];
    if (goal.round) for (let q = 0; q < 7; q++) { const a = 0.42 + (q / 6) * 2.3; lilin(goal.round[0] + Math.cos(a) * (goal.round[2] + 0.36), goal.round[1] + Math.sin(a) * (goal.round[2] + 0.36), goal.y, cl[q % 5]); } else for (let q = 0; q < 6; q++) lilin(mix(goal.inti[0], goal.inti[2], q / 5), goal.inti[3] + goal.r + 0.36, goal.y, cl[q % 5]);
    g.add(fx.flames(api, { hot: '#fff6c0', mid: '#ffb02e', cool: '#ff6a1e', bright: 1.5 }));
    for (const m of b.build(g)) if (m.material === cream) m.castShadow = false;
    taburan(g, meses.splice(0));
    // Things that float in the river near the course
    const apung = new THREE.Group(), fb = new geo.Batch(), [x0, z0, x1, z1] = C.bounds;
    for (let n = 0, q = 0; n < 26 && q < 700; q++) {
      const x = mix(x0 - 5, x1 + 5, rand()), z = mix(z0 - 4, z1 + 6, rand()), k0 = n % 4;
      if (darat.some((d) => hyp(x - d[0], z - d[1]) < d[2] * 1.15 + 0.5) || C.floors.some((f) => inPoly(f.poly, x, z, 0.9))) continue;
      n++; const tilt = [rand() * 0.7 - 0.35, rand() * 6, rand() * 0.7 - 0.35], sc = 0.8 + rand() * 0.5;
      if (k0 < 2) fb.add(marshG, cream, [x, 0.02, z], tilt, sc * 0.42, k0 ? '#ffc4d6' : '#fff6ea'); else if (k0 === 2) fb.add(cincinG, cream, [x, 0, z], tilt, sc * 0.42, [LEMON, MINT, SKYB, '#ff9f6a'][n % 5 % 4]); else fb.add(tabung([[-0.75, 0, 0], [0, 0.02, 0], [0.75, 0, 0]], 0.11, 2, 8), cane, [x, 0.02, z], [0, tilt[1], tilt[2] * 0.4], sc, MILK);
    }
    fb.build(apung, { cast: false }); g.add(apung);
    const naik = course.parts.filter((q) => q.el?.when === 'cokelat' && (q.el.poly || q.el.up)); // wafers and jelly that float up with the level
    return {
      update(dt, t, st) {
        const e = C.hole.event, on = e && st.flags[e.flag] !== undefined, near = e && st.round === e.round - 1, age = on ? t - st.flags[e.flag] : 99, lv = course.liquid(t, st);
        laut.position.y = lv; uLv.value = lv; apung.position.y = lv + Math.sin(view.time * 0.9) * 0.03;
        uBanjir.value += ((on ? (age < 4.2 ? 1 : 0.2) : near ? 0.3 : 0) - uBanjir.value) * Math.min(1, dt * 2.5);
        const w = age / 3; uOmbak.value.set(mix(46, -16, w), on && w < 1 ? 2.4 * Math.sin(Math.min(1, w * 5) * 1.571) * (1 - w * 0.62) : 0, 0, 0);
        if (on) for (const q of naik) { q.node.visible = true; q.node.position.y = (q.el.up ? q.el.y : 0) + Math.min(0, lv - 0.42); q.node.scale.setScalar(1); }
        for (const j of mine) j.uK.value *= Math.exp(-dt * 4.2);
      },
      onEvent(e, v) { if (e.k === 'carry') { const c = C.carries[e.i]; v.bursts.add([c.at[0], c.y + 0.6, c.at[1]], v.time, { n: 46, color: '#ff5f92', color2: '#ffffff', speed: 1.4, up: 7, size: 0.18, life: 0.8, bright: 1.5 }); } if (e.k === 'pad') { const j = mine[e.i], p = j.p; j.uK.value = 1; v.bursts.add([p.x, p.y + 0.3, p.z], v.time, { n: 40, color: p.lompat ? '#b07cff' : '#8dff5c', color2: '#ffffff', speed: 2.6, up: 5.5, size: 0.2, life: 0.8, bright: 1.6 }); } }
    };
  };

  return {
    sky: SKY, sun: { dir: [-0.62, 0.86, -0.34], color: '#fff1de', intensity: 4.4 }, hemi: { sky: '#f3efff', ground: '#f0a988', intensity: 0.72 }, env: 0.5,
    fog: { color: '#f9d3dc', sunColor: '#fff0e2', density: 0.0040, height: 0, falloff: 0.25, base: -3, start: 42, max: 0.55 },
    look: { exposure: 0.92, bloom: 0.08, contrast: 0.62, saturation: 1.28, tilt: 0.3, focus: 0.42, vignette: 0.42, grain: 0, rays: 0, shadowTint: [1.01, 0.98, 0.99], lightTint: [1.02, 1.0, 0.97] },
    debris: '#d99a55', splash: { color: '#7a3f1e', color2: '#c98a55', size: 0.34, bright: 1 },
    eventCam: { x: 0, y: 5, z: 18, yaw: Math.PI / 2, pitch: 0.2, dist: 26 },
    // Toy box: xylophone, small bells, and a jumping bass in a major key.
    music: {
      bpm: 128, swing: 0.16, root: 62, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 5, 3, 4, 0, 5, 1, 4],
      layers: [
        { v: 'mallet', p: ['0.4.2.4.7.4.2.4.', '0.2.4.7.4.2.4.2.'], o: 0, g: 0.075, pan: -0.3 }, { v: 'chime', p: ['7.......9.......', '..b.....9...7...'], o: 0, g: 0.032, pan: 0.35 },
        { v: 'bass', p: ['0...4...0.0.4...', '0...4...2...4.2.'], o: -2, g: 0.16 }, { v: 'pluck', p: '..2...4...2...4.', o: 0, g: 0.028, pan: 0.25 },
        { v: 'flute', p: ['................', '................', '4---2-4-7---4---', '2---4-2-0-------', '................', '................', '7-9-7-4-2---4---', '2-----4---------'], o: 0, g: 0.05 },
        { v: 'kick', p: '0.......0.......', g: 0.2 }, { v: 'clap', p: '....0.......0...', g: 0.075 }, { v: 'wood', p: ['..7...7...7...77', '..7...7...7.4.7.'], o: 1, g: 0.03, pan: -0.4 },
        { v: 'shaker', p: '0.000.000.000.00', g: 0.04, at: 1 }, { v: 'kick', p: '..........0..0..', g: 0.16, at: 1 }, { v: 'bell', p: ['0.7.4.7.0.7.4.7.', '2.7.4.7.2.9.7.4.'], o: 1, g: 0.026, pan: 0.4, at: 1 }
      ]
    },
    style, backdrop, decorate
  };
}
