#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Replaces all real-world brand names & logos on the v2.0.44 vecarz cars
(ferrari499p, amggt3evo, corvettec8r) with authentic fictional motorsport equivalents
while preserving original livery graphics, colors, typography feel, and UV orientations.

Run standalone:
  python -B tools/debrand_v2044_liveries.py
Or called from tools/import_downloads_v2044.py before Cycles rendering.
"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)

FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"
FONT_BI = r"C:\Windows\Fonts\arialbi.ttf"
FONT_IMPACT = r"C:\Windows\Fonts\impact.ttf"
FONT_GEORGIA_BI = r"C:\Windows\Fonts\georgiaz.ttf"


def _font(path, sz):
    try:
        return ImageFont.truetype(path, max(6, int(round(sz))))
    except Exception:
        return ImageFont.load_default()


def _border_color(im, box, pad=3):
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    w, h = im.size
    arr = np.asarray(im)
    samples = []
    for y in (max(0, y0 - pad), min(h - 1, y1 + pad)):
        if x1 > x0:
            samples.append(arr[y, max(0, x0):min(w, x1)])
    for x in (max(0, x0 - pad), min(w - 1, x1 + pad)):
        if y1 > y0:
            samples.append(arr[max(0, y0):min(h, y1), x])
    if not samples:
        return (20, 20, 20, 255) if arr.shape[-1] == 4 else (20, 20, 20)
    flat = np.concatenate(samples, axis=0)
    med = np.median(flat, axis=0).astype(int)
    return tuple(int(c) for c in med)


def _fill_box(im, box, bg=None):
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    if bg is None:
        bg = _border_color(im, box)
    if len(bg) == 3 and im.mode == "RGBA":
        bg = (*bg, 255)
    ImageDraw.Draw(im).rectangle([x0, y0, x1, y1], fill=bg)
    return bg


def _fill_rot_rect(im, cx, cy, rw, rh, angle_deg, bg=None):
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    hw, hh = rw * 0.5, rh * 0.5
    pts = [
        (cx + dx * ca - dy * sa, cy + dx * sa + dy * ca)
        for dx, dy in ((-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh))
    ]
    if bg is None:
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        bg = _border_color(im, (min(xs), min(ys), max(xs), max(ys)))
    if len(bg) == 3 and im.mode == "RGBA":
        bg = (*bg, 255)
    ImageDraw.Draw(im).polygon(pts, fill=bg)
    return bg


def _paste_text_rot(im, cx, cy, rw, rh, text, fg, angle_deg=0.0, font_path=FONT_BOLD,
                    bg=None, flip_x=False, flip_y=False, stretch_x=1.0,
                    outline=None, fill_bg=True, border_col=None, border_w=0):
    if fill_bg:
        _fill_rot_rect(im, cx, cy, rw, rh, angle_deg, bg=bg)
    S = 2
    cw = max(16, int(round(rw * S)))
    ch = max(16, int(round(rh * S)))
    tmp = Image.new("RGBA", (cw * 2, ch * 2), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    lines = text.split("\n")
    fsz = max(8, int(ch * (0.78 if len(lines) == 1 else 0.42)))
    fnt = _font(font_path, fsz)
    for _ in range(18):
        widths, tot_h = [], 0
        for ln in lines:
            bb = td.textbbox((0, 0), ln, font=fnt)
            widths.append(bb[2] - bb[0])
            tot_h += bb[3] - bb[1]
        if len(lines) > 1:
            tot_h += int(fsz * 0.14) * (len(lines) - 1)
        if max(widths) * stretch_x <= cw * 0.88 and tot_h <= ch * 0.84:
            break
        fsz = max(6, int(fsz * 0.90))
        fnt = _font(font_path, fsz)

    bw = max(16, int(round(cw / max(0.3, stretch_x))))
    patch = Image.new("RGBA", (bw, ch), (0, 0, 0, 0))
    pd = ImageDraw.Draw(patch)
    if border_col and border_w > 0:
        pd.rectangle([border_w, border_w, bw - 1 - border_w, ch - 1 - border_w], outline=border_col, width=border_w * S)

    line_metrics, tot_h = [], 0
    for ln in lines:
        bb = pd.textbbox((0, 0), ln, font=fnt)
        lw, lh = bb[2] - bb[0], bb[3] - bb[1]
        line_metrics.append((ln, bb, lw, lh))
        tot_h += lh
    gap = int(fsz * 0.12) if len(lines) > 1 else 0
    tot_h += gap * (len(lines) - 1)
    y_cur = (ch - tot_h) * 0.5
    fg_rgba = (*fg[:3], fg[3] if len(fg) > 3 else 255)

    for ln, bb, lw, lh in line_metrics:
        x_cur = (bw - lw) * 0.5 - bb[0]
        y_draw = y_cur - bb[1]
        if outline:
            for ox in (-S, 0, S):
                for oy in (-S, 0, S):
                    if ox or oy:
                        pd.text((x_cur + ox, y_draw + oy), ln, font=fnt, fill=outline)
        pd.text((x_cur, y_draw), ln, font=fnt, fill=fg_rgba)
        y_cur += lh + gap

    if abs(stretch_x - 1.0) > 1e-3:
        patch = patch.resize((cw, ch), Image.Resampling.LANCZOS)
    if flip_x:
        patch = patch.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if flip_y:
        patch = patch.transpose(Image.Transpose.FLIP_TOP_BOTTOM)

    patch1 = patch.resize((max(4, int(round(rw))), max(4, int(round(rh)))), Image.Resampling.LANCZOS)
    if abs(angle_deg) > 1e-3:
        patch1 = patch1.rotate(-angle_deg, resample=Image.Resampling.BICUBIC, expand=True)

    im.alpha_composite(patch1, (int(round(cx - patch1.width * 0.5)), int(round(cy - patch1.height * 0.5))))


def _draw_arc_text(im, cx, cy, radius, start_deg, end_deg, text, fg, font_path=FONT_IMPACT,
                   font_size=34, inward=False, outline=None):
    fnt = _font(font_path, font_size * 2)
    n = len(text)
    if n == 0:
        return
    fg_rgba = (*fg[:3], fg[3] if len(fg) > 3 else 255)
    for i, ch in enumerate(text):
        if ch == " ":
            continue
        t = (i + 0.5) / n
        ang = start_deg + (end_deg - start_deg) * t
        rad = math.radians(ang)
        px = cx + radius * math.cos(rad)
        py = cy + radius * math.sin(rad)

        sz = font_size * 4
        gp = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
        gd = ImageDraw.Draw(gp)
        bb = gd.textbbox((0, 0), ch, font=fnt)
        gw, gh = bb[2] - bb[0], bb[3] - bb[1]
        gx = (sz - gw) * 0.5 - bb[0]
        gy = (sz - gh) * 0.5 - bb[1]
        if outline:
            for ox in (-2, 0, 2):
                for oy in (-2, 0, 2):
                    if ox or oy:
                        gd.text((gx + ox, gy + oy), ch, font=fnt, fill=outline)
        gd.text((gx, gy), ch, font=fnt, fill=fg_rgba)
        rot_cw = (ang + 90.0) if not inward else (ang - 90.0)
        gp = gp.rotate(-rot_cw, resample=Image.Resampling.BICUBIC)
        gp = gp.resize((sz // 2, sz // 2), Image.Resampling.LANCZOS)
        im.alpha_composite(gp, (int(round(px - gp.width * 0.5)), int(round(py - gp.height * 0.5))))


def _draw_checkered_badge(im, cx, cy, r, angle_deg=0.0, col_a=(248, 214, 24, 255), col_b=(18, 22, 30, 255)):
    S = 2
    sz = max(16, int(round(r * 2 * S)))
    p = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    d = ImageDraw.Draw(p)
    d.ellipse([2, 2, sz - 3, sz - 3], fill=col_a, outline=(245, 248, 255, 255), width=3)
    m = int(sz * 0.22)
    cell = max(4, (sz - 2 * m) // 4)
    for gy in range(4):
        for gx in range(4):
            if (gx + gy) % 2 == 0:
                d.rectangle([m + gx * cell, m + gy * cell, m + (gx + 1) * cell, m + (gy + 1) * cell], fill=col_b)
    mask = Image.new("L", (sz, sz), 0)
    ImageDraw.Draw(mask).ellipse([2, 2, sz - 3, sz - 3], fill=255)
    p.putalpha(mask)
    p = p.resize((sz // 2, sz // 2), Image.Resampling.LANCZOS)
    if abs(angle_deg) > 1e-3:
        p = p.rotate(-angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
    im.alpha_composite(p, (int(round(cx - p.width * 0.5)), int(round(cy - p.height * 0.5))))


def _draw_fr_shield(im, cx, cy, w, h, angle_deg=0.0):
    S = 4
    pw, ph = max(24, int(round(w * S))), max(24, int(round(h * S)))
    p = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    d = ImageDraw.Draw(p)
    pts = [
        (pw * 0.08, ph * 0.08),
        (pw * 0.92, ph * 0.08),
        (pw * 0.90, ph * 0.58),
        (pw * 0.50, ph * 0.94),
        (pw * 0.10, ph * 0.58),
    ]
    d.polygon(pts, fill=(248, 212, 18, 255), outline=(22, 22, 22, 255))
    bar_h = max(4, int(ph * 0.12))
    d.rectangle([int(pw * 0.12), int(ph * 0.10), int(pw * 0.37), int(ph * 0.10) + bar_h], fill=(22, 138, 56, 255))
    d.rectangle([int(pw * 0.37), int(ph * 0.10), int(pw * 0.63), int(ph * 0.10) + bar_h], fill=(248, 248, 248, 255))
    d.rectangle([int(pw * 0.63), int(ph * 0.10), int(pw * 0.88), int(ph * 0.10) + bar_h], fill=(214, 28, 28, 255))
    bolt = [
        (pw * 0.56, ph * 0.28), (pw * 0.32, ph * 0.54), (pw * 0.48, ph * 0.54),
        (pw * 0.40, ph * 0.80), (pw * 0.68, ph * 0.48), (pw * 0.52, ph * 0.48),
    ]
    d.polygon(bolt, fill=(20, 20, 22, 255))
    p = p.resize((max(8, int(round(w))), max(8, int(round(h)))), Image.Resampling.LANCZOS)
    if abs(angle_deg) > 1e-3:
        p = p.rotate(-angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
    im.alpha_composite(p, (int(round(cx - p.width * 0.5)), int(round(cy - p.height * 0.5))))


def _draw_slanted_omg(im, cx, cy, rw, rh, fg, bg, angle_deg=0.0):
    S = 2
    cw, ch = max(24, int(round(rw * S))), max(10, int(round(rh * S)))
    p = Image.new("RGBA", (cw, ch), (*bg[:3], 255))
    d = ImageDraw.Draw(p)
    fg_c = (*fg[:3], 255)
    bar_area = cw * 0.36
    x_s = cw * 0.04
    skew = ch * 0.24
    for i in range(5):
        bw = (bar_area / 8.0) * (1.35 - 0.12 * i)
        x0 = x_s + i * (bar_area / 5.2)
        pts = [
            (x0 + skew, ch * 0.16),
            (x0 + skew + bw, ch * 0.16),
            (x0 + bw, ch * 0.84),
            (x0, ch * 0.84),
        ]
        d.polygon(pts, fill=fg_c)
    fnt = _font(FONT_BOLD, int(ch * 0.84))
    tx_box = d.textbbox((0, 0), "OMG", font=fnt)
    tw, th = tx_box[2] - tx_box[0], tx_box[3] - tx_box[1]
    timg = Image.new("RGBA", (max(8, tw + 8), max(8, th + 8)), (0, 0, 0, 0))
    ImageDraw.Draw(timg).text((4 - tx_box[0], 4 - tx_box[1]), "OMG", font=fnt, fill=fg_c)
    target_w = max(8, int(cw * 0.56))
    target_h = max(6, int(ch * 0.72))
    timg = timg.resize((target_w, target_h), Image.Resampling.LANCZOS)
    p.alpha_composite(timg, (int(cw * 0.41), int((ch - target_h) * 0.5)))

    p1 = p.resize((max(8, int(round(rw))), max(6, int(round(rh)))), Image.Resampling.LANCZOS)
    if abs(angle_deg) > 1e-3:
        p1 = p1.rotate(-angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
    im.alpha_composite(p1, (int(round(cx - p1.width * 0.5)), int(round(cy - p1.height * 0.5))))


def _draw_twin_flags(im, cx, cy, w, h, angle_deg=0.0):
    S = 2
    pw, ph = max(24, int(round(w * S))), max(24, int(round(h * S)))
    p = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    d = ImageDraw.Draw(p)
    l_pts = [(pw * 0.48, ph * 0.82), (pw * 0.10, ph * 0.18), (pw * 0.36, ph * 0.12), (pw * 0.50, ph * 0.54)]
    r_pts = [(pw * 0.52, ph * 0.82), (pw * 0.90, ph * 0.18), (pw * 0.64, ph * 0.12), (pw * 0.50, ph * 0.54)]
    d.polygon(l_pts, fill=(32, 34, 38, 255), outline=(228, 232, 238, 255))
    d.polygon(r_pts, fill=(195, 24, 28, 255), outline=(228, 232, 238, 255))
    d.ellipse([pw * 0.24, ph * 0.26, pw * 0.36, ph * 0.38], fill=(242, 244, 248, 255))
    d.ellipse([pw * 0.64, ph * 0.26, pw * 0.76, ph * 0.38], fill=(248, 212, 36, 255))
    p1 = p.resize((max(8, int(round(w))), max(8, int(round(h)))), Image.Resampling.LANCZOS)
    if abs(angle_deg) > 1e-3:
        p1 = p1.rotate(-angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
    im.alpha_composite(p1, (int(round(cx - p1.width * 0.5)), int(round(cy - p1.height * 0.5))))


def _save_webp(im, path, quality=90):
    if im.mode == "RGBA":
        a = np.asarray(im.getchannel("A"))
        if int(a.min()) >= 254:
            im = im.convert("RGB")
    im.save(path, "WEBP", quality=quality, method=6)


# ==============================================================================
# 1. FERRARI 499P LMH -> SCUDERIA ROSSA / FERROTI #50
# ==============================================================================
def debrand_ferrari499p(out_dir):
    # --- tx_body.webp (UV vertically flipped: edit upright via FLIP_TOP_BOTTOM!) ---
    p = os.path.join(out_dir, "tx_body.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        RED = (212, 12, 16, 255)
        BLUE = (24, 72, 152, 255)
        WHT = (246, 246, 248, 255)
        YEL = (246, 198, 20, 255)

        # 1) RICHARD MILLE -> RICCARDO MILO (top sidepod, bottom sidepod, hood vertical)
        # Note: y_new = 1024 - y_orig; original top sloped UP-right -> in y_new slopes DOWN-right (+10.5 deg CW)!
        _paste_text_rot(im, 374, 1024 - 284, 114, 30, "RICCARDO MILO", WHT, angle_deg=10.0, bg=RED, font_path=FONT_BOLD)
        _paste_text_rot(im, 374, 1024 - 512, 114, 30, "RICCARDO MILO", WHT, angle_deg=170.0, bg=RED, font_path=FONT_BOLD)
        _paste_text_rot(im, 788, 1024 - 398, 78, 16, "RICCARDO MILO", WHT, angle_deg=90.0, bg=RED, font_path=FONT_BOLD)

        # 2) Cetilar -> Celaris (left/right cockpit pillars)
        _paste_text_rot(im, 476, 1024 - 315, 62, 26, "Celaris", WHT, angle_deg=10.0, bg=RED, font_path=FONT_BI)
        _paste_text_rot(im, 476, 1024 - 479, 62, 26, "Celaris", WHT, angle_deg=170.0, bg=RED, font_path=FONT_BI)

        # 3) VISTAJET -> VISTAIR (4 places)
        _paste_text_rot(im, 160, 1024 - 97, 62, 18, "VISTAIR", WHT, angle_deg=0.0, bg=(56, 58, 62, 255), font_path=FONT_BI)
        _paste_text_rot(im, 160, 1024 - 700, 62, 18, "VISTAIR", WHT, angle_deg=180.0, bg=(56, 58, 62, 255), font_path=FONT_BI)
        _paste_text_rot(im, 902, 1024 - 210, 56, 16, "VISTAIR", WHT, angle_deg=136.0, bg=(42, 44, 48, 255), font_path=FONT_BI)
        _paste_text_rot(im, 902, 1024 - 585, 56, 16, "VISTAIR", WHT, angle_deg=-136.0, bg=(42, 44, 48, 255), font_path=FONT_BI)

        # 4) MICHELIN blue bumper strips (rear L/R: orig y=74 & y=735!)
        _paste_text_rot(im, 161, 1024 - 74, 52, 16, "MICHALON", WHT, angle_deg=0.0, bg=BLUE, font_path=FONT_BOLD)
        _paste_text_rot(im, 161, 1024 - 735, 52, 16, "MICHALON", WHT, angle_deg=180.0, bg=BLUE, font_path=FONT_BOLD)

        # 5) LARS LARSEN GROUP -> LINDEN GROUP (rear wing endplates)
        _paste_text_rot(im, 44, 1024 - 235, 58, 24, "LINDEN\nGROUP", WHT, angle_deg=0.0, bg=(52, 54, 58, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 44, 1024 - 563, 58, 24, "LINDEN\nGROUP", WHT, angle_deg=180.0, bg=(52, 54, 58, 255), font_path=FONT_BOLD)

        # 6) ADLER -> ALDER (sharkfin L/R + blue nose triangles)
        _paste_text_rot(im, 512, 1024 - 367, 54, 16, "ALDER", WHT, angle_deg=0.0, bg=(54, 56, 60, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 512, 1024 - 427, 54, 16, "ALDER", WHT, angle_deg=180.0, bg=(54, 56, 60, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 906, 1024 - 322, 60, 26, "ALDER", WHT, angle_deg=-54.0, bg=(10, 76, 198, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 906, 1024 - 474, 60, 26, "ALDER", WHT, angle_deg=54.0, bg=(10, 76, 198, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 910, 1024 - 268, 46, 20, "ALDER", WHT, angle_deg=-54.0, bg=(10, 76, 198, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 910, 1024 - 526, 46, 20, "ALDER", WHT, angle_deg=54.0, bg=(10, 76, 198, 255), font_path=FONT_BOLD)

        # 7) GENESYS -> GENEXIS (sidepods + mirrors bottom-right)
        _paste_text_rot(im, 634, 1024 - 266, 50, 18, "GENEXIS", WHT, angle_deg=0.0, bg=RED, font_path=FONT_BOLD)
        _paste_text_rot(im, 634, 1024 - 528, 50, 18, "GENEXIS", WHT, angle_deg=180.0, bg=RED, font_path=FONT_BOLD)
        _paste_text_rot(im, 878, 1024 - 888, 60, 22, "GENEXIS", WHT, angle_deg=0.0, bg=RED, font_path=FONT_BOLD)
        _paste_text_rot(im, 1004, 1024 - 884, 56, 20, "GENEXIS", WHT, angle_deg=90.0, bg=RED, font_path=FONT_BOLD)

        # 8) WEC badges -> WSC
        _paste_text_rot(im, 600, 1024 - 118, 50, 18, "WSC", (20, 28, 42, 255), angle_deg=0.0, bg=WHT, font_path=FONT_BI)
        _paste_text_rot(im, 600, 1024 - 678, 50, 18, "WSC", (20, 28, 42, 255), angle_deg=180.0, bg=WHT, font_path=FONT_BI)
        _paste_text_rot(im, 864, 1024 - 398, 42, 16, "WSC", (20, 28, 42, 255), angle_deg=90.0, bg=WHT, font_path=FONT_BI)

        # 9) Prancing Horse shields -> Scuderia Rossa 'FR' golden lightning shield
        _fill_box(im, (710, 1024 - 242, 734, 1024 - 214), bg=RED)
        _draw_fr_shield(im, 722, 1024 - 228, 22, 26, angle_deg=0.0)
        _fill_box(im, (710, 1024 - 584, 734, 1024 - 556), bg=RED)
        _draw_fr_shield(im, 722, 1024 - 570, 22, 26, angle_deg=180.0)
        _fill_box(im, (934, 1024 - 408, 952, 1024 - 388), bg=YEL)
        _draw_fr_shield(im, 943, 1024 - 398, 16, 18, angle_deg=90.0)

        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)

    # --- tx_bottom.webp: two vertical blue MICHELIN stickers on front splitter ---
    p = os.path.join(out_dir, "tx_bottom.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        BLUE = (24, 72, 152, 255)
        WHT = (246, 246, 248, 255)
        _paste_text_rot(im, 17, 232, 52, 14, "MICHALON", WHT, angle_deg=90.0, bg=BLUE, flip_y=True)
        _paste_text_rot(im, 386, 232, 52, 14, "MICHALON", WHT, angle_deg=90.0, bg=BLUE, flip_y=True)
        _save_webp(im, p)

    # --- tx_glass.webp: curved Ferrari windshield banner -> FERROTI ---
    # Work directly in upright FLIP_TOP_BOTTOM coords!
    p = os.path.join(out_dir, "tx_glass.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        arr = np.asarray(im).copy()
        yy, xx = np.mgrid[0:1024, 0:1024]
        BLK = (14, 14, 16, 255)

        # In FLIP_TOP_BOTTOM coords:
        # 1) Yellow banner sits near TOP (y_new = 30..215, x = 70..565), curving DOWNWARD around center (320, -170)
        #    Its inner yellow band is at radius r in [272, 378] from (320, -170)!
        r_yel = np.hypot(xx - 320.0, yy - (-170.0))
        # Mask ONLY inside the yellow banner band where dark letters live (y_new in 58..208, x in 125..505)
        # Keep the thin black outer/inner border lines of the banner (r < 276 or r > 372)
        m_yel = (r_yel >= 278) & (r_yel <= 368) & (xx >= 122) & (xx <= 510) & (yy >= 55) & (yy <= 208)
        dark_yel = m_yel & ((arr[:, :, 0] < 225) | (arr[:, :, 1] < 155))
        arr[dark_yel, 0] = 248
        arr[dark_yel, 1] = 182
        arr[dark_yel, 2] = 0

        # 2) Top-right white windshield decal sits at y_new = 670..788, x = 515..888 (keep striped strip y_new = 656..692?
        #    Wait: in orig grid, 'Ferrari' was y_orig=242..328 -> y_new=696..782; striped bar was y_orig=330..366 -> y_new=658..694!)
        m_wht = (xx >= 515) & (xx <= 892) & (yy >= 686) & (yy <= 792)
        dark_wht = m_wht & (arr[:, :, 0] < 230)
        arr[dark_wht, :3] = 255
        im = Image.fromarray(arr, "RGBA")

        # Draw crisp arched 'FERROTI' centered inside the yellow banner
        _draw_arc_text(im, 320, -170, 316, 118, 62, "FERROTI", BLK, font_path=FONT_GEORGIA_BI, font_size=48, inward=True)
        d = ImageDraw.Draw(im)
        for rad_u in range(344, 352):
            pts = [(320 + rad_u * math.cos(math.radians(a)), -170 + rad_u * math.sin(math.radians(a))) for a in range(62, 119, 2)]
            d.line(pts, fill=BLK, width=2)

        # Draw matching arched 'FERROTI' on the white banner (center=(708, 398), r=342, angles 118..62 deg, inward=True!)
        _draw_arc_text(im, 708, 398, 344, 118, 62, "FERROTI", BLK, font_path=FONT_GEORGIA_BI, font_size=44, inward=True)
        for rad_u in range(304, 312):
            pts = [(708 + rad_u * math.cos(math.radians(a)), 398 + rad_u * math.sin(math.radians(a))) for a in range(62, 119, 2)]
            d.line(pts, fill=BLK, width=2)

        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)

    # --- tx_ext_tyre.webp: MICHELIN + Michelin Man -> MICHALON + checkered racing icon ---
    p = os.path.join(out_dir, "tx_ext_tyre.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        arr = np.asarray(im).copy()
        yy, xx = np.mgrid[0:1024, 0:1024]
        rr = np.hypot(xx - 512.0, yy - 512.0)
        ang = np.degrees(np.arctan2(yy - 512.0, xx - 512.0))
        RUB = np.array([34, 34, 36], dtype=np.uint8)
        # Cleanly paint out ENTIRE old decal + Michelin Man dark outlines across both top & bottom sidewall sectors!
        top_sec = (rr >= 362) & (rr <= 496) & (ang >= -138) & (ang <= -42)
        bot_sec = (rr >= 362) & (rr <= 496) & (ang >= 42) & (ang <= 138)
        arr[top_sec | bot_sec, :3] = RUB
        # Soften embossed MICHELIN letters on right sidewall
        emb = (rr >= 412) & (rr <= 488) & (ang >= -30) & (ang <= 45)
        arr[emb, :3] = RUB
        im = Image.fromarray(arr, "RGBA")

        d = ImageDraw.Draw(im)
        BLUE_T = (16, 84, 174, 255)
        YEL_T = (242, 206, 28, 255)
        WHT = (248, 250, 255, 255)
        for base_a in (-90.0, 90.0):
            pts_out = [(512 + 474 * math.cos(math.radians(base_a + da)), 512 + 474 * math.sin(math.radians(base_a + da))) for da in range(-22, 22, 2)]
            pts_in = [(512 + 422 * math.cos(math.radians(base_a + da)), 512 + 422 * math.sin(math.radians(base_a + da))) for da in range(20, -24, -2)]
            d.polygon(pts_out + pts_in, fill=BLUE_T, outline=WHT)
            pts_y = [(512 + 430 * math.cos(math.radians(base_a + da)), 512 + 430 * math.sin(math.radians(base_a + da))) for da in range(-20, 20, 2)]
            d.line(pts_y, fill=YEL_T, width=4)
            if base_a < 0:
                _draw_arc_text(im, 512, 512, 452, base_a - 18, base_a + 18, "MICHALON", WHT, font_path=FONT_IMPACT, font_size=34)
                bx = 512 + 448 * math.cos(math.radians(base_a + 27))
                by = 512 + 448 * math.sin(math.radians(base_a + 27))
                _draw_checkered_badge(im, bx, by, 25, angle_deg=base_a + 116)
            else:
                _draw_arc_text(im, 512, 512, 452, base_a + 18, base_a - 18, "MICHALON", WHT, font_path=FONT_IMPACT, font_size=34, inward=True)
                bx = 512 + 448 * math.cos(math.radians(base_a + 27))
                by = 512 + 448 * math.sin(math.radians(base_a + 27))
                _draw_checkered_badge(im, bx, by, 25, angle_deg=base_a - 64)

        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)

    # --- tx_rims.webp & tx_wheels.webp ---
    for fname in ("tx_rims.webp", "tx_wheels.webp"):
        p = os.path.join(out_dir, fname)
        if not os.path.isfile(p):
            continue
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        BLK = (16, 16, 18, 255)
        WHT = (242, 244, 248, 255)
        for cx in (268, 574, 882):
            _paste_text_rot(im, cx, 1024 - 235, 92, 26, "OR RACING", WHT, angle_deg=0.0, bg=BLK, font_path=FONT_BOLD)
        arr = np.asarray(im).copy()
        yy, xx = np.mgrid[0:1024, 0:1024]
        rr = np.hypot(xx - 255.0, yy - 269.0)
        ring = (rr >= 186) & (rr <= 252) & (xx <= 508) & (yy >= 12) & (yy <= 520)
        arr[ring, :3] = (20, 20, 22)
        im = Image.fromarray(arr, "RGBA")
        _draw_arc_text(im, 255, 269, 218, -145, -80, "MICHALON", (180, 205, 240, 255), font_path=FONT_IMPACT, font_size=18)
        _draw_arc_text(im, 255, 269, 218, 35, 100, "MICHALON", (180, 205, 240, 255), font_path=FONT_IMPACT, font_size=18, inward=True)
        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)

    # --- tx_caliper.webp ---
    p = os.path.join(out_dir, "tx_caliper.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _paste_text_rot(im, 661, 1024 - 842, 146, 36, "brambo", (215, 22, 22, 255), angle_deg=90.0, bg=(86, 88, 90, 255), font_path=FONT_BI)
        _paste_text_rot(im, 574, 1024 - 845, 62, 24, "OHLINA", (20, 24, 34, 255), angle_deg=0.0, bg=(165, 126, 20, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 874, 1024 - 578, 60, 24, "OHLINA", (20, 24, 34, 255), angle_deg=90.0, bg=(165, 126, 20, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 606, 1024 - 704, 78, 26, "MoTeK", (245, 245, 248, 255), angle_deg=90.0, bg=(22, 22, 24, 255), font_path=FONT_BI)
        _paste_text_rot(im, 25, 1024 - 792, 58, 20, "OREXA", (34, 34, 36, 255), angle_deg=90.0, bg=(195, 198, 200, 255), font_path=FONT_BOLD)
        _paste_text_rot(im, 916, 1024 - 52, 92, 34, "STAUFER", (210, 188, 150, 255), angle_deg=0.0, bg=(16, 16, 18, 255), font_path=FONT_BI)
        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)

    # --- tx_logo_cos.webp ---
    p = os.path.join(out_dir, "tx_logo_cos.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        w, h = im.size
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        _paste_text_rot(im, w * 0.5, h * 0.5, w * 0.54, h * 0.22, "CORSVOR", (228, 232, 236, 255),
                        outline=(90, 94, 98, 255), fill_bg=False, font_path=FONT_BOLD)
        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)

    # --- tx_sw_switches.webp: steering wheel center Ferrari prancing horse shield -> golden FR shield ---
    p = os.path.join(out_dir, "tx_sw_switches.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        # Shield sits UPRIGHT in PIL coords at X=[63..164], Y=[16..165] on pure black background
        _fill_box(im, (52, 8, 178, 176), bg=(0, 0, 0, 255))
        _draw_fr_shield(im, 114, 94, 102, 134, angle_deg=0.0)
        _save_webp(im, p)


# ==============================================================================
# 2. MERCEDES-AMG GT3 EVO 2020 -> ///OMG GT3 EVO
# ==============================================================================
def debrand_amggt3evo(out_dir):
    # --- tx_mi_mercedes_amg_gt3_evo_livery.webp (UV flipped vertically!) ---
    p = os.path.join(out_dir, "tx_mi_mercedes_amg_gt3_evo_livery.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        ORG = (176, 80, 14, 255)
        DRK = (36, 36, 38, 255)
        SIL = (214, 218, 222, 255)

        # 1) Giant rear wing blade banner (orig x=632..674, y=28..342 -> y_new=682..996)
        _draw_slanted_omg(im, 650, 1024 - 185, 320, 52, SIL, DRK, angle_deg=-90.0)
        # 2) Rear bumper thin strip (orig x=330..396, y=108..122)
        _draw_slanted_omg(im, 363, 1024 - 115, 72, 15, ORG, DRK, angle_deg=180.0)
        # 3) Front left fender strip (orig x=162..176, y=718..786)
        _draw_slanted_omg(im, 169, 1024 - 752, 74, 15, ORG, DRK, angle_deg=90.0)
        # 4) Front right fender strip (orig x=545..559, y=724..792)
        _draw_slanted_omg(im, 552, 1024 - 758, 74, 15, ORG, DRK, angle_deg=-90.0)
        # 5) Front hood tiny logo (orig x=340..384, y=950..964)
        _draw_slanted_omg(im, 362, 1024 - 956, 48, 14, DRK, ORG, angle_deg=180.0)
        # 6) Rear wing endplates (two orange boxes: orig y=828 & y=886 — upright in FLIP_TOP_BOTTOM!)
        _draw_slanted_omg(im, 792, 1024 - 828, 78, 22, DRK, ORG, angle_deg=0.0)
        _draw_slanted_omg(im, 792, 1024 - 886, 78, 22, DRK, ORG, angle_deg=0.0)

        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)

    # --- tx_mi_mercedes_amg_gt3_evo_grille_logo.webp ---
    p = os.path.join(out_dir, "tx_mi_mercedes_amg_gt3_evo_grille_logo.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        # Bottom-right ///AMG sits at orig y=932..978 (shifted down from 945 -> 956, rh=50)
        _draw_slanted_omg(im, 844, 1024 - 956, 330, 52, (22, 24, 28, 255), (154, 158, 162, 255), angle_deg=180.0)
        cx, cy = 256, 1024 - 768
        d = ImageDraw.Draw(im)
        d.ellipse([cx - 216, cy - 216, cx + 216, cy + 216], fill=(18, 20, 24, 255), outline=(218, 220, 224, 255), width=14)
        d.ellipse([cx - 142, cy - 142, cx + 142, cy + 142], fill=(16, 18, 22, 255), outline=(218, 220, 224, 255), width=10)
        star = []
        for k in range(8):
            a = math.radians(-90 + k * 45)
            r = 128 if k % 2 == 0 else 28
            star.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        d.polygon(star, fill=(224, 228, 232, 255))
        _draw_arc_text(im, cx, cy, 176, -138, -42, "MERCORA", (226, 230, 234, 255), font_path=FONT_BOLD, font_size=40)
        _draw_arc_text(im, cx, cy, 176, 122, 58, "BENT", (226, 230, 234, 255), font_path=FONT_BOLD, font_size=40, inward=True)

        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)

    # --- tx_mi_mercedes_amg_gt3_evo_tyre_inst.webp ---
    p = os.path.join(out_dir, "tx_mi_mercedes_amg_gt3_evo_tyre_inst.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        arr = np.asarray(im).copy()
        yy, xx = np.mgrid[0:1024, 0:1024]
        cx, cy = 586.0, 1024.0 - 504.0
        rr = np.hypot(xx - cx, yy - cy)
        ang = np.degrees(np.arctan2(yy - cy, xx - cx))
        mask_m = (rr >= 330) & (rr <= 450) & (ang >= -66) & (ang <= 25) & ((arr[:, :, 0] > 55) | (arr[:, :, 1] > 55) | (arr[:, :, 2] > 65))
        arr[mask_m, :3] = (28, 28, 30)
        im = Image.fromarray(arr, "RGBA")

        d = ImageDraw.Draw(im)
        BLUE_T = (24, 96, 186, 255)
        WHT = (245, 248, 255, 255)
        pts_out = [(cx + 412 * math.cos(math.radians(a)), cy + 412 * math.sin(math.radians(a))) for a in range(-44, 18, 2)]
        pts_in = [(cx + 346 * math.cos(math.radians(a)), cy + 346 * math.sin(math.radians(a))) for a in range(16, -46, -2)]
        d.polygon(pts_out + pts_in, fill=BLUE_T, outline=(95, 105, 118, 255))
        _draw_arc_text(im, cx, cy, 380, -38, 12, "MICHALON", WHT, font_path=FONT_IMPACT, font_size=40)
        bx = cx + 380 * math.cos(math.radians(-52))
        by = cy + 380 * math.sin(math.radians(-52))
        _draw_checkered_badge(im, bx, by, 30, angle_deg=38)

        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        _save_webp(im, p)


# ==============================================================================
# 3. CHEVROLET CORVETTE C8.R GT3 TF SPORT -> CORVARA / SOLANGOL / TR SPORT #81
# ==============================================================================
def debrand_corvettec8r(out_dir):
    # --- tx_body.webp (UPRIGHT in PIL!) ---
    p = os.path.join(out_dir, "tx_body.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        YEL = (246, 206, 28, 255)
        YEL_L = (244, 212, 66, 255)
        BLK = (18, 18, 20, 255)
        RED = (210, 24, 26, 255)
        WHT = (246, 246, 248, 255)
        GRY = (64, 66, 70, 255)

        # 1) Sonangol -> Solangol (6 locations, exact centers!)
        _paste_text_rot(im, 232, 198, 118, 34, "Solangol", BLK, angle_deg=-8.5, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 813, 816, 118, 34, "Solangol", BLK, angle_deg=97.5, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 82, 976, 62, 18, "Solangol", BLK, angle_deg=9.0, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 354, 964, 62, 18, "Solangol", BLK, angle_deg=-9.0, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 68, 882, 52, 16, "Solangol", BLK, angle_deg=176.0, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 342, 858, 52, 16, "Solangol", BLK, angle_deg=182.0, bg=YEL, font_path=FONT_BOLD)

        # 2) DHL -> DXL
        _paste_text_rot(im, 312, 148, 56, 18, "DXL", RED, angle_deg=-8.5, bg=YEL, font_path=FONT_BI)
        _paste_text_rot(im, 864, 700, 56, 18, "DXL", RED, angle_deg=97.5, bg=YEL, font_path=FONT_BI)

        # 3) GOOD YEAR -> GOOD RACE (all 6 locations!)
        _paste_text_rot(im, 232, 228, 98, 22, "GOOD RACE", BLK, angle_deg=-8.5, bg=YEL, font_path=FONT_BI)
        _paste_text_rot(im, 782, 804, 98, 22, "GOOD RACE", BLK, angle_deg=97.5, bg=YEL, font_path=FONT_BI)
        _paste_text_rot(im, 95, 348, 76, 18, "GOOD RACE", BLK, angle_deg=72.0, bg=YEL, font_path=FONT_BI)
        _paste_text_rot(im, 666, 922, 76, 20, "GOOD RACE", BLK, angle_deg=16.0, bg=YEL, font_path=FONT_BI)
        _paste_text_rot(im, 275, 564, 62, 16, "GOOD RACE", BLK, angle_deg=-86.0, bg=YEL, font_path=FONT_BI)
        _paste_text_rot(im, 496, 260, 56, 16, "GOOD RACE", BLK, angle_deg=-4.0, bg=YEL, font_path=FONT_BI)

        # 4) REP LAY -> REC PLAY (all 5 locations, slightly larger boxes so zero original letters remain!)
        _paste_text_rot(im, 174, 288, 40, 34, "REC\nPLAY", BLK, angle_deg=-6.0, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 722, 846, 40, 34, "REC\nPLAY", BLK, angle_deg=96.0, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 462, 378, 40, 32, "REC\nPLAY", BLK, angle_deg=100.0, bg=YEL_L, font_path=FONT_BOLD)
        _paste_text_rot(im, 462, 624, 42, 34, "REC\nPLAY", BLK, angle_deg=86.0, bg=YEL_L, font_path=FONT_BOLD)
        _paste_text_rot(im, 718, 414, 40, 32, "REC\nPLAY", BLK, angle_deg=-90.0, bg=YEL_L, font_path=FONT_BOLD)

        # 5) SKYLIMITEVENTS.COM -> SKYLINEVENTS.ORG
        _paste_text_rot(im, 322, 271, 90, 26, "SKYLINEVENTS.ORG\nYOUR WAY TO TRACK", BLK,
                        angle_deg=-8.0, bg=YEL, border_col=BLK, border_w=1, font_path=FONT_BOLD)
        _paste_text_rot(im, 742, 698, 90, 26, "SKYLINEVENTS.ORG\nYOUR WAY TO TRACK", BLK,
                        angle_deg=98.0, bg=YEL, border_col=BLK, border_w=1, font_path=FONT_BOLD)

        # 6) #VISITANGOLA -> #VISITANGORA (shifted to cover original completely!)
        _paste_text_rot(im, 578, 390, 86, 22, "#VISITANGORA", BLK, angle_deg=164.0, bg=YEL_L, font_path=FONT_IMPACT)
        _paste_text_rot(im, 580, 619, 86, 22, "#VISITANGORA", BLK, angle_deg=16.0, bg=YEL_L, font_path=FONT_IMPACT)

        # 7) FIA -> FMS & tiny WEC -> WSC
        _paste_text_rot(im, 349, 210, 26, 14, "FMS", BLK, angle_deg=-8.0, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 804, 672, 26, 14, "FMS", BLK, angle_deg=98.0, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 666, 502, 26, 14, "FMS", BLK, angle_deg=-90.0, bg=YEL_L, font_path=FONT_BOLD)
        _paste_text_rot(im, 616, 298, 36, 14, "WSC", BLK, angle_deg=-72.0, bg=WHT, font_path=FONT_BI)

        # 8) TF SPORT -> TR SPORT (giant white rear wing blade)
        _paste_text_rot(im, 566, 800, 178, 56, "SPORT", WHT, angle_deg=-90.0, bg=GRY, font_path=FONT_BOLD)
        _paste_text_rot(im, 566, 932, 92, 68, "TR", WHT, angle_deg=-90.0, bg=GRY, font_path=FONT_BOLD)

        # 9) Underlined 'B' rear bumper badges -> 'R'
        _paste_text_rot(im, 42, 344, 38, 34, "R", BLK, angle_deg=76.0, bg=YEL, font_path=FONT_BOLD)
        _paste_text_rot(im, 668, 968, 40, 36, "R", BLK, angle_deg=12.0, bg=YEL, font_path=FONT_BOLD)

        # 10) Crossed-flags Corvette crests -> stylized twin racing flags
        _fill_box(im, (192, 12, 304, 108), bg=(44, 46, 50, 255))
        _draw_twin_flags(im, 248, 56, 96, 82, angle_deg=0.0)
        _fill_box(im, (562, 42, 696, 152), bg=(54, 56, 60, 255))
        _draw_twin_flags(im, 628, 98, 118, 96, angle_deg=0.0)
        _fill_box(im, (400, 468, 444, 520), bg=(56, 58, 62, 255))
        _draw_twin_flags(im, 422, 494, 38, 42, angle_deg=-90.0)

        _save_webp(im, p)

    # --- tx_glass.webp: vertical CORVETTE windshield banner -> CORVARA ---
    p = os.path.join(out_dir, "tx_glass.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        WHT = (244, 246, 250, 255)
        arr = np.asarray(im).copy()
        yy, xx = np.mgrid[0:1024, 0:1024]
        x_curve = 236.0 - 0.00055 * ((yy - 770.0) ** 2)
        m_ban = (yy >= 578) & (yy <= 958) & (np.abs(xx - x_curve) <= 30)
        bright = m_ban & (arr[:, :, 0] > 90)
        arr[bright, :3] = 10
        im = Image.fromarray(arr, "RGBA")
        _draw_arc_text(im, -520, 770, 756, -13.5, 13.5, "CORVARA", WHT, font_path=FONT_BI, font_size=40)
        _save_webp(im, p)

    # --- tx_tire.webp: GOOD YEAR / EAGLE -> GOOD RACE / FALCON ---
    p = os.path.join(out_dir, "tx_tire.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        RUB = (18, 18, 20, 255)
        GOLD = (196, 172, 34, 255)
        _paste_text_rot(im, 300, 162, 296, 94, "GOOD RACE", GOLD, angle_deg=180.0, bg=RUB, font_path=FONT_IMPACT)
        _paste_text_rot(im, 822, 162, 180, 94, "FALCON", GOLD, angle_deg=180.0, bg=RUB, font_path=FONT_IMPACT)
        _paste_text_rot(im, 202, 845, 180, 94, "FALCON", GOLD, angle_deg=0.0, bg=RUB, font_path=FONT_IMPACT)
        _paste_text_rot(im, 724, 845, 296, 94, "GOOD RACE", GOLD, angle_deg=0.0, bg=RUB, font_path=FONT_IMPACT)
        _save_webp(im, p)

    # --- tx_wheelfront.webp & tx_wheelrear.webp: alcon -> alcona ---
    for fname in ("tx_wheelfront.webp", "tx_wheelrear.webp"):
        p = os.path.join(out_dir, fname)
        if not os.path.isfile(p):
            continue
        im = Image.open(p).convert("RGBA")
        _paste_text_rot(im, 988, 176, 68, 24, "alcona", (236, 238, 240, 255), angle_deg=90.0, bg=(148, 146, 140, 255), font_path=FONT_BI)
        _save_webp(im, p)

    # --- tx_cockpit.webp: steering wheel CORVETTE RACING, crossed flags, SAFECRAFT, Racetech ---
    p = os.path.join(out_dir, "tx_cockpit.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        # 1) Top-left Corvette crossed-flags crest -> twin racing flags
        _fill_box(im, (4, 4, 142, 114), bg=(26, 28, 30, 255))
        _draw_twin_flags(im, 72, 58, 118, 92, angle_deg=0.0)
        # 2) Top-center yellow CORVETTE RACING on wheel hub -> CORVARA RACING
        _paste_text_rot(im, 506, 112, 86, 20, "CORVARA\nRACING", (242, 212, 32, 255), angle_deg=0.0, bg=(38, 40, 42, 255), font_path=FONT_BI)
        # 3) SAFECRAFT right-side belt tag -> SAFEGUARD (covers x=930..978, y=462..648)
        _fill_box(im, (928, 464, 982, 650), bg=(30, 32, 36, 255))
        _paste_text_rot(im, 956, 556, 174, 38, "SAFEGUARD", (215, 220, 226, 255), angle_deg=-90.0, bg=(30, 32, 36, 255), font_path=FONT_BOLD)
        # 4) Racetech harness logos -> Raceline (covers exact oblique patches)
        _fill_box(im, (318, 704, 412, 766), bg=(34, 34, 36, 255))
        _paste_text_rot(im, 362, 734, 86, 26, "Raceline", (236, 238, 240, 255), angle_deg=156.0, bg=(34, 34, 36, 255), font_path=FONT_BI)
        _fill_box(im, (606, 704, 702, 766), bg=(34, 34, 36, 255))
        _paste_text_rot(im, 654, 734, 86, 26, "Raceline", (236, 238, 240, 255), angle_deg=-156.0, bg=(34, 34, 36, 255), font_path=FONT_BI)
        _save_webp(im, p)


def debrand_car(cid, out_dir):
    if cid == "ferrari499p":
        debrand_ferrari499p(out_dir)
    elif cid == "amggt3evo":
        debrand_amggt3evo(out_dir)
    elif cid == "corvettec8r":
        debrand_corvettec8r(out_dir)


def main():
    for cid in ("ferrari499p", "amggt3evo", "corvettec8r"):
        d = os.path.join(REPO, "img", "autos", cid)
        if os.path.isdir(d):
            debrand_car(cid, d)
            print(f"  Debranded {cid} textures cleanly.")


if __name__ == "__main__":
    main()
