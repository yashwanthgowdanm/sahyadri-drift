// GAME: one running race on screen. Connects the simulation to cars, effects, camera and sound.
import * as THREE from 'three';
import { clamp, damp } from './core/math';
import { CarModel, loadCars, loadHero, type CarLook } from './cars/model';
import { SUSPENSION } from './data/cars';
import { CameraRig } from './render/camera';
import { LiveMirror } from './render/probe3d';
import { QUALITY, type Quality, type QualityId } from './render/quality';
import { Race, type RaceEvent, type RaceSetup } from './sim/race';
import type { Controls } from './sim/vehicle';
import { World } from './world/world';

export const makeRenderer = (canvas: HTMLCanvasElement) => { const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); r.info.autoReset = false; return r; };

export class Game {
  race: Race; world: World; cam = new THREE.PerspectiveCamera(56, 1, 0.12, 14000); rig = new CameraRig(this.cam); car!: CarModel; rivals: CarModel[] = []; time = 0; q: Quality; onEvent: (e: RaceEvent) => void = () => {}; orbit = false; auto = false; flair = 0;
  private v = new THREE.Vector3(); private vel = new THREE.Vector3(); private rubber = new THREE.Color('#d9d8d6'); private dust: THREE.Color; private frames = 0; private slow = 0; private dpr = 1; private stepDown = 0; fps = 60; private flame = 0; private rough = 0;
  constructor(readonly r: THREE.WebGLRenderer, readonly setup: RaceSetup & { quality: QualityId }, readonly look: CarLook) { r.shadowMap.autoUpdate = true; /* the Low lobby behind us may have left it off */ this.q = { ...QUALITY[setup.quality] }; this.race = new Race(setup); this.world = new World(r, this.race, this.cam, this.q); this.dust = new THREE.Color(this.race.route.rock === 'basalt' ? '#a08c74' : '#b98a66'); }

  async load(tick: (p: number, what: string) => Promise<void>) {
    await loadCars(); await loadHero(this.setup.car); this.resize(); await this.world.build(tick); const wet = this.race.route.mood.wet, night = !!this.race.route.night, sc = this.world.scene;
    this.car = new CarModel(this.setup.car, this.look, true, wet, night); sc.add(this.car.root); this.car.dirt = 0.3; this.car.ground = (x, z, h) => { const q = this.race.track.project(x, z, this.race.ps, 30); void h; return this.race.track.height(q.s, q.d); };
    for (const a of this.race.rivals) { const k = a.rival, m = new CarModel(k.car, { base: k.base, second: k.second, pattern: k.pattern, number: k.number }, false, wet, night); this.rivals.push(m); sc.add(m.root); }
    this.beams(); this.poses(1 / 60); this.rig.snap(); this.place(1 / 60); this.world.look.sharp(this.car.root, ...this.rivals.slice(0, 7).map((m) => m.root));
    await tick(0.96, 'Warming the tyres'); this.r.compile(sc, this.cam); this.world.update(1 / 60, 0, this.vel); this.draw(true); await tick(1, 'Ready'); this.world.look.prev = null;
  }
  resize() { const w = innerWidth, h = innerHeight; this.dpr = Math.min(devicePixelRatio || 1, this.q.dpr, Math.sqrt(this.q.pixels / (w * h))); this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  /** One displayed frame. */
  frame(dt: number, c: Controls) {
    dt = Math.min(dt, 0.1); this.time += dt; const race = this.race; if (this.auto) c = race.autopilot(this.flair); race.advance(dt, c);
    for (const e of race.events) { if (e.type === 'wall') { this.rig.kick(clamp(e.force / 9, 0.1, 0.8)); this.sparksAt(e.side, e.force); } if (e.type === 'bump') this.rig.kick(clamp(e.force / 8, 0.05, 0.5)); if (e.type === 'prop') this.rig.kick(0.1); if (e.type === 'land') { this.rig.kick(clamp(e.force / 7, 0.1, 0.7)); this.sparksUnder(e.force); } if (e.type === 'panel') this.car.drop(e.panel, this.world.scene, this.vel); if (e.type === 'reset') this.rig.snap(); this.onEvent(e); } race.events.length = 0;
    this.poses(dt, c); this.effects(dt, c); this.place(dt); this.world.update(dt, this.time, this.vel); const L = this.world.look; L.o.blur = this.q.blur * clamp((race.player.speed - 14) / 30) * (this.orbit ? 0 : 1); this.r.info.reset(); this.draw(); this.watch(dt);
  }
  /** Draws again without moving anything: pause and menus. */
  still() { this.draw(); }
  private live: LiveMirror | null = null;
  private draw(first = false) { if (!first) this.world.reflect(); if (this.q.probe) { if (!this.live) { this.live = new LiveMirror(this.r, this.world.scene, this.q.probe); this.live.use(this.car.root); first = true; } this.live.update(this.car.root, first); } this.world.look.render(); }
  /** Headlamps: the player's first, then every rival's. */
  private beams() { const f = (m: CarModel) => ({ root: m.root, at: [Math.abs(m.def.lampF[0]), m.def.lampF[1] + m.def.lift, m.def.lampF[2]] as [number, number, number], on: 1 }); this.world.beams = [f(this.car), ...this.rivals.map(f)]; }
  private place(dt: number) { this.rig.update(dt, this.race, this.car.root, this.car.def.belt + this.car.def.lift, this.orbit); this.world.target.copy(this.cam.position).lerp(this.car.root.position, 0.5); { const d = this.cam.getWorldDirection(this.v); this.world.target.addScaledVector(d, this.q.range * 0.5); } this.cam.updateMatrixWorld(); }

  private poses(dt: number, c?: Controls) {
    const race = this.race, p = race.player, k = race.playerPose(), C = Math.cos(p.heading), S = Math.sin(p.heading); this.vel.set(C * p.vx - S * p.vy, 0, S * p.vx + C * p.vy); this.rough += ((race.feel.kind === 'rumble' ? 1 : race.feel.kind === 'gravel' ? 0.8 : 0.12) - this.rough) * damp(dt, 0.05);
    this.car.pose(k, { steer: p.steer, v: p.vx, ax: p.ax, ay: p.ay, brake: !!c && c.brake > 0.1, lock: p.locked, soft: SUSPENSION[this.setup.tune.suspension].roll, rough: this.rough * 0.5, spin: p.spin, ch: p.chassis, look: -clamp(p.beta, -0.6, 0.6) }, dt); this.car.damage(race.damage, p.speed, this.time); if (this.world.beams[0]) this.world.beams[0].on = 0.34 + 0.33 * (race.damage.lamps[0] + race.damage.lamps[1]);
    this.rivals.forEach((m, i) => { const a = race.rivals[i], q = race.rivalPose(a), vis = Math.hypot(q.x - p.x, q.z - p.z) < 700; m.root.visible = vis; if (vis) m.near(m.root.position.distanceToSquared(this.cam.position)); if (vis) m.pose(q, { steer: clamp(race.track.sample(race.track.kappa, a.s + 6) * 2.5 - a.slide * 0.9, -0.6, 0.6), v: a.v, ax: a.braking ? -7 : a.throttle * 3, ay: a.v * a.v * race.track.sample(race.track.kappa, a.s), brake: a.braking, lock: false, soft: 1.1, rough: 0.15, spin: 0 }, dt); });
  }
  private sparksUnder(f: number) { if (f < 2.2) return; for (let i = 0; i < f * 5; i++) { this.v.set((Math.random() - 0.5) * 1.4, 0.08, (Math.random() - 0.5) * 3.4); this.car.root.localToWorld(this.v); this.world.sparks.emit(this.v.x, this.v.y, this.v.z, this.vel.x * 0.7 + Math.random() * 2 - 1, 0.5 + Math.random() * 1.8, this.vel.z * 0.7 + Math.random() * 2 - 1, 0.012); } }
  private sparksAt(side: number, f: number) { const p = this.car.root, n = Math.min(26, 5 + f * 4); for (let i = 0; i < n; i++) { this.v.set(-side * 0.95, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 3.4); p.localToWorld(this.v); this.world.sparks.emit(this.v.x, this.v.y, this.v.z, this.vel.x * 0.5 + (Math.random() - 0.5) * 5, 1 + Math.random() * 3.5, this.vel.z * 0.5 + (Math.random() - 0.5) * 5, 0.014); } }

  private effects(dt: number, c: Controls) {
    const race = this.race, p = race.player, W = this.world, t = race.track, slide = Math.abs(p.slipR), wet = race.feel.wet, gravel = race.feel.kind === 'gravel', film = race.route.mood.wet;
    const work = clamp((slide - 0.14) * 2.6) * clamp(p.speed / 9) + p.spin * 0.7 + (p.locked ? 0.45 * clamp(p.speed / 8) : 0); for (let i = 0; i < 4; i++) {
      const at = this.car.contact(i, this.v), rear = !this.car.wheels[i].front, w = rear ? work : clamp((Math.abs(p.slipF) - 0.2) * 1.4) * clamp(p.speed / 12) * 0.5; W.skids.mark(i, at.x, at.y + 0.012, at.z, p.heading + p.beta, 0.1, gravel ? 0 : clamp(w * 0.85) * (1 - wet * 0.8) * (1 - film * 0.4));
      const damp01 = Math.max(wet, film * 0.55); if (damp01 > 0.18 && p.speed > 7 && !gravel) W.spray.emit(at, { x: this.vel.x, y: 0, z: this.vel.z }, clamp((p.speed / 34) ** 2 * damp01 * 1.5 + (rear ? work * damp01 * 0.8 : 0)) * (dt * 60));
      if (rear && !gravel && w > 0.12 && damp01 < 0.75) { const rate = w * 46 * dt * (1 - damp01 * 0.8); for (let n = rate; n > Math.random(); n--) W.puffs.emit(at.x + (Math.random() - 0.5) * 0.3, at.y + 0.12, at.z + (Math.random() - 0.5) * 0.3, this.vel.x * 0.22 + (Math.random() - 0.5) * 1.5, 0.5 + Math.random() * 0.8, this.vel.z * 0.22 + (Math.random() - 0.5) * 1.5, 0.45, 2.6 + Math.random() * 1.8, 1.1 + Math.random() * 0.9, clamp(0.14 + w * 0.26, 0, 0.42), this.rubber); }
      if (gravel && p.speed > 5 && Math.random() < dt * 40) W.puffs.emit(at.x, at.y + 0.1, at.z, this.vel.x * 0.3 + Math.random() - 0.5, 0.7 + Math.random(), this.vel.z * 0.3 + Math.random() - 0.5, 0.4, 2.8, 1.3, 0.3 * (1 - film * 0.7), this.dust); }
    race.rivals.forEach((a, i) => { const m = this.rivals[i]; if (!m.root.visible || m.root.position.distanceToSquared(this.cam.position) > 14000) return; const s = Math.abs(a.slide); if (film > 0.2 && a.v > 9) for (const k of [2, 3]) W.spray.emit(m.contact(k, this.v), { x: Math.cos(a.heading) * a.v, y: 0, z: Math.sin(a.heading) * a.v }, clamp((a.v / 36) ** 2 * film * 1.1) * dt * 60); else if (s > 0.2 && Math.random() < dt * 34 * s) { m.contact(Math.random() < 0.5 ? 2 : 3, this.v); W.puffs.emit(this.v.x, this.v.y + 0.1, this.v.z, 0, 0.6, 0, 0.5, 2.6, 1.3, 0.22, this.rubber); } });
    // exhaust: boost flames, and a pop or two when you lift
    this.flame = Math.max(0, this.flame - dt); const tail = (s: number) => { this.v.set(s * 0.44, 0.27 + this.car.def.lift, -this.car.HL - 0.08); return this.car.root.localToWorld(this.v); }, C = Math.cos(p.heading), S = Math.sin(p.heading);
    if (!p.spec.electric && (p.boosting || (p.lift > 0 && race.player.spec.turbo > 0 && Math.random() < dt * 16))) for (const s of [-1, 1]) { const q = tail(s), L = p.boosting ? 0.1 : 0.16; W.sparks.emit(q.x, q.y, q.z, this.vel.x - C * 3, 0.1, this.vel.z - S * 3, L * (0.7 + Math.random() * 0.6), true); }
    void c; void t;
  }

  /** Keeps the game smooth on slower machines: measure, then give up the least visible things first. */
  private watch(dt: number) {
    if (document.hidden || dt >= 0.1) return; this.frames++; this.slow += dt; if (this.slow < 2) return; this.fps = this.frames / this.slow; this.frames = 0; this.slow = 0; if (this.time < 5 || this.fps > 44 || this.stepDown > 4 || this.noStep) return; const L = this.world.look, s = this.stepDown++; if (this.q.lite) { if (s < 3) { this.q.pixels *= 0.72; this.resize(); } return; } if (s === 4) { if (this.fps < 38) this.onTooSlow(); return; }
    if (s === 0) { this.q.pixels = innerWidth * innerHeight * this.dpr ** 2 * 0.65; this.resize(); } else if (s === 1) { L.o.steps = Math.max(6, L.o.steps >> 1); L.o.blur = this.q.blur = 0; } else if (s === 2) { this.q.pixels *= 0.7; this.resize(); L.o.bloom = 0; } else { const sun = this.world.sky.sun; sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null as never; }
  }
  noStep = false; onTooSlow: () => void = () => {};

  // ---------- the lay-by behind the menu
  private yaw = 0;
  park() { const R = this.race, t = R.track, s = t.length * 0.72 - 15, w = t.place(s, t.sample(t.half, s) - 2.1); R.player.reset(w.x, w.z, w.heading + 0.16); R.seat(s, t.sample(t.half, s) - 2.1); R.player.steer = -0.32; R.ps = s; R.pd = t.sample(t.half, s) - 2.1; this.poses(1 / 60); }
  private swaps = 0;
  async swapCar(id: string, look: CarLook) { if (id === this.car.id) { this.car.setLook(look); return; } const turn = ++this.swaps; await loadHero(id); if (turn !== this.swaps) return; this.car.dispose(); this.car = new CarModel(id, look, true, this.race.route.mood.wet); this.car.dirt = 0.22; this.world.scene.add(this.car.root); this.poses(1 / 60); this.world.look.sharp(this.car.root); this.beams(); this.live?.use(this.car.root); }
  showroom(dt: number, drag: { yaw: number; held: boolean }) {
    this.time += dt; this.yaw += (drag.yaw - this.yaw) * damp(dt, 0.1); const c = this.cam, p = this.car.root.position, a = this.race.player.heading - 2.42 + this.yaw + Math.sin(this.time * 0.09) * 0.14, wide = c.aspect > 1.2, d = wide ? 8.3 : 8.6, t = this.race.track, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, q = t.project(x, z, this.race.ps), y = Math.abs(q.d) < 9 ? t.sample(t.y, q.s) : this.world.ground.heightAt(x, z);
    c.position.set(x, Math.max(p.y + 1.35, y + 0.7), z); c.up.set(0, 1, 0); c.lookAt(p.x, p.y + (wide ? 0.30 : 1.5), p.z); c.fov = wide ? 33 : 52; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.world.target.copy(p); this.vel.set(0, 0, 0); this.poses(dt); this.world.update(dt, this.time, this.vel); this.world.look.o.blur = 0; this.r.info.reset(); this.draw();
  }
  dispose() { this.live?.dispose(); this.car?.dispose(); this.rivals.forEach((m) => m.dispose()); this.world.dispose(); }
}
