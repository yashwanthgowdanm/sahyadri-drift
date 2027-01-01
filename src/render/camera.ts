// CAMERAS: chase, bonnet, drift (low, swings wide with the slide) and the slow shots used in the menu and after the flag.
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import type { Race } from '../sim/race';
export const CAMS = ['Chase', 'Bonnet', 'Drift'] as const;

export class CameraRig {
  mode = 0; shake = 0; private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private yaw = 0; private roll = 0; private cut = true; private t = 0; private fov = 58; private a = new THREE.Vector3(); private b = new THREE.Vector3(); shot = 0; private shotT = 0;
  constructor(readonly cam: THREE.PerspectiveCamera) {}
  snap() { this.cut = true; }
  next() { this.mode = (this.mode + 1) % CAMS.length; this.cut = true; }
  kick(f: number) { this.shake = Math.min(1, this.shake + f); }

  update(dt: number, race: Race, body: THREE.Object3D, belt: number, orbit: boolean) {
    const c = this.cam, p = race.player, v = p.speed, t = race.track, root = body; this.t += dt; this.shake *= Math.exp(-dt * 5); const first = this.cut; this.cut = false;
    const tall = c.aspect < 1 ? 1 : 0, fast = smoothstep(12, 52, v), base = this.mode === 1 ? 66 : this.mode === 2 ? 60 : 54; let fov = base + fast * 11 + (p.boosting ? 5 : 0) + tall * 12;
    if (orbit) return this.cinema(dt, race, root, first);
    if (this.mode === 1) { // on the bonnet, fixed to the car
      root.updateMatrixWorld(); this.a.set(0, belt + 0.3, 0.82); root.localToWorld(this.a); this.b.set(p.steer * -3 - p.yaw * 1.2, belt + 0.02, 12); root.localToWorld(this.b); c.position.copy(this.a); c.up.set(0, 1, 0).applyQuaternion(root.quaternion).lerp(new THREE.Vector3(0, 1, 0), 0.35).normalize(); c.lookAt(this.b);
    } else {
      // look where the car is going, not where it points: that is what makes a slide readable
      const move = v > 3 ? p.beta : 0, want = p.heading + move * (this.mode === 2 ? 0.95 : 0.72), dy = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)); this.yaw = first ? want : this.yaw + dy * damp(dt, this.mode === 2 ? 0.2 : 0.12);
      const high = Math.max(0, belt - 1) * 1.1, dist = (this.mode === 2 ? 4.9 : 6.1) + high + fast * 0.9 + tall * 1.4, up = (this.mode === 2 ? 1.05 : 2.0) + high + tall * 0.5, side = this.mode === 2 ? clamp(p.beta, -0.8, 0.8) * -2.1 : 0, C = Math.cos(this.yaw), S = Math.sin(this.yaw);
      const wx = root.position.x - C * dist - S * side, wz = root.position.z - S * dist + C * side, q = t.project(wx, wz, race.ps - dist), L = t.sample(t.limitL, q.s) + 0.35, R = t.sample(t.limitR, q.s) + 0.35, d = clamp(q.d, -L, R), w = t.place(q.s, d); // never inside the rock
      const k = Math.abs(q.d - d) > 0.01 ? 1 : 0; this.a.set(k ? w.x : wx, 0, k ? w.z : wz); this.a.y = Math.max(root.position.y + up, t.sample(t.y, q.s) + 0.75); if (first) { this.pos.copy(this.a); } else { this.pos.x += (this.a.x - this.pos.x) * damp(dt, 0.045); this.pos.z += (this.a.z - this.pos.z) * damp(dt, 0.045); this.pos.y += (this.a.y - this.pos.y) * damp(dt, 0.14); }
      const ah = lerp(3.5, 9, fast), s2 = Math.min(race.ps + ah, t.length - 2); this.b.set(root.position.x + C * ah * 0.55, t.sample(t.y, s2) * 0.5 + root.position.y * 0.5 + ((this.mode === 2 ? 0.75 : 0.95) + high * 0.6), root.position.z + S * ah * 0.55); if (first) this.look.copy(this.b); else this.look.lerp(this.b, damp(dt, 0.06));
      const n = (f: number, o: number) => Math.sin(this.t * f + o) * 0.6 + Math.sin(this.t * f * 1.7 + o * 2.3) * 0.4, am = 0.004 + fast * 0.02 + this.shake * 0.16 + (race.feel.kind === 'rumble' || race.feel.kind === 'gravel' ? 0.03 * Math.min(1, v / 12) : 0);
      c.position.copy(this.pos).add(this.a.set(n(9, 1) * am, n(11, 4) * am, n(8, 7) * am)); this.roll += (clamp(-p.ay * 0.0016, -0.03, 0.03) - this.roll) * damp(dt, 0.18); c.up.set(Math.sin(this.roll) * -S, Math.cos(this.roll), Math.sin(this.roll) * C); c.lookAt(this.look);
    }
    this.fov = first ? fov : this.fov + (fov - this.fov) * damp(dt, 0.25); c.fov = this.fov; c.updateProjectionMatrix();
  }

  /** Long-lens shots around the car. */
  private cinema(dt: number, race: Race, root: THREE.Object3D, first: boolean) {
    const c = this.cam, t = race.track; this.shotT += dt; if (first || this.shotT > 6.5) { this.shotT = 0; if (!first) this.shot++; } const u = this.shotT / 6.5, p = race.player, h = p.heading, C = Math.cos(h), S = Math.sin(h), shots: [number, number, number, number][] = [[7.5, 3.4, 1.0, 34], [-6.5, -4.2, 1.3, 36], [5, -5.2, 2.6, 38], [9, 0.6, 0.7, 30]], [f, s, y, fov] = shots[this.shot % shots.length], ff = f + (u - 0.5) * 1.6, ss = s + (u - 0.5) * 1.2, x = root.position.x + C * ff - S * ss, z = root.position.z + S * ff + C * ss, q = t.project(x, z, race.ps + ff), d = clamp(q.d, -t.sample(t.limitL, q.s) - 0.2, t.sample(t.limitR, q.s) + 0.2), w = t.place(q.s, d);
    c.position.set(w.x, Math.max(root.position.y + y, w.y + 0.5), w.z); c.up.set(0, 1, 0); c.lookAt(root.position.x, root.position.y + 0.75, root.position.z); c.fov = fov * (c.aspect < 1 ? 1.5 : 1); c.updateProjectionMatrix();
  }
}
