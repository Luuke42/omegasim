#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generates shared 1024x1024 PBR VR Cockpit Atlas textures (albedo + tangent normal map)
in img/autos/vr_cockpit_atlas.webp and img/autos/vr_cockpit_atlas_n.webp.

4x4 tile grid (256x256 per tile), row 0 at top (V = 0 in OmegaSim/WebGL/Godot top-down UV):
  (0,0) Matte dark Alcantara / flocked rally dash suede
  (1,0) Woven 2x2 twill carbon fiber
  (2,0) Perforated black racing leather / seat fabric with stitching
  (3,0) Brushed anodized aluminum / titanium
  (0,1) Painted tubular roll-cage steel
  (1,1) Red 4/6-point racing harness webbing with buckle detail
  (2,1) Suede steering rim grip with yellow 12-o'clock stripe
  (3,1) Rubber diamond-tread floor mat / dark door card
  (0,2) Rally analog + digital instrument cluster (tacho, speedo, boost, shift LEDs)
  (1,2) GT3 MoTeC digital race display
  (2,2) F1 steering-wheel LCD telemetry screen + colored rotary switches
  (3,2) Rally co-driver tripmeter / illuminated toggle switch panel
  (0,3) Matte black windshield / A-pillar / trim
  (1,3) Dark racing seat carbon shell back + red harness slot trim
  (2,3) Gloss dark rearview mirror reflection gradient
  (3,3) Red fire extinguisher / emergency pull-strap accent
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT_DIR = os.path.join(REPO, "img", "autos")
SIZE = 1024
TILE = 256


def _rng(seed):
    return np.random.default_rng(seed)


def _put(canvas, height, col, row, rgb_arr, h_arr):
    x0, y0 = col * TILE, row * TILE
    canvas[y0:y0 + TILE, x0:x0 + TILE] = np.clip(rgb_arr, 0, 255).astype(np.uint8)
    height[y0:y0 + TILE, x0:x0 + TILE] = np.clip(h_arr, 0.0, 1.0).astype(np.float32)


def _tile_alcantara(seed=101):
    r = _rng(seed)
    n1 = r.normal(0.0, 1.0, (TILE, TILE))
    im_n = Image.fromarray(np.clip(128 + n1 * 38, 0, 255).astype(np.uint8), "L")
    fine = np.asarray(im_n, dtype=np.float32) / 255.0 - 0.5
    soft = np.asarray(im_n.filter(ImageFilter.GaussianBlur(2.2)), dtype=np.float32) / 255.0 - 0.5
    base = 34.0 + fine * 18.0 + soft * 20.0
    rgb = np.stack([base * 0.98, base * 1.00, base * 1.04], axis=-1)
    h = 0.5 + fine * 0.28 + soft * 0.14
    return rgb, h


def _tile_carbon(seed=102):
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    # 2x2 twill weave
    cell = 16
    u = xx // (cell // 2)
    v = yy // (cell // 2)
    lu = (xx % (cell // 2)) / float(cell // 2)
    lv = (yy % (cell // 2)) / float(cell // 2)
    diag = (u + v) % 4
    over = diag < 2
    strand_u = np.sin(lu * np.pi)
    strand_v = np.sin(lv * np.pi)
    ridge = np.where(over, strand_u * (0.7 + 0.3 * np.sin(lv * np.pi * 0.5)), strand_v * (0.7 + 0.3 * np.sin(lu * np.pi * 0.5)))
    lum = np.where(over, 24 + 34 * ridge, 16 + 24 * ridge)
    # subtle specular anisotropy tint
    rgb = np.stack([lum * 0.96, lum * 1.00, lum * 1.06], axis=-1)
    h = 0.25 + 0.62 * ridge
    return rgb, h


def _tile_leather(seed=103):
    r = _rng(seed)
    n = r.normal(0.0, 1.0, (TILE, TILE))
    grain = np.asarray(Image.fromarray(np.clip(128 + n * 28, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0 - 0.5
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    # perforation grid
    px = (xx % 12) - 6
    py = (yy % 12) - 6
    hole = (px * px + py * py) <= 3.6
    # diagonal diamond seam lines
    seam = (np.abs((xx + yy) % 64 - 32) < 1) | (np.abs((xx - yy) % 64 - 32) < 1)
    base = 28.0 + grain * 14.0
    base = np.where(hole, 10.0, base)
    rgb = np.stack([base, base, base * 1.03], axis=-1)
    # subtle red contrast stitch along vertical seam
    stitch = (np.abs(xx - 128) <= 1) & ((yy % 10) < 6)
    rgb[stitch] = [178, 32, 28]
    h = 0.65 + grain * 0.14
    h = np.where(hole, 0.12, h)
    h = np.where(seam, 0.36, h)
    return rgb, h


def _tile_aluminum(seed=104):
    r = _rng(seed)
    streak = r.normal(0.0, 1.0, (TILE, 1))
    fine = r.normal(0.0, 1.0, (TILE, TILE))
    im = Image.fromarray(np.clip(128 + fine * 18, 0, 255).astype(np.uint8), "L").resize((TILE, TILE))
    brush = (np.repeat(streak, TILE, axis=1) * 0.7 + (np.asarray(im, dtype=np.float32) / 255.0 - 0.5) * 0.9)
    base = 178.0 + brush * 18.0
    rgb = np.stack([base * 0.97, base * 0.99, base * 1.03], axis=-1)
    h = 0.5 + brush * 0.18
    return rgb, h


def _tile_rollcage(seed=105):
    r = _rng(seed)
    fine = r.normal(0.0, 1.0, (TILE, TILE))
    im = np.asarray(Image.fromarray(np.clip(128 + fine * 16, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.4)), dtype=np.float32) / 255.0 - 0.5
    base = 152.0 + im * 16.0
    rgb = np.stack([base * 0.95, base * 0.98, base * 1.02], axis=-1)
    h = 0.5 + im * 0.12
    return rgb, h


def _tile_harness(seed=106):
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    weave = np.sin(xx * np.pi / 4.0) * 0.5 + np.sin(yy * np.pi / 8.0) * 0.5
    edge = (xx < 18) | (xx > TILE - 18)
    red = 188.0 + weave * 22.0
    rgb = np.stack([red, 24.0 + weave * 6.0, 22.0 + weave * 6.0], axis=-1)
    rgb[edge] = [24, 24, 26]
    # Center metallic buckle band
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    dr.rectangle([40, 108, TILE - 40, 148], fill=(168, 174, 184), outline=(55, 60, 68), width=4)
    dr.rectangle([90, 118, TILE - 90, 138], fill=(22, 24, 28))
    h = 0.5 + weave * 0.25
    h[108:148, 40:TILE - 40] = 0.90
    h[118:138, 90:TILE - 90] = 0.45
    return np.asarray(im, dtype=np.float32), h


def _tile_wheel_suede(seed=107):
    rgb, h = _tile_alcantara(seed)
    rgb *= 0.85
    # Bright yellow 12-o'clock motorsport center stripe along U center (0.44..0.56)
    x0, x1 = int(TILE * 0.44), int(TILE * 0.56)
    rgb[:, x0:x1, 0] = 242
    rgb[:, x0:x1, 1] = 204
    rgb[:, x0:x1, 2] = 28
    # subtle leather stitch borders
    rgb[:, x0 - 2:x0, :] = [20, 20, 20]
    rgb[:, x1:x1 + 2, :] = [20, 20, 20]
    h[:, x0 - 2:x0] = 0.30
    h[:, x1:x1 + 2] = 0.30
    return rgb, h


def _tile_floormat(seed=108):
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    cx = (xx % 32) - 16
    cy = (yy % 32) - 16
    d1 = np.abs(cx + cy) * 0.7 + np.abs(cx - cy) * 0.25
    d2 = np.abs((cx - 16) % 32 - 16)
    tread = ((d1 < 5.2) & (np.abs(cx - cy) < 10.5)) | ((np.abs((xx + 16) % 32 - 16) < 2.5) & (np.abs((yy + 16) % 32 - 16) < 8.0))
    base = np.where(tread, 46.0, 24.0)
    rgb = np.stack([base, base * 1.01, base * 1.04], axis=-1)
    h = np.where(tread, 0.82, 0.28)
    return rgb, h


def _load_font(sz):
    for fp in [
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\consolab.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
    ]:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, sz)
            except Exception:
                pass
    return ImageFont.load_default()


def _tile_rally_gauges():
    im = Image.new("RGB", (TILE, TILE), (12, 14, 18))
    dr = ImageDraw.Draw(im)
    h = np.full((TILE, TILE), 0.35, dtype=np.float32)
    f_big = _load_font(22)
    f_sm = _load_font(12)
    # Top shift LED strip
    led_cols = [(35, 220, 85)] * 4 + [(255, 195, 24)] * 3 + [(255, 42, 32)] * 3
    for i, c in enumerate(led_cols):
        lx = 22 + i * 22
        dr.ellipse([lx, 14, lx + 14, 28], fill=c, outline=(40, 44, 52), width=2)
    # Left analog tachometer
    dr.ellipse([12, 48, 124, 160], fill=(236, 240, 244), outline=(145, 152, 162), width=5)
    dr.arc([22, 58, 114, 150], start=130, end=410, fill=(28, 32, 38), width=2)
    dr.arc([22, 58, 114, 150], start=350, end=410, fill=(224, 34, 28), width=6)
    for k in range(9):
        ang = np.deg2rad(135 + k * 33.75)
        x1, y1 = 68 + np.cos(ang) * 40, 104 + np.sin(ang) * 40
        x2, y2 = 68 + np.cos(ang) * 48, 104 + np.sin(ang) * 48
        dr.line([x1, y1, x2, y2], fill=(24, 28, 34), width=3)
    dr.line([68, 104, 102, 74], fill=(228, 36, 26), width=4)
    dr.ellipse([61, 97, 75, 111], fill=(32, 36, 42))
    dr.text((52, 126), "RPM", fill=(30, 34, 42), font=f_sm)
    # Right digital speed/gear readout
    dr.rounded_rectangle([136, 52, 244, 156], radius=8, fill=(8, 18, 28), outline=(72, 92, 112), width=4)
    dr.text((150, 62), "142", fill=(48, 232, 255), font=f_big)
    dr.text((152, 88), "km/h", fill=(120, 185, 205), font=f_sm)
    dr.text((196, 108), "G4", fill=(255, 208, 42), font=f_big)
    dr.text((146, 134), "BOOST 1.6", fill=(90, 238, 120), font=f_sm)
    # Lower aux dials (oil, temp, volt)
    for i, lbl in enumerate(["OIL", "TMP", "BAT"]):
        cx = 44 + i * 84
        dr.ellipse([cx - 28, 178, cx + 28, 234], fill=(24, 28, 34), outline=(120, 128, 138), width=3)
        dr.line([cx, 206, cx + 12, 190], fill=(245, 130, 28), width=3)
        dr.text((cx - 12, 214), lbl, fill=(215, 222, 232), font=f_sm)
    # Slight bezel height
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    h[(xx - 68) ** 2 + (yy - 104) ** 2 > 50 ** 2] = 0.55
    return np.asarray(im, dtype=np.float32), h


def _tile_gt3_dash():
    im = Image.new("RGB", (TILE, TILE), (10, 14, 20))
    dr = ImageDraw.Draw(im)
    f_lg = _load_font(44)
    f_md = _load_font(20)
    f_sm = _load_font(13)
    dr.rounded_rectangle([8, 8, TILE - 8, TILE - 8], radius=12, fill=(10, 16, 24), outline=(72, 82, 98), width=6)
    # RPM bar
    for i in range(18):
        bx = 22 + i * 11.8
        col = (30, 220, 95) if i < 9 else ((255, 198, 28) if i < 14 else (255, 42, 32))
        dr.rectangle([bx, 24, bx + 8.5, 48], fill=col)
    # Center gear box
    dr.rounded_rectangle([92, 68, 164, 152], radius=8, fill=(20, 28, 40), outline=(42, 205, 255), width=3)
    dr.text((114, 82), "3", fill=(255, 255, 255), font=f_lg)
    dr.text((22, 80), "186", fill=(65, 232, 255), font=f_md)
    dr.text((22, 108), "KM/H", fill=(135, 175, 205), font=f_sm)
    dr.text((178, 80), "7.4", fill=(255, 208, 48), font=f_md)
    dr.text((178, 108), "RPM", fill=(165, 175, 185), font=f_sm)
    # Bottom telemetry cells
    cells = [("TC", "4", (48, 215, 128)), ("ABS", "3", (48, 195, 255)), ("TYR", "84C", (255, 188, 36)), ("BRK", "57%", (235, 92, 72))]
    for i, (k, v, c) in enumerate(cells):
        cx = 20 + i * 56
        dr.rounded_rectangle([cx, 174, cx + 48, 230], radius=4, fill=(18, 24, 34), outline=(55, 65, 78), width=2)
        dr.text((cx + 8, 180), k, fill=(155, 165, 178), font=f_sm)
        dr.text((cx + 8, 202), v, fill=c, font=f_sm)
    h = np.full((TILE, TILE), 0.42, dtype=np.float32)
    h[8:TILE - 8, 8:TILE - 8] = 0.25
    return np.asarray(im, dtype=np.float32), h


def _tile_f1_wheel():
    im = Image.new("RGB", (TILE, TILE), (18, 20, 24))
    dr = ImageDraw.Draw(im)
    f_md = _load_font(22)
    f_sm = _load_font(12)
    # Center LCD screen
    dr.rounded_rectangle([54, 46, 202, 134], radius=6, fill=(8, 16, 26), outline=(120, 130, 145), width=4)
    for i in range(15):
        col = (40, 225, 110) if i < 6 else ((255, 45, 35) if i < 11 else (70, 165, 255))
        dr.ellipse([58 + i * 9.5, 24, 65 + i * 9.5, 31], fill=col)
    dr.text((70, 56), "G6  294", fill=(255, 255, 255), font=f_md)
    dr.text((66, 92), "ERS 82%   DRS", fill=(45, 225, 255), font=f_sm)
    dr.text((66, 112), "BBAL 56.5  +0.2", fill=(255, 205, 35), font=f_sm)
    # Colored F1 buttons & rotary dials
    btns = [(28, 72, (235, 38, 32)), (28, 108, (245, 208, 32)), (228, 72, (32, 185, 245)), (228, 108, (42, 215, 92))]
    for bx, by, bc in btns:
        dr.ellipse([bx - 12, by - 12, bx + 12, by + 12], fill=bc, outline=(220, 225, 235), width=2)
    for i, rc in enumerate([(228, 46, 36), (242, 204, 28), (42, 165, 248)]):
        rx = 76 + i * 52
        dr.ellipse([rx - 18, 168, rx + 18, 204], fill=rc, outline=(220, 225, 235), width=3)
        dr.line([rx, 186, rx + 10, 174], fill=(18, 20, 24), width=3)
    h = np.full((TILE, TILE), 0.45, dtype=np.float32)
    h[168:204, :] = 0.72
    return np.asarray(im, dtype=np.float32), h


def _tile_switchpanel():
    im = Image.new("RGB", (TILE, TILE), (24, 26, 30))
    dr = ImageDraw.Draw(im)
    f_sm = _load_font(12)
    dr.rounded_rectangle([12, 12, TILE - 12, TILE - 12], radius=8, fill=(28, 31, 36), outline=(115, 120, 128), width=4)
    # Co-driver tripmeter digits
    dr.rectangle([28, 28, 228, 86], fill=(10, 12, 14), outline=(85, 92, 102), width=3)
    dr.text((42, 42), "TRIP 04.82 km", fill=(255, 86, 42), font=_load_font(22))
    # Illuminated switches
    cols = [(235, 42, 32), (245, 198, 28), (42, 210, 95), (42, 188, 255)]
    lbls = ["IGN", "FAN", "FOG", "FUEL"]
    for i in range(4):
        sx = 38 + i * 50
        dr.rounded_rectangle([sx, 118, sx + 30, 164], radius=4, fill=(46, 50, 56), outline=(130, 136, 144), width=2)
        dr.ellipse([sx + 8, 126, sx + 22, 140], fill=cols[i])
        dr.rectangle([sx + 10, 148, sx + 20, 160], fill=(185, 190, 198))
        dr.text((sx + 2, 174), lbls[i], fill=(215, 220, 226), font=f_sm)
    # Red covered missile toggle
    dr.rounded_rectangle([94, 198, 162, 232], radius=4, fill=(196, 26, 22), outline=(240, 215, 52), width=2)
    dr.text((104, 208), "START", fill=(255, 255, 255), font=f_sm)
    h = np.full((TILE, TILE), 0.45, dtype=np.float32)
    h[118:164, :] = 0.72
    return np.asarray(im, dtype=np.float32), h


def _tile_trim(seed=113):
    r = _rng(seed)
    n = r.normal(0.0, 1.0, (TILE, TILE))
    base = 20.0 + n * 4.5
    return np.stack([base, base, base * 1.04], axis=-1), 0.5 + n * 0.06


def _tile_seat_shell(seed=114):
    rgb, h = _tile_carbon(seed)
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    # Red harness pass-through eyelets
    dr.rounded_rectangle([42, 48, 108, 92], radius=12, fill=(18, 18, 22), outline=(188, 30, 26), width=5)
    dr.rounded_rectangle([148, 48, 214, 92], radius=12, fill=(18, 18, 22), outline=(188, 30, 26), width=5)
    return np.asarray(im, dtype=np.float32), h


def _tile_mirror():
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    t = yy / float(TILE)
    # sky reflection gradient fading into dark track horizon
    r = np.where(t < 0.52, 92 + 58 * (1 - t * 1.6), 34 + 26 * (1 - (t - 0.52) / 0.48))
    g = np.where(t < 0.52, 118 + 68 * (1 - t * 1.6), 42 + 24 * (1 - (t - 0.52) / 0.48))
    b = np.where(t < 0.52, 152 + 72 * (1 - t * 1.6), 54 + 22 * (1 - (t - 0.52) / 0.48))
    rgb = np.stack([r, g, b], axis=-1)
    h = np.full((TILE, TILE), 0.5, dtype=np.float32)
    return rgb, h


def _tile_extinguisher():
    rgb = np.full((TILE, TILE, 3), [196, 26, 22], dtype=np.float32)
    im = Image.fromarray(rgb.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    dr.rectangle([20, 88, TILE - 20, 168], fill=(238, 238, 234), outline=(30, 30, 34), width=4)
    dr.text((48, 114), "FIRE EXT.", fill=(188, 24, 20), font=_load_font(34))
    h = np.full((TILE, TILE), 0.5, dtype=np.float32)
    return np.asarray(im, dtype=np.float32), h


def _height_to_normal(height, strength=3.4):
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -gx
    ny = gy
    nz = np.ones_like(height)
    inv = 1.0 / np.maximum(1e-6, np.sqrt(nx * nx + ny * ny + nz * nz))
    rgb = np.stack([(nx * inv * 0.5 + 0.5), (ny * inv * 0.5 + 0.5), (nz * inv * 0.5 + 0.5)], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    canvas = np.zeros((SIZE, SIZE, 3), dtype=np.uint8)
    height = np.full((SIZE, SIZE), 0.5, dtype=np.float32)

    tiles = [
        (0, 0, _tile_alcantara()),
        (1, 0, _tile_carbon()),
        (2, 0, _tile_leather()),
        (3, 0, _tile_aluminum()),
        (0, 1, _tile_rollcage()),
        (1, 1, _tile_harness()),
        (2, 1, _tile_wheel_suede()),
        (3, 1, _tile_floormat()),
        (0, 2, _tile_rally_gauges()),
        (1, 2, _tile_gt3_dash()),
        (2, 2, _tile_f1_wheel()),
        (3, 2, _tile_switchpanel()),
        (0, 3, _tile_trim()),
        (1, 3, _tile_seat_shell()),
        (2, 3, _tile_mirror()),
        (3, 3, _tile_extinguisher()),
    ]
    for col, row, (rgb, h) in tiles:
        _put(canvas, height, col, row, rgb, h)

    normal_rgb = _height_to_normal(height, strength=3.6)

    out_alb = os.path.join(OUT_DIR, "vr_cockpit_atlas.webp")
    out_nrm = os.path.join(OUT_DIR, "vr_cockpit_atlas_n.webp")
    Image.fromarray(canvas, "RGB").save(out_alb, "WEBP", quality=88, method=6)
    Image.fromarray(normal_rgb, "RGB").save(out_nrm, "WEBP", quality=88, method=6)
    print(f"Generated {out_alb} ({os.path.getsize(out_alb)//1024} KB)")
    print(f"Generated {out_nrm} ({os.path.getsize(out_nrm)//1024} KB)")


if __name__ == "__main__":
    main()
