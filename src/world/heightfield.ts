// HEIGHTFIELD: one function for the whole mountain, height(x, z).
// The natural slope comes first; the road is then cut into it and banked out of it, as real ghat roads are,
// so rock cuttings on one side and drops on the other appear by themselves. No three.js here.
import { clamp, fbm, lerp, ridged, smoothstep } from '../core/math';
import { DS, Track } from '../sim/track';

const CELL = 32;
const CUT = 1.75, DROP = 1.15; // steepness of rock cuttings and of the banks below the road

export interface Near { dist: number; s: number; d: number }

export class Heightfield {
  readonly flat = 3.3;                                  // level ground beyond the tarmac
  private hash = new Map<number, number[]>();
  private bins: { e: Float32Array; z: Float32Array; lo: Float32Array; hi: Float32Array; x0: number; n: number };
  private bumps: { x: number; z: number; r: number; h: number }[] = [];
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly lake: { x: number; z: number; r: number; y: number } | null = null;
  readonly topY: number; fort: { x: number; z: number } | null = null;

  constructor(readonly track: Track) {
    const t = track, def = t.def;
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (let i = 0; i < t.n; i++) {
      a = Math.min(a, t.x[i]); b = Math.max(b, t.x[i]); c = Math.min(c, t.z[i]); d = Math.max(d, t.z[i]);
      const k = this.key(Math.floor(t.x[i] / CELL), Math.floor(t.z[i] / CELL)); const l = this.hash.get(k); l ? l.push(i) : this.hash.set(k, [i]);
    }
    this.minX = a; this.maxX = b; this.minZ = c; this.maxZ = d; this.topY = t.y[t.n - 1];
    // mean height, centre line and north-south spread of the road for every 10 m going east
    const x0 = a - 400, n = Math.ceil((b + 400 - x0) / 10) + 1, E = new Float32Array(n), Z = new Float32Array(n), C = new Float32Array(n), lo = new Float32Array(n).fill(1e9), hi = new Float32Array(n).fill(-1e9);
    for (let i = 0; i < t.n; i++) { const j = Math.round((t.x[i] - x0) / 10); E[j] += t.y[i]; Z[j] += t.z[i]; C[j]++; lo[j] = Math.min(lo[j], t.z[i]); hi[j] = Math.max(hi[j], t.z[i]); }
    for (let j = 0; j < n; j++) if (C[j]) { E[j] /= C[j]; Z[j] = (lo[j] + hi[j]) / 2; }
    const fill = (arr: Float32Array) => { let p = -1; for (let j = 0; j < n; j++) if (C[j]) { if (p < 0) arr.fill(arr[j], 0, j); else for (let q = p + 1; q < j; q++) arr[q] = lerp(arr[p], arr[j], (q - p) / (j - p)); p = j; } arr.fill(arr[p], p + 1); };
    fill(E); fill(Z); fill(lo); fill(hi);
    const blur = (arr: Float32Array, w: number, passes = 2) => { for (let k = 0; k < passes; k++) { const o = arr.slice(); for (let j = 0; j < n; j++) { let s = 0; for (let q = -w; q <= w; q++) s += o[clamp(j + q, 0, n - 1)]; arr[j] = s / (2 * w + 1); } } };
    blur(E, 2); blur(Z, 5); blur(lo, 5); blur(hi, 5);
    this.bins = { e: E, z: Z, lo, hi, x0, n };
    // cliffs for the waterfalls and the fort, a basin for the lake
    for (const m of def.landmarks) {
      const s = m.at * t.length, side = m.side ?? 1;
      if (m.kind === 'waterfall') { const r = 50 + 14 * (m.size ?? 1), p = t.place(s, side * (r * 0.9 + 12)); this.bumps.push({ x: p.x, z: p.z, r, h: 20 + 20 * (m.size ?? 1) }); }
      if (m.kind === 'fort') { const p = t.place(s, side * 210); this.fort = p; this.bumps.push({ x: p.x, z: p.z, r: 170, h: 105 }); }
      if (m.kind === 'lake') { const p = t.place(s, side * 190); this.lake = { x: p.x, z: p.z, r: 165, y: t.sample(t.y, s) - 9 }; }
    }
  }

  private key(i: number, j: number) { return (i + 4096) * 8192 + (j + 4096); }
  private bin(arr: Float32Array, x: number) { const f = clamp((x - this.bins.x0) / 10, 0, this.bins.n - 1.001), i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); }

  /** The mountain before anyone built a road. */
  natural(x: number, z: number): number {
    const d = this.track.def, sd = d.seed, E = this.bin(this.bins.e, x), lo = this.bin(this.bins.lo, x), hi = this.bin(this.bins.hi, x), zc = this.bin(this.bins.z, x);
    const u = (z - zc) * d.mountain;                               // + toward the mountain, - toward the valley
    const spread = (hi - lo) / 2, out = Math.max(0, Math.abs(u) - spread * 0.85);
    const climb = smoothstep(this.minX + 120, this.minX + 520, x), top = smoothstep(this.maxX - 460, this.maxX - 120, x);
    const up = lerp(190, 26, top) * climb + 8, down = lerp(E * 0.82 + 4, E * 0.72, top) * climb;
    let h = E + clamp(u, -spread, spread) * 0.07 * climb;
    const gentle = smoothstep(0, 26 + 70 * (1 - d.tilt), out);
    if (u > 0) h += up * (1 - Math.exp((-out * d.tilt * 1.25) / up)) * gentle;
    else h -= down * (1 - Math.exp((-out * d.tilt * 1.1) / Math.max(20, down))) * gentle;
    const wild = smoothstep(4, 150, out) * climb;
    h += (ridged(x / 330 + 5, z / 330, 4, sd) - 0.42) * d.relief * 2.1 * wild * lerp(1, 0.25, top * (u > 0 ? 1 : 0));
    h += fbm(x / 62, z / 62, 3, sd + 3) * (3 + 11 * wild);
    for (const b of this.bumps) { const q = Math.hypot(x - b.x, z - b.z) / b.r; if (q < 1.3) { const e = q + 0.1 * fbm(x / 17, z / 17, 3, sd + 33); h += b.h * (b.h > 100 ? 1 - smoothstep(0.5, 1, e) : 1 - smoothstep(0.7, 0.96, e)); } }
    // trap country: old lava flows weather into steps
    if (d.mesa > 0) { const st = 30, f = h / st + fbm(x / 190, z / 190, 2, sd + 9) * 0.35, i = Math.floor(f), r = f - i; h = lerp(h, h + (i + smoothstep(0.56, 0.98, r) - f) * st, d.mesa * smoothstep(10, 120, out) * climb); }
    // smaller steps and buttresses on open rock faces
    { const w = smoothstep(7, 30, out) * climb, st = d.rock === 'laterite' ? 5 : 8.5, k = d.rock === 'laterite' ? 0.3 : 0.72, n = fbm(x / 34, z / 34, 3, sd + 13), f = h / st + n * 0.9, i = Math.floor(f); if (w > 0) h += w * (((i + smoothstep(0.45, 0.97, f - i) - n * 0.9) * st - h) * k + (ridged(x / 19, z / 19, 3, sd + 14) - 0.42) * 4.5 * k); }
    if (this.lake) { const q = Math.hypot(x - this.lake.x, (z - this.lake.z) * 0.8) + fbm(x / 70, z / 70, 3, sd + 21) * 38; h = lerp(this.lake.y - 7, h, smoothstep(this.lake.r * 0.8, this.lake.r * 1.25, q)); }
    // the coast: land slides under the sea west of the start
    const coast = smoothstep(this.minX - 190 + fbm(z / 130, 3, 3, sd) * 70, this.minX + 40, x);
    return lerp(-16, Math.max(h, 2.5), coast);
  }

  /** Nearest point of each switchback leg within reach. */
  private legs: { leg: number; i: number; q: number }[] = [];
  private gather(x: number, z: number, R: number) {
    const t = this.track, L = this.legs; L.length = 0;
    const i0 = Math.floor((x - R) / CELL), i1 = Math.floor((x + R) / CELL), j0 = Math.floor((z - R) / CELL), j1 = Math.floor((z + R) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.hash.get(this.key(i, j)); if (!l) continue;
      for (const k of l) { const q = (x - t.x[k]) ** 2 + (z - t.z[k]) ** 2, g = t.leg[k]; let e = null as null | { leg: number; i: number; q: number }; for (const o of L) if (o.leg === g) { e = o; break; } if (!e) L.push({ leg: g, i: k, q }); else if (q < e.q) { e.q = q; e.i = k; } }
    }
    return L;
  }

  /** Distance to the road and where along it, or null when farther than R. */
  near(x: number, z: number, R = 130): Near | null {
    const L = this.gather(x, z, R); let b = null as null | { i: number; q: number }; for (const e of L) if (!b || e.q < b.q) b = e;
    if (!b || b.q > R * R) return null;
    const t = this.track, h = t.heading[b.i]; return { dist: Math.sqrt(b.q), s: b.i * DS, d: -(x - t.x[b.i]) * Math.sin(h) + (z - t.z[b.i]) * Math.cos(h) };
  }

  /** Rock does not break in a smooth ramp: risers and narrow benches, each running a little up and down. */
  private ledges(h: number, x: number, z: number) {
    const k = this.track.def.rock === 'laterite' ? 0.5 : 0.9, st = this.track.def.rock === 'laterite' ? 4.2 : 6, w = fbm(x / 26, z / 26, 3, this.track.def.seed + 50), f = h / st + w * 0.8 + 4, i = Math.floor(f), r = f - i, g = (i + smoothstep(0.42, 0.98, r) - w * 0.8 - 4) * st;
    const but = (ridged(x / 13, z / 13, 2, this.track.def.seed + 51) - 0.45) * 3.4 * smoothstep(2, 9, h); // buttresses and gullies
    return Math.max(h * 0.3, lerp(h, g, k * smoothstep(1, 5, h)) + but * k);
  }

  /** Final ground height. */
  height(x: number, z: number): number {
    const N = this.natural(x, z), t = this.track, R = 120;
    if (x < this.minX - R || x > this.maxX + R || z < this.minZ - R || z > this.maxZ + R) return N;
    const L = this.gather(x, z, R); if (!L.length) return N;
    let lo = -1e9, hi = 1e9, flatH = 0, flatW = 0;
    const rough = fbm(x / 9, z / 9, 3, t.def.seed + 40);
    for (const e of L) {
      const i = e.i, hd = t.heading[i], dx = x - t.x[i], dz = z - t.z[i], along = dx * Math.cos(hd) + dz * Math.sin(hd), dist = Math.sqrt(e.q);
      const y = t.y[i] + clamp(along, -DS, DS) * t.grade[i], b = t.bridge[i], half = t.half[i], d0 = half + this.flat, over = dist - d0;
      if (b > 0.01) { hi = Math.min(hi, y - b * 20 + Math.max(0, over) * lerp(CUT, 0.9, b)); if (b < 0.6) lo = Math.max(lo, y - b * 34 - Math.max(0, over) * DROP); continue; }
      if (over <= 0) { const w = 1 / (0.05 + dist * dist); flatH += (y - 0.45 * (1 - smoothstep(half + 1.4, half + 2.9, dist))) * w; flatW += w; }
      else { const o = over * (1 + 0.28 * rough); hi = Math.min(hi, y + this.ledges(o * CUT + 0.02 * o * o, x, z)); lo = Math.max(lo, y - o * DROP - 0.012 * o * o); }
    }
    if (flatW) return flatH / flatW;
    if (lo > hi) return (lo + hi) / 2;
    return clamp(N, lo, hi);
  }

  /** Fills in where barriers stand, and how the road edge looks. */
  edges() {
    const t = this.track, out = { left: new Uint8Array(t.n), right: new Uint8Array(t.n) }; // 0 rock side, 1 drop
    for (const side of [-1, 1] as const) {
      const drop = new Float32Array(t.n);
      for (let i = 0; i < t.n; i++) { const d = side * (t.half[i] + this.flat + 7), h = t.heading[i]; const y = this.height(t.x[i] - Math.sin(h) * d, t.z[i] + Math.cos(h) * d); drop[i] = t.bridge[i] > 0.05 ? 20 : t.y[i] - y; }
      const arr = side < 0 ? out.left : out.right, lim = side < 0 ? t.limitL : t.limitR;
      for (let i = 0; i < t.n; i++) { let m = -9; for (let q = -5; q <= 5; q++) m = Math.max(m, drop[clamp(i + q, 0, t.n - 1)]); arr[i] = m > 1.6 ? 1 : 0; lim[i] = t.half[i] + (arr[i] ? 1.05 : 1.9); }
      for (let p = 0; p < 2; p++) { const o = lim.slice(); for (let i = 0; i < t.n; i++) { let s = 0; for (let q = -3; q <= 3; q++) s += o[clamp(i + q, 0, t.n - 1)]; lim[i] = s / 7; } }
    }
    return out;
  }
}
