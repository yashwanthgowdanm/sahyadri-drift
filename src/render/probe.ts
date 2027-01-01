// PROBE: a short, fixed piece of work for the graphics chip, timed once on the first visit, to choose a quality level.
import * as THREE from 'three';
import { blit } from './textures';
import type { QualityId } from './quality';

export function probe(r: THREE.WebGLRenderer): { ms: number; pick: QualityId } {
  const S = 768, rt = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false }), px = new Uint8Array(4), m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 v; uniform float k; float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+1.), f.x), f.y); } void main(){ float s = 0.; for (int i = 0; i < 48; i++) s += n(v * 40. + float(i) * 1.7 + k + s * .1); gl_FragColor = vec4(s / 48.); }' });
  const run = (c: number) => { for (let i = 0; i < c; i++) { m.uniforms.k.value = i + Math.random(); blit(r, m, rt); } r.readRenderTargetPixels(rt, 0, 0, 1, 1, px); };
  run(2); const t: number[] = []; for (let i = 0; i < 3; i++) { const a = performance.now(); run(6); t.push((performance.now() - a) / 6); } rt.dispose(); m.dispose(); const ms = t.sort((a, b) => a - b)[1]; const touch = matchMedia('(pointer: coarse)').matches;
  return { ms, pick: touch || ms > LIMITS[0] ? 'low' : ms > LIMITS[1] ? 'medium' : 'high' };
}
/** Milliseconds for the probe above which a chip gets Low, and below which it gets High. */
const LIMITS = [0.6, 0.25];
