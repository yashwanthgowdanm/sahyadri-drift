// INPUT: keyboard (rebindable), gamepad and touch, all turned into the same smooth controls.
import type { Controls } from '../sim/vehicle';
import { clamp } from './math';
import { save, type Action } from './storage';

export class Input {
  private down = new Set<string>(); private steer = 0; touch = { on: false, steer: 0, gas: 0, brake: 0, hand: 0, boost: false }; onAction: (a: Action) => void = () => {}; capture: ((code: string) => void) | null = null; enabled = true; private padWas: boolean[] = [];
  constructor() {
    addEventListener('keydown', (e) => { if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; } const t = e.target as HTMLElement; if (/INPUT|SELECT|TEXTAREA/.test(t?.tagName) && e.code !== 'Escape') return; if (this.enabled && Object.values(save.keys).some((k) => k.includes(e.code))) e.preventDefault(); if (!e.repeat) { this.down.add(e.code); for (const a of ['camera', 'reset', 'pause', 'mute'] as Action[]) if (save.keys[a].includes(e.code)) this.onAction(a); } });
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => this.down.clear());
  }
  private held(a: Action) { return save.keys[a].some((k) => this.down.has(k)); }
  /** Keys are on or off; hands are not. Steering builds up, returns faster, and gets calmer at speed. */
  read(dt: number, speed: number): Controls {
    const key = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0); let gas = this.held('up') ? 1 : 0, brake = this.held('down') ? 1 : 0, hand = this.held('handbrake') ? 1 : 0, boost = this.held('boost'), analog: number | null = null;
    if (this.touch.on) { analog = this.touch.steer; gas = Math.max(gas, this.touch.gas); brake = Math.max(brake, this.touch.brake); hand = Math.max(hand, this.touch.hand); boost ||= this.touch.boost; }
    const pad = navigator.getGamepads?.().find((p) => p && p.connected && p.axes.length >= 2);
    if (pad) { const x = pad.axes[0], dead = Math.abs(x) < 0.12 ? 0 : (x - Math.sign(x) * 0.12) / 0.88, b = (i: number) => pad.buttons[i]?.value ?? 0; if (dead) analog = Math.sign(dead) * Math.abs(dead) ** 1.4; gas = Math.max(gas, b(7)); brake = Math.max(brake, b(6)); hand = Math.max(hand, b(0)); boost ||= b(2) > 0.5 || b(5) > 0.5; const edge: [number, Action][] = [[3, 'camera'], [1, 'reset'], [9, 'pause']]; for (const [i, a] of edge) { const on = b(i) > 0.5; if (on && !this.padWas[i]) this.onAction(a); this.padWas[i] = on; } }
    if (key || analog === null) { const rate = key === 0 ? 7.5 : Math.sign(key) !== Math.sign(this.steer) && this.steer ? 9 : 4.6 - clamp(speed / 60) * 1.6; const d = key - this.steer; this.steer += clamp(d, -rate * dt, rate * dt); } else this.steer += (analog - this.steer) * clamp(dt * 16);
    return { steer: this.steer, throttle: gas, brake, handbrake: hand, boost };
  }
  clear() { this.down.clear(); this.steer = 0; }
  rumble(ms: number, strength: number) { const pad = navigator.getGamepads?.().find((p) => p && p.connected) as (Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): void } }) | undefined; try { pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }); } catch { /* not supported */ } if (this.touch.on) navigator.vibrate?.(Math.min(40, ms * 0.5)); }
}
export const keyName = (c: string) => ({ Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', ControlLeft: 'L Ctrl', Enter: 'Enter' })[c] ?? c.replace(/^Key|^Digit/, '');
