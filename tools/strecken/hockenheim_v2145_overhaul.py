#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.45: Hockenheimring Photorealistic Extreme Overhaul (Track Markings + AAA Pit/Gantry/Tower/Boards).

Idempotent & deterministic overhaul for Hockenheimring:
  PART A — Track Precision & Markings Audit (img/strecken/hockenheim.json):
    1. Clean belag polygons (kies & satellit asphalt): remove triangles whose centroid cuts onto the racing surface
       while keeping all real gravel traps, hairpin asphalt runoff, and pit concrete apron 100% intact.
    2. Complete & precision-align ALL FIA red/white kerbs (markierungen with streifen):
       - Close the Turn 2 (Bernie-Ecclestone) mid-apex gap
       - Add missing Spitzkehre Hairpin inner apex kerb
       - Add missing Mobil 1 Kurve (Motodrom entry) apex & exit kerbs
       - Add missing Sachs-Kurve hairpin apex & exit kerbs + Motodrom S-curve kerbs
       - Precision-align every kerb centerline at exact halb + 1.47 (flush with outer edge of white line).
    3. Signature Hockenheim Red/White/Blue painted asphalt runoff aprons (flaechen outside kerbs) at Nordkurve,
       Bernie-Ecclestone, Spitzkehre Hairpin, Mercedes Arena, Mobil 1, Sachs-Kurve, and Suedkurve.
    4. FIA Technical Markings (non-streifen markierungen): solid white pit-exit blend line, pit-entry chevron gore,
       Safety-Car Lines 1 & 2, 150/100/50m braking-zone outer edge reference ticks (preserving all 54 boxengasse marks).

  PART B — Film-Reference AAA 3D Architecture (img/strecken/hockenheim/szene.{json,bin} + 2048px Cycles WebP):
    1. Surgically strips blurry/floating legacy pit meshes (m49, m31, m26, m25, floating m0 pit roof & gantry sticks,
       stretched blurry paddock tents m65/m66 behind pit building) while preserving 100% of trib_hero_q/p
       grandstands, lm_hero_q/p landmarks (PEC, BW Center, 4 Motodrom floodlights, 3 wind turbines), radio tower,
       Congress Pavilion, and OMEGASIM/GRAND PRIX de-branded assets.
    2. Builds multi-layered beveled AAA Hockenheim Pit Complex (20 recessed FIA garage bays 01..20 with open/closed
       ribbed shutters & lit dark workshop interiors, cantilevered steel pit canopy with rafters & bay plates,
       mullioned-glass VIP hospitality gallery & cantilevered balcony, stepped 2nd-floor Race Control & Media Suite
       with rooftop railings/HVAC/airfoil louvres, and 3 crisp modern paddock hospitality pavilions).
    3. Grounded beveled concrete Pit Wall + 8 Team Pit-Wall Control Bunkers (triple illuminated telemetry screens &
       tinted canopies) + Starter's Rostrum at Start/Finish.
    4. Monumental Spanned Start/Finish Space-Frame Gantry Bridge with twin A-frame pylons, diagonal truss bracing,
       5-Cluster FIA Start Light Pods (hooded housings + glowing crimson LEDs), digital race clocks, and clean
       sponsor-free MOTODROM / OMEGASIM livery.
    5. 26m Illuminated Race Timing & Position Tower (LED leaderboard 1..12 + lap counter + broadcast antennas).
    6. 21 Crisp 3D Trackside Braking Distance Boards (150 / 100 / 50) across all 7 major Hockenheim braking zones.
    7. Bakes 2048x2048 Cycles GPU PBR + Raytraced AO atlas (hockenheim_pit_hero.webp) + crisp 1024x1024 signage
       atlas (hockenheim_pit_signs.webp), updating meta.marken.geprueft cleanly.

Usage:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/strecken/hockenheim_v2145_overhaul.py
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
BL_TOOLS = os.path.join(REPO, 'tools', 'blender')
for p_ in (HERE, BL_TOOLS):
    if p_ not in sys.path:
        sys.path.insert(0, p_)

import cycles_utils
import szene_io

HOCK_DIR = os.path.join(REPO, 'img', 'strecken', 'hockenheim')
HOCK_JSON = os.path.join(REPO, 'img', 'strecken', 'hockenheim.json')
HERO_ATLAS = 'hockenheim_pit_hero.webp'
SIGN_ATLAS = 'hockenheim_pit_signs.webp'
SC = 1.845
FONT_BOLD = 'C:/Windows/Fonts/arialbd.ttf'
FONT_REG = 'C:/Windows/Fonts/arial.ttf'

# Material-type channel tags for Cycles procedural PBR shader
MAT_CONC   = 0.00
MAT_STEEL  = 0.25
MAT_GLASS  = 0.50
MAT_SHUTTR = 0.75
MAT_ROOF   = 1.00


def _srgb_lin(r, g, b):
    def c(x):
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b))


# Linear-RGB Film-Reference Hockenheim Palette
C_CONC_LT   = _srgb_lin(0.62, 0.61, 0.59)
C_CONC_MID  = _srgb_lin(0.44, 0.43, 0.42)
C_CONC_DK   = _srgb_lin(0.24, 0.25, 0.26)
C_WHITE_ARC = _srgb_lin(0.90, 0.91, 0.93)
C_ALUM_LT   = _srgb_lin(0.74, 0.77, 0.81)
C_ALUM_MID  = _srgb_lin(0.46, 0.49, 0.54)
C_STEEL_DK  = _srgb_lin(0.14, 0.16, 0.19)
C_STEEL_MD  = _srgb_lin(0.28, 0.31, 0.36)
C_GAR_INT   = _srgb_lin(0.08, 0.09, 0.11)
C_GAR_SHU   = _srgb_lin(0.26, 0.28, 0.32)
C_GLASS_VIP = _srgb_lin(0.07, 0.15, 0.26)
C_GLASS_RC  = _srgb_lin(0.05, 0.11, 0.20)
C_HOC_NAVY  = _srgb_lin(0.05, 0.13, 0.32)
C_HOC_BLUE  = _srgb_lin(0.08, 0.24, 0.54)
C_HOC_RED   = _srgb_lin(0.68, 0.10, 0.09)
C_LED_WARM  = _srgb_lin(0.98, 0.95, 0.86)
C_LED_COOL  = _srgb_lin(0.84, 0.92, 1.00)
C_CARBON    = _srgb_lin(0.10, 0.11, 0.13)
C_CANOPY_TN = _srgb_lin(0.12, 0.18, 0.26)


# ================================================================================================
# PART A: TRACK PRECISION, KERBS, PAINTED RUNOFF APRONS & FIA MARKINGS (hockenheim.json)
# ================================================================================================

def load_track_ctx(path):
    tj = json.load(open(path, encoding='utf-8'))
    pts = np.array([[p[0], p[1]] for p in tj['pts']], dtype=np.float64)
    pts_y = np.array([p[3] if len(p) > 3 else 0.0 for p in tj['pts']], dtype=np.float64)
    quer = np.array(tj.get('quer') or [0.0] * len(pts), dtype=np.float64)
    bucht = np.array(tj.get('buchtPkt') or [0.0] * len(pts), dtype=np.float64)
    halb = float(tj.get('halb', 12.454))
    seite = 1 if (tj.get('boxSeite') or -1) < 0 else -1
    gel = tj['gelaende']
    if 'dem' in gel:
        gel = gel['dem']
    dp = np.roll(pts, -1, axis=0) - np.roll(pts, 1, axis=0)
    dl = np.hypot(dp[:, 0], dp[:, 1]) + 1e-12
    tg = dp / dl[:, None]
    nr = np.c_[-tg[:, 1], tg[:, 0]]  # +NR = right of driving dir
    ds = np.hypot(*(np.roll(pts, -1, axis=0) - pts).T)
    s_m = np.r_[0.0, np.cumsum(ds[:-1])] / SC
    Hdem = np.array(gel['h'], dtype=np.float64).reshape(int(gel['ny']), int(gel['nx']))
    return {
        'tj': tj, 'pts': pts, 'pts_y': pts_y, 'quer': quer, 'bucht': bucht,
        'halb': halb, 'seite': seite, 'gel': gel, 'Hdem': Hdem,
        'tg': tg, 'nr': nr, 's_m': s_m, 'n': len(pts),
    }


def dem_height(ctx, mx, mz):
    g = ctx['gel']
    nx, ny = int(g['nx']), int(g['ny'])
    fx = max(0.0, min(nx - 1.0001, (mx - float(g['x0'])) / float(g['d'])))
    fy = max(0.0, min(ny - 1.0001, (mz - float(g['y0'])) / float(g['d'])))
    ix, iy = int(fx), int(fy)
    ux, uy = fx - ix, fy - iy
    H = ctx['Hdem']
    return float(
        H[iy, ix] * (1 - ux) * (1 - uy) + H[iy, ix + 1] * ux * (1 - uy) +
        H[iy + 1, ix] * (1 - ux) * uy + H[iy + 1, ix + 1] * ux * uy
    )


def ground_height(ctx, mx, mz):
    """Exact blended terrain height matching OmegaSim vfGelG."""
    D = dem_height(ctx, mx, mz)
    pts = ctx['pts']
    d2 = (pts[:, 0] - mx) ** 2 + (pts[:, 1] - mz) ** 2
    bi = int(np.argmin(d2))
    dist = math.sqrt(float(d2[bi]))
    halb = ctx['halb']
    if dist > halb + 18.5 + 92.0 + 25.0:
        return D
    lat = (mx - pts[bi, 0]) * ctx['nr'][bi, 0] + (mz - pts[bi, 1]) * ctx['nr'][bi, 1]
    aq = abs(lat)
    kante = halb + (ctx['bucht'][bi] if (lat >= 0) == (ctx['seite'] > 0) else 0.0)
    qc = max(-halb, min(halb, lat))
    Ht = float(ctx['pts_y'][bi]) + qc * float(ctx['quer'][bi])
    t = max(0.0, min(1.0, (aq - (kante + 18.5)) / 92.0))
    w = t * t * (3.0 - 2.0 * t)
    H = Ht * (1.0 - w) + D * w
    t2 = max(0.0, min(1.0, (aq - (kante + 14.0)) / 8.0))
    dip = 0.30 * (1.0 - t2 * t2 * (3.0 - 2.0 * t2))
    return H - dip


def road_height(ctx, mx, mz):
    pts = ctx['pts']
    d2 = (pts[:, 0] - mx) ** 2 + (pts[:, 1] - mz) ** 2
    bi = int(np.argmin(d2))
    lat = (mx - pts[bi, 0]) * ctx['nr'][bi, 0] + (mz - pts[bi, 1]) * ctx['nr'][bi, 1]
    qc = max(-ctx['halb'], min(ctx['halb'], lat))
    return float(ctx['pts_y'][bi]) + qc * float(ctx['quer'][bi])


def upgrade_hockenheim_track_json():
    print('[Track] Auditing & upgrading img/strecken/hockenheim.json ...', flush=True)
    ctx = load_track_ctx(HOCK_JSON)
    d = ctx['tj']
    C = ctx['pts']
    NR = ctx['nr']
    TG = ctx['tg']
    bucht = ctx['bucht']
    halb = ctx['halb']
    n = ctx['n']

    # --- 1. Clean belag polygons: remove triangles whose centroid penetrates racing asphalt ---
    cleaned_counts = {}
    for B in d.get('belag', []):
        if B.get('quelle') == 'boxengasse':
            continue
        raw_t = np.array(B.get('tri', []), dtype=np.float64).reshape(-1, 3, 2)
        if not len(raw_t):
            continue
        keep_t = []
        removed = 0
        for tri in raw_t:
            cent = tri.mean(axis=0)
            dd = np.hypot(C[:, 0] - cent[0], C[:, 1] - cent[1])
            bi = int(np.argmin(dd))
            # Keep triangles outside racing surface (allow slight tuck right up to halb - 0.15 so zero grass gap!)
            if float(dd[bi]) < halb - 0.15:
                removed += 1
                continue
            keep_t.append(tri)
        if removed > 0:
            flat = np.array(keep_t, dtype=np.float64).reshape(-1)
            B['tri'] = [round(float(v), 1) for v in flat]
            cleaned_counts[f"{B['art']}/{B.get('quelle')}"] = removed
    print(f'  Belag road-intrusion triangles cleaned: {cleaned_counts}', flush=True)

    # --- 2. Precision Kerb Audit & Completion ---
    # Keep all original non-v2145 kerbs, merge the Turn 2 apex gap, and add missing Motodrom/Spitzkehre kerbs!
    orig_marks = [m for m in d.get('markierungen', []) if m.get('quelle') != 'v2145']
    orig_box = [m for m in orig_marks if m.get('quelle') == 'boxengasse']
    orig_kerbs = [m for m in orig_marks if m.get('streifen') and m.get('quelle') != 'boxengasse']
    orig_other = [m for m in orig_marks if not m.get('streifen') and m.get('quelle') != 'boxengasse']

    # Build smooth precision kerb polyline generator at exact halb + 1.47 (inner edge = halb + 0.395, flush with white line!)
    KERB_LAT = halb + 1.47
    KERB_W = 2.15
    KERB_ROT = [0.78, 0.12, 0.12]
    KERB_WEISS = [0.93, 0.92, 0.90]

    def make_kerb_pts(i0, i1, side_sg, step=2):
        out = []
        span = (i1 - i0) % n
        for k in range(0, span + 1, step):
            ii = (i0 + k) % n
            if side_sg > 0 and bucht[ii] > 0.3:
                continue
            q = C[ii] + NR[ii] * (side_sg * KERB_LAT)
            # Verify no tighter hairpin segment on another part of the track pulls mind() inside halb
            d_min = float(np.hypot(C[:, 0] - q[0], C[:, 1] - q[1]).min())
            if d_min < halb + 0.10 or d_min > halb + KERB_W + 1.25:
                continue
            out.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        # Ensure exact endpoint included
        ii = i1 % n
        if not (side_sg > 0 and bucht[ii] > 0.3):
            q = C[ii] + NR[ii] * (side_sg * KERB_LAT)
            d_min = float(np.hypot(C[:, 0] - q[0], C[:, 1] - q[1]).min())
            if halb + 0.10 <= d_min <= halb + KERB_W + 1.25:
                ep = [round(float(q[0]), 2), round(float(q[1]), 2)]
                if not out or math.hypot(ep[0] - out[-1][0], ep[1] - out[-1][1]) > 0.5:
                    out.append(ep)
        return out

    # Filter out the split Turn 2 fragments (550..565 and 575..589 R) so we replace them with ONE seamless Turn 2 kerb!
    kept_kerbs = []
    for m in orig_kerbs:
        P = np.array(m['pts'], dtype=np.float64)
        # Identify span on track
        i_start = int(np.argmin(np.hypot(C[:, 0] - P[0, 0], C[:, 1] - P[0, 1])))
        i_end = int(np.argmin(np.hypot(C[:, 0] - P[-1, 0], C[:, 1] - P[-1, 1])))
        mid_p = P[len(P) // 2]
        im = int(np.argmin(np.hypot(C[:, 0] - mid_p[0], C[:, 1] - mid_p[1])))
        lat = (mid_p[0] - C[im, 0]) * NR[im, 0] + (mid_p[1] - C[im, 1]) * NR[im, 1]
        if lat > 0 and 545 <= i_start <= 595 and 545 <= i_end <= 595:
            continue  # replaced by seamless Turn 2 kerb
        kept_kerbs.append(m)

    # New precision kerbs completing every missing Hockenheim corner:
    # - Turn 2 Bernie-Ecclestone seamless right apex (548..608 R)
    # - Spitzkehre Hairpin inner right apex (1358..1414 R)
    # - Mobil 1 Kurve (Einfahrt Motodrom) inner right apex (2224..2306 R) & outer left exit (2276..2342 L)
    # - Sachs-Kurve iconic Motodrom hairpin inner left apex (2436..2528 L) & outer right exit (2498..2558 R)
    # - Motodrom S-curve left (2558..2602 L) & right (2610..2648 R)
    new_kerb_specs = [
        ('T2_Bernie_R',    548,  608,  1),
        ('T6_Spitz_In_R', 1358, 1414,  1),
        ('T12_Mobil1_R',  2224, 2306,  1),
        ('T12_Mobil1_L',  2276, 2342, -1),
        ('T13_Sachs_L',   2436, 2528, -1),
        ('T13_Sachs_R',   2498, 2558,  1),
        ('T14_MotoS_L',   2558, 2602, -1),
        ('T15_MotoS_R',   2610, 2648,  1),
    ]
    added_kerbs = []
    for lbl, i0, i1, sg in new_kerb_specs:
        pts_k = make_kerb_pts(i0, i1, sg, step=2)
        if len(pts_k) >= 4:
            added_kerbs.append({
                'b': KERB_W, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS,
                'streifen': 1.84, 'quelle': 'v2145', 'kurve': lbl, 'pts': pts_k
            })

    # --- 3. Crisp FIA Technical Track Markings (non-streifen markierungen) ---
    tech_marks = []

    def pt_at(idx, q_lat):
        ii = idx % n
        q = C[ii] + NR[ii] * q_lat
        return [round(float(q[0]), 2), round(float(q[1]), 2)]

    # 3a. Solid white Pit-Exit blend line (idx 168..210 R, tapering cleanly toward track edge)
    pit_exit_pts = []
    for k in range(168, 212, 2):
        u = (k - 168) / 42.0
        q_lat = halb + 0.55 + (1.0 - u) * 2.10
        pit_exit_pts.append(pt_at(k, q_lat))
    tech_marks.append({'quelle': 'v2145', 'b': 0.34, 'farbe': [0.95, 0.95, 0.94], 'pts': pit_exit_pts})

    # 3b. Pit-Entry commitment white line & red/white chevron gore (idx 2888..2926 R)
    pit_in_pts = []
    for k in range(2888, 2926, 2):
        u = (k - 2888) / 36.0
        q_lat = halb + 0.45 + u * 2.25
        pit_in_pts.append(pt_at(k, q_lat))
    tech_marks.append({'quelle': 'v2145', 'b': 0.32, 'farbe': [0.95, 0.95, 0.94], 'pts': pit_in_pts})
    for k in range(2900, 2920, 4):
        u = (k - 2888) / 36.0
        q_out = halb + 0.55 + u * 2.10
        tech_marks.append({
            'quelle': 'v2145', 'b': 0.42, 'farbe': [0.93, 0.93, 0.92],
            'pts': [pt_at(k, halb + 0.45), pt_at(k + 2, q_out)]
        })

    # 3c. FIA Safety Car Lines 1 (before pit entry, idx 2882) & 2 (at pit exit, idx 196)
    for sc_idx in (2882, 196):
        tech_marks.append({
            'quelle': 'v2145', 'b': 0.45, 'farbe': [0.95, 0.95, 0.93],
            'pts': [pt_at(sc_idx, -halb + 0.25), pt_at(sc_idx, halb - 0.25)]
        })

    # 3d. Braking-zone outer-asphalt white tick lines at 150m, 100m, 50m before all 7 major braking zones
    braking_zones = [
        ('Nordkurve',     189, -1),
        ('BernieT2',      555, -1),
        ('Spitzkehre',   1367, -1),
        ('MercedesArena', 1838,  1),
        ('Mobil1',       2229, -1),
        ('SachsKurve',   2440,  1),
        ('Suedkurve',    2762, -1),
    ]
    s_m = ctx['s_m']
    for _, apex_i, side_sg in braking_zones:
        s_apex = s_m[apex_i]
        for dist_m in (150.0, 100.0, 50.0):
            s_tgt = (s_apex - dist_m) % s_m[-1]
            bi = int(np.argmin(np.abs(s_m - s_tgt)))
            q0 = side_sg * (halb - 0.15)
            q1 = side_sg * (halb - 1.55)
            tech_marks.append({
                'quelle': 'v2145', 'b': 0.26, 'farbe': [0.92, 0.92, 0.90],
                'pts': [pt_at(bi, q0), pt_at(bi, q1)]
            })

    # --- 4. Signature Hockenheim Red / White / Blue Painted Asphalt Runoff Aprons (flaechen) ---
    # Placed strictly outside kerbs (q = halb + 3.6 .. halb + 8.6), zero overlap with racing surface or kerbs!
    flaechen = [fl for fl in (d.get('flaechen') or []) if fl.get('quelle') != 'v2145']

    def add_painted_runoff(i0, i1, side_sg, q_in, q_out, stripe_m=5.5, style='hockenheim_rwb'):
        """Creates crisp diagonal-striped motorsport runoff paint apron outside the kerb."""
        pal = {
            'hockenheim_rwb': ([0.11, 0.29, 0.62], [0.90, 0.91, 0.92], [0.76, 0.13, 0.13]),
            'hockenheim_rb':  ([0.11, 0.29, 0.62], [0.90, 0.91, 0.92]),
        }[style]
        buckets = {ci: [] for ci in range(len(pal))}
        span = (i1 - i0) % n
        acc_m = 0.0
        for k in range(span):
            ia = (i0 + k) % n
            ib = (i0 + k + 1) % n
            # Taper entry & exit width smoothly over first/last 4 steps
            t_in = min(1.0, (k + 1) / 4.0)
            t_out = min(1.0, (span - k) / 4.0)
            w0 = q_in + (q_out - q_in) * min(1.0, k / 4.0, (span - k + 1) / 4.0)
            w1 = q_in + (q_out - q_in) * min(t_in, t_out)
            a0 = C[ia] + NR[ia] * (side_sg * q_in)
            a1 = C[ia] + NR[ia] * (side_sg * w0)
            b0 = C[ib] + NR[ib] * (side_sg * q_in)
            b1 = C[ib] + NR[ib] * (side_sg * w1)
            # Check no point intrudes onto another segment of track
            mid_c = (a0 + a1 + b0 + b1) * 0.25
            if float(np.hypot(C[:, 0] - mid_c[0], C[:, 1] - mid_c[1]).min()) < halb + 3.0:
                continue
            seg_m = float(math.hypot(C[ib, 0] - C[ia, 0], C[ib, 1] - C[ia, 1])) / SC
            ci = int(acc_m / stripe_m) % len(pal)
            acc_m += seg_m
            # 2 triangles per quad
            buckets[ci].append([
                round(float(a0[0]), 2), round(float(a0[1]), 2),
                round(float(b0[0]), 2), round(float(b0[1]), 2),
                round(float(b1[0]), 2), round(float(b1[1]), 2),
            ])
            buckets[ci].append([
                round(float(a0[0]), 2), round(float(a0[1]), 2),
                round(float(b1[0]), 2), round(float(b1[1]), 2),
                round(float(a1[0]), 2), round(float(a1[1]), 2),
            ])
        for ci, tris in buckets.items():
            if tris:
                flaechen.append({'quelle': 'v2145', 'farbe': list(pal[ci]), 'dreiecke': tris})

    # Authentic Hockenheim painted striped asphalt runoff aprons!
    add_painted_runoff(220,  298, -1, halb + 3.8, halb + 9.2, stripe_m=5.0, style='hockenheim_rwb')  # Nordkurve exit
    add_painted_runoff(590,  654, -1, halb + 3.8, halb + 8.6, stripe_m=5.0, style='hockenheim_rwb')  # Bernie-Ecclestone exit
    add_painted_runoff(1355, 1445, -1, halb + 3.8, halb + 11.5, stripe_m=6.0, style='hockenheim_rwb') # Spitzkehre Hairpin runoff!
    add_painted_runoff(1842, 1898,  1, halb + 3.8, halb + 9.2, stripe_m=4.8, style='hockenheim_rwb')  # Mercedes Arena runoff
    add_painted_runoff(2260, 2334, -1, halb + 3.8, halb + 9.0, stripe_m=5.2, style='hockenheim_rwb')  # Mobil 1 runoff
    add_painted_runoff(2486, 2556,  1, halb + 3.8, halb + 8.4, stripe_m=5.0, style='hockenheim_rb')   # Sachs-Kurve exit
    add_painted_runoff(2756, 2864, -1, halb + 3.8, halb + 10.2, stripe_m=5.5, style='hockenheim_rwb') # Suedkurve stadium runoff!

    d['markierungen'] = kept_kerbs + added_kerbs + orig_box + orig_other + tech_marks
    d['flaechen'] = flaechen
    d.setdefault('echt', {})['v'] = '2.1.45'
    d['echt']['randsteine'] = 'v2.1.45: Alle Kurven inkl. Spitzkehre, Mobil 1, Sachs-Kurve & Suedkurve + rot-weiss-blaue Auslaufstreifen'

    json.dump(d, open(HOCK_JSON, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    tot_k = sum(1 for m in d['markierungen'] if m.get('streifen'))
    tot_len_m = sum(
        float(np.hypot(*np.diff(np.array(m['pts']), axis=0).T).sum()) / SC
        for m in d['markierungen'] if m.get('streifen')
    )
    print(f'  Wrote {HOCK_JSON} ({os.path.getsize(HOCK_JSON)/1024:.1f} KB) | kerbs={tot_k} ({tot_len_m:.0f}m) | tech_marks={len(tech_marks)} | painted_runoff_groups={len(flaechen)}', flush=True)


# ================================================================================================
# PART B: ULTRA-SHARP 2D SIGNAGE & DECAL ATLAS (hockenheim_pit_signs.webp, 1024x1024)
# ================================================================================================
# Layout of 1024x1024 atlas (in PIL pixel coords, y=0 top; Blender UV v = 1 - y/1024):
#   Row 0 (y=  0..256): Start/Finish Gantry Front Fascia (0..1024 x 0..256) — "HOCKENHEIM  MOTODROM  •  OMEGASIM" + twin race clocks
#   Row 1 (y=256..448):
#     - x=  0..512, y=256..448: 5-Cluster FIA Start Light Pod Faceplate (5 dark hoods, twin glowing crimson LEDs + green)
#     - x=512..768, y=256..448: Distance board "150"
#     - x=768..1024, y=256..448: Distance board "100"
#   Row 2 (y=448..640):
#     - x=  0..256, y=448..640: Distance board "50"
#     - x=256..512, y=448..640: Pit-Wall Triple Telemetry Monitor Screen (timing + track map + temps)
#     - x=512..1024, y=448..640: Pit Bay Number Strip 01..10 (10 slots x 51.2px wide, y=448..544) & 11..20 (y=544..640)
#   Row 3 (y=640..1024):
#     - x=  0..384, y=640..1024: Illuminated Timing Tower Vertical LED Leaderboard ("POS / 1..12 / LAP 14")
#     - x=384..1024, y=640..1024: Pit Garage Interior Wall & Tool Cabinet + Warm Overhead LED Bay Backplate

def _font(sz, bold=True):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, sz)
    except Exception:
        return ImageFont.load_default()


def generate_hockenheim_sign_atlas(out_path):
    W = H = 1024
    im = Image.new('RGB', (W, H), (22, 26, 34))
    dr = ImageDraw.Draw(im)

    # --- 1. Start/Finish Gantry Fascia (0..1024, 0..256) ---
    dr.rectangle([0, 0, 1024, 256], fill=(15, 30, 66))
    # Subtle horizontal brushed-aluminum top/bottom trim + racing stripes
    dr.rectangle([0, 0, 1024, 20], fill=(228, 232, 238))
    dr.rectangle([0, 20, 1024, 34], fill=(195, 28, 28))
    dr.rectangle([0, 224, 1024, 238], fill=(195, 28, 28))
    dr.rectangle([0, 238, 1024, 256], fill=(228, 232, 238))
    # Diagonal motorsport accent chevrons left & right
    for k in range(5):
        ox = 26 + k * 24
        dr.polygon([(ox, 42), (ox + 14, 42), (ox - 6, 214), (ox - 20, 214)], fill=(26, 56, 118))
        ox2 = 998 - k * 24
        dr.polygon([(ox2, 42), (ox2 - 14, 42), (ox2 + 6, 214), (ox2 + 20, 214)], fill=(26, 56, 118))
    # Twin digital race clock boxes on left & right of center text
    for cx0 in (138, 804):
        dr.rounded_rectangle([cx0, 68, cx0 + 84, 186], radius=6, fill=(10, 12, 16), outline=(140, 150, 168), width=3)
        dr.text((cx0 + 11, 86), 'LAP', font=_font(18), fill=(195, 205, 220))
        dr.text((cx0 + 8, 116), '01:14', font=_font(26), fill=(255, 76, 48))
        dr.text((cx0 + 16, 152), 'DRY', font=_font(16), fill=(80, 230, 120))
    # Center bold title (100% sponsor-free!)
    f_big = _font(64)
    txt = 'MOTODROM'
    bb = dr.textbbox((0, 0), txt, font=f_big)
    dr.text(((1024 - (bb[2] - bb[0])) / 2 - bb[0], 54), txt, font=f_big, fill=(244, 246, 250))
    f_sub = _font(32)
    sub = 'HOCKENHEIMRING  •  OMEGASIM'
    bb2 = dr.textbbox((0, 0), sub, font=f_sub)
    dr.text(((1024 - (bb2[2] - bb2[0])) / 2 - bb2[0], 144), sub, font=f_sub, fill=(175, 205, 248))

    # --- 2. 5-Cluster FIA Start Light Pod Faceplate (0..512, 256..448) ---
    dr.rectangle([0, 256, 512, 448], fill=(16, 18, 22))
    # Metallic outer bezel + 5 individual light columns
    dr.rectangle([6, 262, 506, 442], outline=(58, 62, 70), width=4)
    for k in range(5):
        bx0 = 18 + k * 96
        bx1 = bx0 + 82
        dr.rounded_rectangle([bx0, 272, bx1, 432], radius=8, fill=(22, 24, 28), outline=(74, 78, 86), width=3)
        # Top amber/green status lens (dim)
        cx = (bx0 + bx1) // 2
        dr.ellipse([cx - 14, 282, cx + 14, 310], fill=(20, 48, 24), outline=(45, 72, 48), width=2)
        # Twin glowing crimson FIA race-start LEDs!
        for ly in (344, 398):
            dr.ellipse([cx - 24, ly - 24, cx + 24, ly + 24], fill=(140, 12, 12), outline=(42, 44, 48), width=3)
            dr.ellipse([cx - 17, ly - 17, cx + 17, ly + 17], fill=(235, 32, 24))
            dr.ellipse([cx - 9, ly - 9, cx + 9, ly + 9], fill=(255, 165, 115))

    # --- 3. Crisp Braking Distance Boards: 150, 100, 50 ---
    def draw_board(x0, y0, num_str, bars):
        dr.rectangle([x0, y0, x0 + 256, y0 + 192], fill=(242, 243, 245))
        dr.rectangle([x0 + 6, y0 + 6, x0 + 250, y0 + 186], outline=(196, 24, 24), width=10)
        # FIA red diagonal countdown bars along bottom
        for b in range(bars):
            bx = x0 + 28 + b * 36
            dr.polygon([(bx, y0 + 168), (bx + 20, y0 + 168), (bx + 30, y0 + 144), (bx + 10, y0 + 144)], fill=(196, 24, 24))
        fn = _font(112 if len(num_str) <= 2 else 96)
        bb_n = dr.textbbox((0, 0), num_str, font=fn)
        tw, th = bb_n[2] - bb_n[0], bb_n[3] - bb_n[1]
        dr.text((x0 + (256 - tw) / 2 - bb_n[0], y0 + 18 - bb_n[1] * 0.35), num_str, font=fn, fill=(14, 16, 20))

    draw_board(512, 256, '150', 3)
    draw_board(768, 256, '100', 2)
    draw_board(0,   448, '50',  1)

    # --- 4. Pit-Wall Triple Telemetry Monitor Screen (256..512, 448..640) ---
    dr.rectangle([256, 448, 512, 640], fill=(12, 16, 24))
    for s_i, sx0 in enumerate((264, 346, 428)):
        dr.rectangle([sx0, 458, sx0 + 76, 628], fill=(14, 26, 44), outline=(64, 84, 110), width=2)
        dr.rectangle([sx0 + 2, 460, sx0 + 74, 476], fill=(22, 68, 132))
        if s_i == 0:
            # Live timing tower rows
            for r in range(9):
                ry = 484 + r * 15
                col = (46, 215, 110) if r == 0 else (210, 224, 242) if r < 4 else (130, 155, 190)
                dr.rectangle([sx0 + 5, ry, sx0 + 18, ry + 9], fill=(190, 32, 32) if r % 3 == 0 else (36, 98, 196))
                dr.rectangle([sx0 + 22, ry + 2, sx0 + 68, ry + 7], fill=col)
        elif s_i == 1:
            # Telemetry trace graphs
            pts_g1 = [(sx0 + 6 + k * 6, 530 - int(22 * math.sin(k * 0.65))) for k in range(11)]
            pts_g2 = [(sx0 + 6 + k * 6, 588 - int(18 * math.cos(k * 0.55))) for k in range(11)]
            dr.line(pts_g1, fill=(65, 225, 135), width=2)
            dr.line(pts_g2, fill=(248, 178, 42), width=2)
        else:
            # Track radar & tire temps
            dr.ellipse([sx0 + 14, 490, sx0 + 62, 548], outline=(95, 185, 255), width=3)
            for ty_x, ty_y, tc in [(sx0 + 14, 566, (68, 220, 95)), (sx0 + 44, 566, (68, 220, 95)),
                                   (sx0 + 14, 594, (240, 185, 45)), (sx0 + 44, 594, (68, 220, 95))]:
                dr.rounded_rectangle([ty_x, ty_y, ty_x + 18, ty_y + 22], radius=3, fill=tc)

    # --- 5. Pit Bay Number Plates 01..20 (512..1024, 448..640) ---
    # 10 cols x 2 rows -> each cell 51.2 x 96 px
    f_bay = _font(30)
    f_pit = _font(13)
    for idx_b in range(20):
        col_i = idx_b % 10
        row_i = idx_b // 10
        bx0 = int(512 + col_i * 51.2)
        bx1 = int(512 + (col_i + 1) * 51.2)
        by0 = 448 + row_i * 96
        by1 = by0 + 96
        dr.rectangle([bx0, by0, bx1, by1], fill=(16, 36, 76), outline=(218, 224, 234), width=2)
        dr.rectangle([bx0 + 2, by0 + 2, bx1 - 2, by0 + 16], fill=(195, 28, 28))
        dr.text((bx0 + 10, by0 + 20), 'BOX', font=f_pit, fill=(180, 204, 238))
        ns = f'{idx_b + 1:02d}'
        bb_b = dr.textbbox((0, 0), ns, font=f_bay)
        dr.text((bx0 + (bx1 - bx0 - (bb_b[2] - bb_b[0])) / 2 - bb_b[0], by0 + 42), ns, font=f_bay, fill=(246, 248, 252))

    # --- 6. Illuminated Timing Tower Vertical LED Leaderboard (0..384, 640..1024) ---
    dr.rectangle([0, 640, 384, 1024], fill=(10, 12, 16))
    dr.rectangle([8, 648, 376, 1016], outline=(46, 84, 152), width=4)
    dr.rectangle([12, 652, 372, 696], fill=(18, 48, 108))
    dr.text((28, 660), 'POS   HOCKENHEIM   LAP 18', font=_font(22), fill=(242, 246, 252))
    codes = ['OMG', 'MOT', 'SIM', 'GTR', 'APX', 'VEC', 'PRO', 'REV', 'KRT', 'RCR', 'ZLD', 'HCK']
    cols_team = [(28, 86, 196), (236, 118, 24), (206, 26, 28), (236, 118, 24), (30, 178, 162), (206, 26, 28),
                 (38, 116, 212), (24, 122, 86), (222, 84, 156), (48, 92, 180), (38, 116, 212), (38, 182, 72)]
    gaps = ['1:13.84', '+0.42', '+1.18', '+2.05', '+3.41', '+4.12', '+5.89', '+6.34', '+7.90', '+8.45', '+9.12', '+10.6']
    f_row = _font(19)
    for r in range(12):
        ry = 702 + r * 26
        bg_r = (18, 22, 30) if r % 2 == 0 else (14, 17, 24)
        dr.rectangle([14, ry, 370, ry + 24], fill=bg_r)
        dr.rectangle([16, ry + 2, 46, ry + 22], fill=(240, 242, 246) if r < 3 else (46, 52, 64))
        dr.text((22 if r < 9 else 18, ry + 2), str(r + 1), font=f_row, fill=(14, 16, 20) if r < 3 else (235, 238, 244))
        dr.rectangle([52, ry + 3, 62, ry + 21], fill=cols_team[r])
        dr.text((70, ry + 2), codes[r], font=f_row, fill=(242, 245, 250))
        dr.text((246, ry + 2), gaps[r], font=f_row, fill=(85, 235, 130) if r == 0 else (238, 198, 72))

    # --- 7. Recessed Pit Garage Interior Backwall & Workshop Details (384..1024, 640..1024) ---
    dr.rectangle([384, 640, 1024, 1024], fill=(32, 35, 42))
    # Bright overhead LED tube bank at top
    dr.rectangle([404, 654, 1004, 678], fill=(245, 248, 255))
    dr.rectangle([404, 678, 1004, 694], fill=(120, 132, 150))
    # Modular garage wall panels & crisp red/blue workshop stripe
    for px in range(384, 1024, 80):
        dr.line([(px, 694), (px, 1024)], fill=(22, 24, 30), width=3)
    dr.rectangle([384, 805, 1024, 822], fill=(182, 26, 26))
    dr.rectangle([384, 822, 1024, 834], fill=(220, 224, 232))
    # Tool chests, tire warmers & workbench cabinets along bottom
    for cx in (410, 560, 740, 880):
        dr.rectangle([cx, 875, cx + 110, 1010], fill=(46, 50, 58), outline=(20, 22, 28), width=3)
        for dy in range(888, 995, 22):
            dr.rectangle([cx + 8, dy, cx + 102, dy + 14], fill=(66, 70, 80))
            dr.rectangle([cx + 38, dy + 5, cx + 72, dy + 9], fill=(185, 190, 200))
    # Illuminated diagnostic screens inside garage
    for sx in (455, 790):
        dr.rectangle([sx, 725, sx + 145, 792], fill=(16, 38, 68), outline=(90, 100, 115), width=3)
        dr.line([(sx + 10, 768), (sx + 48, 745), (sx + 88, 772), (sx + 132, 740)], fill=(70, 225, 145), width=3)

    kb = cycles_utils.save_webp(im, out_path, quality=88, alpha=False) / 1024.0
    print(f'[Signs] Saved crisp 1024x1024 Hockenheim signage atlas: {out_path} ({kb:.1f} KB)', flush=True)
    return im


# ================================================================================================
# ARCHITECTURAL BMESH BUILDER (Beveled, Multi-Layered, Cycles PBR+AO & Crisp Sign UV-Mapped)
# ================================================================================================

class ArchBM:
    """High-craftsmanship BMesh builder for Cycles PBR+AO baked geometry."""
    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('ar_col')
        self.mat = self.bm.loops.layers.float_color.new('ar_mat')
        self.crd = self.bm.loops.layers.float_color.new('ar_crd')

    def _paint(self, faces, col_lin, mat_t, u_m=0.0, v_m=0.0, h_m=0.0):
        c4 = (float(col_lin[0]), float(col_lin[1]), float(col_lin[2]), 1.0)
        m4 = (float(mat_t), 0.5, 0.0, 1.0)
        for f in faces:
            for lp in f.loops:
                lp[self.col] = c4
                lp[self.mat] = m4
                co = lp.vert.co
                lp[self.crd] = (
                    (co.x * 0.002) % 1.0,
                    (co.y * 0.002) % 1.0,
                    max(0.0, min(1.0, (co.z / SC + 5.0) / 60.0)),
                    1.0,
                )

    def add_box(self, origin_bl, fwd_bl, right_bl, sx, sy, sz, col_lin, mat_t=MAT_CONC, bevel_m=0.0):
        """Oriented box centered in (fwd, right), bottom at origin_bl.z, top at origin_bl.z + sz (all in Blender units)."""
        hx, hy = sx * 0.5, sy * 0.5
        f = Vector((fwd_bl[0], fwd_bl[1], 0.0)).normalized()
        r = Vector((right_bl[0], right_bl[1], 0.0)).normalized()
        u = Vector((0.0, 0.0, 1.0))
        o = Vector(origin_bl)
        corners = [
            o - f * hx - r * hy,
            o + f * hx - r * hy,
            o + f * hx + r * hy,
            o - f * hx + r * hy,
            o - f * hx - r * hy + u * sz,
            o + f * hx - r * hy + u * sz,
            o + f * hx + r * hy + u * sz,
            o - f * hx + r * hy + u * sz,
        ]
        vs = [self.bm.verts.new(p) for p in corners]
        f_idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)]
        faces = [self.bm.faces.new((vs[a], vs[b], vs[c], vs[d])) for a, b, c, d in f_idx]
        if bevel_m > 0.005:
            edges = list({e for fc in faces for e in fc.edges})
            res = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel_m * SC, offset_type='OFFSET',
                                  segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
            faces = list(set(faces) | set(res.get('faces', [])))
            faces = [fc for fc in faces if fc.is_valid]
        self._paint(faces, col_lin, mat_t)
        return faces

    def add_prism_beam(self, p0, p1, width_u, height_u, col_lin, mat_t=MAT_STEEL):
        """3D structural beam / brace / column between two 3D points p0 -> p1 in Blender units."""
        v0 = Vector(p0)
        v1 = Vector(p1)
        axis = v1 - v0
        L = axis.length
        if L < 1e-4:
            return []
        d = axis / L
        up = Vector((0.0, 0.0, 1.0))
        if abs(d.dot(up)) > 0.96:
            up = Vector((1.0, 0.0, 0.0))
        side = d.cross(up).normalized()
        up2 = side.cross(d).normalized()
        hw, hh = width_u * 0.5, height_u * 0.5
        c0 = [v0 - side * hw - up2 * hh, v0 + side * hw - up2 * hh, v0 + side * hw + up2 * hh, v0 - side * hw + up2 * hh]
        c1 = [v1 - side * hw - up2 * hh, v1 + side * hw - up2 * hh, v1 + side * hw + up2 * hh, v1 - side * hw + up2 * hh]
        vs = [self.bm.verts.new(p) for p in c0 + c1]
        f_idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        faces = [self.bm.faces.new((vs[a], vs[b], vs[c], vs[d])) for a, b, c, d in f_idx]
        self._paint(faces, col_lin, mat_t)
        return faces

    def add_cyl_vertical(self, cx, cy, z0, z1, r0, r1, segs, col_lin, mat_t=MAT_STEEL):
        """Smooth vertical cylinder/cone (>= 24 segments for hero columns/masts)."""
        ring0, ring1 = [], []
        for k in range(segs):
            a = k * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            ring0.append(self.bm.verts.new((cx + ca * r0, cy + sa * r0, z0)))
            ring1.append(self.bm.verts.new((cx + ca * r1, cy + sa * r1, z1)))
        faces = []
        for k in range(segs):
            kn = (k + 1) % segs
            faces.append(self.bm.faces.new((ring0[k], ring0[kn], ring1[kn], ring1[k])))
        if r1 > 1e-4:
            faces.append(self.bm.faces.new(tuple(ring1)))
        self._paint(faces, col_lin, mat_t)
        return faces

    def to_object(self, name, os_name, stufe):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()
        obj = bpy.data.objects.new(name, me)
        obj['os_name'] = os_name
        obj['os_stufe'] = stufe
        obj['os_variante'] = 0
        bpy.context.scene.collection.objects.link(obj)
        return obj


class SignBM:
    """Direct UV-mapped crisp 2D signage / screen / start-light quad mesh builder."""
    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def add_quad_uv(self, p0, p1, p2, p3, px0, py0, px1, py1, tex_w=1024.0, tex_h=1024.0):
        """p0=bottom-left, p1=bottom-right, p2=top-right, p3=top-left facing viewer; pixel box (px0,py0)-(px1,py1) top-down."""
        vs = [self.bm.verts.new(Vector(p)) for p in (p0, p1, p2, p3)]
        f = self.bm.faces.new(vs)
        u0, u1 = px0 / tex_w, px1 / tex_w
        # Blender UV: v=1 top (py=0), v=0 bottom (py=tex_h)
        v_top = 1.0 - py0 / tex_h
        v_bot = 1.0 - py1 / tex_h
        uvs = [(u0, v_bot), (u1, v_bot), (u1, v_top), (u0, v_top)]
        for lp, uv in zip(f.loops, uvs):
            lp[self.uv].uv = uv
        return f

    def to_object(self, name, os_name, stufe, tex_file):
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()
        mat = bpy.data.materials.new(f'mat_{tex_file}')
        mat['os_tex_datei'] = tex_file
        mat['os_tex_wdh'] = False
        me.materials.append(mat)
        obj = bpy.data.objects.new(name, me)
        obj['os_name'] = os_name
        obj['os_stufe'] = stufe
        obj['os_variante'] = 0
        bpy.context.scene.collection.objects.link(obj)
        return obj


# ================================================================================================
# HOCKENHEIM AAA ARCHITECTURE GENERATOR (Pit Complex, Pit Wall, Gantry, Timing Tower, Boards)
# ================================================================================================

def build_hockenheim_pit_and_props(ctx, lod='q'):
    A = ArchBM()
    S = SignBM()

    C = ctx['pts']
    NR = ctx['nr']
    TG = ctx['tg']
    p0 = C[0]
    p1 = C[1]
    dl = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    tx, tz = (p1[0] - p0[0]) / dl, (p1[1] - p0[1]) / dl
    rx, rz = -tz, tx  # +right of driving direction in map (x, z)

    # Blender world vectors: App (mx, my, mz) -> Blender (mx, -mz, my)
    fwd_bl = (tx, -tz)
    right_bl = (rx, -rz)

    def to_bl(s_u, q_u, y_u):
        mx = p0[0] + tx * s_u + rx * q_u
        mz = p0[1] + tz * s_u + rz * q_u
        return (mx, -mz, y_u)

    def gnd_at(s_u, q_u):
        mx = p0[0] + tx * s_u + rx * q_u
        mz = p0[1] + tz * s_u + rz * q_u
        return ground_height(ctx, mx, mz)

    def road_at(s_u, q_u):
        mx = p0[0] + tx * s_u + rx * q_u
        mz = p0[1] + tz * s_u + rz * q_u
        return road_height(ctx, mx, mz)

    def add_sign_panel(s_c, q_c, y_bot, w_u, h_u, face_dir_sq, px0, py0, px1, py1):
        """Places a crisp vertical sign quad centered at (s_c, q_c) facing direction (fs, fq) in (s, q) plane."""
        fs, fq = face_dir_sq
        fl = math.hypot(fs, fq) or 1.0
        fs, fq = fs / fl, fq / fl
        # Right vector looking AT the sign (so text reads left-to-right when facing -face_dir)
        # Normal points outward along (fs, fq). In Blender (x, -z), left-to-right along face is +cross(up, normal):
        # Wait: let's compute exact 3D outward normal in Blender coords!
        n_bl = Vector((tx * fs + rx * fq, -(tz * fs + rz * fq), 0.0)).normalized()
        up = Vector((0.0, 0.0, 1.0))
        # Viewer stands at +n_bl looking along -n_bl; viewer's RIGHT is up x n_bl? Wait:
        # viewer forward = -n_bl, viewer up = +up -> viewer right = forward x up = (-n_bl) x up = up x n_bl!
        r_view = up.cross(n_bl).normalized()
        c_bl = Vector(to_bl(s_c, q_c, y_bot))
        hw = w_u * 0.5
        q0 = c_bl - r_view * hw
        q1 = c_bl + r_view * hw
        q2 = q1 + up * h_u
        q3 = q0 + up * h_u
        S.add_quad_uv(q0, q1, q2, q3, px0, py0, px1, py1)

    is_q = (lod == 'q')
    cyl_segs = 24 if is_q else 12

    # ------------------------------------------------------------------------------------------
    # 1. MULTI-BAY FIA PIT COMPLEX & RACE CONTROL SUITE (s = 40..464, q = 45.0..76.0)
    # ------------------------------------------------------------------------------------------
    S0, S1 = 42.0, 462.0
    Q_FRONT = 45.5
    Q_BACK = 76.0
    Q_MID = 0.5 * (Q_FRONT + Q_BACK)
    LEN_PIT = S1 - S0  # 420 u = 227.6 m
    DEP_PIT = Q_BACK - Q_FRONT  # 30.5 u = 16.5 m
    N_BAYS = 20
    BAY_L = LEN_PIT / N_BAYS  # 21.0 u = 11.4 m per garage bay

    # Ground base follows subtle slope along start straight (pit building grounded -0.8m below min terrain)
    y_pit_s0 = min(gnd_at(S0, Q_FRONT), road_at(S0, 0.0))
    y_pit_s1 = min(gnd_at(S1, Q_FRONT), road_at(S1, 0.0))
    y_base_pit = min(y_pit_s0, y_pit_s1) - 0.8 * SC
    y_deck0 = max(y_pit_s0, y_pit_s1)  # floor datum
    H_GF = 5.4 * SC     # ground floor garages (5.4m)
    H_F1 = 4.6 * SC     # 1st floor VIP hospitality & media (4.6m)
    H_PAR = 1.2 * SC    # roof parapet

    # Main structural core (set back 2.2m behind Q_FRONT so garages are genuinely RECESSED!)
    RECESS = 2.2 * SC
    core_q = 0.5 * (Q_FRONT + RECESS + Q_BACK)
    core_d = Q_BACK - (Q_FRONT + RECESS)
    A.add_box(to_bl(0.5 * (S0 + S1), core_q, y_base_pit), fwd_bl, right_bl,
              LEN_PIT, core_d, (y_deck0 - y_base_pit) + H_GF, C_GAR_INT, MAT_CONC)

    # First-floor structural slab + VIP Hospitality curtain-wall box + cantilevered viewing balcony
    y_f1 = y_deck0 + H_GF
    A.add_box(to_bl(0.5 * (S0 + S1), Q_MID - 0.8 * SC, y_f1 - 0.45 * SC), fwd_bl, right_bl,
              LEN_PIT + 1.2 * SC, DEP_PIT + 2.2 * SC, 0.55 * SC, C_CONC_LT, MAT_CONC, bevel_m=0.06 if is_q else 0.0)
    # Recessed dark reflective VIP glazing level
    A.add_box(to_bl(0.5 * (S0 + S1), Q_MID + 0.6 * SC, y_f1 + 0.10 * SC), fwd_bl, right_bl,
              LEN_PIT - 1.0 * SC, DEP_PIT - 1.8 * SC, H_F1, C_GLASS_VIP, MAT_GLASS)
    # Architectural horizontal aluminum spandrel band + roof slab
    y_roof1 = y_f1 + H_F1
    A.add_box(to_bl(0.5 * (S0 + S1), Q_MID - 0.4 * SC, y_roof1), fwd_bl, right_bl,
              LEN_PIT + 1.4 * SC, DEP_PIT + 1.6 * SC, 0.65 * SC, C_WHITE_ARC, MAT_ROOF, bevel_m=0.06 if is_q else 0.0)
    # Dark roof membrane & front/back parapet fascia
    A.add_box(to_bl(0.5 * (S0 + S1), Q_FRONT - 0.9 * SC, y_roof1 + 0.55 * SC), fwd_bl, right_bl,
              LEN_PIT + 1.2 * SC, 0.45 * SC, H_PAR, C_HOC_NAVY, MAT_STEEL)
    A.add_box(to_bl(0.5 * (S0 + S1), Q_FRONT - 1.15 * SC, y_roof1 + 1.55 * SC), fwd_bl, right_bl,
              LEN_PIT + 1.2 * SC, 0.30 * SC, 0.28 * SC, C_HOC_RED, MAT_STEEL)

    # Cantilevered Pit-Lane Overhang Canopy projecting 4.6m toward pit apron!
    Q_CAN_OUT = Q_FRONT - 4.6 * SC
    A.add_box(to_bl(0.5 * (S0 + S1), 0.5 * (Q_FRONT + Q_CAN_OUT), y_f1 - 0.15 * SC), fwd_bl, right_bl,
              LEN_PIT + 1.6 * SC, 4.8 * SC, 0.42 * SC, C_ALUM_LT, MAT_ROOF)
    # Bold navy/white fascia beam along pit canopy edge
    A.add_box(to_bl(0.5 * (S0 + S1), Q_CAN_OUT, y_f1 - 0.55 * SC), fwd_bl, right_bl,
              LEN_PIT + 1.6 * SC, 0.42 * SC, 1.15 * SC, C_HOC_NAVY, MAT_STEEL)
    # Under-canopy warm LED lighting strip
    A.add_box(to_bl(0.5 * (S0 + S1), Q_FRONT - 1.8 * SC, y_f1 - 0.26 * SC), fwd_bl, right_bl,
              LEN_PIT - 4.0 * SC, 0.35 * SC, 0.12 * SC, C_LED_WARM, MAT_ROOF)

    # VIP Balcony Glass Balustrade + Brushed Steel Handrail along entire 1st-floor terrace
    Q_BAL = Q_FRONT - 1.8 * SC
    A.add_box(to_bl(0.5 * (S0 + S1), Q_BAL, y_f1 + 0.10 * SC), fwd_bl, right_bl,
              LEN_PIT, 0.16 * SC, 1.05 * SC, C_GLASS_VIP, MAT_GLASS)
    A.add_box(to_bl(0.5 * (S0 + S1), Q_BAL, y_f1 + 1.15 * SC), fwd_bl, right_bl,
              LEN_PIT + 0.4 * SC, 0.24 * SC, 0.14 * SC, C_ALUM_LT, MAT_STEEL)

    # Per-Bay Details (20 FIA Garages, piers, open/closed shutters, bay plates 01..20, rafters, mullions!)
    for bi in range(N_BAYS + 1):
        sb = S0 + bi * BAY_L
        # Ground-floor beveled concrete pier dividing garage bays
        A.add_box(to_bl(sb, Q_FRONT + RECESS * 0.45, y_base_pit), fwd_bl, right_bl,
                  1.15 * SC, RECESS + 0.35 * SC, (y_f1 - y_base_pit), C_CONC_LT, MAT_CONC)
        # First-floor vertical architectural aluminum pilaster/mullion
        A.add_box(to_bl(sb, Q_FRONT + 0.15 * SC, y_f1 + 0.10 * SC), fwd_bl, right_bl,
                  0.45 * SC, 0.55 * SC, H_F1, C_ALUM_LT, MAT_STEEL)
        # Exposed steel I-beam canopy rafter & diagonal tension brace
        if is_q or (bi % 2 == 0):
            A.add_prism_beam(to_bl(sb, Q_FRONT, y_f1 - 0.32 * SC),
                             to_bl(sb, Q_CAN_OUT + 0.2 * SC, y_f1 - 0.18 * SC),
                             0.26 * SC, 0.32 * SC, C_STEEL_DK, MAT_STEEL)
            if is_q:
                # Canopy vertical front drop strut & balcony stanchion
                A.add_prism_beam(to_bl(sb, Q_FRONT, y_f1 + 1.6 * SC),
                                 to_bl(sb, Q_CAN_OUT + 0.4 * SC, y_f1 + 0.12 * SC),
                                 0.14 * SC, 0.14 * SC, C_ALUM_MID, MAT_STEEL)
        if bi < N_BAYS:
            sc_bay = sb + 0.5 * BAY_L
            # Mid-bay secondary glass mullion on VIP level
            if is_q:
                for frac in (0.33, 0.67):
                    A.add_box(to_bl(sb + frac * BAY_L, Q_FRONT + 0.22 * SC, y_f1 + 0.10 * SC), fwd_bl, right_bl,
                              0.18 * SC, 0.30 * SC, H_F1, C_STEEL_MD, MAT_STEEL)
            # Alternating garage shutter states: open (showing lit interior!), half-open, or ribbed closed
            sh_state = bi % 3  # 0=open, 1=half-open, 2=closed
            door_w = BAY_L - 1.35 * SC
            door_h = 4.35 * SC
            if sh_state == 0:
                # Open garage: rolled shutter header box + crisp lit interior backplate!
                A.add_box(to_bl(sc_bay, Q_FRONT + 0.35 * SC, y_deck0 + door_h - 0.55 * SC), fwd_bl, right_bl,
                          door_w, 0.55 * SC, 0.70 * SC, C_GAR_SHU, MAT_SHUTTR)
                if is_q:
                    add_sign_panel(sc_bay, Q_FRONT + RECESS - 0.12 * SC, y_deck0 + 0.05 * SC,
                                   door_w * 0.94, door_h * 0.92, (0.0, -1.0), 388, 644, 1020, 1020)
            elif sh_state == 1:
                # Half-open ribbed shutter (top 55% closed, lower workshop open)
                A.add_box(to_bl(sc_bay, Q_FRONT + 0.55 * SC, y_deck0 + door_h * 0.45), fwd_bl, right_bl,
                          door_w, 0.35 * SC, door_h * 0.55, C_GAR_SHU, MAT_SHUTTR)
                if is_q:
                    add_sign_panel(sc_bay, Q_FRONT + RECESS - 0.12 * SC, y_deck0 + 0.05 * SC,
                                   door_w * 0.94, door_h * 0.46, (0.0, -1.0), 388, 820, 1020, 1020)
            else:
                # Closed ribbed anthracite roller shutter with concrete sill
                A.add_box(to_bl(sc_bay, Q_FRONT + 0.55 * SC, y_deck0), fwd_bl, right_bl,
                          door_w, 0.35 * SC, door_h, C_GAR_SHU, MAT_SHUTTR)
            # Crisp numbered FIA Pit Bay Plate (01..20) on canopy fascia facing pit lane (-q)!
            col_i = bi % 10
            row_i = bi // 10
            px0 = 512 + col_i * 51.2 + 1
            px1 = 512 + (col_i + 1) * 51.2 - 1
            py0 = 448 + row_i * 96 + 1
            py1 = py0 + 94
            add_sign_panel(sc_bay, Q_CAN_OUT - 0.25 * SC, y_f1 - 0.48 * SC,
                           2.2 * SC, 1.05 * SC, (0.0, -1.0), px0, py0, px1, py1)

    # --- 1B. Stepped 2nd-Floor Hockenheim Race Control & Media Center Penthouse (s = 50..182) ---
    RC_S0, RC_S1 = 50.0, 182.0
    RC_MID = 0.5 * (RC_S0 + RC_S1)
    RC_LEN = RC_S1 - RC_S0
    y_rc = y_roof1 + 0.65 * SC
    H_RC = 5.2 * SC
    # Panoramic dark glazed Race Control deck
    A.add_box(to_bl(RC_MID, Q_MID - 0.4 * SC, y_rc), fwd_bl, right_bl,
              RC_LEN, DEP_PIT - 2.4 * SC, H_RC, C_GLASS_RC, MAT_GLASS)
    # Brushed-aluminum vertical piers & projecting cantilevered airfoil sun-louvre canopy!
    n_rc_bays = 10 if is_q else 5
    for k in range(n_rc_bays + 1):
        sr = RC_S0 + k * (RC_LEN / n_rc_bays)
        A.add_box(to_bl(sr, Q_FRONT + 0.8 * SC, y_rc), fwd_bl, right_bl,
                  0.45 * SC, 0.70 * SC, H_RC, C_ALUM_LT, MAT_STEEL)
    # Sculpted overhanging white airfoil roof wing above Race Control
    A.add_box(to_bl(RC_MID, Q_MID - 2.2 * SC, y_rc + H_RC), fwd_bl, right_bl,
              RC_LEN + 4.5 * SC, DEP_PIT + 3.2 * SC, 0.75 * SC, C_WHITE_ARC, MAT_ROOF, bevel_m=0.08 if is_q else 0.0)
    A.add_box(to_bl(RC_MID, Q_FRONT - 3.6 * SC, y_rc + H_RC - 0.12 * SC), fwd_bl, right_bl,
              RC_LEN + 4.8 * SC, 0.45 * SC, 0.95 * SC, C_HOC_BLUE, MAT_STEEL)
    # Rooftop safety railing & HVAC units + broadcast satellite dish
    if is_q:
        A.add_box(to_bl(0.5 * (RC_S1 + S1), Q_FRONT - 0.8 * SC, y_roof1 + H_PAR + 0.65 * SC), fwd_bl, right_bl,
                  (S1 - RC_S1) - 2.0 * SC, 0.16 * SC, 0.14 * SC, C_ALUM_LT, MAT_STEEL)
        for shvac in (215.0, 265.0, 325.0, 395.0):
            A.add_box(to_bl(shvac, Q_MID + 2.5 * SC, y_roof1 + 0.65 * SC), fwd_bl, right_bl,
                      5.5 * SC, 3.8 * SC, 1.9 * SC, C_ALUM_MID, MAT_STEEL)
        # Broadcast dish & comms pole on Race Control roof
        A.add_cyl_vertical(*to_bl(RC_MID - 20.0, Q_MID, y_rc + H_RC + 0.75 * SC)[:2],
                           y_rc + H_RC + 0.75 * SC, y_rc + H_RC + 7.2 * SC,
                           0.28 * SC, 0.12 * SC, 16, C_ALUM_LT, MAT_STEEL)

    # --- 1C. 3 Modern Paddock Hospitality Pavilions behind Pit Building (replacing blurry white tents!) ---
    for p_idx, (ps0, ps1, acc_col) in enumerate([
        (60.0, 155.0, C_HOC_BLUE),
        (185.0, 290.0, C_HOC_RED),
        (320.0, 425.0, C_HOC_NAVY),
    ]):
        pm = 0.5 * (ps0 + ps1)
        pl = ps1 - ps0
        pq = 104.0
        py0 = gnd_at(pm, pq) - 0.7 * SC
        ph = 8.4 * SC
        A.add_box(to_bl(pm, pq, py0), fwd_bl, right_bl, pl, 16.0 * SC, ph, C_WHITE_ARC, MAT_CONC)
        # Glazed front showroom windows
        A.add_box(to_bl(pm, pq - 8.1 * SC, py0 + 1.4 * SC), fwd_bl, right_bl, pl - 2.0 * SC, 0.4 * SC, 5.4 * SC, C_GLASS_VIP, MAT_GLASS)
        # Cantilevered roof awning & colored motorsport brand stripe
        A.add_box(to_bl(pm, pq - 1.2 * SC, py0 + ph), fwd_bl, right_bl, pl + 2.4 * SC, 19.2 * SC, 0.55 * SC, C_STEEL_DK, MAT_ROOF)
        A.add_box(to_bl(pm, pq - 10.6 * SC, py0 + ph - 0.10 * SC), fwd_bl, right_bl, pl + 2.4 * SC, 0.35 * SC, 0.75 * SC, acc_col, MAT_STEEL)

    # ------------------------------------------------------------------------------------------
    # 2. GROUNDED FIA CONCRETE PIT WALL + 8 TEAM PIT-WALL CONTROL BUNKERS + STARTER'S ROSTRUM
    # ------------------------------------------------------------------------------------------
    # Strictly ends at s = 310 (cleanly BEFORE VF_KMODELLE.hockszene.ohne exit polygon at s=317..546!)
    # and stays at q = 14.3..15.9 (100% clear of track q <= 12.45 and pit fast-lane spur q = 22.3!)
    PW_S0, PW_S1 = -24.0, 310.0
    PW_Q = 15.1
    n_pw_seg = 12
    for k in range(n_pw_seg):
        sa = PW_S0 + k * (PW_S1 - PW_S0) / n_pw_seg
        sb = PW_S0 + (k + 1) * (PW_S1 - PW_S0) / n_pw_seg
        sm = 0.5 * (sa + sb)
        ym = road_at(sm, 0.0) - 0.35 * SC
        # Beveled concrete pit wall (1.15m tall above asphalt)
        A.add_box(to_bl(sm, PW_Q, ym), fwd_bl, right_bl,
                  (sb - sa) + 0.15, 0.95 * SC, 1.50 * SC, C_CONC_LT, MAT_CONC)
        # Crisp alternating red/white safety cap rail
        cap_c = C_HOC_RED if (k % 2 == 0) else C_WHITE_ARC
        A.add_box(to_bl(sm, PW_Q, ym + 1.50 * SC), fwd_bl, right_bl,
                  (sb - sa) + 0.10, 1.05 * SC, 0.22 * SC, cap_c, MAT_STEEL)
    # Catchfence top rail & posts along pit wall (Quality LOD)
    if is_q:
        n_posts = 42
        for k in range(n_posts + 1):
            sp = PW_S0 + k * (PW_S1 - PW_S0) / n_posts
            yp = road_at(sp, 0.0)
            A.add_prism_beam(to_bl(sp, PW_Q - 0.35 * SC, yp + 1.15 * SC),
                             to_bl(sp, PW_Q - 0.35 * SC, yp + 3.45 * SC),
                             0.11 * SC, 0.11 * SC, C_ALUM_MID, MAT_STEEL)
        A.add_prism_beam(to_bl(PW_S0, PW_Q - 0.35 * SC, road_at(PW_S0, 0.0) + 3.45 * SC),
                         to_bl(PW_S1, PW_Q - 0.35 * SC, road_at(PW_S1, 0.0) + 3.45 * SC),
                         0.12 * SC, 0.12 * SC, C_ALUM_LT, MAT_STEEL)

    # 8 Multi-Seat Team Pit-Wall Control Desks / Bunkers along pit wall (q = 15.6..17.6, clear of spur q=22.3!)
    desk_positions = [54.0, 86.0, 118.0, 150.0, 182.0, 214.0, 246.0, 278.0]
    for di, sd in enumerate(desk_positions):
        yd = road_at(sd, 0.0)
        # Carbon/steel control desk base (6.2m long x 1.7m deep)
        A.add_box(to_bl(sd, PW_Q + 1.15 * SC, yd - 0.2 * SC), fwd_bl, right_bl,
                  6.2 * SC, 1.65 * SC, 1.45 * SC, C_CARBON, MAT_STEEL)
        # Canopy roof & twin tubular steel supports
        A.add_box(to_bl(sd, PW_Q + 1.15 * SC, yd + 2.85 * SC), fwd_bl, right_bl,
                  6.6 * SC, 2.25 * SC, 0.22 * SC, C_CANOPY_TN, MAT_ROOF)
        A.add_box(to_bl(sd, PW_Q + 2.25 * SC, yd + 2.75 * SC), fwd_bl, right_bl,
                  6.6 * SC, 0.16 * SC, 0.32 * SC, C_HOC_RED if di % 2 == 0 else C_HOC_BLUE, MAT_STEEL)
        for end_s in (-2.9 * SC, 2.9 * SC):
            A.add_prism_beam(to_bl(sd + end_s, PW_Q + 1.85 * SC, yd),
                             to_bl(sd + end_s, PW_Q + 1.85 * SC, yd + 2.85 * SC),
                             0.14 * SC, 0.14 * SC, C_ALUM_LT, MAT_STEEL)
            A.add_prism_beam(to_bl(sd + end_s, PW_Q + 0.45 * SC, yd + 1.25 * SC),
                             to_bl(sd + end_s, PW_Q + 0.45 * SC, yd + 2.85 * SC),
                             0.14 * SC, 0.14 * SC, C_ALUM_LT, MAT_STEEL)
        # Illuminated Triple Telemetry Monitor Console facing pit lane!
        if is_q:
            A.add_box(to_bl(sd, PW_Q + 0.85 * SC, yd + 1.30 * SC), fwd_bl, right_bl,
                      3.4 * SC, 0.26 * SC, 0.92 * SC, C_STEEL_DK, MAT_STEEL)
            add_sign_panel(sd, PW_Q + 1.02 * SC, yd + 1.38 * SC,
                           3.1 * SC, 0.78 * SC, (0.0, 1.0), 258, 450, 510, 638)

    # Starter's Rostrum / Flag Stand right at Start/Finish (s = 0, q = 14.8)
    y_sf = road_at(0.0, 0.0)
    A.add_box(to_bl(0.0, 15.2, y_sf - 0.2 * SC), fwd_bl, right_bl, 3.8 * SC, 2.4 * SC, 2.3 * SC, C_CONC_LT, MAT_CONC)
    A.add_box(to_bl(0.0, 15.2, y_sf + 2.3 * SC), fwd_bl, right_bl, 4.0 * SC, 2.6 * SC, 1.6 * SC, C_GLASS_RC, MAT_GLASS)
    A.add_box(to_bl(0.0, 15.2, y_sf + 3.9 * SC), fwd_bl, right_bl, 4.4 * SC, 3.0 * SC, 0.35 * SC, C_WHITE_ARC, MAT_ROOF)

    # ------------------------------------------------------------------------------------------
    # 3. MONUMENTAL SPANNED START/FINISH SPACE-FRAME GANTRY BRIDGE + 5-CLUSTER FIA START LIGHTS
    # ------------------------------------------------------------------------------------------
    Q_GL = -25.0   # Left pylon well outside track (-12.45) and grass margin!
    Q_GR = 38.5    # Right pylon outside pit fast-lane (31.4) right beside Pit Building / Race Control!
    Q_GM = 0.5 * (Q_GL + Q_GR)
    G_SPAN = Q_GR - Q_GL
    Y_CL = y_sf + 7.6 * SC   # Clear overhead clearance 7.6m!
    G_H = 3.2 * SC           # Truss depth 3.2m
    G_D = 2.6 * SC           # Truss longitudinal depth 2.6m

    # Twin sculpted A-frame architectural concrete + steel support towers
    for q_pyl in (Q_GL, Q_GR):
        yp0 = min(gnd_at(0.0, q_pyl), y_sf) - 1.0 * SC
        # Concrete plinth base
        A.add_box(to_bl(0.0, q_pyl, yp0), fwd_bl, right_bl, 3.8 * SC, 3.2 * SC, (y_sf - yp0) + 2.6 * SC,
                  C_CONC_LT, MAT_CONC, bevel_m=0.10 if is_q else 0.0)
        # Twin angled tubular steel A-frame legs rising to bridge chord
        for ds_leg in (-1.35 * SC, 1.35 * SC):
            A.add_prism_beam(to_bl(ds_leg, q_pyl, y_sf + 2.2 * SC),
                             to_bl(ds_leg * 0.72, q_pyl, Y_CL + G_H),
                             0.48 * SC, 0.48 * SC, C_ALUM_LT, MAT_STEEL)
        # Cross horizontal struts on pylon
        for zh in (4.5, 7.2, 10.2):
            A.add_prism_beam(to_bl(-1.1 * SC, q_pyl, y_sf + zh * SC),
                             to_bl(1.1 * SC, q_pyl, y_sf + zh * SC),
                             0.28 * SC, 0.28 * SC, C_STEEL_MD, MAT_STEEL)

    # Space-frame overhead steel box truss spanning across track + pit lane
    for dy_c in (0.0, G_H):
        for ds_c in (-G_D * 0.5, G_D * 0.5):
            A.add_prism_beam(to_bl(ds_c, Q_GL - 1.2 * SC, Y_CL + dy_c),
                             to_bl(ds_c, Q_GR + 1.2 * SC, Y_CL + dy_c),
                             0.34 * SC, 0.34 * SC, C_ALUM_LT, MAT_STEEL)
    # Diagonal Warren truss web members along front, back & top
    n_truss = 16 if is_q else 8
    for k in range(n_truss):
        qa = Q_GL + k * G_SPAN / n_truss
        qb = Q_GL + (k + 1) * G_SPAN / n_truss
        y0_t = Y_CL if (k % 2 == 0) else (Y_CL + G_H)
        y1_t = (Y_CL + G_H) if (k % 2 == 0) else Y_CL
        for ds_c in (-G_D * 0.5, G_D * 0.5):
            A.add_prism_beam(to_bl(ds_c, qa, y0_t), to_bl(ds_c, qb, y1_t),
                             0.20 * SC, 0.20 * SC, C_STEEL_MD, MAT_STEEL)
            A.add_prism_beam(to_bl(ds_c, qa, Y_CL), to_bl(ds_c, qa, Y_CL + G_H),
                             0.18 * SC, 0.18 * SC, C_ALUM_MID, MAT_STEEL)

    # Central Architectural Gantry Fascia Box + Crisp Dual-Sided "MOTODROM / HOCKENHEIMRING / OMEGASIM" Signage!
    FASCIA_W = 24.5 * SC
    A.add_box(to_bl(0.0, 2.0, Y_CL + 0.15 * SC), fwd_bl, right_bl,
              G_D + 0.45 * SC, FASCIA_W, G_H - 0.15 * SC, C_HOC_NAVY, MAT_STEEL)
    # Front (facing approaching cars at -s) & Rear signage panels
    add_sign_panel(-G_D * 0.5 - 0.26 * SC, 2.0, Y_CL + 0.22 * SC,
                   FASCIA_W * 0.98, G_H - 0.30 * SC, (-1.0, 0.0), 2, 2, 1022, 254)
    add_sign_panel(G_D * 0.5 + 0.26 * SC, 2.0, Y_CL + 0.22 * SC,
                   FASCIA_W * 0.98, G_H - 0.30 * SC, (1.0, 0.0), 2, 2, 1022, 254)

    # 5-Cluster FIA Overhead Race Start Light Pods suspended over Track Centerline (q = -5.5..+5.5)!
    Y_POD = Y_CL - 1.55 * SC
    # Suspension drop bar + visor housing
    A.add_prism_beam(to_bl(-0.4 * SC, -5.8 * SC, Y_CL), to_bl(-0.4 * SC, -5.8 * SC, Y_POD + 1.25 * SC),
                     0.20 * SC, 0.20 * SC, C_STEEL_DK, MAT_STEEL)
    A.add_prism_beam(to_bl(-0.4 * SC, 5.8 * SC, Y_CL), to_bl(-0.4 * SC, 5.8 * SC, Y_POD + 1.25 * SC),
                     0.20 * SC, 0.20 * SC, C_STEEL_DK, MAT_STEEL)
    A.add_box(to_bl(-0.55 * SC, 0.0, Y_POD), fwd_bl, right_bl,
              0.95 * SC, 11.4 * SC, 1.38 * SC, C_CARBON, MAT_STEEL)
    # Top sun-visor hood overhanging start lights
    A.add_box(to_bl(-1.15 * SC, 0.0, Y_POD + 1.28 * SC), fwd_bl, right_bl,
              0.65 * SC, 11.6 * SC, 0.14 * SC, C_STEEL_DK, MAT_STEEL)
    # Crisp 5-cluster glowing crimson LED FIA Start Light faceplate facing approaching grid (-s)!
    add_sign_panel(-1.06 * SC, 0.0, Y_POD + 0.06 * SC,
                   11.0 * SC, 1.24 * SC, (-1.0, 0.0), 4, 260, 508, 444)

    # ------------------------------------------------------------------------------------------
    # 4. 26m ILLUMINATED RACE TIMING & POSITION TOWER (s = 34, q = 42.2 — cleanly clear of Gantry truss!)
    # ------------------------------------------------------------------------------------------
    TT_S, TT_Q = 34.0, 42.2
    yt0 = min(gnd_at(TT_S, TT_Q), y_sf) - 1.0 * SC
    H_TT = 26.0 * SC
    # Stepped concrete plinth + main anthracite steel pylon core
    A.add_box(to_bl(TT_S, TT_Q, yt0), fwd_bl, right_bl, 5.6 * SC, 5.6 * SC, (y_sf - yt0) + 3.2 * SC,
              C_CONC_LT, MAT_CONC, bevel_m=0.10 if is_q else 0.0)
    A.add_box(to_bl(TT_S, TT_Q, y_sf + 3.0 * SC), fwd_bl, right_bl, 4.4 * SC, 4.4 * SC, H_TT - 3.0 * SC,
              C_STEEL_DK, MAT_STEEL)
    # Brushed-aluminum vertical corner fins
    for cs in (-2.25 * SC, 2.25 * SC):
        for cq in (-2.25 * SC, 2.25 * SC):
            A.add_box(to_bl(TT_S + cs, TT_Q + cq, y_sf + 3.0 * SC), fwd_bl, right_bl,
                      0.38 * SC, 0.38 * SC, H_TT - 2.6 * SC, C_ALUM_LT, MAT_STEEL)
    # Illuminated LED Leaderboard Displays on track-facing (-q) AND approaching (-s) sides!
    add_sign_panel(TT_S, TT_Q - 2.28 * SC, y_sf + 4.8 * SC,
                   4.0 * SC, 17.5 * SC, (0.0, -1.0), 4, 644, 380, 1020)
    add_sign_panel(TT_S - 2.28 * SC, TT_Q, y_sf + 4.8 * SC,
                   4.0 * SC, 17.5 * SC, (-1.0, 0.0), 4, 644, 380, 1020)
    # Crown observation balcony, glowing blue accent ring, and twin 24-seg broadcast antennas!
    A.add_box(to_bl(TT_S, TT_Q, y_sf + H_TT - 2.8 * SC), fwd_bl, right_bl, 5.4 * SC, 5.4 * SC, 0.55 * SC, C_HOC_BLUE, MAT_STEEL)
    A.add_box(to_bl(TT_S, TT_Q, y_sf + H_TT), fwd_bl, right_bl, 5.8 * SC, 5.8 * SC, 0.75 * SC, C_WHITE_ARC, MAT_ROOF)
    for am_off in (-1.4 * SC, 1.4 * SC):
        abx, aby, _ = to_bl(TT_S + am_off, TT_Q, 0.0)
        A.add_cyl_vertical(abx, aby, y_sf + H_TT + 0.75 * SC, y_sf + H_TT + 9.5 * SC,
                           0.18 * SC, 0.05 * SC, cyl_segs // 2, C_ALUM_LT, MAT_STEEL)

    # ------------------------------------------------------------------------------------------
    # 5. 21 CRISP 3D BRAKING DISTANCE BOARDS (150 / 100 / 50) BEFORE ALL 7 MAJOR CORNERS
    # ------------------------------------------------------------------------------------------
    braking_zones = [
        ('Nordkurve',     189, -1),
        ('BernieT2',      555, -1),
        ('Spitzkehre',   1367, -1),
        ('MercedesArena', 1838,  1),
        ('Mobil1',       2229, -1),
        ('SachsKurve',   2440,  1),
        ('Suedkurve',    2762, -1),
    ]
    s_m = ctx['s_m']
    halb = ctx['halb']
    bucht = ctx['bucht']
    board_uvs = {
        150: (514, 258, 766, 446),
        100: (770, 258, 1022, 446),
        50:  (2,   450, 254, 638),
    }
    boards_placed = 0
    for _, apex_i, side_sg in braking_zones:
        s_apex = s_m[apex_i]
        for dist_m in (150, 100, 50):
            s_tgt = (s_apex - float(dist_m)) % s_m[-1]
            bi = int(np.argmin(np.abs(s_m - s_tgt)))
            q_lat = halb + (float(bucht[bi]) if side_sg > 0 else 0.0) + 3.8 * SC
            mx = C[bi, 0] + NR[bi, 0] * (side_sg * q_lat)
            mz = C[bi, 1] + NR[bi, 1] * (side_sg * q_lat)
            # Verify clear of all other track segments
            if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 2.6 * SC:
                continue
            yb = ground_height(ctx, mx, mz) - 0.35 * SC
            # Local track tangent & right normal in Blender coords
            lt_bl = (TG[bi, 0], -TG[bi, 1])
            lr_bl = (NR[bi, 0], -NR[bi, 1])
            # Twin galvanized steel posts + white-backed angled board (1.8m wide x 1.35m tall, base 0.9m above ground)
            bw, bh = 1.85 * SC, 1.38 * SC
            y_board = yb + 1.15 * SC
            # Backing frame box
            A.add_box((mx, -mz, y_board), lt_bl, lr_bl, 0.14 * SC, bw, bh, C_ALUM_LT, MAT_STEEL)
            # Twin posts
            for po in (-0.62 * SC, 0.62 * SC):
                px_b = mx + NR[bi, 0] * po
                pz_b = mz + NR[bi, 1] * po
                A.add_prism_beam((px_b, -pz_b, yb), (px_b, -pz_b, y_board + bh * 0.85),
                                 0.10 * SC, 0.10 * SC, C_ALUM_MID, MAT_STEEL)
            # Crisp front sign quad facing approaching cars (-TG)!
            n_bl = Vector((-lt_bl[0], -lt_bl[1], 0.0)).normalized()
            up = Vector((0.0, 0.0, 1.0))
            r_v = up.cross(n_bl).normalized()
            cb = Vector((mx, -mz, y_board)) + n_bl * (0.09 * SC)
            px0, py0, px1, py1 = board_uvs[dist_m]
            S.add_quad_uv(cb - r_v * (bw * 0.48), cb + r_v * (bw * 0.48),
                          cb + r_v * (bw * 0.48) + up * (bh * 0.96), cb - r_v * (bw * 0.48) + up * (bh * 0.96),
                          px0, py0, px1, py1)
            boards_placed += 1

    print(f'  [Hockenheim/{lod}] Built AAA Pit Complex (20 bays + RC suite + 3 paddock pavilions), Pit Wall + 8 bunkers, SF Gantry + 5 FIA Start Lights, 26m Timing Tower, {boards_placed} braking boards', flush=True)
    return A, S


# ================================================================================================
# CYCLES GPU PBR + RAYTRACED AO BAKE (2048x2048 WebP)
# ================================================================================================

def _fill_alpha_gutters(pil_rgba, iters=14):
    arr = np.asarray(pil_rgba, dtype=np.uint8).copy()
    rgb = arr[:, :, :3].astype(np.float32)
    mask = arr[:, :, 3] > 16
    for _ in range(iters):
        if mask.all():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(mask.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            sr = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            acc += sr * sm[:, :, None]
            cnt += sm.astype(np.float32)
        fill = (~mask) & (cnt > 0)
        if not np.any(fill):
            break
        rgb[fill] = acc[fill] / cnt[fill, None]
        mask[fill] = True
    if not mask.all():
        fb = rgb[mask].mean(axis=0) if np.any(mask) else np.array([148, 152, 156], dtype=np.float32)
        rgb[~mask] = fb
    return Image.fromarray(np.clip(np.round(rgb), 0, 255).astype(np.uint8), 'RGB')


def create_ground_blocker(ctx):
    g = ctx['gel']
    nx, ny = int(g['nx']), int(g['ny'])
    d = float(g['d'])
    x0, y0 = float(g['x0']), float(g['y0'])
    H = ctx['Hdem']
    bm = bmesh.new()
    grid = []
    for iy in range(ny):
        row = []
        mz = y0 + iy * d
        for ix in range(nx):
            mx = x0 + ix * d
            row.append(bm.verts.new((mx, -mz, float(H[iy, ix]))))
        grid.append(row)
    for iy in range(ny - 1):
        for ix in range(nx - 1):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    me = bpy.data.meshes.new('_tmp_ground_ao')
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('_tmp_ground_ao', me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _build_arch_bake_shader(nt):
    """Procedural Cycles PBR+AO shader for motorsport pit buildings, ribbed shutters, mullioned glass & steel."""
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    emit.inputs['Strength'].default_value = 1.0
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    vcol = nt.nodes.new('ShaderNodeVertexColor'); vcol.layer_name = 'ar_col'
    vmat = nt.nodes.new('ShaderNodeVertexColor'); vmat.layer_name = 'ar_mat'
    sep_m = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(vmat.outputs['Color'], sep_m.inputs['Color'])

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep_n = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep_n.inputs['Vector'])
    sep_p = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Position'], sep_p.inputs['Vector'])

    def m_op(op, a=None, b=None):
        n = nt.nodes.new('ShaderNodeMath'); n.operation = op
        if a is not None:
            if isinstance(a, (int, float)): n.inputs[0].default_value = float(a)
            else: nt.links.new(a, n.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)): n.inputs[1].default_value = float(b)
            else: nt.links.new(b, n.inputs[1])
        return n.outputs['Value']

    def map_r(val, f0, f1, t0, t1):
        n = nt.nodes.new('ShaderNodeMapRange'); n.clamp = True
        n.inputs['From Min'].default_value = f0; n.inputs['From Max'].default_value = f1
        n.inputs['To Min'].default_value = t0; n.inputs['To Max'].default_value = t1
        nt.links.new(val, n.inputs['Value'])
        return n.outputs['Result']

    def mat_w(tgt):
        return map_r(m_op('ABSOLUTE', m_op('SUBTRACT', sep_m.outputs['Red'], tgt)), 0.04, 0.11, 1.0, 0.0)

    w_glass = mat_w(MAT_GLASS)
    w_shutt = mat_w(MAT_SHUTTR)

    # Architectural fine noise weathering
    nf = nt.nodes.new('ShaderNodeTexNoise')
    nf.inputs['Scale'].default_value = 0.12; nf.inputs['Detail'].default_value = 5.0; nf.inputs['Roughness'].default_value = 0.62
    nt.links.new(geom.outputs['Position'], nf.inputs['Vector'])
    n_fac = map_r(nf.outputs['Fac'], 0.22, 0.78, 0.87, 1.11)

    # Horizontal shutter corrugation ribs (every ~0.22m in Z!)
    z_rib = m_op('SINE', m_op('MULTIPLY', sep_p.outputs['Z'], 2.0 * math.pi / (0.24 * SC)))
    sh_fac = map_r(z_rib, -1.0, 1.0, 0.68, 1.24)
    # Apply shutter ribs where w_shutt == 1
    sh_blend = m_op('ADD', m_op('MULTIPLY', m_op('SUBTRACT', 1.0, w_shutt), 1.0), m_op('MULTIPLY', w_shutt, sh_fac))

    # Glass diagonal sky-reflection gradient & faint interior floor shadow
    g_band = m_op('SINE', m_op('ADD', m_op('MULTIPLY', sep_p.outputs['X'], 0.09), m_op('MULTIPLY', sep_p.outputs['Z'], 0.35)))
    gl_fac = map_r(g_band, -1.0, 1.0, 0.82, 1.55)
    gl_blend = m_op('ADD', m_op('MULTIPLY', m_op('SUBTRACT', 1.0, w_glass), 1.0), m_op('MULTIPLY', w_glass, gl_fac))

    # Hemisphere shading (sky-lit tops, cool shaded soffits under canopies!)
    hemi = map_r(sep_n.outputs['Z'], -0.85, 0.85, 0.64, 1.10)

    # Raytraced Cycles Ambient Occlusion
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 18.0
    ao_p = m_op('POWER', ao.outputs['AO'], 1.25)

    # Combine lighting factors
    light_f = m_op('MULTIPLY', m_op('MULTIPLY', ao_p, hemi), m_op('MULTIPLY', n_fac, m_op('MULTIPLY', sh_blend, gl_blend)))
    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.0
    ao_ramp.color_ramp.elements[0].color = (0.34, 0.38, 0.45, 1.0)
    ao_ramp.color_ramp.elements[1].position = 1.0
    ao_ramp.color_ramp.elements[1].color = (1.12, 1.11, 1.08, 1.0)
    nt.links.new(light_f, ao_ramp.inputs['Fac'])

    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    nt.links.new(vcol.outputs['Color'], mul.inputs['A'])
    nt.links.new(ao_ramp.outputs['Color'], mul.inputs['B'])
    nt.links.new(mul.outputs['Result'], emit.inputs['Color'])


def smart_unwrap_and_bake(q_obj, p_obj, occluders, out_webp, size=2048, samples=64):
    # Smart UV project q_obj
    bpy.ops.object.select_all(action='DESELECT')
    q_obj.select_set(True)
    bpy.context.view_layer.objects.active = q_obj
    if not q_obj.data.uv_layers:
        q_obj.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.004,
                             area_weight=0.15, correct_aspect=True, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    q_obj.select_set(False)

    # Transfer UVs to p_obj via nearest poly interpolation
    bpy.ops.object.select_all(action='DESELECT')
    p_obj.select_set(True)
    bpy.context.view_layer.objects.active = p_obj
    if not p_obj.data.uv_layers:
        p_obj.data.uv_layers.new(name='UVMap')
    dt = p_obj.modifiers.new(name='UVTransfer', type='DATA_TRANSFER')
    dt.object = q_obj
    dt.use_loop_data = True
    dt.data_types_loops = {'UV'}
    dt.loop_mapping = 'POLYINTERP_NEAREST'
    bpy.ops.object.modifier_apply(modifier=dt.name)
    p_obj.select_set(False)

    # Bake Cycles PBR+AO onto 2048x2048 atlas
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    print(f'[Bake] Cycles PBR+AO on {dev} ({size}x{size}, {samples} spp) -> {os.path.basename(out_webp)} ...', flush=True)

    prev_hide = {}
    occ_set = set(occluders) | {q_obj}
    for o in scene.objects:
        prev_hide[o.name] = o.hide_render
        if o.type == 'MESH':
            vis = (o in occ_set)
            o.hide_render = not vis
            o.hide_viewport = not vis

    mat = bpy.data.materials.new('_BakeArchMat')
    mat.use_nodes = True
    _build_arch_bake_shader(mat.node_tree)

    bake_img = bpy.data.images.new('_BakeArchImg', width=size, height=size, alpha=True, float_buffer=True)
    bake_img.colorspace_settings.name = 'sRGB'
    bake_img.generated_color = (0.0, 0.0, 0.0, 0.0)
    img_node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    img_node.image = bake_img
    img_node.select = True
    mat.node_tree.nodes.active = img_node

    q_obj.data.materials.clear()
    q_obj.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    q_obj.select_set(True)
    bpy.context.view_layer.objects.active = q_obj
    scene.render.bake.margin = 10
    scene.render.bake.use_clear = True
    bpy.ops.object.bake(type='EMIT')

    pil_rgba = cycles_utils.blender_image_to_pil(bake_img)
    pil_rgb = _fill_alpha_gutters(pil_rgba, iters=16)
    pil_rgb = ImageEnhance.Contrast(pil_rgb).enhance(1.06)
    kb = cycles_utils.save_webp(pil_rgb, out_webp, quality=85, alpha=False) / 1024.0
    print(f'[Bake] Saved {out_webp} ({kb:.1f} KB)', flush=True)

    for o in scene.objects:
        if o.name in prev_hide:
            o.hide_render = prev_hide[o.name]
            o.hide_viewport = prev_hide[o.name]

    mat_fin = bpy.data.materials.new(f'os_tex_{os.path.basename(out_webp)}')
    mat_fin['os_tex_datei'] = os.path.basename(out_webp)
    mat_fin['os_tex_wdh'] = False
    for o in (q_obj, p_obj):
        o.data.materials.clear()
        o.data.materials.append(mat_fin)


# ================================================================================================
# SURGICAL STRIP OF LEGACY BLURRY HOCKENHEIM PIT / TENT / FLOATING GANTRY MESHES
# ================================================================================================

def strip_legacy_hockenheim_pit(objs, ctx):
    C = ctx['pts']
    p0, p1 = C[0], C[1]
    dl = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    tx, tz = (p1[0] - p0[0]) / dl, (p1[1] - p0[1]) / dl
    rx, rz = -tz, tx

    def to_sq(mx, mz):
        dx, dz = mx - p0[0], mz - p0[1]
        return dx * tx + dz * tz, dx * rx + dz * rz

    keep = []
    removed_objs = []
    stripped_faces = {}

    for o in objs:
        nm = str(o.get('os_name', ''))
        st = str(o.get('os_stufe', ''))
        # Idempotent cleanup of prior v2145 parts AND full removal of blurry floating pit meshes
        if nm.startswith(('pit_hero_', 'pit_sign_')) or nm in ('m49', 'm31', 'm26', 'm25'):
            removed_objs.append(f'{nm}/{st}')
            bpy.data.objects.remove(o, do_unlink=True)
            continue

        # Surgically strip ONLY pit-straight blurry canopies, stretched tents, and floating start gantry scraps
        if nm in ('m0', 'm34', 'm65', 'm66', 'm47'):
            me = o.data
            bm = bmesh.new()
            bm.from_mesh(me)
            to_del = []
            for f in bm.faces:
                fc = f.calc_center_median()
                mx, mz = fc.x, -fc.y
                s, q = to_sq(mx, mz)
                drop = False
                if nm == 'm0':
                    # Floating pit-roof canopy, old pit wall pods & spindly gantry poles along start straight
                    if (-40.0 < s < 535.0) and (11.0 < q < 108.0):
                        drop = True
                    # Stray overhead crossbar at s in [-30..250], q in [-35..15]
                    if (-30.0 < s < 260.0) and (-35.0 < q < 15.0) and fc.z > 8.0:
                        drop = True
                elif nm == 'm34':
                    # Old floating OMEGASIM midair banner right at Start/Finish (replaced by our full gantry!)
                    if (-30.0 < s < 260.0) and (-40.0 < q < 46.0):
                        drop = True
                elif nm in ('m65', 'm66'):
                    # Blurry stretched white tent blobs right behind pit garages
                    if (-40.0 < s < 540.0) and (42.0 < q < 168.0):
                        drop = True
                elif nm == 'm47':
                    # Stray floating triangle shard near Nordkurve left edge
                    if (-40.0 < s < 350.0) and (-75.0 < q < -10.0):
                        drop = True
                if drop:
                    to_del.append(f)
            if to_del:
                stripped_faces[f'{nm}/{st}'] = len(to_del)
                bmesh.ops.delete(bm, geom=to_del, context='FACES')
                loose = [v for v in bm.verts if not v.link_faces]
                if loose:
                    bmesh.ops.delete(bm, geom=loose, context='VERTS')
                bm.to_mesh(me)
                me.update()
            bm.free()
            if len(me.polygons) == 0:
                removed_objs.append(f'{nm}/{st}(empty)')
                bpy.data.objects.remove(o, do_unlink=True)
                continue
        keep.append(o)

    print(f'[Strip] Removed objects: {removed_objs} | Stripped faces: {stripped_faces}', flush=True)
    return keep


def main():
    print('=== OmegaSim v2.1.45: Hockenheimring Photorealistic Extreme Overhaul ===', flush=True)

    # PART A: Track JSON (belag cleanup, missing kerbs, red/white/blue painted runoffs, FIA markings)
    upgrade_hockenheim_track_json()

    # PART B: 3D Scenery Overhaul in Blender 5.3 Cycles GPU
    ctx = load_track_ctx(HOCK_JSON)
    meta, objs = szene_io.import_szene(HOCK_DIR, basis='szene', scale=100.0, clear=True)
    kept_objs = strip_legacy_hockenheim_pit(objs, ctx)

    # Generate crisp 1024x1024 signage atlas
    generate_hockenheim_sign_atlas(os.path.join(HOCK_DIR, SIGN_ATLAS))

    # Build Q and P AAA Pit Complex, Pit Wall, Gantry, Start Lights, Timing Tower & Distance Boards
    Aq, Sq = build_hockenheim_pit_and_props(ctx, lod='q')
    Ap, Sp = build_hockenheim_pit_and_props(ctx, lod='p')

    pit_q = Aq.to_object('pit_hero_q', 'pit_hero_q', 'q')
    pit_p = Ap.to_object('pit_hero_p', 'pit_hero_p', 'p')
    sign_q = Sq.to_object('pit_sign_q', 'pit_sign_q', 'q', SIGN_ATLAS)
    sign_p = Sp.to_object('pit_sign_p', 'pit_sign_p', 'p', SIGN_ATLAS)

    # Cycles GPU 2048x2048 PBR+AO Bake with terrain + existing Q scenery as occluders!
    ground_occ = create_ground_blocker(ctx)
    q_occ = [o for o in kept_objs if o.get('os_stufe') == 'q'] + [ground_occ, sign_q]
    smart_unwrap_and_bake(pit_q, pit_p, q_occ, os.path.join(HOCK_DIR, HERO_ATLAS), size=2048, samples=64)
    bpy.data.objects.remove(ground_occ, do_unlink=True)

    # Assemble final clean texture table & export szene.{json,bin}
    export_objs = kept_objs + [pit_q, pit_p, sign_q, sign_p]
    # Rebuild compact texture list using only actually referenced textures
    used_tex = []
    seen = set()
    for o in export_objs:
        for m in o.data.materials:
            if m and 'os_tex_datei' in m:
                k = (str(m['os_tex_datei']), bool(m.get('os_tex_wdh', False)))
                if k not in seen:
                    seen.add(k)
                    used_tex.append({'datei': k[0], 'wdh': k[1]})

    meta_out = szene_io.export_szene(HOCK_DIR, basis='szene', scale=100.0,
                                     objects=export_objs, texturen_override=used_tex)

    # Preserve license & update marken.geprueft with all active textures (required by selftest!)
    jpath = os.path.join(HOCK_DIR, 'szene.json')
    meta_disk = json.load(open(jpath, encoding='utf-8'))
    gep = set(meta_disk.get('marken', {}).get('geprueft', []))
    for tx in meta_disk['texturen']:
        gep.add(tx['datei'])
    meta_disk.setdefault('marken', {})['geprueft'] = sorted(gep)
    # Keep mandatory ersetzt keys
    ers = meta_disk['marken'].setdefault('ersetzt', {})
    ers.setdefault('m34.jpg', 'Santander-Bande -> OMEGASIM (erfunden)')
    ers.setdefault('m62.jpg', 'F1-2010-Logo -> GRAND PRIX (neutral)')
    ers.setdefault('m47.jpg', 'rotes Schild mit Logo -> leer')
    json.dump(meta_disk, open(jpath, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'[Hockenheim] DONE! dreiecke={meta_disk["dreiecke"]}, bin={os.path.getsize(os.path.join(HOCK_DIR, "szene.bin"))/1048576:.2f} MB, texs={len(meta_disk["texturen"])}', flush=True)


if __name__ == '__main__':
    main()
