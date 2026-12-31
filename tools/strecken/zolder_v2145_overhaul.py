#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.47: Circuit Zolder Full-Lap Video Architect Overhaul (Real Onboard ScfhIFG6Bs8 + Rotating Wind Turbines).

Idempotent & deterministic AAA overhaul for Circuit Zolder:
  PART A — Track Precision, Dense Belgian Limburg Forest (~2,750 trees), Kerbs, Pit Apron, Barriers & Markings
           (img/strecken/zolder.json):
    1. Clean gravel trap belag (kies): remove all triangles intruding onto racing asphalt while preserving all
       real gravel traps flush behind the kerbs.
    2. Brushed-concrete Pit-Lane Apron (belag art='beton', quelle='boxenapron' — preserves exact 12-point G.g terrain
       height invariant with 0.0000 deviation).
    3. Precision Curvature-Verified Kerbs across all 16 corners & chicanes (100% verified at exact halb + 0.95).
    4. Complete FIA Pit-Lane & Circuit Markings + painted green/red/white chicane anti-cut apex aprons.
    5. Enriched Safety Barriers (mauern): FIA spectator catchfences ('zaun') in spectator & chicane zones.
    6. Dense Enclosing Belgian Limburg Forest (~2,600–3,000 trees in zolder.json 'baeume'):
       - Stratified multi-row pine & broadleaf forest hugging BOTH sides of the entire 4 km circuit (Start/Finish
         left embankment & behind Main Grandstand, behind Pit Complex into T1, Kleine Chicane concrete-wall backdrop,
         Sterrenwacht, Kanaalbocht, Bianchi, Sacramentsheuvel, Villeneuve, Terlamenbocht, Bolderberg Hairpin, Back
         Straight, Jacky Ickx Chicane).
       - Strict mathematical clearance: EVERY tree >= 35.5u from track centerline (> selftest 34.21u), clear of
         pit lane, all gravel traps, concrete pit apron, painted runoffs, all buildings, landmarks, and wind turbines.

  PART B — Real-Video AAA 3D Architecture & 5 Rotating Wind Turbines (img/strecken/zolder/szene.{json,bin}):
    1. Surgically strips ALL ugly boxy OSM office blocks along the extended Start/Finish corridor (right & left),
       preserving distant village/paddock OSM buildings (img/tex/b_* wdh: true, >= 6 textures for v1.9.55).
    2. Surgically strips the 5 static wind turbines & old blocky matte-blue Skylimit Tower out of lm_hero_q/p while
       preserving 100% of Velodroom, BMX hill, Solar Park, Bolderberg grandstand, Villeneuve Memorial & Albert Canal.
    3. Builds Real-Video (ScfhIFG6Bs8) Film-Reference Circuit Zolder Architecture (2048x2048 Cycles GPU PBR+AO atlas
       zolder_hero_v2145.webp + razor-sharp 2048x1024 signage & rotor atlas zolder_signs_v2145.webp):
       - Bold Crimson-Red (#A81A18) Start/Finish Pit Wall & Left Trackside Concrete Wall with white coping & crisp
         brand-free motorsport signage (CIRCUIT ZOLDER / GT WORLD / BELGIUM / OMEGASIM) + 6 Team Pit-Wall Bunkers.
       - Authentic Sleek Belgian Pit Complex (22 recessed FIA garages s=-335..-10) + North Pit-Exit Hospitality &
         Race Control Mezzanine Wing (s=-10..+235, exact 12m OSM Boxengebaeude roof datum!).
       - TWO Photorealistic Architectural Belgian Race Control & VIP Towers:
         * Left-side Skylimit / Race Control Tower at (-445, 495) directly framing Start/Finish
         * Right-side 28m OSM VIP / Race Control Tower at (-244.5, 238.7) (exact 28m OSM VIP Tower roof datum!)
         Weathered concrete cores, deeply recessed dark-tinted reflective smoked-glass curtain walls with crisp dark
         steel mullions, slender cantilevered metallic silver-gray deck fascias with thin crimson/white motorsport
         trim (ZERO chunky bright-blue blocks!), exterior steel balcony railings, 24-seg broadcast dish & masts.
       - Covered 10-Tier Main Grandstand (exact 11m OSM Tribuene roof datum!) + 2 Chicane Viewing Stands.
       - 5 Real-Video Iconic Zolder Bridges (STRICT ZERO vertices over road mind < halb!):
         * Start/Finish Arched White/Silver Truss Gantry + 5-Cluster FIA Start Lights
         * Pre-Kleine Dark Steel Arch Bridge (idx 1020)
         * Post-Kleine Concrete/Glazed Pedestrian Footbridge (idx 1205)
         * Back-Straight Bold Crimson-Red Bridge (idx 2110)
         * Back-Straight Cobalt-Blue Bridge (idx 2210)
       - Signature Zolder Chicane Walls & Props (Kleine Chicane, Villeneuve, Bolderberg, Jacky Ickx):
         * Bold alternating RED & WHITE beveled concrete/TecPro barrier blocks
         * Kleine Chicane tall weathered concrete retaining wall + trackside signage + lush overhanging hedge tops
         * Bolderberg Hairpin left weathered concrete retaining wall
         * Belted black/white FIA tire wall stacks + 3D low-profile red/white/yellow anti-cut sausage kerbs
       - 24 Crisp 3D Braking Distance Boards (150 / 100 / 50) + 14 FIA Marshal Posts.
    4. ALL 5 Wind Turbines Rebuilt to AAA Film-Reference Quality & Gently Rotating:
       - Static 32-seg (Q) / 16-seg (P) tapered tubular steel towers with crisp crimson aviation warning bands,
         bolted flange rings, beveled foundations, access doors, transformer kiosks & sculpted aerodynamic nacelles
         (merged into zold_hero_q/p for full Cycles PBR+AO baking!).
       - 5 Separate Rotating Rotor Objects (wt_rotor_0_q..4_q & wt_rotor_0_p..4_p), each with a smooth 24-seg ogive
         spinner + 3 cambered, twisted NACA 0018 airfoil blades with red aviation wingtips, carrying exact app-space
         os_dreh metadata (hub piv, 4.5-deg tilted unit spin ax, staggered radS [0.58..0.71], staggered phase ph).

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
from mathutils import Matrix, Vector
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

# Exact 5 Circuit Zolder Wind Turbines (world mx, mz, hub_h_m, rotor_d_m, yaw_rad, radS, ph)
# Ordered to match the 5 exact wind turbine sites along Albert Canal / E314 corridor
WIND_TURBINES = [
    (0, 'WT0_W2',   -1280.0,  310.0, 102.0, 92.0, 0.18, 0.58, 0.00),
    (1, 'WT1_NW',   -1180.0, -140.0,  96.0, 88.0, 0.10, 0.66, 1.35),
    (2, 'WT2_SW',   -1480.0, 1140.0,  92.0, 84.0, 0.20, 0.52, 2.70),
    (3, 'WT3_E314',  -960.0, -680.0,  90.0, 84.0, 0.22, 0.71, 4.10),
    (4, 'WT4_W1',   -1340.0,  740.0,  98.0, 88.0, 0.12, 0.61, 5.25),
]
SKYLIMIT_POS = (-445.0, 495.0)
ROTOR_TILT_DEG = 4.5  # Realistic upward shaft tilt like Vestas / Enercon turbines


def _srgb_lin(r, g, b):
    def c(x):
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b))


# Film-Reference Circuit Zolder Belgian Motorsport Linear-RGB Palette
C_CONC_LT     = _srgb_lin(0.62, 0.61, 0.59)
C_CONC_WETH   = _srgb_lin(0.52, 0.51, 0.49)
C_CONC_MID    = _srgb_lin(0.42, 0.41, 0.40)
C_CONC_DK     = _srgb_lin(0.24, 0.24, 0.25)
C_WHITE_ARC   = _srgb_lin(0.90, 0.90, 0.91)
C_TURB_WHITE  = _srgb_lin(0.92, 0.93, 0.94)
C_TURB_RED    = _srgb_lin(0.76, 0.11, 0.10)
C_ALUM_LT     = _srgb_lin(0.72, 0.75, 0.79)
C_SILVER_ARCH = _srgb_lin(0.64, 0.67, 0.71)
C_ALUM_MID    = _srgb_lin(0.44, 0.47, 0.52)
C_STEEL_DK    = _srgb_lin(0.14, 0.16, 0.19)
C_STEEL_MD    = _srgb_lin(0.27, 0.30, 0.34)
C_GAR_INT     = _srgb_lin(0.08, 0.09, 0.11)
C_GAR_SHU     = _srgb_lin(0.25, 0.27, 0.31)
C_GLASS_VIP   = _srgb_lin(0.07, 0.12, 0.18)
C_GLASS_RC    = _srgb_lin(0.05, 0.08, 0.12)
C_ZOLD_RED    = _srgb_lin(0.66, 0.10, 0.09)   # Authentic #A81A18 Zolder motorsport crimson
C_ZOLD_GOLD   = _srgb_lin(0.86, 0.66, 0.12)
C_ZOLD_NAVY   = _srgb_lin(0.10, 0.15, 0.24)
C_BRIDGE_DARK = _srgb_lin(0.16, 0.18, 0.21)
C_BRIDGE_BLUE = _srgb_lin(0.11, 0.30, 0.66)
C_SEAT_RED    = _srgb_lin(0.62, 0.10, 0.09)
C_SEAT_CHAR   = _srgb_lin(0.16, 0.18, 0.22)
C_SEAT_WHT    = _srgb_lin(0.76, 0.78, 0.81)
C_VOM_DARK    = _srgb_lin(0.05, 0.06, 0.08)
C_LED_WARM    = _srgb_lin(0.98, 0.95, 0.86)
C_BEACON_RED  = _srgb_lin(0.94, 0.16, 0.12)
C_CARBON      = _srgb_lin(0.10, 0.11, 0.13)
C_CANOPY_TN   = _srgb_lin(0.14, 0.17, 0.22)
C_RUBBER_BLK  = _srgb_lin(0.08, 0.08, 0.09)
C_KERB_YEL    = _srgb_lin(0.90, 0.74, 0.10)
C_HEDGE_DK    = _srgb_lin(0.11, 0.24, 0.08)
C_HEDGE_MID   = _srgb_lin(0.16, 0.33, 0.11)
C_HEDGE_LT    = _srgb_lin(0.22, 0.40, 0.13)
C_FIA_ORANGE  = _srgb_lin(0.94, 0.36, 0.04)
C_FIA_GREEN   = _srgb_lin(0.12, 0.68, 0.26)
C_GAR_WARM    = _srgb_lin(0.96, 0.88, 0.68)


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


def start_finish_basis(ctx):
    C = ctx['pts']
    p0, p1 = C[0], C[1]
    dl = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    tx, tz = (p1[0] - p0[0]) / dl, (p1[1] - p0[1]) / dl
    rx, rz = -tz, tx
    return p0, tx, tz, rx, rz


def osm_circle_centers(ctx):
    vers = ctx['vers']
    KX = 111320.0 * math.cos(math.radians(50.9895))
    KY = 110574.0
    specs = [
        ('Tribuene',      50.98875138, 5.25572606, 11.0, 60.0),
        ('Boxengebaeude', 50.98880638, 5.25445716, 12.0, 130.0),
        ('VIP Tower',     50.9892301,  5.25566646, 28.0, 30.0),
    ]
    out = {}
    for nm, lat, lon, hm, r in specs:
        ox = (lon - 5.2570) * KX * SC - vers[0]
        oz = -(lat - 50.9895) * KY * SC - vers[1]
        out[nm] = (ox, oz, hm, r)
    return out


# ================================================================================================
# PART A: ZOLDER TRACK PRECISION, KERBS, PIT APRON, BARRIERS, MARKINGS & BELGIAN LIMBURG FOREST
# ================================================================================================

def _point_in_tris_2d(px, pz, tris_xy, bboxes, margin=5.0):
    """Fast vectorized check whether point (px, pz) lies inside or within margin of any 2D triangle."""
    if len(tris_xy) == 0:
        return False
    m = (px >= bboxes[:, 0] - margin) & (px <= bboxes[:, 1] + margin) & \
        (pz >= bboxes[:, 2] - margin) & (pz <= bboxes[:, 3] + margin)
    if not np.any(m):
        return False
    cand = tris_xy[m]
    # Exact point-in-triangle OR distance to vertices/edges < margin
    a = cand[:, 0, :]
    b = cand[:, 1, :]
    c = cand[:, 2, :]
    p = np.array([px, pz], dtype=np.float64)
    v0 = c - a
    v1 = b - a
    v2 = p - a
    dot00 = np.einsum('ij,ij->i', v0, v0)
    dot01 = np.einsum('ij,ij->i', v0, v1)
    dot02 = np.einsum('ij,ij->i', v0, v2)
    dot11 = np.einsum('ij,ij->i', v1, v1)
    dot12 = np.einsum('ij,ij->i', v1, v2)
    denom = dot00 * dot11 - dot01 * dot01
    ok_d = np.abs(denom) > 1e-8
    inv = np.where(ok_d, 1.0 / np.where(ok_d, denom, 1.0), 0.0)
    u = (dot11 * dot02 - dot01 * dot12) * inv
    v = (dot00 * dot12 - dot01 * dot02) * inv
    if np.any(ok_d & (u >= -0.02) & (v >= -0.02) & (u + v <= 1.02)):
        return True
    # Check distance to each edge segment < margin
    m2 = margin * margin
    for p0_, p1_ in ((a, b), (b, c), (c, a)):
        e = p1_ - p0_
        el2 = np.einsum('ij,ij->i', e, e)
        t = np.clip(np.einsum('ij,ij->i', p - p0_, e) / np.where(el2 > 1e-8, el2, 1.0), 0.0, 1.0)
        proj = p0_ + e * t[:, None]
        d2 = np.sum((p - proj) ** 2, axis=1)
        if np.any(d2 < m2):
            return True
    return False


def generate_belgian_limburg_forest(ctx, d, kept_osm_pts=None):
    """Deterministically generates ~2,700–2,900 layered Belgian pine & mixed forest trees in zolder.json['baeume'].

    Format: [[x, z, h], ...] (exact schema consumed by src/60d-virtuell.js & src/60r-ultra-natur.js).
    Priority ordering: highest-visibility trackside framing trees (Start/Finish embankment & T1, Kleine Chicane
    retaining-wall backdrop, Bolderberg, Villeneuve, Jacky Ickx, Sterrenwacht, Kanaalbocht, Bianchi) come FIRST,
    followed by 2nd, 3rd, and 4th depth canopy rows + valid existing OSM forest!
    Strict clearance: EVERY tree >= 35.5u from track centerline (> selftest 34.21u), clear of pit bay, gravel
    traps, concrete pit apron, painted aprons, grandstands, pit complex, towers, landmarks, wind turbines, and OSM buildings.
    """
    C = ctx['pts']
    NR = ctx['nr']
    TG = ctx['tg']
    bucht = ctx['bucht']
    halb = ctx['halb']
    n = ctx['n']
    p0, tx, tz, rx, rz = start_finish_basis(ctx)

    def to_sq(mx, mz):
        dx, dz = mx - p0[0], mz - p0[1]
        return dx * tx + dz * tz, dx * rx + dz * rz

    # 1. Prebuild gravel + concrete apron + painted flaechen exclusion triangle array
    excl_tris_list = []
    for B in d.get('belag', []):
        raw_t = np.array(B.get('tri', []), dtype=np.float64).reshape(-1, 3, 2)
        if len(raw_t):
            excl_tris_list.append(raw_t)
    for fl in d.get('flaechen', []):
        dr = fl.get('dreiecke', [])
        if dr:
            arr = np.array(dr, dtype=np.float64).reshape(-1, 3, 2)
            if len(arr):
                excl_tris_list.append(arr)
    excl_tris = np.concatenate(excl_tris_list, axis=0) if excl_tris_list else np.zeros((0, 3, 2))
    excl_bb = np.zeros((len(excl_tris), 4), dtype=np.float64)
    if len(excl_tris):
        excl_bb[:, 0] = excl_tris[:, :, 0].min(axis=1)
        excl_bb[:, 1] = excl_tris[:, :, 0].max(axis=1)
        excl_bb[:, 2] = excl_tris[:, :, 1].min(axis=1)
        excl_bb[:, 3] = excl_tris[:, :, 1].max(axis=1)

    # Spatial hash for remaining OSM building vertices (kept_osm_pts: Nx2 array)
    osm_grid = {}
    OSM_CELL = 20.0
    if kept_osm_pts is not None and len(kept_osm_pts) > 0:
        for ox, oz in kept_osm_pts:
            k = (int(math.floor(ox / OSM_CELL)), int(math.floor(oz / OSM_CELL)))
            osm_grid.setdefault(k, []).append((float(ox), float(oz)))

    # Landmark & building exclusion circles (mx, mz, radius)
    excl_circles = [
        # 5 Wind Turbines
        (-1280.0,  310.0, 36.0),
        (-1180.0, -140.0, 36.0),
        (-1480.0, 1140.0, 36.0),
        ( -960.0, -680.0, 36.0),
        (-1340.0,  740.0, 36.0),
        # Skylimit Tower (slightly wider clearance so Start/Finish sightline frames the tower cleanly in forest!)
        (SKYLIMIT_POS[0], SKYLIMIT_POS[1], 36.0),
        (-428.0,  478.0, 22.0),   # Track-facing sightline pocket in front of Skylimit Tower
        (-244.5,  238.7, 32.0),
        # Non-WT Landmarks in lm_hero
        ( 342.0, -449.0, 96.0),   # Velodroom Heusden-Zolder
        ( 135.0,  -61.0, 62.0),   # Lotto BMX Starting Hill
        (-589.0, -490.0, 94.0),   # Solar Park
        (-460.0, 1280.0, 72.0),   # Bolderberg Grandstand
        ( 140.0,-1080.0, 26.0),   # Gilles Villeneuve Memorial
    ]
    # Add Chicane Viewing Stands (Kleine Chicane idx 1108 right, Jacky Ickx idx 2325 left)
    for idx_s, sg_s, dm_s in ((1108, 1, 22.0), (2325, -1, 24.0)):
        sx_ = float(C[idx_s, 0] + NR[idx_s, 0] * (sg_s * (halb + dm_s * SC)))
        sz_ = float(C[idx_s, 1] + NR[idx_s, 1] * (sg_s * (halb + dm_s * SC)))
        excl_circles.append((sx_, sz_, 48.0))
    # Add Bridge abutment pads
    for b_idx in (1020, 1205, 2110, 2210):
        for sg_b in (-1.0, 1.0):
            bx_ = float(C[b_idx, 0] + NR[b_idx, 0] * (sg_b * (halb + 6.2 * SC)))
            bz_ = float(C[b_idx, 1] + NR[b_idx, 1] * (sg_b * (halb + 6.2 * SC)))
            excl_circles.append((bx_, bz_, 14.0))

    # Track bbox limits matching vfRaumKasten(pts, 'rasen') so 100% of trees are rendered by vfBaeumeBauen
    # (Track bbox x=[-1045,1045], z=[-1210,1210] + R=285 -> K=[-1330,1330] x [-1495,1495], minus r+3 <= 11.4u)
    X_MIN, X_MAX = -1310.0, 1310.0
    Z_MIN, Z_MAX = -1475.0, 1475.0
    MIN_TRACK_DIST = halb + 1.0 + 12.0 * SC + 1.4  # 35.61u (strictly >= 35.6u > selftest 34.21u!)

    # Spatial grid for fast tree-to-tree spacing check
    tree_grid = {}
    T_CELL = 16.0
    # Store tuples (tier_id, sector_20, [x, z, h]) so we can spatially interleave around all 20 lap sectors!
    tagged_trees = []

    def is_valid_tree(x, z, min_sep=9.2):
        if x < X_MIN or x > X_MAX or z < Z_MIN or z > Z_MAX:
            return False, 0
        # 1. Track centerline + pit bay clearance (strictly >= 35.6u > selftest 34.21u everywhere!)
        d2 = (C[:, 0] - x) ** 2 + (C[:, 1] - z) ** 2
        bi = int(np.argmin(d2))
        dmin = math.sqrt(float(d2[bi]))
        req_d = MIN_TRACK_DIST + float(bucht[bi])
        if dmin < req_d:
            return False, bi
        # 2. Start/Finish Main Grandstand & Pit Complex + North Mezzanine Wing clearance
        s, q = to_sq(x, z)
        if (-290.0 < s < -10.0) and (-73.0 < q < 0.0):   # Main Grandstand footprint
            return False, bi
        if (-360.0 < s < 252.0) and (0.0 < q < 70.0):     # Pit Complex + North Wing + Pit Apron
            return False, bi
        # 3. Albert Canal water corridor (west of Kanaalbocht)
        if (-1365.0 < x < -1110.0) and (175.0 < z < 865.0):
            return False, bi
        # 4. Landmark, tower & chicane-stand exclusion circles
        for cx, cz, cr in excl_circles:
            if (x - cx) ** 2 + (z - cz) ** 2 < cr * cr:
                return False, bi
        # 5. Remaining distant OSM buildings clearance (10u buffer around building vertices)
        if osm_grid:
            gx, gz = int(math.floor(x / OSM_CELL)), int(math.floor(z / OSM_CELL))
            for dx_g in (-1, 0, 1):
                for dz_g in (-1, 0, 1):
                    lst = osm_grid.get((gx + dx_g, gz + dz_g))
                    if lst:
                        for ox, oz in lst:
                            if (x - ox) ** 2 + (z - oz) ** 2 < 100.0:  # 10u buffer
                                return False, bi
        # 6. Gravel traps, concrete pit apron & painted runoffs clearance (5.5u margin)
        if _point_in_tris_2d(x, z, excl_tris, excl_bb, margin=5.5):
            return False, bi
        # 7. Minimum spacing from already-placed trees
        gx, gz = int(math.floor(x / T_CELL)), int(math.floor(z / T_CELL))
        ms2 = min_sep * min_sep
        for dx_g in (-1, 0, 1):
            for dz_g in (-1, 0, 1):
                lst = tree_grid.get((gx + dx_g, gz + dz_g))
                if lst:
                    for tx_, tz_ in lst:
                        if (x - tx_) ** 2 + (z - tz_) ** 2 < ms2:
                            return False, bi
        return True, bi

    def try_add(x, z, h, tier_id, min_sep=9.2):
        ok, bi = is_valid_tree(x, z, min_sep=min_sep)
        if ok:
            rx_ = round(float(x), 1)
            rz_ = round(float(z), 1)
            rh_ = round(float(h), 1)
            sec20 = min(19, int(bi * 20 / n))
            tagged_trees.append((tier_id, sec20, [rx_, rz_, rh_]))
            k = (int(math.floor(rx_ / T_CELL)), int(math.floor(rz_ / T_CELL)))
            tree_grid.setdefault(k, []).append((rx_, rz_))
            return True
        return False

    rng = np.random.default_rng(214701)

    # --- TIER 0: CONTINUOUS FRONT-EDGE TRACKSIDE TREELINE AROUND 100% OF THE 4 KM CIRCUIT (BOTH SIDES!) ---
    # Every 4 indices (~11.5u) around all 2,570 centerline points + right behind wide gravel traps (T1, Kanaalbocht,
    # Bianchi, Sacramentsheuvel, Villeneuve, Terlamenbocht, Bolderberg, Jacky Ickx) so ZERO corners have bare horizons!
    for step_idx in range(0, n, 4):
        ii = step_idx % n
        for sg in (-1.0, 1.0):
            placed_front = False
            b_ext = float(bucht[ii]) if sg > 0 else 0.0
            # Try close front edge first (37..49u), then step just outside gravel traps/grandstands (52..88u)!
            for q_lo, q_hi, h_lo, h_hi in [
                (37.2, 48.0, 12.5, 21.0),
                (49.0, 66.0, 15.0, 23.5),
                (67.0, 88.0, 17.5, 25.5),
            ]:
                q_off = float(rng.uniform(q_lo, q_hi)) + b_ext
                sj = float(rng.uniform(-4.5, 4.5))
                mx = C[ii, 0] + NR[ii, 0] * (sg * q_off) + TG[ii, 0] * sj
                mz = C[ii, 1] + NR[ii, 1] * (sg * q_off) + TG[ii, 1] * sj
                if try_add(mx, mz, float(rng.uniform(h_lo, h_hi)), tier_id=0, min_sep=9.2):
                    placed_front = True
                    break
            # Dense Start/Finish embankment backdrop behind Main Grandstand & Pit Complex
            if not placed_front:
                q_off = float(rng.uniform(76.0, 96.0)) + b_ext
                sj = float(rng.uniform(-5.5, 5.5))
                mx = C[ii, 0] + NR[ii, 0] * (sg * q_off) + TG[ii, 0] * sj
                mz = C[ii, 1] + NR[ii, 1] * (sg * q_off) + TG[ii, 1] * sj
                try_add(mx, mz, float(rng.uniform(19.0, 26.5)), tier_id=0, min_sep=9.8)

    # --- TIER 1: DENSE 2ND CANOPY ROW AROUND 100% OF CIRCUIT (52..88u DEPTH, CLOSES TRUNK GAPS!) ---
    for step_idx in range(0, n, 5):
        ii = (step_idx + int(rng.integers(0, 5))) % n
        for sg in (-1.0, 1.0):
            b_ext = float(bucht[ii]) if sg > 0 else 0.0
            q_off = float(rng.uniform(53.0, 86.0)) + b_ext
            sj = float(rng.uniform(-7.0, 7.0))
            mx = C[ii, 0] + NR[ii, 0] * (sg * q_off) + TG[ii, 0] * sj
            mz = C[ii, 1] + NR[ii, 1] * (sg * q_off) + TG[ii, 1] * sj
            try_add(mx, mz, float(rng.uniform(17.5, 25.8)), tier_id=1, min_sep=10.5)

    # --- TIER 2: 3RD & 4TH LIMBURG HORIZON CANOPY LAYERS AROUND 100% OF CIRCUIT (86..175u DEPTH) ---
    depth_layers = [
        (86.0,  126.0, 19.5, 27.5, 6, 12.0),
        (124.0, 175.0, 20.5, 28.0, 8, 13.8),
    ]
    for q0, q1, h_lo, h_hi, step, sep in depth_layers:
        for step_idx in range(0, n, step):
            ii = (step_idx + int(rng.integers(0, step))) % n
            for sg in (-1.0, 1.0):
                b_ext = float(bucht[ii]) if sg > 0 else 0.0
                q_off = float(rng.uniform(q0, q1)) + b_ext
                sj = float(rng.uniform(-10.0, 10.0))
                mx = C[ii, 0] + NR[ii, 0] * (sg * q_off) + TG[ii, 0] * sj
                mz = C[ii, 1] + NR[ii, 1] * (sg * q_off) + TG[ii, 1] * sj
                try_add(mx, mz, float(rng.uniform(h_lo, h_hi)), tier_id=2, min_sep=sep)

    # --- TIER 3: BALANCED HORIZON FILLER TO TARGET ~2,930 TREES (BOOSTS LOWER-DENSITY SECTORS FIRST!) ---
    TARGET_TREES = 2930
    sec_counts = [0] * 20
    for _, sc20, _ in tagged_trees:
        sec_counts[sc20] += 1
    attempts = 0
    while len(tagged_trees) < TARGET_TREES and attempts < 9000:
        attempts += 1
        # Bias toward the sparsest of the 20 lap sectors so every single corner horizon is equally lush!
        if attempts % 3 != 0:
            min_sc = int(np.argmin(sec_counts))
            lo_i = int(min_sc * n / 20)
            hi_i = int((min_sc + 1) * n / 20)
            ii = int(rng.integers(lo_i, max(lo_i + 1, hi_i))) % n
        else:
            ii = int(rng.integers(0, n))
        sg = -1.0 if rng.random() < 0.5 else 1.0
        q_off = float(rng.uniform(65.0, 235.0))
        sj = float(rng.uniform(-16.0, 16.0))
        mx = C[ii, 0] + NR[ii, 0] * (sg * q_off) + TG[ii, 0] * sj
        mz = C[ii, 1] + NR[ii, 1] * (sg * q_off) + TG[ii, 1] * sj
        if try_add(mx, mz, float(rng.uniform(18.5, 28.0)), tier_id=3, min_sep=13.0):
            sec_counts[tagged_trees[-1][1]] += 1

    # --- SPATIAL ROUND-ROBIN INTERLEAVING ACROSS ALL 20 LAP SECTORS WITHIN EACH DEPTH TIER ---
    # Guarantees that:
    #   1) Desktop (baumMax=3000) renders ALL ~2,930 trees around 100% of the lap
    #   2) Mobile (leicht: even indices i%2==0, maxB=1560) gets dense front+2nd-row forest at EVERY SINGLE CORNER!
    #   3) Any prefix slice (e.g. first 1,500) is uniformly distributed across all 10% sectors!
    trees = []
    # Coprime stride 7 mod 20 spreads adjacent entries evenly around the loop
    sec_order = [(k * 7) % 20 for k in range(20)]
    for t_id in (0, 1, 2, 3):
        buckets = {s_i: [] for s_i in range(20)}
        for ti_, sc20, tr in tagged_trees:
            if ti_ == t_id:
                buckets[sc20].append(tr)
        for s_i in range(20):
            if buckets[s_i]:
                perm = rng.permutation(len(buckets[s_i]))
                buckets[s_i] = [buckets[s_i][idx_p] for idx_p in perm]
        ptrs = {s_i: 0 for s_i in range(20)}
        active = True
        while active:
            active = False
            for s_i in sec_order:
                p = ptrs[s_i]
                if p < len(buckets[s_i]):
                    trees.append(buckets[s_i][p])
                    ptrs[s_i] = p + 1
                    active = True

    trees = trees[:TARGET_TREES]
    print(f'  [Forest] Generated & spatially interleaved {len(trees)} Belgian Limburg forest trees (min track clearance >= {MIN_TRACK_DIST:.2f}u)', flush=True)
    return trees


def upgrade_zolder_track_json(kept_osm_pts=None):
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

    zolder_kerb_specs = [
        ('T1',   124,  208, -1),
        ('T1',   168,  248,  1),
        ('T2',   322,  416,  1),
        ('T2',   372,  446, -1),
        ('T3',   456,  542,  1),
        ('T3',   504,  578, -1),
        ('T4',   652,  750,  1),
        ('T4',   708,  788, -1),
        ('T5',  1076,  1116, -1),
        ('T6',  1110,  1146,  1),
        ('T6',  1128,  1180, -1),
        ('T7',  1298,  1382, -1),  # Sacramentsheuvel bold inner left kerb!
        ('T7',  1344,  1410,  1),  # Sacramentsheuvel outer right crest/exit kerb!
        ('T8',  1436,  1474,  1),  # Villeneuve Chicane R1
        ('T9',  1468,  1504, -1),  # Villeneuve Chicane L
        ('T10', 1496,  1548,  1),  # Villeneuve Chicane R2
        ('T10', 1522,  1576, -1),  # Villeneuve Chicane exit L
        ('T11', 1580,  1666,  1),  # Terlamenbocht inner R
        ('T11', 1628,  1708, -1),  # Terlamenbocht outer L
        ('T12', 1896,  1958,  1),
        ('T12', 1928,  1988, -1),
        ('T13', 1964,  2004, -1),
        ('T14', 2002,  2048,  1),
        ('T15', 2270,  2316, -1),  # Jacky Ickx L
        ('T16', 2308,  2364,  1),  # Jacky Ickx R
        ('T16', 2338,  2412, -1),  # Jacky Ickx exit L
        ('T16', 2416,  2472, -1),
    ]
    mk_kerbs = []
    for lbl, i0, i1, sg in zolder_kerb_specs:
        km = make_zolder_kerb(i0, i1, sg, lbl, step=2)
        if km:
            mk_kerbs.append(km)

    # --- 3. Complete FIA Pit-Lane & Circuit Technical Markings ---
    mk_tech = []
    def pt_at(idx, q_lat):
        ii = idx % n
        q = C[ii] + NR[ii] * q_lat
        return [round(float(q[0]), 2), round(float(q[1]), 2)]

    mk_tech.append({
        'quelle': 'v2145', 'b': 0.34, 'farbe': [0.95, 0.95, 0.93],
        'pts': [pt_at(k, 22.8) for k in range(2478, 2560, 2)]
    })
    mk_tech.append({
        'quelle': 'v2145', 'b': 0.24, 'farbe': [0.86, 0.86, 0.85],
        'pts': [pt_at(k, 28.4) for k in range(2482, 2556, 2)]
    })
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
    for k_lim in (2480, 2556):
        mk_tech.append({
            'quelle': 'v2145', 'b': 0.56, 'farbe': [0.88, 0.15, 0.14],
            'pts': [pt_at(k_lim, 15.8), pt_at(k_lim, 22.8)]
        })
        mk_tech.append({
            'quelle': 'v2145', 'b': 0.24, 'farbe': [0.96, 0.96, 0.95],
            'pts': [pt_at(k_lim + 1, 15.8), pt_at(k_lim + 1, 22.8)]
        })
    pe_pts = []
    for k_step in range(0, 28, 2):
        u = k_step / 26.0
        q_lat = halb + 0.50 + (1.0 - u) * 2.10
        pe_pts.append(pt_at((2564 + k_step) % n, q_lat))
    mk_tech.append({'quelle': 'v2145', 'b': 0.32, 'farbe': [0.95, 0.95, 0.94], 'pts': pe_pts})
    pi_pts = []
    for k_step in range(0, 22, 2):
        u = k_step / 20.0
        pi_pts.append(pt_at(2450 + k_step, halb + 0.45 + u * 2.20))
    mk_tech.append({'quelle': 'v2145', 'b': 0.30, 'farbe': [0.95, 0.95, 0.94], 'pts': pi_pts})
    for sc_i in (2446, 22):
        mk_tech.append({
            'quelle': 'v2145', 'b': 0.42, 'farbe': [0.95, 0.95, 0.93],
            'pts': [pt_at(sc_i, -halb + 0.25), pt_at(sc_i, halb - 0.25)]
        })

    z_braking = [
        ('EersteLinkse',  142,  1),
        ('Sterrenwacht',  340, -1),
        ('Kanaalbocht',   460, -1),
        ('Bianchi',       661, -1),
        ('KleineChicane', 1090, 1),
        ('Sacraments',    1335, 1),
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

    # --- 4. Painted Chicane Anti-Cut Apex Aprons (authentic Zolder green apron + red/white strips!) ---
    flaechen = [fl for fl in (d.get('flaechen') or []) if fl.get('quelle') != 'v2145']
    def add_chicane_apron(i0, i1, side_sg, q_in, q_out, solid_green=False, stripe_m=3.6):
        pal = ([0.14, 0.48, 0.24], [0.14, 0.48, 0.24], [0.14, 0.48, 0.24]) if solid_green else \
              ([0.14, 0.48, 0.24], [0.78, 0.13, 0.13], [0.91, 0.91, 0.90])
        buckets = {0: [], 1: [], 2: []}
        span = (i1 - i0) % n
        acc_m = 0.0
        for k in range(span):
            ia, ib = (i0 + k) % n, (i0 + k + 1) % n
            t0 = min(1.0, k / 3.0, (span - k + 1) / 3.0)
            t1 = min(1.0, (k + 1) / 3.0, (span - k) / 3.0)
            w0 = q_in + (q_out - q_in) * max(0.25, t0)
            w1 = q_in + (q_out - q_in) * max(0.25, t1)
            a0 = C[ia] + NR[ia] * (side_sg * q_in)
            a1 = C[ia] + NR[ia] * (side_sg * w0)
            b0 = C[ib] + NR[ib] * (side_sg * q_in)
            b1 = C[ib] + NR[ib] * (side_sg * w1)
            mc = (a0 + a1 + b0 + b1) * 0.25
            if float(np.hypot(C[:, 0] - mc[0], C[:, 1] - mc[1]).min()) < halb + 2.8:
                continue
            seg_m = float(math.hypot(C[ib, 0] - C[ia, 0], C[ib, 1] - C[ia, 1])) / SC
            ci = 0 if solid_green else (int(acc_m / stripe_m) % 3)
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

    # Real-video Zolder painted emerald-green anti-cut aprons (sb_m1..m3!)
    add_chicane_apron(174,  234,  1, halb + 3.4, halb + 7.2, solid_green=False, stripe_m=4.2)  # Eerste Linkse exit
    add_chicane_apron(1082, 1114, -1, halb + 3.3, halb + 7.8, solid_green=True)                # Kleine Chicane inner L
    add_chicane_apron(1113, 1142,  1, halb + 3.3, halb + 7.8, solid_green=True)                # Kleine Chicane inner R
    add_chicane_apron(1312, 1372, -1, halb + 3.3, halb + 7.2, solid_green=True)                # Sacramentsheuvel apex L
    add_chicane_apron(1442, 1472,  1, halb + 3.3, halb + 7.6, solid_green=True)                # Villeneuve Chicane R1
    add_chicane_apron(1471, 1500, -1, halb + 3.3, halb + 7.6, solid_green=True)                # Villeneuve Chicane L
    add_chicane_apron(1501, 1542,  1, halb + 3.3, halb + 7.2, solid_green=True)                # Villeneuve Chicane R2 exit
    add_chicane_apron(1590, 1656,  1, halb + 3.3, halb + 7.0, solid_green=True)                # Terlamenbocht inner R
    add_chicane_apron(2276, 2312, -1, halb + 3.3, halb + 7.8, solid_green=True)                # Jacky Ickx Chicane L
    add_chicane_apron(2312, 2358,  1, halb + 3.3, halb + 7.8, solid_green=True)                # Jacky Ickx Chicane R

    # --- 5. Enrich Zolder mauern with full-lap FIA Catchfences ('zaun') & Tire Walls ('reifen') ---
    mauern = [m for m in d.get('mauern', []) if m.get('quelle') != 'v2145']
    catch_spans = [
        (2460, 2568, -1, 15.5),  # Main Grandstand front catchfence
        (0,     125, -1, 14.5),  # Start straight -> Eerste Linkse left
        (125,   248,  1, 18.0),  # T1 Eerste Linkse outer right spectator catchfence
        (128,   244, -1, 15.0),  # T1 Eerste Linkse left exit catchfence
        (335,   445, -1, 18.0),  # Sterrenwacht outer catchfence
        (465,   575, -1, 18.5),  # Kanaalbocht outer catchfence
        (485,   615,  1, 14.5),  # Kanaalbocht right catchfence
        (665,   775, -1, 19.0),  # Bianchi outer catchfence
        (940,  1075, -1, 14.5),  # Pre-Kleine approach left catchfence
        (940,  1070,  1, 14.8),  # Pre-Kleine approach right catchfence
        (1070, 1185,  1, 15.0),  # Kleine Chicane right spectator catchfence
        (1080, 1200, -1, 13.5),  # Kleine Chicane left retaining-wall fence
        (1255, 1425, -1, 14.8),  # Sacramentsheuvel left catchfence
        (1265, 1425,  1, 15.2),  # Sacramentsheuvel right catchfence
        (1435, 1560, -1, 16.0),  # Villeneuve Chicane left spectator catchfence
        (1440, 1565,  1, 15.2),  # Villeneuve Chicane right catchfence
        (1575, 1715, -1, 19.8),  # Terlamenbocht outer left catchfence behind gravel trap
        (1580, 1710,  1, 15.0),  # Terlamenbocht inner right catchfence
        (1840, 1985, -1, 14.0),  # Bolderberg Hairpin concrete-wall & outer catchfence
        (2030, 2265, -1, 15.2),  # Backstraight left spectator catchfence
        (2030, 2265,  1, 15.2),  # Backstraight right spectator catchfence
        (2270, 2455, -1, 15.5),  # Jacky Ickx Chicane left spectator catchfence
        (2270, 2445,  1, 15.5),  # Jacky Ickx Chicane right catchfence
    ]
    for i0, i1, sg, off_m in catch_spans:
        z_pts = []
        for k in range(i0, i1 + 1, 4):
            ii = k % n
            q = C[ii] + NR[ii] * (sg * (halb + off_m * SC))
            if float(np.hypot(C[:, 0] - q[0], C[:, 1] - q[1]).min()) < halb + 10.0 * SC:
                continue
            z_pts.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        if len(z_pts) >= 3:
            mauern.append({'art': 'zaun', 'quelle': 'v2145', 'pts': z_pts})

    # Additional FIA tire walls ('reifen') behind outer gravel traps where sparse
    reifen_spans = [
        (142,   226,  1, 15.8),  # T1 Eerste Linkse outer gravel-trap tire wall
        (1290, 1378,  1, 12.8),  # Sacramentsheuvel outer tire wall
        (1588, 1696, -1, 17.5),  # Terlamenbocht outer gravel-trap tire wall
    ]
    for i0, i1, sg, off_m in reifen_spans:
        r_pts = []
        for k in range(i0, i1 + 1, 4):
            ii = k % n
            q = C[ii] + NR[ii] * (sg * (halb + off_m * SC))
            if float(np.hypot(C[:, 0] - q[0], C[:, 1] - q[1]).min()) < halb + 9.0 * SC:
                continue
            r_pts.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        if len(r_pts) >= 3:
            mauern.append({'art': 'reifen', 'quelle': 'v2145', 'pts': r_pts})

    d['markierungen'] = mk_kerbs + mk_tech
    d['flaechen'] = flaechen
    d['mauern'] = mauern

    # --- 6. Uniform Spatially-Interleaved Belgian Limburg Forest (~2,930 trees in zolder.json 'baeume') ---
    d['baeume'] = generate_belgian_limburg_forest(ctx, d, kept_osm_pts=kept_osm_pts)

    d.setdefault('echt', {})['v'] = '2.1.47'
    d['echt']['randsteine'] = 'v2.1.47: Full-Lap Video Overhaul — Praezisions-Kerbs, Gruene Schikanen-Auslaeufe, Vollrunden-Catchfences & 2930 Limburg-Wald-Baeume'

    json.dump(d, open(ZOLD_JSON, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print(f'  Wrote {ZOLD_JSON} ({os.path.getsize(ZOLD_JSON)/1024:.1f} KB) | trees={len(d["baeume"])} | kerbs={len(mk_kerbs)} | tech={len(mk_tech)} | flaechen={len(flaechen)} | mauern={len(mauern)}', flush=True)


# ================================================================================================
# PART B: ULTRA-SHARP 2048x1024 SIGNAGE, WALLS, BRIDGES & WIND-TURBINE ROTOR ATLAS
# ================================================================================================

SIGN_W = 2048
SIGN_H = 1024


def _font(sz, bold=True):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, sz)
    except Exception:
        return ImageFont.load_default()


def _paint_fia_optical_lens(buf, cx, cy, r_bezel, lit=True):
    """Paints a single photorealistic circular FIA optical start light lens onto an isotropic float32 RGB buffer."""
    H_b, W_b, _ = buf.shape
    x0 = max(0, int(math.floor(cx - r_bezel * 1.14)))
    x1 = min(W_b, int(math.ceil(cx + r_bezel * 1.14)))
    y0 = max(0, int(math.floor(cy - r_bezel * 1.14)))
    y1 = min(H_b, int(math.ceil(cy + r_bezel * 1.14)))
    if x1 <= x0 or y1 <= y0:
        return
    xx = (np.arange(x0, x1, dtype=np.float32) + 0.5 - cx) / float(r_bezel)
    yy = (np.arange(y0, y1, dtype=np.float32) + 0.5 - cy) / float(r_bezel)
    dx, dy = np.meshgrid(xx, yy)
    r = np.hypot(dx, dy)
    aa = max(1.35 / float(r_bezel), 0.012)

    def ss(a, b, v):
        t = np.clip((v - a) / max(1e-6, b - a), 0.0, 1.0)
        return t * t * (3.0 - 2.0 * t)

    sub = buf[y0:y1, x0:x1].copy()

    # Soft recessed drop shadow onto pod housing
    sh_m = (1.0 - ss(0.98, 1.13, r)) * ss(0.94, 1.01, r)
    sub *= (1.0 - 0.34 * sh_m * np.clip(0.55 + 0.45 * dy, 0.25, 1.0))[:, :, None]

    # Chamfered anodized dark gunmetal mounting bezel (r <= 1.00)
    m_bez = 1.0 - ss(1.00 - aa, 1.00 + aa, r)
    rim_lit = np.clip(0.56 - 0.36 * dy - 0.14 * dx, 0.18, 1.0)
    bez_col = (np.array([26.0, 29.0, 34.0], np.float32)[None, None, :] +
               np.array([42.0, 45.0, 52.0], np.float32)[None, None, :] * rim_lit[:, :, None])
    bev_hi = np.exp(-((r - 0.965) / 0.028) ** 2) * np.clip(0.65 - 0.55 * dy, 0.0, 1.0)
    bez_col += bev_hi[:, :, None] * np.array([26.0, 28.0, 34.0], np.float32)
    sub = sub * (1.0 - m_bez[:, :, None]) + bez_col * m_bez[:, :, None]

    # Deep matte-black recessed cylindrical visor socket (r <= 0.90)
    m_cav = 1.0 - ss(0.90 - aa, 0.90 + aa, r)
    cav_col = np.full_like(sub, (9.0, 10.0, 12.0))
    if lit:
        spill = np.exp(-((r - 0.82) / 0.075) ** 2) * (0.45 + 0.55 * np.clip(dy + 0.4, 0.0, 1.0))
        cav_col += spill[:, :, None] * np.array([108.0, 14.0, 10.0], np.float32)
    else:
        bot_lip = np.clip((dy - 0.15) / 0.75, 0.0, 1.0) * ss(0.76, 0.90, r)
        cav_col += bot_lip[:, :, None] * np.array([16.0, 18.0, 22.0], np.float32)
    sub = sub * (1.0 - m_cav[:, :, None]) + cav_col * m_cav[:, :, None]

    # Circular optical Fresnel / LED matrix lens (r <= 0.82)
    r_lens = 0.82
    m_lens = 1.0 - ss(r_lens - aa, r_lens + aa, r)
    rn = np.clip(r / r_lens, 0.0, 1.2)
    led_grid = np.clip(0.5 + 0.5 * np.cos(dx * 21.0) * np.cos(dy * 21.0), 0.0, 1.0)
    fresnel = 0.5 + 0.5 * np.cos(rn * 17.0)
    diode_mod = 0.90 + 0.14 * led_grid * (1.0 - ss(0.72, 0.96, rn)) + 0.03 * fresnel

    if lit:
        c_rim  = np.array([118.0,   7.0,  10.0], np.float32)
        c_mid  = np.array([238.0,  22.0,  16.0], np.float32)
        c_core = np.array([255.0,  74.0,  34.0], np.float32)
        c_hot  = np.array([255.0, 152.0,  86.0], np.float32)
        t_rm = 1.0 - ss(0.54, 1.00, rn)
        lens_col = c_rim[None, None, :] * (1.0 - t_rm[:, :, None]) + c_mid[None, None, :] * t_rm[:, :, None]
        t_co = np.exp(-((rn / 0.50) ** 2.2))
        lens_col = lens_col * (1.0 - 0.72 * t_co[:, :, None]) + c_core[None, None, :] * (0.72 * t_co[:, :, None])
        t_ht = np.exp(-((rn / 0.25) ** 2.0))
        lens_col = lens_col * (1.0 - 0.58 * t_ht[:, :, None]) + c_hot[None, None, :] * (0.58 * t_ht[:, :, None])
        lens_col *= diode_mod[:, :, None]
    else:
        c_rim  = np.array([20.0,  5.0,  7.0], np.float32)
        c_core = np.array([62.0, 14.0, 14.0], np.float32)
        t_co = 1.0 - ss(0.15, 0.96, rn)
        lens_col = (c_rim[None, None, :] * (1.0 - t_co[:, :, None]) +
                    c_core[None, None, :] * t_co[:, :, None]) * (0.88 + 0.18 * led_grid[:, :, None])

    # Subtle overhead cylindrical sun-visor shadow crescent (keeps full glowing red disc 100% round at distance!)
    visor_d = dy + 0.66 - 0.16 * (dx * dx)
    visor_sh = (0.68 if lit else 0.42) + (0.32 if lit else 0.58) * ss(-0.14, 0.14, visor_d)
    lens_col *= visor_sh[:, :, None]

    # Convex glass specular glint (upper-left)
    spec_r = np.hypot((dx + 0.27) * 1.15, (dy + 0.26) * 1.65)
    spec = np.exp(-((spec_r / 0.145) ** 2.0)) * (1.0 - ss(0.68, 0.88, rn))
    spec_col = np.array([255.0, 228.0, 212.0], np.float32) if lit else np.array([148.0, 166.0, 192.0], np.float32)
    lens_col += spec[:, :, None] * (0.46 if lit else 0.36) * spec_col[None, None, :]

    sub = sub * (1.0 - m_lens[:, :, None]) + lens_col * m_lens[:, :, None]
    buf[y0:y1, x0:x1] = np.clip(sub, 0.0, 255.0)


def _render_zolder_fia_visor_bar_ss(w_3d, h_3d, out_w, out_h, ss_h=400):
    """Renders Zolder's 5-cluster FIA start light visor bar on an isotropic 3D-proportional canvas
    (5988x400 -> 1020x100 LANCZOS) so every circular lens projects to an EXACT 1.000:1.000 circle!"""
    a_3d = float(w_3d) / float(h_3d)
    H_ss = int(ss_h)
    W_ss = int(round(H_ss * a_3d))
    ppm = H_ss / float(h_3d)  # exact isotropic pixels per 3D meter!

    yy = np.linspace(0.0, 1.0, H_ss, dtype=np.float32)[:, None]
    bg = np.array([14.0, 16.0, 20.0], np.float32)[None, None, :] * (0.90 + 0.16 * (1.0 - yy[:, :, None]))
    bar_im = Image.fromarray(np.clip(np.broadcast_to(bg, (H_ss, W_ss, 3)).copy(), 0, 255).astype(np.uint8), 'RGB')
    bdr = ImageDraw.Draw(bar_im)

    # Top Belgian crimson accent rail (y=0..6% -> ~24px at 400ss, ~6px at 100px)
    top_off = int(round(H_ss * 0.06))
    bdr.rectangle([0, 0, W_ss, top_off], fill=(176, 26, 24))
    bdr.rectangle([0, top_off - 4, W_ss, top_off], fill=(112, 16, 16))
    # Subtle structural rail behind the 5 pods
    rail_y = top_off + int(round((H_ss - top_off) * 0.5))
    rail_hh = max(12, int(round(0.11 * ppm)))
    bdr.rectangle([int(W_ss * 0.18), rail_y - rail_hh, int(W_ss * 0.82), rail_y + rail_hh], fill=(24, 27, 33))

    # 5 FIA Start Light Pods centered neatly between the left/right TIME clocks over the starting grid!
    usable_h_m = (H_ss - top_off) / ppm
    pod_h_m = usable_h_m * 0.93      # ~1.12 m tall in 3D
    pod_w_m = pod_h_m * 1.06         # ~1.19 m wide in 3D
    pitch_m = 1.90                   # 5 pods span ~8.79 m centered over 12m track!
    cx_mid = W_ss * 0.5
    cy_mid = top_off + (H_ss - top_off) * 0.5
    r_corn = max(6, int(round(0.046 * ppm)))
    frm_w = max(4, int(round(0.022 * ppm)))

    lens_centers = []
    for k in range(-2, 3):
        pcx = cx_mid + k * pitch_m * ppm
        phw = pod_w_m * 0.5 * ppm
        phh = pod_h_m * 0.5 * ppm
        px0, py0 = int(round(pcx - phw)), int(round(cy_mid - phh))
        px1, py1 = int(round(pcx + phw)), int(round(cy_mid + phh))
        sh_o = max(4, int(round(0.022 * ppm)))
        bdr.rounded_rectangle([px0 + sh_o, py0 + sh_o, px1 + sh_o, py1 + sh_o], radius=r_corn, fill=(6, 7, 9))
        bdr.rounded_rectangle([px0, py0, px1, py1], radius=r_corn, fill=(21, 24, 29), outline=(82, 88, 100), width=frm_w)
        in_p = frm_w + max(2, int(round(0.014 * ppm)))
        bdr.rounded_rectangle([px0 + in_p, py0 + in_p, px1 - in_p, py1 - in_p],
                              radius=max(3, r_corn - in_p // 2), fill=(17, 19, 24), outline=(36, 40, 48), width=max(2, frm_w // 2))
        bdr.line([(px0 + in_p * 2, int(round(cy_mid))), (px1 - in_p * 2, int(round(cy_mid)))],
                 fill=(34, 38, 46), width=max(2, int(round(0.010 * ppm))))

        # 2x2 circular optical FIA lenses (top 2 dimmed standby, bottom 2 blazing luminous FIA red!)
        r_bezel = min(pod_w_m * 0.194, pod_h_m * 0.198) * ppm
        col_dx = pod_w_m * 0.222 * ppm
        row_dy = pod_h_m * 0.232 * ppm
        for r_i, dy_s in enumerate((-row_dy, +row_dy)):
            for dx_s in (-col_dx, +col_dx):
                lens_centers.append((pcx + dx_s, cy_mid + dy_s, r_bezel, r_i == 1))

    buf = np.asarray(bar_im, dtype=np.float32).copy()
    for lx, ly, rb, is_lit in lens_centers:
        _paint_fia_optical_lens(buf, lx, ly, rb, lit=is_lit)
    out_ss = Image.fromarray(np.clip(np.round(buf), 0, 255).astype(np.uint8), 'RGB')
    return out_ss.resize((int(out_w), int(out_h)), Image.LANCZOS)


def generate_zolder_sign_atlas(out_path):
    W, H = SIGN_W, SIGN_H
    im = Image.new('RGB', (W, H), (22, 26, 32))
    dr = ImageDraw.Draw(im)

    # ==========================================================================================
    # LEFT HALF (x = 0..1024, y = 0..1024)
    # ==========================================================================================

    # --- 1. Start/Finish Arched White/Silver Steel Truss Gantry + 5-Cluster FIA Start Lights (0..1024, 0..256) ---
    # Matching sb_m3 row 4 col 5: crisp bright white/silver arched open steel truss + checkered accents + 5 FIA light pods!
    dr.rectangle([0, 0, 1024, 256], fill=(234, 237, 242))
    # Subtle arched open steel lattice truss header across top & shoulders
    dr.rectangle([0, 0, 1024, 34], fill=(34, 40, 48))
    dr.rectangle([0, 0, 1024, 10], fill=(238, 241, 246))
    dr.rectangle([0, 26, 1024, 34], fill=(176, 26, 24))
    for tx_s in range(0, 1024, 32):
        dr.line([(tx_s, 10), (tx_s + 16, 26)], fill=(214, 220, 228), width=3)
        dr.line([(tx_s + 16, 10), (tx_s + 32, 26)], fill=(214, 220, 228), width=3)
    # Main crisp bright white/silver arch banner band (y=34..154)
    dr.rectangle([0, 34, 1024, 154], fill=(244, 246, 249))
    # Dark shadowed recessed open steel lattice truss wings at both ends (x=0..158, x=866..1024)
    for lx0, lx1 in ((0, 158), (866, 1024)):
        dr.rectangle([lx0, 34, lx1, 154], fill=(38, 44, 54))
        dr.rectangle([lx0, 34, lx1, 46], fill=(234, 237, 242))
        dr.rectangle([lx0, 142, lx1, 154], fill=(234, 237, 242))
        for sx in range(lx0 + 6, lx1 - 14, 26):
            dr.line([(sx, 46), (sx + 24, 142)], fill=(224, 228, 236), width=5)
            dr.line([(sx + 24, 46), (sx, 142)], fill=(224, 228, 236), width=5)
            dr.line([(sx, 46), (sx, 142)], fill=(196, 202, 212), width=3)
    # Crisp checkered racing flag accent columns flanking the main title
    for cx_chk in (160, 844):
        for r_c in range(6):
            for c_c in range(2):
                col_c = (18, 20, 24) if ((r_c + c_c) % 2 == 0) else (244, 246, 249)
                dr.rectangle([cx_chk + c_c * 10, 36 + r_c * 19, cx_chk + (c_c + 1) * 10, 36 + (r_c + 1) * 19], fill=col_c)
    # Twin dark digital race clock displays
    for cx0 in (186, 756):
        dr.rounded_rectangle([cx0, 44, cx0 + 82, 142], radius=5, fill=(12, 14, 18), outline=(72, 78, 88), width=3)
        dr.text((cx0 + 16, 52), 'TIME', font=_font(15), fill=(190, 204, 224))
        dr.text((cx0 + 6, 80), '1:28.4', font=_font(23), fill=(255, 72, 42))
        dr.text((cx0 + 16, 114), 'RACE', font=_font(14), fill=(76, 232, 125))
    # Bold dark-charcoal & Belgian crimson LIMBURG CIRCUIT title (100% trademark-free!)
    f_big = _font(50)
    t1 = 'LIMBURG CIRCUIT'
    bb1 = dr.textbbox((0, 0), t1, font=f_big)
    dr.text(((1024 - (bb1[2] - bb1[0])) / 2 - bb1[0], 42), t1, font=f_big, fill=(16, 20, 26))
    f_sub = _font(21)
    t2 = 'BELGIUM  •  GT SERIES  •  OMEGASIM'
    bb2 = dr.textbbox((0, 0), t2, font=f_sub)
    dr.text(((1024 - (bb2[2] - bb2[0])) / 2 - bb2[0], 112), t2, font=f_sub, fill=(176, 24, 22))

    # Lower band (y=154..256): Dark Start-Light Visor Bar with 5 Glowing Crimson FIA Start-Light Clusters
    # Gantry panel UV (2..1022, 2..254) = 1020x252 px maps to 35.400u x 5.95935u (19.187m x 3.230m).
    # Therefore y=154..254 (100px) maps to 19.1870m x 1.28175m -> isotropic 5988x400 SS canvas gives EXACT 1.000:1.000 circles!
    dr.rectangle([0, 154, 1024, 256], fill=(14, 16, 20))
    dr.rectangle([0, 154, 1024, 160], fill=(176, 26, 24))
    z_fia_im = _render_zolder_fia_visor_bar_ss(w_3d=35.4000 / SC, h_3d=(3.2300 * 100.0 / 252.0), out_w=1020, out_h=100, ss_h=400)
    im.paste(z_fia_im, (2, 154))

    # --- 2. Post-Kleine Concrete/Glazed Pedestrian Footbridge Fascia (0..512, 256..448) ---
    dr.rectangle([0, 256, 512, 448], fill=(208, 210, 206))
    dr.rectangle([0, 256, 512, 284], fill=(236, 238, 240))
    dr.rectangle([0, 284, 512, 294], fill=(172, 26, 24))
    dr.rectangle([0, 420, 512, 448], fill=(172, 174, 170))
    # Glazed window strip with dark aluminum mullions
    dr.rectangle([14, 298, 498, 414], fill=(26, 38, 52))
    for gx in range(14, 500, 34):
        dr.polygon([(gx, 298), (gx + 12, 298), (gx - 10, 414), (gx - 22, 414)], fill=(40, 56, 76))
        dr.rectangle([gx, 298, gx + 4, 414], fill=(142, 148, 156))
    dr.rectangle([136, 320, 376, 392], fill=(236, 238, 242), outline=(34, 38, 44), width=3)
    f_pbr = _font(36)
    bb_pbr = dr.textbbox((0, 0), 'LIMBURG', font=f_pbr)
    dr.text((256 - (bb_pbr[2] - bb_pbr[0]) / 2 - bb_pbr[0], 338), 'LIMBURG', font=f_pbr, fill=(22, 25, 30))

    # --- 3. Ultra-Legible Braking Distance Boards: 150, 100, 50 (white bg + red/black diagonal top stripe + giant bold black numerals!) ---
    def draw_board(x0, y0, num_str, bars):
        dr.rectangle([x0, y0, x0 + 256, y0 + 192], fill=(248, 249, 250))
        # Red/black diagonal warning top stripe (y0+4 .. y0+34)
        dr.rectangle([x0 + 4, y0 + 4, x0 + 252, y0 + 34], fill=(198, 24, 22))
        for sx in range(-32, 256, 36):
            poly = [
                (max(x0 + 4, min(x0 + 252, x0 + sx)), y0 + 34),
                (max(x0 + 4, min(x0 + 252, x0 + sx + 18)), y0 + 34),
                (max(x0 + 4, min(x0 + 252, x0 + sx + 32)), y0 + 4),
                (max(x0 + 4, min(x0 + 252, x0 + sx + 14)), y0 + 4),
            ]
            dr.polygon(poly, fill=(16, 18, 22))
        # Crisp outer black frame
        dr.rectangle([x0 + 2, y0 + 2, x0 + 254, y0 + 190], outline=(16, 18, 22), width=6)
        # Giant bold black numerals centered cleanly in white field
        fn = _font(124 if len(num_str) <= 2 else 112)
        bb_n = dr.textbbox((0, 0), num_str, font=fn)
        tw, th = bb_n[2] - bb_n[0], bb_n[3] - bb_n[1]
        dr.text((x0 + (256 - tw) / 2 - bb_n[0], y0 + 36 + (120 - th) / 2 - bb_n[1]), num_str, font=fn, fill=(10, 12, 16))
        # Red FIA distance countdown slashes at bottom
        for b in range(bars):
            bx = x0 + 22 + b * 38
            dr.polygon([(bx, y0 + 180), (bx + 22, y0 + 180), (bx + 32, y0 + 160), (bx + 10, y0 + 160)], fill=(198, 24, 22))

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

    # --- 5. Pit Bay Number Plates 01..36 (512..1024, 448..640 — 3 rows x 12 cols for South 01..22 + North 23..36!) ---
    f_bay = _font(23)
    f_pit = _font(10)
    cw = 512.0 / 12.0
    ch = 192.0 / 3.0
    for idx_b in range(36):
        ci = idx_b % 12
        ri = idx_b // 12
        bx0 = int(512 + ci * cw)
        bx1 = int(512 + (ci + 1) * cw)
        by0 = int(448 + ri * ch)
        by1 = int(448 + (ri + 1) * ch)
        dr.rectangle([bx0, by0, bx1, by1], fill=(20, 23, 28), outline=(232, 234, 240), width=2)
        dr.rectangle([bx0 + 2, by0 + 2, bx1 - 2, by0 + 12], fill=(176, 26, 24))
        dr.rectangle([bx0 + 2, by0 + 12, bx1 - 2, by0 + 16], fill=(238, 192, 28))
        dr.text((bx0 + 9, by0 + 18), 'PIT', font=f_pit, fill=(192, 206, 228))
        ns = f'{idx_b + 1:02d}'
        bb_b = dr.textbbox((0, 0), ns, font=f_bay)
        dr.text((bx0 + (bx1 - bx0 - (bb_b[2] - bb_b[0])) / 2 - bb_b[0], by0 + 30), ns, font=f_bay, fill=(248, 250, 254))

    # --- 6. Illuminated VIP Tower Vertical LED Leaderboard (0..384, 640..1024) ---
    dr.rectangle([0, 640, 384, 1024], fill=(10, 12, 16))
    dr.rectangle([8, 648, 376, 1016], outline=(176, 28, 26), width=4)
    dr.rectangle([12, 652, 372, 696], fill=(168, 24, 22))
    dr.text((24, 660), 'POS   LIMBURG 24H   L24', font=_font(22), fill=(246, 248, 252))
    codes = ['LMB', 'OMG', 'BEL', 'GTR', 'SIM', 'APX', 'PRO', 'VEC', 'REV', 'KRT', 'OMD', 'RCR']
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

    # --- 7A. Deep Recessed Pit Garage Workshop Interior Backplate (384..768, 640..1024) ---
    # Warm recessed LED workshop lighting, dark interior cavity depth, tool chests, tire racks & glowing telemetry!
    dr.rectangle([384, 640, 768, 1024], fill=(24, 26, 32))
    # Subtle warm ceiling light spill gradient on upper rear wall
    for gy_w in range(640, 810, 6):
        f_w = max(0.0, 1.0 - (gy_w - 640) / 170.0)
        c_r = int(28 + 68 * f_w); c_g = int(30 + 62 * f_w); c_b = int(36 + 44 * f_w)
        dr.rectangle([384, gy_w, 768, gy_w + 6], fill=(c_r, c_g, c_b))
    # Bright warm-white overhead garage LED light bars
    dr.rectangle([404, 650, 566, 672], fill=(255, 244, 214))
    dr.rectangle([586, 650, 748, 672], fill=(255, 244, 214))
    # Structural wall panel joints + Belgian motorsport wall stripe
    for px in range(384, 768, 64):
        dr.line([(px, 682), (px, 956)], fill=(18, 20, 25), width=3)
    dr.rectangle([384, 804, 768, 818], fill=(176, 26, 24))
    dr.rectangle([384, 818, 768, 826], fill=(238, 192, 28))
    # Workshop tool cabinets & stacked slick tire racks
    for cx in (402, 514, 642):
        dr.rectangle([cx, 856, cx + 96, 976], fill=(44, 48, 56), outline=(14, 16, 20), width=3)
        dr.rectangle([cx + 4, 860, cx + 92, 876], fill=(168, 28, 26))
        for dy in range(884, 968, 20):
            dr.rectangle([cx + 8, dy, cx + 88, dy + 13], fill=(66, 72, 84))
    # Glowing team telemetry displays mounted on back wall
    for sx in (418, 616):
        dr.rectangle([sx, 718, sx + 128, 784], fill=(14, 34, 62), outline=(92, 106, 124), width=3)
        dr.line([(sx + 10, 762), (sx + 44, 736), (sx + 80, 764), (sx + 116, 732)], fill=(72, 232, 148), width=3)
    # Epoxy checkered pit garage floor strip at bottom
    dr.rectangle([384, 976, 768, 1024], fill=(48, 52, 58))
    for fx_g in range(384, 768, 32):
        dr.rectangle([fx_g, 984, fx_g + 16, 1004], fill=(32, 35, 40))

    # --- 7B. Glazed Dark-Reflective VIP Upper Lounge Curtain Wall (768..1024, 640..1024) ---
    # Drawn into isolated 256x384 sub-image and pasted cleanly so diagonal sky reflections NEVER bleed into 7A!
    vip_im = Image.new('RGB', (256, 384), (14, 22, 34))
    vdr = ImageDraw.Draw(vip_im)
    vdr.rectangle([6, 14, 250, 66], fill=(34, 36, 44))
    for lx_v in (22, 96, 170):
        vdr.rectangle([lx_v, 28, lx_v + 56, 42], fill=(212, 178, 118))
    vdr.rectangle([6, 240, 250, 378], fill=(10, 15, 22))
    for rx_s in range(-40, 310, 72):
        vdr.polygon([(rx_s, 4), (rx_s + 26, 4), (rx_s - 48, 380), (rx_s - 74, 380)], fill=(28, 44, 66))
        vdr.polygon([(rx_s + 30, 4), (rx_s + 40, 4), (rx_s - 34, 380), (rx_s - 44, 380)], fill=(42, 62, 88))
    for mx_v in (0, 64, 128, 192, 252):
        vdr.rectangle([mx_v, 0, mx_v + 6, 384], fill=(24, 28, 34))
        vdr.line([(mx_v + 6, 0), (mx_v + 6, 384)], fill=(68, 78, 92), width=1)
    for my_v in (0, 90, 250, 374):
        vdr.rectangle([0, my_v, 256, my_v + 8], fill=(24, 28, 34))
        vdr.line([(0, my_v + 8), (256, my_v + 8)], fill=(78, 90, 106), width=1)
    im.paste(vip_im, (768, 640))

    # ==========================================================================================
    # RIGHT HALF (x = 1024..2048, y = 0..1024): REAL-VIDEO WALLS, BRIDGES & WIND TURBINE ROTORS
    # ==========================================================================================

    def draw_crimson_wall_banner(y0, y1, texts):
        """Authentic Circuit Zolder #A81A18 crimson concrete pit/trackside wall signage (100% trademark-free!)."""
        dr.rectangle([1024, y0, 2048, y1], fill=(168, 26, 24))
        # Crisp white concrete top coping bar & subtle weathered bottom curb
        dr.rectangle([1024, y0, 2048, y0 + 18], fill=(238, 239, 241))
        dr.rectangle([1024, y0 + 18, 2048, y0 + 22], fill=(122, 18, 16))
        dr.rectangle([1024, y1 - 14, 2048, y1], fill=(118, 22, 20))
        # Diagonal subtle Belgian motorsport chevron accents + panel joints
        seg_w = 1024 // len(texts)
        for i, txt in enumerate(texts):
            sx0 = 1024 + i * seg_w
            sx1 = sx0 + seg_w
            if i > 0:
                dr.line([(sx0, y0 + 18), (sx0, y1 - 14)], fill=(128, 20, 18), width=3)
            # Crisp diagonal racing stripes at panel edge
            dr.polygon([(sx0 + 10, y1 - 16), (sx0 + 28, y1 - 16), (sx0 + 44, y0 + 24), (sx0 + 26, y0 + 24)],
                       fill=(238, 238, 240))
            dr.polygon([(sx0 + 34, y1 - 16), (sx0 + 44, y1 - 16), (sx0 + 60, y0 + 24), (sx0 + 50, y0 + 24)],
                       fill=(236, 190, 32))
            f_w = _font(38 if len(txt) >= 14 else 44)
            bb = dr.textbbox((0, 0), txt, font=f_w)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            dr.text((sx0 + 60 + (seg_w - 72 - tw) * 0.5 - bb[0], y0 + 20 + (y1 - y0 - 34 - th) * 0.5 - bb[1]),
                    txt, font=f_w, fill=(246, 247, 249))

    # --- 8. Bold Crimson-Red Pit Wall Signage (1024..2048, 0..160) ---
    draw_crimson_wall_banner(0, 160, ['LIMBURG CIRCUIT', 'GT SERIES'])
    # --- 9. Bold Crimson-Red Left Trackside Wall Signage (1024..2048, 160..320) ---
    draw_crimson_wall_banner(160, 320, ['BELGIUM', 'OMEGASIM'])

    # --- 10. Pre-Kleine Dark Steel Arch Bridge Banner (1024..2048, 320..480) [sb_m1 row 2 col 5] ---
    dr.rectangle([1024, 320, 2048, 480], fill=(32, 36, 42))
    dr.rectangle([1024, 320, 2048, 334], fill=(176, 26, 24))
    dr.rectangle([1024, 468, 2048, 480], fill=(210, 214, 220))
    for sx in range(1040, 2036, 64):
        dr.line([(sx, 334), (sx + 32, 468)], fill=(48, 54, 64), width=3)
        dr.line([(sx + 32, 334), (sx, 468)], fill=(48, 54, 64), width=3)
    dr.rectangle([1216, 344, 1856, 456], fill=(22, 25, 30), outline=(196, 202, 212), width=3)
    t_pk = 'LIMBURG CIRCUIT  •  BELGIUM'
    f_pk = _font(40)
    bb_pk = dr.textbbox((0, 0), t_pk, font=f_pk)
    dr.text((1536 - (bb_pk[2] - bb_pk[0]) / 2 - bb_pk[0], 376), t_pk, font=f_pk, fill=(244, 246, 250))

    # --- 11. Back-Straight Bold Crimson-Red Bridge Banner (1024..2048, 480..640) [sb_m3 row 1 col 3] ---
    dr.rectangle([1024, 480, 2048, 640], fill=(174, 26, 24))
    dr.rectangle([1024, 480, 2048, 496], fill=(240, 242, 245))
    dr.rectangle([1024, 624, 2048, 640], fill=(240, 242, 245))
    dr.polygon([(1040, 620), (1120, 620), (1165, 500), (1085, 500)], fill=(238, 240, 244))
    dr.polygon([(1928, 620), (2008, 620), (1963, 500), (1883, 500)], fill=(238, 240, 244))
    t_rb = 'LIMBURG CIRCUIT  •  GT SERIES'
    f_rb = _font(42)
    bb_rb = dr.textbbox((0, 0), t_rb, font=f_rb)
    dr.text((1536 - (bb_rb[2] - bb_rb[0]) / 2 - bb_rb[0], 534), t_rb, font=f_rb, fill=(248, 249, 252))

    # --- 12. Back-Straight Cobalt-Blue Bridge Banner (1024..2048, 640..800) [sb_m3 row 2 col 2] ---
    dr.rectangle([1024, 640, 2048, 800], fill=(24, 72, 162))
    dr.rectangle([1024, 640, 2048, 656], fill=(240, 242, 245))
    dr.rectangle([1024, 784, 2048, 800], fill=(240, 242, 245))
    dr.rectangle([1024, 656, 2048, 666], fill=(238, 192, 32))
    t_bb = 'OMEGASIM  •  BELGIAN GT SERIES'
    f_bb = _font(42)
    bb_bb = dr.textbbox((0, 0), t_bb, font=f_bb)
    dr.text((1536 - (bb_bb[2] - bb_bb[0]) / 2 - bb_bb[0], 696), t_bb, font=f_bb, fill=(248, 250, 254))

    # --- 13. Full-Lap Brand-Free Trackside Motorsport Barrier Boards (1024..1536, 800..940) ---
    # High-contrast alternating Crisp White & Crimson motorsport barrier panels with checkered accents (ZERO brand logos!)
    dr.rectangle([1024, 800, 1536, 940], fill=(244, 245, 247))
    dr.rectangle([1024, 800, 1200, 940], fill=(244, 245, 247))   # White panel: CIRCUIT ZOLDER
    dr.rectangle([1200, 800, 1372, 940], fill=(176, 24, 22))    # Crimson panel: GT WORLD BELGIUM
    dr.rectangle([1372, 800, 1536, 940], fill=(244, 245, 247))  # White panel: ENDURANCE OMEGASIM
    dr.rectangle([1024, 800, 1536, 812], fill=(176, 24, 22))
    dr.rectangle([1024, 928, 1536, 940], fill=(22, 26, 32))
    # Subtle checkered vertical divider bands at panel joints
    for jx in (1192, 1364):
        for r_j in range(7):
            for c_j in range(2):
                col_j = (18, 20, 24) if ((r_j + c_j) % 2 == 0) else (244, 245, 247)
                dr.rectangle([jx + c_j * 8, 812 + r_j * 16, jx + (c_j + 1) * 8, 812 + (r_j + 1) * 16], fill=col_j)
    dr.text((1034, 830), 'LIMBURG', font=_font(31), fill=(176, 24, 22))
    dr.text((1036, 872), 'CIRCUIT', font=_font(32), fill=(18, 22, 28))
    dr.text((1210, 830), 'GT SERIES', font=_font(27), fill=(248, 249, 252))
    dr.text((1224, 874), 'BELGIUM', font=_font(26), fill=(242, 198, 44))
    dr.text((1388, 832), 'ENDURANCE', font=_font(21), fill=(18, 22, 28))
    dr.text((1390, 874), 'OMEGASIM', font=_font(23), fill=(176, 24, 22))

    # --- 14. Race Control Tower Architectural Sign (1536..2048, 800..940) ---
    dr.rectangle([1536, 800, 2048, 940], fill=(24, 28, 34))
    dr.rectangle([1536, 800, 2048, 814], fill=(176, 26, 24))
    dr.rectangle([1536, 926, 2048, 940], fill=(182, 188, 196))
    dr.text((1578, 824), 'RACE CONTROL', font=_font(44), fill=(244, 246, 250))
    dr.text((1608, 880), 'LIMBURG CIRCUIT', font=_font(28), fill=(214, 218, 224))

    # --- 15. Wind Turbine Rotor Albedo Swatches (1024..2048, 940..1024) ---
    # Satin fiberglass turbine white + subtle composite seam | Bold aviation crimson tip | Machined root collar gray
    dr.rectangle([1024, 940, 1408, 1024], fill=(234, 236, 239))
    for gy in range(944, 1024, 12):
        dr.line([(1024, gy), (1408, gy)], fill=(226, 229, 233), width=1)
    dr.rectangle([1408, 940, 1728, 1024], fill=(196, 28, 24))
    dr.rectangle([1728, 940, 2048, 1024], fill=(178, 184, 192))

    kb = cycles_utils.save_webp(im, out_path, quality=88, alpha=False) / 1024.0
    print(f'[Signs] Saved crisp {W}x{H} Zolder signage & rotor atlas: {out_path} ({kb:.1f} KB)', flush=True)
    return im


# ================================================================================================
# ARCHITECTURAL BMESH BUILDERS (SMOOTH >= 24-SEG CYLINDERS, LOFTED SHELLS, BEVELED BOXES)
# ================================================================================================

class ArchBM:
    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('ar_col')
        self.mat = self.bm.loops.layers.float_color.new('ar_mat')

    def _paint(self, faces, col_lin, mat_t, smooth=False):
        c4 = (float(col_lin[0]), float(col_lin[1]), float(col_lin[2]), 1.0)
        m4 = (float(mat_t), 0.5, 0.0, 1.0)
        for f in faces:
            if smooth:
                f.smooth = True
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
        self._paint(faces, col_lin, mat_t)
        if bevel_m > 0.005:
            edges = list({e for fc in faces for e in fc.edges})
            res = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel_m * SC, offset_type='OFFSET',
                                  segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
            all_f = {fc for fc in faces if fc.is_valid} | set(res.get('faces', []))
            for v in res.get('verts', []):
                if v.is_valid:
                    all_f.update(v.link_faces)
            faces = [fc for fc in all_f if fc.is_valid]
            self._paint(faces, col_lin, mat_t)
        return faces

    def add_rot_box(self, center_bl, size_xyz, rot_mat, col_lin, mat_t=MAT_CONC, bevel_u=0.0, bevel_segs=1, smooth=False):
        """Centered 3D oriented box with optional smooth bevels (used for wind turbine nacelles, kiosks, towers)."""
        sx, sy, sz = size_xyz
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        c = Vector(center_bl)
        loc = [
            Vector((-hx, -hy, -hz)), Vector(( hx, -hy, -hz)), Vector(( hx,  hy, -hz)), Vector((-hx,  hy, -hz)),
            Vector((-hx, -hy,  hz)), Vector(( hx, -hy,  hz)), Vector(( hx,  hy,  hz)), Vector((-hx,  hy,  hz)),
        ]
        vs = [self.bm.verts.new(c + (rot_mat @ p if rot_mat is not None else p)) for p in loc]
        f_idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)]
        faces = [self.bm.faces.new((vs[a], vs[b], vs[c_], vs[d])) for a, b, c_, d in f_idx]
        self._paint(faces, col_lin, mat_t, smooth=smooth)
        if bevel_u > 0.01:
            edges = list({e for fc in faces for e in fc.edges})
            res = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel_u, offset_type='OFFSET',
                                  segments=bevel_segs, profile=0.5, affect='EDGES', clamp_overlap=True)
            all_f = {fc for fc in faces if fc.is_valid} | set(res.get('faces', []))
            for v in res.get('verts', []):
                if v.is_valid:
                    all_f.update(v.link_faces)
            faces = [fc for fc in all_f if fc.is_valid]
            self._paint(faces, col_lin, mat_t, smooth=smooth)
        return faces

    def add_sloped_wall(self, p0_bl, p1_bl, right_bl, thick_u, y_bot0, y_bot1, y_top0, y_top1, col_lin, mat_t=MAT_CONC):
        """Sloped concrete wall segment seamlessly matching downhill road elevation from p0 to p1 (zero stair-steps!)."""
        r = Vector((right_bl[0], right_bl[1], 0.0)).normalized()
        ht = thick_u * 0.5
        a0 = Vector((p0_bl[0], p0_bl[1], y_bot0))
        a1 = Vector((p1_bl[0], p1_bl[1], y_bot1))
        b0 = Vector((p0_bl[0], p0_bl[1], y_top0))
        b1 = Vector((p1_bl[0], p1_bl[1], y_top1))
        corners = [
            a0 - r * ht, a1 - r * ht, a1 + r * ht, a0 + r * ht,
            b0 - r * ht, b1 - r * ht, b1 + r * ht, b0 + r * ht,
        ]
        vs = [self.bm.verts.new(p) for p in corners]
        f_idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)]
        faces = [self.bm.faces.new((vs[a], vs[b], vs[c], vs[d])) for a, b, c, d in f_idx]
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

    def add_cyl_vertical(self, cx, cy, z0, z1, r0, r1, segs, col_lin, mat_t=MAT_STEEL, smooth=True, cap0=False, cap1=True):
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
        self._paint(faces, col_lin, mat_t, smooth=smooth)
        caps = []
        if cap0 and r0 > 1e-4:
            caps.append(self.bm.faces.new(tuple(reversed(ring0))))
        if cap1 and r1 > 1e-4:
            caps.append(self.bm.faces.new(tuple(ring1)))
        if caps:
            self._paint(caps, col_lin, mat_t, smooth=False)
        return faces + caps

    def add_cyl_axis(self, p0, p1, r0, r1, segs, col_lin, mat_t=MAT_STEEL, smooth=True, cap0=True, cap1=True):
        v0, v1 = Vector(p0), Vector(p1)
        ax = v1 - v0
        L = ax.length
        if L < 1e-4:
            return []
        d = ax / L
        up = Vector((0.0, 0.0, 1.0)) if abs(d.z) < 0.95 else Vector((1.0, 0.0, 0.0))
        u = d.cross(up).normalized()
        v = d.cross(u).normalized()
        ring0, ring1 = [], []
        for k in range(segs):
            a = k * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            off = u * ca + v * sa
            ring0.append(self.bm.verts.new(v0 + off * r0))
            ring1.append(self.bm.verts.new(v1 + off * r1))
        faces = []
        for k in range(segs):
            kn = (k + 1) % segs
            faces.append(self.bm.faces.new((ring0[k], ring0[kn], ring1[kn], ring1[k])))
        self._paint(faces, col_lin, mat_t, smooth=smooth)
        caps = []
        if cap0 and r0 > 1e-4:
            caps.append(self.bm.faces.new(tuple(reversed(ring0))))
        if cap1 and r1 > 1e-4:
            caps.append(self.bm.faces.new(tuple(ring1)))
        if caps:
            self._paint(caps, col_lin, mat_t, smooth=False)
        return faces + caps

    def add_loft_rings(self, rings, col_fn, mat_t=MAT_STEEL, smooth=True, cap0=False, cap1=False):
        vrings = [[self.bm.verts.new(Vector(p)) for p in ring] for ring in rings]
        n_r = len(vrings)
        n_s = len(vrings[0])
        for j in range(n_r - 1):
            for i in range(n_s):
                inxt = (i + 1) % n_s
                f = self.bm.faces.new((vrings[j][i], vrings[j][inxt], vrings[j + 1][inxt], vrings[j + 1][i]))
                self._paint([f], col_fn(j, i), mat_t, smooth=smooth)
        if cap0:
            f0 = self.bm.faces.new(tuple(reversed(vrings[0])))
            self._paint([f0], col_fn(0, 0), mat_t, smooth=False)
        if cap1:
            f1 = self.bm.faces.new(tuple(vrings[-1]))
            self._paint([f1], col_fn(n_r - 2, 0), mat_t, smooth=False)

    def add_parabolic_dish(self, center_bl, aim_dir_bl, radius_u, segs, col_lin, mat_t=MAT_STEEL):
        """24-seg broadcast satellite dish with feed horn (for VIP & Race Control Tower rooftops!)."""
        c = Vector(center_bl)
        d = Vector(aim_dir_bl).normalized()
        up = Vector((0.0, 0.0, 1.0)) if abs(d.z) < 0.95 else Vector((1.0, 0.0, 0.0))
        u = d.cross(up).normalized()
        v = d.cross(u).normalized()
        rings = []
        for j in range(5):
            t = (j + 0.15) / 4.15
            rr = radius_u * t
            zz = 0.28 * radius_u * (t * t)
            rings.append([c + (u * math.cos(k * math.tau / segs) + v * math.sin(k * math.tau / segs)) * rr + d * zz
                          for k in range(segs)])
        self.add_loft_rings(rings, lambda j, i: col_lin, mat_t=mat_t, smooth=True, cap0=True, cap1=False)
        # Feed horn tripod mast
        self.add_cyl_axis(c, c + d * (radius_u * 0.72), radius_u * 0.06, radius_u * 0.10, 8, C_STEEL_DK, MAT_STEEL)

    def add_organic_bush_cluster(self, center_bl, fwd_bl, right_bl, rx_u, ry_u, rz_u, col_lin, rng, segs=8, rings_n=4):
        """Natural smooth-shaded sculpted multi-lobe organic bush/hedge mound (replaces boxy retaining-wall cubes!)."""
        f = Vector((fwd_bl[0], fwd_bl[1], 0.0)).normalized()
        r = Vector((right_bl[0], right_bl[1], 0.0)).normalized()
        u = Vector((0.0, 0.0, 1.0))
        c = Vector(center_bl)
        rings = []
        for j in range(rings_n + 1):
            phi = -0.15 * math.pi + (0.65 * math.pi) * (j / float(rings_n))
            cp = math.cos(phi)
            sp = math.sin(phi)
            # Taper softly to rounded crown tip at top
            rad_s = max(0.08, cp)
            ring = []
            for i in range(segs):
                th = i * math.tau / segs + (j % 2) * (math.pi / segs)
                jit = 0.84 + float(rng.uniform(0.0, 0.32)) if 0 < j < rings_n else 0.96
                lx = math.cos(th) * rad_s * rx_u * jit
                ly = math.sin(th) * rad_s * ry_u * jit
                lz = max(0.0, (sp + 0.35) / 1.35) * rz_u * (0.90 + float(rng.uniform(0.0, 0.18)))
                ring.append(c + f * lx + r * ly + u * lz)
            rings.append(ring)
        self.add_loft_rings(rings, lambda j, i: col_lin, mat_t=MAT_CONC, smooth=True, cap0=False, cap1=True)

    def to_object(self, name, os_name, stufe):
        # Keep clean quads through smart_project & Cycles bake so partner triangles share vertices & UVs!
        # (szene_io.export_szene triangulates cleanly via calc_loop_triangles while preserving 100% shared quad corners!)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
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
    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def add_quad_uv(self, p0, p1, p2, p3, px0, py0, px1, py1, tex_w=float(SIGN_W), tex_h=float(SIGN_H)):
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
# PART C: 5 SEPARATE ROTATING WIND TURBINE ROTORS (wt_rotor_0..4 WITH EXACT os_dreh)
# ================================================================================================

def _wind_turbine_frame(ctx, mx, mz, hub_h_m, yaw_rad):
    bz = dem_height(ctx, mx, mz)
    base_bl = Vector((mx, -mz, bz))
    rot = Matrix.Rotation(yaw_rad, 3, 'Z')
    tilt_m = Matrix.Rotation(math.radians(-ROTOR_TILT_DEG), 3, 'Y')
    r_mat = rot @ tilt_m
    hub_bl = base_bl + rot @ Vector((4.25 * SC, 0.0, (hub_h_m + 0.32) * SC))
    ax_bl = (r_mat @ Vector((1.0, 0.0, 0.0))).normalized()
    # Exact szene_io._bl_to_app_pos / _bl_to_app_nrm transform!
    piv_app = [round(float(hub_bl.x / 100.0), 6), round(float(hub_bl.z / 100.0), 6), round(float(-hub_bl.y / 100.0), 6)]
    ax_raw = np.array([ax_bl.x, ax_bl.z, -ax_bl.y], dtype=np.float64)
    ax_raw /= np.linalg.norm(ax_raw)
    ax_app = [round(float(ax_raw[0]), 6), round(float(ax_raw[1]), 6), round(float(ax_raw[2]), 6)]
    return bz, base_bl, rot, r_mat, hub_bl, piv_app, ax_app


def add_wind_turbine_static(A, ctx, mx, mz, hub_h_m, yaw_rad, lod='q'):
    """Builds AAA 32-seg (Q) / 16-seg (P) static Wind Turbine tower + foundation + nacelle into ArchBM."""
    is_q = (lod == 'q')
    segs = 32 if is_q else 16
    bz, base_bl, rot, _, _, _, _ = _wind_turbine_frame(ctx, mx, mz, hub_h_m, yaw_rad)

    def P(x, y, z):
        return base_bl + rot @ Vector((x * SC, y * SC, z * SC))

    # 1. Grounded beveled concrete foundation plinth (sunk -5m) + base collar + access door + transformer kiosk
    A.add_cyl_vertical(base_bl.x, base_bl.y, bz - 5.0 * SC, bz + 1.45 * SC, 6.2 * SC, 5.4 * SC,
                       16 if is_q else 8, C_CONC_WETH, MAT_CONC, smooth=False, cap0=False, cap1=True)
    A.add_cyl_vertical(base_bl.x, base_bl.y, bz + 1.40 * SC, bz + 2.15 * SC, 3.15 * SC, 2.65 * SC,
                       segs, C_CONC_DK, MAT_CONC, smooth=True, cap0=False, cap1=True)
    if is_q:
        A.add_rot_box(P(2.45, 0.0, 3.0), (0.65 * SC, 1.35 * SC, 2.4 * SC), rot, C_STEEL_DK, MAT_STEEL, bevel_u=0.05 * SC)
        A.add_rot_box(P(2.78, 0.0, 2.95), (0.12 * SC, 0.95 * SC, 2.05 * SC), rot, C_ALUM_LT, MAT_STEEL)
        A.add_rot_box(P(4.4, -2.5, 1.7), (2.4 * SC, 1.7 * SC, 1.9 * SC), rot, C_WHITE_ARC, MAT_CONC, bevel_u=0.06 * SC)
        A.add_rot_box(P(4.4, -2.5, 2.7), (2.55 * SC, 1.85 * SC, 0.18 * SC), rot, C_STEEL_DK, MAT_STEEL)

    # 2. Smooth 32-seg tapered tubular steel tower with 2 crisp Belgian crimson aviation warning bands!
    z_tw0 = 2.05
    z_tw1 = hub_h_m - 1.4
    n_st = 8 if is_q else 5
    rings = []
    for j in range(n_st + 1):
        t = j / float(n_st)
        rr = 2.38 * (1.0 - t) + 1.38 * t
        zz = z_tw0 + t * (z_tw1 - z_tw0)
        rings.append([P(math.cos(i * math.tau / segs) * rr, math.sin(i * math.tau / segs) * rr, zz)
                      for i in range(segs)])

    def tw_col(j, i):
        t = (j + 0.5) / float(n_st)
        if 0.37 <= t <= 0.49 or 0.62 <= t <= 0.74:
            return C_TURB_RED
        if t < 0.10:
            return C_WHITE_ARC
        return C_TURB_WHITE

    A.add_loft_rings(rings, tw_col, mat_t=MAT_STEEL, smooth=True, cap0=False, cap1=True)

    # 4 raised horizontal bolted flange seam rings + dark yaw bearing collar
    f_segs = 24 if is_q else 12
    for ft in ((0.25, 0.50, 0.75, 0.99) if is_q else (0.50, 0.99)):
        fr = 2.38 * (1.0 - ft) + 1.38 * ft
        fz = z_tw0 + ft * (z_tw1 - z_tw0)
        A.add_cyl_vertical(base_bl.x, base_bl.y, bz + (fz - 0.22) * SC, bz + (fz + 0.22) * SC,
                           (fr + 0.16) * SC, (fr + 0.16) * SC, f_segs,
                           C_STEEL_DK if ft > 0.9 else C_WHITE_ARC, MAT_STEEL, smooth=True, cap0=True, cap1=True)

    # 3. Sculpted beveled aerodynamic nacelle housing + rear louvered cooler + anemometer + beacons
    hz = hub_h_m
    A.add_rot_box(P(-1.0, 0.0, hz + 0.28), (10.0 * SC, 3.85 * SC, 3.75 * SC), rot,
                  C_TURB_WHITE, MAT_STEEL, bevel_u=0.88 * SC, bevel_segs=2 if is_q else 1, smooth=True)
    A.add_rot_box(P(-5.65, 0.0, hz + 0.62), (2.2 * SC, 3.35 * SC, 2.55 * SC), rot,
                  C_STEEL_DK, MAT_STEEL, bevel_u=0.32 * SC, bevel_segs=1, smooth=False)
    A.add_cyl_vertical(base_bl.x, base_bl.y, bz + (hz - 2.0) * SC, bz + (hz - 0.85) * SC,
                       1.68 * SC, 1.80 * SC, segs, C_STEEL_DK, MAT_STEEL, smooth=True)
    # Crimson aviation stripe band around rear of nacelle + twin rooftop beacons & anemometer mast
    A.add_rot_box(P(-3.6, 0.0, hz + 0.28), (0.85 * SC, 3.92 * SC, 3.80 * SC), rot,
                  C_TURB_RED, MAT_STEEL, bevel_u=0.20 * SC)
    if is_q:
        A.add_rot_box(P(-2.4, 0.0, hz + 2.28), (1.8 * SC, 1.15 * SC, 0.34 * SC), rot, C_ALUM_MID, MAT_STEEL, bevel_u=0.05 * SC)
        A.add_cyl_axis(P(-4.6, 0.0, hz + 2.0), P(-4.6, 0.0, hz + 4.4), 0.07 * SC, 0.04 * SC, 8, C_ALUM_LT, MAT_STEEL)
        A.add_cyl_axis(P(-4.6, -0.75, hz + 4.0), P(-4.6, 0.75, hz + 4.0), 0.04 * SC, 0.04 * SC, 6, C_ALUM_LT, MAT_STEEL)
        for by_b in (-0.85, 0.85):
            A.add_cyl_axis(P(-3.8, by_b, hz + 2.08), P(-3.8, by_b, hz + 2.85), 0.16 * SC, 0.12 * SC, 12, C_BEACON_RED, MAT_CONC)
    else:
        A.add_cyl_axis(P(-3.6, 0.0, hz + 2.05), P(-3.6, 0.0, hz + 2.90), 0.20 * SC, 0.14 * SC, 8, C_BEACON_RED, MAT_CONC)


def build_wind_turbine_rotors(ctx, lod='q'):
    """Builds 5 separate rotating wind-turbine rotor objects (wt_rotor_0..4) for the given LOD ('q' or 'p').
    Each rotor has:
      - Smooth 24-seg (Q) / 14-seg (P) ogive parabolic spinner nose cone (white + red tip)
      - 3 sculpted cambered & twisted NACA 0018 airfoil blades with red aviation wingtips
      - Clean UV mapping into SIGN_ATLAS turbine white/red/gray swatches
      - Exact app-space os_dreh custom property: {"piv": [px,py,pz], "ax": [ax,ay,az], "radS": ..., "ph": ...}
    """
    is_q = (lod == 'q')
    sp_segs = 24 if is_q else 14
    sp_st = 7 if is_q else 4
    b_prof_n = 16 if is_q else 10
    b_stat_n = 12 if is_q else 6

    # Precompute cambered NACA 0018 airfoil unit profile
    prof = []
    for k in range(b_prof_n):
        th = k * math.tau / b_prof_n
        xc = 0.5 * (1.0 - math.cos(th))
        yt = 5.0 * 0.20 * (0.2969 * math.sqrt(max(1e-5, xc)) - 0.1260 * xc
                           - 0.3516 * xc ** 2 + 0.2843 * xc ** 3 - 0.1015 * xc ** 4)
        sgn = 1.0 if math.sin(th) >= 0 else -1.0
        camber = 0.048 * math.sin(math.pi * xc)
        prof.append((xc - 0.32, sgn * yt + camber))

    # Swatch UV boxes in 2048x1024 SIGN_ATLAS (white, aviation red, machined root gray)
    def uv_box(px0, py0, px1, py1):
        return (px0 / float(SIGN_W), 1.0 - py1 / float(SIGN_H),
                px1 / float(SIGN_W), 1.0 - py0 / float(SIGN_H))

    UV_WHT = uv_box(1036, 950, 1396, 1014)
    UV_RED = uv_box(1420, 950, 1716, 1014)
    UV_GRY = uv_box(1740, 950, 2036, 1014)

    mat_rotor = bpy.data.materials.get(f'mat_rotor_{SIGN_ATLAS}')
    if mat_rotor is None:
        mat_rotor = bpy.data.materials.new(f'mat_rotor_{SIGN_ATLAS}')
        mat_rotor['os_tex_datei'] = SIGN_ATLAS
        mat_rotor['os_tex_wdh'] = False

    rotor_objs = []
    for wi, lbl, mx, mz, hub_h_m, rotor_d_m, yaw_rad, radS, ph in WIND_TURBINES:
        _, _, _, r_mat, hub_bl, piv_app, ax_app = _wind_turbine_frame(ctx, mx, mz, hub_h_m, yaw_rad)
        R_rot = rotor_d_m * 0.5

        bm = bmesh.new()
        uv_lay = bm.loops.layers.uv.new('UVMap')

        def paint_uv_quad(face, box):
            u0, v0, u1, v1 = box
            coords = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            for idx_l, lp in enumerate(face.loops):
                lp[uv_lay].uv = coords[idx_l % 4]

        def loft_uv(rings, box_fn, cap0=True, cap1=True):
            vrings = [[bm.verts.new(Vector(p)) for p in ring] for ring in rings]
            n_r = len(vrings)
            n_s = len(vrings[0])
            for j in range(n_r - 1):
                for i in range(n_s):
                    inxt = (i + 1) % n_s
                    f = bm.faces.new((vrings[j][i], vrings[j][inxt], vrings[j + 1][inxt], vrings[j + 1][i]))
                    f.smooth = True
                    paint_uv_quad(f, box_fn(j))
            if cap0:
                f0 = bm.faces.new(tuple(reversed(vrings[0])))
                f0.smooth = False
                b0 = box_fn(0)
                um, vm = 0.5 * (b0[0] + b0[2]), 0.5 * (b0[1] + b0[3])
                for lp in f0.loops:
                    lp[uv_lay].uv = (um, vm)
            if cap1:
                f1 = bm.faces.new(tuple(vrings[-1]))
                f1.smooth = False
                b1 = box_fn(n_r - 2)
                um, vm = 0.5 * (b1[0] + b1[2]), 0.5 * (b1[1] + b1[3])
                for lp in f1.loops:
                    lp[uv_lay].uv = (um, vm)

        # 1. Smooth 24-seg parabolic bullet ogive spinner centered strictly on hub_bl along r_mat +X
        sp_rings = []
        for j in range(sp_st + 1):
            t = j / float(sp_st)
            lx = (-0.95 + 4.45 * t) * SC
            rr = 1.96 * math.sqrt(max(0.012, 1.0 - t * 0.988)) * SC
            if j == 0:
                rr = 1.66 * SC
            ring = []
            for i in range(sp_segs):
                a = i * math.tau / sp_segs
                pt = Vector((lx, math.cos(a) * rr, math.sin(a) * rr))
                ring.append(hub_bl + r_mat @ pt)
            sp_rings.append(ring)
        loft_uv(sp_rings, lambda j: UV_RED if j >= sp_st - 1 else (UV_GRY if j == 0 else UV_WHT), cap0=True, cap1=True)

        # 2. Three sculpted, cambered & twisted NACA 0018 airfoil blades with red aviation wingtips
        for bi in range(3):
            ang_b = bi * (math.tau / 3.0)  # Initial phase is carried cleanly in os_dreh['ph']!
            b_rot = r_mat @ Matrix.Rotation(ang_b, 3, 'X')
            rings = []
            for j in range(b_stat_n + 1):
                u = j / float(b_stat_n)
                rad_z = (1.50 + u * (R_rot - 1.50)) * SC
                if u < 0.11:
                    blend = 0.0
                    chord = 1.96
                    thick = 1.96
                else:
                    blend = min(1.0, (u - 0.11) / 0.14)
                    chord = (3.60 * (1.0 - u) + 0.72 * u) if u > 0.20 else (1.96 + (3.42 - 1.96) * ((u - 0.11) / 0.09))
                    thick = chord * (0.34 * (1.0 - u) + 0.15 * u)
                twist = math.radians(22.0 * (1.0 - u) + 2.5 * u)
                ct, st = math.cos(twist), math.sin(twist)
                # Subtle upwind pre-bend away from tower (+X is upwind)
                sweep_x = (0.35 + 1.48 * (u ** 1.8)) * SC
                ring = []
                for k in range(b_prof_n):
                    # Match circular root angular phase EXACTLY to NACA airfoil prof[k]:
                    # th=0 -> leading edge (-ac, 0), th=pi/2 -> upper (+at), th=pi -> trailing (+ac, 0), th=3pi/2 -> lower (-at)!
                    th = k * math.tau / b_prof_n
                    rc_c = -math.cos(th) * (0.98 * SC)
                    rc_t =  math.sin(th) * (0.98 * SC)
                    if blend < 0.01:
                        c_val, t_val = rc_c, rc_t
                    else:
                        pc, pt = prof[k]
                        ac = pc * chord * SC
                        at = pt * thick * SC * 2.2
                        c_val = rc_c * (1.0 - blend) + ac * blend
                        t_val = rc_t * (1.0 - blend) + at * blend
                    # Apply smooth aerodynamic twist identically across root & airfoil -> ZERO pinch!
                    lx = (t_val * ct + c_val * st) + sweep_x
                    ly = (c_val * ct - t_val * st)
                    ring.append(hub_bl + b_rot @ Vector((lx, ly, rad_z)))
                rings.append(ring)

            def blade_uv(j):
                u = (j + 0.5) / float(b_stat_n)
                if u >= 0.82:
                    return UV_RED
                if u < 0.08:
                    return UV_GRY
                return UV_WHT

            loft_uv(rings, blade_uv, cap0=True, cap1=True)

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        oname = f'wt_rotor_{wi}_{lod}'
        me = bpy.data.meshes.new(oname)
        bm.to_mesh(me)
        bm.free()
        me.update()
        me.materials.append(mat_rotor)

        obj = bpy.data.objects.new(oname, me)
        obj['os_name'] = oname
        obj['os_stufe'] = lod
        obj['os_variante'] = 0
        obj['os_dreh'] = json.dumps({'piv': piv_app, 'ax': ax_app, 'radS': radS, 'ph': ph})
        bpy.context.scene.collection.objects.link(obj)
        rotor_objs.append(obj)

    print(f'  [WindTurbines/{lod}] Built 5 separate AAA rotating rotors (wt_rotor_0..4_{lod}) with exact app-space os_dreh', flush=True)
    return rotor_objs


# ================================================================================================
# PART D: CIRCUIT ZOLDER REAL-VIDEO (ScfhIFG6Bs8) AAA ARCHITECTURE BUILDER
# ================================================================================================

def build_zolder_hero_architecture(ctx, osm_mins, lod='q'):
    """Builds Film-Reference Real-Video Circuit Zolder Architecture:
      1. Sleek Belgian Pit Complex (22 bays, s=-335..-10) + North Mezzanine/Hospitality Wing (s=-10..+235)
      2. Bold Crimson-Red (#A81A18) Start/Finish Pit Wall & Left Trackside Wall + 6 Team Bunkers + Wall Signage
      3. TWO Photorealistic Belgian Architectural Race Control & VIP Towers (Skylimit Left + OSM 28m VIP Right)
      4. Covered 10-Tier Main Grandstand (11m OSM datum) + 2 Chicane Viewing Stands
      5. 5 Iconic Real-Video Bridges (STRICTLY ZERO vertices over road mind < halb!):
         SF Arched Truss Gantry, Pre-Kleine Dark Steel Arch, Post-Kleine Footbridge, Red Bridge, Blue Bridge
      6. Signature Chicane Props: Alternating Red/White Barriers, Kleine Chicane Concrete Retaining Wall +
         Signage + Overhanging Hedges, Bolderberg Retaining Wall, Tire Walls & 3D Low-Profile Sausage Kerbs
      7. 24 Braking Distance Boards (150/100/50) + 14 FIA Marshal Posts
      8. All 5 AAA 32-seg Wind Turbine Static Towers + Foundations + Nacelles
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

    p0, tx, tz, rx, rz = start_finish_basis(ctx)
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

    # Exact OSM check-circle base datums (guaranteed floor inside each circle so roof hits exact hm*SC!)
    # Note: after extended OSM strip, all 3 circles have ZERO leftover OSM vertices — we control fuss 100%!
    ymin_trib = min(osm_mins['Tribuene'], 29.13)      # -> target roof 50.532 (11m above y0)
    ymin_box  = min(osm_mins['Boxengebaeude'], 23.80) # -> target roof 47.047 (12m above y0)
    ymin_vip  = min(osm_mins['VIP Tower'], 29.41)     # -> target roof 82.177 (28m above y0)
    y_box_target_roof = ymin_box + (0.6 + 12.0) * SC
    y_trib_target_roof = ymin_trib + (0.6 + 11.0) * SC
    y_vip_target_roof = ymin_vip + (0.6 + 28.0) * SC

    # Helper to clamp any vertex inside one of the 3 OSM check circles so fuss is NEVER lowered unexpectedly!
    c_osm = osm_circle_centers(ctx)
    def safe_base_y(mx, mz, y_want):
        y_out = y_want
        for nm, ymin_c in (('Tribuene', ymin_trib), ('Boxengebaeude', ymin_box), ('VIP Tower', ymin_vip)):
            ox, oz, _, rr = c_osm[nm]
            if math.hypot(mx - ox, mz - oz) < rr + 3.0:
                y_out = max(y_out, ymin_c)
        return y_out

    def safe_base_sq(s_u, q_u, y_want):
        mx = p0[0] + tx * s_u + rx * q_u
        mz = p0[1] + tz * s_u + rz * q_u
        return safe_base_y(mx, mz, y_want)

    # ------------------------------------------------------------------------------------------
    # 1. SLEEK BELGIAN PIT COMPLEX (s = -336..-12) + NORTH HOSPITALITY / MEZZANINE WING (s = -12..+236)
    # ------------------------------------------------------------------------------------------
    PS0, PS1 = -336.0, -12.0
    PQ_FR, PQ_BK = 29.8, 58.0
    PQ_MID = 0.5 * (PQ_FR + PQ_BK)
    P_LEN = PS1 - PS0
    P_DEP = PQ_BK - PQ_FR
    N_BAYS = 22
    BAY_L = P_LEN / N_BAYS

    y_p_floor = max(road_at(-180.0, 0.0), 30.2)
    y_p_base = max(ymin_vip, min(gnd_at(PS0, PQ_FR), gnd_at(PS1, PQ_FR)) - 0.5 * SC)
    H_GF = 4.8 * SC
    y_f1 = y_p_floor + H_GF
    H_F1 = max(4.2 * SC, y_box_target_roof - y_f1)
    y_roof_pit = y_f1 + H_F1

    # 1A. South FIA Pit Garage Complex (22 recessed bays)
    REC = 2.0 * SC
    A.add_box(to_bl(0.5 * (PS0 + PS1), 0.5 * (PQ_FR + REC + PQ_BK), y_p_base), fwd_bl, right_bl,
              P_LEN, PQ_BK - (PQ_FR + REC), y_f1 - y_p_base, C_GAR_INT, MAT_CONC)
    # 1st-Floor Mezzanine Slab & Recessed Dark-Tinted Glass Gallery
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_MID - 0.5 * SC, y_f1 - 0.36 * SC), fwd_bl, right_bl,
              P_LEN + 1.0 * SC, P_DEP + 1.6 * SC, 0.44 * SC, C_SILVER_ARCH, MAT_STEEL, bevel_m=0.05 if is_q else 0.0)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_MID + 0.6 * SC, y_f1 + 0.08 * SC), fwd_bl, right_bl,
              P_LEN - 0.8 * SC, P_DEP - 1.6 * SC, H_F1 - 0.52 * SC, C_GLASS_RC, MAT_GLASS)
    # Roof slab & sleek metallic silver-gray fascia with subtle crimson motorsport accent
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_MID - 0.3 * SC, y_roof_pit - 0.52 * SC), fwd_bl, right_bl,
              P_LEN + 1.2 * SC, P_DEP + 1.2 * SC, 0.52 * SC, C_WHITE_ARC, MAT_CONC, bevel_m=0.05 if is_q else 0.0)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 0.72 * SC, y_roof_pit - 0.58 * SC), fwd_bl, right_bl,
              P_LEN + 1.2 * SC, 0.34 * SC, 0.58 * SC, C_SILVER_ARCH, MAT_STEEL)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 0.90 * SC, y_roof_pit - 0.24 * SC), fwd_bl, right_bl,
              P_LEN + 1.2 * SC, 0.20 * SC, 0.20 * SC, C_ZOLD_RED, MAT_STEEL)
    # Mezzanine terrace smoked-glass balustrade & slender silver handrail
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 1.40 * SC, y_f1 + 0.08 * SC), fwd_bl, right_bl,
              P_LEN, 0.12 * SC, 0.96 * SC, C_GLASS_VIP, MAT_GLASS)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 1.40 * SC, y_f1 + 1.04 * SC), fwd_bl, right_bl,
              P_LEN + 0.4 * SC, 0.20 * SC, 0.10 * SC, C_ALUM_LT, MAT_STEEL)
    # Cantilevered Pit-Lane Canopy (stays strictly at q >= 25.8, clear of pit lane 23.2!)
    PQ_CAN = PQ_FR - 3.6 * SC
    A.add_box(to_bl(0.5 * (PS0 + PS1), 0.5 * (PQ_FR + PQ_CAN), y_f1 - 0.12 * SC), fwd_bl, right_bl,
              P_LEN + 1.4 * SC, 3.8 * SC, 0.34 * SC, C_SILVER_ARCH, MAT_STEEL)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_CAN, y_f1 - 0.46 * SC), fwd_bl, right_bl,
              P_LEN + 1.4 * SC, 0.34 * SC, 0.92 * SC, C_STEEL_DK, MAT_STEEL)
    A.add_box(to_bl(0.5 * (PS0 + PS1), PQ_FR - 1.4 * SC, y_f1 - 0.22 * SC), fwd_bl, right_bl,
              P_LEN - 3.0 * SC, 0.30 * SC, 0.10 * SC, C_LED_WARM, MAT_CONC)

    # 22 FIA Pit Garage Bays (piers, mullions, ribbed shutters, warm-lit workshops, glazed VIP curtain walls, plates 01..22)
    cw_px = 512.0 / 12.0
    ch_px = 192.0 / 3.0
    for bi in range(N_BAYS + 1):
        sb = PS0 + bi * BAY_L
        A.add_box(to_bl(sb, PQ_FR + REC * 0.45, y_p_base), fwd_bl, right_bl,
                  0.90 * SC, REC + 0.30 * SC, y_f1 - y_p_base, C_CONC_WETH, MAT_CONC)
        A.add_box(to_bl(sb, PQ_FR + 0.14 * SC, y_f1 + 0.08 * SC), fwd_bl, right_bl,
                  0.32 * SC, 0.42 * SC, H_F1 - 0.52 * SC, C_STEEL_DK, MAT_STEEL)
        if is_q or (bi % 2 == 0):
            A.add_prism_beam(to_bl(sb, PQ_FR, y_f1 - 0.26 * SC),
                             to_bl(sb, PQ_CAN + 0.16 * SC, y_f1 - 0.14 * SC),
                             0.20 * SC, 0.26 * SC, C_STEEL_DK, MAT_STEEL)
        if bi < N_BAYS:
            sc_b = sb + 0.5 * BAY_L
            if is_q:
                A.add_box(to_bl(sc_b, PQ_FR + 0.18 * SC, y_f1 + 0.08 * SC), fwd_bl, right_bl,
                          0.14 * SC, 0.24 * SC, H_F1 - 0.52 * SC, C_STEEL_MD, MAT_STEEL)
            # Crisp glazed dark-reflective VIP lounge upper curtain wall panel
            add_sign_panel(sc_b, PQ_FR + 0.42 * SC, y_f1 + 0.12 * SC,
                           BAY_L - 0.38 * SC, H_F1 - 0.62 * SC, (0.0, -1.0), 772, 644, 1020, 1020)
            door_w = BAY_L - 1.05 * SC
            door_h = 4.10 * SC
            st_sh = bi % 3
            if st_sh == 0:
                A.add_box(to_bl(sc_b, PQ_FR + 0.30 * SC, y_p_floor + door_h - 0.48 * SC), fwd_bl, right_bl,
                          door_w, 0.46 * SC, 0.60 * SC, C_GAR_SHU, MAT_SHUTTR)
                add_sign_panel(sc_b, PQ_FR + REC - 0.10 * SC, y_p_floor + 0.05 * SC,
                               door_w * 0.94, door_h * 0.92, (0.0, -1.0), 388, 644, 764, 1020)
            elif st_sh == 1:
                A.add_box(to_bl(sc_b, PQ_FR + 0.48 * SC, y_p_floor + door_h * 0.46), fwd_bl, right_bl,
                          door_w, 0.32 * SC, door_h * 0.54, C_GAR_SHU, MAT_SHUTTR)
                add_sign_panel(sc_b, PQ_FR + REC - 0.10 * SC, y_p_floor + 0.05 * SC,
                               door_w * 0.94, door_h * 0.46, (0.0, -1.0), 388, 824, 764, 1020)
            else:
                A.add_box(to_bl(sc_b, PQ_FR + 0.48 * SC, y_p_floor), fwd_bl, right_bl,
                          door_w, 0.32 * SC, door_h, C_GAR_SHU, MAT_SHUTTR)
            ci = bi % 12
            ri = bi // 12
            add_sign_panel(sc_b, PQ_CAN - 0.22 * SC, y_f1 - 0.42 * SC,
                           1.85 * SC, 0.88 * SC, (0.0, -1.0),
                           512 + ci * cw_px + 1, 448 + ri * ch_px + 1,
                           512 + (ci + 1) * cw_px - 1, 448 + (ri + 1) * ch_px - 1)

    # 1B. Authentic Recessed FIA Pit Garages & Glazed VIP Mezzanine North Wing (s = -12..+234, q = 30.8..56.5)
    # Directly visible at 0% Start/Finish! Deeply recessed open/half-open garages with warm LED interiors,
    # cantilevered steel pit canopy with bay plates 23..36, and dark-reflective glazed VIP lounge upper windows!
    # Hits EXACT ymin_box (23.80) foundation + EXACT y_box_target_roof (47.047) 12m roof slab inside Boxengebaeude circle!
    NW_S0, NW_S1 = -12.0, 234.0
    NW_LEN = NW_S1 - NW_S0
    NW_QFR, NW_QBK = 30.8, 56.5
    NW_QMID = 0.5 * (NW_QFR + NW_QBK)
    NW_DEP = NW_QBK - NW_QFR
    NW_N = 14
    NW_BAY = NW_LEN / NW_N
    NW_REC = 2.5 * SC
    NW_QCAN = NW_QFR - 2.8 * SC   # q ~ 25.6, safely clear of road & crimson wall (q = 15.2)!
    y_nw_f1 = y_box_target_roof - 4.4 * SC
    H_NW_F1 = (y_box_target_roof - 0.54 * SC) - (y_nw_f1 + 0.06 * SC)

    # Deeply recessed dark garage interior core (base at EXACT ymin_box!)
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), 0.5 * (NW_QFR + NW_REC + NW_QBK), ymin_box), fwd_bl, right_bl,
              NW_LEN, NW_QBK - (NW_QFR + NW_REC), y_nw_f1 - ymin_box, C_GAR_INT, MAT_CONC)
    # Mid-level cantilevered aluminum terrace deck + cantilevered pit canopy overhang + warm LED soffit strip
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QMID - 0.8 * SC, y_nw_f1 - 0.38 * SC), fwd_bl, right_bl,
              NW_LEN + 1.2 * SC, NW_DEP + 2.6 * SC, 0.44 * SC, C_SILVER_ARCH, MAT_STEEL, bevel_m=0.05 if is_q else 0.0)
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), 0.5 * (NW_QFR + NW_QCAN), y_nw_f1 - 0.14 * SC), fwd_bl, right_bl,
              NW_LEN + 1.4 * SC, 3.0 * SC, 0.32 * SC, C_SILVER_ARCH, MAT_STEEL)
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QCAN, y_nw_f1 - 0.48 * SC), fwd_bl, right_bl,
              NW_LEN + 1.4 * SC, 0.32 * SC, 0.88 * SC, C_STEEL_DK, MAT_STEEL)
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QFR - 1.2 * SC, y_nw_f1 - 0.24 * SC), fwd_bl, right_bl,
              NW_LEN - 2.0 * SC, 0.34 * SC, 0.12 * SC, C_GAR_WARM, MAT_CONC)
    # Upper recessed dark-tinted reflective smoked-glass hospitality core backing
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QMID + 0.6 * SC, y_nw_f1 + 0.06 * SC), fwd_bl, right_bl,
              NW_LEN - 0.8 * SC, NW_DEP - 1.8 * SC, H_NW_F1, C_GLASS_RC, MAT_GLASS)
    # Upper terrace glass balustrade & crisp steel handrail
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QFR - 1.65 * SC, y_nw_f1 + 0.08 * SC), fwd_bl, right_bl,
              NW_LEN, 0.12 * SC, 0.96 * SC, C_GLASS_VIP, MAT_GLASS)
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QFR - 1.65 * SC, y_nw_f1 + 1.04 * SC), fwd_bl, right_bl,
              NW_LEN + 0.4 * SC, 0.18 * SC, 0.10 * SC, C_ALUM_LT, MAT_STEEL)
    # Sleek roof canopy deck sitting at EXACT y_box_target_roof (12m OSM datum!) + bold crimson/white cornice
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QMID - 0.6 * SC, y_box_target_roof - 0.54 * SC), fwd_bl, right_bl,
              NW_LEN + 1.8 * SC, NW_DEP + 2.4 * SC, 0.54 * SC, C_WHITE_ARC, MAT_CONC, bevel_m=0.06 if is_q else 0.0)
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QFR - 1.75 * SC, y_box_target_roof - 0.62 * SC), fwd_bl, right_bl,
              NW_LEN + 1.8 * SC, 0.34 * SC, 0.62 * SC, C_SILVER_ARCH, MAT_STEEL)
    A.add_box(to_bl(0.5 * (NW_S0 + NW_S1), NW_QFR - 1.92 * SC, y_box_target_roof - 0.24 * SC), fwd_bl, right_bl,
              NW_LEN + 1.8 * SC, 0.18 * SC, 0.22 * SC, C_ZOLD_RED, MAT_STEEL)
    # Architectural concrete structural piers, recessed open/half-open garages with warm-lit interiors & glazed VIP bays!
    for bi in range(NW_N + 1):
        sb = NW_S0 + bi * NW_BAY
        A.add_box(to_bl(sb, NW_QFR + NW_REC * 0.48, ymin_box), fwd_bl, right_bl,
                  0.85 * SC, NW_REC + 0.25 * SC, y_nw_f1 - ymin_box, C_CONC_WETH, MAT_CONC)
        A.add_box(to_bl(sb, NW_QFR - 0.10 * SC, y_nw_f1 + 0.06 * SC), fwd_bl, right_bl,
                  0.32 * SC, 0.44 * SC, H_NW_F1, C_STEEL_DK, MAT_STEEL)
        if is_q or (bi % 2 == 0):
            A.add_prism_beam(to_bl(sb, NW_QFR, y_nw_f1 - 0.26 * SC),
                             to_bl(sb, NW_QCAN + 0.16 * SC, y_nw_f1 - 0.16 * SC),
                             0.18 * SC, 0.24 * SC, C_STEEL_DK, MAT_STEEL)
        if bi < NW_N:
            sc_n = sb + 0.5 * NW_BAY
            if is_q:
                A.add_box(to_bl(sc_n, NW_QFR + 0.04 * SC, y_nw_f1 + 0.06 * SC), fwd_bl, right_bl,
                          0.14 * SC, 0.22 * SC, H_NW_F1, C_STEEL_MD, MAT_STEEL)
            # Crisp glazed dark-reflective VIP lounge upper curtain wall panel (replaces flat grey-blue strip!)
            add_sign_panel(sc_n, NW_QFR + 0.34 * SC, y_nw_f1 + 0.10 * SC,
                           NW_BAY - 0.38 * SC, H_NW_F1 - 0.12 * SC, (0.0, -1.0), 772, 644, 1020, 1020)
            # Ground-floor deeply recessed FIA Pit Garage Opening with dark cavity, roller shutter & warm workshop lighting!
            y_bay_fl = max(ymin_box + 0.25 * SC, road_at(sc_n, 0.0) - 0.12 * SC)
            door_w = NW_BAY - 1.00 * SC
            door_h = max(3.6 * SC, (y_nw_f1 - 0.48 * SC) - y_bay_fl)
            # Dark steel garage door frame lintel + warm recessed overhead bay light bar
            A.add_box(to_bl(sc_n, NW_QFR + 0.28 * SC, y_nw_f1 - 0.62 * SC), fwd_bl, right_bl,
                      door_w, 0.52 * SC, 0.34 * SC, C_STEEL_DK, MAT_STEEL)
            A.add_box(to_bl(sc_n, NW_QFR + 1.10 * SC, y_nw_f1 - 0.72 * SC), fwd_bl, right_bl,
                      door_w * 0.78, 0.28 * SC, 0.12 * SC, C_GAR_WARM, MAT_CONC)
            st_sh = bi % 3
            if st_sh == 0:
                # Open garage bay: coiled roller shutter box at top + full warm-lit workshop interior backplate!
                A.add_box(to_bl(sc_n, NW_QFR + 0.42 * SC, y_bay_fl + door_h - 0.52 * SC), fwd_bl, right_bl,
                          door_w, 0.48 * SC, 0.58 * SC, C_GAR_SHU, MAT_SHUTTR)
                add_sign_panel(sc_n, NW_QFR + NW_REC - 0.10 * SC, y_bay_fl + 0.04 * SC,
                               door_w * 0.96, door_h * 0.92, (0.0, -1.0), 388, 644, 764, 1020)
            elif st_sh == 1:
                # Half-open ribbed roller shutter + glowing lower garage interior!
                A.add_box(to_bl(sc_n, NW_QFR + 0.56 * SC, y_bay_fl + door_h * 0.50), fwd_bl, right_bl,
                          door_w, 0.32 * SC, door_h * 0.50, C_GAR_SHU, MAT_SHUTTR)
                add_sign_panel(sc_n, NW_QFR + NW_REC - 0.10 * SC, y_bay_fl + 0.04 * SC,
                               door_w * 0.96, door_h * 0.50, (0.0, -1.0), 388, 824, 764, 1020)
            else:
                # 70%-open active garage bay: partial top shutter + wide warm workshop interior!
                A.add_box(to_bl(sc_n, NW_QFR + 0.56 * SC, y_bay_fl + door_h * 0.72), fwd_bl, right_bl,
                          door_w, 0.32 * SC, door_h * 0.28, C_GAR_SHU, MAT_SHUTTR)
                add_sign_panel(sc_n, NW_QFR + NW_REC - 0.10 * SC, y_bay_fl + 0.04 * SC,
                               door_w * 0.96, door_h * 0.72, (0.0, -1.0), 388, 720, 764, 1020)
            # Crisp Pit Bay Number Plate 23..36 on cantilevered canopy fascia!
            idx_plate = 22 + bi
            ci = idx_plate % 12
            ri = idx_plate // 12
            add_sign_panel(sc_n, NW_QCAN - 0.20 * SC, y_nw_f1 - 0.44 * SC,
                           1.85 * SC, 0.84 * SC, (0.0, -1.0),
                           512 + ci * cw_px + 1, 448 + ri * ch_px + 1,
                           512 + (ci + 1) * cw_px - 1, 448 + (ri + 1) * ch_px - 1)
    # Crisp brand-free CIRCUIT ZOLDER / GT WORLD rooftop fascia boards along North Wing (visible right at 0%!)
    for s_rf in (24.0, 96.0, 168.0):
        add_sign_panel(s_rf, NW_QFR - 2.02 * SC, y_box_target_roof - 0.04 * SC,
                       22.0 * SC, 1.45 * SC, (0.0, -1.0), 1026, 2, 2046, 158)

    # ------------------------------------------------------------------------------------------
    # 1C. BOLD CRIMSON-RED (#A81A18) START/FINISH PIT WALL & LEFT TRACKSIDE CONCRETE WALL
    #     [Matching real-video sb_m0 row 1 & sb_m3 row 4!]
    # ------------------------------------------------------------------------------------------
    def build_crimson_wall_span(s0, s1, q_pos, n_segs, banner_side_q, banner_y0, banner_y1, color_main=C_ZOLD_RED, taper_start=False, alt_white=False):
        seg_l = (s1 - s0) / float(n_segs)
        for k in range(n_segs):
            sa = s0 + k * seg_l
            sb = s0 + (k + 1) * seg_l
            ya = road_at(sa, 0.0)
            yb = road_at(sb, 0.0)
            ym_a = safe_base_sq(sa, q_pos, ya - 0.34 * SC)
            ym_b = safe_base_sq(sb, q_pos, yb - 0.34 * SC)
            top_a = ya + (0.62 * SC if (taper_start and k == 0) else 1.28 * SC)
            top_b = yb + 1.28 * SC
            pa_bl = to_bl(sa, q_pos, 0.0)
            pb_bl = to_bl(sb, q_pos, 0.0)
            # Seamless sloped crimson-red concrete wall body + continuous white top coping (ZERO stair-steps!)
            A.add_sloped_wall(pa_bl, pb_bl, right_bl, 0.86 * SC, ym_a, ym_b, top_a, top_b, color_main, MAT_CONC)
            A.add_sloped_wall(pa_bl, pb_bl, right_bl, 0.96 * SC, top_a, top_b, top_a + 0.18 * SC, top_b + 0.18 * SC, C_WHITE_ARC, MAT_CONC)
            # Crisp track-facing sloped motorsport signage panels on EVERY full segment (brand-free!)
            if banner_side_q != 0 and not (taper_start and k == 0):
                q_face = q_pos + banner_side_q * (0.47 * SC)
                p0_s = Vector(to_bl(sa + seg_l * 0.02, q_face, ya + 0.04 * SC))
                p1_s = Vector(to_bl(sb - seg_l * 0.02, q_face, yb + 0.04 * SC))
                up_v = Vector((0.0, 0.0, 1.0))
                h_s = 1.22 * SC
                if alt_white and (k % 2 == 1):
                    ux0, uy0, ux1, uy1 = 1026, 802, 1534, 938
                else:
                    ux0, uy0, ux1, uy1 = 1026, banner_y0 + 2, 2046, banner_y1 - 2
                if banner_side_q > 0:
                    S.add_quad_uv(p0_s, p1_s, p1_s + up_v * h_s, p0_s + up_v * h_s, ux0, uy0, ux1, uy1)
                else:
                    S.add_quad_uv(p1_s, p0_s, p0_s + up_v * h_s, p1_s + up_v * h_s, ux0, uy0, ux1, uy1)

    # Right Pit Wall along Pit Bay (s = -260..-48, q = 14.9, banners face track -q!)
    build_crimson_wall_span(-260.0, -48.0, 14.9, 12, -1, 0, 160, alt_white=True)
    # Right Trackside Crimson Wall PAST Pit Exit (s = +32..+276, q = 15.2, tapered FIA entry nose + vivid red/white signage!)
    build_crimson_wall_span(32.0, 276.0, 15.2, 12, -1, 0, 160, taper_start=True, alt_white=True)
    # Dark Slate/Charcoal transition barrier heading into T1 (s = +276..+336, q = 15.6, matching sb_m0 row 1 col 5!)
    build_crimson_wall_span(276.0, 336.0, 15.6, 4, 0, 0, 160, color_main=C_BRIDGE_DARK)
    # Left Trackside Crimson Concrete Wall along ENTIRE Start/Finish Straight (s = -278..+296, q = -15.2, faces +q!)
    build_crimson_wall_span(-278.0, 296.0, -15.2, 24, 1, 160, 320, alt_white=True)

    # 6 Team Pit-Wall Control Bunkers (cleanly at q = 15.8..17.4, clear of pit lane 23.2!)
    for di, sd in enumerate([-230.0, -198.0, -166.0, -134.0, -102.0, -70.0]):
        yd = road_at(sd, 0.0)
        y_bunk = safe_base_sq(sd, 16.5, yd - 0.2 * SC)
        A.add_box(to_bl(sd, 15.9, y_bunk), fwd_bl, right_bl,
                  5.2 * SC, 1.45 * SC, (yd + 1.15 * SC) - y_bunk, C_CARBON, MAT_STEEL)
        A.add_box(to_bl(sd, 15.9, yd + 2.65 * SC), fwd_bl, right_bl,
                  5.6 * SC, 2.00 * SC, 0.20 * SC, C_CANOPY_TN, MAT_STEEL)
        A.add_box(to_bl(sd, 15.9 + 0.98 * SC, yd + 2.55 * SC), fwd_bl, right_bl,
                  5.6 * SC, 0.14 * SC, 0.26 * SC, C_ZOLD_RED if di % 2 == 0 else C_WHITE_ARC, MAT_STEEL)
        for es in (-2.4 * SC, 2.4 * SC):
            A.add_prism_beam(to_bl(sd + es, 15.9 + 0.65 * SC, yd),
                             to_bl(sd + es, 15.9 + 0.65 * SC, yd + 2.65 * SC),
                             0.12 * SC, 0.12 * SC, C_ALUM_LT, MAT_STEEL)
        if is_q:
            A.add_box(to_bl(sd, 15.65, yd + 1.25 * SC), fwd_bl, right_bl,
                      2.9 * SC, 0.22 * SC, 0.84 * SC, C_STEEL_DK, MAT_STEEL)
            add_sign_panel(sd, 15.80, yd + 1.32 * SC,
                           2.65 * SC, 0.70 * SC, (0.0, 1.0), 258, 450, 510, 638)

    # ------------------------------------------------------------------------------------------
    # 2. PHOTOREALISTIC BELGIAN ARCHITECTURAL RACE CONTROL & VIP TOWERS (BOTH UPGRADED!)
    # ------------------------------------------------------------------------------------------
    def build_belgian_race_control_tower(center_mx, center_mz, y_base, y_crown_top, yaw_fwd_bl, yaw_right_bl,
                                         add_leaderboard=False, add_rc_sign=False):
        """Photorealistic Belgian Race Control / VIP Tower:
        Weathered architectural concrete core with vertical reveal pilasters, dark steel corner H-columns,
        3 outward-raked recessed dark-tinted smoked-glass panoramic observation decks with crisp dark steel
        mullions & transoms, slender metallic silver-gray cantilevered deck fascias with thin crimson-red &
        off-white motorsport trim (NO chunky bright blue blocks!), exterior steel balcony railings,
        24-seg rooftop broadcast dish, radar dome, and twin slender 24-seg comms/timing masts!
        """
        H_tot = y_crown_top - y_base
        core_w = 8.4 * SC
        core_d = 7.6 * SC
        c_bl = Vector((center_mx, -center_mz, y_base))
        f_v = Vector((yaw_fwd_bl[0], yaw_fwd_bl[1], 0.0)).normalized()
        r_v = Vector((yaw_right_bl[0], yaw_right_bl[1], 0.0)).normalized()
        u_v = Vector((0.0, 0.0, 1.0))

        def T_pos(ds, dq, dz):
            return c_bl + f_v * ds + r_v * dq + u_v * dz

        # Grounded architectural concrete plinth + stepped entry collar
        A.add_box(T_pos(0, 0, 0.0), yaw_fwd_bl, yaw_right_bl,
                  11.6 * SC, 10.6 * SC, 2.2 * SC, C_CONC_MID, MAT_CONC, bevel_m=0.10 if is_q else 0.0)
        A.add_box(T_pos(0, 0, 2.15 * SC), yaw_fwd_bl, yaw_right_bl,
                  10.4 * SC, 9.4 * SC, 0.45 * SC, C_CONC_LT, MAT_CONC)
        # Weathered architectural concrete structural core shaft rising to crown roof
        A.add_box(T_pos(0, 0, 0.0), yaw_fwd_bl, yaw_right_bl,
                  core_w, core_d, H_tot, C_CONC_WETH, MAT_CONC, bevel_m=0.08 if is_q else 0.0)
        # External dark charcoal structural steel corner H-columns & subtle vertical reveal ribs
        for cs in (-core_w * 0.51, core_w * 0.51):
            for cq in (-core_d * 0.51, core_d * 0.51):
                A.add_box(T_pos(cs, cq, 0.0), yaw_fwd_bl, yaw_right_bl,
                          0.52 * SC, 0.52 * SC, H_tot, C_STEEL_DK, MAT_STEEL)
        if is_q:
            for cs in (-core_w * 0.24, core_w * 0.24):
                A.add_box(T_pos(cs, -core_d * 0.505, 2.4 * SC), yaw_fwd_bl, yaw_right_bl,
                          0.26 * SC, 0.22 * SC, H_tot - 2.6 * SC, C_CONC_MID, MAT_CONC)
                A.add_box(T_pos(cs,  core_d * 0.505, 2.4 * SC), yaw_fwd_bl, yaw_right_bl,
                          0.26 * SC, 0.22 * SC, H_tot - 2.6 * SC, C_CONC_MID, MAT_CONC)

        # 3 Cantilevered Wrap-Around Panoramic Glass Observation Decks (proportional to tower height!)
        h_m = H_tot / SC
        deck_specs = [
            (h_m * 0.40 * SC, 3.9 * SC, 12.6 * SC, 11.4 * SC, C_ZOLD_RED),
            (h_m * 0.61 * SC, 3.9 * SC, 13.6 * SC, 12.2 * SC, C_WHITE_ARC),
            (h_m * 0.82 * SC, 4.2 * SC, 14.6 * SC, 13.0 * SC, C_ZOLD_RED),
        ]
        for z_d, hd, w_d, d_d, accent_c in deck_specs:
            # Slender metallic silver-gray cantilevered floor slab
            A.add_box(T_pos(0, 0, z_d - 0.36 * SC), yaw_fwd_bl, yaw_right_bl,
                      w_d + 1.2 * SC, d_d + 1.2 * SC, 0.42 * SC, C_SILVER_ARCH, MAT_STEEL, bevel_m=0.04 if is_q else 0.0)
            # Deeply recessed outward-raked dark-tinted reflective smoked-glass curtain wall!
            A.add_raked_box(T_pos(0, 0, z_d + 0.06 * SC), yaw_fwd_bl, yaw_right_bl,
                            w_d - 1.5 * SC, d_d - 1.5 * SC, w_d - 0.4 * SC, d_d - 0.4 * SC,
                            hd - 0.48 * SC, C_GLASS_RC, MAT_GLASS)
            # Slender cantilevered metallic silver-gray overhanging eave fascia + subtle thin motorsport trim
            eave_z = z_d + hd - 0.42 * SC
            A.add_box(T_pos(0, 0, eave_z), yaw_fwd_bl, yaw_right_bl,
                      w_d + 1.5 * SC, d_d + 1.5 * SC, 0.38 * SC, C_SILVER_ARCH, MAT_STEEL, bevel_m=0.04 if is_q else 0.0)
            # Crisp thin motorsport accent pinstripe around eave perimeter (NOT chunky blue blocks!)
            A.add_box(T_pos(0, -(d_d * 0.5 + 0.78 * SC), eave_z + 0.05 * SC), yaw_fwd_bl, yaw_right_bl,
                      w_d + 1.55 * SC, 0.14 * SC, 0.18 * SC, accent_c, MAT_STEEL)
            A.add_box(T_pos(0,  (d_d * 0.5 + 0.78 * SC), eave_z + 0.05 * SC), yaw_fwd_bl, yaw_right_bl,
                      w_d + 1.55 * SC, 0.14 * SC, 0.18 * SC, accent_c, MAT_STEEL)
            A.add_box(T_pos(-(w_d * 0.5 + 0.78 * SC), 0, eave_z + 0.05 * SC), yaw_fwd_bl, yaw_right_bl,
                      0.14 * SC, d_d + 1.55 * SC, 0.18 * SC, accent_c, MAT_STEEL)
            A.add_box(T_pos( (w_d * 0.5 + 0.78 * SC), 0, eave_z + 0.05 * SC), yaw_fwd_bl, yaw_right_bl,
                      0.14 * SC, d_d + 1.55 * SC, 0.18 * SC, accent_c, MAT_STEEL)

            # Crisp dark steel vertical curtain-wall mullions + exterior cantilevered balcony steel railings (Q LOD)
            if is_q:
                for k_m in range(-3, 4):
                    ms_off = k_m * ((w_d - 1.2 * SC) / 7.0)
                    for sq_s in (-1.0, 1.0):
                        A.add_box(T_pos(ms_off, sq_s * (d_d * 0.5 - 0.52 * SC), z_d + 0.06 * SC), yaw_fwd_bl, yaw_right_bl,
                                  0.14 * SC, 0.22 * SC, hd - 0.48 * SC, C_STEEL_DK, MAT_STEEL)
                for k_m in range(-2, 3):
                    mq_off = k_m * ((d_d - 1.2 * SC) / 5.0)
                    for ss_s in (-1.0, 1.0):
                        A.add_box(T_pos(ss_s * (w_d * 0.5 - 0.52 * SC), mq_off, z_d + 0.06 * SC), yaw_fwd_bl, yaw_right_bl,
                                  0.22 * SC, 0.14 * SC, hd - 0.48 * SC, C_STEEL_DK, MAT_STEEL)
                # Exterior catwalk safety handrails (top & mid rails + corner posts around deck edge)
                rw_h = w_d * 0.5 + 0.52 * SC
                rd_h = d_d * 0.5 + 0.52 * SC
                for rz_off in (0.58 * SC, 1.04 * SC):
                    for sq_s in (-1.0, 1.0):
                        A.add_box(T_pos(0, sq_s * rd_h, z_d + rz_off), yaw_fwd_bl, yaw_right_bl,
                                  rw_h * 2.0, 0.08 * SC, 0.07 * SC, C_ALUM_LT, MAT_STEEL)
                    for ss_s in (-1.0, 1.0):
                        A.add_box(T_pos(ss_s * rw_h, 0, z_d + rz_off), yaw_fwd_bl, yaw_right_bl,
                                  0.08 * SC, rd_h * 2.0, 0.07 * SC, C_ALUM_LT, MAT_STEEL)
                for ss_s in (-1.0, 0.0, 1.0):
                    for sq_s in (-1.0, 1.0):
                        A.add_prism_beam(T_pos(ss_s * rw_h, sq_s * rd_h, z_d),
                                         T_pos(ss_s * rw_h, sq_s * rd_h, z_d + 1.08 * SC),
                                         0.07 * SC, 0.07 * SC, C_STEEL_MD, MAT_STEEL)

        # Architectural Crown Roof Slab sitting at EXACT y_crown_top!
        A.add_box(T_pos(0, 0, H_tot - 0.58 * SC), yaw_fwd_bl, yaw_right_bl,
                  15.2 * SC, 13.6 * SC, 0.58 * SC, C_SILVER_ARCH, MAT_STEEL, bevel_m=0.05 if is_q else 0.0)
        A.add_box(T_pos(0, 0, H_tot - 0.14 * SC), yaw_fwd_bl, yaw_right_bl,
                  15.4 * SC, 13.8 * SC, 0.14 * SC, C_WHITE_ARC, MAT_CONC)
        # Rooftop technical penthouse + 24-seg parabolic broadcast dish + radar dome + twin slender comms masts
        A.add_box(T_pos(-1.4 * SC, 1.2 * SC, H_tot), yaw_fwd_bl, yaw_right_bl,
                  4.8 * SC, 4.2 * SC, 2.2 * SC, C_CONC_LT, MAT_CONC)
        rd_p = T_pos(3.2 * SC, 1.6 * SC, H_tot)
        A.add_cyl_vertical(rd_p.x, rd_p.y, rd_p.z, rd_p.z + 1.55 * SC, 1.35 * SC, 1.05 * SC,
                           cyl_segs, C_WHITE_ARC, MAT_CONC, smooth=True)
        # 24-seg parabolic broadcast satellite dish aimed skyward-east!
        dish_p = T_pos(2.8 * SC, -2.6 * SC, H_tot + 1.55 * SC)
        A.add_cyl_vertical(dish_p.x, dish_p.y, y_crown_top, dish_p.z, 0.18 * SC, 0.14 * SC, 12, C_STEEL_MD, MAT_STEEL)
        A.add_parabolic_dish(dish_p, (f_v * 0.45 + r_v * 0.55 + u_v * 0.65), 1.45 * SC, cyl_segs, C_WHITE_ARC, MAT_STEEL)
        # Twin slender tapered tubular steel comms/timing masts with glowing red aviation obstruction beacons
        for m_s, m_q, mh in [(-3.4 * SC, -1.8 * SC, 11.2 * SC), (-1.6 * SC, -2.6 * SC, 7.6 * SC)]:
            mp = T_pos(m_s, m_q, H_tot)
            A.add_cyl_vertical(mp.x, mp.y, mp.z, mp.z + mh, 0.22 * SC, 0.06 * SC,
                               cyl_segs // 2, C_ALUM_LT, MAT_STEEL, smooth=True)
            A.add_cyl_vertical(mp.x, mp.y, mp.z + mh, mp.z + mh + 0.85 * SC, 0.16 * SC, 0.10 * SC,
                               12 if is_q else 6, C_BEACON_RED, MAT_CONC, smooth=True)

        if add_rc_sign:
            # Crisp RACE CONTROL • ZOLDER architectural fascia sign facing approaching Start/Finish cars!
            up_v = Vector((0.0, 0.0, 1.0))
            n_f = (-f_v).normalized()
            rv_f = up_v.cross(n_f).normalized()
            # Mount cleanly on the front (-f_v) face of the crown roof cornice, protruding slightly outside eave
            cb = T_pos(-(15.4 * 0.5 + 0.14) * SC, 0.0, H_tot - 1.15 * SC)
            S.add_quad_uv(cb - rv_f * (5.2 * SC), cb + rv_f * (5.2 * SC),
                          cb + rv_f * (5.2 * SC) + up_v * (1.35 * SC), cb - rv_f * (5.2 * SC) + up_v * (1.35 * SC),
                          1538, 802, 2046, 938)

        if add_leaderboard:
            # Illuminated Vertical LED Timing Leaderboard mounted on track-facing (-q) & approaching (-s) sides
            A.add_box(T_pos(5.8 * SC, -5.8 * SC, 5.2 * SC), yaw_fwd_bl, yaw_right_bl,
                      3.2 * SC, 1.35 * SC, 14.2 * SC, C_STEEL_DK, MAT_STEEL)
            for n_dir, w_p, off_v in [((-r_v), 2.95 * SC, T_pos(5.8 * SC, -6.52 * SC, 5.5 * SC)),
                                      ((-f_v), 1.20 * SC, T_pos(4.15 * SC, -5.8 * SC, 5.5 * SC))]:
                n_u = n_dir.normalized()
                rv_l = u_v.cross(n_u).normalized()
                S.add_quad_uv(off_v - rv_l * (w_p * 0.5), off_v + rv_l * (w_p * 0.5),
                              off_v + rv_l * (w_p * 0.5) + u_v * (13.6 * SC),
                              off_v - rv_l * (w_p * 0.5) + u_v * (13.6 * SC),
                              4, 644, 380, 1020)

    # 2A. Right-Side OSM 28m VIP / Race Control Tower (s = -109.2, q = +36.9, EXACT 28m OSM circle roof datum!)
    vt_mx = p0[0] + tx * (-109.2) + rx * 36.9
    vt_mz = p0[1] + tz * (-109.2) + rz * 36.9
    build_belgian_race_control_tower(vt_mx, vt_mz, ymin_vip, y_vip_target_roof, fwd_bl, right_bl,
                                     add_leaderboard=True, add_rc_sign=False)

    # 2B. Left-Side Start/Finish Skylimit / Race Control Tower at (-445.0, 495.0) [HERO VIEW IN 01_zolder_start_chase.jpg!]
    sky_mx, sky_mz = SKYLIMIT_POS
    y_sky_gnd = dem_height(ctx, sky_mx, sky_mz)
    y_sky_base = y_sky_gnd - 1.5 * SC
    y_sky_top = y_sky_gnd + 26.5 * SC
    build_belgian_race_control_tower(sky_mx, sky_mz, y_sky_base, y_sky_top, fwd_bl, right_bl,
                                     add_leaderboard=False, add_rc_sign=True)

    # ------------------------------------------------------------------------------------------
    # 3. COVERED 10-TIER CIRCUIT ZOLDER MAIN GRANDSTAND (s = -264..-26, q = -63..-29)
    # ------------------------------------------------------------------------------------------
    GS_S0, GS_S1 = -264.0, -26.0
    GS_LEN = GS_S1 - GS_S0
    GS_Q_FR = -29.0
    GS_Q_BK = -63.0
    GS_DEP = abs(GS_Q_BK - GS_Q_FR)
    y_gs_base = ymin_trib  # exact 29.13 datum!
    y_gs_osm_roof = y_trib_target_roof  # exact 50.532 datum inside Circle Tribuene!
    y_gs_apron = y_gs_base + 2.4 * SC
    y_gs_top_seat = y_gs_osm_roof - 2.2 * SC

    # Front concrete crash parapet wall + crimson motorsport fascia + safety steel handrail
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_Q_FR, y_gs_base), fwd_bl, right_bl,
              GS_LEN, 1.1 * SC, (y_gs_apron - y_gs_base) + 0.9 * SC, C_CONC_LT, MAT_CONC)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_Q_FR + 0.55 * SC, y_gs_apron + 0.35 * SC), fwd_bl, right_bl,
              GS_LEN, 0.20 * SC, 0.45 * SC, C_ZOLD_RED, MAT_STEEL)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_Q_FR + 0.35 * SC, y_gs_apron + 1.15 * SC), fwd_bl, right_bl,
              GS_LEN, 0.14 * SC, 0.14 * SC, C_ALUM_LT, MAT_STEEL)

    n_tiers = 10 if is_q else 5
    tier_d = (GS_DEP - 2.2 * SC) / n_tiers
    tier_h = (y_gs_top_seat - y_gs_apron) / n_tiers
    seat_cols = [C_SEAT_RED, C_SEAT_RED, C_SEAT_CHAR, C_SEAT_WHT, C_SEAT_CHAR,
                 C_SEAT_RED, C_SEAT_RED, C_SEAT_CHAR, C_SEAT_CHAR, C_SEAT_RED]
    for ti in range(n_tiers):
        qt = GS_Q_FR - 1.0 * SC - (ti + 0.5) * tier_d
        yt = y_gs_apron + ti * tier_h
        A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), qt, yt - 0.15 * SC), fwd_bl, right_bl,
                  GS_LEN - 0.6 * SC, tier_d + 0.08 * SC, tier_h * 0.55, C_CONC_MID, MAT_CONC)
        A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), qt - tier_d * 0.12, yt + tier_h * 0.40), fwd_bl, right_bl,
                  GS_LEN - 1.2 * SC, tier_d * 0.62, tier_h * 0.58, seat_cols[ti % len(seat_cols)], MAT_SEAT)

    if is_q:
        n_aisles = 9
        for ai in range(n_aisles):
            sa = GS_S0 + (ai + 0.5) * (GS_LEN / n_aisles)
            A.add_prism_beam(to_bl(sa, GS_Q_FR - 1.2 * SC, y_gs_apron + 0.35 * SC),
                             to_bl(sa, GS_Q_BK + 1.2 * SC, y_gs_top_seat + 0.20 * SC),
                             1.45 * SC, 0.45 * SC, C_CONC_LT, MAT_CONC)
            if ai % 2 == 1:
                A.add_box(to_bl(sa, GS_Q_FR - GS_DEP * 0.42, y_gs_apron + 3.2 * tier_h), fwd_bl, right_bl,
                          2.8 * SC, 1.8 * SC, 2.4 * SC, C_VOM_DARK, MAT_CONC)

    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_Q_BK, y_gs_base), fwd_bl, right_bl,
              GS_LEN, 1.4 * SC, y_gs_osm_roof - y_gs_base, C_CONC_MID, MAT_CONC)
    for end_s in (GS_S0, GS_S1):
        A.add_box(to_bl(end_s, 0.5 * (GS_Q_FR + GS_Q_BK), y_gs_base), fwd_bl, right_bl,
                  1.1 * SC, GS_DEP, (y_gs_top_seat - y_gs_base) + 0.8 * SC, C_CONC_LT, MAT_CONC)

    GS_ROOF_FR = GS_Q_FR + 3.2 * SC
    GS_ROOF_BK = GS_Q_BK - 1.5 * SC
    GS_ROOF_D = abs(GS_ROOF_FR - GS_ROOF_BK)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), 0.5 * (GS_ROOF_FR + GS_ROOF_BK), y_gs_osm_roof - 0.65 * SC), fwd_bl, right_bl,
              GS_LEN + 2.8 * SC, GS_ROOF_D, 0.65 * SC, C_WHITE_ARC, MAT_CONC, bevel_m=0.06 if is_q else 0.0)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_ROOF_FR, y_gs_osm_roof - 0.95 * SC), fwd_bl, right_bl,
              GS_LEN + 2.8 * SC, 0.40 * SC, 0.95 * SC, C_SILVER_ARCH, MAT_STEEL)
    A.add_box(to_bl(0.5 * (GS_S0 + GS_S1), GS_ROOF_FR + 0.24 * SC, y_gs_osm_roof - 0.95 * SC), fwd_bl, right_bl,
              GS_LEN + 2.8 * SC, 0.16 * SC, 0.26 * SC, C_ZOLD_RED, MAT_STEEL)

    n_cols = 13 if is_q else 7
    for ci in range(n_cols):
        sc_c = GS_S0 + ci * (GS_LEN / (n_cols - 1))
        cx_b, cy_b, _ = to_bl(sc_c, GS_Q_BK + 0.8 * SC, 0.0)
        A.add_cyl_vertical(cx_b, cy_b, y_gs_base, y_gs_osm_roof + 0.5 * SC,
                           0.36 * SC, 0.32 * SC, cyl_segs, C_ALUM_LT, MAT_STEEL)
        A.add_prism_beam(to_bl(sc_c, GS_Q_BK + 0.5 * SC, y_gs_osm_roof - 1.15 * SC),
                         to_bl(sc_c, GS_ROOF_FR - 0.4 * SC, y_gs_osm_roof - 0.72 * SC),
                         0.34 * SC, 0.52 * SC, C_STEEL_MD, MAT_STEEL)
        A.add_prism_beam(to_bl(sc_c, GS_Q_BK + 0.8 * SC, y_gs_osm_roof - 3.6 * SC),
                         to_bl(sc_c, GS_Q_BK + 7.5 * SC, y_gs_osm_roof - 0.95 * SC),
                         0.24 * SC, 0.24 * SC, C_STEEL_DK, MAT_STEEL)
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
        if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 12.0 * SC:
            return False
        yb = ground_height(ctx, mx, mz) - 0.8 * SC
        lt = (TG[ii, 0], -TG[ii, 1])
        lr = (NR[ii, 0] * side_sg, -NR[ii, 1] * side_sg)
        o_bl = Vector((mx, -mz, yb))
        l_u = length_m * SC
        d_u = 10.5 * SC
        nt = 6 if is_q else 3
        tier_du = d_u / nt
        for ti in range(nt):
            q_off = (-0.5 * d_u) + (ti + 0.5) * tier_du
            y_step = 1.4 * SC + ti * 0.92 * SC
            p_base = o_bl + Vector((lr[0] * q_off, lr[1] * q_off, 0.0))
            A.add_box(p_base, lt, lr, l_u - 0.3 * SC, tier_du + 0.06 * SC, y_step + 0.40 * SC,
                      C_CONC_MID, MAT_CONC)
            p_t = o_bl + Vector((lr[0] * q_off, lr[1] * q_off, y_step + 0.35 * SC))
            A.add_box(p_t, lt, lr, l_u - 0.9 * SC, tier_du * 0.68, 0.55 * SC,
                      C_SEAT_RED if ti % 2 == 0 else C_SEAT_CHAR, MAT_SEAT)
        A.add_box(o_bl + Vector((lr[0] * (-0.52 * d_u), lr[1] * (-0.52 * d_u), 0.0)),
                  lt, lr, l_u, 0.85 * SC, 2.3 * SC, C_CONC_LT, MAT_CONC)
        A.add_box(o_bl + Vector((lr[0] * (-0.52 * d_u - 0.35 * SC), lr[1] * (-0.52 * d_u - 0.35 * SC), 1.75 * SC)),
                  lt, lr, l_u, 0.16 * SC, 0.38 * SC, C_ZOLD_RED, MAT_STEEL)
        A.add_box(o_bl + Vector((lr[0] * (0.52 * d_u), lr[1] * (0.52 * d_u), 0.0)),
                  lt, lr, l_u, 0.95 * SC, 9.6 * SC, C_CONC_MID, MAT_CONC)
        for end_f in (-0.5, 0.5):
            A.add_box(o_bl + Vector((lt[0] * (end_f * l_u), lt[1] * (end_f * l_u), 0.0)),
                      lt, lr, 0.95 * SC, d_u + 0.9 * SC, 7.6 * SC, C_CONC_LT, MAT_CONC)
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

    build_chicane_stand(1108,  1, 22.0, 38.0)
    build_chicane_stand(2325, -1, 24.0, 42.0)

    # ------------------------------------------------------------------------------------------
    # 5. FIVE REAL-VIDEO ICONIC ZOLDER BRIDGES (STRICTLY ZERO VERTICES OVER ROAD mind < halb!)
    # ------------------------------------------------------------------------------------------
    # 5A. Start/Finish Arched White/Silver Steel Truss Bridge + Timing/Start-Light Banner (s = +56.0 ~ idx 20!)
    # Placed visibly AHEAD of pts[0] so it frames the 0% Start/Finish view heroically like sb_m3 row 4 col 5!
    # STRICT auf === 0: all spanning chords/quads have endpoints strictly at Q_GL=-16.8 & Q_GR=+18.6 (mind > halb=11.07)!
    SF_S = 56.0
    y_sf = road_at(SF_S, 0.0)
    Q_GL = -16.8
    Q_GR =  18.6
    Q_GM = 0.5 * (Q_GL + Q_GR)
    G_SPAN = Q_GR - Q_GL
    Y_CL = y_sf + 6.4 * SC
    G_H = 3.15 * SC
    G_D = 1.95 * SC

    for qp, s_in in ((Q_GL, 1.0), (Q_GR, -1.0)):
        yp0 = safe_base_sq(SF_S, qp, min(gnd_at(SF_S, qp), y_sf) - 0.6 * SC)
        # Architectural grounded concrete plinth + twin open-truss white/silver steel portal columns (strictly outside road!)
        A.add_box(to_bl(SF_S, qp, yp0), fwd_bl, right_bl, 2.6 * SC, 2.2 * SC, (y_sf + 1.8 * SC) - yp0,
                  C_CONC_LT, MAT_CONC, bevel_m=0.06 if is_q else 0.0)
        for ds_leg in (-0.85 * SC, 0.85 * SC):
            A.add_prism_beam(to_bl(SF_S + ds_leg, qp, y_sf + 1.6 * SC),
                             to_bl(SF_S + ds_leg, qp, Y_CL + G_H + 0.5 * SC),
                             0.34 * SC, 0.34 * SC, C_WHITE_ARC, MAT_STEEL)
        # Steel portal cross-ties & diagonal X-bracing between twin portal legs
        for zh_t in (y_sf + 3.4 * SC, y_sf + 5.6 * SC, Y_CL + G_H + 0.3 * SC):
            A.add_prism_beam(to_bl(SF_S - 0.85 * SC, qp, zh_t),
                             to_bl(SF_S + 0.85 * SC, qp, zh_t),
                             0.22 * SC, 0.22 * SC, C_SILVER_ARCH, MAT_STEEL)
        if is_q:
            A.add_prism_beam(to_bl(SF_S - 0.85 * SC, qp, y_sf + 1.8 * SC),
                             to_bl(SF_S + 0.85 * SC, qp, y_sf + 5.4 * SC),
                             0.14 * SC, 0.14 * SC, C_ALUM_LT, MAT_STEEL)
            A.add_prism_beam(to_bl(SF_S + 0.85 * SC, qp, y_sf + 1.8 * SC),
                             to_bl(SF_S - 0.85 * SC, qp, y_sf + 5.4 * SC),
                             0.14 * SC, 0.14 * SC, C_ALUM_LT, MAT_STEEL)
        # Sculpted white/silver arched knee-brace haunch sweeping inward strictly outside road (|q_knee| >= 12.9 > 11.07!)
        q_knee = qp + s_in * (3.7 * SC if qp > 0 else 2.1 * SC)
        for ds_leg in (-0.80 * SC, 0.80 * SC):
            A.add_prism_beam(to_bl(SF_S + ds_leg, qp + s_in * 0.35 * SC, Y_CL - 2.6 * SC),
                             to_bl(SF_S + ds_leg, q_knee, Y_CL + 0.08 * SC),
                             0.30 * SC, 0.36 * SC, C_WHITE_ARC, MAT_STEEL)
        # Crimson portal cap accent collar
        A.add_box(to_bl(SF_S, qp, Y_CL + G_H + 0.35 * SC), fwd_bl, right_bl,
                  2.6 * SC, 2.4 * SC, 0.38 * SC, C_ZOLD_RED, MAT_STEEL)
    # Single unsubdivided full-span white/silver steel truss body + arched coping cap + dark start-light visor (ZERO road verts!)
    A.add_box(to_bl(SF_S, Q_GM, Y_CL), fwd_bl, right_bl, G_D, G_SPAN + 0.8 * SC, G_H, C_WHITE_ARC, MAT_STEEL)
    A.add_box(to_bl(SF_S, Q_GM, Y_CL + G_H), fwd_bl, right_bl, G_D + 0.34 * SC, G_SPAN + 1.0 * SC, 0.34 * SC,
              C_SILVER_ARCH, MAT_STEEL)
    A.add_box(to_bl(SF_S, Q_GM, Y_CL - 0.14 * SC), fwd_bl, right_bl, G_D + 0.24 * SC, G_SPAN + 0.6 * SC, 0.20 * SC,
              C_STEEL_DK, MAT_STEEL)
    add_sign_panel(SF_S - G_D * 0.5 - 0.06 * SC, Q_GM, Y_CL - 0.06 * SC, G_SPAN, G_H + 0.08 * SC, (-1.0, 0.0), 2, 2, 1022, 254)
    add_sign_panel(SF_S + G_D * 0.5 + 0.06 * SC, Q_GM, Y_CL - 0.06 * SC, G_SPAN, G_H + 0.08 * SC, ( 1.0, 0.0), 2, 2, 1022, 254)

    # Helper for vertex-free full-span real-video bridges across track
    def build_real_zolder_bridge(b_idx, body_col, trim_col, tower_col, uv_rect, deck_d_m=3.2, deck_h_m=3.1, sloped_ramps=False):
        ii = b_idx % n
        bx, bz = float(C[ii, 0]), float(C[ii, 1])
        lt = (float(TG[ii, 0]), -float(TG[ii, 1]))
        lr = (float(NR[ii, 0]), -float(NR[ii, 1]))
        sp = halb + 6.4 * SC  # 22.88u each side — strictly clear of halb=11.07!
        yr = max(ground_height(ctx, bx, bz), float(ctx['pts_y'][ii]))
        yc = yr + 6.8 * SC
        for s_side in (-1.0, 1.0):
            px_t = bx + NR[ii, 0] * (s_side * sp)
            pz_t = bz + NR[ii, 1] * (s_side * sp)
            yt0 = safe_base_y(px_t, pz_t, min(ground_height(ctx, px_t, pz_t), yr) - 1.2 * SC)
            # Grounded architectural abutment/stair core strictly outside road
            A.add_box((px_t, -pz_t, yt0), lt, lr, (deck_d_m + 1.0) * SC, 3.6 * SC, (yc + (deck_h_m + 0.9) * SC) - yt0,
                      tower_col, MAT_CONC, bevel_m=0.08 if is_q else 0.0)
            A.add_box((px_t, -pz_t, yc + (deck_h_m + 0.9) * SC), lt, lr, (deck_d_m + 1.4) * SC, 4.0 * SC, 0.34 * SC,
                      trim_col, MAT_STEEL)
            # Angled knee brace strictly outside road (from pylon foot to pylon top-inner edge at |q| = sp - 2.0*SC > 19u!)
            p_in_x = bx + NR[ii, 0] * (s_side * (sp - 2.2 * SC))
            p_in_z = bz + NR[ii, 1] * (s_side * (sp - 2.2 * SC))
            A.add_prism_beam((px_t, -pz_t, yc - 2.4 * SC), (p_in_x, -p_in_z, yc + 0.2 * SC),
                             0.48 * SC, 0.56 * SC, trim_col, MAT_STEEL)
            if sloped_ramps:
                # Iconic Zolder concrete embankment abutment wing extending outward (sb_m3 row 1 col 3!)
                px_r = bx + NR[ii, 0] * (s_side * (sp + 4.8 * SC))
                pz_r = bz + NR[ii, 1] * (s_side * (sp + 4.8 * SC))
                yr0 = min(ground_height(ctx, px_r, pz_r), yr) - 1.2 * SC
                A.add_prism_beam((px_r, -pz_r, yr0 + 1.6 * SC), (px_t, -pz_t, yc + 0.9 * SC),
                                 deck_d_m * SC, 1.5 * SC, C_CONC_WETH, MAT_CONC)
        # Single unsubdivided full-span bridge body (endpoints strictly at +-sp -> ZERO vertices over road!)
        span_tot = sp * 2.0
        A.add_box((bx, -bz, yc), lt, lr, deck_d_m * SC, span_tot, deck_h_m * SC, body_col, MAT_STEEL)
        A.add_box((bx, -bz, yc - 0.36 * SC), lt, lr, (deck_d_m + 0.32) * SC, span_tot + 0.4 * SC, 0.40 * SC,
                  C_WHITE_ARC, MAT_CONC)
        A.add_box((bx, -bz, yc + deck_h_m * SC), lt, lr, (deck_d_m + 0.35) * SC, span_tot + 0.4 * SC, 0.42 * SC,
                  trim_col, MAT_STEEL)
        px0, py0, px1, py1 = uv_rect
        for dir_s in (-1.0, 1.0):
            n_bl = Vector((lt[0] * dir_s, lt[1] * dir_s, 0.0)).normalized()
            up_v = Vector((0.0, 0.0, 1.0))
            rv = up_v.cross(n_bl).normalized()
            cb = Vector((bx, -bz, yc + 0.05 * SC)) + n_bl * ((deck_d_m * 0.5 + 0.06) * SC)
            S.add_quad_uv(cb - rv * (span_tot * 0.49), cb + rv * (span_tot * 0.49),
                          cb + rv * (span_tot * 0.49) + up_v * ((deck_h_m - 0.10) * SC),
                          cb - rv * (span_tot * 0.49) + up_v * ((deck_h_m - 0.10) * SC),
                          px0, py0, px1, py1)

    # 5B. Pre-Kleine Dark Steel Arch Bridge (idx = 1020, sb_m1 row 2 col 5!)
    build_real_zolder_bridge(1020, C_BRIDGE_DARK, C_ZOLD_RED, C_CONC_WETH, (1026, 322, 2046, 478),
                             deck_d_m=3.1, deck_h_m=2.95, sloped_ramps=False)
    # 5C. Post-Kleine Concrete/Glazed Pedestrian Footbridge (idx = 1205, yt_sddefault.jpg & sb_m1 row 4 col 5!)
    build_real_zolder_bridge(1205, C_CONC_LT, C_STEEL_DK, C_CONC_WETH, (2, 258, 510, 446),
                             deck_d_m=3.2, deck_h_m=3.15, sloped_ramps=False)
    # 5D. Back-Straight Bold Crimson-Red Bridge (idx = 2110, sb_m3 row 1 col 3!)
    build_real_zolder_bridge(2110, C_ZOLD_RED, C_WHITE_ARC, C_CONC_WETH, (1026, 482, 2046, 638),
                             deck_d_m=3.3, deck_h_m=3.15, sloped_ramps=True)
    # 5E. Back-Straight Cobalt-Blue Bridge (idx = 2210, sb_m3 row 2 col 2!)
    build_real_zolder_bridge(2210, C_BRIDGE_BLUE, C_WHITE_ARC, C_CONC_LT, (1026, 642, 2046, 798),
                             deck_d_m=3.0, deck_h_m=2.95, sloped_ramps=False)

    # ------------------------------------------------------------------------------------------
    # 6. SIGNATURE REAL-VIDEO CHICANE WALLS, RETAINING WALLS, HEDGES, TIRE WALLS & 3D SAUSAGE KERBS
    # ------------------------------------------------------------------------------------------
    def build_redwhite_barrier_run(i0, i1, side_sg, offset_m, block_step=4, h_m=1.08, thick_m=0.82):
        """Alternating RED & WHITE beveled concrete/TecPro chicane barriers (yt_sddefault.jpg, sb_m1..m3!)."""
        span = (i1 - i0) % n
        blk_i = 0
        for k in range(0, span, block_step):
            ia = (i0 + k) % n
            ib = (i0 + min(span, k + block_step)) % n
            im_i = (i0 + min(span, k + block_step // 2)) % n
            pa = C[ia] + NR[ia] * (side_sg * (halb + offset_m * SC))
            pb = C[ib] + NR[ib] * (side_sg * (halb + offset_m * SC))
            pm = 0.5 * (pa + pb)
            if float(np.hypot(C[:, 0] - pm[0], C[:, 1] - pm[1]).min()) < halb + 2.8 * SC:
                continue
            seg_vec = pb - pa
            seg_len = float(math.hypot(seg_vec[0], seg_vec[1]))
            if seg_len < 0.5:
                continue
            lt = (float(seg_vec[0] / seg_len), -float(seg_vec[1] / seg_len))
            lr = (-lt[1], lt[0])
            yg = ground_height(ctx, float(pm[0]), float(pm[1])) - 0.25 * SC
            col = C_ZOLD_RED if (blk_i % 2 == 0) else C_WHITE_ARC
            A.add_box((float(pm[0]), -float(pm[1]), yg), lt, lr,
                      seg_len + 0.08, thick_m * SC, (h_m + 0.25) * SC, col, MAT_CONC)
            blk_i += 1

    def build_concrete_retaining_wall(i0, i1, side_sg, offset_m, h_m=2.85, with_hedges=False, with_signs=False):
        """Tall weathered precast concrete retaining wall + optional signage & lush overhanging hedge tops!"""
        span = (i1 - i0) % n
        step = 6
        rng_h = np.random.default_rng(1000 + i0)
        seg_idx = 0
        for k in range(0, span, step):
            ia = (i0 + k) % n
            ib = (i0 + min(span, k + step)) % n
            pa = C[ia] + NR[ia] * (side_sg * (halb + offset_m * SC))
            pb = C[ib] + NR[ib] * (side_sg * (halb + offset_m * SC))
            pm = 0.5 * (pa + pb)
            if float(np.hypot(C[:, 0] - pm[0], C[:, 1] - pm[1]).min()) < halb + 3.5 * SC:
                continue
            seg_vec = pb - pa
            seg_len = float(math.hypot(seg_vec[0], seg_vec[1]))
            if seg_len < 0.8:
                continue
            lt = (float(seg_vec[0] / seg_len), -float(seg_vec[1] / seg_len))
            lr = (-lt[1], lt[0])
            yg = ground_height(ctx, float(pm[0]), float(pm[1])) - 0.65 * SC
            # Weathered concrete retaining wall slab + concrete pilaster joint
            A.add_box((float(pm[0]), -float(pm[1]), yg), lt, lr,
                      seg_len + 0.14, 0.72 * SC, (h_m + 0.65) * SC, C_CONC_WETH, MAT_CONC)
            A.add_box((float(pa[0]), -float(pa[1]), yg), lt, lr,
                      0.45 * SC, 0.92 * SC, (h_m + 0.72) * SC, C_CONC_LT, MAT_CONC)
            if with_signs and seg_idx % 2 == 0:
                # Track-facing Kleine Chicane motorsport retaining-wall banners (yt_sddefault.jpg!)
                # Normal points toward track (-side_sg * NR)
                im_i = (i0 + min(span, k + step // 2)) % n
                n_bl = Vector((-NR[im_i, 0] * side_sg, NR[im_i, 1] * side_sg, 0.0)).normalized()
                up_v = Vector((0.0, 0.0, 1.0))
                rv_w = up_v.cross(n_bl).normalized()
                cb = Vector((float(pm[0]), -float(pm[1]), yg + 0.85 * SC)) + n_bl * (0.40 * SC)
                S.add_quad_uv(cb - rv_w * (seg_len * 0.46), cb + rv_w * (seg_len * 0.46),
                              cb + rv_w * (seg_len * 0.46) + up_v * (1.75 * SC),
                              cb - rv_w * (seg_len * 0.46) + up_v * (1.75 * SC),
                              1026, 802, 1534, 938)
            if with_hedges:
                # Natural organic multi-tone Belgian bush/hedge mounds overhanging the concrete retaining wall (NOT boxy blocks!)
                n_cl = 3 if is_q else 1
                for ci in range(n_cl):
                    f_t = (ci + 0.5) / float(n_cl)
                    hx = float(pa[0] + seg_vec[0] * f_t) + float(NR[ia, 0]) * (side_sg * float(rng_h.uniform(-0.15, 0.35)) * SC)
                    hz = float(pa[1] + seg_vec[1] * f_t) + float(NR[ia, 1]) * (side_sg * float(rng_h.uniform(-0.15, 0.35)) * SC)
                    rx_b = (seg_len / float(n_cl)) * float(rng_h.uniform(0.62, 0.82))
                    ry_b = float(rng_h.uniform(1.05, 1.55)) * SC
                    rz_b = float(rng_h.uniform(1.35, 2.25)) * SC
                    hc = (C_HEDGE_DK, C_HEDGE_MID, C_HEDGE_LT)[(seg_idx + ci) % 3]
                    A.add_organic_bush_cluster((hx, -hz, yg + (h_m - 0.15) * SC), lt, lr,
                                               rx_b, ry_b, rz_b, hc, rng_h,
                                               segs=8 if is_q else 6, rings_n=4 if is_q else 3)
            seg_idx += 1

    def build_trackside_ad_boards(i0, i1, side_sg, offset_m, step=8, h_m=1.18, crimson_mode=False):
        """Crisp full-lap white/red brand-free motorsport trackside barrier signage boards (ZERO brand logos!)."""
        span = (i1 - i0) % n
        step_eff = step if is_q else step * 2
        b_cnt = 0
        for k in range(0, span, step_eff):
            ia = (i0 + k) % n
            ib = (i0 + min(span, k + step_eff - 1)) % n
            im_i = (i0 + min(span, k + step_eff // 2)) % n
            if side_sg > 0 and bucht[im_i] > 0.3:
                continue
            pa = C[ia] + NR[ia] * (side_sg * (halb + offset_m * SC))
            pb = C[ib] + NR[ib] * (side_sg * (halb + offset_m * SC))
            pm = 0.5 * (pa + pb)
            if float(np.hypot(C[:, 0] - pm[0], C[:, 1] - pm[1]).min()) < halb + 2.8 * SC:
                continue
            seg_vec = pb - pa
            seg_len = float(math.hypot(seg_vec[0], seg_vec[1]))
            if seg_len < 3.0:
                continue
            lt = (float(seg_vec[0] / seg_len), -float(seg_vec[1] / seg_len))
            lr = (-lt[1], lt[0])
            yg = safe_base_y(float(pm[0]), float(pm[1]), ground_height(ctx, float(pm[0]), float(pm[1])) - 0.10 * SC)
            # Slim dark steel frame backing (lightweight: 1 box per board!)
            A.add_box((float(pm[0]), -float(pm[1]), yg + 0.12 * SC), lt, lr,
                      seg_len, 0.16 * SC, h_m * SC, C_STEEL_DK, MAT_STEEL)
            # Crisp track-facing SignBM front panel (alternating white/red CIRCUIT ZOLDER / GT WORLD / BELGIUM / ENDURANCE!)
            n_bl = Vector((-NR[im_i, 0] * side_sg, NR[im_i, 1] * side_sg, 0.0)).normalized()
            up_v = Vector((0.0, 0.0, 1.0))
            rv_w = up_v.cross(n_bl).normalized()
            cb = Vector((float(pm[0]), -float(pm[1]), yg + 0.14 * SC)) + n_bl * (0.11 * SC)
            if crimson_mode and (b_cnt % 2 == 0):
                ux0, uy0, ux1, uy1 = 1026, 2, 2046, 158
            else:
                ux0, uy0, ux1, uy1 = 1026, 802, 1534, 938
            S.add_quad_uv(cb - rv_w * (seg_len * 0.49), cb + rv_w * (seg_len * 0.49),
                          cb + rv_w * (seg_len * 0.49) + up_v * ((h_m - 0.02) * SC),
                          cb - rv_w * (seg_len * 0.49) + up_v * ((h_m - 0.02) * SC),
                          ux0, uy0, ux1, uy1)
            b_cnt += 1

    def build_sausage_kerbs(i0, i1, side_sg, q_off_u=4.4, step=3):
        """3D low-profile red/white/yellow anti-cut sausage kerbs on chicane aprons (height 0.19m!)."""
        span = (i1 - i0) % n
        ki = 0
        for k in range(1, span - 1, step):
            ii = (i0 + k) % n
            mx = float(C[ii, 0] + NR[ii, 0] * (side_sg * (halb + q_off_u)))
            mz = float(C[ii, 1] + NR[ii, 1] * (side_sg * (halb + q_off_u)))
            if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 2.6:
                continue
            yg = ground_height(ctx, mx, mz) - 0.08 * SC
            lt = (float(TG[ii, 0]), -float(TG[ii, 1]))
            lr = (float(NR[ii, 0]), -float(NR[ii, 1]))
            col = (C_KERB_YEL, C_ZOLD_RED, C_WHITE_ARC)[ki % 3]
            A.add_box((mx, -mz, yg), lt, lr, 1.65 * SC, 0.72 * SC, 0.27 * SC,
                      col, MAT_CONC)
            ki += 1

    def build_tire_wall_run(i0, i1, side_sg, offset_m, step=4):
        """Belted black/white FIA tire wall stacks at chicane & hairpin braking runoffs."""
        span = (i1 - i0) % n
        ti_c = 0
        for k in range(0, span, step):
            ii = (i0 + k) % n
            mx = float(C[ii, 0] + NR[ii, 0] * (side_sg * (halb + offset_m * SC)))
            mz = float(C[ii, 1] + NR[ii, 1] * (side_sg * (halb + offset_m * SC)))
            if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 3.2 * SC:
                continue
            yg = ground_height(ctx, mx, mz) - 0.15 * SC
            col = C_RUBBER_BLK if (ti_c % 3 != 0) else C_WHITE_ARC
            if is_q:
                # Dual stacked tire columns (12-seg cylinders + conveyor belt face)
                A.add_cyl_vertical(mx, -mz, yg, yg + 1.15 * SC, 0.52 * SC, 0.52 * SC, 12, col, MAT_CONC, smooth=True)
            else:
                lt = (float(TG[ii, 0]), -float(TG[ii, 1]))
                lr = (float(NR[ii, 0]), -float(NR[ii, 1]))
                A.add_box((mx, -mz, yg), lt, lr, 2.2 * SC, 0.95 * SC, 1.15 * SC, col, MAT_CONC)
            ti_c += 1

    # 6A. T1 Eerste Linkse (8%) & Sterrenwacht / Kanaalbocht / Bianchi (21%):
    # Trackside white/red motorsport barrier signage boards + exit red/white barriers + tire walls!
    build_redwhite_barrier_run(188, 244, -1, 5.8, block_step=5)
    build_trackside_ad_boards(136, 244,  1, 6.2, step=8, crimson_mode=True)    # T1 outer right boards (8%)
    build_trackside_ad_boards(186, 250, -1, 7.2, step=9, crimson_mode=False)   # T1 exit left boards (8%)
    build_trackside_ad_boards(336, 424, -1, 6.8, step=10, crimson_mode=False)  # Sterrenwacht boards
    build_trackside_ad_boards(488, 608, -1, 7.2, step=9, crimson_mode=True)    # Kanaalbocht left boards (21%)
    build_trackside_ad_boards(505, 610,  1, 6.2, step=10, crimson_mode=False)  # Kanaalbocht right boards (21%)
    build_trackside_ad_boards(672, 764, -1, 7.8, step=10, crimson_mode=True)   # Bianchi outer boards

    # 6B. Pre-Kleine (37%) & Kleine Chicane (42%):
    # Trackside boards framing Pre-Kleine dark steel arch + bold red/white chicane walls + retaining wall + natural bushes!
    build_trackside_ad_boards(944, 1014, -1, 6.0, step=8, crimson_mode=False)  # Pre-Kleine left approach (37%)
    build_trackside_ad_boards(944, 1014,  1, 6.2, step=8, crimson_mode=True)   # Pre-Kleine right approach (37%)
    build_trackside_ad_boards(1030, 1076, -1, 6.0, step=8, crimson_mode=True)
    build_redwhite_barrier_run(1078, 1188, -1, 5.4, block_step=4)
    build_redwhite_barrier_run(1078, 1152,  1, 5.8, block_step=4)
    build_concrete_retaining_wall(1118, 1196, -1, 8.2, h_m=2.95, with_hedges=True, with_signs=True)
    build_tire_wall_run(1070, 1106, 1, 7.6, step=4)
    build_sausage_kerbs(1086, 1112, -1, q_off_u=4.5, step=3)
    build_sausage_kerbs(1115, 1138,  1, q_off_u=4.5, step=3)

    # 6C. Sacramentsheuvel (50%) & Gilles Villeneuve Chicane / Terlamenbocht (64%):
    build_redwhite_barrier_run(1306, 1386, -1, 6.2, block_step=5)
    build_redwhite_barrier_run(1316, 1392,  1, 6.4, block_step=5)
    build_trackside_ad_boards(1272, 1408, -1, 7.6, step=9, crimson_mode=True)  # Sacramentsheuvel left (50%)
    build_trackside_ad_boards(1280, 1408,  1, 7.8, step=9, crimson_mode=False) # Sacramentsheuvel right (50%)
    build_redwhite_barrier_run(1438, 1554,  1, 5.8, block_step=4)
    build_redwhite_barrier_run(1450, 1558, -1, 6.2, block_step=4)
    build_tire_wall_run(1434, 1468, -1, 8.5, step=4)
    build_sausage_kerbs(1447, 1470,  1, q_off_u=4.4, step=3)
    build_sausage_kerbs(1473, 1496, -1, q_off_u=4.4, step=3)
    build_trackside_ad_boards(1440, 1552,  1, 7.6, step=9, crimson_mode=True)  # Villeneuve boards
    build_trackside_ad_boards(1590, 1708,  1, 6.4, step=9, crimson_mode=False) # Terlamenbocht right boards (64%)
    build_trackside_ad_boards(1600, 1706, -1, 15.2, step=10, crimson_mode=True)# Terlamenbocht outer left behind gravel (64%)

    # 6D. Bolderberg Hairpin & Backstraight (80%): Left retaining wall + tire wall + backstraight barrier boards!
    build_concrete_retaining_wall(1842, 1916, -1, 5.2, h_m=2.15, with_hedges=False, with_signs=False)
    build_redwhite_barrier_run(1902, 1972, -1, 9.2, block_step=5)
    build_tire_wall_run(1898, 1958, -1, 11.4, step=5)
    build_trackside_ad_boards(2044, 2102, -1, 6.2, step=8, crimson_mode=False) # Backstraight pre-Red Bridge L (80%)
    build_trackside_ad_boards(2044, 2102,  1, 6.2, step=8, crimson_mode=True)  # Backstraight pre-Red Bridge R (80%)
    build_trackside_ad_boards(2120, 2202, -1, 6.4, step=9, crimson_mode=True)  # Between Red & Blue bridges L
    build_trackside_ad_boards(2120, 2202,  1, 6.4, step=9, crimson_mode=False) # Between Red & Blue bridges R

    # 6E. Jacky Ickx Chicane (91%): Braking-zone framing boards + bold red/white barriers + tire wall + sausage kerbs!
    build_redwhite_barrier_run(2224, 2274,  1, 6.2, block_step=5)
    build_trackside_ad_boards(2222, 2274, -1, 6.4, step=8, crimson_mode=True)  # Jacky Ickx braking L
    build_trackside_ad_boards(2222, 2272,  1, 7.6, step=8, crimson_mode=False) # Jacky Ickx braking R
    build_redwhite_barrier_run(2274, 2386, -1, 5.8, block_step=4)
    build_redwhite_barrier_run(2278, 2382,  1, 6.0, block_step=4)
    build_tire_wall_run(2268, 2306, 1, 8.2, step=4)
    build_sausage_kerbs(2280, 2309, -1, q_off_u=4.5, step=3)
    build_sausage_kerbs(2314, 2352,  1, q_off_u=4.5, step=3)
    build_trackside_ad_boards(2352, 2444, -1, 7.4, step=9, crimson_mode=False) # Jacky Ickx exit L (91%)
    build_trackside_ad_boards(2358, 2436,  1, 7.2, step=9, crimson_mode=True)  # Jacky Ickx exit R (91%)

    # ------------------------------------------------------------------------------------------
    # 7. 27 BOLD TRACK-HUGGING 3D BRAKING DISTANCE BOARDS (150/100/50) + 14 FIA ORANGE/WHITE MARSHAL POSTS
    # ------------------------------------------------------------------------------------------
    z_braking = [
        ('EersteLinkse',  142,  1),
        ('Sterrenwacht',  340, -1),
        ('Kanaalbocht',   460, -1),
        ('Bianchi',       661, -1),
        ('KleineChicane', 1090, 1),
        ('Sacraments',    1335, 1),
        ('Villeneuve',    1448, -1),
        ('Bolderberg',    1904, -1),
        ('JackyIckx',     2282, 1),
    ]
    board_uvs = {150: (514, 258, 766, 446), 100: (770, 258, 1022, 446), 50: (2, 450, 254, 638)}
    boards_ok = 0
    for zone_nm, apex_i, side_sg in z_braking:
        s_ap = s_m[apex_i]
        for dist_m in (150, 100, 50):
            s_tgt = (s_ap - float(dist_m)) % s_m[-1]
            bi = int(np.argmin(np.abs(s_m - s_tgt)))
            # Track-hugging placement right outside track edge & kerbs (halb + 3.8u = 14.87u -> inner edge > halb + 2.0u!)
            q_lat = halb + (float(bucht[bi]) if side_sg > 0 else 0.0) + 3.85
            mx = float(C[bi, 0] + NR[bi, 0] * (side_sg * q_lat))
            mz = float(C[bi, 1] + NR[bi, 1] * (side_sg * q_lat))
            if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 2.6:
                continue
            yb = safe_base_y(mx, mz, ground_height(ctx, mx, mz) - 0.30 * SC)
            # Angle board 12 deg inward toward oncoming drivers for maximum legibility!
            ang_in = -side_sg * math.radians(12.0)
            ca, sa_r = math.cos(ang_in), math.sin(ang_in)
            t0x, t0y = float(TG[bi, 0]), -float(TG[bi, 1])
            lt = (t0x * ca - t0y * sa_r, t0x * sa_r + t0y * ca)
            lr = (-lt[1], lt[0])
            bw, bh = 1.85 * SC, 1.25 * SC
            # On Start/Finish straight right crimson wall (bi < 118, side_sg > 0), elevate cleanly above wall coping!
            if zone_nm == 'EersteLinkse' and bi < 118:
                y_bd = max(yb + 0.90 * SC, road_height(ctx, mx, mz) + 1.54 * SC)
            else:
                y_bd = max(yb + 0.85 * SC, ground_height(ctx, mx, mz) + 0.82 * SC)
            # Crisp backing frame + twin steel mounting posts
            A.add_box((mx, -mz, y_bd), lt, lr, 0.14 * SC, bw, bh, C_STEEL_DK, MAT_STEEL)
            for po in (-0.58 * SC, 0.58 * SC):
                px_b = mx + lr[0] * po
                py_b = -mz + lr[1] * po
                A.add_prism_beam((px_b, py_b, yb), (px_b, py_b, y_bd + bh * 0.90),
                                 0.09 * SC, 0.09 * SC, C_ALUM_LT, MAT_STEEL)
            # Crisp front sign quad facing oncoming drivers (-lt)
            n_bl = Vector((-lt[0], -lt[1], 0.0)).normalized()
            up_v = Vector((0.0, 0.0, 1.0))
            rv = up_v.cross(n_bl).normalized()
            cb = Vector((mx, -mz, y_bd)) + n_bl * (0.09 * SC)
            px0, py0, px1, py1 = board_uvs[dist_m]
            S.add_quad_uv(cb - rv * (bw * 0.49), cb + rv * (bw * 0.49),
                          cb + rv * (bw * 0.49) + up_v * (bh * 0.98), cb - rv * (bw * 0.49) + up_v * (bh * 0.98),
                          px0, py0, px1, py1)
            boards_ok += 1

    # 14 Vivid Orange/White FIA Marshal Posts at exact key corner apexes & exits!
    marshal_specs = [
        (152, -1), (346,  1), (472,  1), (668,  1),
        (920, -1), (1082, 1), (1168, 1), (1340, -1),
        (1456, 1), (1618, 1), (1912, 1), (2088, -1),
        (2292, -1), (2405, 1),
    ]
    posts_ok = 0
    for mi_raw, sg in marshal_specs:
        mi = mi_raw % n
        dist_m = halb + (float(bucht[mi]) if sg > 0 else 0.0) + 7.2 * SC
        mx = float(C[mi, 0] + NR[mi, 0] * (sg * dist_m))
        mz = float(C[mi, 1] + NR[mi, 1] * (sg * dist_m))
        if float(np.hypot(C[:, 0] - mx, C[:, 1] - mz).min()) < halb + 4.8 * SC:
            continue
        ym = safe_base_y(mx, mz, ground_height(ctx, mx, mz) - 0.40 * SC)
        lt = (float(TG[mi, 0]), -float(TG[mi, 1]))
        lr = (float(NR[mi, 0]) * sg, -float(NR[mi, 1]) * sg)
        # Vivid FIA safety-orange & crisp white marshal booth base + cantilevered roof canopy
        A.add_box((mx, -mz, ym), lt, lr, 2.7 * SC, 2.2 * SC, 1.30 * SC, C_WHITE_ARC, MAT_CONC)
        A.add_box((mx, -mz, ym + 1.28 * SC), lt, lr, 2.8 * SC, 2.3 * SC, 0.36 * SC, C_FIA_ORANGE, MAT_STEEL)
        A.add_box((mx, -mz, ym + 3.05 * SC), lt, lr, 3.2 * SC, 2.7 * SC, 0.24 * SC, C_WHITE_ARC, MAT_CONC)
        A.add_box((mx, -mz, ym + 2.94 * SC), lt, lr, 3.28 * SC, 2.78 * SC, 0.16 * SC, C_FIA_ORANGE, MAT_STEEL)
        # Protective steel front safety guardrail wing facing track
        fx_g = mx - lr[0] * (1.45 * SC)
        fy_g = -mz - lr[1] * (1.45 * SC)
        A.add_box((fx_g, fy_g, ym + 0.55 * SC), lt, lr, 3.6 * SC, 0.16 * SC, 0.42 * SC, C_FIA_ORANGE, MAT_STEEL)
        if is_q:
            for ds_p in (-1.15 * SC, 1.15 * SC):
                for dq_p in (-0.95 * SC, 0.95 * SC):
                    px_p = mx + lt[0] * ds_p + lr[0] * dq_p
                    py_p = -mz + lt[1] * ds_p + lr[1] * dq_p
                    A.add_prism_beam((px_p, py_p, ym + 1.60 * SC), (px_p, py_p, ym + 3.05 * SC),
                                     0.09 * SC, 0.09 * SC, C_STEEL_DK, MAT_STEEL)
            # Twin FIA safety-flag masts with vivid yellow & green flag pennants
            for ds_f, f_col in ((-1.32 * SC, C_KERB_YEL), (1.32 * SC, C_FIA_GREEN)):
                fx_p = mx + lt[0] * ds_f - lr[0] * (1.15 * SC)
                fy_p = -mz + lt[1] * ds_f - lr[1] * (1.15 * SC)
                A.add_prism_beam((fx_p, fy_p, ym + 1.50 * SC), (fx_p, fy_p, ym + 4.35 * SC),
                                 0.06 * SC, 0.06 * SC, C_ALUM_LT, MAT_STEEL)
                A.add_box((fx_p + lt[0] * (0.38 * SC), fy_p + lt[1] * (0.38 * SC), ym + 3.72 * SC),
                          lt, lr, 0.72 * SC, 0.05 * SC, 0.52 * SC, f_col, MAT_CONC)
        posts_ok += 1

    # ------------------------------------------------------------------------------------------
    # 8. ALL 5 AAA 32-SEG WIND TURBINE STATIC TOWERS + FOUNDATIONS + NACELLES (BAKED IN CYCLES!)
    # ------------------------------------------------------------------------------------------
    for _, _, mx_w, mz_w, hh_m, _, yaw_r, _, _ in WIND_TURBINES:
        add_wind_turbine_static(A, ctx, mx_w, mz_w, hh_m, yaw_r, lod=lod)

    print(f'  [Zolder/{lod}] Built Sleek Pit Complex + North Wing, Crimson SF Walls, 2 Belgian Race Control Towers, '
          f'10-Tier Main Stand, 2 Chicane Stands, 5 Real-Video Bridges, Chicane Walls/Hedges/Kerbs, '
          f'{boards_ok} boards, {posts_ok} posts, 5 Wind Turbine Towers', flush=True)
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
    n_fac = map_r(nf.outputs['Fac'], 0.22, 0.78, 0.89, 1.09)

    z_rib = m_op('SINE', m_op('MULTIPLY', sep_p.outputs['Z'], 2.0 * math.pi / (0.24 * SC)))
    sh_fac = map_r(z_rib, -1.0, 1.0, 0.68, 1.24)
    sh_blend = m_op('ADD', m_op('SUBTRACT', 1.0, w_shutt), m_op('MULTIPLY', w_shutt, sh_fac))

    s_rib = m_op('SINE', m_op('MULTIPLY', m_op('ADD', sep_p.outputs['X'], sep_p.outputs['Y']), 2.0 * math.pi / (0.58 * SC)))
    st_fac = map_r(s_rib, -1.0, 1.0, 0.76, 1.16)
    st_blend = m_op('ADD', m_op('SUBTRACT', 1.0, w_seat), m_op('MULTIPLY', w_seat, st_fac))

    # Subtle architectural smoked-glass sky reflection gradient
    g_band = m_op('SINE', m_op('ADD', m_op('MULTIPLY', sep_p.outputs['X'], 0.08), m_op('MULTIPLY', sep_p.outputs['Z'], 0.34)))
    gl_fac = map_r(g_band, -1.0, 1.0, 0.84, 1.54)
    gl_blend = m_op('ADD', m_op('SUBTRACT', 1.0, w_glass), m_op('MULTIPLY', w_glass, gl_fac))

    hemi = map_r(sep_n.outputs['Z'], -0.85, 0.85, 0.68, 1.10)
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.samples = 16; ao.inputs['Distance'].default_value = 18.0
    ao_p = m_op('POWER', ao.outputs['AO'], 1.22)

    lf = m_op('MULTIPLY', m_op('MULTIPLY', ao_p, hemi),
              m_op('MULTIPLY', n_fac, m_op('MULTIPLY', sh_blend, m_op('MULTIPLY', st_blend, gl_blend))))
    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.0; ao_ramp.color_ramp.elements[0].color = (0.36, 0.39, 0.45, 1.0)
    ao_ramp.color_ramp.elements[1].position = 1.0; ao_ramp.color_ramp.elements[1].color = (1.11, 1.10, 1.08, 1.0)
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
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.0035,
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
# SURGICAL STRIP OF EXTENDED OSM OFFICE BLOCKS + 5 STATIC WIND TURBINES + BLOCKY SKYLIMIT TOWER
# ================================================================================================

def strip_legacy_zolder_blocks(objs, ctx):
    C = ctx['pts']
    p0, tx, tz, rx, rz = start_finish_basis(ctx)

    def to_sq(mx, mz):
        dx, dz = mx - p0[0], mz - p0[1]
        return dx * tx + dz * tz, dx * rx + dz * rz

    br_pts = [(float(C[430, 0]), float(C[430, 1])), (float(C[1490, 0]), float(C[1490, 1]))]
    wt_grounds = [(mx, mz, dem_height(ctx, mx, mz)) for _, _, mx, mz, _, _, _, _, _ in WIND_TURBINES]

    keep = []
    removed = []
    stripped = {}

    # Pre-group all tex_1..5 faces per stufe into connected OSM buildings by shared XY vertex footprint
    # so stripping any building within 185u of the circuit removes walls + roof cleanly together (ZERO floating roofs!)
    NEAR_OSM_DIST = 185.0
    tex_by_stufe = {'q': [], 'p': []}
    other_objs = []
    for o in objs:
        nm = str(o.get('os_name', ''))
        st = str(o.get('os_stufe', ''))
        if nm.startswith(('zold_hero_', 'zold_sign_', 'wt_rotor_')):
            removed.append(f'{nm}/{st}')
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        if nm.startswith('tex_'):
            if nm == 'tex_0':
                removed.append(f'{nm}/{st}')
                bpy.data.objects.remove(o, do_unlink=True)
                continue
            tex_by_stufe.setdefault(st, []).append(o)
        else:
            other_objs.append(o)

    # 1. Process lm_hero & non-tex objects (strip 5 static wind turbines & old blocky blue Skylimit Tower)
    for o in other_objs:
        nm = str(o.get('os_name', ''))
        st = str(o.get('os_stufe', ''))
        if nm.startswith('lm_hero'):
            me = o.data
            bm = bmesh.new()
            bm.from_mesh(me)
            to_del = []
            for f in bm.faces:
                fc = f.calc_center_median()
                mx, mz, my = fc.x, -fc.y, fc.z
                drop = False
                for wx, wz, wgnd in wt_grounds:
                    dw = math.hypot(mx - wx, mz - wz)
                    if dw < 16.0 or (dw < 98.0 and my > wgnd + 16.0):
                        drop = True
                        break
                if not drop and math.hypot(mx - SKYLIMIT_POS[0], mz - SKYLIMIT_POS[1]) < 25.0:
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
        keep.append(o)

    # 2. Connected-building strip for generic grey OSM tex_1..5 within 185u of the circuit
    for st, tobjs in tex_by_stufe.items():
        if not tobjs:
            continue
        bms = []
        face_records = []  # (obj_idx, face, drop_direct)
        vkey_to_fids = {}
        for oi, o in enumerate(tobjs):
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bms.append(bm)
            for f in bm.faces:
                fid = len(face_records)
                fc = f.calc_center_median()
                mx, mz = fc.x, -fc.y
                s, q = to_sq(mx, mz)
                d_track = math.sqrt(float(((C[:, 0] - mx) ** 2 + (C[:, 1] - mz) ** 2).min()))
                drop_direct = (d_track < NEAR_OSM_DIST)
                if not drop_direct:
                    if (-360.0 < s < 425.0) and (15.0 < q < 105.0):
                        drop_direct = True
                    elif (-360.0 < s < 300.0) and (-145.0 < q < -15.0):
                        drop_direct = True
                    elif (-14.0 < s < 14.0) and (abs(q) < 42.0):
                        drop_direct = True
                    else:
                        for bx, bz in br_pts:
                            if math.hypot(mx - bx, mz - bz) < 48.0:
                                drop_direct = True
                                break
                face_records.append((oi, f, drop_direct))
                for v in f.verts:
                    vk = (int(round(v.co.x * 2.0)), int(round(v.co.y * 2.0)))
                    vkey_to_fids.setdefault(vk, []).append(fid)

        # Union-Find across all faces sharing any XY vertex (links walls + roof of each exact OSM building!)
        n_f = len(face_records)
        parent = list(range(n_f))
        def find_r(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        for fids in vkey_to_fids.values():
            r0 = find_r(fids[0])
            for fid in fids[1:]:
                r1 = find_r(fid)
                if r0 != r1:
                    parent[r1] = r0

        drop_roots = set()
        for fid, (_, _, dd) in enumerate(face_records):
            if dd:
                drop_roots.add(find_r(fid))

        del_per_obj = [[] for _ in tobjs]
        for fid, (oi, f, _) in enumerate(face_records):
            if find_r(fid) in drop_roots:
                del_per_obj[oi].append(f)

        for oi, o in enumerate(tobjs):
            bm = bms[oi]
            to_del = del_per_obj[oi]
            nm = str(o.get('os_name', ''))
            me = o.data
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
            else:
                keep.append(o)

    print(f'[Strip] Removed: {removed} | Stripped near (<{NEAR_OSM_DIST:.0f}u) OSM faces: {stripped}', flush=True)
    return keep


def collect_kept_osm_xz(objs):
    """Collects world (mx, mz) coordinates of all remaining OSM building vertices (tex_1..5) for tree clearance."""
    pts_list = []
    for o in objs:
        nm = str(o.get('os_name', ''))
        if nm.startswith('tex_') and o.get('os_stufe') == 'q':
            me = o.data
            if len(me.vertices) == 0:
                continue
            co = np.empty(len(me.vertices) * 3, dtype=np.float32)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            pts_list.append(np.c_[co[:, 0], -co[:, 1]])
    return np.concatenate(pts_list, axis=0) if pts_list else np.zeros((0, 2), dtype=np.float32)


def measure_osm_circle_mins(objs, ctx):
    c_osm = osm_circle_centers(ctx)
    fallbacks = {'Tribuene': 29.13, 'Boxengebaeude': 23.80, 'VIP Tower': 29.41}
    out = {}
    for nm, (ox, oz, _, r) in c_osm.items():
        mn = fallbacks[nm]
        for o in objs:
            me = o.data
            if len(me.vertices) == 0:
                continue
            co = np.empty(len(me.vertices) * 3, dtype=np.float32)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            m = np.hypot(co[:, 0] - ox, (-co[:, 1]) - oz) < r
            if m.any():
                mn = min(mn, float(co[m, 2].min()))
        out[nm] = mn
    print(f'[OSM Circles] Existing min-Y datums after strip: {out}', flush=True)
    return out


# ================================================================================================
# STRICT MATHEMATICAL SELF-VERIFICATION (100% SELFTEST + ROTOR DREH + FOREST COMPLIANCE)
# ================================================================================================

def verify_zolder_strict(ctx):
    """Runs strict mathematical selftest verification on exported img/strecken/zolder/szene.{json,bin}
    AND img/strecken/zolder.json (forest trees, kerbs, 5 rotating wind turbine rotors, 3 OSM circles, auf=0)."""
    sj = json.load(open(os.path.join(ZOLD_DIR, 'szene.json'), encoding='utf-8'))
    sb = open(os.path.join(ZOLD_DIR, 'szene.bin'), 'rb').read()
    assert len(sb) == sj['ecken'] * 32 + sj['indizes'] * 2, 'szene.bin byte size mismatch!'
    assert len(sb) <= int(5.8 * 1048576), f'szene.bin > 5.8 MB ({len(sb)/1048576:.3f} MB)'
    assert 2900 <= sj['dreiecke']['q'] <= 150000, f'dreiecke.q out of range: {sj["dreiecke"]["q"]}'
    assert 500 <= sj['dreiecke']['p'] <= 40000, f'dreiecke.p out of range: {sj["dreiecke"]["p"]}'
    assert len(sj['texturen']) >= 6, f'texturen < 6: {len(sj["texturen"])}'
    assert any(t['datei'].startswith('img/tex/b_') and t.get('wdh') for t in sj['texturen']), 'Missing img/tex/b_* wdh texture!'

    V = np.frombuffer(sb, dtype='<f4', count=sj['ecken'] * 8).reshape(-1, 8)
    C = ctx['pts']; halb = ctx['halb']
    # 1. Check ZERO vertices over track (y - boden > 3 and mind < halb)
    px = V[:, 0] * 100.0; py = V[:, 1] * 100.0; pz = V[:, 2] * 100.0
    auf = 0
    for i in range(len(V)):
        d2 = (C[:, 0] - px[i]) ** 2 + (C[:, 1] - pz[i]) ** 2
        if float(d2.min()) < halb * halb:
            if py[i] - ground_height(ctx, px[i], pz[i]) > 3.0:
                auf += 1
    assert auf == 0, f'Zolder selftest FAIL: {auf} vertices above road (mind < halb)!'

    # 2. Check all 3 OSM roof-height check circles
    c_osm = osm_circle_centers(ctx)
    for nm in ('Tribuene', 'Boxengebaeude', 'VIP Tower'):
        ox, oz, hm, r = c_osm[nm]
        in_c = np.hypot(px - ox, pz - oz) < r
        assert in_c.any(), f'{nm} empty!'
        fuss = float(py[in_c].min())
        f0 = fuss + 0.6 * SC
        hit = np.any(np.abs(py[in_c] - f0 - hm * SC) < 0.6)
        assert hit, f'{nm} roof check FAILED! fuss={fuss:.2f}, target={(f0+hm*SC):.2f}, max={py[in_c].max():.2f}'
        print(f'  [OK] OSM Circle {nm:14s}: fuss={fuss:.2f}, target={(f0+hm*SC):.2f} HIT!', flush=True)

    # 3. Verify ALL 5 rotating wind turbine rotors in BOTH 'q' and 'p' LODs have exact dreh metadata!
    for stufe in ('q', 'p'):
        for wi, lbl, mx_w, mz_w, hh_m, _, yaw_r, radS_exp, ph_exp in WIND_TURBINES:
            tname = f'wt_rotor_{wi}_{stufe}'
            matches = [t for t in sj['teile'] if t.get('name') == tname and t.get('stufe') == stufe]
            assert len(matches) == 1, f'Missing rotating turbine rotor {tname} in szene.json!'
            dr = matches[0].get('dreh')
            assert isinstance(dr, dict), f'{tname} missing dreh dict!'
            piv = dr['piv']; ax = dr['ax']
            assert len(piv) == 3 and len(ax) == 3, f'{tname} invalid piv/ax!'
            ax_len = math.sqrt(ax[0]**2 + ax[1]**2 + ax[2]**2)
            assert abs(ax_len - 1.0) < 1e-4, f'{tname} ax not unit length: {ax_len}'
            _, _, _, _, _, piv_exp, ax_exp = _wind_turbine_frame(ctx, mx_w, mz_w, hh_m, yaw_r)
            piv_err = math.sqrt(sum((a - b) ** 2 for a, b in zip(piv, piv_exp)))
            assert piv_err < 1e-4, f'{tname} piv mismatch: {piv} vs {piv_exp}'
            assert abs(dr['radS'] - radS_exp) < 1e-4, f'{tname} radS mismatch: {dr["radS"]}'
            assert abs(dr['ph'] - ph_exp) < 1e-4, f'{tname} ph mismatch: {dr["ph"]}'
            if stufe == 'q':
                print(f'  [OK] Rotor {tname}: piv={piv}, ax={ax}, radS={dr["radS"]}, ph={dr["ph"]}, tris={matches[0]["indizes"]//3}', flush=True)

    # 4. Verify zolder.json dense uniform Belgian forest, kerbs & mauern!
    tj = json.load(open(ZOLD_JSON, encoding='utf-8'))
    baeume = tj.get('baeume', [])
    assert 2850 <= len(baeume) <= 2980, f'Forest count outside [2850, 2980]: {len(baeume)}!'
    min_tree_d = 1e9
    nah_selftest = 0
    selftest_lim = halb + 1.0 + 12.0 * SC
    n_pts = len(C)
    sec_all = [0] * 10
    sec_1500 = [0] * 10
    sec_even = [0] * 10
    for ti, o in enumerate(baeume):
        d2 = (C[:, 0] - o[0]) ** 2 + (C[:, 1] - o[1]) ** 2
        bi = int(np.argmin(d2))
        dm = math.sqrt(float(d2[bi]))
        if dm < min_tree_d:
            min_tree_d = dm
        if dm < selftest_lim:
            nah_selftest += 1
        sc_i = min(9, int(bi * 10 / n_pts))
        sec_all[sc_i] += 1
        if ti < 1500:
            sec_1500[sc_i] += 1
        if ti % 2 == 0:
            sec_even[sc_i] += 1
    assert nah_selftest == 0, f'Forest selftest FAIL: {nah_selftest} trees closer than {selftest_lim:.2f}u!'
    assert min_tree_d >= 35.5, f'Forest min_tree_d too small: {min_tree_d:.2f}u < 35.5u!'
    ks = [m for m in tj.get('markierungen', []) if m.get('streifen')]
    ks_bad = 0
    for m in ks:
        for qpt in m['pts']:
            dm = float(np.hypot(C[:, 0] - qpt[0], C[:, 1] - qpt[1]).min())
            if abs(dm - (halb + 0.95)) > 0.35:
                ks_bad += 1
    assert ks_bad == 0, f'Kerb precision FAIL: {ks_bad} outlier points!'
    m_counts = {}
    for m in tj.get('mauern', []):
        a_ = m.get('art', '?')
        m_counts[a_] = m_counts.get(a_, 0) + 1
    print(f'  [OK] Forest: {len(baeume)} trees (min_dist={min_tree_d:.2f}u >= 35.6u > {selftest_lim:.2f}u, 0 violations)', flush=True)
    print(f'       10%-sector ALL:        {sec_all}', flush=True)
    print(f'       10%-sector FIRST 1500: {sec_1500}', flush=True)
    print(f'       10%-sector MOBILE(2n): {sec_even}', flush=True)
    print(f'  [OK] Kerbs: {len(ks)} lines (0 outliers) | Flaechen: {len(tj.get("flaechen", []))} | Mauern: {len(tj.get("mauern", []))} ({m_counts})', flush=True)
    print(f'  [OK] Strict Zolder Verification PASSED: auf=0, q={sj["dreiecke"]["q"]}, p={sj["dreiecke"]["p"]}, '
          f'bin={len(sb)/1048576:.3f} MB (<= 5.8 MB), tex={len(sj["texturen"])}', flush=True)


def main():
    print('=== OmegaSim v2.1.47: Circuit Zolder Full-Lap Video Architect Overhaul ===', flush=True)

    # STEP 1: Import current 3D scene & surgically strip legacy OSM Start/Finish blocks, 5 static turbines & old blue Skylimit Tower
    ctx_init = load_track_ctx(ZOLD_JSON)
    meta, objs = szene_io.import_szene(ZOLD_DIR, basis='szene', scale=100.0, clear=True)
    kept_objs = strip_legacy_zolder_blocks(objs, ctx_init)
    kept_osm_pts = collect_kept_osm_xz(kept_objs)

    # STEP 2: Upgrade zolder.json (kies cleanup, pit apron, precision kerbs, green anti-cut aprons, catchfences, ~2,800 Belgian forest trees!)
    upgrade_zolder_track_json(kept_osm_pts=kept_osm_pts)
    ctx = load_track_ctx(ZOLD_JSON)
    osm_mins = measure_osm_circle_mins(kept_objs, ctx)

    # STEP 3: Generate crisp 2048x1024 signage, wall, bridge & rotor albedo atlas
    generate_zolder_sign_atlas(os.path.join(ZOLD_DIR, SIGN_ATLAS))

    # STEP 4: Build Real-Video AAA Circuit Zolder Architecture + 5 Static Turbine Towers (Q & P)
    Aq, Sq = build_zolder_hero_architecture(ctx, osm_mins, lod='q')
    Ap, Sp = build_zolder_hero_architecture(ctx, osm_mins, lod='p')

    hero_q = Aq.to_object('zold_hero_q', 'zold_hero_q', 'q')
    hero_p = Ap.to_object('zold_hero_p', 'zold_hero_p', 'p')
    sign_q = Sq.to_object('zold_sign_q', 'zold_sign_q', 'q', SIGN_ATLAS)
    sign_p = Sp.to_object('zold_sign_p', 'zold_sign_p', 'p', SIGN_ATLAS)

    # STEP 5: Build 5 Separate Rotating Wind Turbine Rotor Objects (wt_rotor_0..4_q & wt_rotor_0..4_p) with exact os_dreh!
    rotors_q = build_wind_turbine_rotors(ctx, lod='q')
    rotors_p = build_wind_turbine_rotors(ctx, lod='p')

    # STEP 6: Cycles GPU 2048x2048 PBR+AO Bake for hero architecture + static wind turbine towers
    ground_occ = create_ground_blocker(ctx)
    q_occ = [o for o in kept_objs if o.get('os_stufe') == 'q'] + [ground_occ, sign_q]
    smart_unwrap_and_bake(hero_q, hero_p, q_occ, os.path.join(ZOLD_DIR, HERO_ATLAS), size=2048, samples=64)
    bpy.data.objects.remove(ground_occ, do_unlink=True)

    # Safeguard: keep quads intact and split only if unique loops exceed 58,000 (< 65,535 uint16 vertex cap in szene_io.py!)
    def split_if_large(obj, max_loops=58000):
        me = obj.data
        if len(me.loops) <= max_loops:
            return [obj]
        n_polys = len(me.polygons)
        n_chunks = max(2, int(math.ceil(len(me.loops) / float(max_loops))))
        chunk_sz = int(math.ceil(n_polys / float(n_chunks)))
        print(f'  [Split] Splitting {obj.name} ({len(me.loops)} loops, {n_polys} polys) into {n_chunks} sub-parts (< {max_loops} loops each)', flush=True)
        out = []
        base_os = str(obj.get('os_name', obj.name))
        st = str(obj.get('os_stufe', ''))
        var = int(obj.get('os_variante', 0))
        mats = list(me.materials)
        for ci in range(n_chunks):
            p0_i = ci * chunk_sz
            p1_i = min(n_polys, (ci + 1) * chunk_sz)
            if p0_i >= p1_i:
                continue
            bm = bmesh.new()
            bm.from_mesh(me)
            bm.faces.ensure_lookup_table()
            del_f = [f for idx_f, f in enumerate(bm.faces) if idx_f < p0_i or idx_f >= p1_i]
            bmesh.ops.delete(bm, geom=del_f, context='FACES')
            loose = [v for v in bm.verts if not v.link_faces]
            if loose:
                bmesh.ops.delete(bm, geom=loose, context='VERTS')
            nm_c = base_os if ci == 0 else f'{base_os}_{ci}'
            me_c = bpy.data.meshes.new(nm_c)
            bm.to_mesh(me_c); bm.free(); me_c.update()
            for m_ in mats:
                me_c.materials.append(m_)
            o_c = bpy.data.objects.new(nm_c, me_c)
            o_c['os_name'] = nm_c; o_c['os_stufe'] = st; o_c['os_variante'] = var
            bpy.context.scene.collection.objects.link(o_c)
            out.append(o_c)
        bpy.data.objects.remove(obj, do_unlink=True)
        return out

    hero_parts = split_if_large(hero_q) + split_if_large(hero_p)

    # STEP 7: Export szene.json & szene.bin (preserving repeating img/tex/b_* textures + emitting dreh on all 10 rotor parts!)
    export_objs = kept_objs + hero_parts + [sign_q, sign_p] + rotors_q + rotors_p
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

    # STEP 8: Strict mathematical selftest verification
    verify_zolder_strict(ctx)
    print('[Zolder] DONE!', flush=True)


if __name__ == '__main__':
    main()
