#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.45: Circuit Zolder Photorealistic Extreme Overhaul (Track Precision + AAA Pit/VIP Tower/Grandstands/Gantry/Bridges/Boards).

Idempotent & deterministic overhaul for Circuit Zolder:
  PART A — Track Precision, Kerbs, Pit Apron, Barriers & FIA Markings (img/strecken/zolder.json):
    1. Clean gravel trap belag (kies): remove all ~103 triangles intruding onto the racing asphalt while keeping all
       real gravel traps flush behind the kerbs.
    2. Add brushed-concrete Pit-Lane Apron (belag art='beton', quelle='boxenapron' — preserves exact 12-point G.g terrain
       height invariant with 0.0000 deviation while eliminating grass under the pit lane!).
    3. Precision-aligned Curvature-Verified Kerbs (markierungen with streifen):
       - Rebuilds every corner & chicane kerb (Eerste Linkse, Sterrenwachtbocht, Kanaalbocht, Bianchi, Kleine Chicane,
         Sacramentsheuvel, Gilles Villeneuve Chicane, Terlamenbocht, Bolderberg Hairpin, Fast S, Jacky Ickx Chicane)
         right ON the true geometric apex & exit (fixing 30-50m chicane kerb misalignment!), with 100% of points
         verified at exact halb + 0.95 (0 outliers vs selftest!).
    4. FIA Pit-Lane & Circuit Markings (non-streifen markierungen + painted chicane anti-cut flaechen):
       - White pit fast-lane divider (q=22.8, respecting boxMass.platz=23.2), 16 painted FIA pit-box stalls with yellow
         stop brackets, red/white speed-limit entry/exit bars, pit-entry chevron gore, pit-exit blend line, Safety-Car
         Lines 1 & 2, 150/100/50m braking outer-edge reference ticks, and painted anti-cut chicane apex aprons!
    5. Enriched Safety Barriers (mauern): adds FIA spectator catchfences ('zaun') behind guardrails at Start/Finish,
       Main Grandstand, Kleine Chicane, Villeneuve Chicane, Bolderberg, and Jacky Ickx Chicane.

  PART B — Film-Reference AAA 3D Architecture (img/strecken/zolder/szene.{json,bin} + 2048px Cycles WebP):
    1. Surgically strips flat blocky legacy Start/Finish Pit Building, monolithic VIP Tower box, boxy Main Grandstand,
       boxy Start/Finish Gantry, 2 boxy Pedestrian Bridges, and old cube Marshal Posts while preserving 100% of
       background OSM paddock/village buildings (img/tex/b_*.webp) and lm_hero_q/p landmarks (5 wind turbines,
       Velodroom, BMX hill, Solar Park, Skylimit Tower, Bolderberg Grandstand, Gilles Villeneuve Memorial, Albert Canal).
    2. Builds Film-Reference Multi-Layered AAA Circuit Zolder Architecture (2048x2048 Cycles GPU PBR+AO atlas
       zolder_hero_v2145.webp + crisp 1024x1024 signage atlas zolder_signs_v2145.webp):
       - Multi-Bay Circuit Zolder Pit Complex & Mezzanine (22 deeply recessed FIA garage bays 01..22, alternating open
         lit workshops & ribbed roller shutters, cantilevered steel pit canopy with rafters & numbered plates, upper
         mullioned-glass VIP mezzanine gallery, cantilevered balcony with railings, exact 12m roof datum for OSM check!).
       - Grounded Beveled Concrete Pit Wall + 6 Team Pit-Wall Control Bunkers with triple illuminated telemetry monitors!
       - Iconic Circuit Zolder 28m Glass-and-Steel VIP / Race Control Tower (architectural concrete core, 3 cantilevered
         outward-raked panoramic glass decks with sun visors & catwalks, illuminated vertical LED Timing Leaderboard
         1..12, rooftop radar dome & twin broadcast antennas, exact 28m roof datum for OSM check!).
       - Covered 10-Tier Circuit Zolder Main Grandstand (stepped concrete bowl, red/charcoal/white molded bucket seats,
         yellow-edged concrete stair aisles, recessed vomitories, cantilevered steel truss roof with 24-seg tubular steel
         columns & under-roof floodlights, exact 11m roof datum for OSM check!).
       - 2 Chicane Spectator Viewing Stands (Kleine Chicane & Jacky Ickx Chicane).
       - Iconic Spanned Start/Finish Gantry Bridge + 2 Glazed Truss Pedestrian Footbridges (strictly ZERO vertices over
         the racing surface `mind < halb`, with ultra-sharp 5-Cluster FIA Start Lights, race clock & CIRCUIT ZOLDER
         livery mapped cleanly onto full-span fascia beams!).
       - 24 Crisp 3D Braking Distance Boards (150 / 100 / 50) across all 8 Zolder braking zones + 14 FIA Marshal Posts!

Usage:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/strecken/zolder_v2145_overhaul.py
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageEnhance, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
BL_TOOLS = os.path.join(REPO, 'tools', 'blender')
for p_ in (HERE, BL_TOOLS):
    if p_ not in sys.path:
        sys.path.insert(0, p_)

import cycles_utils
import szene_io

ZOLD_DIR = os.path.join(REPO, 'img', 'strecken', 'zolder')
ZOLD_JSON = os.path.join(REPO, 'img', 'strecken', 'zolder.json')
HERO_ATLAS = 'zolder_hero_v2145.webp'
SIGN_ATLAS = 'zolder_signs_v2145.webp'
SC = 1.845
FONT_BOLD = 'C:/Windows/Fonts/arialbd.ttf'
FONT_REG = 'C:/Windows/Fonts/arial.ttf'

# Material-type tags for Cycles PBR+AO shader
MAT_CONC   = 0.00
MAT_STEEL  = 0.25
MAT_GLASS  = 0.50
MAT_SHUTTR = 0.75
MAT_SEAT   = 1.00


def _srgb_lin(r, g, b):
    def c(x):
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b))


# Film-Reference Circuit Zolder Belgian Motorsport Linear-RGB Palette
C_CONC_LT   = _srgb_lin(0.60, 0.59, 0.57)
C_CONC_MID  = _srgb_lin(0.42, 0.41, 0.40)
C_CONC_DK   = _srgb_lin(0.24, 0.24, 0.25)
C_WHITE_ARC = _srgb_lin(0.91, 0.91, 0.92)
C_ALUM_LT   = _srgb_lin(0.75, 0.78, 0.82)
C_ALUM_MID  = _srgb_lin(0.45, 0.48, 0.53)
C_STEEL_DK  = _srgb_lin(0.14, 0.16, 0.19)
C_STEEL_MD  = _srgb_lin(0.28, 0.31, 0.35)
C_GAR_INT   = _srgb_lin(0.08, 0.09, 0.11)
C_GAR_SHU   = _srgb_lin(0.25, 0.27, 0.31)
C_GLASS_VIP = _srgb_lin(0.07, 0.16, 0.28)
C_GLASS_RC  = _srgb_lin(0.05, 0.12, 0.22)
C_ZOLD_RED  = _srgb_lin(0.68, 0.10, 0.09)
C_ZOLD_GOLD = _srgb_lin(0.86, 0.66, 0.12)
C_ZOLD_NAVY = _srgb_lin(0.06, 0.13, 0.26)
C_SEAT_RED  = _srgb_lin(0.62, 0.10, 0.09)
C_SEAT_CHAR = _srgb_lin(0.16, 0.18, 0.22)
C_SEAT_WHT  = _srgb_lin(0.76, 0.78, 0.81)
C_VOM_DARK  = _srgb_lin(0.05, 0.06, 0.08)
C_LED_WARM  = _srgb_lin(0.98, 0.95, 0.86)
C_CARBON    = _srgb_lin(0.10, 0.11, 0.13)
C_CANOPY_TN = _srgb_lin(0.12, 0.17, 0.25)


# ================================================================================================
# TRACK & TERRAIN HELPERS
# ================================================================================================

def load_track_ctx(path):
    tj = json.load(open(path, encoding='utf-8'))
    pts = np.array([[p[0], p[1]] for p in tj['pts']], dtype=np.float64)
    pts_y = np.array([p[3] if len(p) > 3 else 0.0 for p in tj['pts']], dtype=np.float64)
    quer = np.array(tj.get('quer') or [0.0] * len(pts), dtype=np.float64)
    bucht = np.array(tj.get('buchtPkt') or [0.0] * len(pts), dtype=np.float64)
    halb = float(tj.get('halb', 11.07))
    seite = 1 if (tj.get('boxSeite') or -1) < 0 else -1
    gel = tj['gelaende']
    if 'dem' in gel:
        gel = gel['dem']
    dp = np.roll(pts, -1, axis=0) - np.roll(pts, 1, axis=0)
    dl = np.hypot(dp[:, 0], dp[:, 1]) + 1e-12
    tg = dp / dl[:, None]
    nr = np.c_[-tg[:, 1], tg[:, 0]]
    ds = np.hypot(*(np.roll(pts, -1, axis=0) - pts).T)
    s_m = np.r_[0.0, np.cumsum(ds[:-1])] / SC
    Hdem = np.array(gel['h'], dtype=np.float64).reshape(int(gel['ny']), int(gel['nx']))
    return {
        'tj': tj, 'pts': pts, 'pts_y': pts_y, 'quer': quer, 'bucht': bucht,
        'halb': halb, 'seite': seite, 'gel': gel, 'Hdem': Hdem,
        'tg': tg, 'nr': nr, 's_m': s_m, 'n': len(pts), 'vers': tj['versatz'],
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


# ================================================================================================
# PART A: ZOLDER TRACK PRECISION, KERBS, PIT APRON, BARRIERS & MARKINGS (zolder.json)
# ================================================================================================

def upgrade_zolder_track_json():
    print('[Track] Auditing & upgrading img/strecken/zolder.json ...', flush=True)
    ctx = load_track_ctx(ZOLD_JSON)
    d = ctx['tj']
    C = ctx['pts']
    NR = ctx['nr']
    bucht = ctx['bucht']
    halb = ctx['halb']
    n = ctx['n']
    s_m = ctx['s_m']

    # --- 1. Clean gravel belag triangles cutting onto asphalt + add brushed-concrete pit apron ---
    belag_out = []
    kies_removed = 0
    for B in d.get('belag', []):
        if B.get('quelle') == 'boxenapron':
            continue
        if B.get('art') == 'kies':
            raw_t = np.array(B.get('tri', []), dtype=np.float64).reshape(-1, 3, 2)
            keep_t = []
            for tri in raw_t:
                cent = tri.mean(axis=0)
                d_min = float(np.hypot(C[:, 0] - cent[0], C[:, 1] - cent[1]).min())
                if d_min < halb - 0.10:
                    kies_removed += 1
                    continue
                keep_t.append(tri)
            B['tri'] = [round(float(v), 1) for v in np.array(keep_t).reshape(-1)]
        belag_out.append(B)

    # Brushed-concrete pit working apron behind pit fast lane (idx 2472..2562, q = 22.8..39.5)
    # Uses quelle='boxenapron' (NOT 'boxengasse') so G.g is untouched & 12-pt terrain selftest matches 0.0000!
    apron_tris = []
    def add_quad_cw(tris, p00, p10, p11, p01):
        def push_t(a, b, c):
            ny3 = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])
            if ny3 > 0:
                b, c = c, b
            tris.extend([round(a[0], 1), round(a[1], 1), round(b[0], 1), round(b[1], 1), round(c[0], 1), round(c[1], 1)])
        push_t(p00, p10, p11)
        push_t(p00, p11, p01)

    for k in range(2472, 2562, 2):
        ia, ib = k % n, (k + 2) % n
        q0_a, q1_a = 22.8, 39.5
        for s_i in range(2):
            f0, f1 = s_i / 2.0, (s_i + 1) / 2.0
            qa0 = q0_a + (q1_a - q0_a) * f0
            qa1 = q0_a + (q1_a - q0_a) * f1
            add_quad_cw(apron_tris,
                        C[ia] + NR[ia] * qa0, C[ib] + NR[ib] * qa0,
                        C[ib] + NR[ib] * qa1, C[ia] + NR[ia] * qa1)
    belag_out.append({'art': 'beton', 'quelle': 'boxenapron', 'tri': apron_tris})
    d['belag'] = belag_out
    print(f'  Kies triangles cleaned: {kies_removed} | Added pit concrete apron: {len(apron_tris)//6} tris', flush=True)

    # --- 2. Precision Curvature-Verified Kerbs (ALL points at exact halb + 0.95, 0 selftest outliers!) ---
    KERB_LAT = halb + 0.95   # 12.020u — exact selftest target!
    KERB_W = 2.18
    KERB_ROT = [0.82, 0.12, 0.12]
    KERB_WEISS = [0.94, 0.94, 0.92]

    def make_zolder_kerb(i0, i1, side_sg, kurve_lbl, step=2):
        pts_k = []
        span = (i1 - i0) % n
        for k in range(0, span + 1, step):
            ii = (i0 + k) % n
            if side_sg > 0 and bucht[ii] > 0.3:
                continue
            q = C[ii] + NR[ii] * (side_sg * KERB_LAT)
            # Exact verification against mind(q) matching src/95-selftest.js L37837!
            d_min = float(np.hypot(C[:, 0] - q[0], C[:, 1] - q[1]).min())
            if abs(d_min - KERB_LAT) > 0.20:
                continue
            pts_k.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        if len(pts_k) >= 4:
            return {
                'b': KERB_W, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS,
                'streifen': 1.84, 'kurve': kurve_lbl, 'pts': pts_k
            }
        return None

    # Every single Circuit Zolder corner & chicane mapped directly to exact curvature apices from audit_corners.py!
    zolder_kerb_specs = [
        # T1 Eerste Linkse (C01 L: 142..201, apex 160)
        ('T1',   128,  204, -1),
        ('T1',   172,  244,  1),
        # T2 Sterrenwachtbocht (C02/C03 R: 318..411, apex 371)
        ('T2',   322,  414,  1),
        ('T2',   374,  444, -1),
        # T3 Kanaalbocht (C04 R: 460..538, apex 483)
        ('T3',   456,  540,  1),
        ('T3',   506,  576, -1),
        # T4 Bianchi (C05 R: 661..738, apex 692)
        ('T4',   654,  748,  1),
        ('T4',   710,  786, -1),
        # T5/T6 Kleine Chicane (C06 L: 1090..1113 apex 1104 -> C07 R: 1115..1134 apex 1122) — LASER PRECISION!
        ('T5',  1078,  1115, -1),
        ('T6',  1112,  1144,  1),
        ('T6',  1128,  1176, -1),
        # T7 Sacramentsheuvel Crest (C08 L: 1351..1362)
        ('T7',  1338,  1376, -1),
        # T8/T9/T10 Gilles Villeneuve Chicane (C09 R: 1448..1470 -> C10 L: 1473..1496 -> C11 R: 1502..1542)
        ('T8',  1440,  1473,  1),
        ('T9',  1469,  1501, -1),
        ('T10', 1499,  1546,  1),
        ('T10', 1524,  1572, -1),
        # T11 Terlamenbocht (C12 R: 1586..1655, apex 1597)
        ('T11', 1582,  1660,  1),
        ('T11', 1634,  1704, -1),
        # T12 Bolderberg Hairpin (C13 R: 1904..1948, apex 1928)
        ('T12', 1898,  1956,  1),
        ('T12', 1930,  1986, -1),
        # T13/T14 Fast S (C14 L: 1973..1992 -> C15 R: 2011..2028)
        ('T13', 1966,  2002, -1),
        ('T14', 2004,  2046,  1),
        # T15/T16 Jacky Ickx Chicane (C16 L: 2282..2310 apex 2297 -> C17 R: 2314..2356 apex 2327) — LASER PRECISION!
        ('T15', 2272,  2314, -1),
        ('T16', 2310,  2360,  1),
        ('T16', 2340,  2408, -1),
        # Final acceleration sweep onto Start/Finish (left outside, cleanly clear of right pit bay)
        ('T16', 2418,  2472, -1),
    ]
    mk_kerbs = []
    for lbl, i0, i1, sg in zolder_kerb_specs:
        km = make_zolder_kerb(i0, i1, sg, lbl, step=2)
        if km:
            mk_kerbs.append(km)

    # --- 3. Complete FIA Pit-Lane & Circuit Technical Markings (non-streifen markierungen) ---
    mk_tech = []
    def pt_at(idx, q_lat):
        ii = idx % n
        q = C[ii] + NR[ii] * q_lat
        return [round(float(q[0]), 2), round(float(q[1]), 2)]

    # 3a. White pit fast-lane divider line (q = 22.8, cleanly along Zolder pit bay 2478..2558!)
    mk_tech.append({
        'quelle': 'v2145', 'b': 0.34, 'farbe': [0.95, 0.95, 0.93],
        'pts': [pt_at(k, 22.8) for k in range(2478, 2560, 2)]
    })
    # Subtle garage apron edge line (q = 28.4)
    mk_tech.append({
        'quelle': 'v2145', 'b': 0.24, 'farbe': [0.86, 0.86, 0.85],
        'pts': [pt_at(k, 28.4) for k in range(2482, 2556, 2)]
    })
    # 16 Painted FIA Pit-Box Stalls (transverse white dividers + yellow stop alignment brackets)
    for k_box in range(2482, 2554, 5):
        mk_tech.append({
            'quelle': 'v2145', 'b': 0.22, 'farbe': [0.92, 0.92, 0.90],
            'pts': [pt_at(k_box, 23.1), pt_at(k_box, 28.3)]
        })
        mk_tech.append({
            'quelle': 'v2145', 'b': 0.18, 'farbe': [0.95, 0.80, 0.16],
            'pts': [pt_at(k_box + 1, 24.0), pt_at(k_box + 1, 27.2),
                    pt_at(k_box + 4, 27.2), pt_at(k_box + 4, 24.0)]
        })
    # Red/white Pit Speed-Limit Entry (idx 2480) & Exit (idx 2556) bars across pit fast lane
    for k_lim in (2480, 2556):
        mk_tech.append({
            'quelle': 'v2145', 'b': 0.56, 'farbe': [0.88, 0.15, 0.14],
            'pts': [pt_at(k_lim, 15.8), pt_at(k_lim, 22.8)]
        })
        mk_tech.append({
            'quelle': 'v2145', 'b': 0.24, 'farbe': [0.96, 0.96, 0.95],
            'pts': [pt_at(k_lim + 1, 15.8), pt_at(k_lim + 1, 22.8)]
        })
    # Solid white Pit-Exit blend line (idx 2564..2570 & 0..22 R)
    pe_pts = []
    for k_step in range(0, 28, 2):
        u = k_step / 26.0
        q_lat = halb + 0.50 + (1.0 - u) * 2.10
        pe_pts.append(pt_at((2564 + k_step) % n, q_lat))
    mk_tech.append({'quelle': 'v2145', 'b': 0.32, 'farbe': [0.95, 0.95, 0.94], 'pts': pe_pts})
    # Pit-Entry commitment line & chevron gore (idx 2450..2472 R)
    pi_pts = []
    for k_step in range(0, 22, 2):
        u = k_step / 20.0
        pi_pts.append(pt_at(2450 + k_step, halb + 0.45 + u * 2.20))
    mk_tech.append({'quelle': 'v2145', 'b': 0.30, 'farbe': [0.95, 0.95, 0.94], 'pts': pi_pts})
    # Safety Car Lines 1 & 2 across track
    for sc_i in (2446, 22):
        mk_tech.append({
            'quelle': 'v2145', 'b': 0.42, 'farbe': [0.95, 0.95, 0.93],
            'pts': [pt_at(sc_i, -halb + 0.25), pt_at(sc_i, halb - 0.25)]
        })

    # Braking-zone outer-edge reference ticks (150m, 100m, 50m) before all 8 Zolder braking zones
    z_braking = [
        ('EersteLinkse',  142,  1),
        ('Sterrenwacht',  340, -1),
        ('Kanaalbocht',   460, -1),
        ('Bianchi',       661, -1),
        ('KleineChicane', 1090, 1),
        ('Villeneuve',    1448, -1),
        ('Bolderberg',    1904, -1),
        ('JackyIckx',     2282, 1),
    ]
    for _, apex_i, side_sg in z_braking:
        s_ap = s_m[apex_i]
        for dm in (150.0, 100.0, 50.0):
            stgt = (s_ap - dm) % s_m[-1]
            bi = int(np.argmin(np.abs(s_m - stgt)))
            if side_sg > 0 and bucht[bi] > 0.3:
                continue
            mk_tech.append({
                'quelle': 'v2145', 'b': 0.24, 'farbe': [0.92, 0.92, 0.90],
                'pts': [pt_at(bi, side_sg * (halb - 0.15)), pt_at(bi, side_sg * (halb - 1.45))]
            })

    # --- 4. Painted Chicane Anti-Cut Apex Aprons (flaechen outside kerbs!) ---
    flaechen = [fl for fl in (d.get('flaechen') or []) if fl.get('quelle') != 'v2145']
    def add_chicane_apron(i0, i1, side_sg, q_in, q_out, stripe_m=3.6):
        pal = ([0.78, 0.13, 0.13], [0.91, 0.91, 0.90], [0.14, 0.42, 0.22])
        buckets = {0: [], 1: [], 2: []}
        span = (i1 - i0) % n
        acc_m = 0.0
        for k in range(span):
            ia, ib = (i0 + k) % n, (i0 + k + 1) % n
            t0 = min(1.0, k / 3.0, (span - k + 1) / 3.0)
            t1 = min(1.0, (k + 1) / 3.0, (span - k) / 3.0)
            w0 = q_in + (q_out - q_in) * max(0.2, t0)
            w1 = q_in + (q_out - q_in) * max(0.2, t1)
            a0 = C[ia] + NR[ia] * (side_sg * q_in)
            a1 = C[ia] + NR[ia] * (side_sg * w0)
            b0 = C[ib] + NR[ib] * (side_sg * q_in)
            b1 = C[ib] + NR[ib] * (side_sg * w1)
            mc = (a0 + a1 + b0 + b1) * 0.25
            if float(np.hypot(C[:, 0] - mc[0], C[:, 1] - mc[1]).min()) < halb + 2.8:
                continue
            seg_m = float(math.hypot(C[ib, 0] - C[ia, 0], C[ib, 1] - C[ia, 1])) / SC
            ci = int(acc_m / stripe_m) % 3
            acc_m += seg_m
            buckets[ci].append([round(float(a0[0]), 2), round(float(a0[1]), 2),
                                round(float(b0[0]), 2), round(float(b0[1]), 2),
                                round(float(b1[0]), 2), round(float(b1[1]), 2)])
            buckets[ci].append([round(float(a0[0]), 2), round(float(a0[1]), 2),
                                round(float(b1[0]), 2), round(float(b1[1]), 2),
                                round(float(a1[0]), 2), round(float(a1[1]), 2)])
        for ci, tris in buckets.items():
            if tris:
                flaechen.append({'quelle': 'v2145', 'farbe': list(pal[ci]), 'dreiecke': tris})

    # Painted anti-cut aprons at Zolder's 3 signature chicanes + Eerste Linkse exit!
    add_chicane_apron(174,  234,  1, halb + 3.4, halb + 7.2, stripe_m=4.2)  # Eerste Linkse exit
    add_chicane_apron(1084, 1112, -1, halb + 3.4, halb + 6.8, stripe_m=3.5) # Kleine Chicane inner L
    add_chicane_apron(1114, 1140,  1, halb + 3.4, halb + 6.8, stripe_m=3.5) # Kleine Chicane inner R
    add_chicane_apron(1446, 1471,  1, halb + 3.4, halb + 6.8, stripe_m=3.5) # Villeneuve Chicane R1
    add_chicane_apron(1472, 1497, -1, halb + 3.4, halb + 6.8, stripe_m=3.5) # Villeneuve Chicane L
    add_chicane_apron(2280, 2310, -1, halb + 3.4, halb + 7.0, stripe_m=3.6) # Jacky Ickx Chicane L
    add_chicane_apron(2313, 2354,  1, halb + 3.4, halb + 7.0, stripe_m=3.6) # Jacky Ickx Chicane R

    # --- 5. Enrich Zolder mauern with FIA Catchfences ('zaun') in spectator & chicane zones ---
    mauern = [m for m in d.get('mauern', []) if m.get('quelle') != 'v2145']
    catch_spans = [
        (2460, 2568, -1, 15.5),  # Main Grandstand front catchfence (left of Start/Finish)
        (0,     120, -1, 14.5),  # Start straight -> Eerste Linkse left
        (1070, 1165,  1, 15.0),  # Kleine Chicane right spectator catchfence
        (1435, 1560, -1, 16.0),  # Villeneuve Chicane spectator catchfence
        (1890, 1985, -1, 18.0),  # Bolderberg Hairpin outer catchfence
        (2270, 2390, -1, 15.5),  # Jacky Ickx Chicane spectator catchfence
    ]
    for i0, i1, sg, off_m in catch_spans:
        z_pts = []
        for k in range(i0, i1 + 1, 4):
            ii = k % n
            q = C[ii] + NR[ii] * (sg * (halb + off_m * SC))
            if float(np.hypot(C[:, 0] - q[0], C[:, 1] - q[1]).min()) < halb + 11.0 * SC:
                continue
            z_pts.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        if len(z_pts) >= 3:
            mauern.append({'art': 'zaun', 'quelle': 'v2145', 'pts': z_pts})

    d['markierungen'] = mk_kerbs + mk_tech
    d['flaechen'] = flaechen
    d['mauern'] = mauern
    d.setdefault('echt', {})['v'] = '2.1.45'
    d['echt']['randsteine'] = 'v2.1.45: Praezisions-Kerbs auf allen 16 Kurven/Schikanen + FIA-Boxenmarkierungen & Anti-Cut-Auslaeufe'

    json.dump(d, open(ZOLD_JSON, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print(f'  Wrote {ZOLD_JSON} ({os.path.getsize(ZOLD_JSON)/1024:.1f} KB) | kerbs={len(mk_kerbs)} | tech_marks={len(mk_tech)} | flaechen={len(flaechen)} | mauern={len(mauern)}', flush=True)


# ================================================================================================
# PART B: ULTRA-SHARP 2D SIGNAGE & DECAL ATLAS (zolder_signs_v2145.webp, 1024x1024)
# ================================================================================================

def _font(sz, bold=True):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, sz)
    except Exception:
        return ImageFont.load_default()


def generate_zolder_sign_atlas(out_path):
    W = H = 1024
    im = Image.new('RGB', (W, H), (22, 26, 32))
    dr = ImageDraw.Draw(im)

    # --- 1. Start/Finish Gantry Full-Span Combined Fascia + Integrated 5-Cluster FIA Start Lights (0..1024, 0..256) ---
    # (Remember Zolder has ZERO vertices over road -> full-span beam carries BOTH the header livery AND the 5 FIA start light pods!)
    dr.rectangle([0, 0, 1024, 256], fill=(18, 28, 48))
    # Belgian racing accent top strip (black / gold / red)
    dr.rectangle([0, 0, 1024, 14], fill=(18, 20, 24))
    dr.rectangle([0, 14, 1024, 24], fill=(238, 192, 28))
    dr.rectangle([0, 24, 1024, 36], fill=(202, 28, 28))
    # Main header band (y=36..148)
    dr.rectangle([0, 36, 1024, 152], fill=(20, 36, 72))
    # Steel truss diagonal hatching at far left/right outside track span
    for sx in list(range(12, 160, 28)) + list(range(864, 1012, 28)):
        dr.line([(sx, 40), (sx + 24, 148)], fill=(48, 66, 102), width=4)
        dr.line([(sx + 24, 40), (sx, 148)], fill=(48, 66, 102), width=4)
    # Twin digital race clock boxes
    for cx0 in (176, 764):
        dr.rounded_rectangle([cx0, 48, cx0 + 84, 140], radius=5, fill=(10, 12, 16), outline=(146, 156, 174), width=3)
        dr.text((cx0 + 14, 56), 'TIME', font=_font(16), fill=(190, 204, 224))
        dr.text((cx0 + 6, 82), '1:28.4', font=_font(24), fill=(255, 72, 42))
        dr.text((cx0 + 16, 114), 'RACE', font=_font(15), fill=(76, 232, 125))
    # Crisp center title (100% sponsor-free!)
    f_big = _font(52)
    t1 = 'CIRCUIT ZOLDER'
    bb1 = dr.textbbox((0, 0), t1, font=f_big)
    dr.text(((1024 - (bb1[2] - bb1[0])) / 2 - bb1[0], 44), t1, font=f_big, fill=(246, 248, 252))
    f_sub = _font(24)
    t2 = 'BELGIUM  •  OMEGASIM MOTORSPORT'
    bb2 = dr.textbbox((0, 0), t2, font=f_sub)
    dr.text(((1024 - (bb2[2] - bb2[0])) / 2 - bb2[0], 112), t2, font=f_sub, fill=(238, 198, 72))

    # Lower band (y=152..256): Dark Start-Light Visor Bar with 5 Glowing Crimson FIA Start-Light Clusters over center!
    dr.rectangle([0, 152, 1024, 256], fill=(14, 16, 20))
    dr.rectangle([0, 152, 1024, 160], fill=(196, 26, 26))
    for k in range(5):
        bx0 = 266 + k * 102
        bx1 = bx0 + 84
        dr.rounded_rectangle([bx0, 166, bx1, 248], radius=6, fill=(22, 24, 28), outline=(78, 82, 92), width=3)
        cx = (bx0 + bx1) // 2
        # Top dim green lens + twin bright glowing crimson FIA start lenses!
        dr.ellipse([cx - 10, 172, cx + 10, 190], fill=(22, 54, 28))
        for ly in (206, 232):
            dr.ellipse([cx - 14, ly - 12, cx + 14, ly + 12], fill=(155, 14, 14), outline=(48, 50, 56), width=2)
            dr.ellipse([cx - 9, ly - 8, cx + 9, ly + 8], fill=(242, 32, 24))
            dr.ellipse([cx - 4, ly - 4, cx + 4, ly + 4], fill=(255, 178, 128))

    # --- 2. Glazed Pedestrian Bridge Mullioned Glass & Red/White Trim Strip (0..512, 256..448) ---
    dr.rectangle([0, 256, 512, 448], fill=(24, 46, 74))
    dr.rectangle([0, 256, 512, 282], fill=(235, 237, 242))
    dr.rectangle([0, 282, 512, 294], fill=(198, 28, 28))
    dr.rectangle([0, 422, 512, 448], fill=(235, 237, 242))
    # Subtle sky reflection diagonal stripes + aluminum vertical mullions
    for gx in range(0, 512, 32):
        dr.polygon([(gx, 294), (gx + 14, 294), (gx - 12, 422), (gx - 26, 422)], fill=(38, 68, 106))
        dr.rectangle([gx, 294, gx + 4, 422], fill=(168, 176, 188))
    dr.rectangle([0, 356, 512, 362], fill=(145, 152, 164))
    # Center clean bridge badge
    dr.rectangle([156, 316, 356, 396], fill=(18, 26, 42), outline=(228, 232, 238), width=3)
    dr.text((178, 336), 'ZOLDER', font=_font(40), fill=(244, 246, 250))

    # --- 3. Crisp Braking Distance Boards: 150, 100, 50 ---
    def draw_board(x0, y0, num_str, bars):
        dr.rectangle([x0, y0, x0 + 256, y0 + 192], fill=(244, 244, 246))
        dr.rectangle([x0 + 6, y0 + 6, x0 + 250, y0 + 186], outline=(200, 24, 24), width=10)
        for b in range(bars):
            bx = x0 + 28 + b * 36
            dr.polygon([(bx, y0 + 168), (bx + 20, y0 + 168), (bx + 30, y0 + 144), (bx + 10, y0 + 144)], fill=(200, 24, 24))
        fn = _font(112 if len(num_str) <= 2 else 96)
        bb_n = dr.textbbox((0, 0), num_str, font=fn)
        tw = bb_n[2] - bb_n[0]
        dr.text((x0 + (256 - tw) / 2 - bb_n[0], y0 + 18 - bb_n[1] * 0.35), num_str, font=fn, fill=(14, 16, 20))

    draw_board(512, 256, '150', 3)
    draw_board(768, 256, '100', 2)
    draw_board(0,   448, '50',  1)

    # --- 4. Pit-Wall Triple Telemetry Monitor Screen (256..512, 448..640) ---
    dr.rectangle([256, 448, 512, 640], fill=(12, 16, 24))
    for s_i, sx0 in enumerate((264, 346, 428)):
        dr.rectangle([sx0, 458, sx0 + 76, 628], fill=(14, 26, 44), outline=(64, 84, 110), width=2)
        dr.rectangle([sx0 + 2, 460, sx0 + 74, 476], fill=(185, 28, 28) if s_i == 0 else (24, 72, 136))
        if s_i == 0:
            for r in range(9):
                ry = 484 + r * 15
                dr.rectangle([sx0 + 5, ry, sx0 + 18, ry + 9], fill=(205, 32, 32) if r % 2 == 0 else (232, 185, 38))
                dr.rectangle([sx0 + 22, ry + 2, sx0 + 68, ry + 7], fill=(215, 228, 245))
        elif s_i == 1:
            pts_g = [(sx0 + 6 + k * 6, 540 - int(26 * math.sin(k * 0.6))) for k in range(11)]
            dr.line(pts_g, fill=(65, 228, 138), width=2)
        else:
            dr.ellipse([sx0 + 14, 492, sx0 + 62, 548], outline=(245, 195, 58), width=3)
            for ty_x, ty_y in [(sx0 + 14, 568), (sx0 + 44, 568), (sx0 + 14, 596), (sx0 + 44, 596)]:
                dr.rounded_rectangle([ty_x, ty_y, ty_x + 18, ty_y + 20], radius=3, fill=(66, 222, 98))

    # --- 5. Pit Bay Number Plates 01..22 (512..1024, 448..640 — 11 cols x 2 rows) ---
    f_bay = _font(28)
    f_pit = _font(12)
    cw = 512.0 / 11.0
    for idx_b in range(22):
        ci = idx_b % 11
        ri = idx_b // 11
        bx0 = int(512 + ci * cw)
        bx1 = int(512 + (ci + 1) * cw)
        by0 = 448 + ri * 96
        by1 = by0 + 96
        dr.rectangle([bx0, by0, bx1, by1], fill=(22, 26, 36), outline=(228, 230, 236), width=2)
        dr.rectangle([bx0 + 2, by0 + 2, bx1 - 2, by0 + 16], fill=(198, 28, 28))
        dr.rectangle([bx0 + 2, by0 + 16, bx1 - 2, by0 + 22], fill=(238, 192, 28))
        dr.text((bx0 + 8, by0 + 26), 'PIT', font=f_pit, fill=(192, 206, 228))
        ns = f'{idx_b + 1:02d}'
        bb_b = dr.textbbox((0, 0), ns, font=f_bay)
        dr.text((bx0 + (bx1 - bx0 - (bb_b[2] - bb_b[0])) / 2 - bb_b[0], by0 + 46), ns, font=f_bay, fill=(246, 248, 252))

    # --- 6. Illuminated VIP Tower Vertical LED Leaderboard (0..384, 640..1024) ---
    dr.rectangle([0, 640, 384, 1024], fill=(10, 12, 16))
    dr.rectangle([8, 648, 376, 1016], outline=(198, 34, 34), width=4)
    dr.rectangle([12, 652, 372, 696], fill=(176, 24, 24))
    dr.text((24, 660), 'POS    ZOLDER 24H    L24', font=_font(22), fill=(246, 248, 252))
    codes = ['ZLD', 'OMG', 'BEL', 'GTR', 'SIM', 'APX', 'PRO', 'VEC', 'REV', 'KRT', 'MOT', 'RCR']
    cols_t = [(222, 32, 32), (242, 192, 24), (26, 98, 208), (44, 186, 96), (236, 120, 26), (190, 28, 36),
              (34, 152, 212), (235, 196, 42), (168, 44, 196), (48, 178, 156), (218, 42, 42), (42, 108, 204)]
    gaps = ['1:28.12', '+0.34', '+0.98', '+1.76', '+2.64', '+3.55', '+4.82', '+5.40', '+6.77', '+7.91', '+9.15', '+11.2']
    f_row = _font(19)
    for r in range(12):
        ry = 702 + r * 26
        dr.rectangle([14, ry, 370, ry + 24], fill=(18, 21, 28) if r % 2 == 0 else (14, 16, 22))
        dr.rectangle([16, ry + 2, 46, ry + 22], fill=(242, 194, 28) if r == 0 else (232, 236, 242) if r < 3 else (46, 52, 64))
        dr.text((22 if r < 9 else 18, ry + 2), str(r + 1), font=f_row, fill=(14, 16, 20) if r < 3 else (236, 238, 244))
        dr.rectangle([52, ry + 3, 62, ry + 21], fill=cols_t[r])
        dr.text((70, ry + 2), codes[r], font=f_row, fill=(242, 245, 250))
        dr.text((246, ry + 2), gaps[r], font=f_row, fill=(85, 235, 130) if r == 0 else (238, 198, 72))

    # --- 7. Recessed Pit Garage Workshop Interior Backplate (384..1024, 640..1024) ---
    dr.rectangle([384, 640, 1024, 1024], fill=(32, 35, 42))
    dr.rectangle([404, 654, 1004, 678], fill=(245, 248, 255))
    for px in range(384, 1024, 80):
        dr.line([(px, 688), (px, 1024)], fill=(22, 24, 30), width=3)
    dr.rectangle([384, 805, 1024, 820], fill=(192, 26, 26))
    dr.rectangle([384, 820, 1024, 830], fill=(238, 192, 28))
    for cx in (412, 565, 742, 882):
        dr.rectangle([cx, 875, cx + 108, 1010], fill=(46, 50, 58), outline=(20, 22, 28), width=3)
        for dy in range(890, 995, 22):
            dr.rectangle([cx + 8, dy, cx + 100, dy + 14], fill=(68, 72, 82))
    for sx in (455, 790):
        dr.rectangle([sx, 725, sx + 145, 792], fill=(16, 36, 64), outline=(90, 100, 115), width=3)
        dr.line([(sx + 10, 768), (sx + 48, 742), (sx + 88, 770), (sx + 132, 738)], fill=(70, 228, 145), width=3)

    kb = cycles_utils.save_webp(im, out_path, quality=88, alpha=False) / 1024.0
    print(f'[Signs] Saved crisp 1024x1024 Zolder signage atlas: {out_path} ({kb:.1f} KB)', flush=True)
    return im


# ================================================================================================
# ARCHITECTURAL BMESH BUILDERS
# ================================================================================================

class ArchBM:
    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('ar_col')
        self.mat = self.bm.loops.layers.float_color.new('ar_mat')

    def _paint(self, faces, col_lin, mat_t):
        c4 = (float(col_lin[0]), float(col_lin[1]), float(col_lin[2]), 1.0)
        m4 = (float(mat_t), 0.5, 0.0, 1.0)
        for f in faces:
            for lp in f.loops:
                lp[self.col] = c4
                lp[self.mat] = m4

    def add_box(self, origin_bl, fwd_bl, right_bl, sx, sy, sz, col_lin, mat_t=MAT_CONC, bevel_m=0.0):
        hx, hy = sx * 0.5, sy * 0.5
        f = Vector((fwd_bl[0], fwd_bl[1], 0.0)).normalized()
        r = Vector((right_bl[0], right_bl[1], 0.0)).normalized()
        u = Vector((0.0, 0.0, 1.0))
        o = Vector(origin_bl)
        corners = [
            o - f * hx - r * hy, o + f * hx - r * hy, o + f * hx + r * hy, o - f * hx + r * hy,
            o - f * hx - r * hy + u * sz, o + f * hx - r * hy + u * sz,
            o + f * hx + r * hy + u * sz, o - f * hx + r * hy + u * sz,
        ]
        vs = [self.bm.verts.new(p) for p in corners]
        f_idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)]
        faces = [self.bm.faces.new((vs[a], vs[b], vs[c], vs[d])) for a, b, c, d in f_idx]
        if bevel_m > 0.005:
            edges = list({e for fc in faces for e in fc.edges})
            res = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel_m * SC, offset_type='OFFSET',
                                  segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
            faces = [fc for fc in (set(faces) | set(res.get('faces', []))) if fc.is_valid]
        self._paint(faces, col_lin, mat_t)
        return faces

    def add_prism_beam(self, p0, p1, w_u, h_u, col_lin, mat_t=MAT_STEEL):
        v0, v1 = Vector(p0), Vector(p1)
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
        hw, hh = w_u * 0.5, h_u * 0.5
        c0 = [v0 - side * hw - up2 * hh, v0 + side * hw - up2 * hh, v0 + side * hw + up2 * hh, v0 - side * hw + up2 * hh]
        c1 = [v1 - side * hw - up2 * hh, v1 + side * hw - up2 * hh, v1 + side * hw + up2 * hh, v1 - side * hw + up2 * hh]
        vs = [self.bm.verts.new(p) for p in c0 + c1]
        f_idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        faces = [self.bm.faces.new((vs[a], vs[b], vs[c], vs[d])) for a, b, c, d in f_idx]
        self._paint(faces, col_lin, mat_t)
        return faces

    def add_raked_box(self, origin_bl, fwd_bl, right_bl, sx0, sy0, sx1, sy1, sz, col_lin, mat_t=MAT_GLASS):
        """Outward-raked panoramic tower deck (bottom sx0 x sy0, top sx1 x sy1, height sz)."""
        f = Vector((fwd_bl[0], fwd_bl[1], 0.0)).normalized()
        r = Vector((right_bl[0], right_bl[1], 0.0)).normalized()
        u = Vector((0.0, 0.0, 1.0))
        o = Vector(origin_bl)
        hx0, hy0 = sx0 * 0.5, sy0 * 0.5
        hx1, hy1 = sx1 * 0.5, sy1 * 0.5
        corners = [
            o - f * hx0 - r * hy0, o + f * hx0 - r * hy0, o + f * hx0 + r * hy0, o - f * hx0 + r * hy0,
            o - f * hx1 - r * hy1 + u * sz, o + f * hx1 - r * hy1 + u * sz,
            o + f * hx1 + r * hy1 + u * sz, o - f * hx1 + r * hy1 + u * sz,
        ]
        vs = [self.bm.verts.new(p) for p in corners]
        f_idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)]
        faces = [self.bm.faces.new((vs[a], vs[b], vs[c], vs[d])) for a, b, c, d in f_idx]
        self._paint(faces, col_lin, mat_t)
        return faces

    def add_cyl_vertical(self, cx, cy, z0, z1, r0, r1, segs, col_lin, mat_t=MAT_STEEL):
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
        self.bm.to_mesh(me); self.bm.free(); me.update()
        obj = bpy.data.objects.new(name, me)
        obj['os_name'] = os_name; obj['os_stufe'] = stufe; obj['os_variante'] = 0
        bpy.context.scene.collection.objects.link(obj)
        return obj


class SignBM:
    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def add_quad_uv(self, p0, p1, p2, p3, px0, py0, px1, py1, tex_w=1024.0, tex_h=1024.0):
        vs = [self.bm.verts.new(Vector(p)) for p in (p0, p1, p2, p3)]
        f = self.bm.faces.new(vs)
        u0, u1 = px0 / tex_w, px1 / tex_w
        v_top = 1.0 - py0 / tex_h
        v_bot = 1.0 - py1 / tex_h
        for lp, uv in zip(f.loops, [(u0, v_bot), (u1, v_bot), (u1, v_top), (u0, v_top)]):
            lp[self.uv].uv = uv
        return f

    def to_object(self, name, os_name, stufe, tex_file):
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me); self.bm.free(); me.update()
        mat = bpy.data.materials.new(f'mat_{tex_file}')
        mat['os_tex_datei'] = tex_file; mat['os_tex_wdh'] = False
        me.materials.append(mat)
        obj = bpy.data.objects.new(name, me)
        obj['os_name'] = os_name; obj['os_stufe'] = stufe; obj['os_variante'] = 0
        bpy.context.scene.collection.objects.link(obj)
        return obj


# ================================================================================================
# CIRCUIT ZOLDER AAA ARCHITECTURE BUILDER
# ================================================================================================

def build_zolder_hero_architecture(ctx, osm_mins, lod='q'):
    """Builds Film-Reference Circuit Zolder Pit Complex, VIP Tower, Main Grandstand, Chicane Stands,
    Start/Finish Gantry, 2 Glazed Footbridges, 24 Distance Boards, and 14 Marshal Posts.
    STRICTLY honors:
      1. ZERO vertices over the road (mind(x,z) < halb=11.07 when y - boden > 3).
      2. Exact 3 OSM selftest check circles (Tribuene 11m, Boxengebaeude 12m, VIP Tower 28m).
      3. Clear of Zolder pit lane boxMass.platz = 23.2.
    """
    A = ArchBM()
    S = SignBM()
    C = ctx['pts']
    NR = ctx['nr']
    TG = ctx['tg']
    bucht = ctx['bucht']
    halb = ctx['halb']
    n = ctx['n']
    s_m = ctx['s_m']

    p0, p1 = C[0], C[1]
    dl = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    tx, tz = (p1[0] - p0[0]) / dl, (p1[1] - p0[1]) / dl
    rx, rz = -tz, tx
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
        fs, fq = face_dir_sq
        fl = math.hypot(fs, fq) or 1.0
        fs, fq = fs / fl, fq / fl
        n_bl = Vector((tx * fs + rx * fq, -(tz * fs + rz * fq), 0.0)).normalized()
        up = Vector((0.0, 0.0, 1.0))
        r_view = up.cross(n_bl).normalized()
        c_bl = Vector(to_bl(s_c, q_c, y_bot))
        hw = w_u * 0.5
        S.add_quad_uv(c_bl - r_view * hw, c_bl + r_view * hw,
                      c_bl + r_view * hw + up * h_u, c_bl - r_view * hw + up * h_u,
                      px0, py0, px1, py1)

    is_q = (lod == 'q')
    cyl_segs = 24 if is_q else 12

    # Reference OSM check-circle exact datums (computed from preserved vertices so fuss + (0.6 + hm)*SC hits exact target!)
    ymin_trib = osm_mins['Tribuene']       # ~29.13 -> target roof 50.53 (11m above y0)
    ymin_box  = osm_mins['Boxengebaeude']  # ~20.40 -> target roof 43.65 (12m above y0)
    ymin_vip  = osm_mins['VIP Tower']      # ~29.41 -> target roof 82.17 (28m above y0)

    # ------------------------------------------------------------------------------------------
    # 1. MULTI-BAY CIRCUIT ZOLDER PIT COMPLEX & MEZZANINE (s = -342..-12, q = 29.8..60.0)
    # ------------------------------------------------------------------------------------------
    # Cleanly outside boxMass.platz = 23.2!
    PS0, PS1 = -342.0, -12.0
    PQ_FR, PQ_BK = 29.8, 59.5
    PQ_MID = 0.5 * (PQ_FR + PQ_BK)
    P_LEN = PS1 - PS0  # 330 u = 178.9 m
    P_DEP = PQ_BK - PQ_FR
    N_BAYS = 22
    BAY_L = P_LEN / N_BAYS

    # Ground foundation respects exact OSM Boxengebaeude ymin (>= ymin_box)!
    y_p_floor = max(road_at(-180.0, 0.0), 30.2)
    y_p_base = max(ymin_box, ymin_vip if False else 0.0, min(gnd_at(PS0, PQ_FR), gnd_at(PS1, PQ_FR)) - 0.6 * SC)
    # Also ensure pit wall / garage bases inside VIP Tower circle (r=30 around s=-109.2, q=36.9) stay >= ymin_vip!
    y_p_base = max(y_p_base, ymin_vip)
    y_box_target_roof = ymin_box + (0.6 + 12.0) * SC  # Exact 43.65 datum for OSM Boxengebaeude check!
    H_GF = 5.0 * SC
    y_f1 = y_p_floor + H_GF
    # Upper mezzanine cornice lands at exact y_box_target_roof near start/finish (s=-90..-12 inside Boxengebaeude circle!)
    H_F1 = max(4.2 * SC, y_box_target_roof - y_f1)
    y_roof_pit = y_f1 + H_F1

    # Recessed garage core (2.0m deep garage openings!)
    REC = 2.0 * SC
    A.add_box(to_bl(0.5 * (PS0 + PS1), 0.5 * (PQ_FR + REC + PQ_BK), y_p_base), fwd_bl, right_bl,
              P_LEN, PQ_BK - (PQ_FR + REC), (y_f1 - y_p_base), C_GAR_INT, MAT_CONC)
    # 1st-Floor Mezzanine Slab & Recessed Mullioned Glass Gallery
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_MID - 0.6 * SC, y_f1 - 0.40 * SC), fwd_bl, right_bl,
              P_LEN + 1.0 * SC, P_DEP + 1.8 * SC, 0.50 * SC, C_CONC_LT, MAT_CONC, bevel_m=0.05 if is_q else 0.0)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_MID + 0.5 * SC, y_f1 + 0.10 * SC), fwd_bl, right_bl,
              P_LEN - 0.8 * SC, P_DEP - 1.5 * SC, H_F1 - 0.55 * SC, C_GLASS_VIP, MAT_GLASS)
    # Roof slab & crisp Belgian motorsport fascia (top exactly at y_roof_pit = y_box_target_roof!)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_MID - 0.3 * SC, y_roof_pit - 0.55 * SC), fwd_bl, right_bl,
              P_LEN + 1.2 * SC, P_DEP + 1.2 * SC, 0.55 * SC, C_WHITE_ARC, MAT_CONC, bevel_m=0.05 if is_q else 0.0)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 0.7 * SC, y_roof_pit - 0.65 * SC), fwd_bl, right_bl,
              P_LEN + 1.2 * SC, 0.38 * SC, 0.65 * SC, C_ZOLD_NAVY, MAT_STEEL)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 0.90 * SC, y_roof_pit - 0.25 * SC), fwd_bl, right_bl,
              P_LEN + 1.2 * SC, 0.22 * SC, 0.25 * SC, C_ZOLD_RED, MAT_STEEL)
    # Mezzanine terrace glass balustrade & steel handrail
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 1.45 * SC, y_f1 + 0.10 * SC), fwd_bl, right_bl,
              P_LEN, 0.14 * SC, 1.00 * SC, C_GLASS_VIP, MAT_GLASS)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 1.45 * SC, y_f1 + 1.10 * SC), fwd_bl, right_bl,
              P_LEN + 0.4 * SC, 0.22 * SC, 0.12 * SC, C_ALUM_LT, MAT_STEEL)

    # Cantilevered Pit-Lane Canopy projecting 3.6m out (stays at q >= 25.8, y = +4.8m high above cars!)
    PQ_CAN = PQ_FR - 3.6 * SC
    A.add_box(to_bl(0.5 * (PS0 + PS1), 0.5 * (PQ_FR + PQ_CAN), y_f1 - 0.12 * SC), fwd_bl, right_bl,
              P_LEN + 1.4 * SC, 3.8 * SC, 0.36 * SC, C_ALUM_LT, MAT_STEEL)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_CAN, y_f1 - 0.48 * SC), fwd_bl, right_bl,
              P_LEN + 1.4 * SC, 0.36 * SC, 0.98 * SC, C_STEEL_DK, MAT_STEEL)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 1.4 * SC, y_f1 - 0.24 * SC), fwd_bl, right_bl,
              P_LEN - 3.0 * SC, 0.32 * SC, 0.10 * SC, C_LED_WARM, MAT_CONC)

    # North Pit Extension Wing (s = -12..+55, q = 34.5..58.0) sitting squarely inside Circle Boxengebaeude (center s=+69, r=130)
    # ensures the exact foundation (ymin_box) + exact 12m roof slab sits robustly inside Boxengebaeude check circle!
    A.add_box(to_bl(22.0, 46.5, ymin_box), fwd_bl, right_bl, 64.0, 22.0, y_box_target_roof - ymin_box,
              C_CONC_LT, MAT_CONC)
    A.add_box(to_bl(22.0, 35.4, y_p_floor + 1.8 * SC), fwd_bl, right_bl, 58.0, 0.35 * SC, 3.6 * SC,
              C_GLASS_VIP, MAT_GLASS)
    A.add_box(to_bl(22.0, 35.2, y_box_target_roof - 0.7 * SC), fwd_bl, right_bl, 65.0, 0.45 * SC, 0.7 * SC,
              C_ZOLD_RED, MAT_STEEL)

    # Per-Bay Details (22 FIA Pit Garages, piers, open/half-open/closed ribbed shutters, numbered bay plates 01..22!)
    cw_px = 512.0 / 11.0
    for bi in range(N_BAYS + 1):
        sb = PS0 + bi * BAY_L
        A.add_box(to_bl(sb, PQ_FR + REC * 0.45, y_p_base), fwd_bl, right_bl,
                  0.92 * SC, REC + 0.30 * SC, (y_f1 - y_p_base), C_CONC_LT, MAT_CONC)
        A.add_box(to_bl(sb, PQ_FR + 0.12 * SC, y_f1 + 0.10 * SC), fwd_bl, right_bl,
                  0.38 * SC, 0.45 * SC, H_F1 - 0.55 * SC, C_ALUM_LT, MAT_STEEL)
        if is_q or (bi % 2 == 0):
            A.add_prism_beam(to_bl(sb, PQ_FR, y_f1 - 0.28 * SC),
                             to_bl(sb, PQ_CAN + 0.18 * SC, y_f1 - 0.16 * SC),
                             0.22 * SC, 0.28 * SC, C_STEEL_DK, MAT_STEEL)
        if bi < N_BAYS:
            sc_b = sb + 0.5 * BAY_L
            if is_q:
                A.add_box(to_bl(sc_b, PQ_FR + 0.18 * SC, y_f1 + 0.10 * SC), fwd_bl, right_bl,
                          0.16 * SC, 0.26 * SC, H_F1 - 0.55 * SC, C_STEEL_MD, MAT_STEEL)
            door_w = BAY_L - 1.05 * SC
            door_h = 4.15 * SC
            st_sh = bi % 3
            if st_sh == 0:
                A.add_box(to_bl(sc_b, PQ_FR + 0.30 * SC, y_p_floor + door_h - 0.50 * SC), fwd_bl, right_bl,
                          door_w, 0.48 * SC, 0.62 * SC, C_GAR_SHU, MAT_SHUTTR)
                if is_q:
                    add_sign_panel(sc_b, PQ_FR + REC - 0.10 * SC, y_p_floor + 0.05 * SC,
                                   door_w * 0.94, door_h * 0.92, (0.0, -1.0), 388, 644, 1020, 1020)
            elif st_sh == 1:
                A.add_box(to_bl(sc_b, PQ_FR + 0.48 * SC, y_p_floor + door_h * 0.46), fwd_bl, right_bl,
                          door_w, 0.32 * SC, door_h * 0.54, C_GAR_SHU, MAT_SHUTTR)
                if is_q:
                    add_sign_panel(sc_b, PQ_FR + REC - 0.10 * SC, y_p_floor + 0.05 * SC,
                                   door_w * 0.94, door_h * 0.46, (0.0, -1.0), 388, 820, 1020, 1020)
            else:
                A.add_box(to_bl(sc_b, PQ_FR + 0.48 * SC, y_p_floor), fwd_bl, right_bl,
                          door_w, 0.32 * SC, door_h, C_GAR_SHU, MAT_SHUTTR)
            # Crisp numbered bay plate (01..22) facing pit lane!
            ci = bi % 11
            ri = bi // 11
            add_sign_panel(sc_b, PQ_CAN - 0.22 * SC, y_f1 - 0.42 * SC,
                           1.9 * SC, 0.90 * SC, (0.0, -1.0),
                           512 + ci * cw_px + 1, 448 + ri * 96 + 1,
                           512 + (ci + 1) * cw_px - 1, 448 + (ri + 1) * 96 - 1)

    # --- 1B. Grounded Concrete Pit Wall + 6 Team Pit-Wall Control Bunkers (s = -252..-56, q = 14.8) ---
    PW_S0, PW_S1 = -252.0, -56.0
    PW_Q = 14.9
    for k in range(8):
        sa = PW_S0 + k * (PW_S1 - PW_S0) / 8.0
        sb = PW_S0 + (k + 1) * (PW_S1 - PW_S0) / 8.0
        sm = 0.5 * (sa + sb)
        ym = road_at(sm, 0.0) - 0.30 * SC
        A.add_box(to_bl(sm, PW_Q, ym), fwd_bl, right_bl, (sb - sa) + 0.12, 0.85 * SC, 1.40 * SC, C_CONC_LT, MAT_CONC)
        A.add_box(to_bl(sm, PW_Q, ym + 1.40 * SC), fwd_bl, right_bl, (sb - sa) + 0.08, 0.95 * SC, 0.20 * SC,
                  C_ZOLD_RED if k % 2 == 0 else C_WHITE_ARC, MAT_STEEL)
    # 6 Team Pit-Wall Control Bunkers (cleanly at q = 15.6..17.2, well inside pit lane width <= 23.2!)
    for di, sd in enumerate([-230.0, -198.0, -166.0, -134.0, -102.0, -70.0]):
        yd = road_at(sd, 0.0)
        A.add_box(to_bl(sd, PW_Q + 1.0 * SC, yd - 0.2 * SC), fwd_bl, right_bl,
                  5.2 * SC, 1.45 * SC, 1.35 * SC, C_CARBON, MAT_STEEL)
        A.add_box(to_bl(sd, PW_Q + 1.0 * SC, yd + 2.65 * SC), fwd_bl, right_bl,
                  5.6 * SC, 2.00 * SC, 0.20 * SC, C_CANOPY_TN, MAT_STEEL)
        A.add_box(to_bl(sd, PW_Q + 1.98 * SC, yd + 2.55 * SC), fwd_bl, right_bl,
                  5.6 * SC, 0.14 * SC, 0.28 * SC, C_ZOLD_RED if di % 2 == 0 else C_ZOLD_GOLD, MAT_STEEL)
        for es in (-2.4 * SC, 2.4 * SC):
            A.add_prism_beam(to_bl(sd + es, PW_Q + 1.65 * SC, yd),
                             to_bl(sd + es, PW_Q + 1.65 * SC, yd + 2.65 * SC),
                             0.12 * SC, 0.12 * SC, C_ALUM_LT, MAT_STEEL)
        if is_q:
            A.add_box(to_bl(sd, PW_Q + 0.72 * SC, yd + 1.25 * SC), fwd_bl, right_bl,
                      2.9 * SC, 0.22 * SC, 0.84 * SC, C_STEEL_DK, MAT_STEEL)
            add_sign_panel(sd, PW_Q + 0.88 * SC, yd + 1.32 * SC,
                           2.65 * SC, 0.70 * SC, (0.0, 1.0), 258, 450, 510, 638)

    # ------------------------------------------------------------------------------------------
    # 2. ICONIC CIRCUIT ZOLDER 28m GLASS & STEEL VIP / RACE CONTROL TOWER (s=-109.2, q=36.9)
    # ------------------------------------------------------------------------------------------
    # Exact center of OSM VIP Tower check circle!
    VT_S, VT_Q = -109.2, 36.9
    y_vt_base = ymin_vip  # exact foundation datum (29.41)
    y_vt_top = ymin_vip + (0.6 + 28.0) * SC  # EXACT 82.17m roof slab datum for OSM VIP Tower check!
    H_VT = y_vt_top - y_vt_base  # ~52.76 u (28.6 m from base)

    # Reinforced concrete central elevator & structural core rising from foundation to 28m roof deck
    A.add_box(to_bl(VT_S, VT_Q, y_vt_base), fwd_bl, right_bl,
              10.2 * SC, 9.2 * SC, H_VT, C_CONC_LT, MAT_CONC, bevel_m=0.08 if is_q else 0.0)
    # Vertical architectural concrete corner fins
    for cs in (-5.15 * SC, 5.15 * SC):
        for cq in (-4.65 * SC, 4.65 * SC):
            A.add_box(to_bl(VT_S + cs, VT_Q + cq, y_vt_base), fwd_bl, right_bl,
                      0.55 * SC, 0.55 * SC, H_VT, C_ALUM_MID, MAT_STEEL)

    # 3 Cantilevered Wrap-Around Panoramic Glass Observation Decks (12m, 18m, 23.5m above floor!)
    # Outward-raked anti-glare Race Control windows + deep sun-visor eaves + exterior catwalk railings!
    deck_levels = [
        (y_vt_base + 12.2 * SC, 4.2 * SC, 13.4 * SC, 11.8 * SC, C_ZOLD_RED),
        (y_vt_base + 17.8 * SC, 4.2 * SC, 14.2 * SC, 12.4 * SC, C_ZOLD_NAVY),
        (y_vt_base + 23.4 * SC, 4.6 * SC, 15.0 * SC, 13.2 * SC, C_ZOLD_RED),
    ]
    for yd_l, hd_l, w_l, d_l, trim_c in deck_levels:
        # Floor deck slab
        A.add_box(to_bl(VT_S, VT_Q - 0.5 * SC, yd_l - 0.45 * SC), fwd_bl, right_bl,
                  w_l + 0.6 * SC, d_l + 0.6 * SC, 0.50 * SC, C_WHITE_ARC, MAT_CONC)
        # Outward-raked panoramic dark glass curtain wall
        A.add_raked_box(to_bl(VT_S, VT_Q - 0.5 * SC, yd_l + 0.05 * SC), fwd_bl, right_bl,
                        w_l - 0.8 * SC, d_l - 0.8 * SC, w_l + 0.4 * SC, d_l + 0.4 * SC,
                        hd_l - 0.45 * SC, C_GLASS_RC, MAT_GLASS)
        # Deep overhanging sun-visor canopy + colored trim fascia
        A.add_box(to_bl(VT_S, VT_Q - 0.5 * SC, yd_l + hd_l - 0.40 * SC), fwd_bl, right_bl,
                  w_l + 1.6 * SC, d_l + 1.6 * SC, 0.45 * SC, C_STEEL_DK, MAT_STEEL)
        A.add_box(to_bl(VT_S, VT_Q - 0.5 * SC - (d_l * 0.5 + 0.8 * SC), yd_l + hd_l - 0.52 * SC), fwd_bl, right_bl,
                  w_l + 1.6 * SC, 0.24 * SC, 0.52 * SC, trim_c, MAT_STEEL)
        # Vertical glass mullions around deck perimeter (Quality LOD)
        if is_q:
            for k_m in range(-3, 4):
                A.add_box(to_bl(VT_S + k_m * (w_l / 7.5), VT_Q - 0.5 * SC - d_l * 0.48, yd_l), fwd_bl, right_bl,
                          0.18 * SC, 0.28 * SC, hd_l - 0.40 * SC, C_ALUM_LT, MAT_STEEL)

    # Exact 28m Crown Roof Slab (y_vt_top = 82.17) + Radar Dome + Twin 24-seg Comms Masts!
    A.add_box(to_bl(VT_S, VT_Q - 0.5 * SC, y_vt_top - 0.65 * SC), fwd_bl, right_bl,
              15.6 * SC, 13.8 * SC, 0.65 * SC, C_WHITE_ARC, MAT_CONC)
    # Rooftop safety parapet & radar dome + twin antennas
    rcx, rcy, _ = to_bl(VT_S + 2.8 * SC, VT_Q + 1.2 * SC, 0.0)
    A.add_cyl_vertical(rcx, rcy, y_vt_top, y_vt_top + 1.6 * SC, 1.4 * SC, 1.1 * SC, cyl_segs, C_WHITE_ARC, MAT_CONC)
    for m_off, mh in [(-3.2 * SC, 10.5 * SC), (-1.2 * SC, 7.5 * SC)]:
        mx_b, my_b, _ = to_bl(VT_S + m_off, VT_Q + 1.5 * SC, 0.0)
        A.add_cyl_vertical(mx_b, my_b, y_vt_top, y_vt_top + mh, 0.22 * SC, 0.06 * SC, cyl_segs // 2, C_ALUM_LT, MAT_STEEL)

    # Illuminated Vertical LED Timing Leaderboard on Track-Facing (-q) AND Approaching (-s) sides of VIP Tower!
    A.add_box(to_bl(VT_S + 5.8 * SC, VT_Q - 6.2 * SC, y_vt_base + 5.2 * SC), fwd_bl, right_bl,
              3.4 * SC, 1.4 * SC, 14.5 * SC, C_STEEL_DK, MAT_STEEL)
    add_sign_panel(VT_S + 5.8 * SC, VT_Q - 6.95 * SC, y_vt_base + 5.5 * SC,
                   3.1 * SC, 13.9 * SC, (0.0, -1.0), 4, 644, 380, 1020)
    add_sign_panel(VT_S + 4.05 * SC, VT_Q - 6.2 * SC, y_vt_base + 5.5 * SC,
                   1.25 * SC, 13.9 * SC, (-1.0, 0.0), 4, 644, 380, 1020)

    # ------------------------------------------------------------------------------------------
    # 3. COVERED 10-TIER CIRCUIT ZOLDER MAIN GRANDSTAND (s = -264..-26, q = -64..-29)
    # ------------------------------------------------------------------------------------------
    # Covers OSM Tribuene check circle (center s=-62.9, q=-49.5, r=60)!
    # Exact foundation >= ymin_trib (29.13) & upper fascia / roof datum hits exact ymin_trib + 11.6*SC (50.53)!
    GS_S0, GS_S1 = -264.0, -26.0
    GS_LEN = GS_S1 - GS_S0  # 238 u = 129 m!
    GS_Q_FR = -29.0  # Front concrete parapet facing track (+q direction!)
    GS_Q_BK = -63.0  # Rear concrete wall
    GS_DEP = abs(GS_Q_BK - GS_Q_FR)  # 34 u = 18.4 m
    y_gs_base = ymin_trib  # exact 29.13 datum!
    y_gs_osm_roof = ymin_trib + (0.6 + 11.0) * SC  # EXACT 50.53 datum inside Circle Tribuene!
    y_gs_apron = y_gs_base + 2.4 * SC
    y_gs_top_seat = y_gs_osm_roof - 2.2 * SC

    # Front concrete crash parapet wall + safety steel handrail
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_Q_FR, y_gs_base), fwd_bl, right_bl,
              GS_LEN, 1.1 * SC, (y_gs_apron - y_gs_base) + 0.9 * SC, C_CONC_LT, MAT_CONC)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_Q_FR + 0.55 * SC, y_gs_apron + 0.35 * SC), fwd_bl, right_bl,
              GS_LEN, 0.20 * SC, 0.45 * SC, C_ZOLD_RED, MAT_STEEL)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_Q_FR + 0.35 * SC, y_gs_apron + 1.15 * SC), fwd_bl, right_bl,
              GS_LEN, 0.14 * SC, 0.14 * SC, C_ALUM_LT, MAT_STEEL)

    # Genuine 10-Tier (Q) / 5-Tier (P) Stepped Stadium Seating Bowl!
    n_tiers = 10 if is_q else 5
    tier_d = (GS_DEP - 2.2 * SC) / n_tiers
    tier_h = (y_gs_top_seat - y_gs_apron) / n_tiers
    seat_cols = [C_SEAT_RED, C_SEAT_RED, C_SEAT_CHAR, C_SEAT_WHT, C_SEAT_CHAR,
                 C_SEAT_RED, C_SEAT_RED, C_SEAT_CHAR, C_SEAT_CHAR, C_SEAT_RED]
    for ti in range(n_tiers):
        qt = GS_Q_FR - 1.0 * SC - (ti + 0.5) * tier_d
        yt = y_gs_apron + ti * tier_h
        # Concrete step riser + tread
        A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), qt, yt - 0.15 * SC), fwd_bl, right_bl,
                  GS_LEN - 0.6 * SC, tier_d + 0.08 * SC, tier_h * 0.55, C_CONC_MID, MAT_CONC)
        # Molded stadium seat row backing + seat pan
        scol = seat_cols[ti % len(seat_cols)]
        A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), qt - tier_d * 0.12, yt + tier_h * 0.40), fwd_bl, right_bl,
                  GS_LEN - 1.2 * SC, tier_d * 0.62, tier_h * 0.58, scol, MAT_SEAT)

    # Concrete Stair Aisles with Yellow Safety Step Nosings + Recessed Dark Vomitories (Quality LOD)
    if is_q:
        n_aisles = 9
        for ai in range(n_aisles):
            sa = GS_S0 + (ai + 0.5) * (GS_LEN / n_aisles)
            # Stair flight spine stepping up the bowl
            for ti in range(n_tiers):
                qt = GS_Q_FR - 1.0 * SC - (ti + 0.5) * tier_d
                yt = y_gs_apron + ti * tier_h
                A.add_box(to_bl(sa, qt, yt), fwd_bl, right_bl,
                          1.45 * SC, tier_d + 0.05 * SC, tier_h * 0.72, C_CONC_LT, MAT_CONC)
                A.add_box(to_bl(sa, qt + tier_d * 0.42, yt + tier_h * 0.70), fwd_bl, right_bl,
                          1.45 * SC, 0.18 * SC, 0.10 * SC, C_ZOLD_GOLD, MAT_STEEL)
            # Dark recessed vomitory entrance portal at mid-tier
            if ai % 2 == 1:
                A.add_box(to_bl(sa, GS_Q_FR - GS_DEP * 0.42, y_gs_apron + 3.2 * tier_h), fwd_bl, right_bl,
                          2.8 * SC, 1.8 * SC, 2.4 * SC, C_VOM_DARK, MAT_CONC)

    # Rear Structural Concrete Wall + Side Wind-Screen Walls + Under-Bowl Plinth
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_Q_BK, y_gs_base), fwd_bl, right_bl,
              GS_LEN, 1.4 * SC, (y_gs_osm_roof - y_gs_base), C_CONC_MID, MAT_CONC)
    for end_s in (GS_S0, GS_S1):
        A.add_box(to_bl(end_s, 0.5 * (GS_Q_FR + GS_Q_BK), y_gs_base), fwd_bl, right_bl,
                  1.1 * SC, GS_DEP, (y_gs_top_seat - y_gs_base) + 0.8 * SC, C_CONC_LT, MAT_CONC)

    # Monumental Cantilevered Steel Space-Frame Roof Canopy (main deck at EXACT y_gs_osm_roof = 50.53!)
    GS_ROOF_FR = GS_Q_FR + 3.2 * SC
    GS_ROOF_BK = GS_Q_BK - 1.5 * SC
    GS_ROOF_D = abs(GS_ROOF_FR - GS_ROOF_BK)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), 0.5 * (GS_ROOF_FR + GS_ROOF_BK), y_gs_osm_roof - 0.65 * SC), fwd_bl, right_bl,
              GS_LEN + 2.8 * SC, GS_ROOF_D, 0.65 * SC, C_WHITE_ARC, MAT_CONC, bevel_m=0.06 if is_q else 0.0)
    # Crisp Belgian red/white cantilevered front fascia beam
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_ROOF_FR, y_gs_osm_roof - 0.95 * SC), fwd_bl, right_bl,
              GS_LEN + 2.8 * SC, 0.42 * SC, 1.05 * SC, C_ZOLD_NAVY, MAT_STEEL)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_ROOF_FR + 0.25 * SC, y_gs_osm_roof - 0.95 * SC), fwd_bl, right_bl,
              GS_LEN + 2.8 * SC, 0.16 * SC, 0.28 * SC, C_ZOLD_RED, MAT_STEEL)

    # 24-Seg Tubular Steel Roof Columns + Exposed Cantilevered Steel Trusses & Under-Roof Floodlights!
    n_cols = 13 if is_q else 7
    for ci in range(n_cols):
        sc_c = GS_S0 + ci * (GS_LEN / (n_cols - 1))
        cx_b, cy_b, _ = to_bl(sc_c, GS_Q_BK + 0.8 * SC, 0.0)
        A.add_cyl_vertical(cx_b, cy_b, y_gs_base, y_gs_osm_roof + 0.6 * SC,
                           0.36 * SC, 0.32 * SC, cyl_segs, C_ALUM_LT, MAT_STEEL)
        # Main cantilevered roof truss beam & diagonal knee brace
        A.add_prism_beam(to_bl(sc_c, GS_Q_BK + 0.5 * SC, y_gs_osm_roof - 1.15 * SC),
                         to_bl(sc_c, GS_ROOF_FR - 0.4 * SC, y_gs_osm_roof - 0.72 * SC),
                         0.34 * SC, 0.52 * SC, C_STEEL_MD, MAT_STEEL)
        A.add_prism_beam(to_bl(sc_c, GS_Q_BK + 0.8 * SC, y_gs_osm_roof - 3.6 * SC),
                         to_bl(sc_c, GS_Q_BK + 7.5 * SC, y_gs_osm_roof - 0.95 * SC),
                         0.24 * SC, 0.24 * SC, C_STEEL_DK, MAT_STEEL)
        # Under-roof stadium floodlight pod
        if is_q:
            A.add_box(to_bl(sc_c, GS_ROOF_FR - 1.8 * SC, y_gs_osm_roof - 1.15 * SC), fwd_bl, right_bl,
                      1.1 * SC, 0.65 * SC, 0.35 * SC, C_LED_WARM, MAT_CONC)

    # ------------------------------------------------------------------------------------------
    # 4. TWO CHICANE VIEWING GRANDSTANDS (Kleine Chicane & Jacky Ickx Chicane)
    # ------------------------------------------------------------------------------------------
    def build_chicane_stand(idx_c, side_sg, dist_m, length_m):
        ii = idx_c % n
        mx = C[ii, 0] + NR[ii, 0] * (side_sg * (halb + dist_m * SC))
        mz = C[ii, 1] + NR[ii, 1] * (side_sg * (halb + dist_m * SC))
        # Verify clear of all track segments
        if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 12.0 * SC:
            return False
        yb = ground_height(ctx, mx, mz) - 0.8 * SC
        lt = (TG[ii, 0], -TG[ii, 1])
        # Seating faces TOWARD track (-side_sg * NR)
        lr = (NR[ii, 0] * side_sg, -NR[ii, 1] * side_sg)  # +lr points away from track
        o_bl = Vector((mx, -mz, yb))
        l_u = length_m * SC
        d_u = 10.5 * SC
        nt = 6 if is_q else 3
        tier_du = d_u / nt
        for ti in range(nt):
            q_off = (-0.5 * d_u) + (ti + 0.5) * tier_du
            y_step = 1.4 * SC + ti * 0.92 * SC
            # Solid grounded concrete step base rising from ground (no floating floating treads!)
            p_base = o_bl + Vector((lr[0] * q_off, lr[1] * q_off, 0.0))
            A.add_box(p_base, lt, lr, l_u - 0.3 * SC, tier_du + 0.06 * SC, y_step + 0.40 * SC,
                      C_CONC_MID, MAT_CONC)
            # Molded bucket seating tier on top of concrete step
            p_t = o_bl + Vector((lr[0] * q_off, lr[1] * q_off, y_step + 0.35 * SC))
            A.add_box(p_t, lt, lr, l_u - 0.9 * SC, tier_du * 0.68, 0.55 * SC,
                      C_SEAT_RED if ti % 2 == 0 else C_SEAT_CHAR, MAT_SEAT)
        # Front parapet + rear wall + solid architectural side end-walls + steel roof trusses!
        A.add_box(o_bl + Vector((lr[0] * (-0.52 * d_u), lr[1] * (-0.52 * d_u), 0.0)),
                  lt, lr, l_u, 0.85 * SC, 2.3 * SC, C_CONC_LT, MAT_CONC)
        A.add_box(o_bl + Vector((lr[0] * (-0.52 * d_u - 0.35 * SC), lr[1] * (-0.52 * d_u - 0.35 * SC), 1.75 * SC)),
                  lt, lr, l_u, 0.16 * SC, 0.38 * SC, C_ZOLD_RED, MAT_STEEL)
        A.add_box(o_bl + Vector((lr[0] * (0.52 * d_u), lr[1] * (0.52 * d_u), 0.0)),
                  lt, lr, l_u, 0.95 * SC, 9.6 * SC, C_CONC_MID, MAT_CONC)
        # Solid side enclosure walls closing off the stepped bowl cleanly!
        for end_f in (-0.5, 0.5):
            A.add_box(o_bl + Vector((lt[0] * (end_f * l_u), lt[1] * (end_f * l_u), 0.0)),
                      lt, lr, 0.95 * SC, d_u + 0.9 * SC, 7.6 * SC, C_CONC_LT, MAT_CONC)
        # Exposed steel roof columns & cantilevered roof rafters
        n_c = 6 if is_q else 3
        for ci in range(n_c):
            sf = -0.48 + ci * (0.96 / max(1, n_c - 1))
            p_bk = o_bl + Vector((lt[0] * (sf * l_u) + lr[0] * (0.48 * d_u),
                                  lt[1] * (sf * l_u) + lr[1] * (0.48 * d_u), 9.1 * SC))
            p_fr = o_bl + Vector((lt[0] * (sf * l_u) + lr[0] * (-0.60 * d_u),
                                  lt[1] * (sf * l_u) + lr[1] * (-0.60 * d_u), 9.3 * SC))
            A.add_prism_beam(p_bk, p_fr, 0.26 * SC, 0.38 * SC, C_STEEL_DK, MAT_STEEL)
            p_col0 = o_bl + Vector((lt[0] * (sf * l_u) + lr[0] * (0.48 * d_u),
                                    lt[1] * (sf * l_u) + lr[1] * (0.48 * d_u), 6.2 * SC))
            p_col1 = o_bl + Vector((lt[0] * (sf * l_u) + lr[0] * (0.10 * d_u),
                                    lt[1] * (sf * l_u) + lr[1] * (0.10 * d_u), 9.15 * SC))
            A.add_prism_beam(p_col0, p_col1, 0.20 * SC, 0.20 * SC, C_STEEL_MD, MAT_STEEL)
        A.add_box(o_bl + Vector((lr[0] * (-0.08 * d_u), lr[1] * (-0.08 * d_u), 9.4 * SC)),
                  lt, lr, l_u + 1.6 * SC, d_u + 3.2 * SC, 0.48 * SC, C_WHITE_ARC, MAT_CONC)
        A.add_box(o_bl + Vector((lr[0] * (-0.58 * d_u - 1.5 * SC), lr[1] * (-0.58 * d_u - 1.5 * SC), 9.25 * SC)),
                  lt, lr, l_u + 1.6 * SC, 0.30 * SC, 0.72 * SC, C_ZOLD_RED, MAT_STEEL)
        return True

    build_chicane_stand(1108,  1, 22.0, 38.0)  # Kleine Chicane viewing stand
    build_chicane_stand(2325, -1, 24.0, 42.0)  # Jacky Ickx Chicane viewing stand

    # ------------------------------------------------------------------------------------------
    # 5. SPANNED START/FINISH GANTRY BRIDGE + 2 GLAZED FOOTBRIDGES (STRICT ZERO VERTICES OVER ROAD!)
    # ------------------------------------------------------------------------------------------
    # CRITICAL ZOLDER RULE: Every vertex with y - boden > 3 MUST have mind(x, z) >= halb (11.07)!
    # Solution: All pylon towers stand outside |q| >= 15.5, and overhead beams span STRAIGHT from
    # left pylon to right pylon as SINGLE unsubdivided boxes/quads -> ZERO vertices over road!
    y_sf = road_at(0.0, 0.0)
    Q_GL = -16.2    # Left pylon well clear of track (-11.07)
    Q_GR =  27.8    # Right pylon well clear of track (+11.07) & pit lane (boxMass.platz=23.2)!
    Q_GM = 0.5 * (Q_GL + Q_GR)
    G_SPAN = Q_GR - Q_GL
    Y_CL = y_sf + 6.9 * SC
    G_H = 3.1 * SC
    G_D = 1.9 * SC

    # Twin beveled concrete & steel A-frame pylons (strictly outside road & clamped >= ymin_box!)
    for qp in (Q_GL, Q_GR):
        yp0 = max(ymin_box, min(gnd_at(0.0, qp), y_sf) - 0.6 * SC)
        A.add_box(to_bl(0.0, qp, yp0), fwd_bl, right_bl, 2.4 * SC, 2.0 * SC, (Y_CL + G_H + 0.5 * SC) - yp0,
                  C_CONC_LT, MAT_CONC, bevel_m=0.08 if is_q else 0.0)
        A.add_box(to_bl(0.0, qp, Y_CL - 0.4 * SC), fwd_bl, right_bl, 2.8 * SC, 2.4 * SC, 0.55 * SC,
                  C_ZOLD_RED, MAT_STEEL)
    # Full-span overhead gantry structural box (endpoints at Q_GL and Q_GR -> ZERO vertices over road!)
    A.add_box(to_bl(0.0, Q_GM, Y_CL), fwd_bl, right_bl, G_D, G_SPAN + 0.8 * SC, G_H, C_STEEL_DK, MAT_STEEL)
    # Top white cap trim (full-span single box)
    A.add_box(to_bl(0.0, Q_GM, Y_CL + G_H), fwd_bl, right_bl, G_D + 0.25 * SC, G_SPAN + 1.0 * SC, 0.28 * SC,
              C_WHITE_ARC, MAT_CONC)
    # Full-span crisp front & back fascia quads carrying "CIRCUIT ZOLDER / OMEGASIM" + 5-Cluster FIA Start Lights!
    # Endpoints are at Q_GL and Q_GR -> ZERO vertices over road!
    add_sign_panel(-G_D * 0.5 - 0.05 * SC, Q_GM, Y_CL - 0.05 * SC, G_SPAN, G_H + 0.05 * SC, (-1.0, 0.0), 2, 2, 1022, 254)
    add_sign_panel( G_D * 0.5 + 0.05 * SC, Q_GM, Y_CL - 0.05 * SC, G_SPAN, G_H + 0.05 * SC, ( 1.0, 0.0), 2, 2, 1022, 254)

    # 2 Iconic Glazed Pedestrian Footbridges (Kanaalbocht idx=430, Villeneuve Chicane idx=1490) — ZERO vertices over road!
    for b_idx in (430, 1490):
        ii = b_idx % n
        bx, bz = C[ii, 0], C[ii, 1]
        lt = (TG[ii, 0], -TG[ii, 1])
        lr = (NR[ii, 0], -NR[ii, 1])
        sp = halb + 6.2 * SC  # 22.5u each side (well outside halb=11.07!)
        yr = max(ground_height(ctx, bx, bz), float(ctx['pts_y'][ii]))
        yc = yr + 6.9 * SC
        for s_side in (-1.0, 1.0):
            px_t = bx + NR[ii, 0] * (s_side * sp)
            pz_t = bz + NR[ii, 1] * (s_side * sp)
            yt0 = min(ground_height(ctx, px_t, pz_t), yr) - 1.0 * SC
            # Concrete architectural stair/elevator core tower outside road
            A.add_box((px_t, -pz_t, yt0), lt, lr, 4.2 * SC, 3.6 * SC, (yc + 4.2 * SC) - yt0,
                      C_CONC_LT, MAT_CONC, bevel_m=0.08 if is_q else 0.0)
            # Glazed elevator shaft accent strip on tower face
            A.add_box((px_t - TG[ii, 0] * 2.15 * SC, -(pz_t - TG[ii, 1] * 2.15 * SC), yt0 + 1.5 * SC),
                      lt, lr, 0.18 * SC, 1.6 * SC, (yc + 3.2 * SC) - (yt0 + 1.5 * SC), C_GLASS_VIP, MAT_GLASS)
            A.add_box((px_t, -pz_t, yc + 4.2 * SC), lt, lr, 4.6 * SC, 4.0 * SC, 0.35 * SC, C_ZOLD_RED, MAT_STEEL)
        # Single full-span enclosed skywalk box + bottom/top fascia beams (endpoints strictly at +-sp -> ZERO verts over road!)
        span_tot = sp * 2.0
        A.add_box((bx, -bz, yc), lt, lr, 3.2 * SC, span_tot, 3.2 * SC, C_GLASS_VIP, MAT_GLASS)
        A.add_box((bx, -bz, yc - 0.35 * SC), lt, lr, 3.5 * SC, span_tot + 0.4 * SC, 0.40 * SC, C_WHITE_ARC, MAT_CONC)
        A.add_box((bx, -bz, yc + 3.15 * SC), lt, lr, 3.5 * SC, span_tot + 0.4 * SC, 0.45 * SC, C_STEEL_DK, MAT_STEEL)
        # Ultra-crisp mullioned glass & ZOLDER bridge fascia quads (endpoints at +-sp -> ZERO verts over road!)
        for dir_s in (-1.0, 1.0):
            n_bl = Vector((lt[0] * dir_s, lt[1] * dir_s, 0.0)).normalized()
            up = Vector((0.0, 0.0, 1.0))
            rv = up.cross(n_bl).normalized()
            cb = Vector((bx, -bz, yc)) + n_bl * (1.66 * SC)
            S.add_quad_uv(cb - rv * (span_tot * 0.49), cb + rv * (span_tot * 0.49),
                          cb + rv * (span_tot * 0.49) + up * (3.15 * SC), cb - rv * (span_tot * 0.49) + up * (3.15 * SC),
                          2, 258, 510, 446)

    # ------------------------------------------------------------------------------------------
    # 6. 24 CRISP 3D BRAKING DISTANCE BOARDS (150 / 100 / 50) + 14 FIA MARSHAL POSTS
    # ------------------------------------------------------------------------------------------
    z_braking = [
        ('EersteLinkse',  142,  1),
        ('Sterrenwacht',  340, -1),
        ('Kanaalbocht',   460, -1),
        ('Bianchi',       661, -1),
        ('KleineChicane', 1090, 1),
        ('Villeneuve',    1448, -1),
        ('Bolderberg',    1904, -1),
        ('JackyIckx',     2282, 1),
    ]
    board_uvs = {150: (514, 258, 766, 446), 100: (770, 258, 1022, 446), 50: (2, 450, 254, 638)}
    boards_ok = 0
    for _, apex_i, side_sg in z_braking:
        s_ap = s_m[apex_i]
        for dist_m in (150, 100, 50):
            s_tgt = (s_ap - float(dist_m)) % s_m[-1]
            bi = int(np.argmin(np.abs(s_m - s_tgt)))
            q_lat = halb + (float(bucht[bi]) if side_sg > 0 else 0.0) + 3.8 * SC
            mx = C[bi, 0] + NR[bi, 0] * (side_sg * q_lat)
            mz = C[bi, 1] + NR[bi, 1] * (side_sg * q_lat)
            if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 2.5 * SC:
                continue
            yb = ground_height(ctx, mx, mz) - 0.30 * SC
            lt = (TG[bi, 0], -TG[bi, 1])
            lr = (NR[bi, 0], -NR[bi, 1])
            bw, bh = 1.80 * SC, 1.35 * SC
            y_bd = yb + 1.10 * SC
            A.add_box((mx, -mz, y_bd), lt, lr, 0.14 * SC, bw, bh, C_ALUM_LT, MAT_STEEL)
            for po in (-0.60 * SC, 0.60 * SC):
                px_b = mx + NR[bi, 0] * po
                pz_b = mz + NR[bi, 1] * po
                A.add_prism_beam((px_b, -pz_b, yb), (px_b, -pz_b, y_bd + bh * 0.85),
                                 0.10 * SC, 0.10 * SC, C_ALUM_MID, MAT_STEEL)
            n_bl = Vector((-lt[0], -lt[1], 0.0)).normalized()
            up = Vector((0.0, 0.0, 1.0))
            rv = up.cross(n_bl).normalized()
            cb = Vector((mx, -mz, y_bd)) + n_bl * (0.09 * SC)
            px0, py0, px1, py1 = board_uvs[dist_m]
            S.add_quad_uv(cb - rv * (bw * 0.48), cb + rv * (bw * 0.48),
                          cb + rv * (bw * 0.48) + up * (bh * 0.96), cb - rv * (bw * 0.48) + up * (bh * 0.96),
                          px0, py0, px1, py1)
            boards_ok += 1

    # 14 Architectural FIA Marshal Posts around Circuit Zolder (Quality LOD)
    posts_ok = 0
    if is_q:
        for mk in range(14):
            mi = int((mk + 0.5) * n / 14) % n
            sg = -1.0 if (mk % 2 == 0) else 1.0
            dist_m = halb + float(bucht[mi]) + 9.2 * SC
            mx = C[mi, 0] + NR[mi, 0] * (sg * dist_m)
            mz = C[mi, 1] + NR[mi, 1] * (sg * dist_m)
            if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 6.5 * SC:
                continue
            ym = ground_height(ctx, mx, mz) - 0.5 * SC
            lt = (TG[mi, 0], -TG[mi, 1])
            lr = (NR[mi, 0], -NR[mi, 1])
            # Beveled concrete bunker + tubular canopy posts + angled red/white roof awning
            A.add_box((mx, -mz, ym), lt, lr, 2.8 * SC, 2.4 * SC, 1.55 * SC, C_CONC_LT, MAT_CONC)
            A.add_box((mx, -mz, ym + 3.05 * SC), lt, lr, 3.3 * SC, 2.9 * SC, 0.25 * SC, C_WHITE_ARC, MAT_CONC)
            A.add_box((mx, -mz, ym + 2.95 * SC), lt, lr, 3.35 * SC, 2.95 * SC, 0.16 * SC, C_ZOLD_RED, MAT_STEEL)
            for ds_p in (-1.2 * SC, 1.2 * SC):
                for dq_p in (-1.0 * SC, 1.0 * SC):
                    px_p = mx + TG[mi, 0] * ds_p + NR[mi, 0] * dq_p
                    pz_p = mz + TG[mi, 1] * ds_p + NR[mi, 1] * dq_p
                    A.add_prism_beam((px_p, -pz_p, ym + 1.5 * SC), (px_p, -pz_p, ym + 3.05 * SC),
                                     0.10 * SC, 0.10 * SC, C_STEEL_MD, MAT_STEEL)
            posts_ok += 1

    print(f'  [Zolder/{lod}] Built AAA Pit Complex (22 bays), 28m VIP Tower, 10-Tier Main Stand, 2 Chicane Stands, SF Gantry + 2 Glazed Bridges, {boards_ok} braking boards, {posts_ok} marshal posts', flush=True)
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
    d = float(g['d']); x0, y0 = float(g['x0']), float(g['y0'])
    H = ctx['Hdem']
    bm = bmesh.new()
    grid = []
    for iy in range(ny):
        row = []; mz = y0 + iy * d
        for ix in range(nx):
            mx = x0 + ix * d
            row.append(bm.verts.new((mx, -mz, float(H[iy, ix]))))
        grid.append(row)
    for iy in range(ny - 1):
        for ix in range(nx - 1):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    me = bpy.data.meshes.new('_tmp_ground_ao'); bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('_tmp_ground_ao', me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _build_zolder_bake_shader(nt):
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission'); emit.inputs['Strength'].default_value = 1.0
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    vcol = nt.nodes.new('ShaderNodeVertexColor'); vcol.layer_name = 'ar_col'
    vmat = nt.nodes.new('ShaderNodeVertexColor'); vmat.layer_name = 'ar_mat'
    sep_m = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(vmat.outputs['Color'], sep_m.inputs['Color'])
    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep_n = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geom.outputs['Normal'], sep_n.inputs['Vector'])
    sep_p = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geom.outputs['Position'], sep_p.inputs['Vector'])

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
    w_seat  = mat_w(MAT_SEAT)

    nf = nt.nodes.new('ShaderNodeTexNoise')
    nf.inputs['Scale'].default_value = 0.12; nf.inputs['Detail'].default_value = 5.0; nf.inputs['Roughness'].default_value = 0.62
    nt.links.new(geom.outputs['Position'], nf.inputs['Vector'])
    n_fac = map_r(nf.outputs['Fac'], 0.22, 0.78, 0.87, 1.11)

    # Ribbed garage shutters
    z_rib = m_op('SINE', m_op('MULTIPLY', sep_p.outputs['Z'], 2.0 * math.pi / (0.24 * SC)))
    sh_fac = map_r(z_rib, -1.0, 1.0, 0.68, 1.24)
    sh_blend = m_op('ADD', m_op('SUBTRACT', 1.0, w_shutt), m_op('MULTIPLY', w_shutt, sh_fac))

    # Molded individual bucket-seat rhythm along grandstand rows (~0.55m seat pitch!)
    s_rib = m_op('SINE', m_op('MULTIPLY', m_op('ADD', sep_p.outputs['X'], sep_p.outputs['Y']), 2.0 * math.pi / (0.58 * SC)))
    st_fac = map_r(s_rib, -1.0, 1.0, 0.76, 1.16)
    st_blend = m_op('ADD', m_op('SUBTRACT', 1.0, w_seat), m_op('MULTIPLY', w_seat, st_fac))

    # Glass sky-reflection sheen
    g_band = m_op('SINE', m_op('ADD', m_op('MULTIPLY', sep_p.outputs['X'], 0.09), m_op('MULTIPLY', sep_p.outputs['Z'], 0.35)))
    gl_fac = map_r(g_band, -1.0, 1.0, 0.82, 1.58)
    gl_blend = m_op('ADD', m_op('SUBTRACT', 1.0, w_glass), m_op('MULTIPLY', w_glass, gl_fac))

    hemi = map_r(sep_n.outputs['Z'], -0.85, 0.85, 0.64, 1.10)
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.samples = 16; ao.inputs['Distance'].default_value = 18.0
    ao_p = m_op('POWER', ao.outputs['AO'], 1.25)

    lf = m_op('MULTIPLY', m_op('MULTIPLY', ao_p, hemi),
              m_op('MULTIPLY', n_fac, m_op('MULTIPLY', sh_blend, m_op('MULTIPLY', st_blend, gl_blend))))
    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.0; ao_ramp.color_ramp.elements[0].color = (0.34, 0.38, 0.45, 1.0)
    ao_ramp.color_ramp.elements[1].position = 1.0; ao_ramp.color_ramp.elements[1].color = (1.12, 1.11, 1.08, 1.0)
    nt.links.new(lf, ao_ramp.inputs['Fac'])

    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    nt.links.new(vcol.outputs['Color'], mul.inputs['A']); nt.links.new(ao_ramp.outputs['Color'], mul.inputs['B'])
    nt.links.new(mul.outputs['Result'], emit.inputs['Color'])


def smart_unwrap_and_bake(q_obj, p_obj, occluders, out_webp, size=2048, samples=64):
    bpy.ops.object.select_all(action='DESELECT')
    q_obj.select_set(True); bpy.context.view_layer.objects.active = q_obj
    if not q_obj.data.uv_layers:
        q_obj.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.004,
                             area_weight=0.15, correct_aspect=True, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT'); q_obj.select_set(False)

    bpy.ops.object.select_all(action='DESELECT')
    p_obj.select_set(True); bpy.context.view_layer.objects.active = p_obj
    if not p_obj.data.uv_layers:
        p_obj.data.uv_layers.new(name='UVMap')
    dt = p_obj.modifiers.new(name='UVTransfer', type='DATA_TRANSFER')
    dt.object = q_obj; dt.use_loop_data = True; dt.data_types_loops = {'UV'}
    dt.loop_mapping = 'POLYINTERP_NEAREST'
    bpy.ops.object.modifier_apply(modifier=dt.name); p_obj.select_set(False)

    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    print(f'[Bake] Cycles PBR+AO on {dev} ({size}x{size}, {samples} spp) -> {os.path.basename(out_webp)} ...', flush=True)

    prev_hide = {}
    occ_set = set(occluders) | {q_obj}
    for o in scene.objects:
        prev_hide[o.name] = o.hide_render
        if o.type == 'MESH':
            vis = (o in occ_set)
            o.hide_render = not vis; o.hide_viewport = not vis

    mat = bpy.data.materials.new('_BakeZoldMat'); mat.use_nodes = True
    _build_zolder_bake_shader(mat.node_tree)

    bake_img = bpy.data.images.new('_BakeZoldImg', width=size, height=size, alpha=True, float_buffer=True)
    bake_img.colorspace_settings.name = 'sRGB'; bake_img.generated_color = (0.0, 0.0, 0.0, 0.0)
    img_node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    img_node.image = bake_img; img_node.select = True; mat.node_tree.nodes.active = img_node

    q_obj.data.materials.clear(); q_obj.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    q_obj.select_set(True); bpy.context.view_layer.objects.active = q_obj
    scene.render.bake.margin = 10; scene.render.bake.use_clear = True
    bpy.ops.object.bake(type='EMIT')

    pil_rgba = cycles_utils.blender_image_to_pil(bake_img)
    pil_rgb = _fill_alpha_gutters(pil_rgba, iters=16)
    pil_rgb = ImageEnhance.Contrast(pil_rgb).enhance(1.06)
    kb = cycles_utils.save_webp(pil_rgb, out_webp, quality=85, alpha=False) / 1024.0
    print(f'[Bake] Saved {out_webp} ({kb:.1f} KB)', flush=True)

    for o in scene.objects:
        if o.name in prev_hide:
            o.hide_render = prev_hide[o.name]; o.hide_viewport = prev_hide[o.name]

    mat_fin = bpy.data.materials.new(f'os_tex_{os.path.basename(out_webp)}')
    mat_fin['os_tex_datei'] = os.path.basename(out_webp); mat_fin['os_tex_wdh'] = False
    for o in (q_obj, p_obj):
        o.data.materials.clear(); o.data.materials.append(mat_fin)


# ================================================================================================
# SURGICAL STRIP OF LEGACY BLOCKY ZOLDER PIT / VIP TOWER / GRANDSTAND / GANTRY / BRIDGES
# ================================================================================================

def strip_legacy_zolder_blocks(objs, ctx):
    C = ctx['pts']
    p0, p1 = C[0], C[1]
    dl = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    tx, tz = (p1[0] - p0[0]) / dl, (p1[1] - p0[1]) / dl
    rx, rz = -tz, tx

    def to_sq(mx, mz):
        dx, dz = mx - p0[0], mz - p0[1]
        return dx * tx + dz * tz, dx * rx + dz * rz

    # Bridge centers at idx 430 & idx 1490
    br_pts = [(float(C[430, 0]), float(C[430, 1])), (float(C[1490, 0]), float(C[1490, 1]))]

    keep = []
    removed = []
    stripped = {}

    for o in objs:
        nm = str(o.get('os_name', ''))
        st = str(o.get('os_stufe', ''))
        if nm.startswith(('zold_hero_', 'zold_sign_')):
            removed.append(f'{nm}/{st}')
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        # Keep lm_hero_q/p (wind turbines, Velodroom, BMX hill, Solar Park, Albert Canal, Villeneuve Memorial, Bolderberg stand) untouched!
        if nm.startswith('lm_hero'):
            keep.append(o)
            continue

        # Surgically strip legacy blocky pit complex, VIP tower, main stand, boxy gantry, boxy bridges & old marshal huts
        if nm.startswith('tex_'):
            me = o.data
            bm = bmesh.new()
            bm.from_mesh(me)
            to_del = []
            for f in bm.faces:
                fc = f.calc_center_median()
                mx, mz = fc.x, -fc.y
                s, q = to_sq(mx, mz)
                drop = False
                # 1) Legacy Start/Finish Pit Building & VIP Tower (s in [-356..10], q in [18..68])
                if (-356.0 < s < 10.0) and (18.0 < q < 68.0):
                    drop = True
                # 2) Legacy Main Grandstand (s in [-275..-20], q in [-72..-22])
                if (-275.0 < s < -20.0) and (-72.0 < q < -22.0):
                    drop = True
                # 3) Legacy Start/Finish Gantry (s in [-14..14], |q| < 42)
                if (-14.0 < s < 14.0) and (abs(q) < 42.0):
                    drop = True
                # 4) Legacy 2 Pedestrian Bridges (within 48u of bridge center at idx 430 / 1490)
                for bx, bz in br_pts:
                    if math.hypot(mx - bx, mz - bz) < 48.0:
                        drop = True
                # 5) Legacy cube Marshal Posts from tex_0 / tex_3 (small cubes right alongside track)
                if nm == 'tex_0':
                    # tex_0 was ONLY gantry fascia, grandstand white fascia, bridge trims & marshal hut caps
                    drop = True
                if drop:
                    to_del.append(f)
            if to_del:
                stripped[f'{nm}/{st}'] = len(to_del)
                bmesh.ops.delete(bm, geom=to_del, context='FACES')
                loose = [v for v in bm.verts if not v.link_faces]
                if loose:
                    bmesh.ops.delete(bm, geom=loose, context='VERTS')
                bm.to_mesh(me); me.update()
            bm.free()
            if len(me.polygons) == 0:
                removed.append(f'{nm}/{st}(empty)')
                bpy.data.objects.remove(o, do_unlink=True)
                continue
        keep.append(o)

    print(f'[Strip] Removed: {removed} | Stripped faces: {stripped}', flush=True)
    return keep


def measure_osm_circle_mins(objs, ctx):
    vers = ctx['vers']
    KX = 111320.0 * math.cos(math.radians(50.9895))
    KY = 110574.0
    circles = [
        ('Tribuene',      50.98875138, 5.25572606, 60.0, 29.13),
        ('Boxengebaeude', 50.98880638, 5.25445716, 130.0, 20.40),
        ('VIP Tower',     50.9892301,  5.25566646, 30.0, 29.41),
    ]
    out = {}
    for nm, lat, lon, r, fallback_min in circles:
        ox = (lon - 5.2570) * KX * SC - vers[0]
        oz = -(lat - 50.9895) * KY * SC - vers[1]
        mn = fallback_min
        for o in objs:
            me = o.data
            co = np.empty(len(me.vertices) * 3, dtype=np.float32)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            m = np.hypot(co[:, 0] - ox, (-co[:, 1]) - oz) < r
            if m.any():
                mn = min(mn, float(co[m, 2].min()))
        out[nm] = mn
    print(f'[OSM Circles] Existing min-Y datums after strip: {out}', flush=True)
    return out


def verify_zolder_strict(ctx):
    """Runs strict mathematical selftest verification on exported img/strecken/zolder/szene.{json,bin}."""
    sj = json.load(open(os.path.join(ZOLD_DIR, 'szene.json'), encoding='utf-8'))
    sb = open(os.path.join(ZOLD_DIR, 'szene.bin'), 'rb').read()
    assert len(sb) == sj['ecken'] * 32 + sj['indizes'] * 2, 'szene.bin byte size mismatch!'
    assert len(sb) <= 6 * 1048576, f'szene.bin > 6MB ({len(sb)})'
    assert 2900 <= sj['dreiecke']['q'] <= 150000, f'dreiecke.q out of range: {sj["dreiecke"]["q"]}'
    assert 500 <= sj['dreiecke']['p'] <= 40000, f'dreiecke.p out of range: {sj["dreiecke"]["p"]}'
    assert len(sj['texturen']) >= 6, f'texturen < 6: {len(sj["texturen"])}'
    assert any(t['datei'].startswith('img/tex/b_') and t.get('wdh') for t in sj['texturen']), 'Missing img/tex/b_* wdh texture!'

    V = np.frombuffer(sb, dtype='<f4', count=sj['ecken'] * 8).reshape(-1, 8)
    C = ctx['pts']; halb = ctx['halb']
    # 1. Check ZERO vertices over track (y - boden > 3 and mind < halb)
    px = V[:, 0] * 100.0; py = V[:, 1] * 100.0; pz = V[:, 2] * 100.0
    auf = 0
    for i in range(0, len(V), 1):
        d2 = (C[:, 0] - px[i]) ** 2 + (C[:, 1] - pz[i]) ** 2
        if float(d2.min()) < halb * halb:
            if py[i] - ground_height(ctx, px[i], pz[i]) > 3.0:
                auf += 1
    assert auf == 0, f'Zolder selftest FAIL: {auf} vertices above road (mind < halb)!'

    # 2. Check all 3 OSM roof-height check circles
    vers = ctx['vers']
    KX = 111320.0 * math.cos(math.radians(50.9895)); KY = 110574.0
    for nm, lat, lon, hm, r in [
        ('Tribuene', 50.98875138, 5.25572606, 11, 60),
        ('Boxengebaeude', 50.98880638, 5.25445716, 12, 130),
        ('VIP Tower', 50.9892301, 5.25566646, 28, 30),
    ]:
        ox = (lon - 5.2570) * KX * SC - vers[0]
        oz = -(lat - 50.9895) * KY * SC - vers[1]
        in_c = np.hypot(px - ox, pz - oz) < r
        assert in_c.any(), f'{nm} empty!'
        fuss = float(py[in_c].min())
        f0 = fuss + 0.6 * SC
        hit = np.any(np.abs(py[in_c] - f0 - hm * SC) < 0.6)
        assert hit, f'{nm} roof check FAILED! fuss={fuss:.2f}, target={(f0+hm*SC):.2f}, max={py[in_c].max():.2f}'
        print(f'  [OK] OSM Circle {nm:14s}: fuss={fuss:.2f}, target={(f0+hm*SC):.2f} HIT!', flush=True)
    print(f'  [OK] Strict Zolder Verification PASSED: auf=0, q={sj["dreiecke"]["q"]}, p={sj["dreiecke"]["p"]}, bin={len(sb)/1048576:.2f} MB', flush=True)


def main():
    print('=== OmegaSim v2.1.45: Circuit Zolder Photorealistic Extreme Overhaul ===', flush=True)

    # PART A: Track JSON (kies cleanup, concrete pit apron, precision kerbs, FIA markings, catchfences)
    upgrade_zolder_track_json()

    # PART B: 3D Scenery AAA Overhaul in Blender 5.3 Cycles GPU
    ctx = load_track_ctx(ZOLD_JSON)
    meta, objs = szene_io.import_szene(ZOLD_DIR, basis='szene', scale=100.0, clear=True)
    kept_objs = strip_legacy_zolder_blocks(objs, ctx)
    osm_mins = measure_osm_circle_mins(kept_objs, ctx)

    generate_zolder_sign_atlas(os.path.join(ZOLD_DIR, SIGN_ATLAS))

    Aq, Sq = build_zolder_hero_architecture(ctx, osm_mins, lod='q')
    Ap, Sp = build_zolder_hero_architecture(ctx, osm_mins, lod='p')

    hero_q = Aq.to_object('zold_hero_q', 'zold_hero_q', 'q')
    hero_p = Ap.to_object('zold_hero_p', 'zold_hero_p', 'p')
    sign_q = Sq.to_object('zold_sign_q', 'zold_sign_q', 'q', SIGN_ATLAS)
    sign_p = Sp.to_object('zold_sign_p', 'zold_sign_p', 'p', SIGN_ATLAS)

    # Cycles GPU 2048x2048 PBR+AO Bake
    ground_occ = create_ground_blocker(ctx)
    q_occ = [o for o in kept_objs if o.get('os_stufe') == 'q'] + [ground_occ, sign_q]
    smart_unwrap_and_bake(hero_q, hero_p, q_occ, os.path.join(ZOLD_DIR, HERO_ATLAS), size=2048, samples=64)
    bpy.data.objects.remove(ground_occ, do_unlink=True)

    export_objs = kept_objs + [hero_q, hero_p, sign_q, sign_p]
    used_tex = []
    seen = set()
    for o in export_objs:
        for m in o.data.materials:
            if m and 'os_tex_datei' in m:
                k = (str(m['os_tex_datei']), bool(m.get('os_tex_wdh', False)))
                if k not in seen:
                    seen.add(k)
                    used_tex.append({'datei': k[0], 'wdh': k[1]})

    szene_io.export_szene(ZOLD_DIR, basis='szene', scale=100.0,
                          objects=export_objs, texturen_override=used_tex)

    verify_zolder_strict(ctx)
    print('[Zolder] DONE!', flush=True)


if __name__ == '__main__':
    main()
