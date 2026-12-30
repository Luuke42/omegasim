#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.18 — AAA 6-DOF VR Cockpits (Blender 5.3) for 5 new Sketchfab cars:
  1. vantagegte — 2020 Aston Martin Vantage GTE (GT3/GTE butterfly wheel, Bosch DDU10, carbon cabin)
  2. corvettec7 — 2013 Chevrolet Corvette C7 GT3-R (preserved native C7 steering wheel, DDU10, carbon cabin)
  3. audir8lms  — 2015 Audi R8 LMS GT3 (preserved native R8 LMS steering wheel + paddles, DDU10, carbon cabin)
  4. countach89 — 1989 Lamborghini Countach (preserved native Countach wheel, classic wedge dash & gauges)
  5. huracangt3 — Lamborghini Huracan GT3 (GT3 butterfly wheel, Bosch DDU10, mid-engine carbon cabin)

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/vr_cockpit_v2118.py -- --wheel-cache <wheel_cache_dir>
"""
import argparse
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


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--wheel-cache", default=None)
    ap.add_argument("--only", default="vantagegte,corvettec7,audir8lms,countach89,huracangt3")
    return ap.parse_args(argv)


def _remap_v31_badge_uv(sub_E, target_col, target_row):
    """Remaps the center-hub crest UVs on the borrowed V31 GT3 wheel (from Porsche tile 0,3)
    to the target marque's tile (col, row) in the 8x8 vr_wheels_atlas.webp!"""
    out = sub_E.copy()
    u = out[:, 6]
    v = out[:, 7]
    # V31 Porsche hub badge sits in tile col=0, row=3 (u in [0, 0.125], v in [0.375, 0.500] or flipped [0.500, 0.625])
    for src_v0 in (3.0 / 8.0, 4.0 / 8.0):
        m = (u >= 0.0) & (u <= 1.0 / 8.0) & (v >= src_v0) & (v <= src_v0 + 1.0 / 8.0)
        if m.any():
            du = (target_col - 0) / 8.0
            dst_v0 = (target_row / 8.0) if src_v0 < 0.45 else ((7 - target_row) / 8.0)
            dv = dst_v0 - src_v0
            out[m, 6] += du
            out[m, 7] += dv
    return out


def _load_donor_gt3_wheel(target_pivot, badge_tile=None):
    """Borrows the crisp sculpted V31 GT3 butterfly steering wheel from p992gt3r cockpit.bin,
    translates its pivot cleanly to target_pivot, and remaps its center crest UV to badge_tile."""
    donor_dir = os.path.join(AUTOS_DIR, "p992gt3r")
    cj, E, I = bin_kompakt.lesen(os.path.join(donor_dir, "cockpit.json"), os.path.join(donor_dir, "cockpit.bin"))
    src_piv = (cj.get("lenkrad") or {}).get("pivot") or [0.35, 0.72, 0.25]
    delta = [float(target_pivot[i]) - float(src_piv[i]) for i in range(3)]
    out = []
    for t in cj.get("teile", []):
        if t.get("gruppe") != "lenkrad":
            continue
        sub_E, sub_I = waveA._extract_part(E, I, t)
        sub_E = waveA._translate_E(sub_E, delta)
        if badge_tile is not None:
            sub_E = _remap_v31_badge_uv(sub_E, badge_tile[0], badge_tile[1])
        out.append((t["name"], t.get("rolle", "cockpit"), "lenkrad", sub_E, sub_I, float(t.get("rough", 0.42)), t.get("tex")))
    if not out:
        raise RuntimeError("Could not extract donor GT3 wheel from p992gt3r")
    return list(target_pivot), out


def _load_native_wheel(cid, cache_dir, target_pivot, badge_tile=None):
    """Loads native steering wheel from wheel_cache if available, else preserves existing native wheel
    from the car's current cockpit.bin, else borrows sculpted V31 GT3 wheel with marque-specific badge_tile."""
    jp = os.path.join(cache_dir, f"wheel_{cid}.json") if cache_dir else ""
    zp = os.path.join(cache_dir, f"wheel_{cid}.npz") if cache_dir else ""
    if not (cache_dir and os.path.isfile(jp) and os.path.isfile(zp)):
        # Try preserving native non-V31 wheel already baked into current cockpit.bin!
        cur_cp = os.path.join(AUTOS_DIR, cid, "cockpit.json")
        cur_cb = os.path.join(AUTOS_DIR, cid, "cockpit.bin")
        if os.path.isfile(cur_cp) and os.path.isfile(cur_cb):
            cj, E, I = bin_kompakt.lesen(cur_cp, cur_cb)
            native = []
            for t in cj.get("teile", []):
                if t.get("gruppe") == "lenkrad" and not t["name"].startswith("INT_Wheel_V31"):
                    sub_E, sub_I = waveA._extract_part(E, I, t)
                    native.append((t["name"], t.get("rolle", "cockpit"), "lenkrad", sub_E, sub_I, float(t.get("rough", 0.42)), t.get("tex")))
            if native:
                piv = (cj.get("lenkrad") or {}).get("pivot") or target_pivot
                return [float(x) for x in piv], native
        return _load_donor_gt3_wheel(target_pivot, badge_tile=badge_tile)
    meta = json.load(open(jp, encoding="utf-8"))
    npz = np.load(zp)
    by_tex = {}
    for p in meta["parts"]:
        tx = p["tex"]
        E = npz[p["e"]].astype(np.float32)
        I = npz[p["i"]].astype(np.uint16)
        if len(I) == 0:
            continue
        by_tex.setdefault(tx, []).append((E, I))
    out = []
    for idx, (tx, chunks) in enumerate(sorted(by_tex.items())):
        e_list, i_list = [], []
        v_off = 0
        for E, I in chunks:
            if v_off + len(E) > 60000 and e_list:
                out.append((f"INT_Wheel_{cid}_{idx}_{len(out)}", "cockpit", "lenkrad",
                            np.vstack(e_list).astype(np.float32), np.concatenate(i_list).astype(np.uint16),
                            0.42, f"img/autos/{cid}/{tx}"))
                e_list, i_list, v_off = [], [], 0
            e_list.append(E.copy())
            i_list.append((I.astype(np.int32) + v_off).astype(np.uint16))
            v_off += len(E)
        if e_list:
            out.append((f"INT_Wheel_{cid}_{idx}", "cockpit", "lenkrad",
                        np.vstack(e_list).astype(np.float32), np.concatenate(i_list).astype(np.uint16),
                        0.42, f"img/autos/{cid}/{tx}"))
    if not out:
        return _load_donor_gt3_wheel(target_pivot)
    return [float(x) for x in meta["pivot_app"]], out


def _auto_part_names_matching(aj, pred):
    return [t["name"] for t in aj.get("teile", []) if t.get("gruppe") != "rad" and pred(t)]


# All dimensions measured directly from the 5 imported auto.bin models (OmegaSim +X left, +Y up, +Z front):
CONFIGS = {
    "vantagegte": dict(
        cw=0.790, roof_hw=0.580, roof_arch_y=0.048, roof_rise_rear=0.030, dx=0.380,
        y_floor=0.145, y_door_top=0.825, y_ws_base=0.845,
        z_ws_base=0.710, z_ws_outer=0.410,
        y_hdr=1.080, z_hdr=0.280, z_rear=-0.950,
        a_pillar_mid=(0.715, 0.960, 0.440),
        vr_eye=[0.380, 0.945, -0.340], cockpit_fov=68, cockpit_neig=4.2,
        sw_pivot=[0.380, 0.725, 0.045], sw_tilt=14.0, sw_fak=2.6, badge_tile=(0, 6),
        y_dash_top=0.785, z_dash_front=0.210, z_seat=-0.460,
        ddu_center=(0.380, 0.818, 0.222), ddu_size=(0.166, 0.078), ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON, top_tile=waveA.T_ALCANTARA, console_style="gt3", x_con=-0.035,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(0.0, 1.015, 0.240), mir_m_r=(0.084, 0.021), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.12, -2.35],
        side_mirrors={
            "L": (1.010, 0.860, 0.250, 0.062, 0.034, 20.0, 2.5, 0.0, [1.070, 0.860, 0.215]),
            "R": (-1.010, 0.860, 0.250, 0.062, 0.034, -20.0, 2.5, 0.0, [-1.070, 0.860, 0.215]),
        },
        hide_pred=lambda t: any(k in t["name"].lower() for k in ("interior", "seatbelt", "grille1", "grille2", "cabin_old")),
    ),
    "corvettec7": dict(
        cw=0.760, roof_hw=0.560, roof_arch_y=0.045, roof_rise_rear=0.020, dx=0.364,
        y_floor=0.140, y_door_top=0.780, y_ws_base=0.745,
        z_ws_base=0.780, z_ws_outer=0.450,
        y_hdr=1.055, z_hdr=0.140, z_rear=-0.880,
        a_pillar_mid=(0.685, 0.905, 0.360),
        vr_eye=[0.364, 0.915, -0.415], cockpit_fov=68, cockpit_neig=4.0,
        sw_pivot=[0.364, 0.711, -0.044], sw_tilt=14.0, sw_fak=2.6,
        y_dash_top=0.750, z_dash_front=0.135, z_seat=-0.520,
        ddu_center=(0.364, 0.778, 0.145), ddu_size=(0.162, 0.074), ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON, top_tile=waveA.T_ALCANTARA, console_style="gt3", x_con=-0.030,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(0.015, 0.995, -0.025), mir_m_r=(0.084, 0.021), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.08, -2.30],
        side_mirrors={
            "L": (0.945, 0.840, 0.025, 0.058, 0.033, 20.0, 2.5, 0.0, [1.010, 0.840, -0.010]),
            "R": (-0.945, 0.840, 0.025, 0.058, 0.033, -20.0, 2.5, 0.0, [-1.010, 0.840, -0.010]),
        },
        hide_pred=lambda t: (
            t["name"].lower().startswith(("int_", "steer_hr_", "screen_", "mirror_mirror"))
            or t["name"].lower().startswith("int_mirror")
        ),
    ),
    "audir8lms": dict(
        cw=0.745, roof_hw=0.550, roof_arch_y=0.045, roof_rise_rear=0.020, dx=0.325,
        y_floor=0.135, y_door_top=0.775, y_ws_base=0.775,
        z_ws_base=1.195, z_ws_outer=0.815,
        y_hdr=1.065, z_hdr=0.630, z_rear=-0.620,
        a_pillar_mid=(0.675, 0.920, 0.820),
        vr_eye=[0.325, 0.910, -0.020], cockpit_fov=68, cockpit_neig=3.8,
        sw_pivot=[0.325, 0.652, 0.361], sw_tilt=13.0, sw_fak=2.6,
        y_dash_top=0.755, z_dash_front=0.570, z_seat=-0.160,
        ddu_center=(0.325, 0.745, 0.595), ddu_size=(0.160, 0.074), ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON, top_tile=waveA.T_ALCANTARA, console_style="gt3", x_con=-0.035,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(-0.095, 1.010, 0.568), mir_m_r=(0.084, 0.021), mir_m_yaw=-8.0,
        mir_m_cam=[0.0, 1.10, -2.25],
        side_mirrors={
            "L": (0.915, 0.852, 0.470, 0.058, 0.033, 18.0, 2.5, 0.0, [0.985, 0.852, 0.435]),
            "R": (-0.915, 0.852, 0.470, 0.058, 0.033, -18.0, 2.5, 0.0, [-0.985, 0.852, 0.435]),
        },
        hide_pred=lambda t: (
            any(k in t["name"].lower() for k in (
                "geo_cockpit_hr", "geo_seat_hr", "geo_steering_wheel_hr", "geo_pad_",
                "geo_int_", "cinture_", "rpm_led_", "geo_lcd_", "ind_led_", "mirror_"
            ))
        ),
    ),
    "countach89": dict(
        cw=0.800, roof_hw=0.565, roof_arch_y=0.035, roof_rise_rear=0.015, dx=0.358,
        y_floor=0.135, y_door_top=0.750, y_ws_base=0.745,
        z_ws_base=1.100, z_ws_outer=0.760,
        y_hdr=1.015, z_hdr=0.240, z_rear=-0.680,
        a_pillar_mid=(0.710, 0.885, 0.580),
        vr_eye=[0.358, 0.865, 0.165], cockpit_fov=68, cockpit_neig=4.2,
        sw_pivot=[0.358, 0.556, 0.708], sw_tilt=18.0, sw_fak=3.2,
        y_dash_top=0.675, z_dash_front=0.825, z_seat=0.020,
        ddu_center=(0.358, 0.715, 0.835), ddu_size=(0.178, 0.074), ddu_tilt=14.0,
        dash_tile=waveA.T_TRIM, top_tile=waveA.T_CARBON, console_style="gt3", x_con=-0.020,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(0.0, 0.945, 0.340), mir_m_r=(0.082, 0.020), mir_m_yaw=-5.0,
        mir_m_cam=[0.0, 1.02, -2.15],
        side_mirrors={
            "L": (0.985, 0.846, 0.620, 0.056, 0.030, 18.0, 2.4, 0.0, [1.050, 0.846, 0.585]),
            "R": (-0.985, 0.846, 0.620, 0.056, 0.030, -18.0, 2.4, 0.0, [-1.050, 0.846, 0.585]),
        },
        hide_pred=lambda t: t["name"] in {"Object_5", "Object_18", "Object_19", "Object_20", "Object_22", "Object_23"},
    ),
    "huracangt3": dict(
        cw=0.775, roof_hw=0.545, roof_arch_y=0.042, roof_rise_rear=0.018, dx=0.330,
        y_floor=0.130, y_door_top=0.755, y_ws_base=0.715,
        z_ws_base=1.365, z_ws_outer=0.950,
        y_hdr=1.030, z_hdr=0.425, z_rear=-0.680,
        a_pillar_mid=(0.680, 0.880, 0.720),
        vr_eye=[0.330, 0.880, -0.020], cockpit_fov=68, cockpit_neig=3.6,
        sw_pivot=[0.330, 0.645, 0.380], sw_tilt=14.0, sw_fak=2.6, badge_tile=(2, 6),
        y_dash_top=0.715, z_dash_front=0.575, z_seat=-0.180,
        ddu_center=(0.330, 0.732, 0.588), ddu_size=(0.162, 0.074), ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON, top_tile=waveA.T_ALCANTARA, console_style="gt3", x_con=-0.035,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(0.0, 0.965, 0.440), mir_m_r=(0.084, 0.021), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.06, -2.25],
        side_mirrors={
            "L": (0.985, 0.725, 0.545, 0.056, 0.032, 18.0, 2.5, 0.0, [1.050, 0.725, 0.510]),
            "R": (-0.985, 0.725, 0.545, 0.056, 0.032, -18.0, 2.5, 0.0, [-1.050, 0.725, 0.510]),
        },
        hide_pred=lambda t: t.get("tex", "") == "tx_interior.webp",
    ),
}


def build_car_cockpit(cid, cfg, wheel_cache_dir):
    cdir = os.path.join(AUTOS_DIR, cid)
    ap = os.path.join(cdir, "auto.json")
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")

    aj = json.load(open(ap, encoding="utf-8"))
    cfg = dict(cfg)
    sw_piv, wheel_parts = _load_native_wheel(cid, wheel_cache_dir, cfg["sw_pivot"], badge_tile=cfg.get("badge_tile"))
    cfg["sw_pivot"] = [round(float(x), 4) for x in sw_piv]

    pb_dash = waveA.AAApart("INT_VR_Dash", rough=0.80, metal=0.08)
    pb_trim = waveA.AAApart("INT_VR_Trim", rough=0.34, metal=0.58)
    pb_con = waveA.AAApart("INT_VR_Console", rough=0.40, metal=0.22)
    pb_gauge = waveA.AAApart("INT_LiveDash", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
    pb_shift = waveA.AAApart("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)
    pb_ctrl = waveA.AAApart("INT_VR_Controls", rough=0.30, metal=0.72)
    pb_seat = waveA.AAApart("INT_VR_Seats", rough=0.78, metal=0.05)
    pb_har = waveA.AAApart("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = waveA.AAApart("INT_VR_RollCage", rough=0.34, metal=0.68)
    pb_cab = waveA.AAApart("INT_VR_Cabin", rough=0.84, metal=0.06)

    waveA._add_curved_gt3_dashboard(pb_dash, pb_trim, pb_gauge, pb_shift, cfg)
    waveA._add_gt3_cabin_shell_doors_and_cage(pb_cab, pb_cage, pb_har, pb_trim, cfg)
    # v2.1.19: Seal front A-pillar / door-cowl corner cheeks tightly so ZERO sky/track leaks through A-pillar seam!
    cw_s = cfg["cw"]
    y_fl_s, y_dt_s = cfg["y_floor"], cfg["y_door_top"]
    z_wo_s, z_wb_s = cfg["z_ws_outer"], cfg["z_ws_base"]
    cheek_len = max(0.32, (z_wb_s - z_wo_s) + 0.28)
    cheek_zc = 0.5 * (z_wo_s - 0.14 + z_wb_s + 0.14)
    cheek_h = max(0.50, y_dt_s - y_fl_s + 0.06)
    for sg in (-1.0, 1.0):
        # Outer dark-trim side cowl & A-pillar gusset overlapping past exterior body shell
        pb_cab.add_box(
            (sg * (cw_s + 0.042), y_fl_s + cheek_h * 0.5 - 0.02, cheek_zc),
            (0.115, cheek_h, cheek_len), waveA.T_TRIM, bevel=0.008, segs=1,
        )
        # Upper door beltline lip bridging snugly outward to exterior door skin (zero daylight slit!)
        pb_cab.add_box(
            (sg * (cw_s + 0.055), y_dt_s - 0.006, 0.5 * (cfg["z_rear"] + z_wo_s + 0.10)),
            (0.115, 0.042, max(0.95, (z_wo_s + 0.16) - cfg["z_rear"])), waveA.T_TRIM, bevel=0.006, segs=1,
        )
    waveA._add_gt3_center_console(pb_con, pb_ctrl, pb_gauge, cfg)
    waveA._add_gt3_footwell_pedals_and_equipment(pb_ctrl, pb_har, pb_con, cfg)
    waveA._add_gt3_bucket_seat_and_harness(pb_seat, pb_har, pb_trim, cfg)

    mir_m_list = []
    waveA._add_center_mirror_and_housing(pb_cab, mir_m_list, cfg)

    side_mir_parts = []
    sp_meta = {"M": {"pos": cfg["mir_m_cam"], "yaw": 0.0}}
    for sk in ("L", "R"):
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = cfg["side_mirrors"][sk]
        pb_cab.add_superellipse_bezel_collar((mx, my, mz), rx, ry, yaw_d, pitch_d, p_exp=p_exp, rim_w=0.0055, depth=0.012, tile=waveA.T_TRIM, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        side_mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": cam_pos, "yaw": round(yaw_d, 1)}

    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, tex=None, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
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
        if count_as == "wheel":
            wheel_tris += len(I_p) // 3
        else:
            cabin_tris += len(I_p) // 3

    for pb in (pb_cab, pb_dash, pb_trim, pb_con, pb_ctrl, pb_seat, pb_har, pb_cage, pb_gauge, pb_shift):
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough)

    for mE, mI in mir_m_list:
        push("INT_Spiegel_M", "spiegel_m", "fest", mE, mI, 0.04)
    for nm, r, grp, sE, sI, rg in side_mir_parts:
        push(nm, r, grp, sE, sI, rg)
    for nm, r, grp, sE, sI, rg, tx in wheel_parts:
        push(nm, r, grp, sE, sI, rg, tex=tx, count_as="wheel")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: non-finite vertices"

    hide_names = sorted(set(_auto_part_names_matching(aj, cfg["hide_pred"])))
    cj_out = {
        "version": 3,
        "style": "vr_v2118_gt3",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in cfg["vr_eye"]],
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": hide_names,
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in cfg["sw_pivot"]],
            "tilt_deg": round(float(cfg["sw_tilt"]), 2),
            "faktor": float(cfg["sw_fak"]),
        },
        "spiegel": sp_meta,
    }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2

    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)
    # Mirror vr_eye / cockpitFov / cockpitNeig / cockpitAusblenden into BOTH auto.json & auto_perf.json!
    for jn in ("auto.json", "auto_perf.json"):
        jp_m = os.path.join(cdir, jn)
        if not os.path.isfile(jp_m):
            continue
        am = json.load(open(jp_m, encoding="utf-8"))
        am["vr_eye"] = cj_out["vr_eye"]
        am["cockpitFov"] = cj_out["cockpitFov"]
        am["cockpitNeig"] = cj_out["cockpitNeig"]
        am["cockpitAusblenden"] = hide_names
        with open(jp_m, "w", encoding="utf-8", newline="\n") as f:
            json.dump(am, f, ensure_ascii=False, indent=1)
    return cabin_tris, wheel_tris, len(b_out) / 1024.0, len(hide_names)


def main():
    args = parse_args()
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    print(f"OmegaSim v2.1.18 AAA 6-DOF VR Cockpits ({len(keys)} cars)...", flush=True)
    for cid in keys:
        c_tris, w_tris, kb, n_hide = build_car_cockpit(cid, CONFIGS[cid], args.wheel_cache)
        print(f"  [OK] {cid:12s} | cabin_tris={c_tris:6d} | wheel_tris={w_tris:5d} | cockpit.bin={kb:6.1f} KB | hide={n_hide}", flush=True)
    print("VR_COCKPIT_V2118_DONE", flush=True)


if __name__ == "__main__":
    main()
