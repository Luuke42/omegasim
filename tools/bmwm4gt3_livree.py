#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
BMW M4 GT3 (bmwm4gt3) — 'Omega #15 (Tuerkis / Gelb)' AAA 2048x2048 Livery Generator
Faithful to the #15 British GT Turquoise / Neon-Yellow / White reference photos (100% trademark-free!).

Generates:
1) img/autos/bmwm4gt3/bmwm4gt3_livree_omega15.webp (2048x2048)
2) Updates livree block in BOTH img/autos/bmwm4gt3/auto.json and auto_perf.json.

Usage:
    python tools/bmwm4gt3_livree.py
"""

import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt

M4_DIR = os.path.join(REPO, "img", "autos", "bmwm4gt3")

# Exact #15 Turquoise / Electric Neon-Yellow / Crisp White / Satin Carbon palette
M4_WHITE = np.array([242.0, 245.0, 248.0], dtype=np.float32)
M4_WHITE_SH = np.array([204.0, 210.0, 218.0], dtype=np.float32)
M4_YEL = np.array([244.0, 234.0, 34.0], dtype=np.float32)
M4_YEL_HI = np.array([254.0, 248.0, 96.0], dtype=np.float32)
M4_YEL_SH = np.array([208.0, 196.0, 16.0], dtype=np.float32)
M4_TEAL = np.array([34.0, 178.0, 212.0], dtype=np.float32)
M4_TEAL_HI = np.array([72.0, 208.0, 238.0], dtype=np.float32)
M4_TEAL_DK = np.array([18.0, 128.0, 164.0], dtype=np.float32)
M4_CARBON = np.array([18.0, 20.0, 24.0], dtype=np.float32)
M4_NAVY = np.array([18.0, 26.0, 42.0], dtype=np.float32)

# Exact #99 N24h Yellow / Gunmetal-Silver / Pure-White / Crimson palette (ROWE #99 reference photos 33955-33962!)
R99_YEL = np.array([248.0, 204.0, 16.0], dtype=np.float32)
R99_YEL_HI = np.array([255.0, 228.0, 68.0], dtype=np.float32)
R99_YEL_SH = np.array([208.0, 162.0, 6.0], dtype=np.float32)
R99_GUN = np.array([86.0, 92.0, 102.0], dtype=np.float32)
R99_GUN_HI = np.array([124.0, 132.0, 144.0], dtype=np.float32)
R99_GUN_DK = np.array([50.0, 54.0, 62.0], dtype=np.float32)
R99_RED = np.array([224.0, 32.0, 38.0], dtype=np.float32)

# Body parts on tx_body.webp that should be painted (leaving grilles, clamps, exhaust, latches, glass mirror untouched!)
PAINT_PARTS = {
    "Body-Body_n3d",
    "Body-Roof_n3d",
    "Body-RoofEdge_n3d",
    "Body-Wing_n3d",
    "Body-Endplate_n3d",
    "Body-WingGooseNeck_n3d",
    "Body-WingMount_n3d",
    "Body-WingMirror_n3d",
    "Body-DoorHandle_n3d",
}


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


def _font_clean(size):
    for p in (
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
        "DejaVuSans.ttf",
    ):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return _font(size)


def _font_narrow(size):
    for p in (
        "C:/Windows/Fonts/impact.ttf",
        "C:/Windows/Fonts/ariblk.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
    ):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return _font(size)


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
    rgb, a = _sample_rgba(plate, u_fn(), v_fn())
    nz = a > 1e-4
    if np.any(nz):
        idx = np.flatnonzero(mask)[nz]
        c[idx] = c[idx] * (1.0 - a[nz, None]) + rgb[nz] * a[nz, None]


def _carbon_weave(x, z, base=M4_CARBON, amp=2.6):
    tw = np.sin((x + z) * 480.0) * np.sin((x - z) * 480.0)
    return np.clip(base + (tw * amp)[:, None], 8.0, 30.0)


def _raster_bake_m4(size=2048):
    meta, verts, idx_all = bin_kompakt.lesen(
        os.path.join(M4_DIR, "auto.json"), os.path.join(M4_DIR, "auto.bin")
    )
    part_names = sorted(PAINT_PARTS)
    name_to_id = {n: i + 1 for i, n in enumerate(part_names)}

    pos_map = np.zeros((size, size, 3), dtype=np.float32)
    nrm_map = np.zeros((size, size, 3), dtype=np.float32)
    part_map = np.zeros((size, size), dtype=np.int16)

    for t in meta["teile"]:
        if t.get("tex") != "tx_body.webp":
            continue
        pname = t["name"]
        if pname not in name_to_id:
            continue
        pid = name_to_id[pname]
        e0 = int(t.get("ecke0") or 0)
        i0 = int(t["index0"])
        ni = int(t["indizes"])
        idx = idx_all[i0 : i0 + ni].astype(np.int64) + e0
        D = verts[idx].reshape(-1, 3, 8)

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
            part_map[gy, gx] = pid

    valid = part_map > 0
    if np.any(valid):
        nm = nrm_map[valid]
        nm /= np.linalg.norm(nm, axis=1, keepdims=True) + 1e-9
        nrm_map[valid] = nm
    return pos_map, nrm_map, part_map, name_to_id


def _dilate_painted_edges(canvas, painted_mask, keep_hw_mask, iters=6):
    """Bleed painted UV island pixels slightly into gutters without overwriting hardware islands."""
    out = canvas.copy()
    v = painted_mask.copy()
    for _ in range(iters):
        inv = (~v) & (~keep_hw_mask)
        if not np.any(inv):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(v.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sv = np.roll(np.roll(v, dy, axis=0), dx, axis=1)
            sc = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            if dy == 1: sv[0, :] = False
            elif dy == -1: sv[-1, :] = False
            if dx == 1: sv[:, 0] = False
            elif dx == -1: sv[:, -1] = False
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


# ---------------------------------------------------------------------------
# DECAL PLATES FOR BMW M4 GT3 #15 (100% trademark-free!)
# ---------------------------------------------------------------------------

def _build_m4_plate_15(w_mm=380, h_mm=330):
    """Exact #15 British GT style white numberplate with dark-charcoal '#OMEGAGT' top strip & huge black '15'."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)], fill=(248, 250, 252, 255), outline=(22, 26, 32, 255), width=int(6 * SS))
    hdr_h = int(66 * SS)
    d.rectangle([int(14 * SS), int(14 * SS), W - int(14 * SS), int(14 * SS) + hdr_h], fill=(24, 28, 34, 255))
    f_hdr = _font(int(40 * SS))
    bb = f_hdr.getbbox("#OMEGAGT")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(14 * SS) + (hdr_h - (bb[3] - bb[1])) // 2 - bb[1]), "#OMEGAGT", font=f_hdr, fill=(248, 250, 252, 255))
    f_num = _font_narrow(int(196 * SS))
    bb = f_num.getbbox("15")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(22 * SS) + hdr_h + ((H - int(32 * SS) - hdr_h) - (bb[3] - bb[1])) // 2 - bb[1]), "15", font=f_num, fill=(18, 22, 28, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_m4_door_omega(w_mm=780, h_mm=310):
    """
    Signature #15 door sponsor graphic (matches the exact visual layout of 'Muscle Miracle O' in Photos 3 & 4,
    100% trademark-free!): crisp dark stacked 'Omega / Sim' + iconic turquoise-filled dark-ringed O emblem!
    """
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # Stacked bold clean modern typography on the left
    f1 = _font(int(114 * SS))
    f2 = _font_clean(int(108 * SS))
    d.text((int(26 * SS), int(26 * SS)), "Omega", font=f1, fill=(24, 28, 36, 255))
    d.text((int(34 * SS), int(154 * SS)), "Motors", font=f2, fill=(24, 28, 36, 255))

    # Iconic bold dark-charcoal ring with turquoise core circle on the right (exact Photo 3 & 4 motif!)
    cx, cy, r_out = int(635 * SS), int(162 * SS), int(112 * SS)
    d.ellipse([cx - r_out, cy - r_out, cx + r_out, cy + r_out], fill=(24, 28, 36, 255))
    r_mid = int(94 * SS)
    d.ellipse([cx - r_mid, cy - r_mid, cx + r_mid, cy + r_mid], fill=(246, 238, 44, 255))
    r_in = int(74 * SS)
    d.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=(38, 180, 212, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_m4_aero_sash(w_mm=720, h_mm=140):
    """Crisp dark-navy geometric emblem + 'OMG Aerospace' for the sweeping turquoise rear-quarter sash."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Sharp geometric diamond-bracket motorsport icon on left (mirrors EL Aerospace visual weight!)
    pts = [(26, 70), (64, 26), (104, 70), (64, 114)]
    d.polygon([(x * SS, y * SS) for x, y in pts], outline=(16, 24, 40, 255), fill=None)
    d.line([(28 * SS, 70 * SS), (64 * SS, 30 * SS), (96 * SS, 62 * SS)], fill=(16, 24, 40, 255), width=int(14 * SS))
    d.line([(100 * SS, 70 * SS), (64 * SS, 110 * SS), (32 * SS, 78 * SS)], fill=(16, 24, 40, 255), width=int(14 * SS))
    f1 = _font(int(64 * SS))
    f2 = _font_clean(int(58 * SS))
    d.text((int(128 * SS), int(34 * SS)), "OMG", font=f1, fill=(16, 24, 40, 255))
    d.text((int(316 * SS), int(38 * SS)), "Aerospace", font=f2, fill=(16, 24, 40, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_m4_rear_design(w_mm=760, h_mm=290):
    """Crisp white-bumper rear sponsor stack: 'omega / sim racing systems' + 'APEX Group' + 'GT3' badge."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Small twin diagonal bar icon + 'omega' bold clean typography
    d.polygon([(145 * SS, 42 * SS), (170 * SS, 42 * SS), (156 * SS, 116 * SS), (132 * SS, 116 * SS)], fill=(22, 26, 34, 255))
    d.polygon([(180 * SS, 42 * SS), (205 * SS, 42 * SS), (191 * SS, 116 * SS), (167 * SS, 116 * SS)], fill=(34, 178, 212, 255))
    f1 = _font_clean(int(96 * SS))
    f2 = _font_clean(int(34 * SS))
    f3 = _font(int(42 * SS))
    d.text((int(224 * SS), int(26 * SS)), "omega", font=f1, fill=(22, 26, 34, 255))
    d.text((int(228 * SS), int(134 * SS)), "motorsport systems ltd", font=f2, fill=(56, 62, 74, 255))
    # Lower 'GT3' dark yellow-text badge + 'APEX Group'
    d.rectangle([int(52 * SS), int(188 * SS), int(220 * SS), int(256 * SS)], fill=(24, 28, 34, 255))
    f_gt = _font(int(36 * SS))
    bb = f_gt.getbbox("GT-CUP")
    d.text((int(52 * SS) + (int(168 * SS) - (bb[2] - bb[0])) // 2 - bb[0], int(188 * SS) + (int(68 * SS) - (bb[3] - bb[1])) // 2 - bb[1]), "GT-CUP", font=f_gt, fill=(246, 234, 34, 255))
    d.text((int(275 * SS), int(196 * SS)), "APEX Group", font=f3, fill=(28, 34, 44, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_m4_hood_nose(w_mm=720, h_mm=220):
    """Clean white-nose sponsor stack above the twin kidney grilles: geometric diamond + 'OMEGA / RACE TOGETHER'."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Geometric double-diamond emblem on left
    cx, cy = int(175 * SS), int(86 * SS)
    for r in (54, 32):
        pts = [(cx, cy - r * SS), (cx + r * SS, cy), (cx, cy + r * SS), (cx - r * SS, cy)]
        d.polygon(pts, outline=(22, 26, 34, 255), width=int(10 * SS))
    f1 = _font(int(58 * SS))
    f2 = _font(int(26 * SS))
    f3 = _font(int(36 * SS))
    d.text((int(258 * SS), int(34 * SS)), "OMEGA", font=f1, fill=(24, 28, 36, 255))
    d.text((int(260 * SS), int(102 * SS)), "RACE TOGETHER", font=f2, fill=(44, 50, 62, 255))
    bb = f3.getbbox("APEX GT")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(154 * SS) - bb[1]), "APEX GT", font=f3, fill=(214, 28, 34, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_m4_roof_omg(w_px=640, h_px=260):
    """Bold outlined crisp white 'OMG / RACING' graphic for the turquoise roof (mirrors RAM RACING!)."""
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(int(142 * SS))
    f2 = _font(int(42 * SS))
    bb1 = f1.getbbox("OMG")
    d.text(((W - (bb1[2] - bb1[0])) // 2 - bb1[0], int(18 * SS) - bb1[1]), "OMG", font=f1, fill=(34, 178, 212, 255), stroke_width=int(9 * SS), stroke_fill=(248, 250, 252, 255))
    bb2 = f2.getbbox("R A C I N G")
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(182 * SS) - bb2[1]), "R A C I N G", font=f2, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_m4_endplate_omg(w_px=360, h_px=220):
    """Bold charcoal-outlined 'OMG / RACING' on bright neon-yellow wing endplates (exact Photo 3 & 4!)."""
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(int(104 * SS))
    f2 = _font(int(36 * SS))
    bb1 = f1.getbbox("OMG")
    d.text(((W - (bb1[2] - bb1[0])) // 2 - bb1[0], int(26 * SS) - bb1[1]), "OMG", font=f1, fill=(246, 236, 38, 255), stroke_width=int(9 * SS), stroke_fill=(20, 26, 36, 255))
    bb2 = f2.getbbox("RACING")
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(152 * SS) - bb2[1]), "RACING", font=f2, fill=(20, 26, 36, 255))
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_m4_wing_top(w_px=1024, h_px=200):
    """Crisp white 'omega design' typography across the satin-black carbon rear wing blade."""
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font(int(108 * SS))
    txt = "// OMEGA SIM //"
    bb = f.getbbox(txt)
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), txt, font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_m4_rocker_text(w_mm=760, h_mm=100):
    """Crisp white 'OMEGA LOGISTICS' along the black lower side skirt (mirrors FOX LOGISTICS!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font(int(56 * SS))
    txt = "OMEGA LOGISTICS"
    bb = f.getbbox(txt)
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), txt, font=f, fill=(246, 248, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_franelli_tab(w_mm=220, h_mm=72):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)], fill=(250, 212, 16, 255), outline=(14, 16, 20, 255), width=int(4 * SS))
    d.rectangle([int(14 * SS), int(12 * SS), W - int(14 * SS), int(22 * SS)], fill=(214, 22, 26, 255))
    f = _font(int(36 * SS))
    bb = f.getbbox("FRANELLI")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(26 * SS) - bb[1]), "FRANELLI", font=f, fill=(214, 22, 26, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_small_label(txt, w_mm=240, h_mm=72, col=(20, 24, 32, 255)):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font(int(44 * SS))
    bb = f.getbbox(txt)
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), txt, font=f, fill=col)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


# --- ROWE-inspired Omega #99 N24h Plates (100% trademark-free, exact visual rhythm of Photos 33955-33962!) ---

def _build_r99_plate_99(w_mm=470, h_mm=310):
    """Exact N24h slanted crimson-framed '#99' plate: red top 'OMEGA OIL', red right diagonal 'EIFEL 24H', crisp white center '99'."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    P = lambda pts: [(int(x * SS), int(y * SS)) for x, y in pts]
    # Slanted parallelogram white base + crimson top & right stripe (exact Photo 33956 & 33962!)
    d.polygon(P([(54, 12), (456, 12), (402, 298), (12, 298)]), fill=(248, 250, 252, 255), outline=(24, 28, 34, 255))
    # Top crimson header bar
    d.polygon(P([(54, 12), (456, 12), (442, 82), (42, 82)]), fill=(216, 26, 36, 255))
    # Right diagonal crimson side strip
    d.polygon(P([(396, 12), (456, 12), (402, 298), (344, 298)]), fill=(216, 26, 36, 255))
    # Subtle bottom-left red '24h' corner tab
    d.polygon(P([(12, 240), (96, 240), (84, 298), (12, 298)]), fill=(216, 26, 36, 255))

    f_hdr = _font(int(36 * SS))
    bb = f_hdr.getbbox("KRONOS OIL")
    d.text((int(224 * SS) - (bb[2] - bb[0]) // 2 - bb[0], int(46 * SS) - (bb[3] - bb[1]) // 2 - bb[1]), "KRONOS OIL", font=f_hdr, fill=(248, 250, 252, 255))

    f_num = _font_narrow(int(172 * SS))
    bb = f_num.getbbox("99")
    d.text((int(214 * SS) - (bb[2] - bb[0]) // 2 - bb[0], int(186 * SS) - (bb[3] - bb[1]) // 2 - bb[1]), "99", font=f_num, fill=(18, 22, 28, 255))

    f_24 = _font(int(34 * SS))
    bb = f_24.getbbox("24H")
    d.text((int(52 * SS) - (bb[2] - bb[0]) // 2 - bb[0], int(268 * SS) - (bb[3] - bb[1]) // 2 - bb[1]), "24H", font=f_24, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_r99_wordmark(txt="OMEGA", w_px=820, h_px=210, fill=(248, 250, 252, 255), italic=True, font_size=142):
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = None
    for p in (("C:/Windows/Fonts/arialbi.ttf", "C:/Windows/Fonts/ariblk.ttf") if italic else ("C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf")):
        try:
            f = ImageFont.truetype(p, int(font_size * SS))
            break
        except OSError:
            continue
    if f is None:
        f = _font(int(font_size * SS))
    bb = f.getbbox(txt)
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), txt, font=f, fill=fill)
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_r99_roof_99(w_px=560, h_px=560):
    """Massive iconic bold white '99' across dark roof panel (exact Photos 33957 & 33959!)."""
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font_narrow(int(430 * SS))
    bb = f.getbbox("99")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), "99", font=f, fill=(248, 250, 252, 255), stroke_width=int(12 * SS), stroke_fill=(20, 24, 30, 255))
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_r99_rocker_bar(w_mm=840, h_mm=100):
    """Crisp white 'APEX    ///  50  ///    OMEGA MOTORSPORT' with blue/navy/red tri-bars along black side skirt!"""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(int(44 * SS))
    f2 = _font(int(56 * SS))
    d.text((int(30 * SS), int(24 * SS)), "APEX GT", font=f1, fill=(246, 248, 252, 255))
    # Classic motorsport sky-blue / cobalt / crimson tri-stripe flanking '50'
    for k, col in enumerate([(42, 166, 238, 255), (26, 68, 168, 255), (218, 28, 36, 255)]):
        bx = int((278 + k * 24) * SS)
        d.polygon([(bx + int(18 * SS), int(22 * SS)), (bx + int(34 * SS), int(22 * SS)), (bx + int(16 * SS), int(78 * SS)), (bx, int(78 * SS))], fill=col)
    d.text((int(366 * SS), int(16 * SS)), "50", font=f2, fill=(248, 250, 252, 255))
    d.text((int(468 * SS), int(24 * SS)), "BAVARIA GT", font=f1, fill=(246, 248, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_r99_apex_box(w_mm=280, h_mm=100):
    """Crisp white rectangular black-framed 'APEX///' badge (replaces H&R on front bumper & rear trunk!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)], fill=(248, 250, 252, 255), outline=(20, 24, 30, 255), width=int(6 * SS))
    f = _font(int(58 * SS))
    bb = f.getbbox("APEX///")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), "APEX///", font=f, fill=(20, 24, 30, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_r99_wing_top(w_px=1024, h_px=200):
    """Crisp white '/// 50  OMEGA OIL ///' with classic tri-color accent stripes on black carbon rear wing!"""
    SS = 2
    W, H = w_px * SS, h_px * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for k, col in enumerate([(42, 166, 238, 255), (26, 68, 168, 255), (218, 28, 36, 255)]):
        bx = int((86 + k * 34) * SS)
        d.polygon([(bx + int(32 * SS), int(34 * SS)), (bx + int(56 * SS), int(34 * SS)), (bx + int(24 * SS), int(166 * SS)), (bx, int(166 * SS))], fill=col)
    f = _font(int(104 * SS))
    d.text((int(224 * SS), int(36 * SS)), "50  KRONOS", font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_px, h_px), Image.LANCZOS))


def _build_franelli_blue_tab(w_mm=220, h_mm=72):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)], fill=(20, 66, 178, 255), outline=(246, 248, 252, 255), width=int(4 * SS))
    d.rectangle([int(10 * SS), int(10 * SS), int(34 * SS), H - int(10 * SS)], fill=(252, 214, 18, 255))
    f = _font(int(34 * SS))
    bb = f.getbbox("FRANELLI")
    d.text((int(44 * SS) - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1]), "FRANELLI", font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


# ---------------------------------------------------------------------------
# BUILD BMW M4 GT3 #15 LIVERY
# ---------------------------------------------------------------------------

def build_bmwm4gt3_omega15(orig_hi, orig_lum, pos_map, nrm_map, part_map, name_to_id):
    canvas = orig_hi.copy()

    pid_body = name_to_id["Body-Body_n3d"]
    pid_roof = name_to_id["Body-Roof_n3d"]
    pid_roof_edge = name_to_id["Body-RoofEdge_n3d"]
    pid_wing = name_to_id["Body-Wing_n3d"]
    pid_ep = name_to_id["Body-Endplate_n3d"]
    pid_goose = name_to_id["Body-WingGooseNeck_n3d"]
    pid_mount = name_to_id["Body-WingMount_n3d"]
    pid_mirror = name_to_id["Body-WingMirror_n3d"]
    pid_handle = name_to_id["Body-DoorHandle_n3d"]

    valid = part_map > 0

    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        pm = part_map[valid]
        ol = orig_lum[valid]
        c_orig = orig_hi[valid]

        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

        rng = np.random.default_rng(1515)
        flake = rng.normal(0.0, 1.1, (len(x), 1)).astype(np.float32)
        crown = np.clip(ny, -0.35, 1.0)[:, None]
        t_hi = np.clip(crown, 0.0, 1.0)
        t_lo = np.clip(-crown * 1.35, 0.0, 1.0)

        c_wh = np.broadcast_to(M4_WHITE, (len(x), 3)).copy() + flake * 0.6
        c_wh = c_wh * (1.0 - t_lo * 0.16) + M4_WHITE_SH * (t_lo * 0.16)

        c_yel = np.broadcast_to(M4_YEL, (len(x), 3)).copy() + flake
        c_yel = c_yel * (1.0 - t_hi * 0.15) + M4_YEL_HI * (t_hi * 0.15)
        c_yel = c_yel * (1.0 - t_lo * 0.22) + M4_YEL_SH * (t_lo * 0.22)

        c_teal = np.broadcast_to(M4_TEAL, (len(x), 3)).copy() + flake
        c_teal = c_teal * (1.0 - t_hi * 0.20) + M4_TEAL_HI * (t_hi * 0.20)
        c_teal = c_teal * (1.0 - t_lo * 0.28) + M4_TEAL_DK * (t_lo * 0.28)

        # Start with crisp motorsport white everywhere on painted parts
        c = c_wh.copy()

        is_body = pm == pid_body
        seite = is_body & (ax > 0.68) & (np.abs(nx) > 0.24)

        # ------------------------------------------------------------------
        # 1) COLOR BLOCKING ON BODY-BODY (exact Photos 1, 2, 3, 4!)
        # ------------------------------------------------------------------

        # A) Bright Neon-Yellow Core Diagonal Band across Doors & Upper Quarters & Hood Center:
        #    - Sweeps broadly across doors (y in [0.28, 0.85], z in [-0.72, +0.62]) with soft-edged bright yellow splash
        #    - Also covers C-pillar/roof-rail upper strip & rear trunk lid top!
        # Soft feather for authentic airbrushed neon-yellow fade onto white doors (exact Photo 3 & 4!)
        d_door_yel = np.clip((0.88 - y) / 0.12, 0.0, 1.0) * np.clip((y - 0.24) / 0.12, 0.0, 1.0)
        # Diagonal rear-edge slant (parallels the turquoise rear sash!)
        s_rear_sash = (z + 0.72) * 0.72 + (0.42 - y) * 0.82
        w_door_yel = (
            d_door_yel
            * np.clip((s_rear_sash + 0.16) / 0.18, 0.0, 1.0)
            * np.clip((0.68 - z) / 0.22, 0.0, 1.0)
        )
        m_dy = is_body & (w_door_yel > 0.01) & (ax > 0.62)
        c[m_dy] = c[m_dy] * (1.0 - w_door_yel[m_dy, None]) + c_yel[m_dy] * w_door_yel[m_dy, None]

        # Upper A-pillar & C-pillar roof-arch rail in bright neon-yellow (exact Photo 3 & 4!)
        rail_yel = is_body & (y > 0.88) & (z > -1.85) & (z < 0.78) & (ax > 0.48)
        c[rail_yel] = c_yel[rail_yel]

        # Hood center & upper cowl bright neon-yellow + twin yellow headlight eyebrows!
        hood_yel = is_body & (ny > 0.35) & (z > 0.65) & (z < 1.56) & (ax < 0.50)
        c[hood_yel] = c_yel[hood_yel]
        brow_yel = is_body & (z > 1.72) & (z < 2.38) & (ax > 0.46) & (y > 0.48) & (y < 0.76)
        c[brow_yel] = c_yel[brow_yel]

        # Rear trunk lid top deck & rear bumper corner pillars in bright neon-yellow (exact Photo 2!)
        trunk_yel = is_body & (z < -1.55) & (y > 0.82) & (y < 1.12)
        c[trunk_yel] = c_yel[trunk_yel]
        rb_side_yel = is_body & (z < -1.80) & (y > 0.14) & (y < 0.86) & (ax > 0.54)
        c[rb_side_yel] = c_yel[rb_side_yel]
        # Rear lower bumper yellow trim under rear taillights
        rb_lip_yel = is_body & (z < -2.02) & (y > 0.14) & (y < 0.24) & (ax < 0.72)
        c[rb_lip_yel] = c_yel[rb_lip_yel]
        # Keep pure crisp white rear bumper center panel (exact Photo 2!)
        rb_center_wh = is_body & (nz < -0.45) & (z < -2.12) & (y > 0.24) & (y < 0.78) & (ax < 0.54)
        c[rb_center_wh] = c_wh[rb_center_wh]

        # B) Electric Turquoise / Teal Geometric Sashes (exact Photos 1, 2, 3, 4!):
        #    1) Sweeping diagonal turquoise rear-quarter sash arching cleanly OVER the rear wheel arch (exact Photo 3 & 4!)
        #       Rear arch center is z=-1.30; sash flows from rear taillight (z=-2.05, y=0.78) cleanly up over the wheel
        #       crown (z=-1.30, y=0.84) and sweeps forward-downward into the rear door corner (z=-0.72, y=0.44)!
        y_sash_top = np.where(z < -1.35, 0.90 - (-1.35 - z) * 0.14, 0.90 - (z + 1.35) * 0.42)
        y_sash_bot = np.where(z < -1.35, 0.72 - (-1.35 - z) * 0.08, 0.72 - (z + 1.35) * 0.58)
        tq_rear_sash = (
            is_body
            & (ax > 0.62)
            & (z > -2.18)
            & (z < -0.60)
            & (y > np.maximum(0.36, y_sash_bot))
            & (y < np.minimum(0.95, y_sash_top))
        )
        c[tq_rear_sash] = c_teal[tq_rear_sash]
        tq_rear_sh = is_body & (z < -1.80) & (y > 0.78) & (y < 0.96) & (ax > 0.62)
        c[tq_rear_sh] = c_teal[tq_rear_sh]

        #    2) Front Fender Arch Turquoise Wrap (exact Photo 1, 3, 4!):
        #       Covers top of front wheel arch (z in [0.92, 2.02], ax > 0.50, y > 0.56) and sweeps behind front fender vent!
        tq_front_fend = (
            is_body
            & (z > 0.88)
            & (z < 2.08)
            & (ax > 0.48)
            & (y > 0.54)
            & (y < 0.92)
            & (~((z > 1.72) & (y < 0.72)))  # Leave bright yellow headlight eyebrows intact!
        )
        c[tq_front_fend] = c_teal[tq_front_fend]

        #    3) Upper Front-Door Turquoise Wedge right behind front fender vent (z in [0.42, 0.96], y in [0.66, 0.90])
        #       + lower turquoise slash on forward door bottom (z in [0.35, 0.82], y in [0.22, 0.36])
        tq_door_top = seite & (z > 0.34) & (z < 0.94) & (y > 0.66 + (0.64 - z) * 0.35) & (y < 0.94)
        tq_door_bot = seite & (z > 0.16) & (z < 0.82) & (y > 0.22) & (y < 0.32 + (z - 0.16) * 0.18)
        tq_front_gill = seite & (z > 0.92) & (z < 1.24) & (y > 0.24) & (y < 0.68)
        c[tq_door_top | tq_door_bot | tq_front_gill] = c_teal[tq_door_top | tq_door_bot | tq_front_gill]

        #    4) Front Nose V-Chevron Turquoise accents framing the giant black twin kidney grilles (exact Photo 1!)
        tq_nose_v = (
            is_body
            & (z > 2.10)
            & (nz > 0.25)
            & (y > 0.16)
            & (y < 0.66)
            & (np.abs(ax - (0.36 + (y - 0.20) * 0.52)) < 0.055)
        )
        c[tq_nose_v] = c_teal[tq_nose_v]

        # C) Satin Carbon-Black Lower Side Skirt / Rocker Sill (exact Photos 3 & 4!)
        rocker_blk = is_body & (ax > 0.68) & (z > -1.08) & (z < 1.28) & (y < 0.255)
        if np.any(rocker_blk):
            c[rocker_blk] = _carbon_weave(x[rocker_blk], z[rocker_blk], amp=2.2)
        # Rear lower bumper dark side aero fins (behind rear wheel, y < 0.42, z in [-2.28, -1.70], ax > 0.72)
        rear_aero_blk = is_body & (ax > 0.72) & (z > -2.28) & (z < -1.68) & (y < 0.42)
        if np.any(rear_aero_blk):
            c[rear_aero_blk] = _carbon_weave(x[rear_aero_blk], z[rear_aero_blk], amp=2.0)

        # D) Preserve authentic dark M4 kidney grilles & black carbon hood heat-extractor vents from original tx_body!
        #    Kidney grilles sit right at z > 2.30, |x| < 0.42, y < 0.64 where orig_lum < 145
        kidney_hw = is_body & (z > 2.26) & (ax < 0.44) & (y > 0.10) & (y < 0.66) & (ol < 140.0)
        c[kidney_hw] = np.clip(c_orig[kidney_hw] * 0.55, 10.0, 48.0)
        #    Hood twin dark carbon vents (z in [1.18, 1.88], |x| in [0.16, 0.58], ny > 0.25 where orig_lum < 55)
        hood_vents = is_body & (z > 1.12) & (z < 1.92) & (ax > 0.14) & (ax < 0.62) & (ol < 52.0)
        c[hood_vents] = M4_CARBON
        #    Front lower air intakes (z > 2.18, y < 0.30, ol < 65)
        front_intakes = is_body & (z > 2.14) & (y < 0.32) & (ol < 68.0)
        c[front_intakes] = M4_CARBON

        # ------------------------------------------------------------------
        # 2) DEDICATED PAINTED PARTS: ROOF, MIRRORS, HANDLES, WING, ENDPLATES
        # ------------------------------------------------------------------
        # Roof (Turquoise center + crisp white outer margin + neon-yellow edge rails, exact Photo 1 & 2!)
        m_roof = (pm == pid_roof) | (pm == pid_roof_edge)
        c[m_roof] = c_teal[m_roof]
        c[m_roof & (ax > 0.44) & (ax <= 0.50)] = c_wh[m_roof & (ax > 0.44) & (ax <= 0.50)]
        c[m_roof & (ax > 0.50)] = c_yel[m_roof & (ax > 0.50)]

        # Mirrors -> Vibrant Neon-Yellow (exact Photos 1-4!)
        m_mir = pm == pid_mirror
        c[m_mir] = c_yel[m_mir]
        c[m_mir & (y < 0.91)] = M4_CARBON

        # Door Handles -> Neon-Yellow
        m_hdl = pm == pid_handle
        c[m_hdl] = c_yel[m_hdl]

        # Rear Wing Blade & Swan-Neck Uprights -> Satin Carbon-Black
        m_wing = (pm == pid_wing) | (pm == pid_goose) | (pm == pid_mount)
        if np.any(m_wing):
            c[m_wing] = _carbon_weave(x[m_wing], z[m_wing], amp=2.6)

        # Rear Wing Endplates -> Bright Neon-Yellow with crisp charcoal border (exact Photos 2, 3, 4!)
        m_ep = pm == pid_ep
        c[m_ep] = c_yel[m_ep]
        c[m_ep & ((y < 1.155) | (y > 1.368))] = M4_CARBON

        # ------------------------------------------------------------------
        # 3) CRISP MOTORSPORT DECALS (100% TRADEMARK-FREE, EXACT PHOTO POSITIONS!)
        # ------------------------------------------------------------------

        # 3A) Door '#15' Numberplate ALWAYS FORWARD (z in [0.18, 0.72]) + 'Omega Motors O' ALWAYS REARWARD (z in [-0.74, +0.20]) on BOTH sides!
        plate15 = _build_m4_plate_15(380, 330)
        H_p15, W_p15 = plate15.shape[:2]
        door_15 = seite & (z > 0.16) & (z < 0.74) & (y > 0.28) & (y < 0.68)
        _blend_plate(
            c, door_15, plate15,
            lambda: np.where(x[door_15] > 0.0, 0.45 - z[door_15], z[door_15] - 0.45) * (W_p15 / 0.46) + W_p15 * 0.5,
            lambda: (0.48 - y[door_15]) * (H_p15 / 0.36) + H_p15 * 0.5,
        )

        door_om = _build_m4_door_omega(780, 310)
        H_do, W_do = door_om.shape[:2]
        door_sp = seite & (z > -0.72) & (z < 0.18) & (y > 0.28) & (y < 0.68)
        _blend_plate(
            c, door_sp, door_om,
            lambda: np.where(x[door_sp] > 0.0, -0.25 - z[door_sp], z[door_sp] + 0.25) * (W_do / 0.80) + W_do * 0.5,
            lambda: (0.48 - y[door_sp]) * (H_do / 0.32) + H_do * 0.5,
        )

        # 3B) 'OMG Aerospace' cleanly centered along the sweeping turquoise rear-quarter sash (follows curved fender ridge without |nx| clip!)
        aero_sash = _build_m4_aero_sash(720, 140)
        H_as, W_as = aero_sash.shape[:2]
        rq_m = is_body & (ax > 0.66) & (np.abs(nx) > 0.08) & (z > -1.78) & (z < -0.78) & (y > 0.64) & (y < 0.96)
        if np.any(rq_m):
            xm, ym, zm = x[rq_m], y[rq_m], z[rq_m]
            lr = np.where(xm > 0.0, -1.28 - zm, zm + 1.28)
            up = ym - 0.805
            # Positive tilt on right (-X, nose right -> sash rises left) and negative on left (+X, nose left -> sash rises right)
            ang = np.where(xm > 0.0, math.radians(-14.0), math.radians(+14.0))
            ca, sa = np.cos(ang), np.sin(ang)
            u_as = (lr * ca - up * sa) * (W_as / 0.72) + W_as * 0.5
            v_as = -(lr * sa + up * ca) * (H_as / 0.135) + H_as * 0.5
            rgb_a, alp_a = _sample_rgba(aero_sash, u_as, v_as)
            nz_a = alp_a > 1e-4
            if np.any(nz_a):
                idx_a = np.flatnonzero(rq_m)[nz_a]
                c[idx_a] = c[idx_a] * (1.0 - alp_a[nz_a, None]) + rgb_a[nz_a] * alp_a[nz_a, None]

        # 3C) Crisp white 'OMEGA LOGISTICS' cleanly centered on the flat black carbon rocker sill (zero edge clip!)
        rocker_lbl = _build_m4_rocker_text(760, 100)
        H_rk, W_rk = rocker_lbl.shape[:2]
        rk_m = seite & (z > -0.60) & (z < 0.56) & (y > 0.12) & (y < 0.24)
        _blend_plate(
            c, rk_m, rocker_lbl,
            lambda: np.where(x[rk_m] > 0.0, -0.02 - z[rk_m], z[rk_m] + 0.02) * (W_rk / 0.82) + W_rk * 0.5,
            lambda: (0.178 - y[rk_m]) * (H_rk / 0.095) + H_rk * 0.5,
        )

        # 3D) FRANELLI yellow/red tyre tabs on lower rear corner & lower front bumper (exact Photos 3 & 4!)
        franelli = _build_franelli_tab(220, 72)
        H_fr, W_fr = franelli.shape[:2]
        fr_rear = seite & (z > -2.22) & (z < -1.78) & (y > 0.24) & (y < 0.42)
        _blend_plate(c, fr_rear, franelli, lambda: np.where(x[fr_rear] > 0.0, -2.00 - z[fr_rear], z[fr_rear] + 2.00) * (W_fr / 0.32) + W_fr * 0.5, lambda: (0.33 - y[fr_rear]) * (H_fr / 0.105) + H_fr * 0.5)

        fr_front = seite & (z > 2.04) & (z < 2.34) & (y > 0.16) & (y < 0.32)
        _blend_plate(c, fr_front, franelli, lambda: np.where(x[fr_front] > 0.0, 2.19 - z[fr_front], z[fr_front] - 2.19) * (W_fr / 0.24) + W_fr * 0.5, lambda: (0.24 - y[fr_front]) * (H_fr / 0.085) + H_fr * 0.5)

        # Small 'APEX' label above rear FRANELLI on yellow quarter (replaces CHEMO!)
        apex_sm = _build_small_label("APEX", 220, 72, col=(20, 24, 34, 255))
        H_as2, W_as2 = apex_sm.shape[:2]
        ap_rq = seite & (z > -2.14) & (z < -1.74) & (y > 0.46) & (y < 0.62)
        _blend_plate(c, ap_rq, apex_sm, lambda: np.where(x[ap_rq] > 0.0, -1.94 - z[ap_rq], z[ap_rq] + 1.94) * (W_as2 / 0.28) + W_as2 * 0.5, lambda: (0.54 - y[ap_rq]) * (H_as2 / 0.09) + H_as2 * 0.5)

        # 3E) Front White Nose 'OMEGA / RACE TOGETHER / APEX GT' + Hood '#15' Plate (readable upright from FRONT: u = +x, v = z - z_c!)
        nose_lbl = _build_m4_hood_nose(720, 220)
        H_nl, W_nl = nose_lbl.shape[:2]
        nose_m = is_body & (ny > 0.32) & (z > 1.72) & (z < 2.26) & (ax < 0.52)
        _blend_plate(c, nose_m, nose_lbl, lambda: x[nose_m] * (W_nl / 0.90) + W_nl * 0.5, lambda: (z[nose_m] - 1.98) * (H_nl / 0.34) + H_nl * 0.5)

        # Hood #15 white plate on passenger-side upper hood (exact Photo 1!)
        hood_15_m = is_body & (ny > 0.42) & (z > 1.02) & (z < 1.48) & (x > -0.68) & (x < -0.18)
        _blend_plate(c, hood_15_m, plate15, lambda: (x[hood_15_m] + 0.43) * (W_p15 / 0.42) + W_p15 * 0.5, lambda: (z[hood_15_m] - 1.25) * (H_p15 / 0.36) + H_p15 * 0.5)

        # 3F) Turquoise Roof Bold White-Outlined 'OMG RACING' (readable upright from FRONT: u = +x, v = z - z_c!)
        roof_omg = _build_m4_roof_omg(640, 260)
        H_ro, W_ro = roof_omg.shape[:2]
        roof_m = (pm == pid_roof) & (ny > 0.50) & (z > -0.78) & (z < 0.08) & (ax < 0.44)
        _blend_plate(c, roof_m, roof_omg, lambda: x[roof_m] * (W_ro / 0.78) + W_ro * 0.5, lambda: (z[roof_m] + 0.35) * (H_ro / 0.34) + H_ro * 0.5)

        # 3G) Rear White Bumper 'omega / motorsport systems ltd / GT3 / APEX Group' (cleanly above black diffuser!)
        rear_des = _build_m4_rear_design(760, 290)
        H_rd, W_rd = rear_des.shape[:2]
        rb_des_m = is_body & (nz < -0.45) & (z < -2.14) & (y > 0.30) & (y < 0.74) & (ax < 0.52)
        _blend_plate(c, rb_des_m, rear_des, lambda: (-x[rb_des_m]) * (W_rd / 0.88) + W_rd * 0.5, lambda: (0.535 - y[rb_des_m]) * (H_rd / 0.33) + H_rd * 0.5)

        # 3H) Rear Wing Top Blade '// OMEGA SIM //' (upright from FRONT) & Yellow Wing Endplates 'OMG RACING'!
        wing_top_lbl = _build_m4_wing_top(1024, 200)
        H_wt, W_wt = wing_top_lbl.shape[:2]
        wt_m = (pm == pid_wing) & (ny > 0.35) & (ax < 0.92) & (z > -2.48) & (z < -2.12)
        _blend_plate(c, wt_m, wing_top_lbl, lambda: x[wt_m] * (W_wt / 1.66) + W_wt * 0.5, lambda: (z[wt_m] + 2.30) * (H_wt / 0.30) + H_wt * 0.5)

        ep_lbl = _build_m4_endplate_omg(360, 220)
        H_ep, W_ep = ep_lbl.shape[:2]
        ep_out_m = (pm == pid_ep) & (np.abs(nx) > 0.35) & (y > 1.15) & (y < 1.37) & (z > -2.50) & (z < -2.10)
        _blend_plate(
            c, ep_out_m, ep_lbl,
            lambda: np.where(x[ep_out_m] > 0.0, -2.30 - z[ep_out_m], z[ep_out_m] + 2.30) * (W_ep / 0.36) + W_ep * 0.5,
            lambda: (1.26 - y[ep_out_m]) * (H_ep / 0.21) + H_ep * 0.5,
        )

        canvas[valid] = c

    # Dilate painted UV islands slightly into gutters without touching hardware UV zones
    # Identify hardware islands conservatively (non-painted pixels with distinct dark/metallic/red patterns)
    keep_hw = (~valid) & (orig_lum < 175.0)
    canvas = _dilate_painted_edges(canvas, valid, keep_hw, iters=6)

    out_path = os.path.join(M4_DIR, "bmwm4gt3_livree_omega15.webp")
    Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB").save(out_path, "WEBP", quality=90, method=6)
    print(f"[bmwm4gt3] omega15 -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")


# ---------------------------------------------------------------------------
# BUILD BMW M4 GT3 #99 'OMEGA #99 (GELB / SILBER)' (exact ROWE #99 photos!)
# ---------------------------------------------------------------------------

def build_bmwm4gt3_rowe99(orig_hi, orig_lum, pos_map, nrm_map, part_map, name_to_id):
    canvas = orig_hi.copy()

    pid_body = name_to_id["Body-Body_n3d"]
    pid_roof = name_to_id["Body-Roof_n3d"]
    pid_roof_edge = name_to_id["Body-RoofEdge_n3d"]
    pid_wing = name_to_id["Body-Wing_n3d"]
    pid_ep = name_to_id["Body-Endplate_n3d"]
    pid_goose = name_to_id["Body-WingGooseNeck_n3d"]
    pid_mount = name_to_id["Body-WingMount_n3d"]
    pid_mirror = name_to_id["Body-WingMirror_n3d"]
    pid_handle = name_to_id["Body-DoorHandle_n3d"]

    valid = part_map > 0
    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        pm = part_map[valid]
        ol = orig_lum[valid]
        c_orig = orig_hi[valid]

        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

        rng = np.random.default_rng(9999)
        flake = rng.normal(0.0, 1.8, (len(x), 1)).astype(np.float32)  # Rich metallic silver flake!
        crown = np.clip(ny, -0.35, 1.0)[:, None]
        t_hi = np.clip(crown, 0.0, 1.0)
        t_lo = np.clip(-crown * 1.35, 0.0, 1.0)

        c_wh = np.broadcast_to(M4_WHITE, (len(x), 3)).copy() + flake * 0.4
        c_wh = c_wh * (1.0 - t_lo * 0.16) + M4_WHITE_SH * (t_lo * 0.16)

        c_yel = np.broadcast_to(R99_YEL, (len(x), 3)).copy() + flake * 0.7
        c_yel = c_yel * (1.0 - t_hi * 0.18) + R99_YEL_HI * (t_hi * 0.18)
        c_yel = c_yel * (1.0 - t_lo * 0.24) + R99_YEL_SH * (t_lo * 0.24)

        c_gun = np.broadcast_to(R99_GUN, (len(x), 3)).copy() + flake * 1.4
        c_gun = c_gun * (1.0 - t_hi * 0.30) + R99_GUN_HI * (t_hi * 0.30)
        c_gun = c_gun * (1.0 - t_lo * 0.34) + R99_GUN_DK * (t_lo * 0.34)

        # Start with crisp pure white everywhere
        c = c_wh.copy()
        is_body = pm == pid_body
        seite = is_body & (ax > 0.68) & (np.abs(nx) > 0.24)

        # ------------------------------------------------------------------
        # 1) EXACT #99 COLOR ARCHITECTURE (Photos 33955, 33956, 33957, 33959, 33960-62!)
        # ------------------------------------------------------------------

        # A) Metallic Gunmetal-Silver Lower Flanks, Doors, Rear Wheel Arch & Rear Trunk Band!
        #    Sharp angular rising line from front-fender gill (z=+0.96, y=0.56) cleanly back across door (y=0.68 @ z=-0.35)
        #    jogging up cleanly along rear quarter shoulder (y=0.76 @ z=-1.35) to taillights (y=0.72 @ z=-2.05)!
        y_gun_line = np.where(
            z > -0.25,
            0.66 - (z + 0.25) * 0.11,
            np.where(z > -1.05, 0.71 + (-0.25 - z) * 0.06, 0.75 - (-1.05 - z) * 0.03),
        )
        gun_flank = is_body & (ax > 0.62) & (z > -2.18) & (z < 1.02) & (y < y_gun_line)
        #    Center metallic gunmetal-silver diamond spear on hood between the twin black vents (exact Photo 33959!)
        hood_gun_spear = is_body & (ny > 0.35) & (z > 1.24) & (z < 1.92) & (ax < np.clip(0.24 - np.maximum(0.0, z - 1.62) * 0.78, 0.0, 0.24))
        #    Rear metallic gunmetal-silver trunk bridge between taillights + center recess for APEX/// (exact Photo 33960!)
        rear_gun_band = is_body & (nz < -0.40) & (z < -2.12) & (((y > 0.60) & (y < 0.86)) | ((y > 0.50) & (y <= 0.62) & (ax < 0.32)))
        c[gun_flank | hood_gun_spear | rear_gun_band] = c_gun[gun_flank | hood_gun_spear | rear_gun_band]

        # B) Vibrant Racing Yellow Upper Door Shoulder, A/C-Pillars, Rear Upper Wedge, Front Fender Brow & Lower Rear Band!
        y_yel_bot = y_gun_line + 0.065  # Leaves a razor-sharp 65 mm PURE WHITE angular lightning ribbon right between Yellow & Gunmetal!
        yel_upper = is_body & (ax > 0.54) & (z > -2.18) & (z < 1.04) & (y >= y_yel_bot) & (y < 1.28)
        #    Front yellow arch strip curving over the black front fender louver vent (exact Photo 33956 & 33957!)
        yel_fend_arch = is_body & (z > 0.92) & (z < 2.02) & (ax > 0.60) & (y > 0.62) & (y < 0.82)
        #    Rear trunk top lip + rear lower bumper yellow racing stripe cleanly ABOVE black diffuser (exact Photo 33960!)
        yel_trunk_top = is_body & (z < -1.48) & (y > 0.84) & (y < 1.12)
        yel_rear_low = is_body & (nz < -0.40) & (z < -2.12) & (y > 0.34) & (y < 0.46) & (ax > 0.30)
        c[yel_upper | yel_fend_arch | yel_trunk_top | yel_rear_low] = c_yel[yel_upper | yel_fend_arch | yel_trunk_top | yel_rear_low]

        # C) Razor-Sharp Pure White Angular Lightning Stripe separating Yellow Shoulder from Gunmetal Flank!
        wh_ribbon = is_body & (ax > 0.60) & (z > -2.18) & (z < 1.04) & (y >= y_gun_line) & (y < y_yel_bot)
        #    Crisp diagonal white slash cutting up ahead of rear wheel into yellow C-pillar wedge (exact Photo 33956!)
        wh_c_slash = is_body & (ax > 0.62) & (z > -1.32) & (z < -0.90) & (y > 0.68) & (y < 0.98) & (np.abs((z + 1.12) * 0.72 + (y - 0.82) * 0.68) < 0.042)
        #    Keep pure white front bumper & front nose + pure white center rear bumper bay for crimson-red OMEGA!
        wh_rear_mid = is_body & (nz < -0.40) & (z < -2.12) & (y > 0.46) & (y < 0.62) & (ax < 0.76) & (~((y > 0.50) & (ax < 0.32)))
        wh_rear_low_ctr = is_body & (nz < -0.40) & (z < -2.12) & (y > 0.34) & (y < 0.48) & (ax <= 0.32)
        c[wh_ribbon | wh_c_slash | wh_rear_mid | wh_rear_low_ctr] = c_wh[wh_ribbon | wh_c_slash | wh_rear_mid | wh_rear_low_ctr]

        # D) Satin Carbon-Black Accents: Front Fender Top Vent Louvers, Lower Side Skirt, Rear Corner Aero Fins, Kidney Grilles & Hood Vents!
        fend_top_blk = is_body & (ny > 0.32) & (z > 1.08) & (z < 1.92) & (ax > 0.58) & (ax < 0.92) & (y > 0.72)
        rocker_blk = is_body & (ax > 0.68) & (z > -1.08) & (z < 1.28) & (y < 0.245)
        rear_aero_blk = is_body & (ax > 0.72) & (z > -2.28) & (z < -1.68) & (y < 0.44)
        m_blk = fend_top_blk | rocker_blk | rear_aero_blk
        if np.any(m_blk):
            c[m_blk] = _carbon_weave(x[m_blk], z[m_blk], amp=2.2)

        # Preserve authentic dark M4 kidney grilles, black hood heat vents & front lower intakes from original tx_body!
        kidney_hw = is_body & (z > 2.26) & (ax < 0.44) & (y > 0.10) & (y < 0.66) & (ol < 140.0)
        c[kidney_hw] = np.clip(c_orig[kidney_hw] * 0.55, 10.0, 48.0)
        hood_vents = is_body & (z > 1.12) & (z < 1.92) & (ax > 0.14) & (ax < 0.62) & (ol < 52.0)
        c[hood_vents] = M4_CARBON
        front_intakes = is_body & (z > 2.14) & (y < 0.32) & (ol < 68.0)
        c[front_intakes] = M4_CARBON

        # ------------------------------------------------------------------
        # 2) DEDICATED PAINTED PARTS: ROOF, MIRRORS, HANDLES, WING, ENDPLATES
        # ------------------------------------------------------------------
        # Roof: Dark charcoal center with pure white border & vibrant yellow outer roof rails (exact Photos 33957 & 33959!)
        m_roof = (pm == pid_roof) | (pm == pid_roof_edge)
        c[m_roof] = _carbon_weave(x[m_roof], z[m_roof], amp=2.4)
        c[m_roof & (ax > 0.38) & (ax <= 0.46)] = c_wh[m_roof & (ax > 0.38) & (ax <= 0.46)]
        c[m_roof & (ax > 0.46)] = c_yel[m_roof & (ax > 0.46)]

        # Mirrors -> Vibrant Racing Yellow (exact Photos 33956, 33957, 33961!)
        m_mir = pm == pid_mirror
        c[m_mir] = c_yel[m_mir]
        c[m_mir & (y < 0.91)] = M4_CARBON

        # Door Handles -> Pure White (exact Photo 33956!)
        c[pm == pid_handle] = c_wh[pm == pid_handle]

        # Rear Wing Blade & Swan-Neck Uprights -> Satin Carbon-Black
        m_wing = (pm == pid_wing) | (pm == pid_goose) | (pm == pid_mount)
        if np.any(m_wing):
            c[m_wing] = _carbon_weave(x[m_wing], z[m_wing], amp=2.6)

        # Rear Wing Endplates -> Pure Crisp White with thin black outer frame (exact Photos 33955, 33956, 33957, 33962!)
        m_ep = pm == pid_ep
        c[m_ep] = c_wh[m_ep]
        c[m_ep & ((y < 1.155) | (y > 1.368))] = M4_CARBON

        # ------------------------------------------------------------------
        # 3) CRISP MOTORSPORT DECALS (100% TRADEMARK-FREE, EXACT #99 LAYOUT!)
        # ------------------------------------------------------------------

        # 3A) Door Block: Slanted Crimson-Framed '#99' Plate ALWAYS FORWARD (z=+0.37) + Giant Bold White Italic 'OMEGA' ALWAYS REARWARD (z=-0.37, 100% clear of rear duct!)
        plate99 = _build_r99_plate_99(470, 310)
        H_p99, W_p99 = plate99.shape[:2]
        door_99 = seite & (z > 0.06) & (z < 0.68) & (y > 0.28) & (y < 0.64)
        _blend_plate(
            c, door_99, plate99,
            lambda: np.where(x[door_99] > 0.0, 0.37 - z[door_99], z[door_99] - 0.37) * (W_p99 / 0.54) + W_p99 * 0.5,
            lambda: (0.46 - y[door_99]) * (H_p99 / 0.32) + H_p99 * 0.5,
        )

        omega_wh = _build_r99_wordmark("KRONOS", 820, 210, fill=(248, 250, 252, 255), italic=True, font_size=142)
        H_ow, W_ow = omega_wh.shape[:2]
        door_om = seite & (z > -0.76) & (z < 0.02) & (y > 0.32) & (y < 0.64)
        _blend_plate(
            c, door_om, omega_wh,
            lambda: np.where(x[door_om] > 0.0, -0.37 - z[door_om], z[door_om] + 0.37) * (W_ow / 0.72) + W_ow * 0.5,
            lambda: (0.48 - y[door_om]) * (H_ow / 0.23) + H_ow * 0.5,
        )

        # 3B) Giant Bold Crimson-Red 'KRONOS' on Pure White Front Nose & Lower Rear Bumper (exact Photos 33959, 33960, 33961!)
        omega_red = _build_r99_wordmark("KRONOS", 820, 210, fill=(224, 30, 36, 255), italic=True, font_size=146)
        H_or, W_or = omega_red.shape[:2]
        nose_red_m = is_body & (ny > 0.28) & (z > 1.80) & (z < 2.30) & (ax < 0.56)
        _blend_plate(c, nose_red_m, omega_red, lambda: x[nose_red_m] * (W_or / 0.96) + W_or * 0.5, lambda: (z[nose_red_m] - 2.06) * (H_or / 0.28) + H_or * 0.5)

        rb_red_m = is_body & (nz < -0.45) & (z < -2.14) & (y > 0.34) & (y < 0.47) & (ax < 0.32)
        _blend_plate(c, rb_red_m, omega_red, lambda: (-x[rb_red_m]) * (W_or / 0.54) + W_or * 0.5, lambda: (0.405 - y[rb_red_m]) * (H_or / 0.12) + H_or * 0.5)

        # 3C) Hood '#99' Plate on passenger-side upper hood (upright from FRONT: u=+x, v=z-z_c, exact Photo 33957 & 33959!)
        hood_99 = is_body & (ny > 0.42) & (z > 0.96) & (z < 1.44) & (x > -0.68) & (x < -0.14)
        _blend_plate(c, hood_99, plate99, lambda: (x[hood_99] + 0.41) * (W_p99 / 0.46) + W_p99 * 0.5, lambda: (z[hood_99] - 1.20) * (H_p99 / 0.34) + H_p99 * 0.5)

        # 3D) MASSIVE Bold White '99' across Roof Center (upright from FRONT: u=+x, v=z-z_c, exact Photos 33957 & 33959!)
        roof_99 = _build_r99_roof_99(560, 560)
        H_r99, W_r99 = roof_99.shape[:2]
        roof_m = (pm == pid_roof) & (ny > 0.50) & (z > -0.82) & (z < 0.16) & (ax < 0.40)
        _blend_plate(c, roof_m, roof_99, lambda: x[roof_m] * (W_r99 / 0.72) + W_r99 * 0.5, lambda: (z[roof_m] + 0.33) * (H_r99 / 0.76) + H_r99 * 0.5)

        # 3E) Black Lower Side Rocker Bar: 'APEX GT  /// 50  OMEGA SPORT' (exact Photo 33956!)
        rk99 = _build_r99_rocker_bar(840, 100)
        H_rk, W_rk = rk99.shape[:2]
        rk_m = seite & (z > -0.66) & (z < 0.62) & (y > 0.12) & (y < 0.24)
        _blend_plate(
            c, rk_m, rk99,
            lambda: np.where(x[rk_m] > 0.0, -0.02 - z[rk_m], z[rk_m] + 0.02) * (W_rk / 0.96) + W_rk * 0.5,
            lambda: (0.178 - y[rk_m]) * (H_rk / 0.092) + H_rk * 0.5,
        )

        # 3F) Crisp White/Black 'APEX///' Boxes on Rear Bumper Center (replaces H&R!) & Blue/Yellow FRANELLI Tabs on Corners!
        apex_box = _build_r99_apex_box(280, 100)
        H_ab, W_ab = apex_box.shape[:2]
        rb_ab = is_body & (nz < -0.45) & (z < -2.14) & (y > 0.48) & (y < 0.64) & (ax < 0.26)
        _blend_plate(c, rb_ab, apex_box, lambda: (-x[rb_ab]) * (W_ab / 0.44) + W_ab * 0.5, lambda: (0.56 - y[rb_ab]) * (H_ab / 0.13) + H_ab * 0.5)

        fr_blu = _build_franelli_blue_tab(220, 72)
        H_fb, W_fb = fr_blu.shape[:2]
        fr_rear = seite & (z > -2.22) & (z < -1.78) & (y > 0.24) & (y < 0.40)
        _blend_plate(c, fr_rear, fr_blu, lambda: np.where(x[fr_rear] > 0.0, -2.00 - z[fr_rear], z[fr_rear] + 2.00) * (W_fb / 0.30) + W_fb * 0.5, lambda: (0.32 - y[fr_rear]) * (H_fb / 0.095) + H_fb * 0.5)
        fr_front = seite & (z > 2.04) & (z < 2.34) & (y > 0.16) & (y < 0.32)
        _blend_plate(c, fr_front, fr_blu, lambda: np.where(x[fr_front] > 0.0, 2.19 - z[fr_front], z[fr_front] - 2.19) * (W_fb / 0.24) + W_fb * 0.5, lambda: (0.24 - y[fr_front]) * (H_fb / 0.085) + H_fb * 0.5)

        # 3G) Carbon Rear Wing Top Blade: '/// 50  OMEGA' (exact Photo 33957!)
        wt99 = _build_r99_wing_top(1024, 200)
        H_wt, W_wt = wt99.shape[:2]
        wt_m = (pm == pid_wing) & (ny > 0.35) & (ax < 0.92) & (z > -2.48) & (z < -2.12)
        _blend_plate(c, wt_m, wt99, lambda: x[wt_m] * (W_wt / 1.66) + W_wt * 0.5, lambda: (z[wt_m] + 2.30) * (H_wt / 0.30) + H_wt * 0.5)

        canvas[valid] = c

    keep_hw = (~valid) & (orig_lum < 175.0)
    canvas = _dilate_painted_edges(canvas, valid, keep_hw, iters=6)

    out_path = os.path.join(M4_DIR, "bmwm4gt3_livree_rowe99.webp")
    Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB").save(out_path, "WEBP", quality=90, method=6)
    print(f"[bmwm4gt3] rowe99 -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")


def build_bmwm4gt3_all():
    size = 2048
    orig_im = Image.open(os.path.join(M4_DIR, "tx_body.webp")).convert("RGB")
    orig_hi = np.asarray(orig_im.resize((size, size), Image.LANCZOS), dtype=np.float32)
    orig_lum = 0.299 * orig_hi[:, :, 0] + 0.587 * orig_hi[:, :, 1] + 0.114 * orig_hi[:, :, 2]
    pos_map, nrm_map, part_map, name_to_id = _raster_bake_m4(size=size)

    build_bmwm4gt3_omega15(orig_hi, orig_lum, pos_map, nrm_map, part_map, name_to_id)
    build_bmwm4gt3_rowe99(orig_hi, orig_lum, pos_map, nrm_map, part_map, name_to_id)

    livree_m4 = {
        "paint": "tx_body.webp",
        "list": [
            {
                "id": "omega15",
                "name": "Omega #15 (Türkis / Gelb)",
                "tex": "bmwm4gt3_livree_omega15.webp",
                "vorschau": "vorschau.webp",
            },
            {
                "id": "rowe99",
                "name": "Kronos #99 (Gelb / Silber)",
                "tex": "bmwm4gt3_livree_rowe99.webp",
                "vorschau": "vorschau_rowe99.webp",
            },
        ],
    }
    if "--no-json" in sys.argv:
        return
    for jname in ("auto.json", "auto_perf.json"):
        jp = os.path.join(M4_DIR, jname)
        if not os.path.isfile(jp):
            continue
        meta = json.load(open(jp, encoding="utf-8"))
        meta["livree"] = livree_m4
        with open(jp, "w", encoding="utf-8", newline="\n") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        print(f"  updated {os.path.relpath(jp, REPO)}")


def main():
    build_bmwm4gt3_all()


if __name__ == "__main__":
    main()
