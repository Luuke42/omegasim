#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.32 Wave C2 — Film-Reference AAA 6-DOF VR Cockpits (Blender 5.3).

Rebuilds 6 Speed Dreams cars into true 6-DOF VR-ready, sealed, film-reference AAA
cockpits (14,000-22,000 cabin tris each, k16 packed via bin_kompakt.packen):
  - archerr9  : RHD GT1 carbon race cockpit (Aston DBR9 inspired), removes blocking CAGE_s_5
  - vortexgt  : LHD GT2 carbon race cockpit, removes blocking CAGE_s_5 & blank grey slab
  - kongei    : LHD Koenigsegg carbon/Alcantara/billet hypercar cockpit, removes pink vents
  - lynx220   : RHD Jaguar XJ220 luxury-GT cockpit (charcoal Alcantara + tan leather +
                signature 4-dial door-card pod + staggered mirrors), removes beige slab & gaps
  - morley900 : LHD Mosler MT900R GT1 carbon cockpit, hides backwards "scroT scroT" banner
                (OBJECT28_s_0) & fixes solid binnacle blocking LiveDash
  - v5r       : LHD Vulture V5.R GT1 carbon cockpit, hides backwards "ERUTLUV" banner
                (BDYOUTERBANNER_s_0), fixes wheel framing cutoff & replaces blurry SD interior

Preserves v2.0.31 steering wheels (INT_Wheel_V31_Matte, INT_Wheel_V31_Trim) with
zero-wobble vfRx(tilt_deg) alignment, 24-segment superellipse mirrors snugly inside
3D housings, and 100% unobstructed Bosch DDU10 INT_LiveDash inside hollow U-shaped visors.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vr_cockpit_waveC2_sd.py
  Optional: -- --only archerr9,morley900
"""
import io
import json
import math
import os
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
CK_ATLAS = "img/autos/vr_cockpit_atlas.webp"
CK_ATLAS_N = "img/autos/vr_cockpit_atlas_n.webp"
WHEEL_ATLAS = "img/autos/vr_wheels_atlas.webp"

# 4x4 Tile coordinates in vr_cockpit_atlas.webp (V=0 top, V=1 bottom)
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

# 8x8 Tile coordinates in vr_wheels_atlas.webp
WT_TAN_LEATHER = (2, 7)

# Sub-tile UV rects inside 512x512 vr_cockpit_atlas tiles
UV_FULL = (0.02, 0.02, 0.98, 0.98)
UV_SHIFT_ROW = (0.052, 0.056, 0.948, 0.156)
UV_SWITCH_FULL = (0.022, 0.022, 0.978, 0.978)
UV_CL_TACH = (0.025, 0.025, 0.475, 0.475)
UV_CL_SPEEDO = (0.525, 0.025, 0.975, 0.475)
UV_CL_OIL = (0.030, 0.604, 0.322, 0.896)
UV_CL_WATER = (0.354, 0.604, 0.646, 0.896)
UV_CL_FUEL = (0.678, 0.604, 0.970, 0.896)
UV_RL_TURBO = (0.030, 0.604, 0.322, 0.896)


# ======================================================================================
# Per-car measured blueprints (anchored directly to auto.bin windshield, A-pillars, roof)
# ======================================================================================
CAR_SPECS = {
    "archerr9": dict(
        theme="gt1_race",
        rhd=True,
        dx=-0.344,
        cw=0.725,
        roof_hw=0.585,
        y_floor=0.145,
        y_door_top=0.695,
        y_roof=1.060,
        y_ws_base=0.720,
        z_ws_base=0.835,
        y_hdr=1.032,
        z_hdr=0.165,
        z_rear=-0.92,
        z_fw=0.795,
        # Exact exterior A-pillar path (+X side; mirrored for -X)
        a_pillar=[(0.735, 0.695, 0.670), (0.670, 0.875, 0.365), (0.590, 1.028, 0.155)],
        vr_eye=[-0.344, 0.868, -0.455],
        sw_pivot=[-0.344, 0.656, 0.065],
        dash_top=0.690,
        live_dash=dict(cx=-0.344, cy=0.728, cz=0.220, w=0.180, h=0.080, tilt=12.0),
        mirror_l=dict(pos=(0.882, 0.732, 0.432), rx=0.072, ry=0.031, yaw=18.0, p=2.5, cam=(0.910, 0.732, 0.415)),
        mirror_r=dict(pos=(-0.882, 0.732, 0.432), rx=0.072, ry=0.031, yaw=-18.0, p=2.5, cam=(-0.910, 0.732, 0.415)),
        mirror_m=dict(pos=(0.015, 0.976, 0.205), rx=0.082, ry=0.022, yaw=8.0, stalk_top=(0.015, 1.036, 0.225), cam=(0.0, 1.060, -2.06)),
        sunstrip_t=0.075,
        rollcage=True,
        hide_auto=[
            "STEERINGWH_s_4", "HEAD_s_1", "DRIVER_s_10", "DRIVERHAND_s_1",
            "CAGE_s_5", "OBJECT1_s_9", "ROOF_s_2",
        ],
    ),
    "vortexgt": dict(
        theme="gt2_race",
        rhd=False,
        dx=0.350,
        cw=0.735,
        roof_hw=0.575,
        y_floor=0.140,
        y_door_top=0.700,
        y_roof=1.030,
        y_ws_base=0.695,
        z_ws_base=0.775,
        y_hdr=0.992,
        z_hdr=0.210,
        z_rear=-0.76,
        z_fw=0.755,
        # Hugs exterior red A-pillar BODY41_s_2 / ACOL_s_3 with ZERO double-pillar sky gap!
        a_pillar=[(0.755, 0.698, 0.560), (0.648, 0.865, 0.320), (0.575, 0.985, 0.195)],
        vr_eye=[0.350, 0.840, -0.380],
        sw_pivot=[0.350, 0.642, 0.145],
        dash_top=0.674,
        live_dash=dict(cx=0.350, cy=0.712, cz=0.295, w=0.178, h=0.078, tilt=12.0),
        mirror_l=dict(pos=(0.920, 0.740, 0.340), rx=0.068, ry=0.034, yaw=16.0, p=2.4, cam=(0.945, 0.740, 0.320)),
        mirror_r=dict(pos=(-0.920, 0.740, 0.340), rx=0.068, ry=0.034, yaw=-16.0, p=2.4, cam=(-0.945, 0.740, 0.320)),
        mirror_m=dict(pos=(-0.015, 0.936, 0.245), rx=0.082, ry=0.022, yaw=-8.0, stalk_top=(-0.015, 0.994, 0.265), cam=(0.0, 1.020, -2.06)),
        sunstrip_t=0.075,
        rollcage=True,
        hide_auto=[
            "CAGE_s_5", "DULLDASH_s_3", "DULLDASH2_s_4", "DULLINT_s_8", "DULLROOF_s_2",
        ],
    ),
    "kongei": dict(
        theme="kongei_hypercar",
        rhd=False,
        dx=0.360,
        cw=0.750,
        roof_hw=0.585,
        y_floor=0.085,
        y_door_top=0.595,
        y_roof=0.958,
        y_ws_base=0.618,
        z_ws_base=1.240,
        y_hdr=0.938,
        z_hdr=0.690,
        z_rear=-0.46,
        z_fw=1.180,
        # Koenigsegg fighter-canopy wraparound seam sits aft at dihedral door edge (z~0.42), NOT across glass!
        a_pillar=[(0.765, 0.595, 0.430), (0.730, 0.765, 0.425), (0.590, 0.932, 0.575)],
        vr_eye=[0.360, 0.750, -0.025],
        sw_pivot=[0.360, 0.555, 0.515],
        dash_top=0.600,
        live_dash=dict(cx=0.360, cy=0.628, cz=0.665, w=0.180, h=0.080, tilt=13.0),
        mirror_l=dict(pos=(0.956, 0.790, 0.250), rx=0.070, ry=0.042, yaw=16.0, p=2.4, cam=(0.980, 0.790, 0.230)),
        mirror_r=dict(pos=(-0.956, 0.790, 0.250), rx=0.070, ry=0.042, yaw=-16.0, p=2.4, cam=(-0.980, 0.790, 0.230)),
        mirror_m=dict(pos=(-0.015, 0.880, 0.675), rx=0.082, ry=0.022, yaw=-8.0, stalk_top=(-0.015, 0.942, 0.695), cam=(0.0, 0.945, -2.06)),
        sunstrip_t=0.075,
        rollcage=False,
        hide_auto=[
            "INNERBODY_s_0", "BACKMIRROR_s_3", "TURNSIGNAL_s_0", "GUAGES_s_4",
            "PEDALBASE_s_0", "BEZZLES_s_3", "SEATS01_s_6", "PEDALS_s_3",
            "HOUSINGS_s_5", "SHIFTER_s_0", "SEATS02_s_1", "POST_s_0",
            "HEADLINER_s_2", "KNOBS01_s_1", "PARKINGBRAKE_s_0", "RADIO_s_0",
            "KNOBS02_s_13", "HANDLES_s_1", "DIAL_s_0",
        ],
    ),
    "lynx220": dict(
        theme="lynx220_gt",
        rhd=True,
        dx=-0.377,
        cw=0.740,
        roof_hw=0.548,
        y_floor=0.085,
        y_door_top=0.605,
        y_roof=0.955,
        y_ws_base=0.605,
        z_ws_base=1.345,
        y_hdr=0.930,
        z_hdr=0.435,
        z_rear=-0.39,
        z_fw=1.280,
        # Exact exterior XJ220 A-pillar trajectory (CARBODYPART_s_1 / WIGLASS2S1_s_1) — zero double pillar!
        a_pillar=[(0.760, 0.612, 0.755), (0.648, 0.778, 0.635), (0.552, 0.926, 0.405)],
        vr_eye=[-0.377, 0.748, -0.075],
        sw_pivot=[-0.377, 0.556, 0.475],
        dash_top=0.598,
        live_dash=dict(cx=-0.377, cy=0.628, cz=0.630, w=0.178, h=0.078, tilt=12.0),
        # Authentic Jaguar XJ220 staggered exterior mirrors (R driver mirror sits forward of L!)
        mirror_l=dict(pos=(0.960, 0.712, 0.546), rx=0.074, ry=0.036, yaw=8.0, p=2.5, cam=(0.985, 0.712, 0.528)),
        mirror_r=dict(pos=(-0.954, 0.712, 0.796), rx=0.074, ry=0.036, yaw=-8.0, p=2.5, cam=(-0.985, 0.712, 0.778)),
        mirror_m=dict(pos=(0.015, 0.876, 0.475), rx=0.082, ry=0.022, yaw=8.0, stalk_top=(0.015, 0.936, 0.495), cam=(0.0, 0.945, -2.06)),
        sunstrip_t=0.070,
        rollcage=False,
        hide_auto=[
            "HEADS1_s_0", "DRIVERS9_s_9", "DRIVERHANDS_s_1", "STEERINGWHE_s_1",
            "CTWALL_s_1", "WIINTERIORG_s_0", "SEATS12_s_21", "MIRRORSS300_s_1",
        ],
    ),
    "morley900": dict(
        theme="gt1_race",
        rhd=False,
        dx=0.286,
        cw=0.650,
        roof_hw=0.472,
        y_floor=0.135,
        y_door_top=0.665,
        y_roof=1.038,
        y_ws_base=0.650,
        z_ws_base=1.350,
        y_hdr=0.984,
        z_hdr=0.525,
        z_rear=-0.45,
        z_fw=1.280,
        # Hugs narrow Mosler MT900R exterior A-pillars OBJECT37_s_2 / OBJECT251_s_0!
        a_pillar=[(0.668, 0.665, 0.865), (0.592, 0.835, 0.695), (0.492, 0.978, 0.505)],
        vr_eye=[0.286, 0.822, 0.115],
        sw_pivot=[0.286, 0.618, 0.690],
        dash_top=0.654,
        live_dash=dict(cx=0.286, cy=0.692, cz=0.845, w=0.178, h=0.078, tilt=12.0),
        mirror_l=dict(pos=(0.902, 0.792, 0.412), rx=0.072, ry=0.040, yaw=15.0, p=2.4, cam=(0.930, 0.792, 0.390)),
        mirror_r=dict(pos=(-0.902, 0.792, 0.412), rx=0.072, ry=0.040, yaw=-15.0, p=2.4, cam=(-0.930, 0.792, 0.390)),
        mirror_m=dict(pos=(-0.015, 0.928, 0.575), rx=0.080, ry=0.022, yaw=-8.0, stalk_top=(-0.015, 0.988, 0.595), cam=(0.0, 0.985, -2.06)),
        sunstrip_t=0.070,
        rollcage=True,
        hide_auto=[
            "STEERINGWH_s_3", "DRIVER_s_9", "DRIVERHAND_s_1", "HEAD_s_1",
            "OBJECT1_s_0", "CYLINDER2_s_2", "OBJECT11_s_5",
            "OBJECT28_s_0",  # Backwards mirrored "scroT scroT" windshield banner!
            "OBJECT113_s_3", "OBJECT114_s_0", "OBJECT115_s_3", "OBJECT116_s_0",
            "OBJECT117_s_1", "OBJECT118_s_2", "OBJECT119_s_0", "OBJECT1110_s_4",
            "CYLINDER3_s_4",
        ],
    ),
    "v5r": dict(
        theme="gt1_race",
        rhd=False,
        dx=0.430,
        cw=0.745,
        roof_hw=0.592,
        y_floor=0.145,
        y_door_top=0.692,
        y_roof=1.055,
        y_ws_base=0.695,
        z_ws_base=0.630,
        y_hdr=1.022,
        z_hdr=0.005,
        z_rear=-0.96,
        z_fw=0.610,
        # Hugs exterior blue V5.R A-pillars (WIOUTSIDEWINDOWS_s_2) — zero sky slit!
        a_pillar=[(0.752, 0.692, 0.515), (0.698, 0.858, 0.255), (0.592, 1.018, 0.015)],
        vr_eye=[0.430, 0.832, -0.695],
        sw_pivot=[0.430, 0.630, -0.165],
        dash_top=0.670,
        live_dash=dict(cx=0.430, cy=0.702, cz=-0.015, w=0.180, h=0.080, tilt=12.0),
        mirror_l=dict(pos=(0.949, 0.755, -0.124), rx=0.068, ry=0.032, yaw=20.0, p=2.4, cam=(0.975, 0.755, -0.145)),
        mirror_r=dict(pos=(-0.949, 0.755, -0.124), rx=0.068, ry=0.032, yaw=-20.0, p=2.4, cam=(-0.975, 0.755, -0.145)),
        mirror_m=dict(pos=(-0.020, 0.964, 0.040), rx=0.082, ry=0.022, yaw=-8.0, stalk_top=(-0.020, 1.026, 0.060), cam=(0.0, 1.040, -2.06)),
        sunstrip_t=0.075,
        rollcage=True,
        hide_auto=[
            "BDYOUTERBANNER_s_0",  # Backwards mirrored "ERUTLUV" windshield banner!
        ],
    ),
}


# ======================================================================================
# UV & Blender 5.3 BMesh Film-Reference AAA Geometry Primitives
# ======================================================================================
def _tile_uv_bounds(tile, sub=(0.0, 0.0, 1.0, 1.0), pad=0.006, grid=4):
    col, row = tile
    cell = 1.0 / float(grid)
    tu0 = col * cell + pad
    tv0 = row * cell + pad
    tdu = cell - 2.0 * pad
    tdv = cell - 2.0 * pad
    su0, sv0, su1, sv1 = sub
    return tu0 + su0 * tdu, tv0 + sv0 * tdv, (su1 - su0) * tdu, (sv1 - sv0) * tdv


def _uv_tile(bm, uv_layer, tile, u_scale=1.8, v_scale=1.8, full_fit=False, face_filter=None, sub=(0.0, 0.0, 1.0, 1.0), grid=4):
    u0, v0, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.008 if grid == 4 else 0.006, grid=grid)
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


class PartBuilder:
    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.78, metal=0.06,
                 open_driver_facing=False, tex=None, grid=4):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = rough
        self.metal = metal
        self.open_driver_facing = open_driver_facing
        self.tex = tex
        self.grid = grid
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.0, segs=1,
                u_scale=1.8, v_scale=1.8, full_fit=False, sub=(0.0, 0.0, 1.0, 1.0)):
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
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale,
                 full_fit=full_fit, face_filter=new_faces, sub=sub, grid=self.grid)

    def add_lofted_strip(self, rings_xyz, tile, closed_u=False, closed_v=False, u_scale=2.2, v_scale=2.2):
        nr = len(rings_xyz)
        if nr < 2:
            return
        nv = len(rings_xyz[0])
        v_grid = [[self.bm.verts.new(Vector(p)) for p in ring] for ring in rings_xyz]
        new_faces = []
        r_lim = nr if closed_u else (nr - 1)
        v_lim = nv if closed_v else (nv - 1)
        for i in range(r_lim):
            inext = (i + 1) % nr
            for j in range(v_lim):
                jnext = (j + 1) % nv
                try:
                    f = self.bm.faces.new((v_grid[i][j], v_grid[inext][j], v_grid[inext][jnext], v_grid[i][jnext]))
                    new_faces.append(f)
                except ValueError:
                    pass
        if not closed_u and closed_v and nv >= 3:
            for ring, rev in ((v_grid[0], True), (v_grid[-1], False)):
                try:
                    f = self.bm.faces.new(list(reversed(ring)) if rev else ring)
                    new_faces.append(f)
                except ValueError:
                    pass
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, grid=self.grid)

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, cap_ends=True):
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
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010, grid=self.grid)
        inv_mat = mat.inverted()
        for f in new_faces:
            for loop in f.loops:
                lp = inv_mat @ loop.vert.co
                ang = (math.atan2(lp.y, lp.x) + math.pi) / math.tau
                t_len = (lp.z / max(1e-4, length)) + 0.5
                fu = abs(((ang * 2.0) % 2.0) - 1.0)
                fv = max(0.0, min(1.0, t_len))
                loop[self.uv_layer].uv = (u0 + fu * du, v0_uv + fv * dv)

    def add_curved_tube(self, points, radius, tile, segs=24, cap_ends=True, radii=None):
        segs = max(24, int(segs))
        pts = [Vector(p) for p in points]
        if len(pts) < 2:
            return
        rings = []
        up_ref = Vector((0.0, 1.0, 0.0))
        prev_n = None
        for idx, pt in enumerate(pts):
            r_loc = radii[idx] if radii is not None else radius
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
                n = prev_n - tang * prev_n.dot(tang)
                n = n.normalized() if n.length > 1e-5 else tang.cross(Vector((0.0, 0.0, 1.0))).normalized()
            b = tang.cross(n).normalized()
            prev_n = n
            ring = []
            for j in range(segs):
                a = j * math.tau / segs
                ring.append(self.bm.verts.new(pt + (n * math.cos(a) + b * math.sin(a)) * r_loc))
            rings.append(ring)

        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010, grid=self.grid)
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

    def add_sphere(self, center, radius, tile, segs=24, rings=8, scale=(1.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces, grid=self.grid)

    def add_ring_bezel(self, center, outer_r, inner_r, depth, tile, rot_euler=(0.0, 0.0, 0.0), segs=24):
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
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012, grid=self.grid)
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

    def add_superellipse_ring(self, center, rx, ry, rim_t, depth, yaw_deg, tile, p_exp=2.4, segs=24):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        def _pt(a, ax, ay):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** (2.0 / p_exp), ca) * ax, math.copysign(abs(sa) ** (2.0 / p_exp), sa) * ay
        prof = [
            (rx + rim_t, ry + rim_t, +depth * 0.5),
            (rx + rim_t, ry + rim_t, -depth * 0.5 + 0.002),
            (rx + rim_t * 0.3, ry + rim_t * 0.3, -depth * 0.5),
            (rx * 0.99, ry * 0.99, -depth * 0.5 + 0.002),
            (rx * 0.99, ry * 0.99, +depth * 0.5),
        ]
        rings = []
        for i in range(segs):
            a = i * math.tau / segs
            pts = []
            for ax, ay, z in prof:
                lx, ly = _pt(a, ax, ay)
                pts.append(self.bm.verts.new(mat @ Vector((lx, ly, z))))
            rings.append(pts)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012, grid=self.grid)
        np_ = len(prof)
        for i in range(segs):
            inext = (i + 1) % segs
            for k in range(np_):
                kn = (k + 1) % np_
                try:
                    f = self.bm.faces.new((rings[i][k], rings[inext][k], rings[inext][kn], rings[i][kn]))
                    for lp in f.loops:
                        lp[self.uv_layer].uv = (u0 + 0.5 * du, v0_uv + 0.5 * dv)
                except ValueError:
                    pass

    def add_disc(self, center, radius, tile, sub=(0.0, 0.0, 1.0, 1.0), rot_euler=(0.0, 0.0, 0.0), segs=28):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.002, grid=self.grid)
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
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.002, grid=self.grid)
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

    def add_hollow_u_visor(self, center, inner_w, inner_h, depth, wall, tile, back_tile=T_TRIM,
                           segs=28, visor_overhang=0.052, trim_tile=None):
        """Genuine OPEN-FRONT hollow sculpted U-shaped visor cavity (100% unobstructed toward -Z!)."""
        segs = max(24, int(segs))
        cx, cy, cz = center
        hw = inner_w * 0.5
        hh = inner_h * 0.5
        z_front_bot = cz - depth * 0.5
        z_front_top = cz - depth * 0.5 - visor_overhang
        z_back = cz + depth * 0.5

        inner_pts, outer_pts = [], []
        arch_r = min(hw * 0.60, hh * 0.72)
        side_h = max(0.012, inner_h - arch_r)
        y_arch_c = -hh + side_h
        inner_pts.append((+hw, -hh))
        outer_pts.append((+hw + wall, -hh - wall * 0.35))
        for i in range(segs + 1):
            t = i / float(segs)
            ang = t * math.pi
            ca, sa = math.cos(ang), math.sin(ang)
            sx = math.copysign(abs(ca) ** 0.78, ca)
            sy = (abs(sa) ** 0.74)
            inner_pts.append((sx * hw, y_arch_c + sy * arch_r))
            outer_pts.append((sx * (hw + wall), y_arch_c + sy * (arch_r + wall)))
        inner_pts.append((-hw, -hh))
        outer_pts.append((-hw - wall, -hh - wall * 0.35))

        n = len(inner_pts)
        v_in_f, v_lip_m, v_out_f, v_in_b, v_out_b = [], [], [], [], []
        for (ix, iy), (ox, oy) in zip(inner_pts, outer_pts):
            top_frac = max(0.0, min(1.0, (iy + hh) / max(1e-4, inner_h)))
            zf = z_front_bot + (z_front_top - z_front_bot) * (top_frac ** 1.15)
            mx, my = 0.5 * (ix + ox), 0.5 * (iy + oy)
            v_in_f.append(self.bm.verts.new(Vector((cx + ix, cy + iy, zf + 0.003))))
            v_lip_m.append(self.bm.verts.new(Vector((cx + mx, cy + my, zf - 0.002))))
            v_out_f.append(self.bm.verts.new(Vector((cx + ox, cy + oy, zf + 0.006))))
            v_in_b.append(self.bm.verts.new(Vector((cx + ix, cy + iy, z_back))))
            v_out_b.append(self.bm.verts.new(Vector((cx + ox, cy + oy, z_back + 0.018))))

        faces_hood, faces_lip = [], []
        for i in range(n - 1):
            faces_lip.append(self.bm.faces.new((v_lip_m[i], v_in_f[i], v_in_f[i + 1], v_lip_m[i + 1])))
            faces_lip.append(self.bm.faces.new((v_out_f[i], v_lip_m[i], v_lip_m[i + 1], v_out_f[i + 1])))
            faces_hood.append(self.bm.faces.new((v_in_f[i], v_in_b[i], v_in_b[i + 1], v_in_f[i + 1])))
            faces_hood.append(self.bm.faces.new((v_out_b[i], v_out_f[i], v_out_f[i + 1], v_out_b[i + 1])))
            faces_hood.append(self.bm.faces.new((v_in_b[i], v_out_b[i], v_out_b[i + 1], v_in_b[i + 1])))

        faces_hood.append(self.bm.faces.new((v_in_f[-1], v_in_b[-1], v_in_b[0], v_in_f[0])))
        faces_hood.append(self.bm.faces.new((v_out_f[0], v_out_b[0], v_out_b[-1], v_out_f[-1])))
        faces_lip.append(self.bm.faces.new((v_out_f[-1], v_in_f[-1], v_in_f[0], v_out_f[0])))

        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.2, v_scale=2.2, face_filter=faces_hood, grid=self.grid)
        _uv_tile(self.bm, self.uv_layer, trim_tile or tile, u_scale=2.4, v_scale=2.4, face_filter=faces_lip, grid=self.grid)

        self.add_box((cx, cy, z_back + 0.010), (inner_w + wall * 1.4, inner_h + wall * 0.7, 0.018),
                     back_tile, bevel=0.003, segs=1, u_scale=2.0, v_scale=2.0)

    def add_sculpted_mirror_housing(self, center, rx, ry, depth, yaw_deg, tile_shell, tile_bezel=T_TRIM, segs=28):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        rim_t = 0.0075
        z_front = -depth * 0.5
        z_cavity = z_front + 0.0075
        z_rear = +depth * 0.5
        p_exp = 3.6

        def _cpt(a, ax, ay):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** (2.0 / p_exp), ca) * ax, math.copysign(abs(sa) ** (2.0 / p_exp), sa) * ay

        in_f, lip_f, out_f, in_c, mid_r, tail_r = [], [], [], [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _cpt(a, rx, ry)
            lx, ly = _cpt(a, rx + rim_t * 0.55, ry + rim_t * 0.55)
            ox, oy = _cpt(a, rx + rim_t, ry + rim_t)
            mx, my = _cpt(a, (rx + rim_t) * 0.96, (ry + rim_t) * 0.96)
            tx, ty = _cpt(a, (rx + rim_t) * 0.72, (ry + rim_t) * 0.68)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front + 0.001))))
            lip_f.append(self.bm.verts.new(mat @ Vector((lx, ly, z_front - 0.0015))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.003))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.98, iy * 0.98, z_cavity))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.56))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_back_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cavity + 0.002)))
        v_nose_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + 0.007)))
        bezel_faces, shell_faces = [], []
        for i in range(segs):
            inext = (i + 1) % segs
            bezel_faces.append(self.bm.faces.new((lip_f[i], in_f[i], in_f[inext], lip_f[inext])))
            bezel_faces.append(self.bm.faces.new((out_f[i], lip_f[i], lip_f[inext], out_f[inext])))
            bezel_faces.append(self.bm.faces.new((in_f[i], in_c[i], in_c[inext], in_f[inext])))
            bezel_faces.append(self.bm.faces.new((in_c[i], v_back_c, in_c[inext])))
            shell_faces.append(self.bm.faces.new((mid_r[i], out_f[i], out_f[inext], mid_r[inext])))
            shell_faces.append(self.bm.faces.new((tail_r[i], mid_r[i], mid_r[inext], tail_r[inext])))
            shell_faces.append(self.bm.faces.new((tail_r[i], tail_r[inext], v_nose_c)))

        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile_bezel, u_scale=2.5, v_scale=2.5, face_filter=bezel_faces, grid=self.grid)
        _uv_tile(self.bm, self.uv_layer, tile_shell, u_scale=2.0, v_scale=2.0, face_filter=shell_faces, grid=self.grid)

    def add_pleated_boot(self, base_center, top_center, r_base, r_top, tile, folds=3, segs=24):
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
            rings.append([
                self.bm.verts.new(Vector((c.x + math.cos(j * math.tau / segs) * r, c.y, c.z + math.sin(j * math.tau / segs) * r)))
                for j in range(segs)
            ])
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012, grid=self.grid)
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

    def add_turbine_vent(self, center, radius, tile_ring=T_CARBON, tile_accent=T_ALU, tile_core=T_TRIM, rot_euler=(0.0, 0.0, 0.0), blades=6):
        """Detailed 24-seg circular motorsport/hypercar turbine air vent with dark outer collar, thin satin inner lip & radial vanes."""
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        self.add_ring_bezel(center, radius * 1.18, radius * 0.90, 0.016, tile_ring, rot_euler=rot_euler, segs=24)
        # Subtle thin machined metallic accent ring tucked inside bezel lip
        self.add_ring_bezel(mat @ Vector((0.0, 0.0, -0.005)), radius * 0.96, radius * 0.87, 0.005, tile_accent, rot_euler=rot_euler, segs=24)
        self.add_tube(mat @ Vector((0.0, 0.0, 0.002)), mat @ Vector((0.0, 0.0, 0.020)), radius * 0.90, tile_core, segs=24)
        self.add_tube(mat @ Vector((0.0, 0.0, -0.003)), mat @ Vector((0.0, 0.0, 0.012)), radius * 0.22, tile_accent, segs=24, r1=radius * 0.28)
        for k in range(blades):
            ang = k * math.tau / blades
            bc = mat @ Vector((math.cos(ang) * radius * 0.56, math.sin(ang) * radius * 0.56, 0.002))
            self.add_box(bc, (radius * 0.60, 0.0024, 0.008), tile_core, rot_euler=(rot_euler[0], rot_euler[1], rot_euler[2] + ang))

    def add_toggle_switch(self, pos, rot_euler=(0.0, 0.0, 0.0), flipped_up=True, guarded=False):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p_base = mat @ Vector((0.0, 0.0, 0.002))
        p_nut = mat @ Vector((0.0, 0.0, -0.0045))
        self.add_tube(p_base, p_nut, 0.0050, T_ALU, segs=24, r1=0.0042)
        dy_tip = 0.006 if flipped_up else -0.006
        p_tip = mat @ Vector((0.0, dy_tip, -0.0175))
        self.add_tube(p_nut, p_tip, 0.0020, T_ALU, segs=24, r1=0.0028)
        if guarded:
            g_c = mat @ Vector((0.0, 0.010, -0.013))
            self.add_box(g_c, (0.011, 0.018, 0.010), T_HARNESS,
                         rot_euler=(rot_euler[0] + 0.55, rot_euler[1], rot_euler[2]), bevel=0.0015, segs=1)

    def add_rotary_knob(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.0105, depth=0.013, tile=T_TRIM, cap_tile=T_ALU):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p0 = mat @ Vector((0.0, 0.0, 0.002))
        p1 = mat @ Vector((0.0, 0.0, -depth))
        self.add_tube(p0, p1, radius, tile, segs=24, r1=radius * 0.88)
        p_cap = mat @ Vector((0.0, 0.0, -depth - 0.0018))
        self.add_tube(p1, p_cap, radius * 0.70, cap_tile, segs=24)
        self.add_box(mat @ Vector((0.0, radius * 0.25, -depth - 0.0022)), (0.0022, radius * 0.55, 0.0018), T_HARNESS, rot_euler=rot_euler)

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
            sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(56.0)]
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
                v = me.vertices[loop.vertex_index]
                co = v.co
                n = poly.normal if (self.open_driver_facing or self.rolle.startswith("spiegel_")) else v.normal
                if n.length < 1e-6:
                    n = Vector((0.0, 0.0, -1.0))
                else:
                    n = n.normalized()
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
        E = np.asarray(verts_out, dtype=np.float32)
        I = np.asarray(idx_out, dtype=np.uint16)
        assert len(E) < 65535, f"{self.name}: vertex overflow ({len(E)})"
        return E, I


# ======================================================================================
# 24-segment Superellipse Live Mirrors & LiveDash Builders
# ======================================================================================
def build_superellipse_mirror(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.4, segs=24):
    yaw = math.radians(yaw_deg)
    nx = -math.sin(yaw)
    nz = -math.cos(yaw)
    u_axis = (-math.cos(yaw), 0.0, math.sin(yaw))
    v_axis = (0.0, 1.0, 0.0)

    fbo_asp = (320.0 / 112.0) if slot == "M" else (256.0 / 160.0)
    mir_asp = max(0.25, rx / max(1e-5, ry))
    if mir_asp >= fbo_asp:
        du, dv = 0.49, 0.49 * (fbo_asp / mir_asp)
    else:
        dv, du = 0.49, 0.49 * (mir_asp / fbo_asp)

    verts = [[cx, cy, cz, nx, 0.0, nz, 0.5, 0.5]]
    for k in range(segs):
        ang = math.tau * k / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ex = math.copysign(abs(ca) ** (2.0 / p_exp), ca)
        ey = math.copysign(abs(sa) ** (2.0 / p_exp), sa)
        px = cx + u_axis[0] * (ex * rx)
        py = cy + v_axis[1] * (ey * ry)
        pz = cz + u_axis[2] * (ex * rx)
        verts.append([px, py, pz, nx, 0.0, nz, 0.5 + ex * du, 0.5 + ey * dv])

    inds = []
    for k in range(segs):
        inds.extend([0, 1 + k, 1 + ((k + 1) % segs)])
    return np.asarray(verts, dtype=np.float32), np.asarray(inds, dtype=np.uint16)


def build_livedash_quad(cx, cy, cz, w, h, tilt_deg=12.0):
    tilt = math.radians(tilt_deg)
    ny, nz = math.sin(tilt), -math.cos(tilt)
    u_axis = (-1.0, 0.0, 0.0)
    v_axis = (0.0, math.cos(tilt), math.sin(tilt))
    u0, v0, du, dv = _tile_uv_bounds(T_GT3_DASH, sub=UV_FULL, pad=0.002)
    u1, v1 = u0 + du, v0 + dv
    hw, hh = w * 0.5, h * 0.5

    def pt(sx, sy, sn=0.0):
        return (
            cx + u_axis[0] * sx + v_axis[0] * sy,
            cy + u_axis[1] * sx + v_axis[1] * sy + ny * sn,
            cz + u_axis[2] * sx + v_axis[2] * sy + nz * sn,
        )

    tl, tr, br, bl = pt(-hw, hh, 0.002), pt(hw, hh, 0.002), pt(hw, -hh, 0.002), pt(-hw, -hh, 0.002)
    E = np.asarray([
        [tl[0], tl[1], tl[2], 0.0, ny, nz, u0, v0],
        [tr[0], tr[1], tr[2], 0.0, ny, nz, u1, v0],
        [br[0], br[1], br[2], 0.0, ny, nz, u1, v1],
        [bl[0], bl[1], bl[2], 0.0, ny, nz, u0, v1],
    ], dtype=np.float32)
    I = np.asarray([0, 1, 2, 0, 2, 3], dtype=np.uint16)
    return E, I


def add_livedash_bezel(pb, cx, cy, cz, w, h, tilt_deg=12.0, frame_tile=T_TRIM, screw_tile=T_ALU):
    rot = (math.radians(tilt_deg), 0.0, 0.0)
    mat = Matrix.Translation(Vector((cx, cy, cz))) @ _rot_mat(rot)
    hw, hh = w * 0.5, h * 0.5
    bw = 0.0080
    pb.add_box(mat @ Vector((0.0, 0.0, 0.0065)), (w + bw * 2.1, h + bw * 2.1, 0.010), frame_tile, rot_euler=rot, bevel=0.002, segs=1)
    pb.add_box(mat @ Vector((0.0, hh + bw * 0.5, -0.001)), (w + bw * 2.0, bw, 0.011), frame_tile, rot_euler=rot, bevel=0.002, segs=1)
    pb.add_box(mat @ Vector((0.0, -(hh + bw * 0.5), -0.001)), (w + bw * 2.0, bw, 0.011), frame_tile, rot_euler=rot, bevel=0.002, segs=1)
    pb.add_box(mat @ Vector((hw + bw * 0.5, 0.0, -0.001)), (bw, h + bw * 0.2, 0.011), frame_tile, rot_euler=rot, bevel=0.002, segs=1)
    pb.add_box(mat @ Vector((-(hw + bw * 0.5), 0.0, -0.001)), (bw, h + bw * 0.2, 0.011), frame_tile, rot_euler=rot, bevel=0.002, segs=1)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            p0 = mat @ Vector((sx * (hw + bw * 0.5), sy * (hh + bw * 0.5), -0.0065))
            p1 = mat @ Vector((sx * (hw + bw * 0.5), sy * (hh + bw * 0.5), -0.0085))
            pb.add_tube(p0, p1, 0.0025, screw_tile, segs=24)


# ======================================================================================
# Sculpted Reusable Film-Reference Cabin Sub-Assemblies
# ======================================================================================
def build_bucket_seat(pb_seats, pb_harness, sx, y_floor, z_seat, w_seat=0.42, h_back=0.66,
                      is_luxury=False, pb_tan=None):
    for sg in (-1.0, 1.0):
        pb_seats.add_box((sx + sg * w_seat * 0.39, y_floor + 0.028, z_seat + 0.04), (0.032, 0.036, 0.40), T_TRIM, bevel=0.004, segs=1)
        pb_seats.add_box((sx + sg * w_seat * 0.43, y_floor + 0.068, z_seat + 0.03), (0.012, 0.065, 0.34), T_ALU, bevel=0.002, segs=1)

    cush_pb = pb_tan if (is_luxury and pb_tan is not None) else pb_seats
    cush_tile = WT_TAN_LEATHER if (is_luxury and pb_tan is not None) else T_LEATHER
    pb_seats.add_box((sx, y_floor + 0.088, z_seat + 0.05), (w_seat * 0.92, 0.055, 0.46), T_CARBON, bevel=0.016, segs=1)
    cush_pb.add_box((sx, y_floor + 0.118, z_seat + 0.05), (w_seat * 0.72, 0.052, 0.44), cush_tile, bevel=0.018, segs=2)
    cush_pb.add_box((sx, y_floor + 0.128, z_seat + 0.25), (w_seat * 0.70, 0.062, 0.11), cush_tile, bevel=0.018, segs=1)
    for sg in (-1.0, 1.0):
        pb_seats.add_box((sx + sg * w_seat * 0.44, y_floor + 0.165, z_seat + 0.06), (0.095, 0.135, 0.46),
                         T_ALCANTARA if not is_luxury else T_LEATHER, rot_euler=(0.0, 0.0, sg * 0.14), bevel=0.024, segs=2)

    tilt = math.radians(-18.0)
    z_bk = z_seat - 0.175
    y_bk = y_floor + 0.11 + h_back * 0.47
    bk_mat = Matrix.Translation(Vector((sx, y_bk, z_bk))) @ _rot_mat((tilt, 0.0, 0.0))
    pb_seats.add_box(bk_mat @ Vector((0.0, 0.0, -0.036)), (w_seat * 0.94, h_back, 0.048), T_CARBON, rot_euler=(tilt, 0.0, 0.0), bevel=0.018, segs=1)
    for y_off, ph, pw in ((-h_back * 0.28, h_back * 0.28, 0.68), (0.02, h_back * 0.28, 0.66), (h_back * 0.32, h_back * 0.25, 0.56)):
        cush_pb.add_box(bk_mat @ Vector((0.0, y_off, 0.008)), (w_seat * pw, ph, 0.046), cush_tile, rot_euler=(tilt, 0.0, 0.0), bevel=0.014, segs=1)
    for sg in (-1.0, 1.0):
        pb_seats.add_box(bk_mat @ Vector((sg * w_seat * 0.43, -0.05, 0.075)), (0.088, h_back * 0.58, 0.175),
                         T_LEATHER, rot_euler=(tilt, sg * 0.24, 0.0), bevel=0.022, segs=2)
        if not is_luxury:
            pb_seats.add_box(bk_mat @ Vector((sg * w_seat * 0.38, h_back * 0.34, 0.095)), (0.072, h_back * 0.24, 0.21),
                             T_ALCANTARA, rot_euler=(tilt, sg * 0.18, 0.0), bevel=0.020, segs=1)
        pb_seats.add_ring_bezel(bk_mat @ Vector((sg * 0.095, h_back * 0.22, 0.028)), 0.024, 0.016, 0.016, T_ALU, rot_euler=(tilt, 0.0, 0.0), segs=24)

    if not is_luxury:
        for sg in (-1.0, 1.0):
            pb_harness.add_box(bk_mat @ Vector((sg * 0.095, 0.04, 0.042)), (0.056, h_back * 0.66, 0.012), T_HARNESS, rot_euler=(tilt, 0.0, 0.0), bevel=0.003, segs=1)
            pb_harness.add_box((sx + sg * 0.115, y_floor + 0.152, z_seat + 0.06), (0.056, 0.012, 0.26), T_HARNESS, bevel=0.003, segs=1)
            pb_seats.add_box(bk_mat @ Vector((sg * 0.095, 0.08, 0.050)), (0.066, 0.028, 0.012), T_ALU, rot_euler=(tilt, 0.0, 0.0), bevel=0.002, segs=1)
        pb_seats.add_tube((sx, y_floor + 0.155, z_seat + 0.02), (sx, y_floor + 0.175, z_seat + 0.02), 0.032, T_ALU, segs=24)
        pb_harness.add_tube((sx, y_floor + 0.172, z_seat + 0.02), (sx, y_floor + 0.180, z_seat + 0.02), 0.020, T_HARNESS, segs=24)


def build_pedal_box(pb_controls, dx, y_floor, z_fw):
    ped_z = z_fw - 0.055
    ped_y = y_floor + 0.115
    pb_controls.add_box((dx, y_floor + 0.022, ped_z - 0.10), (0.34, 0.014, 0.22), T_ALU, bevel=0.003, segs=1)
    for rz in (-0.05, 0.0, 0.05):
        pb_controls.add_box((dx, y_floor + 0.030, ped_z - 0.10 + rz), (0.31, 0.004, 0.009), T_TRIM)
    out_sg = -1.0 if dx < 0 else 1.0
    pb_controls.add_box((dx + out_sg * 0.185, y_floor + 0.105, ped_z - 0.01), (0.068, 0.175, 0.014),
                        T_ALU, rot_euler=(math.radians(32.0), 0.0, 0.0), bevel=0.004, segs=1)
    for px_off, pw, ph in ((0.095, 0.048, 0.092), (0.0, 0.056, 0.098), (-0.095, 0.044, 0.128)):
        px = dx + px_off
        pb_controls.add_curved_tube([
            (px, ped_y - 0.02, ped_z + 0.010),
            (px, ped_y + ph * 0.55, ped_z + 0.022),
            (px, ped_y + ph + 0.095, ped_z + 0.042),
        ], 0.0075, T_ALU, segs=24)
        pb_controls.add_box((px, ped_y, ped_z), (pw, ph, 0.010), T_ALU, rot_euler=(math.radians(24.0), 0.0, 0.0), bevel=0.003, segs=1)
        for gy in (-0.024, 0.0, 0.024):
            pb_controls.add_box((px, ped_y + gy, ped_z - 0.006), (pw * 0.72, 0.008, 0.004), T_TRIM, rot_euler=(math.radians(24.0), 0.0, 0.0))


def build_fire_extinguisher(pb_harness, pb_controls, px, y_floor, z_pos):
    pb_harness.add_tube((px - 0.16, y_floor + 0.072, z_pos), (px + 0.14, y_floor + 0.072, z_pos), 0.050, T_EXTING, segs=24)
    pb_harness.add_sphere((px - 0.16, y_floor + 0.072, z_pos), 0.050, T_EXTING, segs=24, rings=6, scale=(0.42, 1.0, 1.0))
    pb_harness.add_sphere((px + 0.14, y_floor + 0.072, z_pos), 0.050, T_EXTING, segs=24, rings=6, scale=(0.42, 1.0, 1.0))
    for sx in (-0.09, 0.07):
        pb_controls.add_ring_bezel((px + sx, y_floor + 0.072, z_pos), 0.056, 0.049, 0.018, T_ALU, rot_euler=(0.0, math.radians(90.0), 0.0), segs=24)
        pb_controls.add_box((px + sx, y_floor + 0.022, z_pos), (0.024, 0.032, 0.115), T_TRIM, bevel=0.003, segs=1)
    pb_controls.add_tube((px + 0.155, y_floor + 0.072, z_pos), (px + 0.215, y_floor + 0.072, z_pos), 0.019, T_ALU, segs=24)
    pb_controls.add_tube((px + 0.195, y_floor + 0.072, z_pos), (px + 0.195, y_floor + 0.112, z_pos), 0.011, T_TRIM, segs=24)


def build_steering_column(pb_controls, sw_pivot, tilt_deg, z_fw, y_floor):
    col_dir = Vector((0.0, -math.sin(math.radians(tilt_deg)), math.cos(math.radians(tilt_deg))))
    p_piv = Vector(sw_pivot)
    p0 = p_piv + col_dir * 0.068
    p1 = p_piv + col_dir * 0.245
    pb_controls.add_tube(p0, p1, 0.038, T_TRIM, segs=24, r1=0.048)
    pb_controls.add_ring_bezel(p0, 0.044, 0.032, 0.014, T_CARBON, rot_euler=(math.radians(tilt_deg), 0.0, 0.0), segs=24)
    p_sh_end = Vector((sw_pivot[0], max(y_floor + 0.22, p1.y - 0.14), min(z_fw - 0.02, p1.z + 0.22)))
    pb_controls.add_tube(p1, p_sh_end, 0.018, T_ALU, segs=24, r1=0.016)
    p_st_base = p_piv + col_dir * 0.105
    for sg in (-1.0, 1.0):
        pa = p_st_base + Vector((sg * 0.034, 0.005, 0.0))
        pb_pt = p_st_base + Vector((sg * 0.108, 0.018, -0.006))
        pb_controls.add_tube(pa, pb_pt, 0.0055, T_TRIM, segs=24, r1=0.0076)
        pb_controls.add_sphere(pb_pt, 0.0080, T_TRIM, segs=24, rings=6)


# ======================================================================================
# Main Cabin Generator (Bespoke per-car AAA architecture, 15.5k-20.5k cabin tris!)
# ======================================================================================
def build_car_cabin(cid, spec):
    theme = spec["theme"]
    is_rhd = spec["rhd"]
    is_race = theme in ("gt1_race", "gt2_race")
    is_kongei = (theme == "kongei_hypercar")
    is_lynx = (theme == "lynx220_gt")

    dx = spec["dx"]
    cw = spec["cw"]
    roof_hw = spec["roof_hw"]
    yf = spec["y_floor"]
    y_door_top = spec["y_door_top"]
    yr = spec["y_roof"]
    y_ws = spec["y_ws_base"]
    z_ws = spec["z_ws_base"]
    y_hdr = spec["y_hdr"]
    z_hdr = spec["z_hdr"]
    z_rear = spec["z_rear"]
    z_fw = spec["z_fw"]
    vr_eye = spec["vr_eye"]
    sw_pivot = spec["sw_pivot"]
    dash_top = spec["dash_top"]
    ld = spec["live_dash"]
    ap_pts = spec["a_pillar"]

    pb_dash = PartBuilder("INT_VR_Dash", rough=0.86 if not is_kongei else 0.52, metal=0.08)
    pb_console = PartBuilder("INT_VR_Console", rough=0.38, metal=0.28)
    pb_controls = PartBuilder("INT_VR_Controls", rough=0.30, metal=0.72)
    pb_doors = PartBuilder("INT_VR_Doors", rough=0.74, metal=0.10)
    pb_seats = PartBuilder("INT_VR_Seats", rough=0.76, metal=0.06)
    pb_harness = PartBuilder("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = PartBuilder("INT_VR_RollCage", rough=0.34, metal=0.68)
    pb_cabin = PartBuilder("INT_VR_Cabin", rough=0.88, metal=0.04)
    pb_mir_h = PartBuilder("INT_MirHousing_M", gruppe="fest", rolle="cockpit", rough=0.52, metal=0.14)
    pb_aux = PartBuilder("INT_VR_AuxDials", rolle="cockpit_emissive", rough=0.14, metal=0.04, open_driver_facing=True)
    pb_shift = PartBuilder("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.12, metal=0.0, open_driver_facing=True)
    pb_tan = PartBuilder("INT_VR_TanLeather", rough=0.72, metal=0.04, tex=WHEEL_ATLAS, grid=8) if is_lynx else None

    # ---- 1. Sealed Cabin Tub: Floor Pan, Front Firewall, Toe-Board, Rear Bulkhead, Sill Rockers ----
    cab_len = (z_fw - z_rear) + 0.12
    cab_zc = 0.5 * (z_rear + z_fw)
    pb_cabin.add_box((0.0, yf - 0.010, cab_zc), (cw * 2.08, 0.042, cab_len), T_FLOOR, u_scale=2.6, v_scale=2.6)

    sill_w = 0.125 if (is_kongei or is_lynx) else 0.095
    sill_h = 0.155 if (is_kongei or is_lynx) else 0.125
    for sg in (-1.0, 1.0):
        pb_cabin.add_box((sg * (cw - sill_w * 0.42), yf + sill_h * 0.5, cab_zc),
                         (sill_w, sill_h, cab_len - 0.04), T_CARBON if not is_lynx else T_TRIM, bevel=0.020, segs=2, u_scale=2.2, v_scale=2.2)
        pb_controls.add_box((sg * (cw - sill_w * 0.42), yf + sill_h + 0.004, cab_zc),
                            (sill_w * 0.55, 0.008, cab_len * 0.65), T_ALU, bevel=0.002, segs=1)

    fw_h = (dash_top - yf) + 0.02
    pb_cabin.add_box((0.0, yf + fw_h * 0.5, z_fw + 0.015), (cw * 2.08, fw_h, 0.050), T_TRIM, u_scale=2.2, v_scale=2.2)
    pb_cabin.add_box((0.0, yf + 0.12, z_fw - 0.045), (cw * 2.02, 0.24, 0.048), T_FLOOR,
                     rot_euler=(math.radians(34.0), 0.0, 0.0), bevel=0.008, segs=1)
    rear_h = (yr - yf) * 0.90
    pb_cabin.add_box((0.0, yf + rear_h * 0.5, z_rear - 0.025), (cw * 2.00, rear_h, 0.055),
                     T_CARBON if not is_lynx else T_ALCANTARA, bevel=0.010, segs=1, u_scale=2.0, v_scale=2.0)
    for ry in (yf + 0.28, yf + 0.52, yf + 0.72):
        if ry < yr - 0.08:
            pb_cabin.add_box((0.0, ry, z_rear + 0.010), (cw * 1.80, 0.030, 0.022), T_TRIM, bevel=0.005, segs=1)

    # ---- 2. Sculpted Multi-Layered Door Cards + Kick Panels + Raised Weatherstrip Sills ----
    door_h = max(0.36, y_door_top - yf)
    door_z0 = z_rear
    door_z1 = z_fw + 0.01
    door_len = door_z1 - door_z0
    door_zc = 0.5 * (door_z0 + door_z1)
    door_tile = T_CARBON if is_race else (T_ALCANTARA if is_kongei else T_LEATHER)

    for sg in (-1.0, 1.0):
        pb_doors.add_box((sg * (cw + 0.010), yf + door_h * 0.5, door_zc), (0.058, door_h + 0.04, door_len),
                         door_tile, bevel=0.012, segs=2, u_scale=2.2, v_scale=2.2)
        pb_doors.add_box((sg * (cw - 0.006), y_door_top - 0.008, door_zc), (0.078, 0.040, door_len + 0.02),
                         T_ALCANTARA if not is_lynx else T_LEATHER, bevel=0.014, segs=2, u_scale=2.0, v_scale=2.0)
        if is_lynx and pb_tan is not None:
            pb_tan.add_box((sg * (cw - 0.022), yf + door_h * 0.60, door_zc - 0.04),
                           (0.024, door_h * 0.36, door_len * 0.66), WT_TAN_LEATHER, bevel=0.008, segs=2, u_scale=2.0, v_scale=2.0)
            pb_doors.add_box((sg * (cw - 0.028), yf + door_h * 0.78, door_zc - 0.02),
                             (0.018, 0.020, door_len * 0.72), T_ALU, bevel=0.003, segs=1)
        else:
            pb_doors.add_box((sg * (cw - 0.026), yf + door_h * 0.70, door_zc),
                             (0.018, door_h * 0.24, door_len * 0.72), T_CARBON if is_kongei else T_ALCANTARA, bevel=0.006, segs=1)
        arm_z = vr_eye[2] + 0.28
        pb_doors.add_box((sg * (cw - 0.040), yf + door_h * 0.50, arm_z),
                         (0.056, 0.052, 0.38), T_LEATHER, bevel=0.016, segs=2)
        pb_controls.add_box((sg * (cw - 0.036), yf + door_h * 0.66, arm_z + 0.14),
                            (0.020, 0.024, 0.092), T_ALU, bevel=0.004, segs=1)
        if is_race:
            pb_harness.add_box((sg * (cw - 0.034), yf + door_h * 0.40, arm_z + 0.08),
                               (0.014, 0.125, 0.032), T_HARNESS, bevel=0.002, segs=1)
        else:
            pb_controls.add_curved_tube([
                (sg * (cw - 0.030), yf + door_h * 0.52, arm_z + 0.12),
                (sg * (cw - 0.068), yf + door_h * 0.52, arm_z + 0.08),
                (sg * (cw - 0.068), yf + door_h * 0.52, arm_z - 0.08),
                (sg * (cw - 0.030), yf + door_h * 0.52, arm_z - 0.12),
            ], 0.011, T_ALU if is_kongei else T_TRIM, segs=24)
            pb_doors.add_ring_bezel((sg * (cw - 0.024), yf + door_h * 0.26, arm_z + 0.24),
                                    0.060, 0.048, 0.014, T_ALU, rot_euler=(0.0, sg * math.radians(90.0), 0.0), segs=24)
        pb_cabin.add_box((sg * (cw - 0.018), yf + door_h * 0.50, z_fw - 0.04),
                         (0.115, door_h + 0.02, 0.24), T_TRIM, bevel=0.008, segs=1)

    # ---- 3. High Panoramic Roof Headliner, Slim Anti-Glare Sunstrip, Exact A-Pillars & Tucked Roll Cage ----
    def _ws_pt(t):
        return (z_hdr + (z_ws - z_hdr) * t, y_hdr + (y_ws - y_hdr) * t)

    t_sun = spec["sunstrip_t"]
    z_sun_bot, y_sun_bot = _ws_pt(t_sun)
    w_top = roof_hw * 0.98
    w_sun = roof_hw + (cw - roof_hw) * t_sun

    # Curved Alcantara roof headliner tucked cleanly HIGH against exterior roof top!
    z_roof_mid = 0.5 * (z_rear + z_hdr)
    roof_len = max(0.32, z_hdr - z_rear + 0.06)
    n_arch = 12
    roof_rings = []
    for rz in (z_rear - 0.02, z_roof_mid, z_hdr + 0.005):
        ring = []
        for k in range(n_arch + 1):
            u = -1.0 + 2.0 * k / float(n_arch)
            px = u * (w_top + 0.010)
            py = y_hdr + 0.008 + 0.018 * (1.0 - u * u)
            ring.append((px, py, rz))
        roof_rings.append(ring)
    pb_cabin.add_lofted_strip(roof_rings, T_ALCANTARA, u_scale=1.8, v_scale=1.8)
    pb_cabin.add_box((0.0, y_hdr + 0.028, z_roof_mid), (w_top * 2.02, 0.018, roof_len), T_TRIM)

    # Slim opaque dark anti-glare interior sunstrip right at top windshield border (zero tank-slit, zero backwards banner!)
    sun_dz = z_sun_bot - z_hdr
    sun_dy = y_hdr - y_sun_bot
    sun_len = math.hypot(sun_dz, sun_dy)
    sun_ang = math.atan2(sun_dy, max(1e-4, sun_dz))
    pb_cabin.add_box(
        (0.0, 0.5 * (y_hdr + y_sun_bot) + 0.006, 0.5 * (z_hdr + z_sun_bot)),
        (w_sun * 2.02, 0.014, sun_len + 0.025),
        T_TRIM, rot_euler=(sun_ang, 0.0, 0.0), bevel=0.003, segs=1, u_scale=1.6, v_scale=1.6,
    )

    # Exact exterior-hugging >=24-seg smooth interior A-pillars, cant rails & B-pillars (ZERO double pillars!)
    for sg in (-1.0, 1.0):
        p_a_bot = (sg * ap_pts[0][0], ap_pts[0][1], ap_pts[0][2])
        p_a_mid = (sg * ap_pts[1][0], ap_pts[1][1], ap_pts[1][2])
        p_a_top = (sg * ap_pts[2][0], ap_pts[2][1], ap_pts[2][2])
        p_b_top = (sg * (w_top - 0.006), y_hdr + 0.002, z_rear + 0.12)
        p_b_bot = (sg * (cw - 0.014), y_door_top - 0.02, z_rear + 0.06)
        pillar_tile = T_ALCANTARA if not is_race else T_TRIM
        pb_cabin.add_curved_tube([p_a_bot, p_a_mid, p_a_top, p_b_top], 0.021, pillar_tile, segs=24)
        pb_cabin.add_tube(p_b_bot, p_b_top, 0.024, pillar_tile, segs=24)

    # FIA Tubular Steel Roll Cage (GT1/GT2 race cars — hugs A-pillars & tucks ABOVE sunstrip!)
    if spec["rollcage"]:
        rc_r = 0.0165
        cg_top_y = y_hdr + 0.002
        cg_top_z = ap_pts[2][2] - 0.032
        cg_w_top = ap_pts[2][0] - 0.018
        cg_w_bot = cw - 0.042
        for sg in (-1.0, 1.0):
            p_rb = (sg * cg_w_bot, yf + 0.04, z_rear + 0.14)
            p_rt = (sg * cg_w_top, cg_top_y, z_rear + 0.16)
            p_ft = (sg * cg_w_top, cg_top_y, cg_top_z)
            # Hug directly behind measured A-pillar midpoint — zero double-pillar sky gap!
            p_fm = (sg * (ap_pts[1][0] - 0.014), ap_pts[1][1] - 0.006, ap_pts[1][2] - 0.024)
            p_fb = (sg * (ap_pts[0][0] - 0.016), dash_top - 0.08, ap_pts[0][2] - 0.045)
            pb_cage.add_curved_tube([p_rb, p_rt, p_ft, p_fm, p_fb], rc_r, T_CAGE, segs=24)
            pb_cabin.add_curved_tube([p_rt, p_ft, p_fm], rc_r + 0.0045, T_TRIM, segs=24, cap_ends=True)
            pb_cage.add_box((sg * (cg_w_top - 0.004), cg_top_y - 0.016, cg_top_z + 0.018),
                            (0.008, 0.028, 0.048), T_CAGE, rot_euler=(0.35, 0.0, 0.0))
            # Low NASCAR dual door intrusion bars (well below beltline!)
            pb_cage.add_tube((sg * cg_w_bot, yf + 0.09, z_rear + 0.16),
                             (sg * cg_w_bot, y_door_top - 0.15, z_ws - 0.24), 0.015, T_CAGE, segs=24)
            pb_cage.add_tube((sg * cg_w_bot, yf + 0.22, z_rear + 0.16),
                             (sg * cg_w_bot, yf + 0.10, z_ws - 0.24), 0.014, T_CAGE, segs=24)
        # Main hoop crossbar, high tucked padded front header bar, harness bar & rear X-brace
        pb_cage.add_tube((-cg_w_top, cg_top_y, z_rear + 0.16), (cg_w_top, cg_top_y, z_rear + 0.16), rc_r, T_CAGE, segs=24)
        pb_cabin.add_tube((-cg_w_top, cg_top_y + 0.004, cg_top_z), (cg_w_top, cg_top_y + 0.004, cg_top_z), 0.016, T_TRIM, segs=24)
        pb_cage.add_tube((-cg_w_bot, yf + 0.44, z_rear + 0.15), (cg_w_bot, yf + 0.44, z_rear + 0.15), 0.0155, T_CAGE, segs=24)
        pb_cage.add_tube((-cg_w_top * 0.92, cg_top_y - 0.02, z_rear + 0.16), (cg_w_bot - 0.02, yf + 0.10, z_rear + 0.14), 0.0145, T_CAGE, segs=24)
        pb_cage.add_tube((cg_w_top * 0.92, cg_top_y - 0.02, z_rear + 0.16), (-cg_w_bot + 0.02, yf + 0.10, z_rear + 0.14), 0.0145, T_CAGE, segs=24)

    # ---- 4. Center Mirror Sculpted Housing + Windshield Stalk & Side Mirror Inner Bezel Rings ----
    mm = spec["mirror_m"]
    mcx, mcy, mcz = mm["pos"]
    m_depth = 0.024
    m_yaw = mm["yaw"]
    ang_m = math.radians(m_yaw)
    h_off = m_depth * 0.5 - 0.003
    hcx = mcx + h_off * math.sin(ang_m)
    hcz = mcz + h_off * math.cos(ang_m)
    pb_mir_h.add_sculpted_mirror_housing((hcx, mcy, hcz), mm["rx"] + 0.002, mm["ry"] + 0.002, m_depth, m_yaw, T_CARBON if is_race else T_TRIM, T_TRIM, segs=28)
    p_ball = (hcx, mcy + 0.008, hcz + 0.013)
    p_top = mm["stalk_top"]
    p_mid = (0.5 * (p_ball[0] + p_top[0]), 0.5 * (p_ball[1] + p_top[1]) + 0.008, 0.5 * (p_ball[2] + p_top[2]) + 0.006)
    pb_mir_h.add_sphere(p_ball, 0.009, T_TRIM, segs=24, rings=6)
    pb_mir_h.add_curved_tube([p_ball, p_mid, p_top], 0.0060, T_TRIM, segs=24)
    pb_mir_h.add_box((p_top[0], p_top[1] + 0.004, p_top[2]), (0.042, 0.014, 0.052), T_TRIM, bevel=0.003, segs=1)

    for mk in ("mirror_l", "mirror_r"):
        sm = spec[mk]
        sx, sy, sz = sm["pos"]
        syaw = sm["yaw"]
        ang_s = math.radians(syaw)
        pb_mir_h.add_superellipse_ring(
            (sx + 0.004 * math.sin(ang_s), sy, sz + 0.004 * math.cos(ang_s)),
            sm["rx"], sm["ry"], 0.0060, 0.014, syaw, T_TRIM, p_exp=sm["p"], segs=24,
        )

    # ---- 5. Sculpted Multi-Layer Dashboard + HOLLOW U-Shaped Visor + Unobstructed Bosch DDU10 ----
    z_ld = ld["cz"]
    y_ld = ld["cy"]
    x_ld = ld["cx"]
    w_ld = ld["w"]
    h_ld = ld["h"]
    tilt_ld = ld["tilt"]

    z_dash_front = z_ld - 0.058
    z_cowl_fwd = z_ws + 0.015
    dash_w = cw * 2.04
    dash_d = max(0.24, z_cowl_fwd - z_dash_front)
    dash_zc = z_dash_front + dash_d * 0.5

    # Wider panoramic binnacle on Jaguar XJ220 to house flanking classic analog dials beside Bosch DDU10!
    bin_in_w = (w_ld + 0.155) if is_lynx else (w_ld + 0.056)
    bin_in_h = h_ld + 0.036
    bin_cy = y_ld + 0.004
    bin_depth = 0.105
    bin_cz = z_ld - 0.015
    bin_x_hi = x_ld + bin_in_w * 0.5 + 0.016
    bin_x_lo = x_ld - bin_in_w * 0.5 - 0.016

    # Continuous swept upper cowl deck strictly BEHIND hollow binnacle backplate -> seals windshield base!
    cowl_z0 = bin_cz + bin_depth * 0.5 + 0.006
    cowl_z1 = z_cowl_fwd
    n_x = 16
    cowl_rings = []
    for z_st, y_drop in ((cowl_z0, 0.0), (0.5 * (cowl_z0 + cowl_z1), -0.008), (cowl_z1, -0.022)):
        ring = []
        for ix in range(n_x + 1):
            u = -1.0 + 2.0 * ix / float(n_x)
            px = u * cw * 1.02
            py = dash_top - 0.006 + y_drop - 0.016 * (u ** 4)
            ring.append((px, py, z_st))
        cowl_rings.append(ring)
    pb_dash.add_lofted_strip(cowl_rings, T_ALCANTARA, u_scale=2.0, v_scale=2.0)
    cowl_d = max(0.08, cowl_z1 - cowl_z0)
    pb_dash.add_box((0.0, dash_top - 0.024, cowl_z0 + cowl_d * 0.5), (dash_w, 0.036, cowl_d + 0.02),
                    T_ALCANTARA, bevel=0.012, segs=2, u_scale=2.0, v_scale=2.0)

    # Windshield defroster louver vent slots along cowl deck
    for vx in (-0.36, -0.18, 0.0, 0.18, 0.36):
        if abs(vx) < cw - 0.14:
            pb_dash.add_box((vx, dash_top - 0.006, cowl_z0 + cowl_d * 0.45), (0.11, 0.008, 0.028), T_TRIM)
            for sl in (-0.007, 0.0, 0.007):
                pb_dash.add_box((vx, dash_top - 0.001, cowl_z0 + cowl_d * 0.45 + sl), (0.098, 0.003, 0.003), T_ALU)

    # Split upper anti-glare crash-pad wings strictly LEFT (+X) and RIGHT (-X) of hollow binnacle cavity
    x_pos_lim = cw * 1.02
    x_neg_lim = -cw * 1.02
    pos_w = max(0.04, x_pos_lim - bin_x_hi)
    neg_w = max(0.04, bin_x_lo - x_neg_lim)
    if pos_w > 0.045:
        pb_dash.add_box((bin_x_hi + pos_w * 0.5, dash_top - 0.012, dash_zc), (pos_w, 0.044, dash_d),
                        T_ALCANTARA, bevel=0.014, segs=2, u_scale=2.0, v_scale=2.0)
    if neg_w > 0.045:
        pb_dash.add_box((x_neg_lim + neg_w * 0.5, dash_top - 0.012, dash_zc), (neg_w, 0.044, dash_d),
                        T_ALCANTARA, bevel=0.014, segs=2, u_scale=2.0, v_scale=2.0)

    # Main lower dashboard fascia body strictly BELOW hollow binnacle floor
    fascia_y_top = min(dash_top - 0.026, bin_cy - bin_in_h * 0.5 - 0.004)
    fascia_h = 0.145
    fascia_y = fascia_y_top - fascia_h * 0.5
    fascia_tile = T_CARBON if (is_race or is_kongei) else T_ALCANTARA
    pb_dash.add_box((0.0, fascia_y, dash_zc + 0.020), (dash_w, fascia_h, dash_d - 0.015),
                    fascia_tile, bevel=0.016, segs=2, u_scale=2.2, v_scale=2.2)

    up_h = (dash_top - 0.024) - fascia_y_top
    if up_h > 0.006:
        if pos_w > 0.045:
            pb_dash.add_box((bin_x_hi + pos_w * 0.5, fascia_y_top + up_h * 0.5, dash_zc + 0.020),
                            (pos_w, up_h + 0.012, dash_d - 0.015), fascia_tile, bevel=0.008, segs=1)
        if neg_w > 0.045:
            pb_dash.add_box((x_neg_lim + neg_w * 0.5, fascia_y_top + up_h * 0.5, dash_zc + 0.020),
                            (neg_w, up_h + 0.012, dash_d - 0.015), fascia_tile, bevel=0.008, segs=1)

    pass_sign = 1.0 if is_rhd else -1.0
    pb_console.add_box((pass_sign * cw * 0.44, fascia_y + 0.028, z_dash_front + 0.008),
                       (cw * 0.72, 0.015, 0.016), T_ALU if (is_kongei or is_lynx) else T_CARBON, bevel=0.003, segs=1)

    # Deep under-dash knee bolster & lower footwell valance (100% seals underside of dash!)
    bolster_h = max(0.15, (fascia_y - fascia_h * 0.5) - (yf + 0.22))
    bolster_y = fascia_y - fascia_h * 0.5 - bolster_h * 0.46
    bolster_pb = pb_tan if (is_lynx and pb_tan is not None) else pb_dash
    bolster_tile = WT_TAN_LEATHER if (is_lynx and pb_tan is not None) else T_TRIM
    bolster_pb.add_box((0.0, bolster_y, z_dash_front + 0.088), (dash_w * 0.99, bolster_h + 0.03, 0.145),
                       bolster_tile, rot_euler=(math.radians(-16.0), 0.0, 0.0), bevel=0.016, segs=2, u_scale=2.0, v_scale=2.0)

    # ---- 6. HOLLOW U-SHAPED VISOR + UNOBSTRUCTED BOSCH DDU10 + SHIFT LED + BEZEL ----
    pb_dash.add_hollow_u_visor(
        (x_ld, bin_cy, bin_cz), bin_in_w, bin_in_h, bin_depth, wall=0.016,
        tile=T_CARBON if (is_race or is_kongei) else T_ALCANTARA,
        back_tile=T_TRIM, segs=28, visor_overhang=0.052, trim_tile=T_ALCANTARA,
    )
    add_livedash_bezel(pb_console, x_ld, y_ld, z_ld, w_ld, h_ld, tilt_deg=tilt_ld,
                       frame_tile=T_TRIM, screw_tile=T_ALU)
    sh_y = y_ld + h_ld * 0.5 + 0.015
    sh_z = z_ld - 0.004
    pb_console.add_box((x_ld, sh_y, sh_z + 0.006), (0.126, 0.012, 0.010), T_TRIM,
                       rot_euler=(math.radians(tilt_ld), 0.0, 0.0), bevel=0.002, segs=1)
    pb_shift.add_panel_quad((x_ld, sh_y, sh_z - 0.001), 0.116, 0.0085, T_GT3_DASH,
                            sub=UV_SHIFT_ROW, rot_euler=(math.radians(tilt_ld), 0.0, 0.0))

    # ---- 7. Car-Specific Signature Dashboard, Console, Vents & Auxiliary Instrumentation ----
    tun_w = 0.25 if (is_lynx or is_kongei) else 0.22
    tun_h = 0.220 if (is_lynx or is_kongei) else 0.200
    tun_tile = T_CARBON if (is_race or is_kongei) else T_LEATHER
    pb_console.add_box((0.0, yf + tun_h * 0.5, cab_zc + 0.02), (tun_w, tun_h, cab_len - 0.06),
                       tun_tile, bevel=0.024, segs=2, u_scale=2.4, v_scale=2.4)
    if is_lynx and pb_tan is not None:
        for sg in (-1.0, 1.0):
            pb_tan.add_box((sg * (tun_w * 0.50), yf + tun_h * 0.55, cab_zc + 0.04),
                           (0.026, tun_h * 0.72, cab_len * 0.75), WT_TAN_LEATHER, bevel=0.008, segs=1)

    y_tun_top = yf + tun_h
    vent_y = fascia_y + 0.030
    vent_z = z_dash_front + 0.010

    if is_race:
        # === GT1 / GT2 RACE CAR ===
        for vx in (cw - 0.095, -cw + 0.095, pass_sign * 0.34):
            if abs(vx - x_ld) > 0.185:
                pb_dash.add_turbine_vent((vx, vent_y, vent_z), 0.028, tile_ring=T_CARBON, tile_accent=T_ALU, tile_core=T_TRIM, blades=6)

        # Angled GT1/GT2 carbon switch & telemetry console (raised slightly so 100% clear of HUD!)
        x_con = 0.032 if is_rhd else -0.028
        yaw_to_drv = math.radians(14.0 if is_rhd else -14.0)
        con_rot = (math.radians(18.0), yaw_to_drv, 0.0)
        con_w, con_h = 0.184, 0.174
        con_y = fascia_y + 0.010
        con_z = z_dash_front - 0.022
        c_mat = Matrix.Translation(Vector((x_con, con_y, con_z))) @ _rot_mat(con_rot)
        pb_console.add_box(c_mat @ Vector((0.0, 0.0, 0.048)), (con_w + 0.028, con_h + 0.024, 0.090),
                           T_CARBON, rot_euler=con_rot, bevel=0.011, segs=2, u_scale=2.8, v_scale=2.8)
        pb_aux.add_panel_quad(c_mat @ Vector((0.0, 0.0, -0.001)), con_w, con_h, T_SWITCHES, sub=UV_SWITCH_FULL, rot_euler=con_rot)
        for i in range(4):
            sw_pos = c_mat @ Vector((con_w * (0.30 - i * 0.20), -con_h * 0.03, -0.002))
            pb_controls.add_toggle_switch(sw_pos, rot_euler=con_rot, flipped_up=(i in (0, 2)), guarded=(i == 0))
        for rx_loc in (con_w * 0.34, -con_w * 0.34):
            pb_controls.add_rotary_knob(c_mat @ Vector((rx_loc, -con_h * 0.30, -0.002)), rot_euler=con_rot, radius=0.010, depth=0.012)
        for dy_s in (-0.014, 0.014):
            pb_controls.add_box(c_mat @ Vector((0.0, -con_h * 0.33 + dy_s, -0.004)), (0.048, 0.003, 0.006), T_ALU, rot_euler=con_rot)
        for dx_s in (-0.024, 0.024):
            pb_controls.add_box(c_mat @ Vector((dx_s, -con_h * 0.33, -0.004)), (0.003, 0.028, 0.006), T_ALU, rot_euler=con_rot)

        # Passenger ECU telemetry module + braided race loom along tunnel
        pb_console.add_box((pass_sign * 0.36, fascia_y - 0.032, z_dash_front + 0.015), (0.18, 0.082, 0.040), T_CARBON, bevel=0.007, segs=1)
        pb_controls.add_curved_tube([
            (pass_sign * 0.11, y_tun_top + 0.012, z_rear + 0.10),
            (pass_sign * 0.11, y_tun_top + 0.012, z_dash_front + 0.05),
            (pass_sign * 0.16, y_tun_top + 0.095, z_fw - 0.04),
        ], 0.0095, T_ALU, segs=24)

        # Motorsport sequential shifter turret + brake-bias knob
        sh_x = -0.062 if is_rhd else 0.062
        sh_z = sw_pivot[2] - 0.080
        sh_top_y = min(dash_top - 0.130, y_tun_top + 0.210)
        pb_controls.add_box((sh_x, y_tun_top + 0.014, sh_z), (0.072, 0.026, 0.092), T_ALU, bevel=0.005, segs=1)
        pb_controls.add_pleated_boot((sh_x, y_tun_top + 0.022, sh_z), (sh_x, y_tun_top + 0.082, sh_z), 0.031, 0.015, T_TRIM, folds=3, segs=24)
        pb_controls.add_tube((sh_x, y_tun_top + 0.076, sh_z), (sh_x, sh_top_y - 0.050, sh_z - 0.008), 0.0082, T_ALU, segs=24)
        pb_controls.add_tube((sh_x, sh_top_y - 0.054, sh_z - 0.008), (sh_x, sh_top_y, sh_z - 0.010), 0.0152, T_CARBON, segs=24, r1=0.014)
        pb_controls.add_sphere((sh_x, sh_top_y, sh_z - 0.010), 0.0142, T_ALU, segs=24, rings=8)

        bb_x = -sh_x * 0.85
        pb_controls.add_tube((bb_x, y_tun_top + 0.005, sh_z + 0.035), (bb_x, y_tun_top + 0.055, sh_z + 0.035), 0.007, T_ALU, segs=24)
        pb_controls.add_tube((bb_x, y_tun_top + 0.052, sh_z + 0.035), (bb_x, y_tun_top + 0.075, sh_z + 0.035), 0.018, T_HARNESS, segs=24)

    elif is_kongei:
        # === KOENIGSEGG KK8S HYPERCAR ===
        # Dark-titanium/carbon turbine air nozzles with crisp metallic inner accent lip (zero pink octagons!)
        for vx in (cw - 0.115, 0.125, -0.125, -cw + 0.115):
            if abs(vx - x_ld) > 0.185:
                pb_dash.add_turbine_vent((vx, vent_y + 0.012, vent_z - 0.005), 0.031, tile_ring=T_CARBON, tile_accent=T_ALU, tile_core=T_TRIM, blades=6)

        # Signature Koenigsegg curved brushed-aluminum billet waterfall center console ("telephone dial" cluster!)
        con_rot = (math.radians(24.0), 0.0, 0.0)
        con_w, con_h = 0.172, 0.245
        con_y = fascia_y - 0.018
        con_z = z_dash_front - 0.018
        c_mat = Matrix.Translation(Vector((0.0, con_y, con_z))) @ _rot_mat(con_rot)
        pb_console.add_box(c_mat @ Vector((0.0, 0.0, 0.042)), (con_w + 0.034, con_h + 0.030, 0.086),
                           T_CARBON, rot_euler=con_rot, bevel=0.014, segs=2)
        pb_controls.add_box(c_mat @ Vector((0.0, 0.005, -0.002)), (con_w, con_h, 0.014),
                            T_ALU, rot_euler=con_rot, bevel=0.005, segs=1)
        dial_c = c_mat @ Vector((0.0, 0.036, -0.010))
        pb_controls.add_ring_bezel(dial_c, 0.064, 0.052, 0.010, T_TRIM, rot_euler=con_rot, segs=28)
        pb_controls.add_ring_bezel(dial_c, 0.030, 0.025, 0.009, T_ALU, rot_euler=con_rot, segs=28)
        pb_aux.add_disc(c_mat @ Vector((0.0, 0.036, -0.0115)), 0.025, T_RALLY_GAUGE, sub=UV_RL_TURBO, rot_euler=con_rot, segs=28)
        for k in range(8):
            ang = k * math.tau / 8.0
            bp = c_mat @ Vector((math.cos(ang) * 0.042, 0.036 + math.sin(ang) * 0.042, -0.008))
            pb_controls.add_tube(bp, bp + (_rot_mat(con_rot) @ Vector((0.0, 0.0, -0.007))), 0.0068, T_TRIM if k % 2 else T_ALU, segs=24)
        for i, tx in enumerate((-0.048, -0.016, 0.016, 0.048)):
            pb_controls.add_toggle_switch(c_mat @ Vector((tx, -0.056, -0.009)), rot_euler=con_rot, flipped_up=(i in (0, 3)), guarded=(i == 0))
        for rx in (-0.046, 0.0, 0.046):
            pb_controls.add_rotary_knob(c_mat @ Vector((rx, -0.094, -0.009)), rot_euler=con_rot, radius=0.011, depth=0.012, tile=T_TRIM, cap_tile=T_ALU)

        # Exposed CNC aluminum gated 6-speed shifter with iconic machined sphere knob
        sh_z = sw_pivot[2] - 0.145
        pb_controls.add_box((0.0, y_tun_top + 0.010, sh_z), (0.095, 0.014, 0.110), T_ALU, bevel=0.004, segs=1)
        for gx in (-0.024, 0.0, 0.024):
            pb_controls.add_box((gx, y_tun_top + 0.018, sh_z), (0.006, 0.005, 0.072), T_TRIM)
        pb_controls.add_tube((0.0, y_tun_top + 0.016, sh_z), (0.0, y_tun_top + 0.135, sh_z - 0.010), 0.008, T_ALU, segs=24)
        pb_controls.add_sphere((0.0, y_tun_top + 0.145, sh_z - 0.012), 0.022, T_ALU, segs=24, rings=10)

    elif is_lynx:
        # === JAGUAR XJ220 LUXURY-GT ===
        # Flanking chrome-bezeled classic analog dials cleanly INSIDE the panoramic XJ220 binnacle!
        for gx_off, uv_sub in ((0.132, UV_CL_TACH), (-0.132, UV_CL_SPEEDO)):
            gx = x_ld + gx_off
            pb_controls.add_ring_bezel((gx, y_ld - 0.002, z_ld + 0.002), 0.032, 0.0265, 0.011, T_ALU, rot_euler=(math.radians(tilt_ld), 0.0, 0.0), segs=28)
            pb_aux.add_disc((gx, y_ld - 0.002, z_ld + 0.001), 0.0265, T_CLASSIC_GAUGE, sub=uv_sub, rot_euler=(math.radians(tilt_ld), 0.0, 0.0), segs=28)

        # ICONIC JAGUAR XJ220 SIGNATURE: Sculpted 4-Dial Auxiliary Door-Card Gauge Pod curving onto right (-X) door!
        pod_x = -cw + 0.044
        pod_y = y_door_top - 0.028
        pod_z0 = sw_pivot[2] + 0.04
        pod_z1 = sw_pivot[2] + 0.34
        pb_doors.add_box((pod_x, pod_y - 0.010, 0.5 * (pod_z0 + pod_z1)), (0.064, 0.074, 0.33),
                         T_ALCANTARA, rot_euler=(0.0, math.radians(-12.0), 0.0), bevel=0.016, segs=2)
        if pb_tan is not None:
            pb_tan.add_box((pod_x + 0.008, pod_y - 0.046, 0.5 * (pod_z0 + pod_z1)), (0.052, 0.022, 0.31),
                           WT_TAN_LEATHER, rot_euler=(0.0, math.radians(-12.0), 0.0), bevel=0.006, segs=1)
        # 4 glowing chrome-bezeled XJ220 auxiliary gauges PROUD on the inboard angled pod face facing the RHD driver!
        aux_dials = [
            (pod_z0 + 0.042, T_CLASSIC_GAUGE, UV_CL_OIL),
            (pod_z0 + 0.112, T_CLASSIC_GAUGE, UV_CL_WATER),
            (pod_z0 + 0.182, T_CLASSIC_GAUGE, UV_CL_FUEL),
            (pod_z0 + 0.252, T_RALLY_GAUGE, UV_RL_TURBO),
        ]
        # Rotated +48 deg around Y so local -Z normal points (+0.74, +0.17, -0.66) directly toward RHD driver eye!
        pod_rot = (math.radians(10.0), math.radians(48.0), 0.0)
        for idx_g, (dz_g, d_tile, d_uv) in enumerate(aux_dials):
            # Follow the gentle -12 deg inward sweep of the pod housing
            px_g = pod_x + 0.036 + (idx_g - 1.5) * 0.014
            gc = Vector((px_g, pod_y - 0.004, dz_g))
            pb_controls.add_ring_bezel(gc, 0.025, 0.0205, 0.011, T_ALU, rot_euler=pod_rot, segs=24)
            n_in = _rot_mat(pod_rot) @ Vector((0.0, 0.0, -0.0025))
            pb_aux.add_disc(gc + n_in, 0.0205, d_tile, sub=d_uv, rot_euler=pod_rot, segs=24)

        # Passenger luxury slatted vents + stitched saddle-tan Connolly leather glovebox panel
        for vx in (0.34, cw - 0.14):
            pb_dash.add_box((vx, vent_y + 0.008, vent_z), (0.095, 0.042, 0.018), T_TRIM, bevel=0.004, segs=1)
            for lv in (-0.010, 0.0, 0.010):
                pb_controls.add_box((vx, vent_y + 0.008 + lv, vent_z - 0.008), (0.082, 0.003, 0.008), T_ALU)
        if pb_tan is not None:
            pb_tan.add_box((0.38, fascia_y - 0.024, z_dash_front + 0.006), (0.42, 0.102, 0.024), WT_TAN_LEATHER, bevel=0.010, segs=2)
            pb_controls.add_box((0.38, fascia_y + 0.016, z_dash_front - 0.006), (0.068, 0.012, 0.008), T_ALU, bevel=0.002, segs=1)

        # Sweeping XJ220 center console + 3 billet HVAC dials + tripmeter + low aluminum sphere shifter
        con_rot = (math.radians(22.0), math.radians(8.0), 0.0)
        con_w, con_h = 0.186, 0.190
        con_y = fascia_y - 0.014
        con_z = z_dash_front - 0.018
        c_mat = Matrix.Translation(Vector((0.02, con_y, con_z))) @ _rot_mat(con_rot)
        pb_console.add_box(c_mat @ Vector((0.0, 0.0, 0.045)), (con_w + 0.032, con_h + 0.024, 0.088),
                           T_ALCANTARA, rot_euler=con_rot, bevel=0.012, segs=2)
        pb_console.add_box(c_mat @ Vector((0.0, 0.0, -0.002)), (con_w, con_h, 0.012),
                           T_TRIM, rot_euler=con_rot, bevel=0.004, segs=1)
        pb_aux.add_panel_quad(c_mat @ Vector((0.0, 0.048, -0.009)), 0.145, 0.046, T_SWITCHES, sub=(0.06, 0.06, 0.94, 0.34), rot_euler=con_rot)
        for rx in (-0.052, 0.0, 0.052):
            pb_controls.add_rotary_knob(c_mat @ Vector((rx, -0.022, -0.008)), rot_euler=con_rot, radius=0.015, depth=0.014, tile=T_TRIM, cap_tile=T_ALU)
        for i, sx_sw in enumerate((-0.054, -0.018, 0.018, 0.054)):
            pb_controls.add_box(c_mat @ Vector((sx_sw, -0.068, -0.009)), (0.022, 0.014, 0.008), T_TRIM if i != 0 else T_HARNESS, rot_euler=con_rot, bevel=0.002, segs=1)

        sh_x, sh_z = -0.045, sw_pivot[2] - 0.135
        pb_controls.add_ring_bezel((sh_x, y_tun_top + 0.008, sh_z), 0.046, 0.036, 0.012, T_ALU, rot_euler=(math.radians(90.0), 0.0, 0.0), segs=24)
        pb_controls.add_pleated_boot((sh_x, y_tun_top + 0.010, sh_z), (sh_x, y_tun_top + 0.082, sh_z), 0.038, 0.014, T_LEATHER, folds=3, segs=24)
        pb_controls.add_tube((sh_x, y_tun_top + 0.075, sh_z), (sh_x, y_tun_top + 0.128, sh_z - 0.008), 0.008, T_ALU, segs=24)
        pb_controls.add_sphere((sh_x, y_tun_top + 0.142, sh_z - 0.010), 0.022, T_ALU, segs=24, rings=10)

    # ---- 8. Steering Column, CNC Pedal Box, Bucket Seats & Passenger Fire Extinguisher ----
    build_steering_column(pb_controls, sw_pivot, tilt_deg=14.0, z_fw=z_fw, y_floor=yf)
    build_pedal_box(pb_controls, dx, yf, z_fw)

    z_seat = vr_eye[2] - 0.055
    seat_h = max(0.54, min(0.68, (yr - yf) * 0.68))
    w_seat = min(0.41, cw * 0.58)
    build_bucket_seat(pb_seats, pb_harness, dx, yf, z_seat, w_seat=w_seat, h_back=seat_h,
                      is_luxury=(not is_race), pb_tan=pb_tan)
    build_bucket_seat(pb_seats, pb_harness, -dx, yf, z_seat - 0.02, w_seat=w_seat * 0.96, h_back=seat_h * 0.96,
                      is_luxury=(not is_race), pb_tan=pb_tan)

    if is_race:
        build_fire_extinguisher(pb_harness, pb_controls, -dx * 0.72, yf, z_fw - 0.22)

    builders = [pb_dash, pb_console, pb_controls, pb_doors, pb_seats, pb_harness, pb_cage, pb_cabin, pb_mir_h, pb_aux, pb_shift]
    if pb_tan is not None:
        builders.append(pb_tan)
    return builders


# ======================================================================================
# Wheel Preservation & Car Export Pipeline (Idempotent + k16 Round-Trip Verified!)
# ======================================================================================
def _extract_part(E, I, t):
    e0 = int(t["ecke0"])
    i0 = int(t["index0"])
    ni = int(t["indizes"])
    idx_abs = I[i0:i0 + ni].astype(np.int64) + e0
    used, inv = np.unique(idx_abs, return_inverse=True)
    return E[used].astype(np.float32), inv.astype(np.uint16)


def _append_part(parts, all_E, all_I, name, rolle, gruppe, E, I, rough=0.5, metal=None, tex=None):
    if len(E) == 0 or len(I) == 0:
        return
    e0 = int(sum(len(x) for x in all_E))
    i0 = int(sum(len(x) for x in all_I))
    p = {
        "name": name, "rolle": rolle, "gruppe": gruppe,
        "ecke0": e0, "ecken": int(len(E)),
        "index0": i0, "indizes": int(len(I)),
        "rough": round(float(rough), 3),
    }
    if metal is not None:
        p["metal"] = round(float(metal), 3)
    if tex:
        p["tex"] = tex
    parts.append(p)
    all_E.append(E.astype(np.float32))
    all_I.append(I.astype(np.uint16))


def rebuild_car(cid, spec):
    cdir = os.path.join(AUTOS_DIR, cid)
    ap = os.path.join(cdir, "auto.json")
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")

    aj = json.load(open(ap, encoding="utf-8"))
    cj_old, cE_old, cI_old = bin_kompakt.lesen(cp, cb)

    # 1. Preserve existing v2.0.31 steering wheel (INT_Wheel_V31_Matte, INT_Wheel_V31_Trim)
    old_lr = cj_old.get("lenkrad") or {}
    old_piv = [float(x) for x in old_lr["pivot"]]
    new_piv = [float(x) for x in spec["sw_pivot"]]
    delta_piv = np.asarray([new_piv[0] - old_piv[0], new_piv[1] - old_piv[1], new_piv[2] - old_piv[2]], dtype=np.float32)
    tilt_deg = float(old_lr.get("tilt_deg", 15.0))
    faktor = float(old_lr.get("faktor", 2.6))

    wheel_parts = []
    for t in cj_old.get("teile", []):
        if t.get("gruppe") == "lenkrad" and t.get("name", "").startswith("INT_Wheel_V31_"):
            wE, wI = _extract_part(cE_old, cI_old, t)
            wE[:, 0:3] += delta_piv[None, :]
            wheel_parts.append((t["name"], t.get("rolle", "cockpit"), "lenkrad", wE, wI,
                                float(t.get("rough", 0.5)), t.get("tex", WHEEL_ATLAS)))
    assert len(wheel_parts) == 2, f"{cid}: expected 2 INT_Wheel_V31_* parts, found {len(wheel_parts)}"

    # 2. Build fresh Blender 5.3 film-reference AAA cabin geometry
    builders = build_car_cabin(cid, spec)
    parts_out, all_E, all_I = [], [], []
    cabin_tris = 0

    for pb in builders:
        E_p, I_p = pb.finalize_to_arrays()
        if len(I_p) == 0:
            continue
        _append_part(parts_out, all_E, all_I, pb.name, pb.rolle, pb.gruppe, E_p, I_p,
                     rough=pb.rough, metal=pb.metal, tex=pb.tex)
        cabin_tris += len(I_p) // 3

    # 3. Build 100% unobstructed INT_LiveDash (Bosch DDU10, tile (1,2), NO tex -> live dynamic telemetry!)
    ld = spec["live_dash"]
    ldE, ldI = build_livedash_quad(ld["cx"], ld["cy"], ld["cz"], ld["w"], ld["h"], tilt_deg=ld["tilt"])
    _append_part(parts_out, all_E, all_I, "INT_LiveDash", "cockpit_emissive", "cockpit", ldE, ldI, rough=0.05)
    cabin_tris += len(ldI) // 3

    # 4. Build 24-segment shaped superellipse live mirrors (L, R, M)
    sp_meta = {}
    for slot, mk, rname in (("L", "mirror_l", "spiegel_l"), ("R", "mirror_r", "spiegel_r"), ("M", "mirror_m", "spiegel_m")):
        m = spec[mk]
        mx, my, mz = m["pos"]
        p_exp = 3.6 if slot == "M" else m.get("p", 2.4)
        mE, mI = build_superellipse_mirror(mx, my, mz, m["rx"], m["ry"], m["yaw"], slot, p_exp=p_exp, segs=24)
        _append_part(parts_out, all_E, all_I, f"INT_Spiegel_{slot}", rname, "fest", mE, mI, rough=0.04)
        cabin_tris += len(mI) // 3
        cam_yaw = 14.0 if slot == "L" else (-14.0 if slot == "R" else 0.0)
        sp_meta[slot] = {"pos": [round(float(v), 3) for v in m["cam"]], "yaw": cam_yaw}

    # 5. Re-attach preserved v2.0.31 steering wheel (zero-wobble vfRx(tilt_deg) preserved!)
    wheel_tris = 0
    for nm, rol, grp, wE, wI, rgh, tex in wheel_parts:
        _append_part(parts_out, all_E, all_I, nm, rol, grp, wE, wI, rough=rgh, tex=tex)
        wheel_tris += len(wI) // 3

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: NaN/Inf in vertices!"

    cj_out = {
        "version": 2,
        "style": spec["theme"],
        "quelle": cj_old.get("quelle", f"waveC2/{cid}"),
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in spec["vr_eye"]],
        "hide_old_interior": True,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in new_piv],
            "tilt_deg": round(tilt_deg, 2),
            "faktor": round(faktor, 2),
        },
        "spiegel": sp_meta,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": parts_out,
    }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2, f"{cid}: byte length mismatch!"
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final), f"{cid}: k16 index round-trip mismatch!"
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5, f"{cid}: k16 pos error!"

    with open(cb, "wb") as f:
        f.write(b_out)
    with io.open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    # 6. Update auto.json cockpitAusblenden & vr_eye cleanly
    avail_names = {t["name"] for t in aj.get("teile", [])}
    aus = list(aj.get("cockpitAusblenden") or [])
    for nm in spec["hide_auto"]:
        if nm in avail_names and nm not in aus:
            aus.append(nm)
    aj["cockpitAusblenden"] = aus
    aj["vr_eye"] = [round(float(x), 4) for x in spec["vr_eye"]]
    with io.open(ap, "w", encoding="utf-8", newline="\n") as f:
        json.dump(aj, f, ensure_ascii=False, indent=1)

    perf_p = os.path.join(cdir, "auto_perf.json")
    if os.path.isfile(perf_p):
        pj = json.load(open(perf_p, encoding="utf-8"))
        pj["cockpitAusblenden"] = aus
        pj["vr_eye"] = aj["vr_eye"]
        with io.open(perf_p, "w", encoding="utf-8", newline="\n") as f:
            json.dump(pj, f, ensure_ascii=False, indent=1)

    return cabin_tris, wheel_tris, len(E_final), len(b_out)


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
    return only or None


def main():
    only = _parse_only()
    targets = only if only else list(CAR_SPECS.keys())
    print(f"Blender {bpy.app.version_string}: Building Wave C2 6-DOF VR cockpits for {targets}...")
    for cid in targets:
        assert cid in CAR_SPECS, f"Unknown car in Wave C2: {cid}"
        c_tris, w_tris, n_v, n_b = rebuild_car(cid, CAR_SPECS[cid])
        print(f"  OK {cid:10s} [{CAR_SPECS[cid]['theme']:15s}] cabin_tris={c_tris:5d} wheel_tris={w_tris:4d} total_tris={c_tris+w_tris:5d} verts={n_v:5d} bin={n_b/1024:5.1f}KB")
    print("DONE.")


if __name__ == "__main__":
    main()
