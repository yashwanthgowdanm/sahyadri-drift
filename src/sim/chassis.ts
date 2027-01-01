// CHASSIS: the car's body on four springs. Each wheel stands on its own patch of road, so the car leans, squats, dives,
// rides kerbs with one corner, goes light over a crest and, fast enough, leaves the ground.
// Corner order everywhere: 0 front right, 1 front left, 2 rear right, 3 rear left.
import { clamp } from '../core/math';
import type { CarSpec, SUSPENSION } from '../data/cars';

const G = 9.81;
export class Chassis {
  y = 0; vy = 0;            // height of the body above its rest position, in world metres
  pitch = 0; vp = 0;        // nose up
  roll = 0; vr = 0;         // right side down
  readonly travel = [0, 0, 0, 0];   // spring squeeze from rest, + = pushed up
  readonly load = [1, 1, 1, 1];     // share of the wheel's resting load
  readonly wheelY = [0, 0, 0, 0];   // height of each tyre's contact patch
  air = 0;                  // seconds since the last wheel left the road
  landing = 0;              // speed of the last touchdown, m/s, cleared by the reader
  private last = [0, 0, 0, 0]; private ready = false; private k: number; private c: number; private bar: number;
  readonly a: number[]; readonly r: number[]; private share: number[];

  constructor(readonly spec: CarSpec, sus: (typeof SUSPENSION)[keyof typeof SUSPENSION], readonly half = 0.78) {
    const hz = (spec.offroad ? 1.45 : spec.cls === 'exotic' ? 2.05 : 1.75) * Math.sqrt(sus.response), w = hz * 2 * Math.PI; this.k = w * w; this.c = 2 * (spec.offroad ? 0.42 : 0.36) * w; this.bar = 0.55 / sus.roll;
    const lf = spec.wheelbase * (1 - spec.frontBias), lr = spec.wheelbase * spec.frontBias; this.a = [lf, lf, -lr, -lr]; this.r = [half, -half, half, -half]; this.share = [spec.frontBias / 2, spec.frontBias / 2, (1 - spec.frontBias) / 2, (1 - spec.frontBias) / 2];
  }
  /** Put the car on the road at rest. */
  settle(h: number[]) {
    this.y = (h[0] + h[1]) * this.share[0] + (h[2] + h[3]) * this.share[2]; this.pitch = (h[0] + h[1] - h[2] - h[3]) / (2 * (this.a[0] - this.a[2])); this.roll = (h[1] + h[3] - h[0] - h[2]) / (4 * this.half);
    this.vy = this.vp = this.vr = 0; this.air = 0; this.landing = 0; for (let i = 0; i < 4; i++) { this.last[i] = this.wheelY[i] = h[i]; this.travel[i] = 0; this.load[i] = 1; } this.ready = true;
  }
  /** h = road height under each wheel; ax, ay = felt acceleration; push = downforce as a share of weight. Everything is per kilogram. */
  step(dt: number, h: number[], ax: number, ay: number, push: number) {
    if (!this.ready) this.settle(h);
    const { k, c, a, r, share } = this; let fy = 0, mp = 0, mr = 0, touch = 0;
    const sq = (i: number) => h[i] - (this.y + a[i] * this.pitch - r[i] * this.roll);
    for (let i = 0; i < 4; i++) {
      const s = share[i], q = sq(i), up = clamp((h[i] - this.last[i]) / dt, -7, 7), rate = up - (this.vy + a[i] * this.vp - r[i] * this.vr); this.last[i] = h[i];
      const mate = sq(i ^ 1), hard = q > 0.085 ? (q - 0.085) * k * 7 : 0;                                    // rubber stop at the end of the stroke
      let f = s * (G + k * q + hard + c * rate * (rate > 0 ? 0.8 : 1.15) + k * this.bar * (q - mate)); if (f < 0 || q < -0.11) f = Math.max(0, q < -0.11 ? 0 : f); f = Math.min(f, s * G * 6);
      if (q > -0.10) touch++; fy += f; mp += f * a[i]; mr -= f * r[i]; this.load[i] = f / (s * G); this.travel[i] = clamp(q, -0.11, 0.13); this.wheelY[i] = this.y + a[i] * this.pitch - r[i] * this.roll + this.travel[i];
    }
    const hg = this.spec.cgH, was = this.air; this.air = touch ? 0 : this.air + dt; if (was > 0.08 && touch) this.landing = Math.max(this.landing, -this.vy + (h[0] + h[2] - this.last[0] - this.last[2]) / 2);
    const on = touch / 4; mp += ax * hg * on; mr -= ay * hg * on * 1.1;
    this.vy += (fy - G * (1 + push)) * dt; this.vp += ((mp / (0.36 * this.spec.wheelbase ** 2)) - this.vp * 0.6) * dt; this.vr += (mr / 0.42 - this.vr * 0.8) * dt;
    this.y += this.vy * dt; this.pitch = clamp(this.pitch + this.vp * dt, -0.5, 0.5); this.roll = clamp(this.roll + this.vr * dt, -0.5, 0.5);
    const g = Math.min(...h); if (this.y < g - 0.16) { this.y = g - 0.16; this.vy = Math.max(0, this.vy); }
  }
  /** Load on the front and rear tyres, 1 = at rest on level ground. */
  get front() { return (this.load[0] + this.load[1]) / 2; }
  get rear() { return (this.load[2] + this.load[3]) / 2; }
}
