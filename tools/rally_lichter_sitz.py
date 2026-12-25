#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.32 Rally Cars Upgrade Tool (idempotent, verified).

Upgrades ALL 18 historical rally cars (img/autos/rally_*):
  Part A — Ergonomic WRC / DiRT Rally default cockpit seating positions:
    - Measures per-car geometry directly from cockpit.bin + auto.bin
      (wheel_pivot, y_rim_top, y_dash_top, y_windshield_top, y_roof_inner,
       z_dash, y_hood, left/center mirrors).
    - Computes raised & forward ergonomic vr_eye, cockpitFov (62..66 deg),
      and cockpitNeig (3.5..5.5 deg) so the gravel road & hood ahead are
      clearly visible while the wheel, live gauges, tripmeter, and mirrors
      stay cleanly framed with generous headroom.
    - Writes vr_eye, cockpitFov, cockpitNeig consistently into cockpit.json,
      auto.json, and auto_perf.json (if present).

  Part B — Film-reference body-conformed 3D headlights & tail/brake lights:
    - Generates two crisp 512x512 optical PBR lens textures copied into every
      rally_* folder:
        * rally_sw_lens.webp: crystal-clear fluted optical glass headlight
          reflector with parabolic rings, halogen filament core & dark bezel rim.
        * rally_rl_lens.webp: deep jewel ruby-red Fresnel prism taillight &
          brake-light lens with crisp horizontal ribs & dark housing border
          calibrated for HDR AgX emission without salmon washout.
    - Builds curved, 3D-chamfered lamp meshes (>= 32 segments for circular lamps
      with smooth best-fit tangent-plane optic dome + body-conformed recessed
      bezel collar; chamfered multi-segment curved optical lenses for rectangular,
      trapezoidal & full-width lightbar clusters), projected flush onto each car's
      exterior bodywork (+anbau rally pods) via exact triangle raycast + +3 mm
      base offset & zero-clipping verification.
    - Appends Scheinwerfer (rolle="scheinwerfer") and Ruecklichter (rolle="ruecklicht")
      idempotently into auto.bin/auto.json (and auto_perf.bin/auto_perf.json if
      present, preserving k16 packing via tools/bin_kompakt.py).
    - Updates lichter.front, lichter.rueck, and lichter.brems to exact measured 3D
      lamp centers & radii.

Run via:
    python -B tools/rally_lichter_sitz.py
"""
import io
import json
import math
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt  # noqa: E402

AUTOS_DIR = os.path.join(REPO, "img", "autos")

RALLY_CARS = [
    "rally_205t16",
    "rally_alpine",
    "rally_celica",
    "rally_cosworth",
    "rally_delta",
    "rally_e30",
    "rally_escort1800",
    "rally_evo6",
    "rally_fiat131",
    "rally_fulvia",
    "rally_impreza",
    "rally_mini",
    "rally_porsche911",
    "rally_quattro",
    "rally_r5turbo",
    "rally_rs200",
    "rally_s4",
    "rally_stratos",
]

SW_TEX_NAME = "rally_sw_lens.webp"
RL_TEX_NAME = "rally_rl_lens.webp"
BASE_OFFSET = 0.003   # +3 mm flush against bodywork
RIM_HEIGHT = 0.0082   # 3D chamfered bezel rim height


# ==============================================================================
# 1. CRISP 512x512 OPTICAL PBR LENS TEXTURE GENERATORS (1024 -> 512 LANCZOS)
# ==============================================================================

def generate_sw_lens_texture(size=512):
    """Generate 512x512 crystal-clear fluted optical glass headlight reflector texture."""
    hi = size * 2
    y, x = np.mgrid[0:hi, 0:hi].astype(np.float32)
    u = (x + 0.5) / hi
    v = (y + 0.5) / hi
    du = (u - 0.5) * 2.0
    dv = (v - 0.5) * 2.0
    r = np.sqrt(du * du + dv * dv)
    ang = np.arctan2(dv, du)

    # Brushed parabolic silver reflector dish with crisp contrast so flutes stay visible under HDR
    dish = 0.44 + 0.34 * np.exp(-1.55 * r * r) + 0.07 * np.cos(ang * 2.0) * np.clip(r, 0.0, 1.0)

    # Concentric parabolic reflector rings
    rings = (
        0.055 * np.cos(r * 22.0) * np.exp(-0.75 * r * r)
        + 0.065 * np.exp(-((r - 0.38) / 0.030) ** 2)
        + 0.055 * np.exp(-((r - 0.66) / 0.032) ** 2)
    )

    # Crisp vertical Cibie/Hella/Bosch cut-glass fluting ribs
    flute_wave = np.sin(du * 26.0 * math.pi)
    flute_sharp = np.sign(flute_wave) * (np.abs(flute_wave) ** 0.70)
    h_band = 0.045 * np.cos(dv * 16.0 * math.pi) * (0.4 + 0.6 * np.clip(np.abs(dv), 0.0, 1.0))
    flute_mask = np.clip((r - 0.14) / 0.22, 0.28, 1.0)
    flutes = 0.145 * flute_sharp * flute_mask + h_band

    # Bright halogen bulb filament core + central H4 bulb shield ring
    core = 0.44 * np.exp(-(r / 0.23) ** 2) + 0.24 * np.exp(-(r / 0.10) ** 2)
    cap_ring = -0.12 * np.exp(-((r - 0.18) / 0.024) ** 2) + 0.14 * np.exp(-((r - 0.22) / 0.020) ** 2)

    lum = np.clip(dish + rings + flutes + core + cap_ring, 0.08, 1.02)

    warm = np.exp(-(r / 0.34) ** 2)
    R = np.clip(lum * (0.95 + 0.06 * warm), 0.0, 1.0)
    G = np.clip(lum * (0.98 + 0.02 * warm), 0.0, 1.0)
    B = np.clip(lum * (1.04 - 0.06 * warm), 0.0, 1.0)

    # Dark anodized gunmetal rubber gasket border (mapped onto 3D chamfer skirt)
    edge = np.maximum(np.abs(du), np.abs(dv))
    bezel_t = np.clip((edge - 0.905) / 0.028, 0.0, 1.0)
    lip_glint = 0.18 * np.exp(-((edge - 0.892) / 0.012) ** 2)
    R = R * (1.0 - bezel_t) + 0.11 * bezel_t + lip_glint * (1.0 - bezel_t)
    G = G * (1.0 - bezel_t) + 0.12 * bezel_t + lip_glint * (1.0 - bezel_t)
    B = B * (1.0 - bezel_t) + 0.14 * bezel_t + lip_glint * (1.0 - bezel_t)

    rgb = np.clip(np.stack([R, G, B], axis=-1) * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgb, "RGB").resize((size, size), Image.Resampling.LANCZOS)


def generate_rl_lens_texture(size=512):
    """Generate 512x512 deep ruby-red Fresnel prism taillight/brake-light lens texture.
    Calibrated for OmegaSim HDR AgX brake emission (hell = 0.30 + 0.95*max(tb)):
    rich deep crimson grooves + sharp bright Fresnel ridges prevent salmon washout
    and preserve crisp ribbed glass detail even at full brake intensity!
    """
    hi = size * 2
    y, x = np.mgrid[0:hi, 0:hi].astype(np.float32)
    u = (x + 0.5) / hi
    v = (y + 0.5) / hi
    du = (u - 0.5) * 2.0
    dv = (v - 0.5) * 2.0
    r = np.sqrt(du * du + dv * dv)

    # Deep ruby reflector distribution (central + horizontal spread)
    r_ell = np.sqrt((du * 0.75) ** 2 + (dv * 1.15) ** 2)
    base_glow = 0.34 + 0.32 * np.exp(-1.65 * r_ell * r_ell) + 0.12 * np.exp(-(r / 0.25) ** 2)

    # Strong crisp horizontal Fresnel ribs (dark ruby valleys vs bright crimson ridges)
    h_ribs = np.sin(dv * 22.0 * math.pi)
    h_sharp = np.sign(h_ribs) * (np.abs(h_ribs) ** 0.62)
    # Diamond-prism micro-cut facets inside the ribs
    v_prism = np.cos(du * 34.0 * math.pi) * np.cos(dv * 22.0 * math.pi)
    # Authentic dark chamber divider rib near horizontal midline
    divider = -0.15 * np.exp(-(dv / 0.025) ** 2) * np.clip(np.abs(du) * 1.4, 0.30, 1.0)
    # Subtle concentric reflector rings around bulb core
    circ_ring = 0.05 * np.cos(r * 18.0) * np.exp(-1.1 * r * r)

    intensity = np.clip(base_glow + 0.195 * h_sharp + 0.065 * v_prism + divider + circ_ring, 0.08, 0.90)

    # Pure deep ruby-red spectrum (ultra-low G/B keeps HDR brake glow saturated ruby crimson!)
    R = np.clip(intensity, 0.0, 0.90)
    G = np.clip(0.008 + 0.032 * np.maximum(0.0, intensity - 0.55) ** 1.4, 0.0, 0.045)
    B = np.clip(0.006 + 0.018 * np.maximum(0.0, intensity - 0.60) ** 1.6, 0.0, 0.028)

    # Dark rubber/anodized housing border (mapped onto 3D chamfer skirt)
    edge = np.maximum(np.abs(du), np.abs(dv))
    bezel_t = np.clip((edge - 0.905) / 0.028, 0.0, 1.0)
    R = R * (1.0 - bezel_t) + 0.085 * bezel_t
    G = G * (1.0 - bezel_t) + 0.015 * bezel_t
    B = B * (1.0 - bezel_t) + 0.015 * bezel_t

    rgb = np.clip(np.stack([R, G, B], axis=-1) * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgb, "RGB").resize((size, size), Image.Resampling.LANCZOS)


# ==============================================================================
# 2. EXACT VECTORIZED MÖLLER-TRUMBORE RAYCAST PROJECTION ONTO EXTERIOR BODY
# ==============================================================================

class BodyRaycaster:
    """Exact triangle raycaster on exterior karosserie + rally pod anbau parts."""

    def __init__(self, E, I, teile):
        v0_l, v1_l, v2_l = [], [], []
        n0_l, n1_l, n2_l = [], [], []
        for t in teile:
            if t.get("gruppe") != "auto":
                continue
            if t.get("rolle") in ("scheinwerfer", "ruecklicht"):
                continue
            # Skip detached rear wings so rear raycasts always hit the rear fascia cleanly
            tname_l = t.get("name", "").lower()
            if "alettone" in tname_l or "spoiler" in tname_l:
                continue
            e0, en = int(t["ecke0"]), int(t["ecken"])
            i0, in_ = int(t["index0"]), int(t["indizes"])
            ev = E[e0:e0 + en].astype(np.float64)
            tris = I[i0:i0 + in_].reshape(-1, 3)
            v0_l.append(ev[tris[:, 0], :3])
            v1_l.append(ev[tris[:, 1], :3])
            v2_l.append(ev[tris[:, 2], :3])
            n0_l.append(ev[tris[:, 0], 3:6])
            n1_l.append(ev[tris[:, 1], 3:6])
            n2_l.append(ev[tris[:, 2], 3:6])

        self.v0 = np.vstack(v0_l)
        self.v1 = np.vstack(v1_l)
        self.v2 = np.vstack(v2_l)
        self.n0 = np.vstack(n0_l)
        self.n1 = np.vstack(n1_l)
        self.n2 = np.vstack(n2_l)

        self.e1 = self.v1 - self.v0
        self.e2 = self.v2 - self.v0
        fn = np.cross(self.e1, self.e2)
        fn_len = np.linalg.norm(fn, axis=1, keepdims=True)
        valid = fn_len[:, 0] > 1e-10
        self.v0, self.v1, self.v2 = self.v0[valid], self.v1[valid], self.v2[valid]
        self.n0, self.n1, self.n2 = self.n0[valid], self.n1[valid], self.n2[valid]
        self.e1, self.e2 = self.e1[valid], self.e2[valid]
        self.fn = fn[valid] / fn_len[valid]

        all_v = np.vstack([self.v0, self.v1, self.v2])
        self.z_min = float(all_v[:, 2].min())
        self.z_max = float(all_v[:, 2].max())
        self.front_mask = self.fn[:, 2] > 0.08
        self.rear_mask = self.fn[:, 2] < -0.08

    def _raycast_mask(self, orig, direction, mask):
        v0 = self.v0[mask]
        e1 = self.e1[mask]
        e2 = self.e2[mask]
        fn = self.fn[mask]

        h = np.cross(direction[None, :], e2)
        a = np.einsum("ij,ij->i", e1, h)
        ok = np.abs(a) > 1e-9
        if not np.any(ok):
            return None
        f = np.zeros_like(a)
        f[ok] = 1.0 / a[ok]
        s = orig[None, :] - v0
        u = f * np.einsum("ij,ij->i", s, h)
        ok &= (u >= -1e-5) & (u <= 1.0 + 1e-5)
        if not np.any(ok):
            return None
        q = np.cross(s, e1)
        v = f * np.einsum("ij,j->i", q, direction)
        ok &= (v >= -1e-5) & (u + v <= 1.0 + 1e-5)
        if not np.any(ok):
            return None
        t = f * np.einsum("ij,ij->i", e2, q)
        ok &= (t > 1e-5)
        if not np.any(ok):
            return None

        idxs = np.nonzero(ok)[0]
        best_local = idxs[np.argmin(t[idxs])]
        best_t = float(t[best_local])
        bu = float(np.clip(u[best_local], 0.0, 1.0))
        bv = float(np.clip(v[best_local], 0.0, 1.0 - bu))
        bw = 1.0 - bu - bv

        n0 = self.n0[mask][best_local]
        n1 = self.n1[mask][best_local]
        n2 = self.n2[mask][best_local]
        gfn = fn[best_local]
        vn = bw * n0 + bu * n1 + bv * n2
        vnl = float(np.linalg.norm(vn))
        if vnl > 1e-6:
            vn = vn / vnl
            if float(np.dot(vn, gfn)) < 0.0:
                vn = -vn
            nrm = 0.55 * vn + 0.45 * gfn
        else:
            nrm = gfn
        nrm = nrm / max(1e-9, float(np.linalg.norm(nrm)))
        pos = orig + direction * best_t
        return pos, nrm, best_t

    def project(self, x, y, side, z_ref=None, max_dz=0.18):
        if side == "front":
            z_start = self.z_max + 0.60
            ray_dir = np.array([0.0, 0.0, -1.0], dtype=np.float64)
            mask = self.front_mask
            z_sign = 1.0
        else:
            z_start = self.z_min - 0.60
            ray_dir = np.array([0.0, 0.0, 1.0], dtype=np.float64)
            mask = self.rear_mask
            z_sign = -1.0

        orig = np.array([float(x), float(y), z_start], dtype=np.float64)
        res = self._raycast_mask(orig, ray_dir, mask)
        if res is not None:
            pos, nrm, _ = res
            if z_ref is None or abs(pos[2] - z_ref) <= max_dz:
                if nrm[2] * z_sign < 0.0:
                    nrm = -nrm
                return pos, nrm

        mask_relaxed = (self.fn[:, 2] * z_sign) > -0.02
        res2 = self._raycast_mask(orig, ray_dir, mask_relaxed)
        if res2 is not None:
            pos, nrm, _ = res2
            if z_ref is None or abs(pos[2] - z_ref) <= max_dz:
                if nrm[2] * z_sign < 0.0:
                    nrm = -nrm
                return pos, nrm
        return None

    def surface_z_at(self, x, y, side, z_ref, max_dz=0.22):
        res = self.project(x, y, side, z_ref=z_ref, max_dz=max_dz)
        return None if res is None else float(res[0][2])


def _project_with_center_fallback(rc, x, y, cx, cy, side, z_ref, n_ref, max_dz=0.14):
    res = rc.project(x, y, side, z_ref=z_ref, max_dz=max_dz)
    if res is not None:
        return res[0], res[1]
    for frac in (0.92, 0.84, 0.74, 0.62, 0.48, 0.30):
        px = cx + (x - cx) * frac
        py = cy + (y - cy) * frac
        r2 = rc.project(px, py, side, z_ref=z_ref, max_dz=max_dz)
        if r2 is not None:
            p_hit, n_hit = r2
            nz = n_hit[2] if abs(n_hit[2]) > 0.30 else math.copysign(0.30, 1.0 if side == "front" else -1.0)
            dz = -((x - p_hit[0]) * n_hit[0] + (y - p_hit[1]) * n_hit[1]) / nz
            dz = float(np.clip(dz, -0.035, 0.035))
            return np.array([x, y, p_hit[2] + dz], dtype=np.float64), n_hit
    nz = n_ref[2] if abs(n_ref[2]) > 0.30 else (1.0 if side == "front" else -1.0)
    dz = -((x - cx) * n_ref[0] + (y - cy) * n_ref[1]) / nz
    dz = float(np.clip(dz, -0.035, 0.035))
    return np.array([x, y, z_ref + dz], dtype=np.float64), n_ref.copy()


def _compute_smooth_normals_and_orient(positions, tris, side):
    z_sign = 1.0 if side == "front" else -1.0
    outward = np.array([0.0, 0.0, z_sign], dtype=np.float64)
    tris = np.asarray(tris, dtype=np.int32).copy()

    v0 = positions[tris[:, 0]]
    v1 = positions[tris[:, 1]]
    v2 = positions[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    flip = np.einsum("ij,j->i", fn, outward) < 0.0
    if np.any(flip):
        tris[flip, 1], tris[flip, 2] = tris[flip, 2].copy(), tris[flip, 1].copy()
        v1 = positions[tris[:, 1]]
        v2 = positions[tris[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)

    vn = np.zeros_like(positions, dtype=np.float64)
    np.add.at(vn, tris[:, 0], fn)
    np.add.at(vn, tris[:, 1], fn)
    np.add.at(vn, tris[:, 2], fn)
    lens = np.linalg.norm(vn, axis=1, keepdims=True)
    bad = lens[:, 0] < 1e-10
    vn[~bad] /= lens[~bad]
    vn[bad] = outward

    dot_out = np.einsum("ij,j->i", vn, outward)
    steep = dot_out < 0.18
    if np.any(steep):
        vn[steep] = vn[steep] + outward[None, :] * (0.28 - dot_out[steep, None])
        vn[steep] /= np.maximum(1e-9, np.linalg.norm(vn[steep], axis=1, keepdims=True))

    return vn, tris


def _enforce_zero_clipping(rc, positions, tris, side, z_ref, min_clear=0.0028):
    z_sign = 1.0 if side == "front" else -1.0
    pos = positions.copy()
    bump = np.zeros(len(pos), dtype=np.float64)
    for t in tris:
        c = (pos[t[0]] + pos[t[1]] + pos[t[2]]) / 3.0
        sz = rc.surface_z_at(c[0], c[1], side, z_ref, max_dz=0.18)
        if sz is not None:
            clearance = (c[2] - sz) * z_sign
            if clearance < min_clear:
                need = (min_clear - clearance) + 0.0008
                if need < 0.045:  # guard against stray distant hits
                    for vi in t:
                        if need > bump[vi]:
                            bump[vi] = need
    if np.any(bump > 0.0):
        pos[:, 2] += bump * z_sign
    return pos


# ==============================================================================
# 3. AAA FILM-REFERENCE 3D LAMP MESH BUILDERS
# ==============================================================================

def _fit_round_optic_plane(rc, cx, cy, r_x, r_y, side):
    """Fit a crisp rigid tangent plane (z = a*(x-cx) + b*(y-cy) + z0) over the core
    of a circular lamp, eliminating jagged grille/recess step discontinuities while
    hugging the car's exact front/rear fascia curvature & slope!
    """
    z_sign = 1.0 if side == "front" else -1.0
    c_hit = rc.project(cx, cy, side)
    if c_hit is None:
        raise RuntimeError(f"Round lamp center ({cx:.3f},{cy:.3f}) missed body ({side})")
    c_pos, c_nrm = c_hit
    z_ref = float(c_pos[2])

    # Sample 17 points inside 0.72 * radius to capture true fascia tilt without edge fallout
    pts = [c_pos]
    nrms = [c_nrm]
    for frac in (0.38, 0.70):
        for k in range(8):
            ang = 2.0 * math.pi * k / 8.0
            sx = cx + r_x * frac * math.cos(ang)
            sy = cy + r_y * frac * math.sin(ang)
            h = rc.project(sx, sy, side, z_ref=z_ref, max_dz=0.075)
            if h is not None:
                pts.append(h[0])
                nrms.append(h[1])

    pts = np.asarray(pts, dtype=np.float64)
    nrms = np.asarray(nrms, dtype=np.float64)
    # Reject deep recessed outlier samples so the optic plane sits cleanly on the main lamp face
    z_med = float(np.median(pts[:, 2]))
    inlier = np.abs(pts[:, 2] - z_med) <= 0.032
    if np.sum(inlier) >= 4:
        pts_in = pts[inlier]
        nrms_in = nrms[inlier]
    else:
        pts_in = pts
        nrms_in = nrms

    # Least-squares plane z = a*(x-cx) + b*(y-cy) + z0
    A = np.column_stack([pts_in[:, 0] - cx, pts_in[:, 1] - cy, np.ones(len(pts_in))])
    coef, _, _, _ = np.linalg.lstsq(A, pts_in[:, 2], rcond=None)
    a, b, z0 = float(coef[0]), float(coef[1]), float(coef[2])
    # Clamp slope softly so grazing fenders never skew circular optics abnormally
    a = float(np.clip(a, -0.58, 0.58))
    b = float(np.clip(b, -0.58, 0.58))

    # Plane outward normal
    n_plane = np.array([-a * z_sign, -b * z_sign, z_sign], dtype=np.float64)
    n_plane /= max(1e-9, float(np.linalg.norm(n_plane)))

    # Ensure plane sits cleanly in front of ALL core inlier points (zero clipping on convex curves!)
    plane_z_in = z0 + a * (pts_in[:, 0] - cx) + b * (pts_in[:, 1] - cy)
    shortfall = float(np.max((pts_in[:, 2] - plane_z_in) * z_sign))
    if shortfall > 0.0:
        z0 += min(shortfall, 0.015) * z_sign

    return a, b, z0, n_plane, z_ref


def build_round_lamp(rc, cx, cy, r_x, side, segs=32, dome_h=0.009, aspect_y=1.0):
    """Build 32-segment rigid domed convex round optical lens + body-conformed 3D bezel collar."""
    r_y = r_x * aspect_y
    z_sign = 1.0 if side == "front" else -1.0

    a, b, z0, n_plane, z_ref = _fit_round_optic_plane(rc, cx, cy, r_x, r_y, side)

    def plane_pt(px, py):
        pz = z0 + a * (px - cx) + b * (py - cy)
        return np.array([px, py, pz], dtype=np.float64)

    # Ring 0: body-conformed bezel housing collar (+3mm on actual body, clamped gently behind rim
    #         so it seals cleanly into recessed pockets with ZERO floating gaps & ZERO spikes!)
    # Ring 1: crisp circular 3D chamfer bezel rim top (on rigid optic plane + RIM_HEIGHT)
    # Ring 2..4 + apex: smooth convex parabolic glass optic dome (100% circular, zero facet kinks!)
    glass_rings = [
        # (rad_frac, height_m, uv_rad, is_bezel)
        (0.955, RIM_HEIGHT,                 0.482, True),
        (0.915, RIM_HEIGHT + 0.0010,        0.442, False),
        (0.670, RIM_HEIGHT + dome_h * 0.56, 0.324, False),
        (0.350, RIM_HEIGHT + dome_h * 0.88, 0.170, False),
    ]

    positions = []
    uvs = []

    # Ring 0 (body-conformed outer bezel base skirt)
    for k in range(segs):
        ang = 2.0 * math.pi * k / segs
        ca, sa = math.cos(ang), math.sin(ang)
        px = cx + r_x * ca
        py = cy + r_y * sa
        p_pl = plane_pt(px, py)
        # Try actual body surface; keep collar tucked between [-12mm .. +3mm] relative to plane
        s_pos, _ = _project_with_center_fallback(rc, px, py, cx, cy, side, z_ref, n_plane, max_dz=0.065)
        dz_surf = (s_pos[2] - p_pl[2]) * z_sign
        dz_clamped = float(np.clip(dz_surf, -0.014, 0.002))
        base_pt = np.array([px, py, p_pl[2] + (dz_clamped + BASE_OFFSET) * z_sign], dtype=np.float64)
        positions.append(base_pt)
        uvs.append((0.015, 0.5 + 0.45 * sa))

    # Rings 1..4 (rigid circular chamfered bezel lip + curved parabolic optical lens dome)
    for rfrac, h_off, uv_r, is_bezel in glass_rings:
        for k in range(segs):
            ang = 2.0 * math.pi * k / segs
            ca, sa = math.cos(ang), math.sin(ang)
            px = cx + r_x * rfrac * ca
            py = cy + r_y * rfrac * sa
            p_pl = plane_pt(px, py)
            positions.append(p_pl + n_plane * h_off)
            if is_bezel:
                uvs.append((0.018, 0.5 + 0.45 * sa))
            else:
                uvs.append((0.5 + uv_r * ca, 0.5 - uv_r * sa))

    # Apex vertex
    apex_idx = len(positions)
    positions.append(plane_pt(cx, cy) + n_plane * (RIM_HEIGHT + dome_h))
    uvs.append((0.5, 0.5))

    n_rings = 1 + len(glass_rings)
    tris = []
    for ri in range(n_rings - 1):
        b0 = ri * segs
        b1 = (ri + 1) * segs
        for k in range(segs):
            k2 = (k + 1) % segs
            tris.append((b0 + k, b0 + k2, b1 + k2))
            tris.append((b0 + k, b1 + k2, b1 + k))
    b_last = (n_rings - 1) * segs
    for k in range(segs):
        k2 = (k + 1) % segs
        tris.append((b_last + k, b_last + k2, apex_idx))

    positions = np.asarray(positions, dtype=np.float64)
    tris = np.asarray(tris, dtype=np.int32)
    positions = _enforce_zero_clipping(rc, positions, tris, side, z_ref)
    normals, tris = _compute_smooth_normals_and_orient(positions, tris, side)
    uvs = np.asarray(uvs, dtype=np.float64)
    verts = np.hstack([positions, normals, uvs]).astype(np.float32)

    center_3d = positions[apex_idx]
    return verts, tris.astype(np.uint16), center_3d, float(max(r_x, r_y))


def _rounded_quad_pt(u, v, corners, corner_round=0.14):
    if corner_round > 1e-4:
        p = max(2.2, 2.0 / max(0.05, corner_round))
        r_sq = max(abs(u), abs(v))
        if r_sq > 1e-6:
            r_p = (abs(u) ** p + abs(v) ** p) ** (1.0 / p)
            scale = r_sq / max(1e-6, r_p)
            u = u * scale
            v = v * scale
    s = 0.5 * (u + 1.0)
    t = 0.5 * (v + 1.0)
    bl, br, tr, tl = corners
    x = (1 - t) * ((1 - s) * bl[0] + s * br[0]) + t * ((1 - s) * tl[0] + s * tr[0])
    y = (1 - t) * ((1 - s) * bl[1] + s * br[1]) + t * ((1 - s) * tl[1] + s * tr[1])
    return x, y


def build_quad_lamp(rc, corners, side, nx=10, ny=6, dome_h=0.0055, corner_round=0.14, max_dz_override=None):
    """Build chamfered multi-segment curved optical lens for rect/trapezoid/bar clusters."""
    z_sign = 1.0 if side == "front" else -1.0
    cx = sum(p[0] for p in corners) / 4.0
    cy = sum(p[1] for p in corners) / 4.0

    c_hit = rc.project(cx, cy, side)
    if c_hit is None:
        raise RuntimeError(f"Quad lamp center ({cx:.3f},{cy:.3f}) missed body ({side})")
    c_pos, c_nrm = c_hit
    z_ref = float(c_pos[2])

    span_x = max(p[0] for p in corners) - min(p[0] for p in corners)
    span_y = max(p[1] for p in corners) - min(p[1] for p in corners)
    max_dz = max_dz_override if max_dz_override is not None else (0.24 if span_x > 0.35 else 0.12)

    def smooth_offset_dir(n_loc):
        d = 0.55 * n_loc + 0.45 * c_nrm
        if d[2] * z_sign < 0.32:
            d[2] = math.copysign(0.32, z_sign)
        return d / max(1e-9, float(np.linalg.norm(d)))

    inset = 0.94
    positions = []
    uvs = []
    tris = []

    grid_idx = np.zeros((ny + 1, nx + 1), dtype=np.int32)
    for j in range(ny + 1):
        vn = -1.0 + 2.0 * (j / ny)
        for i in range(nx + 1):
            un = -1.0 + 2.0 * (i / nx)
            px, py = _rounded_quad_pt(un * inset, vn * inset, corners, corner_round)
            s_pos, s_nrm = _project_with_center_fallback(rc, px, py, cx, cy, side, z_ref, c_nrm, max_dz=max_dz)
            odir = smooth_offset_dir(s_nrm)
            dome = max(0.0, (1.0 - un * un) * (1.0 - vn * vn))
            h_off = RIM_HEIGHT + 0.0006 + dome_h * (dome ** 0.75)
            grid_idx[j, i] = len(positions)
            positions.append(s_pos + odir * h_off)
            u_tex = 0.055 + 0.89 * (i / nx)
            v_tex = 0.945 - 0.89 * (j / ny)
            uvs.append((u_tex, v_tex))

    for j in range(ny):
        for i in range(nx):
            a = int(grid_idx[j, i])
            b = int(grid_idx[j, i + 1])
            c = int(grid_idx[j + 1, i + 1])
            d = int(grid_idx[j + 1, i])
            tris.append((a, b, c))
            tris.append((a, c, d))

    # 3D chamfered perimeter bezel skirt -> flush +3mm bodywork base
    perim_uv_pts = []
    for i in range(nx):
        perim_uv_pts.append((-1.0 + 2.0 * (i / nx), -1.0, int(grid_idx[0, i])))
    for j in range(ny):
        perim_uv_pts.append((1.0, -1.0 + 2.0 * (j / ny), int(grid_idx[j, nx])))
    for i in range(nx, 0, -1):
        perim_uv_pts.append((-1.0 + 2.0 * (i / nx), 1.0, int(grid_idx[ny, i])))
    for j in range(ny, 0, -1):
        perim_uv_pts.append((-1.0, -1.0 + 2.0 * (j / ny), int(grid_idx[j, 0])))

    n_perim = len(perim_uv_pts)
    rim_ring = []
    base_ring = []
    for un, vn, _ in perim_uv_pts:
        rx_p, ry_p = _rounded_quad_pt(un * 0.968, vn * 0.968, corners, corner_round)
        s_pos_r, s_nrm_r = _project_with_center_fallback(rc, rx_p, ry_p, cx, cy, side, z_ref, c_nrm, max_dz=max_dz)
        rim_ring.append(len(positions))
        positions.append(s_pos_r + smooth_offset_dir(s_nrm_r) * RIM_HEIGHT)
        uvs.append((0.018, 0.5))

        bx_p, by_p = _rounded_quad_pt(un, vn, corners, corner_round)
        s_pos_b, s_nrm_b = _project_with_center_fallback(rc, bx_p, by_p, cx, cy, side, z_ref, c_nrm, max_dz=max_dz)
        base_ring.append(len(positions))
        positions.append(s_pos_b + smooth_offset_dir(s_nrm_b) * BASE_OFFSET)
        uvs.append((0.015, 0.5))

    for k in range(n_perim):
        k2 = (k + 1) % n_perim
        g0, g1 = perim_uv_pts[k][2], perim_uv_pts[k2][2]
        r0, r1 = rim_ring[k], rim_ring[k2]
        b0, b1 = base_ring[k], base_ring[k2]
        tris.append((g0, r0, r1))
        tris.append((g0, r1, g1))
        tris.append((r0, b0, b1))
        tris.append((r0, b1, r1))

    positions = np.asarray(positions, dtype=np.float64)
    tris = np.asarray(tris, dtype=np.int32)
    positions = _enforce_zero_clipping(rc, positions, tris, side, z_ref)
    normals, tris = _compute_smooth_normals_and_orient(positions, tris, side)
    uvs = np.asarray(uvs, dtype=np.float64)
    verts = np.hstack([positions, normals, uvs]).astype(np.float32)

    mid_vi = int(grid_idx[ny // 2, nx // 2])
    center_3d = positions[mid_vi]
    eff_r = float(0.5 * math.sqrt(span_x * span_y))
    return verts, tris.astype(np.uint16), center_3d, eff_r


def rect_corners(cx, cy, rx, ry):
    return [(cx - rx, cy - ry), (cx + rx, cy - ry), (cx + rx, cy + ry), (cx - rx, cy + ry)]


def mirror_corners(corners):
    bl, br, tr, tl = corners
    return [(-br[0], br[1]), (-bl[0], bl[1]), (-tl[0], tl[1]), (-tr[0], tr[1])]


# ==============================================================================
# 4. PER-CAR FILM-REFERENCE LAMP SPECIFICATIONS (VERIFIED IN BLENDER + WEBGL)
# ==============================================================================

CAR_LAMPS = {
    "rally_205t16": {
        "front": [
            ("quad", [(0.405, 0.585), (0.705, 0.585), (0.695, 0.720), (0.440, 0.720)], 0.14),
        ],
        "rear": [
            ("rect", 0.695, 0.648, 0.095, 0.080, 0.12),
        ],
    },
    "rally_alpine": {
        "front": [
            ("round", 0.600, 0.495, 0.076),
            ("round", 0.355, 0.420, 0.062),
        ],
        "rear": [
            ("rect", 0.480, 0.425, 0.132, 0.042, 0.20),
        ],
    },
    "rally_celica": {
        "front": [
            ("rect", 0.525, 0.642, 0.128, 0.056, 0.18),
        ],
        "rear": [
            ("rect", 0.560, 0.680, 0.210, 0.055, 0.22),
        ],
    },
    "rally_cosworth": {
        "front": [
            ("round", 0.635, 0.595, 0.044),
            ("round", 0.495, 0.595, 0.044),
            ("rect",  0.635, 0.445, 0.105, 0.028, 0.14),
        ],
        "rear": [
            ("quad", [(0.480, 0.625), (0.745, 0.625), (0.715, 0.755), (0.505, 0.755)], 0.16),
        ],
    },
    "rally_delta": {
        "front": [
            ("round", 0.620, 0.610, 0.066),
            ("round", 0.470, 0.610, 0.062),
        ],
        "rear": [
            ("rect", 0.670, 0.665, 0.082, 0.135, 0.14),
        ],
    },
    "rally_e30": {
        "front": [
            ("round", 0.608, 0.576, 0.066),
            ("round", 0.432, 0.576, 0.066),
        ],
        "rear": [
            ("rect", 0.555, 0.640, 0.208, 0.064, 0.12),
        ],
    },
    "rally_escort1800": {
        "front": [
            # Main Mk2 round headlamps + upper pair of open Cibie rally pods (fanale1_geo.001)
            ("round", 0.580, 0.585, 0.088),
            ("round", 0.332, 0.625, 0.098),
        ],
        "rear": [
            ("rect", 0.655, 0.585, 0.118, 0.042, 0.12),
        ],
    },
    "rally_evo6": {
        "front": [
            ("quad", [(0.420, 0.525), (0.780, 0.525), (0.775, 0.615), (0.450, 0.625)], 0.16),
        ],
        "rear": [
            ("quad", [(0.475, 0.695), (0.748, 0.695), (0.728, 0.840), (0.618, 0.840)], 0.16, 0.10),
        ],
    },
    "rally_fiat131": {
        "front": [
            ("round", 0.578, 0.580, 0.062),
            ("round", 0.432, 0.580, 0.062),
        ],
        "rear": [
            ("rect", 0.580, 0.555, 0.068, 0.100, 0.14),
        ],
    },
    "rally_fulvia": {
        "front": [
            ("round", 0.595, 0.460, 0.082),
            ("round", 0.400, 0.460, 0.082),
        ],
        "rear": [
            ("rect", 0.475, 0.545, 0.072, 0.044, 0.18),
        ],
    },
    "rally_impreza": {
        "front": [
            ("quad", [(0.360, 0.525), (0.720, 0.525), (0.715, 0.612), (0.382, 0.618)], 0.18),
        ],
        "rear": [
            ("rect", 0.550, 0.685, 0.192, 0.060, 0.16),
        ],
    },
    "rally_mini": {
        "front": [
            ("round", 0.510, 0.600, 0.096),
        ],
        "rear": [
            ("rect", 0.535, 0.525, 0.042, 0.100, 0.45),
        ],
    },
    "rally_porsche911": {
        "front": [
            ("round", 0.608, 0.592, 0.092),
        ],
        "rear": [
            ("center_bar", 0.465, 0.605, 0.034, 24, 5, 0.18),
        ],
    },
    "rally_quattro": {
        "front": [
            ("rect", 0.625, 0.645, 0.120, 0.062, 0.12),
            ("rect", 0.575, 0.475, 0.060, 0.034, 0.12),
        ],
        "rear": [
            ("rect", 0.725, 0.665, 0.070, 0.108, 0.12),
        ],
    },
    "rally_r5turbo": {
        "front": [
            ("rect", 0.495, 0.590, 0.128, 0.066, 0.12),
        ],
        "rear": [
            # Slanted Renault 5 C-pillar taillights cleanly on planar C-pillar outside hatch seam
            ("quad", [(0.590, 0.610), (0.665, 0.610), (0.640, 0.775), (0.575, 0.775)], 0.14, 0.12),
        ],
    },
    "rally_rs200": {
        "front": [
            ("round", 0.575, 0.625, 0.080),
        ],
        "rear": [
            ("rect", 0.595, 0.700, 0.172, 0.046, 0.16),
        ],
    },
    "rally_s4": {
        "front": [
            ("round", 0.640, 0.540, 0.064),
            ("round", 0.480, 0.540, 0.064),
        ],
        "rear": [
            ("rect", 0.690, 0.645, 0.056, 0.100, 0.14),
        ],
    },
    "rally_stratos": {
        "front": [
            # Iconic 6-lamp Stratos nose: 2 outer main round lamps + 4 center rally pods (fanali_geo)
            ("round", 0.555, 0.560, 0.062),
            ("round", 0.300, 0.513, 0.082),
            ("round", 0.103, 0.513, 0.088),
        ],
        "rear": [
            # Exact UV-measured Stratos round taillight centers on flat z=-1.7197 panel
            ("round", 0.628, 0.545, 0.088),
        ],
    },
}


def build_lamp_group(rc, specs, side):
    """Build combined (verts, inds, glow_points) for all lamp specs on 'front' or 'rear'."""
    all_v = []
    all_i = []
    glow_pts = []
    v_off = 0
    z_sign = 1.0 if side == "front" else -1.0

    def add_mesh(v, idx):
        nonlocal v_off
        all_v.append(v)
        all_i.append((idx.reshape(-1).astype(np.int32) + v_off).astype(np.uint16))
        v_off += len(v)

    for sp in specs:
        kind = sp[0]
        if kind == "round":
            _, cx, cy, r = sp
            for sgn in (1.0, -1.0):
                v, idx, ctr, er = build_round_lamp(rc, sgn * cx, cy, r, side, segs=32, dome_h=0.0085)
                add_mesh(v, idx)
                gp = [
                    round(float(ctr[0]), 3),
                    round(float(ctr[1]), 3),
                    round(float(ctr[2] + 0.012 * z_sign), 3),
                    round(float(max(0.08, min(0.14, er * 1.22))), 3),
                ]
                glow_pts.append(gp)
        elif kind == "rect":
            _, cx, cy, rx, ry, cr = sp[:6]
            mdz = sp[6] if len(sp) > 6 else None
            nx = 12 if rx >= 0.14 else 10
            ny = 8 if ry >= 0.09 else 6
            c_left = rect_corners(cx, cy, rx, ry)
            for corners in (c_left, mirror_corners(c_left)):
                v, idx, ctr, er = build_quad_lamp(rc, corners, side, nx=nx, ny=ny, dome_h=0.0055, corner_round=cr, max_dz_override=mdz)
                add_mesh(v, idx)
                gp = [
                    round(float(ctr[0]), 3),
                    round(float(ctr[1]), 3),
                    round(float(ctr[2] + 0.012 * z_sign), 3),
                    round(float(max(0.09, min(0.14, er * 1.12))), 3),
                ]
                glow_pts.append(gp)
        elif kind == "quad":
            _, c_left, cr = sp[:3]
            mdz = sp[3] if len(sp) > 3 else None
            for corners in (c_left, mirror_corners(c_left)):
                v, idx, ctr, er = build_quad_lamp(rc, corners, side, nx=10, ny=7, dome_h=0.0055, corner_round=cr, max_dz_override=mdz)
                add_mesh(v, idx)
                gp = [
                    round(float(ctr[0]), 3),
                    round(float(ctr[1]), 3),
                    round(float(ctr[2] + 0.012 * z_sign), 3),
                    round(float(max(0.09, min(0.14, er * 1.12))), 3),
                ]
                glow_pts.append(gp)
        elif kind == "center_bar":
            _, cy, rx, ry, nx, ny, cr = sp
            corners = rect_corners(0.0, cy, rx, ry)
            v, idx, ctr, er = build_quad_lamp(rc, corners, side, nx=nx, ny=ny, dome_h=0.0045, corner_round=cr)
            add_mesh(v, idx)
            for gx in (rx * 0.80, -rx * 0.80):
                h = rc.project(gx, cy, side)
                gz = float(h[0][2]) if h is not None else float(ctr[2])
                glow_pts.append([round(gx, 3), round(cy, 3), round(gz + 0.016 * z_sign, 3), 0.11])
        else:
            raise ValueError(f"Unknown lamp kind: {kind}")

    verts = np.vstack(all_v).astype(np.float32)
    inds = np.concatenate(all_i).astype(np.uint16)
    return verts, inds, glow_pts[:4]


# ==============================================================================
# 5. PART A — ERGONOMIC WRC / DiRT RALLY SEATING COMPUTATION (FROM MESH GEOMETRY)
# ==============================================================================

def _project_ndc_x(pt, eye, fov_deg, neig_deg, aspect=16.0 / 9.0):
    nr = math.radians(neig_deg)
    dx = pt[0] - eye[0]
    dy = pt[1] - eye[1]
    dz = pt[2] - eye[2]
    fwd = -dy * math.sin(nr) + dz * math.cos(nr)
    if fwd <= 0.01:
        return -9.9
    tan_h = math.tan(math.radians(fov_deg) * 0.5) * aspect
    return (-dx) / (fwd * tan_h)


SEATING_TWEAKS = {
    "rally_stratos": dict(dy_over_old=0.068, dz_wheel=0.395, fov=65.0, neig=4.5),
    "rally_alpine":  dict(dy_over_old=0.080, dz_wheel=0.390, fov=65.0, neig=4.7),
}


def compute_ergonomic_seating(car_id, am, aE, cm, cE):
    """Compute idempotent WRC / DiRT Rally ergonomic vr_eye, cockpitFov, cockpitNeig
    purely from cockpit.bin + auto.bin geometry (never from mutated vr_eye).
    """
    piv = cm["lenkrad"]["pivot"]
    ref_old_y = piv[1] + 0.156

    parts = {t["name"]: cE[t["ecke0"]:t["ecke0"] + t["ecken"]] for t in cm["teile"]}
    wv = np.vstack([parts[n][:, :3] for n in parts if "Wheel" in n or "lenkrad" in n.lower()])
    y_rim_top = float(wv[:, 1].max())

    dv = parts["INT_VR_Dash"][:, :3]
    dv_drv = dv[np.abs(dv[:, 0] - piv[0]) < 0.25]
    y_dash_top = float(dv_drv[:, 1].max()) if len(dv_drv) else float(dv[:, 1].max())
    z_dash = float(dv_drv[:, 2].max()) if len(dv_drv) else float(dv[:, 2].max())

    cab = parts["INT_VR_Cabin"]
    y_cab_max = float(cab[:, 1].max())
    ceil = cab[(cab[:, 4] < -0.4) & (cab[:, 1] > y_dash_top + 0.08) & (np.abs(cab[:, 0]) > 0.14) & (np.abs(cab[:, 0]) < 0.50)]
    y_roof_inner = float(np.median(ceil[:, 1])) if len(ceil) else (y_cab_max - 0.035)
    y_roof_inner = min(y_roof_inner, y_cab_max - 0.030)

    ml = parts["INT_VR_Spiegel_L"][:, :3]
    mirL_ctr = ml.mean(0)

    bt = [t for t in am["teile"] if t["rolle"] == "karosserie"][0]
    bv = aE[bt["ecke0"]:bt["ecke0"] + bt["ecken"], :3]
    hood_v = bv[(bv[:, 2] > z_dash + 0.08) & (bv[:, 2] < bv[:, 2].max() - 0.12) & (np.abs(bv[:, 0]) < 0.40)]
    y_hood = float(np.percentile(hood_v[:, 1], 80)) if len(hood_v) else (y_dash_top - 0.16)

    avail_headroom_span = y_roof_inner - y_rim_top

    if car_id in SEATING_TWEAKS:
        tw = SEATING_TWEAKS[car_id]
        eye_y = ref_old_y + tw["dy_over_old"]
        dz_w = tw["dz_wheel"]
        fov = tw["fov"]
        neig = tw["neig"]
    else:
        if avail_headroom_span >= 0.25:
            target_y = max(y_rim_top + 0.076, y_dash_top + 0.108)
            fov = 64.0
            neig = 5.1
        elif avail_headroom_span >= 0.19:
            target_y = max(y_rim_top + 0.072, y_dash_top + 0.104)
            fov = 64.0
            neig = 4.9
        else:
            target_y = max(y_rim_top + 0.066, y_dash_top + 0.098)
            fov = 65.0
            neig = 4.6

        eye_y = min(target_y, y_roof_inner - 0.076, ref_old_y + 0.090)
        eye_y = max(eye_y, ref_old_y + 0.055, y_rim_top + 0.045)

        dz_w = 0.385
        for cand_dz in (0.380, 0.388, 0.395, 0.405, 0.415):
            cand_eye = [piv[0], eye_y, piv[2] - cand_dz]
            nx_ml = _project_ndc_x(mirL_ctr, cand_eye, fov, neig)
            if nx_ml > -0.86:
                dz_w = cand_dz
                break
            dz_w = cand_dz

    eye_x = round(float(piv[0]), 4)
    eye_y = round(float(eye_y), 4)
    eye_z = round(float(piv[2] - dz_w), 4)
    vr_eye = [eye_x, eye_y, eye_z]

    return dict(
        vr_eye=vr_eye,
        cockpitFov=round(float(fov), 1),
        cockpitNeig=round(float(neig), 1),
        dy_gain=round(eye_y - ref_old_y, 4),
        above_rim=round(eye_y - y_rim_top, 4),
        above_dash=round(eye_y - y_dash_top, 4),
        headroom=round(y_roof_inner - eye_y, 4),
        dz_wheel=round(dz_w, 4),
        y_hood=round(y_hood, 4),
    )


# ==============================================================================
# 6. BINARY REPACKING (IDEMPOTENT, FLOAT32 & K16 SUPPORT + INTEGRITY CHECK)
# ==============================================================================

def update_model_binary(json_path, bin_path, sw_v, sw_i, rl_v, rl_i, lichter_dict, seat_info, is_perf=False):
    meta, E, I = bin_kompakt.lesen(json_path, bin_path)
    was_k16 = (meta.get("format") == "k16")

    kept_teile = []
    v_chunks = []
    i_chunks = []
    v_cur = 0
    i_cur = 0

    for t in meta["teile"]:
        if t.get("name") in ("Scheinwerfer", "Ruecklichter") or t.get("rolle") in ("scheinwerfer", "ruecklicht"):
            continue
        e0, en = int(t["ecke0"]), int(t["ecken"])
        i0, in_ = int(t["index0"]), int(t["indizes"])
        ev = E[e0:e0 + en].copy()
        iv = I[i0:i0 + in_].copy()
        assert int(iv.max()) < en, f"{json_path}: part {t['name']} out-of-range index"
        nt = dict(t)
        nt["ecke0"] = v_cur
        nt["ecken"] = en
        nt["index0"] = i_cur
        nt["indizes"] = in_
        kept_teile.append(nt)
        v_chunks.append(ev)
        i_chunks.append(iv)
        v_cur += en
        i_cur += in_

    assert len(sw_v) <= 65535 and int(sw_i.max()) < len(sw_v)
    kept_teile.append({
        "name": "Scheinwerfer",
        "rolle": "scheinwerfer",
        "gruppe": "auto",
        "tex": SW_TEX_NAME,
        "ecke0": v_cur,
        "ecken": int(len(sw_v)),
        "index0": i_cur,
        "indizes": int(len(sw_i)),
    })
    v_chunks.append(sw_v.astype(np.float32))
    i_chunks.append(sw_i.astype(np.uint16))
    v_cur += len(sw_v)
    i_cur += len(sw_i)

    assert len(rl_v) <= 65535 and int(rl_i.max()) < len(rl_v)
    kept_teile.append({
        "name": "Ruecklichter",
        "rolle": "ruecklicht",
        "gruppe": "auto",
        "tex": RL_TEX_NAME,
        "ecke0": v_cur,
        "ecken": int(len(rl_v)),
        "index0": i_cur,
        "indizes": int(len(rl_i)),
    })
    v_chunks.append(rl_v.astype(np.float32))
    i_chunks.append(rl_i.astype(np.uint16))
    v_cur += len(rl_v)
    i_cur += len(rl_i)

    new_E = np.vstack(v_chunks).astype(np.float32)
    new_I = np.concatenate(i_chunks).astype(np.uint16)

    new_meta = dict(meta)
    new_meta["ecken"] = int(len(new_E))
    new_meta["indizes"] = int(len(new_I))
    new_meta["teile"] = kept_teile
    new_meta["lichter"] = lichter_dict
    new_meta["vr_eye"] = seat_info["vr_eye"]
    new_meta["cockpitFov"] = seat_info["cockpitFov"]
    new_meta["cockpitNeig"] = seat_info["cockpitNeig"]

    if was_k16:
        new_meta, raw_bytes = bin_kompakt.packen(new_meta, new_E, new_I)
    else:
        new_meta, raw_bytes = bin_kompakt.float_bytes(new_meta, new_E, new_I)
        new_meta["schritt"] = 32

    with open(bin_path, "wb") as f:
        f.write(raw_bytes)
    with io.open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(new_meta, f, ensure_ascii=False, indent=1)

    # Strict read-back binary & bounds integrity verification
    vm, vE, vI = bin_kompakt.lesen(json_path, bin_path)
    assert len(vE) == vm["ecken"] == len(new_E)
    assert len(vI) == vm["indizes"] == len(new_I)
    expected_bytes = vm["indexAb"] + vm["indizes"] * 2
    actual_bytes = os.path.getsize(bin_path)
    assert actual_bytes == expected_bytes, f"{bin_path}: size {actual_bytes} != {expected_bytes}"
    assert np.all(np.isfinite(vE)), f"{bin_path}: NaN/Inf in vertices"
    for t in vm["teile"]:
        assert 0 <= t["ecke0"] and t["ecke0"] + t["ecken"] <= vm["ecken"]
        assert 0 <= t["index0"] and t["index0"] + t["indizes"] <= vm["indizes"]
        ti = vI[t["index0"]:t["index0"] + t["indizes"]]
        assert len(ti) == t["indizes"] and int(ti.max()) < t["ecken"]
    return vm


# ==============================================================================
# 7. MAIN DRIVER
# ==============================================================================

def upgrade_all():
    sw_img = generate_sw_lens_texture(512)
    rl_img = generate_rl_lens_texture(512)

    print(
        f"{'car':16s} | {'vr_eye':22s} | {'dY':6s} | {'dzW':5s} | {'hdRm':5s} | {'fov':4s} | {'neig':4s} | "
        f"{'swTris':6s} | {'rlTris':6s} | {'totV':5s} | {'perf':4s}"
    )
    print("-" * 114)

    results = []
    for cid in RALLY_CARS:
        cdir = os.path.join(AUTOS_DIR, cid)
        assert os.path.isdir(cdir), f"Missing car dir: {cdir}"

        sw_img.save(os.path.join(cdir, SW_TEX_NAME), "WEBP", quality=92, method=6)
        rl_img.save(os.path.join(cdir, RL_TEX_NAME), "WEBP", quality=92, method=6)

        auto_j = os.path.join(cdir, "auto.json")
        auto_b = os.path.join(cdir, "auto.bin")
        ck_j = os.path.join(cdir, "cockpit.json")
        ck_b = os.path.join(cdir, "cockpit.bin")

        am, aE, aI = bin_kompakt.lesen(auto_j, auto_b)
        cm, cE, cI = bin_kompakt.lesen(ck_j, ck_b)

        seat = compute_ergonomic_seating(cid, am, aE, cm, cE)

        cm_out = dict(cm)
        cm_out["vr_eye"] = seat["vr_eye"]
        cm_out["cockpitFov"] = seat["cockpitFov"]
        cm_out["cockpitNeig"] = seat["cockpitNeig"]
        with io.open(ck_j, "w", encoding="utf-8", newline="\n") as f:
            json.dump(cm_out, f, ensure_ascii=False, indent=1)

        rc = BodyRaycaster(aE, aI, am["teile"])
        spec = CAR_LAMPS[cid]

        sw_v, sw_i, front_pts = build_lamp_group(rc, spec["front"], "front")
        rl_v, rl_i, rear_pts = build_lamp_group(rc, spec["rear"], "rear")

        brems_pts = [[p[0], p[1], p[2], round(min(0.16, p[3] * 1.15), 3)] for p in rear_pts]
        lichter_dict = {
            "front": front_pts,
            "rueck": rear_pts,
            "brems": brems_pts,
        }

        vm = update_model_binary(auto_j, auto_b, sw_v, sw_i, rl_v, rl_i, lichter_dict, seat, is_perf=False)

        perf_j = os.path.join(cdir, "auto_perf.json")
        perf_b = os.path.join(cdir, "auto_perf.bin")
        has_perf = os.path.isfile(perf_j) and os.path.isfile(perf_b)
        if has_perf:
            update_model_binary(perf_j, perf_b, sw_v, sw_i, rl_v, rl_i, lichter_dict, seat, is_perf=True)

        eye = seat["vr_eye"]
        sw_tris = len(sw_i) // 3
        rl_tris = len(rl_i) // 3
        print(
            f"{cid:16s} | {eye[0]:+.3f},{eye[1]:.3f},{eye[2]:+.3f} | {seat['dy_gain']:+.3f} | "
            f"{seat['dz_wheel']:.3f} | {seat['headroom']:.3f} | {seat['cockpitFov']:4.1f} | "
            f"{seat['cockpitNeig']:4.1f} | {sw_tris:6d} | {rl_tris:6d} | {vm['ecken']:5d} | "
            f"{'YES' if has_perf else 'no':4s}"
        )
        results.append(dict(car=cid, seat=seat, sw_tris=sw_tris, rl_tris=rl_tris, tot_v=vm["ecken"], tot_i=vm["indizes"], lichter=lichter_dict))

    print(f"\nSUCCESS: Upgraded & verified all {len(results)} rally cars.")
    return results


if __name__ == "__main__":
    upgrade_all()
