#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Authentic 2005/06 Corvette Racing #3 Velocity Yellow Compuware C6.R livery generator.

Generates:
  - img/autos/corvettec6r/c6r_livree_compuware.webp  (2048x2048, supersampled from 4096x4096)
  - img/autos/corvettec6r/c6r_wheel_silber.webp      (512x512 bright metallic silver alloy wheel)

Uses 3D-space per-part triangle rasterization into UV space + right-handed anti-mirroring
proj_decal() projection (OmegaSim coords: +X = Left, +Y = Up, +Z = Front).

Usage:
    python -B tools/corvettec6r_livree.py
"""
import math
import os
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
ORD = os.path.join(REPO, "img", "autos", "corvettec6r")

if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt  # noqa: E402
from mustang_livree import auffuellen  # noqa: E402

N = 2048
UEBER = 2
G = N * UEBER  # 4096x4096 supersampled canvas

# Deep, vivid, richly saturated Corvette Racing Velocity Yellow (tuned to stay pure saturated
# golden-yellow under Blender AgX clearcoat AND vibrant in WebGL sRGB!)
VELOCITY_YELLOW = np.array([236.0, 206.0, 0.0], dtype=np.float32)
CARBON_BASE = np.array([17.0, 19.0, 22.0], dtype=np.float32)
CARBON_DARK = np.array([12.0, 13.0, 16.0], dtype=np.float32)
MATTE_BLACK = np.array([14.0, 15.0, 18.0], dtype=np.float32)
EXHAUST_METAL = np.array([58.0, 61.0, 68.0], dtype=np.float32)

# Brand / decal colors (RGBA — deepened slightly so AgX renders rich punchy motorsport inks)
COL_NAVY = (8, 16, 40, 255)
COL_BLACK = (6, 8, 12, 255)
COL_WHITE = (246, 248, 250, 255)
COL_YELLOW_DECAL = (244, 214, 4, 255)
COL_GREEN_3 = (0, 112, 48, 255)
COL_MOBIL_BLUE = (0, 72, 164, 255)
COL_MOBIL_RED = (212, 20, 30, 255)
COL_FLAG_RED = (182, 20, 34, 255)
COL_FLAG_BLUE = (14, 36, 98, 255)
COL_SUNOCO_BLUE = (8, 48, 132, 255)
COL_SUNOCO_YELLOW = (250, 204, 10, 255)
COL_GOLD = (220, 162, 24, 255)

FONTS_DIR = r"C:\Windows\Fonts"


def load_font(names, size):
    if isinstance(names, str):
        names = [names]
    for nm in names:
        p = os.path.join(FONTS_DIR, nm)
        if os.path.isfile(p):
            return ImageFont.truetype(p, int(max(8, round(size))))
    return ImageFont.load_default()


# ---------------------------------------------------------------------------
# Mesh loading & 4096x4096 UV rasterization
# ---------------------------------------------------------------------------
def load_ext_parts():
    meta, verts, idx_all = bin_kompakt.lesen(
        os.path.join(ORD, "auto.json"), os.path.join(ORD, "auto.bin")
    )
    parts = {}
    for t in meta["teile"]:
        if t.get("tex") != "tx_vehicle_exterior_mm_ext.webp":
            continue
        e0, i0, ni = t["ecke0"], t["index0"], t["indizes"]
        idx = idx_all[i0 : i0 + ni].astype(np.int64) + e0
        parts[t["name"]] = verts[idx].reshape(-1, 3, 8).copy()
    return parts


def rasterize_parts(parts, size):
    pos = np.zeros((size, size, 3), np.float32)
    nrm = np.zeros((size, size, 3), np.float32)
    part_id = np.full((size, size), -1, np.int16)
    mask = np.zeros((size, size), bool)

    order = [
        "LOD_A_INTERIOR_mm_ext",
        "LOD_A_EXHAUST_mm_ext",
        "LOD_A_BOOT_mm_ext",
        "LOD_A_FRONTBUMPER_mm_ext",
        "LOD_A_REARBUMPER_mm_ext",
        "LOD_A_HOOD_mm_ext",
        "LOD_A_BODY_mm_ext",
        "LOD_A_DOOR_LEFT_mm_ext",
        "LOD_A_DOOR_RIGHT_mm_ext",
        "LOD_A_MIRROR_LEFT_mm_ext",
    ]
    pid_map = {name: i for i, name in enumerate(order)}

    for name in order:
        tris = parts.get(name)
        if tris is None:
            continue
        pid = pid_map[name]
        for tri in tris:
            px = tri[:, 6] * size - 0.5
            py = tri[:, 7] * size - 0.5
            x0 = max(0, int(np.floor(px.min())) - 1)
            x1 = min(size - 1, int(np.ceil(px.max())) + 1)
            y0 = max(0, int(np.floor(py.min())) - 1)
            y1 = min(size - 1, int(np.ceil(py.max())) + 1)
            if x1 < x0 or y1 < y0:
                continue
            (ax, bx, cx), (ay, by, cy) = px, py
            den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(den) < 1e-12:
                continue
            xs = np.arange(x0, x1 + 1, dtype=np.float64)[None, :]
            ys = np.arange(y0, y1 + 1, dtype=np.float64)[:, None]
            inv_den = 1.0 / den
            l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) * inv_den
            l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) * inv_den
            l3 = 1.0 - l1 - l2
            rand = -0.55 / max(1.0, abs(den) ** 0.5)
            inn = (l1 >= rand) & (l2 >= rand) & (l3 >= rand)
            if not inn.any():
                continue
            iy, ix = np.nonzero(inn)
            yy = iy + y0
            xx = ix + x0
            w0 = l1[iy, ix]
            w1 = l2[iy, ix]
            w2 = l3[iy, ix]
            pos[yy, xx] = (
                w0[:, None] * tri[0, 0:3]
                + w1[:, None] * tri[1, 0:3]
                + w2[:, None] * tri[2, 0:3]
            )
            q = (
                w0[:, None] * tri[0, 3:6]
                + w1[:, None] * tri[1, 3:6]
                + w2[:, None] * tri[2, 3:6]
            )
            qn = np.linalg.norm(q, axis=1, keepdims=True)
            nrm[yy, xx] = q / np.maximum(qn, 1e-9)
            part_id[yy, xx] = pid
            mask[yy, xx] = True
    return pos, nrm, part_id, mask, pid_map


def connected_island_mask(binary_mask, seed_u, seed_v):
    """Exact connected UV island flood-fill seeded at (seed_u, seed_v)."""
    H, W = binary_mask.shape
    sx = int(round(seed_u * W))
    sy = int(round(seed_v * H))
    if not binary_mask[sy, sx]:
        found = False
        for rad in range(1, 40):
            for dy in range(-rad, rad + 1):
                for dx in range(-rad, rad + 1):
                    yy, xx = sy + dy, sx + dx
                    if 0 <= yy < H and 0 <= xx < W and binary_mask[yy, xx]:
                        sy, sx = yy, xx
                        found = True
                        break
                if found:
                    break
            if found:
                break
        if not found:
            return np.zeros_like(binary_mask)

    out = np.zeros_like(binary_mask)
    out[sy, sx] = True
    q = deque([(sy, sx)])
    while q:
        y, x = q.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < H and 0 <= nx < W and binary_mask[ny, nx] and not out[ny, nx]:
                out[ny, nx] = True
                q.append((ny, nx))
    return out


# ---------------------------------------------------------------------------
# Right-handed anti-mirroring 3D decal projection (bilinearly filtered)
# ---------------------------------------------------------------------------
def proj_decal(
    rgb,
    pos,
    nrm,
    base_mask,
    decal_rgba,
    center_3d,
    right_3d,
    down_3d,
    n_dir,
    w_m,
    h_m,
    min_ndot=0.35,
    max_depth=0.28,
    region_mask=None,
):
    """Project an RGBA PIL Image onto the 3D surface in UV space without mirroring.

    Invariant: dot(cross(down_3d, right_3d), n_dir) > 0.5 ensures right-handed
    outward-facing orientation so text is NEVER mirrored on any panel!
    """
    r = np.asarray(right_3d, dtype=np.float64)
    r /= np.linalg.norm(r)
    d = np.asarray(down_3d, dtype=np.float64)
    d /= np.linalg.norm(d)
    n = np.asarray(n_dir, dtype=np.float64)
    n /= np.linalg.norm(n)
    handed = float(np.dot(np.cross(d, r), n))
    assert handed > 0.5, f"Non-right-handed decal basis! dot(cross(d,r),n) = {handed:.4f}"

    c = np.asarray(center_3d, dtype=np.float32)
    r32 = r.astype(np.float32)
    d32 = d.astype(np.float32)
    n32 = n.astype(np.float32)

    m = base_mask if region_mask is None else (base_mask & region_mask)
    if not m.any():
        return

    yy, xx = np.nonzero(m)
    P = pos[yy, xx]
    N_v = nrm[yy, xx]

    ndot = N_v[:, 0] * n32[0] + N_v[:, 1] * n32[1] + N_v[:, 2] * n32[2]
    ok = ndot >= min_ndot
    if not ok.any():
        return
    yy, xx, P = yy[ok], xx[ok], P[ok]

    rel = P - c
    if max_depth is not None:
        dep = np.abs(rel[:, 0] * n32[0] + rel[:, 1] * n32[1] + rel[:, 2] * n32[2])
        ok2 = dep <= max_depth
        if not ok2.any():
            return
        yy, xx, rel = yy[ok2], xx[ok2], rel[ok2]

    u = (rel[:, 0] * r32[0] + rel[:, 1] * r32[1] + rel[:, 2] * r32[2]) / w_m + 0.5
    v = (rel[:, 0] * d32[0] + rel[:, 1] * d32[1] + rel[:, 2] * d32[2]) / h_m + 0.5
    in_b = (u >= 0.0) & (u <= 1.0) & (v >= 0.0) & (v <= 1.0)
    if not in_b.any():
        return
    yy, xx, u, v = yy[in_b], xx[in_b], u[in_b], v[in_b]

    arr = np.asarray(decal_rgba.convert("RGBA"), dtype=np.float32)
    dh, dw = arr.shape[:2]
    fx = np.clip(u * (dw - 1), 0.0, dw - 1.0001)
    fy = np.clip(v * (dh - 1), 0.0, dh - 1.0001)
    x0 = fx.astype(np.int32)
    y0 = fy.astype(np.int32)
    x1 = np.minimum(x0 + 1, dw - 1)
    y1 = np.minimum(y0 + 1, dh - 1)
    wx = (fx - x0)[:, None]
    wy = (fy - y0)[:, None]

    c00 = arr[y0, x0]
    c10 = arr[y0, x1]
    c01 = arr[y1, x0]
    c11 = arr[y1, x1]
    samp = (
        c00 * (1.0 - wx) * (1.0 - wy)
        + c10 * wx * (1.0 - wy)
        + c01 * (1.0 - wx) * wy
        + c11 * wx * wy
    )
    a = samp[:, 3:4] / 255.0
    nz = a[:, 0] > 1e-3
    if not nz.any():
        return
    yy, xx, samp, a = yy[nz], xx[nz], samp[nz], a[nz]
    rgb[yy, xx] = rgb[yy, xx] * (1.0 - a) + samp[:, :3] * a


# ---------------------------------------------------------------------------
# High-resolution vector/PIL decal generators
# ---------------------------------------------------------------------------
def make_compuware(w=1900, h=330, outline_scale=0.92):
    """Authentic Corvette Racing Compuware bold dark-navy serif wordmark with crisp white keyline."""
    tmp = Image.new("RGBA", (int(w * 1.18), h), (0, 0, 0, 0))
    font = load_font(["georgiab.ttf", "timesbd.ttf", "cambriab.ttf"], h * 0.74)
    cx, cy = tmp.width // 2, int(h * 0.52)
    sw_white = max(5, int(round(h * 0.048 * outline_scale)))
    sw_dark = max(2, int(round(h * 0.012 * outline_scale)))
    d = ImageDraw.Draw(tmp)
    d.text((cx, cy), "COMPUWARE", font=font, fill=COL_NAVY, anchor="mm",
           stroke_width=sw_white + sw_dark, stroke_fill=(14, 18, 32, 165))
    d.text((cx, cy), "COMPUWARE", font=font, fill=COL_NAVY, anchor="mm",
           stroke_width=sw_white, stroke_fill=COL_WHITE)
    d.text((cx, cy), "COMPUWARE", font=font, fill=COL_NAVY, anchor="mm",
           stroke_width=max(2, int(round(h * 0.014))), stroke_fill=COL_NAVY)
    return tmp.resize((w, h), Image.LANCZOS)


def make_number_plate_3(size=640, border_col=(180, 186, 196, 255), pad_frac=0.04):
    """White rounded-square Corvette Racing #3 number plate with bold emerald-green 3."""
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = int(size * pad_frac)
    r = int(size * 0.085)
    bw = max(3, int(size * 0.014))
    d.rounded_rectangle([p, p, size - p, size - p], radius=r, fill=COL_WHITE, outline=border_col, width=bw)

    num_im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    font = load_font(["arialbd.ttf", "segoeuib.ttf", "ariblk.ttf"], size * 0.80)
    nd = ImageDraw.Draw(num_im)
    nd.text((size // 2, int(size * 0.51)), "3", font=font, fill=COL_GREEN_3, anchor="mm",
            stroke_width=max(2, int(size * 0.020)), stroke_fill=COL_GREEN_3)
    c_w = int(size * 0.80)
    num_c = num_im.resize((c_w, size), Image.LANCZOS)
    im.alpha_composite(num_c, ((size - c_w) // 2, 0))
    return im


def make_mobil1(w=960, h=260, with_white_outline=True):
    """Authentic Mobil 1 logo: blue Mobil with red 'o', white '1' inside dark box."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    font_m = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.66)
    font_1 = load_font(["arialbd.ttf", "ariblk.ttf"], h * 0.68)

    letters = ["M", "o", "b", "i", "l"]
    cols = [COL_MOBIL_BLUE, COL_MOBIL_RED, COL_MOBIL_BLUE, COL_MOBIL_BLUE, COL_MOBIL_BLUE]
    advs = [d.textlength(ch, font=font_m) for ch in letters]
    kern = -h * 0.012
    mobil_w = sum(advs) + kern * (len(letters) - 1)
    box_w = h * 0.56
    box_h = h * 0.72
    gap = h * 0.14
    total_w = mobil_w + gap + box_w
    x0 = (w - total_w) * 0.5
    cy = h * 0.52

    sw = max(4, int(h * 0.050)) if with_white_outline else 0

    if with_white_outline:
        cx = x0
        for ch, adv in zip(letters, advs):
            d.text((cx + adv * 0.5, cy), ch, font=font_m, fill=COL_WHITE, anchor="mm",
                   stroke_width=sw, stroke_fill=COL_WHITE)
            cx += adv + kern
        bx0 = x0 + mobil_w + gap
        by0 = (h - box_h) * 0.5
        d.rounded_rectangle(
            [bx0 - sw * 0.55, by0 - sw * 0.55, bx0 + box_w + sw * 0.55, by0 + box_h + sw * 0.55],
            radius=int(h * 0.08),
            fill=COL_WHITE,
        )

    cx = x0
    for ch, col, adv in zip(letters, cols, advs):
        d.text((cx + adv * 0.5, cy), ch, font=font_m, fill=col, anchor="mm",
               stroke_width=max(2, int(h * 0.014)), stroke_fill=col)
        cx += adv + kern

    bx0 = x0 + mobil_w + gap
    by0 = (h - box_h) * 0.5
    d.rounded_rectangle([bx0, by0, bx0 + box_w, by0 + box_h], radius=int(h * 0.06), fill=COL_BLACK)
    d.text((bx0 + box_w * 0.50, cy), "1", font=font_1, fill=COL_WHITE, anchor="mm")
    return im


def make_us_flag(w=520, h=300, border=True):
    """Crisp high-resolution 50-star US flag."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = int(h * 0.03) if border else 0
    fw, fh = w - 2 * pad, h - 2 * pad
    if border:
        d.rectangle([0, 0, w - 1, h - 1], fill=(235, 238, 242, 255))
    sh = fh / 13.0
    for i in range(13):
        col = COL_FLAG_RED if (i % 2 == 0) else COL_WHITE
        y0 = pad + int(round(i * sh))
        y1 = pad + int(round((i + 1) * sh))
        d.rectangle([pad, y0, pad + fw, y1], fill=col)
    cw = int(round(fw * 0.42))
    ch = int(round(sh * 7))
    d.rectangle([pad, pad, pad + cw, pad + ch], fill=COL_FLAG_BLUE)
    for row in range(9):
        cnt = 6 if (row % 2 == 0) else 5
        sy = pad + ch * (row + 0.85) / 9.7
        for col_i in range(cnt):
            sx = pad + cw * ((col_i + 0.5) / 6.0 if cnt == 6 else (col_i + 1.0) / 6.0)
            rad = max(2.2, ch * 0.038)
            d.ellipse([sx - rad, sy - rad, sx + rad, sy + rad], fill=COL_WHITE)
    if border:
        d.rectangle([0, 0, w - 1, h - 1], outline=(40, 46, 56, 220), width=max(2, int(h * 0.016)))
    return im


def make_canada_flag(w=520, h=300):
    """Crisp Canadian flag with 11-point red maple leaf."""
    im = Image.new("RGBA", (w, h), COL_WHITE)
    d = ImageDraw.Draw(im)
    red = (198, 20, 32, 255)
    bw = int(w * 0.25)
    d.rectangle([0, 0, bw, h], fill=red)
    d.rectangle([w - bw, 0, w, h], fill=red)
    cx, cy = w * 0.5, h * 0.52
    s = h * 0.36
    leaf = [
        (0.0, -1.00), (0.14, -0.62), (0.34, -0.70), (0.28, -0.28),
        (0.68, -0.42), (0.58, -0.18), (0.86, -0.04), (0.56, 0.22),
        (0.62, 0.36), (0.12, 0.28), (0.06, 0.84), (-0.06, 0.84),
        (-0.12, 0.28), (-0.62, 0.36), (-0.56, 0.22), (-0.86, -0.04),
        (-0.58, -0.18), (-0.68, -0.42), (-0.28, -0.28), (-0.34, -0.70),
        (-0.14, -0.62),
    ]
    pts = [(cx + px * s, cy + py * s) for px, py in leaf]
    d.polygon(pts, fill=red)
    d.rectangle([0, 0, w - 1, h - 1], outline=(40, 46, 56, 200), width=max(2, int(h * 0.02)))
    return im


def make_gts_badge(w=480, h=290, style="door"):
    """ALMS/Le Mans GTS class badge matching reference photos 0 & 1."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = int(h * 0.05)
    r = int(h * 0.10)
    d.rounded_rectangle(
        [p, p, w - p, h - p],
        radius=r,
        fill=(244, 246, 248, 255),
        outline=COL_GREEN_3 if style == "rear" else (24, 30, 38, 255),
        width=max(6, int(h * 0.045)),
    )
    d.rectangle([p + 12, p + 12, w - p - 12, p + int(h * 0.14)], fill=COL_GREEN_3)
    d.rectangle([p + 12, h - p - int(h * 0.14), w - p - 12, h - p - 12], fill=COL_GREEN_3)
    font = load_font(["impact.ttf", "ariblk.ttf", "arialbd.ttf"], h * 0.56)
    d.text((w * 0.5, h * 0.51), "GTS", font=font, fill=COL_BLACK, anchor="mm")
    return im


def make_rear_small_3(size=260):
    """Small crisp #3 tag placed beside GTS on rear fascia (photo 1)."""
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = int(size * 0.06)
    r = int(size * 0.14)
    d.rounded_rectangle([p, p, size - p, size - p], radius=r, fill=COL_BLACK, outline=COL_WHITE, width=max(5, int(size * 0.032)))
    font = load_font(["arialbd.ttf", "impact.ttf"], size * 0.72)
    d.text((size * 0.5, size * 0.51), "3", font=font, fill=COL_YELLOW_DECAL, anchor="mm")
    return im


def make_sunoco_badge(w=480, h=480):
    """Authentic SUNOCO diamond badge with red arrow."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = w * 0.5, h * 0.5
    for rad, col in [
        (w * 0.45, COL_WHITE),
        (w * 0.41, COL_SUNOCO_YELLOW),
        (w * 0.35, COL_SUNOCO_BLUE),
    ]:
        pts = [(cx, cy - rad), (cx + rad, cy), (cx, cy + rad), (cx - rad, cy)]
        d.polygon(pts, fill=col)
    aw = w * 0.88
    ah = h * 0.15
    arrow = [
        (cx - aw * 0.48, cy - ah * 0.42),
        (cx + aw * 0.24, cy - ah * 0.42),
        (cx + aw * 0.24, cy - ah * 0.92),
        (cx + aw * 0.48, cy),
        (cx + aw * 0.24, cy + ah * 0.92),
        (cx + aw * 0.24, cy + ah * 0.42),
        (cx - aw * 0.48, cy + ah * 0.42),
    ]
    d.polygon(arrow, fill=COL_MOBIL_RED)
    font = load_font(["impact.ttf", "ariblk.ttf", "arialbd.ttf"], h * 0.20)
    d.text((cx - w * 0.03, cy), "SUNOCO", font=font, fill=COL_SUNOCO_YELLOW, anchor="mm",
           stroke_width=max(3, int(h * 0.016)), stroke_fill=COL_SUNOCO_BLUE)
    return im


def make_lemans_badge(w=520, h=280):
    """Crisp white 24H LE MANS racing decal matching photo 0."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = int(h * 0.05)
    d.rounded_rectangle([p, p, w - p, h - p], radius=int(h * 0.10), fill=COL_WHITE,
                        outline=(135, 142, 156, 255), width=max(4, int(h * 0.024)))
    d.rectangle([p + 12, p + 12, w * 0.5, p + int(h * 0.16)], fill=COL_FLAG_BLUE)
    d.rectangle([w * 0.5, p + 12, w - p - 12, p + int(h * 0.16)], fill=COL_FLAG_RED)
    f1 = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.23)
    f2 = load_font(["impact.ttf", "ariblk.ttf", "arialbd.ttf"], h * 0.35)
    d.text((w * 0.5, h * 0.37), "24 HEURES DU", font=f1, fill=COL_FLAG_BLUE, anchor="mm")
    d.text((w * 0.5, h * 0.70), "LE MANS", font=f2, fill=COL_FLAG_RED, anchor="mm")
    return im


def make_imsa_badge(w=320, h=360):
    """Crisp red/white/blue IMSA shield decal matching photo 0."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pts = [
        (w * 0.10, h * 0.08),
        (w * 0.90, h * 0.08),
        (w * 0.90, h * 0.62),
        (w * 0.50, h * 0.94),
        (w * 0.10, h * 0.62),
    ]
    d.polygon(pts, fill=COL_WHITE, outline=COL_FLAG_BLUE, width=max(7, int(w * 0.032)))
    d.rectangle([w * 0.14, h * 0.12, w * 0.86, h * 0.32], fill=COL_FLAG_RED)
    d.rectangle([w * 0.14, h * 0.58, w * 0.86, h * 0.68], fill=COL_FLAG_BLUE)
    f = load_font(["impact.ttf", "ariblk.ttf"], h * 0.26)
    d.text((w * 0.5, h * 0.46), "IMSA", font=f, fill=COL_FLAG_BLUE, anchor="mm")
    return im


def make_chevy_bowtie(w=340, h=150):
    """Crisp golden Chevrolet bowtie emblem with bold dark-navy keyline."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pts = [
        (w * 0.12, h * 0.28),
        (w * 0.36, h * 0.28),
        (w * 0.38, h * 0.14),
        (w * 0.66, h * 0.14),
        (w * 0.64, h * 0.28),
        (w * 0.92, h * 0.28),
        (w * 0.86, h * 0.72),
        (w * 0.62, h * 0.72),
        (w * 0.60, h * 0.86),
        (w * 0.32, h * 0.86),
        (w * 0.34, h * 0.72),
        (w * 0.06, h * 0.72),
    ]
    d.polygon(pts, fill=COL_GOLD, outline=COL_NAVY, width=max(5, int(h * 0.07)))
    return im


def make_american_revolution(w=820, h=640):
    """US Flag + Chevy Bowtie + AN AMERICAN REVOLUTION emblem for right front shoulder (photo 0)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    flag = make_us_flag(int(w * 0.86), int(h * 0.50), border=True)
    im.alpha_composite(flag, ((w - flag.width) // 2, int(h * 0.02)))
    bow = make_chevy_bowtie(int(w * 0.32), int(h * 0.19))
    im.alpha_composite(bow, (int(w * 0.05), int(h * 0.63)))
    d = ImageDraw.Draw(im)
    f1 = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.125)
    f2 = load_font(["impact.ttf", "ariblk.ttf", "arialbd.ttf"], h * 0.19)
    tx = int(w * 0.66)
    d.text((tx, int(h * 0.63)), "AN AMERICAN", font=f1, fill=COL_NAVY, anchor="mm",
           stroke_width=2, stroke_fill=COL_NAVY)
    d.text((tx, int(h * 0.83)), "REVOLUTION", font=f2, fill=COL_NAVY, anchor="mm")
    return im


def make_motorola(w=920, h=220, col=COL_BLACK, with_outline=False):
    """Authentic MOTOROLA logo: circular batwing M + bold italic uppercase MOTOROLA."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = int(h * 0.40)
    cx = int(h * 0.52)
    cy = int(h * 0.50)

    if with_outline:
        d.ellipse([cx - r - 6, cy - r - 6, cx + r + 6, cy + r + 6], fill=COL_WHITE)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)

    mw = r * 0.72
    mh = r * 0.72
    m_pts = [
        (cx - mw, cy + mh * 0.72),
        (cx - mw * 0.42, cy - mh * 0.82),
        (cx, cy + mh * 0.18),
        (cx + mw * 0.42, cy - mh * 0.82),
        (cx + mw, cy + mh * 0.72),
        (cx + mw * 0.66, cy + mh * 0.72),
        (cx + mw * 0.36, cy - mh * 0.12),
        (cx, cy + mh * 0.58),
        (cx - mw * 0.36, cy - mh * 0.12),
        (cx - mw * 0.66, cy + mh * 0.72),
    ]
    d.polygon(m_pts, fill=COL_WHITE)

    font = load_font(["arialbi.ttf", "segoeuiz.ttf", "arialbd.ttf"], h * 0.54)
    tx = cx + r + int(h * 0.20)
    if with_outline:
        d.text((tx, cy), "MOTOROLA", font=font, fill=col, anchor="lm",
               stroke_width=5, stroke_fill=COL_WHITE)
    d.text((tx, cy), "MOTOROLA", font=font, fill=col, anchor="lm",
           stroke_width=2, stroke_fill=col)
    return im


def make_xm_wave_icon(w=540, h=380, col=COL_YELLOW_DECAL, bold=1.0):
    """Iconic XM radio wave emblem: ((( XM ))) matching hero photo 0."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = w * 0.50, h * 0.50

    for side in (-1, 1):
        for rx, ry, lw in [(0.24, 0.28, 0.042 * bold), (0.33, 0.38, 0.038 * bold), (0.42, 0.47, 0.034 * bold)]:
            ax = w * rx
            ay = h * ry
            bbox = [cx - ax, cy - ay, cx + ax, cy + ay]
            start_a = 130 if side < 0 else -50
            end_a = 230 if side < 0 else 50
            d.arc(bbox, start=start_a, end=end_a, fill=col, width=max(6, int(h * lw)))

    font = load_font(["ariblk.ttf", "arialbi.ttf", "arialbd.ttf"], h * 0.35)
    d.text((cx, cy), "XM", font=font, fill=col, anchor="mm",
           stroke_width=max(2, int(h * 0.018 * bold)), stroke_fill=col)
    return im


def make_xm_wing_banner(w=2400, h=420):
    """Full upper wing graphic: bold bright yellow (((XM))) + SATELLITE / RADiO on carbon (photo 0)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    icon = make_xm_wave_icon(int(w * 0.27), int(h * 0.94), col=COL_YELLOW_DECAL, bold=1.15)
    icon = icon.rotate(8, resample=Image.BICUBIC, expand=False)
    im.alpha_composite(icon, (int(w * 0.03), int(h * 0.03)))

    d = ImageDraw.Draw(im)
    f_sat = load_font(["arialbd.ttf", "segoeuib.ttf", "bahnschrift.ttf"], h * 0.38)
    f_rad = load_font(["arialbd.ttf", "segoeuib.ttf", "bahnschrift.ttf"], h * 0.40)

    def draw_tracked(text, font, x_start, x_end, y_c):
        chars = list(text)
        n = len(chars)
        for i, ch in enumerate(chars):
            x_ch = x_start + (x_end - x_start) * (i / max(1, n - 1))
            d.text((x_ch, y_c), ch, font=font, fill=COL_YELLOW_DECAL, anchor="mm",
                   stroke_width=max(3, int(h * 0.016)), stroke_fill=COL_YELLOW_DECAL)

    draw_tracked("SATELLITE", f_sat, w * 0.35, w * 0.93, h * 0.31)
    draw_tracked("RADiO", f_rad, w * 0.36, w * 0.78, h * 0.69)
    return im


def make_uaw_gm_endplate(w=820, h=360, flip_order=False):
    """Crisp white UAW circular gear seal + GM square logo for black carbon wing endplates."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cy = h * 0.50

    ucx = w * (0.72 if flip_order else 0.28)
    gcx = w * (0.28 if flip_order else 0.72)

    # UAW circular union cog-wheel seal
    r_out = h * 0.38
    r_in = h * 0.29
    n_teeth = 24
    for i in range(n_teeth):
        a = 2.0 * math.pi * i / n_teeth
        tx = ucx + math.cos(a) * r_out
        ty = cy + math.sin(a) * r_out
        tr = h * 0.036
        d.ellipse([tx - tr, ty - tr, tx + tr, ty + tr], fill=COL_WHITE)
    d.ellipse([ucx - r_out * 0.94, cy - r_out * 0.94, ucx + r_out * 0.94, cy + r_out * 0.94], fill=COL_WHITE)
    d.ellipse([ucx - r_in, cy - r_in, ucx + r_in, cy + r_in], fill=COL_BLACK)
    d.ellipse([ucx - r_in * 0.86, cy - r_in * 0.86, ucx + r_in * 0.86, cy + r_in * 0.86],
              outline=COL_WHITE, width=max(4, int(h * 0.018)))
    f_uaw = load_font(["arialbd.ttf", "impact.ttf"], h * 0.22)
    d.text((ucx, cy), "UAW", font=f_uaw, fill=COL_WHITE, anchor="mm")

    # GM crisp white-bordered square emblem
    gs = h * 0.35
    bw = max(9, int(h * 0.038))
    d.rectangle([gcx - gs, cy - gs, gcx + gs, cy + gs], fill=COL_BLACK, outline=COL_WHITE, width=bw)
    f_gm = load_font(["arialbd.ttf", "ariblk.ttf"], h * 0.35)
    d.text((gcx, cy - h * 0.04), "GM", font=f_gm, fill=COL_WHITE, anchor="mm",
           stroke_width=max(2, int(h * 0.012)), stroke_fill=COL_WHITE)
    ul_y = cy + gs * 0.46
    d.rectangle([gcx - gs * 0.66, ul_y, gcx + gs * 0.66, ul_y + h * 0.058], fill=COL_WHITE)
    return im


def make_driver_names(w=1140, h=230):
    """Roof-rail driver names: US flag J. O'CONNELL / CA flag RON FELLOWS (photo 0)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    fw, fh = int(h * 0.56), int(h * 0.35)
    us = make_us_flag(fw, fh, border=True)
    ca = make_canada_flag(fw, fh)
    im.alpha_composite(us, (int(w * 0.03), int(h * 0.11)))
    im.alpha_composite(ca, (int(w * 0.03), int(h * 0.54)))

    font = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.38)
    tx = int(w * 0.03) + fw + int(h * 0.14)
    d.text((tx, int(h * 0.29)), "J. O'CONNELL", font=font, fill=COL_BLACK, anchor="lm",
           stroke_width=2, stroke_fill=COL_BLACK)
    d.text((tx, int(h * 0.72)), "RON FELLOWS", font=font, fill=COL_BLACK, anchor="lm",
           stroke_width=2, stroke_fill=COL_BLACK)
    return im


def make_rocker_text(text, w=640, h=150, fill=COL_BLACK, box_bg=None, italic=False, accent=None):
    """High-contrast motorsport rocker-skirt sponsor logo."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if box_bg is not None:
        d.rounded_rectangle([8, 12, w - 8, h - 12], radius=int(h * 0.14), fill=box_bg,
                            outline=fill, width=max(5, int(h * 0.048)))
    if accent == "michelin":
        r = int(h * 0.34)
        cx, cy = int(h * 0.48), h // 2
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=COL_MOBIL_BLUE, outline=COL_WHITE, width=4)
        d.ellipse([cx - r * 0.55, cy - r * 0.55, cx + r * 0.55, cy + r * 0.55], fill=COL_WHITE)
        f = load_font(["arialbi.ttf", "arialbd.ttf"], h * 0.56)
        d.text((cx + r + 14, cy), "MICHELIN", font=f, fill=COL_MOBIL_BLUE, anchor="lm",
               stroke_width=4, stroke_fill=COL_WHITE)
        d.text((cx + r + 14, cy), "MICHELIN", font=f, fill=COL_MOBIL_BLUE, anchor="lm",
               stroke_width=2, stroke_fill=COL_MOBIL_BLUE)
        return im
    if accent == "gmpp":
        s = int(h * 0.35)
        cx, cy = int(h * 0.45), h // 2
        d.rectangle([cx - s, cy - s, cx + s, cy + s], fill=COL_NAVY, outline=COL_WHITE, width=3)
        fgm = load_font(["arialbd.ttf"], h * 0.34)
        d.text((cx, cy - 3), "GM", font=fgm, fill=COL_WHITE, anchor="mm")
        f = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.48)
        d.text((cx + s + 14, cy), "Protection Plan", font=f, fill=COL_BLACK, anchor="lm",
               stroke_width=2, stroke_fill=COL_BLACK)
        return im
    fonts = ["arialbi.ttf", "arialbd.ttf"] if italic else ["ariblk.ttf", "impact.ttf", "arialbd.ttf"]
    f = load_font(fonts, h * 0.62)
    d.text((w // 2, h // 2), text, font=f, fill=fill, anchor="mm",
           stroke_width=2, stroke_fill=fill)
    return im


def make_corvette_sunstrip_text(w=2400, h=300):
    """Sleek wide futuristic white CORVETTE sunstrip lettering matching hero photo 0."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    letters = "CORVETTE"
    n = len(letters)
    margin_x = w * 0.08
    usable_w = w - 2.0 * margin_x
    gap = usable_w * 0.022
    cw = (usable_w - gap * (n - 1)) / n
    y0 = h * 0.21
    y1 = h * 0.79
    ch = y1 - y0
    st = max(14, int(round(ch * 0.165)))
    slant = cw * 0.11

    def pt(lx, ux, uy):
        return (lx + ux * cw + (1.0 - uy) * slant, y0 + uy * ch)

    def poly(lx, pts_norm, closed=False):
        pts = [pt(lx, x, y) for x, y in pts_norm]
        if closed:
            pts.append(pts[0])
        d.line(pts, fill=COL_WHITE, width=st, joint="curve")
        r = st * 0.46
        for px, py in pts:
            d.ellipse([px - r, py - r, px + r, py + r], fill=COL_WHITE)

    for i, ch_c in enumerate(letters):
        lx = margin_x + i * (cw + gap)
        if ch_c == "C":
            poly(lx, [(0.96, 0.08), (0.18, 0.08), (0.04, 0.28), (0.04, 0.72), (0.18, 0.92), (0.96, 0.92)])
        elif ch_c == "O":
            poly(lx, [(0.18, 0.08), (0.82, 0.08), (0.96, 0.28), (0.96, 0.72), (0.82, 0.92), (0.18, 0.92), (0.04, 0.72), (0.04, 0.28)], closed=True)
        elif ch_c == "R":
            poly(lx, [(0.06, 0.94), (0.06, 0.08), (0.82, 0.08), (0.96, 0.22), (0.96, 0.42), (0.80, 0.54), (0.08, 0.54)])
            poly(lx, [(0.56, 0.54), (0.94, 0.94)])
        elif ch_c == "V":
            poly(lx, [(0.04, 0.08), (0.50, 0.94), (0.96, 0.08)])
        elif ch_c == "E":
            poly(lx, [(0.94, 0.08), (0.08, 0.08), (0.08, 0.92), (0.94, 0.92)])
            poly(lx, [(0.10, 0.50), (0.78, 0.50)])
        elif ch_c == "T":
            poly(lx, [(0.02, 0.08), (0.98, 0.08)])
            poly(lx, [(0.50, 0.08), (0.50, 0.94)])
    return im


def make_fender_louvers(w=420, h=1400, side=+1):
    """Fine, closely spaced racing front-fender top louver gills matching hero photo 0."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # 22 delicate closely-spaced aerodynamic vent gills (subtle recessed shadow, NOT thick black stripes!)
    n_slots = 22
    for i in range(n_slots):
        t = i / (n_slots - 1)
        yc = h * (0.05 + 0.90 * t)
        env = math.sin(math.pi * (0.08 + 0.84 * t)) ** 0.7
        lw = w * (0.48 + 0.36 * env)
        sh = h * 0.0115  # fine slim slot height
        skew = h * 0.018 * (-side)
        cx = w * 0.5
        # Soft warm-amber bevel shadow around gill opening
        pts_sh = [
            (cx - lw * 0.50, yc - sh * 0.65 - skew),
            (cx + lw * 0.50, yc - sh * 0.65 + skew),
            (cx + lw * 0.49, yc + sh * 0.65 + skew),
            (cx - lw * 0.49, yc + sh * 0.65 - skew),
        ]
        d.polygon(pts_sh, fill=(92, 68, 8, 175))
        # Crisp dark inner gill vent slit
        pts_in = [
            (cx - lw * 0.47, yc - sh * 0.35 - skew),
            (cx + lw * 0.47, yc - sh * 0.35 + skew),
            (cx + lw * 0.46, yc + sh * 0.30 + skew),
            (cx - lw * 0.46, yc + sh * 0.30 - skew),
        ]
        d.polygon(pts_in, fill=(36, 30, 12, 220))
        # Delicate sunlit yellow highlight along gill trailing ridge
        d.line(
            [(cx - lw * 0.48, yc + sh * 0.75 - skew), (cx + lw * 0.48, yc + sh * 0.75 + skew)],
            fill=(255, 224, 58, 155),
            width=max(2, int(h * 0.004)),
        )
    return im.filter(ImageFilter.GaussianBlur(radius=0.9))


# ---------------------------------------------------------------------------
# Carbon weave texture helper
# ---------------------------------------------------------------------------
def carbon_weave_colors(pos_arr, base=CARBON_BASE, scale=140.0, contrast=5.5):
    """Realistic diagonal 2x2 twill carbon fiber weave in 3D space."""
    u = (pos_arr[:, 0] + pos_arr[:, 1]) * scale
    v = (pos_arr[:, 2] + pos_arr[:, 1] * 0.35) * scale
    iu = np.floor(u).astype(np.int32)
    iv = np.floor(v).astype(np.int32)
    phase = (iu + iv) & 3
    twill = np.where(phase < 2, 1.0, -1.0)
    sub = 0.5 * np.sin((u - iu) * math.pi) + 0.5 * np.sin((v - iv) * math.pi)
    delta = (twill * contrast * (0.65 + 0.35 * sub))[:, None]
    return np.clip(base + delta, 6.0, 56.0)


# ---------------------------------------------------------------------------
# Curved windshield sunstrip painter (exact UV island fit)
# ---------------------------------------------------------------------------
def paint_windshield_sunstrip(rgb, body_mask, G):
    """Paint gloss black curved sunstrip + crisp white CORVETTE along the exact sunstrip UV island."""
    ban_mask = connected_island_mask(body_mask, seed_u=0.355, seed_v=0.415)
    ys, xs = np.nonzero(ban_mask)
    if len(xs) == 0:
        raise RuntimeError("Windshield sunstrip island not found!")

    rgb[ban_mask] = np.array([12.0, 13.0, 16.0], dtype=np.float32)

    v_min = int(ys.min())
    v_max = int(ys.max())
    u_min_row = np.full(G, 1e9, dtype=np.float32)
    u_max_row = np.full(G, -1e9, dtype=np.float32)
    for y_val in range(v_min, v_max + 1):
        row_x = np.nonzero(ban_mask[y_val])[0]
        if len(row_x) >= 2:
            u_min_row[y_val] = float(row_x.min())
            u_max_row[y_val] = float(row_x.max())

    valid_rows = np.where(u_max_row > u_min_row)[0]
    if len(valid_rows) > 10:
        k = 15
        kernel = np.ones(k, dtype=np.float32) / k
        u_min_row[valid_rows] = np.convolve(np.pad(u_min_row[valid_rows], k // 2, mode="edge"), kernel, mode="valid")
        u_max_row[valid_rows] = np.convolve(np.pad(u_max_row[valid_rows], k // 2, mode="edge"), kernel, mode="valid")

    corv_img = make_corvette_sunstrip_text(w=2400, h=300)
    arr = np.asarray(corv_img, dtype=np.float32)
    dh, dw = arr.shape[:2]

    s = (ys.astype(np.float32) - v_min) / max(1.0, float(v_max - v_min))
    umin = u_min_row[ys]
    umax = u_max_row[ys]
    span = np.maximum(4.0, umax - umin)
    t = (umax - xs.astype(np.float32)) / span

    t_mapped = (t - 0.08) / 0.84
    in_t = (t_mapped >= 0.0) & (t_mapped <= 1.0) & (s >= 0.0) & (s <= 1.0)
    yy, xx = ys[in_t], xs[in_t]
    fx = np.clip(s[in_t] * (dw - 1), 0.0, dw - 1.0001)
    fy = np.clip(t_mapped[in_t] * (dh - 1), 0.0, dh - 1.0001)
    x0 = fx.astype(np.int32)
    y0 = fy.astype(np.int32)
    x1 = np.minimum(x0 + 1, dw - 1)
    y1 = np.minimum(y0 + 1, dh - 1)
    wx = (fx - x0)[:, None]
    wy = (fy - y0)[:, None]
    samp = (
        arr[y0, x0] * (1.0 - wx) * (1.0 - wy)
        + arr[y0, x1] * wx * (1.0 - wy)
        + arr[y1, x0] * (1.0 - wx) * wy
        + arr[y1, x1] * wx * wy
    )
    a = samp[:, 3:4] / 255.0
    rgb[yy, xx] = rgb[yy, xx] * (1.0 - a) + samp[:, :3] * a
    return ban_mask


# ---------------------------------------------------------------------------
# Silver multi-spoke alloy wheel generator
# ---------------------------------------------------------------------------
def build_silver_wheel():
    """Create smooth bright metallic forged-silver racing wheel texture matching photos 0, 1, 2."""
    src_path = os.path.join(ORD, "tx_vehicle_exterior_mm_wheel.webp")
    dst_path = os.path.join(ORD, "c6r_wheel_silber.webp")
    src = np.asarray(Image.open(src_path).convert("RGB"), dtype=np.float32)
    H, W = src.shape[:2]

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (xx + 0.5) / W
    v = (yy + 0.5) / H
    dx = u - 0.5
    dy = v - 0.5
    rad = np.sqrt(dx * dx + dy * dy)

    # Smooth forged satin metallic silver (no visible bullseye sine rings!)
    # Subtle radial metallic shading: bright machined outer flange, luminous forged spokes, gentle hub-root AO
    rng = np.random.default_rng(3)
    micro_grain = rng.normal(0.0, 1.1, size=(H, W)).astype(np.float32)
    lip_boost = 15.0 * np.exp(-((rad - 0.468) / 0.028) ** 2)
    root_ao = -20.0 * np.exp(-((rad - 0.122) / 0.036) ** 2)
    mid_sheen = 9.0 * np.exp(-((rad - 0.30) / 0.14) ** 2)
    lum = np.clip(208.0 + lip_boost + root_ao + mid_sheen + micro_grain, 168.0, 238.0)

    out = np.empty_like(src)
    out[..., 0] = np.clip(lum * 0.985, 0, 244)
    out[..., 1] = np.clip(lum * 1.005, 0, 247)
    out[..., 2] = np.clip(lum * 1.032, 0, 250)

    # Center-lock racing hub (r < 0.098): dark anodized gunmetal lock-nut ring + machined silver center hex
    ring_mask = (rad >= 0.048) & (rad < 0.098)
    nut_mask = rad < 0.048
    out[ring_mask] = np.clip(
        src[ring_mask] * np.array([1.22, 1.25, 1.32]) + np.array([24.0, 26.0, 30.0]),
        26.0,
        158.0,
    )
    out[nut_mask] = np.clip(
        src[nut_mask] * np.array([1.72, 1.75, 1.82]) + np.array([58.0, 60.0, 66.0]),
        95.0,
        228.0,
    )
    groove = np.exp(-((rad - 0.096) / 0.006) ** 2)
    out *= (1.0 - 0.45 * groove)[..., None]

    # Bottom-right lip decal slot (U=0.76..0.92, V=0.93..0.995): clean satin silver + neatly fitted OZ RACING mark
    lip_decal = (u > 0.72) & (v > 0.90)
    out[lip_decal] = np.array([216.0, 220.0, 228.0], dtype=np.float32)

    pil = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(pil)
    f_oz = load_font(["arialbi.ttf", "arialbd.ttf"], 12)
    d.text((int(W * 0.840), int(H * 0.964)), "OZ RACING", font=f_oz, fill=(38, 42, 50), anchor="mm")

    pil.save(dst_path, "WEBP", quality=92, method=6)
    print(f"Wrote silver wheel -> {dst_path} ({os.path.getsize(dst_path) / 1024:.1f} KB)")
    return dst_path


# ---------------------------------------------------------------------------
# Main livery builder
# ---------------------------------------------------------------------------
def build_compuware_livery():
    print(f"Loading corvettec6r mesh & rasterizing at {G}x{G} ...")
    parts = load_ext_parts()
    pos, nrm, part_id, mask, pid_map = rasterize_parts(parts, G)
    print(f"Rasterized {int(mask.sum()):,} active texels across {len(parts)} exterior parts.")

    orig_ext = np.asarray(
        Image.open(os.path.join(ORD, "tx_vehicle_exterior_mm_ext.webp")).convert("RGB").resize((G, G), Image.LANCZOS),
        dtype=np.float32,
    )

    rgb = np.empty((G, G, 3), dtype=np.float32)
    rgb[:] = np.array([20.0, 21.0, 24.0], dtype=np.float32)

    # Rich saturated Velocity Yellow across ALL painted body panels
    rgb[mask] = VELOCITY_YELLOW

    m_body = part_id == pid_map["LOD_A_BODY_mm_ext"]
    m_boot = part_id == pid_map["LOD_A_BOOT_mm_ext"]
    m_door_l = part_id == pid_map["LOD_A_DOOR_LEFT_mm_ext"]
    m_door_r = part_id == pid_map["LOD_A_DOOR_RIGHT_mm_ext"]
    m_exh = part_id == pid_map["LOD_A_EXHAUST_mm_ext"]
    m_fbump = part_id == pid_map["LOD_A_FRONTBUMPER_mm_ext"]
    m_hood = part_id == pid_map["LOD_A_HOOD_mm_ext"]
    m_int = part_id == pid_map["LOD_A_INTERIOR_mm_ext"]
    m_mir_l = part_id == pid_map["LOD_A_MIRROR_LEFT_mm_ext"]
    m_rbump = part_id == pid_map["LOD_A_REARBUMPER_mm_ext"]

    x = pos[..., 0]
    y = pos[..., 1]
    z = pos[..., 2]
    nx = nrm[..., 0]
    ny = nrm[..., 1]
    ax = np.abs(x)

    # 1. Subtle lower-body AO depth shading
    ao_mask = mask & (y < 0.24) & ~m_exh & ~m_int
    if ao_mask.any():
        t_ao = np.clip((y[ao_mask] - 0.10) / 0.14, 0.0, 1.0)
        rgb[ao_mask] *= (0.87 + 0.13 * t_ao)[:, None]

    # 2. Mechanical / non-paint parts
    rgb[m_exh] = EXHAUST_METAL
    rgb[m_int] = MATTE_BLACK

    # Hood radiator extractor inner tunnel (UV U > 0.55 on LOD_A_HOOD_mm_ext)
    u_is_hood_vent = np.zeros((G, G), bool)
    u_is_hood_vent[:, int(0.55 * G) :] = True
    m_hood_vent = m_hood & u_is_hood_vent
    if m_hood_vent.any():
        ty = np.clip((y[m_hood_vent] - 0.28) / 0.42, 0.0, 1.0)
        mix = (ty ** 1.45)[:, None]
        cavity_dark = np.array([22.0, 20.0, 16.0], dtype=np.float32)
        rgb[m_hood_vent] = cavity_dark * (1.0 - mix) + VELOCITY_YELLOW * mix

    # Recessed rear-fender deck air duct slots on LOD_A_BOOT_mm_ext
    m_boot_vents = m_boot & (y < 0.90) & (z > -1.70) & (z < -1.18) & (ny < 0.42) & (ax > 0.48)
    if m_boot_vents.any():
        rgb[m_boot_vents] = np.array([18.0, 19.0, 22.0], dtype=np.float32)

    # Preserve tiny rear center keyhole dot on LOD_A_REARBUMPER_mm_ext (UV U < 0.30, V > 0.55)
    m_keyhole = m_rbump.copy()
    m_keyhole[: int(0.55 * G), :] = False
    m_keyhole[:, int(0.30 * G) :] = False
    if m_keyhole.any():
        rgb[m_keyhole] = orig_ext[m_keyhole]

    # 3. Lower Rear Diffuser Valence ONLY below y ~ 0.33 on LOD_A_REARBUMPER_mm_ext (photo 1!)
    diff_y = 0.335 - 0.11 * np.clip((ax - 0.54) / 0.34, 0.0, 1.0) ** 1.5
    m_rear_diff = m_rbump & (y < diff_y) & (z < -1.96)
    if m_rear_diff.any():
        rgb[m_rear_diff] = carbon_weave_colors(pos[m_rear_diff], base=CARBON_DARK, scale=150.0, contrast=3.8)

    # Lower front bumper inner recessed lip edge
    m_front_under = m_fbump & (y < 0.172) & (ny < -0.25)
    if m_front_under.any():
        rgb[m_front_under] = carbon_weave_colors(pos[m_front_under], base=CARBON_DARK, scale=150.0, contrast=3.8)

    # 4. Rear Wing (`LOD_A_BOOT_mm_ext`, y > 0.92): realistic deep dark woven carbon fiber
    m_wing_all = m_boot & (y > 0.925)
    m_wing_blade = m_wing_all & (ax < 0.882)
    m_wing_top = m_wing_blade & (ny > 0.15)
    m_wing_bot = m_wing_blade & ~m_wing_top
    m_endplate_l = m_wing_all & (x >= 0.875)
    m_endplate_r = m_wing_all & (x <= -0.875)
    m_endplate_l_out = m_endplate_l & (nx > 0.35)
    m_endplate_r_out = m_endplate_r & (nx < -0.35)

    if m_wing_top.any():
        rgb[m_wing_top] = carbon_weave_colors(pos[m_wing_top], base=CARBON_BASE, scale=135.0, contrast=5.5)
    if m_wing_bot.any():
        rgb[m_wing_bot] = carbon_weave_colors(pos[m_wing_bot], base=CARBON_DARK, scale=135.0, contrast=4.0)
    if (m_endplate_l | m_endplate_r).any():
        ep_m = m_endplate_l | m_endplate_r
        rgb[ep_m] = carbon_weave_colors(pos[ep_m], base=CARBON_DARK, scale=145.0, contrast=3.8)

    # 5. Curved Windshield Sunstrip (`CORVETTE` in white on gloss black)
    ban_mask = paint_windshield_sunstrip(rgb, m_body, G)

    m_paint_top = (m_hood | m_fbump | m_body) & ~ban_mask & ~m_hood_vent

    # -----------------------------------------------------------------------
    # 6. FRONT NOSE & HOOD DECALS (all viewed upright from front-top)
    # -----------------------------------------------------------------------
    hood_n = (0.0, 0.94, 0.34)
    hood_r = (1.0, 0.0, 0.0)
    hood_d = (0.0, -0.34, 0.94)

    # 6a. Delicate racing Front Fender Louver Gills (Z = 0.72..1.42, cleanly behind headlight!)
    for side in (+1.0, -1.0):
        louver_img = make_fender_louvers(420, 1400, side=side)
        fn = (0.28 * side, 0.92, 0.26)
        fd = (0.0, -0.27, 0.96)
        fr = tuple(np.cross(fn, fd))
        fender_m = (m_body | m_hood | m_fbump) & (x * side > 0.58) & (z > 0.68) & (z < 1.44) & (y > 0.60)
        proj_decal(
            rgb, pos, nrm, mask, louver_img,
            center_3d=(0.74 * side, 0.71, 1.07),
            right_3d=fr, down_3d=fd, n_dir=fn,
            w_m=0.20, h_m=0.68, min_ndot=0.45, max_depth=0.20,
            region_mask=fender_m,
        )

    # 6b. Bold COMPUWARE across front nose ahead of hood extractor vent (Z ~ 1.66..1.92)
    compu_nose = make_compuware(w=1900, h=340, outline_scale=0.92)
    proj_decal(
        rgb, pos, nrm, mask, compu_nose,
        center_3d=(0.0, 0.62, 1.79),
        right_3d=hood_r, down_3d=hood_d, n_dir=hood_n,
        w_m=0.93, h_m=0.185, min_ndot=0.40, max_depth=0.22,
        region_mask=m_paint_top & (z > 1.56) & (z < 2.04) & (ax < 0.58),
    )

    # 6c. Mobil 1 behind hood extractor vent (Z ~ 0.96..1.18)
    mobil_hood = make_mobil1(w=960, h=260, with_white_outline=True)
    proj_decal(
        rgb, pos, nrm, mask, mobil_hood,
        center_3d=(0.0, 0.76, 1.06),
        right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.18, 0.984), n_dir=(0.0, 0.984, 0.18),
        w_m=0.50, h_m=0.136, min_ndot=0.45, max_depth=0.18,
        region_mask=m_paint_top & (z > 0.84) & (z < 1.24) & (ax < 0.36),
    )

    # 6d. Green #3 Number Plate on upper-left (+X) hood (matching photo 0!)
    plate3_hood = make_number_plate_3(size=640)
    proj_decal(
        rgb, pos, nrm, mask, plate3_hood,
        center_3d=(0.44, 0.76, 0.96),
        right_3d=(0.985, -0.17, 0.0), down_3d=(0.0, -0.16, 0.987), n_dir=(0.17, 0.972, 0.16),
        w_m=0.31, h_m=0.31, min_ndot=0.45, max_depth=0.20,
        region_mask=m_paint_top & (x > 0.22) & (z > 0.70) & (z < 1.24),
    )

    # 6e. US Flag + Chevy Bowtie + AN AMERICAN REVOLUTION on upper-right (-X) front shoulder (photo 0!)
    am_rev = make_american_revolution(w=820, h=640)
    proj_decal(
        rgb, pos, nrm, mask, am_rev,
        center_3d=(-0.46, 0.75, 0.99),
        right_3d=(0.985, 0.17, 0.0), down_3d=(0.0, -0.16, 0.987), n_dir=(-0.17, 0.972, 0.16),
        w_m=0.37, h_m=0.295, min_ndot=0.45, max_depth=0.20,
        region_mask=m_paint_top & (x < -0.22) & (z > 0.72) & (z < 1.28),
    )

    # 6f. Small 24H LE MANS decals cleanly on flat fender top behind headlight outer corner (Z=1.49, zero clipping!)
    lm_fender = make_lemans_badge(w=520, h=280)
    for side in (+1.0, -1.0):
        fn = (0.30 * side, 0.90, 0.32)
        fd = (0.0, -0.34, 0.94)
        fr = tuple(np.cross(fn, fd))
        proj_decal(
            rgb, pos, nrm, mask, lm_fender,
            center_3d=(0.76 * side, 0.67, 1.49),
            right_3d=fr, down_3d=fd, n_dir=fn,
            w_m=0.145, h_m=0.078, min_ndot=0.40, max_depth=0.20,
            region_mask=m_paint_top & (x * side > 0.62) & (z > 1.38) & (z < 1.60),
        )

    # 6g. MOTOROLA on front bumper corners CLEANLY ABOVE fog lights (fog lights are Y=0.246..0.345, headlights Y>=0.523!)
    moto_front = make_motorola(w=920, h=220, col=COL_BLACK, with_outline=False)
    for side in (+1.0, -1.0):
        bn = (0.34 * side, 0.12, 0.933)
        bd = (0.0, -0.992, 0.125)
        br = tuple(np.cross(bn, bd))
        proj_decal(
            rgb, pos, nrm, mask, moto_front,
            center_3d=(0.65 * side, 0.405, 2.02),
            right_3d=br, down_3d=bd, n_dir=bn,
            w_m=0.31, h_m=0.074, min_ndot=0.40, max_depth=0.24,
            region_mask=m_fbump & (x * side > 0.42) & (y > 0.355) & (y < 0.49) & (z > 1.80),
        )

    # -----------------------------------------------------------------------
    # 7. ROOF RAILS & C-PILLARS (`J. O'CONNELL / RON FELLOWS` + `XM` wave)
    # -----------------------------------------------------------------------
    drv_img = make_driver_names(w=1140, h=230)
    xm_black = make_xm_wave_icon(w=480, h=360, col=COL_BLACK, bold=1.2)
    for side in (+1.0, -1.0):
        rn = (0.52 * side, 0.854, 0.0)
        rr = (0.0, 0.0, -side)
        rd = (0.854 * side, -0.52, 0.0)
        proj_decal(
            rgb, pos, nrm, mask, drv_img,
            center_3d=(0.54 * side, 1.12, -0.44),
            right_3d=rr, down_3d=rd, n_dir=rn,
            w_m=0.45, h_m=0.092, min_ndot=0.45, max_depth=0.16,
            region_mask=m_body & ~ban_mask & (x * side > 0.36) & (y > 0.98) & (z > -0.80) & (z < -0.05),
        )

        cn = (0.72 * side, 0.69, 0.0)
        cr = (0.0, 0.0, -side)
        cd = (0.69 * side, -0.72, 0.0)
        proj_decal(
            rgb, pos, nrm, mask, xm_black,
            center_3d=(0.68 * side, 0.98, -0.87),
            right_3d=cr, down_3d=cd, n_dir=cn,
            w_m=0.125, h_m=0.094, min_ndot=0.40, max_depth=0.16,
            region_mask=m_body & ~ban_mask & (x * side > 0.54) & (y > 0.84) & (z > -1.04) & (z < -0.72),
        )

    # -----------------------------------------------------------------------
    # 8. BOTH DOORS & SIDE FLANKS (UPRIGHT & UN-MIRRORED ON +X AND -X!)
    # -----------------------------------------------------------------------
    compu_side = make_compuware(w=1900, h=330, outline_scale=0.92)
    plate3_side = make_number_plate_3(size=640)
    flag_side = make_us_flag(w=520, h=300, border=True)
    gts_side = make_gts_badge(w=480, h=290, style="door")
    sunoco_side = make_sunoco_badge(w=480, h=480)
    lemans_side = make_lemans_badge(w=520, h=280)
    imsa_side = make_imsa_badge(w=320, h=360)
    mobil_rear = make_mobil1(w=920, h=260, with_white_outline=True)

    rk_oz = make_rocker_text("OZ RACING", w=480, h=140, fill=COL_BLACK, italic=True)
    rk_mahle = make_rocker_text("MAHLE", w=460, h=140, fill=COL_NAVY)
    rk_corsa = make_rocker_text("CORSA", w=460, h=140, fill=COL_BLACK, italic=True)
    rk_gmpp = make_rocker_text("", w=760, h=145, accent="gmpp")
    rk_kn = make_rocker_text("K&N", w=360, h=135, fill=(198, 20, 28, 255), box_bg=COL_WHITE)
    rk_mich = make_rocker_text("", w=640, h=145, accent="michelin")

    for side in (+1.0, -1.0):
        sn = (side, 0.0, 0.0)
        sr = (0.0, 0.0, -side)
        sd = (0.0, -1.0, 0.0)
        door_m = m_door_l if side > 0 else m_door_r
        no_mir = ~((x * side > 0.84) & (y > 0.71) & (z > -0.22) & (z < 0.09))
        side_flank = (door_m | m_body) & (x * side > 0.65) & no_mir & ~m_mir_l & ~ban_mask

        # 8a. Large bold COMPUWARE across upper door below mirror/window
        proj_decal(
            rgb, pos, nrm, mask, compu_side,
            center_3d=(0.88 * side, 0.675, -0.24),
            right_3d=sr, down_3d=sd, n_dir=sn,
            w_m=1.06, h_m=0.178, min_ndot=0.45, max_depth=0.22,
            region_mask=side_flank & (y > 0.56) & (y < 0.82) & (z > -0.88) & (z < 0.44),
        )

        # 8b. White rounded-square #3 number plate centered on door
        proj_decal(
            rgb, pos, nrm, mask, plate3_side,
            center_3d=(0.89 * side, 0.450, -0.23),
            right_3d=sr, down_3d=sd, n_dir=sn,
            w_m=0.30, h_m=0.30, min_ndot=0.45, max_depth=0.22,
            region_mask=side_flank & (y > 0.28) & (y < 0.62) & (z > -0.46) & (z < 0.02),
        )

        # 8c. Rearward of #3: US Flag above GTS badge (kept cleanly forward of 3D latch buttons at Z~-0.71!)
        proj_decal(
            rgb, pos, nrm, mask, flag_side,
            center_3d=(0.89 * side, 0.520, -0.535),
            right_3d=sr, down_3d=sd, n_dir=sn,
            w_m=0.205, h_m=0.118, min_ndot=0.45, max_depth=0.22,
            region_mask=side_flank & (z > -0.68) & (z < -0.38),
        )
        proj_decal(
            rgb, pos, nrm, mask, gts_side,
            center_3d=(0.89 * side, 0.372, -0.535),
            right_3d=sr, down_3d=sd, n_dir=sn,
            w_m=0.195, h_m=0.118, min_ndot=0.45, max_depth=0.22,
            region_mask=side_flank & (z > -0.68) & (z < -0.38),
        )

        # 8d. Forward of #3: SUNOCO diamond + 24H LE MANS + IMSA (photo 0)
        proj_decal(
            rgb, pos, nrm, mask, sunoco_side,
            center_3d=(0.88 * side, 0.510, 0.08),
            right_3d=sr, down_3d=sd, n_dir=sn,
            w_m=0.180, h_m=0.180, min_ndot=0.45, max_depth=0.22,
            region_mask=side_flank & (z > -0.06) & (z < 0.30),
        )
        proj_decal(
            rgb, pos, nrm, mask, lemans_side,
            center_3d=(0.88 * side, 0.362, 0.08),
            right_3d=sr, down_3d=sd, n_dir=sn,
            w_m=0.185, h_m=0.102, min_ndot=0.45, max_depth=0.22,
            region_mask=side_flank & (z > -0.06) & (z < 0.30),
        )
        proj_decal(
            rgb, pos, nrm, mask, imsa_side,
            center_3d=(0.88 * side, 0.372, 0.28),
            right_3d=sr, down_3d=sd, n_dir=sn,
            w_m=0.102, h_m=0.116, min_ndot=0.45, max_depth=0.22,
            region_mask=side_flank & (z > 0.16) & (z < 0.44),
        )

        # 8e. Lower rocker skirt sponsor strip (high-contrast, clear of side exhaust Z=-0.21..-0.02!)
        rock_m = side_flank & (y > 0.13) & (y < 0.30)
        rocker_items = [
            (rk_oz, -0.84, 0.19, 0.054),
            (rk_mahle, -0.61, 0.19, 0.056),
            (rk_corsa, -0.39, 0.19, 0.056),
            (rk_gmpp, 0.22, 0.36, 0.064),
            (rk_kn, 0.50, 0.13, 0.052),
            (rk_mich, 0.72, 0.26, 0.058),
        ]
        for r_img, rz, rw, rh in rocker_items:
            proj_decal(
                rgb, pos, nrm, mask, r_img,
                center_3d=(0.91 * side, 0.218, rz),
                right_3d=sr, down_3d=sd, n_dir=sn,
                w_m=rw, h_m=rh, min_ndot=0.40, max_depth=0.22,
                region_mask=rock_m,
            )

        # 8f. Rear quarter panel behind rear wheel (both sides): Mobil 1 on bright Velocity Yellow!
        rq_m = (m_body | m_rbump) & (x * side > 0.74) & (z < -1.72) & (y > 0.34) & (y < 0.72)
        rqn = (0.94 * side, 0.0, -0.34)
        rqd = (0.0, -1.0, 0.0)
        rqr = tuple(np.cross(rqn, rqd))
        proj_decal(
            rgb, pos, nrm, mask, mobil_rear,
            center_3d=(0.93 * side, 0.505, -1.94),
            right_3d=rqr, down_3d=rqd, n_dir=rqn,
            w_m=0.33, h_m=0.092, min_ndot=0.45, max_depth=0.24,
            region_mask=rq_m,
        )

    # -----------------------------------------------------------------------
    # 9. REAR TAIL FASCIA (`LOD_A_REARBUMPER_mm_ext`)
    # -----------------------------------------------------------------------
    rear_n = (0.0, 0.0, -1.0)
    rear_r = (-1.0, 0.0, 0.0)
    rear_d = (0.0, -1.0, 0.0)
    rear_m = m_rbump & ~m_rear_diff & (z < -2.08) & (y > 0.34) & (y < 0.87)

    # 9a. Centered MOTOROLA directly below the 3D Corvette crossed-flags badge (Y=0.77..0.84)
    moto_rear = make_motorola(w=920, h=220, col=COL_BLACK, with_outline=False)
    proj_decal(
        rgb, pos, nrm, mask, moto_rear,
        center_3d=(0.0, 0.675, -2.24),
        right_3d=rear_r, down_3d=rear_d, n_dir=rear_n,
        w_m=0.42, h_m=0.098, min_ndot=0.55, max_depth=0.20,
        region_mask=rear_m & (ax < 0.33) & (y > 0.59) & (y < 0.76),
    )

    # 9b. Right side (-X) of rear fascia: GTS + small #3 cleanly clear of oval tow-hook recess at (-0.42, 0.52)!
    gts_rear = make_gts_badge(w=480, h=290, style="rear")
    tag3_rear = make_rear_small_3(size=260)
    proj_decal(
        rgb, pos, nrm, mask, gts_rear,
        center_3d=(-0.545, 0.455, -2.22),
        right_3d=rear_r, down_3d=rear_d, n_dir=rear_n,
        w_m=0.20, h_m=0.120, min_ndot=0.50, max_depth=0.22,
        region_mask=rear_m & (x < -0.40) & (x > -0.68) & (y > 0.37) & (y < 0.54),
    )
    proj_decal(
        rgb, pos, nrm, mask, tag3_rear,
        center_3d=(-0.715, 0.455, -2.20),
        right_3d=rear_r, down_3d=rear_d, n_dir=rear_n,
        w_m=0.105, h_m=0.105, min_ndot=0.45, max_depth=0.22,
        region_mask=rear_m & (x < -0.62) & (x > -0.82) & (y > 0.37) & (y < 0.54),
    )

    # 9c. Left side (+X) of rear fascia: Mobil 1 below left taillights
    mobil_tail = make_mobil1(w=900, h=260, with_white_outline=True)
    proj_decal(
        rgb, pos, nrm, mask, mobil_tail,
        center_3d=(0.51, 0.515, -2.23),
        right_3d=rear_r, down_3d=rear_d, n_dir=rear_n,
        w_m=0.29, h_m=0.084, min_ndot=0.50, max_depth=0.22,
        region_mask=rear_m & (x > 0.30) & (x < 0.74) & (y > 0.42) & (y < 0.62),
    )

    # -----------------------------------------------------------------------
    # 10. REAR WING GRAPHICS (`LOD_A_BOOT_mm_ext`)
    # -----------------------------------------------------------------------
    # 10a. Upper wing blade: bold yellow (((XM))) + SATELLITE / RADiO on deep woven carbon
    xm_wing = make_xm_wing_banner(w=2400, h=420)
    proj_decal(
        rgb, pos, nrm, mask, xm_wing,
        center_3d=(0.0, 1.035, -2.075),
        right_3d=(1.0, 0.0, 0.0),
        down_3d=(0.0, -0.28, 0.96),
        n_dir=(0.0, 0.96, 0.28),
        w_m=1.66, h_m=0.255, min_ndot=0.40, max_depth=0.20,
        region_mask=m_wing_top,
    )

    # 10b. Outer wing endplates: UAW + GM positioned cleanly ABOVE/REARWARD of 3D mount bolts (Z=-2.02..-1.93, Y=0.96..1.00)!
    # On right (-X) endplate: UAW rear (-Z, left) + GM front (+Z, right) matching photo 2!
    # On left (+X) endplate:  GM front (+Z, left) + UAW rear (-Z, right) so UAW stays in clean rear area & GM sits high above bolts!
    uaw_gm_r = make_uaw_gm_endplate(w=820, h=360, flip_order=False)
    uaw_gm_l = make_uaw_gm_endplate(w=820, h=360, flip_order=True)
    for side in (+1.0, -1.0):
        ep_out = m_endplate_l_out if side > 0 else m_endplate_r_out
        ep_img = uaw_gm_l if side > 0 else uaw_gm_r
        proj_decal(
            rgb, pos, nrm, mask, ep_img,
            center_3d=(0.892 * side, 1.044, -2.095),
            right_3d=(0.0, 0.0, -side),
            down_3d=(0.0, -1.0, 0.0),
            n_dir=(side, 0.0, 0.0),
            w_m=0.215, h_m=0.094, min_ndot=0.50, max_depth=0.06,
            region_mask=ep_out,
        )

    # 11. Seam dilation (auffuellen) & LANCZOS downsample 4096 -> 2048
    print("Dilating UV island seams (auffuellen) & downsampling 4096 -> 2048 ...")
    rgb = auffuellen(rgb, mask, schritte=12)

    out_im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB").resize(
        (N, N), Image.LANCZOS
    )
    out_path = os.path.join(ORD, "c6r_livree_compuware.webp")
    out_im.save(out_path, "WEBP", quality=88, method=6)
    print(f"Wrote livery -> {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB)")
    return out_path


def main():
    build_compuware_livery()
    build_silver_wheel()
    return 0


if __name__ == "__main__":
    sys.exit(main())
