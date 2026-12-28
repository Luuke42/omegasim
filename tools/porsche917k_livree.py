#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Porsche 917K (porsche917k) — 'Fuji #05 (Gruen / Silber)' AAA 2048x2048 Livery Generator
Faithful to the iconic 1971 Fuji Masters 250km #05 Emerald Racing Green / Silver reference photos
(100% trademark-free, naturally featuring OMEGA / OMG / APEX OIL / FUJI 71).

Generates:
1) img/autos/porsche917k/porsche917k_livree_fuji05.webp (2048x2048)
2) img/autos/porsche917k/porsche917k_felge_gold.webp (Vintage 1971 Magnesium-Gold 5-spoke rims via radTex)
3) Syncs livree block into BOTH img/autos/porsche917k/auto.json and auto_perf.json.

Usage:
    python tools/porsche917k_livree.py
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

P917_DIR = os.path.join(REPO, "img", "autos", "porsche917k")

# Authentic 1971 Fuji Masters #05 Emerald Racing Green + Metallic Silver palette
FUJI_GRN = np.array([14.0, 114.0, 54.0], dtype=np.float32)       # Rich luminous 1971 Japanese emerald green
FUJI_GRN_HI = np.array([34.0, 152.0, 78.0], dtype=np.float32)    # Sunlit emerald crown sheen
FUJI_GRN_DK = np.array([8.0, 66.0, 32.0], dtype=np.float32)      # Deep sculpted contour shadow
FUJI_SILV = np.array([216.0, 222.0, 228.0], dtype=np.float32)    # Crisp metallic silver trim
FUJI_SILV_HI = np.array([242.0, 246.0, 250.0], dtype=np.float32)
FUJI_SILV_DK = np.array([162.0, 170.0, 178.0], dtype=np.float32)
FUJI_WHT = np.array([246.0, 248.0, 250.0], dtype=np.float32)
FUJI_BLU = np.array([42.0, 146.0, 214.0], dtype=np.float32)
FUJI_YEL = np.array([248.0, 212.0, 42.0], dtype=np.float32)
FUJI_DARK = np.array([14.0, 16.0, 18.0], dtype=np.float32)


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


def _font_serif(size):
    for p in (
        "C:/Windows/Fonts/georgiab.ttf",
        "C:/Windows/Fonts/timesbd.ttf",
        "C:/Windows/Fonts/ariblk.ttf",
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


def _raster_bake_917k(size=2048):
    """
    Raster-bake 3D positions & normals of all tx_body.webp parts on porsche917k.
    CRITICAL: porsche917k UVs use negative v in [-0.85, -0.01]; WebGL GL_REPEAT and Blender
    both wrap modulo 1.0 (u % 1.0, v % 1.0)!
    """
    meta, verts, idx_all = bin_kompakt.lesen(
        os.path.join(P917_DIR, "auto.json"), os.path.join(P917_DIR, "auto.bin")
    )
    tris_list = []
    for t in meta["teile"]:
        if t.get("tex") != "tx_body.webp":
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

    # Wrap UV modulo 1.0 cleanly per-triangle (all 917K body parts lie inside a single tile u in [0,1], v in [-1,0])
    uv = D[:, :, 6:8].copy()
    u_w = np.mod(uv[:, :, 0], 1.0)
    v_w = np.mod(uv[:, :, 1], 1.0)
    # Guard against triangles crossing u=1 or v=0 boundary: keep consistent shift per triangle
    px_all = u_w * (size - 1)
    py_all = v_w * (size - 1)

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
        if x1 < x0 or y1 < y0 or (x1 - x0) > size // 2 or (y1 - y0) > size // 2:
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


def _dilate_uv_gutters(canvas, valid, iters=12):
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
# VINTAGE 1971 FUJI MASTERS #05 DECAL PLATES (2x SS, 100% trademark-free!)
# ---------------------------------------------------------------------------

def _build_num_05(w_mm=560, h_mm=340):
    """Authentic 1971 chamfered octagonal bold white racing numeral '05' (exact Photos 1-4!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    P = lambda pts: [(int(x * SS), int(y * SS)) for x, y in pts]

    # Hand-crafted chamfered 1970s Japanese Grand Prix octagonal '0' and '5'
    # '0' outer octagon minus inner hole (x in [24..252], y in [22..318])
    ch = 34
    t = 54
    x0, x1, y0, y1 = 28, 250, 22, 318
    outer0 = [(x0 + ch, y0), (x1 - ch, y0), (x1, y0 + ch), (x1, y1 - ch), (x1 - ch, y1), (x0 + ch, y1), (x0, y1 - ch), (x0, y0 + ch)]
    inner0 = [(x0 + t + 12, y0 + t), (x1 - t - 12, y0 + t), (x1 - t, y0 + t + 12), (x1 - t, y1 - t - 12), (x1 - t - 12, y1 - t), (x0 + t + 12, y1 - t), (x0 + t, y1 - t - 12), (x0 + t, y0 + t + 12)]
    d.polygon(P(outer0), fill=(246, 248, 250, 255))
    d.polygon(P(inner0), fill=(0, 0, 0, 0))

    # '5' bold chamfered blocky racing numeral (x in [300..526], y in [22..318])
    sx0, sx1 = 304, 526
    ym = 152
    # Top bar + left stem + middle bar + right lower stem + bottom bar with chamfered outer corners
    poly5 = [
        (sx0, y0), (sx1, y0), (sx1, y0 + t), (sx0 + t, y0 + t),
        (sx0 + t, ym - 18), (sx1 - ch, ym - 18), (sx1, ym + ch - 18),
        (sx1, y1 - ch), (sx1 - ch, y1), (sx0 + ch, y1), (sx0, y1 - ch),
        (sx0, y1 - 84), (sx0 + t, y1 - 84), (sx0 + t, y1 - t),
        (sx1 - t - 10, y1 - t), (sx1 - t, y1 - t - 10), (sx1 - t, ym + 34),
        (sx1 - t - 10, ym + 26), (sx0, ym + 26),
    ]
    d.polygon(P(poly5), fill=(246, 248, 250, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_omega_blue_box(w_mm=580, h_mm=175):
    """Iconic 1971 sky-blue rectangle with crisp white border & classic bold serif 'OMEGA' (replaces SEIKO!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)], fill=(246, 248, 252, 255))
    d.rectangle([int(16 * SS), int(16 * SS), W - int(16 * SS), H - int(16 * SS)], fill=(38, 146, 212, 255))
    f = _font_serif(int(108 * SS))
    bb = f.getbbox("OMEGA")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1] - int(4 * SS)), "OMEGA", font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _draw_tri_diamond(d, cx, cy, r, col):
    """Crisp red 3-petal racing diamond emblem (1971 Japanese motorsport parody of tri-diamond oil mark)."""
    for ang_deg in (-90, 30, 150):
        a = math.radians(ang_deg)
        ca, sa = math.cos(a), math.sin(a)
        px, py = -sa, ca
        pts = [
            (cx, cy),
            (cx + ca * r * 0.52 + px * r * 0.28, cy + sa * r * 0.52 + py * r * 0.28),
            (cx + ca * r, cy + sa * r),
            (cx + ca * r * 0.52 - px * r * 0.28, cy + sa * r * 0.52 - py * r * 0.28),
        ]
        d.polygon(pts, fill=col)


def _build_apex_oil_square(w_mm=290, h_mm=290):
    """Crisp white door square with 3 crimson racing diamonds & blue footer 'APEX OIL' (replaces Mitsubishi square!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)], fill=(248, 250, 252, 255), outline=(22, 30, 42, 255), width=int(4 * SS))
    _draw_tri_diamond(d, W * 0.5, H * 0.44, 88 * SS, (218, 28, 34, 255))
    # Deep racing-blue bottom banner
    d.rectangle([int(10 * SS), H - int(68 * SS), W - int(10 * SS), H - int(10 * SS)], fill=(22, 74, 158, 255))
    f = _font(int(42 * SS))
    bb = f.getbbox("APEX OIL")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], H - int(68 * SS) + (int(58 * SS) - (bb[3] - bb[1])) // 2 - bb[1]), "APEX OIL", font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_apex_oil_strip(w_mm=680, h_mm=125, dark_bg=False):
    """Horizontal racing strip '[red emblem] APEX OIL' for lower silver sill & front nose lip."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Red square emblem box on left + dark/navy text bar on right
    box_w = int(112 * SS)
    d.rectangle([int(6 * SS), int(10 * SS), box_w, H - int(10 * SS)], fill=(218, 26, 32, 255))
    _draw_tri_diamond(d, (6 + 56) * SS, H * 0.56, 42 * SS, (248, 250, 252, 255))
    bg_col = (18, 22, 30, 255) if dark_bg else (22, 28, 42, 255)
    d.rectangle([box_w + int(6 * SS), int(10 * SS), W - int(6 * SS), H - int(10 * SS)], fill=bg_col)
    f = _font_narrow(int(84 * SS))
    bb = f.getbbox("APEX OIL")
    tx = box_w + int(18 * SS) + ((W - box_w - int(24 * SS)) - (bb[2] - bb[0])) // 2 - bb[0]
    ty = (H - (bb[3] - bb[1])) // 2 - bb[1]
    d.text((tx, ty), "APEX OIL", font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_otr_oval(w_mm=280, h_mm=140):
    """Classic 1971 crimson oval with white border & italic bold 'OTR' (replaces STP!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)], fill=(248, 250, 252, 255), outline=(22, 28, 44, 255), width=int(5 * SS))
    d.ellipse([int(18 * SS), int(18 * SS), W - int(18 * SS), H - int(18 * SS)], fill=(214, 24, 32, 255))
    f = _font(int(76 * SS))
    bb = f.getbbox("OTR")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], (H - (bb[3] - bb[1])) // 2 - bb[1] - int(3 * SS)), "OTR", font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_omg_spark_sunburst(w_mm=230, h_mm=230):
    """Classic 1971 crimson/white sunburst roundel 'OMG / SPARK' for front fender nose corners (replaces NGK!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = W * 0.5, H * 0.5
    r_out = 106 * SS
    # White outer base circle
    d.ellipse([cx - r_out, cy - r_out, cx + r_out, cy + r_out], fill=(248, 250, 252, 255))
    # 16 radiating crimson sunburst wedges
    for k in range(16):
        a0 = math.radians(k * 22.5 - 5.5)
        a1 = math.radians(k * 22.5 + 5.5)
        pts = [(cx, cy), (cx + math.cos(a0) * r_out, cy + math.sin(a0) * r_out), (cx + math.cos(a1) * r_out, cy + math.sin(a1) * r_out)]
        d.polygon(pts, fill=(214, 24, 32, 255))
    # Red central disk with crisp white border
    r_in = 74 * SS
    d.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=(214, 24, 32, 255), outline=(248, 250, 252, 255), width=int(5 * SS))
    f1 = _font(int(48 * SS))
    f2 = _font(int(24 * SS))
    bb1 = f1.getbbox("OMG")
    d.text((cx - (bb1[2] - bb1[0]) / 2 - bb1[0], cy - int(34 * SS) - bb1[1]), "OMG", font=f1, fill=(248, 250, 252, 255))
    bb2 = f2.getbbox("SPARK")
    d.text((cx - (bb2[2] - bb2[0]) / 2 - bb2[0], cy + int(16 * SS) - bb2[1]), "SPARK", font=f2, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_fuji_crest(w_mm=270, h_mm=270):
    """Vintage 1971 double-ring black/white/gold roundel 'OMG / FUJI 71' (replaces VAN roundel on doors & roof!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = W * 0.5, H * 0.5
    d.ellipse([int(8 * SS), int(8 * SS), W - int(8 * SS), H - int(8 * SS)], fill=(248, 250, 252, 255), outline=(18, 22, 28, 255), width=int(8 * SS))
    d.ellipse([int(26 * SS), int(26 * SS), W - int(26 * SS), H - int(26 * SS)], fill=(20, 24, 30, 255))
    d.ellipse([int(44 * SS), int(44 * SS), W - int(44 * SS), H - int(44 * SS)], fill=(246, 248, 252, 255), outline=(228, 178, 36, 255), width=int(6 * SS))
    f1 = _font(int(64 * SS))
    f2 = _font(int(30 * SS))
    bb1 = f1.getbbox("OMG")
    d.text((cx - (bb1[2] - bb1[0]) / 2 - bb1[0], cy - int(38 * SS) - bb1[1]), "OMG", font=f1, fill=(18, 24, 36, 255))
    bb2 = f2.getbbox("FUJI 71")
    d.text((cx - (bb2[2] - bb2[0]) / 2 - bb2[0], cy + int(24 * SS) - bb2[1]), "FUJI 71", font=f2, fill=(206, 30, 36, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_fuji_wedge_tab(w_mm=260, h_mm=130):
    """Crisp red-triangle + white + blue 'FUJI' rear-sill badge (replaces YAZAKI!)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)], fill=(248, 250, 252, 255), outline=(24, 68, 152, 255), width=int(5 * SS))
    d.polygon([(int(16 * SS), int(14 * SS)), (W - int(16 * SS), int(14 * SS)), (W - int(16 * SS), int(80 * SS))], fill=(216, 28, 34, 255))
    d.rectangle([int(8 * SS), H - int(44 * SS), W - int(8 * SS), H - int(8 * SS)], fill=(24, 72, 162, 255))
    f = _font(int(30 * SS))
    bb = f.getbbox("FUJI GP")
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], H - int(44 * SS) + (int(36 * SS) - (bb[3] - bb[1])) // 2 - bb[1]), "FUJI GP", font=f, fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_tail_top_decals(w_mm=340, h_mm=860):
    """
    Complete authentic 1971 Fuji top-of-tail-fin vintage sponsor stack (exact Photo 3 33947.jpg!):
    - Top (rear trailing edge): Silver-white lip + Sky-Blue/Yellow Fuji 250km twin stripe
    - Below: White box 'OMG / 1971' (replaces JOLF 1240)
    - Below: White/blue/red 'OMEGA OIL' (replaces Mobil)
    - Bottom (forward): Dark square with crimson-orange 'Ω' racing mark (replaces d)
    """
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # 1) Iconic Sky-Blue + Yellow + White Fuji 250km rear-tip stripe block (y = 28..188 mm)
    d.rectangle([int(18 * SS), int(28 * SS), W - int(18 * SS), int(96 * SS)], fill=(48, 168, 224, 255))
    d.rectangle([int(18 * SS), int(96 * SS), W - int(18 * SS), int(166 * SS)], fill=(248, 214, 42, 255))
    d.rectangle([int(18 * SS), int(166 * SS), W - int(18 * SS), int(184 * SS)], fill=(246, 248, 252, 255))

    # 2) White square 'OMG / 1971' (y = 218..410 mm, replaces JOLF 1240)
    d.rectangle([int(36 * SS), int(218 * SS), W - int(36 * SS), int(410 * SS)], fill=(246, 248, 250, 255), outline=(18, 24, 30, 255), width=int(4 * SS))
    f1 = _font(int(68 * SS))
    f2 = _font(int(64 * SS))
    bb1 = f1.getbbox("OMG")
    d.text(((W - (bb1[2] - bb1[0])) // 2 - bb1[0], int(238 * SS) - bb1[1]), "OMG", font=f1, fill=(20, 26, 36, 255))
    bb2 = f2.getbbox("1971")
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(322 * SS) - bb2[1]), "1971", font=f2, fill=(20, 26, 36, 255))

    # 3) White/blue/red 'OMEGA' oil plate (y = 446..610 mm, replaces Mobil)
    d.rectangle([int(36 * SS), int(446 * SS), W - int(36 * SS), int(610 * SS)], fill=(246, 248, 252, 255), outline=(22, 72, 168, 255), width=int(6 * SS))
    f3 = _font(int(56 * SS))
    bb3 = f3.getbbox("OMEGA")
    d.text(((W - (bb3[2] - bb3[0])) // 2 - bb3[0], int(496 * SS) - bb3[1]), "OMEGA", font=f3, fill=(24, 72, 168, 255))
    d.rectangle([int(64 * SS), int(572 * SS), W - int(64 * SS), int(590 * SS)], fill=(216, 26, 34, 255))

    # 4) Dark square with crimson-orange 'Ω' racing mark (y = 648..820 mm, replaces 'd' tab)
    d.rectangle([int(52 * SS), int(648 * SS), W - int(52 * SS), int(820 * SS)], fill=(24, 28, 34, 255), outline=(246, 248, 250, 255), width=int(4 * SS))
    f4 = _font(int(108 * SS))
    bb4 = f4.getbbox("Ω")
    d.text(((W - (bb4[2] - bb4[0])) // 2 - bb4[0], int(672 * SS) - bb4[1]), "Ω", font=f4, fill=(238, 72, 34, 255))

    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


# ---------------------------------------------------------------------------
# BUILD PORSCHE 917K #05 FUJI MASTERS 1971 LIVERY
# ---------------------------------------------------------------------------

def build_porsche917k_fuji05():
    size = 2048
    orig = Image.open(os.path.join(P917_DIR, "tx_body.webp")).convert("RGB")
    orig_hi = np.asarray(orig.resize((size, size), Image.LANCZOS), dtype=np.float32)
    orig_lum = 0.299 * orig_hi[:, :, 0] + 0.587 * orig_hi[:, :, 1] + 0.114 * orig_hi[:, :, 2]

    pos_map, nrm_map, valid = _raster_bake_917k(size=size)
    canvas = orig_hi.copy()

    if np.any(valid):
        pos = pos_map[valid]
        nrm = nrm_map[valid]
        ol = orig_lum[valid]
        c_orig = orig_hi[valid]

        x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
        ax = np.abs(x)
        nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

        # 1) Deep Luminous 1971 Japanese Emerald Racing Green base with subtle metallic sheen
        rng = np.random.default_rng(1971)
        flake = rng.normal(0.0, 1.3, (len(x), 1)).astype(np.float32)
        crown = np.clip(ny, -0.35, 1.0)[:, None]
        t_hi = np.clip(crown, 0.0, 1.0)
        t_lo = np.clip(-crown * 1.35, 0.0, 1.0)

        c = np.broadcast_to(FUJI_GRN, (len(x), 3)).copy() + flake
        c = c * (1.0 - t_hi * 0.22) + FUJI_GRN_HI * (t_hi * 0.22)
        c = c * (1.0 - t_lo * 0.28) + FUJI_GRN_DK * (t_lo * 0.28)

        c_silv = np.broadcast_to(FUJI_SILV, (len(x), 3)).copy() + flake * 1.2
        c_silv = c_silv * (1.0 - t_hi * 0.22) + FUJI_SILV_HI * (t_hi * 0.22)
        c_silv = c_silv * (1.0 - t_lo * 0.28) + FUJI_SILV_DK * (t_lo * 0.28)

        seite = (ax > 0.70) & (np.abs(nx) > 0.24)

        # 2) Iconic Metallic Silver Trim Bands (exact Photos 1, 2, 3, 4!):
        #    A) Horizontal metallic silver lower rocker sill between wheels (y < 0.295, z in [-0.88, +0.76])
        silv_rocker = (ax > 0.72) & (z > -0.88) & (z < 0.76) & (y < 0.295)

        #    B) Iconic curved metallic silver front-wheel-arch collar sweeping UP behind the front wheel
        #       onto the front fender shoulder & tracing cleanly around the lower windshield cowl!
        #       Center of front wheel is z=+1.092, y=+0.34; collar curves right along z_col(y) from (z=0.69, y=0.22) up to (z=0.78, y=0.72)
        z_collar = 0.67 + (y - 0.20) * 0.18 + np.maximum(0.0, y - 0.50) * 0.45
        silv_collar_side = (ax > 0.60) & (y > 0.16) & (y < 0.74) & (np.abs(z - z_collar) < 0.052)
        #       Top fender silver arch ribbon bridging behind front fender louvers into windshield base (exact Photo 3!)
        silv_collar_top = (ny > 0.35) & (ax > 0.42) & (ax < 0.90) & (z > 0.72) & (z < 0.88) & (y > 0.60)
        #       Sleek silver pinstripe framing the front windshield lower rim (exact Photo 3!)
        r_ws = np.hypot(ax * 0.95, (z - 0.65) * 0.82)
        silv_ws_trim = (ny > 0.35) & (z > 0.74) & (z < 1.38) & (ax < 0.58) & (r_ws > 0.49) & (r_ws < 0.545)
        #       Thin silver highlight along the upper edge of the front wheel arch (exact Photo 2!)
        d_fw = np.hypot(z - 1.092, y - 0.34)
        silv_fw_lip = seite & (y > 0.44) & (z > 0.82) & (z < 1.38) & (d_fw > 0.34) & (d_fw < 0.395)

        #    C) Crisp Metallic Silver/White Rear Tail Fin Trailing Lip (exact Photos 1, 2, 3, 4!)
        silv_tail_lip = (z < -1.94) & (y > 0.76)

        silv_all = silv_rocker | silv_collar_side | silv_collar_top | silv_ws_trim | silv_fw_lip | silv_tail_lip
        c[silv_all] = c_silv[silv_all]

        #    D) Crisp White Engine-Bay Cooling-Fan Cowling Frame (exact Photo 3 33947.jpg!)
        fan_frame = (z > -0.78) & (z < -0.26) & (ax < 0.29) & (y > 0.66) & (ol > 42.0)
        c[fan_frame] = FUJI_WHT

        #    E) Authentic 917K Front Fender Louver Cooling Slats (top of both front fenders, z in [0.96, 1.24], exact Photo 3!)
        louver_zone = (ny > 0.45) & (z > 0.94) & (z < 1.24) & (ax > 0.56) & (ax < 0.82)
        if np.any(louver_zone):
            zl = z[louver_zone]
            # 6 crisp parallel dark louver slits across z
            slit = (np.mod((zl - 0.94) / 0.048, 1.0) < 0.42) & (ax[louver_zone] > 0.58) & (ax[louver_zone] < 0.80)
            c[np.flatnonzero(louver_zone)[slit]] = FUJI_DARK

        #    F) Preserve recessed dark engine intake ducts & clean dark headlight recesses from original tx_body!
        dark_ducts = (z > -0.92) & (z < -0.18) & (ax < 0.36) & (ol < 32.0)
        c[dark_ducts] = np.clip(c_orig[dark_ducts], 8.0, 26.0)
        # Preserve white/silver headlight housing inner bowl cleanly (u < 0.14 on original tx_body -> z > 1.48, ax > 0.52, ol > 195)
        hl_bowl = (z > 1.44) & (ax > 0.50) & (y > 0.26) & (y < 0.66) & (ol > 195.0)
        c[hl_bowl] = c_silv[hl_bowl] * 0.82

        # ------------------------------------------------------------------
        # 3) VINTAGE 1971 FUJI #05 DECALS (100% TRADEMARK-FREE!)
        # ------------------------------------------------------------------

        # 3A) Iconic Bold White Chamfered '05' on BOTH Doors (bare white on emerald green, NO circle!)
        num05 = _build_num_05(560, 340)
        H_05, W_05 = num05.shape[:2]
        door_05 = seite & (z > -0.14) & (z < 0.58) & (y > 0.30) & (y < 0.68)
        _blend_plate(
            c, door_05, num05,
            lambda: np.where(x[door_05] > 0.0, 0.22 - z[door_05], z[door_05] - 0.22) * (W_05 / 0.58) + W_05 * 0.5,
            lambda: (0.48 - y[door_05]) * (H_05 / 0.33) + H_05 * 0.5,
        )

        #     Offset Front Hood '05' on passenger-side nose (exact Photo 3 33947.jpg! Readable from FRONT: u = +x, v = z - z_c!)
        hood_05 = (ny > 0.38) & (z > 1.18) & (z < 1.62) & (x > -0.62) & (x < -0.06)
        _blend_plate(
            c, hood_05, num05,
            lambda: (x[hood_05] + 0.34) * (W_05 / 0.44) + W_05 * 0.5,
            lambda: (z[hood_05] - 1.40) * (H_05 / 0.30) + H_05 * 0.5,
        )

        # 3B) Iconic Sky-Blue White-Bordered 'OMEGA' on BOTH Rear Tail Flanks & Front Nose Center (replaces SEIKO!)
        omega_blu = _build_omega_blue_box(580, 175)
        H_ob, W_ob = omega_blu.shape[:2]

        # Rear tail flanks — cleanly tilted parallel to the rising 917K tail fin beltline (exact Photo 4!)
        tail_om = seite & (z > -1.86) & (z < -1.10) & (y > 0.64) & (y < 0.91)
        if np.any(tail_om):
            xm, ym, zm = x[tail_om], y[tail_om], z[tail_om]
            lr = np.where(xm > 0.0, -1.48 - zm, zm + 1.48)
            y_belt = 0.745 + (-1.20 - zm) * 0.115
            up = ym - y_belt
            rgb_o, alp_o = _sample_rgba(omega_blu, lr * (W_ob / 0.58) + W_ob * 0.5, (-up) * (H_ob / 0.165) + H_ob * 0.5)
            nz_o = alp_o > 1e-4
            if np.any(nz_o):
                idx_o = np.flatnonzero(tail_om)[nz_o]
                c[idx_o] = c[idx_o] * (1.0 - alp_o[nz_o, None]) + rgb_o[nz_o] * alp_o[nz_o, None]

        # Front nose center (readable upright from FRONT: u = +x, v = z - z_c!)
        nose_om = (ny > 0.32) & (z > 1.50) & (z < 1.84) & (ax < 0.36)
        _blend_plate(
            c, nose_om, omega_blu,
            lambda: x[nose_om] * (W_ob / 0.56) + W_ob * 0.5,
            lambda: (z[nose_om] - 1.67) * (H_ob / 0.21) + H_ob * 0.5,
        )

        # 3C) Crisp White Door Square '[3 red diamonds] APEX OIL' right behind '05' (replaces Mitsubishi square!)
        apex_sq = _build_apex_oil_square(290, 290)
        H_asq, W_asq = apex_sq.shape[:2]
        door_sq = seite & (z > -0.50) & (z < -0.14) & (y > 0.32) & (y < 0.64)
        _blend_plate(
            c, door_sq, apex_sq,
            lambda: np.where(x[door_sq] > 0.0, -0.32 - z[door_sq], z[door_sq] + 0.32) * (W_asq / 0.28) + W_asq * 0.5,
            lambda: (0.48 - y[door_sq]) * (H_asq / 0.28) + H_asq * 0.5,
        )

        # 3D) Vintage Circular Crest 'OMG / FUJI 71' behind white square on flanks AND on front roof crown (replaces VAN!)
        fuji_cr = _build_fuji_crest(270, 270)
        H_fc, W_fc = fuji_cr.shape[:2]
        flank_cr = seite & (z > -0.84) & (z < -0.50) & (y > 0.32) & (y < 0.64)
        _blend_plate(
            c, flank_cr, fuji_cr,
            lambda: np.where(x[flank_cr] > 0.0, -0.67 - z[flank_cr], z[flank_cr] + 0.67) * (W_fc / 0.26) + W_fc * 0.5,
            lambda: (0.48 - y[flank_cr]) * (H_fc / 0.26) + H_fc * 0.5,
        )

        roof_cr = (ny > 0.45) & (y > 0.80) & (z > 0.14) & (z < 0.56) & (ax < 0.24)
        _blend_plate(
            c, roof_cr, fuji_cr,
            lambda: x[roof_cr] * (W_fc / 0.32) + W_fc * 0.5,
            lambda: (z[roof_cr] - 0.35) * (H_fc / 0.32) + H_fc * 0.5,
        )

        # 3E) Lower Silver Sill Vintage Sponsor Row (cleanly centered on flat vertical face y=0.236, zero lower tuck clip!)
        apex_st = _build_apex_oil_strip(680, 125)
        H_ast, W_ast = apex_st.shape[:2]
        sill_ap = seite & (z > -0.06) & (z < 0.64) & (y > 0.17) & (y < 0.295)
        _blend_plate(
            c, sill_ap, apex_st,
            lambda: np.where(x[sill_ap] > 0.0, 0.29 - z[sill_ap], z[sill_ap] - 0.29) * (W_ast / 0.58) + W_ast * 0.5,
            lambda: (0.236 - y[sill_ap]) * (H_ast / 0.095) + H_ast * 0.5,
        )

        otr = _build_otr_oval(280, 140)
        H_otr, W_otr = otr.shape[:2]
        sill_otr = seite & (z > -0.46) & (z < -0.10) & (y > 0.17) & (y < 0.295)
        _blend_plate(
            c, sill_otr, otr,
            lambda: np.where(x[sill_otr] > 0.0, -0.28 - z[sill_otr], z[sill_otr] + 0.28) * (W_otr / 0.24) + W_otr * 0.5,
            lambda: (0.236 - y[sill_otr]) * (H_otr / 0.105) + H_otr * 0.5,
        )

        fuji_wdg = _build_fuji_wedge_tab(260, 130)
        H_fw, W_fw = fuji_wdg.shape[:2]
        sill_fw = seite & (z > -0.82) & (z < -0.48) & (y > 0.17) & (y < 0.295)
        _blend_plate(
            c, sill_fw, fuji_wdg,
            lambda: np.where(x[sill_fw] > 0.0, -0.65 - z[sill_fw], z[sill_fw] + 0.65) * (W_fw / 0.22) + W_fw * 0.5,
            lambda: (0.236 - y[sill_fw]) * (H_fw / 0.098) + H_fw * 0.5,
        )

        # 3F) Front Nose Lower Lip: 'APEX OIL' center + twin 'OTR' ovals flanking left & right (exact Photos 1-3!)
        nose_ap = (ny > 0.18) & (z > 1.80) & (z < 2.02) & (ax < 0.36)
        _blend_plate(
            c, nose_ap, apex_st,
            lambda: x[nose_ap] * (W_ast / 0.62) + W_ast * 0.5,
            lambda: (z[nose_ap] - 1.91) * (H_ast / 0.13) + H_ast * 0.5,
        )
        nose_otr_l = (ny > 0.15) & (z > 1.78) & (z < 2.00) & (x > 0.36) & (x < 0.60)
        _blend_plate(c, nose_otr_l, otr, lambda: (x[nose_otr_l] - 0.48) * (W_otr / 0.18) + W_otr * 0.5, lambda: (z[nose_otr_l] - 1.89) * (H_otr / 0.11) + H_otr * 0.5)
        nose_otr_r = (ny > 0.15) & (z > 1.78) & (z < 2.00) & (x > -0.60) & (x < -0.36)
        _blend_plate(c, nose_otr_r, otr, lambda: (x[nose_otr_r] + 0.48) * (W_otr / 0.18) + W_otr * 0.5, lambda: (z[nose_otr_r] - 1.89) * (H_otr / 0.11) + H_otr * 0.5)

        # 3G) Iconic Red/White Sunburst 'OMG / SPARK' Roundel on BOTH Front Fender Nose Corners (foreshortening-compensated width!)
        spark_sun = _build_omg_spark_sunburst(230, 230)
        H_sp, W_sp = spark_sun.shape[:2]
        fend_sp = seite & (z > 1.40) & (z < 1.80) & (y > 0.16) & (y < 0.40)
        _blend_plate(
            c, fend_sp, spark_sun,
            lambda: np.where(x[fend_sp] > 0.0, 1.58 - z[fend_sp], z[fend_sp] - 1.58) * (W_sp / 0.29) + W_sp * 0.5,
            lambda: (0.275 - y[fend_sp]) * (H_sp / 0.195) + H_sp * 0.5,
        )

        # 3H) Rear Tail Fin Top Vintage Endurance Stack (exact Photo 3 33947.jpg on BOTH Left & Right Tail Fins!)
        tail_stack = _build_tail_top_decals(340, 860)
        H_ts, W_ts = tail_stack.shape[:2]
        for sgn in (+1.0, -1.0):
            xc = sgn * 0.72
            fin_m = (ny > 0.42) & (z > -1.96) & (z < -0.92) & (x * sgn > 0.48) & (x * sgn < 0.96)
            # v = 0 at rear edge (z = -1.96), v = H at forward edge (z = -0.92) -> readable from FRONT/TOP!
            _blend_plate(
                c, fin_m, tail_stack,
                lambda _m=fin_m, _xc=xc: (x[_m] - _xc) * (W_ts / 0.36) + W_ts * 0.5,
                lambda _m=fin_m: (z[_m] + 1.96) * (H_ts / 1.00),
            )

        canvas[valid] = c

    canvas = _dilate_uv_gutters(canvas, valid, iters=12)
    out_path = os.path.join(P917_DIR, "porsche917k_livree_fuji05.webp")
    Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB").save(out_path, "WEBP", quality=90, method=6)
    print(f"[porsche917k] fuji05 -> {out_path} ({os.path.getsize(out_path) // 1024} KB)")

    # Dedicated wheel rim base texture so radTex ONLY swaps wheel rims (rim005/rim006) and NEVER black chassis parts using tx_1.webp!
    rim_base_path = os.path.join(P917_DIR, "porsche917k_felge.webp")
    open(rim_base_path, "wb").write(open(os.path.join(P917_DIR, "tx_1.webp"), "rb").read())

    # Vintage 1971 Magnesium-Gold 5-Spoke Wheel Texture (replaces porsche917k_felge.webp on gruppe='rad' ONLY!)
    rim_gold = np.zeros((64, 64, 3), dtype=np.uint8)
    rim_gold[:, :] = (188, 152, 58)
    rim_path = os.path.join(P917_DIR, "porsche917k_felge_gold.webp")
    Image.fromarray(rim_gold, "RGB").save(rim_path, "WEBP", quality=92, method=6)
    print(f"[porsche917k] gold rim -> {rim_path} ({os.path.getsize(rim_path)} B)")

    livree_917 = {
        "paint": "tx_body.webp",
        "list": [
            {
                "id": "fuji05",
                "name": "Fuji #05 (Grün / Silber)",
                "tex": "porsche917k_livree_fuji05.webp",
                "vorschau": "vorschau.webp",
                "radTex": {
                    "porsche917k_felge.webp": "porsche917k_felge_gold.webp",
                },
            }
        ],
    }
    for jname in ("auto.json", "auto_perf.json"):
        jp = os.path.join(P917_DIR, jname)
        if not os.path.isfile(jp):
            continue
        meta = json.load(open(jp, encoding="utf-8"))
        for t in meta.get("teile") or []:
            if t.get("gruppe") == "rad" and t.get("tex") in ("tx_1.webp", "porsche917k_felge.webp"):
                t["tex"] = "porsche917k_felge.webp"
        meta["livree"] = livree_917
        with open(jp, "w", encoding="utf-8", newline="\n") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        print(f"  updated {os.path.relpath(jp, REPO)}")


def main():
    build_porsche917k_fuji05()


if __name__ == "__main__":
    main()
