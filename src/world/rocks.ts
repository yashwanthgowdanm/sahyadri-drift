// ROCKS: cliff slabs wherever the road is cut into the hill, boulders and scree on the verge.
import * as THREE from 'three';
import { clamp, lerp, rng } from '../core/math';
import { mode } from '../render/lite';
import { propMaterial, surf } from '../render/textures';
import type { Race } from '../sim/race';
import { kit } from './kit';

export function buildRocks(r: THREE.WebGLRenderer, race: Race, heightAt: (x: number, z: number) => number, blocked: (x: number, z: number, q: number) => boolean) {
  const g = new THREE.Group(), t = race.track, R = rng(t.def.seed + 61), red = t.def.rock === 'laterite', mat = propMaterial(surf(r, red ? 'laterite' : 'basalt'), { metres: red ? 3.2 : 5.5, bump: 1.1, rough: 0.95, pom: true }), stone = propMaterial(surf(r, red ? 'laterite' : 'basalt'), { metres: 2.6, rough: 0.9 }), L = new Map<string, THREE.Matrix4[]>(), put = (k: string, m: THREE.Matrix4) => (L.get(k) ?? L.set(k, []).get(k)!).push(m), Q = new THREE.Quaternion(), E = new THREE.Euler(), near: { at: THREE.Vector3; hi: THREE.Object3D | null; lo: THREE.Object3D }[] = [];
  const CELL = mode.lite ? 420 : 110;
  for (const side of [-1, 1]) for (let s = 40; s < t.length - 40;) {
    const half = t.sample(t.half, s), k = Math.abs(t.sample(t.kappa, s)), w = k > 1 / 45 ? 0.62 : 0.92, step = 7.4 * w; if (t.sample(t.bridge, s) > 0) { s += step; continue; } let foot = 0, rise = 0; const y0 = t.sample(t.y, s); for (let d = half + 2; d < half + 9; d += 0.5) { const p = t.place(s, side * d), h = heightAt(p.x, p.z) - y0; if (!foot && h > 1.1) foot = d; rise = Math.max(rise, h); }
    if (!foot || rise < 3 || R() < 0.14) { s += step * (foot ? 1 : 2); continue; } const sy = clamp(rise / 5.6, 0.55, 1.35) * (0.85 + R() * 0.3), sz = 0.62 + R() * 0.2, d = Math.max(foot + 2.0 * sz, half + 2.5 + 2.9 * sz), p = t.place(s, side * d); if (blocked(p.x, p.z, 4)) { s += step; continue; }
    const yaw = -p.heading + (side > 0 ? Math.PI : 0); put(`cliff${(R() * (mode.lite ? 2 : 4)) | 0}`, new THREE.Matrix4().compose(new THREE.Vector3(p.x, y0 - 0.25, p.z), Q.setFromEuler(E.set((R() - 0.5) * 0.06, yaw + (R() - 0.5) * 0.14, (R() - 0.5) * 0.08)).clone(), new THREE.Vector3(w * (R() < 0.5 ? 1 : 1) * 1.02, sy, sz))); s += step;
  }
  const n = Math.round(t.length / (mode.lite ? 14 : 6)); for (let i = 0; i < n; i++) { const s = 30 + R() * (t.length - 60), side = R() < 0.5 ? -1 : 1, half = t.sample(t.half, s), off = 2.3 + R() ** 2 * 16, p = t.place(s, side * (half + off)), y = heightAt(p.x, p.z), nr = race.field.near(p.x, p.z, 30); if (t.sample(t.bridge, s) > 0 || blocked(p.x, p.z, 1) || !nr || nr.dist < t.sample(t.half, nr.s) + 2.2) continue; const q = lerp(0.14, off > 5 ? 1.3 : 0.42, R() ** 2.4); put(`rock${(R() * (mode.lite ? 2 : 6)) | 0}`, new THREE.Matrix4().compose(new THREE.Vector3(p.x, y - q * 0.18, p.z), Q.setFromEuler(E.set((R() - 0.5) * 0.7, R() * 6.3, (R() - 0.5) * 0.7)).clone(), new THREE.Vector3(q, q * (0.8 + R() * 0.3), q))); }
  for (const [k, M] of L) { const cells = new Map<number, THREE.Matrix4[]>(); for (const m of M) { const c = Math.floor(m.elements[12] / CELL) * 1000 + Math.floor(m.elements[14] / CELL); (cells.get(c) ?? cells.set(c, []).get(c)!).push(m); } for (const C of cells.values()) { const mk = (lod: string) => { const q = kit(k, lod).parts[0][1], o = new THREE.InstancedMesh(q, k[0] === 'c' ? mat : stone, C.length); C.forEach((m, i) => o.setMatrixAt(i, m)); o.computeBoundingSphere(); o.castShadow = !mode.lite; o.receiveShadow = true; g.add(o); return o; }, lo = mk('lo'), e = C[0].elements; near.push({ at: lo.boundingSphere!.center.clone(), hi: mode.lite ? null : mk('hi'), lo }); void e; } }
  const update = (c: THREE.Vector3) => { for (const q of near) { if (!q.hi) return; const d = Math.hypot(q.at.x - c.x, q.at.z - c.z), h = d < 150; q.hi.visible = h; q.lo.visible = !h; } };
  return { group: g, update };
}
