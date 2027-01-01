// SOUND: everything is synthesised with Web Audio. No files. An engine from firing pulses, tyres, wind, rain, forest and a few bells.
import { clamp, lerp, rng, smoothstep } from '../core/math';
import { save } from '../core/storage';
import type { Race } from '../sim/race';
import type { Vehicle } from '../sim/vehicle';

type N = AudioNode; interface Loop { g: GainNode; f: BiquadFilterNode }
export class Sound {
  ctx: AudioContext | null = null; private master!: GainNode; private eng!: GainNode; private fx!: GainNode; private air!: GainNode; private noise!: AudioBuffer; private echo!: GainNode; private on = false; private voices: { o: OscillatorNode; g: GainNode; k: number }[] = []; private engF!: BiquadFilterNode; private engG!: GainNode; private intake!: Loop; private turbo!: { o: OscillatorNode; g: GainNode }; private L: Record<string, Loop> = {}; private squeal!: { o: OscillatorNode[]; g: GainNode }; private rivals: { o: OscillatorNode; o2: OscillatorNode; g: GainNode; p: StereoPannerNode; f: BiquadFilterNode }[] = []; private birdT = 3; private gear = 1; private popT = 0; private thump = 0;

  /** Browsers only allow sound after a click or key. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; } const C = window.AudioContext; if (!C) return; const c = (this.ctx = new C()); const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(c.destination); this.master = this.gain(0, comp); this.eng = this.gain(1, this.master); this.fx = this.gain(1, this.master); this.air = this.gain(1, this.fx);
    const R = rng(3), b = (this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1; for (let i = 0; i < 2000; i++) d[d.length - 1 - i] = lerp(d[i], d[d.length - 1 - i], i / 2000);
    const ir = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < q.length; i++) { const t = i / q.length; lp += ((R() * 2 - 1) - lp) * lerp(0.7, 0.08, t); q[i] = lp * (1 - t) ** 3; } } const cv = c.createConvolver(); cv.buffer = ir; this.echo = this.gain(0.18, cv); cv.connect(this.master); this.volumes();
  }
  volumes() { if (!this.ctx) return; const s = save.settings, t = this.ctx.currentTime; this.master.gain.setTargetAtTime(s.mute ? 0 : s.master * 0.8, t, 0.05); this.eng.gain.setTargetAtTime(s.engine, t, 0.05); this.fx.gain.setTargetAtTime(s.effects, t, 0.05); }
  private gain(v: number, to?: N) { const g = this.ctx!.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  private loop(type: BiquadFilterType, f: number, q: number, to: N): Loop { const c = this.ctx!, s = c.createBufferSource(), F = c.createBiquadFilter(), g = this.gain(0, to); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2; F.type = type; F.frequency.value = f; F.Q.value = q; s.connect(F).connect(g); s.start(0, Math.random() * 2); this.nodes.push(s); return { g, f: F }; }
  private nodes: AudioScheduledSourceNode[] = []; private osc(type: OscillatorType, f: number, to: N) { const o = this.ctx!.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); this.nodes.push(o); return o; }

  start(race: Race) {
    if (!this.ctx) return; this.stop(); this.on = true; const c = this.ctx, sp = race.player.spec;
    // engine: partials of the firing rate through a soft clipper and a filter that opens with the throttle
    const shape = c.createWaveShaper(), cu = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 512 - 1) * 2.2; cu[i] = Math.tanh(x + 0.18 * x * x) * 0.9; } shape.curve = cu; this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.Q.value = 1.1; this.engG = this.gain(0); const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = sp.cyl === 8 ? 110 : sp.cyl === 6 ? 260 : 170; body.gain.value = 7; body.Q.value = 0.9; shape.connect(this.engF).connect(body).connect(this.engG).connect(this.eng); this.engG.connect(this.echo);
    const parts: [OscillatorType, number, number][] = sp.cyl === 8 ? [['sawtooth', 1, 0.34], ['sawtooth', 0.5, 0.42], ['square', 0.25, 0.2], ['sawtooth', 0.752, 0.16], ['triangle', 2, 0.1]] : sp.cyl === 6 ? [['sawtooth', 1, 0.42], ['sawtooth', 0.5, 0.24], ['sawtooth', 1.5, 0.14], ['triangle', 2, 0.18]] : [['sawtooth', 1, 0.42], ['sawtooth', 0.5, 0.34], ['square', 0.251, 0.12], ['sawtooth', 1.504, 0.12], ['triangle', 2, 0.1]];
    this.voices = parts.map(([t, k, g]) => { const G = this.gain(g, shape), o = this.osc(t, 50, G); o.detune.value = (Math.random() - 0.5) * 14; return { o, g: G, k }; }); this.intake = this.loop('bandpass', 700, 0.8, this.eng); { const g = this.gain(0, this.eng); this.turbo = { o: this.osc('sine', 3000, g), g }; }
    for (const [k, t, f, q, to] of [['wind', 'bandpass', 480, 0.5, this.fx], ['road', 'lowpass', 190, 0.6, this.fx], ['hiss', 'highpass', 2600, 0.4, this.fx], ['gravel', 'bandpass', 950, 0.9, this.fx], ['scrub', 'bandpass', 1150, 2.2, this.fx], ['rain', 'highpass', 1900, 0.3, this.air], ['drops', 'bandpass', 700, 0.5, this.air], ['leaves', 'bandpass', 420, 0.35, this.air], ['water', 'lowpass', 900, 0.4, this.air], ['sea', 'lowpass', 420, 0.5, this.air]] as [string, BiquadFilterType, number, number, N][]) this.L[k] = this.loop(t, f, q, to);
    { const g = this.gain(0, this.fx); this.squeal = { o: [this.osc('sawtooth', 860, g), this.osc('triangle', 1290, g), this.osc('sawtooth', 905, g)], g }; }
    for (let i = 0; i < 3; i++) { const p = c.createStereoPanner(), g = this.gain(0, p), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(g); p.connect(this.eng); this.rivals.push({ o: this.osc('sawtooth', 90, f), o2: this.osc('sawtooth', 46, f), g, p, f }); } this.gear = 1;
  }
  stop() { this.on = false; for (const n of this.nodes) { try { n.stop(); n.disconnect(); } catch { /* already stopped */ } } this.nodes = []; this.rivals = []; this.voices = []; if (this.engG) this.engG.disconnect(); }
  quiet(v: boolean) { if (this.ctx) { this.eng.gain.setTargetAtTime(v ? 0 : save.settings.engine, this.ctx.currentTime, 0.06); this.fx.gain.setTargetAtTime(v ? 0 : save.settings.effects, this.ctx.currentTime, 0.06); } }

  update(dt: number, race: Race, cam: { x: number; z: number }, hood: boolean) {
    if (!this.ctx || !this.on) return; const c = this.ctx, now = c.currentTime, p: Vehicle = race.player, sp = p.spec, v = p.speed, set = (a: AudioParam, x: number, t = 0.03) => a.setTargetAtTime(x, now, t), rpm = p.rpm + (Math.random() - 0.5) * 30, r = rpm / sp.redline, fire = (rpm / 60) * (sp.cyl / 2), load = p.load, cut = p.shift > 0 ? 0.35 : 1;
    for (const q of this.voices) set(q.o.frequency, fire * q.k, 0.018); set(this.engF.frequency, lerp(260, 900, r) + load * lerp(700, 3600, r) + (hood ? 900 : 0)); set(this.engG.gain, (0.1 + 0.16 * r + 0.16 * load) * cut); set(this.intake.g.gain, load * r * r * 0.16 * cut); set(this.intake.f.frequency, 400 + fire * 2.4);
    set(this.turbo.g.gain, sp.turbo * p.boostPsi * 0.022 * (0.4 + r)); set(this.turbo.o.frequency, 2200 + p.boostPsi * 5200 * r); if (p.boosting) set(this.intake.g.gain, 0.3);
    if (p.gear !== this.gear) { if (p.gear > this.gear && p.load > 0.5) this.pop(0.12, 180); this.gear = p.gear; }
    this.popT -= dt; if (p.lift > 0 && sp.turbo > 0 && p.lift > 0.42) this.flutter(sp.turbo); if (p.lift > 0 && this.popT < 0 && r > 0.5) { this.pop(0.2 + Math.random() * 0.25, 90 + Math.random() * 130); this.popT = 0.05 + Math.random() * 0.12; }
    const q = clamp(v / 45), g = race.feel.kind === 'gravel', wet = Math.max(race.feel.wet, race.route.mood.wet * 0.5), slide = clamp((Math.abs(p.slipR) - 0.13) * 3.2) * clamp(v / 9), lock = p.locked ? clamp(v / 10) * 0.6 : 0, sq = Math.max(slide, lock, p.spin * 0.6, clamp((Math.abs(p.slipF) - 0.2) * 2) * clamp(v / 14) * 0.5);
    set(this.L.wind.g.gain, q * q * 0.5 * (hood ? 1.3 : 1)); set(this.L.wind.f.frequency, 320 + q * 900); set(this.L.road.g.gain, q * 0.55); set(this.L.hiss.g.gain, wet * q * 0.17); set(this.L.gravel.g.gain, g ? clamp(v / 12) * 0.5 : 0); set(this.L.scrub.g.gain, (g ? 0 : sq) * lerp(0.2, 0.3, wet)); set(this.squeal.g.gain, g ? 0 : sq * 0.055 * (1 - wet * 0.9), 0.045); const pitch = 1 + clamp(v / 40) * 0.25 - Math.abs(p.beta) * 0.22 + (Math.random() - 0.5) * 0.03; this.squeal.o.forEach((o, i) => set(o.frequency, [860, 1290, 905][i] * pitch, 0.04));
    if (race.feel.kind === 'rumble') { this.thump -= v * dt; if (this.thump < 0) { this.thump = 0.6; this.hit(70, 0.07, 0.35, 260); } }
    // the place: rain, leaves, falls nearby, the sea behind you at the start
    const m = race.route.mood, t = race.track, u = race.ps / t.length; let fall = 0; for (const l of race.route.landmarks) if (l.kind === 'waterfall') fall = Math.max(fall, smoothstep(130, 12, Math.abs(l.at * t.length - race.ps)) * (l.size ?? 1) * 0.5); set(this.L.rain.g.gain, m.rain * 0.12, 0.2); set(this.L.drops.g.gain, m.rain * 0.16, 0.2); set(this.L.leaves.g.gain, 0.05 + 0.03 * Math.sin(now * 0.4), 0.3); set(this.L.water.g.gain, fall * 0.5, 0.1); set(this.L.sea.g.gain, smoothstep(0.12, 0, u) * (0.12 + 0.08 * Math.sin(now * 0.75)), 0.3);
    this.birdT -= dt; if (this.birdT < 0 && m.rain < 0.5) { this.birdT = 1.6 + Math.random() * 7; this.bird(race.route.forest > 0.8 && u > 0.2); }
    // the three nearest rivals, with pitch bent as they pass
    const near = race.rivals.map((a) => { const w = t.place(a.s, a.d), dx = w.x - cam.x, dz = w.z - cam.z; return { a, d: Math.hypot(dx, dz), pan: (-dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / 14 }; }).sort((a, b) => a.d - b.d); this.rivals.forEach((n, i) => { const k = near[i]; if (!k || k.d > 110) { set(n.g.gain, 0, 0.1); return; } const dop = clamp(1 + (v - k.a.v) * (k.a.s > race.ps ? 1 : -1) / 343, 0.85, 1.15), rr = 0.45 + ((k.a.v * 1.0) % 11) / 20, f = ((k.a.spec.redline * rr) / 60) * (k.a.spec.cyl / 2) * dop; set(n.o.frequency, f, 0.06); set(n.o2.frequency, f * 0.502, 0.06); set(n.f.frequency, 500 + k.a.throttle * 1700, 0.08); set(n.g.gain, (0.16 * (0.5 + 0.5 * k.a.throttle)) / (1 + (k.d / 9) ** 2), 0.06); set(n.p.pan, clamp(k.pan, -0.9, 0.9), 0.06); });
  }

  // ---------- single sounds
  private env(g: GainNode, peak: number, a: number, d: number, t = this.ctx!.currentTime) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  private tone(f: number, dur: number, peak: number, type: OscillatorType = 'sine', to: N = this.fx, t0 = 0, f1 = f) { if (!this.ctx) return; const t = this.ctx.currentTime + t0, o = this.ctx.createOscillator(), g = this.gain(0, to); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); this.env(g, peak, 0.006, dur, t); o.connect(g); g.connect(this.echo); o.start(t); o.stop(t + dur + 0.1); }
  private burst(type: BiquadFilterType, f: number, q: number, dur: number, peak: number, t0 = 0, to: N = this.fx, f1 = f) { if (!this.ctx) return; const t = this.ctx.currentTime + t0, s = this.ctx.createBufferSource(), F = this.ctx.createBiquadFilter(), g = this.gain(0, to); s.buffer = this.noise; F.type = type; F.frequency.setValueAtTime(f, t); F.frequency.exponentialRampToValueAtTime(f1, t + dur); F.Q.value = q; this.env(g, peak, 0.004, dur, t); s.connect(F).connect(g); g.connect(this.echo); s.start(t, Math.random() * 2, dur + 0.1); }
  private hit(f: number, dur: number, peak: number, nf: number) { this.tone(f * 1.6, dur, peak, 'sine', this.fx, 0, f * 0.7); this.burst('lowpass', nf, 0.7, dur, peak * 0.8); }
  private pop(v: number, f: number) { this.tone(f, 0.05, v, 'triangle', this.eng, 0, f * 0.5); this.burst('bandpass', 900 + Math.random() * 900, 0.8, 0.045, v * 0.9, 0, this.eng); }
  private flutter(k: number) { for (let i = 0; i < 7; i++) this.burst('bandpass', 1500 - i * 110, 2.5, 0.035, 0.13 * k * (1 - i / 9), i * 0.042, this.eng); }
  private bird(deep: boolean) { const p = Math.random(), t = this.air; if (p < 0.34) { const f = 1900 + Math.random() * 900; for (let i = 0; i < 3 + Math.random() * 3; i++) this.tone(f * (1 + i * 0.03), 0.09, 0.022, 'sine', t, i * 0.16, f * 1.25); } else if (p < 0.6) { const f = deep ? 720 : 1150; for (let i = 0; i < 3; i++) { this.tone(f, 0.17, 0.026, 'sine', t, i * 0.5, f * 1.5); this.tone(f * 1.5, 0.22, 0.026, 'sine', t, i * 0.5 + 0.18, f * 1.1); } } else if (p < 0.72) { for (let i = 0; i < 2; i++) this.tone(950, 0.5, 0.02, 'sawtooth', t, i * 0.7, 620); } else for (let i = 0; i < 22; i++) this.tone(4300 + (i % 2) * 260, 0.025, 0.008, 'sine', t, i * 0.055); }

  ui(k: 'move' | 'ok' | 'back') { if (!this.ctx) return; if (k === 'move') this.tone(740, 0.05, 0.05, 'triangle', this.master); if (k === 'ok') { this.tone(520, 0.08, 0.09, 'triangle', this.master); this.tone(780, 0.14, 0.09, 'triangle', this.master, 0.07); } if (k === 'back') this.tone(420, 0.09, 0.06, 'triangle', this.master, 0, 300); }
  count(n: number) { this.tone(n ? 440 : 880, n ? 0.22 : 0.6, 0.24, 'square', this.master); this.bell(n ? 660 : 990, n ? 0.1 : 0.2); }
  bell(f: number, v = 0.16) { for (const [k, g, d] of [[1, 1, 1.5], [2.01, 0.55, 1.1], [2.76, 0.4, 0.8], [5.4, 0.2, 0.35]]) this.tone(f * k, d, v * g, 'sine', this.fx); }
  wall(f: number) { this.hit(75, 0.2, clamp(f / 9, 0.15, 0.7), 900); this.burst('bandpass', 2600, 1.5, 0.28, clamp(f / 14, 0.05, 0.3), 0.01); }
  bump(f: number) { this.hit(95, 0.14, clamp(f / 7, 0.12, 0.6), 700); }
  cone() { this.hit(190, 0.09, 0.3, 1600); }
  bank(points: number) { const n = points > 6000 ? 5 : points > 2000 ? 4 : 3, sc = [523, 659, 784, 988, 1175]; for (let i = 0; i < n; i++) this.tone(sc[i], 0.22, 0.09, 'triangle', this.fx, i * 0.07); }
  lost() { this.tone(300, 0.28, 0.1, 'sawtooth', this.fx, 0, 120); }
  link() { this.tone(988, 0.07, 0.05, 'triangle'); }
  sector(good: boolean) { this.bell(good ? 880 : 587, 0.12); }
  finish(win: boolean) { const s = win ? [523, 659, 784, 1047, 1319] : [440, 523, 659]; s.forEach((f, i) => { this.tone(f, 0.5, 0.13, 'triangle', this.fx, i * 0.13); this.bell(f, 0.04); }); }
  thunder(delay: number) { this.burst('lowpass', 420, 0.5, 2.8, 0.5, delay, this.air, 60); this.burst('lowpass', 160, 0.5, 4, 0.55, delay + 0.35, this.air, 45); }
}
