// TOUCH: on-screen controls, shown only on devices that are touched.
import type { Input } from '../core/input';
import type { Action } from '../core/storage';
import { clamp } from '../core/math';
import { h } from './dom';
export class Touch {
  el = h('div.touch'); private ok = matchMedia('(pointer: coarse)').matches;
  constructor(private input: Input, act: (a: Action) => void) {
    const t = input.touch, knob = h('i'), steer = h('div.t-steer', null, knob), id = { v: -1 }, move = (e: PointerEvent) => { const r = steer.getBoundingClientRect(), x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1); t.steer = clamp(x * 1.25, -1, 1); knob.style.transform = `translateX(${x * 70}px)`; };
    steer.addEventListener('pointerdown', (e) => { id.v = e.pointerId; steer.setPointerCapture(e.pointerId); move(e); }); steer.addEventListener('pointermove', (e) => { if (e.pointerId === id.v) move(e); }); const end = () => { id.v = -1; t.steer = 0; knob.style.transform = ''; }; steer.addEventListener('pointerup', end); steer.addEventListener('pointercancel', end);
    const hold = (cls: string, label: string, f: (on: boolean) => void) => { const b = h(`div.${cls}` as 'div', null, label), up = () => { f(false); b.classList.remove('held'); }; b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); f(true); b.classList.add('held'); }); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); return b; }, tap = (cls: string, label: string, a: Action) => { const b = h(`div.${cls}` as 'div', null, label); b.addEventListener('pointerdown', () => act(a)); return b; };
    this.el.append(steer, hold('t-gas', 'GAS', (v) => (t.gas = v ? 1 : 0)), hold('t-brake', 'BRAKE', (v) => (t.brake = v ? 1 : 0)), hold('t-hand', 'DRIFT', (v) => (t.hand = v ? 1 : 0)), hold('t-boost', 'BOOST', (v) => (t.boost = v)), tap('t-pause', 'II', 'pause'), tap('t-cam', 'CAM', 'camera'));
    addEventListener('touchstart', () => { if (!this.ok) { this.ok = true; if (this.want) this.show(true); } }, { passive: true });
  }
  private want = false;
  show(v: boolean) { this.want = v; const on = v && this.ok; this.el.classList.toggle('on', on); this.input.touch.on = on; document.body.classList.toggle('touching', on); }
}
