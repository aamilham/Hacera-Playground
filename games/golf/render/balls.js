// Balls: six colors with six patterns, glow rings, trails, squash, and a silhouette behind obstacles.
import { THREE, fxMat, mat } from './gl.js';
import { Trail } from './fx.js';
import { R } from '../engine.js';

export const COLORS = ['#ff3f4f', '#2f86ff', '#ffc814', '#16c979', '#b65cff', '#f4f7ff'];
export const COLOR_NAMES = ['Merah', 'Biru', 'Kuning', 'Hijau', 'Ungu', 'Putih'];
const SECOND = ['#ffffff', '#ffffff', '#5a3200', '#053d2a', '#ffffff', '#22242e'];
// GLSL masks on the unit sphere q
const PATTERN = [
  'smoothstep(0.03, 0.0, abs(abs(q.y) - 0.42) - 0.1)', // two bands
  'smoothstep(0.03, 0.0, min(min(length(abs(q) - vec3(0.577)), length(vec2(length(q.xz), abs(q.y) - 1.0))), min(length(vec2(length(q.xy), abs(q.z) - 1.0)), length(vec2(length(q.yz), abs(q.x) - 1.0)))) - 0.27)', // dots
  'smoothstep(0.02, 0.0, abs(q.y) - 0.24)', // one wide band
  'step(0.0, q.x * q.y * q.z)', // octants
  'smoothstep(0.02, 0.0, abs(q.y - 0.32 * sin(atan(q.z, q.x) * 5.0)) - 0.13)', // wave
  'smoothstep(0.02, 0.0, min(min(abs(q.x), abs(q.y)), abs(q.z)) - 0.055)' // three rings
];

export function ballMaterial(i) {
  return mat({
    solid: true, color: '#ffffff', roughness: 0.22, metalness: 0, physical: true, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1,
    uniforms: { uA: { value: new THREE.Color(COLORS[i]) }, uB: { value: new THREE.Color(SECOND[i]) }, uGhost: { value: 0 } },
    vpars: 'varying vec3 vQ;', vert: 'vQ = position;', pars: 'varying vec3 vQ; uniform vec3 uA, uB; uniform float uGhost;',
    surf: `vec3 q = normalize(vQ); float k = ${PATTERN[i]}; diffuseColor.rgb = mix(uA, uB, k); totalEmissiveRadiance += diffuseColor.rgb * mix(0.55, 0.16, uDark.x);`,
    final: 'outgoingLight += mix(uA, vec3(1.0), 0.4) * pow(1.0 - ndv, 2.6) * 0.85; if (uGhost > 0.0) { outgoingLight = mix(outgoingLight, uA * 1.4 + pow(1.0 - ndv, 1.5), 0.6); if (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5) < uGhost * 0.55) discard; }'
  });
}

const SPHERE = new THREE.SphereGeometry(R, 36, 24);
const FLAT = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

export class BallView {
  constructor(parent, i, isMe) {
    this.i = i; this.me = isMe;
    this.node = new THREE.Group(); this.skew = new THREE.Group(); this.node.add(this.skew);
    this.mesh = new THREE.Mesh(SPHERE, ballMaterial(i)); this.mesh.castShadow = true; this.skew.add(this.mesh);
    this.behind = new THREE.Mesh(SPHERE, new THREE.MeshBasicMaterial({ color: COLORS[i], transparent: true, opacity: 0.38, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false }));
    this.behind.scale.setScalar(0.98); this.behind.renderOrder = 970; this.node.add(this.behind);
    // Contact shadow and a color ring on the ground
    this.ring = new THREE.Mesh(FLAT, fxMat({ uniforms: { uC: { value: new THREE.Color(COLORS[i]) }, uK: { value: isMe ? 1 : 0.35 } }, pars: 'uniform vec3 uC; uniform float uK;', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false,
      frag: 'float r = length(vUv - 0.5) * 2.0; float sh = smoothstep(0.62, 0.0, r) * 0.55; float ri = smoothstep(0.07, 0.0, abs(r - 0.8 - 0.03 * sin(uT * 3.0))) * uK + smoothstep(0.95, 0.5, r) * smoothstep(0.35, 0.6, r) * 0.3 * uK; col = mix(vec3(0.0), uC * 1.5, ri / max(ri + sh, 0.001)); alpha = max(sh, ri);' }));
    this.ring.scale.setScalar(R * 2.3); this.ring.renderOrder = 906;
    this.trail = new Trail(parent, COLORS[i], R * 0.85);
    parent.add(this.node, this.ring);
    this.pos = new THREE.Vector3(); this.sq = 0; this.first = true; this.show = 1; this.axis = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.world = new THREE.Quaternion(); this.head = 0;
  }

  // floorY: ground height below the ball
  set(x, y, z, floorY, dt, camera, moving) {
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    if (!this.first && d < 2 && d > 1e-5) {
      this.axis.set(dz / d, 0, -dx / d); this.q.setFromAxisAngle(this.axis, d / R); this.world.premultiply(this.q).normalize();
      this.head = Math.atan2(dx, dz);
    }
    this.first = false;
    this.pos.set(x, y, z);
    // A ball that is drawn larger still stands on the ground.
    this.node.position.set(x, y + R * (this.show - 1), z); this.ring.position.set(x, floorY + 0.025, z);
    this.ring.visible = floorY > -900 && this.node.visible;
    const h = Math.max(0, y - R - floorY); this.ring.scale.setScalar(R * (2.3 + h * 0.5) * this.show);
    this.sq *= Math.exp(-dt * 11);
    const s = this.sq * Math.cos(this.sq * 6), k = this.show * (this.heavy ? 1.18 : 1);
    // The squash axis follows the heading, but the pattern keeps its roll in world space.
    this.skew.rotation.y = this.head; this.mesh.quaternion.copy(this.skew.quaternion).invert().multiply(this.world);
    this.skew.scale.set((1 + s * 0.22) * k, (1 + s * 0.16) * k, (1 - s * 0.34) * k);
    this.behind.scale.setScalar(0.98 * k);
    this.trail.update(x, y, z, camera, dt);
  }

  squash(v) { this.sq = Math.min(1, Math.max(this.sq, v)); }
  ghost(on) { this.mesh.material.userData.u.uGhost.value = on ? 1 : 0; }
  visible(on) { this.node.visible = on; this.ring.visible = on; this.trail.mesh.visible = on; if (!on) this.trail.clear(); }
  dispose() { this.mesh.material.dispose(); this.behind.material.dispose(); this.ring.material.dispose(); this.trail.mesh.geometry.dispose(); this.trail.mesh.material.dispose(); this.node.removeFromParent(); this.ring.removeFromParent(); this.trail.mesh.removeFromParent(); }
}
