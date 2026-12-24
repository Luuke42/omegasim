#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.31 — Film-Reference Authentic Steering Wheel Overhaul (Blender 5.3).

Audits & upgrades ALL 51 cars:
  - Tier A (4 high-detail native wheels): ferrarisf26, bmwm4gt3, ferrari512bb, ferrari296gt3
    Fix wobble pivot/tilt, hide stark-white frozen stitching (512bb Object118.001) &
    frozen driver gloves/suit (296gt3 Object_68, Object_70), sync hub trim rotation.
  - Tier B (47 rebuilt film-reference AAA wheels via Blender 5.3 bmesh):
    8 distinct archetype generators tailored per car with real marque emblems,
    48x16 smooth rims, contoured thumb grips, true analytic pierced/drilled spokes
    with beveled hole rims, 6-bolt machined hubs with real hex socket bolts,
    3D raised pushbuttons & guards, 12-pos rotary encoders, carbon/alu shift paddles,
    ribbed rubber column gaiters, and exact zero-wobble vfRx(tilt_deg) alignment.

All existing v2.0.30 shaped mirrors, INT_MirHousing_M, and stationary INT_LiveDash
screens are preserved untouched (formel26's wheel-mounted INT_LiveDash is re-tilted
to match its new 10.0 deg wheel plane).

Run via:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/blender_wheels_v2031.py
  Optional: -- --studio-dir <path>  (renders close-up studio proof sheet of representative wheels)
  Optional: -- --only lolat70,kaefer (rebuild subset while iterating)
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

try:
    import bpy
    import bmesh
    from mathutils import Vector, Matrix
    HAS_BPY = True
except ImportError:
    HAS_BPY = False

AUTOS_DIR = os.path.join(REPO, "img", "autos")
WHEEL_ATLAS = "img/autos/vr_wheels_atlas.webp"
CK_ATLAS = "img/autos/vr_cockpit_atlas.webp"

# 8x8 tile lookup in vr_wheels_atlas.webp (V=0 top, V=1 bottom)
T = {
    "ALCANTARA": (0, 0),
    "LEATHER_PERF": (1, 0),
    "LEATHER": (2, 0),
    "WOOD": (3, 0),
    "CARBON": (4, 0),
    "ALU": (5, 0),
    "ALU_DARK": (6, 0),
    "CHROME": (7, 0),
    "VINYL_VW": (0, 1),
    "BAND_YELLOW": (1, 1),
    "BAND_RED": (2, 1),
    "BAND_BLUE": (3, 1),
    "BAND_BMW_M": (4, 1),
    "BAND_MARTINI": (5, 1),
    "BAND_PTS": (6, 1),
    "BAND_AUDI": (7, 1),
    "BTN_RED": (0, 2),
    "BTN_YELLOW": (1, 2),
    "BTN_BLUE": (2, 2),
    "BTN_GREEN": (3, 2),
    "BTN_ORANGE": (4, 2),
    "BTN_WHITE": (5, 2),
    "ROTARY": (6, 2),
    "PADDLE": (7, 2),
    "PORSCHE": (0, 3),
    "FERRARI": (1, 3),
    "MERCEDES": (2, 3),
    "AUDI": (3, 3),
    "BMW": (4, 3),
    "FORD_OVAL": (5, 3),
    "MUSTANG": (6, 3),
    "CORVETTE": (7, 3),
    "MASERATI": (0, 4),
    "LOLA": (1, 4),
    "VW_WOLFSBURG": (2, 4),
    "VW_ROUNDEL": (3, 4),
    "LANCIA": (4, 4),
    "SUBARU": (5, 4),
    "MITSUBISHI": (6, 4),
    "TOYOTA": (7, 4),
    "PEUGEOT": (0, 5),
    "RENAULT": (1, 5),
    "ALPINE": (2, 5),
    "ABARTH": (3, 5),
    "MINI": (4, 5),
    "HONDA_R": (5, 5),
    "JAGUAR": (6, 5),
    "LOTUS": (7, 5),
    "ASTON": (0, 6),
    "KOENIGSEGG": (1, 6),
    "ALFA_SPIDER": (2, 6),
    "MOTORSPORT": (3, 6),
    "CARBON_RED": (4, 6),
    "YELLOW_GUARD": (5, 6),
    "BOLT_HEX": (6, 6),
    "GAITER": (7, 6),
    "SUEDE_GREY": (0, 7),
    "SUEDE_NAVY": (1, 7),
    "LEATHER_TAN": (2, 7),
    "BRASS": (3, 7),
    "ANOD_RED": (4, 7),
    "ANOD_BLUE": (5, 7),
    "SUEDE_RED_ST": (6, 7),
    "GUNMETAL": (7, 7),
}


def tile_uv(tile_key, u_loc, v_loc, pad=0.06):
    c, r = T[tile_key]
    u0 = c / 8.0 + (pad / 8.0)
    u1 = (c + 1) / 8.0 - (pad / 8.0)
    v0 = r / 8.0 + (pad / 8.0)
    v1 = (r + 1) / 8.0 - (pad / 8.0)
    return (u0 + (u1 - u0) * u_loc, v0 + (v1 - v0) * v_loc)


# --------------------------------------------------------------------------------------
# Native wheel hide lists (added to auto.json cockpitAusblenden when replaced in CK)
# --------------------------------------------------------------------------------------
HIDE_REPLACED_AUTO_WHEELS = {
    "p992gt3r": ["INT_Steer", "INT_Steer_Carbon"],
    "mustanggt3": ["MUS_Cockpit_SteeringWheel"],
    "corvettec6r": ["LOD_A_STEERING_WHEEL_mm_cab"],
    "audirs5": ["INT_Steer_Carbon"],
    "kaefer": ["Lenkrad"],
    "fusca": ["Lenkrad"],
    "cavallo360": ["STEERINGWH_s_2"],
    "lynx220": ["STEERINGWHE_s_1"],
    "nsx": ["STEERINGWHS_s_2"],
    "porsche917k": ["por_17_962c_87_cockpit_steering_wheel_plastic_"],
}

# --------------------------------------------------------------------------------------
# Per-car authentic steering wheel specifications (ALL 47 rebuilt cars!)
# Keys:
#   arch: F1_BUTTERFLY | GT3_BUTTERFLY | GT_FLAT_BOTTOM | WRC_DEEP_DISH |
#         GROUPB_SPORT | R5_TURBO | SUPERCAR_90S | HISTORIC_DRILLED |
#         VINTAGE_WOOD | VW_BEETLE_2SP | VW_1303_3SP | VW_T3_PAD
#   pivot: [x,y,z] (None = keep cockpit.json existing pivot)
#   tilt: tilt_deg (matching exact vfRx(tilt) plane!)
#   fak: steering ratio factor
#   w/h or d: outer dimensions in meters
#   dish: cone depth (+Z toward dash)
#   rim_tile, spoke_tile, band_tile, emblem, paddles, buttons, guard_tile, shaft_len
# --------------------------------------------------------------------------------------
SPECS = {
    # --- Modern F1 & GT3 Butterfly ---
    "formel26": dict(
        arch="F1_BUTTERFLY", pivot=[0.0, 0.600, -0.496], tilt=10.0, fak=1.8,
        w=0.285, h=0.160, rim_tile="ALCANTARA", body_tile="CARBON",
        emblem="MOTORSPORT", paddles=True, shaft_len=0.14,
    ),
    "p992gt3r": dict(
        arch="GT3_BUTTERFLY", pivot=[0.2989, 0.7138, 0.212], tilt=15.7, fak=2.6,
        w=0.290, h=0.180, rim_tile="ALCANTARA", body_tile="CARBON",
        emblem="PORSCHE", guard_tile="YELLOW_GUARD", paddles=True, shaft_len=0.13,
    ),
    "amggt": dict(
        arch="GT3_BUTTERFLY", pivot=[0.329, 0.610, 0.330], tilt=16.0, fak=2.6,
        w=0.298, h=0.184, rim_tile="ALCANTARA", body_tile="CARBON",
        emblem="MERCEDES", guard_tile="GUNMETAL", paddles=True, shaft_len=0.13,
    ),
    "mustanggt3": dict(
        arch="GT3_BUTTERFLY", pivot=[0.3205, 0.7851, 0.0521], tilt=10.9, fak=2.6,
        w=0.294, h=0.182, rim_tile="ALCANTARA", body_tile="CARBON",
        emblem="MUSTANG", guard_tile="ANOD_BLUE", paddles=True, shaft_len=0.12,
    ),
    "audirs5": dict(
        arch="GT3_BUTTERFLY", pivot=[0.2527, 0.7205, -0.0667], tilt=9.4, fak=2.5,
        w=0.290, h=0.174, rim_tile="SUEDE_RED_ST", body_tile="CARBON_RED",
        emblem="AUDI", guard_tile="ANOD_RED", paddles=True, shaft_len=0.16,
    ),
    # --- Modern GT / GT1 / Supercar Flat-Bottom ---
    "corvettec6r": dict(
        arch="GT_FLAT_BOTTOM", pivot=[0.403, 0.646, -0.1481], tilt=8.0, fak=2.5,
        w=0.314, h=0.294, dish=0.024, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_YELLOW", emblem="CORVETTE", paddles=True, buttons=4, shaft_len=0.12,
    ),
    "gt3": dict(
        arch="GT_FLAT_BOTTOM", pivot=[0.302, 0.740, 0.540], tilt=16.0, fak=2.6,
        w=0.314, h=0.294, dish=0.024, rim_tile="ALCANTARA", spoke_tile="CARBON",
        band_tile="BAND_YELLOW", emblem="PORSCHE", paddles=True, buttons=6, shaft_len=0.13,
    ),
    "mc12gt1": dict(
        arch="GT_FLAT_BOTTOM", pivot=[0.346, 0.665, 0.610], tilt=16.0, fak=2.6,
        w=0.316, h=0.292, dish=0.026, rim_tile="SUEDE_NAVY", spoke_tile="CARBON",
        band_tile="BAND_BLUE", emblem="MASERATI", paddles=True, buttons=6, shaft_len=0.12,
    ),
    "archerr9": dict(
        arch="GT_FLAT_BOTTOM", pivot=[-0.344, 0.675, 0.060], tilt=14.8, fak=2.6,
        w=0.300, h=0.278, dish=0.024, rim_tile="ALCANTARA", spoke_tile="CARBON",
        band_tile="BAND_YELLOW", emblem="ASTON", paddles=True, buttons=6, shaft_len=0.09,
        eye_dz=-0.12,
    ),
    "kongei": dict(
        arch="GT_FLAT_BOTTOM", pivot=[0.360, 0.545, 0.515], tilt=15.0, fak=2.6,
        w=0.316, h=0.296, dish=0.020, rim_tile="LEATHER_PERF", spoke_tile="CARBON",
        band_tile="BAND_RED", emblem="KOENIGSEGG", paddles=True, buttons=4, shaft_len=0.07,
    ),
    "v5r": dict(
        arch="GT_FLAT_BOTTOM", pivot=[0.430, 0.610, -0.175], tilt=15.0, fak=2.6,
        w=0.296, h=0.276, dish=0.022, rim_tile="SUEDE_RED_ST", spoke_tile="CARBON",
        band_tile="BAND_RED", emblem="MOTORSPORT", paddles=True, buttons=6, shaft_len=0.14,
    ),
    "vortexgt": dict(
        arch="GT_FLAT_BOTTOM", pivot=[0.350, 0.670, 0.145], tilt=12.0, fak=2.6,
        w=0.296, h=0.274, dish=0.022, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_YELLOW", emblem="MOTORSPORT", paddles=True, buttons=4, shaft_len=0.07,
        eye_dz=-0.14,
    ),
    # --- Modern WRC Deep-Dish 3-Spoke ---
    "rally_impreza": dict(
        arch="WRC_DEEP_DISH", pivot=None, tilt=20.0, fak=2.6,
        d=0.326, dish=0.068, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_YELLOW", emblem="SUBARU", seq_paddle=True, shaft_len=0.10,
    ),
    "rally_evo6": dict(
        arch="WRC_DEEP_DISH", pivot=None, tilt=20.0, fak=2.6,
        d=0.326, dish=0.068, rim_tile="SUEDE_RED_ST", spoke_tile="ALU_DARK",
        band_tile="BAND_RED", emblem="MITSUBISHI", seq_paddle=True, shaft_len=0.10,
    ),
    "rally_celica": dict(
        arch="WRC_DEEP_DISH", pivot=None, tilt=20.0, fak=2.6,
        d=0.326, dish=0.064, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_RED", emblem="TOYOTA", seq_paddle=False, shaft_len=0.10,
    ),
    "rally_cosworth": dict(
        arch="WRC_DEEP_DISH", pivot=None, tilt=20.0, fak=2.6,
        d=0.328, dish=0.064, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_BLUE", emblem="FORD_OVAL", seq_paddle=False, shaft_len=0.10,
    ),
    "rally_delta": dict(
        arch="WRC_DEEP_DISH", pivot=None, tilt=20.0, fak=2.6,
        d=0.328, dish=0.062, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_MARTINI", emblem="LANCIA", seq_paddle=False, shaft_len=0.10,
    ),
    "fmccentre04": dict(
        arch="WRC_DEEP_DISH", pivot=None, tilt=20.0, fak=2.6,
        d=0.324, dish=0.068, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_BLUE", emblem="FORD_OVAL", seq_paddle=True, shaft_len=0.10,
    ),
    "saxxon": dict(
        arch="WRC_DEEP_DISH", pivot=None, tilt=20.0, fak=2.6,
        d=0.324, dish=0.068, rim_tile="SUEDE_GREY", spoke_tile="GUNMETAL",
        band_tile="BAND_YELLOW", emblem="MOTORSPORT", seq_paddle=True, shaft_len=0.10,
    ),
    # --- Group B & 80s Rally / Touring ---
    "rally_quattro": dict(
        arch="GROUPB_SPORT", pivot=None, tilt=20.0, fak=2.6,
        d=0.330, dish=0.048, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_AUDI", emblem="AUDI", shaft_len=0.10,
    ),
    "rally_s4": dict(
        arch="GROUPB_SPORT", pivot=None, tilt=20.0, fak=2.6,
        d=0.330, dish=0.052, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_MARTINI", emblem="LANCIA", shaft_len=0.10,
    ),
    "rally_205t16": dict(
        arch="GROUPB_SPORT", pivot=None, tilt=20.0, fak=2.6,
        d=0.328, dish=0.050, rim_tile="ALCANTARA", spoke_tile="GUNMETAL",
        band_tile="BAND_PTS", emblem="PEUGEOT", shaft_len=0.10,
    ),
    "rally_rs200": dict(
        arch="GROUPB_SPORT", pivot=None, tilt=20.0, fak=2.6,
        d=0.328, dish=0.046, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_RED", emblem="FORD_OVAL", shaft_len=0.10,
    ),
    "rally_r5turbo": dict(
        arch="R5_TURBO", pivot=None, tilt=20.0, fak=2.6,
        d=0.332, dish=0.036, rim_tile="SUEDE_RED_ST", spoke_tile="SUEDE_GREY",
        band_tile="BAND_YELLOW", emblem="RENAULT", shaft_len=0.10,
    ),
    "rally_e30": dict(
        arch="GROUPB_SPORT", pivot=None, tilt=20.0, fak=2.6,
        d=0.330, dish=0.044, rim_tile="LEATHER_PERF", spoke_tile="ALU_DARK",
        band_tile="BAND_BMW_M", emblem="BMW", shaft_len=0.10,
    ),
    "rally_porsche911": dict(
        arch="GROUPB_SPORT", pivot=None, tilt=20.0, fak=2.6,
        d=0.332, dish=0.044, rim_tile="LEATHER_PERF", spoke_tile="ALU_DARK",
        band_tile="BAND_YELLOW", emblem="PORSCHE", shaft_len=0.10,
    ),
    "capri_gr5": dict(
        arch="GROUPB_SPORT", pivot=[0.340, 0.680, 0.280], tilt=18.0, fak=2.6,
        d=0.326, dish=0.056, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_YELLOW", emblem="FORD_OVAL", shaft_len=0.10,
    ),
    # --- 90s/2000s Supercar & Sports 3-Spoke ---
    "boxer96": dict(
        arch="SUPERCAR_90S", pivot=[0.340, 0.700, 0.365], tilt=14.0, fak=2.6,
        d=0.306, dish=0.042, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_YELLOW", emblem="PORSCHE", paddles=False, shaft_len=0.08,
        eye_dz=-0.16,
    ),
    "carson96": dict(
        arch="SUPERCAR_90S", pivot=[0.340, 0.675, 0.365], tilt=14.0, fak=2.6,
        d=0.306, dish=0.036, rim_tile="LEATHER_PERF", spoke_tile="ALU",
        band_tile="BAND_RED", emblem="PORSCHE", paddles=False, shaft_len=0.08,
        eye_dz=-0.16,
    ),
    "cavallo360": dict(
        arch="SUPERCAR_90S", pivot=[0.370, 0.650, 0.355], tilt=15.0, fak=2.6,
        d=0.302, dish=0.028, rim_tile="LEATHER_PERF", spoke_tile="ALU_DARK",
        band_tile="BAND_RED", emblem="FERRARI", paddles=True, shaft_len=0.07,
        eye_dz=-0.16,
    ),
    "lynx220": dict(
        arch="SUPERCAR_90S", pivot=[-0.377, 0.545, 0.468], tilt=12.0, fak=2.6,
        d=0.332, dish=0.028, rim_tile="LEATHER", spoke_tile="GUNMETAL",
        band_tile=None, emblem="JAGUAR", paddles=False, shaft_len=0.11,
    ),
    "nsx": dict(
        arch="SUPERCAR_90S", pivot=[0.352, 0.665, 0.365], tilt=14.2, fak=2.6,
        d=0.320, dish=0.034, rim_tile="SUEDE_RED_ST", spoke_tile="ALU_DARK",
        band_tile="BAND_RED", emblem="HONDA_R", paddles=False, shaft_len=0.10,
    ),
    "spirit300": dict(
        arch="SUPERCAR_90S", pivot=[-0.360, 0.695, 0.395], tilt=18.0, fak=2.6,
        d=0.318, dish=0.028, rim_tile="ALCANTARA", spoke_tile="ALU",
        band_tile="BAND_YELLOW", emblem="LOTUS", paddles=False, shaft_len=0.11,
    ),
    # --- Historic 60s/70s Drilled-Spoke 3-Spoke ---
    "lolat70": dict(
        arch="HISTORIC_DRILLED", pivot=[-0.280, 0.505, 0.235], tilt=16.0, fak=2.6,
        d=0.308, dish=0.034, rim_tile="ALCANTARA", spoke_tile="ALU",
        band_tile=None, emblem="LOLA", shaft_len=0.13,
    ),
    "porsche917k": dict(
        arch="HISTORIC_DRILLED", pivot=[-0.280, 0.600, 0.440], tilt=16.0, fak=2.6,
        d=0.318, dish=0.036, rim_tile="ALCANTARA", spoke_tile="ALU",
        band_tile="BAND_RED", emblem="PORSCHE", shaft_len=0.12,
    ),
    "fmcgt4": dict(
        arch="HISTORIC_DRILLED", pivot=[0.410, 0.665, 0.370], tilt=15.0, fak=2.6,
        d=0.308, dish=0.032, rim_tile="LEATHER", spoke_tile="ALU",
        band_tile=None, emblem="FORD_OVAL", shaft_len=0.08,
        eye_dz=-0.12,
    ),
    "morley900": dict(
        arch="HISTORIC_DRILLED", pivot=[0.286, 0.615, 0.690], tilt=16.0, fak=2.6,
        d=0.322, dish=0.036, rim_tile="LEATHER_TAN", spoke_tile="ALU",
        band_tile=None, emblem="MOTORSPORT", shaft_len=0.11,
    ),
    "rally_stratos": dict(
        arch="HISTORIC_DRILLED", pivot=None, tilt=20.0, fak=2.6,
        d=0.324, dish=0.038, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_RED", emblem="LANCIA", shaft_len=0.10,
    ),
    "rally_alpine": dict(
        arch="HISTORIC_DRILLED", pivot=None, tilt=20.0, fak=2.6,
        d=0.326, dish=0.038, rim_tile="LEATHER", spoke_tile="ALU",
        band_tile="BAND_BLUE", emblem="ALPINE", shaft_len=0.10,
    ),
    "rally_fiat131": dict(
        arch="HISTORIC_DRILLED", pivot=None, tilt=20.0, fak=2.6,
        d=0.326, dish=0.042, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_YELLOW", emblem="ABARTH", shaft_len=0.10,
    ),
    "rally_escort1800": dict(
        arch="HISTORIC_DRILLED", pivot=None, tilt=20.0, fak=2.6,
        d=0.328, dish=0.044, rim_tile="ALCANTARA", spoke_tile="ALU_DARK",
        band_tile="BAND_BLUE", emblem="FORD_OVAL", shaft_len=0.10,
    ),
    # --- Vintage Wood Rim with Brass/Silver Rivets ---
    "spider": dict(
        arch="VINTAGE_WOOD", pivot=[0.340, 0.675, 0.295], tilt=20.0, fak=2.6,
        d=0.328, dish=0.030, rim_tile="WOOD", spoke_tile="CHROME",
        emblem="ALFA_SPIDER", rivet_tile="BRASS", shaft_len=0.10,
    ),
    "rally_mini": dict(
        arch="VINTAGE_WOOD", pivot=None, tilt=20.0, fak=2.6,
        d=0.328, dish=0.028, rim_tile="WOOD", spoke_tile="ALU",
        emblem="MINI", rivet_tile="CHROME", shaft_len=0.10,
    ),
    "rally_fulvia": dict(
        arch="VINTAGE_WOOD", pivot=None, tilt=20.0, fak=2.6,
        d=0.328, dish=0.030, rim_tile="WOOD", spoke_tile="CHROME",
        emblem="LANCIA", rivet_tile="BRASS", shaft_len=0.10,
    ),
    # --- Classic VW Wheels ---
    "fusca": dict(
        arch="VW_BEETLE_2SP", pivot=[0.375, 0.892, 0.415], tilt=26.0, fak=2.8,
        d=0.340, dish=0.030, rim_tile="VINYL_VW", spoke_tile="VINYL_VW",
        emblem="VW_WOLFSBURG", shaft_len=0.08,
    ),
    "kaefer": dict(
        arch="VW_1303_3SP", pivot=[0.375, 0.870, 0.415], tilt=25.0, fak=2.8,
        d=0.336, dish=0.032, rim_tile="LEATHER_PERF", spoke_tile="ALU",
        emblem="VW_WOLFSBURG", shaft_len=0.08,
    ),
    "caravelle": dict(
        arch="VW_T3_PAD", pivot=[0.440, 1.020, 0.805], tilt=26.0, fak=2.8,
        d=0.368, dish=0.040, rim_tile="VINYL_VW", spoke_tile="VINYL_VW",
        emblem="VW_ROUNDEL", shaft_len=0.08,
    ),
}

# --------------------------------------------------------------------------------------
# Blender bmesh geometry builder (two clean buckets: matte & gloss/trim)
# --------------------------------------------------------------------------------------
class WheelBuilder:
    def __init__(self):
        self.matte_bm = bmesh.new()
        self.gloss_bm = bmesh.new()
        self.matte_uv = self.matte_bm.loops.layers.uv.new("UVMap")
        self.gloss_uv = self.gloss_bm.loops.layers.uv.new("UVMap")

    def _bm(self, gloss=False):
        return (self.gloss_bm, self.gloss_uv) if gloss else (self.matte_bm, self.matte_uv)

    def add_loop_tube(self, spine_pts, radii_xy, tile_key, segs_tube=16, gloss=False,
                      closed=True, band_arc=None, band_tile=None, v_repeat=4.0,
                      finger_grooves=0, z_offsets=None, rim_uv_clean=True):
        """Sweep an elliptical/contoured tube along spine_pts [(x,y,z), ...]."""
        bm, uv_lay = self._bm(gloss)
        m_bm, m_uv = self._bm(False)  # band stays matte Alcantara
        n = len(spine_pts)
        pts = [Vector(p) for p in spine_pts]
        rings = []
        for i in range(n):
            p = pts[i]
            p_prev = pts[(i - 1) % n] if (closed or i > 0) else p
            p_next = pts[(i + 1) % n] if (closed or i < n - 1) else p
            tang = (p_next - p_prev)
            if tang.length < 1e-8:
                tang = Vector((1, 0, 0))
            tang.normalize()
            fwd = Vector((0, 0, 1))
            inward = tang.cross(fwd)
            if inward.length < 1e-6:
                inward = Vector((0, 1, 0))
            inward.normalize()
            if inward.x * (-p.x) + inward.y * (-p.y) < 0:
                inward = -inward
            binorm = tang.cross(inward).normalized()
            rx, rz = radii_xy[i]
            ring_v = []
            for j in range(segs_tube):
                a = 2.0 * math.pi * j / segs_tube
                ca, sa = math.cos(a), math.sin(a)
                r_mod = 1.0
                if finger_grooves and ca > 0.2:
                    r_mod += 0.045 * math.sin(2.0 * math.pi * i / n * finger_grooves) * (ca ** 2)
                off = inward * (ca * rx * r_mod) + binorm * (sa * rz * r_mod)
                if z_offsets is not None:
                    off.z += z_offsets[i]
                ring_v.append((p + off, j / segs_tube))
            rings.append(ring_v)

        segs_len = n if closed else (n - 1)
        for i in range(segs_len):
            i2 = (i + 1) % n
            ang_deg = math.degrees(math.atan2(pts[i].y, pts[i].x))
            in_band = False
            if band_arc is not None and band_tile is not None:
                a0, a1 = band_arc
                in_band = (a0 <= ang_deg <= a1)
            use_bm, use_uv = (m_bm, m_uv) if in_band else (bm, uv_lay)
            use_tile = band_tile if in_band else tile_key
            # Continuous wrap UV along tube circumference avoids cross-ring dashed stripes!
            t0 = (i / float(segs_len)) * v_repeat
            t1 = ((i + 1) / float(segs_len)) * v_repeat
            u_a = t0 - math.floor(t0)
            u_b = t1 - math.floor(t0)
            if u_b > 1.0:
                u_b = 1.0
            if in_band:
                a0, a1 = band_arc
                u_a = max(0.0, min(1.0, (ang_deg - a0) / max(1e-4, a1 - a0)))
                ang2 = math.degrees(math.atan2(pts[i2].y, pts[i2].x))
                u_b = max(0.0, min(1.0, (ang2 - a0) / max(1e-4, a1 - a0)))
                if u_b < u_a:
                    u_b = 1.0
                v_lo, v_hi = 0.08, 0.92
            elif rim_uv_clean and use_tile in ("ALCANTARA", "SUEDE_GREY", "SUEDE_NAVY", "SUEDE_RED_ST"):
                # Keep inside suede nap avoiding cross-face center stitch strip (u=0.5)!
                u_a = 0.06 + u_a * 0.34
                u_b = 0.06 + u_b * 0.34
                v_lo, v_hi = 0.06, 0.94
            elif rim_uv_clean and use_tile == "LEATHER_PERF":
                # Avoid red horizontal baseball seam line at v=0.5 (sample pure perforated leather!)
                v_lo, v_hi = 0.06, 0.42
            else:
                v_lo, v_hi = 0.06, 0.94

            for j in range(segs_tube):
                j2 = (j + 1) % segs_tube
                p00, v0_f = rings[i][j]
                p01, v1_f = rings[i][j2]
                p11, _ = rings[i2][j2]
                p10, _ = rings[i2][j]
                v0 = v_lo + (v_hi - v_lo) * v0_f
                v1 = v_lo + (v_hi - v_lo) * (v1_f if v1_f > v0_f else 1.0)
                vv = [use_bm.verts.new(p00), use_bm.verts.new(p01), use_bm.verts.new(p11), use_bm.verts.new(p10)]
                try:
                    f = use_bm.faces.new(vv)
                    f.smooth = True
                    uv0 = tile_uv(use_tile, u_a, v0, pad=0.04)
                    uv1 = tile_uv(use_tile, u_a, v1, pad=0.04)
                    uv2 = tile_uv(use_tile, u_b, v1, pad=0.04)
                    uv3 = tile_uv(use_tile, u_b, v0, pad=0.04)
                    for lp, uv in zip(f.loops, (uv0, uv1, uv2, uv3)):
                        lp[use_uv].uv = uv
                except ValueError:
                    pass
        if not closed:
            for end_idx, flip in ((0, True), (n - 1, False)):
                ctr = sum((rv[0] for rv in rings[end_idx]), Vector((0, 0, 0))) / segs_tube
                vc = bm.verts.new(ctr)
                rv_b = [bm.verts.new(rv[0]) for rv in rings[end_idx]]
                for j in range(segs_tube):
                    j2 = (j + 1) % segs_tube
                    tri = (vc, rv_b[j2], rv_b[j]) if flip else (vc, rv_b[j], rv_b[j2])
                    try:
                        f = bm.faces.new(tri)
                        f.smooth = False
                        for lp in f.loops:
                            lp[uv_lay].uv = tile_uv(tile_key, 0.5, 0.5)
                    except ValueError:
                        pass

    def add_beveled_plate(self, poly_xy, z_front, z_back, tile_key, gloss=True, bevel=0.0018, uv_scale=3.0):
        """Extrude a 2D polygon into a solid plate with chamfered front & back lips."""
        bm, uv_lay = self._bm(gloss)
        pts = [Vector((x, y)) for x, y in poly_xy]
        # signed area for outward winding
        area = sum(pts[i].x * pts[(i + 1) % len(pts)].y - pts[(i + 1) % len(pts)].x * pts[i].y for i in range(len(pts)))
        if area < 0:
            pts.reverse()
        ctr = sum(pts, Vector((0, 0))) / len(pts)

        def inset_pt(p, d):
            v = p - ctr
            if v.length < 1e-5:
                return p
            return p - v.normalized() * min(d, v.length * 0.45)

        b = min(bevel, abs(z_back - z_front) * 0.35)
        r_fb = [bm.verts.new((inset_pt(p, b).x, inset_pt(p, b).y, z_front)) for p in pts]
        r_fo = [bm.verts.new((p.x, p.y, z_front + b)) for p in pts]
        r_bo = [bm.verts.new((p.x, p.y, z_back - b)) for p in pts]
        r_bb = [bm.verts.new((inset_pt(p, b).x, inset_pt(p, b).y, z_back)) for p in pts]

        def uv_xy(x, y):
            return tile_uv(tile_key, 0.5 + (x * uv_scale) % 0.4 - 0.2, 0.5 + (y * uv_scale) % 0.4 - 0.2)

        def uv_plan(v):
            return tile_uv(tile_key, max(0.0, min(1.0, 0.5 + v.x * uv_scale)), max(0.0, min(1.0, 0.5 - v.y * uv_scale)))

        n = len(pts)
        # Front cap (normal -Z toward driver)
        try:
            ff = bm.faces.new(list(reversed(r_fb)))
            ff.smooth = False
            for lp in ff.loops:
                lp[uv_lay].uv = uv_plan(lp.vert.co)
        except ValueError:
            pass
        # Back cap (normal +Z)
        try:
            fb = bm.faces.new(r_bb)
            fb.smooth = False
            for lp in fb.loops:
                lp[uv_lay].uv = uv_plan(lp.vert.co)
        except ValueError:
            pass
        # Chamfer & side strips
        for A, B, sm in ((r_fo, r_fb, True), (r_bo, r_fo, False), (r_bb, r_bo, True)):
            for i in range(n):
                i2 = (i + 1) % n
                try:
                    f = bm.faces.new([A[i], A[i2], B[i2], B[i]])
                    f.smooth = sm
                    for lp in f.loops:
                        lp[uv_lay].uv = uv_plan(lp.vert.co)
                except ValueError:
                    pass

    def add_pierced_spoke(self, angle_deg, r_inner, r_outer, w_inner, w_outer,
                          z_front_in, z_front_out, thick, holes, tile_key, gloss=True, hole_segs=20):
        """Build a solid tapered spoke radiating along angle_deg with TRUE 3D beveled circular holes."""
        bm, uv_lay = self._bm(gloss)
        a = math.radians(angle_deg)
        d_rad = Vector((math.cos(a), math.sin(a), 0.0))
        d_tan = Vector((-math.sin(a), math.cos(a), 0.0))
        z_t = abs(thick)

        def to_world(r, u, dz_off):
            frac = max(0.0, min(1.0, (r - r_inner) / max(1e-5, r_outer - r_inner)))
            zf = z_front_in + (z_front_out - z_front_in) * frac
            return d_rad * r + d_tan * u + Vector((0.0, 0.0, zf + dz_off))

        def hw_at(r):
            frac = max(0.0, min(1.0, (r - r_inner) / max(1e-5, r_outer - r_inner)))
            return (w_inner + (w_outer - w_inner) * frac) * 0.5

        def uv_sp(r, u):
            return tile_uv(tile_key, max(0.0, min(1.0, 0.5 + u * 5.0)), max(0.0, min(1.0, (r - r_inner) / max(1e-4, r_outer - r_inner))))

        # Split spoke into longitudinal cells, each cell surrounding one hole or solid
        if not holes:
            rs = np.linspace(r_inner, r_outer, 6)
            for i in range(len(rs) - 1):
                r0, r1 = float(rs[i]), float(rs[i + 1])
                h0, h1 = hw_at(r0), hw_at(r1)
                self._add_solid_spoke_seg(bm, uv_lay, to_world, uv_sp, r0, r1, h0, h1, z_t)
            return

        holes_s = sorted(holes, key=lambda x: x[0])
        bounds = [r_inner]
        for k in range(len(holes_s) - 1):
            bounds.append(0.5 * (holes_s[k][0] + holes_s[k + 1][0]))
        bounds.append(r_outer)

        for idx, (rc, hr) in enumerate(holes_s):
            r0, r1 = bounds[idx], bounds[idx + 1]
            # Build cell outer perimeter matched to hole_segs around rc
            h0, h1 = hw_at(r0), hw_at(r1)
            # Four corners -> map angles around hole center onto cell rectangle
            outer_f, outer_b, inner_f, inner_b = [], [], [], []
            for k in range(hole_segs):
                ang = 2.0 * math.pi * k / hole_segs
                ca, sa = math.cos(ang), math.sin(ang)
                # Hole circle point in (r, u)
                pr = rc + ca * hr
                pu = sa * hr
                inner_f.append((pr, pu))
                inner_b.append((pr, pu))
                # Ray-cast from (rc, 0) along (ca, sa) to cell box [r0, r1] x [-hw(r), +hw(r)]
                t_best = 1e6
                if ca > 1e-6:
                    t_best = min(t_best, (r1 - rc) / ca)
                elif ca < -1e-6:
                    t_best = min(t_best, (r0 - rc) / ca)
                # intersection with side walls u = +- (h0 + (h1-h0)*(r-r0)/(r1-r0))
                slope = (h1 - h0) / max(1e-5, r1 - r0)
                if abs(sa) > 1e-6:
                    base_h = h0 + slope * (rc - r0)
                    for sgn in (1.0, -1.0):
                        denom = sa - sgn * slope * ca
                        if abs(denom) > 1e-6:
                            tt = (sgn * base_h) / denom
                            if tt > 0:
                                rr = rc + tt * ca
                                if r0 - 1e-4 <= rr <= r1 + 1e-4:
                                    t_best = min(t_best, tt)
                or_ = max(r0, min(r1, rc + t_best * ca))
                ou = max(-hw_at(or_), min(hw_at(or_), t_best * sa))
                outer_f.append((or_, ou))
                outer_b.append((or_, ou))

            v_of = [bm.verts.new(to_world(r, u, 0.0)) for r, u in outer_f]
            v_ob = [bm.verts.new(to_world(r, u, z_t)) for r, u in outer_b]
            v_if = [bm.verts.new(to_world(r, u, 0.0)) for r, u in inner_f]
            v_ib = [bm.verts.new(to_world(r, u, z_t)) for r, u in inner_b]
            v_if_c = [bm.verts.new(to_world(rc + (r - rc) * 1.12, u * 1.12, -0.0005)) for r, u in inner_f]

            for k in range(hole_segs):
                k2 = (k + 1) % hole_segs
                # Front web quad (outer -> beveled lip -> inner hole wall)
                quads = [
                    ([v_of[k], v_of[k2], v_if_c[k2], v_if_c[k]], False),
                    ([v_if_c[k], v_if_c[k2], v_if[k2], v_if[k]], True),
                    ([v_ob[k2], v_ob[k], v_ib[k], v_ib[k2]], False),
                    # Inner hole cylinder wall
                    ([v_if[k], v_if[k2], v_ib[k2], v_ib[k]], True),
                    # Outer spoke edge wall
                    ([v_of[k2], v_of[k], v_ob[k], v_ob[k2]], False),
                ]
                for verts, sm in quads:
                    try:
                        f = bm.faces.new(verts)
                        f.smooth = sm
                        for lp in f.loops:
                            # compute rough (r, u) back for clean brushed UV
                            vloc = lp.vert.co
                            rr = vloc.x * d_rad.x + vloc.y * d_rad.y
                            uu = vloc.x * d_tan.x + vloc.y * d_tan.y
                            lp[uv_lay].uv = uv_sp(rr, uu)
                    except ValueError:
                        pass

    def _add_solid_spoke_seg(self, bm, uv_lay, to_world, uv_sp, r0, r1, h0, h1, z_t):
        p00f = bm.verts.new(to_world(r0, -h0, 0.0))
        p01f = bm.verts.new(to_world(r0, +h0, 0.0))
        p11f = bm.verts.new(to_world(r1, +h1, 0.0))
        p10f = bm.verts.new(to_world(r1, -h1, 0.0))
        p00b = bm.verts.new(to_world(r0, -h0, z_t))
        p01b = bm.verts.new(to_world(r0, +h0, z_t))
        p11b = bm.verts.new(to_world(r1, +h1, z_t))
        p10b = bm.verts.new(to_world(r1, -h1, z_t))
        faces = [
            ([p00f, p01f, p11f, p10f], [(r0, -h0), (r0, h0), (r1, h1), (r1, -h1)]),
            ([p10b, p11b, p01b, p00b], [(r1, -h1), (r1, h1), (r0, h0), (r0, -h0)]),
            ([p01f, p01b, p11b, p11f], [(r0, h0), (r0, h0), (r1, h1), (r1, h1)]),
            ([p10f, p10b, p00b, p00f], [(r1, -h1), (r1, -h1), (r0, -h0), (r0, -h0)]),
        ]
        for vs, ruvs in faces:
            try:
                f = bm.faces.new(vs)
                f.smooth = False
                for lp, (rr, uu) in zip(f.loops, ruvs):
                    lp[uv_lay].uv = uv_sp(rr, uu)
            except ValueError:
                pass

    def add_cylinder(self, cx, cy, z_front, z_back, r_front, r_back, tile_key,
                     segs=24, gloss=True, cap_front=True, cap_back=True,
                     cap_front_tile=None, cap_front_planar=False):
        bm, uv_lay = self._bm(gloss)
        rf = [bm.verts.new((cx + math.cos(2 * math.pi * i / segs) * r_front,
                            cy + math.sin(2 * math.pi * i / segs) * r_front, z_front)) for i in range(segs)]
        rb = [bm.verts.new((cx + math.cos(2 * math.pi * i / segs) * r_back,
                            cy + math.sin(2 * math.pi * i / segs) * r_back, z_back)) for i in range(segs)]
        for i in range(segs):
            i2 = (i + 1) % segs
            try:
                f = bm.faces.new([rf[i], rf[i2], rb[i2], rb[i]])
                f.smooth = True
                u0, u1 = i / segs, (i + 1) / segs
                for lp, uv in zip(f.loops, (tile_uv(tile_key, u0, 0.15), tile_uv(tile_key, u1, 0.15),
                                            tile_uv(tile_key, u1, 0.85), tile_uv(tile_key, u0, 0.85))):
                    lp[uv_lay].uv = uv
            except ValueError:
                pass
        if cap_front:
            ft = cap_front_tile or tile_key
            vc = bm.verts.new((cx, cy, z_front))
            for i in range(segs):
                i2 = (i + 1) % segs
                try:
                    f = bm.faces.new([vc, rf[i2], rf[i]])
                    f.smooth = False
                    for lp in f.loops:
                        if cap_front_planar:
                            # Upright driver-facing UV: +X (screen-left) -> u=0, -X -> u=1, +Y -> v=0, -Y -> v=1!
                            lx = (lp.vert.co.x - cx) / max(1e-5, r_front)
                            ly = (lp.vert.co.y - cy) / max(1e-5, r_front)
                            lp[uv_lay].uv = tile_uv(ft, 0.5 - lx * 0.48, 0.5 - ly * 0.48, pad=0.02)
                        else:
                            lp[uv_lay].uv = tile_uv(ft, 0.5, 0.5)
                except ValueError:
                    pass
        if cap_back:
            vc = bm.verts.new((cx, cy, z_back))
            for i in range(segs):
                i2 = (i + 1) % segs
                try:
                    f = bm.faces.new([vc, rb[i], rb[i2]])
                    f.smooth = False
                    for lp in f.loops:
                        lp[uv_lay].uv = tile_uv(tile_key, 0.5, 0.5)
                except ValueError:
                    pass

    def add_emblem_medallion(self, cx, cy, z_front, radius, emblem_tile, ring_tile="CHROME", segs=28):
        """Domed metallic bezel ring + crisp upright marque medallion facing driver (-Z)."""
        # Outer metallic collar
        self.add_cylinder(cx, cy, z_front - 0.002, z_front + 0.004, radius * 1.07, radius * 1.12, ring_tile, segs=segs, gloss=True, cap_front=False, cap_back=False)
        # Beveled glossy domed face
        bm, uv_lay = self._bm(True)
        ctr = bm.verts.new((cx, cy, z_front - 0.0042))
        ring_mid = [bm.verts.new((cx + math.cos(2 * math.pi * i / segs) * radius * 0.65,
                                  cy + math.sin(2 * math.pi * i / segs) * radius * 0.65, z_front - 0.0033)) for i in range(segs)]
        ring_out = [bm.verts.new((cx + math.cos(2 * math.pi * i / segs) * radius,
                                  cy + math.sin(2 * math.pi * i / segs) * radius, z_front - 0.0018)) for i in range(segs)]

        def uv_e(v):
            lx = (v.co.x - cx) / max(1e-5, radius)
            ly = (v.co.y - cy) / max(1e-5, radius)
            return tile_uv(emblem_tile, 0.5 - lx * 0.47, 0.5 - ly * 0.47, pad=0.02)

        for i in range(segs):
            i2 = (i + 1) % segs
            for vs in ((ctr, ring_mid[i2], ring_mid[i]), (ring_mid[i], ring_mid[i2], ring_out[i2], ring_out[i])):
                try:
                    f = bm.faces.new(vs)
                    f.smooth = True
                    for lp in f.loops:
                        lp[uv_lay].uv = uv_e(lp.vert)
                except ValueError:
                    pass

    def add_6bolts(self, cx, cy, z_front, bolt_r=0.035, size=0.0036):
        for i in range(6):
            a = math.radians(30 + i * 60)
            bx = cx + math.cos(a) * bolt_r
            by = cy + math.sin(a) * bolt_r
            self.add_cylinder(bx, by, z_front - 0.0022, z_front + 0.001, size, size * 1.05,
                              "ALU", segs=12, gloss=True, cap_front=True, cap_back=False,
                              cap_front_tile="BOLT_HEX", cap_front_planar=True)

    def add_button(self, cx, cy, z_front, btn_tile, guard_tile="ALU_DARK", r=0.0085):
        # Anodized guard ring + raised concave button cap facing -Z
        self.add_cylinder(cx, cy, z_front - 0.0055, z_front + 0.002, r * 1.25, r * 1.32, guard_tile, segs=16, gloss=True, cap_front=False, cap_back=False)
        self.add_cylinder(cx, cy, z_front - 0.0072, z_front - 0.001, r, r, btn_tile, segs=16, gloss=True, cap_front=True, cap_back=False, cap_front_tile=btn_tile, cap_front_planar=True)

    def add_rotary(self, cx, cy, z_front, r=0.0145):
        self.add_cylinder(cx, cy, z_front - 0.004, z_front + 0.002, r * 1.15, r * 1.20, "ALU_DARK", segs=20, gloss=True, cap_front=True, cap_back=False, cap_front_tile="ROTARY", cap_front_planar=True)
        # Raised knurled knob in center
        self.add_cylinder(cx, cy, z_front - 0.013, z_front - 0.0035, r * 0.44, r * 0.50, "GUNMETAL", segs=16, gloss=True, cap_front=True, cap_back=False)
        # Pointer ridge
        self.add_beveled_plate([(cx - 0.0022, cy - r * 0.15), (cx + 0.0022, cy - r * 0.15), (cx + 0.0015, cy + r * 0.46), (cx - 0.0015, cy + r * 0.46)],
                               z_front - 0.015, z_front - 0.011, "BAND_YELLOW", gloss=True, bevel=0.0005)

    def add_paddles(self, spread_x, y_mid, z_back, h=0.095, w=0.036, tile="PADDLE"):
        for sgn in (-1.0, 1.0):
            # Paddle arm + curved ergonomic blade
            x0 = sgn * (spread_x * 0.52)
            x1 = sgn * spread_x
            arm_poly = [(x0, y_mid - 0.008), (x1 * 0.85, y_mid - 0.010), (x1 * 0.85, y_mid + 0.010), (x0, y_mid + 0.008)]
            self.add_beveled_plate(arm_poly, z_back + 0.006, z_back + 0.014, "ALU_DARK", gloss=True, bevel=0.001)
            # Swept blade
            if sgn > 0:
                blade = [
                    (x1 - w * 0.3, y_mid - h * 0.48),
                    (x1 + w * 0.38, y_mid - h * 0.34),
                    (x1 + w * 0.48, y_mid + h * 0.10),
                    (x1 + w * 0.30, y_mid + h * 0.52),
                    (x1 - w * 0.28, y_mid + h * 0.38),
                ]
            else:
                blade = [
                    (x1 + w * 0.3, y_mid - h * 0.48),
                    (x1 - w * 0.38, y_mid - h * 0.34),
                    (x1 - w * 0.48, y_mid + h * 0.10),
                    (x1 - w * 0.30, y_mid + h * 0.52),
                    (x1 + w * 0.28, y_mid + h * 0.38),
                ]
            self.add_beveled_plate(blade, z_back + 0.010, z_back + 0.016, tile, gloss=True, bevel=0.0012, uv_scale=8.0)

    def add_column_and_hub(self, z_hub_front, z_hub_back, r_hub=0.044, shaft_len=0.10, boss_tile="ALU_DARK", gaiter=True):
        # Quick-release collar + tapered hub boss
        self.add_cylinder(0.0, 0.0, z_hub_front, z_hub_back, r_hub, r_hub * 0.90, boss_tile, segs=28, gloss=True)
        # Anodized quick-release snap ring
        self.add_cylinder(0.0, 0.0, z_hub_back - 0.004, z_hub_back + 0.016, r_hub * 0.78, r_hub * 0.70, "GUNMETAL", segs=24, gloss=True)
        if shaft_len > 0.02:
            if gaiter:
                self.add_cylinder(0.0, 0.0, z_hub_back + 0.015, z_hub_back + 0.015 + shaft_len * 0.55,
                                  r_hub * 0.62, r_hub * 0.72, "GAITER", segs=24, gloss=False)
                self.add_cylinder(0.0, 0.0, z_hub_back + 0.015 + shaft_len * 0.52, z_hub_back + 0.015 + shaft_len,
                                  r_hub * 0.48, r_hub * 0.50, "ALU_DARK", segs=24, gloss=True)
            else:
                self.add_cylinder(0.0, 0.0, z_hub_back + 0.015, z_hub_back + 0.015 + shaft_len,
                                  r_hub * 0.44, r_hub * 0.48, "ALU_DARK", segs=24, gloss=True)

    def _bm_to_arrays(self, bm, uv_lay, pivot, tilt_deg):
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.normal_update()
        t = math.radians(tilt_deg)
        ct, st = math.cos(t), math.sin(t)
        px, py, pz = pivot

        verts = []
        inds = []
        idx = 0
        for f in bm.faces:
            fn = f.normal
            # For smooth faces, blend with vertex normal
            for lp in f.loops:
                v = lp.vert
                co = v.co
                n = v.normal if f.smooth else fn
                if n.length < 1e-6:
                    n = Vector((0, 0, -1))
                else:
                    n = n.normalized()
                # Exact OmegaSim vfRx(tilt_deg) transform
                wx = px + co.x
                wy = py + co.y * ct - co.z * st
                wz = pz + co.y * st + co.z * ct
                wnx = n.x
                wny = n.y * ct - n.z * st
                wnz = n.y * st + n.z * ct
                uv = lp[uv_lay].uv
                verts.append((wx, wy, wz, wnx, wny, wnz, uv[0], uv[1]))
            inds.extend([idx, idx + 1, idx + 2])
            idx += 3

        # Weld identical (pos, nrm_q, uv_q) vertices to stay compact under k16!
        E = np.asarray(verts, dtype=np.float32)
        if len(E) == 0:
            return np.zeros((0, 8), dtype=np.float32), np.zeros((0,), dtype=np.uint16)
        # Quantized key for safe lossless welding
        key_p = np.round(E[:, :3] * 10000.0).astype(np.int64)
        key_n = np.round(E[:, 3:6] * 50.0).astype(np.int64)
        key_u = np.round(E[:, 6:8] * 2048.0).astype(np.int64)
        keys = np.hstack([key_p, key_n, key_u])
        _, first_idx, inv = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        E_w = E[first_idx]
        I_w = inv[np.asarray(inds, dtype=np.int64)].astype(np.uint16)
        assert len(E_w) < 65535, f"vertex overflow: {len(E_w)}"
        return E_w, I_w

    def export(self, pivot, tilt_deg):
        mE, mI = self._bm_to_arrays(self.matte_bm, self.matte_uv, pivot, tilt_deg)
        gE, gI = self._bm_to_arrays(self.gloss_bm, self.gloss_uv, pivot, tilt_deg)
        self.matte_bm.free()
        self.gloss_bm.free()
        return (mE, mI), (gE, gI)


# --------------------------------------------------------------------------------------
# 8 Authentic Wheel Archetype Builders (local canonical space: +X left, +Y up, +Z fwd)
# --------------------------------------------------------------------------------------
def _round_poly(pts, passes=2):
    """Chaikin corner-rounding pass for smooth molded ergonomic contours."""
    cur = list(pts)
    for _ in range(passes):
        nxt = []
        n = len(cur)
        for i in range(n):
            p0 = cur[i]
            p1 = cur[(i + 1) % n]
            nxt.append((p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25))
            nxt.append((p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75))
        cur = nxt
    return cur


def _add_butterfly_grips(wb, hw, hh, rim_tile, open_top=True):
    """Sculpted ergonomic vertical Alcantara handles seamlessly tucked into carbon horns."""
    for sgn in (-1.0, 1.0):
        pts, rads = [], []
        n = 22
        for i in range(n):
            f = i / (n - 1)  # 0=bottom, 1=top
            s = f * 2.0 - 1.0  # -1..+1
            # Tuck cleanly inward into the carbon chassis at both top & bottom ends!
            in_tuck = 0.032 * (s ** 4)
            px = sgn * (hw * 0.855 - in_tuck + 0.012 * (1.0 - s * s))
            py = s * hh * 0.84
            pz = -0.002 - 0.009 * (1.0 - s * s)
            # Smooth taper into chassis horns, thicker ergonomic palm swell mid-height
            end_t = math.sin(f * math.pi)
            rx = 0.013 + 0.0085 * end_t
            rz = 0.013 + 0.0105 * end_t
            # Slight thumb-rest contour pinch near f=0.68
            rx -= 0.0025 * math.exp(-((f - 0.68) / 0.11) ** 2)
            pts.append((px, py, pz))
            rads.append((rx, rz))
        wb.add_loop_tube(pts, rads, rim_tile, segs_tube=16, gloss=False, closed=False, v_repeat=2.0)


def build_f1_butterfly(spec):
    wb = WheelBuilder()
    hw, hh = spec["w"] * 0.5, spec["h"] * 0.5
    raw_chassis = [
        (-hw * 0.44, hh * 0.96), (hw * 0.44, hh * 0.96),
        (hw * 0.82, hh * 0.88), (hw * 0.90, hh * 0.56), (hw * 0.84, hh * 0.12),
        (hw * 0.86, -hh * 0.42), (hw * 0.78, -hh * 0.88), (hw * 0.46, -hh * 0.94),
        (-hw * 0.46, -hh * 0.94), (-hw * 0.78, -hh * 0.88),
        (-hw * 0.86, -hh * 0.42), (-hw * 0.84, hh * 0.12), (-hw * 0.90, hh * 0.56),
        (-hw * 0.82, hh * 0.88),
    ]
    wb.add_beveled_plate(_round_poly(raw_chassis, 2), -0.008, 0.014, spec["body_tile"], gloss=True, bevel=0.004, uv_scale=4.0)
    # Recessed lower chin ridge
    chin = [(-hw * 0.48, -hh * 0.94), (hw * 0.48, -hh * 0.94), (hw * 0.44, -hh * 0.54), (-hw * 0.44, -hh * 0.54)]
    wb.add_beveled_plate(_round_poly(chin, 1), -0.011, 0.006, "CARBON", gloss=True, bevel=0.002, uv_scale=6.0)
    _add_butterfly_grips(wb, hw, hh, spec["rim_tile"], open_top=False)

    # 3 Center lower 12-position rotary dials
    for rx in (-0.036, 0.0, 0.036):
        wb.add_rotary(rx, -0.044, -0.010, r=0.0125)
    btns_l = [(0.072, 0.036, "BTN_GREEN"), (0.076, 0.012, "BTN_YELLOW"), (0.072, -0.012, "BTN_BLUE"),
              (0.064, -0.036, "BTN_RED"), (0.056, 0.050, "BTN_WHITE")]
    btns_r = [(-0.072, 0.036, "BTN_RED"), (-0.076, 0.012, "BTN_ORANGE"), (-0.072, -0.012, "BTN_BLUE"),
              (-0.064, -0.036, "BTN_GREEN"), (-0.056, 0.050, "BTN_YELLOW")]
    for bx, by, bt in btns_l + btns_r:
        wb.add_button(bx, by, -0.009, bt, guard_tile="ALU_DARK", r=0.0072)
    for k in range(15):
        lx = -0.042 + k * 0.006
        col = "ANOD_BLUE" if k >= 11 else ("ANOD_RED" if k >= 6 else "BTN_GREEN")
        wb.add_cylinder(lx, 0.062, -0.013, -0.008, 0.0021, 0.0021, col, segs=10, gloss=True)

    wb.add_paddles(hw * 0.78, 0.014, 0.014, h=0.088, w=0.032, tile="PADDLE")
    wb.add_paddles(hw * 0.66, -0.042, 0.018, h=0.046, w=0.026, tile="CARBON")
    wb.add_column_and_hub(0.008, 0.055, r_hub=0.036, shaft_len=spec["shaft_len"], boss_tile="ALU_DARK", gaiter=False)
    return wb


def build_gt3_butterfly(spec):
    wb = WheelBuilder()
    hw, hh = spec["w"] * 0.5, spec["h"] * 0.5
    guard = spec.get("guard_tile", "ALU_DARK")
    raw_plate = [
        (-hw * 0.42, hh * 0.72), (-hw * 0.22, hh * 0.60), (hw * 0.22, hh * 0.60), (hw * 0.42, hh * 0.72),
        (hw * 0.78, hh * 0.90), (hw * 0.92, hh * 0.56), (hw * 0.86, 0.0), (hw * 0.90, -hh * 0.52),
        (hw * 0.78, -hh * 0.90), (hw * 0.42, -hh * 0.92), (-hw * 0.42, -hh * 0.92),
        (-hw * 0.78, -hh * 0.90), (-hw * 0.90, -hh * 0.52), (-hw * 0.86, 0.0),
        (-hw * 0.92, hh * 0.56), (-hw * 0.78, hh * 0.90),
    ]
    wb.add_beveled_plate(_round_poly(raw_plate, 2), -0.009, 0.013, spec["body_tile"], gloss=True, bevel=0.004, uv_scale=4.5)
    chin = [(-hw * 0.50, -hh * 0.93), (hw * 0.50, -hh * 0.93), (hw * 0.44, -hh * 0.64), (-hw * 0.44, -hh * 0.64)]
    wb.add_beveled_plate(_round_poly(chin, 1), -0.012, 0.006, "ALU_DARK", gloss=True, bevel=0.002, uv_scale=6.0)
    _add_butterfly_grips(wb, hw, hh, spec["rim_tile"], open_top=True)

    wb.add_emblem_medallion(0.0, 0.014, -0.0095, 0.025, spec["emblem"], ring_tile="CHROME", segs=28)
    for rx in (-0.044, 0.0, 0.044):
        wb.add_rotary(rx, -0.042, -0.010, r=0.0135)
    btns = [
        (0.088, 0.046, "BTN_RED"), (0.094, 0.018, "BTN_YELLOW"), (0.090, -0.012, "BTN_BLUE"), (0.080, -0.042, "BTN_WHITE"),
        (-0.088, 0.046, "BTN_GREEN"), (-0.094, 0.018, "BTN_ORANGE"), (-0.090, -0.012, "BTN_BLUE"), (-0.080, -0.042, "BTN_RED"),
    ]
    for bx, by, bt in btns:
        wb.add_button(bx, by, -0.0095, bt, guard_tile=guard, r=0.0082)
    for sgn in (-1.0, 1.0):
        wb.add_cylinder(sgn * 0.064, 0.054, -0.014, -0.006, 0.0065, 0.0065, "ANOD_RED" if sgn > 0 else "ANOD_BLUE", segs=16, gloss=True)
    if spec.get("paddles", True):
        wb.add_paddles(hw * 0.80, 0.008, 0.013, h=0.096, w=0.036, tile="PADDLE")
    wb.add_column_and_hub(0.008, 0.052, r_hub=0.040, shaft_len=spec["shaft_len"], boss_tile="ALU_DARK", gaiter=True)
    return wb


def build_gt_flat_bottom(spec):
    wb = WheelBuilder()
    hw, hh = spec["w"] * 0.5, spec["h"] * 0.5
    dish = spec.get("dish", 0.024)
    n_ring = 60
    pts, rads = [], []
    for i in range(n_ring):
        a = 2.0 * math.pi * i / n_ring
        ca, sa = math.cos(a), math.sin(a)
        px = ca * hw
        py = sa * hh
        # Smooth superellipse-style flat bottom (zero sharp corner kinks!)
        if sa < -0.58:
            t_f = min(1.0, (-sa - 0.58) / 0.42)
            py = py * (1.0 - 0.22 * t_f) + (-hh * 0.80) * (0.22 * t_f)
        sw = math.exp(-((abs(abs(math.degrees(a)) - 90) - 62) / 14.0) ** 2) * (1.0 if sa > 0 else 0.0)
        rx = 0.0175 + 0.0045 * sw
        rz = 0.0190 + 0.0040 * sw
        pts.append((px, py, 0.0))
        rads.append((rx, rz))
    wb.add_loop_tube(pts, rads, spec["rim_tile"], segs_tube=18, gloss=False, closed=True,
                     band_arc=(78.0, 102.0), band_tile=spec.get("band_tile"), v_repeat=4.0)

    # 3 beveled spokes tapering gracefully from hub to rim
    wb.add_pierced_spoke(0.0, 0.036, hw - 0.010, 0.056, 0.044, dish, 0.0, 0.008,
                         [(hw * 0.56, 0.010)], spec["spoke_tile"], gloss=True, hole_segs=20)
    wb.add_pierced_spoke(180.0, 0.036, hw - 0.010, 0.056, 0.044, dish, 0.0, 0.008,
                         [(hw * 0.56, 0.010)], spec["spoke_tile"], gloss=True, hole_segs=20)
    wb.add_pierced_spoke(270.0, 0.036, hh * 0.78, 0.058, 0.046, dish, 0.0, 0.008,
                         [(hh * 0.46, 0.011)], spec["spoke_tile"], gloss=True, hole_segs=20)

    # Smooth rounded hexagonal/shield central GT button spider plate
    hub_poly = [(-0.072, 0.032), (0.0, 0.042), (0.072, 0.032), (0.080, 0.0), (0.062, -0.040), (0.0, -0.070), (-0.062, -0.040), (-0.080, 0.0)]
    wb.add_beveled_plate(_round_poly(hub_poly, 2), dish - 0.005, dish + 0.008, spec["spoke_tile"], gloss=True, bevel=0.003, uv_scale=6.0)
    wb.add_6bolts(0.0, 0.0, dish - 0.005, bolt_r=0.034, size=0.0036)
    wb.add_emblem_medallion(0.0, 0.0, dish - 0.005, 0.025, spec["emblem"], ring_tile="CHROME", segs=28)

    n_btn = spec.get("buttons", 4)
    if n_btn >= 4:
        for bx, by, bt in [(0.062, 0.015, "BTN_RED"), (0.056, -0.014, "BTN_YELLOW"),
                           (-0.062, 0.015, "BTN_BLUE"), (-0.056, -0.014, "BTN_GREEN")]:
            wb.add_button(bx, by, dish - 0.006, bt, guard_tile="ALU_DARK", r=0.0072)
    if n_btn >= 6:
        wb.add_rotary(0.0, -0.056, dish - 0.005, r=0.0120)
        wb.add_button(0.094, 0.006, dish * 0.45, "BTN_ORANGE", guard_tile="ALU_DARK", r=0.0066)
        wb.add_button(-0.094, 0.006, dish * 0.45, "BTN_WHITE", guard_tile="ALU_DARK", r=0.0066)
    if spec.get("paddles", True):
        wb.add_paddles(hw * 0.72, 0.004, dish + 0.010, h=0.105, w=0.034, tile="PADDLE")
    wb.add_column_and_hub(dish + 0.004, dish + 0.044, r_hub=0.042, shaft_len=spec["shaft_len"], boss_tile="ALU_DARK", gaiter=True)
    return wb


def build_round_3spoke(spec, dish=0.068, tube_r=0.0165, spoke_holes=None, spoke_angles=(0.0, 180.0, 270.0),
                       rim_gloss=False, spoke_gloss=True, add_wrc_btns=False, seq_paddle=False,
                       rivets=False, rivet_tile="BRASS", paddles=False):
    wb = WheelBuilder()
    rad = spec["d"] * 0.5
    n_ring = 48
    pts, rads = [], []
    for i in range(n_ring):
        a = 2.0 * math.pi * i / n_ring
        ca, sa = math.cos(a), math.sin(a)
        # subtle ergonomic swell at 10 & 2 on sport/rally wheels
        sw = 0.0 if rivets else math.exp(-((abs(abs(math.degrees(a)) - 90) - 62) / 15.0) ** 2) * (1.0 if sa > 0 else 0.0)
        pts.append((ca * rad, sa * rad, 0.0))
        rads.append((tube_r + 0.0028 * sw, tube_r * 1.06 + 0.0028 * sw))
    wb.add_loop_tube(pts, rads, spec["rim_tile"], segs_tube=16, gloss=rim_gloss, closed=True,
                     band_arc=(78.0, 102.0) if spec.get("band_tile") else None,
                     band_tile=spec.get("band_tile"), v_repeat=4.0)

    # Classic wood rim rivets (18 flush metallic rivets around circumference)
    if rivets:
        for k in range(18):
            a = math.radians(k * 20 + 10)
            rx = math.cos(a) * rad
            ry = math.sin(a) * rad
            wb.add_cylinder(rx, ry, -tube_r * 1.08, -tube_r * 0.72, 0.0026, 0.0028, rivet_tile, segs=12, gloss=True)

    # 3 beveled spokes with true analytic pierced circular holes
    for ang in spoke_angles:
        holes = spoke_holes if spoke_holes is not None else [(rad * 0.48, 0.0095), (rad * 0.70, 0.0110)]
        w_in = 0.044 if rivets else 0.048
        w_out = 0.034 if rivets else 0.038
        wb.add_pierced_spoke(ang, 0.036, rad - tube_r * 0.45, w_in, w_out, dish, 0.0, 0.0068,
                             holes, spec["spoke_tile"], gloss=spoke_gloss, hole_segs=20)

    # Recessed 6-bolt machined boss + hex bolts + domed marque horn button
    boss_tile = "CHROME" if spec["spoke_tile"] == "CHROME" else ("ALU" if rivets else "ALU_DARK")
    wb.add_cylinder(0.0, 0.0, dish - 0.006, dish + 0.012, 0.045, 0.047, boss_tile, segs=28, gloss=True)
    wb.add_6bolts(0.0, 0.0, dish - 0.006, bolt_r=0.036, size=0.0038)
    wb.add_emblem_medallion(0.0, 0.0, dish - 0.006, 0.028, spec["emblem"],
                            ring_tile="CHROME" if boss_tile != "ALU_DARK" else "ALU", segs=28)

    if add_wrc_btns:
        wb.add_button(0.074, 0.002, dish * 0.60, "BTN_BLUE", guard_tile="ALU_DARK", r=0.0072)
        wb.add_button(-0.074, 0.002, dish * 0.60, "BTN_RED", guard_tile="ALU_DARK", r=0.0072)
    if seq_paddle:
        # Authentic WRC right-hand (-X) curved carbon push-pull sequential shift paddle
        wb.add_beveled_plate([(-0.050, -0.008), (-0.112, -0.012), (-0.112, 0.012), (-0.050, 0.008)],
                             dish + 0.014, dish + 0.022, "ALU_DARK", gloss=True, bevel=0.001)
        wb.add_beveled_plate([(-0.098, -0.042), (-0.132, -0.032), (-0.138, 0.022), (-0.126, 0.068), (-0.098, 0.052)],
                             dish + 0.018, dish + 0.024, "PADDLE", gloss=True, bevel=0.0015, uv_scale=8.0)
    if paddles:
        wb.add_paddles(rad * 0.72, 0.004, dish + 0.012, h=0.104, w=0.032, tile="ALU")
    wb.add_column_and_hub(dish + 0.008, dish + 0.048, r_hub=0.042, shaft_len=spec["shaft_len"], boss_tile="ALU_DARK", gaiter=True)
    return wb


def build_r5_turbo(spec):
    wb = WheelBuilder()
    rad = spec["d"] * 0.5
    n_ring = 48
    pts = [(math.cos(2 * math.pi * i / n_ring) * rad, math.sin(2 * math.pi * i / n_ring) * rad, 0.0) for i in range(n_ring)]
    rads = [(0.0175, 0.0185)] * n_ring
    wb.add_loop_tube(pts, rads, spec["rim_tile"], segs_tube=16, gloss=False, closed=True,
                     band_arc=(82.0, 98.0), band_tile="BAND_YELLOW", v_repeat=4.0)
    # Iconic 1982 R5 Turbo asymmetric wide padded T-center spoke block
    dish = spec["dish"]
    pad = [
        (-rad + 0.014, 0.028), (-0.062, 0.048), (0.062, 0.048), (rad - 0.014, 0.028),
        (rad - 0.014, -0.026), (0.056, -0.048), (0.046, -rad + 0.014), (-0.046, -rad + 0.014),
        (-0.056, -0.048), (-rad + 0.014, -0.026),
    ]
    wb.add_beveled_plate(_round_poly(pad, 2), dish - 0.014, dish + 0.016, spec.get("spoke_tile", "SUEDE_GREY"), gloss=False, bevel=0.006, uv_scale=4.0)
    # Golden Renault diamond horn medallion centered on wide pad
    wb.add_emblem_medallion(0.0, 0.004, dish - 0.015, 0.034, "RENAULT", ring_tile="BRASS", segs=28)
    wb.add_column_and_hub(dish + 0.010, dish + 0.048, r_hub=0.044, shaft_len=spec["shaft_len"], boss_tile="ALU_DARK", gaiter=True)
    return wb


def build_vw_beetle_2spoke(spec):
    wb = WheelBuilder()
    rad = spec["d"] * 0.5
    n_ring = 48
    pts = [(math.cos(2 * math.pi * i / n_ring) * rad, math.sin(2 * math.pi * i / n_ring) * rad, 0.0) for i in range(n_ring)]
    rads = [(0.0115, 0.0122)] * n_ring
    wb.add_loop_tube(pts, rads, "VINYL_VW", segs_tube=16, gloss=False, closed=True, finger_grooves=24, v_repeat=3.0)
    dish = spec["dish"]
    for ang in (192.0, -12.0):
        wb.add_pierced_spoke(ang, 0.032, rad - 0.008, 0.034, 0.020, dish, 0.0, 0.011, [], "VINYL_VW", gloss=False)
    # Slim iconic 3D semicircular chrome half horn-ring
    ring_pts = []
    r_hr = rad * 0.65
    for i in range(33):
        a = math.radians(188.0 + (164.0 * i) / 32.0)
        ring_pts.append((math.cos(a) * r_hr, math.sin(a) * r_hr, dish * 0.28 - 0.006))
    wb.add_loop_tube(ring_pts, [(0.0034, 0.0034)] * len(ring_pts), "CHROME", segs_tube=12, gloss=True, closed=False)
    for sgn in (-1.0, 1.0):
        wb.add_beveled_plate([(sgn * 0.036, -0.009), (sgn * r_hr, -0.020), (sgn * r_hr, -0.012), (sgn * 0.036, -0.002)],
                             dish * 0.34 - 0.008, dish * 0.34 - 0.002, "CHROME", gloss=True, bevel=0.001)
    wb.add_cylinder(0.0, 0.0, dish - 0.010, dish + 0.018, 0.044, 0.048, "CHROME", segs=32, gloss=True)
    wb.add_emblem_medallion(0.0, 0.0, dish - 0.010, 0.035, "VW_WOLFSBURG", ring_tile="CHROME", segs=32)
    wb.add_column_and_hub(dish + 0.014, dish + 0.056, r_hub=0.040, shaft_len=spec["shaft_len"], boss_tile="VINYL_VW", gaiter=True)
    return wb


def build_vw_t3_pad(spec):
    wb = WheelBuilder()
    rad = spec["d"] * 0.5
    n_ring = 48
    pts = [(math.cos(2 * math.pi * i / n_ring) * rad, math.sin(2 * math.pi * i / n_ring) * rad, 0.0) for i in range(n_ring)]
    rads = [(0.0155, 0.0165)] * n_ring
    wb.add_loop_tube(pts, rads, "VINYL_VW", segs_tube=16, gloss=False, closed=True, v_repeat=3.0)
    dish = spec["dish"]
    for ang in (196.0, -16.0):
        wb.add_pierced_spoke(ang, 0.052, rad - 0.010, 0.054, 0.036, dish, 0.0, 0.022, [], "VINYL_VW", gloss=False)
    pad = [(-0.098, 0.034), (0.098, 0.034), (0.084, -0.042), (-0.084, -0.042)]
    wb.add_beveled_plate(_round_poly(pad, 2), dish - 0.016, dish + 0.022, "VINYL_VW", gloss=False, bevel=0.008, uv_scale=4.0)
    wb.add_emblem_medallion(0.0, -0.004, dish - 0.017, 0.031, "VW_ROUNDEL", ring_tile="GUNMETAL", segs=28)
    wb.add_column_and_hub(dish + 0.018, dish + 0.060, r_hub=0.048, shaft_len=spec["shaft_len"], boss_tile="VINYL_VW", gaiter=True)
    return wb


def build_wheel_for_spec(spec):
    arch = spec["arch"]
    rad = spec.get("d", 0.326) * 0.5
    if arch == "F1_BUTTERFLY":
        return build_f1_butterfly(spec)
    if arch == "GT3_BUTTERFLY":
        return build_gt3_butterfly(spec)
    if arch == "GT_FLAT_BOTTOM":
        return build_gt_flat_bottom(spec)
    if arch == "WRC_DEEP_DISH":
        return build_round_3spoke(
            spec, dish=spec["dish"], tube_r=0.0165,
            spoke_holes=[(rad * 0.50, 0.010), (rad * 0.72, 0.011)],
            add_wrc_btns=True, seq_paddle=spec.get("seq_paddle", False),
        )
    if arch == "GROUPB_SPORT":
        return build_round_3spoke(
            spec, dish=spec["dish"], tube_r=0.0160,
            spoke_holes=[(rad * 0.50, 0.0095), (rad * 0.71, 0.0105)],
            add_wrc_btns=False,
        )
    if arch == "R5_TURBO":
        return build_r5_turbo(spec)
    if arch == "SUPERCAR_90S":
        return build_round_3spoke(
            spec, dish=spec["dish"], tube_r=0.0162,
            spoke_holes=[(rad * 0.54, 0.0105)],
            paddles=spec.get("paddles", False),
        )
    if arch == "HISTORIC_DRILLED":
        return build_round_3spoke(
            spec, dish=spec["dish"], tube_r=0.0135,
            spoke_holes=[(rad * 0.42, 0.0082), (rad * 0.59, 0.0098), (rad * 0.77, 0.0112)],
            spoke_angles=(20.0, 160.0, 270.0),
        )
    if arch == "VINTAGE_WOOD":
        return build_round_3spoke(
            spec, dish=spec["dish"], tube_r=0.0128,
            spoke_holes=[(rad * 0.44, 0.0078), (rad * 0.62, 0.0096), (rad * 0.79, 0.0108)],
            spoke_angles=(18.0, 162.0, 270.0),
            rim_gloss=True, spoke_gloss=True, rivets=True, rivet_tile=spec.get("rivet_tile", "BRASS"),
        )
    if arch == "VW_BEETLE_2SP":
        return build_vw_beetle_2spoke(spec)
    if arch == "VW_1303_3SP":
        return build_round_3spoke(
            spec, dish=spec["dish"], tube_r=0.0140,
            spoke_holes=[(rad * 0.45, 0.0085), (rad * 0.68, 0.0105)],
            spoke_angles=(10.0, 170.0, 270.0),
        )
    if arch == "VW_T3_PAD":
        return build_vw_t3_pad(spec)
    raise ValueError(f"Unknown arch: {arch}")


# --------------------------------------------------------------------------------------
# Helpers for formel26 LiveDash re-tilt + spirit300 baked-wheel strip + k16 packing
# --------------------------------------------------------------------------------------
def _extract_part(E, I, t):
    e0 = int(t["ecke0"])
    i0 = int(t["index0"])
    in_ = int(t["indizes"])
    idx_abs = I[i0:i0 + in_].astype(np.int64) + e0
    used, inv = np.unique(idx_abs, return_inverse=True)
    return E[used].astype(np.float32), inv.astype(np.uint16)


def _strip_spirit300_baked_wheel(sub_E, sub_I):
    tris = sub_I.reshape(-1, 3).astype(np.int64)
    ctrs = sub_E[tris, 0:3].mean(axis=1)
    in_wheel = (
        (ctrs[:, 0] >= -0.56) & (ctrs[:, 0] <= -0.16)
        & (ctrs[:, 1] >= 0.50) & (ctrs[:, 1] <= 0.86)
        & (ctrs[:, 2] >= 0.24) & (ctrs[:, 2] <= 0.40)
    )
    keep = tris[~in_wheel].reshape(-1)
    used, inv = np.unique(keep, return_inverse=True)
    removed = int(in_wheel.sum())
    return sub_E[used].astype(np.float32), inv.astype(np.uint16), removed


def _build_f1_livedash_and_bezel(pivot, tilt_deg):
    """Build precision F1 wheel-mounted LiveDash + slim bezel strictly in vfRx(tilt_deg) frame."""
    t = math.radians(tilt_deg)
    ct, st = math.cos(t), math.sin(t)
    px, py, pz = pivot

    def xform(x, y, z, nx, ny, nz):
        return [
            px + x, py + y * ct - z * st, pz + y * st + z * ct,
            nx, ny * ct - nz * st, ny * st + nz * ct,
        ]

    # Screen sits cleanly proud of chassis (-0.008) centered at (0, +0.015, -0.0105)
    hw, hh = 0.048, 0.027
    cy, cz = 0.014, -0.0102
    # Tile (2,2) in 4x4 vr_cockpit_atlas.webp, sub-rect u_loc=[0.20,0.80], v_loc=[0.07,0.54]
    u0, u1 = 0.50 + 0.20 * 0.25, 0.50 + 0.80 * 0.25
    v0, v1 = 0.50 + 0.07 * 0.25, 0.50 + 0.54 * 0.25
    # +X left -> u0, -X right -> u1, +Y top -> v0, -Y bottom -> v1
    sE = np.asarray([
        xform(hw, cy + hh, cz, 0, 0, -1) + [u0, v0],
        xform(-hw, cy + hh, cz, 0, 0, -1) + [u1, v0],
        xform(-hw, cy - hh, cz, 0, 0, -1) + [u1, v1],
        xform(hw, cy - hh, cz, 0, 0, -1) + [u0, v1],
    ], dtype=np.float32)
    sI = np.asarray([0, 1, 2, 0, 2, 3], dtype=np.uint16)

    # Slim dark bezel border surrounding screen (tile (0,3) in 4x4 vr_cockpit_atlas.webp)
    bu0, bu1 = 0.03, 0.22
    bv0, bv1 = 0.78, 0.97
    bw, bh = 0.0038, 0.0038
    bverts, binds = [], []
    def add_box(x0, x1, y0, y1, z0, z1):
        faces = [
            ((0, 0, -1), [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]),
            ((0, 0, 1), [(x1, y0, z1), (x0, y0, z1), (x0, y1, z1), (x1, y1, z1)]),
            ((1, 0, 0), [(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)]),
            ((-1, 0, 0), [(x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1)]),
            ((0, 1, 0), [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]),
            ((0, -1, 0), [(x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0)]),
        ]
        uvs = [(bu0, bv1), (bu1, bv1), (bu1, bv0), (bu0, bv0)]
        for (nx, ny, nz), cs in faces:
            base = len(bverts)
            for (vx, vy, vz), (u, v) in zip(cs, uvs):
                bverts.append(xform(vx, vy, vz, nx, ny, nz) + [u, v])
            binds.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    zf, zb = cz - 0.0012, cz + 0.0035
    add_box(-hw - bw, hw + bw, cy + hh, cy + hh + bh, zf, zb)
    add_box(-hw - bw, hw + bw, cy - hh - bh, cy - hh, zf, zb)
    add_box(hw, hw + bw, cy - hh, cy + hh, zf, zb)
    add_box(-hw - bw, -hw, cy - hh, cy + hh, zf, zb)
    return sE, sI, np.asarray(bverts, dtype=np.float32), np.asarray(binds, dtype=np.uint16)


def _append_part(parts, all_E, all_I, name, rolle, gruppe, E, I, rough=0.35, tex=None):
    if len(E) == 0 or len(I) == 0:
        return
    ecke0 = int(sum(len(x) for x in all_E))
    index0 = int(sum(len(x) for x in all_I))
    p = {
        "name": name, "rolle": rolle, "gruppe": gruppe,
        "ecke0": ecke0, "ecken": int(len(E)),
        "index0": index0, "indizes": int(len(I)),
        "rough": float(rough),
    }
    if tex:
        p["tex"] = tex
    parts.append(p)
    all_E.append(E.astype(np.float32))
    all_I.append(I.astype(np.uint16))


# --------------------------------------------------------------------------------------
# Tier A native hero car fixes
# --------------------------------------------------------------------------------------
def polish_tier_a():
    notes = []
    # 1. bmwm4gt3: align tilt_deg to measured 4.00 deg
    p = os.path.join(AUTOS_DIR, "bmwm4gt3", "auto.json")
    aj = json.load(open(p, encoding="utf-8"))
    aj["lenkrad"]["tilt_deg"] = 4.0
    json.dump(aj, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    notes.append("bmwm4gt3: tilt=4.0")

    # 2. ferrari512bb: hide stark opaque white Object118.001 + rotate center hub trim
    p = os.path.join(AUTOS_DIR, "ferrari512bb", "auto.json")
    aj = json.load(open(p, encoding="utf-8"))
    ca = list(aj.get("cockpitAusblenden", []) or [])
    if "Object118.001" not in ca:
        ca.append("Object118.001")
    aj["cockpitAusblenden"] = ca
    lt = list(aj["lenkrad"].get("teile", []) or [])
    for extra in ("Object117.001", "zObject116.001"):
        if extra not in lt:
            lt.append(extra)
    aj["lenkrad"]["teile"] = lt
    json.dump(aj, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    notes.append("ferrari512bb: hid Object118.001, synced hub trim")

    # 3. ferrari296gt3: hide frozen Sabelt gloves (Object_68) & suit (Object_70) + calibrate tilt/pivot
    p = os.path.join(AUTOS_DIR, "ferrari296gt3", "auto.json")
    aj = json.load(open(p, encoding="utf-8"))
    ca = list(aj.get("cockpitAusblenden", []) or [])
    for extra in ("Object_68", "Object_70"):
        if extra not in ca:
            ca.append(extra)
    aj["cockpitAusblenden"] = ca
    aj["lenkrad"]["pivot"] = [0.3122, 0.6407, 0.3139]
    aj["lenkrad"]["tilt_deg"] = 7.27
    json.dump(aj, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    notes.append("ferrari296gt3: hid gloves/suit, tilt=7.27")

    # 4. ferrarisf26: verify sync only
    notes.append("ferrarisf26: kept untouched (19,327 tris)")
    return notes


# --------------------------------------------------------------------------------------
# Tier B rebuild for one car
# --------------------------------------------------------------------------------------
def rebuild_car(cid, spec):
    cdir = os.path.join(AUTOS_DIR, cid)
    ap = os.path.join(cdir, "auto.json")
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")
    aj = json.load(open(ap, encoding="utf-8"))
    cj, cE, cI = bin_kompakt.lesen(cp, cb)

    # Determine exact pivot & tilt
    old_lr = cj.get("lenkrad") or {}
    pivot = spec["pivot"] if spec["pivot"] is not None else list(old_lr["pivot"])
    tilt = float(spec["tilt"])
    fak = float(spec["fak"])

    new_parts, all_E, all_I = [], [], []
    stripped_info = []
    for t in cj.get("teile", []):
        nm = t.get("name", "")
        grp = t.get("gruppe", "fest")
        rol = t.get("rolle", "")
        # Strip ALL old steering-wheel & severed floating driver-arm/glove meshes!
        if grp == "lenkrad":
            if cid == "formel26" and nm in ("INT_LiveDash", "INT_LiveDash_Bezel"):
                continue  # rebuilt below tilted strictly to 10.0 deg
            if rol != "cockpit_emissive":
                continue
        if nm in ("INT_Wheel_V31_Matte", "INT_Wheel_V31_Trim"):
            continue
        sub_E, sub_I = _extract_part(cE, cI, t)
        if len(sub_I) == 0:
            continue
        if cid == "spirit300" and nm == "INTERIOR1_s_28":
            sub_E, sub_I, rm_n = _strip_spirit300_baked_wheel(sub_E, sub_I)
            stripped_info.append(f"stripped {rm_n} baked wheel tris")
        _append_part(new_parts, all_E, all_I, nm, rol, grp, sub_E, sub_I, t.get("rough", 0.35), t.get("tex"))

    # Build authentic Blender wheel
    wb = build_wheel_for_spec(spec)
    (mE, mI), (gE, gI) = wb.export(pivot, tilt)
    _append_part(new_parts, all_E, all_I, "INT_Wheel_V31_Matte", "cockpit", "lenkrad", mE, mI, rough=0.88, tex=WHEEL_ATLAS)
    _append_part(new_parts, all_E, all_I, "INT_Wheel_V31_Trim", "cockpit", "lenkrad", gE, gI, rough=0.16, tex=WHEEL_ATLAS)

    # Re-tilt formel26's wheel-mounted live LCD + slim bezel strictly in 10.0 deg plane
    if cid == "formel26":
        sE, sI, bE, bI = _build_f1_livedash_and_bezel(pivot, tilt)
        _append_part(new_parts, all_E, all_I, "INT_LiveDash_Bezel", "cockpit", "lenkrad", bE, bI, rough=0.55)
        _append_part(new_parts, all_E, all_I, "INT_LiveDash", "cockpit_emissive", "lenkrad", sE, sI, rough=0.05)

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: NaN/Inf in vertices"

    cj_out = dict(cj)
    cj_out["ecken"] = int(len(E_final))
    cj_out["indizes"] = int(len(I_final))
    cj_out["teile"] = new_parts
    cj_out["lenkrad"] = {"pivot": [round(float(x), 4) for x in pivot], "tilt_deg": round(tilt, 2), "faktor": fak}
    if spec.get("eye_dz") and cj_out.get("vr_eye"):
        # Shift driver eye slightly rearward (idempotent via base tag) so full wheel frames cleanly!
        base_eye = cj_out.get("_vr_eye_base_v30") or list(cj_out["vr_eye"])
        cj_out["_vr_eye_base_v30"] = [round(float(x), 4) for x in base_eye]
        cj_out["vr_eye"] = [round(base_eye[0], 4), round(base_eye[1], 4), round(base_eye[2] + float(spec["eye_dz"]), 4)]

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    # Hide replaced native wheel in auto.json cockpitAusblenden so ZERO double wheels exist!
    hide_list = HIDE_REPLACED_AUTO_WHEELS.get(cid)
    if hide_list:
        ca = list(aj.get("cockpitAusblenden", []) or [])
        changed = False
        for nm in hide_list:
            if nm not in ca:
                ca.append(nm)
                changed = True
        if changed:
            aj["cockpitAusblenden"] = ca
            json.dump(aj, open(ap, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    tris = (len(mI) + len(gI)) // 3
    extra = (" | " + ", ".join(stripped_info)) if stripped_info else ""
    return f"{spec['arch']:16s} tris={tris:4d} bin={len(b_out)/1024:.1f}KB{extra}"


# --------------------------------------------------------------------------------------
# Blender studio proof render sheet of representative archetypes
# --------------------------------------------------------------------------------------
def render_studio_sheet(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    showcase = [
        ("formel26", "F1 Butterfly (formel26)"),
        ("p992gt3r", "GT3 Butterfly (p992gt3r)"),
        ("amggt", "GT3 Butterfly (amggt)"),
        ("mustanggt3", "GT3 Butterfly (mustanggt3)"),
        ("corvettec6r", "GT Flat-Bot (corvettec6r)"),
        ("mc12gt1", "GT Flat-Bot (mc12gt1)"),
        ("rally_impreza", "WRC Deep-Dish (impreza)"),
        ("rally_evo6", "WRC Deep-Dish (evo6)"),
        ("rally_e30", "Group B M3 (rally_e30)"),
        ("rally_r5turbo", "R5 Turbo (rally_r5turbo)"),
        ("lolat70", "Historic Drilled (lolat70)"),
        ("porsche917k", "Historic Drilled (917k)"),
        ("spider", "Vintage Wood (spider)"),
        ("rally_mini", "Vintage Wood (mini)"),
        ("fusca", "VW 2-Spoke (fusca)"),
        ("caravelle", "VW T3 Pad (caravelle)"),
    ]
    # Prepare shared image texture material pointing at vr_wheels_atlas.webp
    atlas_path = os.path.join(REPO, "img", "autos", "vr_wheels_atlas.webp")
    img = bpy.data.images.load(atlas_path, check_existing=True)

    def make_mat(name, rough):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = 0.25 if rough < 0.3 else 0.0
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return mat

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 480
    scene.render.resolution_y = 360
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.14, 0.16, 0.20, 1.0)
        bg.inputs["Strength"].default_value = 0.9

    mat_m = make_mat("WheelMatte", 0.85)
    mat_g = make_mat("WheelGloss", 0.22)

    # Balanced studio lighting (no blown-out aluminum/chrome highlights)
    for loc, en, col in [((0.7, -1.0, 0.8), 65, (1.0, 0.98, 0.95)), ((-0.8, -0.8, 0.4), 40, (0.75, 0.86, 1.0)), ((0.0, 0.8, 0.8), 45, (1.0, 1.0, 1.0))]:
        bpy.ops.object.light_add(type="AREA", location=loc)
        l = bpy.context.active_object
        l.data.energy = en
        l.data.color = col
        l.data.size = 1.2
        direction = Vector((0, 0, 0)) - Vector(loc)
        l.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    # Camera pulled back so full rims & 12-o'clock bands frame cleanly!
    bpy.ops.object.camera_add(location=(0.0, -0.78, 0.02))
    cam = bpy.context.active_object
    cam.data.lens = 45
    cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    for cid, _label in showcase:
        # Remove old wheel meshes
        for o in [ob for ob in scene.objects if ob.type == "MESH"]:
            bpy.data.objects.remove(o, do_unlink=True)
        wb = build_wheel_for_spec(SPECS[cid])
        (mE, mI), (gE, gI) = wb.export([0, 0, 0], 0.0)
        for nm, E, I, mat in (("M", mE, mI, mat_m), ("G", gE, gI, mat_g)):
            if len(I) == 0:
                continue
            # Match game camera handedness: screen-left = +X_game -> -X_blender, Y_up -> Z_bl, Z_fwd -> Y_bl
            verts = [(-float(e[0]), float(e[2]), float(e[1])) for e in E]
            faces = I.reshape(-1, 3)[:, [0, 2, 1]].tolist()
            me = bpy.data.meshes.new(f"{cid}_{nm}")
            me.from_pydata(verts, [], faces)
            uv_layer = me.uv_layers.new(name="UVMap")
            for poly in me.polygons:
                poly.use_smooth = True
                for li in poly.loop_indices:
                    vi = me.loops[li].vertex_index
                    uv_layer.data[li].uv = (float(E[vi, 6]), 1.0 - float(E[vi, 7]))
            me.update()
            ob = bpy.data.objects.new(f"{cid}_{nm}", me)
            ob.data.materials.append(mat)
            scene.collection.objects.link(ob)
        out_p = os.path.join(out_dir, f"studio_{cid}.png")
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        print(f"  Rendered {out_p}")


def main():
    assert HAS_BPY, "Run this script with Blender 5.3 --background --python tools/blender_wheels_v2031.py"
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    only = None
    studio_dir = None
    i = 0
    while i < len(extra):
        if extra[i] == "--only" and i + 1 < len(extra):
            only = set(extra[i + 1].split(","))
            i += 2
        elif extra[i] == "--studio-dir" and i + 1 < len(extra):
            studio_dir = extra[i + 1]
            i += 2
        else:
            i += 1

    print(f"OmegaSim v2.0.31 Steering Wheel Overhaul ({len(SPECS)} rebuilt + 4 Tier-A native)...")
    if only is None:
        for n in polish_tier_a():
            print(f"  [TIER-A] {n}")

    count = 0
    for cid in sorted(SPECS.keys()):
        if only is not None and cid not in only:
            continue
        res = rebuild_car(cid, SPECS[cid])
        print(f"  [TIER-B] {cid:16s}: {res}")
        count += 1
    print(f"Done rebuilding {count} steering wheels.")

    if studio_dir:
        print(f"Rendering 16 studio close-ups into {studio_dir}...")
        render_studio_sheet(studio_dir)


if __name__ == "__main__":
    main()
