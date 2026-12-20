#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generates a clean single-layout track mat image (matte_ring.jpg) exclusively
for `toerner3steil` (InDeQ-Ring by Ingo Toerner), leaving the shared `matte.jpg`
completely untouched for indeq, indeqBruecke and toerner3.

Actions:
  1. Overpaint both unused blue bypass wedges (bottom-right TOERNERSCHLEIFE 2.0
     and west/center-left wedges) with seamless synthesized mat grass outside
     the active corridor (+/-halb), and matching asphalt gray inside +/-halb.
  2. Erase stray solid white crossing lines inside active lanes (idx 54-76,
     172-196, 204-228, 238-256, 292-308), preserving start/finish & pit markings.
  3. Darken & slightly gravel-tint unused neutral gray asphalt branches outside
     the active corridor, pit lane, and painted apex curbs so the true racing
     line pops immediately.
  4. Paint crisp subtle white track-edge lines (~0.42 u) along cleaned sections
     without ever crossing another active lane or pit entry/exit.

Run via:
    <blender_python> tools/strecken/toerner3_matte_ring.py
"""
import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
TRK_JSON = os.path.join(REPO, "img", "strecken", "toerner3steil.json")
SRC_MAT = os.path.join(REPO, "img", "strecken", "toerner3steil", "matte.jpg")
DST_MAT = os.path.join(REPO, "img", "strecken", "toerner3steil", "matte_ring.jpg")

# Exact linear UV<->XZ fit verified against toerner3steil/szene.bin matte verts (err < 1e-6)
U_A, U_B = 0.00298614, 0.494801
V_A, V_B = 0.00597228, 0.490916


def xz_to_px(x, z, w, h):
    return (U_A * x + U_B) * (w - 1), (V_A * z + V_B) * (h - 1)


def synthesize_grass(src_arr, h, w):
    """Tiles a clean sampled patch from the original mat grass with mild natural variation."""
    # Cleanest lush green patch in matte.jpg around x=-20, z=45 (px ~ 1782, 1555)
    px, py = xz_to_px(-20.0, 45.0, w, h)
    ix, iy = int(px), int(py)
    tile = src_arr[iy - 48:iy + 48, ix - 48:ix + 48].copy()
    # Mirror-tile 2x2 for seamless periodicity
    t2 = np.concatenate([tile, tile[:, ::-1]], axis=1)
    t4 = np.concatenate([t2, t2[::-1, :]], axis=0)
    th, tw, _ = t4.shape
    rep_y = (h + th - 1) // th
    rep_x = (w + tw - 1) // tw
    big = np.tile(t4, (rep_y, rep_x, 1))[:h, :w].astype(np.float32)
    # Add gentle low-frequency variation matching original mat grass print
    rng = np.random.default_rng(1994)
    lf = rng.normal(0.0, 5.5, (h // 64 + 1, w // 64 + 1)).astype(np.float32)
    lf_img = np.asarray(Image.fromarray(np.clip(lf * 4.0 + 128.0, 0, 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), dtype=np.float32)
    big += ((lf_img - 128.0) / 4.0)[..., None]
    # Shift slightly darker/richer to match neighboring matte grass tones naturally
    big *= np.array([0.96, 0.94, 0.94], dtype=np.float32)
    return np.clip(big, 0, 255).astype(np.float32)


def synthesize_asphalt(h, w, base_rgb=(119.0, 119.0, 119.0)):
    rng = np.random.default_rng(2026)
    grain = rng.normal(0.0, 2.3, (h, w)).astype(np.float32)
    base = np.array(base_rgb, dtype=np.float32)[None, None, :] + grain[..., None]
    return np.clip(base, 0, 255).astype(np.float32)


def build_distance_field(P, w, h, step=2):
    """Computes nearest track distance (in track units) and nearest index at coarse res then upsamples."""
    sh, sw = h // step, w // step
    xs = ((np.arange(sw, dtype=np.float32) * step + step * 0.5) / (w - 1) - U_B) / U_A
    zs = ((np.arange(sh, dtype=np.float32) * step + step * 0.5) / (h - 1) - V_B) / V_A
    gx, gz = np.meshgrid(xs, zs)

    best_d2 = np.full((sh, sw), 1e12, dtype=np.float32)
    best_idx = np.zeros((sh, sw), dtype=np.int32)
    n = len(P)
    for i in range(n):
        ax, az = float(P[i, 0]), float(P[i, 1])
        bx, bz = float(P[(i + 1) % n, 0]), float(P[(i + 1) % n, 1])
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz + 1e-9
        # Restrict bbox around segment to max 45 u for speed
        px0 = max(0, int(((min(ax, bx) - 45.0) * U_A + U_B) * (sw - 1)))
        px1 = min(sw, int(((max(ax, bx) + 45.0) * U_A + U_B) * (sw - 1)) + 2)
        pz0 = max(0, int(((min(az, bz) - 45.0) * V_A + V_B) * (sh - 1)))
        pz1 = min(sh, int(((max(az, bz) + 45.0) * V_A + V_B) * (sh - 1)) + 2)
        if px0 >= px1 or pz0 >= pz1:
            continue
        sx = gx[pz0:pz1, px0:px1] - ax
        sz = gz[pz0:pz1, px0:px1] - az
        t = np.clip((sx * vx + sz * vz) / l2, 0.0, 1.0)
        dx = sx - t * vx
        dz = sz - t * vz
        d2 = dx * dx + dz * dz
        sub_b = best_d2[pz0:pz1, px0:px1]
        sub_i = best_idx[pz0:pz1, px0:px1]
        upd = d2 < sub_b
        sub_b[upd] = d2[upd]
        sub_i[upd] = i

    d_coarse = np.sqrt(np.minimum(best_d2, 2025.0))
    d_full = np.asarray(Image.fromarray(d_coarse.astype(np.float32), mode="F").resize((w, h), Image.BILINEAR), dtype=np.float32)
    i_full = np.repeat(np.repeat(best_idx, step, axis=0), step, axis=1)[:h, :w]
    return d_full, i_full


def build_pit_mask(tj, w, h):
    mask = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(mask)
    bt = np.array(tj["boxDreiecke"], dtype=np.float32).reshape(-1, 3, 2)
    for tri in bt:
        poly = [xz_to_px(float(p[0]), float(p[1]), w, h) for p in tri]
        dr.polygon(poly, fill=255)
    # Keep steg + pit lane entrance/exit box bright
    steg = tj["steg"]["pts"]
    spoly = [xz_to_px(float(p[0]), float(p[1]), w, h) for p in steg]
    dr.line(spoly, fill=255, width=max(12, int(4.5 * U_A * w)))
    # Also keep start/finish straight & pit apron box (x=-72..145, z=-82..-48)
    x0, y0 = xz_to_px(-72.0, -82.0, w, h)
    x1, y1 = xz_to_px(145.0, -48.0, w, h)
    dr.rectangle([x0, y0, x1, y1], fill=255)
    # Pit entry road east side (x=122..152, z=-52..34)
    px0, py0 = xz_to_px(122.0, -52.0, w, h)
    px1, py1 = xz_to_px(152.0, 34.0, w, h)
    dr.rectangle([px0, py0, px1, py1], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=4))
    return np.asarray(mask, dtype=np.float32) / 255.0


def main():
    tj = json.load(open(TRK_JSON, encoding="utf-8"))
    pts_raw = np.array([[p[0], p[1]] for p in tj["pts"]], dtype=np.float64)
    N = len(pts_raw) - 1
    P = pts_raw[:N]
    halb = float(tj["halb"])

    src = Image.open(SRC_MAT).convert("RGB")
    W, H = src.size
    arr = np.asarray(src, dtype=np.float32)
    out = arr.copy()

    print(f"Loaded {SRC_MAT}: {W}x{H}, N={N}, halb={halb:.3f}")
    d_trk, idx_near = build_distance_field(P, W, H, step=2)
    pit_m = build_pit_mask(tj, W, H)
    grass_tex = synthesize_grass(arr, H, W)
    asph_tex = synthesize_asphalt(H, W, base_rgb=(118.5, 118.5, 118.5))

    # Color diagnostics
    R, G, B = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    max_c = np.maximum(np.maximum(R, G), B)
    min_c = np.minimum(np.minimum(R, G), B)
    sat = max_c - min_c
    mean_c = (R + G + B) / 3.0

    # 1. Strict blue bypass mask (catches saturated AND muted slate-blue roundabout paint while ignoring neutral gray asphalt!)
    blue_raw = (((B - np.maximum(R, G)) > 14.0) | ((B - R > 18.0) & (B - G > 7.0))) & (B > 72.0)
    # Dilate slightly to swallow white dashed fringe along blue zones
    blue_img = Image.fromarray((blue_raw.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(7))
    blue_dil = np.asarray(blue_img, dtype=np.float32) / 255.0
    # Soft feather only outside track
    blue_soft = np.asarray(blue_img.filter(ImageFilter.GaussianBlur(radius=3)), dtype=np.float32) / 255.0

    # Protect start/finish line & grid boxes near x = -13
    xs_grid = ((np.arange(W, dtype=np.float32)) / (W - 1) - U_B) / U_A
    not_start_line = np.abs(xs_grid[None, :] - (-13.0)) > 5.0

    # Inside active track corridor: replace blue AND dashed white edges beside blue zones
    inside_blue_w = np.clip(blue_dil * (d_trk <= halb + 0.4).astype(np.float32) * not_start_line.astype(np.float32), 0.0, 1.0)
    in_blue_clean_zone = ((idx_near >= 52) & (idx_near <= 78)) | ((idx_near >= 202) & (idx_near <= 230))
    near_blue_wide = np.asarray(
        Image.fromarray((blue_raw.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(19)),
        dtype=np.float32,
    ) / 255.0
    white_on_blue_edge = (near_blue_wide > 0.5) & (min_c > 152.0) & (sat < 38.0) & (d_trk <= halb + 0.15) & in_blue_clean_zone & not_start_line
    asph_rep_mask = np.clip(np.maximum(inside_blue_w, white_on_blue_edge.astype(np.float32)), 0.0, 1.0)
    asph_rep_mask = np.asarray(Image.fromarray((asph_rep_mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius=1.5)), dtype=np.float32) / 255.0
    out = out * (1.0 - asph_rep_mask[..., None]) + asph_tex * asph_rep_mask[..., None]

    # Outside active track corridor: fill BOTH illegal blue bypass wedges (+ dashed white lines/text) with grass
    out_blue_zone = ((d_trk > halb + 0.35) & (pit_m < 0.2)).astype(np.float32)
    white_outside_blue = (near_blue_wide > 0.5) & (min_c > 150.0) & (sat < 40.0) & (d_trk > halb + 0.35) & (pit_m < 0.2)
    grass_w = np.clip(np.maximum(blue_soft, white_outside_blue.astype(np.float32)) * out_blue_zone, 0.0, 1.0)

    # Also fill the entire blue bottom-right triangle interior (incl. faint border text)
    br_poly = Image.new("L", (W, H), 0)
    br_d = ImageDraw.Draw(br_poly)
    br_pts = [xz_to_px(x, z, W, H) for (x, z) in [(54, 86), (76, 56), (92, 54), (118, 86)]]
    br_d.polygon(br_pts, fill=255)
    br_m = (np.asarray(br_poly.filter(ImageFilter.GaussianBlur(radius=3)), dtype=np.float32) / 255.0) * out_blue_zone
    grass_w = np.maximum(grass_w, br_m * ((B > G * 0.96) | (sat < 26.0)).astype(np.float32))

    # Apply grass fill for blue bypasses first
    out = out * (1.0 - grass_w[..., None]) + grass_tex * grass_w[..., None]

    # 2. Clean stray solid white crossing lines & bright striped-island bleed inside active lanes
    cross_zones = (
        ((idx_near >= 52) & (idx_near <= 78))
        | ((idx_near >= 170) & (idx_near <= 198))
        | ((idx_near >= 202) & (idx_near <= 232))
        | ((idx_near >= 236) & (idx_near <= 258))
        | ((idx_near >= 292) & (idx_near <= 310))
    )
    bright_line = (min_c > 158.0) & (sat < 30.0)
    striped_island_bleed = ((idx_near >= 170) & (idx_near <= 196) | (idx_near >= 234) & (idx_near <= 258)) & (mean_c > 134.0) & (sat < 22.0)
    island_tip_zone = ((idx_near >= 172) & (idx_near <= 196)) | ((idx_near >= 236) & (idx_near <= 256))
    erase_dist = np.where(island_tip_zone, halb + 0.25, halb - 0.35)
    erase_line = (bright_line | striped_island_bleed) & cross_zones & (d_trk <= erase_dist) & not_start_line & (pit_m < 0.15)
    erase_line_img = Image.fromarray((erase_line.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(radius=1.2))
    el_w = np.asarray(erase_line_img, dtype=np.float32) / 255.0
    out = out * (1.0 - el_w[..., None]) + asph_tex * el_w[..., None]

    # 3. Replace unused gray dead-end asphalt branches & ghost white border lines (outside active track, pit, actual red/white curbs, and tan gravel trap)
    #    seamlessly with synthesized mat grass (so the single-layout ring reads cleanly without muddy dead-end stubs or ghost lines!).
    is_green_grass = (G - np.maximum(R, B)) > 8.0
    is_red_curb = (R - G) > 28.0
    is_tan_gravel = (R - B > 14.0) & (G - B > 6.0)
    near_red_curb_mask = np.asarray(
        Image.fromarray((is_red_curb.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(17)),
        dtype=np.float32,
    ) > 127.0
    is_white_curb_near = near_red_curb_mask & (min_c > 165.0) & (sat < 32.0)
    # Protect outer narrow corner frame of matte (beyond track outer corners at top-left, bottom-left, etc.)
    oR, oG, oB = out[:, :, 0], out[:, :, 1], out[:, :, 2]
    o_sat = np.maximum(np.maximum(oR, oG), oB) - np.minimum(np.minimum(oR, oG), oB)
    o_mean = (oR + oG + oB) / 3.0
    unused_gray = (
        (d_trk > halb + 0.75)
        & (pit_m < 0.12)
        & (~is_green_grass)
        & (~is_red_curb)
        & (~is_tan_gravel)
        & (~is_white_curb_near)
        & (grass_w < 0.35)
        & (o_sat < 30.0)
        & (o_mean > 68.0)
        & (o_mean < 256.0)
    )
    # Also catch narrow leftover border edges around the unused central dead-end stubs (idx 60/70->215, 180<->250)
    ug_img = Image.fromarray((unused_gray.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(radius=3.5))
    ug_w = np.asarray(ug_img, dtype=np.float32) / 255.0
    # Strictly respect active track, pit, curbs & tan gravel trap!
    keep_hard = (d_trk <= halb + 0.55) | (pit_m >= 0.18) | is_red_curb | is_tan_gravel | is_white_curb_near
    ug_w[keep_hard] = 0.0
    out = out * (1.0 - ug_w[..., None]) + grass_tex * ug_w[..., None]

    # Soften subtle white start/exit edge transition if any, then paint crisp white corridor edge lines (~0.40 u)
    # ONLY where edge point is safely clear of all non-local active track segments, pit bay, and printed red/white curbs!
    out_img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), mode="RGB")
    dr = ImageDraw.Draw(out_img)
    edge_ranges = [(50, 78), (146, 166), (172, 194), (202, 234), (240, 258), (292, 308)]
    edge_off = halb - 0.55
    line_px = max(2, int(round(0.40 * U_A * W)))
    edge_col = (224, 226, 222)

    def near_red_curb(x, z):
        px, py = xz_to_px(x, z, W, H)
        ix, iy = int(np.clip(round(px), 6, W - 7)), int(np.clip(round(py), 6, H - 7))
        # Check slightly further out (+/-16 px) for an existing printed red/white curb
        patch = arr[iy - 16:iy + 17, ix - 16:ix + 17]
        return float(((patch[:, :, 0] - patch[:, :, 1]) > 42.0).sum()) > 12.0

    def dist_to_other(x, z, cur_i):
        # Minimum distance to polyline vertices far from cur_i in ring index
        dmin = 1e9
        for j in range(N):
            dj = abs(j - cur_i)
            dj = min(dj, N - dj)
            if dj < 18:
                continue
            d = math.hypot(float(P[j, 0]) - x, float(P[j, 1]) - z)
            if d < dmin:
                dmin = d
        return dmin

    def in_pit_px(x, z):
        px, py = xz_to_px(x, z, W, H)
        ix = max(0, min(W - 1, int(round(px))))
        iy = max(0, min(H - 1, int(round(py))))
        return pit_m[iy, ix] > 0.25

    drawn_segs = 0
    for i0, i1 in edge_ranges:
        for side in (-1.0, 1.0):
            seg_pts = []
            for i in range(i0, i1 + 1):
                pa = P[(i - 1) % N]
                pb = P[(i + 1) % N]
                tx, tz = float(pb[0] - pa[0]), float(pb[1] - pa[1])
                tl = math.hypot(tx, tz) or 1.0
                tx /= tl
                tz /= tl
                # driver left = (tz, -tx)
                ex = float(P[i % N, 0]) + side * tz * edge_off
                ez = float(P[i % N, 1]) + side * (-tx) * edge_off
                if dist_to_other(ex, ez, i % N) > halb + 0.15 and not in_pit_px(ex, ez) and not near_red_curb(ex, ez):
                    seg_pts.append(xz_to_px(ex, ez, W, H))
                else:
                    if len(seg_pts) >= 2:
                        dr.line(seg_pts, fill=edge_col, width=line_px, joint="curve")
                        drawn_segs += 1
                    seg_pts = []
            if len(seg_pts) >= 2:
                dr.line(seg_pts, fill=edge_col, width=line_px, joint="curve")
                drawn_segs += 1

    # Save matte_ring.jpg (4096x2048, quality=90)
    out_img.save(DST_MAT, "JPEG", quality=90, optimize=True)
    sz = os.path.getsize(DST_MAT)
    print(f"DONE: {DST_MAT} ({sz/1024:.1f} KB) | edge_segs={drawn_segs}")
    print(f"  blue_inside_pct={100*asph_rep_mask.mean():.2f}% grass_fill_pct={100*grass_w.mean():.2f}% erase_line_pct={100*el_w.mean():.2f}% darken_unused_pct={100*ug_w.mean():.2f}%")


if __name__ == "__main__":
    main()
