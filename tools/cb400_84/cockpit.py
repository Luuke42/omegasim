#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA 1984 Murasama CB400 First-Person Helmet / Cockpit View (cockpit.bin + cockpit.json v2).

Extracts the REAL AAA upper steering assembly directly from the un-steered `bike_cb750f.glb`
(handlebars, rubber grips, switchgear, levers, triple clamp, twin chrome gauge housings, round
chrome mirrors) and wires:
  - LIVE moving analog Speedometer + Tachometer dials (`INT_CB400_LiveSpeedo`, `INT_CB400_LiveTach`,
    `rolle='cockpit_emissive'`, NO `'tex'`) mapped cleanly to `vr_cockpit_atlas.webp` tile (1, 3) top half!
  - LIVE Chrome Round Left & Right Rearview Mirrors (`INT_CB400_Spiegel_L`, `INT_CB400_Spiegel_R`,
    `rolle='spiegel_l'` / `'spiegel_r'`, NO `'tex'`) seated inside the real chrome mirror housings!
  - `cockpitAusblenden` hiding all 5 Rider parts + exterior fork chrome/metal so Helmet POV is
    crystal-clear with zero z-fighting while the real Monza Red fuel tank crest stays visible below!
"""
import json
import math
import os
import numpy as np
import bpy
import bmesh
from mathutils import Vector

from . import spec
from .bike import _classify_raw_island, _copy_island_to_bm

TEX_METAL = spec.TEX_FILES["metal"]


def _rider_disc(name, center, radius, tilt_x_deg, yaw_y_deg, mat, tex, uv_rect, gruppe="cockpit", rolle="cockpit", segs=28):
    """Create a guaranteed rider-facing circular disc (-Z OmegaSim normal, un-mirrored UVs!)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rx, ry = math.radians(tilt_x_deg), math.radians(yaw_y_deg)
    cx, cy, cz = center

    def _xf(px, py):
        y1 = py * math.cos(rx)
        z1 = py * math.sin(rx)
        x2 = px * math.cos(ry) + z1 * math.sin(ry)
        z2 = -px * math.sin(ry) + z1 * math.cos(ry)
        return bm.verts.new(spec.to_bl((cx + x2, cy + y1, cz + z2)))

    vc = _xf(0.0, 0.0)
    vr = [_xf(-radius * math.cos(2.0 * math.pi * i / segs), radius * math.sin(2.0 * math.pi * i / segs)) for i in range(segs)]
    u0, v0, u1, v1 = uv_rect
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((vc, vr[i], vr[j]))
        bm.normal_update()
        if f.normal.y > 0.0:
            bmesh.ops.reverse_faces(bm, faces=[f])
        for lp in f.loops:
            if lp.vert == vc:
                tu, tv = 0.5, 0.5
            else:
                idx = vr.index(lp.vert)
                a = 2.0 * math.pi * idx / segs
                tu = 0.5 + 0.5 * math.cos(a)
                tv = 0.5 + 0.5 * math.sin(a)
            lp[uv].uv = spec.uv_box(u0, v0, u1, v1, tu, tv)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = spec.link_obj(name, me, mat=mat, smooth=False)
    return spec.tag_obj(obj, tex, name=name, gruppe=gruppe, rolle=rolle)


def build_cockpit_scene(mats):
    """Extract real AAA steering-head bars, grips, levers, mirrors & gauge pods from bike_cb750f.glb
    and fit live WebGL analog dials + live rearview mirrors cleanly into them!"""
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=spec.BIKE_GLB)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]

    bm_bars = bmesh.new()
    uv_bars = bm_bars.loops.layers.uv.new("UVMap")
    xf = spec.M_RAW_TO_BL @ spec.M_RAW_UNSTEER

    # Also measure exact gauge centers & mirror centers from the real normalized GLB!
    gauge_ctrs = []
    mirror_ctrs = []

    for obj in imported:
        if obj.type != "MESH":
            continue
        oname = obj.name
        mname = obj.data.materials[0].name if obj.data.materials and obj.data.materials[0] else "none"
        mw = obj.matrix_world
        src_bm = bmesh.new()
        src_bm.from_mesh(obj.data)
        bmesh.ops.transform(src_bm, matrix=mw, verts=src_bm.verts)
        src_uv = src_bm.loops.layers.uv.active
        src_bm.faces.ensure_lookup_table()

        vis = set()
        for f in src_bm.faces:
            if f.index in vis:
                continue
            st = [f]
            vis.add(f.index)
            comp = []
            while st:
                cur = st.pop()
                comp.append(cur)
                for v in cur.verts:
                    for lf in v.link_faces:
                        if lf.index not in vis:
                            vis.add(lf.index)
                            st.append(lf)
            vs = list({v for cf in comp for v in cf.verts})
            pts = np.array([[v.co.x, v.co.y, v.co.z] for v in vs], dtype=np.float64)
            asm, sub = _classify_raw_island(oname, mname, pts, len(comp))
            if asm != "FORK":
                continue

            # Measure exact gauge face centers (Object_20) & skip static gauge faces so live dials show!
            if oname == "Object_20":
                c_bl = xf @ Vector(pts.mean(axis=0).tolist())
                gauge_ctrs.append(spec.from_bl(c_bl))
                continue

            # Measure exact mirror glass centers (Object_18) & skip static mirror glass so live mirrors show!
            if oname == "Object_18":
                c_bl = xf @ Vector(pts.mean(axis=0).tolist())
                mirror_ctrs.append(spec.from_bl(c_bl))
                continue

            # Skip front fender, headlight lens & low wheel-level parts (keep ONLY upper steering assembly z_os > 0.72!)
            pts_bl = np.array([list(xf @ Vector(p.tolist())) for p in pts], dtype=np.float64)
            if pts_bl[:, 2].max() < 0.74 or sub in ("FORK_PAINT", "HEADLIGHT", "CALIPER_F"):
                continue

            _copy_island_to_bm(comp, src_uv, bm_bars, uv_bars, xf, mname)

        src_bm.free()

    for obj in imported:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    bmesh.ops.recalc_face_normals(bm_bars, faces=bm_bars.faces)
    me_b = bpy.data.meshes.new("CB400_CK_Bars")
    bm_bars.to_mesh(me_b)
    bm_bars.free()
    obj_b = spec.link_obj("CB400_CK_Bars", me_b, mat=mats["chrome"], smooth=True)
    spec.tag_obj(obj_b, TEX_METAL, name="INT_CB400_Bars", gruppe="lenkrad", rolle="cockpit")

    objs = [obj_b]

    # Sort measured gauge centers: Left (+X OmegaSim = Speedo), Right (-X OmegaSim = Tach)
    gauge_ctrs.sort(key=lambda p: -p[0])
    if len(gauge_ctrs) >= 2:
        g_l, g_r = gauge_ctrs[0], gauge_ctrs[1]
    else:
        g_l, g_r = (0.083, 1.100, 0.448), (-0.083, 1.100, 0.448)
    print(f"  Cockpit live gauges: Speedo={tuple(round(x,4) for x in g_l)}, Tach={tuple(round(x,4) for x in g_r)}")

    # LIVE Moving Twin Analog Dials recessed cleanly inside the real Sketchfab chrome gauge bezels!
    # Tilt +48 deg up toward rider's eyes, offset 4mm toward rider (-Z) so zero z-fighting with gauge backplate!
    g_tilt = 48.0
    objs.append(_rider_disc(
        "INT_CB400_LiveSpeedo", (g_l[0], g_l[1] + 0.005, g_l[2] - 0.006), 0.052, g_tilt, 0.0,
        mats.get("gauges", mats["metal"]), "", uv_rect=(0.254, 0.126, 0.374, 0.246),
        gruppe="lenkrad", rolle="cockpit_emissive",
    ))
    objs.append(_rider_disc(
        "INT_CB400_LiveTach", (g_r[0], g_r[1] + 0.005, g_r[2] - 0.006), 0.052, g_tilt, 0.0,
        mats.get("gauges", mats["metal"]), "", uv_rect=(0.376, 0.126, 0.496, 0.246),
        gruppe="lenkrad", rolle="cockpit_emissive",
    ))

    # Sort measured mirror centers: Left (+X OmegaSim), Right (-X OmegaSim)
    mirror_ctrs.sort(key=lambda p: -p[0])
    if len(mirror_ctrs) >= 2:
        m_l, m_r = mirror_ctrs[0], mirror_ctrs[1]
    else:
        m_l, m_r = spec.MIRROR_L_POS, spec.MIRROR_R_POS
    print(f"  Cockpit live mirrors: L={tuple(round(x,4) for x in m_l)}, R={tuple(round(x,4) for x in m_r)}")

    objs.append(_rider_disc(
        "INT_CB400_Spiegel_L", (m_l[0], m_l[1], m_l[2] - 0.004),
        0.056, 0.0, -14.0, mats.get("mirror", mats["chrome"]), "", uv_rect=(0.0, 0.0, 1.0, 1.0),
        gruppe="fest", rolle="spiegel_l",
    ))
    objs.append(_rider_disc(
        "INT_CB400_Spiegel_R", (m_r[0], m_r[1], m_r[2] - 0.004),
        0.056, 0.0, 14.0, mats.get("mirror", mats["chrome"]), "", uv_rect=(0.0, 0.0, 1.0, 1.0),
        gruppe="fest", rolle="spiegel_r",
    ))

    return objs, {"L": m_l, "R": m_r}


def export_cockpit_bin(objs, out_dir, mirror_pos=None, vr_eye=None):
    """Export CB400 cockpit in OmegaSim version 2 cockpit.bin + cockpit.json schema."""
    os.makedirs(out_dir, exist_ok=True)
    verts_list, idx_list, teile = [], [], []
    e0, i0 = 0, 0
    deps = bpy.context.evaluated_depsgraph_get()

    for obj in objs:
        if obj.type != "MESH":
            continue
        tex = obj.get("os_tex", "")
        grp = obj.get("os_gruppe", "cockpit")
        rolle = obj.get("os_rolle", "cockpit")
        pname = obj.get("os_name", obj.name)

        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.normal_update()
        uv_layer = bm.loops.layers.uv.active

        vmap, g_verts, g_idx = {}, [], []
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
                u, v = (lp[uv_layer].uv.x, 1.0 - lp[uv_layer].uv.y) if uv_layer else (0.5, 0.5)
                key = (
                    int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                    int(round(nx * 200)), int(round(ny * 200)), int(round(nz * 200)),
                    int(round(u * 2000)), int(round(v * 2000)),
                )
                vi = vmap.get(key)
                if vi is None:
                    vi = len(g_verts)
                    vmap[key] = vi
                    g_verts.append((ox, oy, oz, nx, ny, nz, u, v))
                tri.append(vi)
            if tri[0] != tri[1] and tri[1] != tri[2] and tri[0] != tri[2]:
                g_idx.extend(tri)
        bm.free()
        ev.to_mesh_clear()

        if not g_verts or not g_idx:
            continue
        av = np.asarray(g_verts, dtype="<f4")
        ai = np.asarray(g_idx, dtype="<u2")
        verts_list.append(av)
        idx_list.append(ai)
        part = {
            "name": pname,
            "gruppe": grp,
            "rolle": rolle,
            "ecke0": int(e0),
            "ecken": int(len(av)),
            "index0": int(i0),
            "indizes": int(len(ai)),
            "rough": 0.04 if rolle.startswith("spiegel") else (0.14 if rolle == "cockpit_emissive" else 0.24),
            "metal": 0.92 if rolle.startswith("spiegel") else (0.78 if grp == "lenkrad" else 0.15),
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

    ml = (mirror_pos or {}).get("L", spec.MIRROR_L_POS)
    mr = (mirror_pos or {}).get("R", spec.MIRROR_R_POS)
    eye = vr_eye or spec.VR_EYE

    meta = {
        "version": 2,
        "style": "moto_1984_cb400",
        "atlas": "img/autos/vr_cockpit_atlas.webp",
        "vr_eye": [round(eye[0], 4), round(eye[1], 4), round(eye[2], 4)],
        "cockpitFov": 72,
        "cockpitNeig": 10.0,
        "cockpitAusblenden": [
            "Rider_Pelvis", "Rider_Torso", "Rider_Head", "Rider_Leg_L", "Rider_Leg_R",
            "Rider_UpperArm_L", "Rider_Forearm_L", "Rider_UpperArm_R", "Rider_Forearm_R",
            "CB400_FrontFork_Chrome", "CB400_FrontFork_Metal",
        ],
        "hide_old_interior": False,
        "lenkrad": {
            "pivot": [round(spec.STEER_HEAD[0], 4), round(spec.STEER_HEAD[1], 4), round(spec.STEER_HEAD[2], 4)],
            "tilt_deg": -(90.0 - spec.RAKE_DEG),
            "faktor": -0.35,
        },
        "spiegel": {
            "L": {"pos": [round(ml[0], 4), round(ml[1], 4), round(ml[2], 4)], "yaw": 14.0},
            "R": {"pos": [round(mr[0], 4), round(mr[1], 4), round(mr[2], 4)], "yaw": -14.0},
        },
        "ecken": int(len(V)),
        "indizes": int(len(I)),
        "indexAb": int(V.nbytes),
        "schritt": 32,
        "teile": teile,
    }
    with open(os.path.join(out_dir, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print(f"CB400 COCKPIT EXPORT: {len(V)} verts, {len(I)//3} tris, {len(teile)} parts")
