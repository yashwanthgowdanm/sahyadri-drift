// SURFACE: where water lies on the road, where the rumble bars are. The renderer draws exactly what the tyres feel.
import { clamp, fbm, lerp, smoothstep } from '../core/math';
import { DS, Track } from './track';

export const WET_COLS = 16;
export interface Feel { grip: number; wet: number; kind: 'tarmac' | 'wet' | 'gravel' | 'rumble' }

export class Surface {
  readonly wet: Float32Array;              // n x WET_COLS, 0 dry .. 1 standing water, from left edge to right edge
  readonly rumble: { s: number; e: number }[] = [];
  constructor(readonly track: Track) {
    const t = track, W = WET_COLS, base = t.def.mood.wet, sd = t.def.seed; this.wet = new Float32Array(t.n * W);
    const falls = t.def.landmarks.filter((m) => m.kind === 'waterfall').map((m) => ({ s: m.at * t.length, side: m.side ?? 1 }));
    for (let i = 0; i < t.n; i++) for (let c = 0; c < W; c++) {
      const s = i * DS, d = (c / (W - 1)) * 2 - 1, D = d * t.half[i];
      let w = 0.5 + 0.9 * fbm(s / 23 + 7, D / 3.4, 3, sd + 60) + 0.5 * fbm(s / 90, D / 9, 2, sd + 61);
      w += 0.22 * smoothstep(0.7, 1, Math.abs(d)) + 0.1 * smoothstep(0.16, 0.05, Math.abs(Math.abs(D) - 2.3));   // kerbs and wheel tracks hold water
      w += clamp(-d * t.bank(s) * -6, -0.12, 0.2);                                                          // it runs to the inside of bends
      let v = smoothstep(0.86 - base * 0.62, 1.06 - base * 0.5, w) * (base > 0.03 ? 1 : 0);
      for (const f of falls) v = Math.max(v, smoothstep(15, 6, Math.abs(s - f.s) + 3.2 * fbm(s / 5, D / 3, 2, sd)) * smoothstep(-1.1, 0.1, d * f.side) * 0.9);
      if (t.bridge[i] > 0.5) v *= 0.5;
      this.wet[i * W + c] = v;
    }
    for (const m of t.def.landmarks) if (m.kind === 'gallery') for (let i = 0; i < t.n; i++) { const q = Math.abs(i * DS - m.at * t.length); if (q < (m.size ?? 60) / 2) for (let c = 0; c < W; c++) this.wet[i * W + c] *= 0.12; }
    // rumble bars on the way into every hairpin
    let last = -1e9;
    for (let i = 30; i < t.n - 30; i++) if (Math.abs(t.kappa[i]) > 1 / 27 && Math.abs(t.kappa[i - 1]) <= 1 / 27) { const s = i * DS - 46; if (s - last > 70 && s > t.startS + 40) { for (let k = 0; k < 3; k++) this.rumble.push({ s: s + k * 9, e: s + k * 9 + 3.6 }); } last = s; }
  }
  wetAt(s: number, d: number) {
    const t = this.track, f = t.idx(s), i = Math.floor(f), u = f - i, W = WET_COLS, half = t.half[i], c = clamp(((d / half + 1) / 2) * (W - 1), 0, W - 1.001), j = Math.floor(c), v = c - j, w = this.wet;
    return lerp(lerp(w[i * W + j], w[i * W + j + 1], v), lerp(w[(i + 1) * W + j], w[(i + 1) * W + j + 1], v), u);
  }
  /** What a tyre feels here. */
  feel(s: number, d: number): Feel {
    const t = this.track, over = Math.abs(d) - t.sample(t.half, s), g = t.def.grip;
    if (over > 0.1) return { grip: g * 0.7, wet: 0, kind: 'gravel' };
    const wet = this.wetAt(s, d);
    for (const r of this.rumble) if (s > r.s && s < r.e) return { grip: g * lerp(0.97, 0.8, wet), wet, kind: 'rumble' };
    return { grip: g * lerp(1, 0.79, smoothstep(0.25, 0.9, wet)), wet, kind: wet > 0.45 ? 'wet' : 'tarmac' };
  }
}
