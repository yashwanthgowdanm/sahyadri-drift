// RIGS: jointed people and animals. The driver is a real skeleton whose arms are solved to the steering wheel every frame.
// Crowds share one table of ready poses (a texture): the graphics chip reads the bones, so a hundred people cost one draw.
import * as THREE from 'three';
import { loadPak, pakGeo, type Pak, type PakPart } from '../core/pak';
import { stand } from '../kit/person.js';
import { lit, mode } from '../render/lite';

type Rigs = Record<string, PakPart>; let pak: Pak<Rigs> | null = null;
export async function loadRigs() { pak ??= await loadPak<Rigs>('rigs/rigs.pak'); }
export type Bones = Record<string, THREE.Bone>;
const geos = new Map<string, THREE.BufferGeometry>();
/** A new shape over the same points. (clone() would mix up points that lie interleaved in one file.) */
const share = (a: THREE.BufferGeometry) => { const g = new THREE.BufferGeometry(); for (const k in a.attributes) g.setAttribute(k, a.attributes[k]); g.setIndex(a.index); return g; };
const geoOf = (id: string) => { let g = geos.get(id); if (!g) { geos.set(id, (g = pakGeo(pak!, pak!.head[id]))); g.userData.shared = true; } return g; };
export function skeleton(id: string) {
  const J = pak!.head[id].joints!, list = J.map((j) => { const b = new THREE.Bone(); b.name = j.n; return b; }), bones: Bones = {}, root = new THREE.Group();
  J.forEach((j, i) => { const q = j.p >= 0 ? J[j.p].at : [0, 0, 0]; list[i].position.set(j.at[0] - q[0], j.at[1] - q[1], j.at[2] - q[2]); bones[j.n] = list[i]; (j.p >= 0 ? list[j.p] : root).add(list[i]); });
  const inv = J.map((j) => new THREE.Matrix4().makeTranslation(-j.at[0], -j.at[1], -j.at[2])); return { root, bones, list, inv };
}

// ---------- the driver
const SUIT = ['#1b1b1d', '#c8302a', '#26282c', '#f2eee2', '#111113', '#07090c', '#1d1e21'];
export class Driver {
  readonly root = new THREE.Group(); readonly mesh: THREE.SkinnedMesh; private b: Bones; private rig: THREE.Group; private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private v = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3()); private turn = 0; private nod = 0; private lean = 0;
  constructor(readonly seat: [number, number, number], readonly recline: number, readonly wheelAt: [number, number, number], suit = '#b8322a', helmet = '#efe9da', room = 9) {
    const s = skeleton('driver'); this.b = s.bones; this.rig = s.root; const col = SUIT.map((c, i) => new THREE.Color(i === 1 || i === 2 ? suit : i === 3 ? helmet : c)); if (suit) col[2].multiplyScalar(0.9);
    const m = lit({ roughness: 0.7 }); m.onBeforeCompile = (k) => { k.uniforms.uC = { value: col }; k.vertexShader = k.vertexShader.replace('#include <common>', '#include <common>\nattribute float part; varying float vPart;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part;'); k.fragmentShader = k.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPart; uniform vec3 uC[7];').replace('#include <color_fragment>', 'int pi = int(vPart + .5); diffuseColor.rgb = uC[pi];').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pi == 3 ? .18 : pi == 5 ? .04 : .78;'); }; m.customProgramCacheKey = () => 'driver' + mode.lite;
    this.mesh = new THREE.SkinnedMesh(geoOf('driver'), m); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.add(this.rig); this.mesh.bind(new THREE.Skeleton(s.list, s.inv), new THREE.Matrix4()); this.root.add(this.mesh);
    const r = recline, b = this.b; const tall = 0.885 * Math.cos(r * 0.8) + 0.09, size = Math.min(0.94, Math.max(0.74, (room - 0.055) / tall)); this.mesh.scale.setScalar(size); this.mesh.position.set(seat[0], seat[1] + 0.055, seat[2] - 0.2 * (size / 0.94) ** 2); b.hips.position.set(0, 0.09, 0); b.hips.rotation.x = -r * 0.95; b.spine.rotation.x = -r * 0.1 + 0.06; b.chest.rotation.x = 0.07; b.neck.rotation.x = r * 0.55; b.head.rotation.x = r * 0.35;
    for (const k of ['L', 'R']) { const s2 = k === 'L' ? 1 : -1; b['leg' + k].rotation.set(-1.42 + r * 0.95, 0, s2 * 0.1); b['shin' + k].rotation.x = 0.62; b['foot' + k].rotation.x = -0.25; } this.pose(0, 0, 0, 0, 1);
  }
  private reach(k: 'L' | 'R', T: THREE.Vector3) {
    const b = this.b, arm = b['arm' + k], fore = b['fore' + k], hand = b['hand' + k], [S, d, E, P, U, L] = this.v; arm.parent!.updateWorldMatrix(true, false); const inv = new THREE.Matrix4().copy(arm.parent!.matrixWorld).invert(); this.root.updateWorldMatrix(true, false);
    d.copy(T).applyMatrix4(this.root.matrixWorld).applyMatrix4(inv); S.copy(arm.position); d.sub(S); U.copy(fore.position); L.copy(hand.position); const a = U.length(), c = L.length(), D = Math.min(d.length(), (a + c) * 0.995); d.normalize(); P.set(k === 'L' ? 0.75 : -0.75, -1, -0.15); P.addScaledVector(d, -P.dot(d)).normalize();
    const x = (a * a - c * c + D * D) / (2 * D), h = Math.sqrt(Math.max(0, a * a - x * x)); E.copy(d).multiplyScalar(x).addScaledVector(P, h); const U1 = U.clone().normalize(), E1 = E.clone().normalize(); arm.quaternion.setFromUnitVectors(U1, E1); const F = d.multiplyScalar(D).sub(E).normalize().applyQuaternion(this.q.copy(arm.quaternion).invert()); fore.quaternion.setFromUnitVectors(L.clone().normalize(), F); hand.quaternion.copy(this.q2.setFromAxisAngle(P.set(1, 0, 0), -0.5));
  }
  /** wheel = steering wheel angle; ay, ax = felt acceleration; look = where the eyes go, + = left. */
  pose(wheel: number, ax: number, ay: number, look: number, dt: number) {
    const b = this.b, k = Math.min(1, dt * 7), c = THREE.MathUtils.clamp; this.lean += (c(ay * 0.012, -0.16, 0.16) - this.lean) * k; this.nod += (c(-ax * 0.012, -0.12, 0.14) - this.nod) * k; this.turn += (c(look, -0.8, 0.8) - this.turn) * k * 0.7;
    b.spine.rotation.z = this.lean * 0.5; b.chest.rotation.z = this.lean * 0.5; b.neck.rotation.set(this.recline * 0.55 + this.nod, this.turn * 0.4, -this.lean * 0.9); b.head.rotation.set(this.recline * 0.35 + this.nod * 0.5, this.turn * 0.6, -this.lean * 0.6);
    const [wx, wy, wz] = this.wheelAt, tilt = 0.42, put = (side: 1 | -1) => { let a = (side > 0 ? 0.12 : Math.PI - 0.12) + wheel; const home = side > 0 ? 0.12 : Math.PI - 0.12, off = a - home; if (Math.abs(off) > 1.5) a = home + Math.sign(off) * 1.5 + (off - Math.sign(off) * 1.5) * 0.25; const x = Math.cos(a) * 0.162, y = Math.sin(a) * 0.152; return new THREE.Vector3(wx + x, wy + y * Math.cos(tilt), wz + y * Math.sin(tilt) - 0.03); };
    this.reach('L', put(1)); this.reach('R', put(-1));
  }
  dispose() { (this.mesh.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); }
}

// ---------- crowds
const FR = 32; export type Clip = (b: Bones, t: number /* 0..1 round the loop */, root: THREE.Group) => void;
const S = Math.sin, TAU = Math.PI * 2, rest = (b: Bones) => { for (const k in b) { b[k].rotation.set(0, 0, 0); b[k].scale.setScalar(1); } };
const person = (side: number, hands: 'pockets' | 'down', phase: number, more?: (b: Bones, t: number) => void): Clip => (b, t, root) => { rest(b); stand({ root, bones: b } as never, { side, hands, time: phase, wind: 0, look: [0.35 * S(t * TAU), 0.05 * S(t * TAU * 2)] }); b.hips.position.x += 0.012 * S(t * TAU); b.chest.rotation.x += 0.012 * S(t * TAU * 2); more?.(b, t); };
export const CLIPS: Record<string, Clip[]> = {
  person: [
    person(1, 'pockets', 1), person(-1, 'down', 4),
    person(1, 'down', 2, (b, t) => { const w = S(t * TAU * 3); b.armR.rotation.set(-0.25, 0, -2.55 + 0.1 * w); b.foreR.rotation.set(-0.2, 0, 0.35 + 0.5 * w); b.head.rotation.y -= 0.1; }),                                      // wave
    person(-1, 'down', 3, (b, t) => { const h = Math.abs(S(t * TAU * 2)), s = S(t * TAU * 4); b.hips.position.y += 0.07 * h - 0.02; for (const k of ['L', 'R']) { const q = k === 'L' ? 1 : -1; b['arm' + k].rotation.set(-0.2, 0, q * (2.5 + 0.12 * s)); b['fore' + k].rotation.set(-0.3 - 0.2 * h, 0, -q * 0.25); b['leg' + k].rotation.x = -0.25 * (1 - h); b['shin' + k].rotation.x = 0.5 * (1 - h); b['foot' + k].rotation.x = -0.25 * (1 - h); } }),   // cheer
    person(1, 'down', 5, (b, t) => { b.armL.rotation.set(-1.25 + 0.02 * S(t * TAU), 0, -0.25); b.foreL.rotation.set(-1.05, 0, -0.35); b.handL.rotation.x = 0.5; b.armR.rotation.set(-1.15, 0, 0.3); b.foreR.rotation.set(-1.1, 0, 0.45); b.head.rotation.x = 0.1; }),     // film on a phone
    person(-1, 'down', 6, (b, t) => { const c = 0.5 + 0.5 * S(t * TAU * 8); for (const k of ['L', 'R']) { const q = k === 'L' ? 1 : -1; b['arm' + k].rotation.set(-0.75, 0, -q * (0.02 - 0.2 * c)); b['fore' + k].rotation.set(-1.25, 0, -q * (0.52 - 0.15 * c)); } }),                            // clap
  ],
  monkey: [
    (b, t) => { rest(b); sit(b); b.head.rotation.set(0.1 + 0.05 * S(t * TAU * 2), 0.7 * S(t * TAU), 0); b.tail1.rotation.x = 1.3; b.tail2.rotation.set(-0.5, 0.1 * S(t * TAU), 0.12 * S(t * TAU)); },
    (b, t) => { rest(b); sit(b); const s = S(t * TAU * 6) * (t < 0.7 ? 1 : 0); b.armR.rotation.set(-0.9 + 0.1 * s, 0, 0.25); b.foreR.rotation.set(-1.7 + 0.25 * s, 0, 0.2); b.head.rotation.set(0.35, -0.3 + 0.3 * S(t * TAU), 0.2); b.tail1.rotation.x = 1.2; b.tail2.rotation.x = -0.6; },
    (b, t) => { rest(b); const a = t * TAU * 3; gallop(b, a); b.tail1.rotation.x = -0.25 + 0.1 * S(a); b.tail2.rotation.x = 0.3; },
  ],
  cow: [
    (b, t) => { rest(b); const c = S(t * TAU * 6); b.jaw.rotation.set(0.05 + 0.05 * c, 0.05 * S(t * TAU * 6 + 1), 0); b.head.rotation.set(0.06 * S(t * TAU), 0.18 * S(t * TAU), 0); b.neck.rotation.x = 0.04 * S(t * TAU); ears(b, t); tail(b, t); },
    (b, t) => { rest(b); b.neck.rotation.x = 1.02 + 0.05 * S(t * TAU * 2); b.head.rotation.set(-0.12 + 0.08 * S(t * TAU * 4), 0.1 * S(t * TAU), 0); b.jaw.rotation.x = 0.1 + 0.07 * S(t * TAU * 8); ears(b, t); tail(b, t); },
  ],
  bird: [
    (b, t) => { rest(b); const p = Math.max(0, S(t * TAU * 2)) ** 6; b.hips.rotation.set(-0.5 + 0.25 * p, 0.4 * Math.round(S(t * TAU) * 1.4) * 0.5, 0); b.head.rotation.set(0.45 - 0.3 * p, 0.7 * Math.sign(S(t * TAU * 3)) * 0.6, 0); for (const k of ['L', 'R']) { const q = k === 'L' ? 1 : -1; b['wing' + k].rotation.set(0, q * 1.35, -q * 0.35); b['tip' + k].rotation.y = q * 0.35; } },
    (b, t) => { rest(b); const f = S(t * TAU * 8), g = S(t * TAU * 8 - 0.9); for (const k of ['L', 'R']) { const q = k === 'L' ? 1 : -1; b['wing' + k].rotation.z = q * 0.95 * f; b['tip' + k].rotation.z = q * 0.55 * g; } b.hips.position.y += -0.012 * f; b.tail1.rotation.x = 0.1; },
  ],
};
const sit = (b: Bones) => { b.hips.position.y -= 0.24; b.hips.rotation.x = -0.95; b.spine.rotation.x = -0.1; b.neck.rotation.x = 0.55; b.head.rotation.x = 0.4; for (const k of ['L', 'R']) { const q = k === 'L' ? 1 : -1; b['arm' + k].rotation.set(0.75, 0, q * 0.1); b['fore' + k].rotation.set(-0.35, 0, 0); b['leg' + k].rotation.set(-0.95, 0, q * 0.35); b['shin' + k].rotation.set(1.75, 0, 0); b['foot' + k].rotation.set(0.1, 0, 0); } };
const gallop = (b: Bones, a: number) => { b.hips.position.y += 0.05 * Math.abs(S(a)); b.hips.rotation.x = 0.18 * S(a); b.spine.rotation.x = -0.2 * S(a); for (const k of ['L', 'R']) { const o = k === 'L' ? 0 : 0.5; b['arm' + k].rotation.x = 0.9 * S(a + o); b['fore' + k].rotation.x = -0.4 - 0.4 * S(a + o + 1); b['leg' + k].rotation.x = 0.9 * S(a + o + Math.PI * 0.8); b['shin' + k].rotation.x = 0.4 + 0.4 * S(a + o); } };
const ears = (b: Bones, t: number) => { const f = Math.max(0, S(t * TAU * 4)) ** 8; b.earL.rotation.z = -0.5 * f; b.earR.rotation.z = 0.5 * f; }, tail = (b: Bones, t: number) => { const s = S(t * TAU * 2); b.tail1.rotation.set(0, 0, 0.35 * s); b.tail2.rotation.z = 0.5 * S(t * TAU * 2 - 0.9); };

const tables = new Map<string, { tex: THREE.DataTexture; clips: number; bones: number }>();
/** Bakes every clip of a rig into a table: one row per moment, three texels per bone. */
function table(id: string, kind: string) {
  const hit = tables.get(id); if (hit) return hit; const s = skeleton(id), clips = CLIPS[kind], n = s.list.length, D = new Float32Array(n * 3 * 4 * clips.length * FR), M = new THREE.Matrix4(), home = s.list.map((b) => b.position.clone());
  clips.forEach((f, c) => { for (let i = 0; i < FR; i++) { s.list.forEach((b, j) => b.position.copy(home[j])); f(s.bones, i / FR, s.root); s.root.updateMatrixWorld(true); s.list.forEach((b, j) => { M.multiplyMatrices(b.matrixWorld, s.inv[j]); const e = M.elements, o = ((c * FR + i) * n + j) * 12; for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) D[o + r * 4 + q] = e[q * 4 + r]; }); } });
  const tex = new THREE.DataTexture(D, n * 3, clips.length * FR, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; const o = { tex, clips: clips.length, bones: n }; tables.set(id, o); return o;
}
export interface Actor { m: THREE.Matrix4; clip: number; phase: number; speed: number; cols: THREE.Color[] }
/** Many copies of one rig, each in its own clip. cols = up to three colours for parts 0, 1 and 2. */
export class Crowd {
  readonly mesh: THREE.InstancedMesh; readonly time = { value: 0 }; readonly state: THREE.InstancedBufferAttribute;
  constructor(id: string, kind: string, actors: Actor[], dark = '#0d0d0f', extra = '') {
    const T = (this.table = table(id, kind)), g = share(geoOf(id)), n = actors.length, st = new Float32Array(n * 3); actors.forEach((a, i) => st.set([a.clip, a.phase, a.speed], i * 3)); this.state = new THREE.InstancedBufferAttribute(st, 3); g.setAttribute('act', this.state);
    for (let q = 0; q < 3; q++) { const f = new Float32Array(n * 3); actors.forEach((a, i) => (a.cols[q] ?? a.cols[0]).toArray(f, i * 3)); g.setAttribute('c' + 'ABC'[q], new THREE.InstancedBufferAttribute(f, 3)); }
    const skin = `attribute float part; attribute vec3 act, cA, cB, cC; attribute vec4 skinIndex, skinWeight; uniform sampler2D tB; uniform float uTi; varying vec3 vP; varying float vPt;
      mat4 boneAt(float b, int row){ int x = int(b + .5) * 3; vec4 a = texelFetch(tB, ivec2(x, row), 0), c = texelFetch(tB, ivec2(x + 1, row), 0), d = texelFetch(tB, ivec2(x + 2, row), 0); return transpose(mat4(a, c, d, vec4(0., 0., 0., 1.))); }
      mat4 poseAt(int row){ return boneAt(skinIndex.x, row) * skinWeight.x + boneAt(skinIndex.y, row) * skinWeight.y + boneAt(skinIndex.z, row) * skinWeight.z + boneAt(skinIndex.w, row) * skinWeight.w; }
      mat4 act4(){ float f = fract(uTi * act.z + act.y) * ${FR}.; int a = int(f), c = int(act.x + .5) * ${FR}; ${mode.lite ? 'return poseAt(c + a);' : `float k = fract(f); mat4 p = poseAt(c + a), q = poseAt(c + (a + 1) % ${FR}); return p * (1. - k) + q * k;`} }`, U = { tB: { value: T.tex }, uTi: this.time };
    const inject = (s: THREE.WebGLProgramParametersWithUniforms) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + skin).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nmat4 Ak = act4(); objectNormal = mat3(Ak) * objectNormal;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${'#ifdef DEPTH_ONLY\nmat4 Ak = act4();\n#endif\n'}transformed = (Ak * vec4(transformed, 1.)).xyz; if (part > 5.5 && abs(act.x - 4.) > .5) transformed = vec3(0., -9., 0.); vPt = part; vP = part < .5 ? cA : part < 1.5 ? cB : part < 2.5 ? cC : vec3(${new THREE.Color(dark).toArray().map((v) => v.toFixed(4)).join(', ')});`); };
    const m = lit({ roughness: 0.85 }); m.customProgramCacheKey = () => 'crowd' + mode.lite + extra; m.onBeforeCompile = (s) => { inject(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying float vPt;').replace('#include <color_fragment>', 'diffuseColor.rgb = vP;' + extra); };
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.defines = { DEPTH_ONLY: 1 }; dm.customProgramCacheKey = () => 'crowdD' + mode.lite; dm.onBeforeCompile = inject;
    this.mesh = new THREE.InstancedMesh(g, m, n); this.mesh.customDepthMaterial = dm; actors.forEach((a, i) => this.mesh.setMatrixAt(i, a.m)); this.mesh.castShadow = !mode.lite; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
  }
  /** One figure as it stands now, as an ordinary shape with painted points: for the path tracer. */
  freeze(i: number): { g: THREE.BufferGeometry; m: THREE.Matrix4 } {
    const g0 = this.mesh.geometry, P = g0.attributes.position, N = g0.attributes.normal, K = g0.attributes.skinIndex, W = g0.attributes.skinWeight, part = g0.attributes.part, T = this.table, D = T.tex.image.data as unknown as Float32Array, a = this.state.array as Float32Array, row = a[i * 3] * FR + (Math.floor(((this.time.value * a[i * 3 + 2] + a[i * 3 + 1]) % 1) * FR) % FR), w = T.bones * 12, n = P.count, p = new Float32Array(n * 3), q = new Float32Array(n * 3), c = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) { const x = P.getX(v), y = P.getY(v), z = P.getZ(v), nx = N.getX(v), ny = N.getY(v), nz = N.getZ(v), pt = part.getX(v), hide = pt > 5.5 && a[i * 3] !== 4; for (let k = 0; k < 4; k++) { const we = W.getComponent(v, k); if (!we) continue; const o = row * w + K.getComponent(v, k) * 12; for (let r = 0; r < 3; r++) { p[v * 3 + r] += we * (D[o + r * 4] * x + D[o + r * 4 + 1] * y + D[o + r * 4 + 2] * z + D[o + r * 4 + 3]); q[v * 3 + r] += we * (D[o + r * 4] * nx + D[o + r * 4 + 1] * ny + D[o + r * 4 + 2] * nz); } } if (hide) p.fill(0, v * 3, v * 3 + 3); const C = pt < 2.5 ? g0.attributes['c' + 'ABC'[Math.round(pt)]] : null; c.set(C ? [C.getX(i), C.getY(i), C.getZ(i)] : [0.012, 0.012, 0.012], v * 3); }
    const g = new THREE.BufferGeometry(), m = new THREE.Matrix4(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(g0.index); this.mesh.getMatrixAt(i, m); return { g, m };
  }
  private table: ReturnType<typeof table>;
  set(i: number, clip: number, speed: number) { const a = this.state.array as Float32Array; if (a[i * 3] === clip) return; a[i * 3] = clip; a[i * 3 + 2] = speed; this.state.needsUpdate = true; }
}
