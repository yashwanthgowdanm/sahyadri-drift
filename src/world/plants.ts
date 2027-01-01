// PLANTS: eight kinds of trees and shrubs built from bent cards, plus grass and ferns.
// Close ones are real geometry, handed out from a pool as the car moves; far ones are pictures of the same trees.
import * as THREE from 'three';
import { clamp, fbm, lerp, rng, smoothstep, TAU } from '../core/math';
import type { Heightfield } from './heightfield';
import { woodsAt } from './ground';
import { DS } from '../sim/track';
import { lit, mode } from '../render/lite';
import { blit } from '../render/textures';
import { asset, loadPak, pakGeo, type PakPart } from '../core/pak';

// ---------- leaves and trees modelled in Blender (tools/blender/flora.py). Low keeps the light trees below but wears the new leaves.
const flora: { leaves: THREE.Texture | null; bumps: THREE.Texture | null; trees: Map<string, THREE.BufferGeometry> } = { leaves: null, bumps: null, trees: new Map() };
export async function loadFlora() {
  const pic = async (f: string, srgb: boolean) => { const t = await new THREE.TextureLoader().loadAsync(asset('flora/' + f)); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = mode.lite ? 2 : 8; t.needsUpdate = true; return t; };
  try { flora.leaves ??= await pic('leaves_c.webp', true); if (mode.lite) return; flora.bumps ??= await pic('leaves_n.webp', false); if (flora.trees.size) return; const k = await loadPak<{ trees: Record<string, PakPart> }>('flora/trees.pak'); for (const n in k.head.trees) { const g = pakGeo(k, k.head.trees[n]), c = g.attributes.shade.count, col = new Float32Array(c * 3), sw = new Float32Array(c); for (let i = 0; i < c; i++) { col.fill(g.attributes.shade.getX(i) * 1.15, i * 3, i * 3 + 3); sw[i] = g.attributes.col.getX(i) * 2; } for (const a of ['shade', 'col', 'sur']) g.deleteAttribute(a); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('sway', new THREE.BufferAttribute(sw, 1)); g.computeBoundingBox(); g.userData.shared = true; flora.trees.set(n, g); } } catch { /* the drawn leaves and light trees stand in */ }
}

// ---------- leaf pictures, drawn once on a canvas. Atlas 4 x 2 tiles of 256 px
const T = 256;
function leafAtlas() {
  const c = document.createElement('canvas'); c.width = T * 4; c.height = T * 2; const g = c.getContext('2d')!, R = rng(7);
  const col = (h: number, s: number, l: number) => `hsl(${h} ${s}% ${l}%)`;
  const leaf = (x: number, y: number, len: number, w: number, a: number, fill: string, mid = true) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.35, -w, len, 0); g.quadraticCurveTo(len * 0.35, w, 0, 0); g.fillStyle = fill; g.fill(); if (mid) { g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.92, 0); g.strokeStyle = 'rgba(190,210,130,.35)'; g.lineWidth = 1.2; g.stroke(); } g.restore(); };
  const tile = (i: number, f: () => void) => { g.save(); g.beginPath(); g.rect((i % 4) * T, ((i / 4) | 0) * T, T, T); g.clip(); g.translate((i % 4) * T, ((i / 4) | 0) * T); f(); g.restore(); };
  // 0 broad evergreen sprays, 1 finer, lighter spray
  for (const [i, n, L, W, hue, li] of [[0, 120, 50, 11, 96, 18], [1, 210, 30, 6, 84, 24]]) tile(i, () => { g.strokeStyle = '#2a2216'; g.lineWidth = 3; for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 88, 128 + Math.sin(a) * 88); g.stroke(); } for (let k = 0; k < n; k++) { const a = R() * TAU, q = Math.sqrt(R()) * 92, s = 0.5 + 0.5 * (k / n); leaf(128 + Math.cos(a) * q, 128 + Math.sin(a) * q, L * (0.7 + R() * 0.5), W * (0.8 + R() * 0.4), a + (R() - 0.5) * 1.8, col(hue + R() * 16 - 8, 56 + R() * 14, (li + R() * 10) * s + 4)); } });
  // 2 palm frond: midrib along x, leaflets swept back
  tile(2, () => { for (let k = 0; k < 64; k++) { const u = k / 64, x = 6 + u * 244, l = 112 * Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.86)) ** 0.7 + 8; for (const s of [-1, 1]) leaf(x, 128, l * (0.9 + R() * 0.15), 4.6, s * (1.05 - u * 0.5 + R() * 0.08), col(84 + R() * 14, 52 + R() * 12, 17 + R() * 12), false); } g.strokeStyle = '#7d8a3c'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 128); g.lineTo(250, 128); g.stroke(); });
  // 3 banana leaf, torn by the wind
  tile(3, () => { leaf(4, 128, 250, 112, 0, col(84, 48, 27)); g.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 13; k++) { const x = 40 + R() * 190, s = R() < 0.5 ? -1 : 1; g.beginPath(); g.moveTo(x, 128 + s * 12); g.lineTo(x + 26, 128 + s * 120); g.lineTo(x + 36, 128 + s * 120); g.fill(); } g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#a9b65e'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 128); g.lineTo(246, 128); g.stroke(); g.globalAlpha = 0.25; g.lineWidth = 1; for (let k = 0; k < 40; k++) { const x = 8 + k * 6; g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 14, 20); g.moveTo(x, 128); g.lineTo(x + 14, 236); g.stroke(); } });
  // 4 grass tuft, 5 fern, 6 blossom spray, 7 bamboo leaves
  tile(4, () => { for (let k = 0; k < 60; k++) { const x = 128 + (R() - 0.5) * 120, h = 120 + R() * 126, b = (x - 128) * 0.9 + (R() - 0.5) * 70, w = 3 + R() * 3.5; g.beginPath(); g.moveTo(x - w, 256); g.quadraticCurveTo(x + b * 0.2, 256 - h * 0.6, x + b, 256 - h); g.quadraticCurveTo(x + b * 0.2 + w, 256 - h * 0.55, x + w, 256); const gr = g.createLinearGradient(0, 256, 0, 256 - h); gr.addColorStop(0, col(84, 52, 10)); gr.addColorStop(0.5, col(80 + R() * 14, 56, 24 + R() * 8)); gr.addColorStop(1, col(66 + R() * 14, 52, 40 + R() * 12)); g.fillStyle = gr; g.fill(); } });
  tile(5, () => { for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.33, L = 185 + R() * 50; for (let q = 0; q < 26; q++) { const u = q / 26, x = 128 + Math.cos(a) * L * u, y = 250 + Math.sin(a) * L * u + u * u * 46 * Math.abs(k - 4) * 0.5, l = 34 * (1 - u) + 4; for (const s of [-1, 1]) leaf(x, y, l, 4.2, a + s * 1.15, col(94 + R() * 10, 56, 17 + R() * 12 + u * 7), false); } } });
  tile(6, () => { for (let k = 0; k < 150; k++) { const a = R() * TAU, q = Math.sqrt(R()) * 104, red = R() < 0.72; leaf(128 + Math.cos(a) * q, 128 + Math.sin(a) * q, 22 + R() * 14, red ? 9 : 5, R() * TAU, red ? col(10 + R() * 16, 78, 38 + R() * 12) : col(86, 40, 22 + R() * 8), false); } });
  tile(7, () => { g.strokeStyle = '#6f7d35'; g.lineWidth = 2; for (let k = 0; k < 110; k++) { const a = R() * TAU, q = Math.sqrt(R()) * 96; leaf(128 + Math.cos(a) * q, 128 + Math.sin(a) * q, 46 + R() * 22, 4.6, a + (R() - 0.5), col(70 + R() * 14, 46, 24 + R() * 14), false); } });
  // spread colour into the empty pixels so edges do not turn dark when the picture is shrunk
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data, mean = Array.from({ length: 8 }, () => [0, 0, 0, 0]);
  for (let p = 0; p < d.length; p += 4) if (d[p + 3] > 200) { const q = p / 4, t = (((q / c.width) | 0) / T | 0) * 4 + ((q % c.width) / T | 0), m = mean[t]; m[0] += d[p]; m[1] += d[p + 1]; m[2] += d[p + 2]; m[3]++; }
  const tex = new Uint8Array(d.length); for (let p = 0; p < d.length; p += 4) { const q = p / 4, t = (((q / c.width) | 0) / T | 0) * 4 + ((q % c.width) / T | 0), m = mean[t], a = d[p + 3] / 255; for (let k = 0; k < 3; k++) tex[p + k] = d[p + k] * a + (m[k] / m[3]) * (1 - a); tex[p + 3] = d[p + 3]; }
  const t = new THREE.DataTexture(tex, c.width, c.height, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// tile i, u 0..1, v 0..1 (v = 1 is the top of the picture)
const UV = (i: number, u: number, v: number): [number, number] => [((i % 4) + 0.01 + u * 0.98) / 4, (((i / 4) | 0) + 0.01 + (1 - v) * 0.98) / 2];

// ---------- geometry helper: everything in one buffer, colour per vertex, sway = how far the wind moves it
class Plant {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; w: number[] = []; i: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, uv: [number, number], shade: number, sway: number) { this.p.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; this.n.push(nx / l, ny / l, nz / l); this.u.push(uv[0], uv[1]); this.c.push(shade, shade, shade); this.w.push(sway); return this.p.length / 3 - 1; }
  /** bark: the atlas has none, so trunk vertices carry uv = -1 and the shader paints bark */
  tube(pts: [number, number, number, number][], seg = 6) { let prev = -1; for (let k = 0; k < pts.length; k++) { const [x, y, z, r] = pts[k], s = this.p.length / 3; for (let a = 0; a <= seg; a++) { const t = (a / seg) * TAU; this.v(x + Math.cos(t) * r, y, z + Math.sin(t) * r, Math.cos(t), 0.05, Math.sin(t), [-1, y], 1, Math.min(0.5, y * 0.012)); } if (prev >= 0) for (let a = 0; a < seg; a++) this.i.push(prev + a, s + a, prev + a + 1, prev + a + 1, s + a, s + a + 1); prev = s; } }
  /** a flat spray of leaves at P, facing N-ish, lit as part of the crown round C */
  card(P: THREE.Vector3, size: number, tile: number, C: THREE.Vector3, R: () => number, shade: number, flat = 0.5) {
    const a = new THREE.Vector3(R() - 0.5, (R() - 0.5) * flat, R() - 0.5).normalize(), b = new THREE.Vector3(R() - 0.5, R() * 0.9 + 0.15, R() - 0.5).cross(a).normalize(), N = P.clone().sub(C); N.y += size * 0.5; N.normalize(); const ids: number[] = [];
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = P.clone().addScaledVector(a, s * size * 0.5).addScaledVector(b, t * size * 0.5), m = N.clone().multiplyScalar(1.1).add(q.clone().sub(P).normalize().multiplyScalar(0.55)); ids.push(this.v(q.x, q.y, q.z, m.x, m.y + 0.25, m.z, UV(tile, s * 0.5 + 0.5, t * 0.5 + 0.5), shade, 0.35 + q.y * 0.02)); } this.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
  }
  /** a long leaf that arches from P outwards */
  frond(P: THREE.Vector3, yaw: number, len: number, width: number, tile: number, lift: number, droop: number, seg = 5, fold = 0.35) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw); let prev: number[] | null = null, x = 0, y = 0, a = lift;
    for (let k = 0; k <= seg; k++) { const u = k / seg, cx = P.x + cy * x, cz = P.z + sy * x, ny = Math.cos(a), nr = -Math.sin(a), w = width * 0.5, d = fold * w; const row: number[] = []; for (const s of [-1, 0, 1]) row.push(this.v(cx - sy * w * s, P.y + y - (s ? d : 0), cz + cy * w * s, cy * nr - sy * s * 0.35, ny, sy * nr + cy * s * 0.35, UV(tile, u, s * 0.5 + 0.5), 0.75 + 0.35 * u, 0.3 + u * 1.2)); if (prev) for (let q = 0; q < 2; q++) this.i.push(prev[q], prev[q + 1], row[q], row[q], prev[q + 1], row[q + 1]); prev = row; x += (Math.cos(a) * len) / seg; y += (Math.sin(a) * len) / seg; a -= droop / seg; }
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.w, 1)); g.setIndex(this.i); g.computeBoundingBox(); return g; }
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const KINDS = ['palm', 'giant', 'round', 'layered', 'bamboo', 'areca', 'flame', 'banana'] as const;
type Kind = (typeof KINDS)[number];
function make(kind: Kind): THREE.BufferGeometry {
  const P = new Plant(), R = rng(KINDS.indexOf(kind) * 97 + 5);
  const crown = (c: THREE.Vector3, rx: number, ry: number, n: number, size: number, tile: number) => { for (let k = 0; k < n; k++) { const t = R() * TAU, y = R() * 2 - 0.85, q = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y))) * (0.62 + 0.38 * Math.sqrt(R())), at = V(c.x + Math.cos(t) * q * rx, c.y + y * ry, c.z + Math.sin(t) * q * rx); P.card(at, size * (0.75 + R() * 0.5), tile, V(c.x, c.y - ry * 0.35, c.z), R, 0.62 + 0.5 * clamp(y * 0.5 + 0.5)); } };
  if (kind === 'palm') { const H = 11, pts: [number, number, number, number][] = []; for (let k = 0; k <= 8; k++) { const u = k / 8; pts.push([1.7 * u * u, H * u, 0.3 * Math.sin(u * 2), lerp(0.24, 0.12, u) + (k ? 0 : 0.1)]); } P.tube(pts, 7); const top = V(1.7, H, 0.3 * Math.sin(2)); for (let k = 0; k < 19; k++) { const u = k / 19; P.frond(top, k * 2.4, 4 + R() * 0.9, 1.7, 2, lerp(1.25, -0.35, u), lerp(1.7, 1.2, u) + R() * 0.2, 6, 0.55); } for (let k = 0; k < 6; k++) P.card(V(top.x + Math.cos(k) * 0.28, H - 0.35, top.z + Math.sin(k) * 0.28), 0.5, 1, top, R, 0.5); }
  if (kind === 'giant') { P.tube([[0, 0, 0, 0.75], [0, 0.9, 0, 0.45], [0.1, 6, 0, 0.36], [0.3, 11, 0.1, 0.26], [0.2, 15, 0, 0.1]], 8); for (const [x, y, z, rx, ry, n] of [[0.3, 15.5, 0, 3.6, 2.6, 46], [2.6, 12.6, 1, 2.5, 1.7, 26], [-2.4, 13.1, -1, 2.6, 1.7, 26], [0.2, 11.6, -2.5, 2.3, 1.5, 20], [-0.5, 11.9, 2.6, 2.2, 1.5, 20]]) { if (y < 15) P.tube([[0.2, y - 2.6, 0, 0.14], [x * 0.7, y - 0.4, z * 0.7, 0.06]], 4); crown(V(x, y, z), rx, ry, n, 2.5, 0); } }
  if (kind === 'round') { P.tube([[0, 0, 0, 0.42], [0.1, 1.6, 0, 0.3], [0.2, 3.6, 0.1, 0.2]], 7); for (const [x, y, z, rx, ry, n] of [[0, 5.6, 0, 3, 2.4, 52], [1.9, 4.5, 0.8, 2, 1.5, 22], [-1.8, 4.7, -0.6, 2.1, 1.5, 24], [0.3, 4.4, -1.8, 1.8, 1.3, 18]]) crown(V(x, y, z), rx, ry, n, 2.1, 0); }
  if (kind === 'layered') { P.tube([[0, 0, 0, 0.34], [-0.1, 3, 0, 0.24], [0.1, 7.5, 0, 0.13], [0, 10.5, 0, 0.05]], 6); for (const [y, r] of [[3.9, 3.1], [5.7, 3], [7.4, 2.5], [9, 1.9], [10.4, 1.1]]) for (let k = 0; k < 15; k++) { const a = R() * TAU, q = Math.sqrt(R()) * r; P.card(V(Math.cos(a) * q, y - q * 0.12 + R() * 0.3, Math.sin(a) * q), 1.9, 1, V(0, y - 1.4, 0), R, 0.66 + y * 0.03, 0.12); } }
  if (kind === 'bamboo') { for (let k = 0; k < 15; k++) { const a = R() * TAU, r0 = R() * 0.7, H = 7 + R() * 4, L = 1.4 + R() * 2.6, pts: [number, number, number, number][] = []; for (let q = 0; q <= 5; q++) { const u = q / 5; pts.push([Math.cos(a) * (r0 + L * u * u), H * (u - 0.13 * u * u * u), Math.sin(a) * (r0 + L * u * u), lerp(0.055, 0.015, u)]); } P.tube(pts, 4); for (let q = 0; q < 8; q++) { const u = 0.38 + (q / 8) * 0.62; P.card(V(Math.cos(a) * (r0 + L * u * u) + (R() - 0.5), H * (u - 0.13 * u * u * u) + (R() - 0.5) * 0.6, Math.sin(a) * (r0 + L * u * u) + (R() - 0.5)), 1.55, 7, V(0, H * 0.4, 0), R, 0.6 + u * 0.45); } } }
  if (kind === 'areca') { P.tube([[0, 0, 0, 0.11], [0.08, 5, 0, 0.085], [0.12, 9.4, 0, 0.07], [0.12, 10.2, 0, 0.1]], 6); const top = V(0.12, 10.2, 0); for (let k = 0; k < 9; k++) P.frond(top, k * 2.4, 2.1 + R() * 0.4, 1.05, 2, lerp(1.3, 0.1, k / 9), 1.5, 5, 0.5); }
  if (kind === 'flame') { P.tube([[0, 0, 0, 0.36], [0.3, 2, 0, 0.26], [0.9, 4, 0.2, 0.14]], 7); P.tube([[0.2, 1.8, 0, 0.18], [-1.4, 4.2, -0.4, 0.08]], 5); crown(V(0.2, 5.3, 0), 3.8, 1.3, 58, 2, 6); crown(V(0.1, 4.9, 0), 3.3, 1, 24, 1.9, 1); }
  if (kind === 'banana') { for (const [x, z, s] of [[0, 0, 1], [0.9, 0.5, 0.78], [-0.6, 0.8, 0.66]]) { P.tube([[x, 0, z, 0.15 * s], [x, 2.1 * s, z, 0.1 * s]], 6); for (let k = 0; k < 8; k++) P.frond(V(x, 2 * s, z), k * 2.4 + x, 2.5 * s, 0.78 * s, 3, lerp(1.35, 0.35, k / 8), 1.55, 5, 0.25); } }
  return P.build();
}
function bush(tile: number, n: number, size: number, h: number) { const P = new Plant(), R = rng(tile * 31 + n); for (let k = 0; k < n; k++) { const a = R() * TAU, q = Math.sqrt(R()) * size * 0.75, y = h * (0.25 + 0.6 * R()); P.card(V(Math.cos(a) * q, y, Math.sin(a) * q), size * (0.7 + R() * 0.4), tile, V(0, -0.2, 0), R, 0.5 + y / h * 0.55); } return P.build(); }
function tuft(tile: number, w: number, h: number, cards: number) { const P = new Plant(); for (let k = 0; k < cards; k++) { const a = (k / cards) * Math.PI + 0.3, c = Math.cos(a) * w * 0.5, s = Math.sin(a) * w * 0.5, L = -Math.sin(a) * h * 0.18, M = Math.cos(a) * h * 0.18; const q = [P.v(-c, -0.06, -s, 0, 1, 0, UV(tile, 0, 0), 0.5, 0), P.v(c, -0.06, s, 0, 1, 0, UV(tile, 1, 0), 0.5, 0), P.v(c + L, h, s + M, L, 1, M, UV(tile, 1, 1), 1.05, 1), P.v(-c + L, h, -s + M, L, 1, M, UV(tile, 0, 1), 1.05, 1)]; P.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); } return P.build(); }

// ---------- material
const WIND = { value: new THREE.Vector4(0, 1, 0, 0) }; // time, strength
function leafMaterial(tex: THREE.Texture, wet: number, o: { fadeIn?: number; fadeOut?: [number, number]; key: string }) {
  const bumps = !mode.lite && flora.leaves === tex ? flora.bumps : null, m = lit({ map: tex, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: lerp(0.9, 0.62, wet), envMapIntensity: 0.55 });
  const U = { uWind: WIND, uSunV: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color(0, 0, 0) }, tBump: { value: bumps } }; m.userData.U = U;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    const sway = `{ vec4 o = vec4(0., 0., 0., 1.);
      #ifdef USE_INSTANCING
       o = instanceMatrix[3];
      #endif
      float t = uWind.x, k = sway * uWind.y; transformed.xz += vec2(sin(t * 1.1 + o.x * .13 + position.y * .2), cos(t * .9 + o.z * .11)) * k * .09 + vec2(sin(t * 3.7 + position.x * 1.7 + o.z), cos(t * 4.1 + position.z * 1.9 + o.x)) * k * .028;
      ${o.fadeOut ? `float q = distance(o.xz, cameraPosition.xz); transformed *= 1. - smoothstep(${o.fadeOut[0].toFixed(1)}, ${o.fadeOut[1].toFixed(1)}, q);` : ''} }`;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; uniform vec4 uWind; varying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + sway).replace('#include <project_vertex>', `#include <project_vertex>\n { vec4 q = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n q = instanceMatrix * q;\n#endif\n vWp = (modelMatrix * q).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform vec3 uSunV, uSunC; uniform sampler2D tBump; float gBark;')
      .replace('#include <map_fragment>', `gBark = step(vMapUv.x, -.5); vec4 tx = texture2D(map, vMapUv); if (gBark > .5) { vec3 q = vWp * vec3(9., 2.2, 9.); float b = fract(sin(dot(floor(q), vec3(12.99, 78.2, 37.7))) * 43758.5); b = mix(.5, b, .45) + .18 * sin(vWp.y * 1.3 + vWp.x * 3.); tx = vec4(mix(vec3(.050,.042,.032), vec3(.165,.142,.112), clamp(b, 0., 1.)), 1.); } tx.a *= 1. + .35 * smoothstep(20., 70., length(vWp - cameraPosition)); diffuseColor *= tx;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);' + (bumps ? ` if (gBark < .5) { vec3 b = texture2D(tBump, vMapUv).xyz; vec2 k = b.xy * 2. - 1.; vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition); vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv); float det = ux.x * uy.y - ux.y * uy.x; vec3 Ta = normalize((dx * uy.y - dy * ux.y) * sign(det) + 1e-6), Bi = normalize((dy * ux.x - dx * uy.x) * sign(det) + 1e-6); normal = normalize(normal - (Ta * k.x - Bi * k.y) * .75); diffuseColor.rgb *= mix(.72, 1.08, b.z); }` : '') + ' nonPerturbedNormal = normal;')   // both faces of a leaf take the light of the crown
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
       { vec3 V = normalize(vWp - cameraPosition); float thru = ${mode.lite ? '.55 *' : ''} pow(max(dot(V, uSunV), 0.), 4.) * (1. - gBark); float sh = ${mode.lite ? '.45' : '1.'};
       #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && ${mode.lite ? 0 : 1} == 1
         sh = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
       #endif
       reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.15, 1.25, .55) * uSunC * thru * sh * .5; }`);
  };
  m.customProgramCacheKey = () => 'leaf' + o.key + mode.lite + !!bumps; return m;
}

interface Item { kind: number; x: number; y: number; z: number; r: number; s: number; tint: number }

export class Plants {
  group = new THREE.Group(); private trees = new Map<number, Item[]>(); private small = new Map<number, Item[]>();
  private near: THREE.InstancedMesh[] = []; private tufts: THREE.InstancedMesh[] = []; private at = new THREE.Vector3(1e9, 0, 0); private M = new THREE.Matrix4(); private C = new THREE.Color(); private mats: THREE.MeshStandardMaterial[] = [];
  readonly count: { trees: number; small: number } = { trees: 0, small: 0 };
  private CELL = 40; private key = (x: number, z: number) => (Math.floor(x / this.CELL) + 2048) * 4096 + Math.floor(z / this.CELL) + 2048;

  constructor(r: THREE.WebGLRenderer, hf: Heightfield, heightAt: (x: number, z: number) => number, blocked: (x: number, z: number, r: number) => boolean, readonly q: { trees: number; grass: number; lod: number; grassDist: number; lush?: boolean }) {
    const t = hf.track, d = t.def, R = rng(d.seed * 7 + 1), wet = d.mood.wet, tex = flora.leaves ?? leafAtlas(), fancy = !mode.lite && flora.trees.size > 0;
    const slope = (x: number, z: number, y: number) => Math.hypot(heightAt(x + 1.5, z) - y, heightAt(x, z + 1.5) - y) / 1.5;
    const put = (m: Map<number, Item[]>, it: Item) => { const k = this.key(it.x, it.z), l = m.get(k); l ? l.push(it) : m.set(k, [it]); };
    // trees: candidates along the road, denser close by, kept where woods want to grow
    const tries = Math.round(t.length * 4.2 * q.trees);
    for (let k = 0; k < tries; k++) {
      const s = R() * t.length, side = R() < 0.5 ? -1 : 1, i = Math.round(s / DS), half = t.half[i], off = half + 5.5 + Math.pow(R(), 1.8) * 190, p = t.place(s, side * off), x = p.x + (R() - 0.5) * 8, z = p.z + (R() - 0.5) * 8, nr = hf.near(x, z, 60);
      if (nr && nr.dist < t.half[Math.round(nr.s / DS)] + 5) continue;
      const y = heightAt(x, z); if (y < 1.5 || (hf.lake && Math.hypot(x - hf.lake.x, z - hf.lake.z) < hf.lake.r * 1.2 && y < hf.lake.y + 1)) continue;
      const sl = slope(x, z, y); if (sl > 1.05 || blocked(x, z, 5)) continue;
      const alt = y / hf.topY, w = woodsAt(hf, x, y, z), coast = d.palms * smoothstep(0.24, 0.03, alt), open = 0.1; if (R() > Math.max(w, coast * 0.5, open * (alt < 0.3 ? 1.2 : 0.7))) continue;
      const u = R(); let kind: Kind;
      if (R() < coast) kind = u < 0.62 ? 'palm' : u < 0.78 ? 'areca' : u < 0.9 ? 'round' : 'banana';
      else if (w > 0.55) kind = u < 0.42 ? 'giant' : u < 0.66 ? 'layered' : u < 0.84 ? 'round' : u < 0.95 ? 'bamboo' : 'areca';
      else kind = u < 0.55 ? 'round' : u < 0.8 ? 'layered' : u < 0.9 && alt < 0.5 ? 'bamboo' : u < 0.955 ? 'flame' : 'round';
      if (kind === 'giant' && nr && nr.dist < half + 8) kind = 'layered';
      const top = smoothstep(0.6, 1, alt); put(this.trees, { kind: KINDS.indexOf(kind), x, y: y - 0.25 - sl * 0.3, z, r: R() * TAU, s: (0.72 + R() * 0.6) * lerp(1, 0.68, top * d.grass), tint: R() }); this.count.trees++;
    }
    // undergrowth and grass: only where a driver can see it
    const n = Math.round(t.length * 22 * q.grass);
    for (let k = 0; k < n; k++) {
      const s = R() * t.length, side = R() < 0.5 ? -1 : 1, i = Math.round(s / DS), e = Math.pow(R(), 1.7), off = t.half[i] + 1.15 + e * 20; if (t.bridge[i] > 0.2) continue;
      const p = t.place(s, side * off), nr = hf.near(p.x, p.z, 40); if (!nr || nr.dist < t.half[Math.round(nr.s / DS)] + 0.9) continue;
      const y = heightAt(p.x, p.z), sl = slope(p.x, p.z, y); if (sl > 1.5 || y < 1 || blocked(p.x, p.z, 1)) continue; const over = nr.dist - t.half[Math.round(nr.s / DS)];
      const patch = fbm(p.x / 7, p.z / 7, 2, d.seed) * 0.5 + 0.5; if (R() > lerp(0.35, 1.15, patch) * smoothstep(0.6, 2.4, over + patch * 1.3)) continue;
      const w = woodsAt(hf, p.x, y, p.z), u = R(), kind = u < lerp(0.9, 0.5, w) ? 0 : u < lerp(0.95, 0.84, w) ? 1 : over > 3.2 ? 2 : 0;
      put(this.small, { kind, x: p.x, y: y - 0.04, z: p.z, r: R() * TAU, s: (0.65 + R() * 0.7) * (kind === 2 ? 1 : lerp(0.75, 1.25, smoothstep(1, 5, over))), tint: R() }); this.count.small++;
    }
    const mat = leafMaterial(tex, wet, { key: 'near' }), gm = leafMaterial(tex, wet, { key: 'small' + q.grassDist, fadeOut: [q.grassDist * 0.62, q.grassDist * 0.98] }); this.mats.push(mat, gm);
    const geos = KINDS.map((k) => (fancy ? flora.trees.get(k)! : make(k))), light = fancy ? KINDS.map((k) => flora.trees.get(k + '_lo')!) : [];
    [...(q.lush || !fancy ? geos : light), ...(q.lush ? light : [])].forEach((g) => { const m = new THREE.InstancedMesh(g, mat, 110); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(110 * 3).fill(1), 3); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; this.near.push(m); this.group.add(m); });
    const sg = [tuft(4, 1.15, 0.72, 3), tuft(5, 1.5, 0.95, 3), bush(0, 15, 1.5, 1.35)], cap = [Math.round(9000 * q.grass) + 200, 2200, 1200];
    sg.forEach((g, k) => { const m = new THREE.InstancedMesh(g, gm, cap[k]); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap[k] * 3).fill(1), 3); m.receiveShadow = true; m.castShadow = k === 2; m.frustumCulled = false; m.count = 0; this.tufts.push(m); this.group.add(m); });
    this.far(r, geos, tex, wet);
  }

  /** Distant trees: crossed pictures of the real ones, in large groups, hidden where the real ones stand. */
  private far(r: THREE.WebGLRenderer, geos: THREE.BufferGeometry[], tex: THREE.Texture, wet: number) {
    const S = 256, rt = new THREE.WebGLRenderTarget(S * 4, S * 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(), box: { w: number; h: number }[] = [];
    const flat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: tex } }, vertexShader: 'attribute vec3 color; varying vec2 vU; varying vec3 vC, vN; void main(){ vU = uv; vC = color; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D map; varying vec2 vU; varying vec3 vC, vN; void main(){ vec4 t = vU.x < -.5 ? vec4(.14,.12,.10,1.) : texture2D(map, vU); if (t.a < .4) discard; gl_FragColor = vec4(sqrt(t.rgb * vC * (.62 + .5 * max(vN.y, 0.) + .18 * vN.x)), 1.); }' });
    const old = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()).clone(), ca = r.getClearAlpha(), au = r.autoClear; r.setRenderTarget(rt); r.setClearColor('#26310f', 0); r.clear(); r.autoClear = false;
    geos.forEach((g, k) => { const b = g.boundingBox!, w = Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z), h = b.max.y; box.push({ w, h }); const m = new THREE.Mesh(g, flat); sc.add(m); Object.assign(cam, { left: -w, right: w, top: h, bottom: -0.3, near: -50, far: 50 }); cam.updateProjectionMatrix(); cam.position.set(0, 0, 0); cam.lookAt(0, 0, -1); rt.viewport.set((k % 4) * S, ((k / 4) | 0) * S, S, S); rt.scissor.copy(rt.viewport); rt.scissorTest = true; r.setRenderTarget(rt); r.clearDepth(); r.render(sc, cam); sc.remove(m); });
    rt.scissorTest = false; rt.viewport.set(0, 0, S * 4, S * 2); r.setRenderTarget(old); r.setClearColor(cc, ca); r.autoClear = au; flat.dispose();
    // mipmaps are made when the target is resolved; draw nothing once more to be sure
    { const keep = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(9.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' }), a = r.autoClear; r.autoClear = false; blit(r, keep, rt); r.autoClear = a; keep.dispose(); }
    const base = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
    const m = lit({ roughness: lerp(0.9, 0.6, wet), side: THREE.DoubleSide, alphaTest: 0.34, map: rt.texture }); this.mats.push(m);
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uLod: { value: this.q.lod } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tile; uniform float uLod; varying vec2 vT; varying float vY;').replace('#include <begin_vertex>', `vec2 f = normalize(cameraPosition.xz - instanceMatrix[3].xz); vec3 transformed = vec3(f.y * position.x, position.y, -f.x * position.x); vT = (vec2(tile.x, tile.y) + vec2((tile.z > .5 ? 1. - uv.x : uv.x) * .98 + .01, uv.y * .985 + .008)) / vec2(4., 2.); vY = uv.y; if (distance(instanceMatrix[3].xz, cameraPosition.xz) < uLod) transformed *= 0.;`).replace('#include <beginnormal_vertex>', 'vec2 f0 = normalize(cameraPosition.xz - instanceMatrix[3].xz); vec3 objectNormal = normalize(vec3(f0.y * position.x * .9 + f0.x * .55, .55 + uv.y * .5, -f0.x * position.x * .9 + f0.y * .55));');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vT; varying float vY;').replace('#include <map_fragment>', 'vec4 tx = texture2D(map, vT); tx.a *= 1. + max(0., log2(max(length(dFdx(vT)), length(dFdy(vT))) * 1024.)) * .2; diffuseColor *= vec4(tx.rgb * tx.rgb * mix(.55, 1.12, vY), tx.a);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'); };
    m.customProgramCacheKey = () => 'fartree' + mode.lite;
    const groups = new Map<number, Item[]>(); for (const l of this.trees.values()) for (const it of l) { const k = (Math.floor(it.x / 260) + 64) * 256 + Math.floor(it.z / 260) + 64, g = groups.get(k); g ? g.push(it) : groups.set(k, [it]); }
    for (const l of groups.values()) { const g = base.clone(), tile = new Float32Array(l.length * 4), mesh = new THREE.InstancedMesh(g, m, l.length); l.forEach((it, k) => { const b = box[it.kind]; tile.set([it.kind % 4, (it.kind / 4) | 0, it.r > 3 ? 1 : 0, 0], k * 4); this.M.identity().scale(V(b.w * it.s, b.h * it.s, b.w * it.s)).setPosition(it.x, it.y, it.z); mesh.setMatrixAt(k, this.M); mesh.setColorAt(k, this.tint(it)); }); g.setAttribute('tile', new THREE.InstancedBufferAttribute(tile, 4)); mesh.computeBoundingSphere(); mesh.receiveShadow = true; this.group.add(mesh); }
  }
  private tint(it: Item) { const v = 0.78 + it.tint * 0.5; return this.C.setRGB(v * (0.92 + ((it.tint * 7) % 1) * 0.28), v, v * 0.86); }

  setSun(dir: THREE.Vector3, c: THREE.Color, power: number) { for (const m of this.mats) if (m.userData.U) { m.userData.U.uSunV.value.copy(dir); m.userData.U.uSunC.value.copy(c).multiplyScalar(power); } }

  update(cam: THREE.Vector3, time: number, wind: number) {
    WIND.value.x = time; WIND.value.y = wind;
    if (this.at.distanceToSquared(cam) < 25) return; this.at.copy(cam);
    const fill = (src: Map<number, Item[]>, out: THREE.InstancedMesh[], R: number) => {
      const n = out.map(() => 0), c = Math.ceil(R / this.CELL), i0 = Math.floor(cam.x / this.CELL), j0 = Math.floor(cam.z / this.CELL);
      for (let ring = 0; ring <= c; ring++) for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue; const l = src.get((i0 + i + 2048) * 4096 + j0 + j + 2048); if (!l) continue;
        for (const it of l) { const d2 = (it.x - cam.x) ** 2 + (it.z - cam.z) ** 2; if (d2 > R * R) continue; const q = it.kind + (out.length > 8 && d2 > R * R * 0.16 ? 8 : 0), m = out[q]; if (n[q] >= m.instanceMatrix.count) continue; this.M.makeRotationY(it.r).scale(V(it.s, it.s, it.s)).setPosition(it.x, it.y, it.z); m.setMatrixAt(n[q], this.M); m.setColorAt(n[q]++, this.tint(it)); } }
      out.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    };
    fill(this.trees, this.near, this.q.lod + 3); fill(this.small, this.tufts, this.q.grassDist);
  }
}
