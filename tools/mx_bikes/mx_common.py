#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Shared Blender 5.3 AAA MX Builder Library for OmegaSim:
  - Mesh seam welding & UV-delimited Collapse decimation (ZERO holes, smooth normals)
  - Authentic 9-part articulated Motocross Rider with sculpted 3D Peaked MX Helmet,
    Chinbar, Mirrored MX Goggles + Strap, and 3D Knee Brace / Boot Buckle details!
  - Bar-mounted CNC MX Lap-Timer / Telemetry Cockpit (`cockpit.bin` + `cockpit.json` v2)
    with `cockpitAusblenden` hiding ONLY `Rider_Head`, `Rider_Torso`, `Rider_Pelvis`
    so VR & 2D Cockpit riders see their gloved hands gripping live-steering bars + boots/knees!
  - OmegaSim float32 `auto.bin` + k16 `auto_perf.bin` + `auto.json` + `shadow.png` + `LIZENZ.txt`
  - Dark-studio 640x360 Cycles `vorschau.webp` / `vorschau_<livery>.webp` matching `superbike_v4`
  - 6-panel Cycles AAA Audit Contact Sheet (Front 3/4, Rear 3/4, Side Ortho, Naked Right 3/4,
    Alt Livery, and First-Person Helmet/VR Cockpit POV!)
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import bpy
import bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS_DIR = os.path.dirname(HERE)
REPO_DIR = os.path.dirname(TOOLS_DIR)
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from cb400_84 import spec as cb_spec
from cb400_84 import rider as cb_rider
from cb400_84.textures import RIDER_UV_TILES
import bin_kompakt
from blender import cycles_utils
from mx_bikes import mx_textures

SCRATCH_RAW = mx_textures.SCRATCH_RAW
RIDER_GLB = os.path.join(SCRATCH_RAW, "rider", "rider.glb")

# CRITICAL VR & 2D COCKPIT RULE: hide ONLY Rider_Head, Rider_Torso, Rider_Pelvis!
# Keep Rider_UpperArm_L/R, Rider_Forearm_L/R, Rider_Leg_L/R and live-steering bars VISIBLE!
MX_COCKPIT_HIDE_PARTS = ["Rider_Head", "Rider_Torso", "Rider_Pelvis"]


def to_bl(pt):
    return cb_spec.to_bl(pt)


def from_bl(v):
    return cb_spec.from_bl(v)


def _font(size, bold=False):
    return mx_textures._font_sans(size, bold=bold)


def weld_and_decimate_bm(bm, target_tris=None, weld_dist=0.0005, delimit_uv=False):
    """Weld split glTF seams BEFORE clean Collapse decimation (ZERO holes, ZERO spikes!)."""
    if len(bm.faces) == 0:
        return bm
    if weld_dist > 0.0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    n_tris = len(bm.faces)
    if target_tris is None or n_tris <= target_tris:
        return bm

    ratio = max(0.012, min(0.98, float(target_tris) / float(n_tris)))
    me = bpy.data.meshes.new("_tmp_mx_dec")
    bm.to_mesh(me)
    obj = bpy.data.objects.new("_tmp_mx_dec", me)
    bpy.context.scene.collection.objects.link(obj)
    mod = obj.modifiers.new("Dec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    if delimit_uv and me.uv_layers:
        mod.delimit = {"UV"}
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    me_ev = ev.to_mesh()
    out_bm = bmesh.new()
    out_bm.from_mesh(me_ev)
    ev.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(me, do_unlink=True)
    bm.free()

    # If hundreds of tiny disconnected bolts/nuts prevented Collapse from hitting target_tris,
    # prune only the smallest microscopic disconnected islands (< 18 mm bbox diag) smallest-first!
    if len(out_bm.faces) > int(target_tris * 1.18):
        out_bm.faces.ensure_lookup_table()
        vis = set()
        comps = []
        for f in out_bm.faces:
            if f.index in vis:
                continue
            st = [f]
            vis.add(f.index)
            c_faces = []
            while st:
                cur = st.pop()
                c_faces.append(cur)
                for v in cur.verts:
                    for lf in v.link_faces:
                        if lf.index not in vis:
                            vis.add(lf.index)
                            st.append(lf)
            xs = [v.co.x for cf in c_faces for v in cf.verts]
            ys = [v.co.y for cf in c_faces for v in cf.verts]
            zs = [v.co.z for cf in c_faces for v in cf.verts]
            diag = math.sqrt((max(xs) - min(xs)) ** 2 + (max(ys) - min(ys)) ** 2 + (max(zs) - min(zs)) ** 2)
            # Score by diagonal * sqrt(face_count) so tiny bolts AND thin 2-8 tri radiator slivers prune first,
            # while large multi-face structural parts (frame, 2T expansion chamber, crankcase, forks) are NEVER pruned!
            score = diag * math.sqrt(max(1, len(c_faces)))
            comps.append((score, diag, len(c_faces), c_faces))
        comps.sort(key=lambda t: t[0])
        cur_n = len(out_bm.faces)
        kill = []
        for _score, diag, nf, c_faces in comps:
            if cur_n <= target_tris:
                break
            if diag > 0.14 or (diag > 0.055 and nf > 28):
                continue
            kill.extend(c_faces)
            cur_n -= nf
        if kill:
            bmesh.ops.delete(out_bm, geom=kill, context="FACES")
        # Run a clean planar dissolve + 2nd Collapse pass if still above target
        # (e.g., dense chamfered cooling fins / radiator louvers / glTF chunk-split engine blocks!)
        if len(out_bm.faces) > int(target_tris * 1.10):
            if not delimit_uv:
                bmesh.ops.dissolve_limit(
                    out_bm, angle_limit=math.radians(8.5),
                    use_dissolve_boundaries=False,
                    verts=out_bm.verts, edges=out_bm.edges,
                )
            bmesh.ops.remove_doubles(out_bm, verts=out_bm.verts, dist=0.0012)
            bmesh.ops.triangulate(out_bm, faces=out_bm.faces)
            if len(out_bm.faces) > target_tris:
                r2 = max(0.04, min(0.95, float(target_tris) / float(len(out_bm.faces))))
                me2 = bpy.data.meshes.new("_tmp_mx_dec2")
                out_bm.to_mesh(me2)
                o2 = bpy.data.objects.new("_tmp_mx_dec2", me2)
                bpy.context.scene.collection.objects.link(o2)
                m2 = o2.modifiers.new("Dec2", "DECIMATE")
                m2.decimate_type = "COLLAPSE"
                m2.ratio = r2
                m2.use_collapse_triangulate = True
                if delimit_uv and me2.uv_layers:
                    m2.delimit = {"UV"}
                bpy.context.view_layer.update()
                ev2 = o2.evaluated_get(bpy.context.evaluated_depsgraph_get())
                me2_ev = ev2.to_mesh()
                bm2 = bmesh.new()
                bm2.from_mesh(me2_ev)
                ev2.to_mesh_clear()
                bpy.data.objects.remove(o2, do_unlink=True)
                bpy.data.meshes.remove(me2, do_unlink=True)
                out_bm.free()
                out_bm = bm2

    return out_bm


def append_bm_remapped(src_bm, dst_bm, dst_uv, uv_rect=(0.0, 0.0, 1.0, 1.0), wrap_uv=True):
    """Append `src_bm` into `dst_bm`, remapping its UVs cleanly into `uv_rect` (u0, v0, u1, v1)."""
    u0, v0, u1, v1 = uv_rect
    vmap = {v: dst_bm.verts.new(v.co) for v in src_bm.verts}
    src_uv = src_bm.loops.layers.uv.active
    for f in src_bm.faces:
        vs = [vmap[v] for v in f.verts]
        try:
            nf = dst_bm.faces.new(vs)
        except ValueError:
            continue
        for dlp, slp in zip(nf.loops, f.loops):
            if src_uv is not None:
                su, sv = float(slp[src_uv].uv.x), float(slp[src_uv].uv.y)
                if wrap_uv:
                    su = su % 1.0 if (su < 0.0 or su > 1.0) else su
                    sv = sv % 1.0 if (sv < 0.0 or sv > 1.0) else sv
                else:
                    su = cb_spec.clamp(su, 0.002, 0.998)
                    sv = cb_spec.clamp(sv, 0.002, 0.998)
            else:
                ox, oy, oz = from_bl(dlp.vert.co)
                su = (oz * 3.0) % 1.0
                sv = (oy * 3.0) % 1.0
            dlp[dst_uv].uv = (u0 + (u1 - u0) * su, v0 + (v1 - v0) * sv)


def finalize_mesh(bm, name, mat, tex, rolle="anbau", licht=None, cockpit_hide=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = cb_spec.link_obj(name, me, mat=mat, smooth=True)
    return cb_spec.tag_obj(obj, tex, name=name, gruppe="auto", rolle=rolle, licht=licht, cockpit_hide=cockpit_hide)


def compute_norm_from_wheels(pf_raw, pr_raw, rot_z_rad, target_wb):
    """Normalize any MX bike into OmegaSim Blender space (-X Left, +Y Front, +Z Up),
    both knobby tires touching Z=0.000, centered X=0.000, exact `target_wb` wheelbase."""
    m_rot = Matrix.Rotation(rot_z_rad, 4, "Z")
    pf = np.array([list(m_rot @ Vector(p)) for p in pf_raw], dtype=np.float64)
    pr = np.array([list(m_rot @ Vector(p)) for p in pr_raw], dtype=np.float64)

    yf = 0.5 * (pf[:, 1].min() + pf[:, 1].max())
    yr = 0.5 * (pr[:, 1].min() + pr[:, 1].max())
    raw_wb = yf - yr
    scale = target_wb / raw_wb
    raw_xc = 0.5 * (0.5 * (pf[:, 0].min() + pf[:, 0].max()) + 0.5 * (pr[:, 0].min() + pr[:, 0].max()))
    raw_ymid = 0.5 * (yf + yr)
    zf_bot = pf[:, 2].min()
    zr_bot = pr[:, 2].min()
    pitch = math.atan2(zf_bot - zr_bot, raw_wb)
    m_pitch = Matrix.Rotation(-pitch, 4, "X")
    z_floor = 0.5 * (
        (m_pitch @ Vector((0.0, yf - raw_ymid, zf_bot))).z
        + (m_pitch @ Vector((0.0, yr - raw_ymid, zr_bot))).z
    )
    return (
        Matrix.Scale(scale, 4)
        @ Matrix.Translation((0.0, 0.0, -z_floor))
        @ m_pitch
        @ Matrix.Translation((-raw_xc, -raw_ymid, 0.0))
        @ m_rot
    )


def build_materials(paint_path, metal_path, rider_path, name_pfx="MX"):
    mats = {}

    def _mk(name, path, met=0.0, rough=0.30, coat=0.0, spec_ior=0.5, emis=0.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        ti = nt.nodes.new("ShaderNodeTexImage")
        ti.image = bpy.data.images.load(path, check_existing=True)
        nt.links.new(ti.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Metallic"].default_value = met
        bsdf.inputs["Roughness"].default_value = rough
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = spec_ior
        if "Coat Weight" in bsdf.inputs and coat > 0.0:
            bsdf.inputs["Coat Weight"].default_value = coat
            bsdf.inputs["Coat Roughness"].default_value = 0.08
        if emis > 0.0 and "Emission Color" in bsdf.inputs:
            nt.links.new(ti.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emis
        return m

    mats["paint"]  = _mk(f"{name_pfx}_PaintMat",  paint_path, met=0.05, rough=0.22, coat=0.82)
    mats["metal"]  = _mk(f"{name_pfx}_MetalMat",  metal_path, met=0.68, rough=0.28, coat=0.15)
    mats["dark"]   = _mk(f"{name_pfx}_DarkMat",   metal_path, met=0.08, rough=0.52, coat=0.12)
    mats["wheel"]  = _mk(f"{name_pfx}_WheelMat",  metal_path, met=0.18, rough=0.62, coat=0.05)
    mats["rider"]  = _mk(f"{name_pfx}_RiderMat",  rider_path, met=0.04, rough=0.48, coat=0.20)

    vr_atlas = os.path.join(REPO_DIR, "img", "autos", "vr_cockpit_atlas.webp")
    mats["gauges"] = _mk(f"{name_pfx}_LivePodMat", vr_atlas, met=0.04, rough=0.14, emis=1.4) if os.path.isfile(vr_atlas) else mats["dark"]
    return mats


def set_paint_image(mats, path):
    for n in mats["paint"].node_tree.nodes:
        if n.type == "TEX_IMAGE":
            n.image = bpy.data.images.load(path, check_existing=True)


# =============================================================================
# 2. SCULPTED 3D MX HELMET PEAK + CHINBAR + MIRRORED GOGGLES + KNEE BRACES
# =============================================================================
def _add_uv_grid(bm, uv_l, grid_pts_os, uv_rect, flip_n=False):
    """Build a smooth double-sided or single-sided quad surface from a 2D grid of OmegaSim points."""
    u0, v0, u1, v1 = uv_rect
    ny = len(grid_pts_os)
    nx = len(grid_pts_os[0])
    verts = [[bm.verts.new(to_bl(p)) for p in row] for row in grid_pts_os]
    for j in range(ny - 1):
        tv0, tv1 = j / float(ny - 1), (j + 1) / float(ny - 1)
        for i in range(nx - 1):
            tu0, tu1 = i / float(nx - 1), (i + 1) / float(nx - 1)
            quad = (verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i])
            if flip_n:
                quad = quad[::-1]
            try:
                f = bm.faces.new(quad)
            except ValueError:
                continue
            uvs = ((tu0, tv0), (tu1, tv0), (tu1, tv1), (tu0, tv1))
            if flip_n:
                uvs = uvs[::-1]
            for lp, (tu, tv) in zip(f.loops, uvs):
                lp[uv_l].uv = (u0 + (u1 - u0) * tu, v0 + (v1 - v0) * tv)


def _add_thick_shell(bm, uv_l, top_grid, bot_grid, uv_rect):
    """Create a watertight beveled 3D curved shell between `top_grid` and `bot_grid` (zero zero-thickness planes!)."""
    u0, v0, u1, v1 = uv_rect
    ny, nx = len(top_grid), len(top_grid[0])
    tv = [[bm.verts.new(to_bl(p)) for p in row] for row in top_grid]
    bv = [[bm.verts.new(to_bl(p)) for p in row] for row in bot_grid]

    def _f(vs, tu, tv_c):
        try:
            f = bm.faces.new(vs)
            for lp in f.loops:
                lp[uv_l].uv = (u0 + (u1 - u0) * tu, v0 + (v1 - v0) * tv_c)
        except ValueError:
            pass

    for j in range(ny - 1):
        v_a, v_b = j / float(ny - 1), (j + 1) / float(ny - 1)
        for i in range(nx - 1):
            u_a, u_b = i / float(nx - 1), (i + 1) / float(nx - 1)
            for quad, uvs in (
                ((tv[j][i], tv[j][i + 1], tv[j + 1][i + 1], tv[j + 1][i]), ((u_a, v_a), (u_b, v_a), (u_b, v_b), (u_a, v_b))),
                ((bv[j][i], bv[j + 1][i], bv[j + 1][i + 1], bv[j][i + 1]), ((u_a, v_a), (u_a, v_b), (u_b, v_b), (u_b, v_a))),
            ):
                try:
                    f = bm.faces.new(quad)
                    for lp, (tu, tc) in zip(f.loops, uvs):
                        lp[uv_l].uv = (u0 + (u1 - u0) * tu, v0 + (v1 - v0) * tc)
                except ValueError:
                    pass
    # Stitch all 4 perimeter edges watertight!
    for i in range(nx - 1):
        u_m = (i + 0.5) / float(nx - 1)
        _f((tv[0][i], bv[0][i], bv[0][i + 1], tv[0][i + 1]), u_m, 0.05)
        _f((tv[ny - 1][i + 1], bv[ny - 1][i + 1], bv[ny - 1][i], tv[ny - 1][i]), u_m, 0.95)
    for j in range(ny - 1):
        v_m = (j + 0.5) / float(ny - 1)
        _f((tv[j + 1][0], bv[j + 1][0], bv[j][0], tv[j][0]), 0.05, v_m)
        _f((tv[j][nx - 1], bv[j][nx - 1], bv[j + 1][nx - 1], tv[j + 1][nx - 1]), 0.95, v_m)


def _upgrade_mx_helmet(head_obj, eye_os):
    """Sculpt authentic 3D MX helmet roost visor peak, angular extended MX chinbar,
    mirrored wrap-around MX goggles + woven goggle strap directly onto `Rider_Head`!"""
    bm = bmesh.new()
    bm.from_mesh(head_obj.data)
    uv_l = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")

    # Measure exact helmet shell bounds in OmegaSim space
    pts = np.array([from_bl(v.co) for v in bm.verts], dtype=np.float64)
    cx = 0.0
    y_top = float(pts[:, 1].max())
    y_bot = float(pts[:, 1].min())
    z_front = float(pts[:, 2].max())
    z_back = float(pts[:, 2].min())
    z_mid = 0.5 * (z_front + z_back)
    eye_y = float(eye_os[1])
    hx_half = 0.5 * float(pts[:, 0].max() - pts[:, 0].min())

    # 1. Sculpted Sleek Curved MX Roost Visor Peak (24 lateral segs x 8 depth segs, sleek Shoei/Fox sweep!)
    top_g, bot_g = [], []
    nx, ny = 24, 8
    for j in range(ny):
        t = j / float(ny - 1)  # 0 = rear brow attachment -> 1 = front roost tip
        z_p = (z_mid - 0.005) + t * (z_front - z_mid + 0.098)
        y_center = (y_top - 0.008) - 0.008 * t - 0.036 * (t ** 2)
        w_half = (hx_half * 0.94) * (1.0 - 0.36 * (t ** 1.35))
        arch_h = 0.052 * (1.0 - 0.45 * t)
        thick = 0.0065 * (1.0 - 0.40 * t)
        row_t, row_b = [], []
        for i in range(nx):
            s = -1.0 + 2.0 * i / float(nx - 1)
            x_p = cx + s * w_half
            ridge = 0.007 * math.exp(-((s / 0.28) ** 2)) * (0.4 + 0.6 * t)
            drop = arch_h * (s * s)
            z_sweep = -0.044 * (s * s) * (1.0 - 0.32 * t)
            row_t.append((x_p, y_center - drop + ridge, z_p + z_sweep))
            row_b.append((x_p, y_center - drop + ridge - thick, z_p + z_sweep - 0.002))
        top_g.append(row_t)
        bot_g.append(row_b)
    _add_thick_shell(bm, uv_l, top_g, bot_g, mx_textures.MX_EXTRA_UV["peak"])

    # 2. Smoothly Integrated V-Tapered Carbon MX Chinbar & Mouth Guard (sleek Supertech M10 / Shoei VFX-EVO snout!)
    chin_t, chin_b = [], []
    nx_c, ny_c = 22, 6
    for j in range(ny_c):
        t = j / float(ny_c - 1)  # 0 = lower jawline -> 1 = upper nose rim below goggles
        y_c = (y_bot + 0.032) + t * (eye_y - 0.034 - (y_bot + 0.032))
        z_protrude = (z_front + 0.012) - 0.014 * t
        row_o, row_i = [], []
        for i in range(nx_c):
            s = -1.0 + 2.0 * i / float(nx_c - 1)
            ang = s * math.radians(82.0)
            rad_x = (hx_half * 0.94) * (1.0 - 0.14 * (1.0 - t))
            x_c = cx + math.sin(ang) * rad_x
            # Sleek tapered V-chin snout: smoothly angled upward along lower jaw, blending cleanly into cheek pads!
            snout = 0.022 * (max(0.0, math.cos(ang)) ** 2.8) * (0.65 + 0.35 * t)
            z_c = (z_mid + 0.005) + math.cos(ang) * (z_protrude - z_mid - 0.005) + snout
            y_lift = 0.022 * (max(0.0, math.cos(ang)) ** 1.5) * (1.0 - t)
            row_o.append((x_c, y_c + y_lift, z_c))
            row_i.append((x_c * 0.88, y_c + y_lift + 0.004, z_c - 0.012))
        chin_t.append(row_o)
        chin_b.append(row_i)
    _add_thick_shell(bm, uv_l, chin_t, chin_b, mx_textures.MX_EXTRA_UV["brace"])

    # 3. Sculpted Flush Wrap-Around MX Goggles (Frame + Mirrored Iridium Lens + Woven Elastic Strap!)
    gog_o, gog_i = [], []
    nx_g, ny_g = 24, 5
    for j in range(ny_g):
        v = -1.0 + 2.0 * j / float(ny_g - 1)
        row_o, row_i = [], []
        for i in range(nx_g):
            s = -1.0 + 2.0 * i / float(nx_g - 1)
            ang = s * math.radians(52.0)
            nose_notch = 0.010 * math.exp(-((s / 0.22) ** 2)) * max(0.0, -v)
            yg = eye_y + v * 0.032 + nose_notch
            rx = hx_half * 0.90
            xg = cx + math.sin(ang) * rx
            zg = z_mid + 0.018 + math.cos(ang) * (z_front - z_mid - 0.016) + 0.004
            row_o.append((xg, yg, zg + 0.008))
            row_i.append((xg * 0.94, yg, zg - 0.012))
        gog_o.append(row_o)
        gog_i.append(row_i)
    _add_thick_shell(bm, uv_l, gog_o, gog_i, mx_textures.MX_EXTRA_UV["strap"])

    # 3b. Curved Mirrored Iridium MX Goggle Lens seated cleanly inside the frame!
    lens_o, lens_i = [], []
    for j in range(5):
        v = -1.0 + 2.0 * j / 4.0
        ro, ri = [], []
        for i in range(20):
            s = -1.0 + 2.0 * i / 19.0
            ang = s * math.radians(46.0)
            nose_notch = 0.008 * math.exp(-((s / 0.22) ** 2)) * max(0.0, -v)
            yg = eye_y + v * 0.024 + nose_notch
            rx = hx_half * 0.88
            xg = cx + math.sin(ang) * rx
            zg = z_mid + 0.018 + math.cos(ang) * (z_front - z_mid - 0.010) + 0.010
            ro.append((xg, yg, zg))
            ri.append((xg * 0.96, yg, zg - 0.004))
        lens_o.append(ro)
        lens_i.append(ri)
    _add_thick_shell(bm, uv_l, lens_o, lens_i, mx_textures.MX_EXTRA_UV["lens"])

    # 3c. Woven Elastic Goggle Strap encircling the back & sides of the helmet shell!
    st_o, st_i = [], []
    segs_s = 28
    for j, dy in enumerate((-0.020, 0.0, 0.020)):
        ro, ri = [], []
        for i in range(segs_s):
            # Sweep around the rear of the helmet from +50 deg to +310 deg
            a = math.radians(48.0 + (264.0 * i / float(segs_s - 1)))
            rx = hx_half * 1.035
            rz = 0.5 * (z_front - z_back) * 1.035
            xs = cx + math.sin(a) * rx
            zs = z_mid + math.cos(a) * rz
            ys = eye_y + dy - 0.008 * max(0.0, -math.cos(a))
            ro.append((xs, ys, zs))
            ri.append((xs * 0.96, ys, z_mid + (zs - z_mid) * 0.96))
        st_o.append(ro)
        st_i.append(ri)
    _add_thick_shell(bm, uv_l, st_o, st_i, mx_textures.MX_EXTRA_UV["strap"])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(head_obj.data)
    bm.free()
    head_obj.data.polygons.foreach_set("use_smooth", [True] * len(head_obj.data.polygons))
    head_obj.data.update()


def _add_mx_knee_brace_detail(leg_obj, knee_os, side_sgn):
    """Add sculpted carbon-fiber MX knee brace shells & upper boot cuff shin guards to `Rider_Leg_L/R`."""
    bm = bmesh.new()
    bm.from_mesh(leg_obj.data)
    uv_l = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")
    kx, ky, kz = knee_os
    # Molded carbon knee cup & side hinge struts hugging outer/front knee
    cb_spec.add_box(bm, uv_l, (kx + side_sgn * 0.048, ky, kz + 0.015), (0.014, 0.088, 0.064),
                    rot_deg=(0, side_sgn * 12, 0), bevel=0.004, uv_rect=mx_textures.MX_EXTRA_UV["brace"])
    cb_spec.add_box(bm, uv_l, (kx + side_sgn * 0.012, ky + 0.005, kz + 0.062), (0.062, 0.082, 0.018),
                    rot_deg=(-14, 0, 0), bevel=0.005, uv_rect=mx_textures.MX_EXTRA_UV["brace"])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(leg_obj.data)
    bm.free()
    leg_obj.data.polygons.foreach_set("use_smooth", [True] * len(leg_obj.data.polygons))
    leg_obj.data.update()


def build_mx_rider(mats, tex_rider, pose_cfg):
    """Build the 9-part articulated Motocross Rider posed in authentic upright MX attack stance
    with sculpted 3D peaked MX helmet + mirrored goggles + knee braces!"""
    # Point cb_spec.RIDER_GLB temporarily to our freshly downloaded CC BY 4.0 rider.glb
    orig_glb = cb_spec.RIDER_GLB
    cb_spec.RIDER_GLB = RIDER_GLB
    try:
        rider_objs, pivots = cb_rider.build_rider_custom(
            mats,
            tex_rider=tex_rider,
            pose_cfg=pose_cfg,
            uv_tiles=RIDER_UV_TILES,
        )
    finally:
        cb_spec.RIDER_GLB = orig_glb

    # Upgrade Rider_Head with sculpted 3D MX helmet peak, chinbar & goggles + strap!
    head_obj = next((o for o in rider_objs if o.name == "Rider_Head"), None)
    if head_obj is not None:
        _upgrade_mx_helmet(head_obj, pivots["vr_eye"])

    # Add subtle 3D carbon MX knee-brace hinge cups onto knees
    for lname, hip_k, sgn in (("Rider_Leg_L", "hipL", 1.0), ("Rider_Leg_R", "hipR", -1.0)):
        lobj = next((o for o in rider_objs if o.name == lname), None)
        if lobj is not None:
            pts = np.array([from_bl(v.co) for v in lobj.data.vertices])
            # Front-most knee region (highest Z on leg mesh!)
            kz_max = float(pts[:, 2].max())
            kpts = pts[pts[:, 2] > kz_max - 0.05]
            if len(kpts) > 5:
                knee_c = (float(kpts[:, 0].mean()), float(kpts[:, 1].mean()), kz_max - 0.03)
                _add_mx_knee_brace_detail(lobj, knee_c, sgn)

    # Clean UV-delimited decimation so total auto.bin sits cleanly in 35k-48k tris!
    rider_caps = {
        "Rider_Torso":      2000,
        "Rider_Leg_L":      1900,
        "Rider_Leg_R":      1900,
        "Rider_Head":       2200,  # generous budget for sculpted MX peak + chinbar + goggles!
        "Rider_UpperArm_L":  480,
        "Rider_UpperArm_R":  480,
        "Rider_Forearm_L":   720,
        "Rider_Forearm_R":   720,
    }
    for obj in rider_objs:
        # Override cockpit_hide tag so ONLY Head/Torso/Pelvis are hidden!
        obj["os_cockpit_hide"] = (obj.name in MX_COCKPIT_HIDE_PARTS)
        cap = rider_caps.get(obj.name)
        if cap is None:
            continue
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm = weld_and_decimate_bm(bm, target_tris=cap, weld_dist=0.00035, delimit_uv=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()

    return rider_objs, pivots


# =============================================================================
# 3. BAR-MOUNTED MX VR & 2D COCKPIT (`cockpit.bin` + `cockpit.json` v2)
# =============================================================================
def _build_rider_quad(name, center_os, width, height, tilt_x_deg, mat, tex, uv_rect, gruppe="lenkrad", rolle="cockpit_emissive"):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rx = math.radians(tilt_x_deg)
    cx, cy, cz = center_os

    def _xf(px, py):
        x_os = -px
        y1 = py * math.cos(rx)
        z1 = py * math.sin(rx)
        return bm.verts.new(to_bl((cx + x_os, cy + y1, cz + z1)))

    nx, ny = 4, 2
    grid = []
    for iy in range(ny + 1):
        tv = iy / float(ny)
        py = (tv - 0.5) * height
        row = []
        for ix in range(nx + 1):
            tu = ix / float(nx)
            px = (tu - 0.5) * width
            row.append((_xf(px, py), tu, tv))
        grid.append(row)

    u0, v0, u1, v1 = uv_rect
    for iy in range(ny):
        for ix in range(nx):
            a, ua, va = grid[iy][ix]
            b, ub, vb = grid[iy][ix + 1]
            c, uc, vc = grid[iy + 1][ix + 1]
            d, ud, vd = grid[iy + 1][ix]
            f = bm.faces.new((a, b, c, d))
            bm.normal_update()
            if f.normal.y > 0.0:
                bmesh.ops.reverse_faces(bm, faces=[f])
            uvm = {a: (ua, va), b: (ub, vb), c: (uc, vc), d: (ud, vd)}
            for lp in f.loops:
                tu, tv = uvm[lp.vert]
                lp[uv].uv = cb_spec.uv_box(u0, v0, u1, v1, tu, tv)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = cb_spec.link_obj(name, me, mat=mat, smooth=False)
    return cb_spec.tag_obj(obj, tex, name=name, gruppe=gruppe, rolle=rolle)


def build_and_export_mx_cockpit(out_dir, style_id, mats, metal_tex, metrics, vr_eye, carbon_uv, alu_uv):
    """Build a compact CNC billet aluminum & carbon bar-mounted MX Lap-Timer / Telemetry Pod
    that steers 100% in sync with the live MX handlebars (`gruppe='lenkrad'`, exact steer axis!),
    while keeping `Rider_UpperArm_L/R`, `Rider_Forearm_L/R`, `Rider_Leg_L/R` & all MX bars visible!"""
    sh = metrics["steerHead"]
    grip = metrics["gripL"]
    rake_deg = float(metrics["rakeDeg"])

    # Position the compact MX Factory Lap-Timer / Shift-LED Pod cleanly on the front bar clamp
    # slightly forward & above the handlebar crossbar center so it NEVER clips the barpad!
    pod_y = float(grip[1]) + 0.018
    pod_z = float(grip[2]) + 0.095
    pod_tilt = 34.0  # tilted nicely back toward rider's helmet-goggle eyes!

    bm_pod = bmesh.new()
    uv_pod = bm_pod.loops.layers.uv.new("UVMap")
    # Rugged beveled carbon/CNC MX lap-timer housing (92mm x 50mm x 18mm)
    cb_spec.add_box(bm_pod, uv_pod, (0.0, pod_y, pod_z), (0.092, 0.050, 0.018),
                    rot_deg=(-pod_tilt, 0, 0), bevel=0.004, uv_rect=carbon_uv)
    # Billet CNC anodized clamping stem & twin M6 bolts tying into the bar clamp
    cb_spec.add_box(bm_pod, uv_pod, (0.0, pod_y - 0.024, pod_z - 0.014), (0.054, 0.028, 0.020),
                    rot_deg=(-18, 0, 0), bevel=0.003, uv_rect=alu_uv)
    for sx in (-0.024, 0.024):
        cb_spec.add_cylinder_x(bm_pod, uv_pod, (sx, pod_y - 0.032, pod_z - 0.018), 0.007, 0.014, segs=16, uv_rect=alu_uv)
    # Molded protective perimeter bezel lips (4 beveled edges around LCD screen)
    rad = math.radians(pod_tilt)
    ny_up, nz_up = math.cos(rad), math.sin(rad)
    ny_bk, nz_bk = math.sin(rad), -math.cos(rad)
    for dy_l in (-0.022, 0.022):
        cb_spec.add_box(
            bm_pod, uv_pod,
            (0.0, pod_y + dy_l * ny_up + 0.010 * ny_bk, pod_z + dy_l * nz_up + 0.010 * nz_bk),
            (0.090, 0.006, 0.006), rot_deg=(-pod_tilt, 0, 0), bevel=0.0015, uv_rect=alu_uv,
        )
    for dx_l in (-0.043, 0.043):
        cb_spec.add_box(
            bm_pod, uv_pod,
            (dx_l, pod_y + 0.010 * ny_bk, pod_z + 0.010 * nz_bk),
            (0.006, 0.048, 0.006), rot_deg=(-pod_tilt, 0, 0), bevel=0.0015, uv_rect=alu_uv,
        )
    bmesh.ops.recalc_face_normals(bm_pod, faces=bm_pod.faces)
    me_p = bpy.data.meshes.new("INT_MX_LapPod")
    bm_pod.to_mesh(me_p)
    bm_pod.free()
    obj_pod = cb_spec.link_obj("INT_MX_LapPod", me_p, mat=mats["dark"], smooth=True)
    cb_spec.tag_obj(obj_pod, metal_tex, name="INT_MX_LapPod", gruppe="lenkrad", rolle="cockpit")

    # Live emissive LCD telemetry screen seated 10.5 mm toward rider from pod center
    obj_lcd = _build_rider_quad(
        "INT_LiveDash",
        center_os=(0.0, pod_y + 0.0105 * ny_bk, pod_z + 0.0105 * nz_bk),
        width=0.078, height=0.036, tilt_x_deg=pod_tilt,
        mat=mats["gauges"], tex="", uv_rect=(0.254, 0.254, 0.496, 0.496),
        gruppe="lenkrad", rolle="cockpit_emissive",
    )

    ck_objs = [obj_pod, obj_lcd]

    # Export cockpit.bin & cockpit.json v2 (k16 compressed)
    verts_list, idx_list, teile = [], [], []
    e0, i0 = 0, 0
    deps = bpy.context.evaluated_depsgraph_get()
    for obj in ck_objs:
        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.normal_update()
        uv_l = bm.loops.layers.uv.active
        vmap, gv, gi = {}, [], []
        for f in bm.faces:
            if len(f.loops) != 3:
                continue
            tri = []
            for lp in f.loops:
                ox, oy, oz = from_bl(lp.vert.co)
                nx, ny, nz = from_bl(lp.vert.normal)
                nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                nx, ny, nz = nx / nl, ny / nl, nz / nl
                u, v = (lp[uv_l].uv.x, 1.0 - lp[uv_l].uv.y) if uv_l else (0.5, 0.5)
                key = (int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                       int(round(nx * 200)), int(round(ny * 200)), int(round(nz * 200)),
                       int(round(u * 2000)), int(round(v * 2000)))
                vi = vmap.get(key)
                if vi is None:
                    vi = len(gv)
                    vmap[key] = vi
                    gv.append((ox, oy, oz, nx, ny, nz, u, v))
                tri.append(vi)
            if tri[0] != tri[1] and tri[1] != tri[2] and tri[0] != tri[2]:
                gi.extend(tri)
        bm.free()
        ev.to_mesh_clear()
        av = np.asarray(gv, dtype="<f4")
        ai = np.asarray(gi, dtype="<u2")
        verts_list.append(av)
        idx_list.append(ai)
        pname = obj.get("os_name", obj.name)
        tex = obj.get("os_tex", "")
        rolle = obj.get("os_rolle", "cockpit")
        part = {
            "name": pname,
            "gruppe": obj.get("os_gruppe", "lenkrad"),
            "rolle": rolle,
            "ecke0": int(e0), "ecken": int(len(av)),
            "index0": int(i0), "indizes": int(len(ai)),
            "rough": 0.12 if rolle == "cockpit_emissive" else 0.28,
            "metal": 0.12 if rolle == "cockpit_emissive" else 0.55,
        }
        if tex:
            part["tex"] = tex
        teile.append(part)
        e0 += len(av)
        i0 += len(ai)

    V = np.concatenate(verts_list, axis=0)
    I = np.concatenate(idx_list, axis=0)
    with open(os.path.join(out_dir, "cockpit.bin"), "wb") as f:
        f.write(V.tobytes())
        f.write(I.tobytes())

    eye_clean = [round(float(vr_eye[0]), 4), round(float(vr_eye[1]), 4), round(float(vr_eye[2]), 4)]
    meta = {
        "version": 2,
        "style": style_id,
        "atlas": "img/autos/vr_cockpit_atlas.webp",
        "vr_eye": eye_clean,
        "auge": eye_clean,
        "cockpitFov": 76,
        "cockpitNeig": 13.0,
        "cockpitAusblenden": list(MX_COCKPIT_HIDE_PARTS),
        "ausblenden": list(MX_COCKPIT_HIDE_PARTS),
        "vr_cut": [0.0, 0.0, 0.0, 0.0],
        "hide_old_interior": False,
        "lenkrad": {
            "pivot": [round(float(sh[0]), 4), round(float(sh[1]), 4), round(float(sh[2]), 4)],
            "tilt_deg": round(-(90.0 + rake_deg), 2),
            "faktor": -1.0,
        },
        "ecken": int(len(V)),
        "indizes": int(len(I)),
        "indexAb": int(V.nbytes),
        "schritt": 32,
        "teile": teile,
    }
    with open(os.path.join(out_dir, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    bin_kompakt.ordner_cockpit(out_dir, zurueck=False)
    print(f"  COCKPIT EXPORT ({style_id}): {len(V)} verts, {len(I)//3} tris, vr_eye={eye_clean} [k16]")
    return ck_objs


# =============================================================================
# 4. OMEGASIM EXPORT (`auto.bin`, `auto_perf.bin`, `auto.json`, `shadow.png`, `LIZENZ.txt`)
# =============================================================================
def pack_objs(objs, perf_ratio=1.0):
    deps = bpy.context.evaluated_depsgraph_get()
    v_chunks, i_chunks, teile = [], [], []
    e0, i0 = 0, 0
    for obj in objs:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        ev.to_mesh_clear()

        if perf_ratio < 0.999 and len(bm.faces) > 160:
            tgt = max(120, int(round(len(bm.faces) * perf_ratio)))
            is_paint = (obj.get("os_rolle") == "karosserie" or obj.name.startswith("Rider_"))
            bm = weld_and_decimate_bm(
                bm, target_tris=tgt,
                weld_dist=0.0008 if is_paint else 0.0022,
                delimit_uv=is_paint,
            )
            bmesh.ops.triangulate(bm, faces=bm.faces)

        bm.normal_update()
        uv_l = bm.loops.layers.uv.active
        vmap, gv, gi = {}, [], []
        for f in bm.faces:
            if len(f.loops) != 3:
                continue
            tri = []
            for lp in f.loops:
                ox, oy, oz = from_bl(lp.vert.co)
                nx, ny, nz = from_bl(lp.vert.normal)
                nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                nx, ny, nz = nx / nl, ny / nl, nz / nl
                u, v = (lp[uv_l].uv.x, 1.0 - lp[uv_l].uv.y) if uv_l else (0.5, 0.5)
                key = (int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                       int(round(nx * 180)), int(round(ny * 180)), int(round(nz * 180)),
                       int(round(u * 2000)), int(round(v * 2000)))
                vi = vmap.get(key)
                if vi is None:
                    vi = len(gv)
                    vmap[key] = vi
                    gv.append((ox, oy, oz, nx, ny, nz, u, v))
                tri.append(vi)
            if tri[0] != tri[1] and tri[1] != tri[2] and tri[0] != tri[2]:
                gi.extend(tri)
        bm.free()

        if not gv or not gi:
            continue
        assert len(gv) < 60000, f"Part {obj.name} exceeded 60k uint16 limit ({len(gv)})!"
        av = np.asarray(gv, dtype="<f4")
        ai = np.asarray(gi, dtype="<u2")
        v_chunks.append(av)
        i_chunks.append(ai)
        part = {
            "name": obj.get("os_name", obj.name),
            "rolle": obj.get("os_rolle", "anbau"),
            "gruppe": obj.get("os_gruppe", "auto"),
            "tex": obj.get("os_tex", ""),
            "ecke0": int(e0), "ecken": int(len(av)),
            "index0": int(i0), "indizes": int(len(ai)),
        }
        if obj.get("os_licht"):
            part["licht"] = obj.get("os_licht")
        teile.append(part)
        e0 += len(av)
        i0 += len(ai)
    return np.concatenate(v_chunks, axis=0), np.concatenate(i_chunks, axis=0), teile


def export_mx_omegasim(out_dir, spec_cfg, all_objs, metrics, rider_pivots, lizenz_text):
    os.makedirs(out_dir, exist_ok=True)
    Ef, If, tf = pack_objs(all_objs, perf_ratio=1.0)
    tris_full = len(If) // 3
    print(f"  EXPORT {spec_cfg['id']} (auto): {len(Ef)} verts, {tris_full} tris, {len(tf)} parts")
    for p in tf:
        print(f"    PART {p['name']:24s} rolle={p['rolle']:12s} v={p['ecken']:5d} t={p['indizes']//3:5d} tex={p['tex']}")
    assert 30000 <= tris_full <= 50000, f"{spec_cfg['id']} auto.bin tris {tris_full} outside [30k..50k] target!"

    # Mobile/Performance auto_perf.bin targeting ~15,800 tris (cleanly inside 14k..18k!)
    perf_ratio = min(0.42, 15200.0 / max(1.0, float(tris_full)))
    Ep, Ip, tp = pack_objs(all_objs, perf_ratio=perf_ratio)
    tris_perf = len(Ip) // 3
    if tris_perf > 18000:
        perf_ratio2 = perf_ratio * (15800.0 / float(tris_perf))
        Ep, Ip, tp = pack_objs(all_objs, perf_ratio=perf_ratio2)
        tris_perf = len(Ip) // 3
    print(f"  EXPORT {spec_cfg['id']} (auto_perf): {len(Ep)} verts, {tris_perf} tris, {len(tp)} parts [k16]")
    assert tris_perf <= 18500, f"{spec_cfg['id']} auto_perf.bin exceeded 18.5k tris: {tris_perf}!"

    with open(os.path.join(out_dir, "auto.bin"), "wb") as f:
        f.write(Ef.tobytes())
        f.write(If.tobytes())
    with open(os.path.join(out_dir, "auto_perf.bin"), "wb") as f:
        f.write(Ep.tobytes())
        f.write(Ip.tobytes())

    tot_len = round(float(Ef[:, 2].max() - Ef[:, 2].min()), 4)
    tot_width = round(float(Ef[:, 0].max() - Ef[:, 0].min()), 4)
    tot_h = round(float(Ef[:, 1].max() - Ef[:, 1].min()), 4)
    wb = round(float(metrics["frontAxle"][2] - metrics["rearAxle"][2]), 4)

    physik = {
        "masse": spec_cfg["masse_total"],
        "schwerpunktHoehe": 0.62,
        "radstand": wb,
        "a": round(float(metrics["frontAxle"][2]), 4),
        "b": round(float(-metrics["rearAxle"][2]), 4),
        "vorderachse": round(float(metrics["frontAxle"][2]), 4),
        "hinterachse": round(float(metrics["rearAxle"][2]), 4),
        "laenge": tot_len,
        "breite": tot_width,
        "hoehe": tot_h,
        "massenVerteilung": 0.48,
        "lenkGrad": round(float(metrics["rakeDeg"]), 2),
        "bremsVorn": 0.72,
        "cx": 0.64,
        "stirnflaeche": 0.74,
        "auftriebVorn": 0.0,
        "auftriebHinten": 0.0,
        "fluegelVorn": 0.0,
        "fluegelHinten": 0.0,
        "leerlauf": spec_cfg["leerlauf"],
        "begrenzer": spec_cfg["begrenzer"],
        "reifen": {
            "vorn":   {"radius": round(float(metrics["front_r"]), 4), "breite": round(float(metrics["front_w"]), 4), "spur": 0.0, "bodenfreiheit": 0.0, "mu": 1.18},
            "hinten": {"radius": round(float(metrics["rear_r"]), 4),  "breite": round(float(metrics["rear_w"]), 4),  "spur": 0.0, "bodenfreiheit": 0.0, "mu": 1.26},
        },
        "gefedert": round(spec_cfg["masse_total"] - 24.0, 1),
        "feder": {
            "vorn":   {"k": 9200.0, "druck": 950.0, "zug": 1450.0, "weg": 0.305, "stab": 0.0},
            "hinten": {"k": 11500.0, "druck": 1150.0, "zug": 1750.0, "weg": 0.300, "stab": 0.0},
        },
    }

    pfx = spec_cfg["pfx"]
    fork_parts = [p["name"] for p in tf if p["name"].startswith(f"{pfx}_FrontFork_")]
    swing_parts = [p["name"] for p in tf if p["name"].startswith(f"{pfx}_Swingarm")]

    moto_rig = {
        "motocross":     True,
        "rakeDeg":       round(float(metrics["rakeDeg"]), 2),
        "steerHead":     [round(float(x), 4) for x in metrics["steerHead"]],
        "frontAxle":     [round(float(x), 4) for x in metrics["frontAxle"]],
        "rearAxle":      [round(float(x), 4) for x in metrics["rearAxle"]],
        "swingarmPivot": [round(float(x), 4) for x in metrics["swingarmPivot"]],
        "forkTravel":    0.305,
        "rearTravel":    0.300,
        "pelvisPivot":   [round(float(x), 4) for x in rider_pivots["pelvisPivot"]],
        "torsoPivot":    [round(float(x), 4) for x in rider_pivots["torsoPivot"]],
        "neckPivot":     [round(float(x), 4) for x in rider_pivots["neckPivot"]],
        "hipL":          [round(float(x), 4) for x in rider_pivots["hipL"]],
        "hipR":          [round(float(x), 4) for x in rider_pivots["hipR"]],
        "shoulderL":     [round(float(x), 4) for x in rider_pivots["shoulderL"]],
        "elbowL":        [round(float(x), 4) for x in rider_pivots["elbowL"]],
        "wristL":        [round(float(x), 4) for x in rider_pivots["wristL"]],
        "shoulderR":     [round(float(x), 4) for x in rider_pivots["shoulderR"]],
        "elbowR":        [round(float(x), 4) for x in rider_pivots["elbowR"]],
        "wristR":        [round(float(x), 4) for x in rider_pivots["wristR"]],
        "forkParts":     fork_parts,
        "swingarmParts": swing_parts,
        "swingarmPart":  swing_parts[0] if swing_parts else f"{pfx}_Swingarm",
        "frontWheel":    f"{pfx}_Wheel_F",
        "rearWheel":     f"{pfx}_Wheel_R",
        "pelvisPart":    "Rider_Pelvis",
        "torsoPart":     "Rider_Torso",
        "headPart":      "Rider_Head",
        "legLPart":      "Rider_Leg_L",
        "legRPart":      "Rider_Leg_R",
        "upperArmLPart": "Rider_UpperArm_L",
        "forearmLPart":  "Rider_Forearm_L",
        "upperArmRPart": "Rider_UpperArm_R",
        "forearmRPart":  "Rider_Forearm_R",
    }

    vr_eye = rider_pivots["vr_eye"]
    common = {
        "name": spec_cfg["display_name"],
        "kennung": spec_cfg["id"],
        "motorrad": True,
        "motocross": True,
        "moto": moto_rig,
        "quelle": spec_cfg["quelle"],
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schritt": 32,
        "schatten": "shadow.png",
        "haube": {"vor": 0.22, "hoch": 1.32},
        "physik": physik,
        "perf": "auto_perf",
        "livree": spec_cfg["livree"],
        "steckbrief": spec_cfg["steckbrief"],
        "vr_eye": [round(float(x), 4) for x in vr_eye],
        "cockpitFov": 76,
        "cockpitAusblenden": list(MX_COCKPIT_HIDE_PARTS),
    }

    with open(os.path.join(out_dir, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(common, ecken=int(len(Ef)), indizes=int(len(If)), indexAb=int(Ef.nbytes), teile=tf), f, ensure_ascii=False, indent=1)
    with open(os.path.join(out_dir, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(common, ecken=int(len(Ep)), indizes=int(len(Ip)), indexAb=int(Ep.nbytes), teile=tp), f, ensure_ascii=False, indent=1)

    bin_kompakt.ordner(out_dir, zurueck=False)

    # Crisp soft MX contact shadow
    im = Image.new("RGBA", (128, 512), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([32, 18, 96, 494], radius=30, fill=(0, 0, 0, 210))
    im.filter(ImageFilter.GaussianBlur(14)).save(os.path.join(out_dir, "shadow.png"))

    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(lizenz_text)

    return {
        "auto_verts": int(len(Ef)), "auto_tris": int(tris_full),
        "perf_verts": int(len(Ep)), "perf_tris": int(tris_perf),
        "moto_rig": moto_rig, "physik": physik, "vr_eye": [round(float(x), 4) for x in vr_eye],
    }


# =============================================================================
# 5. CYCLES DARK-STUDIO `vorschau.webp` + 6-PANEL AUDIT RENDERER
# =============================================================================
def _look_at(obj, tgt):
    obj.rotation_euler = (Vector(tgt) - obj.location).to_track_quat("-Z", "Y").to_euler()


def _setup_dark_studio(samples=24):
    """Setup dark Cycles studio lighting & gradient backdrop matching OmegaSim's `superbike_v4/vorschau.webp`!"""
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.cycles.max_bounces = 6
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.05

    world = bpy.data.worlds.new("MXDarkStudio")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.042, 0.050, 0.062, 1.0)
    bg.inputs["Strength"].default_value = 0.85
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Clean dark studio sweep floor
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=6, y_segments=6, size=18.0)
    me = bpy.data.meshes.new("StudioFloor")
    bm.to_mesh(me)
    bm.free()
    fm = bpy.data.materials.new("StudioFloorMat")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.20, 0.22, 0.25, 1.0)
    fb.inputs["Roughness"].default_value = 0.42
    cb_spec.link_obj("StudioFloor", me, mat=fm, smooth=False)

    # Studio softbox lighting rig (overhead key + front-left/right softboxes + crisp rim!)
    for name, loc, tgt, en, sx, sy in (
        ("TopSoft",  ( 0.0,  0.0, 4.6), (0.0,  0.0, 0.80), 310, 3.2, 5.2),
        ("KeyR",     ( 4.0,  2.6, 2.8), (0.0,  0.0, 0.80), 320, 4.2, 3.0),
        ("KeyL",     (-4.0,  2.6, 2.8), (0.0,  0.0, 0.80), 290, 4.2, 3.0),
        ("RimBack",  ( 0.0, -4.2, 2.6), (0.0,  0.0, 0.85), 240, 4.5, 2.2),
    ):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "ELLIPSE"
        ld.energy = en
        ld.size = sx
        ld.size_y = sy
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        _look_at(lo, tgt)

    cd = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, cd, dev


def _shoot(scene, cam, cd, path, loc, tgt, lens=54.0, w=840, h=525, samples=24, ortho=False, ortho_scale=3.05):
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.cycles.samples = samples
    scene.render.image_settings.file_format = "PNG"
    cd.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cd.ortho_scale = ortho_scale
    else:
        cd.lens = lens
    cam.location = loc
    _look_at(cam, tgt)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_previews_and_audit(out_dir, spec_cfg, bike_objs, rider_objs, ck_objs, mats, livery_paths, vr_eye, audit_jpg, samples=20):
    """Render:
      1. 640x360 dark-studio side-profile `vorschau.webp` + `vorschau_<livery>.webp` (facing RIGHT like superbike_v4!)
      2. 6-panel Cycles AAA audit contact sheet (Front 3/4, Rear 3/4, Side Ortho, Naked Right 3/4 Close-Up,
         Alt Livery Front 3/4, and First-Person Helmet/VR Cockpit POV showing visible rider hands/arms & boots!)
    """
    audit_dir = os.path.dirname(os.path.abspath(audit_jpg))
    os.makedirs(audit_dir, exist_ok=True)
    scene, cam, cd, dev = _setup_dark_studio(samples=samples)

    # Hide cockpit pod during exterior renders
    for o in ck_objs:
        o.hide_render = True
    for o in bike_objs + rider_objs:
        o.hide_render = False

    # 1. Render dark-studio 640x360 side-profile previews (`vorschau.webp` + `vorschau_<lid>.webp`)
    #    Camera on RIGHT side (+X in Blender to_bl() -> Front +Y points to screen RIGHT, matching superbike_v4/vorschau.webp!)
    default_lid = spec_cfg["livree"]["list"][0]["id"]
    for entry in spec_cfg["livree"]["list"]:
        lid = entry["id"]
        set_paint_image(mats, livery_paths[lid])
        tmp_png = os.path.join(audit_dir, f"_{spec_cfg['id']}_prev_{lid}.png")
        _shoot(scene, cam, cd, tmp_png, (5.4, 0.0, 0.90), (0.0, 0.0, 0.90), w=640, h=360, samples=samples, ortho=True, ortho_scale=3.55)
        im_p = Image.open(tmp_png).convert("RGB")
        v_fn = "vorschau.webp" if lid == default_lid else f"vorschau_{lid}.webp"
        mx_textures.save_webp(im_p, os.path.join(out_dir, v_fn), quality=88)
        print(f"  Rendered studio preview -> {os.path.join(out_dir, v_fn)}")

    # 2. Render 6-panel AAA audit sheet
    set_paint_image(mats, livery_paths[default_lid])
    pfx = spec_cfg["id"]
    shots = []

    p1 = os.path.join(audit_dir, f"_{pfx}_01_front34.png")
    _shoot(scene, cam, cd, p1, (-3.15, 3.05, 1.56), (0.0, 0.04, 0.94), lens=50.0, samples=samples)
    shots.append((p1, f"1. Front 3/4 - {spec_cfg['display_name']} ({default_lid}) + MX Rider"))

    p2 = os.path.join(audit_dir, f"_{pfx}_02_rear34.png")
    _shoot(scene, cam, cd, p2, (-3.05, -3.15, 1.56), (0.0, -0.06, 0.94), lens=50.0, samples=samples)
    shots.append((p2, "2. Rear 3/4 - Swingarm, Exhaust, MX Boots & Jersey"))

    p3 = os.path.join(audit_dir, f"_{pfx}_03_side_ortho.png")
    _shoot(scene, cam, cd, p3, (5.6, 0.0, 0.92), (0.0, 0.0, 0.92), ortho=True, ortho_scale=3.20, samples=samples)
    shots.append((p3, "3. Side Ortho - MX Stance, Elbows Up, Hands on Grips, Boots on Pegs"))

    # 4. Naked bike close-up (NO rider) — verifies ZERO brand logos, clean plastics, engine, forks, swingarm!
    for ro in rider_objs:
        ro.hide_render = True
    p4 = os.path.join(audit_dir, f"_{pfx}_04_naked_closeup.png")
    _shoot(scene, cam, cd, p4, (2.25, 1.75, 1.05), (0.0, 0.05, 0.68), lens=54.0, samples=samples)
    shots.append((p4, "4. Naked Close-Up (Right 3/4) - Zero Brand Logos, Shroud & Engine Detail"))

    # 5. Alternate livery Front 3/4 + Rider
    for ro in rider_objs:
        ro.hide_render = False
    alt_entry = spec_cfg["livree"]["list"][1]
    set_paint_image(mats, livery_paths[alt_entry["id"]])
    p5 = os.path.join(audit_dir, f"_{pfx}_05_alt_livery.png")
    _shoot(scene, cam, cd, p5, (3.15, 3.05, 1.56), (0.0, 0.04, 0.94), lens=50.0, samples=samples)
    shots.append((p5, f"5. Alt Livery: {alt_entry['name']} (Right 3/4 + Rider)"))

    # 6. First-Person VR / Helmet POV: hide ONLY Rider_Head, Rider_Torso, Rider_Pelvis!
    #    Verifies visible MX gloved hands gripping bars, forearms, knees/boots, MX barpad & live Lap-Timer Pod!
    set_paint_image(mats, livery_paths[default_lid])
    hide_set = set(MX_COCKPIT_HIDE_PARTS)
    for o in bike_objs + rider_objs:
        o.hide_render = (o.name in hide_set)
    for o in ck_objs:
        o.hide_render = False
    p6 = os.path.join(audit_dir, f"_{pfx}_06_cockpit_vr_pov.png")
    eye = tuple(to_bl((0.0, vr_eye[1] + 0.02, vr_eye[2] - 0.05)))
    tgt = tuple(to_bl((0.0, 1.08, 0.65)))
    _shoot(scene, cam, cd, p6, eye, tgt, lens=20.0, samples=samples)
    shots.append((p6, "6. VR/Helmet Cockpit POV - Visible Gloved Hands, Bars, Barpad & Lap Pod"))

    # Stitch 2x3 contact sheet
    tw, th, cap_h, pad, hdr_h = 840, 525, 32, 14, 54
    sw = pad + 2 * (tw + pad)
    sh = hdr_h + pad + 3 * (th + cap_h + pad)
    sheet = Image.new("RGB", (sw, sh), (18, 20, 24))
    dr = ImageDraw.Draw(sheet)
    fh = _font(26, bold=True)
    fc = _font(18, bold=False)
    dr.rectangle([0, 0, sw, hdr_h], fill=(28, 32, 40))
    dr.text((18, 12), f"{spec_cfg['display_name'].upper()} ({pfx}) - AAA CYCLES & MX RIDER VISUAL AUDIT", fill=(242, 246, 252), font=fh)
    for idx, (fp, cap) in enumerate(shots):
        r, c = idx // 2, idx % 2
        x0, y0 = pad + c * (tw + pad), hdr_h + pad + r * (th + cap_h + pad)
        if os.path.isfile(fp):
            sheet.paste(Image.open(fp).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS), (x0, y0))
        dr.rectangle([x0, y0 + th, x0 + tw, y0 + th + cap_h], fill=(30, 34, 42))
        dr.text((x0 + 12, y0 + th + 6), cap, fill=(230, 234, 240), font=fc)
    sheet.save(audit_jpg, "JPEG", quality=92, optimize=True)
    print(f"  Rendered 6-panel AAA audit sheet ({dev}) -> {audit_jpg}")
