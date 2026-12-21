"""AAA Blender 5.3 Generator fuer die virtuelle Karte 'Modellflugplatz' (OmegaSim).
Skaliert im echten Modellflugplatz-Massstab S_M = 8.5 Karteneinheiten pro realem Meter:
  - RC-Flugzeuge (P-51D / RC Flugzeug ~18.1 u Spannweite) = ~2.13 m Grossmodell
  - RC-Helikopter (H135 / Stunt-Copter ~6.25-8.0 u) = ~0.74-0.94 m Scale-Heli
  - Startbahn 09/27: 850 x 102 u (100 x 12 m), Helipad H: D=64 u (7.5 m)
  - Piloten-Schutzzaun 24 u (2.8 m), Aufruesttische 24 x 9 x 7.8 u (2.8 x 1.06 x 0.92 m)
  - Piloten 15.5 u (1.82 m), geparkte PKW 37 x 15.5 x 13.1 u (4.35 x 1.82 x 1.54 m)
  - Vereinshaus MFG OMEGA (44 u First), Hangar (46 u First), Windsackmast (74 u)
  - Randbaeume ausserhalb der Einflugschneisen: 120-195 u (14-23 m)

Erzeugt:
  - img/strecken/flugplatz.json
  - img/strecken/flugplatz/szene.{json,bin} + flug_bahn.webp, flug_bau.webp, flug_detail.webp
  - Cycles-Uebersichts-/Nahaufnahmen wenn --render <ziel_png> uebergeben wird.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..'))
OUT_JSON = os.path.join(REPO_ROOT, 'img', 'strecken', 'flugplatz.json')
OUT_DIR = os.path.join(REPO_ROOT, 'img', 'strecken', 'flugplatz')


def _font(size, bold=True):
    cands = [
        r'C:\Windows\Fonts\arialbd.ttf' if bold else r'C:\Windows\Fonts\arial.ttf',
        r'C:\Windows\Fonts\segoeuib.ttf' if bold else r'C:\Windows\Fonts\segoeui.ttf',
        r'C:\Windows\Fonts\calibrib.ttf',
    ]
    for p in cands:
        if os.path.isfile(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _noise(h, w, seed, amp=0.06, blur=0.0):
    rng = np.random.default_rng(seed)
    a = rng.normal(0.0, amp, (h, w)).astype(np.float32)
    if blur > 0:
        im = Image.fromarray(np.clip((a * 255.0) + 128.0, 0, 255).astype(np.uint8), mode='L')
        im = im.filter(ImageFilter.GaussianBlur(blur))
        a = (np.asarray(im, dtype=np.float32) - 128.0) / 255.0
    return a


def _clamp_u8(arr):
    return np.clip(arr, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------------------
# Textur-Atlas-Erzeugung (kompakte Zweierpotenz-WebP, <= 450 KB gesamt)
# ---------------------------------------------------------------------------
def build_textures(out_dir):
    os.makedirs(out_dir, exist_ok=True)

    # 1) flug_bahn.webp (1024x1024):
    #    - Band A (PIL y 0..256):    Asphalt-Startbahn 09/27 (850 x 102 u)
    #    - Band B (PIL y 256..512):  Beton-Vorfeld & Rollweg mit Fugen & gelber Linie
    #    - Band C (PIL y 512..768):  links Helipad-Kreis + 'H', rechts Schotterparkplatz
    #    - Band D (PIL y 768..1024): Rasen-Sicherheitsstreifen (gemaeht)
    W = H = 1024
    arr = np.zeros((H, W, 3), dtype=np.float32)

    # Band A: Asphalt runway
    n1 = _noise(256, W, 101, amp=0.055)
    n2 = _noise(256, W, 102, amp=0.09, blur=5.0)
    base = 76.0 + (n1 + n2 * 0.7) * 255.0
    for ch, tint in enumerate((1.00, 1.01, 1.04)):
        arr[0:256, :, ch] = base * tint
    xx = np.linspace(-1, 1, W, dtype=np.float32)[None, :]
    yy = np.linspace(-1, 1, 256, dtype=np.float32)[:, None]
    skid = (np.exp(-((xx + 0.66) / 0.14) ** 2) + np.exp(-((xx - 0.66) / 0.14) ** 2)) * np.exp(-(yy / 0.30) ** 2)
    arr[0:256, :, :] -= skid[:, :, None] * 24.0
    shoulder = np.clip((np.abs(yy) - 0.86) / 0.14, 0.0, 1.0)
    arr[0:256, :, :] += shoulder[:, :, None] * 18.0

    # Band B: Concrete apron & taxiway
    c1 = _noise(256, W, 201, amp=0.04)
    c2 = _noise(256, W, 202, amp=0.07, blur=7.0)
    cbase = 176.0 + (c1 + c2 * 0.8) * 255.0
    arr[256:512, :, 0] = cbase * 1.01
    arr[256:512, :, 1] = cbase * 1.00
    arr[256:512, :, 2] = cbase * 0.96

    # Band C left: Helipad concrete
    h1 = _noise(256, 512, 301, amp=0.038)
    h2 = _noise(256, 512, 302, amp=0.06, blur=6.0)
    hbase = 148.0 + (h1 + h2 * 0.7) * 255.0
    arr[512:768, 0:512, 0] = hbase * 0.98
    arr[512:768, 0:512, 1] = hbase * 0.99
    arr[512:768, 0:512, 2] = hbase * 1.01

    # Band C right: Gravel parking road
    g1 = _noise(256, 512, 303, amp=0.095)
    g2 = _noise(256, 512, 304, amp=0.08, blur=4.0)
    gbase = 166.0 + (g1 + g2 * 0.8) * 255.0
    arr[512:768, 512:1024, 0] = gbase * 1.04
    arr[512:768, 512:1024, 1] = gbase * 0.99
    arr[512:768, 512:1024, 2] = gbase * 0.88

    # Band D: Mowed airfield grass strip
    m1 = _noise(256, W, 401, amp=0.045)
    stripes = np.sin(np.linspace(0, 32 * math.pi, W, dtype=np.float32))[None, :] * 9.0
    arr[768:1024, :, 0] = 88.0 + m1 * 180.0 + stripes * 0.7
    arr[768:1024, :, 1] = 132.0 + m1 * 210.0 + stripes
    arr[768:1024, :, 2] = 66.0 + m1 * 140.0 + stripes * 0.4

    im_bahn = Image.fromarray(_clamp_u8(arr), mode='RGB')
    dr = ImageDraw.Draw(im_bahn)

    white = (238, 240, 236)
    yellow = (236, 190, 48)
    dr.rectangle([16, 12, W - 16, 19], fill=white)
    dr.rectangle([16, 237, W - 16, 244], fill=white)
    # Threshold piano keys on both ends
    for side_x in (20, W - 76):
        for k in range(8):
            ky = 28 + k * 25
            dr.rectangle([side_x, ky, side_x + 56, ky + 14], fill=white)
    # Touchdown aiming bars
    for side_x in (176, W - 236):
        dr.rectangle([side_x, 54, side_x + 60, 82], fill=white)
        dr.rectangle([side_x, 174, side_x + 60, 202], fill=white)
    # Dashed centerline
    for cx in range(160, W - 160, 56):
        dr.rectangle([cx, 124, cx + 32, 132], fill=white)

    # Runway numbers 09 / 27
    # Aspect ratio for 850 x 102 u on 1024 x 256 px: (850/1024) / (102/256) = 2.083x
    aspect_rwy = (850.0 / 1024.0) / (102.0 / 256.0)
    f_num = _font(90, True)
    t09 = Image.new('RGBA', (148, 118), (0, 0, 0, 0))
    ImageDraw.Draw(t09).text((12, 8), '09', font=f_num, fill=(242, 244, 240, 255))
    t09r = t09.rotate(-90, expand=True)
    t09r = t09r.resize((max(18, int(round(t09r.width / aspect_rwy))), min(198, t09r.height)), Image.LANCZOS)
    im_bahn.paste(t09r, (92, 128 - t09r.height // 2), t09r)
    t27 = Image.new('RGBA', (148, 118), (0, 0, 0, 0))
    ImageDraw.Draw(t27).text((12, 8), '27', font=f_num, fill=(242, 244, 240, 255))
    t27r = t27.rotate(90, expand=True)
    t27r = t27r.resize((max(18, int(round(t27r.width / aspect_rwy))), min(198, t27r.height)), Image.LANCZOS)
    im_bahn.paste(t27r, (W - 92 - t27r.width, 128 - t27r.height // 2), t27r)

    # Concrete expansion joints & taxiway markings (Band B: y 256..512)
    for jx in range(0, W, 64):
        dr.line([(jx, 256), (jx, 512)], fill=(138, 136, 130), width=2)
    for jy in range(256, 512, 64):
        dr.line([(0, jy), (W, jy)], fill=(138, 136, 130), width=2)
    # Yellow flight-line safety stripe across north apron edge & dashed model tie-down bays
    dr.rectangle([36, 476, W - 36, 486], fill=yellow)
    for px in range(110, 910, 120):
        dr.rectangle([px, 326, px + 6, 438], fill=(234, 234, 226))
    # Hold-short bars near taxiway exit
    dr.rectangle([420, 272, 604, 280], fill=yellow)
    for hx in range(420, 604, 24):
        dr.rectangle([hx, 286, hx + 14, 294], fill=yellow)

    # Helipad 'H' (Band C left: x 0..512, y 512..768 -> square center x 128..384)
    cx, cy = 256, 640
    dr.ellipse([cx - 108, cy - 108, cx + 108, cy + 108], outline=yellow, width=14)
    dr.ellipse([cx - 90, cy - 90, cx + 90, cy + 90], outline=white, width=4)
    dr.rectangle([cx - 48, cy - 58, cx - 26, cy + 58], fill=white)
    dr.rectangle([cx + 26, cy - 58, cx + 48, cy + 58], fill=white)
    dr.rectangle([cx - 48, cy - 11, cx + 48, cy + 11], fill=white)

    # Gravel parking stall dividers (Band C right: x 512..1024, y 512..768)
    for sx in range(564, 988, 72):
        dr.rectangle([sx, 534, sx + 5, 626], fill=(224, 220, 206))

    bahn_path = os.path.join(out_dir, 'flug_bahn.webp')
    im_bahn.save(bahn_path, 'WEBP', quality=86, method=6)

    # 2) flug_bau.webp (512x512, 4x4 grid of 128x128 tiles)
    BW = BH = 512
    bau = Image.new('RGB', (BW, BH), (180, 178, 172))
    bdr = ImageDraw.Draw(bau)

    def tile_rect(col, row):
        return (col * 128, row * 128, col * 128 + 128, row * 128 + 128)

    wn = _noise(128, 128, 501, amp=0.045)
    tarr = np.zeros((128, 128, 3), dtype=np.float32)
    for py in range(128):
        plank = py // 16
        shade = 0.88 + ((plank * 37) % 11) * 0.022
        seam = 0.45 if (py % 16 == 0) else 1.0
        grain = math.sin(py * 1.4 + plank) * 0.03
        tarr[py, :, 0] = (176 * shade + grain * 180 + wn[py, :] * 180) * seam
        tarr[py, :, 1] = (128 * shade + grain * 140 + wn[py, :] * 140) * seam
        tarr[py, :, 2] = (82 * shade + grain * 90 + wn[py, :] * 110) * seam
    bau.paste(Image.fromarray(_clamp_u8(tarr)), tile_rect(0, 0)[:2])

    carr = np.zeros((128, 128, 3), dtype=np.float32)
    cn = _noise(128, 128, 502, amp=0.025)
    ribs = np.sin(np.linspace(0, 20 * math.pi, 128, dtype=np.float32))[None, :] * 26.0
    for ch, tint in enumerate((0.96, 0.99, 1.03)):
        carr[:, :, ch] = (168.0 + ribs + cn * 140.0) * tint
    bau.paste(Image.fromarray(_clamp_u8(carr)), tile_rect(1, 0)[:2])

    rarr = np.zeros((128, 128, 3), dtype=np.float32)
    rn = _noise(128, 128, 503, amp=0.04)
    for py in range(128):
        row_i = py // 16
        ov = 0.60 if (py % 16 == 15) else 0.92 + (py % 16) * 0.008
        for px in range(128):
            col_i = (px + (row_i % 2) * 8) // 16
            var = 0.90 + (((row_i * 7 + col_i * 13) % 9) * 0.025)
            wave = math.sin(((px + (row_i % 2) * 8) % 16) / 16.0 * math.pi) * 0.14 + 0.90
            rarr[py, px, 0] = (176 * var * wave * ov + rn[py, px] * 140)
            rarr[py, px, 1] = (86 * var * wave * ov + rn[py, px] * 90)
            rarr[py, px, 2] = (58 * var * wave * ov + rn[py, px] * 70)
    bau.paste(Image.fromarray(_clamp_u8(rarr)), tile_rect(2, 0)[:2])

    pn = _noise(128, 128, 504, amp=0.045) + _noise(128, 128, 505, amp=0.05, blur=4.0)
    parr = np.stack([(156 + pn * 180) * t for t in (1.0, 0.99, 0.96)], axis=-1)
    bau.paste(Image.fromarray(_clamp_u8(parr)), tile_rect(3, 0)[:2])

    sarr = np.zeros((128, 128, 3), dtype=np.float32)
    sn = _noise(128, 128, 506, amp=0.025)
    for px in range(128):
        seam = 1.25 if (px % 16 == 0) else (0.76 if (px % 16 == 1) else 1.0)
        sarr[:, px, 0] = (76 + sn[:, px] * 110) * seam
        sarr[:, px, 1] = (88 + sn[:, px] * 120) * seam
        sarr[:, px, 2] = (104 + sn[:, px] * 130) * seam
    bau.paste(Image.fromarray(_clamp_u8(sarr)), tile_rect(0, 1)[:2])

    x0, y0, x1, y1 = tile_rect(1, 1)
    bdr.rectangle([x0, y0, x1, y1], fill=(230, 226, 218))
    bdr.rectangle([x0 + 10, y0 + 10, x1 - 10, y1 - 10], fill=(74, 118, 152))
    bdr.polygon([(x0 + 10, y0 + 78), (x0 + 78, y0 + 10), (x0 + 104, y0 + 10), (x0 + 10, y0 + 104)], fill=(122, 168, 200))
    bdr.rectangle([x0 + 60, y0 + 10, x0 + 68, y1 - 10], fill=(236, 232, 224))
    bdr.rectangle([x0 + 10, y0 + 60, x1 - 10, y0 + 68], fill=(236, 232, 224))

    x0, y0, x1, y1 = tile_rect(2, 1)
    bdr.rectangle([x0, y0, x1, y1], fill=(116, 72, 42))
    bdr.rectangle([x0 + 8, y0 + 8, x1 - 8, y1 - 8], outline=(82, 48, 26), width=5)
    bdr.rectangle([x0 + 28, y0 + 20, x1 - 28, y0 + 66], fill=(92, 134, 162), outline=(228, 224, 216), width=4)
    bdr.rectangle([x0 + 28, y0 + 78, x1 - 28, y1 - 18], outline=(82, 48, 26), width=3)
    bdr.ellipse([x1 - 26, y0 + 64, x1 - 16, y0 + 74], fill=(214, 184, 96))

    on = _noise(128, 128, 507, amp=0.04)
    oarr = np.zeros((128, 128, 3), dtype=np.float32)
    for py in range(128):
        g = math.sin(py * 0.65) * 8 + math.sin(py * 2.1) * 4
        oarr[py, :, 0] = 186 + g + on[py, :] * 140
        oarr[py, :, 1] = 148 + g * 0.8 + on[py, :] * 120
        oarr[py, :, 2] = 98 + g * 0.6 + on[py, :] * 90
    bau.paste(Image.fromarray(_clamp_u8(oarr)), tile_rect(3, 1)[:2])

    x0, y0, x1, y1 = 0, 256, 256, 384
    bdr.rectangle([x0, y0, x1, y1], fill=(28, 62, 108))
    bdr.rectangle([x0 + 6, y0 + 6, x1 - 6, y1 - 6], outline=(238, 240, 244), width=5)
    bdr.text((22, 274), 'MFG OMEGA', font=_font(34, True), fill=(246, 248, 250))
    bdr.text((34, 326), 'MODELLFLUGPLATZ', font=_font(20, True), fill=(244, 198, 68))

    x0, y0, x1, y1 = tile_rect(2, 2)
    bdr.rectangle([x0, y0, x1, y1], fill=(236, 232, 222))
    bdr.rectangle([x0 + 4, y0 + 4, x1 - 4, y1 - 4], outline=(52, 82, 58), width=5)
    bdr.rectangle([x0 + 10, y0 + 10, x1 - 10, y0 + 34], fill=(42, 92, 62))
    bdr.text((x0 + 18, y0 + 15), '2.4 GHz', font=_font(16, True), fill=(244, 244, 240))
    for i, col in enumerate(((220, 62, 48), (44, 138, 214), (236, 178, 42), (70, 168, 86))):
        ry = y0 + 46 + i * 18
        bdr.rectangle([x0 + 14, ry, x0 + 28, ry + 11], fill=col)
        bdr.rectangle([x0 + 34, ry + 3, x1 - 16, ry + 8], fill=(108, 114, 122))

    stn = _noise(128, 128, 508, amp=0.025)
    starr = np.stack([(64 + stn * 90) * t for t in (0.94, 0.98, 1.06)], axis=-1)
    bau.paste(Image.fromarray(_clamp_u8(starr)), tile_rect(3, 2)[:2])

    x0, y0, x1, y1 = tile_rect(0, 3)
    bdr.rectangle([x0, y0, x1, y1], fill=(22, 44, 88))
    for gx in range(x0, x1 + 1, 16):
        bdr.line([(gx, y0), (gx, y1)], fill=(192, 206, 224), width=2)
    for gy in range(y0, y1 + 1, 32):
        bdr.line([(x0, gy), (x1, gy)], fill=(192, 206, 224), width=2)
    bdr.rectangle([x0, y0, x1, y1], outline=(210, 216, 224), width=4)

    pln = _noise(128, 128, 509, amp=0.03) + _noise(128, 128, 510, amp=0.03, blur=5.0)
    plarr = np.stack([(226 + pln * 120) * t for t in (1.02, 1.00, 0.94)], axis=-1)
    bau.paste(Image.fromarray(_clamp_u8(plarr)), tile_rect(1, 3)[:2])

    x0, y0, x1, y1 = tile_rect(2, 3)
    bdr.rectangle([x0, y0, x1, y1], fill=(178, 208, 226))
    for gx in range(x0, x1, 16):
        bdr.line([(gx, y0), (gx, y1)], fill=(138, 168, 190), width=2)

    bdr.rectangle(tile_rect(3, 3), fill=(48, 96, 62))
    tr3 = tile_rect(3, 3)
    bdr.rectangle([tr3[0] + 6, tr3[1] + 6, tr3[2] - 6, tr3[3] - 6], outline=(32, 68, 44), width=4)

    bau_path = os.path.join(out_dir, 'flug_bau.webp')
    bau.save(bau_path, 'WEBP', quality=86, method=6)

    # 3) flug_detail.webp (512x1024 RGBA, 4x8 grid of 128x128 tiles)
    det = Image.new('RGBA', (512, 1024), (240, 240, 240, 255))
    ddr = ImageDraw.Draw(det)

    # Row 0
    for k in range(5):
        col = (232, 62, 34, 255) if (k % 2 == 0) else (246, 246, 242, 255)
        ddr.rectangle([int(k * 128 / 5), 0, int((k + 1) * 128 / 5), 128], fill=col)
    for k in range(4):
        col = (224, 48, 36, 255) if (k % 2 == 0) else (244, 244, 242, 255)
        ddr.rectangle([128, k * 32, 256, k * 32 + 32], fill=col)
    # [2,0] alpha-cutout wire safety mesh (isolated strictly inside tile)
    mesh_tile = Image.new('RGBA', (128, 128), (0, 0, 0, 0))
    mdr = ImageDraw.Draw(mesh_tile)
    for i in range(0, 128, 16):
        mdr.rectangle([i, 0, i + 2, 128], fill=(48, 56, 62, 255))
        mdr.rectangle([0, i, 128, i + 2], fill=(48, 56, 62, 255))
    det.paste(mesh_tile, (256, 0))
    # [3,0] yellow/black hazard stripes (isolated temp image)
    haz = Image.new('RGBA', (128, 128), (238, 192, 34, 255))
    hdr = ImageDraw.Draw(haz)
    for k in range(-2, 6):
        hdr.polygon([(k * 32, 0), (k * 32 + 16, 0), (k * 32 - 32, 128), (k * 32 - 48, 128)], fill=(30, 32, 36, 255))
    det.paste(haz, (384, 0))

    # Row 1
    ddr.rectangle([0, 128, 128, 256], fill=(224, 52, 36, 255))
    ddr.rectangle([128, 128, 256, 256], fill=(244, 246, 242, 255))
    ddr.rectangle([256, 128, 384, 256], fill=(24, 96, 178, 255))
    ddr.rectangle([256, 176, 384, 204], fill=(244, 246, 248, 255))
    ddr.rectangle([256, 184, 384, 196], fill=(238, 186, 36, 255))
    ddr.rectangle([384, 128, 512, 256], fill=(196, 42, 36, 255))
    ddr.rectangle([396, 148, 500, 166], fill=(224, 226, 228, 255))

    # Row 2
    hn = _noise(128, 128, 601, amp=0.09)
    harr = np.zeros((128, 128, 4), dtype=np.float32)
    harr[:, :, 0] = 62 + hn * 180
    harr[:, :, 1] = 104 + hn * 220
    harr[:, :, 2] = 48 + hn * 150
    harr[:, :, 3] = 255
    det.paste(Image.fromarray(_clamp_u8(harr), mode='RGBA'), (0, 256))
    an = _noise(128, 128, 602, amp=0.03)
    aarr = np.stack([(194 + an * 110) * t for t in (0.98, 1.0, 1.03)], axis=-1)
    aarr = np.concatenate([aarr, np.full((128, 128, 1), 255, dtype=np.float32)], axis=-1)
    det.paste(Image.fromarray(_clamp_u8(aarr), mode='RGBA'), (128, 256))
    ddr.rectangle([256, 256, 384, 384], fill=(44, 112, 186, 255))
    ddr.rectangle([384, 256, 512, 384], fill=(48, 52, 56, 255))

    # Row 3
    ddr.rectangle([0, 384, 128, 512], fill=(64, 224, 112, 255))
    ddr.rectangle([128, 384, 256, 512], fill=(142, 102, 66, 255))
    ddr.rectangle([256, 384, 384, 512], fill=(142, 148, 156, 255))
    ddr.rectangle([384, 384, 512, 512], fill=(238, 236, 228, 255))

    # Row 4: car body metallic paints + tinted car glass
    ddr.rectangle([0, 512, 128, 640], fill=(192, 198, 208, 255))    # silver car
    ddr.rectangle([128, 512, 256, 640], fill=(42, 82, 142, 255))    # deep blue car
    ddr.rectangle([256, 512, 384, 640], fill=(142, 42, 48, 255))    # burgundy car
    ddr.rectangle([384, 512, 512, 640], fill=(34, 48, 62, 255))     # dark tinted glass

    # Row 5: human pilot clothing, skin, transmitter
    ddr.rectangle([0, 640, 128, 768], fill=(218, 174, 140, 255))    # skin tone
    ddr.rectangle([128, 640, 256, 768], fill=(50, 74, 110, 255))    # denim jeans
    ddr.rectangle([256, 640, 384, 768], fill=(226, 114, 38, 255))   # hi-vis orange jacket
    ddr.rectangle([384, 640, 512, 768], fill=(38, 42, 48, 255))     # dark RC transmitter

    # Row 6: subtle car headlights / taillights / license plate accents
    ddr.rectangle([0, 768, 128, 896], fill=(238, 240, 224, 255))    # headlight lens
    ddr.rectangle([128, 768, 256, 896], fill=(186, 36, 32, 255))    # taillight lens
    ddr.rectangle([256, 768, 384, 896], fill=(56, 128, 72, 255))    # pilot green polo
    ddr.rectangle([384, 768, 512, 896], fill=(204, 180, 112, 255))  # khaki trousers

    det_path = os.path.join(out_dir, 'flug_detail.webp')
    det.save(det_path, 'WEBP', quality=86, method=6)

    return ['flug_bahn.webp', 'flug_bau.webp', 'flug_detail.webp']


# ---------------------------------------------------------------------------
# UV-Helfer (Blender UV: v=0 unten, v=1 oben!)
# ---------------------------------------------------------------------------
def tile_uv(col, row, cols=4, rows=4, pad=0.008):
    u0 = col / cols + pad
    u1 = (col + 1) / cols - pad
    v1 = 1.0 - row / rows - pad
    v0 = 1.0 - (row + 1) / rows + pad
    return (u0, v0, u1, v1)


def det_uv(col, row, pad=0.006):
    return tile_uv(col, row, cols=4, rows=8, pad=pad)


def band_uv(y0_px, y1_px, x0_px=0, x1_px=1024, W=1024, H=1024, pad=0.002):
    return (x0_px / W + pad, 1.0 - y1_px / H + pad, x1_px / W - pad, 1.0 - y0_px / H - pad)


# ---------------------------------------------------------------------------
# Blender-Szene (Blender X=Ost, Y=Nord, Z=Hoch)
# Export-Mapping: OmegaSim X=bx, Y_up=bz, Z_sued=-by (det=+1)
# ---------------------------------------------------------------------------
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, img_path, alpha=False, roughness=0.72, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(img_path, check_existing=True)
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if alpha:
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
        if hasattr(mat, 'blend_method'):
            mat.blend_method = 'CLIP'
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def create_obj(name, bm, mat, smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def _set_face_uv_rect(face, uv_layer, u0, v0, u1, v1):
    n = face.normal
    ref = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
    tx = ref.cross(n).normalized()
    ty = n.cross(tx).normalized()
    cs = [(l.vert.co.dot(tx), l.vert.co.dot(ty)) for l in face.loops]
    mnx = min(p[0] for p in cs); mxx = max(p[0] for p in cs)
    mny = min(p[1] for p in cs); mxy = max(p[1] for p in cs)
    dx = max(1e-5, mxx - mnx); dy = max(1e-5, mxy - mny)
    for l, (px, py) in zip(face.loops, cs):
        fu = (px - mnx) / dx
        fv = (py - mny) / dy
        l[uv_layer].uv = (u0 + fu * (u1 - u0), v0 + fv * (v1 - v0))


def _set_face_uv_world_xy(face, uv_layer, x0, x1, y0, y1, u0, v0, u1, v1):
    dx = max(1e-5, x1 - x0); dy = max(1e-5, y1 - y0)
    for l in face.loops:
        fu = (l.vert.co.x - x0) / dx
        fv = (l.vert.co.y - y0) / dy
        l[uv_layer].uv = (u0 + fu * (u1 - u0), v0 + fv * (v1 - v0))


def add_beveled_box(bm, uv_layer, center, size, uv_rect, bevel=0.0, rot_euler=None, world_xy_uv=None):
    sx, sy, sz = size
    mat = Matrix.Translation(center)
    if rot_euler is not None:
        mat = mat @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
    mat = mat @ Matrix.Diagonal((sx, sy, sz, 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = res['verts']
    edges = list({e for v in verts for e in v.link_edges})
    faces_before = set(bm.faces)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    new_faces = [f for f in bm.faces if f not in faces_before]
    cube_faces = list({f for v in verts if v.is_valid for f in v.link_faces})
    target_faces = list(set(new_faces) | set(cube_faces))
    for f in target_faces:
        if world_xy_uv is not None and f.normal.z > 0.65:
            _set_face_uv_world_xy(f, uv_layer, *world_xy_uv)
        else:
            _set_face_uv_rect(f, uv_layer, *uv_rect)
    return verts


def add_cylinder(bm, uv_layer, center, r1, r2, depth, segs, uv_rect, rot_euler=None, cap_uv=None, world_xy_cap=None):
    mat = Matrix.Translation(center)
    if rot_euler is not None:
        mat = mat @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=r1, radius2=r2, depth=depth, matrix=mat
    )
    verts = res['verts']
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        if abs(f.normal.z) > 0.7 and rot_euler is None:
            if world_xy_cap is not None and f.normal.z > 0.7:
                _set_face_uv_world_xy(f, uv_layer, *world_xy_cap)
            else:
                _set_face_uv_rect(f, uv_layer, *(cap_uv if cap_uv else uv_rect))
        elif rot_euler is not None:
            _set_face_uv_rect(f, uv_layer, *uv_rect)
        else:
            u0, v0, u1, v1 = uv_rect
            for l in f.loops:
                p = l.vert.co - Vector(center)
                ang = (math.atan2(p.y, p.x) + math.pi) / (2.0 * math.pi)
                fv = max(0.0, min(1.0, (p.z + depth * 0.5) / max(1e-5, depth)))
                l[uv_layer].uv = (u0 + ang * (u1 - u0), v0 + fv * (v1 - v0))
    return verts


def add_uv_sphere(bm, uv_layer, center, r, uv_rect, u_segs=20, v_segs=10):
    res = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=r, matrix=Matrix.Translation(center))
    verts = res['verts']
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        _set_face_uv_rect(f, uv_layer, *uv_rect)
    return verts


def add_parked_car(bm, uv_layer, cx, cy, z0, yaw_deg, body_uv, glass_uv, tire_uv, rim_uv, head_uv, tail_uv, dark_uv):
    """Real-scale PKW (~37.0 x 15.5 x 13.1 u = 4.35 x 1.82 x 1.54 m) facing south (-Y)."""
    yr = math.radians(yaw_deg)
    ca, sa = math.cos(yr), math.sin(yr)

    def loc(lx, ly, lz):
        return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, z0 + lz)

    rot = (0.0, 0.0, yr)
    # 4 wheels (24-seg cylinders rotated with axle along local X)
    for wx in (-7.4, 7.4):
        for wy in (-11.2, 11.4):
            add_cylinder(bm, uv_layer, loc(wx, wy, 2.7), 2.7, 2.7, 1.9, 24, tire_uv, rot_euler=(0.0, math.pi / 2, yr))
            rim_x = wx + (0.98 if wx > 0 else -0.98)
            add_cylinder(bm, uv_layer, loc(rim_x, wy, 2.7), 1.65, 1.65, 0.28, 24, rim_uv, rot_euler=(0.0, math.pi / 2, yr))
    # Main beveled lower body (length 37 along Y, width 15.5 along X)
    add_beveled_box(bm, uv_layer, loc(0.0, 0.0, 5.5), (15.5, 36.8, 5.6), body_uv, bevel=0.85, rot_euler=rot)
    # Bumpers & lower grille
    add_beveled_box(bm, uv_layer, loc(0.0, -18.3, 3.8), (15.2, 1.6, 2.2), dark_uv, bevel=0.35, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(0.0, 18.3, 3.8), (15.2, 1.6, 2.2), dark_uv, bevel=0.35, rot_euler=rot)
    # Tapered greenhouse cabin (width 13.6, length 20.5, roof top 13.1 u)
    add_beveled_box(bm, uv_layer, loc(0.0, 2.0, 10.4), (13.4, 20.0, 5.3), body_uv, bevel=1.1, rot_euler=rot)
    # Dark tinted glass wrap band
    add_beveled_box(bm, uv_layer, loc(0.0, -7.8, 10.2), (11.6, 1.0, 3.6), glass_uv, bevel=0.18, rot_euler=(math.radians(-26), 0.0, yr))
    add_beveled_box(bm, uv_layer, loc(0.0, 11.7, 10.2), (11.4, 1.0, 3.5), glass_uv, bevel=0.18, rot_euler=(math.radians(22), 0.0, yr))
    add_beveled_box(bm, uv_layer, loc(-6.58, 2.0, 10.2), (0.55, 14.8, 3.1), glass_uv, bevel=0.10, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(6.58, 2.0, 10.2), (0.55, 14.8, 3.1), glass_uv, bevel=0.10, rot_euler=rot)
    # Headlights (south = front) & taillights (north = rear)
    for lx in (-5.2, 5.2):
        add_beveled_box(bm, uv_layer, loc(lx, -18.35, 6.2), (3.0, 0.55, 1.4), head_uv, bevel=0.14, rot_euler=rot)
        add_beveled_box(bm, uv_layer, loc(lx, 18.35, 6.5), (3.2, 0.55, 1.3), tail_uv, bevel=0.14, rot_euler=rot)
    # Side mirrors
    for lx in (-8.3, 8.3):
        add_beveled_box(bm, uv_layer, loc(lx, -5.8, 8.7), (1.8, 1.1, 0.9), body_uv, bevel=0.22, rot_euler=rot)


def add_rc_pilot(bm, uv_layer, px, py, z_feet, shirt_uv, pants_uv, skin_uv, cap_uv, dark_uv, alu_uv):
    """Stylized human-scale RC pilot (15.5 u = 1.82 m tall) facing south (-Y) toward runway."""
    # Shoes
    for sx in (-0.95, 0.95):
        add_beveled_box(bm, uv_layer, (px + sx, py - 0.35, z_feet + 0.42), (1.25, 2.3, 0.84), dark_uv, bevel=0.18)
        # Legs
        add_cylinder(bm, uv_layer, (px + sx, py, z_feet + 4.1), 0.72, 0.82, 6.8, 16, pants_uv)
    # Torso jacket
    add_beveled_box(bm, uv_layer, (px, py, z_feet + 9.9), (4.1, 2.3, 5.4), shirt_uv, bevel=0.55)
    # Upper & bent lower arms holding RC transmitter in front (-Y)
    for sx in (-2.2, 2.2):
        add_cylinder(bm, uv_layer, (px + sx, py - 0.5, z_feet + 10.6), 0.52, 0.58, 3.3, 12, shirt_uv, rot_euler=(math.radians(32), 0.0, 0.0))
        add_cylinder(bm, uv_layer, (px + sx * 0.72, py - 1.9, z_feet + 9.2), 0.44, 0.48, 2.6, 12, skin_uv, rot_euler=(math.radians(82), 0.0, math.radians(-sx * 8)))
    # RC Transmitter box + antenna
    add_beveled_box(bm, uv_layer, (px, py - 2.95, z_feet + 9.25), (2.2, 1.5, 0.85), dark_uv, bevel=0.12, rot_euler=(math.radians(18), 0.0, 0.0))
    add_cylinder(bm, uv_layer, (px + 0.2, py - 3.65, z_feet + 10.25), 0.08, 0.05, 1.8, 12, alu_uv, rot_euler=(math.radians(28), 0.0, 0.0))
    # Neck + 24-seg head + baseball cap
    add_cylinder(bm, uv_layer, (px, py, z_feet + 12.9), 0.52, 0.52, 0.9, 16, skin_uv)
    add_uv_sphere(bm, uv_layer, (px, py, z_feet + 14.15), 1.25, skin_uv, u_segs=24, v_segs=12)
    add_cylinder(bm, uv_layer, (px, py + 0.05, z_feet + 14.95), 1.32, 1.15, 0.88, 24, cap_uv)
    add_beveled_box(bm, uv_layer, (px, py - 1.18, z_feet + 14.58), (2.05, 1.45, 0.22), cap_uv, bevel=0.06, rot_euler=(math.radians(10), 0.0, 0.0))


def build_airfield(out_dir, textures):
    mat_bahn = make_material('Mat_FlugBahn', os.path.join(out_dir, textures[0]), alpha=False, roughness=0.84)
    mat_bau = make_material('Mat_FlugBau', os.path.join(out_dir, textures[1]), alpha=False, roughness=0.68)
    mat_det = make_material('Mat_FlugDetail', os.path.join(out_dir, textures[2]), alpha=True, roughness=0.58)

    objs = []

    # ------------------------------------------------------------------
    # A) Bodenflaechen (Welt-Gras liegt bei y = -0.05; Bahn-Oberkante z = +0.05)
    # ------------------------------------------------------------------
    bm_g = bmesh.new()
    uv_g = bm_g.loops.layers.uv.new('UVMap')

    uv_runway = band_uv(0, 256)
    uv_apron = band_uv(256, 512)
    uv_heli = band_uv(512, 768, 0, 512)
    uv_gravel = band_uv(512, 768, 512, 1024)
    uv_grass_strip = band_uv(768, 1024)
    uv_concrete_edge = band_uv(260, 320, 0, 128)

    # Mowed grass border strip (920 x 150 u, top z=+0.02)
    add_beveled_box(
        bm_g, uv_g, (0, 0, -0.01), (920, 150, 0.06), uv_grass_strip, bevel=0.0,
        world_xy_uv=(-460, 460, -75, 75, *uv_grass_strip)
    )
    # Main paved asphalt runway 09 / 27 (850 x 102 u = 100 x 12 m, top z=+0.05)
    add_beveled_box(
        bm_g, uv_g, (0, 0, 0.01), (850, 102, 0.08), uv_concrete_edge, bevel=0.04,
        world_xy_uv=(-425, 425, -51, 51, *uv_runway)
    )
    # Taxiway connector (52 x 56 u, bx: -26..+26, by: +51..+107, top z=+0.045)
    add_beveled_box(
        bm_g, uv_g, (0, 79, 0.005), (52, 56, 0.08), uv_concrete_edge, bevel=0.03,
        world_xy_uv=(-26, 26, 51, 107, *band_uv(260, 310, 410, 614))
    )
    # Concrete flight-line apron (390 x 102 u, bx: -245..+145, by: +105..+207, top z=+0.045)
    add_beveled_box(
        bm_g, uv_g, (-50, 156, 0.005), (390, 102, 0.08), uv_concrete_edge, bevel=0.03,
        world_xy_uv=(-245, 145, 105, 207, *uv_apron)
    )
    # Neck linking apron east to circular helipad
    add_beveled_box(
        bm_g, uv_g, (158, 152, 0.003), (34, 40, 0.08), uv_concrete_edge, bevel=0.025,
        world_xy_uv=(141, 175, 132, 172, *band_uv(270, 360, 0, 256))
    )
    # Circular Concrete Helipad H (center bx=+195, by=+152, r=32 u -> 64 u dia = 7.5 m, top z=+0.06)
    add_cylinder(
        bm_g, uv_g, (195, 152, 0.02), 32.8, 32.0, 0.08, 32, uv_concrete_edge,
        cap_uv=uv_heli,
        world_xy_cap=(195 - 32.0, 195 + 32.0, 152 - 32.0, 152 + 32.0, *band_uv(512 + 12, 768 - 12, 128 + 12, 384 - 12))
    )
    # Concrete walkway behind flight line (bx: -245..+160, by: +207..+268, top z=+0.038)
    add_beveled_box(
        bm_g, uv_g, (-42.5, 237.5, -0.002), (405, 61, 0.08), uv_concrete_edge, bevel=0.025,
        world_xy_uv=(-245, 160, 207, 268, *band_uv(264, 500, 0, 512))
    )
    # Gravel parking lot & access road behind clubhouse (bx: -290..+290, by: +365..+448, top z=+0.03)
    add_beveled_box(
        bm_g, uv_g, (0, 406.5, -0.01), (580, 83, 0.08), uv_gravel, bevel=0.02,
        world_xy_uv=(-290, 290, 365, 448, *uv_gravel)
    )
    # Gravel driveway east
    add_beveled_box(
        bm_g, uv_g, (425, 405, -0.012), (270, 40, 0.08), uv_gravel, bevel=0.02,
        world_xy_uv=(290, 560, 385, 425, *uv_gravel)
    )
    objs.append(create_obj('Airfield_Ground', bm_g, mat_bahn, smooth=False))

    # ------------------------------------------------------------------
    # B) Gebaeude & Moebel im echten 1:1 Menschenmassstab (S_M = 8.5 u/m)
    # ------------------------------------------------------------------
    bm_b = bmesh.new()
    uv_b = bm_b.loops.layers.uv.new('UVMap')

    uv_timber = tile_uv(0, 0)
    uv_corrug = tile_uv(1, 0)
    uv_tile_roof = tile_uv(2, 0)
    uv_plinth = tile_uv(3, 0)
    uv_slate = tile_uv(0, 1)
    uv_window = tile_uv(1, 1)
    uv_door = tile_uv(2, 1)
    uv_oak = tile_uv(3, 1)
    uv_sign = (0.004, 1.0 - 380 / 512, 252 / 512, 1.0 - 260 / 512)
    uv_freq = tile_uv(2, 2)
    uv_steel = tile_uv(3, 2)
    uv_solar = tile_uv(0, 3)
    uv_plaster = tile_uv(1, 3)
    uv_skylight = tile_uv(2, 3)
    uv_shutter = tile_uv(3, 3)

    # --- 1) RC Club House (MFG OMEGA) at (-115, +298), ridge height 44 u ---
    cx, cy = -115.0, 298.0
    add_beveled_box(bm_b, uv_b, (cx, cy, 1.6), (114.0, 70.0, 3.2), uv_plinth, bevel=0.30)
    add_beveled_box(bm_b, uv_b, (cx, cy + 7.0, 15.7), (106.0, 52.0, 25.0), uv_timber, bevel=0.30)
    # Veranda deck & steps
    add_beveled_box(bm_b, uv_b, (cx, cy - 29.0, 2.1), (108.0, 22.0, 1.8), uv_oak, bevel=0.18)
    add_beveled_box(bm_b, uv_b, (cx, cy - 41.5, 0.9), (22.0, 5.5, 1.8), uv_plinth, bevel=0.16)
    # 5 veranda columns & base plinths
    for px in (-48.0, -24.0, 0.0, 24.0, 48.0):
        add_beveled_box(bm_b, uv_b, (cx + px, cy - 38.0, 4.0), (2.8, 2.8, 2.0), uv_plinth, bevel=0.15)
        add_beveled_box(bm_b, uv_b, (cx + px, cy - 38.0, 14.0), (1.8, 1.8, 20.0), uv_timber, bevel=0.15)
    # Veranda balustrade (top rail at z=10.6 -> 7.6 u = 0.9 m above veranda deck)
    for bx0, bx1 in ((-47.0, -12.0), (12.0, 47.0)):
        add_beveled_box(bm_b, uv_b, (cx + (bx0 + bx1) / 2, cy - 38.0, 10.6), (bx1 - bx0, 1.0, 0.72), uv_timber, bevel=0.10)
        add_beveled_box(bm_b, uv_b, (cx + (bx0 + bx1) / 2, cy - 38.0, 5.4), (bx1 - bx0, 0.85, 0.56), uv_timber, bevel=0.08)
        for sx in np.linspace(bx0 + 3.5, bx1 - 3.5, 5):
            add_beveled_box(bm_b, uv_b, (cx + float(sx), cy - 38.0, 8.0), (0.6, 0.6, 4.8), uv_timber)
    # Front fascia header & MFG OMEGA sign facing south
    add_beveled_box(bm_b, uv_b, (cx, cy - 38.2, 24.0), (109.0, 2.0, 2.3), uv_timber, bevel=0.16)
    add_beveled_box(bm_b, uv_b, (cx, cy - 39.5, 26.8), (42.0, 1.0, 9.0), uv_steel, bevel=0.18)
    f_vs = [
        bm_b.verts.new((cx - 20.2, cy - 40.15, 22.8)),
        bm_b.verts.new((cx + 20.2, cy - 40.15, 22.8)),
        bm_b.verts.new((cx + 20.2, cy - 40.15, 30.8)),
        bm_b.verts.new((cx - 20.2, cy - 40.15, 30.8)),
    ]
    fs = bm_b.faces.new(f_vs)
    for l, uv in zip(fs.loops, [(uv_sign[0], uv_sign[1]), (uv_sign[2], uv_sign[1]), (uv_sign[2], uv_sign[3]), (uv_sign[0], uv_sign[3])]):
        l[uv_b].uv = uv
    # Front door (10.5 x 18.0 u = 1.24 x 2.12 m -> taller than P-51D!)
    add_beveled_box(bm_b, uv_b, (cx, cy - 19.3, 12.0), (10.5, 0.9, 18.0), uv_door, bevel=0.12)
    # Front windows + sills + green shutters
    for wx in (-36.0, -19.0, 19.0, 36.0):
        add_beveled_box(bm_b, uv_b, (cx + wx, cy - 19.3, 14.8), (11.5, 0.95, 9.5), uv_window, bevel=0.12)
        add_beveled_box(bm_b, uv_b, (cx + wx, cy - 20.0, 9.7), (13.0, 1.6, 0.8), uv_plaster, bevel=0.10)
        add_beveled_box(bm_b, uv_b, (cx + wx - 7.1, cy - 19.65, 14.8), (2.5, 0.65, 9.4), uv_shutter, bevel=0.08)
        add_beveled_box(bm_b, uv_b, (cx + wx + 7.1, cy - 19.65, 14.8), (2.5, 0.65, 9.4), uv_shutter, bevel=0.08)
    # Rear & side windows
    for wx in (-32.0, 0.0, 32.0):
        add_beveled_box(bm_b, uv_b, (cx + wx, cy + 33.3, 14.8), (11.5, 0.9, 9.0), uv_window, bevel=0.10)
    for sx in (-53.3, 53.3):
        add_beveled_box(bm_b, uv_b, (cx + sx, cy + 7.5, 14.8), (0.9, 12.0, 9.0), uv_window, bevel=0.10)
    # Pitched terracotta roof (ridge z=44 u)
    pitch = math.radians(22)
    slope_len = 42.5
    add_beveled_box(bm_b, uv_b, (cx, cy - 12.2, 35.6), (116.0, slope_len, 1.5), uv_tile_roof, bevel=0.18, rot_euler=(pitch, 0, 0))
    add_beveled_box(bm_b, uv_b, (cx, cy + 25.8, 35.6), (116.0, slope_len, 1.5), uv_tile_roof, bevel=0.18, rot_euler=(-pitch, 0, 0))
    add_beveled_box(bm_b, uv_b, (cx, cy + 6.8, 43.8), (117.0, 2.8, 1.7), uv_tile_roof, bevel=0.22)
    for sx in (-52.8, 52.8):
        g_vs = [
            bm_b.verts.new((cx + sx, cy - 19.2, 28.0)),
            bm_b.verts.new((cx + sx, cy + 33.2, 28.0)),
            bm_b.verts.new((cx + sx, cy + 6.8, 43.2)),
        ]
        gf = bm_b.faces.new(g_vs if sx > 0 else list(reversed(g_vs)))
        _set_face_uv_rect(gf, uv_b, *uv_timber)
    # Exposed rafter tails along front eave
    for rx in np.linspace(-52.0, 52.0, 15):
        add_beveled_box(bm_b, uv_b, (cx + float(rx), cy - 31.2, 26.2), (1.0, 5.2, 1.1), uv_oak)
    # Gutters & downspouts
    add_beveled_box(bm_b, uv_b, (cx, cy - 32.8, 25.8), (116.0, 1.2, 1.0), uv_steel, bevel=0.12)
    add_cylinder(bm_b, uv_b, (cx - 54.0, cy - 31.8, 13.5), 0.55, 0.55, 25.0, 16, uv_steel)
    add_cylinder(bm_b, uv_b, (cx + 54.0, cy - 31.8, 13.5), 0.55, 0.55, 25.0, 16, uv_steel)
    # Solar panels facing south
    for sx in (-28.0, 0.0, 28.0):
        add_beveled_box(bm_b, uv_b, (cx + sx, cy - 10.5, 37.3), (22.0, 14.5, 0.65), uv_solar, bevel=0.08, rot_euler=(pitch, 0, 0))

    # --- 2) Freestanding 2.4 GHz Frequency Board at (-212, +252) ---
    fx, fy = -212.0, 252.0
    add_beveled_box(bm_b, uv_b, (fx - 8.2, fy, 9.0), (1.0, 1.0, 18.0), uv_timber, bevel=0.08)
    add_beveled_box(bm_b, uv_b, (fx + 8.2, fy, 9.0), (1.0, 1.0, 18.0), uv_timber, bevel=0.08)
    add_beveled_box(bm_b, uv_b, (fx, fy, 12.2), (18.0, 1.1, 10.5), uv_steel, bevel=0.12)
    add_beveled_box(bm_b, uv_b, (fx, fy - 0.65, 12.2), (15.8, 0.35, 8.8), uv_freq)
    add_beveled_box(bm_b, uv_b, (fx, fy, 18.6), (20.8, 5.2, 0.9), uv_tile_roof, bevel=0.12, rot_euler=(0.24, 0, 0))

    # --- 3) Open RC Hangar (Flugzeughalle) at (+72, +302), ridge z=46 u ---
    hx, hy = 72.0, 302.0
    add_beveled_box(bm_b, uv_b, (hx, hy, 0.8), (124.0, 82.0, 1.6), uv_plinth, bevel=0.22)
    # Rear & side walls (height 32 u -> z=1.6..33.6)
    add_beveled_box(bm_b, uv_b, (hx, hy + 39.8, 17.6), (122.0, 2.2, 32.0), uv_corrug, bevel=0.18)
    add_beveled_box(bm_b, uv_b, (hx - 59.8, hy, 17.6), (2.2, 80.0, 32.0), uv_corrug, bevel=0.18)
    add_beveled_box(bm_b, uv_b, (hx + 59.8, hy, 17.6), (2.2, 80.0, 32.0), uv_corrug, bevel=0.18)
    # Front top header (25 u clear opening!) + parked sliding doors
    add_beveled_box(bm_b, uv_b, (hx, hy - 39.8, 30.1), (123.0, 2.4, 7.0), uv_corrug, bevel=0.16)
    add_beveled_box(bm_b, uv_b, (hx, hy - 41.5, 26.8), (126.0, 1.4, 1.2), uv_steel, bevel=0.12)
    add_beveled_box(bm_b, uv_b, (hx - 47.0, hy - 41.3, 14.1), (26.0, 1.2, 25.0), uv_slate, bevel=0.16)
    add_beveled_box(bm_b, uv_b, (hx + 47.0, hy - 41.3, 14.1), (26.0, 1.2, 25.0), uv_slate, bevel=0.16)
    # Steel portal I-beam columns
    for sx in (-58.0, -20.0, 20.0, 58.0):
        add_beveled_box(bm_b, uv_b, (hx + sx, hy + 38.0, 17.2), (1.9, 1.9, 32.4), uv_steel, bevel=0.10)
        if abs(sx) > 40:
            add_beveled_box(bm_b, uv_b, (hx + sx, hy - 38.2, 17.2), (2.2, 2.2, 32.4), uv_steel, bevel=0.10)
    # Interior oak workbench (top z=7.8 u)
    add_beveled_box(bm_b, uv_b, (hx - 24.0, hy + 33.5, 7.8), (46.0, 8.5, 0.8), uv_oak, bevel=0.10)
    for lx in (-44.0, -24.0, -4.0):
        add_beveled_box(bm_b, uv_b, (hx + lx, hy + 33.5, 4.6), (1.1, 7.4, 6.2), uv_steel)
    # Standing-seam slate roof + skylights (ridge z=46 u)
    hpitch = math.radians(13)
    add_beveled_box(bm_b, uv_b, (hx, hy - 21.5, 39.8), (128.0, 47.0, 1.4), uv_slate, bevel=0.18, rot_euler=(hpitch, 0, 0))
    add_beveled_box(bm_b, uv_b, (hx, hy + 21.5, 39.8), (128.0, 47.0, 1.4), uv_slate, bevel=0.18, rot_euler=(-hpitch, 0, 0))
    add_beveled_box(bm_b, uv_b, (hx, hy, 45.4), (129.0, 2.6, 1.5), uv_steel, bevel=0.20)
    for sx in (-34.0, 0.0, 34.0):
        add_beveled_box(bm_b, uv_b, (hx + sx, hy - 19.5, 40.7), (16.5, 12.5, 0.55), uv_skylight, bevel=0.08, rot_euler=(hpitch, 0, 0))
        add_beveled_box(bm_b, uv_b, (hx + sx, hy + 19.5, 40.7), (16.5, 12.5, 0.55), uv_skylight, bevel=0.08, rot_euler=(-hpitch, 0, 0))
    for sx in (-59.4, 59.4):
        gv = [
            bm_b.verts.new((hx + sx, hy - 39.8, 33.4)),
            bm_b.verts.new((hx + sx, hy + 39.8, 33.4)),
            bm_b.verts.new((hx + sx, hy, 45.0)),
        ]
        gf = bm_b.faces.new(gv if sx > 0 else list(reversed(gv)))
        _set_face_uv_rect(gf, uv_b, *uv_corrug)

    # --- 4) Shade Pavilion (Pavillon) at (+218, +288) ---
    px0, py0 = 218.0, 288.0
    add_beveled_box(bm_b, uv_b, (px0, py0, 0.75), (66.0, 44.0, 1.5), uv_plinth, bevel=0.20)
    for cxp in (-28.5, 0.0, 28.5):
        for cyp in (-18.5, 18.5):
            add_beveled_box(bm_b, uv_b, (px0 + cxp, py0 + cyp, 11.75), (1.6, 1.6, 20.5), uv_timber, bevel=0.12)
    add_beveled_box(bm_b, uv_b, (px0, py0 - 18.5, 22.0), (61.0, 1.8, 1.8), uv_timber, bevel=0.12)
    add_beveled_box(bm_b, uv_b, (px0, py0 + 18.5, 22.0), (61.0, 1.8, 1.8), uv_timber, bevel=0.12)
    add_beveled_box(bm_b, uv_b, (px0, py0 - 11.8, 25.4), (70.0, 25.5, 1.1), uv_tile_roof, bevel=0.15, rot_euler=(0.26, 0, 0))
    add_beveled_box(bm_b, uv_b, (px0, py0 + 11.8, 25.4), (70.0, 25.5, 1.1), uv_tile_roof, bevel=0.15, rot_euler=(-0.26, 0, 0))
    add_beveled_box(bm_b, uv_b, (px0, py0, 28.8), (71.0, 2.0, 1.2), uv_tile_roof, bevel=0.16)
    # 2 human-scale picnic tables (table top 6.6 u, bench 4.0 u)
    for tx in (-14.5, 14.5):
        add_beveled_box(bm_b, uv_b, (px0 + tx, py0, 6.6), (19.0, 6.8, 0.72), uv_oak, bevel=0.08)
        add_beveled_box(bm_b, uv_b, (px0 + tx, py0 - 6.0, 4.0), (19.0, 2.6, 0.62), uv_oak, bevel=0.08)
        add_beveled_box(bm_b, uv_b, (px0 + tx, py0 + 6.0, 4.0), (19.0, 2.6, 0.62), uv_oak, bevel=0.08)
        for lx in (-6.5, 6.5):
            add_beveled_box(bm_b, uv_b, (px0 + tx + lx, py0, 3.8), (1.1, 11.8, 4.8), uv_timber)

    # --- 5) 4 Human-Scale RC Setup Tables (Aufrüsttische) along by=+238 ---
    # Each 24 x 9 x 7.8 u (2.8 x 1.06 x 0.92 m) -> P-51D / H135 visibly fit on top!
    table_xs = (-175.0, -115.0, -55.0, 5.0)
    for tx in table_xs:
        ty = 238.0
        add_beveled_box(bm_b, uv_b, (tx, ty, 7.8), (24.0, 9.0, 0.75), uv_oak, bevel=0.08)
        for lx in (-10.2, 10.2):
            for ly in (-3.5, 3.5):
                add_beveled_box(bm_b, uv_b, (tx + lx, ty + ly, 3.75), (0.9, 0.9, 7.5), uv_timber)
        add_beveled_box(bm_b, uv_b, (tx, ty, 2.6), (20.8, 6.8, 0.55), uv_timber)

    # --- 6) 4 Stepped Timber Pilot Standing Boxes along by=+204 ---
    pilot_xs = (-175.0, -115.0, -55.0, 5.0)
    for bx in pilot_xs:
        by = 204.0
        add_beveled_box(bm_b, uv_b, (bx, by, 0.6), (16.0, 9.0, 1.2), uv_plinth, bevel=0.14)
        add_beveled_box(bm_b, uv_b, (bx, by + 0.5, 1.2), (14.4, 6.8, 1.2), uv_oak, bevel=0.12)
        # Waist-high steel safety handrail facing runway (top z=7.6 u)
        add_beveled_box(bm_b, uv_b, (bx - 6.8, by - 4.0, 4.4), (0.62, 0.62, 6.4), uv_steel)
        add_beveled_box(bm_b, uv_b, (bx + 6.8, by - 4.0, 4.4), (0.62, 0.62, 6.4), uv_steel)
        add_beveled_box(bm_b, uv_b, (bx, by - 4.0, 7.6), (14.2, 0.72, 0.62), uv_steel, bevel=0.08)

    objs.append(create_obj('Airfield_Buildings', bm_b, mat_bau, smooth=False))

    # ------------------------------------------------------------------
    # C) Details: Windsack (74 u), Fahnenmast (64 u), Schutzzaun (24 u),
    #             3 Piloten (15.5 u), 3 geparkte PKW (37 u), Pistenreiter,
    #             Helipad-Poller, Werkzeugkisten, Hecke
    # ------------------------------------------------------------------
    bm_d = bmesh.new()
    uv_d = bm_d.loops.layers.uv.new('UVMap')

    uv_mast = det_uv(1, 0, pad=0.004)
    uv_mesh = det_uv(2, 0, pad=0.003)
    uv_hazard = det_uv(3, 0, pad=0.004)
    uv_red = det_uv(0, 1)
    uv_white = det_uv(1, 1)
    uv_flag = det_uv(2, 1, pad=0.004)
    uv_toolbox = det_uv(3, 1)
    uv_hedge = det_uv(0, 2)
    uv_alu = det_uv(1, 2)
    uv_blue = det_uv(2, 2)
    uv_dark = det_uv(3, 2)
    uv_lamp = det_uv(0, 3)
    uv_wood_d = det_uv(1, 3)
    uv_car_silver = det_uv(0, 4)
    uv_car_blue = det_uv(1, 4)
    uv_car_burgundy = det_uv(2, 4)
    uv_glass = det_uv(3, 4)
    uv_skin = det_uv(0, 5)
    uv_jeans = det_uv(1, 5)
    uv_orange = det_uv(2, 5)
    uv_tx = det_uv(3, 5)
    uv_headlight = det_uv(0, 6)
    uv_taillight = det_uv(1, 6)
    uv_polo_green = det_uv(2, 6)
    uv_khaki = det_uv(3, 6)

    # --- 1) Windsock Mast (74 u = 8.7 m tall) at (bx=-245, by=+118) ---
    wx, wy = -245.0, 118.0
    add_cylinder(bm_d, uv_d, (wx, wy, 1.0), 5.4, 4.6, 2.0, 24, uv_dark, cap_uv=uv_alu)
    add_cylinder(bm_d, uv_d, (wx, wy, 38.0), 1.65, 0.85, 72.0, 24, uv_mast, cap_uv=uv_alu)
    for ang_d in (0, 120, 240):
        ar = math.radians(ang_d)
        gx0 = wx + math.cos(ar) * 18.0
        gy0 = wy + math.sin(ar) * 18.0
        add_cylinder(bm_d, uv_d, (gx0, gy0, 0.9), 1.0, 0.85, 1.8, 16, uv_dark)
        mid = ((wx + gx0) / 2, (wy + gy0) / 2, 26.0)
        vec = Vector((wx - gx0, wy - gy0, 50.0))
        ln = vec.length
        rot = Vector((0, 0, 1)).rotation_difference(vec.normalized()).to_euler('XYZ')
        add_cylinder(bm_d, uv_d, mid, 0.20, 0.20, ln, 12, uv_alu, rot_euler=rot)
    add_cylinder(bm_d, uv_d, (wx + 3.4, wy, 74.2), 0.45, 0.45, 6.8, 16, uv_alu, rot_euler=(0, math.pi / 2, 0))
    # Billowing 24 u conical windsock pointing east (+X)
    sock_segs = 24
    sock_len = 24.0
    for s_i in range(5):
        t0 = s_i / 5.0
        t1 = (s_i + 1) / 5.0
        r0 = 3.8 * (1.0 - 0.56 * t0)
        r1 = 3.8 * (1.0 - 0.56 * t1)
        x0 = wx + 6.8 + t0 * sock_len
        x1 = wx + 6.8 + t1 * sock_len
        z0 = 74.2 - 2.6 * (t0 ** 1.5)
        z1 = 74.2 - 2.6 * (t1 ** 1.5)
        c_uv = uv_red if (s_i % 2 == 0) else uv_white
        ring0 = [bm_d.verts.new((x0, wy + math.cos(2 * math.pi * k / sock_segs) * r0, z0 + math.sin(2 * math.pi * k / sock_segs) * r0)) for k in range(sock_segs)]
        ring1 = [bm_d.verts.new((x1, wy + math.cos(2 * math.pi * k / sock_segs) * r1, z1 + math.sin(2 * math.pi * k / sock_segs) * r1)) for k in range(sock_segs)]
        for k in range(sock_segs):
            kn = (k + 1) % sock_segs
            f = bm_d.faces.new([ring0[k], ring1[k], ring1[kn], ring0[kn]])
            _set_face_uv_rect(f, uv_d, *c_uv)

    # --- 2) Club Flagpole (64 u = 7.5 m) at (bx=-195, by=+274) ---
    flx, fly = -195.0, 274.0
    add_cylinder(bm_d, uv_d, (flx, fly, 0.9), 2.5, 2.1, 1.8, 24, uv_dark)
    add_cylinder(bm_d, uv_d, (flx, fly, 32.0), 0.78, 0.48, 62.2, 24, uv_white, cap_uv=uv_alu)
    add_cylinder(bm_d, uv_d, (flx, fly, 63.5), 1.05, 0.25, 1.6, 24, uv_hazard)
    add_beveled_box(bm_d, uv_d, (flx + 9.4, fly, 57.5), (18.0, 0.28, 9.0), uv_flag)

    # --- 3) Towering Pilot Safety Fence (24 u = 2.82 m tall) along by=+214 ---
    xs_f = list(np.linspace(-225.0, 125.0, 15))
    for px in xs_f:
        add_beveled_box(bm_d, uv_d, (float(px), 214.0, 12.0), (1.2, 1.2, 24.0), uv_wood_d, bevel=0.12)
        add_beveled_box(bm_d, uv_d, (float(px), 214.0, 24.3), (1.5, 1.5, 0.6), uv_alu)
    for i in range(len(xs_f) - 1):
        if i == len(xs_f) - 2:
            continue  # leave walkway open east toward helipad
        xa, xb = float(xs_f[i]), float(xs_f[i + 1])
        xm = (xa + xb) / 2
        w_p = xb - xa - 0.8
        add_beveled_box(bm_d, uv_d, (xm, 214.0, 23.0), (w_p, 0.58, 0.58), uv_alu)
        add_beveled_box(bm_d, uv_d, (xm, 214.0, 2.0), (w_p, 0.58, 0.58), uv_alu)
        # Split bay into 2 crisp alpha-cutout wire-mesh quads
        for q_i in range(2):
            qa = xa + 0.5 + (xb - xa - 1.0) * (q_i / 2.0)
            qb = xa + 0.5 + (xb - xa - 1.0) * ((q_i + 1) / 2.0)
            fv = [
                bm_d.verts.new((qa, 214.0, 2.3)),
                bm_d.verts.new((qb, 214.0, 2.3)),
                bm_d.verts.new((qb, 214.0, 22.7)),
                bm_d.verts.new((qa, 214.0, 22.7)),
            ]
            ff = bm_d.faces.new(fv)
            for l, uv in zip(ff.loops, [(uv_mesh[0], uv_mesh[1]), (uv_mesh[2], uv_mesh[1]), (uv_mesh[2], uv_mesh[3]), (uv_mesh[0], uv_mesh[3])]):
                l[uv_d].uv = uv

    # --- 4) 3 Human-Scale RC Pilots (15.5 u = 1.82 m) in Pilot Boxes ---
    add_rc_pilot(bm_d, uv_d, -175.0, 204.5, 1.8, uv_orange, uv_jeans, uv_skin, uv_dark, uv_tx, uv_alu)
    add_rc_pilot(bm_d, uv_d, -115.0, 204.5, 1.8, uv_blue, uv_khaki, uv_skin, uv_blue, uv_tx, uv_alu)
    add_rc_pilot(bm_d, uv_d, -55.0, 204.5, 1.8, uv_polo_green, uv_jeans, uv_skin, uv_red, uv_tx, uv_alu)

    # --- 5) Runway Edge Gable Markers (Pistenreiter, 10 per side along by=+-57) ---
    for idx_m, mx in enumerate(np.linspace(-400.0, 400.0, 10)):
        for side_y in (-57.0, 57.0):
            if side_y > 0 and abs(float(mx)) < 38.0:
                continue
            col_uv = uv_red if (idx_m % 2 == 0) else uv_white
            add_beveled_box(bm_d, uv_d, (float(mx), side_y, 2.0), (8.5, 3.2, 3.6), col_uv, bevel=0.22, rot_euler=(0.38, 0, 0))
            add_beveled_box(bm_d, uv_d, (float(mx), side_y, 0.35), (8.8, 3.8, 0.7), uv_dark)

    # --- 6) Helipad Corner Bollards & Beacons (5.4 u tall around 195, 152, r=34.8) ---
    for ang_d in (45, 135, 225, 315):
        ar = math.radians(ang_d)
        lx = 195.0 + math.cos(ar) * 34.8
        ly = 152.0 + math.sin(ar) * 34.8
        add_cylinder(bm_d, uv_d, (lx, ly, 2.7), 1.15, 1.0, 5.4, 24, uv_hazard, cap_uv=uv_dark)
        add_cylinder(bm_d, uv_d, (lx, ly, 5.9), 0.82, 0.82, 1.0, 24, uv_lamp)
    # Apron corner safety bollards
    for bx in (-240.0, -140.0, -45.0, 45.0, 140.0):
        add_cylinder(bm_d, uv_d, (bx, 103.5, 2.6), 1.05, 0.92, 5.2, 24, uv_hazard, cap_uv=uv_dark)

    # --- 7) Setup Table Props (red toolboxes & blue model V-cradles at z=8.18) ---
    for tx in table_xs:
        ty = 238.0
        add_beveled_box(bm_d, uv_d, (tx - 7.2, ty + 0.8, 9.48), (5.2, 3.2, 2.6), uv_toolbox, bevel=0.14)
        add_beveled_box(bm_d, uv_d, (tx + 3.6, ty, 9.28), (1.4, 4.6, 2.2), uv_blue, bevel=0.14)
        add_beveled_box(bm_d, uv_d, (tx + 8.0, ty, 9.28), (1.4, 4.6, 2.2), uv_blue, bevel=0.14)

    # --- 8) 3 Real-Scale Parked Club Cars (PKW: 37 x 15.5 x 13.1 u) ---
    add_parked_car(bm_d, uv_d, -150.0, 405.0, 0.03, 0.0, uv_car_silver, uv_glass, uv_dark, uv_alu, uv_headlight, uv_taillight, uv_tx)
    add_parked_car(bm_d, uv_d, -60.0, 407.0, 0.03, 3.5, uv_car_blue, uv_glass, uv_dark, uv_alu, uv_headlight, uv_taillight, uv_tx)
    add_parked_car(bm_d, uv_d, 55.0, 404.0, 0.03, -2.5, uv_car_burgundy, uv_glass, uv_dark, uv_alu, uv_headlight, uv_taillight, uv_tx)

    # --- 9) Parking Wheel Stops & Perimeter Hedge (14.5 u tall) ---
    for sx in range(-240, 241, 48):
        add_beveled_box(bm_d, uv_d, (float(sx), 436.0, 0.78), (18.0, 2.0, 1.5), uv_hazard, bevel=0.16)
    for hx in np.linspace(-265.0, 265.0, 14):
        add_beveled_box(bm_d, uv_d, (float(hx), 456.0, 7.25), (39.0, 12.0, 14.5), uv_hedge, bevel=1.8)

    objs.append(create_obj('Airfield_Details', bm_d, mat_det, smooth=False))
    return objs


# ---------------------------------------------------------------------------
# Export in OmegaSim VF_KMODELLE szene.{json,bin} Format (scale = 1/100)
# ---------------------------------------------------------------------------
def export_szene(objs, out_dir, textures):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    tex_index = {t: i for i, t in enumerate(textures)}

    buckets = {i: [] for i in range(len(textures))}
    for obj in objs:
        ev = obj.evaluated_get(depsgraph)
        mesh = ev.to_mesh()
        mesh.calc_loop_triangles()
        uv_layer = mesh.uv_layers.active.data if mesh.uv_layers.active else None
        mw = obj.matrix_world
        mwn = mw.to_3x3().inverted_safe().transposed()
        mat = obj.data.materials[0] if obj.data.materials else None
        t_idx = 0
        if mat and mat.use_nodes:
            for nd in mat.node_tree.nodes:
                if nd.type == 'TEX_IMAGE' and nd.image:
                    fn = os.path.basename(nd.image.filepath)
                    if fn in tex_index:
                        t_idx = tex_index[fn]
                        break
        dst = buckets[t_idx]
        for tri in mesh.loop_triangles:
            for li in tri.loops:
                lp = mesh.loops[li]
                v_bl = mw @ mesh.vertices[lp.vertex_index].co
                n_bl = (mwn @ lp.normal).normalized()
                ox, oy, oz = v_bl.x / 100.0, v_bl.z / 100.0, -v_bl.y / 100.0
                onx, ony, onz = n_bl.x, n_bl.z, -n_bl.y
                if uv_layer:
                    u, v = uv_layer[li].uv
                    v = 1.0 - v
                else:
                    u, v = 0.0, 0.0
                dst.append((ox, oy, oz, onx, ony, onz, u, v))
        ev.to_mesh_clear()

    ecken = []
    idx = []
    meta = []
    tri_total = 0

    for t_idx in range(len(textures)):
        verts = buckets[t_idx]
        if not verts:
            continue
        pos = 0
        while pos < len(verts):
            e0 = len(ecken) // 8
            i0 = len(idx)
            lut = {}
            local_e = []
            local_i = []
            while pos < len(verts) and len(local_e) // 8 < 59994:
                t0, t1, t2 = verts[pos], verts[pos + 1], verts[pos + 2]
                pos += 3
                for vtx in (t0, t1, t2):
                    key = (
                        round(vtx[0], 5), round(vtx[1], 5), round(vtx[2], 5),
                        round(vtx[3], 3), round(vtx[4], 3), round(vtx[5], 3),
                        round(vtx[6], 4), round(vtx[7], 4),
                    )
                    li = lut.get(key)
                    if li is None:
                        li = len(local_e) // 8
                        lut[key] = li
                        local_e.extend(vtx)
                    local_i.append(li)
            n_v = len(local_e) // 8
            ecken.extend(local_e)
            idx.extend(local_i)
            tri_total += len(local_i) // 3
            name = os.path.splitext(textures[t_idx])[0]
            for st in ('q', 'p'):
                meta.append({
                    'name': name,
                    'variante': 0,
                    'tex': t_idx,
                    'ecke0': e0,
                    'ecken': n_v,
                    'index0': i0,
                    'indizes': len(local_i),
                    'stufe': st,
                })

    bin_path = os.path.join(out_dir, 'szene.bin')
    with open(bin_path, 'wb') as f:
        f.write(np.array(ecken, dtype='<f4').tobytes())
        f.write(np.array(idx, dtype='<u2').tobytes())

    szene_meta = {
        'v': 2,
        'titel': 'Modellflugplatz Szenerie',
        'texturen': [{'datei': t, 'wdh': False} for t in textures],
        'varianten': 1,
        'teile': meta,
        'ecken': len(ecken) // 8,
        'indizes': len(idx),
        'groesse': {'breite': 1, 'tiefe': 1, 'hoehe': 1},
        'autor': 'OmegaSim (Blender 5.3)',
        'lizenz': 'AGPL-3.0',
        'dreiecke': {'q': tri_total, 'p': tri_total},
    }
    json_path = os.path.join(out_dir, 'szene.json')
    with open(json_path, 'w', encoding='utf-8') as f:
        json.dump(szene_meta, f, ensure_ascii=False, indent=1)
    tex_kb = sum(os.path.getsize(os.path.join(out_dir, t)) for t in textures) // 1024
    print(f'[flugplatz] Export OK: {len(ecken)//8} verts, {tri_total} tris, bin={os.path.getsize(bin_path)//1024} KB, textures={tex_kb} KB')


# ---------------------------------------------------------------------------
# img/strecken/flugplatz.json (Platzrunde + echte Baumorte 120-195 u)
# ---------------------------------------------------------------------------
def build_track_json():
    # South right-hand traffic pattern (OmegaSim coords: x=east, z=south=-blender_y)
    # Runway leg runs along z=0 from x=-330 to x=+330 (START facing +X = heading +90 deg)
    pts_raw = []
    n_rwy = 60
    for i in range(n_rwy):
        t = i / n_rwy
        pts_raw.append((-330.0 + 660.0 * t, 0.0, 0 if i < 6 else 1))
    n_arc = 50
    for i in range(n_arc):
        a = -math.pi / 2 + math.pi * (i / n_arc)
        pts_raw.append((330.0 + 240.0 * math.cos(a), 240.0 + 240.0 * math.sin(a), 2))
    for i in range(n_rwy):
        t = i / n_rwy
        pts_raw.append((330.0 - 660.0 * t, 480.0, 3))
    for i in range(n_arc):
        a = math.pi / 2 + math.pi * (i / n_arc)
        pts_raw.append((-330.0 + 240.0 * math.cos(a), 240.0 + 240.0 * math.sin(a), 4))

    pts = [[round(x, 2), round(z, 2), tile, 0.0] for (x, z, tile) in pts_raw]
    kacheln = ['START', 'STRAIGHT', 'RIGHT', 'STRAIGHT', 'RIGHT']

    # Real-world 14-23 m woodland trees (120-195 u tall) strictly outside approach corridors (|z| >= 270)!
    # Spacing >= 78 u guarantees >= 80 trees survive vfBaeumeBauen's overlap filter.
    rng = random.Random(202604)
    baeume = []

    def try_add(bx, bz):
        if abs(bz) < 265 and abs(bx) < 920:
            return
        if -515 <= bz <= 560 and -660 <= bx <= 660:
            return
        for (ox, oz, _oh) in baeume:
            if math.hypot(bx - ox, bz - oz) < 78.0:
                return
        h = round(rng.uniform(120.0, 195.0), 1)
        baeume.append([round(bx, 1), round(bz, 1), h])

    # North woodland behind parking lot & hedge (z: -780..-535)
    for row_z in (-545, -640, -745):
        for gx in range(-780, 781, 98):
            try_add(gx + rng.uniform(-22, 22), row_z + rng.uniform(-20, 20))
    # South far meadow treeline (z: +660..+885)
    for row_z in (665, 765, 865):
        for gx in range(-780, 781, 106):
            try_add(gx + rng.uniform(-24, 24), row_z + rng.uniform(-22, 22))
    # Far east/west flanks keeping runway approaches |z| < 265 completely open
    for side_x in (-1040, -920, -790, 790, 920, 1040):
        for gz in (-620, -490, -365, -285, 285, 395, 515, 635):
            try_add(side_x + rng.uniform(-24, 24), gz + rng.uniform(-18, 18))

    data = {
        'name': 'Modellflugplatz',
        'halb': 51,
        'boxSeite': -1,
        'boxBucht': 0,
        'kacheln': kacheln,
        'pts': pts,
        'baeume': baeume,
    }
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f'[flugplatz] JSON OK: {len(pts)} pts, {len(baeume)} baeume -> {OUT_JSON}')


# ---------------------------------------------------------------------------
# Cycles-Kontrollrender (2x2 Proof-Sheet fuer den skalierten Modellflugplatz)
# ---------------------------------------------------------------------------
def render_proof_sheet(out_png):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.image_settings.file_format = 'PNG'

    bpy.ops.mesh.primitive_plane_add(size=3000, location=(0, 0, -0.05))
    grass_obj = bpy.context.active_object
    mg = bpy.data.materials.new('PreviewGrass')
    mg.use_nodes = True
    mg.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.14, 0.28, 0.08, 1.0)
    mg.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.92
    grass_obj.data.materials.append(mg)

    world = bpy.data.worlds.new('Sky')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.48, 0.68, 0.92, 1.0)
    bg.inputs['Strength'].default_value = 1.2

    sun_data = bpy.data.lights.new('Sun', type='SUN')
    sun_data.energy = 4.2
    sun = bpy.data.objects.new('Sun', sun_data)
    sun.rotation_euler = (math.radians(48), math.radians(18), math.radians(-38))
    scene.collection.objects.link(sun)

    cam_data = bpy.data.cameras.new('Cam')
    cam_data.lens = 28
    cam_data.clip_end = 5000.0
    cam = bpy.data.objects.new('Cam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def aim(loc, target, lens=28):
        cam.location = Vector(loc)
        cam_data.lens = lens
        d = Vector(target) - Vector(loc)
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

    views = [
        ((-360, -290, 210), (15, 195, 10), 24, 'Overview: 850x102u Runway, Apron, Helipad, Club, Cars'),
        ((-150, 155, 22), (-105, 245, 12), 30, 'Close-up: Pilots, 24u Fence, Tables, Clubhouse'),
        ((-335, 35, 42), (-215, 130, 38), 32, 'Close-up: 74u Windsock Mast & Runway 09'),
        ((155, 475, 58), (-20, 330, 12), 28, 'Close-up: 37u Parked Cars, Hangar & Clubhouse'),
    ]
    tmp_paths = []
    for i, (loc, tgt, lens, label) in enumerate(views):
        aim(loc, tgt, lens)
        tp = out_png + f'.p{i}.png'
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        tmp_paths.append((tp, label))

    sheet = Image.new('RGB', (1920, 1080), (18, 20, 26))
    s_dr = ImageDraw.Draw(sheet)
    f_lbl = _font(26, True)
    for i, (tp, label) in enumerate(tmp_paths):
        im = Image.open(tp).convert('RGB')
        ox = (i % 2) * 960
        oy = (i // 2) * 540
        sheet.paste(im, (ox, oy))
        s_dr.rectangle([ox + 12, oy + 12, ox + 12 + len(label) * 14 + 28, oy + 52], fill=(16, 20, 28))
        s_dr.text((ox + 26, oy + 18), label, font=f_lbl, fill=(242, 246, 250))
        os.remove(tp)

    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    sheet.save(out_png)
    print(f'[flugplatz] Proof sheet saved: {out_png}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    render_path = None
    if '--render' in argv:
        idx = argv.index('--render')
        if idx + 1 < len(argv):
            render_path = argv[idx + 1]

    reset_scene()
    textures = build_textures(OUT_DIR)
    objs = build_airfield(OUT_DIR, textures)
    export_szene(objs, OUT_DIR, textures)
    build_track_json()
    if render_path:
        render_proof_sheet(render_path)


if __name__ == '__main__':
    main()
