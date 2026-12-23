#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA / Film-Reference Blender 5.3 generator (v2) for the Extra 330SC 3D aerobatic RC plane
in OmegaSim (img/autos/rcflug_stunt/).

v2 pre-fixes:
  - Un-mirrored dual-flank fuselage livery (top half = left flank +x, bottom half = right flank -x) so EXTRA 330SC / D-EXSC read left-to-right on BOTH sides
  - Contoured pilot seat (backrest, side bolsters, headrest, harness), flat matte coaming & canopy sill frame
  - Exposed carbon 3D aileron/elevator control horns on oversized beveled control surfaces
  - Clean brushed-aluminum ogive spinner + 2-blade wide carbon 3D prop + motion-blur propDisk

Usage:
  blender.exe --background --python tools/blender_rcflug_stunt.py -- [proof_dir]
"""
import json
import math
import os
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import cycles_utils
import vorschau_bilder

OUT_DIR = os.path.join(REPO, "img", "autos", "rcflug_stunt")
PROOF_DIR = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 1 else None

SPAN = 9.20
HALF_SPAN = SPAN * 0.5
PROP_HUB = (0.0, 0.14, 3.06)
PROP_R = 1.38
MAIN_NABE = (1.18, -1.24, 0.96)
MAIN_R = 0.28
MAIN_B = 0.16
TAIL_NABE = (0.0, -0.22, -4.16)
TAIL_R = 0.12
TAIL_B = 0.08
MAX_VERTS_PER_PART = 65535


def to_bl(p):
    return Vector((-float(p[0]), float(p[2]), float(p[1])))


def _load_font(size):
    for fp in (r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\seguisb.ttf"):
        if os.path.isfile(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _fbm(h, w, freqs=(4, 12, 32), seed=33):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp, tot = 0.5, 0.0
    yy = np.arange(h, dtype=np.float32)
    xx = np.arange(w, dtype=np.float32)
    for f in freqs:
        g = rng.random((f, f), dtype=np.float32)
        fy, fx = yy * (f / h), xx * (f / w)
        yi, xi = np.floor(fy).astype(np.int32), np.floor(fx).astype(np.int32)
        ty, tx = fy - yi, fx - xi
        sy, sx = ty * ty * (3.0 - 2.0 * ty), tx * tx * (3.0 - 2.0 * tx)
        y0, y1 = yi % f, (yi + 1) % f
        x0, x1 = xi % f, (xi + 1) % f
        a = g[np.ix_(y0, x0)] + (g[np.ix_(y0, x1)] - g[np.ix_(y0, x0)]) * sx[None, :]
        b = g[np.ix_(y1, x0)] + (g[np.ix_(y1, x1)] - g[np.ix_(y1, x0)]) * sx[None, :]
        acc += (a + (b - a) * sy[:, None]) * amp
        tot += amp
        amp *= 0.5
    return acc / max(tot, 1e-6)


def naca_0012(n_half=10, thickness=0.125):
    t = thickness
    pts_u, pts_l = [], []
    for i in range(n_half + 1):
        x = 0.5 * (1.0 - math.cos(math.pi * i / n_half))
        yt = 5.0 * t * (0.2969 * math.sqrt(max(0.0, x)) - 0.1260 * x - 0.3516 * x**2 + 0.2843 * x**3 - 0.1036 * x**4)
        pts_u.append((x, yt))
        pts_l.append((x, -yt))
    return pts_u, pts_l


def tile_uv(ix, iy, u, v):
    return ((ix + 0.03 + 0.94 * u) * 0.25, 1.0 - (iy + 0.03 + 0.94 * v) * 0.25)


# ---------------- Procedural PBR Textures ----------------

def _draw_stunt_flank(im, nose_left=True):
    W, H = im.size
    dr = ImageDraw.Draw(im)

    def fx(u_tail):
        t = (1.0 - u_tail) if nose_left else u_tail
        return int(round(t * W))

    def poly(pts, fill):
        dr.polygon([(fx(u), int(v * H)) for u, v in pts], fill=fill)

    def line(p0, p1, fill, width):
        dr.line([(fx(p0[0]), int(p0[1] * H)), (fx(p1[0]), int(p1[1] * H))], fill=fill, width=width)

    # Sunburst rays radiating from cowling (u_tail=1.0)
    for k in range(6):
        v0 = k / 5.5
        col = (246, 204, 24) if k % 2 == 0 else (208, 26, 30)
        poly([(1.0, 0.48), (0.0, v0 - 0.07), (0.0, v0 + 0.055)], col)
    # Metallic blue upper turtledeck + lower belly + crisp white pinstripe bands
    poly([(0.0, 0.0), (1.0, 0.0), (1.0, 0.24), (0.0, 0.31)], (14, 42, 118))
    line((0.0, 0.31), (1.0, 0.24), (248, 248, 252), 8)
    poly([(0.0, 0.74), (1.0, 0.68), (1.0, 1.0), (0.0, 1.0)], (14, 42, 118))
    line((0.0, 0.74), (1.0, 0.68), (248, 248, 252), 8)
    # Yellow nose cowl front band + crimson stripe
    xn0, xn1 = sorted((fx(0.87), fx(1.0)))
    dr.rectangle([xn0, 0, xn1, H], fill=(246, 204, 24))
    xr0, xr1 = sorted((fx(0.85), fx(0.87)))
    dr.rectangle([xr0, 0, xr1, H], fill=(208, 26, 30))

    # Clean neutral sunburst livery (no brand names, logos, numbers or registration text)


def generate_textures(tex_dir):
    files, tmp_pngs = {}, {}
    S = 1024

    # 1. Dual-flank sunburst livery (TOP half = left flank +x, BOT half = right flank -x)
    n = _fbm(S, S, (6, 18, 48), seed=330)
    fu = Image.new("RGB", (S, S), (18, 52, 138))
    left_im = Image.new("RGB", (S, 512), (18, 52, 138))
    _draw_stunt_flank(left_im, nose_left=True)
    right_im = Image.new("RGB", (S, 512), (18, 52, 138))
    _draw_stunt_flank(right_im, nose_left=False)
    fu.paste(left_im, (0, 0)); fu.paste(right_im, (0, 512))
    arr = np.asarray(fu, dtype=np.float32) + (n[..., None] - 0.5) * 12.0
    fu = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    cycles_utils.save_webp(fu, os.path.join(OUT_DIR, "stunt_rumpf.webp"), quality=88, max_size=1024)
    files["rumpf"] = "stunt_rumpf.webp"

    # 2. Wings & tail (topside sunburst; underside high-contrast B&W 3D orientation checkerboard!)
    fl = Image.new("RGB", (S, S), (18, 52, 138))
    fd = ImageDraw.Draw(fl)
    fd.polygon([(0, 0), (S, 0), (S, 190), (0, 320)], fill=(246, 204, 24))
    fd.polygon([(620, 0), (S, 0), (S, 512), (490, 512)], fill=(208, 26, 30))
    fd.line([(486, 512), (616, 0)], fill=(248, 248, 252), width=14)
    fd.line([(0, 322), (S, 192)], fill=(248, 248, 252), width=10)
    # Clean unmarked wings (no brand names or model numbers)
    sq = 64
    for y in range(512, S, sq):
        for x in range(0, S, sq):
            wht = ((x // sq) + (y // sq)) % 2 == 0
            fd.rectangle([x, y, x + sq, y + sq], fill=(244, 246, 250) if wht else (18, 22, 30))
    cycles_utils.save_webp(fl, os.path.join(OUT_DIR, "stunt_fluegel.webp"), quality=88, max_size=1024)
    files["fluegel"] = "stunt_fluegel.webp"

    # 3. Details atlas (4x4)
    T = S // 4
    at = Image.new("RGB", (S, S), (48, 52, 58))
    ad = ImageDraw.Draw(at)
    def tb(ix, iy): return (ix * T, iy * T, (ix + 1) * T, (iy + 1) * T)
    an = _fbm(T, T, (4, 16, 64), seed=77)
    al = np.clip(212 + 24 * an, 0, 255).astype(np.uint8)
    at.paste(Image.fromarray(np.stack([al, al, np.clip(al + 4, 0, 255)], -1)), (0, 0))           # (0,0) brushed alu
    for cy in range(0, T, 8):
        for cx in range(0, T, 8):
            c = 34 if ((cx // 8 + cy // 8) % 2 == 0) else 18
            ad.rectangle([T + cx, cy, T + cx + 7, cy + 7], fill=(c, c + 2, c + 4))               # (1,0) carbon weave
    ad.rectangle(tb(2, 0), fill=(246, 204, 24))                                                   # (2,0) race yellow
    ad.rectangle(tb(3, 0), fill=(208, 26, 30))                                                    # (3,0) crimson red / harness
    ad.rectangle(tb(0, 1), fill=(42, 46, 52))                                                     # (0,1) finned boxer cylinder
    for fy in range(T + 14, 2 * T - 14, 20): ad.rectangle([16, fy, T - 16, fy + 8], fill=(186, 192, 202))
    ad.rectangle(tb(1, 1), fill=(224, 228, 234))                                                  # (1,1) chrome exhaust
    ad.rectangle([T + 30, T, T + 110, 2 * T], fill=(248, 250, 255))
    ad.rectangle(tb(2, 1), fill=(26, 28, 34))                                                     # (2,1) dark cockpit/seat
    ad.rectangle(tb(3, 1), fill=(18, 20, 24))                                                     # (3,1) gauges
    for gx in (3 * T + 64, 3 * T + 132, 3 * T + 196):
        ad.ellipse([gx - 28, T + 100, gx + 28, T + 156], fill=(10, 12, 16), outline=(212, 216, 224), width=3)
    ad.rectangle(tb(0, 2), fill=(246, 204, 24))                                                   # (0,2) prop tip yellow
    ad.rectangle([0, 2 * T + 120, T, 3 * T], fill=(24, 26, 32))
    ad.rectangle(tb(1, 2), fill=(18, 52, 138))                                                    # (1,2) blue wheel pants
    ad.rectangle(tb(2, 2), fill=(20, 22, 26))                                                     # (2,2) matte black coaming/frame
    cycles_utils.save_webp(at, os.path.join(OUT_DIR, "stunt_metall.webp"), quality=88, max_size=1024)
    files["metall"] = "stunt_metall.webp"

    # 4. Wheel texture
    wh = Image.new("RGB", (512, 512), (24, 26, 30))
    wd = ImageDraw.Draw(wh)
    wd.rectangle([0, 0, 256, 512], fill=(28, 30, 34))
    for gx in (60, 128, 196): wd.rectangle([gx, 0, gx + 10, 512], fill=(12, 14, 16))
    cx_r, cy_r = 384, 256
    wd.rectangle([256, 0, 512, 512], fill=(196, 202, 212))
    wd.ellipse([cx_r - 106, cy_r - 106, cx_r + 106, cy_r + 106], fill=(38, 42, 48), outline=(232, 236, 242), width=12)
    wd.ellipse([cx_r - 36, cy_r - 36, cx_r + 36, cy_r + 36], fill=(246, 204, 24))
    cycles_utils.save_webp(wh, os.path.join(OUT_DIR, "stunt_rad.webp"), quality=88, max_size=512)
    files["rad"] = "stunt_rad.webp"

    # 5. Clear-tinted aerobatic canopy (RGBA)
    gl = Image.new("RGBA", (256, 256), (178, 208, 230, 82))
    ImageDraw.Draw(gl).rectangle([0, 0, 255, 255], outline=(16, 38, 108, 190), width=10)
    cycles_utils.save_webp(gl, os.path.join(OUT_DIR, "stunt_glas.webp"), quality=86, alpha=True, max_size=256)
    files["glas"] = "stunt_glas.webp"

    # 6. Propeller motion-blur disc (RGBA)
    pd = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    pdr = ImageDraw.Draw(pd)
    pdr.ellipse([8, 8, 504, 504], outline=(246, 204, 24, 155), width=20)
    pdr.ellipse([36, 36, 476, 476], outline=(36, 40, 46, 76), width=165)
    pdr.ellipse([180, 180, 332, 332], fill=(0, 0, 0, 0))
    pd = pd.filter(ImageFilter.GaussianBlur(6))
    cycles_utils.save_webp(pd, os.path.join(OUT_DIR, "stunt_propdisk.webp"), quality=86, alpha=True, max_size=512)
    files["propdisk"] = "stunt_propdisk.webp"

    for k, fn in files.items():
        tp = os.path.join(tex_dir, f"{k}.png")
        Image.open(os.path.join(OUT_DIR, fn)).save(tp)
        tmp_pngs[k] = tp
    return files, tmp_pngs


def make_mat(name, png_path, rough=0.18, metal=0.15, coat=0.85, is_glass=False, is_alpha=False):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree; bsdf = nt.nodes.get("Principled BSDF")
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = bpy.data.images.load(png_path, check_existing=True)
    nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough; bsdf.inputs["Metallic"].default_value = metal
    if "Coat Weight" in bsdf.inputs and coat > 0: bsdf.inputs["Coat Weight"].default_value = coat
    if is_glass:
        bsdf.inputs["Alpha"].default_value = 0.28; bsdf.inputs["Roughness"].default_value = 0.04
        if "Transmission Weight" in bsdf.inputs: bsdf.inputs["Transmission Weight"].default_value = 0.50
    elif is_alpha:
        nt.links.new(tn.outputs["Alpha"], bsdf.inputs["Alpha"])
    return mat


def _add_loft(bm, uv_layer, rings, uv_fn, cap_start=True, cap_end=True, smooth=True):
    br = [[bm.verts.new(to_bl(p)) for p in r] for r in rings]
    nr, ns = len(br), len(br[0])
    for ir in range(nr - 1):
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((br[ir][j], br[ir][jn], br[ir + 1][jn], br[ir + 1][j])); f.smooth = smooth
            for lp, (ii, jj) in zip(f.loops, ((ir, j), (ir, jn), (ir + 1, jn), (ir + 1, j))):
                lp[uv_layer].uv = uv_fn(ii, jj, nr, ns)
    if cap_start and ns >= 3:
        vc = bm.verts.new(sum((v.co for v in br[0]), Vector()) / ns)
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((vc, br[0][jn], br[0][j])); f.smooth = smooth
            for lp in f.loops: lp[uv_layer].uv = uv_fn(0, j, nr, ns)
    if cap_end and ns >= 3:
        vc = bm.verts.new(sum((v.co for v in br[-1]), Vector()) / ns)
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((vc, br[-1][j], br[-1][jn])); f.smooth = smooth
            for lp in f.loops: lp[uv_layer].uv = uv_fn(nr - 1, j, nr, ns)


def _add_tube(bm, uv_layer, pts, radii, n_seg=24, uv_fn=None, cap_start=True, cap_end=True):
    if isinstance(radii, (int, float)): radii = [float(radii)] * len(pts)
    uv_fn = uv_fn or (lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir / max(1, nr - 1)))
    rings = []
    for i, p in enumerate(pts):
        p = np.asarray(p, dtype=np.float64)
        t = (np.asarray(pts[1]) - p) if i == 0 else ((p - np.asarray(pts[-2])) if i == len(pts) - 1 else (np.asarray(pts[i + 1]) - np.asarray(pts[i - 1])))
        t /= max(1e-8, np.linalg.norm(t))
        ref = np.array([0.0, 1.0, 0.0]) if abs(t[1]) < 0.85 else np.array([1.0, 0.0, 0.0])
        u = np.cross(t, ref); u /= max(1e-8, np.linalg.norm(u)); v = np.cross(t, u)
        r = radii[i]
        rings.append([tuple(p + (u * math.cos(2 * math.pi * k / n_seg) + v * math.sin(2 * math.pi * k / n_seg)) * r) for k in range(n_seg)])
    _add_loft(bm, uv_layer, rings, uv_fn, cap_start=cap_start, cap_end=cap_end, smooth=True)


def _add_box(bm, uv_layer, center, size, uv_tile=(0, 0)):
    cx, cy, cz = center; hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    corners = [
        (cx - hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz - hz), (cx + hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz - hz),
        (cx - hx, cy - hy, cz + hz), (cx + hx, cy - hy, cz + hz), (cx + hx, cy + hy, cz + hz), (cx - hx, cy + hy, cz + hz),
    ]
    vs = [bm.verts.new(to_bl(p)) for p in corners]
    uvs = [tile_uv(uv_tile[0], uv_tile[1], u, v) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))]
    for idxs in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)):
        f = bm.faces.new([vs[i] for i in idxs]); f.smooth = False
        for lp, uvc in zip(f.loops, uvs): lp[uv_layer].uv = uvc


def finish_obj(bm, name, mat, role, tex_fn, extra=None, smooth=True, sharp_deg=44):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if sharp_deg < 179:
        mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT"); mod.split_angle = math.radians(sharp_deg)
    obj["os_name"] = name; obj["os_rolle"] = role; obj["os_gruppe"] = "auto"; obj["os_tex"] = tex_fn; obj["os_extra"] = json.dumps(extra or {})
    return obj


# ---------------- Extra 330SC Geometry Builder ----------------

def build_extra330(mats, tex_files):
    objs = []
    t_up, t_lo = naca_0012(n_half=10, thickness=0.125)

    st = [
        (-4.20, 0.08, 0.24, 0.20, 0.16, 2.2),
        (-3.20, 0.18, 0.36, 0.28, 0.16, 2.3),
        (-2.10, 0.32, 0.48, 0.34, 0.15, 2.4),
        (-1.05, 0.48, 0.56, 0.42, 0.14, 2.5),
        (0.05,  0.54, 0.58, 0.46, 0.13, 2.5),
        (1.05,  0.56, 0.52, 0.48, 0.12, 2.4),
        (2.00,  0.60, 0.45, 0.46, 0.13, 2.3),
        (2.68,  0.58, 0.39, 0.40, 0.13, 2.2),
        (2.96,  0.46, 0.32, 0.32, 0.14, 2.0),
    ]
    n_seg = 28
    rings_f = [[(math.copysign(abs(math.cos(2 * math.pi * k / n_seg)) ** (2.0 / pe), math.cos(2 * math.pi * k / n_seg)) * hw,
                 math.copysign(abs(math.sin(2 * math.pi * k / n_seg)) ** (2.0 / pe), math.sin(2 * math.pi * k / n_seg)) * (ht if math.sin(2 * math.pi * k / n_seg) >= 0 else hb) + yc, z)
                for k in range(n_seg)] for z, hw, ht, hb, yc, pe in st]

    # Dual-flank UV mapping per quad midpoint x so EXTRA 330SC / D-EXSC read un-mirrored on BOTH sides!
    bm_f = bmesh.new(); uv_f = bm_f.loops.layers.uv.new("UVMap")
    br = [[bm_f.verts.new(to_bl(p)) for p in r] for r in rings_f]
    for ir in range(len(rings_f) - 1):
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            pq = (rings_f[ir][j], rings_f[ir][jn], rings_f[ir + 1][jn], rings_f[ir + 1][j])
            is_left = (sum(p[0] for p in pq) >= 0.0)
            f = bm_f.faces.new((br[ir][j], br[ir][jn], br[ir + 1][jn], br[ir + 1][j])); f.smooth = True
            for lp, p, si in zip(f.loops, pq, (ir, ir, ir + 1, ir + 1)):
                u_tail = (p[2] + 4.25) / 7.25
                u = (1.0 - u_tail) if is_left else u_tail
                yc_l, ht_l, hb_l = st[si][4], max(0.05, st[si][2]), max(0.05, st[si][3])
                yn = (p[1] - yc_l) / (ht_l if p[1] >= yc_l else hb_l)
                v_loc = 0.5 - 0.44 * max(-1.0, min(1.0, yn))
                v = (1.0 - 0.5 * v_loc) if is_left else (0.5 - 0.5 * v_loc)
                lp[uv_f].uv = (max(0.005, min(0.995, u)), max(0.005, min(0.995, v)))
    for ir_cap, flip in ((0, True), (-1, False)):
        vc = bm_f.verts.new(sum((v.co for v in br[ir_cap]), Vector()) / n_seg)
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            f = bm_f.faces.new((vc, br[ir_cap][jn], br[ir_cap][j]) if flip else (vc, br[ir_cap][j], br[ir_cap][jn])); f.smooth = True
            for lp in f.loops: lp[uv_f].uv = (0.04 if flip else 0.96, 0.75)
    objs.append(finish_obj(bm_f, "Rumpf", mats["rumpf"], "karosserie", tex_files["rumpf"]))

    # 2. Boxer Cylinders + Chrome Canister Pipes + Contoured Cockpit Seat, Coaming, Canopy Sill Frame & Control Horns
    bm_m = bmesh.new(); uv_m = bm_m.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        _add_tube(bm_m, uv_m, [(sx * 0.42, 0.10, 2.52), (sx * 0.72, 0.10, 2.52)], [0.16, 0.15], 20, lambda ir, j, nr, ns: tile_uv(0, 1, j / ns, ir))
        _add_tube(bm_m, uv_m, [(sx * 0.34, -0.18, 2.58), (sx * 0.30, -0.36, 2.15), (sx * 0.28, -0.44, 1.38)], [0.048, 0.058, 0.044], 20, lambda ir, j, nr, ns: tile_uv(1, 1, j / ns, ir))
    # Contoured pilot seat + bolsters + headrest + crimson harness + flat matte coaming + gauge panel
    _add_box(bm_m, uv_m, (0.0, 0.42, 0.08), (0.64, 0.14, 1.48), uv_tile=(2, 2))
    _add_box(bm_m, uv_m, (0.0, 0.64, -0.36), (0.36, 0.42, 0.12), uv_tile=(2, 1))
    _add_box(bm_m, uv_m, (0.0, 0.87, -0.39), (0.20, 0.12, 0.10), uv_tile=(2, 1))
    for sbx in (-0.18, 0.18):
        _add_box(bm_m, uv_m, (sbx, 0.64, -0.29), (0.06, 0.36, 0.12), uv_tile=(2, 2))
        _add_box(bm_m, uv_m, (sbx * 0.42, 0.70, -0.29), (0.04, 0.28, 0.015), uv_tile=(3, 0))
    _add_box(bm_m, uv_m, (0.0, 0.56, 0.80), (0.46, 0.14, 0.28), uv_tile=(2, 2))
    _add_box(bm_m, uv_m, (0.0, 0.56, 0.65), (0.36, 0.12, 0.03), uv_tile=(3, 1))
    # Canopy sill rails & center carbon bow frame
    for sx in (1.0, -1.0):
        _add_tube(bm_m, uv_m, [(sx * 0.32, 0.58, -1.32), (sx * 0.47, 0.56, -0.05), (sx * 0.44, 0.51, 0.75), (sx * 0.24, 0.47, 1.38)], 0.022, 10, lambda ir, j, nr, ns: tile_uv(2, 2, 0.5, 0.5))
    arch_pts = [(0.45 * math.cos(math.pi * k / 14), 0.54 + 0.44 * math.sin(math.pi * k / 14), 0.58) for k in range(15)]
    _add_tube(bm_m, uv_m, arch_pts, 0.024, 10, lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
    # Exposed carbon 3D aileron & elevator control horns underneath surfaces!
    for sx in (1.0, -1.0):
        _add_box(bm_m, uv_m, (sx * 2.15, -0.04, -0.34), (0.025, 0.18, 0.14), uv_tile=(1, 0))
        _add_box(bm_m, uv_m, (sx * 0.72, 0.08, -3.65), (0.022, 0.14, 0.12), uv_tile=(1, 0))
    objs.append(finish_obj(bm_m, "Motor_Cockpit", mats["metall"], "anbau", tex_files["metall"]))

    bm_st = bmesh.new(); uv_st = bm_st.loops.layers.uv.new("UVMap")
    _add_tube(bm_st, uv_st, [(0.0, 0.46, 0.45), (0.0, 0.74, 0.42)], [0.024, 0.030], 12, lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
    objs.append(finish_obj(bm_st, "Steuerknueppel", mats["metall"], "anbau", tex_files["metall"], extra={"knueppel": True, "pivot": [0.0, 0.46, 0.45]}))

    bm_gl = bmesh.new(); uv_gl = bm_gl.loops.layers.uv.new("UVMap")
    cst = [(-1.35, 0.30, 0.66, 0.58), (-0.75, 0.44, 0.96, 0.58), (-0.05, 0.48, 1.04, 0.56), (0.65, 0.46, 0.94, 0.52), (1.18, 0.36, 0.68, 0.48), (1.42, 0.18, 0.52, 0.46)]
    cr = [[(hw * math.cos(math.pi - math.pi * k / 18), yb + (yt - yb) * math.sin(math.pi * k / 18), z) for k in range(19)] for z, hw, yt, yb in cst]
    bcr = [[bm_gl.verts.new(to_bl(p)) for p in r] for r in cr]
    for ir in range(len(bcr) - 1):
        for j in range(18):
            f = bm_gl.faces.new((bcr[ir][j], bcr[ir][j + 1], bcr[ir + 1][j + 1], bcr[ir + 1][j])); f.smooth = True
            for lp in f.loops: lp[uv_gl].uv = (j / 18.0, ir / (len(bcr) - 1))
    objs.append(finish_obj(bm_gl, "Kabine", mats["glas"], "glas", tex_files["glas"], extra={"canopy": True, "canopyWeg": [0.0, 0.04, -0.40]}, sharp_deg=55))

    # 3. Broad Symmetrical Mid-Wing + Oversized Full-Span 3D Ailerons
    def wing_sec(u):
        return 0.46 + u * (HALF_SPAN - 0.46), 0.96 - u * 0.42, -1.04 + u * 0.36, 0.08

    def w_ring(x, le, te, y, c0, c1, thick=0.125):
        ch = le - te
        cs = [c0 + (c1 - c0) * (0.5 * (1.0 - math.cos(math.pi * i / 9))) for i in range(10)]
        def iy(curve, c):
            for i in range(len(curve) - 1):
                if curve[i][0] <= c <= curve[i + 1][0]:
                    t = (c - curve[i][0]) / max(1e-6, curve[i + 1][0] - curve[i][0])
                    return curve[i][1] + (curve[i + 1][1] - curve[i][1]) * t
            return curve[-1][1]
        pts = [(x, y + iy(t_up, c) * ch * (thick / 0.125), le - c * ch) for c in cs]
        pts += [(x, y + iy(t_lo, c) * ch * (thick / 0.125), le - c * ch) for c in reversed(cs[1:-1])]
        return pts

    for lbl, sx in (("links", 1.0), ("rechts", -1.0)):
        bm_w = bmesh.new(); uv_w = bm_w.loops.layers.uv.new("UVMap")
        rs = [w_ring(sx * wing_sec(u)[0], wing_sec(u)[1], wing_sec(u)[2], wing_sec(u)[3], 0.0, 0.58) for u in (0.0, 0.25, 0.55, 0.85, 0.97, 1.0)]
        if sx < 0: rs = [list(reversed(r)) for r in rs]
        _add_loft(bm_w, uv_w, rs, lambda ir, j, nr, ns: (ir / max(1, nr - 1), (0.96 - 0.42 * (j / (ns * 0.5))) if j <= ns // 2 else (0.04 + 0.42 * ((j - ns // 2) / (ns * 0.5)))), cap_start=True, cap_end=True)
        objs.append(finish_obj(bm_w, f"Flaeche {lbl}", mats["fluegel"], "karosserie", tex_files["fluegel"]))

        bm_q = bmesh.new(); uv_q = bm_q.loops.layers.uv.new("UVMap")
        x0, l0, t0, y0 = wing_sec(0.06); x1, l1, t1, y1 = wing_sec(0.98)
        r0 = w_ring(sx * x0, l0, t0, y0, 0.58, 1.0); r1 = w_ring(sx * x1, l1, t1, y1, 0.58, 1.0)
        _add_loft(bm_q, uv_q, [r0, r1] if sx > 0 else [list(reversed(r0)), list(reversed(r1))], lambda ir, j, nr, ns: (0.65 + 0.30 * ir, 0.78 if j <= ns // 2 else 0.25), cap_start=True, cap_end=True)
        p0 = [round(sx * x0, 4), round(y0, 4), round(l0 - 0.58 * (l0 - t0), 4)]
        p1 = [round(sx * x1, 4), round(y1, 4), round(l1 - 0.58 * (l1 - t1), 4)]
        objs.append(finish_obj(bm_q, f"Querruder {lbl}", mats["fluegel"], "karosserie", tex_files["fluegel"], extra={"ruder": "quer", "scharnier": [p0, p1] if sx > 0 else [p1, p0]}))

    # 4. Huge Symmetrical Horizontal Tail + Counter-Balanced 3D Elevator
    bm_hl = bmesh.new(); uv_hl = bm_hl.loops.layers.uv.new("UVMap")
    bm_hr = bmesh.new(); uv_hr = bm_hr.loops.layers.uv.new("UVMap")
    rhl, rhr = [], []
    for u in (-1.0, -0.5, 0.0, 0.5, 1.0):
        ax = abs(u)
        rhl.append(w_ring(u * 1.98, -2.92 - ax * 0.22, -4.16 + ax * 0.14, 0.18, 0.0, 0.48, thick=0.09))
        rhr.append(w_ring(u * 1.98, -2.92 - ax * 0.22, -4.16 + ax * 0.14, 0.18, 0.48, 1.0, thick=0.09))
    _add_loft(bm_hl, uv_hl, rhl, lambda ir, j, nr, ns: (0.2 + 0.5 * (ir / max(1, nr - 1)), 0.80 if j <= ns // 2 else 0.22), cap_start=True, cap_end=True)
    _add_loft(bm_hr, uv_hr, rhr, lambda ir, j, nr, ns: (0.78, 0.78 if j <= ns // 2 else 0.22), cap_start=True, cap_end=True)
    objs.append(finish_obj(bm_hl, "Hoehenleitwerk", mats["fluegel"], "karosserie", tex_files["fluegel"]))
    objs.append(finish_obj(bm_hr, "Hoehenruder", mats["fluegel"], "karosserie", tex_files["fluegel"], extra={"ruder": "hoehe", "scharnier": [[0.0, 0.18, -3.55], [1.0, 0.18, -3.55]]}))

    # 5. Tall Counter-Balanced Vertical Fin + Huge 3D Rudder
    def v_ring(u, c0, c1):
        y, le, te = 0.26 + u * 1.94, -2.86 - u * 0.85, -4.28 - u * 0.12
        ch = le - te
        cs = [c0 + (c1 - c0) * (0.5 * (1.0 - math.cos(math.pi * i / 8))) for i in range(9)]
        def iy(curve, c):
            for i in range(len(curve) - 1):
                if curve[i][0] <= c <= curve[i + 1][0]:
                    t = (c - curve[i][0]) / max(1e-6, curve[i + 1][0] - curve[i][0])
                    return curve[i][1] + (curve[i + 1][1] - curve[i][1]) * t
            return curve[-1][1]
        pts = [(iy(t_up, c) * ch * 0.85, y, le - c * ch) for c in cs]
        pts += [(iy(t_lo, c) * ch * 0.85, y, le - c * ch) for c in reversed(cs[1:-1])]
        return pts

    bm_sl = bmesh.new(); uv_sl = bm_sl.loops.layers.uv.new("UVMap")
    bm_sr = bmesh.new(); uv_sr = bm_sr.loops.layers.uv.new("UVMap")
    vus = [0.0, 0.3, 0.65, 0.90, 1.0]
    _add_loft(bm_sl, uv_sl, [v_ring(u, 0.0, 0.40) for u in vus], lambda ir, j, nr, ns: (0.48 + 0.30 * (ir / max(1, nr - 1)), 0.56 + 0.24 * (j / ns)), cap_start=True, cap_end=True)
    _add_loft(bm_sr, uv_sr, [v_ring(u, 0.40, 1.0) for u in vus], lambda ir, j, nr, ns: (0.72 + 0.22 * (ir / max(1, nr - 1)), 0.68), cap_start=True, cap_end=True)
    objs.append(finish_obj(bm_sl, "Seitenleitwerk", mats["fluegel"], "karosserie", tex_files["fluegel"]))
    objs.append(finish_obj(bm_sr, "Seitenruder", mats["fluegel"], "karosserie", tex_files["fluegel"], extra={"ruder": "seite", "scharnier": [[0.0, 0.28, -3.45], [0.0, 2.15, -4.05]]}))

    # 6. Brushed Aluminum Ogive Spinner + 2-Blade Wide Carbon 3D Prop + Motion-Blur PropDisk
    bm_sp = bmesh.new(); uv_sp = bm_sp.loops.layers.uv.new("UVMap")
    sp_st = [(2.96, 0.295), (3.12, 0.278), (3.28, 0.228), (3.44, 0.148), (3.56, 0.062), (3.62, 0.008)]
    _add_loft(bm_sp, uv_sp, [[(math.sin(2 * math.pi * k / 32) * r, PROP_HUB[1] + math.cos(2 * math.pi * k / 32) * r, z) for k in range(32)] for z, r in sp_st], lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir / max(1, nr - 1)), cap_start=True, cap_end=True)
    objs.append(finish_obj(bm_sp, "Spinner", mats["metall"], "karosserie", tex_files["metall"], extra={"prop": True, "spinner": True}))

    bm_pr = bmesh.new(); uv_pr = bm_pr.loops.layers.uv.new("UVMap")
    _add_tube(bm_pr, uv_pr, [(0.0, PROP_HUB[1], 2.98), (0.0, PROP_HUB[1], 3.16)], 0.12, 20, lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
    b_rs = [(0.16, 0.11, 34.0), (0.42, 0.165, 28.0), (0.78, 0.168, 22.0), (1.12, 0.135, 17.0), (1.32, 0.088, 14.0), (PROP_R, 0.048, 12.0)]
    for ib in range(2):
        ang = ib * math.pi + 0.35; ca, sa = math.cos(ang), math.sin(ang); rb = []
        for rad, ch, pitch in b_rs:
            cp, sp = math.cos(math.radians(pitch)), math.sin(math.radians(pitch)); prof = t_up + t_lo[1:-1]
            rb.append([(rad * ca - ((xn - 0.35) * ch * cp - yn * ch * sp) * sa, PROP_HUB[1] + rad * sa + ((xn - 0.35) * ch * cp - yn * ch * sp) * ca, PROP_HUB[2] + 0.04 + (xn - 0.35) * ch * sp + yn * ch * cp) for xn, yn in prof])
        _add_loft(bm_pr, uv_pr, rb, lambda ir, j, nr, ns: tile_uv(0 if ir >= 4 else 1, 2 if ir >= 4 else 0, 0.5, 0.5), cap_start=True, cap_end=True)
    objs.append(finish_obj(bm_pr, "Propeller", mats["metall"], "anbau", tex_files["metall"], extra={"prop": True, "blatt": True}))

    bm_pd = bmesh.new(); uv_pd = bm_pd.loops.layers.uv.new("UVMap")
    n_pd = 32; rin = 0.16; zp = PROP_HUB[2] + 0.04
    vin = [bm_pd.verts.new(to_bl((math.cos(2 * math.pi * k / n_pd) * rin, PROP_HUB[1] + math.sin(2 * math.pi * k / n_pd) * rin, zp))) for k in range(n_pd)]
    vou = [bm_pd.verts.new(to_bl((math.cos(2 * math.pi * k / n_pd) * PROP_R, PROP_HUB[1] + math.sin(2 * math.pi * k / n_pd) * PROP_R, zp))) for k in range(n_pd)]
    for k in range(n_pd):
        kn = (k + 1) % n_pd
        f = bm_pd.faces.new((vin[k], vou[k], vou[kn], vin[kn])); f.smooth = False
        a0, a1 = 2 * math.pi * k / n_pd, 2 * math.pi * kn / n_pd
        for lp, uvc in zip(f.loops, ((0.5 + 0.5 * (rin / PROP_R) * math.cos(a0), 0.5 + 0.5 * (rin / PROP_R) * math.sin(a0)), (0.5 + 0.5 * math.cos(a0), 0.5 + 0.5 * math.sin(a0)), (0.5 + 0.5 * math.cos(a1), 0.5 + 0.5 * math.sin(a1)), (0.5 + 0.5 * (rin / PROP_R) * math.cos(a1), 0.5 + 0.5 * (rin / PROP_R) * math.sin(a1)))):
            lp[uv_pd].uv = uvc
    objs.append(finish_obj(bm_pd, "Propeller Scheibe", mats["propdisk"], "rotordisk", tex_files["propdisk"], extra={"propDisk": True}, smooth=False, sharp_deg=180))

    # 7. Fixed Swept Carbon Gear Arch + Wheel Pants + Steerable Tailwheel
    bm_fg = bmesh.new(); uv_fg = bm_fg.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        _add_tube(bm_fg, uv_fg, [(sx * 0.28, -0.34, 0.96), (sx * 0.72, -0.78, 0.96), (sx * (MAIN_NABE[0] - 0.08), MAIN_NABE[1] + 0.04, MAIN_NABE[2])], [0.068, 0.056, 0.042], 16, lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir))
        wp_st = [(MAIN_NABE[2] - 0.44, 0.03, 0.04), (MAIN_NABE[2] - 0.14, 0.16, 0.22), (MAIN_NABE[2] + 0.18, 0.15, 0.20), (MAIN_NABE[2] + 0.42, 0.05, 0.06)]
        _add_loft(bm_fg, uv_fg, [[(sx * MAIN_NABE[0] + math.cos(2 * math.pi * k / 20) * rx, MAIN_NABE[1] + 0.04 + math.sin(2 * math.pi * k / 20) * ry, pz) for k in range(20)] for pz, rx, ry in wp_st], lambda ir, j, nr, ns: tile_uv(1, 2, j / ns, ir), cap_start=True, cap_end=True)
    _add_tube(bm_fg, uv_fg, [(0.0, -0.02, -4.02), (0.0, TAIL_NABE[1] + 0.02, TAIL_NABE[2])], 0.024, 12, lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
    objs.append(finish_obj(bm_fg, "Fahrwerk_Buegel", mats["metall"], "anbau", tex_files["metall"]))

    for lbl, ctr, r, b in (("Rad links", MAIN_NABE, MAIN_R, MAIN_B), ("Rad rechts", (-MAIN_NABE[0], MAIN_NABE[1], MAIN_NABE[2]), MAIN_R, MAIN_B), ("Spornrad", TAIL_NABE, TAIL_R, TAIL_B)):
        cx, cy, cz = ctr; n_seg = 24
        prof = [(-b * 0.48, r * 0.56), (-b * 0.52, r * 0.78), (-b * 0.40, r * 0.96), (0.0, r * 1.0), (b * 0.40, r * 0.96), (b * 0.52, r * 0.78), (b * 0.48, r * 0.56)]
        bm_t = bmesh.new(); uv_t = bm_t.loops.layers.uv.new("UVMap")
        vs = [[bm_t.verts.new(to_bl((cx + px, cy + pr * math.cos(2 * math.pi * k / n_seg), cz + pr * math.sin(2 * math.pi * k / n_seg)))) for (px, pr) in prof] for k in range(n_seg)]
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            for j in range(len(prof) - 1):
                f = bm_t.faces.new((vs[k][j], vs[kn][j], vs[kn][j + 1], vs[k][j + 1])); f.smooth = True
                for lp, uvc in zip(f.loops, ((0.46 * j / (len(prof) - 1), 1 - k / n_seg), (0.46 * j / (len(prof) - 1), 1 - (k + 1) / n_seg), (0.46 * (j + 1) / (len(prof) - 1), 1 - (k + 1) / n_seg), (0.46 * (j + 1) / (len(prof) - 1), 1 - k / n_seg))):
                    lp[uv_t].uv = uvc
        objs.append(finish_obj(bm_t, f"{lbl} Reifen", mats["rad"], "anbau", tex_files["rad"], extra={"nabe": [round(cx, 4), round(cy, 4), round(cz, 4)], "radR": r}))
    return objs


def export_omegasim(objs):
    os.makedirs(OUT_DIR, exist_ok=True)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ecken_all, idx_all, teile = [], [], []
    e0 = i0 = 0
    lo_all = np.array([1e9, 1e9, 1e9], dtype=np.float32)
    hi_all = np.array([-1e9, -1e9, -1e9], dtype=np.float32)
    for obj in objs:
        oe = obj.evaluated_get(depsgraph); me = oe.to_mesh(); me.calc_loop_triangles()
        uv_layer = me.uv_layers.active.data if me.uv_layers.active else None
        vert_map, verts, tris = {}, [], []
        for tri in me.loop_triangles:
            fi = []
            for li in tri.loops:
                lp = me.loops[li]; v = me.vertices[lp.vertex_index]
                cn = lp.normal if hasattr(lp, "normal") else v.normal
                u, vv = (uv_layer[li].uv[0], 1.0 - uv_layer[li].uv[1]) if uv_layer else (0.5, 0.5)
                key = (lp.vertex_index, int(round(cn.x * 500)), int(round(cn.y * 500)), int(round(cn.z * 500)), int(round(u * 2000)), int(round(vv * 2000)))
                vi = vert_map.get(key)
                if vi is None:
                    vi = len(verts); vert_map[key] = vi; verts.append((-v.co.x, v.co.z, v.co.y, -cn.x, cn.z, cn.y, u, vv))
                fi.append(vi)
            if fi[0] != fi[1] and fi[1] != fi[2] and fi[0] != fi[2]: tris.extend(fi)
        oe.to_mesh_clear()
        E = np.asarray(verts, dtype="<f4"); I = np.asarray(tris, dtype="<u2")
        lo_all = np.minimum(lo_all, E[:, :3].min(0)); hi_all = np.maximum(hi_all, E[:, :3].max(0))
        ecken_all.append(E); idx_all.append(I)
        ex = json.loads(obj.get("os_extra", "{}"))
        t = {"name": obj.get("os_name", obj.name), "rolle": obj.get("os_rolle", "anbau"), "gruppe": "auto", "tex": obj.get("os_tex", ""), "ecke0": int(e0), "ecken": int(len(E)), "index0": int(i0), "indizes": int(len(I))}
        t.update(ex); teile.append(t); e0 += len(E); i0 += len(I)

    E_tot = np.concatenate(ecken_all, axis=0); I_tot = np.concatenate(idx_all, axis=0)
    with open(os.path.join(OUT_DIR, "auto.bin"), "wb") as f: f.write(E_tot.tobytes()); f.write(I_tot.tobytes())
    laenge, breite, hoehe = float(hi_all[2] - lo_all[2]), float(hi_all[0] - lo_all[0]), float(hi_all[1] - lo_all[1])
    reifen = {"radius": MAIN_R, "breite": MAIN_B, "spur": MAIN_NABE[0] * 2.0, "bodenfreiheit": 0.0}
    meta = {
        "name": "Extra 330SC 3D-Kunstflug RC", "kennung": "rcflug_stunt",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_rcflug_stunt.py)",
        "lizenz": "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_tot)), "indizes": int(len(I_tot)), "indexAb": int(E_tot.nbytes), "schritt": 32,
        "teile": teile, "flugzeug": True, "flugTyp": "stunt", "prop": list(PROP_HUB), "unten": round(float(lo_all[1]), 4),
        "fahrwerk": {
            "haupt": [MAIN_NABE[0], round(MAIN_NABE[1] - MAIN_R, 4), MAIN_NABE[2]],
            "heck": [TAIL_NABE[0], round(TAIL_NABE[1] - TAIL_R, 4), TAIL_NABE[2]],
            "rHaupt": MAIN_R, "rHeck": TAIL_R, "spitze": [round(HALF_SPAN, 3), 0.12, -0.04], "propR": PROP_R,
            "oben": [[0.0, 1.05, 0.05], [0.0, round(float(hi_all[1]), 3), -4.15]],
        },
        "auspuff": [[0.28, -0.44, 1.38], [-0.28, -0.44, 1.38]],
        "spitzen": [[round(HALF_SPAN, 3), 0.10, -0.04], [-round(HALF_SPAN, 3), 0.10, -0.04]],
        "flugLichter": [
            {"art": "nav", "pos": [round(HALF_SPAN, 3), 0.10, 0.42], "farbe": [1.0, 0.10, 0.08], "gr": 0.26},
            {"art": "nav", "pos": [-round(HALF_SPAN, 3), 0.10, 0.42], "farbe": [0.10, 1.0, 0.26], "gr": 0.26},
            {"art": "strobe", "pos": [round(HALF_SPAN, 3), 0.10, 0.30], "farbe": [0.95, 0.98, 1.0], "gr": 0.40},
            {"art": "strobe", "pos": [-round(HALF_SPAN, 3), 0.10, 0.30], "farbe": [0.95, 0.98, 1.0], "gr": 0.40},
            {"art": "beacon", "pos": [0.0, 2.22, -4.08], "farbe": [1.0, 0.10, 0.06], "gr": 0.28},
        ],
        "physik": {
            "masse": 1.0, "schwerpunktHoehe": 0.0, "radstand": round(laenge * 0.5, 3),
            "a": round(laenge * 0.25, 3), "b": round(laenge * 0.25, 3), "vorderachse": 0.96, "hinterachse": -4.16,
            "laenge": round(laenge, 3), "breite": round(breite, 3), "hoehe": round(hoehe, 3),
            "reifen": {"vorn": dict(reifen), "hinten": dict(reifen)},
        },
        "steckbrief": {
            "charakter": {
                "de": "Aggressives 3D-Kunstflugzeug mit symmetrischem Mitteldecker-Profil, riesigen Rudern, Zweiblatt-Carbonpropeller und messerscharfer Rollrate.",
                "en": "Aggressive 3D aerobatic plane with symmetrical mid-wing, oversized control surfaces, 2-blade carbon prop and blistering roll rate.",
                "es": "Avión acrobático 3D con ala media simétrica, superficies de control sobredimensionadas, hélice de carbono y alabeo extremo.",
            },
            "motor": {
                "de": "Zweizylinder-Boxer (RC-Benziner)",
                "en": "Twin-cylinder boxer (RC gas)",
                "es": "Bóxer bicilíndrico (gasolina RC)",
            },
        },
    }
    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f: json.dump(meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("Extra 330SC 3D-Kunstflug RC (rcflug_stunt)\nEigenbau fuer OmegaSim, erstellt in Blender 5.3 mit tools/blender_rcflug_stunt.py.\nLizenz: AGPL-3.0 (wie OmegaSim).\n")
    print(f"EXTRA 330SC v2 EXPORT: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(teile)} parts, span={breite:.2f}m len={laenge:.2f}m")


def _look_at(cam, tgt):
    cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()


def render_showcases(objs):
    for o in objs:
        if o.get("os_rolle") == "rotordisk": o.hide_render = True
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=44, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    try: scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception: pass
    scene.view_settings.exposure = -0.15
    world = bpy.data.worlds.new("StuntWorld"); scene.world = world; world.use_nodes = True
    nt = world.node_tree; nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground"); tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); rm = nt.nodes.new("ShaderNodeValToRGB")
    rm.color_ramp.elements[0].position = 0.0; rm.color_ramp.elements[0].color = (0.14, 0.17, 0.22, 1.0)
    rm.color_ramp.elements[1].position = 0.55; rm.color_ramp.elements[1].color = (0.78, 0.82, 0.88, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sp.inputs["Vector"]); nt.links.new(sp.outputs["Z"], rm.inputs["Fac"])
    nt.links.new(rm.outputs["Color"], bg.inputs["Color"]); bg.inputs["Strength"].default_value = 1.15; nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    for name, loc, tgt, en, sz, col in (
        ("Key", (-9.0, 9.5, 7.2), (0.0, 0.0, 0.2), 3000, 6.0, (1.0, 0.96, 0.92)),
        ("Fill", (10.0, 5.0, 3.8), (0.0, 0.0, 0.0), 1150, 7.5, (0.78, 0.88, 1.0)),
        ("Rim", (4.0, -9.5, 5.5), (0.0, 0.0, 0.0), 1900, 6.0, (0.94, 0.98, 1.0)),
    ):
        ld = bpy.data.lights.new(name, type="AREA"); ld.energy, ld.size, ld.color = en, sz, col
        lo = bpy.data.objects.new(name, ld); scene.collection.objects.link(lo); lo.location = loc; _look_at(lo, tgt)

    th = math.atan2((TAIL_NABE[1] - TAIL_R) - (MAIN_NABE[1] - MAIN_R), MAIN_NABE[2] - TAIL_NABE[2])
    ground_z = -(MAIN_NABE[1] - MAIN_R) * math.cos(th) - MAIN_NABE[2] * math.sin(th)
    rig = bpy.data.objects.new("Rig", None); scene.collection.objects.link(rig)
    for o in objs: o.parent = rig
    rig.rotation_euler = (th, 0.0, 0.0); rig.location = (0.0, 0.0, ground_z)
    bpy.context.view_layer.update()

    bpy.ops.mesh.primitive_plane_add(size=80.0, location=(0.0, 0.0, 0.0)); floor = bpy.context.active_object
    fm = bpy.data.materials.new("StuntFloor"); fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF"); fb.inputs["Base Color"].default_value = (0.26, 0.28, 0.32, 1.0); fb.inputs["Roughness"].default_value = 0.56
    floor.data.materials.append(fm)

    cd = bpy.data.cameras.new("Cam"); cam = bpy.data.objects.new("Cam", cd); scene.collection.objects.link(cam); scene.camera = cam
    def shoot(path, loc, tgt, lens, w, h, transp=False):
        cd.lens = lens; cam.location = loc; _look_at(cam, tgt)
        scene.render.resolution_x, scene.render.resolution_y = w, h; scene.render.film_transparent = transp
        scene.render.image_settings.file_format = "PNG"; scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    floor.hide_render = True
    ptmp = os.path.join(tempfile.gettempdir(), "stunt_prev.png")
    shoot(ptmp, (-9.8, 7.6, 2.85), (0.0, -0.3, 1.25), 44.0, 640, 360, transp=True)
    rgba = Image.open(ptmp).convert("RGBA")
    sh = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    ys, xs = np.nonzero(np.asarray(rgba.getchannel("A"), dtype=np.float32) > 25)
    if len(xs):
        m = Image.new("L", rgba.size, 0)
        ImageDraw.Draw(m).ellipse([int(xs.min()) + 32, int(ys.max()) - 30, int(xs.max()) - 28, int(ys.max()) + 4], fill=125)
        sh.putalpha(m.filter(ImageFilter.GaussianBlur(14)))
    sh.alpha_composite(rgba)
    vorschau_bilder.auf_hintergrund(sh).save(os.path.join(OUT_DIR, "vorschau.webp"), "WEBP", quality=88, method=6)
    try: os.remove(ptmp)
    except OSError: pass

    if PROOF_DIR:
        os.makedirs(PROOF_DIR, exist_ok=True); floor.hide_render = False
        shoot(os.path.join(PROOF_DIR, "rcstunt_studio_hero.png"), (-8.8, 7.4, 2.75), (0.0, -0.3, 1.25), 45.0, 1280, 720, transp=False)
        tiles = [
            ((-3.2, 5.2, 1.75), (0.0, 2.2, 1.45), 50.0),
            ((-2.8, 1.5, 2.45), (0.0, 0.2, 1.60), 46.0),
            ((3.5, -5.8, 2.15), (0.0, -3.4, 1.50), 46.0),
            ((-4.5, -3.8, 0.72), (0.0, 0.2, 1.05), 44.0),
        ]
        imgs = []
        for idx, (cl, ct, ln) in enumerate(tiles):
            tp = os.path.join(tempfile.gettempdir(), f"stunt_tile_{idx}.png")
            shoot(tp, cl, ct, ln, 640, 360, transp=False)
            imgs.append(Image.open(tp).convert("RGB"))
            try: os.remove(tp)
            except OSError: pass
        sheet = Image.new("RGB", (1280, 720), (18, 20, 24))
        sheet.paste(imgs[0], (0, 0)); sheet.paste(imgs[1], (640, 0))
        sheet.paste(imgs[2], (0, 360)); sheet.paste(imgs[3], (640, 360))
        sheet.save(os.path.join(PROOF_DIR, "rcstunt_studio_closeup.png"))
        print(f"Extra 330SC v2 proof renders saved to {PROOF_DIR} ({dev})")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    cycles_utils.clear_scene()
    with tempfile.TemporaryDirectory() as tex_dir:
        tex_files, tmp_pngs = generate_textures(tex_dir)
        mats = {
            "rumpf": make_mat("Stunt_Rumpf", tmp_pngs["rumpf"], rough=0.18, metal=0.14, coat=0.90),
            "fluegel": make_mat("Stunt_Fluegel", tmp_pngs["fluegel"], rough=0.20, metal=0.10, coat=0.85),
            "metall": make_mat("Stunt_Metall", tmp_pngs["metall"], rough=0.26, metal=0.68, coat=0.18),
            "rad": make_mat("Stunt_Rad", tmp_pngs["rad"], rough=0.55, metal=0.20, coat=0.0),
            "glas": make_mat("Stunt_Glas", tmp_pngs["glas"], is_glass=True),
            "propdisk": make_mat("Stunt_PropDisk", tmp_pngs["propdisk"], rough=0.5, metal=0.0, coat=0.0, is_alpha=True),
        }
        objs = build_extra330(mats, tex_files)
        export_omegasim(objs)
        render_showcases(objs)


if __name__ == "__main__":
    main()
