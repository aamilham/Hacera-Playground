// Post-processing: bloom, light shafts, tilt-shift blur, tone mapping, and color grading.
import { THREE, G, LIB } from './gl.js';

const VERT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (frag, uniforms, o = {}) => new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms,
  vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; ${frag}`, ...o
});
const u = (value) => ({ value });

const DOWN = `uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 d) { return min(texture(t, vUv + d * px).rgb, vec3(40.0)); }
float w(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * first); }
void main() {
  vec3 a = s(vec2(-1.0, -1.0)), b = s(vec2(1.0, -1.0)), c = s(vec2(-1.0, 1.0)), d = s(vec2(1.0, 1.0)), e = s(vec2(0.0));
  float wa = w(a), wb = w(b), wc = w(c), wd = w(d), we = w(e) * 2.0;
  o = vec4((a * wa + b * wb + c * wc + d * wd + e * we) / (wa + wb + wc + wd + we), 1.0);
}`;
const UP = `uniform sampler2D t, base; uniform vec2 px; uniform float k;
void main() {
  vec3 c = texture(t, vUv).rgb * 4.0;
  c += (texture(t, vUv + vec2(px.x, 0.0)).rgb + texture(t, vUv - vec2(px.x, 0.0)).rgb + texture(t, vUv + vec2(0.0, px.y)).rgb + texture(t, vUv - vec2(0.0, px.y)).rgb) * 2.0;
  c += texture(t, vUv + px).rgb + texture(t, vUv - px).rgb + texture(t, vUv + vec2(px.x, -px.y)).rgb + texture(t, vUv + vec2(-px.x, px.y)).rgb;
  o = vec4(texture(base, vUv).rgb + c / 16.0 * k, 1.0);
}`;
const RAYS = `uniform sampler2D t; uniform vec3 sun; uniform float thr;
void main() {
  vec2 d = (sun.xy - vUv) / 22.0 * 0.92, p = vUv + d * fract(sin(dot(gl_FragCoord.xy, vec2(12.9, 78.2))) * 43758.5);
  vec3 c = vec3(0.0); float w = 1.0, s = 0.0;
  for (int i = 0; i < 22; i++) { vec3 q = texture(t, clamp(p, 0.001, 0.999)).rgb; c += max(q - thr, 0.0) * w; s += w; w *= 0.955; p += d; }
  o = vec4(min(c / s, vec3(6.0)) * sun.z, 1.0);
}`;
const FINAL = `uniform sampler2D t, bloom, soft, rays; uniform vec4 g0, g1, g2, g3; uniform vec3 shadowTint, lightTint; uniform vec2 px; uniform float time, flash; uniform vec3 flashColor;
vec3 aces(vec3 v) {
  v = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v;
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0);
}
void main() {
  // g0: exposure, bloom, contrast, saturation. g1: tilt-shift amount, focus y, vignette, grain. g2: rays, chroma, desaturate
  float y = abs(vUv.y - g1.y), b = smoothstep(0.16, 0.62, y) * g1.x;
  vec2 cd = (vUv - 0.5) * g2.y * 0.006;
  vec3 c = g2.y > 0.0 ? vec3(texture(t, vUv + cd).r, texture(t, vUv).g, texture(t, vUv - cd).b) : texture(t, vUv).rgb;
  c = mix(c, texture(soft, vUv).rgb, b);
  c = mix(c, texture(bloom, vUv).rgb * g3.x, g0.y);
  c += (texture(rays, vUv + px).rgb + texture(rays, vUv - px).rgb + texture(rays, vUv + vec2(px.x, -px.y)).rgb + texture(rays, vUv + vec2(-px.x, px.y)).rgb) * 0.25 * g2.x;
  c += flashColor * flash;
  c = aces(c * g0.x * 1.35);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, g0.w * (1.0 - g2.z));
  c = c * mix(shadowTint, lightTint, smoothstep(0.0, 0.75, l));
  c = mix(c, c * c * (3.0 - 2.0 * c), g0.z);
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * g1.z;
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * (g1.w + 0.006);
  o = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
    this.tri.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.tri);
    this.down = pass(DOWN, { t: u(null), px: u(new THREE.Vector2()), first: u(0) });
    this.up = pass(UP, { t: u(null), base: u(null), px: u(new THREE.Vector2()), k: u(1) });
    this.rays = pass(RAYS, { t: u(null), sun: u(new THREE.Vector3()), thr: u(1) });
    this.final = pass(FINAL, {
      t: u(null), bloom: u(null), soft: u(null), rays: u(null), px: u(new THREE.Vector2()), time: u(0), flash: u(0), flashColor: u(new THREE.Color(1, 1, 1)),
      g0: u(new THREE.Vector4(1, 0.12, 0.25, 1.08)), g1: u(new THREE.Vector4(0.7, 0.42, 0.55, 0.012)), g2: u(new THREE.Vector4(0, 0, 0, 0)), g3: u(new THREE.Vector4()),
      shadowTint: u(new THREE.Vector3(1, 1, 1)), lightTint: u(new THREE.Vector3(1, 1, 1))
    });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.targets = [];
    this.sunDir = new THREE.Vector3(0, 1, 0);
  }

  // look: { exposure, bloom, contrast, saturation, tilt, focus, vignette, grain, rays, rayThreshold, chroma, shadowTint, lightTint }
  setLook(k = {}) {
    const f = this.final.uniforms;
    this.look = k;
    f.g0.value.set(k.exposure ?? 1, k.bloom ?? 0.12, k.contrast ?? 0.25, k.saturation ?? 1.08);
    f.g1.value.set(k.tilt ?? 0.7, k.focus ?? 0.42, k.vignette ?? 0.55, k.grain ?? 0.012);
    f.g2.value.set(k.rays ?? 0, k.chroma ?? 0, 0, 0);
    f.shadowTint.value.set(...(k.shadowTint || [1, 1, 1])); f.lightTint.value.set(...(k.lightTint || [1, 1, 1]));
  }

  resize(w, h, q) {
    this.free();
    this.q = q;
    const rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(a)), Math.max(1, Math.round(b)), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.main = rt(w, h, { depthBuffer: true, samples: q.msaa });
    this.mips = Array.from({ length: q.bloomLevels }, (_, i) => rt(w / 2 ** (i + 1), h / 2 ** (i + 1)));
    this.ups = this.mips.slice(0, -1).map((m) => rt(m.width, m.height));
    this.rayRT = rt(w / 4, h / 4);
    this.targets = [this.main, ...this.mips, ...this.ups, this.rayRT];
  }

  draw(material, target) {
    this.tri.material = material;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }

  render(scene, camera, time) {
    const r = this.r, { main, mips, ups } = this;
    r.setRenderTarget(main);
    r.render(scene, camera);
    let src = main;
    mips.forEach((m, i) => {
      const f = this.down.uniforms;
      f.t.value = src.texture; f.px.value.set(1 / src.width, 1 / src.height); f.first.value = i ? 0 : 0.6;
      this.draw(this.down, m);
      src = m;
    });
    for (let i = ups.length - 1; i >= 0; i--) {
      const f = this.up.uniforms, from = i === ups.length - 1 ? mips[i + 1] : ups[i + 1];
      f.t.value = from.texture; f.base.value = mips[i].texture; f.px.value.set(1 / from.width, 1 / from.height); f.k.value = 0.9;
      this.draw(this.up, ups[i]);
    }
    const F = this.final.uniforms, L = this.look || {};
    F.g3.value.x = 0.1 / (1 - 0.9 ** mips.length); // the bloom chain adds up each level, so divide by the total weight
    let rays = this.black;
    if (this.q.rays && L.rays) {
      const p = this.sunDir.clone().multiplyScalar(500).add(camera.position).project(camera), facing = camera.getWorldDirection(new THREE.Vector3()).dot(this.sunDir);
      if (facing > 0.05) {
        this.rays.uniforms.sun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, Math.min(1, (facing - 0.05) * 3));
        this.rays.uniforms.t.value = mips[1].texture; this.rays.uniforms.thr.value = L.rayThreshold ?? 1;
        this.draw(this.rays, this.rayRT);
        rays = this.rayRT.texture;
      }
    }
    F.t.value = main.texture; F.bloom.value = ups[0].texture; F.soft.value = mips[1].texture; F.rays.value = rays;
    F.time.value = (time * 60) % 1000; F.px.value.set(1.5 / this.rayRT.width, 1.5 / this.rayRT.height);
    this.draw(this.final, null);
  }

  free() { for (const t of this.targets) t.dispose(); this.targets = []; }
}

// ---------- Sky ----------

const SKY_LIB = /* glsl */`
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float stars(vec3 d, float density) {
  vec3 q = d * 180.0, i = floor(q), f = fract(q) - 0.5; float h = hash(i);
  return h > 1.0 - density ? smoothstep(0.32, 0.0, length(f)) * (0.4 + 0.6 * sin(uT * (1.0 + h * 3.0) + h * 90.0)) * (h - 1.0 + density) / density : 0.0;
}
// Cloud layer on a plane above the viewer. Returns coverage in x and light in y.
vec2 cloudLayer(vec3 d, float scale, float cover, float speed, vec3 sun) {
  float y = max(d.y, 0.02); vec2 p = d.xz / (y + 0.12) * scale + uT * speed;
  float n = fbm(p) * 0.65 + nz(p * 3.1 + 0.2).r * 0.25 + nz(p * 7.3).b * 0.12;
  float m = fbm(p + sun.xz * 0.035) * 0.65 + nz((p + sun.xz * 0.035) * 3.1 + 0.2).r * 0.25;
  float c = smoothstep(cover, cover + 0.22, n) * smoothstep(0.0, 0.16, d.y);
  return vec2(c, sat(0.55 + (n - m) * 5.0));
}
`;

/**
 * Sky dome. glsl must define: vec3 sky(vec3 d). It can use uSun, uT, stars(), cloudLayer(), fbm().
 * Returns { mesh, scene } where scene is for the environment map.
 */
export function makeSky(glsl, uniforms = {}) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { ...G, ...uniforms },
    vertexShader: 'varying vec3 vD; void main() { vD = (modelMatrix * vec4(position, 0.0)).xyz; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(vD, 1.0); gl_Position = p.xyww; gl_Position.z = p.w * 0.999999; }',
    fragmentShader: `uniform vec4 uFogA, uFogB, uFogC, uFogD, uDark; varying vec3 vD;
      #define uT uFogD.w
      #define uSun uFogC.xyz
      ${LIB}${SKY_LIB}${glsl}
      void main() { gl_FragColor = vec4(max(sky(normalize(vD)), 0.0) * uDark.x, 1.0); }`
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 900; // drawn after opaque objects
  return mesh;
}
