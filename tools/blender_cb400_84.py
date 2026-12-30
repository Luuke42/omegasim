#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Master Blender 5.3 AAA pipeline for the 1984 Murasama CB400 (cb400_84) + Rigged Sketchfab Rider.

Converts CC-BY 4.0 Sketchfab `bike_cb750f.glb` into an authentic 1984 Honda CB400N Euro-Spec
(debranded: Murasama CB400) with 5-twin-spoke Reverse-Comstar wheels, dual front hydraulic discs,
symmetrical 2-into-2 upswept chrome megaphones, compact parallel-twin silhouette & 3 Euro liveries,
and poses the 83-bone rigged Sketchfab `rider_assetgames.glb` via analytical 2-bone IK directly onto
the bike's seat, footpegs & handlebar grips.

Outputs in img/autos/cb400_84/:
  - auto.bin, auto.json, k16 auto_perf.bin/json, k16 cockpit.bin/json, shadow.png, LIZENZ.txt
  - 3 liveries: cb400_rot.webp (default), cb400_schwarz.webp, cb400_racing.webp
  - 2048px bike mechanical atlas (`cb400_metal.webp`), 2048px Sketchfab rider atlas (`cb400_rider.webp`),
    and `cb400_glass.webp`
  - 8-angle Cycles AAA studio audit contact sheet (`audit_cb400_aaa_8angles.jpg`)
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
from mathutils import Vector, Matrix

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(TOOLS_DIR)
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from cb400_84 import spec, textures, bike, rider, cockpit
import bin_kompakt
from blender import cycles_utils


def _build_materials(tex_paths):
    mats = {}

    def _mk(name, path, met=0.0, rough=0.32, coat=0.0, alpha=1.0, spec_ior=0.5):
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
            bsdf.inputs["Coat Roughness"].default_value = 0.05
        if alpha < 0.999:
            bsdf.inputs["Alpha"].default_value = alpha
            if "Transmission Weight" in bsdf.inputs:
                bsdf.inputs["Transmission Weight"].default_value = 0.72
        return m

    mats["paint"] = _mk("CB400_Paint",  tex_paths["paint_rot"], met=0.18, rough=0.14, coat=0.95)
    mats["chrome"] = _mk("CB400_Chrome", tex_paths["metal"],    met=0.92, rough=0.12, coat=0.25)
    mats["metal"] = _mk("CB400_Metal",  tex_paths["metal"],     met=0.45, rough=0.32, coat=0.15)
    mats["wheel"] = _mk("CB400_Wheel",  tex_paths["metal"],     met=0.32, rough=0.44, coat=0.10)
    mats["matte"] = _mk("CB400_Matte",  tex_paths["metal"],     met=0.04, rough=0.72, coat=0.00, spec_ior=0.28)
    mats["rider"] = _mk("CB400_Rider",  tex_paths["rider"],     met=0.04, rough=0.42, coat=0.28)
    mats["glass"] = _mk("CB400_Glass",  tex_paths["glass"],     met=0.02, rough=0.03, coat=0.95, alpha=0.24)

    m_mir = bpy.data.materials.new("CB400_Mirror")
    m_mir.use_nodes = True
    bsdf_m = m_mir.node_tree.nodes.get("Principled BSDF")
    bsdf_m.inputs["Base Color"].default_value = (0.88, 0.90, 0.92, 1.0)
    bsdf_m.inputs["Metallic"].default_value = 0.98
    bsdf_m.inputs["Roughness"].default_value = 0.02
    mats["mirror"] = m_mir

    vr_atlas = os.path.join(spec.REPO_DIR, "img", "autos", "vr_cockpit_atlas.webp")
    mats["gauges"] = _mk("CB400_Gauges", vr_atlas, met=0.05, rough=0.18) if os.path.isfile(vr_atlas) else mats["metal"]
    return mats


def _set_paint(mats, path):
    for n in mats["paint"].node_tree.nodes:
        if n.type == "TEX_IMAGE":
            n.image = bpy.data.images.load(path, check_existing=True)


def _pack_objs(objs, decimate_dist=0.0):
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
        if decimate_dist > 0.0 and len(bm.verts) > 160:
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=decimate_dist)
            # Clean any zero-area degenerate faces after weld
            bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.normal_update()
        uv_l = bm.loops.layers.uv.active
        vmap, gv, gi = {}, [], []
        for f in bm.faces:
            if len(f.loops) != 3:
                continue
            tri = []
            for lp in f.loops:
                ox, oy, oz = spec.from_bl(lp.vert.co)
                oy -= spec.BODEN
                nx, ny, nz = spec.from_bl(lp.vert.normal)
                nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                nx, ny, nz = nx / nl, ny / nl, nz / nl
                u, v = (lp[uv_l].uv.x, 1.0 - lp[uv_l].uv.y) if uv_l else (0.5, 0.5)
                key = (
                    int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                    int(round(nx * 180)), int(round(ny * 180)), int(round(nz * 180)),
                    int(round(u * 2000)), int(round(v * 2000)),
                )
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
        if not gv or not gi:
            continue
        assert len(gv) < 65535, f"Part {obj.name} exceeded uint16 vertex limit ({len(gv)})!"
        av = np.asarray(gv, dtype="<f4")
        ai = np.asarray(gi, dtype="<u2")
        v_chunks.append(av)
        i_chunks.append(ai)
        part = {
            "name": obj.get("os_name", obj.name),
            "rolle": obj.get("os_rolle", "anbau"),
            "gruppe": obj.get("os_gruppe", "auto"),
            "tex": obj.get("os_tex", spec.TEX_FILES["metal"]),
            "ecke0": int(e0),
            "ecken": int(len(av)),
            "index0": int(i0),
            "indizes": int(len(ai)),
        }
        if obj.get("os_licht"):
            part["licht"] = obj.get("os_licht")
        teile.append(part)
        e0 += len(av)
        i0 += len(ai)

    return np.concatenate(v_chunks, axis=0), np.concatenate(i_chunks, axis=0), teile


def export_omegasim(objs, rider_pivots):
    os.makedirs(spec.OUT_DIR, exist_ok=True)
    Ef, If, tf = _pack_objs(objs, decimate_dist=0.0)
    Ep, Ip, tp = _pack_objs(objs, decimate_dist=0.0045)
    with open(os.path.join(spec.OUT_DIR, "auto.bin"), "wb") as f:
        f.write(Ef.tobytes())
        f.write(If.tobytes())
    with open(os.path.join(spec.OUT_DIR, "auto_perf.bin"), "wb") as f:
        f.write(Ep.tobytes())
        f.write(Ip.tobytes())

    # Exact bike bounding check
    physik = {
        "masse": 250.5,
        "schwerpunktHoehe": 0.56,
        "radstand": spec.WHEELBASE,
        "a": 0.695,
        "b": 0.695,
        "vorderachse": round(spec.Z_FRONT_AXLE, 4),
        "hinterachse": round(spec.Z_REAR_AXLE, 4),
        "laenge": round(spec.TOTAL_LEN, 4),
        "breite": spec.TOTAL_WIDTH,
        "hoehe": 1.54,
        "massenVerteilung": 0.49,
        "lenkGrad": 28.0,
        "bremsVorn": 0.78,
        "cx": 0.58,
        "stirnflaeche": 0.68,
        "auftriebVorn": 0.0,
        "auftriebHinten": 0.0,
        "fluegelVorn": 0.0,
        "fluegelHinten": 0.0,
        "leerlauf": 1200.0,
        "begrenzer": 11000.0,
        "reifen": {
            "vorn":   {"radius": round(spec.FRONT_R, 4), "breite": spec.FRONT_W, "spur": 0.0, "bodenfreiheit": 0.0, "mu": 1.32},
            "hinten": {"radius": round(spec.REAR_R, 4),  "breite": spec.REAR_W,  "spur": 0.0, "bodenfreiheit": 0.0, "mu": 1.36},
        },
        "gefedert": 222.0,
        "feder": {
            "vorn":   {"k": 18500.0, "druck": 1400.0, "zug": 2100.0, "weg": 0.11, "stab": 0.0},
            "hinten": {"k": 24000.0, "druck": 1800.0, "zug": 2600.0, "weg": 0.095, "stab": 0.0},
        },
    }

    fork_parts = [
        p["name"] for p in tf
        if p["name"].startswith("CB400_FrontFork_")
    ]

    moto_rig = {
        "rakeDeg": spec.RAKE_DEG,
        "steerHead": [round(x, 4) for x in spec.STEER_HEAD],
        "frontAxle": [0.0, round(spec.FRONT_R, 4), round(spec.Z_FRONT_AXLE, 4)],
        "rearAxle":  [0.0, round(spec.REAR_R, 4),  round(spec.Z_REAR_AXLE, 4)],
        "pelvisPivot": [round(x, 4) for x in rider_pivots["pelvisPivot"]],
        "torsoPivot":  [round(x, 4) for x in rider_pivots["torsoPivot"]],
        "neckPivot":   [round(x, 4) for x in rider_pivots["neckPivot"]],
        "hipL":        [round(x, 4) for x in rider_pivots["hipL"]],
        "hipR":        [round(x, 4) for x in rider_pivots["hipR"]],
        "shoulderL":   [round(x, 4) for x in rider_pivots["shoulderL"]],
        "elbowL":      [round(x, 4) for x in rider_pivots["elbowL"]],
        "wristL":      [round(x, 4) for x in rider_pivots["wristL"]],
        "shoulderR":   [round(x, 4) for x in rider_pivots["shoulderR"]],
        "elbowR":      [round(x, 4) for x in rider_pivots["elbowR"]],
        "wristR":      [round(x, 4) for x in rider_pivots["wristR"]],
        "forkParts":   fork_parts,
        "frontWheel":  "CB400_Wheel_F",
        "rearWheel":   "CB400_Wheel_R",
        "pelvisPart":  "Rider_Pelvis",
        "torsoPart":   "Rider_Torso",
        "headPart":    "Rider_Head",
        "legLPart":    "Rider_Leg_L",
        "legRPart":    "Rider_Leg_R",
        "upperArmLPart": "Rider_UpperArm_L",
        "forearmLPart":  "Rider_Forearm_L",
        "upperArmRPart": "Rider_UpperArm_R",
        "forearmRPart":  "Rider_Forearm_R",
    }

    livree = {
        "paint": spec.TEX_FILES["paint_rot"],
        "neutral": spec.TEX_FILES["paint_rot"],
        "list": [
            {"id": "rot",     "name": "Monza Rot / Weiß",                     "tex": spec.TEX_FILES["paint_rot"],     "vorschau": "vorschau.webp"},
            {"id": "schwarz", "name": "Jet Schwarz / Gold",                   "tex": spec.TEX_FILES["paint_schwarz"], "vorschau": "vorschau_schwarz.webp"},
            {"id": "racing",  "name": "Endurance #40 (Weiß / Blau / Rot)",    "tex": spec.TEX_FILES["paint_racing"],  "vorschau": "vorschau_racing.webp"},
        ],
    }

    vr_eye = rider_pivots.get("vr_eye", spec.VR_EYE)

    common = {
        "name": "Murasama CB400 (1984)",
        "kennung": "cb400_84",
        "motorrad": True,
        "moto": moto_rig,
        "quelle": (
            "1984er CB400N Euro-Umbau in Blender 5.3 (tools/blender_cb400_84.py) auf Basis von "
            "Alex.Ka. (Sketchfab f121301624174b179ca4d50158797b03, CC BY 4.0) & "
            "asset_for_games (Sketchfab e4e97df9865d466c8359fbb23e757308, CC BY 4.0), markenfrei"
        ),
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": {
            "front": [[0.0, 0.935, 0.595, 0.095]],
            "rueck": [[0.0, 0.770, -1.020, 0.075]],
            "brems": [[0.0, 0.770, -1.020, 0.105]],
        },
        "haube": {"vor": 0.25, "hoch": 1.22},
        "glas": {"alpha": 0.20, "tint": [0.85, 0.90, 0.95], "glanz": 0.95},
        "physik": physik,
        "perf": "auto_perf",
        "livree": livree,
        "steckbrief": {
            "jahr": 1984,
            "klasse": "Rennmotorrad / Classic Sport",
            "motor": "395 cm³ R2 360° luftgekühlt, 43 PS @ 9.500/min",
            "antrieb": "Kette · 6-Gang · 175 kg",
            "gewicht": "175 kg (+ Fahrer)",
            "charakter": "1984er Euro-Sportmotorrad mit 5-Doppelspeichen-Comstar-Alus, Doppelscheibe, 2-in-2-Megaphonen & aktivem Hanging-Off-Fahrer",
        },
        "vr_eye": [round(x, 4) for x in vr_eye],
        "cockpitFov": 72,
        "cockpitAusblenden": [
            "Rider_Pelvis", "Rider_Torso", "Rider_Head", "Rider_Leg_L", "Rider_Leg_R",
            "Rider_UpperArm_L", "Rider_Forearm_L", "Rider_UpperArm_R", "Rider_Forearm_R",
            "CB400_FrontFork_Chrome", "CB400_FrontFork_Metal",
        ],
    }

    with open(os.path.join(spec.OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(common, ecken=int(len(Ef)), indizes=int(len(If)), indexAb=int(Ef.nbytes), teile=tf), f, ensure_ascii=False, indent=1)
    with open(os.path.join(spec.OUT_DIR, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(common, ecken=int(len(Ep)), indizes=int(len(Ip)), indexAb=int(Ep.nbytes), teile=tp), f, ensure_ascii=False, indent=1)

    bin_kompakt.ordner(spec.OUT_DIR, zurueck=False)

    im = Image.new("RGBA", (128, 512), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([26, 22, 102, 490], radius=34, fill=(0, 0, 0, 210))
    im.filter(ImageFilter.GaussianBlur(14)).save(os.path.join(spec.OUT_DIR, "shadow.png"))

    with open(os.path.join(spec.OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Murasama CB400 (1984, cb400_84) — Markenfreier 1984er CB400N Euro-Umbau + 3D-Rennfahrer\n"
            "======================================================================================\n\n"
            "Dieses OmegaSim-Fahrzeug basiert auf zwei CC-BY-4.0-Modellen von Sketchfab,\n"
            "umgebaut und entmarktet in Blender 5.3 (tools/blender_cb400_84.py & tools/cb400_84/*):\n\n"
            "1. Motorrad-Basis:\n"
            "   Titel:  Honda CB 750 F Super Sport 1970\n"
            "   Autor:  Alex.Ka.\n"
            "   Quelle: https://sketchfab.com/3d-models/f121301624174b179ca4d50158797b03\n"
            "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
            "   Aenderungen: Gabel geradegestellt, markenfrei entbrandet, Hauptstaender & 4-in-1-Auspuff\n"
            "   entfernt, Umbau auf 1984er CB400N Euro (5-Doppelspeichen-Reverse-Comstar-Felgen,\n"
            "   Doppelscheibenbremse vorn, symmetrische 2-in-2-Chrom-Megaphone, 3 Euro-Lackierungen).\n\n"
            "2. 3D-Rennfahrer:\n"
            "   Titel:  race driver\n"
            "   Autor:  asset_for_games\n"
            "   Quelle: https://sketchfab.com/3d-models/e4e97df9865d466c8359fbb23e757308\n"
            "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
            "   Aenderungen: Texturen bereinigt (Leder-Rennhandschuhe, markenfreie Retro-Jacke, dunkles\n"
            "   Visier, Nomex-Sturmhaube), per 83-Knochen-IK exakt auf Sitz, Rasten & Lenker posiert\n"
            "   und in 5 animierte Koerperteile fuer Hanging-Off & Knee-Down unterteilt.\n"
        )
    print(f"CB400 EXPORT (auto):      {len(Ef)} verts, {len(If)//3} tris, {len(tf)} parts")
    print(f"CB400 EXPORT (auto_perf): {len(Ep)} verts, {len(Ip)//3} tris, {len(tp)} parts [k16]")
    for p in tf:
        print(f"   PART {p['name']:32s} rolle={p['rolle']:16s} v={p['ecken']:5d} t={p['indizes']//3:5d} tex={p['tex']}")


def _look_at(obj, tgt):
    obj.rotation_euler = (Vector(tgt) - obj.location).to_track_quat("-Z", "Y").to_euler()


def _setup_studio(samples=24):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.cycles.max_bounces = 6
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.10

    world = bpy.data.worlds.new("CB400Studio")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.24, 0.27, 0.32, 1.0)
    bg.inputs["Strength"].default_value = 0.90
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    for name, loc, tgt, en, sx, sy in (
        ("Top",   (0.0, 0.0, 4.8),   (0.0, 0.0, 0.7), 260, 3.0, 5.2),
        ("KeyFL", (-4.2, 3.8, 3.2),  (0.0, 0.1, 0.7), 280, 4.0, 3.0),
        ("RimR",  ( 4.0, -3.5, 2.8), (0.0, -0.2, 0.7), 230, 4.2, 2.8),
        ("FillR", ( 3.8, 3.2, 2.4),  (0.0, 0.0, 0.7), 160, 3.5, 2.5),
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

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=4, y_segments=4, size=14.0)
    me = bpy.data.meshes.new("Floor")
    bm.to_mesh(me)
    bm.free()
    fm = bpy.data.materials.new("FloorMat")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.14, 0.16, 0.19, 1.0)
    fb.inputs["Roughness"].default_value = 0.36
    spec.link_obj("Floor", me, mat=fm, smooth=False)

    cd = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, cd, dev


def _shoot(scene, cam, cd, path, loc, tgt, lens=55.0, w=840, h=525, samples=24, ortho=False, ortho_scale=3.05):
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.cycles.samples = samples
    cd.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cd.ortho_scale = ortho_scale
    else:
        cd.lens = lens
    cam.location = loc
    _look_at(cam, tgt)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_audits(all_objs, mats, tex_paths, rider_pivots, proof_dir, samples=24):
    os.makedirs(proof_dir, exist_ok=True)
    scene, cam, cd, dev = _setup_studio(samples=samples)
    # 1. Front 3/4 Monza Rot + Sketchfab Rider (generous headroom so full helmet is cleanly framed!)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "01_front34_rot.png"), (-2.95, 2.85, 1.48), (0.0, 0.02, 0.88), lens=54.0, samples=samples)
    # 2. Rear 3/4 Monza Rot + Sketchfab Rider (twin 2-into-2 megaphones, retro jacket back, boots on pegs!)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "02_rear34_rot.png"), (-2.85, -2.95, 1.48), (0.0, -0.10, 0.88), lens=54.0, samples=samples)
    # 3. Dead-On Side Ortho (checking 1984 CB400N proportions, Comstar wheels, hands on grips, boots on pegs!)
    _shoot(scene, cam, cd, os.path.join(proof_dir, "03_side_ortho.png"), (-5.5, 0.0, 0.86), (0.0, 0.0, 0.86), samples=samples, ortho=True, ortho_scale=3.00)
    # 4. Close-Up Bike Detail (NO rider — Comstar wheels, dual front discs, parallel-twin, 2-in-2 chrome megaphones, MURASAMA & CB 400!)
    rider_objs = [o for o in all_objs if o.name.startswith("Rider_")]
    for ro in rider_objs:
        ro.hide_render = True
    _shoot(scene, cam, cd, os.path.join(proof_dir, "04_bike_naked_side.png"), (2.45, 1.15, 0.96), (0.0, 0.02, 0.62), lens=58.0, samples=samples)
    for ro in rider_objs:
        ro.hide_render = False
    # 5. Endurance #40 Livery + Rider (Right 3/4 — also checks non-mirrored MURASAMA & #40 on RIGHT side!)
    _set_paint(mats, tex_paths["paint_racing"])
    _shoot(scene, cam, cd, os.path.join(proof_dir, "05_racing40.png"), (2.95, 2.85, 1.48), (0.0, 0.02, 0.88), lens=54.0, samples=samples)
    # 6. Jet Schwarz / Gold Livery + Rider
    _set_paint(mats, tex_paths["paint_schwarz"])
    _shoot(scene, cam, cd, os.path.join(proof_dir, "06_schwarz_gold.png"), (-2.90, 2.80, 1.46), (0.0, 0.02, 0.88), lens=54.0, samples=samples)

    # 7. 44-Deg Knee-Down Hanging-Off Action Pose (proves the 5 partitioned Sketchfab rider parts lean cleanly!)
    _set_paint(mats, tex_paths["paint_rot"])
    lean_rad = math.radians(44.0)  # Lean left (+X OmegaSim = -X Blender -> rotate around +Y Blender by -lean_rad)
    m_bike = Matrix.Rotation(-lean_rad, 4, "Y")
    for o in all_objs:
        o.matrix_world = m_bike @ o.matrix_world
    for o in rider_objs:
        if o.name == "Rider_Pelvis":
            piv = spec.to_bl(rider_pivots["pelvisPivot"])
            o.matrix_world = m_bike @ Matrix.Translation((-0.095, 0.0, -0.022)) @ Matrix.Translation(piv) @ Matrix.Rotation(math.radians(-8.0), 4, "Y") @ Matrix.Translation(-piv)
        elif o.name == "Rider_Torso":
            piv = spec.to_bl(rider_pivots["torsoPivot"])
            o.matrix_world = m_bike @ Matrix.Translation((-0.105, 0.0, -0.026)) @ Matrix.Translation(piv) @ Matrix.Rotation(math.radians(-15.0), 4, "Y") @ Matrix.Rotation(math.radians(-10.0), 4, "X") @ Matrix.Translation(-piv)
        elif o.name == "Rider_Head":
            piv_t = spec.to_bl(rider_pivots["torsoPivot"])
            m_t = m_bike @ Matrix.Translation((-0.105, 0.0, -0.026)) @ Matrix.Translation(piv_t) @ Matrix.Rotation(math.radians(-15.0), 4, "Y") @ Matrix.Rotation(math.radians(-10.0), 4, "X") @ Matrix.Translation(-piv_t)
            piv_n = spec.to_bl(rider_pivots["neckPivot"])
            o.matrix_world = m_t @ Matrix.Translation(piv_n) @ Matrix.Rotation(math.radians(32.0), 4, "Y") @ Matrix.Rotation(math.radians(14.0), 4, "Z") @ Matrix.Translation(-piv_n)
        elif o.name == "Rider_Leg_L":
            piv = spec.to_bl(rider_pivots["hipL"])
            o.matrix_world = m_bike @ Matrix.Translation((-0.085, 0.0, -0.022)) @ Matrix.Translation(piv) @ Matrix.Rotation(math.radians(-30.0), 4, "Y") @ Matrix.Rotation(math.radians(20.0), 4, "Z") @ Matrix.Translation(-piv)
        elif o.name == "Rider_Leg_R":
            piv = spec.to_bl(rider_pivots["hipR"])
            o.matrix_world = m_bike @ Matrix.Translation((-0.085, 0.0, -0.022))
    _shoot(scene, cam, cd, os.path.join(proof_dir, "07_lean_kneedown.png"), (-2.05, 3.10, 1.12), (-0.36, 0.05, 0.66), lens=54.0, samples=samples)
    print(f"CB400 exterior audits done on {dev}")


def run_cockpit(tex_paths, rider_pivots, proof_dir, samples=24):
    cycles_utils.clear_scene()
    mats = _build_materials(tex_paths)
    ck_objs, mirror_pos = cockpit.build_cockpit_scene(mats)
    vr_eye = rider_pivots.get("vr_eye", spec.VR_EYE)
    cockpit.export_cockpit_bin(ck_objs, spec.OUT_DIR, mirror_pos=mirror_pos, vr_eye=vr_eye)
    bin_kompakt.ordner_cockpit(spec.OUT_DIR, zurueck=False)
    if proof_dir:
        # Include bike chassis/tank (hide exterior fork chrome/metal so real cockpit bars & live dials show!)
        b_objs = bike.build_motorcycle(mats)
        for bo in b_objs:
            if bo.name in ("CB400_FrontFork_Chrome", "CB400_FrontFork_Metal"):
                bo.hide_render = True
        scene, cam, cd, _ = _setup_studio(samples=samples)
        # First-person rider helmet POV framing BOTH full chrome round mirrors, bars & live twin analog gauges!
        eye = tuple(spec.to_bl((0.0, vr_eye[1] + 0.04, vr_eye[2] - 0.18)))
        tgt = tuple(spec.to_bl((0.0, 1.06, 0.56)))
        _shoot(scene, cam, cd, os.path.join(proof_dir, "08_helmet_pov.png"), eye, tgt, lens=21.0, samples=samples)


def stitch_sheet(proof_dir):
    tiles = [
        ("01_front34_rot.png",     "1. Front 3/4 — Monza Rot / Weiss + Sketchfab Rider"),
        ("02_rear34_rot.png",      "2. Rear 3/4 — Twin 2-in-2 Megaphones, Jacket Back & Boots"),
        ("03_side_ortho.png",      "3. Side Ortho — 1984 CB400N Proportions, Hands & Pegs"),
        ("04_bike_naked_side.png", "4. Bike Detail — Comstar Alloys, Dual Discs, 2-in-2 Exhaust, Decals"),
        ("05_racing40.png",        "5. Endurance #40 Livery (Right 3/4 — Non-Mirrored Decals)"),
        ("06_schwarz_gold.png",    "6. Jet Schwarz / Gold Livery + Rider"),
        ("07_lean_kneedown.png",   "7. 44-Deg Knee-Down Hanging-Off Action Pose (5-Part Rig)"),
        ("08_helmet_pov.png",      "8. First-Person Helmet POV — AAA Bars, Mirrors & Live Gauges"),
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
    dr.text((18, 12), "1984 MURASAMA CB400 AAA — 8-ANGLE CYCLES & SKETCHFAB RIDER AUDIT", fill=(242, 246, 252), font=fh)
    for idx, (fn, cap) in enumerate(tiles):
        r, c = idx // 2, idx % 2
        x0, y0 = pad + c * (tw + pad), hdr_h + pad + r * (th + cap_h + pad)
        fp = os.path.join(proof_dir, fn)
        if os.path.isfile(fp):
            sheet.paste(Image.open(fp).convert("RGB").resize((tw, th), Image.LANCZOS), (x0, y0))
        dr.rectangle([x0, y0 + th, x0 + tw, y0 + th + cap_h], fill=(30, 34, 42))
        dr.text((x0 + 12, y0 + th + 6), cap, fill=(230, 234, 240), font=fc)
    out = os.path.join(proof_dir, "audit_cb400_aaa_8angles.jpg")
    sheet.save(out, "JPEG", quality=93, optimize=True)
    print(f"Stitched CB400 AAA audit sheet -> {out}")
    return out


def main():
    t0 = time.perf_counter()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--proof-dir", default="")
    ap.add_argument("--samples", type=int, default=24)
    ap.add_argument("--skip-proofs", action="store_true")
    args = ap.parse_args(argv)

    cycles_utils.clear_scene()
    tex_paths = textures.generate_all_textures(spec.OUT_DIR)
    mats = _build_materials(tex_paths)
    bike_objs = bike.build_motorcycle(mats)
    rider_objs, rider_pivots = rider.build_rider(mats)
    all_objs = bike_objs + rider_objs
    export_omegasim(all_objs, rider_pivots)

    pdir = "" if args.skip_proofs else args.proof_dir
    if pdir:
        render_audits(all_objs, mats, tex_paths, rider_pivots, pdir, samples=args.samples)
    run_cockpit(tex_paths, rider_pivots, pdir, samples=args.samples)
    if pdir:
        stitch_sheet(pdir)
    print(f"CB400 AAA master pipeline complete in {time.perf_counter() - t0:.1f}s")


if __name__ == "__main__":
    main()
