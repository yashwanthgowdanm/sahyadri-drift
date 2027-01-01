// VEHICLE: a two-axle car model with a real tyre curve, load transfer, gears, turbo lag, grade and handbrake.
// "Arcade" lives in exactly one place: the assists block, which helps a keyboard driver hold a slide.
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { SUSPENSION, type CarSpec, type Tune } from '../data/cars';
import { Chassis } from './chassis';

export interface Controls { steer: number; throttle: number; brake: number; handbrake: number; boost: boolean }
export interface Ground { grip: number; grade: number; /** slope to the right */ cross: number; rough: number; /** road height under each wheel (see Chassis for the order) */ h?: number[]; /** 0..1, hidden from the wind by a car ahead */ tow?: number; wet?: number }
export const G = 9.81;

/** Tyre curve: rises to full grip near 8 degrees of slip, then lets go gradually. */
const curve = (a: number, keep: number) => {
  const x = Math.abs(a) * 11.5, s = Math.sign(a);
  const peak = Math.sin(1.45 * Math.atan(x));
  return s * lerp(peak, Math.min(peak, keep), smoothstep(0.16, 0.5, Math.abs(a)));
};

export class Vehicle {
  // place and motion. heading grows clockwise seen from above (to the right)
  x = 0; z = 0; heading = 0;
  vx = 0; vy = 0;          // forward and rightward speed in the car's own frame
  yaw = 0;                 // turn rate
  steer = 0;               // front wheel angle
  ax = 0; ay = 0;          // felt acceleration, for load transfer and body motion
  rpm = 900; gear = 1; shift = 0; load = 0; boostPsi = 0;
  slipF = 0; slipR = 0; spin = 0;  // slip angles and rear wheelspin 0..1
  locked = false;
  reversing = false;
  boosting = false;
  lift = 0;                // >0 for a moment after lifting off at high revs: flutter and backfire
  tyre: [number, number] = [68, 68];   // temperature of the front and rear pair, Celsius
  drag = 0; push = 0; wing = 1;         // air resistance (m/s2), downforce (share of weight), how much of the wing is left
  readonly chassis: Chassis;
  private sus = SUSPENSION.Sport;
  readonly ratios: number[];

  constructor(readonly spec: CarSpec, readonly tune: Tune = { bias: 0, suspension: 'Sport' }, public assist = true) {
    this.sus = SUSPENSION[tune.suspension]; this.chassis = new Chassis(spec, this.sus);
    // gear ratios in "metres per second at the red line"
    this.ratios = Array.from({ length: spec.gears }, (_, i) => spec.topSpeed * 1.04 * Math.pow((i + 1) / spec.gears, 0.86) * (spec.gears > 1 ? lerp(0.8, 1, i / (spec.gears - 1)) : 1));
  }

  get speed() { return Math.hypot(this.vx, this.vy); }
  /** Angle between where the car points and where it goes; + means the nose points left of the motion. */
  get beta() { return this.speed < 2 ? 0 : Math.atan2(this.vy, Math.abs(this.vx)); }

  reset(x: number, z: number, heading: number, speed = 0) {
    Object.assign(this, { x, z, heading, vx: speed, vy: 0, yaw: 0, steer: 0, ax: 0, ay: 0, gear: 1, spin: 0, shift: 0 }); this.tyre = [68, 68];
    while (this.gear < this.spec.gears && speed > this.ratios[this.gear - 1] * 0.8) this.gear++;
  }

  step(dt: number, c: Controls, g: Ground) {
    const p = this.spec, m = p.mass, bias = this.tune.bias;
    const lf = p.wheelbase * (1 - p.frontBias), lr = p.wheelbase * p.frontBias;  // axle distances from the centre of mass
    const v = this.speed, dir = this.vx < -0.3 ? -1 : 1, beta = this.beta;
    this.push = (p.aero ?? 0.02) * (v / 60) ** 2 * this.wing;
    const mu = p.grip * (1 + this.push) * g.grip * this.sus.bumps ** (g.rough > 0.2 ? -1 : 1);

    // --- steering: less lock at speed, quicker with stiff suspension
    const lockMax = p.steer * lerp(1, 0.2, smoothstep(6, 52, v));
    let want = c.steer * lockMax;
    if (this.assist && v > 6 && dir > 0) {
      // countersteer: point the front wheels where the car is going, the player's steering sits on top
      const slide = smoothstep(0.1, 0.35, Math.abs(beta));
      want += beta * 0.72 * slide + clamp(-this.yaw * 0.1, -0.2, 0.2) * slide;
      want = clamp(want, -p.steer, p.steer);
    }
    const fast = Math.sign(c.steer) !== Math.sign(this.steer) || c.steer === 0 ? 0.055 : 0.09;
    this.steer += (want - this.steer) * damp(dt, fast / this.sus.response);

    // --- engine
    const top = this.ratios[this.gear - 1];
    const wheelV = Math.abs(this.vx) + this.spin * 9;
    const rpmWant = clamp((wheelV / top) * p.redline, p.idle, p.redline * 1.03);
    this.shift = Math.max(0, this.shift - dt);
    const clutch = p.electric ? rpmWant : this.gear === 1 ? Math.max(rpmWant, lerp(p.idle, p.redline * 0.55, c.throttle)) : rpmWant;
    this.rpm += (clutch - this.rpm) * damp(dt, 0.045);
    if (!this.shift && dir > 0) {
      const up = this.gear < p.gears && wheelV > top * 0.965 && this.spin < 0.5, grounded = this.gear > 1 && Math.abs(this.vx) < this.ratios[this.gear - 2] * 0.74;
      if (up) { this.gear++; this.shift = 0.16; } else if (grounded) { this.gear--; this.shift = 0.1; }
    }
    const was = this.load; this.load = c.throttle;
    this.lift = !p.electric && was > 0.6 && c.throttle < 0.2 && this.rpm > p.redline * 0.6 ? 0.45 : Math.max(0, this.lift - dt);
    this.boostPsi += ((c.throttle * smoothstep(0.25, 0.6, this.rpm / p.redline)) - this.boostPsi) * damp(dt, c.throttle > 0.1 ? 0.35 : 0.08);
    const r = this.rpm / p.redline, torque = p.electric ? 1 - 0.18 * smoothstep(0.55, 1, r) : 0.72 + 0.38 * Math.sin(Math.PI * clamp(r * 1.05)) - 0.25 * smoothstep(0.95, 1.03, r);
    const turbo = lerp(1, 0.78 + 0.3 * this.boostPsi, p.turbo);
    this.boosting = c.boost;
    let power = p.power * 1000 * torque * turbo * (c.boost ? 1.55 : 1);
    if (this.shift) power *= 0.15;
    const limiter = 1 - smoothstep(0.97, 1.05, Math.abs(this.vx) / (p.topSpeed * (c.boost ? 1.12 : 1)));
    let drive = Math.min(power / Math.max(7, Math.abs(this.vx)), m * 9.5) * c.throttle * limiter;

    // --- brakes and reverse
    let brake = c.brake * p.brake * m;
    this.reversing = false;
    if (c.brake > 0.1 && this.vx < 1.2 && c.throttle < 0.1) { brake = 0; drive = -m * 3.2 * c.brake * smoothstep(-9, -6, this.vx); this.reversing = true; }

    // --- load on each axle
    const shiftG = clamp((this.ax * p.cgH) / (p.wheelbase * G), -0.25, 0.25) * this.sus.weight;
    let Nf = m * G * clamp(p.frontBias - shiftG, 0.2, 0.8), Nr = m * G * clamp(1 - p.frontBias + shiftG, 0.2, 0.8), held = 1;
    if (g.h) {
      // the springs decide how hard each pair of tyres is pressed down: light over a crest, heavy in a dip, nothing in the air
      const ch = this.chassis; ch.step(dt, g.h, this.ax, this.ay, this.push); const part = (now: number, want: number) => clamp(now / want, 0, 1.45);
      Nf *= lerp(1, part(ch.front, clamp(p.frontBias - shiftG / this.sus.weight, 0.2, 0.8) / p.frontBias), 0.8) * (ch.front > 0.02 ? 1 : 0); Nr *= lerp(1, part(ch.rear, clamp(1 - p.frontBias + shiftG / this.sus.weight, 0.2, 0.8) / (1 - p.frontBias)), 0.8) * (ch.rear > 0.02 ? 1 : 0); held = clamp((ch.front + ch.rear) * 0.9);
    }
    Nf = Math.max(Nf, 1); Nr = Math.max(Nr, 1);
    const warmth = (t: number) => 1 - 0.03 * (1 - smoothstep(30, 58, t)) - 0.07 * smoothstep(125, 180, t);   // cold rubber slips, boiling rubber smears

    // --- slip angles
    const vlong = Math.max(2.2, Math.abs(this.vx));
    this.slipF = Math.atan2(this.vy + lf * this.yaw, vlong) - this.steer * dir;
    this.slipR = Math.atan2(this.vy - lr * this.yaw, vlong);

    // --- forces along the car, limited by grip; what is used along is missing across (friction circle)
    const soft = g.h ? 1.045 : 1;   // what the moving springs cost on average, given back
    const capF = soft * mu * warmth(this.tyre[0]) * Nf * 1.02, capR = soft * mu * warmth(this.tyre[1]) * Nr * lerp(1.1, 0.93, (bias + 1) / 2);
    const engineBrake = c.throttle < 0.05 && this.vx > 2 ? m * 0.55 : 0;
    const fxF = clamp(drive * (1 - p.drive) - brake * 0.62 * dir, -capF * 0.92, capF * 0.92);
    let wantR = drive * p.drive - brake * 0.38 * dir - engineBrake;
    this.locked = c.handbrake > 0.5 && v > 1.5;
    if (this.locked) wantR = -capR * 0.5 * dir;
    const over = Math.abs(wantR) / capR;
    const spinT = drive > 0 && !this.locked ? smoothstep(0.72, 1.35, over) : 0;
    this.spin += (spinT - this.spin) * damp(dt, 0.09);
    const fxR = clamp(wantR, -capR * 0.96, capR * 0.96);
    const keep = p.rearSlide - 0.05 * bias;
    const useF = Math.sqrt(Math.max(0.2, 1 - (fxF / capF) ** 2)), useR = this.locked ? 0.42 : Math.sqrt(Math.max(0.3, 1 - (fxR / capR) ** 2 * lerp(0.72, 1, (bias + 1) / 2)));
    const fyF = -capF * useF * curve(this.slipF, 0.9), fyR = -capR * useR * curve(this.slipR, keep);

    // --- motion
    const cs = Math.cos(this.steer), sn = Math.sin(this.steer);
    this.drag = (0.6 * (p.cda ?? 0.68) * v * this.vx * (1 - 0.42 * (g.tow ?? 0))) / m;
    const air = this.drag * m + (Math.abs(this.vx) > 0.2 ? Math.sign(this.vx) * m * 0.13 : 0);
    const hill = -m * G * g.grade * 0.8;    // a little kinder than gravity
    let FX = fxF * cs - fyF * sn + fxR - air + hill, FY = fyF * cs + fxF * sn + fyR + m * G * -g.cross;
    let MZ = lf * (fyF * cs + fxF * sn) - lr * fyR;
    const I = m * lf * lr * 1.15 * p.inertia;

    // rubber: heated by sliding and spinning, cooled by air and water
    const heat = (i: number, work: number) => { const T = this.tyre[i]; this.tyre[i] = clamp(T + ((work / m) * 0.3 * (1 - 0.5 * (g.wet ?? 0)) - (T - 34) * (0.012 + 0.0012 * v + 0.05 * (g.wet ?? 0))) * dt, 30, 190); };
    heat(0, Math.abs(fyF * Math.sin(this.slipF)) * v * 0.9 + Math.abs(fxF) * v * 0.012 + Math.abs(fyF) * v * 0.006); heat(1, Math.abs(fyR * Math.sin(this.slipR)) * v * 0.55 + Math.abs(fxR) * (this.spin * 9 + (this.locked ? v * 0.5 : 0)) * 0.5 + Math.abs(fxR) * v * 0.008 + Math.abs(fyR) * v * 0.006);

    // --- assists: what makes slides last for a keyboard driver
    if (this.assist && v > 5 && dir > 0) {
      const a = Math.abs(beta), sliding = smoothstep(0.1, 0.38, a);
      // throttle keeps a slide alive instead of scrubbing the speed away
      const along = c.throttle * sliding * m * lerp(1.5, 2.6, (bias + 1) / 2) * limiter * Math.min(1, g.grip) * held;
      FX += along * Math.cos(beta); FY += along * Math.sin(beta);
      // steering asks for a turn rate; the further out the tail, the firmer the help
      const limit = lerp(0.62, 0.82, (bias + 1) / 2);
      MZ += held * sliding * I * (c.steer * (1.3 + 2.3 * (1 - p.drive) * c.throttle) - this.yaw * 1.15);
      if (a > limit) MZ += held * I * Math.sign(beta) * (a - limit) * 26;              // stops a spin before it starts
      // yaw stability: calms the pendulum when a slide ends, steps aside while the driver is provoking one
      const ref = clamp((v * c.steer * lockMax) / p.wheelbase, (-1.15 * mu * G) / v, (1.15 * mu * G) / v), hold = Math.sign(c.steer) === -Math.sign(beta) && Math.abs(c.steer) > 0.3 && c.throttle > 0.3 ? 1 : 0;
      const calm = lerp(4.6, lerp(3.4, 0.5, hold), sliding) * (this.locked ? 0.12 : 1) * (1 - 0.55 * this.spin) * lerp(1.1, 0.75, (bias + 1) / 2);
      MZ += held * I * (ref - this.yaw) * calm;
    }
    if (v < 4 && !this.locked) {     // parking speeds: roll where the wheels point
      const t = 1 - v / 4, yawK = (this.vx * Math.tan(this.steer)) / p.wheelbase;
      this.yaw += (yawK - this.yaw) * t * damp(dt, 0.05); this.vy += -this.vy * t * damp(dt, 0.05); FY *= 1 - t; MZ *= 1 - t;
    }
    const ax = FX / m, ay = FY / m;
    this.ax += (ax - this.ax) * damp(dt, 0.07); this.ay += (ay - this.ay) * damp(dt, 0.06);
    this.yaw += (MZ / I) * dt; this.yaw = clamp(this.yaw, -3.2, 3.2);
    const nvx = this.vx + (ax + this.vy * this.yaw) * dt, nvy = this.vy + (ay - this.vx * this.yaw) * dt;
    this.vx = nvx; this.vy = nvy;
    if (c.throttle < 0.02 && c.brake > 0.1 && Math.abs(this.vx) < 0.25 && !this.reversing) this.vx = 0;
    if (c.throttle < 0.02 && c.brake < 0.02 && v < 0.4) { this.vx *= 0.9; this.vy *= 0.9; this.yaw *= 0.9; }
    this.heading += this.yaw * dt;
    const C = Math.cos(this.heading), S = Math.sin(this.heading);
    this.x += (C * this.vx - S * this.vy) * dt; this.z += (S * this.vx + C * this.vy) * dt;
  }

  /** Push from outside (walls, other cars) given as a world-space change of velocity. */
  impulse(dx: number, dz: number, spin = 0) {
    const C = Math.cos(this.heading), S = Math.sin(this.heading);
    this.vx += C * dx + S * dz; this.vy += -S * dx + C * dz; this.yaw += spin;
  }
}
