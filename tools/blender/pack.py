"""Packs baked models into small binary files the game reads directly.
Layout: uint32 header length, JSON header, then per part: int16 xyz+pad (x 1/scale m), int8 normal xyz + shade, optional uint8 rgb/rough + metal/glow, optional int8 bone ids/weights, uint16 indices. Gzipped; the game unzips."""
import sys, os, json, gzip, glob; import numpy as np
from scipy.spatial import cKDTree
F = np.float32; HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '../..'); 
# material: linear-ish colour (sqrt stored), roughness, metalness, glow
SOLID = dict(black=(.012, .012, .013, .55, 0, 0), liner=(.022, .022, .025, .92, 0, 0), trim=(.022, .023, .026, .36, .25, 0), chrome=(.72, .73, .74, .14, 1, 0), mirror=(.85, .87, .9, .03, 1, 0), seat=(.028, .028, .032, .86, 0, 0), dash=(.016, .016, .017, .74, 0, 0), screen=(.01, .05, .09, .2, 0, .9), leather=(.05, .022, .010, .58, 0, 0), cage=(.42, .43, .45, .3, .4, 0), flap=(.24, .015, .012, .6, 0, 0), canvas=(.13, .105, .055, .92, 0, 0), rubber=(.013, .013, .0135, .88, 0, 0), disc=(.30, .29, .28, .32, 1, 0), caliper=(.55, .18, .02, .4, .1, 0), steel=(.05, .05, .055, .45, .5, 0), spring=(.62, .40, .03, .4, .1, 0))
class Pack:
    def __init__(s, scale=1 / 8000): s.B = bytearray(); s.scale = scale; s.head = dict(scale=scale)
    def add(s, a): 
        while len(s.B) % 4: s.B.append(0)
        o = len(s.B); s.B += a.tobytes(); return [o, int(a.size)]
    def part(s, V, N, T, A, col=None, skin=None, uv=None):
        V, N, T, A, col, skin, uv = compact(V, N, T, A, col, skin, uv); assert len(V) < 65536, len(V); P = np.zeros((len(V), 4), np.int16); P[:, :3] = np.clip(np.round(V / s.scale), -32767, 32767); n = np.zeros((len(V), 4), np.int8); n[:, :3] = np.round(np.clip(N, -1, 1) * 127); n[:, 3] = np.round(np.clip(A, 0, 1) * 127); d = dict(p=s.add(P), n=s.add(n), i=s.add(T.astype(np.uint16)))
        if col is not None: d['c'] = s.add(np.round(np.clip(col, 0, 1) * 255).astype(np.uint8))
        if skin is not None: d['s'] = s.add(skin.astype(np.uint8))
        if uv is not None: d['u'] = s.add(np.round(np.clip(uv, -8, 8) * 4095).astype(np.int16))
        return d
    def save(s, path): h = json.dumps(s.head, separators=(',', ':')).encode(); h += b' ' * (-(len(h)) % 4); raw = np.uint32(len(h)).tobytes() + h + bytes(s.B); os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'wb').write(gzip.compress(raw, 9, mtime=0)); return len(raw), os.path.getsize(path)
def compact(V, N, T, A, col, skin, uv):
    """Order triangles for the vertex cache, drop unused vertices."""
    T = np.asarray(T, np.int64); u, inv = np.unique(T, return_inverse=True); inv = inv.reshape(-1, 3); first = np.full(len(u), 1 << 60); c = V[u][inv].mean(1); k = np.lexsort((np.round(c[:, 0] / .05), np.round(c[:, 1] / .05), np.round(c[:, 2] / .05))); inv = inv[k]; f = inv.ravel(); _, fi = np.unique(f, return_index=True); order = f[np.sort(fi)]; rank = np.empty(len(u), np.int64); rank[order] = np.arange(len(u)); g = lambda a: None if a is None else a[u][order]; return V[u][order], N[u][order], rank[inv], A[u][order], g(col), g(skin), g(uv)
def solid(m): c = SOLID[m]; return np.array([c[0] ** .5, c[1] ** .5, c[2] ** .5, c[3], c[4], c[5], 0, 0], F)
def joined(L): o = np.cumsum([0] + [len(x[0]) for x in L[:-1]]); return [np.concatenate([x[0] for x in L]), np.concatenate([x[1] for x in L]), np.concatenate([x[2].astype(np.int64) + k for x, k in zip(L, o)]), np.concatenate([x[3] for x in L]), None if L[0][4] is None else np.concatenate([x[4] for x in L])]
OWN = ('paint', 'glass', 'lens', 'lensR', 'lampF', 'lampR', 'lampT', 'rim')
def coarse(L, n, flat=False):
    from cars import simplify
    V, N, T, A, C = joined(L); v, nn, t = simplify((V, N, T), n, agg=9); _, i = cKDTree(V + N * .01).query(v + nn * .01, workers=-1); return v, nn, t, A[i], None if C is None else C[i]
def cars(ids):
    lo = Pack(); lo.head['cars'] = {}; tot = 0
    for id in ids:
        d = np.load(f'/tmp/bake/cars/{id}.npz'); meta = json.loads(str(d['meta'])); G = {}
        for k in sorted({k[:-2] for k in d.files if '|' in k}):
            n, m = k.split('@'); own = m in OWN
            if n == 'lo': continue
            V = d[k + '|p']; G.setdefault((n, m if own else 'solid'), []).append((V, d[k + '|n'], d[k + '|i'], d[k + '|a'], None if own else np.tile(solid(m), (len(V), 1))))
        hi = Pack(); hi.head.update(meta=meta, parts={}); [hi.head['parts'].setdefault(n, {}).__setitem__(m, hi.part(*joined(L))) for (n, m), L in G.items()]; a, b = hi.save(f'{ROOT}/public/cars/{id}.pak'); tot += b
        P = {}; body = ('body', 'hood', 'bumperF', 'bumperR', 'wing'); near = lambda m: [x for (n, q), L in G.items() if q == m and n in body for x in L]
        skip = lambda L: [x for x in L]  # everything that shows from outside
        low = lambda m: [(d[f'lo@{m}|p'], d[f'lo@{m}|n'], d[f'lo@{m}|i'], d[f'lo@{m}|a'], None)] if f'lo@{m}|p' in d.files else []; P['paint'] = joined(low('paint') + [coarse([(d[f'{n}@paint|p'], d[f'{n}@paint|n'], d[f'{n}@paint|i'], d[f'{n}@paint|a'], None)], 300) for n in ('wing',) if f'{n}@paint|p' in d.files]); out = []
        for k in sorted({k[:-2] for k in d.files if '|' in k}):
            n, m = k.split('@')
            if n in body and m in ('black', 'trim', 'chrome', 'cage', 'flap', 'canvas', 'rubber', 'mirror', 'leather', 'seat'): out.append((d[k + '|p'], d[k + '|n'], d[k + '|i'], d[k + '|a'], np.tile(solid(m), (len(d[k + '|p']), 1))))
        nt = sum(len(x[2]) for x in out); P['solid'] = coarse(out, 1900); [P.__setitem__(m, coarse(near(m), c)) for m, c in (('lampF', 220), ('lampR', 160)) if near(m)]
        if low('glass') or near('glass'): P['glass'] = joined(low('glass') or [coarse(near('glass'), 200)])
        for m in ('lens', 'lensR'):
            if near(m): P[m] = coarse(near(m), 120)
        w = [(*[d[f'lo@tyre|{q}'] for q in 'pnia'], np.tile(solid('rubber'), (len(d['lo@tyre|p']), 1)))]
        for n, c in (('rim', 900), ('disc', 110)):
            for (q, m), L in G.items():
                if q == n: V, N, T, A, C = coarse(L, c if m in ('solid', 'rim') else 60); w.append((V, N, T, A, C if C is not None else np.tile(np.array([0, 0, 0, 0, 0, 0, 1, 0], F), (len(V), 1))))
        P['wheel'] = joined(w); lo.head['cars'][id] = dict(meta=meta, parts={m: lo.part(*x) for m, x in P.items()}); print(id, f'hi {sum(len(x[2]) for L in G.values() for x in L)} tris {a >> 10}/{b >> 10} kB', 'lo', {m: len(x[2]) for m, x in P.items()}, flush=True)
    a, b = lo.save(f'{ROOT}/public/cars/all.pak'); print('lo', a >> 10, b >> 10, 'kB; hi total', tot >> 10)
if __name__ == '__main__':
    sys.path.insert(0, HERE); ids = list(json.load(open(f'{HERE}/cars.json'))); cars([i for i in ids if os.path.exists(f'/tmp/bake/cars/{i}.npz')])
