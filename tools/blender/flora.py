"""Leaves and trees. Leaf sprays are modelled leaf by leaf (folded along the rib, curled, veined) and photographed from above
into an atlas with colour, cut-out, normals and shade. Trees grow by branching rules; their sprays sit on the twigs."""
import sys; from common import *; from PIL import Image; from scipy.ndimage import gaussian_filter, distance_transform_edt; from scipy.spatial import cKDTree
from pack import Pack; T = 512
class Leaves:
    def __init__(s): s.V, s.F, s.C, s.n = [], [], [], 0
    def blade(s, at, yaw, L, W, col, pitch=0., roll=0., curl=.5, fold=.35, seg=7, tip=1.3, vein=.25, base=.25, taper=None):
        """One leaf lying along +x, turned by yaw; pitch lifts the tip."""
        u = np.linspace(0, 1, seg + 1); c = np.linspace(-1, 1, 5); U, Q = np.meshgrid(u, c, indexing='ij'); w = W * (np.sin(np.pi * np.clip(U, 0, 1) ** (.62 if taper is None else taper)) ** tip * (1 - base) + base * (1 - U) * (U > 0) + .015); X = L * (U - .10 * curl * U ** 2); Y = Q * w; Z = fold * np.abs(Y) + L * (np.sin(pitch) * U - curl * .32 * U ** 2) + roll * Y; ca, sa = np.cos(yaw), np.sin(yaw); P = np.stack([at[0] + ca * X - sa * Y, at[1] + sa * X + ca * Y, at[2] + Z], -1).reshape(-1, 3)
        v = 1 + vein * (np.abs(Q) < .1) * 1.6 + vein * .35 * np.sin(U * seg * 6.28 * .5 + np.abs(Q) * 3) - .16 * np.abs(Q) + .10 * U; s.V.append(P); s.C.append((np.asarray(col)[None] * v.reshape(-1, 1))); s.F.append(grid_faces(seg + 1, 5) + s.n); s.n += len(P)
    def stem(s, a, b, r, col): d = np.array(b, float) - a; n = np.array([-d[1], d[0], 0]); n /= np.linalg.norm(n) + 1e-9; P = np.array([a + n * r, a - n * r, b + n * r * .5, b - n * r * .5, np.array(a) + [0, 0, r], np.array(b) + [0, 0, r * .5]]); s.V.append(P); s.C.append(np.tile(col, (6, 1))); s.F.append(np.array([[0, 4, 5, 2], [4, 1, 3, 5]]) + s.n); s.n += 6
def hsl(h, s, l): import colorsys; return np.array(colorsys.hls_to_rgb(h / 360, l, s), np.float32) ** 2.2
def tile(i):
    R = np.random.default_rng(i * 13 + 4); K = Leaves(); tw = np.array([.045, .030, .016]); pi = np.pi
    def spray(n, L, W, hue, li, sat=.55, arms=9, perarm=14, pinn=.9):
        for k in range(arms):
            a = k * 2.399 + R.random() * .5; q = .18 + .30 * ((k + .5) / arms) ** .5; o = np.array([.5, .5, .15 + .12 * (1 - q)]) + np.array([np.cos(a), np.sin(a), 0]) * .02; e = o + np.array([np.cos(a) * q, np.sin(a) * q, .05]); K.stem(o, e, .005, tw)
            for j in range(perarm): u = (j + 1) / perarm; s = 1 if j % 2 else -1; p = o + (e - o) * u; last = j == perarm - 1; K.blade(p + [0, 0, R.random() * .03], a + (0 if last else s * (pinn - .35 * u) + R.normal() * .16), L * (1 - .35 * u + .2 * R.random()), W * (.8 + .4 * R.random()), hsl(hue + R.normal() * 7, sat + .1 * R.random(), (li + .10 * R.random()) * (1.35 if u > .8 else 1)), R.normal() * .25 + .1, R.normal() * .4, .5 + .5 * R.random())
    if i == 0: spray(0, .135, .029, 98, .20, .50, 17, 15)
    if i == 1: spray(0, .088, .0175, 86, .27, .50, 24, 20)
    if i == 2:
        K.stem(np.array([.0, .5, .1]), np.array([.99, .5, .1]), .009, hsl(72, .4, .34))
        for k in range(58):
            u = k / 58; l = .46 * np.sin(pi * min(1, .16 + u * .86)) ** .7 + .03
            for s in (-1, 1): K.blade((.02 + u * .96, .5, .1), s * (1.12 - u * .55 + R.normal() * .05), l * (.9 + .2 * R.random()), .0085, hsl(88 + R.normal() * 6, .48, .21 + .10 * R.random()), .1 + R.normal() * .12, s * .5, .5, .9, 6, .7)
    if i == 3:
        K.blade((.01, .5, .1), 0, .98, .44, hsl(86, .5, .30), 0, 0, .1, .12, 60, .8, .2, .35)
        V = K.V[0]; V[:, 2] += .012 * np.sin(V[:, 0] * 210 + np.abs(V[:, 1] - .5) * 60)
        r2 = np.random.default_rng(5); F = K.F[0]; c = V[F].mean(1); bad = np.zeros(len(F), bool)
        for _ in range(26): x = .1 + .85 * r2.random(); s = r2.choice([-1, 1]); bad |= (np.abs(c[:, 0] - x - (np.abs(c[:, 1] - .5)) * .25) < .008) & ((c[:, 1] - .5) * s > .05)
        K.F[0] = F[~bad]; K.stem(np.array([0, .5, .13]), np.array([.97, .5, .12]), .012, hsl(68, .4, .5))
    if i == 4:
        for k in range(95):
            x = .5 + R.normal() * .15; h = .45 + .5 * R.random(); b = (x - .5) * .9 + R.normal() * .12; n = 7; u = np.linspace(0, 1, n); w = (.0065 + .006 * R.random()) * (1 - u ** 1.5) + .0008; X = x + b * u ** 1.8; Y = h * u - .0; Z = .1 + R.random() * .2 + 0 * u; P = np.stack([np.stack([X - w, Y, Z - .004], 1), np.stack([X, Y, Z + .003], 1), np.stack([X + w, Y, Z - .004], 1)], 1).reshape(-1, 3); g = np.stack([hsl(84, .5, .08), hsl(82 + R.normal() * 7, .55, .26 + .06 * R.random()), hsl(66 + R.normal() * 9, .50, .42 + .1 * R.random())]); c = np.stack([np.interp(u, [0, .5, 1], g[:, q]) for q in range(3)], -1); K.V.append(P); K.C.append(np.repeat(c, 3, 0)); K.F.append(grid_faces(n, 3) + K.n); K.n += len(P)
    if i == 5:
        for k in range(11):
            a = pi / 2 + (k - 5) * .27; L = .74 + .2 * R.random(); pts = [np.array([.5 + np.cos(a) * L * u, .01 + np.sin(a) * L * u - u * u * .20 * abs(k - 5) * .45, .1 + .02 * k]) for u in np.linspace(0, 1, 30)]; [K.stem(pts[q], pts[q + 1], .003, hsl(70, .4, .3)) for q in range(29)]
            for q in range(1, 30): u = q / 30; d = np.arctan2(*(pts[q] - pts[q - 1])[[1, 0]]); [K.blade(pts[q], d + s * 1.15, .15 * (1 - u) ** .8 + .014, .011, hsl(98 + R.normal() * 6, .52, .20 + .09 * u + .07 * R.random()), .1, 0, .4, .4, 4) for s in (-1, 1)]
    if i == 6:
        spray(0, .08, .016, 90, .22, .45, 12, 12)
        for _ in range(120):
            q = np.sqrt(R.random()) * .40; a = R.random() * 2 * pi; at = np.array([.5 + np.cos(a) * q, .5 + np.sin(a) * q, .27 + R.random() * .06]); h = R.normal() * 5 + 12; [K.blade(at, t * 2 * pi / 5 + a, (.05 + .014 * R.random()), .021, hsl(h, .85, .46 + .08 * R.random()), .45, 0, .9, .15, 5, .7, .1) for t in range(5)]; [K.stem(at, at + np.array([np.cos(t) * .012, np.sin(t) * .012, .03]), .0012, hsl(48, .9, .6)) for t in range(3)]
    if i == 7:
        for k in range(26):
            a = k * 2.399; e = .36 * ((k + .6) / 26) ** .5; o = np.array([.5, .5, .15]); p = o + np.array([np.cos(a), np.sin(a), .1]) * e; K.stem(o, p, .003, hsl(70, .35, .3)); [K.blade(o + (p - o) * (.45 + .14 * j), a + R.normal() * .75, (.17 + .05 * R.random()), .0150, hsl(78 + R.normal() * 7, .46, .27 + .12 * R.random()), R.normal() * .2, 0, .7, .3, 6, .9) for j in range(6)]
    s = fresh(samples=48); mt = material('l', attr='Col', rough=.8); mt.use_backface_culling = False; o = mesh('l', np.concatenate(K.V), np.concatenate(K.F), mt, np.concatenate(K.C)); s.world = bpy.data.worlds.new('w'); s.world.light_settings.distance = .12; s.render.film_transparent = True; ortho(1, T * 2); s.camera.location = (.5, .5, 5); r = passes(f'{TMP}/leaf{i}.exr'); return r, K
def shrink(a): return a.reshape(T, 2, T, 2, -1).mean((1, 3))
def atlas():
    C = np.zeros((T * 2, T * 4, 4), np.float32); N = np.zeros((T * 2, T * 4, 3), np.float32)
    for i in range(8):
        r, _ = tile(i); A = np.clip(r['a'] if r['a'].ndim == 2 else r['a'][..., 0], 0, 1); al = shrink(A[..., None]); ao = r['ao'] if r['ao'].ndim == 2 else r['ao'][..., 0]; nn = r['nor'].copy(); nn *= np.where(nn[..., 2:] < 0, -1, 1); col = shrink(r['col'] * A[..., None]) / np.maximum(al, 1e-4); nor = shrink(nn * A[..., None]) / np.maximum(al, 1e-4); a2 = shrink((ao * A)[..., None]) / np.maximum(al, 1e-4); m = al[..., 0] < .3; ix = distance_transform_edt(m, return_distances=False, return_indices=True); col, nor, a2 = (x[ix[0], ix[1]] for x in (col, nor, a2)); y, x = (i // 4) * T, (i % 4) * T; C[y:y + T, x:x + T, :3] = np.clip(col * (.45 + .55 * a2), 0, 1) ** (1 / 2.2); C[y:y + T, x:x + T, 3] = al[..., 0]; N[y:y + T, x:x + T, 0] = nor[..., 0] * .5 + .5; N[y:y + T, x:x + T, 1] = nor[..., 1] * .5 + .5; N[y:y + T, x:x + T, 2] = a2[..., 0]; print('leaf tile', i, 'cover', round(float(al.mean()), 2), flush=True)
    d = f'{ROOT}/public/flora'; os.makedirs(d, exist_ok=True); Image.fromarray((np.clip(C, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').save(f'{d}/leaves_c.webp', quality=88, method=6, exact=True); Image.fromarray((np.clip(N, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{d}/leaves_n.webp', quality=86, method=6); print([os.path.getsize(f'{d}/leaves_{k}.webp') >> 10 for k in 'cn'], 'kB')

# ---------- trees
KINDS = ['palm', 'giant', 'round', 'layered', 'bamboo', 'areca', 'flame', 'banana']
uvOf = lambda i, u, v: (((i % 4) + .01 + u * .98) / 4, ((i // 4) + .01 + (1 - v) * .98) / 2)
class Tree:
    def __init__(s, seed): s.R = np.random.default_rng(seed); s.p, s.nr, s.uv, s.sw, s.f, s.n, s.leafc, s.tag = [], [], [], [], [], 0, [], []
    def add(s, P, N, U, W, F, tag): P = np.asarray(P, float); s.p.append(P); s.nr.append(np.asarray(N, float)); s.uv.append(np.asarray(U, float)); s.sw.append(np.broadcast_to(np.asarray(W, float), len(P)).copy()); s.f.append(np.asarray(F, np.int64) + s.n); s.tag.append(np.full(len(P), tag)); s.n += len(P)
    def limb(s, pts, rad, seg=7):
        P = np.array(pts, float); rad = np.array(rad, float); n = len(P); D = np.gradient(P, axis=0); D /= np.linalg.norm(D, axis=1)[:, None] + 1e-9; up = np.where(np.abs(D[:, 1:2]) > .9, np.array([[1., 0, 0]]), np.array([[0, 1., 0]])); A = np.cross(D, up); A /= np.linalg.norm(A, axis=1)[:, None] + 1e-9; B = np.cross(D, A); a = np.linspace(0, 2 * np.pi, seg + 1); dirs = A[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None]; V = P[:, None] + dirs * rad[:, None, None]; i, j = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing='ij'); p = (i * (seg + 1) + j).ravel(); F = np.concatenate([np.stack([p, p + seg + 1, p + 1], 1), np.stack([p + 1, p + seg + 1, p + seg + 2], 1)]); V = V.reshape(-1, 3); t = V[F[0]]; F = F if np.cross(t[1] - t[0], t[2] - t[0]) @ dirs.reshape(-1, 3)[F[0, 0]] > 0 else F[:, ::-1]; s.add(V, dirs.reshape(-1, 3), np.stack([np.full(len(V), -1.), V[:, 1]], 1), np.minimum(.5, V[:, 1] * .012), F, 0)
    def spray(s, at, out, size, tile, bow=.22):
        """A bent card, 2 x 2, growing away from its twig and sagging at the rim."""
        R = s.R; o = np.array(out, float) + R.normal(size=3) * .35; o /= np.linalg.norm(o); up = np.array([0, 1., 0]) + R.normal(size=3) * .35; a = np.cross(o, up); a /= np.linalg.norm(a) + 1e-9; n = np.cross(a, o); n = n if n[1] > 0 else -n; c = np.array(at) + o * size * .30; V, U, N = [], [], []; f = 1 if R.random() < .5 else 0
        for y in (-1, 0, 1):
            for x in (-1, 0, 1): r2 = x * x + y * y; V.append(c + a * x * size * .5 + o * y * size * .5 - n * bow * size * .5 * r2 * .6); U.append(uvOf(tile, x * .5 + .5, (y * .5 + .5) if f else (.5 - y * .5))); N.append(n + .5 * (a * x + o * y))
        F = np.concatenate([[[k, k + 1, k + 4], [k, k + 4, k + 3]] for k in (0, 1, 3, 4)]); s.add(V, N, U, .35 + at[1] * .02 + .12, F, 1); s.leafc.append(c)
    def frond(s, P, yaw, L, W, tile, lift, droop, seg=7, fold=.35, twist=0.):
        cy, sy = np.cos(yaw), np.sin(yaw); x = y = 0; a = lift; V, N, U, S = [], [], [], []
        for k in range(seg + 1):
            u = k / seg; cx, cz = P[0] + cy * x, P[2] + sy * x; ny, nr = np.cos(a), -np.sin(a); w = W * .5; d = fold * w; t = twist * u
            for q in (-1, 0, 1): V.append((cx - sy * w * q, P[1] + y - (d if q else 0) + q * t * w, cz + cy * w * q)); N.append((cy * nr - sy * q * .35, ny, sy * nr + cy * q * .35)); U.append(uvOf(tile, u, q * .5 + .5)); S.append(.3 + u * 1.2)
            x += np.cos(a) * L / seg; y += np.sin(a) * L / seg; a -= droop / seg
        F = np.concatenate([[[k * 3 + q, k * 3 + q + 1, k * 3 + q + 3], [k * 3 + q + 3, k * 3 + q + 1, k * 3 + q + 4]] for k in range(seg) for q in (0, 1)]); s.add(V, N, U, S, F, 1); s.leafc.append(np.array(V[seg // 2 * 3 + 1]))
    def grow(s, at, d, L, r, depth, o):
        """One branch: a wandering curve that rises to the light, children along its outer half, sprays on the last twigs."""
        R = s.R; n = 5 if depth else 4; P = [np.array(at, float)]; d = np.array(d, float); d /= np.linalg.norm(d)
        for k in range(n): d = d + R.normal(size=3) * o.get('wander', .16) + np.array([0, o['rise'] * (.5 if depth else .25), 0]); d /= np.linalg.norm(d); P.append(P[-1] + d * L / n)
        r1 = r * .45; s.limb(P, np.linspace(r, r1, n + 1), 7 if r > .12 else 5 if r > .05 else 3)
        if depth == 0:
            for k in range(o['leaves']): u = .25 + .75 * (k + R.random()) / o['leaves']; i = min(n - 1, int(u * n)); q = P[i] + (P[i + 1] - P[i]) * (u * n - i); s.spray(q, d * .6 + R.normal(size=3) * .75 + [0, .15, 0], o['size'] * (.8 + .45 * R.random()), o['tile'] if R.random() > o.get('mix', 0) else o['tile2'])
            return
        kids = o['kids'][depth - 1]
        for k in range(kids): u = o.get('from', .45) + (1 - o.get('from', .45)) * (k + .6) / kids; i = min(n - 1, int(u * n)); q = P[i] + (P[i + 1] - P[i]) * (u * n - i); az = k * 2.399 + R.random() * .8; a = np.cross(d, [.3, .9, .2]); a /= np.linalg.norm(a); b = np.cross(d, a); sp = o['spread']; c = d * np.cos(sp) + (a * np.cos(az) + b * np.sin(az)) * np.sin(sp); c[1] = c[1] * o.get('flat', 1); s.grow(q, c, L * o['ratio'] * (.8 + .4 * R.random()) * (1.15 - .45 * u if depth > 1 else 1), (r + (r1 - r) * u) * .62, depth - 1, o)
    def done(s):
        P, N, U, W, F_, G = (np.concatenate(x) for x in (s.p, s.nr, s.uv, s.sw, s.f, s.tag)); N /= np.linalg.norm(N, axis=1)[:, None] + 1e-9; C = np.array(s.leafc); h = P[:, 1].max(); t = cKDTree(C); ext = np.percentile(np.linalg.norm(C[:, [0, 2]], axis=1), 90) + .4
        # shade: how many sprays hang above and around; outside and top are bright
        q = P + np.array([0, .7, 0]); near = np.array([len(x) for x in t.query_ball_point(q, max(.9, ext * .42))]); top = np.percentile(near, 92) + 1; sh = 1.12 - .68 * (near / top) ** .8; sh = np.clip(sh, .34, 1.14); sh[G == 0] = np.clip(sh[G == 0] * 1.05, .4, 1)
        c = C.mean(0) - [0, h * .12, 0]; o = P - c; o /= np.linalg.norm(o, axis=1)[:, None] + 1e-9; N = np.where(G[:, None] == 1, N * .55 + o * .75, N); N /= np.linalg.norm(N, axis=1)[:, None]; return P, N, F_, sh, U, W
def tree(kind):
    s = Tree(KINDS.index(kind) * 97 + 5); R = s.R
    def buttress(H, r, k=5, lean=(0, 0), amp=.5, seg=10):
        P = [(lean[0] * (u ** 1.5), H * u, lean[1] * (u ** 1.5)) for u in np.linspace(0, 1, 8)]; s.limb(P, [r * (1 + amp * np.exp(-u * H / .7)) * (1 - .45 * u) for u in np.linspace(0, 1, 8)], seg)
        for i in range(k): a = i * 2 * np.pi / k + R.random() * .5; s.limb([(np.cos(a) * r * 2.1, -.25, np.sin(a) * r * 2.1), (np.cos(a) * r * 1.15, .35, np.sin(a) * r * 1.15), (np.cos(a) * r * .5, 1.5, np.sin(a) * r * .5)], [.05, r * .42, r * .25], 5)
        return np.array(P[-1])
    if kind == 'palm':
        H = 11.; P = [(1.7 * u * u, H * u, .3 * np.sin(u * 2)) for u in np.linspace(0, 1, 15)]; s.limb(P, [(.24 - .12 * u + (.14 * np.exp(-u * 22))) * (1 + .05 * (i % 2)) for i, u in enumerate(np.linspace(0, 1, 15))], 9); t = np.array(P[-1])
        for k in range(26): u = k / 26; s.frond(t + [0, .05, 0], k * 2.399, 4.2 + R.random() * .9, 1.75, 2, 1.3 - 1.9 * u, 1.75 - .5 * u + R.random() * .2, 8, .6, R.normal() * .5)
        for k in range(9): a = k * 2.4; b = t + [np.cos(a) * .26, -.35 - .12 * (k % 3), np.sin(a) * .26]; s.limb([b + [0, .13, 0], b + [0, .05, 0], b - [0, .08, 0], b - [0, .14, 0]], [.02, .11, .10, .02], 6)
    if kind == 'giant': top = buttress(9.5, .46, 6, (.4, .2), .9, 11); [s.grow(top * (.60 + .40 * k / 8) if k < 8 else top, (np.cos(k * 2.4), .75 + .06 * k, np.sin(k * 2.4)), 5.0 - .18 * k, .22 - .012 * k, 2, dict(rise=.10, leaves=3, size=1.65, tile=0, tile2=1, mix=.15, kids=(4, 4), spread=.75, ratio=.52)) for k in range(9)]
    if kind == 'round': top = buttress(2.9, .34, 5, (.25, .1), .6); [s.grow(top * (.72 + .28 * k / 7), (np.cos(k * 2.4), .55 + .09 * k, np.sin(k * 2.4)), 3.5 - .1 * k, .17 - .008 * k, 2, dict(rise=.07, leaves=4, size=1.35, tile=0, tile2=1, mix=.1, kids=(4, 4), spread=.85, ratio=.52)) for k in range(8)]
    if kind == 'layered':
        H = 10.6; s.limb([(-.15 * np.sin(u * 5), H * u, .1 * np.sin(u * 7)) for u in np.linspace(0, 1, 9)], [.32 * (1 - .9 * u) + .1 * np.exp(-u * 20) for u in np.linspace(0, 1, 9)], 8)
        for y, r in ((3.7, 3.3), (5.3, 3.2), (6.9, 2.7), (8.3, 2.1), (9.6, 1.4)):
            for k in range(6): a = k * 1.047 + y + R.random() * .4; s.grow((0, y, 0), (np.cos(a), .12, np.sin(a)), r * (.85 + .25 * R.random()), .07, 1, dict(rise=.03, leaves=3, size=1.3, tile=1, tile2=0, mix=.15, kids=(4,), spread=.7, ratio=.42, flat=.15, wander=.07, **{'from': .3}))
    if kind == 'bamboo':
        for k in range(24):
            a = R.random() * 6.28; r0 = R.random() * .75; H = 7 + 4.5 * R.random(); L = 1.2 + 3 * R.random(); pos = lambda u: np.array([np.cos(a) * (r0 + L * u ** 2.2), H * (u - .14 * u ** 3), np.sin(a) * (r0 + L * u ** 2.2)]); us = np.linspace(0, 1, 9); s.limb([pos(u) for u in us], [.06 * (1 - .8 * u) * (1.0 + .12 * (i % 2)) for i, u in enumerate(us)], 5)
            for q in range(9): u = .34 + .66 * (q + R.random()) / 9; b = R.random() * 6.28; s.spray(pos(u), (np.cos(b), -.15, np.sin(b)), 1.05 + .4 * R.random(), 7, .35)
    if kind == 'areca':
        us = np.linspace(0, 1, 15); s.limb([(.12 * u, 10.2 * u, 0) for u in us], [(.115 - .045 * u) * (1 + .07 * (i % 2)) for i, u in enumerate(us)], 7); s.limb([(.12, 9.9, 0), (.12, 10.3, 0), (.12, 10.9, 0)], [.075, .11, .06], 7); [s.frond((.12, 10.8, 0), k * 2.399, 2.2 + .4 * R.random(), 1.1, 2, 1.35 - 1.3 * k / 11, 1.5, 7, .55, R.normal() * .4) for k in range(11)]
    if kind == 'flame': top = buttress(2.2, .30, 4, (.35, 0), .5); [s.grow(top * (.8 + .2 * k / 7), (np.cos(k * 2.4), .42 + .05 * k, np.sin(k * 2.4)), 3.5, .15 - .006 * k, 2, dict(rise=.05, leaves=3, size=1.45, tile=6, tile2=1, mix=.30, kids=(4, 4), spread=.75, ratio=.55, flat=.45)) for k in range(8)]
    if kind == 'banana':
        for x, z, k0 in ((0, 0, 1), (.95, .5, .78), (-.65, .8, .66), (.3, -.9, .55)):
            s.limb([(x, 0, z), (x, 1.1 * k0, z), (x, 2.2 * k0, z)], [.16 * k0, .13 * k0, .08 * k0], 8); [s.frond((x, 2.0 * k0, z), k * 2.399 + x, 2.6 * k0 * (.85 + .3 * R.random()), .80 * k0, 3, 1.38 - 1.1 * k / 9, 1.5, 9, .28, R.normal() * .35) for k in range(9)]
    global s_; s_ = s; return s.done()
def trees():
    K = Pack(1 / 2000); K.head['trees'] = {}
    for k in KINDS: P, N, F_, sh, U, W = tree(k); K.head['trees'][k] = K.part(P, N, F_, np.clip(sh / 1.15, 0, 1), np.stack([np.clip(W / 2, 0, 1)] + [np.zeros(len(W))] * 7, 1), None, np.where(U < 0, -1, U) * np.array([1, 1]) if 0 else np.stack([U[:, 0], np.where(U[:, 0] < 0, 0, U[:, 1])], 1)); lo = np.concatenate([np.concatenate([f for f, g in zip(s_.f, s_.tag) if g[0] == 0])] + [np.array([[b, b + 2, b + 8], [b, b + 8, b + 6]]) if len(f) == 8 and len(g) == 9 else f for f, g in zip(s_.f, s_.tag) if g[0] == 1 for b in [int(f.min())]]); K.head['trees'][k + '_lo'] = K.part(P, N, lo, np.clip(sh / 1.15, 0, 1), np.stack([np.clip(W / 2, 0, 1)] + [np.zeros(len(W))] * 7, 1), None, np.stack([U[:, 0], np.where(U[:, 0] < 0, 0, U[:, 1])], 1)); print(k, len(F_), len(lo), 'tris', len(P), 'points', flush=True)
    print([x >> 10 for x in K.save(f'{ROOT}/public/flora/trees.pak')], 'kB')
if __name__ == '__main__': ('atlas' in sys.argv or len(sys.argv) == 1) and atlas(); ('trees' in sys.argv or len(sys.argv) == 1) and trees()
