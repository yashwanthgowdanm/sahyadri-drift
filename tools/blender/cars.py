"""The twelve cars. Bodies: distance functions made solid, hollowed and cut exactly. Wheels, seats, lamps, wings: bevelled in Blender.
Shade (ambient occlusion over a ground plane) is path traced by Cycles into every vertex. Output: /tmp/bake/cars/*.npz, packed by pack.py"""
import sys, json, time, faulthandler; faulthandler.enable(); from common import *; from shapes import *; import fast_simplification
CARS = json.load(open(os.path.join(os.path.dirname(__file__), 'cars.json'))); OUT = os.path.join(TMP, 'cars'); os.makedirs(OUT, exist_ok=True)
TUBE = 10

class Parts(dict):
    """(node, material) -> list of (V, N, T)."""
    def put(self, node, mat, m): 
        if m is None or (not isinstance(m, tuple) and m.is_empty()): return
        m = m if isinstance(m, tuple) else arrays(m)
        if not len(m[2]): return
        self.setdefault((node, mat), []).append(m if isinstance(m, tuple) else arrays(m))
def tube(pts, r, seg=TUBE, closed=False):
    P = np.array(pts, float); n = len(P); T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1)[:, None], 1e-9); up = np.array([.13, .97, .2]); A = np.cross(T, up); A /= np.linalg.norm(A, axis=1)[:, None]; B = np.cross(T, A); R = np.broadcast_to(r, n); a = np.linspace(0, 2 * np.pi, seg, endpoint=False); D = A[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None]; V = P[:, None] + D * R[:, None, None]; I = []; m = n if closed else n - 1
    i, j = np.meshgrid(np.arange(m), np.arange(seg), indexing='ij'); i, j = i.ravel(), j.ravel(); p = i * seg + j; q = i * seg + (j + 1) % seg; s = ((i + 1) % n) * seg + j; t = ((i + 1) % n) * seg + (j + 1) % seg; I = np.concatenate([np.stack([p, s, q], 1), np.stack([q, s, t], 1)]); v, nn = V.reshape(-1, 3), D.reshape(-1, 3); f = np.cross(v[I[0, 1]] - v[I[0, 0]], v[I[0, 2]] - v[I[0, 0]]); I = I if f @ nn[I[0, 0]] > 0 else I[:, ::-1]; return v.astype(F), nn.astype(F), I.astype(np.uint32)
def bevel(obj_maker, width=.006, seg=2, sub=0, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """A Blender primitive with a real rounded edge, returned as arrays. Blender units are the game's axes."""
    import mathutils; obj_maker(); o = bpy.context.object; o.scale = scale; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if width: b = o.modifiers.new('b', 'BEVEL'); b.width = width; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = .6; b.harden_normals = True
    if sub: u = o.modifiers.new('u', 'SUBSURF'); u.levels = u.render_levels = sub
    o.rotation_euler = rot; o.location = loc; return take(o)
def take(o, smooth=True):
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    bpy.context.view_layer.update(); d = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(d); m = e.to_mesh(); m.calc_loop_triangles(); M = np.array(o.matrix_world); n = len(m.loops); v = np.empty(len(m.vertices) * 3, F); m.vertices.foreach_get('co', v); li = np.empty(n, np.int32); m.loops.foreach_get('vertex_index', li); nn = np.empty(n * 3, F); m.corner_normals.foreach_get('vector', nn); t = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('loops', t); v = v.reshape(-1, 3)[li] @ M[:3, :3].T + M[:3, 3]; nn = nn.reshape(-1, 3) @ np.linalg.inv(M[:3, :3]); key = np.round(np.concatenate([v, nn * .25], 1), 4); _, ix, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); V, N, T = v[ix], nn[ix], inv.ravel()[t].reshape(-1, 3); N /= np.maximum(np.linalg.norm(N, axis=1)[:, None], 1e-9); e.to_mesh_clear(); bpy.data.objects.remove(o, do_unlink=True); ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2]); return V.astype(F), N.astype(F), T[ok].astype(np.uint32)
def block(w, h, d, x, y, z, r=.01, seg=2, rot=(0, 0, 0)): return bevel(lambda: bpy.ops.mesh.primitive_cube_add(size=1), min(r, min(w, h, d) * .45), seg, 0, (x, y, z), rot, (w, h, d))
def can(r, h, x, y, z, axis='z', r2=None, seg=28, bev=.004): return bevel(lambda: bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r if r2 is None else r2, depth=h), bev, 2, 0, (x, y, z), {'z': (0, 0, 0), 'x': (0, np.pi / 2, 0), 'y': (np.pi / 2, 0, 0)}[axis])
def dome(r, x, y, z, sy=1, sz=1, seg=24): return bevel(lambda: bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=seg // 2), 0, 0, 0, (x, y, z), (0, 0, 0), (1, sy, sz))
def simplify(m, target, f=None, agg=4):
    """Fewer triangles; where the shape is known its true normals are put back."""
    V, N, T = m
    if len(T) <= target: return m
    w, inv = np.unique(np.round(V, 5), axis=0, return_inverse=True); t = inv.ravel()[T]; v, t = fast_simplification.simplify(w.astype(F), t.astype(np.int32), target_count=int(target), agg=agg); t = t.astype(np.int64); a, b, c = (v[t[:, i]] for i in range(3)); fn = np.cross(b - a, c - a); L = np.linalg.norm(fn, axis=1); t, fn = t[L > 1e-12], fn[L > 1e-12] / L[L > 1e-12][:, None]
    from scipy.spatial import cKDTree
    # corner normals come from the original surface, chosen among near samples that face the same way
    cen = (V[T[:, 0]] + V[T[:, 1]] + V[T[:, 2]]) / 3; on = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); on /= np.maximum(np.linalg.norm(on, axis=1)[:, None], 1e-12); tree = cKDTree(V); k = 12; d, i = tree.query(v[t].reshape(-1, 3), k=k, workers=-1); f3 = np.repeat(fn, 3, 0); dot = np.einsum('nkj,nj->nk', N[i], f3); score = np.where(dot > .55, -d * 40 + dot * .02, -1e3 + dot); best = score.argmax(1); nn = N[i[np.arange(len(i)), best]]; nn = np.where(dot[np.arange(len(i)), best][:, None] > .35, nn, f3); vv = v[t].reshape(-1, 3); key = np.round(np.concatenate([vv, nn * .1], 1), 3); _, ix, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); return vv[ix].astype(F), nn[ix].astype(F), inv.ravel().reshape(-1, 3).astype(np.uint32)

def build(id, c):
    P = Parts(); B, HL, lift = c['belt'], c['HL'], c.get('lift', 0); DECK, WIDE, ROOF = curve(c['deck']), curve(c['wide']), curve(c['roof']); zr, zf = c['cab']; op = c.get('open'); R, tr, fe = c['R'], c['track'], c['fender']; arch = R + .055; peak = max(p[1] for p in c['roof']); mid = (zr + zf) / 2; cy = R - lift; cw = c['cw']; w0, w1 = c['win']; l0, l1 = c['lean']
    def cabin(x, y, z): top = ROOF(z); t = clamp((y - B + .04) / (peak - B)); w = mixf(cw[0], cw[1], t); return smax(smax(np.abs(x) - w + np.abs((z - mid) * .4) ** 3, y - top + x * x * .1, c['r'] + .03), np.maximum(z - zf - .02, zr - .03 - z), .05) * .86
    def lower(x, y, z):
        a = np.abs(x); q = np.clip(z, -HL, HL); deck = DECK(q) - x * x * .085; w = WIDE(q); side = a - w + .09 * clamp((y - .56) / .45) ** 2 + .1 * clamp((.42 - y) / .32) ** 2 - .016 * np.exp(-((y - (B - .19)) / .032) ** 2) + .010 * np.exp(-((y - (B - .36)) / .05) ** 2)
        # a swept line low on the door, and a bonnet with two soft ridges
        deck = deck + .010 * np.exp(-((a - .46) / .05) ** 2) * clamp((z - zf + .1) * 3); d = smax(side, y - deck, c['r'] * .6); d = smax(d, .15 - y, .03); d = smax(d, np.abs(z) - HL + .19 * (a / .9) ** 4 + .13 * clamp((y - .5) / .4) ** 2 * np.where(z > 0, 1.3, .3) + .1 * clamp((.36 - y) / .2), .06)
        for A in c['ax']: r = np.hypot(y - cy, z - A); d = smin(d, smax(np.abs(r - arch - .02) - .03, np.maximum(np.maximum(a - tr - .06 - fe, tr - .1 - a), .22 - y), .025), .07)
        return d
    hole = lambda x, y, z: ell(x, y - .86, z - .08, .5, .3, .5)
    def solid(x, y, z): d = smin(lower(x, y, z), cabin(x, y, z), .1 if op else .04); return smax(d, -hole(x, y, z), .035) if op else d
    lo, hi = (-1.14, .05, -HL - .17), (1.14, max(1.3, peak + .13), HL + .17); k = 2 if op else 1
    outer = solidify(solid, lo, hi, .016); inner = solidify(lambda x, y, z: solid(x, y, z) + .024, lo, hi, .03, 2); lens = solidify(lambda x, y, z: solid(x, y, z) + .005, lo, hi, .022, 2); lensin = solidify(lambda x, y, z: solid(x, y, z) + .011, lo, hi, .022, 2)
    zs = np.linspace(-HL, HL, 240)
    # ---- glass openings
    win, seals = [], []
    if not op:
        up = [(z, ROOF(z) - .068) for z in np.linspace(w0 - .3, w1 + .1, 60)]; shape = Polygon([(w0 - .6, B + .015), (w1 + .6, B + .015)] + [(z, y) for z, y in up[::-1]] + []).buffer(0); yt = B + min(peak + .1 - B, (w1 - w0 - .02) / max(l0 + l1, 1e-6)); slope = Polygon([(w0, B), (w1, B), (w1 - (yt - B) * l1, yt), (w0 + (yt - B) * l0, yt)]); side = shape.intersection(slope); side = max(side.geoms, key=lambda g: g.area) if hasattr(side, 'geoms') else side
        panes = [rounded(g, .03) for g in (lambda s: s.geoms if hasattr(s, 'geoms') else [s])(side.difference(sbox(c['post'] - .034, 0, c['post'] + .034, 3))) if g.area > .004]; kk = (cw[0] - cw[1]) / (peak - B); ft = peak - .075; fr = rounded(Polygon([(-(cw[0] - .09), B + .02), (cw[0] - .09, B + .02), (cw[0] - .09 - (ft - B) * kk * 1.05, ft), (-(cw[0] - .09) + (ft - B) * kk * 1.05, ft)]), .05)
        for g in panes: win += [('side', g, 'x', .3, 1.3), ('side', g, 'x', -1.3, -.3)]
        win = [q for q in win if not q[1].is_empty]; win.append(('front', fr, 'z', w1 - .34, HL))
        if c['rw'][0] < 5: a0, a1 = c['rw']; h0 = cw[0] - .14 - (a0 - B) * kk * 1.05; h1 = cw[0] - .14 - (a1 - B) * kk * 1.05; win.append(('rear', rounded(Polygon([(-h0, a0), (h0, a0), (h1, a1), (-h1, a1)]), min(.04, (a1 - a0) * .35)), 'z', -HL - .3, c['rz']))
    holes = [prism(g, a, b, ax) for _, g, ax, a, b in win]; panesM = [prism(g.buffer(-.0035), a, b, ax) for _, g, ax, a, b in win]
    # ---- lamps, grille, plate
    dr = c.get('lampDrop', 0); fl = float(DECK(HL - .15)) - .03 - dr; rl = float(DECK(-HL + .1)) - .1; fw = float(WIDE(HL - .15)); rw = float(WIDE(-HL + .1)); mir = lambda g: unary_union([g, Polygon([(-x, y) for x, y in g.exterior.coords])])
    from shapely.geometry import Point
    if c['lamp'] == 'round': LF = mir(Point(fw - .13, fl - .07).buffer(.095, quad_segs=14)); LR = mir(rounded(sbox(rw - .115, rl - .17, rw - .005, rl + .05), .03)); depth = .34
    elif c['lamp'] == 'box': LF = mir(rounded(sbox(fw - .33, fl - .115, fw + .1, fl + .015), .025)); LR = mir(rounded(sbox(rw - .31, rl - .09, rw + .1, rl + .05), .02)); depth = .32
    else: LF = mir(rounded(Polygon([(fw - .37, fl - .062), (fw + .12, fl - .020), (fw + .12, fl + .045), (fw - .37, fl - .005)]), .012)); LR = rounded(sbox(-rw + .07, rl - .028, rw - .07, rl + .028), .018); depth = .4
    GR = rounded(sbox(-(fw - .30), fl - .20, fw - .30, fl - .055), .03) if c['lamp'] == 'round' else rounded(sbox(-(fw - .18), .255, fw - .18, .43), .045); TL = rounded(sbox(-(rw - .16), .17, rw - .16, .35), .03); PL = rounded(sbox(-.275, .43, .275, .57), .012)
    cut = [prism(LF, HL - depth, HL + .4, 'z'), prism(LR, -HL - .4, -HL + .3, 'z'), prism(GR, HL - .35, HL + .4, 'z'), prism(TL, -HL - .4, -HL + .3, 'z')]; wells = [cyl(arch, .60 + fe, 'x', (s * (tr + .002 + fe / 2), cy, A), 64) for s in (-1, 1) for A in c['ax']]
    shell = sub(outer, inner); body = sub(shell, *holes, *cut, *wells)
    if c.get('plate', True): body = sub(body, prism(PL, -HL - .3, -HL + .012 + .02, 'z').translate((0, 0, -.03)))
    # ---- shut lines: 5 mm gaps cut right through
    gap = lambda ring, w=.0026: ring.buffer(w, cap_style='flat', join_style='round'); d0 = (.42 if op else w1 + .03); d1 = (-.28 if op else c['post'] - .05 if c['post'] < 5 else w0 + .17); door = rounded(Polygon([(d0 - .17, .235), (d0 - .05, .30), (d0, .62), (d0 + .005, B + .002), (d1, B + .002), (d1 - .015, .62), (d1 + .03, .30), (d1 + .13, .235)]), .05); dl = gap(door.exterior)
    lines = [prism(dl, .33, 1.3, 'x'), prism(dl, -1.3, -.33, 'x')]; zc = .74 if op else zf + .05; hn = HL - .20; hood = rounded(Polygon([(-.62, zc), (.62, zc), (fw - .17, hn), (-(fw - .17), hn)]), .06); ht = gap(hood.exterior); lines.append(prism(ht, fl - .12, 1.4, 'y')); bz = max(zr - .02, -HL + .34); boot = rounded(Polygon([(-.60, bz), (.60, bz), (rw - .15, -HL + .035), (-(rw - .15), -HL + .035)]), .06)
    if not c.get('brute') and bz > -HL + .2: lines.append(prism(gap(boot.exterior), rl + .07, 1.5, 'y'))
    body = sub(body, *lines)
    # bumpers and bonnet are bodies of their own, so a crash can take them off
    fb = cube((-1.3, 0, HL - .36), (1.3, fl - .14 if c['lamp'] != 'round' else fl - .22, HL + .4)); rb = cube((-1.3, 0, -HL - .4), (1.3, rl - .12, -HL + .30)); g = .0045; bumpF, bumpR = body ^ fb, body ^ rb; body = sub(body, cube((-1.3, 0, HL - .36 - g), (1.3, (fl - .14 if c['lamp'] != 'round' else fl - .22) + g, HL + .4)), cube((-1.3, 0, -HL - .4), (1.3, rl - .12 + g, -HL + .30 + g))); hp = prism(hood.buffer(-.0026), fl - .12, 1.4, 'y'); bonnet = body ^ hp; body = sub(body, prism(hood, fl - .12, 1.4, 'y')); 
    midS = solidify(lambda x, y, z: solid(x, y, z) + .010, lo, hi, .021, 2)
    def skinOnly(m, n):
        # drop the hidden faces where paint meets lining
        V, N, T = arrays(m); q = np.abs(solid(*V.T.astype(np.float64)) + .010) < .0012; c = V[T].mean(1).astype(np.float64); g = grad(solid, c); fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1)[:, None], 1e-12); return simplify((V, N, T[~(q[T].all(1) & (np.abs((fn * g).sum(1)) > .7))]), n)
    def S(node, m, n): P.put(node, 'paint', skinOnly(m - midS, int(n * .74))); P.put(node, 'liner', skinOnly(m ^ midS, int(n * .22)))
    # the distant version: one closed skin, glass as solid panes
    far = solidify(solid, lo, hi, .03, 2)
    def outerOnly(m, n): V, N, T = simplify(arrays(m), n, agg=3); q = np.abs(solid(*V.T.astype(np.float64))) < .006; N = N.copy(); N[q] = grad(solid, V[q].astype(np.float64), .012); c = V[T].mean(1).astype(np.float64); d = solid(*c.T); r = np.minimum(*[np.hypot(c[:, 1] - cy, c[:, 2] - A) for A in c0['ax']]); return pick((V, N, T[(d > -.02) | (r < arch + .02)]))
    c0 = c; P.put('lo', 'paint', outerOnly(sub(far, *wells, *panesM), 4600)); [P.put('lo', 'glass', (lambda m: simplify(pick((m[0], m[1], m[2][solid(*m[0][m[2]].mean(1).astype(np.float64).T) > -.006])), 60, agg=8))(arrays(far ^ p))) for p in panesM]
    if op:  # the cockpit side of the skin is black
        tub = solidify(lambda x, y, z: hole(x, y, z) + .004, (-.6, .45, -.55), (.6, 1.3, .7), .03); P.put('body', 'black', simplify(arrays(body ^ sharp(tub)), 900))
    S('body', body, 21000); S('hood', bonnet, 3600); S('bumperF', bumpF, 4200); S('bumperR', bumpR, 3600)
    for s in (-1, 1):
        for A in c['ax']: xi, xo = sorted((s * (tr - .305), s * (tr + .045))); q = sub(cyl(arch + .010, .35, 'x', (s * (tr - .13), cy, A), 44), cyl(arch - .004, .35, 'x', (s * (tr - .118), cy, A), 44)) ^ (cube((xi, .27 - lift * .4, A - 1), (xo, 2, A + 1)) + cube((min(s * (tr - .31), s * (tr - .12)), .15 - lift * .3, A - 1), (max(s * (tr - .31), s * (tr - .12)), 1, A + 1))); P.put('body', 'black', simplify(arrays(q), 420))
    ls = sub(lens, lensin); [P.put('body', 'glass', simplify(arrays(ls ^ p), 380)) for p in panesM]
    P.put('body', 'lens', simplify(arrays(ls ^ prism(LF.buffer(-.002), HL - depth, HL + .4, 'z')), 1500)); P.put('body', 'lensR', simplify(arrays(ls ^ prism(LR.buffer(-.002), -HL - .4, -HL + .3, 'z')), 1200))
    def skin(pts, axis, sgn):
        """Slide points along an axis onto the body."""
        pts = np.array(pts, float); ax = 'xyz'.index(axis); t = np.full(len(pts), 1.35 if axis == 'x' else HL + .2 if axis == 'z' else 1.8) * sgn; step = .012
        for _ in range(260): q = pts.copy(); q[:, ax] = t; d = solid(*q.T); out = d > .001; t = np.where(out, t - sgn * np.clip(d * .7, .0015, .05), t); 
        q[:, ax] = t; return q
    for name, g, ax, a, b in win:  # rubber seals
        L = np.array(LineString(g.exterior.coords).segmentize(.03).coords)[:-1]; sgn = 1 if (a + b) > 0 or name == 'front' else -1; sgn = -1 if name == 'rear' else sgn; pts = np.stack([L[:, 0] * 0, L[:, 1], L[:, 0]], 1) if ax == 'x' else np.stack([L[:, 0], L[:, 1], L[:, 0] * 0], 1); P.put('body', 'black', tube(skin(pts, ax, sgn), .0065, 6, True))
    # ---- lamps inside their buckets
    def bucket(g, z0, z1, mat): shp = g.buffer(.004); o = prism(shp, z0, z1, 'z'); i = prism(g.buffer(-.001), z0 + .012, z1 + .3, 'z'); return sub(o, i)
    lim = solidify(lambda x, y, z: solid(x, y, z) + .013, lo, hi, .03, 1); P.put('body', 'trim', simplify(arrays(bucket(LF, HL - depth + .02, HL + .2, 'trim') ^ lim), 1600)); P.put('body', 'black', simplify(arrays(bucket(LR, -HL - .2, -HL + .12, 'black').scale((1, 1, 1)) ^ lim), 900))
    for s in (-1, 1):
        if c['lamp'] == 'round': x, y, z = s * (fw - .13), fl - .07, HL - .20; P.put('body', 'chrome', lathe([(0, 0), (.02, 0), (.088, .07), (.090, .07), (.022, -.004), (0, -.004)], 36).translate((x, y, z)) if 0 else can(.03, .07, x, y, z + .01, 'z', .088)); P.put('body', 'lampF', dome(.036, x, y, z + .07)); P.put('body', 'chrome', bevel(lambda: bpy.ops.mesh.primitive_torus_add(major_radius=.097, minor_radius=.009, major_segments=36, minor_segments=8), 0, loc=(x, y, float(skin([[x, y, 0]], 'z', 1)[0, 2]) - .002)))
        elif c['lamp'] == 'box':
            for q in (.07, .20): x, y = s * (fw - q - .04), fl - .05; z = float(skin([[x, y, 0]], 'z', 1)[0, 2]) - .075; P.put('body', 'chrome', can(.046, .05, x, y, z - .012)); P.put('body', 'lampF', dome(.040, x, y, z + .008, 1, .55))
            x0, x1 = fw - .31, fw - .02; L = [[s * x, fl - .100, 0] for x in np.linspace(x0, x1, 9)]; q = skin(L, 'z', 1); q[:, 2] -= .03; P.put('body', 'lampF', tube(q, .0065, 6))
        else:
            L = [[s * x, fl - .045 + (x - fw + .37) * .09, 0] for x in np.linspace(fw - .34, fw - .01, 12)]; q = skin(L, 'z', 1); q[:, 2] -= .034; P.put('body', 'lampF', tube(q, .008, 6))
            for t in (.3, .55, .8): i = int(t * 11); x, y, z = q[i]; P.put('body', 'chrome', can(.017, .05, x, y + .021, z - .05)); P.put('body', 'lampF', dome(.014, x, y + .021, z - .022))
        if c['lamp'] != 'slim':
            bx = LR.geoms[0].bounds if hasattr(LR, 'geoms') else LR.bounds; xa, ya, xb, yb = bx; xa, xb = (xa, xb) if xa > 0 else (-xb, -xa); n = 3
            for i in range(n): y = ya + (yb - ya) * (i + .5) / n; L = [[s * x, y, 0] for x in np.linspace(xa + .015, min(xb, rw - .05) - .02, 7)]; q = skin(L, 'z', -1); q = q[q[:, 2] < -HL + .5] if (q[:, 2] < -HL + .5).sum() > 3 else q; q[:, 2] += .028; P.put('body', 'lampR' if i != 1 else 'lampT', tube(q, (yb - ya) / n * .30, 8))
    if c['lamp'] == 'slim': q = skin([[x, rl, 0] for x in np.linspace(-rw + .085, rw - .085, 48)], 'z', -1); q[:, 2] += .022; P.put('body', 'lampR', tube(q, .011, 8))
    # ---- grille: a real mesh with depth
    gx0, gy0, gx1, gy1 = GR.bounds; gz = HL - .145; hexes = []; hs = .030
    if c['lamp'] == 'round': P.put('bumperF', 'chrome', tube(skin([[x, y, 0] for x, y in LineString(GR.exterior.coords).segmentize(.03).coords[:-1]], 'z', 1), .008, 8, True)); [P.put('body', 'chrome', block((gx1 - gx0) - .03, .010, .016, 0, y, gz + .05, .004, 1)) for y in np.linspace(gy0 + .02, gy1 - .02, 6)]
    else:
        for j, y in enumerate(np.arange(gy0, gy1, hs * .87)):
            for x in np.arange(gx0 + (j % 2) * hs / 2, gx1, hs): hexes.append(Polygon([(x + np.cos(a) * hs * .47, y + np.sin(a) * hs * .48) for a in np.arange(6) * np.pi / 3 + np.pi / 6]))
        net = GR.buffer(.01).difference(unary_union(hexes)); P.put('bumperF', 'black', prism(net, gz + .03, gz + .036, 'z'))
        P.put('bumperF', 'black', block(gx1 - gx0 + .04, gy1 - gy0 + .03, .01, 0, (gy0 + gy1) / 2, gz - .03, .002, 1))
    for x in np.linspace(-(rw - .3), rw - .3, 6): P.put('bumperR', 'black', block(.010, .17, .22, x, .235, -HL + .08, .004, 1))
    P.put('bumperR', 'black', block((rw - .17) * 2, .012, .26, 0, .335, -HL + .11, .004, 1)); P.put('bumperR', 'black', block((rw - .17) * 2, .17, .012, 0, .26, -HL + .24, .004, 1))
    # ---- everything bolted on
    top = lambda z: float(skin([[0, 0, z]], 'y', 1)[0, 1]); topx = lambda x, z: float(skin([[x, 0, z]], 'y', 1)[0, 1]); wide = lambda z: float(WIDE(z))
    for s in (-1, 1):
        mz = .62 if op else w1 - .12; mx = wide(mz) + .03; f = lambda x, y, z: smin(rbox(x - s * (mx + .075), y - B - .075, z - mz - .01 - np.abs(x - s * (mx + .075)) * .2, .105, .058, .050, .045), caps(x, y, z, [s * (mx - .13), B + .005, mz], [s * (mx + .0), B + .045, mz], .020, .022), .03); a, b = sorted((s * (mx - .17), s * (mx + .22))); m = solidify(f, (a, B - .06, mz - .12), (b, B + .16, mz + .12), .011); mc = cube((-2, 0, mz - .3), (2, 3, mz - .016)); P.put('body', 'paint', simplify(arrays(sub(m, mc)), 700)); P.put('body', 'mirror', simplify(arrays(m ^ cube((-2, 0, mz - .020), (2, 3, mz - .0165))), 60))
        hz = d1 + .17; hx = float(skin([[0, B - .13, hz]], 'x', s)[0, 0]); P.put('body', 'chrome' if c.get('chrome') else 'paint', block(.026, .024, .17, hx + s * .006, B - .13, hz, .010, 3)); P.put('body', 'black', block(.006, .05, .11, hx - s * .002, B - .13, hz, .002, 1))
        if not c.get('noPipes'): L = [[s * (rw - .34), .25, z] for z in np.linspace(-HL + .2, -HL - .045, 5)]; P.put('bumperR', 'chrome', tube(L, [.038, .038, .040, .043, .043], 20)); P.put('bumperR', 'black', can(.034, .01, s * (rw - .34), .25, -HL - .030)); P.put('bumperR', 'chrome', bevel(lambda: bpy.ops.mesh.primitive_torus_add(major_radius=.0405, minor_radius=.0045, major_segments=24, minor_segments=8), 0, loc=(s * (rw - .34), .25, -HL - .045)))
    if not op and c['lamp'] != 'x':
        for s, x0 in ((1, .05), (-1, -.42)): zz = zf + .02; L = [[x0 + (.48 if s > 0 else .46) * t, 0, zz - .015 - .05 * np.sin(t * 3.1)] for t in np.linspace(0, 1, 10)]; q = skin(L, 'y', 1); q[:, 1] += .010; P.put('body', 'black', tube(q, .006, 6))
        P.put('body', 'black', tube([[.3, top(w0 + .25) - .02, w0 + .25], [.3, top(w0 + .25) + .02, w0 + .24], [.3, top(w0 + .25) + .30, w0 + .02]], [.008, .005, .002], 6))
    tw = skin([[.32, .33 if lift == 0 else .2, 0]], 'z', 1)[0]; P.put('bumperF', 'lampT', bevel(lambda: bpy.ops.mesh.primitive_torus_add(major_radius=.026, minor_radius=.006, major_segments=18, minor_segments=8), 0, loc=(tw[0], tw[1], tw[2] + .012), rot=(0, np.pi / 2, 0)))
    def foil(w, ch, th, y, z, camber=.06, tip=0, pitch=0., mat='trim', node='wing'):
        t = np.concatenate([np.linspace(1, 0, 14), np.linspace(0, 1, 14)[1:-1]]); up = np.concatenate([np.ones(14), -np.ones(12)]); yy = 5 * th * (.2969 * np.sqrt(t) - .126 * t - .3516 * t ** 2 + .2843 * t ** 3 - .1036 * t ** 4) * up - camber * 4 * t * (1 - t); q = np.stack([(.5 - t) * ch, yy * ch], 1); a = pitch; q = q @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]); P.put(node, mat, prism(Polygon(q + [z, y]).buffer(0), -w / 2, w / 2, 'x'))
    wg = c['wing']
    if wg == 'duck':
        y0, z0 = top(-HL + .16), -HL + .13; f = lambda x, y, z: smax(smax(np.abs(y - y0 + .035 - (z0 + .10 - z) * .55 * clamp((z0 + .1 - z) / .12) + x * x * .085) - .012 - .03 * clamp((z - z0 + .02) / .1), np.abs(z - z0 - x * x * .06) - .10, .012), np.abs(x) - .68, .03) * .8
        P.put('wing', 'paint', simplify(arrays(solidify(f, (-.72, y0 - .2, z0 - .14), (.72, y0 + .15, z0 + .17), .011)), 900))
    if wg == 'lip': foil(1.16, .22, .13, top(zr + .24) + .018, zr + .14, .03, mat='paint', pitch=-.10)
    if wg in ('big', 'huge'):
        y, z, w = (1.14 if wg == 'huge' else 1.27), -HL + .14, (1.8 if wg == 'huge' else 1.46); foil(w, .34, .12, y, z, .07, pitch=-.12); foil(w, .15, .12, y + .085, z - .19, .09, pitch=-.45)
        for s in (-1, 1): P.put('wing', 'trim', prism(rounded(Polygon([(z + .2, y - .10), (z + .22, y + .05), (z + .02, y + .15), (z - .28, y + .18), (z - .28, y - .04), (z - .1, y - .12)]), .02), *sorted((s * w / 2, s * (w / 2 + .012))), 'x')); P.put('wing', 'black', prism(rounded(Polygon([(z + .16, .72), (z + .09, y - .01), (z - .05, y - .01), (z - .06, .72)]), .01), *sorted((s * .42 - .009, s * .42 + .009)), 'x'))
    if wg == 'mid':
        z = -HL + .16; foil(1.5, .28, .13, 1.0, z, .05, mat='paint', pitch=-.08)
        for s in (-1, 1): P.put('wing', 'paint', prism(rounded(Polygon([(z + .12, .82), (z + .05, .99), (z - .09, .99), (z - .06, .82)]), .01), *sorted((s * .62 - .02, s * .62 + .02)), 'x'))
    if c.get('scoop'):
        f = lambda x, y, z: smax(rbox(x, y - top(1.35) - .018, z - 1.35, .25, .042, .22, .035), (z - 1.35) * .35 + (y - top(1.35)) - .065, .02); m = solidify(f, (-.3, .8, 1.08), (.3, 1.1, 1.62), .014); P.put('hood', 'paint', simplify(arrays(sub(m, prism(rounded(sbox(-.21, top(1.35) - .004, .21, top(1.35) + .043), .014), 1.46, 1.8, 'z'))), 900)); P.put('hood', 'black', block(.42, .05, .01, 0, top(1.35) + .02, 1.465, .003, 1)); yv = top(-.1); P.put('body', 'paint', block(.36, .07, .30, 0, yv + .022, -.1, .03, 4)); P.put('body', 'black', block(.30, .035, .01, 0, yv + .025, .052, .004, 1))
    if c.get('pod'):
        for u in (-.45, -.15, .15, .45): zz = HL + .06; P.put('bumperF', 'black', can(.080, .09, u, .72, zz - .02, 'z', .098)); P.put('bumperF', 'chrome', can(.03, .03, u, .72, zz + .012, 'z', .080)); P.put('bumperF', 'lampF', dome(.03, u, .72, zz + .016)); P.put('bumperF', 'lens', dome(.088, u, .72, zz + .020, 1, .22)); P.put('bumperF', 'black', block(.022, .16, .03, u, .60, zz - .05, .004, 1))
    if c.get('flaps'):
        for s in (-1, 1):
            for A in c['ax']: P.put('body', 'flap', block(.25, .36 if lift == 0 else .44, .010, s * (tr + .02), .25 if lift == 0 else .02, A - arch - .05, .003, 1, (-.08, 0, 0)))
    if c.get('rack'):
        y = top(-.25) + .085
        for z in np.linspace(-.9, .32, 6): P.put('body', 'chrome', tube([[x, y, z] for x in (-.52, 0, .52)], .010, 8))
        for s in (-1, 1): P.put('body', 'chrome', tube([[s * .52, y + .012, z] for z in np.linspace(-.95, .37, 6)], .013, 8)); [P.put('body', 'chrome', tube([[s * .52, y - .11, z], [s * .52, y + .01, z]], .010, 8)) for z in (-.8, .22)]
        P.put('body', 'leather', block(.62, .20, .42, -.08, y + .115, -.62, .035, 4)); P.put('body', 'leather', block(.44, .16, .32, .2, y + .095, -.14, .03, 4)); P.put('body', 'black', tube([[x, y + .225 - .0 * x, -.62] for x in (-.38, .22)], .006, 6))
    if c.get('chrome'):
        for z, node in ((HL + .055, 'bumperF'), (-HL - .055, 'bumperR')): q = np.array([[x, .44, z - np.sign(z) * .10 * (abs(x) / .68) ** 4] for x in np.linspace(-.69, .69, 25)]); P.put(node, 'chrome', tube(q, .036, 14)); [P.put(node, 'chrome', can(.022, .10, s * .36, .47, z + np.sign(z) * .03, 'y')) for s in (-1, 1)]
    if c.get('splitter'):
        P.put('bumperF', 'trim', prism(rounded(Polygon([(-.84, HL - .42), (.84, HL - .42), (.80, HL - .08), (.45, HL + .05), (-.45, HL + .05), (-.80, HL - .08)]), .03), .125, .143, 'y'))
        for s in (-1, 1): P.put('bumperF', 'trim', tube([[s * .5, .14, HL + .0], [s * .5, .30, HL - .07]], .007, 6)); P.put('bumperF', 'trim', block(.26, .010, .15, s * (fw + .02), .33, HL - .16, .004, 1, (-.25, 0, 0)))
    if c.get('fin'): P.put('body', 'paint', prism(rounded(Polygon([(-.55, peak - .18), (-.62, peak + .06), (-HL + .30, peak + .10), (-HL + .22, .74), (-1.0, .74)]), .05), -.011, .011, 'x')); P.put('body', 'paint', block(.24, .15, .40, 0, top(-.42) + .035, -.40, .05, 5)); P.put('body', 'black', block(.17, .08, .01, 0, top(-.42) + .045, -.197, .01, 2))
    if c.get('scoop2'):
        for k in range(6): zz = -1.12 - k * .13; P.put('body', 'black', block(.74 - k * .05, .014, .085, 0, top(zz) + .010, zz, .004, 1, (.30, 0, 0)))
        for s in (-1, 1): P.put('body', 'black', block(.03, .19, .30, float(skin([[0, .62, -.74]], 'x', s)[0, 0]) - s * .010, .62, -.74, .02, 3)); [P.put('body', 'paint', block(.012, .010, .27, float(skin([[0, yy, -.74]], 'x', s)[0, 0]) + s * .004, yy, -.74, .003, 1)) for yy in (.57, .62, .67)]
    if c.get('sidePipe'):
        for s in (-1, 1): x = s * (wide(0) + .005); P.put('body', 'chrome', tube([[x - s * .10, .30, .74], [x, .255, .60], [x, .245, 0], [x, .245, -.55], [x + s * .015, .235, -.64]], .034, 16)); [P.put('body', 'black', block(.05, .012, .05, x, .285, z, .004, 1)) for z in (-.35, .4)]
    if op:
        L = [[np.sin(a) * .60, .80 + .055 * np.cos(a), .03 + np.cos(a) * .58] for a in np.linspace(-1.25, 1.25, 26)]; A = np.array(L); Bt = A + [0, .15, 0] - np.array([[np.sin(a) * .05, 0, np.cos(a) * .07] for a in np.linspace(-1.25, 1.25, 26)]); V = np.concatenate([A, Bt]); i = np.arange(25); T = np.concatenate([np.stack([i, i + 1, i + 26], 1), np.stack([i + 1, i + 27, i + 26], 1)]); n = np.concatenate([A - [0, A[0, 1], .03], A - [0, A[0, 1], .03]]); n /= np.linalg.norm(n, axis=1)[:, None]; P.put('body', 'glass', (V.astype(F), n.astype(F), T.astype(np.uint32))); P.put('body', 'chrome', tube(Bt, .006, 8)); P.put('body', 'leather', tube([[np.cos(a) * .47, .775, .08 + np.sin(a) * .47] for a in np.linspace(0, 2 * np.pi, 40, endpoint=False)], .026, 8, True))
    if c.get('brute'):
        y = top(-.8); Z = HL + .10
        for q, w in ((.34, 1.62), (.54, 1.62), (.88, 1.04)): P.put('bumperF', 'black', tube([[x, q, Z - .05 * (abs(x) / .8) ** 3] for x in np.linspace(-w / 2, w / 2, 9)], .036, 12))
        P.put('bumperF', 'black', block(1.7, .17, .12, 0, .42, HL + .0, .03, 3)); P.put('bumperF', 'chrome', can(.07, .34, 0, .42, HL + .05, 'x', bev=.01)); [P.put('bumperF', 'black', can(.085, .03, s * .19, .42, HL + .05, 'x')) for s in (-1, 1)]
        for s in (-1, 1):
            P.put('bumperF', 'black', tube([[s * .50, .34, Z], [s * .50, .88, Z]], .036, 12)); P.put('body', 'black', block(.15, .05, 1.9, s * .95, .20, 0, .02, 3)); [P.put('body', 'black', tube([[s * .78, .24, z], [s * .93, .205, z]], .018, 8)) for z in (-.7, 0, .7)]; P.put('body', 'black', tube([[s * .64, y + .06, z] for z in np.linspace(-1.95, .16, 8)], .017, 8)); P.put('bumperF', 'black', can(.10, .09, s * .27, .72, Z + .02, 'z', .117)); P.put('bumperF', 'chrome', can(.04, .03, s * .27, .72, Z + .055, 'z', .10)); P.put('bumperF', 'lampF', dome(.036, s * .27, .72, Z + .055)); P.put('bumperF', 'lens', dome(.106, s * .27, .72, Z + .064, 1, .2))
        for k in range(9): P.put('body', 'black', block(1.28, .022, .055, 0, y + .06, -1.9 + k * .25, .008, 2))
        bt = top(.1); P.put('body', 'black', block(1.18, .085, .09, 0, bt + .055, .15, .018, 3)); [P.put('body', 'lampF', block(.085, .05, .012, -.49 + k * .109, bt + .055, .197, .006, 2)) for k in range(10)]
        P.put('body', 'black', tube([[.93, .98, .95], [.945, 1.12, .90], [.915, 1.35, .74], [.89, 1.66, .55]], .036, 14)); P.put('body', 'black', block(.13, .12, .15, .89, 1.72, .56, .035, 4)); P.put('body', 'rubber', bevel(lambda: bpy.ops.mesh.primitive_torus_add(major_radius=.325, minor_radius=.112, major_segments=44, minor_segments=14), 0, loc=(-.12, .80, -HL - .12), scale=(1, 1, 1.05))); P.put('body', 'trim', can(.235, .09, -.12, .80, -HL - .12, 'z', bev=.02)); [P.put('body', 'chrome', can(.013, .02, -.12 + np.cos(a) * .1, .80 + np.sin(a) * .1, -HL - .17, 'z', seg=6, bev=.002)) for a in np.arange(5) * 1.2566]
        P.put('body', 'canvas', block(.62, .25, .78, .18, y + .20, -1.35, .07, 5)); P.put('body', 'canvas', block(.50, .19, .48, -.32, y + .17, -.60, .06, 5)); [P.put('body', 'black', tube([[x, y + .07, z], [x * .97, y + .335, z], [x * .2 + .18, y + .34, z]], .008, 6)) for x, z in ((-.14, -1.2), (.50, -1.2), (-.14, -1.5), (.50, -1.5))]; [P.put('body', 'canvas', can(.085, .40, s * .66 - .1 * s, y + .17, -.15, 'z', bev=.02)) for s in (1,)]; [P.put('body', 'black', tube([[-.42, h, -HL - .035], [-.68, h, -HL - .035]], .011, 8)) for h in np.linspace(.45, 1.3, 6)]; [P.put('body', 'black', tube([[x, .40, -HL - .035], [x, 1.45, -HL - .03]], .012, 8)) for x in (-.42, -.68)]
    # ---- inside
    single = id in ('sahyadri', 'moti'); zs0 = -.16 if op else (max(w0, zr + .5) + w1) / 2 - .20; hip = (.30 if op else max(.215, min(B - .56, .48))); xs = [0] if single else [-.35, .35]; race = id in ('konkan', 'sahyadri', 'indra', 'arka', 'vayu'); head = (1.2 if op else float(ROOF(zs0 - .2)) - .055) - hip
    rec = float(np.clip(np.arccos(np.clip((head - .10) / .80, 0, 1)), .18, .62)); st = []
    def seat(x, y, z):
        ca, sa = np.cos(rec), np.sin(rec); q = y - hip + .02; r = z - zs0; u = ca * q - sa * r * -1 * -1; yb = ca * q - sa * r; zb = sa * q + ca * r; base = rbox(x, q + .035, r - .17, .225, .045, .245, .04); base = smin(base, rbox(np.abs(x) - .215, q + .005, r - .17, .032, .055, .23, .03), .04); back = rbox(x, yb - .27, zb + .065, .205 - .05 * clamp((yb - .3) * 3), .29, .035, .033); back = smin(back, rbox(np.abs(x) - .215, yb - .25, zb + .035, .03, .22, .055, .028), .04); hd = rbox(x, yb - .62, zb + .05, .125, .085, .042, .035); return smin(smin(base, back, .05), hd, .05)
    for x0 in xs: P.put('body', 'seat', simplify(arrays(solidify(lambda x, y, z: seat(x - x0, y, z), (x0 - .30, hip - .15, zs0 - .62), (x0 + .30, hip + .78, zs0 + .46), .021)), 1500))
    wz, wy, wx = zs0 + .50, hip + .36, (0 if single else -.35)
    if not op:
        dz = min(w1 + .02, zf - .08); f = lambda x, y, z: smin(smax(rbox(x, y - B + .11, z - dz - .12, cw[0] - .07, .10, .22, .06), -(z - dz + .05) * .6 + (B - .10 - y) * .8 - .1, .05), rbox(x, y - .30, z - dz + .14, .085, .22, .30, .04), .06); P.put('body', 'dash', simplify(arrays(solidify(f, (-.8, .05, dz - .5), (.8, B + .05, dz + .4), .024) ^ lim), 1800)); P.put('body', 'screen', block(.24, .11, .012, wx, B - .045, dz - .125, .006, 2, (-.25, 0, 0))); P.put('body', 'screen', block(.22, .13, .010, .0 if not single else .30, B - .10, dz - .135, .006, 2, (-.12, 0, 0)))
    P.put('body', 'black', block(1.2 if not op else .7, .02, 2.2 if not op else 1.5, 0, .165, zs0 + .25, .004, 1))
    if race and not op:
        rr = lambda z: float(ROOF(z)) - .060; hw = cw[1] - .075; zb = max(zr + .42, zs0 - .46); H = [[-cw[0] + .10, .22, zb], [-hw - .02, rr(zb) - .07, zb], [-hw + .07, rr(zb), zb], [hw - .07, rr(zb), zb], [hw + .02, rr(zb) - .07, zb], [cw[0] - .10, .22, zb]]; P.put('body', 'cage', tube(H, .019, 8)); za = w1 - (peak - B) * l1 + .02
        for s in (-1, 1): P.put('body', 'cage', tube([[s * hw, rr(zb) - .02, zb], [s * hw, rr(za) - .03, za], [s * (cw[0] - .11), B, w1 - .02], [s * (cw[0] - .11), .24, w1 - .02]], .019, 8)); P.put('body', 'cage', tube([[s * (cw[0] - .11), .55, zb], [s * (cw[0] - .11), .36, w1 - .05]], .017, 8))
        P.put('body', 'cage', tube([[-cw[0] + .12, .25, zb - .01], [hw - .05, rr(zb) - .03, zb - .01]], .016, 8))
    # steering wheel: its own node, turned by the game
    th = np.linspace(0, 2 * np.pi, 32, endpoint=False); rim = np.stack([np.cos(th) * .165, np.sin(th) * .155, th * 0], 1); SW = Parts(); SW.put('wheel', 'leather', tube(rim, .0165, 9, True)); [SW.put('wheel', 'trim', tube([[0, 0, .03], [np.cos(a) * .08, np.sin(a) * .08, .015], [np.cos(a) * .155, np.sin(a) * .147, 0]], [.013, .010, .010], 6)) for a in (0, np.pi, -np.pi / 2)]; SW.put('wheel', 'trim', can(.045, .03, 0, 0, .026, 'z', bev=.01)); SW.put('wheel', 'trim', tube([[0, 0, .03], [0, -.02, .28]], .018, 8))
    for (n, m), L in SW.items(): P[('steering', m)] = L
    if lift:
        for L in P.values():
            for i, (V, N, T) in enumerate(L): L[i] = (V + np.array([0, 0, 0], F), N, T)
    pz = float(skin([[0, .5, 0]], 'z', -1)[0, 2]); meta = dict(plateZ=pz, ax=c['ax'], track=tr, R=R, HL=HL, belt=B, lift=lift, plate=not c.get('brute'), hip=hip, recline=rec, seat=[wx, hip, zs0], wheelAt=[wx, wy, wz], single=single, open=bool(op), lampF=[fw - .17, fl - .04, HL - .1], lampR=[rw - .16, rl, -HL + .03], win=[w0, w1], peak=peak, wide=max(p[1] for p in c['wide']) + fe)
    return P, meta

STYLE = dict(chikki='multi', ghatrunner='mesh', konkan='five', sahyadri='proto', padmini='steel', deccan='turbine', vayu='five', arka='multi', moti='wire', indra='turbine', vidyut='mesh', gaur='brute'); WIDTH = dict(proto=.15, brute=.165, wire=.078, steel=.082)
def wheel(P, R, style):
    """Centre at the origin, axle along x, outer face at +x. One sector is described; the distance field repeats it."""
    w = WIDTH.get(style, .112); rr = R * (.60 if style == 'brute' else .66 if style in ('steel', 'wire') else .705); N = dict(mesh=12, five=5, proto=8, multi=10, turbine=9, wire=24, brute=8).get(style, 8); dish = w * (.30 if style == 'proto' else .42)
    def rim(x, y, z):
        r = np.hypot(y, z); th = np.arctan2(y, z); d = np.full_like(x, 1.); face = dish + (w * .86 - dish) * clamp((r - .2 * R) / (rr - .2 * R)) ** 1.7; sec = 2 * np.pi / N; fold = lambda t: (np.mod(t + sec / 2, sec) - sec / 2); k = clamp((r - .15 * R) / (rr - .15 * R))
        bar = lambda off, hw, hd: smax(np.abs(r * np.sin(np.clip(fold(th - off), -1.5, 1.5))) - hw, np.abs(x - face + hd) - hd, .008)
        if style == 'mesh': sp = smin(bar(.30 * k, .0075, .012), bar(-.30 * k, .0075, .012), .008)
        elif style == 'five': sp = smin(bar(.17 + .02 * k, .013, .016), bar(-.17 - .02 * k, .013, .016), .012)
        elif style == 'proto': sp = smin(bar(.20 * clamp(k * 2 - .8), .009 + .006 * (1 - k), .016), bar(-.20 * clamp(k * 2 - .8), .009 + .006 * (1 - k), .016), .01)
        elif style == 'turbine': sp = bar(.42 * k ** 1.3, .017 + .020 * k, .010 + .006 * (1 - k))
        elif style == 'brute': sp = bar(0, .030 - .008 * k, .024)
        elif style == 'steel': sp = np.abs(x - w * .30 - .10 * w * np.cos(k * 7)) - .004; hr = np.hypot(r - rr * .74, r * np.sin(np.clip(fold(th), -1.5, 1.5)) ) - R * .062; sp = smax(sp, -hr, .008)
        elif style == 'wire': sp = np.full_like(x, 1.)
        else: sp = bar(0, .0125 - .003 * k, .016)
        sp = np.maximum(sp, r - rr + .004); d = np.minimum(d, sp); hub = smax(r - R * (.085 if style == 'wire' else .185), np.abs(x - dish * .7) - dish * .55 - .006, .010); d = smin(d, hub, .016)
        if style not in ('wire', 'steel'):
            t5 = np.mod(th + np.pi / 5, np.pi * .4) - np.pi / 5; lug = np.hypot(r * np.cos(t5) - R * .125, r * np.sin(t5)); d = smax(d, -np.maximum(lug - .0115, dish * .72 - x), .003); d = np.minimum(d, np.maximum(np.maximum(lug - .0075, x - dish * 1.05), dish * .4 - x))
        if style == 'steel': d = smin(d, smax(ell(x - w * .42, y, z, .035, R * .30, R * .30), w * .40 - x, .006), .004)
        if style == 'brute': tb = np.mod(th + np.pi / 20, np.pi / 10) - np.pi / 20; d = np.minimum(d, np.maximum(np.hypot(r * np.cos(tb) - rr - .012, r * np.sin(tb)) - .009, np.abs(x - w * .96) - .012)); d = np.minimum(d, np.maximum(np.abs(r - rr - .010) - .016, np.abs(x - w * .93) - .008))
        return d
    P.put('rim', 'rim', simplify(solidify(rim, (-.03 if style != 'wire' else 0, -rr - .03, -rr - .03), (w + .03, rr + .03, rr + .03), .0046 if style == 'mesh' else .0052, raw=True), 5200 if style == 'mesh' else 3800, agg=2))
    b = w * .93; P.put('rim', 'rim', arrays(sharp(lathe([(rr + .008, -b), (rr + .008, -b + .008), (rr, -b + .012), (rr - .012, -b * .5), (rr - .020, -b * .1), (rr - .012, b * .35), (rr - .002, b - .016), (rr + .010, b - .010), (rr + .012, b), (rr + .006, b + .005), (rr - .003, b + .003), (rr - .007, b - .006), (rr - .012, b * .40), (rr - .026, -b * .1), (rr - .018, -b * .5), (rr - .005, -b)], 64).rotate((0, 90, 0)), 50)))
    if style == 'wire':
        for i in range(48): a = i * 2 * np.pi / 48; da = .55 if i % 2 else -.55; s = 1 if i % 4 < 2 else -.4; P.put('rim', 'rim', tube([[w * .30 * s + .01, np.cos(a + da) * R * .08, np.sin(a + da) * R * .08], [w * .1, np.cos(a) * rr * .97, np.sin(a) * rr * .97]], .0021, 4))
        P.put('rim', 'chrome', can(.030, .05, w * .62, 0, 0, 'x')); [P.put('rim', 'chrome', block(.014, .035, .016, w * .72, np.cos(a) * .035, np.sin(a) * .035, .005, 2, (a, 0, 0))) for a in (0, 2.094, 4.189)]
    P.put('lo', 'tyre', arrays(sharp(lathe([(rr, -w * .95), (R * .88, -w * 1.1), (R * .965, -w * .97), (R, -w * .62), (R, w * .62), (R * .965, w * .97), (R * .88, w * 1.1), (rr, w * .95)], 30).rotate((0, 90, 0)), 60)))
    hb = rr + .002; prof = [(hb, -w * .92), (hb + .012, -w * 1.0), (R * .80, -w * 1.11), (R * .90, -w * 1.10), (R * .955, -w * 1.0), (R * .985, -w * .86), (R, -w * .66)]; gr = [] if style == 'wire' else [-.34, .0, .34] if style != 'brute' else []
    for g in gr: prof += [(R, (g - .055) * w), (R - .009, (g - .04) * w), (R - .009, (g + .04) * w), (R, (g + .055) * w)]
    prof += [(r, -x) for r, x in prof[:7][::-1]]; prof += [(hb - .0, 0)]; tyre = lathe(prof, 72).rotate((0, 90, 0))
    cuts = []; n = 30 if style == 'brute' else 46; big = style == 'brute'
    for i in range(n):
        a = i * 2 * np.pi / n
        for s in (-1, 1): q = cube((-.5, -.5, -.5), (.5, .5, .5)).scale((w * (.78 if big else .36), .030 if big else .012, .019 if big else .0042)).rotate((0, s * (24 if big else 18), 0)).translate((s * w * (.66 if big else .80), R + (.002 if big else .001), 0)); cuts.append(q.rotate((np.degrees(a + (s * .5 * np.pi / n if s > 0 else 0)), 0, 0)))
    if style != 'wire': tyre = sub(tyre, *cuts)
    P.put('tyre', 'rubber', arrays(sharp(tyre, 34))); P.put('disc', 'disc', can(R * .50, .010, w * .12, 0, 0, 'x', seg=48, bev=.001)); P.put('disc', 'disc', can(R * .50, .010, w * .12 - .020, 0, 0, 'x', seg=48, bev=.001)); P.put('disc', 'black', can(R * .30, .032, w * .12 - .01, 0, 0, 'x', seg=32)); P.put('disc', 'trim', can(R * .15, .10, -.02, 0, 0, 'x'))
    if style in ('steel', 'wire'): P.put('disc', 'trim', can(R * .46, .05, w * -.02, 0, 0, 'x', seg=40, bev=.008)); return
    sh = -.045 if style == 'brute' else 0
    f = lambda x, y, z: smax(smax(np.abs(np.hypot(y, z) - R * .43) - R * .105, np.abs(np.arctan2(z, y)) * R * .43 - R * .24, .012), np.abs(x - w * .12 + .01) - .034, .012); P.put('caliper', 'caliper', simplify(arrays(sub(solidify(f, (-.06, .2 * R, -.35 * R), (.08, .6 * R, .35 * R), .006), cube((w * .12 - .026, 0, -1), (w * .12 + .006, R * .508, 1))).translate((sh, 0, 0))), 420))
def springs(P):
    """Suspension pieces at working size, posed by the game: A = wishbone (ball joint at 0, mounts at x = -.34), coil and damper of height 1."""
    for s in (-1, 1): P.put('arm', 'steel', tube([[0, 0, 0], [-.12, .004, s * .055], [-.34, 0, s * .15]], [.014, .013, .012], 8)); P.put('arm', 'black', can(.019, .045, -.34, 0, s * .15, 'z'))
    P.put('arm', 'chrome', dome(.022, 0, 0, 0)); a = np.linspace(0, 6.5 * 2 * np.pi, 150); P.put('coil', 'spring', tube(np.stack([np.cos(a), np.linspace(.04, .96, 150) * 25, np.sin(a)], 1) * [.046, .04, .046], .0065, 6)); P.put('damper', 'chrome', can(.011, 1, 0, .5, 0, 'y')); P.put('damper', 'trim', can(.024, .55, 0, .27, 0, 'y'))
def pick(m): V, N, T = m; u, inv = np.unique(T, return_inverse=True); return V[u], N[u], inv.reshape(-1, 3).astype(np.uint32)
def join(L): o = 0; V, N, T = [], [], []; [(V.append(v), N.append(n), T.append(t.astype(np.int64) + sum(len(x) for x in V[:-1]))) for v, n, t in L]; return np.concatenate(V), np.concatenate(N), np.concatenate(T)
def bake(P, lift, samples=40, dist=.7, ground=True):
    """Path-traced occlusion for every vertex of every part, all parts shading each other."""
    s = fresh(samples=samples); w = bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = dist; mt = bpy.data.materials.new('m'); mt.use_nodes = True; ob = {}; clear = bpy.data.materials.new('c'); clear.use_nodes = True; nt = clear.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); t = nt.nodes.new('ShaderNodeBsdfTransparent'); nt.links.new(t.outputs[0], o.inputs[0])
    for key, (V, N, T) in P.items():
        q = mesh('_'.join(key), V + np.array([0, lift, 0]), T, clear if key[1] in ('glass', 'lens', 'lensR') else mt); q.data.validate(); q.data.update(); a = q.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); q.data.color_attributes.active_color = q.data.color_attributes['AO']; q.data.normals_split_custom_set_from_vertices(N.tolist()); ob[key] = q
        if key[1] in ('glass', 'lens', 'lensR') or key[0] in ('steering', 'lo'): q.hide_render = True
    if ground: g = mesh('floor', [(-8, 0, -8), (8, 0, -8), (8, 0, 8), (-8, 0, 8)], [[0, 3, 2, 1]], mt)
    out = {}
    for key, q in ob.items():
        if q.hide_render: out[key] = np.ones(len(P[key][0]), F); continue
        bpy.ops.object.select_all(action='DESELECT'); q.select_set(True); bpy.context.view_layer.objects.active = q; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); c = np.empty(len(P[key][0]) * 4, F); q.data.color_attributes['AO'].data.foreach_get('color', c); out[key] = c[::4].copy()
    return out

def split(P, names): A = Parts(); [A.__setitem__(k, P.pop(k)) for k in list(P) if k[0] in names]; return A
if __name__ == '__main__':
    for id in sys.argv[1:] or CARS:
        t = time.time(); fresh(samples=8); P, meta = build(id, CARS[id]); Wh = Parts(); wheel(Wh, CARS[id]['R'], STYLE[id]); P[('lo', 'tyre')] = Wh.pop(('lo', 'tyre')); Lo = split(P, ('lo',)); springs(Wh); t1 = time.time() - t; J = {k: join(v) for k, v in P.items()}; ao = bake(J, CARS[id].get('lift', 0)); d = {}
        Wj = {k: join(v) for k, v in Wh.items()}; aw = {**bake({k: v for k, v in Wj.items() if k[0] in ('tyre', 'rim', 'disc')}, 0, ground=False, dist=.25), **{k: np.ones(len(v[0]), F) for k, v in Wj.items() if k[0] not in ('tyre', 'rim', 'disc')}}; J.update(Wj); ao.update(aw)
        for k, v in Lo.items(): J[k] = join(v); src = np.concatenate([J[q][0] for q in J if q[1] == 'paint' and q[0] in ('body', 'hood', 'bumperF', 'bumperR')]); sa = np.concatenate([ao[q] for q in J if q[1] == 'paint' and q[0] in ('body', 'hood', 'bumperF', 'bumperR')]); from scipy.spatial import cKDTree; ao[k] = sa[cKDTree(src).query(J[k][0], k=6)[1]].mean(1) if k[1] == 'paint' else np.ones(len(J[k][0]), F)
        for (n, m), (V, N, T) in J.items(): k = f'{n}@{m}'; d[k + '|p'] = V + (np.array([0, meta['lift'], 0], F) if n in ('body', 'hood', 'bumperF', 'bumperR', 'wing', 'lo') and m != 'tyre' else 0); d[k + '|n'] = N; d[k + '|i'] = T.astype(np.uint32); d[k + '|a'] = ao[(n, m)]
        np.savez_compressed(f'{OUT}/{id}.npz', meta=json.dumps(meta), **d); tri = {}; [tri.__setitem__(m, tri.get(m, 0) + len(J[(n, m)][2])) for n, m in J]; print(id, sum(tri.values()), 'tris', dict(sorted(tri.items(), key=lambda q: -q[1])), f'build {t1:.0f}s total {time.time() - t:.0f}s', flush=True)
