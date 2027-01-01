// EFFECTS: tyre smoke, skid marks, rain, drifting mist, sparks and flames. Each is one draw call.
import * as THREE from 'three';
import { clamp, rng } from '../core/math';
import { SURF_GLSL } from './textures';

/** Soft lit puffs for smoke, dust, steam and waterfall mist. */
export class Puffs {
  mesh: THREE.Mesh; private i = 0; private p; private v; private a; private c; private life; private g: THREE.InstancedBufferGeometry;
  constructor(scene: THREE.Scene, private n: number, sunDir: THREE.Vector3, sun: THREE.Color, sky: THREE.Color) {
    const g = (this.g = new THREE.InstancedBufferGeometry()); const q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.instanceCount = n;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.a = new Float32Array(n * 4); this.c = new Float32Array(n * 4); this.life = new Float32Array(n * 2); // a = age01, size0, size1, seed
    for (const [k, arr, s] of [['iP', this.p, 3], ['iA', this.a, 4], ['iC', this.c, 4]] as const) g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, s).setUsage(THREE.DynamicDrawUsage)); this.a.fill(1); for (let i = 0; i < n; i++) this.a[i * 4] = 1;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uS: { value: sunDir }, uL: { value: sun }, uK: { value: sky } },
      vertexShader: 'attribute vec3 iP; attribute vec4 iA, iC; varying vec2 vU; varying vec4 vA, vC; varying vec3 vW; void main(){ vU = position.xy * 2.; vA = iA; vC = iC; float s = mix(iA.y, iA.z, sqrt(iA.x)), t = iA.w * 6.28 + iA.x * (iA.w - .5) * 2.4; vec2 q = mat2(cos(t), sin(t), -sin(t), cos(t)) * position.xy * s; vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vW = iP + R * q.x + U * q.y; vW.y = max(vW.y, iP.y - s * .22); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); if (iA.x >= 1.) gl_Position = vec4(9., 9., 9., 1.); }',
      fragmentShader: `varying vec2 vU; varying vec4 vA, vC; varying vec3 vW; uniform vec3 uS, uL, uK; ${SURF_GLSL} void main(){ float r = length(vU); if (r > 1.) discard; vec2 q = vU * 1.5 + vA.w * 37.; float n = sN(q * 1.3 + vA.x) * .5 + sN(q * 2.9 - vA.x * .7) * .3 + sN(q * 6.3) * .2, d = smoothstep(.22, .85, n + (1. - r) * .62 - .22) * smoothstep(1., .45, r); float a = d * vC.a * smoothstep(0., .08, vA.x) * pow(1. - vA.x, 1.4); a *= smoothstep(.6, 2.6, distance(vW, cameraPosition)); if (a < .004) discard; float back = pow(max(dot(normalize(vW - cameraPosition), uS), 0.), 5.); vec3 l = uK * (.62 + .38 * (vU.y * .5 + .5)) + uL * (.20 + .25 * clamp(dot(normalize(vec3(vU, .6)), normalize((viewMatrix * vec4(uS, 0.)).xyz)), 0., 1.) + back * .55 * (1. - d * .5)); gl_FragColor = vec4(vC.rgb * l, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, s0: number, s1: number, life: number, alpha: number, c: THREE.Color) { const i = (this.i = (this.i + 1) % this.n); this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.a.set([0, s0, s1, Math.random()], i * 4); this.c.set([c.r, c.g, c.b, alpha], i * 4); this.life[i * 2] = life; }
  update(dt: number, wx: number, wz: number) { const k = Math.exp(-dt * 1.7); for (let i = 0; i < this.n; i++) { if (this.a[i * 4] >= 1) continue; this.a[i * 4] = Math.min(1, this.a[i * 4] + dt / this.life[i * 2]); const q = i * 3; this.v[q] = this.v[q] * k + wx * (1 - k); this.v[q + 1] *= k; this.v[q + 2] = this.v[q + 2] * k + wz * (1 - k); for (let c = 0; c < 3; c++) this.p[q + c] += this.v[q + c] * dt; } for (const k of ['iP', 'iA', 'iC']) this.g.attributes[k].needsUpdate = true; }
}

/** Dark rubber on the road: a ring buffer of quads per wheel. */
export class Skids {
  private n: number; private pos; private al; private geo = new THREE.BufferGeometry(); private i = 0; private last: (Float32Array | null)[] = [];
  constructor(scene: THREE.Scene, n = 2400) {
    this.n = n; this.pos = new Float32Array(n * 12); this.al = new Float32Array(n * 4); const idx = new Uint32Array(n * 6); for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('al', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage)); this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'attribute float al; varying float vA; varying vec3 vW; void main(){ vA = al; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fragmentShader: `varying float vA; varying vec3 vW; ${SURF_GLSL} void main(){ float n = sN(vW.xz * 31.) * .5 + sN(vW.xz * 90.) * .5; gl_FragColor = vec4(vec3(.012), vA * smoothstep(.15, .7, n + vA * .35));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    const o = new THREE.Mesh(this.geo, m); o.frustumCulled = false; o.renderOrder = 1; scene.add(o);
  }
  /** k = wheel number, strength 0 lifts the wheel. */
  mark(k: number, x: number, y: number, z: number, heading: number, w: number, strength: number) {
    if (strength < 0.06) { this.last[k] = null; return; } const px = -Math.sin(heading) * w, pz = Math.cos(heading) * w, cur = new Float32Array([x - px, y, z - pz, x + px, y, z + pz, strength]), L = this.last[k]; if (!L) { this.last[k] = cur; return; } const d = Math.hypot(L[0] - cur[0], L[2] - cur[2]); if (d < 0.28) return; if (d > 4) { this.last[k] = cur; return; }
    const i = (this.i = (this.i + 1) % this.n); this.pos.set([L[0], L[1], L[2], L[3], L[4], L[5], cur[0], cur[1], cur[2], cur[3], cur[4], cur[5]], i * 12); this.al.set([L[6], L[6], strength, strength], i * 4); this.last[k] = cur; for (const a of ['position', 'al']) this.geo.attributes[a].needsUpdate = true;
  }
}

/** Three depths of rain in a box around the camera, slanted by wind and speed. */
export class Rain {
  mesh: THREE.Mesh; private U = { uT: { value: 0 }, uV: { value: new THREE.Vector3(2, -11, 1) }, uC: { value: new THREE.Color('#c6d2d8') }, uA: { value: 1 } }; private o = new THREE.Vector3();
  constructor(scene: THREE.Scene, n: number) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); g.index = q.index; g.setAttribute('position', q.attributes.position); const s = new Float32Array(n * 4), R = rng(9); for (let i = 0; i < n * 4; i++) s[i] = R(); g.setAttribute('sd', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.U, vertexShader: 'attribute vec4 sd; uniform vec3 uV; uniform float uT; varying float vA, vX; void main(){ float ring = sd.w < .2 ? 5. : sd.w < .55 ? 12. : 26.; vec3 B = vec3(ring * 2., ring * 1.1 + 4., ring * 2.), p = sd.xyz * B + uV * uT * (.85 + .3 * sd.w); p = mod(p - cameraPosition + B * .5, B) - B * .5 + cameraPosition; vec3 d = normalize(uV), e = normalize(cameraPosition - p), s = normalize(cross(d, e)); float l = .45 + .35 * sd.w, w = .0035 + .0022 * ring * .18; p += s * position.x * w - d * position.y * l; vA = (ring < 6. ? .22 : ring < 13. ? .24 : .17) * smoothstep(.5, 1.6, distance(p, cameraPosition)); vX = position.x * 2.; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }', fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vA, vX; void main(){ gl_FragColor = vec4(uC, vA * uA * (1. - vX * vX));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; scene.add(this.mesh);
  }
  update(dt: number, vel: THREE.Vector3, amount: number) { this.U.uT.value += dt; this.o.set(1.6 - vel.x * 0.22, -11, 1 - vel.z * 0.22); this.U.uV.value.lerp(this.o, 0.06); this.U.uA.value = amount; this.mesh.visible = amount > 0.02; }
}

/** Low banks of mist lying across the road; they thin out as the camera reaches them. */
export class MistBanks {
  private U = { uT: { value: 0 }, uC: { value: new THREE.Color() }, uA: { value: 1 } };
  constructor(scene: THREE.Scene, spots: { x: number; y: number; z: number; s: number }[], color: THREE.Color, alpha: number) {
    const n = spots.length; if (!n) return; const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); const a = new Float32Array(n * 4); spots.forEach((s, i) => a.set([s.x, s.y, s.z, s.s], i * 4)); g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; this.U.uC.value.copy(color); this.U.uA.value = alpha;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.U, vertexShader: 'attribute vec4 iP; uniform float uT; varying vec2 vU; varying float vS, vD; void main(){ vU = position.xy * 2.; vS = fract(iP.x * .37 + iP.z * .11); vec3 c = iP.xyz + vec3(sin(uT * .05 + vS * 9.) * 7., sin(uT * .11 + vS * 20.) * .5, cos(uT * .04 + vS * 5.) * 7.), e = normalize(vec3(cameraPosition.x - c.x, 0., cameraPosition.z - c.z)), r = vec3(e.z, 0., -e.x); vec3 p = c + r * position.x * iP.w * 2.6 + vec3(0., position.y * iP.w * .62, 0.); vD = distance(c, cameraPosition); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }', fragmentShader: `uniform vec3 uC; uniform float uA, uT; varying vec2 vU; varying float vS, vD; ${SURF_GLSL} void main(){ vec2 q = vU * vec2(2.2, 1.) + vS * 31. + uT * .03; float n = sN(q) * .5 + sN(q * 2.3 + uT * .05) * .3 + sN(q * 5.1) * .2; float a = smoothstep(.28, .8, n) * smoothstep(1., .1, length(vU)) * uA * smoothstep(7., 32., vD) * smoothstep(420., 160., vD); if (a < .004) discard; gl_FragColor = vec4(uC, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; scene.add(o);
  }
  update(t: number) { this.U.uT.value = t; }
}

/** Sparks and exhaust flames: short bright streaks stretched along their own speed. */
export class Sparks {
  private p; private v; private d; private g: THREE.InstancedBufferGeometry; private i = 0;
  constructor(scene: THREE.Scene, private n = 180) {
    const g = (this.g = new THREE.InstancedBufferGeometry()), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.d = new Float32Array(n * 4); for (const [k, a, s] of [['iP', this.p, 3], ['iV', this.v, 3], ['iD', this.d, 4]] as const) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec3 iP, iV; attribute vec4 iD; varying vec2 vU; varying vec4 vD; void main(){ vU = position.xy * 2.; vD = iD; vec3 u = normalize(iV + 1e-4), e = normalize(cameraPosition - iP), s = normalize(cross(u, e)); float l = iD.w > .5 ? iD.z * 2.6 : .03 + length(iV) * .018; gl_Position = projectionMatrix * viewMatrix * vec4(iP + s * position.x * iD.z + u * position.y * l, 1.); if (iD.x <= 0.) gl_Position = vec4(9.); }', fragmentShader: 'varying vec2 vU; varying vec4 vD; void main(){ float r = length(vU), a = smoothstep(1., 0., r); vec3 c = vD.w > .5 ? mix(vec3(1.6, .35, .06), vec3(2.2, 1.7, 1.2), a * vD.x) * 2.2 : mix(vec3(2., .4, .05), vec3(4., 2.6, 1.2), vD.x) * 1.6; gl_FragColor = vec4(c * a * vD.x, a * vD.x);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 7; scene.add(o);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, flame = false) { const i = (this.i = (this.i + 1) % this.n); this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.d.set([1, flame ? 9 : 2.2 + Math.random() * 1.5, size, flame ? 1 : 0], i * 4); }
  update(dt: number) { for (let i = 0; i < this.n; i++) { if (this.d[i * 4] <= 0) continue; this.d[i * 4] = Math.max(0, this.d[i * 4] - dt * this.d[i * 4 + 1]); if (this.d[i * 4 + 3] < 0.5) this.v[i * 3 + 1] -= 9.8 * dt; for (let c = 0; c < 3; c++) this.p[i * 3 + c] += this.v[i * 3 + c] * dt; } for (const k of ['iP', 'iV', 'iD']) this.g.attributes[k].needsUpdate = true; }
}

/** A few birds of prey circling on the updraft along the rim. */
export class Birds {
  private m: THREE.InstancedMesh; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private S = new THREE.Vector3(1, 1, 1); private P = new THREE.Vector3(); private U = { uT: { value: 0 } };
  constructor(scene: THREE.Scene, private n = 9) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0.75, 0.06, 0.05, 0.12, 0, -0.25, 0.75, 0.06, 0.05, 1.5, 0, -0.12, 0.12, 0, -0.25, 0, 0, 0.35, -0.12, 0, -0.25, -0.75, 0.06, 0.05, -0.75, 0.06, 0.05, -0.12, 0, -0.25, -1.5, 0, -0.12, 0, 0, 0.35, 0.12, 0, -0.25, -0.12, 0, -0.25, 0.12, 0, -0.25, 0, 0, -0.62, -0.12, 0, -0.25], 3)); g.computeVertexNormals(); const m = new THREE.MeshStandardMaterial({ color: '#2a211a', roughness: 0.9, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { s.uniforms.uT = this.U.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float id = float(gl_InstanceID), f = sin(uT * 8. + id * 2.) * step(.55, sin(uT * .5 + id * 1.7)); transformed.y += abs(position.x) * f * .45 + abs(position.x) * .12; }'); }; this.m = new THREE.InstancedMesh(g, m, n); this.m.frustumCulled = false; scene.add(this.m); }
  update(t: number, c: THREE.Vector3) { this.U.uT.value = t; for (let i = 0; i < this.n; i++) { const r = 26 + (i % 4) * 11, a = t * (0.16 + 0.02 * (i % 3)) + i * 1.9, x = Math.round(c.x / 160) * 160 + 40, z = Math.round(c.z / 160) * 160; this.P.set(x + Math.cos(a) * r, c.y + 24 + (i % 5) * 5 + Math.sin(t * 0.3 + i) * 2, z + Math.sin(a) * r); this.E.set(0, -a, -0.35); this.m.setMatrixAt(i, this.M.compose(this.P, this.Q.setFromEuler(this.E), this.S)); } this.m.instanceMatrix.needsUpdate = true; void clamp; }
}
