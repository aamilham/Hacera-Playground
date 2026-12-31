// The 3D tiles: shape, colors, and light. One set of instances lies on the table, one is in the hand of the player.
import { THREE } from './scene.js';
import { COLS, ROWS } from './faces.js';

export const TW = 1, TH = 1.34, TD = 0.8; // size of a tile
const SPLIT = -0.06, PI = Math.PI; // SPLIT: the border between the two colors
const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function tileGeometry(r = 0.1, n = 3) {
  const g = new THREE.BoxGeometry(TW, TH, TD, n * 2 + 1, n * 2 + 1, n * 2 + 1), p = g.attributes.position, N = g.attributes.normal, half = [TW / 2, TH / 2, TD / 2], v = V(0, 0, 0), c = V(0, 0, 0);
  // Move the rows of points into the rounded edge.
  const snap = (x, h) => { const k = Math.round(((x / h + 1) / 2) * (n * 2 + 1)); return k <= n ? -h + r * (1 - Math.cos((k / n) * (PI / 2))) : h - r * (1 - Math.cos(((n * 2 + 1 - k) / n) * (PI / 2))); };
  for (let i = 0; i < p.count; i++) {
    v.set(snap(p.getX(i), half[0]), snap(p.getY(i), half[1]), snap(p.getZ(i), half[2]));
    c.set(clamp(v.x, r - half[0], half[0] - r), clamp(v.y, r - half[1], half[1] - r), clamp(v.z, r - half[2], half[2] - r));
    v.sub(c); if (v.lengthSq() < 1e-9) v.set(N.getX(i), N.getY(i), N.getZ(i)); v.normalize();
    N.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
  }
  g.deleteAttribute('uv');
  return g;
}

// Colors of a tile: ivory with the picture in front, jade at the back. aFx: brightness, strength of the colored edge, darkness, color of the edge.
const TILE_V = 'attribute float aFace; attribute vec4 aFx; varying vec3 vP; varying vec3 vO; varying vec4 vFx; varying float vFace;';
const TILE_VM = 'vP = position; vO = normal; vFx = aFx; vFace = aFace;';
const TILE_F = /* glsl */`
uniform sampler2D uAtlas; varying vec3 vP; varying vec3 vO; varying vec4 vFx; varying float vFace;
vec3 edgeColor() { return vFx.w < 0.5 ? vec3(1.0, 0.62, 0.05) : vFx.w < 1.5 ? vec3(1.0, 0.25, 0.55) : vec3(0.15, 0.9, 0.45); }
float rim() { vec2 e = abs(vP.xy) / vec2(${(TW / 2).toFixed(3)}, ${(TH / 2).toFixed(3)}); return max(smoothstep(0.80, 0.87, e.x), smoothstep(0.85, 0.90, e.y)) * step(0.0, vP.z); }
vec3 tileColor() {
  vec2 uv = vP.xy / vec2(${TW.toFixed(2)}, ${TH.toFixed(2)}) + 0.5;
  float cell = max(vFace, 0.0), col = mod(cell, ${COLS}.0), line = floor(cell / ${COLS}.0);
  vec4 f = texture2D(uAtlas, vec2((col + clamp(uv.x, 0.01, 0.99)) / ${COLS}.0, 1.0 - (line + 1.0 - clamp(uv.y, 0.01, 0.99)) / ${ROWS}.0), -0.7);
  vec3 jade = mix(vec3(0.004, 0.120, 0.070), vec3(0.020, 0.330, 0.175), smoothstep(-0.42, 0.0, vP.z) * 0.6 + 0.4 * smoothstep(0.9, 0.2, length(vP.xy)));
  vec3 c = mix(jade, vec3(0.93, 0.87, 0.74), smoothstep(${SPLIT - 0.008}, ${SPLIT + 0.008}, vP.z)); c *= 1.0 - 0.45 * exp(-pow((vP.z - (${SPLIT})) / 0.018, 2.0));
  if (vFace >= 0.0) c = mix(c, f.rgb, f.a * smoothstep(0.55, 0.8, vO.z));
  c = mix(c, edgeColor(), rim() * vFx.y);
  return c * (1.0 - vFx.z);
}`;

export function tileMaterials(atlas) {
  const uAtlas = { value: atlas };
  const table = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, envMapIntensity: 0.9 });
  table.onBeforeCompile = (s) => {
    s.uniforms.uAtlas = uAtlas;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${TILE_V}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${TILE_VM}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${TILE_F}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = tileColor();')
      // The picture side is matte, so the lamp never hides it. The edges and the green back shine, with cold moonlight on the far side.
      .replace('#include <roughnessmap_fragment>', 'float front = smoothstep(0.75, 0.95, vO.z); float roughnessFactor = mix(0.24, 0.72, front);')
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular *= 1.0 - front * 0.92; reflectedLight.indirectSpecular *= 1.0 - front * 0.9;')
      .replace('#include <emissivemap_fragment>', 'float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0); totalEmissiveRadiance += diffuseColor.rgb * (0.22 + vFx.x) + vec3(0.10, 0.16, 0.26) * fres * (1.0 - front) + edgeColor() * vFx.y * rim() * 0.9;');
  };
  // The own tiles are close to the eye. They have a fixed soft light, so they are always bright.
  const hand = new THREE.ShaderMaterial({
    uniforms: { uAtlas }, vertexShader: `${TILE_V} varying vec3 vN; void main() { ${TILE_VM} mat4 m = instanceMatrix; vN = normalize(normalMatrix * mat3(m) * normal); gl_Position = projectionMatrix * modelViewMatrix * m * vec4(position, 1.0); }`,
    fragmentShader: `${TILE_F} varying vec3 vN; void main() { vec3 n = normalize(vN), c = tileColor(); float l = 0.50 + 0.50 * max(dot(n, normalize(vec3(-0.25, 0.60, 0.80))), 0.0), front = smoothstep(0.75, 0.97, vO.z), h = pow(max(dot(n, normalize(vec3(-0.18, 0.62, 0.76))), 0.0), 38.0);
      c *= l * mix(vec3(0.98, 0.95, 0.90), vec3(1.10, 1.04, 0.94), 0.5 + 0.5 * vP.y) * (1.0 + vFx.x); // warm light from above
      c += (vec3(1.0, 0.86, 0.62) * h * 0.55 + vec3(0.05, 0.09, 0.17) * pow(1.0 - max(n.z, 0.0), 2.0)) * (1.0 - front * 0.85); // shine on the edges
      c += vec3(1.0, 0.95, 0.85) * front * 0.05 * smoothstep(0.10, 0.0, abs(vP.x * 0.55 + vP.y - 0.42)) ; gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}`
  });
  return [table, hand];
}

export class Tiles extends THREE.InstancedMesh {
  constructor(geo, mat, n) {
    super(geo.clone(), mat, n);
    this.face = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.fx = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.geometry.setAttribute('aFace', this.face); this.geometry.setAttribute('aFx', this.fx);
    this.frustumCulled = false; this.n = 0;
    for (const a of [this.instanceMatrix, this.face, this.fx]) a.setUsage(THREE.DynamicDrawUsage);
  }
  begin() { this.n = 0; }
  put(m, s) { const i = this.n++; m.toArray(this.instanceMatrix.array, i * 16); this.face.array[i] = s.face; this.fx.array.set([s.light, s.edge, s.dim, s.hue], i * 4); }
  end() { this.count = this.n; this.visible = this.n > 0; for (const a of [this.instanceMatrix, this.face, this.fx]) a.needsUpdate = true; }
}
