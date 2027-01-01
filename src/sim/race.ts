// RACE: one hill climb from grid to summit. Owns every car, the rules and the clock. No rendering in here,
// it only reports what happened through `events`, so it can be run headless in tests.
import { clamp, lerp, rng, wrapAngle } from '../core/math';
import { carById, type CarSpec, type Tune } from '../data/cars';
import { difficultyById, RIVALS, type DifficultyId } from '../data/race';
import { routeById, type RouteDef } from '../data/routes';
import { Heightfield } from '../world/heightfield';
import { AiCar, speedPlan, type Obstacle } from './ai';
import { DriftScore } from './drift';
import { Surface, type Feel } from './surface';
import { DS, Track } from './track';
import { Vehicle, type Controls } from './vehicle';

export interface RaceSetup { route: string; difficulty: DifficultyId; grid: number; car: string; tune: Tune; assist: boolean; cones: boolean; seed?: number }
export interface Cone { s: number; d: number; x: number; y: number; z: number; hit: boolean; vx: number; vy: number; vz: number; rot: number }
export interface Pose { x: number; y: number; z: number; heading: number; slopeF: number; slopeR: number }
export type RaceEvent =
  | { type: 'count'; n: number } | { type: 'go' } | { type: 'sector'; i: number; time: number } | { type: 'finish'; time: number; place: number }
  | { type: 'bank'; points: number; clean: boolean } | { type: 'lost'; points: number } | { type: 'link' } | { type: 'level'; mult: number }
  | { type: 'wall'; force: number; side: number } | { type: 'bump'; force: number } | { type: 'cone' } | { type: 'reset' } | { type: 'place'; place: number; up: boolean }
  | { type: 'boostReady' } | { type: 'rivalFinish'; name: string };
export interface Standing { name: string; short: string; car: CarSpec; player: boolean; time: number; estimated: boolean; number: number }

export const STEP = 1 / 120;

export class Race {
  readonly route: RouteDef; readonly track: Track; readonly field: Heightfield; readonly surface: Surface;
  readonly edges: { left: Uint8Array; right: Uint8Array };
  readonly player: Vehicle; readonly rivals: AiCar[] = []; readonly cones: Cone[] = []; readonly drift = new DriftScore();
  readonly events: RaceEvent[] = [];
  phase: 'grid' | 'race' | 'done' = 'grid';
  clock = -4; time = 0; ps: number; pd: number; place = 1; feel: Feel = { grip: 1, wet: 0, kind: 'tarmac' };
  splits: number[] = []; finishTime = Infinity; standings: Standing[] = [];
  wallContact = 0; private tapT = 0; private lastCount = 9; private acc = 0; private bot: Float32Array; private boostWas = false; private rel = 0;
  topSpeed = 0; walls = 0;

  constructor(readonly setup: RaceSetup) {
    this.route = routeById(setup.route); this.track = new Track(this.route); this.field = new Heightfield(this.track); this.edges = this.field.edges(); this.surface = new Surface(this.track);
    const t = this.track, rand = rng(setup.seed ?? (Math.random() * 1e9) | 0), dif = difficultyById(setup.difficulty), n = clamp(Math.round(setup.grid), 1, 10);
    const slot = (i: number) => ({ s: t.startS - 4 - i * 6.2, d: (i % 2 ? 1 : -1) * 2.1 });
    const names = RIVALS.slice(); while (names.length > n - 1) names.splice((rand() * names.length) | 0, 1);
    names.sort((a, b) => b.nerve - a.nerve + (rand() - 0.5) * 0.9);
    const exotic = carById(setup.car).cls === 'exotic'; names.forEach((r0, i) => { const r = exotic ? { ...r0, car: r0.exotic } : r0, p = slot(i); this.rivals.push(new AiCar(r, t, dif, p.s, p.d, rand)); });
    const p = slot(n - 1); this.ps = p.s; this.pd = p.d; this.place = n;
    const spec = carById(setup.car); this.player = new Vehicle(spec, setup.tune, setup.assist);
    const w = t.place(p.s, p.d); this.player.reset(w.x, w.z, w.heading);
    if (setup.cones) for (let s = t.startS + 260; s < t.finishS - 120; s += 260 + rand() * 240) {
      if (Math.abs(t.sample(t.kappa, s)) > 0.012 || t.sample(t.bridge, s) > 0) continue;
      const side = rand() < 0.5 ? -1 : 1, cnt = 4 + ((rand() * 3) | 0);
      for (let k = 0; k < cnt; k++) { const ss = s + k * 3.4, half = t.sample(t.half, ss), d = side * (half - 0.4 - Math.min(k, cnt - 1 - k, 2) * 0.95), q = t.place(ss, d); this.cones.push({ s: ss, d, x: q.x, y: q.y, z: q.z, hit: false, vx: 0, vy: 0, vz: 0, rot: 0 }); }
    }
    this.bot = speedPlan(t, t.lineKappa, spec.grip * t.def.grip * lerp(1, 0.82, t.def.mood.wet) * 0.8, spec.topSpeed, 6.5 * t.def.grip);
  }

  get total() { return this.rivals.length + 1; }
  get progress() { const t = this.track; return clamp((this.ps - t.startS) / (t.finishS - t.startS)); }

  /** Advance by real time. alpha = how far we are between two fixed steps. */
  advance(dt: number, c: Controls) { this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= STEP) { this.acc -= STEP; this.step(c); } }

  step(c: Controls) {
    const dt = STEP, t = this.track, p = this.player;
    this.clock += dt;
    if (this.phase === 'grid') {
      const n = Math.ceil(-this.clock); if (n !== this.lastCount && n <= 3 && n > 0) { this.events.push({ type: 'count', n }); } this.lastCount = n;
      p.load = c.throttle; p.rpm += (lerp(p.spec.idle, p.spec.electric ? 0 : p.spec.redline * 0.8, c.throttle) - p.rpm) * 0.05;
      if (this.clock >= 0) { this.phase = 'race'; this.events.push({ type: 'go' }); }
      return;
    }
    if (this.phase === 'race') this.time += dt;
    if (this.phase === 'done') c = { steer: this.autopilot().steer, throttle: 0, brake: this.ps > t.finishS + 15 ? 0.6 : 0, handbrake: 0, boost: false };

    // boost
    const boosting = c.boost && this.drift.boost > 0.01 && c.throttle > 0.1 && p.vx > 2;
    if (boosting) this.drift.boost = Math.max(0, this.drift.boost - dt * 0.3);
    const ready = this.drift.boost > 0.98; if (ready && !this.boostWas) this.events.push({ type: 'boostReady' }); this.boostWas = ready;

    // the road under the car
    this.feel = this.surface.feel(this.ps, this.pd); if (this.feel.kind === 'gravel' && p.spec.offroad) this.feel.grip *= p.spec.offroad / 0.7;
    const i = clamp(Math.round(this.ps / DS), 2, t.n - 3), road = t.sample(t.heading, this.ps), grade = t.sample(t.grade, this.ps), bank = t.bank(this.ps);
    this.rel = wrapAngle(p.heading - road);
    const crest = clamp(1 + (p.speed ** 2 * (t.grade[i + 2] - t.grade[i - 2])) / (4 * DS * 9.81), 0.72, 1.25); // light over a crest, heavy in a dip
    p.step(dt, { ...c, boost: boosting }, { grip: this.feel.grip * crest, grade: grade * Math.cos(this.rel) - bank * Math.sin(this.rel), cross: (-grade * Math.sin(this.rel) - bank * Math.cos(this.rel)) * 0.6, rough: this.feel.kind === 'gravel' ? 1 : 0 });
    const q = t.project(p.x, p.z, this.ps); this.ps = q.s; this.pd = q.d;
    this.topSpeed = Math.max(this.topSpeed, p.speed);
    this.walls_(dt);

    // rivals
    const list = [{ s: this.ps, d: this.pd, v: p.vx }, ...this.rivals.map((r) => ({ s: r.s, d: r.d, v: r.v }))];
    const cones: Obstacle[] = this.cones.filter((k) => !k.hit);
    this.rivals.forEach((r, k) => {
      if (r.finished < Infinity && r.s > t.finishS + 30 + k * 7) { r.v = Math.max(0, r.v - 7 * dt); r.s += r.v * dt; r.slide *= 0.98; return; }
      r.update(dt, this.time || this.clock, this.ps, list.filter((_, j) => j !== k + 1), cones);
      if (r.finished === Infinity && r.s >= t.finishS) { r.finished = this.time; this.events.push({ type: 'rivalFinish', name: r.rival.name }); }
      r.s = Math.min(r.s, t.length - 6);
    });
    this.contacts(dt);

    // cones
    for (const k of this.cones) {
      if (!k.hit) { if (Math.abs(k.s - this.ps) < 6 && Math.hypot(k.x - p.x, k.z - p.z) < 1.35) { k.hit = true; const C = Math.cos(p.heading), S = Math.sin(p.heading); k.vx = (C * p.vx - S * p.vy) * 0.9 + (k.x - p.x) * 2; k.vz = (S * p.vx + C * p.vy) * 0.9 + (k.z - p.z) * 2; k.vy = 2.5 + p.speed * 0.13; p.vx *= 0.985; this.events.push({ type: 'cone' }); const l = this.drift.tap(false).lost; if (l) this.events.push({ type: 'lost', points: l }); } }
      else if (k.vx || k.vz) { k.vy -= 9.8 * dt; k.x += k.vx * dt; k.y += k.vy * dt; k.z += k.vz * dt; k.rot += dt * 9; const g = t.sample(t.y, k.s); if (k.y < g && k.vy < 0) { k.y = g; k.vy *= -0.4; k.vx *= 0.6; k.vz *= 0.6; if (Math.hypot(k.vx, k.vz) < 0.6) k.vx = k.vz = 0; } }
    }

    if (this.phase === 'race') {
      const edge = (this.pd > 0 ? t.sample(t.limitR, this.ps) - this.pd : t.sample(t.limitL, this.ps) + this.pd) < 1.9;
      const ev = this.drift.update(dt, p.beta, p.vx > 0 ? p.speed : 0, edge);
      if (ev.banked) this.events.push({ type: 'bank', points: ev.banked, clean: !!ev.clean });
      if (ev.link) this.events.push({ type: 'link' }); if (ev.level) this.events.push({ type: 'level', mult: ev.level });
      const nx = this.splits.length; if (nx < 3 && this.ps >= t.sectors[nx]) { this.splits.push(this.time); if (nx < 2) this.events.push({ type: 'sector', i: nx, time: this.time }); }
      const ahead = this.rivals.filter((r) => (r.finished < Infinity ? true : r.s > this.ps)).length + 1;
      if (ahead !== this.place) { this.events.push({ type: 'place', place: ahead, up: ahead < this.place }); this.place = ahead; }
      if (this.ps >= t.finishS) this.finish();
    }
  }

  private finish() {
    const pts = this.drift.finish(); if (pts) this.events.push({ type: 'bank', points: pts, clean: true });
    this.finishTime = this.time; this.phase = 'done';
    const t = this.track, avg = (r: AiCar) => (t.finishS - t.startS) / this.time * clamp((r.s - t.startS) / (this.ps - t.startS), 0.3, 1);
    this.standings = [
      { name: 'You', short: 'YOU', car: this.player.spec, player: true, time: this.time, estimated: false, number: 0 },
      ...this.rivals.map((r) => ({ name: r.rival.name, short: r.rival.short, car: r.spec, player: false, number: r.rival.number, time: r.finished < Infinity ? r.finished : this.time + Math.max(0.05, (t.finishS - r.s) / Math.max(8, avg(r))), estimated: r.finished === Infinity })),
    ].sort((a, b) => a.time - b.time);
    this.place = this.standings.findIndex((s) => s.player) + 1;
    this.events.push({ type: 'finish', time: this.time, place: this.place });
  }

  /** Rails, rock and parapets: you lose speed and your chain, never control of the car. */
  private walls_(dt: number) {
    const t = this.track, p = this.player; this.tapT = Math.max(0, this.tapT - dt); this.wallContact = Math.max(0, this.wallContact - dt * 4);
    const wide = 0.86 + Math.abs(Math.sin(this.rel)) * 1.15, road = t.sample(t.heading, this.ps), nx = -Math.sin(road), nz = Math.cos(road);
    for (const side of [-1, 1]) {
      const lim = t.sample(side < 0 ? t.limitL : t.limitR, this.ps) - wide, over = side * this.pd - lim; if (over <= 0) continue;
      p.x -= nx * side * over; p.z -= nz * side * over; this.pd = side * lim;
      const C = Math.cos(p.heading), S = Math.sin(p.heading), wx = C * p.vx - S * p.vy, wz = S * p.vx + C * p.vy, vn = (wx * nx + wz * nz) * side;
      if (this.rel * side > 0.05 && p.speed < 9) p.heading -= wrapAngle(p.heading - road) * dt * 1.6;   // nose stuck in the wall: turn it back along the road
      if (vn > 0) {
        const along = wx * Math.cos(road) + wz * Math.sin(road), rub = Math.min(Math.abs(along), vn * 0.34 + 1.2 * dt);
        p.impulse(-nx * side * vn * 1.14 - Math.cos(road) * Math.sign(along) * rub, -nz * side * vn * 1.14 - Math.sin(road) * Math.sign(along) * rub);
        if (vn > 0.6) p.yaw = p.yaw * 0.6 - wrapAngle(p.heading - road) * clamp(vn * 0.25, 0, 1.4);
        this.wallContact = 1;
        if (vn > 0.9 && !this.tapT) { this.tapT = 0.35; this.walls++; this.events.push({ type: 'wall', force: vn, side }); const l = this.drift.tap(vn > 5).lost; if (l) this.events.push({ type: 'lost', points: l }); }
      }
    }
    // ends of the road
    if (this.ps < 8 && p.vx < 0) p.vx *= 0.9; if (this.ps > t.length - 12) { p.vx *= 0.94; p.vy *= 0.94; }
  }

  private contacts(dt: number) {
    const p = this.player, t = this.track, C = Math.cos(p.heading), S = Math.sin(p.heading);
    for (const r of this.rivals) {
      if (Math.abs(r.s - this.ps) > 7) continue;
      const w = t.place(r.s, r.d), h = r.heading, c = Math.cos(h), s = Math.sin(h);
      for (const a of [1.25, 0, -1.25]) for (const b of [1.25, 0, -1.25]) {
        const ax = p.x + C * a, az = p.z + S * a, bx = w.x + c * b, bz = w.z + s * b, dx = ax - bx, dz = az - bz, q = Math.hypot(dx, dz), R = 1.84;
        if (q >= R || q < 1e-4) continue;
        const nx = dx / q, nz = dz / q, pen = R - q; p.x += nx * pen * 0.55; p.z += nz * pen * 0.55;
        const road = t.sample(t.heading, r.s), along = nx * Math.cos(road) + nz * Math.sin(road), side = -nx * Math.sin(road) + nz * Math.cos(road);
        r.d -= side * pen * 0.45; r.s -= along * pen * 0.45;
        const rvx = C * p.vx - S * p.vy - (Math.cos(road) * r.v - Math.sin(road) * r.lat), rvz = S * p.vx + C * p.vy - (Math.sin(road) * r.v + Math.cos(road) * r.lat), vn = rvx * nx + rvz * nz;
        if (vn < 0) { const j = -vn * 0.62; p.impulse(nx * j, nz * j, (C * nz - S * nx) * a * j * 0.05); r.v = Math.max(0, r.v - along * j * 0.8); r.lat -= side * j; r.spin += clamp(side * b * j * 0.02, -0.25, 0.25); if (j > 0.7) this.events.push({ type: 'bump', force: j }); }
      }
    }
    for (let i = 0; i < this.rivals.length; i++) for (let j = i + 1; j < this.rivals.length; j++) {
      const a = this.rivals[i], b = this.rivals[j], ds = a.s - b.s, dd = a.d - b.d;
      if (Math.abs(ds) < 4.4 && Math.abs(dd) < 1.85) { const k = (1.85 - Math.abs(dd)) * 3.4 * dt, q = Math.sign(dd || 1); a.d += q * k; b.d -= q * k; if (Math.abs(ds) > 3) { const back = ds > 0 ? b : a, front = ds > 0 ? a : b; back.v = Math.min(back.v, front.v + 0.3); } }
    }
  }

  /** Put the car back in the middle of the road, rolling. Costs the chain and a little time. */
  reset() {
    if (this.phase !== 'race') return; const t = this.track, s = clamp(this.ps - 4, 10, t.length - 20), w = t.place(s, 0); this.player.reset(w.x, w.z, w.heading, 6); this.ps = s; this.pd = 0; this.drift.drop(); this.events.push({ type: 'reset' });
  }

  /** A simple driver for the player's car: used by the tests, the attract mode and after the flag. */
  autopilot(flair = 0): Controls {
    const t = this.track, p = this.player, v = Math.max(3, p.speed), L = 4.5 + v * 0.36, s2 = Math.min(this.ps + L, t.length), w = t.place(s2, t.sample(t.line, s2));
    const dist = Math.max(3, Math.hypot(w.x - p.x, w.z - p.z)), a = wrapAngle(Math.atan2(w.z - p.z, w.x - p.x) - p.heading - p.beta);
    const yawWant = (2 * Math.sin(a) * v) / dist, lock = p.spec.steer * lerp(1, 0.2, clamp((v - 6) / 46)), slip = (yawWant * v) / (p.spec.grip * 9.81);
    const steer = clamp(((p.spec.wheelbase * yawWant) / v + clamp(slip, -1, 1) * 0.06 + (yawWant - p.yaw) * 0.05) / lock, -1, 1);
    const vt = Math.min(t.sample(this.bot, this.ps + v * 0.1), t.sample(this.bot, this.ps + v * 0.3)) * (1 + flair * 0.06), loose = flair ? 1 : clamp(1.5 - Math.abs(p.beta) * 4 - Math.abs(slip) * 0.55, 0.12, 1);
    const k = Math.abs(t.sample(t.kappa, this.ps + v * 0.35)), hb = flair > 0 && k > 1 / 30 && v > 11 && Math.abs(p.beta) < 0.25 ? 1 : 0;
    return { steer, throttle: v < vt ? clamp((vt - v) * 0.6 + 0.3) * loose : 0, brake: v > vt + 0.6 ? clamp((v - vt) * 0.3) : 0, handbrake: hb, boost: false };
  }

  playerPose(): Pose { return this.pose(this.player.x, this.player.z, this.ps, this.pd, this.player.heading); }
  rivalPose(r: AiCar): Pose { const w = this.track.place(r.s, r.d); return this.pose(w.x, w.z, r.s, r.d, r.heading); }
  private pose(x: number, z: number, s: number, d: number, heading: number): Pose {
    const t = this.track, rel = wrapAngle(heading - t.sample(t.heading, s)), g = t.sample(t.grade, s), b = t.bank(s);
    return { x, y: t.sample(t.y, s) - b * d, z, heading, slopeF: g * Math.cos(rel) - b * Math.sin(rel), slopeR: -g * Math.sin(rel) - b * Math.cos(rel) };
  }
}
