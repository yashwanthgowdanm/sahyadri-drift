// HUD: speed, rev arc, boost, drift chain, place, splits, map and the climb profile. Plain DOM and two small canvases.
import { clamp, DEG, formatTime, smoothstep } from '../core/math';
import { recordKey, save } from '../core/storage';
import type { Race, RaceEvent } from '../sim/race';
import { LINK_TIME } from '../sim/drift';
import { h } from './dom';

export class Hud {
  el: HTMLElement; private q: Record<string, HTMLElement> = {}; private tach: HTMLCanvasElement; private map: HTMLCanvasElement; private prof: HTMLCanvasElement; private bg: HTMLCanvasElement; private pbg: HTMLCanvasElement; private car: HTMLCanvasElement; private towT = 0; private fit = { x: 0, z: 0, k: 1, kz: 1, ox: 0, oz: 0 }; private t = 0; private toastT = 0; private bankT = 0; private ratio = Math.min(2, devicePixelRatio || 1); private lastList = '';
  constructor(private race: Race) {
    const r = (k: string, tag = 'div', text = '') => (this.q[k] = h(`${tag as 'div'}.${k}`, null, text)); this.tach = h('canvas', { width: 300 * this.ratio, height: 210 * this.ratio }); this.map = h('canvas.map', { width: 190 * this.ratio, height: 130 * this.ratio }); this.car = h('canvas.carbox', { width: 74 * this.ratio, height: 104 * this.ratio }); this.prof = h('canvas', { width: 560 * this.ratio, height: 46 * this.ratio });
    this.el = h('div.hud', { 'aria-hidden': 'true' },
      h('div.hud-tl', null, h('div.place-row', null, r('place', 'b'), r('of', 'span')), r('board')),
      h('div.hud-top', null, this.prof, h('div.prof-ends', null, h('span', null, race.route.from), h('span', null, race.route.to))),
      h('div.hud-tr', null, r('clock'), r('splits'), r('bestline')),
      h('div.hud-mid', null, r('drift'), r('toast')), r('big'),
      h('div.hud-bl', null, this.map, this.car), h('div.hud-br', null, this.tach, h('div.speedo', null, r('speed', 'b'), r('unit', 'span', save.settings.units)), r('gear'), h('div.boost', null, r('fill'), h('span', null, 'BOOST'))));
    this.q.drift.append(r('angle', 'span'), r('points', 'b'), r('mult', 'i'), h('div.chain', null, r('timer'))); this.bg = document.createElement('canvas'); this.bg.width = this.map.width; this.bg.height = this.map.height; this.pbg = document.createElement('canvas'); this.pbg.width = this.prof.width; this.pbg.height = this.prof.height; this.drawStatic();
    const b = save.records[recordKey(race.route.id, race.player.spec.cls)]; this.q.bestline.textContent = b?.time ? `Best ${formatTime(b.time)}` : 'No time set yet';
  }
  private drawStatic() {
    const t = this.race.track, g = this.bg.getContext('2d')!, W = this.bg.width, H = this.bg.height, p = 12 * this.ratio; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < t.n; i++) { a = Math.min(a, t.x[i]); b = Math.max(b, t.x[i]); c = Math.min(c, t.z[i]); d = Math.max(d, t.z[i]); }
    const k = (W - 2 * p) / (b - a), kz = Math.min((H - 2 * p) / Math.max(60, d - c), k * 2.4); this.fit = { x: a, z: c, k, kz, ox: p, oz: H - p - (d - c) * kz }; const line = (w: number, s: string) => { g.strokeStyle = s; g.lineWidth = w * this.ratio; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let i = 0; i < t.n; i += 3) g.lineTo(...this.xy(t.x[i], t.z[i])); g.stroke(); }; line(5.5, 'rgba(8,14,12,.7)'); line(2.6, '#f1ead9'); const f = t.place(t.finishS, 0); g.fillStyle = '#f0b51c'; const [fx, fy] = this.xy(f.x, f.z); g.fillRect(fx - 3.5 * this.ratio, fy - 3.5 * this.ratio, 7 * this.ratio, 7 * this.ratio);
    const q = this.pbg.getContext('2d')!; q.beginPath(); q.moveTo(0, this.pbg.height); for (let i = 0; i <= 140; i++) q.lineTo((i / 140) * this.pbg.width, this.py((i / 140) * t.length)); q.lineTo(this.pbg.width, this.pbg.height); q.closePath(); q.fillStyle = 'rgba(241,234,217,.26)'; q.fill();
    q.strokeStyle = 'rgba(8,14,12,.55)'; q.lineWidth = 1 * this.ratio; for (const s of t.sectors) { const x = (s / t.length) * this.pbg.width; q.beginPath(); q.moveTo(x, this.py(s)); q.lineTo(x, this.pbg.height); q.stroke(); }
  }
  private xy(x: number, z: number): [number, number] { const f = this.fit; return [f.ox + (x - f.x) * f.k, f.oz + (z - f.z) * f.kz]; }
  private py(s: number) { const t = this.race.track, y = t.sample(t.y, s), lo = t.y[0], hi = t.y[t.n - 1] + 6; return this.pbg.height - 4 * this.ratio - ((y - lo) / (hi - lo)) * (this.pbg.height - 12 * this.ratio); }

  event(e: RaceEvent) {
    if (e.type === 'count') this.big(String(e.n), 'n'); if (e.type === 'go') this.big('GO', 'go'); if (e.type === 'bank') { this.q.drift.classList.remove('lost'); this.toast(`+${e.points.toLocaleString()}${e.clean ? '  clean' : ''}`, 'good'); this.bankT = 0.5; } if (e.type === 'lost') { this.toast(`Chain broken  −${e.points.toLocaleString()}`, 'bad'); }
    if (e.type === 'sector') { const b = save.records[recordKey(this.race.route.id, this.race.player.spec.cls)]?.splits?.[e.i]; const d = b ? e.time - b : 0; this.toast(`Sector ${e.i + 1}  ${formatTime(e.time)}${b ? `  ${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}` : ''}`, b && d > 0 ? 'bad' : 'good', 2.6); this.q.splits.append(h('div', null, `S${e.i + 1} ${formatTime(e.time)}`, b ? h('i' + (d < 0 ? '.good' : '.bad') as 'i', null, `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`) : null)); }
    if (e.type === 'land' && e.air > 0.28) this.toast(`Airborne  ${e.air.toFixed(2)} s`, 'good'); if (e.type === 'boostReady') this.toast('Boost full', 'good'); if (e.type === 'reset') this.toast('Back on the road', ''); if (e.type === 'place') { this.q.place.classList.remove('up', 'dn'); void this.q.place.offsetWidth; this.q.place.classList.add(e.up ? 'up' : 'dn'); }
  }
  big(s: string, cls = '') { const b = this.q.big; b.className = 'big'; void b.offsetWidth; b.textContent = s; b.className = `big show ${cls}`; }
  toast(s: string, cls = '', t = 1.6) { this.q.toast.textContent = s; this.q.toast.className = `toast show ${cls}`; this.toastT = t; }

  update(dt: number) {
    const R = this.race, p = R.player, t = R.track, d = R.drift, Q = this.q; this.t += dt; const mph = save.settings.units === 'mph', v = Math.abs(p.vx) * (mph ? 2.237 : 3.6); Q.speed.textContent = String(Math.round(v)); Q.gear.textContent = p.reversing ? 'R' : R.phase === 'grid' ? 'N' : p.spec.electric ? 'D' : String(p.gear);
    Q.fill.style.transform = `scaleX(${d.boost.toFixed(3)})`; Q.fill.classList.toggle('full', d.boost > 0.97); Q.fill.classList.toggle('use', p.boosting); this.dial(p.rpm / p.spec.redline, p.spec.redline);
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) Q.toast.className = 'toast'; this.bankT = Math.max(0, this.bankT - dt);
    const on = d.chain > 0; Q.drift.classList.toggle('on', on); if (on) { Q.angle.textContent = `${Math.round(Math.abs(d.angle) / DEG)}°`; Q.points.textContent = Math.round(d.chain).toLocaleString(); Q.mult.textContent = `×${d.mult.toFixed(1).replace('.0', '')}`; Q.timer.style.transform = `scaleX(${clamp(d.active ? 1 : d.grace / LINK_TIME)})`; }
    if (this.t < 0.066) return; this.t = 0; Q.place.textContent = String(R.place); Q.of.textContent = `/${R.total}`; Q.clock.textContent = formatTime(R.phase === 'done' ? R.finishTime : R.time);
    const all = [{ n: 'You', s: R.ps, me: true, f: R.phase === 'done' ? R.finishTime : Infinity, v: p.speed }, ...R.rivals.map((r) => ({ n: r.rival.name.split(' ')[0], s: r.s, me: false, f: r.finished, v: r.v }))].sort((a, b) => (a.f !== b.f ? a.f - b.f : b.s - a.s)), me = all.findIndex((a) => a.me), from = clamp(me - 2, 0, Math.max(0, all.length - 5)), key = all.slice(from, from + 5).map((a) => { const gap = (a.s - R.ps) / Math.max(12, p.speed); return `${a.n}|${a.me ? '' : a.f < Infinity ? 'fin' : (gap > 0 ? '−' : '+') + Math.abs(gap).toFixed(1)}`; }).join(';');
    if (key !== this.lastList) { this.lastList = key; Q.board.replaceChildren(...key.split(';').map((k, i) => { const [n, g] = k.split('|'); return h(n === 'You' ? 'div.me' as 'div' : 'div', null, h('span', null, String(from + i + 1)), n, h('i', null, g)); })); }
    this.carState(); this.towT = R.tow > 0.35 ? this.towT + 0.07 : 0; if (this.towT > 0.8 && this.towT < 0.9 && this.toastT <= 0) this.toast('In the tow', '', 1);
    const g = this.map.getContext('2d')!; g.clearRect(0, 0, this.map.width, this.map.height); g.drawImage(this.bg, 0, 0); const dot = (x: number, z: number, r: number, c: string) => { const [a, b] = this.xy(x, z); g.beginPath(); g.arc(a, b, r * this.ratio, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = '#0c1311'; g.lineWidth = 1.2 * this.ratio; g.stroke(); }; for (const r of R.rivals) { const w = t.place(r.s, r.d); dot(w.x, w.z, 2.9, r.rival.base); } dot(p.x, p.z, 4.8, '#f0b51c');
    const q = this.prof.getContext('2d')!; q.clearRect(0, 0, this.prof.width, this.prof.height); q.drawImage(this.pbg, 0, 0); q.save(); q.beginPath(); q.rect(0, 0, (R.ps / t.length) * this.prof.width, this.prof.height); q.clip(); q.globalCompositeOperation = 'source-atop'; q.fillStyle = '#f0b51c'; q.fillRect(0, 0, this.prof.width, this.prof.height); q.restore(); const pd = (s: number, r: number, c: string) => { q.beginPath(); q.arc(clamp(s / t.length) * this.prof.width, this.py(s), r * this.ratio, 0, 7); q.fillStyle = c; q.fill(); q.strokeStyle = '#0c1311'; q.lineWidth = 1.2 * this.ratio; q.stroke(); }; for (const r of R.rivals) pd(r.s, 2.8, r.rival.base); pd(R.ps, 4.6, '#fff4d2');
  }
  /** The car from above: each tyre takes the colour of its heat and the width of its load, bent ends turn red. */
  private carState() {
    const p = this.race.player, D = this.race.damage, c = this.car, g = c.getContext('2d')!, k = this.ratio, W = c.width, H = c.height, heat = (t: number) => (t < 50 ? '#7db4d8' : t < 118 ? '#f1ead9' : t < 145 ? '#f0b51c' : '#ff5a34'); g.clearRect(0, 0, W, H); g.lineJoin = 'round';
    const body = (y0: number, y1: number, r: number, on: number) => { g.beginPath(); g.roundRect(W * 0.3, y0 * H, W * 0.4, (y1 - y0) * H, r * k); g.fillStyle = on > 0.66 ? '#c8331f' : on > 0.2 ? '#d9822b' : 'rgba(241,234,217,.55)'; g.fill(); }; body(0.08, 0.3, 8, Math.max(D.loose.hood, D.loose.bumperF)); body(0.32, 0.68, 3, D.total * 0.6); body(0.7, 0.92, 6, Math.max(D.loose.bumperR, D.loose.wing));
    const load = p.chassis.load; for (let i = 0; i < 4; i++) { const w = (5 + 5 * clamp(load[i], 0, 2)) * k, x = (i % 2 ? 0.17 : 0.83) * W, y = (i < 2 ? 0.25 : 0.76) * H; g.fillStyle = 'rgba(8,14,12,.6)'; g.beginPath(); g.roundRect(x - w / 2 - k, y - 12 * k, w + 2 * k, 24 * k, 3 * k); g.fill(); g.fillStyle = heat(p.tyre[i < 2 ? 0 : 1]); g.beginPath(); g.roundRect(x - w / 2, y - 11 * k, w, 22 * k, 2.5 * k); g.fill(); }
  }
  /** Rev arc: bone to yellow to red, with a needle edge instead of a needle. */
  private dial(r: number, red: number) {
    const c = this.tach, g = c.getContext('2d')!, W = c.width, H = c.height, k = this.ratio, x = W - 128 * k, y = H - 62 * k, R = 104 * k, a0 = Math.PI * 0.82, a1 = Math.PI * 1.98, A = (u: number) => a0 + (a1 - a0) * u; g.clearRect(0, 0, W, H); g.lineCap = 'butt'; g.lineWidth = 11 * k; g.strokeStyle = 'rgba(8,14,12,.5)'; g.beginPath(); g.arc(x, y, R, a0, a1); g.stroke(); g.strokeStyle = 'rgba(200,51,31,.75)'; g.beginPath(); g.arc(x, y, R, A(0.9), a1); g.stroke();
    const u = clamp(r), hot = smoothstep(0.86, 0.95, u); g.strokeStyle = hot > 0.5 ? '#ff5a34' : u > 0.62 ? '#f0b51c' : '#f1ead9'; g.beginPath(); g.arc(x, y, R, a0, A(u)); g.stroke(); g.fillStyle = 'rgba(241,234,217,.8)'; g.font = `500 ${15 * k}px Teko`; g.textAlign = 'center'; g.textBaseline = 'middle'; const n = Math.ceil(red / 1000); for (let i = 0; i <= n; i += red > 10000 ? 4 : 1) { const q = A((i * 1000) / red); if (i * 1000 > red) break; g.fillText(String(i), x + Math.cos(q) * (R - 17 * k), y + Math.sin(q) * (R - 17 * k)); }
  }
}
