#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA / Film-Reference Blender 5.3 generator (v2) for the ViperJet Sport EDF RC jet
in OmegaSim (img/autos/rcflug_jet/).

v2 polish:
  - Un-mirrored dual-flank fuselage texture (top half = left flank +x, bottom half = right flank -x) so VIPERJET/EDF-120/RESCUE read cleanly left-to-right on BOTH sides
  - Outboard cheek intakes (zero white fuselage clipping) + matte-black boundary-layer splitter plates + recessed 12-blade 3D EDF fan & spinner cones
  - Contoured dark-charcoal ejection seats (seatback, side bolsters, headrest, crimson harness), flat matte cockpit coaming, dual MFD bezel & angled green HUD combiner glass
  - Dark gunmetal canopy sill & center bow frame conforming cleanly to bubble canopy
  - Smoothly tapered lofted dorsal spine blending canopy rear seamlessly into vertical tail root
  - 16 overlapping feathered metallic titanium exhaust nozzle petals around glowing EDF core

Usage:
  blender.exe --background --python tools/blender_rcflug_jet.py -- [proof_dir]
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

OUT_DIR = os.path.join(REPO, "img", "autos", "rcflug_jet")
PROOF_DIR = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 1 else None

SPAN = 8.60
HALF_SPAN = SPAN * 0.5
NOSE_NABE = (0.0, -1.06, 2.58)
NOSE_R = 0.22
NOSE_B = 0.13
MAIN_NABE = (1.36, -1.06, -0.35)
MAIN_R = 0.28
MAIN_B = 0.17
EDF_POS = (0.0, 0.08, -3.95)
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


def _fbm(h, w, freqs=(4, 12, 32), seed=91):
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


def naca_sym(n_half=11, thickness=0.105):
    t = thickness
    pts_u, pts_l = [], []
    for i in range(n_half + 1):
        beta = math.pi * i / n_half
        x = 0.5 * (1.0 - math.cos(beta))
        yt = 5.0 * t * (0.2969 * math.sqrt(max(0.0, x)) - 0.1260 * x - 0.3516 * x**2 + 0.2843 * x**3 - 0.1036 * x**4)
        yc = 0.012 * (4.0 * x * (1.0 - x))
        pts_u.append((x, yc + yt))
        pts_l.append((x, yc - yt))
    return pts_u, pts_l


def tile_uv(ix, iy, u, v):
    return ((ix + 0.03 + 0.94 * u) * 0.25, 1.0 - (iy + 0.03 + 0.94 * v) * 0.25)


# ---------------- Procedural PBR Textures ----------------

def _draw_jet_flank(im, nose_left=True):
    """Draw 1024x512 fuselage side livery (py=0 top, py=512 bottom)."""
    W, H = im.size
    dr = ImageDraw.Draw(im)

    def fx(u_from_tail):
        # u_from_tail=0 at tail (-3.95), 1 at nose (+4.15)
        t = (1.0 - u_from_tail) if nose_left else u_from_tail
        return int(round(t * W))

    def poly(pts, fill):
        dr.polygon([(fx(u), int(v * H)) for u, v in pts], fill=fill)

    def line(p0, p1, fill, width):
        dr.line([(fx(p0[0]), int(p0[1] * H)), (fx(p1[0]), int(p1[1] * H))], fill=fill, width=width)

    # Anthracite nose cone cap + dark belly band
    x_n0, x_n1 = sorted((fx(0.88), fx(1.0)))
    dr.rectangle([x_n0, 0, x_n1, H], fill=(24, 28, 34))
    poly([(0.0, 0.62), (1.0, 0.56), (1.0, 1.0), (0.0, 1.0)], (26, 30, 36))
    # Dynamic sweeping crimson-red & charcoal Viper chevrons
    poly([(0.10, 0.26), (0.88, 0.44), (0.88, 0.57), (0.18, 0.43)], (198, 22, 30))
    poly([(0.06, 0.45), (0.88, 0.56), (0.88, 0.62), (0.12, 0.53)], (20, 24, 30))
    poly([(0.04, 0.14), (0.34, 0.28), (0.28, 0.34), (0.02, 0.22)], (198, 22, 30))
    # Gold & crimson pinstripes
    line((0.12, 0.25), (0.88, 0.43), (244, 198, 42), 4)
    line((0.08, 0.54), (0.88, 0.63), (198, 22, 30), 4)
    # Aerospace panel seams & rivet dots
    for u in (0.18, 0.34, 0.50, 0.66, 0.80):
        px = fx(u)
        dr.line([(px, 0), (px, H)], fill=(172, 178, 186), width=2)
        for py in range(18, H, 28):
            dr.ellipse([px + 5, py, px + 7, py + 2], fill=(138, 144, 152))

    # Clean neutral geometric sport-jet livery (no brand names, logos, numbers or text markings)


def generate_textures(tex_dir):
    files, tmp_pngs = {}, {}
    S = 1024

    # 1. Dual-flank fuselage livery (1024x1024: TOP half = left flank +x, BOT half = right flank -x)
    n = _fbm(S, S, (6, 18, 48), seed=21)
    bg = np.clip(236 + 10 * n, 220, 250).astype(np.uint8)
    fu = Image.new("RGB", (S, S), (238, 240, 244))
    left_im = Image.fromarray(np.stack([bg[:512], bg[:512], np.clip(bg[:512] + 2, 0, 255)], -1), "RGB")
    right_im = Image.fromarray(np.stack([bg[512:], bg[512:], np.clip(bg[512:] + 2, 0, 255)], -1), "RGB")
    _draw_jet_flank(left_im, nose_left=True)
    _draw_jet_flank(right_im, nose_left=False)
    fu.paste(left_im, (0, 0))
    fu.paste(right_im, (0, 512))
    cycles_utils.save_webp(fu, os.path.join(OUT_DIR, "jet_rumpf.webp"), quality=88, max_size=1024)
    files["rumpf"] = "jet_rumpf.webp"

    # 2. Wing & tail surfaces
    fl = Image.new("RGB", (S, S), (238, 240, 244))
    fld = ImageDraw.Draw(fl)
    fld.rectangle([0, 520, S, S], fill=(28, 32, 38))
    for sx_b in (160, 420, 680):
        fld.polygon([(sx_b, 520), (sx_b + 120, 520), (sx_b + 60, S), (sx_b - 60, S)], fill=(204, 24, 32))
    fld.polygon([(0, 0), (S, 0), (S, 140), (0, 230)], fill=(198, 22, 30))
    fld.polygon([(700, 0), (S, 0), (S, 520), (610, 520)], fill=(198, 22, 30))
    fld.polygon([(610, 0), (695, 0), (605, 520), (545, 520)], fill=(24, 28, 34))
    fld.line([(540, 0), (490, 520)], fill=(244, 198, 42), width=7)
    for px in (220, 420, 620, 820):
        fld.line([(px, 0), (px, 520)], fill=(165, 170, 178), width=2)
    fld.line([(0, 395), (S, 395)], fill=(110, 116, 124), width=3)
    # Clean unmarked wings (no brand names or stencil text)
    cycles_utils.save_webp(fl, os.path.join(OUT_DIR, "jet_fluegel.webp"), quality=88, max_size=1024)
    files["fluegel"] = "jet_fluegel.webp"

    # 3. Details atlas (4x4)
    T = S // 4
    at = Image.new("RGB", (S, S), (48, 52, 58))
    ad = ImageDraw.Draw(at)
    def tb(ix, iy): return (ix * T, iy * T, (ix + 1) * T, (iy + 1) * T)
    an = _fbm(T, T, (4, 16, 64), seed=12)
    al = np.clip(198 + 26 * an, 0, 255).astype(np.uint8)
    at.paste(Image.fromarray(np.stack([al, al, np.clip(al + 6, 0, 255)], -1)), (0, 0))           # (0,0) brushed alloy
    for cy in range(0, T, 8):
        for cx in range(0, T, 8):
            c = 34 if ((cx // 8 + cy // 8) % 2 == 0) else 20
            ad.rectangle([T + cx, cy, T + cx + 7, cy + 7], fill=(c, c + 2, c + 5))               # (1,0) carbon
    ad.rectangle(tb(2, 0), fill=(198, 24, 30))                                                    # (2,0) crimson harness/accent
    th = np.zeros((T, T, 3), dtype=np.float32); tr = np.linspace(0, 1, T)[:, None]
    th[..., 0] = 148 - 34 * tr + 14 * an; th[..., 1] = 142 - 12 * tr + 12 * an; th[..., 2] = 152 + 48 * tr + 14 * an
    at.paste(Image.fromarray(np.clip(th, 0, 255).astype(np.uint8)), (3 * T, 0))                  # (3,0) titanium shroud
    cx_e, cy_e = T // 2, T + T // 2
    ad.rectangle(tb(0, 1), fill=(14, 18, 28))                                                     # (0,1) afterburner glow core
    for r_ in range(118, 12, -8):
        k = (118 - r_) / 106.0
        col = (int(28 + 225 * k**1.6), int(85 + 135 * k**1.2), int(215 + 38 * k))
        ad.ellipse([cx_e - r_, cy_e - r_, cx_e + r_, cy_e + r_], fill=col)
    ad.rectangle(tb(1, 1), fill=(14, 16, 22))                                                     # (1,1) dark EDF duct wall
    ad.rectangle(tb(2, 1), fill=(26, 28, 34))                                                     # (2,1) dark charcoal cockpit/seat
    ad.rectangle(tb(3, 1), fill=(16, 20, 26))                                                     # (3,1) dual MFD cockpit panel
    ad.rectangle([3 * T + 22, T + 58, 3 * T + 120, T + 190], fill=(12, 48, 86), outline=(140, 190, 235), width=4)
    ad.rectangle([3 * T + 138, T + 58, 3 * T + 234, T + 190], fill=(14, 62, 54), outline=(110, 228, 178), width=4)
    ad.rectangle(tb(0, 2), fill=(32, 36, 44))                                                     # (0,2) gunmetal frame/splitter
    ad.rectangle(tb(1, 2), fill=(238, 240, 244))                                                  # (1,2) pearl white spine
    ad.rectangle(tb(2, 2), fill=(22, 24, 28))                                                     # (2,2) matte black coaming
    ad.rectangle(tb(3, 2), fill=(62, 210, 128))                                                   # (3,2) HUD combiner green tint
    ad.rectangle(tb(0, 3), fill=(58, 62, 70))                                                     # (0,3) dark titanium nozzle petals
    ad.rectangle(tb(1, 3), fill=(186, 192, 202))                                                  # (1,3) EDF spinner/blade silver
    cycles_utils.save_webp(at, os.path.join(OUT_DIR, "jet_metall.webp"), quality=88, max_size=1024)
    files["metall"] = "jet_metall.webp"

    # 4. Wheel texture
    wh = Image.new("RGB", (512, 512), (24, 26, 30))
    wd = ImageDraw.Draw(wh)
    wd.rectangle([0, 0, 256, 512], fill=(28, 30, 34))
    for gx in (58, 118, 178): wd.rectangle([gx, 0, gx + 10, 512], fill=(12, 13, 16))
    cx_r, cy_r = 384, 256
    wd.rectangle([256, 0, 512, 512], fill=(176, 182, 192))
    wd.ellipse([cx_r - 112, cy_r - 112, cx_r + 112, cy_r + 112], fill=(214, 220, 228))
    wd.ellipse([cx_r - 86, cy_r - 86, cx_r + 86, cy_r + 86], fill=(38, 42, 50))
    for sp in range(5):
        a = 2.0 * math.pi * sp / 5.0
        wd.line([(cx_r, cy_r), (cx_r + math.cos(a) * 84, cy_r + math.sin(a) * 84)], fill=(206, 212, 222), width=16)
    wd.ellipse([cx_r - 24, cy_r - 24, cx_r + 24, cy_r + 24], fill=(198, 22, 30))
    cycles_utils.save_webp(wh, os.path.join(OUT_DIR, "jet_rad.webp"), quality=88, max_size=512)
    files["rad"] = "jet_rad.webp"

    # 5. Smoked blue-tinted bubble canopy glass (RGBA)
    gl = Image.new("RGBA", (256, 256), (110, 152, 192, 92))
    ImageDraw.Draw(gl).rectangle([0, 0, 255, 255], outline=(20, 24, 32, 185), width=8)
    cycles_utils.save_webp(gl, os.path.join(OUT_DIR, "jet_glas.webp"), quality=86, alpha=True, max_size=256)
    files["glas"] = "jet_glas.webp"

    for k, fn in files.items():
        tp = os.path.join(tex_dir, f"{k}.png")
        Image.open(os.path.join(OUT_DIR, fn)).save(tp)
        tmp_pngs[k] = tp
    return files, tmp_pngs


def make_mat(name, png_path, rough=0.18, metal=0.15, coat=0.85, is_glass=False):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree; bsdf = nt.nodes.get("Principled BSDF")
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = bpy.data.images.load(png_path, check_existing=True)
    nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough; bsdf.inputs["Metallic"].default_value = metal
    if "Coat Weight" in bsdf.inputs and coat > 0: bsdf.inputs["Coat Weight"].default_value = coat
    if is_glass:
        bsdf.inputs["Alpha"].default_value = 0.34; bsdf.inputs["Roughness"].default_value = 0.04
        if "Transmission Weight" in bsdf.inputs: bsdf.inputs["Transmission Weight"].default_value = 0.45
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


# ---------------- ViperJet Geometry Builder ----------------

def build_viperjet(mats, tex_files):
    objs = []
    t_up, t_lo = naca_sym(n_half=10, thickness=0.105)

    stations = [
        (-3.90, 0.30, 0.30, 0.30, 0.08, 2.0),
        (-3.40, 0.39, 0.38, 0.36, 0.08, 2.0),
        (-2.50, 0.50, 0.49, 0.44, 0.09, 2.1),
        (-1.40, 0.62, 0.60, 0.50, 0.09, 2.2),
        (-0.50, 0.72, 0.62, 0.52, 0.06, 2.3),
        (0.35,  0.74, 0.56, 0.52, 0.04, 2.3),
        (0.50,  0.73, 0.55, 0.52, 0.04, 2.3),
        (1.30,  0.64, 0.48, 0.48, 0.02, 2.2),
        (1.94,  0.55, 0.42, 0.43, -0.01, 2.1),
        (2.15,  0.52, 0.40, 0.41, -0.02, 2.1),
        (2.95,  0.39, 0.32, 0.32, -0.07, 2.0),
        (3.55,  0.24, 0.21, 0.20, -0.13, 2.0),
        (3.96,  0.10, 0.09, 0.09, -0.17, 2.0),
        (4.12,  0.025, 0.025, 0.025, -0.18, 2.0),
    ]
    n_seg = 32
    f_rings = []
    for z, hw, ht, hb, yc, pe in stations:
        r = []
        for k in range(n_seg):
            a = 2.0 * math.pi * k / n_seg
            ca, sa = math.cos(a), math.sin(a)
            px = math.copysign(abs(ca) ** (2.0 / pe), ca) * hw
            py = math.copysign(abs(sa) ** (2.0 / pe), sa) * (ht if sa >= 0 else hb) + yc
            # Recess upper cockpit well (|x| < 0.42, z in [0.50, 1.94]) below JET_Tub floor (y=0.25)
            # while keeping outer ViperJet fuselage flanks (|x| >= 0.44) 100% intact!
            if 0.48 <= z <= 1.96 and py > 0.24 and abs(px) < 0.43:
                blend = max(0.0, min(1.0, (0.43 - abs(px)) / 0.09))
                py = py * (1.0 - blend) + 0.24 * blend
            r.append((px, py, z))
        f_rings.append(r)

    # Dual-flank UV mapping per quad midpoint x (LEFT +x -> top half v in 0.5..1.0, u from nose; RIGHT -x -> bot half v in 0..0.5, u from tail!)
    bm_fu = bmesh.new(); uv_fu = bm_fu.loops.layers.uv.new("UVMap")
    br = [[bm_fu.verts.new(to_bl(p)) for p in r] for r in f_rings]
    for ir in range(len(f_rings) - 1):
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            pts_q = (f_rings[ir][j], f_rings[ir][jn], f_rings[ir + 1][jn], f_rings[ir + 1][j])
            is_left = (sum(p[0] for p in pts_q) >= 0.0)
            f = bm_fu.faces.new((br[ir][j], br[ir][jn], br[ir + 1][jn], br[ir + 1][j])); f.smooth = True
            for lp, p, st_i in zip(f.loops, pts_q, (ir, ir, ir + 1, ir + 1)):
                u_tail = (p[2] + 3.95) / 8.10
                u = (1.0 - u_tail) if is_left else u_tail
                yc_loc = stations[st_i][4]
                ht_loc = max(0.05, stations[st_i][2])
                hb_loc = max(0.05, stations[st_i][3])
                yn = (p[1] - yc_loc) / (ht_loc if p[1] >= yc_loc else hb_loc)  # +1 top .. -1 bottom
                v_loc = 0.5 - 0.44 * max(-1.0, min(1.0, yn))  # 0.06 top .. 0.94 bottom
                v = (1.0 - 0.5 * v_loc) if is_left else (0.5 - 0.5 * v_loc)
                lp[uv_fu].uv = (max(0.005, min(0.995, u)), max(0.005, min(0.995, v)))
    # Cap nose cleanly
    vc_n = bm_fu.verts.new(sum((v.co for v in br[-1]), Vector()) / n_seg)
    for j in range(n_seg):
        jn = (j + 1) % n_seg
        f = bm_fu.faces.new((vc_n, br[-1][j], br[-1][jn])); f.smooth = True
        for lp in f.loops: lp[uv_fu].uv = (0.96, 0.75)

    # Smoothly blended lofted dorsal spine tapering cleanly from canopy rear into vertical tail root!
    sp_st = [
        (-0.26, 0.28, 0.62, 0.50),
        (-0.65, 0.24, 0.70, 0.52),
        (-1.25, 0.18, 0.68, 0.50),
        (-1.90, 0.13, 0.62, 0.46),
        (-2.45, 0.08, 0.52, 0.40),
        (-2.95, 0.04, 0.42, 0.34),
    ]
    sp_rings = []
    for sz, hw_s, yt_s, yb_s in sp_st:
        sp_rings.append([(-hw_s, yb_s, sz), (-hw_s * 0.72, 0.5 * (yb_s + yt_s), sz), (0.0, yt_s, sz), (hw_s * 0.72, 0.5 * (yb_s + yt_s), sz), (hw_s, yb_s, sz)])
    _add_loft(bm_fu, uv_fu, sp_rings, lambda ir, j, nr, ns: (0.45, 0.90), cap_start=True, cap_end=True)

    # Nose pitot tube probe
    _add_tube(bm_fu, uv_fu, [(0.0, -0.18, 4.10), (0.0, -0.18, 4.42)], [0.016, 0.007], 12, lambda ir, j, nr, ns: (0.05, 0.75))
    objs.append(finish_obj(bm_fu, "Rumpf", mats["rumpf"], "karosserie", tex_files["rumpf"], sharp_deg=48))

    # 2. Outboard Cheek Intakes (zero fuselage clipping!) + Splitter Plates + 12-Blade 3D EDF Fans + Feathered Nozzle!
    bm_in = bmesh.new(); uv_in = bm_in.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        # Matte-black boundary-layer splitter plate separating intake duct from fuselage wall
        _add_box(bm_in, uv_in, (sx * 0.64, 0.02, 1.56), (0.024, 0.36, 0.44), uv_tile=(0, 2))
        # Outboard cheek nacelle clearly proud of the fuselage curve (xc shifted outboard!)
        in_st = [
            (-1.20, 0.64, 0.24, 0.22, 0.02),
            (-0.35, 0.76, 0.27, 0.26, 0.03),
            (0.60,  0.80, 0.26, 0.27, 0.03),
            (1.38,  0.74, 0.22, 0.25, 0.02),
            (1.68,  0.70, 0.20, 0.23, 0.02),
        ]
        rings_i = [[(sx * (xc + rx * math.cos(2 * math.pi * k / 20.0)), yc + ry * math.sin(2 * math.pi * k / 20.0), z) for k in range(20)] for z, xc, rx, ry, yc in in_st]
        _add_loft(bm_in, uv_in, rings_i, lambda ir, j, nr, ns: tile_uv(0, 2, j / ns, ir / max(1, nr - 1)), cap_start=True, cap_end=False)
        # Outer dark intake lip fairing
        _add_tube(bm_in, uv_in, [(sx * 0.70, 0.02, 1.58), (sx * 0.70, 0.02, 1.72)], [0.215, 0.20], 24, lambda ir, j, nr, ns: tile_uv(0, 2, j / ns, ir), cap_start=False, cap_end=False)
        # Dark recessed duct backdrop disc
        _add_tube(bm_in, uv_in, [(sx * 0.70, 0.02, 1.44), (sx * 0.70, 0.02, 1.48)], 0.195, 24, lambda ir, j, nr, ns: tile_uv(1, 1, 0.5, 0.5))
        # Real 3D EDF aluminum spinner cone + 12 fan blades inside each duct!
        _add_tube(bm_in, uv_in, [(sx * 0.70, 0.02, 1.48), (sx * 0.70, 0.02, 1.62)], [0.058, 0.014], 16, lambda ir, j, nr, ns: tile_uv(1, 3, j / ns, ir))
        for ib in range(12):
            ba = 2.0 * math.pi * ib / 12.0
            ca, sa = math.cos(ba), math.sin(ba)
            _add_tube(bm_in, uv_in, [(sx * 0.70 + ca * 0.045, 0.02 + sa * 0.045, 1.51), (sx * 0.70 + ca * 0.185, 0.02 + sa * 0.185, 1.525)], [0.016, 0.010], 6, lambda ir, j, nr, ns: tile_uv(1, 3, 0.5, 0.5))

    # Titanium shroud + closed 16-petal feathered exhaust nozzle cone (overlapping sheet-metal turkey feathers) + glowing EDF core
    _add_tube(bm_in, uv_in, [(0.0, 0.08, -3.72), (0.0, 0.08, -4.04)], [0.34, 0.305], 32, lambda ir, j, nr, ns: tile_uv(3, 0, j / ns, ir), cap_end=False)
    noz_rings = []
    for iz, (nz, nr0, corrug) in enumerate(((-4.00, 0.304, 0.004), (-4.12, 0.285, 0.010), (-4.24, 0.260, 0.012))):
        noz_rings.append([
            (math.cos(2 * math.pi * k / 32) * (nr0 + (corrug if k % 2 == 0 else -corrug)),
             0.08 + math.sin(2 * math.pi * k / 32) * (nr0 + (corrug if k % 2 == 0 else -corrug)),
             nz)
            for k in range(32)
        ])
    _add_loft(bm_in, uv_in, noz_rings, lambda ir, j, nr, ns: tile_uv(0 if (j // 2) % 2 == 0 else 3, 3 if (j // 2) % 2 == 0 else 0, j / ns, ir / max(1, nr - 1)), cap_start=False, cap_end=False)
    _add_tube(bm_in, uv_in, [(0.0, 0.08, -3.90), (0.0, 0.08, -4.10)], 0.242, 28, lambda ir, j, nr, ns: tile_uv(0, 1, 0.5 + 0.44 * math.cos(2 * math.pi * j / ns), 0.5 + 0.44 * math.sin(2 * math.pi * j / ns)))

    objs.append(finish_obj(bm_in, "Triebwerk_Cockpit", mats["metall"], "anbau", tex_files["metall"], sharp_deg=44))

    # Exterior-only legacy cockpit interior separated into Cockpit_Innen (hidden in VR/cockpit view via cockpitAusblenden)
    bm_ci = bmesh.new(); uv_ci = bm_ci.loops.layers.uv.new("UVMap")
    _add_box(bm_ci, uv_ci, (0.0, 0.40, 1.02), (0.76, 0.14, 1.96), uv_tile=(2, 2))
    for sz in (0.36, 1.18):
        _add_box(bm_ci, uv_ci, (0.0, 0.56, sz), (0.32, 0.34, 0.11), uv_tile=(2, 1))
        _add_box(bm_ci, uv_ci, (0.0, 0.74, sz - 0.03), (0.18, 0.11, 0.09), uv_tile=(2, 1))
        for sbx in (-0.17, 0.17):
            _add_box(bm_ci, uv_ci, (sbx, 0.56, sz + 0.06), (0.055, 0.30, 0.11), uv_tile=(0, 2))
            _add_box(bm_ci, uv_ci, (sbx * 0.42, 0.61, sz + 0.055), (0.04, 0.24, 0.015), uv_tile=(2, 0))
    # Flat-topped matte-black cockpit glare shield coaming + recessed dual MFD bezel + tucked HUD combiner
    _add_box(bm_ci, uv_ci, (0.0, 0.49, 1.88), (0.48, 0.12, 0.30), uv_tile=(2, 2))
    _add_box(bm_ci, uv_ci, (0.0, 0.49, 1.72), (0.36, 0.10, 0.03), uv_tile=(3, 1))
    _add_box(bm_ci, uv_ci, (0.0, 0.61, 1.86), (0.14, 0.10, 0.010), uv_tile=(3, 2))

    # Gunmetal canopy sill & center bow frame conforming cleanly to bubble canopy!
    for sx in (1.0, -1.0):
        sill_pts = [(sx * 0.43, 0.54, -0.22), (sx * 0.46, 0.51, 0.35), (sx * 0.46, 0.47, 1.05), (sx * 0.42, 0.38, 1.65), (sx * 0.34, 0.30, 2.12)]
        _add_tube(bm_ci, uv_ci, sill_pts, 0.022, 24, lambda ir, j, nr, ns: tile_uv(0, 2, 0.5, 0.5))
    bow_pts = [(0.45 * math.cos(math.pi * k / 32), 0.44 + 0.51 * math.sin(math.pi * k / 32), 1.48) for k in range(33)]
    _add_tube(bm_ci, uv_ci, bow_pts, 0.022, 24, lambda ir, j, nr, ns: tile_uv(0, 2, 0.5, 0.5))

    objs.append(finish_obj(bm_ci, "Cockpit_Innen", mats["metall"], "anbau", tex_files["metall"], sharp_deg=44))

    bm_st = bmesh.new(); uv_st = bm_st.loops.layers.uv.new("UVMap")
    _add_tube(bm_st, uv_st, [(0.0, 0.48, 1.54), (0.0, 0.74, 1.50)], [0.022, 0.028], 12, lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
    objs.append(finish_obj(bm_st, "Steuerknueppel", mats["metall"], "anbau", tex_files["metall"], extra={"knueppel": True, "pivot": [0.0, 0.48, 1.54]}))

    # Smoked bubble jet canopy
    bm_gl = bmesh.new(); uv_gl = bm_gl.loops.layers.uv.new("UVMap")
    c_st = [(-0.22, 0.44, 0.52, 0.54), (0.28, 0.46, 0.90, 0.52), (0.95, 0.46, 1.00, 0.47), (1.58, 0.42, 0.88, 0.39), (2.12, 0.34, 0.62, 0.30), (2.44, 0.22, 0.40, 0.22)]
    c_rings = [[(hw * math.cos(math.pi - math.pi * k / 19.0), yb + (yt - yb) * math.sin(math.pi * k / 19.0), z) for k in range(20)] for z, hw, yt, yb in c_st]
    b_cr = [[bm_gl.verts.new(to_bl(p)) for p in r] for r in c_rings]
    for ir in range(len(b_cr) - 1):
        for j in range(19):
            f = bm_gl.faces.new((b_cr[ir][j], b_cr[ir][j + 1], b_cr[ir + 1][j + 1], b_cr[ir + 1][j])); f.smooth = True
            for lp in f.loops: lp[uv_gl].uv = (j / 19.0, ir / (len(b_cr) - 1))
    objs.append(finish_obj(bm_gl, "Kabine", mats["glas"], "glas", tex_files["glas"], extra={"canopy": True, "canopyWeg": [0.0, 0.04, -0.52]}, sharp_deg=55))

    # 3. Swept Low-Mid NACA Wings + Upturned Winglets + Flaps & Ailerons
    def wing_sec(u):
        return 0.56 + u * (HALF_SPAN - 0.56), 0.72 - u * 1.48, -1.25 - u * 0.16, -0.14 + u * 0.22

    def wing_ring(x, le, te, y, c0, c1, thick=0.105):
        ch = le - te
        cs = [c0 + (c1 - c0) * (0.5 * (1.0 - math.cos(math.pi * i / 9))) for i in range(10)]
        def iy(curve, c):
            for i in range(len(curve) - 1):
                if curve[i][0] <= c <= curve[i + 1][0]:
                    t = (c - curve[i][0]) / max(1e-6, curve[i + 1][0] - curve[i][0])
                    return curve[i][1] + (curve[i + 1][1] - curve[i][1]) * t
            return curve[-1][1]
        pts = [(x, y + iy(t_up, c) * ch * (thick / 0.105), le - c * ch) for c in cs]
        pts += [(x, y + iy(t_lo, c) * ch * (thick / 0.105), le - c * ch) for c in reversed(cs[1:-1])]
        return pts

    for side_lbl, sx in (("links", 1.0), ("rechts", -1.0)):
        bm_w = bmesh.new(); uv_w = bm_w.loops.layers.uv.new("UVMap")
        rings_w = [wing_ring(sx * wing_sec(u)[0], wing_sec(u)[1], wing_sec(u)[2], wing_sec(u)[3], 0.0, 0.76) for u in (0.0, 0.25, 0.50, 0.75, 0.94, 1.0)]
        if sx < 0: rings_w = [list(reversed(r)) for r in rings_w]
        xw, lew, tew, yw = wing_sec(1.0)
        for u_wl, dx, dy, dz in ((0.4, 0.09, 0.28, -0.18), (0.85, 0.15, 0.62, -0.44), (1.0, 0.17, 0.72, -0.52)):
            r_wl = wing_ring(sx * (xw + dx), lew + dz, tew + dz * 0.6 + 0.15 * u_wl, yw + dy, 0.0, 0.78, thick=0.07)
            rings_w.append(r_wl if sx > 0 else list(reversed(r_wl)))
        _add_loft(bm_w, uv_w, rings_w, lambda ir, j, nr, ns: (min(0.98, ir / max(1, nr - 1)), 0.08 + 0.36 * (j / ns)), cap_start=True, cap_end=True)
        objs.append(finish_obj(bm_w, f"Flaeche {side_lbl}", mats["fluegel"], "karosserie", tex_files["fluegel"], sharp_deg=44))

        bm_kl = bmesh.new(); uv_kl = bm_kl.loops.layers.uv.new("UVMap")
        x0, l0, t0, y0 = wing_sec(0.04); x1, l1, t1, y1 = wing_sec(0.46)
        r0 = wing_ring(sx * x0, l0, t0, y0, 0.76, 1.0); r1 = wing_ring(sx * x1, l1, t1, y1, 0.76, 1.0)
        _add_loft(bm_kl, uv_kl, [r0, r1] if sx > 0 else [list(reversed(r0)), list(reversed(r1))], lambda ir, j, nr, ns: (0.1 + 0.35 * ir, 0.42), cap_start=True, cap_end=True)
        p0 = [round(sx * x0, 4), round(y0, 4), round(l0 - 0.76 * (l0 - t0), 4)]
        p1 = [round(sx * x1, 4), round(y1, 4), round(l1 - 0.76 * (l1 - t1), 4)]
        objs.append(finish_obj(bm_kl, f"Klappe {side_lbl}", mats["fluegel"], "karosserie", tex_files["fluegel"], extra={"klappe": True, "scharnier": [p0, p1] if sx > 0 else [p1, p0]}))

        bm_qr = bmesh.new(); uv_qr = bm_qr.loops.layers.uv.new("UVMap")
        x0, l0, t0, y0 = wing_sec(0.50); x1, l1, t1, y1 = wing_sec(0.96)
        r0 = wing_ring(sx * x0, l0, t0, y0, 0.76, 1.0); r1 = wing_ring(sx * x1, l1, t1, y1, 0.76, 1.0)
        _add_loft(bm_qr, uv_qr, [r0, r1] if sx > 0 else [list(reversed(r0)), list(reversed(r1))], lambda ir, j, nr, ns: (0.5 + 0.42 * ir, 0.42), cap_start=True, cap_end=True)
        p0 = [round(sx * x0, 4), round(y0, 4), round(l0 - 0.76 * (l0 - t0), 4)]
        p1 = [round(sx * x1, 4), round(y1, 4), round(l1 - 0.76 * (l1 - t1), 4)]
        objs.append(finish_obj(bm_qr, f"Querruder {side_lbl}", mats["fluegel"], "karosserie", tex_files["fluegel"], extra={"ruder": "quer", "scharnier": [p0, p1] if sx > 0 else [p1, p0]}))

    # 4. Swept Horizontal Tail + Elevator
    bm_hl = bmesh.new(); uv_hl = bm_hl.loops.layers.uv.new("UVMap")
    bm_hr = bmesh.new(); uv_hr = bm_hr.loops.layers.uv.new("UVMap")
    r_hl, r_hr = [], []
    for u in (-1.0, -0.5, 0.0, 0.5, 1.0):
        ax = abs(u); le, te, y = -2.72 - ax * 0.62, -3.72 - ax * 0.16, 0.22 + ax * 0.08
        r_hl.append(wing_ring(u * 1.92, le, te, y, 0.0, 0.72, thick=0.085))
        r_hr.append(wing_ring(u * 1.92, le, te, y, 0.72, 1.0, thick=0.085))
    _add_loft(bm_hl, uv_hl, r_hl, lambda ir, j, nr, ns: (0.3 + 0.5 * (ir / max(1, nr - 1)), 0.22), cap_start=True, cap_end=True)
    _add_loft(bm_hr, uv_hr, r_hr, lambda ir, j, nr, ns: (0.72, 0.22), cap_start=True, cap_end=True)
    objs.append(finish_obj(bm_hl, "Hoehenleitwerk", mats["fluegel"], "karosserie", tex_files["fluegel"]))
    objs.append(finish_obj(bm_hr, "Hoehenruder", mats["fluegel"], "karosserie", tex_files["fluegel"], extra={"ruder": "hoehe", "scharnier": [[0.0, 0.24, -3.44], [1.0, 0.24, -3.44]]}))

    # 5. Swept Vertical Fin + Rudder
    def v_ring(u, c0, c1):
        y, le, te = 0.34 + u * 1.72, -2.25 - u * 1.38, -3.86 - u * 0.34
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
    vus = [0.0, 0.25, 0.55, 0.85, 1.0]
    _add_loft(bm_sl, uv_sl, [v_ring(u, 0.0, 0.72) for u in vus], lambda ir, j, nr, ns: (0.65 + 0.30 * (ir / max(1, nr - 1)), 0.16 + 0.32 * (j / ns)), cap_start=True, cap_end=True)
    _add_loft(bm_sr, uv_sr, [v_ring(u, 0.72, 1.0) for u in vus], lambda ir, j, nr, ns: (0.88, 0.30), cap_start=True, cap_end=True)
    objs.append(finish_obj(bm_sl, "Seitenleitwerk", mats["fluegel"], "karosserie", tex_files["fluegel"]))
    objs.append(finish_obj(bm_sr, "Seitenruder", mats["fluegel"], "karosserie", tex_files["fluegel"], extra={"ruder": "seite", "scharnier": [[0.0, 0.36, -3.42], [0.0, 2.02, -3.96]]}))

    # 6. Retractable Tricycle Landing Gear
    def build_wheel(name, ctr, r, b, fw_ex):
        cx, cy, cz = ctr; n_seg = 28
        prof = [(-b * 0.48, r * 0.58), (-b * 0.52, r * 0.76), (-b * 0.44, r * 0.94), (-b * 0.22, r * 1.00), (0.0, r * 1.01), (b * 0.22, r * 1.00), (b * 0.44, r * 0.94), (b * 0.52, r * 0.76), (b * 0.48, r * 0.58)]
        bm_t = bmesh.new(); uv_t = bm_t.loops.layers.uv.new("UVMap")
        vs = [[bm_t.verts.new(to_bl((cx + px, cy + pr * math.cos(2 * math.pi * k / n_seg), cz + pr * math.sin(2 * math.pi * k / n_seg)))) for (px, pr) in prof] for k in range(n_seg)]
        np_ = len(prof)
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            for j in range(np_ - 1):
                f = bm_t.faces.new((vs[k][j], vs[kn][j], vs[kn][j + 1], vs[k][j + 1])); f.smooth = True
                for lp, uvc in zip(f.loops, ((0.46 * (j / (np_ - 1)), 1 - k / n_seg), (0.46 * (j / (np_ - 1)), 1 - (k + 1) / n_seg), (0.46 * ((j + 1) / (np_ - 1)), 1 - (k + 1) / n_seg), (0.46 * ((j + 1) / (np_ - 1)), 1 - k / n_seg))):
                    lp[uv_t].uv = uvc
        ex = {"nabe": [round(cx, 4), round(cy, 4), round(cz, 4)], "radR": r}; ex.update(fw_ex)
        objs.append(finish_obj(bm_t, f"{name} Reifen", mats["rad"], "anbau", tex_files["rad"], extra=ex))
        bm_h = bmesh.new(); uv_h = bm_h.loops.layers.uv.new("UVMap"); rr = r * 0.60
        for sx_ in (1.0, -1.0):
            vc = bm_h.verts.new(to_bl((cx + sx_ * b * 0.46, cy, cz)))
            ring = [bm_h.verts.new(to_bl((cx + sx_ * b * 0.40, cy + rr * math.cos(2 * math.pi * k / n_seg), cz + rr * math.sin(2 * math.pi * k / n_seg)))) for k in range(n_seg)]
            for k in range(n_seg):
                kn = (k + 1) % n_seg
                f = bm_h.faces.new((vc, ring[kn], ring[k]) if sx_ > 0 else (vc, ring[k], ring[kn])); f.smooth = True
                a0, a1 = 2 * math.pi * k / n_seg, 2 * math.pi * kn / n_seg
                uvs = [(0.75, 0.50), (0.75 + 0.21 * math.cos(a1), 0.50 + 0.21 * math.sin(a1)), (0.75 + 0.21 * math.cos(a0), 0.50 + 0.21 * math.sin(a0))]
                if sx_ < 0: uvs = [uvs[0], uvs[2], uvs[1]]
                for lp, uvc in zip(f.loops, uvs): lp[uv_h].uv = uvc
        objs.append(finish_obj(bm_h, f"{name} Felge", mats["rad"], "anbau", tex_files["rad"], extra=dict(ex)))

    fw_l = {"fahrwerk": "links", "fwPivot": [1.36, -0.10, -0.35], "fwAxis": [0, 0, 1], "fwMax": -1.48, "fwTuck": 0.16}
    fw_r = {"fahrwerk": "rechts", "fwPivot": [-1.36, -0.10, -0.35], "fwAxis": [0, 0, 1], "fwMax": 1.48, "fwTuck": 0.16}
    fw_n = {"fahrwerk": "heck", "fwPivot": [0.0, -0.32, 2.58], "fwAxis": [1, 0, 0], "fwMax": -1.55, "fwTuck": 0.0}
    for lbl, sx, ex in (("Fahrwerk links", 1.0, fw_l), ("Fahrwerk rechts", -1.0, fw_r)):
        bm_f = bmesh.new(); uv_f = bm_f.loops.layers.uv.new("UVMap")
        _add_tube(bm_f, uv_f, [(sx * 1.24, -0.10, -0.35), (sx * 1.24, -0.78, -0.35)], [0.056, 0.044], 24, lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir))
        _add_tube(bm_f, uv_f, [(sx * 1.24, -0.78, -0.35), (sx * 1.24, MAIN_NABE[1], MAIN_NABE[2])], [0.040, 0.036], 20, lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir))
        _add_tube(bm_f, uv_f, [(sx * 1.18, MAIN_NABE[1], MAIN_NABE[2]), (sx * (MAIN_NABE[0] + 0.11), MAIN_NABE[1], MAIN_NABE[2])], 0.032, 16, lambda ir, j, nr, ns: tile_uv(0, 0, 0.5, 0.5))
        objs.append(finish_obj(bm_f, lbl, mats["metall"], "anbau", tex_files["metall"], extra=ex))
        build_wheel(f"Rad {lbl.split()[-1]}", (sx * MAIN_NABE[0], MAIN_NABE[1], MAIN_NABE[2]), MAIN_R, MAIN_B, ex)
    bm_fn = bmesh.new(); uv_fn = bm_fn.loops.layers.uv.new("UVMap")
    _add_tube(bm_fn, uv_fn, [(0.0, -0.32, 2.58), (0.0, -0.84, 2.58)], [0.046, 0.038], 20, lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir))
    for sx in (1.0, -1.0): _add_tube(bm_fn, uv_fn, [(sx * 0.045, -0.84, 2.58), (sx * 0.095, NOSE_NABE[1], NOSE_NABE[2])], 0.024, 12, lambda ir, j, nr, ns: tile_uv(0, 0, 0.5, 0.5))
    objs.append(finish_obj(bm_fn, "Bugfahrwerk", mats["metall"], "anbau", tex_files["metall"], extra=fw_n))
    build_wheel("Bugrad", NOSE_NABE, NOSE_R, NOSE_B, fw_n)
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
            f_idx = []
            for li in tri.loops:
                lp = me.loops[li]; v = me.vertices[lp.vertex_index]
                cn = lp.normal if hasattr(lp, "normal") else v.normal
                u, vv = (uv_layer[li].uv[0], 1.0 - uv_layer[li].uv[1]) if uv_layer else (0.5, 0.5)
                key = (lp.vertex_index, int(round(cn.x * 500)), int(round(cn.y * 500)), int(round(cn.z * 500)), int(round(u * 2000)), int(round(vv * 2000)))
                vi = vert_map.get(key)
                if vi is None:
                    vi = len(verts); vert_map[key] = vi; verts.append((-v.co.x, v.co.z, v.co.y, -cn.x, cn.z, cn.y, u, vv))
                f_idx.append(vi)
            if f_idx[0] != f_idx[1] and f_idx[1] != f_idx[2] and f_idx[0] != f_idx[2]: tris.extend(f_idx)
        oe.to_mesh_clear()
        E = np.asarray(verts, dtype="<f4"); I = np.asarray(tris, dtype="<u2")
        if len(E) > MAX_VERTS_PER_PART: raise RuntimeError(f"{obj.name} exceeds uint16")
        lo_all = np.minimum(lo_all, E[:, :3].min(0)); hi_all = np.maximum(hi_all, E[:, :3].max(0))
        ecken_all.append(E); idx_all.append(I)
        extra = json.loads(obj.get("os_extra", "{}"))
        t = {"name": obj.get("os_name", obj.name), "rolle": obj.get("os_rolle", "anbau"), "gruppe": "auto", "tex": obj.get("os_tex", ""), "ecke0": int(e0), "ecken": int(len(E)), "index0": int(i0), "indizes": int(len(I))}
        t.update(extra); teile.append(t); e0 += len(E); i0 += len(I)

    E_tot = np.concatenate(ecken_all, axis=0); I_tot = np.concatenate(idx_all, axis=0)
    with open(os.path.join(OUT_DIR, "auto.bin"), "wb") as f: f.write(E_tot.tobytes()); f.write(I_tot.tobytes())
    laenge, breite, hoehe = float(hi_all[2] - lo_all[2]), float(hi_all[0] - lo_all[0]), float(hi_all[1] - lo_all[1])
    reifen = {"radius": MAIN_R, "breite": MAIN_B, "spur": MAIN_NABE[0] * 2.0, "bodenfreiheit": 0.0}
    meta = {
        "name": "ViperJet Sport EDF RC", "kennung": "rcflug_jet",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_rcflug_jet.py)",
        "lizenz": "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_tot)), "indizes": int(len(I_tot)), "indexAb": int(E_tot.nbytes), "schritt": 32,
        "teile": teile, "flugzeug": True, "flugTyp": "jet", "prop": list(EDF_POS), "unten": round(float(lo_all[1]), 4),
        "fahrwerk": {
            "haupt": [MAIN_NABE[0], round(MAIN_NABE[1] - MAIN_R, 4), MAIN_NABE[2]],
            "heck": [NOSE_NABE[0], round(NOSE_NABE[1] - NOSE_R, 4), NOSE_NABE[2]],
            "rHaupt": MAIN_R, "rHeck": NOSE_R, "spitze": [round(HALF_SPAN + 0.16, 3), 0.72, -1.25], "propR": 0.0,
            "oben": [[0.0, 1.00, 0.95], [0.0, round(float(hi_all[1]), 3), -4.15]],
        },
        "auspuff": [list(EDF_POS)],
        "spitzen": [[round(HALF_SPAN + 0.16, 3), 0.72, -1.25], [-round(HALF_SPAN + 0.16, 3), 0.72, -1.25]],
        "flugLichter": [
            {"art": "nav", "pos": [round(HALF_SPAN + 0.12, 3), 0.12, -0.78], "farbe": [1.0, 0.10, 0.08], "gr": 0.28},
            {"art": "nav", "pos": [-round(HALF_SPAN + 0.12, 3), 0.12, -0.78], "farbe": [0.10, 1.0, 0.26], "gr": 0.28},
            {"art": "nav", "pos": [0.0, 0.24, -4.12], "farbe": [1.0, 0.96, 0.90], "gr": 0.20},
            {"art": "strobe", "pos": [round(HALF_SPAN + 0.16, 3), 0.76, -1.32], "farbe": [0.95, 0.98, 1.0], "gr": 0.42},
            {"art": "strobe", "pos": [-round(HALF_SPAN + 0.16, 3), 0.76, -1.32], "farbe": [0.95, 0.98, 1.0], "gr": 0.42},
            {"art": "beacon", "pos": [0.0, 2.08, -3.95], "farbe": [1.0, 0.10, 0.06], "gr": 0.30},
            {"art": "scheinwerfer", "pos": [0.0, -0.60, 2.66], "farbe": [1.0, 0.96, 0.86], "gr": 0.30, "dir": [0.0, -0.15, 1.0], "kegel": [9.0, 2.2], "mitFahrwerk": True},
        ],
        "physik": {
            "masse": 1.0, "schwerpunktHoehe": 0.0, "radstand": round(laenge * 0.4, 3),
            "a": round(laenge * 0.2, 3), "b": round(laenge * 0.2, 3), "vorderachse": 2.58, "hinterachse": -0.35,
            "laenge": round(laenge, 3), "breite": round(breite, 3), "hoehe": round(hoehe, 3),
            "reifen": {"vorn": dict(reifen), "hinten": dict(reifen)},
        },
        "steckbrief": {
            "charakter": {
                "de": "Schneller RC-Sportjet mit Pfeilflügeln, Winglets, Einziehfahrwerk und druckvollem 120-mm-EDF-Impeller.",
                "en": "Fast swept-wing RC sport jet with winglets, retracts and a punchy 120 mm EDF ducted fan.",
                "es": "Veloz jet deportivo RC de alas en flecha, winglets, tren retráctil e impulsor EDF de 120 mm.",
            },
            "motor": {
                "de": "120 mm EDF-Impeller (Brushless)",
                "en": "120 mm EDF ducted fan (brushless)",
                "es": "Turbina EDF de 120 mm (brushless)",
            },
        },
    }
    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f: json.dump(meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("ViperJet Sport EDF RC (rcflug_jet)\nEigenbau fuer OmegaSim, erstellt in Blender 5.3 mit tools/blender_rcflug_jet.py.\nLizenz: AGPL-3.0 (wie OmegaSim).\n")
    print(f"VIPERJET v2 EXPORT: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(teile)} parts, span={breite:.2f}m len={laenge:.2f}m")


def _look_at(cam, tgt):
    cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()


def render_showcases(objs):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=44, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    try: scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception: pass
    scene.view_settings.exposure = -0.15
    world = bpy.data.worlds.new("JetWorld"); scene.world = world; world.use_nodes = True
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

    ground_z = -(MAIN_NABE[1] - MAIN_R)
    rig = bpy.data.objects.new("Rig", None); scene.collection.objects.link(rig)
    for o in objs: o.parent = rig
    rig.location = (0.0, 0.0, ground_z)
    bpy.context.view_layer.update()

    bpy.ops.mesh.primitive_plane_add(size=80.0, location=(0.0, 0.0, 0.0)); floor = bpy.context.active_object
    fm = bpy.data.materials.new("JetFloor"); fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF"); fb.inputs["Base Color"].default_value = (0.26, 0.28, 0.32, 1.0); fb.inputs["Roughness"].default_value = 0.56
    floor.data.materials.append(fm)

    cd = bpy.data.cameras.new("Cam"); cam = bpy.data.objects.new("Cam", cd); scene.collection.objects.link(cam); scene.camera = cam
    def shoot(path, loc, tgt, lens, w, h, transp=False):
        cd.lens = lens; cam.location = loc; _look_at(cam, tgt)
        scene.render.resolution_x, scene.render.resolution_y = w, h; scene.render.film_transparent = transp
        scene.render.image_settings.file_format = "PNG"; scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    floor.hide_render = True
    ptmp = os.path.join(tempfile.gettempdir(), "jet_prev.png")
    shoot(ptmp, (-9.8, 7.6, 2.85), (0.0, -0.2, 1.35), 44.0, 640, 360, transp=True)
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
        shoot(os.path.join(PROOF_DIR, "rcjet_studio_hero.png"), (-8.6, 7.2, 2.70), (0.0, -0.2, 1.35), 45.0, 1280, 720, transp=False)
        tiles = [
            ((-2.8, 3.0, 2.30), (0.0, 1.0, 1.65), 46.0),
            ((-2.8, 2.8, 1.35), (-0.7, 1.35, 1.35), 50.0),
            ((3.2, -5.8, 1.85), (0.0, -3.5, 1.45), 50.0),
            ((8.2, -7.4, 2.90), (0.0, -0.4, 1.30), 45.0),
        ]
        imgs = []
        for idx, (cl, ct, ln) in enumerate(tiles):
            tp = os.path.join(tempfile.gettempdir(), f"jet_tile_{idx}.png")
            shoot(tp, cl, ct, ln, 640, 360, transp=False)
            imgs.append(Image.open(tp).convert("RGB"))
            try: os.remove(tp)
            except OSError: pass
        sheet = Image.new("RGB", (1280, 720), (18, 20, 24))
        sheet.paste(imgs[0], (0, 0)); sheet.paste(imgs[1], (640, 0))
        sheet.paste(imgs[2], (0, 360)); sheet.paste(imgs[3], (640, 360))
        sheet.save(os.path.join(PROOF_DIR, "rcjet_studio_closeup.png"))
        print(f"ViperJet v2 proof renders saved to {PROOF_DIR} ({dev})")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    cycles_utils.clear_scene()
    with tempfile.TemporaryDirectory() as tex_dir:
        tex_files, tmp_pngs = generate_textures(tex_dir)
        mats = {
            "rumpf": make_mat("Jet_Rumpf", tmp_pngs["rumpf"], rough=0.18, metal=0.12, coat=0.90),
            "fluegel": make_mat("Jet_Fluegel", tmp_pngs["fluegel"], rough=0.20, metal=0.10, coat=0.85),
            "metall": make_mat("Jet_Metall", tmp_pngs["metall"], rough=0.28, metal=0.65, coat=0.20),
            "rad": make_mat("Jet_Rad", tmp_pngs["rad"], rough=0.55, metal=0.25, coat=0.0),
            "glas": make_mat("Jet_Glas", tmp_pngs["glas"], is_glass=True),
        }
        objs = build_viperjet(mats, tex_files)
        export_omegasim(objs)
        render_showcases(objs)


if __name__ == "__main__":
    main()
