// DAMAGE: what a knock leaves behind. Dents, panels shaken off their bolts, broken lamps. It changes the look, and a lost wing costs grip.
import { clamp } from '../core/math';
export type Panel = 'hood' | 'bumperF' | 'bumperR' | 'wing';
export interface Dent { /** place on the car: x to its left, z forward */ x: number; y: number; z: number; /** direction the metal was pushed */ nx: number; nz: number; r: number; depth: number }
export class Damage {
  dents: Dent[] = []; loose: Record<Panel, number> = { hood: 0, bumperF: 0, bumperR: 0, wing: 0 }; gone: Partial<Record<Panel, boolean>> = {}; lamps = [1, 1, 1, 1] /* front right, front left, rear right, rear left */; total = 0; version = 0;
  constructor(readonly half: number, readonly long: number) {}
  /** right, ahead: where it was struck, in metres from the middle of the car; force: closing speed in m/s. Returns the panel that came off, if any. */
  hit(right: number, ahead: number, force: number, nRight: number, nAhead: number): Panel | null {
    if (force < 1.6) return null; const f = clamp((force - 1.2) / 14), x = clamp(right, -this.half, this.half), z = clamp(ahead, -this.long, this.long); this.total = clamp(this.total + f * 0.3); this.version++;
    this.dents.push({ x: -x, y: 0.35 + ((this.version * 0.37) % 1) * 0.35, z, nx: nRight, nz: -nAhead, r: 0.3 + 0.35 * f, depth: 0.03 + 0.15 * f }); if (this.dents.length > 24) this.dents.shift();
    const front = z > this.long * 0.45, rear = z < -this.long * 0.45; if (front || rear) { const i = (front ? 0 : 2) + (x > 0 ? 0 : 1); this.lamps[i] = clamp(this.lamps[i] - f * 0.8 - (f > 0.45 ? 0.3 : 0)); if (f > 0.55) this.lamps[i ^ 1] = clamp(this.lamps[i ^ 1] - f * 0.5); }
    const shake = (p: Panel, k: number): Panel | null => { if (this.gone[p]) return null; this.loose[p] = clamp(this.loose[p] + k); if (this.loose[p] > 0.97) { this.gone[p] = true; return p; } return null; };
    return (front && (shake('bumperF', f * 0.75) ?? (f > 0.35 ? shake('hood', f * 0.32) : null))) || (rear && (shake('bumperR', f * 0.75) ?? shake('wing', f * 0.35))) || null;
  }
  repair() { this.dents.length = 0; this.loose = { hood: 0, bumperF: 0, bumperR: 0, wing: 0 }; this.gone = {}; this.lamps = [1, 1, 1, 1]; this.total = 0; this.version++; }
}
