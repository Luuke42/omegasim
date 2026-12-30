#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Master Blender 5.3 AAA pipeline for the 2013 FMC B-Max (fmc_bmax).

Builds:
  - 100% pixel-accurate 2013 Ford B-Max exterior + visible Two-Tone Cognac cabin (tools/fmc_bmax/body.py)
  - AAA 48-seg 17" Titanium 5-double-spoke Y-alloy wheels + rotors + silver calipers (tools/fmc_bmax/wheels.py)
  - Authentic sculpted 2013 Ford B-Max LHD VR cockpit with smooth 48-seg FMC wheel (tools/fmc_bmax/cockpit.py)
  - 6 authentic WebP paint textures (Frozen Weiß DEFAULT + Burnished Glow, Tectonic Silber,
    Deep Impact Blau, Race Rot, Panther Schwarz) + 2048px details/interior/wheel/glass atlases
  - Exports auto.bin, auto.json, k16 auto_perf.bin/json, k16 cockpit.bin/json, shadow.png, LIZENZ.txt
  - Renders BOTH:
      1. `overlay_side_vs_ref.jpg`: 50/50 side-by-side AND pixel-locked semi-transparent overlay
         of Dead-On Side Ortho directly over `ref_side_grid.jpg`!
      2. `audit_bmax_aaa_8angles.jpg`: 8-angle Cycles studio + VR cockpit contact sheet!
"""
import argparse
import json
import math
import os
import sys
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import bpy
import bmesh
from mathutils import Vector

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(TOOLS_DIR)
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from fmc_bmax import spec, textures, body, wheels, cockpit
import bin_kompakt
from blender import cycles_utils


def _build_materials(tex_paths):
    """Build realistic Cycles Principled BSDF materials matching OmegaSim WebGL textures."""
    mats = {}

    def _mk_img_mat(name, img_path, metallic=0.0, roughness=0.35, clearcoat=0.0, alpha=1.0, ior=1.45, trans=0.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(img_path, check_existing=True)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["IOR"].default_value = ior
        if "Coat Weight" in bsdf.inputs and clearcoat > 0.0:
            bsdf.inputs["Coat Weight"].default_value = clearcoat
            bsdf.inputs["Coat Roughness"].default_value = 0.05
        if alpha < 0.999:
            bsdf.inputs["Alpha"].default_value = alpha
            if "Transmission Weight" in bsdf.inputs and trans > 0.0:
                bsdf.inputs["Transmission Weight"].default_value = trans
        return m

    mats["paint"] = _mk_img_mat("BMax_Paint", tex_paths["paint_weiss"], metallic=0.10, roughness=0.15, clearcoat=0.90)
    mats["details"] = _mk_img_mat("BMax_Details", tex_paths["details"], metallic=0.34, roughness=0.25, clearcoat=0.30)
    mats["interior"] = _mk_img_mat("BMax_Interior", tex_paths["interior"], metallic=0.04, roughness=0.62, clearcoat=0.0)
    mats["wheel"] = _mk_img_mat("BMax_Wheel", tex_paths["wheel"], metallic=0.58, roughness=0.24, clearcoat=0.20)
    # Realistic transparent cabin glass + crystal clear headlight polycarbonate lens!
    mats["glass"] = _mk_img_mat("BMax_Glass", tex_paths["glass"], metallic=0.0, roughness=0.03, clearcoat=0.95, alpha=0.30, ior=1.52, trans=0.68)
    m_hlg = bpy.data.materials.new("BMax_HeadlightGlass")
    m_hlg.use_nodes = True
    bsdf_hg = m_hlg.node_tree.nodes.get("Principled BSDF")
    bsdf_hg.inputs["Base Color"].default_value = (0.96, 0.98, 1.0, 1.0)
    bsdf_hg.inputs["Roughness"].default_value = 0.02
    bsdf_hg.inputs["IOR"].default_value = 1.50
    bsdf_hg.inputs["Alpha"].default_value = 0.14
    if "Transmission Weight" in bsdf_hg.inputs:
        bsdf_hg.inputs["Transmission Weight"].default_value = 0.88
    mats["hl_glass"] = m_hlg

    # Dedicated Cycles preview shaders for live-swapped WebGL mirror & SYNC display surfaces
    m_mir = bpy.data.materials.new("BMax_Mirror")
    m_mir.use_nodes = True
    bsdf_m = m_mir.node_tree.nodes.get("Principled BSDF")
    bsdf_m.inputs["Base Color"].default_value = (0.84, 0.87, 0.90, 1.0)
    bsdf_m.inputs["Metallic"].default_value = 0.96
    bsdf_m.inputs["Roughness"].default_value = 0.04
    mats["mirror"] = m_mir

    m_scr = bpy.data.materials.new("BMax_Screen")
    m_scr.use_nodes = True
    bsdf_s = m_scr.node_tree.nodes.get("Principled BSDF")
    bsdf_s.inputs["Base Color"].default_value = (0.08, 0.28, 0.54, 1.0)
    bsdf_s.inputs["Roughness"].default_value = 0.12
    if "Emission Color" in bsdf_s.inputs:
        bsdf_s.inputs["Emission Color"].default_value = (0.14, 0.42, 0.78, 1.0)
        bsdf_s.inputs["Emission Strength"].default_value = 1.35
    mats["screen"] = m_scr
    return mats


def _set_paint(mats, tex_path, metallic=0.10):
    nt = mats["paint"].node_tree
    for n in nt.nodes:
        if n.type == "TEX_IMAGE":
            n.image = bpy.data.images.load(tex_path, check_existing=True)
        elif n.type == "BSDF_PRINCIPLED":
            n.inputs["Metallic"].default_value = metallic


def _collect_mesh_pack(objs, decimate_ratio=1.0):
    """Triangulate, weld & pack Blender objects into OmegaSim float32[8] + uint16 local-indexed parts."""
    deps = bpy.context.evaluated_depsgraph_get()
    MAX_V = 58000
    buckets = {}
    for obj in objs:
        if obj.type != "MESH" or obj.get("os_skip_export"):
            continue
        tex = obj.get("os_tex", spec.TEX_FILES["paint_weiss"])
        grp = obj.get("os_gruppe", "auto")
        licht = obj.get("os_licht", None)
        chide = bool(obj.get("os_cockpit_hide", False))
        rolle = obj.get("os_rolle", None)
        custom_name = obj.get("os_name", None)
        buckets.setdefault((tex, grp, licht, chide, rolle, custom_name), []).append(obj)

    v_chunks, i_chunks, teile = [], [], []
    e0, i0 = 0, 0

    def _emit_part(pname, tex, grp, rolle, licht, v_list, i_list):
        nonlocal e0, i0
        av = np.asarray(v_list, dtype="<f4")
        ai = np.asarray(i_list, dtype="<u2")
        v_chunks.append(av)
        i_chunks.append(ai)
        part = {
            "name": pname,
            "rolle": rolle,
            "gruppe": grp,
            "tex": tex,
            "ecke0": int(e0),
            "ecken": int(len(av)),
            "index0": int(i0),
            "indizes": int(len(ai)),
        }
        if licht:
            part["licht"] = licht
        teile.append(part)
        e0 += len(av)
        i0 += len(ai)

    for (tex, grp, licht, chide, rolle, custom_name), glist in buckets.items():
        vert_map, gv, gi = {}, [], []
        for obj in glist:
            is_rad = (grp == "rad")
            uc = obj.get("os_unit_ctr")
            ud = obj.get("os_unit_diam")
            uw = obj.get("os_unit_wid")
            ev = obj.evaluated_get(deps)
            me = ev.to_mesh()
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            if decimate_ratio < 0.99 and len(bm.verts) > 80 and rolle not in ("glas", "scheinwerferglas"):
                bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.009)
            bm.normal_update()
            uv_layer = bm.loops.layers.uv.active
            for f in bm.faces:
                if len(f.loops) != 3:
                    continue
                tri = []
                for lp in f.loops:
                    ox, oy, oz = spec.from_bl(lp.vert.co)
                    nx, ny, nz = spec.from_bl(lp.vert.normal)
                    if is_rad and uc is not None and ud and uw:
                        ox = (ox - uc[0]) / uw
                        oy = (oy - uc[1]) / ud
                        oz = (oz - uc[2]) / ud
                        nx, ny, nz = nx * uw, ny * ud, nz * ud
                    else:
                        oy -= spec.BODEN
                    nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                    nx, ny, nz = nx / nl, ny / nl, nz / nl
                    u, v = (lp[uv_layer].uv.x, 1.0 - lp[uv_layer].uv.y) if uv_layer else (0.5, 0.5)
                    key = (
                        int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                        int(round(nx * 200)), int(round(ny * 200)), int(round(nz * 200)),
                        int(round(u * 2000)), int(round(v * 2000)),
                    )
                    vi = vert_map.get(key)
                    if vi is None:
                        vi = len(gv)
                        vert_map[key] = vi
                        gv.append((ox, oy, oz, nx, ny, nz, u, v))
                    tri.append(vi)
                if tri[0] != tri[1] and tri[1] != tri[2] and tri[0] != tri[2]:
                    gi.extend(tri)
            bm.free()
            ev.to_mesh_clear()

        if not gv or not gi:
            continue
        if custom_name:
            pname = custom_name
        elif chide:
            pname = "INT_Cabin"
        elif tex == spec.TEX_FILES["paint_weiss"] and grp == "auto":
            pname = "Karosserie"
        else:
            pname = f"BMax_{grp}_{os.path.splitext(tex)[0]}"
            if licht:
                pname += f"_{licht}"
            if rolle:
                pname += f"_{rolle}"
        eff_rolle = rolle
        if not eff_rolle:
            if licht == "front":
                eff_rolle = "scheinwerfer"
            elif licht == "rueck":
                eff_rolle = "ruecklicht"
            elif tex == spec.TEX_FILES["glass"]:
                eff_rolle = "glas"
            elif grp == "rad":
                eff_rolle = "rad"
            elif tex == spec.TEX_FILES["paint_weiss"] and not chide:
                eff_rolle = "karosserie"
            else:
                eff_rolle = "anbau"

        if len(gv) <= MAX_V:
            _emit_part(pname, tex, grp, eff_rolle, licht, gv, gi)
        else:
            tri_arr = np.asarray(gi, dtype=np.int32).reshape(-1, 3)
            c_idx = 0
            c_map, c_v, c_i = {}, [], []
            for a, b, c in tri_arr:
                if len(c_v) + 3 > MAX_V:
                    _emit_part(f"{pname}_{c_idx}", tex, grp, eff_rolle, licht, c_v, c_i)
                    c_idx += 1
                    c_map, c_v, c_i = {}, [], []
                for idx_v in (int(a), int(b), int(c)):
                    nv = c_map.get(idx_v)
                    if nv is None:
                        nv = len(c_v)
                        c_map[idx_v] = nv
                        c_v.append(gv[idx_v])
                    c_i.append(nv)
            if c_v:
                _emit_part(f"{pname}_{c_idx}", tex, grp, eff_rolle, licht, c_v, c_i)

    V = np.concatenate(v_chunks, axis=0)
    I = np.concatenate(i_chunks, axis=0)
    return V, I, teile


def export_omegasim(objs):
    """Export auto.bin, auto.json, k16 auto_perf.bin/json, shadow.png & LIZENZ.txt."""
    os.makedirs(spec.OUT_DIR, exist_ok=True)
    E_full, I_full, teile_full = _collect_mesh_pack(objs, decimate_ratio=1.0)
    E_perf, I_perf, teile_perf = _collect_mesh_pack(objs, decimate_ratio=0.72)

    with open(os.path.join(spec.OUT_DIR, "auto.bin"), "wb") as f:
        f.write(E_full.tobytes())
        f.write(I_full.tobytes())
    with open(os.path.join(spec.OUT_DIR, "auto_perf.bin"), "wb") as f:
        f.write(E_perf.tobytes())
        f.write(I_perf.tobytes())

    lichter_block = {
        "front": [
            [ 0.620, 0.735 - spec.BODEN, 1.845, 0.14],
            [-0.620, 0.735 - spec.BODEN, 1.845, 0.14],
        ],
        "rueck": [
            [ 0.680, 0.990 - spec.BODEN, -1.875, 0.12],
            [-0.680, 0.990 - spec.BODEN, -1.875, 0.12],
            [ 0.000, 1.488 - spec.BODEN, -1.662, 0.06],
        ],
    }

    physik_block = {
        "masse": 1279.0,
        "schwerpunktHoehe": 0.56,
        "radstand": spec.WHEELBASE,
        "a": round(spec.WHEELBASE * 0.415, 3),
        "b": round(spec.WHEELBASE * 0.585, 3),
        "vorderachse": spec.Z_FRONT_AXLE,
        "hinterachse": spec.Z_REAR_AXLE,
        "laenge": spec.CAR_LEN,
        "breite": spec.CAR_WIDTH,
        "hoehe": spec.CAR_HEIGHT,
        "massenVerteilung": 0.585,
        "lenkGrad": 30.0,
        "bremsVorn": 0.68,
        "cx": 0.34,
        "stirnflaeche": 2.38,
        "auftriebVorn": 0.04,
        "auftriebHinten": 0.06,
        "fluegelVorn": 0.0,
        "fluegelHinten": 0.02,
        "leerlauf": 850.0,
        "begrenzer": 6500.0,
        "reifen": {
            "vorn": {
                "radius": spec.WHEEL_R,
                "breite": spec.TIRE_W,
                "spur": round(spec.FRONT_X * 2.0, 3),
                "bodenfreiheit": 0.0,
                "mu": 1.18,
            },
            "hinten": {
                "radius": spec.WHEEL_R,
                "breite": spec.TIRE_W,
                "spur": round(spec.REAR_X * 2.0, 3),
                "bodenfreiheit": 0.0,
                "mu": 1.24,
            },
        },
        "gefedert": 1140.0,
        "feder": {
            "vorn": {"k": 44000.0, "druck": 3400.0, "zug": 5200.0, "weg": 0.09, "stab": 22000.0},
            "hinten": {"k": 38000.0, "druck": 2900.0, "zug": 4400.0, "weg": 0.095, "stab": 14000.0},
        },
    }

    livree_block = {
        "paint": spec.TEX_FILES["paint_weiss"],
        "neutral": spec.TEX_FILES["paint_weiss"],
        "list": [
            {"id": "weiss",   "name": "Frozen Weiß",          "tex": spec.TEX_FILES["paint_weiss"],   "vorschau": "vorschau.webp"},
            {"id": "braun",   "name": "Burnished Glow Braun", "tex": spec.TEX_FILES["paint_braun"],   "vorschau": "vorschau_braun.webp"},
            {"id": "silber",  "name": "Tectonic Silber",      "tex": spec.TEX_FILES["paint_silber"],  "vorschau": "vorschau_silber.webp"},
            {"id": "blau",    "name": "Deep Impact Blau",     "tex": spec.TEX_FILES["paint_blau"],    "vorschau": "vorschau_blau.webp"},
            {"id": "rot",     "name": "Race Rot",             "tex": spec.TEX_FILES["paint_rot"],     "vorschau": "vorschau_rot.webp"},
            {"id": "schwarz", "name": "Panther Schwarz",      "tex": spec.TEX_FILES["paint_schwarz"], "vorschau": "vorschau_schwarz.webp"},
        ],
    }

    steckbrief_block = {
        "jahr": 2013,
        "klasse": "Kompaktvan (MPV)",
        "motor": "1,0 l R3 EcoBoost Turbo, 125 PS",
        "antrieb": "Frontantrieb · 5-Gang",
        "gewicht": "1.279 kg",
        "charakter": "B-Säulen-loser Kompaktvan mit Schiebetüren, Panoramadach und gutmütigem Frontantrieb",
    }

    vr_eye_local = [
        round(spec.VR_EYE[0], 4),
        round(spec.VR_EYE[1] - spec.BODEN, 4),
        round(spec.VR_EYE[2], 4),
    ]
    spiegel3d_block = {
        "L": {"pos": [round(spec.MIRROR_L_POS[0], 4), round(spec.MIRROR_L_POS[1] - spec.BODEN, 4), round(spec.MIRROR_L_POS[2], 4)], "yaw": 14.0},
        "R": {"pos": [round(spec.MIRROR_R_POS[0], 4), round(spec.MIRROR_R_POS[1] - spec.BODEN, 4), round(spec.MIRROR_R_POS[2], 4)], "yaw": -14.0},
        "M": {"pos": [0.0, round(spec.MIRROR_M_POS[1] - spec.BODEN, 4), round(spec.Z_TAIL + 0.06, 4)], "yaw": 0.0},
    }

    quelle_txt = (
        "OmegaSim 2013 FMC B-Max Umbau in Blender 5.3 (tools/blender_fmc_bmax.py) auf Basis "
        "2013 MPV-Karosserie (Dejo, CC BY 4.0) & 2013 Interieur (ddiaz-design, CC BY-NC-SA 4.0), markenfrei"
    )
    lizenz_txt = "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)"

    common = {
        "name": "FMC B-Max",
        "kennung": "fmc_bmax",
        "quelle": quelle_txt,
        "lizenz": lizenz_txt,
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": lichter_block,
        "glas": {"alpha": 0.26, "tint": [0.68, 0.78, 0.84], "glanz": 0.94},
        "physik": physik_block,
        "perf": "auto_perf",
        "livree": livree_block,
        "steckbrief": steckbrief_block,
        "vr_eye": vr_eye_local,
        "spiegel3d": spiegel3d_block,
        "cockpitFov": 66,
        "cockpitAusblenden": ["INT_Cabin"],
    }

    meta_full = dict(common, ecken=int(len(E_full)), indizes=int(len(I_full)), indexAb=int(E_full.nbytes),
                     haube={"vor": 1.32, "hoch": 1.15}, teile=teile_full)
    meta_perf = dict(common, ecken=int(len(E_perf)), indizes=int(len(I_perf)), indexAb=int(E_perf.nbytes),
                     teile=teile_perf)

    with open(os.path.join(spec.OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_full, f, ensure_ascii=False, indent=1)
    with open(os.path.join(spec.OUT_DIR, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_perf, f, ensure_ascii=False, indent=1)

    bin_kompakt.ordner(spec.OUT_DIR, zurueck=False)

    im = Image.new("RGBA", (256, 512), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([24, 24, 232, 488], radius=54, fill=(0, 0, 0, 215))
    im.filter(ImageFilter.GaussianBlur(18)).save(os.path.join(spec.OUT_DIR, "shadow.png"))

    with open(os.path.join(spec.OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "FMC B-Max (2013, fmc_bmax) — Markenfreier OmegaSim-Umbau\n"
            "=========================================================\n"
            "Erstellt in Blender 5.3 (tools/blender_fmc_bmax.py & tools/fmc_bmax/*)\n"
            "nach 2013er Kompaktvan-Referenzfotos (markenfrei, FMC-Emblem).\n\n"
            "Quellen & Urheber (Sketchfab):\n"
            "1) Karosserie-Basis: \"2013 Ford C-max Titanium\" von Dejo (tashamiletic)\n"
            "   https://sketchfab.com/3d-models/2013-ford-c-max-titanium-ae21290ed9724e73abdf7495d1313d4f\n"
            "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
            "2) Innenraum- & Cockpit-Basis: \"2013 Ford Fiesta ST\" von Ddiaz Design (ddiaz-design)\n"
            "   https://sketchfab.com/3d-models/2013-ford-fiesta-st-1baa5c512e3c4ac3af4131fce9557ebe\n"
            "   Lizenz: CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)\n\n"
            "Änderungen (OmegaSim):\n"
            "- Präzisions-Umbau auf exakte 2013 B-Max Proportionen (4.077 x 1.751 x 1.604 m, Radstand 2.489 m)\n"
            "- Vollständig entmarkiert (FMC-Embleme, B-MAX-Schriftzug, deutsches Kennzeichen K BX 5018)\n"
            "- B-Max Frontgrill (4 Chrom-Lamellen + Keil-Nebelscheinwerfer), Zwillings-Mittelgriffe,\n"
            "  Schiebetür-Führungsschiene, Chrom-Fensterlinie mit D-Säulen-Knick, Front-Dachantenne,\n"
            "  17\" Y-Speichen-Alufelgen, Two-Tone Cognac/Anthrazit Innenraum & 6-DOF VR-Cockpit.\n"
            "- 6 Lackierungen: Frozen Weiß (Standard), Burnished Glow Braun, Tectonic Silber,\n"
            "  Deep Impact Blau, Race Rot, Panther Schwarz.\n\n"
            "Gesamtlizenz dieses abgeleiteten Assets: CC BY-NC-SA 4.0\n"
        )
    print(f"FMC B-MAX EXPORT (auto):      {len(E_full)} verts, {len(I_full)//3} tris, {len(teile_full)} parts")
    print(f"FMC B-MAX EXPORT (auto_perf): {len(E_perf)} verts, {len(I_perf)//3} tris, {len(teile_perf)} parts [k16]")


def _look_at(obj, tgt):
    obj.rotation_euler = (Vector(tgt) - obj.location).to_track_quat("-Z", "Y").to_euler()


def _setup_studio(samples=36):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.cycles.max_bounces = 6
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.05

    world = bpy.data.worlds.new("BMaxStudio")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sp = nt.nodes.new("ShaderNodeSeparateXYZ")
    rm = nt.nodes.new("ShaderNodeValToRGB")
    rm.color_ramp.elements[0].position = 0.0
    rm.color_ramp.elements[0].color = (0.14, 0.16, 0.19, 1.0)
    e1 = rm.color_ramp.elements.new(0.48)
    e1.color = (0.38, 0.41, 0.46, 1.0)
    rm.color_ramp.elements[-1].position = 1.0
    rm.color_ramp.elements[-1].color = (0.68, 0.72, 0.78, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sp.inputs["Vector"])
    nt.links.new(sp.outputs["Z"], rm.inputs["Fac"])
    nt.links.new(rm.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.95
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    for name, loc, tgt, en, sx, sy in (
        ("Overhead", (0.0, 0.0, 6.2), (0.0, 0.0, 0.8), 380, 4.0, 7.2),
        ("KeyFL",    (-5.5, 5.2, 4.2), (0.0, 0.2, 0.75), 360, 5.8, 4.0),
        ("FillFR",   ( 5.8, 4.8, 4.0), (0.0, 0.1, 0.75), 260, 6.0, 4.0),
        ("RimRear",  ( 2.8, -6.2, 4.2), (0.0, -0.8, 0.80), 320, 5.8, 3.6),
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

    bpy.ops.mesh.primitive_plane_add(size=50.0, location=(0.0, 0.0, 0.0))
    fl = bpy.context.active_object
    fm = bpy.data.materials.new("StudioFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.20, 0.22, 0.25, 1.0)
    fb.inputs["Roughness"].default_value = 0.56
    fl.data.materials.append(fm)

    cd = bpy.data.cameras.new("Cam")
    cd.clip_start = 0.03
    cd.clip_end = 200.0
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, cd, dev


def _shoot(scene, cam, cd, path, loc, tgt, lens=50.0, w=960, h=600, ortho_scale=None, samples=36):
    scene.cycles.samples = samples
    if ortho_scale is not None:
        cd.type = "ORTHO"
        cd.ortho_scale = ortho_scale
    else:
        cd.type = "PERSP"
        cd.lens = lens
    cam.location = loc
    _look_at(cam, tgt)
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def _generate_side_overlay(side_render_path, proof_dir):
    """Create `overlay_side_vs_ref.jpg`: top = 50/50 side-by-side, bottom = pixel-locked semi-transparent
    overlay directly over `ref_side_grid.jpg` (1010x673)!"""
    if not os.path.isfile(spec.REF_SIDE_GRID) or not os.path.isfile(side_render_path):
        return None
    ref = Image.open(spec.REF_SIDE_GRID).convert("RGB")
    ren = Image.open(side_render_path).convert("RGB")
    rw, rh = ref.size  # 1010 x 673

    # Our ortho side render uses:
    #   resolution 1010 x 673, ortho_scale = 5.084 m (1010 / 198.675 px/m!)
    #   camera center Z_os = 0.0 (x_px=519 on ref, offset +14 px right -> shift 14 px left to align!)
    #   camera center Y_os = (494 - 336.5) / 198.675 = 0.793 m -> road sits at exact y_px = 494!
    ren_sz = ren.resize((rw, rh), Image.LANCZOS)
    # Align x_center of car (ref midpoint x=519 vs image center 505 -> shift render +14 px right!)
    aligned = Image.new("RGB", (rw, rh), (80, 86, 94))
    aligned.paste(ren_sz, (14, 0))

    blend = Image.blend(ref, aligned, alpha=0.52)

    # Compose top = Reference | Render side-by-side; bottom = 50% Pixel Overlay!
    hdr = 44
    pad = 12
    out_w = rw * 2 + pad * 3
    out_h = hdr + rh + pad * 2 + rh + pad * 2
    sheet = Image.new("RGB", (out_w, out_h), (18, 20, 24))
    dr = ImageDraw.Draw(sheet)
    try:
        fh = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 24)
    except OSError:
        fh = ImageFont.load_default()
    dr.rectangle([0, 0, out_w, hdr], fill=(28, 32, 40))
    dr.text((16, 8), "2013 FMC B-MAX — PIXEL-LOCKED SIDE ORTHO OVERLAY vs REAL 2013 B-MAX (ref_side_grid.jpg)", fill=(242, 246, 252), font=fh)
    sheet.paste(ref, (pad, hdr + pad))
    sheet.paste(aligned, (rw + pad * 2, hdr + pad))
    # Centered large overlay below (scaled 1.4x or 1:1 centered)
    ov_w = int(rw * 1.45)
    ov_h = int(rh * (ov_w / rw))
    if ov_h > rh:
        ov_h = rh
        ov_w = int(rw * (ov_h / rh))
    ov_im = blend.resize((ov_w, ov_h), Image.LANCZOS)
    sheet.paste(ov_im, ((out_w - ov_w) // 2, hdr + rh + pad * 2))

    out_path = os.path.join(proof_dir, "overlay_side_vs_ref.jpg")
    sheet.save(out_path, "JPEG", quality=93, optimize=True)
    print(f"Generated side overlay -> {out_path}")
    return out_path


def render_audit_sheet(mats, tex_paths, proof_dir, samples=36):
    """Render 7 exterior studio shots + exact pixel-matched side ortho for overlay."""
    os.makedirs(proof_dir, exist_ok=True)
    scene, cam, cd, dev = _setup_studio(samples=samples)
    W, H = 960, 600

    # Angles in Blender coords: (-ox, +oz, +oy)
    # 1. Front 3/4 (Frozen Weiß — default!)
    _set_paint(mats, tex_paths["paint_weiss"], metallic=0.10)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "01_front34_weiss.png"),
           (-3.45, 3.85, 1.46), (0.0, 0.15, 0.78), lens=55.0, w=W, h=H, samples=samples)
    # 2. Rear 3/4 (Frozen Weiß — boomerang taillights & sliding-door track!)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "02_rear34_weiss.png"),
           (-3.45, -3.95, 1.48), (0.0, -0.10, 0.78), lens=55.0, w=W, h=H, samples=samples)
    # 3. Dead-On Orthographic Side Profile (EXACT 1010x673 pixel-matched to ref_side_grid.jpg!)
    #    Camera at (-8.0, 0.0, 0.793) looking at (0, 0, 0.793): +Y_bl (nose) is to the LEFT, matching ref_side_grid.jpg!
    #    ortho_scale = 1010 / 198.675 = 5.0837 m so 1 pixel in render == 1 pixel in ref_side_grid.jpg!
    side_exact = os.path.join(proof_dir, "03_side_ortho.png")
    _shoot(scene, cam, cd, side_exact,
           (-8.0, 0.0, 0.793), (0.0, 0.0, 0.793), ortho_scale=5.0837, w=1010, h=673, samples=samples)
    # 4. Dead-On Front (4-Bar Chrome Kinetic Grille, Wedge Fogs, Swept Crystal Headlights, FMC oval)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "04_front_deadon.png"),
           (0.0, 5.20, 0.80), (0.0, 0.0, 0.74), lens=72.0, w=W, h=H, samples=samples)
    # 5. Dead-On Rear (Wraparound Boomerang Taillights, Upright Tailgate, K BX 5018, B-MAX badge)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "05_rear_deadon.png"),
           (0.0, -5.20, 0.88), (0.0, 0.0, 0.78), lens=72.0, w=W, h=H, samples=samples)
    # 6. Top 3/4 (Burnished Glow Metallic + Panorama Roof + Front Antenna + Sliding Rail!)
    _set_paint(mats, tex_paths["paint_braun"], metallic=0.62)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "06_top34_braun.png"),
           (-3.20, 2.95, 3.65), (0.0, -0.05, 0.75), lens=48.0, w=W, h=H, samples=samples)
    # 7. Front 3/4 (Deep Impact Blau + 17" 5-Double-Spoke Y-Alloys + Chrome Window Kink!)
    _set_paint(mats, tex_paths["paint_blau"], metallic=0.58)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "07_front34_blau.png"),
           (-3.10, 3.55, 1.32), (0.0, 0.20, 0.72), lens=56.0, w=W, h=H, samples=samples)

    # Restore default Frozen Weiß
    _set_paint(mats, tex_paths["paint_weiss"], metallic=0.10)
    _generate_side_overlay(side_exact, proof_dir)
    print(f"FMC B-Max exterior audit renders done on {dev}")


def run_cockpit_and_proof(tex_paths, proof_dir, samples=36):
    """Build & export VR cockpit in a fresh Blender scene + render driver POV proof (08_cockpit_pov.png)."""
    cycles_utils.clear_scene()
    mats = _build_materials(tex_paths)
    ck_objs, steer_piv = cockpit.build_cockpit_scene(mats)
    cockpit.export_cockpit_bin(ck_objs, spec.OUT_DIR, steer_pivot_os=steer_piv)
    bin_kompakt.ordner_cockpit(spec.OUT_DIR, zurueck=False)

    if proof_dir:
        scene, cam, cd, _ = _setup_studio(samples=samples)
        # Bright studio interior fill light so gauges, Sony console, cognac seats & FMC wheel read clearly!
        for lname, loc_os, tgt_os, en in (
            ("CkFillTop",  (0.05, 1.38, -0.15), (0.12, 0.92, 0.75), 55.0),
            ("CkFillDash", (0.32, 1.25, -0.30), (0.20, 0.96, 0.65), 35.0),
        ):
            ld = bpy.data.lights.new(lname, type="AREA")
            ld.energy = en
            ld.size = 0.85
            lo = bpy.data.objects.new(lname, ld)
            scene.collection.objects.link(lo)
            lo.location = tuple(spec.to_bl(loc_os))
            _look_at(lo, tuple(spec.to_bl(tgt_os)))

        eye_bl = tuple(spec.to_bl((spec.DRIVER_X - 0.14, 1.21, -0.32)))
        tgt_bl = tuple(spec.to_bl((spec.DRIVER_X - 0.16, 0.97, 0.72)))
        _shoot(scene, cam, cd, os.path.join(proof_dir, "08_cockpit_pov.png"),
               eye_bl, tgt_bl, lens=23.0, w=960, h=600, samples=samples)


def stitch_sheet(proof_dir):
    tiles = [
        ("01_front34_weiss.png", "1. Front 3/4 — Frozen Weiß (Default)"),
        ("02_rear34_weiss.png",  "2. Rear 3/4 — Frozen Weiß (Boomerang Taillights & Rail)"),
        ("03_side_ortho.png",    "3. Dead-On Side Ortho (1:1 vs ref_side_grid.jpg)"),
        ("04_front_deadon.png",  "4. Dead-On Front — 4-Bar Chrome Grille & Wedge Fogs"),
        ("05_rear_deadon.png",   "5. Dead-On Rear — Boomerang Taillights & Tailgate"),
        ("06_top34_braun.png",   "6. Top 3/4 — Burnished Glow Braun & Panorama Roof"),
        ("07_front34_blau.png",  "7. Front 3/4 — Deep Impact Blau & 17\" Y-Alloys"),
        ("08_cockpit_pov.png",   "8. Driver VR Cockpit (Ice-Blue Gauges, Sony Console, FMC Wheel)"),
    ]
    tw, th, cap_h, pad, hdr_h = 840, 525, 32, 14, 54
    sw = pad + 2 * (tw + pad)
    sh = hdr_h + pad + 4 * (th + cap_h + pad)
    sheet = Image.new("RGB", (sw, sh), (18, 20, 24))
    dr = ImageDraw.Draw(sheet)
    try:
        fh = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 26)
        fc = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 18)
    except OSError:
        fh = fc = ImageFont.load_default()
    dr.rectangle([0, 0, sw, hdr_h], fill=(28, 32, 40))
    dr.text((18, 12), "2013 FMC B-MAX AAA — 8-ANGLE CYCLES STUDIO & VR COCKPIT AUDIT", fill=(242, 246, 252), font=fh)
    for idx, (fn, cap) in enumerate(tiles):
        r, c = idx // 2, idx % 2
        x0 = pad + c * (tw + pad)
        y0 = hdr_h + pad + r * (th + cap_h + pad)
        fp = os.path.join(proof_dir, fn)
        if os.path.isfile(fp):
            im = Image.open(fp).convert("RGB").resize((tw, th), Image.LANCZOS)
            sheet.paste(im, (x0, y0))
        dr.rectangle([x0, y0 + th, x0 + tw, y0 + th + cap_h], fill=(30, 34, 42))
        dr.text((x0 + 12, y0 + th + 6), cap, fill=(230, 234, 240), font=fc)
    out = os.path.join(proof_dir, "audit_bmax_aaa_8angles.jpg")
    sheet.save(out, "JPEG", quality=93, optimize=True)
    print(f"Stitched 8-angle AAA audit sheet -> {out}")
    return out


def main():
    t0 = time.perf_counter()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--proof-dir", default="")
    ap.add_argument("--samples", type=int, default=36)
    ap.add_argument("--skip-proofs", action="store_true")
    args = ap.parse_args(argv)

    cycles_utils.clear_scene()
    tex_paths = textures.generate_all_textures(spec.OUT_DIR)
    mats = _build_materials(tex_paths)

    b_objs = body.build_body(mats)
    w_objs = wheels.build_wheels(mats)
    all_objs = b_objs + w_objs
    export_omegasim(all_objs)

    if args.proof_dir and not args.skip_proofs:
        render_audit_sheet(mats, tex_paths, args.proof_dir, samples=args.samples)

    run_cockpit_and_proof(tex_paths, "" if args.skip_proofs else args.proof_dir, samples=args.samples)

    if args.proof_dir and not args.skip_proofs:
        stitch_sheet(args.proof_dir)
    print(f"FMC B-Max AAA master pipeline complete in {time.perf_counter() - t0:.1f}s")


if __name__ == "__main__":
    main()
