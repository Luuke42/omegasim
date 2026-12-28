#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.19+ — AAA Native-Upgrade Cockpit Fixes (Blender 5.3, k16 verified) for:
  1. ferrarisf26   — Pulls vr_eye[2] to -0.095, cockpitFov=74, widens INT_Spiegel_L/R to
                     fill the full red Ferrari F1 mirror housing cavity (X=+-0.502..0.680),
                     preserving lockstep steering-wheel INT_LiveDash & Bezel.
  2. ferrari296gt3 — Adds sculpted 24-seg beveled carbon INT_MirHousing_M + roof-mounted stalk
                     behind INT_Spiegel_M, seats INT_LiveDash + beveled carbon bezel flush over
                     the native static grey screen (100% coverage!), covers dead flanking grey
                     monitors with sleek matte-carbon plates, fits live side mirrors cleanly,
                     and sets vr_eye / cockpitFov=70 for crisp left-mirror visibility.
  3. corvettec6r   — Maps INT_Spiegel_M flush onto the measured native roof rearview LCD
                     (removing duplicate procedural INT_MirHousing_M!), widens/shifts
                     INT_Spiegel_L/R + backing collar to fill the yellow left mirror scoop,
                     pulls vr_eye[2] back -0.054 m + cockpitFov=70, covers the blurry static
                     right-dash road image with a sculpted beveled matte-carbon plate, and
                     preserves INT_LiveDash + V31 steering wheel.

NEVER modifies auto.json / auto.bin — stores vr_eye, cockpitFov, cockpitNeig &
cockpitAusblenden directly inside cockpit.json!

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/fix_native_gt3_cockpits_v219.py
"""
import json
import math
import os
import sys
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt
import vr_cockpit_waveA_gt3 as waveA

AUTOS_DIR = os.path.join(REPO, "img", "autos")
CK_ATLAS = waveA.CK_ATLAS
CK_ATLAS_N = waveA.CK_ATLAS_N


def _pack_and_write(cid, cj_out, teile_out, all_E, all_I):
    cdir = os.path.join(AUTOS_DIR, cid)
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: non-finite vertices"

    cj_out["ecken"] = int(len(E_final))
    cj_out["indizes"] = int(len(I_final))
    cj_out["teile"] = teile_out

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)
    return len(I_final) // 3, len(b_out) / 1024.0


def _make_pusher():
    teile_out, all_E, all_I = [], [], []

    def push(name, rol, grp, E_p, I_p, rough, tex=None):
        if len(I_p) == 0:
            return
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        entry = {
            "name": name, "rolle": rol, "gruppe": grp,
            "ecke0": int(e0), "index0": int(i0), "indizes": int(len(I_p)),
            "rough": float(rough),
        }
        if tex:
            entry["tex"] = tex
        teile_out.append(entry)

    return teile_out, all_E, all_I, push


def _add_oriented_plate(pb, center, normal, w, h, depth, tile_front=waveA.T_CARBON, tile_rim=waveA.T_TRIM):
    """Add a sculpted beveled matte-carbon cover plate oriented along exact surface normal N (facing driver)."""
    N = Vector(normal).normalized()
    up = Vector((0.0, 1.0, 0.0))
    u_ax = (-N.cross(up)).normalized()
    v_ax = (-u_ax.cross(N)).normalized()
    # Local box frame: local X = u_ax, local Y = v_ax, local Z = -N (so -Z faces driver along +N!)
    rot = Matrix((
        (u_ax.x, v_ax.x, -N.x, 0.0),
        (u_ax.y, v_ax.y, -N.y, 0.0),
        (u_ax.z, v_ax.z, -N.z, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    c = Vector(center)
    mat_back = Matrix.Translation(c + N * (depth * 0.25)) @ rot
    mat_front = Matrix.Translation(c + N * (depth * 0.55)) @ rot
    pb.add_box_mat(mat_back, (w + 0.010, h + 0.010, depth), tile_rim, bevel=0.0025, segs=2, u_scale=4.0, v_scale=4.0)
    pb.add_box_mat(mat_front, (w, h, depth * 0.45), tile_front, bevel=0.0018, segs=1, u_scale=7.0, v_scale=7.0)


def fix_ferrarisf26():
    cid = "ferrarisf26"
    cdir = os.path.join(AUTOS_DIR, cid)
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")
    old_cj, old_E, old_I = bin_kompakt.lesen(cp, cb)

    teile_out, all_E, all_I, push = _make_pusher()

    # Measured MIRRORL.001 / MIRRORR.001 cavity:
    # X=[+-0.4958..0.6929], Y=[0.7736..0.8212], Z=[0.3747..0.4424], N=(-+0.32, 0.0, -0.94) -> yaw=+-18.8 deg
    # Widen INT_Spiegel_L/R cleanly across X=+-0.502..0.680 (rx=0.092, ry=0.0215, p_exp=3.2)
    sp_meta = {}
    for sk, sg in (("L", 1.0), ("R", -1.0)):
        mx, my, mz = sg * 0.5934, 0.7974, 0.4055
        rx, ry = 0.092, 0.0215
        yaw_d = sg * 18.8
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=3.2, segs=24)
        push(f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04)
        sp_meta[sk] = {"pos": [round(sg * 0.635, 3), round(my, 3), round(mz - 0.025, 3)], "yaw": round(yaw_d, 1)}

    # Preserve lockstep steering-wheel INT_LiveDash_Bezel & INT_LiveDash (gruppe="lenkrad")
    for t in old_cj.get("teile", []):
        nm = t.get("name", "")
        if nm in ("INT_LiveDash_Bezel", "INT_LiveDash"):
            sub_E, sub_I = waveA._extract_part(old_E, old_I, t)
            push(nm, t.get("rolle", "cockpit"), t.get("gruppe", "lenkrad"), sub_E, sub_I, t.get("rough", 0.35), tex=t.get("tex"))

    cj_out = {
        "version": 3,
        "style": "native_upgrade",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [0.0, 0.806, -0.095],
        "cockpitFov": 74,
        "cockpitNeig": 2.6,
        "cockpitAusblenden": ["MIRRORL.001", "MIRRORR.001"],
        "hide_old_interior": False,
        "spiegel": sp_meta,
    }
    if old_cj.get("lenkrad"):
        cj_out["lenkrad"] = old_cj["lenkrad"]

    tris, kb = _pack_and_write(cid, cj_out, teile_out, all_E, all_I)
    return tris, kb


def fix_ferrari296gt3():
    cid = "ferrari296gt3"
    teile_out, all_E, all_I, push = _make_pusher()

    # 1. Sculpted beveled dark carbon INT_MirHousing_M + ball joint + roof-mounted stalk
    #    (eliminates floating frameless yellow sticker over the windshield sunstrip!)
    pb_mir = waveA.AAApart("INT_MirHousing_M", gruppe="fest", rolle="cockpit", rough=0.45, metal=0.18)
    mcx, mcy, mcz = 0.0, 0.942, 0.382
    m_rx, m_ry, m_d, m_yaw = 0.086, 0.022, 0.024, -8.0
    pb_mir.add_sculpted_mirror_housing(
        (mcx, mcy, mcz), m_rx, m_ry, m_d, m_yaw,
        tile_shell=waveA.T_CARBON, tile_bezel=waveA.T_TRIM, p_exp=3.6, segs=24,
    )
    p_ball = (mcx, mcy + 0.008, mcz + m_d * 0.5 + 0.004)
    p_top = (mcx, 1.040, 0.345)
    pb_mir.add_sphere(p_ball, 0.0095, waveA.T_TRIM, segs=24, rings=8)
    pb_mir.add_tube(p_ball, p_top, 0.0070, waveA.T_TRIM, segs=24, r1=0.0085)
    pb_mir.add_tube(p_top, (p_top[0], p_top[1] + 0.014, p_top[2] - 0.004), 0.018, waveA.T_TRIM, segs=24, r1=0.022)

    # Mirror M glass cleanly seated inside housing cavity
    ang_m = math.radians(m_yaw)
    off_z = -m_d * 0.5 + 0.0025
    mE_m, mI_m = waveA.build_superellipse_mirror(
        mcx + off_z * math.sin(ang_m), mcy, mcz + off_z * math.cos(ang_m),
        m_rx - 0.002, m_ry - 0.002, m_yaw, "M", p_exp=3.6, segs=24,
    )

    # Side mirrors cleanly fitted onto measured Object_104 (X=[+-0.9645..1.1270], Y=[0.7949..0.8915], Z=[0.4521..0.5402], N=(-+0.48, 0, -0.88) -> yaw=+-28.6 deg)
    sp_meta = {"M": {"pos": [0.0, 1.061, -2.064], "yaw": 0.0}}
    side_mirs = []
    for sk, sg in (("L", 1.0), ("R", -1.0)):
        mx, my, mz = sg * 1.045, 0.843, 0.492
        rx, ry, yaw_d = 0.084, 0.043, sg * 28.5
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=2.5, segs=24)
        side_mirs.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": [round(sg * 1.085, 3), round(my, 3), round(mz - 0.030, 3)], "yaw": round(yaw_d, 1)}

    # 2. Align & size INT_LiveDash + sculpted beveled matte-carbon INT_LiveDash_Bezel cleanly flush over
    #    native Object_32 MAIN static grey screen (X[+0.2213..+0.4048], Y[+0.6423..+0.7645], Z[+0.6243..+0.6459], tilt=10 deg)
    #    for 100% coverage (zero grey native screen peeking out above or beside!).
    pb_bez = waveA.AAApart("INT_LiveDash_Bezel", gruppe="cockpit", rolle="cockpit", rough=0.42, metal=0.14)
    pb_dash = waveA.AAApart("INT_LiveDash", gruppe="cockpit", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
    pb_shift = waveA.AAApart("INT_VR_ShiftLED", gruppe="cockpit", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)

    dcx, dcy, dcz = 0.3130, 0.7060, 0.6260
    d_tilt = 10.0
    d_mat = Matrix.Translation(Vector((dcx, dcy, dcz))) @ Matrix.Rotation(math.radians(d_tilt), 4, "X")
    # Wide sculpted matte-carbon surround plate covering entire native grey screen & top LED strip (w=0.208, h=0.142)
    pb_bez.add_box_mat(d_mat @ Matrix.Translation(Vector((0.0, 0.002, 0.007))), (0.208, 0.142, 0.014), waveA.T_CARBON, bevel=0.004, segs=2, u_scale=7.0, v_scale=7.0)
    # Crisp chamfered inner bezel frame lips around live Bosch DDU10 screen (w=0.178, h=0.106)
    sw_w, sw_h = 0.178, 0.106
    bw = 0.006
    for cx_b, cy_b, sx_b, sy_b in (
        (0.0, sw_h * 0.5 + bw * 0.4, sw_w + bw * 2.0, bw),
        (0.0, -(sw_h * 0.5 + bw * 0.4), sw_w + bw * 2.0, bw),
        (sw_w * 0.5 + bw * 0.4, 0.0, bw, sw_h + bw * 2.0),
        (-(sw_w * 0.5 + bw * 0.4), 0.0, bw, sw_h + bw * 2.0),
    ):
        pb_bez.add_box_mat(d_mat @ Matrix.Translation(Vector((cx_b, cy_b, -0.001))), (sx_b, sy_b, 0.006), waveA.T_TRIM, bevel=0.0012, segs=1)
    pb_dash.add_panel_quad(d_mat @ Vector((0.0, 0.0, -0.003)), sw_w, sw_h, waveA.T_GT3_DASH, sub=waveA.UV_GT3_FULL, rot_euler=(math.radians(d_tilt), 0.0, 0.0))
    pb_shift.add_panel_quad(d_mat @ Vector((0.0, sw_h * 0.5 + 0.011, -0.003)), sw_w * 0.78, 0.0085, waveA.T_GT3_DASH, sub=waveA.UV_SHIFT_ROW, rot_euler=(math.radians(d_tilt), 0.0, 0.0))

    # 3. Sleek sculpted matte-black carbon blanking plates covering BOTH dead flanking grey monitors!
    #    Left monitor (Object_32 LEFT): X[+0.4760..+0.5705], Y[+0.7105..+0.7628], Z[+0.5772..+0.6229], N=(-0.330, +0.263, -0.907)
    #    Right monitor (Object_32 RIGHT): X[+0.0478..+0.1343], Y[+0.7043..+0.7561], Z[+0.5835..+0.6262], N=(+0.330, +0.259, -0.908)
    _add_oriented_plate(pb_bez, (0.5232, 0.7405, 0.5980), (-0.330, 0.263, -0.907), w=0.118, h=0.070, depth=0.009)
    _add_oriented_plate(pb_bez, (0.0910, 0.7355, 0.6028), (0.330, 0.259, -0.908), w=0.112, h=0.070, depth=0.009)

    for nm, r, grp, sE, sI, rg in side_mirs:
        push(nm, r, grp, sE, sI, rg)
    push("INT_Spiegel_M", "spiegel_m", "fest", mE_m, mI_m, 0.04)
    for pb in (pb_mir, pb_bez, pb_dash, pb_shift):
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough)

    cj_out = {
        "version": 3,
        "style": "native_upgrade",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [0.312, 0.868, -0.140],
        "cockpitFov": 70,
        "cockpitNeig": 3.0,
        "cockpitAusblenden": ["Object_44", "Object_46", "Object_68", "Object_70", "Object_104"],
        "hide_old_interior": False,
        "spiegel": sp_meta,
    }
    tris, kb = _pack_and_write(cid, cj_out, teile_out, all_E, all_I)
    return tris, kb


def fix_corvettec6r():
    cid = "corvettec6r"
    cdir = os.path.join(AUTOS_DIR, cid)
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")
    old_cj, old_E, old_I = bin_kompakt.lesen(cp, cb)

    teile_out, all_E, all_I, push = _make_pusher()

    # 1. Widen & shift INT_Spiegel_L/R cleanly across the yellow exterior mirror scoop cavity!
    #    Measured LOD_A_MIRROR_GLASS_LEFT_mm_misc: X[+0.8495..+1.0437], Y[+0.7900..+0.8966], Z[-0.1725..-0.0998], N=(-0.35, +0.06, -0.94)
    #    LOD_A_MIRROR_LEFT_mm_ext scoop cavity reaches X=+0.814..+1.045 -> dark recessed backing collar closes hollow gap!
    pb_trim = waveA.AAApart("INT_C6R_Trim", gruppe="cockpit", rolle="cockpit", rough=0.45, metal=0.12)
    sp_meta = {"M": {"pos": [0.0, 1.056, -2.064], "yaw": 0.0}}
    for sk, sg in (("L", 1.0), ("R", -1.0)):
        mx, my, mz = sg * 0.942, 0.843, -0.138
        rx, ry = 0.095, 0.048
        yaw_d = sg * 20.4
        pitch_d = 3.4
        pb_trim.add_superellipse_bezel_collar((mx, my, mz), rx, ry, yaw_d, pitch_d, p_exp=2.5, rim_w=0.0085, depth=0.016, tile=waveA.T_TRIM, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=2.5, segs=24, pitch_deg=pitch_d)
        push(f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04)
        sp_meta[sk] = {"pos": [round(sg * 0.990, 3), round(my, 3), round(mz - 0.030, 3)], "yaw": round(yaw_d, 1)}

    # 2. Map INT_Spiegel_M DEAD FLUSH onto the measured native Corvette C6.R roof rearview LCD!
    #    (Removes overlapping duplicate procedural INT_MirHousing_M!)
    #    Measured native roof LCD corners:
    #      X[-0.1609..-0.0657], Y[+0.9291..+1.0006], Z[-0.0968..-0.0283], N=(+0.56, -0.14, -0.82)
    #      yaw=-34.3 deg, pitch=-8.0 deg, true width=0.117 m (rx=0.058), height=0.072 m (ry=0.035)
    m_nx, m_ny, m_nz = 0.56, -0.14, -0.82
    m_cx = -0.1133 + m_nx * 0.0025
    m_cy = 0.9648 + m_ny * 0.0025
    m_cz = -0.0628 + m_nz * 0.0025
    mE_m, mI_m = waveA.build_superellipse_mirror(m_cx, m_cy, m_cz, 0.058, 0.035, -34.3, "M", p_exp=6.0, segs=24, pitch_deg=-8.0)
    push("INT_Spiegel_M", "spiegel_m", "fest", mE_m, mI_m, 0.04)

    # 3. Sculpted beveled dark matte carbon cover plate over the blurry static right-dash road photo monitor!
    #    Measured exact quad in LOD_A_INTERIOR_mm_cab: X[+0.0719..+0.2258], Y[+0.7039..+0.7981], Z=+0.1386, N=(0, 0, -1)
    _add_oriented_plate(
        pb_trim,
        center=(0.1488, 0.7510, 0.1370),
        normal=(0.0, 0.0, -1.0),
        w=0.158, h=0.098, depth=0.008,
        tile_front=waveA.T_CARBON, tile_rim=waveA.T_TRIM,
    )

    E_tr, I_tr = pb_trim.finalize_to_arrays()
    push(pb_trim.name, pb_trim.rolle, pb_trim.gruppe, E_tr, I_tr, pb_trim.rough)

    # 4. Preserve INT_LiveDash_Bezel, INT_LiveDash, INT_Wheel_V31_Matte, INT_Wheel_V31_Trim (skip old INT_MirHousing_M!)
    for t in old_cj.get("teile", []):
        nm = t.get("name", "")
        if nm in ("INT_LiveDash_Bezel", "INT_LiveDash", "INT_Wheel_V31_Matte", "INT_Wheel_V31_Trim"):
            sub_E, sub_I = waveA._extract_part(old_E, old_I, t)
            push(nm, t.get("rolle", "cockpit"), t.get("gruppe", "cockpit"), sub_E, sub_I, t.get("rough", 0.45), tex=t.get("tex"))

    cj_out = {
        "version": 3,
        "style": "native_upgrade",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [0.403, 0.856, -0.642],
        "cockpitFov": 70,
        "cockpitNeig": 2.8,
        "cockpitAusblenden": [
            "LOD_A_MIRROR_GLASS_LEFT_mm_misc",
            "LOD_A_DOOR_RIGHT_mm_badges",
            "LOD_A_STEERING_WHEEL_mm_cab",
        ],
        "hide_old_interior": False,
        "spiegel": sp_meta,
    }
    if old_cj.get("lenkrad"):
        cj_out["lenkrad"] = old_cj["lenkrad"]

    tris, kb = _pack_and_write(cid, cj_out, teile_out, all_E, all_I)
    return tris, kb


def main():
    print("OmegaSim v2.1.9 Native-Upgrade GT3/F1 Cockpit Fixes (3 cars)...", flush=True)
    for cid, fn in (
        ("ferrarisf26", fix_ferrarisf26),
        ("ferrari296gt3", fix_ferrari296gt3),
        ("corvettec6r", fix_corvettec6r),
    ):
        tris, kb = fn()
        print(f"  [OK] {cid:14s} | total_tris={tris:5d} | cockpit.bin={kb:6.1f} KB", flush=True)
    print("FIX_NATIVE_GT3_V219_DONE", flush=True)


if __name__ == "__main__":
    main()
