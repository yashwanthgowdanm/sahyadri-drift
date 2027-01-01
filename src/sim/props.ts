// PROPS: everything by the road that gives way when a car hits it. Small boxes with real weight: they fly, tumble, scrape and settle.
import { clamp, rng } from '../core/math';
import { DS, type Track } from './track';

export type PropKind = 'cone' | 'post' | 'crate' | 'drum' | 'trestle' | 'sign';
/** half sizes (width, height, length) in metres, mass in kg, bounce, grip on tarmac */
export const PROPS: Record<PropKind, { h: [number, number, number]; m: number; e: number; mu: number; foot?: boolean }> = {
  cone: { h: [0.17, 0.36, 0.17], m: 3, e: 0.35, mu: 0.6 }, post: { h: [0.06, 0.5, 0.06], m: 4, e: 0.3, mu: 0.5, foot: true }, crate: { h: [0.24, 0.17, 0.33], m: 9, e: 0.15, mu: 0.7 },
  drum: { h: [0.29, 0.44, 0.29], m: 16, e: 0.25, mu: 0.5 }, trestle: { h: [0.75, 0.48, 0.2], m: 14, e: 0.15, mu: 0.6 }, sign: { h: [0.36, 0.72, 0.05], m: 9, e: 0.2, mu: 0.5, foot: true },
};
export interface Prop { kind: PropKind; s: number; d: number; x: number; y: number; z: number; /** turning as a quaternion */ q: [number, number, number, number]; vx: number; vy: number; vz: number; wx: number; wy: number; wz: number; state: 0 | 1 | 2 /* standing, moving, at rest again */; still: number; hit: boolean }
export interface Hitter { x: number; z: number; y: number; heading: number; vx: number; vz: number; half: number; long: number; mass: number }

const quatMul = (a: number[], b: number[]): [number, number, number, number] => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const turn = (q: number[], x: number, y: number, z: number): [number, number, number] => { const [a, b, c, w] = q, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx]; };

export class Props {
  list: Prop[] = []; private cells = new Map<number, Prop[]>(); moving = new Set<Prop>();
  constructor(readonly t: Track) {}
  add(kind: PropKind, s: number, d: number, yaw = 0, up = 0) {
    const t = this.t, w = t.place(s, d), a = -w.heading + Math.PI / 2 + yaw, p: Prop = { kind, s, d, x: w.x, y: t.height(s, d) + PROPS[kind].h[1] + up, z: w.z, q: [0, Math.sin(a / 2), 0, Math.cos(a / 2)], vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, state: 0, still: 0, hit: false };
    this.list.push(p); const c = Math.floor(s / 10); (this.cells.get(c) ?? this.cells.set(c, []).get(c)!).push(p); return p;
  }
  /** Standard furniture of a ghat road: posts on the outside of bends, drums and trestles at the hairpins, crates by the tea stalls. */
  dress(seed: number) {
    const t = this.t, R = rng(seed + 77); let lastSign = -999, lastBend = -999;
    for (let s = t.startS + 60; s < t.length - 60; s += 12) { const k = t.sample(t.kappa, s), half = t.sample(t.half, s); if (t.sample(t.bridge, s) > 0) continue; const out = -Math.sign(k);
      if (Math.abs(k) > 1 / 90 && Math.abs(k) < 1 / 26) this.add('post', s, out * (half + 0.8));
      if (Math.abs(k) > 1 / 24 && s - lastBend > 190 && R() < 0.5) { lastBend = s; const n = 3 + ((R() * 3) | 0), drum = R() < 0.6; for (let i = 0; i < n; i++) { const q = s + 5 + i * (drum ? 1.5 : 2.4); this.add(drum ? 'drum' : 'trestle', q, -Math.sign(t.sample(t.kappa, q) || k) * (t.sample(t.half, q) + (drum ? 0.95 : 0.85)), drum ? 0 : Math.PI / 2); } }
      const far = t.sample(t.kappa, s + 60); if (Math.abs(far) > 1 / 28 && Math.abs(k) < 1 / 200 && s - lastSign > 170) { lastSign = s; this.add('sign', s, -1 * (half + 1.0)); } }
    for (const l of t.def.landmarks) if (l.kind === 'teastall' || l.kind === 'village' || l.kind === 'checkpost') { const s = l.at * t.length, side = l.side ?? 1, half = t.sample(t.half, s); if (t.sample(t.bridge, s) > 0) continue; for (let i = 0; i < 5; i++) { const q = s - 9 + i * 0.75, n = i % 2 ? 1 : 2; for (let j = 0; j < n; j++) this.add('crate', q, side * (half + 0.95), (R() - 0.5) * 0.4, j * 0.345); } if (l.kind === 'checkpost') for (let i = 0; i < 4; i++) this.add('drum', s + 8 + i * 1.3, -side * (half + 0.9)); }
  }
  near(s: number): Prop[] { const c = Math.floor(s / 10), o: Prop[] = []; for (let i = c - 1; i <= c + 1; i++) { const l = this.cells.get(i); if (l) o.push(...l); } return o; }

  /** Car against props. Returns how many it struck for the first time, and the speed it lost. */
  strike(h: Hitter, s: number): { fresh: number; loss: number; kind: PropKind | null } {
    const C = Math.cos(h.heading), S = Math.sin(h.heading); let fresh = 0, loss = 0, kind: PropKind | null = null;
    const test = (p: Prop) => { const dx = p.x - h.x, dz = p.z - h.z, D = PROPS[p.kind], r = Math.min(0.36, Math.max(D.h[0], D.h[2]) * 0.75), f = dx * C + dz * S, g = -dx * S + dz * C, pf = h.long + r - Math.abs(f), pg = h.half + r - Math.abs(g); if (pf <= 0 || pg <= 0 || p.y - D.h[1] > h.y + 1.25 || p.y + D.h[1] < h.y + 0.1) return;
      const nx = pf < pg ? C * Math.sign(f) : -S * Math.sign(g), nz = pf < pg ? S * Math.sign(f) : C * Math.sign(g), push = Math.min(pf, pg), vn = (h.vx - p.vx) * nx + (h.vz - p.vz) * nz; p.x += nx * push; p.z += nz * push; if (vn <= 0.05) return;
      const share = h.mass / (h.mass + D.m), j = vn * (1 + D.e) * share, tx = h.vx - p.vx - vn * nx, tz = h.vz - p.vz - vn * nz; p.vx += nx * j + tx * 0.35; p.vz += nz * j + tz * 0.35; p.vy += Math.min(5.5, vn * (0.16 + 0.10 * Math.abs(g)) + 0.4);
      const arm = 0.45 - D.h[1] * 0.6, spin = j / Math.max(0.3, D.h[1] * 1.9); p.wx += nz * spin * (0.55 - arm * 0.3); p.wz -= nx * spin * (0.55 - arm * 0.3); p.wy += (f * nz - g * nx) * 0.6 + (Math.sin(p.x * 7) * vn) * 0.12; loss += (vn * D.m) / (h.mass + D.m); p.state = 1; p.still = 0; this.moving.add(p); if (!p.hit) { p.hit = true; fresh++; kind = p.kind; } };
    for (const p of this.near(s)) if (p.state !== 1) test(p); for (const p of this.moving) test(p); return { fresh, loss, kind };
  }

  step(dt: number) {
    const t = this.t;
    for (const p of this.moving) {
      const D = PROPS[p.kind], k = t.project(p.x, p.z, p.s, 6); p.s = k.s; p.d = k.d; p.vy -= 9.81 * dt; const dragK = Math.exp(-dt * 0.12); p.vx *= dragK; p.vz *= dragK;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const w = Math.hypot(p.wx, p.wy, p.wz); if (w > 1e-4) { const a = Math.min(w, 26) * dt, sn = Math.sin(a / 2) / w; p.q = quatMul([p.wx * sn, p.wy * sn, p.wz * sn, Math.cos(a / 2)], p.q); const l = Math.hypot(...p.q); for (let i = 0; i < 4; i++) p.q[i] /= l; }
      // the rail or rock at the side of the road sends it back
      const lim = (p.d < 0 ? t.sample(t.limitL, p.s) : t.sample(t.limitR, p.s)) - 0.1, over = Math.abs(p.d) - lim; if (over > 0 && over < 2.5 && p.y - t.height(p.s, p.d) < 1.1) { const a = t.sample(t.heading, p.s), sg = Math.sign(p.d), nx = -Math.sin(a) * sg, nz = Math.cos(a) * sg, vn = p.vx * nx + p.vz * nz; if (vn > 0) { p.vx -= nx * vn * 1.35; p.vz -= nz * vn * 1.35; } p.x -= nx * over; p.z -= nz * over; }
      // corners against the road
      const g0 = over > 2.5 ? t.sample(t.y, p.s) - 40 : t.height(p.s, clamp(p.d, -lim, lim)), I = D.m * (D.h[0] ** 2 + D.h[1] ** 2 + D.h[2] ** 2) * 0.36, n: number[][] = []; let low = 0;
      for (let i = 0; i < 8; i++) { const c = turn(p.q, i & 1 ? D.h[0] : -D.h[0], i & 2 ? D.h[1] : -D.h[1], i & 4 ? D.h[2] : -D.h[2]), pen = g0 - (p.y + c[1]); if (pen > 0) { n.push(c); low = Math.max(low, pen); } }
      if (n.length) { p.y += low * 0.6; for (const c of n) { const vx = p.vx + p.wy * c[2] - p.wz * c[1], vy = p.vy + p.wz * c[0] - p.wx * c[2], vz = p.vz + p.wx * c[1] - p.wy * c[0]; if (vy >= 0) continue; const im = 1 / D.m + (c[0] * c[0] + c[2] * c[2]) / I, j = (-(1 + (vy < -0.6 ? D.e : 0)) * vy) / im / n.length, vt = Math.hypot(vx, vz), jt = Math.min(D.mu * j, vt / (1 / D.m + (c[1] * c[1]) / I + 0.02) / n.length), fx = vt > 1e-4 ? (-vx / vt) * jt : 0, fz = vt > 1e-4 ? (-vz / vt) * jt : 0; p.vx += fx / D.m; p.vy += j / D.m; p.vz += fz / D.m; p.wx += (c[1] * fz - c[2] * j) / I; p.wy += (c[2] * fx - c[0] * fz) / I; p.wz += (c[0] * j - c[1] * fx) / I; } const calm = Math.exp(-dt * 2.2); p.wx *= calm; p.wy *= calm; p.wz *= calm; }
      p.still = Math.hypot(p.vx, p.vy, p.vz) < 0.35 && Math.hypot(p.wx, p.wy, p.wz) < 0.8 ? p.still + dt : 0; if (p.still > 0.4 || p.y < t.sample(t.y, p.s) - 30) { p.state = 2; p.vx = p.vy = p.vz = p.wx = p.wy = p.wz = 0; this.moving.delete(p); const c = Math.floor(p.s / 10), l = this.cells.get(c) ?? this.cells.set(c, []).get(c)!; if (!l.includes(p)) l.push(p); }
    }
  }
}
void DS;
