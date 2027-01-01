// Small maths toolbox shared by the simulation and the renderer. No three.js here.
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent smoothing: how far to move toward a target in dt with time constant tau. */
export const damp = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU;
  return a < 0 ? a + Math.PI : a - Math.PI;
};

/** Deterministic random stream (mulberry32). Same seed, same world. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash2 = (x: number, y: number, s: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Value noise 0..1 */
export function noise2(x: number, y: number, seed = 0) {
  const i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal noise, centred on 0, roughly -1..1 */
export function fbm(x: number, y: number, oct = 4, seed = 0) {
  let s = 0, a = 1, n = 0;
  for (let o = 0; o < oct; o++) {
    s += (noise2(x, y, seed + o * 17) * 2 - 1) * a;
    n += a; a *= 0.5;
    const nx = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2; x = nx;
  }
  return s / n;
}

/** Ridged noise 0..1, sharp crests */
export function ridged(x: number, y: number, oct = 4, seed = 0) {
  let s = 0, a = 1, n = 0;
  for (let o = 0; o < oct; o++) {
    const r = 1 - Math.abs(noise2(x, y, seed + o * 31) * 2 - 1);
    s += r * r * a; n += a; a *= 0.5;
    const nx = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2; x = nx;
  }
  return s / n;
}

/** Monotone cubic interpolation through [x, y] points (no overshoot, so grades never reverse by accident). */
export function monotoneCurve(pts: readonly (readonly [number, number])[]) {
  const n = pts.length, d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  m.push(d[n - 2]);
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

export const formatTime = (t: number) => {
  if (!isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
};
export const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th');
