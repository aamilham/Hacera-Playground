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

// A tile is a plate of bone with the picture, on a back of lacquered bamboo. Seen from the ends, a tongue of bamboo holds the bone (dovetail).
// aFx: brightness, strength of the colored edge, darkness, and a number with 3 things in it: 8 for a joker, 0-2 the color of the edge, and behind the point the place in the grain.
const TILE_V = 'attribute float aFace; attribute vec4 aFx; varying vec3 vP; varying vec3 vO; varying vec4 vFx; varying float vFace;';
const TILE_VM = 'vP = position; vO = normal; vFx = aFx; vFace = aFace;';
const TILE_F = /* glsl */`
uniform sampler2D uAtlas, uBack; uniform float uTime; varying vec3 vO; varying vec4 vFx; varying float vFace;
const vec2 HALF = vec2(${(TW / 2).toFixed(3)}, ${(TH / 2).toFixed(3)}); const vec3 IVORY = vec3(0.965, 0.896, 0.730);
vec3 edgeColor() { float h = mod(floor(vFx.w), 8.0); return h < 0.5 ? vec3(1.0, 0.60, 0.015) : h < 1.5 ? vec3(1.0, 0.25, 0.55) : vec3(0.15, 0.9, 0.45); }
float border() { vec2 b = HALF - abs(vP.xy); return min(b.x, b.y); } // distance from the outline
float badge() { return length(vP.xy - HALF + 0.175); } // distance from the center of the red badge of a joker
float rim() { return smoothstep(0.105, 0.075, border()) * (0.45 + 0.55 * smoothstep(0.1, 0.6, abs(vO.z))) * (vFx.w > 7.5 && vO.z > 0.05 ? smoothstep(0.158, 0.168, badge()) : 1.0); }
float glint() { return pow(0.5 + 0.5 * cos((vP.x * 0.55 + vP.y) * 3.0 - uTime * 1.7), 24.0); }
// The joker: a golden frame, and a red badge with a star in the corner that has no number
vec3 joker(vec3 c) {
  vec2 q = 0.12 - HALF + abs(vP.xy); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.12, g = glint(); // d: distance from the rounded outline, negative inside
  vec3 gold = mix(vec3(0.62, 0.27, 0.025), vec3(1.0, 0.66, 0.16), 0.5 + 0.5 * sin((vP.x * 0.55 + vP.y) * 9.0 + 0.8)) * (0.86 + 0.3 * smoothstep(-0.075, -0.02, d)) + vec3(1.0, 0.85, 0.5) * g * 0.8;
  c *= 1.0 - 0.5 * smoothstep(-0.105, -0.08, d); c = mix(c, gold, smoothstep(-0.085, -0.072, d));
  vec2 p = vP.xy - HALF + 0.175; float r = badge(), f = abs(mod(atan(p.x, p.y) + 0.6283, 1.2566) - 0.6283);
  c = mix(c, vec3(1.0, 0.72, 0.22), smoothstep(0.168, 0.158, r)); c = mix(c, paint(vec3(0.50, 0.008, 0.018)) * (0.9 + 0.7 * g), smoothstep(0.150, 0.140, r));
  return mix(c, vec3(1.0, 0.80, 0.40), smoothstep(0.120, 0.112, r * (cos(f) + 2.0 * sin(f)))); // star
}
vec3 tileColor() {
  float j = step(7.5, vFx.w), cell = floor(vFace + 0.5), line = floor(cell / ${COLS}.0), col = cell - line * ${COLS}.0, front = smoothstep(0.55, 0.8, vO.z);
  vec2 uv = clamp((vP.xy + j * vec2(0.02, 0.035)) / (HALF * 2.0) * (1.0 + 0.17 * j) + 0.5, 0.02, 0.98); // the picture of a joker is a little smaller, so the frame covers nothing
  float grain = texture2D(uBack, vec2(vP.x + vP.z * 0.7, vP.y * 0.45) + fract(vFx.w) * vec2(3.1, 1.7)).g - 0.5;
  float tongue = max(vP.z - ${(SPLIT + 0.15).toFixed(3)}, (abs(vP.x) - 0.15 - (vP.z - ${SPLIT}) * 0.5) * 0.9), split = min(vP.z - ${SPLIT}, tongue); // more than 0: bone
  vec3 bamboo = mix(vec3(0.085, 0.016, 0.003), vec3(0.52, 0.185, 0.030), clamp(0.5 + grain * 1.25, 0.0, 1.0)) * (0.75 + 0.5 * fract(vFx.w));
  vec3 bone = mix(IVORY, mix(vec3(1.0, 0.54, 0.07), vec3(1.10, 0.86, 0.36), smoothstep(0.05, 0.42, border())), j * (cell > 33.5 ? 1.0 - 0.75 * front : 1.0)); // the body of a joker is gold, but a flower keeps its colors
  bone *= (1.0 + grain * 0.10) * mix(vec3(1.0, 0.93, 0.80), vec3(1.0), smoothstep(-0.05, 0.34, vP.z)); // darker and warmer near the bamboo
  if (cell >= 0.0) bone *= mix(vec3(1.0), paint(texture2D(uAtlas, vec2((col + uv.x) / ${COLS}.0, 1.0 - (line + 1.0 - uv.y) / ${ROWS}.0), -0.7).rgb / IVORY), front);
  vec3 c = mix(bamboo, bone, smoothstep(-0.008, 0.008, split)) * (1.0 - 0.6 * exp(-split * split * 4200.0));
  if (j > 0.5 && vO.z > 0.05) c = mix(c, joker(c), smoothstep(0.05, 0.25, vO.z));
  c *= mix(vec3(1.0), vec3(0.70, 0.42, 0.24), vFx.y * smoothstep(0.16, 0.11, border())); // a dark line inside the colored edge, so that it is clear on ivory, gold, and bamboo
  return mix(c, edgeColor(), rim() * min(vFx.y * 1.6, 1.0)) * (1.0 - vFx.z);
}`;

// The tiles on the table are small. The bone between thin lines makes their colors pale, so this takes the bone out of the mix, more when a tile has few pixels. The warm lamp turns red into orange, so red gets darker and a little blue.
const TABLE_PAINT = 'varying vec3 vP; vec3 paint(vec3 p) { p = 1.0 - (1.0 - p) * min(mix(1.15, 1.7, smoothstep(0.018, 0.055, length(fwidth(vP.xy)))), 1.0 / max(1.0 - min(p.r, min(p.g, p.b)), 0.01)); float red = clamp(p.r - 3.0 * p.g, 0.0, 1.0); return p * (1.0 - 1.1 * red) + vec3(0.0, 0.0, 0.08) * red; }';
const time = { value: 0 };
export function tileMaterials(atlas) {
  const back = new THREE.TextureLoader().load('/games/mahjong/tiles/back.webp'); back.wrapS = back.wrapT = THREE.MirroredRepeatWrapping; back.anisotropy = 4;
  const maps = { uAtlas: { value: atlas }, uBack: { value: back }, uTime: time };
  const table = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, envMapIntensity: 0.9 });
  table.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, maps);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${TILE_V}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${TILE_VM}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${TABLE_PAINT}\n${TILE_F}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = tileColor();')
      // The picture side is matte, so the lamp never hides it. The edges and the lacquer of the back shine, with cold moonlight on the far side.
      .replace('#include <roughnessmap_fragment>', 'float front = smoothstep(0.75, 0.95, vO.z); float roughnessFactor = mix(0.24, 0.72, front);')
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular *= 1.0 - front * 0.92; reflectedLight.indirectSpecular *= 1.0 - front * 0.9;')
      .replace('#include <emissivemap_fragment>', 'float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0); totalEmissiveRadiance += diffuseColor.rgb * (0.22 + vFx.x) + vec3(0.10, 0.16, 0.26) * fres * (1.0 - front) + edgeColor() * vFx.y * rim() * 0.7;');
  };
  // The own tiles are close to the eye. They have a fixed soft light, so they are always bright.
  const hand = new THREE.ShaderMaterial({
    uniforms: maps, vertexShader: `${TILE_V} varying vec3 vN; void main() { ${TILE_VM} mat4 m = instanceMatrix; vN = normalize(normalMatrix * mat3(m) * normal); gl_Position = projectionMatrix * modelViewMatrix * m * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vP; vec3 paint(vec3 p) { return p; }\n${TILE_F} varying vec3 vN; void main() { vec3 n = normalize(vN), c = tileColor(); float l = 0.50 + 0.50 * max(dot(n, normalize(vec3(-0.25, 0.60, 0.80))), 0.0), front = smoothstep(0.75, 0.97, vO.z), h = pow(max(dot(n, normalize(vec3(-0.18, 0.62, 0.76))), 0.0), 38.0);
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
  begin() { this.n = 0; if (!document.body.classList.contains('still')) time.value = (performance.now() / 1000) % 1000; } // the time moves the light on the jokers
  put(m, s) { const i = this.n++, f = this.fx.array, k = i * 4; m.toArray(this.instanceMatrix.array, i * 16); this.face.array[i] = s.face; f[k] = s.light; f[k + 1] = s.edge; f[k + 2] = s.dim; f[k + 3] = s.hue + (s.joker ? 8 : 0) + (s.grain ??= 0.05 + Math.random() * 0.9); }
  end() { this.count = this.n; this.visible = this.n > 0; for (const a of [this.instanceMatrix, this.face, this.fx]) a.needsUpdate = true; }
}
