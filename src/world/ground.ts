// GROUND: turns the heightfield into meshes (fine near the road, coarse far away), plus distant ranges, sea and lake.
import * as THREE from 'three';
import { clamp, fbm, lerp, ridged, smoothstep } from '../core/math';
import type { Heightfield } from './heightfield';
import { lit, mode } from '../render/lite';
import { surf, SURF_GLSL } from '../render/textures';

const TILE = 64;
export interface GroundInfo { group: THREE.Group; heightAt(x: number, z: number): number; material: THREE.Material; uniforms: { uTime: { value: number } } }

export function groundMaterial(r: THREE.WebGLRenderer, hf: Heightfield) {
  const def = hf.track.def, g = surf(r, 'grass'), s = surf(r, 'soil'), l = surf(r, 'litter'), a = surf(r, 'laterite'), b = surf(r, 'basalt');
  const L = mode.lite, m = lit({ roughness: 1 }), wet = def.mood.wet;
  const U = { tG: { value: g.map }, tGn: { value: g.nrm }, tS: { value: s.map }, tSn: { value: s.nrm }, tL: { value: l.map }, tLn: { value: l.nrm }, tA: { value: a.map }, tAn: { value: a.nrm }, tB: { value: b.map }, tBn: { value: b.nrm },
    uRock: { value: new THREE.Vector2(def.rock === 'laterite' ? 1e4 : def.rock === 'basalt' ? -1e4 : hf.topY * 0.45, 40) }, uGrass: { value: new THREE.Vector4(def.grass, hf.topY, wet, def.forest) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aux; varying vec3 vWp, vWn, vAux;').replace('#include <project_vertex>', '#include <project_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.)).xyz; vWn = objectNormal; vAux = aux;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWp, vWn, vAux; uniform sampler2D tG, tGn, tS, tSn, tL, tLn, tA, tAn, tB, tBn; uniform vec2 uRock; uniform vec4 uGrass; ${SURF_GLSL} vec3 gN; float gR, gAo, gRk;
      vec2 gDx, gDy; vec4 two(sampler2D t, float s, float k){ vec2 u = vWp.xz * s, a = gDx * s, b = gDy * s; ${L ? 'return textureGrad(t, u, a, b);' : ''} mat2 m = mat2(.8, -.6, .6, .8); vec4 c = textureGrad(t, u, a, b); if (k < .02) return c; return mix(c, textureGrad(t, m * u * .31 + 3.7, m * a * .31, m * b * .31), k); }
      void rock(sampler2D t, sampler2D n, float sc, out vec4 c, out vec4 q, out vec3 off){ ${L ? 'vec2 uv = (abs(vWn.x) > abs(vWn.z) ? vWp.zy : vWp.xy) * sc; c = sq(mix(texture2D(t, uv), texture2D(t, uv * .17 + .3), smoothstep(40., 190., distance(vWp, cameraPosition)))); c.rgb *= 1.05; q = vec4(.5, .5, .9, .5 + .5 * c.a); off = vec3(0.); return;' : ''} vec2 w = pow(abs(normalize(vWn.xz + 1e-4)), vec2(4.)); w /= w.x + w.y; vec3 p = vWp * sc; vec4 n1 = texture2D(n, p.zy), n2 = texture2D(n, p.xy); c = sq(texture2D(t, p.zy)) * w.x + sq(texture2D(t, p.xy)) * w.y; q = n1 * w.x + n2 * w.y; off = vec3(0., n1.y * 2. - 1., n1.x * 2. - 1.) * w.x + vec3(n2.xy * 2. - 1., 0.) * w.y; vec4 big = texture2D(t, p.zy * vec2(.13, .19) + .3) * w.x + texture2D(t, p.xy * vec2(.13, .19) + .3) * w.y; c.rgb *= .5 + big.a * 1.15; float fr = smoothstep(60., 210., distance(vWp, cameraPosition)); c = mix(c, vec4(big.rgb * big.rgb * (.75 + .5 * sN(vWp.xz * .012 + vWp.y * .03)), big.a), fr * .88); off *= 1. - fr * .75; }`)
      .replace('#include <map_fragment>', `{
        gRk = 0.; gDx = dFdx(vWp.xz); gDy = dFdy(vWp.xz); float dist = length(vWp - cameraPosition), far = smoothstep(60., 320., dist), mac = sN(vWp.xz * .021) * .6 + sN(vWp.xz * .083) * .4, fine = sN(vWp.xz * .7), slope = 1. - vWn.y;
        float k = mix(smoothstep(.35, .65, sN(vWp.xz * .13)), .5, far);
        // what grows here
        float alt = clamp(vWp.y / uGrass.y, 0., 1.3), woods = clamp(vAux.y + (mac - .5) * .7, 0., 1.);
        bool hasL = woods > .2, hasS = vAux.x > .03, nearN = dist < 170.; vec4 flatN = vec4(.5, .5, .9, .8), gc = sq(two(tG, .42, k)), gn = flatN, lc = vec4(0., 0., 0., .5), ln = flatN, sc = vec4(0., 0., 0., .5), sn = flatN; if (hasL) lc = sq(two(tL, .38, k)); if (hasS) sc = sq(two(tS, .36, k)); ${L ? '' : 'if (nearN) { gn = two(tGn, .42, k); if (hasL) ln = two(tLn, .38, k); if (hasS) sn = two(tSn, .36, k); }'}
        vec3 lush = mix(vec3(1.02, 1.06, .82), vec3(1.55, 1.34, .82), smoothstep(.3, 1., alt) * uGrass.x * .8 * (1. - uGrass.z * .7)) * mix(.72, 1.25, mac);
        gc.rgb *= lush; gc.rgb = mix(gc.rgb, vec3(dot(gc.rgb, vec3(.33))) * vec3(1.7, 1.45, .8), .22 * (1. - uGrass.z));
        float wl = hasL ? smoothstep(.45, .75, woods + (lc.a - gc.a) * .5) : 0.; vec4 c = mix(gc, lc, wl), q = mix(gn, ln, wl);
        // from far away a wood is its crowns: lumpy, dark in the gaps
        float crown = sN(vWp.xz * .16) * .6 + sN(vWp.xz * .37 + 5.) * .4; vec3 cn = ${L ? 'vec3(0.)' : 'far < .01 ? vec3(0.) : vec3(sN(vWp.xz * .16 + vec2(.5, 0.)) - sN(vWp.xz * .16 - vec2(.5, 0.)), 0., sN(vWp.xz * .16 + vec2(0., .5)) - sN(vWp.xz * .16 - vec2(0., .5)))'};
        vec3 can = mix(vec3(.018, .030, .012), vec3(.085, .118, .036), smoothstep(.25, .8, crown)) * mix(.8, 1.35, mac); float cw = far * smoothstep(.35, .6, woods) * smoothstep(.62, .4, slope); c.rgb = mix(c.rgb, can, cw);
        // earth at the roadside, washed down in tongues
        float so = hasS ? smoothstep(.42, .72, vAux.x + (sc.a - .45) * .55 + (mac - .5) * .5) : 0.; c = mix(c, sc, so); q = mix(q, sn, so);
        vec3 off = vec3(q.x * 2. - 1., 0., q.y * 2. - 1.) * 1.1 * (1. - far * .7) - cn * cw * 1.6;
        // rock wherever it is too steep for soil
        if (slope > .12) { float lat = 1. - smoothstep(uRock.x - uRock.y, uRock.x + uRock.y, vWp.y + (mac - .5) * 60.); vec4 rc, rq; vec3 ro;
        if (lat > .5) rock(tA, tAn, .30, rc, rq, ro); else rock(tB, tBn, .17, rc, rq, ro);
        float rk = smoothstep(.30, .46, slope + (rc.a - .5) * .22 + (fine - .5) * .10 - wl * .03); rc.rgb *= mix(1., .62, vAux.z); rc.rgb = mix(rc.rgb, gc.rgb * .8, smoothstep(.55, .8, sN(vWp.xz * .3 + vWp.y * .24)) * smoothstep(.72, .45, slope) * .85);
        c = mix(c, rc, rk); q = mix(q, rq, rk); off = mix(off, ro * 1.5 * (1. - far * .5), rk); gRk = rk; } float rk = gRk;
        // rain darkens everything that holds water
        c.rgb *= mix(1., .74, uGrass.z * .8); diffuseColor.rgb = c.rgb; gR = mix(q.b, .42, max(vAux.z, uGrass.z * .35) * (rk * .7 + .3)); gAo = mix(.5, 1., q.a) * mix(1., .72, cw * smoothstep(.6, .2, crown)); gN = normalize(normalize(vWn) + off); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAo; reflectedLight.indirectSpecular *= gAo * mix(.35, 1., gRk);');
  };
  m.customProgramCacheKey = () => 'ground' + L; return m;
}

class Builder {
  pos: number[] = []; nor: number[] = []; aux: number[] = []; idx: number[] = [];
  mesh(mat: THREE.Material) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(this.aux, 3)); g.setIndex(this.idx);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false; return m;
  }
}

/** Where trees want to stand, 0..1. Also used to place them. */
export function woodsAt(hf: Heightfield, x: number, y: number, z: number) {
  const d = hf.track.def, alt = clamp(y / hf.topY, 0, 1.2), n = fbm(x / 120, z / 120, 3, d.seed + 70) * 0.5 + 0.5;
  const line = lerp(1, 1 - d.grass * 0.85, smoothstep(0.62, 1, alt));             // shola: woods thin out to grassland near the top
  return clamp(d.forest * line * smoothstep(0.24, 0.56, n + (d.forest - 0.5) * 0.5) * smoothstep(-20, 60, x - hf.minX));
}

export async function buildGround(r: THREE.WebGLRenderer, hf: Heightfield, tick: (p: number) => Promise<void>): Promise<GroundInfo> {
  const group = new THREE.Group(), mat = groundMaterial(r, hf), t = hf.track;
  const grids = new Map<number, Float32Array>(), key = (i: number, j: number) => (i + 512) * 1024 + (j + 512);
  const falls = t.def.landmarks.filter((m) => m.kind === 'waterfall').map((m) => t.place(m.at * t.length, (m.side ?? 1) * 18));
  const i0 = Math.floor((hf.minX - 620) / TILE), i1 = Math.ceil((hf.maxX + 620) / TILE), j0 = Math.floor((hf.minZ - 620) / TILE), j1 = Math.ceil((hf.maxZ + 620) / TILE);
  const sup = new Map<number, Builder>(); let done = 0; const all = (i1 - i0) * (j1 - j0);
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
    const X = i * TILE, Z = j * TILE, nr = hf.near(X + TILE / 2, Z + TILE / 2, 200), dist = nr ? Math.max(0, nr.dist - TILE * 0.71) : 400;
    const nf = hf.fort && Math.hypot(X + 32 - hf.fort.x, Z + 32 - hf.fort.z) < 190, cell = dist < 22 ? 2 : dist < 75 || nf ? 4 : dist < 200 ? 8 : 16, n = TILE / cell, W = n + 3, H = new Float32Array(W * W);
    for (let a = 0; a < W; a++) for (let b = 0; b < W; b++) H[a * W + b] = hf.height(X + (a - 1) * cell, Z + (b - 1) * cell);
    if (cell <= 4) grids.set(key(i, j), H);
    const sk = key(Math.floor(i / 4), Math.floor(j / 4)); let B = sup.get(sk); if (!B) sup.set(sk, (B = new Builder()));
    const base = B.pos.length / 3, h = (a: number, b: number) => H[(a + 1) * W + b + 1];
    const put = (a: number, b: number, dy: number) => {
      const x = X + a * cell, z = Z + b * cell, y = h(a, b), nx = (h(a - 1, b) - h(a + 1, b)) / (2 * cell), nz = (h(a, b - 1) - h(a, b + 1)) / (2 * cell), l = Math.hypot(nx, 1, nz);
      B!.pos.push(x, y - dy, z); B!.nor.push(nx / l, 1 / l, nz / l);
      const q = cell <= 4 ? hf.near(x, z, 40) : null, edge = q ? q.dist - t.half[Math.round(q.s / 2)] : 40; let wetness = 0; for (const f of falls) wetness = Math.max(wetness, smoothstep(26, 7, Math.hypot(x - f.x, z - f.z)));
      B!.aux.push(smoothstep(7.5, 1.5, edge) * 0.95 + smoothstep(14, 3, edge) * 0.25, woodsAt(hf, x, y, z), wetness);
    };
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n; b++) put(a, b, 0);
    const id = (a: number, b: number) => base + a * (n + 1) + b;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const p = id(a, b), q = id(a + 1, b), u = id(a + 1, b + 1), v = id(a, b + 1); Math.abs(h(a, b) - h(a + 1, b + 1)) < Math.abs(h(a + 1, b) - h(a, b + 1)) ? B.idx.push(p, u, q, p, v, u) : B.idx.push(p, v, q, q, v, u); }
    // skirts hide the joints between fine and coarse tiles
    for (const [A, D] of [[0, 0], [n, 0], [0, 1], [n, 1]]) { const s0 = B.pos.length / 3; for (let k = 0; k <= n; k++) D ? put(k, A, cell * 1.6) : put(A, k, cell * 1.6); for (let k = 0; k < n; k++) { const p = D ? id(k, A) : id(A, k), q = D ? id(k + 1, A) : id(A, k + 1); B.idx.push(p, q, s0 + k, q, s0 + k + 1, s0 + k, p, s0 + k, q, q, s0 + k, s0 + k + 1); } }
    if (++done % 24 === 0) await tick(done / all);
  }
  for (const B of sup.values()) group.add(B.mesh(mat));

  // ranges beyond: rings out to 9 km, sea side left open
  {
    const B = new Builder(), cx = (hf.minX + hf.maxX) / 2, cz = (hf.minZ + hf.maxZ) / 2, rx = (hf.maxX - hf.minX) / 2 + 560, rz = (hf.maxZ - hf.minZ) / 2 + 560, A = 260, R = 34, sd = t.def.seed + 200, d = t.def;
    const H = (x: number, z: number) => {
      const o = Math.max(0, Math.hypot(Math.max(0, Math.abs(x - cx) - rx), Math.max(0, Math.abs(z - cz) - rz)));
      let h = hf.natural(x, z); const east = smoothstep(hf.minX - 100, hf.minX + 900, x + fbm(z / 900, 1, 3, sd) * 700);
      const rid = ridged(x / 2300 + 3, z / 2300, 5, sd), side = smoothstep(-400, 900, (z - cz) * d.mountain);
      let g = (rid * rid * 620 + ridged(x / 700, z / 700, 4, sd + 5) * 120) * lerp(0.32, 1, side) * east; const st = 95, f = g / st, q = Math.floor(f); g = lerp(g, (q + smoothstep(0.5, 0.97, f - q)) * st, 0.25 + 0.5 * d.mesa);
      const plateau = smoothstep(hf.maxX - 200, hf.maxX + 900, x); g = lerp(g, hf.topY * 0.9 + g * 0.16, plateau * 0.85);
      h = lerp(h, Math.max(east * 8 - 14 * (1 - east), g), smoothstep(0, 900, o)); return h;
    };
    const P: number[] = [];
    for (let q = 0; q <= R; q++) for (let a = 0; a < A; a++) { const e = Math.pow(q / R, 2.1) * 8600, th = (a / A) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), k = 1 / Math.max(Math.abs(c) / (rx - 40), Math.abs(s) / (rz - 40)), x = cx + c * (k + e), z = cz + s * (k + e), y = H(x, z) - (q < 2 ? 5 - q * 2 : 0), w = 30 + e * 0.03, nx = (H(x - w, z) - H(x + w, z)) / (2 * w), nz = (H(x, z - w) - H(x, z + w)) / (2 * w), l = Math.hypot(nx, 1, nz); P.push(y); B.pos.push(x, y, z); B.nor.push(nx / l, 1 / l, nz / l); B.aux.push(0, clamp(d.forest * 1.1 - smoothstep(180, 420, y) * 0.6), 0); }
    for (let q = 0; q < R; q++) for (let a = 0; a < A; a++) { const p = q * A + a, u = q * A + ((a + 1) % A), v = p + A, w = u + A; B.idx.push(p, u, v, u, w, v); }
    const m = B.mesh(mat); m.castShadow = false; m.frustumCulled = false; group.add(m);
  }
  await tick(1);

  // sea and lake
  const time = { value: 0 }; const water = lit({ color: '#0d2b31', roughness: 0.16, metalness: 0 });
  water.onBeforeCompile = (s) => { s.uniforms.uTime = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform float uTime; ${SURF_GLSL} float wv(vec2 p){ return sN(p * .11 + uTime * .35) * 1.2 + sN(p * .31 - uTime * vec2(.5, .3)) * .5 + sN(p * 1.1 + uTime * .9) * .14; }`)
      .replace('#include <normal_fragment_maps>', '{ float d = length(vWp - cameraPosition), a = mix(.34, .05, smoothstep(40., 1600., d)), e = .35 + d * .004; vec3 n = normalize(vec3((wv(vWp.xz - vec2(e, 0.)) - wv(vWp.xz + vec2(e, 0.))) * a / e, 1., (wv(vWp.xz - vec2(0., e)) - wv(vWp.xz + vec2(0., e))) * a / e)); normal = normalize((viewMatrix * vec4(n, 0.)).xyz); }'); };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(26000, 26000).rotateX(-Math.PI / 2), water); sea.position.set(hf.minX - 12400, 0, (hf.minZ + hf.maxZ) / 2); sea.renderOrder = -1; group.add(sea);
  if (hf.lake) { const l = new THREE.Mesh(new THREE.CircleGeometry(hf.lake.r * 1.5, 48).rotateX(-Math.PI / 2), water); l.position.set(hf.lake.x, hf.lake.y, hf.lake.z); group.add(l); }

  const heightAt = (x: number, z: number) => {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), H = grids.get(key(i, j)); if (!H) return hf.height(x, z);
    const W = Math.sqrt(H.length), cell = TILE / (W - 3), u = (x - i * TILE) / cell + 1, v = (z - j * TILE) / cell + 1, a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b;
    return lerp(lerp(H[a * W + b], H[(a + 1) * W + b], f), lerp(H[a * W + b + 1], H[(a + 1) * W + b + 1], f), g);
  };
  return { group, heightAt, material: mat, uniforms: { uTime: time } };
}
