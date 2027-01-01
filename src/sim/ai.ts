// RIVALS: they drive in road coordinates (metres along, metres across), plan their speed from the racing line,
// pick lanes to overtake, steer round cones, feel the grade and sometimes get it wrong.
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { carById, type CarSpec } from '../data/cars';
import type { Difficulty, Rival } from '../data/race';
import { DS, Track } from './track';
import { G } from './vehicle';

/** Highest sensible speed at every sample, working backwards from each bend so braking is included. */
export function speedPlan(t: Track, kappa: ArrayLike<number>, mu: number, top: number, decel: number) {
  const v = new Float32Array(t.n);
  for (let i = 0; i < t.n; i++) { let k = 0; for (let q = -2; q <= 2; q++) k = Math.max(k, Math.abs(kappa[clamp(i + q, 0, t.n - 1)])); v[i] = Math.min(top, Math.sqrt((mu * G) / Math.max(k, 1e-4)) * (1 + 0.09 * smoothstep(1 / 45, 1 / 18, k))); }
  for (let i = t.n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * Math.max(2, decel + G * t.grade[i] * 0.7) * DS));
  return v;
}

export interface Obstacle { s: number; d: number }
export interface Other { s: number; d: number; v: number }

export class AiCar {
  s: number; d: number; v = 0; lat = 0;
  slide = 0;              // visible drift angle
  spin = 0;               // leftover rotation after a hit
  braking = false; throttle = 0; wobble = 0;
  finished = Infinity; slideT = 0; air = 0; rise = 0; ground = -1e9;
  readonly spec: CarSpec;
  private plan: Float32Array; private lane: number; private react: number; private phase: number; private nextSlip: number;
  private pass: { d: number; t: number } | null = null;

  constructor(readonly rival: Rival, readonly t: Track, readonly dif: Difficulty, s: number, d: number, private rand: () => number) {
    this.s = s; this.d = d; this.spec = carById(rival.car);
    const pace = dif.skill * (this.spec.cls === 'exotic' ? 0.965 : 1) * (1 + 0.022 * rival.nerve + 0.012 * (rand() - 0.5));
    this.plan = speedPlan(t, t.lineKappa, this.spec.grip * 1.0 * t.def.grip * lerp(1, 0.77, t.def.mood.wet) * pace * pace, this.spec.topSpeed * lerp(0.9, 1, dif.exit), 7.6 * t.def.grip * lerp(0.75, 1, dif.skill));
    this.lane = (rand() - 0.5) * 2.4 * (1 - dif.precision); this.react = 0.12 + 0.4 * rand() * (1.3 - dif.skill); this.phase = rand() * 9; this.nextSlip = 8 + rand() * 40;
  }

  update(dt: number, time: number, playerS: number, others: Other[], cones: Obstacle[]) {
    const t = this.t, D = this.dif, half = t.sample(t.half, this.s);
    if (time < this.react) return;
    const gap = this.s - playerS;
    const band = gap < 0 ? 1 + D.bandUp * smoothstep(25, 170, -gap) : 1 - D.bandDown * smoothstep(30, 200, gap);

    // where I would like to be
    const look = 6 + this.v * 0.55;
    let want = lerp(0, t.sample(t.line, this.s + look), lerp(0.55, 1, D.precision)) + this.lane + Math.sin(time * 0.5 + this.phase) * 0.35 * (1 - D.precision);
    let vmax = Math.min(t.sample(this.plan, this.s + this.v * 0.05), t.sample(this.plan, this.s + this.v * 0.22 + 2)) * band;

    // traffic: find the slowest car close ahead, then the emptier side
    let block: Other | null = null, bg = 1e9;
    for (const o of others) { const g = o.s - this.s; if (g > 0.5 && g < 7 + this.v * 0.75 && Math.abs(o.d - this.d) < 2.3 && g < bg) { bg = g; block = o; } }
    if (this.pass) { this.pass.t -= dt; if (this.pass.t <= 0) this.pass = null; }
    if (block && !this.pass && this.v > block.v - 0.5) {
      const roomL = block.d - 2.5 > -half + 1, roomR = block.d + 2.5 < half - 1, k = t.sample(t.kappa, this.s + 25);
      const free = (x: number) => !others.some((o) => o !== block && Math.abs(o.s - this.s) < 9 && Math.abs(o.d - x) < 1.9);
      const left = roomL && free(block.d - 2.6), right = roomR && free(block.d + 2.6);
      const side = left && right ? (Math.abs(k) > 0.008 ? Math.sign(k) : Math.sign(this.d - block.d) || 1) : left ? -1 : right ? 1 : 0;
      if (side) this.pass = { d: clamp(block.d + side * 2.7, -half + 1, half - 1), t: 1.6 }; else vmax = Math.min(vmax, block.v + (bg - 6) * 0.7);
    }
    if (this.pass) { want = this.pass.d; if (block && bg < 5.2) vmax = Math.min(vmax, block.v + 1); }
    for (const c of cones) { const g = c.s - this.s; if (g > -2 && g < 12 + this.v * 1.1) { const side = c.d > 0 ? -1 : 1, clear = c.d + side * 2.1; if (side < 0 ? want > clear : want < clear) want = clear; } }
    for (const o of others) if (Math.abs(o.s - this.s) < 4.8 && Math.abs(o.d - this.d) < 2.3 && o.s !== this.s) want += Math.sign(this.d - o.d || 1) * (2.3 - Math.abs(o.d - this.d)) * 1.2;
    want = clamp(want, -half + 1, half - 1);

    // a mistake now and then, only where there is a bend to make it in
    const kHere = t.sample(t.lineKappa, this.s), use = clamp((this.v * this.v * Math.abs(kHere)) / (this.spec.grip * t.def.grip * G));
    this.nextSlip -= dt * (D.mistakes / 1) * (use > 0.55 ? 2 : 0.2);
    if (this.nextSlip < 0 && use > 0.55) { this.slideT = D.recovery; this.nextSlip = 20 + this.rand() * 50; }
    if (this.slideT > 0) { this.slideT -= dt; vmax *= 0.72; want = clamp(want - Math.sign(kHere) * 1.8, -half + 0.8, half - 0.8); }

    // speed: engine, air, grade
    const p = this.spec, pull = Math.min((p.power * 1000 * 0.86 * lerp(0.72, 1, D.exit)) / Math.max(8, this.v), p.mass * p.grip * t.def.grip * G * lerp(0.42, 0.72, D.exit) * (p.drive === 1 ? 0.88 : 1)) / p.mass;
    const drag = (0.42 * this.v * this.v) / p.mass + 0.13 + G * 0.8 * t.sample(t.grade, this.s);
    if (this.v > vmax) { this.braking = this.v > vmax + 0.8; this.throttle = 0; this.v = Math.max(vmax, this.v - (this.braking ? 9 * t.def.grip : 2.5) * dt); }
    else { this.braking = false; this.throttle = clamp((vmax - this.v) / 2 + 0.3); this.v += (pull * this.throttle - drag) * dt; }
    this.v = Math.max(0, this.v);

    // sideways: a soft spring, limited by speed so nobody slides across the road standing still
    const latWant = clamp((want - this.d) * 1.5, -0.16 * this.v, 0.16 * this.v);
    this.lat += (latWant - this.lat) * damp(dt, 0.22);
    this.d = clamp(this.d + this.lat * dt, -half - 0.4, half + 0.4);
    this.s += (this.v * dt) / Math.max(0.5, 1 - this.d * t.sample(t.kappa, this.s));
    this.spin *= Math.exp(-dt * 2.2);

    // the look of it: tail out where the tyres work hard
    const style = lerp(0.1, 0.34, clamp(this.spec.drive)) * smoothstep(0.5, 1, use) * smoothstep(7, 13, this.v) + (this.slideT > 0 ? 0.45 * Math.sin(Math.min(1, this.slideT / D.recovery) * Math.PI) : 0);
    this.slide += (Math.sign(kHere) * style - this.slide) * damp(dt, 0.2);
  }
  get heading() { const t = this.t; return t.sample(t.heading, this.s) + Math.atan2(this.lat, Math.max(4, this.v)) + this.slide + this.spin; }
}
