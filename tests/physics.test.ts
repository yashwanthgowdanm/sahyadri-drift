import { describe, expect, it } from 'vitest';
import { carById, CARS } from '../src/data/cars';
import { Chassis } from '../src/sim/chassis';
import { Damage } from '../src/sim/damage';
import { Props } from '../src/sim/props';
import { Race } from '../src/sim/race';
import { Track } from '../src/sim/track';
import { Vehicle } from '../src/sim/vehicle';
import { SUSPENSION } from '../src/data/cars';
import { routeById, ROUTES } from '../src/data/routes';
const C = (o: object) => ({ steer: 0, throttle: 0, brake: 0, handbrake: 0, boost: false, ...o }), dt = 1 / 120;

describe('chassis', () => {
  for (const spec of CARS) it(`${spec.name} sits still, leans and settles`, () => {
    const c = new Chassis(spec, SUSPENSION.Sport), h = [1, 1, 1, 1]; c.settle(h); for (let i = 0; i < 600; i++) c.step(dt, h, 0, 0, 0);
    expect(Math.abs(c.y - 1)).toBeLessThan(0.002); expect(Math.abs(c.pitch) + Math.abs(c.roll)).toBeLessThan(0.002); expect(c.front).toBeCloseTo(1, 2);
    for (let i = 0; i < 400; i++) c.step(dt, h, 0, 9, 0); expect(c.roll).toBeLessThan(-0.008); expect(c.roll).toBeGreaterThan(-0.09); expect(c.load[1]).toBeGreaterThan(c.load[0] + 0.3); // turning right loads the left side
    for (let i = 0; i < 400; i++) c.step(dt, h, -9, 0, 0); expect(c.pitch).toBeLessThan(-0.004); expect(c.front).toBeGreaterThan(c.rear); for (let i = 0; i < 900; i++) c.step(dt, h, 0, 0, 0); expect(Math.abs(c.roll) + Math.abs(c.pitch)).toBeLessThan(0.002);
  });
  it('a dropped car falls at g, lands once and calms down', () => { const c = new Chassis(carById('ghatrunner'), SUSPENSION.Sport), h = [0, 0, 0, 0]; c.settle(h); c.y = 1.2; c.step(dt, h, 0, 0, 0); let t = 0; while (c.air > 0 && t < 2) { c.step(dt, h, 0, 0, 0); t += dt; } expect(t).toBeGreaterThan(0.38); expect(t).toBeLessThan(0.52); expect(c.landing).toBeGreaterThan(3); for (let i = 0; i < 500; i++) c.step(dt, h, 0, 0, 0); expect(Math.abs(c.y)).toBeLessThan(0.01); });
});
describe('air and rubber', () => {
  const run = (tow: number) => { const v = new Vehicle(carById('ghatrunner')); v.reset(0, 0, 0, 30); for (let i = 0; i < 360; i++) v.step(dt, C({ throttle: 0 }), { grip: 1, grade: 0, cross: 0, rough: 0, tow }); return v.vx; };
  it('a tow saves speed', () => expect(run(1)).toBeGreaterThan(run(0) + 0.2));
  it('sliding heats the rear tyres, rain cools them', () => { const go = (wet: number) => { const v = new Vehicle(carById('ghatrunner')); v.reset(0, 0, 0, 20); for (let i = 0; i < 960; i++) v.step(dt, C({ steer: 1, throttle: 1, handbrake: i < 50 ? 1 : 0 }), { grip: 1, grade: 0, cross: 0, rough: 0, wet }); return v.tyre[1]; }; const dry = go(0); expect(dry).toBeGreaterThan(85); expect(dry).toBeLessThan(185); expect(go(1)).toBeLessThan(dry - 15); });
});
describe('crests', () => {
  for (const r of ROUTES.filter((q) => q.crests)) it(`${r.name} has its jumps`, () => { const t = new Track(r); expect(t.crests.length).toBeGreaterThan(0); for (const s of t.crests) expect(t.height(s, 0) - (t.height(s - 17, 0) + t.height(s + 17, 0)) / 2).toBeGreaterThan(0.55); });
  it('a fast car flies, a slow one does not', () => { const fly = (v0: number) => { const R = new Race({ route: 'charmadi', difficulty: 'rookie' as never, grid: 1, car: 'deccan', tune: { bias: 0, suspension: 'Sport' }, assist: true, cones: false, seed: 1 }), t = R.track, s = t.crests[0] - 45, w = t.place(s, 0); R.clock = 0; R.phase = 'race'; R.player.reset(w.x, w.z, w.heading, v0); R.seat(s, 0); R.ps = s; R.pd = 0; while (R.ps < t.crests[0] + 45 && R.time < 9) { R.step(C({ throttle: R.player.vx < v0 ? 0.6 : 0, steer: R.autopilot().steer })); } return R.bestAir; }; expect(fly(33)).toBeGreaterThan(0.15); expect(fly(12)).toBe(0); });
});
describe('props and damage', () => {
  it('a struck crate flies, then lies still on the road side', () => { const t = new Track(routeById('tamhini')), P = new Props(t), q = P.add('crate', 300, 1), w = t.place(296, 1); const hit = P.strike({ x: w.x, z: w.z, y: w.y, heading: w.heading, vx: Math.cos(w.heading) * 20, vz: Math.sin(w.heading) * 20, half: 0.9, long: 4, mass: 1100 }, 296); expect(hit.fresh).toBe(1); expect(hit.loss).toBeLessThan(0.5); let top = 0; for (let i = 0; i < 1800 && q.state === 1; i++) { P.step(dt); top = Math.max(top, q.y - t.height(q.s, q.d)); } expect(q.state).toBe(2); expect(top).toBeGreaterThan(0.25); expect(top).toBeLessThan(6); expect(q.y - t.height(q.s, q.d)).toBeLessThan(0.45); expect(Number.isFinite(q.x + q.q[0])).toBe(true); });
  it('every kind settles', () => { const t = new Track(routeById('malshej')), P = new Props(t); (['cone', 'post', 'crate', 'drum', 'trestle', 'sign'] as const).forEach((k, i) => { const q = P.add(k, 400 + i * 12, 0); Object.assign(q, { vx: 9, vy: 4, vz: 3, wx: 5, wy: 3, wz: 4, state: 1 }); P.moving.add(q); }); for (let i = 0; i < 2400; i++) P.step(dt); expect(P.moving.size).toBe(0); });
  it('hard knocks loosen panels and lamps, soft ones do not', () => { const d = new Damage(0.9, 2); expect(d.hit(0, 2, 1, 0, 1)).toBe(null); expect(d.dents.length).toBe(0); let off = null; for (let i = 0; i < 6 && !off; i++) off = d.hit(0.5, 2, 14, 0, 1); expect(off).toBe('bumperF'); expect(d.lamps[0]).toBeLessThan(0.1); d.repair(); expect(d.total).toBe(0); expect(d.lamps[0]).toBe(1); });
});
