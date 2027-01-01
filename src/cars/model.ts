// CAR MODELS: unpacks the sculpted bodies, adds wheels, paint with liveries, lamps and the movement of the body on its springs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import url from '../assets/cars.bin?url';
import { clamp, damp } from '../core/math';
import { mode } from '../render/lite';
import { SURF_GLSL } from '../render/textures';

interface Part { p: [number, number]; n: [number, number]; i: [number, number] }
interface Def { ax: [number, number]; track: number; R: number; HL: number; belt: number; lift: number; plate: boolean; hi: Record<string, Part>; lo: Record<string, Part> }
let head: { scale: number; cars: Record<string, Def> }, bin: ArrayBuffer, base = 0; const geos = new Map<string, THREE.BufferGeometry>();

export async function loadCars() { if (bin) return; const b = await (await fetch(url)).arrayBuffer(), n = new DataView(b).getUint32(0, true); head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); base = 4 + n; bin = b; }
function geo(id: string, lod: 'hi' | 'lo', part: string) {
  const k = id + lod + part, hit = geos.get(k); if (hit) return hit; const q = head.cars[id][lod][part]; if (!q) return null; const g = new THREE.BufferGeometry(), P = new Int16Array(bin, base + q.p[0], q.p[1]), F = new Float32Array(P.length); for (let i = 0; i < P.length; i++) F[i] = P[i] * head.scale;
  g.setAttribute('position', new THREE.BufferAttribute(F, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, base + q.n[0], q.n[1]), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, base + q.i[0], q.i[1]), 1)); geos.set(k, g); return g;
}

const wheelCache = new Map<string, { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry; disc: THREE.BufferGeometry }>();
function wheel(R: number, style: string, fine: boolean) {
  const k = R + style + fine, hit = wheelCache.get(k); if (hit) return hit; const S = fine ? 44 : 18, w = style === 'proto' ? 0.15 : style === 'brute' ? 0.165 : style === 'wire' ? 0.078 : style === 'steel' ? 0.082 : 0.112, L = (pts: number[][]) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * R, b)), S).rotateZ(-Math.PI / 2);
  const tyre = fine ? L([[0.68, -w], [0.76, -w * 1.1], [0.9, -w * 1.08], [0.965, -w * 0.92], [1, -w * 0.62], [1, -w * 0.25], [0.972, -w * 0.22], [0.972, -w * 0.1], [1, -w * 0.07], [1, w * 0.07], [0.972, w * 0.1], [0.972, w * 0.22], [1, w * 0.25], [1, w * 0.62], [0.965, w * 0.92], [0.9, w * 1.08], [0.76, w * 1.1], [0.68, w]]) : L([[0.68, -w], [0.9, -w * 1.1], [1, -w * 0.6], [1, w * 0.6], [0.9, w * 1.1], [0.68, w]]);
  const G: THREE.BufferGeometry[] = [L([[0.69, -w * 0.9], [0.66, -w * 0.4], [0.64, w * 0.3], [0.655, w * 0.72], [0.70, w * 0.95], [0.715, w * 0.98], [0.72, w * 0.9]])], put = (g: THREE.BufferGeometry) => G.push(g), N = { mesh: 12, five: 5, steel: 0, proto: 8, multi: 10, turbine: 9, wire: 22, brute: 8 }[style] ?? 6;
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, rod = (da: number, tw: number, r0: number, sx: number) => { const q = new THREE.CylinderGeometry(r0 * 0.62, r0, R * 0.6, fine ? 7 : 4).scale(sx, 1, 1).translate(0, R * 0.37, 0).rotateX(tw); return q.rotateX(a + da).translate(w * 0.62, 0, 0); }; if (style === 'mesh') { put(rod(0, 0.28, 0.008, 1.6)); put(rod(0, -0.28, 0.008, 1.6)); } else if (style === 'five') { put(rod(0.13, 0, 0.016, 1.7)); put(rod(-0.13, 0, 0.016, 1.7)); } else if (style === 'wire') put(rod(0, i % 2 ? 0.34 : -0.34, 0.0042, 1)); else put(rod(0, style === 'turbine' ? 0.3 : 0, style === 'proto' ? 0.013 : style === 'brute' ? 0.03 : 0.015, 1.8)); }
  if (style === 'steel') { put(L([[0.05, w * 0.55], [0.3, w * 0.6], [0.5, w * 0.35], [0.66, w * 0.3]])); put(L([[0, w * 0.95], [0.16, w * 0.9], [0.26, w * 0.6]])); } put(new THREE.CylinderGeometry(R * 0.13, R * 0.16, 0.035, fine ? 18 : 8).rotateZ(Math.PI / 2).translate(w * 0.66, 0, 0));
  const o = { tyre, rim: mergeGeometries(G.map((g) => { const q = g.toNonIndexed(); q.deleteAttribute('uv'); return q; }))!, disc: new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.02, fine ? 30 : 12).rotateZ(Math.PI / 2).translate(w * 0.05, 0, 0) }; wheelCache.set(k, o); return o;
}
const STYLE: Record<string, [string, string, number]> = { chikki: ['multi', '#d9dbd8', 0.35], ghatrunner: ['mesh', '#c9a552', 0.3], konkan: ['five', '#c7a246', 0.34], sahyadri: ['proto', '#1b1d20', 0.4], padmini: ['steel', '#d9dcdc', 0.14], deccan: ['turbine', '#8d9499', 0.22], vayu: ['five', '#9aa0a2', 0.3], arka: ['multi', '#c8b27a', 0.36], moti: ['wire', '#c9cccc', 0.2], indra: ['turbine', '#8f9598', 0.28], vidyut: ['mesh', '#a7aeb2', 0.24], gaur: ['brute', '#6a6558', 0.5] };

const roundels = new Map<number, THREE.Texture>();
function roundel(n: number) { const h = roundels.get(n); if (h) return h; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; if (n) { g.fillStyle = '#f5f1e6'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.fillStyle = '#121214'; g.font = '700 96px Teko, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 64, 72); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; roundels.set(n, t); return t; }

function paint(d: Def, base: string, second: string, pattern: number, number: number, wet: number) {
  const m = (mode.lite ? new THREE.MeshStandardMaterial({ color: base, metalness: 0.2, roughness: 0.3 }) : new THREE.MeshPhysicalMaterial({ color: base, metalness: 0.28, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.035 })) as THREE.MeshPhysicalMaterial, U = { uB: { value: new THREE.Color(second) }, uP: { value: pattern }, uD: { value: new THREE.Vector4(d.HL, d.belt, number ? 1 : 0, wet) }, tN: { value: roundel(number) }, uDirt: { value: 0.35 }, uLift: { value: d.lift } }; m.userData.U = U;
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL, vLn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vLn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL, vLn; uniform vec3 uB; uniform float uP, uDirt, uLift; uniform vec4 uD; uniform sampler2D tN; float gMud; ${SURF_GLSL} float ed(float x){ return smoothstep(-fwidth(x), fwidth(x), x); }`)
      .replace('#include <color_fragment>', `{ float z = vL.z / uD.x, y = vL.y - uLift, x = abs(vL.x), B = uD.y, k = 0.;
        if (uP > .5 && uP < 1.5) { k = ed(x - .07) * ed(.27 - x) * ed(vLn.y - .35) + ed(x - .07) * ed(.27 - x) * ed(abs(vLn.z) - .6); k = max(k, ed(.33 - y) * ed(abs(vLn.x) - .4)); k = max(k, ed(.018 - abs(y - .38)) * ed(abs(vLn.x) - .4)); }
        else if (uP > 1.5 && uP < 2.5) { k = max(ed(y - B - .24), ed(.50 - y) * ed(abs(vLn.x) - .2)); }
        else if (uP > 2.5 && uP < 3.5) { float q = z * 1.5 + y * .9; k = max(ed(-.28 - q), max(ed(.07 - abs(q - .02)), ed(.03 - abs(q - .20)))); }
        else if (uP > 3.5 && uP < 4.5) { float w = abs(fract(vL.z * 2.6) - .5) * 2.; k = ed(.47 - w * .10 - y) * ed(abs(vLn.x) - .25); k = max(k, ed(.014 - abs(y - .55 + w * .10)) * ed(abs(vLn.x) - .25)); vec2 c = vec2(fract(vL.z * 5.2) - .5, (y - .64) * 5.2); k = max(k, ed(.20 - length(c)) * ed(abs(vLn.x) - .4)); k = max(k, ed(y - B - .30) * ed(.62 - fract(vL.z * 2.6))); }
        else if (uP > 4.5) { vec2 g = vec2(vL.z, y) * 15.; g.x += floor(mod(floor(g.y), 2.)) * .5; float fade = clamp(-z * 1.1 + .25, 0., 1.); k = ed(fade * .78 - length(fract(g) - .5)) * ed(abs(vLn.x) + vLn.y * .8 - .3); k = max(k, ed(-.86 - z)); }
        diffuseColor.rgb = mix(diffuseColor.rgb, uB, clamp(k, 0., 1.));
        if (uD.z > .5 && abs(vLn.x) > .55) { vec2 q = vec2((vL.z + .02) * (vL.x > 0. ? -1. : 1.), y - B + .30) / .46 + .5; if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) { vec4 t = texture2D(tN, q); diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb, t.a); } }
        // road film: red dust in the dry, grey spray in the wet, always from below and behind the wheels
        float n = sN(vec2(vL.z * 6., y * 9.)) * .5 + sN(vec2(vL.z * 19., y * 23. + vL.x * 9.)) * .5; gMud = smoothstep(.66, .16, y + (n - .5) * .36) * uDirt * (1. - .4 * uD.w); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.20, .105, .06), vec3(.10, .085, .07), uD.w), gMud); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .85, gMud);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1. - gMud);')
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>').replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= 1. - gMud;\n#endif'); };
  m.customProgramCacheKey = () => 'paint' + mode.lite; return m;
}
const MAT = (() => { let c: Record<string, THREE.MeshStandardMaterial> | null = null; return () => (c ??= { glass: new THREE.MeshPhysicalMaterial({ color: '#07090b', roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02 }), black: new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.62 }), chrome: new THREE.MeshStandardMaterial({ color: '#c8cbcc', roughness: 0.16, metalness: 1 }), rubber: new THREE.MeshStandardMaterial({ color: '#131314', roughness: 0.86 }), disc: new THREE.MeshStandardMaterial({ color: '#6c6a66', roughness: 0.35, metalness: 1 }), mixed: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 }) }); })();
const shadeTex = (() => { let t: THREE.Texture | null = null; return () => { if (t) return t; const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!, im = g.createImageData(64, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = Math.max(0, Math.abs(x / 63 - 0.5) * 2 - 0.58) / 0.42, v = Math.max(0, Math.abs(y / 127 - 0.5) * 2 - 0.72) / 0.28, a = Math.max(0, 1 - Math.hypot(u, v)); im.data[(y * 64 + x) * 4 + 3] = 200 * a * a * (3 - 2 * a); } g.putImageData(im, 0, 0); t = new THREE.CanvasTexture(c); return t; }; })();

/** Rivals: dark parts in one piece, and a wheel with its rim painted by vertex colour. */
function rest(id: string) { const k = id + 'rest', h = geos.get(k); if (h) return h; const g = mergeGeometries(['black', 'chrome', 'trim'].map((p) => geo(id, 'lo', p)).filter(Boolean) as THREE.BufferGeometry[])!; geos.set(k, g); return g; }
function whole(w: ReturnType<typeof wheel>, id: string, c: string) { const k = id + 'wheel', h = geos.get(k); if (h) return h; const g = mergeGeometries([w.tyre, w.rim].map((q, i) => { const a = q.index ? q.toNonIndexed() : q.clone(), n = a.attributes.position.count, col = new THREE.Color(i ? c : '#131314'), f = new Float32Array(n * 3); a.deleteAttribute('uv'); for (let v = 0; v < n; v++) col.toArray(f, v * 3); a.setAttribute('color', new THREE.BufferAttribute(f, 3)); return a; }))!; geos.set(k, g); return g; }
const plates = new Map<string, THREE.Material>();
function plateMat(t: string) { const h = plates.get(t); if (h) return h; const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#ece8dc'; g.fillRect(0, 0, 256, 64); g.strokeStyle = '#1a1a1a'; g.lineWidth = 4; g.strokeRect(4, 4, 248, 56); g.fillStyle = '#16161a'; g.font = '600 46px Teko, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 128, 36, 226); const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: x, roughness: 0.5 }); plates.set(t, m); return m; }

export interface CarLook { base: string; second: string; pattern: number; number: number }
export class CarModel {
  root = new THREE.Group(); body = new THREE.Group(); wheels: { spin: THREE.Group; steer: THREE.Group; front: boolean; side: number }[] = []; readonly def: Def; private lampR: THREE.MeshStandardMaterial; private paintM: THREE.MeshPhysicalMaterial;
  private roll = 0; private pitch = 0; private heave = 0; private vr = 0; private vp = 0; private angle = 0; readonly R: number; readonly HL: number;
  constructor(readonly id: string, look: CarLook, hero: boolean, wet = 0) {
    const d = (this.def = head.cars[id]), lod = hero ? 'hi' : 'lo', M = MAT(); this.R = d.R; this.HL = d.HL; this.paintM = paint(d, look.base, look.second, look.pattern, look.number, wet); this.lampR = new THREE.MeshStandardMaterial({ color: '#2a0705', roughness: 0.18, emissive: '#ff4a22', emissiveIntensity: 0.55 });
    const mats: Record<string, THREE.Material> = { paint: this.paintM, glass: M.glass, black: M.black, chrome: M.chrome, lampR: this.lampR, lampF: new THREE.MeshStandardMaterial({ color: '#dfe3e2', roughness: 0.12, metalness: 0.35, emissive: '#fff1d6', emissiveIntensity: wet > 0.3 ? 3.4 : 0.9 }), trim: new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.38, metalness: 0.3 }), helmet: new THREE.MeshStandardMaterial({ color: '#efe9da', roughness: 0.22 }) };
    const parts = hero ? Object.keys(mats) : ['paint', 'glass', 'rest', 'lampR', 'lampF', 'helmet']; for (const k of parts) { const g = k === 'rest' ? rest(id) : geo(id, lod, k); if (!g) continue; const m = new THREE.Mesh(g, mats[k] ?? M.black); m.castShadow = k === 'paint' || (hero && (k === 'glass' || k === 'trim')); m.receiveShadow = k !== 'glass'; m.name = k; this.body.add(m); }
    const [style, rc, rr] = STYLE[id], W = wheel(d.R, style, hero), rim = new THREE.MeshStandardMaterial({ color: rc, roughness: rr, metalness: 0.75, side: THREE.DoubleSide });
    for (const f of [1, 0]) for (const s of [-1, 1]) { const st = new THREE.Group(), sp = new THREE.Group(), side = new THREE.Group(); st.position.set(s * d.track, d.R, d.ax[f]); side.rotation.y = s < 0 ? Math.PI : 0; if (hero) { const a = new THREE.Mesh(W.tyre, M.rubber), b = new THREE.Mesh(W.rim, rim), c = new THREE.Mesh(W.disc, M.disc); a.castShadow = true; a.receiveShadow = b.receiveShadow = true; sp.add(a, b); side.add(sp, c); } else { const a = new THREE.Mesh(whole(W, id, rc), M.mixed); a.receiveShadow = true; sp.add(a); side.add(sp); } st.add(side); this.root.add(st); this.wheels.push({ spin: sp, steer: st, front: !!f, side: s }); }
    if (d.plate) { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.115), plateMat(hero ? 'SD 09 GHAT' : `GH 0${1 + (look.number % 9)} ${1000 + look.number * 37}`)); t.position.set(0, 0.5, -d.HL - 0.012); t.rotation.y = Math.PI; this.body.add(t); }
    this.root.add(this.body); const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.5, d.HL * 2 + 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadeTex(), color: '#000', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.85 })); sh.position.y = 0.015; sh.renderOrder = 1; this.root.add(sh);
  }
  setLook(l: CarLook) { this.paintM.color.set(l.base); const U = this.paintM.userData.U; U.uB.value.set(l.second); U.uP.value = l.pattern; U.uD.value.z = l.number ? 1 : 0; U.tN.value = roundel(l.number); }
  set dirt(v: number) { this.paintM.userData.U.uDirt.value = v; }

  /** ax, ay = felt acceleration (m/s2, forward and right); soft = suspension softness; rough = shake from the road. */
  pose(p: { x: number; y: number; z: number; heading: number; slopeF: number; slopeR: number }, o: { steer: number; v: number; ax: number; ay: number; brake: boolean; lock: boolean; soft: number; rough: number; spin: number }, dt: number) {
    const r = this.root; r.position.set(p.x, p.y, p.z); r.rotation.order = 'YXZ'; r.rotation.set(-Math.atan(p.slopeF), Math.PI / 2 - p.heading, 0); r.rotateZ(Math.atan(-p.slopeR));
    // body on springs: leans out of bends, dives under brakes, squats on power, overshoots a little
    const wr = clamp(-o.ay * 0.0062 * o.soft, -0.09, 0.09), wp = clamp(-o.ax * 0.0042 * o.soft, -0.05, 0.06), n = Math.max(1, Math.round(dt / 0.008)), h = Math.min(dt, 0.05) / n; for (let i = 0; i < n; i++) { this.vr += ((wr - this.roll) * 190 - this.vr * 15) * h; this.roll += this.vr * h; this.vp += ((wp - this.pitch) * 210 - this.vp * 16) * h; this.pitch += this.vp * h; }
    const sh = o.rough * Math.min(1, o.v / 14); this.heave += ((Math.random() - 0.5) * 0.045 * sh - this.heave) * damp(dt, 0.03); this.body.rotation.set(this.pitch + (Math.random() - 0.5) * 0.006 * sh, 0, this.roll + (Math.random() - 0.5) * 0.008 * sh); this.body.position.y = this.heave;
    this.angle += (o.v / this.R) * dt; for (const w of this.wheels) { if (w.front) w.steer.rotation.y = -o.steer; const a = o.lock && !w.front ? 0 : (o.v / this.R + (w.front ? 0 : o.spin * 40)) * dt; w.spin.rotation.x += a * w.side; w.steer.position.y = this.R + (w.side * this.roll * 0.0 + (Math.random() - 0.5) * 0.012 * sh); }
    this.lampR.emissiveIntensity += ((o.brake ? 3.6 : 0.55) - this.lampR.emissiveIntensity) * damp(dt, 0.04);
  }
  /** World position of a wheel's contact patch. */
  contact(i: number, out: THREE.Vector3) { const w = this.wheels[i]; return this.root.localToWorld(out.set(w.steer.position.x, 0.02, w.steer.position.z)); }
  dispose() { this.paintM.dispose(); this.lampR.dispose(); this.root.removeFromParent(); }
}
