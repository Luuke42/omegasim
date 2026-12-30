#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Measure exact normalized coordinates (wheel axles, radii, steering head, rake, swingarm pivot,
seat, footpegs, handlebar grips) and UV island orientations for all 3 MX bikes!
"""
import json
import math
import os
import sys
import numpy as np
import bpy
from mathutils import Vector, Matrix

SCRATCH = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\mx_build"
)
RAW_DIR = os.path.join(SCRATCH, "raw")
INSPECT_DIR = os.path.join(SCRATCH, "inspect")


def from_bl(v):
    """Blender (-X left, +Y front, +Z up) -> OmegaSim (+X left, +Y up, +Z front)."""
    return (-float(v[0]), float(v[2]), float(v[1]))


def eval_world_pts(obj, deps, mat_pre=Matrix.Identity(4)):
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    mw = mat_pre @ obj.matrix_world
    pts = np.array([list(mw @ v.co) for v in me.vertices], dtype=np.float64)
    ev.to_mesh_clear()
    return pts


def compute_norm_from_wheels(pf_raw, pr_raw, rot_z_rad, target_wb):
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
    m_norm = (
        Matrix.Scale(scale, 4)
        @ Matrix.Translation((0.0, 0.0, -z_floor))
        @ m_pitch
        @ Matrix.Translation((-raw_xc, -raw_ymid, 0.0))
        @ m_rot
    )
    return m_norm, scale, math.degrees(pitch)


def analyze_uv_zones(obj, deps, m_norm, mat_filter=None):
    """For each UV island/face group, measure PIL (x, y) range and how +3D_Up / +3D_Right map to UV."""
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    uv_l = me.uv_layers.active
    if not uv_l:
        ev.to_mesh_clear()
        return []
    mw = m_norm @ obj.matrix_world
    res = []
    # Bucket faces by material & spatial side (L/R/Front/Rear)
    buckets = {}
    for poly in me.polygons:
        mname = me.materials[poly.material_index].name if (poly.material_index < len(me.materials) and me.materials[poly.material_index]) else ""
        if mat_filter and mname != mat_filter:
            continue
        pts_os = [from_bl(mw @ me.vertices[vi].co) for vi in poly.vertices]
        uvs = [(uv_l.data[li].uv.x, 1.0 - uv_l.data[li].uv.y) for li in poly.loop_indices]
        cx = sum(p[0] for p in pts_os) / len(pts_os)
        cy = sum(p[1] for p in pts_os) / len(pts_os)
        cz = sum(p[2] for p in pts_os) / len(pts_os)
        side = "L" if cx > 0.02 else ("R" if cx < -0.02 else "C")
        zone = "F" if cz > 0.25 else ("M" if cz > -0.25 else "B")
        key = (mname, zone, side)
        b = buckets.setdefault(key, {"uv": [], "os": [], "n": 0})
        b["uv"].extend(uvs)
        b["os"].extend(pts_os)
        b["n"] += 1
    ev.to_mesh_clear()
    for (mname, zone, side), b in sorted(buckets.items()):
        if b["n"] < 20:
            continue
        uv = np.array(b["uv"])
        os_p = np.array(b["os"])
        # Correlate PIL_x, PIL_y with os_x, os_y, os_z
        du_dy = float(np.corrcoef(uv[:, 0], os_p[:, 1])[0, 1]) if np.std(uv[:, 0]) > 1e-4 and np.std(os_p[:, 1]) > 1e-4 else 0.0
        dv_dy = float(np.corrcoef(uv[:, 1], os_p[:, 1])[0, 1]) if np.std(uv[:, 1]) > 1e-4 and np.std(os_p[:, 1]) > 1e-4 else 0.0
        du_dz = float(np.corrcoef(uv[:, 0], os_p[:, 2])[0, 1]) if np.std(uv[:, 0]) > 1e-4 and np.std(os_p[:, 2]) > 1e-4 else 0.0
        dv_dz = float(np.corrcoef(uv[:, 1], os_p[:, 2])[0, 1]) if np.std(uv[:, 1]) > 1e-4 and np.std(os_p[:, 2]) > 1e-4 else 0.0
        du_dx = float(np.corrcoef(uv[:, 0], os_p[:, 0])[0, 1]) if np.std(uv[:, 0]) > 1e-4 and np.std(os_p[:, 0]) > 1e-4 else 0.0
        res.append({
            "obj": obj.name,
            "mat": mname,
            "zone": f"{zone}_{side}",
            "faces": b["n"],
            "pil_x": [round(float(uv[:, 0].min()) * 1024, 1), round(float(uv[:, 0].max()) * 1024, 1)],
            "pil_y": [round(float(uv[:, 1].min()) * 1024, 1), round(float(uv[:, 1].max()) * 1024, 1)],
            "os_min": [round(float(x), 3) for x in os_p.min(0)],
            "os_max": [round(float(x), 3) for x in os_p.max(0)],
            "corr_px_y": round(du_dy, 2),
            "corr_py_y": round(dv_dy, 2),
            "corr_px_z": round(du_dz, 2),
            "corr_py_z": round(dv_dz, 2),
            "corr_px_x": round(du_dx, 2),
        })
    return res


def measure_mx450f(summary):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=summary["mx450f"]["model_path"])
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()

    pf_raw = eval_world_pts(bpy.data.objects["FRONT TIRE_TIRE_0"], deps)
    pr_raw = eval_world_pts(bpy.data.objects["REAR TIRE_TIRE_0"], deps)
    m_norm, sc, pitch_deg = compute_norm_from_wheels(pf_raw, pr_raw, math.pi, 1.482)

    def os_pts(nm):
        pts = eval_world_pts(bpy.data.objects[nm], deps, m_norm)
        return np.array([from_bl(p) for p in pts])

    pf = os_pts("FRONT TIRE_TIRE_0")
    pr = os_pts("REAR TIRE_TIRE_0")
    sw = os_pts("SWINGARM_METAL_0")
    fu = os_pts("FORK UPPERS_FORK_0")
    fl = os_pts("FORK LOWERS_METAL_0")
    tc = os_pts("FORK UPPERS.001_METAL_0")
    hb = os_pts("HANDLEBARS_HANDLEBAR_0")
    hb2 = os_pts("HANDLEBARS.002_HANDLEBAR_0")
    seat = os_pts("FUEL CAP.005_SEAT_0")
    pegs = os_pts("Plane.001_METAL_0")

    # Fork rake from upper fork top vs front axle
    fa = [0.0, 0.5 * (pf[:, 1].min() + pf[:, 1].max()), 0.5 * (pf[:, 2].min() + pf[:, 2].max())]
    ra = [0.0, 0.5 * (pr[:, 1].min() + pr[:, 1].max()), 0.5 * (pr[:, 2].min() + pr[:, 2].max())]
    fu_top = fu[fu[:, 1] > fu[:, 1].max() - 0.05].mean(axis=0)
    fu_bot = fu[fu[:, 1] < fu[:, 1].min() + 0.05].mean(axis=0)
    rake_deg = math.degrees(math.atan2(fu_bot[2] - fu_top[2], fu_top[1] - fu_bot[1]))

    # Grips = outer ends of handlebars
    hb_all = np.vstack([hb, hb2])
    gl = hb_all[hb_all[:, 0] > hb_all[:, 0].max() - 0.09].mean(axis=0)
    gr = hb_all[hb_all[:, 0] < hb_all[:, 0].min() + 0.09].mean(axis=0)
    # Footpegs = Plane.001_METAL_0 outer ends
    pl = pegs[pegs[:, 0] > pegs[:, 0].max() - 0.05].mean(axis=0)
    pr_peg = pegs[pegs[:, 0] < pegs[:, 0].min() + 0.05].mean(axis=0)
    # Steering head = center of upper triple clamp
    sh = tc[np.abs(tc[:, 0]) < 0.04].mean(axis=0)
    # Swingarm pivot = frontmost end of SWINGARM_METAL_0
    sw_piv = sw[sw[:, 2] > sw[:, 2].max() - 0.04].mean(axis=0)

    # Seat pocket: lowest Y in middle Z of seat
    seat_mid = seat[(seat[:, 2] > seat[:, 2].min() + 0.15) & (seat[:, 2] < seat[:, 2].max() - 0.15)]
    seat_top = float(seat_mid[:, 1].max())
    seat_z = float(seat_mid[:, 2].mean())

    uv_info = []
    for nm in ("Object_40", "Object_42", "FUEL CAP.003_SHROUDS_0"):
        uv_info.extend(analyze_uv_zones(bpy.data.objects[nm], deps, m_norm))

    out = {
        "scale": round(sc, 5), "pitch_deg": round(pitch_deg, 3),
        "front_r": round(0.5 * (pf[:, 1].max() - pf[:, 1].min()), 4),
        "rear_r": round(0.5 * (pr[:, 1].max() - pr[:, 1].min()), 4),
        "front_w": round(float(pf[:, 0].max() - pf[:, 0].min()), 4),
        "rear_w": round(float(pr[:, 0].max() - pr[:, 0].min()), 4),
        "frontAxle": [round(float(x), 4) for x in fa],
        "rearAxle": [round(float(x), 4) for x in ra],
        "rakeDeg": round(rake_deg, 2),
        "steerHead": [0.0, round(float(sh[1]), 4), round(float(sh[2]), 4)],
        "swingarmPivot": [0.0, round(float(sw_piv[1]), 4), round(float(sw_piv[2]), 4)],
        "gripL": [round(float(x), 4) for x in gl],
        "gripR": [round(float(x), 4) for x in gr],
        "pegL": [round(float(x), 4) for x in pl],
        "pegR": [round(float(x), 4) for x in pr_peg],
        "seat": [0.0, round(seat_top, 4), round(seat_z, 4)],
        "seat_z_range": [round(float(seat[:, 2].min()), 4), round(float(seat[:, 2].max()), 4)],
        "uv_zones": uv_info,
    }
    return out


def measure_dorik(summary, key, target_wb, prefix):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=summary[key]["model_path"])
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()

    def by_parent(sub):
        res = []
        for o in bpy.data.objects:
            if o.type == "MESH" and o.parent and sub in o.parent.name:
                res.append(o)
        return res

    def raw_pts(sub):
        arrs = [eval_world_pts(o, deps) for o in by_parent(sub)]
        return np.vstack(arrs)

    pf_raw = raw_pts("FrontWheel")
    pr_raw = raw_pts("RearWheel")
    m_norm, sc, pitch_deg = compute_norm_from_wheels(pf_raw, pr_raw, math.pi / 2.0, target_wb)

    def os_pts(sub):
        arrs = [eval_world_pts(o, deps, m_norm) for o in by_parent(sub)]
        pts = np.vstack(arrs)
        return np.array([from_bl(p) for p in pts])

    pf = os_pts("FrontWheel")
    pr = os_pts("RearWheel")
    sw = os_pts("Swingarm")
    fk = os_pts("Fork_")
    fl = os_pts("ForkLower")
    bars = os_pts("Bars")
    body = os_pts("Body")
    shifter = os_pts("Shifter")
    rpedal = os_pts("RearPedal")

    fa = [0.0, 0.5 * (pf[:, 1].min() + pf[:, 1].max()), 0.5 * (pf[:, 2].min() + pf[:, 2].max())]
    ra = [0.0, 0.5 * (pr[:, 1].min() + pr[:, 1].max()), 0.5 * (pr[:, 2].min() + pr[:, 2].max())]

    fk_top = fk[fk[:, 1] > fk[:, 1].max() - 0.06].mean(axis=0)
    fl_bot = fl[fl[:, 1] < fl[:, 1].min() + 0.06].mean(axis=0)
    rake_deg = math.degrees(math.atan2(fl_bot[2] - fk_top[2], fk_top[1] - fl_bot[1]))

    # Steering head = upper-mid center of Fork_ (around triple clamp)
    sh_cand = fk[(np.abs(fk[:, 0]) < 0.05) & (fk[:, 1] > fk[:, 1].max() - 0.22)]
    sh = sh_cand.mean(axis=0) if len(sh_cand) else fk.mean(axis=0)

    # Swingarm pivot = frontmost end of Swingarm
    sw_piv = sw[sw[:, 2] > sw[:, 2].max() - 0.04].mean(axis=0)

    # Handlebar grips = outer ends of Bars
    gl = bars[bars[:, 0] > bars[:, 0].max() - 0.09].mean(axis=0)
    gr = bars[bars[:, 0] < bars[:, 0].min() + 0.09].mean(axis=0)

    # Footpegs = widest low points of Body around z in [-0.25, +0.05], y in [0.32, 0.48]
    peg_zone = body[(body[:, 1] > 0.30) & (body[:, 1] < 0.48) & (body[:, 2] > -0.25) & (body[:, 2] < 0.08)]
    pl = peg_zone[peg_zone[:, 0] > peg_zone[:, 0].max() - 0.05].mean(axis=0)
    pr_peg = peg_zone[peg_zone[:, 0] < peg_zone[:, 0].min() + 0.05].mean(axis=0)

    # Seat height = top of Body in z in [-0.45, +0.05], |x| < 0.06
    seat_zone = body[(np.abs(body[:, 0]) < 0.06) & (body[:, 2] > -0.45) & (body[:, 2] < 0.05)]
    seat_top = float(np.percentile(seat_zone[:, 1], 98))

    uv_info = []
    for sub in ("Mask", "ShroudL", "ShroudR", "Fender", "Tail", "GuardL", "GuardR", "Swingarm", "Body", "Bars"):
        for o in by_parent(sub):
            for mat_f in ("T_Factory", "T_Orange_Plastics", "T_Blue_Plastics", "T_Polymer"):
                if any(m and m.name == mat_f for m in o.data.materials):
                    if mat_f == "T_Polymer" and key == "mx450sx":
                        continue
                    zs = analyze_uv_zones(o, deps, m_norm, mat_filter=mat_f)
                    for z in zs:
                        z["parent"] = o.parent.name
                    uv_info.extend(zs)

    return {
        "scale": round(sc, 5), "pitch_deg": round(pitch_deg, 3),
        "front_r": round(0.5 * (pf[:, 1].max() - pf[:, 1].min()), 4),
        "rear_r": round(0.5 * (pr[:, 1].max() - pr[:, 1].min()), 4),
        "front_w": round(float(pf[:, 0].max() - pf[:, 0].min()), 4),
        "rear_w": round(float(pr[:, 0].max() - pr[:, 0].min()), 4),
        "frontAxle": [round(float(x), 4) for x in fa],
        "rearAxle": [round(float(x), 4) for x in ra],
        "rakeDeg": round(rake_deg, 2),
        "steerHead": [0.0, round(float(sh[1]), 4), round(float(sh[2]), 4)],
        "swingarmPivot": [0.0, round(float(sw_piv[1]), 4), round(float(sw_piv[2]), 4)],
        "gripL": [round(float(x), 4) for x in gl],
        "gripR": [round(float(x), 4) for x in gr],
        "pegL": [round(float(x), 4) for x in pl],
        "pegR": [round(float(x), 4) for x in pr_peg],
        "seat_top": round(seat_top, 4),
        "shifter_os": [round(float(x), 4) for x in shifter.mean(0)],
        "rpedal_os": [round(float(x), 4) for x in rpedal.mean(0)],
        "uv_zones": uv_info,
    }


def main():
    summary = json.load(open(os.path.join(RAW_DIR, "download_summary.json"), encoding="utf-8"))
    res = {
        "mx450f": measure_mx450f(summary),
        "mx450sx": measure_dorik(summary, "mx450sx", 1.493, "SM_KtmSxf_"),
        "mx125_2t": measure_dorik(summary, "mx125_2t", 1.445, "SM_Yz125_"),
    }
    out_p = os.path.join(INSPECT_DIR, "measurements.json")
    with open(out_p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(res, f, ensure_ascii=False, indent=2)
    for k, d in res.items():
        print(f"=== {k} ===")
        for fld in ("scale", "front_r", "rear_r", "frontAxle", "rearAxle", "rakeDeg", "steerHead", "swingarmPivot", "gripL", "pegL", "seat", "seat_top"):
            if fld in d:
                print(f"  {fld:15s}: {d[fld]}")
    print(f"Saved -> {out_p}")


if __name__ == "__main__":
    main()
