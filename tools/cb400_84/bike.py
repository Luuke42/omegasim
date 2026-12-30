#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA 1984 Murasama CB400 (1984 Honda CB400N Euro-Spec, debranded) 3D Motorcycle Converter & Builder.

Starts from CC-BY 4.0 Sketchfab `bike_cb750f.glb` (37,041 faces) and converts it cleanly to exact
1984 CB400N Euro specification:
  1. Un-steers front fork + front wheel by exact -29.988 deg around true steering-head axis.
  2. Normalizes strictly to OmegaSim coordinates (+X Left, +Y Up ground=0, +Z Front), exact
     1.390 m wheelbase, centered at X=0.0, both tires contacting Y=0.0.
  3. Surgically deletes centerstand/kickstand, ALL Honda logos/badges, CB750F tank pinstripes,
     ALL wire spokes/nipples, and the asymmetric 4-into-1 exhaust system.
  4. Upgrades to exact 1984 CB400N Euro signature:
     - Iconic 5-twin-spoke Reverse-Comstar alloy wheel centers (anodized black channels + machined
       silver flanges + 20 stainless perimeter rivets + stepped rim lip) fitted seamlessly inside
       the AAA Sketchfab tires!
     - Dual front hydraulic brake discs + mirrored right hydraulic caliper!
     - Symmetrical 2-into-2 chrome exhaust headers & upswept conical chrome megaphones with dark
       baffled tips on BOTH sides!
     - Compact 395cc parallel-twin silhouette (inner 2 carb tops & inner 2 exhaust stubs removed,
       crankcase cover pockets sealed with brushed-aluminum 'MURASAMA' medallions)!
     - Body-colored 1984 Euro fuel tank, side covers, ducktail & front fender with 100% NON-MIRRORED
       side UVs so 'MURASAMA' on the tank and 'CB 400' / '#40' on BOTH side covers read FORWARD!
     - Vintage 'K CB 400' rear license plate beneath the real ruby taillight!
"""
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix

from . import spec
from .textures import (
    UV_CHROME,
    UV_BRUSHED_ALU,
    UV_COMSTAR_BLK,
    UV_SATIN_BLK,
    UV_PLATE,
    UV_MEDALLION,
    UV_SEAT_RIB,
)

TEX_PAINT = spec.TEX_FILES["paint_rot"]
TEX_METAL = spec.TEX_FILES["metal"]
TEX_GLASS = spec.TEX_FILES["glass"]

# Entire objects to delete from raw bike_cb750f.glb:
#   Object_14 (hondabac), Object_15 (hondaseat), Object_16 (hondaside),
#   Object_17 (lines), Object_19 (wire spokes), Object_4 (4-in-1 exhaust hole)
DELETE_OBJS = {"Object_14", "Object_15", "Object_16", "Object_17", "Object_19", "Object_4"}
FORK_OBJS = {"Object_11", "Object_12", "Object_18", "Object_20"}

# Which material in bike_cb750f.glb uses Image_0 (quadrant TL) vs Image_3 (quadrant TR) vs flat color
IMG0_MATS = {"bolts", "brakedisc", "brakelight", "headlights"}
IMG3_MATS = {"material_18", "tex_chrome", "tex_plastic", "tex_seat", "tire"}


def _remap_uv(u, v, mat_name):
    """Map raw Sketchfab UV into the matching quadrant of our 2048x2048 cb400_metal.webp atlas."""
    if mat_name in IMG0_MATS:
        return (spec.clamp(u, 0.002, 0.998) * 0.5, 0.5 + spec.clamp(v, 0.002, 0.998) * 0.5)
    if mat_name in IMG3_MATS:
        return (0.5 + spec.clamp(u, 0.002, 0.998) * 0.5, 0.5 + spec.clamp(v, 0.002, 0.998) * 0.5)
    if mat_name in ("chrome", "mirrors"):
        return (0.125, 0.375)  # UV_CHROME center
    if mat_name == "aluminium":
        return (0.375, 0.375)  # UV_BRUSHED_ALU center
    if mat_name in ("black_plastic", "black_chrome", "front_wing_doubleside", "black_mate"):
        return (0.375, 0.125)  # UV_SATIN_BLK center
    return (0.375, 0.375)


def _classify_raw_island(obj_name, mat_name, pts_raw, n_faces):
    """Classify every mesh island of bike_cb750f.glb into:
      (assembly, sub_bucket) where:
        assembly in {"DELETE", "CHASSIS", "FORK", "WHEEL_F", "WHEEL_R"}
        sub_bucket determines material role & UV treatment!
    """
    if obj_name in DELETE_OBJS:
        return ("DELETE", None)

    XC = spec.RAW_XC
    FA = spec.RAW_FRONT_AXLE
    RA = spec.RAW_REAR_AXLE
    bmin = pts_raw.min(axis=0)
    bmax = pts_raw.max(axis=0)
    ctr = 0.5 * (bmin + bmax)
    xr_min, xr_max = bmin[0] - XC, bmax[0] - XC
    cxr, cy, cz = ctr[0] - XC, ctr[1], ctr[2]

    # 1. Centerstand & kickstand (under engine, y in [0.12, 0.32], z < 0.275) -> DELETE!
    if bmin[1] > 0.12 and bmax[1] < 0.32 and bmax[2] < 0.275:
        return ("DELETE", None)

    # 2. 4-into-1 Exhaust headers, collector & right-side muffler in Object_21 -> DELETE!
    if obj_name == "Object_21":
        # 4 front header tubes
        if n_faces >= 250 and bmin[1] < -0.25 and bmax[1] < 0.12 and bmin[2] < 0.26 and bmax[2] > 0.55:
            return ("DELETE", None)
        # 4-to-1 collector pipes under right frame rail
        if bmin[1] > 0.06 and bmax[1] < 0.24 and bmin[2] > 0.18 and bmax[2] < 0.30 and xr_max < -0.02:
            return ("DELETE", None)
        # Single asymmetric right muffler cone
        if bmin[1] > 0.20 and bmax[1] > 0.80 and bmax[2] < 0.35 and xr_max < -0.09:
            return ("DELETE", None)

    # 3. Inner 2 carb tops in Object_10 (keep outer 2 -> twin 32mm CV carbs for 395cc parallel-twin!)
    if obj_name == "Object_10" and 45 <= n_faces <= 60 and -0.06 < bmin[1] and bmax[1] < 0.02 and 0.61 < bmin[2]:
        if abs(cxr) < 0.065:
            return ("DELETE", None)

    # 4. Inner 2 black carb intake rubbers in Object_5 -> DELETE!
    if obj_name == "Object_5" and 70 <= n_faces <= 90 and -0.03 < bmin[1] and bmax[1] < 0.24 and 0.50 < bmin[2] < 0.61:
        if abs(cxr) < 0.065:
            return ("DELETE", None)

    # 5. Painted Front Fender (Object_11) vs underside (Object_12)
    if obj_name == "Object_11":
        return ("FORK", "FORK_PAINT")
    if obj_name == "Object_12":
        return ("FORK", "FORK_METAL")

    # 6. Mirrors & Gauges -> FORK (also extracted for cockpit!)
    if obj_name == "Object_18":
        return ("FORK", "FORK_CHROME")
    if obj_name == "Object_20":
        return ("FORK", "FORK_METAL")

    # 7. Tank & Ducktail (Object_6) -> CHASSIS_PAINT!
    if obj_name == "Object_6":
        if bmax[1] < 0.25:
            return ("CHASSIS", "PAINT_TANK")
        return ("CHASSIS", "PAINT_TAIL")

    # 8. Taillight (Object_9) -> CHASSIS_TAILLIGHT
    if obj_name == "Object_9":
        return ("CHASSIS", "TAILLIGHT")

    # 9. Sculpted Left & Right Side Covers in Object_22 -> promote to CHASSIS_PAINT ('CB 400' / '#40')!
    if obj_name == "Object_22" and 36 <= n_faces <= 54 and bmin[1] > 0.17 and bmax[1] < 0.52 and bmin[2] > 0.52 and bmax[2] < 0.76 and abs(cxr) > 0.095:
        return ("CHASSIS", "PAINT_SIDE")

    # 10. Tires -> WHEEL_F / WHEEL_R
    if obj_name == "Object_24":
        return ("WHEEL_F", "WHEEL") if cy < 0.0 else ("WHEEL_R", "WHEEL")

    # 11. Brake discs -> WHEEL_F (will be mirrored for dual front!) / WHEEL_R
    if obj_name == "Object_8":
        return ("WHEEL_F", "DISC_F") if cy < 0.0 else ("WHEEL_R", "WHEEL")

    # 12. Headlight lens & turn signals (Object_13)
    if obj_name == "Object_13":
        if cy > 0.0:
            return ("CHASSIS", "ENGINE")  # rear amber turn signals
        # Front: islands with 60 faces at y=[-0.62, -0.53], z=[0.86, 1.05] are the round halogen headlight lens!
        if 45 <= n_faces <= 80 and cz > 0.88:
            return ("FORK", "HEADLIGHT")
        return ("FORK", "FORK_METAL")  # front amber turn signals + gauge warning lights

    # 13. Fork lowers (Object_2) vs rear shock alloy caps
    if obj_name == "Object_2":
        return ("FORK", "FORK_METAL") if cy < 0.0 else ("CHASSIS", "CHROME")

    # 14. Seat & handlebar grips & footpeg rubbers (Object_23)
    if obj_name == "Object_23":
        if cy < 0.0 and cz > 0.85:
            return ("FORK", "FORK_METAL")  # handlebar rubber grips
        return ("CHASSIS", "SEAT")

    # 15. Un-steered geometric check for WHEEL_F, WHEEL_R, wire spokes & FORK!
    pts_u = np.array([list(spec.M_RAW_UNSTEER @ Vector(p.tolist())) for p in pts_raw], dtype=np.float64)
    u_min = pts_u.min(axis=0)
    u_max = pts_u.max(axis=0)
    p_u = 0.5 * (u_min + u_max)
    u_xr_max = max(abs(u_min[0] - XC), abs(u_max[0] - XC))

    r_f_all = np.hypot(pts_u[:, 1] - FA.y, pts_u[:, 2] - FA.z)
    if r_f_all.max() < 0.295 and u_xr_max < 0.095 and u_max[1] < -0.44:
        # Front brake caliper in Object_22 (sits on left side behind fork lower: r in [0.07..0.18]) -> FORK (mirrored!)
        if obj_name == "Object_22" and (p_u[0] - XC) > 0.035 and r_f_all.max() > 0.085:
            return ("FORK", "CALIPER_F")
        # Front wire spokes + spoke nipples + old wire-spoke inner rim bands in Object_21 -> DELETE!
        # (We replace the entire interior wheel structure with crisp 5-twin-spoke Reverse-Comstar alloys!)
        if obj_name == "Object_21":
            # Delete wire spokes & nipples (r_max > 0.095 inside wheel!)
            if r_f_all.max() > 0.095:
                return ("DELETE", None)
        return ("WHEEL_F", "WHEEL")

    r_r_all = np.hypot(pts_raw[:, 1] - RA.y, pts_raw[:, 2] - RA.z)
    if r_r_all.max() < 0.295 and max(abs(xr_min), abs(xr_max)) < 0.105 and bmin[1] > 0.38:
        # Exclude rear shocks (z > 0.56) and rear brake caliper (Object_22 on right side x < -0.07, z > 0.36)
        if bmax[2] > 0.56 and abs(cxr) > 0.07:
            return ("CHASSIS", "CHROME" if obj_name in ("Object_21", "Object_10") else "ENGINE")
        if obj_name == "Object_22" and xr_min < -0.07 and bmax[2] > 0.40:
            return ("CHASSIS", "ENGINE")  # rear brake caliper stays static on swingarm!
        # Delete rear wire spokes & nipples in Object_21 (keep inner hub r <= 0.095 and sprocket in Object_22!)
        if obj_name == "Object_21" and r_r_all.max() > 0.095:
            return ("DELETE", None)
        return ("WHEEL_R", "WHEEL")

    # 16. Steering assembly (FORK) vs CHASSIS
    is_fork = False
    if cy < -0.375:
        is_fork = True
    elif cz > 0.94 and cy < -0.02:
        # Keep tank fuel filler cap (Object_21 at |x| < 0.055, y=[-0.32,-0.18], z=[0.95,1.00]) on CHASSIS!
        if not (abs(cxr) < 0.055 and -0.32 < cy < -0.18 and 0.95 < cz < 1.00):
            is_fork = True
    elif p_u[2] > 0.94 and p_u[1] < -0.15 and abs(p_u[0] - XC) > 0.12:
        is_fork = True
    elif cy < -0.05 and cz > 0.85 and cxr > 0.14:
        is_fork = True

    if is_fork:
        if mat_name in ("chrome", "tex_chrome", "mirrors"):
            return ("FORK", "FORK_CHROME")
        return ("FORK", "FORK_METAL")

    # 17. Remaining static CHASSIS parts sorted cleanly by surface finish!
    if mat_name in ("chrome", "tex_chrome"):
        return ("CHASSIS", "CHROME")
    if mat_name in ("black_plastic", "black_chrome", "black_mate"):
        # Frame tubes, rear mudguard, airbox -> satin/matte chassis
        if bmin[1] > 0.62 and bmax[2] < 0.78:
            return ("CHASSIS", "SEAT")
        return ("CHASSIS", "ENGINE")
    return ("CHASSIS", "ENGINE")


def _compute_paint_uv(sub_bucket, p_os, n_os):
    """Compute 100% NON-MIRRORED side UVs for 1984 CB400N tank, side covers, ducktail & front fender!
    Both left (+X) and right (-X) flanks read LEFT-TO-RIGHT (FORWARD) when viewed from outside!
    """
    x, y, z = p_os
    nx, ny, nz = n_os

    if sub_bucket == "PAINT_TANK":
        # Continuous smooth side projection (ZERO UV seam jump across upper tank shoulder!)
        # Tank normalized bounds: z in [-0.155, +0.385], y in [0.735, 0.960]
        tz = spec.clamp((z - (-0.155)) / 0.540, 0.0, 1.0)
        ty = spec.clamp((y - 0.735) / 0.225, 0.0, 1.0)
        tu = (1.0 - tz) if x >= 0.0 else tz
        return (0.04 + 0.92 * tu, 0.50 + 0.49 * ty)

    if sub_bucket == "PAINT_SIDE":
        # Sculpted side covers: z in [-0.485, -0.175], y in [0.525, 0.740]
        tz = spec.clamp((z - (-0.485)) / 0.310, 0.0, 1.0)
        ty = spec.clamp((y - 0.525) / 0.215, 0.0, 1.0)
        tu = (1.0 - tz) if x >= 0.0 else tz
        return (0.02 + 0.46 * tu, 0.02 + 0.46 * ty)

    if sub_bucket == "PAINT_TAIL":
        # Ducktail rear cowl: x in [-0.14, +0.14], z in [-0.99, -0.71]
        # Maps to quadrant BR [0.50..1.00, 0.00..0.50] with centerline stripes along u=0.75!
        tx = spec.clamp(0.5 + x / 0.28, 0.0, 1.0)
        tz = spec.clamp((z - (-0.99)) / 0.30, 0.0, 1.0)
        return (0.52 + 0.46 * tx, 0.02 + 0.46 * tz)

    if sub_bucket == "FORK_PAINT":
        # Painted front fender: x in [-0.075, +0.075], z in [0.42, 0.94]
        tx = spec.clamp(0.5 + x / 0.16, 0.0, 1.0)
        tz = spec.clamp((z - 0.42) / 0.54, 0.0, 1.0)
        return (0.52 + 0.46 * tx, 0.02 + 0.46 * tz)

    return (0.75, 0.25)


def _add_comstar_wheel_center(bm, uv, axle_os, rim_r, width, is_front=True):
    """Build museum-grade 1984 Honda CB400N 5-Twin-Spoke Reverse-Comstar Alloy Wheel Center + Stepped Rim!
    - 48-seg machined aluminum stepped outer rim channel seated cleanly into the AAA Sketchfab tire bead
    - 5 curved twin-plate Reverse-Comstar spokes (recessed satin-black anodized inner channel flanked by
      raised brushed-silver machined aluminum flanges!)
    - 20 stainless perimeter rivets (4 per spoke!) + central machined 5-bolt hub!
    """
    cx, cy, cz = axle_os
    hw = width * 0.5
    n_seg = 48

    def _lathe(prof, uv_r):
        rings = []
        for xl, r in prof:
            ring = []
            for i in range(n_seg):
                a = 2.0 * math.pi * i / n_seg
                ring.append(bm.verts.new(spec.to_bl((cx + xl, cy + r * math.sin(a), cz + r * math.cos(a)))))
            rings.append(ring)
        u0, v0, u1, v1 = uv_r
        for p in range(len(rings) - 1):
            t0, t1 = p / float(len(rings) - 1), (p + 1) / float(len(rings) - 1)
            for i in range(n_seg):
                j = (i + 1) % n_seg
                f = bm.faces.new((rings[p][i], rings[p][j], rings[p + 1][j], rings[p + 1][i]))
                for idx_l, lp in enumerate(f.loops):
                    lp[uv].uv = spec.uv_box(u0, v0, u1, v1, i / float(n_seg), t0 if idx_l in (0, 1) else t1)

    # 1. Stepped Brushed-Aluminum Comstar Outer Rim Barrel (cleanly seats inside Sketchfab tire bead!)
    rim_prof = [
        (-hw * 0.86, rim_r + 0.004),
        (-hw * 0.90, rim_r - 0.003),
        (-hw * 0.78, rim_r - 0.017),
        (-hw * 0.30, rim_r - 0.025),
        ( hw * 0.30, rim_r - 0.025),
        ( hw * 0.78, rim_r - 0.017),
        ( hw * 0.90, rim_r - 0.003),
        ( hw * 0.86, rim_r + 0.004),
    ]
    _lathe(rim_prof, UV_BRUSHED_ALU)

    # 2. Inner Satin-Black Anodized Rim Drop-Center Ring (contrast accent of Reverse Comstar!)
    blk_prof = [
        (-hw * 0.34, rim_r - 0.023),
        (-hw * 0.28, rim_r - 0.032),
        ( hw * 0.28, rim_r - 0.032),
        ( hw * 0.34, rim_r - 0.023),
    ]
    _lathe(blk_prof, UV_SATIN_BLK)

    # 3. Machined Aluminum Central Hub Flange & Axle Boss
    hub_r = 0.070 if is_front else 0.088
    spec.add_cylinder_x(bm, uv, (cx, cy, cz), hub_r, width * 0.92, segs=32, uv_rect=UV_BRUSHED_ALU)
    spec.add_cylinder_x(bm, uv, (cx, cy, cz), hub_r + 0.014, width * 0.42, segs=32, uv_rect=UV_BRUSHED_ALU)
    spec.add_cylinder_x(bm, uv, (cx, cy, cz), 0.020, width * 1.48, segs=20, uv_rect=UV_CHROME)

    # 4. Iconic 1984 5-Twin-Spoke Reverse-Comstar Stamped Alloy Blades!
    # True flat-beveled Reverse-Comstar geometry: wide anodized-black center spoke blade framed by
    # twin raised machined-silver stamped flanges + 2 stainless rim rivets & hub bolt per side!
    def _add_comstar_plate(r0, r1, w0, w1, x_in, x_out, thick, ang_c, sweep_rad, uv_r):
        # 5 radial stations along spoke for crisp Boomerang curve with low, clean polycount!
        n_st = 5
        rings = []
        for s in range(n_st):
            t = s / float(n_st - 1)
            rr = r0 + (r1 - r0) * t
            ang = ang_c + sweep_rad * math.sin(t * math.pi)
            hw_s = 0.5 * (w0 * (1.0 - t) + w1 * t)
            xc = x_in * (1.0 - t) + x_out * t
            ht = thick * 0.5
            # Tangential unit vector in YZ plane
            ry, rz = math.sin(ang), math.cos(ang)
            ty, tz = math.cos(ang), -math.sin(ang)
            ring = [
                bm.verts.new(spec.to_bl((cx + xc - ht, cy + rr * ry - hw_s * ty, cz + rr * rz - hw_s * tz))),
                bm.verts.new(spec.to_bl((cx + xc + ht, cy + rr * ry - hw_s * ty, cz + rr * rz - hw_s * tz))),
                bm.verts.new(spec.to_bl((cx + xc + ht, cy + rr * ry + hw_s * ty, cz + rr * rz + hw_s * tz))),
                bm.verts.new(spec.to_bl((cx + xc - ht, cy + rr * ry + hw_s * ty, cz + rr * rz + hw_s * tz))),
            ]
            rings.append(ring)
        u0, v0, u1, v1 = uv_r
        for s in range(n_st - 1):
            t0, t1 = s / float(n_st - 1), (s + 1) / float(n_st - 1)
            for k4 in range(4):
                kn = (k4 + 1) % 4
                f = bm.faces.new((rings[s][k4], rings[s][kn], rings[s + 1][kn], rings[s + 1][k4]))
                for idx_l, lp in enumerate(f.loops):
                    lp[uv].uv = spec.uv_box(u0, v0, u1, v1, k4 / 4.0, t0 if idx_l in (0, 1) else t1)
        for cap_r in (rings[0], list(reversed(rings[-1]))):
            f = bm.faces.new(cap_r)
            for lp in f.loops:
                lp[uv].uv = spec.uv_box(u0, v0, u1, v1, 0.5, 0.5)

    r_in = hub_r - 0.004
    r_out = rim_r - 0.019
    for k in range(5):
        a0 = k * (2.0 * math.pi / 5.0)
        for side in (-1.0, 1.0):
            # Central recessed satin-black anodized Reverse-Comstar channel web!
            _add_comstar_plate(r_in, r_out, 0.044, 0.036, side * width * 0.14, side * width * 0.08, 0.009, a0, 0.085, UV_SATIN_BLK)
            # Twin raised brushed-silver machined outer spoke flanges (creating unmistakable 5-twin-spoke look!)
            for d_a in (-0.115, 0.115):
                _add_comstar_plate(r_in, r_out, 0.011, 0.009, side * width * 0.22, side * width * 0.14, 0.008, a0 + d_a, 0.085, UV_BRUSHED_ALU)

            # Twin stainless steel perimeter rivets at rim flange + hub mounting bolt
            for r_da in (-0.082, 0.082):
                ra = a0 + r_da
                rv_r = r_out - 0.008
                spec.add_cylinder_x(
                    bm, uv,
                    (cx + side * width * 0.18, cy + rv_r * math.sin(ra), cz + rv_r * math.cos(ra)),
                    0.0075, 0.011, segs=10, uv_rect=UV_CHROME,
                )
            hb_r = hub_r + 0.003
            spec.add_cylinder_x(
                bm, uv,
                (cx + side * width * 0.25, cy + hb_r * math.sin(a0), cz + hb_r * math.cos(a0)),
                0.0068, 0.011, segs=10, uv_rect=UV_CHROME,
            )


def _add_2into2_cb400n_exhausts(bm_chrome, uv_c, bm_dark, uv_d):
    """Build authentic symmetrical 1984 Honda CB400N 2-into-2 chrome headers & upswept megaphones!
    Sweeps cleanly out of the twin front exhaust ports, hugs BOTH lower frame rails inside the footpegs,
    and flares into symmetrical conical upswept chrome megaphones parallel to the ducktail line!
    """
    for side in (1.0, -1.0):
        # 1. Finned chrome exhaust port flange collar at front of cylinder head (parallel-twin spacing +-0.078m!)
        spec.add_tube(
            bm_chrome, uv_c,
            [(side * 0.078, 0.592, 0.238), (side * 0.078, 0.580, 0.278)],
            [0.032, 0.029], segs=24, uv_rect=UV_CHROME,
        )
        # 2. Sweeping 38mm chrome header pipe (cylinder port -> lower cradle -> beneath footpeg!)
        hdr_pts = [
            (side * 0.078, 0.582, 0.268),
            (side * 0.088, 0.545, 0.322),
            (side * 0.102, 0.455, 0.342),
            (side * 0.118, 0.340, 0.305),
            (side * 0.132, 0.258, 0.210),
            (side * 0.145, 0.238, 0.055),
            (side * 0.155, 0.242, -0.145),
            (side * 0.165, 0.256, -0.255),
        ]
        spec.add_tube(bm_chrome, uv_c, hdr_pts, 0.0195, segs=24, uv_rect=UV_CHROME, cap_start=True, cap_end=False)

        # 3. Chrome exhaust clamp collar at header-to-megaphone joint
        spec.add_tube(
            bm_chrome, uv_c,
            [(side * 0.164, 0.254, -0.240), (side * 0.168, 0.262, -0.278)],
            0.0245, segs=24, uv_rect=UV_CHROME,
        )

        # 4. Iconic 1984 CB400N Upswept Conical Chrome Megaphone (angled +11 deg up, clearing rear axle & shocks!)
        mega_pts = [
            (side * 0.167, 0.260, -0.265),
            (side * 0.180, 0.282, -0.385),
            (side * 0.192, 0.312, -0.530),
            (side * 0.198, 0.346, -0.710),
            (side * 0.200, 0.376, -0.875),
            (side * 0.198, 0.388, -0.920),
            (side * 0.196, 0.391, -0.935),
        ]
        mega_rads = [0.0215, 0.032, 0.044, 0.053, 0.055, 0.048, 0.032]
        spec.add_tube(bm_chrome, uv_c, mega_pts, mega_rads, segs=28, uv_rect=UV_CHROME, cap_start=True, cap_end=True)

        # 5. Recessed dark baffled tailpipe exit ring inside megaphone tip!
        spec.add_tube(
            bm_dark, uv_d,
            [(side * 0.197, 0.387, -0.916), (side * 0.195, 0.392, -0.941)],
            [0.024, 0.021], segs=20, uv_rect=UV_SATIN_BLK, cap_start=True, cap_end=True,
        )

        # 6. Chrome rear megaphone hanger bracket up to passenger-peg frame triangle!
        spec.add_tube(
            bm_chrome, uv_c,
            [(side * 0.178, 0.345, -0.560), (side * 0.148, 0.455, -0.495)],
            0.0085, segs=12, uv_rect=UV_CHROME,
        )


def _add_engine_medallions_and_plate(bm_eng, uv_e):
    """Seal removed 'hondaside' crankcase pockets with brushed-aluminum 'MURASAMA' medallions
    and mount the vintage German motorcycle plate 'K CB 400' beneath the ruby taillight!"""
    # 1. Left & Right machined aluminum stator/clutch cover caps (exact coords of deleted Object_16!)
    # Raw Object_16 centers: Left x_raw=+0.254 (+0.215 rel), Right x_raw=-0.168 (-0.207 rel), y=-0.09, z=0.403
    for side, raw_x in ((1.0, spec.RAW_XC + 0.198), (-1.0, spec.RAW_XC - 0.198)):
        p_bl = spec.M_RAW_TO_BL @ Vector((raw_x, -0.091, 0.403))
        p_os = spec.from_bl(p_bl)
        spec.add_cylinder_x(
            bm_eng, uv_e, p_os, 0.064, 0.016, segs=28,
            uv_rect=UV_BRUSHED_ALU, cap_uv_rect=UV_MEDALLION,
        )

    # 2. Vintage Rear License Plate 'K CB 400' mounted cleanly on OUTSIDE back face of rear mudguard!
    # Rear mudguard outer back surface reaches z=-1.028 at y=0.625, tilted 18 deg back!
    w_p, h_p, th_p = 0.175, 0.145, 0.006
    tilt = math.radians(18.0)
    cx, cy, cz = 0.0, 0.622, -1.032
    spec.add_box(bm_eng, uv_e, (cx, cy, cz + 0.005), (w_p + 0.008, h_p + 0.008, th_p), rot_deg=(-18.0, 0, 0), bevel=0.002, uv_rect=UV_SATIN_BLK)
    hw, hh = w_p * 0.5, h_p * 0.5
    corners = [
        ( hw, -hh, 0.0, 0.0, 0.0),
        (-hw, -hh, 0.0, 1.0, 0.0),
        (-hw,  hh, 0.0, 1.0, 1.0),
        ( hw,  hh, 0.0, 0.0, 1.0),
    ]
    vs = []
    for px, py, pz, tu, tv in corners:
        y1 = py * math.cos(tilt)
        z1 = py * math.sin(tilt) - 0.004
        vs.append((bm_eng.verts.new(spec.to_bl((cx + px, cy + y1, cz + z1))), tu, tv))
    f = bm_eng.faces.new((vs[0][0], vs[3][0], vs[2][0], vs[1][0]))
    bm_eng.normal_update()
    if f.normal.y > 0.0:
        bmesh.ops.reverse_faces(bm_eng, faces=[f])
    u0, v0, u1, v1 = UV_PLATE
    uv_map = {v: spec.uv_box(u0, v0, u1, v1, tu, tv) for v, tu, tv in vs}
    for lp in f.loops:
        lp[uv_e].uv = uv_map[lp.vert]


def _copy_island_to_bm(src_comp, src_uv, dst_bm, dst_uv, xf_mat, mat_name, paint_bucket=None, mirror_x=False):
    """Copy a raw GLB face island into a target bmesh with exact transform, UV remap & optional X-mirror."""
    vmap = {}
    vs = list({v for f in src_comp for v in f.verts})
    for v in vs:
        co = xf_mat @ v.co
        if mirror_x:
            co = Vector((-co.x, co.y, co.z))
        vmap[v] = dst_bm.verts.new(co)

    for cf in src_comp:
        verts = [vmap[v] for v in cf.verts]
        if mirror_x:
            verts = list(reversed(verts))
        try:
            nf = dst_bm.faces.new(verts)
        except ValueError:
            continue
        if paint_bucket:
            nf.normal_update()
            n_os = spec.from_bl(nf.normal)
            for lp in nf.loops:
                p_os = spec.from_bl(lp.vert.co)
                lp[dst_uv].uv = _compute_paint_uv(paint_bucket, p_os, n_os)
        else:
            src_loops = list(reversed(cf.loops)) if mirror_x else list(cf.loops)
            for dlp, slp in zip(nf.loops, src_loops):
                if src_uv:
                    u, v = slp[src_uv].uv.x, slp[src_uv].uv.y
                else:
                    u, v = 0.5, 0.5
                dlp[dst_uv].uv = _remap_uv(u, v, mat_name)


def _finalize(bm, name, mat, tex, os_name=None, rolle=None, licht=None, cockpit_hide=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = spec.link_obj(name, me, mat=mat, smooth=True)
    return spec.tag_obj(
        obj, tex, name=os_name or name, gruppe="auto",
        rolle=rolle, licht=licht, cockpit_hide=cockpit_hide,
    )


def build_motorcycle(mats):
    """Import & convert bike_cb750f.glb into AAA 1984 Murasama CB400N Euro-Spec!
    Returns list of cleanly partitioned Blender Mesh objects ready for OmegaSim export & Cycles render.
    """
    # Track existing objects so we only process newly imported GLB objects
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=spec.BIKE_GLB)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]

    # Target bmeshes matching OmegaSim material & animation roles!
    names_meta = {
        "CB400_Chassis_Paint":            (mats["paint"], TEX_PAINT, "karosserie",       None,    False),
        "CB400_Chassis_Chrome":           (mats["chrome"], TEX_METAL, "anbau",           None,    False),
        "CB400_Chassis_Engine":           (mats["metal"], TEX_METAL, "anbau",            None,    False),
        "CB400_Chassis_Seat":             (mats["matte"], TEX_METAL, "anbau",            None,    False),
        "CB400_Taillight":                (mats["metal"], TEX_METAL, "ruecklicht",       "rueck", False),
        "CB400_FrontFork_Paint":          (mats["paint"], TEX_PAINT, "karosserie",       None,    False),
        "CB400_FrontFork_Chrome":         (mats["chrome"], TEX_METAL, "anbau",           None,    True),
        "CB400_FrontFork_Metal":          (mats["metal"], TEX_METAL, "anbau",            None,    True),
        "CB400_FrontFork_Headlight":      (mats["metal"], TEX_METAL, "scheinwerfer",     "front", False),
        "CB400_FrontFork_HeadlightGlass": (mats["glass"], TEX_GLASS, "scheinwerferglas", None,    False),
        "CB400_Wheel_F":                  (mats["wheel"], TEX_METAL, "anbau",            None,    False),
        "CB400_Wheel_R":                  (mats["wheel"], TEX_METAL, "anbau",            None,    False),
    }
    bms = {}
    uvs = {}
    for k in names_meta:
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        bms[k] = bm
        uvs[k] = uv

    # Separate every imported GLB mesh into islands and route cleanly!
    for obj in imported:
        if obj.type != "MESH":
            continue
        oname = obj.name
        mname = obj.data.materials[0].name if obj.data.materials and obj.data.materials[0] else "none"
        mw = obj.matrix_world
        src_bm = bmesh.new()
        src_bm.from_mesh(obj.data)
        bmesh.ops.transform(src_bm, matrix=mw, verts=src_bm.verts)
        src_uv = src_bm.loops.layers.uv.active
        src_bm.faces.ensure_lookup_table()

        vis = set()
        for f in src_bm.faces:
            if f.index in vis:
                continue
            st = [f]
            vis.add(f.index)
            comp = []
            while st:
                cur = st.pop()
                comp.append(cur)
                for v in cur.verts:
                    for lf in v.link_faces:
                        if lf.index not in vis:
                            vis.add(lf.index)
                            st.append(lf)

            vs = list({v for cf in comp for v in cf.verts})
            pts = np.array([[v.co.x, v.co.y, v.co.z] for v in vs], dtype=np.float64)
            asm, sub = _classify_raw_island(oname, mname, pts, len(comp))
            if asm == "DELETE":
                continue

            xf = (spec.M_RAW_TO_BL @ spec.M_RAW_UNSTEER) if asm in ("FORK", "WHEEL_F") else spec.M_RAW_TO_BL

            if asm == "WHEEL_F":
                _copy_island_to_bm(comp, src_uv, bms["CB400_Wheel_F"], uvs["CB400_Wheel_F"], xf, mname)
                if sub == "DISC_F":
                    # Mirror left front brake disc to right side -> TRUE 1984 CB400N DUAL FRONT DISCS!
                    _copy_island_to_bm(comp, src_uv, bms["CB400_Wheel_F"], uvs["CB400_Wheel_F"], xf, mname, mirror_x=True)
            elif asm == "WHEEL_R":
                _copy_island_to_bm(comp, src_uv, bms["CB400_Wheel_R"], uvs["CB400_Wheel_R"], xf, mname)
            elif asm == "FORK":
                if sub == "FORK_PAINT":
                    _copy_island_to_bm(comp, src_uv, bms["CB400_FrontFork_Paint"], uvs["CB400_FrontFork_Paint"], xf, mname, paint_bucket="FORK_PAINT")
                elif sub == "FORK_CHROME":
                    _copy_island_to_bm(comp, src_uv, bms["CB400_FrontFork_Chrome"], uvs["CB400_FrontFork_Chrome"], xf, mname)
                elif sub == "HEADLIGHT":
                    _copy_island_to_bm(comp, src_uv, bms["CB400_FrontFork_Headlight"], uvs["CB400_FrontFork_Headlight"], xf, mname)
                    # Add crisp clear curved outer headlight glass lens slightly forward (+3mm) of reflector!
                    xf_gl = Matrix.Translation((0.0, 0.004, 0.0)) @ xf
                    _copy_island_to_bm(comp, src_uv, bms["CB400_FrontFork_HeadlightGlass"], uvs["CB400_FrontFork_HeadlightGlass"], xf_gl, mname)
                elif sub == "CALIPER_F":
                    _copy_island_to_bm(comp, src_uv, bms["CB400_FrontFork_Metal"], uvs["CB400_FrontFork_Metal"], xf, mname)
                    # Mirror hydraulic brake caliper to right fork leg for dual front discs!
                    _copy_island_to_bm(comp, src_uv, bms["CB400_FrontFork_Metal"], uvs["CB400_FrontFork_Metal"], xf, mname, mirror_x=True)
                else:
                    _copy_island_to_bm(comp, src_uv, bms["CB400_FrontFork_Metal"], uvs["CB400_FrontFork_Metal"], xf, mname)
            elif asm == "CHASSIS":
                if sub in ("PAINT_TANK", "PAINT_SIDE", "PAINT_TAIL"):
                    _copy_island_to_bm(comp, src_uv, bms["CB400_Chassis_Paint"], uvs["CB400_Chassis_Paint"], xf, mname, paint_bucket=sub)
                elif sub == "TAILLIGHT":
                    _copy_island_to_bm(comp, src_uv, bms["CB400_Taillight"], uvs["CB400_Taillight"], xf, mname)
                elif sub == "CHROME":
                    _copy_island_to_bm(comp, src_uv, bms["CB400_Chassis_Chrome"], uvs["CB400_Chassis_Chrome"], xf, mname)
                elif sub == "SEAT":
                    _copy_island_to_bm(comp, src_uv, bms["CB400_Chassis_Seat"], uvs["CB400_Chassis_Seat"], xf, mname)
                else:
                    _copy_island_to_bm(comp, src_uv, bms["CB400_Chassis_Engine"], uvs["CB400_Chassis_Engine"], xf, mname)

        src_bm.free()

    # Clean up raw imported objects
    for obj in imported:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    # Add signature 1984 CB400N upgrades!
    # 1. Iconic 5-Twin-Spoke Reverse-Comstar Alloy Wheel Centers inside both Sketchfab tires!
    _add_comstar_wheel_center(
        bms["CB400_Wheel_F"], uvs["CB400_Wheel_F"],
        (0.0, spec.FRONT_R, spec.Z_FRONT_AXLE), spec.FRONT_RIM_R, spec.FRONT_W, is_front=True,
    )
    _add_comstar_wheel_center(
        bms["CB400_Wheel_R"], uvs["CB400_Wheel_R"],
        (0.0, spec.REAR_R, spec.Z_REAR_AXLE), spec.REAR_RIM_R, spec.REAR_W, is_front=False,
    )

    # 2. Symmetrical 2-into-2 Chrome Headers & Upswept Conical Chrome Megaphones!
    _add_2into2_cb400n_exhausts(
        bms["CB400_Chassis_Chrome"], uvs["CB400_Chassis_Chrome"],
        bms["CB400_Chassis_Seat"], uvs["CB400_Chassis_Seat"],
    )

    # 3. Machined Brushed-Aluminum 'MURASAMA' Engine Medallions + Vintage 'K CB 400' Plate!
    _add_engine_medallions_and_plate(bms["CB400_Chassis_Engine"], uvs["CB400_Chassis_Engine"])

    # Finalize all motorcycle objects!
    out_objs = []
    for k, (mat, tex, rolle, licht, ck_hide) in names_meta.items():
        if len(bms[k].faces) == 0:
            bms[k].free()
            continue
        out_objs.append(_finalize(bms[k], k, mat, tex, os_name=k, rolle=rolle, licht=licht, cockpit_hide=ck_hide))

    return out_objs
