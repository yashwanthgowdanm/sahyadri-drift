// PEOPLE: spectators at the grid, the summit, tea stalls and behind the barriers on the good bends. Umbrellas when it rains.
import * as THREE from 'three';
import url from '../assets/people.bin?url';
import { rng } from '../core/math';
import { lit, mode } from '../render/lite';
import type { Race } from '../sim/race';

let parts: THREE.BufferGeometry[] | null = null;
export async function loadPeople() {
  if (parts) return; const b = await (await fetch(url)).arrayBuffer(), n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as Record<'p' | 'n' | 'c' | 'i', [number, number]>[], o = 4 + n;
  parts = head.map((q) => { const g = new THREE.BufferGeometry(), P = new Int16Array(b, o + q.p[0], q.p[1]); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P, (v) => v / 8000), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, o + q.n[0], q.n[1]), 4, true)); g.setAttribute('part', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(b, o + q.c[0], q.c[1])), 1)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o + q.i[0], q.i[1]), 1)); return g; });
}
const COATS = ['#a8322a', '#e0a91f', '#2f6f62', '#284a7d', '#d9d2c0', '#7a3f6d', '#c9652b', '#3b3f45', '#e9e4da', '#4f7d3a'], LEGS = ['#22262e', '#2f3b52', '#5b5142', '#8d8570', '#1c1c1f'], SKIN = ['#6b4230', '#85573c', '#9c6a48', '#56351f'];

export function placePeople(race: Race, heightAt: (x: number, z: number) => number, amount: number) {
  const group = new THREE.Group(); if (!parts) return group; const t = race.track, R = rng(t.def.seed + 300), L: THREE.Matrix4[][] = parts.map(() => []), C: [THREE.Color, THREE.Color, THREE.Color][][] = parts.map(() => []), um: THREE.Matrix4[] = [], uc: THREE.Color[] = [], M = new THREE.Matrix4();
  const put = (s: number, side: number, off: number, cheer: number) => { if (t.sample(t.bridge, s) > 0.05) return; const d = side * (t.sample(t.half, s) + off), p = t.place(s, d), y = off < 3 ? p.y - 0.1 : heightAt(p.x, p.z); if (Math.abs(y - p.y) > 2.2) return; const k = R() < cheer ? 2 + ((R() * 2) | 0) : (R() * 2) | 0, yaw = -p.heading + (side > 0 ? Math.PI : 0) + (R() - 0.5) * 0.9 - 0.35 * side, sc = 0.9 + R() * 0.13; M.makeRotationY(yaw).scale(new THREE.Vector3(sc, sc, sc)).setPosition(p.x, y, p.z); L[k].push(M.clone()); const pick = (a: string[]) => new THREE.Color(a[(R() * a.length) | 0]); C[k].push([pick(SKIN), pick(COATS), pick(LEGS)]); if (t.def.mood.rain > 0 && R() < 0.75 && k < 3) { um.push(M.clone()); uc.push(pick(['#1b1c20', '#20242c', '#8d2b24', '#2b5d55', '#d8a520'])); } };
  const crowd = (s: number, side: number, n: number, spread: number, off: number, cheer = 0.4) => { for (let i = 0; i < n * amount; i++) put(s + (R() - 0.5) * spread, side, off + R() * 1.7, cheer); };
  for (const q of [-1, 1]) { crowd(t.startS - 14, q, 14, 46, 2.5); crowd(t.finishS + 4, q, 18, 50, 2.5, 0.65); } for (const l of t.def.landmarks) { const s = l.at * t.length; if (l.kind === 'teastall') { crowd(s, l.side ?? 1, 4, 5, 2.4, 0.1); } if (l.kind === 'viewpoint') crowd(s, l.side ?? 1, 5, 7, 2.6, 0.3); if (l.kind === 'village') crowd(s, l.side ?? 1, 5, 40, 2.6, 0.2); }
  let last = -999; for (let i = 40; i < t.n - 60; i++) if (Math.abs(t.kappa[i]) > 1 / 24 && i * 2 - last > 260) { last = i * 2; crowd(i * 2 + 14, -Math.sign(t.kappa[i]), 6, 16, 2.5, 0.5); }
  const mat = lit({ roughness: 0.85 }); mat.customProgramCacheKey = () => 'people' + mode.lite; mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float part; attribute vec3 cA, cB, cC; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = part < .5 ? cA : part < 1.5 ? cB : part < 2.5 ? cC : vec3(.012); { float h = step(1.25, position.y) * step(1.5, part + 1.6); transformed.y += 0. * h; }'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <color_fragment>', 'diffuseColor.rgb = vP;'); };
  parts.forEach((g0, k) => { const n = L[k].length; if (!n) return; const g = g0.clone(), A = [0, 1, 2].map((q) => { const f = new Float32Array(n * 3); C[k].forEach((c, i) => c[q].toArray(f, i * 3)); return new THREE.InstancedBufferAttribute(f, 3); }); g.setAttribute('cA', A[0]); g.setAttribute('cB', A[1]); g.setAttribute('cC', A[2]); const m = new THREE.InstancedMesh(g, mat, n); L[k].forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); });
  if (um.length) { const g = new THREE.ConeGeometry(0.56, 0.24, 8, 1, true).translate(0.1, 2.02, 0.1), m = new THREE.InstancedMesh(g, lit({ roughness: 0.4, side: THREE.DoubleSide }), um.length); um.forEach((x, i) => { m.setMatrixAt(i, x); m.setColorAt(i, uc[i]); }); m.castShadow = true; m.frustumCulled = false; group.add(m); }
  return group;
}
