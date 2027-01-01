// WORLD: assembles one route: sky, ground, road, roadside, plants, weather and the camera pass.
import * as THREE from 'three';
import { Drifting } from '../render/drift';
import { Lamps, type Beam } from '../render/night';
import { softRadius, useSoft } from '../render/soft';
import { clamp, lerp, rng, smoothstep } from '../core/math';
import { Look } from '../kit/look.js';
import { LiteLook, mode } from '../render/lite';
import { Birds, MistBanks, Puffs, Rain, Skids, Sparks } from '../render/effects';
import type { Mood } from '../data/routes';
import type { Quality } from '../render/quality';
import { loadSky, makeSky, type Sky } from '../render/sky';
import { loadSurfaces } from '../render/textures';
import type { Race } from '../sim/race';
import { buildGround, type GroundInfo } from './ground';
import { loadKit } from './kit';
import { Life } from './life';
import { blow, Lines } from './lines';
import { loadFlora, Plants } from './plants';
import { buildRocks } from './rocks';
import { buildRoad } from './road';
import { Roadside } from './roadside';
import { Spray } from '../kit/look.js';

/** Colour grade per mood: where the shadows lean, where the lights lean. */
function gradeOf(m: Mood, night: boolean) {
  if (night) return { lift: [0.0, 0.004, 0.018], gain: [1.02, 1.0, 1.03], shadow: [-0.014, 0.0, 0.040], high: [0.030, 0.008, -0.030] };
  if (m.rain > 0) return { lift: [0.0, 0.006, 0.010], gain: [0.985, 1.0, 1.015], shadow: [-0.014, 0.004, 0.018], high: [0.004, 0.004, 0.0] };
  if (m.cover > 0.6) return { lift: [0.0, 0.003, 0.004], gain: [1.02, 1.015, 0.985], shadow: [-0.012, 0.006, 0.010], high: [0.014, 0.006, -0.012] };
  return { lift: [0.0, 0.0, 0.008], gain: [1.045, 1.01, 0.965], shadow: [-0.020, 0.000, 0.026], high: [0.022, 0.006, -0.022] };
}
export class World {
  scene = new THREE.Scene(); sky!: Sky; ground!: GroundInfo; side!: Roadside; plants!: Plants; look!: Look; rain: Rain | null = null; mist!: MistBanks; puffs!: Puffs; skids!: Skids; sparks!: Sparks; spray!: Spray; birds: Birds | null = null; drifting!: Drifting; lamps!: Lamps; beams: Beam[] = []; lines!: Lines; life!: Life; rocks!: ReturnType<typeof buildRocks>; private white = new THREE.Color('#ffffff'); private galleries: [number, number][] = []; private flash = 0; private nextFlash = 9; private inside = 0;
  onThunder: (delay: number) => void = () => {};
  constructor(readonly r: THREE.WebGLRenderer, readonly race: Race, readonly cam: THREE.PerspectiveCamera, readonly q: Quality) {}

  async build(tick: (p: number, what: string) => Promise<void>) {
    const { r, race, scene, q } = this, t = race.track, m = t.def.mood; mode.lite = q.lite; mode.pom = q.pom; useSoft(q.soft); const night = !!t.def.night;
    await tick(0.02, 'Painting the sky'); this.sky = makeSky(r, scene, m, t.def.seed, { size: q.shadow, range: q.range }, q.sky, await loadSky(t.def.id), night); if (q.soft) this.sky.sun.shadow.radius = softRadius(m.cover > 0.75 ? 3.4 : 2.2); await tick(0.05, 'Unpacking the workshop'); await Promise.all([loadSurfaces(r), loadKit(), loadFlora()]);
    await tick(0.08, 'Raising the escarpment'); this.ground = await buildGround(r, race.field, (p) => tick(0.08 + p * 0.5, 'Raising the escarpment'), q.planar); scene.add(this.ground.group);
    await tick(0.6, 'Laying tarmac'); const road = buildRoad(r, t, race.surface); scene.add(road.group); this.aim = road.aim;
    await tick(0.66, 'Building the villages'); this.side = new Roadside(r, race, this.ground.heightAt); this.side.build(); scene.add(this.side.group);
    await tick(0.76, 'Planting the forest'); this.plants = new Plants(r, race.field, this.ground.heightAt, this.side.blocked, q); this.plants.setSun(this.sky.sun.dir, this.sky.sun.color, m.sunPower); scene.add(this.plants.group);
    this.rocks = buildRocks(r, race, this.ground.heightAt, this.side.blocked); scene.add(this.rocks.group); this.lines = new Lines(race, this.ground.heightAt, this.side.blocked); scene.add(this.lines.group); this.life = new Life(race, this.ground.heightAt, this.lines, q.id === 'low' ? 0.34 : 1); scene.add(this.life.group);
    await tick(0.9, 'Calling the weather');
    const sun = this.sky.sun.color.clone().multiplyScalar(m.sunPower * 0.42), air = new THREE.Color(m.horizon).multiplyScalar(0.62 * m.light); this.puffs = new Puffs(scene, q.puffs, this.sky.sun.dir, sun, air); this.skids = new Skids(scene); this.sparks = new Sparks(scene); this.spray = new Spray(scene, { sun: this.sky.sun, max: Math.round(q.puffs * 1.5) }); if (!night) this.birds = new Birds(scene); this.drifting = new Drifting(scene, m, q.drift, { night, forest: t.def.forest, fireflies: t.def.id === 'chorla' }, { dir: this.sky.sun.dir, color: this.sky.sun.color });
    if (m.rain > 0) this.rain = new Rain(scene, q.rain);
    const R = rng(t.def.seed + 90), spots: { x: number; y: number; z: number; s: number }[] = []; const dens = smoothstep(0.0025, 0.008, Math.max(...m.fog)); for (let s = 120; s < t.length; s += lerp(95, 30, dens)) { const side = R() < 0.5 ? -1 : 1, p = t.place(s, side * (9 + R() * 46)), y = this.ground.heightAt(p.x, p.z); spots.push({ x: p.x, y: Math.max(y, p.y - 9) + 2.5 + R() * 3, z: p.z, s: 9 + R() * 12 }); } this.mist = new MistBanks(scene, spots, new THREE.Color(m.horizon).lerp(new THREE.Color('#ffffff'), 0.2).multiplyScalar(0.72 * m.light), 0.12 + 0.34 * dens);
    for (const l of t.def.landmarks) if (l.kind === 'gallery') this.galleries.push([l.at * t.length - (l.size ?? 60) / 2, l.at * t.length + (l.size ?? 60) / 2]);
    if (q.lite) this.look = new LiteLook(r, scene, this.cam, m, night) as unknown as Look; else this.look = new Look(r, scene, this.cam, { lamp: this.sky.sun, samples: q.samples, steps: q.steps, cones: night ? q.cones : 0, aoTaps: q.aoTaps, grade: gradeOf(m, night), taps: q.taps, mirror: q.mirror, ao: q.ao, aoSize: 0.8, fog: m.fog[0], fogTop: m.fogTop, fogColor: m.fogTint, exposure: m.exposure * (night ? 1 : 1.14), eye: night ? 0 : 1, fill: night ? 0.5 : null, contrast: night ? 1.3 : 1.4, saturation: 1.3, bloom: q.bloom, warm: m.warm, vignette: night ? 0.34 : 0.26, grain: q.id === 'low' ? 0.015 : 0.03, flare: night ? 0 : m.cover > 0.75 ? 0 : 0.6, shaft: m.cover > 0.75 ? 0.45 : 0.62 });
    this.lamps = new Lamps(scene, this.look, night, { beams: night ? q.beams : 0, pool: q.lite && !night ? 0 : q.pool, cones: q.cones, shadow: q.beamShadow }); for (const s of this.side.spots) if (s.kind === 'lamp') this.lamps.add(s.pos, s.size > 1.2 ? '#ff9a3c' : s.size < 0.9 ? '#ffe2b0' : '#ffbe6a', s.size, s.size > 1.2 ? 0.5 : 0); for (const p of this.lines.lamps) this.lamps.add(p, '#ffc27a', 2.2); this.lamps.ready(night ? 24 : 0);
    await tick(0.94, 'Warming the tyres');
  }

  update(dt: number, time: number, vel: THREE.Vector3) {
    const q0 = this.q;
    const t = this.race.track, m = t.def.mood, s = this.race.ps, u = clamp(s / t.length), cam = this.cam.position; this.sky.follow(this.target); this.aim(s); this.ground.water.time.value = time; this.side.update(time, dt); this.plants.update(cam, time, m.rain ? 1.9 : 1); this.mist.update(time); this.birds?.update(time, cam); this.drifting.update(time, cam, t.sample(t.y, s)); if (!q0.lite || t.def.night) this.lamps.update(time, dt, this.cam, this.beams); this.rocks.update(cam); blow(time, dt, m.rain ? 1.9 : 1); { const p = this.race.player; this.life.update(time, dt, p.x, p.z, p.speed); }
    const f = u < 0.5 ? lerp(m.fog[0], m.fog[1], smoothstep(0, 0.5, u)) : lerp(m.fog[1], m.fog[2], smoothstep(0.5, 0.95, u)); this.look.o.fog = f * (this.q.lite ? 0.8 : 0.6); this.look.o.floor = t.sample(t.y, s) - 6;
    const inG = this.galleries.some(([a, b]) => s > a && s < b) ? 1 : 0; this.inside += (inG - this.inside) * Math.min(1, dt * 3); if (this.rain) this.rain.update(dt, vel, m.rain * (1 - this.inside));
    // lightning on monsoon routes: two quick flashes, thunder later
    if (m.rain > 0) { this.nextFlash -= dt; if (this.nextFlash < 0) { this.nextFlash = 13 + Math.random() * 20; this.flash = 0.3; this.onThunder(0.9 + Math.random() * 2.5); } this.flash = Math.max(0, this.flash - dt); const k = this.flash > 0.24 || (this.flash > 0.08 && this.flash < 0.15) ? 1 : 0; this.scene.backgroundIntensity = 1 + k * 1.7; this.scene.environmentIntensity = (this.q.lite ? 0.55 : 1) + k * 1.3; }
    for (const q of this.side.spots) { const d = q.pos.distanceTo(cam); if (d > 190) continue; if (q.kind === 'mist' && Math.random() < dt * 16) this.puffs.emit(q.pos.x + (Math.random() - 0.5) * 7 * q.size, q.pos.y, q.pos.z + (Math.random() - 0.5) * 7 * q.size, Math.random() - 0.5, 1.2 + Math.random(), Math.random() - 0.5, 1.2, 5 + 2 * q.size, 2.6, 0.2, this.white); if (q.kind === 'smoke' && Math.random() < dt * 5) this.puffs.emit(q.pos.x, q.pos.y, q.pos.z, 0.2, 0.9, 0.1, 0.25, 1.9, 3.2, 0.16, this.white); }
    this.puffs.update(dt, 0.7, 0.4); this.spray.update(dt); this.sparks.update(dt);
  }
  /** Mirror picture of the lake; call just before drawing. */
  reflect() { if (this.q.planar) this.ground.water.reflect(this.r, this.scene, this.cam, [this.lines.group]); }
  target = new THREE.Vector3(); private aim: (s: number) => void = () => {};
  dispose() { this.ground?.water.dispose(); this.sky.dispose(); this.look.dispose(); this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose(); if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); const L = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []; for (const a of L) a.dispose(); }); this.scene.clear(); }
}
