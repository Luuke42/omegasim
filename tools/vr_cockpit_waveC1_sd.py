#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.32 Wave C1 — Film-Reference AAA 6-DOF VR Cockpits (Blender 5.3).

Replaces all 6 low-poly legacy Speed Dreams interiors with bespoke, film-reference
AAA 6-DOF VR cockpits (14,000–22,000 cabin tris each + preserved v2.0.31 wheels,
k16 packed via bin_kompakt, shared img/autos/vr_cockpit_atlas.webp):
  1. boxer96    - Classic 90s Porsche 993 GT sports cockpit (LHD, 5-dial VDO binnacle)
  2. carson96   - Classic 90s Porsche 996 GT Clubsport cockpit (LHD, carbon trim, 5-dial VDO)
  3. cavallo360 - Ferrari 360 Modena/Challenge Italian GT cockpit (LHD, gated shifter)
  4. fmcgt4     - Ford GT40 / GT race cockpit (LHD, full race dash, toggle bank, FIA cage)
  5. nsx        - Honda NSX-R driver-focused JDM cockpit (LHD, wrap-around console)
  6. spirit300  - Lotus Esprit Sport 300 British RHD (-X!) wedge supercar cockpit

Run via:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vr_cockpit_waveC1_sd.py
  Optional: -- --only boxer96,spirit300
"""
import io
import json
import math
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt

import bpy
import bmesh
from mathutils import Matrix, Vector

AUTOS_DIR = os.path.join(REPO, "img", "autos")
CK_ATLAS = "img/autos/vr_cockpit_atlas.webp"
CK_ATLAS_N = "img/autos/vr_cockpit_atlas_n.webp"
WHEEL_ATLAS = "img/autos/vr_wheels_atlas.webp"

TARGET_CARS = ["boxer96", "carson96", "cavallo360", "fmcgt4", "nsx", "spirit300"]

# 4x4 vr_cockpit_atlas.webp tile coordinates (col, row), V=0 top -> V=1 bottom
T_ALCANTARA = (0, 0)
T_CARBON = (1, 0)
T_LEATHER = (2, 0)
T_ALU = (3, 0)
T_CAGE = (0, 1)
T_HARNESS = (1, 1)
T_WHEEL_SUEDE = (2, 1)
T_FLOOR = (3, 1)
T_RALLY_GAUGE = (0, 2)
T_GT3_DASH = (1, 2)
T_F1_WHEEL = (2, 2)
T_SWITCHES = (3, 2)
T_TRIM = (0, 3)
T_CLASSIC_GAUGE = (1, 3)
T_WOOD = (2, 3)
T_EXTING = (3, 3)

# Sub-tile UV rects inside 512x512 tiles (matching src/60e2-vr.js vfInstrDrawTile!)
UV_CL_TACH = (0.025, 0.025, 0.475, 0.475)      # Tile (1,3) Live Tach + gear pill
UV_CL_SPEEDO = (0.525, 0.025, 0.975, 0.475)    # Tile (1,3) Live Speedo + km/h odo
UV_CL_OIL = (0.030, 0.604, 0.322, 0.896)       # Tile (1,3) Live Oil Bar
UV_CL_WATER = (0.354, 0.604, 0.646, 0.896)     # Tile (1,3) Live Water C
UV_CL_FUEL = (0.678, 0.604, 0.970, 0.896)      # Tile (1,3) Live Fuel
UV_SHIFT_ROW = (0.052, 0.056, 0.948, 0.156)    # Tile (1,2) 15-LED Shift Strip
UV_SWITCH_FULL = (0.022, 0.022, 0.978, 0.978)  # Tile (3,2) Live Trip + Switches
UV_SWITCH_TRIP = (0.055, 0.050, 0.945, 0.335)  # Tile (3,2) Trip OLED only
UV_RED_FABRIC = (0.04, 0.04, 0.96, 0.30)       # Tile (1,1) Pure woven red harness fabric
UV_EXTING_RED = (0.04, 0.04, 0.96, 0.24)       # Tile (3,3) Pure extinguisher red paint
UV_EXTING_LBL = (0.04, 0.32, 0.96, 0.72)       # Tile (3,3) FIRE EXT. label strip
UV_SUEDE_PURE = (0.04, 0.04, 0.38, 0.96)       # Tile (2,1) Pure dark suede without yellow stripe

# Exhaustive per-car legacy interior / driver / clipping mesh hide lists in auto.json cockpitAusblenden
HIDE_AUTO_PARTS = {
    "boxer96": [
        "STEERING001_s_2", "STEERING_s_0", "HEAD_s_0", "DRIVER_s_6", "DRIVERHAND_s_1",
        "SEAT_s_5", "CONSOLE001_s_0", "CONSOLE_s_0", "CABIN_s_12", "INNER_s_2", "CAR_s_0",
    ],
    "carson96": [
        "PEDAL2_s_4", "HANDLES_s_1", "CLUSTER_s_1", "CENTER_s_3", "SPEAKERS_s_1",
        "RADIO_s_0", "KNOBS_s_1", "FACE_s_5", "LIGHTER_s_1", "BEZEL2_s_1",
        "BEZEL_s_0", "PEDAL1_s_2", "REST_s_0", "PB_s_0", "TS_s_1",
        "SPSEATCS_s_17", "COLUM_s_0", "WISUNSHADEINT_s_1",
    ],
    "cavallo360": [
        "HEAD_s_0", "DRIVER_s_7", "STEERINGWH_s_2", "NECK_s_0",
        "CHAIR_s_0", "CHAIR1_s_1", "MIRRORS2_s_1",
    ],
    "fmcgt4": [
        "WHEEL_s_2", "HEAD_s_0", "DRIVER_s_0", "DRIVER001_s_1", "DRIVER002_s_0",
        "DRIVER003_s_1", "DRIVERHAND_s_1", "GEARSTICK_s_2", "CHAIRS_s_1", "RVMIRROR_s_2",
    ],
    "nsx": [
        "HEADS1_s_1", "DRIVERS20_s_11", "STEERINGWHS_s_2",
        "HANDLES_s_1", "BODYSIDE001_s_5",
    ],
    "spirit300": [
        "HEAD_s_1", "DRIVER_s_7", "DRIVERHAND_s_1", "OUTSIDE_s_3",
    ],
}

# Measured per-car cabin envelopes & bespoke layout presets (from auto.bin cross-sections!)
# Coordinate convention: +X = left, +Y = up, +Z = forward
CAR_SPECS = {
    "boxer96": {
        "archetype": "porsche_993",
        "rhd": False,
        "vr_eye": [0.340, 0.975, -0.085],
        "cockpit_fov": 70,
        "hide_cockpit": ["WIPER_s_1"],
        "cw": 0.675,            # interior cabin half-width (inside exterior door ~0.72..0.77)
        "roof_hw": 0.608,       # interior roof half-width at header aligned to exterior A-pillar top
        "y_floor": 0.145,       # above undertray 0.025
        "y_door_top": 0.725,    # snugly below side window glass (0.73..0.76)
        "y_roof": 1.118,        # just inside roof skin (1.136..1.160)
        "ws_top": (0.115, 1.092, 0.608),    # (z_hdr, y_hdr, x_hdr)
        "ws_mid": (0.390, 0.940, 0.640),    # A-pillar midpoint
        "ws_bot": (0.745, 0.735, 0.735),    # windshield base center & edge
        "a_pillar": [(0.735, 0.725, 0.655), (0.688, 0.840, 0.440), (0.642, 0.960, 0.255), (0.605, 1.072, 0.095)],
        "z_cowl_fwd": 0.765,
        "z_fw": 0.790,
        "z_rear": -0.560,
        "z_seat": -0.145,
        "dash_top": 0.740,
        "z_gauge": 0.535,
        "bin_cy": 0.728,
        "mir_m": (0.020, 1.015, 0.355, 0.084, 0.023, -8.0, 1.100, 0.215),
        "mir_lr": {"native": True, "x": 0.855, "y": 0.798, "z": 0.206, "rx": 0.068, "ry": 0.038, "yaw": 16.0, "p_exp": 2.4},
        "cage": "half",
        "dash_tile": T_LEATHER,
        "upper_tile": T_ALCANTARA,
        "console_tile": T_LEATHER,
        "door_tile": T_LEATHER,
        "accent_tile": T_ALU,
        "has_exting": True,
    },
    "carson96": {
        "archetype": "porsche_996gt",
        "rhd": False,
        "vr_eye": [0.340, 0.945, -0.075],
        "cockpit_fov": 70,
        "hide_cockpit": ["WIPER_s_1"],
        "cw": 0.675,
        "roof_hw": 0.578,
        "y_floor": 0.135,
        "y_door_top": 0.715,
        "y_roof": 1.125,
        "ws_top": (0.130, 1.095, 0.578),
        "ws_mid": (0.375, 0.935, 0.640),
        "ws_bot": (0.735, 0.725, 0.735),
        "a_pillar": [(0.735, 0.718, 0.640), (0.680, 0.845, 0.420), (0.630, 0.960, 0.245), (0.585, 1.070, 0.115)],
        "z_cowl_fwd": 0.745,
        "z_fw": 0.775,
        "z_rear": -0.560,
        "z_seat": -0.135,
        "dash_top": 0.723,
        "z_gauge": 0.535,
        "bin_cy": 0.706,
        "mir_m": (0.020, 1.010, 0.345, 0.084, 0.023, -8.0, 1.100, 0.210),
        "mir_lr": {"native": True, "x": 0.858, "y": 0.796, "z": 0.206, "rx": 0.068, "ry": 0.038, "yaw": 16.0, "p_exp": 2.4},
        "cage": "full",
        "dash_tile": T_ALCANTARA,
        "upper_tile": T_ALCANTARA,
        "console_tile": T_CARBON,
        "door_tile": T_CARBON,
        "accent_tile": T_ALU,
        "has_exting": True,
    },
    "cavallo360": {
        "archetype": "ferrari_360",
        "rhd": False,
        "vr_eye": [0.370, 0.865, -0.045],
        "cw": 0.715,
        "roof_hw": 0.612,
        "y_floor": 0.125,
        "y_door_top": 0.665,
        "y_roof": 0.988,
        "ws_top": (0.275, 0.938, 0.612),
        "ws_mid": (0.415, 0.838, 0.652),
        "ws_bot": (0.735, 0.665, 0.770),
        "a_pillar": [(0.770, 0.665, 0.735), (0.722, 0.745, 0.595), (0.658, 0.838, 0.415), (0.605, 0.936, 0.265)],
        "z_cowl_fwd": 0.865,
        "z_fw": 0.895,
        "z_rear": -0.560,
        "z_seat": -0.130,
        "dash_top": 0.692,
        "z_gauge": 0.525,
        "bin_cy": 0.698,
        "mir_m": (0.015, 0.905, 0.430, 0.082, 0.022, -8.0, 0.975, 0.305),
        "mir_lr": {"native": True, "x": 0.918, "y": 0.741, "z": 0.371, "rx": 0.067, "ry": 0.037, "yaw": 11.5, "p_exp": 2.4},
        "cage": "rear_bar",
        "dash_tile": T_LEATHER,
        "upper_tile": T_ALCANTARA,
        "console_tile": T_CARBON,
        "door_tile": T_LEATHER,
        "accent_tile": T_ALU,
        "has_exting": True,
    },
    "fmcgt4": {
        "archetype": "ford_gt40",
        "rhd": False,
        "vr_eye": [0.410, 0.878, -0.040],
        "cockpit_fov": 70,
        "cockpit_neig": 5.5,
        "cw": 0.765,
        "roof_hw": 0.635,
        "y_floor": 0.130,
        "y_door_top": 0.678,
        "y_roof": 0.985,
        "ws_top": (0.252, 0.955, 0.635),
        "ws_mid": (0.235, 0.844, 0.712),
        "ws_bot": (0.445, 0.696, 0.832),
        "a_pillar": [(0.832, 0.696, 0.445), (0.785, 0.770, 0.340), (0.712, 0.844, 0.235), (0.645, 0.935, 0.045)],
        "z_cowl_fwd": 0.805,
        "z_fw": 0.835,
        "z_rear": -0.540,
        "z_seat": -0.145,
        "dash_top": 0.708,
        "z_gauge": 0.545,
        "bin_cy": 0.715,
        "mir_m": (0.115, 0.916, 0.385, 0.078, 0.021, -7.0, 0.974, 0.240),
        "mir_lr": {"native": True, "x": 0.956, "y": 0.775, "z": 0.273, "rx": 0.062, "ry": 0.035, "yaw": 32.0, "p_exp": 2.4, "no_cup": True},
        "cage": "full",
        "dash_tile": T_ALCANTARA,
        "upper_tile": T_ALCANTARA,
        "console_tile": T_TRIM,
        "door_tile": T_TRIM,
        "accent_tile": T_ALU,
        "has_exting": True,
    },
    "nsx": {
        "archetype": "honda_nsxr",
        "rhd": False,
        "vr_eye": [0.352, 0.905, -0.055],
        "hide_cockpit": ["WIPER_s_1"],
        "cw": 0.710,
        "roof_hw": 0.535,
        "y_floor": 0.135,
        "y_door_top": 0.692,
        "y_roof": 1.078,
        "ws_top": (0.235, 1.050, 0.535),
        "ws_mid": (0.500, 0.880, 0.645),
        "ws_bot": (0.765, 0.708, 0.742),
        "a_pillar": [(0.742, 0.708, 0.765), (0.678, 0.830, 0.560), (0.618, 0.918, 0.440), (0.532, 1.045, 0.220)],
        "z_cowl_fwd": 0.920,
        "z_fw": 0.950,
        "z_rear": -0.580,
        "z_seat": -0.140,
        "dash_top": 0.728,
        "z_gauge": 0.545,
        "bin_cy": 0.725,
        "mir_m": (0.018, 0.978, 0.465, 0.084, 0.023, -8.5, 1.058, 0.345),
        "mir_lr": {"native": True, "x": 0.865, "y": 0.768, "z": 0.506, "rx": 0.074, "ry": 0.048, "yaw": 14.0, "p_exp": 2.8, "cup_depth": 0.024},
        "cage": "rear_bar",
        "dash_tile": T_ALCANTARA,
        "upper_tile": T_ALCANTARA,
        "console_tile": T_CARBON,
        "door_tile": T_LEATHER,
        "accent_tile": T_ALU,
        "has_exting": False,
    },
    "spirit300": {
        "archetype": "lotus_esprit",
        "rhd": True,             # RHD: driver on -X side!
        "vr_eye": [-0.360, 0.895, -0.065],
        "hide_cockpit": ["OUTSIDE_s_3"],
        "cw": 0.705,
        "roof_hw": 0.530,
        "y_floor": 0.135,
        "y_door_top": 0.695,
        "y_roof": 1.028,
        "ws_top": (0.295, 0.992, 0.528),
        "ws_mid": (0.525, 0.875, 0.568),
        "ws_bot": (0.805, 0.712, 0.718),
        "a_pillar": [(0.718, 0.712, 0.805), (0.648, 0.805, 0.630), (0.578, 0.898, 0.455), (0.522, 0.985, 0.295)],
        "z_cowl_fwd": 0.855,
        "z_fw": 0.890,
        "z_rear": -0.540,
        "z_seat": -0.145,
        "dash_top": 0.735,
        "z_gauge": 0.575,
        "bin_cy": 0.742,
        "mir_m": (-0.018, 0.938, 0.440, 0.082, 0.022, +8.5, 1.008, 0.335),
        "mir_lr": {"native": False, "x": 0.878, "y": 0.796, "z": 0.488, "rx": 0.065, "ry": 0.037, "yaw": 14.5, "p_exp": 2.4},
        "cage": "rear_bar",
        "dash_tile": T_LEATHER,
        "upper_tile": T_ALCANTARA,
        "console_tile": T_LEATHER,
        "door_tile": T_LEATHER,
        "accent_tile": T_WOOD,
        "has_exting": True,
    },
}


# --------------------------------------------------------------------------------------
# UV & Transform Utilities
# --------------------------------------------------------------------------------------
def _tile_uv_bounds(tile, sub=(0.0, 0.0, 1.0, 1.0), pad=0.008):
    col, row = tile
    tu0 = col * 0.25 + pad
    tv0 = row * 0.25 + pad
    tdu = 0.25 - 2.0 * pad
    tdv = 0.25 - 2.0 * pad
    su0, sv0, su1, sv1 = sub
    return tu0 + su0 * tdu, tv0 + sv0 * tdv, (su1 - su0) * tdu, (sv1 - sv0) * tdv


def _uv_tile(bm, uv_layer, tile, u_scale=1.8, v_scale=1.8, full_fit=False, face_filter=None, sub=(0.0, 0.0, 1.0, 1.0)):
    if not full_fit and tile == T_CARBON:
        u_scale = max(u_scale * 2.4, 6.4)
        v_scale = max(v_scale * 2.4, 6.4)
    u0, v0, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.009)
    faces = bm.faces if face_filter is None else face_filter
    if not faces:
        return
    if full_fit:
        xs = [v.co.x for f in faces for v in f.verts]
        ys = [v.co.y for f in faces for v in f.verts]
        zs = [v.co.z for f in faces for v in f.verts]
        xr, yr, zr = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
        x0, y0, z0 = min(xs), min(ys), min(zs)
        for f in faces:
            for loop in f.loops:
                co = loop.vert.co
                lu = (co.x - x0) / max(1e-5, xr) if xr >= zr else (co.z - z0) / max(1e-5, zr)
                lv = 1.0 - (co.y - y0) / max(1e-5, yr)
                if f.normal.z < -0.2:
                    lu = 1.0 - lu
                loop[uv_layer].uv = (u0 + max(0.0, min(1.0, lu)) * du, v0 + max(0.0, min(1.0, lv)) * dv)
    else:
        for f in faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                if ay >= ax and ay >= az:
                    su, sv = co.x * u_scale, co.z * v_scale
                elif ax >= az:
                    su, sv = co.z * u_scale, co.y * v_scale
                else:
                    su, sv = co.x * u_scale, co.y * v_scale
                fu = abs(((su % 2.0) + 2.0) % 2.0 - 1.0)
                fv = abs(((sv % 2.0) + 2.0) % 2.0 - 1.0)
                loop[uv_layer].uv = (u0 + fu * du, v0 + fv * dv)


def _rot_mat(rot_euler):
    return (
        Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )


def _norm3(v):
    ln = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if ln < 1e-9:
        return (0.0, 0.0, -1.0)
    return (v[0] / ln, v[1] / ln, v[2] / ln)


def _cross3(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


# --------------------------------------------------------------------------------------
# Film-Reference AAA Blender 5.3 PartBuilder
# --------------------------------------------------------------------------------------
class PartBuilder:
    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.78, metal=0.06, open_driver_facing=False, tex=None):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = rough
        self.metal = metal
        self.open_driver_facing = open_driver_facing
        self.tex = tex
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.0, segs=2, u_scale=1.8, v_scale=1.8, full_fit=False, sub=(0.0, 0.0, 1.0, 1.0)):
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        vset = set(res["verts"])
        edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        faces_before = set(self.bm.faces)
        if bevel > 0.0 and edges:
            bres = bmesh.ops.bevel(
                self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                segments=segs, profile=0.55, affect="EDGES", clamp_overlap=True,
            )
            for v in bres.get("verts", []):
                vset.add(v)
        new_faces = [f for f in self.bm.faces if f not in faces_before or all(v in vset for v in f.verts)]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, full_fit=full_fit, face_filter=new_faces, sub=sub)

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, cap_ends=True, sub=(0.0, 0.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-4:
            return
        mid = (v0 + v1) * 0.5
        rot = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized()).to_matrix().to_4x4()
        mat = Matrix.Translation(mid) @ rot
        faces_before = set(self.bm.faces)
        bmesh.ops.create_cone(
            self.bm, cap_ends=cap_ends, cap_tris=True, segments=segs,
            radius1=radius, radius2=radius if r1 is None else r1,
            depth=length, matrix=mat,
        )
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.010)
        inv_mat = mat.inverted()
        for f in new_faces:
            for loop in f.loops:
                lp = inv_mat @ loop.vert.co
                ang = (math.atan2(lp.y, lp.x) + math.pi) / math.tau
                t_len = (lp.z / max(1e-4, length)) + 0.5
                fu = abs(((ang * 2.0) % 2.0) - 1.0)
                fv = max(0.0, min(1.0, t_len))
                loop[self.uv_layer].uv = (u0 + fu * du, v0_uv + fv * dv)

    def add_curved_tube(self, points, radius, tile, segs=24, cap_ends=True, sub=(0.0, 0.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        pts = [Vector(p) for p in points]
        if len(pts) < 2:
            return
        rings = []
        up_ref = Vector((0.0, 1.0, 0.0))
        prev_n = None
        for idx, pt in enumerate(pts):
            if idx == 0:
                tang = (pts[1] - pts[0]).normalized()
            elif idx == len(pts) - 1:
                tang = (pts[-1] - pts[-2]).normalized()
            else:
                t1 = (pts[idx] - pts[idx - 1]).normalized()
                t2 = (pts[idx + 1] - pts[idx]).normalized()
                tang = (t1 + t2).normalized() if (t1 + t2).length > 1e-5 else t2
            if prev_n is None:
                ref = up_ref if abs(tang.dot(up_ref)) < 0.92 else Vector((1.0, 0.0, 0.0))
                n = tang.cross(ref).normalized()
            else:
                n = prev_n - tang * prev_n.dot(tang)
                n = n.normalized() if n.length > 1e-5 else tang.cross(Vector((0.0, 0.0, 1.0))).normalized()
            b = tang.cross(n).normalized()
            prev_n = n
            ring = []
            for j in range(segs):
                a = j * math.tau / segs
                ring.append(self.bm.verts.new(pt + (n * math.cos(a) + b * math.sin(a)) * radius))
            rings.append(ring)

        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.010)
        for k in range(len(rings) - 1):
            ra, rb = rings[k], rings[k + 1]
            va, vb = k / float(len(rings) - 1), (k + 1) / float(len(rings) - 1)
            for j in range(segs):
                jn = (j + 1) % segs
                try:
                    f = self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn]))
                    ua = abs(((j / float(segs)) * 2.0) - 1.0)
                    ub = abs((((j + 1) / float(segs)) * 2.0) - 1.0)
                    f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)
                except ValueError:
                    pass
        if cap_ends:
            for ring, rev in ((rings[0], True), (rings[-1], False)):
                try:
                    f = self.bm.faces.new(list(reversed(ring)) if rev else ring)
                    for lp in f.loops:
                        lp[self.uv_layer].uv = (u0 + 0.5 * du, v0_uv + 0.5 * dv)
                except ValueError:
                    pass

    def add_sphere(self, center, radius, tile, segs=24, rings=14, scale=(1.0, 1.0, 1.0), sub=(0.0, 0.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces, sub=sub)

    def add_ring_bezel(self, center, outer_r, inner_r, depth, tile, rot_euler=(0.0, 0.0, 0.0), segs=32):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        cham = min(0.0028, (outer_r - inner_r) * 0.42, depth * 0.35)
        prof = [
            (outer_r, depth * 0.5),
            (outer_r, -depth * 0.5 + cham),
            (outer_r - cham * 0.65, -depth * 0.5),
            (inner_r + cham * 0.65, -depth * 0.5),
            (inner_r, -depth * 0.5 + cham),
            (inner_r, depth * 0.5),
        ]
        n_p = len(prof)
        rings = []
        for i in range(segs):
            a = i * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            rings.append([self.bm.verts.new(mat @ Vector((ca * r, sa * r, z))) for r, z in prof])
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012)
        for i in range(segs):
            inext = (i + 1) % segs
            ua = abs(((i / float(segs)) * 2.0) - 1.0)
            ub = abs((((i + 1) / float(segs)) * 2.0) - 1.0)
            for k in range(n_p):
                kn = (k + 1) % n_p
                try:
                    f = self.bm.faces.new((rings[i][k], rings[inext][k], rings[inext][kn], rings[i][kn]))
                    va, vb = k / float(n_p), (k + 1) / float(n_p)
                    f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                except ValueError:
                    pass

    def add_disc(self, center, radius, tile, sub=(0.0, 0.0, 1.0, 1.0), rot_euler=(0.0, 0.0, 0.0), segs=32):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.002)
        vc = self.bm.verts.new(mat @ Vector((0.0, 0.0, 0.0)))
        ring, uvs = [], []
        for i in range(segs):
            a = i * math.tau / segs
            lx = -math.cos(a) * radius
            ly = math.sin(a) * radius
            ring.append(self.bm.verts.new(mat @ Vector((lx, ly, 0.0))))
            lu = 0.5 - lx / (2.0 * radius)
            lv = 0.5 - ly / (2.0 * radius)
            uvs.append((u0 + lu * du, v0_uv + lv * dv))
        c_uv = (u0 + 0.5 * du, v0_uv + 0.5 * dv)
        for i in range(segs):
            inext = (i + 1) % segs
            try:
                f = self.bm.faces.new((vc, ring[i], ring[inext]))
                f.loops[0][self.uv_layer].uv = c_uv
                f.loops[1][self.uv_layer].uv = uvs[i]
                f.loops[2][self.uv_layer].uv = uvs[inext]
            except ValueError:
                pass

    def add_panel_quad(self, center, width, height, tile, sub=(0.0, 0.0, 1.0, 1.0), rot_euler=(0.0, 0.0, 0.0)):
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.002)
        hw, hh = width * 0.5, height * 0.5
        pts = [
            (Vector((+hw, -hh, 0.0)), (u0, v0_uv + dv)),
            (Vector((-hw, -hh, 0.0)), (u0 + du, v0_uv + dv)),
            (Vector((-hw, +hh, 0.0)), (u0 + du, v0_uv)),
            (Vector((+hw, +hh, 0.0)), (u0, v0_uv)),
        ]
        vs = [self.bm.verts.new(mat @ p) for p, _ in pts]
        f = self.bm.faces.new(vs)
        for lp, (_, uv) in zip(f.loops, pts):
            lp[self.uv_layer].uv = uv

    def add_hollow_binnacle(self, center, inner_w, inner_h, depth, wall, tile, back_tile=T_TRIM, segs=32, visor_overhang=0.048, arch_style="dome"):
        """TRUE OPEN-FRONT U-shaped sculpted instrument visor hood (100% open toward -Z).
        Backplate sits strictly behind recessed dials at z_back = center.z + depth*0.5.
        """
        segs = max(24, int(segs))
        cx, cy, cz = center
        hw, hh = inner_w * 0.5, inner_h * 0.5
        z_front_bot = cz - depth * 0.5
        z_front_top = cz - depth * 0.5 - visor_overhang
        z_back = cz + depth * 0.5

        inner_pts, outer_pts = [], []
        if arch_style == "wide":
            # Flat-topped racing hood with generous corner fillets (NSX / GT40 / Lotus)
            r_c = min(hw * 0.36, hh * 0.65)
            side_h = max(0.01, inner_h - r_c)
            inner_pts.append((+hw, -hh))
            outer_pts.append((+hw + wall, -hh - wall * 0.35))
            # Left rounded shoulder -> flat brow -> right rounded shoulder
            n_q = max(8, segs // 3)
            for i in range(n_q + 1):
                a = i * (math.pi * 0.5) / n_q
                ix = (hw - r_c) + math.cos(a) * r_c
                iy = -hh + side_h + math.sin(a) * r_c
                ox = (hw - r_c) + math.cos(a) * (r_c + wall)
                oy = -hh + side_h + math.sin(a) * (r_c + wall)
                inner_pts.append((ix, iy))
                outer_pts.append((ox, oy))
            for i in range(1, n_q):
                t = i / float(n_q)
                x_top = (hw - r_c) * (1.0 - 2.0 * t)
                camber = 0.008 * math.sin(t * math.pi)
                inner_pts.append((x_top, hh + camber))
                outer_pts.append((x_top, hh + wall + camber))
            for i in range(n_q + 1):
                a = math.pi * 0.5 + i * (math.pi * 0.5) / n_q
                ix = -(hw - r_c) + math.cos(a) * r_c
                iy = -hh + side_h + math.sin(a) * r_c
                ox = -(hw - r_c) + math.cos(a) * (r_c + wall)
                oy = -hh + side_h + math.sin(a) * (r_c + wall)
                inner_pts.append((ix, iy))
                outer_pts.append((ox, oy))
            inner_pts.append((-hw, -hh))
            outer_pts.append((-hw - wall, -hh - wall * 0.35))
        else:
            # Classic Porsche / Ferrari sweeping curved dome hood
            arch_r = min(hw, hh * 0.88)
            side_h = max(0.01, inner_h - arch_r)
            inner_pts.append((+hw, -hh))
            outer_pts.append((+hw + wall, -hh - wall * 0.35))
            y_arch_c = -hh + side_h
            for i in range(segs + 1):
                ang = (i / float(segs)) * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                inner_pts.append((ca * hw, y_arch_c + sa * arch_r))
                outer_pts.append((ca * (hw + wall), y_arch_c + sa * (arch_r + wall)))
            inner_pts.append((-hw, -hh))
            outer_pts.append((-hw - wall, -hh - wall * 0.35))

        n = len(inner_pts)
        v_in_f, v_out_f, v_in_b, v_out_b = [], [], [], []
        for (ix, iy), (ox, oy) in zip(inner_pts, outer_pts):
            top_frac = max(0.0, min(1.0, (iy + hh) / max(1e-4, inner_h)))
            zf = z_front_bot + (z_front_top - z_front_bot) * (top_frac ** 1.25)
            v_in_f.append(self.bm.verts.new(Vector((cx + ix, cy + iy, zf))))
            v_out_f.append(self.bm.verts.new(Vector((cx + ox, cy + oy, zf + 0.005))))
            v_in_b.append(self.bm.verts.new(Vector((cx + ix, cy + iy, z_back))))
            v_out_b.append(self.bm.verts.new(Vector((cx + ox, cy + oy, z_back + 0.016))))

        faces_hood = []
        for i in range(n - 1):
            faces_hood.append(self.bm.faces.new((v_out_f[i], v_in_f[i], v_in_f[i + 1], v_out_f[i + 1])))
            faces_hood.append(self.bm.faces.new((v_in_f[i], v_in_b[i], v_in_b[i + 1], v_in_f[i + 1])))
            faces_hood.append(self.bm.faces.new((v_out_b[i], v_out_f[i], v_out_f[i + 1], v_out_b[i + 1])))
            faces_hood.append(self.bm.faces.new((v_in_b[i], v_out_b[i], v_out_b[i + 1], v_in_b[i + 1])))
        # Bottom floor shelf of binnacle cavity
        faces_hood.append(self.bm.faces.new((v_in_f[-1], v_in_b[-1], v_in_b[0], v_in_f[0])))
        faces_hood.append(self.bm.faces.new((v_out_f[0], v_out_b[0], v_out_b[-1], v_out_f[-1])))
        faces_hood.append(self.bm.faces.new((v_out_f[-1], v_in_f[-1], v_in_f[0], v_out_f[0])))

        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.2, v_scale=2.2, face_filter=faces_hood)

        # Solid recessed matte gauge backplate strictly behind dials!
        self.add_box((cx, cy, z_back + 0.009), (inner_w + wall * 1.4, inner_h + wall * 0.9, 0.016), back_tile, bevel=0.003, segs=1, u_scale=2.0, v_scale=2.0)

    def add_sculpted_mirror_housing(self, center, w, h, depth, yaw_deg, tile_shell, tile_bezel=T_TRIM, p_exp=2.8, segs=28):
        """Hollowed 3D aerodynamic beveled mirror shell rotated by yaw_deg with recessed bezel cavity."""
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        hw, hh = w * 0.5, h * 0.5
        rim_t = 0.0072
        z_front = -depth * 0.5
        z_cavity = z_front + 0.0085
        z_rear = +depth * 0.5
        pwr = 2.0 / p_exp

        def _cpt(a, rx, ry):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** pwr, ca) * rx, math.copysign(abs(sa) ** pwr, sa) * ry

        in_f, out_f, in_c, mid_r, tail_r = [], [], [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _cpt(a, hw, hh)
            ox, oy = _cpt(a, hw + rim_t, hh + rim_t)
            mx, my = _cpt(a, (hw + rim_t) * 0.94, (hh + rim_t) * 0.94)
            tx, ty = _cpt(a, (hw + rim_t) * 0.72, (hh + rim_t) * 0.70)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.0022))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.98, iy * 0.98, z_cavity))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.55))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_back_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cavity + 0.002)))
        v_nose_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + 0.007)))

        bezel_faces, shell_faces = [], []
        for i in range(segs):
            inext = (i + 1) % segs
            bezel_faces.append(self.bm.faces.new((out_f[i], in_f[i], in_f[inext], out_f[inext])))
            bezel_faces.append(self.bm.faces.new((in_f[i], in_c[i], in_c[inext], in_f[inext])))
            bezel_faces.append(self.bm.faces.new((in_c[i], v_back_c, in_c[inext])))
            shell_faces.append(self.bm.faces.new((mid_r[i], out_f[i], out_f[inext], mid_r[inext])))
            shell_faces.append(self.bm.faces.new((tail_r[i], mid_r[i], mid_r[inext], tail_r[inext])))
            shell_faces.append(self.bm.faces.new((tail_r[i], tail_r[inext], v_nose_c)))

        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile_bezel, u_scale=2.5, v_scale=2.5, face_filter=bezel_faces)
        _uv_tile(self.bm, self.uv_layer, tile_shell, u_scale=2.0, v_scale=2.0, face_filter=shell_faces)

    def add_mirror_gasket_cup(self, center, rx, ry, yaw_deg, depth=0.016, rim_t=0.0065, p_exp=2.4, tile=T_TRIM, segs=24):
        """Slim beveled dark bezel rim + backing cup seating a live mirror pane flush inside a native mirror housing."""
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        pwr = 2.0 / p_exp

        def _cpt(a, ax, ay):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** pwr, ca) * ax, math.copysign(abs(sa) ** pwr, sa) * ay

        r_in_f, r_out_f, r_out_b = [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _cpt(a, rx * 0.99, ry * 0.99)
            ox, oy = _cpt(a, rx + rim_t, ry + rim_t)
            r_in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, 0.002))))
            r_out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, -0.001))))
            r_out_b.append(self.bm.verts.new(mat @ Vector((ox * 0.96, oy * 0.96, depth))))
        vc_b = self.bm.verts.new(mat @ Vector((0.0, 0.0, depth + 0.002)))
        faces = []
        for i in range(segs):
            inext = (i + 1) % segs
            faces.append(self.bm.faces.new((r_out_f[i], r_in_f[i], r_in_f[inext], r_out_f[inext])))
            faces.append(self.bm.faces.new((r_out_b[i], r_out_f[i], r_out_f[inext], r_out_b[inext])))
            faces.append(self.bm.faces.new((r_out_b[i], r_out_b[inext], vc_b)))
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.5, v_scale=2.5, face_filter=faces)

    def add_pleated_boot(self, base_center, top_center, r_base, r_top, tile, folds=5, segs=24):
        segs = max(24, int(segs))
        p0, p1 = Vector(base_center), Vector(top_center)
        n_rings = folds * 2 + 1
        rings = []
        for k in range(n_rings):
            t = k / float(n_rings - 1)
            c = p0.lerp(p1, t)
            r = r_base + (r_top - r_base) * t
            if 0 < k < n_rings - 1:
                r += (0.0055 if (k % 2 == 1) else -0.0045) * (1.0 - 0.35 * t)
            ring = []
            for j in range(segs):
                a = j * math.tau / segs
                ring.append(self.bm.verts.new(Vector((c.x + math.cos(a) * r, c.y, c.z + math.sin(a) * r))))
            rings.append(ring)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012)
        for k in range(n_rings - 1):
            ra, rb = rings[k], rings[k + 1]
            va, vb = k / float(n_rings - 1), (k + 1) / float(n_rings - 1)
            for j in range(segs):
                jn = (j + 1) % segs
                f = self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn]))
                ua = abs(((j / float(segs)) * 2.0) - 1.0)
                ub = abs((((j + 1) / float(segs)) * 2.0) - 1.0)
                f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                f.loops[1][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                f.loops[3][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)

    def add_toggle_switch(self, pos, rot_euler=(0.0, 0.0, 0.0), flipped_up=True, guarded=False):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p_base = mat @ Vector((0.0, 0.0, 0.002))
        p_nut = mat @ Vector((0.0, 0.0, -0.0048))
        self.add_tube(p_base, p_nut, 0.0055, T_ALU, segs=24, r1=0.0046)
        dy_tip = 0.0062 if flipped_up else -0.0062
        p_tip = mat @ Vector((0.0, dy_tip, -0.018))
        self.add_tube(p_nut, p_tip, 0.0020, T_ALU, segs=24, r1=0.0027)
        self.add_sphere(p_tip, 0.0028, T_ALU, segs=24, rings=10)
        if guarded:
            g_c = mat @ Vector((0.0, 0.010, -0.013))
            self.add_box(g_c, (0.011, 0.019, 0.010), T_HARNESS, rot_euler=(rot_euler[0] + 0.55, rot_euler[1], rot_euler[2]), bevel=0.0015, segs=1, sub=UV_RED_FABRIC)

    def add_rotary_knob(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.012, depth=0.013, tile=T_TRIM, cap_tile=T_ALU):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p0 = mat @ Vector((0.0, 0.0, 0.002))
        p1 = mat @ Vector((0.0, 0.0, -depth))
        self.add_tube(p0, p1, radius, tile, segs=24, r1=radius * 0.90)
        p_cap = mat @ Vector((0.0, 0.0, -depth - 0.0018))
        self.add_tube(p1, p_cap, radius * 0.74, cap_tile, segs=24)

    def add_round_vent(self, pos, radius, rot_euler=(0.0, 0.0, 0.0), ring_tile=T_ALU, core_tile=T_TRIM):
        """Detailed 32-segment circular automotive air vent with recessed louvered blades."""
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        self.add_ring_bezel(pos, radius, radius * 0.76, 0.015, ring_tile, rot_euler=rot_euler, segs=32)
        p0 = mat @ Vector((0.0, 0.0, 0.002))
        p1 = mat @ Vector((0.0, 0.0, 0.016))
        self.add_tube(p0, p1, radius * 0.78, core_tile, segs=24)
        for frac in (-0.42, -0.14, 0.14, 0.42):
            lc = mat @ Vector((0.0, frac * radius, 0.001))
            lw = 2.0 * math.sqrt(max(1e-5, (radius * 0.72) ** 2 - (frac * radius) ** 2))
            self.add_box(lc, (lw, 0.0024, 0.009), core_tile, rot_euler=rot_euler)
        tab_c = mat @ Vector((0.0, 0.0, -0.002))
        self.add_box(tab_c, (0.006, 0.008, 0.007), ring_tile, rot_euler=rot_euler, bevel=0.001, segs=1)

    def add_curved_headliner(self, z_back, z_front, y_back, y_front, w_back, w_front, tile, arch_rise=0.022, segs_x=16, segs_z=8):
        """Smooth contoured automotive ceiling headliner shell (facing downward into cabin)."""
        thick = 0.016
        grid_in, grid_out = [], []
        for iz in range(segs_z + 1):
            tz = iz / float(segs_z)
            z = z_back + (z_front - z_back) * tz
            y_base = y_back + (y_front - y_back) * tz
            hw = w_back + (w_front - w_back) * tz
            row_in, row_out = [], []
            for ix in range(segs_x + 1):
                tx = (ix / float(segs_x)) * 2.0 - 1.0  # -1..+1
                x = tx * hw
                # Gentle arched roof dome curving down smoothly to cant rails
                dome = arch_rise * (1.0 - tx * tx)
                row_in.append(self.bm.verts.new(Vector((x, y_base + dome, z))))
                row_out.append(self.bm.verts.new(Vector((x, y_base + dome + thick, z))))
            grid_in.append(row_in)
            grid_out.append(row_out)

        faces = []
        for iz in range(segs_z):
            for ix in range(segs_x):
                # Downward-facing inner ceiling
                faces.append(self.bm.faces.new((grid_in[iz][ix], grid_in[iz][ix + 1], grid_in[iz + 1][ix + 1], grid_in[iz + 1][ix])))
                # Upward-facing outer shell (solid closure)
                faces.append(self.bm.faces.new((grid_out[iz][ix], grid_out[iz + 1][ix], grid_out[iz + 1][ix + 1], grid_out[iz][ix + 1])))
        # Close front & rear rim caps
        for ix in range(segs_x):
            faces.append(self.bm.faces.new((grid_in[0][ix], grid_out[0][ix], grid_out[0][ix + 1], grid_in[0][ix + 1])))
            faces.append(self.bm.faces.new((grid_in[-1][ix + 1], grid_out[-1][ix + 1], grid_out[-1][ix], grid_in[-1][ix])))
        for iz in range(segs_z):
            faces.append(self.bm.faces.new((grid_in[iz + 1][0], grid_out[iz + 1][0], grid_out[iz][0], grid_in[iz][0])))
            faces.append(self.bm.faces.new((grid_in[iz][-1], grid_out[iz][-1], grid_out[iz + 1][-1], grid_in[iz + 1][-1])))

        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=1.8, v_scale=1.8, face_filter=faces)

    def finalize_to_arrays(self):
        if len(self.bm.verts) == 0:
            self.bm.free()
            return np.zeros((0, 8), dtype=np.float32), np.zeros((0,), dtype=np.uint16)
        if self.open_driver_facing or self.rolle.startswith("spiegel_"):
            self.bm.normal_update()
            for f in self.bm.faces:
                if f.normal.z > 0.0:
                    f.normal_flip()
            self.bm.normal_update()
        else:
            bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
            sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(52.0)]
            if sharp:
                bmesh.ops.split_edges(self.bm, edges=sharp)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)

        me = bpy.data.meshes.new("tmp_" + self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()

        uv_data = me.uv_layers.active.data if me.uv_layers.active else None
        verts_out = []
        idx_out = []
        v_map = {}

        for poly in me.polygons:
            if len(poly.loop_indices) != 3:
                continue
            tri_idx = []
            for li in poly.loop_indices:
                loop = me.loops[li]
                vi = loop.vertex_index
                v = me.vertices[vi]
                co = v.co
                n = poly.normal if (self.open_driver_facing or self.rolle.startswith("spiegel_")) else v.normal
                uv = uv_data[li].uv if uv_data else (0.0, 0.0)
                key = (
                    round(co.x, 5), round(co.y, 5), round(co.z, 5),
                    round(n.x, 4), round(n.y, 4), round(n.z, 4),
                    round(uv[0], 4), round(uv[1], 4),
                )
                oi = v_map.get(key)
                if oi is None:
                    oi = len(verts_out)
                    v_map[key] = oi
                    verts_out.append((co.x, co.y, co.z, n.x, n.y, n.z, uv[0], uv[1]))
                tri_idx.append(oi)
            idx_out.extend(tri_idx)

        bpy.data.meshes.remove(me)
        return np.asarray(verts_out, dtype=np.float32), np.asarray(idx_out, dtype=np.uint16)


# --------------------------------------------------------------------------------------
# Shaped 24-Segment Superellipse Live Mirror Disc (exact FBO aspect & -Z normal)
# --------------------------------------------------------------------------------------
def build_superellipse_mirror_disc(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.4, segs=24, pitch_deg=0.0):
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    nx = -math.sin(yaw) * math.cos(pitch)
    ny = math.sin(pitch)
    nz = -math.cos(yaw) * math.cos(pitch)
    N = _norm3((nx, ny, nz))
    R_vec = _norm3(_cross3(N, (0.0, 1.0, 0.0)))
    u_axis = (-R_vec[0], -R_vec[1], -R_vec[2])
    v_tmp = _norm3(_cross3(u_axis, N))
    v_axis = (-v_tmp[0], -v_tmp[1], -v_tmp[2])

    fbo_asp = (320.0 / 112.0) if slot == "M" else (256.0 / 160.0)
    mir_asp = max(0.25, rx / max(1e-5, ry))
    if mir_asp >= fbo_asp:
        du = 0.49
        dv = 0.49 * (fbo_asp / mir_asp)
    else:
        dv = 0.49
        du = 0.49 * (mir_asp / fbo_asp)

    verts = [[cx, cy, cz, N[0], N[1], N[2], 0.5, 0.5]]
    for k in range(segs):
        ang = (2.0 * math.pi * k) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ex = math.copysign(abs(ca) ** (2.0 / p_exp), ca)
        ey = math.copysign(abs(sa) ** (2.0 / p_exp), sa)
        px = cx + u_axis[0] * (ex * rx) + v_axis[0] * (ey * ry)
        py = cy + u_axis[1] * (ex * rx) + v_axis[1] * (ey * ry)
        pz = cz + u_axis[2] * (ex * rx) + v_axis[2] * (ey * ry)
        u = 0.5 + ex * du
        v = 0.5 + ey * dv
        verts.append([px, py, pz, N[0], N[1], N[2], u, v])

    inds = []
    for k in range(segs):
        inds.extend([0, 1 + k, 1 + ((k + 1) % segs)])
    return np.asarray(verts, dtype=np.float32), np.asarray(inds, dtype=np.uint16)


# --------------------------------------------------------------------------------------
# Detailed Modular Cockpit Assemblies
# --------------------------------------------------------------------------------------
def build_sport_bucket_seat(pb_seats, pb_harness, pb_metal, sx, yf, z_seat, w_seat=0.41, h_back=0.64, insert_tile=T_ALCANTARA, shell_tile=T_CARBON, red_harness=True):
    """Multi-layered film-reference sport bucket seat with bolsters, harness eyelets, rails & 4-pt belt."""
    # Dual anodized floor slider rails + 4 bolted mounting brackets
    for sg in (-1.0, 1.0):
        rx = sx + sg * w_seat * 0.37
        pb_seats.add_box((rx, yf + 0.032, z_seat + 0.04), (0.034, 0.034, 0.38), T_TRIM, bevel=0.005, segs=2)
        pb_metal.add_box((rx, yf + 0.056, z_seat + 0.03), (0.012, 0.045, 0.30), T_ALU, bevel=0.002, segs=1)
        for zb in (z_seat - 0.12, z_seat + 0.18):
            pb_metal.add_tube((rx, yf + 0.016, zb), (rx, yf + 0.052, zb), 0.006, T_ALU, segs=24)

    # Contoured lower cushion + stitched center rib pads + raised thigh bolsters
    pb_seats.add_box((sx, yf + 0.100, z_seat + 0.06), (w_seat * 0.86, 0.075, 0.42), T_LEATHER, bevel=0.024, segs=2)
    for kb in (-0.11, 0.0, 0.11):
        pb_seats.add_box((sx, yf + 0.136, z_seat + 0.06 + kb), (w_seat * 0.62, 0.024, 0.095), insert_tile, bevel=0.009, segs=2)
    for sg in (-1.0, 1.0):
        pb_seats.add_box((sx + sg * w_seat * 0.43, yf + 0.165, z_seat + 0.06), (0.088, 0.135, 0.44), T_LEATHER, rot_euler=(0.0, 0.0, -sg * 0.12), bevel=0.024, segs=2)

    # Reclined composite shell backrest + ribbed center inserts + torso & shoulder bolsters
    tilt = math.radians(-17.0)
    z_bk = z_seat - 0.175
    y_bk = yf + 0.115 + h_back * 0.48
    pb_seats.add_box((sx, y_bk, z_bk - 0.036), (w_seat * 0.88, h_back, 0.048), shell_tile, rot_euler=(tilt, 0.0, 0.0), bevel=0.018, segs=2)
    pb_seats.add_box((sx, y_bk, z_bk + 0.004), (w_seat * 0.68, h_back * 0.90, 0.042), insert_tile, rot_euler=(tilt, 0.0, 0.0), bevel=0.015, segs=2)
    # Contoured headrest pad
    pb_seats.add_box((sx, y_bk + h_back * 0.41, z_bk - 0.065), (w_seat * 0.48, 0.145, 0.062), T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.022, segs=2)
    for sg in (-1.0, 1.0):
        # Side torso bolster
        pb_seats.add_box((sx + sg * w_seat * 0.40, y_bk - 0.05, z_bk + 0.072), (0.084, h_back * 0.56, 0.165), T_LEATHER, rot_euler=(tilt, sg * 0.22, 0.0), bevel=0.022, segs=2)
        # Upper shoulder wing bolster
        pb_seats.add_box((sx + sg * w_seat * 0.35, y_bk + h_back * 0.27, z_bk + 0.025), (0.078, h_back * 0.26, 0.130), T_LEATHER, rot_euler=(tilt, sg * 0.18, 0.0), bevel=0.020, segs=2)
        # Machined aluminum shoulder harness pass-through grommet rings
        pb_metal.add_ring_bezel((sx + sg * 0.088, y_bk + h_back * 0.24, z_bk - 0.018), 0.024, 0.016, 0.026, T_ALU, rot_euler=(tilt, 0.0, 0.0), segs=24)

    # 4-point racing harness straps (pure red woven fabric on belts, silver camlock at center!)
    if red_harness:
        for sg in (-1.0, 1.0):
            pb_harness.add_box((sx + sg * 0.088, y_bk + 0.02, z_bk + 0.032), (0.052, h_back * 0.62, 0.012), T_HARNESS, rot_euler=(tilt, 0.0, 0.0), bevel=0.002, segs=1, sub=UV_RED_FABRIC)
            pb_harness.add_box((sx + sg * 0.110, yf + 0.152, z_seat + 0.05), (0.052, 0.012, 0.26), T_HARNESS, bevel=0.002, segs=1, sub=UV_RED_FABRIC)
        # Central rotary metal camlock buckle resting on cushion
        pb_metal.add_tube((sx, yf + 0.150, z_seat + 0.02), (sx, yf + 0.168, z_seat + 0.02), 0.024, T_ALU, segs=24)
        pb_harness.add_tube((sx, yf + 0.168, z_seat + 0.02), (sx, yf + 0.172, z_seat + 0.02), 0.014, T_HARNESS, segs=24, sub=UV_RED_FABRIC)


def build_pedal_box(pb_metal, pb_controls, dx, yf, z_fw):
    """3D hanging motorsport drilled aluminum pedal assembly (Clutch, Brake, Gas + Dead Pedal)."""
    z_ped = z_fw - 0.085
    y_ped = yf + 0.165
    y_piv = yf + 0.340
    # Left-to-right order (+X to -X): Dead pedal (leftmost), Clutch, Brake, Throttle (rightmost)
    pedals = [
        (dx + 0.082, 0.050, 0.078, True),   # Clutch
        (dx + 0.002, 0.058, 0.078, True),   # Brake
        (dx - 0.078, 0.044, 0.118, False),  # Throttle (taller aluminum organ/sport pedal)
    ]
    for px, pw, ph, has_grip in pedals:
        # Curved tubular steel pedal stalk from upper pivot bracket down to pad
        pb_controls.add_curved_tube([
            (px, y_piv, z_ped + 0.055),
            (px, y_piv - 0.07, z_ped + 0.035),
            (px, y_ped + 0.01, z_ped + 0.012),
        ], 0.0072, T_CAGE, segs=24)
        # Machined brushed aluminum pedal face plate angled toward driver
        prot = (math.radians(-22.0), 0.0, 0.0)
        pb_metal.add_box((px, y_ped, z_ped), (pw, ph, 0.008), T_ALU, rot_euler=prot, bevel=0.002, segs=2)
        if has_grip:
            for gy in (-0.022, 0.0, 0.022):
                pb_controls.add_box((px, y_ped + gy, z_ped - 0.0045), (pw * 0.72, 0.009, 0.004), T_TRIM, rot_euler=prot, bevel=0.001, segs=1)
        else:
            for gy in (-0.032, 0.0, 0.032):
                pb_controls.add_tube((px, y_ped + gy, z_ped - 0.005), (px, y_ped + gy, z_ped + 0.002), 0.0065, T_TRIM, segs=24)
    # Brushed aluminum dead-pedal footrest on outboard kick panel
    fp_x = dx + 0.165 if dx > 0 else dx + 0.145
    pb_metal.add_box((fp_x, yf + 0.155, z_ped + 0.02), (0.068, 0.165, 0.010), T_ALU, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.003, segs=2)


def build_door_cards(pb_cabin, pb_metal, pb_harness, spec):
    """Sculpted multi-layer L+R door cards, armrests, speaker grilles, aluminum latches & scuff plates."""
    cw = spec["cw"]
    yf = spec["y_floor"]
    y_dt = spec["y_door_top"]
    z_rear = spec["z_rear"]
    z_fw = spec["z_fw"]
    z_seat = spec["z_seat"]
    door_tile = spec["door_tile"]
    upper_tile = spec["upper_tile"]
    arch = spec["archetype"]

    door_h = max(0.36, y_dt - yf)
    door_z0 = z_rear + 0.02
    door_z1 = z_fw + 0.01
    door_len = door_z1 - door_z0
    door_zc = 0.5 * (door_z0 + door_z1)

    for sg in (-1.0, 1.0):
        # Main contoured door inner panel (tucked strictly inside exterior door skin)
        pb_cabin.add_box((sg * (cw + 0.010), yf + door_h * 0.50, door_zc), (0.044, door_h + 0.02, door_len), door_tile, bevel=0.010, segs=2, u_scale=2.0, v_scale=2.0)
        # Sculpted upper beltline bolster + rubber window weatherstrip cap
        pb_cabin.add_box((sg * (cw - 0.002), y_dt - 0.010, door_zc), (0.056, 0.038, door_len + 0.01), upper_tile, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)
        pb_cabin.add_box((sg * (cw + 0.016), y_dt + 0.010, door_zc), (0.026, 0.016, door_len), T_TRIM, bevel=0.004, segs=1)
        # Forward footwell kick-panel & cowl corner seal gusset (seals front door gap 100%!)
        pb_cabin.add_box((sg * (cw - 0.012), yf + door_h * 0.48, z_fw - 0.045), (0.092, door_h + 0.04, 0.22), T_TRIM, bevel=0.008, segs=1)
        # Inner door sill rocker + brushed aluminum kick scuff plate!
        pb_cabin.add_box((sg * (cw - 0.024), yf + 0.036, door_zc - 0.04), (0.068, 0.068, door_len * 0.86), T_TRIM, bevel=0.012, segs=2)
        pb_metal.add_box((sg * (cw - 0.026), yf + 0.072, z_seat + 0.16), (0.042, 0.006, 0.44), T_ALU, bevel=0.002, segs=1)

        # Sculpted middle door card inset pad + horizontal accent molding
        pb_cabin.add_box((sg * (cw - 0.016), yf + door_h * 0.54, z_seat + 0.26), (0.020, door_h * 0.42, door_len * 0.68), T_ALCANTARA if door_tile != T_ALCANTARA else T_LEATHER, bevel=0.008, segs=2)
        pb_metal.add_box((sg * (cw - 0.024), y_dt - 0.055, z_seat + 0.28), (0.012, 0.012, door_len * 0.62), spec["accent_tile"], bevel=0.003, segs=1)

        # Sculpted ergonomic armrest + integrated grab pull handle
        arm_y = yf + door_h * 0.50
        arm_z = z_seat + 0.24
        pb_cabin.add_box((sg * (cw - 0.036), arm_y, arm_z), (0.046, 0.046, 0.38), T_LEATHER, bevel=0.014, segs=2)
        pb_cabin.add_box((sg * (cw - 0.028), arm_y - 0.085, arm_z + 0.04), (0.032, 0.095, 0.34), T_TRIM, bevel=0.008, segs=2)

        # Recessed aluminum interior door opener latch & surround cup
        latch_y = y_dt - 0.098
        latch_z = z_seat + 0.37
        pb_cabin.add_box((sg * (cw - 0.020), latch_y, latch_z), (0.018, 0.048, 0.092), T_TRIM, bevel=0.005, segs=1)
        pb_metal.add_box((sg * (cw - 0.028), latch_y, latch_z - 0.005), (0.014, 0.016, 0.068), T_ALU, bevel=0.003, segs=2)

        # Lower front 32-segment circular door speaker woofer grille!
        sp_y = yf + 0.165
        sp_z = z_fw - 0.24
        sp_rot = (0.0, sg * math.pi * 0.5, 0.0)
        pb_metal.add_ring_bezel((sg * (cw - 0.022), sp_y, sp_z), 0.062, 0.052, 0.012, T_ALU if arch != "ford_gt40" else T_TRIM, rot_euler=sp_rot, segs=32)
        pb_cabin.add_tube((sg * (cw - 0.016), sp_y, sp_z), (sg * (cw - 0.026), sp_y, sp_z), 0.052, T_FLOOR, segs=24)

        # GT/RS red woven motorsport door pull strap on Porsche/Ferrari/GT40
        if arch in ("porsche_993", "porsche_996gt", "ferrari_360", "ford_gt40"):
            pb_harness.add_box((sg * (cw - 0.036), arm_y - 0.045, arm_z + 0.14), (0.010, 0.105, 0.026), T_HARNESS, bevel=0.002, segs=1, sub=UV_RED_FABRIC)


def build_roof_pillars_and_cage(pb_cabin, pb_cage, pb_metal, spec):
    """Curved roof headliner, sun visors, exact-measured A-/B-pillars, rear bulkhead & FIA cage."""
    cw = spec["cw"]
    yf = spec["y_floor"]
    y_dt = spec["y_door_top"]
    yr = spec["y_roof"]
    z_rear = spec["z_rear"]
    z_hdr, y_hdr, x_hdr = spec["ws_top"]
    z_mid, y_mid, x_mid = spec["ws_mid"]
    z_bot, y_bot, x_bot = spec["ws_bot"]

    if spec.get("archetype") == "ford_gt40":
        # Bespoke ultra-low Ford GT40 wraparound roof, curved windshield arch & TIGHTLY tucked slim FIA cage
        # 1. Curved-front Alcantara ceiling headliner widened to seal flush into wraparound A-pillars!
        segs_x, segs_z = 16, 8
        thick = 0.008
        z_back = z_rear + 0.02
        hw_rear, hw_front = 0.630, 0.642
        grid_in, grid_out = [], []
        for iz in range(segs_z + 1):
            tz = iz / float(segs_z)
            hw = hw_rear + (hw_front - hw_rear) * tz
            y_edge = 0.935 + (0.958 - 0.935) * tz
            row_in, row_out = [], []
            for ix in range(segs_x + 1):
                tx = (ix / float(segs_x)) * 2.0 - 1.0
                z_front_tx = 0.256 - 0.205 * (tx * tx)
                z = z_back + (z_front_tx - z_back) * tz
                x = tx * hw
                arch = (0.032 * (1.0 - 0.68 * tz) + 0.022 * math.sin(tz * math.pi)) * (1.0 - tx * tx)
                y_in = y_edge + arch
                row_in.append(pb_cabin.bm.verts.new(Vector((x, y_in, z))))
                row_out.append(pb_cabin.bm.verts.new(Vector((x, y_in + thick, z))))
            grid_in.append(row_in)
            grid_out.append(row_out)
        hl_faces = []
        for iz in range(segs_z):
            for ix in range(segs_x):
                hl_faces.append(pb_cabin.bm.faces.new((grid_in[iz][ix], grid_in[iz][ix + 1], grid_in[iz + 1][ix + 1], grid_in[iz + 1][ix])))
                hl_faces.append(pb_cabin.bm.faces.new((grid_out[iz][ix], grid_out[iz + 1][ix], grid_out[iz + 1][ix + 1], grid_out[iz][ix + 1])))
        for ix in range(segs_x):
            hl_faces.append(pb_cabin.bm.faces.new((grid_in[0][ix], grid_out[0][ix], grid_out[0][ix + 1], grid_in[0][ix + 1])))
            hl_faces.append(pb_cabin.bm.faces.new((grid_in[-1][ix + 1], grid_out[-1][ix + 1], grid_out[-1][ix], grid_in[-1][ix])))
        for iz in range(segs_z):
            hl_faces.append(pb_cabin.bm.faces.new((grid_in[iz + 1][0], grid_out[iz + 1][0], grid_out[iz][0], grid_in[iz][0])))
            hl_faces.append(pb_cabin.bm.faces.new((grid_in[iz][-1], grid_out[iz][-1], grid_out[iz + 1][-1], grid_in[iz + 1][-1])))
        pb_cabin.bm.normal_update()
        _uv_tile(pb_cabin.bm, pb_cabin.uv_layer, T_ALCANTARA, u_scale=1.8, v_scale=1.8, face_filter=hl_faces)

        # 2. Slim Alcantara A-pillars & cant rails tucked flush along measured exterior wraparound GT40 A-pillar!
        ap_pts = spec["a_pillar"]
        for sg in (-1.0, 1.0):
            ap_chain = [(sg * p[0], p[1], p[2]) for p in ap_pts]
            p_b1 = (sg * 0.628, 0.955, -0.185)
            p_b2 = (sg * 0.620, 0.935, -0.385)
            p_b0 = (sg * (cw - 0.014), y_dt - 0.010, z_rear + 0.04)
            pb_cabin.add_curved_tube(ap_chain + [p_b1, p_b2], 0.018, T_ALCANTARA, segs=28)
            pb_cabin.add_tube(p_b0, p_b2, 0.026, T_ALCANTARA, segs=24)
            pb_cabin.add_box((sg * (cw - 0.008), 0.5 * (yf + y_dt), z_rear + 0.05), (0.048, y_dt - yf + 0.02, 0.11), T_TRIM, bevel=0.010, segs=2)

        # 3. Sealed Rear Cabin Bulkhead + Upper Firewall Garnish
        bh_h = (yr - yf) * 0.90
        pb_cabin.add_box((0.0, yf + bh_h * 0.50, z_rear), (cw * 1.98, bh_h, 0.045), T_FLOOR, bevel=0.010, segs=1, u_scale=2.2, v_scale=2.2)
        pb_cabin.add_box((0.0, yr - 0.15, z_rear + 0.025), (spec["roof_hw"] * 1.75, 0.18, 0.028), T_ALCANTARA, bevel=0.008, segs=2)

        # 4. Ultra-slim, high-tucked FIA Full Roll Cage (r=0.0140 m, tucked tightly into roof header & A-pillars — ZERO drooping bar!)
        rc_r = 0.0140
        c_w_top = 0.605
        c_w_bot = cw - 0.055
        c_y_top = 0.938
        c_z_rear = z_rear + 0.115
        for sg in (-1.0, 1.0):
            p_rb = (sg * c_w_bot, yf + 0.03, c_z_rear)
            p_rt = (sg * c_w_top, c_y_top, c_z_rear + 0.02)
            pb_cage.add_tube(p_rb, p_rt, rc_r, T_CAGE, segs=28)
            pb_metal.add_box((sg * c_w_bot, yf + 0.024, c_z_rear), (0.085, 0.012, 0.085), T_CAGE, bevel=0.003, segs=1)
            for bx in (-0.026, 0.026):
                for bz in (-0.026, 0.026):
                    pb_metal.add_tube((sg * c_w_bot + bx, yf + 0.028, c_z_rear + bz), (sg * c_w_bot + bx, yf + 0.038, c_z_rear + bz), 0.0045, T_ALU, segs=24)
        # Main hoop top bar, harness bar & diagonal X-brace
        pb_cage.add_tube((-c_w_top, c_y_top, c_z_rear + 0.02), (c_w_top, c_y_top, c_z_rear + 0.02), rc_r, T_CAGE, segs=28)
        hb_y = yf + (yr - yf) * 0.56
        pb_cage.add_tube((-c_w_bot + 0.01, hb_y, c_z_rear + 0.01), (c_w_bot - 0.01, hb_y, c_z_rear + 0.01), 0.0155, T_CAGE, segs=24)
        pb_cage.add_tube((-c_w_top * 0.90, c_y_top - 0.02, c_z_rear + 0.02), (c_w_bot - 0.03, yf + 0.12, c_z_rear), 0.0145, T_CAGE, segs=24)
        pb_cage.add_tube((c_w_top * 0.90, c_y_top - 0.02, c_z_rear + 0.02), (-c_w_bot + 0.03, yf + 0.12, c_z_rear), 0.0145, T_CAGE, segs=24)

        # Front cant rails & A-pillar legs tucked tightly DIRECTLY behind wraparound GT40 A-pillar!
        for sg in (-1.0, 1.0):
            leg_pts = [
                (sg * c_w_top, c_y_top, c_z_rear + 0.02),
                (sg * 0.620, 0.954, -0.180),
                (sg * 0.630, 0.946, +0.032),
                (sg * 0.700, 0.842, +0.218),
                (sg * 0.772, 0.766, +0.322),
                (sg * 0.812, 0.692, +0.422),
                (sg * 0.742, 0.640, +0.448),
                (sg * 0.728, yf + 0.04, +0.460),
            ]
            pb_cage.add_curved_tube(leg_pts, rc_r, T_CAGE, segs=28)
            pb_cage.add_tube((sg * c_w_bot, yf + 0.10, c_z_rear + 0.02), (sg * c_w_bot, y_dt - 0.18, 0.445), 0.0145, T_CAGE, segs=24)

        # Single smooth 17-point mandrel-bent FIA header arch tucked HIGH & flush into curved roof header!
        hdr_pts = []
        for k in range(17):
            t = 1.0 - 2.0 * (k / 16.0)
            hx = 0.630 * t
            hy = 0.974 - 0.022 * (t * t)
            hz = 0.246 - 0.212 * (t * t)
            hdr_pts.append((hx, hy, hz))
        pb_cage.add_curved_tube(hdr_pts, rc_r, T_CAGE, segs=28, cap_ends=False)
        return

    # 1. Curved interior roof headliner (Alcantara) widened to seal overhead & A-pillar corners cleanly
    pb_cabin.add_curved_headliner(
        z_rear + 0.02, z_hdr + 0.020, yr - 0.008, y_hdr - 0.004,
        spec["roof_hw"] * 1.04, x_hdr * 1.04, T_ALCANTARA, arch_rise=0.020, segs_x=16, segs_z=8,
    )
    # Beveled windshield header bolster bridging left & right A-pillars cleanly
    pb_cabin.add_box((0.0, y_hdr - 0.004, z_hdr + 0.014), (x_hdr * 2.08, 0.032, 0.068), T_ALCANTARA, rot_euler=(math.radians(26.0), 0.0, 0.0), bevel=0.009, segs=2)

    # Slim folded Alcantara sun visors raised +3.5 cm snugly against roof headliner (cleanly ABOVE center mirror stalk!)
    for sg in (-1.0, 1.0):
        vx = sg * (x_hdr * 0.56)
        pb_cabin.add_box((vx, y_hdr + 0.014, z_hdr - 0.032), (x_hdr * 0.62, 0.009, 0.060), T_ALCANTARA, rot_euler=(math.radians(8.0), 0.0, 0.0), bevel=0.003, segs=2)
        pb_metal.add_tube((sg * (x_hdr * 0.86), y_hdr + 0.018, z_hdr - 0.024), (sg * (x_hdr * 0.86), y_hdr + 0.008, z_hdr - 0.032), 0.0045, T_TRIM, segs=24)

    # 2. Exact exterior-hugging 24-segment curved A-pillars, roof cant rails & B-pillars (ZERO double A-pillars / sky gaps!)
    ap_pts = spec.get("a_pillar")
    for sg in (-1.0, 1.0):
        if ap_pts:
            ap_chain = [(sg * p[0], p[1], p[2]) for p in ap_pts]
            p_b2 = (sg * (spec["roof_hw"] - 0.008), yr - 0.010, z_rear + 0.08)
            pb_cabin.add_curved_tube(ap_chain + [p_b2], 0.024, T_ALCANTARA, segs=24)
        else:
            p_a0 = (sg * (x_bot - 0.020), y_dt - 0.010, z_bot - 0.045)
            p_a1 = (sg * (x_mid - 0.018), y_mid - 0.008, z_mid - 0.015)
            p_a2 = (sg * (x_hdr - 0.015), y_hdr - 0.012, z_hdr + 0.005)
            p_b2 = (sg * (spec["roof_hw"] - 0.015), yr - 0.014, z_rear + 0.08)
            pb_cabin.add_curved_tube([p_a0, p_a1, p_a2, p_b2], 0.024, T_ALCANTARA, segs=24)
        p_b0 = (sg * (cw - 0.012), y_dt - 0.010, z_rear + 0.04)
        pb_cabin.add_tube(p_b0, p_b2, 0.030, T_ALCANTARA, segs=24)
        # B-pillar lower trim garnish down to floor
        pb_cabin.add_box((sg * (cw - 0.008), 0.5 * (yf + y_dt), z_rear + 0.05), (0.048, y_dt - yf + 0.02, 0.11), T_TRIM, bevel=0.010, segs=2)

    # 3. Sealed Rear Cabin Bulkhead + Quilted Leather/Carpet Rear Firewall
    bh_h = (yr - yf) * 0.90
    pb_cabin.add_box((0.0, yf + bh_h * 0.50, z_rear), (cw * 1.98, bh_h, 0.045), T_FLOOR, bevel=0.010, segs=1, u_scale=2.2, v_scale=2.2)
    # Upper rear bulkhead garnish / firewall window frame
    pb_cabin.add_box((0.0, yr - 0.15, z_rear + 0.025), (spec["roof_hw"] * 1.75, 0.18, 0.028), T_ALCANTARA, bevel=0.008, segs=2)

    # 4. FIA Tubular Steel Roll Cage / Half-Cage / Harness Bar (>=24 segs!)
    cage_mode = spec.get("cage", "rear_bar")
    rc_r = 0.0155
    c_w_top = spec["roof_hw"] - 0.024
    c_w_bot = cw - 0.052
    c_y_top = yr - 0.036
    c_z_rear = z_rear + 0.115

    if cage_mode in ("full", "half"):
        # Main rear hoop + diagonal X-brace + harness crossbar + bolted floor footplates
        for sg in (-1.0, 1.0):
            p_rb = (sg * c_w_bot, yf + 0.03, c_z_rear)
            p_rt = (sg * c_w_top, c_y_top, c_z_rear + 0.02)
            pb_cage.add_tube(p_rb, p_rt, rc_r, T_CAGE, segs=24)
            pb_metal.add_box((sg * c_w_bot, yf + 0.024, c_z_rear), (0.085, 0.012, 0.085), T_CAGE, bevel=0.003, segs=1)
            for bx in (-0.026, 0.026):
                for bz in (-0.026, 0.026):
                    pb_metal.add_tube((sg * c_w_bot + bx, yf + 0.028, c_z_rear + bz), (sg * c_w_bot + bx, yf + 0.038, c_z_rear + bz), 0.0045, T_ALU, segs=24)
        # Main hoop top bar, harness bar & diagonal X-brace
        pb_cage.add_tube((-c_w_top, c_y_top, c_z_rear + 0.02), (c_w_top, c_y_top, c_z_rear + 0.02), rc_r, T_CAGE, segs=24)
        hb_y = yf + (yr - yf) * 0.56
        pb_cage.add_tube((-c_w_bot + 0.01, hb_y, c_z_rear + 0.01), (c_w_bot - 0.01, hb_y, c_z_rear + 0.01), 0.0155, T_CAGE, segs=24)
        pb_cage.add_tube((-c_w_top * 0.90, c_y_top - 0.02, c_z_rear + 0.02), (c_w_bot - 0.03, yf + 0.12, c_z_rear), 0.0145, T_CAGE, segs=24)
        pb_cage.add_tube((c_w_top * 0.90, c_y_top - 0.02, c_z_rear + 0.02), (-c_w_bot + 0.03, yf + 0.12, c_z_rear), 0.0145, T_CAGE, segs=24)

    if cage_mode == "full":
        # Front A-pillar legs tucked DIRECTLY FLUSH behind measured exterior A-pillar (ZERO double-pillar / sky gap!)
        for sg in (-1.0, 1.0):
            p_rt = (sg * c_w_top, c_y_top, c_z_rear + 0.02)
            if ap_pts:
                cage_ap = [(sg * (p[0] - 0.012), p[1] - 0.006, p[2] - 0.018) for p in reversed(ap_pts)]
                p_fb = (sg * c_w_bot, spec["dash_top"] - 0.06, spec["z_gauge"] + 0.02)
                pb_cage.add_curved_tube([p_rt] + cage_ap + [p_fb], rc_r, T_CAGE, segs=24)
                pb_cabin.add_curved_tube([p_rt] + cage_ap[:3], rc_r + 0.0040, T_TRIM, segs=24, cap_ends=True)
            else:
                p_ft = (sg * (x_hdr - 0.018), y_hdr - 0.012, z_hdr - 0.018)
                p_fm = (sg * (x_mid - 0.018), y_mid - 0.012, z_mid - 0.022)
                p_fb = (sg * c_w_bot, spec["dash_top"] - 0.055, spec["z_gauge"] - 0.02)
                pb_cage.add_curved_tube([p_rt, p_ft, p_fm, p_fb], rc_r, T_CAGE, segs=24)
                pb_cabin.add_curved_tube([p_rt, p_ft, p_fm], rc_r + 0.0040, T_TRIM, segs=24, cap_ends=True)
            # Low angled door sill intrusion bar
            pb_cage.add_tube((sg * c_w_bot, yf + 0.10, c_z_rear + 0.02), (sg * c_w_bot, y_dt - 0.18, spec["z_gauge"] - 0.04), 0.0145, T_CAGE, segs=24)
        # Front padded header tie-bar tucked HIGH into windshield header!
        hx_top = (ap_pts[-1][0] - 0.012) if ap_pts else (x_hdr - 0.018)
        hy_top = (ap_pts[-1][1] - 0.004) if ap_pts else (y_hdr - 0.010)
        hz_top = (ap_pts[-1][2] - 0.018) if ap_pts else (z_hdr - 0.018)
        pb_cabin.add_tube((-hx_top, hy_top, hz_top), (hx_top, hy_top, hz_top), 0.0165, T_TRIM, segs=24)
    elif cage_mode == "rear_bar":
        # Sleek brushed-steel/titanium motorsport rear harness strut bar + end clevises
        hb_y = yf + (yr - yf) * 0.56
        pb_cage.add_tube((-c_w_bot + 0.01, hb_y, c_z_rear), (c_w_bot - 0.01, hb_y, c_z_rear), 0.017, T_CAGE, segs=24)
        for sg in (-1.0, 1.0):
            pb_cage.add_tube((sg * (c_w_bot - 0.02), yf + 0.08, c_z_rear), (sg * (c_w_bot - 0.02), hb_y, c_z_rear), 0.014, T_CAGE, segs=24)
            pb_metal.add_ring_bezel((sg * (c_w_bot - 0.06), hb_y, c_z_rear), 0.024, 0.017, 0.016, T_ALU, rot_euler=(0.0, math.pi * 0.5, 0.0), segs=24)


def build_fire_extinguisher(pb_cabin, pb_metal, px, yf, z_pos):
    """Detailed red motorsport FIA fire extinguisher bottle strapped in passenger footwell."""
    y_c = yf + 0.072
    p0 = (px - 0.115, y_c, z_pos)
    p1 = (px + 0.115, y_c, z_pos)
    pb_cabin.add_tube(p0, p1, 0.042, T_EXTING, segs=24, sub=UV_EXTING_RED)
    # Center label wrap band
    pb_cabin.add_tube((px - 0.068, y_c, z_pos), (px + 0.068, y_c, z_pos), 0.0432, T_EXTING, segs=24, sub=UV_EXTING_LBL)
    # Rounded bottle shoulder & chrome valve assembly
    pb_cabin.add_sphere(p0, 0.0415, T_EXTING, segs=24, rings=12, scale=(0.65, 1.0, 1.0), sub=UV_EXTING_RED)
    pb_metal.add_tube((px + 0.115, y_c, z_pos), (px + 0.155, y_c, z_pos), 0.014, T_ALU, segs=24)
    pb_metal.add_tube((px + 0.135, y_c, z_pos), (px + 0.145, y_c + 0.036, z_pos), 0.008, T_ALU, segs=24)
    # Dual steel mounting cradle straps
    for dx_s in (-0.075, 0.075):
        pb_metal.add_tube((px + dx_s - 0.007, y_c, z_pos), (px + dx_s + 0.007, y_c, z_pos), 0.045, T_ALU, segs=24)
        pb_metal.add_box((px + dx_s, yf + 0.022, z_pos), (0.018, 0.020, 0.095), T_TRIM, bevel=0.002, segs=1)


def build_mirrors(pb_cabin, spec):
    """Builds 32-seg center mirror housing + stalk + side mirror gaskets/housings + 3x 24-seg superellipse discs."""
    mx, my, mz, mrx, mry, myaw, stalk_y_top, stalk_z_top = spec["mir_m"]
    m_d = 0.022
    # 1. Center mirror sculpted 3D beveled housing + ball joint + stalk anchored into roof header!
    pb_cabin.add_sculpted_mirror_housing((mx, my, mz), mrx * 2.04, mry * 2.04, m_d, myaw, T_TRIM, T_TRIM, p_exp=3.4, segs=28)
    pb_cabin.add_sphere((mx, my + 0.006, mz + m_d * 0.55), 0.009, T_TRIM, segs=24, rings=12)
    pb_cabin.add_curved_tube([
        (mx, my + 0.008, mz + m_d * 0.60),
        (mx, 0.5 * (my + stalk_y_top) + 0.005, 0.5 * (mz + stalk_z_top) + 0.018),
        (mx, stalk_y_top, stalk_z_top),
    ], 0.0062, T_TRIM, segs=24)
    # Beveled header mounting puck
    pb_cabin.add_box((mx, stalk_y_top + 0.004, stalk_z_top), (0.036, 0.014, 0.042), T_TRIM, bevel=0.004, segs=2)

    ang_m = math.radians(myaw)
    m_off_z = -m_d * 0.5 + 0.0030
    disc_m = build_superellipse_mirror_disc(
        mx + m_off_z * math.sin(ang_m), my, mz + m_off_z * math.cos(ang_m),
        mrx, mry, myaw, "M", p_exp=3.4, segs=24,
    )

    # 2. Left & Right wing mirrors
    mlr = spec["mir_lr"]
    sx, sy, sz = mlr["x"], mlr["y"], mlr["z"]
    srx, sry, syaw, sp_exp = mlr["rx"], mlr["ry"], mlr["yaw"], mlr["p_exp"]
    cw = spec["cw"]
    y_dt = spec["y_door_top"]

    discs_lr = {}
    for slot, sg in (("L", 1.0), ("R", -1.0)):
        if mlr.get("native", True):
            # Seat flush inside measured native exterior wing mirror housing (skip extra cup when native shell fully frames glass!)
            if not mlr.get("no_cup", False):
                cup_d = mlr.get("cup_depth", 0.015)
                pb_cabin.add_mirror_gasket_cup((sg * sx, sy, sz), srx, sry, sg * syaw, depth=cup_d, rim_t=0.006, p_exp=sp_exp, tile=T_TRIM, segs=24)
            ang_s = math.radians(sg * syaw)
            off_z = -0.0022
            discs_lr[slot] = build_superellipse_mirror_disc(
                sg * sx + off_z * math.sin(ang_s), sy, sz + off_z * math.cos(ang_s),
                srx, sry, sg * syaw, slot, p_exp=sp_exp, segs=24,
            )
        else:
            # Build clean opaque sculpted aerodynamic wing mirror housing + slim door-skin stalk outside window glass (zero ghosting!)
            sm_d = 0.056
            pb_cabin.add_curved_tube([
                (sg * (cw + 0.045), y_dt + 0.006, sz + 0.024),
                (sg * (cw + 0.095), sy - 0.016, sz + 0.018),
                (sg * (sx - srx * 0.65), sy - 0.006, sz + 0.012),
            ], 0.012, T_TRIM, segs=24)
            pb_cabin.add_sculpted_mirror_housing(
                (sg * sx, sy, sz), srx * 2.04, sry * 2.04, sm_d, sg * syaw,
                T_TRIM, T_TRIM, p_exp=sp_exp, segs=28,
            )
            ang_s = math.radians(sg * syaw)
            off_z = -sm_d * 0.5 + 0.0032
            discs_lr[slot] = build_superellipse_mirror_disc(
                sg * sx + off_z * math.sin(ang_s), sy, sz + off_z * math.cos(ang_s),
                srx, sry, sg * syaw, slot, p_exp=sp_exp, segs=24,
            )

    sp_meta = {
        "L": {"pos": [round(+sx + 0.03, 3), round(sy, 3), round(sz - 0.02, 3)], "yaw": round(+14.0, 1)},
        "R": {"pos": [round(-sx - 0.03, 3), round(sy, 3), round(sz - 0.02, 3)], "yaw": round(-14.0, 1)},
        "M": {"pos": [0.0, round(max(0.96, spec["y_roof"] - 0.03), 3), -2.08], "yaw": 0.0},
    }
    return discs_lr["L"], discs_lr["R"], disc_m, sp_meta


def build_steering_column(pb_controls, pb_metal, pivot, tilt_deg):
    """Stationary steering column shroud + twin 24-seg indicator/wiper stalks + ignition barrel."""
    t_rad = math.radians(tilt_deg)
    # Direction forward (+Z) & down (-Y) along steering shaft axis
    col_dir = Vector((0.0, -math.sin(t_rad), math.cos(t_rad)))
    piv = Vector(pivot)
    # Start cleanly past rotating wheel hub/paddles (dist = 0.095 m) into lower dash!
    p0 = piv + col_dir * 0.095
    p1 = piv + col_dir * 0.255
    pb_controls.add_tube(p0, p1, 0.037, T_TRIM, segs=24, r1=0.048)
    # Upper clamshell nacelle cap
    pb_controls.add_box(p0 + col_dir * 0.045 + Vector((0.0, 0.015, 0.0)), (0.082, 0.046, 0.095), T_TRIM, rot_euler=(t_rad, 0.0, 0.0), bevel=0.012, segs=2)
    # Twin sculpted indicator & wiper column stalks with rotary end-caps
    p_st = piv + col_dir * 0.118
    for sg in (-1.0, 1.0):
        s0 = p_st + Vector((sg * 0.032, 0.008, 0.0))
        s1 = p_st + Vector((sg * 0.106, 0.024, -0.008))
        pb_controls.add_tube(s0, s1, 0.0054, T_TRIM, segs=24, r1=0.0076)
        pb_controls.add_sphere(s1, 0.0078, T_TRIM, segs=24, rings=10)
        pb_metal.add_ring_bezel(s0.lerp(s1, 0.72), 0.0074, 0.0062, 0.006, T_ALU, rot_euler=(0.0, sg * math.pi * 0.5, 0.0), segs=24)


def build_dashboard_and_console(pb_dash, pb_console, pb_live, pb_controls, pb_metal, spec, pivot, tilt_deg):
    """Builds bespoke marque-authentic dashboard, hollow U-shaped binnacle, 3D-bezeled LiveDash & center console."""
    arch = spec["archetype"]
    rhd = spec["rhd"]
    sgn_d = -1.0 if rhd else 1.0  # +1 for LHD (+X), -1 for RHD (-X)
    dx = pivot[0]
    sw_y = pivot[1]
    sw_z = pivot[2]
    cw = spec["cw"]
    yf = spec["y_floor"]
    z_cowl = spec["z_cowl_fwd"]
    z_fw = spec["z_fw"]
    z_seat = spec["z_seat"]
    dash_top = spec["dash_top"]
    z_gauge = spec["z_gauge"]
    bin_cy = spec["bin_cy"]
    dash_tile = spec["dash_tile"]
    upper_tile = spec["upper_tile"]
    con_tile = spec["console_tile"]
    acc_tile = spec["accent_tile"]

    # ------------------------------------------------------------------
    # 1. HOLLOW U-SHAPED INSTRUMENT BINNACLE + 3D-BEZELED LIVE GAUGES
    # ------------------------------------------------------------------
    if arch in ("porsche_993", "porsche_996gt"):
        bin_in_w, bin_in_h = 0.258, 0.106
        arch_style = "dome"
        bin_depth = 0.068
        bin_cz = z_gauge - 0.014
        visor_overhang = 0.012
        z_dial = z_gauge - 0.008
    elif arch == "ferrari_360":
        bin_in_w, bin_in_h = 0.270, 0.096
        arch_style = "dome"
        bin_depth = 0.100
        bin_cz = z_gauge - 0.030
        visor_overhang = 0.028
        z_dial = z_gauge + 0.007
    elif arch == "ford_gt40":
        bin_in_w, bin_in_h = 0.300, 0.098
        arch_style = "wide"
        bin_depth = 0.100
        bin_cz = z_gauge - 0.030
        visor_overhang = 0.028
        z_dial = z_gauge + 0.007
    elif arch == "honda_nsxr":
        bin_in_w, bin_in_h = 0.290, 0.096
        arch_style = "wide"
        bin_depth = 0.100
        bin_cz = z_gauge - 0.030
        visor_overhang = 0.028
        z_dial = z_gauge + 0.007
    else:  # lotus_esprit (RHD)
        bin_in_w, bin_in_h = 0.285, 0.098
        arch_style = "wide"
        bin_depth = 0.100
        bin_cz = z_gauge - 0.030
        visor_overhang = 0.028
        z_dial = z_gauge + 0.007

    wall = 0.015
    pb_dash.add_hollow_binnacle(
        (dx, bin_cy, bin_cz), bin_in_w, bin_in_h, bin_depth, wall=wall,
        tile=upper_tile, back_tile=T_TRIM, segs=32, visor_overhang=visor_overhang, arch_style=arch_style,
    )
    # Subtle contrast stitched eyebrow bead along outer lip of binnacle
    pb_dash.add_box((dx, bin_cy + bin_in_h * 0.5 + wall + 0.002, bin_cz - bin_depth * 0.5 - visor_overhang * 0.65), (bin_in_w * 0.65, 0.006, 0.008), T_LEATHER, bevel=0.002, segs=1)

    # Recessed 3D-bezeled LiveDash gauges (ALL inside INT_LiveDash -> live animated needles & gear/kmh!)
    dial_rot = (math.radians(8.5), 0.0, 0.0)
    bezel_t = T_ALU if arch in ("porsche_993", "porsche_996gt", "ferrari_360", "ford_gt40") else T_TRIM

    def _add_live_gauge(gx, gy, gr, uv_box, b_tile=bezel_t, z_off=0.0):
        # 32-seg chamfered cylindrical housing bezel + 32-seg live emissive dial face (100% unobstructed!)
        pb_metal.add_ring_bezel((gx, gy, z_dial + z_off - 0.003), gr + 0.0044, gr - 0.0006, 0.012, b_tile, rot_euler=dial_rot, segs=32)
        pb_live.add_disc((gx, gy, z_dial + z_off - 0.0012), gr, T_CLASSIC_GAUGE, sub=uv_box, rot_euler=dial_rot, segs=32)

    if arch in ("porsche_993", "porsche_996gt"):
        # Authentic tightly-nested Porsche 5-Dial VDO Binnacle: ALL 5 dials 100% unobstructed top-to-bottom!
        _add_live_gauge(dx, bin_cy - 0.005, 0.032, UV_CL_TACH, b_tile=T_ALU, z_off=-0.002)
        _add_live_gauge(dx - 0.051, bin_cy - 0.007, 0.0255, UV_CL_SPEEDO, b_tile=T_ALU)
        _add_live_gauge(dx + 0.051, bin_cy - 0.007, 0.0245, UV_CL_OIL, b_tile=T_ALU)
        _add_live_gauge(dx + 0.094, bin_cy - 0.011, 0.0185, UV_CL_WATER, b_tile=T_ALU)
        _add_live_gauge(dx - 0.094, bin_cy - 0.011, 0.0185, UV_CL_FUEL, b_tile=T_ALU)
    elif arch == "ferrari_360":
        # Ferrari 360 Modena/Challenge: Iconic giant Tach + Speedo + 3 recessed lower/flanking Veglia dials!
        _add_live_gauge(dx + 0.044, bin_cy + 0.004, 0.036, UV_CL_TACH, b_tile=T_ALU, z_off=-0.001)
        _add_live_gauge(dx - 0.044, bin_cy + 0.004, 0.036, UV_CL_SPEEDO, b_tile=T_ALU, z_off=-0.001)
        _add_live_gauge(dx + 0.104, bin_cy - 0.002, 0.019, UV_CL_OIL, b_tile=T_ALU)
        _add_live_gauge(dx - 0.104, bin_cy - 0.002, 0.019, UV_CL_WATER, b_tile=T_ALU)
        _add_live_gauge(dx, bin_cy - 0.028, 0.0155, UV_CL_FUEL, b_tile=T_ALU)
    elif arch == "ford_gt40":
        # Ford GT40 Race Cluster: Central large Tach, right Speedo, flanking Oil/Water/Fuel Smiths dials + shift LED strip!
        _add_live_gauge(dx + 0.022, bin_cy + 0.002, 0.036, UV_CL_TACH, b_tile=T_ALU, z_off=-0.001)
        _add_live_gauge(dx - 0.056, bin_cy + 0.002, 0.031, UV_CL_SPEEDO, b_tile=T_ALU)
        _add_live_gauge(dx + 0.088, bin_cy + 0.004, 0.020, UV_CL_OIL, b_tile=T_ALU)
        _add_live_gauge(dx + 0.124, bin_cy - 0.016, 0.017, UV_CL_WATER, b_tile=T_ALU)
        _add_live_gauge(dx - 0.114, bin_cy - 0.002, 0.020, UV_CL_FUEL, b_tile=T_ALU)
    elif arch == "honda_nsxr":
        # Honda NSX-R: Symmetrical twin big Tach & Speedo flanked by Water, Oil & Fuel pods!
        _add_live_gauge(dx + 0.046, bin_cy + 0.004, 0.035, UV_CL_TACH, b_tile=T_TRIM, z_off=-0.001)
        _add_live_gauge(dx - 0.046, bin_cy + 0.004, 0.035, UV_CL_SPEEDO, b_tile=T_TRIM, z_off=-0.001)
        _add_live_gauge(dx + 0.108, bin_cy - 0.001, 0.020, UV_CL_OIL, b_tile=T_TRIM)
        _add_live_gauge(dx - 0.108, bin_cy - 0.001, 0.020, UV_CL_WATER, b_tile=T_TRIM)
        _add_live_gauge(dx, bin_cy - 0.028, 0.016, UV_CL_FUEL, b_tile=T_TRIM)
    else:  # lotus_esprit (RHD, dx < 0)
        # Lotus Esprit Sport 300: Large Tach & Speedo + 3 crisp auxiliary dials angled inside RHD wrap-around binnacle!
        _add_live_gauge(dx - 0.044, bin_cy + 0.004, 0.035, UV_CL_TACH, b_tile=T_ALU, z_off=-0.001)
        _add_live_gauge(dx + 0.044, bin_cy + 0.004, 0.035, UV_CL_SPEEDO, b_tile=T_ALU, z_off=-0.001)
        _add_live_gauge(dx - 0.105, bin_cy - 0.002, 0.0195, UV_CL_OIL, b_tile=T_ALU)
        _add_live_gauge(dx + 0.105, bin_cy - 0.002, 0.0195, UV_CL_WATER, b_tile=T_ALU)
        _add_live_gauge(dx, bin_cy - 0.028, 0.0155, UV_CL_FUEL, b_tile=T_ALU)

    # ------------------------------------------------------------------
    # 2. SCULPTED FULL-WIDTH DASHBOARD, SPLIT UPPER CRASH PAD & COWL DECK
    # ------------------------------------------------------------------
    dash_w = cw * 2.02
    z_dash_front = z_gauge - 0.036
    dash_d = max(0.22, z_cowl - z_dash_front)
    dash_zc = z_dash_front + dash_d * 0.5

    # Continuous forward cowl deck strictly behind binnacle backplate sealing up to windshield base!
    cowl_z0 = bin_cz + bin_depth * 0.5 + 0.004
    cowl_d = max(0.08, z_cowl - cowl_z0)
    pb_dash.add_box((0.0, dash_top - 0.012, cowl_z0 + cowl_d * 0.5), (dash_w, 0.046, cowl_d + 0.02), upper_tile, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)

    # Windshield base defroster vent slot strip across forward cowl
    for vx in (-0.36, -0.14, 0.14, 0.36):
        pb_dash.add_box((vx, dash_top + 0.010, z_cowl - 0.065), (0.16, 0.008, 0.032), T_TRIM, bevel=0.002, segs=1)

    # Split upper anti-glare crash pad wings strictly LEFT & RIGHT of hollow binnacle (ZERO intrusion across dials!)
    bin_x_hi = dx + bin_in_w * 0.5 + wall + 0.002  # +X side of binnacle
    bin_x_lo = dx - bin_in_w * 0.5 - wall - 0.002  # -X side of binnacle
    w_pos = max(0.05, cw * 1.01 - bin_x_hi)
    w_neg = max(0.05, bin_x_lo - (-cw * 1.01))
    pb_dash.add_box((bin_x_hi + w_pos * 0.5, dash_top - 0.012, dash_zc), (w_pos, 0.042, dash_d), upper_tile, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)
    pb_dash.add_box((-cw * 1.01 + w_neg * 0.5, dash_top - 0.012, dash_zc), (w_neg, 0.042, dash_d), upper_tile, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)

    # Main sculpted fascia body strictly BELOW binnacle floor (`y_top <= bin_cy - bin_in_h*0.5 - 0.004`)
    fascia_y_top = bin_cy - bin_in_h * 0.5 - 0.004
    fascia_h = 0.155
    fascia_y = fascia_y_top - fascia_h * 0.5
    pb_dash.add_box((0.0, fascia_y, dash_zc + 0.016), (dash_w, fascia_h, dash_d - 0.02), dash_tile, bevel=0.018, segs=2, u_scale=1.8, v_scale=1.8)

    # Flanking upper fascia cheeks bridging fascia_y_top to dash_top outside the binnacle
    upper_f_h = max(0.01, (dash_top - 0.026) - fascia_y_top)
    if upper_f_h > 0.006:
        pb_dash.add_box((bin_x_hi + w_pos * 0.5, fascia_y_top + upper_f_h * 0.5, dash_zc + 0.016), (w_pos, upper_f_h + 0.01, dash_d - 0.02), dash_tile, bevel=0.010, segs=2)
        pb_dash.add_box((-cw * 1.01 + w_neg * 0.5, fascia_y_top + upper_f_h * 0.5, dash_zc + 0.016), (w_neg, upper_f_h + 0.01, dash_d - 0.02), dash_tile, bevel=0.010, segs=2)

    # Horizontal metallic/carbon/wood architectural dash trim accent bar across passenger & outer driver side
    trim_y = fascia_y_top - 0.018
    if arch == "ford_gt40":
        # Split cleanly around the recessed center brushed-aluminum toggle plate (-0.176..+0.136) -> zero Z-fighting!
        trim_spans = ((-cw * 0.96, -0.178), (0.138, bin_x_lo - 0.01), (bin_x_hi + 0.01, cw * 0.96))
    else:
        trim_spans = ((-cw * 0.96, bin_x_lo - 0.01), (bin_x_hi + 0.01, cw * 0.96))
    for tx0, tx1 in trim_spans:
        if tx1 - tx0 > 0.05:
            pb_metal.add_box((0.5 * (tx0 + tx1), trim_y, z_dash_front + 0.005), (tx1 - tx0, 0.014, 0.016), acc_tile, bevel=0.003, segs=1)

    # Lower padded under-dash knee bolster & footwell valance (seals under-dash completely when pitching -25°!)
    bol_h = max(0.14, fascia_y - fascia_h * 0.5 - (yf + 0.28))
    bol_y = fascia_y - fascia_h * 0.5 - bol_h * 0.42
    pb_dash.add_box((0.0, bol_y, z_dash_front + 0.090), (dash_w * 0.99, bol_h + 0.04, 0.14), T_TRIM, rot_euler=(math.radians(-14.0), 0.0, 0.0), bevel=0.016, segs=2)

    # Passenger-side sculpted glovebox lid + brushed metal handle latch (or carbon race panel on GT40)
    pass_x = -dx * 0.96
    pb_dash.add_box((pass_x, fascia_y - 0.010, z_dash_front + 0.006), (0.36, 0.112, 0.022), dash_tile, bevel=0.008, segs=2)
    pb_metal.add_box((pass_x + sgn_d * 0.10, fascia_y + 0.024, z_dash_front - 0.004), (0.064, 0.014, 0.012), T_ALU, bevel=0.003, segs=1)

    # ------------------------------------------------------------------
    # 3. 3D CIRCULAR LOUVERED AIR VENTS + BESPOKE DASH DETAILS
    # ------------------------------------------------------------------
    vent_y = fascia_y_top - 0.045
    vent_z = z_dash_front + 0.004
    if arch == "ferrari_360":
        # Iconic Ferrari 360 3 center-dash + 2 outboard round metallic eyeball vents (center vents shifted +1.5 cm clear of TRIP bezel!)
        for vx in (cw - 0.085, 0.078, 0.0, -0.078, -cw + 0.085):
            if abs(vx - dx) > 0.185:
                pb_metal.add_round_vent((vx, dash_top - 0.029 if abs(vx) < 0.15 else vent_y, vent_z - 0.004), 0.024, ring_tile=T_ALU, core_tile=T_TRIM)
    elif arch in ("porsche_993", "porsche_996gt"):
        # Porsche 993/996 outboard vents + twin center slatted vents + classic Porsche dash clock/chrono pod!
        for vx in (cw - 0.085, -cw + 0.085):
            if abs(vx - dx) > 0.185:
                pb_metal.add_round_vent((vx, vent_y, vent_z), 0.025, ring_tile=T_TRIM, core_tile=T_TRIM)
        # Center twin slatted rectangular vents above console
        for vx in (0.045, -0.045):
            pb_dash.add_box((vx, dash_top - 0.045, vent_z + 0.004), (0.076, 0.042, 0.018), T_TRIM, bevel=0.004, segs=1)
            for lv in (-0.010, 0.0, 0.010):
                pb_metal.add_box((vx, dash_top - 0.045 + lv, vent_z - 0.004), (0.064, 0.0028, 0.008), T_TRIM)
        # Iconic Porsche Sport Chrono / analog clock bezel atop center dash!
        pb_dash.add_tube((0.0, dash_top + 0.002, z_dash_front + 0.075), (0.0, dash_top + 0.042, z_dash_front + 0.075), 0.032, upper_tile, segs=24)
        pb_metal.add_ring_bezel((0.0, dash_top + 0.024, z_dash_front + 0.044), 0.024, 0.019, 0.010, T_ALU, rot_euler=(math.radians(10.0), 0.0, 0.0), segs=32)
        pb_live.add_disc((0.0, dash_top + 0.024, z_dash_front + 0.045), 0.019, T_CLASSIC_GAUGE, sub=UV_CL_OIL, rot_euler=(math.radians(10.0), 0.0, 0.0), segs=24)
    elif arch == "ford_gt40":
        # Ford GT40 race fascia: machined brushed-aluminum upper center toggle plate + 6 physical toggle switches + outboard eyeball vents!
        for vx in (cw - 0.095, -cw + 0.095):
            if abs(vx - dx) > 0.185:
                pb_metal.add_round_vent((vx, vent_y, vent_z), 0.026, ring_tile=T_ALU, core_tile=T_TRIM)
        # Upper brushed-aluminum switch bank seated cleanly ABOVE the lower TRIP/START console box (zero intersection!)
        sw_bar_y = fascia_y_top - 0.012  # y=0.650 -> spans [0.620..0.680] with dark surround bezel
        pb_dash.add_box((-0.020, sw_bar_y, z_dash_front + 0.014), (0.312, 0.060, 0.032), T_TRIM, bevel=0.004, segs=2)
        pb_metal.add_box((-0.020, sw_bar_y, z_dash_front - 0.002), (0.298, 0.050, 0.008), T_ALU, bevel=0.0025, segs=2)
        for bx in (-0.156, 0.116):
            for by in (-0.017, 0.017):
                pb_metal.add_tube((bx, sw_bar_y + by, z_dash_front - 0.004), (bx, sw_bar_y + by, z_dash_front - 0.0085), 0.0032, T_TRIM, segs=24)
        for i in range(6):
            tx = 0.095 - i * 0.046
            pb_controls.add_toggle_switch((tx, sw_bar_y - 0.002, z_dash_front - 0.006), flipped_up=(i in (0, 2, 5)), guarded=(i in (0, 1)))
        # Passenger grab handle on GT40 dash
        pb_metal.add_curved_tube([
            (pass_x + 0.11, fascia_y_top - 0.038, z_dash_front + 0.02),
            (pass_x + 0.10, fascia_y_top - 0.038, z_dash_front - 0.032),
            (pass_x - 0.10, fascia_y_top - 0.038, z_dash_front - 0.032),
            (pass_x - 0.11, fascia_y_top - 0.038, z_dash_front + 0.02),
        ], 0.010, T_TRIM, segs=24)
    elif arch == "honda_nsxr":
        # Honda NSX-R: sleek integrated wrap-around dash vents + sweeping driver-angled center bridge
        for vx in (cw - 0.088, -cw + 0.088):
            if abs(vx - dx) > 0.185:
                pb_metal.add_round_vent((vx, vent_y, vent_z), 0.024, ring_tile=T_TRIM, core_tile=T_TRIM)
        pb_dash.add_box((-0.02, dash_top - 0.040, z_dash_front + 0.002), (0.19, 0.044, 0.020), T_TRIM, bevel=0.005, segs=1)
        for lv in (-0.011, 0.0, 0.011):
            pb_dash.add_box((-0.02, dash_top - 0.040 + lv, z_dash_front - 0.007), (0.168, 0.0026, 0.008), T_TRIM)
    else:  # lotus_esprit (RHD)
        # Lotus Esprit: outboard vents + wood/leather center trim + angled British switch cluster
        for vx in (cw - 0.088, -cw + 0.088):
            if abs(vx - dx) > 0.185:
                pb_metal.add_round_vent((vx, vent_y, vent_z), 0.024, ring_tile=T_TRIM, core_tile=T_TRIM)
        for vx in (-0.045, 0.045):
            pb_dash.add_box((vx, dash_top - 0.046, z_dash_front + 0.002), (0.072, 0.038, 0.016), T_TRIM, bevel=0.004, segs=1)

    # ------------------------------------------------------------------
    # 4. CENTER TRANSMISSION TUNNEL, ANGLED CONSOLE STACK & SHIFTER
    # ------------------------------------------------------------------
    tun_w = 0.30 if arch == "lotus_esprit" else (0.27 if arch == "ford_gt40" else 0.23)
    tun_h = 0.25 if arch == "lotus_esprit" else (0.22 if arch == "ford_gt40" else 0.195)
    tun_len = (z_fw - z_seat) + 0.16
    tun_zc = 0.5 * (z_seat - 0.08 + z_fw + 0.04)
    pb_console.add_box((0.0, yf + tun_h * 0.50, tun_zc), (tun_w, tun_h, tun_len), con_tile, bevel=0.024, segs=2, u_scale=2.2, v_scale=2.2)
    # Contoured leather side knee pads flanking center tunnel
    for sg in (-1.0, 1.0):
        pb_console.add_box((sg * (tun_w * 0.50 + 0.010), yf + tun_h * 0.65, z_dash_front - 0.08), (0.024, 0.105, 0.36), T_LEATHER, bevel=0.009, segs=2)
    # Brushed aluminum/carbon top console trim bezel plate
    y_tun_top = yf + tun_h + 0.004
    pb_metal.add_box((0.0, y_tun_top, z_seat + 0.28), (tun_w * 0.78, 0.012, 0.44), acc_tile if arch in ("lotus_esprit", "honda_nsxr") else con_tile, bevel=0.004, segs=2)

    # Angled Center Stack Console (angled gently toward driver: -8 deg for LHD, +8 deg for RHD!)
    con_yaw = math.radians(-9.0 if not rhd else 9.0)
    con_rot = (math.radians(24.0), con_yaw, 0.0)
    if arch == "ford_gt40":
        # Seated cleanly in lower center console bay BELOW the upper brushed-aluminum toggle bar (30 mm gap, zero clipping!)
        con_w = 0.168
        con_h = 0.142
        con_x = -0.025 * sgn_d
        con_y = fascia_y_top - 0.146  # y=0.516 -> housing top y_max=0.590 vs toggle bezel bottom y=0.620!
        con_z = z_dash_front - 0.034
    else:
        con_w = 0.195 if arch == "honda_nsxr" else 0.175
        con_h = 0.168 if arch == "ferrari_360" else 0.175
        con_x = -0.025 * sgn_d
        con_y = fascia_y_top - (0.116 if arch == "ferrari_360" else 0.105)
        con_z = z_dash_front - 0.024
    c_mat = Matrix.Translation(Vector((con_x, con_y, con_z))) @ _rot_mat(con_rot)

    # Console housing strictly behind local z = +0.003
    pb_console.add_box(c_mat @ Vector((0.0, 0.0, 0.052)), (con_w + 0.026, con_h + 0.024, 0.095), con_tile, rot_euler=con_rot, bevel=0.012, segs=2)
    if arch == "ford_gt40":
        # Grounded lower center-stack pedestal recessed cleanly behind angled faceplate bezel onto tunnel top
        ped_top = con_y - con_h * 0.48
        ped_h = max(0.05, ped_top - y_tun_top + 0.012)
        pb_console.add_box((con_x, y_tun_top + ped_h * 0.5 - 0.006, con_z + 0.048), (con_w * 0.88, ped_h, 0.092), con_tile, bevel=0.008, segs=2)
    # Brushed/carbon surround trim rails
    pb_metal.add_box(c_mat @ Vector((0.0, 0.0, 0.003)), (con_w + 0.012, con_h + 0.012, 0.008), T_TRIM, rot_euler=con_rot, bevel=0.003, segs=1)

    if arch in ("ford_gt40", "porsche_996gt"):
        # Live motorsport switch & tripmeter faceplate + 3D toggle switches & rotaries
        pb_live.add_panel_quad(c_mat @ Vector((0.0, 0.0, -0.002)), con_w * 0.94, con_h * 0.94, T_SWITCHES, sub=UV_SWITCH_FULL, rot_euler=con_rot)
        for i in range(4):
            sx_l = con_w * (0.28 - i * 0.186)
            pb_controls.add_toggle_switch(c_mat @ Vector((sx_l, -con_h * 0.03, -0.0025)), rot_euler=con_rot, flipped_up=(i in (0, 3)), guarded=(i == 0))
        for rx_l in (con_w * 0.32, -con_w * 0.32):
            pb_controls.add_rotary_knob(c_mat @ Vector((rx_l, -con_h * 0.30, -0.0025)), rot_euler=con_rot, radius=0.0095, depth=0.011)
    else:
        # Luxury GT / Supercar climate, telemetry OLED strip & sculpted metallic rotary control bank!
        # Top live digital telemetry/clock strip (UV_SWITCH_TRIP)
        pb_live.add_panel_quad(c_mat @ Vector((0.0, con_h * 0.30, -0.002)), con_w * 0.86, con_h * 0.28, T_SWITCHES, sub=UV_SWITCH_TRIP, rot_euler=con_rot)
        # 3 machined HVAC rotary dials with metallic bezels
        for rx_l in (-con_w * 0.28, 0.0, con_w * 0.28):
            pb_controls.add_rotary_knob(c_mat @ Vector((rx_l, -con_h * 0.05, -0.002)), rot_euler=con_rot, radius=0.014, depth=0.013, tile=T_TRIM, cap_tile=T_ALU)
        # Bottom row of 4 sculpted rocker / toggle switches + red hazard / start button
        for i in range(4):
            sx_l = con_w * (0.28 - i * 0.186)
            pb_controls.add_toggle_switch(c_mat @ Vector((sx_l, -con_h * 0.30, -0.002)), rot_euler=con_rot, flipped_up=(i % 2 == 0), guarded=(i == 0 and arch == "ferrari_360"))

    # ------------------------------------------------------------------
    # 5. MARQUE-AUTHENTIC GEAR SHIFTER & HANDBRAKE ASSEMBLY
    # ------------------------------------------------------------------
    sh_x = 0.015 * sgn_d
    sh_z = sw_z - 0.115
    if arch == "ferrari_360":
        # Iconic Ferrari 360 Machined Aluminum Open Gated 6-Speed H-Pattern Shifter!
        pb_metal.add_box((sh_x, y_tun_top + 0.012, sh_z), (0.092, 0.016, 0.116), T_ALU, bevel=0.004, segs=2)
        # Dark recessed gate pocket + 4 machined H-gate guide fingers
        pb_controls.add_box((sh_x, y_tun_top + 0.016, sh_z), (0.068, 0.010, 0.092), T_TRIM, bevel=0.002, segs=1)
        for gx in (-0.022, 0.0, 0.022):
            for gz in (-0.024, 0.024):
                pb_metal.add_box((sh_x + gx, y_tun_top + 0.022, sh_z + gz), (0.008, 0.006, 0.036), T_ALU, bevel=0.001, segs=1)
        # 4 corner socket bolts on gate plate
        for bx in (-0.036, 0.036):
            for bz in (-0.046, 0.046):
                pb_metal.add_tube((sh_x + bx, y_tun_top + 0.016, sh_z + bz), (sh_x + bx, y_tun_top + 0.024, sh_z + bz), 0.0038, T_ALU, segs=24)
        # Slender chrome gear stalk + iconic spherical polished aluminum Ferrari ball knob!
        pb_metal.add_tube((sh_x, y_tun_top + 0.014, sh_z), (sh_x, y_tun_top + 0.155, sh_z - 0.010), 0.0065, T_ALU, segs=24)
        pb_metal.add_sphere((sh_x, y_tun_top + 0.168, sh_z - 0.012), 0.022, T_ALU, segs=28, rings=16)
    elif arch == "ford_gt40":
        # Classic Ford GT40 Machined Gate Turret + Tall Curved Race Lever + Delrin/Alu Ball Knob
        pb_metal.add_box((sh_x, y_tun_top + 0.016, sh_z), (0.086, 0.024, 0.106), T_ALU, bevel=0.004, segs=2)
        pb_controls.add_pleated_boot((sh_x, y_tun_top + 0.024, sh_z), (sh_x, y_tun_top + 0.088, sh_z), 0.030, 0.013, T_TRIM, folds=4, segs=24)
        pb_metal.add_curved_tube([
            (sh_x, y_tun_top + 0.075, sh_z),
            (sh_x + 0.010, y_tun_top + 0.145, sh_z - 0.010),
            (sh_x + 0.014, y_tun_top + 0.185, sh_z - 0.018),
        ], 0.0075, T_ALU, segs=24)
        pb_controls.add_sphere((sh_x + 0.014, y_tun_top + 0.198, sh_z - 0.020), 0.022, T_TRIM, segs=28, rings=16)
    elif arch == "honda_nsxr":
        # Honda NSX-R: Carbon bezel ring + stitched leather gaiter + iconic machined titanium teardrop shift knob!
        pb_metal.add_ring_bezel((sh_x, y_tun_top + 0.012, sh_z), 0.044, 0.036, 0.012, T_ALU, rot_euler=(math.pi * 0.5, 0.0, 0.0), segs=32)
        pb_controls.add_pleated_boot((sh_x, y_tun_top + 0.012, sh_z), (sh_x, y_tun_top + 0.095, sh_z - 0.004), 0.036, 0.012, T_LEATHER, folds=5, segs=24)
        pb_metal.add_tube((sh_x, y_tun_top + 0.088, sh_z - 0.004), (sh_x, y_tun_top + 0.138, sh_z - 0.008), 0.0072, T_ALU, segs=24)
        pb_metal.add_sphere((sh_x, y_tun_top + 0.152, sh_z - 0.010), 0.021, T_ALU, segs=28, rings=16, scale=(0.95, 1.18, 0.95))
    else:
        # Porsche 993/996 GT & Lotus Esprit: Sculpted chrome/wood trim collar + pleated leather gaiter + ergonomic shift knob!
        pb_metal.add_box((sh_x, y_tun_top + 0.008, sh_z), (0.092, 0.014, 0.108), T_ALU if arch != "lotus_esprit" else T_WOOD, bevel=0.004, segs=2)
        pb_controls.add_pleated_boot((sh_x, y_tun_top + 0.014, sh_z), (sh_x, y_tun_top + 0.108, sh_z - 0.005), 0.038, 0.014, T_LEATHER, folds=5, segs=24)
        pb_metal.add_tube((sh_x, y_tun_top + 0.098, sh_z - 0.005), (sh_x, y_tun_top + 0.148, sh_z - 0.009), 0.008, T_ALU, segs=24)
        pb_controls.add_sphere((sh_x, y_tun_top + 0.162, sh_z - 0.011), 0.021, T_LEATHER if arch != "lotus_esprit" else T_WOOD, segs=28, rings=16, scale=(0.94, 1.15, 0.94))
        pb_metal.add_tube((sh_x, y_tun_top + 0.180, sh_z - 0.011), (sh_x, y_tun_top + 0.185, sh_z - 0.011), 0.012, T_ALU, segs=24)

    # Handbrake lever with leather grip & chrome release thumb button
    hb_x = (0.068 * sgn_d) if arch != "lotus_esprit" else (-(cw - 0.065))
    hb_y = (y_tun_top + 0.015) if arch != "lotus_esprit" else (yf + 0.105)
    hb_z = z_seat + 0.06
    pb_controls.add_box((hb_x, hb_y, hb_z), (0.036, 0.028, 0.18), T_TRIM, bevel=0.006, segs=1)
    pb_controls.add_tube((hb_x, hb_y + 0.012, hb_z - 0.06), (hb_x, hb_y + 0.068, hb_z + 0.115), 0.015, T_LEATHER, segs=24, r1=0.013)
    pb_metal.add_tube((hb_x, hb_y + 0.068, hb_z + 0.115), (hb_x, hb_y + 0.074, hb_z + 0.130), 0.0075, T_ALU, segs=24)


# --------------------------------------------------------------------------------------
# Preserve Existing v2.0.31 Steering Wheel + Assemble & Export k16 Cockpit
# --------------------------------------------------------------------------------------
def _extract_part(E, I, t):
    e0 = int(t.get("ecke0", 0))
    i0 = int(t["index0"])
    ni = int(t["indizes"])
    idx_abs = I[i0:i0 + ni].astype(np.int64) + e0
    used, inv = np.unique(idx_abs, return_inverse=True)
    return E[used].astype(np.float32), inv.astype(np.uint16)


def _append_part(parts_out, all_E, all_I, name, rolle, gruppe, E, I, rough=0.55, metal=None, tex=None):
    if len(E) == 0 or len(I) == 0:
        return
    assert len(E) < 65536, f"{name}: vertex count {len(E)} exceeds uint16 limit"
    ecke0 = int(sum(len(x) for x in all_E))
    index0 = int(sum(len(x) for x in all_I))
    entry = {
        "name": name,
        "rolle": rolle,
        "gruppe": gruppe,
        "ecke0": ecke0,
        "ecken": int(len(E)),
        "index0": index0,
        "indizes": int(len(I)),
        "rough": round(float(rough), 3),
    }
    if metal is not None:
        entry["metal"] = round(float(metal), 3)
    if tex:
        entry["tex"] = tex
    parts_out.append(entry)
    all_E.append(E.astype(np.float32))
    all_I.append(I.astype(np.uint16))


def build_car_cockpit(cid):
    spec = CAR_SPECS[cid]
    car_dir = os.path.join(AUTOS_DIR, cid)
    cp = os.path.join(car_dir, "cockpit.json")
    cb = os.path.join(car_dir, "cockpit.bin")
    ap = os.path.join(car_dir, "auto.json")
    app = os.path.join(car_dir, "auto_perf.json")

    # 1. Read existing cockpit to preserve v2.0.31 steering wheel VERBATIM!
    old_cj, old_E, old_I = bin_kompakt.lesen(cp, cb)
    old_lr = dict(old_cj["lenkrad"])
    pivot = [float(x) for x in old_lr["pivot"]]
    tilt_deg = float(old_lr["tilt_deg"])
    wheel_parts = []
    for t in old_cj.get("teile", []):
        if t.get("gruppe") == "lenkrad" and t.get("name", "").startswith("INT_Wheel_V31_"):
            wE, wI = _extract_part(old_E, old_I, t)
            wheel_parts.append((t["name"], t.get("rolle", "cockpit"), "lenkrad", wE, wI, t.get("rough", 0.5), t.get("tex", WHEEL_ATLAS)))
    assert len(wheel_parts) == 2, f"{cid}: expected 2 INT_Wheel_V31_* parts, found {len(wheel_parts)}"

    # 2. Build Film-Reference AAA Cabin Parts in Blender 5.3
    pb_cabin = PartBuilder("INT_VR_Cabin", rough=0.84, metal=0.05)
    pb_dash = PartBuilder("INT_VR_Dash", rough=0.80, metal=0.06)
    pb_console = PartBuilder("INT_VR_Console", rough=0.52, metal=0.14)
    pb_live = PartBuilder("INT_LiveDash", gruppe="cockpit", rolle="cockpit_emissive", rough=0.10, metal=0.04, open_driver_facing=True)
    pb_controls = PartBuilder("INT_VR_Controls", rough=0.58, metal=0.22)
    pb_metal = PartBuilder("INT_VR_Metal", rough=0.26, metal=0.78)
    pb_seats = PartBuilder("INT_VR_Seats", rough=0.76, metal=0.05)
    pb_harness = PartBuilder("INT_VR_Harness", rough=0.84, metal=0.08)
    pb_cage = PartBuilder("INT_VR_RollCage", rough=0.32, metal=0.72)

    cw = spec["cw"]
    yf = spec["y_floor"]
    z_fw = spec["z_fw"]
    z_rear = spec["z_rear"]
    z_seat = spec["z_seat"]
    dx = pivot[0]
    pass_x = -dx

    # A. Sealed Floor Pan, Footwell Bulkhead & Heel Mats
    floor_len = (z_fw - z_rear) + 0.14
    floor_zc = 0.5 * (z_rear + z_fw)
    pb_cabin.add_box((0.0, yf, floor_zc), (cw * 2.04, 0.036, floor_len), T_FLOOR, u_scale=2.4, v_scale=2.4)
    # Sealed front vertical + sloped toe-board firewall bulkhead (100% blocks road/wheelwell leaks, strictly BELOW dash_top!)
    fw_h = (spec["dash_top"] - yf) - 0.025
    pb_cabin.add_box((0.0, yf + fw_h * 0.5, z_fw + 0.02), (cw * 2.04, fw_h, 0.048), T_TRIM, u_scale=2.0, v_scale=2.0)
    pb_cabin.add_box((0.0, yf + 0.12, z_fw - 0.04), (cw * 1.98, 0.24, 0.040), T_FLOOR, rot_euler=(math.radians(-38.0), 0.0, 0.0), u_scale=2.2, v_scale=2.2)
    # Contoured driver & passenger floor mats + aluminum heel grip plate
    for sx in (dx, pass_x):
        pb_cabin.add_box((sx, yf + 0.022, z_seat + 0.44), (0.38, 0.012, 0.48), T_FLOOR, bevel=0.004, segs=1)
    pb_metal.add_box((dx, yf + 0.030, z_fw - 0.22), (0.24, 0.006, 0.16), T_ALU, bevel=0.002, segs=1)

    # B. Sculpted Door Cards (L+R)
    build_door_cards(pb_cabin, pb_metal, pb_harness, spec)

    # C. Curved Roof Headliner, Sun Visors, Exact A-/B-Pillars, Rear Bulkhead & FIA Roll Cage
    build_roof_pillars_and_cage(pb_cabin, pb_cage, pb_metal, spec)

    # D. Sculpted Dashboard, Hollow U-Shaped Binnacle, 3D-Bezeled LiveDash & Center Console
    build_dashboard_and_console(pb_dash, pb_console, pb_live, pb_controls, pb_metal, spec, pivot, tilt_deg)

    # E. Stationary Steering Column Shroud & Twin Stalks
    build_steering_column(pb_controls, pb_metal, pivot, tilt_deg)

    # F. 3D Drilled Aluminum Pedal Box
    build_pedal_box(pb_metal, pb_controls, dx, yf, z_fw)

    # G. Twin Multi-Layer Sport Bucket Seats + 4-Point Racing Harnesses
    seat_h = max(0.54, min(0.66, (spec["y_roof"] - yf) * 0.64))
    seat_w = min(0.41, cw * 0.56)
    ins_tile = T_ALCANTARA if spec["archetype"] in ("porsche_996gt", "honda_nsxr", "ford_gt40", "ferrari_360") else T_LEATHER
    build_sport_bucket_seat(pb_seats, pb_harness, pb_metal, dx, yf, z_seat, w_seat=seat_w, h_back=seat_h, insert_tile=ins_tile, shell_tile=T_CARBON, red_harness=True)
    build_sport_bucket_seat(pb_seats, pb_harness, pb_metal, pass_x, yf, z_seat, w_seat=seat_w, h_back=seat_h, insert_tile=ins_tile, shell_tile=T_CARBON, red_harness=True)

    # H. FIA Fire Extinguisher in passenger footwell
    if spec.get("has_exting", False):
        build_fire_extinguisher(pb_cabin, pb_metal, pass_x, yf, z_seat + 0.52)

    # I. All 3 Live 24-Segment Superellipse Mirrors + Sculpted Beveled Housings & Stalks
    (mLE, mLI), (mRE, mRI), (mME, mMI), sp_meta = build_mirrors(pb_cabin, spec)

    # 3. Finalize & Pack All Parts (Cabin + Mirrors + Preserved v2.0.31 Steering Wheel)
    parts_out, all_E, all_I = [], [], []
    cabin_tris = 0

    for pb in (pb_cabin, pb_dash, pb_console, pb_live, pb_controls, pb_metal, pb_seats, pb_harness, pb_cage):
        E_p, I_p = pb.finalize_to_arrays()
        if len(I_p) == 0:
            continue
        _append_part(parts_out, all_E, all_I, pb.name, pb.rolle, pb.gruppe, E_p, I_p, rough=pb.rough, metal=pb.metal, tex=pb.tex)
        cabin_tris += len(I_p) // 3

    for slot, (mE, mI) in (("L", (mLE, mLI)), ("R", (mRE, mRI)), ("M", (mME, mMI))):
        _append_part(parts_out, all_E, all_I, f"INT_Spiegel_{slot}", f"spiegel_{slot.lower()}", "fest", mE, mI, rough=0.04, metal=0.90)
        cabin_tris += len(mI) // 3

    wheel_tris = 0
    for nm, rol, grp, wE, wI, rgh, tex in wheel_parts:
        _append_part(parts_out, all_E, all_I, nm, rol, grp, wE, wI, rough=rgh, tex=tex)
        wheel_tris += len(wI) // 3

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: NaN/Inf in cockpit vertices!"

    aj_ro = json.load(open(ap, encoding="utf-8"))
    avail_names = {t["name"] for t in aj_ro.get("teile", [])}
    ck_aus = [nm for nm in spec.get("hide_cockpit", []) if nm in avail_names]

    cj_out = {
        "version": 2,
        "stil": f"vr_waveC1_{spec['archetype']}",
        "hide_old_interior": True,
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in spec["vr_eye"]],
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in pivot],
            "tilt_deg": round(tilt_deg, 2),
            "faktor": float(old_lr.get("faktor", 2.6)),
        },
        "spiegel": sp_meta,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": parts_out,
    }
    if ck_aus:
        cj_out["cockpitAusblenden"] = ck_aus
    if spec.get("cockpit_fov") is not None:
        cj_out["cockpitFov"] = float(spec["cockpit_fov"])
    if spec.get("cockpit_neig") is not None:
        cj_out["cockpitNeig"] = float(spec["cockpit_neig"])

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2, f"{cid}: k16 size mismatch"
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final), f"{cid}: k16 index round-trip mismatch"
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with io.open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    # Note: Do NOT touch auto.json or auto_perf.json (cockpit.json natively supports cockpitAusblenden, cockpitFov, cockpitNeig).

    return {
        "cid": cid,
        "cabin_tris": cabin_tris,
        "wheel_tris": wheel_tris,
        "total_tris": cabin_tris + wheel_tris,
        "verts": int(len(E_final)),
        "kb": round(len(b_out) / 1024.0, 1),
        "vr_eye": cj_out["vr_eye"],
    }


def _parse_only():
    argv = sys.argv
    if "--" not in argv:
        return None
    extra = argv[argv.index("--") + 1:]
    only = []
    i = 0
    while i < len(extra):
        if extra[i] == "--only" and i + 1 < len(extra):
            only.extend(x.strip() for x in extra[i + 1].split(",") if x.strip())
            i += 2
        elif extra[i].startswith("--only="):
            only.extend(x.strip() for x in extra[i].split("=", 1)[1].split(",") if x.strip())
            i += 1
        else:
            i += 1
    return set(only) if only else None


def main():
    only = _parse_only()
    targets = [c for c in TARGET_CARS if only is None or c in only]
    print(f"Blender {bpy.app.version_string}: Wave C1 AAA VR Cockpits for {len(targets)} SD cars...")
    for cid in targets:
        res = build_car_cockpit(cid)
        print(
            f"  OK {res['cid']:12s} | cabin_tris={res['cabin_tris']:5d} wheel_tris={res['wheel_tris']:4d} "
            f"total={res['total_tris']:5d} | verts={res['verts']:5d} | k16={res['kb']:5.1f}KB | eye={res['vr_eye']}"
        )
    print("DONE Wave C1.")


if __name__ == "__main__":
    main()
