// LINES: things that hang and blow. Power lines and bunting follow the true catenary for their length and swing like pendulums;
// flags are small cloths of points and threads, moved by wind and gravity.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, rng } from '../core/math';
import { lit, mode } from '../render/lite';
import type { Race } from '../sim/race';

/** Parameter a of y = a cosh(x / a) for a cable of length L between points d apart and v higher: Newton on sinh(u)/u. */
export function catenary(d: number, v: number, L: number) { const k = Math.sqrt(Math.max(1e-6, L * L - v * v)) / d; let u = Math.sqrt(6 * (k - 1)) || 1e-3; for (let i = 0; i < 12; i++) { const f = Math.sinh(u) / u - k, g = (Math.cosh(u) * u - Math.sinh(u)) / (u * u); u = Math.max(1e-4, u - f / Math.max(1e-6, g)); } const a = d / (2 * u), x0 = d / 2 - a * Math.asinh(v / (2 * a * Math.sinh(d / (2 * a)))); return { a, x0 }; }
/** Height of the cable above its first end, x metres along. */
export const hang = (c: { a: number; x0: number }, x: number) => c.a * (Math.cosh((x - c.x0) / c.a) - Math.cosh(c.x0 / c.a));

export const GUST = { value: new THREE.Vector4(0, 0, 1, 0.3) }; // time, swing angle now, wind direction x, z
let swing = 0, rate = 0;
/** One shared pendulum driven by gusts: every line picks it up with its own delay. */
export function blow(t: number, dt: number, wind: number) { const g = wind * (0.35 + 0.3 * Math.sin(t * 0.31) + 0.25 * Math.sin(t * 0.83 + 1) + 0.18 * Math.sin(t * 2.1 + 2)), h = Math.min(dt, 0.05); rate += (-(9.81 / 1.1) * (Math.sin(swing) - 0.28 * g * Math.cos(swing)) - rate * 0.5) * h; swing = clamp(swing + rate * h, -1, 1); GUST.value.x = t; GUST.value.y = swing; }

export class Lines {
  group = new THREE.Group(); readonly perches: { p: THREE.Vector3; yaw: number }[] = []; readonly lamps: THREE.Vector3[] = [];
  constructor(race: Race, heightAt: (x: number, z: number) => number, blocked: (x: number, z: number, r: number) => boolean) {
    const t = race.track, R = rng(t.def.seed + 41), pos: number[] = [], nor: number[] = [], sag: number[] = [], idx: number[] = [], poles: THREE.Matrix4[] = [], arms: THREE.BufferGeometry[] = [], seg = mode.lite ? 8 : 14, heads: THREE.BufferGeometry[] = [], M = new THREE.Matrix4();
    const wire = (A: THREE.Vector3, B: THREE.Vector3, slack: number, r: number) => { const d = Math.hypot(B.x - A.x, B.z - A.z), v = B.y - A.y, c = catenary(d, v, Math.hypot(d, v) * slack), ux = (B.x - A.x) / d, uz = (B.z - A.z) / d, b0 = pos.length / 3, ph = R() * 9; for (let i = 0; i <= seg; i++) { const u = i / seg, y = A.y + hang(c, u * d), drop = A.y + v * u - y; for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2, nx = -uz * Math.cos(a), ny = Math.sin(a), nz = ux * Math.cos(a); pos.push(A.x + ux * u * d + nx * r, y + ny * r, A.z + uz * u * d + nz * r); nor.push(nx, ny, nz); sag.push(drop, ph); } if (i) for (let k = 0; k < 3; k++) { const q = b0 + (i - 1) * 3, w = (k + 1) % 3; idx.push(q + k, q + w, q + 3 + k, q + w, q + 3 + w, q + 3 + k); } } return c; };
    // power line down one side of the road, changing sides now and then
    let prev: { at: THREE.Vector3; x: number; z: number; top: THREE.Vector3[] } | null = null, side = R() < 0.5 ? -1 : 1; const H = 7.4;
    if (t.def.id !== 'lobby' || true) for (let s = 30; s < t.length - 20; s += 34 + R() * 8) {
      if (R() < 0.05) side = -side; let P: THREE.Vector3 | null = null; for (const off of [6.5, 8.5, 5, 11]) { const p = t.place(s, side * (t.sample(t.half, s) + off)), y = heightAt(p.x, p.z), near = race.field.near(p.x, p.z, 30); if (Math.abs(y - p.y) > 7 || blocked(p.x, p.z, 2) || !near || near.dist < t.sample(t.half, near.s) + 3.6) continue; P = new THREE.Vector3(p.x, y, p.z); break; }
      if (!P || t.sample(t.bridge, s) > 0.2) { prev = null; continue; } const yaw = -t.sample(t.heading, s), c = Math.cos(yaw), sn = Math.sin(yaw), tops = [-0.85, 0, 0.85].map((o, i) => new THREE.Vector3(P!.x + sn * o, P!.y + H + (i === 1 ? 0.62 : 0.14), P!.z + c * o)); poles.push(M.makeRotationY(yaw).setPosition(P.x, P.y, P.z).clone());
      if (prev && prev.at.distanceTo(P) < 62) tops.forEach((q, i) => { const a = prev!.top[i], k = wire(a, q, 1.008 + 0.006 * R(), 0.013), d = Math.hypot(q.x - a.x, q.z - a.z); for (let n = R() < 0.35 ? 1 + ((R() * 4) | 0) : 0; n > 0; n--) { const u = 0.15 + 0.7 * R(); this.perches.push({ p: new THREE.Vector3(a.x + (q.x - a.x) * u, a.y + hang(k, u * d) + 0.012, a.z + (q.z - a.z) * u), yaw: yaw + Math.PI / 2 + (R() < 0.5 ? Math.PI : 0) }); } }); prev = { at: P, x: P.x, z: P.z, top: tops }; if (t.def.night && poles.length % 3 === 1) { const h = t.sample(t.heading, s), nx = Math.sin(h) * side, nz = -Math.cos(h) * side; this.lamps.push(new THREE.Vector3(P.x + nx * 2.1, P.y + 6.15, P.z + nz * 2.1)); const arm = new THREE.CylinderGeometry(0.03, 0.04, 2.1, 6).rotateZ(Math.PI / 2).rotateY(-Math.atan2(nz, nx)).translate(P.x + nx * 1.05, P.y + 6.3, P.z + nz * 1.05); arms.push(arm); heads.push(new THREE.CylinderGeometry(0.07, 0.24, 0.14, 12).translate(P.x + nx * 2.1, P.y + 6.27, P.z + nz * 2.1)); }
    }
    if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('sag', new THREE.Float32BufferAttribute(sag, 2)); g.setIndex(idx); const m = swinging(lit({ color: '#15161a', roughness: 0.6 }), 'wire'), o = new THREE.Mesh(g, m); o.frustumCulled = false; o.castShadow = !mode.lite; this.group.add(o); }
    if (arms.length) { const o = new THREE.Mesh(mergeGeometries([...arms, ...heads])!, lit({ color: '#4c5052', roughness: 0.5 })); o.castShadow = true; this.group.add(o); }
    if (poles.length) { const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z), parts: [THREE.BufferGeometry[], string, number][] = [[[cyl(0.10, 0.16, H + 0.8, 0, H / 2 - 0.2, 0, 10)], '#8d8a82', 0.85], [[new THREE.BoxGeometry(0.09, 0.11, 2.0).translate(0, H, 0), new THREE.BoxGeometry(0.05, 0.05, 1.1).rotateX(0.7).translate(0.05, H - 0.38, 0.42), new THREE.BoxGeometry(0.05, 0.05, 1.1).rotateX(-0.7).translate(0.05, H - 0.38, -0.42)], '#5b4a40', 0.7], [[-0.85, 0, 0.85].map((z, i) => cyl(0.045, 0.06, 0.16, 0, H + (i === 1 ? 0.5 : 0.08), z, 8)), '#e9e4d8', 0.2]];
      for (const [G, col, rough] of parts) for (const g of G) { const o = new THREE.InstancedMesh(g, lit({ color: col, roughness: rough }), poles.length); poles.forEach((x, i) => o.setMatrixAt(i, x)); o.castShadow = !mode.lite; o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); } }
  }
}
/** Adds the swing to a material whose points carry sag = (drop below the straight line, phase). */
export function swinging<M extends THREE.Material>(m: M, key: string): M { m.onBeforeCompile = (s) => { s.uniforms.uGust = GUST; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 sag; uniform vec4 uGust;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float a = uGust.y * (.8 + .3 * sin(sag.y)) + .05 * sin(uGust.x * 2.3 + sag.y); transformed.xz += uGust.zw * sin(a) * sag.x; transformed.y += sag.x * (1. - cos(a)); }'); }; m.customProgramCacheKey = () => 'swing' + key + mode.lite; return m; }

/** Cloth on a pole: 11 x 7 points joined by threads (Verlet steps), pushed by gusts that run along it. */
export class Cloth {
  readonly mesh: THREE.Mesh; private p: Float32Array; private q: Float32Array; private nx: number; private ny = 7; private dx: number; private dy: number; private acc = 0; near = true; private far: boolean;
  constructor(readonly at: THREE.Vector3, w: number, h: number, m: THREE.Material, simple = false) {
    this.nx = 11; this.far = simple; this.dx = w / (this.nx - 1); this.dy = h / (this.ny - 1); const g = new THREE.PlaneGeometry(w, h, this.nx - 1, this.ny - 1).translate(w / 2, 0, 0); this.p = g.attributes.position.array as Float32Array; for (let i = 0; i < this.p.length; i += 3) { const x = this.p[i]; this.p[i] = x * 0.86; this.p[i + 2] = x * 0.3; this.p[i + 1] -= x * 0.2; } this.q = this.p.slice(); this.mesh = new THREE.Mesh(g, m); this.mesh.position.copy(at); this.mesh.castShadow = this.mesh.receiveShadow = true; for (let i = 0; i < 60; i++) this.step(i / 60, 1);
  }
  private step(t: number, wind: number) {
    const { p, q, nx, ny, dx, dy } = this, dt2 = (1 / 60) ** 2; for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) { const k = (j * nx + i) * 3, u = i / nx, gust = 15 * wind * (0.75 + 0.35 * Math.sin(t * 0.9) + 0.2 * Math.sin(t * 2.7)), fx = gust * 0.9, fz = gust * (0.3 + 0.75 * Math.sin(t * 7.5 - u * 5.5 + j * 0.35)), fy = -6.5 + 2.2 * Math.sin(t * 5 - u * 4 + j), a = [fx, fy, fz]; for (let c = 0; c < 3; c++) { const v = (p[k + c] - q[k + c]) * 0.985; q[k + c] = p[k + c]; p[k + c] += v + a[c] * dt2; } }
    const tie = (a: number, b: number, L: number, fa: boolean, fb: boolean) => { const X = p[b] - p[a], Y = p[b + 1] - p[a + 1], Z = p[b + 2] - p[a + 2], d = Math.hypot(X, Y, Z) || 1e-6, e = (d - L) / d, k = fa || fb ? 1 : 0.5; if (!fa) { p[a] += X * e * k; p[a + 1] += Y * e * k; p[a + 2] += Z * e * k; } if (!fb) { p[b] -= X * e * k; p[b + 1] -= Y * e * k; p[b + 2] -= Z * e * k; } };
    for (let n = 0; n < 5; n++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3; if (i < nx - 1) tie(k, k + 3, dx, i === 0, false); if (j < ny - 1 && i) tie(k, k + nx * 3, dy, false, false); }
  }
  update(t: number, dt: number) { if (!this.near) return; const g = this.mesh.geometry; if (this.far) { this.acc += dt; if (this.acc < 0.05) return; this.acc = 0; this.step(t, 1); this.step(t + 0.016, 1); } else { this.acc = Math.min(this.acc + dt, 0.05); while (this.acc > 1 / 60) { this.acc -= 1 / 60; this.step(t, 1); } } g.attributes.position.needsUpdate = true; g.computeVertexNormals(); }
}
