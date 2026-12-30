#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.19 — Systematic Fleet De-Branding (Marque-Specific Emblems & Varied Motorsport Sponsors):
Each Speed-Dreams marque gets its OWN authentic emblem & diverse motorsport sponsor palette (no Omega spam!):
  - Vulture  (corvettec7, corvettec6r): drops 3D Crossed Flags on C7; Vulture 'V' chevron + V6.R +
                                        Solangol / Cortex / Kronos / Apex / Franelli on C6.R
  - Cavallo  (ferrari512bb, ferrari499p, ferrarisf26): yellow/black Italian tricolore 'C' CAVALLO shield +
                                        Solangol / Cortex / Alder / Vistair / Monza 0.0% / Valenti / Genexis
  - Boxer    (p992gt3r):                gold/red/black striped BOXER 'B' shield
  - Vektor   (audirs5):                 VEKTOR SPORT grille cleanup (4 rings & real sponsors wiped)
  - Bavaria  (bmwm4gt3):                clean brake calipers (alcon wiped)

Usage:
    python tools/debrand_fleet_v2119.py
"""
import json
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


def _fnt(sz, kind="bold"):
    paths = {
        "bold": ("C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf", "DejaVuSans-Bold.ttf"),
        "italic": ("C:/Windows/Fonts/arialbi.ttf", "C:/Windows/Fonts/ariblk.ttf", "DejaVuSans-BoldOblique.ttf"),
        "narrow": ("C:/Windows/Fonts/impact.ttf", "C:/Windows/Fonts/ariblk.ttf", "DejaVuSans-Bold.ttf"),
        "serif": ("C:/Windows/Fonts/georgiab.ttf", "C:/Windows/Fonts/timesbd.ttf", "DejaVuSerif-Bold.ttf"),
    }.get(kind, ("C:/Windows/Fonts/ariblk.ttf",))
    for p in paths:
        try:
            return ImageFont.truetype(p, sz)
        except OSError:
            pass
    return ImageFont.load_default()


def _text_c(d, box, text, font, fill, stroke_width=0, stroke_fill=None):
    x0, y0, x1, y1 = box
    bb = d.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = x0 + (x1 - x0 - tw) // 2 - bb[0]
    ty = y0 + (y1 - y0 - th) // 2 - bb[1]
    d.text((tx, ty), text, font=font, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)


def _draw_marque_shield(im, box, glyph="C", bg=(242, 204, 24, 255), fg=(18, 20, 24, 255),
                        border=(18, 20, 24, 255), label=None, tricolore=False, stripes=False):
    """Draws a crisp marque-specific motorsport shield (Cavallo 'C', Boxer 'B', Solangol 'S', etc.)."""
    x0, y0, x1, y1 = box
    w, h = max(8, x1 - x0), max(8, y1 - y0)
    d = ImageDraw.Draw(im)
    poly = [
        (x0 + int(w * 0.06), y0 + int(h * 0.04)),
        (x1 - int(w * 0.06), y0 + int(h * 0.04)),
        (x1 - int(w * 0.08), y0 + int(h * 0.66)),
        (x0 + w // 2, y1 - int(h * 0.04)),
        (x0 + int(w * 0.08), y0 + int(h * 0.66)),
    ]
    d.polygon(poly, fill=bg, outline=border)
    if stripes:
        # Classic Boxer quartered crimson/black heritage stripes inside gold shield
        for row in range(3):
            ry = y0 + int(h * (0.14 + row * 0.09))
            d.rectangle([x0 + int(w * 0.52), ry, x1 - int(w * 0.14), ry + max(2, int(h * 0.045))], fill=(198, 24, 30, 255))
            ry2 = y0 + int(h * (0.42 + row * 0.08))
            d.rectangle([x0 + int(w * 0.14), ry2, x0 + int(w * 0.48), ry2 + max(2, int(h * 0.04))], fill=(198, 24, 30, 255))
    if tricolore:
        th = max(2, int(h * 0.04))
        d.rectangle([x0 + int(w * 0.10), y0 + int(h * 0.07), x1 - int(w * 0.10), y0 + int(h * 0.07) + th], fill=(18, 148, 66, 255))
        d.rectangle([x0 + int(w * 0.10), y0 + int(h * 0.07) + th, x1 - int(w * 0.10), y0 + int(h * 0.07) + 2 * th], fill=(246, 248, 250, 255))
        d.rectangle([x0 + int(w * 0.10), y0 + int(h * 0.07) + 2 * th, x1 - int(w * 0.10), y0 + int(h * 0.07) + 3 * th], fill=(214, 24, 34, 255))
    cy0 = y0 + int(h * (0.20 if tricolore else 0.14))
    cy1 = y0 + int(h * (0.72 if label else 0.82))
    _text_c(d, (x0 + int(w * 0.14), cy0, x1 - int(w * 0.14), cy1), glyph,
            _fnt(max(10, int(min(w, cy1 - cy0) * 0.78)), "serif"), fg,
            stroke_width=max(1, w // 48) if stripes else 0, stroke_fill=bg if stripes else None)
    if label:
        _text_c(d, (x0 + int(w * 0.08), y0 + int(h * 0.72), x1 - int(w * 0.08), y1 - int(h * 0.10)),
                label, _fnt(max(8, int(w * 0.17)), "bold"), fg)


def _drop_parts_from_model(car_dir, drop_pred):
    """Surgically removes matching parts from BOTH auto.bin/json and k16 auto_perf.bin/json."""
    for is_perf in (False, True):
        jf = os.path.join(car_dir, "auto_perf.json" if is_perf else "auto.json")
        bf = os.path.join(car_dir, "auto_perf.bin" if is_perf else "auto.bin")
        meta, V_old, I_old = bin_kompakt.lesen(jf, bf)
        parts_out, E_list, I_list = [], [], []
        v_off = i_off = dropped = 0
        for t in meta["teile"]:
            if drop_pred(t):
                dropped += 1
                continue
            e0 = int(t.get("ecke0") or 0)
            i0 = int(t["index0"])
            ni = int(t["indizes"])
            idx_local = I_old[i0:i0 + ni].astype(np.int64) + e0
            uniq, inv = np.unique(idx_local, return_inverse=True)
            E_p = V_old[uniq].astype(np.float32)
            I_p = inv.astype(np.uint16)
            nt = dict(t)
            nt["ecke0"] = v_off
            nt["index0"] = i_off
            nt["indizes"] = int(len(I_p))
            parts_out.append(nt)
            E_list.append(E_p)
            I_list.append(I_p)
            v_off += len(E_p)
            i_off += len(I_p)
        if dropped == 0:
            continue
        E_all = np.concatenate(E_list, axis=0)
        I_all = np.concatenate(I_list, axis=0).astype(np.uint16)
        meta["teile"] = parts_out
        meta["ecken"] = int(len(E_all))
        meta["indizes"] = int(len(I_all))
        if is_perf:
            mk, raw = bin_kompakt.packen(meta, E_all, I_all)
        else:
            mk, raw = bin_kompakt.float_bytes(meta, E_all, I_all)
        with open(bf, "wb") as f:
            f.write(raw)
        with open(jf, "w", encoding="utf-8", newline="\n") as f:
            json.dump(mk, f, ensure_ascii=False, indent=1)
        print(f"  [OK] {os.path.basename(car_dir)} ({'perf' if is_perf else 'full'}): dropped {dropped} emblem part(s)", flush=True)


def _prune_tris_from_model(car_dir, part_name, drop_tri_pred):
    """Surgically removes specific triangles (e.g., 3D nose/rear emblem meshes merged into carbon/body) from full & perf bins."""
    for is_perf in (False, True):
        jf = os.path.join(car_dir, "auto_perf.json" if is_perf else "auto.json")
        bf = os.path.join(car_dir, "auto_perf.bin" if is_perf else "auto.bin")
        meta, V_old, I_old = bin_kompakt.lesen(jf, bf)
        parts_out, E_list, I_list = [], [], []
        v_off = i_off = dropped_tris = 0
        for t in meta["teile"]:
            e0 = int(t.get("ecke0") or 0)
            i0 = int(t["index0"])
            ni = int(t["indizes"])
            idx_local = I_old[i0:i0 + ni].astype(np.int64) + e0
            if t.get("name") == part_name:
                tris = idx_local.reshape(-1, 3)
                centroids = V_old[tris, :3].mean(axis=1)
                keep = ~drop_tri_pred(centroids)
                dropped_tris += int((~keep).sum())
                idx_local = tris[keep].reshape(-1)
            uniq, inv = np.unique(idx_local, return_inverse=True)
            E_p = V_old[uniq].astype(np.float32)
            I_p = inv.astype(np.uint16)
            nt = dict(t)
            nt["ecke0"] = v_off
            nt["index0"] = i_off
            nt["indizes"] = int(len(I_p))
            parts_out.append(nt)
            E_list.append(E_p)
            I_list.append(I_p)
            v_off += len(E_p)
            i_off += len(I_p)
        if dropped_tris == 0:
            continue
        E_all = np.concatenate(E_list, axis=0)
        I_all = np.concatenate(I_list, axis=0).astype(np.uint16)
        meta["teile"] = parts_out
        meta["ecken"] = int(len(E_all))
        meta["indizes"] = int(len(I_all))
        if is_perf:
            mk, raw = bin_kompakt.packen(meta, E_all, I_all)
        else:
            mk, raw = bin_kompakt.float_bytes(meta, E_all, I_all)
        with open(bf, "wb") as f:
            f.write(raw)
        with open(jf, "w", encoding="utf-8", newline="\n") as f:
            json.dump(mk, f, ensure_ascii=False, indent=1)
        print(f"  [OK] {os.path.basename(car_dir)} ({'perf' if is_perf else 'full'}): pruned {dropped_tris} emblem tri(s) from {part_name}", flush=True)


def debrand_corvettec7():
    cdir = os.path.join(AUTOS, "corvettec7")
    _drop_parts_from_model(
        cdir,
        lambda t: any(k in t.get("name", "").lower() for k in ("ext_carbon_chrome", "ext_carbon_bronze"))
    )
    # Also prune the 3D carbon backing triangles of the front nose & rear deck Crossed Flags!
    _prune_tris_from_model(
        cdir,
        "chawaii_c7rct3_ext_carbon_SUB0_ext_carbon_0",
        lambda c: (
            ((np.abs(c[:, 0]) < 0.088) & (c[:, 1] > 0.50) & (c[:, 1] < 0.58) & (c[:, 2] > 2.02))
            | ((np.abs(c[:, 0]) < 0.080) & (c[:, 1] > 0.70) & (c[:, 1] < 0.81) & (c[:, 2] < -2.10))
        ),
    )


def debrand_corvettec6r():
    cdir = os.path.join(AUTOS, "corvettec6r")
    # 1. tx_vehicle_exterior_mm_badges.webp: VULTURE sleek silver/red V-chevron + V6.R
    p_b = os.path.join(cdir, "tx_vehicle_exterior_mm_badges.webp")
    if os.path.isfile(p_b):
        im = Image.open(p_b).convert("RGBA")
        W, H = im.size
        d = ImageDraw.Draw(im)
        d.rectangle([int(W * 0.61), int(H * 0.55), int(W * 0.99), int(H * 0.65)], fill=(0, 0, 0, 0))
        _text_c(d, (int(W * 0.62), int(H * 0.55), int(W * 0.98), int(H * 0.64)), "V6.R",
                _fnt(int(H * 0.085), "italic"), (240, 242, 246, 255), stroke_width=3, stroke_fill=(18, 20, 24, 255))
        d.rectangle([int(W * 0.22), int(H * 0.70), int(W * 0.99), int(H * 0.88)], fill=(0, 0, 0, 0))
        d.rectangle([int(W * 0.45), int(H * 0.87), int(W * 0.70), int(H * 0.99)], fill=(0, 0, 0, 0))
        cx, cy = int(W * 0.60), int(H * 0.81)
        # Signature two-tone VULTURE 'V' wings (matching Vulture C8.R silver/crimson V badge!)
        d.polygon([(cx - int(W * 0.12), cy - int(H * 0.08)), (cx, cy + int(H * 0.10)),
                   (cx, cy + int(H * 0.02)), (cx - int(W * 0.06), cy - int(H * 0.08))],
                  fill=(228, 232, 238, 255), outline=(22, 24, 28, 255))
        d.polygon([(cx + int(W * 0.12), cy - int(H * 0.08)), (cx, cy + int(H * 0.10)),
                   (cx, cy + int(H * 0.02)), (cx + int(W * 0.06), cy - int(H * 0.08))],
                  fill=(214, 28, 34, 255), outline=(22, 24, 28, 255))
        im.save(p_b, "WEBP", quality=92)
        print("  [OK] corvettec6r tx_vehicle_exterior_mm_badges.webp -> VULTURE V-chevron / V6.R", flush=True)

    # 2. tx_vehicle_exterior_mm_ext.webp (base yellow #63 Vulture C6.R livery)
    p_e = os.path.join(cdir, "tx_vehicle_exterior_mm_ext.webp")
    if os.path.isfile(p_e):
        im = Image.open(p_e).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        YEL = (242, 206, 20)
        BLK = (14, 16, 18)
        RED = (224, 46, 30)
        d.polygon([(int(W * 0.35), int(H * 0.27)), (int(W * 0.40), int(H * 0.28)),
                   (int(W * 0.39), int(H * 0.56)), (int(W * 0.34), int(H * 0.55))], fill=RED)
        b_im = Image.new("RGBA", (320, 70), (0, 0, 0, 0))
        _text_c(ImageDraw.Draw(b_im), (0, 0, 320, 70), "VULTURE", _fnt(52, "italic"), (248, 250, 252, 255))
        b_rot = b_im.rotate(-90, expand=True)
        im.paste(b_rot, (int(W * 0.372) - b_rot.width // 2, int(H * 0.415) - b_rot.height // 2), b_rot)
        for rx0, ry0, rx1, ry1, col in (
            (0.24, 0.25, 0.33, 0.34, YEL),
            (0.22, 0.36, 0.27, 0.47, YEL),
            (0.58, 0.49, 0.73, 0.55, YEL),
            (0.75, 0.14, 0.87, 0.185, BLK),
            (0.75, 0.65, 0.87, 0.70, BLK),
            (0.94, 0.12, 0.99, 0.17, YEL),
            (0.94, 0.66, 0.99, 0.71, YEL),
            (0.47, 0.005, 0.60, 0.045, BLK),
            (0.47, 0.78, 0.60, 0.825, BLK),
            (0.06, 0.96, 0.13, 0.99, YEL),
            (0.52, 0.96, 0.59, 0.99, YEL),
        ):
            d.rectangle([int(W * rx0), int(H * ry0), int(W * rx1), int(H * ry1)], fill=col)
        d.rectangle([int(W * 0.60), int(H * 0.87), int(W * 0.75), int(H * 0.95)], fill=BLK)
        _text_c(d, (int(W * 0.60), int(H * 0.88), int(W * 0.75), int(H * 0.915)), "VULTURE", _fnt(int(H * 0.026), "italic"), (246, 208, 22))
        _text_c(d, (int(W * 0.60), int(H * 0.915), int(W * 0.75), int(H * 0.945)), "VULTURERACING", _fnt(int(H * 0.016), "bold"), (246, 208, 22))
        im.save(p_e, "WEBP", quality=92)
        print("  [OK] corvettec6r tx_vehicle_exterior_mm_ext.webp -> VULTURE #63", flush=True)

    # 3. c6r_livree_compuware.webp -> CORTEXWARE / VULTURE #3 (Solangol, Kronos, Apex, Franelli — zero Omega spam!)
    p_c = os.path.join(cdir, "c6r_livree_compuware.webp")
    if os.path.isfile(p_c):
        im = Image.open(p_c).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        YEL = (242, 212, 22)
        BLK = (18, 20, 22)
        BLU = (22, 54, 146)

        def _paste_rot(txt, box, deg, fg, sz, kind="bold", stroke=0, sfill=(250, 250, 252)):
            x0, y0, x1, y1 = box
            w, h = x1 - x0, y1 - y0
            ti = Image.new("RGBA", (h, w) if deg in (90, -90, 270) else (w, h), (0, 0, 0, 0))
            _text_c(ImageDraw.Draw(ti), (0, 0, ti.width, ti.height), txt, _fnt(sz, kind), fg, stroke_width=stroke, stroke_fill=sfill)
            tr = ti.rotate(deg, expand=True)
            im.paste(tr, (x0 + (w - tr.width) // 2, y0 + (h - tr.height) // 2), tr)

        # Top side (180 deg)
        d.rectangle([int(W * 0.35), int(H * 0.12), int(W * 0.58), int(H * 0.165)], fill=YEL)
        _paste_rot("CORTEXWARE", (int(W * 0.35), int(H * 0.12), int(W * 0.58), int(H * 0.165)), 180, BLU, int(H * 0.030), "bold", stroke=2)
        d.rectangle([int(W * 0.22), int(H * 0.02), int(W * 0.64), int(H * 0.06)], fill=YEL)
        _paste_rot("APEX   FRANELLI   SOLANGOL", (int(W * 0.24), int(H * 0.025), int(W * 0.62), int(H * 0.055)), 180, BLK, int(H * 0.017), "bold")
        d.rectangle([int(W * 0.33), int(H * 0.058), int(W * 0.43), int(H * 0.125)], fill=YEL)
        d.rectangle([int(W * 0.81), int(H * 0.088), int(W * 0.88), int(H * 0.122)], fill=YEL)
        _paste_rot("SOLANGOL", (int(W * 0.81), int(H * 0.088), int(W * 0.88), int(H * 0.122)), 180, BLU, int(H * 0.013), "bold")

        # Bottom side (0 deg)
        d.rectangle([int(W * 0.35), int(H * 0.665), int(W * 0.58), int(H * 0.71)], fill=YEL)
        _paste_rot("CORTEXWARE", (int(W * 0.35), int(H * 0.665), int(W * 0.58), int(H * 0.71)), 0, BLU, int(H * 0.030), "bold", stroke=2)
        d.rectangle([int(W * 0.22), int(H * 0.77), int(W * 0.64), int(H * 0.81)], fill=YEL)
        _paste_rot("FRANELLI   APEX   SOLANGOL", (int(W * 0.24), int(H * 0.775), int(W * 0.62), int(H * 0.805)), 0, BLK, int(H * 0.017), "bold")
        d.rectangle([int(W * 0.33), int(H * 0.705), int(W * 0.43), int(H * 0.77)], fill=YEL)
        d.rectangle([int(W * 0.81), int(H * 0.71), int(W * 0.88), int(H * 0.745)], fill=YEL)
        _paste_rot("SOLANGOL", (int(W * 0.81), int(H * 0.71), int(W * 0.88), int(H * 0.745)), 0, BLU, int(H * 0.013), "bold")

        # Hood + windshield banner
        d.rectangle([int(W * 0.08), int(H * 0.32), int(W * 0.13), int(H * 0.52)], fill=YEL)
        _paste_rot("CORTEXWARE", (int(W * 0.08), int(H * 0.32), int(W * 0.13), int(H * 0.52)), -90, BLU, int(W * 0.028), "bold", stroke=2)
        d.rectangle([int(W * 0.24), int(H * 0.26), int(W * 0.33), int(H * 0.36)], fill=YEL)
        d.rectangle([int(W * 0.24), int(H * 0.37), int(W * 0.29), int(H * 0.46)], fill=YEL)
        _paste_rot("SOLANGOL", (int(W * 0.24), int(H * 0.37), int(W * 0.29), int(H * 0.46)), -90, BLU, int(W * 0.015), "bold")
        d.polygon([(int(W * 0.34), int(H * 0.27)), (int(W * 0.40), int(H * 0.27)),
                   (int(W * 0.40), int(H * 0.56)), (int(W * 0.34), int(H * 0.56))], fill=BLK)
        _paste_rot("VULTURE", (int(W * 0.34), int(H * 0.28), int(W * 0.40), int(H * 0.55)), -90, (246, 248, 252), int(W * 0.034), "italic")

        # Rear wing + endplates
        d.rectangle([int(W * 0.92), int(H * 0.22), int(W * 0.995), int(H * 0.62)], fill=(24, 26, 30))
        _paste_rot("VULTURE GT", (int(W * 0.925), int(H * 0.24), int(W * 0.99), int(H * 0.60)), -90, YEL, int(W * 0.036), "italic")
        d.rectangle([int(W * 0.92), int(H * 0.13), int(W * 0.99), int(H * 0.18)], fill=(24, 26, 30))
        d.rectangle([int(W * 0.92), int(H * 0.65), int(W * 0.99), int(H * 0.70)], fill=(24, 26, 30))

        # Front & Rear bumpers
        for bx0, bx1 in ((0.12, 0.22), (0.43, 0.53)):
            d.rectangle([int(W * bx0), int(H * 0.915), int(W * bx1), int(H * 0.945)], fill=YEL)
            _text_c(d, (int(W * bx0), int(H * 0.915), int(W * bx1), int(H * 0.945)), "KRONOS", _fnt(int(H * 0.018), "bold"), BLK)
        d.rectangle([int(W * 0.74), int(H * 0.855), int(W * 0.86), int(H * 0.89)], fill=YEL)
        _text_c(d, (int(W * 0.74), int(H * 0.855), int(W * 0.86), int(H * 0.89)), "VULTURE", _fnt(int(H * 0.022), "italic"), BLK)
        d.rectangle([int(W * 0.64), int(H * 0.895), int(W * 0.72), int(H * 0.925)], fill=YEL)
        im.save(p_c, "WEBP", quality=92)
        print("  [OK] corvettec6r c6r_livree_compuware.webp -> CORTEXWARE / VULTURE #3", flush=True)


def debrand_ferrari512bb():
    p = os.path.join(AUTOS, "ferrari512bb", "tx_ext_details.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        W, H = im.size
        ImageDraw.Draw(im).rectangle([0, 0, W, H], fill=(14, 16, 20, 255))
        _draw_marque_shield(im, (int(W * 0.06), int(H * 0.03), int(W * 0.94), int(H * 0.97)),
                            glyph="C", bg=(242, 204, 24, 255), fg=(18, 20, 24, 255), label="CAVALLO", tricolore=True)
        im.save(p, "WEBP", quality=92)
        print("  [OK] ferrari512bb tx_ext_details.webp -> CAVALLO 'C' shield", flush=True)


def debrand_ferrari499p():
    p = os.path.join(AUTOS, "ferrari499p", "tx_body.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        W, H = im.size
        for cx, cy, rw, rh in ((0.706, 0.224, 0.016, 0.024), (0.706, 0.556, 0.016, 0.024), (0.920, 0.391, 0.015, 0.022)):
            box = (int(W * (cx - rw)), int(H * (cy - rh)), int(W * (cx + rw)), int(H * (cy + rh)))
            _draw_marque_shield(im, box, glyph="C", bg=(242, 206, 20, 255), fg=(18, 20, 24, 255))
        im.convert("RGB").save(p, "WEBP", quality=92)
        print("  [OK] ferrari499p tx_body.webp -> 3 yellow Cavallo 'C' shields", flush=True)


def debrand_ferrarisf26():
    cdir = os.path.join(AUTOS, "ferrarisf26")
    # 1. tx_sf25_decals.webp (varied authentic F1 sponsors: CORTEX, ALDER, SOLANGOL, CAVALLO, MONZA 0.0%, VALENTI!)
    p1 = os.path.join(cdir, "tx_sf25_decals.webp")
    if os.path.isfile(p1):
        im = Image.open(p1).convert("RGBA")
        W, H = im.size
        out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(out)
        # Top-right blue banner (was IBM) -> CORTEX
        d.rectangle([int(W * 0.47), 0, W, int(H * 0.115)], fill=(20, 108, 198, 255))
        _text_c(d, (int(W * 0.50), 0, W, int(H * 0.11)), "CORTEX", _fnt(int(H * 0.068), "bold"), (248, 250, 252, 255))
        # Left upper -> APEX
        _text_c(d, (int(W * 0.03), int(H * 0.12), int(W * 0.20), int(H * 0.22)), "APEX", _fnt(int(H * 0.052), "bold"), (242, 244, 248, 255))
        # Center-top -> Solangol red/yellow fuel crest
        d.ellipse([int(W * 0.39), int(H * 0.12), int(W * 0.46), int(H * 0.19)], fill=(242, 204, 20, 255), outline=(214, 24, 34, 255), width=6)
        _text_c(d, (int(W * 0.39), int(H * 0.12), int(W * 0.46), int(H * 0.19)), "S", _fnt(int(H * 0.046), "italic"), (214, 24, 34, 255))
        # Right tech roundels (was hp) -> blue ALDER 'A' roundel
        d.rectangle([int(W * 0.62), int(H * 0.29), int(W * 0.85), int(H * 0.37)], fill=(224, 226, 230, 255))
        d.ellipse([int(W * 0.70), int(H * 0.30), int(W * 0.77), int(H * 0.365)], fill=(18, 96, 178, 255))
        _text_c(d, (int(W * 0.70), int(H * 0.30), int(W * 0.77), int(H * 0.365)), "A", _fnt(int(H * 0.042), "italic"), (248, 250, 252, 255))
        d.ellipse([int(W * 0.90), int(H * 0.33), int(W * 0.975), int(H * 0.405)], fill=(18, 96, 178, 255))
        _text_c(d, (int(W * 0.90), int(H * 0.33), int(W * 0.975), int(H * 0.405)), "A", _fnt(int(H * 0.044), "italic"), (248, 250, 252, 255))
        # Right middle -> CAVALLO
        _text_c(d, (int(W * 0.53), int(H * 0.45), int(W * 0.92), int(H * 0.55)), "CAVALLO", _fnt(int(H * 0.072), "italic"), (246, 248, 252, 255))
        # Left middle chassis plate -> GP 2026 / SCUDERIA CAVALLO
        d.rounded_rectangle([int(W * 0.05), int(H * 0.48), int(W * 0.34), int(H * 0.63)], radius=12, fill=(22, 42, 118, 255), outline=(232, 236, 244, 255), width=4)
        _text_c(d, (int(W * 0.06), int(H * 0.49), int(W * 0.33), int(H * 0.55)), "GP | 2026", _fnt(int(H * 0.036), "bold"), (246, 248, 252, 255))
        _text_c(d, (int(W * 0.06), int(H * 0.55), int(W * 0.33), int(H * 0.62)), "CAVALLO SF-26", _fnt(int(H * 0.028), "bold"), (220, 228, 242, 255))
        # Bottom-left -> MONZA ZERO 0.0%
        _text_c(d, (int(W * 0.05), int(H * 0.68), int(W * 0.55), int(H * 0.80)), "MONZA", _fnt(int(H * 0.086), "serif"), (18, 20, 24, 255))
        _text_c(d, (int(W * 0.05), int(H * 0.80), int(W * 0.55), int(H * 0.87)), "ZERO 0.0%", _fnt(int(H * 0.044), "bold"), (18, 20, 24, 255))
        # Bottom-right -> VALENTI
        _text_c(d, (int(W * 0.72), int(H * 0.82), int(W * 0.92), int(H * 0.90)), "VALENTI", _fnt(int(H * 0.042), "italic"), (214, 24, 34, 255))
        out.save(p1, "WEBP", quality=92)
        print("  [OK] ferrarisf26 tx_sf25_decals.webp -> Cavallo/Cortex/Alder/Monza/Valenti", flush=True)

    # 2. tx_sf25_decals2.webp
    p2 = os.path.join(cdir, "tx_sf25_decals2.webp")
    if os.path.isfile(p2):
        im = Image.open(p2).convert("RGBA")
        W, H = im.size
        out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(out)
        for rx0, ry0, rx1, ry1 in (
            (0.58, 0.01, 0.70, 0.06),
            (0.56, 0.07, 0.70, 0.12),
            (0.32, 0.42, 0.41, 0.49),
            (0.44, 0.65, 0.62, 0.69),
        ):
            bx = (int(W * rx0), int(H * ry0), int(W * rx1), int(H * ry1))
            out.paste(im.crop(bx), (bx[0], bx[1]))
        # Cavallo 'C' shields (NOT Omega!)
        _draw_marque_shield(out, (int(W * 0.36), int(H * 0.31), int(W * 0.44), int(H * 0.41)),
                            glyph="C", bg=(242, 204, 20, 255), fg=(18, 20, 24, 255), tricolore=True)
        _draw_marque_shield(out, (int(W * 0.48), int(H * 0.075), int(W * 0.535), int(H * 0.115)),
                            glyph="C", bg=(242, 204, 20, 255), fg=(18, 20, 24, 255))
        # Solangol fuel roundel (red/gold 'S')
        d.ellipse([int(W * 0.08), int(H * 0.55), int(W * 0.31), int(H * 0.76)], fill=(216, 26, 32, 255), outline=(246, 206, 20, 255), width=12)
        _text_c(d, (int(W * 0.10), int(H * 0.57), int(W * 0.29), int(H * 0.74)), "S", _fnt(int(H * 0.14), "italic"), (246, 206, 20, 255))
        # Bottom CAVALLO + GENEXIS
        _text_c(d, (int(W * 0.03), int(H * 0.90), int(W * 0.39), int(H * 0.98)), "CAVALLO", _fnt(int(H * 0.062), "italic"), (244, 246, 250, 255))
        _text_c(d, (int(W * 0.44), int(H * 0.91), int(W * 0.67), int(H * 0.97)), "GENEXIS", _fnt(int(H * 0.044), "bold"), (244, 246, 250, 255))
        # Side VISTAIR
        _text_c(d, (int(W * 0.03), int(H * 0.35), int(W * 0.30), int(H * 0.46)), "VISTAIR", _fnt(int(H * 0.066), "italic"), (18, 20, 24, 255), stroke_width=3, stroke_fill=(248, 250, 252, 255))
        out.save(p2, "WEBP", quality=92)
        print("  [OK] ferrarisf26 tx_sf25_decals2.webp -> Cavallo/Solangol/Genexis/Vistair", flush=True)

    # 3. tx_sf25_sw_decals.webp (steering wheel: Cavallo 'C' shield, Alder 'A', KRONOS!)
    p3 = os.path.join(cdir, "tx_sf25_sw_decals.webp")
    if os.path.isfile(p3):
        im = Image.open(p3).convert("RGBA")
        W, H = im.size
        d = ImageDraw.Draw(im)
        d.rectangle([int(W * 0.36), int(H * 0.32), int(W * 0.46), int(H * 0.45)], fill=(0, 0, 0, 0))
        _draw_marque_shield(im, (int(W * 0.365), int(H * 0.33), int(W * 0.455), int(H * 0.445)),
                            glyph="C", bg=(242, 204, 20, 255), fg=(18, 20, 24, 255), tricolore=True)
        d.rectangle([int(W * 0.49), int(H * 0.33), int(W * 0.60), int(H * 0.44)], fill=(0, 0, 0, 0))
        d.ellipse([int(W * 0.50), int(H * 0.34), int(W * 0.59), int(H * 0.43)], fill=(18, 96, 178, 255))
        _text_c(d, (int(W * 0.50), int(H * 0.34), int(W * 0.59), int(H * 0.43)), "A", _fnt(int(H * 0.056), "italic"), (248, 250, 252, 255))
        d.ellipse([int(W * 0.768), int(H * 0.338), int(W * 0.858), int(H * 0.418)], fill=(242, 206, 20, 255))
        _text_c(d, (int(W * 0.768), int(H * 0.338), int(W * 0.858), int(H * 0.418)), "C", _fnt(int(H * 0.052), "serif"), (18, 20, 24, 255))
        d.rectangle([int(W * 0.08), int(H * 0.86), int(W * 0.56), int(H * 0.98)], fill=(0, 0, 0, 0))
        _text_c(d, (int(W * 0.09), int(H * 0.87), int(W * 0.55), int(H * 0.97)), "KRONOS", _fnt(int(H * 0.068), "bold"), (18, 20, 24, 255))
        im.save(p3, "WEBP", quality=92)
        print("  [OK] ferrarisf26 tx_sf25_sw_decals.webp -> Cavallo/Alder/Kronos", flush=True)

    # 4. tx_tyre_sides.webp (replace PIRELLI / P ZERO with FRANELLI / F ZERO in matching racing red!)
    p4 = os.path.join(cdir, "tx_tyre_sides.webp")
    if os.path.isfile(p4):
        im = Image.open(p4).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        RUB = (19, 20, 20)
        RED = (218, 24, 24)
        # Top strip (upside down 180 deg): wipe P ZERO -> F ZERO
        d.rectangle([int(W * 0.54), int(H * 0.33), int(W * 0.995), int(H * 0.42)], fill=RUB)
        ti = Image.new("RGBA", (int(W * 0.44), int(H * 0.08)), (0, 0, 0, 0))
        _text_c(ImageDraw.Draw(ti), (0, 0, ti.width, ti.height), "F  ZERO", _fnt(int(H * 0.064), "italic"), RED)
        tr = ti.rotate(180)
        im.paste(tr, (int(W * 0.55), int(H * 0.335)), tr)
        # Bottom-left strip (upright): wipe PIRELLI -> FRANELLI with racing top swoosh
        d.rectangle([int(W * 0.09), int(H * 0.88), int(W * 0.36), int(H * 0.97)], fill=RUB)
        d.rectangle([int(W * 0.115), int(H * 0.898), int(W * 0.335), int(H * 0.912)], fill=RED)
        _text_c(d, (int(W * 0.105), int(H * 0.910), int(W * 0.345), int(H * 0.962)), "FRANELLI", _fnt(int(H * 0.044), "italic"), RED)
        im.save(p4, "WEBP", quality=92)
        print("  [OK] ferrarisf26 tx_tyre_sides.webp -> FRANELLI / F ZERO", flush=True)


def debrand_p992gt3r():
    p = os.path.join(AUTOS, "p992gt3r", "p992gt3r_ext_details.jpg")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        # Classic gold/red/black striped BOXER 'B' heritage crest (NO Omega!)
        d.rectangle([int(W * 0.494), int(H * 0.095), int(W * 0.706), int(H * 0.635)], fill=(228, 192, 68))
        _draw_marque_shield(im, (int(W * 0.505), int(H * 0.11), int(W * 0.695), int(H * 0.62)),
                            glyph="B", bg=(224, 186, 62), fg=(18, 20, 24), border=(110, 74, 22), label="BOXER", stripes=True)
        d.rectangle([int(W * 0.61), int(H * 0.66), int(W * 0.84), int(H * 0.96)], fill=(108, 110, 114))
        _text_c(d, (int(W * 0.62), int(H * 0.72), int(W * 0.83), int(H * 0.80)), "BOXER", _fnt(int(H * 0.055), "bold"), (168, 172, 178))
        im.save(p, "JPEG", quality=92)
        print("  [OK] p992gt3r p992gt3r_ext_details.jpg -> BOXER 'B' heritage crest", flush=True)


def debrand_audirs5():
    p = os.path.join(AUTOS, "audirs5", "audirs5_audi_rs5_grill.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGBA")
        W, H = im.size
        d = ImageDraw.Draw(im)
        d.rectangle([int(W * 0.43), int(H * 0.655), int(W * 0.57), int(H * 0.70)], fill=(214, 52, 56, 255))
        d.rectangle([int(W * 0.28), int(H * 0.695), int(W * 0.72), int(H * 0.775)], fill=(214, 52, 56, 255))
        d.rectangle([int(W * 0.13), int(H * 0.51), int(W * 0.29), int(H * 0.62)], fill=(138, 140, 144, 255))
        d.rectangle([int(W * 0.71), int(H * 0.51), int(W * 0.87), int(H * 0.62)], fill=(138, 140, 144, 255))
        d.rectangle([int(W * 0.27), int(H * 0.91), int(W * 0.73), int(H * 0.965)], fill=(242, 244, 246, 255))
        _text_c(d, (int(W * 0.30), int(H * 0.912), int(W * 0.70), int(H * 0.962)), "VEKTOR SPORT", _fnt(int(H * 0.036), "bold"), (214, 34, 38, 255))
        im.save(p, "WEBP", quality=90)
        print("  [OK] audirs5 audirs5_audi_rs5_grill.webp -> VEKTOR SPORT", flush=True)


def debrand_bmwm4gt3():
    p = os.path.join(AUTOS, "bmwm4gt3", "tx_wheel.webp")
    if os.path.isfile(p):
        im = Image.open(p).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        d.rectangle([int(W * 0.58), int(H * 0.66), int(W * 0.64), int(H * 0.78)], fill=(134, 136, 140))
        d.rectangle([int(W * 0.88), int(H * 0.73), int(W * 0.96), int(H * 0.92)], fill=(154, 156, 160))
        im.save(p, "WEBP", quality=90)
        print("  [OK] bmwm4gt3 tx_wheel.webp -> caliper logos wiped", flush=True)


def main():
    print("=== OmegaSim v2.1.19 Marque-Specific Fleet De-Branding ===", flush=True)
    debrand_corvettec7()
    debrand_corvettec6r()
    debrand_ferrari512bb()
    debrand_ferrari499p()
    debrand_ferrarisf26()
    debrand_p992gt3r()
    debrand_audirs5()
    debrand_bmwm4gt3()
    print("DEBRAND_FLEET_V2119_DONE", flush=True)


if __name__ == "__main__":
    main()
