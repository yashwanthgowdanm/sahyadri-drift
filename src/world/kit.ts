// KIT: houses, temples, rocks and roadside furniture grown and shaded in Blender (tools/blender/kit.py), ready to set down.
import * as THREE from 'three';
import { loadPak, pakGeo, type Pak, type PakPart } from '../core/pak';
import { lit, mode } from '../render/lite';
import type { PropKind } from '../sim/props';

export interface KitMeta { w: number; d: number; kind: string; board?: [number, number, number, number] | null; lamp?: [number, number, number]; flag?: [number, number, number] }
interface Head { kit: Record<string, { meta: KitMeta | null; parts: Record<string, Record<string, PakPart>> }> }
let pak: Pak<Head> | null = null; const geos = new Map<string, THREE.BufferGeometry>();
export async function loadKit() { pak ??= await loadPak<Head>('kit/world.pak'); }
/** occ = 1 - shade, so shapes without baked shade (attribute missing, reads 0) stay bright. */
export function withOcc(g: THREE.BufferGeometry) { const s = g.attributes.shade; if (s) { const f = new Float32Array(s.count); for (let i = 0; i < f.length; i++) f[i] = 1 - s.getX(i); g.setAttribute('occ', new THREE.BufferAttribute(f, 1)); g.deleteAttribute('shade'); const n = g.attributes.normal, N = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { N[i * 3] = n.getX(i); N[i * 3 + 1] = n.getY(i); N[i * 3 + 2] = n.getZ(i); } g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); } return g; }
export function kit(name: string, node = 'x'): { meta: KitMeta | null; parts: [string, THREE.BufferGeometry][] } {
  const k = pak!.head.kit[name], P = k.parts[node]; return { meta: k.meta, parts: Object.keys(P).map((m) => { const id = name + node + m; let g = geos.get(id); if (!g) { geos.set(id, (g = withOcc(pakGeo(pak!, P[m])))); g.userData.shared = true; } return [m, g]; }) };
}
export const OCC = { vp: '#include <common>\nattribute float occ; varying float vOcc;', vb: '#include <begin_vertex>\nvOcc = occ;', fp: '#include <common>\nvarying float vOcc;', fa: '#include <aomap_fragment>\n{ float a = 1. - clamp(vOcc, 0., 1.); reflectedLight.indirectDiffuse *= a * a * .6 + a * .4; reflectedLight.directDiffuse *= .6 + .4 * smoothstep(0., .35, a);\n#if defined(STANDARD)\n reflectedLight.indirectSpecular *= a;\n#endif\n}' };
export function occluded<M extends THREE.Material>(m: M, key: string): M { const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <common>', OCC.vp).replace('#include <begin_vertex>', OCC.vb); s.fragmentShader = s.fragmentShader.replace('#include <common>', OCC.fp).replace('#include <aomap_fragment>', OCC.fa); }; m.customProgramCacheKey = () => 'occ' + key + mode.lite; return m; }

const COL: Record<string, string> = { black: '#1a1a1b', white: '#e9e5da', orange: '#e2541b', red: '#b3241b', yellow: '#e3ab1a', rust: '#4f4038', wood: '#4a3524', bottle: '#1f5a35' };
/** One shape with the colours painted into its points, for things that move. */
export function propShape(k: PropKind): [THREE.BufferGeometry, THREE.Material] {
  const id = 'shape' + k; let g = geos.get(id); if (!g) { const P = kit(k).parts, n = P.reduce((a, [, q]) => a + q.attributes.position.count, 0), p = new Float32Array(n * 3), nn = new Float32Array(n * 3), c = new Float32Array(n * 3), o = new Float32Array(n), ix: number[] = []; let b = 0; const C = new THREE.Color(); for (const [m, q] of P) { const e = q.attributes.position.count; p.set(q.attributes.position.array as Float32Array, b * 3); nn.set(q.attributes.normal.array as Float32Array, b * 3); o.set(q.attributes.occ.array as Float32Array, b); C.set(COL[m] ?? '#888888'); for (let i = 0; i < e; i++) C.toArray(c, (b + i) * 3); const I = q.index!.array; for (let i = 0; i < I.length; i++) ix.push(I[i] + b); b += e; } g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('occ', new THREE.BufferAttribute(o, 1)); g.setIndex(ix); g.userData.shared = true; geos.set(id, g); }
  return [g, occluded(lit({ vertexColors: true, roughness: 0.55 }), 'prop')];
}
