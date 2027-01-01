import { describe, expect, it } from 'vitest';
import { CARS } from '../src/data/cars';
import { Vehicle } from '../src/sim/vehicle';
const flat = { grip: 1, grade: 0, cross: 0, rough: 0 }, C = (o: object) => ({ steer: 0, throttle: 0, brake: 0, handbrake: 0, boost: false, ...o });
const DEG = 180 / Math.PI;
describe('vehicles', () => {
  const rows: string[] = [];
  for (const spec of CARS) it(spec.name, () => {
    const v = new Vehicle(spec); let t = 0; while (v.vx < 27.8 && t < 30) { v.step(1 / 120, C({ throttle: 1 }), flat); t += 1 / 120; }
    const t100 = t; let d = 0; while (v.vx > 0.5 && d < 200) { v.step(1 / 120, C({ brake: 1 }), flat); d += v.vx / 120; }
    // flat-out cornering
    const u = new Vehicle(spec); u.reset(0, 0, 0, 20); let yaw = 0, bMax = 0; for (let i = 0; i < 300; i++) { u.step(1 / 120, C({ steer: 0.55, throttle: 0.35 }), flat); yaw = u.yaw; bMax = Math.max(bMax, Math.abs(u.beta)); }
    const g = (Math.abs(yaw) * u.speed) / 9.81;
    // drift: flick, handbrake, then hold it on throttle with steering into the bend, as a keyboard player would
    const w = new Vehicle(spec); w.reset(0, 0, 0, 20); const ang: number[] = []; let spun = false;
    for (let i = 0; i < 480; i++) { const k = i / 120; w.step(1 / 120, C({ steer: 1, throttle: k > 0.45 ? 1 : 0, handbrake: k < 0.45 ? 1 : 0 }), flat); if (k > 1) ang.push(Math.abs(w.beta) * DEG); if (Math.abs(w.beta) > 1.5) spun = true; }
    const avg = ang.reduce((a, b) => a + b) / ang.length, vEnd = w.speed;
    // release: does it come back straight?
    for (let i = 0; i < 180; i++) w.step(1 / 120, C({ throttle: 0.6 }), flat);
    rows.push(`${spec.name.padEnd(14)} 0-100 ${t100.toFixed(1)}s  100-0 ${d.toFixed(0)}m  corner ${g.toFixed(2)}g (slip ${(bMax * DEG).toFixed(0)})  drift ${avg.toFixed(0)}deg v ${vEnd.toFixed(1)} after-release ${(w.beta * DEG).toFixed(1)}deg yaw ${w.yaw.toFixed(2)}`);
    expect(t100).toBeLessThan(11); expect(spun).toBe(false); expect(avg).toBeGreaterThan(12); expect(avg).toBeLessThan(60); expect(Math.abs(w.beta) * DEG).toBeLessThan(8); expect(vEnd).toBeGreaterThan(9);
    if (spec === CARS[5] && process.env.SHOW) console.log(rows.join('\n'));
  });
});
