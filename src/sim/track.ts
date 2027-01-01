// TRACK: turns a route's path notation into an exact, evenly sampled road.
//
// Path notation, one token per step, absolute headings (0 = east, toward the Deccan; +90 = south; -90 = north):
//   s120        straight for 120 m
//   h85/16      turn to heading 85 degrees on a 16 m radius (always the short way round)
// Roads climb west to east and headings stay inside +-95, so a path can never cross itself.
import { clamp, DEG, lerp, monotoneCurve, smoothstep, wrapAngle } from '../core/math';
import type { RouteDef } from '../data/routes';

export const DS = 2; // metres between samples

export interface TrackPoint { x: number; y: number; z: number; heading: number; kappa: number; grade: number; half: number }

export class Track {
  readonly n: number;
  readonly length: number;
  readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array;
  readonly heading: Float64Array; readonly kappa: Float64Array; readonly grade: Float64Array;
  readonly half: Float32Array;       // half the paved width
  readonly bridge: Float32Array;     // 0..1, 1 = the ground has fallen away below
  readonly limitL: Float32Array; readonly limitR: Float32Array; // lateral distance to barrier, rock or ditch
  readonly line: Float32Array;       // racing line, lateral offset (+ = right)
  readonly lineKappa: Float32Array;  // curvature along the racing line
  readonly leg: Int16Array;          // id of the switchback leg, used by the terrain
  readonly startS = 90;              // start line: room behind it for the grid
  readonly finishS: number;
  readonly sectors: number[];
  readonly crests: number[] = [];    // tops of the humps worth a jump
  readonly def: RouteDef;

  constructor(def: RouteDef) {
    this.def = def;
    // 1. curvature along the path
    const raw: number[] = [];
    let head = 0;
    let carry = 0;
    const push = (len: number, k: number) => {
      // keep the angle exact whatever the sampling: carry the remainder into the next sample
      const total = len + carry, cnt = Math.max(1, Math.round(total / DS));
      carry = total - cnt * DS;
      const kk = (k * len) / (cnt * DS);
      for (let i = 0; i < cnt; i++) raw.push(kk);
    };
    for (const tok of def.path.trim().split(/\s+/)) {
      if (tok[0] === 's') push(parseFloat(tok.slice(1)), 0);
      else {
        const [a, r] = tok.slice(1).split('/').map(Number);
        const d = (a - head) * DEG;
        push(Math.abs(d) * r, Math.sign(d) / r);
        head = a;
      }
    }
    const n = (this.n = raw.length + 1);
    this.length = (n - 1) * DS;
    // 2. two box filters make spiral entries, like a surveyed road, and keep every angle
    let k = Float64Array.from({ length: n }, (_, i) => raw[Math.min(i, raw.length - 1)]);
    for (const w of [2, 3]) {
      const o = new Float64Array(n);
      for (let i = 0; i < n; i++) { let s = 0; for (let j = -w; j <= w; j++) s += k[clamp(i + j, 0, n - 1)]; o[i] = s / (2 * w + 1); }
      k = o;
    }
    this.kappa = k;
    const F = () => new Float64Array(n), f = () => new Float32Array(n);
    this.x = F(); this.y = F(); this.z = F(); this.heading = F(); this.grade = F();
    this.half = f(); this.bridge = f(); this.limitL = f(); this.limitR = f(); this.line = f(); this.lineKappa = f();
    this.leg = new Int16Array(n);
    let h = 0, x = 0, z = 0;
    for (let i = 0; i < n; i++) {
      this.x[i] = x; this.z[i] = z; this.heading[i] = h;
      const hm = h + (k[i] * DS) / 2;
      x += Math.cos(hm) * DS; z += Math.sin(hm) * DS; h += k[i] * DS;
    }
    // 3. elevation: authored curve plus a little roll
    const el = monotoneCurve(def.elevation);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), s = i * DS;
      const roll = (def.roll ?? 0.5) * smoothstep(80, 200, s) * smoothstep(0, 200, this.length - s);
      this.y[i] = el(t) + roll * (Math.sin(s / 47) + 0.6 * Math.sin(s / 29 + 1.3));
    }
    for (const w of [4, 4]) {
      const o = new Float64Array(n);
      for (let i = 0; i < n; i++) { let s = 0; for (let j = -w; j <= w; j++) s += this.y[clamp(i + j, 0, n - 1)]; o[i] = s / (2 * w + 1); }
      this.y.set(o);
    }
    // crests: short humps on the quicker straights, sharp enough to fly over
    const clear = (c: number, w: number) => { for (let j = -w; j <= w; j++) if (Math.abs(k[clamp(c + j, 0, n - 1)]) > 0.004) return false; const at = (c * DS) / this.length; return at > 0.07 && at < 0.93 && !(def.bridges ?? []).some(([b, len]) => Math.abs(at - b) * this.length < len / 2 + 50); };
    const spots: { i: number; w: number }[] = []; for (let i = 30; i < n - 60; i++) if (clear(i, 15)) { let w = 15; while (w < 60 && clear(i, w + 1)) w++; spots.push({ i, w }); } spots.sort((a, b) => b.w - a.w);
    for (const q of spots) { if (this.crests.length >= (def.crests ?? 0)) break; if (this.crests.some((c) => Math.abs(c - q.i * DS) < this.length * 0.12)) continue; const hgt = 0.86, len = 34; this.crests.push(q.i * DS); for (let j = -9; j <= 9; j++) { const u = (j * DS) / len; if (Math.abs(u) < 0.5) this.y[q.i + j] += hgt * 0.5 * (1 + Math.cos(u * 2 * Math.PI)); } }
    for (let i = 0; i < n; i++) this.grade[i] = (this.y[Math.min(n - 1, i + 1)] - this.y[Math.max(0, i - 1)]) / ((Math.min(n - 1, i + 1) - Math.max(0, i - 1)) * DS);
    // 4. width: wider in tight bends and in named drift zones
    for (let i = 0; i < n; i++) {
      let w = def.width / 2 + 1.5 * smoothstep(0.018, 0.05, Math.abs(k[i]));
      for (const q of def.wide ?? []) { const s = i * DS, a = q[0] * this.length, b = q[1] * this.length; w += q[2] * smoothstep(a - 40, a, s) * (1 - smoothstep(b, b + 40, s)); }
      this.half[i] = w;
    }
    for (let p = 0; p < 2; p++) { const o = Float32Array.from(this.half); for (let i = 0; i < n; i++) { let s = 0; for (let j = -5; j <= 5; j++) s += o[clamp(i + j, 0, n - 1)]; this.half[i] = s / 11; } }
    for (const [at, len] of def.bridges ?? []) for (let i = 0; i < n; i++) { const s = i * DS, c = at * this.length; this.bridge[i] = Math.max(this.bridge[i], 1 - smoothstep(len / 2 - 14, len / 2 + 8, Math.abs(s - c))); }
    for (let i = 0; i < n; i++) { this.limitL[i] = this.limitR[i] = this.half[i] + 1.6; }
    // 5. switchback legs: a new one whenever the road swings through due east
    let id = 0, last = 0;
    for (let i = 0; i < n; i++) { const sgn = Math.sign(this.heading[i]); if (sgn && last && sgn !== last) id++; if (sgn) last = sgn; this.leg[i] = id; }
    this.finishS = this.length - 110;
    const run = this.finishS - this.startS;
    this.sectors = [this.startS + run / 3, this.startS + (run * 2) / 3, this.finishS];
    this.solveLine();
  }

  /** Racing line: a rubber band pulled tight between the road edges. */
  private solveLine() {
    const { n } = this, o = new Float64Array(n), nx = new Float64Array(n), nz = new Float64Array(n);
    for (let i = 0; i < n; i++) { nx[i] = -Math.sin(this.heading[i]); nz[i] = Math.cos(this.heading[i]); }
    const G = 4; // spacing of the band's knots in samples: coarse first so it converges quickly
    for (const g of [G * 2, G, 2]) {
      for (let it = 0; it < 260; it++) for (let i = g; i < n - g; i++) {
        const a = i - g, b = i + g, mx = (this.x[a] + nx[a] * o[a] + this.x[b] + nx[b] * o[b]) / 2, mz = (this.z[a] + nz[a] * o[a] + this.z[b] + nz[b] * o[b]) / 2;
        const t = (mx - this.x[i]) * nx[i] + (mz - this.z[i]) * nz[i], w = this.half[i] - 1.35;
        o[i] += (clamp(t, -w, w) - o[i]) * 0.9;
      }
    }
    for (let p = 0; p < 3; p++) for (let i = 2; i < n - 2; i++) o[i] = (o[i - 2] + o[i - 1] + o[i] + o[i + 1] + o[i + 2]) / 5;
    const X = (i: number) => this.x[i] + nx[i] * o[i], Z = (i: number) => this.z[i] + nz[i] * o[i], g = 4;
    for (let i = 0; i < n; i++) {
      this.line[i] = o[i];
      const a = clamp(i - g, 0, n - 1), b = clamp(i + g, 0, n - 1); if (a === i || b === i) continue;
      const h1 = Math.atan2(Z(i) - Z(a), X(i) - X(a)), h2 = Math.atan2(Z(b) - Z(i), X(b) - X(i));
      this.lineKappa[i] = wrapAngle(h2 - h1) / (Math.hypot(X(b) - X(a), Z(b) - Z(a)) / 2);
    }
  }

  idx(s: number) { return clamp(s / DS, 0, this.n - 1.001); }
  sample(arr: ArrayLike<number>, s: number) { const f = this.idx(s), i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); }

  at(s: number, out: TrackPoint = {} as TrackPoint): TrackPoint {
    const f = this.idx(s), i = Math.floor(f), t = f - i;
    out.x = lerp(this.x[i], this.x[i + 1], t); out.y = lerp(this.y[i], this.y[i + 1], t); out.z = lerp(this.z[i], this.z[i + 1], t);
    out.heading = lerp(this.heading[i], this.heading[i + 1], t); out.kappa = lerp(this.kappa[i], this.kappa[i + 1], t);
    out.grade = lerp(this.grade[i], this.grade[i + 1], t); out.half = lerp(this.half[i], this.half[i + 1], t);
    return out;
  }

  /** World position for a place on the road: s metres along, d metres to the right. */
  place(s: number, d: number) {
    const p = this.at(s);
    return { x: p.x - Math.sin(p.heading) * d, y: p.y + this.crossfall(s, d), z: p.z + Math.cos(p.heading) * d, heading: p.heading };
  }

  /** Banking: bends lean inwards, up to 4 %. */
  bank(s: number) { return clamp(this.sample(this.kappa, s) * 1.6, -0.04, 0.04); }
  crossfall(s: number, d: number) { return -d * this.bank(s); }

  /** Height of the road surface, smooth between samples so the springs never feel the joints. */
  height(s: number, d: number) { const f = this.idx(s), i = Math.floor(f), t = f - i, a = this.y[Math.max(0, i - 1)], b = this.y[i], c = this.y[i + 1], e = this.y[Math.min(this.n - 1, i + 2)]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a))) + this.crossfall(s, d); }

  /** Nearest place on the road, searched around a hint so a car on one leg never jumps to the next. */
  project(x: number, z: number, hint: number, range = 14): { s: number; d: number } {
    let best = 1e9, bi = 0; const c = Math.round(hint / DS);
    for (let i = Math.max(0, c - range); i <= Math.min(this.n - 1, c + range); i++) { const q = (x - this.x[i]) ** 2 + (z - this.z[i]) ** 2; if (q < best) { best = q; bi = i; } }
    const h = this.heading[bi], dx = x - this.x[bi], dz = z - this.z[bi];
    const along = dx * Math.cos(h) + dz * Math.sin(h), side = -dx * Math.sin(h) + dz * Math.cos(h);
    const k = this.kappa[bi];
    const s = clamp(bi * DS + clamp(along / Math.max(0.3, 1 - side * k), -DS, DS), 0, this.length);
    return { s, d: side - (k * along * along) / 2 };
  }
}
