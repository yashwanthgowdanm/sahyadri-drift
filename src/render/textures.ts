// TEXTURES: surfaces modelled and photographed in Blender (tools/blender/textures.py). On Low, and while anything is missing,
// the graphics card computes simpler ones itself, so nothing has to be downloaded.
// Each material is a pair: map = colour + height (alpha), nrm = normal xy, roughness, cavity shade.
import * as THREE from 'three';
import { asset } from '../core/pak';
import { lit, mode } from './lite';

const NOISE = /* glsl */ `
  float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec2 h2(vec2 p){ return vec2(h1(p), h1(p + 17.7)); }
  float vn(vec2 p, float P){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec2 a = mod(i, P), b = mod(i + 1., P);
    return mix(mix(h1(a), h1(vec2(b.x, a.y)), f.x), mix(h1(vec2(a.x, b.y)), h1(b), f.x), f.y); }
  float fb(vec2 u, float P, int n){ float s = 0., a = .5, t = 0.; for (int i = 0; i < 8; i++) { if (i >= n) break; s += a * vn(u * P, P); t += a; a *= .55; P *= 2.; u += .137; } return s / t; }
  float rg(vec2 u, float P, int n){ float s = 0., a = .5, t = 0.; for (int i = 0; i < 8; i++) { if (i >= n) break; float r = 1. - abs(vn(u * P, P) * 2. - 1.); s += a * r * r; t += a; a *= .55; P *= 2.; u += .137; } return s / t; }
  vec3 wo(vec2 u, float P){ vec2 p = u * P, i = floor(p), f = fract(p); float a = 9., b = 9., id = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = mod(i + g, P); float d = length(g + h2(c) * .8 + .1 - f); if (d < a) { b = a; a = d; id = h1(c + 3.1); } else if (d < b) b = d; } return vec3(a, b, id); }
`;

/** H() returns colour and height for a tile coordinate 0..1, R() the roughness. */
const RECIPES: Record<string, { body: string; bump: number }> = {
  // cut laterite: rust red, full of pits, darker in the hollows, pale clay veins
  laterite: { bump: 5.5, body: `vec4 H(vec2 u){ float big = fb(u, 4., 5), pit = wo(u + fb(u, 8., 3) * .03, 26.).x, pit2 = wo(u, 61.).x, vein = rg(u + big * .08, 5., 4); float h = big * .55 + smoothstep(.05, .5, pit) * .28 + smoothstep(.05, .45, pit2) * .12 + vein * .1;
      vec3 c = mix(vec3(.27,.115,.060), vec3(.50,.235,.120), smoothstep(.3, .75, h)); c = mix(c, vec3(.60,.40,.25), smoothstep(.62, .9, vein) * .45); c *= mix(.45, 1., smoothstep(.08, .34, pit)); c = mix(c, vec3(.17,.16,.10), smoothstep(.52, .78, fb(u + .3, 3., 5)) * .55); return vec4(c, h); } float R(vec2 u, float h){ return .86 + .1 * h; }` },
  // Deccan trap: near-black basalt in level flows, broken by joints, lichen on the ledges
  basalt: { bump: 5.5, body: `vec4 H(vec2 u){ float w = fb(u, 3., 5), q = fb(u + .31, 9., 4); float y = (u.y + (w - .5) * .16 + (q - .5) * .05) * 4., r = mod(floor(y), 4.), fy = fract(y), id = h1(vec2(r, 3.7)); fy = pow(fy, .7 + id); float ledge = smoothstep(0., .10 + .15 * q, fy) * smoothstep(1., .55, fy);
      float crag = rg(u * vec2(2., 1.) + w * .05, 7., 6), fine = rg(u * vec2(1., 2.) + .4, 24., 3); float jx = abs(vn(vec2(u.x * 14. + id * 9. + (q - .5) * 1.4, r * 3.), 14.) - .5), joint = smoothstep(.0, .07, jx + (1. - crag) * .05); float h = crag * .56 + ledge * .13 * smoothstep(.3, .6, w) + id * .09 + fine * .20; h *= mix(.80, 1., joint);
      vec3 c = mix(vec3(.050,.050,.053), vec3(.235,.215,.190), smoothstep(.22, .78, h)); c *= .78 + .45 * id; c = mix(c, vec3(.27,.165,.10), smoothstep(.54, .8, fb(u + .5, 4., 5)) * .55); c = mix(c, vec3(.155,.20,.085), smoothstep(.50, .70, fb(u + .8, 6., 5)) * smoothstep(.40, .62, h) * .75); return vec4(c, h); } float R(vec2 u, float h){ return .74 + .18 * h; }` },
  // monsoon grass from above
  grass: { bump: 3.5, body: `vec4 H(vec2 u){ float a = fb(u, 6., 4), b = rg(vec2(u.x, u.y) + a * .05, 34., 3), c = fb(u + .4, 90., 2); float h = a * .35 + b * .4 + c * .3; vec3 k = mix(vec3(.045,.082,.016), vec3(.190,.290,.052), smoothstep(.25, .85, h)); k = mix(k, vec3(.34,.33,.13), smoothstep(.55, .85, fb(u + .2, 12., 4)) * .45); k = mix(k, vec3(.16,.10,.055), smoothstep(.62, .74, fb(u + .7, 7., 5)) * .6); return vec4(k, h); } float R(vec2 u, float h){ return .92; }` },
  // red earth and gravel at the roadside
  soil: { bump: 4., body: `vec4 H(vec2 u){ float a = fb(u, 5., 5); vec3 s = wo(u, 78.), t = wo(u + .3, 31.); float st = smoothstep(.46, .18, s.x) * step(.5, s.z), sb = smoothstep(.34, .2, t.x) * step(.86, t.z); float h = a * .5 + st * .25 + sb * .45; vec3 k = mix(vec3(.19,.095,.052), vec3(.40,.225,.135), a); k = mix(k, mix(vec3(.24,.16,.115), vec3(.36,.26,.19), s.z), st * .5); k = mix(k, vec3(.27,.21,.17) * (.6 + .5 * t.z), sb * .7); return vec4(k, h); } float R(vec2 u, float h){ return .9; }` },
  // forest floor: litter, roots, moss
  litter: { bump: 3.5, body: `vec4 H(vec2 u){ float a = fb(u, 5., 5); vec3 l = wo(u + a * .04, 40.), m = wo(u * 1. + .37, 27.); float h = a * .4 + l.z * .25 * smoothstep(.6, .2, l.x) + m.z * .25; vec3 k = mix(vec3(.050,.038,.022), vec3(.175,.120,.060), l.z * .6 + a * .4); k = mix(k, vec3(.20,.15,.05), step(.82, m.z) * smoothstep(.5, .3, m.x)); k = mix(k, vec3(.055,.085,.025), smoothstep(.42, .66, fb(u + .6, 6., 5)) * .85); return vec4(k, h); } float R(vec2 u, float h){ return .9; }` },
  // tarmac: dark binder, mixed grey stones
  asphalt: { bump: 1.5, body: `vec4 H(vec2 u){ vec3 s = wo(u, 84.), t = wo(u + .41, 47.); float st = smoothstep(.55, .25, s.x), tt = smoothstep(.5, .22, t.x) * step(.5, t.z), a = fb(u, 6., 5); float h = st * .5 * (.5 + .5 * s.z) + tt * .35 + a * .2; vec3 k = vec3(.088,.086,.084) * (.72 + .6 * a); k = mix(k, mix(vec3(.11,.11,.11), vec3(.19,.185,.18), s.z), st * .5); k = mix(k, mix(vec3(.10,.10,.10), vec3(.17,.165,.155), t.z), tt * .4); return vec4(k, h); } float R(vec2 u, float h){ return .84 + .08 * h; }` },
  // lime plaster and old concrete, streaked by rain
  plaster: { bump: 1.6, body: `vec4 H(vec2 u){ float a = fb(u, 4., 6), st = fb(vec2(u.x * 1., u.y * .12 + .3), 32., 3), p = wo(u, 60.).x; float h = a * .6 + smoothstep(.06, .2, p) * .25; vec3 k = mix(vec3(.46,.44,.40), vec3(.66,.64,.59), a); k *= mix(.55, 1., smoothstep(.3, .62, st * .6 + a * .4)); k = mix(k, vec3(.17,.19,.12), smoothstep(.6, .78, fb(u + .2, 5., 5)) * .5); return vec4(k, h); } float R(vec2 u, float h){ return .88; }` },
  // dressed stone blocks for viaducts, forts and retaining walls
  masonry: { bump: 6., body: `vec4 H(vec2 u){ vec2 p = u * vec2(5., 10.); p.x += floor(mod(p.y, 2.)) * .5; vec2 i = vec2(mod(floor(p.x), 5.), mod(floor(p.y), 10.)), f = fract(p); f += (fb(u, 20., 3) - .5) * .08; float e = min(min(f.x, 1. - f.x) * 2., min(f.y, 1. - f.y)), j = smoothstep(.02, .10, e), id = h1(i + 2.); float a = fb(u, 24., 4); float h = j * (.55 + .2 * id) + a * .28; vec3 k = mix(vec3(.13,.125,.12), vec3(.30,.275,.245), id * .6 + a * .4); k = mix(vec3(.24,.22,.19), k, j); k = mix(k, vec3(.10,.115,.06), smoothstep(.52, .74, fb(u + .6, 5., 5)) * .7); return vec4(k, h); } float R(vec2 u, float h){ return .86; }` },
  // Mangalore roof tiles, rows run along u
  tiles: { bump: 7., body: `vec4 H(vec2 u){ vec2 p = u * vec2(10., 6.); vec2 i = vec2(mod(floor(p.x), 10.), mod(floor(p.y), 6.)), f = fract(p); float id = h1(i), wave = pow(abs(sin(f.x * 3.14159)), .7); float h = wave * .5 + (1. - f.y) * .38 * .9 + fb(u, 30., 3) * .12; vec3 k = mix(vec3(.30,.10,.05), vec3(.52,.20,.10), id * .7 + .3 * fb(u, 12., 3)); k *= mix(.35, 1., smoothstep(0., .14, f.y)) * mix(.6, 1., wave); k = mix(k, vec3(.10,.10,.065), smoothstep(.5, .72, fb(u + .4, 5., 5)) * .75); return vec4(k, h); } float R(vec2 u, float h){ return .82; }` },
};

export interface Surf { map: THREE.Texture; nrm: THREE.Texture }
export type SurfName = keyof typeof RECIPES;

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
const qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export function blit(r: THREE.WebGLRenderer, mat: THREE.Material, to: THREE.WebGLRenderTarget | null) {
  const old = r.getRenderTarget(), tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; quad.material = mat; r.setRenderTarget(to); r.render(quad, qcam); r.setRenderTarget(old); r.toneMapping = tm;
}

const cache = new Map<string, Surf>();
const picture = (path: string) => new THREE.TextureLoader().loadAsync(asset(path)).then((t) => { t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; });
/** Real size of each baked tile in metres and how bright it should sit in the scene. */
const GAIN: Record<string, number> = { asphalt: 1.25, soil: 1, litter: 1.2, grass: 1.05, laterite: 1, basalt: 1.35, masonry: 1.15, plaster: 1, tiles: 1.05, bark: 1.1 };
/** Fetches the baked surfaces and repacks them to the layout every shader here expects. */
export async function loadSurfaces(r: THREE.WebGLRenderer, names = Object.keys(GAIN)) {
  if (mode.lite) return; await Promise.all(names.map(async (n) => { if (cache.has(n + false)) return; let c: THREE.Texture, d: THREE.Texture; try { [c, d] = await Promise.all([picture(`tex/${n}_c.webp`), picture(`tex/${n}_d.webp`)]); } catch { return; }
    const make = (body: string) => { const t = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.anisotropy = Math.min(12, r.capabilities.getMaxAnisotropy()); const m = new THREE.ShaderMaterial({ uniforms: { tC: { value: c }, tD: { value: d }, g: { value: Math.sqrt(GAIN[n]) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tC, tD; uniform float g; void main(){ vec3 a = texture2D(tD, vec2(clamp(vUv.x, .0005, .9995) * .5, vUv.y)).rgb, b = texture2D(tD, vec2(.5 + clamp(vUv.x, .0005, .9995) * .5, vUv.y)).rgb; ${body} }`, depthTest: false, depthWrite: false }); blit(r, m, t); m.dispose(); return t.texture; };
    cache.set(n + false, { map: make('gl_FragColor = vec4(min(texture2D(tC, vUv).rgb * g, vec3(1.)), a.b);'), nrm: make('gl_FragColor = vec4(a.rg, b.r, b.g);') }); c.dispose(); d.dispose(); }));
}
export function surf(r: THREE.WebGLRenderer, name: string, size = 1024): Surf {
  const key = name + mode.lite; const hit = cache.get(key); if (hit) return hit;
  const q = RECIPES[name], make = (pass: string) => {
    const t = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.anisotropy = Math.min(mode.lite ? 2 : 8, r.capabilities.getMaxAnisotropy());
    const m = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; varying vec2 vUv; ${NOISE} ${q.body} void main(){ ${pass} }`, depthTest: false, depthWrite: false });
    blit(r, m, t); m.dispose(); return t.texture;
  };
  // colour is stored with a square root so dark tones keep their steps; shaders square it again
  const map = make('vec4 c = H(vUv); gl_FragColor = vec4(sqrt(clamp(c.rgb, 0., 1.)), c.a);');
  const e = (1 / size).toFixed(6);
  const nrm = make(`float h = H(vUv).a, x = H(vUv + vec2(${e}, 0.)).a - H(vUv - vec2(${e}, 0.)).a, y = H(vUv + vec2(0., ${e})).a - H(vUv - vec2(0., ${e})).a; vec3 n = normalize(vec3(-x * ${(q.bump * size / 1024 * 3).toFixed(3)}, -y * ${(q.bump * size / 1024 * 3).toFixed(3)}, 1.)); gl_FragColor = vec4(n.xy * .5 + .5, R(vUv, h), smoothstep(.0, .55, h));`);
  const s = { map, nrm }; cache.set(key, s); return s;
}

/** Shader lines shared by everything that samples a Surf. */
export const SURF_GLSL = /* glsl */ `
  float sHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float sN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(sHash(i), sHash(i + vec2(1,0)), f.x), mix(sHash(i + vec2(0,1)), sHash(i + 1.), f.x), f.y); }
  vec4 sq(vec4 c){ return vec4(c.rgb * c.rgb, c.a); }
`;

/** Parallax occlusion: walks along the view ray through the height picture until it meets the surface, so stones stand out and hide each other. Works in world space on the flattest plane. */
export const parallaxGLSL = () => (mode.pom ? /* glsl */ `
  float pHash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  vec3 parallax(sampler2D t, float sc, vec3 wp, vec3 n, float depth, float dist){
    vec3 a = abs(n), V = normalize(wp - cameraPosition); int ax = a.y > max(a.x, a.z) ? 1 : a.x > a.z ? 0 : 2; float vn = -dot(V, n); if (vn < .06) return wp; vec3 T = (V + n * vn) / max(vn, .22) * depth * smoothstep(26., 12., dist);
    vec3 st = T / 14., p = wp; float h = 1., hp = 1., s = 1., q = 1.; p += st * (pHash(gl_FragCoord.xy) - .5) * .8;
    for (int i = 0; i < 14; i++) { vec3 k = p * sc; h = textureLod(t, ax == 1 ? k.xz : ax == 0 ? k.zy : k.xy, 1.).a; if (h > s) break; hp = h; q = s; s -= 1. / 14.; p += st; }
    float e = (h - s) / max(1e-3, (h - s) + (q - hp)); return p - st * clamp(e, 0., 1.); }` : '');

/** World-space scanned-looking material for props: walls, stone, roofs. Works on any shape, no UVs needed. */
const props = new Map<string, THREE.MeshStandardMaterial>();
/** Same settings give the same material, so still objects can be merged into few draw calls. */
export function propMaterial(s: Surf, o: Parameters<typeof makeProp>[1] = {}) { const k = s.map.uuid + mode.lite + mode.pom + JSON.stringify(o); let m = props.get(k); if (!m) props.set(k, (m = makeProp(s, o))); return m; }
export const forgetProps = () => props.clear();
function makeProp(s: Surf, o: { metres?: number; tint?: string; rough?: number; metal?: number; bump?: number; local?: boolean; side?: THREE.Side; vertexColors?: boolean; /** deep enough relief for parallax */ pom?: boolean } = {}) {
  const m = lit({ color: o.tint ?? '#ffffff', roughness: o.rough ?? 1, metalness: o.metal ?? 0, side: o.side ?? THREE.FrontSide, vertexColors: !!o.vertexColors });
  const k = (1 / (o.metres ?? 2)).toFixed(4), b = (o.bump ?? 1).toFixed(2), loc = !!o.local, pom = mode.pom && !loc && !!o.pom;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tM = { value: s.map }; sh.uniforms.tN = { value: s.nrm };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float occ; varying float vOcc; varying vec3 vWp, vWn;').replace('#include <project_vertex>', `#include <project_vertex>
 vOcc = occ;
      { vec4 wp = vec4(transformed, 1.); vec3 wn = objectNormal;
      #ifdef USE_INSTANCING
        ${loc ? 'wp.xyz *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); wp.xyz += instanceMatrix[3].xyz * .37;' : 'wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;'}
      #endif
      ${loc ? '' : 'wp = modelMatrix * wp; wn = mat3(modelMatrix) * wn;'} vWp = wp.xyz; vWn = normalize(wn); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vOcc; varying vec3 vWp, vWn; uniform sampler2D tM, tN; ${loc ? 'uniform mat3 normalMatrix;' : ''} ${SURF_GLSL} vec3 pW; vec4 pN; ${pom ? `vec3 pWp; vec3 rawP(){ return vWp; } ${parallaxGLSL()}\n#define vWp pWp\n` : ''}
      vec4 tri(sampler2D t){ vec3 q = vWp * ${k}; ${mode.lite ? 'vec3 a = abs(vWn); return texture2D(t, a.y > max(a.x, a.z) ? q.xz : a.x > a.z ? q.zy : q.xy);' : ''} return texture2D(t, q.zy) * pW.x + texture2D(t, q.xz) * pW.y + texture2D(t, q.xy) * pW.z; }`)
      .replace('#include <map_fragment>', `${pom ? `pWp = rawP(); { float dq = distance(pWp, cameraPosition); if (dq < 26.) pWp = parallax(tM, ${k}, pWp, normalize(vWn), ${(0.055 * (o.metres ?? 2) * 0.5).toFixed(3)}, dq); }` : ''} pW = pow(abs(normalize(vWn)), vec3(6.)); pW /= pW.x + pW.y + pW.z; { vec4 c = sq(tri(tM)); diffuseColor.rgb *= c.rgb * mix(.78, 1.16, sN(vWp.xz * .35 + vWp.y * .21)); pN = ${mode.lite ? 'vec4(.5, .5, 1., .5 + .5 * c.a)' : 'tri(tN)'}; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * pN.b;')
      .replace(mode.lite ? '#none' : '#include <normal_fragment_maps>', `{ vec3 q = vWp * ${k}; vec2 a = texture2D(tN, q.zy).xy * 2. - 1., b = texture2D(tN, q.xz).xy * 2. - 1., c = texture2D(tN, q.xy).xy * 2. - 1.; vec3 wn = normalize(vWn), off = vec3(0., a.y, a.x) * pW.x + vec3(b.x, 0., b.y) * pW.y + vec3(c.xy, 0.) * pW.z; vec3 r = normalize(wn + off * ${b}); normal = ${loc ? 'normalize(normal + normalMatrix * (r - wn))' : 'normalize((viewMatrix * vec4(r, 0.)).xyz) * (gl_FrontFacing ? 1. : -1.)'}; }`)
      .replace('#include <aomap_fragment>', '{ float a = 1. - clamp(vOcc, 0., 1.); reflectedLight.indirectDiffuse *= mix(.5, 1., pN.a) * (a * a * .6 + a * .4); reflectedLight.directDiffuse *= .6 + .4 * smoothstep(0., .35, a);\n#if defined(STANDARD)\n reflectedLight.indirectSpecular *= a * mix(.4, 1., pN.a);\n#endif\n }');
  };
  m.userData.tri = { s, metres: o.metres ?? 2 }; m.customProgramCacheKey = () => 'prop' + k + b + loc + mode.lite + pom; return m;
}
