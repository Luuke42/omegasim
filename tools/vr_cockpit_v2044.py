#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.44 — Film-Reference AAA 6-DOF VR Cockpits (Blender 5.3) for:
  1. ferrari499p — Sealed Le Mans Hypercar (LMH) narrow carbon monocoque cockpit
                   with preserved native 499P LMH steering wheel, sculpted carbon
                   DDU visor + LiveDash, angled right-hand endurance switch console,
                   fender-mounted 24-seg superellipse wing mirrors & central rear-view screen.
  2. amggt3evo   — Sealed 2020 Mercedes-AMG GT3 Evo long-hood carbon cabin with
                   preserved native AMG GT3 Evo butterfly wheel, Bosch DDU10 LiveDash,
                   driver-cant switchboard + carbon waterfall, Tilton 3-pedal box,
                   FIA extinguisher, tucked FIA roll cage & 24-seg shaped live mirrors.
  3. corvettec8r — Sealed mid-engine Corvette C8.R / Z06 GT3.R carbon cabin with
                   preserved native Corvette GT3 wheel, sculpted DDU10 visor + LiveDash,
                   driver-cant center console, FIA HANS bucket seat + 6-pt harness &
                   24-seg shaped live mirrors tucked into exterior Corvette pods.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/vr_cockpit_v2044.py -- --wheel-cache <wheel_cache_dir>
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
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--wheel-cache", default=None)
    ap.add_argument("--only", default="ferrari499p,amggt3evo,corvettec8r")
    return ap.parse_args(argv)


def _extract_native_wheel_from_cockpit(cid, cp, cb, skip_tex_suffixes=()):
    """Fallback when --wheel-cache is absent: preserves existing INT_Wheel_<cid>_* meshes
    directly from the car's current cockpit.{json,bin} (excluding rebuilt *_Detail)."""
    old_cj, old_E, old_I = bin_kompakt.lesen(cp, cb)
    pivot = (old_cj.get("lenkrad") or {}).get("pivot")
    skip_suf = tuple(skip_tex_suffixes or ())
    out = []
    prefix = f"INT_Wheel_{cid}_"
    for t in old_cj.get("teile", []):
        nm = t.get("name", "")
        if not nm.startswith(prefix) or nm.endswith("_Detail"):
            continue
        tx = t.get("tex") or ""
        if skip_suf and any(tx.endswith(s) for s in skip_suf):
            continue
        sub_E, sub_I = waveA._extract_part(old_E, old_I, t)
        out.append((nm, t.get("rolle", "cockpit"), "lenkrad", sub_E, sub_I, float(t.get("rough", 0.42)), tx or None))
    if not out or not pivot:
        raise RuntimeError(f"Could not extract preserved native wheel from {cp}")
    return [float(x) for x in pivot], out


def _load_native_wheel(cid, cache_dir, cp, cb, delta_pivot=(0.0, 0.0, 0.0), skip_srcs=(), skip_tex_suffixes=()):
    """Loads high-detail native steering wheel meshes from --wheel-cache if present,
    otherwise preserves the exact existing native wheel meshes from current cockpit.{json,bin}."""
    jp = os.path.join(cache_dir, f"wheel_{cid}.json") if cache_dir else ""
    zp = os.path.join(cache_dir, f"wheel_{cid}.npz") if cache_dir else ""
    if not (cache_dir and os.path.isfile(jp) and os.path.isfile(zp)):
        return _extract_native_wheel_from_cockpit(cid, cp, cb, skip_tex_suffixes=skip_tex_suffixes)
    meta = json.load(open(jp, encoding="utf-8"))
    npz = np.load(zp)
    skip_set = set(skip_srcs or ())
    skip_suf = tuple(skip_tex_suffixes or ())

    by_tex = {}
    for p in meta["parts"]:
        if p.get("src") in skip_set:
            continue
        tx = p["tex"]
        if skip_suf and any(tx.endswith(s) for s in skip_suf):
            continue
        E = npz[p["e"]].astype(np.float32)
        I = npz[p["i"]].astype(np.uint16)
        if len(I) == 0:
            continue
        by_tex.setdefault(tx, []).append((E, I))

    out = []
    dx, dy, dz = [float(x) for x in delta_pivot]
    for idx, (tx, chunks) in enumerate(sorted(by_tex.items())):
        e_list, i_list = [], []
        v_off = 0
        for E, I in chunks:
            if v_off + len(E) > 60000 and e_list:
                E_m = np.vstack(e_list).astype(np.float32)
                I_m = np.concatenate(i_list).astype(np.uint16)
                out.append((f"INT_Wheel_{cid}_{idx}_{len(out)}", "cockpit", "lenkrad", E_m, I_m, 0.42, f"img/autos/{cid}/{tx}"))
                e_list, i_list, v_off = [], [], 0
            Ec = E.copy()
            Ec[:, 0] += dx
            Ec[:, 1] += dy
            Ec[:, 2] += dz
            e_list.append(Ec)
            i_list.append((I.astype(np.int32) + v_off).astype(np.uint16))
            v_off += len(Ec)
        if e_list:
            E_m = np.vstack(e_list).astype(np.float32)
            I_m = np.concatenate(i_list).astype(np.uint16)
            out.append((f"INT_Wheel_{cid}_{idx}", "cockpit", "lenkrad", E_m, I_m, 0.42, f"img/autos/{cid}/{tx}"))
    return meta["pivot_app"], out


def _add_lmh_monocoque_shell_and_cage(pb_cab, pb_cage, pb_har, pb_trim, cfg):
    """Sleek Le Mans Hypercar (LMH) narrow carbon monocoque shell tailored to ferrari499p:
    sealed carbon floor, curved firewall, contoured monocoque side sills, forward-swept
    teardrop A-pillars hugging the canopy cleanly, ZERO protruding GT3 door-mirror gusset slabs."""
    cw = cfg["cw"]
    roof_hw = cfg["roof_hw"]
    y_floor = cfg["y_floor"]
    y_door_top = cfg["y_door_top"]
    y_ws = cfg["y_ws_base"]
    y_hdr = cfg["y_hdr"]
    z_ws_c = cfg["z_ws_base"]
    z_ws_o = cfg["z_ws_outer"]
    z_hdr = cfg["z_hdr"]
    z_rear = cfg["z_rear"]
    z_fw = z_ws_c + 0.08

    # 1. Sealed carbon floor pan, forward firewall bulkhead (cleanly below windshield base!) & rear bulkhead
    z_mid = 0.5 * (z_rear + z_fw)
    len_cab = z_fw - z_rear
    fw_h = max(0.35, (y_ws - 0.020) - y_floor)
    pb_cab.add_box((0.0, y_floor - 0.015, z_mid), (cw * 2.18, 0.036, len_cab + 0.14), waveA.T_CARBON, bevel=0.008, segs=1, u_scale=7.0, v_scale=7.0)
    pb_cab.add_box((0.0, y_floor + fw_h * 0.5, z_fw + 0.015), (cw * 2.18, fw_h, 0.044), waveA.T_CARBON, bevel=0.008, segs=1, u_scale=7.0, v_scale=7.0)
    pb_cab.add_box((0.0, 0.5 * (y_floor + y_hdr), z_rear - 0.020), (cw * 2.16, (y_hdr - y_floor) + 0.08, 0.048), waveA.T_CARBON, bevel=0.010, segs=1, u_scale=7.0, v_scale=7.0)
    # Recessed Lexan/carbon rear bulkhead window surround
    pb_trim.add_box((0.0, y_floor + (y_hdr - y_floor) * 0.64, z_rear + 0.006), (roof_hw * 1.45, (y_hdr - y_floor) * 0.30, 0.014), waveA.T_TRIM, bevel=0.004, segs=1)

    # 2. Clean contoured carbon monocoque side tubs & low slim door sill caps (fine 7.0 twill weave!)
    door_h = y_door_top - y_floor
    for sg in (-1.0, 1.0):
        pb_cab.add_box((sg * (cw + 0.020), y_floor + door_h * 0.50, z_mid), (0.044, door_h + 0.02, len_cab + 0.08), waveA.T_CARBON, bevel=0.012, segs=2, u_scale=7.0, v_scale=7.0)
        pb_cab.add_box((sg * (cw - 0.006), y_door_top - 0.016, z_mid), (0.046, 0.034, len_cab + 0.04), waveA.T_ALCANTARA, bevel=0.012, segs=2, u_scale=4.0, v_scale=4.0)
        # Sleek aluminum door pull strap & recessed grab rail flush on door card
        pb_trim.add_box((sg * (cw - 0.014), y_floor + door_h * 0.62, cfg["z_seat"] + 0.36), (0.014, 0.034, 0.085), waveA.T_ALU, bevel=0.003, segs=1)
        pb_har.add_box((sg * (cw - 0.018), y_floor + door_h * 0.42, cfg["z_seat"] + 0.36), (0.010, 0.110, 0.028), waveA.T_HARNESS, bevel=0.002, segs=1)

    # 3. Sleek LMH Arched Alcantara roof headliner, swept A-pillars & sealed upper canopy corners
    w_top = roof_hw
    roof_arch = float(cfg.get("roof_arch_y", 0.042))
    y_cant = y_hdr - roof_arch
    hl_rings = []
    for i in range(16 + 1):
        u = -1.0 + 2.0 * (i / 16.0)
        x = u * (w_top + 0.045)
        drop = roof_arch * (abs(u) ** 2.0)
        y_f = y_hdr - drop
        y_b = y_hdr + 0.025 - drop
        z_m = 0.5 * (z_hdr + z_rear)
        ring = [
            (x, y_f, z_hdr + 0.025),
            (x, 0.5 * (y_f + y_b), z_m),
            (x, y_b, z_rear - 0.04),
            (x, y_b + 0.032, z_rear - 0.04),
            (x, 0.5 * (y_f + y_b) + 0.032, z_m),
            (x, y_f + 0.032, z_hdr + 0.025),
        ]
        hl_rings.append(ring)
    pb_cab.add_loft(hl_rings, waveA.T_ALCANTARA, closed_ring=True, cap_ends=True, u_scale=4.0, v_scale=4.0)
    hdr_pts = [(-w_top - 0.02 + 2.0 * (w_top + 0.02) * (k / 12.0), y_hdr - roof_arch * (abs(-1.0 + 2.0 * k / 12.0) ** 2.0), z_hdr + 0.012) for k in range(13)]
    pb_cab.add_curved_tube(hdr_pts, 0.020, waveA.T_TRIM, segs=24, cap_ends=True)

    rc_r = 0.0155
    cage_top_y = y_cant - 0.004
    cage_top_z = z_hdr - 0.012
    cage_w_top = w_top - 0.010
    cage_w_bot = cw - 0.016
    for sg in (-1.0, 1.0):
        # Forward-swept LMH A-pillar & sealed upper canopy corner collar
        p_a0 = (sg * (cw - 0.004), y_door_top - 0.008, z_ws_o + 0.020)
        p_a1 = (sg * (cw + (w_top - cw) * 0.52), y_door_top + (y_cant - y_door_top) * 0.52, z_ws_o + (z_hdr - z_ws_o) * 0.52)
        p_a2 = (sg * (w_top - 0.002), y_cant - 0.002, z_hdr + 0.008)
        p_b2 = (sg * (w_top - 0.002), y_cant + 0.020, z_rear + 0.06)
        p_b0 = (sg * (cw - 0.006), y_door_top, z_rear + 0.04)
        pb_cab.add_curved_tube([p_a0, p_a1, p_a2, p_b2], 0.028, waveA.T_TRIM, segs=24)
        pb_cab.add_tube(p_b0, p_b2, 0.028, waveA.T_TRIM, segs=24)

        p_rb = (sg * cage_w_bot, y_floor + 0.032, z_rear + 0.08)
        p_rt = (sg * cage_w_top, cage_top_y + 0.020, z_rear + 0.10)
        p_ft = (sg * cage_w_top, cage_top_y, cage_top_z)
        p_fm = (sg * (cage_w_top + (cage_w_bot - cage_w_top) * 0.52), y_door_top + (cage_top_y - y_door_top) * 0.48, z_ws_o + (cage_top_z - z_ws_o) * 0.48)
        p_fb = (sg * cage_w_bot, y_door_top - 0.030, z_ws_o)
        pb_cage.add_curved_tube([p_rb, p_rt, p_ft, p_fm, p_fb], rc_r, waveA.T_CAGE, segs=24)
        pb_cage.add_tube((sg * cage_w_bot, y_floor + 0.11, z_rear + 0.10), (sg * cage_w_bot, y_door_top - 0.16, z_ws_o - 0.04), 0.0135, waveA.T_CAGE, segs=24)

    pb_cage.add_tube((-cage_w_top, cage_top_y + 0.020, z_rear + 0.10), (cage_w_top, cage_top_y + 0.020, z_rear + 0.10), rc_r, waveA.T_CAGE, segs=24)
    pb_cab.add_curved_tube([(-cage_w_top + 2.0 * cage_w_top * (k / 8.0), y_hdr - roof_arch * (abs(-1.0 + 2.0 * k / 8.0) ** 2.0) - 0.004, cage_top_z) for k in range(9)], 0.0165, waveA.T_TRIM, segs=24, cap_ends=True)
    pb_cage.add_tube((-cage_w_bot, y_floor + 0.40, z_rear + 0.09), (cage_w_bot, y_floor + 0.40, z_rear + 0.09), 0.015, waveA.T_CAGE, segs=24)


def _add_lmh_narrow_console_and_footwell(pb_con, pb_ctrl, pb_gauge, pb_har, cfg):
    """Custom narrow Le Mans Hypercar (LMH) carbon cockpit center console & 2-pedal cradle
    specifically tailored to the 0.90 m wide Ferrari 499P monocoque tub."""
    dx = cfg["dx"]
    cw = cfg["cw"]
    y_floor = cfg["y_floor"]
    z_fw = cfg["z_ws_base"] - 0.04
    z_dash_front = cfg["z_dash_front"]
    z_seat = cfg["z_seat"]
    y_dash_top = cfg["y_dash_top"]
    sw_pivot = cfg["sw_pivot"]
    tilt_deg = cfg["sw_tilt"]

    # 1. Right-side endurance carbon console & switchboard canted toward LHD LMH driver
    x_con = cfg["x_con"]  # -0.185 (right side of narrow LMH tub!)
    con_w = 0.165
    con_h = 0.155
    con_rot = (math.radians(22.0), math.radians(-18.0), 0.0)
    con_y = min(y_dash_top - 0.115, y_floor + 0.34)
    con_z = z_dash_front - 0.08
    c_mat = Matrix.Translation(Vector((x_con, con_y, con_z))) @ waveA._rot_mat(con_rot)

    # Carbon monocoque side spine running along right-hand flank
    pb_con.add_box((-0.24, y_floor + 0.14, 0.5 * (z_seat + z_fw)), (0.28, 0.24, (z_fw - z_seat) + 0.12), waveA.T_CARBON, bevel=0.020, segs=2, u_scale=4.4, v_scale=4.4)
    pb_con.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.050))), (con_w + 0.026, con_h + 0.024, 0.090), waveA.T_CARBON, bevel=0.010, segs=2, u_scale=4.4, v_scale=4.4)
    pb_con.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.004))), (con_w + 0.012, con_h + 0.010, 0.006), waveA.T_TRIM, bevel=0.002, segs=1)
    pb_gauge.add_panel_quad(c_mat @ Vector((0.0, 0.0, -0.001)), con_w, con_h, waveA.T_SWITCHES, sub=waveA.UV_SWITCH_FULL, rot_euler=con_rot)

    for i in range(4):
        sx = con_w * (0.30 - i * 0.20)
        sy = -con_h * 0.03
        pb_ctrl.add_toggle_switch(c_mat @ Vector((sx, sy, -0.0018)), rot_euler=con_rot, flipped_up=(i in (0, 2, 3)), guarded=(i == 0))
    for rx in (con_w * 0.34, -con_w * 0.34):
        pb_ctrl.add_rotary_knob(c_mat @ Vector((rx, -con_h * 0.30, -0.0018)), rot_euler=con_rot, radius=0.009, depth=0.011, tile=waveA.T_TRIM)

    # 2. Carbon quick-release steering column & telemetry loom
    col_dir = Vector((0.0, -math.sin(math.radians(tilt_deg)), math.cos(math.radians(tilt_deg))))
    p_c0 = Vector(sw_pivot) + col_dir * 0.036
    p_c1 = Vector(sw_pivot) + col_dir * 0.260
    pb_ctrl.add_tube(p_c0, p_c0 + col_dir * 0.045, 0.028, waveA.T_ALU, segs=24, r1=0.032)
    pb_ctrl.add_tube(p_c0 + col_dir * 0.042, p_c1, 0.032, waveA.T_CARBON, segs=24, r1=0.042)

    # 3. Deep LMH footwell with billet 2-pedal box (brake + throttle) & twin master cylinders
    ped_z = min(z_fw - 0.08, z_dash_front + 0.24)
    pb_ctrl.add_box((dx, y_floor + 0.012, ped_z - 0.14), (0.28, 0.010, 0.24), waveA.T_ALU, bevel=0.003, segs=1)
    pb_ctrl.add_box((dx, y_floor + 0.026, ped_z + 0.03), (0.24, 0.032, 0.11), waveA.T_TRIM, bevel=0.004, segs=1)
    for mx_off in (-0.04, 0.04):
        pb_ctrl.add_tube((dx + mx_off, y_floor + 0.052, ped_z + 0.01), (dx + mx_off, y_floor + 0.052, ped_z + 0.10), 0.014, waveA.T_ALU, segs=24)
    for px_off, pw, ph in ((0.058, 0.064, 0.115), (-0.058, 0.052, 0.135)):
        px = dx + px_off
        py_pad = y_floor + 0.125
        pb_ctrl.add_tube((px, y_floor + 0.034, ped_z + 0.018), (px, py_pad + 0.015, ped_z - 0.006), 0.0075, waveA.T_TRIM, segs=24)
        pb_ctrl.add_box((px, py_pad, ped_z - 0.012), (pw, ph, 0.012), waveA.T_ALU, rot_euler=(math.radians(20.0), 0.0, 0.0), bevel=0.003, segs=1)

    # 4. Compact FIA red extinguisher mounted neatly along right-hand floorwell
    ex_x = -0.22
    ex_z = z_dash_front + 0.02
    ex_y = y_floor + 0.068
    pb_har.add_tube((ex_x - 0.11, ex_y, ex_z), (ex_x + 0.11, ex_y, ex_z), 0.048, waveA.T_EXTING, segs=24, label_along_axis=True)
    pb_har.add_sphere((ex_x - 0.11, ex_y, ex_z), 0.048, waveA.T_HARNESS, segs=24, rings=8, scale=(0.50, 1.0, 1.0))
    pb_har.add_sphere((ex_x + 0.11, ex_y, ex_z), 0.048, waveA.T_HARNESS, segs=24, rings=8, scale=(0.50, 1.0, 1.0))
    for sx_st in (-0.055, 0.055):
        pb_ctrl.add_tube((ex_x + sx_st - 0.010, ex_y, ex_z), (ex_x + sx_st + 0.010, ex_y, ex_z), 0.052, waveA.T_ALU, segs=24)


def _add_mercora_wheel_hub_star(pb_whl, center=(0.4067, 0.7360, -0.2145), tilt_deg=4.5):
    """Replaces the 3-pointed Mercedes star (Object_28) on the AMG GT3 Evo wheel hub
    with a crisp 3D brushed-silver 4-point MERCORA compass star & outer bezel ring."""
    cx, cy, cz = center
    rot = (math.radians(tilt_deg), 0.0, 0.0)
    mat = Matrix.Translation(Vector((cx, cy, cz))) @ waveA._rot_mat(rot)
    # Recessed dark backing disc
    pb_whl.add_tube(mat @ Vector((0.0, 0.0, 0.0020)), mat @ Vector((0.0, 0.0, -0.0012)), 0.0315, waveA.T_TRIM, segs=24)
    # Outer brushed-silver ring (24-segment torus-like collar built from 24 small segments)
    R = 0.0305
    r_tube = 0.0024
    segs = 24
    for i in range(segs):
        a0 = 2.0 * math.pi * i / segs
        a1 = 2.0 * math.pi * (i + 1) / segs
        p0 = mat @ Vector((R * math.cos(a0), R * math.sin(a0), -0.0022))
        p1 = mat @ Vector((R * math.cos(a1), R * math.sin(a1), -0.0022))
        pb_whl.add_tube(p0, p1, r_tube, waveA.T_ALU, segs=8)
    # 4 tapered silver compass star rays (N, E, S, W) + raised center jewel
    for ang_deg in (0.0, 90.0, 180.0, 270.0):
        a = math.radians(ang_deg)
        p_in = mat @ Vector((0.004 * math.cos(a), 0.004 * math.sin(a), -0.0036))
        p_out = mat @ Vector((0.0285 * math.cos(a), 0.0285 * math.sin(a), -0.0022))
        pb_whl.add_tube(p_in, p_out, 0.0044, waveA.T_ALU, segs=8, r1=0.0011)
    # Subtle 4 diagonal inner diamond accents
    for ang_deg in (45.0, 135.0, 225.0, 315.0):
        a = math.radians(ang_deg)
        p_in = mat @ Vector((0.0, 0.0, -0.0034))
        p_out = mat @ Vector((0.0115 * math.cos(a), 0.0115 * math.sin(a), -0.0024))
        pb_whl.add_tube(p_in, p_out, 0.0024, waveA.T_ALU, segs=6, r1=0.0008)
    pb_whl.add_sphere(mat @ Vector((0.0, 0.0, -0.0032)), 0.0052, waveA.T_ALU, segs=16, rings=8, scale=(1.0, 1.0, 0.55))


def _add_corvette_wheel_switchgear(pb_whl, sw_pivot, tilt_deg=14.0):
    """Enriches the native Corvette C8.R GT3 wheel center face with tactile 3D
    rotary encoders (TC/MAP/ABS), guarded thumb push-buttons, machined shift-LED housing,
    and a sculpted billet center medallion (all in gruppe='lenkrad' so it rotates seamlessly)."""
    px, py, pz = sw_pivot
    # Native wheel front face sits at Z = +0.1045 (0.041 m toward driver from pivot Z=0.1453)
    rot = (math.radians(tilt_deg), 0.0, 0.0)
    mat = Matrix.Translation(Vector((px, py + 0.004, pz - 0.0425))) @ waveA._rot_mat(rot)

    # 1. Machined billet top shift-LED bezel bar across upper brow of wheel hub
    pb_whl.add_box_mat(mat @ Matrix.Translation(Vector((0.0, 0.056, -0.002))), (0.106, 0.014, 0.008), waveA.T_TRIM, bevel=0.0025, segs=1)
    for k in range(7):
        lx = -0.042 + k * 0.014
        tile = waveA.T_EXTING if k >= 5 else (waveA.T_ALU if k >= 3 else waveA.T_HARNESS)
        pb_whl.add_box_mat(mat @ Matrix.Translation(Vector((lx, 0.056, -0.0065))), (0.0085, 0.0065, 0.0025), tile, bevel=0.001, segs=1)

    # 2. Central machined CORVARA billet hub crest (hexagonal dark recess + brushed-silver twin chevron)
    pb_whl.add_tube(mat @ Vector((0.0, 0.014, 0.001)), mat @ Vector((0.0, 0.014, -0.0045)), 0.019, waveA.T_TRIM, segs=24)
    pb_whl.add_tube(mat @ Vector((0.0, 0.014, -0.0038)), mat @ Vector((0.0, 0.014, -0.0052)), 0.0165, waveA.T_ALU, segs=24, r1=0.0145)
    pb_whl.add_box_mat(mat @ Matrix.Translation(Vector((-0.0055, 0.014, -0.0060))) @ waveA._rot_mat((0.0, 0.0, math.radians(22.0))), (0.009, 0.0045, 0.002), waveA.T_EXTING, bevel=0.0008, segs=1)
    pb_whl.add_box_mat(mat @ Matrix.Translation(Vector((0.0055, 0.014, -0.0060))) @ waveA._rot_mat((0.0, 0.0, math.radians(-22.0))), (0.009, 0.0045, 0.002), waveA.T_TRIM, bevel=0.0008, segs=1)

    # 3. Three tactile knurled rotary encoders across lower face (TC left, MAP center, ABS right)
    for rx, r_tile in ((0.036, waveA.T_ALU), (0.0, waveA.T_EXTING), (-0.036, waveA.T_HARNESS)):
        pb_whl.add_rotary_knob(mat @ Vector((rx, -0.024, -0.001)), rot_euler=rot, radius=0.0092, depth=0.0105, tile=waveA.T_TRIM, accent_tile=r_tile)

    # 4. Six symmetrical thumb push-buttons with anodized collars (3 left, 3 right)
    for sx in (0.068, -0.068):
        for j, (sy, b_tile) in enumerate(((0.032, waveA.T_EXTING), (0.010, waveA.T_ALU), (-0.012, waveA.T_HARNESS))):
            pb_whl.add_tube(mat @ Vector((sx, sy, 0.001)), mat @ Vector((sx, sy, -0.0055)), 0.0068, waveA.T_ALU, segs=20, r1=0.0062)
            pb_whl.add_tube(mat @ Vector((sx, sy, -0.0045)), mat @ Vector((sx, sy, -0.0082)), 0.0048, b_tile, segs=20)


def _auto_part_names_matching(aj, pred):
    return [t["name"] for t in aj.get("teile", []) if t.get("gruppe") != "rad" and pred(t)]


CONFIGS = {
    "ferrari499p": dict(
        lmh_narrow=True,
        skip_dash_ddu=True,
        wheel_live_dash=dict(
            # Mounted flush inside the native 499P steering wheel screen cavity
            # (measured tx_display.webp: X[0.0952..0.1960], Y[0.6023..0.6680], Z=0.6742;
            # keeps vertical KERS green/yellow/red LED bar X[0.0956..0.0998] cleanly visible on right!)
            center=(0.1476, 0.6352, 0.6725),
            size=(0.0942, 0.0630),
            tilt_deg=0.6,
            shift_center=(0.1456, 0.6805, 0.6695),
            shift_size=(0.086, 0.0052),
        ),
        cw=0.452, roof_hw=0.382, roof_arch_y=0.044, dx=0.146,
        y_floor=0.125, y_door_top=0.635, y_ws_base=0.638,
        z_ws_base=1.245, z_ws_outer=0.845,
        y_hdr=0.924, z_hdr=0.685, z_rear=-0.200,
        vr_eye=[0.146, 0.784, 0.265], cockpit_fov=68, cockpit_neig=2.6,
        sw_pivot=[0.146, 0.610, 0.685], sw_tilt=12.0, sw_fak=2.2,
        y_dash_top=0.632, z_dash_front=0.835, z_seat=-0.025,
        ddu_center=(0.146, 0.678, 0.888), ddu_size=(0.156, 0.068), ddu_tilt=13.0,
        dash_tile=waveA.T_CARBON, top_tile=waveA.T_ALCANTARA, console_style="lmh", x_con=-0.185,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(-0.015, 0.848, 0.705), mir_m_r=(0.082, 0.021), mir_m_yaw=-8.0,
        mir_m_cam=[0.0, 0.96, -2.50],
        # Exterior fender-mounted wing mirror pods measured at X=±0.915, Y=0.760, Z=0.915
        side_mirrors={
            "L": (0.915, 0.760, 0.910, 0.056, 0.032, 16.0, 2.6, 0.0, [0.975, 0.760, 0.880]),
            "R": (-0.915, 0.760, 0.910, 0.056, 0.032, -16.0, 2.6, 0.0, [-0.975, 0.760, 0.880]),
        },
        skip_wheel_srcs=(),
        skip_wheel_tex_suffixes=("tx_display.webp",),
        hide_pred=lambda t: (
            t["name"].startswith(("int_cag_", "STEER_HR_", "sw_metal", "display_", "DISPLAY2_",
                                  "LED_", "TAG_", "frontcos_", "uppercos_", "MIRROR_C_",
                                  "mirrors-glass_", "mesh_int_glass_"))
            or t["name"] in {"Object-26_Glass_0", "Object-27_Glass_0"}
        ),
    ),
    "amggt3evo": dict(
        lmh_narrow=False,
        cw=0.798, roof_hw=0.595, roof_arch_y=0.055, roof_rise_rear=0.045, dx=0.407,
        y_floor=0.145, y_door_top=0.835, y_ws_base=0.850,
        z_ws_base=0.545, z_ws_outer=0.255,
        y_hdr=1.178, z_hdr=-0.180, z_rear=-1.04,
        a_pillar_mid=(0.748, 1.035, -0.058),
        vr_eye=[0.407, 0.955, -0.618], cockpit_fov=68, cockpit_neig=5.4,
        sw_pivot=[0.407, 0.727, -0.146], sw_tilt=14.0, sw_fak=2.6,
        y_dash_top=0.835, z_dash_front=0.075, z_seat=-0.70,
        # Bosch DDU10 cleanly proud of z_dash_front for 100% unobstructed view
        ddu_center=(0.407, 0.822, 0.068), ddu_size=(0.168, 0.078), ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON, top_tile=waveA.T_ALCANTARA, console_style="amg", x_con=-0.030,
        add_sunstrip=True, sunstrip_t=0.10,
        mir_m_center=(0.0, 1.088, -0.095), mir_m_r=(0.088, 0.022), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.18, -2.35],
        # Snapped dead-center onto measured exterior AMG mirror glass (Object_118: X=±0.956, Y=0.928, Z=-0.031, yaw=±25°)
        side_mirrors={
            "L": (0.956, 0.928, -0.036, 0.066, 0.035, 25.0, 2.5, 0.0, [1.020, 0.928, -0.068]),
            "R": (-0.956, 0.928, -0.036, 0.066, 0.035, -25.0, 2.5, 0.0, [-1.020, 0.928, -0.068]),
        },
        # Strip original 3-pointed Mercedes star (Object_28) and replace with 3D 4-point MERCORA compass star!
        skip_wheel_srcs=("Object_28",),
        hide_pred=lambda t: (
            t["name"] in {
                "Object_6", "Object_10", "Object_12", "Object_14", "Object_16", "Object_18",
                "Object_24", "Object_26", "Object_28", "Object_36", "Object_38",
                "Object_58", "Object_60", "Object_62", "Object_64", "Object_66", "Object_68",
                "Object_70", "Object_72", "Object_74", "Object_102", "Object_104",
                "Object_114", "Object_118",
            }
        ),
    ),
    "corvettec8r": dict(
        lmh_narrow=False,
        cw=0.742, roof_hw=0.555, roof_arch_y=0.042, roof_rise_rear=0.025, dx=0.316,
        y_floor=0.130, y_door_top=0.745, y_ws_base=0.768,
        z_ws_base=1.045, z_ws_outer=0.680,
        y_hdr=1.055, z_hdr=0.185, z_rear=-0.78,
        a_pillar_mid=(0.684, 0.905, 0.436),
        vr_eye=[0.316, 0.878, -0.275], cockpit_fov=66, cockpit_neig=3.5,
        sw_pivot=[0.316, 0.655, 0.145], sw_tilt=14.0, sw_fak=2.6,
        y_dash_top=0.742, z_dash_front=0.325, z_seat=-0.39,
        # Dead-on Corvette C8.R dash display seated cleanly proud of z_dash_front
        ddu_center=(0.316, 0.735, 0.318), ddu_size=(0.166, 0.076), ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON, top_tile=waveA.T_ALCANTARA, console_style="gt3", x_con=-0.040,
        add_sunstrip=True, sunstrip_t=0.09,
        mir_m_center=(0.0, 0.975, 0.215), mir_m_r=(0.086, 0.021), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.08, -2.30],
        # Tucked cleanly inside real exterior Corvette wing mirror pods (Object_188 measured at X=±0.975, Y=0.784, Z=0.378)
        side_mirrors={
            "L": (0.975, 0.784, 0.378, 0.056, 0.034, 15.0, 2.5, 0.0, [1.035, 0.784, 0.345]),
            "R": (-0.975, 0.784, 0.378, 0.056, 0.034, -15.0, 2.5, 0.0, [-1.035, 0.784, 0.345]),
        },
        skip_wheel_srcs=(),
        hide_pred=lambda t: (
            t.get("tex", "") in ("tx_cockpit.webp", "tx_interior.webp")
            # Hide interior cockpit meshes, static mirror glass, reversed windshield banner (Object_174)
            # and horizontal windshield/polycarbonate glass slice (Object_176, Object_180, Object_194, Object_200)
            or t["name"] in {"Object_174", "Object_176", "Object_180", "Object_188", "Object_194", "Object_200"}
        ),
    ),
}


def build_car_cockpit(cid, cfg, wheel_cache_dir):
    cdir = os.path.join(AUTOS_DIR, cid)
    ap = os.path.join(cdir, "auto.json")
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")

    aj = json.load(open(ap, encoding="utf-8"))
    native_piv, wheel_parts = _load_native_wheel(
        cid, wheel_cache_dir, cp, cb,
        delta_pivot=(0.0, 0.0, 0.0),
        skip_srcs=cfg.get("skip_wheel_srcs", ()),
        skip_tex_suffixes=cfg.get("skip_wheel_tex_suffixes", ()),
    )
    cfg = dict(cfg)
    cfg["sw_pivot"] = [round(float(x), 4) for x in native_piv]

    pb_dash = waveA.AAApart("INT_VR_Dash", rough=0.80, metal=0.08)
    pb_trim = waveA.AAApart("INT_VR_Trim", rough=0.34, metal=0.58)
    pb_con = waveA.AAApart("INT_VR_Console", rough=0.40, metal=0.22)
    wld = cfg.get("wheel_live_dash")
    if wld:
        pb_gauge = waveA.AAApart("INT_LiveDash", gruppe="lenkrad", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
        pb_con_face = waveA.AAApart("INT_VR_ConsoleFace", gruppe="cockpit", rolle="cockpit_emissive", rough=0.08, metal=0.02, open_driver_facing=True)
        pb_shift = waveA.AAApart("INT_VR_ShiftLED", gruppe="lenkrad", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)
        # Mount INT_LiveDash & INT_VR_ShiftLED directly inside the native 499P LMH steering wheel cavity!
        pb_gauge.add_panel_quad(
            wld["center"], wld["size"][0], wld["size"][1],
            waveA.T_GT3_DASH, sub=waveA.UV_GT3_FULL,
            rot_euler=(math.radians(wld["tilt_deg"]), 0.0, 0.0),
        )
        pb_shift.add_panel_quad(
            wld["shift_center"], wld["shift_size"][0], wld["shift_size"][1],
            waveA.T_GT3_DASH, sub=waveA.UV_SHIFT_ROW,
            rot_euler=(math.radians(wld["tilt_deg"]), 0.0, 0.0),
        )
    else:
        pb_gauge = waveA.AAApart("INT_LiveDash", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
        pb_con_face = pb_gauge
        pb_shift = waveA.AAApart("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)

    pb_ctrl = waveA.AAApart("INT_VR_Controls", rough=0.30, metal=0.72)
    pb_seat = waveA.AAApart("INT_VR_Seats", rough=0.78, metal=0.05)
    pb_har = waveA.AAApart("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = waveA.AAApart("INT_VR_RollCage", rough=0.34, metal=0.68)
    pb_cab = waveA.AAApart("INT_VR_Cabin", rough=0.84, metal=0.06)
    pb_whl_ex = waveA.AAApart(f"INT_Wheel_{cid}_Detail", gruppe="lenkrad", rolle="cockpit", rough=0.26, metal=0.76)

    if cid == "amggt3evo":
        _add_mercora_wheel_hub_star(pb_whl_ex, center=(0.4067, 0.7360, -0.2145), tilt_deg=4.5)
    elif cid == "corvettec8r":
        _add_corvette_wheel_switchgear(pb_whl_ex, cfg["sw_pivot"], tilt_deg=cfg["sw_tilt"])

    waveA._add_curved_gt3_dashboard(pb_dash, pb_trim, pb_gauge, pb_shift, cfg)
    if cfg.get("lmh_narrow", False):
        _add_lmh_monocoque_shell_and_cage(pb_cab, pb_cage, pb_har, pb_trim, cfg)
        _add_lmh_narrow_console_and_footwell(pb_con, pb_ctrl, pb_con_face, pb_har, cfg)
    else:
        waveA._add_gt3_cabin_shell_doors_and_cage(pb_cab, pb_cage, pb_har, pb_trim, cfg)
        waveA._add_gt3_center_console(pb_con, pb_ctrl, pb_con_face, cfg)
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

    pb_list = [pb_cab, pb_dash, pb_trim, pb_con, pb_ctrl, pb_seat, pb_har, pb_cage, pb_gauge, pb_shift]
    if pb_con_face is not pb_gauge:
        pb_list.append(pb_con_face)
    for pb in pb_list:
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough)

    for mE, mI in mir_m_list:
        push("INT_Spiegel_M", "spiegel_m", "fest", mE, mI, 0.04)

    for nm, r, grp, sE, sI, rg in side_mir_parts:
        push(nm, r, grp, sE, sI, rg)

    for nm, r, grp, sE, sI, rg, tx in wheel_parts:
        push(nm, r, grp, sE, sI, rg, tex=tx, count_as="wheel")

    E_wx, I_wx = pb_whl_ex.finalize_to_arrays()
    if len(I_wx) > 0:
        push(pb_whl_ex.name, pb_whl_ex.rolle, pb_whl_ex.gruppe, E_wx, I_wx, pb_whl_ex.rough, count_as="wheel")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: non-finite vertices"

    hide_names = sorted(set(_auto_part_names_matching(aj, cfg["hide_pred"])))

    cj_out = {
        "version": 3,
        "style": "vr_v2044_lmh" if cfg.get("lmh_narrow") else "vr_v2044_gt3",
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
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    return cabin_tris, wheel_tris, len(b_out) / 1024.0, len(hide_names)


def main():
    args = parse_args()
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    print(f"OmegaSim v2.0.44 AAA 6-DOF VR Cockpits ({len(keys)} cars)...", flush=True)
    for cid in keys:
        c_tris, w_tris, kb, n_hide = build_car_cockpit(cid, CONFIGS[cid], args.wheel_cache)
        print(f"  [OK] {cid:12s} | cabin_tris={c_tris:6d} | wheel_tris={w_tris:5d} | total={c_tris+w_tris:6d} | cockpit.bin={kb:6.1f} KB | hide={n_hide}", flush=True)
    print("VR_COCKPIT_V2044_DONE", flush=True)


if __name__ == "__main__":
    main()
