// DRIFT SCORING: angle x speed, chained. Link slides before the timer runs out, keep off the walls, bank it, earn boost.
import { clamp, DEG } from '../core/math';

export interface DriftEvents { banked?: number; clean?: boolean; lost?: number; link?: boolean; level?: number }
export const MIN_ANGLE = 11 * DEG, MIN_SPEED = 8, LINK_TIME = 1.5;

export class DriftScore {
  total = 0; best = 0; chain = 0; mult = 1; time = 0; links = 0;
  angle = 0; active = false; grace = 0; boost = 0.35; clean = true;
  private dir = 0; private held = 0;

  /** beta = slide angle in radians, v = speed in m/s */
  update(dt: number, beta: number, v: number, nearEdge: boolean): DriftEvents {
    const ev: DriftEvents = {}; this.angle = beta;
    const a = Math.abs(beta), on = a > MIN_ANGLE && v > MIN_SPEED && a < 100 * DEG;
    if (on) {
      const d = Math.sign(beta); this.held += dt;
      if (this.held > 0.18) {
        if (!this.active) { this.active = true; if (this.chain > 0) { this.links++; ev.link = true; } }
        if (this.dir && d !== this.dir) { this.links++; ev.link = true; }   // a switch from side to side is a link too
        this.dir = d; this.time += dt; this.grace = LINK_TIME;
        const gain = clamp((a / DEG - 8) / 30, 0.1, 1.35) * clamp(v / 22, 0.3, 1.9) * 260 * (nearEdge ? 1.4 : 1);
        this.chain += gain * dt;
        const m = Math.min(8, 1 + Math.floor((this.time + this.links * 1.3) / 1.9) * 0.5);
        if (m > this.mult) { this.mult = m; ev.level = m; }
      }
    } else {
      this.held = 0; this.active = false;
      if (this.chain > 0) { this.grace -= dt; if (this.grace <= 0) { const pts = Math.round(this.chain * this.mult); if (pts < 60) { this.clear(); return ev; } ev.banked = pts; ev.clean = this.clean; this.bank(pts); } }
    }
    return ev;
  }
  /** Touching a wall costs the multiplier and half the chain, never the race. */
  tap(hard: boolean): DriftEvents {
    if (this.chain * this.mult < 60) { this.clear(); return {}; }
    this.clean = false; const before = this.chain * this.mult;
    this.chain *= hard ? 0.25 : 0.5; this.mult = 1; this.links = 0; this.time *= 0.3;
    return { lost: Math.round(before - this.chain) };
  }
  finish() { const pts = Math.round(this.chain * this.mult); if (pts >= 60) { this.bank(pts); return pts; } return 0; }
  drop() { this.chain = 0; this.clear(); }
  private bank(pts: number) { this.total += pts; this.best = Math.max(this.best, pts); this.boost = clamp(this.boost + (pts / 5200) * (this.clean ? 1 : 0.35)); this.clear(); }
  private clear() { this.chain = 0; this.mult = 1; this.time = 0; this.links = 0; this.clean = true; this.dir = 0; this.grace = 0; }
}
