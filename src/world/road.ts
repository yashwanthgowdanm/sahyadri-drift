// ROAD: tarmac ribbon with its shoulders, painted lines, wear, water and rumble bars in one shader; bridge decks below it.
import * as THREE from 'three';
import { clamp } from '../core/math';
import { DS, type Track } from '../sim/track';
import { type Surface, WET_COLS } from '../sim/surface';
import { lit, mode } from '../render/lite';
import { propMaterial, surf, SURF_GLSL } from '../render/textures';

export function buildRoad(r: THREE.WebGLRenderer, t: Track, sf: Surface) {
  const group = new THREE.Group(), n = t.n, W = WET_COLS;
  // the same water map the tyres feel, plus the rumble bars
  const data = new Uint8Array(n * W * 4); for (let i = 0; i < n; i++) for (let c = 0; c < W; c++) data[(c * n + i) * 4] = clamp(sf.wet[i * W + c]) * 255;
  const wet = new THREE.DataTexture(data, n, W, THREE.RGBAFormat); wet.magFilter = wet.minFilter = THREE.LinearFilter; wet.needsUpdate = true;
  const bars = new THREE.Vector4(-99, -99, -99, -99), groups = sf.rumble.filter((_, i) => i % 3 === 0).map((b) => b.s);   // the four sets of rumble bars nearest to the car
  const a = surf(r, 'asphalt'), s = surf(r, 'soil'), conc = surf(r, 'plaster');
  const m = lit({ roughness: 1 }), two = (t: string) => (mode.lite ? `texture2D(${t}, w * .83)` : `mix(texture2D(${t}, w * .83), texture2D(${t}, mat2(.8, -.6, .6, .8) * w * .41 + .4), smoothstep(.35, .65, n2))`);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tA: { value: a.map }, tAn: { value: a.nrm }, tS: { value: s.map }, tSn: { value: s.nrm }, tC: { value: conc.map }, tW: { value: wet }, uLen: { value: new THREE.Vector4(t.length, t.startS, t.finishS, t.def.mood.wet) }, uBars: { value: bars } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 road; varying vec4 vR; varying vec3 vWp, vWn;').replace('#include <project_vertex>', '#include <project_vertex>\n vR = road; vWp = transformed; vWn = objectNormal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vR; varying vec3 vWp, vWn; uniform sampler2D tA, tAn, tS, tSn, tC, tW; uniform vec4 uLen; uniform vec4 uBars; ${SURF_GLSL} vec3 gN; float gR, gAo, gWet, gDamp;
      float band(float x, float c, float w, float e){ return 1. - smoothstep(w, w + e, abs(x - c)); }`)
      .replace('#include <map_fragment>', `{
        float d = vR.x, s = vR.y, half_ = vR.z, br = vR.w, ad = abs(d), e = half_ - ad, px = fwidth(d) + fwidth(s) * .2 + 1e-4; vec2 w = vWp.xz;
        float n1 = sN(vec2(s * .07, d * .5)), n2 = sN(w * .9), n3 = sN(w * 3.7), big = sN(vec2(s * .021, d * .13) + 7.);
        vec4 c = sq(${two('tA')}), q = ${mode.lite ? 'vec4(.5, .5, .85, .8)' : two('tAn')};
        // age: bleached by sun, polished dark where wheels run, patched, cracked, tar-sealed
        c.rgb *= mix(1.15, 1.75, big) * 1.12; float lane = band(abs(ad - half_ * .48), .85, .28, .5); c.rgb *= 1. - lane * .20; float rough = q.b - lane * .09;
        vec2 pc = vec2(floor(s / 17.), step(0., d)); float pat = step(.80, sHash(pc + 3.)) * step(abs(fract(s / 17.) - .5), .18 + .25 * sHash(pc + 9.)) * band(ad, half_ * .5, half_ * (.18 + .2 * sHash(pc + 5.)), .02); c.rgb = mix(c.rgb, c.rgb * .70, pat); rough = mix(rough, .78, pat);
        float cr = abs(sN(w * .55 + n3 * .15) - .5), ck = (1. - smoothstep(.006, .006 + px * .5 + .012, cr)) * smoothstep(.52, .7, sN(w * .09 + 4.)); c.rgb *= 1. - ck * .5;
        // paint: worn by tyres, never pure white
        float wear = smoothstep(.22, .62, n3 * .55 + n2 * .35 + sN(w * 11.) * .25), P = 0.; vec3 pk = vec3(.52, .50, .44);
        float mid = band(d, 0., .055, px) * step(fract(s / 9.), .42); P = max(P, mid); float ed = band(ad, half_ - .34, .055, px); if (ed > P) { P = ed; pk = vec3(.55, .43, .13); }
        float bar = 0.; for (int i = 0; i < 4; i++) { float q0 = s - uBars[i]; if (q0 > 0. && q0 < 21.6 && mod(q0, 9.) < 3.6) bar = step(.45, fract(mod(q0, 9.) / .6)) * step(.5, e); } if (bar > 0.) { P = bar; pk = vec3(.56, .53, .46); }
        for (int i = 0; i < 2; i++) { float q0 = s - (i == 0 ? uLen.y : uLen.z); if (q0 > 0. && q0 < 1.8 && e > .3) { P = 1.; pk = mod(floor(q0 / .6) + floor((d + 40.) / .6), 2.) < .5 ? vec3(.58) : vec3(.03); } }
        c.rgb = mix(c.rgb, pk * (.8 + .3 * c.a), P * mix(.25, .92, wear)); rough = mix(rough, .62, P * wear * .7);
        // earth and gravel creep in from the verge; on bridges there is a concrete kerb instead
        vec4 sc = sq(texture2D(tS, w * .36)), sn = texture2D(tSn, w * .36); float creep = smoothstep(.30 + .55 * sN(vec2(s * .35, sign(d) * 5.)), -.12, e + (sc.a - .5) * .7 + (n1 - .5) * .9 - .1) * (1. - br); float dust = smoothstep(1.7, 0., e) * .30 * (1. - br) * (1. - uLen.w * .6);
        c.rgb = mix(c.rgb, vec3(.24, .145, .09), dust * (.5 + .5 * n2)); c = mix(c, sc, creep); q = mix(q, sn, creep); rough = mix(rough, sn.b, creep); if (br > .5) { float kb = smoothstep(.02, .0, e); c.rgb = mix(c.rgb, sq(texture2D(tC, w * .5)).rgb * .7, kb); }
        // water
        float wt = texture2D(tW, vec2((s / 2. + .5) / ${n.toFixed(1)}, (clamp(d / half_, -1., 1.) * .5 + .5) * ${((W - 1) / W).toFixed(5)} + ${(0.5 / W).toFixed(5)})).r; wt *= smoothstep(-.5, .1, e); float low = wt + (.5 - c.a) * .25 + (n3 - .5) * .10;
        gDamp = smoothstep(.06, .42, low); gWet = smoothstep(.40, .62, low); float film = uLen.w * .55;
        c.rgb *= mix(1., .72, film) * mix(1., .58, gDamp) * mix(1., .72, gWet); rough = mix(mix(rough, rough * .62, film), .30, gDamp * .8); rough = mix(rough, .045, gWet);
        diffuseColor.rgb = c.rgb; gR = rough; gAo = mix(.6, 1., q.a); gN = normalize(normalize(vWn) + vec3(q.x * 2. - 1., 0., q.y * 2. - 1.) * (.9 + creep * .5) * (1. - gWet * .94) * (1. - gDamp * .4)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
      .replace('#include <opaque_fragment>', mode.lite ? '{ float f = pow(1. - max(normalize(cameraPosition - vWp).y, 0.), 4.); outgoingLight = mix(outgoingLight, fogColor * mix(.36, .74, f), clamp(gWet * (.14 + .62 * f) + gDamp * f * .28 + uLen.w * f * .10, 0., 1.)); }\n#include <opaque_fragment>' : '#include <opaque_fragment>\n gl_FragColor.a = 1. - max(gWet, max(gDamp * .5, uLen.w * .16));')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAo; reflectedLight.indirectSpecular *= mix(gAo, 1., gWet);');
  };
  m.customProgramCacheKey = () => 'road' + n + mode.lite;

  const CH = 64;
  for (let c0 = 0; c0 < n - 1; c0 += CH) {
    const c1 = Math.min(n - 1, c0 + CH), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []; let cols = 0;
    for (let i = c0; i <= c1; i++) {
      const h = t.heading[i], half = t.half[i], br = t.bridge[i], bank = t.bank(i * DS), sn = Math.sin(h), cs = Math.cos(h), k = t.kappa[i];
      const row: [number, number][] = [], lim = (d: number) => (k * d > 0.86 ? 0.86 / k : d); // never fold over inside a tight bend
      const out = (q: number): [number, number][] => br > 0.3 ? [[q * (half + 1.35), 0.02], [q * (half + 1.3), 0.02], [q * (half + 0.02), 0]] : [[q * (half + 3), -0.6], [q * (half + 1.7), -0.14], [q * (half + 0.3), -0.02]];
      const L = out(-1), R = out(1).reverse(); row.push(...L); for (let q = 0; q <= 6; q++) row.push([-half + (2 * half * q) / 6, 0]); row.push(...R); cols = row.length;
      for (const [d0, dy] of row) { const d = lim(d0), g = t.grade[i]; pos.push(t.x[i] - sn * d, t.y[i] - bank * d + dy, t.z[i] + cs * d); const nx = -g * cs + bank * -sn, nz = -g * sn + bank * cs, l = Math.hypot(nx, 1, nz), lean = dy < -0.1 ? Math.sign(d) * 0.3 : 0; nor.push(nx / l - sn * lean, 1 / l, nz / l + cs * lean); uv.push(d, i * DS, half, br); }
    }
    for (let i = 0; i < c1 - c0; i++) for (let q = 0; q < cols - 1; q++) { const a0 = i * cols + q, b0 = a0 + 1, c = a0 + cols, d = c + 1; idx.push(a0, b0, c, b0, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('road', new THREE.Float32BufferAttribute(uv, 4)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; group.add(mesh);
  }

  // bridges: deck edge, soffit, arches of dressed stone standing in the gully
  const stone = propMaterial(surf(r, 'masonry'), { metres: 3.2 }), stoneTint = propMaterial(conc, { metres: 3, tint: '#cfc8ba' });
  for (const [at, len] of t.def.bridges ?? []) {
    const s0 = at * t.length, i0 = Math.round((s0 - len / 2 - 6) / DS), i1 = Math.round((s0 + len / 2 + 6) / DS), pos: number[] = [], idx: number[] = [];
    for (let i = i0; i <= i1; i++) { const h = t.heading[i], H = t.half[i] + 1.4, b = t.bank(i * DS), P = (d: number, y: number) => pos.push(t.x[i] - Math.sin(h) * d, t.y[i] - b * d + y, t.z[i] + Math.cos(h) * d); P(-H, 0.03); P(-H, -0.55); P(-H + 0.35, -1.25); P(H - 0.35, -1.25); P(H, -0.55); P(H, 0.03); }
    for (let i = 0; i < i1 - i0; i++) for (let q = 0; q < 5; q++) { const a0 = i * 6 + q, c = a0 + 6; idx.push(a0, c, a0 + 1, a0 + 1, c, c + 1); }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); const deck = new THREE.Mesh(g, stoneTint); (deck.material as THREE.Material).side = THREE.DoubleSide; deck.castShadow = deck.receiveShadow = true; group.add(deck);
    const spans = Math.max(2, Math.round(len / 15)), bay = len / spans;
    for (let k = 0; k <= spans; k++) { const s1 = s0 - len / 2 + k * bay, p = t.place(s1, 0), half = t.sample(t.half, s1), pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, 30, half * 2 + 2), stone); pier.position.set(p.x, p.y - 16.2, p.z); pier.rotation.y = -p.heading; pier.castShadow = pier.receiveShadow = true; group.add(pier); }
    for (let k = 0; k < spans; k++) { // spandrel walls with the arch cut out
      const sm = s0 - len / 2 + (k + 0.5) * bay, p = t.place(sm, 0), half = t.sample(t.half, sm), R = bay / 2 - 1.1, sh = new THREE.Shape(); sh.moveTo(-bay / 2, -1.2); sh.lineTo(bay / 2, -1.2); sh.lineTo(bay / 2, -2 - R); sh.lineTo(R, -2 - R); sh.absarc(0, -2 - R, R, 0, Math.PI, false); sh.lineTo(-bay / 2, -2 - R); const e = new THREE.ExtrudeGeometry(sh, { depth: half * 2 + 1.6, bevelEnabled: false, curveSegments: 14 }); e.translate(0, 0, -half - 0.8);
      const w = new THREE.Mesh(e, stone); w.position.set(p.x, p.y, p.z); w.rotation.y = -p.heading; w.castShadow = w.receiveShadow = true; group.add(w);
    }
  }
  const aim = (s: number) => { const near = groups.map((g) => [Math.abs(g - s - 30), g]).sort((x, y) => x[0] - y[0]); bars.set(near[0]?.[1] ?? -99, near[1]?.[1] ?? -99, near[2]?.[1] ?? -99, near[3]?.[1] ?? -99); }; aim(0);
  return { group, material: m, aim };
}
