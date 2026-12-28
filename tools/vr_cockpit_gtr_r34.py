#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.57 — Film-Reference AAA 6-DOF VR Interior (Blender 5.3) for Nissan Skyline GT-R R34.

Authentic Japanese RHD (Right-Hand Drive) Skyline GT-R R34 V-Spec II interior (~25,000 tris):
  - Sculpted curved R34 driver-oriented dashboard (flocked dark Alcantara upper pad, beveled
    2x2 twill carbon center fascia, glovebox with chrome latch, twin slatted HVAC louvers)
  - Iconic R34 Center-Top Multi-Function Display (MFD) Pod angled +15° toward the RHD driver
    with LIVE glowing OmegaSim digital telemetry (RPM bar, KM/H, Gear, LIVE Boost bar) + 6 tactile buttons
  - Sculpted Driver Instrument Binnacle behind the wheel with 32-seg brushed-aluminum gauge rings:
      * LIVE Nismo-style white-face 10,000 RPM Tachometer
      * LIVE Analog Speedometer + Digital Odometer
      * LIVE Water Temp & Fuel auxiliary dials
      * Recessed LIVE Shift-LED strip (cockpit_shift)
  - Center stack with 3 LIVE auxiliary analog dials (TURBO BAR, OIL BAR, TEMP °C) in 32-seg bezels,
    recessed JDM climate/audio controls with knurled rotary encoders & backlit switch panel
  - Bespoke 36-segment 3-Spoke R34 GT-R Steering Wheel (gruppe='lenkrad', animated around exact column axis):
      * Contoured perforated suede/leather grip with ergonomic 10-and-2 thumb bolsters & red 12-o'clock stitch
      * Sculpted brushed-gunmetal 3 spokes with chamfered relief cutouts, airbag boss & 3D R·34 medallion
      * Column shroud + twin turn-signal & wiper stalks
  - Carbon-trimmed transmission tunnel with pleated leather shift boot, billet titanium 6-speed Getrag
    shift knob, leather-wrapped pull handbrake lever with aluminum button, and padded armrest lid
  - Dual sculpted R34 GT-R V-Spec sport bucket seats (RHD driver safely behind vr_eye + full LHD passenger
    seat for immersive 6-DOF VR!), red 4-point harnesses, drilled billet 3-pedal box + dead pedal
  - Sculpted left & right R34 door cards (armrests, grab handles, latches, switches, 32-seg speaker rings),
    Alcantara headliner, A/B/C-pillars, sun visors, dome light, rear parcel shelf & tucked clubsport half-cage
  - 3 LIVE 3D Mirrors (spiegel_l, spiegel_r tucked flush into exterior R34 mirror pods; spiegel_m windshield stalk)

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background ^
    --python tools/vr_cockpit_gtr_r34.py -- --proof-dir <scratch_dir>
"""
import argparse
import json
import math
import os
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import bin_kompakt
import cycles_utils
import vr_cockpit_waveA_gt3 as waveA

CAR_ID = "gtr_r34"
CAR_DIR = os.path.join(REPO, "img", "autos", CAR_ID)
CK_ATLAS = waveA.CK_ATLAS
CK_ATLAS_N = waveA.CK_ATLAS_N

# Exact cabin envelope measured directly from normalized gtr_r34 glass & body meshes (OmegaSim app coords: +x left, +y up, +z fwd)
CFG = dict(
    cw=0.730,            # Inner door card half-width
    roof_hw=0.545,       # Roof inner half-width
    dx=-0.355,           # Authentic JDM Right-Hand Drive (RHD: -X is right side!)
    y_floor=0.235,
    y_door_top=0.908,
    y_ws_base=0.922,
    z_ws_base=0.960,     # Windshield center base (+Z forward)
    z_ws_outer=0.812,    # Windshield outer corner base
    y_hdr=1.312,         # Windshield top header (seals cleanly over BODY_Object_100 lip -> ZERO slit!)
    z_hdr=0.258,
    z_rear=-1.045,       # Rear C-pillar / shelf bulkhead
    vr_eye=[-0.355, 1.103, -0.245],
    cockpit_fov=68,
    cockpit_neig=3.2,
    sw_pivot=[-0.355, 0.774, 0.235],
    sw_tilt=17.5,
    sw_fak=2.6,
    y_dash_top=0.882,
    z_dash_front=0.455,
    z_seat=-0.365,
    # Live side mirrors snapped dead-center onto measured Object_20 mirror glass (X=±0.858, Y=0.995, Z=0.460)
    side_mirrors={
        "L": (+0.858, 0.995, 0.458, 0.068, 0.044, +18.0, 2.8, 0.0, [+0.935, 0.995, 0.420]),
        "R": (-0.858, 0.995, 0.458, 0.068, 0.044, -18.0, 2.8, 0.0, [-0.935, 0.995, 0.420]),
    },
    mir_m_center=(0.0, 1.210, 0.365),
    mir_m_r=(0.095, 0.024),
    mir_m_yaw=+6.0,      # Subtle cant toward RHD driver (-X)!
    mir_m_cam=[0.0, 1.24, -2.25],
)

# Sub-quad UVs inside vr_cockpit_atlas.webp (4x4 grid, live-updated by 60e2-vr.js vfCockpitInstrTex!)
# T_RALLY_GAUGE (0,2): TL = White Nismo-style 10k Tach; TR = Cyan/Gold Digital MFD + LIVE Boost; Bottom = 3 Aux (TURBO/OIL/TEMP)
UV_TACH_NISMO = (0.025, 0.025, 0.475, 0.475)
UV_MFD_LIVE   = (0.520, 0.032, 0.974, 0.466)
UV_AUX_TURBO  = (0.020, 0.565, 0.335, 0.925)
UV_AUX_OIL    = (0.342, 0.565, 0.658, 0.925)
UV_AUX_TEMP   = (0.665, 0.565, 0.980, 0.925)
# T_CLASSIC_GAUGE (1,3): TR = Live Speedometer + Odometer; Bottom-mid = Water Temp; Bottom-right = Fuel
UV_SPEEDO     = (0.525, 0.025, 0.975, 0.475)
UV_WATER      = (0.342, 0.565, 0.658, 0.925)
UV_FUEL       = (0.665, 0.565, 0.980, 0.925)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--proof-dir", default="")
    return ap.parse_args(argv)


def _add_r34_steering_wheel(pb_rim, pb_metal, pb_accent, cfg):
    """Film-reference 36-segment 3-Spoke R34 GT-R Steering Wheel rotating in gruppe='lenkrad'."""
    px, py, pz = cfg["sw_pivot"]
    tilt_rad = math.radians(cfg["sw_tilt"])
    # Local wheel frame: +X left, +Y up, -Z toward driver; rotated by +tilt around X!
    W = Matrix.Translation(Vector((px, py, pz))) @ Matrix.Rotation(tilt_rad, 4, "X")

    R = 0.165
    segs_maj = 36
    segs_min = 14

    # 1. Ergonomically contoured 36-seg steering rim (slightly thicker at 10-and-2 thumb grips!)
    rings = []
    for i in range(segs_maj):
        a = i * math.tau / segs_maj
        ca, sa = math.cos(a), math.sin(a)
        # Subtle ergonomic grip swelling at 10-o'clock (~150 deg) and 2-o'clock (~30 deg)
        grip_10 = math.exp(-((math.degrees(a) - 152.0) / 18.0) ** 2)
        grip_2 = math.exp(-((math.degrees(a) - 28.0) / 18.0) ** 2)
        r_tube = 0.0175 + 0.0038 * (grip_10 + grip_2)
        ring = []
        for j in range(segs_min):
            b = j * math.tau / segs_min
            cb, sb = math.cos(b), math.sin(b)
            # Slight thumb-bump inward on 10 & 2
            inward = -0.0032 * (grip_10 + grip_2) * max(0.0, -cb)
            rad = R + r_tube * cb + inward
            p_loc = Vector((rad * ca, rad * sa, r_tube * 0.94 * sb))
            ring.append(pb_rim.bm.verts.new(W @ p_loc))
        rings.append(ring)

    u0_s, v0_s, du_s, dv_s = waveA._tile_uv_bounds(waveA.T_LEATHER, pad=0.015)
    # Pure crimson upper webbing slice of T_HARNESS (avoids center silver buckle completely!)
    u0_r, v0_r, du_r, dv_r = waveA._tile_uv_bounds(waveA.T_HARNESS, sub=(0.20, 0.10, 0.40, 0.30), pad=0.008)
    for i in range(segs_maj):
        inext = (i + 1) % segs_maj
        a_mid = (i + 0.5) * 360.0 / segs_maj
        is_top_mark = abs(a_mid - 90.0) < 6.5
        u0, v0, du, dv = (u0_r, v0_r, du_r, dv_r) if is_top_mark else (u0_s, v0_s, du_s, dv_s)
        for j in range(segs_min):
            jnext = (j + 1) % segs_min
            f = pb_rim.bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
            va = abs(((j / float(segs_min)) * 2.0) - 1.0)
            vb = abs((((j + 1) / float(segs_min)) * 2.0) - 1.0)
            ua = 0.5 if is_top_mark else ((i % 4) / 4.0)
            ub = 0.5 if is_top_mark else (((i % 4) + 1) / 4.0)
            f.loops[0][pb_rim.uv_layer].uv = (u0 + ua * du, v0 + va * dv)
            f.loops[1][pb_rim.uv_layer].uv = (u0 + ub * du, v0 + va * dv)
            f.loops[2][pb_rim.uv_layer].uv = (u0 + ub * du, v0 + vb * dv)
            f.loops[3][pb_rim.uv_layer].uv = (u0 + ua * du, v0 + vb * dv)

    # 2. Sculpted R34 GT-R tapered circular-shield OEM airbag pad (smooth 32-seg multi-ring loft, ZERO boxy slab!)
    hub_rings = []
    segs_h = 32
    for z_h, rx_h, ry_h, y_off in (
        (+0.022, 0.056, 0.054, +0.002),
        (+0.006, 0.062, 0.057, +0.004),
        (-0.010, 0.058, 0.052, +0.005),
        (-0.019, 0.046, 0.041, +0.005),
        (-0.022, 0.032, 0.028, +0.005),
    ):
        ring_h = []
        for i in range(segs_h):
            a = i * math.tau / segs_h
            ca, sa = math.cos(a), math.sin(a)
            # Subtle OEM R34 shield contour (wider at top shoulders, slightly narrower at bottom V-spoke)
            shoulder = 1.0 + 0.09 * max(0.0, sa) - 0.10 * max(0.0, -sa)
            ring_h.append(W @ Vector((rx_h * shoulder * ca, y_off + ry_h * sa, z_h)))
        hub_rings.append(ring_h)
    pb_rim.add_loft(hub_rings, waveA.T_TRIM, closed_ring=True, cap_ends=True, u_scale=4.0, v_scale=4.0)
    # Recessed satin seam ring & rear steering shaft collar
    pb_rim.add_tube(W @ Vector((0.0, 0.0, 0.014)), W @ Vector((0.0, 0.0, 0.072)), 0.042, waveA.T_TRIM, segs=28, r1=0.048)

    # 3. Sculpted T-shaped 3-Spoke R34 GT-R brushed-gunmetal/silver spoke arms
    for sg in (-1.0, 1.0):
        s_mat = W @ Matrix.Translation(Vector((sg * 0.102, -0.008, 0.008))) @ Matrix.Rotation(math.radians(sg * 8.0), 4, "Z")
        pb_metal.add_box_mat(s_mat, (0.098, 0.028, 0.013), waveA.T_ALU, bevel=0.0045, segs=2)
        pb_rim.add_box_mat(s_mat @ Matrix.Translation(Vector((sg * 0.016, 0.0, -0.004))), (0.056, 0.013, 0.007), waveA.T_TRIM, bevel=0.002, segs=1)
        pb_metal.add_box_mat(W @ Matrix.Translation(Vector((sg * 0.062, 0.006, -0.012))), (0.018, 0.014, 0.007), waveA.T_ALU, bevel=0.003, segs=1)

    # Bottom twin-rail V-spoke (iconic R34 GT-R split lower spoke!)
    for sg in (-1.0, 1.0):
        b_mat = W @ Matrix.Translation(Vector((sg * 0.016, -0.096, 0.009))) @ Matrix.Rotation(math.radians(sg * -7.0), 4, "Z")
        pb_metal.add_box_mat(b_mat, (0.013, 0.110, 0.013), waveA.T_ALU, bevel=0.004, segs=2)
    pb_metal.add_box_mat(W @ Matrix.Translation(Vector((0.0, -0.142, 0.006))), (0.044, 0.020, 0.013), waveA.T_ALU, bevel=0.004, segs=1)

    # 4. Crisp 3D Center Hub R·34 Medallion (crimson/chrome rectangular crest — zero trademark logo!)
    pb_metal.add_box_mat(W @ Matrix.Translation(Vector((0.0, 0.005, -0.0225))), (0.036, 0.026, 0.0045), waveA.T_ALU, bevel=0.0016, segs=1)
    pb_rim.add_box_mat(W @ Matrix.Translation(Vector((0.0, 0.005, -0.0246))), (0.031, 0.021, 0.0030), waveA.T_TRIM, bevel=0.0008, segs=1)
    # Pure crimson lower bar + silver upper bar (pure red slice of T_HARNESS, zero silver buckle!)
    pb_accent.add_box_mat(W @ Matrix.Translation(Vector((0.0, -0.0005, -0.0260))), (0.022, 0.0085, 0.0020), waveA.T_HARNESS, bevel=0.0006, segs=1)
    ru0, rv0, rdu, rdv = waveA._tile_uv_bounds(waveA.T_HARNESS, sub=(0.20, 0.10, 0.40, 0.30), pad=0.005)
    for f in pb_accent.bm.faces:
        for lp in f.loops:
            lp[pb_accent.uv_layer].uv = (ru0 + 0.5 * rdu, rv0 + 0.5 * rdv)
    pb_metal.add_box_mat(W @ Matrix.Translation(Vector((0.0, 0.0095, -0.0260))), (0.022, 0.0070, 0.0020), waveA.T_ALU, bevel=0.0006, segs=1)


def _add_r34_dashboard_mfd_and_gauges(pb_dash, pb_trim, pb_con, pb_ctrl, pb_gauge, pb_shift, cfg):
    """Sculpted curved R34 GT-R V-Spec II dashboard, iconic center-top MFD pod, Nismo-style driver
    binnacle with live sweeping needles, 3 live center aux dials, HVAC louvers & JDM DIN stack."""
    cw = cfg["cw"]
    dx = cfg["dx"]               # -0.355 (RHD!)
    y_top = cfg["y_dash_top"]    # 0.882
    y_ws = cfg["y_ws_base"]      # 0.922
    z_f = cfg["z_dash_front"]    # 0.455
    z_ws = cfg["z_ws_base"]      # 0.960
    y_floor = cfg["y_floor"]

    # 1. Curved wrap-around R34 dashboard upper pad (Alcantara flocked upper cowl sealing cleanly into windshield!)
    n_x = 18
    rings = []
    # Cross-section profile from windshield base (+Z) curving over top lip toward driver (-Z) and under-dash
    for ix in range(n_x + 1):
        u = -1.0 + 2.0 * (ix / float(n_x))
        x = u * (cw + 0.015)
        # Windshield wraps rearward at outer corners
        z_back_edge = z_ws - 0.145 * (u * u) + 0.035
        z_lip = z_f - 0.045 * (u * u)
        # Subtle upward swell on driver side + center
        y_crown = y_top + 0.020 * math.exp(-((u + 0.48) / 0.35) ** 2) + 0.010 * (1.0 - u * u)
        prof = [
            (x, y_ws - 0.018, z_back_edge),
            (x, y_crown + 0.014, z_back_edge - 0.12),
            (x, y_crown + 0.010, z_lip + 0.075),
            (x, y_crown - 0.008, z_lip + 0.004),
            (x, y_crown - 0.055, z_lip - 0.016),
            (x, y_crown - 0.165, z_lip + 0.025),
            (x, y_crown - 0.240, z_lip + 0.140),
            (x, y_crown - 0.220, z_back_edge - 0.06),
        ]
        rings.append(prof)
    pb_dash.add_loft(rings, waveA.T_ALCANTARA, closed_ring=True, cap_ends=True, u_scale=2.8, v_scale=2.8)

    # Defroster vent strip along windshield base + sculpted OEM matte charcoal lower dash fascia
    pb_trim.add_box((0.0, y_ws - 0.005, z_ws - 0.085), (cw * 1.42, 0.012, 0.042), waveA.T_TRIM, bevel=0.003, segs=1)
    pb_dash.add_box((0.0, y_top - 0.105, z_f + 0.014), (cw * 1.94, 0.085, 0.042), waveA.T_TRIM, bevel=0.010, segs=2)
    # Under-dash knee bolster panels (driver + passenger)
    pb_dash.add_box((dx, y_top - 0.235, z_f + 0.055), (0.56, 0.145, 0.095), waveA.T_TRIM, rot_euler=(math.radians(18.0), 0.0, 0.0), bevel=0.018, segs=2)
    pb_dash.add_box((-dx, y_top - 0.205, z_f + 0.035), (0.56, 0.205, 0.085), waveA.T_TRIM, rot_euler=(math.radians(14.0), 0.0, 0.0), bevel=0.016, segs=2)
    # Passenger glovebox seam recess & brushed-aluminum latch handle (left side X = +0.355)
    pb_trim.add_box((-dx + 0.02, y_top - 0.155, z_f - 0.008), (0.44, 0.005, 0.006), waveA.T_FLOOR, bevel=0.001, segs=1)
    pb_ctrl.add_box((-dx - 0.09, y_top - 0.176, z_f - 0.012), (0.072, 0.020, 0.012), waveA.T_ALU, bevel=0.003, segs=1)

    # 2. SCULPTED R34 DRIVER INSTRUMENT BINNACLE (RHD at X = -0.355, raised cleanly above steering rim!)
    bx, by, bz = dx, y_top + 0.048, z_f + 0.032
    pb_dash.add_hollow_ddu_visor(
        (bx, by, bz), inner_w=0.350, inner_h=0.122, depth=0.125, wall=0.018,
        tile_shell=waveA.T_ALCANTARA, tile_back=waveA.T_TRIM, tilt_deg=10.0, segs=28, brow_overhang=0.054,
    )
    b_mat = Matrix.Translation(Vector((bx, by, bz))) @ Matrix.Rotation(math.radians(10.0), 4, "X")
    # Dark matte backing plate seated strictly BEHIND all 4 gauges (z=+0.011, front face=+0.008)
    pb_dash.add_box_mat(b_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.011))), (0.344, 0.116, 0.006), waveA.T_TRIM, bevel=0.001, segs=1)

    # 4 LIVE ANALOG DIALS INSIDE THE R34 BINNACLE (100% unobstructed, zero wall overlap!):
    dials_binnacle = [
        (+0.048, -0.005, 0.044, waveA.T_RALLY_GAUGE, UV_TACH_NISMO),
        (-0.048, -0.005, 0.044, waveA.T_CLASSIC_GAUGE, UV_SPEEDO),
        (+0.128, -0.007, 0.025, waveA.T_CLASSIC_GAUGE, UV_WATER),
        (-0.128, -0.007, 0.025, waveA.T_CLASSIC_GAUGE, UV_FUEL),
    ]
    b_rot = (math.radians(10.0), 0.0, 0.0)
    for lx, ly, rad, tile, sub_uv in dials_binnacle:
        # Quad at z=+0.001, beveled 32-seg brushed-aluminum ring framing from z=+0.004 to z=-0.008!
        pb_trim.add_ring_bezel(b_mat @ Vector((lx, ly, -0.002)), rad + 0.0050, rad - 0.0005, 0.012, waveA.T_ALU, rot_euler=b_rot, segs=32)
        pb_gauge.add_panel_quad(b_mat @ Vector((lx, ly, +0.0015)), rad * 1.98, rad * 1.98, tile, sub=sub_uv, rot_euler=b_rot)

    # Recessed LIVE Shift-LED indicator strip cleanly tucked into upper brow of binnacle!
    pb_trim.add_box_mat(b_mat @ Matrix.Translation(Vector((0.0, 0.050, -0.010))), (0.145, 0.013, 0.009), waveA.T_TRIM, bevel=0.002, segs=1)
    pb_shift.add_panel_quad(b_mat @ Vector((0.0, 0.050, -0.0155)), 0.132, 0.0085, waveA.T_GT3_DASH, sub=waveA.UV_SHIFT_ROW, rot_euler=b_rot)

    # 3. ICONIC R34 GT-R CENTER-TOP MULTI-FUNCTION DISPLAY (MFD) POD!!
    # Seated seamlessly above the curved top dashboard pad, canted +15° toward RHD driver (100% unobstructed!)
    mx, my, mz = +0.010, y_top + 0.066, z_f + 0.058
    m_rot = (math.radians(9.0), math.radians(+15.0), 0.0)
    m_mat = Matrix.Translation(Vector((mx, my, mz))) @ waveA._rot_mat(m_rot)
    # Sculpted integrated pedestal + rounded MFD hood hugging the dashboard (front strictly behind screen z=-0.008!)
    pb_dash.add_box_mat(m_mat @ Matrix.Translation(Vector((0.0, -0.028, 0.054))), (0.212, 0.160, 0.096), waveA.T_TRIM, bevel=0.018, segs=3)
    pb_dash.add_box_mat(m_mat @ Matrix.Translation(Vector((0.0, +0.050, 0.008))), (0.206, 0.018, 0.068), waveA.T_TRIM, bevel=0.008, segs=2)
    for sg in (-1.0, 1.0):
        pb_dash.add_box_mat(m_mat @ Matrix.Translation(Vector((sg * 0.097, 0.0, 0.012))), (0.018, 0.112, 0.058), waveA.T_TRIM, bevel=0.006, segs=2)
    pb_trim.add_box_mat(m_mat @ Matrix.Translation(Vector((+0.010, 0.0, -0.003))), (0.154, 0.092, 0.008), waveA.T_ALU, bevel=0.002, segs=1)
    pb_gauge.add_panel_quad(m_mat @ Vector((+0.010, 0.0, -0.008)), 0.144, 0.082, waveA.T_RALLY_GAUGE, sub=UV_MFD_LIVE, rot_euler=m_rot)
    for bi in range(5):
        by_off = 0.032 - bi * 0.016
        pb_ctrl.add_box_mat(m_mat @ Matrix.Translation(Vector((-0.078, by_off, -0.007))), (0.016, 0.0085, 0.008), waveA.T_ALU, bevel=0.0018, segs=1)

    # 4. CENTER WATERFALL STACK (seated PROUDLY in front of curved dash lip — ZERO clipping or corner notch!)
    cx, cy_top, cz = +0.010, y_top - 0.084, z_f - 0.060
    c_rot = (math.radians(15.0), math.radians(+10.0), 0.0)
    c_mat = Matrix.Translation(Vector((cx, cy_top, cz))) @ waveA._rot_mat(c_rot)

    # Matte dark waterfall shroud wrapping seamlessly back into dashboard + crisp dark bezel faceplate
    pb_dash.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, -0.115, 0.058))), (0.246, 0.365, 0.114), waveA.T_TRIM, bevel=0.014, segs=2)
    pb_con.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, -0.115, 0.004))), (0.228, 0.348, 0.008), waveA.T_CARBON, bevel=0.003, segs=1, u_scale=6.2, v_scale=6.2)

    # Twin slatted center HVAC air vents sitting cleanly on top of waterfall (front at z=-0.008!)
    for sg in (-1.0, 1.0):
        vx = sg * 0.055
        pb_dash.add_box_mat(c_mat @ Matrix.Translation(Vector((vx, +0.022, -0.004))), (0.088, 0.044, 0.010), waveA.T_FLOOR, bevel=0.002, segs=1)
        for sl in (-0.013, -0.004, +0.004, +0.013):
            pb_ctrl.add_box_mat(c_mat @ Matrix.Translation(Vector((vx, +0.022 + sl, -0.010))), (0.078, 0.0030, 0.005), waveA.T_ALU, bevel=0.0006, segs=1)
    # Red hazard switch button centered between vents
    pb_ctrl.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, +0.022, -0.007))), (0.014, 0.018, 0.009), waveA.T_HARNESS, bevel=0.002, segs=1)

    # 3 LIVE RECESSED AUXILIARY DIALS (TURBO BAR, OIL BAR, TEMP °C) — 100% visible IN FRONT of waterfall face!
    for gx, g_uv in ((+0.068, UV_AUX_TURBO), (0.0, UV_AUX_OIL), (-0.068, UV_AUX_TEMP)):
        pb_trim.add_ring_bezel(c_mat @ Vector((gx, -0.052, -0.008)), 0.0275, 0.0230, 0.014, waveA.T_ALU, rot_euler=c_rot, segs=32)
        pb_gauge.add_panel_quad(c_mat @ Vector((gx, -0.052, -0.0045)), 0.046, 0.046, waveA.T_RALLY_GAUGE, sub=g_uv, rot_euler=c_rot)

    # Side outer dash vents on left & right extremes of dashboard
    for sg in (-1.0, 1.0):
        pb_trim.add_box((sg * (cw - 0.11), y_top - 0.075, z_f - 0.024), (0.092, 0.052, 0.014), waveA.T_TRIM, rot_euler=(math.radians(10.0), math.radians(sg * 12.0), 0.0), bevel=0.004, segs=1)
        for sl in (-0.014, 0.0, +0.014):
            pb_ctrl.add_box((sg * (cw - 0.11), y_top - 0.075 + sl, z_f - 0.031), (0.078, 0.003, 0.006), waveA.T_ALU, rot_euler=(math.radians(10.0), math.radians(sg * 12.0), 0.0), bevel=0.0005, segs=1)

    # Climate Control & JDM Sport Deck (backlit switches + 3 machined knurled rotary knobs!)
    pb_gauge.add_panel_quad(c_mat @ Vector((0.0, -0.148, -0.0045)), 0.192, 0.088, waveA.T_SWITCHES, sub=waveA.UV_SWITCH_FULL, rot_euler=c_rot)
    for rx in (+0.065, 0.0, -0.065):
        pb_ctrl.add_rotary_knob(c_mat @ Vector((rx, -0.228, -0.005)), rot_euler=c_rot, radius=0.0145, depth=0.016, tile=waveA.T_TRIM, accent_tile=waveA.T_ALU)


def _add_r34_tunnel_shifter_and_pedals(pb_con, pb_trim, pb_ctrl, pb_dash, cfg):
    """Sculpted R34 transmission tunnel, 6-speed Getrag titanium shifter, mechanical handbrake,
    steering column shroud with twin stalks, and drilled billet 3-pedal box + dead pedal."""
    dx = cfg["dx"]
    cw = cfg["cw"]
    y_floor = cfg["y_floor"]
    z_f = cfg["z_dash_front"]
    z_rear = cfg["z_rear"]
    sw_pivot = cfg["sw_pivot"]
    tilt_deg = cfg["sw_tilt"]

    # 1. Center transmission tunnel running cleanly from dash waterfall to rear bulkhead
    z_tun_mid = 0.5 * (z_f + 0.12 + z_rear)
    tun_len = (z_f + 0.12) - z_rear
    pb_dash.add_box((0.0, y_floor + 0.115, z_tun_mid), (0.245, 0.225, tun_len), waveA.T_TRIM, bevel=0.026, segs=2)
    # Carbon top console plate surrounding shifter & handbrake (clean 6.2 scale flat weave!)
    pb_con.add_box((0.0, y_floor + 0.228, 0.06), (0.205, 0.012, 0.72), waveA.T_CARBON, bevel=0.003, segs=1, u_scale=6.2, v_scale=6.2)
    # Padded perforated-leather center armrest lid behind shifter
    pb_dash.add_box((0.0, y_floor + 0.268, -0.44), (0.210, 0.076, 0.36), waveA.T_LEATHER, bevel=0.024, segs=3)

    # 2. 6-Speed Getrag Manual Shifter (slightly toward RHD driver on tunnel, X = -0.020, Z = 0.145)
    sx, sy, sz = -0.020, y_floor + 0.236, 0.145
    pb_trim.add_ring_bezel((sx, sy + 0.004, sz), 0.056, 0.044, 0.014, waveA.T_ALU, rot_euler=(math.radians(90.0), 0.0, 0.0), segs=32)
    pb_dash.add_tube((sx, sy + 0.002, sz), (sx, sy + 0.038, sz - 0.004), 0.044, waveA.T_LEATHER, segs=28, r1=0.030)
    pb_dash.add_tube((sx, sy + 0.036, sz - 0.004), (sx, sy + 0.072, sz - 0.008), 0.032, waveA.T_LEATHER, segs=28, r1=0.017)
    pb_dash.add_tube((sx, sy + 0.070, sz - 0.008), (sx, sy + 0.095, sz - 0.011), 0.019, waveA.T_LEATHER, segs=24, r1=0.010)
    # Short-throw brushed-steel collar + Nismo gunmetal/leather teardrop 6-speed shift knob!
    pb_ctrl.add_tube((sx, sy + 0.092, sz - 0.011), (sx, sy + 0.118, sz - 0.014), 0.0085, waveA.T_ALU, segs=24)
    pb_dash.add_sphere((sx, sy + 0.140, sz - 0.016), 0.0235, waveA.T_LEATHER, segs=28, rings=14, scale=(0.94, 1.18, 0.94))
    pb_ctrl.add_tube((sx, sy + 0.163, sz - 0.016), (sx, sy + 0.169, sz - 0.016), 0.0155, waveA.T_ALU, segs=24, r1=0.0140)
    pb_trim.add_tube((sx, sy + 0.168, sz - 0.016), (sx, sy + 0.171, sz - 0.016), 0.0115, waveA.T_TRIM, segs=24)

    # 3. Mechanical Pull Handbrake Lever on RHD driver side of tunnel (X = -0.072, Z = -0.10)
    hx, hy, hz = -0.072, y_floor + 0.240, -0.14
    pb_dash.add_box((hx, hy + 0.010, hz + 0.05), (0.042, 0.028, 0.16), waveA.T_TRIM, bevel=0.006, segs=1)
    pb_dash.add_tube((hx, hy + 0.022, hz - 0.02), (hx, hy + 0.088, hz + 0.155), 0.0145, waveA.T_LEATHER, segs=24, r1=0.0165)
    pb_ctrl.add_tube((hx, hy + 0.088, hz + 0.155), (hx, hy + 0.098, hz + 0.178), 0.0075, waveA.T_ALU, segs=24)

    # 4. Steering Column Shroud + Twin Turn-Signal & Wiper Stalks (behind RHD steering wheel!)
    col_dir = Vector((0.0, -math.sin(math.radians(tilt_deg)), math.cos(math.radians(tilt_deg))))
    p0 = Vector(sw_pivot) + col_dir * 0.068
    p1 = Vector(sw_pivot) + col_dir * 0.275
    pb_trim.add_tube(p0, p1, 0.042, waveA.T_TRIM, segs=28, r1=0.054)
    p_stk = Vector(sw_pivot) + col_dir * 0.115
    for sg in (-1.0, 1.0):
        pb_trim.add_tube(p_stk + Vector((sg * 0.042, 0.006, 0.0)), p_stk + Vector((sg * 0.132, 0.026, -0.008)), 0.0055, waveA.T_TRIM, segs=24, r1=0.0075)
        pb_ctrl.add_tube(p_stk + Vector((sg * 0.122, 0.024, -0.007)), p_stk + Vector((sg * 0.145, 0.029, -0.009)), 0.0082, waveA.T_TRIM, segs=24, r1=0.0072)

    # 5. Drilled Billet Aluminum 3-Pedal Sport Box (Clutch, Brake, Throttle + RHD left dead-pedal footrest!)
    # Note: In RHD (-X right), looking forward (+Z): Left=+X is Clutch, Center=Brake, Right=-X is Gas!
    ped_z = z_f + 0.255
    pb_ctrl.add_box((dx, y_floor + 0.012, ped_z - 0.10), (0.38, 0.010, 0.28), waveA.T_FLOOR, bevel=0.003, segs=1)
    # Clutch (+0.095), Brake (0.0), Gas (-0.095)
    for px_off, pw, ph in ((+0.095, 0.052, 0.088), (0.0, 0.058, 0.092), (-0.095, 0.046, 0.128)):
        px = dx + px_off
        py_pad = y_floor + 0.145 + (0.010 if px_off < 0 else 0.0)
        pb_ctrl.add_tube((px, py_pad + 0.145, ped_z + 0.035), (px, py_pad + 0.008, ped_z - 0.006), 0.0072, waveA.T_TRIM, segs=24)
        pb_ctrl.add_box((px, py_pad, ped_z - 0.014), (pw, ph, 0.011), waveA.T_ALU, rot_euler=(math.radians(24.0), 0.0, 0.0), bevel=0.003, segs=1)
        # Drilled grip dimples on each aluminum pedal face
        for gy in (-0.022, 0.0, 0.022):
            pb_trim.add_tube((px, py_pad + gy, ped_z - 0.021), (px, py_pad + gy, ped_z - 0.016), 0.0055, waveA.T_TRIM, segs=24)
    # RHD aluminum dead-pedal footrest on inner left side of driver footwell (X = dx + 0.195)
    pb_ctrl.add_box((dx + 0.195, y_floor + 0.115, ped_z - 0.020), (0.068, 0.175, 0.014), waveA.T_ALU, rot_euler=(math.radians(32.0), 0.0, 0.0), bevel=0.003, segs=1)


def _add_r34_cabin_shell_doors_and_seats(pb_cab, pb_trim, pb_ctrl, pb_seat, pb_har, pb_cage, cfg):
    """100% sealed R34 GT-R street/clubsport cabin: floor, firewall, rear bulkhead & parcel shelf,
    sculpted left & right R34 door cards (with speaker rings & latches), Alcantara headliner,
    sun visors, dome light, dual R34 GT-R sport bucket seats & tucked rear clubsport half-cage."""
    cw = cfg["cw"]
    roof_hw = cfg["roof_hw"]
    dx = cfg["dx"]
    y_floor = cfg["y_floor"]
    y_door = cfg["y_door_top"]
    y_ws = cfg["y_ws_base"]
    y_hdr = cfg["y_hdr"]
    z_ws_c = cfg["z_ws_base"]
    z_ws_o = cfg["z_ws_outer"]
    z_hdr = cfg["z_hdr"]
    z_rear = cfg["z_rear"]
    z_fw = z_ws_c + 0.05
    z_seat = cfg["z_seat"]

    # 1. Sealed dark floor pan, ribbed mats, firewall bulkhead, rear shelf & rear bulkhead
    z_mid = 0.5 * (z_rear + z_fw)
    len_cab = z_fw - z_rear
    pb_cab.add_box((0.0, y_floor - 0.015, z_mid), (cw * 2.12, 0.036, len_cab + 0.12), waveA.T_FLOOR, bevel=0.006, segs=1, u_scale=3.8, v_scale=3.8)
    # Forward footwell firewall kick-panel cleanly sealing behind pedals (z=0.82 > ped_z=0.71) + side footwell kick panels!
    pb_cab.add_box((0.0, 0.5 * (y_floor + y_ws), z_fw - 0.190), (cw * 2.12, (y_ws - y_floor) + 0.08, 0.044), waveA.T_FLOOR, bevel=0.006, segs=1, u_scale=3.6, v_scale=3.6)
    pb_cab.add_box((0.0, 0.5 * (y_floor + y_ws), z_fw + 0.015), (cw * 2.12, (y_ws - y_floor) + 0.12, 0.044), waveA.T_TRIM, bevel=0.006, segs=1)
    pb_cab.add_box((0.0, 0.5 * (y_floor + y_door), z_rear - 0.025), (cw * 2.08, (y_door - y_floor) + 0.16, 0.048), waveA.T_ALCANTARA, bevel=0.008, segs=1)
    # Rear parcel shelf & sculpted 2+2 rear bench cushion (visible when looking back in VR!)
    pb_cab.add_box((0.0, y_door + 0.075, z_rear - 0.24), (cw * 1.88, 0.045, 0.52), waveA.T_ALCANTARA, bevel=0.012, segs=2)
    pb_seat.add_box((0.0, y_floor + 0.18, z_rear + 0.12), (cw * 1.65, 0.12, 0.36), waveA.T_LEATHER, bevel=0.030, segs=2)
    pb_seat.add_box((0.0, y_floor + 0.44, z_rear - 0.02), (cw * 1.65, 0.46, 0.10), waveA.T_LEATHER, rot_euler=(math.radians(-14.0), 0, 0), bevel=0.028, segs=2)

    # 2. Sculpted R34 GT-R Door Cards (BOTH left & right doors!)
    door_h = y_door - y_floor
    for sg in (-1.0, 1.0):
        # Main inner door panel + soft Alcantara upper sill bolster
        pb_cab.add_box((sg * (cw + 0.018), y_floor + door_h * 0.50, z_mid), (0.046, door_h + 0.02, len_cab + 0.06), waveA.T_TRIM, bevel=0.014, segs=2)
        pb_cab.add_box((sg * (cw - 0.008), y_door - 0.022, z_mid), (0.052, 0.048, len_cab), waveA.T_ALCANTARA, bevel=0.016, segs=2)
        # Sculpted suede door insert bolster + contoured armrest + window-switch pod
        pb_seat.add_box((sg * (cw - 0.016), y_floor + door_h * 0.54, 0.02), (0.030, 0.20, 0.88), waveA.T_ALCANTARA, bevel=0.012, segs=2)
        pb_cab.add_box((sg * (cw - 0.042), y_floor + door_h * 0.44, -0.02), (0.068, 0.052, 0.62), waveA.T_LEATHER, bevel=0.016, segs=2)
        # Angled pull grab handle + recessed brushed-aluminum door opener latch
        pb_trim.add_box((sg * (cw - 0.052), y_floor + door_h * 0.52, 0.16), (0.028, 0.115, 0.036), waveA.T_CARBON, rot_euler=(math.radians(-22.0), 0, 0), bevel=0.008, segs=2)
        pb_trim.add_box((sg * (cw - 0.014), y_floor + door_h * 0.72, 0.24), (0.018, 0.058, 0.110), waveA.T_TRIM, bevel=0.004, segs=1)
        pb_ctrl.add_box((sg * (cw - 0.024), y_floor + door_h * 0.72, 0.23), (0.010, 0.022, 0.072), waveA.T_ALU, bevel=0.003, segs=1)
        # Lower circular door speaker grille with 32-seg brushed-aluminum trim ring!
        pb_trim.add_ring_bezel((sg * (cw - 0.022), y_floor + 0.155, 0.44), 0.082, 0.072, 0.016, waveA.T_ALU, rot_euler=(0.0, math.radians(sg * 90.0), 0.0), segs=32)
        pb_cab.add_box((sg * (cw - 0.014), y_floor + 0.155, 0.44), (0.010, 0.140, 0.140), waveA.T_FLOOR, bevel=0.002, segs=1)
        # Door kick sill plate (brushed stainless steel entry tread tucked flush against inner door edge!)
        pb_ctrl.add_box((sg * (cw - 0.014), y_floor + 0.012, 0.05), (0.042, 0.010, 0.85), waveA.T_ALU, bevel=0.002, segs=1)

    # 3. Alcantara Headliner, Sleek A/B/C-Pillars, Compact Tucked Sun Visors & Dome Light Console
    z_roof_mid = 0.5 * (z_rear - 0.12 + z_hdr)
    roof_len = (z_hdr + 0.03) - (z_rear - 0.16)
    pb_cab.add_box((0.0, y_hdr + 0.016, z_roof_mid + 0.015), (roof_hw * 2.40, 0.042, roof_len), waveA.T_ALCANTARA, bevel=0.010, segs=1, u_scale=2.6, v_scale=2.6)
    # Full-width beveled windshield header bolster overlapping BODY_Object_100 top roof lip (Y=1.245..1.370, Z=0.085..0.278 -> ZERO header slit!)
    pb_cab.add_box((0.0, y_hdr + 0.006, z_hdr - 0.015), (roof_hw * 2.30, 0.048, 0.150), waveA.T_ALCANTARA, rot_euler=(math.radians(14.0), 0.0, 0.0), bevel=0.010, segs=2)
    pb_cab.add_box((0.0, y_hdr - 0.008, z_hdr + 0.012), (roof_hw * 2.22, 0.030, 0.072), waveA.T_TRIM, bevel=0.008, segs=1)
    # Compact folded sun visors tucked flush against the headliner (zero downward windshield obstruction!)
    for sg in (-1.0, 1.0):
        pb_cab.add_box((sg * 0.28, y_hdr + 0.002, z_hdr - 0.060), (0.30, 0.010, 0.105), waveA.T_ALCANTARA, rot_euler=(math.radians(2.0), 0, 0), bevel=0.004, segs=1)
    pb_trim.add_box((0.0, y_hdr - 0.002, z_hdr - 0.098), (0.115, 0.016, 0.105), waveA.T_TRIM, bevel=0.005, segs=2)

    for sg in (-1.0, 1.0):
        # Clean OEM Alcantara A-pillar garnish shifted outward/upward to overlap BODY_Object_100 cleanly (ZERO vertical sky slit!)
        p_a0 = (sg * 0.742, y_door - 0.010, 0.740)
        p_a1 = (sg * 0.692, 1.035, 0.535)
        p_a2 = (sg * 0.638, 1.145, 0.375)
        p_a3 = (sg * 0.578, 1.252, 0.235)
        p_a4 = (sg * 0.538, y_hdr + 0.004, 0.125)
        p_b2 = (sg * (roof_hw + 0.006), y_hdr + 0.002, -0.50)
        p_b0 = (sg * (cw - 0.004), y_door - 0.010, -0.54)
        p_c2 = (sg * (roof_hw + 0.006), y_hdr - 0.004, z_rear + 0.06)
        p_c0 = (sg * (cw - 0.012), y_door + 0.02, z_rear - 0.10)
        pb_cab.add_curved_tube([p_a0, p_a1, p_a2, p_a3, p_a4, p_b2, p_c2], 0.044, waveA.T_ALCANTARA, segs=24)
        # Smooth continuous outer-seal backing tube tucked cleanly behind A-pillar garnish (ZERO sky slit, ZERO stair-step boxes!)
        ap_back = [(p[0] + sg * 0.022, p[1] + 0.008, p[2] + 0.020) for p in (p_a0, p_a1, p_a2, p_a3, p_a4)]
        pb_cab.add_curved_tube(ap_back, 0.048, waveA.T_ALCANTARA, segs=24)
        # Upper windshield corner garnish plate sealing the A-pillar-to-headliner junction cleanly
        pb_cab.add_box((sg * 0.562, y_hdr - 0.002, 0.215), (0.095, 0.040, 0.155), waveA.T_ALCANTARA, rot_euler=(0.0, sg * math.radians(18.0), 0.0), bevel=0.008, segs=1)
        pb_cab.add_tube(p_b0, p_b2, 0.034, waveA.T_TRIM, segs=24)
        pb_cab.add_tube(p_c0, p_c2, 0.042, waveA.T_ALCANTARA, segs=24)

    # 4. Tucked Clubsport Half-Cage STRICTLY BEHIND front seats (clean street/track Nismo look, ZERO windshield clutter!)
    rc_r = 0.017
    cage_z = -0.60
    cw_b = cw - 0.065
    cw_t = roof_hw - 0.040
    pb_cage.add_curved_tube([
        (-cw_b, y_floor + 0.04, cage_z),
        (-cw_t, y_hdr - 0.045, cage_z + 0.02),
        (+cw_t, y_hdr - 0.045, cage_z + 0.02),
        (+cw_b, y_floor + 0.04, cage_z),
    ], rc_r, waveA.T_CAGE, segs=24)
    # Harness crossbar + diagonal brace + rear strut-tower stays
    pb_cage.add_tube((-cw_b + 0.01, y_floor + 0.48, cage_z), (+cw_b - 0.01, y_floor + 0.48, cage_z), 0.015, waveA.T_CAGE, segs=24)
    pb_cage.add_tube((-cw_t + 0.03, y_hdr - 0.06, cage_z + 0.01), (+cw_b - 0.03, y_floor + 0.08, cage_z), 0.014, waveA.T_CAGE, segs=24)
    for sg in (-1.0, 1.0):
        pb_cage.add_tube((sg * cw_t, y_hdr - 0.06, cage_z + 0.01), (sg * (cw_b - 0.06), y_floor + 0.36, z_rear + 0.04), 0.015, waveA.T_CAGE, segs=24)

    # 5. DUAL SCULPTED R34 GT-R V-SPEC SPORT BUCKET SEATS (Driver RHD + Passenger LHD!)
    z_eye = cfg["vr_eye"][2]
    for is_driver, sx in ((True, dx), (False, -dx)):
        w_s = 0.44
        h_bk = 0.66
        tilt = math.radians(-16.0)
        # Seat slide rails on floor
        for sg in (-1.0, 1.0):
            pb_trim.add_box((sx + sg * w_s * 0.40, y_floor + 0.036, z_seat + 0.04), (0.032, 0.058, 0.42), waveA.T_TRIM, bevel=0.004, segs=1)
        # Sculpted thigh cushion + raised side thigh bolsters
        pb_seat.add_box((sx, y_floor + 0.095, z_seat + 0.07), (w_s * 0.88, 0.072, 0.46), waveA.T_ALCANTARA, bevel=0.024, segs=2)
        for sg in (-1.0, 1.0):
            pb_seat.add_box((sx + sg * w_s * 0.45, y_floor + 0.165, z_seat + 0.06), (0.088, 0.145, 0.47), waveA.T_LEATHER, bevel=0.026, segs=2)
        # Contoured reclining backrest (driver backrest placed cleanly behind vr_eye!)
        z_bk = min(z_seat - 0.18, z_eye - 0.21) if is_driver else (z_seat - 0.17)
        y_bk = y_floor + 0.13 + h_bk * 0.48
        pb_seat.add_box((sx, y_bk, z_bk - 0.032), (w_s * 0.90, h_bk, 0.054), waveA.T_TRIM, rot_euler=(tilt, 0.0, 0.0), bevel=0.022, segs=2)
        pb_seat.add_box((sx, y_bk, z_bk + 0.010), (w_s * 0.62, h_bk * 0.86, 0.046), waveA.T_ALCANTARA, rot_euler=(tilt, 0.0, 0.0), bevel=0.018, segs=2)
        # Sculpted rib & shoulder bolsters
        for sg in (-1.0, 1.0):
            pb_seat.add_box((sx + sg * w_s * 0.44, y_bk - 0.04, z_bk + 0.072), (0.090, h_bk * 0.62, 0.175), waveA.T_LEATHER, rot_euler=(tilt, sg * 0.22, 0.0), bevel=0.026, segs=2)
            # Harness pass-through silver bezel eyelets near shoulders
            pb_trim.add_box((sx + sg * 0.088, y_bk + h_bk * 0.28, z_bk + 0.020), (0.066, 0.036, 0.020), waveA.T_ALU, rot_euler=(tilt, 0.0, 0.0), bevel=0.004, segs=1)
        # Contoured integrated R34 headrest pad (placed cleanly behind driver head!)
        pb_seat.add_box((sx, y_bk + h_bk * 0.56, z_bk - 0.092), (0.24, 0.175, 0.085), waveA.T_LEATHER, rot_euler=(math.radians(-10.0), 0.0, 0.0), bevel=0.030, segs=3)
        # Sporty red 4-point harness shoulder straps & lap buckle
        for sg in (-1.0, 1.0):
            pb_har.add_box((sx + sg * 0.088, y_bk + 0.02, z_bk + 0.042), (0.054, h_bk * 0.64, 0.012), waveA.T_HARNESS, rot_euler=(tilt, 0.0, 0.0), bevel=0.003, segs=1)
            pb_har.add_box((sx + sg * 0.125, y_floor + 0.155, z_seat + 0.05), (0.054, 0.012, 0.26), waveA.T_HARNESS, bevel=0.003, segs=1)
        pb_trim.add_tube((sx, y_floor + 0.165, z_seat + 0.04), (sx, y_floor + 0.185, z_seat + 0.04), 0.028, waveA.T_ALU, segs=24)


def _render_cockpit_proof(proof_path, e_final, i_final, teile_out, cfg):
    """Renders a 4-view Cycles AAA interior proof sheet directly from the exported cockpit geometry + atlas!"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=32, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.25

    world = bpy.data.worlds.new("CkWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.45, 0.55, 0.68, 1.0)
    bg.inputs["Strength"].default_value = 1.6

    atlas_path = os.path.join(REPO, CK_ATLAS)
    atlas_img = bpy.data.images.load(atlas_path, check_existing=True)

    def mk_mat(name, rough, emissive=False, is_mirror=False):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = rough
        if is_mirror:
            bsdf.inputs["Base Color"].default_value = (0.52, 0.62, 0.72, 1.0)
            bsdf.inputs["Metallic"].default_value = 0.92
            bsdf.inputs["Roughness"].default_value = 0.04
            return m
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = atlas_img
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
        if emissive:
            nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 1.6
        return m

    # Convert OmegaSim app coords (x, y, z) -> Blender Z-up (x, -z, y) for intuitive Cycles camera!
    for t in teile_out:
        e0 = t["ecke0"]
        i0 = t["index0"]
        ni = t["indizes"]
        sub_i = i_final[i0 : i0 + ni].astype(np.int32)
        max_v = int(sub_i.max()) + 1
        E_part = e_final[e0 : e0 + max_v]
        bm = bmesh.new()
        uv_l = bm.loops.layers.uv.new("UVMap")
        vs = [bm.verts.new((float(v[0]), -float(v[2]), float(v[1]))) for v in E_part]
        tris = sub_i.reshape(-1, 3)
        for a, b, c in tris:
            try:
                f = bm.faces.new((vs[a], vs[b], vs[c]))
                f.smooth = True
                for lp, idx in zip(f.loops, (a, b, c)):
                    lp[uv_l].uv = (float(E_part[idx, 6]), 1.0 - float(E_part[idx, 7]))
            except ValueError:
                pass
        bm.normal_update()
        me = bpy.data.meshes.new(t["name"])
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(t["name"], me)
        scene.collection.objects.link(ob)
        is_em = t["rolle"] in ("cockpit_emissive", "cockpit_shift")
        is_mir = t["rolle"].startswith("spiegel_")
        ob.data.materials.append(mk_mat("M_" + t["name"], t.get("rough", 0.5), emissive=is_em, is_mirror=is_mir))

    def to_bl(p):
        return Vector((p[0], -p[2], p[1]))

    def look_at(obj, tgt):
        obj.rotation_euler = (Vector(tgt) - obj.location).to_track_quat("-Z", "Y").to_euler()

    # Soft realistic daylight through windshield + gentle cabin fill light
    for nm, loc_a, tgt_a, en, sz in [
        ("SunWindshield", (0.0, 1.35, 1.45), (-0.15, 0.80, 0.25), 95, 1.4),
        ("CabinFill", (0.20, 1.18, -0.35), (-0.20, 0.78, 0.35), 22, 0.9),
        ("DashFill", (-0.30, 1.08, -0.15), (-0.15, 0.82, 0.45), 14, 0.6),
    ]:
        ld = bpy.data.lights.new(nm, type="AREA")
        ld.energy = en; ld.size = sz
        lo = bpy.data.objects.new(nm, ld)
        scene.collection.objects.link(lo)
        lo.location = to_bl(loc_a)
        look_at(lo, to_bl(tgt_a))

    cam_d = bpy.data.cameras.new("CkCam")
    cam = bpy.data.objects.new("CkCam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    eye = cfg["vr_eye"]
    sw = cfg["sw_pivot"]
    # 4 Close-up & Wide Interior Shots!
    shots = [
        # 1. Exact Driver Eye POV (looking straight ahead over R34 steering wheel + binnacle + MFD)
        (eye, [eye[0] + 0.06, eye[1] - 0.14, eye[2] + 1.0], 24.0),
        # 2. Close-up: R34 Steering Wheel + Live Nismo Tach/Speedo Binnacle + MFD
        ([sw[0] + 0.10, sw[1] + 0.14, sw[2] - 0.36], [sw[0] + 0.04, sw[1] + 0.04, sw[2] + 0.20], 30.0),
        # 3. Close-up: Iconic Center MFD Pod + 3 Live Aux Dials + 6-Speed Titanium Shifter + Handbrake
        ([-0.30, 1.02, -0.18], [0.02, 0.74, 0.34], 28.0),
        # 4. Wide Cabin Over-the-Shoulder (passenger seat, door cards, console, rear shelf & clubsport half-cage)
        ([0.48, 1.14, -0.52], [-0.18, 0.72, 0.25], 21.0),
    ]
    imgs = []
    for idx, (loc_a, tgt_a, lens) in enumerate(shots):
        cam_d.lens = lens
        cam.location = to_bl(loc_a)
        look_at(cam, to_bl(tgt_a))
        scene.render.resolution_x = 640
        scene.render.resolution_y = 360
        scene.render.image_settings.file_format = "PNG"
        tp = os.path.join(tempfile.gettempdir(), f"r34_ck_{idx}.png")
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        imgs.append(Image.open(tp).convert("RGB"))
        try: os.remove(tp)
        except OSError: pass

    sheet = Image.new("RGB", (1280, 720), (14, 16, 20))
    sheet.paste(imgs[0], (0, 0))
    sheet.paste(imgs[1], (640, 0))
    sheet.paste(imgs[2], (0, 360))
    sheet.paste(imgs[3], (640, 360))
    os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
    sheet.save(proof_path)
    print(f"  Cockpit 4-view Cycles proof saved to {proof_path} on {dev}")


def main():
    args = parse_args()
    ap = os.path.join(CAR_DIR, "auto.json")
    cp = os.path.join(CAR_DIR, "cockpit.json")
    cb = os.path.join(CAR_DIR, "cockpit.bin")
    aj = json.load(open(ap, encoding="utf-8"))

    pb_cab = waveA.AAApart("INT_R34_Cabin", rough=0.84, metal=0.06)
    pb_dash = waveA.AAApart("INT_R34_Dash", rough=0.80, metal=0.08)
    pb_trim = waveA.AAApart("INT_R34_Trim", rough=0.34, metal=0.62)
    pb_con = waveA.AAApart("INT_R34_Console", rough=0.36, metal=0.22)
    pb_ctrl = waveA.AAApart("INT_R34_Controls", rough=0.26, metal=0.78)
    pb_seat = waveA.AAApart("INT_R34_Seats", rough=0.78, metal=0.05)
    pb_har = waveA.AAApart("INT_R34_Harness", rough=0.82, metal=0.10)
    pb_cage = waveA.AAApart("INT_R34_HalfCage", rough=0.32, metal=0.72)
    pb_gauge = waveA.AAApart("INT_LiveDash", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
    pb_shift = waveA.AAApart("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)
    pb_sw_rim = waveA.AAApart("INT_R34_WheelRim", gruppe="lenkrad", rolle="cockpit", rough=0.76, metal=0.06)
    pb_sw_met = waveA.AAApart("INT_R34_WheelSpokes", gruppe="lenkrad", rolle="cockpit", rough=0.26, metal=0.80)
    pb_sw_acc = waveA.AAApart("INT_R34_WheelBadge", gruppe="lenkrad", rolle="cockpit", rough=0.24, metal=0.20)

    _add_r34_steering_wheel(pb_sw_rim, pb_sw_met, pb_sw_acc, CFG)
    _add_r34_dashboard_mfd_and_gauges(pb_dash, pb_trim, pb_con, pb_ctrl, pb_gauge, pb_shift, CFG)
    _add_r34_tunnel_shifter_and_pedals(pb_con, pb_trim, pb_ctrl, pb_dash, CFG)
    _add_r34_cabin_shell_doors_and_seats(pb_cab, pb_trim, pb_ctrl, pb_seat, pb_har, pb_cage, CFG)

    # Center rear-view mirror (sculpted housing + windshield mount stalk + live mirror quad)
    mir_m_list = []
    waveA._add_center_mirror_and_housing(pb_cab, mir_m_list, CFG)

    # Live side mirrors tucked cleanly inside exterior R34 Bayside Blue wing mirror pods!
    side_mir_parts = []
    sp_meta = {"M": {"pos": CFG["mir_m_cam"], "yaw": 0.0}}
    for sk in ("L", "R"):
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = CFG["side_mirrors"][sk]
        pb_cab.add_superellipse_bezel_collar((mx, my, mz), rx, ry, yaw_d, pitch_d, p_exp=p_exp, rim_w=0.005, depth=0.011, tile=waveA.T_TRIM, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        side_mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": cam_pos, "yaw": round(yaw_d, 1)}

    teile_out, all_E, all_I = [], [], []
    cabin_tris = wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
        if len(I_p) == 0:
            return
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        teile_out.append({
            "name": name, "rolle": rol, "gruppe": grp,
            "ecke0": int(e0), "index0": int(i0), "indizes": int(len(I_p)),
            "rough": float(rough),
        })
        if count_as == "wheel":
            wheel_tris += len(I_p) // 3
        else:
            cabin_tris += len(I_p) // 3

    for pb in (pb_cab, pb_dash, pb_trim, pb_con, pb_ctrl, pb_seat, pb_har, pb_cage, pb_gauge, pb_shift):
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough, count_as="cabin")

    for mE, mI in mir_m_list:
        push("INT_Spiegel_M", "spiegel_m", "fest", mE, mI, 0.04)
    for nm, r, grp, sE, sI, rg in side_mir_parts:
        push(nm, r, grp, sE, sI, rg)

    for pb in (pb_sw_rim, pb_sw_met, pb_sw_acc):
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough, count_as="wheel")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), "Non-finite vertices in R34 cockpit!"

    # Hide static exterior mirror glass (MIRROR_Glass), preview interior (INT_*) AND underbody floor slab (BODY_Object_105) directly in cockpit.json!
    hide_names = [t["name"] for t in aj.get("teile", []) if t["name"] in ("MIRROR_Glass", "BODY_Object_105") or t["name"].startswith("INT_")]

    cj_out = {
        "version": 3,
        "style": "vr_v2057_jdm_rhd",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in CFG["vr_eye"]],
        "cockpitFov": int(CFG["cockpit_fov"]),
        "cockpitNeig": float(CFG["cockpit_neig"]),
        "cockpitAusblenden": hide_names,
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in CFG["sw_pivot"]],
            "tilt_deg": round(float(CFG["sw_tilt"]), 2),
            "faktor": float(CFG["sw_fak"]),
        },
        "spiegel": sp_meta,
    }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)

    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    print(f"GTR_R34_COCKPIT_DONE: cabin_tris={cabin_tris} | wheel_tris={wheel_tris} | total={cabin_tris+wheel_tris} | cockpit.bin={len(b_out)/1024:.1f} KB | hide={len(hide_names)}")

    if args.proof_dir:
        _render_cockpit_proof(os.path.join(args.proof_dir, "gtr_r34_cockpit_proof.png"), E_final, I_final, teile_out, CFG)


if __name__ == "__main__":
    main()
