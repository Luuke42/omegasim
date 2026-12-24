#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.30 Cockpit Polish Tool (idempotent, k16 round-trip verified).

What it does:
  1. Replaces ALL 4-vertex (6-index) rectangular rear-view mirror quads across the
     31 non-rally cars with crisp 24-segment shaped polygon discs (25 verts, 72 inds):
       - Circular (p=2.0) for round classic wing mirrors
       - Smooth oval / teardrop (p=2.4) for curved GT/sports/F1 wing mirrors
       - Rounded capsule / stadium (p=3.6) for center rear-view mirrors
     with aspect-correct UVs matching mirror FBO aspect (L/R 1.6, M 320/112=2.857).
  2. Fits mirrors tightly inside measured auto.bin mirror housings, hides opaque
     static native mirror glass in auto.json cockpitAusblenden, and fixes misplaced
     mirrors (lolat70, p992gt3r center, mc12gt1, porsche917k, lynx220, kaefer, fusca,
     ferrari512bb, bmwm4gt3, corvettec6r, mustanggt3, audirs5, ferrarisf26).
  3. Builds a sleek 3D beveled dark-trim center mirror housing + windshield mounting
     stalk (INT_MirHousing_M) for cars whose spiegel_m is standalone (zero floating
     frameless rectangles!).
  4. Aligns unrotated rally side-mirror housings in INT_VR_Cabin to match mirror yaw.
  5. Adds precision-fitted live onboard instrument screens (INT_LiveDash,
     rolle='cockpit_emissive') + slim dark bezel (INT_LiveDash_Bezel) to ALL 21 cars
     that lack cockpit_emissive (using shared vr_cockpit_atlas.webp tiles):
       - (1,2) GT3 Bosch DDU10
       - (2,2) F1 steering-wheel LCD (gruppe='lenkrad')
       - (1,3) Classic Veglia/VDO/Smiths analog cluster
  6. Adds driver-head/body meshes that clip into the camera to cockpitAusblenden
     for SD cars (boxer96, cavallo360, fmcgt4, lynx220, nsx, spirit300).

Run via:
  python -B tools/cockpit_polish_v2030.py
"""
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

AUTOS_DIR = os.path.join(REPO, "img", "autos")
ATLAS_URL = "img/autos/vr_cockpit_atlas.webp"

# Tile coords in 4x4 atlas (V=0 top, V=1 bottom)
TILE_GT3 = (1, 2)      # Bosch DDU10
TILE_F1 = (2, 2)       # F1 wheel LCD
TILE_CLASSIC = (1, 3)  # Classic analog cluster
TILE_TRIM = (0, 3)     # Matte dark anodized trim/bezel

ROUND_CARS = {"kaefer", "fusca", "lolat70", "spider", "porsche917k", "capri_gr5", "fmcgt4"}
F1_CARS = {"ferrarisf26", "formel26"}
GT3_DASH_CARS = {
    "bmwm4gt3", "p992gt3r", "corvettec6r", "ferrari296gt3", "audirs5",
    "archerr9", "kongei", "lynx220", "vortexgt",
}
CLASSIC_DASH_CARS = {
    "ferrari512bb", "kaefer", "fusca", "caravelle", "boxer96",
    "carson96", "cavallo360", "fmcgt4", "nsx", "spirit300",
}

# Static native mirror glass parts to hide in cockpitAusblenden so live discs show cleanly
HIDE_MIRROR_PARTS = {
    "ferrari512bb": ["MIRRORS.001"],
    "corvettec6r": ["LOD_A_MIRROR_GLASS_LEFT_mm_misc", "LOD_A_MIRROR_GLASS_RIGHT_mm_misc"],
    "bmwm4gt3": ["Body-Mirror_n3d"],
    "mustanggt3": ["MUS_Glass_Mirror"],
    "mc12gt1": ["mirrorLeft", "mirrorRight"],
    "ferrarisf26": ["MIRRORL.001", "MIRRORR.001"],
    "audirs5": ["MIRROR"],
    "p992gt3r": ["MIRROR"],
    "porsche917k": ["por_17_962c_87_cockpit_mirrorR_mirrorRight_"],
    "boxer96": ["HEAD_s_0", "DRIVER_s_6", "DRIVERHAND_s_1", "STEERING_s_0"],
    "cavallo360": ["HEAD_s_0", "DRIVER_s_7"],
    "fmcgt4": ["HEAD_s_0", "DRIVER_s_0", "DRIVER001_s_1", "DRIVER002_s_0", "DRIVER003_s_1", "DRIVERHAND_s_1"],
    "lynx220": ["HEADS1_s_0", "DRIVERS9_s_9", "DRIVERHANDS_s_1"],
    "nsx": ["HEADS1_s_1", "DRIVERS20_s_11"],
    "spirit300": ["HEAD_s_1", "DRIVER_s_7", "DRIVERHAND_s_1"],
}

# Native center mirror housings we seat spiegel_m directly inside (skip standalone INT_MirHousing_M)
HAS_NATIVE_CENTER_MIRROR = {"p992gt3r", "audirs5", "fmcgt4"}

# Cars with custom-measured mirror housing overrides (re-applied idempotently)
CUSTOM_MIRROR_CARS = {
    "kaefer", "fusca", "p992gt3r", "corvettec6r", "bmwm4gt3", "ferrari512bb",
    "mustanggt3", "audirs5", "ferrarisf26", "lolat70", "mc12gt1", "porsche917k", "lynx220",
}


def _tile_uv(col, row, u_loc, v_loc):
    return (col * 0.25 + u_loc * 0.25, row * 0.25 + v_loc * 0.25)


def _norm(v):
    n = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if n < 1e-9:
        return (0.0, 0.0, -1.0)
    return (v[0] / n, v[1] / n, v[2] / n)


def _cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _build_superellipse_disc(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.4, segs=24, pitch_deg=0.0):
    """Build a 24-segment shaped mirror disc (25 verts, 72 indices) facing driver (-Z)."""
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    # Normal faces driver (-Z) rotated by yaw around Y and pitch around X.
    # For left mirror (+X), inward normal points slightly toward -X (driver), i.e., yaw > 0 rotates -Z toward -X.
    # Using OmegaSim convention: nx = -sin(yaw), nz = -cos(yaw) matches NAT_Spiegel_L normal (-0.28, 0, -0.96) for yaw=+16!
    nx = -math.sin(yaw) * math.cos(pitch)
    ny = math.sin(pitch)
    nz = -math.cos(yaw) * math.cos(pitch)
    N = _norm((nx, ny, nz))
    # Right vector along -X (so u=0 is +X/left-of-screen, u=1 is -X/right-of-screen when viewed looking forward)
    # Wait: in driver view looking +Z, screen-left is +X, screen-right is -X.
    # Mirror UV convention verified: +X -> u=0.0, -X -> u=1.0, top(+Y) -> v=1.0, bottom(-Y) -> v=0.0!
    up_ref = (0.0, 1.0, 0.0)
    R_vec = _norm(_cross(N, up_ref))  # points toward -X when N=(0,0,-1)
    # Verify sign: (0,0,-1) x (0,1,0) = (1,0,0) = +X! So negate for +X -> u=0, -X -> u=1.
    u_axis = (-R_vec[0], -R_vec[1], -R_vec[2])
    v_axis = _norm(_cross(u_axis, N))  # ( -1,0,0 ) x ( 0,0,-1 ) = ( 0, -1, 0 ) -> negate!
    v_axis = (-v_axis[0], -v_axis[1], -v_axis[2])
    # Double check: u_axis ~ (-1,0,0), v_axis ~ (0,+1,0)

    # Aspect-correct UV extents so round mirrors stay circular & wide M mirrors stay unstretched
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
        ca = math.cos(ang)
        sa = math.sin(ang)
        # Superellipse parameterization: |x/rx|^p + |y/ry|^p = 1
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


def _add_box_verts(verts, inds, cx, cy, cz, hx, hy, hz, uv_tile):
    """Append a beveled-feel solid box mapped inside uv_tile=(col,row)."""
    col, row = uv_tile
    u0, v0 = _tile_uv(col, row, 0.12, 0.12)
    u1, v1 = _tile_uv(col, row, 0.88, 0.88)
    faces = [
        ((0, 0, -1), [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz)]),
        ((0, 0, 1), [(hx, -hy, hz), (-hx, -hy, hz), (-hx, hy, hz), (hx, hy, hz)]),
        ((1, 0, 0), [(hx, -hy, -hz), (hx, -hy, hz), (hx, hy, hz), (hx, hy, -hz)]),
        ((-1, 0, 0), [(-hx, -hy, hz), (-hx, -hy, -hz), (-hx, hy, -hz), (-hx, hy, hz)]),
        ((0, 1, 0), [(-hx, hy, -hz), (hx, hy, -hz), (hx, hy, hz), (-hx, hy, hz)]),
        ((0, -1, 0), [(-hx, -hy, hz), (hx, -hy, hz), (hx, -hy, -hz), (-hx, -hy, -hz)]),
    ]
    uvs = [(u0, v1), (u1, v1), (u1, v0), (u0, v0)]
    for n, corners in faces:
        base = len(verts)
        for (ox, oy, oz), (u, v) in zip(corners, uvs):
            verts.append([cx + ox, cy + oy, cz + oz, n[0], n[1], n[2], u, v])
        inds.extend([base, base + 1, base + 2, base, base + 2, base + 3])


def _build_center_mirror_housing(cx, cy, cz, rx, ry, yaw_deg=0.0, stalk_len=0.085, segs=24):
    """Build sleek 3D beveled dark-trim mirror housing cup + bezel lip + mounting stalk."""
    p_exp = 3.6
    rim_out_x = rx + 0.008
    rim_out_y = ry + 0.007
    rim_in_x = rx * 0.98
    rim_in_y = ry * 0.98
    depth = 0.024
    back_scale = 0.88
    col, row = TILE_TRIM
    uc, vc = _tile_uv(col, row, 0.5, 0.5)
    u0, v0 = _tile_uv(col, row, 0.15, 0.15)
    u1, v1 = _tile_uv(col, row, 0.85, 0.85)

    yaw = math.radians(yaw_deg)
    u_axis = (-math.cos(yaw), 0.0, math.sin(yaw))
    v_axis = (0.0, 1.0, 0.0)
    n_front = (-math.sin(yaw), 0.0, -math.cos(yaw))
    n_back = (-n_front[0], 0.0, -n_front[2])

    def ring_pts(ax, ay, z_off):
        pts = []
        for k in range(segs):
            ang = 2.0 * math.pi * k / segs
            ca, sa = math.cos(ang), math.sin(ang)
            ex = math.copysign(abs(ca) ** (2.0 / p_exp), ca)
            ey = math.copysign(abs(sa) ** (2.0 / p_exp), sa)
            px = cx + u_axis[0] * (ex * ax) + n_back[0] * z_off
            py = cy + v_axis[1] * (ey * ay)
            pz = cz + u_axis[2] * (ex * ax) + n_back[2] * z_off
            pts.append((px, py, pz, ex, ey))
        return pts

    verts = []
    inds = []
    r_in = ring_pts(rim_in_x, rim_in_y, -0.002)
    r_lip = ring_pts(rim_out_x, rim_out_y, -0.003)
    r_mid = ring_pts(rim_out_x * 1.02, rim_out_y * 1.02, 0.005)
    r_back = ring_pts(rim_out_x * back_scale, rim_out_y * back_scale, depth)

    def add_strip(ringA, ringB, use_radial=False):
        for k in range(segs):
            k2 = (k + 1) % segs
            a0, a1 = ringA[k], ringA[k2]
            b0, b1 = ringB[k], ringB[k2]
            base = len(verts)
            for p in (a0, a1, b1, b0):
                if use_radial:
                    nm = _norm((u_axis[0] * p[3] + u_axis[0] * 0.0, p[4], u_axis[2] * p[3]))
                else:
                    nm = n_front
                verts.append([p[0], p[1], p[2], nm[0], nm[1], nm[2], u0, v0])
            inds.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    add_strip(r_in, r_lip, False)
    add_strip(r_lip, r_mid, True)
    add_strip(r_mid, r_back, True)

    # Back cap
    bc_idx = len(verts)
    verts.append([cx + n_back[0] * depth, cy, cz + n_back[2] * depth, n_back[0], 0.0, n_back[2], uc, vc])
    for k in range(segs):
        p = r_back[k]
        verts.append([p[0], p[1], p[2], n_back[0], 0.0, n_back[2], u1, v1])
    for k in range(segs):
        inds.extend([bc_idx, bc_idx + 1 + ((k + 1) % segs), bc_idx + 1 + k])

    # Slender 12-segment mounting stalk rising from back center up & forward toward windshield header
    st_segs = 12
    st_r = 0.0065
    p_bot = (cx + n_back[0] * (depth * 0.65), cy + ry * 0.65, cz + n_back[2] * (depth * 0.65))
    p_top = (cx + n_back[0] * (depth * 0.65 + stalk_len * 0.55), cy + ry * 0.65 + stalk_len, cz + n_back[2] * (depth * 0.65 + stalk_len * 0.55))
    base_st = len(verts)
    for end_p in (p_bot, p_top):
        for k in range(st_segs):
            a = 2.0 * math.pi * k / st_segs
            ox, oz = math.cos(a) * st_r, math.sin(a) * st_r
            verts.append([end_p[0] + ox, end_p[1], end_p[2] + oz, math.cos(a), 0.15, math.sin(a), uc, vc])
    for k in range(st_segs):
        k2 = (k + 1) % st_segs
        a0, a1 = base_st + k, base_st + k2
        b0, b1 = base_st + st_segs + k, base_st + st_segs + k2
        inds.extend([a0, a1, b1, a0, b1, b0])

    # Header windshield mount puck
    _add_box_verts(verts, inds, p_top[0], p_top[1] + 0.006, p_top[2], 0.018, 0.007, 0.022, TILE_TRIM)
    return np.asarray(verts, dtype=np.float32), np.asarray(inds, dtype=np.uint16)


def _build_dash_screen_and_bezel(cx, cy, cz, w, h, tile_col, tile_row, tilt_deg=10.0, is_f1=False):
    """Build a crisp live emissive instrument screen + dark beveled bezel facing driver (-Z)."""
    tilt = math.radians(tilt_deg)
    # Normal faces driver (-Z), tilted slightly upward (+Y)
    ny = math.sin(tilt)
    nz = -math.cos(tilt)
    n = _norm((0.0, ny, nz))
    u_axis = (-1.0, 0.0, 0.0)   # u_loc=0 at +X (screen left), u_loc=1 at -X (screen right)
    v_axis = (0.0, math.cos(tilt), math.sin(tilt))  # v_loc=0 at top, v_loc=1 at bottom (V=0 top!)

    # Screen quad UV coords
    if is_f1:
        # Sample ONLY the LED strip + LCD area of F1 tile (2,2): u_loc=[0.20, 0.80], v_loc=[0.07, 0.54]
        u0, v0 = _tile_uv(tile_col, tile_row, 0.20, 0.07)
        u1, v1 = _tile_uv(tile_col, tile_row, 0.80, 0.54)
    else:
        u0, v0 = _tile_uv(tile_col, tile_row, 0.02, 0.02)
        u1, v1 = _tile_uv(tile_col, tile_row, 0.98, 0.98)

    hw, hh = w * 0.5, h * 0.5
    def pt(sx, sy, sz_off=0.0):
        return (
            cx + u_axis[0] * sx + v_axis[0] * sy + n[0] * sz_off,
            cy + u_axis[1] * sx + v_axis[1] * sy + n[1] * sz_off,
            cz + u_axis[2] * sx + v_axis[2] * sy + n[2] * sz_off,
        )

    # Top-left, Top-right, Bottom-right, Bottom-left (screen-space)
    tl = pt(-hw, hh, 0.002)
    tr = pt(hw, hh, 0.002)
    br = pt(hw, -hh, 0.002)
    bl = pt(-hw, -hh, 0.002)
    sv = np.asarray([
        [tl[0], tl[1], tl[2], n[0], n[1], n[2], u0, v0],
        [tr[0], tr[1], tr[2], n[0], n[1], n[2], u1, v0],
        [br[0], br[1], br[2], n[0], n[1], n[2], u1, v1],
        [bl[0], bl[1], bl[2], n[0], n[1], n[2], u0, v1],
    ], dtype=np.float32)
    si = np.asarray([0, 1, 2, 0, 2, 3], dtype=np.uint16)

    # Slim dark bezel strictly behind screen in the SAME tilted (u_axis, v_axis, n) frame!
    bv_list, bi_list = [], []
    pad = 0.005 if is_f1 else 0.007
    lip_w = 0.004 if is_f1 else 0.006
    def add_oriented_box(su, sv_c, sn, hu, hv, hn):
        col_b, row_b = TILE_TRIM
        bu0, bv0 = _tile_uv(col_b, row_b, 0.12, 0.12)
        bu1, bv1 = _tile_uv(col_b, row_b, 0.88, 0.88)
        def p_loc(ou, ov, on):
            return (
                cx + u_axis[0] * (su + ou) + v_axis[0] * (sv_c + ov) + n[0] * (sn + on),
                cy + u_axis[1] * (su + ou) + v_axis[1] * (sv_c + ov) + n[1] * (sn + on),
                cz + u_axis[2] * (su + ou) + v_axis[2] * (sv_c + ov) + n[2] * (sn + on),
            )
        def n_loc(nu, nv, nn):
            return _norm((
                u_axis[0] * nu + v_axis[0] * nv + n[0] * nn,
                u_axis[1] * nu + v_axis[1] * nv + n[1] * nn,
                u_axis[2] * nu + v_axis[2] * nv + n[2] * nn,
            ))
        faces = [
            ((0, 0, 1),  [(-hu, -hv, hn), (hu, -hv, hn), (hu, hv, hn), (-hu, hv, hn)]),
            ((0, 0, -1), [(hu, -hv, -hn), (-hu, -hv, -hn), (-hu, hv, -hn), (hu, hv, -hn)]),
            ((1, 0, 0),  [(hu, -hv, hn), (hu, -hv, -hn), (hu, hv, -hn), (hu, hv, hn)]),
            ((-1, 0, 0), [(-hu, -hv, -hn), (-hu, -hv, hn), (-hu, hv, hn), (-hu, hv, -hn)]),
            ((0, 1, 0),  [(-hu, hv, hn), (hu, hv, hn), (hu, hv, -hn), (-hu, hv, -hn)]),
            ((0, -1, 0), [(-hu, -hv, -hn), (hu, -hv, -hn), (hu, -hv, hn), (-hu, -hv, hn)]),
        ]
        fuvs = [(bu0, bv1), (bu1, bv1), (bu1, bv0), (bu0, bv0)]
        for fn, corners in faces:
            base = len(bv_list)
            nm = n_loc(*fn)
            for c_pt, (fu, fv) in zip(corners, fuvs):
                wp = p_loc(*c_pt)
                bv_list.append([wp[0], wp[1], wp[2], nm[0], nm[1], nm[2], fu, fv])
            bi_list.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    # Backplate behind screen (screen is at sn=+0.002, backplate spans [-0.008, -0.001])
    add_oriented_box(0.0, 0.0, -0.0045, hw + pad, hh + pad, 0.0035)
    # 4 outer rim frame lips strictly OUTSIDE the screen quad (never occluding pixels!)
    add_oriented_box(0.0, hh + lip_w * 0.5, 0.0, hw + pad, lip_w * 0.5, 0.004)
    add_oriented_box(0.0, -(hh + lip_w * 0.5), 0.0, hw + pad, lip_w * 0.5, 0.004)
    add_oriented_box(hw + lip_w * 0.5, 0.0, 0.0, lip_w * 0.5, hh + pad, 0.004)
    add_oriented_box(-(hw + lip_w * 0.5), 0.0, 0.0, lip_w * 0.5, hh + pad, 0.004)
    return sv, si, np.asarray(bv_list, dtype=np.float32), np.asarray(bi_list, dtype=np.uint16)


def _load_auto(car_dir):
    aj_path = os.path.join(car_dir, "auto.json")
    ab_path = os.path.join(car_dir, "auto.bin")
    aj, E, I = bin_kompakt.lesen(aj_path, ab_path)
    return aj, E, I


def _part_pts(E, I, t):
    e0 = int(t.get("ecke0", 0))
    i0 = int(t["index0"])
    ni = int(t["indizes"])
    idx = I[i0:i0 + ni].astype(np.int64) + e0
    return E[idx]


def _bbox(pts):
    if len(pts) == 0:
        return None
    mn = pts[:, :3].min(axis=0)
    mx = pts[:, :3].max(axis=0)
    return mn, mx


def _measure_mirror_face(E, I, names, side):
    """Find true centroid, projected (w, h), yaw/pitch, and normal of driver-facing mirror surface."""
    pts_all = []
    for t in names:
        p = _part_pts(E, I, t)
        if side == "L":
            p = p[p[:, 0] > 0.25]
        elif side == "R":
            p = p[p[:, 0] < -0.25]
        else:
            p = p[(p[:, 0] >= -0.25) & (p[:, 0] <= 0.25)]
        if len(p) >= 3:
            pts_all.append(p)
    if not pts_all:
        return None
    P = np.vstack(pts_all)
    # Prefer driver-facing normals (nz < -0.45)
    back = P[P[:, 5] < -0.45]
    if len(back) >= 6:
        P = back
    mn, mx = P[:, :3].min(axis=0), P[:, :3].max(axis=0)
    ctr = P[:, :3].mean(axis=0)
    n_avg = P[:, 3:6].mean(axis=0)
    if n_avg[2] > 0:
        n_avg = -n_avg
    nx, ny, nz = _norm((float(n_avg[0]), float(n_avg[1]), float(n_avg[2])))
    yaw_deg = math.degrees(math.atan2(-nx, -nz))
    pitch_deg = max(-12.0, min(12.0, math.degrees(math.asin(max(-1.0, min(1.0, ny))))))
    w_proj = math.hypot(float(mx[0] - mn[0]), float(mx[2] - mn[2]))
    return (
        float(ctr[0]),
        float(ctr[1]),
        float(ctr[2]),
        float(w_proj),
        float(mx[1] - mn[1]),
        float(yaw_deg),
        float(pitch_deg),
        nx, ny, nz,
    )


def _append_part(parts_out, all_E, all_I, name, rolle, gruppe, E_part, I_part, rough=0.35, tex=None):
    e0 = int(sum(len(x) for x in all_E))
    i0 = int(sum(len(x) for x in all_I))
    all_E.append(E_part.astype(np.float32))
    all_I.append(I_part.astype(np.uint16))
    entry = {
        "name": name,
        "rolle": rolle,
        "gruppe": gruppe,
        "ecke0": e0,
        "index0": i0,
        "indizes": int(len(I_part)),
        "rough": float(rough),
    }
    if tex:
        entry["tex"] = tex
    parts_out.append(entry)


def _extract_part(E, I, t):
    e0 = int(t.get("ecke0", 0))
    i0 = int(t["index0"])
    ni = int(t["indizes"])
    loc_I = I[i0:i0 + ni].copy()
    max_i = int(loc_I.max()) if len(loc_I) else 0
    # Compute vertex slice belonging strictly to this part
    # Find next part's ecke0 or end; safely remap indices to 0..k-1
    uniq, inv = np.unique(loc_I, return_inverse=True)
    sub_E = E[e0 + uniq.astype(np.int64)].copy()
    sub_I = inv.astype(np.uint16)
    return sub_E, sub_I


def _custom_mirror_specs(cid, aj, aE, aI, cj, cE, cI):
    """Returns dict slot -> (cx, cy, cz, rx, ry, yaw, p_exp) for exact housing fit."""
    specs = {}
    teiles = aj.get("teile", [])
    by_name = lambda pred: [t for t in teiles if pred(t["name"])]

    def current_rect(slot):
        rname = "spiegel_" + slot.lower()
        for t in cj.get("teile", []):
            if t.get("rolle") == rname:
                p = _part_pts(cE, cI, t)
                if len(p):
                    mn, mx = p[:, :3].min(axis=0), p[:, :3].max(axis=0)
                    avg_n = p[:, 3:6].mean(axis=0)
                    # Determine yaw sign cleanly
                    yaw = 14.0 if slot == "L" else (-14.0 if slot == "R" else 0.0)
                    return (
                        float((mn[0] + mx[0]) * 0.5),
                        float((mn[1] + mx[1]) * 0.5),
                        float((mn[2] + mx[2]) * 0.5),
                        float((mx[0] - mn[0]) * 0.5),
                        float((mx[1] - mn[1]) * 0.5),
                        yaw,
                    )
        return None

    # Default specs from existing cockpit mirror rects (shrunk nicely so zero corner protrusion!)
    for slot in ("L", "R", "M"):
        cur = current_rect(slot)
        if not cur:
            continue
        cx, cy, cz, rx, ry, yaw = cur
        if slot == "M":
            specs["M"] = (cx, cy, cz, min(0.092, rx * 0.96), min(0.025, ry * 0.92), 0.0, 3.6)
        elif cid in ROUND_CARS:
            rr = max(0.032, min(0.048, min(rx, ry) * 0.88))
            specs[slot] = (cx, cy, cz, rr, rr, yaw, 2.0)
        else:
            specs[slot] = (cx, cy, cz, max(0.042, rx * 0.86), max(0.022, ry * 0.86), yaw, 2.4)

    # ---- Per-car exact housing overrides measured from auto.bin ----
    if cid in ("kaefer", "fusca"):
        # Round chrome VW Beetle wing mirrors: full circular head facing straight back (yaw=0)
        m_parts = by_name(lambda n: n == ("Spiegel" if cid == "kaefer" else "Außenspiegel"))
        if m_parts:
            all_p = np.vstack([_part_pts(aE, aI, t) for t in m_parts])
            for slot, sgn in (("L", 1.0), ("R", -1.0)):
                head = all_p[(all_p[:, 0] * sgn > 0.72) & (all_p[:, 2] < 0.485) & (all_p[:, 5] < -0.5)]
                if len(head) >= 12:
                    mn, mx = head[:, :3].min(axis=0), head[:, :3].max(axis=0)
                    specs[slot] = (
                        float((mn[0] + mx[0]) * 0.5),
                        float((mn[1] + mx[1]) * 0.5),
                        float(mn[2] - 0.004),
                        0.049, 0.049,
                        0.0, 2.0, 0.0,
                    )
        # Center mirror sits neatly near windshield header
        specs["M"] = (0.0, 1.242, 0.483, 0.088, 0.024, 0.0, 3.6, 0.0)

    elif cid == "lolat70":
        # Fixed from broken rear bumper (Z=-2.135) -> actual fender bullet mirrors!
        specs["L"] = (0.702, 0.679, 0.800, 0.031, 0.031, 14.0, 2.0, 0.0)
        specs["R"] = (-0.702, 0.679, 0.800, 0.031, 0.031, -14.0, 2.0, 0.0)
        specs["M"] = (0.0, 0.865, 0.340, 0.082, 0.022, 0.0, 3.6, 0.0)

    elif cid == "ferrari512bb":
        for slot, sgn in (("L", 1.0), ("R", -1.0)):
            specs[slot] = (0.862 * sgn, 0.785, 0.452, 0.058, 0.036, 2.0 * sgn, 2.5, 0.0)
        # Place visible framed center mirror at upper windshield header (native MIRRORS.001 M sat behind driver head!)
        specs["M"] = (0.0, 0.975, 0.340, 0.088, 0.023, 0.0, 3.6, 0.0)

    elif cid == "bmwm4gt3":
        m_parts = by_name(lambda n: n == "Body-Mirror_n3d")
        for slot, sgn in (("L", 1.0), ("R", -1.0)):
            mf = _measure_mirror_face(aE, aI, m_parts, slot)
            if mf:
                cx, cy, cz, w_proj, h, yaw, pitch, nx, ny, nz = mf
                specs[slot] = (cx + nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, 0.078, 0.045, yaw, 2.4, pitch)
        specs["M"] = (0.0, 1.081, 0.422, 0.088, 0.024, 0.0, 3.6, 0.0)

    elif cid == "p992gt3r":
        m_parts = by_name(lambda n: n == "MIRROR")
        for slot in ("L", "R", "M"):
            mf = _measure_mirror_face(aE, aI, m_parts, slot)
            if mf:
                cx, cy, cz, w_proj, h, yaw, pitch, nx, ny, nz = mf
                if slot == "M":
                    # Exact physical center mirror housing (verified flush in p992gt3r.png)
                    specs["M"] = (cx, cy, cz - 0.003, min(0.115, w_proj * 0.42), min(0.022, h * 0.40), 0.0, 3.6, 0.0)
                else:
                    specs[slot] = (cx + nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, 0.064, 0.040, yaw, 2.4, pitch)

    elif cid == "corvettec6r":
        m_parts = by_name(lambda n: n == "LOD_A_MIRROR_GLASS_LEFT_mm_misc")
        mf = _measure_mirror_face(aE, aI, m_parts, "L")
        if mf:
            cx, cy, cz, w_proj, h, yaw, pitch, nx, ny, nz = mf
            specs["L"] = (cx + nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, 0.068, 0.038, yaw, 2.4, pitch)
            specs["R"] = (-cx - nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, 0.068, 0.038, -yaw, 2.4, pitch)
        specs["M"] = (0.0, 0.976, -0.088, 0.086, 0.023, 0.0, 3.6, 0.0)

    elif cid == "mustanggt3":
        m_parts = by_name(lambda n: n == "MUS_Glass_Mirror")
        for slot in ("L", "R"):
            mf = _measure_mirror_face(aE, aI, m_parts, slot)
            if mf:
                cx, cy, cz, w_proj, h, yaw, pitch, nx, ny, nz = mf
                specs[slot] = (cx + nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, min(0.066, w_proj * 0.42), min(0.028, h * 0.42), yaw, 2.4, pitch)

    elif cid == "mc12gt1":
        specs["L"] = (0.822, 0.806, 0.344, 0.056, 0.031, 14.0, 2.4, 0.0)
        specs["R"] = (-0.822, 0.806, 0.344, 0.056, 0.031, -14.0, 2.4, 0.0)

    elif cid == "porsche917k":
        # Fix asymmetric left mirror to match right bullet mirror symmetrically
        specs["R"] = (-0.540, 0.748, 0.300, 0.044, 0.036, -14.0, 2.0, 0.0)
        specs["L"] = (0.540, 0.748, 0.300, 0.044, 0.036, 14.0, 2.0, 0.0)

    elif cid == "audirs5":
        m_parts = by_name(lambda n: n == "MIRROR")
        for slot in ("L", "R", "M"):
            mf = _measure_mirror_face(aE, aI, m_parts, slot)
            if mf:
                cx, cy, cz, w_proj, h, yaw, pitch, nx, ny, nz = mf
                if slot == "M":
                    specs["M"] = (cx + nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, min(0.105, w_proj * 0.42), min(0.025, h * 0.40), 0.0, 3.6, 0.0)
                else:
                    specs[slot] = (cx + nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, min(0.060, w_proj * 0.42), min(0.032, h * 0.42), yaw, 2.4, pitch)

    elif cid == "ferrarisf26":
        m_parts_l = by_name(lambda n: n == "MIRRORL.001")
        m_parts_r = by_name(lambda n: n == "MIRRORR.001")
        mf_l = _measure_mirror_face(aE, aI, m_parts_l, "L")
        mf_r = _measure_mirror_face(aE, aI, m_parts_r, "R")
        if mf_l:
            cx, cy, cz, w_proj, h, yaw, pitch, nx, ny, nz = mf_l
            specs["L"] = (cx + nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, min(0.068, w_proj * 0.40), min(0.019, h * 0.42), yaw, 2.5, pitch)
        if mf_r:
            cx, cy, cz, w_proj, h, yaw, pitch, nx, ny, nz = mf_r
            specs["R"] = (cx + nx * 0.004, cy + ny * 0.004, cz + nz * 0.004, min(0.068, w_proj * 0.40), min(0.019, h * 0.42), yaw, 2.5, pitch)

    elif cid == "lynx220":
        # Fix asymmetric Z between L (0.532) and R (0.782) -> align symmetrically to L
        if "L" in specs and "R" in specs:
            lx, ly, lz, lrx, lry, lyaw, lp = specs["L"]
            specs["R"] = (-abs(lx), ly, lz, lrx, lry, -abs(lyaw), lp, 0.0)

    return specs


def _dash_screen_spec(cid, aj, aE, aI, cj, cE, cI):
    """Returns (cx, cy, cz, w, h, tile_col, tile_row, tilt_deg, gruppe, is_f1) for missing cockpit_emissive."""
    # Exact measured positions for native cars + carefully framed SD dash pods
    presets = {
        # GT3 / Modern DDU10 (1, 2)
        "bmwm4gt3":      (0.374, 0.838, 0.517, 0.168, 0.072, TILE_GT3[0], TILE_GT3[1], 10.0, "cockpit", False),
        "p992gt3r":      (0.299, 0.785, 0.376, 0.165, 0.078, TILE_GT3[0], TILE_GT3[1], 12.0, "cockpit", False),
        "corvettec6r":   (0.403, 0.716, -0.028, 0.168, 0.082, TILE_GT3[0], TILE_GT3[1], 10.0, "cockpit", False),
        "ferrari296gt3": (0.312, 0.712, 0.405, 0.165, 0.076, TILE_GT3[0], TILE_GT3[1], 12.0, "cockpit", False),
        "audirs5":       (0.253, 0.790, 0.185, 0.165, 0.082, TILE_GT3[0], TILE_GT3[1], 10.0, "cockpit", False),
        # F1 steering-wheel LCD (2, 2) rotating with lenkrad!
        "ferrarisf26":   (0.000, 0.708, 0.391, 0.092, 0.056, TILE_F1[0], TILE_F1[1], 0.0, "lenkrad", True),
        "formel26":      (0.000, 0.618, -0.520, 0.092, 0.058, TILE_F1[0], TILE_F1[1], 16.0, "lenkrad", True),
        # Classic Analog Clusters (1, 3) — proportional height so round dials stay crisp and clear of cowl/rim!
        "ferrari512bb":  (0.248, 0.728, 0.498, 0.190, 0.095, TILE_CLASSIC[0], TILE_CLASSIC[1], 10.0, "cockpit", False),
        "kaefer":        (0.375, 0.968, 0.514, 0.185, 0.096, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        "fusca":         (0.375, 0.968, 0.514, 0.185, 0.096, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        "caravelle":     (0.440, 1.125, 0.905, 0.220, 0.112, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        # 10 Speed Dreams cars
        "archerr9":      (-0.344, 0.735, 0.165, 0.175, 0.082, TILE_GT3[0], TILE_GT3[1], 12.0, "cockpit", False),
        "boxer96":       (0.340, 0.725, 0.455, 0.235, 0.090, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        "carson96":      (0.340, 0.725, 0.448, 0.235, 0.090, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        "cavallo360":    (0.370, 0.695, 0.440, 0.235, 0.090, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        "fmcgt4":        (0.410, 0.675, 0.460, 0.235, 0.090, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        "kongei":        (0.360, 0.585, 0.605, 0.175, 0.082, TILE_GT3[0], TILE_GT3[1], 12.0, "cockpit", False),
        "lynx220":       (-0.377, 0.610, 0.605, 0.175, 0.082, TILE_GT3[0], TILE_GT3[1], 12.0, "cockpit", False),
        "nsx":           (0.352, 0.740, 0.495, 0.235, 0.090, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        "spirit300":     (-0.360, 0.785, 0.525, 0.235, 0.090, TILE_CLASSIC[0], TILE_CLASSIC[1], 12.0, "cockpit", False),
        "vortexgt":      (0.350, 0.705, 0.230, 0.175, 0.082, TILE_GT3[0], TILE_GT3[1], 12.0, "cockpit", False),
    }
    return presets.get(cid)


def _align_rally_mirror_housings(cj, cE, cI):
    """Align any unrotated side-mirror housing boxes inside INT_VR_Cabin to match mirror yaw."""
    mirs = {}
    for t in cj.get("teile", []):
        r = t.get("rolle", "")
        if r in ("spiegel_l", "spiegel_r"):
            p = _part_pts(cE, cI, t)
            if len(p) >= 3:
                mn, mx = p[:, :3].min(axis=0), p[:, :3].max(axis=0)
                ctr = (mn + mx) * 0.5
                avg_n = p[:, 3:6].mean(axis=0)
                yaw = math.atan2(-avg_n[0], -avg_n[2]) if abs(avg_n[2]) > 0.05 else 0.0
                mirs[r] = (ctr, yaw)
    if not mirs:
        return False

    changed = False
    for t in cj.get("teile", []):
        if t.get("name") != "INT_VR_Cabin":
            continue
        e0 = int(t.get("ecke0", 0))
        i0 = int(t["index0"])
        ni = int(t["indizes"])
        # Find isolated vertex clusters near mirror center with tight bounding box (<=0.24m wide, <=0.14m tall)
        tri_idx = cI[i0:i0 + ni].astype(np.int64).reshape(-1, 3) + e0
        # Build connected components via vertex coordinate hash
        verts_used = np.unique(tri_idx)
        parent = {}
        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a
        pos_map = {}
        for v in verts_used:
            parent[int(v)] = int(v)
            key = (round(float(cE[v, 0]), 4), round(float(cE[v, 1]), 4), round(float(cE[v, 2]), 4))
            if key in pos_map:
                ra, rb = find(int(v)), find(pos_map[key])
                if ra != rb:
                    parent[ra] = rb
            else:
                pos_map[key] = int(v)
        for a, b, c in tri_idx:
            ra, rb, rc = find(int(a)), find(int(b)), find(int(c))
            if ra != rb:
                parent[rb] = ra
            if ra != rc:
                parent[rc] = ra
        comps = {}
        for v in verts_used:
            r = find(int(v))
            comps.setdefault(r, []).append(int(v))

        for comp_v in comps.values():
            if len(comp_v) < 8 or len(comp_v) > 250:
                continue
            pts = cE[comp_v, :3]
            mn, mx = pts.min(axis=0), pts.max(axis=0)
            sz = mx - mn
            if sz[0] > 0.24 or sz[1] > 0.16 or sz[2] > 0.14:
                continue
            c_ctr = (mn + mx) * 0.5
            for rname, (m_ctr, m_yaw) in mirs.items():
                if abs(c_ctr[0] - m_ctr[0]) < 0.08 and abs(c_ctr[1] - m_ctr[1]) < 0.06 and abs(c_ctr[2] - m_ctr[2]) < 0.08:
                    # Check if housing rear face is axis-aligned (unrotated ~0 deg)
                    rear_pts = cE[comp_v]
                    rn = rear_pts[rear_pts[:, 5] < -0.7]
                    if len(rn) >= 4:
                        mean_nx = abs(float(rn[:, 3].mean()))
                        if mean_nx < 0.08 and abs(m_yaw) > 0.12:
                            cy_s, sy_s = math.cos(m_yaw), math.sin(m_yaw)
                            for vi in comp_v:
                                dx = cE[vi, 0] - m_ctr[0]
                                dz = cE[vi, 2] - m_ctr[2]
                                cE[vi, 0] = m_ctr[0] + dx * cy_s + dz * sy_s
                                cE[vi, 2] = m_ctr[2] - dx * sy_s + dz * cy_s
                                nx, nz = cE[vi, 3], cE[vi, 5]
                                cE[vi, 3] = nx * cy_s + nz * sy_s
                                cE[vi, 5] = -nx * sy_s + nz * cy_s
                            changed = True
    return changed


def polish_car(cid):
    car_dir = os.path.join(AUTOS_DIR, cid)
    cp = os.path.join(car_dir, "cockpit.json")
    cb = os.path.join(car_dir, "cockpit.bin")
    ap = os.path.join(car_dir, "auto.json")
    if not os.path.isfile(cp) or not os.path.isfile(cb) or not os.path.isfile(ap):
        return None
    if cid == "rcdrohne":
        return "skip (FPV drone)"

    cj, cE, cI = bin_kompakt.lesen(cp, cb)
    aj, aE, aI = _load_auto(car_dir)

    teile = cj.get("teile", [])
    roles = [t.get("rolle", "") for t in teile]
    mirs = [t for t in teile if t.get("rolle", "").startswith("spiegel_")]
    has_rect_mir = any(t.get("indizes", 0) <= 6 for t in mirs)
    has_emis = any(r in ("cockpit_emissive", "cockpit_hud") for r in roles)
    is_rally = cid.startswith("rally_") or cid in ("fmccentre04", "saxxon")

    notes = []
    auto_changed = False

    # Update auto.json cockpitAusblenden for mirror glass & clipping driver parts
    if cid in HIDE_MIRROR_PARTS:
        aus = list(aj.get("cockpitAusblenden") or [])
        avail = {t["name"] for t in aj.get("teile", [])}
        added = []
        for nm in HIDE_MIRROR_PARTS[cid]:
            if nm in avail and nm not in aus:
                aus.append(nm)
                added.append(nm)
        if added:
            aj["cockpitAusblenden"] = aus
            auto_changed = True
            notes.append(f"hide+{len(added)}")

    # Rally housing yaw alignment check
    if is_rally and not has_rect_mir:
        if _align_rally_mirror_housings(cj, cE, cI):
            meta_out, b_out = bin_kompakt.packen(cj, cE, cI)
            with open(cb, "wb") as f:
                f.write(b_out)
            with open(cp, "w", encoding="utf-8") as f:
                json.dump(meta_out, f, ensure_ascii=False, indent=1)
            notes.append("rally-mir-aligned")
        if auto_changed:
            with open(ap, "w", encoding="utf-8") as f:
                json.dump(aj, f, ensure_ascii=False, indent=1)
        return ", ".join(notes) if notes else "ok"

    # Skip aircraft (no mirrors, already have vr_aircraft_cockpit_atlas emissive/hud)
    if cid.startswith("rcflug") or cid.startswith("rcheli"):
        return "skip (aircraft)"

    dash_spec = None if (has_emis and not any(t.get("name") == "INT_LiveDash" for t in teile)) else _dash_screen_spec(cid, aj, aE, aI, cj, cE, cI)
    if not has_rect_mir and not dash_spec:
        if auto_changed:
            with open(ap, "w", encoding="utf-8") as f:
                json.dump(aj, f, ensure_ascii=False, indent=1)
        return ", ".join(notes) if notes else "ok"

    re_mir = has_rect_mir or (cid in CUSTOM_MIRROR_CARS)
    mir_specs = _custom_mirror_specs(cid, aj, aE, aI, cj, cE, cI) if re_mir else {}

    # Rebuild cockpit mesh list cleanly (removing old rect mirrors + any prior generated polish parts for idempotency)
    new_parts = []
    all_E = []
    all_I = []
    sp_meta = dict(cj.get("spiegel") or {})

    skip_names = {"INT_MirHousing_M", "INT_LiveDash", "INT_LiveDash_Bezel"}
    for t in teile:
        nm = t.get("name", "")
        r = t.get("rolle", "")
        if nm in skip_names:
            continue
        if re_mir and r in ("spiegel_l", "spiegel_r", "spiegel_m"):
            continue
        sub_E, sub_I = _extract_part(cE, cI, t)
        if len(sub_I) == 0:
            continue
        _append_part(new_parts, all_E, all_I, nm, r, t.get("gruppe", "fest"), sub_E, sub_I, t.get("rough", 0.35), t.get("tex"))

    # Add shaped 24-segment mirrors
    for slot in ("L", "R", "M"):
        if slot not in mir_specs:
            continue
        sp_entry = mir_specs[slot]
        if len(sp_entry) == 8:
            cx, cy, cz, rx, ry, yaw, p_exp, pitch = sp_entry
        else:
            cx, cy, cz, rx, ry, yaw, p_exp = sp_entry
            pitch = 0.0
        mE, mI = _build_superellipse_disc(cx, cy, cz, rx, ry, yaw, slot, p_exp=p_exp, segs=24, pitch_deg=pitch)
        _append_part(new_parts, all_E, all_I, f"INT_Spiegel_{slot}", f"spiegel_{slot.lower()}", "fest", mE, mI, 0.04)
        sp_meta[slot] = {
            "pos": [round(cx, 3), round(cy, 3), round(cz - 0.025 if slot != "M" else cz - 2.2, 3)],
            "yaw": round(yaw, 1),
        }
        # For center mirror M, point camera behind the rear bumper so own roof never blocks it!
        if slot == "M":
            laenge = float((aj.get("laenge") or aj.get("masse", {}).get("laenge") or 4.3))
            sp_meta["M"]["pos"] = [0.0, round(max(0.95, cy + 0.08), 3), round(-laenge * 0.48, 3)]
        else:
            sp_meta[slot]["pos"] = [round(cx + (0.03 if slot == "L" else -0.03), 3), round(cy, 3), round(cz - 0.02, 3)]
        notes.append(f"mir_{slot}")

        # Add standalone 3D beveled dark housing + stalk for center mirrors without native housing
        if slot == "M" and cid not in HAS_NATIVE_CENTER_MIRROR:
            hE, hI = _build_center_mirror_housing(cx, cy, cz, rx, ry, yaw_deg=0.0, stalk_len=0.095, segs=24)
            _append_part(new_parts, all_E, all_I, "INT_MirHousing_M", "cockpit", "fest", hE, hI, 0.62)
            notes.append("mir_M_housing")

    # Sync auto.json spiegel3d for lolat70
    if cid == "lolat70" and "L" in sp_meta and "R" in sp_meta:
        aj["spiegel3d"] = sp_meta
        auto_changed = True

    # Add precision-fitted live onboard instrument screen + slim dark bezel
    if dash_spec:
        cx, cy, cz, w, h, tc, tr, tilt_deg, gruppe, is_f1 = dash_spec
        sE, sI, bE, bI = _build_dash_screen_and_bezel(cx, cy, cz, w, h, tc, tr, tilt_deg=tilt_deg, is_f1=is_f1)
        _append_part(new_parts, all_E, all_I, "INT_LiveDash_Bezel", "cockpit", gruppe, bE, bI, 0.55)
        _append_part(new_parts, all_E, all_I, "INT_LiveDash", "cockpit_emissive", gruppe, sE, sI, 0.05)
        # Ensure cockpit.json has lenkrad config if gruppe == 'lenkrad'
        if gruppe == "lenkrad" and not cj.get("lenkrad") and aj.get("lenkrad"):
            cj["lenkrad"] = aj["lenkrad"]
        notes.append(f"dash({tc},{tr})")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)

    cj_out = dict(cj)
    cj_out["atlas"] = ATLAS_URL
    cj_out["ecken"] = int(len(E_final))
    cj_out["indizes"] = int(len(I_final))
    cj_out["teile"] = new_parts
    if sp_meta:
        cj_out["spiegel"] = sp_meta

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2, f"{cid}: size mismatch"
    # Verify exact k16 round-trip
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final), f"{cid}: index mismatch"
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)
    if auto_changed:
        with open(ap, "w", encoding="utf-8") as f:
            json.dump(aj, f, ensure_ascii=False, indent=1)
    return ", ".join(notes) if notes else "ok"


def main():
    cars = sorted(d for d in os.listdir(AUTOS_DIR) if os.path.isfile(os.path.join(AUTOS_DIR, d, "cockpit.json")))
    print(f"Polishing {len(cars)} cockpits for OmegaSim v2.0.30...")
    updated = 0
    for cid in cars:
        res = polish_car(cid)
        print(f"  {cid:18s}: {res}")
        if res and res not in ("ok", "skip (aircraft)", "skip (FPV drone)"):
            updated += 1
    print(f"Done. Updated {updated} cockpits.")


if __name__ == "__main__":
    main()
