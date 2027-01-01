"""Shared helpers for the Blender build scripts (run with plain python, bpy from pip)."""
import os, numpy as np, bpy, OpenEXR
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TMP = os.environ.get('BAKE_TMP', '/tmp/bake'); os.makedirs(TMP, exist_ok=True)

def fresh(engine='CYCLES', samples=32):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = engine; s.cycles.samples = samples; s.cycles.device = 'CPU'; s.cycles.use_denoising = False; s.view_settings.view_transform = 'Raw'; s.render.film_transparent = False; return s

def mesh(name, verts, faces, mat=None, colors=None, smooth=True):
    m = bpy.data.meshes.new(name); verts = np.asarray(verts, np.float32); faces = np.asarray(faces, np.int32); k = faces.shape[1]
    m.vertices.add(len(verts)); m.vertices.foreach_set('co', verts.ravel()); m.loops.add(faces.size); m.loops.foreach_set('vertex_index', faces.ravel()); m.polygons.add(len(faces)); m.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32)); m.update(calc_edges=True)
    m.polygons.foreach_set('use_smooth', np.full(len(faces), smooth))
    if colors is not None: a = m.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); c = np.ones((len(verts), 4), np.float32); c[:, :3] = colors; a.data.foreach_set('color', c.ravel())
    if mat: m.materials.append(mat)
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o

def grid_faces(n, m):
    i = np.arange((n - 1) * (m - 1)); r, c = i // (m - 1), i % (m - 1); a = r * m + c; return np.stack([a, a + 1, a + m + 1, a + m], 1)

def material(name, color=None, attr=None, rough=.9, vary=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = 0
    if attr: a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = attr; src = a.outputs['Color']
    else: a = nt.nodes.new('ShaderNodeRGB'); a.outputs[0].default_value = (*color, 1); src = a.outputs[0]
    if vary:
        oi = nt.nodes.new('ShaderNodeObjectInfo'); h = nt.nodes.new('ShaderNodeHueSaturation'); r1 = nt.nodes.new('ShaderNodeMapRange'); r1.inputs['To Min'].default_value = 1 - vary; r1.inputs['To Max'].default_value = 1 + vary; nt.links.new(oi.outputs['Random'], r1.inputs['Value']); nt.links.new(r1.outputs[0], h.inputs['Value'])
        r2 = nt.nodes.new('ShaderNodeMapRange'); r2.inputs['To Min'].default_value = .5 - vary * .06; r2.inputs['To Max'].default_value = .5 + vary * .06; mt = nt.nodes.new('ShaderNodeMath'); mt.operation = 'FRACT'; mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = 17.3; nt.links.new(oi.outputs['Random'], mu.inputs[0]); nt.links.new(mu.outputs[0], mt.inputs[0]); nt.links.new(mt.outputs[0], r2.inputs['Value']); nt.links.new(r2.outputs[0], h.inputs['Hue']); nt.links.new(src, h.inputs['Color']); src = h.outputs[0]
    nt.links.new(src, b.inputs['Base Color']); return m

def ortho(size, res, res_y=None):
    c = bpy.data.cameras.new('cam'); c.type = 'ORTHO'; c.ortho_scale = size; c.clip_end = 100; o = bpy.data.objects.new('cam', c); o.location = (0, 0, 20); s = bpy.context.scene; s.collection.objects.link(o); s.camera = o; s.render.resolution_x = res; s.render.resolution_y = res_y or res; s.render.resolution_percentage = 100; return o

def passes(path):
    """Render and read back albedo, normal, height, AO and alpha as numpy arrays (image rows top to bottom)."""
    s = bpy.context.scene; v = bpy.context.view_layer; v.use_pass_diffuse_color = v.use_pass_normal = v.use_pass_z = v.use_pass_ambient_occlusion = True
    i = s.render.image_settings
    try: i.media_type = 'MULTI_LAYER_IMAGE'
    except Exception: pass
    i.file_format = 'OPEN_EXR_MULTILAYER'; i.color_depth = '32'; i.exr_codec = 'ZIP'; s.render.filepath = path; bpy.ops.render.render(write_still=True)
    f = OpenEXR.File(path if os.path.exists(path) else path + '.exr', separate_channels=True); ch = {k: np.array(c.pixels, np.float32) for q in f.parts for k, c in q.channels.items()}; g = lambda n, cs: np.stack([next(v for k, v in ch.items() if f'.{n}.{c}' in k) for c in cs], -1)
    keys = list(ch); nm = lambda *o: next(n for n in o if any(f'.{n}.' in k for k in keys)); return dict(col=g(nm('DiffCol', 'Diffuse Color'), 'RGB'), nor=g(nm('Normal'), 'XYZ'), z=g(nm('Depth', 'Z'), [next(k.split('.')[-1] for k in keys if '.Depth.' in k or '.Z.' in k)])[..., 0], ao=g(nm('AO', 'Ambient Occlusion'), 'RGB')[..., 0], a=g('Combined', 'A')[..., 0])

# ---- noise that tiles by construction
def fnoise(n, beta=2., lo=1, hi=1e9, seed=0, sx=1., sy=1.):
    """Fractal noise from the frequency domain: periodic, mean 0, std 1."""
    r = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n; X, Y = np.meshgrid(f * sx, f * sy); k = np.hypot(X, Y); amp = np.where((k >= lo) & (k <= hi), np.maximum(k, 1) ** (-beta / 2), 0); z = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) * amp).real; return ((z - z.mean()) / z.std()).astype(np.float32)
def worley(n, cells, seed=0, warp=None, k=2, jitter=1., sx=1, sy=1):
    """Distances to the nearest k points and the id of the nearest; cells may be (nx, ny)."""
    from scipy.spatial import cKDTree
    r = np.random.default_rng(seed); cx, cy = cells if isinstance(cells, tuple) else (cells, cells); gx, gy = np.meshgrid(np.arange(cx), np.arange(cy)); P = np.stack([(gx.ravel() + .5 + (r.random(cx * cy) - .5) * jitter) / cx, (gy.ravel() + .5 + (r.random(cx * cy) - .5) * jitter) / cy], 1) % 1; S = np.array([cx, cy], float) / max(cx, cy); t = cKDTree(P * S, boxsize=S); u = (np.arange(n) + .5) / n; X, Y = np.meshgrid(u, u)
    if warp is not None: X = X + warp[0]; Y = Y + warp[1]
    d, i = t.query(np.stack([(X % 1) * S[0], (Y % 1) * S[1]], -1).reshape(-1, 2), k=k, workers=-1); return d.reshape(n, n, k).astype(np.float32) * max(cx, cy), i.reshape(n, n, k)[..., 0], r
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t)[..., None] if np.ndim(a) == 1 or np.ndim(b) == 1 or (np.ndim(a) == 3 and np.ndim(t) == 2) else t; return np.asarray(a) * (1 - t) + np.asarray(b) * t
def rgb(*c): return np.array(c, np.float32)
