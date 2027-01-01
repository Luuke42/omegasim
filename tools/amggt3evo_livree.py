#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Mercedes-AMG GT3 Evo 2020 (amggt3evo) & Mercedes-AMG GT (amggt)
AAA 2048x2048 Livery Generator (100% trademark-free, featuring OMEGA / OMEGASIM).

Generates for amggt3evo (4 custom liveries, no legacy default):
1) greenhell -> 'Green Hell Magno' (vorschau.webp):
   - Authentic satin-metallic Nuerburgring 'Green Hell Magno' venom emerald green
   - Satin carbon roof, twin GT R Pro hood stripes, crisp acid-lime pinstripes, ///// OMG
   - Yellow ceramic brake calipers + satin-black rims with emerald center-lock ring
2) mamba -> 'Mamba #22 (Gelb / Gruen)' (vorschau_mamba.webp):
   - Faithful to DTM #22 reference photos (trademark-free):
   - Electric neon-yellow bodywork & roof, big organic yellow-filled reptile scales with thick
     dark-emerald outlines around nose, front fenders, side skirts, rear wheel arches & rear bumper
   - Fierce snarling emerald viper jaws + sharp ivory fangs around the side aero gills & front grille
   - OMEGA / 22 / GT3 door numberplate + iconic dark-green MAMBA RACING door box
   - Bold green MAMBA RACING on hood, roof & rear deck; FRANELLI & APEX race tabs
   - Satin-black carbon rear wing with bold white ///// OMG & OMEGA GT3 endplates
3) eifel -> 'Eifel 24h #4 (Blau / Gelb)' (vorschau_eifel.webp):
   - Faithful to N24h #4 Blue/Black/Yellow reference photos (trademark-free):
   - Electric sky-azure blue front, hood, roof, upper doors & lower rear bumper
   - Razor-sharp matte charcoal-black diagonal rear split across rear door, C-pillar & rear haunches
   - Vivid electric-yellow Panamericana grille surround, side gill contour, lower rocker line & hood stripes
   - Giant bold yellow 'OMEGASIM' across the blue/black door split + 'OMEGASIM' on rear bumper corners
   - Authentic N24h '#4' (EIFEL 24H / 4 / OMEGA) door plate, white '///// OMG' on hood, trunk & wing
   - Sky-blue wing endplates with yellow top border & white '///// OMG'; sky-blue center-lock black rims
4) nacht -> 'Omega #77 (Nachtblau / Gelb)' (vorschau_nacht.webp):
   - Faithful to GT Open #77 Midnight-Navy/Yellow reference photos (trademark-free):
   - Deep indigo midnight-navy bodywork with subtle diagonal royal-blue racing micro-weave
   - Jagged electric-yellow & ice-white dynamic paint-brush energy splashes surging from front nose
     across hood, fenders, lower doors, rear wheel arches & rear bumper
   - Bold italic electric-yellow 'OMEGASIM' across both doors, hood nose, roof, rear bumper & navy wing endplates
   - Crisp white '#77' (GT OMEGA) door plate, white APEX RACING TEAM front-fender badge, FRANELLI tabs
   - Satin-black carbon rear wing with bold white '///// OMG'; stealth matte-black forged rims

Generates for amggt (1 custom livery, no legacy red default):
- greenhell -> 'Green Hell Magno' + satin-black forged rims

Syncs livree blocks into BOTH auto.json and auto_perf.json for amggt3evo & amggt.

Usage:
    python tools/amggt3evo_livree.py
"""

import json
import math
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

# Shared
CARBON_BK = np.array([15.0, 17.0, 20.0], dtype=np.float32)
WHITE_CRISP = np.array([246.0, 248.0, 252.0], dtype=np.float32)

# 1) Green Hell Magno palette
GH_BASE = np.array([34.0, 152.0, 44.0], dtype=np.float32)
GH_HI = np.array([62.0, 192.0, 58.0], dtype=np.float32)
GH_DARK = np.array([18.0, 102.0, 28.0], dtype=np.float32)
LIME_PIN = np.array([138.0, 252.0, 46.0], dtype=np.float32)

# 2) Mamba #22 palette (exact DTM #22 electric neon-yellow + emerald green)
MAMBA_YEL = np.array([250.0, 224.0, 18.0], dtype=np.float32)
MAMBA_YEL_HI = np.array([255.0, 244.0, 96.0], dtype=np.float32)
MAMBA_YEL_SH = np.array([216.0, 186.0, 8.0], dtype=np.float32)
MAMBA_GRN = np.array([18.0, 154.0, 56.0], dtype=np.float32)
MAMBA_GRN_OUT = np.array([8.0, 74.0, 26.0], dtype=np.float32)
MAMBA_GRN_HI = np.array([46.0, 198.0, 78.0], dtype=np.float32)

# 3) Eifel 24h #4 palette (exact N24h #4 electric sky-azure blue + satin matte-black + electric yellow)
SKY_BLU = np.array([34.0, 156.0, 236.0], dtype=np.float32)
SKY_BLU_HI = np.array([76.0, 192.0, 255.0], dtype=np.float32)
SKY_BLU_DK = np.array([16.0, 106.0, 186.0], dtype=np.float32)
MATTE_BLK = np.array([28.0, 31.0, 36.0], dtype=np.float32)
MATTE_BLK_HI = np.array([44.0, 48.0, 54.0], dtype=np.float32)
MATTE_BLK_DK = np.array([16.0, 18.0, 22.0], dtype=np.float32)
EIFEL_YEL = np.array([250.0, 222.0, 18.0], dtype=np.float32)

# 4) Omega #77 palette (exact #77 deep indigo midnight-navy + electric yellow + crisp white)
NAVY_BASE = np.array([26.0, 36.0, 92.0], dtype=np.float32)
NAVY_HI = np.array([44.0, 62.0, 146.0], dtype=np.float32)
NAVY_DK = np.array([14.0, 20.0, 56.0], dtype=np.float32)
NAVY_YEL = np.array([252.0, 208.0, 18.0], dtype=np.float32)
NAVY_YEL_HI = np.array([255.0, 232.0, 76.0], dtype=np.float32)

# 5) Omega #1 Pink / Blue palette (exact DTM #1 bubblegum pink + crisp white + royal cobalt blue + crimson endplates!)
PINK_BASE = np.array([248.0, 134.0, 192.0], dtype=np.float32)
PINK_HI = np.array([255.0, 174.0, 218.0], dtype=np.float32)
PINK_DK = np.array([212.0, 92.0, 154.0], dtype=np.float32)
PINK_BLU = np.array([18.0, 86.0, 198.0], dtype=np.float32)
PINK_BLU_HI = np.array([42.0, 128.0, 236.0], dtype=np.float32)
PINK_BLU_DK = np.array([10.0, 52.0, 136.0], dtype=np.float32)
PINK_RED_EP = np.array([178.0, 26.0, 34.0], dtype=np.float32)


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


def _font_italic(size):
    for p in (
        "C:/Windows/Fonts/arialbi.ttf",
        "C:/Windows/Fonts/ariblk.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "DejaVuSans-BoldOblique.ttf",
    ):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _font_narrow(size):
    for p in (
        "C:/Windows/Fonts/impact.ttf",
        "C:/Windows/Fonts/ariblk.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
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


def _blend_plate(c, mask, plate, u_fn, v_fn):
    if not np.any(mask):
        return
    u = u_fn()
    v = v_fn()
    rgb, a = _sample_rgba(plate, u, v)
    nz = a > 1e-4
    if np.any(nz):
        idx = np.flatnonzero(mask)[nz]
        c[idx] = c[idx] * (1.0 - a[nz, None]) + rgb[nz] * a[nz, None]


def _dilate_uv_gutters(canvas, valid, iters=10):
    out = canvas.copy()
    v = valid.copy()
    for _ in range(iters):
        inv = ~v
        if not np.any(inv):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(v.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sv = np.roll(np.roll(v, dy, axis=0), dx, axis=1)
            sc = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            if dy == 1:
                sv[0, :] = False
            elif dy == -1:
                sv[-1, :] = False
            if dx == 1:
                sv[:, 0] = False
            elif dx == -1:
                sv[:, -1] = False
            m = inv & sv
            if np.any(m):
                acc[m] += sc[m]
                cnt[m] += 1.0
        upd = cnt > 0.0
        if not np.any(upd):
            break
        out[upd] = acc[upd] / cnt[upd, None]
        v[upd] = True
    return out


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


def _carbon_weave(x, z, base=CARBON_BK, amp=2.8):
    tw = np.sin((x + z) * 480.0) * np.sin((x - z) * 480.0)
    return np.clip(base + (tw * amp)[:, None], 7.0, 28.0)


def _voronoi_reptile_scales_2d(u, v, cell_u=0.145, cell_v=0.095, jitter=0.28, seed=22):
    su = u / cell_u
    sv = v / cell_v
    iu0 = np.floor(su).astype(np.int32)
    iv0 = np.floor(sv).astype(np.int32)

    d1 = np.full(len(u), 1e9, dtype=np.float32)
    d2 = np.full(len(u), 1e9, dtype=np.float32)
    best_dv = np.zeros(len(u), dtype=np.float32)
    best_h = np.zeros(len(u), dtype=np.float32)

    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            ci = iu0 + di
            cj = iv0 + dj
            stagger = (cj & 1).astype(np.float32) * 0.48
            ci64 = ci.astype(np.int64)
            cj64 = cj.astype(np.int64)
            h1 = (ci64 * 374761393 + cj64 * 668265263 + int(seed) * 1442695041) & 0x7FFFFFFF
            h1 = ((h1 ^ (h1 >> 13)) * 1274126177) & 0x7FFFFFFF
            h2 = ((h1 ^ (h1 >> 16)) * 2246822519) & 0x7FFFFFFF
            ru = (h1 % 10000).astype(np.float32) / 10000.0
            rv = (h2 % 10000).astype(np.float32) / 10000.0

            pu = ci.astype(np.float32) + stagger + 0.5 + (ru - 0.5) * jitter * 2.0
            pv = cj.astype(np.float32) + 0.5 + (rv - 0.5) * jitter * 2.0

            du = su - pu
            dv = sv - pv
            dist = np.sqrt(du * du + dv * dv * 1.12)

            better1 = dist < d1
            better2 = (~better1) & (dist < d2)
            if np.any(better1):
                d2[better1] = d1[better1]
                d1[better1] = dist[better1]
                best_dv[better1] = dv[better1]
                best_h[better1] = ru[better1]
            if np.any(better2):
                d2[better2] = dist[better2]

    edge_dist = np.clip((d2 - d1) * 0.5, 0.0, 1.0)
    return edge_dist, best_dv, best_h


def _shade_mamba_scales(base_rgb, edge_dist, dy_rel, cell_h, strength):
    out_w = np.clip((0.088 - edge_dist) / 0.030, 0.0, 1.0)
    bezel_w = np.clip((0.155 - edge_dist) / 0.055, 0.0, 1.0) * (1.0 - out_w)
    top_hi = np.clip((dy_rel + 0.05) * 1.5, 0.0, 1.0) * np.clip((edge_dist - 0.12) / 0.14, 0.0, 1.0)
    bot_grn = np.clip((-dy_rel - 0.08) * 1.8, 0.0, 1.0) * np.clip((edge_dist - 0.06) / 0.10, 0.0, 1.0)

    tone = (0.94 + cell_h * 0.12)[:, None]
    scale_col = np.clip(MAMBA_YEL * tone, 0.0, 255.0)
    scale_col = scale_col * (1.0 - top_hi[:, None] * 0.52) + MAMBA_YEL_HI * (top_hi[:, None] * 0.52)
    scale_col = scale_col * (1.0 - bot_grn[:, None] * 0.40) + MAMBA_GRN_HI * (bot_grn[:, None] * 0.40)
    scale_col = scale_col * (1.0 - bezel_w[:, None] * 0.85) + MAMBA_GRN * (bezel_w[:, None] * 0.85)
    scale_col = scale_col * (1.0 - out_w[:, None] * 0.96) + MAMBA_GRN_OUT * (out_w[:, None] * 0.96)

    w = np.clip(strength, 0.0, 1.0)[:, None]
    return base_rgb * (1.0 - w) + scale_col * w


# ---------------------------------------------------------------------------
# SHARED MOTORSPORT DECAL PLATES (2x supersampled, 100% trademark-free)
# ---------------------------------------------------------------------------

def _build_greenhell_badge(w_mm=420, h_mm=96):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for k in range(5):
        x0 = int((14 + k * 14) * SS)
        w_bar = int((8.5 - k * 0.6) * SS)
        col = (140, 252, 48, 255) if k < 3 else (246, 248, 250, 255)
        d.polygon(
            [(x0 + int(16 * SS), int(18 * SS)), (x0 + int(16 * SS) + w_bar, int(18 * SS)), (x0 + w_bar, int(74 * SS)), (x0, int(74 * SS))],
            fill=col,
        )
    f1 = _font(int(36 * SS))
    f2 = _font(int(17 * SS))
    d.text((int(104 * SS), int(16 * SS)), "GREEN HELL", font=f1, fill=(246, 248, 250, 255), stroke_width=int(2 * SS), stroke_fill=(10, 12, 14, 230))
    d.rectangle([int(104 * SS), int(58 * SS), W - int(18 * SS), int(63 * SS)], fill=(138, 252, 46, 255))
    d.text((int(104 * SS), int(67 * SS)), "MERCORA GT   •   EIFEL 24H EDITION", font=f2, fill=(195, 245, 160, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_nordschleife_crest(w_mm=220, h_mm=160, line_col=(138, 252, 46, 255), label="GREEN HELL", text_col=(246, 248, 250, 255)):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pts = [
        (36, 114), (24, 96), (38, 72), (62, 58), (82, 34), (114, 24),
        (148, 30), (178, 44), (192, 68), (174, 92), (144, 102), (110, 112),
        (76, 122), (48, 124), (36, 114),
    ]
    d.line([(x * SS, y * SS) for x, y in pts], fill=(10, 12, 16, 235), width=int(13 * SS), joint="curve")
    d.line([(x * SS, y * SS) for x, y in pts], fill=line_col, width=int(6 * SS), joint="curve")
    f = _font(int(22 * SS))
    bb = f.getbbox(label)
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(128 * SS)), label, font=f, fill=text_col, stroke_width=int(2 * SS), stroke_fill=(10, 12, 16, 230))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_omg_banner(w_px=1024, h_px=220, text_col=(246, 248, 250, 255), bar_col=None, sub_label="MERCORA"):
    """Crisp motorsport '///// MERCORA' banner for rear wing, hood, rear bumper & endplates."""
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bar_col is None:
        bar_col = text_col
    f = _font(int((104 if len(sub_label) > 4 else 128) * SS))
    bb = f.getbbox(sub_label)
    tw = bb[2] - bb[0]
    th = bb[3] - bb[1]
    bars_w = int(210 * SS)
    gap = int(26 * SS)
    total_w = bars_w + gap + tw
    start_x = (W - total_w) // 2
    cy_top = int(38 * SS)
    cy_bot = H - int(38 * SS)
    slant = int(52 * SS)
    for k in range(5):
        bx = start_x + int(k * 36 * SS)
        bw = int((24 - k * 1.4) * SS)
        d.polygon([(bx + slant, cy_top), (bx + slant + bw, cy_top), (bx + bw, cy_bot), (bx, cy_bot)], fill=bar_col)
    tx = start_x + bars_w + gap - bb[0]
    ty = (H - th) // 2 - bb[1]
    d.text((tx, ty), sub_label, font=f, fill=text_col)
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_wordmark(text, w_px=760, h_px=180, fill=(252, 224, 18, 255), stroke=None, stroke_w=0, italic=False, font_size=118):
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font_italic(int(font_size * SS)) if italic else _font(int(font_size * SS))
    bb = f.getbbox(text)
    tw = bb[2] - bb[0]
    th = bb[3] - bb[1]
    tx = (W - tw) // 2 - bb[0]
    ty = (H - th) // 2 - bb[1]
    if stroke and stroke_w > 0:
        d.text((tx, ty), text, font=f, fill=fill, stroke_width=int(stroke_w * SS), stroke_fill=stroke)
    else:
        d.text((tx, ty), text, font=f, fill=fill)
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_franelli_tab(w_mm=220, h_mm=72, style="yellow_red"):
    """Crisp trademark-free 'FRANELLI' tyre sponsor tab (yellow/red or blue/white)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if style == "blue_yellow":
        d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)], fill=(20, 66, 178, 255), outline=(246, 248, 252, 255), width=int(4 * SS))
        d.rectangle([int(10 * SS), int(10 * SS), int(34 * SS), H - int(10 * SS)], fill=(252, 214, 18, 255))
        f = _font(int(34 * SS))
        bb = f.getbbox("FRANELLI")
        d.text((int(44 * SS) - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), "FRANELLI", font=f, fill=(248, 250, 252, 255))
    else:
        d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)], fill=(250, 212, 16, 255), outline=(14, 16, 20, 255), width=int(4 * SS))
        d.rectangle([int(14 * SS), int(12 * SS), W - int(14 * SS), int(22 * SS)], fill=(214, 22, 26, 255))
        f = _font(int(36 * SS))
        bb = f.getbbox("FRANELLI")
        d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(26 * SS) - bb[1]), "FRANELLI", font=f, fill=(214, 22, 26, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_apex_badge(w_mm=240, h_mm=104, fg=(16, 18, 22, 255), sub="MOTORSPORT"):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(int(48 * SS))
    f2 = _font(int(22 * SS))
    bb1 = f1.getbbox("APEX")
    d.text(((W - (bb1[2] - bb1[0])) // 2 - bb1[0], int(10 * SS) - bb1[1]), "APEX", font=f1, fill=fg)
    bb2 = f2.getbbox(sub)
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(64 * SS) - bb2[1]), sub, font=f2, fill=fg)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_endplate_badge(w_px=360, h_px=220, line1="OMEGA", line2="GT-CUP", col1=(248, 250, 252, 255), col2=(252, 224, 20, 255), bar_col=(22, 168, 62, 255)):
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(int(64 * SS))
    f2 = _font(int(58 * SS))
    bb1 = f1.getbbox(line1)
    d.text(((W - (bb1[2] - bb1[0])) // 2 - bb1[0], int(34 * SS) - bb1[1]), line1, font=f1, fill=col1)
    d.rectangle([int(36 * SS), int(108 * SS), W - int(36 * SS), int(120 * SS)], fill=bar_col)
    bb2 = f2.getbbox(line2)
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(134 * SS) - bb2[1]), line2, font=f2, fill=col2)
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


# --- Mamba #22 plates (two separate plates so #22 is ALWAYS forward & MAMBA RACING is ALWAYS rearward on BOTH sides!) ---

def _build_mamba_plate_22(w_mm=390, h_mm=330):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    px0, py0, px1, py1 = int(12 * SS), int(12 * SS), W - int(12 * SS), H - int(12 * SS)
    d.rectangle([px0 - int(6 * SS), py0 - int(6 * SS), px1 + int(6 * SS), py1 + int(6 * SS)], fill=(8, 72, 26, 255))
    top_h = int(76 * SS)
    bot_h = int(72 * SS)
    d.rectangle([px0, py0, px1, py0 + top_h], fill=(12, 114, 42, 255))
    d.rectangle([px0, py0 + top_h, px1, py1 - bot_h], fill=(246, 248, 250, 255))
    d.rectangle([px0, py1 - bot_h, px1, py1], fill=(250, 224, 18, 255))

    f_hdr = _font(int(44 * SS))
    bb = f_hdr.getbbox("SOLANGOL")
    d.text(((px0 + px1 - (bb[2] - bb[0])) // 2 - bb[0], py0 + (top_h - (bb[3] - bb[1])) // 2 - bb[1]), "SOLANGOL", font=f_hdr, fill=(248, 250, 252, 255))

    f_num = _font_narrow(int(146 * SS))
    bb = f_num.getbbox("22")
    d.text(((px0 + px1 - (bb[2] - bb[0])) // 2 - bb[0], py0 + top_h + ((py1 - bot_h - (py0 + top_h)) - (bb[3] - bb[1])) // 2 - bb[1]), "22", font=f_num, fill=(14, 16, 20, 255))

    f_bot = _font(int(48 * SS))
    bb = f_bot.getbbox("GT-CUP")
    d.text(((px0 + px1 - (bb[2] - bb[0])) // 2 - bb[0], py1 - bot_h + (bot_h - (bb[3] - bb[1])) // 2 - bb[1]), "GT-CUP", font=f_bot, fill=(14, 16, 20, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_mamba_sponsor_box(w_mm=660, h_mm=300):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    sx0, sy0, sx1, sy1 = int(10 * SS), int(10 * SS), W - int(10 * SS), H - int(10 * SS)
    d.rectangle([sx0, sy0, sx1, sy1], fill=(12, 118, 44, 255), outline=(8, 76, 28, 255), width=int(6 * SS))
    f_big1 = _font(int(116 * SS))
    f_big2 = _font(int(114 * SS))
    for txt, fnt, y_mid in (("MAMBA", f_big1, sy0 + int(76 * SS)), ("RACING", f_big2, sy0 + int(204 * SS))):
        bb = fnt.getbbox(txt)
        d.text(((sx0 + sx1 - (bb[2] - bb[0])) // 2 - bb[0], y_mid - (bb[3] - bb[1]) // 2 - bb[1]), txt, font=fnt, fill=(252, 228, 20, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_mamba_stacked_logo(w_mm=560, h_mm=240, fill_col=(12, 116, 44, 255), outline_col=(250, 228, 26, 220)):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(int(104 * SS))
    f2 = _font(int(96 * SS))
    for txt, fnt, yc in (("MAMBA", f1, int(66 * SS)), ("RACING", f2, int(172 * SS))):
        bb = fnt.getbbox(txt)
        d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], yc - (bb[3] - bb[1]) // 2 - bb[1]), txt, font=fnt, fill=fill_col, stroke_width=int(5 * SS), stroke_fill=outline_col)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_mamba_side_jaw(w_mm=780, h_mm=340):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    P = lambda pts: [(int(x * SS), int(y * SS)) for x, y in pts]

    mouth_bg = [(80, 122), (240, 108), (470, 92), (650, 98), (725, 138), (695, 222), (510, 260), (260, 270), (60, 250)]
    d.polygon(P(mouth_bg), fill=(10, 48, 22, 235))

    lower_jaw = [(0, 240), (140, 236), (340, 226), (510, 198), (620, 174), (665, 198), (560, 256), (360, 294), (140, 312), (0, 316)]
    d.polygon(P(lower_jaw), fill=(18, 166, 62, 255), outline=(8, 72, 26, 255))
    lip_hi = [(20, 250), (190, 245), (360, 235), (505, 210), (595, 190), (575, 212), (410, 254), (190, 272), (20, 274)]
    d.polygon(P(lip_hi), fill=(62, 218, 92, 255))

    upper_jaw = [(160, 108), (340, 82), (545, 72), (695, 86), (760, 118), (715, 140), (580, 118), (420, 122), (250, 142)]
    d.polygon(P(upper_jaw), fill=(14, 134, 48, 255), outline=(7, 62, 22, 255))

    for x0, y0, x1, y1 in [(240, 136, 370, 182), (330, 126, 460, 174), (420, 120, 535, 166)]:
        d.line([(int(x0 * SS), int(y0 * SS)), (int(x1 * SS), int(y1 * SS))], fill=(7, 68, 24, 245), width=int(14 * SS))

    for fpts in [
        [(652, 112), (710, 118), (694, 216), (664, 164)],
        [(564, 104), (610, 108), (590, 178), (568, 142)],
        [(486, 108), (522, 110), (506, 158), (488, 134)],
    ]:
        d.polygon(P(fpts), fill=(250, 252, 246, 255), outline=(12, 34, 18, 255))
        d.line(P([fpts[0], fpts[2]]), fill=(212, 224, 206, 255), width=int(3 * SS))

    for fpts in [
        [(536, 208), (568, 198), (562, 160), (534, 188)],
        [(458, 226), (488, 218), (480, 186), (456, 208)],
    ]:
        d.polygon(P(fpts), fill=(248, 250, 244, 255), outline=(12, 34, 18, 255))

    d.polygon(P([(530, 56), (592, 28), (648, 42), (618, 72), (558, 76)]), fill=(18, 22, 18, 255))
    d.polygon(P([(544, 55), (592, 35), (636, 46), (612, 66), (562, 69)]), fill=(245, 58, 24, 255))
    d.polygon(P([(564, 52), (592, 41), (618, 48), (602, 61), (572, 62)]), fill=(255, 228, 36, 255))
    d.polygon(P([(588, 37), (598, 38), (595, 66), (586, 65)]), fill=(10, 12, 12, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


# --- Eifel 24h #4 plates (exact N24h #4 Sky-Blue / Matte-Black / Yellow OMEGASIM!) ---

def _build_eifel_door_plate(w_mm=430, h_mm=330):
    """Exact N24h #4 numberplate: yellow top ('EIFEL 24H'), white center ('4'), green bottom ('24H OMEGA'), yellow border."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Bright yellow outer frame (matches #4 reference photo!)
    d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)], fill=(250, 222, 18, 255))
    top_h = int(68 * SS)
    bot_h = int(78 * SS)
    # Top yellow strip with crisp black inner bar -> 'EIFEL 24H'
    d.rectangle([int(14 * SS), int(12 * SS), W - int(14 * SS), int(12 * SS) + top_h], fill=(24, 28, 34, 255))
    # Center white plate -> '4'
    d.rectangle([int(14 * SS), int(16 * SS) + top_h, W - int(14 * SS), H - int(16 * SS) - bot_h], fill=(248, 250, 252, 255))
    # Bottom emerald-green N24h strip -> '24H OMEGA'
    d.rectangle([int(14 * SS), H - int(12 * SS) - bot_h, W - int(14 * SS), H - int(12 * SS)], fill=(16, 134, 54, 255))

    f_hdr = _font(int(42 * SS))
    bb = f_hdr.getbbox("EIFEL 24H")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(12 * SS) + (top_h - (bb[3] - bb[1])) // 2 - bb[1]), "EIFEL 24H", font=f_hdr, fill=(252, 226, 22, 255))

    f_num = _font_narrow(int(156 * SS))
    bb = f_num.getbbox("4")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(16 * SS) + top_h + ((H - int(32 * SS) - top_h - bot_h) - (bb[3] - bb[1])) // 2 - bb[1]), "4", font=f_num, fill=(18, 20, 24, 255))

    f_bot = _font(int(44 * SS))
    bb = f_bot.getbbox("24H GT")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], H - int(12 * SS) - bot_h + (bot_h - (bb[3] - bb[1])) // 2 - bb[1]), "24H GT", font=f_bot, fill=(248, 250, 252, 255))

    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_eifel_roof_num(w_px=340, h_px=340):
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(24 * SS), int(24 * SS), W - int(24 * SS), H - int(24 * SS)], fill=(248, 250, 252, 245), outline=(250, 222, 18, 255), width=int(14 * SS))
    f = _font_narrow(int(215 * SS))
    bb = f.getbbox("4")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), "4", font=f, fill=(18, 22, 28, 255))
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_gt_challenge_crest(w_mm=190, h_mm=190):
    """Round white motorsport GT Challenge badge on front fender (replaces IGTC roundel on #4)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([int(8 * SS), int(8 * SS), W - int(8 * SS), H - int(8 * SS)], fill=(248, 250, 252, 255), outline=(22, 42, 92, 255), width=int(6 * SS))
    f1 = _font(int(58 * SS))
    f2 = _font(int(24 * SS))
    bb1 = f1.getbbox("GT")
    d.text(((W - (bb1[2] - bb1[0])) // 2 - bb1[0], int(46 * SS) - bb1[1]), "GT", font=f1, fill=(214, 28, 36, 255))
    bb2 = f2.getbbox("GT SERIES")
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(116 * SS) - bb2[1]), "GT SERIES", font=f2, fill=(18, 32, 74, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


# --- Omega #77 plates (exact #77 Midnight Navy / Yellow Brush-Stroke OMEGASIM!) ---

def _build_nacht_door_plate(w_mm=400, h_mm=340):
    """Exact #77 crisp white numberplate with 'GT OMEGA' top bar & bold black condensed '77'."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)], fill=(248, 250, 252, 255), outline=(22, 32, 78, 255), width=int(6 * SS))
    hdr_h = int(68 * SS)
    d.rectangle([int(14 * SS), int(14 * SS), W - int(14 * SS), int(14 * SS) + hdr_h], fill=(24, 38, 96, 255))
    d.rectangle([int(14 * SS), int(14 * SS) + hdr_h, W - int(14 * SS), int(22 * SS) + hdr_h], fill=(252, 208, 18, 255))

    f_hdr = _font(int(40 * SS))
    bb = f_hdr.getbbox("GT OMEGA")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(14 * SS) + (hdr_h - (bb[3] - bb[1])) // 2 - bb[1]), "GT OMEGA", font=f_hdr, fill=(252, 212, 20, 255))

    f_num = _font_narrow(int(192 * SS))
    bb = f_num.getbbox("77")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(24 * SS) + hdr_h + ((H - int(36 * SS) - hdr_h) - (bb[3] - bb[1])) // 2 - bb[1]), "77", font=f_num, fill=(14, 18, 28, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_nacht_brush_flank(w_px=1600, h_px=640):
    """
    Dynamic jagged electric-yellow & ice-white motorsport brush-stroke energy slashes
    modeled directly on the #77 Navy/Yellow reference photos!
    Faces RIGHT (u = W -> front +Z, u = 0 -> rear -Z) so it sweeps cleanly from front nose
    rearward & upward across the lower door and over the rear wheel arch on BOTH sides!
    """
    SS = 1
    W, H = w_px, h_px
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # 1) Main wide surging yellow dry-brush wave from lower-mid front door sweeping high over rear arch!
    # Coordinate mapping: x=0 is rear (z=-2.20), x=1600 is front (z=+2.10), y=0 is top (y=1.00), y=640 is bottom (y=0.08)
    main_wave = [
        (1120, 625), (1020, 560), (920, 512), (835, 495), (765, 460), (675, 445),
        (585, 385), (510, 315), (430, 215), (345, 198), (265, 222), (175, 232),
        (240, 255), (330, 245), (410, 285), (465, 360), (545, 445), (655, 515),
        (795, 558), (940, 608), (1040, 635),
    ]
    d.polygon(main_wave, fill=(252, 208, 18, 255))

    # Jagged trailing yellow energy slashes peeling off the main wave (gives authentic torn brush look!)
    slashes_yel = [
        [(1280, 395), (1180, 355), (1055, 305), (960, 265), (1025, 322), (1150, 378), (1245, 412)],
        [(1420, 320), (1325, 285), (1210, 250), (1120, 215), (1205, 272), (1335, 312)],
        [(1460, 540), (1360, 500), (1240, 470), (1345, 535), (1440, 568)],
        [(990, 478), (890, 438), (780, 398), (855, 452), (965, 492)],
        [(840, 458), (710, 395), (620, 365), (695, 425), (810, 476)],
        [(150, 485), (60, 445), (0, 430), (0, 535), (85, 520), (175, 505)],
        [(235, 352), (125, 318), (35, 295), (105, 342), (210, 368)],
        [(520, 205), (415, 165), (345, 148), (435, 196)],
        # Front lower splitter/fender splash
        [(1580, 510), (1495, 485), (1430, 525), (1515, 575), (1595, 565)],
    ]
    for poly in slashes_yel:
        d.polygon(poly, fill=(252, 208, 18, 255))

    # Crisp ice-white torn dry-brush accent streaks (exact Photo 1 & 2 over rear wheel arch & door!)
    slashes_wh = [
        [(395, 320), (285, 275), (180, 260), (255, 298), (365, 336)],
        [(310, 355), (215, 322), (145, 312), (225, 348)],
        [(145, 445), (55, 415), (0, 405), (0, 450), (120, 466)],
        [(690, 490), (575, 445), (485, 402), (555, 460), (665, 508)],
        [(1125, 310), (1020, 265), (945, 245), (1035, 292)],
        [(1310, 345), (1215, 310), (1145, 295), (1235, 336)],
    ]
    for poly in slashes_wh:
        d.polygon(poly, fill=(246, 248, 252, 245))

    # Subtle golden paint splatter dots near the C-pillar quarter window (exact Photo 1 & 2 detail!)
    rng = np.random.default_rng(7701)
    for _ in range(28):
        cx = int(rng.uniform(350, 540))
        cy = int(rng.uniform(120, 220))
        rr = int(rng.uniform(3, 9))
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=(252, 208, 18, 235))

    # Subtle diagonal exhaust cutout bars in dark navy across lower door yellow surge (exact Photo 1!)
    for k in range(5):
        bx = 945 + k * 28
        d.polygon([(bx + 18, 558), (bx + 32, 558), (bx + 12, 622), (bx - 2, 622)], fill=(20, 28, 72, 255))

    return np.asarray(im)


# --- Omega #1 Pink / Blue plates (exact DTM #1 Pink / White / Royal-Blue reference photos 33950-33954!) ---

def _build_pink_plate_1(w_mm=430, h_mm=200):
    """Exact DTM #1 angled white/green/charcoal door numberplate ('OMEGA / GT3  |  1')."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    P = lambda pts: [(int(x * SS), int(y * SS)) for x, y in pts]
    # Angled parallelogram outer white plate with crisp charcoal border
    d.polygon(P([(36, 10), (420, 10), (390, 190), (8, 190)]), fill=(248, 250, 252, 255), outline=(20, 26, 36, 255))
    # Left green 'OMEGA' upper block + dark charcoal 'GT3' lower block
    d.polygon(P([(44, 20), (274, 20), (260, 102), (30, 102)]), fill=(14, 128, 54, 255))
    d.polygon(P([(30, 102), (260, 102), (246, 180), (16, 180)]), fill=(20, 24, 32, 255))
    f1 = _font(int(56 * SS))
    f2 = _font(int(44 * SS))
    f_num = _font_narrow(int(138 * SS))
    bb1 = f1.getbbox("ALDER")
    d.text((int(152 * SS) - (bb1[2] - bb1[0]) // 2 - bb1[0], int(60 * SS) - (bb1[3] - bb1[1]) // 2 - bb1[1]), "ALDER", font=f1, fill=(248, 250, 252, 255))
    bb2 = f2.getbbox("GT-CUP")
    d.text((int(138 * SS) - (bb2[2] - bb2[0]) // 2 - bb2[0], int(141 * SS) - (bb2[3] - bb2[1]) // 2 - bb2[1]), "GT-CUP", font=f2, fill=(250, 224, 22, 255))
    bbn = f_num.getbbox("1")
    d.text((int(336 * SS) - (bbn[2] - bbn[0]) // 2 - bbn[0], int(100 * SS) - (bbn[3] - bbn[1]) // 2 - bbn[1]), "1", font=f_num, fill=(18, 22, 28, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_pink_omega_logo(w_mm=780, h_mm=240, with_sub=True):
    """Bold cobalt-blue 'VISTAIR' with crisp blue water-wave emblem & subtitle (replaces BWT on doors, nose & rear!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Stylized geometric blue ring/wave drop emblem on left (mirrors BWT 'D' emblem weight)
    cx, cy = int(112 * SS), int(104 * SS)
    d.ellipse([cx - int(74 * SS), cy - int(74 * SS), cx + int(74 * SS), cy + int(74 * SS)], outline=(16, 86, 198, 255), width=int(20 * SS))
    d.arc([cx - int(44 * SS), cy - int(44 * SS), cx + int(44 * SS), cy + int(44 * SS)], 20, 250, fill=(48, 152, 240, 255), width=int(14 * SS))
    f = _font(int(114 * SS))
    d.text((int(204 * SS), int(36 * SS)), "VISTAIR", font=f, fill=(16, 86, 198, 255))
    if with_sub:
        f2 = _font(int(28 * SS))
        d.text((int(210 * SS), int(176 * SS)), "PURE WATER TECHNOLOGY", font=f2, fill=(28, 96, 192, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_pink_roof_slogan(w_px=720, h_px=420):
    """Cobalt-blue 'RACE / THE WORLD' + subtle white globe emblem on pink roof (replaces CHANGE THE WORLD!)."""
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(int(86 * SS))
    f2 = _font(int(78 * SS))
    bb1 = f1.getbbox("RACE")
    d.text(((W - (bb1[2] - bb1[0])) // 2 - bb1[0], int(26 * SS) - bb1[1]), "RACE", font=f1, fill=(18, 86, 198, 255))
    bb2 = f2.getbbox("THE WORLD")
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(118 * SS) - bb2[1]), "THE WORLD", font=f2, fill=(18, 86, 198, 255))
    # Subtle stylized white globe below text (exact Photo 1 & 2 roof detail!)
    cx, cy, r = W // 2, int(305 * SS), int(86 * SS)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(248, 250, 252, 235), width=int(8 * SS))
    d.ellipse([cx - int(44 * SS), cy - r, cx + int(44 * SS), cy + r], outline=(248, 250, 252, 210), width=int(6 * SS))
    d.line([(cx - r, cy), (cx + r, cy)], fill=(248, 250, 252, 210), width=int(6 * SS))
    d.line([(cx - int(74 * SS), cy - int(42 * SS)), (cx + int(74 * SS), cy - int(42 * SS))], fill=(248, 250, 252, 190), width=int(5 * SS))
    d.line([(cx - int(74 * SS), cy + int(42 * SS)), (cx + int(74 * SS), cy + int(42 * SS))], fill=(248, 250, 252, 190), width=int(5 * SS))
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_pink_endplate_omg(w_px=360, h_px=220):
    """Crisp white oval 'OMG' on crimson-red rear wing endplate (exact Photo 3 & 4!)."""
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([int(36 * SS), int(34 * SS), W - int(36 * SS), H - int(34 * SS)], outline=(248, 250, 252, 255), width=int(10 * SS))
    f = _font(int(88 * SS))
    bb = f.getbbox("VSR")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1] - int(4 * SS)), "VSR", font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


# ---------------------------------------------------------------------------
# LIVERY 1: GREEN HELL MAGNO (amggt3evo)
# ---------------------------------------------------------------------------

def build_amggt3evo_greenhell(pos_map, nrm_map, valid):
    size = pos_map.shape[0]
    orig = Image.open(os.path.join(EVO_DIR, "tx_mi_mercedes_amg_gt3_evo_livery.webp")).convert("RGB")
    orig_hi = np.asarray(orig.resize((size, size), Image.LANCZOS), dtype=np.float32)

    r, g, b = orig_hi[:, :, 0], orig_hi[:, :, 1], orig_hi[:, :, 2]
    max_c = np.maximum(np.maximum(r, g), b)
    min_c = np.minimum(np.minimum(r, g), b)
    sat = max_c - min_c

    is_orange = np.clip(((r - b) - 38.0) / 42.0, 0.0, 1.0) * np.clip((r - 75.0) / 45.0, 0.0, 1.0)
    is_white = np.clip((min_c - 115.0) / 55.0, 0.0, 1.0) * np.clip((48.0 - sat) / 28.0, 0.0, 1.0)

    rng = np.random.default_rng(42)
    flake = rng.normal(0.0, 1.6, (size, size, 1)).astype(np.float32)

    or_u8 = Image.fromarray((is_orange * 255.0).astype(np.uint8), "L")
    or_dil = np.asarray(or_u8.filter(ImageFilter.MaxFilter(3)), dtype=np.float32) / 255.0
    or_ero = np.asarray(or_u8.filter(ImageFilter.MinFilter(3)), dtype=np.float32) / 255.0
    stripe_edge = np.clip((or_dil - or_ero) * 1.15, 0.0, 1.0) * (1.0 - is_white)
    stripe_edge[int(size * 0.68) :, int(size * 0.68) :] = 0.0
    stripe_edge[int(size * 0.65) : int(size * 0.90), int(size * 0.12) : int(size * 0.58)] *= 0.25

    dark_shade = np.clip(max_c / 52.0, 0.45, 1.25)[:, :, None]
    carbon_layer = CARBON_BK * dark_shade
    or_lum = np.clip(r / 172.0, 0.72, 1.16)[:, :, None]
    gh_layer = GH_BASE * or_lum + flake

    canvas = carbon_layer * (1.0 - is_orange[:, :, None]) + gh_layer * is_orange[:, :, None]
    canvas = canvas * (1.0 - stripe_edge[:, :, None] * 0.58) + LIME_PIN * (stripe_edge[:, :, None] * 0.58)
    canvas = canvas * (1.0 - is_white[:, :, None]) + WHITE_CRISP * is_white[:, :, None]

    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        c = canvas[valid].copy()
        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
        is_or_v = is_orange[valid]
        is_wh_v = is_white[valid]

        crown = np.clip(ny, -0.35, 1.0)[:, None]
        paint_mask = (is_or_v > 0.5) & (is_wh_v < 0.2)
        if np.any(paint_mask):
            t_hi = np.clip(crown[paint_mask], 0.0, 1.0)
            t_lo = np.clip(-crown[paint_mask] * 1.4, 0.0, 1.0)
            c[paint_mask] = c[paint_mask] * (1.0 - t_hi * 0.22) + GH_HI * (t_hi * 0.22)
            c[paint_mask] = c[paint_mask] * (1.0 - t_lo * 0.28) + GH_DARK * (t_lo * 0.28)

        roof_carbon = (ny > 0.55) & (y > 1.15) & (z > -1.16) & (z < -0.05) & (ax < 0.515)
        roof_pin = (ny > 0.55) & (y > 1.14) & (z > -1.16) & (z < -0.05) & (ax >= 0.515) & (ax < 0.532)
        if np.any(roof_carbon):
            c[roof_carbon] = _carbon_weave(x[roof_carbon], z[roof_carbon])
        c[roof_pin] = LIME_PIN

        hood_z = (ny > 0.42) & (z > 0.52) & (z < 2.22) & (y > 0.44) & (is_wh_v < 0.25)
        hood_stripe = hood_z & (ax > 0.025) & (ax < 0.145)
        hood_lime = hood_z & (((ax >= 0.145) & (ax < 0.159)) | ((ax > 0.014) & (ax <= 0.025)))
        if np.any(hood_stripe):
            c[hood_stripe] = _carbon_weave(x[hood_stripe], z[hood_stripe], amp=2.5)
        c[hood_lime] = LIME_PIN

        mirrors = (ax > 0.84) & (y > 0.81) & (y < 0.99) & (z > -0.14) & (z < 0.36)
        c[mirrors] = CARBON_BK
        c[mirrors & (np.abs(y - 0.895) < 0.011) & (nz > 0.15)] = LIME_PIN

        c[(y > 1.02) & (y < 1.26) & (z < -1.90) & (ax >= 0.935) & (np.abs(y - 1.045) < 0.014)] = LIME_PIN
        c[(y > 1.15) & (z < -2.31) & (ax < 0.93)] = LIME_PIN

        seite = (ax > 0.72) & (np.abs(nx) > 0.30)
        c[seite & (z > -0.95) & (z < 0.92) & (y > 0.172) & (y < 0.194)] = LIME_PIN

        badge = _build_greenhell_badge(420, 96)
        H_b, W_b = badge.shape[:2]
        door_m = seite & (y > 0.22) & (y < 0.36) & (z > -0.58) & (z < 0.22)
        _blend_plate(
            c, door_m, badge,
            lambda: np.where(x[door_m] > 0.0, -0.18 - z[door_m], z[door_m] + 0.18) * 1000.0 + W_b * 0.5,
            lambda: (0.292 - y[door_m]) * 1000.0 + H_b * 0.5,
        )

        crest = _build_nordschleife_crest(210, 150)
        H_c, W_c = crest.shape[:2]
        rear_m = seite & (y > 0.68) & (y < 0.90) & (z > -1.56) & (z < -1.10)
        _blend_plate(
            c, rear_m, crest,
            lambda: np.where(x[rear_m] > 0.0, -1.33 - z[rear_m], z[rear_m] + 1.33) * 1000.0 + W_c * 0.5,
            lambda: (0.79 - y[rear_m]) * 1000.0 + H_c * 0.5,
        )

        canvas[valid] = c

    out_path = os.path.join(EVO_DIR, "amggt3evo_livree_greenhell.webp")
    Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB").save(out_path, "WEBP", quality=90, method=6)
    print(f"[amggt3evo] greenhell -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")


# ---------------------------------------------------------------------------
# LIVERY 2: MAMBA #22 (Gelb / Gruen) — Exact DTM #22 reference photos!
# ---------------------------------------------------------------------------

def build_amggt3evo_mamba(pos_map, nrm_map, valid):
    size = pos_map.shape[0]
    canvas = np.zeros((size, size, 3), dtype=np.float32)
    canvas[:] = MAMBA_YEL

    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

        rng = np.random.default_rng(2201)
        flake = rng.normal(0.0, 1.2, (len(x), 1)).astype(np.float32)
        c = np.broadcast_to(MAMBA_YEL, (len(x), 3)).copy() + flake
        crown = np.clip(ny, -0.35, 1.0)[:, None]
        t_hi = np.clip(crown, 0.0, 1.0)
        t_lo = np.clip(-crown * 1.3, 0.0, 1.0)
        c = c * (1.0 - t_hi * 0.16) + MAMBA_YEL_HI * (t_hi * 0.16)
        c = c * (1.0 - t_lo * 0.24) + MAMBA_YEL_SH * (t_lo * 0.24)

        seite = (ax > 0.66) & (np.abs(nx) > 0.24) & (y < 1.02)

        # Front nose, headlights & front wheel arch bold yellow/green reptile scales
        d_fw = np.hypot(z - 1.38, y - 0.35)
        front_scale_mask = (
            (y < 0.92)
            & (
                ((z > 1.72) & ((ax > 0.32) | (y < 0.56)))
                | ((z > 0.92) & (z <= 1.85) & (ax > 0.52) & (y > 0.32) & (d_fw < 0.66))
                | ((z > 1.20) & (z <= 2.25) & (ax > 0.38) & (ny > 0.30) & (ax > 0.34 + np.maximum(0.0, 1.75 - z) * 0.38))
            )
        )
        nose_logo_clear = (ny > 0.42) & (z > 1.66) & (z < 2.08) & (ax < 0.38)
        front_scale_mask = front_scale_mask & (~nose_logo_clear)
        if np.any(front_scale_mask):
            xf, yf, zf = x[front_scale_mask], y[front_scale_mask], z[front_scale_mask]
            ed, dv, ch = _voronoi_reptile_scales_2d(zf, np.abs(xf) * 0.68 + yf * 0.92, cell_u=0.145, cell_v=0.105, jitter=0.26, seed=221)
            c[front_scale_mask] = _shade_mamba_scales(c[front_scale_mask], ed, dv, ch, np.ones(len(xf), dtype=np.float32))

        # Lower side rocker belly scales
        skirt_mask = seite & (z > -0.98) & (z < 0.96) & (y > 0.09) & (y < 0.275)
        if np.any(skirt_mask):
            ys_m, zs_m = y[skirt_mask], z[skirt_mask]
            ed, dv, ch = _voronoi_reptile_scales_2d(zs_m, ys_m, cell_u=0.165, cell_v=0.105, jitter=0.22, seed=222)
            c[skirt_mask] = _shade_mamba_scales(c[skirt_mask], ed, dv, ch, np.clip((0.275 - ys_m) / 0.025, 0.0, 1.0))

        # Rear wheel arch crown & rear bumper scales
        d_rw = np.hypot(z + 1.31, y - 0.37)
        rear_arch_scales = (
            (y < 0.92)
            & (
                ((z < -0.78) & (z > -1.96) & (ax > 0.66) & (d_rw < 0.68) & (y > 0.42))
                | ((z < -1.82) & (y < 0.78))
                | ((z < -1.62) & (ax > 0.68) & (y < 0.76) & (y > 0.44))
            )
        )
        rear_sp_clear = seite & (z > -1.94) & (z < -1.62) & (y > 0.14) & (y < 0.50)
        rear_arch_scales = rear_arch_scales & (~rear_sp_clear)
        if np.any(rear_arch_scales):
            xr, yr, zr = x[rear_arch_scales], y[rear_arch_scales], z[rear_arch_scales]
            ed, dv, ch = _voronoi_reptile_scales_2d(zr - np.abs(xr) * 0.75, yr, cell_u=0.155, cell_v=0.108, jitter=0.26, seed=223)
            c[rear_arch_scales] = _shade_mamba_scales(c[rear_arch_scales], ed, dv, ch, np.ones(len(xr), dtype=np.float32))

        # Emerald-green lower door sweep & jagged rear-arch crack
        green_belly = seite & (z > -0.92) & (z < 0.54) & (y > 0.255) & (y < 0.425 + np.maximum(0.0, 0.25 - z) * 0.03)
        if np.any(green_belly):
            yg = y[green_belly]
            t_g = np.clip((yg - 0.26) / 0.16, 0.0, 1.0)[:, None]
            c[green_belly] = MAMBA_GRN * (1.0 - t_g * 0.35) + MAMBA_GRN_HI * (t_g * 0.35)
            c[np.flatnonzero(green_belly)[yg < 0.275]] = MAMBA_GRN_OUT

        crack_center_z = -0.96 + (y - 0.36) * 0.52 + np.sin(y * 28.0) * 0.025
        crack_w = 0.062 * np.clip(1.25 - (y - 0.36) * 1.4, 0.25, 1.0)
        c[seite & (y > 0.33) & (y < 0.85) & (np.abs(z - crack_center_z) >= crack_w) & (np.abs(z - crack_center_z) < crack_w + 0.015)] = MAMBA_GRN_OUT
        c[seite & (y > 0.34) & (y < 0.84) & (np.abs(z - crack_center_z) < crack_w)] = MAMBA_GRN_HI

        # Snarling side-gill viper jaw + ivory fangs + glowing eye (faces FORWARD on both sides!)
        jaw_plate = _build_mamba_side_jaw(780, 340)
        H_j, W_j = jaw_plate.shape[:2]
        jaw_m = seite & (z > 0.22) & (z < 1.12) & (y > 0.24) & (y < 0.70)
        _blend_plate(
            c, jaw_m, jaw_plate,
            lambda: (z[jaw_m] - 0.67) * (W_j / 0.84) + W_j * 0.5,
            lambda: (0.48 - y[jaw_m]) * (H_j / 0.39) + H_j * 0.5,
        )

        # Front Panamericana grille ivory viper fangs
        fang_zone = (z > 1.88) & (nz > 0.25) & (ax > 0.43) & (ax < 0.66) & (y > 0.16) & (y < 0.48)
        if np.any(fang_zone):
            fx_z, fy_z = ax[fang_zone], y[fang_zone]
            t_f = np.clip((0.45 - fy_z) / 0.25, 0.0, 1.0)
            fc_x = 0.51 + t_f * 0.048 + (t_f ** 2) * 0.015
            fw_x = (1.0 - t_f) * 0.048 + 0.005
            in_fang = (fy_z <= 0.45) & (fy_z >= 0.20) & (np.abs(fx_z - fc_x) < fw_x)
            out_fang = (fy_z <= 0.46) & (fy_z >= 0.19) & (np.abs(fx_z - fc_x) >= fw_x) & (np.abs(fx_z - fc_x) < fw_x + 0.014)
            idx_f = np.flatnonzero(fang_zone)
            c[idx_f[out_fang]] = MAMBA_GRN_OUT
            c[idx_f[in_fang]] = WHITE_CRISP

        # Main Door Block: ALWAYS #22 forward (z=+0.17) & MAMBA RACING rearward (z=-0.42) on BOTH left and right sides!
        plate22 = _build_mamba_plate_22(390, 330)
        H_p22, W_p22 = plate22.shape[:2]
        door_22 = seite & (z > -0.06) & (z < 0.42) & (y > 0.36) & (y < 0.76)
        _blend_plate(
            c, door_22, plate22,
            lambda: np.where(x[door_22] > 0.0, 0.18 - z[door_22], z[door_22] - 0.18) * (W_p22 / 0.42) + W_p22 * 0.5,
            lambda: (0.555 - y[door_22]) * (H_p22 / 0.345) + H_p22 * 0.5,
        )
        box_mamba = _build_mamba_sponsor_box(660, 300)
        H_bm, W_bm = box_mamba.shape[:2]
        door_mb = seite & (z > -0.82) & (z < -0.04) & (y > 0.37) & (y < 0.75)
        _blend_plate(
            c, door_mb, box_mamba,
            lambda: np.where(x[door_mb] > 0.0, -0.43 - z[door_mb], z[door_mb] + 0.43) * (W_bm / 0.70) + W_bm * 0.5,
            lambda: (0.555 - y[door_mb]) * (H_bm / 0.315) + H_bm * 0.5,
        )

        # Hood & Yellow Roof 'MAMBA / RACING' (readable upright from FRONT: u = +x, v = z - z_c!)
        stacked_green = _build_mamba_stacked_logo(560, 240, fill_col=(12, 114, 42, 255), outline_col=(252, 234, 42, 220))
        H_sg, W_sg = stacked_green.shape[:2]
        hood_logo_m = (ny > 0.42) & (z > 1.66) & (z < 2.12) & (ax < 0.40)
        _blend_plate(c, hood_logo_m, stacked_green, lambda: x[hood_logo_m] * (W_sg / 0.68) + W_sg * 0.5, lambda: (z[hood_logo_m] - 1.89) * (H_sg / 0.34) + H_sg * 0.5)

        roof_m = (ny > 0.55) & (y > 1.14) & (z > -1.06) & (z < -0.16) & (ax < 0.52)
        _blend_plate(c, roof_m, stacked_green, lambda: x[roof_m] * (W_sg / 0.86) + W_sg * 0.5, lambda: (z[roof_m] + 0.60) * (H_sg / 0.48) + H_sg * 0.5)

        # Rear Trunk & Rear Bumper 'MAMBA / RACING' (readable upright from REAR: u = -x, v = z_c - z / y_c - y!)
        trunk_m = (ny > 0.45) & (z > -2.14) & (z < -1.58) & (y > 0.82) & (y < 1.06) & (ax < 0.42)
        _blend_plate(c, trunk_m, stacked_green, lambda: (-x[trunk_m]) * (W_sg / 0.64) + W_sg * 0.5, lambda: (-1.86 - z[trunk_m]) * (H_sg / 0.30) + H_sg * 0.5)

        rbump_m = (nz < -0.45) & (z < -2.10) & (y > 0.34) & (y < 0.62) & (ax < 0.28)
        _blend_plate(c, rbump_m, stacked_green, lambda: (-x[rbump_m]) * (W_sg / 0.44) + W_sg * 0.5, lambda: (0.48 - y[rbump_m]) * (H_sg / 0.20) + H_sg * 0.5)

        # FRANELLI (cleanly below headlight, avoiding front brake duct!) & APEX sponsor tabs
        franelli = _build_franelli_tab(220, 72, "yellow_red")
        H_fr, W_fr = franelli.shape[:2]
        fr_front_m = seite & (z > 1.72) & (z < 1.98) & (y > 0.35) & (y < 0.48)
        _blend_plate(c, fr_front_m, franelli, lambda: np.where(x[fr_front_m] > 0.0, 1.85 - z[fr_front_m], z[fr_front_m] - 1.85) * (W_fr / 0.22) + W_fr * 0.5, lambda: (0.415 - y[fr_front_m]) * (H_fr / 0.08) + H_fr * 0.5)

        apex_b = _build_apex_badge(240, 104, fg=(16, 18, 22, 255))
        H_ap, W_ap = apex_b.shape[:2]
        ap_rear_m = seite & (z > -1.94) & (z < -1.62) & (y > 0.28) & (y < 0.48)
        _blend_plate(c, ap_rear_m, apex_b, lambda: np.where(x[ap_rear_m] > 0.0, -1.78 - z[ap_rear_m], z[ap_rear_m] + 1.78) * (W_ap / 0.28) + W_ap * 0.5, lambda: (0.38 - y[ap_rear_m]) * (H_ap / 0.115) + H_ap * 0.5)

        # Satin black mirrors & rear wing with white ///// OMG (readable from FRONT like real DTM #22!) + OMEGA GT3 endplates
        mirrors = (ax > 0.84) & (y > 0.81) & (y < 0.99) & (z > -0.14) & (z < 0.36)
        c[mirrors] = CARBON_BK
        c[mirrors & (np.abs(y - 0.895) < 0.011) & (nz > 0.15)] = MAMBA_YEL

        wing_all = (y > 1.00) & (z < -1.88)
        wing_blade = wing_all & (ax < 0.935)
        wing_ep = wing_all & (ax >= 0.935)
        if np.any(wing_blade):
            c[wing_blade] = _carbon_weave(x[wing_blade], z[wing_blade], amp=2.4)
        if np.any(wing_ep):
            c[wing_ep] = _carbon_weave(y[wing_ep], z[wing_ep], amp=2.2)

        wing_banner = _build_omg_banner(1024, 220, text_col=(246, 248, 250, 255), bar_col=(246, 248, 250, 255), sub_label="MERCORA")
        H_wb, W_wb = wing_banner.shape[:2]
        wing_top = wing_blade & (ny > 0.35) & (y > 1.14) & (z > -2.35) & (z < -1.96) & (ax < 0.88)
        _blend_plate(c, wing_top, wing_banner, lambda: x[wing_top] * (W_wb / 1.56) + W_wb * 0.5, lambda: (z[wing_top] + 2.16) * (H_wb / 0.31) + H_wb * 0.5)

        ep_badge = _build_endplate_badge(360, 220, "MERCORA", "GT-CUP", col1=(248, 250, 252, 255), col2=(252, 226, 22, 255), bar_col=(22, 168, 62, 255))
        H_ep, W_ep = ep_badge.shape[:2]
        wing_ep_out = wing_ep & (np.abs(nx) > 0.35) & (y > 1.03) & (y < 1.25) & (z > -2.34) & (z < -1.94)
        _blend_plate(c, wing_ep_out, ep_badge, lambda: np.where(x[wing_ep_out] > 0.0, -2.14 - z[wing_ep_out], z[wing_ep_out] + 2.14) * (W_ep / 0.36) + W_ep * 0.5, lambda: (1.14 - y[wing_ep_out]) * (H_ep / 0.21) + H_ep * 0.5)

        canvas[valid] = c

    canvas = _dilate_uv_gutters(canvas, valid, iters=10)
    out_path = os.path.join(EVO_DIR, "amggt3evo_livree_mamba.webp")
    Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB").save(out_path, "WEBP", quality=90, method=6)
    print(f"[amggt3evo] mamba -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")


# ---------------------------------------------------------------------------
# LIVERY 3: EIFEL 24H #4 (Sky-Blue / Matte-Black / Yellow 'OMEGASIM')
# Exact faithful match to N24h #4 reference photos (33932, 33933, 33934)!
# ---------------------------------------------------------------------------

def build_amggt3evo_eifel(pos_map, nrm_map, valid):
    size = pos_map.shape[0]
    canvas = np.zeros((size, size, 3), dtype=np.float32)
    canvas[:] = SKY_BLU

    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

        rng = np.random.default_rng(2404)
        flake = rng.normal(0.0, 1.3, (len(x), 1)).astype(np.float32)
        crown = np.clip(ny, -0.35, 1.0)[:, None]
        t_hi = np.clip(crown, 0.0, 1.0)
        t_lo = np.clip(-crown * 1.35, 0.0, 1.0)

        c_sky = np.broadcast_to(SKY_BLU, (len(x), 3)).copy() + flake
        c_sky = c_sky * (1.0 - t_hi * 0.22) + SKY_BLU_HI * (t_hi * 0.22)
        c_sky = c_sky * (1.0 - t_lo * 0.26) + SKY_BLU_DK * (t_lo * 0.26)

        c_blk = np.broadcast_to(MATTE_BLK, (len(x), 3)).copy() + flake * 0.6
        c_blk = c_blk * (1.0 - t_hi * 0.18) + MATTE_BLK_HI * (t_hi * 0.18)
        c_blk = c_blk * (1.0 - t_lo * 0.22) + MATTE_BLK_DK * (t_lo * 0.22)

        seite = (ax > 0.64) & (np.abs(nx) > 0.22) & (y < 1.12)

        # 1) Exact #4 Diagonal Matte-Black Rear Section (sleek sweeping angle matching Photo 4 & 5!):
        #    Reaches forward to z=+0.12 at lower sill (y=0.18), slices cleanly through 'OMEGASIM' at z=-0.34 (y=0.55),
        #    and meets the door handle/B-pillar at z=-0.66 (y=0.82)!
        z_blk_boundary = 0.12 - (y - 0.18) * 1.22
        rear_blue_corner = (z < -1.78) & (y < 0.72) & (z < -1.62 - (0.72 - y) * 0.45)
        rear_trunk_blue = (z < -1.35) & (ny > 0.42) & (ax < 0.72) & (y < 1.06)
        roof_blue = (y > 1.08) & (ax < 0.64)
        is_matte_black = (
            (z < z_blk_boundary)
            & (z < 0.16)
            & (y < 1.08)
            & (~rear_blue_corner)
            & (~rear_trunk_blue)
            & (~roof_blue)
            & (nz > -0.62)
        )
        c_pillar_blk = (z < -0.56) & (z > -1.65) & (ax > 0.50) & (y > 0.80) & (y < 1.12) & (~rear_trunk_blue)
        is_matte_black = is_matte_black | c_pillar_blk

        c = np.where(is_matte_black[:, None], c_blk, c_sky)

        cp_stripe = (z < -0.65) & (z > -1.78) & (ax > 0.48) & (ax < 0.76) & (np.abs(y - (1.13 + (z + 0.65) * 0.24)) < 0.011)
        c[cp_stripe] = WHITE_CRISP

        # 2) Signature Electric-Yellow Accents (exact Photos 4, 5, 6!):
        grille_dist = np.hypot(ax * 0.88, (y - 0.30) * 1.45)
        grille_ring = (z > 2.02) & (nz > 0.20) & (y > 0.14) & (y < 0.56) & (grille_dist > 0.36) & (grille_dist < 0.45)
        c[grille_ring] = EIFEL_YEL

        y_sill = 0.225 + np.clip((0.55 - z) / 1.45, 0.0, 1.0) * 0.085
        sill_yel = seite & (z > -0.92) & (z < 0.56) & (np.abs(y - y_sill) < 0.015)
        gill_top_yel = seite & (z > 0.36) & (z < 0.86) & (np.abs(y - (0.61 + (0.65 - z) * 0.08)) < 0.015)
        gill_front_yel = seite & (y > 0.22) & (y < 0.62) & (np.abs(z - (0.85 - (0.42 - y) ** 2 * 0.70)) < 0.016)
        c[sill_yel | gill_top_yel | gill_front_yel] = EIFEL_YEL

        #    C) Twin sleek yellow + charcoal geometric lines sweeping along the sky-blue hood powerdomes (exact Photo 6!)
        hood_z = (ny > 0.40) & (z > 0.48) & (z < 1.88) & (y > 0.44)
        c[hood_z & (ax > 0.28) & (ax < 0.305)] = EIFEL_YEL
        c[hood_z & (ax > 0.318) & (ax < 0.335)] = WHITE_CRISP
        c[hood_z & (ax > 0.340) & (ax < 0.375)] = MATTE_BLK

        # 3) GIANT BOLD YELLOW 'CORTEX' ACROSS THE BLUE/BLACK DIAGONAL DOOR SPLIT (exact BILSTEIN spot in Photo 4 & 5!)
        omega_yel = _build_wordmark("CORTEX", w_px=760, h_px=170, fill=(252, 224, 18, 255), stroke=(14, 18, 24, 190), stroke_w=3, italic=False, font_size=122)
        H_oy, W_oy = omega_yel.shape[:2]
        door_omega_m = seite & (z > -0.92) & (z < -0.02) & (y > 0.42) & (y < 0.70)
        _blend_plate(
            c, door_omega_m, omega_yel,
            lambda: np.where(x[door_omega_m] > 0.0, -0.47 - z[door_omega_m], z[door_omega_m] + 0.47) * (W_oy / 0.82) + W_oy * 0.5,
            lambda: (0.55 - y[door_omega_m]) * (H_oy / 0.185) + H_oy * 0.5,
        )

        # Small crisp yellow 'SOLANGOL' on the matte-black rear quarter above the rear wheel arch
        omega_sm = _build_wordmark("SOLANGOL", w_px=460, h_px=110, fill=(252, 222, 18, 255), italic=True, font_size=68)
        H_os, W_os = omega_sm.shape[:2]
        rq_m = seite & (z > -1.58) & (z < -1.04) & (y > 0.68) & (y < 0.86)
        _blend_plate(
            c, rq_m, omega_sm,
            lambda: np.where(x[rq_m] > 0.0, -1.31 - z[rq_m], z[rq_m] + 1.31) * (W_os / 0.44) + W_os * 0.5,
            lambda: (0.765 - y[rq_m]) * (H_os / 0.10) + H_os * 0.5,
        )

        # 4) Exact N24h '#4' Door Numberplate (EIFEL 24H / 4 / 24H GT3) right ahead of 'CORTEX'!
        eifel_plate = _build_eifel_door_plate(430, 330)
        H_ep4, W_ep4 = eifel_plate.shape[:2]
        door_n4 = seite & (z > -0.04) & (z < 0.48) & (y > 0.36) & (y < 0.78)
        _blend_plate(
            c, door_n4, eifel_plate,
            lambda: np.where(x[door_n4] > 0.0, 0.22 - z[door_n4], z[door_n4] - 0.22) * (W_ep4 / 0.46) + W_ep4 * 0.5,
            lambda: (0.56 - y[door_n4]) * (H_ep4 / 0.35) + H_ep4 * 0.5,
        )

        # Round white GT SERIES badge ahead of #4 plate (exact Photo 4 roundel spot!)
        gt_cup = _build_gt_challenge_crest(190, 190)
        H_gc, W_gc = gt_cup.shape[:2]
        cup_m = seite & (z > 0.48) & (z < 0.74) & (y > 0.36) & (y < 0.60)
        _blend_plate(
            c, cup_m, gt_cup,
            lambda: np.where(x[cup_m] > 0.0, 0.61 - z[cup_m], z[cup_m] - 0.61) * (W_gc / 0.22) + W_gc * 0.5,
            lambda: (0.48 - y[cup_m]) * (H_gc / 0.22) + H_gc * 0.5,
        )

        # 5) Crisp White '///// MERCORA' across Sky-Blue Front Hood Nose & Rear Bumper Center
        omg_wh = _build_omg_banner(1024, 220, text_col=(248, 250, 252, 255), bar_col=(248, 250, 252, 255), sub_label="MERCORA")
        H_ow, W_ow = omg_wh.shape[:2]
        hood_omg_m = (ny > 0.42) & (z > 1.66) & (z < 2.08) & (ax < 0.54)
        _blend_plate(c, hood_omg_m, omg_wh, lambda: x[hood_omg_m] * (W_ow / 0.96) + W_ow * 0.5, lambda: (z[hood_omg_m] - 1.87) * (H_ow / 0.24) + H_ow * 0.5)

        rb_omg_m = (nz < -0.45) & (z < -2.10) & (y > 0.44) & (y < 0.66) & (ax < 0.52)
        _blend_plate(c, rb_omg_m, omg_wh, lambda: (-x[rb_omg_m]) * (W_ow / 0.88) + W_ow * 0.5, lambda: (0.55 - y[rb_omg_m]) * (H_ow / 0.17) + H_ow * 0.5)

        # Dark-navy 'CORTEX' cleanly centered on flat sky-blue lower rear bumper right below ///// MERCORA
        omega_dk = _build_wordmark("CORTEX", w_px=640, h_px=140, fill=(14, 34, 82, 255), italic=False, font_size=104)
        H_od, W_od = omega_dk.shape[:2]
        rb_center_m = (nz < -0.45) & (z < -2.08) & (y > 0.26) & (y < 0.43) & (ax < 0.42)
        _blend_plate(
            c, rb_center_m, omega_dk,
            lambda: (-x[rb_center_m]) * (W_od / 0.68) + W_od * 0.5,
            lambda: (0.345 - y[rb_center_m]) * (H_od / 0.13) + H_od * 0.5,
        )

        # 6) Sky-Blue Roof with crisp white/yellow '#4' roof plate (readable upright from FRONT: u = +x, v = z - z_c!)
        roof_num = _build_eifel_roof_num(340, 340)
        H_rn, W_rn = roof_num.shape[:2]
        roof_num_m = (ny > 0.55) & (y > 1.14) & (z > -0.94) & (z < -0.24) & (ax < 0.36)
        _blend_plate(c, roof_num_m, roof_num, lambda: x[roof_num_m] * (W_rn / 0.58) + W_rn * 0.5, lambda: (z[roof_num_m] + 0.59) * (H_rn / 0.58) + H_rn * 0.5)

        # 7) Small Crisp FRANELLI Blue/Yellow Tabs (cleanly below headlight, avoiding front brake duct!)
        franelli_b = _build_franelli_tab(220, 72, "blue_yellow")
        H_fb, W_fb = franelli_b.shape[:2]
        fr_m = seite & (z > 1.72) & (z < 1.98) & (y > 0.35) & (y < 0.48)
        _blend_plate(c, fr_m, franelli_b, lambda: np.where(x[fr_m] > 0.0, 1.85 - z[fr_m], z[fr_m] - 1.85) * (W_fb / 0.22) + W_fb * 0.5, lambda: (0.415 - y[fr_m]) * (H_fb / 0.08) + H_fb * 0.5)

        # 8) Sky-Blue Side Mirrors (exact Photo 4 & 6!)
        mirrors = (ax > 0.84) & (y > 0.81) & (y < 0.99) & (z > -0.14) & (z < 0.36)
        c[mirrors] = SKY_BLU
        c[mirrors & (y < 0.855)] = MATTE_BLK

        # 9) Satin-Black Carbon Rear Wing Mainplane with White '///// OMG' (upright from FRONT!) + Sky-Blue/Yellow Endplates
        wing_all = (y > 1.00) & (z < -1.88)
        wing_blade = wing_all & (ax < 0.935)
        wing_ep = wing_all & (ax >= 0.935)
        if np.any(wing_blade):
            c[wing_blade] = _carbon_weave(x[wing_blade], z[wing_blade], amp=2.4)
        if np.any(wing_ep):
            c[wing_ep] = SKY_BLU
            c[wing_ep & (y > 1.195)] = EIFEL_YEL
            c[wing_ep & (y < 1.032)] = EIFEL_YEL

        wing_top = wing_blade & (ny > 0.35) & (y > 1.14) & (z > -2.35) & (z < -1.96) & (ax < 0.88)
        _blend_plate(c, wing_top, omg_wh, lambda: x[wing_top] * (W_ow / 1.56) + W_ow * 0.5, lambda: (z[wing_top] + 2.16) * (H_ow / 0.31) + H_ow * 0.5)

        wing_ep_out = wing_ep & (np.abs(nx) > 0.35) & (y > 1.05) & (y < 1.19) & (z > -2.34) & (z < -1.94)
        _blend_plate(
            c, wing_ep_out, omg_wh,
            lambda: np.where(x[wing_ep_out] > 0.0, -2.14 - z[wing_ep_out], z[wing_ep_out] + 2.14) * (W_ow / 0.36) + W_ow * 0.5,
            lambda: (1.12 - y[wing_ep_out]) * (H_ow / 0.105) + H_ow * 0.5,
        )

        canvas[valid] = c

    canvas = _dilate_uv_gutters(canvas, valid, iters=10)
    out_path = os.path.join(EVO_DIR, "amggt3evo_livree_eifel.webp")
    Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB").save(out_path, "WEBP", quality=90, method=6)
    print(f"[amggt3evo] eifel -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")


# ---------------------------------------------------------------------------
# LIVERY 4: OMEGA #77 (Nachtblau / Gelb — Deep Indigo + Yellow Brush Splashes)
# Exact faithful match to GT Open #77 reference photos (33935, 33936, 33937)!
# ---------------------------------------------------------------------------

def build_amggt3evo_nacht(pos_map, nrm_map, valid):
    size = pos_map.shape[0]
    canvas = np.zeros((size, size, 3), dtype=np.float32)
    canvas[:] = NAVY_BASE

    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

        # 1) Deep Midnight Indigo-Navy base with signature fine diagonal royal-blue racing micro-pinstripe weave!
        rng = np.random.default_rng(7707)
        flake = rng.normal(0.0, 1.3, (len(x), 1)).astype(np.float32)
        crown = np.clip(ny, -0.35, 1.0)[:, None]
        t_hi = np.clip(crown, 0.0, 1.0)
        t_lo = np.clip(-crown * 1.35, 0.0, 1.0)

        # Diagonal fine royal-blue micro-lines visible across the whole #77 bodywork (exact Photo 1/2/3 texture!)
        stripe_wave = (np.sin((z * 0.78 + y * 0.62 + ax * 0.35) * 320.0) * 0.5 + 0.5)[:, None]
        c = np.broadcast_to(NAVY_BASE, (len(x), 3)).copy() + flake
        c = c * (1.0 - stripe_wave * 0.28) + NAVY_HI * (stripe_wave * 0.28)
        c = c * (1.0 - t_hi * 0.20) + NAVY_HI * (t_hi * 0.20)
        c = c * (1.0 - t_lo * 0.32) + NAVY_DK * (t_lo * 0.32)

        seite = (ax > 0.64) & (np.abs(nx) > 0.22) & (y < 1.06)

        # 2) Jagged Dynamic Electric-Yellow & Ice-White Paint-Brush Energy Slashes across BOTH flanks!
        brush_flank = _build_nacht_brush_flank(1600, 640)
        H_bf, W_bf = brush_flank.shape[:2]
        flank_m = seite & (z > -2.20) & (z < 2.10) & (y > 0.08) & (y < 1.00)
        # NO x-sign flip on u -> front splash always stays at nose (+Z) and sweeps high over rear arch (-Z) on BOTH sides!
        _blend_plate(
            c, flank_m, brush_flank,
            lambda: (z[flank_m] + 2.20) * (W_bf / 4.30),
            lambda: (1.00 - y[flank_m]) * (H_bf / 0.92),
        )

        # Matching dynamic electric-yellow energy slashes streaking rearward along the navy hood & fenders!
        hood_m = (ny > 0.38) & (z > 0.50) & (z < 2.22) & (y > 0.42)
        if np.any(hood_m):
            xh, zh = ax[hood_m], z[hood_m]
            # Two jagged sweeping yellow arcs curving around the hood scoop from front nose back to A-pillars
            jag = np.sin(zh * 18.0) * 0.018 + np.sin(zh * 43.0) * 0.008
            arc1 = np.abs(xh - (0.34 + (2.05 - zh) * 0.22 + jag)) < (0.042 * np.clip((2.15 - zh) * 0.8 + 0.3, 0.25, 1.0))
            arc2 = np.abs(xh - (0.50 + (2.05 - zh) * 0.16 - jag)) < 0.018
            idx_h = np.flatnonzero(hood_m)
            c[idx_h[arc1]] = NAVY_YEL
            c[idx_h[arc2]] = WHITE_CRISP

        # Matching electric-yellow brush strokes wrapping the rear bumper corners!
        rb_zone = (nz < -0.40) & (z < -2.02) & (y > 0.16) & (y < 0.62)
        if np.any(rb_zone):
            xr_b, yr_b = ax[rb_zone], y[rb_zone]
            jag_r = np.sin(xr_b * 26.0) * 0.015
            rb_s1 = (xr_b > 0.42) & (np.abs(yr_b - (0.28 + (xr_b - 0.42) * 0.24 + jag_r)) < 0.032)
            rb_s2 = (xr_b > 0.35) & (np.abs(yr_b - (0.56 - (xr_b - 0.35) * 0.14 - jag_r)) < 0.022)
            idx_rb = np.flatnonzero(rb_zone)
            c[idx_rb[rb_s1]] = NAVY_YEL
            c[idx_rb[rb_s2]] = NAVY_YEL

        # 3) BOLD ELECTRIC-YELLOW ITALIC 'OMEGASIM' ACROSS DOORS, HOOD NOSE, ROOF & REAR BUMPER (exact MANNOL positions!)
        omega_it = _build_wordmark("OMEGASIM", w_px=800, h_px=180, fill=(252, 210, 18, 255), stroke=(14, 20, 56, 220), stroke_w=4, italic=True, font_size=118)
        H_oi, W_oi = omega_it.shape[:2]

        # Doors (big, bold, unmistakable right behind #77 plate!)
        door_om = seite & (z > -0.96) & (z < -0.02) & (y > 0.44) & (y < 0.72)
        _blend_plate(
            c, door_om, omega_it,
            lambda: np.where(x[door_om] > 0.0, -0.49 - z[door_om], z[door_om] + 0.49) * (W_oi / 0.88) + W_oi * 0.5,
            lambda: (0.575 - y[door_om]) * (H_oi / 0.21) + H_oi * 0.5,
        )

        # Front hood nose (upright from FRONT: u = +x, v = z - z_c!)
        hood_om = (ny > 0.40) & (z > 1.72) & (z < 2.12) & (ax < 0.58)
        _blend_plate(c, hood_om, omega_it, lambda: x[hood_om] * (W_oi / 0.96) + W_oi * 0.5, lambda: (z[hood_om] - 1.92) * (H_oi / 0.23) + H_oi * 0.5)

        # Navy roof bold yellow 'OMEGASIM' (upright from FRONT: u = +x, v = z - z_c!)
        roof_om = (ny > 0.55) & (y > 1.14) & (z > -1.04) & (z < -0.18) & (ax < 0.54)
        _blend_plate(c, roof_om, omega_it, lambda: x[roof_om] * (W_oi / 0.94) + W_oi * 0.5, lambda: (z[roof_om] + 0.60) * (H_oi / 0.28) + H_oi * 0.5)

        # Rear bumper vertical face center 'OMEGASIM' (exact Photo 2!)
        rb_om = (nz < -0.45) & (z < -2.10) & (y > 0.36) & (y < 0.62) & (ax < 0.50)
        _blend_plate(c, rb_om, omega_it, lambda: (-x[rb_om]) * (W_oi / 0.86) + W_oi * 0.5, lambda: (0.49 - y[rb_om]) * (H_oi / 0.19) + H_oi * 0.5)

        # Green endurance class badge 'AM 77' on lower rear bumper center (exact Photo 2!)
        am77 = _build_wordmark("AM 77", w_px=240, h_px=96, fill=(248, 250, 252, 255), stroke=None, font_size=62)
        am77_im = Image.new("RGBA", (240, 96), (26, 146, 72, 255))
        am77_im.alpha_composite(Image.fromarray(am77, "RGBA"))
        am77_arr = np.asarray(am77_im)
        rb_am = (nz < -0.45) & (z < -2.10) & (y > 0.22) & (y < 0.34) & (ax < 0.14)
        _blend_plate(c, rb_am, am77_arr, lambda: (-x[rb_am]) * (240 / 0.24) + 120.0, lambda: (0.28 - y[rb_am]) * (96 / 0.095) + 48.0)

        # 4) Crisp White '#77' Door Numberplate (GT OMEGA / 77) right ahead of 'OMEGASIM'!
        plate77 = _build_nacht_door_plate(400, 340)
        H_p7, W_p7 = plate77.shape[:2]
        door_n77 = seite & (z > -0.02) & (z < 0.44) & (y > 0.36) & (y < 0.76)
        _blend_plate(
            c, door_n77, plate77,
            lambda: np.where(x[door_n77] > 0.0, 0.21 - z[door_n77], z[door_n77] - 0.21) * (W_p7 / 0.42) + W_p7 * 0.5,
            lambda: (0.55 - y[door_n77]) * (H_p7 / 0.35) + H_p7 * 0.5,
        )

        # White 'APEX / RACING TEAM' badge ahead of #77 plate & on hood scoop (replaces GRUPO PROM!)
        apex_w = _build_apex_badge(240, 104, fg=(246, 248, 252, 255), sub="RACING TEAM")
        H_aw, W_aw = apex_w.shape[:2]
        fend_ap = seite & (z > 0.46) & (z < 0.88) & (y > 0.34) & (y < 0.58)
        _blend_plate(c, fend_ap, apex_w, lambda: np.where(x[fend_ap] > 0.0, 0.67 - z[fend_ap], z[fend_ap] - 0.67) * (W_aw / 0.36) + W_aw * 0.5, lambda: (0.45 - y[fend_ap]) * (H_aw / 0.16) + H_aw * 0.5)

        # FRANELLI blue/yellow tyre tabs cleanly below headlight (avoiding front brake duct!)
        franelli_b = _build_franelli_tab(220, 72, "blue_yellow")
        H_fb, W_fb = franelli_b.shape[:2]
        fr_f = seite & (z > 1.72) & (z < 1.98) & (y > 0.35) & (y < 0.48)
        _blend_plate(c, fr_f, franelli_b, lambda: np.where(x[fr_f] > 0.0, 1.85 - z[fr_f], z[fr_f] - 1.85) * (W_fb / 0.22) + W_fb * 0.5, lambda: (0.415 - y[fr_f]) * (H_fb / 0.08) + H_fb * 0.5)

        # 5) Deep Navy Side Mirrors (exact Photo 1 & 3!)
        mirrors = (ax > 0.84) & (y > 0.81) & (y < 0.99) & (z > -0.14) & (z < 0.36)
        c[mirrors] = NAVY_BASE
        c[mirrors & (np.abs(y - 0.895) < 0.011) & (nz > 0.15)] = NAVY_YEL

        # 6) Satin-Black Carbon Rear Wing Mainplane with White '///// OMG' (upright from FRONT!) + Deep Navy Endplates
        wing_all = (y > 1.00) & (z < -1.88)
        wing_blade = wing_all & (ax < 0.935)
        wing_ep = wing_all & (ax >= 0.935)
        if np.any(wing_blade):
            c[wing_blade] = _carbon_weave(x[wing_blade], z[wing_blade], amp=2.4)
        if np.any(wing_ep):
            c[wing_ep] = NAVY_BASE
            ep_y = y[wing_ep]
            ep_z = z[wing_ep]
            ep_jag = 1.062 + np.sin(ep_z * 32.0) * 0.014
            c[np.flatnonzero(wing_ep)[ep_y < ep_jag]] = NAVY_YEL

        omg_wh = _build_omg_banner(1024, 220, text_col=(248, 250, 252, 255), bar_col=(248, 250, 252, 255), sub_label="MERCORA")
        H_ow, W_ow = omg_wh.shape[:2]
        wing_top = wing_blade & (ny > 0.35) & (y > 1.14) & (z > -2.35) & (z < -1.96) & (ax < 0.88)
        _blend_plate(c, wing_top, omg_wh, lambda: x[wing_top] * (W_ow / 1.56) + W_ow * 0.5, lambda: (z[wing_top] + 2.16) * (H_ow / 0.31) + H_ow * 0.5)

        wing_ep_out = wing_ep & (np.abs(nx) > 0.35) & (y > 1.08) & (y < 1.24) & (z > -2.34) & (z < -1.94)
        _blend_plate(
            c, wing_ep_out, omega_it,
            lambda: np.where(x[wing_ep_out] > 0.0, -2.14 - z[wing_ep_out], z[wing_ep_out] + 2.14) * (W_oi / 0.38) + W_oi * 0.5,
            lambda: (1.16 - y[wing_ep_out]) * (H_oi / 0.115) + H_oi * 0.5,
        )

        canvas[valid] = c

    canvas = _dilate_uv_gutters(canvas, valid, iters=10)
    out_path = os.path.join(EVO_DIR, "amggt3evo_livree_nacht.webp")
    Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB").save(out_path, "WEBP", quality=90, method=6)
    print(f"[amggt3evo] nacht -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")


# ---------------------------------------------------------------------------
# LIVERY 5: OMEGA #1 PINK / BLAU — Exact DTM #1 Pink/White/Royal-Blue photos!
# ---------------------------------------------------------------------------

def build_amggt3evo_pink(pos_map, nrm_map, valid):
    size = pos_map.shape[0]
    canvas = np.zeros((size, size, 3), dtype=np.float32)
    canvas[:] = PINK_BASE

    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

        rng = np.random.default_rng(1001)
        flake = rng.normal(0.0, 1.2, (len(x), 1)).astype(np.float32)
        crown = np.clip(ny, -0.35, 1.0)[:, None]
        t_hi = np.clip(crown, 0.0, 1.0)
        t_lo = np.clip(-crown * 1.35, 0.0, 1.0)

        c = np.broadcast_to(PINK_BASE, (len(x), 3)).copy() + flake
        c = c * (1.0 - t_hi * 0.22) + PINK_HI * (t_hi * 0.22)
        c = c * (1.0 - t_lo * 0.24) + PINK_DK * (t_lo * 0.24)

        c_blu = np.broadcast_to(PINK_BLU, (len(x), 3)).copy() + flake
        # Subtle glossy water-bubble wave shimmer inside royal-blue lower zone (exact Photo 1 & 3!)
        bubbles = (np.sin(z * 38.0 + y * 24.0) * np.cos(z * 22.0 - ax * 32.0) * 0.5 + 0.5)[:, None]
        c_blu = c_blu * (1.0 - bubbles * 0.26) + PINK_BLU_HI * (bubbles * 0.26)
        c_blu = c_blu * (1.0 - t_lo * 0.25) + PINK_BLU_DK * (t_lo * 0.25)

        seite = (ax > 0.64) & (np.abs(nx) > 0.22) & (y < 1.04)

        # 1) Iconic Sweeping Crisp-White Door Panel, Upper Hood Wings, Nose Sponsor Bay & Rear Bumper Strip!
        #    Door white wedge rises dynamically toward the rear wheel arch (exact Photo 3 & 4!)
        y_wh_top = 0.62 + np.clip((-0.20 - z) / 0.90, -0.15, 1.0) * 0.16
        y_wh_bot = 0.27 + np.clip((-0.30 - z) / 0.85, -0.15, 1.0) * 0.14
        door_white = seite & (z > -1.06) & (z < 0.62) & (y > y_wh_bot) & (y < y_wh_top)
        #    Front nose white bay above Panamericana grille (exact Photo 2 & 4!)
        nose_white = (ny > 0.35) & (z > 1.66) & (z < 2.16) & (ax < 0.56)
        #    Upper hood white cowl wings flanking pink hood scoop (exact Photo 2!)
        cowl_white = (ny > 0.42) & (z > 0.56) & (z < 1.24) & (ax < 0.68) & (~((z > 0.94) & (ax < 0.30)))
        #    Rear bumper white center band (exact Photo 1!)
        rear_white = (nz < -0.40) & (z < -2.04) & (y > 0.33) & (y < 0.56) & (ax < 0.72)
        #    Roof side-rail crisp white trim
        roof_rail_wh = (y > 0.94) & (z > -1.25) & (z < 0.22) & (ax > 0.46) & (ax < 0.66) & (ny > 0.25)
        c[door_white | nose_white | cowl_white | rear_white | roof_rail_wh] = WHITE_CRISP

        # 2) Electric Royal-Blue Lower Skirt / Rocker, Front Splitter Cheeks, Rear Bumper Lower Half & Front Fender Vents!
        y_blu_side = 0.28 + np.clip((-0.30 - z) / 0.95, 0.0, 1.0) * 0.12
        blue_rocker = seite & (z > -1.02) & (z < 0.76) & (y < y_blu_side)
        blue_rear_corner = (z < -1.62) & (y < 0.44) & ((ax > 0.58) | (nz < -0.35))
        blue_rear_low = (nz < -0.40) & (z < -2.04) & (y < 0.34)
        blue_front_low = (z > 1.72) & (y < 0.24) & (ax > 0.45)
        #    Signature royal-blue louver vent accent stripe above front wheels (exact Photo 2, 3, 4!)
        blue_fender_vent = (ny > 0.32) & (z > 1.22) & (z < 1.70) & (ax > 0.58) & (ax < 0.88)
        m_blu = blue_rocker | blue_rear_corner | blue_rear_low | blue_front_low | blue_fender_vent
        c[m_blu] = c_blu[m_blu]
        # Crisp white diagonal louver slits inside the royal-blue front fender vent!
        if np.any(blue_fender_vent):
            zbv = z[blue_fender_vent]
            slit_wh = np.mod((zbv - 1.22) / 0.072, 1.0) < 0.26
            c[np.flatnonzero(blue_fender_vent)[slit_wh]] = WHITE_CRISP

        # 3) Door Block: ALWAYS Angled '#1' Plate FORWARD (z=+0.16) + Giant Cobalt-Blue 'OMEGA' REARWARD (z=-0.52) on BOTH sides!
        plate1 = _build_pink_plate_1(430, 200)
        H_p1, W_p1 = plate1.shape[:2]
        door_1 = seite & (z > -0.06) & (z < 0.40) & (y > 0.34) & (y < 0.62)
        _blend_plate(
            c, door_1, plate1,
            lambda: np.where(x[door_1] > 0.0, 0.16 - z[door_1], z[door_1] - 0.16) * (W_p1 / 0.41) + W_p1 * 0.5,
            lambda: (0.48 - y[door_1]) * (H_p1 / 0.215) + H_p1 * 0.5,
        )

        omega_bwt = _build_pink_omega_logo(780, 240, with_sub=True)
        H_ob, W_ob = omega_bwt.shape[:2]
        door_om = seite & (z > -0.94) & (z < -0.08) & (y > 0.34) & (y < 0.72)
        _blend_plate(
            c, door_om, omega_bwt,
            lambda: np.where(x[door_om] > 0.0, -0.52 - z[door_om], z[door_om] + 0.52) * (W_ob / 0.78) + W_ob * 0.5,
            lambda: (0.53 - y[door_om]) * (H_ob / 0.255) + H_ob * 0.5,
        )

        # 4) Front White Nose Cobalt-Blue 'VISTAIR', Hood '#1' Plate & White 'APEX' Scoop Text
        omega_nose = _build_wordmark("VISTAIR", w_px=680, h_px=180, fill=(10, 66, 178, 255), font_size=122)
        H_on, W_on = omega_nose.shape[:2]
        nose_om = (ny > 0.35) & (z > 1.74) & (z < 2.12) & (ax < 0.50)
        _blend_plate(c, nose_om, omega_nose, lambda: x[nose_om] * (W_on / 0.86) + W_on * 0.5, lambda: (z[nose_om] - 1.93) * (H_on / 0.24) + H_on * 0.5)

        hood_1 = (ny > 0.45) & (z > 0.64) & (z < 0.98) & (ax < 0.24)
        _blend_plate(c, hood_1, plate1, lambda: x[hood_1] * (W_p1 / 0.42) + W_p1 * 0.5, lambda: (z[hood_1] - 0.81) * (H_p1 / 0.22) + H_p1 * 0.5)

        apex_wh = _build_wordmark("APEX", w_px=420, h_px=130, fill=(248, 250, 252, 255), italic=True, font_size=92)
        H_aw, W_aw = apex_wh.shape[:2]
        hood_ap = (ny > 0.42) & (z > 1.04) & (z < 1.38) & (ax < 0.30)
        _blend_plate(c, hood_ap, apex_wh, lambda: x[hood_ap] * (W_aw / 0.46) + W_aw * 0.5, lambda: (z[hood_ap] - 1.21) * (H_aw / 0.16) + H_aw * 0.5)

        # 5) Pink Roof: Cobalt-Blue 'RACE THE WORLD' + Stylized White Globe (upright from FRONT: u=+x, v=z-z_c!)
        roof_sl = _build_pink_roof_slogan(720, 420)
        H_rs, W_rs = roof_sl.shape[:2]
        roof_m = (ny > 0.55) & (y > 1.14) & (z > -1.08) & (z < -0.14) & (ax < 0.48)
        _blend_plate(c, roof_m, roof_sl, lambda: x[roof_m] * (W_rs / 0.80) + W_rs * 0.5, lambda: (z[roof_m] + 0.61) * (H_rs / 0.54) + H_rs * 0.5)

        # 6) Rear White Bumper Cobalt-Blue 'OMEGA' (exact Photo 1!)
        rb_om = (nz < -0.45) & (z < -2.10) & (y > 0.34) & (y < 0.54) & (ax < 0.40)
        _blend_plate(c, rb_om, omega_nose, lambda: (-x[rb_om]) * (W_on / 0.66) + W_on * 0.5, lambda: (0.44 - y[rb_om]) * (H_on / 0.16) + H_on * 0.5)

        # 7) Crisp White Side Mirror Caps (exact Photos 1-4!)
        mirrors = (ax > 0.84) & (y > 0.81) & (y < 0.99) & (z > -0.14) & (z < 0.36)
        c[mirrors] = WHITE_CRISP

        # 8) Signature HOT-PINK Rear Wing Mainplane with White '///// MERCORA' + CRIMSON-RED Endplates with White Oval 'VSR'
        wing_all = (y > 1.00) & (z < -1.88)
        wing_blade = wing_all & (ax < 0.935)
        wing_ep = wing_all & (ax >= 0.935)
        c[wing_blade] = PINK_BASE
        c[wing_ep] = PINK_RED_EP

        omg_wh = _build_omg_banner(1024, 220, text_col=(248, 250, 252, 255), bar_col=(248, 250, 252, 255), sub_label="MERCORA")
        H_ow, W_ow = omg_wh.shape[:2]
        wing_top = wing_blade & (ny > 0.35) & (y > 1.14) & (z > -2.35) & (z < -1.96) & (ax < 0.88)
        _blend_plate(c, wing_top, omg_wh, lambda: x[wing_top] * (W_ow / 1.56) + W_ow * 0.5, lambda: (z[wing_top] + 2.16) * (H_ow / 0.31) + H_ow * 0.5)

        ep_omg = _build_pink_endplate_omg(360, 220)
        H_ep, W_ep = ep_omg.shape[:2]
        wing_ep_out = wing_ep & (np.abs(nx) > 0.35) & (y > 1.04) & (y < 1.25) & (z > -2.34) & (z < -1.94)
        _blend_plate(
            c, wing_ep_out, ep_omg,
            lambda: np.where(x[wing_ep_out] > 0.0, -2.14 - z[wing_ep_out], z[wing_ep_out] + 2.14) * (W_ep / 0.36) + W_ep * 0.5,
            lambda: (1.145 - y[wing_ep_out]) * (H_ep / 0.20) + H_ep * 0.5,
        )

        canvas[valid] = c

    canvas = _dilate_uv_gutters(canvas, valid, iters=10)
    out_path = os.path.join(EVO_DIR, "amggt3evo_livree_pink.webp")
    Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB").save(out_path, "WEBP", quality=90, method=6)
    print(f"[amggt3evo] pink -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")


# ---------------------------------------------------------------------------
# CALIPERS & FORGED RIMS (trademark-free, removes red BBS)
# ---------------------------------------------------------------------------

def build_amggt3evo_hardware():
    cal_orig = np.asarray(
        Image.open(os.path.join(EVO_DIR, "tx_mi_mercedes_amg_gt3_evo_caliper_inst.webp")).convert("RGB"),
        dtype=np.float32,
    )
    lum_c = (0.299 * cal_orig[:, :, 0] + 0.587 * cal_orig[:, :, 1] + 0.114 * cal_orig[:, :, 2]) / 255.0
    body_w = np.clip((lum_c - 0.24) / 0.22, 0.0, 1.0)[:, :, None]
    yellow_cal = np.clip(lum_c[:, :, None] * np.array([390.0, 322.0, 36.0], dtype=np.float32), 0.0, 255.0)
    cal_out = cal_orig * (1.0 - body_w) + yellow_cal * body_w
    cal_path = os.path.join(EVO_DIR, "amggt3evo_caliper_gelb.webp")
    Image.fromarray(np.clip(np.round(cal_out), 0, 255).astype(np.uint8), "RGB").save(cal_path, "WEBP", quality=88, method=6)
    print(f"[amggt3evo] yellow caliper -> {cal_path} ({os.path.getsize(cal_path) // 1024} KB)")

    rim_orig = np.asarray(
        Image.open(os.path.join(EVO_DIR, "tx_mi_mercedes_amg_gt3_evo_rim_inst.webp")).convert("RGB"),
        dtype=np.float32,
    )
    H_r, W_r = rim_orig.shape[:2]
    rr, rg, rb = rim_orig[:, :, 0], rim_orig[:, :, 1], rim_orig[:, :, 2]
    bbs_red = (rr > 140) & (rr > rg * 1.4) & (rr > rb * 1.4)
    bbs_box = np.zeros(rr.shape, dtype=bool)
    bbs_box[int(H_r * 0.26) : int(H_r * 0.38), int(W_r * 0.67) : int(W_r * 0.76)] = True
    bbs_clean = bbs_box & ((rr > 90) | bbs_red)

    yy_r, xx_r = np.mgrid[0:H_r, 0:W_r]
    dist_cl = np.hypot(xx_r - W_r * 0.818, yy_r - H_r * 0.822)
    ring_cl = (dist_cl > W_r * 0.078) & (dist_cl < W_r * 0.094)

    rim_specs = [
        ("amggt3evo_rim_greenhell.webp", 0.78, np.array([48.0, 178.0, 56.0], dtype=np.float32)),
        ("amggt3evo_rim_mamba.webp", 0.56, np.array([232.0, 236.0, 240.0], dtype=np.float32)),
        ("amggt3evo_rim_eifel.webp", 0.64, np.array([40.0, 170.0, 246.0], dtype=np.float32)),   # Stealth black + sky-blue center-lock (exact #4!)
        ("amggt3evo_rim_nacht.webp", 0.58, np.array([248.0, 208.0, 20.0], dtype=np.float32)),   # Stealth black + electric yellow center-lock accent
        ("amggt3evo_rim_pink.webp", 0.56, np.array([248.0, 128.0, 192.0], dtype=np.float32)),   # Stealth black + hot-pink center-lock ring
    ]
    for fn, dark_k, ring_col in rim_specs:
        rim_out = rim_orig.copy()
        rim_out[bbs_clean] = np.array([36.0, 38.0, 42.0], dtype=np.float32)
        rim_out = np.clip(rim_out * dark_k, 0.0, 255.0)
        rim_out[ring_cl] = ring_col
        rp = os.path.join(EVO_DIR, fn)
        Image.fromarray(np.clip(np.round(rim_out), 0, 255).astype(np.uint8), "RGB").save(rp, "WEBP", quality=88, method=6)
        print(f"[amggt3evo] rim -> {rp} ({os.path.getsize(rp) // 1024} KB)")


def _write_json_livree(folder, livree_block):
    for jname in ("auto.json", "auto_perf.json"):
        jp = os.path.join(folder, jname)
        if not os.path.isfile(jp):
            continue
        meta = json.load(open(jp, encoding="utf-8"))
        meta["livree"] = livree_block
        with open(jp, "w", encoding="utf-8", newline="\n") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        print(f"  updated {os.path.relpath(jp, REPO)}")


def build_amggt3evo_all():
    pos_map, nrm_map, valid = _raster_bake_evo(size=2048)
    build_amggt3evo_greenhell(pos_map, nrm_map, valid)
    build_amggt3evo_mamba(pos_map, nrm_map, valid)
    build_amggt3evo_eifel(pos_map, nrm_map, valid)
    build_amggt3evo_nacht(pos_map, nrm_map, valid)
    build_amggt3evo_pink(pos_map, nrm_map, valid)
    build_amggt3evo_hardware()

    livree_evo = {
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
            },
            {
                "id": "mamba",
                "name": "Mamba #22 (Gelb / Grün)",
                "tex": "amggt3evo_livree_mamba.webp",
                "vorschau": "vorschau_mamba.webp",
                "radTex": {
                    "tx_mi_mercedes_amg_gt3_evo_rim_inst.webp": "amggt3evo_rim_mamba.webp",
                },
                "anbauTex": {
                    "tx_mi_mercedes_amg_gt3_evo_caliper_inst.webp": "amggt3evo_caliper_gelb.webp",
                },
            },
            {
                "id": "eifel",
                "name": "Eifel 24h #4 (Blau / Gelb)",
                "tex": "amggt3evo_livree_eifel.webp",
                "vorschau": "vorschau_eifel.webp",
                "radTex": {
                    "tx_mi_mercedes_amg_gt3_evo_rim_inst.webp": "amggt3evo_rim_eifel.webp",
                },
                "anbauTex": {
                    "tx_mi_mercedes_amg_gt3_evo_caliper_inst.webp": "amggt3evo_caliper_gelb.webp",
                },
            },
            {
                "id": "nacht",
                "name": "Omega #77 (Nachtblau / Gelb)",
                "tex": "amggt3evo_livree_nacht.webp",
                "vorschau": "vorschau_nacht.webp",
                "radTex": {
                    "tx_mi_mercedes_amg_gt3_evo_rim_inst.webp": "amggt3evo_rim_nacht.webp",
                },
                "anbauTex": {
                    "tx_mi_mercedes_amg_gt3_evo_caliper_inst.webp": "amggt3evo_caliper_gelb.webp",
                },
            },
            {
                "id": "pink",
                "name": "Vistair #1 (Pink / Blau)",
                "tex": "amggt3evo_livree_pink.webp",
                "vorschau": "vorschau_pink.webp",
                "radTex": {
                    "tx_mi_mercedes_amg_gt3_evo_rim_inst.webp": "amggt3evo_rim_pink.webp",
                },
                "anbauTex": {
                    "tx_mi_mercedes_amg_gt3_evo_caliper_inst.webp": "amggt3evo_caliper_gelb.webp",
                },
            },
        ],
    }
    if "--no-json" not in sys.argv:
        _write_json_livree(EVO_DIR, livree_evo)


def build_amggt_greenhell():
    gh_path = os.path.join(GT_DIR, "amggt_livree_greenhell.png")
    Image.new("RGB", (4, 4), (34, 154, 44)).save(gh_path, "PNG")
    rim_path = os.path.join(GT_DIR, "amggt_felge_schwarz.png")
    Image.new("RGB", (4, 4), (32, 34, 38)).save(rim_path, "PNG")

    livree_gt = {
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
    if "--no-json" not in sys.argv:
        _write_json_livree(GT_DIR, livree_gt)
    print("[amggt] Green Hell Magno + satin-black rims synced to auto.json & auto_perf.json")


def main():
    build_amggt3evo_all()
    build_amggt_greenhell()


if __name__ == "__main__":
    main()
