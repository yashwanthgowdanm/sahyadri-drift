"""Distance functions and solid modelling in numpy; exact cuts by manifold3d. Coordinates are the game's: x left, y up, z forward."""
import numpy as np, manifold3d as m3; from skimage.measure import marching_cubes; from shapely.geometry import Polygon, LineString, box as sbox; from shapely.geometry.polygon import orient; from shapely.ops import unary_union
F = np.float32
clamp = lambda x, a=0., b=1.: np.clip(x, a, b); mixf = lambda a, b, t: a + (b - a) * t
def smin(a, b, k): h = clamp(.5 + .5 * (b - a) / k); return mixf(b, a, h) - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def rbox(x, y, z, a, b, c, r): X, Y, Z = np.abs(x) - a + r, np.abs(y) - b + r, np.abs(z) - c + r; return np.sqrt(np.maximum(X, 0) ** 2 + np.maximum(Y, 0) ** 2 + np.maximum(Z, 0) ** 2) + np.minimum(np.maximum(np.maximum(X, Y), Z), 0) - r
def caps(x, y, z, A, B, ra, rb): X, Y, Z = (B[i] - A[i] for i in range(3)); p, q, s = x - A[0], y - A[1], z - A[2]; h = clamp((p * X + q * Y + s * Z) / (X * X + Y * Y + Z * Z)); return np.sqrt((p - X * h) ** 2 + (q - Y * h) ** 2 + (s - Z * h) ** 2) - mixf(ra, rb, h)
def ell(x, y, z, a, b, c): k = np.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2); g = np.sqrt((x / a / a) ** 2 + (y / b / b) ** 2 + (z / c / c) ** 2); return k * (k - 1) / np.maximum(g, 1e-6)
def curve(P):
    P = np.array(P, float); X, Y = P.T; n = len(X)
    def f(z):
        z = np.clip(z, X[0], X[-1]); i = np.clip(np.searchsorted(X, z, side='right') - 1, 0, n - 2); a, d = np.maximum(i - 1, 0), np.minimum(i + 2, n - 1); w = X[i + 1] - X[i]; t = (z - X[i]) / w; m0 = (Y[i + 1] - Y[a]) / (X[i + 1] - X[a]) * w; m1 = (Y[d] - Y[i]) / (X[d] - X[i]) * w; u, v = t * t, t * t * t; return (2 * v - 3 * u + 1) * Y[i] + (v - 2 * u + t) * m0 + (3 * u - 2 * v) * Y[i + 1] + (v - u) * m1
    return f
def grad(f, V, e=.003): x, y, z = V.T; g = np.stack([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], 1); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
def solidify(f, lo, hi, cell, snap=3, raw=False):
    for k in range(6):
        try: return solidify_(f, np.array(lo, float) - cell * .29 * k, hi, cell * (1 + .013 * k), snap, raw)
        except m3.ManifoldError: pass
    raise ValueError('no clean solid')
def solidify_(f, lo, hi, cell, snap, raw):
    """Closed mesh of f < 0 with true normals, as a manifold carrying [pos, normal]."""
    lo = np.array(lo, float); n = np.ceil((np.array(hi) - lo) / cell).astype(int) + 1; xs, ys, zs = (lo[i] + np.arange(n[i]) * cell for i in range(3)); V = np.empty(n, F)
    for k in range(0, n[2], 24): x, y, z = np.meshgrid(xs, ys, zs[k:k + 24], indexing='ij'); V[:, :, k:k + 24] = f(x, y, z)
    for ax in range(3): s = [slice(None)] * 3; s[ax] = 0; V[tuple(s)] = np.maximum(V[tuple(s)], cell); s[ax] = -1; V[tuple(s)] = np.maximum(V[tuple(s)], cell)
    v, t, _, _ = marching_cubes(V, 0); v = v * cell + lo
    for _ in range(snap): g = grad(f, v); v = v - g * np.clip(f(*v.T), -cell * .6, cell * .6)[:, None]
    g = grad(f, v); a, b, c = (v[t[:, i]] for i in range(3)); fn = np.cross(b - a, c - a); t = t[:, ::-1] if (np.einsum('ij,ij->i', fn, g[t[:, 0]]) < 0).mean() > .5 else t
    if raw: return v.astype(F), g.astype(F), t.astype(np.uint32)
    return m3.Manifold(m3.Mesh(vert_properties=np.concatenate([v, g], 1).astype(F), tri_verts=t.astype(np.uint32)))
def prism(poly, lo, hi, axis):
    """Extrude a shapely polygon along x (poly in z,y), y (poly in x,z) or z (poly in x,y)."""
    geoms = poly.geoms if hasattr(poly, 'geoms') else [poly]; P = []
    for g in geoms:
        if g.is_empty: continue
        g = orient(g)
        P.append(np.array(g.exterior.coords)[:-1]); P += [np.array(i.coords)[:-1] for i in g.interiors]
    m = m3.Manifold.extrude(m3.CrossSection(P), hi - lo); M = {'x': [[0, 0, 1, lo], [0, 1, 0, 0], [1, 0, 0, 0]], 'y': [[1, 0, 0, 0], [0, 0, 1, lo], [0, 1, 0, 0]], 'z': [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, lo]]}[axis]; return sharp(m.transform(np.array(M, F)))
def sharp(m, ang=38): return m.calculate_normals(ang)
def cube(a, b): a, b = np.minimum(a, b), np.maximum(a, b); return sharp(m3.Manifold.cube(tuple(b - a)).translate(tuple(a)))
def cyl(r, h, axis='x', at=(0, 0, 0), seg=72, r2=None): m = m3.Manifold.cylinder(h, r, r2 if r2 is not None else r, seg, True); m = m.rotate({'x': (0, 90, 0), 'y': (90, 0, 0), 'z': (0, 0, 0)}[axis]); return sharp(m.translate(tuple(at)))
def rounded(poly, r): return poly.buffer(-r, quad_segs=6).buffer(r, quad_segs=6)
def lathe(profile, seg=72): return sharp(m3.Manifold.revolve(m3.CrossSection([np.array(profile, float)]), seg))   # profile (radius, height), axis z
def arrays(m):
    """Triangles out: positions, normals (always facing with the surface), indices."""
    g = m.to_mesh(); P = np.array(g.vert_properties); T = np.array(g.tri_verts).astype(np.int64); v = P[:, :3]; n = P[:, 3:6].copy() if P.shape[1] >= 6 else np.zeros_like(v); a, b, c = (v[T[:, i]] for i in range(3)); fn = np.cross(b - a, c - a); L = np.linalg.norm(fn, axis=1); T, fn = T[L > 1e-12], fn[L > 1e-12]; fn /= np.linalg.norm(fn, axis=1)[:, None]
    # where the stored normal disagrees with the face (subtracted tools), give the corner a vertex of its own
    c = np.einsum('tij,tj->ti', n[T], fn); bad = c < .25; idx = T.copy(); ex = np.argwhere(bad); base = len(v); V = np.concatenate([v, v[T[bad]]]); nn = np.where(np.einsum('ij,ij->i', n[T[bad]], fn[ex[:, 0]])[:, None] < -.25, -n[T[bad]], fn[ex[:, 0]]); N = np.concatenate([n, nn]); idx[bad] = base + np.arange(len(ex)); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); return V.astype(F), N.astype(F), idx.astype(np.uint32)
def sub(a, *b): return a - m3.Manifold.batch_boolean([x for x in b if x is not None and not x.is_empty()], m3.OpType.Add) if b else a
