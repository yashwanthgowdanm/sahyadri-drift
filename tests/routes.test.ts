import { describe, expect, it } from 'vitest';
import { ROUTES } from '../src/data/routes';
import { DS, Track } from '../src/sim/track';

describe('routes', () => {
  it('has the ten ghats, all different', () => {
    expect(ROUTES.length).toBe(10);
    expect(new Set(ROUTES.map((r) => r.path)).size).toBe(10);
  });
  const rows: string[] = [];
  for (const def of ROUTES) it(def.name, () => {
    const t = new Track(def);
    let maxG = 0, hair = 0, inH = false, clear = 1e9, at = 0;
    for (let i = 0; i < t.n; i++) {
      if (!t.crests.some((c) => Math.abs(c - i * 2) < 22)) maxG = Math.max(maxG, Math.abs(t.grade[i]));
      const tight = Math.abs(t.kappa[i]) > 1 / 32; if (tight && !inH) hair++; inH = tight;
      for (let j = i + 40; j < t.n; j += 2) { const q = Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]); if (q < clear) { clear = q; at = i * DS; } }
    }
    const climb = t.y[t.n - 1] - t.y[0];
    rows.push(`${def.name.padEnd(20)} ${t.length.toFixed(0)} m  climb ${climb.toFixed(0)}  max grade ${(maxG * 100).toFixed(1)}%  hairpins ${hair}  closest legs ${clear.toFixed(0)} m @${at}`);
    expect(t.length).toBeGreaterThan(2800); expect(t.length).toBeLessThan(5200);
    expect(climb).toBeGreaterThan(150); expect(maxG).toBeLessThan(0.16);
    expect(clear).toBeGreaterThan(26); // two road widths: neighbouring legs never touch
    if (def === ROUTES[9] && process.env.SHOW) console.log(rows.join('\n'));
  });
});

describe('racing', () => {
  for (const def of ROUTES) it(`${def.name}: ten cars start on the road and the climb can be finished`, async () => {
    const { Race } = await import('../src/sim/race');
    const r = new Race({ route: def.id, difficulty: 'club', grid: 10, car: 'konkan', tune: { bias: 0, suspension: 'Sport' }, assist: true, cones: true, seed: 3 });
    expect(r.rivals.length).toBe(9); expect(r.ps).toBeGreaterThan(15);
    let n = 0; while (r.phase !== 'done' && n++ < 120 * 400) { r.step(r.autopilot()); if (!Number.isFinite(r.player.x + r.player.speed)) throw new Error('not a number'); }
    expect(r.phase).toBe('done'); expect(r.splits.length).toBe(3); expect(r.standings.length).toBe(10);
    expect(Math.abs(r.pd)).toBeLessThan(r.track.sample(r.track.limitR, r.ps) + 0.5);
  });
  it('harder rivals are faster', async () => {
    const { Race } = await import('../src/sim/race');
    const best = (['chill', 'club', 'pro', 'ace'] as const).map((difficulty) => { const r = new Race({ route: 'bhor', difficulty, grid: 8, car: 'chikki', tune: { bias: 0, suspension: 'Sport' }, assist: true, cones: false, seed: 1 }); let n = 0; while (r.rivals.some((a) => a.finished === Infinity) && n++ < 120 * 400) r.step(r.autopilot()); return Math.min(...r.rivals.map((a) => a.finished)); });
    for (let i = 1; i < 4; i++) expect(best[i]).toBeLessThan(best[i - 1]);
  });
});
