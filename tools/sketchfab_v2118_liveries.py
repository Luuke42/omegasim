#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.18 — AAA 2048x2048 Trademark-Free Livery Generator for 5 Sketchfab Cars:
  1. vantagegte  -> omega28  : Omega #28 (Mint / Weiss)         [Ref: Aston Martin Vantage #28 N24h]
  2. corvettec7  -> omega13  : Omega #13 (Blau / Tuerkis)       [Ref: Corvette C7 GT3-R #13 ADAC GT Masters]
                 -> flammen9 : Omega #9 (Flammen)               [Ref: Corvette C7 GT3-R #9 Flames Japan Cup]
  3. audir8lms   -> omega6   : Omega #6 (Blau / Weiss)          [Ref: Audi R8 LMS #6 Super GT]
  4. huracangt3  -> omega786 : Omega #786 (Neongelb / Carbon)   [Ref: Lamborghini Huracan GT3 #786 N24h]
  5. countach89  -> rosso / bianco / giallo                     [Clean authentic 1989 factory paints]

All real-world trademarks are replaced cleanly with OMEGA, OMEGASIM, OMG, APEX, FRANELLI.
Updates 'livree' blocks in BOTH auto.json and auto_perf.json for all 5 cars.

Usage:
    python tools/sketchfab_v2118_liveries.py
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, "img", "autos")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt


# ---------------------------------------------------------------------------
# SHARED FONTS, RASTER-BAKER (GL_REPEAT SAFE!), DECAL SAMPLING & DILATION
# ---------------------------------------------------------------------------

def _font(size, kind="bold"):
    paths = {
        "bold": ("C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf", "DejaVuSans-Bold.ttf"),
        "italic": ("C:/Windows/Fonts/arialbi.ttf", "C:/Windows/Fonts/ariblk.ttf", "DejaVuSans-BoldOblique.ttf"),
        "clean": ("C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/segoeui.ttf", "DejaVuSans.ttf"),
        "narrow": ("C:/Windows/Fonts/impact.ttf", "C:/Windows/Fonts/ariblk.ttf", "DejaVuSans-Bold.ttf"),
        "serif": ("C:/Windows/Fonts/georgiab.ttf", "C:/Windows/Fonts/timesbd.ttf", "DejaVuSerif-Bold.ttf"),
    }.get(kind, ("C:/Windows/Fonts/ariblk.ttf",))
    for p in paths:
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _text_centered(d, box, text, font, fill, stroke_width=0, stroke_fill=None):
    x0, y0, x1, y1 = box
    bb = d.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = x0 + (x1 - x0 - tw) // 2 - bb[0]
    ty = y0 + (y1 - y0 - th) // 2 - bb[1]
    d.text((tx, ty), text, font=font, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)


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


def _blend(c, mask, plate, u_fn, v_fn):
    if not np.any(mask):
        return
    rgb, a = _sample_rgba(plate, u_fn(), v_fn())
    nz = a > 1e-4
    if np.any(nz):
        idx = np.flatnonzero(mask)[nz]
        c[idx] = c[idx] * (1.0 - a[nz, None]) + rgb[nz] * a[nz, None]


def _blend_both_sides(c, x, y, z, nx, ny, nz, plate, z0, z1, y0, y1, nx_min=0.38):
    """Projects upright left-to-right readable decal onto BOTH Left (+X, front->rear) & Right (-X, rear->front)."""
    H, W = plate.shape[:2]
    # Left side (+X): looking from outside left, nose (+Z=z1) is on viewer's LEFT (u=0), tail (-Z=z0) is RIGHT (u=W-1)
    mL = (x > 0.25) & (nx > nx_min) & (z >= z0) & (z <= z1) & (y >= y0) & (y <= y1)
    _blend(c, mL, plate,
           lambda: (z1 - z[mL]) / (z1 - z0) * (W - 1),
           lambda: (y1 - y[mL]) / (y1 - y0) * (H - 1))
    # Right side (-X): looking from outside right, tail (-Z=z0) is on viewer's LEFT (u=0), nose (+Z=z1) is RIGHT (u=W-1)
    mR = (x < -0.25) & (nx < -nx_min) & (z >= z0) & (z <= z1) & (y >= y0) & (y <= y1)
    _blend(c, mR, plate,
           lambda: (z[mR] - z0) / (z1 - z0) * (W - 1),
           lambda: (y1 - y[mR]) / (y1 - y0) * (H - 1))


def _blend_both_sides_directional(c, x, y, z, nx, ny, nz, plate, z0, z1, y0, y1, nx_min=0.38):
    """Projects directional graphics (flames/stripes where u=0 is REAR z0 and u=W-1 is FRONT z1) symmetrically on BOTH sides!"""
    H, W = plate.shape[:2]
    mL = (x > 0.25) & (nx > nx_min) & (z >= z0) & (z <= z1) & (y >= y0) & (y <= y1)
    _blend(c, mL, plate,
           lambda: (z[mL] - z0) / (z1 - z0) * (W - 1),
           lambda: (y1 - y[mL]) / (y1 - y0) * (H - 1))
    mR = (x < -0.25) & (nx < -nx_min) & (z >= z0) & (z <= z1) & (y >= y0) & (y <= y1)
    _blend(c, mR, plate,
           lambda: (z[mR] - z0) / (z1 - z0) * (W - 1),
           lambda: (y1 - y[mR]) / (y1 - y0) * (H - 1))


def _blend_top_from_front(c, x, y, z, ny, plate, x0, x1, z_back, z_front, y_min=0.30, ny_min=0.35):
    """Projects decal on hood/roof/wing readable upright when standing in FRONT looking back (-X left -> +X right)."""
    H, W = plate.shape[:2]
    m = (ny > ny_min) & (y >= y_min) & (x >= x0) & (x <= x1) & (z >= z_back) & (z <= z_front)
    _blend(c, m, plate,
           lambda: (x[m] - x0) / (x1 - x0) * (W - 1),
           lambda: (z[m] - z_back) / (z_front - z_back) * (H - 1))


def _blend_top_from_rear(c, x, y, z, ny, plate, x0, x1, z_back, z_front, y_min=0.30, ny_min=0.35):
    """Projects decal on roof/engine/wing readable upright when standing BEHIND looking forward (+X left -> -X right)."""
    H, W = plate.shape[:2]
    m = (ny > ny_min) & (y >= y_min) & (x >= x0) & (x <= x1) & (z >= z_back) & (z <= z_front)
    _blend(c, m, plate,
           lambda: (x1 - x[m]) / (x1 - x0) * (W - 1),
           lambda: (z_front - z[m]) / (z_front - z_back) * (H - 1))


def _blend_rear_face(c, x, y, z, nz, plate, x0, x1, y0, y1, z_max=-1.50, nz_max=-0.40):
    """Projects decal onto rear bumper readable from behind (+X left -> -X right)."""
    H, W = plate.shape[:2]
    m = (nz < nz_max) & (z <= z_max) & (x >= x0) & (x <= x1) & (y >= y0) & (y <= y1)
    _blend(c, m, plate,
           lambda: (x1 - x[m]) / (x1 - x0) * (W - 1),
           lambda: (y1 - y[m]) / (y1 - y0) * (H - 1))


def _blend_front_face(c, x, y, z, nz, plate, x0, x1, y0, y1, z_min=1.50, nz_min=0.40):
    """Projects decal onto front nose/splitter readable from in front (-X left -> +X right)."""
    H, W = plate.shape[:2]
    m = (nz > nz_min) & (z >= z_min) & (x >= x0) & (x <= x1) & (y >= y0) & (y <= y1)
    _blend(c, m, plate,
           lambda: (x[m] - x0) / (x1 - x0) * (W - 1),
           lambda: (y1 - y[m]) / (y1 - y0) * (H - 1))


def _carbon_weave(x, z, base=(18.0, 20.0, 24.0), amp=3.0):
    tw = np.sin((x + z) * 440.0) * np.sin((x - z) * 440.0)
    b = np.asarray(base, dtype=np.float32)
    return np.clip(b + (tw * amp)[:, None], 8.0, 36.0)


def _raster_bake_car(car_dir, tex_name, size=2048, part_filter=None):
    """3D UV raster-baker with GL_REPEAT wrapping so UVs outside [0,1] (like Corvette v in [1..2]) work flawlessly!"""
    meta, verts, idx_all = bin_kompakt.lesen(
        os.path.join(car_dir, "auto.json"), os.path.join(car_dir, "auto.bin")
    )
    pos_map = np.zeros((size, size, 3), dtype=np.float32)
    nrm_map = np.zeros((size, size, 3), dtype=np.float32)
    part_map = np.zeros((size, size), dtype=np.int16)
    name_to_id = {}

    for t in meta["teile"]:
        if t.get("tex") != tex_name:
            continue
        pname = t["name"]
        if part_filter is not None and not part_filter(t):
            continue
        pid = name_to_id.setdefault(pname, len(name_to_id) + 1)
        e0 = int(t.get("ecke0") or 0)
        i0 = int(t["index0"])
        ni = int(t["indizes"])
        idx = idx_all[i0:i0 + ni].astype(np.int64) + e0
        D = verts[idx].reshape(-1, 3, 8)

        # GL_REPEAT modulo wrapping per triangle (shift by floor of min UV so seam-adjacent tris stay intact!)
        uv_raw = D[:, :, 6:8]
        u_shift = np.floor(uv_raw[:, :, 0].mean(axis=1, keepdims=True))
        v_shift = np.floor(uv_raw[:, :, 1].mean(axis=1, keepdims=True))
        u_loc = uv_raw[:, :, 0] - u_shift
        v_loc = uv_raw[:, :, 1] - v_shift

        # Handle wraparound triangles by tiling into [0..1]
        for du in (-1.0, 0.0, 1.0):
            u_try = u_loc + du
            if du != 0.0 and not np.any((u_try.max(axis=1) > 0.0) & (u_try.min(axis=1) < 1.0)):
                continue
            for dv in (-1.0, 0.0, 1.0):
                v_try = v_loc + dv
                active = (u_try.max(axis=1) > 0.0) & (u_try.min(axis=1) < 1.0) & (v_try.max(axis=1) > 0.0) & (v_try.min(axis=1) < 1.0)
                if not np.any(active):
                    continue
                px_all = u_try[active] * (size - 1)
                py_all = v_try[active] * (size - 1)
                p_tris = D[active, :, 0:3]
                n_tris = D[active, :, 3:6]

                ax_, bx, cx = px_all[:, 0], px_all[:, 1], px_all[:, 2]
                ay, by, cy = py_all[:, 0], py_all[:, 1], py_all[:, 2]
                den_all = (by - cy) * (ax_ - cx) + (cx - bx) * (ay - cy)
                x0_all = np.maximum(0, np.floor(px_all.min(axis=1)).astype(np.int32) - 1)
                x1_all = np.minimum(size - 1, np.ceil(px_all.max(axis=1)).astype(np.int32) + 1)
                y0_all = np.maximum(0, np.floor(py_all.min(axis=1)).astype(np.int32) - 1)
                y1_all = np.minimum(size - 1, np.ceil(py_all.max(axis=1)).astype(np.int32) + 1)
                inv_den = np.where(np.abs(den_all) >= 1e-9, 1.0 / np.where(np.abs(den_all) >= 1e-9, den_all, 1.0), 0.0)
                rand_all = -0.65 / np.maximum(1.0, np.sqrt(np.abs(den_all)))

                for i in range(len(p_tris)):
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


def _dilate_gutter(canvas, valid_mask, iters=10):
    out = canvas.copy()
    v = valid_mask.copy()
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


def _update_auto_livree(car_dir, paint_tex, livree_list):
    """Writes livree block identically into BOTH auto.json and auto_perf.json."""
    liv = {"paint": paint_tex, "list": livree_list}
    for jf in ("auto.json", "auto_perf.json"):
        p = os.path.join(car_dir, jf)
        if not os.path.isfile(p):
            continue
        meta = json.load(open(p, encoding="utf-8"))
        meta["livree"] = liv
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)


# ---------------------------------------------------------------------------
# SHARED TRADEMARK-FREE MOTORSPORT DECAL PLATES
# ---------------------------------------------------------------------------

def _plate_text(text, w=640, h=140, fg=(248, 250, 252, 255), bg=(0, 0, 0, 0),
                kind="bold", size=96, stroke=0, stroke_fill=(14, 18, 24, 255), pad_box=None):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), bg)
    d = ImageDraw.Draw(im)
    if pad_box:
        d.rectangle([pad_box[0]*SS, pad_box[1]*SS, (w-pad_box[0])*SS, (h-pad_box[1])*SS], fill=bg)
    f = _font(int(size * SS), kind=kind)
    _text_centered(d, (0, 0, W, H), text, f, fg, stroke_width=int(stroke * SS), stroke_fill=stroke_fill)
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_franelli_tab(w=260, h=74, style="yellow"):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if style == "yellow":
        d.rectangle([4, 4, W - 4, H - 4], fill=(246, 206, 18, 255), outline=(22, 22, 26, 255), width=6)
        _text_centered(d, (8, 6, W - 8, H - 6), "FRANELLI", _font(int(44 * SS), "italic"), (206, 22, 28, 255))
    elif style == "black_red":
        d.rectangle([4, 4, W - 4, H - 4], fill=(16, 18, 22, 255), outline=(230, 234, 240, 255), width=4)
        d.rectangle([14, 14, int(52 * SS), H - 14], fill=(214, 24, 34, 255))
        _text_centered(d, (int(56 * SS), 6, W - 10, H - 6), "FRANELLI", _font(int(36 * SS), "bold"), (248, 250, 252, 255))
    else:
        _text_centered(d, (4, 4, W - 4, H - 4), "FRANELLI", _font(int(44 * SS), "italic"), (24, 138, 228, 255), stroke_width=4, stroke_fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_apex_tab(w=220, h=76, style="red"):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if style == "red":
        d.rounded_rectangle([6, 6, W - 6, H - 6], radius=14, fill=(214, 24, 34, 255), outline=(248, 250, 252, 255), width=6)
        _text_centered(d, (10, 6, W - 10, H - 6), "APEX", _font(int(48 * SS), "bold"), (248, 250, 252, 255))
    else:
        d.rectangle([6, 6, W - 6, H - 6], fill=(246, 248, 250, 255), outline=(18, 20, 24, 255), width=6)
        _text_centered(d, (10, 6, W - 10, H - 6), "APEX///", _font(int(42 * SS), "italic"), (18, 22, 28, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_endplate_mark(glyph="D", w=180, h=180, fg=(228, 246, 20, 255), bg=(0, 0, 0, 0)):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), bg)
    d = ImageDraw.Draw(im)
    _text_centered(d, (0, 0, W, H), glyph, _font(int(138 * SS), "italic"), fg)
    return np.asarray(im.resize((w, h), Image.LANCZOS))


# ---------------------------------------------------------------------------
# 1. ARCHER V8 GTE (vantagegte) — DURAMEX #28 (MINT / WEISS)
# ---------------------------------------------------------------------------

def _plate_vantage_n24_28(w=400, h=320):
    """Slanted crimson-framed N24h #28 door/hood plate (SOLANGOL 24H / 28)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    sh = int(52 * SS)
    poly = [(sh, 10), (W - 10, 10), (W - 10 - sh, H - 10), (10, H - 10)]
    d.polygon(poly, fill=(248, 250, 252, 255), outline=(212, 28, 36, 255))
    # Thick crimson border
    for dx in range(-8, 9, 4):
        d.line(poly + [poly[0]], fill=(212, 28, 36, 255), width=int(12 * SS))
    # Top crimson header bar
    top_h = int(76 * SS)
    t_poly = [(sh + 6, 14), (W - 16, 14), (W - 16 - int(sh * top_h / H), 14 + top_h), (sh + 6 - int(sh * top_h / H), 14 + top_h)]
    d.polygon(t_poly, fill=(212, 28, 36, 255))
    _text_centered(d, (int(sh * 0.7), 16, W - int(sh * 0.5), 14 + top_h), "SOLANGOL 24H", _font(int(30 * SS), "italic"), (250, 250, 252, 255))
    _text_centered(d, (int(28 * SS), 14 + top_h, W - int(28 * SS), H - int(20 * SS)), "28", _font(int(172 * SS), "narrow"), (18, 22, 28, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_vantagegte():
    cdir = os.path.join(AUTOS, "vantagegte")
    paint_tex = "tx_gteastonmartin_vantagegte_2020painta_mat.webp"
    pos_map, nrm_map, part_map, _ = _raster_bake_car(cdir, paint_tex, size=2048)
    valid = part_map > 0

    MINT = np.array([22.0, 184.0, 134.0], dtype=np.float32)
    MINT_HI = np.array([44.0, 206.0, 156.0], dtype=np.float32)
    MINT_DK = np.array([14.0, 142.0, 102.0], dtype=np.float32)
    WHITE = np.array([244.0, 248.0, 246.0], dtype=np.float32)
    CARBON = np.array([18.0, 21.0, 24.0], dtype=np.float32)

    canvas = np.tile(MINT, (2048, 2048, 1))
    p = pos_map[valid]
    n = nrm_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)

    # Rich metallic mint vertical highlight gradient
    t_y = np.clip((y - 0.12) / 1.05, 0.0, 1.0)[:, None]
    c = MINT_DK * (1.0 - t_y * 0.45) + MINT_HI * (t_y * 0.55)
    c = c * 0.35 + MINT * 0.65

    # 1. Sweeping diagonal white speed-stripes over rear quarter & rear wheel arch (exact #28 reference flow!)
    # Diagonal coordinate moving backward & downward behind door
    diag = z + (y - 0.55) * 0.55
    rear_q = (z < -0.58) & (z > -2.25) & (y > 0.14) & (ax > 0.58)
    s1 = rear_q & (diag < -0.62) & (diag > -0.96)
    s2 = rear_q & (diag < -1.10) & (diag > -1.32)
    s3 = rear_q & (diag < -1.44) & (diag > -1.62)
    s4 = rear_q & (diag < -1.74) & (diag > -1.94)
    c[s1 | s2 | s3 | s4] = WHITE

    # Thin angled white accent chevrons on upper hood flanks framing the hood vents (matches #28 photo!)
    hood_flank = (z > 0.55) & (z < 1.92) & (ny > 0.35) & (ax > 0.42) & (ax < 0.66) & (np.abs(ax - (0.54 + (1.3 - z) * 0.06)) < 0.075)
    c[hood_flank] = WHITE
    # Clean white nose lip / grille frame border
    nose_rim = (z > 2.02) & (y < 0.48) & (y > 0.12) & (ax < 0.72) & ((y > 0.40) | (ax > 0.56))
    c[nose_rim] = WHITE

    # 2. Satin carbon lower sills, front splitter, rear diffuser & rear wing!
    rocker = (y < 0.24) & (z > -1.45) & (z < 1.45)
    splitter = (y < 0.16) & (z > 1.75)
    diffuser = (y < 0.28) & (z < -1.85)
    wing = (z < -1.75) & (y > 0.90)
    c[rocker | splitter | diffuser] = _carbon_weave(x[rocker | splitter | diffuser], z[rocker | splitter | diffuser], CARBON)
    c[wing] = _carbon_weave(x[wing], z[wing], CARBON, amp=3.4)
    # Thin white edge stripe along bottom of carbon rocker
    c[(y >= 0.10) & (y <= 0.14) & (z > -1.20) & (z < 1.20) & (ax > 0.85)] = WHITE

    # 3. Decals — 100% trademark-free & unique sponsor identity (DURAMEX / PRO RACE / SOLANGOL)!
    pl_28 = _plate_vantage_n24_28()
    pl_omega_w = _plate_text("DURAMEX", w=740, h=170, fg=(248, 250, 252, 255), kind="italic", size=114)
    pl_web_w = _plate_text("duramex-tech.eu", w=560, h=96, fg=(244, 248, 246, 255), kind="bold", size=52)
    pl_rocker = _plate_text("PRO RACE TEAM", w=680, h=110, fg=(246, 250, 248, 255), kind="italic", size=66)
    pl_apex = _plate_apex_tab(style="white")
    pl_fran = _plate_franelli_tab(style="clean")
    pl_om_sym = _plate_endplate_mark("D", fg=(246, 250, 248, 255))

    # Doors (L & R): #28 forward, OMEGA behind it, omegasim.de above, OMEGA RACING on rocker!
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_28, z0=0.04, z1=0.62, y0=0.32, y1=0.72)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_omega_w, z0=-0.68, z1=0.04, y0=0.40, y1=0.68)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_web_w, z0=-0.65, z1=0.10, y0=0.66, y1=0.80)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_rocker, z0=-0.75, z1=0.55, y0=0.12, y1=0.25)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_apex, z0=1.55, z1=1.96, y0=0.24, y1=0.38)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_fran, z0=1.18, z1=1.62, y0=0.62, y1=0.76)

    # Hood (readable from front!): OMEGA across nose, omegasim.de mid-hood, #28 near windshield
    _blend_top_from_front(c, x, y, z, ny, pl_omega_w, x0=-0.62, x1=0.62, z_back=1.42, z_front=1.84, y_min=0.42)
    _blend_top_from_front(c, x, y, z, ny, pl_web_w, x0=-0.42, x1=0.42, z_back=1.12, z_front=1.34, y_min=0.52)
    _blend_top_from_front(c, x, y, z, ny, pl_28, x0=-0.32, x1=0.32, z_back=0.66, z_front=1.12, y_min=0.58)

    # Roof: bold white OMEGA + omegasim.de
    _blend_top_from_front(c, x, y, z, ny, pl_omega_w, x0=-0.46, x1=0.46, z_back=-0.62, z_front=-0.22, y_min=1.02)
    _blend_top_from_front(c, x, y, z, ny, pl_web_w, x0=-0.38, x1=0.38, z_back=-0.20, z_front=0.04, y_min=1.02)

    # Rear wing top (bold white OMEGA readable from front & rear!) & endplates (white Ω)
    _blend_top_from_front(c, x, y, z, ny, pl_omega_w, x0=-0.72, x1=0.72, z_back=-2.26, z_front=-1.92, y_min=1.02)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_om_sym, z0=-2.30, z1=-1.90, y0=0.95, y1=1.20)
    # Rear bumper: crisp white OMEGA
    _blend_rear_face(c, x, y, z, nz, pl_omega_w, x0=-0.48, x1=0.48, y0=0.48, y1=0.68, z_max=-1.95)

    canvas[valid] = c
    canvas = _dilate_gutter(canvas, valid, iters=10)
    out_fn = "vantagegte_livree_omega28.webp"
    Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(cdir, out_fn), "WEBP", quality=90, method=5
    )
    _update_auto_livree(cdir, paint_tex, [
        {"id": "omega28", "name": "Duramex #28 (Mint / Weiß)", "tex": out_fn, "vorschau": "vorschau.webp"}
    ])
    print(f"  [OK] vantagegte -> {out_fn}", flush=True)


# ---------------------------------------------------------------------------
# 2. CORVETTE C7 GT3-R — OMEGA #13 (BLAU / TUERKIS) & OMEGA #9 (FLAMMEN)
# ---------------------------------------------------------------------------

def _plate_gtmasters_13(w=360, h=360):
    """ADAC GT Masters style #13 plate: emerald top 'OMEGA', crisp white center '13', golden yellow bottom 'GT3'."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (248, 250, 252, 255))
    d = ImageDraw.Draw(im)
    d.rectangle([4, 4, W - 4, H - 4], fill=(248, 250, 252, 255), outline=(22, 26, 34, 255), width=8)
    # Green top band
    d.rectangle([10, 10, W - 10, int(92 * SS)], fill=(14, 146, 86, 255))
    _text_centered(d, (10, 10, W - 10, int(92 * SS)), "ALDER", _font(int(56 * SS), "bold"), (248, 250, 252, 255))
    # Yellow bottom band
    d.rectangle([10, H - int(84 * SS), W - 10, H - 10], fill=(246, 204, 16, 255))
    _text_centered(d, (10, H - int(84 * SS), W - 10, H - 10), "GT3", _font(int(52 * SS), "bold"), (18, 22, 28, 255))
    # Center bold 13
    _text_centered(d, (10, int(94 * SS), W - 10, H - int(86 * SS)), "13", _font(int(164 * SS), "narrow"), (16, 20, 26, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_omg_engineering(w=720, h=360, fg=(18, 66, 198, 255), box_bg=(16, 48, 148, 255), box_fg=(248, 250, 252, 255)):
    """Signature bold serif 'ktv' + boxed 'ENGINEERING' matching the #13 Vulture C7 visual balance (100% trademark-free!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    _text_centered(d, (0, int(8 * SS), W, int(252 * SS)), "ktv", _font(int(228 * SS), "serif"), fg)
    d.rectangle([int(42 * SS), int(260 * SS), W - int(42 * SS), int(336 * SS)], fill=box_bg)
    _text_centered(d, (int(42 * SS), int(260 * SS), W - int(42 * SS), int(336 * SS)), "ENGINEERING", _font(int(54 * SS), "bold"), box_fg)
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_roof_13(w=520, h=620):
    """Giant cobalt-blue double-outlined '13' for the white Corvette roof (exact Photo 7 & 8!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font(int(410 * SS), "bold")
    _text_centered(d, (0, int(40 * SS), W, H - int(20 * SS)), "13", f,
                   fill=(244, 248, 254, 255), stroke_width=int(22 * SS), stroke_fill=(20, 76, 214, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _cubic_bezier(p0, p1, p2, p3, steps=22):
    pts = []
    for i in range(steps + 1):
        t = i / float(steps)
        mt = 1.0 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def _bezier_tongue(x_root, y_root, x_tip, y_tip, half_w, wave=22.0, steps=20):
    """Generates a silky-smooth classic hot-rod flame tongue starting rounded at (x_root,y_root) and whipping to razor tip (x_tip,y_tip)."""
    dx = x_tip - x_root
    # Upper curve root -> tip
    p0 = (x_root, y_root - half_w)
    p1 = (x_root + dx * 0.35, y_root - half_w * 0.85 - wave)
    p2 = (x_root + dx * 0.72, y_tip - half_w * 0.20 + wave * 0.65)
    p3 = (x_tip, y_tip)
    top = _cubic_bezier(p0, p1, p2, p3, steps)
    # Lower curve tip -> root
    q0 = (x_tip, y_tip)
    q1 = (x_root + dx * 0.70, y_tip + half_w * 0.24 + wave * 0.45)
    q2 = (x_root + dx * 0.34, y_root + half_w * 0.90 - wave * 0.75)
    q3 = (x_root, y_root + half_w)
    bot = _cubic_bezier(q0, q1, q2, q3, steps)
    # Rounded front bulb connecting q3 -> p0
    bulb = []
    bulb_r = abs(half_w) * 0.85 * (-1.0 if dx > 0 else 1.0)
    for i in range(1, 10):
        ang = math.pi * 0.5 + math.pi * (i / 10.0)
        bulb.append((x_root - bulb_r * math.cos(ang), y_root + half_w * math.sin(ang)))
    return top + bot + bulb


def _plate_c7_flames_side(w=1500, h=520):
    """High-craft curved Bezier hot-rod side flame graphic for Corvette #9 (u=0 REAR, u=W FRONT!):
    Crimson door base -> sweeping cobalt-blue & blazing golden-yellow S-curved flame tongues licking backward from front wheel arch!"""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    def _draw_flame(pts, fill, outline=None, ow=5):
        spts = [(px * SS, py * SS) for px, py in pts]
        d.polygon(spts, fill=fill)
        if outline:
            d.line(spts + [spts[0]], fill=outline, width=int(ow * SS), joint="curve")

    # 1. Rear quarter cobalt-blue flame base sweeping forward with curved S-tongues (facing right/front from rear!)
    # Blue tongues rising from lower rear & sweeping smoothly forward across door
    blue_base = [(0, 48), (440, 48), (480, 520), (0, 520)]
    _draw_flame(blue_base, (22, 74, 216, 255))
    blue_tongues = [
        _bezier_tongue(410, 96, 1080, 118, 46, wave=-28),
        _bezier_tongue(430, 198, 1160, 214, 52, wave=30),
        _bezier_tongue(420, 318, 1090, 338, 54, wave=-26),
        _bezier_tongue(440, 434, 980, 462, 50, wave=22),
    ]
    for t in blue_tongues:
        _draw_flame(t, (22, 74, 216, 255), outline=(10, 22, 64, 255), ow=5)

    # Front wheel-arch cobalt flames licking BACKWARD (right -> left) into the crimson door!
    front_blue = [
        _bezier_tongue(1480, 175, 1160, 160, 44, wave=24),
        _bezier_tongue(1485, 290, 1110, 278, 50, wave=-26),
        _bezier_tongue(1490, 420, 1090, 412, 58, wave=24),
    ]
    for t in front_blue:
        _draw_flame(t, (22, 74, 216, 255), outline=(10, 22, 64, 255), ow=5)

    # 2. Blazing golden-yellow hot-rod flame tongues whipping BACKWARD (right/door -> left/rear) over blue & red!
    yel_tongues = [
        _bezier_tongue(940, 116, 130, 82, 34, wave=-26),
        _bezier_tongue(1020, 214, 95, 194, 40, wave=28),
        _bezier_tongue(960, 336, 140, 318, 38, wave=-24),
        _bezier_tongue(860, 448, 210, 446, 32, wave=20),
    ]
    for t in yel_tongues:
        _draw_flame(t, (252, 214, 24, 255), outline=(22, 34, 88, 255), ow=4)

    # 3. Warm fiery orange-red inner flame cores inside the yellow tongues for authentic airbrushed depth!
    core_tongues = [
        _bezier_tongue(820, 116, 280, 96, 18, wave=-18),
        _bezier_tongue(880, 214, 240, 200, 22, wave=20),
        _bezier_tongue(830, 336, 290, 324, 20, wave=-16),
    ]
    for t in core_tongues:
        _draw_flame(t, (242, 86, 22, 230))

    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_c7_flames_hood(w=1000, h=900):
    """Smooth Bezier golden-yellow hood flames licking forward into crimson nose + 'OMEGA / GROUP' & 'OMEGA CORSA'."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # Curved vertical flame tongues flowing down from windshield (y=0) toward crimson nose (y=680)
    def _v_tongue(cx, y_root, y_tip, half_w, wave=26.0):
        dy = y_tip - y_root
        left = _cubic_bezier(
            (cx - half_w, y_root),
            (cx - half_w * 0.9 - wave, y_root + dy * 0.36),
            (cx - half_w * 0.2 + wave * 0.7, y_root + dy * 0.72),
            (cx, y_tip), 18
        )
        right = _cubic_bezier(
            (cx, y_tip),
            (cx + half_w * 0.2 + wave * 0.7, y_root + dy * 0.72),
            (cx + half_w * 0.9 - wave, y_root + dy * 0.36),
            (cx + half_w, y_root), 18
        )
        return [(px * SS, py * SS) for px, py in (left + right)]

    d.rectangle([int(90 * SS), 0, int(910 * SS), int(250 * SS)], fill=(252, 212, 24, 255))
    for cx, yt, hw, wv in ((170, 520, 74, -22), (310, 620, 82, 24), (500, 690, 96, -16), (690, 620, 82, -24), (830, 520, 74, 22)):
        d.polygon(_v_tongue(cx, 180, yt, hw, wv), fill=(252, 212, 24, 255))
    for cx, yt, hw, wv in ((310, 540, 44, 16), (500, 600, 56, -12), (690, 540, 44, -16)):
        d.polygon(_v_tongue(cx, 260, yt, hw, wv), fill=(246, 134, 22, 175))

    # Crisp dark 'FUJIYAMA' + 'GROUP' across yellow hood
    _text_centered(d, (int(120 * SS), int(230 * SS), int(880 * SS), int(360 * SS)),
                   "FUJIYAMA", _font(int(92 * SS), "italic"), (20, 22, 28, 255))
    _text_centered(d, (int(280 * SS), int(362 * SS), int(720 * SS), int(422 * SS)),
                   "GROUP", _font(int(48 * SS), "bold"), (20, 22, 28, 255))
    # Crisp white 'VULTURE CORSA' below on red nose
    _text_centered(d, (int(220 * SS), int(530 * SS), int(780 * SS), int(610 * SS)),
                   "VULTURE CORSA", _font(int(48 * SS), "italic"), (248, 250, 252, 255),
                   stroke_width=int(3 * SS), stroke_fill=(140, 18, 16, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_flammen9_door_logo(w=620, h=220):
    """Bold stacked motorsport door graphic: 'VULTURE / APEX GT'."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    _text_centered(d, (0, int(8 * SS), W, int(118 * SS)), "VULTURE", _font(int(86 * SS), "narrow"),
                   (16, 20, 28, 255), stroke_width=int(6 * SS), stroke_fill=(252, 214, 28, 255))
    _text_centered(d, (0, int(118 * SS), W, int(208 * SS)), "APEX GT", _font(int(72 * SS), "italic"),
                   (248, 250, 252, 255), stroke_width=int(6 * SS), stroke_fill=(18, 38, 128, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_white_9(w=220, h=200):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (248, 250, 252, 255))
    d = ImageDraw.Draw(im)
    d.rectangle([4, 4, W - 4, H - 4], fill=(248, 250, 252, 255), outline=(22, 26, 34, 255), width=8)
    _text_centered(d, (8, 8, W - 8, H - 8), "9", _font(int(144 * SS), "narrow"), (18, 22, 28, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_corvettec7():
    cdir = os.path.join(AUTOS, "corvettec7")
    paint_tex = "tx_ext_body.webp"
    pos_map, nrm_map, part_map, _ = _raster_bake_car(cdir, paint_tex, size=2048)
    valid = part_map > 0
    p = pos_map[valid]
    n = nrm_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)

    # ---- LIVERY A: OMEGA #13 (BLAU / TUERKIS) ----
    COBALT = np.array([18.0, 68.0, 202.0], dtype=np.float32)
    COBALT_HI = np.array([34.0, 96.0, 228.0], dtype=np.float32)
    TURQ = np.array([30.0, 184.0, 240.0], dtype=np.float32)
    TURQ_HI = np.array([72.0, 212.0, 248.0], dtype=np.float32)
    WHITE = np.array([244.0, 248.0, 252.0], dtype=np.float32)
    DARK = np.array([20.0, 24.0, 32.0], dtype=np.float32)

    canvas = np.tile(COBALT, (2048, 2048, 1))
    # Smooth color flow: deep cobalt front (z > 0.65) -> flowing white + cyan wave on doors (-0.65..+0.65) -> bright turquoise rear (z < -0.65)
    t_y = np.clip((y - 0.15) / 0.95, 0.0, 1.0)[:, None]
    c = COBALT * (1.0 - t_y * 0.25) + COBALT_HI * (t_y * 0.25)

    # Flowing curved wave divider along sides
    wave_rear = -0.62 + 0.18 * np.sin((y - 0.45) * 3.8)
    wave_front = 0.64 + 0.18 * np.cos((y - 0.50) * 3.5)
    is_rear = z < wave_rear
    is_mid = (z >= wave_rear) & (z <= wave_front)

    c_turq = TURQ * (1.0 - t_y * 0.25) + TURQ_HI * (t_y * 0.25)
    c[is_rear] = c_turq[is_rear]
    # Sweeping white door panel with curved cyan-blue ribbon across lower door
    c[is_mid] = WHITE
    ribbon = is_mid & (np.abs(y - (0.36 + 0.16 * np.sin((z + 0.3) * 2.6))) < 0.085) & (ax > 0.65)
    c[ribbon] = (TURQ * 0.55 + COBALT * 0.45)
    # Thin cobalt sweep line at rear edge of white door panel
    edge_r = (np.abs(z - wave_rear) < 0.045) & (ax > 0.65) & (y < 0.86)
    c[edge_r] = TURQ
    # White roof!
    roof_m = (y > 0.98) & (z > -1.05) & (z < 0.35) & (ax < 0.68)
    c[roof_m] = WHITE
    # Side mirrors turquoise
    mir_m = (ax > 0.88) & (y > 0.72) & (z > -0.15) & (z < 0.28)
    c[mir_m] = TURQ
    # Rocker sills dark charcoal with white lettering
    rocker_m = (y < 0.22) & (z > -1.05) & (z < 0.95) & (ax > 0.78)
    c[rocker_m] = DARK

    # Decals for #13 (KTV ENGINEERING / VULTURE — zero Omega spam!)
    pl_13 = _plate_gtmasters_13()
    pl_omg_b = _plate_omg_engineering(fg=(18, 66, 198, 255), box_bg=(16, 48, 148, 255), box_fg=(248, 250, 252, 255))
    pl_omg_w = _plate_omg_engineering(fg=(248, 250, 254, 255), box_bg=(248, 250, 254, 255), box_fg=(18, 66, 198, 255))
    pl_roof13 = _plate_roof_13()
    pl_eu = _plate_text("VALENTI EUROPE", w=600, h=100, fg=(244, 248, 252, 255), kind="italic", size=58)
    pl_mot = _plate_text("VULTURE racing", w=460, h=96, fg=(214, 28, 34, 255), bg=(248, 250, 252, 255), kind="italic", size=44)
    pl_fran = _plate_franelli_tab(style="yellow")
    pl_rear_w = _plate_text("VULTURE", w=560, h=120, fg=(248, 250, 252, 255), kind="italic", size=88)

    # Doors (L & R): #13 forward, giant blue serif omg ENGINEERING behind!
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_13, z0=0.22, z1=0.66, y0=0.30, y1=0.72)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_omg_b, z0=-0.58, z1=0.20, y0=0.30, y1=0.74)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_eu, z0=-0.65, z1=0.55, y0=0.13, y1=0.23)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_fran, z0=1.74, z1=2.08, y0=0.16, y1=0.28)

    # Hood: giant white serif omg ENGINEERING + #13 on right front fender + OMEGA motorsport nose tab
    _blend_top_from_front(c, x, y, z, ny, pl_omg_w, x0=-0.54, x1=0.52, z_back=0.92, z_front=1.62, y_min=0.45)
    _blend_top_from_front(c, x, y, z, ny, pl_13, x0=-0.78, x1=-0.38, z_back=0.80, z_front=1.18, y_min=0.55)
    _blend_top_from_front(c, x, y, z, ny, pl_mot, x0=-0.28, x1=0.28, z_back=1.82, z_front=2.02, y_min=0.38)
    # Roof: giant blue-outlined 13
    _blend_top_from_front(c, x, y, z, ny, pl_roof13, x0=-0.42, x1=0.42, z_back=-0.76, z_front=0.06, y_min=0.98)
    # Rear deck/bumper: crisp white OMEGASIM centered cleanly between the two wing uprights!
    _blend_rear_face(c, x, y, z, nz, pl_rear_w, x0=-0.28, x1=0.28, y0=0.44, y1=0.56, z_max=-1.85)

    canvas[valid] = c
    canvas = _dilate_gutter(canvas, valid, iters=10)
    fn_13 = "corvettec7_livree_omega13.webp"
    Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(cdir, fn_13), "WEBP", quality=90, method=5
    )

    # ---- LIVERY B: OMEGA #9 (FLAMMEN) ----
    RED = np.array([232.0, 34.0, 26.0], dtype=np.float32)
    RED_HI = np.array([248.0, 56.0, 36.0], dtype=np.float32)
    YEL = np.array([252.0, 212.0, 22.0], dtype=np.float32)
    BLUE = np.array([22.0, 74.0, 216.0], dtype=np.float32)

    canvas9 = np.tile(RED, (2048, 2048, 1))
    c9 = RED * (1.0 - t_y * 0.25) + RED_HI * (t_y * 0.25)
    # Royal blue rear quarters (behind z = -0.82) & lower front corners
    c9[(z < -0.82) & (y < 0.88)] = BLUE
    # Golden-yellow roof & upper rear trunk lip (matches Rear photo 10 & Front photo 11!)
    c9[(y > 0.96) & (z > -1.25) & (z < 0.45) & (ax < 0.72)] = YEL
    c9[(z < -1.10) & (y > 0.83) & (ny > 0.30)] = YEL
    # Crimson rear fascia below yellow lip (exact Rear photo 10!)
    c9[(z < -1.78) & (y < 0.83) & (nz < -0.35)] = RED
    # Dark carbon rocker sill
    c9[rocker_m] = DARK

    # Project crisp multi-tongue curved Bezier hot-rod flames symmetrically nose->tail on BOTH sides & hood!
    pl_side_fl = _plate_c7_flames_side()
    _blend_both_sides_directional(c9, x, y, z, nx, ny, nz, pl_side_fl, z0=-1.85, z1=1.45, y0=0.16, y1=0.88, nx_min=0.30)

    pl_hood_fl = _plate_c7_flames_hood()
    _blend_top_from_front(c9, x, y, z, ny, pl_hood_fl, x0=-0.68, x1=0.68, z_back=0.68, z_front=1.96, y_min=0.40)

    # Front bumper blue corners with flame tongues & FRANELLI yellow tab
    pl_corner = Image.new("RGBA", (320, 180), (0, 0, 0, 0))
    dc = ImageDraw.Draw(pl_corner)
    dc.polygon([(0, 180), (0, 30), (140, 20), (240, 70), (160, 110), (290, 140), (320, 180)],
               fill=(22, 74, 216, 255), outline=(12, 24, 68, 255))
    dc.polygon([(20, 150), (110, 82), (200, 108), (110, 130)], fill=(236, 48, 26, 255))
    pl_corner_arr = np.asarray(pl_corner)
    _blend_both_sides_directional(c9, x, y, z, nx, ny, nz, pl_corner_arr, z0=1.62, z1=2.18, y0=0.14, y1=0.42, nx_min=0.25)
    _blend_both_sides(c9, x, y, z, nx, ny, nz, pl_fran, z0=1.74, z1=2.12, y0=0.16, y1=0.29, nx_min=0.25)

    # Door #9 white square plate + stacked 'OMEGA / APEX GT' + white/red 'APEX' rocker badge
    pl_9 = _plate_white_9()
    pl_door9 = _plate_flammen9_door_logo()
    pl_apex_r = _plate_apex_tab(style="white")
    pl_roof9 = _plate_text("GT3 ASIA CUP", w=600, h=140, fg=(22, 26, 36, 255), kind="italic", size=78)

    _blend_both_sides(c9, x, y, z, nx, ny, nz, pl_9, z0=0.22, z1=0.52, y0=0.38, y1=0.64)
    _blend_both_sides(c9, x, y, z, nx, ny, nz, pl_door9, z0=-0.62, z1=0.18, y0=0.36, y1=0.68)
    _blend_both_sides(c9, x, y, z, nx, ny, nz, pl_apex_r, z0=-0.22, z1=0.32, y0=0.14, y1=0.24)
    _blend_top_from_front(c9, x, y, z, ny, pl_roof9, x0=-0.46, x1=0.46, z_back=-0.48, z_front=0.05, y_min=0.96)
    _blend_top_from_front(c9, x, y, z, ny, _plate_text("VALENTI", w=340, h=90, fg=(248, 250, 252, 255), bg=(20, 24, 34, 255), kind="italic", size=50),
                          x0=-0.24, x1=0.24, z_back=1.88, z_front=2.06, y_min=0.36)

    canvas9[valid] = c9
    canvas9 = _dilate_gutter(canvas9, valid, iters=10)
    fn_9 = "corvettec7_livree_flammen9.webp"
    Image.fromarray(np.clip(canvas9, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(cdir, fn_9), "WEBP", quality=90, method=5
    )

    _update_auto_livree(cdir, paint_tex, [
        {"id": "omega13", "name": "KTV #13 (Blau / Türkis)", "tex": fn_13, "vorschau": "vorschau.webp"},
        {"id": "flammen9", "name": "Flammen #9 (Rot / Blau)", "tex": fn_9, "vorschau": "vorschau_flammen9.webp"},
    ])
    print(f"  [OK] corvettec7 -> {fn_13} & {fn_9}", flush=True)


# ---------------------------------------------------------------------------
# 3. VEKTOR R8 GT3 (audir8lms) — VEKTOR SPORT #6 (BLAU / WEISS)
# ---------------------------------------------------------------------------

def _plate_supergt_6(w=340, h=380):
    """Super GT #6 yellow numberplate (SUPER GT top / big bold '6' / white bottom 'vektor-gt.jp')."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (250, 206, 18, 255))
    d = ImageDraw.Draw(im)
    d.rectangle([4, 4, W - 4, H - 4], fill=(250, 206, 18, 255), outline=(22, 24, 30, 255), width=8)
    d.rectangle([10, 10, W - 10, int(68 * SS)], fill=(232, 140, 14, 255))
    _text_centered(d, (10, 10, W - 10, int(68 * SS)), "SUPER GT", _font(int(36 * SS), "bold"), (248, 250, 252, 255))
    d.rectangle([10, H - int(96 * SS), W - 10, H - 10], fill=(248, 250, 252, 255))
    _text_centered(d, (10, H - int(96 * SS), W - 10, H - 10), "vektor-gt.jp", _font(int(34 * SS), "bold"), (18, 86, 178, 255))
    _text_centered(d, (10, int(72 * SS), W - 10, H - int(98 * SS)), "6", _font(int(190 * SS), "bold"), (18, 20, 26, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_omega_sport_red(w=860, h=190):
    """Signature crimson slanted parallelogram + bold crimson 'Vektor Sport' (exact #6 Super GT visual weight!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Bold crimson slanted parallelogram on left
    d.polygon([(int(18 * SS), int(152 * SS)), (int(62 * SS), int(38 * SS)),
               (int(150 * SS), int(38 * SS)), (int(106 * SS), int(152 * SS))],
              fill=(218, 24, 34, 255))
    _text_centered(d, (int(164 * SS), int(14 * SS), W - int(12 * SS), H - int(14 * SS)),
                   "Vektor Sport", _font(int(100 * SS), "bold"), (218, 24, 34, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_audir8lms():
    cdir = os.path.join(AUTOS, "audir8lms")
    paint_tex = "tx_ext_car_paint_0.webp"
    pos_map, nrm_map, part_map, _ = _raster_bake_car(cdir, paint_tex, size=2048)
    valid = part_map > 0
    p = pos_map[valid]
    n = nrm_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)

    AZURE = np.array([22.0, 142.0, 224.0], dtype=np.float32)
    AZURE_HI = np.array([56.0, 178.0, 244.0], dtype=np.float32)
    AZURE_DK = np.array([12.0, 102.0, 186.0], dtype=np.float32)
    WHITE = np.array([244.0, 247.0, 250.0], dtype=np.float32)
    CARBON = np.array([18.0, 20.0, 24.0], dtype=np.float32)
    CRIMSON = np.array([218.0, 24.0, 34.0], dtype=np.float32)

    canvas = np.tile(AZURE, (2048, 2048, 1))

    # Crisp low-poly faceted cerulean blue geometry across lower body & hood (exact #6 Super GT pattern!)
    f1 = np.floor(z * 2.1 + y * 1.4).astype(np.int32)
    f2 = np.floor(z * 1.5 - y * 2.2 + ax * 1.3).astype(np.int32)
    facet = (f1 + f2) % 3
    c = np.where((facet == 0)[:, None], AZURE, np.where((facet == 1)[:, None], AZURE_HI, AZURE_DK)).astype(np.float32)

    # Pearl white upper body belt: roof, upper A/C pillars, upper rear quarter deck & upper door sash!
    belt_y = 0.68 + np.clip((-z - 0.15) * 0.08, -0.05, 0.14)
    upper_white = (y > belt_y) & (z < 1.15) & (z > -1.78)
    # Front bumper white horseshoe surround around grille & outer hood shoulder flares (matches front view of Photo 5!)
    front_white = (z > 1.78) & (y < 0.50) & (ax < 0.80) & (ax > 0.36)
    fender_top_w = (z > 0.85) & (z < 1.72) & (ax > 0.62) & (y > 0.56)
    c[upper_white | front_white | fender_top_w] = WHITE

    # Crimson-red windshield sunstrip (GEO_F_glass_SUB1_EXT_Car_Paint_0 sits at y>0.96, z in [0.50..0.76])
    sunstrip = (z > 0.48) & (z < 0.84) & (y > 0.94) & (ax < 0.66)
    c[sunstrip] = CRIMSON

    # Satin carbon lower side rockers & front splitter skirt
    rocker = (y < 0.22) & (z > -1.25) & (z < 1.25)
    c[rocker] = _carbon_weave(x[rocker], z[rocker], CARBON)

    # Decals — 100% trademark-free (Vektor Sport / zalder / APEX / FRANELLI)!
    pl_6 = _plate_supergt_6()
    pl_os = _plate_omega_sport_red()
    pl_os_rear = _plate_omega_sport_red(w=520, h=110)
    pl_web_w = _plate_text("zalder", w=520, h=120, fg=(248, 250, 254, 255), kind="italic", size=92)
    pl_apex = _plate_apex_tab(style="red")
    pl_fran = _plate_franelli_tab(style="black_red")
    pl_gt_tag = _plate_text("SUPER GT", w=420, h=100, fg=(20, 24, 34, 255), kind="bold", size=64)
    pl_sun = _plate_text("VEKTOR SPORT", w=600, h=110, fg=(20, 22, 26, 255), kind="bold", size=64)

    # Doors (L & R): Yellow #6 forward, bold crimson parallelogram + 'Omega Sport' across door, white 'omegasim' below,
    # red APEX behind fuel cap on white rear-quarter sash, black/red FRANELLI on lower rocker!
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_6, z0=0.42, z1=0.84, y0=0.28, y1=0.66)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_os, z0=-0.76, z1=0.38, y0=0.38, y1=0.64)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_web_w, z0=-0.52, z1=0.05, y0=0.25, y1=0.38)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_apex, z0=-1.46, z1=-1.04, y0=0.72, y1=0.84)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_gt_tag, z0=-0.88, z1=-0.38, y0=0.82, y1=0.94)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_fran, z0=-0.88, z1=-0.18, y0=0.12, y1=0.23)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_apex, z0=1.68, z1=2.04, y0=0.32, y1=0.45)

    # Hood (readable from front!): red APEX bar behind vents, crisp white 'omegasim' on smooth blue nose, #6 on right shoulder!
    _blend_top_from_front(c, x, y, z, ny, pl_apex, x0=-0.34, x1=0.34, z_back=1.18, z_front=1.40, y_min=0.58)
    _blend_top_from_front(c, x, y, z, ny, pl_web_w, x0=-0.42, x1=0.42, z_back=1.74, z_front=2.02, y_min=0.40)
    _blend_top_from_front(c, x, y, z, ny, pl_6, x0=-0.76, x1=-0.42, z_back=1.18, z_front=1.54, y_min=0.54)
    _blend_top_from_front(c, x, y, z, ny, pl_sun, x0=-0.46, x1=0.46, z_back=0.54, z_front=0.74, y_min=0.95)
    # Rear bumper: crimson 'Omega Sport' flanked by black/red FRANELLI
    _blend_rear_face(c, x, y, z, nz, pl_os_rear, x0=-0.36, x1=0.36, y0=0.22, y1=0.38, z_max=-1.85)

    canvas[valid] = c
    canvas = _dilate_gutter(canvas, valid, iters=10)
    fn_6 = "audir8lms_livree_omega6.webp"
    Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(cdir, fn_6), "WEBP", quality=90, method=5
    )
    _update_auto_livree(cdir, paint_tex, [
        {"id": "omega6", "name": "Vektor Sport #6 (Blau / Weiß)", "tex": fn_6, "vorschau": "vorschau.webp"}
    ])
    print(f"  [OK] audir8lms -> {fn_6}", flush=True)


# ---------------------------------------------------------------------------
# 4. TORERO V10 GT3 (huracangt3) — RENZETTI #786 (NEONGELB / CARBON)
# ---------------------------------------------------------------------------

def _plate_n24_786(w=360, h=380):
    """N24h #786 door/hood plate: blue/yellow 'APEX OIL' top, tall black '786', emerald 'SOLANGOL' bottom."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (248, 250, 252, 255))
    d = ImageDraw.Draw(im)
    d.rectangle([4, 4, W - 4, H - 4], fill=(248, 250, 252, 255), outline=(18, 22, 28, 255), width=8)
    # Top blue band with acid-yellow text
    d.rectangle([10, 10, W - 10, int(74 * SS)], fill=(20, 48, 124, 255))
    _text_centered(d, (10, 10, W - 10, int(74 * SS)), "APEX OIL", _font(int(42 * SS), "italic"), (246, 228, 34, 255))
    # Bottom emerald green band with white SOLANGOL
    d.rectangle([10, H - int(84 * SS), W - 10, H - 10], fill=(16, 148, 78, 255))
    _text_centered(d, (10, H - int(84 * SS), W - 10, H - 10), "SOLANGOL", _font(int(40 * SS), "bold"), (248, 250, 252, 255))
    # Big condensed 786
    _text_centered(d, (10, int(76 * SS), W - 10, H - int(88 * SS)), "786", _font(int(172 * SS), "narrow"), (16, 20, 26, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_huracangt3():
    cdir = os.path.join(AUTOS, "huracangt3")
    paint_tex = "tx_body.webp"
    pos_map, nrm_map, part_map, _ = _raster_bake_car(cdir, paint_tex, size=2048)
    valid = part_map > 0
    p = pos_map[valid]
    n = nrm_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)

    # Signature fluorescent acid-yellow / neon chartreuse (#E4F614 from all 4 #786 reference photos!)
    ACID = np.array([228.0, 246.0, 20.0], dtype=np.float32)
    ACID_HI = np.array([242.0, 255.0, 46.0], dtype=np.float32)
    ACID_DK = np.array([196.0, 214.0, 12.0], dtype=np.float32)
    CARBON = np.array([18.0, 20.0, 24.0], dtype=np.float32)
    BLACK = np.array([14.0, 16.0, 18.0], dtype=np.float32)
    RED = np.array([218.0, 28.0, 34.0], dtype=np.float32)

    canvas = np.tile(ACID, (2048, 2048, 1))
    t_y = np.clip((y - 0.14) / 0.90, 0.0, 1.0)[:, None]
    c = ACID_DK * (1.0 - t_y * 0.45) + ACID_HI * (t_y * 0.55)
    c = c * 0.35 + ACID * 0.65

    # Satin exposed carbon zones (exact #786 photos!):
    # 1. Roof & engine louver cover spine
    roof_c = (y > 0.94) & (z < 0.55) & (z > -0.58) & (ax < 0.62)
    engine_c = (z <= -0.58) & (z > -1.96) & (ax < 0.54) & (y > 0.72)
    # 2. Front splitter, lower rockers, rear diffuser & front grille
    splitter_c = (y < 0.19) & (z > 1.55)
    grille_c = (z > 1.92) & (y < 0.34) & (ax < 0.64)
    rocker_c = (y < 0.21) & (z > -1.25) & (z < 1.25)
    diffuser_c = (y < 0.46) & (z < -1.85)
    # 3. Rear wing blade & uprights (Object_41 at z < -1.88, y > 0.92), leaving outer endplates acid-yellow!
    wing_blade = (z < -1.86) & (y > 0.92) & (ax < 0.86)
    wing_endplate = (z < -1.86) & (y > 0.92) & (ax >= 0.86)
    # 4. Twin black hood air-extraction vents (kept clear of nose lettering at z > 1.48!)
    hood_vents = (z > 0.88) & (z < 1.44) & (ax > 0.14) & (ax < 0.44) & (y > 0.54) & (ny > 0.25)
    # 5. Side air-intake dark triangular scoop behind door
    side_scoop = (z > -0.78) & (z < -0.44) & (y > 0.20) & (y < 0.56) & (ax > 0.80)

    carb_mask = roof_c | engine_c | splitter_c | grille_c | rocker_c | diffuser_c | wing_blade | hood_vents | side_scoop
    c[carb_mask] = _carbon_weave(x[carb_mask], z[carb_mask], CARBON, amp=3.2)
    c[wing_endplate] = ACID

    # Thin red stripe separating carbon roof & carbon engine cover (exact Photo 0!)
    c[(z > -0.66) & (z < -0.52) & (ax < 0.56) & (y > 0.94)] = RED

    # Crisp thin matte-black geometric trim lines along doors & front bumper crease (iconic #786 detail!)
    line_door_top = (ax > 0.72) & (z > -0.55) & (z < 0.72) & (np.abs(y - 0.68) < 0.015)
    line_door_bot = (ax > 0.76) & (z > -0.62) & (z < 0.62) & (np.abs(y - (0.24 + (0.62 - z) * 0.06)) < 0.014)
    line_front = (z > 1.38) & (z < 2.05) & (ax > 0.40) & (np.abs(y - (0.20 + (2.05 - z) * 0.26)) < 0.014)
    c[line_door_top | line_door_bot | line_front] = BLACK

    # Decals — 100% trademark-free & unique sponsor identity (RENZETTI / TEAM TORERO / VTRONIX 360°)!
    pl_786 = _plate_n24_786()
    pl_omega_blk = _plate_text("RENZETTI", w=740, h=140, fg=(14, 16, 20, 255), kind="clean", size=92)
    pl_omega_yel = _plate_text("R E N Z E T T I", w=880, h=150, fg=(232, 250, 24, 255), kind="clean", size=86)
    pl_786_out = _plate_text("786", w=360, h=190, fg=(22, 24, 28, 255), kind="italic", size=144,
                             stroke=7, stroke_fill=(232, 250, 24, 255))
    pl_roof_team = _plate_text("TEAM TORERO", w=640, h=150, fg=(22, 24, 28, 255), kind="italic", size=80,
                               stroke=5, stroke_fill=(232, 250, 24, 255))
    pl_roof_web = _plate_text("renzetti-gt.de", w=520, h=86, fg=(238, 244, 248, 255), kind="bold", size=48)
    pl_apex = _plate_apex_tab(style="white")
    pl_fran = _plate_franelli_tab(style="clean")
    pl_nose_tag = _plate_text("VTRONIX 360°", w=580, h=110, fg=(16, 18, 22, 255), kind="italic", size=64)
    pl_om_blk = _plate_endplate_mark("R", fg=(14, 16, 20, 255))

    # Doors (L & R): #786 forward, sleek matte-black 'RENZETTI' cleanly inside yellow door (clear of side intake!), cyan FRANELLI over front arch,
    # white/black APEX/// on front fender corner!
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_786, z0=0.22, z1=0.66, y0=0.26, y1=0.64)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_omega_blk, z0=-0.42, z1=0.19, y0=0.36, y1=0.55)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_fran, z0=0.92, z1=1.42, y0=0.62, y1=0.74)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_apex, z0=1.52, z1=1.88, y0=0.36, y1=0.49)

    # Hood: #786 cleanly on right hood flank + ONE bold unobstructed 'OMEGASIM 360°' on smooth yellow nose (exact #786 photo!)
    _blend_top_from_front(c, x, y, z, ny, pl_786, x0=-0.74, x1=-0.36, z_back=1.16, z_front=1.56, y_min=0.46)
    _blend_top_from_front(c, x, y, z, ny, pl_nose_tag, x0=-0.46, x1=0.46, z_back=1.78, z_front=1.99, y_min=0.24)

    # Roof & Engine Cover: TEAM OMEGA + omegasim.de on carbon roof, yellow-outlined 786 on engine cover!
    _blend_top_from_front(c, x, y, z, ny, pl_roof_web, x0=-0.38, x1=0.38, z_back=0.14, z_front=0.36, y_min=0.95)
    _blend_top_from_front(c, x, y, z, ny, pl_roof_team, x0=-0.44, x1=0.44, z_back=-0.42, z_front=0.06, y_min=0.95)
    _blend_top_from_rear(c, x, y, z, ny, pl_786_out, x0=-0.28, x1=0.28, z_back=-1.10, z_front=-0.68, y_min=0.88)

    # Rear Wing top: huge electric-yellow 'O M E G A' + black Ω on acid-yellow endplates!
    _blend_top_from_rear(c, x, y, z, ny, pl_omega_yel, x0=-0.78, x1=0.78, z_back=-2.26, z_front=-1.92, y_min=0.98)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_om_blk, z0=-2.26, z1=-1.92, y0=0.94, y1=1.12)

    # Rear tail panel: crisp black OMEGA & APEX/// above diffuser
    _blend_rear_face(c, x, y, z, nz, pl_omega_blk, x0=-0.42, x1=0.42, y0=0.56, y1=0.70, z_max=-1.85)
    _blend_rear_face(c, x, y, z, nz, pl_apex, x0=0.14, x1=0.44, y0=0.34, y1=0.46, z_max=-1.85)
    _blend_rear_face(c, x, y, z, nz, pl_apex, x0=-0.44, x1=-0.14, y0=0.34, y1=0.46, z_max=-1.85)

    canvas[valid] = c
    canvas = _dilate_gutter(canvas, valid, iters=10)
    fn_786 = "huracangt3_livree_omega786.webp"
    Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(cdir, fn_786), "WEBP", quality=90, method=5
    )
    _update_auto_livree(cdir, paint_tex, [
        {"id": "omega786", "name": "Renzetti #786 (Neongelb / Carbon)", "tex": fn_786, "vorschau": "vorschau.webp"}
    ])
    print(f"  [OK] huracangt3 -> {fn_786}", flush=True)


# ---------------------------------------------------------------------------
# 5. 1989 LAMBORGHINI COUNTACH — 3 CLEAN ICONIC FACTORY PAINTS
# ---------------------------------------------------------------------------

def build_countach89():
    cdir = os.path.join(AUTOS, "countach89")
    paint_tex = "tx_bodymetal.webp"
    paints = [
        ("rosso", "Rosso Siviglia (Rot)", (206, 22, 20), "vorschau.webp"),
        ("bianco", "Bianco Polo (Weiß)", (236, 240, 246), "vorschau_bianco.webp"),
        ("giallo", "Giallo Fly (Gelb)", (244, 198, 18), "vorschau_giallo.webp"),
    ]
    liv_list = []
    for lid, lname, rgb, vfn in paints:
        fn = f"countach89_livree_{lid}.webp"
        # Clean 512x512 factory lacquer texture with ultra-subtle micro-grain
        rng = np.random.default_rng(42)
        arr = np.tile(np.array(rgb, dtype=np.float32), (512, 512, 1))
        arr += rng.uniform(-1.5, 1.5, size=(512, 512, 1))
        Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").save(
            os.path.join(cdir, fn), "WEBP", quality=92, method=5
        )
        liv_list.append({"id": lid, "name": lname, "tex": fn, "vorschau": vfn})
    _update_auto_livree(cdir, paint_tex, liv_list)
    print("  [OK] countach89 -> rosso, bianco, giallo", flush=True)


def main():
    print("Building OmegaSim v2.1.18 trademark-free 2048x2048 liveries...", flush=True)
    build_vantagegte()
    build_corvettec7()
    build_audir8lms()
    build_huracangt3()
    build_countach89()
    print("LIVERIES_V2118_DONE", flush=True)


if __name__ == "__main__":
    main()
