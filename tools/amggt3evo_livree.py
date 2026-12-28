#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Mercedes-AMG GT3 Evo 2020 (amggt3evo) & Mercedes-AMG GT (amggt)
'Green Hell Magno' livery generator (100% trademark-free).

Generates:
1) img/autos/amggt3evo/amggt3evo_livree_greenhell.webp (2048x2048):
   - Authentic satin-metallic Nuerburgring 'Green Hell Magno' venom emerald green
   - Crisp satin carbon-black roof panel, twin offset GT R Pro hood stripes, factory
     side aero slashes & wing mainplane with razor-sharp acid-lime (#8AFF2A) pinstripes
   - Crisp trademark-free '///// OMG' badges & subtle Nordschleife 'GREEN HELL' emblem
2) img/autos/amggt3evo/amggt3evo_caliper_gelb.webp (AMG Ceramic Yellow brake calipers)
3) img/autos/amggt3evo/amggt3evo_rim_greenhell.webp (Satin-black forged rims + emerald center-lock, BBS->OMG)
4) img/autos/amggt/amggt_livree_greenhell.png + amggt_felge_schwarz.png (Night-Package Green Hell Magno)
5) Updates livree blocks in both auto.json files.

Usage:
    python tools/amggt3evo_livree.py
"""

import json
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt

EVO_DIR = os.path.join(REPO, "img", "autos", "amggt3evo")
GT_DIR = os.path.join(REPO, "img", "autos", "amggt")

# Authentic Mercedes-AMG 'Green Hell Magno' (Paint Code 376) palette
GH_BASE = np.array([34.0, 152.0, 44.0], dtype=np.float32)      # Rich luminous emerald core
GH_HI = np.array([62.0, 192.0, 58.0], dtype=np.float32)        # Satin-metallic crown sheen
GH_DARK = np.array([18.0, 102.0, 28.0], dtype=np.float32)      # Deep sculpted contour shadow
CARBON_BK = np.array([15.0, 17.0, 20.0], dtype=np.float32)     # Satin motorsport dry carbon
LIME_PIN = np.array([138.0, 252.0, 46.0], dtype=np.float32)    # Acid-lime accent pinstripe
WHITE_CRISP = np.array([244.0, 246.0, 248.0], dtype=np.float32)


def _font(size):
    for p in (
        "C:/Windows/Fonts/ariblk.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/impact.ttf",
        "DejaVuSans-Bold.ttf",
    ):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _sample_rgba(plate, u, v):
    H, W = plate.shape[:2]
    ok = (u >= 0.0) & (u <= W - 1.001) & (v >= 0.0) & (v <= H - 1.001)
    out_rgb = np.zeros((len(u), 3), dtype=np.float32)
    out_a = np.zeros(len(u), dtype=np.float32)
    if not np.any(ok):
        return out_rgb, out_a
    uo, vo = u[ok], v[ok]
    x0 = np.floor(uo).astype(np.int32)
    y0 = np.floor(vo).astype(np.int32)
    fx = (uo - x0).astype(np.float32)[:, None]
    fy = (vo - y0).astype(np.float32)[:, None]
    x1 = np.minimum(x0 + 1, W - 1)
    y1 = np.minimum(y0 + 1, H - 1)
    c00 = plate[y0, x0].astype(np.float32)
    c10 = plate[y0, x1].astype(np.float32)
    c01 = plate[y1, x0].astype(np.float32)
    c11 = plate[y1, x1].astype(np.float32)
    c = (c00 * (1.0 - fx) + c10 * fx) * (1.0 - fy) + (c01 * (1.0 - fx) + c11 * fx) * fy
    out_rgb[ok] = c[:, :3]
    out_a[ok] = c[:, 3] * (1.0 / 255.0)
    return out_rgb, out_a


def _raster_bake_evo(size=2048):
    meta, verts, idx_all = bin_kompakt.lesen(
        os.path.join(EVO_DIR, "auto.json"), os.path.join(EVO_DIR, "auto.bin")
    )
    tris_list = []
    for t in meta["teile"]:
        if t.get("tex") != "tx_mi_mercedes_amg_gt3_evo_livery.webp":
            continue
        e0 = int(t.get("ecke0") or 0)
        i0 = int(t["index0"])
        ni = int(t["indizes"])
        idx = idx_all[i0 : i0 + ni].astype(np.int64) + e0
        tris_list.append(verts[idx].reshape(-1, 3, 8))
    D = np.concatenate(tris_list, axis=0)

    pos_map = np.zeros((size, size, 3), dtype=np.float32)
    nrm_map = np.zeros((size, size, 3), dtype=np.float32)
    valid = np.zeros((size, size), dtype=bool)

    uv = D[:, :, 6:8]
    px_all = np.clip(uv[:, :, 0], 0.0, 1.0) * (size - 1)
    py_all = np.clip(uv[:, :, 1], 0.0, 1.0) * (size - 1)

    ax_, bx, cx = px_all[:, 0], px_all[:, 1], px_all[:, 2]
    ay, by, cy = py_all[:, 0], py_all[:, 1], py_all[:, 2]
    den_all = (by - cy) * (ax_ - cx) + (cx - bx) * (ay - cy)
    x0_all = np.maximum(0, np.floor(px_all.min(axis=1)).astype(np.int32) - 1)
    x1_all = np.minimum(size - 1, np.ceil(px_all.max(axis=1)).astype(np.int32) + 1)
    y0_all = np.maximum(0, np.floor(py_all.min(axis=1)).astype(np.int32) - 1)
    y1_all = np.minimum(size - 1, np.ceil(py_all.max(axis=1)).astype(np.int32) + 1)
    inv_den = np.where(np.abs(den_all) >= 1e-9, 1.0 / np.where(np.abs(den_all) >= 1e-9, den_all, 1.0), 0.0)
    rand_all = -0.65 / np.maximum(1.0, np.sqrt(np.abs(den_all)))

    p_tris = D[:, :, 0:3]
    n_tris = D[:, :, 3:6]

    for i in range(len(D)):
        inv_d = float(inv_den[i])
        if inv_d == 0.0:
            continue
        x0, x1 = int(x0_all[i]), int(x1_all[i])
        y0, y1 = int(y0_all[i]), int(y1_all[i])
        if x1 < x0 or y1 < y0:
            continue
        xs = np.arange(x0, x1 + 1, dtype=np.float32) + 0.5
        ys = np.arange(y0, y1 + 1, dtype=np.float32) + 0.5
        dx = xs[None, :] - float(cx[i])
        dy = ys[:, None] - float(cy[i])
        l1 = ((float(by[i]) - float(cy[i])) * dx + (float(cx[i]) - float(bx[i])) * dy) * inv_d
        l2 = ((float(cy[i]) - float(ay[i])) * dx + (float(ax_[i]) - float(cx[i])) * dy) * inv_d
        l3 = 1.0 - l1 - l2
        r = float(rand_all[i])
        inn = (l1 >= r) & (l2 >= r) & (l3 >= r)
        if not inn.any():
            continue
        iy, ix = np.nonzero(inn)
        w1 = l1[iy, ix][:, None]
        w2 = l2[iy, ix][:, None]
        w3 = l3[iy, ix][:, None]
        pt, nt = p_tris[i], n_tris[i]
        gy, gx = y0 + iy, x0 + ix
        pos_map[gy, gx] = w1 * pt[0] + w2 * pt[1] + w3 * pt[2]
        nrm_map[gy, gx] = w1 * nt[0] + w2 * nt[1] + w3 * nt[2]
        valid[gy, gx] = True

    if np.any(valid):
        nm = nrm_map[valid]
        nm /= np.linalg.norm(nm, axis=1, keepdims=True) + 1e-9
        nrm_map[valid] = nm
    return pos_map, nrm_map, valid


def _build_greenhell_badge(w_mm=420, h_mm=96):
    """Crisp trademark-free '///// GREEN HELL  •  EIFEL GT3' motorsport door badge (1 px = 1 mm, 2x SS)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # 5 dynamic slanted AMG-style speed bars in Acid-Lime + White
    for k in range(5):
        x0 = int((14 + k * 14) * SS)
        w_bar = int((8.5 - k * 0.6) * SS)
        col = (140, 252, 48, 255) if k < 3 else (246, 248, 250, 255)
        d.polygon(
            [
                (x0 + int(16 * SS), int(18 * SS)),
                (x0 + int(16 * SS) + w_bar, int(18 * SS)),
                (x0 + w_bar, int(74 * SS)),
                (x0, int(74 * SS)),
            ],
            fill=col,
        )
    f1 = _font(int(36 * SS))
    f2 = _font(int(17 * SS))
    d.text((int(104 * SS), int(16 * SS)), "GREEN HELL", font=f1, fill=(246, 248, 250, 255), stroke_width=int(2 * SS), stroke_fill=(10, 12, 14, 230))
    d.rectangle([int(104 * SS), int(58 * SS), W - int(18 * SS), int(63 * SS)], fill=(138, 252, 46, 255))
    d.text((int(104 * SS), int(67 * SS)), "OMG GT3   •   EIFEL 24H EDITION", font=f2, fill=(195, 245, 160, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_nordschleife_crest(w_mm=220, h_mm=160):
    """Stylized motorsport mountain/loop 'EIFEL' crest in acid-lime + white for rear haunch / hood corner."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Crisp dark-backed badge silhouette of sweeping circuit ribbon
    pts = [
        (36, 114), (24, 96), (38, 72), (62, 58), (82, 34), (114, 24),
        (148, 30), (178, 44), (192, 68), (174, 92), (144, 102), (110, 112),
        (76, 122), (48, 124), (36, 114),
    ]
    d.line([(x * SS, y * SS) for x, y in pts], fill=(12, 14, 16, 220), width=int(12 * SS), joint="curve")
    d.line([(x * SS, y * SS) for x, y in pts], fill=(138, 252, 46, 255), width=int(6 * SS), joint="curve")
    f = _font(int(22 * SS))
    txt = "GREEN HELL"
    bb = f.getbbox(txt)
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(128 * SS)), txt, font=f, fill=(246, 248, 250, 255), stroke_width=int(2 * SS), stroke_fill=(12, 14, 16, 220))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def build_amggt3evo_greenhell():
    size = 2048
    orig = Image.open(os.path.join(EVO_DIR, "tx_mi_mercedes_amg_gt3_evo_livery.webp")).convert("RGB")
    orig_hi = np.asarray(orig.resize((size, size), Image.LANCZOS), dtype=np.float32)

    # Separate factory UV zones with silky anti-aliased masks:
    # 1) Orange/bronze paint: strong warm red-orange (R > 105, R - B > 60)
    # 2) White/silver decals (///// OMG): high neutral luminance (min(R,G,B) > 125)
    # 3) Charcoal/carbon black stripes & vents: low luminance
    r, g, b = orig_hi[:, :, 0], orig_hi[:, :, 1], orig_hi[:, :, 2]
    max_c = np.maximum(np.maximum(r, g), b)
    min_c = np.minimum(np.minimum(r, g), b)
    sat = max_c - min_c

    # Crisp smooth mask for orange paint vs charcoal stripes vs white logos
    is_orange = np.clip(((r - b) - 38.0) / 42.0, 0.0, 1.0) * np.clip((r - 75.0) / 45.0, 0.0, 1.0)
    is_white = np.clip((min_c - 115.0) / 55.0, 0.0, 1.0) * np.clip((48.0 - sat) / 28.0, 0.0, 1.0)

    # Recolor factory orange -> deep rich satin-metallic Green Hell Magno emerald,
    # factory charcoal -> deep satin motorsport carbon black, preserving factory white ///// OMG logos!
    # Subtle micro-flake noise so Green Hell Magno feels like genuine satin-metallic paint
    rng = np.random.default_rng(42)
    flake = rng.normal(0.0, 1.6, (size, size, 1)).astype(np.float32)

    # Start with carbon-black base for dark stripes/vents, blend Green Hell emerald on paint, keep white decals bright
    # Keep factory stripe edge clean & thin (3px instead of 5px, muted inside small logos/endplates so OMG stays razor sharp)
    or_u8 = Image.fromarray((is_orange * 255.0).astype(np.uint8), "L")
    or_dil = np.asarray(or_u8.filter(ImageFilter.MaxFilter(3)), dtype=np.float32) / 255.0
    or_ero = np.asarray(or_u8.filter(ImageFilter.MinFilter(3)), dtype=np.float32) / 255.0
    stripe_edge = np.clip((or_dil - or_ero) * 1.15, 0.0, 1.0) * (1.0 - is_white)
    # Suppress lime edge halo inside the lower-right OMG endplate UV islands (x > 68% & y > 68%) so ///// OMG is crisp!
    stripe_edge[int(size * 0.68) :, int(size * 0.68) :] = 0.0
    # Also suppress lime halo inside small fender ///// OMG decals
    stripe_edge[int(size * 0.65) : int(size * 0.90), int(size * 0.12) : int(size * 0.58)] *= 0.25

    # Preserve original luminance shading on dark carbon parts slightly
    dark_shade = np.clip(max_c / 52.0, 0.45, 1.25)[:, :, None]
    carbon_layer = CARBON_BK * dark_shade

    # Green Hell Magno emerald layer modulated by original paint shading
    or_lum = np.clip(r / 172.0, 0.72, 1.16)[:, :, None]
    gh_layer = GH_BASE * or_lum + flake

    canvas = carbon_layer * (1.0 - is_orange[:, :, None]) + gh_layer * is_orange[:, :, None]
    # Crisp thin acid-lime contour highlight right along the factory carbon stripe borders!
    canvas = canvas * (1.0 - stripe_edge[:, :, None] * 0.58) + LIME_PIN * (stripe_edge[:, :, None] * 0.58)
    # Restore factory crisp white ///// OMG graphics cleanly on top
    canvas = canvas * (1.0 - is_white[:, :, None]) + WHITE_CRISP * is_white[:, :, None]

    # Now overlay 3D-exact Green Hell Magno GT R Pro refinements via 3D-UV raster bake!
    pos_map, nrm_map, valid = _raster_bake_evo(size=size)
    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        c = canvas[valid].copy()
        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
        is_or_v = is_orange[valid]
        is_wh_v = is_white[valid]

        # 1. Subtle 3D metallic satin contour depth on Green Hell emerald paint (brighter crown, deeper low flanks)
        crown = np.clip(ny, -0.35, 1.0)[:, None]
        paint_mask = (is_or_v > 0.5) & (is_wh_v < 0.2)
        if np.any(paint_mask):
            t_hi = np.clip(crown[paint_mask], 0.0, 1.0)
            t_lo = np.clip(-crown[paint_mask] * 1.4, 0.0, 1.0)
            c[paint_mask] = (
                c[paint_mask] * (1.0 - t_hi * 0.22) + GH_HI * (t_hi * 0.22)
            )
            c[paint_mask] = (
                c[paint_mask] * (1.0 - t_lo * 0.28) + GH_DARK * (t_lo * 0.28)
            )

        # 2. Exposed Satin Carbon-Black Roof Panel with twin acid-lime edge pinstripes (AMG GT R signature!)
        roof_carbon = (ny > 0.55) & (y > 1.15) & (z > -1.16) & (z < -0.05) & (ax < 0.515)
        roof_pin = (ny > 0.55) & (y > 1.14) & (z > -1.16) & (z < -0.05) & (ax >= 0.515) & (ax < 0.532)
        if np.any(roof_carbon):
            # Subtle 45-deg satin carbon weave micro-texture
            sx, sz = x[roof_carbon], z[roof_carbon]
            tw = np.sin((sx + sz) * 480.0) * np.sin((sx - sz) * 480.0)
            c[roof_carbon] = np.clip(CARBON_BK + (tw * 2.8)[:, None], 8.0, 26.0)
        c[roof_pin] = LIME_PIN

        # 3. Twin AMG GT R Pro carbon center racing stripes along the long sculpted hood (framed by crisp lime lines)
        hood_z = (ny > 0.42) & (z > 0.52) & (z < 2.22) & (y > 0.44) & (is_wh_v < 0.25)
        # Twin parallel stripes at |x| in [0.025, 0.145], flanked by crisp 11 mm acid-lime outer pinstripe
        hood_stripe = hood_z & (ax > 0.025) & (ax < 0.145)
        hood_lime = hood_z & (((ax >= 0.145) & (ax < 0.159)) | ((ax > 0.014) & (ax <= 0.025)))
        if np.any(hood_stripe):
            sx, sz = x[hood_stripe], z[hood_stripe]
            tw = np.sin((sx + sz) * 480.0) * np.sin((sx - sz) * 480.0)
            c[hood_stripe] = np.clip(CARBON_BK + (tw * 2.5)[:, None], 8.0, 26.0)
        c[hood_lime] = LIME_PIN

        # 4. Crisp satin carbon-black side mirror housings with subtle acid-lime highlight edge
        mirrors = (ax > 0.84) & (y > 0.81) & (y < 0.99) & (z > -0.14) & (z < 0.36)
        c[mirrors] = CARBON_BK
        mirror_pin = mirrors & (np.abs(y - 0.895) < 0.011) & (nz > 0.15)
        c[mirror_pin] = LIME_PIN

        # 5. Crisp acid-lime leading edge stripe on rear wing endplates & wing trailing edge
        wing_ep_lime = (y > 1.02) & (y < 1.26) & (z < -1.90) & (ax >= 0.935) & (np.abs(y - 1.045) < 0.014)
        c[wing_ep_lime] = LIME_PIN
        wing_edge_lime = (y > 1.15) & (z < -2.31) & (ax < 0.93)
        c[wing_edge_lime] = LIME_PIN

        # 6. Lower side rocker crisp acid-lime trim line
        seite = (ax > 0.72) & (np.abs(nx) > 0.30)
        rocker_lime = seite & (z > -0.95) & (z < 0.92) & (y > 0.172) & (y < 0.194)
        c[rocker_lime] = LIME_PIN

        # 7. Crisp trademark-free '///// GREEN HELL  •  OMG GT3' badge on clean smooth lower door panel (zero slash overlap!)
        badge = _build_greenhell_badge(420, 96)
        H_b, W_b = badge.shape[:2]
        door_m = seite & (y > 0.22) & (y < 0.36) & (z > -0.58) & (z < 0.22)
        if np.any(door_m):
            xm, ym, zm = x[door_m], y[door_m], z[door_m]
            u_b = np.where(xm > 0.0, -0.18 - zm, zm + 0.18) * 1000.0 + W_b * 0.5
            v_b = (0.292 - ym) * 1000.0 + H_b * 0.5
            rgb_b, a_b = _sample_rgba(badge, u_b, v_b)
            nz_b = a_b > 1e-4
            if np.any(nz_b):
                idx_b = np.flatnonzero(door_m)[nz_b]
                c[idx_b] = c[idx_b] * (1.0 - a_b[nz_b, None]) + rgb_b[nz_b] * a_b[nz_b, None]

        # 8. Stylized Nordschleife 'GREEN HELL' crest on clean wide emerald rear haunch above rear wheel arch!
        crest = _build_nordschleife_crest(210, 150)
        H_c, W_c = crest.shape[:2]
        rear_m = seite & (y > 0.68) & (y < 0.90) & (z > -1.56) & (z < -1.10)
        if np.any(rear_m):
            xm, ym, zm = x[rear_m], y[rear_m], z[rear_m]
            u_c = np.where(xm > 0.0, -1.33 - zm, zm + 1.33) * 1000.0 + W_c * 0.5
            v_c = (0.79 - ym) * 1000.0 + H_c * 0.5
            rgb_c, a_c = _sample_rgba(crest, u_c, v_c)
            nz_c = a_c > 1e-4
            if np.any(nz_c):
                idx_c = np.flatnonzero(rear_m)[nz_c]
                c[idx_c] = c[idx_c] * (1.0 - a_c[nz_c, None]) + rgb_c[nz_c] * a_c[nz_c, None]

        canvas[valid] = c

    out_im = Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB")
    out_path = os.path.join(EVO_DIR, "amggt3evo_livree_greenhell.webp")
    out_im.save(out_path, "WEBP", quality=90, method=6)
    print(f"[amggt3evo] greenhell livery -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")

    # Bright AMG Ceramic-Brake Yellow Calipers (preserving dark metallic bolts/recesses!)
    cal_orig = np.asarray(
        Image.open(os.path.join(EVO_DIR, "tx_mi_mercedes_amg_gt3_evo_caliper_inst.webp")).convert("RGB"),
        dtype=np.float32,
    )
    lum_c = (0.299 * cal_orig[:, :, 0] + 0.587 * cal_orig[:, :, 1] + 0.114 * cal_orig[:, :, 2]) / 255.0
    # Paint mid-bright caliper body surfaces vivid AMG racing yellow, keep very dark bolts/recesses dark grey
    body_w = np.clip((lum_c - 0.24) / 0.22, 0.0, 1.0)[:, :, None]
    yellow_cal = np.clip(lum_c[:, :, None] * np.array([390.0, 322.0, 36.0], dtype=np.float32), 0.0, 255.0)
    cal_out = cal_orig * (1.0 - body_w) + yellow_cal * body_w
    cal_path = os.path.join(EVO_DIR, "amggt3evo_caliper_gelb.webp")
    Image.fromarray(np.clip(np.round(cal_out), 0, 255).astype(np.uint8), "RGB").save(cal_path, "WEBP", quality=88, method=6)
    print(f"[amggt3evo] yellow caliper -> {cal_path} ({os.path.getsize(cal_path) // 1024} KB)")

    # Satin-Black Forged Rims with subtle Green Hell emerald center-lock accent + clean trademark-free hub (removes red BBS)
    rim_orig = np.asarray(
        Image.open(os.path.join(EVO_DIR, "tx_mi_mercedes_amg_gt3_evo_rim_inst.webp")).convert("RGB"),
        dtype=np.float32,
    )
    rim_out = rim_orig.copy()
    # Darken spokes slightly into sleek obsidian satin black, tint bronze center-lock nut subtle green-tinted dark titanium
    rr, rg, rb = rim_out[:, :, 0], rim_out[:, :, 1], rim_out[:, :, 2]
    # Remove red/white 'BBS' patch around x=680..740, y=280..370
    bbs_red = (rr > 140) & (rr > rg * 1.4) & (rr > rb * 1.4)
    bbs_box = np.zeros(rr.shape, dtype=bool)
    H_r, W_r = rr.shape
    bbs_box[int(H_r * 0.26) : int(H_r * 0.38), int(W_r * 0.67) : int(W_r * 0.76)] = True
    bbs_clean = bbs_box & ((rr > 90) | bbs_red)
    rim_out[bbs_clean] = np.array([38.0, 40.0, 44.0], dtype=np.float32)
    # Darken rim spokes for aggressive Night-Package look while keeping center-lock hardware crisp
    rim_out = np.clip(rim_out * 0.78, 0.0, 255.0)
    # Subtle emerald-lime ring on center-lock hex flange (bottom-right UV quadrant)
    yy_r, xx_r = np.mgrid[0:H_r, 0:W_r]
    dist_cl = np.hypot(xx_r - W_r * 0.818, yy_r - H_r * 0.822)
    ring_cl = (dist_cl > W_r * 0.078) & (dist_cl < W_r * 0.092)
    rim_out[ring_cl] = np.array([48.0, 178.0, 56.0], dtype=np.float32)
    rim_path = os.path.join(EVO_DIR, "amggt3evo_rim_greenhell.webp")
    Image.fromarray(np.clip(np.round(rim_out), 0, 255).astype(np.uint8), "RGB").save(rim_path, "WEBP", quality=88, method=6)
    print(f"[amggt3evo] satin-black rim -> {rim_path} ({os.path.getsize(rim_path) // 1024} KB)")

    # Update img/autos/amggt3evo/auto.json with livree block (Green Hell Magno default + Original selectable!)
    aj_path = os.path.join(EVO_DIR, "auto.json")
    meta = json.load(open(aj_path, encoding="utf-8"))
    meta["livree"] = {
        "paint": "tx_mi_mercedes_amg_gt3_evo_livery.webp",
        "list": [
            {
                "id": "greenhell",
                "name": "Green Hell Magno",
                "tex": "amggt3evo_livree_greenhell.webp",
                "vorschau": "vorschau.webp",
                "radTex": {
                    "tx_mi_mercedes_amg_gt3_evo_rim_inst.webp": "amggt3evo_rim_greenhell.webp",
                },
                "anbauTex": {
                    "tx_mi_mercedes_amg_gt3_evo_caliper_inst.webp": "amggt3evo_caliper_gelb.webp",
                },
            }
        ],
    }
    with open(aj_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    # Create placeholder vorschau_original.webp if missing so vorschau_einheitlich.py renders BOTH vorschau.webp & vorschau_original.webp
    vo = os.path.join(EVO_DIR, "vorschau_original.webp")
    if not os.path.isfile(vo):
        open(vo, "wb").write(open(os.path.join(EVO_DIR, "vorschau.webp"), "rb").read())
    print("[amggt3evo] auto.json updated with Green Hell Magno livery")


def build_amggt_greenhell():
    """Add Night-Package 'Green Hell Magno' + satin-black forged rims to Mercedes-AMG GT (Gnen54)."""
    gh_path = os.path.join(GT_DIR, "amggt_livree_greenhell.png")
    Image.new("RGB", (4, 4), (34, 154, 44)).save(gh_path, "PNG")
    rim_path = os.path.join(GT_DIR, "amggt_felge_schwarz.png")
    Image.new("RGB", (4, 4), (32, 34, 38)).save(rim_path, "PNG")

    aj_path = os.path.join(GT_DIR, "auto.json")
    meta = json.load(open(aj_path, encoding="utf-8"))
    meta["livree"] = {
        "paint": "amggt_rot.png",
        "list": [
            {
                "id": "greenhell",
                "name": "Green Hell Magno",
                "tex": "amggt_livree_greenhell.png",
                "vorschau": "vorschau.webp",
                "radTex": {
                    "amggt_felge.png": "amggt_felge_schwarz.png",
                },
            }
        ],
    }
    with open(aj_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    vo = os.path.join(GT_DIR, "vorschau_original.webp")
    if not os.path.isfile(vo):
        open(vo, "wb").write(open(os.path.join(GT_DIR, "vorschau.webp"), "rb").read())
    print(f"[amggt] Green Hell Magno + satin-black rims written & auto.json updated")


def main():
    build_amggt3evo_greenhell()
    build_amggt_greenhell()


if __name__ == "__main__":
    main()
