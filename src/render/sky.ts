// SKY: one formula gives the background, all soft light, every reflection, the colour of the haze and the sun lamp,
// so they can never disagree. Painted once per route into a panorama.
import * as THREE from 'three';
import type { Mood } from '../data/routes';
import { DEG } from '../core/math';
import { asset } from '../core/pak';
import { blit } from './textures';

const SKY = /* glsl */ `
  precision highp float; varying vec2 vUv; uniform vec3 uSun, uSunC, uZen, uHor, uGlow, uCloud, uGround; uniform float uCover, uLight, uSeed; uniform sampler2D tPan; uniform vec4 uPan;
  float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y), mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float fb(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * n(p); p = p * 2.03 + 3.1; a *= .5; } return s; }
  float dens(vec2 q){ vec3 p = vec3(q, uSeed); float w = fb(p * .5 + 7.), d = fb(p + w * 1.3); return smoothstep(1. - uCover * .98, 1. - uCover * .98 + .30, d * .78 + w * .34); }
  // the path-traced panorama (tools/blender/skies.py): square-root coded, from 2 degrees below the horizon to straight up
  vec3 skyp(vec3 d){
    float low = pow(1. - max(d.y, 0.), 5.), s = max(dot(d, uSun), 0.); vec2 q = vec2(atan(d.z, d.x) / 6.2831853 + .5, (degrees(asin(clamp(d.y, -1., 1.))) + 2.) / 92.); vec3 t = texture2D(tPan, vec2(q.x, clamp(q.y, .012, .997))).rgb, c = t * t * 4. * uPan.rgb;
    float clear = smoothstep(.9, .2, uCover) * .8 + .2; c += uSunC * smoothstep(.99975, .9999, dot(d, uSun)) * uPan.w * clear + uSunC * pow(s, 900.) * uPan.w * .04 * clear;
    vec3 gnd = uGround * uGround * (.55 + .45 * low) * min(dot(uPan.rgb, vec3(.33)), 1.2); return mix(gnd, c, smoothstep(-.03, .004, d.y)) * uLight; }
  vec3 skyq(vec3 d);
  vec3 skyc(vec3 d){ return uPan.w > 0. ? skyp(d) : skyq(d); }
  vec3 skyq(vec3 d){
    float up = max(d.y, 0.), s = max(dot(d, uSun), 0.), low = pow(1. - up, 5.);
    vec3 c = mix(uZen * uZen, uHor * uHor, low * .92 + .08 * pow(1. - up, 1.6));
    vec2 f = normalize(d.xz + 1e-5), g = normalize(uSun.xz + 1e-5); float side = max(dot(f, g), 0.);
    c = mix(c, uGlow * uGlow * 1.25, pow(side, 3.) * pow(1. - up, 7.) * .75);
    c += uGlow * uGlow * (.55 * pow(s, 8.) + .9 * pow(s, 60.)) * (1. - uCover * .55);
    // high thin streaks, then the cloud deck lit from the sun side
    if (d.y > .012) {
      vec2 q = d.xz / (d.y + .16); float ci = smoothstep(.45, .95, fb(vec3(q.x * .5 + q.y * .18, q.y * 1.9, 3. + uSeed))) * (1. - uCover) * .6; c = mix(c, uCloud * uCloud * 1.12, ci * smoothstep(.02, .25, d.y));
      vec2 p = q * 1.25; float a = dens(p), l = dens(p + g * .16), ll = dens(p + g * .42);
      float lit = clamp(1. - l * .62 - ll * .38, 0., 1.), edge = pow(s, 5.) * (1. - a) * 2.2; vec3 dark = mix(uZen * uZen * .75, uHor * uHor * .62, .55), cc = mix(dark, uCloud * uCloud * 1.25, lit * .85 + .12) + uSunC * (edge * .5 + .25 * lit * pow(s, 3.)) * (1. - uCover * .5);
      float fade = smoothstep(.012, .15, d.y); c = mix(c, mix(uHor * uHor * .95, cc, .25 + .75 * fade), a * mix(.25, .96, fade));
    }
    float sunVis = 1. - dens(uSun.xz / (uSun.y + .16) * 1.25) * .8; c += uSunC * smoothstep(.99975, .9999, dot(d, uSun)) * 60. * sunVis + uSunC * pow(s, 900.) * 3. * sunVis;
    vec3 gnd = uGround * uGround * (.55 + .45 * low); c = mix(gnd, c, smoothstep(-.035, .004, d.y)); return c * uLight; }
`;
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export interface Sky { sun: THREE.DirectionalLight & { dir: THREE.Vector3; ring: THREE.Texture }; panorama: THREE.WebGLRenderTarget; follow(p: THREE.Vector3): void; dispose(): void }

/** The route's path-traced panorama, or nothing if it cannot be fetched: then the formula paints the sky. */
export async function loadSky(id: string): Promise<THREE.Texture | null> { try { const t = await new THREE.TextureLoader().loadAsync(asset(`sky/${id}.webp`)); t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; } catch { return null; } }

export function makeSky(r: THREE.WebGLRenderer, scene: THREE.Scene, m: Mood, seed: number, shadow: { size: number; range: number }, res = 2048, pano: THREE.Texture | null = null, night = false): Sky {
  const az = m.sunAz * DEG, el = m.sunEl * DEG, dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  const col = (c: string) => new THREE.Color(c).convertLinearToSRGB(); // shader squares these itself
  const U = { uSun: { value: dir }, uSunC: { value: new THREE.Color(m.sunColor) }, uZen: { value: col(m.zenith) }, uHor: { value: col(m.horizon) }, uGlow: { value: col(m.glow) }, uCloud: { value: col(m.cloud) }, uGround: { value: col(m.ground) }, uCover: { value: m.cover }, uLight: { value: m.light }, uSeed: { value: seed * 0.37 }, tPan: { value: pano }, uPan: { value: new THREE.Vector4(1, 1, 1, pano ? (night ? 2.2 : 60) : 0) } }; if (pano && !night) { const k = m.cover > 0.9 ? 1.25 : m.cover > 0.6 ? 1.45 : 1.35, c = m.cover > 0.6 ? 1 : 0; U.uPan.value.set(k * (1 - 0.06 * c), k * (1 + 0.02 * c), k * (1 + 0.07 * c), 60); }
  const pan = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: SKY + 'void main(){ float ph = (vUv.x - .5) * 6.2831853, th = (vUv.y - .5) * 3.14159265; gl_FragColor = vec4(min(skyc(vec3(cos(ph) * cos(th), sin(th), sin(ph) * cos(th))), vec3(40.)), 1.); }', depthTest: false, depthWrite: false });
  const rt = new THREE.WebGLRenderTarget(res, res / 2, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }); rt.texture.mapping = THREE.EquirectangularReflectionMapping; rt.texture.wrapS = THREE.RepeatWrapping;
  blit(r, pan, rt);
  // haze colour for every direction, read just above the horizon
  const hz = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: SKY + 'void main(){ vec3 c = vec3(0.); for (int j = 0; j < 6; j++) for (int i = -3; i <= 3; i++) { float ph = (vUv.x - .5) * 6.2831853 + float(i) * .05, th = .012 + float(j) * .018; c += min(skyc(vec3(cos(ph) * cos(th), sin(th), sin(ph) * cos(th))), vec3(uPan.w > 0. ? 1.05 : 2.2)); } gl_FragColor = vec4(c / 42., 1.); }', depthTest: false, depthWrite: false });
  const ring = new THREE.WebGLRenderTarget(128, 1, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }); ring.texture.wrapS = THREE.RepeatWrapping; blit(r, hz, ring);
  pan.dispose(); hz.dispose(); pano?.dispose();
  const pm = new THREE.PMREMGenerator(r), env = pm.fromEquirectangular(rt.texture); pm.dispose();
  scene.background = rt.texture; scene.environment = env.texture; scene.environmentIntensity = 1;
  const sun = new THREE.DirectionalLight(new THREE.Color(m.sunColor), m.sunPower * (pano && !night ? 1.45 : 1)) as Sky['sun']; sun.dir = dir; sun.ring = ring.texture;
  sun.castShadow = true; sun.shadow.mapSize.set(shadow.size, shadow.size); const R = shadow.range; Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 520 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.06; sun.shadow.radius = m.cover > 0.75 ? 6 : 2.5;
  scene.add(sun, sun.target);
  const follow = (p: THREE.Vector3) => { const s = ((2 * R) / shadow.size) * 8, q = new THREE.Vector3(Math.round(p.x / s) * s, Math.round(p.y / s) * s, Math.round(p.z / s) * s); sun.target.position.copy(q); sun.position.copy(q).addScaledVector(dir, 260); sun.target.updateMatrixWorld(); };
  return { sun, panorama: rt, follow, dispose: () => { rt.dispose(); ring.dispose(); env.dispose(); scene.remove(sun, sun.target); sun.dispose(); scene.background = null; scene.environment = null; } };
}
