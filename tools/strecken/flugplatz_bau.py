"""AAA Blender 5.3 Generator fuer die virtuelle Karte 'Modellflugplatz' (OmegaSim v2.0.38).
Skaliert im echten Modellflugplatz-Massstab S_M = 8.5 Karteneinheiten pro realem Meter:
  - RC-Flugzeuge (P-51D / RC Flugzeug ~18.1 u Spannweite) = ~2.13 m Grossmodell
  - RC-Helikopter / Sigma Drohne (~6.25-8.0 u) = ~0.74-0.94 m Scale-Heli
  - Startbahn 09/27: 850 x 102 u (100 x 12 m), Helipad H: D=64 u (7.5 m)
  - DMFV-Schutzzaun 24 u (2.82 m) mit 30-Grad-Fangueberhang & feinem Drahtnetz
  - Vereinshaus MFG OMEGA mit Veranda, Sonnenschirm-Cafe, Flugleiter-Podest & Kamin
  - Offener RC-Hangar mit Stahlfachwerk, Schiebetoren, Werkbank & geparktem RC-Trainer
  - Aufruesttische mit geparkten 3D-RC-Modellen auf V-Bock & LiPo-Ladestationen
  - Glatt geloftete europaeische PKW (Kombi, SUV, Kompaktwagen, Vereins-Transporter)
  - Laendliche Umgebung: geschwungener Feldweg, Holzzaun, Feldscheune, Heuballen, Hochsitze
  - ~2.400+ organisch gruppierte Laubbäume, Nadelbaeume & Waldsaum-Buesche (bis +-3150 u)

Erzeugt:
  - img/strecken/flugplatz.json
  - img/strecken/flugplatz/szene.{json,bin} + flug_bahn.webp, flug_bau.webp, flug_detail.webp
  - Cycles-GPU-Uebersichts-/Nahaufnahmen wenn --render <ziel_png> uebergeben wird.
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
BLENDER_TOOLS = os.path.join(REPO_ROOT, 'tools', 'blender')
if BLENDER_TOOLS not in sys.path:
    sys.path.insert(0, BLENDER_TOOLS)
try:
    import cycles_utils
except Exception:
    cycles_utils = None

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
# Hochaufloesende PBR-Textur-Atlanten (supersampled, kompakt als WebP)
# ---------------------------------------------------------------------------
def build_textures(out_dir):
    os.makedirs(out_dir, exist_ok=True)

    # 1) flug_bahn.webp (2048x2048, identische 4-Band-Aufteilung fuer Ultra flugfeld-Shader!):
    #    - Band A (y 0..512):      Asphalt-Startbahn 09/27
    #    - Band B (y 512..1024):   Beton-Vorfeld & Rollweg mit Fugen, gelber Sicherheitslinie & Pit-Bays 1..5
    #    - Band C (y 1024..1536):  links Helipad-Kreis + 'H', rechts verdichteter Schotter/Feldweg
    #    - Band D (y 1536..2048):  gemaehter Sicherheitsrasen (wird im Ultra-Shader ausgeblendet)
    W = H = 2048
    arr = np.zeros((H, W, 3), dtype=np.float32)

    # Band A: Weathered Asphalt Runway 09/27
    n1 = _noise(512, W, 101, amp=0.055)
    n2 = _noise(512, W, 102, amp=0.085, blur=9.0)
    n3 = _noise(512, W, 103, amp=0.035, blur=2.0)
    base = 74.0 + (n1 * 0.65 + n2 * 0.72 + n3 * 0.45) * 255.0
    # Subtle longitudinal paving joints
    for jy in (128, 256, 384):
        base[jy - 1:jy + 2, :] -= 8.0
    for ch, tint in enumerate((1.00, 1.01, 1.04)):
        arr[0:512, :, ch] = base * tint
    xx = np.linspace(-1, 1, W, dtype=np.float32)[None, :]
    yy = np.linspace(-1, 1, 512, dtype=np.float32)[:, None]
    # Realistic dark rubber touchdown marks near both thresholds
    skid = (np.exp(-((xx + 0.64) / 0.13) ** 2) + np.exp(-((xx - 0.64) / 0.13) ** 2)) * (
        np.exp(-((yy - 0.14) / 0.14) ** 2) + np.exp(-((yy + 0.14) / 0.14) ** 2) + 0.6 * np.exp(-(yy / 0.28) ** 2)
    )
    arr[0:512, :, :] -= skid[:, :, None] * 17.0
    shoulder = np.clip((np.abs(yy) - 0.87) / 0.13, 0.0, 1.0)
    arr[0:512, :, :] += shoulder[:, :, None] * 14.0

    # Band B: Brushed Concrete Apron & Taxiway
    c1 = _noise(512, W, 201, amp=0.038)
    c2 = _noise(512, W, 202, amp=0.068, blur=12.0)
    cbase = 178.0 + (c1 + c2 * 0.85) * 255.0
    arr[512:1024, :, 0] = cbase * 1.01
    arr[512:1024, :, 1] = cbase * 1.00
    arr[512:1024, :, 2] = cbase * 0.96

    # Band C left: Helipad Asphalt/Concrete Circle
    h1 = _noise(512, 1024, 301, amp=0.038)
    h2 = _noise(512, 1024, 302, amp=0.062, blur=10.0)
    hbase = 142.0 + (h1 + h2 * 0.72) * 255.0
    arr[1024:1536, 0:1024, 0] = hbase * 0.98
    arr[1024:1536, 0:1024, 1] = hbase * 0.99
    arr[1024:1536, 0:1024, 2] = hbase * 1.02

    # Band C right: Natural Warm Compacted Gravel & Country Lane
    g1 = _noise(512, 1024, 303, amp=0.095)
    g2 = _noise(512, 1024, 304, amp=0.085, blur=7.0)
    gbase = 162.0 + (g1 * 0.8 + g2 * 0.85) * 255.0
    # Subtle twin wheel-track compaction bands along gravel lane
    gy_t = np.linspace(-1, 1, 512, dtype=np.float32)[:, None]
    ruts = (np.exp(-((gy_t - 0.34) / 0.14) ** 2) + np.exp(-((gy_t + 0.34) / 0.14) ** 2)) * 12.0
    arr[1024:1536, 1024:2048, 0] = (gbase - ruts) * 1.04
    arr[1024:1536, 1024:2048, 1] = (gbase - ruts) * 0.99
    arr[1024:1536, 1024:2048, 2] = (gbase - ruts) * 0.87

    # Band D: Striped Mowed Airfield Grass (used in non-Ultra fallback)
    m1 = _noise(512, W, 401, amp=0.042)
    stripes = np.sin(np.linspace(0, 36 * math.pi, W, dtype=np.float32))[None, :] * 9.0
    arr[1536:2048, :, 0] = 86.0 + m1 * 175.0 + stripes * 0.7
    arr[1536:2048, :, 1] = 132.0 + m1 * 205.0 + stripes
    arr[1536:2048, :, 2] = 64.0 + m1 * 135.0 + stripes * 0.4

    im_bahn = Image.fromarray(_clamp_u8(arr), mode='RGB')
    dr = ImageDraw.Draw(im_bahn)

    white = (238, 240, 235)
    yellow = (238, 192, 46)
    # Runway edge lines
    dr.rectangle([28, 22, W - 28, 36], fill=white)
    dr.rectangle([28, 476, W - 28, 490], fill=white)
    # Threshold piano keys on both ends
    for side_x in (38, W - 150):
        for k in range(8):
            ky = 54 + k * 51
            dr.rectangle([side_x, ky, side_x + 112, ky + 28], fill=white)
    # Touchdown aiming bars
    for side_x in (352, W - 472):
        dr.rectangle([side_x, 108, side_x + 120, 162], fill=white)
        dr.rectangle([side_x, 350, side_x + 120, 404], fill=white)
    # Crisp dashed centerline
    for cx in range(320, W - 320, 112):
        dr.rectangle([cx, 248, cx + 64, 264], fill=white)

    # Runway numbers 09 / 27 (exact aspect ratio compensation for 850x102u on 2048x512px)
    aspect_rwy = (850.0 / 2048.0) / (102.0 / 512.0)
    f_num = _font(180, True)
    t09 = Image.new('RGBA', (296, 236), (0, 0, 0, 0))
    ImageDraw.Draw(t09).text((24, 16), '09', font=f_num, fill=(242, 244, 240, 255))
    t09r = t09.rotate(-90, expand=True)
    t09r = t09r.resize((max(36, int(round(t09r.width / aspect_rwy))), min(396, t09r.height)), Image.LANCZOS)
    im_bahn.paste(t09r, (184, 256 - t09r.height // 2), t09r)
    t27 = Image.new('RGBA', (296, 236), (0, 0, 0, 0))
    ImageDraw.Draw(t27).text((24, 16), '27', font=f_num, fill=(242, 244, 240, 255))
    t27r = t27.rotate(90, expand=True)
    t27r = t27r.resize((max(36, int(round(t27r.width / aspect_rwy))), min(396, t27r.height)), Image.LANCZOS)
    im_bahn.paste(t27r, (W - 184 - t27r.width, 256 - t27r.height // 2), t27r)

    # Concrete expansion joints & crisp apron markings (Band B: y 512..1024)
    for jx in range(0, W, 128):
        dr.line([(jx, 512), (jx, 1024)], fill=(134, 132, 126), width=3)
    for jy in range(512, 1024, 128):
        dr.line([(0, jy), (W, jy)], fill=(134, 132, 126), width=3)
    # Yellow safety boundary + model pit bays
    dr.rectangle([64, 954, W - 64, 974], fill=yellow)
    f_bay = _font(44, True)
    for bi, px in enumerate(range(220, 1820, 240)):
        dr.rectangle([px, 650, px + 10, 880], fill=(236, 236, 228))
        if bi < 6:
            dr.text((px + 95, 790), str(bi + 1), font=f_bay, fill=(232, 232, 224))
    # Double hold-short bars at taxiway exit
    dr.rectangle([830, 542, 1218, 558], fill=yellow)
    for hx in range(830, 1218, 48):
        dr.rectangle([hx, 570, hx + 28, 586], fill=yellow)

    # Helipad 'H' (Band C left: x 0..1024, y 1024..1536)
    cx, cy = 512, 1280
    dr.ellipse([cx - 216, cy - 216, cx + 216, cy + 216], outline=yellow, width=26)
    dr.ellipse([cx - 180, cy - 180, cx + 180, cy + 180], outline=white, width=8)
    dr.rectangle([cx - 96, cy - 116, cx - 52, cy + 116], fill=white)
    dr.rectangle([cx + 52, cy - 116, cx + 96, cy + 116], fill=white)
    dr.rectangle([cx - 96, cy - 22, cx + 96, cy + 22], fill=white)

    # Gravel parking stall markers (Band C right: x 1024..2048, y 1024..1536)
    for sx in range(1128, 1976, 144):
        dr.rectangle([sx, 1068, sx + 10, 1252], fill=(224, 218, 202))

    bahn_path = os.path.join(out_dir, 'flug_bahn.webp')
    im_bahn.save(bahn_path, 'WEBP', quality=80, method=6)

    # 2) flug_bau.webp (1024x1024 supersampled from 2048x2048 -> 4x4 grid of 256x256 crisp PBR tiles)
    BW = BH = 2048
    T = 512  # tile size before 2x downscale
    bau = Image.new('RGB', (BW, BH), (180, 178, 172))
    bdr = ImageDraw.Draw(bau)

    def tile_rect(col, row):
        return (col * T, row * T, col * T + T, row * T + T)

    # [0,0] Warm Bavarian larch timber log-cabin planking (vectorized high-res wood grain + bevel seams)
    wn = _noise(T, T, 501, amp=0.042)
    yy_t = np.arange(T, dtype=np.float32)[:, None]
    xx_t = np.arange(T, dtype=np.float32)[None, :]
    plank = (yy_t // 64).astype(np.int32)
    shade = 0.85 + ((plank * 37) % 11) * 0.024
    in_p = yy_t % 64
    bevel_sh = np.where(in_p < 4, 0.52 + in_p * 0.10, np.where(in_p > 59, 0.72 + (63 - in_p) * 0.05, 1.0))
    grain = np.sin(yy_t * 0.42 + np.sin(xx_t * 0.018 + plank * 1.7) * 2.2) * 10.0 + np.sin(yy_t * 1.15) * 4.0
    tarr = np.zeros((T, T, 3), dtype=np.float32)
    tarr[:, :, 0] = (172 * shade + grain + wn * 155) * bevel_sh
    tarr[:, :, 1] = (122 * shade + grain * 0.78 + wn * 120) * bevel_sh
    tarr[:, :, 2] = (74 * shade + grain * 0.52 + wn * 90) * bevel_sh
    bau.paste(Image.fromarray(_clamp_u8(tarr)), tile_rect(0, 0)[:2])

    # [1,0] Realistic trapezoidal galvanized hangar steel cladding (crisp vertical ribs + screw line)
    cn = _noise(T, T, 502, amp=0.022)
    phase = (xx_t % 64) / 64.0
    rib = np.where(phase < 0.18, 22.0, np.where(phase < 0.34, 8.0, np.where(phase < 0.52, -24.0, -6.0)))
    carr = np.zeros((T, T, 3), dtype=np.float32)
    for ch, tint in enumerate((0.95, 0.99, 1.04)):
        carr[:, :, ch] = (158.0 + rib + cn * 105.0) * tint
    # Subtle horizontal overlap seam + bolts
    carr[255:259, :, :] *= 0.72
    bau.paste(Image.fromarray(_clamp_u8(carr)), tile_rect(1, 0)[:2])

    # [2,0] Authentic weathered terracotta clay roof tiles (vectorized overlapping S-pantiles)
    rn = _noise(T, T, 503, amp=0.036)
    row_i = (yy_t // 64).astype(np.int32)
    col_i = ((xx_t + (row_i % 2) * 32) // 64).astype(np.int32)
    ov = np.where((yy_t % 64) > 58, 0.55, 0.88 + (yy_t % 64) * 0.0022)
    var = 0.88 + (((row_i * 7 + col_i * 13) % 11) * 0.022)
    wave = np.sin((((xx_t + (row_i % 2) * 32) % 64) / 64.0) * math.pi) * 0.17 + 0.88
    rarr = np.zeros((T, T, 3), dtype=np.float32)
    rarr[:, :, 0] = 174 * var * wave * ov + rn * 125
    rarr[:, :, 1] = 80 * var * wave * ov + rn * 80
    rarr[:, :, 2] = 52 * var * wave * ov + rn * 60
    bau.paste(Image.fromarray(_clamp_u8(rarr)), tile_rect(2, 0)[:2])

    # [3,0] Natural quarry stone foundation plinth (Ashlar blocks + mortar joints)
    pn = _noise(T, T, 504, amp=0.042) + _noise(T, T, 505, amp=0.048, blur=8.0)
    s_row = (yy_t // 85).astype(np.int32)
    s_col = ((xx_t + (s_row % 2) * 90) // 170).astype(np.int32)
    s_var = 0.88 + (((s_row * 17 + s_col * 31) % 9) * 0.028)
    mortar = ((yy_t % 85) < 5) | (((xx_t + (s_row % 2) * 90) % 170) < 5)
    parr = np.stack([(152 * s_var + pn * 155) * t for t in (1.01, 0.99, 0.95)], axis=-1)
    parr[mortar] = [108, 106, 102]
    bau.paste(Image.fromarray(_clamp_u8(parr)), tile_rect(3, 0)[:2])

    # [0,1] Standing-seam dark zinc/slate metal roof (sharp raised seams)
    sn = _noise(T, T, 506, amp=0.020)
    sm = np.where((xx_t % 64) < 3, 1.24, np.where((xx_t % 64) < 6, 0.72, 1.0))
    sarr = np.zeros((T, T, 3), dtype=np.float32)
    sarr[:, :, 0] = (68 + sn * 95) * sm
    sarr[:, :, 1] = (80 + sn * 105) * sm
    sarr[:, :, 2] = (96 + sn * 115) * sm
    bau.paste(Image.fromarray(_clamp_u8(sarr)), tile_rect(0, 1)[:2])

    # [1,1] Realistic deep reflective multi-pane timber window (sky gradient + interior depth)
    x0, y0, x1, y1 = tile_rect(1, 1)
    bdr.rectangle([x0, y0, x1, y1], fill=(236, 232, 224))
    bdr.rectangle([x0 + 26, y0 + 26, x1 - 26, y1 - 26], outline=(168, 162, 152), width=8)
    # Realistic sky-to-dark-interior vertical glass gradient
    gw = T - 76
    gy = np.linspace(0.0, 1.0, gw, dtype=np.float32)[:, None]
    gx = np.linspace(0.0, 1.0, gw, dtype=np.float32)[None, :]
    refl = np.clip(1.0 - gy * 1.15, 0.0, 1.0) * 0.7 + np.exp(-((gx + gy - 0.85) / 0.28) ** 2) * 0.25
    gl_arr = np.zeros((gw, gw, 3), dtype=np.float32)
    gl_arr[:, :, 0] = 34 + refl * 86
    gl_arr[:, :, 1] = 52 + refl * 114
    gl_arr[:, :, 2] = 68 + refl * 132
    bau.paste(Image.fromarray(_clamp_u8(gl_arr)), (x0 + 38, y0 + 38))
    # Crisp timber mullions
    bdr.rectangle([x0 + 242, y0 + 32, x0 + 270, y1 - 32], fill=(236, 232, 224))
    bdr.rectangle([x0 + 32, y0 + 242, x1 - 32, y0 + 270], fill=(236, 232, 224))

    # [2,1] Solid oak club entry door with upper glazed panel & brass handle
    x0, y0, x1, y1 = tile_rect(2, 1)
    bdr.rectangle([x0, y0, x1, y1], fill=(108, 66, 38))
    bdr.rectangle([x0 + 28, y0 + 28, x1 - 28, y1 - 28], outline=(72, 42, 22), width=14)
    bdr.rectangle([x0 + 104, y0 + 76, x1 - 104, y0 + 256], fill=(56, 86, 112), outline=(228, 224, 214), width=12)
    bdr.rectangle([x0 + 104, y0 + 306, x1 - 104, y1 - 66], outline=(72, 42, 22), width=10)
    bdr.ellipse([x1 - 92, y0 + 256, x1 - 56, y0 + 292], fill=(216, 184, 86))

    # [3,1] Warm brushed oak deck / tabletop grain
    on = _noise(T, T, 507, amp=0.036)
    g_o = np.sin(yy_t * 0.25) * 9 + np.sin(yy_t * 0.85 + xx_t * 0.02) * 4
    oarr = np.zeros((T, T, 3), dtype=np.float32)
    oarr[:, :, 0] = 182 + g_o + on * 125
    oarr[:, :, 1] = 142 + g_o * 0.8 + on * 105
    oarr[:, :, 2] = 92 + g_o * 0.58 + on * 80
    bau.paste(Image.fromarray(_clamp_u8(oarr)), tile_rect(3, 1)[:2])

    # [0..1, 2] High-res MFG OMEGA club signboard with stylized gliding-wing emblem
    x0, y0, x1, y1 = 0, 2 * T, 2 * T, 3 * T
    bdr.rectangle([x0, y0, x1, y1], fill=(24, 54, 96))
    bdr.rectangle([x0 + 20, y0 + 20, x1 - 20, y1 - 20], outline=(238, 240, 244), width=14)
    bdr.rectangle([x0 + 38, y0 + 38, x1 - 38, y1 - 38], outline=(236, 190, 56), width=5)
    # Stylized golden wing silhouette on left
    bdr.polygon([(x0 + 82, y0 + 230), (x0 + 255, y0 + 185), (x0 + 220, y0 + 230), (x0 + 255, y0 + 275)], fill=(240, 194, 58))
    bdr.text((x0 + 286, y0 + 104), 'MFG OMEGA', font=_font(112, True), fill=(246, 248, 250))
    bdr.text((x0 + 292, y0 + 266), 'MODELLFLUGPLATZ', font=_font(66, True), fill=(244, 198, 66))

    # [2,2] Detailed 2.4 GHz / FLUGBUCH info & frequency board
    x0, y0, x1, y1 = tile_rect(2, 2)
    bdr.rectangle([x0, y0, x1, y1], fill=(238, 234, 224))
    bdr.rectangle([x0 + 14, y0 + 14, x1 - 14, y1 - 14], outline=(46, 78, 54), width=14)
    bdr.rectangle([x0 + 34, y0 + 34, x1 - 34, y0 + 124], fill=(38, 86, 56))
    bdr.text((x0 + 70, y0 + 54), '2.4 GHz', font=_font(54, True), fill=(244, 244, 240))
    bdr.text((x0 + 64, y0 + 144), 'FLUGBUCH · FREQUENZ', font=_font(28, True), fill=(48, 56, 52))
    for i, col in enumerate(((216, 56, 44), (42, 132, 206), (232, 174, 38), (64, 160, 80))):
        ry = y0 + 206 + i * 68
        bdr.rectangle([x0 + 52, ry, x0 + 106, ry + 40], fill=col)
        bdr.rectangle([x0 + 128, ry + 10, x1 - 58, ry + 28], fill=(104, 110, 118))

    # [3,2] Dark galvanized structural steel
    stn = _noise(T, T, 508, amp=0.022)
    starr = np.stack([(64 + stn * 85) * t for t in (0.94, 0.98, 1.06)], axis=-1)
    bau.paste(Image.fromarray(_clamp_u8(starr)), tile_rect(3, 2)[:2])

    # [0,3] Monocrystalline dark-navy photovoltaic solar panel with silver busbars
    x0, y0, x1, y1 = tile_rect(0, 3)
    bdr.rectangle([x0, y0, x1, y1], fill=(18, 34, 72))
    for gx in range(x0, x1 + 1, 64):
        bdr.line([(gx, y0), (gx, y1)], fill=(186, 202, 224), width=5)
    for gy in range(y0, y1 + 1, 128):
        bdr.line([(x0, gy), (x1, gy)], fill=(186, 202, 224), width=5)
    for gx in range(x0 + 32, x1, 64):
        bdr.line([(gx, y0), (gx, y1)], fill=(96, 118, 152), width=2)
    bdr.rectangle([x0, y0, x1, y1], outline=(206, 212, 220), width=14)

    # [1,3] Warm cream stucco plaster (for gable walls & sills)
    pln = _noise(T, T, 509, amp=0.028) + _noise(T, T, 510, amp=0.028, blur=8.0)
    plarr = np.stack([(224 + pln * 110) * t for t in (1.02, 1.00, 0.94)], axis=-1)
    bau.paste(Image.fromarray(_clamp_u8(plarr)), tile_rect(1, 3)[:2])

    # [2,3] Translucent corrugated polycarbonate hangar skylight
    x0, y0, x1, y1 = tile_rect(2, 3)
    bdr.rectangle([x0, y0, x1, y1], fill=(184, 212, 228))
    for gx in range(x0, x1, 48):
        bdr.line([(gx, y0), (gx, y1)], fill=(142, 174, 196), width=5)

    # [3,3] Traditional dark forest-green wooden window shutters with louvers
    x0, y0, x1, y1 = tile_rect(3, 3)
    bdr.rectangle([x0, y0, x1, y1], fill=(44, 92, 58))
    bdr.rectangle([x0 + 22, y0 + 22, x1 - 22, y1 - 22], outline=(28, 62, 38), width=12)
    for ly in range(y0 + 52, y1 - 44, 24):
        bdr.line([(x0 + 44, ly), (x1 - 44, ly)], fill=(28, 62, 38), width=6)

    bau_out = bau.resize((1024, 1024), Image.LANCZOS)
    bau_path = os.path.join(out_dir, 'flug_bau.webp')
    bau_out.save(bau_path, 'WEBP', quality=88, method=6)

    # 3) flug_detail.webp (1024x2048 RGBA, 4x8 grid of 256x256 tiles)
    TD = 256
    det = Image.new('RGBA', (4 * TD, 8 * TD), (240, 240, 240, 255))
    ddr = ImageDraw.Draw(det)

    def drect(col, row):
        return (col * TD, row * TD, (col + 1) * TD, (row + 1) * TD)

    def paint_det_swatch(col, row, rgb, grad=0.18, noise_amp=5.0, metallic=False):
        x0, y0, x1, y1 = drect(col, row)
        rng = np.random.default_rng(700 + row * 17 + col)
        gy = np.linspace(0.0, 1.0, TD, dtype=np.float32)[:, None]
        sh = 1.0 + grad * (0.45 - gy)
        if metallic:
            sh += np.exp(-((gy - 0.25) / 0.12) ** 2) * 0.14
        n = rng.normal(0.0, noise_amp, (TD, TD, 1))
        patch = np.clip(np.array(rgb, dtype=np.float32)[None, None, :] * sh[:, :, None] + n, 0, 255)
        rgba = np.concatenate([patch, np.full((TD, TD, 1), 255.0, dtype=np.float32)], axis=-1)
        det.paste(Image.fromarray(_clamp_u8(rgba), mode='RGBA'), (x0, y0))

    # Row 0: Windsock stripes, Mast stripes, ULTRA-FINE Galvanized Wire Safety Net, Hazard Stripes
    for k in range(5):
        col = (228, 56, 30, 255) if (k % 2 == 0) else (244, 244, 238, 255)
        ddr.rectangle([int(k * TD / 5), 0, int((k + 1) * TD / 5), TD], fill=col)
    for k in range(4):
        col = (220, 44, 34, 255) if (k % 2 == 0) else (244, 244, 240, 255)
        ddr.rectangle([TD, k * (TD // 4), 2 * TD, (k + 1) * (TD // 4)], fill=col)
    # [2,0] Ultra-fine galvanized chain-link / wire catch-net (slender 2px wires, ~88% open alpha!)
    mesh_tile = Image.new('RGBA', (TD, TD), (0, 0, 0, 0))
    mdr = ImageDraw.Draw(mesh_tile)
    for i in range(0, TD, 24):
        mdr.rectangle([i, 0, i + 1, TD], fill=(118, 126, 134, 224))
        mdr.rectangle([0, i, TD, i + 1], fill=(118, 126, 134, 224))
    det.paste(mesh_tile, (2 * TD, 0))
    # [3,0] Crisp Yellow/Black hazard stripes
    haz = Image.new('RGBA', (TD, TD), (236, 188, 30, 255))
    hdr = ImageDraw.Draw(haz)
    for k in range(-2, 7):
        hdr.polygon([(k * 64, 0), (k * 64 + 32, 0), (k * 64 - 64, TD), (k * 64 - 96, TD)], fill=(28, 30, 34, 255))
    det.paste(haz, (3 * TD, 0))

    # Row 1: Signal red, pure white, Club flag (blue/white/gold), Red metal toolbox
    paint_det_swatch(0, 1, (218, 46, 34), grad=0.14, noise_amp=3.0)
    paint_det_swatch(1, 1, (242, 242, 236), grad=0.10, noise_amp=2.5)
    x0, y0, x1, y1 = drect(2, 1)
    ddr.rectangle([x0, y0, x1, y1], fill=(24, 88, 168, 255))
    ddr.rectangle([x0, y0 + 96, x1, y0 + 156], fill=(244, 246, 248, 255))
    ddr.rectangle([x0, y0 + 112, x1, y0 + 140], fill=(238, 188, 38, 255))
    paint_det_swatch(3, 1, (192, 38, 34), grad=0.18, noise_amp=3.0, metallic=True)
    ddr.rectangle([3 * TD + 24, TD + 40, 4 * TD - 24, TD + 74], fill=(218, 222, 226, 255))

    # Row 2: Foliage dark green (accent), brushed aluminum, cobalt blue, rubber/dark steel
    paint_det_swatch(0, 2, (58, 96, 46), grad=0.22, noise_amp=12.0)
    paint_det_swatch(1, 2, (196, 200, 206), grad=0.14, noise_amp=4.0, metallic=True)
    paint_det_swatch(2, 2, (42, 108, 182), grad=0.18, noise_amp=3.5, metallic=True)
    paint_det_swatch(3, 2, (36, 38, 42), grad=0.14, noise_amp=4.5)

    # Row 3: Green beacon lamp, weathered rustic fence timber, steel grey, patio umbrella cream
    paint_det_swatch(0, 3, (64, 226, 114), grad=0.12, noise_amp=2.0)
    # [1,3] Weathered rustic oak timber fence grain
    x0, y0, x1, y1 = drect(1, 3)
    gy_w = np.linspace(0, 1, TD, dtype=np.float32)[:, None]
    gx_w = np.linspace(0, 1, TD, dtype=np.float32)[None, :]
    wg = np.sin(gy_w * 55.0 + np.sin(gx_w * 8.0) * 1.4) * 14.0
    wn2 = _noise(TD, TD, 713, amp=0.05) * 120.0
    warr = np.stack([132 + wg + wn2, 98 + wg * 0.78 + wn2 * 0.8, 66 + wg * 0.55 + wn2 * 0.6, np.full((TD, TD), 255.0)], axis=-1)
    det.paste(Image.fromarray(_clamp_u8(warr), mode='RGBA'), (x0, y0))
    paint_det_swatch(2, 3, (136, 142, 150), grad=0.16, noise_amp=4.0, metallic=True)
    paint_det_swatch(3, 3, (236, 232, 220), grad=0.16, noise_amp=4.0)

    # Row 4: Metallic automotive paints (silver, deep navy, crimson) + sky-reflective tinted glass
    paint_det_swatch(0, 4, (198, 204, 212), grad=0.22, noise_amp=2.5, metallic=True)
    paint_det_swatch(1, 4, (36, 68, 122), grad=0.24, noise_amp=2.5, metallic=True)
    paint_det_swatch(2, 4, (138, 34, 42), grad=0.24, noise_amp=2.5, metallic=True)
    # Tinted automotive glass with sky reflection
    x0, y0, x1, y1 = drect(3, 4)
    gy_g = np.linspace(0.0, 1.0, TD, dtype=np.float32)[:, None]
    rfl = np.broadcast_to(np.clip(1.0 - gy_g * 1.35, 0.0, 1.0), (TD, TD))
    garr = np.stack([26 + rfl * 46, 36 + rfl * 60, 48 + rfl * 78, np.full((TD, TD), 255.0)], axis=-1)
    det.paste(Image.fromarray(_clamp_u8(garr), mode='RGBA'), (x0, y0))

    # Row 5: Pilot skin, denim, hi-vis jacket, carbon RC transmitter
    paint_det_swatch(0, 5, (216, 172, 138), grad=0.14, noise_amp=3.0)
    paint_det_swatch(1, 5, (48, 72, 108), grad=0.18, noise_amp=5.0)
    paint_det_swatch(2, 5, (224, 112, 36), grad=0.18, noise_amp=4.0)
    paint_det_swatch(3, 5, (38, 42, 48), grad=0.16, noise_amp=3.5)

    # Row 6: Car headlights, taillights, forest green jacket/car, khaki
    paint_det_swatch(0, 6, (238, 242, 226), grad=0.10, noise_amp=2.0)
    paint_det_swatch(1, 6, (186, 32, 28), grad=0.14, noise_amp=2.0)
    paint_det_swatch(2, 6, (44, 102, 62), grad=0.20, noise_amp=3.5, metallic=True)
    paint_det_swatch(3, 6, (200, 176, 114), grad=0.16, noise_amp=4.5)

    # Row 7 (NEW v2.0.38): Golden rolled hay bale straw, RC aircraft yellow/red wing stripes, white camper van, weathered dark barn wood
    # [0,7] Golden straw hay bale texture
    x0, y0, x1, y1 = drect(0, 7)
    sn_h = _noise(TD, TD, 770, amp=0.095) * 180.0
    straw = np.sin(np.linspace(0, 62, TD, dtype=np.float32)[:, None] + np.sin(np.linspace(0, 16, TD, dtype=np.float32)[None, :]) * 2.5) * 14.0
    harr2 = np.stack([202 + straw + sn_h, 166 + straw * 0.85 + sn_h * 0.85, 86 + straw * 0.5 + sn_h * 0.55, np.full((TD, TD), 255.0)], axis=-1)
    det.paste(Image.fromarray(_clamp_u8(harr2), mode='RGBA'), (x0, y0))
    # [1,7] Vibrant RC model aircraft covering (yellow/red aerobatic stripe)
    paint_det_swatch(1, 7, (236, 192, 32), grad=0.14, noise_amp=2.0, metallic=True)
    ddr.rectangle([TD, 7 * TD + 96, 2 * TD, 7 * TD + 160], fill=(214, 38, 32, 255))
    # [2,7] Golden spiral straw-wrap texture for rolled hay bale circular end-caps!
    x0, y0, x1, y1 = drect(2, 7)
    yy_s, xx_s = np.mgrid[0:TD, 0:TD].astype(np.float32)
    dx_s = (xx_s - TD * 0.5) / (TD * 0.5)
    dy_s = (yy_s - TD * 0.5) / (TD * 0.5)
    rr_s = np.sqrt(dx_s * dx_s + dy_s * dy_s)
    aa_s = np.arctan2(dy_s, dx_s)
    spir = np.sin(rr_s * 34.0 + aa_s * 2.0) * 18.0 + _noise(TD, TD, 772, amp=0.09) * 165.0
    vign = 1.0 - np.clip(rr_s * 0.22, 0.0, 0.28)
    sarr2 = np.stack([(206 + spir) * vign, (168 + spir * 0.85) * vign, (82 + spir * 0.52) * vign, np.full((TD, TD), 255.0)], axis=-1)
    det.paste(Image.fromarray(_clamp_u8(sarr2), mode='RGBA'), (x0, y0))
    # [3,7] Weathered dark rustic barn timber
    x0, y0, x1, y1 = drect(3, 7)
    bn = _noise(TD, TD, 773, amp=0.055) * 120.0
    bg_p = np.where((np.arange(TD)[:, None] % 32) < 2, 0.55, 0.92 + ((np.arange(TD)[:, None] // 32) % 5) * 0.03)
    barr = np.stack([(94 + bn) * bg_p, (72 + bn * 0.8) * bg_p, (50 + bn * 0.6) * bg_p, np.full((TD, TD), 255.0)], axis=-1)
    det.paste(Image.fromarray(_clamp_u8(barr), mode='RGBA'), (x0, y0))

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
    if not mat.node_tree:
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


def add_uv_sphere(bm, uv_layer, center, r, uv_rect, u_segs=24, v_segs=12):
    res = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=r, matrix=Matrix.Translation(center))
    verts = res['verts']
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        _set_face_uv_rect(f, uv_layer, *uv_rect)
    return verts


def add_lofted_vehicle(bm, uv_layer, cx, cy, z0, yaw_deg, body_uv, glass_uv, tire_uv, rim_uv, head_uv, tail_uv, dark_uv, style='kombi'):
    """Smooth multi-station lofted modern European vehicle (no boxy Minecraft bricks!).
    Local frame: +Y = rear, -Y = front (facing south toward airfield), +X = right, +Z = up.
    """
    yr = math.radians(yaw_deg)
    ca, sa = math.cos(yr), math.sin(yr)

    def loc(lx, ly, lz):
        return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, z0 + lz)

    rot = (0.0, 0.0, yr)
    if style == 'van':
        # Club Transporter / Camper Van (44 x 16.8 x 19.5 u)
        stations = [
            # (ly_front_to_rear, half_w_low, half_w_top, z_bot, z_belt, z_top)
            (-21.5, 7.6, 6.8, 2.2, 7.0,  7.6),   # front bumper nose
            (-19.5, 8.2, 7.6, 2.0, 9.2, 10.2),   # hood start
            (-14.2, 8.4, 7.8, 2.0, 10.6, 11.4),  # windshield base
            (-8.8,  8.4, 7.3, 2.0, 11.2, 18.8),  # windshield top (raked!)
            ( 17.0, 8.4, 7.4, 2.0, 11.2, 19.1),  # van roof rear
            ( 21.8, 8.1, 7.2, 2.2, 10.5, 17.6),  # rear tailgate
        ]
        wheel_ys = (-13.0, 12.8)
        wheel_x = 7.9
        r_w = 2.95
        ws_idx = 2
        rear_win_idx = 4
    elif style == 'suv':
        # Modern European SUV (39.5 x 16.4 x 14.8 u)
        stations = [
            (-19.6, 7.3, 6.4, 2.4, 6.8,  7.2),
            (-17.8, 8.1, 7.4, 2.2, 8.2,  8.9),
            (-9.2,  8.2, 7.6, 2.2, 9.0,  9.5),
            (-3.4,  8.1, 6.6, 2.2, 9.4, 14.7),
            ( 12.5, 8.1, 6.6, 2.2, 9.6, 14.5),
            ( 18.2, 7.9, 6.8, 2.4, 9.5, 10.5),
            ( 19.6, 7.2, 6.2, 2.6, 8.4,  8.6),
        ]
        wheel_ys = (-11.8, 12.2)
        wheel_x = 7.8
        r_w = 2.90
        ws_idx = 2
        rear_win_idx = 4
    else:
        # Sleek European Touring Kombi / Estate (38.5 x 15.6 x 12.6 u)
        stations = [
            (-19.2, 6.9, 6.0, 1.8, 5.8,  6.2),
            (-17.2, 7.7, 7.1, 1.6, 7.2,  7.8),
            (-8.2,  7.8, 7.2, 1.6, 7.8,  8.3),
            (-1.8,  7.7, 6.2, 1.6, 8.1, 12.6),
            ( 11.8, 7.7, 6.2, 1.6, 8.3, 12.4),
            ( 17.5, 7.5, 6.5, 1.8, 8.4,  9.3),
            ( 19.0, 6.8, 5.9, 2.0, 7.4,  7.6),
        ]
        wheel_ys = (-11.4, 11.8)
        wheel_x = 7.4
        r_w = 2.65
        ws_idx = 2
        rear_win_idx = 4

    # Loft smooth 8-point rounded cross-section rings
    rings = []
    for ly, hwl, hwt, zb, zblt, zt in stations:
        pts_r = [
            loc(-hwl * 0.88, ly, zb),
            loc( hwl * 0.88, ly, zb),
            loc( hwl,        ly, zb + (zblt - zb) * 0.35),
            loc( hwl,        ly, zblt),
            loc( hwt,        ly, zt),
            loc(-hwt,        ly, zt),
            loc(-hwl,        ly, zblt),
            loc(-hwl,        ly, zb + (zblt - zb) * 0.35),
        ]
        rings.append([bm.verts.new(p) for p in pts_r])

    m_r = len(rings[0])
    for si in range(len(rings) - 1):
        r0, r1 = rings[si], rings[si + 1]
        for k in range(m_r):
            nk = (k + 1) % m_r
            f = bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
            is_ws = (si == ws_idx and k == 4)
            is_rw = (si == rear_win_idx and k == 4)
            is_sw = (si in (ws_idx + 1, ws_idx + 2) and k in (3, 5))
            if style == 'van' and si == 3 and k in (3, 5):
                is_sw = False
            use_uv = glass_uv if (is_ws or is_rw or is_sw) else body_uv
            _set_face_uv_rect(f, uv_layer, *use_uv)
    # Front and rear end caps
    for cap_vs in (rings[0][::-1], rings[-1]):
        f = bm.faces.new(cap_vs)
        _set_face_uv_rect(f, uv_layer, *body_uv)

    # Dark lower front grille, lower valence bumpers, headlights, taillights, mirrors, roof rails
    y_f = stations[0][0]
    y_r = stations[-1][0]
    z_hl = stations[0][4] - 0.9
    add_beveled_box(bm, uv_layer, loc(0.0, y_f - 0.15, z_hl - 1.1), (9.8, 0.7, 2.1), dark_uv, bevel=0.18, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(0.0, y_r + 0.15, stations[-1][3] + 1.1), (13.6, 0.8, 1.8), dark_uv, bevel=0.22, rot_euler=rot)
    for sx in (-1.0, 1.0):
        add_beveled_box(bm, uv_layer, loc(sx * 5.2, y_f - 0.1, z_hl + 0.2), (2.9, 0.55, 1.35), head_uv, bevel=0.14, rot_euler=rot)
        add_beveled_box(bm, uv_layer, loc(sx * 5.4, y_r + 0.1, stations[-1][4] - 0.6), (3.1, 0.55, 1.25), tail_uv, bevel=0.14, rot_euler=rot)
        # Sleek side mirrors
        my = stations[ws_idx][0] + 1.8
        mz = stations[ws_idx][4] + 0.6
        add_beveled_box(bm, uv_layer, loc(sx * (wheel_x + 1.0), my, mz), (1.7, 1.05, 0.85), body_uv, bevel=0.22, rot_euler=rot)
        # Roof rails on kombi / suv
        if style != 'van':
            add_beveled_box(bm, uv_layer, loc(sx * 5.2, 5.2, stations[3][5] + 0.45), (0.45, 13.5, 0.52), rim_uv, bevel=0.10, rot_euler=rot)
    if style == 'van':
        # Front cab side windows on van
        for sx in (-1.0, 1.0):
            add_beveled_box(bm, uv_layer, loc(sx * 8.15, -10.8, 13.8), (0.35, 6.8, 4.4), glass_uv, bevel=0.06, rot_euler=rot)

    # Four 24-segment tires + 16-segment recessed alloy rims
    for sx in (-1.0, 1.0):
        for wy in wheel_ys:
            add_cylinder(bm, uv_layer, loc(sx * wheel_x, wy, r_w), r_w, r_w, 2.0, 24, tire_uv, rot_euler=(0.0, math.pi / 2, yr))
            add_cylinder(bm, uv_layer, loc(sx * (wheel_x + 0.98), wy, r_w), r_w * 0.60, r_w * 0.58, 0.32, 16, rim_uv, rot_euler=(0.0, math.pi / 2, yr))


def add_rc_pilot(bm, uv_layer, px, py, z_feet, shirt_uv, pants_uv, skin_uv, cap_uv, dark_uv, alu_uv, yaw_deg=0.0):
    """Well-proportioned anatomically tapered RC pilot (15.5 u = 1.82 m) holding twin-gimbal transmitter."""
    yr = math.radians(yaw_deg)
    ca, sa = math.cos(yr), math.sin(yr)

    def loc(lx, ly, lz):
        return (px + lx * ca - ly * sa, py + lx * sa + ly * ca, z_feet + lz)

    rot = (0.0, 0.0, yr)
    # Boots + tapered trousers
    for sx in (-0.92, 0.92):
        add_beveled_box(bm, uv_layer, loc(sx, -0.35, 0.42), (1.18, 2.15, 0.84), dark_uv, bevel=0.22, rot_euler=rot)
        add_cylinder(bm, uv_layer, loc(sx, 0.0, 4.15), 0.62, 0.84, 7.0, 16, pants_uv)
    # Pelvis & tapered athletic jacket torso (wider shoulders, narrower waist!)
    add_cylinder(bm, uv_layer, loc(0.0, 0.0, 10.0), 1.48, 1.88, 5.2, 20, shirt_uv)
    # Sculpted shoulders + angled arms holding transmitter tray
    for sx in (-1.0, 1.0):
        add_uv_sphere(bm, uv_layer, loc(sx * 1.95, 0.0, 12.1), 0.68, shirt_uv, u_segs=16, v_segs=10)
        add_cylinder(bm, uv_layer, loc(sx * 2.05, -0.55, 10.6), 0.48, 0.56, 3.1, 14, shirt_uv, rot_euler=(math.radians(28), 0.0, yr))
        add_cylinder(bm, uv_layer, loc(sx * 1.42, -1.92, 9.35), 0.38, 0.45, 2.5, 14, skin_uv, rot_euler=(math.radians(82), 0.0, yr - math.radians(sx * 18)))
    # RC Transmitter + twin aluminum sticks + neck lanyard + 2.4 GHz stub antenna
    add_beveled_box(bm, uv_layer, loc(0.0, -2.92, 9.32), (2.25, 1.52, 0.78), dark_uv, bevel=0.14, rot_euler=(math.radians(16), 0.0, yr))
    for sx in (-0.52, 0.52):
        add_cylinder(bm, uv_layer, loc(sx, -2.92, 9.88), 0.10, 0.14, 0.55, 12, alu_uv)
    add_cylinder(bm, uv_layer, loc(0.15, -3.55, 10.15), 0.07, 0.05, 1.45, 12, alu_uv, rot_euler=(math.radians(32), 0.0, yr))
    # Neck + 24-seg head + sculpted baseball cap
    add_cylinder(bm, uv_layer, loc(0.0, 0.0, 12.95), 0.48, 0.48, 0.95, 16, skin_uv)
    add_uv_sphere(bm, uv_layer, loc(0.0, 0.0, 14.15), 1.18, skin_uv, u_segs=24, v_segs=14)
    add_cylinder(bm, uv_layer, loc(0.0, 0.06, 14.92), 1.24, 1.04, 0.85, 24, cap_uv)
    add_beveled_box(bm, uv_layer, loc(0.0, -1.12, 14.56), (1.92, 1.38, 0.20), cap_uv, bevel=0.06, rot_euler=(math.radians(12), 0.0, yr))


def add_parked_rc_plane(bm, uv_layer, px, py, pz, yaw_deg, wing_uv, fuse_uv, glass_uv, dark_uv, alu_uv, scale=1.0):
    """3D Scale RC Model Airplane parked on a setup table or inside the hangar (~14.5 u wingspan = 1.7 m)."""
    yr = math.radians(yaw_deg)
    ca, sa = math.cos(yr), math.sin(yr)
    s = scale

    def loc(lx, ly, lz):
        return (px + (lx * ca - ly * sa) * s, py + (lx * sa + ly * ca) * s, pz + lz * s)

    rot = (0.0, 0.0, yr)
    # Tapered fuselage (nose along -Y, tail along +Y)
    add_beveled_box(bm, uv_layer, loc(0.0, 0.0, 2.0), (1.35 * s, 9.8 * s, 1.45 * s), fuse_uv, bevel=0.22 * s, rot_euler=rot)
    add_cylinder(bm, uv_layer, loc(0.0, -5.3, 2.0), 0.62 * s, 0.14 * s, 1.2 * s, 16, wing_uv, rot_euler=(math.pi / 2, 0.0, yr))
    # Propeller blades
    add_beveled_box(bm, uv_layer, loc(0.0, -5.5, 2.0), (2.7 * s, 0.12 * s, 0.30 * s), dark_uv, bevel=0.03 * s, rot_euler=(0.0, math.radians(24), yr))
    # Canopy bubble
    add_beveled_box(bm, uv_layer, loc(0.0, -0.6, 2.95), (1.05 * s, 2.8 * s, 0.78 * s), glass_uv, bevel=0.24 * s, rot_euler=rot)
    # Main tapered wing with gentle dihedral
    for sx in (-1.0, 1.0):
        add_beveled_box(bm, uv_layer, loc(sx * 3.7, -1.1, 2.45), (7.4 * s, 2.35 * s, 0.32 * s), wing_uv, bevel=0.08 * s, rot_euler=(0.0, math.radians(sx * 4.5), yr))
    # Tailplane + vertical fin
    add_beveled_box(bm, uv_layer, loc(0.0, 4.3, 2.35), (4.6 * s, 1.25 * s, 0.20 * s), wing_uv, bevel=0.05 * s, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(0.0, 4.35, 3.25), (0.22 * s, 1.45 * s, 1.85 * s), wing_uv, bevel=0.05 * s, rot_euler=rot)
    # Main landing gear struts + 16-seg wheels
    for sx in (-1.0, 1.0):
        add_beveled_box(bm, uv_layer, loc(sx * 1.1, -2.0, 0.95), (0.18 * s, 0.22 * s, 1.8 * s), alu_uv, rot_euler=(0.0, math.radians(-sx * 26), yr))
        add_cylinder(bm, uv_layer, loc(sx * 1.65, -2.0, 0.45), 0.45 * s, 0.45 * s, 0.24 * s, 16, dark_uv, rot_euler=(0.0, math.pi / 2, yr))


def add_hay_bale(bm, uv_layer, bx, by, yaw_deg, straw_uv, cap_uv=None, r=6.8, length=10.5):
    """Rolled golden countryside hay bale (24-seg cylinder, ~1.6 m dia x 1.24 m wide) with spiral end-caps."""
    yr = math.radians(yaw_deg)
    add_cylinder(bm, uv_layer, (bx, by, r * 0.94), r, r, length, 24, straw_uv, cap_uv=cap_uv or straw_uv, rot_euler=(0.0, math.pi / 2, yr))


def add_hochsitz(bm, uv_layer, hx, hy, yaw_deg, wood_uv, barn_uv, roof_uv):
    """Authentic German forest-edge wooden hunting/wildlife observation stand (Hochsitz, ~4.5 m tall)."""
    yr = math.radians(yaw_deg)
    ca, sa = math.cos(yr), math.sin(yr)

    def loc(lx, ly, lz):
        return (hx + lx * ca - ly * sa, hy + lx * sa + ly * ca, lz)

    rot = (0.0, 0.0, yr)
    # 4 splayed timber stilts (height 24 u = 2.8 m to platform)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            add_beveled_box(bm, uv_layer, loc(sx * 5.2, sy * 5.2, 12.2), (0.95, 0.95, 25.4), wood_uv, bevel=0.08,
                            rot_euler=(math.radians(sy * 5.5), math.radians(-sx * 5.5), yr))
    # Cross braces
    for zh in (8.0, 17.0):
        add_beveled_box(bm, uv_layer, loc(0.0, -5.2, zh), (11.2, 0.55, 0.65), wood_uv, rot_euler=rot)
        add_beveled_box(bm, uv_layer, loc(0.0,  5.2, zh), (11.2, 0.55, 0.65), wood_uv, rot_euler=rot)
    # Enclosed wooden cabin box + viewing window opening + mono-pitch roof (top ~38 u)
    add_beveled_box(bm, uv_layer, loc(0.0, 0.0, 24.4), (10.6, 10.6, 0.9), wood_uv, bevel=0.10, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(0.0, 0.0, 28.4), (10.2, 10.2, 7.2), barn_uv, bevel=0.12, rot_euler=rot)
    # 4 corner posts to roof
    for sx in (-4.6, 4.6):
        for sy in (-4.6, 4.6):
            add_beveled_box(bm, uv_layer, loc(sx, sy, 34.4), (0.75, 0.75, 5.4), wood_uv, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(0.0, 0.0, 37.6), (12.4, 12.4, 1.0), roof_uv, bevel=0.12, rot_euler=(math.radians(-10), 0.0, yr))
    # Leaning wooden access ladder on side
    for lx in (-1.8, 1.8):
        add_beveled_box(bm, uv_layer, loc(lx, 7.8, 12.4), (0.45, 0.45, 26.2), wood_uv, rot_euler=(math.radians(-15), 0.0, yr))
    for k in range(8):
        zh = 2.6 + k * 2.9
        ly_l = 10.8 - k * 0.78
        add_beveled_box(bm, uv_layer, loc(0.0, ly_l, zh), (3.6, 0.35, 0.35), wood_uv, rot_euler=rot)


def add_country_barn(bm, uv_layer, bx, by, yaw_deg, plinth_uv, timber_uv, roof_uv, steel_uv, door_uv=None):
    """Rustic German countryside timber hay barn (Feldscheune) with framed double barn doors, loft hatch & eave struts."""
    yr = math.radians(yaw_deg)
    ca, sa = math.cos(yr), math.sin(yr)
    d_uv = door_uv or timber_uv

    def loc(lx, ly, lz):
        return (bx + lx * ca - ly * sa, by + lx * sa + ly * ca, lz)

    rot = (0.0, 0.0, yr)
    # Stone foundation plinth
    add_beveled_box(bm, uv_layer, loc(0.0, 0.0, 1.4), (78.0, 52.0, 2.8), plinth_uv, bevel=0.28, rot_euler=rot)
    # Timber plank side & back walls + framed double barn doors on gable & open bay front
    add_beveled_box(bm, uv_layer, loc(0.0, 23.5, 15.8), (74.0, 2.2, 26.0), timber_uv, bevel=0.18, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(-36.0, 0.0, 15.8), (2.2, 48.0, 26.0), timber_uv, bevel=0.18, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc( 36.0, 0.0, 15.8), (2.2, 48.0, 26.0), timber_uv, bevel=0.18, rot_euler=rot)
    # Framed double sliding timber barn doors on the runway-facing west gable (-37.4) + upper loft hatch (Heubodenluke)
    add_beveled_box(bm, uv_layer, loc(-37.3, -10.5, 13.4), (1.1, 18.5, 21.0), d_uv, bevel=0.14, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(-37.3,  10.5, 13.4), (1.1, 18.5, 21.0), d_uv, bevel=0.14, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(-37.9,   0.0, 24.4), (1.4, 41.0,  1.4), steel_uv, bevel=0.10, rot_euler=rot)
    for dy_d in (-19.2, 0.0, 19.2):
        add_beveled_box(bm, uv_layer, loc(-37.9, dy_d, 13.4), (0.8, 1.1, 21.6), steel_uv, bevel=0.06, rot_euler=rot)
    # Cross-brace timber Z-bars on both barn doors
    for dy_c in (-10.5, 10.5):
        add_beveled_box(bm, uv_layer, loc(-38.0, dy_c, 13.4), (0.55, 16.5, 1.2), timber_uv, rot_euler=(math.radians(38 if dy_c < 0 else -38), 0.0, yr))
    # Gable hayloft hatch (Heubodenluke) + iron hinge straps
    add_beveled_box(bm, uv_layer, loc(-37.1, 0.0, 33.4), (1.0, 9.2, 7.6), d_uv, bevel=0.12, rot_euler=rot)
    add_beveled_box(bm, uv_layer, loc(-37.5, 0.0, 37.4), (1.4, 10.6, 0.9), steel_uv, rot_euler=rot)
    # Heavy front beam + 4 posts + angled timber knee-braces (open south hay bay!)
    add_beveled_box(bm, uv_layer, loc(0.0, -23.5, 27.6), (74.5, 2.2, 2.4), timber_uv, bevel=0.16, rot_euler=rot)
    for px in (-35.5, -12.0, 12.0, 35.5):
        add_beveled_box(bm, uv_layer, loc(px, -23.5, 14.8), (2.2, 2.2, 24.4), timber_uv, bevel=0.14, rot_euler=rot)
        for s_k in (-1.0, 1.0):
            if (px < -30 and s_k < 0) or (px > 30 and s_k > 0):
                continue
            add_beveled_box(bm, uv_layer, loc(px + s_k * 3.4, -23.5, 24.2), (6.5, 1.2, 1.2), timber_uv, rot_euler=(0.0, math.radians(s_k * 42), yr))
    # Pitched terracotta roof (ridge z = 44.5 u)
    pitch = math.radians(27)
    add_beveled_box(bm, uv_layer, loc(0.0, -14.8, 35.6), (82.0, 36.0, 1.6), roof_uv, bevel=0.20, rot_euler=(pitch, 0.0, yr))
    add_beveled_box(bm, uv_layer, loc(0.0,  14.8, 35.6), (82.0, 36.0, 1.6), roof_uv, bevel=0.20, rot_euler=(-pitch, 0.0, yr))
    add_beveled_box(bm, uv_layer, loc(0.0, 0.0, 44.2), (83.0, 3.0, 1.8), roof_uv, bevel=0.22, rot_euler=rot)
    # Gable triangles
    for sx in (-35.8, 35.8):
        g_vs = [
            bm.verts.new(loc(sx, -23.5, 28.5)),
            bm.verts.new(loc(sx,  23.5, 28.5)),
            bm.verts.new(loc(sx,   0.0, 43.8)),
        ]
        gf = bm.faces.new(g_vs if sx > 0 else list(reversed(g_vs)))
        _set_face_uv_rect(gf, uv_layer, *timber_uv)


def add_wooden_fence_run(bm, uv_layer, pts_xy, wood_uv, h_post=9.5):
    """Rustic wooden post-and-rail meadow/parking fence (replaces primitive green Lego hedge blocks!)."""
    for a, b in zip(pts_xy[:-1], pts_xy[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        seg_l = math.hypot(dx, dy)
        n_bays = max(1, int(round(seg_l / 24.0)))
        ang = math.atan2(dy, dx)
        for bi in range(n_bays):
            t0 = bi / n_bays
            t1 = (bi + 1) / n_bays
            x0, y0 = a[0] + dx * t0, a[1] + dy * t0
            x1, y1 = a[0] + dx * t1, a[1] + dy * t1
            add_beveled_box(bm, uv_layer, (x0, y0, h_post * 0.5), (1.15, 1.15, h_post), wood_uv, bevel=0.10)
            xm, ym = 0.5 * (x0 + x1), 0.5 * (y0 + y1)
            bay_l = math.hypot(x1 - x0, y1 - y0)
            for rh in (h_post * 0.44, h_post * 0.82):
                add_beveled_box(bm, uv_layer, (xm, ym, rh), (bay_l + 0.4, 0.55, 0.92), wood_uv, bevel=0.06, rot_euler=(0.0, 0.0, ang))
    # Terminal post
    pe = pts_xy[-1]
    add_beveled_box(bm, uv_layer, (pe[0], pe[1], h_post * 0.5), (1.15, 1.15, h_post), wood_uv, bevel=0.10)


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

    # Mowed grass border strip (920 x 150 u, top z=+0.02; filtered in Ultra shader so real meadow shows!)
    add_beveled_box(
        bm_g, uv_g, (0, 0, -0.01), (920, 150, 0.06), uv_grass_strip, bevel=0.0,
        world_xy_uv=(-460, 460, -75, 75, *uv_grass_strip)
    )
    # Main paved asphalt runway 09 / 27 (850 x 102 u = 100 x 12 m, top z=+0.05)
    add_beveled_box(
        bm_g, uv_g, (0, 0, 0.01), (850, 102, 0.08), uv_concrete_edge, bevel=0.04,
        world_xy_uv=(-425, 425, -51, 51, *uv_runway)
    )
    # Taxiway connector (52 x 56 u, bx: -26..+26, by: +51..+107)
    add_beveled_box(
        bm_g, uv_g, (0, 79, 0.005), (52, 56, 0.08), uv_concrete_edge, bevel=0.03,
        world_xy_uv=(-26, 26, 51, 107, *band_uv(260, 310, 410, 614))
    )
    # Concrete flight-line apron (390 x 102 u, bx: -245..+145, by: +105..+207)
    add_beveled_box(
        bm_g, uv_g, (-50, 156, 0.005), (390, 102, 0.08), uv_concrete_edge, bevel=0.03,
        world_xy_uv=(-245, 145, 105, 207, *uv_apron)
    )
    # Neck linking apron east to circular helipad
    add_beveled_box(
        bm_g, uv_g, (158, 152, 0.003), (34, 40, 0.08), uv_concrete_edge, bevel=0.025,
        world_xy_uv=(141, 175, 132, 172, *band_uv(270, 360, 0, 256))
    )
    # Circular Concrete Helipad H (center bx=+195, by=+152, r=32 u -> 64 u dia = 7.5 m)
    add_cylinder(
        bm_g, uv_g, (195, 152, 0.02), 32.8, 32.0, 0.08, 32, uv_concrete_edge,
        cap_uv=uv_heli,
        world_xy_cap=(195 - 32.0, 195 + 32.0, 152 - 32.0, 152 + 32.0, *band_uv(512 + 12, 768 - 12, 128 + 12, 384 - 12))
    )
    # Concrete walkway behind flight line (bx: -245..+160, by: +207..+268)
    add_beveled_box(
        bm_g, uv_g, (-42.5, 237.5, -0.002), (405, 61, 0.08), uv_concrete_edge, bevel=0.025,
        world_xy_uv=(-245, 160, 207, 268, *band_uv(264, 500, 0, 512))
    )
    # Gravel parking lot behind clubhouse (bx: -290..+290, by: +365..+448)
    add_beveled_box(
        bm_g, uv_g, (0, 406.5, -0.01), (580, 83, 0.08), uv_gravel, bevel=0.02,
        world_xy_uv=(-290, 290, 365, 448, *uv_gravel)
    )
    # Curved gravel countryside access lane continuing east & north into the woodland treeline (no abrupt cut-off!)
    lane_pts = [
        (285.0, 405.0), (365.0, 405.0), (455.0, 412.0), (545.0, 434.0),
        (635.0, 476.0), (720.0, 535.0), (805.0, 610.0), (890.0, 700.0),
    ]
    lane_hw = 19.5
    u0_g, v0_g, u1_g, v1_g = uv_gravel
    lane_rings = []
    for k, (lx, ly) in enumerate(lane_pts):
        if k == 0:
            tx, ty = lane_pts[1][0] - lx, lane_pts[1][1] - ly
        elif k == len(lane_pts) - 1:
            tx, ty = lx - lane_pts[k - 1][0], ly - lane_pts[k - 1][1]
        else:
            tx, ty = lane_pts[k + 1][0] - lane_pts[k - 1][0], lane_pts[k + 1][1] - lane_pts[k - 1][1]
        tl = math.hypot(tx, ty) + 1e-9
        nx, ny = -ty / tl, tx / tl
        vL = bm_g.verts.new((lx + nx * lane_hw, ly + ny * lane_hw, 0.028))
        vR = bm_g.verts.new((lx - nx * lane_hw, ly - ny * lane_hw, 0.028))
        lane_rings.append((vL, vR))
    for k in range(len(lane_rings) - 1):
        aL, aR = lane_rings[k]
        bL, bR = lane_rings[k + 1]
        f = bm_g.faces.new((aR, bR, bL, aL))
        for lp, (lu, lv) in zip(f.loops, [(u0_g, v0_g), (u1_g, v0_g), (u1_g, v1_g), (u0_g, v1_g)]):
            lp[uv_g].uv = (lu, lv)

    objs.append(create_obj('Airfield_Ground', bm_g, mat_bahn, smooth=False))

    # ------------------------------------------------------------------
    # B) Gebaeude, Feldscheune & Moebel im echten 1:1 Menschenmassstab (S_M = 8.5 u/m)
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
    # Veranda deck & entry steps
    add_beveled_box(bm_b, uv_b, (cx, cy - 29.0, 2.1), (108.0, 22.0, 1.8), uv_oak, bevel=0.18)
    add_beveled_box(bm_b, uv_b, (cx, cy - 41.5, 0.9), (22.0, 5.5, 1.8), uv_plinth, bevel=0.16)
    # 5 veranda columns & stone base plinths
    for px in (-48.0, -24.0, 0.0, 24.0, 48.0):
        add_beveled_box(bm_b, uv_b, (cx + px, cy - 38.0, 4.0), (2.8, 2.8, 2.0), uv_plinth, bevel=0.15)
        add_beveled_box(bm_b, uv_b, (cx + px, cy - 38.0, 14.0), (1.8, 1.8, 20.0), uv_timber, bevel=0.15)
    # Veranda balustrade
    for bx0, bx1 in ((-47.0, -12.0), (12.0, 47.0)):
        add_beveled_box(bm_b, uv_b, (cx + (bx0 + bx1) / 2, cy - 38.0, 10.6), (bx1 - bx0, 1.0, 0.72), uv_timber, bevel=0.10)
        add_beveled_box(bm_b, uv_b, (cx + (bx0 + bx1) / 2, cy - 38.0, 5.4), (bx1 - bx0, 0.85, 0.56), uv_timber, bevel=0.08)
        for sx in np.linspace(bx0 + 3.5, bx1 - 3.5, 5):
            add_beveled_box(bm_b, uv_b, (cx + float(sx), cy - 38.0, 8.0), (0.6, 0.6, 4.8), uv_timber)
    # Veranda café table & benches
    add_beveled_box(bm_b, uv_b, (cx + 30.0, cy - 28.5, 8.2), (12.0, 7.2, 0.7), uv_oak, bevel=0.08)
    add_beveled_box(bm_b, uv_b, (cx + 30.0, cy - 28.5, 5.5), (1.4, 5.2, 4.8), uv_steel)
    # West Flight-Director Observation Deck (Flugleiter-Podest) attached to clubhouse
    dx_f, dy_f = cx - 72.0, cy - 16.0
    add_beveled_box(bm_b, uv_b, (dx_f, dy_f, 1.4), (30.0, 28.0, 2.8), uv_plinth, bevel=0.22)
    add_beveled_box(bm_b, uv_b, (dx_f, dy_f, 11.2), (28.0, 26.0, 1.4), uv_oak, bevel=0.14)
    for px_d in (-12.5, 12.5):
        for py_d in (-11.5, 11.5):
            add_beveled_box(bm_b, uv_b, (dx_f + px_d, dy_f + py_d, 6.8), (1.6, 1.6, 8.2), uv_timber, bevel=0.10)
            add_beveled_box(bm_b, uv_b, (dx_f + px_d, dy_f + py_d, 16.0), (1.1, 1.1, 8.4), uv_timber, bevel=0.08)
    # Deck safety railings
    add_beveled_box(bm_b, uv_b, (dx_f, dy_f - 11.5, 20.0), (26.4, 0.9, 0.75), uv_timber, bevel=0.08)
    add_beveled_box(bm_b, uv_b, (dx_f - 12.5, dy_f, 20.0), (0.9, 24.4, 0.75), uv_timber, bevel=0.08)
    add_beveled_box(bm_b, uv_b, (dx_f, dy_f + 11.5, 20.0), (26.4, 0.9, 0.75), uv_timber, bevel=0.08)
    # Front fascia header & MFG OMEGA sign facing south
    add_beveled_box(bm_b, uv_b, (cx, cy - 38.2, 24.0), (109.0, 2.0, 2.3), uv_timber, bevel=0.16)
    add_beveled_box(bm_b, uv_b, (cx, cy - 39.5, 26.8), (44.0, 1.0, 9.4), uv_steel, bevel=0.18)
    f_vs = [
        bm_b.verts.new((cx - 21.2, cy - 40.15, 22.6)),
        bm_b.verts.new((cx + 21.2, cy - 40.15, 22.6)),
        bm_b.verts.new((cx + 21.2, cy - 40.15, 31.0)),
        bm_b.verts.new((cx - 21.2, cy - 40.15, 31.0)),
    ]
    fs = bm_b.faces.new(f_vs)
    for l, uv in zip(fs.loops, [(uv_sign[0], uv_sign[1]), (uv_sign[2], uv_sign[1]), (uv_sign[2], uv_sign[3]), (uv_sign[0], uv_sign[3])]):
        l[uv_b].uv = uv
    # Front door, windows, sills, shutters
    add_beveled_box(bm_b, uv_b, (cx, cy - 19.3, 12.0), (10.5, 0.9, 18.0), uv_door, bevel=0.12)
    for wx in (-36.0, -19.0, 19.0, 36.0):
        add_beveled_box(bm_b, uv_b, (cx + wx, cy - 19.3, 14.8), (11.5, 0.95, 9.5), uv_window, bevel=0.12)
        add_beveled_box(bm_b, uv_b, (cx + wx, cy - 20.0, 9.7), (13.0, 1.6, 0.8), uv_plaster, bevel=0.10)
        add_beveled_box(bm_b, uv_b, (cx + wx - 7.1, cy - 19.65, 14.8), (2.5, 0.65, 9.4), uv_shutter, bevel=0.08)
        add_beveled_box(bm_b, uv_b, (cx + wx + 7.1, cy - 19.65, 14.8), (2.5, 0.65, 9.4), uv_shutter, bevel=0.08)
    for wx in (-32.0, 0.0, 32.0):
        add_beveled_box(bm_b, uv_b, (cx + wx, cy + 33.3, 14.8), (11.5, 0.9, 9.0), uv_window, bevel=0.10)
    for sx in (-53.3, 53.3):
        add_beveled_box(bm_b, uv_b, (cx + sx, cy + 7.5, 14.8), (0.9, 12.0, 9.0), uv_window, bevel=0.10)
    # Pitched terracotta roof + plaster upper gables + stone chimney
    pitch = math.radians(22)
    slope_len = 42.5
    add_beveled_box(bm_b, uv_b, (cx, cy - 12.2, 35.6), (116.0, slope_len, 1.5), uv_tile_roof, bevel=0.18, rot_euler=(pitch, 0, 0))
    add_beveled_box(bm_b, uv_b, (cx, cy + 25.8, 35.6), (116.0, slope_len, 1.5), uv_tile_roof, bevel=0.18, rot_euler=(-pitch, 0, 0))
    add_beveled_box(bm_b, uv_b, (cx, cy + 6.8, 43.8), (117.0, 2.8, 1.7), uv_tile_roof, bevel=0.22)
    # Chimney stack on north slope
    add_beveled_box(bm_b, uv_b, (cx - 34.0, cy + 16.0, 44.0), (5.2, 5.2, 11.0), uv_plinth, bevel=0.20)
    add_beveled_box(bm_b, uv_b, (cx - 34.0, cy + 16.0, 49.8), (6.0, 6.0, 1.0), uv_steel, bevel=0.14)
    for sx in (-52.8, 52.8):
        g_vs = [
            bm_b.verts.new((cx + sx, cy - 19.2, 28.0)),
            bm_b.verts.new((cx + sx, cy + 33.2, 28.0)),
            bm_b.verts.new((cx + sx, cy + 6.8, 43.2)),
        ]
        gf = bm_b.faces.new(g_vs if sx > 0 else list(reversed(g_vs)))
        _set_face_uv_rect(gf, uv_b, *uv_plaster)
    for rx in np.linspace(-52.0, 52.0, 15):
        add_beveled_box(bm_b, uv_b, (cx + float(rx), cy - 31.2, 26.2), (1.0, 5.2, 1.1), uv_oak)
    add_beveled_box(bm_b, uv_b, (cx, cy - 32.8, 25.8), (116.0, 1.2, 1.0), uv_steel, bevel=0.12)
    add_cylinder(bm_b, uv_b, (cx - 54.0, cy - 31.8, 13.5), 0.55, 0.55, 25.0, 16, uv_steel)
    add_cylinder(bm_b, uv_b, (cx + 54.0, cy - 31.8, 13.5), 0.55, 0.55, 25.0, 16, uv_steel)
    for sx in (-28.0, 0.0, 28.0):
        add_beveled_box(bm_b, uv_b, (cx + sx, cy - 10.5, 37.3), (22.0, 14.5, 0.65), uv_solar, bevel=0.08, rot_euler=(pitch, 0, 0))

    # --- 2) Freestanding 2.4 GHz Frequency & Flight-Log Shelter at (-212, +252) ---
    fx, fy = -212.0, 252.0
    add_beveled_box(bm_b, uv_b, (fx - 8.2, fy, 9.0), (1.05, 1.05, 18.0), uv_timber, bevel=0.08)
    add_beveled_box(bm_b, uv_b, (fx + 8.2, fy, 9.0), (1.05, 1.05, 18.0), uv_timber, bevel=0.08)
    add_beveled_box(bm_b, uv_b, (fx, fy, 12.2), (18.0, 1.1, 10.5), uv_steel, bevel=0.12)
    add_beveled_box(bm_b, uv_b, (fx, fy - 0.65, 12.2), (15.8, 0.35, 8.8), uv_freq)
    add_beveled_box(bm_b, uv_b, (fx, fy, 18.6), (21.0, 5.4, 0.9), uv_tile_roof, bevel=0.12, rot_euler=(0.24, 0, 0))

    # --- 3) Open RC Hangar (Flugzeughalle) at (+72, +302) with Steel Trusses & Skylights ---
    hx, hy = 72.0, 302.0
    add_beveled_box(bm_b, uv_b, (hx, hy, 0.8), (124.0, 82.0, 1.6), uv_plinth, bevel=0.22)
    add_beveled_box(bm_b, uv_b, (hx, hy + 39.8, 17.6), (122.0, 2.2, 32.0), uv_corrug, bevel=0.18)
    add_beveled_box(bm_b, uv_b, (hx - 59.8, hy, 17.6), (2.2, 80.0, 32.0), uv_corrug, bevel=0.18)
    add_beveled_box(bm_b, uv_b, (hx + 59.8, hy, 17.6), (2.2, 80.0, 32.0), uv_corrug, bevel=0.18)
    add_beveled_box(bm_b, uv_b, (hx, hy - 39.8, 30.1), (123.0, 2.4, 7.0), uv_corrug, bevel=0.16)
    add_beveled_box(bm_b, uv_b, (hx, hy - 41.5, 26.8), (126.0, 1.4, 1.2), uv_steel, bevel=0.12)
    add_beveled_box(bm_b, uv_b, (hx - 47.0, hy - 41.3, 14.1), (26.0, 1.2, 25.0), uv_slate, bevel=0.16)
    add_beveled_box(bm_b, uv_b, (hx + 47.0, hy - 41.3, 14.1), (26.0, 1.2, 25.0), uv_slate, bevel=0.16)
    # Interior steel portal columns + overhead steel roof tie-beams (visible through open hangar bay!)
    for sx in (-58.0, -20.0, 20.0, 58.0):
        add_beveled_box(bm_b, uv_b, (hx + sx, hy + 38.0, 17.2), (1.9, 1.9, 32.4), uv_steel, bevel=0.10)
        if abs(sx) > 40:
            add_beveled_box(bm_b, uv_b, (hx + sx, hy - 38.2, 17.2), (2.2, 2.2, 32.4), uv_steel, bevel=0.10)
        else:
            add_beveled_box(bm_b, uv_b, (hx + sx, hy, 32.8), (1.1, 76.0, 1.1), uv_steel, bevel=0.06)
    # Interior oak workbench + wall wing storage rack
    add_beveled_box(bm_b, uv_b, (hx - 24.0, hy + 33.5, 7.8), (46.0, 8.5, 0.8), uv_oak, bevel=0.10)
    for lx in (-44.0, -24.0, -4.0):
        add_beveled_box(bm_b, uv_b, (hx + lx, hy + 33.5, 4.6), (1.1, 7.4, 6.2), uv_steel)
    # Standing-seam slate roof + translucent skylights + gutters
    hpitch = math.radians(13)
    add_beveled_box(bm_b, uv_b, (hx, hy - 21.5, 39.8), (128.0, 47.0, 1.4), uv_slate, bevel=0.18, rot_euler=(hpitch, 0, 0))
    add_beveled_box(bm_b, uv_b, (hx, hy + 21.5, 39.8), (128.0, 47.0, 1.4), uv_slate, bevel=0.18, rot_euler=(-hpitch, 0, 0))
    add_beveled_box(bm_b, uv_b, (hx, hy, 45.4), (129.0, 2.6, 1.5), uv_steel, bevel=0.20)
    add_beveled_box(bm_b, uv_b, (hx, hy - 44.5, 34.0), (128.0, 1.3, 1.1), uv_steel, bevel=0.12)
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
    for tx in (-14.5, 14.5):
        add_beveled_box(bm_b, uv_b, (px0 + tx, py0, 6.6), (19.0, 6.8, 0.72), uv_oak, bevel=0.08)
        add_beveled_box(bm_b, uv_b, (px0 + tx, py0 - 6.0, 4.0), (19.0, 2.6, 0.62), uv_oak, bevel=0.08)
        add_beveled_box(bm_b, uv_b, (px0 + tx, py0 + 6.0, 4.0), (19.0, 2.6, 0.62), uv_oak, bevel=0.08)
        for lx in (-6.5, 6.5):
            add_beveled_box(bm_b, uv_b, (px0 + tx + lx, py0, 3.8), (1.1, 11.8, 4.8), uv_timber)

    # --- 5) 4 Human-Scale RC Setup Tables (Aufrüsttische) along by=+238 ---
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
        add_beveled_box(bm_b, uv_b, (bx - 6.8, by - 4.0, 4.4), (0.62, 0.62, 6.4), uv_steel)
        add_beveled_box(bm_b, uv_b, (bx + 6.8, by - 4.0, 4.4), (0.62, 0.62, 6.4), uv_steel)
        add_beveled_box(bm_b, uv_b, (bx, by - 4.0, 7.6), (14.2, 0.72, 0.62), uv_steel, bevel=0.08)

    # --- 7) Scenic Countryside Timber Hay Barn (Feldscheune) at far south-east pasture (+540, -430) ---
    add_country_barn(bm_b, uv_b, 540.0, -430.0, -14.0, uv_plinth, uv_timber, uv_tile_roof, uv_steel, door_uv=uv_door)

    objs.append(create_obj('Airfield_Buildings', bm_b, mat_bau, smooth=False))

    # ------------------------------------------------------------------
    # C) AAA Details: Windsack, Fahnenmast, DMFV-Schutzzaun mit Fangueberhang,
    #    Skulpturierte Piloten, geparkte 3D-RC-Flugzeuge, 4 geloftete PKW/Van,
    #    Holzzaun, Heuballen, Hochsitze, aerodynamische Pistenreiter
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
    uv_alu = det_uv(1, 2)
    uv_blue = det_uv(2, 2)
    uv_dark = det_uv(3, 2)
    uv_lamp = det_uv(0, 3)
    uv_wood_d = det_uv(1, 3)
    uv_cream = det_uv(3, 3)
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
    uv_straw = det_uv(0, 7)
    uv_rc_wing = det_uv(1, 7)
    uv_straw_cap = det_uv(2, 7)
    uv_barn_wood = det_uv(3, 7)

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
        add_cylinder(bm_d, uv_d, mid, 0.18, 0.18, ln, 12, uv_alu, rot_euler=rot)
    add_cylinder(bm_d, uv_d, (wx + 3.4, wy, 74.2), 0.45, 0.45, 6.8, 16, uv_alu, rot_euler=(0, math.pi / 2, 0))
    # Billowing 24-seg conical windsock pointing east (+X)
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

    # --- 2) Club Flagpole (64 u = 7.5 m) at (-195, +274) + Patio Sun Umbrella on Clubhouse Veranda ---
    flx, fly = -195.0, 274.0
    add_cylinder(bm_d, uv_d, (flx, fly, 0.9), 2.5, 2.1, 1.8, 24, uv_dark)
    add_cylinder(bm_d, uv_d, (flx, fly, 32.0), 0.78, 0.48, 62.2, 24, uv_white, cap_uv=uv_alu)
    add_cylinder(bm_d, uv_d, (flx, fly, 63.5), 1.05, 0.25, 1.6, 24, uv_hazard)
    add_beveled_box(bm_d, uv_d, (flx + 9.4, fly, 57.5), (18.0, 0.28, 9.0), uv_flag)
    # Patio sun umbrella over veranda cafe table at (-85, 269.5)
    ux, uy = -85.0, 269.5
    add_cylinder(bm_d, uv_d, (ux, uy, 12.2), 0.35, 0.35, 18.0, 16, uv_alu)
    add_cylinder(bm_d, uv_d, (ux, uy, 21.8), 11.2, 0.6, 3.8, 24, uv_cream)
    # Anemometer mast on flight-director deck
    add_cylinder(bm_d, uv_d, (-199.0, 271.0, 28.0), 0.32, 0.22, 16.0, 16, uv_alu)
    add_beveled_box(bm_d, uv_d, (-199.0, 271.0, 35.8), (4.2, 0.22, 0.22), uv_alu)

    # --- 3) Authentic German DMFV Pilot Safety Catch-Fence (slender posts + 30-deg overhang + fine wire mesh!) ---
    xs_f = list(np.linspace(-225.0, 125.0, 15))
    for px in xs_f:
        # Slender galvanized tubular steel post (24-seg? 16-seg vertical + angled top arm!)
        add_cylinder(bm_d, uv_d, (float(px), 214.0, 11.5), 0.52, 0.48, 23.0, 12, uv_alu)
        # Angled 30-degree safety catch-overhang leaning toward runway (-Y)
        add_cylinder(bm_d, uv_d, (float(px), 211.9, 25.0), 0.44, 0.40, 5.2, 12, uv_alu, rot_euler=(math.radians(34), 0.0, 0.0))
    for i in range(len(xs_f) - 1):
        if i == len(xs_f) - 2:
            continue  # walkway open east toward helipad
        xa, xb = float(xs_f[i]), float(xs_f[i + 1])
        xm = (xa + xb) / 2
        w_p = xb - xa - 0.5
        add_beveled_box(bm_d, uv_d, (xm, 214.0, 22.8), (w_p, 0.42, 0.42), uv_alu)
        add_beveled_box(bm_d, uv_d, (xm, 209.9, 27.1), (w_p, 0.38, 0.38), uv_alu)
        add_beveled_box(bm_d, uv_d, (xm, 214.0, 1.8), (w_p, 0.42, 0.42), uv_alu)
        # Ultra-fine see-through wire mesh bays (3 square-aspect panels per bay + angled overhang!)
        for q_i in range(3):
            qa = xa + 0.35 + (xb - xa - 0.7) * (q_i / 3.0)
            qb = xa + 0.35 + (xb - xa - 0.7) * ((q_i + 1) / 3.0)
            fv = [
                bm_d.verts.new((qa, 214.0, 2.0)),
                bm_d.verts.new((qb, 214.0, 2.0)),
                bm_d.verts.new((qb, 214.0, 22.7)),
                bm_d.verts.new((qa, 214.0, 22.7)),
            ]
            ff = bm_d.faces.new(fv)
            for l, uv in zip(ff.loops, [(uv_mesh[0], uv_mesh[1]), (uv_mesh[2], uv_mesh[1]), (uv_mesh[2], uv_mesh[3]), (uv_mesh[0], uv_mesh[3])]):
                l[uv_d].uv = uv
            fo = bm_d.faces.new([
                bm_d.verts.new((qa, 214.0, 22.7)),
                bm_d.verts.new((qb, 214.0, 22.7)),
                bm_d.verts.new((qb, 209.9, 27.1)),
                bm_d.verts.new((qa, 209.9, 27.1)),
            ])
            for l, uv in zip(fo.loops, [(uv_mesh[0], uv_mesh[1]), (uv_mesh[2], uv_mesh[1]), (uv_mesh[2], uv_mesh[3]), (uv_mesh[0], uv_mesh[3])]):
                l[uv_d].uv = uv

    # --- 4) Sculpted Anatomically Tapered RC Pilots ---
    add_rc_pilot(bm_d, uv_d, -175.0, 204.5, 1.8, uv_orange, uv_jeans, uv_skin, uv_dark, uv_tx, uv_alu, yaw_deg=8.0)
    add_rc_pilot(bm_d, uv_d, -55.0, 204.5, 1.8, uv_polo_green, uv_khaki, uv_skin, uv_blue, uv_tx, uv_alu, yaw_deg=-6.0)

    # --- 5) Aerodynamic Triangular Fiberglass Runway Edge Markers (Pistenreiter, 10 per side) ---
    for idx_m, mx in enumerate(np.linspace(-400.0, 400.0, 10)):
        for side_y in (-56.5, 56.5):
            if side_y > 0 and abs(float(mx)) < 38.0:
                continue
            col_uv = uv_red if (idx_m % 2 == 0) else uv_white
            # Clean gable-prism fiberglass airfield marker (6.8 x 2.6 x 2.6 u)
            xm = float(mx)
            hl, hw, hh = 3.4, 1.45, 2.35
            v0 = bm_d.verts.new((xm - hl, side_y - hw, 0.2))
            v1 = bm_d.verts.new((xm + hl, side_y - hw, 0.2))
            v2 = bm_d.verts.new((xm + hl, side_y + hw, 0.2))
            v3 = bm_d.verts.new((xm - hl, side_y + hw, 0.2))
            vt0 = bm_d.verts.new((xm - hl * 0.92, side_y, 0.2 + hh))
            vt1 = bm_d.verts.new((xm + hl * 0.92, side_y, 0.2 + hh))
            for fv in ((v0, v1, vt1, vt0), (v2, v3, vt0, vt1), (v3, v0, vt0), (v1, v2, vt1)):
                f = bm_d.faces.new(fv)
                _set_face_uv_rect(f, uv_d, *col_uv)

    # --- 6) Helipad Corner Bollards & Beacons + Apron Safety Bollards ---
    for ang_d in (45, 135, 225, 315):
        ar = math.radians(ang_d)
        lx = 195.0 + math.cos(ar) * 34.8
        ly = 152.0 + math.sin(ar) * 34.8
        add_cylinder(bm_d, uv_d, (lx, ly, 2.5), 1.05, 0.92, 5.0, 24, uv_hazard, cap_uv=uv_dark)
        add_cylinder(bm_d, uv_d, (lx, ly, 5.4), 0.78, 0.78, 0.95, 24, uv_lamp)
    for bx in (-240.0, -140.0, -45.0, 45.0, 140.0):
        add_cylinder(bm_d, uv_d, (bx, 103.5, 2.4), 0.95, 0.84, 4.8, 24, uv_hazard, cap_uv=uv_dark)

    # --- 7) Setup Table Props + Parked 3D Scale RC Airplanes on Setup Tables & Inside Hangar! ---
    for ti, tx in enumerate(table_xs):
        ty = 238.0
        add_beveled_box(bm_d, uv_d, (tx - 7.8, ty + 0.8, 9.48), (5.0, 3.0, 2.5), uv_toolbox, bevel=0.16)
        add_beveled_box(bm_d, uv_d, (tx + 3.8, ty, 9.28), (1.3, 4.4, 2.1), uv_blue, bevel=0.14)
        add_beveled_box(bm_d, uv_d, (tx + 8.0, ty, 9.28), (1.3, 4.4, 2.1), uv_blue, bevel=0.14)
        if ti in (1, 3):
            # Parked 3D Scale RC Model Aircraft resting on table V-cradles!
            add_parked_rc_plane(bm_d, uv_d, tx + 5.8, ty, 8.35, 14.0 if ti == 1 else -18.0,
                                uv_rc_wing if ti == 1 else uv_red, uv_white, uv_glass, uv_dark, uv_alu, scale=0.82)
    # Parked 3D Scale RC Trainer Airplane inside the open RC Hangar!
    add_parked_rc_plane(bm_d, uv_d, 86.0, 298.0, 1.65, -24.0, uv_rc_wing, uv_white, uv_glass, uv_dark, uv_alu, scale=1.35)
    add_parked_rc_plane(bm_d, uv_d, 48.0, 335.5, 8.25, 82.0, uv_blue, uv_white, uv_glass, uv_dark, uv_alu, scale=0.85)

    # --- 8) Parking lot vehicles: rendered natively at runtime as 5 real full-PBR Speed Dreams cars (VF.parkAutos in 60d-virtuell.js)! ---
    # (No primitive Blender placeholder cars here — real Speed Dreams models spirit300, boxer96, cavallo360, nsx, lynx220 park at the wheel stops!)

    # --- 9) Parking Wheel Stops + Rustic Wooden Post-and-Rail Perimeter Fence (NO Lego green cubes!) ---
    for sx in range(-240, 241, 48):
        add_beveled_box(bm_d, uv_d, (float(sx), 436.0, 0.72), (17.5, 1.8, 1.4), uv_wood_d, bevel=0.16)
    # Rustic timber fence along north edge of parking lot & curving along the access lane
    add_wooden_fence_run(bm_d, uv_d, [
        (-295.0, 365.0), (-295.0, 452.0), (-150.0, 452.0), (0.0, 452.0),
        (150.0, 452.0), (295.0, 452.0), (410.0, 444.0), (520.0, 464.0),
    ], uv_wood_d, h_post=9.4)
    # Short rustic paddock fence flanking the south-east barn meadow
    add_wooden_fence_run(bm_d, uv_d, [
        (420.0, -395.0), (490.0, -408.0),
    ], uv_wood_d, h_post=9.0)

    # --- 10) Countryside Rolled Golden Hay Bales & Forest-Edge Observation Stands (Hochsitz) ---
    # South-west pasture hay bale cluster (well south of runway approach!)
    for (hx, hy, hyaw) in (
        (-420.0, -375.0, 18.0), (-396.0, -392.0, -35.0), (-438.0, -406.0, 62.0),
        (-365.0, -415.0, 12.0), (-340.0, -388.0, -48.0),
        # Stacked bales right next to the south-east Feldscheune
        (482.0, -432.0, 12.0), (470.0, -450.0, -20.0), (596.0, -418.0, 32.0),
        # Far north-east meadow hay bales
        (560.0, 315.0, 22.0), (585.0, 334.0, -18.0), (542.0, 342.0, 55.0),
    ):
        add_hay_bale(bm_d, uv_d, hx, hy, hyaw, uv_straw, cap_uv=uv_straw_cap)

    # Two authentic German forest-edge wooden Hochsitz towers (strictly outside approach corridors!)
    add_hochsitz(bm_d, uv_d, -565.0, -495.0, 35.0, uv_wood_d, uv_barn_wood, uv_red)
    add_hochsitz(bm_d, uv_d,  695.0,  425.0, -142.0, uv_wood_d, uv_barn_wood, uv_red)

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
        if mat and mat.node_tree:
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
# img/strecken/flugplatz.json (Platzrunde + ~2.400 organische Baeume & Buesche!)
# ---------------------------------------------------------------------------
def build_track_json():
    # South right-hand traffic pattern (OmegaSim coords: x=east, z=south=-blender_y)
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

    # Organic, lush multi-layer German countryside woodland + forest-edge bushes (art=6 when h < 75u)
    # Coordinates in OmegaSim space: X = east (+bx), Z = south (-by)!
    # So parking/clubhouse are at Z = -450..-100, runway at Z = 0, south meadow at Z > 0, barn at (+540, +430).
    rng = random.Random(202638)
    CELL = 90.0
    grid = {}
    baeume = []

    # Curved access lane points in OmegaSim (X, Z=-by) to keep lane clear of trees
    lane_oz = [
        (285.0, -405.0), (365.0, -405.0), (455.0, -412.0), (545.0, -434.0),
        (635.0, -476.0), (720.0, -535.0), (805.0, -610.0), (890.0, -700.0),
    ]

    def dist_to_lane(x, z):
        best = 1e9
        for (ax, az), (bx, bz) in zip(lane_oz[:-1], lane_oz[1:]):
            dx, dz = bx - ax, bz - az
            l2 = dx * dx + dz * dz + 1e-9
            t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / l2))
            d = math.hypot(x - (ax + dx * t), z - (az + dz * t))
            if d < best:
                best = d
        return best

    def smooth_noise(x, z):
        # Multi-frequency organic woodland clustering field (creates natural clearings, hedgerows & groves)
        v = (
            math.sin(x * 0.0021 + z * 0.0014 + 0.7) * 0.45
            + math.cos(x * 0.0013 - z * 0.0024 + 1.9) * 0.35
            + math.sin((x + z) * 0.0042 + 2.4) * 0.20
        )
        return 0.5 + 0.5 * v

    def is_clear_zone(x, z, is_bush=False):
        # 1. Central airfield clearing (runway, apron, helipad, clubhouse, hangar, parking, barn, hay bales)
        pad = 0.0 if is_bush else 28.0
        if -610 - pad <= x <= 635 + pad and -464 - pad <= z <= 505 + pad:
            return True
        # 2. Safe runway 09/27 approach & departure funnels (|z| opens smoothly along runway centerline!)
        if abs(x) < 1580:
            funnel_z = 275.0 + 0.13 * max(0.0, abs(x) - 620.0)
            if abs(z) < funnel_z:
                return True
        # 3. Keep curved gravel access lane clear of trunks/foliage
        if dist_to_lane(x, z) < (46.0 if is_bush else 62.0):
            return True
        # 4. Keep Hochsitz observation stands & hay bales unobstructed
        for (ox, oz, rad) in ((540.0, 430.0, 82.0), (-565.0, 495.0, 38.0), (695.0, -425.0, 38.0)):
            if math.hypot(x - ox, z - oz) < rad:
                return True
        return False

    def try_add(bx, bz, h, min_sep):
        if abs(bx) > 3350 or abs(bz) > 3350:
            return False
        if is_clear_zone(bx, bz, is_bush=(h < 75.0)):
            return False
        cx, cz = int(math.floor(bx / CELL)), int(math.floor(bz / CELL))
        for ox in range(-2, 3):
            for oz in range(-2, 3):
                for (tx, tz, th) in grid.get((cx + ox, cz + oz), ()):
                    req = min_sep if ((h < 75.0) == (th < 75.0)) else min_sep * 0.65
                    if (bx - tx) ** 2 + (bz - tz) ** 2 < req * req:
                        return False
        item = (round(bx, 1), round(bz, 1), round(h, 1))
        grid.setdefault((cx, cz), []).append(item)
        baeume.append([item[0], item[1], item[2]])
        return True

    # A) Lush natural hedgerow bushes right behind the rustic parking lot timber fence (replaces Lego green blocks!)
    for gx in np.linspace(-305.0, 315.0, 22):
        try_add(float(gx) + rng.uniform(-7, 7), -474.0 + rng.uniform(-10, 4), rng.uniform(34.0, 56.0), 26.0)
    for gx in np.linspace(-280.0, 280.0, 14):
        try_add(float(gx) + rng.uniform(-10, 10), -500.0 + rng.uniform(-10, 10), rng.uniform(44.0, 68.0), 34.0)

    # B) Inner scenic woodland skirt (500..1250 u): organic forest border framing north, south & outer flanks
    for _ in range(1800):
        ang = rng.uniform(0.0, 2.0 * math.pi)
        rad = rng.uniform(500.0, 1280.0)
        bx = math.cos(ang) * rad * 1.18
        bz = math.sin(ang) * rad
        if smooth_noise(bx, bz) < 0.28 and rad < 980.0:
            continue
        # Forest-edge undergrowth bush on front edge, tall trees slightly behind
        if rad < 760.0 and rng.random() < 0.34:
            try_add(bx, bz, rng.uniform(34.0, 64.0), 42.0)
        else:
            try_add(bx, bz, rng.uniform(118.0, 205.0), 74.0)

    # C) Mid countryside woodland belts & natural copses (1150..2150 u)
    for _ in range(3600):
        ang = rng.uniform(0.0, 2.0 * math.pi)
        rad = rng.uniform(1060.0, 2220.0)
        bx = math.cos(ang) * rad * 1.16
        bz = math.sin(ang) * rad
        sn = smooth_noise(bx, bz)
        if sn < 0.21:
            continue  # leave occasional sun-dappled meadow pockets between forest groves
        if rng.random() < 0.20:
            try_add(bx, bz, rng.uniform(38.0, 68.0), 54.0)
        else:
            try_add(bx, bz, rng.uniform(125.0, 226.0), 86.0)

    # D) Deep outer forest ring (2050..3250 u) wrapping 360 degrees seamlessly into the wooded horizon hills!
    for _ in range(4400):
        ang = rng.uniform(0.0, 2.0 * math.pi)
        rad = rng.uniform(1980.0, 3220.0)
        bx = math.cos(ang) * rad * 1.06
        bz = math.sin(ang) * rad
        if rng.random() < 0.12:
            try_add(bx, bz, rng.uniform(44.0, 70.0), 74.0)
        else:
            try_add(bx, bz, rng.uniform(140.0, 244.0), 104.0)

    # Sort trees closest-to-airfield first so even lower-end devices always keep the inner scenic forest intact!
    baeume.sort(key=lambda b: b[0] * b[0] + b[1] * b[1])
    n_bush = sum(1 for b in baeume if b[2] < 75.0)
    n_tall = len(baeume) - n_bush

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
    print(f'[flugplatz] JSON OK: {len(pts)} pts, {len(baeume)} baeume ({n_tall} trees + {n_bush} bushes) -> {OUT_JSON}')


# ---------------------------------------------------------------------------
# Cycles-GPU-Kontrollrender (2x2 Proof-Sheet per AGENTS.md)
# ---------------------------------------------------------------------------
def render_proof_sheet(out_png):
    scene = bpy.context.scene
    if cycles_utils is not None:
        dev = cycles_utils.setup_cycles(scene, samples=40, use_denoise=True, prefer_gpu=True)
        print(f'[flugplatz] Cycles device: {dev}')
    else:
        scene.render.engine = 'CYCLES'
        scene.cycles.device = 'CPU'
        scene.cycles.samples = 24
        scene.cycles.use_denoising = True
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.image_settings.file_format = 'PNG'

    bpy.ops.mesh.primitive_plane_add(size=4000, location=(0, 0, -0.05))
    grass_obj = bpy.context.active_object
    mg = bpy.data.materials.new('PreviewGrass')
    if not mg.node_tree:
        mg.use_nodes = True
    mg.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.14, 0.27, 0.08, 1.0)
    mg.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.92
    grass_obj.data.materials.append(mg)

    world = bpy.data.worlds.new('Sky')
    scene.world = world
    if not world.node_tree:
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
    cam_data.clip_end = 6000.0
    cam = bpy.data.objects.new('Cam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def aim(loc, target, lens=28):
        cam.location = Vector(loc)
        cam_data.lens = lens
        d = Vector(target) - Vector(loc)
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

    views = [
        ((-360, -290, 210), (15, 195, 10), 24, 'Overview: Runway, Apron, Helipad, Club, Barn'),
        ((-125, 155, 22), (-105, 250, 12), 30, 'Close-up: DMFV Fence, Pilots, RC Planes, Clubhouse'),
        ((155, 480, 52), (-30, 395, 10), 28, 'Close-up: Parking Lot, Wheel Stops & Timber Fence'),
        ((430, -340, 44), (540, -430, 16), 30, 'Close-up: Countryside Hay Barn & Rolled Hay Bales'),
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
