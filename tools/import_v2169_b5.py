#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.69 — Batch 5 Importer (Muscle Classics & Bavaria Sport Coupe).

Converts, debrands, decimates, equips with 6-DOF AAA VR cockpits, 3D wipers,
3D BVH PBR maps, studio previews, shadow.png, LIZENZ.txt, and composite proof sheet:
  1. fmc_mach70 (kennung: fmcmach70, L=4.760 m) — FMC Fastback 70 (BaldGuyMartin, CC BY 4.0)
  2. fmc_500v8  (kennung: fmc500v8,  L=4.813 m) — FMC V8-500 Supercharged (saitoyang, CC BY 4.0)
  3. bavaria_46 (kennung: bavaria46, L=4.492 m) — Bavaria 46 Coupé (mmcworks, CC BY 4.0)

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/import_v2169_b5.py -- [--only fmc_mach70,fmc_500v8,bavaria_46] [--samples 28]
"""
import argparse
import io
import json
import math
import os
import re
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import import_downloads_autos as base
import bin_kompakt
import cycles_utils
import bake_car_pbr_v2112 as pbr_baker
import vr_cockpit_waveA_gt3 as waveA
import vr_cockpit_waveB_classics as waveB
import wischer_aaa_neu as wischer

base.MAX_TEX = 1024
AUTOS_DIR = os.path.join(REPO, "img", "autos")

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\sketchfab_v2169"
)
DEFAULT_PROOF = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\v2169_proof_b5.jpg"
)

FORBIDDEN_NAME_RE = re.compile(
    r"(ford|mustang|mach_?1|shelby|cobra|gt500|bmw|m3|e46|goodyear|bfgoodrich|michelin|brembo|continental|pirelli|dunlop|bbs)",
    re.I,
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof", default=DEFAULT_PROOF)
    ap.add_argument("--only", default="fmc_mach70,fmc_500v8,bavaria_46")
    ap.add_argument("--skip-render", action="store_true")
    ap.add_argument("--only-proof", action="store_true")
    ap.add_argument("--samples", type=int, default=28)
    return ap.parse_args(argv)


# ==============================================================================
# Core Math, Geometry, Texture & Plate Helpers
# ==============================================================================
def _mat_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


def _font(sz):
    for fp in (
        "C:/Windows/Fonts/ariblk.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/impact.ttf",
        "DejaVuSans-Bold.ttf",
    ):
        try:
            return ImageFont.truetype(fp, sz)
        except OSError:
            pass
    return ImageFont.load_default()


def _bl_to_app(v):
    """Blender Z-up (nose -Y, left +X, up +Z) -> OmegaSim (+X left, +Y up, +Z front)."""
    return Vector((v.x, v.z, -v.y))


def _exact_vbounds_bl(objs):
    lo = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    hi = np.array([-1e9, -1e9, -1e9], dtype=np.float64)
    found = False
    for o in objs:
        if o is None or o.type != "MESH" or len(o.data.vertices) == 0:
            continue
        n = len(o.data.vertices)
        co = np.empty(n * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", co)
        co = co.reshape(n, 3).astype(np.float64)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co @ M[:3, :3].T + M[:3, 3]
        lo = np.minimum(lo, wp.min(axis=0))
        hi = np.maximum(hi, wp.max(axis=0))
        found = True
    if not found:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    return Vector(lo.tolist()), Vector(hi.tolist())


def _obj_vbbox_bl(o):
    lo, hi = _exact_vbounds_bl([o])
    return lo, hi, (lo + hi) * 0.5, hi - lo


def _obj_vbbox_app(o):
    lo, hi = _exact_vbounds_bl([o])
    alo = _bl_to_app(Vector((lo.x, hi.y, lo.z)))
    ahi = _bl_to_app(Vector((hi.x, lo.y, hi.z)))
    return alo, ahi, (alo + ahi) * 0.5, ahi - alo


def _ensure_solid_tex(out_dir, fname, rgba, sz=64):
    p = os.path.join(out_dir, fname)
    mode = "RGBA" if len(rgba) == 4 and rgba[3] < 255 else "RGB"
    col = rgba if mode == "RGBA" else rgba[:3]
    Image.new(mode, (sz, sz), col).save(p, "WEBP", quality=92, method=6)
    return fname


def _make_grained_tex(out_dir, fname, base_rgb, noise_amp=5.0, sz=256, seed=2169):
    """Subtle realistic leather/alcantara/brushed-metal grain texture (brand-free)."""
    p = os.path.join(out_dir, fname)
    rng = np.random.default_rng(seed)
    n = rng.normal(0.0, noise_amp, (sz, sz, 1))
    arr = np.clip(np.array(base_rgb, dtype=np.float32)[None, None, :] + n, 0, 255).astype(np.uint8)
    Image.fromarray(arr, "RGB").save(p, "WEBP", quality=88, method=5)
    return fname


def _make_plate_tex(out_dir, fname, plate_text, style="us_blue"):
    """Generates a crisp brand-free OmegaSim license plate texture."""
    p = os.path.join(out_dir, fname)
    if style == "eu_white":
        pl = Image.new("RGB", (512, 144), (240, 242, 244))
        dp = ImageDraw.Draw(pl)
        dp.rectangle([5, 5, 506, 138], outline=(24, 28, 34), width=6)
        dp.rectangle([9, 9, 58, 134], fill=(24, 62, 152))
        f_sm = _font(28)
        dp.text((22, 92), "O", font=f_sm, fill=(244, 246, 250))
        f_big = _font(74)
        bb = dp.textbbox((0, 0), plate_text, font=f_big)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        tx = 66 + (434 - tw) // 2 - bb[0]
        ty = (144 - th) // 2 - bb[1]
        dp.text((tx, ty), plate_text, font=f_big, fill=(18, 22, 28))
    elif style == "us_classic":
        # Classic 1970 dark navy + gold embossed US muscle plate
        pl = Image.new("RGB", (512, 256), (22, 34, 62))
        dp = ImageDraw.Draw(pl)
        dp.rectangle([10, 10, 501, 245], outline=(228, 186, 64), width=8)
        f_top = _font(30)
        bt = dp.textbbox((0, 0), "OMEGASIM CLASSIC", font=f_top)
        dp.text(((512 - (bt[2] - bt[0])) // 2 - bt[0], 24 - bt[1]), "OMEGASIM CLASSIC", font=f_top, fill=(228, 186, 64))
        f_big = _font(96)
        bb = dp.textbbox((0, 0), plate_text, font=f_big)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        dp.text(((512 - tw) // 2 - bb[0], 144 - th // 2 - bb[1]), plate_text, font=f_big, fill=(238, 198, 76))
    else:
        # Modern US performance dark-slate/white crisp plate
        pl = Image.new("RGB", (512, 256), (238, 242, 248))
        dp = ImageDraw.Draw(pl)
        dp.rectangle([8, 8, 503, 247], outline=(22, 42, 86), width=8)
        dp.rectangle([12, 12, 499, 64], fill=(22, 62, 134))
        f_top = _font(30)
        bt = dp.textbbox((0, 0), "OMEGASIM MOTORSPORT", font=f_top)
        dp.text(((512 - (bt[2] - bt[0])) // 2 - bt[0], 22 - bt[1]), "OMEGASIM MOTORSPORT", font=f_top, fill=(242, 246, 252))
        f_big = _font(88)
        bb = dp.textbbox((0, 0), plate_text, font=f_big)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        dp.text(((512 - tw) // 2 - bb[0], 158 - th // 2 - bb[1]), plate_text, font=f_big, fill=(18, 24, 34))
    pl.save(p, "WEBP", quality=92, method=6)
    return fname


def _make_plate_mesh_app(center_app, width, height, facing_front=True, pitch_deg=0.0):
    """Builds a sleek beveled 3D license plate quad with backing in OmegaSim coords."""
    cx, cy, cz = center_app
    hw, hh = width * 0.5, height * 0.5
    d = 0.006
    sgn = 1.0 if facing_front else -1.0
    pitch = math.radians(pitch_deg)
    R = Matrix.Rotation(pitch, 4, "X")
    T = Matrix.Translation(Vector((cx, cy, cz))) @ R

    z_f = sgn * d * 0.5
    z_b = -sgn * d * 0.5
    n_f = (R.to_3x3() @ Vector((0.0, 0.0, sgn))).normalized()

    if facing_front:
        corners_f = [
            (Vector((+hw, +hh, z_f)), (1.0, 0.0)),
            (Vector((-hw, +hh, z_f)), (0.0, 0.0)),
            (Vector((-hw, -hh, z_f)), (0.0, 1.0)),
            (Vector((+hw, -hh, z_f)), (1.0, 1.0)),
        ]
    else:
        corners_f = [
            (Vector((-hw, +hh, z_f)), (1.0, 0.0)),
            (Vector((+hw, +hh, z_f)), (0.0, 0.0)),
            (Vector((+hw, -hh, z_f)), (0.0, 1.0)),
            (Vector((-hw, -hh, z_f)), (1.0, 1.0)),
        ]
    tris = [(0, 1, 2), (0, 2, 3)]

    verts, inds = [], []
    for p_loc, (u, v) in corners_f:
        pw = T @ p_loc
        verts.append([pw.x, pw.y, pw.z, n_f.x, n_f.y, n_f.z, u, v])
    for a, b, c in tris:
        inds.extend([a, b, c])

    for k in range(4):
        p0 = corners_f[k][0]
        p1 = corners_f[(k + 1) % 4][0]
        q0 = Vector((p0.x, p0.y, z_b))
        q1 = Vector((p1.x, p1.y, z_b))
        edge_n = (R.to_3x3() @ (p1 - p0).cross(Vector((0, 0, sgn)))).normalized()
        bi = len(verts)
        for pt in (p0, p1, q1, q0):
            pw = T @ pt
            verts.append([pw.x, pw.y, pw.z, edge_n.x, edge_n.y, edge_n.z, 0.015, 0.015])
        inds.extend([bi, bi + 1, bi + 2, bi, bi + 2, bi + 3])

    return np.asarray(verts, dtype=np.float32), np.asarray(inds, dtype=np.uint16)


def _tri_count(obj):
    me = obj.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def _weld_in_place(obj, dist=0.0002):
    """Welds duplicate vertices so Blender Collapse Decimate works cleanly and auto.bin stays compact."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    before_v = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    if len(bm.verts) < before_v:
        bm.normal_update()
        bm.to_mesh(obj.data)
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()
    bm.free()


def _decimate_in_place(obj, ratio):
    ratio = max(0.015, min(1.0, float(ratio)))
    if ratio >= 0.99 or len(obj.data.polygons) < 60:
        return
    mod = obj.modifiers.new("DecB5", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def _decimate_to_tris(obj, target_tris):
    cur = _tri_count(obj)
    if cur <= target_tris or cur < 80:
        return
    _decimate_in_place(obj, float(target_tris) / float(cur))


def _is_high_genus_mesh(obj, min_tris=280):
    """Returns True if obj contains a perforated high-genus honeycomb/mesh grille (chi < -20)."""
    if len(obj.data.polygons) < min_tris:
        return False
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    chi = len(bm.verts) - len(bm.edges) + len(bm.faces)
    bm.free()
    return chi < -20


def _simplify_high_genus_perf_grilles(obj, min_island_tris=300):
    """For perf LOD only: replaces high-genus 3D perforated honeycomb grille islands (which
    resist Collapse Decimate due to hundreds of topological holes) with thin solid matte-black
    backing quads spanning each island's exact bbox (saving ~5,500 tris with zero far-LOD loss)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    n_f = len(bm.faces)
    if n_f < min_island_tris:
        bm.free()
        return False

    visited = [False] * n_f
    replace_boxes = []
    del_faces = []
    for f in bm.faces:
        if visited[f.index]:
            continue
        stack = [f]
        visited[f.index] = True
        comp_f = []
        comp_v = set()
        comp_e = set()
        while stack:
            cur = stack.pop()
            comp_f.append(cur)
            for v in cur.verts:
                comp_v.add(v.index)
            for e in cur.edges:
                comp_e.add(e.index)
                for nf in e.link_faces:
                    if not visited[nf.index]:
                        visited[nf.index] = True
                        stack.append(nf)
        # Approximate tri count and Euler characteristic chi = V - E + F (perforated honeycomb has chi << -20)
        tri_est = sum(max(1, len(cf.verts) - 2) for cf in comp_f)
        chi = len(comp_v) - len(comp_e) + len(comp_f)
        if tri_est >= min_island_tris and chi < -20:
            xs = [v.co.x for cf in comp_f for v in cf.verts]
            ys = [v.co.y for cf in comp_f for v in cf.verts]
            zs = [v.co.z for cf in comp_f for v in cf.verts]
            lo = Vector((min(xs), min(ys), min(zs)))
            hi = Vector((max(xs), max(ys), max(zs)))
            replace_boxes.append((lo, hi))
            del_faces.extend(comp_f)

    if not del_faces:
        bm.free()
        return False

    bmesh.ops.delete(bm, geom=del_faces, context="FACES")
    uv_layer = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")
    for lo, hi in replace_boxes:
        ctr = (lo + hi) * 0.5
        sz = hi - lo
        sx = max(0.008, sz.x)
        sy = max(0.008, sz.y)
        sz_v = max(0.008, sz.z)
        M = Matrix.Translation(ctr) @ Matrix.Diagonal((sx, sy, sz_v, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=M)
        for v in ret["verts"]:
            for nf in v.link_faces:
                for lp in nf.loops:
                    lp[uv_layer].uv = (0.5, 0.5)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return True


def _build_revolved_sport_tire_bl(ref_tire_obj, rim_objs, name):
    """Builds a precision 48-segment revolved performance tire in Blender world space
    matching ref_tire_obj's exact center, outer radius, width, and rim bead radius -> 0.00 mm runout!"""
    tlo, thi = _exact_vbounds_bl([ref_tire_obj])
    rlo, rhi = _exact_vbounds_bl(rim_objs)
    cx = 0.5 * (tlo.x + thi.x)
    cy = 0.5 * (tlo.y + thi.y)
    cz = 0.5 * (tlo.z + thi.z)
    r_out = 0.25 * ((thi.y - tlo.y) + (thi.z - tlo.z))
    r_rim = 0.25 * ((rhi.y - rlo.y) + (rhi.z - rlo.z)) * 0.975
    hw = 0.5 * (thi.x - tlo.x)

    # 22-point closed profile (dx from center, radius): inner bead -> rounded sidewall -> shoulder ->
    # flat crown with 3 crisp recessed longitudinal rain channels -> opposite shoulder -> sidewall -> bead!
    r_mid = r_rim + (r_out - r_rim) * 0.45
    r_sh = r_out - 0.014
    r_gr = r_out - 0.0065
    prof = [
        (-hw * 0.86, r_rim * 0.96),
        (-hw * 0.94, r_rim),
        (-hw * 1.00, r_mid),
        (-hw * 0.99, r_sh),
        (-hw * 0.88, r_out),
        (-hw * 0.50, r_out),
        (-hw * 0.46, r_gr),
        (-hw * 0.40, r_gr),
        (-hw * 0.36, r_out),
        (-hw * 0.07, r_out),
        (-hw * 0.03, r_gr),
        (+hw * 0.03, r_gr),
        (+hw * 0.07, r_out),
        (+hw * 0.36, r_out),
        (+hw * 0.40, r_gr),
        (+hw * 0.46, r_gr),
        (+hw * 0.50, r_out),
        (+hw * 0.88, r_out),
        (+hw * 0.99, r_sh),
        (+hw * 1.00, r_mid),
        (+hw * 0.94, r_rim),
        (+hw * 0.86, r_rim * 0.96),
    ]
    segs = 48
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    rings = []
    for i in range(segs):
        a = i * math.tau / segs
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for dx, rad in prof:
            ring.append(bm.verts.new(Vector((cx + dx, cy + ca * rad, cz + sa * rad))))
        rings.append(ring)
    np_ = len(prof)
    for i in range(segs):
        inext = (i + 1) % segs
        ua = i / float(segs)
        ub = (i + 1) / float(segs)
        for k in range(np_):
            kn = (k + 1) % np_
            f = bm.faces.new((rings[i][k], rings[i][kn], rings[inext][kn], rings[inext][k]))
            f.smooth = True
            va = k / float(np_)
            vb = (k + 1) / float(np_)
            f.loops[0][uv_l].uv = (ua, va)
            f.loops[1][uv_l].uv = (ua, vb)
            f.loops[2][uv_l].uv = (ub, vb)
            f.loops[3][uv_l].uv = (ub, va)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.matrix_world = Matrix.Identity(4)
    ob["_b5_role"] = "rad"
    ob["_b5_tex_key"] = "tire"
    return ob


def _join_objects(objs, new_name):
    valid = [o for o in objs if o is not None and o.type == "MESH" and len(o.data.polygons) > 0]
    if not valid:
        return None
    if len(valid) == 1:
        valid[0].name = new_name
        return valid[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = new_name
    return res


def _split_multi_material_objects(objs):
    out = []
    for o in objs:
        mats = [m for m in o.data.materials if m is not None]
        if len(mats) <= 1:
            out.append(o)
            continue
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        before = set(bpy.data.objects)
        bpy.ops.mesh.separate(type="MATERIAL")
        after = [x for x in bpy.data.objects if x not in before or x == o]
        for x in after:
            if x.type == "MESH" and len(x.data.polygons) > 0:
                out.append(x)
    return out


def _mirror_obj_across_x_bl(obj, sym_x, suffix="_mir"):
    """Duplicates an object and mirrors it cleanly across X = sym_x in Blender world space,
    reversing face winding so normals stay 100% outward-facing."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(obj.matrix_world)
    for v in bm.verts:
        v.co.x = 2.0 * sym_x - v.co.x
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.normal_update()
    me = bpy.data.meshes.new(obj.name[:40] + suffix)
    bm.to_mesh(me)
    bm.free()
    for m in obj.data.materials:
        me.materials.append(m)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()
    ob = bpy.data.objects.new(obj.name[:40] + suffix, me)
    bpy.context.collection.objects.link(ob)
    ob.matrix_world = Matrix.Identity(4)
    return ob


def _split_mesh_by_fn(obj, bucket_fn):
    mw = obj.matrix_world.copy()
    me = obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(me)
    bm_src.transform(mw)
    bm_src.faces.ensure_lookup_table()
    uv_src = bm_src.loops.layers.uv.active

    buckets = {}
    for f in bm_src.faces:
        c = f.calc_center_median()
        k = bucket_fn(c)
        if k is not None:
            buckets.setdefault(k, []).append(f)

    out = {}
    mat = me.materials[0] if me.materials else None
    for k, flist in buckets.items():
        bm_q = bmesh.new()
        uv_q = bm_q.loops.layers.uv.new("UVMap") if uv_src else None
        vmap = {}
        for f in flist:
            new_vs = []
            for v in f.verts:
                nv = vmap.get(v.index)
                if nv is None:
                    nv = bm_q.verts.new(v.co)
                    vmap[v.index] = nv
                new_vs.append(nv)
            try:
                nf = bm_q.faces.new(new_vs)
                nf.smooth = f.smooth
                if uv_src and uv_q:
                    for lp_s, lp_d in zip(f.loops, nf.loops):
                        lp_d[uv_q].uv = lp_s[uv_src].uv
            except ValueError:
                pass
        if len(bm_q.faces) > 0:
            bm_q.normal_update()
            me_q = bpy.data.meshes.new(f"{obj.name[:30]}_{k}")
            bm_q.to_mesh(me_q)
            if mat:
                me_q.materials.append(mat)
            ob_q = bpy.data.objects.new(f"{obj.name[:30]}_{k}", me_q)
            bpy.context.collection.objects.link(ob_q)
            ob_q.matrix_world = Matrix.Identity(4)
            out[k] = ob_q
        bm_q.free()
    bm_src.free()
    obj.hide_render = True
    obj.hide_viewport = True
    return out


def _strip_islands_in_place(obj, drop_pred, label=""):
    mw = obj.matrix_world.copy()
    me = obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(me)
    bm_src.transform(mw)
    bm_src.faces.ensure_lookup_table()
    uv_src = bm_src.loops.layers.uv.active

    visited = set()
    kept_faces = []
    n_drop = 0

    for f in bm_src.faces:
        if f.index in visited:
            continue
        stack = [f]
        comp = []
        visited.add(f.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.edges:
                for lf in e.link_faces:
                    if lf.index not in visited:
                        visited.add(lf.index)
                        stack.append(lf)
        pts = [_bl_to_app(v.co) for cf in comp for v in cf.verts]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        ctr = (lo + hi) * 0.5
        sz = hi - lo
        if drop_pred(len(comp), ctr, sz, lo, hi):
            n_drop += len(comp)
        else:
            kept_faces.extend(comp)

    if n_drop == 0 or not kept_faces:
        bm_src.free()
        return obj

    bm_q = bmesh.new()
    uv_q = bm_q.loops.layers.uv.new("UVMap") if uv_src else None
    vmap = {}
    for f in kept_faces:
        new_vs = []
        for v in f.verts:
            nv = vmap.get(v.index)
            if nv is None:
                nv = bm_q.verts.new(v.co)
                vmap[v.index] = nv
            new_vs.append(nv)
        try:
            nf = bm_q.faces.new(new_vs)
            nf.smooth = f.smooth
            if uv_src and uv_q:
                for lp_s, lp_d in zip(f.loops, nf.loops):
                    lp_d[uv_q].uv = lp_s[uv_src].uv
        except ValueError:
            pass
    bm_q.normal_update()
    me_q = bpy.data.meshes.new(obj.name[:34] + "_cln")
    bm_q.to_mesh(me_q)
    for m in me.materials:
        me_q.materials.append(m)
    ob_q = bpy.data.objects.new(obj.name[:34] + "_cln", me_q)
    bpy.context.collection.objects.link(ob_q)
    ob_q.matrix_world = Matrix.Identity(4)
    for k in ("_b5_role", "_b5_tex_key"):
        if k in obj:
            ob_q[k] = obj[k]
    bm_q.free()
    bm_src.free()
    obj.hide_render = True
    obj.hide_viewport = True
    print(f"  [STRIP] {label or obj.name}: removed {n_drop} badge/unwanted polys", flush=True)
    return ob_q


def _straighten_wheel_group_bl(objs, extra_follow=None, label=""):
    """Straightens a steered wheel group (rim + tire + rotor) AND any stationary follower
    (e.g. front brake caliper) around the wheel's true centroid so its axle lies strictly along Blender +X."""
    if not objs:
        return
    pts_all = []
    for o in objs:
        me = o.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
        pts_all.append(wp)
    wp_all = np.vstack(pts_all)
    ctr = wp_all.mean(axis=0)
    cov = np.cov((wp_all - ctr).T)
    _, evec = np.linalg.eigh(cov)
    ax = evec[:, 0]
    if ax[0] < 0:
        ax = -ax
    ax_v = Vector(ax.tolist()).normalized()
    target = Vector((1.0, 0.0, 0.0))
    angle = ax_v.angle(target)
    if angle > math.radians(0.25):
        rot_q = ax_v.rotation_difference(target)
        piv = Vector(ctr.tolist())
        R = Matrix.Translation(piv) @ rot_q.to_matrix().to_4x4() @ Matrix.Translation(-piv)
        targets = list(objs) + (list(extra_follow) if extra_follow else [])
        for o in targets:
            o.matrix_world = R @ o.matrix_world
        bpy.context.view_layer.update()
        print(f"  [WHEEL-ALIGN] {label}: straightened axle by {math.degrees(angle):.2f} deg -> +X", flush=True)


def _measure_unit_wheel_runout_mm(parts_ei, diam_m):
    """Computes radial runout (in mm) of the outer tire crown of a unit wheel around its X axle."""
    yz_all = []
    for info, E, _ in parts_ei:
        if info.get("gruppe") == "rad":
            yz_all.append(E[:, 1:3])
    if not yz_all:
        return 0.0
    yz = np.vstack(yz_all)
    r = np.hypot(yz[:, 0], yz[:, 1])
    # Check circularity of outer tread vertices (top 15% radii, binned in 24 angular sectors!)
    r_cut = float(np.percentile(r, 85))
    outer = yz[r >= r_cut]
    if len(outer) < 24:
        return 0.0
    ang = np.arctan2(outer[:, 1], outer[:, 0])
    rmax_bins = []
    for k in range(24):
        a0 = -math.pi + k * math.tau / 24.0
        a1 = a0 + math.tau / 24.0
        m = (ang >= a0) & (ang < a1)
        if np.any(m):
            rmax_bins.append(float(np.hypot(outer[m, 0], outer[m, 1]).max()))
    if len(rmax_bins) < 12:
        return 0.0
    spread_unit = max(rmax_bins) - min(rmax_bins)
    return spread_unit * diam_m * 1000.0


def _pca_wheel_axis_and_radius(pts_app):
    arr = np.array([[p.x, p.y, p.z] for p in pts_app], dtype=np.float64)
    lo = arr.min(axis=0)
    hi = arr.max(axis=0)
    pivot = 0.5 * (lo + hi)
    centered = arr - pivot
    cov = np.cov(centered.T)
    _, eigvecs = np.linalg.eigh(cov)
    axis = eigvecs[:, 0]
    axis = axis / max(1e-9, np.linalg.norm(axis))
    if axis[2] > 0:
        axis = -axis
    tilt_deg = math.degrees(math.atan2(axis[1], max(1e-6, math.hypot(axis[0], axis[2]))))
    tilt_deg = max(8.0, min(38.0, tilt_deg))
    proj = centered - np.outer(centered @ axis, axis)
    radii = np.linalg.norm(proj, axis=1)
    radius = float(np.percentile(radii, 98))
    return (
        [round(float(x), 4) for x in pivot],
        [round(float(x), 4) for x in axis],
        round(float(tilt_deg), 2),
        round(float(radius), 4),
    )


def _extract_mesh_triangles_app(obj, xform_extra=None):
    """Blender 5.3 corner-normal-preserving triangle extractor -> OmegaSim (+X left, +Y up, +Z front)."""
    me = obj.data
    me.calc_loop_triangles()
    n_tris = len(me.loop_triangles)
    if n_tris == 0:
        return None, None
    M = (xform_extra @ obj.matrix_world) if xform_extra is not None else obj.matrix_world
    M_np = np.array(M, dtype=np.float64)
    Nmat = M.to_3x3().inverted_safe().transposed()
    N_np = np.array(Nmat, dtype=np.float64)

    n_v = len(me.vertices)
    n_l = len(me.loops)
    v_co = np.empty(n_v * 3, dtype=np.float32)
    me.vertices.foreach_get("co", v_co)
    v_co = v_co.reshape(n_v, 3)

    l_vi = np.empty(n_l, dtype=np.int32)
    me.loops.foreach_get("vertex_index", l_vi)

    if hasattr(me, "corner_normals") and len(me.corner_normals) == n_l:
        l_nrm = np.empty(n_l * 3, dtype=np.float32)
        me.corner_normals.foreach_get("vector", l_nrm)
        l_nrm = l_nrm.reshape(n_l, 3)
    else:
        v_nrm = np.empty(n_v * 3, dtype=np.float32)
        me.vertices.foreach_get("normal", v_nrm)
        l_nrm = v_nrm.reshape(n_v, 3)[l_vi]

    uv_layer = me.uv_layers.active
    if uv_layer is not None and len(uv_layer.data) == n_l:
        l_uv = np.empty(n_l * 2, dtype=np.float32)
        uv_layer.data.foreach_get("uv", l_uv)
        l_uv = l_uv.reshape(n_l, 2)
    else:
        l_uv = np.zeros((n_l, 2), dtype=np.float32)

    tri_loops = np.empty(n_tris * 3, dtype=np.int32)
    me.loop_triangles.foreach_get("loops", tri_loops)

    vi_tri = l_vi[tri_loops]
    bp = v_co[vi_tri].astype(np.float64) @ M_np[:3, :3].T + M_np[:3, 3]
    bn = l_nrm[tri_loops].astype(np.float64) @ N_np.T
    bn_len = np.linalg.norm(bn, axis=1, keepdims=True)
    bad = bn_len[:, 0] < 1e-6
    bn[bad] = [0.0, 0.0, 1.0]
    bn_len[bad] = 1.0
    bn /= bn_len
    uv_t = l_uv[tri_loops]

    verts_raw = np.empty((n_tris * 3, 8), dtype=np.float32)
    verts_raw[:, 0] = bp[:, 0]
    verts_raw[:, 1] = bp[:, 2]
    verts_raw[:, 2] = -bp[:, 1]
    verts_raw[:, 3] = bn[:, 0]
    verts_raw[:, 4] = bn[:, 2]
    verts_raw[:, 5] = -bn[:, 1]
    verts_raw[:, 6] = uv_t[:, 0]
    verts_raw[:, 7] = 1.0 - uv_t[:, 1]

    keys = np.round(verts_raw * 10000.0).astype(np.int32)
    _, first_idx, inv_idx = np.unique(
        np.ascontiguousarray(keys).view(np.dtype((np.void, keys.dtype.itemsize * 8))),
        return_index=True, return_inverse=True,
    )
    order = np.argsort(first_idx)
    remap = np.empty_like(order)
    remap[order] = np.arange(len(order))
    E = verts_raw[first_idx[order]]
    I = remap[inv_idx.ravel()].astype(np.uint32)
    return E, I


def _smart_uv_project_object(obj):
    """Smart-UV-projects a unified karosserie paint mesh into [0.01..0.99] via temporary copy
    while keeping 100% of custom split normals."""
    tmp_me = obj.data.copy()
    tmp = bpy.data.objects.new("_b5_uv_tmp", tmp_me)
    bpy.context.collection.objects.link(tmp)
    bpy.ops.object.select_all(action="DESELECT")
    tmp.select_set(True)
    bpy.context.view_layer.objects.active = tmp
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        island_margin=0.008,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    dst_me = obj.data
    if not dst_me.uv_layers:
        dst_me.uv_layers.new(name="UVMap")
    src_uv = tmp_me.uv_layers.active.data
    dst_uv = dst_me.uv_layers.active.data
    assert len(src_uv) == len(dst_uv)
    coords = np.empty(len(src_uv) * 2, dtype=np.float32)
    src_uv.foreach_get("uv", coords)
    dst_uv.foreach_set("uv", coords)

    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.meshes.remove(tmp_me)


def _export_brandfree_tex(cid, mat, out_dir, tex_cache, mat_idx_counter):
    if mat is None:
        return _ensure_solid_tex(out_dir, f"tx_{cid}_default.webp", (150, 152, 158))
    if mat.name in tex_cache:
        return tex_cache[mat.name]
    idx = mat_idx_counter[0]
    mat_idx_counter[0] += 1
    fname = f"tx_{cid}_m{idx:02d}.webp"
    base_col = (0.72, 0.72, 0.72, 1.0)
    src_img = None
    if mat.use_nodes and mat.node_tree:
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is not None:
            bc = bsdf.inputs["Base Color"]
            base_col = tuple(bc.default_value)
            if bc.is_linked:
                src_node = bc.links[0].from_node
                for _ in range(4):
                    if src_node.type == "TEX_IMAGE" and src_node.image is not None:
                        src_img = src_node.image
                        break
                    if src_node.inputs:
                        nxt = next(
                            (
                                inp.links[0].from_node
                                for inp in src_node.inputs
                                if inp.is_linked and inp.links[0].from_node.type in ("TEX_IMAGE", "MIX", "VALTORGB")
                            ),
                            None,
                        )
                        if nxt is None:
                            break
                        src_node = nxt
                    else:
                        break
    if src_img is not None:
        try:
            pil = None
            if src_img.packed_file and src_img.packed_file.data:
                pil = Image.open(io.BytesIO(bytes(src_img.packed_file.data)))
            elif src_img.filepath:
                fp = bpy.path.abspath(src_img.filepath)
                if os.path.isfile(fp):
                    pil = Image.open(fp)
            if pil is not None:
                has_a = pil.mode in ("RGBA", "LA") and pil.convert("RGBA").getextrema()[3][0] < 250
                pil = pil.convert("RGBA" if has_a else "RGB")
                if max(pil.size) > base.MAX_TEX:
                    pil.thumbnail((base.MAX_TEX, base.MAX_TEX), Image.Resampling.LANCZOS)
                out_p = os.path.join(out_dir, fname)
                if has_a:
                    pil.save(out_p, "WEBP", quality=88, alpha_quality=88, method=5)
                else:
                    pil.save(out_p, "WEBP", quality=88, method=5)
                tex_cache[mat.name] = fname
                return fname
        except Exception as exc:
            print(f"  WARN tex export {mat.name}: {exc}", flush=True)

    def lin2s(c):
        c = max(0.0, min(1.0, float(c)))
        return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055

    srgb = (
        int(round(lin2s(base_col[0]) * 255)),
        int(round(lin2s(base_col[1]) * 255)),
        int(round(lin2s(base_col[2]) * 255)),
    )
    fn = _ensure_solid_tex(out_dir, fname, srgb)
    tex_cache[mat.name] = fn
    return fn


def _debrand_mach70_paint_tex(tex_path):
    """Removes the '428' engine-callout text on both sides of the black hood stripe in Image_6
    by extending the clean matte-black pinstripe seamlessly across y=[196..238] (1024x1024)."""
    im = Image.open(tex_path).convert("RGB")
    W, H = im.size
    arr = np.asarray(im, dtype=np.uint8).copy()
    sx = W / 1024.0
    sy = H / 1024.0
    # Copy clean unbroken pinstripe rows from y=170..192 down through y=195..238!
    y_src = int(round(176 * sy))
    y0, y1 = int(round(195 * sy)), int(round(238 * sy))
    for (x0_r, x1_r) in ((436, 460), (530, 556)):
        x0, x1 = int(round(x0_r * sx)), int(round(x1_r * sx))
        row_tpl = arr[y_src:y_src + 1, x0:x1, :]
        arr[y0:y1, x0:x1, :] = row_tpl
    Image.fromarray(arr, "RGB").save(tex_path, "WEBP", quality=92, method=6)
    print(f"  [DEBRAND] fmc_mach70: seamlessly removed '428' hood stripe text on {os.path.basename(tex_path)}", flush=True)


# ==============================================================================
# Film-Reference 6-DOF VR Cockpit Builders (Native Hybrid + Bespoke Sport Coupe)
# ==============================================================================
def _add_sport_3spoke_wheel(pb_rim, pb_spokes, pivot, tilt_deg, radius=0.172):
    """Sculpted Film-Reference 3-spoke perforated-leather Bavarian sport steering wheel
    (>= 24 segments, thick thumb-grip contours, brushed aluminum lower split-spoke,
    ZERO BMW roundel — sleek dark anodized center cap)."""
    W = Matrix.Translation(Vector(pivot)) @ Matrix.Rotation(math.radians(tilt_deg), 4, "X")
    rot_w = (math.radians(tilt_deg), 0.0, 0.0)
    segs_maj = 48
    segs_min = 20
    rings = []
    for i in range(segs_maj):
        a = i * math.tau / segs_maj
        ca, sa = math.cos(a), math.sin(a)
        # Subtle ergonomic sport thumb swells at 10 & 2 o'clock (ang ~ 30° & 150°)
        ang_d = math.degrees(a)
        thumb = 1.0 + 0.14 * math.exp(-((ang_d - 28.0) / 14.0) ** 2) + 0.14 * math.exp(-((ang_d - 152.0) / 14.0) ** 2)
        r_tube = 0.0175 * thumb
        rx_c, ry_c = ca * radius, sa * radius
        ring = []
        for j in range(segs_min):
            b = j * math.tau / segs_min
            cb, sb = math.cos(b), math.sin(b)
            px = rx_c + ca * (r_tube * cb)
            py = ry_c + sa * (r_tube * cb)
            pz = r_tube * 0.90 * sb
            ring.append(pb_rim.bm.verts.new(W @ Vector((px, py, pz))))
        rings.append(ring)

    u0, v0, du, dv = waveB._tile_uv_bounds(waveB.T_LEATHER, pad=0.012)
    for i in range(segs_maj):
        inext = (i + 1) % segs_maj
        for j in range(segs_min):
            jnext = (j + 1) % segs_min
            f = pb_rim.bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
            va = abs(((j / float(segs_min)) * 2.0) - 1.0)
            vb = abs((((j + 1) / float(segs_min)) * 2.0) - 1.0)
            ua = (i % 4) / 4.0
            ub = ((i % 4) + 1) / 4.0
            f.loops[0][pb_rim.uv_layer].uv = (u0 + ua * du, v0 + va * dv)
            f.loops[1][pb_rim.uv_layer].uv = (u0 + ub * du, v0 + va * dv)
            f.loops[2][pb_rim.uv_layer].uv = (u0 + ub * du, v0 + vb * dv)
            f.loops[3][pb_rim.uv_layer].uv = (u0 + ua * du, v0 + vb * dv)

    # 3-spoke layout: thick horizontal left/right multifunction arms + split twin-bar satin-alu bottom spoke!
    dish = 0.026
    for sg in (-1.0, 1.0):
        p_in = W @ Vector((sg * 0.044, -0.004, dish))
        p_out = W @ Vector((sg * (radius - 0.008), -0.004, 0.002))
        pb_spokes.add_tube(p_in, p_out, 0.0185, waveB.T_TRIM, segs=24, r1=0.0145)
        # Multifunction tactile button pods on left/right spokes
        b_c = W @ Vector((sg * 0.088, 0.002, dish * 0.52 - 0.010))
        pb_spokes.add_box(b_c, (0.036, 0.026, 0.014), waveB.T_ALU, rot_euler=rot_w, bevel=0.003, segs=1)
    # Iconic twin-pillar brushed-aluminum bottom 6-o'clock spoke
    for sg in (-1.0, 1.0):
        p_in = W @ Vector((sg * 0.018, -0.042, dish))
        p_out = W @ Vector((sg * 0.014, -(radius - 0.008), 0.002))
        pb_spokes.add_tube(p_in, p_out, 0.0095, waveB.T_ALU, segs=24, r1=0.0085)

    # Sculpted round airbag boss + satin silver trim ring + clean matte-black center (ZERO BMW roundel!)
    pb_spokes.add_tube(W @ Vector((0.0, 0.0, dish + 0.064)), W @ Vector((0.0, 0.0, dish - 0.016)), 0.056, waveB.T_LEATHER, segs=32, r1=0.052)
    pb_spokes.add_ring_bezel(W @ Vector((0.0, 0.0, dish - 0.017)), 0.052, 0.044, 0.007, waveB.T_ALU, rot_euler=rot_w, segs=32)
    pb_spokes.add_tube(W @ Vector((0.0, 0.0, dish - 0.015)), W @ Vector((0.0, 0.0, dish - 0.022)), 0.022, waveB.T_TRIM, segs=28, r1=0.020)
    pb_spokes.add_ring_bezel(W @ Vector((0.0, 0.0, dish - 0.022)), 0.022, 0.017, 0.004, waveB.T_ALU, rot_euler=rot_w, segs=28)


def _add_drilled_pedals(pb_ctrl, dx, y_floor, z_fw):
    for off_x, pw, ph in ((+0.088, 0.050, 0.072), (+0.004, 0.056, 0.072), (-0.080, 0.044, 0.112)):
        px = dx + off_x
        p_top = (px, y_floor + 0.24, z_fw - 0.025)
        p_pad = (px, y_floor + 0.095, z_fw - 0.095)
        pb_ctrl.add_tube(p_top, p_pad, 0.0065, waveB.T_ALU, segs=24)
        pb_ctrl.add_box(p_pad, (pw, ph, 0.011), waveB.T_ALU, rot_euler=(math.radians(24.0), 0.0, 0.0), bevel=0.003, segs=1)


def _build_bavaria_sport_cockpit(cid, cfg, out_dir, hide_names, mirror_specs):
    """Builds a bespoke 100% sealed, >=15k-tri Film-Reference 2000s Bavarian Sport Coupe
    6-DOF VR cockpit tailored to bavaria_46's exact measured cabin geometry."""
    spec = cfg["bespoke_ck"]
    dx = spec["dx"]
    vr_eye = spec["vr_eye"]
    sw_p = spec["sw_pivot"]
    sw_tilt = spec["sw_tilt"]
    sw_r = spec["sw_radius"]
    cw = spec["cw"]
    yf = spec["y_floor"]
    yd_top = spec["y_dash_top"]
    z_df = spec["z_dash_front"]
    z_ws = spec["z_ws_base"]
    z_ws_top = spec["z_ws_top"]
    z_rear = spec["z_rear"]
    z_seat = spec["z_seat"]
    y_roof = spec["y_roof"]
    y_door_top = spec["y_door_top"]

    pb_cab = waveB.PartBuilder(f"INT_{cid}_Cabin", rough=0.80, metal=0.05)
    pb_dash = waveB.PartBuilder(f"INT_{cid}_Dash", rough=0.68, metal=0.08)
    pb_trim = waveB.PartBuilder(f"INT_{cid}_Trim", rough=0.26, metal=0.78)
    pb_seat = waveB.PartBuilder(f"INT_{cid}_Seats", rough=0.72, metal=0.04)
    pb_gauge = waveB.PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.08, metal=0.04, open_driver_facing=True)
    pb_sw_rim = waveB.PartBuilder(f"INT_Wheel_{cid}_Rim", gruppe="lenkrad", rolle="cockpit", rough=0.66, metal=0.05)
    pb_sw_spk = waveB.PartBuilder(f"INT_Wheel_{cid}_Spokes", gruppe="lenkrad", rolle="cockpit", rough=0.28, metal=0.74)

    # 1. SEALED CABIN TUB: Floor, firewall, rear bulkhead, center console tunnel, door cards, headliner, A-pillars
    z_door_front = 0.805
    z_mid = 0.5 * (z_rear + z_ws)
    cab_len = (z_ws + 0.04) - z_rear
    pb_cab.add_box((0.0, yf, z_mid), (cw * 1.94, 0.040, cab_len), waveB.T_FLOOR, bevel=0.008, segs=1, u_scale=2.6, v_scale=2.6)
    fw_h = max(0.32, (yd_top - 0.095) - yf)
    pb_cab.add_box((0.0, yf + fw_h * 0.5, z_ws + 0.02), (cw * 1.80, fw_h, 0.055), waveB.T_TRIM, bevel=0.010, segs=1)
    pb_cab.add_box((0.0, yf + 0.14, z_ws - 0.05), (cw * 1.78, 0.26, 0.045), waveB.T_FLOOR, rot_euler=(math.radians(-26.0), 0.0, 0.0), bevel=0.008, segs=1)
    # Rear cabin bulkhead & rear parcel shelf behind seats
    pb_cab.add_box((0.0, yf + (y_roof - yf) * 0.48, z_rear), (cw * 1.92, (y_roof - yf) * 0.94, 0.050), waveB.T_ALCANTARA, bevel=0.012, segs=1)
    # Wide sculpted center transmission tunnel + leather center armrest
    tun_w, tun_h = 0.25, 0.28
    pb_cab.add_box((0.0, yf + tun_h * 0.5, z_mid + 0.04), (tun_w, tun_h, cab_len * 0.88), waveB.T_LEATHER, bevel=0.026, segs=3, u_scale=2.4, v_scale=2.4)
    pb_cab.add_box((0.0, yf + tun_h + 0.065, z_seat - 0.04), (0.19, 0.075, 0.36), waveB.T_LEATHER, bevel=0.020, segs=2)
    # Brushed-aluminum tunnel console surround plate
    pb_trim.add_box((0.0, yf + tun_h + 0.008, sw_p[2] + 0.04), (0.185, 0.012, 0.44), waveB.T_ALU, bevel=0.004, segs=2)

    # Multi-layered modern sport door cards + brushed aluminum trim bars + speaker grilles
    # (stop cleanly at z_door_front=0.805 so door cards never protrude past the curved A-pillar!)
    for sg in (-1.0, 1.0):
        waveB.add_vintage_door_card(
            pb_cab, pb_trim, sg, cw, yf + 0.02, y_door_top, z_rear + 0.04, z_door_front,
            card_tile=waveB.T_LEATHER, sill_tile=waveB.T_ALCANTARA, chrome_strip=True, window_crank=False, speaker=True,
        )
        # Sculpted diagonal Bavarian aluminum door pull armrest bar
        pb_trim.add_curved_tube(
            [(sg * (cw - 0.045), yf + 0.44, z_df - 0.05),
             (sg * (cw - 0.068), yf + 0.37, z_df - 0.22),
             (sg * (cw - 0.062), yf + 0.34, z_df - 0.42)],
            0.016, waveB.T_ALU, segs=24, cap_ends=True,
        )
        # Interior Alcantara A-pillar trim tucked 100% flush inside bavaria_46's measured exterior A-pillars
        # (measured windshield outer edge: (0.712,0.895,0.826) -> (0.634,1.089,0.555) -> (0.510,1.275,0.229))
        pb_cab.add_curved_tube(
            [(sg * 0.730, 0.885, 0.790),
             (sg * 0.660, 1.085, 0.525),
             (sg * 0.560, 1.288, 0.205)],
            0.022, waveB.T_ALCANTARA, segs=24, cap_ends=True,
        )

    # Dark Alcantara headliner & sunvisor header rail aligned cleanly above windshield top (Y=1.304, Z=0.229)
    pb_cab.add_box((0.0, y_roof - 0.012, 0.5 * (z_rear + 0.205)), (1.12, 0.022, abs(0.205 - z_rear) + 0.04), waveB.T_ALCANTARA, bevel=0.010, segs=2)
    pb_dash.add_box((0.0, y_roof - 0.020, 0.195), (1.06, 0.022, 0.058), waveB.T_ALCANTARA, bevel=0.006, segs=2)
    for sg in (-1.0, 1.0):
        pb_cab.add_box((sg * 0.28, y_roof - 0.028, 0.165), (0.30, 0.014, 0.095), waveB.T_ALCANTARA, rot_euler=(math.radians(8.0), 0.0, 0.0), bevel=0.005, segs=2)

    # 2. SCULPTED DRIVER-ORIENTED BAVARIAN DASHBOARD + HOODED 4-DIAL CLUSTER + CENTER STACK
    # Two-tier tapered cowl top so front corners stay 100% INSIDE the curved windshield glass!
    z_cowl_main = 0.5 * (z_df + 0.805)
    pb_dash.add_box((0.0, yd_top - 0.020, z_cowl_main), (cw * 1.90, 0.048, 0.805 - z_df + 0.02), waveB.T_ALCANTARA, bevel=0.016, segs=2, u_scale=2.6, v_scale=2.6)
    pb_dash.add_box((0.0, yd_top - 0.032, 0.855), (1.08, 0.042, 0.155), waveB.T_ALCANTARA, bevel=0.014, segs=2, u_scale=2.4, v_scale=2.4)
    # Main sculpted lower dashboard fascia
    pb_dash.add_box((0.0, yd_top - 0.135, z_df + 0.095), (cw * 1.94, 0.175, 0.120), waveB.T_LEATHER, bevel=0.018, segs=2, u_scale=2.4, v_scale=2.4)
    pb_dash.add_box((0.0, yd_top - 0.228, z_df + 0.098), (cw * 1.90, 0.048, 0.095), waveB.T_TRIM, bevel=0.014, segs=2)
    # Signature brushed-aluminum horizontal dashboard belt trim across passenger & driver flanks
    pb_trim.add_box((-0.34, yd_top - 0.092, z_df + 0.030), (0.58, 0.026, 0.018), waveB.T_ALU, bevel=0.005, segs=2)
    pb_trim.add_box((dx + 0.25, yd_top - 0.092, z_df + 0.030), (0.14, 0.026, 0.018), waveB.T_ALU, bevel=0.005, segs=2)
    # Twin central HVAC vents + passenger glovebox
    for vx in (+0.052, -0.052):
        pb_dash.add_box((vx, yd_top - 0.052, z_df + 0.020), (0.092, 0.048, 0.024), waveB.T_TRIM, bevel=0.005, segs=2)
        for slat in range(4):
            pb_trim.add_box((vx, yd_top - 0.068 + slat * 0.011, z_df + 0.009), (0.082, 0.003, 0.008), waveB.T_ALU, bevel=0.001, segs=1)
    pb_dash.add_box((-0.36, yd_top - 0.155, z_df + 0.032), (0.38, 0.095, 0.018), waveB.T_LEATHER, bevel=0.008, segs=2)
    pb_trim.add_box((-0.36, yd_top - 0.125, z_df + 0.022), (0.072, 0.014, 0.012), waveB.T_ALU, bevel=0.002, segs=1)

    # Iconic arched hollow Bavarian 4-dial sport binnacle (Tach, Speedo, Oil, Fuel/Water)
    bin_cy = yd_top - 0.026
    bin_cz = z_df - 0.005
    z_dial = bin_cz + 0.012
    pb_dash.add_hollow_binnacle(
        (dx, bin_cy, bin_cz), inner_w=0.336, inner_h=0.128, depth=0.078,
        wall=0.016, tile=waveB.T_ALCANTARA, back_tile=waveB.T_TRIM, segs=32, visor_overhang=0.038, boxy=False,
    )
    dial_rot = (math.radians(8.0), 0.0, 0.0)
    dials = [
        (dx + 0.062, bin_cy - 0.004, 0.047, waveB.UV_CL_SPEEDO),
        (dx - 0.062, bin_cy - 0.004, 0.047, waveB.UV_CL_TACH),
        (dx + 0.134, bin_cy - 0.014, 0.025, waveB.UV_CL_FUEL),
        (dx - 0.134, bin_cy - 0.014, 0.025, waveB.UV_CL_WATER),
    ]
    for dx_i, dy_i, rad, sub_uv in dials:
        pb_trim.add_ring_bezel((dx_i, dy_i, z_dial - 0.006), rad + 0.0055, rad - 0.001, 0.015, waveB.T_ALU, rot_euler=dial_rot, segs=32)
        pb_gauge.add_disc((dx_i, dy_i, z_dial - 0.002), rad - 0.001, waveB.T_CLASSIC_GAUGE, sub=sub_uv, rot_euler=dial_rot, segs=32)
    # Small OBC telemetry bar at bottom center of cluster
    pb_gauge.add_panel_quad((dx, bin_cy - 0.048, z_dial - 0.002), 0.088, 0.018, waveB.T_GT3_DASH, sub=waveB.UV_SHIFT_ROW, rot_euler=dial_rot)

    # Driver-angled center stack (angled 8 deg toward driver +X!) with telemetry display + HVAC knobs + sport buttons!
    c_rot = (math.radians(14.0), math.radians(-8.0), 0.0)
    c_y = yd_top - 0.150
    c_z = z_df - 0.006
    pb_dash.add_box((-0.02, c_y, c_z + 0.018), (0.215, 0.180, 0.042), waveB.T_TRIM, rot_euler=c_rot, bevel=0.008, segs=2)
    pb_trim.add_box((-0.02, c_y + 0.040, c_z + 0.000), (0.176, 0.072, 0.008), waveB.T_ALU, rot_euler=c_rot, bevel=0.003, segs=1)
    pb_gauge.add_panel_quad((-0.02, c_y + 0.040, c_z - 0.006), 0.156, 0.056, waveB.T_SWITCHES, sub=waveB.UV_SWITCH_FULL, rot_euler=c_rot)
    for rx in (+0.056, 0.0, -0.056):
        pb_trim.add_rotary_knob((-0.02 + rx, c_y - 0.024, c_z - 0.003), rot_euler=c_rot, radius=0.012, depth=0.014, tile=waveB.T_TRIM, cap_tile=waveB.T_ALU)
    for ti in range(5):
        tx = -0.02 + 0.064 - ti * 0.032
        pb_trim.add_toggle_switch((tx, c_y - 0.064, c_z - 0.003), rot_euler=c_rot, flipped_up=(ti % 2 == 0), guarded=(ti == 0))

    # 3. STEERING COLUMN, STALKS, 3-SPOKE SPORT WHEEL, 6-SPEED SHIFTER, PEDALS & SPORT SEATS
    col_dir = Vector((0.0, -math.sin(math.radians(sw_tilt)), math.cos(math.radians(sw_tilt))))
    pb_dash.add_tube(Vector(sw_p) + col_dir * 0.075, Vector(sw_p) + col_dir * 0.30, 0.034, waveB.T_TRIM, segs=24, r1=0.042)
    for sg in (-1.0, 1.0):
        s0 = Vector(sw_p) + col_dir * 0.095 + Vector((sg * 0.032, 0.0, 0.0))
        s1 = s0 + Vector((sg * 0.102, 0.014, -0.008))
        pb_dash.add_tube(s0, s1, 0.0048, waveB.T_TRIM, segs=24, r1=0.0065)
        pb_trim.add_sphere(s1, 0.0072, waveB.T_ALU, segs=24, rings=10)

    _add_sport_3spoke_wheel(pb_sw_rim, pb_sw_spk, sw_p, sw_tilt, radius=sw_r)

    # Pleated leather boot + short-throw brushed-aluminum 6-speed shifter + handbrake
    sh_z = sw_p[2] - 0.03
    y_tun_top = yf + tun_h + 0.012
    pb_cab.add_pleated_boot((0.0, y_tun_top, sh_z), (0.0, y_tun_top + 0.088, sh_z), 0.056, 0.018, waveB.T_LEATHER, folds=4, segs=24)
    pb_trim.add_tube((0.0, y_tun_top + 0.078, sh_z), (0.0, y_tun_top + 0.135, sh_z - 0.008), 0.009, waveB.T_ALU, segs=24, r1=0.014)
    pb_trim.add_sphere((0.0, y_tun_top + 0.148, sh_z - 0.010), 0.022, waveB.T_LEATHER, segs=24, rings=14, scale=(1.0, 1.25, 1.0))
    pb_trim.add_ring_bezel((0.0, y_tun_top + 0.168, sh_z - 0.012), 0.016, 0.011, 0.005, waveB.T_ALU, rot_euler=(math.radians(82.0), 0.0, 0.0), segs=24)
    # Handbrake
    pb_cab.add_tube((0.068, y_tun_top + 0.010, sh_z - 0.24), (0.068, y_tun_top + 0.085, sh_z - 0.06), 0.013, waveB.T_LEATHER, segs=24)
    pb_trim.add_sphere((0.068, y_tun_top + 0.088, sh_z - 0.054), 0.010, waveB.T_ALU, segs=24, rings=10)

    _add_drilled_pedals(pb_trim, dx, yf + 0.02, z_ws)

    # Twin sculpted sport leather seats (safely aft of vr_eye!)
    waveB.add_vintage_bucket_seat(
        pb_seat, None, dx, yf + 0.01, z_seat, w_seat=0.43, h_back=0.52, tilt_deg=-17.0,
        with_harness=False, shell_tile=waveB.T_TRIM, cushion_tile=waveB.T_LEATHER, chrome_frame=False,
    )
    waveB.add_vintage_bucket_seat(
        pb_seat, None, -dx, yf + 0.01, z_seat, w_seat=0.43, h_back=0.52, tilt_deg=-17.0,
        with_harness=False, shell_tile=waveB.T_TRIM, cushion_tile=waveB.T_LEATHER, chrome_frame=False,
    )

    # 4. 3 LIVE 24-SEG SUPERELLIPSE MIRRORS (L, R flush in exterior mirror pods + M in sculpted interior housing!)
    sp_meta = {}
    mir_parts = []
    for sk, mspec in mirror_specs.items():
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = mspec
        if sk == "M":
            pb_dash.add_sculpted_mirror_housing(
                (mx, my, mz + 0.012), rx * 2.04, ry * 2.04, 0.026,
                yaw_d, waveB.T_TRIM, waveB.T_TRIM, bullet=False, segs=24,
            )
            pb_trim.add_tube((mx, my + ry, mz + 0.014), (mx, y_roof - 0.030, mz + 0.042), 0.007, waveB.T_TRIM, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        assert len(mI) >= 72
        mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": [round(float(v), 3) for v in cam_pos], "yaw": round(float(yaw_d), 1)}

    teile_out, all_E, all_I = [], [], []
    cabin_tris = wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, tex=None):
        nonlocal cabin_tris, wheel_tris
        if E_p is None or len(I_p) < 3:
            return
        for ch_i, (Ec, Ic) in enumerate(base._split_part_chunks(E_p, I_p)):
            e0 = sum(len(x) for x in all_E)
            i0 = sum(len(x) for x in all_I)
            all_E.append(Ec.astype(np.float32))
            all_I.append(Ic.astype(np.uint16))
            nm = f"{name}_{ch_i}" if ch_i > 0 else name
            entry = {
                "name": nm, "rolle": rol, "gruppe": grp,
                "ecke0": int(e0), "ecken": int(len(Ec)),
                "index0": int(i0), "indizes": int(len(Ic)),
                "rough": float(rough),
            }
            if tex:
                entry["tex"] = tex
            teile_out.append(entry)
            if grp == "lenkrad":
                wheel_tris += len(Ic) // 3
            else:
                cabin_tris += len(Ic) // 3

    for pb in (pb_cab, pb_dash, pb_trim, pb_seat, pb_gauge, pb_sw_rim, pb_sw_spk):
        Ep, Ip = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, Ep, Ip, pb.rough)
    for nm, rol, grp, mE, mI, rg in mir_parts:
        push(nm, rol, grp, mE, mI, rg)

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final))

    tilt_r = math.radians(sw_tilt)
    sw_axis = [0.0, round(math.sin(tilt_r), 4), round(-math.cos(tilt_r), 4)]
    vr_eye_r = [round(float(x), 4) for x in vr_eye]
    cj_out = {
        "version": 3,
        "style": "bavaria_sport_coupe_v2169",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": vr_eye_r,
        "sitz": vr_eye_r,
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": sorted(set(hide_names)),
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {"pivot": [round(float(x), 4) for x in sw_p], "tilt_deg": round(float(sw_tilt), 2), "faktor": float(cfg["sw_faktor"])},
        "lenkradMitte": [round(float(x), 4) for x in sw_p],
        "lenkradAchse": sw_axis,
        "lenkradRadius": round(float(sw_r), 4),
        "spiegel": sp_meta,
    }
    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    with open(os.path.join(out_dir, "cockpit.bin"), "wb") as f:
        f.write(b_out)
    with open(os.path.join(out_dir, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    _wire_cockpit_meta_into_auto(out_dir, vr_eye_r, cj_out)
    print(f"  COCKPIT {cid} (bespoke sport): cabin={cabin_tris}t | wheel={wheel_tris}t | total={cabin_tris+wheel_tris}t | bin={len(b_out)/1024:.1f} KB", flush=True)
    return cabin_tris, wheel_tris, len(b_out)


def _build_native_hybrid_cockpit(cid, cfg, out_dir, native_int_objs, native_sw_objs, sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex_fn, hide_names, mirror_specs, live_dials, live_screens=None, horn_cap=None):
    """Packs full-detail native 3D interior + rotating native steering wheel + sculpted chrome/carbon
    trim + glowing INT_LiveDash gauges/screens + 3 live 24-seg superellipse mirrors into cockpit.bin (k16)."""
    teile_out, all_E, all_I = [], [], []
    cabin_tris = wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, tex=None, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
        if E_p is None or len(I_p) < 3:
            return
        for ch_i, (Ec, Ic) in enumerate(base._split_part_chunks(E_p, I_p)):
            e0 = sum(len(x) for x in all_E)
            i0 = sum(len(x) for x in all_I)
            all_E.append(Ec.astype(np.float32))
            all_I.append(Ic.astype(np.uint16))
            nm = f"{name}_{ch_i}" if ch_i > 0 else name
            entry = {
                "name": nm, "rolle": rol, "gruppe": grp,
                "ecke0": int(e0), "ecken": int(len(Ec)),
                "index0": int(i0), "indizes": int(len(Ic)),
                "rough": float(rough),
            }
            if tex:
                entry["tex"] = tex
            teile_out.append(entry)
            if count_as == "wheel":
                wheel_tris += len(Ic) // 3
            else:
                cabin_tris += len(Ic) // 3

    # 1. Native interior grouped by brand-free texture
    int_by_tex = {}
    for o in native_int_objs:
        mat = o.data.materials[0] if o.data.materials else None
        tk = o.get("_b5_tex_key", "")
        tx = get_tex_fn(mat, "anbau", o.name, tk)
        E, I = _extract_mesh_triangles_app(o)
        if E is None or len(I) < 3:
            continue
        int_by_tex.setdefault(tx, []).append((E, I))

    for idx, (tx, chunks) in enumerate(sorted(int_by_tex.items())):
        e_l, i_l, v_off = [], [], 0
        for E, I in chunks:
            e_l.append(E)
            i_l.append(I.astype(np.uint32) + v_off)
            v_off += len(E)
        push(
            f"INT_Native_{cid}_{idx}", "cockpit", "cockpit",
            np.vstack(e_l), np.concatenate(i_l), 0.72,
            tex=f"img/autos/{cid}/{tx}", count_as="cabin",
        )

    # 2. Native steering wheel (gruppe='lenkrad')
    sw_by_tex = {}
    for o in native_sw_objs:
        mat = o.data.materials[0] if o.data.materials else None
        tk = o.get("_b5_tex_key", "")
        tx = get_tex_fn(mat, "anbau", o.name, tk)
        E, I = _extract_mesh_triangles_app(o)
        if E is None or len(I) < 3:
            continue
        sw_by_tex.setdefault(tx, []).append((E, I))

    for idx, (tx, chunks) in enumerate(sorted(sw_by_tex.items())):
        e_l, i_l, v_off = [], [], 0
        for E, I in chunks:
            e_l.append(E)
            i_l.append(I.astype(np.uint32) + v_off)
            v_off += len(E)
        push(
            f"INT_Wheel_{cid}_{idx}", "cockpit", "lenkrad",
            np.vstack(e_l), np.concatenate(i_l), 0.48,
            tex=f"img/autos/{cid}/{tx}", count_as="wheel",
        )

    # Clean brand-free horn cap disc rotating with steering wheel (covers any embossed native emblem!)
    if horn_cap:
        hc_r, hc_off_z, hc_tile = horn_cap
        pb_hp = waveB.PartBuilder(f"INT_Wheel_{cid}_HornCap", gruppe="lenkrad", rolle="cockpit", rough=0.35, metal=0.60)
        W_hp = Matrix.Translation(Vector(sw_pivot)) @ Matrix.Rotation(math.radians(sw_tilt), 4, "X")
        p0 = W_hp @ Vector((0.0, 0.0, hc_off_z + 0.012))
        p1 = W_hp @ Vector((0.0, 0.0, hc_off_z - 0.008))
        pb_hp.add_tube(p0, p1, hc_r, hc_tile, segs=32, r1=hc_r * 0.92)
        pb_hp.add_ring_bezel(W_hp @ Vector((0.0, 0.0, hc_off_z - 0.008)), hc_r * 0.95, hc_r * 0.78, 0.005, waveB.T_ALU, rot_euler=(math.radians(sw_tilt), 0.0, 0.0), segs=32)
        Ehp, Ihp = pb_hp.finalize_to_arrays()
        push(f"INT_Wheel_{cid}_HornCap", "cockpit", "lenkrad", Ehp, Ihp, 0.35, tex=None, count_as="wheel")

    # 3. Sculpted chrome/anodized dial bezels + glowing live INT_LiveDash gauges & screens!
    pb_bez = waveB.PartBuilder(f"INT_{cid}_GaugeBezels", rough=0.22, metal=0.84)
    pb_gauge = waveB.PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.08, metal=0.04, open_driver_facing=True)
    for gx, gy, gz, grad, sub_uv, gtilt in live_dials:
        rot = (math.radians(gtilt), 0.0, 0.0)
        pb_bez.add_ring_bezel((gx, gy, gz - 0.004), grad + 0.005, grad - 0.001, 0.014, waveB.T_ALU, rot_euler=rot, segs=32)
        pb_gauge.add_disc((gx, gy, gz - 0.001), grad - 0.0005, waveB.T_CLASSIC_GAUGE, sub=sub_uv, rot_euler=rot, segs=32)
    for sc_item in (live_screens or []):
        sx, sy, sz, sw, sh, tile, sub_uv, stilt = sc_item
        rot = (math.radians(stilt), 0.0, 0.0)
        pb_bez.add_box((sx, sy, sz + 0.006), (sw + 0.014, sh + 0.014, 0.010), waveB.T_TRIM, rot_euler=rot, bevel=0.003, segs=1)
        pb_gauge.add_panel_quad((sx, sy, sz), sw, sh, tile, sub=sub_uv, rot_euler=rot)

    Eb, Ib = pb_bez.finalize_to_arrays()
    push(pb_bez.name, "cockpit", "cockpit", Eb, Ib, 0.22, tex=None, count_as="cabin")
    Eg, Ig = pb_gauge.finalize_to_arrays()
    push("INT_LiveDash", "cockpit_emissive", "cockpit", Eg, Ig, 0.08, tex=None, count_as="cabin")

    # 4. 3 Live 24-segment superellipse mirrors (72 indices each!)
    sp_meta = {}
    for sk, mspec in mirror_specs.items():
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = mspec
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        assert len(mI) >= 72
        push(f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04, tex=None, count_as="cabin")
        sp_meta[sk] = {"pos": [round(float(v), 3) for v in cam_pos], "yaw": round(float(yaw_d), 1)}

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final))

    vr_eye = [round(float(x), 4) for x in cfg["vr_eye"]]
    cj_out = {
        "version": 3,
        "style": f"batch5_native_{cid}",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": vr_eye,
        "sitz": vr_eye,
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": sorted(set(hide_names)),
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {"pivot": sw_pivot, "tilt_deg": sw_tilt, "faktor": float(cfg["sw_faktor"])},
        "lenkradMitte": sw_pivot,
        "lenkradAchse": sw_axis,
        "lenkradRadius": sw_radius,
        "spiegel": sp_meta,
    }
    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    with open(os.path.join(out_dir, "cockpit.bin"), "wb") as f:
        f.write(b_out)
    with open(os.path.join(out_dir, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    _wire_cockpit_meta_into_auto(out_dir, vr_eye, cj_out)
    print(
        f"  COCKPIT {cid} (native hybrid): cabin={cabin_tris}t | wheel={wheel_tris}t | total={cabin_tris+wheel_tris}t | "
        f"bin={len(b_out)/1024:.1f} KB | pivot={sw_pivot} tilt={sw_tilt}deg R={sw_radius}m",
        flush=True,
    )
    return cabin_tris, wheel_tris, len(b_out)


def _wire_cockpit_meta_into_auto(out_dir, vr_eye, cj_out):
    for jn in ("auto.json", "auto_perf.json"):
        jp_m = os.path.join(out_dir, jn)
        if not os.path.isfile(jp_m):
            continue
        am = json.load(open(jp_m, encoding="utf-8"))
        am["vr_eye"] = vr_eye
        am["cockpitFov"] = cj_out["cockpitFov"]
        am["cockpitNeig"] = cj_out["cockpitNeig"]
        am["cockpitAusblenden"] = cj_out["cockpitAusblenden"]
        if jn == "auto_perf.json":
            am.pop("haube", None)
        with open(jp_m, "w", encoding="utf-8", newline="\n") as f:
            json.dump(am, f, ensure_ascii=False, indent=1)


def _build_ext_visible_interior_bavaria(cid, spec, out_dir):
    """Compact exterior-visible interior shell for bavaria_46 so clear glass looks rich from outside."""
    dx = spec["dx"]
    sw_p = spec["sw_pivot"]
    sw_tilt = spec["sw_tilt"]
    cw = spec["cw"] * 0.96
    yf = spec["y_floor"]
    yd_top = spec["y_dash_top"] - 0.02
    z_df = spec["z_dash_front"]
    z_ws = spec["z_ws_base"]
    z_rear = spec["z_rear"]
    z_seat = spec["z_seat"]

    parts = []
    pb_dark = waveB.PartBuilder(f"INT_ExtInterior_{cid}_0", rough=0.80, metal=0.04)
    pb_dark.add_box((0.0, yf + 0.02, 0.5 * (z_rear + 0.80)), (cw * 1.88, 0.04, (0.80 - z_rear)), waveB.T_FLOOR)
    pb_dark.add_box((0.0, yd_top - 0.06, 0.5 * (z_df + 0.80)), (cw * 1.84, 0.16, (0.80 - z_df) + 0.02), waveB.T_TRIM, bevel=0.012, segs=1)
    pb_dark.add_box((0.0, yf + 0.36, z_rear + 0.02), (cw * 1.84, 0.66, 0.04), waveB.T_TRIM)
    W = Matrix.Translation(Vector(sw_p)) @ Matrix.Rotation(math.radians(sw_tilt), 4, "X")
    pts_w = [W @ Vector((math.cos(i * math.tau / 20) * 0.17, math.sin(i * math.tau / 20) * 0.17, 0.0)) for i in range(21)]
    pb_dark.add_curved_tube(pts_w, 0.016, waveB.T_TRIM, segs=24, cap_ends=False)
    E0, I0 = pb_dark.finalize_to_arrays()
    tex_dark = _ensure_solid_tex(out_dir, f"tx_{cid}_extint_dark.webp", (32, 34, 38))
    parts.append(({"name": f"INT_ExtInterior_{cid}_0", "rolle": "anbau", "gruppe": "auto", "tex": tex_dark}, E0, I0))

    pb_seats = waveB.PartBuilder(f"INT_ExtInterior_{cid}_1", rough=0.72, metal=0.04)
    tilt = math.radians(-17.0)
    for sx in (dx, -dx):
        pb_seats.add_box((sx, yf + 0.12, z_seat + 0.05), (0.42, 0.11, 0.44), waveB.T_LEATHER, bevel=0.016, segs=1)
        pb_seats.add_box((sx, yf + 0.38, z_seat - 0.19), (0.41, 0.52, 0.085), waveB.T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.016, segs=1)
        pb_seats.add_box((sx, yf + 0.69, z_seat - 0.27), (0.20, 0.14, 0.075), waveB.T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.016, segs=1)
    E1, I1 = pb_seats.finalize_to_arrays()
    tex_seat = _ensure_solid_tex(out_dir, f"tx_{cid}_extint_seat.webp", (42, 44, 50))
    parts.append(({"name": f"INT_ExtInterior_{cid}_1", "rolle": "anbau", "gruppe": "auto", "tex": tex_seat}, E1, I1))
    return parts


# ==============================================================================
# Per-Car Configurations
# ==============================================================================
def _make_configs(work_dir):
    return {
        "fmc_mach70": {
            "id": "fmc_mach70",
            "kennung": "fmcmach70",
            "name": "FMC Fastback 70",
            "orig_title": "Ford Mustang Mach 1",
            "author": "BaldGuyMartin",
            "author_url": "https://sketchfab.com/BaldGuyMartin",
            "viewer_url": "https://sketchfab.com/3d-models/ford-mustang-mach-1-fd8d342bb5ad45a999c5908fa0311b58",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by BaldGuyMartin (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "fmc_mach70", "model.glb"),
            "rot_z_deg": -90.0,
            "target_len": 4.760,
            "plate": "OMEGA 70",
            "plate_style": "us_classic",
            "wiper_spec": ("dual_tandem", "classic_chrome"),
            "mu": 1.08,
            "haube": {"vor": 0.72, "hoch": 1.12, "seite": 0.0},
            "vr_eye": [0.391, 1.072, -0.220],
            "cockpit_fov": 68,
            "cockpit_neig": 3.5,
            "sw_faktor": 3.0,
            "lichter": {
                "front": [[0.64, 0.63, 2.16, 0.14], [-0.64, 0.63, 2.16, 0.14]],
                "rueck": [[0.60, 0.69, -2.23, 0.13], [-0.60, 0.69, -2.23, 0.13]],
                "brems": [[0.60, 0.69, -2.23, 0.15], [-0.60, 0.69, -2.23, 0.15]],
            },
            "physik": {
                "masse": 1560.0, "gefedert": 1440.0, "schwerpunktHoehe": 0.42,
                "a": 1.24, "b": 1.50, "massenVerteilung": 0.56,
                "lenkGrad": 40.0, "bremsVorn": 0.62,
                "cw": 0.44, "cx": 0.44, "stirnflaeche": 2.04,
                "abtrieb": 0.04, "auftriebVorn": 0.02, "auftriebHinten": 0.05,
                "fluegelVorn": 0.0, "fluegelHinten": 0.04,
                "leistungKw": 250.0, "antrieb": "rwd",
                "leerlauf": 750.0, "begrenzer": 6000.0,
                "feder": {
                    "vorn": {"k": 78000, "druck": 7200, "zug": 10800, "weg": 0.12, "stab": 28000},
                    "hinten": {"k": 82000, "druck": 7400, "zug": 11200, "weg": 0.12, "stab": 20000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Klassisches 1970er V8-Fastback-Muscle-Car mit Shaker-Lufthutze, schwarzen Haubenstreifen, Heckjalousien und sattem Big-Block-Drehmoment.",
                    "en": "Classic 1970 V8 fastback muscle car featuring a shaker hood scoop, black hood stripe, rear window louvers and thunderous big-block torque.",
                    "es": "Clásico muscle car fastback V8 de 1970 con toma de aire shaker, franja negra en el capó, persianas traseras y enorme par motor.",
                },
                "motor": {
                    "de": "7,0 l Big-Block V8 Sauger (340 PS / 250 kW)",
                    "en": "7.0 L Big-Block V8 NA (340 hp / 250 kW)",
                    "es": "7,0 L V8 Big-Block atmosférico (340 CV / 250 kW)",
                },
                "daten": {"hubraum": 7.0, "ps": 340},
            },
        },
        "fmc_500v8": {
            "id": "fmc_500v8",
            "kennung": "fmc500v8",
            "name": "FMC V8-500 Supercharged",
            "orig_title": "Ford Mustang Shelby GT500",
            "author": "saitoyang (Jiaxing)",
            "author_url": "https://sketchfab.com/saitoyang",
            "viewer_url": "https://sketchfab.com/3d-models/ford-mustang-shelby-gt500-0eaa7a16796540f29461ddae05ecdeb3",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by saitoyang (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "fmc_500v8", "model.glb"),
            "rot_z_deg": 0.0,
            "target_len": 4.813,
            "paint_rgb": (18, 86, 168),  # Rich metallic velocity cobalt blue
            "plate": "OMEGA 500",
            "plate_style": "us_modern",
            "wiper_spec": ("dual_tandem", "aero"),
            "mu": 1.24,
            "haube": {"vor": 0.82, "hoch": 1.18, "seite": 0.0},
            "vr_eye": [0.366, 1.072, -0.175],
            "cockpit_fov": 68,
            "cockpit_neig": 3.5,
            "sw_faktor": 2.8,
            "lichter": {
                "front": [[0.72, 0.69, 2.12, 0.13], [-0.72, 0.69, 2.12, 0.13]],
                "rueck": [[0.61, 0.83, -2.26, 0.13], [-0.61, 0.83, -2.26, 0.13]],
                "brems": [[0.61, 0.83, -2.26, 0.15], [-0.61, 0.83, -2.26, 0.15]],
            },
            "physik": {
                "masse": 1890.0, "gefedert": 1760.0, "schwerpunktHoehe": 0.39,
                "a": 1.26, "b": 1.46, "massenVerteilung": 0.64,
                "lenkGrad": 40.0, "bremsVorn": 0.60,
                "cw": 0.39, "cx": 0.39, "stirnflaeche": 2.16,
                "abtrieb": 0.24, "auftriebVorn": 0.12, "auftriebHinten": 0.22,
                "fluegelVorn": 0.08, "fluegelHinten": 0.20,
                "leistungKw": 567.0, "antrieb": "rwd",
                "leerlauf": 850.0, "begrenzer": 7500.0,
                "feder": {
                    "vorn": {"k": 145000, "druck": 11000, "zug": 16800, "weg": 0.095, "stab": 52000},
                    "hinten": {"k": 158000, "druck": 11800, "zug": 17800, "weg": 0.095, "stab": 44000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Modernes Kompressor-V8-Track-Coupé mit gewaltiger Haubenentlüftung, breitem Heckflügel, 7-Gang-Doppelkupplung und brutaler Längsdynamik.",
                    "en": "Modern supercharged V8 track coupe with massive vented hood extractor, high-downforce rear wing, 7-speed DCT and ferocious straight-line punch.",
                    "es": "Coupé moderno de circuito con V8 sobrealimentado, capó ventilado, gran alerón trasero, cambio DCT de 7 marchas y empuje descomunal.",
                },
                "motor": {
                    "de": "5,2 l V8 Kompressor (770 PS / 567 kW)",
                    "en": "5.2 L Supercharged V8 (770 hp / 567 kW)",
                    "es": "5,2 L V8 Sobrealimentado (770 CV / 567 kW)",
                },
                "daten": {"hubraum": 5.2, "ps": 770},
            },
        },
        "bavaria_46": {
            "id": "bavaria_46",
            "kennung": "bavaria46",
            "name": "Bavaria 46 Coupé",
            "orig_title": "BMW M3 E46",
            "author": "mmcworks (MMC Works)",
            "author_url": "https://sketchfab.com/mmcworks",
            "viewer_url": "https://sketchfab.com/3d-models/bmw-m3-e46-f1b00ff37d504629b10031da32bc7497",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by mmcworks (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "bavaria_46", "model.glb"),
            "rot_z_deg": 0.0,
            "target_len": 4.492,
            "paint_rgb": (154, 160, 168),  # Classic Titanium Silver Metallic
            "plate": "OMEGA 46",
            "plate_style": "eu_white",
            "wiper_spec": ("dual_tandem", "aero"),
            "mu": 1.18,
            "haube": {"vor": 0.90, "hoch": 1.12, "seite": 0.0},
            "vr_eye": [0.340, 1.082, -0.045],
            "cockpit_fov": 68,
            "cockpit_neig": 3.4,
            "sw_faktor": 2.9,
            "bespoke_ck": {
                "dx": 0.340,
                "vr_eye": [0.340, 1.082, -0.045],
                "sw_pivot": [0.340, 0.875, 0.420],
                "sw_tilt": 21.0,
                "sw_radius": 0.172,
                "cw": 0.700,
                "y_floor": 0.275,
                "y_door_top": 0.895,
                "y_dash_top": 0.942,
                "y_roof": 1.320,
                "z_dash_front": 0.595,
                "z_ws_base": 0.920,
                "z_ws_top": 0.215,
                "z_rear": -0.780,
                "z_seat": -0.160,
            },
            "lichter": {
                "front": [[0.61, 0.64, 2.08, 0.13], [-0.61, 0.64, 2.08, 0.13]],
                "rueck": [[0.64, 0.76, -2.12, 0.12], [-0.64, 0.76, -2.12, 0.12]],
                "brems": [[0.64, 0.76, -2.12, 0.14], [-0.64, 0.76, -2.12, 0.14]],
            },
            "physik": {
                "masse": 1545.0, "gefedert": 1430.0, "schwerpunktHoehe": 0.38,
                "a": 1.35, "b": 1.38, "massenVerteilung": 0.60,
                "lenkGrad": 42.0, "bremsVorn": 0.58,
                "cw": 0.33, "cx": 0.33, "stirnflaeche": 2.02,
                "abtrieb": 0.08, "auftriebVorn": 0.04, "auftriebHinten": 0.08,
                "fluegelVorn": 0.02, "fluegelHinten": 0.06,
                "leistungKw": 252.0, "antrieb": "rwd",
                "leerlauf": 900.0, "begrenzer": 8000.0,
                "feder": {
                    "vorn": {"k": 112000, "druck": 8800, "zug": 13600, "weg": 0.10, "stab": 42000},
                    "hinten": {"k": 124000, "druck": 9400, "zug": 14400, "weg": 0.10, "stab": 34000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Hochdrehendes 2000er Sport-Coupé aus Bayern mit ausgewogener 50:50-Balance, Powerdome-Haube, vier Endrohren und messerscharfem Reihen-Sechser.",
                    "en": "High-revving 2000s Bavarian sport coupe with balanced 50:50 chassis poise, power-dome hood, quad exhausts and a razor-sharp naturally aspirated inline-six.",
                    "es": "Coupé deportivo bávaro de los 2000 con reparto 50:50, capó abultado, cuatro salidas de escape y un seis cilindros atmosférico de alto régimen.",
                },
                "motor": {
                    "de": "3,2 l Hochdrehzahl-R6 Sauger (343 PS / 252 kW)",
                    "en": "3.2 L High-Revving Inline-6 NA (343 hp / 252 kW)",
                    "es": "3,2 L 6 en línea atmosférico (343 CV / 252 kW)",
                },
                "daten": {"hubraum": 3.2, "ps": 343},
            },
        },
    }


# ==============================================================================
# Per-Car Import & Debranding Pipeline
# ==============================================================================
def _pack_perf_k16(out_dir):
    pj = os.path.join(out_dir, "auto_perf.json")
    pb = os.path.join(out_dir, "auto_perf.bin")
    meta, E, I = bin_kompakt.lesen(pj, pb)
    alt = os.path.getsize(pb)
    meta_k, raw_k = bin_kompakt.packen(meta, E, I)
    meta_k.pop("haube", None)
    with open(pb, "wb") as f:
        f.write(raw_k)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_k, f, ensure_ascii=False, indent=1)
    print(f"  PACKED auto_perf.bin k16: {alt/1e3:.1f} KB -> {len(raw_k)/1e3:.1f} KB", flush=True)
    return len(raw_k)


def _measure_lights(body_objs, fl_c, rl_c, hi, fallback_lights):
    front_v, rear_v = [], []
    for o in body_objs:
        r = o.get("_b5_role", "")
        if r not in ("scheinwerfer", "scheinwerferglas", "ruecklicht"):
            continue
        mw = o.matrix_world
        pts = [mw @ v.co for v in o.data.vertices]
        if r in ("scheinwerfer", "scheinwerferglas"):
            # Main headlights only (exclude lower bumper fog lamps Z < 0.45)
            pts_f = [p for p in pts if p.y < fl_c.y - 0.12 and p.z > 0.45]
            front_v.extend(pts_f)
        elif r == "ruecklicht":
            # Main rear tail lamp clusters (exclude roof 3rd brake light Z > 1.05 & low bumper reflectors Z < 0.48)
            pts_r = [p for p in pts if p.y > rl_c.y + 0.45 and 0.48 <= p.z <= 1.05]
            rear_v.extend(pts_r)

    lichter = {k: [list(x) for x in v] for k, v in fallback_lights.items()}
    if front_v:
        y_f = min(p.y for p in front_v)
        z_f = 0.5 * (min(p.z for p in front_v) + max(p.z for p in front_v))
        x_f = max(0.48, min(hi.x - 0.14, max(abs(p.x) for p in front_v) - 0.10))
        lichter["front"] = [
            [round(x_f, 3), round(z_f, 3), round(-y_f - 0.02, 3), 0.13],
            [round(-x_f, 3), round(z_f, 3), round(-y_f - 0.02, 3), 0.13],
        ]
    if rear_v:
        y_r = max(p.y for p in rear_v)
        z_r = 0.5 * (min(p.z for p in rear_v) + max(p.z for p in rear_v))
        x_r = max(0.44, min(hi.x - 0.14, max(abs(p.x) for p in rear_v) - 0.12))
        lichter["rueck"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.12],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.12],
        ]
        lichter["brems"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.14],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.14],
        ]
    return lichter


def _verify_invariants(cid, out_dir):
    aj = json.load(open(os.path.join(out_dir, "auto.json"), encoding="utf-8"))
    pj = json.load(open(os.path.join(out_dir, "auto_perf.json"), encoding="utf-8"))
    cj = json.load(open(os.path.join(out_dir, "cockpit.json"), encoding="utf-8"))

    assert aj.get("markenErsetzt") is True, f"{cid}: markenErsetzt != True"
    assert aj.get("uvV") == "app", f"{cid}: uvV != 'app'"
    assert aj.get("perf") == "auto_perf", f"{cid}: perf != 'auto_perf'"
    hb = aj.get("haube") or {}
    for k in ("vor", "hoch", "seite"):
        assert k in hb, f"{cid}: haube.{k} missing"
    assert "haube" not in pj, f"{cid}: haube must NOT be in auto_perf.json"
    assert pj.get("format") == "k16", f"{cid}: auto_perf not k16"
    assert cj.get("format") == "k16", f"{cid}: cockpit not k16"

    lic = aj.get("lichter") or {}
    for lk in ("front", "rueck", "brems"):
        assert isinstance(lic.get(lk), list) and len(lic[lk]) >= 2, f"{cid}: lichter.{lk} invalid"

    # Check part invariants on auto.json, auto_perf.json, cockpit.json
    for tag, meta in (("auto", aj), ("auto_perf", pj), ("cockpit", cj)):
        prev_end = 0
        for t in meta["teile"]:
            assert t["ecken"] > 0 and t["ecken"] <= 65535, f"{cid} {tag}: bad ecken on {t['name']}"
            assert t.get("gruppe") != "aufbau", f"{cid} {tag}: forbidden gruppe='aufbau'"
            assert t.get("rolle") != "licht", f"{cid} {tag}: forbidden rolle='licht'"
            assert t["ecke0"] >= prev_end, f"{cid} {tag}: overlapping ecke0 on {t['name']}"
            prev_end = t["ecke0"] + t["ecken"]
            assert not FORBIDDEN_NAME_RE.search(t["name"]), f"{cid} {tag}: brand token in part name {t['name']}"
            if t.get("tex"):
                assert not FORBIDDEN_NAME_RE.search(os.path.basename(t["tex"])), f"{cid} {tag}: brand token in tex {t['tex']}"

    rad_axes = {t.get("achse") for t in aj["teile"] if t.get("gruppe") == "rad"}
    assert "vorn" in rad_axes and "hinten" in rad_axes, f"{cid}: missing vorn/hinten rad parts ({rad_axes})"

    # Check triangle budgets
    high_tris = aj["indizes"] // 3
    perf_tris = pj["indizes"] // 3
    ck_tris = cj["indizes"] // 3
    assert 30000 <= high_tris <= 48000, f"{cid}: high tris {high_tris} outside 30k..48k"
    assert 12000 <= perf_tris <= 16000, f"{cid}: perf tris {perf_tris} outside 12k..16k"
    assert ck_tris >= 12000, f"{cid}: cockpit tris {ck_tris} < 12000"
    assert "vr_eye" in cj and "lenkrad" in cj and "cockpitAusblenden" in cj
    assert any(t.get("gruppe") == "lenkrad" for t in cj["teile"])
    assert any(t.get("name") == "INT_LiveDash" and t.get("rolle") == "cockpit_emissive" for t in cj["teile"])
    for sk in ("spiegel_l", "spiegel_r", "spiegel_m"):
        mp = [t for t in cj["teile"] if t.get("rolle") == sk]
        assert mp and sum(x["indizes"] for x in mp) >= 72, f"{cid}: shaped mirror {sk} missing or <72 inds"

    # Wipers check
    assert "wischer" in aj and aj["wischer"].get("art") == "dual", f"{cid}: dual wipers missing"

    # Check texture dimensions & filenames
    for fn in os.listdir(out_dir):
        if fn.endswith(".webp"):
            assert not FORBIDDEN_NAME_RE.search(fn), f"{cid}: forbidden token in file {fn}"
            with Image.open(os.path.join(out_dir, fn)) as im_c:
                assert max(im_c.size) <= 1024, f"{cid}: {fn} exceeds 1024px ({im_c.size})"

    print(
        f"  [VERIFIED] {cid}: high={aj['indizes']//3}t ({os.path.getsize(os.path.join(out_dir,'auto.bin'))/1e6:.2f} MB) | "
        f"perf={pj['indizes']//3}t ({os.path.getsize(os.path.join(out_dir,'auto_perf.bin'))/1e3:.1f} KB k16) | "
        f"cockpit={ck_tris}t ({os.path.getsize(os.path.join(out_dir,'cockpit.bin'))/1e3:.1f} KB k16)",
        flush=True,
    )


def process_car(cfg):
    cid = cfg["id"]
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
    for fn in os.listdir(out_dir):
        if fn.endswith((".webp", ".bin", ".json", ".png", ".txt")):
            try:
                os.remove(os.path.join(out_dir, fn))
            except OSError:
                pass

    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n==================== IMPORTING {cid} ({cfg['name']}) ====================", flush=True)
    bpy.ops.import_scene.gltf(filepath=cfg["src"])
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    all_meshes = _split_multi_material_objects(all_meshes)
    bpy.context.view_layer.update()

    # Preserve original parent names BEFORE unparenting (crucial for bavaria_46 whose mesh names are Object_N!)
    for o in all_meshes:
        o["_orig_parent"] = o.parent.name if o.parent else ""
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    # Apply initial Z rotation if needed (fmc_mach70 needs -90°Z so nose is -Y, left is +X!)
    if cfg.get("rot_z_deg", 0.0) != 0.0:
        Rz = Matrix.Rotation(math.radians(cfg["rot_z_deg"]), 4, "Z")
        for o in all_meshes:
            o.matrix_world = Rz @ o.matrix_world
        bpy.context.view_layer.update()

    # ---- STAGE 1: DROP STRAY / BRAND / OPEN-DOOR / STATIC-WIPER OBJECTS BEFORE NORMALIZATION ----
    keep_pre = []
    if cid == "fmc_mach70":
        # Compute exact symmetry plane X from Hood BEFORE closing open door!
        o_hood = next(o for o in all_meshes if o.name.startswith("Hood_high_"))
        _, _, hc, _ = _obj_vbbox_bl(o_hood)
        sym_x = hc.x

        OPEN_DOOR_PREFIXES = (
            "Door__L_high_", "Door_Button.001_", "Door_Frame.001_", "Door_Frame.002_",
            "Door_Frame.003_", "Door_Frame.004_", "Door_Frame.005_", "Door_Glass_Glass_Side",
            "Door_Glass_Bevel_high_", "Door_Handle.001_", "Door_Rill_Background_high_",
            "Door_Rills.007_", "Inside_Door_Light_Red_", "Keyhole.001_",
            "Mirror.000_", "Mirror_Holder.000_", "Underneath_door_high_", "Window_Crank_high_",
        )
        CLOSED_DOOR_PREFIXES = (
            "Door_R_high_", "Door_Button_high_", "Door_Frame.007_", "Door_Frame.008_",
            "Door_Frame.009_", "Door_Frame.010_", "Door_Frame.011_", "Door_Glass.001_",
            "Door_Glass_Bevel.001_", "Door_Handle_high_", "Door_Rill_Background.001_",
            "Door_Rills.006_", "Inside_Door_Light.001_", "Keyhole_high_Chrome",
            "Mirror.001_", "Mirror_Holder.001_", "Underneath_door.001_", "Window_Crank.001_",
        )
        BRAND_DROP_PREFIXES = (
            "Mach_1_", "Mustang_Logo_", "Logo_Cylinder_", "Wiper1_", "Wiper2_",
        )

        # Save rear Logo_Cylinder center (in pre-norm coords) so we can place a brand-free chrome fuel cap!
        o_logo_cyl = next((o for o in all_meshes if o.name.startswith("Logo_Cylinder_")), None)
        logo_cyl_pre_c = _obj_vbbox_bl(o_logo_cyl)[2] if o_logo_cyl else None

        mirrored_door_objs = []
        for o in all_meshes:
            nm = o.name
            if nm.startswith(BRAND_DROP_PREFIXES) or nm.startswith(OPEN_DOOR_PREFIXES):
                o.hide_render = True
                o.hide_viewport = True
                continue
            keep_pre.append(o)
            if nm.startswith(CLOSED_DOOR_PREFIXES):
                om = _mirror_obj_across_x_bl(o, sym_x, suffix="_mirR")
                om["_orig_parent"] = o.get("_orig_parent", "") + "_mirR"
                mirrored_door_objs.append(om)
        keep_pre.extend(mirrored_door_objs)
        print(f"  [DOOR-CLOSE] fmc_mach70: replaced open right door with {len(mirrored_door_objs)} mirrored closed-door meshes (sym_x={sym_x:.4f})", flush=True)

    elif cid == "fmc_500v8":
        logo_cyl_pre_c = None
        DROP_500 = (
            "icosphere", "gt500.badge.", "gt500.bumper.ft_white_gloss", "gt500.wipers_",
            # Drop completely hidden internal engine block / supercharger / transmission / fueltank to keep mesh crisp & lean!
            "gt500.engine_", "gt500.supercharger_", "gt500.transmission_", "gt500.strutbar_", "gt500.fueltank_",
        )
        for o in all_meshes:
            nl = o.name.lower()
            if any(nl.startswith(p) for p in DROP_500):
                o.hide_render = True
                o.hide_viewport = True
                continue
            keep_pre.append(o)

    elif cid == "bavaria_46":
        logo_cyl_pre_c = None
        for o in all_meshes:
            par_l = o.get("_orig_parent", "").lower()
            # Drop 13 static wiper objects, hidden under-hood engine/exhaust headers/intake, and raw rough interior
            # (raw interior will be replaced by bespoke AAA 6-DOF VR cockpit + compact ext interior!)
            if (
                "windshield wiper" in par_l
                or "engine-rough" in par_l
                or "exhaust-pipe-" in par_l
                or "air-intake-rough" in par_l
                or par_l.startswith(("dashboard_", "seats-", "door-interior", "steering-wheel-", "gauges_", "gear-knob", "handbrake_", "interior-floor"))
            ):
                o.hide_render = True
                o.hide_viewport = True
                continue
            keep_pre.append(o)

    # ---- STAGE 2: NORMALIZE TO EXACT REAL-WORLD LENGTH & CENTER X=0, Y=0, Z>=0 ----
    lo0, hi0 = _exact_vbounds_bl(keep_pre)
    scale_f = cfg["target_len"] / max(1e-5, hi0.y - lo0.y)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in keep_pre:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()
    logo_cyl_app = _bl_to_app(norm_m @ logo_cyl_pre_c) if logo_cyl_pre_c is not None else None
    print(f"  Normalized scale={scale_f:.4f} -> target_len={cfg['target_len']:.3f}m", flush=True)

    # ---- STAGE 3: PER-CAR SURGICAL DEBRANDING, ROLE CLASSIFICATION & WHEEL SEPARATION ----
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    front_calipers = {"fl": [], "fr": []}
    body_objs = []
    native_int_srcs = []
    native_sw_objs = []
    extra_body_parts = []
    mirror_objs = {}

    if cid == "fmc_mach70":
        INT_PREFIXES = (
            "Dashboard_", "Center_Air_Intake", "Radio_", "Gear_Shift_", "Gear_Stick",
            "Automatic_Drive_", "Cassette_", "Underneath_Center_Console", "Inside_Console_",
            "Pedals_", "Indoor_Floor_", "Indoors_Hide_", "Inside_Back_Wall", "Inside_Roof_Bevel",
            "Roof_Inside_", "Seat_Back_", "Seat_Plate_", "Backseat_", "Door_Frame.",
            "Inside_Door_Light", "Window_Crank", "Steering_Wheel_", "Blinkers_", "Ignition.",
            "Rear_Mirror_", "Torus.001_",
        )
        SW_PREFIXES = ("Torus.001_", "Steering_Wheel_Cylinder.001_")
        HEADLIGHT_GLASS = ("Light_Plastic_Glass_", "Front_Small_Light_Glass_", "Light_Glass_Front_")
        HEADLIGHT_REFL = ("Light_Cylinder_", "Front_Small_Light_Front_", "Front_Small_Light_Space_")
        TAILLIGHT_OBJS = ("Light_Glass_Red_", "Side_Lights_Glass_Red_", "Back_Blink_Lights_White_")

        for o in keep_pre:
            nm = o.name
            mn = _mat_name(o)
            # Track side & center mirror faces for exact live superellipse mirror placement!
            if nm.startswith("Mirror.001_high_"):
                mirror_objs["R" if nm.endswith("_mirR") else "L"] = o
            elif nm.startswith("Rear_Mirror_Mirror_"):
                mirror_objs["M"] = o

            # Rotating wheel parts (tires, rims, outer chrome rims, brake discs!)
            if nm.startswith(("Tire", "Rim.", "Outer_Rims", "Front_Drive_Disk")):
                _, _, c, _ = _obj_vbbox_bl(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                o["_b5_role"] = "rad"
                if nm.startswith("Tire"):
                    o["_b5_tex_key"] = "tire"
                elif nm.startswith(("Rim.", "Outer_Rims")):
                    o["_b5_tex_key"] = "rim_chrome"
                else:
                    o["_b5_tex_key"] = "rotor"
                wheel_groups[q].append(o)
            elif nm.startswith("Back_Drive_Disk"):
                parts = _split_mesh_by_fn(o, lambda c: "rl" if c.x > 0 else "rr")
                for q, po in parts.items():
                    po["_b5_role"] = "rad"
                    po["_b5_tex_key"] = "rotor"
                    wheel_groups[q].append(po)
            elif nm.startswith("Break_Front"):
                _, _, c, _ = _obj_vbbox_bl(o)
                q = "fl" if c.x > 0 else "fr"
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "caliper"
                front_calipers[q].append(o)
                body_objs.append(o)
            elif nm.startswith("Break_Back"):
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "caliper"
                body_objs.append(o)
            elif nm.startswith(SW_PREFIXES):
                o["_b5_role"] = "anbau"
                native_sw_objs.append(o)
                native_int_srcs.append(o)
                body_objs.append(o)
            elif nm.startswith("Dashboard_Console_Glass") or nm.startswith("Automatic_Drive_Base_Glass") or nm.startswith("Radio_Glass") or nm.startswith("Radio_Tuner_Glass"):
                # Drop tiny interior glass covers so live gauges & radio stay 100% crisp!
                o.hide_render = True
                o.hide_viewport = True
            elif nm.startswith(INT_PREFIXES):
                o["_b5_role"] = "anbau"
                if nm.startswith(("Rear_Mirror_Mirror_",)):
                    o["_b5_tex_key"] = "chrome"
                native_int_srcs.append(o)
                body_objs.append(o)
            elif mn == "Metal_Finish_Mat":
                o["_b5_role"] = "karosserie"
                body_objs.append(o)
            elif nm.startswith(HEADLIGHT_GLASS):
                o["_b5_role"] = "scheinwerferglas"
                body_objs.append(o)
            elif nm.startswith(HEADLIGHT_REFL):
                o["_b5_role"] = "scheinwerfer"
                o["_b5_tex_key"] = "headlight_refl"
                body_objs.append(o)
            elif nm.startswith(TAILLIGHT_OBJS):
                o["_b5_role"] = "ruecklicht"
                o["_b5_tex_key"] = "taillight_red"
                body_objs.append(o)
            elif mn in ("Glass", "Glass_Side", "Dark_glass"):
                o["_b5_role"] = "glas"
                body_objs.append(o)
            elif nm.startswith(("Light_Blink_Glass", "Side_Lights_Front_Inside")):
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "amber_lamp"
                body_objs.append(o)
            elif mn == "Chrome_Material":
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "chrome"
                body_objs.append(o)
            else:
                o["_b5_role"] = "anbau"
                body_objs.append(o)

        # Straighten front wheels AND stationary front calipers so front wheels have zero toe/steer wobble!
        for q in ("fl", "fr"):
            _straighten_wheel_group_bl(wheel_groups[q], extra_follow=front_calipers[q], label=f"fmc_mach70_{q}")

        # Add clean brand-free beveled chrome Mach fuel cap medallion replacing the stripped Pony rear cap!
        if logo_cyl_app is not None:
            pb_cap = waveB.PartBuilder("Ext_fmc_mach70_Chrome_FuelCap", rough=0.14, metal=0.90)
            cx, cy, cz = logo_cyl_app.x, logo_cyl_app.y, logo_cyl_app.z
            pb_cap.add_tube((cx, cy, cz + 0.015), (cx, cy, cz - 0.022), 0.074, waveB.T_ALU, segs=32, r1=0.068)
            pb_cap.add_ring_bezel((cx, cy, cz - 0.023), 0.070, 0.052, 0.008, waveB.T_ALU, segs=32)
            pb_cap.add_tube((cx, cy, cz - 0.020), (cx, cy, cz - 0.026), 0.052, waveB.T_TRIM, segs=32, r1=0.048)
            Efc, Ifc = pb_cap.finalize_to_arrays()
            tex_chr = _ensure_solid_tex(out_dir, "tx_fmc_mach70_chrome.webp", (214, 220, 228))
            extra_body_parts.append(({"name": "Ext_fmc_mach70_Chrome_FuelCap", "rolle": "anbau", "gruppe": "auto", "tex": tex_chr}, Efc, Ifc))

        # Add crisp beveled OMEGA 70 license plates (front under bumper & rear under bumper)
        plate_tex = _make_plate_tex(out_dir, "tx_fmc_mach70_plate.webp", cfg["plate"], style=cfg["plate_style"])
        # Measure exact rear bumper & front bumper bounds for flush plate placement
        o_fb = next(o for o in keep_pre if o.name.startswith("Frame_Front_Bumper"))
        o_rb = next(o for o in keep_pre if o.name.startswith("Bumper_high_"))
        fblo, fbhi, _, _ = _obj_vbbox_app(o_fb)
        rblo, rbhi, _, _ = _obj_vbbox_app(o_rb)
        for pi, (pc, pw, ph, pfront, ppitch) in enumerate([
            ((0.0, fblo.y - 0.030, fbhi.z - 0.045), 0.31, 0.155, True, -4.0),
            ((0.0, rblo.y - 0.048, rblo.z + 0.088), 0.31, 0.155, False, 5.0),
        ]):
            Ep, Ip = _make_plate_mesh_app(pc, pw, ph, facing_front=pfront, pitch_deg=ppitch)
            extra_body_parts.append(({"name": f"Ext_fmc_mach70_Plate_{pi}", "rolle": "anbau", "gruppe": "auto", "tex": plate_tex}, Ep, Ip))

    elif cid == "fmc_500v8":
        TRUE_PAINT_500 = {
            "GT500.Body_carpaint_0", "GT500.Bumper.Ft_carpaint_0", "GT500.Bumper.Rr_carpaint_0",
            "GT500.Door.L_carpaint_0", "GT500.Door.R_carpaint_0", "GT500.Fender.L_carpaint_0",
            "GT500.Fender.R_carpaint_0", "GT500.Hood_carpaint_0", "GT500.Trunk_carpaint_0",
        }
        INT_PREFIXES_500 = (
            "GT500.Dash_", "GT500.Gauges_", "GT500.Screen_", "GT500.Seat.", "GT500.Seats.",
            "GT500.Steer_", "GT500.Stalk.", "GT500.Shifter_", "GT500.Pedal.", "GT500.Sunvisor_",
            "GT500.Door.L_leather", "GT500.Door.R_leather", "GT500.Body_leather",
            "GT500.Mirror.Int_", "GT500.Rollcage_",
        )

        for o in keep_pre:
            nm = o.name
            mn = _mat_name(o)

            if nm == "GT500.Mirror.L_mirror_0":
                mirror_objs["L"] = o
            elif nm == "GT500.Mirror.R_mirror_0":
                mirror_objs["R"] = o
            elif nm == "GT500.Mirror.Int_glossblack_0":
                mirror_objs["M"] = o

            # Strip 3D front grille Cobra snake islands from GT500.Bumper.Ft_glossblack_0!
            if nm == "GT500.Bumper.Ft_glossblack_0":
                o = _strip_islands_in_place(
                    o,
                    lambda nf, c, sz, lo, hi: (
                        abs(c.x) < 0.085 and 0.56 < c.y < 0.72 and c.z > 2.23 and sz.x < 0.16
                    ),
                    label="fmc_500v8_front_grille_cobra",
                )

            if nm.startswith("GT500.Wheel."):
                q = "fl" if ".Ft.L_" in nm else ("fr" if ".Ft.R_" in nm else ("rl" if ".Bk.L_" in nm else "rr"))
                o["_b5_role"] = "rad"
                if mn == "tire":
                    o["_b5_tex_key"] = "tire"
                elif mn == "plate":
                    o["_b5_tex_key"] = "rotor"
                else:
                    o["_b5_tex_key"] = "rim_dark"
                wheel_groups[q].append(o)
            elif nm.startswith("GT500.WheelBrake."):
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "caliper_red"
                body_objs.append(o)
            elif nm in TRUE_PAINT_500:
                o["_b5_role"] = "karosserie"
                body_objs.append(o)
            elif nm.startswith("GT500.HeadlightGlass."):
                o["_b5_role"] = "scheinwerferglas"
                body_objs.append(o)
            elif nm.startswith("GT500.Headlight.") and mn in ("light", "mirror"):
                o["_b5_role"] = "scheinwerfer"
                o["_b5_tex_key"] = "headlight_refl"
                body_objs.append(o)
            elif mn == "rearlight":
                o["_b5_role"] = "ruecklicht"
                o["_b5_tex_key"] = "taillight_red"
                body_objs.append(o)
            elif mn == "tinted_glass":
                o["_b5_role"] = "glas"
                body_objs.append(o)
            elif nm == "GT500.Steer_leather_0":
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "int_leather"
                native_sw_objs.append(o)
                native_int_srcs.append(o)
                body_objs.append(o)
            elif nm.startswith(INT_PREFIXES_500):
                o["_b5_role"] = "anbau"
                if nm.startswith(("GT500.Seat.", "GT500.Seats.")):
                    o["_b5_tex_key"] = "int_seat"
                elif nm.startswith("GT500.Pedal."):
                    o["_b5_tex_key"] = "alu"
                elif nm.startswith("GT500.Rollcage"):
                    o["_b5_tex_key"] = "gunmetal"
                elif nm.startswith(("GT500.Dash_", "GT500.Door.", "GT500.Body_leather", "GT500.Sunvisor")):
                    o["_b5_tex_key"] = "int_leather"
                else:
                    o["_b5_tex_key"] = "dark_trim"
                native_int_srcs.append(o)
                body_objs.append(o)
            elif mn == "orange":
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "amber_lamp"
                body_objs.append(o)
            elif nm.startswith("GT500.ExhaustTip."):
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "chrome"
                body_objs.append(o)
            elif mn == "plate":
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "gunmetal"
                body_objs.append(o)
            elif mn == "mirror":
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "chrome"
                body_objs.append(o)
            elif mn == "carpaint":
                # Non-body mechanical carpaint parts (suspension arms, radiator, shocks) -> dark gunmetal!
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "gunmetal"
                body_objs.append(o)
            else:
                o["_b5_role"] = "anbau"
                # Keep perforated honeycomb grilles separate from smooth windshield/window rubber seals
                # so Collapse Decimate never crushes the windshield rubber frame into chord triangles!
                if _is_high_genus_mesh(o, min_tris=280) or any(k in par_l for k in ("mesh", "honeycomb", "net", "grid")):
                    o["_b5_tex_key"] = "dark_grille"
                else:
                    o["_b5_tex_key"] = "dark_trim"
                body_objs.append(o)

        # Crisp beveled OMEGA 500 license plates flush in rear bumper recess & sleek front splitter mount!
        plate_tex = _make_plate_tex(out_dir, "tx_fmc_500v8_plate.webp", cfg["plate"], style=cfg["plate_style"])
        o_rbum = next(o for o in keep_pre if o.name == "GT500.Bumper.Rr_carpaint_0")
        rblo, rbhi, _, _ = _obj_vbbox_app(o_rbum)
        for pi, (pc, pw, ph, pfront, ppitch) in enumerate([
            ((0.0, 0.562, rblo.z + 0.048), 0.31, 0.155, False, 7.0),
        ]):
            Ep, Ip = _make_plate_mesh_app(pc, pw, ph, facing_front=pfront, pitch_deg=ppitch)
            extra_body_parts.append(({"name": f"Ext_fmc_500v8_Plate_{pi}", "rolle": "anbau", "gruppe": "auto", "tex": plate_tex}, Ep, Ip))

    elif cid == "bavaria_46":
        # Note: right-side wheels (.001 / .004) had inverted normals in raw GLB; we only export left-side unit wheels (FL & RL)!
        # Straighten front-left wheel + rotor + front calipers cleanly along +X!
        for o in keep_pre:
            par = o.get("_orig_parent", "")
            par_l = par.lower()
            mn = _mat_name(o)

            if par_l.startswith("mirror_30"):
                mirror_objs["BODY"] = o

            if par_l.startswith("tire-"):
                q = "fl" if "front-left" in par_l else ("fr" if "front-right" in par_l else ("rl" if "rear-left" in par_l else "rr"))
                o["_b5_role"] = "rad"
                o["_b5_tex_key"] = "tire"
                wheel_groups[q].append(o)
            elif par_l.startswith("wheels-bbs-"):
                _, _, c, _ = _obj_vbbox_bl(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                o["_b5_role"] = "rad"
                o["_b5_tex_key"] = "rim_silver"
                wheel_groups[q].append(o)
            elif par_l.startswith(("brake disc", "brake hub")):
                _, _, c, _ = _obj_vbbox_bl(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                o["_b5_role"] = "rad"
                o["_b5_tex_key"] = "rotor" if "disc" in par_l else "gunmetal"
                wheel_groups[q].append(o)
            elif par_l.startswith("brake caliper"):
                _, _, c, _ = _obj_vbbox_bl(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "caliper_red"
                if q in ("fl", "fr"):
                    front_calipers[q].append(o)
                body_objs.append(o)
            elif mn == "Car_Paint_-_All_Colors":
                o["_b5_role"] = "karosserie"
                body_objs.append(o)
            elif par_l.startswith(("glass-windshield_68", "glass-side-front_", "glass-side-rear_", "glass-rear_66")):
                o["_b5_role"] = "glas"
                body_objs.append(o)
            elif par_l.startswith(("headlight-cover_", "fog-light-cover_")):
                o["_b5_role"] = "scheinwerferglas"
                body_objs.append(o)
            elif par_l.startswith(("headlight-bulb", "angel-eyes", "headlight-high-beam-bg", "fog-light-bg", "headlight-projector", "headlight-hg-beam")):
                o["_b5_role"] = "scheinwerfer"
                o["_b5_tex_key"] = "headlight_refl"
                body_objs.append(o)
            elif par_l.startswith(("tail-light-", "led-tail-light")):
                o["_b5_role"] = "ruecklicht"
                o["_b5_tex_key"] = "taillight_red" if "red" in mn.lower() else "taillight_clear"
                body_objs.append(o)
            elif par_l.startswith(("led-reverse-light", "reverse-light")):
                o["_b5_role"] = "ruecklicht"
                o["_b5_tex_key"] = "taillight_clear"
                body_objs.append(o)
            elif par_l.startswith("side-indicator-light"):
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "amber_lamp"
                body_objs.append(o)
            elif par_l.startswith(("front-grill.001", "side-grill-fillet", "exhaust-tip", "headlight-frame-inside")):
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "chrome"
                body_objs.append(o)
            elif par_l.startswith(("exhaust_", "shock-absorber", "spring", "radiator-")):
                o["_b5_role"] = "anbau"
                o["_b5_tex_key"] = "gunmetal"
                body_objs.append(o)
            else:
                o["_b5_role"] = "anbau"
                # Keep perforated honeycomb grilles separate from smooth windshield/window rubber seals
                # so Collapse Decimate never crushes the windshield rubber frame into chord triangles!
                if _is_high_genus_mesh(o, min_tris=280) or any(k in par_l for k in ("mesh", "honeycomb", "net", "grid")):
                    o["_b5_tex_key"] = "dark_grille"
                else:
                    o["_b5_tex_key"] = "dark_trim"
                body_objs.append(o)

        # Straighten front wheels AND front calipers cleanly around each front wheel center!
        for q in ("fl", "fr"):
            _straighten_wheel_group_bl(wheel_groups[q], extra_follow=front_calipers[q], label=f"bavaria_46_{q}")

        # Crisp European beveled OMEGA 46 license plates flush on rear trunk recess & front bumper center!
        plate_tex = _make_plate_tex(out_dir, "tx_bavaria_46_plate.webp", cfg["plate"], style=cfg["plate_style"])
        o_fb = next(o for o in keep_pre if o.get("_orig_parent", "").lower().startswith("front-bumper_"))
        o_tr = next(o for o in keep_pre if o.get("_orig_parent", "").lower().startswith("trunk_"))
        fblo, fbhi, _, _ = _obj_vbbox_app(o_fb)
        trlo, trhi, _, _ = _obj_vbbox_app(o_tr)
        for pi, (pc, pw, ph, pfront, ppitch) in enumerate([
            ((0.0, 0.352, fbhi.z - 0.004), 0.45, 0.105, True, -3.0),
            ((0.0, 0.778, trlo.z + 0.042), 0.46, 0.110, False, 5.0),
        ]):
            Ep, Ip = _make_plate_mesh_app(pc, pw, ph, facing_front=pfront, pitch_deg=ppitch)
            extra_body_parts.append(({"name": f"Ext_bavaria_46_Plate_{pi}", "rolle": "anbau", "gruppe": "auto", "tex": plate_tex}, Ep, Ip))

    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    # ---- STAGE 4: JOIN WHEEL SUB-PARTS PER QUADRANT (PRESERVING TIRE vs RIM vs ROTOR) ----
    for q in ("fl", "fr", "rl", "rr"):
        if not wheel_groups[q]:
            continue
        by_key = {}
        for o in wheel_groups[q]:
            tk = o.get("_b5_tex_key") or _mat_name(o)
            by_key.setdefault(tk, []).append(o)
        joined = []
        for mi, (tk, lst) in enumerate(sorted(by_key.items())):
            tl = tk.lower()
            if "tire" in tl:
                wname = f"Wheel_{cid}_{q}_Tire"
            elif "rim" in tl:
                wname = f"Wheel_{cid}_{q}_Rim_{mi}"
            else:
                wname = f"Wheel_{cid}_{q}_Rotor_{mi}"
            jo = _join_objects(lst, wname)
            jo["_b5_role"] = "rad"
            jo["_b5_tex_key"] = tk
            joined.append(jo)
        # On fmc_500v8, replace the 34k-quad lumpy 3D-tread tire with a precision 48-seg revolved sport tire (0.00 mm runout!)
        if cid == "fmc_500v8":
            t_old = next((x for x in joined if x.get("_b5_tex_key") == "tire"), None)
            rims_q = [x for x in joined if x.get("_b5_tex_key") == "rim_dark"]
            if t_old is not None and rims_q:
                t_new = _build_revolved_sport_tire_bl(t_old, rims_q, f"Wheel_{cid}_{q}_Tire")
                t_old.hide_render = True
                t_old.hide_viewport = True
                joined = [t_new if x == t_old else x for x in joined]
        wheel_groups[q] = joined

    bpy.context.view_layer.update()
    render_objs = list(body_objs) + sum(wheel_groups.values(), [])

    def wheel_spec(objs_w):
        wlo, whi = _exact_vbounds_bl(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.14, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, _, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, _, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.4 and fl_c.x > 0.40, f"Orientation check failed for {cid}: FL={fl_c}"
    assert rl_c.y > 0.4 and rl_c.x > 0.40, f"Orientation check failed for {cid}: RL={rl_c}"

    # Level gentle rake so front & rear tire bottoms sit flush on Z=0.0
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.003:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in render_objs:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])
        print(f"  Leveled rake {math.degrees(pitch):+.2f} deg", flush=True)

    # Seat tire bottoms flush at Z=0.0
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.0004:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in render_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    # ---- STAGE 5: BRAND-FREE TEXTURE EXPORTER ----
    tex_cache = {}
    mat_idx_counter = [0]
    paint_tex_name = f"tx_{cid}_paint.webp"

    def get_tex(mat, role, obj_name="", tex_key=""):
        if role == "karosserie":
            if cid == "fmc_mach70":
                # Keep authentic metallic blue + black hood stripe texture, debranded of '428'!
                if paint_tex_name not in tex_cache:
                    raw_fn = _export_brandfree_tex(cid, mat, out_dir, {}, [99])
                    raw_p = os.path.join(out_dir, raw_fn)
                    dst_p = os.path.join(out_dir, paint_tex_name)
                    if os.path.isfile(dst_p):
                        os.remove(dst_p)
                    os.replace(raw_p, dst_p)
                    _debrand_mach70_paint_tex(dst_p)
                    tex_cache[paint_tex_name] = paint_tex_name
                return paint_tex_name
            if paint_tex_name not in tex_cache:
                Image.new("RGB", (512, 512), cfg["paint_rgb"]).save(
                    os.path.join(out_dir, paint_tex_name), "WEBP", quality=92, method=6
                )
                tex_cache[paint_tex_name] = paint_tex_name
            return paint_tex_name
        if role == "scheinwerferglas":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_lightglass.webp", (236, 242, 250, 62))
        if role == "glas":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_glass.webp", (196, 214, 230, 76))
        if tex_key == "chrome":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_chrome.webp", (216, 220, 226))
        if tex_key == "rim_chrome":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_rim_chrome.webp", (212, 216, 222))
        if tex_key == "rim_silver":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_rim_silver.webp", (198, 204, 212))
        if tex_key == "rim_dark":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_rim_dark.webp", (42, 46, 52))
        if tex_key == "rotor":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_rotor.webp", (158, 164, 172))
        if tex_key == "tire":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_tire.webp", (26, 28, 32))
        if tex_key == "caliper_red":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_caliper_red.webp", (186, 22, 26))
        if tex_key == "caliper":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_caliper.webp", (158, 28, 28))
        if tex_key in ("dark_trim", "dark_grille"):
            return _ensure_solid_tex(out_dir, f"tx_{cid}_trim_dark.webp", (24, 26, 30))
        if tex_key == "gunmetal":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_gunmetal.webp", (64, 68, 76))
        if tex_key == "alu":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_alu.webp", (182, 188, 196))
        if tex_key == "headlight_refl":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_headlight_refl.webp", (238, 242, 248))
        if tex_key == "taillight_red":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_taillight_red.webp", (198, 16, 20))
        if tex_key == "taillight_clear":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_taillight_clear.webp", (226, 232, 240))
        if tex_key == "amber_lamp":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_amber.webp", (234, 128, 18))
        if tex_key == "int_leather":
            return _make_grained_tex(out_dir, f"tx_{cid}_int_leather.webp", (42, 45, 52), noise_amp=4.5, seed=101)
        if tex_key == "int_seat":
            return _make_grained_tex(out_dir, f"tx_{cid}_int_seat.webp", (54, 58, 66), noise_amp=5.5, seed=202)
        return _export_brandfree_tex(cid, mat, out_dir, tex_cache, mat_idx_counter)

    # ---- STAGE 6: CLONE HIGH-DETAIL NATIVE INTERIOR & STEERING WHEEL BEFORE EXTERIOR DECIMATION ----
    native_int_clones = []
    native_sw_clones = []
    sw_pivot = sw_axis = sw_tilt = sw_radius = None
    sw_set = set(native_sw_objs)

    if cid in ("fmc_mach70", "fmc_500v8"):
        rim_pts = []
        for o in native_int_srcs:
            me_c = o.data.copy()
            oc = bpy.data.objects.new(f"NativeCk_{cid}_{o.name[:24]}", me_c)
            oc.matrix_world = o.matrix_world.copy()
            if "_b5_tex_key" in o:
                oc["_b5_tex_key"] = o["_b5_tex_key"]
            bpy.context.collection.objects.link(oc)
            if o in sw_set:
                native_sw_clones.append(oc)
                co = np.empty(len(me_c.vertices) * 3, dtype=np.float32)
                me_c.vertices.foreach_get("co", co)
                M = np.array(oc.matrix_world, dtype=np.float64)
                wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
                rim_pts.extend([_bl_to_app(Vector(p.tolist())) for p in wp])
            else:
                # Gently decimate super-heavy native seats/console so cockpit stays crisp ~18-24k tris!
                n_t = _tri_count(oc)
                if cid == "fmc_mach70":
                    if n_t > 5000:
                        _decimate_to_tris(oc, 1800)
                    elif n_t > 2000:
                        _decimate_to_tris(oc, 850)
                    elif n_t > 900:
                        _decimate_to_tris(oc, 480)
                elif cid == "fmc_500v8":
                    if n_t > 7000:
                        _decimate_to_tris(oc, 4800)
                    elif n_t > 3500:
                        _decimate_to_tris(oc, 2400)
                native_int_clones.append(oc)

        sw_pivot, sw_axis, sw_tilt, sw_radius = _pca_wheel_axis_and_radius(rim_pts)
        # Keep realistic classic/modern wheel tilt
        print(f"  Isolated native SW ({cid}): pivot={sw_pivot} axis={sw_axis} tilt={sw_tilt}deg R={sw_radius}m", flush=True)

    # Measure exact mirror positions BEFORE exterior decimation/joining!
    mirror_specs = {}
    if cid == "fmc_mach70":
        _, _, ml_c, ml_s = _obj_vbbox_app(mirror_objs["L"])
        _, _, mm_c, mm_s = _obj_vbbox_app(mirror_objs["M"])
        mx = abs(ml_c.x)
        mirror_specs = {
            "L": (mx, ml_c.y, ml_c.z - 0.018, 0.056, 0.032, 16.0, 2.4, 0.0, [mx + 0.08, ml_c.y, ml_c.z - 0.03]),
            "R": (-mx, ml_c.y, ml_c.z - 0.018, 0.056, 0.032, -16.0, 2.4, 0.0, [-(mx + 0.08), ml_c.y, ml_c.z - 0.03]),
            "M": (mm_c.x, mm_c.y, mm_c.z - 0.008, 0.070, 0.020, -6.0, 2.6, 0.0, [0.0, mm_c.y + 0.04, -2.35]),
        }
    elif cid == "fmc_500v8":
        _, _, ml_c, _ = _obj_vbbox_app(mirror_objs["L"])
        _, _, mm_c, _ = _obj_vbbox_app(mirror_objs["M"])
        mx = abs(ml_c.x)
        mirror_specs = {
            "L": (mx, ml_c.y, ml_c.z - 0.018, 0.068, 0.042, 16.0, 2.6, 0.0, [mx + 0.08, ml_c.y, ml_c.z - 0.03]),
            "R": (-mx, ml_c.y, ml_c.z - 0.018, 0.068, 0.042, -16.0, 2.6, 0.0, [-(mx + 0.08), ml_c.y, ml_c.z - 0.03]),
            "M": (mm_c.x, mm_c.y - 0.004, mm_c.z - 0.040, 0.088, 0.024, -6.0, 2.6, 0.0, [0.0, mm_c.y + 0.04, -2.38]),
        }
    elif cid == "bavaria_46":
        mlo, mhi, mc, _ = _obj_vbbox_app(mirror_objs["BODY"])
        mx = mhi.x - 0.068
        mirror_specs = {
            "L": (mx, mc.y + 0.004, mlo.z - 0.006, 0.066, 0.042, 16.0, 2.6, 0.0, [mhi.x + 0.04, mc.y, mlo.z - 0.02]),
            "R": (-mx, mc.y + 0.004, mlo.z - 0.006, 0.066, 0.042, -16.0, 2.6, 0.0, [-(mhi.x + 0.04), mc.y, mlo.z - 0.02]),
            "M": (0.0, 1.215, 0.340, 0.084, 0.023, -6.0, 2.6, 0.0, [0.0, 1.24, -2.20]),
        }

    # ---- STAGE 7: UNIFY KAROSSERIE & DECIMATE EXTERIOR CLEANLY (~34k-44k high before wipers!) ----
    int_set = set(native_int_srcs)
    non_int_body = [o for o in body_objs if o not in int_set]
    karo_list = [o for o in non_int_body if o.get("_b5_role") == "karosserie"]
    other_ext = [o for o in non_int_body if o.get("_b5_role") != "karosserie"]

    karo_main = _join_objects(karo_list, f"Body_{cid}_Paint")
    karo_main["_b5_role"] = "karosserie"

    # Compact exterior-visible interior parts for auto.bin (hidden via cockpitAusblenden in VR cockpit!)
    ext_int_objs = []
    if native_int_srcs:
        by_k = {}
        for o in native_int_srcs:
            k = o.get("_b5_tex_key") or _mat_name(o)
            by_k.setdefault(k, []).append(o)
        for idx, (k, lst) in enumerate(sorted(by_k.items())):
            jo = _join_objects(lst, f"INT_ExtInterior_{cid}_{idx}")
            jo["_b5_role"] = "anbau"
            if lst[0].get("_b5_tex_key"):
                jo["_b5_tex_key"] = lst[0]["_b5_tex_key"]
            ext_int_objs.append(jo)

    # Merge non-mirror other_ext objects sharing (role, tex_key) (and mat_name only when tex_key is empty)
    # for lean WebGL draw calls & exact tri budgets!
    mir_set = set(mirror_objs.values())
    grouped_ext = {}
    kept_mir_ext = []
    for o in other_ext:
        if o in mir_set:
            kept_mir_ext.append(o)
            continue
        tk = o.get("_b5_tex_key", "")
        key = (o.get("_b5_role", "anbau"), tk, "" if tk else _mat_name(o))
        grouped_ext.setdefault(key, []).append(o)
    merged_other_ext = list(kept_mir_ext)
    for gi, ((role_g, tk_g, mn_g), lst) in enumerate(sorted(grouped_ext.items())):
        orig_hint = " ".join((x.name + " " + x.get("_orig_parent", "")) for x in lst[:4])
        jo = _join_objects(lst, f"GrpExt_{cid}_{gi:02d}")
        jo["_b5_role"] = role_g
        if tk_g:
            jo["_b5_tex_key"] = tk_g
        jo["_orig_parent"] = orig_hint[:120]
        merged_other_ext.append(jo)
    other_ext = merged_other_ext

    # Weld split vertices on bavaria_46 & fmc_500v8 BEFORE decimation so Collapse Decimate works cleanly
    # and vertex counts stay compact (avoids unwelded GLB bloat)!
    if cid in ("bavaria_46", "fmc_500v8"):
        _weld_in_place(karo_main, dist=0.00018)
        for o in other_ext + ext_int_objs:
            _weld_in_place(o, dist=0.00018)
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                if "tire" not in o.name.lower() or cid == "bavaria_46":
                    _weld_in_place(o, dist=0.00018)

    # Per-car precision triangle-based decimation budgets -> total high ~39k-45k tris (INCLUDING wipers)!
    if cid == "fmc_mach70":
        # Classic chrome wipers add ~4,928 tris -> target ~36k pre-wipers -> ~41k high!
        _decimate_to_tris(karo_main, 14500)
        for o in other_ext:
            r = o.get("_b5_role", "anbau")
            t = _tri_count(o)
            if r in ("glas", "scheinwerferglas"):
                _decimate_to_tris(o, min(t, 600))
            elif r in ("scheinwerfer", "ruecklicht"):
                _decimate_to_tris(o, min(t, 900))
            else:
                _decimate_to_tris(o, min(t, 2800))
        for o in ext_int_objs:
            _decimate_to_tris(o, 420)
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                if "tire" in o.name.lower():
                    _decimate_to_tris(o, 1400)
                elif "rim" in o.name.lower():
                    _decimate_to_tris(o, 1800)
                else:
                    _decimate_to_tris(o, 500)

    elif cid == "fmc_500v8":
        # Aero wipers add ~4,632 tris -> target ~37k pre-wipers -> ~42k high!
        _decimate_to_tris(karo_main, 16500)
        for o in other_ext:
            r = o.get("_b5_role", "anbau")
            t = _tri_count(o)
            if r in ("glas", "scheinwerferglas", "ruecklicht"):
                _decimate_to_tris(o, min(t, 750))
            else:
                _decimate_to_tris(o, min(t, 3800))
        for o in ext_int_objs:
            _decimate_to_tris(o, 420)
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                if "tire" in o.name.lower():
                    pass  # Precision 48-seg revolved sport tire (~2112 tris, 0.00 mm runout!)
                elif "rim" in o.name.lower():
                    _decimate_to_tris(o, 1700)
                else:
                    _decimate_to_tris(o, 480)

    elif cid == "bavaria_46":
        # 847k raw GLB -> ~44.5k razor-sharp high-detail exterior (aero wipers ~4,632t -> ~40k pre-wipers)!
        _decimate_to_tris(karo_main, 14000)
        for o in other_ext:
            r = o.get("_b5_role", "anbau")
            tk = o.get("_b5_tex_key", "")
            t = _tri_count(o)
            if r == "glas":
                _decimate_to_tris(o, min(t, 650))
            elif r == "scheinwerferglas":
                _decimate_to_tris(o, min(t, 650))
            elif r in ("scheinwerfer", "ruecklicht"):
                _decimate_to_tris(o, min(t, 950))
            elif tk == "dark_grille":
                _decimate_to_tris(o, min(t, 4200))
            elif tk == "dark_trim":
                # Keep curved windshield gasket & window rubber trim razor-sharp!
                _decimate_to_tris(o, min(t, 2800))
            else:
                _decimate_to_tris(o, min(t, 2000))
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                if "tire" in o.name.lower():
                    _decimate_to_tris(o, 1300)
                elif "rim" in o.name.lower():
                    _decimate_to_tris(o, 2600)
                else:
                    _decimate_to_tris(o, 450)

    # Auto-cap total pre-wiper exterior tris cleanly so WITH wipers + extra_body_parts high lands in 38k..46k!
    wiper_est_hi = 4930 if cfg["wiper_spec"][1] == "classic_chrome" else 4632
    extra_est_hi = sum(len(I_ex) // 3 for _, _, I_ex in extra_body_parts) + (1350 if cid == "bavaria_46" else 0)
    max_pre_hi = 45500 - wiper_est_hi - extra_est_hi
    cur_body_t = _tri_count(karo_main) + sum(_tri_count(o) for o in other_ext + ext_int_objs)
    cur_wh_t = sum(_tri_count(o) for o in wheel_groups["fl"] + wheel_groups["rl"])
    if cur_body_t + cur_wh_t > max_pre_hi:
        fixed_other = sum(_tri_count(o) for o in other_ext if o.get("_b5_tex_key") == "dark_grille")
        flex_other_objs = [o for o in other_ext if o.get("_b5_tex_key") != "dark_grille"]
        avail_flex = max(4500, max_pre_hi - _tri_count(karo_main) - cur_wh_t - sum(_tri_count(o) for o in ext_int_objs) - fixed_other)
        cur_flex = sum(_tri_count(o) for o in flex_other_objs)
        if cur_flex > avail_flex:
            sc_o = float(avail_flex) / float(cur_flex)
            for o in flex_other_objs:
                if _tri_count(o) > 250:
                    _decimate_to_tris(o, max(220, int(_tri_count(o) * sc_o)))

    # Smart-UV-project solid-color karosserie meshes (keep native Substance Painter stripe UVs on fmc_mach70!)
    if cid != "fmc_mach70":
        _smart_uv_project_object(karo_main)

    bpy.context.view_layer.update()

    # Rename all exterior parts to 100% brand-free names WITH shader hint tokens (Chrome/Caliper/Exhaust/Schwarz)
    hide_extra_names = []
    for i, o in enumerate(other_ext):
        r = o.get("_b5_role", "anbau")
        tk = (o.get("_b5_tex_key") or "").lower()
        orig_l = (o.name + " " + o.get("_orig_parent", "")).lower()
        if tk == "chrome":
            tag = "Chrome"
        elif "caliper" in tk:
            tag = "Caliper"
        elif "exhaust" in orig_l or "exaust" in orig_l:
            tag = "Exhaust"
        elif tk in ("dark_trim", "dark_grille", "gunmetal"):
            tag = "Schwarz"
        else:
            tag = r
        o.name = f"Ext_{cid}_{tag}_{i:02d}"
        # Hide static side mirror glass panels in VR cockpit so live superellipse mirrors never z-fight!
        if o in mirror_objs.values() and cid in ("fmc_mach70", "fmc_500v8"):
            hide_extra_names.append(o.name[:48])

    # For bavaria_46 (bespoke cockpit), add compact exterior-visible interior so clear glass looks rich!
    ext_int_extra_names = []
    if cid == "bavaria_46":
        for info_ei, E_ei, I_ei in _build_ext_visible_interior_bavaria(cid, cfg["bespoke_ck"], out_dir):
            extra_body_parts.append((info_ei, E_ei, I_ei))
            ext_int_extra_names.append(info_ei["name"])

    final_body_objs = [karo_main] + other_ext + ext_int_objs
    all_render_objs = final_body_objs + wheel_groups["fl"] + wheel_groups["fr"] + wheel_groups["rl"] + wheel_groups["rr"]
    lo, hi = _exact_vbounds_bl(all_render_objs)
    _, khi = _exact_vbounds_bl([karo_main])

    # ---- STAGE 8: EXPORT auto.bin (~40k-45k) & auto_perf.bin (~9k-10k pre-wipers -> 13.5k-15.2k WITH wipers!) ----
    full_parts = []
    perf_parts = []
    wiper_est = 4930.0 if cfg["wiper_spec"][1] == "classic_chrome" else 4632.0
    extra_tris_est = sum(len(I_ex) // 3 for _, _, I_ex in extra_body_parts)
    body_tris_tot = sum(_tri_count(o) for o in final_body_objs)
    wheel_tris_tot = sum(_tri_count(o) for o in (wheel_groups["fl"] + wheel_groups["rl"]))
    target_perf_wheel = 2400.0
    target_perf_body = max(4800.0, 14200.0 - wiper_est - target_perf_wheel - extra_tris_est)
    perf_body_ratio = min(0.45, max(0.12, target_perf_body / max(1.0, body_tris_tot)))
    perf_wheel_ratio = min(0.48, max(0.14, target_perf_wheel / max(1.0, wheel_tris_tot)))

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))

        n_t = len(I) // 3
        if role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht") and n_t < 300:
            perf_parts.append((info, E, I))
        elif n_t < 90:
            perf_parts.append((info, E, I))
        else:
            r_use = perf_wheel_ratio if grp == "rad" else perf_body_ratio
            dec = base._decimate_copy(o, r_use)
            if grp == "auto" and role == "anbau" and _tri_count(dec) > max(1200, int(n_t * r_use * 2.2)):
                if _simplify_high_genus_perf_grilles(dec, min_island_tris=280):
                    _decimate_to_tris(dec, max(600, int(n_t * r_use)))
            Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_body_objs:
        mat = o.data.materials[0] if o.data.materials else None
        role = o.get("_b5_role", "anbau")
        tk = o.get("_b5_tex_key", "")
        tex_fn = get_tex(mat, role, o.name, tk)
        append_obj_part(o, "auto", role, tex_fn, {})

    for info_ex, E_ex, I_ex in extra_body_parts:
        full_parts.append((info_ex, E_ex, I_ex))
        perf_parts.append((info_ex, E_ex, I_ex))

    # Export explicit front (vorn) and rear (hinten) rotating unit wheels & check runout < 5 mm!
    for achse, wlist, ctr, diam, wid in (
        ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
        ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
    ):
        ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
        ax_parts_before = len(full_parts)
        for o in wlist:
            mat = o.data.materials[0] if o.data.materials else None
            tk = o.get("_b5_tex_key", "")
            tex_fn = get_tex(mat, "rad", o.name, tk)
            append_obj_part(o, "rad", "rad", tex_fn, {"achse": achse}, xform_extra=ux)
        runout_mm = _measure_unit_wheel_runout_mm(full_parts[ax_parts_before:], diam)
        print(f"  [WHEEL-RUNOUT] {cid} {achse}: diam={diam:.3f}m wid={wid:.3f}m runout={runout_mm:.2f} mm", flush=True)
        assert runout_mm < 5.0, f"{cid} {achse}: wheel runout {runout_mm:.2f} mm >= 5.0 mm!"

    # Compute exact vehicle physics dimensions
    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(khi.z - max(0.0, lo.z))
    radstand = float(v_achse - h_achse)
    spur_v = float(abs(fl_c.x) + abs(fr_c.x))
    spur_h = float(abs(rl_c.x) + abs(rr_c.x))

    lichter = _measure_lights(final_body_objs, fl_c, rl_c, hi, cfg["lichter"])
    phys = dict(cfg["physik"])
    phys["radstand"] = round(radstand, 4)
    phys["vorderachse"] = round(v_achse, 4)
    phys["hinterachse"] = round(h_achse, 4)
    phys["laenge"] = round(laenge, 4)
    phys["breite"] = round(breite, 4)
    phys["hoehe"] = round(hoehe, 4)
    phys["reifen"] = {
        "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(spur_v, 4), "bodenfreiheit": 0.0, "mu": cfg["mu"]},
        "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(spur_h, 4), "bodenfreiheit": 0.0, "mu": cfg["mu"]},
    }

    base._make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": cfg["name"],
        "kennung": cfg["kennung"],
        "quelle": cfg["quelle"],
        "lizenz": cfg["lizenz"],
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "uvV": "app",
        "markenErsetzt": True,
        "schatten": "shadow.png",
        "glas": {"alpha": 0.24, "tint": [0.76, 0.84, 0.90], "glanz": 0.94},
        "lichter": lichter,
        "haube": dict(cfg["haube"]),
        "physik": phys,
        "steckbrief": cfg["steckbrief"],
    }

    base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    _pack_perf_k16(out_dir)

    # ---- STAGE 9: BUILD 6-DOF VR COCKPIT ----
    hide_names = [o.name[:48] for o in ext_int_objs] + ext_int_extra_names + hide_extra_names
    if cid == "fmc_mach70":
        # Classic 1970 dual-pod muscle gauges right behind native wood steering wheel!
        dx = sw_pivot[0]
        live_dials = [
            (dx + 0.078, 0.858, 0.442, 0.044, waveB.UV_CL_SPEEDO, 6.0),
            (dx - 0.078, 0.858, 0.442, 0.044, waveB.UV_CL_TACH, 6.0),
            (dx + 0.000, 0.848, 0.444, 0.022, waveB.UV_CL_OIL, 6.0),
            (dx + 0.145, 0.848, 0.444, 0.021, waveB.UV_CL_FUEL, 6.0),
            (dx - 0.145, 0.848, 0.444, 0.021, waveB.UV_CL_WATER, 6.0),
        ]
        _build_native_hybrid_cockpit(
            cid, cfg, out_dir, native_int_clones, native_sw_clones,
            sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex, hide_names, mirror_specs,
            live_dials=live_dials, horn_cap=(0.036, -0.006, waveB.T_TRIM),
        )
    elif cid == "fmc_500v8":
        # Modern digital performance cluster + center infotainment + 2 aux performance pods!
        dx = sw_pivot[0]
        live_dials = [
            (dx + 0.075, 0.892, 0.436, 0.042, waveB.UV_CL_SPEEDO, 8.0),
            (dx - 0.075, 0.892, 0.436, 0.042, waveB.UV_CL_TACH, 8.0),
        ]
        live_screens = [
            (dx, 0.894, 0.436, 0.068, 0.068, waveB.T_GT3_DASH, waveB.UV_DDU10, 8.0),
            (0.0, 0.802, 0.418, 0.158, 0.092, waveB.T_SWITCHES, waveB.UV_SWITCH_FULL, 12.0),
        ]
        _build_native_hybrid_cockpit(
            cid, cfg, out_dir, native_int_clones, native_sw_clones,
            sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex, hide_names, mirror_specs,
            live_dials=live_dials, live_screens=live_screens, horn_cap=(0.046, -0.016, waveB.T_CARBON),
        )
    elif cid == "bavaria_46":
        _build_bavaria_sport_cockpit(cid, cfg, out_dir, hide_names, mirror_specs)

    # ---- STAGE 10: INJECT ANIMATED 3D WINDSHIELD WIPERS (wischer_aaa_neu) ----
    wischer.CAR_SPECS[cid] = cfg["wiper_spec"]
    wischer.process_car(cid)

    # ---- STAGE 10b: BAKE 3D BVH PBR MAPS & WIRE INTO auto.json AND auto_perf.json ----
    pbr_res = pbr_baker.bake_single_car(cid, out_dir, write_json=True)
    pbr_block = {"tex": pbr_res["tex"], "orm": "pbr_orm.webp", "nrm": "pbr_nrm.webp"}
    pj_path = os.path.join(out_dir, "auto_perf.json")
    pj_data = json.load(open(pj_path, encoding="utf-8"))
    pj_data["pbr"] = pbr_block
    pj_data.pop("haube", None)
    with open(pj_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pj_data, f, ensure_ascii=False, indent=1)
    print(f"  PBR BAKED {cid}: tex={pbr_res['tex']} ORM={pbr_res['orm_kb']:.1f}KB NRM={pbr_res['nrm_kb']:.1f}KB", flush=True)

    # ---- STAGE 11: CLEANUP ORPHAN TEXTURES & WRITE LIZENZ.txt ----
    aj = json.load(open(os.path.join(out_dir, "auto.json"), encoding="utf-8"))
    pj = json.load(open(os.path.join(out_dir, "auto_perf.json"), encoding="utf-8"))
    cj = json.load(open(os.path.join(out_dir, "cockpit.json"), encoding="utf-8"))
    # Guarantee NO haube in auto_perf.json after wiper injection
    if "haube" in pj:
        pj.pop("haube", None)
        with open(os.path.join(out_dir, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
            json.dump(pj, f, ensure_ascii=False, indent=1)

    ref_tex = {"wischer_aaa.webp", "pbr_orm.webp", "pbr_nrm.webp", "vorschau.webp"}
    for d_j in (aj, pj, cj):
        for t in d_j.get("teile", []):
            tx = t.get("tex")
            if tx:
                ref_tex.add(os.path.basename(tx))
    for fn in list(os.listdir(out_dir)):
        if fn.startswith("tx_") and fn.endswith(".webp") and fn not in ref_tex:
            try:
                os.remove(os.path.join(out_dir, fn))
            except OSError:
                pass

    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"{cfg['name']} ({cid} / kennung: {cfg['kennung']})\n"
            f"Original-Modell: {cfg['orig_title']}\n"
            f"Autor: {cfg['author']} ({cfg['author_url']})\n"
            f"Sketchfab-URL: {cfg['viewer_url']}\n"
            f"Lizenz: {cfg['license_full']}\n"
            f"Lizenz-URL: https://creativecommons.org/licenses/by/4.0/\n"
            f"Bearbeitung fuer OmegaSim:\n"
            f"  - Vollstaendig markenfrei entbrandet (alle Markenembleme, Schriftzuege, Reifenmarken & Kennzeichen entfernt/ersetzt durch {cfg['plate']}).\n"
            f"  - Normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn; alle 4 Raeder buendig auf Y=0.0).\n"
            f"  - Saubere Dezimierung (High-LOD auto.bin + kompaktes k16 auto_perf.bin), separate drehende Radeinheiten mit feststehenden Bremssaetteln.\n"
            f"  - Animierte 3D-Scheibenwischer, gebackene 3D-BVH-PBR-Karten (pbr_orm.webp, pbr_nrm.webp) und 6-DOF-VR-Cockpit mit drehendem Lenkrad,\n"
            f"    3 geformten Live-Spiegeln und beleuchteten Instrumenten (cockpit.bin) erstellt mit tools/import_v2169_b5.py.\n"
        )

    _verify_invariants(cid, out_dir)


# ==============================================================================
# Composite 3x4 Proof Sheet Renderer (Front-3/4, Rear-3/4, Side Preview, VR Cockpit)
# ==============================================================================
def render_composite_proof(car_ids, proof_path, samples=28):
    import vorschau_einheitlich as ve

    rows = []
    for cid in car_ids:
        out_dir = os.path.join(AUTOS_DIR, cid)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            pass
        scene.view_settings.exposure = -0.15

        world = bpy.data.worlds.new("ProofWorld")
        scene.world = world
        world.use_nodes = True
        nt = world.node_tree
        nt.nodes.clear()
        bg = nt.nodes.new("ShaderNodeBackground")
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        rmp = nt.nodes.new("ShaderNodeValToRGB")
        rmp.color_ramp.elements[0].position = 0.0
        rmp.color_ramp.elements[0].color = (0.18, 0.22, 0.28, 1.0)
        rmp.color_ramp.elements[1].position = 0.55
        rmp.color_ramp.elements[1].color = (0.76, 0.84, 0.94, 1.0)
        out_n = nt.nodes.new("ShaderNodeOutputWorld")
        nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Z"], rmp.inputs["Fac"])
        nt.links.new(rmp.outputs["Color"], bg.inputs["Color"])
        bg.inputs["Strength"].default_value = 1.15
        nt.links.new(bg.outputs["Background"], out_n.inputs["Surface"])

        meta, verts, idx_all = ve.load_model(out_dir)
        cj, ck_verts, ck_idx = bin_kompakt.lesen(os.path.join(out_dir, "cockpit.json"), os.path.join(out_dir, "cockpit.bin"))
        ph = meta["physik"]
        hide_in_ck = set(cj.get("cockpitAusblenden") or [])
        img_cache = {}
        lo_b = np.array([1e9, 1e9, 1e9], dtype=np.float64)
        hi_b = np.array([-1e9, -1e9, -1e9], dtype=np.float64)
        ext_only_objs = []
        ck_only_objs = []

        def track(pos_bl):
            nonlocal lo_b, hi_b
            lo_b = np.minimum(lo_b, pos_bl.min(axis=0))
            hi_b = np.maximum(hi_b, pos_bl.max(axis=0))

        for i, part in enumerate(meta["teile"]):
            if part.get("gruppe") == "rad":
                continue
            tex_path = os.path.join(out_dir, part["tex"])
            if not os.path.isfile(tex_path):
                continue
            kind = ve.classify_material(part, is_wheel=False, glas_schwarz=False)
            mat = ve.make_material(f"p_{i}_{part['tex']}", tex_path, kind, img_cache)
            if kind == "glass":
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf:
                    bsdf.inputs["Base Color"].default_value = (0.76, 0.84, 0.90, 1.0)
                    if "Alpha" in bsdf.inputs:
                        for lk in list(bsdf.inputs["Alpha"].links):
                            mat.node_tree.links.remove(lk)
                        bsdf.inputs["Alpha"].default_value = 0.22
            ext = ve.extract_part_mesh(verts, idx_all, part)
            if ext is None:
                continue
            pos_bl, nrm_bl, uv, faces, fw_flag = ext
            track(pos_bl)
            ob = ve.build_mesh_object(f"auto_{i}_{part['name'][:24]}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
            if part["name"] in hide_in_ck or part["name"].startswith("INT_"):
                ext_only_objs.append(ob)

        w_parts = [t for t in meta["teile"] if t.get("gruppe") == "rad"]
        achs = {"vorn": ph["vorderachse"], "hinten": ph["hinterachse"]}
        for seite in (-1.0, 1.0):
            for ax in ("vorn", "hinten"):
                r = ph["reifen"][ax]
                z_ax = achs[ax]
                x_w = seite * r["spur"] * 0.5
                skala = np.array([seite * r["breite"], 2.0 * r["radius"], 2.0 * r["radius"]], dtype=np.float32)
                versatz = np.array([x_w, r["radius"], z_ax], dtype=np.float32)
                nrm_sc = np.array([seite, 1.0, 1.0], dtype=np.float32)
                flip_w = seite < 0.0
                for j, part in enumerate(w_parts):
                    if part.get("achse") and part.get("achse") != ax:
                        continue
                    tex_path = os.path.join(out_dir, part["tex"])
                    if not os.path.isfile(tex_path):
                        continue
                    kind = ve.classify_material(part, is_wheel=True, glas_schwarz=False)
                    mat = ve.make_material(f"w_{ax}_{int(seite)}_{j}", tex_path, kind, img_cache)
                    ext = ve.extract_part_mesh(
                        verts, idx_all, part,
                        pos_vf_transform=lambda p, _s=skala, _v=versatz: p * _s + _v,
                        nrm_scale=nrm_sc, flip_winding=flip_w,
                    )
                    if ext is None:
                        continue
                    pos_bl, nrm_bl, uv, faces, fw_flag = ext
                    track(pos_bl)
                    ve.build_mesh_object(f"wheel_{ax}_{int(seite)}_{j}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)

        for i, part in enumerate(cj.get("teile", [])):
            tx_rel = part.get("tex") or cj.get("atlas")
            tex_path = os.path.join(REPO, tx_rel) if tx_rel and "/" in tx_rel else os.path.join(out_dir, tx_rel or "")
            rol = part.get("rolle", "cockpit")
            if rol.startswith("spiegel_"):
                mat = bpy.data.materials.new(f"ck_mir_{i}")
                mat.use_nodes = True
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                bsdf.inputs["Base Color"].default_value = (0.78, 0.84, 0.90, 1.0)
                bsdf.inputs["Metallic"].default_value = 0.95
                bsdf.inputs["Roughness"].default_value = 0.04
            elif rol == "cockpit_emissive" and os.path.isfile(tex_path):
                mat = ve.make_material(f"ck_em_{i}", tex_path, "anbau", img_cache)
                nt_m = mat.node_tree
                bsdf = nt_m.nodes.get("Principled BSDF")
                tex_n = next((n for n in nt_m.nodes if n.type == "TEX_IMAGE"), None)
                if bsdf and tex_n and "Emission Color" in bsdf.inputs:
                    nt_m.links.new(tex_n.outputs["Color"], bsdf.inputs["Emission Color"])
                    bsdf.inputs["Emission Strength"].default_value = 1.5
            elif os.path.isfile(tex_path):
                mat = ve.make_material(f"ck_{i}", tex_path, "anbau", img_cache)
            else:
                continue
            ext = ve.extract_part_mesh(ck_verts, ck_idx, part)
            if ext is None:
                continue
            pos_bl, nrm_bl, uv, faces, fw_flag = ext
            ob = ve.build_mesh_object(f"ck_{i}_{part['name'][:24]}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
            ob.hide_render = True
            ck_only_objs.append(ob)

        lo_v = Vector(lo_b.tolist())
        hi_v = Vector(hi_b.tolist())
        c = (lo_v + hi_v) * 0.5
        sz = hi_v - lo_v
        span = max(sz.x, sz.y)

        bpy.ops.mesh.primitive_plane_add(size=40.0, location=(c.x, c.y, 0.0))
        floor = bpy.context.active_object
        fm = bpy.data.materials.new("ProofFloor")
        fm.use_nodes = True
        fb = fm.node_tree.nodes.get("Principled BSDF")
        fb.inputs["Base Color"].default_value = (0.24, 0.26, 0.30, 1.0)
        fb.inputs["Roughness"].default_value = 0.45
        floor.data.materials.append(fm)

        def add_area(name, loc, tgt, energy, sx, sy, col):
            ld = bpy.data.lights.new(name, type="AREA")
            ld.shape = "RECTANGLE"; ld.size = sx; ld.size_y = sy
            ld.energy = energy; ld.color = col
            lo_o = bpy.data.objects.new(name, ld)
            scene.collection.objects.link(lo_o)
            lo_o.location = loc
            ve.look_at(lo_o, tgt)

        add_area("KeyFL", (c.x + 4.4, c.y + 3.6, c.z + 3.8), c, 1250, 4.5, 2.5, (1.0, 0.97, 0.92))
        add_area("FillFR", (c.x + 3.8, c.y - 4.6, c.z + 2.6), c, 720, 4.5, 2.5, (0.86, 0.92, 1.0))
        add_area("RimRear", (c.x - 4.8, c.y - 2.6, c.z + 3.0), c, 900, 4.5, 2.2, (0.94, 0.97, 1.0))
        add_area("TopSoft", (c.x, c.y, c.z + 4.2), c, 650, 5.0, 2.4, (1.0, 0.99, 0.97))

        pt_d = bpy.data.lights.new("CockpitFill", type="POINT")
        pt_d.energy = 32.0
        pt_d.shadow_soft_size = 0.28
        pt_d.color = (1.0, 0.98, 0.95)
        ck_light = bpy.data.objects.new("CockpitFill", pt_d)
        scene.collection.objects.link(ck_light)
        eye_app = cj["vr_eye"]
        eye_bl = Vector((eye_app[2], eye_app[0], eye_app[1]))
        ck_light.location = eye_bl + Vector((0.20, -0.22, 0.08))
        ck_light.hide_render = True

        cam_d = bpy.data.cameras.new("Cam")
        cam_d.sensor_width = 36.0
        cam_d.clip_start = 0.03
        cam = bpy.data.objects.new("Cam", cam_d)
        scene.collection.objects.link(cam)
        scene.camera = cam

        def shoot(loc, tgt, lens):
            cam_d.lens = lens
            cam.location = loc
            ve.look_at(cam, tgt)
            scene.render.resolution_x = 640
            scene.render.resolution_y = 360
            scene.render.film_transparent = False
            scene.render.image_settings.file_format = "PNG"
            tp = os.path.join(tempfile.gettempdir(), f"b5_proof_{cid}_{os.getpid()}.png")
            scene.render.filepath = tp
            bpy.ops.render.render(write_still=True)
            im = Image.open(tp).convert("RGB")
            try:
                os.remove(tp)
            except OSError:
                pass
            return im

        im_fl = shoot((c.x + span * 1.08, c.y + span * 1.00, c.z + sz.z * 0.42), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
        im_rr = shoot((c.x - span * 1.08, c.y - span * 1.00, c.z + sz.z * 0.46), (c.x, c.y, c.z - sz.z * 0.02), 50.0)

        vp = os.path.join(out_dir, "vorschau.webp")
        if os.path.isfile(vp):
            im_side = Image.open(vp).convert("RGB").resize((640, 360), Image.Resampling.LANCZOS)
        else:
            im_side = shoot((c.x, c.y - span * 2.26, lo_v.z + sz.z * 0.42), (c.x, c.y, lo_v.z + sz.z * 0.42), 75.0)

        for ob in ext_only_objs:
            ob.hide_render = True
        for ob in ck_only_objs:
            ob.hide_render = False
        ck_light.hide_render = False
        neig_rad = math.radians(float(cj.get("cockpitNeig", 3.5)))
        fov_v = math.radians(float(cj.get("cockpitFov", 68)))
        ck_lens = 20.25 / (2.0 * math.tan(fov_v * 0.5))
        ck_tgt = eye_bl + Vector((20.0, 0.0, -20.0 * math.tan(neig_rad)))
        im_ck = shoot(eye_bl, ck_tgt, ck_lens)

        rows.append((cid, meta["name"], eye_app, [im_fl, im_rr, im_side, im_ck]))
        print(f"  PROOF ROW READY ({dev}): {cid}", flush=True)

    # Assemble 4 columns x N rows high-res composite JPEG!
    W_T, H_T = 640, 360
    sheet = Image.new("RGB", (W_T * 4, H_T * len(rows)), (14, 16, 20))
    dr = ImageDraw.Draw(sheet)
    f_lbl = _font(17)
    for ri, (cid, nm, eye_app, ims) in enumerate(rows):
        y0 = ri * H_T
        labels = [
            f"{cid} ({nm}) | FRONT-3/4",
            "REAR-3/4",
            "STUDIO SIDE PREVIEW (vorschau.webp)",
            f"6-DOF VR COCKPIT (eye={eye_app})",
        ]
        for ci, (im, lbl) in enumerate(zip(ims, labels)):
            x0 = ci * W_T
            sheet.paste(im, (x0, y0))
            dr.rectangle([x0 + 6, y0 + 6, x0 + min(W_T - 8, 12 + len(lbl) * 10), y0 + 30], fill=(10, 12, 16))
            dr.text((x0 + 10, y0 + 8), lbl, font=f_lbl, fill=(242, 246, 252))

    os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
    sheet.save(proof_path, "JPEG", quality=92)
    print(f"COMPOSITE PROOF SAVED: {proof_path} ({sheet.size})", flush=True)


def main():
    args = parse_args()
    cfgs = _make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    if not args.only_proof:
        for k in keys:
            if k not in cfgs:
                raise SystemExit(f"Unknown car key: {k}")
            process_car(cfgs[k])
    if not args.skip_render and args.proof:
        render_composite_proof(keys, args.proof, samples=args.samples)
    print("IMPORT_V2169_B5_DONE", flush=True)


if __name__ == "__main__":
    main()
