// ROADSIDE: everything people built. Barriers and parapets along the drop, signs, milestones, and the landmarks of each ghat.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, rng, smoothstep, TAU } from '../core/math';
import { lit, mode } from '../render/lite';
import { forgetProps, propMaterial, surf, SURF_GLSL } from '../render/textures';
import { DS } from '../sim/track';
import type { Race } from '../sim/race';
import type { Landmark } from '../data/routes';

const stds = new Map<string, THREE.MeshStandardMaterial>();
const std = (color: string, roughness = 0.8, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => { const k = color + roughness + metalness + JSON.stringify(extra); let m = stds.get(k); if (!m) stds.set(k, (m = lit({ color, roughness, metalness, ...extra }))); return m; };
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r0: number, r1: number, h: number, x = 0, y = 0, z = 0, s = 10) => new THREE.CylinderGeometry(r0, r1, h, s).translate(x, y, z);
const plain = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); return q; };

/** Words on boards. Hind carries Latin and Devanagari, the system fills in Kannada. */
export function sign(lines: { t: string; size: number; color?: string; font?: string; y?: number }[], o: { w: number; h: number; bg: string; border?: string; px?: number; worn?: number; draw?: (g: CanvasRenderingContext2D, w: number, h: number) => void }) {
  const px = o.px ?? 128, c = document.createElement('canvas'); c.width = Math.round(o.w * px); c.height = Math.round(o.h * px); const g = c.getContext('2d')!; g.fillStyle = o.bg; g.fillRect(0, 0, c.width, c.height);
  if (o.border) { g.strokeStyle = o.border; g.lineWidth = px * 0.05; g.strokeRect(px * 0.05, px * 0.05, c.width - px * 0.1, c.height - px * 0.1); }
  o.draw?.(g, c.width, c.height); g.textAlign = 'center'; g.textBaseline = 'middle'; const tot = lines.reduce((a, l) => a + l.size, 0); let y = (c.height - tot * px) / 2;
  for (const l of lines) { let s = l.size * px * 0.92; g.font = `600 ${s}px ${l.font ?? 'Hind'}, "Noto Sans Kannada", "Nirmala UI", sans-serif`; const w = g.measureText(l.t).width, mx = c.width * 0.9; if (w > mx) { s *= mx / w; g.font = `600 ${s}px ${l.font ?? 'Hind'}, "Noto Sans Kannada", "Nirmala UI", sans-serif`; } g.fillStyle = l.color ?? '#111'; g.fillText(l.t, c.width / 2, l.y !== undefined ? l.y * c.height : y + (l.size * px) / 2 + s * 0.06); y += l.size * px; }
  const R = rng(lines.length * 7 + c.width); g.globalCompositeOperation = 'multiply'; for (let i = 0; i < 40 * (o.worn ?? 1); i++) { const x = R() * c.width; g.fillStyle = `rgba(90,62,40,${0.03 + R() * 0.07})`; g.fillRect(x, R() * c.height * 0.5, 1 + R() * px * 0.05, c.height); } g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return lit({ map: t, roughness: 0.55 });
}

export class Roadside {
  group = new THREE.Group(); cones: THREE.InstancedMesh | null = null; private tick: ((t: number, dt: number) => void)[] = []; private clear: { x: number; z: number; r: number }[] = [];
  private stone; private conc; private plaster; private roof; private lat; private rust; private wood; private tin;
  readonly spots: { kind: string; pos: THREE.Vector3; size: number }[] = [];

  constructor(private r: THREE.WebGLRenderer, private race: Race, private heightAt: (x: number, z: number) => number) { stds.clear(); forgetProps();
    this.stone = propMaterial(surf(r, 'masonry'), { metres: 3 }); this.conc = propMaterial(surf(r, 'plaster'), { metres: 2.6, tint: '#c9c4b8' }); this.plaster = surf(r, 'plaster'); this.roof = propMaterial(surf(r, 'tiles'), { metres: 2.4, local: true, side: THREE.DoubleSide }); this.lat = propMaterial(surf(r, 'laterite'), { metres: 2.6, bump: 0.8 });
    this.rust = std('#5b4a40', 0.7, 0.6); this.wood = std('#4a3524', 0.85); this.tin = propMaterial(surf(r, 'plaster'), { metres: 4, tint: '#8d9aa0', rough: 0.55, metal: 0.55, side: THREE.DoubleSide });
  }
  blocked = (x: number, z: number, r: number) => this.clear.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < (c.r + r) ** 2);
  update(t: number, dt: number) { for (const f of this.tick) f(t, dt); }

  /** Landmarks first (they reserve their ground), then barriers and signs. */
  build() { const t = this.race.track; for (const m of t.def.landmarks) this.landmark(m, m.at * t.length, m.side ?? 1); this.barriers(); this.signs(); this.gates(); this.coneMesh(); this.merge(); }

  /** Everything that never moves is joined by material and by 220 m square: hundreds of objects become a few dozen draw calls. */
  private merge() {
    this.group.updateMatrixWorld(true); const bins = new Map<string, { m: THREE.Material; g: THREE.BufferGeometry[]; cast: boolean }>(), gone: THREE.Mesh[] = [], moving = (o: THREE.Object3D | null): boolean => !!o && (!!o.userData.moves || moving(o.parent));
    this.group.traverse((o) => { const q = o as THREE.Mesh; if (!q.isMesh || (q as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(q.material) || (q.material as THREE.Material).transparent || moving(q)) return; const e = q.matrixWorld.elements, k = (q.material as THREE.Material).uuid + Math.floor(e[12] / 220) + '_' + Math.floor(e[14] / 220) + q.castShadow, g = plain(q.geometry).clone().applyMatrix4(q.matrixWorld); let b = bins.get(k); if (!b) bins.set(k, (b = { m: q.material as THREE.Material, g: [], cast: q.castShadow })); b.g.push(g); gone.push(q); });
    for (const q of gone) q.removeFromParent(); for (const b of bins.values()) { const o = new THREE.Mesh(mergeGeometries(b.g)!, b.m); o.castShadow = b.cast; o.receiveShadow = true; o.matrixAutoUpdate = false; this.group.add(o); }
    const clean = (o: THREE.Object3D) => { for (const c of [...o.children]) { clean(c); if (!c.children.length && (c as THREE.Group).isGroup && !c.userData.moves) c.removeFromParent(); } }; clean(this.group);
  }


  private add(g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.Material, parent: THREE.Object3D = this.group, cast = true) { const o = new THREE.Mesh(Array.isArray(g) ? mergeGeometries(g.map(plain))! : g, m); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; }
  /** A group standing beside the road: +x along the road, +z away from it. */
  private stand(s: number, side: number, off: number, o: { level?: boolean; clear?: number } = {}) { const t = this.race.track, p = t.place(s, side * (t.sample(t.half, s) + off)), g = new THREE.Group(); g.position.set(p.x, o.level ? t.sample(t.y, s) - 0.1 : this.heightAt(p.x, p.z), p.z); g.rotation.y = -p.heading + (side < 0 ? Math.PI : 0); this.group.add(g); if (o.clear) this.clear.push({ x: p.x, z: p.z, r: o.clear }); return g; }

  // ---------- barriers
  private barriers() {
    const t = this.race.track, { left, right } = this.race.edges, R = rng(t.def.seed + 4), skip: [number, number][] = t.def.landmarks.filter((m) => m.kind === 'gallery').map((m) => [m.at * t.length - (m.size ?? 60) / 2, m.at * t.length + (m.size ?? 60) / 2]);
    const block: THREE.Matrix4[] = [], post: THREE.Matrix4[] = [], delin: THREE.Matrix4[] = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), zinc = propMaterial(surf(this.r, 'plaster'), { metres: 1.3, tint: '#a6abab', rough: 0.52, metal: 0.72, side: THREE.DoubleSide, bump: 0.3 });
    for (const side of [-1, 1] as const) { const E = side < 0 ? left : right; let i = 4; while (i < t.n - 4) {
      if (!E[i]) { if (i % 12 === 0 && Math.abs(t.kappa[i]) > 0.004) { const p = t.place(i * DS, side * (t.half[i] + 1.4)); delin.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y - 0.1, p.z), Q.setFromAxisAngle(Y, -p.heading).clone(), new THREE.Vector3(1, 1, 1))); } i++; continue; }
      let j = i; while (j < t.n - 4 && E[j]) j++; const len = (j - i) * DS; let a = i; while (a < j) {
        const run = Math.min(j - a, 30 + ((R() * 60) | 0)), br = t.bridge[a + (run >> 1)] > 0.3, type = br ? 2 : len < 16 ? 0 : R() < (t.def.width > 10.3 ? 0.75 : 0.42) ? 1 : 0, b = Math.min(j, a + run);
        if (type === 1) { // W-beam: pressed steel band on set-back posts
          const prof: [number, number][] = [[0, 0.44], [0.055, 0.5], [0.055, 0.55], [0, 0.6], [0, 0.64], [0.055, 0.69], [0.055, 0.74], [0, 0.8]], pos: number[] = [], idx: number[] = []; let c = 0, last = false;
          for (let q = a; q <= b; q++) { const s = q * DS, out = skip.some(([x, y]) => s > x && s < y); if (out) { last = false; continue; } const end = Math.min(q - a, b - q) * DS, h = t.heading[q], dent = 0.05 * Math.sin(s * 0.7) * Math.sin(s * 0.13 + side), D = side * (t.half[q] + 1.12 + dent + smoothstep(6, 0, end) * 0.35); for (const [o, y] of prof) { const d = D - side * o; pos.push(t.x[q] - Math.sin(h) * d, t.y[q] - t.bank(s) * d + y - smoothstep(5, 0, end) * 0.42 + 0.02 * Math.sin(s * 0.31), t.z[q] + Math.cos(h) * d); } if (last) for (let k = 0; k < 7; k++) { const u = c - 8 + k, v = c + k; idx.push(u, v, u + 1, u + 1, v, v + 1); } c += 8; last = true; if (q % 2 === 0) { const d = D + side * 0.1, p = t.place(s, d); post.push(M.compose(new THREE.Vector3(p.x, p.y + 0.3, p.z), Q.setFromAxisAngle(Y, -p.heading + (R() - 0.5) * 0.1), new THREE.Vector3(1, 1, 1)).clone()); } }
          if (idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); this.add(g, zinc); }
        } else { const gap = type === 2 ? 2.02 : 2.75; for (let s = a * DS + 1; s < b * DS - 1; s += gap) { if (skip.some(([x, y]) => s > x - 1 && s < y + 1)) continue; const p = t.place(s, side * (t.sample(t.half, s) + 1.3)); block.push(M.compose(new THREE.Vector3(p.x, p.y + (R() - 0.5) * 0.06, p.z), Q.setFromEuler(new THREE.Euler((R() - 0.5) * 0.05, -p.heading + (R() - 0.5) * 0.05, (R() - 0.5) * 0.04 + Math.atan(t.sample(t.grade, s)))), new THREE.Vector3(type === 2 ? 1.02 : 0.9 + R() * 0.1, 0.9 + R() * 0.15, 1)).clone()); } }
        a = b;
      } i = j; } }
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, L: THREE.Matrix4[], cast = true) => { // split into lengths so the camera can skip what it cannot see
      for (let k = 0; k < L.length; k += 120) { const s = L.slice(k, k + 120), o = new THREE.InstancedMesh(g, m, s.length); s.forEach((x, q) => o.setMatrixAt(q, x)); o.computeBoundingSphere(); o.castShadow = cast; o.receiveShadow = true; this.group.add(o); } };
    // parapet stones with the black-and-yellow paint of every ghat road in India
    const yellow = t.def.state.startsWith('K') ? '#d8d2c2' : '#d9a21b', pm = propMaterial(this.plaster, { metres: 1.7, local: true, bump: 0.6 }), old = pm.onBeforeCompile;
    pm.onBeforeCompile = (s, r) => { old.call(pm, s, r); s.uniforms.uY = { value: new THREE.Color(yellow) }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; uniform vec3 uY;').replace(mode.lite ? 'pN = vec4(.5, .5, 1., .5 + .5 * c.a); }' : 'pN = tri(tN); }', (mode.lite ? 'pN = vec4(.5, .5, 1., .5 + .5 * c.a);' : 'pN = tri(tN);') + ' { float w = smoothstep(.18, .5, sN(vWp.xy * 3.1 + vWp.z * 2.7) * .6 + sN(vWp.zy * 9.) * .4); vec3 p = step(.5, fract((vL.x + vL.y * .55) / .95 + .25)) > .5 ? uY : vec3(.022); diffuseColor.rgb = mix(diffuseColor.rgb * .8, p * (.7 + .5 * pN.a), w * .93); diffuseColor.rgb *= mix(.42, 1., smoothstep(.0, .22, vL.y)); } }'); };
    pm.customProgramCacheKey = () => 'parapet' + mode.lite;
    const sh = new THREE.Shape(); sh.moveTo(-0.95, -0.5); sh.lineTo(0.95, -0.5); sh.lineTo(0.95, 0.6); sh.quadraticCurveTo(0.95, 0.72, 0.8, 0.72); sh.lineTo(-0.8, 0.72); sh.quadraticCurveTo(-0.95, 0.72, -0.95, 0.6); const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 3 }); bg.translate(0, 0, -0.15); inst(bg, pm, block);
    inst(box(0.14, 1.1, 0.12), this.rust, post); const dg = mergeGeometries([box(0.1, 0.95, 0.1, 0, 0.42, 0), box(0.11, 0.16, 0.11, 0, 0.72, 0)].map(plain))!; const dm = std('#e7e3d8', 0.7); dm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <color_fragment>', 'if (vH > .63 && vH < .81) diffuseColor.rgb = vec3(.5, .03, .02); else if (fract(vH * 3.2) < .4) diffuseColor.rgb = vec3(.03);'); }; dm.customProgramCacheKey = () => 'delin' + mode.lite; inst(dg, dm, delin);
  }

  // ---------- signs
  private signs() {
    const t = this.race.track, R = rng(t.def.seed + 8), pole = std('#8c8f8e', 0.5, 0.6);
    const chev = (dir: number) => sign([], { w: 0.9, h: 0.9, bg: '#e6b01c', worn: 0.6, draw: (g, w, h) => { g.fillStyle = '#15130f'; g.beginPath(); const X = (x: number) => (dir > 0 ? x : 1 - x) * w; for (const [x, y] of [[0.2, 0.1], [0.48, 0.1], [0.82, 0.5], [0.48, 0.9], [0.2, 0.9], [0.52, 0.5]]) g.lineTo(X(x), y * h); g.fill(); } });
    const cm = [chev(-1), chev(1)], plate = new THREE.PlaneGeometry(0.9, 0.9), back = std('#6c706f', 0.6, 0.4); let last = -99, hair = 0;
    for (let i = 20; i < t.n - 20; i++) {
      const k = Math.abs(t.kappa[i]); if (k < 1 / 40 || i * DS - last < 60) continue; let j = i, pk = 0; while (j < t.n - 5 && Math.abs(t.kappa[j]) > 1 / 46) { pk = Math.max(pk, Math.abs(t.kappa[j])); j++; } last = j * DS; const dir = Math.sign(t.kappa[i]), L = (j - i) * DS;
      const cnt = clamp(Math.round(L / 9), 2, 6); for (let q = 0; q < cnt; q++) { // boards round the outside of the bend, facing the traffic
        const s = i * DS + (L * (q + 0.9)) / (cnt + 0.4), g = this.stand(s, -dir, 2.15, { level: true }), yaw = t.sample(t.heading, s - 12); this.add(cyl(0.035, 0.035, 1.5, 0, 0.75, 0, 6), pole, g); const a = this.add(plate.clone(), dir > 0 ? cm[1] : cm[0], g); a.position.y = 1.5; g.rotation.y = -yaw - Math.PI / 2; const b = this.add(plate.clone().rotateY(Math.PI), back, g); b.position.set(0, 1.5, -0.02); }
      if (pk > 1 / 24) { hair++; const g = this.stand(Math.max(10, i * DS - 62), dir, 2.3, { level: true }); g.rotation.y = -t.sample(t.heading, i * DS - 62) - Math.PI / 2; this.add(cyl(0.04, 0.04, 2.1, 0, 1.05, 0, 6), pole, g); const m = sign([{ t: 'HAIRPIN ' + hair, size: 0.24, y: 0.86 }], { w: 1, h: 1.25, bg: '#eee8d8', border: '#a81e16', draw: (c, w, h) => { c.strokeStyle = '#15130f'; c.lineWidth = w * 0.09; c.beginPath(); const X = (x: number) => (dir > 0 ? x : 1 - x) * w; c.moveTo(X(0.32), h * 0.68); c.lineTo(X(0.32), h * 0.34); c.bezierCurveTo(X(0.32), h * 0.08, X(0.7), h * 0.08, X(0.7), h * 0.34); c.lineTo(X(0.7), h * 0.52); c.stroke(); c.fillStyle = '#15130f'; c.beginPath(); c.moveTo(X(0.57), h * 0.5); c.lineTo(X(0.83), h * 0.5); c.lineTo(X(0.7), h * 0.66); c.fill(); } }); const a = this.add(new THREE.PlaneGeometry(1, 1.25), m, g); a.position.y = 1.9; const b = this.add(new THREE.PlaneGeometry(1, 1.25).rotateY(Math.PI), back, g); b.position.set(0, 1.9, -0.02); }
      i = j;
    }
    // milestones: yellow cap, name and distance left to the summit
    const stoneG = (() => { const s = new THREE.Shape(); s.moveTo(-0.26, -0.3); s.lineTo(0.26, -0.3); s.lineTo(0.26, 0.55); s.absarc(0, 0.55, 0.26, 0, Math.PI, false); return new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -0.16); })(), white = propMaterial(this.plaster, { metres: 1, local: true, tint: '#fffaf0', bump: 0.4 });
    for (let s = t.startS + 300, n = 0; s < t.finishS - 60; s += 430, n++) { const g = this.stand(s, n % 2 ? 1 : -1, 1.75, { level: true }); g.rotation.y = -t.sample(t.heading, s) - Math.PI / 2; this.add(stoneG, white, g); const km = ((t.finishS - s) / 1000).toFixed(1), m = sign([{ t: t.def.to.toUpperCase().split(' ')[0], size: 0.13, y: 0.5 }, { t: `${km} km`, size: 0.17, y: 0.68 }], { w: 0.5, h: 0.84, bg: '#e9e2d0', px: 300, worn: 0.8, draw: (c, w, h) => { c.fillStyle = '#e0a912'; c.fillRect(0, 0, w, h * 0.34); } }); const pg = new THREE.ShapeGeometry((() => { const q = new THREE.Shape(); q.moveTo(-0.25, 0); q.lineTo(0.25, 0); q.lineTo(0.25, 0.55); q.absarc(0, 0.55, 0.25, 0, Math.PI, false); return q; })(), 10), uv = pg.attributes.uv, po = pg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, po.getX(i) / 0.5 + 0.5, po.getY(i) / 0.84); const f = this.add(pg, m, g, false); f.position.z = 0.02; }
    // the humour of hill-road signboards
    const quips = ['DRIFT LIKE NOBODY IS FILMING', 'THE VALLEY IS FULL. PLEASE STAY ON THE ROAD', 'BRAKES ARE TEMPORARY, VIEWS ARE FOREVER', 'IF YOU CAN READ THIS, COUNTERSTEER', 'SLOW IS SMOOTH. SMOOTH IS SIDEWAYS', 'MOUNTAINS HAVE RIGHT OF WAY', 'GEAR DOWN, CHEER UP'];
    for (let s = 620 + R() * 120; s < t.finishS - 200; s += 760 + R() * 260) { const side = R() < 0.5 ? -1 : 1; if (t.sample(t.bridge, s) > 0 || this.blocked(t.place(s, side * 9).x, t.place(s, side * 9).z, 3)) continue; const g = this.stand(s, side, 2.6, { level: true, clear: 2.5 }); g.rotation.y = -t.sample(t.heading, s) - Math.PI / 2 - side * 0.12; const q = quips.splice((R() * quips.length) | 0, 1)[0]; if (!q) break; const w = q.split(' '), mid = Math.ceil(w.length / 2), m = sign([{ t: w.slice(0, mid).join(' '), size: 0.34 }, { t: w.slice(mid).join(' '), size: 0.34 }], { w: 2.7, h: 1.05, bg: '#e8b41d', border: '#171410' }); this.add([cyl(0.045, 0.045, 2.2, -0.9, 1, -0.06, 6), cyl(0.045, 0.045, 2.2, 0.9, 1, -0.06, 6)], pole, g); const b = this.add(box(2.7, 1.05, 0.04), back, g), f = this.add(new THREE.PlaneGeometry(2.7, 1.05), m, g); b.position.y = f.position.y = 1.75; f.position.z = 0.03; }
  }

  private gates() {
    const t = this.race.track, d = t.def, steel = std('#22252a', 0.5, 0.6);
    for (const [s, top, sub] of [[t.startS + 1, `${d.name.toUpperCase()}`, `${d.native}  ·  ${d.from} → ${d.to}`], [t.finishS + 1, 'SUMMIT', `घाट माथा  ·  ${Math.round(t.sample(t.y, t.finishS))} m`]] as [number, string, string][]) {
      const p = t.place(s, 0), g = new THREE.Group(), W = t.sample(t.half, s) + 2.3; g.position.set(p.x, t.sample(t.y, s), p.z); g.rotation.y = -p.heading - Math.PI / 2; this.group.add(g);
      const truss: THREE.BufferGeometry[] = []; for (const q of [-1, 1]) { for (const [a, b] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) truss.push(cyl(0.04, 0.04, 6.9, q * W + a, 3.1, b, 6)); for (let y = 0; y < 9; y++) truss.push(new THREE.CylinderGeometry(0.02, 0.02, 0.86, 4).rotateZ(y % 2 ? 0.62 : -0.62).translate(q * W, 0.3 + y * 0.68, 0.25), new THREE.CylinderGeometry(0.02, 0.02, 0.86, 4).rotateZ(y % 2 ? 0.62 : -0.62).translate(q * W, 0.3 + y * 0.68, -0.25)); }
      truss.push(box(W * 2 + 0.6, 0.08, 0.6, 0, 6.5, 0), box(W * 2 + 0.6, 0.08, 0.6, 0, 5.05, 0)); this.add(truss, steel, g);
      const m = sign([{ t: top, size: 0.9, color: '#f4ead2', font: 'Teko' }, { t: sub, size: 0.4, color: '#e9b824' }], { w: W * 2 + 0.3, h: 1.45, bg: '#14211f', px: 90, worn: 0.3 }); const b = this.add(new THREE.PlaneGeometry(W * 2 + 0.3, 1.45), m, g); b.position.set(0, 5.78, 0.34); const b2 = this.add(new THREE.PlaneGeometry(W * 2 + 0.3, 1.45).rotateY(Math.PI), m, g); b2.position.set(0, 5.78, -0.34);
      // marigold garlands, as on every gate worth driving through
      const n = Math.round(W * 2 * 5), fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.085, 0), std('#ffffff', 0.9), n * 2), M = new THREE.Matrix4(), C = new THREE.Color(); for (let i = 0; i < n * 2; i++) { const u = (i / (n * 2)) * 6, f = u % 1, x = -W + (i / (n * 2)) * W * 2; M.makeRotationY(i).setPosition(x, 5.02 - 0.75 * 4 * f * (1 - f), 0.42); fl.setMatrixAt(i, M); fl.setColorAt(i, C.set(i % 7 < 4 ? '#f08a12' : '#f6c21c')); } fl.castShadow = true; fl.computeBoundingSphere(); g.add(fl);
    }
    // bunting over the grid and small flags at the finish
    const fm = std('#ffffff', 0.85, 0, { side: THREE.DoubleSide }), fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([-0.16, 0, 0, 0.16, 0, 0, 0, -0.36, 0.05], 3)); fg.computeVertexNormals(); const L: THREE.Matrix4[] = []; for (const s of [t.startS - 14, t.startS - 30, t.finishS + 16, t.finishS + 32]) { const a = t.place(s, -t.sample(t.half, s) - 1.6), b = t.place(s, t.sample(t.half, s) + 1.6), h = -t.sample(t.heading, s) - Math.PI / 2; this.add([cyl(0.05, 0.06, 5.4, a.x, a.y + 2.4, a.z, 6), cyl(0.05, 0.06, 5.4, b.x, b.y + 2.4, b.z, 6)], steel); for (let i = 1; i < 34; i++) { const u = i / 34; L.push(new THREE.Matrix4().makeRotationY(h).setPosition(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + 5 - 3.2 * u * (1 - u), lerp(a.z, b.z, u))); } }
    const im = new THREE.InstancedMesh(fg, fm, L.length), C = new THREE.Color(); L.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, C.set(['#e0701a', '#f1e9d6', '#2d7a46', '#e6b01c'][i % 4])); }); im.castShadow = true; im.frustumCulled = false; this.group.add(im);
  }

  private coneMesh() {
    const n = this.race.cones.length; if (!n) return; const g = mergeGeometries([box(0.42, 0.04, 0.42, 0, 0.02, 0), cyl(0.035, 0.16, 0.7, 0, 0.38, 0, 14)].map(plain))!, m = std('#e2541b', 0.6);
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <color_fragment>', 'if ((vH > .30 && vH < .44) || (vH > .54 && vH < .62)) diffuseColor.rgb = vec3(.72); if (vH < .045) diffuseColor.rgb = vec3(.02);'); }; m.customProgramCacheKey = () => 'cone' + mode.lite;
    const c = (this.cones = new THREE.InstancedMesh(g, m, n)); c.castShadow = c.receiveShadow = true; c.frustumCulled = false; this.group.add(c); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
    const put = () => { this.race.cones.forEach((k, i) => { const fl = k.hit ? clamp(k.rot, 0, 99) : 0; c.setMatrixAt(i, M.compose(P.set(k.x, k.y + (k.hit ? 0.15 : 0), k.z), Q.setFromEuler(E.set(fl, k.s, fl * 0.7)), S)); }); c.instanceMatrix.needsUpdate = true; }; put(); this.tick.push(() => { if (this.race.cones.some((k) => k.hit && (k.vx || k.vz))) put(); });
  }

  // ---------- landmarks
  private landmark(m: Landmark, s: number, side: -1 | 1) {
    const t = this.race.track;
    switch (m.kind) {
      case 'village': { for (let k = 0; k < 7; k++) { const q = (k % 2 ? 1 : -1) as 1 | -1, ss = clamp(s - 70 + k * 27, 6, t.length - 20); this.house(ss, q * side as 1 | -1, 9 + (k * 37 % 5), k); } break; }
      case 'teastall': this.stall(s, side, m.text ?? 'CHAI'); break;
      case 'shrine': this.shrine(s, side); break;
      case 'hoarding': { const g = this.stand(s, side, 3.2, { clear: 3 }); g.rotation.y = -t.sample(t.heading, s) - Math.PI / 2 - side * 0.2; const w = (m.text ?? '').split(' · '); this.add([cyl(0.09, 0.09, 4.6, -1.7, 2, -0.1, 8), cyl(0.09, 0.09, 4.6, 1.7, 2, -0.1, 8)], this.rust, g); const b = this.add(box(4.6, 2, 0.08), this.rust, g), f = this.add(new THREE.PlaneGeometry(4.6, 2), sign(w.map((x, i) => ({ t: x, size: i ? 0.5 : 0.62, color: i ? '#b3261e' : '#171410' })), { w: 4.6, h: 2, bg: '#efe6cf', border: '#171410', px: 100 }), g); f.position.set(0, 3.4, 0.05); b.position.y = 3.4; break; }
      case 'checkpost': this.checkpost(s, m.text ?? 'CHECKPOST'); break;
      case 'viewpoint': this.viewpoint(s, side, m.text ?? 'VIEW POINT'); break;
      case 'mast': { const g = this.stand(s, side, 34, { clear: 4 }), L: THREE.BufferGeometry[] = []; for (let y = 0; y < 14; y++) { const w = lerp(1.5, 0.3, y / 14); for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2; L.push(cyl(0.05, 0.05, 2.6, Math.cos(a) * w, y * 2.5 + 1.2, Math.sin(a) * w, 5)); } L.push(box(w * 1.5, 0.06, 0.06, 0, y * 2.5, w * 0.7), box(0.06, 0.06, w * 1.5, w * 0.7, y * 2.5, 0)); } L.push(cyl(0.5, 0.5, 0.5, 0.6, 28, 0, 14), cyl(0.5, 0.5, 0.5, -0.6, 24, 0.2, 14)); this.add(L, std('#b04a36', 0.6, 0.4), g); break; }
      case 'windmills': this.windmills(s, side); break;
      case 'fort': this.fort(); break;
      case 'viaduct': this.viaduct(s, side, m.size ?? 1); break;
      case 'railbridge': this.railbridge(s, m.size ?? 1); break;
      case 'gallery': this.gallery(s, side, m.size ?? 60); break;
      case 'waterfall': this.waterfall(s, side, m.size ?? 1); break;
      case 'lake': break; // carved by the heightfield
    }
  }

  /** Konkan house: washed walls, deep tiled roof, a verandah on posts. */
  private house(s: number, side: 1 | -1, off: number, k: number) {
    const R = rng(k * 91 + 3), g = this.stand(s, side, off, { clear: 7 }), w = 7 + R() * 3, d = 5.5 + R() * 1.5, h = 2.9, wall = propMaterial(this.plaster, { metres: 3, tint: ['#e9d9b4', '#9fc3c4', '#e7b79a', '#dfe3d3', '#c9d7a6', '#e6c6c0'][k % 6], bump: 0.5 }), dark = std('#15130f', 0.35); g.rotation.y += Math.PI + (R() - 0.5) * 0.2; g.position.y -= 0.2;
    this.add([box(w, h + 1.5, d, 0, h / 2 - 0.75, 0)], wall, g); this.add([box(w + 0.5, 1.8, d + 0.5, 0, -0.75, 0), box(w, 0.5, 2, 0, -0.1, d / 2 + 1)], this.lat, g);
    const rf = (W: number, D: number, H: number, y: number, z: number) => { const a = new THREE.BufferGeometry(), x = W / 2, q = D / 2, e = W / 2 - Math.min(1.6, W * 0.2); const P = [-x, 0, q, x, 0, q, e, H, 0, -x, 0, q, e, H, 0, -e, H, 0, x, 0, -q, -x, 0, -q, -e, H, 0, x, 0, -q, -e, H, 0, e, H, 0, x, 0, q, x, 0, -q, e, H, 0, -x, 0, -q, -x, 0, q, -e, H, 0]; a.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); a.computeVertexNormals(); a.translate(0, y, z); return a; };
    this.add(rf(w + 1.7, d + 1.9, 2.3, h - 0.25, 0), this.roof, g); const pr = new THREE.PlaneGeometry(w + 1, 2.9).rotateX(-Math.PI / 2 + 0.42).translate(0, h - 0.5, d / 2 + 1.35); this.add(pr, this.roof, g);
    this.add([-1, -0.33, 0.33, 1].map((u) => cyl(0.08, 0.09, 2.4, u * w * 0.46, 1.1, d / 2 + 2.3, 8)), this.wood, g); this.add([box(0.95, 2, 0.1, 0, 1, d / 2 + 0.01), box(1.1, 1, 0.1, -w * 0.3, 1.45, d / 2 + 0.01), box(1.1, 1, 0.1, w * 0.3, 1.45, d / 2 + 0.01)], dark, g); this.add([box(1.3, 0.1, 0.2, -w * 0.3, 0.9, d / 2 + 0.05), box(1.3, 0.1, 0.2, w * 0.3, 0.9, d / 2 + 0.05), box(0.08, 1, 0.14, -w * 0.3, 1.45, d / 2 + 0.04), box(0.08, 1, 0.14, w * 0.3, 1.45, d / 2 + 0.04), box(0.08, 2, 0.14, 0, 1, d / 2 + 0.04)], this.wood, g);
  }

  private stall(s: number, side: 1 | -1, text: string) {
    const g = this.stand(s, side, 4.6, { clear: 5 }); g.rotation.y += Math.PI; // +z now faces the road
    const blue = propMaterial(this.plaster, { metres: 2, tint: '#3f7f8e', bump: 0.4 }); this.add([box(4.4, 2.5, 0.1, 0, 1.2, -1.5), box(0.1, 2.5, 2.4, -2.2, 1.2, -0.35), box(4.4, 1, 0.5, 0, 0.45, 0.95)], blue, g); this.add(box(4.9, 0.05, 4, 0, 0, 0).rotateX(0.1).translate(0, 2.65, 0.35), this.tin, g); this.add([[-2.2, 2.1], [2.2, 2.1], [2.2, -1.5]].map(([x, z]) => cyl(0.05, 0.05, 2.7, x, 1.3, z, 6)), this.wood, g);
    this.add([box(1.9, 0.06, 0.32, -1.1, 0.46, 2.9), box(1.9, 0.06, 0.32, 1.3, 0.46, 2.9), ...[-1.9, -0.3, 0.5, 2.1].map((x) => box(0.06, 0.46, 0.28, x, 0.23, 2.9))], this.wood, g); this.add([cyl(0.2, 0.17, 0.3, 0.8, 1.1, 0.95, 16), cyl(0.15, 0.12, 0.24, 1.3, 1.07, 0.9, 16), cyl(0.05, 0.05, 0.1, 0.8, 1.3, 0.95, 8)], std('#c9ccca', 0.28, 1), g);
    this.add([0, 1, 2, 3, 4].map((i) => cyl(0.07, 0.07, 0.24, -1.7 + i * 0.22, 1.08, 0.95, 10)), std('#b5601c', 0.2), g); const b = this.add(new THREE.PlaneGeometry(4.2, 0.72), sign([{ t: text, size: 0.56, color: '#fbf3dc' }], { w: 4.2, h: 0.72, bg: '#b3261e', border: '#f0c02e' }), g); b.position.set(0, 2.42, 2.42); b.rotation.x = -0.05;
    const bulb = this.add(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffc46b', emissiveIntensity: 7 }), g, false); bulb.position.set(0, 2.1, 0.6); this.spots.push({ kind: 'smoke', pos: g.localToWorld(new THREE.Vector3(1.6, 2.6, 0)), size: 0.5 });
  }

  /** Roadside temple: stepped plinth, curved spire, kalash, saffron flag. */
  private shrine(s: number, side: 1 | -1) {
    const g = this.stand(s, side, 6, { clear: 4.5 }); g.rotation.y += Math.PI; const white = propMaterial(this.plaster, { metres: 2, tint: '#f2e4cf', bump: 0.4 }), red = propMaterial(this.plaster, { metres: 2, tint: '#c2512b', bump: 0.4 });
    this.add([box(4.2, 1.6, 4.2, 0, -0.4, 0), box(3.6, 0.3, 3.6, 0, 0.55, 0)], this.lat, g); this.add([box(2.3, 2.1, 2.3, 0, 1.7, -0.2), ...[[-0.95, 1.35], [0.95, 1.35]].map(([x, z]) => cyl(0.12, 0.14, 2, x, 1.7, z, 10)), box(2.7, 0.22, 3.5, 0, 2.82, 0.2)], white, g);
    const pr = new THREE.LatheGeometry(Array.from({ length: 12 }, (_, i) => { const u = i / 11; return new THREE.Vector2(1.35 * Math.pow(1 - u, 0.62) + 0.1 + (i % 2) * 0.05, u * 3.1); }), 8).rotateY(Math.PI / 8).translate(0, 2.9, -0.2); this.add([pr, box(2.5, 0.12, 2.5, 0, 2.96, -0.2)], red, g); this.add([new THREE.SphereGeometry(0.2, 14, 10).translate(0, 6.15, -0.2), cyl(0.02, 0.08, 0.4, 0, 6.45, -0.2, 8)], std('#d9a53a', 0.25, 1), g); this.add(box(1, 1.6, 0.1, 0, 1.45, 0.96), std('#120d0a', 0.6), g);
    const lamp = this.add(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ff9a3c', emissiveIntensity: 9 }), g, false); lamp.position.set(0, 1.1, 1.05); this.add(cyl(0.04, 0.05, 7.2, 2.3, 3.2, 1.5, 8), this.wood, g); this.flag(g, 2.3, 6.3, 1.5, '#e8701a');
  }
  private flag(g: THREE.Object3D, x: number, y: number, z: number, color: string, k = 1) { const geo = new THREE.PlaneGeometry(1.5 * k, 0.9 * k, 14, 5).translate(0.75 * k, 0, 0), p0 = (geo.attributes.position.array as Float32Array).slice(), m = this.add(geo, std(color, 0.85, 0, { side: THREE.DoubleSide }), g); m.userData.moves = true; m.position.set(x, y, z); this.tick.push((t) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const u = p0[i * 3] / (1.5 * k), v = p0[i * 3 + 1]; p.setXYZ(i, p0[i * 3], v * (1 - u * 0.75) - u * u * 0.14 * k, Math.sin(t * 7 - u * 6 + x) * 0.16 * u * k); } p.needsUpdate = true; geo.computeVertexNormals(); }); }

  private checkpost(s: number, text: string) {
    const t = this.race.track, p = t.place(s, 0), g = new THREE.Group(), W = t.sample(t.half, s) + 1.9; g.position.set(p.x, t.sample(t.y, s), p.z); g.rotation.y = -p.heading - Math.PI / 2; this.group.add(g); this.clear.push({ x: p.x, z: p.z, r: W + 5 });
    this.add([-1, 1].flatMap((q) => [box(0.5, 5.4, 0.5, q * W, 2.5, 0), box(0.5, 5.4, 0.5, q * W, 2.5, -4)]), this.conc, g); this.add(box(W * 2 + 2.6, 0.5, 6.4, 0, 5.3, -2), this.tin, g); this.add(box(W * 2, 0.95, 0.1, 0, 5.95, 1.1), this.rust, g); this.add(new THREE.PlaneGeometry(W * 2, 0.95).translate(0, 5.95, 1.16), sign([{ t: text, size: 0.7, color: '#fff7e2' }], { w: W * 2, h: 0.95, bg: '#17406b', border: '#fff7e2', px: 90 }), g);
    for (const q of [-1, 1]) { const c = propMaterial(this.plaster, { metres: 2, tint: '#dfe6e4', bump: 0.3 }); this.add([box(1.9, 2.7, 2.5, q * (W + 1.6), 1.2, -2)], c, g); this.add([box(1.96, 0.9, 1.6, q * (W + 1.6), 1.75, -2), box(1.3, 0.9, 2.56, q * (W + 1.6), 1.75, -2)], std('#10181c', 0.08), g); const pole = this.add(cyl(0.05, 0.07, 4.4, 0, 2.2, 0, 8), std('#d8412b', 0.5), g); pole.position.set(q * (W - 0.1), 1, 0.7); pole.rotation.z = -q * 0.12; }
    const tube = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#dff0ff', emissiveIntensity: 3.5 }); this.add([-0.5, 0.5].map((u) => box(1.5, 0.06, 0.1, u * W, 5, -2)), tube, g, false);
  }

  private viewpoint(s: number, side: 1 | -1, text: string) {
    const t = this.race.track, g = this.stand(s, side, 5.4, { level: true, clear: 6 }); g.rotation.y += Math.PI;
    const o = this.add([cyl(4.2, 4.6, 6, 0, -2.95, -0.6, 18)], this.stone, g); void o; this.add(Array.from({ length: 11 }, (_, i) => { const a = Math.PI + (i / 10) * Math.PI; return cyl(0.05, 0.05, 1.05, Math.cos(a) * 4, 0.55, Math.sin(a) * 4 - 0.6, 6); }), this.rust, g); for (const y of [0.6, 1.05]) { const r = this.add(new THREE.TorusGeometry(4, 0.035, 6, 30, Math.PI).rotateX(-Math.PI / 2).translate(0, y, -0.6), this.rust, g); void r; }
    // open pavilion
    this.add([0, 1, 2, 3, 4, 5].map((i) => cyl(0.1, 0.12, 2.6, Math.cos(i * TAU / 6) * 1.9, 1.3, Math.sin(i * TAU / 6) * 1.9 - 0.9, 8)), propMaterial(this.plaster, { metres: 2, tint: '#eee2c8' }), g); this.add(new THREE.ConeGeometry(2.8, 1.5, 6).translate(0, 3.3, -0.9), this.roof, g); this.add([box(1.8, 0.1, 0.45, 0, 0.5, -1.2), box(0.1, 0.5, 0.4, -0.7, 0.25, -1.2), box(0.1, 0.5, 0.4, 0.7, 0.25, -1.2)], this.conc, g);
    const b = this.stand(s - 16, side, 2.4, { level: true }); b.rotation.y = -t.sample(t.heading, s - 16) - Math.PI / 2; this.add(cyl(0.05, 0.05, 2, 0, 1, -0.05, 6), this.rust, b); const m = this.add(new THREE.PlaneGeometry(2.1, 0.62), sign([{ t: text, size: 0.46, color: '#fff7e2' }], { w: 2.1, h: 0.62, bg: '#1d5a35', border: '#fff7e2' }), b); m.position.y = 1.9;
  }

  private windmills(s: number, side: 1 | -1) {
    const t = this.race.track, white = std('#e6e8e6', 0.45); const blade = (() => { const sh = new THREE.Shape(); sh.moveTo(-0.5, 0); sh.lineTo(0.5, 0); sh.quadraticCurveTo(1.5, 4, 0.9, 7); sh.lineTo(0.12, 27); sh.lineTo(-0.2, 27); sh.lineTo(-0.55, 5); return new THREE.ExtrudeGeometry(sh, { depth: 0.25, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 1 }); })();
    for (let k = 0; k < 5; k++) { const p = t.place(clamp(s - 330 + k * 150, 0, t.length), side * (150 + (k % 2) * 95)), y = this.heightAt(p.x, p.z), g = new THREE.Group(); g.position.set(p.x, y, p.z); g.rotation.y = Math.PI / 2 + 0.5; this.group.add(g); this.add(cyl(1, 1.9, 58, 0, 28, 0, 18), white, g); this.add(box(2.4, 2.6, 7, 0, 58, 0.6), white, g); const r = new THREE.Group(); r.userData.moves = true; r.position.set(0, 58, 4.6); g.add(r); this.add(new THREE.SphereGeometry(1.5, 14, 10), white, r); for (let b = 0; b < 3; b++) { const q = this.add(blade, white, r); q.rotation.z = (b * TAU) / 3; } this.tick.push((tm) => (r.rotation.z = tm * 0.9 + k * 1.7)); }
  }

  private fort() {
    const hf = this.race.field, t = this.race.track, m = t.def.landmarks.find((q) => q.kind === 'fort')!, p = t.place(m.at * t.length, (m.side ?? 1) * 210), R = rng(5), n = 13, pts: [number, number, number][] = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * TAU, q = 58 + 10 * Math.sin(a * 2 + 1) + R() * 6, x = p.x + Math.cos(a) * q * 1.3, z = p.z + Math.sin(a) * q; pts.push([x, hf.height(x, z), z]); }
    const wall: THREE.BufferGeometry[] = [], tow: THREE.BufferGeometry[] = []; for (let k = 0; k < n; k++) { const a = pts[k], b = pts[(k + 1) % n], L = Math.hypot(b[0] - a[0], b[2] - a[2]), h = -Math.atan2(b[2] - a[2], b[0] - a[0]), seg = Math.ceil(L / 7); for (let q = 0; q < seg; q++) { const u = (q + 0.5) / seg, x = lerp(a[0], b[0], u), z = lerp(a[2], b[2], u), y = hf.height(x, z); if (R() < 0.07) continue; const H = 10.5 - R() * 1.4; wall.push(new THREE.BoxGeometry(L / seg + 0.2, H + 8, 2).rotateY(h).translate(x, y + H / 2 - 4, z)); for (const e of [-0.32, 0, 0.32]) if (R() < 0.82) wall.push(new THREE.BoxGeometry(1.3, 1.5, 0.9).translate((e * L) / seg, 0, 0).rotateY(h).translate(x, y + H + 0.5, z)); } tow.push(cyl(5.6, 7, 26, a[0], a[1] + 1, a[2], 16), cyl(6.1, 5.7, 1, a[0], a[1] + 12.6, a[2], 16)); }
    this.add([...wall, ...tow], this.stone); const top = new THREE.Group(); top.position.set(p.x, hf.height(p.x, p.z), p.z); this.group.add(top); this.add([box(14, 6, 9, 0, 2.5, 0), box(8, 4, 12, 9, 1.5, 4)], this.stone, top); this.add(cyl(0.12, 0.16, 17, 0, 12, 0, 8), this.wood, top); this.flag(top, 0, 19, 0, '#e8701a', 4);
  }

  /** The railway incline: tall masonry arches crossing the hillside beside the road. */
  private viaduct(s: number, side: 1 | -1, k: number) {
    const t = this.race.track, a = t.place(clamp(s - 70, 5, t.length), side * 62), b = t.place(clamp(s + 80, 5, t.length), side * 58), L = Math.hypot(b.x - a.x, b.z - a.z), h = -Math.atan2(b.z - a.z, b.x - a.x), top = Math.max(t.sample(t.y, s + 80), t.sample(t.y, s)) + 9 * k, n = Math.round(L / 13), bay = L / n, G: THREE.BufferGeometry[] = [], sh = new THREE.Shape(), rr = bay / 2 - 1.3; sh.moveTo(-bay / 2, 0); sh.lineTo(bay / 2, 0); sh.lineTo(bay / 2, -2 - rr); sh.lineTo(rr, -2 - rr); sh.absarc(0, -2 - rr, rr, 0, Math.PI, false); sh.lineTo(-bay / 2, -2 - rr); const arch = new THREE.ExtrudeGeometry(sh, { depth: 5.4, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -2.7);
    const pl = (g: THREE.BufferGeometry, u: number, y: number) => g.clone().rotateY(h).translate(lerp(a.x, b.x, u), y, lerp(a.z, b.z, u)); for (let i = 0; i < n; i++) G.push(pl(arch, (i + 0.5) / n, top)); for (let i = 0; i <= n; i++) { const u = i / n, x = lerp(a.x, b.x, u), z = lerp(a.z, b.z, u), y = this.heightAt(x, z), H = Math.max(2, top - 2 - rr - y + 3); G.push(pl(box(2.6, H, 5.4), u, top - 2 - rr - H / 2), pl(box(3, 0.5, 5.8), u, top - 2 - rr)); this.clear.push({ x, z, r: 6 }); }
    G.push(pl(box(L + 30, 0.5, 6), 0.5, top + 0.2), pl(box(L + 30, 1, 0.5, 0, 0.9, 2.8), 0.5, top), pl(box(L + 30, 1, 0.5, 0, 0.9, -2.8), 0.5, top)); this.add(G, this.stone); this.add([pl(box(L + 30, 0.16, 0.08, 0, 0.55, 0.8), 0.5, top), pl(box(L + 30, 0.16, 0.08, 0, 0.55, -0.8), 0.5, top)], this.rust); this.train(new THREE.Vector3(a.x, top, a.z), new THREE.Vector3(b.x, top, b.z));
  }
  private train(a: THREE.Vector3, b: THREE.Vector3) {
    const g = new THREE.Group(); g.userData.moves = true; const red = std('#7c1f1a', 0.45, 0.2), blue = std('#1f4f80', 0.5, 0.15), dark = std('#11151a', 0.15); g.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); this.group.add(g); for (let i = 0; i < 7; i++) { const x = -i * 15.2; this.add(box(14.4, 3.1, 2.9, x, 2.5, 0), i ? blue : red, g); this.add([box(13.4, 0.9, 2.96, x, 3, 0), box(12, 0.7, 2.2, x, 0.7, 0)], dark, g); this.add(box(14.2, 0.25, 2.5, x, 4.15, 0), std('#8d9294', 0.6), g); }
    const L = a.distanceTo(b), d = b.clone().sub(a).normalize(); this.tick.push((t) => { const u = ((t * 13) % (L + 900)) - 260; g.visible = u > -14 && u < L + 118; g.position.copy(a).addScaledVector(d, clamp(u, -14, L + 118)); });
  }

  /** Steel girder railway bridge straight over the road. */
  private railbridge(s: number, k: number) {
    const t = this.race.track, p = t.place(s, 0), g = new THREE.Group(), W = t.sample(t.half, s), top = 9 + 2 * k, L = 46; g.position.set(p.x, t.sample(t.y, s), p.z); g.rotation.y = -p.heading - Math.PI / 2 + 0.25; this.group.add(g); this.clear.push({ x: p.x, z: p.z, r: 9 });
    const steel = propMaterial(surf(this.r, 'plaster'), { metres: 2, tint: '#7b8f7c', rough: 0.7, metal: 0.35, bump: 0.4 }), G: THREE.BufferGeometry[] = []; for (const z of [-1.7, 1.7]) { G.push(box(L, 0.35, 0.3, 0, top, z), box(L, 0.3, 0.3, 0, top + 3.2, z)); for (let i = 0; i <= 12; i++) { const x = -L / 2 + (i * L) / 12; G.push(box(0.2, 3.2, 0.2, x, top + 1.6, z)); if (i < 12) G.push(new THREE.BoxGeometry(0.16, 5, 0.12).rotateZ(i < 6 ? -0.87 : 0.87).translate(x + L / 24, top + 1.6, z)); } } for (let i = 0; i <= 24; i++) G.push(box(0.25, 0.2, 3.6, -L / 2 + (i * L) / 24, top + 0.1, 0)); this.add(G, steel, g);
    for (const q of [-1, 1]) { const X = q * (W + 3.6); this.add([box(3, top + 18, 5, X, (top - 18) / 2, 0), box(3.5, 0.6, 5.6, X, top - 0.4, 0)], this.stone, g); } const a = g.localToWorld(new THREE.Vector3(-L / 2 - 4, top - 0.2, 0)), b = g.localToWorld(new THREE.Vector3(L / 2 + 4, top - 0.2, 0)); g.updateMatrixWorld(true); this.train(g.localToWorld(new THREE.Vector3(-L / 2 - 4, top - 0.2, 0)), g.localToWorld(new THREE.Vector3(L / 2 + 4, top - 0.2, 0))); void a; void b;
  }

  /** Rock shed: concrete roof on pillars, open to the valley, so the light strobes as you drive through. */
  private gallery(s0: number, side: 1 | -1, len: number) {
    const t = this.race.track, pos: number[] = [], idx: number[] = [], n = Math.round(len / 2); for (let i = 0; i <= n; i++) { const s = s0 - len / 2 + i * 2, half = t.sample(t.half, s), y = t.sample(t.y, s), P = (d: number, h: number) => { const p = t.place(s, side * d); pos.push(p.x, y + h, p.z); }; P(half + 2.3, -0.5); P(half + 2.3, 5.1); P(-half - 1.9, 5.1); P(-half - 2.3, 5.1); P(-half - 2.3, 5.9); P(half + 6, 7.6); if (i < n) for (let q = 0; q < 5; q++) { const a = i * 6 + q, c = a + 6; idx.push(a, a + 1, c, a + 1, c + 1, c); } }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); const m = propMaterial(this.plaster, { metres: 3, tint: '#aaa69b', side: THREE.DoubleSide }); this.add(g, m);
    const pil: THREE.BufferGeometry[] = []; for (let s = s0 - len / 2; s <= s0 + len / 2 + 0.1; s += 5) { const half = t.sample(t.half, s), p = t.place(s, -side * (half + 1.55)); pil.push(box(0.7, 6, 0.6, 0, 2.3, 0).rotateY(-p.heading).translate(p.x, p.y, p.z)); } for (let s = s0 - len / 2; s < s0 + len / 2; s += 5) { const half = t.sample(t.half, s), p = t.place(s + 2.5, -side * (half + 1.55)); pil.push(box(5, 0.8, 0.35, 0, 0.35, 0).rotateY(-p.heading).translate(p.x, p.y, p.z)); } this.add(pil, m);
    const tube = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffe2b0', emissiveIntensity: 4 }), T: THREE.BufferGeometry[] = []; for (let s = s0 - len / 2 + 5; s < s0 + len / 2; s += 10) { const p = t.place(s, side * 2); T.push(box(1.3, 0.08, 0.12).rotateY(-p.heading).translate(p.x, p.y + 4.95, p.z)); } this.add(T, tube, this.group, false); for (const q of [-1, 1]) { const p = t.place(s0 + (q * len) / 2, side * 20); this.clear.push({ x: p.x, z: p.z, r: 8 }); }
  }

  /** Water follows the rock: a strand mesh draped over the cliff, drawn as falling noise, with mist at the foot. */
  private waterfall(s: number, side: 1 | -1, k: number) {
    const t = this.race.track, half = t.sample(t.half, s), foot = half + 4.2, n = 46, W = (4.5 + 3.6 * k), cols = 11, pos: number[] = [], uv: number[] = [], idx: number[] = [], c = t.place(s, 0), sn = Math.sin(c.heading), cs = Math.cos(c.heading); let fall = 0, py = 0;
    const head = foot + 15 + 7 * k;
    for (let i = 0; i <= n; i++) { const u = i / n, d = side * lerp(head, foot, u); let ym = -1e9; const row: number[][] = []; for (let q = 0; q < cols; q++) { const a = (q / (cols - 1) - 0.5) * W * (0.55 + 0.6 * u) + Math.sin(u * 5 + k) * 1.2 * (1 - u), x = c.x - sn * d + cs * a, z = c.z + cs * d + sn * a, y = this.heightAt(x, z); ym = Math.max(ym, y); row.push([x, y, z]); } if (i) fall += Math.hypot(py - ym, (head - foot) / n); py = ym; row.forEach(([x, y, z], q) => { pos.push(x - sn * -side * -0.9, Math.max(y, ym - 1.1) + 0.45, z + cs * -side * 0.9); uv.push(q / (cols - 1), fall); }); if (i < n) for (let q = 0; q < cols - 1; q++) { const a = i * cols + q, b = a + cols; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const time = { value: 0 }, m = lit({ color: '#ffffff', roughness: 0.35, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uTime: time, uFall: { value: fall } }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = uv;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vU; uniform float uTime, uFall; ${SURF_GLSL}`).replace('#include <map_fragment>', `{ float e = vU.y / uFall, x = (vU.x - .5) * 2.; float a = sN(vec2(vU.x * 9., vU.y * .32 - uTime * 2.6)), b = sN(vec2(vU.x * 23., vU.y * .7 - uTime * 4.2)), c = sN(vec2(vU.x * 51., vU.y * 1.3 - uTime * 6.)), s = a * .45 + b * .35 + c * .2; float body = smoothstep(1., .35, abs(x) + (sN(vec2(vU.y * .3, 2.)) - .5) * .5); float A = smoothstep(.34, .72, s + body * .30 - .12) * body * smoothstep(0., .05, e); diffuseColor.rgb = mix(vec3(.42,.50,.50), vec3(.86,.90,.90), smoothstep(.45, .8, s)); diffuseColor.a = A * .92; }`); }; m.customProgramCacheKey = () => 'fall' + mode.lite; const o = this.add(g, m, this.group, false); o.renderOrder = 3; this.tick.push((tm) => (time.value = tm));
    const f = t.place(s, side * (foot - 0.6)); this.spots.push({ kind: 'mist', pos: new THREE.Vector3(f.x, f.y + 0.6, f.z), size: 1 + k }); // boulders at the foot
    const R = rng(Math.round(s)), rocks: THREE.BufferGeometry[] = []; for (let i = 0; i < 14; i++) { const a = (R() - 0.5) * W * 2.6, p = t.place(s + a, side * (foot + 0.2 + R() * 3)), q = new THREE.IcosahedronGeometry(0.35 + R() * 0.9, 2), P = q.attributes.position; for (let v = 0; v < P.count; v++) { const l = 1 + 0.28 * Math.sin(P.getX(v) * 5 + i) * Math.cos(P.getZ(v) * 4 + P.getY(v) * 6 + i); P.setXYZ(v, P.getX(v) * l, P.getY(v) * l * 0.75, P.getZ(v) * l); } q.computeVertexNormals(); rocks.push(q.translate(p.x, this.heightAt(p.x, p.z) + 0.1, p.z)); } this.add(rocks, propMaterial(surf(this.r, t.def.rock === 'laterite' ? 'laterite' : 'basalt'), { metres: 2.2, rough: 0.55 }));
  }
}
