"""Surfaces. Each tile is built as real geometry (relief, stones, leaves, blades), then photographed from above by Cycles:
colour, normal, height and path-traced cavity shade. Output: public/tex/<name>_c.webp and <name>_d.webp"""
import sys, time; from common import *; from PIL import Image
N = 1024; OUT = os.path.join(ROOT, 'public', 'tex'); os.makedirs(OUT, exist_ok=True)

def relief(size, h, col, n=N):
    """Height field (metres) as a mesh one cell wider than the tile on every side, so shade wraps round."""
    p = 48; H = np.pad(h, p, mode='wrap'); C = np.pad(col, ((p, p), (p, p), (0, 0)), mode='wrap'); m = H.shape[0]; u = (np.arange(m) - p + .5) / n * size - size / 2; X, Y = np.meshgrid(u, -u); return mesh('ground', np.stack([X, Y, H], -1).reshape(-1, 3), grid_faces(m, m)[:, ::-1], material('g', attr='Col'), C.reshape(-1, 3))
def scatter(protos, count, size, seed, scale, z, tilt=.3, flat=1.):
    r = np.random.default_rng(seed); col = bpy.context.scene.collection
    for i in range(count):
        x, y = (r.random(2) - .5) * size; s = scale(r); e = ((r.random() - .5) * tilt * 2, (r.random() - .5) * tilt * 2, r.random() * 6.283); src = protos[r.integers(len(protos))]; zz = z(x, y, s, r)
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                if abs(x + ox) < size * .5 + s * 1.3 and abs(y + oy) < size * .5 + s * 1.3: o = bpy.data.objects.new('i', src.data); o.location = (x + ox, y + oy, zz); o.rotation_euler = e; o.scale = (s, s, s * flat); col.objects.link(o)
def hide(p): [bpy.context.scene.collection.objects.unlink(o) for o in p]; return p
def stone(seed, mat):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=.5); o = bpy.context.object; r = np.random.default_rng(seed); v = np.array([x.co for x in o.data.vertices]); pl = r.standard_normal((9, 3)); pl /= np.linalg.norm(pl, axis=1)[:, None]; d = .30 + .16 * r.random(9)
    for n, k in zip(pl, d): q = v @ n; v -= np.maximum(q - k, 0)[:, None] * n * .92
    v *= 1 + .05 * np.sin(v @ (r.standard_normal((3, 1)) * 9)); v *= (1, .7 + .4 * r.random(), .62); o.data.vertices.foreach_set('co', v.ravel()); o.data.materials.append(mat); o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); return o
def leaf(seed, mat, curl=.5):
    r = np.random.default_rng(seed); a, b = 14, 7; u = np.linspace(0, 1, a); w = .24 * np.sin(np.pi * u ** .8) ** .9 + .004; V = []; 
    for i, t in enumerate(u):
        for q in np.linspace(-1, 1, b): x = t - .5; y = q * w[i]; V.append((x, y, .10 * curl * (q * q) + .16 * curl * (t - .5) ** 2 * 2 + .018 * np.sin(t * 9 + q * 3 + seed)))
    return mesh('leaf', V, grid_faces(a, b), mat)
def blade(seed, mat):
    r = np.random.default_rng(seed); a = 7; V = []; bend = .5 + r.random() * .9
    for t in np.linspace(0, 1, a): ang = bend * t; x = np.sin(ang) * t; z = np.cos(ang) * t; w = .022 * (1 - t) ** .6 + .002; V += [(x, -w, z), (x, 0, z - .006), (x, w, z)]
    return mesh('blade', V, grid_faces(a, 3), mat)

def asphalt():
    d, i, r = worley(N, 104, 1); d2, i2, r2 = worley(N, 190, 2); big = fnoise(N, 2.2, 1, 40, 3); pick = r.random(104 * 104)[i]; rr = .36 + .16 * r.random(104 * 104)[i]; st = ss(0, .24, rr - d[..., 0]) * (pick > .22); fine = ss(0, .2, .42 - d2[..., 0]) * .45; wear = ss(-1, 1.2, big); h = np.maximum(st * (.7 + .3 * pick), fine * .6) * .0032 + big * .0006; tone = .10 + .17 * r.random(104 * 104)[i] ** 1.5; warm = (r.random(104 * 104)[i] - .5) * .05
    c = mix(rgb(.040, .039, .038), rgb(.075, .073, .070), fine); s = np.stack([tone + warm, tone + warm * .3, tone - warm], -1); c = mix(c, s, st * (.45 + .4 * wear)); return 1.2, h, c, lambda: None, (.80, .14)
def soil():
    b = fnoise(N, 2.4, 1, 300, 5); m = fnoise(N, 1.6, 6, 400, 6); h = b * .012 + m * .003; c = mix(rgb(.150, .066, .034), rgb(.335, .170, .092), ss(-1.6, 1.6, b + m * .7)); S = 2.6
    def obj():
        mats = [material(f's{k}', c, vary=.35) for k, c in enumerate([(.30, .19, .13), (.20, .17, .15), (.36, .27, .20), (.24, .11, .07)])]; P = hide([stone(k, mats[k % 4]) for k in range(10)]); H = lambda x, y: h[int((.5 - y / S) * N) % N, int((x / S + .5) * N) % N]; scatter(P, 2600, S, 1, lambda r: .010 + .030 * r.random() ** 3, lambda x, y, s, r: H(x, y) + s * .06, 1.2); scatter(P, 90, S, 2, lambda r: .04 + .07 * r.random() ** 2, lambda x, y, s, r: H(x, y) + s * .02, .5); tw = material('tw', (.16, .10, .06), vary=.3); L = hide([leaf(k, tw) for k in range(3)]); scatter(L, 120, S, 3, lambda r: .03 + .03 * r.random(), lambda x, y, s, r: H(x, y) + .006, .4)
    return S, h, c, obj, (.88, .08)
def litter():
    b = fnoise(N, 2.2, 1, 200, 11); h = b * .016; moss = ss(.3, 1.2, fnoise(N, 2.4, 2, 90, 12)); c = mix(mix(rgb(.030, .020, .012), rgb(.085, .055, .030), ss(-1, 1, b)), rgb(.045, .085, .016), moss * .9); S = 2.4
    def obj():
        H = lambda x, y: h[int((.5 - y / S) * N) % N, int((x / S + .5) * N) % N]; cols = [(.21, .105, .035), (.145, .080, .036), (.29, .17, .055), (.10, .060, .035), (.34, .215, .07), (.10, .12, .03), (.23, .07, .03)]; L = hide([leaf(k, material(f'l{k}', cols[k % 7], vary=.4), .4 + .5 * (k % 3)) for k in range(14)]); scatter(L, 3000, S, 4, lambda r: .07 + .09 * r.random(), lambda x, y, s, r: H(x, y) + .004 + .03 * r.random(), .42); tw = material('tw', (.11, .075, .045), vary=.3); T = []
        for k in range(4): bpy.ops.mesh.primitive_cylinder_add(vertices=7, radius=.018, depth=1, rotation=(0, 1.5708, 0)); o = bpy.context.object; bpy.ops.object.transform_apply(); o.data.materials.append(tw); T.append(o)
        hide(T); scatter(T, 130, S, 5, lambda r: .10 + .22 * r.random(), lambda x, y, s, r: H(x, y) + .032, .12)
    return S, h, c, obj, (.82, .1)
def grass():
    b = fnoise(N, 2.2, 1, 120, 21); h = b * .012; c = mix(rgb(.045, .040, .016), rgb(.11, .075, .035), ss(-1, 1, b)); S = 2.2; dry = fnoise(N, 2.4, 1, 20, 22)
    def obj():
        g = [blade(k, material(f'g{k}', col, vary=.35)) for k, col in enumerate([(.085, .165, .022), (.115, .210, .030), (.150, .240, .038), (.095, .150, .025), (.205, .245, .060), (.34, .30, .11)])]; hide(g); H = lambda x, y: h[int((.5 - y / S) * N) % N, int((x / S + .5) * N) % N]; scatter(g[:4], 21000, S, 6, lambda r: .07 + .10 * r.random(), lambda x, y, s, r: H(x, y) - .005, .35); scatter(g[3:], 5200, S, 7, lambda r: .07 + .12 * r.random(), lambda x, y, s, r: H(x, y) - .005, .5)
    return S, h, c, obj, (.8, .1)
def laterite():
    w = (fnoise(N, 2.4, 2, 60, 31) * .012, fnoise(N, 2.4, 2, 60, 32) * .012); d, i, r = worley(N, 58, 33, w); e, j, q = worley(N, 120, 34, w); big = fnoise(N, 2.3, 1, 60, 35); f = fnoise(N, 1.5, 20, 480, 36); pit = ss(.50, .22, d[..., 0]) * (r.random(58 * 58)[i] > .35); pit2 = ss(.46, .2, e[..., 0]) * (q.random(120 * 120)[j] > .55); vein = 1 - np.abs(fnoise(N, 2.2, 2, 60, 37)); vein = ss(.72, .98, vein)
    h = big * .030 - pit * .034 - pit2 * .012 + vein * .012 + f * .0022; c = mix(rgb(.235, .075, .034), rgb(.455, .185, .085), ss(-1.5, 1.5, big + f * .5)); c = mix(c, rgb(.56, .34, .19), vein * .55); c = mix(c, rgb(.10, .035, .020), np.clip(pit * .75 + pit2 * .5, 0, 1)); c = mix(c, rgb(.075, .085, .030), ss(.7, 1.6, fnoise(N, 2.3, 1, 40, 38)) * .8); return 3.2, h, c, lambda: None, (.84, .1)
def basalt():
    u = (np.arange(N) + .5) / N; X, Y = np.meshgrid(u, u); wy = fnoise(N, 2.6, 1, 24, 41) * .016; w = (fnoise(N, 2.3, 3, 90, 42) * .007, wy + fnoise(N, 2.3, 3, 90, 43) * .005); d, i, r = worley(N, (7, 12), 44, w, 2, .85); edge = ss(.0, .10, d[..., 1] - d[..., 0]); K = 84; nx, ny = (r.random((K, 2)) - .5).T; off = r.random(K); crag = fnoise(N, 2.1, 3, 400, 45); fr = 1 - np.abs(fnoise(N, 2.0, 5, 200, 46)); d2, i2, r2 = worley(N, (22, 34), 47, w, 2, .95); ed2 = ss(0, .14, d2[..., 1] - d2[..., 0]); off2 = r2.random(22 * 34)[i2]
    lay = np.sin((Y + wy * 1.2) * 2 * np.pi * 6) * .5 + .5; h = off[i] * .17 * edge + off2 * .05 * ed2 + crag * .022 + ss(.55, 1, fr) * -.016 + lay * .05; c = mix(rgb(.034, .033, .036), rgb(.150, .138, .124), ss(-.2, 1.2, off[i] * .5 + off2 * .35 + crag * .16)); c = mix(c, rgb(.020, .019, .020), (1 - edge) * .75); c = mix(c, rgb(.215, .115, .060), ss(.6, 1.7, fnoise(N, 2.3, 1, 40, 48)) * .6); c = mix(c, rgb(.085, .115, .032), ss(.55, 1.4, fnoise(N, 2.2, 1, 90, 49) + lay * .5 - .2) * .75); c = mix(c, rgb(.30, .30, .27), ss(1.5, 2.2, fnoise(N, 1.6, 10, 200, 50)) * .5); return 5.5, h, c, lambda: None, (.70, .2)
def masonry():
    u = np.arange(N) / N; X, Y = np.meshgrid(u, u); w = fnoise(N, 2.2, 3, 90, 61) * .004; rows = 8; y = (Y + w) * rows; ry = np.floor(y).astype(int) % rows; r = np.random.default_rng(62); h = np.zeros((N, N)); c = np.zeros((N, N, 3)); f = fnoise(N, 1.9, 4, 480, 63)
    for k in range(rows):
        n = [4, 5, 4, 5, 5, 4, 5, 4][k]; cuts = np.sort((np.arange(n) + r.random(n) * .5 + r.random()) / n % 1); m = ry == k; x = (X + w) % 1; j = np.searchsorted(cuts, x) % n; a = cuts[j - 1]; b = cuts[j]; L = (b - a) % 1; t = ((x - a) % 1); dx = np.minimum(t, L - t) * 3.2; fy = y % 1; dy = np.minimum(fy, 1 - fy) * 3.2 / rows; e = np.minimum(dx, dy); cor = np.hypot(np.maximum(.03 - dx, 0), np.maximum(.03 - dy, 0)); body = ss(.008, .035, e - cor * .5); s = r.random(n)[j]; hh = body * (.045 + .035 * s) + f * .005 * body; cc = mix(rgb(.095, .088, .082), rgb(.270, .235, .195), np.clip(s * .8 + f * .12 + .1, 0, 1)); cc = mix(rgb(.19, .165, .135) * 1., cc, body); h = np.where(m, hh, h); c = np.where(m[..., None], cc, c)
    c = mix(c, rgb(.060, .080, .026), ss(.7, 1.5, fnoise(N, 2.3, 1, 60, 64)) * .8); return 3.2, h, c, lambda: None, (.82, .12)
def plaster():
    b = fnoise(N, 2.3, 1, 60, 71); f = fnoise(N, 1.3, 30, 500, 72); cr = 1 - np.abs(fnoise(N, 2.2, 2, 40, 73)); crack = ss(.992, 1., cr) * ss(0, 1, fnoise(N, 2.3, 1, 8, 74)); st = fnoise(N, 2., 1, 300, 75, sx=1, sy=9); peel = ss(1.05, 1.15, fnoise(N, 2.2, 1, 60, 76)); h = b * .003 + f * .0007 - crack * .008 - peel * .006; c = mix(rgb(.50, .475, .43), rgb(.70, .68, .63), ss(-1.5, 1.5, b)); c = c * (1 - .42 * ss(.2, 1.8, st))[..., None]; c = mix(c, rgb(.33, .24, .17), peel * .8); c = mix(c, rgb(.10, .09, .08), crack * .8); c = mix(c, rgb(.115, .125, .070), ss(1., 2., fnoise(N, 2.2, 1, 50, 77)) * .6); return 2.6, h, c, lambda: None, (.84, .08)
def tiles():
    u = np.arange(N) / N; X, Y = np.meshgrid(u, u); nx, ny = 10, 6; r = np.random.default_rng(81); ry = np.floor(Y * ny).astype(int) % ny; fy = Y * ny % 1; x = X * nx + (ry % 2) * .5; ix = np.floor(x).astype(int) % nx; fx = x % 1; s = r.random((ny, nx))[ry, ix]; t = r.random((ny, nx))[ry, ix]; wave = .5 - .5 * np.cos(fx * 4 * np.pi); roll = ss(.0, .09, fx) * ss(1, .91, fx); f = fnoise(N, 1.6, 10, 480, 82); h = (1 - fy) * 0 + fy * .038 + wave * .020 * roll + roll * .010 + (t - .5) * .008 + f * .0008; lip = ss(.985, .93, fy); h = h * (.3 + .7 * lip); c = mix(rgb(.255, .070, .030), rgb(.480, .165, .070), np.clip(s * .8 + f * .08 + .1, 0, 1)); c = c * (.45 + .55 * lip * (.55 + .45 * roll))[..., None]; c = mix(c, rgb(.050, .055, .028), ss(.4, 1.5, fnoise(N, 2.2, 1, 90, 83) + (1 - fy) * .4 - .3) * .75); return 2.4, h, c, lambda: None, (.78, .12)
def bark():
    w = fnoise(N, 2.4, 1, 30, 91) * .012; d, i, r = worley(N, (26, 7), 92, (w, fnoise(N, 2.3, 2, 60, 93) * .03), 2, .9); e = d[..., 1] - d[..., 0]; pl = ss(.02, .28, e); s = r.random(182)[i]; f = fnoise(N, 1.8, 6, 480, 94, sx=.35, sy=2.2); h = pl * (.018 + .012 * s) + f * .0022; c = mix(rgb(.030, .022, .016), mix(rgb(.110, .085, .062), rgb(.215, .180, .140), s), pl) * (1 + .12 * f)[..., None]; c = mix(c, rgb(.075, .100, .035), ss(.9, 1.7, fnoise(N, 2.3, 1, 40, 95)) * .7); return 1.4, h, np.clip(c, 0, 1), lambda: None, (.86, .08)

ALL = dict(asphalt=asphalt, soil=soil, litter=litter, grass=grass, laterite=laterite, basalt=basalt, masonry=masonry, plaster=plaster, tiles=tiles, bark=bark)
for name in sys.argv[1:] or ALL:
    t = time.time(); s = fresh(samples=48); size, h, col, obj, (r0, r1) = ALL[name](); h = h - h.min(); relief(size, h, np.clip(col, 0, 1)); obj(); ortho(size, N); w = bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = size * .09
    try: w.light_settings.ao_factor = 1
    except Exception: pass
    p = passes(os.path.join(TMP, f'{name}.exr')); z = 20 - p['z']; z = np.clip((z - np.percentile(z, .2)) / (np.percentile(z, 99.8) - np.percentile(z, .2)), 0, 1); nx, ny = p['nor'][..., 0], p['nor'][..., 1]; depth = float(np.percentile(20 - p['z'], 99.8) - np.percentile(20 - p['z'], .2)); ao = np.clip(p['ao'], 0, 1); lum = p['col'].mean(-1)
    q = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); rough = np.clip(r0 + r1 * (1 - z) - .1 * (lum - lum.mean()) / (lum.std() + 1e-3) * .2, 0, 1)
    Image.fromarray(q(np.sqrt(np.clip(p['col'], 0, 1)))).save(f'{OUT}/{name}_c.webp', quality=88, method=6); Image.fromarray(q(np.concatenate([np.stack([nx * .5 + .5, ny * .5 + .5, z], -1), np.stack([rough, ao, rough * 0 + .5], -1)], 1))).save(f'{OUT}/{name}_d.webp', quality=90, method=6)
    print(f'{name}: {size} m, relief {depth * 100:.1f} cm, {time.time() - t:.0f}s, colour {os.path.getsize(f"{OUT}/{name}_c.webp") // 1024} kB, detail {os.path.getsize(f"{OUT}/{name}_d.webp") // 1024} kB', flush=True)
