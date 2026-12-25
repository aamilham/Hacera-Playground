// Shared shader code: global uniforms, sun-tinted height fog, noise, and the material factory.
import * as THREE from '../vendor/three.module.min.js';

export { THREE };

// Plain objects on purpose: Three.js clones Color and Vector uniforms, but it shares plain objects.
const v4 = (x = 0, y = 0, z = 0, w = 0) => ({ x, y, z, w });
export const G = {
  uFogA: { value: v4(0.6, 0.5, 0.6, 0.01) }, // fog color away from the sun, density
  uFogB: { value: v4(1, 0.7, 0.4, 0) }, // fog color near the sun, height fog density
  uFogC: { value: v4(0, 0.3, 1, 0.2) }, // direction to the sun, height falloff
  uFogD: { value: v4(-5, 8, 1, 0) }, // base height, start distance, maximum, time
  uEye: { value: v4(0, 0, 0, 0) }, // point that the camera looks at. w: 1 when objects in front of it must fade, 2 when objects in front of uBalls must fade
  uBalls: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, // w: 1 when used
  uDark: { value: v4(1, 1, 1, 0) } // x: light level (power failure), y: event amount, z: wetness, w: spare
};

const FOG_PARS = /* glsl */`
#ifndef FOG_LIB
#define FOG_LIB
uniform vec4 uFogA, uFogB, uFogC, uFogD, uDark;
#define uT uFogD.w
float fogAmount(vec3 wp, out vec3 rd) {
  rd = wp - cameraPosition;
  float d = length(rd); rd /= max(d, 1e-4);
  float k = exp(-pow(max(d - uFogD.y, 0.0) * uFogA.w, 1.35));
  float fo = uFogC.w, ry = abs(rd.y) < 2e-3 ? 2e-3 : rd.y;
  float h = uFogB.w * exp(clamp(-(cameraPosition.y - uFogD.x) * fo, -20.0, 4.0)) * (1.0 - exp(clamp(-d * ry * fo, -20.0, 4.0))) / (ry * fo);
  return min(1.0 - k * exp(-clamp(h, 0.0, 20.0)), uFogD.z);
}
vec3 fogTint(vec3 rd) { return mix(uFogA.rgb, uFogB.rgb, pow(max(dot(rd, uFogC.xyz), 0.0), 5.0)); }
vec3 applyFog(vec3 c, vec3 wp) { vec3 rd; float k = fogAmount(wp, rd); return mix(c, fogTint(rd), k); }
#endif
`;
const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG\nvarying vec3 vWp;\n#endif`;
C.fog_vertex = `#ifdef USE_FOG\nvWp = cameraPosition + (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vWp;\n${FOG_PARS}\n#endif`;
C.fog_fragment = `#ifdef USE_FOG\ngl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWp);\n#endif`;
for (const k in THREE.ShaderLib) Object.assign(THREE.ShaderLib[k].uniforms, G);

// ---------- Noise texture (tileable). r: soft fbm, g: cells, b: fine fbm, a: white ----------

function makeNoise(n = 256) {
  const data = new Uint8Array(n * n * 4);
  const rand = mulberry(7);
  const grad = (size) => Array.from({ length: size * size }, () => { const a = rand() * 6.2832; return [Math.cos(a), Math.sin(a)]; });
  const perlin = (g, size, x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y;
    const at = (i, j) => { const q = g[((Y + j) % size) * size + ((X + i) % size)]; return q[0] * (fx - i) + q[1] * (fy - j); };
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
  const oct = [4, 8, 16, 32, 64].map((s) => [s, grad(s)]);
  const pts = Array.from({ length: 64 }, (_, i) => [((i % 8) + rand()) / 8, (Math.floor(i / 8) + rand()) / 8]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, i = (y * n + x) * 4;
    let a = 0, b = 0;
    oct.forEach(([s, g], k) => { const p = perlin(g, s, u * s, v * s); if (k < 4) a += p / (1 << k); if (k > 1) b += p / (1 << (k - 2)); });
    let d = 9;
    const cx = Math.floor(u * 8), cy = Math.floor(v * 8);
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const p = pts[((cy + j + 8) % 8) * 8 + ((cx + k + 8) % 8)];
      const ox = cx + k < 0 ? -1 : cx + k > 7 ? 1 : 0, oy = cy + j < 0 ? -1 : cy + j > 7 ? 1 : 0;
      d = Math.min(d, Math.hypot(p[0] + ox - u, p[1] + oy - v));
    }
    data[i] = 128 + a * 118; data[i + 1] = Math.min(255, d * 8 * 190); data[i + 2] = 128 + b * 118; data[i + 3] = rand() * 256;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function mulberry(s) {
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const noiseTexture = makeNoise();
G.uNoise = { value: noiseTexture };

// Helpers for all custom shader code.
export const LIB = /* glsl */`
uniform sampler2D uNoise;
vec4 nz(vec2 p) { return texture2D(uNoise, p); }
float fbm(vec2 p) { return texture2D(uNoise, p).r * 0.6 + texture2D(uNoise, p * 2.7 + 0.37).b * 0.4; }
float sat(float x) { return clamp(x, 0.0, 1.0); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;

// 0: this fragment hides the point at sf. se: fragment, both from the camera.
const SEEN = /* glsl */`
float seen(vec3 se, vec3 sf) { float sL = length(sf), st = dot(se, sf / sL), sr = length(se - sf / sL * st); return max(smoothstep(0.55, 1.25, sr / (0.25 + 0.75 * st / sL)), step(sL - 1.3, st)); }`;
// Objects very close to the camera, or between the camera and the ball, fade out with a dot pattern.
const SEE = /* glsl */`
  vec3 se = vWp - cameraPosition; float sl = length(se);
  if (uEye.w > 0.5) {
    float keep = smoothstep(1.2, 3.2, sl);
    if (uEye.w < 1.5) keep = min(keep, seen(se, uEye.xyz - cameraPosition));
    else if (vWp.y > uEye.y + 0.7) for (int i = 0; i < 6; i++) if (uBalls[i].w > 0.5) keep = min(keep, seen(se, uBalls[i].xyz - cameraPosition));
    if (keep < 0.999 && keep < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
  }`;

/**
 * Physically based material with hooks.
 * surf: GLSL that can change diffuseColor, roughnessFactor, metalnessFactor, normal, totalEmissiveRadiance.
 *       It can read vWp (world position), wn (world normal), uT (time), nz(uv), fbm(uv).
 * vert: GLSL that can change transformed. It can read wp0 (world position before the change).
 * final: GLSL that can change outgoingLight. ndv is available.
 * rim: [color, strength, power]. uniforms: extra uniforms. solid: true when the object must never fade in front of the ball.
 */
export function mat(o = {}) {
  const { surf = '', vert = '', final = '', solid = false, rim, uniforms = {}, physical, pars = '', vpars = '', ...std } = o;
  const m = physical ? new THREE.MeshPhysicalMaterial(std) : new THREE.MeshStandardMaterial(std);
  const own = { ...uniforms };
  if (rim) own.uRim = { value: new THREE.Vector4(...new THREE.Color(rim[0]).toArray(), rim[1] ?? 0.5) };
  m.userData.u = own;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, own);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${FOG_PARS}\n${LIB}\n${vpars}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp0_ = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp0_ = instanceMatrix * wp0_;
        #endif
        vec3 wp0 = (modelMatrix * wp0_).xyz;
        ${vert}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIB}${rim ? 'uniform vec4 uRim;' : ''}${solid ? '' : `uniform vec4 uEye, uBalls[6];${SEEN}`}`)
      .replace('void main() {', `${pars}\nvoid main() {`)
      .replace('#include <clipping_planes_fragment>', solid ? '' : SEE)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        ${surf}`)
      .replace('#include <opaque_fragment>', `
        float ndv = sat(dot(normal, normalize(vViewPosition)));
        ${rim ? `outgoingLight += uRim.rgb * uRim.a * pow(1.0 - ndv, ${(rim[2] ?? 3).toFixed(1)}) * (0.35 + 0.65 * sat(wn.y * 0.5 + 0.6)) * uDark.x;` : ''}
        ${final}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (solid ? 's' : '') + surf + vert + final + pars + vpars + (rim ? `r${rim[2] ?? 3}` : '');
  return m;
}

/**
 * Unlit shader for effects. frag must set `col` (rgb) and `alpha`. vert can change `p` (local position).
 * Varyings: vUv, vWp, vN (world normal). add: additive blending (fog reduces the light).
 */
export function fxMat({ vert = '', frag, uniforms = {}, add = false, side = THREE.DoubleSide, depthWrite = false, transparent = true, pars = '', vpars = '', fog = true, ...rest }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...G, ...uniforms }, side, transparent, depthWrite,
    blending: add ? THREE.CustomBlending : THREE.NormalBlending,
    ...(add ? { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } : {}),
    vertexShader: `${FOG_PARS}${LIB}
      varying vec2 vUv; varying vec3 vWp; varying vec3 vN; ${vpars}
      #ifdef USE_INSTANCING_COLOR
      varying vec3 vIc;
      #endif
      void main() {
        vUv = uv; vec3 p = position; vec3 n = normal; mat4 M = modelMatrix;
        #ifdef USE_INSTANCING
          M = modelMatrix * instanceMatrix;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vIc = instanceColor;
        #endif
        vec3 wp0 = (M * vec4(p, 1.0)).xyz;
        ${vert}
        vec4 w = M * vec4(p, 1.0);
        vWp = w.xyz; vN = normalize(mat3(M) * n);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `${FOG_PARS}${LIB}
      varying vec2 vUv; varying vec3 vWp; varying vec3 vN; ${pars}
      #ifdef USE_INSTANCING_COLOR
      varying vec3 vIc;
      #endif
      void main() {
        vec3 col = vec3(1.0); float alpha = 1.0;
        vec3 V = normalize(cameraPosition - vWp);
        ${frag}
        ${fog ? (add ? 'vec3 rd_; col *= alpha * (1.0 - fogAmount(vWp, rd_));' : 'col = applyFog(col, vWp);') : add ? 'col *= alpha;' : ''}
        gl_FragColor = vec4(col, ${add ? '1.0' : 'alpha'});
      }`,
    ...rest
  });
}

export const color = (c) => new THREE.Color(c);
export const hdr = (c, k) => new THREE.Color(c).multiplyScalar(k);
