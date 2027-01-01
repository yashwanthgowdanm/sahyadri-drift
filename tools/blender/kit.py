"""The world kit: things that give way, houses grown by a shape grammar, temples, a tea stall, rocks and cliff slabs.
Grammar: lot -> wings -> storeys -> bays -> (door | window | shutter | niche | rail) + roof rule + yard clutter. Every seed is another house."""
import sys, json, time; from common import *; from shapes import *; from cars import Parts, tube, block, can, dome, simplify, bake, join, pick; from pack import Pack, ROOT
from shapely.geometry import Point
R = None
def rnd(a=0., b=1.): return a + (b - a) * R.random()
def chance(p): return R.random() < p
def choose(*o): return o[int(R.random() * len(o))]
def bx(x0, y0, z0, x1, y1, z1): return cube((min(x0, x1), min(y0, y1), min(z0, z1)), (max(x0, x1), max(y0, y1), max(z0, z1)))
def plate(pts, t):
    """A tilted slab from four corners (given anticlockwise seen from outside)."""
    P = np.array(pts, float); n = np.cross(P[1] - P[0], P[3] - P[0]); n /= np.linalg.norm(n); Q = np.concatenate([P, P - n * t]); return sharp(m3.Manifold.hull_points(Q))
def rotY(m, a): return m.rotate((0, a, 0))
def put(P, mat, *ms): [P.put('x', mat, m) for m in ms]

# ---------- facade rules: +z is the street side. Each returns (cuts, adds)
def window(P, x, y, z, w, h, style):
    t = .07; put(P, 'dark', bx(x - w / 2, y, z - .22, x + w / 2, y + h, z - .19)); put(P, 'wood', bx(x - w / 2 - t, y - t, z - .10, x + w / 2 + t, y, z + .05), bx(x - w / 2 - t, y + h, z - .10, x + w / 2 + t, y + h + t, z + .04), bx(x - w / 2 - t, y, z - .10, x - w / 2, y + h, z + .03), bx(x + w / 2, y, z - .10, x + w / 2 + t, y + h, z + .03))
    if style == 'bars': put(P, 'rust', *[cyl(.011, h, 'y', (x - w / 2 + w * (i + .5) / 6, y + h / 2, z - .06), 6) for i in range(6)]); put(P, 'wood', bx(x - w / 2, y + h * .5 - .02, z - .12, x + w / 2, y + h * .5 + .02, z - .06))
    elif style == 'shutter':
        for s in (-1, 1): a = rnd(25, 75) * s; m = bx(0, y, -.02, w / 2, y + h, .02) if s < 0 else bx(-w / 2, y, -.02, 0, y + h, .02); put(P, 'paintwood', rotY(m, -a if s < 0 else -a).translate((x + s * w / 2 * (1 if s > 0 else 1), 0, z + .03)))
        put(P, 'glow', bx(x - w / 2 + .03, y + .03, z - .185, x + w / 2 - .03, y + h - .03, z - .18))
    else: put(P, 'wood', bx(x - .02, y, z - .12, x + .02, y + h, z - .08), bx(x - w / 2, y + h * .62, z - .12, x + w / 2, y + h * .62 + .035, z - .08)); put(P, 'glow', bx(x - w / 2 + .03, y + .03, z - .185, x + w / 2 - .03, y + h - .03, z - .18))
    if chance(.5): put(P, 'conc', bx(x - w / 2 - .18, y + h + .12, z - .02, x + w / 2 + .18, y + h + .19, z + .38))
    return bx(x - w / 2, y, z - .18, x + w / 2, y + h, z + .2)
def door(P, x, y, z, w=.95, h=2.05):
    put(P, 'dark', bx(x - w / 2, y, z - .24, x + w / 2, y + h, z - .22)); put(P, 'wood', bx(x - w / 2 - .1, y, z - .1, x - w / 2, y + h + .1, z + .05), bx(x + w / 2, y, z - .1, x + w / 2 + .1, y + h + .1, z + .05), bx(x - w / 2, y + h, z - .1, x + w / 2, y + h + .1, z + .05)); a = rnd(8, 70); leaf = bx(0, y + .03, -.025, w / 2 - .01, y + h - .02, .025) + bx(.06, y + .2, -.03, w / 2 - .07, y + h * .45, .04) + bx(.06, y + h * .52, -.03, w / 2 - .07, y + h - .2, .04); put(P, 'paintwood', rotY(sharp(leaf), a).translate((x - w / 2, 0, z - .1)), rotY(sharp(leaf.mirror((1, 0, 0))), -rnd(0, 20)).translate((x + w / 2, 0, z - .1)))
    put(P, 'marigold', *[dome(.035, x - w / 2 + w * (i + .5) / 9, y + h + .04 - .16 * 4 * ((i + .5) / 9 - .5) ** 2 * -1 - .16, z + .09, seg=6) for i in range(9)]) if chance(.5) else None
    return bx(x - w / 2, y, z - .21, x + w / 2, y + h, z + .2)
def rollshutter(P, x, y, z, w, h): put(P, 'tin', *[bx(x - w / 2, y + i * .09, z - .12, x + w / 2, y + i * .09 + .07, z - .07 + .012 * (i % 2)) for i in range(int(h / .09 * rnd(.3, 1)), int(h / .09))]); put(P, 'dark', bx(x - w / 2, y, z - .9, x + w / 2, y + h, z - .88)); put(P, 'conc', bx(x - w / 2, y, z - .5, x + w / 2, y + .9, z - .15)); put(P, 'glow', bx(x - w * .4, y + h - .25, z - .8, x + w * .4, y + h - .2, z - .74)); return bx(x - w / 2, y, z - .86, x + w / 2, y + h, z + .2)
def railing(P, x0, x1, y, z, mat='wood'): n = max(2, int((x1 - x0) / .16)); put(P, mat, bx(x0, y + .88, z - .04, x1, y + .95, z + .04), bx(x0, y + .08, z - .03, x1, y + .13, z + .03), *[cyl(.017, .78, 'y', (x0 + (x1 - x0) * i / n, y + .5, z), 6) for i in range(n + 1)])

# ---------- roofs
def hip(P, w, d, y, pitch, over, mat='roof', gable=False, cx=0, cz=0):
    W, D = w / 2 + over, d / 2 + over; H = D * np.tan(pitch); e = W - (0 if gable else min(D, W * .9)); t = .09; A = lambda *p: [(x + cx, y + yy - over * np.tan(pitch) * 0, z + cz) for x, yy, z in p]
    put(P, mat, plate(A((-W, 0, D), (W, 0, D), (e, H, 0), (-e, H, 0)), t), plate(A((W, 0, -D), (-W, 0, -D), (-e, H, 0), (e, H, 0)), t))
    if gable: put(P, 'wall', prism(Polygon([(-d / 2, 0), (d / 2, 0), (0, d / 2 * np.tan(pitch))]), -.1, .1, 'x').translate((-w / 2 + .1 + cx, y + over * np.tan(pitch) - .16, cz)), prism(Polygon([(-d / 2, 0), (d / 2, 0), (0, d / 2 * np.tan(pitch))]), -.1, .1, 'x').translate((w / 2 - .1 + cx, y + over * np.tan(pitch) - .16, cz)))
    else: put(P, mat, plate(A((W, 0, D), (W, 0, -D), (e, H, 0), (e, H + 1e-3, 1e-3)), t), plate(A((-W, 0, -D), (-W, 0, D), (-e, H, 0), (-e, H + 1e-3, -1e-3)), t))
    rid = lambda a, b: put(P, 'ridge', tube([np.array(a) + (np.array(b) - np.array(a)) * i / 8 + [0, .02 + .012 * (i % 2), 0] for i in range(9)], .085, 6)); rid((-e + cx, y + H, cz), (e + cx, y + H, cz))
    if not gable: [rid((sx * W + cx, y, sz * D + cz), (sx * e + cx, y + H, cz)) for sx in (-1, 1) for sz in (-1, 1)]
    n = int(2 * W / .9); put(P, 'wood', *[sharp(m3.Manifold.cube((.07, .09, .6)).translate((-W + 2 * W * (i + .5) / n - .035 + cx, y - .17, sz * D + cz - (.6 if sz > 0 else 0)))) for i in range(n) for sz in (-1, 1)]); return H
def verandah(P, x0, x1, y0, h, z, depth, posts=True):
    W = .45; put(P, 'roof', plate([(x0 - W, h - .62, z + depth + .5), (x1 + W, h - .62, z + depth + .5), (x1 + W, h + .05, z), (x0 - W, h + .05, z)], .07)); n = max(2, int(round((x1 - x0) / 2.3)))
    for i in range(n + 1): x = x0 + .15 + (x1 - x0 - .3) * i / n; put(P, 'wood', block(.15, h - .75 - y0, .15, x, (h - .75 + y0) / 2, z + depth, .02, 1), block(.26, .10, .26, x, y0 + .12, z + depth, .02, 1), block(.5, .09, .13, x, h - .82, z + depth, .02, 1))
    put(P, 'wood', bx(x0, h - .78, z + depth - .06, x1, h - .66, z + depth + .06)); put(P, 'lat', bx(x0 - .2, y0 - .5, z, x1 + .2, y0, z + depth + .3)); [put(P, 'lat', bx(-.8, y0 - .5, z + depth + .3, .8, y0 - .17 * (i + 1), z + depth + .3 + .3 * (i + 1))) for i in range(2)]
def yard(P, w, d):
    z = d / 2 + 2.9
    if chance(.6): x = w * .3 * choose(-1, 1); put(P, 'wall2', block(.62, .5, .62, x, .0, z + .9, .03, 2), block(.46, .62, .46, x, .55, z + .9, .03, 2), block(.6, .1, .6, x, .9, z + .9, .02, 2)); put(P, 'leaf', *[dome(.11, x + rnd(-.13, .13), 1.07 + rnd(0, .25), z + .9 + rnd(-.13, .13), seg=6) for _ in range(9)])     # tulsi on its pedestal
    if chance(.5): x = -w / 2 - .5; put(P, 'blue', can(.29, .9, x, .25, d * .2, 'y', .29, 18, .02))
    if chance(.6): put(P, 'wood', *[cyl(rnd(.035, .06), rnd(.7, .95), 'x', (w / 2 + .6, -.05 + .095 * (i // 9), -d * .2 + .11 * (i % 9) + rnd(-.02, .02)), 6) for i in range(45)])
    if chance(.45): x = w * .36; put(P, 'rust', *[cyl(.02, 1.9, 'y', (x + s * 1.3, .6, z + .5), 6) for s in (-1, 1)]); [put(P, choose('wall', 'wall2', 'blue', 'red'), sharp(m3.Manifold.cube((.42, rnd(.5, .75), .012)).translate((x - 1.15 + i * .47, .8, z + .49)))) for i in range(5)]; put(P, 'rust', tube([[x - 1.3 + 2.6 * i / 8, 1.5 - .06 * np.sin(i / 8 * np.pi), z + .5] for i in range(9)], .006, 4))

def house(seed):
    global R; R = np.random.default_rng(seed); P = Parts(); kind = ['konkan', 'wada', 'shop', 'slab', 'konkan', 'hut', 'wada', 'shop', 'konkan', 'slab', 'hut', 'konkan'][seed % 12]; w = dict(konkan=rnd(7, 10.5), wada=rnd(8, 11), shop=rnd(5.5, 8.5), slab=rnd(6.5, 9), hut=rnd(4.8, 6.2))[kind]; d = dict(konkan=rnd(5.2, 6.6), wada=rnd(6, 7.5), shop=rnd(4.5, 6), slab=rnd(6, 8), hut=rnd(4, 4.8))[kind]; h = 2.85 if kind != 'hut' else 2.3; NF = 2 if kind == 'wada' or (kind == 'slab' and chance(.6)) else 1; T = h * NF; body = bx(-w / 2, -1.6, -d / 2, w / 2, T, d / 2); cuts = []; st = choose('bars', 'shutter', 'plain')
    wing = kind in ('konkan', 'slab') and chance(.45)
    if wing: ww, wd = w * .42, 2.6; body = body + bx(w / 2 - ww, -1.6, d / 2, w / 2, h, d / 2 + wd)
    put(P, 'lat', bx(-w / 2 - .28, -1.7, -d / 2 - .28, w / 2 + .28, -.02, d / 2 + .28)); n = max(3, int(w / 1.75)); bay = w / n
    for f in range(NF):
        y = h * f
        for i in range(n):
            x = -w / 2 + bay * (i + .5)
            if wing and f == 0 and x > w / 2 - ww - .2: continue
            if kind == 'shop' and f == 0: cuts.append(rollshutter(P, x, .05, d / 2, bay * .82, 2.25)); continue
            if f == 0 and i == n // 2 - (1 if wing else 0): cuts.append(door(P, x, .0, d / 2))
            elif kind == 'wada' and f == 1: cuts.append(door(P, x, y + .05, d / 2, .8, 1.9)) if i % 2 else cuts.append(window(P, x, y + .7, d / 2, .85, 1.15, 'shutter'))
            elif chance(.85): cuts.append(window(P, x, y + .9, d / 2, min(1.05, bay * .6), 1.05 if kind != 'hut' else .7, st))
        for s in (-1, 1): # the gable ends
            if chance(.7): g = window(Q := Parts(), 0, y + .95, 0, .8, .9, st); rot = lambda m: m; M = lambda v: np.stack([s * v[:, 2], v[:, 1], -s * v[:, 0]], 1); [P.put(k[0], k[1], ((M(V) + np.array([s * w / 2, 0, 0], F)).astype(F), M(N).astype(F), T_)) for k, L in Q.items() for V, N, T_ in L]; cuts.append(bx(s * (w / 2 - .18), y + .95, -.4, s * (w / 2 + .2), y + 1.85, .4))
    put(P, 'wall', sub(body, *cuts)); put(P, 'wall2', bx(-w / 2 - .02, -.02, d / 2 - .02, w / 2 + .02, .45, d / 2 + .02) - m3.Manifold.batch_boolean(cuts, m3.OpType.Add)) if kind != 'shop' else None
    if kind in ('konkan', 'hut'): hip(P, w, d, T - .32, .56 if kind == 'konkan' else .68, .85, 'roof', chance(.35)); verandah(P, -w / 2, w / 2 - (ww if wing else 0), 0, h - .15, d / 2, 2.0 if kind == 'konkan' else 1.3)
    if kind == 'konkan' and wing: hip(P, ww, wd + 1, h - .3, .5, .5, 'roof', False, w / 2 - ww / 2, d / 2 + wd / 2)
    if kind == 'wada': hip(P, w, d, T - .25, .5, .95); put(P, 'wood', bx(-w / 2, h - .08, d / 2, w / 2, h + .03, d / 2 + 1.25), *[block(.14, h - .1, .14, x, (h - .1) / 2, d / 2 + 1.15, .02, 1) for x in np.linspace(-w / 2 + .1, w / 2 - .1, 5)], *[block(.12, h - .5, .12, x, h + (h - .5) / 2, d / 2 + 1.15, .02, 1) for x in np.linspace(-w / 2 + .1, w / 2 - .1, 5)]); railing(P, -w / 2, w / 2, h, d / 2 + 1.15); put(P, 'roof', plate([(-w / 2 - .5, T - .62, d / 2 + 1.7), (w / 2 + .5, T - .62, d / 2 + 1.7), (w / 2 + .5, T - .05, d / 2 + .1), (-w / 2 - .5, T - .05, d / 2 + .1)], .07)); put(P, 'lat', bx(-w / 2, -.5, d / 2, w / 2, 0, d / 2 + 1.4))
    if kind == 'shop': put(P, 'tin', plate([(-w / 2 - .2, 2.35, d / 2 + 1.9), (w / 2 + .2, 2.35, d / 2 + 1.9), (w / 2 + .2, 2.85, d / 2), (-w / 2 - .2, 2.85, d / 2)], .04)); put(P, 'board', bx(-w / 2 + .1, 2.95, d / 2 + .02, w / 2 - .1, 3.75, d / 2 + .12)); put(P, 'conc', bx(-w / 2 - .15, T, -d / 2 - .15, w / 2 + .15, T + .16, d / 2 + .15), bx(-w / 2 - .1, T, d / 2 - .1, w / 2 + .1, T + 1.0, d / 2 + .05), bx(-w / 2 - .3, -.5, d / 2, w / 2 + .3, 0, d / 2 + 1.6)); put(P, 'rust', *[cyl(.03, 2.4, 'y', (x, 1.2, d / 2 + 1.8), 6) for x in (-w / 2, w / 2)])
    if kind == 'slab': put(P, 'conc', bx(-w / 2 - .45, T, -d / 2 - .45, w / 2 + .45, T + .16, d / 2 + .7)); railing(P, -w / 2, w / 2, T + .1, d / 2 + .3, 'conc'); put(P, 'black', can(.55, 1.05, w * .25, T + .75, -d * .2, 'y', .5, 20, .06), can(.2, .12, w * .25, T + 1.33, -d * .2, 'y', .18, 14, .02)); put(P, 'rust', *[cyl(.012, .9, 'y', (x + dx, T + .5, -d / 2 + .2 + dz), 5) for x in (-w / 2 + .2, w / 2 - .2) for dx in (0, .12) for dz in (0, .12)]); put(P, 'conc', bx(-.9, -.4, d / 2, .9, 0, d / 2 + .9), bx(-1.1, 2.3, d / 2, 1.1, 2.42, d / 2 + 1.1))
    if kind == 'slab' and wing: put(P, 'conc', bx(w / 2 - ww - .3, h, d / 2, w / 2 + .3, h + .14, d / 2 + wd + .3)); cuts
    if kind != 'shop' and kind != 'slab' or chance(.4): yard(P, w, d + (2.0 if kind != 'wada' else .6))
    put(P, 'bulb', dome(.05, .9, 2.15, d / 2 + .18, seg=8)); put(P, 'rust', can(.10, .05, .9, 2.21, d / 2 + .18, 'y', .03, 12, .004)); return P, dict(w=w, d=d, kind=kind, board=[w - .2, .8, 3.35, d / 2 + .125] if kind == 'shop' else None, lamp=[.9, 2.15, d / 2 + .18])

def temple(seed):
    """Plinth, pillared porch, star-plan tower of stacked courses, ribbed stone and brass pot."""
    global R; R = np.random.default_rng(seed + 50); P = Parts(); k = [1, .82, 1.25][seed]; put(P, 'lat', bx(-2.5 * k, -2, -2.3 * k, 2.5 * k, .35, 3.1 * k), bx(-2.2 * k, .3, -2.05 * k, 2.2 * k, .65, 2.8 * k), *[bx(-.9 * k, -1.5, 3.0 * k, .9 * k, .65 - .17 * (i + 1), 3.05 * k + .3 * (i + 1)) for i in range(3)])
    star = lambda r, n=8, a=.0: unary_union([Polygon([(r * np.cos(t + b) * 1.18, r * np.sin(t + b) * 1.18) for t in np.pi / 4 + np.arange(4) * np.pi / 2]) for b in np.arange(n // 4 + 1) * np.pi / 2 / (n // 4 + 1)]); base = 1.28 * k; y = .65; ring = lambda p, a, b: prism(p, a, b, 'y').translate((0, 0, -.55 * k)); H = 2.1 * k
    put(P, 'wall', sub(ring(star(base), y, y + H), bx(-.5 * k, y, -.2, .5 * k, y + 1.65 * k, 2)), *[ring(star(base + .10), y + q, y + q + .10) for q in (0, .18, H * .5, H - .22, H - .02)]); put(P, 'dark', bx(-.5 * k, y, -.55 * k + .5, .5 * k, y + 1.65 * k, -.55 * k + .52)); put(P, 'glow', bx(-.16, y + .35, -.55 * k + .53, .16, y + .75, -.55 * k + .56)); y += H; n = 15; TH = 3.6 * k
    for i in range(n): u = i / n; r = base * ((1 - u ** 1.7) * .80 + .24); hh = TH / n; put(P, 'wall2' if i % 2 == 0 else 'wall', ring(star(r + (.06 if i % 2 == 0 else 0)), y + u * TH, y + u * TH + hh + .01))
    y += TH; am = []; 
    for i in range(18): a = i * 2 * np.pi / 18; am.append(dome(.13 * k, np.cos(a) * .30 * k, y + .10 * k, -.55 * k + np.sin(a) * .30 * k, 1, 1, 8))
    put(P, 'wall', can(.34 * k, .2 * k, 0, y + .1 * k, -.55 * k, 'y', bev=.03), *am); g = lambda *pr: lathe([(r * k, h * k) for r, h in pr], 20).rotate((-90, 0, 0)).translate((0, y + .2 * k, -.55 * k)); put(P, 'brass', g((0, 0), (.10, 0), (.08, .05), (.19, .16), (.20, .26), (.10, .36), (.06, .40), (.11, .45), (.03, .60), (.0, .72)))
    for x in (-1.25, -.55, .55, 1.25): [put(P, 'wall', block(.24 * k, .28, .24 * k, x * k, .8, z * k, .02, 2), can(.095 * k, 1.35 * k, x * k, .9 + .68 * k, z * k, 'y', .085 * k, 12, .005), block(.26 * k, .2, .26 * k, x * k, .95 + 1.38 * k, z * k, .03, 2), block(.42 * k, .10, .34 * k, x * k, 1.08 + 1.42 * k, z * k, .03, 2)) for z in ((2.35,) if abs(x) < 1 else (2.35, 1.25))]
    top = 1.15 + 1.45 * k; put(P, 'wall2', bx(-1.75 * k, top, .5 * k, 1.75 * k, top + .18, 2.75 * k), bx(-1.55 * k, top + .18, .5 * k, 1.55 * k, top + .36, 2.55 * k), bx(-1.3 * k, top + .36, .5 * k, 1.3 * k, top + .52, 2.3 * k)); put(P, 'brass', dome(.14, 0, 1.0 + 1.3 * k, 2.2 * k, 1.1, seg=14), cyl(.008, .5, 'y', (0, 1.35 + 1.3 * k, 2.2 * k), 6)); put(P, 'marigold', *[dome(.05, -1.25 * k + 2.5 * k * i / 24, top - .12 - .28 * np.sin((i / 24 * 4 % 1) * np.pi), 2.62 * k, seg=6) for i in range(25)])
    # lamp tower
    x = 3.1 * k; prof = lathe([(0, 0), (.52, 0), (.52, .3), (.38, .4), (.24, 3.4 * k), (.34, 3.5 * k), (.10, 3.9 * k), (0, 3.95 * k)], 10).rotate((-90, 0, 0)).translate((x, 0, 2.2 * k)); put(P, 'stone', prof, bx(x - .7, -1.5, 2.2 * k - .7, x + .7, .05, 2.2 * k + .7)); [put(P, 'stone', block(.10, .07, .26, x + np.cos(a) * (.42 - .05 * q), .9 + q * .55 * k, 2.2 * k + np.sin(a) * (.42 - .05 * q), .01, 1, (0, -a + np.pi / 2, 0))) or put(P, 'bulb', dome(.028, x + np.cos(a) * (.47 - .05 * q), .97 + q * .55 * k, 2.2 * k + np.sin(a) * (.47 - .05 * q), seg=6)) for q in range(5) for a in np.arange(6) * np.pi / 3 + q * .5]
    return P, dict(w=5 * k, d=5.4 * k, kind='temple', flag=[0, y + 1.0 * k, -.55 * k], lamp=[0, 1.3, 1.0 * k])
def stall():
    global R; R = np.random.default_rng(5); P = Parts(); put(P, 'blue', bx(-2.2, 0, -1.55, 2.2, 2.45, -1.45), bx(-2.25, 0, -1.5, -2.15, 2.45, .85)); put(P, 'blue', block(4.4, .95, .5, 0, .475, .95, .02, 1)); put(P, 'wood', block(4.55, .05, .66, 0, .98, .95, .015, 2), *[block(4.2, .035, .26, 0, yy, -1.3, .01, 1) for yy in (1.0, 1.45, 1.9)], *[cyl(.05, 2.7, 'y', (x, 1.33, z), 8) for x, z in ((-2.2, 2.1), (2.2, 2.1), (2.2, -1.5))]); n = 46
    z0, z1 = -1.75, 2.55; roof = []; xs = np.linspace(-2.5, 2.5, n * 2 + 1); V = np.array([(x, 2.92 - (z - z0) * .13 + .018 * np.cos(i * np.pi), z) for z in (z0, z1) for i, x in enumerate(xs)], F); m = len(xs); i = np.arange(m - 1); T = np.concatenate([np.stack([i, i + m, i + 1], 1), np.stack([i + 1, i + m, i + m + 1], 1)]); N = np.tile(np.array([[0, .99, .13]], F), (len(V), 1)); N[:, 0] = np.tile(np.sin(np.arange(m) * np.pi + np.pi / 2) * .0, 2); put(P, 'tin', (V, N, T.astype(np.uint32)), (V - np.array([0, .01, 0], F), -N, T[:, ::-1].astype(np.uint32)))
    for cx in (-1.1, 1.3): put(P, 'wood', block(1.9, .05, .30, cx, .46, 2.95, .012, 2), *[block(.05, .45, .26, cx + s * .8, .22, 2.95, .01, 1) for s in (-1, 1)])
    kettle = lathe([(0, 0), (.15, 0), (.19, .06), (.19, .16), (.13, .25), (.09, .27), (.02, .30), (.02, .33), (0, .34)], 24).rotate((-90, 0, 0)); put(P, 'chrome', kettle.translate((.8, 1.06, .95)), tube([[.97, 1.14, .95], [1.07, 1.2, .95], [1.12, 1.3, .95]], [.022, .016, .012], 8), tube([[.66, 1.30, .95], [.7, 1.45, .95], [.9, 1.45, .95], [.94, 1.30, .95]], .01, 6), can(.17, .22, 1.4, 1.12, .9, 'y', .15, 22, .01), can(.11, .16, 1.75, 1.09, .95, 'y', .10, 18, .01)); put(P, 'black', can(.16, .05, .8, 1.03, .95, 'y', bev=.01))
    put(P, 'jar', *[can(.085, .24, -1.8 + i * .24, 1.13, .98, 'y', .08, 14, .02) for i in range(6)]); put(P, 'red', *[can(.088, .04, -1.8 + i * .24, 1.27, .98, 'y', .088, 14, .01) for i in range(6)], *[can(.035, .22, -1.9 + i * .1, 1.57, -1.28, 'y', .03, 8, .01) for i in range(0, 38, 2)]); put(P, 'marigold', *[can(.035, .22, -1.9 + i * .1, 1.57, -1.28, 'y', .03, 8, .01) for i in range(1, 38, 2)]); put(P, 'glass', *[can(.027, .075, -.35 + .09 * (i % 5), 1.045, .85 + .09 * (i // 5), 'y', .032, 10, .003) for i in range(15)]); put(P, 'leaf', *[tube([[1.95, 2.2, 1.6], [1.95 + .12 * np.cos(a), 1.95, 1.6 + .12 * np.sin(a)], [1.95 + .09 * np.cos(a), 1.7, 1.6 + .09 * np.sin(a)]], [.012, .022, .008], 6) for a in np.arange(12) * .52])
    put(P, 'bulb', dome(.055, 0, 2.12, .7, seg=12)); put(P, 'black', can(.05, .07, 0, 2.20, .7, 'y', .02, 10, .004), cyl(.006, .45, 'y', (0, 2.45, .7), 4)); return P, dict(w=4.6, d=4.6, kind='stall', board=[4.2, .72, 2.55, 2.58], lamp=[0, 2.12, .7])

# ---------- things that give way (origin at the middle of their box; the same half sizes as src/sim/props.ts)
def props():
    O = {}
    P = Parts(); c = lambda a, b, r0, r1: lathe([(0, a), (r0, a), (r1, b), (0, b)], 28).rotate((-90, 0, 0)).translate((0, -.36, 0)); rr = lambda y: .145 - (y - .04) * .16; put(P, 'black', block(.34, .045, .34, 0, -.337, 0, .02, 2)); [put(P, m, c(a, b, rr(a), rr(b))) for a, b, m in ((.04, .26, 'orange'), (.26, .40, 'white'), (.40, .52, 'orange'), (.52, .61, 'white'), (.61, .72, 'orange'))]; O['cone'] = P
    P = Parts(); put(P, 'white', block(.11, .56, .05, 0, -.22, 0, .02, 2), block(.11, .22, .05, 0, .39, 0, .02, 2)); put(P, 'black', block(.112, .2, .052, 0, .17, 0, .012, 2)); put(P, 'red', block(.06, .12, .056, 0, .17, 0, .008, 2)); O['post'] = P
    P = Parts(); hx, hy, hz = .24, .17, .33; put(P, 'red', block(hx * 2, .02, hz * 2, 0, -hy + .01, 0, .005, 1), *[block(hx * 2, .06, .018, 0, y, s * (hz - .01), .006, 1) for s in (-1, 1) for y in (-.11, -.01, .13)], *[block(.018, .06, hz * 2, s * (hx - .01), y, 0, .006, 1) for s in (-1, 1) for y in (-.11, -.01, .13)], *[block(.035, hy * 2, .035, sx * (hx - .02), 0, sz * (hz - .02), .006, 1) for sx in (-1, 1) for sz in (-1, 1)]); [put(P, 'bottle', sharp(lathe([(0, -.14), (.033, -.14), (.033, .05), (.013, .11), (.013, .16), (0, .16)], 7).rotate((-90, 0, 0)), 50).translate((-.165 + .11 * i, 0, -.26 + .104 * j))) for i in range(4) for j in range(6)]; O['crate'] = P
    P = Parts(); pr = lambda a, b: lathe([(0, a), (.275, a), (.275, b), (0, b)], 32).rotate((-90, 0, 0)).translate((0, -.44, 0)); [put(P, m, pr(a, b)) for a, b, m in ((0, .18, 'yellow'), (.18, .36, 'black'), (.36, .54, 'yellow'), (.54, .72, 'black'), (.72, .88, 'yellow'))]; put(P, 'yellow', *[bevelRing(.278, .012, y) for y in (-.42, -.14, .14, .43)]); put(P, 'rust', can(.255, .012, 0, .432, 0, 'y', bev=.002)); O['drum'] = P
    P = Parts(); [put(P, 'white' if (i + j) % 2 else 'red', block(.25, .17, .025, -.625 + .25 * i, y, z, .004, 1)) for j, (y, z) in enumerate(((.34, .03), (.04, .09), (.34, -.03))) for i in range(6)]; put(P, 'wood', *[block(.05, 1.0, .05, sx * .62, -.02, sz * .10, .01, 1, (-sz * .20, 0, 0)) for sx in (-1, 1) for sz in (-1, 1)], *[block(.04, .04, .36, sx * .62, -.33, 0, .008, 1) for sx in (-1, 1)]); O['trestle'] = P
    P = Parts(); put(P, 'rust', cyl(.028, 1.44, 'y', (0, 0, -.03), 10)); put(P, 'yellow', block(.72, .72, .02, 0, .36, 0, .01, 2)); ch = Polygon([(-.25, .28), (-.03, .28), (.24, 0), (-.03, -.28), (-.25, -.28), (.02, 0)]); put(P, 'black', prism(ch, .008, .014, 'z').translate((0, .36, 0))); put(P, 'black', prism(Polygon([(-.34, -.34), (.34, -.34), (.34, .34), (-.34, .34)], [[(-.315, -.315), (.315, -.315), (.315, .315), (-.315, .315)]]), .008, .013, 'z').translate((0, .36, 0))); O['sign'] = P
    return O
def bevelRing(R0, r, y): return tube([[np.cos(a) * R0, y, np.sin(a) * R0] for a in np.linspace(0, 2 * np.pi, 28, endpoint=False)], r, 6, True)

# ---------- rock
def noise3(seed):
    r = np.random.default_rng(seed); G = r.random((32, 32, 32)).astype(F)
    def n(x, y, z): i, j, k = (np.floor(a).astype(int) for a in (x, y, z)); u, v, w = x - i, y - j, z - k; s = lambda t: t * t * (3 - 2 * t); u, v, w = s(u), s(v), s(w); g = lambda a, b, c: G[(i + a) % 32, (j + b) % 32, (k + c) % 32]; L = lambda c: (g(0, 0, c) * (1 - u) + g(1, 0, c) * u) * (1 - v) + (g(0, 1, c) * (1 - u) + g(1, 1, c) * u) * v; return L(0) * (1 - w) + L(1) * w - .5
    return n
def rocks():
    O = {}
    for i in range(6):   # boulders: a chipped solid, flats cut by random planes, worn edges
        r = np.random.default_rng(i + 3); n = noise3(i); D = r.normal(size=(11, 3)); D /= np.linalg.norm(D, axis=1)[:, None]; h = r.uniform(.62, .98, 11); sx, sy, sz = r.uniform(.85, 1.25), r.uniform(.6, .9), r.uniform(.85, 1.2)
        def f(x, y, z): X, Y, Z = x / sx, y / sy, z / sz; d = np.sqrt(X * X + Y * Y + Z * Z) - 1.02; [d := smax(d, X * a + Y * b + Z * c - q, .10) for (a, b, c), q in zip(D, h)]; return (d + n(X * 2.2, Y * 2.2, Z * 2.2) * .16 + n(X * 6, Y * 6, Z * 6) * .05 + n(X * 15, Y * 15, Z * 15) * .022 + .03 * np.abs(n(X * 3 + 9, Y * 5, Z * 3)) ** .5 * -1) * .6
        m = solidify(f, (-1.4, -1.2, -1.4), (1.4, 1.2, 1.4), .045, raw=True); P = Parts(); P.put('hi', 'rock', simplify(m, 1100)); P.put('lo', 'rock', simplify(m, 130, agg=7)); O[f'rock{i}'] = P
    for i in range(4):   # cliff slabs, 9 m wide: basalt steps with columns, ledges that catch grass
        n = noise3(i + 20); r = np.random.default_rng(i + 40); ph = r.random(8) * 9
        def f(x, y, z):
            lay = y / 2.1 + .35 * n(x * .25, 3.3, z * .2) * 2; s = lay - np.floor(lay); L = np.floor(lay); step = .55 * np.sin(L * 2.4 + ph[0]) + .9 * n(x * .33, L * 1.7, 1.); col = np.abs(((x + 1.3 * n(x * .6, L * 3.1, 2.) + L * .4) / .85) % 1 - .5) * 2; crack = .20 * np.clip((col - .86) / .14, 0, 1); ledge = .34 * clamp((s - .82) / .18); d = z - (1.5 + step * .8 - y * .10) + crack + ledge + n(x * 1.1, y * 1.1, z * 1.1) * .5 + n(x * 3.1, y * 3.1, z * 3.1) * .18 + n(x * 8, y * 8, z * 8) * .07; fall = np.maximum(np.abs(x) - 4.3 + .8 * n(1., y * .5, z), 0); d = np.maximum(d, (fall * 1.0 - .9) + z * .6 + .0); d = smax(d, y - 6.4 - n(x * .5, 1., z * .5) * 2, .4); return np.maximum(np.maximum(d, -2.4 - z), -1.9 - y) * .62
        m = solidify(f, (-5.2, -2.1, -2.6), (5.2, 7.9, 3.9), .11, raw=True); V, N, T = m; keep = (V[T].mean(1)[:, 2] > -2.2) & (V[T].mean(1)[:, 1] > -1.8); m = pick((V, N, T[keep])); P = Parts(); P.put('hi', 'rock', simplify(m, 3400)); P.put('lo', 'rock', simplify(m, 420, agg=7)); O[f'cliff{i}'] = P
    return O

def bakeAll(P, dist, ground=True):
    J = {k: join(v) for k, v in P.items()}; out = {}
    for n in {k[0] for k in J}: q = {k: v for k, v in J.items() if k[0] == n}; out.update(bake(q, 0, 32, dist, ground))
    return J, out
if __name__ == '__main__':
    K = Pack(1 / 2000); K.head['kit'] = {}; t0 = time.time(); only = sys.argv[1:]; prev = {}
    def emit(name, P, meta, dist, ground=True):
        t = time.time(); J, ao = bakeAll(P, dist, ground); nodes = {}
        for k, (V, N, T) in J.items(): nodes.setdefault(k[0], {})[k[1]] = K.part(V, N, T, ao[k])
        K.head['kit'][name] = dict(meta=meta, parts=nodes); prev[name] = (J, ao); print(name, meta and meta.get('kind', ''), sum(len(v[2]) for v in J.values()), 'tris', f'{time.time() - t:.0f}s', flush=True)
    want = lambda n: not only or any(n.startswith(o) for o in only)
    fresh(samples=8)
    if want('house'):
        for i in range(14): fresh(samples=8); P, m = house(i); emit(f'house{i}', P, m, 2.2)
    if want('temple'):
        for i in range(3): fresh(samples=8); P, m = temple(i); emit(f'temple{i}', P, m, 2.0)
    if want('stall'): fresh(samples=8); P, m = stall(); emit('stall', P, m, 1.4)
    if want('prop'):
        fresh(samples=8); [emit(k, P, None, .35, False) for k, P in props().items()]
    if want('rock'): [emit(k, P, None, 1.0 if 'rock' in k else 2.2, False) for k, P in rocks().items()]
    import pickle; pickle.dump(prev, open(f'{TMP}/kit.pkl', 'wb'))
    if not only: a, b = K.save(f'{ROOT}/public/kit/world.pak'); print(f'{a >> 10} kB, {b >> 10} kB zipped, {time.time() - t0:.0f}s')
