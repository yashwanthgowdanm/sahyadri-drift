// PHOTO MODE: the race stands still, you walk round it with a camera. Then, if the graphics card is up to it, the picture is
// path traced: thousands of light paths per point, real depth of field, soft shadows and glass.
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Game } from '../game';
import { h } from '../ui/dom';
import type { Tracer } from './tracer';

const LOOKS: [string, string][] = [['As driven', 'none'], ['Warm print', 'sepia(.22) saturate(1.18) contrast(1.04)'], ['Cold morning', 'hue-rotate(-8deg) saturate(.82) brightness(1.02) contrast(1.06)'], ['Black and white', 'grayscale(1) contrast(1.16)'], ['Faded slide', 'contrast(.88) saturate(.8) brightness(1.08) sepia(.1)']];
const STOPS = [0, 16, 11, 8, 5.6, 4, 2.8, 2, 1.4];
export class Photo {
  readonly el: HTMLElement; private yaw = 0; private pitch = 0.16; private dist = 6.5; private at = new THREE.Vector3(); private mm = 50; private stop = 0; private light = 1; private look = 0; private tracer: Tracer | null = null; private busy = false; private dirty = true; private note: HTMLElement; private go: HTMLButtonElement; private expo: number; private off: (() => void)[] = []; private fov0: number;
  constructor(private game: Game, private canvas: HTMLCanvasElement, private done: () => void) {
    const p = game.car.root.position; this.fov0 = game.cam.fov; this.at.set(p.x, p.y + 0.65, p.z); const d = game.cam.position.clone().sub(this.at); this.yaw = Math.atan2(d.z, d.x); this.dist = clamp(d.length(), 3, 14); this.pitch = clamp(Math.asin(d.y / d.length()), -0.05, 1.2); this.expo = this.exposure; game.world.look.o.blur = 0;
    const slide = (name: string, min: number, max: number, step: number, v: number, f: (v: number) => string) => { const out = h('output', null, f(v)), i = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(v), 'aria-label': name }) as HTMLInputElement; i.addEventListener('input', () => (out.textContent = f(+i.value))); return h('label.row', null, h('span', null, name), i, out); };
    this.note = h('p.note', { role: 'status' }, 'Drag to walk round, wheel or pinch to come closer, shift-drag to move the aim.'); this.go = h('button.go', { onclick: () => void this.trace() }, 'Trace the light') as HTMLButtonElement;
    const looks = h('div.looks', { role: 'radiogroup', 'aria-label': 'Look' }, ...LOOKS.map(([n], i) => h('button', { role: 'radio', 'aria-checked': String(i === 0), onclick: (e: Event) => { this.look = i; canvas.style.filter = LOOKS[i][1]; for (const b of Array.from((e.currentTarget as HTMLElement).parentElement!.children)) b.setAttribute('aria-checked', String(b === e.currentTarget)); } }, n)));
    this.el = h('section.photo', { 'aria-label': 'Photo mode' }, h('div.panel', null, h('h2', null, 'Photo'), slide('Lens', 18, 135, 1, 50, (v) => { this.mm = v; this.changed(); return `${v} mm`; }), slide('Aperture', 0, STOPS.length - 1, 1, 0, (v) => { this.stop = STOPS[v]; this.changed(); return v ? `f/${STOPS[v]}` : 'all sharp'; }), slide('Brightness', -1.5, 1.5, 0.1, 0, (v) => { this.light = 2 ** v; this.exposure = this.expo * this.light; this.dirty = true; return `${v > 0 ? '+' : ''}${v.toFixed(1)} EV`; }), looks, this.note, h('div.stack', null, this.go, h('button.alt', { onclick: () => this.save() }, 'Save picture'), h('button.alt', { onclick: () => this.leave() }, 'Back to the race'))));
    const pts = new Map<number, [number, number]>(); let pinch = 0; const on = (t: EventTarget, k: string, f: (e: never) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener)); };
    on(canvas, 'pointerdown', (e: PointerEvent) => { pts.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); }); const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; }; on(canvas, 'pointerup', up); on(canvas, 'pointercancel', up);
    on(canvas, 'pointermove', (e: PointerEvent) => { const q = pts.get(e.pointerId); if (!q) return; const dx = e.clientX - q[0], dy = e.clientY - q[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], D = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.dist = clamp((this.dist * pinch) / D, 1.6, 30); pinch = D; } else if (e.shiftKey || e.buttons === 2) { const k = this.dist * 0.0013; this.at.x += Math.sin(this.yaw) * dx * k; this.at.z -= Math.cos(this.yaw) * dx * k; this.at.y += dy * k; const c = game.car.root.position; this.at.sub(c).clampLength(0, 5).add(c); } else { this.yaw += dx * 0.006; this.pitch = clamp(this.pitch + dy * 0.005, -0.12, 1.45); } this.changed(); });
    on(canvas, 'wheel', (e: WheelEvent) => { e.preventDefault(); this.dist = clamp(this.dist * Math.exp(e.deltaY * 0.001), 1.6, 30); this.changed(); }, { passive: false });
  }
  private get exposure() { return this.game.q.lite ? this.game.r.toneMappingExposure : this.game.world.look.o.exposure; }
  private set exposure(v: number) { if (this.game.q.lite) this.game.r.toneMappingExposure = v; else this.game.world.look.o.exposure = v; }
  private changed() { this.dirty = true; }
  private aim() { const c = this.game.cam, p = this.pitch, x = this.at.x + Math.cos(this.yaw) * Math.cos(p) * this.dist, z = this.at.z + Math.sin(this.yaw) * Math.cos(p) * this.dist, t = this.game.race.track, q = t.project(x, z, this.game.race.ps, 40), y = Math.abs(q.d) < t.sample(t.half, q.s) + 1.5 ? t.height(q.s, q.d) : this.game.world.ground.heightAt(x, z); c.position.set(x, Math.max(this.at.y + Math.sin(p) * this.dist, y + 0.18), z); c.up.set(0, 1, 0); c.lookAt(this.at); c.fov = (2 * Math.atan(12 / this.mm) * 180) / Math.PI; c.updateProjectionMatrix(); c.updateMatrixWorld(true); }

  private async trace() {
    if (this.busy) return; if (this.tracer) { this.tracer.dispose(); this.tracer = null; this.go.textContent = 'Trace the light'; this.note.textContent = 'Back to the live picture.'; this.dirty = true; return; }
    this.busy = true; this.go.disabled = true; const say = async (s: string) => { this.note.textContent = s + ' …'; await new Promise((r) => setTimeout(r, 30)); }; let t: Tracer | null = null;
    try { await say('Fetching the path tracer'); const { Tracer } = await import('./tracer'); t = new Tracer(this.game); this.aim(); await t.build(this.game.q.lite ? 45 : 80, say); this.tracer = t; this.dirty = true; this.go.textContent = 'Stop tracing'; this.note.textContent = 'Getting the card ready. The first picture can take a minute.'; } catch (e) { console.error(e); t?.dispose(); this.note.textContent = 'This graphics card could not trace the scene. The live picture still works, and you can save it.'; }
    this.busy = false; this.go.disabled = false;
  }
  private shown = -1;
  update() {
    if (this.busy) return; const T = this.tracer; if (this.dirty) { this.aim(); if (T) T.follow(this.game.cam.fov, this.dist, this.stop); this.shown = -1; }
    if (T) { this.game.r.toneMappingExposure = this.expo * this.light; T.step(); const n = T.samples; if (n !== this.shown && !T.compiling) { this.shown = n; this.note.textContent = n < 1 ? 'Tracing …' : n < 60 ? `${n} passes. Grain fades as more light arrives.` : `${n} passes. Ready to save, or wait for more.`; } } else if (this.dirty) { const g = this.game; g.world.look.prev = null; g.still(); }
    this.dirty = false;
  }
  private save() {
    const c = this.canvas; if (this.tracer) this.tracer.step(); else this.game.still(); const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d')!; g.filter = LOOKS[this.look][1]; g.drawImage(c, 0, 0); g.filter = 'none'; o.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `sahyadri-drift-${this.game.race.route.id}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); this.note.textContent = `Saved ${o.width} by ${o.height} pixels.`; }, 'image/png');
  }
  leave() { if (this.busy) return; this.tracer?.dispose(); this.tracer = null; this.off.forEach((f) => f()); this.canvas.style.filter = ''; this.exposure = this.expo; const g = this.game; g.cam.fov = this.fov0; g.cam.updateProjectionMatrix(); g.rig.snap(); this.el.remove(); this.done(); }
}
