#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Models film-reference AAA VR 3D interiors in Blender 5.3 for OmegaSim (v2.0.24).

Run all non-native/non-SD cars:
    blender --background --python tools/vr_interiors_blender.py

Run a filtered subset (e.g., Wave 0A 20 Rally cars):
    blender --background --python tools/vr_interiors_blender.py -- --only fmccentre04,saxxon,...

Exports img/autos/<id>/cockpit.bin (<8f vertices + <H uint16 indices) and cockpit.json
in native OmegaSim coordinates (+x left, +y up, +z forward).
"""
import io
import json
import math
import os
import struct
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bin_kompakt

AUTOS_DIR = os.path.join(REPO, "img", "autos")
WHEEL_ATLAS = "img/autos/vr_wheels_atlas.webp"

NATIVE_OK = {
    "audirs5", "bmwm4gt3", "capri_gr5", "caravelle", "corvettec6r",
    "ferrari296gt3", "ferrari512bb", "ferrarisf26", "fusca", "kaefer",
    "lolat70", "mustanggt3", "p992gt3r", "porsche917k", "spider",
}
SKIP = {
    "rcflug", "rcflug_jet", "rcflug_p51", "rcflug_stunt", "rcheli_ec135",
    # Authentic Speed Dreams interiors imported by tools/sd_cockpit_import.py:
    "archerr9", "boxer96", "carson96", "cavallo360", "fmcgt4",
    "kongei", "lynx220", "nsx", "spirit300", "v5r", "vortexgt",
}

RALLY_GROUP_B = {"rally_quattro", "rally_s4", "rally_205t16", "rally_rs200", "rally_r5turbo", "rally_stratos"}
RALLY_WRC = {"rally_delta", "rally_celica", "rally_cosworth", "rally_impreza", "rally_evo6", "saxxon", "fmccentre04"}
RALLY_CLASSIC = {"rally_alpine", "rally_escort1800", "rally_fiat131", "rally_fulvia", "rally_mini", "rally_porsche911", "rally_e30"}
RALLY_IDS = RALLY_GROUP_B | RALLY_WRC | RALLY_CLASSIC
F1_IDS = {"formel26"}
LOWPOLY_OLD_INT = {"saxxon", "morley900", "fmccentre04"}

# Era-authentic material/layout profiles for all 20 Rally cars
WOOD_ACCENT_RALLY = {"rally_mini", "rally_fulvia"}
CLASSIC_BLACK_RALLY = {"rally_alpine", "rally_escort1800", "rally_fiat131", "rally_porsche911", "rally_e30", "rally_stratos"}
BULLET_MIRROR_RALLY = {"rally_mini", "rally_fulvia", "rally_alpine", "rally_escort1800", "rally_fiat131", "rally_stratos"}
CLASSIC_STALK_MIRROR_RALLY = {"rally_mini", "rally_fulvia", "rally_alpine", "rally_escort1800", "rally_fiat131", "rally_porsche911", "rally_stratos"}
CHROME_MIRROR_RALLY = {"rally_mini", "rally_fulvia"}
SILVER_SPOKE_RALLY = {"rally_mini", "rally_fulvia", "rally_alpine", "rally_escort1800", "rally_fiat131"}
LOW_HANDBRAKE_CLASSIC = {"rally_e30", "rally_stratos"}
NATIVE_MIRROR_CARS = {
    "saxxon": {
        "cw": 0.75, "dx": 0.345,
        "y_eye": 0.900, "z_eye": -0.055, "sw_z": 0.460,
        "y_door_top": 0.775,
        "y_hdr": 1.175, "z_hdr": 0.250,
        "m_l_center": (0.782, 0.845, 0.483), "m_size": (0.096, 0.084), "m_yaw": 10.0, "m_round": 0.82,
        "sp_l_pos": [0.780, 0.845, 0.480],
        "sp_m_pos": [0.0, 1.060, -1.990],
        "m_center": (0.075, 1.055, 0.355),
        "hide_cockpit": ["WISUNSHADE_s_0", "WIINSUNSHAD_s_0"],
    },
    "fmccentre04": {
        "cw": 0.76, "dx": 0.335,
        "y_eye": 0.985, "z_eye": -0.175, "sw_z": 0.340,
        "y_door_top": 0.770,
        "y_hdr": 1.228, "z_hdr": 0.235,
        "m_l_center": (0.858, 0.822, 0.446), "m_size": (0.136, 0.084), "m_yaw": 11.5, "m_round": 0.65,
        "sp_l_pos": [0.858, 0.822, 0.448],
        "sp_m_pos": [0.0, 1.260, -2.200],
        "m_center": (0.065, 1.115, 0.380),
        "hide_cockpit": ["WISUNSHADE_s_0", "WIINSUNSHAD_s_0"],
    },
}

# Atlas tile coordinates (col, row) matching 2048x2048 tools/vr_cockpit_atlas.py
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
T_SEAT_SHELL = (1, 0)
T_CLASSIC_GAUGE = (1, 3)
T_WOOD = (2, 3)
T_MIRROR = (0, 3)
T_EXTING = (3, 3)

# Exact 1:1 sub-tile UV boxes (u0, v0, u1, v1) inside 512x512 tiles of vr_cockpit_atlas.py
# Tile (0,2) T_RALLY_GAUGE:
UV_RALLY_TACH = (0.025, 0.025, 0.475, 0.475)      # 1:1 Stack white-face tachometer
UV_RALLY_MFD = (0.515, 0.030, 0.980, 0.470)       # WRC Digital OLED MFD
UV_RALLY_TURBO = (0.030, 0.604, 0.322, 0.896)     # 1:1 Turbo boost bar dial
UV_RALLY_OIL = (0.354, 0.604, 0.646, 0.896)       # 1:1 Oil pressure bar dial
UV_RALLY_TEMP = (0.678, 0.604, 0.970, 0.896)      # 1:1 Water temp dial
# Tile (1,3) T_CLASSIC_GAUGE:
UV_CL_TACH = (0.025, 0.025, 0.475, 0.475)         # 1:1 Classic Veglia/VDO tachometer
UV_CL_SPEEDO = (0.525, 0.025, 0.975, 0.475)       # 1:1 Classic speedometer
UV_CL_OIL = (0.030, 0.604, 0.322, 0.896)          # 1:1 Classic OIL dial
UV_CL_WATER = (0.354, 0.604, 0.646, 0.896)        # 1:1 Classic WATER dial
UV_CL_FUEL = (0.678, 0.604, 0.970, 0.896)         # 1:1 Classic FUEL dial
# Tile (1,2) T_GT3_DASH shift-LED strip row:
UV_SHIFT_ROW = (0.052, 0.056, 0.948, 0.156)       # Crisp 15-LED RGB shift strip
# Tile (3,2) T_SWITCHES full faceplate:
UV_SWITCH_FULL = (0.022, 0.022, 0.978, 0.978)


def _percentile(vals, q):
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(len(s) - 1, max(0, int(round((len(s) - 1) * q))))
    return s[idx]


def _median(vals):
    return _percentile(vals, 0.5)


def measure_car_hull(car_dir, car_id=""):
    meta = json.load(open(os.path.join(car_dir, "auto.json"), encoding="utf-8"))
    raw = open(os.path.join(car_dir, "auto.bin"), "rb").read()
    nv = int(meta.get("ecken", 0))
    idx_ab = int(meta.get("indexAb", nv * 32))

    body_pts = []
    ws_pts = []
    has_glass = False
    spoiler_zmin = None

    for t in meta.get("teile", []):
        if t.get("gruppe") == "rad" or t.get("rolle") == "rad":
            continue
        nm = str(t.get("name", "")).upper()
        if t.get("rolle") == "scheibe":
            has_glass = True
        e0, ne = int(t.get("ecke0", 0)), int(t.get("ecken", 0))
        i0, ni = int(t.get("index0", 0)), int(t.get("indizes", 0))
        if ne <= 0 or e0 + ne > nv:
            continue

        if any(k in nm for k in ("SPOIL", "WING", "ALETTONE")):
            for k in range(0, ne, max(1, ne // 200)):
                _, _, z = struct.unpack_from("<3f", raw, (e0 + k) * 32)
                spoiler_zmin = z if spoiler_zmin is None else min(spoiler_zmin, z)
            continue
        if any(k in nm for k in ("FANALI", "FANALE", "ANTENNA")):
            continue
        if car_id == "saxxon" and str(t.get("tex", "")).endswith("-int.jpg"):
            continue

        step = max(1, ne // 1600)
        for k in range(0, ne, step):
            x, y, z = struct.unpack_from("<3f", raw, (e0 + k) * 32)
            body_pts.append((x, y, z))

        # Inspect triangles to locate exact windshield slope
        if ni >= 3 and idx_ab + (i0 + ni) * 2 <= len(raw):
            n_tri = ni // 3
            tri_step = max(1, n_tri // 2000)
            for ti in range(0, n_tri, tri_step):
                a, b, c = struct.unpack_from("<3H", raw, idx_ab + (i0 + ti * 3) * 2)
                if a >= ne or b >= ne or c >= ne:
                    continue
                p0 = Vector(struct.unpack_from("<3f", raw, (e0 + a) * 32))
                p1 = Vector(struct.unpack_from("<3f", raw, (e0 + b) * 32))
                p2 = Vector(struct.unpack_from("<3f", raw, (e0 + c) * 32))
                fn = (p1 - p0).cross(p2 - p0)
                if fn.length < 1e-7:
                    continue
                fn.normalize()
                if 0.28 < fn.y < 0.89 and fn.z > 0.30:
                    tc = (p0 + p1 + p2) / 3.0
                    ws_pts.append((tc, p0, p1, p2))

    if not body_pts:
        return None

    xs = [p[0] for p in body_pts]
    ys = [p[1] for p in body_pts]
    zs = [p[2] for p in body_pts]
    bx_min, bx_max = min(xs), max(xs)
    by_min, by_max = min(ys), max(ys)
    bz_min, bz_max = min(zs), max(zs)
    L = bz_max - bz_min
    z_mid = (bz_min + bz_max) * 0.5
    half_w = min(abs(bx_min), abs(bx_max))
    if half_w < 0.5:
        half_w = (bx_max - bx_min) * 0.5

    # Roof height in central cabin zone (excluding central roof scoops via |x| >= 0.14)
    cab_y = [p[1] for p in body_pts if 0.14 <= abs(p[0]) <= half_w * 0.55 and (z_mid - 0.18 * L) <= p[2] <= (z_mid + 0.25 * L)]
    if not cab_y:
        cab_y = [p[1] for p in body_pts if abs(p[0]) < half_w * 0.52 and (z_mid - 0.24 * L) <= p[2] <= (z_mid + 0.16 * L)]
    y_roof = _percentile(cab_y, 0.95) if cab_y else by_max * 0.94
    y_roof = max(0.88, min(by_max, y_roof))

    # Extract exact windshield top header (z_hdr, y_hdr) and base (z_ws_base, y_ws_base)
    ws_verts = []
    for tc, p0, p1, p2 in ws_pts:
        if abs(tc.x) < half_w * 0.46 and (z_mid - 0.05 * L) < tc.z < (z_mid + 0.36 * L) and (y_roof * 0.63) < tc.y < (y_roof + 0.03):
            ws_verts.extend((p0, p1, p2))

    if len(ws_verts) >= 6:
        wy_vals = [p.y for p in ws_verts]
        y_hdr = _percentile(wy_vals, 0.95)
        y_ws_base = _percentile(wy_vals, 0.05)
        z_hdr = _median([p.z for p in ws_verts if p.y >= y_hdr - 0.045])
        z_ws_base = _median([p.z for p in ws_verts if p.y <= y_ws_base + 0.045])
    else:
        z_hdr = z_mid + 0.06 * L
        y_hdr = y_roof - 0.03
        z_ws_base = z_mid + 0.22 * L
        y_ws_base = y_roof * 0.66

    # Cowl / beltline height
    cowl_y = [p[1] for p in body_pts if abs(p[0]) < half_w * 0.48 and (z_mid + 0.20 * L) <= p[2] <= (z_mid + 0.34 * L)]
    raw_cowl = _percentile(cowl_y, 0.88) if cowl_y else y_ws_base
    y_cowl = max(y_roof * 0.48, min(y_roof * 0.72, raw_cowl))

    # Floor height cleanly above undertray
    y_floor = max(0.14, min(y_ws_base - 0.42, max(by_min + 0.07, 0.16)))

    # Door width at beltline & roof width at header
    belt_x = [abs(p[0]) for p in body_pts if (y_ws_base - 0.10) <= p[1] <= (y_ws_base + 0.06) and (z_hdr - 0.45) <= p[2] <= (z_ws_base + 0.04)]
    door_hw = _percentile(belt_x, 0.95) if belt_x else half_w * 0.88
    hdr_x = [abs(p[0]) for p in body_pts if p[1] >= y_hdr - 0.09 and abs(p[2] - z_hdr) <= 0.22]
    roof_hw = _percentile(hdr_x, 0.95) if hdr_x else half_w * 0.64
    roof_hw = max(0.46, min(door_hw - 0.06, roof_hw))

    # Measure exact exterior roof underside inside the overhead cabin zone so interior headliner ALWAYS seals below exterior paint!
    roof_under_y = [
        p[1] for p in body_pts
        if abs(p[0]) <= roof_hw * 0.68
        and (z_hdr - 0.32) <= p[2] <= (z_hdr + 0.04)
        and p[1] >= y_ws_base + 0.14
    ]
    y_roof_under = min(roof_under_y) if roof_under_y else y_hdr

    # Interior cabin half-width sealed cleanly inside exterior door shell
    cw = max(0.60, min(half_w - 0.045, door_hw - 0.025))
    z_front = z_ws_base
    z_rear = max(bz_min + 0.50, z_mid - 0.24 * L)

    return {
        "bx_min": bx_min, "bx_max": bx_max,
        "by_min": by_min, "by_max": by_max,
        "bz_min": bz_min, "bz_max": bz_max,
        "L": L, "half_w": half_w, "door_hw": door_hw, "roof_hw": roof_hw, "cw": cw,
        "y_floor": y_floor, "y_cowl": y_cowl, "y_roof": y_roof, "y_roof_under": y_roof_under,
        "z_hdr": z_hdr, "y_hdr": y_hdr,
        "z_ws_base": z_ws_base, "y_ws_base": y_ws_base,
        "z_front": z_front, "z_rear": z_rear, "z_mid": z_mid,
        "has_glass": has_glass,
        "spoiler_zmin": spoiler_zmin if spoiler_zmin is not None else bz_min,
        "meta": meta,
    }


def _tile_uv_bounds(tile, sub=(0.0, 0.0, 1.0, 1.0), pad=0.006):
    col, row = tile
    tu0 = col * 0.25 + pad
    tv0 = row * 0.25 + pad
    tdu = 0.25 - 2.0 * pad
    tdv = 0.25 - 2.0 * pad
    su0, sv0, su1, sv1 = sub
    return tu0 + su0 * tdu, tv0 + sv0 * tdv, (su1 - su0) * tdu, (sv1 - sv0) * tdv


def _uv_tile(bm, uv_layer, tile, u_scale=1.6, v_scale=1.6, full_fit=False, face_filter=None, sub=(0.0, 0.0, 1.0, 1.0)):
    # Fine realistic motorsport carbon weave (never coarse 2 cm carbon bricks!)
    if not full_fit and tile == T_CARBON:
        u_scale = max(u_scale * 3.2, 7.5)
        v_scale = max(v_scale * 3.2, 7.5)
    u0, v0, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.008)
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
                # Smooth triangle-wave fold keeps UVs strictly inside tile without harsh wrap jumps
                fu = abs(((su % 2.0) + 2.0) % 2.0 - 1.0)
                fv = abs(((sv % 2.0) + 2.0) % 2.0 - 1.0)
                loop[uv_layer].uv = (u0 + fu * du, v0 + fv * dv)


def _rot_mat(rot_euler):
    return (
        Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )


class PartBuilder:
    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.80, metal=0.05, open_driver_facing=False):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = rough
        self.metal = metal
        self.open_driver_facing = open_driver_facing
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.0, segs=2, u_scale=1.6, v_scale=1.6, full_fit=False, sub=(0.0, 0.0, 1.0, 1.0)):
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        verts = res["verts"]
        vset = set(verts)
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

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, u_scale=2.0, v_scale=2.0, cap_ends=True):
        segs = max(24, int(segs))
        v0 = Vector(p0)
        v1 = Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-4:
            return
        mid = (v0 + v1) * 0.5
        z_axis = Vector((0.0, 0.0, 1.0))
        rot = z_axis.rotation_difference(diff.normalized()).to_matrix().to_4x4()
        mat = Matrix.Translation(mid) @ rot
        faces_before = set(self.bm.faces)
        bmesh.ops.create_cone(
            self.bm, cap_ends=cap_ends, cap_tris=True, segments=segs,
            radius1=radius, radius2=radius if r1 is None else r1,
            depth=length, matrix=mat,
        )
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        # Clean cylindrical UV mapping along tube axis (eliminates diagonal candy-cane banding!)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010)
        inv_mat = mat.inverted()
        for f in new_faces:
            for loop in f.loops:
                lp = inv_mat @ loop.vert.co
                ang = (math.atan2(lp.y, lp.x) + math.pi) / math.tau
                t_len = (lp.z / max(1e-4, length)) + 0.5
                fu = abs(((ang * 2.0) % 2.0) - 1.0)
                fv = max(0.0, min(1.0, t_len))
                loop[self.uv_layer].uv = (u0 + fu * du, v0_uv + fv * dv)

    def add_curved_tube(self, points, radius, tile, segs=24, cap_ends=True):
        """Sweeps a smooth >=24-segment circular tube along a polyline with mitered rings."""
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
                tang = t1 + t2
                tang = tang.normalized() if tang.length > 1e-5 else t2
            if prev_n is None:
                ref = up_ref if abs(tang.dot(up_ref)) < 0.92 else Vector((1.0, 0.0, 0.0))
                n = tang.cross(ref).normalized()
            else:
                n = (prev_n - tang * prev_n.dot(tang))
                n = n.normalized() if n.length > 1e-5 else tang.cross(Vector((0.0, 0.0, 1.0))).normalized()
            b = tang.cross(n).normalized()
            prev_n = n
            ring = []
            for j in range(segs):
                a = j * math.tau / segs
                p = pt + (n * math.cos(a) + b * math.sin(a)) * radius
                ring.append(self.bm.verts.new(p))
            rings.append(ring)

        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010)
        for k in range(len(rings) - 1):
            ra, rb = rings[k], rings[k + 1]
            va = k / float(len(rings) - 1)
            vb = (k + 1) / float(len(rings) - 1)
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

    def add_sphere(self, center, radius, tile, segs=24, rings=16, scale=(1.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces)

    def add_ring_bezel(self, center, outer_r, inner_r, depth, tile, rot_euler=(0.0, 0.0, 0.0), segs=32):
        """True 3D beveled cylindrical gauge bezel ring (facing -Z before rotation)."""
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        cham = min(0.0028, (outer_r - inner_r) * 0.42, depth * 0.35)
        mid_r = 0.5 * (outer_r + inner_r)
        # Cross-section profile (r, z) closed loop: front chamfered lip protruding toward -Z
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
            pts = [self.bm.verts.new(mat @ Vector((ca * r, sa * r, z))) for r, z in prof]
            rings.append(pts)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012)
        for i in range(segs):
            inext = (i + 1) % segs
            ua = abs(((i / float(segs)) * 2.0) - 1.0)
            ub = abs((((i + 1) / float(segs)) * 2.0) - 1.0)
            for k in range(n_p):
                kn = (k + 1) % n_p
                try:
                    f = self.bm.faces.new((rings[i][k], rings[inext][k], rings[inext][kn], rings[i][kn]))
                    va = k / float(n_p)
                    vb = (k + 1) / float(n_p)
                    f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                except ValueError:
                    pass

    def add_disc(self, center, radius, tile, sub=(0.0, 0.0, 1.0, 1.0), rot_euler=(0.0, 0.0, 0.0), segs=32):
        """Crisp 1:1 circular gauge dial face facing -Z (driver), exact sub-tile UV."""
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.002)
        vc = self.bm.verts.new(mat @ Vector((0.0, 0.0, 0.0)))
        ring = []
        uvs = []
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
        """Single flat driver-facing (-Z) quad mapped cleanly to sub-tile (u0,v0,u1,v1)."""
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.002)
        hw, hh = width * 0.5, height * 0.5
        # +hw (+X) = screen left (u0); -hw (-X) = screen right (u0+du); +hh = top (v0); -hh = bottom (v0+dv)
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

    def add_hollow_binnacle(self, center, inner_w, inner_h, depth, wall, tile, back_tile=None, segs=24, visor_overhang=0.045):
        """Genuine OPEN-FRONT arched instrument visor hood cavity (open toward -Z).
        `center` is the center of the open cavity in X/Y, with cavity front at z_front = center.z - depth*0.5
        and recessed solid gauge backplate at z_back = center.z + depth*0.5.
        """
        segs = max(24, int(segs))
        cx, cy, cz = center
        hw = inner_w * 0.5
        hh = inner_h * 0.5
        z_front_bot = cz - depth * 0.5
        z_front_top = cz - depth * 0.5 - visor_overhang  # sporty shaded brow overhang at top!
        z_back = cz + depth * 0.5

        # Build arch points from left-bottom -> left-side -> arched top -> right-side -> right-bottom
        inner_pts = []
        outer_pts = []
        arch_r = min(hw, hh * 0.85)
        side_h = max(0.01, inner_h - arch_r)
        # Left vertical side
        inner_pts.append((+hw, -hh))
        outer_pts.append((+hw + wall, -hh - wall * 0.35))
        # Curved top arch (from angle 0 = left/+X to angle pi = right/-X)
        y_arch_c = -hh + side_h
        for i in range(segs + 1):
            t = i / float(segs)
            ang = t * math.pi  # 0 -> pi
            ca, sa = math.cos(ang), math.sin(ang)
            ix = ca * hw
            iy = y_arch_c + sa * arch_r
            ox = ca * (hw + wall)
            oy = y_arch_c + sa * (arch_r + wall)
            inner_pts.append((ix, iy))
            outer_pts.append((ox, oy))
        # Right vertical side bottom
        inner_pts.append((-hw, -hh))
        outer_pts.append((-hw - wall, -hh - wall * 0.35))

        n = len(inner_pts)
        # Front ring (with gentle visor brow overhang at top) and rear ring
        v_in_f, v_out_f, v_in_b, v_out_b = [], [], [], []
        for (ix, iy), (ox, oy) in zip(inner_pts, outer_pts):
            top_frac = max(0.0, min(1.0, (iy + hh) / max(1e-4, inner_h)))
            zf = z_front_bot + (z_front_top - z_front_bot) * (top_frac ** 1.3)
            v_in_f.append(self.bm.verts.new(Vector((cx + ix, cy + iy, zf))))
            v_out_f.append(self.bm.verts.new(Vector((cx + ox, cy + oy, zf + 0.004))))
            v_in_b.append(self.bm.verts.new(Vector((cx + ix, cy + iy, z_back))))
            v_out_b.append(self.bm.verts.new(Vector((cx + ox, cy + oy, z_back + 0.015))))

        faces_hood = []
        for i in range(n - 1):
            # Front chamfered visor lip facing -Z
            faces_hood.append(self.bm.faces.new((v_out_f[i], v_in_f[i], v_in_f[i + 1], v_out_f[i + 1])))
            # Inner cavity ceiling/walls facing inward
            faces_hood.append(self.bm.faces.new((v_in_f[i], v_in_b[i], v_in_b[i + 1], v_in_f[i + 1])))
            # Outer sculpted shell facing outward
            faces_hood.append(self.bm.faces.new((v_out_b[i], v_out_f[i], v_out_f[i + 1], v_out_b[i + 1])))
            # Rear closure ring
            faces_hood.append(self.bm.faces.new((v_in_b[i], v_out_b[i], v_out_b[i + 1], v_in_b[i + 1])))

        # Bottom floor shelf of binnacle cavity
        faces_hood.append(self.bm.faces.new((v_in_f[-1], v_in_b[-1], v_in_b[0], v_in_f[0])))
        faces_hood.append(self.bm.faces.new((v_out_f[0], v_out_b[0], v_out_b[-1], v_out_f[-1])))
        faces_hood.append(self.bm.faces.new((v_out_f[-1], v_in_f[-1], v_in_f[0], v_out_f[0])))

        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.2, v_scale=2.2, face_filter=faces_hood)

        # Recessed matte-black solid gauge backplate at z_back (behind dials!)
        bt = back_tile if back_tile is not None else T_TRIM
        self.add_box((cx, cy, z_back + 0.008), (inner_w + wall * 1.4, inner_h + wall * 0.8, 0.016), bt, bevel=0.003, segs=1, u_scale=2.0, v_scale=2.0)

    def add_sculpted_mirror_housing(self, center, w, h, depth, yaw_deg, tile_shell, tile_bezel=T_TRIM, bullet=False, segs=28):
        """Hollowed 3D aerodynamic side/center mirror shell rotated by `yaw_deg` with recessed bezel cavity.
        Live mirror quad sits at local z = -depth*0.5 + 0.003 (3 mm inside rim lip, 5 mm proud of cavity backplate).
        """
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        hw, hh = w * 0.5, h * 0.5
        rim_t = 0.0075
        z_front = -depth * 0.5
        z_cavity = z_front + 0.0085
        z_rear = +depth * 0.5

        def _contour_pt(a, rx, ry, power):
            ca, sa = math.cos(a), math.sin(a)
            sx = 1.0 if ca >= 0 else -1.0
            sy = 1.0 if sa >= 0 else -1.0
            return sx * (abs(ca) ** power) * rx, sy * (abs(sa) ** power) * ry

        # Classic bullet mirror uses smooth elliptical/round contour (power=1.0); aero WRC uses superellipse (power=0.58)
        pwr = 1.0 if bullet else 0.58
        in_f, out_f, in_c, mid_r, tail_r = [], [], [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _contour_pt(a, hw, hh, pwr)
            ox, oy = _contour_pt(a, hw + rim_t, hh + rim_t, pwr)
            mx, my = _contour_pt(a, (hw + rim_t) * (0.86 if bullet else 0.94), (hh + rim_t) * (0.86 if bullet else 0.94), pwr)
            tx, ty = _contour_pt(a, (hw + rim_t) * (0.42 if bullet else 0.70), (hh + rim_t) * (0.42 if bullet else 0.68), pwr)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.002))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.98, iy * 0.98, z_cavity))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.56))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_back_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cavity + 0.002)))
        v_nose_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + (0.018 if bullet else 0.008))))

        bezel_faces, shell_faces = [], []
        for i in range(segs):
            inext = (i + 1) % segs
            # Front bezel rim & inner recessed cavity wall
            bezel_faces.append(self.bm.faces.new((out_f[i], in_f[i], in_f[inext], out_f[inext])))
            bezel_faces.append(self.bm.faces.new((in_f[i], in_c[i], in_c[inext], in_f[inext])))
            bezel_faces.append(self.bm.faces.new((in_c[i], v_back_c, in_c[inext])))
            # Aerodynamic tapered outer shell
            shell_faces.append(self.bm.faces.new((mid_r[i], out_f[i], out_f[inext], mid_r[inext])))
            shell_faces.append(self.bm.faces.new((tail_r[i], mid_r[i], mid_r[inext], tail_r[inext])))
            shell_faces.append(self.bm.faces.new((tail_r[i], tail_r[inext], v_nose_c)))

        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile_bezel, u_scale=2.5, v_scale=2.5, face_filter=bezel_faces)
        _uv_tile(self.bm, self.uv_layer, tile_shell, u_scale=2.0, v_scale=2.0, face_filter=shell_faces)

    def add_mirror_backing_cup(self, center, rx, ry, yaw_deg, depth=0.022, rim_t=0.006, round_power=0.72, tile=T_TRIM, segs=24):
        """Opaque sculpted dark backing cup & slim bezel behind a native mirror pane (stops track/sky bleed-through!)."""
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")

        def _cpt(a, ax, ay):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** round_power, ca) * ax, math.copysign(abs(sa) ** round_power, sa) * ay

        r_in_f, r_out_f, r_out_b = [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _cpt(a, rx * 0.99, ry * 0.99)
            ox, oy = _cpt(a, rx + rim_t, ry + rim_t)
            r_in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, 0.0025))))
            r_out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, 0.000))))
            r_out_b.append(self.bm.verts.new(mat @ Vector((ox * 0.90, oy * 0.90, depth))))
        vc_b = self.bm.verts.new(mat @ Vector((0.0, 0.0, depth + 0.003)))
        vc_f = self.bm.verts.new(mat @ Vector((0.0, 0.0, 0.004)))
        faces = []
        for i in range(segs):
            inext = (i + 1) % segs
            faces.append(self.bm.faces.new((r_out_f[i], r_in_f[i], r_in_f[inext], r_out_f[inext])))
            faces.append(self.bm.faces.new((r_in_f[i], vc_f, r_in_f[inext])))
            faces.append(self.bm.faces.new((r_out_b[i], r_out_f[i], r_out_f[inext], r_out_b[inext])))
            faces.append(self.bm.faces.new((r_out_b[i], r_out_b[inext], vc_b)))
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.5, v_scale=2.5, face_filter=faces)

    def add_mirror_sail_wedge(self, sg, x_inner, y_base, z_front, z_back, h_top, thick=0.016, tile=T_TRIM):
        """Slim beveled triangular door-corner mirror sail wedge (replaces boxy freestanding brick!)."""
        # 3 triangle corners in YZ plane extruded cleanly in X by `thick`
        x0 = sg * x_inner
        x1 = sg * (x_inner + thick)
        p_in = [
            Vector((x0, y_base, z_back)),
            Vector((x0, y_base, z_front)),
            Vector((x0, y_base + h_top, z_front - 0.018)),
        ]
        p_out = [
            Vector((x1, y_base + 0.004, z_back + 0.006)),
            Vector((x1, y_base + 0.004, z_front - 0.006)),
            Vector((x1, y_base + h_top - 0.006, z_front - 0.022)),
        ]
        vi = [self.bm.verts.new(p) for p in p_in]
        vo = [self.bm.verts.new(p) for p in p_out]
        faces_before = set(self.bm.faces)
        if sg > 0:
            self.bm.faces.new((vi[0], vi[1], vi[2]))
            self.bm.faces.new((vo[2], vo[1], vo[0]))
            for k in range(3):
                kn = (k + 1) % 3
                self.bm.faces.new((vi[k], vo[k], vo[kn], vi[kn]))
        else:
            self.bm.faces.new((vi[2], vi[1], vi[0]))
            self.bm.faces.new((vo[0], vo[1], vo[2]))
            for k in range(3):
                kn = (k + 1) % 3
                self.bm.faces.new((vi[kn], vo[kn], vo[k], vi[k]))
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.5, v_scale=2.5, face_filter=new_faces)

    def add_pleated_boot(self, base_center, top_center, r_base, r_top, tile, folds=5, segs=24):
        """Multi-fold rubber/leather pleated gearshift gaiter boot (>=24 segs)."""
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
        """Physical 3D motorsport toggle switch with hex collar, metallic bat lever, and optional red flip guard."""
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        # Mounting nut & threaded bushing (protruding in local -Z)
        p_base = mat @ Vector((0.0, 0.0, 0.001))
        p_nut = mat @ Vector((0.0, 0.0, -0.0045))
        self.add_tube(p_base, p_nut, 0.0052, T_ALU, segs=24, r1=0.0046)
        # Angled metal toggle bat
        dy_tip = 0.006 if flipped_up else -0.006
        p_tip = mat @ Vector((0.0, dy_tip, -0.017))
        self.add_tube(p_nut, p_tip, 0.0020, T_ALU, segs=24, r1=0.0026)
        self.add_sphere(p_tip, 0.0026, T_ALU, segs=24, rings=12)
        if guarded:
            # Red safety flip-up switch cover
            g_c = mat @ Vector((0.0, 0.010, -0.013))
            self.add_box(g_c, (0.011, 0.018, 0.010), T_HARNESS, rot_euler=(rot_euler[0] + 0.55, rot_euler[1], rot_euler[2]), bevel=0.0015, segs=1)

    def add_rotary_knob(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.010, depth=0.012, tile=T_TRIM):
        """Physical 3D knurled motorsport rotary encoder knob (>=24 segs)."""
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p0 = mat @ Vector((0.0, 0.0, 0.001))
        p1 = mat @ Vector((0.0, 0.0, -depth))
        self.add_tube(p0, p1, radius, tile, segs=24, r1=radius * 0.90)
        p_cap = mat @ Vector((0.0, 0.0, -depth - 0.0015))
        self.add_tube(p1, p_cap, radius * 0.72, T_ALU, segs=24)

    def add_torus_rim(self, center, major_r, minor_r, tile, major_segs=48, minor_segs=24, flat_bottom=False, thumb_grips=True, local_mat=None):
        """Smooth >=48x24 steering wheel rim with CLEAN SPLIT UV SEAM at 6 o'clock (ZERO yellow wrap bleed!)."""
        major_segs = max(36, int(major_segs))
        minor_segs = max(24, int(minor_segs))
        cx, cy, cz = center
        xform = local_mat if local_mat is not None else Matrix.Identity(4)

        # Generate major_segs + 1 rings from t = -pi/2 (6 o'clock) to +3*pi/2 (6 o'clock) — SPLIT UV SEAM!
        ring_verts = []
        for i in range(major_segs + 1):
            frac = float(i) / major_segs  # 0.0 at 6 o'clock -> 0.5 at 12 o'clock -> 1.0 at 6 o'clock
            t = -math.pi * 0.5 + frac * math.tau
            ca, sa = math.cos(t), math.sin(t)
            rx = ca * major_r
            ry = sa * major_r
            if flat_bottom and ry < -major_r * 0.72:
                ry = -major_r * 0.72
            # Subtle ergonomic thumb bolsters at 10 o'clock (t≈5pi/6) and 2 o'clock (t≈pi/6)
            r_loc = minor_r
            if thumb_grips:
                d_10 = abs(math.atan2(math.sin(t - math.radians(152)), math.cos(t - math.radians(152))))
                d_02 = abs(math.atan2(math.sin(t - math.radians(28)), math.cos(t - math.radians(28))))
                bump = max(0.0, 1.0 - min(d_10, d_02) / 0.24)
                r_loc = minor_r * (1.0 + 0.14 * bump * bump)
            rad_dir = Vector((ca, sa, 0.0))
            pts = []
            for j in range(minor_segs):
                p = float(j) / minor_segs * math.tau
                # Slightly oval ergonomic grip cross-section (thicker in Z depth)
                off = rad_dir * (math.cos(p) * r_loc * 0.94) + Vector((0.0, 0.0, math.sin(p) * r_loc * 1.08))
                pts.append(self.bm.verts.new(xform @ (Vector((cx + rx, cy + ry, cz)) + off)))
            ring_verts.append((frac, pts))

        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010)
        # Map frac ∈ [0..1] cleanly to U without ever wrapping backwards across 0.5:
        # 12 o'clock is at frac=0.5 -> u=0.5 (yellow stripe in T_WHEEL_SUEDE occupies [0.455..0.545], i.e. ±16° around top!)
        def _u_from_frac(fr):
            # Stretch center smoothly so yellow stripe covers crisp ~14° at 12 o'clock and outer 80% stays pure dark suede
            d = fr - 0.5
            return max(0.0, min(1.0, 0.5 + d * 1.55))

        for i in range(major_segs):
            fr_a, r_a = ring_verts[i]
            fr_b, r_b = ring_verts[i + 1]
            ua = _u_from_frac(fr_a)
            ub = _u_from_frac(fr_b)
            for j in range(minor_segs):
                jn = (j + 1) % minor_segs
                try:
                    f = self.bm.faces.new((r_a[j], r_b[j], r_b[jn], r_a[jn]))
                    va = abs(((j / float(minor_segs)) * 2.0) - 1.0)
                    vb = abs((((j + 1) / float(minor_segs)) * 2.0) - 1.0)
                    f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                except ValueError:
                    pass

    def transform_all(self, mat):
        """Applies a 4x4 matrix transform to every vertex currently in this PartBuilder."""
        bmesh.ops.transform(self.bm, matrix=mat, verts=self.bm.verts)

    def finalize_to_arrays(self):
        if self.open_driver_facing or self.rolle.startswith("spiegel_"):
            # Single-sided open quads/discs: NEVER run recalc_face_normals (which flips open sheets randomly!).
            # Explicitly guarantee every face normal points rearward toward driver (-Z).
            self.bm.normal_update()
            for f in self.bm.faces:
                if f.normal.z > 0.0:
                    f.normal_flip()
            self.bm.normal_update()
        else:
            bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
            # Split sharp edges (>58 deg) so >=24-seg cylinders & bevels stay butter-smooth while 90° edges stay crisp!
            sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(58.0)]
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
        return verts_out, idx_out


def _add_live_mirror(pb, cx, cy, cz, w, h, yaw_deg=0.0, round_power=0.0, segs=24):
    """Adds a driver-facing live 3D mirror mesh with guaranteed -Z normal (∓sin(yaw), 0, -cos(yaw)).
    When round_power > 0 (e.g. 0.65 rounded-rect or 1.0 ellipse), builds a smooth contoured mirror pane
    matching rounded/bullet/native mirror shells with zero protruding square corners!
    """
    hw, hh = w * 0.5, h * 0.5
    ang = math.radians(yaw_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    if round_power <= 0.0:
        coords = [(hw, -hh, 0.0, 0.0), (-hw, -hh, 1.0, 0.0), (-hw, hh, 1.0, 1.0), (hw, hh, 0.0, 1.0)]
        vs = [pb.bm.verts.new(Vector((cx + lx * ca, cy + ly, cz - lx * sa))) for lx, ly, _, _ in coords]
        f = pb.bm.faces.new(vs)
        for loop, (_, _, u, v) in zip(f.loops, coords):
            loop[pb.uv_layer].uv = (u, v)
        return

    vc = pb.bm.verts.new(Vector((cx, cy, cz)))
    ring = []
    uvs = []
    for i in range(segs):
        a = i * math.tau / segs
        c_a, s_a = math.cos(a), math.sin(a)
        sx = 1.0 if c_a >= 0 else -1.0
        sy = 1.0 if s_a >= 0 else -1.0
        # Counter-clockwise looking from -Z -> cross product faces -Z!
        lx = -sx * (abs(c_a) ** round_power) * hw
        ly = sy * (abs(s_a) ** round_power) * hh
        ring.append(pb.bm.verts.new(Vector((cx + lx * ca, cy + ly, cz - lx * sa))))
        u = 0.5 - lx / max(1e-5, w)
        v = 0.5 + ly / max(1e-5, h)
        uvs.append((max(0.0, min(1.0, u)), max(0.0, min(1.0, v))))
    for i in range(segs):
        inext = (i + 1) % segs
        f = pb.bm.faces.new((vc, ring[i], ring[inext]))
        f.loops[0][pb.uv_layer].uv = (0.5, 0.5)
        f.loops[1][pb.uv_layer].uv = uvs[i]
        f.loops[2][pb.uv_layer].uv = uvs[inext]


def _build_bucket_seat(pb_seat, pb_harness, sx, y_floor, z_seat, w_seat=0.40, h_back=0.66):
    # Seat rails / anodized side brackets
    pb_seat.add_box((sx - w_seat * 0.38, y_floor + 0.04, z_seat + 0.03), (0.038, 0.07, 0.36), T_TRIM, bevel=0.005, segs=1)
    pb_seat.add_box((sx + w_seat * 0.38, y_floor + 0.04, z_seat + 0.03), (0.038, 0.07, 0.36), T_TRIM, bevel=0.005, segs=1)
    # Cushion base + contoured thigh bolsters
    pb_seat.add_box((sx, y_floor + 0.11, z_seat + 0.06), (w_seat * 0.88, 0.08, 0.42), T_LEATHER, bevel=0.025, segs=2)
    pb_seat.add_box((sx - w_seat * 0.44, y_floor + 0.17, z_seat + 0.06), (0.09, 0.13, 0.44), T_LEATHER, bevel=0.025, segs=2)
    pb_seat.add_box((sx + w_seat * 0.44, y_floor + 0.17, z_seat + 0.06), (0.09, 0.13, 0.44), T_LEATHER, bevel=0.025, segs=2)
    # Reclined backrest shell + perforated leather center
    tilt = math.radians(-16.0)
    z_bk = z_seat - 0.18
    y_bk = y_floor + 0.12 + h_back * 0.48
    pb_seat.add_box((sx, y_bk, z_bk - 0.035), (w_seat * 0.90, h_back, 0.05), T_SEAT_SHELL, rot_euler=(tilt, 0.0, 0.0), bevel=0.018, segs=2)
    pb_seat.add_box((sx, y_bk, z_bk + 0.005), (w_seat * 0.72, h_back * 0.92, 0.05), T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.016, segs=2)
    # Side torso & HANS head bolsters
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * w_seat * 0.42, y_bk - 0.06, z_bk + 0.08), (0.085, h_back * 0.56, 0.17), T_LEATHER, rot_euler=(tilt, sg * 0.22, 0.0), bevel=0.02, segs=2)
        pb_seat.add_box((sx + sg * w_seat * 0.36, y_bk + h_back * 0.34, z_bk + 0.09), (0.075, h_back * 0.24, 0.20), T_ALCANTARA, rot_euler=(tilt, sg * 0.18, 0.0), bevel=0.02, segs=2)
    # Red 4/6-point harness straps
    for sg in (-1.0, 1.0):
        pb_harness.add_box((sx + sg * 0.095, y_bk + 0.03, z_bk + 0.045), (0.060, h_back * 0.68, 0.014), T_HARNESS, rot_euler=(tilt, 0.0, 0.0), bevel=0.003, segs=1)
        pb_harness.add_box((sx + sg * 0.11, y_floor + 0.155, z_seat + 0.06), (0.060, 0.014, 0.28), T_HARNESS, bevel=0.003, segs=1)


def _build_steering_wheel_part(pivot, style, radius=0.156, tilt_deg=20.0, rim_tile=None, spoke_tile=None, has_yellow_band=True):
    """Build AAA rotatable steering wheel PRE-TILTED by `+tilt_deg` around `pivot` so runtime
    `vfT(p)*vfRx(+tilt)*vfRz(a)*vfRx(-tilt)*vfT(-p)` rotates strictly in-plane with ZERO wobble!
    """
    pb = PartBuilder("INT_VR_SteerWheel", gruppe="lenkrad", rolle="cockpit", rough=0.68, metal=0.22)

    if style == "f1":
        px, py, pz = pivot
        pb.add_box((px, py, pz), (0.19, 0.105, 0.028), T_CARBON, bevel=0.008, segs=2)
        pb.add_box((px, py + 0.012, pz - 0.0155), (0.12, 0.068, 0.006), T_F1_WHEEL, full_fit=True)
        for sg in (-1.0, 1.0):
            pb.add_tube((px + sg * 0.115, py - 0.055, pz), (px + sg * 0.125, py + 0.055, pz), 0.020, T_WHEEL_SUEDE, segs=24)
            pb.add_box((px + sg * 0.095, py + 0.055, pz), (0.048, 0.020, 0.020), T_CARBON, bevel=0.005, segs=2)
            pb.add_box((px + sg * 0.095, py - 0.055, pz), (0.048, 0.020, 0.020), T_CARBON, bevel=0.005, segs=2)
            pb.add_box((px + sg * 0.072, py + 0.015, pz + 0.026), (0.045, 0.022, 0.005), T_ALU, bevel=0.002, segs=1)
            pb.add_box((px + sg * 0.058, py - 0.032, pz + 0.026), (0.038, 0.018, 0.005), T_ALU, bevel=0.002, segs=1)
        return pb

    if style == "gt":
        # Build in local wheel frame (origin = pivot), then pre-tilt + translate
        pb.add_torus_rim((0.0, 0.0, 0.0), radius, 0.0185, T_WHEEL_SUEDE, major_segs=48, minor_segs=24, flat_bottom=True)
        pb.add_box((0.0, 0.0, 0.006), (0.145, 0.092, 0.024), T_CARBON, bevel=0.008, segs=2)
        pb.add_box((0.0, 0.01, -0.008), (0.095, 0.052, 0.005), T_F1_WHEEL, full_fit=True)
        for sg in (-1.0, 1.0):
            pb.add_box((sg * 0.102, 0.0, 0.008), (0.072, 0.028, 0.012), T_CARBON, bevel=0.004, segs=2)
            pb.add_box((sg * 0.092, 0.015, 0.032), (0.034, 0.070, 0.006), T_ALU, bevel=0.002, segs=1)
        pb.add_box((0.0, -radius * 0.36, 0.008), (0.032, radius * 0.62, 0.012), T_CARBON, bevel=0.004, segs=2)
        xform = Matrix.Translation(Vector(pivot)) @ Matrix.Rotation(math.radians(tilt_deg), 4, "X")
        pb.transform_all(xform)
        return pb

    # ---- AAA Film-Reference 3-Spoke Dished Rally Wheel (built at origin, then pre-tilted by +tilt_deg!) ----
    # Rim tile: T_WOOD (Mini), T_LEATHER (Fulvia / classic leather), or T_WHEEL_SUEDE (yellow 12-o'clock rally)
    r_tile = rim_tile if rim_tile is not None else (T_WOOD if style == "classic_wood" else (T_WHEEL_SUEDE if has_yellow_band else T_LEATHER))
    s_tile = spoke_tile if spoke_tile is not None else (T_ALU if style in ("classic_wood", "classic_silver") else T_TRIM)
    is_wood = (r_tile == T_WOOD)

    # 1. Smooth 48x24 torus rim with split 6-o'clock UV seam (zero yellow bleed!)
    pb.add_torus_rim(
        (0.0, 0.0, 0.0), radius, 0.0165 if is_wood else 0.0182, r_tile,
        major_segs=48, minor_segs=24, flat_bottom=False, thumb_grips=(not is_wood),
    )

    # Deep-dish offset (+Z toward steering column)
    dish_z = 0.048

    # 2. Sculpted, chamfered 3-spoke anodized/brushed aluminum dish angled slightly downward
    #    (-14° left, -166° right, -90° bottom -> wide unobstructed upper arch for gauges!)
    spoke_angles_deg = (194.0, -14.0, -90.0)  # in XY plane: 0° = +X (left), 180° = -X (right), -90° = -Y (bottom)
    for ang_d in spoke_angles_deg:
        ang = math.radians(ang_d)
        dir_xy = Vector((math.cos(ang), math.sin(ang), 0.0))
        perp_xy = Vector((-math.sin(ang), math.cos(ang), 0.0))
        # Tapered dish spoke built from 2 beveled structural segments (inner hub flare -> outer rim grip pad)
        r_in = 0.036
        r_mid = radius * 0.56
        r_out = radius - 0.010
        p_in = dir_xy * r_in + Vector((0.0, 0.0, dish_z))
        p_mid = dir_xy * r_mid + Vector((0.0, 0.0, dish_z * 0.42))
        p_out = dir_xy * r_out + Vector((0.0, 0.0, 0.002))

        for pa, pb_pt, w_a, w_b in ((p_in, p_mid, 0.034, 0.028), (p_mid, p_out, 0.028, 0.022)):
            seg_v = pb_pt - pa
            seg_l = seg_v.length
            seg_c = (pa + pb_pt) * 0.5
            # Build oriented beveled flat spoke blade along seg_v with width along perp_xy
            tang = seg_v.normalized()
            norm = tang.cross(perp_xy).normalized()
            rot_m = Matrix((
                (tang.x, perp_xy.x, norm.x, 0.0),
                (tang.y, perp_xy.y, norm.y, 0.0),
                (tang.z, perp_xy.z, norm.z, 0.0),
                (0.0, 0.0, 0.0, 1.0),
            ))
            # Create beveled spoke plate directly via transform
            tmp_m = Matrix.Translation(seg_c) @ rot_m @ Matrix.Diagonal((seg_l + 0.006, 0.5 * (w_a + w_b), 0.0065, 1.0))
            res = bmesh.ops.create_cube(pb.bm, size=1.0, matrix=tmp_m)
            vset = set(res["verts"])
            edges = [e for e in pb.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            faces_before = set(pb.bm.faces)
            bres = bmesh.ops.bevel(pb.bm, geom=edges, offset=0.0020, offset_type="OFFSET", segments=2, profile=0.55, affect="EDGES", clamp_overlap=True)
            for v in bres.get("verts", []):
                vset.add(v)
            new_faces = [f for f in pb.bm.faces if f not in faces_before or all(v in vset for v in f.verts)]
            pb.bm.normal_update()
            _uv_tile(pb.bm, pb.uv_layer, s_tile, u_scale=4.0, v_scale=4.0, face_filter=new_faces)

        # Motorsport lightening-hole recessed accents (3 circular machined cutouts per spoke!)
        for frac, hr in ((0.42, 0.0068), (0.62, 0.0058), (0.79, 0.0048)):
            hp = p_in.lerp(p_out, frac)
            seg_n = (p_out - p_in).normalized().cross(perp_xy).normalized()
            if seg_n.z > 0:
                seg_n = -seg_n
            pb.add_tube(hp + seg_n * 0.0036, hp - seg_n * 0.0036, hr, T_TRIM if s_tile == T_ALU else T_ALU, segs=24)

        # Rim wrap-around grip cuff where spoke meets wheel rim
        cuff_p = dir_xy * (radius - 0.004)
        pb.add_tube(cuff_p - perp_xy * 0.015, cuff_p + perp_xy * 0.015, 0.0192 if not is_wood else 0.0175, T_TRIM if not is_wood else T_ALU, segs=24)

    # 3. Multi-layered >=32-segment center hub boss, bolt ring, 6 recessed Allen hex bolts & horn button!
    # Rear collapsible boss cone extending into column shroud
    pb.add_tube((0.0, 0.0, dish_z + 0.004), (0.0, 0.0, dish_z + 0.044), 0.042, T_TRIM, segs=32, r1=0.046)
    # Center spoke mounting flange disc
    pb.add_tube((0.0, 0.0, dish_z - 0.004), (0.0, 0.0, dish_z + 0.006), 0.043, s_tile, segs=32)
    # Chamfered outer bolt-circle collar ring
    pb.add_ring_bezel((0.0, 0.0, dish_z - 0.006), 0.039, 0.023, 0.008, T_TRIM, segs=32)
    # 6 individual 3D machined Allen hex bolts around bolt circle (r = 0.031 m)
    bolt_tile = T_ALU if s_tile != T_ALU else T_TRIM
    for k in range(6):
        ba = math.radians(30.0 + k * 60.0)
        bx, by = math.cos(ba) * 0.031, math.sin(ba) * 0.031
        pb.add_tube((bx, by, dish_z - 0.0115), (bx, by, dish_z - 0.004), 0.0032, bolt_tile, segs=24)
    # Recessed center horn button + metallic accent bezel ring (clean solid center pip, zero stray stripe!)
    pb.add_ring_bezel((0.0, 0.0, dish_z - 0.010), 0.0235, 0.0195, 0.006, T_ALU, segs=32)
    pb.add_tube((0.0, 0.0, dish_z - 0.0125), (0.0, 0.0, dish_z - 0.005), 0.0192, T_TRIM, segs=32, r1=0.0198)
    pb.add_tube((0.0, 0.0, dish_z - 0.0135), (0.0, 0.0, dish_z - 0.0115), 0.0072, T_HARNESS if has_yellow_band else T_ALU, segs=24)
    # Note: ZERO asymmetric lone right-side 8-vertex grey box paddle!

    # 4. Pre-tilt entire steering wheel mesh by `+tilt_deg` around X and translate to `pivot`!
    xform = Matrix.Translation(Vector(pivot)) @ Matrix.Rotation(math.radians(tilt_deg), 4, "X")
    pb.transform_all(xform)
    return pb


def _build_rally_interior(car_id, hull, style, pres_cfg=None):
    """Builds film-reference AAA cockpit for all 20 Rally cars (`VR_RALLY_20`), anchored to ACTUAL final vr_eye."""
    pres_cfg = pres_cfg or {}
    native_cfg = NATIVE_MIRROR_CARS.get(car_id)
    is_native_shell = native_cfg is not None
    is_wood = car_id in WOOD_ACCENT_RALLY
    is_classic_black = car_id in CLASSIC_BLACK_RALLY
    is_classic_era = is_wood or is_classic_black
    is_group_b = (car_id in RALLY_GROUP_B) and (car_id != "rally_stratos")
    is_wrc = (car_id in RALLY_WRC)
    is_porsche = (car_id == "rally_porsche911")
    is_stratos = (car_id == "rally_stratos")
    has_bullet_mirror = car_id in BULLET_MIRROR_RALLY
    has_classic_stalk = car_id in CLASSIC_STALK_MIRROR_RALLY
    has_chrome_mirror = car_id in CHROME_MIRROR_RALLY
    has_silver_spokes = car_id in SILVER_SPOKE_RALLY

    cw = native_cfg["cw"] if is_native_shell else hull["cw"]
    dx = native_cfg["dx"] if is_native_shell else min(cw * 0.45, max(0.265, cw * 0.435))
    yf = hull["y_floor"]
    yr = hull["y_roof"]
    y_hdr = native_cfg["y_hdr"] if (is_native_shell and "y_hdr" in native_cfg) else hull["y_hdr"]
    z_hdr = native_cfg["z_hdr"] if (is_native_shell and "z_hdr" in native_cfg) else hull["z_hdr"]
    y_roof_under = hull.get("y_roof_under", y_hdr)
    y_ws_base = hull["y_ws_base"]
    z_ws_base = hull["z_ws_base"]
    roof_hw = hull["roof_hw"]
    half_w = hull["half_w"]
    zr = hull["z_rear"]

    # Anchor y_hdr_eff cleanly inside/below exterior roof underside so painted roof skin NEVER hangs below interior headliner!
    if is_stratos:
        y_hdr_eff = min(y_hdr + 0.012, y_roof_under - 0.006)
    elif not is_native_shell:
        y_hdr_eff = min(y_hdr, y_roof_under - 0.004)
    else:
        y_hdr_eff = y_hdr
    yr_eff = max(yr, y_hdr_eff + 0.018)

    # ---- 1. Ergonomic Cockpit Layout Anchored to ACTUAL Preserved Final vr_eye & sw_pivot ----
    sw_r = 0.152
    tilt_deg = float(pres_cfg.get("tilt_deg", 20.0))
    if pres_cfg.get("vr_eye") is not None:
        x_eye, y_eye, z_eye = [float(v) for v in pres_cfg["vr_eye"]]
        dx = x_eye
    elif is_native_shell:
        x_eye = dx
        y_eye = native_cfg["y_eye"]
        z_eye = native_cfg["z_eye"]
    else:
        x_eye = dx
        y_eye = min(y_hdr_eff - 0.155, max(yf + 0.56, y_ws_base + 0.115))
        if y_ws_base < 0.72:
            y_eye = min(y_hdr_eff - 0.145, y_ws_base + 0.120)
        z_gauge_target = z_ws_base - 0.135
        z_eye = (z_gauge_target - 0.205) - 0.515

    # On rally_stratos, nudge vr_eye[1] down -0.018 m (0.8516 -> 0.8336, idempotent!)
    if is_stratos and y_eye > 0.840:
        y_eye = round(y_eye - 0.018, 4)

    if pres_cfg.get("sw_pivot") is not None:
        sw_x, sw_y, sw_z = [float(v) for v in pres_cfg["sw_pivot"]]
    elif is_native_shell:
        sw_x, sw_z = dx, native_cfg["sw_z"]
        sw_y = y_eye - 0.156
    else:
        sw_x = dx
        sw_z = (z_ws_base - 0.135) - 0.205
        sw_y = y_eye - 0.156

    cam_fov = float(pres_cfg.get("cockpitFov") or 66.0)
    cam_neig = float(pres_cfg.get("cockpitNeig") if pres_cfg.get("cockpitNeig") is not None else 2.58)

    dash_top = sw_y + 0.044
    z_gauge = sw_z + 0.205
    z_dash_front = z_gauge - 0.032
    z_seat = z_eye - 0.060
    sw_pivot = (sw_x, sw_y, sw_z)
    vr_eye = (dx, y_eye, z_eye)

    def _ndc_xy(px, py, pz):
        dx_ = px - vr_eye[0]
        dy_ = py - vr_eye[1]
        dz_ = pz - vr_eye[2]
        pr = math.radians(cam_neig)
        zc_ = -dy_ * math.sin(pr) + dz_ * math.cos(pr)
        yc_ = dy_ * math.cos(pr) + dz_ * math.sin(pr)
        xc_ = -dx_
        ty_ = math.tan(math.radians(cam_fov) * 0.5)
        tx_ = ty_ * (16.0 / 9.0)
        if zc_ <= 0.02:
            return (99.0, 99.0)
        return (xc_ / (zc_ * tx_), yc_ / (zc_ * ty_))

    # ---- 2. Part Builders ----
    pb_dash = PartBuilder("INT_VR_Dash", rough=0.88 if not is_wood else 0.48, metal=0.05 if not is_wood else 0.12)
    pb_console = PartBuilder("INT_VR_Console", rough=0.46, metal=0.18)
    pb_gauge = PartBuilder("INT_VR_Gauges", rolle="cockpit_emissive", rough=0.16, metal=0.05, open_driver_facing=True)
    pb_shift = PartBuilder("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.12, metal=0.0, open_driver_facing=True)
    pb_controls = PartBuilder("INT_VR_Controls", rough=0.34, metal=0.68)
    pb_seats = PartBuilder("INT_VR_Seats", rough=0.78, metal=0.04)
    pb_harness = PartBuilder("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = PartBuilder("INT_VR_RollCage", rough=0.36, metal=0.66)
    pb_cabin = PartBuilder("INT_VR_Cabin", rough=0.86, metal=0.04)
    pb_mirror_l = PartBuilder("INT_VR_Spiegel_L", gruppe="fest", rolle="spiegel_l", rough=0.05, metal=0.9, open_driver_facing=True)
    pb_mirror_r = PartBuilder("INT_VR_Spiegel_R", gruppe="fest", rolle="spiegel_r", rough=0.05, metal=0.9, open_driver_facing=True)
    pb_mirror_m = PartBuilder("INT_VR_Spiegel_M", gruppe="fest", rolle="spiegel_m", rough=0.05, metal=0.9, open_driver_facing=True)

    sp_meta = {}

    # ---- 3. Cabin Tub, Footwell Firewall Sealing, Sculpted Door Cards & Roof Headliner ----
    # Pull firewall safely aft of front wheel arches so exterior arches never poke into footwells
    z_fw = min(z_ws_base + 0.04, z_gauge + 0.22)
    z_cowl_fwd = max(z_ws_base + 0.08, z_fw + 0.04)
    cabin_z_min = min(zr, z_seat - 0.36)

    # Dark floor pan + side sill rockers
    pb_cabin.add_box((0.0, yf, 0.5 * (cabin_z_min + z_fw)), (cw * 2.04, 0.038, (z_fw - cabin_z_min) + 0.16), T_FLOOR, u_scale=2.4, v_scale=2.4)
    # Sealed front footwell bulkhead & sloped toe-board
    pb_cabin.add_box((0.0, 0.5 * (yf + dash_top), z_fw), (cw * 2.04, (dash_top - yf) + 0.06, 0.045), T_TRIM, u_scale=2.0, v_scale=2.0)
    # Rear firewall behind bucket seats
    pb_cabin.add_box((0.0, yf + (yr - yf) * 0.44, cabin_z_min - 0.02), (cw * 1.94, (yr - yf) * 0.84, 0.045), T_TRIM, u_scale=2.0, v_scale=2.0)

    # Sculpted Door Cards + Raised Beltline Weatherstrip Sills (seals ALL snow/dirt/grass beltline leaks!)
    y_uvrcut = max(0.55, y_eye - 0.30)
    if is_native_shell:
        y_door_top = native_cfg["y_door_top"]
    else:
        y_door_top = max(dash_top + 0.015, y_ws_base + 0.015, y_uvrcut + 0.035)
        if is_stratos:
            y_door_top += 0.016
    door_h = max(0.36, y_door_top - yf)
    door_z_max = z_cowl_fwd if not is_native_shell else (z_ws_base - 0.04)
    door_len = door_z_max - cabin_z_min
    door_zc = 0.5 * (cabin_z_min + door_z_max)
    door_tile = T_CARBON if is_wrc else T_FLOOR

    for sg in (-1.0, 1.0):
        # Main inner door card panel
        pb_cabin.add_box((sg * (cw + 0.008), yf + door_h * 0.5, door_zc), (0.058, door_h + 0.03, door_len), door_tile, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)
        # Sculpted upper door sill / rubber window weatherstrip cap sealing cleanly up to window glass
        pb_cabin.add_box((sg * (cw + 0.002), y_door_top, door_zc), (0.072, 0.034, door_len + 0.02), T_TRIM, bevel=0.010, segs=2, u_scale=2.0, v_scale=2.0)
        # Forward kick-panel / A-pillar corner cowl seal gusset (seals footwell & dash corners completely!)
        pb_cabin.add_box((sg * (cw - 0.015), yf + door_h * 0.50, z_fw - 0.03), (0.115, door_h + 0.05, 0.22), T_TRIM, bevel=0.008, segs=1)
        # Contoured armrest bolster & red fabric door pull strap
        pb_cabin.add_box((sg * (cw - 0.032), yf + door_h * 0.56, z_seat + 0.24), (0.044, 0.050, 0.34), T_LEATHER, bevel=0.012, segs=2)
        pb_harness.add_box((sg * (cw - 0.026), yf + door_h * 0.42, z_seat + 0.30), (0.012, 0.125, 0.032), T_HARNESS, bevel=0.002, segs=1)

    # ---- 4. Windshield Frame, Widened Roof Headliner, Sleek Rally Sunstrip & Flush FIA Roll Cage ----
    # Interpolate along measured windshield plane from top header (z_hdr, y_hdr_eff) to base (z_ws_base, y_ws_base)
    def _ws_pt(t):
        return (z_hdr + (z_ws_base - z_hdr) * t, y_hdr_eff + (y_ws_base - y_hdr_eff) * t)

    # Recompute sunstrip depth from ACTUAL final vr_eye, cockpitFov & cockpitNeig -> sleek ~8-10% header (NDC Y ~ +0.83)!
    t_sun = 0.04
    max_t_sun = 0.05 if is_stratos else 0.17
    for cand in range(4, int(max_t_sun * 100) + 1):
        tc = cand / 100.0
        zc, yc = _ws_pt(tc)
        if zc > z_eye + 0.12:
            _, ny_s = _ndc_xy(0.0, yc, zc)
            t_sun = tc
            if ny_s <= 0.84:
                break
    z_sun_bot, y_sun_bot = _ws_pt(t_sun)
    # Widen headliner & sunstrip to max(w_top, cw) * 2.14 sealing completely past cant rails & A-pillars (fixes rally_mini sky hole!)
    w_top = roof_hw * 0.98
    w_seal = max(w_top, cw) * 2.14

    if not is_native_shell:
        # Widened interior dark charcoal roof headliner seated strictly BELOW exterior roof underside (zero white/livery bleed-through!)
        z_roof_mid = 0.5 * ((cabin_z_min - 0.04) + (z_hdr + 0.06))
        y_hl_bot = min(y_hdr_eff - 0.002, y_roof_under - (0.016 if car_id == "rally_mini" else 0.007))
        pb_cabin.add_box(
            (0.0, y_hl_bot + 0.015, z_roof_mid),
            (w_seal, 0.030, max(0.36, (z_hdr + 0.06) - (cabin_z_min - 0.04))),
            T_ALCANTARA, bevel=0.006, segs=1, u_scale=1.8, v_scale=1.8,
        )
        # Sleek angled matte-black rally sunstrip visor bridging past both A-pillars!
        sun_dz = z_sun_bot - z_hdr
        sun_dy = y_hdr_eff - y_sun_bot
        sun_len = math.hypot(sun_dz, sun_dy)
        sun_ang = math.atan2(sun_dy, max(1e-4, sun_dz))
        pb_cabin.add_box(
            (0.0, 0.5 * (y_hdr_eff + y_sun_bot) + 0.003, 0.5 * (z_hdr + z_sun_bot)),
            (w_seal, 0.018, sun_len + 0.032),
            T_TRIM, rot_euler=(sun_ang, 0.0, 0.0), bevel=0.005, segs=1, u_scale=1.5, v_scale=1.5,
        )
        # Sculpted >=24-seg smooth A-pillars, roof cant rails & B-pillars following measured windshield slope
        for sg in (-1.0, 1.0):
            p_a_bot = (sg * (cw - 0.012), y_door_top - 0.010, z_ws_base - 0.020)
            p_a_mid = (sg * (cw + (w_top - cw) * 0.52), y_door_top + (y_hdr_eff - y_door_top) * 0.52, z_ws_base + (z_hdr - z_ws_base) * 0.52)
            p_a_top = (sg * (w_top - 0.008), y_hdr_eff - 0.006, z_hdr)
            p_b_top = (sg * (w_top - 0.008), y_hdr_eff - 0.006, cabin_z_min + 0.14)
            p_b_bot = (sg * (cw - 0.015), y_door_top, cabin_z_min + 0.04)
            pb_cabin.add_curved_tube([p_a_bot, p_a_mid, p_a_top, p_b_top], 0.026, T_TRIM, segs=24)
            pb_cabin.add_tube(p_b_bot, p_b_top, 0.028, T_TRIM, segs=24)

    # Full FIA Tubular Steel Roll Cage (>=24 smooth segments, A-pillar leg tucked DIRECTLY FLUSH behind inner A-pillar -> ZERO twin pillars / knee kink!)
    rc_r = 0.0165
    cage_top_y = (y_hdr_eff + 0.004) if is_stratos else ((y_hdr_eff - 0.008) if not is_native_shell else (y_hdr_eff - 0.004))
    cage_top_z = z_hdr - 0.018
    cage_w_top = (w_top - 0.014) if not is_native_shell else (roof_hw - 0.025)
    cage_w_bot = cw - 0.048
    for sg in (-1.0, 1.0):
        p_rear_bot = (sg * cage_w_bot, yf + 0.03, cabin_z_min + 0.14)
        p_rear_top = (sg * cage_w_top, cage_top_y, cabin_z_min + 0.16)
        p_front_top = (sg * cage_w_top, cage_top_y, cage_top_z)
        # Straight along windshield slope directly flush behind inner A-pillar (ZERO sky slit, ZERO knee kink!)
        p_front_mid = (
            sg * ((cw - 0.018) + (cage_w_top - (cw - 0.018)) * 0.52),
            y_door_top + (cage_top_y - y_door_top) * 0.52 - 0.004,
            z_ws_base + (z_hdr - z_ws_base) * 0.52 - 0.020,
        )
        p_front_sill = (sg * (cw - 0.020), y_door_top - 0.016, z_ws_base - 0.038)
        p_front_bot = (sg * cage_w_bot, dash_top - 0.055, z_dash_front + 0.05)
        pb_cage.add_curved_tube([p_rear_bot, p_rear_top, p_front_top, p_front_mid, p_front_sill, p_front_bot], rc_r, T_CAGE, segs=24)
        pb_cabin.add_curved_tube([p_rear_top, p_front_top, p_front_mid], rc_r + 0.0042, T_TRIM, segs=24, cap_ends=True)
        # Door intrusion diagonal bar (smooth >=24-seg!)
        pb_cage.add_tube((sg * cage_w_bot, yf + 0.09, cabin_z_min + 0.16), (sg * cage_w_bot, y_door_top - 0.13, z_dash_front - 0.04), 0.0155, T_CAGE, segs=24)
        # (Removed dangling tilted A-pillar gusset box!)
    # Main hoop crossbar, high tucked front header bar, harness bar & X-brace
    seat_h = max(0.54, min(0.70, (yr_eff - yf) * 0.64))
    pb_cage.add_tube((-cage_w_top, cage_top_y, cabin_z_min + 0.16), (cage_w_top, cage_top_y, cabin_z_min + 0.16), rc_r, T_CAGE, segs=24)
    pb_cabin.add_tube((-cage_w_top, cage_top_y + 0.006, cage_top_z), (cage_w_top, cage_top_y + 0.006, cage_top_z), 0.017, T_TRIM, segs=24)
    pb_cage.add_tube((-cage_w_bot, yf + seat_h * 0.64, cabin_z_min + 0.15), (cage_w_bot, yf + seat_h * 0.64, cabin_z_min + 0.15), 0.016, T_CAGE, segs=24)
    pb_cage.add_tube((-cage_w_top * 0.92, cage_top_y - 0.02, cabin_z_min + 0.16), (cage_w_bot - 0.02, yf + 0.10, cabin_z_min + 0.14), 0.015, T_CAGE, segs=24)
    pb_cage.add_tube((cage_w_top * 0.92, cage_top_y - 0.02, cabin_z_min + 0.16), (-cage_w_bot + 0.02, yf + 0.10, cabin_z_min + 0.14), 0.015, T_CAGE, segs=24)

    # ---- 5. ALL 3 Live 3D Mirrors (`L`, `R`, `M`) with Sculpted Hollowed Housings & Valid -Z Normals ----
    # 5A. Center Interior Rearview Mirror `M` framed cleanly inside 16:9 viewport (NDC X <= +0.62) + dynamic roof stalk!
    m_yaw = -8.0  # angled gently toward LHD driver!
    m_w, m_h, m_d = 0.166, 0.044, 0.022
    if is_native_shell:
        mx_c, my_c, mz_c = native_cfg["m_center"]
        sp_m_pos = native_cfg["sp_m_pos"]
    else:
        # Place center mirror forward (+0.05 m) & shifted leftward (+0.075) cleanly below sunstrip!
        t_m = min(0.46, t_sun + 0.11)
        zm_ws, ym_ws = _ws_pt(t_m)
        mz_c = max(z_eye + 0.49, min(z_ws_base - 0.08, zm_ws + 0.020))
        # Target vertical NDC Y around +0.50..+0.62 (cleanly below sunstrip, well above horizon!)
        my_target = y_eye + (mz_c - z_eye) * math.tan(math.radians(max(10.0, cam_fov * 0.5 * 0.56 - cam_neig)))
        my_c = min(y_sun_bot - 0.036, ym_ws - 0.026, max(y_eye + 0.085, my_target))
        mx_c = 0.075
        sp_m_pos = [0.0, round(min(yr_eff - 0.05, max(1.00, y_hdr_eff - 0.10)), 3), round(min(hull["bz_min"], hull["spoiler_zmin"]) - 0.06, 3)]

    # Dynamically enforce right edge of INT_VR_Spiegel_M strictly <= NDC X +0.60 (ZERO right-edge clipping!)
    nx_r, _ = _ndc_xy(mx_c - m_w * 0.5, my_c, mz_c)
    if nx_r > 0.60:
        pr = math.radians(cam_neig)
        dz_m = -(my_c - y_eye) * math.sin(pr) + (mz_c - z_eye) * math.cos(pr)
        tx_ = math.tan(math.radians(cam_fov) * 0.5) * (16.0 / 9.0)
        max_dx_right = 0.58 * dz_m * tx_
        mx_c = min(dx - 0.06, max(mx_c, (dx - max_dx_right) + m_w * 0.5))

    # Sculpted hollowed housing + TOP-anchored ball joint + dynamic stalk seated solidly into roof header/sunstrip!
    pb_cabin.add_sculpted_mirror_housing((mx_c, my_c, mz_c), m_w, m_h, m_d, m_yaw, T_TRIM, T_TRIM, bullet=False, segs=28)
    stalk_top_y = max(y_hdr_eff, cage_top_y) + 0.015
    stalk_top_z = min(mz_c + 0.012, z_hdr + 0.020)
    p_m_ball = (mx_c, my_c + m_h * 0.5 + 0.002, mz_c + 0.005)
    p_m_mid = (mx_c, 0.5 * (p_m_ball[1] + stalk_top_y), 0.5 * (p_m_ball[2] + stalk_top_z) + 0.004)
    p_m_top = (mx_c, stalk_top_y, stalk_top_z)
    pb_cabin.add_sphere(p_m_ball, 0.0085, T_TRIM, segs=24, rings=10)
    pb_cabin.add_curved_tube([p_m_ball, p_m_mid, p_m_top], 0.0062, T_TRIM, segs=24)
    pb_cabin.add_box((mx_c, stalk_top_y - 0.004, stalk_top_z), (0.036, 0.014, 0.044), T_TRIM, bevel=0.003, segs=1)
    # Inset contoured mirror pane 3 mm inside housing front lip (local z = -m_d*0.5 + 0.003)
    m_off_z = -m_d * 0.5 + 0.003
    ang_m = math.radians(m_yaw)
    _add_live_mirror(pb_mirror_m, mx_c + m_off_z * math.sin(ang_m), my_c, mz_c + m_off_z * math.cos(ang_m), m_w - 0.004, m_h - 0.004, m_yaw, round_power=0.58, segs=24)
    sp_meta["M"] = {"pos": sp_m_pos, "yaw": 0.0}

    # 5B. Left & Right Exterior Wing Mirrors (`L`, `R`)
    if is_native_shell:
        # Fit contoured live mirror panes + OPAQUE sculpted dark backing cups inside native RVMIRROR_s_3 shells (zero track/sky bleed-through!)
        ml_x, ml_y, ml_z = native_cfg["m_l_center"]
        mw_n, mh_n = native_cfg["m_size"]
        myaw_n = native_cfg["m_yaw"]
        m_rnd = native_cfg.get("m_round", 0.72)
        sp_lx, sp_ly, sp_lz = native_cfg["sp_l_pos"]
        for sg, pb_m, sk in ((1.0, pb_mirror_l, "L"), (-1.0, pb_mirror_r, "R")):
            ang_s = math.radians(sg * myaw_n)
            pb_cabin.add_mirror_backing_cup(
                (sg * ml_x, ml_y, ml_z), mw_n * 0.5, mh_n * 0.5, sg * myaw_n,
                depth=0.022, rim_t=0.006, round_power=m_rnd, tile=T_TRIM, segs=24,
            )
            off_z = -0.0022
            _add_live_mirror(
                pb_m, sg * ml_x + off_z * math.sin(ang_s), ml_y, ml_z + off_z * math.cos(ang_s),
                mw_n, mh_n, sg * myaw_n, round_power=m_rnd, segs=24,
            )
            sp_meta[sk] = {"pos": [round(sg * sp_lx, 3), round(sp_ly, 3), round(sp_lz, 3)], "yaw": round(sg * 14.0, 1)}
    else:
        # Era-authentic side mirrors: classic slender door-skin stalk (1960s/70s) OR slim beveled triangular corner sail wedge (1980s/90s)!
        sm_w = 0.118 if has_bullet_mirror else 0.132
        sm_h = 0.074 if has_bullet_mirror else 0.078
        sm_d = 0.068 if has_bullet_mirror else 0.056
        mx_outer_limit = half_w + 0.025 - (sm_w * 0.5 + 0.008)
        mx_pos = min(mx_outer_limit, max(cw + 0.085, hull["door_hw"] + 0.055))
        my_pos = y_door_top + 0.066
        mz_pos = z_ws_base - 0.155
        sm_yaw = 15.0
        shell_tile = T_ALU if has_chrome_mirror else (T_CARBON if is_wrc else T_TRIM)

        for sg, pb_m, sk in ((1.0, pb_mirror_l, "L"), (-1.0, pb_mirror_r, "R")):
            if has_classic_stalk:
                # 1960s/70s Classic Rally: slender chrome/painted curved door-skin stalk + flush oval plinth (NO door-sill brick!)
                stalk_tile = T_ALU if has_chrome_mirror else T_TRIM
                pb_cabin.add_box(
                    (sg * (cw + 0.032), y_door_top - 0.004, mz_pos + 0.020),
                    (0.022, 0.010, 0.052), stalk_tile, bevel=0.003, segs=1,
                )
                pb_cabin.add_curved_tube([
                    (sg * (cw + 0.034), y_door_top, mz_pos + 0.018),
                    (sg * (cw + 0.056), y_door_top + 0.044, mz_pos + 0.014),
                    (sg * (mx_pos - sm_w * 0.25), my_pos - 0.010, mz_pos + 0.008),
                ], 0.0075, stalk_tile, segs=24)
            else:
                # 1980s/90s Group B & WRC: slim 16 mm beveled triangular corner sail wedge + tapered aero pedestal!
                pb_cabin.add_mirror_sail_wedge(
                    sg, cw + 0.018, y_door_top - 0.006, mz_pos + 0.085, mz_pos - 0.022,
                    h_top=0.082, thick=0.016, tile=T_TRIM,
                )
                neck_in = (sg * (cw + 0.030), my_pos - 0.020, mz_pos + 0.015)
                neck_out = (sg * (mx_pos - sm_w * 0.34), my_pos - 0.005, mz_pos + 0.008)
                pb_cabin.add_tube(neck_in, neck_out, 0.013, T_TRIM, segs=24, r1=0.010)
            # Hollowed 3D mirror housing rotated by EXACT same ±15° yaw as live mirror pane!
            pb_cabin.add_sculpted_mirror_housing(
                (sg * mx_pos, my_pos, mz_pos), sm_w, sm_h, sm_d, sg * sm_yaw,
                shell_tile, T_TRIM, bullet=has_bullet_mirror, segs=28,
            )
            q_loc_z = -sm_d * 0.5 + 0.003
            ang_s = math.radians(sg * sm_yaw)
            qx = sg * mx_pos + q_loc_z * math.sin(ang_s)
            qz = mz_pos + q_loc_z * math.cos(ang_s)
            _add_live_mirror(pb_m, qx, my_pos, qz, sm_w - 0.004, sm_h - 0.004, sg * sm_yaw, round_power=(1.0 if has_bullet_mirror else 0.58), segs=24)
            sp_meta[sk] = {"pos": [round(sg * (mx_pos + 0.02), 3), round(my_pos, 3), round(mz_pos - 0.02, 3)], "yaw": round(sg * 14.0, 1)}

    # ---- 6. Multi-Layered Rally Dashboard, Hollow Binnacle, Knee Bolster, Vents & Co-Driver Pod ----
    dash_w = cw * 2.02
    dash_d = max(0.24, z_cowl_fwd - z_dash_front)
    dash_zc = z_dash_front + dash_d * 0.5
    dash_main_tile = T_ALCANTARA if not is_wood else T_LEATHER

    # Binnacle opening X/Y dimensions (split upper crash pad cleanly around open binnacle so ZERO faces cut gauges!)
    bin_in_w = 0.275 if not is_porsche else 0.305
    bin_in_h = 0.106
    bin_cy = sw_y + 0.070  # cavity Y ∈ [sw_y + 0.017, sw_y + 0.123] -> 100% unobstructed through upper wheel window!
    bin_depth = 0.110
    bin_cz = z_gauge - 0.035  # recessed backplate at z_gauge + 0.020!
    bin_x_left = dx + bin_in_w * 0.5 + 0.012
    bin_x_right = dx - bin_in_w * 0.5 - 0.012

    # Continuous rear cowl deck strictly behind recessed binnacle backplate (seals base of windshield cleanly!)
    cowl_z0 = z_gauge + 0.022
    cowl_d = max(0.08, z_cowl_fwd - cowl_z0)
    pb_dash.add_box((0.0, dash_top - 0.008, cowl_z0 + cowl_d * 0.5), (dash_w, 0.044, cowl_d + 0.02), dash_main_tile, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)

    # Split upper anti-glare crash pad wings LEFT and RIGHT of binnacle recess (NEVER intrudes across gauges!)
    left_w = max(0.06, cw * 1.01 - bin_x_left)
    pb_dash.add_box((bin_x_left + left_w * 0.5, dash_top - 0.008, dash_zc), (left_w, 0.042, dash_d), dash_main_tile, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)
    right_w = max(0.20, bin_x_right - (-cw * 1.01))
    pb_dash.add_box((-cw * 1.01 + right_w * 0.5, dash_top - 0.008, dash_zc), (right_w, 0.042, dash_d), dash_main_tile, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)

    # Main sculpted dashboard fascia body: full-width BELOW binnacle shelf (`y_top <= sw_y + 0.015`), plus left/right upper cheeks
    fascia_y_top = sw_y + 0.014
    fascia_h = 0.152
    fascia_y = fascia_y_top - fascia_h * 0.5
    pb_dash.add_box((0.0, fascia_y, dash_zc + 0.018), (dash_w, fascia_h, dash_d - 0.02), T_WOOD if is_wood else dash_main_tile, bevel=0.016, segs=2, u_scale=1.8, v_scale=1.8)
    # Upper fascia band flanking right & left of binnacle up to dash_top
    upper_f_h = max(0.02, (dash_top - 0.024) - fascia_y_top)
    if upper_f_h > 0.005:
        pb_dash.add_box((-cw * 1.01 + right_w * 0.5, fascia_y_top + upper_f_h * 0.5, dash_zc + 0.018), (right_w, upper_f_h + 0.01, dash_d - 0.02), T_WOOD if is_wood else dash_main_tile, bevel=0.010, segs=2, u_scale=1.8, v_scale=1.8)
        pb_dash.add_box((bin_x_left + left_w * 0.5, fascia_y_top + upper_f_h * 0.5, dash_zc + 0.018), (left_w, upper_f_h + 0.01, dash_d - 0.02), T_WOOD if is_wood else dash_main_tile, bevel=0.010, segs=2, u_scale=1.8, v_scale=1.8)

    # Classic walnut wood fascia trim crash-roll bottom lip on Mini / Fulvia ONLY!
    if is_wood:
        pb_dash.add_box((0.0, fascia_y - fascia_h * 0.5 - 0.008, z_dash_front + 0.02), (dash_w * 0.98, 0.036, 0.068), T_LEATHER, bevel=0.014, segs=2, u_scale=2.0, v_scale=2.0)

    # Extended Lower Under-Dash Knee Bolster & Footwell Valance (hides footwell planks cleanly below wheel rim!)
    bolster_h = 0.175
    bolster_y = fascia_y - fascia_h * 0.5 - bolster_h * 0.44
    pb_dash.add_box((0.0, bolster_y, z_dash_front + 0.085), (dash_w * 0.99, bolster_h, 0.13), T_TRIM, rot_euler=(math.radians(-14.0), 0.0, 0.0), bevel=0.018, segs=2, u_scale=2.0, v_scale=2.0)

    # Sculpted circular air vents (>=24-seg bezels + dark louvered cores) on left & passenger dash!
    vent_y = fascia_y_top - 0.042
    vent_z = z_dash_front + 0.008
    for vx in (cw - 0.095, -dx - 0.05, -cw + 0.105):
        if abs(vx - dx) > 0.19:
            pb_dash.add_ring_bezel((vx, vent_y, vent_z), 0.026, 0.020, 0.012, T_ALU if is_wood else T_TRIM, segs=24)
            pb_dash.add_tube((vx, vent_y, vent_z + 0.002), (vx, vent_y, vent_z + 0.012), 0.020, T_TRIM, segs=24)
            for lv in (-0.008, 0.0, 0.008):
                pb_dash.add_box((vx, vent_y + lv, vent_z + 0.002), (0.036, 0.0025, 0.007), T_TRIM)

    # Co-driver rally equipment: sculpted matte-trim Halda/Coralba pod (zero coarse carbon bricks!) + padded grab bar
    co_x = -dx * 0.92
    pb_dash.add_box((co_x, dash_top + 0.026, z_dash_front + 0.075), (0.172, 0.052, 0.108), T_TRIM, bevel=0.010, segs=2)
    pb_dash.add_curved_tube([
        (co_x + 0.11, fascia_y_top - 0.042, z_dash_front + 0.02),
        (co_x + 0.10, fascia_y_top - 0.042, z_dash_front - 0.032),
        (co_x - 0.10, fascia_y_top - 0.042, z_dash_front - 0.032),
        (co_x - 0.11, fascia_y_top - 0.042, z_dash_front + 0.02),
    ], 0.011, T_LEATHER, segs=24)

    # ---- 7. HOLLOW RECESSED INSTRUMENT BINNACLE + 1:1 3D-BEZELED GAUGES + SHIFT LEDs ----
    pb_dash.add_hollow_binnacle(
        (dx, bin_cy, bin_cz), bin_in_w, bin_in_h, bin_depth, wall=0.015,
        tile=dash_main_tile, back_tile=T_TRIM, segs=28, visor_overhang=0.040,
    )

    # Recessed gauge dial plane (proud of hollow backplate at z_gauge + 0.020, 100% UNOBSTRUCTED!)
    z_dial = z_gauge + 0.008
    bezel_tile = T_ALU if (is_wood or car_id in ("rally_alpine", "rally_escort1800", "rally_fiat131", "rally_stratos")) else T_TRIM
    dial_rot = (math.radians(8.0), 0.0, 0.0)

    def _add_round_gauge(gx, gy, gr, tile, uv_box, b_tile=bezel_tile):
        pb_dash.add_ring_bezel((gx, gy, z_dial - 0.003), gr + 0.0042, gr - 0.0005, 0.011, b_tile, rot_euler=dial_rot, segs=32)
        pb_gauge.add_disc((gx, gy, z_dial - 0.001), gr, tile, sub=uv_box, rot_euler=dial_rot, segs=32)

    if is_wrc:
        # Modern WRC Cluster: 1:1 Stack white-face Tachometer (left) + Digital OLED MFD (right) + 2 flanking 1:1 aux dials!
        _add_round_gauge(dx + 0.056, sw_y + 0.062, 0.035, T_RALLY_GAUGE, UV_RALLY_TACH, b_tile=T_TRIM)
        mfd_x, mfd_y = dx - 0.034, sw_y + 0.062
        pb_dash.add_box((mfd_x, mfd_y, z_dial + 0.004), (0.088, 0.068, 0.008), T_TRIM, rot_euler=dial_rot, bevel=0.003, segs=1)
        pb_gauge.add_panel_quad((mfd_x, mfd_y, z_dial - 0.0015), 0.080, 0.060, T_RALLY_GAUGE, sub=UV_RALLY_MFD, rot_euler=dial_rot)
        _add_round_gauge(dx + 0.111, sw_y + 0.056, 0.0185, T_RALLY_GAUGE, UV_RALLY_TURBO, b_tile=T_TRIM)
        _add_round_gauge(dx - 0.104, sw_y + 0.056, 0.0185, T_RALLY_GAUGE, UV_RALLY_OIL, b_tile=T_TRIM)
    elif is_group_b:
        # Group B Turbo Cluster: Large 1:1 Stack Tach + 1:1 Speedo + 1:1 Turbo Boost + 1:1 Oil!
        _add_round_gauge(dx + 0.045, sw_y + 0.062, 0.035, T_RALLY_GAUGE, UV_RALLY_TACH, b_tile=T_TRIM)
        _add_round_gauge(dx - 0.043, sw_y + 0.062, 0.034, T_CLASSIC_GAUGE, UV_CL_SPEEDO, b_tile=T_TRIM)
        _add_round_gauge(dx + 0.106, sw_y + 0.056, 0.020, T_RALLY_GAUGE, UV_RALLY_TURBO, b_tile=T_TRIM)
        _add_round_gauge(dx - 0.104, sw_y + 0.056, 0.020, T_RALLY_GAUGE, UV_RALLY_OIL, b_tile=T_TRIM)
    elif is_porsche:
        # Iconic 1984 Porsche 911 SC RS 5-Dial VDO Cluster (large central Tach + 4 flanking 1:1 dials!)
        _add_round_gauge(dx, sw_y + 0.065, 0.036, T_CLASSIC_GAUGE, UV_CL_TACH, b_tile=T_TRIM)
        _add_round_gauge(dx - 0.066, sw_y + 0.062, 0.029, T_CLASSIC_GAUGE, UV_CL_SPEEDO, b_tile=T_TRIM)
        _add_round_gauge(dx + 0.066, sw_y + 0.062, 0.027, T_CLASSIC_GAUGE, UV_CL_OIL, b_tile=T_TRIM)
        _add_round_gauge(dx + 0.116, sw_y + 0.056, 0.021, T_CLASSIC_GAUGE, UV_CL_WATER, b_tile=T_TRIM)
        _add_round_gauge(dx - 0.118, sw_y + 0.056, 0.021, T_CLASSIC_GAUGE, UV_CL_FUEL, b_tile=T_TRIM)
    else:
        # Classic Analog Rally Cluster (Veglia / Smiths / Jaeger / VDO — 1:1 Tach + Speedo + 2 aux dials!)
        _add_round_gauge(dx + 0.045, sw_y + 0.063, 0.036, T_CLASSIC_GAUGE, UV_CL_TACH, b_tile=bezel_tile)
        _add_round_gauge(dx - 0.045, sw_y + 0.063, 0.036, T_CLASSIC_GAUGE, UV_CL_SPEEDO, b_tile=bezel_tile)
        _add_round_gauge(dx + 0.106, sw_y + 0.056, 0.0195, T_CLASSIC_GAUGE, UV_CL_OIL, b_tile=bezel_tile)
        _add_round_gauge(dx - 0.106, sw_y + 0.056, 0.0195, T_CLASSIC_GAUGE, UV_CL_WATER, b_tile=bezel_tile)

    # Raise INT_VR_ShiftLED cleanly onto TOP of binnacle visor brow — 100% VISIBLE above steering wheel rim top arc!
    if is_wrc or is_group_b or is_stratos:
        sh_z = bin_cz - bin_depth * 0.5 - 0.012
        # Compute ray grazing actual steering wheel rim top (either measured from preserved V31 wheel or analytic)
        wt_y = pres_cfg.get("wheel_top_y", sw_y + 0.165)
        wt_z = pres_cfg.get("wheel_top_z", sw_z + 0.056)
        y_ray_rim = y_eye + (wt_y - y_eye) * (sh_z - z_eye) / max(0.05, wt_z - z_eye)
        sh_y = max(sw_y + 0.132, bin_cy + bin_in_h * 0.5 + 0.020, y_ray_rim + 0.014)
        # Sleek matte visor-top shift-light pod seated seamlessly onto binnacle crown
        pb_dash.add_box((dx, sh_y - 0.004, sh_z + 0.010), (0.140, 0.022, 0.026), T_TRIM, rot_euler=dial_rot, bevel=0.004, segs=2)
        pb_shift.add_panel_quad((dx, sh_y, sh_z - 0.004), 0.126, 0.012, T_GT3_DASH, sub=UV_SHIFT_ROW, rot_euler=dial_rot)

    # ---- 8. Center Transmission Tunnel, Raised Compact Switch Stack & Physical 3D Switchgear ----
    con_tile = T_TRIM  # Matte trim avoids coarse stretched carbon bricks on rotated console housing!
    tun_tile = T_CARBON if (is_wrc or (is_group_b and car_id != "rally_r5turbo")) else T_TRIM
    tun_len = (z_fw - z_seat) + 0.08
    pb_console.add_box((0.0, yf + 0.12, 0.5 * (z_seat + z_fw)), (0.24, 0.21, tun_len), tun_tile, bevel=0.020, segs=2, u_scale=7.5, v_scale=7.5)

    # Raised & compacted center rally switch stack -> TRIP clears upper dash lip by >20 mm AND START/BIAS/MAP 100% above bottom edge!
    x_con = -0.055
    con_rot = (math.radians(13.0), math.radians(-8.0), 0.0)
    con_h = 0.146
    con_w = 0.180
    con_y = (dash_top - 0.032 - 0.172 * 0.5) + 0.022
    con_z = z_dash_front - 0.034
    # Guarantee bottom rotaries & START stay strictly visible above bottom viewport edge (NDC Y >= -0.88) while clearing upper dash lip!
    _, ny_bot = _ndc_xy(x_con, con_y - con_h * 0.48, con_z)
    if ny_bot < -0.88:
        con_y = min(dash_top - con_h * 0.5 - 0.016, con_y + 0.022)
    c_mat = Matrix.Translation(Vector((x_con, con_y, con_z))) @ _rot_mat(con_rot)
    # Console housing box placed strictly BEHIND local z = +0.003 (matte T_TRIM -> crisp, zero carbon streaks!)
    box_c = c_mat @ Vector((0.0, 0.0, 0.048))
    pb_console.add_box(box_c, (con_w + 0.024, con_h + 0.020, 0.088), con_tile, rot_euler=con_rot, bevel=0.010, segs=2, u_scale=2.8, v_scale=2.8)
    # Emissive faceplate quad (`TRIP 04.82 km`, `IGN FAN FOG FUEL`, `START`) proudly IN FRONT at z_local = -0.001!
    face_c = c_mat @ Vector((0.0, 0.0, -0.001))
    pb_gauge.add_panel_quad(face_c, con_w, con_h, T_SWITCHES, sub=UV_SWITCH_FULL, rot_euler=con_rot)

    # Physical 3D toggle switches, red flip-guard & rotary knobs aligned to faceplate sockets!
    for i in range(4):
        sx_loc = con_w * (0.30 - i * 0.20)
        sy_loc = -con_h * 0.03
        sw_pos = c_mat @ Vector((sx_loc, sy_loc, -0.0018))
        pb_console.add_toggle_switch(sw_pos, rot_euler=con_rot, flipped_up=(i in (0, 3)), guarded=(i == 0))
    for rx_loc in (con_w * 0.34, -con_w * 0.34):
        rk_pos = c_mat @ Vector((rx_loc, -con_h * 0.30, -0.0018))
        pb_console.add_rotary_knob(rk_pos, rot_euler=con_rot, radius=0.009, depth=0.010)
    # 3D metallic perimeter guard frame around crisp START button (keeps "START" text 100% readable!)
    for dy_s in (-0.014, 0.014):
        pb_console.add_box(c_mat @ Vector((0.0, -con_h * 0.33 + dy_s, -0.004)), (0.048, 0.003, 0.006), T_ALU, rot_euler=con_rot)
    for dx_s in (-0.024, 0.024):
        pb_console.add_box(c_mat @ Vector((dx_s, -con_h * 0.33, -0.004)), (0.003, 0.028, 0.006), T_ALU, rot_euler=con_rot)

    # ---- 9. Steering Column Shroud, Stalks, Low Unobstructed Shifter, Compact Handbrake & Recessed Pedals ----
    # Steering column angled along exact `+tilt_deg` axis into knee bolster (>=24 segs!)
    col_dir = Vector((0.0, -math.sin(math.radians(tilt_deg)), math.cos(math.radians(tilt_deg))))
    p_col0 = Vector(sw_pivot) + col_dir * 0.085
    p_col1 = Vector(sw_pivot) + col_dir * 0.275
    pb_controls.add_tube(p_col0, p_col1, 0.036, T_TRIM, segs=24, r1=0.046)
    # Sculpted indicator & wiper column stalks (>=24 segs + rounded tips)
    p_stalk_base = Vector(sw_pivot) + col_dir * 0.115
    for sg in (-1.0, 1.0):
        p_st0 = p_stalk_base + Vector((sg * 0.032, 0.006, 0.0))
        p_st1 = p_stalk_base + Vector((sg * 0.105, 0.020, -0.005))
        pb_controls.add_tube(p_st0, p_st1, 0.0058, T_TRIM, segs=24, r1=0.0075)
        pb_controls.add_sphere(p_st1, 0.0078, T_TRIM, segs=24, rings=12)

    # Gear Shifter: 100% clear of center console TRIP/switches & strictly below windshield!
    y_tun_top = yf + 0.225
    if is_wrc:
        # Short-throw WRC sequential shifter positioned cleanly left of console sightline (`x = dx - 0.20`)
        sh_x = min(0.145, max(0.095, dx - 0.205))
        sh_z = sw_z - 0.045
        sh_top_y = min(dash_top - 0.105, y_tun_top + 0.24)
        # Machined aluminum turret base + pleated rubber boot + smooth >=24-seg lever + turned knurled knob
        pb_controls.add_box((sh_x, y_tun_top + 0.012, sh_z), (0.068, 0.024, 0.078), T_ALU, bevel=0.005, segs=2)
        pb_controls.add_pleated_boot((sh_x, y_tun_top + 0.022, sh_z), (sh_x, y_tun_top + 0.095, sh_z), 0.030, 0.014, T_TRIM, folds=4, segs=24)
        pb_controls.add_tube((sh_x, y_tun_top + 0.085, sh_z), (sh_x, sh_top_y - 0.055, sh_z - 0.010), 0.0085, T_ALU, segs=24)
        pb_controls.add_tube((sh_x, sh_top_y - 0.060, sh_z - 0.010), (sh_x, sh_top_y, sh_z - 0.012), 0.0155, T_TRIM, segs=24, r1=0.014)
        pb_controls.add_sphere((sh_x, sh_top_y, sh_z - 0.012), 0.014, T_ALU, segs=24, rings=12)
    else:
        # Period-authentic LOW H-pattern Rally Shifter (Group B & Classics) + pleated leather boot + spherical/teardrop knob!
        sh_x = 0.035
        sh_z = sw_z - 0.135
        sh_top_y = min(dash_top - 0.135, y_tun_top + 0.195)
        pb_controls.add_ring_bezel((sh_x, y_tun_top + 0.008, sh_z), 0.042, 0.032, 0.010, T_ALU, rot_euler=(math.radians(90.0), 0.0, 0.0), segs=24)
        pb_controls.add_pleated_boot((sh_x, y_tun_top + 0.008, sh_z), (sh_x, y_tun_top + 0.085, sh_z), 0.036, 0.014, T_LEATHER, folds=5, segs=24)
        pb_controls.add_tube((sh_x, y_tun_top + 0.075, sh_z), (sh_x, sh_top_y - 0.022, sh_z - 0.012), 0.0075, T_ALU, segs=24)
        pb_controls.add_sphere((sh_x, sh_top_y - 0.016, sh_z - 0.014), 0.020, T_WOOD if is_wood else T_TRIM, segs=24, rings=16, scale=(1.0, 1.15, 1.0))

    # Compact Hydraulic Rally Handbrake (WRC, Group B, E30, Stratos — NEVER "FIRE EXT.", NEVER enters windshield!)
    if is_wrc or is_group_b or (car_id in LOW_HANDBRAKE_CLASSIC):
        hb_x = (sh_x - 0.065) if is_wrc else -0.045
        hb_z = sw_z - 0.155
        hb_top_y = min(dash_top - 0.115, y_tun_top + 0.215)
        # Machined aluminum clevis bracket + hydraulic master cylinder body
        pb_controls.add_box((hb_x, y_tun_top + 0.024, hb_z + 0.015), (0.044, 0.046, 0.085), T_ALU, bevel=0.005, segs=2)
        pb_controls.add_tube((hb_x, y_tun_top + 0.030, hb_z + 0.045), (hb_x, y_tun_top + 0.030, hb_z + 0.115), 0.014, T_TRIM, segs=24)
        # Angled machined lever shaft + CLEAN DARK PERFORATED LEATHER GRIP (T_LEATHER — NEVER T_EXTING!)
        hb_mid = (hb_x, y_tun_top + 0.115, hb_z - 0.018)
        hb_top = (hb_x, hb_top_y, hb_z - 0.045)
        pb_controls.add_tube((hb_x, y_tun_top + 0.038, hb_z + 0.005), hb_mid, 0.0085, T_ALU, segs=24)
        pb_controls.add_tube(hb_mid, hb_top, 0.0148, T_LEATHER, segs=24, r1=0.0155)
        pb_controls.add_sphere(hb_top, 0.0152, T_TRIM, segs=24, rings=12)

    # Recessed Dark Perforated Aluminum Pedals tucked deep into shaded footwell (ZERO bright floor planks below rim!)
    ped_z = z_fw - 0.032
    ped_y = yf + 0.095
    for px_off, ph in ((0.090, 0.088), (0.0, 0.096), (-0.090, 0.112)):
        pb_controls.add_tube((dx + px_off, ped_y + ph * 0.4, ped_z + 0.018), (dx + px_off, ped_y + ph + 0.10, ped_z + 0.030), 0.0065, T_TRIM, segs=24)
        pb_controls.add_box((dx + px_off, ped_y, ped_z), (0.042, ph, 0.012), T_TRIM, rot_euler=(math.radians(24.0), 0.0, 0.0), bevel=0.0035, segs=2)

    # ---- 10. Contoured Bucket Seats, 6-Point Harnesses & Floor-Mounted FIA Fire Extinguisher (>=24 segs) ----
    _build_bucket_seat(pb_seats, pb_harness, dx, yf, z_seat, w_seat=min(0.41, cw * 0.60), h_back=seat_h)
    _build_bucket_seat(pb_seats, pb_harness, -dx, yf, z_seat - 0.02, w_seat=min(0.39, cw * 0.56), h_back=seat_h * 0.96)
    # FIA Fire Extinguisher mounted horizontally in passenger footwell (ONLY part using T_EXTING!)
    pb_harness.add_tube((-dx * 0.86, yf + 0.072, z_dash_front - 0.02), (-dx * 0.40, yf + 0.072, z_dash_front - 0.02), 0.052, T_EXTING, segs=24)
    pb_controls.add_tube((-dx * 0.40, yf + 0.072, z_dash_front - 0.02), (-dx * 0.34, yf + 0.072, z_dash_front - 0.02), 0.022, T_ALU, segs=24)

    # ---- 11. AAA Steering Wheel (`gruppe: "lenkrad"`): preserve v2.0.31 wheel when present, else build fallback ----
    pb_sw = None
    if not pres_cfg.get("has_v31_wheel"):
        if car_id == "rally_mini":
            wheel_style, wheel_rim, wheel_yellow = "classic_wood", T_WOOD, False
        elif car_id == "rally_fulvia":
            wheel_style, wheel_rim, wheel_yellow = "classic_silver", T_LEATHER, False
        elif has_silver_spokes:
            wheel_style, wheel_rim, wheel_yellow = "classic_silver", T_LEATHER, False
        else:
            wheel_style, wheel_rim, wheel_yellow = "rally", T_WHEEL_SUEDE, True

        pb_sw = _build_steering_wheel_part(
            sw_pivot, wheel_style, radius=sw_r, tilt_deg=tilt_deg,
            rim_tile=wheel_rim, spoke_tile=T_ALU if has_silver_spokes else T_TRIM,
            has_yellow_band=wheel_yellow,
        )

    # Preserve existing tuned `cutout_win` verbatim (fallback only if missing!)
    cutout_win = pres_cfg.get("cutout_win")
    if cutout_win is None and car_id.startswith("rally_"):
        cutout_win = {
            "min": [round(-cw * 1.02, 3), round(y_ws_base + 0.015, 3), round(z_seat - 0.04, 3)],
            "max": [round(cw * 1.02, 3), round(y_hdr - 0.035, 3), round(z_ws_base + 0.03, 3)],
        }

    parts = []
    cand_parts = [pb_dash, pb_console, pb_gauge, pb_shift, pb_controls, pb_seats, pb_harness, pb_cage, pb_cabin, pb_mirror_l, pb_mirror_r, pb_mirror_m]
    if pb_sw is not None:
        cand_parts.append(pb_sw)
    for pb in cand_parts:
        if len(pb.bm.verts) > 0:
            parts.append(pb)

    lr_out = {
        "pivot": [round(v, 4) for v in sw_pivot],
        "tilt_deg": round(tilt_deg, 2),
        "faktor": float(pres_cfg.get("faktor", 2.6)),
    }
    return parts, [round(v, 4) for v in vr_eye], lr_out, cutout_win, sp_meta


def build_interior(car_id, hull, style, pres_cfg=None):
    if style.startswith("rally"):
        return _build_rally_interior(car_id, hull, style, pres_cfg=pres_cfg)

    # Non-rally paths (f1, gt) preserved cleanly for Waves 1-6 compatibility
    cw = hull["cw"]
    yf = hull["y_floor"]
    yc = hull["y_cowl"]
    yr = hull["y_roof"]
    zf = hull["z_front"]
    zr = hull["z_rear"]

    parts = []
    pb_dash = PartBuilder("INT_VR_Dash", rough=0.36, metal=0.16)
    pb_console = PartBuilder("INT_VR_Console", rough=0.45, metal=0.14)
    pb_gauge = PartBuilder("INT_VR_Gauges", rolle="cockpit_emissive", rough=0.18, metal=0.05)
    pb_shift = PartBuilder("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.12, metal=0.0)
    pb_controls = PartBuilder("INT_VR_Controls", rough=0.28, metal=0.78)
    pb_seats = PartBuilder("INT_VR_Seats", rough=0.76, metal=0.05)
    pb_harness = PartBuilder("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = PartBuilder("INT_VR_RollCage", rough=0.34, metal=0.72)
    pb_cabin = PartBuilder("INT_VR_Cabin", rough=0.86, metal=0.04)
    pb_mirror_l = PartBuilder("INT_VR_Spiegel_L", gruppe="fest", rolle="spiegel_l", rough=0.05, metal=0.9, open_driver_facing=True)
    pb_mirror_r = PartBuilder("INT_VR_Spiegel_R", gruppe="fest", rolle="spiegel_r", rough=0.05, metal=0.9, open_driver_facing=True)
    pb_mirror_m = PartBuilder("INT_VR_Spiegel_M", gruppe="fest", rolle="spiegel_m", rough=0.05, metal=0.9, open_driver_facing=True)
    sp_meta = {}

    if style == "f1":
        dx = 0.0
        z_seat = zr + 0.30
        z_dash = zf + 0.18
        sw_y = yf + 0.42
        sw_z = z_seat + 0.44
        sw_pivot = (dx, sw_y, sw_z)
        vr_eye = (dx, min(yr - 0.11, max(yc + 0.14, yf + 0.56)), z_seat + 0.04)

        pb_cabin.add_box((0.0, yf, (z_seat + z_dash) * 0.5), (cw * 0.90, 0.05, z_dash - z_seat + 0.4), T_CARBON, bevel=0.015, segs=1)
        for sg in (-1.0, 1.0):
            pb_cabin.add_box((sg * cw * 0.44, yf + 0.25, (z_seat + z_dash) * 0.5), (0.065, 0.44, z_dash - z_seat + 0.35), T_CARBON, bevel=0.02, segs=2)
            pb_seats.add_box((sg * 0.19, yf + 0.54, z_seat - 0.12), (0.085, 0.22, 0.40), T_ALCANTARA, bevel=0.025, segs=2)
        pb_seats.add_box((0.0, yf + 0.10, z_seat + 0.06), (0.38, 0.07, 0.46), T_ALCANTARA, bevel=0.025, segs=2)
        pb_seats.add_box((0.0, yf + 0.34, z_seat - 0.16), (0.38, 0.46, 0.07), T_ALCANTARA, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.025, segs=2)
        pb_harness.add_box((-0.09, yf + 0.38, z_seat - 0.11), (0.06, 0.36, 0.016), T_HARNESS, rot_euler=(math.radians(-30.0), 0.0, 0.0))
        pb_harness.add_box((0.09, yf + 0.38, z_seat - 0.11), (0.06, 0.36, 0.016), T_HARNESS, rot_euler=(math.radians(-30.0), 0.0, 0.0))
        pb_dash.add_box((0.0, yf + 0.24, z_dash), (cw * 0.85, 0.44, 0.08), T_CARBON, bevel=0.02, segs=1)
        pb_controls.add_box((-0.08, yf + 0.22, z_dash - 0.08), (0.06, 0.14, 0.02), T_ALU, rot_euler=(0.35, 0.0, 0.0))
        pb_controls.add_box((0.08, yf + 0.22, z_dash - 0.08), (0.06, 0.16, 0.02), T_ALU, rot_euler=(0.35, 0.0, 0.0))
        pb_controls.add_tube((0.0, sw_y, sw_z + 0.02), (0.0, sw_y + 0.03, z_dash), 0.022, T_ALU, segs=24)
        halo_y_front = yf + 0.50
        halo_y_rear = yf + 0.68
        halo_z_front = sw_z + 0.36
        halo_z_rear = z_seat - 0.18
        pb_cage.add_tube((0.0, yf + 0.38, halo_z_front + 0.12), (0.0, halo_y_front + 0.10, halo_z_front - 0.04), 0.032, T_CARBON, segs=24)
        for sg in (-1.0, 1.0):
            pts_h = []
            for k in range(8):
                u = k / 7.0
                ang = u * math.pi * 0.5
                pts_h.append((sg * 0.32 * math.sin(ang), halo_y_front + 0.10 + (halo_y_rear - halo_y_front - 0.10) * u, halo_z_front - 0.04 + (halo_z_rear - (halo_z_front - 0.04)) * u))
            pb_cage.add_curved_tube(pts_h, 0.029, T_CARBON, segs=24)
        pb_shift.add_box((0.0, sw_y + 0.10, sw_z + 0.14), (0.14, 0.016, 0.016), T_F1_WHEEL, full_fit=True)
        for sg, pb_m, sk in ((1.0, pb_mirror_l, "L"), (-1.0, pb_mirror_r, "R")):
            mx, my, mz = sg * (cw * 0.72), yf + 0.52, sw_z + 0.24
            pb_cabin.add_sculpted_mirror_housing((mx, my, mz), 0.135, 0.056, 0.044, sg * 16.0, T_CARBON, T_TRIM, segs=28)
            _add_live_mirror(pb_m, mx + (-0.019) * math.sin(math.radians(sg * 16.0)), my, mz + (-0.019) * math.cos(math.radians(sg * 16.0)), 0.13, 0.052, sg * 16.0)
            sp_meta[sk] = {"pos": [round(mx + sg * 0.04, 3), round(my, 3), round(mz - 0.02, 3)], "yaw": sg * 14.0}
        pb_sw = _build_steering_wheel_part(sw_pivot, "f1", radius=0.145)
        for pb in [pb_dash, pb_console, pb_gauge, pb_shift, pb_controls, pb_seats, pb_harness, pb_cage, pb_cabin, pb_sw, pb_mirror_l, pb_mirror_r]:
            if len(pb.bm.verts) > 0:
                parts.append(pb)
        return parts, list(vr_eye), {"pivot": list(sw_pivot), "tilt_deg": 18.0, "faktor": 1.8}, None, sp_meta

    # GT fallback (untouched during --only rally runs)
    dx = cw * 0.44
    dash_top = max(yf + 0.44, yc - 0.02)
    z_dash = zf - 0.12
    z_seat = max(zr + 0.24, z_dash - 0.86)
    sw_z = z_dash - 0.24
    sw_y = min(dash_top - 0.02, yf + 0.56)
    sw_pivot = (dx, sw_y, sw_z)
    y_eye = max(dash_top + 0.15, min(yr - 0.14, yf + (yr - yf) * 0.72))
    vr_eye = (dx, y_eye, z_seat + 0.02)
    pb_cabin.add_box((0.0, yf, (zr + zf) * 0.5), (cw * 1.94, 0.035, (zf - zr) + 0.24), T_FLOOR, u_scale=2.2, v_scale=2.2)
    pb_dash.add_box((0.0, dash_top - 0.12, z_dash + 0.05), (cw * 1.90, 0.24, 0.34), T_CARBON, bevel=0.032, segs=2)
    pb_dash.add_hollow_binnacle((dx, dash_top + 0.02, z_dash - 0.04), 0.29, 0.12, 0.14, 0.018, T_ALCANTARA, T_TRIM, segs=24)
    pb_gauge.add_panel_quad((dx, dash_top + 0.01, z_dash - 0.04), 0.24, 0.11, T_GT3_DASH, rot_euler=(math.radians(10.0), 0.0, 0.0))
    pb_shift.add_panel_quad((dx, dash_top + 0.065, z_dash - 0.05), 0.16, 0.015, T_GT3_DASH, sub=UV_SHIFT_ROW)
    pb_sw = _build_steering_wheel_part(sw_pivot, "gt", radius=0.155, tilt_deg=20.0)
    _build_bucket_seat(pb_seats, pb_harness, dx, yf, z_seat, w_seat=min(0.42, cw * 0.62), h_back=max(0.54, min(0.74, (yr - yf) * 0.68)))
    for pb in [pb_dash, pb_console, pb_gauge, pb_shift, pb_controls, pb_seats, pb_harness, pb_cage, pb_cabin, pb_sw, pb_mirror_l, pb_mirror_r, pb_mirror_m]:
        if len(pb.bm.verts) > 0:
            parts.append(pb)
    return parts, [round(v, 4) for v in vr_eye], {"pivot": [round(v, 4) for v in sw_pivot], "tilt_deg": 20.0, "faktor": 2.6}, None, sp_meta


def _extract_existing_part(E, I, t):
    e0 = int(t.get("ecke0", 0))
    i0 = int(t["index0"])
    ni = int(t["indizes"])
    idx_abs = I[i0:i0 + ni].astype(np.int64) + e0
    used, inv = np.unique(idx_abs, return_inverse=True)
    return E[used].astype(np.float32), inv.astype(np.uint16)


def export_cockpit(car_id, hull, style):
    out_dir = os.path.join(AUTOS_DIR, car_id)
    bin_path = os.path.join(out_dir, "cockpit.bin")
    json_path = os.path.join(out_dir, "cockpit.json")

    # CRITICAL: Read & preserve existing vr_eye, cutout_win, cockpitFov, cockpitNeig, lenkrad & v2.0.31 wheel BEFORE rebuilding!
    pres_cfg = {}
    preserved_wheels = []
    if os.path.isfile(json_path) and os.path.isfile(bin_path):
        old_cj, old_E, old_I = bin_kompakt.lesen(json_path, bin_path)
        if old_cj.get("vr_eye") is not None:
            pres_cfg["vr_eye"] = [float(x) for x in old_cj["vr_eye"]]
        if old_cj.get("cutout_win") is not None:
            pres_cfg["cutout_win"] = old_cj["cutout_win"]
        if old_cj.get("cockpitFov") is not None:
            pres_cfg["cockpitFov"] = float(old_cj["cockpitFov"])
        if old_cj.get("cockpitNeig") is not None:
            pres_cfg["cockpitNeig"] = float(old_cj["cockpitNeig"])
        old_lr = old_cj.get("lenkrad") or {}
        if old_lr.get("pivot") is not None:
            pres_cfg["sw_pivot"] = [float(x) for x in old_lr["pivot"]]
            pres_cfg["tilt_deg"] = float(old_lr.get("tilt_deg", 20.0))
            pres_cfg["faktor"] = float(old_lr.get("faktor", 2.6))
        for t in old_cj.get("teile", []):
            if t.get("gruppe") == "lenkrad" and t.get("name", "").startswith("INT_Wheel_V31_"):
                wE, wI = _extract_existing_part(old_E, old_I, t)
                preserved_wheels.append((
                    t["name"], t.get("gruppe", "lenkrad"), t.get("rolle", "cockpit"),
                    wE, wI, float(t.get("rough", 0.5)), t.get("metal"), t.get("tex", WHEEL_ATLAS),
                ))
                if t["name"] == "INT_Wheel_V31_Matte" and len(wE) > 0:
                    ti = int(np.argmax(wE[:, 1]))
                    pres_cfg["wheel_top_y"] = float(wE[ti, 1])
                    pres_cfg["wheel_top_z"] = float(wE[ti, 2])
        if preserved_wheels:
            pres_cfg["has_v31_wheel"] = True

    parts, vr_eye, lenkrad, cutout_win, sp_meta = build_interior(car_id, hull, style, pres_cfg=pres_cfg)
    all_E = []
    all_I = []
    teile = []

    def _push_part(name, gruppe, rolle, E_p, I_p, rough, metal=None, tex=None):
        if len(E_p) == 0 or len(I_p) == 0:
            return
        assert len(E_p) < 65536, f"{car_id}/{name}: >65535 verts ({len(E_p)})"
        ecke0 = int(sum(len(x) for x in all_E))
        index0 = int(sum(len(x) for x in all_I))
        entry = {
            "name": name,
            "gruppe": gruppe,
            "rolle": rolle,
            "ecke0": ecke0,
            "ecken": int(len(E_p)),
            "index0": index0,
            "indizes": int(len(I_p)),
            "rough": round(float(rough), 3),
        }
        if metal is not None:
            entry["metal"] = round(float(metal), 3)
        if tex:
            entry["tex"] = tex
        teile.append(entry)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))

    for pb in parts:
        vs, idxs = pb.finalize_to_arrays()
        if not vs or not idxs:
            continue
        _push_part(
            pb.name, pb.gruppe, pb.rolle,
            np.asarray(vs, dtype=np.float32), np.asarray(idxs, dtype=np.uint16),
            pb.rough, metal=pb.metal,
        )

    for nm, grp, rol, wE, wI, rgh, met, tex in preserved_wheels:
        _push_part(nm, grp, rol, wE, wI, rgh, metal=met, tex=tex)

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{car_id}: NaN/Inf in cockpit vertex"

    avail_auto = {t["name"] for t in hull["meta"].get("teile", [])}
    native_cfg = NATIVE_MIRROR_CARS.get(car_id) or {}
    ck_aus = [nm for nm in native_cfg.get("hide_cockpit", []) if nm in avail_auto]

    meta = {
        "version": 1,
        "style": style,
        "atlas": "img/autos/vr_cockpit_atlas.webp",
        "atlas_n": "img/autos/vr_cockpit_atlas_n.webp",
        "vr_eye": vr_eye,
        "hide_old_interior": car_id in LOWPOLY_OLD_INT,
        "lenkrad": lenkrad,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile,
    }
    if cutout_win is not None:
        meta["cutout_win"] = cutout_win
    if sp_meta:
        meta["spiegel"] = sp_meta
    if pres_cfg.get("cockpitFov") is not None:
        meta["cockpitFov"] = pres_cfg["cockpitFov"]
    if pres_cfg.get("cockpitNeig") is not None:
        meta["cockpitNeig"] = pres_cfg["cockpitNeig"]
    if ck_aus:
        meta["cockpitAusblenden"] = ck_aus

    # Pack directly into k16 format via bin_kompakt.packen with round-trip verification!
    meta_out, b_out = bin_kompakt.packen(meta, E_final, I_final)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2, f"{car_id}: k16 size mismatch"
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final), f"{car_id}: k16 index round-trip mismatch"
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5, f"{car_id}: k16 pos error"

    with open(bin_path, "wb") as f:
        f.write(b_out)
    with io.open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    # Validation
    actual_sz = os.path.getsize(bin_path)
    assert len(E_final) >= 1200, f"{car_id}: too few vertices ({len(E_final)})"
    assert len(I_final) >= 3000, f"{car_id}: too few indices ({len(I_final)})"
    assert any(t["gruppe"] == "lenkrad" for t in teile), f"{car_id}: missing steering wheel"
    assert hull["bx_min"] < vr_eye[0] < hull["bx_max"], f"{car_id}: vr_eye X out of bounds {vr_eye}"
    assert hull["bz_min"] < vr_eye[2] < hull["bz_max"], f"{car_id}: vr_eye Z out of bounds {vr_eye}"
    assert vr_eye[1] < hull["y_roof"] + 0.15, f"{car_id}: vr_eye Y above roof {vr_eye} vs {hull['y_roof']}"

    return int(len(E_final)), int(len(I_final)), actual_sz


def _parse_only_filter():
    argv = sys.argv
    if "--" not in argv:
        return None
    extra = argv[argv.index("--") + 1:]
    only = []
    i = 0
    while i < len(extra):
        arg = extra[i]
        if arg == "--only" and i + 1 < len(extra):
            only.extend(x.strip() for x in extra[i + 1].split(",") if x.strip())
            i += 2
        elif arg.startswith("--only="):
            only.extend(x.strip() for x in arg.split("=", 1)[1].split(",") if x.strip())
            i += 1
        else:
            i += 1
    return set(only) if only else None


def main():
    only_filter = _parse_only_filter()
    targets = sorted(
        d for d in os.listdir(AUTOS_DIR)
        if os.path.isdir(os.path.join(AUTOS_DIR, d))
        and d not in NATIVE_OK
        and d not in SKIP
        and os.path.isfile(os.path.join(AUTOS_DIR, d, "auto.json"))
        and (only_filter is None or d in only_filter)
    )
    if only_filter is not None:
        missing = sorted(only_filter - set(targets))
        if missing:
            raise SystemExit(f"ERROR: --only requested unknown/skipped car(s): {missing}")

    print(f"Blender {bpy.app.version_string}: Modeling VR interiors for {len(targets)} cars...")
    total_bytes = 0
    min_v = 10**9
    max_v = 0
    for cid in targets:
        hull = measure_car_hull(os.path.join(AUTOS_DIR, cid), car_id=cid)
        assert hull is not None, f"Failed to measure hull for {cid}"
        style = (
            "f1" if cid in F1_IDS
            else "rally_group_b" if cid in RALLY_GROUP_B
            else "rally_wrc" if cid in RALLY_WRC
            else "rally_classic" if cid in RALLY_CLASSIC
            else "gt"
        )
        nv, ni, sz = export_cockpit(cid, hull, style)
        total_bytes += sz
        min_v = min(min_v, nv)
        max_v = max(max_v, nv)
        print(f"  OK {cid:18s} [{style:13s}] verts={nv:5d} tris={ni//3:5d} bin={sz//1024:3d}KB eye={[round(x,3) for x in json.load(open(os.path.join(AUTOS_DIR,cid,'cockpit.json')))['vr_eye']]}")

    print(f"\nDONE: {len(targets)} VR cockpits exported | min_verts={min_v} max_verts={max_v} | total={total_bytes/1048576:.2f} MB")


if __name__ == "__main__":
    main()
