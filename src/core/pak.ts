// PAK: reads the packed models written by tools/blender/pack.py and tools/build-rigs.mjs.
import * as THREE from 'three';
import { BUILD } from './version';
export type Slot = [number, number];
export interface PakPart { p: Slot; n: Slot; i: Slot; c?: Slot; s?: Slot; u?: Slot; joints?: { n: string; p: number; at: [number, number, number] }[] }
export interface Pak<H> { head: H & { scale?: number }; bin: ArrayBuffer; base: number }
const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/', cache = new Map<string, Promise<Pak<never>>>();
/** The build id keeps a page on the files of its own version while a newer one is being saved. */
export const asset = (path: string) => base + path + (BUILD === 'dev' ? '' : `?v=${BUILD}`);

export function loadPak<H>(path: string): Promise<Pak<H>> {
  const hit = cache.get(path); if (hit) return hit as unknown as Promise<Pak<H>>;
  const p = (async () => { const r = await fetch(asset(path)); if (!r.ok) throw new Error(`${path}: ${r.status}`); let b = await r.arrayBuffer(); const m = new Uint8Array(b, 0, 2); if (m[0] === 0x1f && m[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); const n = new DataView(b).getUint32(0, true); return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), bin: b, base: 4 + n } as Pak<H>; })();
  cache.set(path, p as unknown as Promise<Pak<never>>); p.catch(() => cache.delete(path)); return p;
}
/** own = a private copy of the points, for shapes that get bent. */
export function pakGeo(k: Pak<unknown>, q: PakPart): THREE.BufferGeometry {
  const { bin, base } = k, scale = k.head.scale ?? 1 / 8000, g = new THREE.BufferGeometry(), i16 = new Int16Array(bin, base + q.p[0], q.p[1]), wide = q.p[1] / (q.n[1] / 4), n = q.n[1] / 4, F = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) F[i * 3 + j] = i16[i * wide + j] * scale;
  const nb = new THREE.InterleavedBuffer(new Int8Array(bin, base + q.n[0], q.n[1]), 4); g.setAttribute('position', new THREE.BufferAttribute(F, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(nb, 3, 0, true)); g.setAttribute('shade', new THREE.InterleavedBufferAttribute(nb, 1, 3, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, base + q.i[0], q.i[1]), 1));
  if (q.c && q.c[1] === n * 8) { const cb = new THREE.InterleavedBuffer(new Uint8Array(bin, base + q.c[0], q.c[1]), 8); g.setAttribute('col', new THREE.InterleavedBufferAttribute(cb, 3, 0, true)); g.setAttribute('sur', new THREE.InterleavedBufferAttribute(cb, 4, 3, true)); }
  else if (q.c) g.setAttribute('part', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(bin, base + q.c[0], q.c[1])), 1));
  if (q.s) { const sb = new THREE.InterleavedBuffer(new Uint8Array(bin, base + q.s[0], q.s[1]), 8); g.setAttribute('skinIndex', new THREE.InterleavedBufferAttribute(sb, 4, 0, false)); g.setAttribute('skinWeight', new THREE.InterleavedBufferAttribute(sb, 4, 4, true)); }
  if (q.u) g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bin, base + q.u[0], q.u[1]), (v) => v / 4095), 2));
  return g;
}

/** Path-traced shade stored in the points: darkens soft light and reflections, leaves the sun alone. Chain it after any other onBeforeCompile. */
export function shaded<M extends THREE.Material>(m: M, key: string, more?: (s: THREE.WebGLProgramParametersWithUniforms) => void): M {
  m.onBeforeCompile = (s) => { more?.(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float shade; varying float vShade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;').replace('#include <aomap_fragment>', '{ float a = clamp(vShade, 0., 1.); reflectedLight.indirectDiffuse *= a * a * .55 + a * .45; reflectedLight.directDiffuse *= .55 + .45 * smoothstep(0., .35, a);\n#if defined(STANDARD)\n reflectedLight.indirectSpecular *= mix(a * a, 1., .12); reflectedLight.directSpecular *= smoothstep(0., .3, a);\n #ifdef USE_CLEARCOAT\n clearcoatSpecularIndirect *= mix(a * a, 1., .15);\n #endif\n#endif\n }'); };
  m.customProgramCacheKey = () => 'shade' + key; return m;
}
