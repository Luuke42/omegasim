#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA / Film-Reference Blender 5.3 generator for the classic High-Wing Balsa/Oracover
RC Trainer airplane ('RC Flugzeug', img/autos/rcflug/) in OmegaSim.

Replaces the old flat-shaded wedge mesh with an authentic club RC trainer model:
  - Rounded-box balsa/Oracover fuselage with fiberglass engine cowl & cooling intake
  - Exposed side-mounted finned CNC aluminum 2-stroke glow engine + glow plug + tuned pipe muffler
  - High-lift Clark-Y cambered high wing (4.5 deg dihedral) with balsa rib relief, rubber bands & struts
  - Classic stepped Cessna/Taxi/FunCub cabin glazing with painted pillars
  - Carved 2-blade mahogany/beechwood RC propeller with yellow safety tips & anodized red spinner
  - Bent brushed-aluminum main landing gear bow, chunky balloon tires, 5-spoke white nylon hubs & wire tailwheel

Preserves the exact 19-part OmegaSim contract (zero rolle='glas'/'rotordisk' parts,
exact hinge coordinates and z<=hinge bounds for v1.7.132, v1.8.13, v1.8.70 & Modellflugplatz).

Usage:
  blender --background --python tools/blender_rcflug.py -- [artifact_dir]
"""
import json
import math
import os
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import cycles_utils
import vorschau_bilder

OUT_DIR = os.path.join(REPO, "img", "autos", "rcflug")
ARTIFACT_DIR = None
if "--" in sys.argv:
    _args = sys.argv[sys.argv.index("--") + 1:]
    if _args:
        ARTIFACT_DIR = _args[0]

# Exact flight envelope / landing gear / selftest contract (app meters: +x left, +y up, +z front)
SPAN = 9.68
HALF_SPAN = SPAN * 0.5            # 4.84 m
PROP_HUB = (0.0, 0.22, 3.16)
PROP_R = 1.25
MAIN_NABE = (1.10, -1.20, 1.02)
MAIN_R = 0.38
MAIN_B = 0.24
TAIL_NABE = (0.0, -0.12, -4.15)
TAIL_R = 0.15
TAIL_B = 0.11

# Wing planform (Clark-Y high wing with 4.5 deg dihedral)
WING_Y_ROOT = 0.72
DIHEDRAL_TAN = math.tan(math.radians(3.9))  # 0.72 -> 1.05 at x=4.84
WING_Z_LE = 1.42
WING_Z_TE = -0.38
AIL_X0, AIL_X1 = 1.65, 4.68
AIL_Z_HINGE = 0.10


def wing_y(x_abs):
    return WING_Y_ROOT + x_abs * DIHEDRAL_TAN


def to_bl(p):
    """App (ax, ay, az) -> Blender (bx, by, bz) = (-ax, az, ay)."""
    return Vector((-float(p[0]), float(p[2]), float(p[1])))


def _load_font(size, bold=True):
    cands = (
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\calibrib.ttf",
    )
    for fp in cands:
        if os.path.isfile(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _noise(h, w, seed=42, amp=0.03, blur=0.0):
    rng = np.random.default_rng(seed)
    a = rng.normal(0.0, amp, (h, w)).astype(np.float32)
    if blur > 0:
        im = Image.fromarray(np.clip(a * 255.0 + 128.0, 0, 255).astype(np.uint8), mode="L")
        im = im.filter(ImageFilter.GaussianBlur(blur))
        a = (np.asarray(im, dtype=np.float32) - 128.0) / 255.0
    return a


def _height_to_normal(height, strength=2.6):
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv_l * 0.5 + 0.5, ny * inv_l * 0.5 + 0.5, nz * inv_l * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------------------
# Procedural PBR Textures (saved as compact runtime WebP + Cycles PNGs)
# ---------------------------------------------------------------------------

def generate_textures(tex_dir):
    os.makedirs(OUT_DIR, exist_ok=True)
    paths = {}

    def save_set(key, webp_name, alb_im, nrm_arr=None, rgh_arr=None, met_arr=None):
        alb_im.save(os.path.join(OUT_DIR, webp_name), "WEBP", quality=90, method=6)
        alb_png = f"{key}_alb.png"
        alb_im.save(os.path.join(tex_dir, alb_png))
        nrm_png = rgh_png = met_png = None
        if nrm_arr is not None:
            nrm_png = f"{key}_nrm.png"
            Image.fromarray(nrm_arr, "RGB").save(os.path.join(tex_dir, nrm_png))
        if rgh_arr is not None:
            rgh_png = f"{key}_rgh.png"
            Image.fromarray(np.clip(rgh_arr * 255.0, 0, 255).astype(np.uint8), "L").save(os.path.join(tex_dir, rgh_png))
        if met_arr is not None:
            met_png = f"{key}_met.png"
            Image.fromarray(np.clip(met_arr * 255.0, 0, 255).astype(np.uint8), "L").save(os.path.join(tex_dir, met_png))
        paths[key] = (webp_name, alb_png, nrm_png, rgh_png, met_png)

    # 1) rcflug_rumpf.webp (1024x1024)
    #    y 0..512   (v_bl 0.50..1.00): Fuselage side livery (u along z: -4.8..+3.25)
    #    y 512..768 (v_bl 0.25..0.50): Vertical fin & rudder (u along z: -5.12..-3.25)
    #    y 768..1024 (v_bl 0.00..0.25): 4 swatches [0] CNC aluminum, [1] dark black rubber/grille,
    #                                             [2] crimson red gloss, [3] white Oracover
    S = 1024
    alb = np.full((S, S, 3), 240.0, dtype=np.float32)
    hgt = np.zeros((S, S), dtype=np.float32)
    rgh = np.full((S, S), 0.24, dtype=np.float32)
    met = np.zeros((S, S), dtype=np.float32)

    # Subtle Oracover warm cream-white gloss + micro noise
    wn = _noise(S, S, 11, amp=0.015, blur=1.5)
    alb[:, :, 0] = 242.0 + wn * 110.0
    alb[:, :, 1] = 240.0 + wn * 110.0
    alb[:, :, 2] = 234.0 + wn * 105.0

    # Fuselage nose red fiberglass cowling (z > 1.98 -> u > (1.98+4.8)/8.05 = 0.842)
    im_r = Image.fromarray(np.clip(alb, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im_r)
    red = (196, 30, 32)
    red_dark = (150, 20, 24)
    navy = (20, 44, 96)
    gold = (224, 178, 42)
    white = (242, 240, 234)
    charcoal = (32, 35, 40)

    # Fuselage bands:
    #   y 0..256:   RIGHT side (-X in App, u: 0 tail -> 1 nose, D-OMGA reads left->right)
    #   y 256..512: LEFT side  (+X in App, u: 0 nose -> 1 tail, D-OMGA reads left->right)
    #   y 512..768: Vertical fin & rudder (clean bold tricolor stripes, no mirrored text)
    #   y 768..1024: Swatches [0] CNC alu, [1] black grille/rubber, [2] crimson, [3] white
    def draw_fuse_side(y0, flip_x):
        y1 = y0 + 256
        ym = y0 + 128
        side_im = Image.new("RGB", (S, 256), white)
        sd = ImageDraw.Draw(side_im)
        # Subtle micro noise
        sd.rectangle([856, 0, 1024, 256], fill=red)
        sd.polygon([(856, 0), (866, 0), (842, 256), (832, 256)], fill=navy)
        sd.rectangle([990, 145, 1024, 208], fill=(24, 24, 28))
        # Classic RC trainer sweeping cheatlines
        sd.polygon([(0, 129), (868, 112), (868, 138), (0, 143)], fill=red)
        sd.polygon([(0, 143), (868, 138), (868, 144), (0, 148)], fill=white)
        sd.polygon([(0, 148), (868, 144), (868, 164), (0, 158)], fill=navy)
        sd.polygon([(0, 124), (868, 106), (868, 110), (0, 127)], fill=gold)
        sd.rectangle([0, 218, 862, 256], fill=navy)
        sd.rectangle([0, 212, 862, 218], fill=red)
        sd.line([(856, 0), (856, 256)], fill=(96, 20, 24), width=3)
        for ry in range(18, 246, 22):
            sd.ellipse([866, ry - 2, 872, ry + 2], fill=(120, 22, 24))
        sd.rectangle([42, 114, 160, 119], fill=(80, 86, 94))
        # Roundel
        sd.ellipse([696, 48, 760, 112], fill=red, outline=navy, width=4)
        sd.ellipse([712, 64, 744, 96], fill=white)
        sd.text((719, 68), "Ω", font=_load_font(24, True), fill=navy)
        if flip_x:
            side_im = side_im.transpose(Image.FLIP_LEFT_RIGHT)
            sd = ImageDraw.Draw(side_im)
            # Draw registration left-to-right on aft side (well below dorsal spine & above cheatline)
            sd.text((575, 62), "D-OMGA", font=_load_font(38, True), fill=navy)
        else:
            sd.text((255, 62), "D-OMGA", font=_load_font(38, True), fill=navy)
        im_r.paste(side_im, (0, y0))

    draw_fuse_side(0, flip_x=False)
    draw_fuse_side(256, flip_x=True)

    # Vertical tail & rudder band (y: 512..768) — crisp symmetric club stripes (zero mirrored text!)
    dr.rectangle([0, 512, 1024, 768], fill=white)
    dr.polygon([(620, 512), (1024, 512), (1024, 768), (380, 768)], fill=red)
    dr.polygon([(380, 768), (620, 512), (656, 512), (424, 768)], fill=white)
    dr.polygon([(330, 768), (570, 512), (618, 512), (378, 768)], fill=navy)
    dr.rectangle([0, 512, 1024, 548], fill=red)
    dr.rectangle([0, 548, 1024, 566], fill=navy)
    dr.rectangle([0, 628, 330, 648], fill=navy)
    dr.rectangle([0, 648, 330, 668], fill=red)
    dr.rectangle([0, 668, 330, 678], fill=gold)
    dr.line([(316, 512), (316, 768)], fill=(150, 152, 158), width=3)

    # Bottom swatches (y: 768..1024)
    # [0] CNC brushed aluminum (glow engine & muffler)
    cn = _noise(256, 256, 21, amp=0.025)
    c_arr = np.zeros((256, 256, 3), dtype=np.float32)
    ribs = np.sin(np.linspace(0, 26 * math.pi, 256, dtype=np.float32))[:, None] * 18.0
    for ch, tint in enumerate((0.97, 0.99, 1.03)):
        c_arr[:, :, ch] = (198.0 + ribs + cn * 140.0) * tint
    im_r.paste(Image.fromarray(np.clip(c_arr, 0, 255).astype(np.uint8)), (0, 768))
    met[768:1024, 0:256] = 0.88
    rgh[768:1024, 0:256] = 0.28
    # [1] Matte charcoal / black rubber bands / grille
    dr.rectangle([256, 768, 512, 1024], fill=(32, 34, 38))
    for gy in range(780, 1020, 16):
        dr.line([(264, gy), (504, gy)], fill=(16, 18, 20), width=5)
    rgh[768:1024, 256:512] = 0.72
    # [2] Crimson red gloss
    dr.rectangle([512, 768, 768, 1024], fill=red)
    rgh[768:1024, 512:768] = 0.20
    # [3] Crisp white Oracover
    dr.rectangle([768, 768, 1024, 1024], fill=white)
    rgh[768:1024, 768:1024] = 0.22

    # Height map for subtle panel groove at cowl line + fin ribs
    hgt[:, 854:859] = -0.7
    for k in range(1, 5):
        ry = 512 + k * 52
        hgt[ry - 1:ry + 1, :] = 0.25
    save_set("rumpf", "rcflug_rumpf.webp", im_r, _height_to_normal(hgt, 2.2), rgh, met)

    # 2) rcflug_fluegel.webp (1024x1024, 3 bands so BOTH upper wings read D-OMGA left->right!)
    #    Band 1 (y   0..340, v_bl 0.668..1.000): RIGHT wing upper (root left -> tip right)
    #    Band 2 (y 340..680, v_bl 0.336..0.668): LEFT  wing upper (tip left -> root right, mirrored stripes, unmirrored text!)
    #    Band 3 (y 680..1024, v_bl 0.000..0.336): LOWER wing & stab orientation blocks
    im_w = Image.new("RGB", (S, S), white)
    hw = np.zeros((S, S), dtype=np.float32)
    rw = np.full((S, S), 0.23, dtype=np.float32)

    bh = 340
    band_r = Image.new("RGB", (S, bh), white)
    dr_r = ImageDraw.Draw(band_r)
    # Bold red leading edge spar strip
    dr_r.rectangle([0, 0, 1024, 78], fill=red)
    dr_r.rectangle([0, 78, 1024, 89], fill=navy)
    dr_r.rectangle([0, 89, 1024, 97], fill=gold)
    # Bold crimson wingtip & diagonal club stripes
    dr_r.rectangle([865, 0, 1024, bh], fill=red)
    dr_r.polygon([(660, 0), (775, 0), (650, bh), (535, bh)], fill=navy)
    dr_r.polygon([(788, 0), (855, 0), (735, bh), (668, bh)], fill=red)
    dr_r.polygon([(518, 0), (530, 0), (408, bh), (396, bh)], fill=gold)
    dr_r.line([(0, 245), (1024, 245)], fill=(182, 184, 188), width=3)

    # Band 2 starts as horizontally mirrored copy of stripe pattern (tip on left!)
    band_l = band_r.transpose(Image.FLIP_LEFT_RIGHT)
    dr_l = ImageDraw.Draw(band_l)

    f_wing = _load_font(62, True)
    # Draw unmirrored D-OMGA cleanly left-to-right on BOTH upper wings
    dr_r.text((108, 148), "D-OMGA", font=f_wing, fill=navy)
    dr_l.text((642, 148), "D-OMGA", font=f_wing, fill=navy)
    im_w.paste(band_r, (0, 0))
    im_w.paste(band_l, (0, bh))

    # Band 3: y 680..1024 (bold high-visibility trainer underside orientation blocks, no text!)
    dw = ImageDraw.Draw(im_w)
    dw.rectangle([0, 680, 1024, 1024], fill=white)
    for bx0 in (0, 290, 580, 860):
        dw.rectangle([bx0, 680, min(1024, bx0 + 150), 1024], fill=navy)
    dw.rectangle([865, 680, 1024, 1024], fill=red)
    dw.rectangle([0, 680, 1024, 738], fill=red)
    dw.line([(0, 926), (1024, 926)], fill=(160, 165, 174), width=3)

    # Subtle authentic balsa rib scallop lines (classic translucent Oracover over built-up wing!)
    w_arr = np.asarray(im_w, dtype=np.float32)
    for rx in range(28, 990, 48):
        x0, x1 = max(0, rx - 3), min(S, rx + 4)
        hw[:, x0:x1] += 0.42
        w_arr[:, rx - 1:rx + 2, :] *= 0.96
    # Subtle rib dip between ribs
    xs_grid = (np.arange(S, dtype=np.float32) % 48.0) / 48.0
    dip = np.sin(xs_grid * math.pi) * 0.16
    hw += dip[None, :]
    w_arr -= dip[None, :, None] * 14.0
    im_w = Image.fromarray(np.clip(w_arr, 0, 255).astype(np.uint8), "RGB")
    save_set("fluegel", "rcflug_fluegel.webp", im_w, _height_to_normal(hw, 2.0), rw, np.zeros((S, S), dtype=np.float32))

    # 3) rcflug_kabine.webp (512x512)
    #    Left half (x 0..256): Glossy tinted cabin glass with sky reflection & interior dash silhouette
    #    Right half (x 256..512): Crisp white/crimson painted window pillar frame
    K = 512
    im_k = Image.new("RGB", (K, K), (242, 240, 234))
    dk = ImageDraw.Draw(im_k)
    rk = np.full((K, K), 0.12, dtype=np.float32)
    mk = np.full((K, K), 0.08, dtype=np.float32)

    # Glass base gradient (deep blue-smoke tint)
    g_arr = np.zeros((K, 256, 3), dtype=np.float32)
    gy = np.linspace(0.0, 1.0, K, dtype=np.float32)[:, None]
    gx = np.linspace(0.0, 1.0, 256, dtype=np.float32)[None, :]
    g_arr[:, :, 0] = 28.0 + 38.0 * (1.0 - gy)
    g_arr[:, :, 1] = 44.0 + 62.0 * (1.0 - gy)
    g_arr[:, :, 2] = 66.0 + 92.0 * (1.0 - gy)
    # Crisp sky reflection diagonal band
    band = np.exp(-(((gx * 0.9 + gy * 0.65) - 0.52) / 0.14) ** 2)
    g_arr[:, :, 0] += band * 76.0
    g_arr[:, :, 1] += band * 96.0
    g_arr[:, :, 2] += band * 116.0
    # Warm lower dashboard / pilot seat hint
    dash = np.clip((gy - 0.72) / 0.28, 0.0, 1.0)
    g_arr[:, :, 0] = g_arr[:, :, 0] * (1.0 - 0.45 * dash) + 46.0 * dash
    g_arr[:, :, 1] = g_arr[:, :, 1] * (1.0 - 0.45 * dash) + 40.0 * dash
    g_arr[:, :, 2] = g_arr[:, :, 2] * (1.0 - 0.45 * dash) + 34.0 * dash
    im_k.paste(Image.fromarray(np.clip(g_arr, 0, 255).astype(np.uint8), "RGB"), (0, 0))
    # Rubber window gasket frame inside glass half
    dk.rectangle([0, 0, 255, 511], outline=(26, 28, 32), width=12)
    rk[:, 0:256] = 0.08
    mk[:, 0:256] = 0.12
    # Right half: white cabin pillars & trim + lower crimson strip
    dk.rectangle([256, 0, 512, 420], fill=white)
    dk.rectangle([256, 420, 512, 512], fill=red)
    rk[:, 256:512] = 0.22
    mk[:, 256:512] = 0.0
    save_set("kabine", "rcflug_kabine.webp", im_k, None, rk, mk)

    # 4) rcflug_metall.webp (512x512, 2x2 tiles of 256x256)
    #    [0,0] Crimson anodized aluminum (Spinner cone)
    #    [1,0] Brushed silver aluminum (Landing gear bow, backplate, axles, prop nut)
    #    [0,1] Carved mahogany/beechwood RC propeller blade with yellow safety tips (u: 0 hub -> 1 tip)
    #    [1,1] Dark gunmetal / nylon wheel collars & control horns
    M = 512
    im_m = Image.new("RGB", (M, M), (180, 184, 190))
    dm = ImageDraw.Draw(im_m)
    rm = np.full((M, M), 0.25, dtype=np.float32)
    mm = np.full((M, M), 0.85, dtype=np.float32)

    # [0,0] Anodized crimson spinner
    sp_n = _noise(256, 256, 31, amp=0.018)
    sp_a = np.zeros((256, 256, 3), dtype=np.float32)
    sp_a[:, :, 0] = 204.0 + sp_n * 90.0
    sp_a[:, :, 1] = 28.0 + sp_n * 30.0
    sp_a[:, :, 2] = 32.0 + sp_n * 30.0
    im_m.paste(Image.fromarray(np.clip(sp_a, 0, 255).astype(np.uint8)), (0, 0))
    rm[0:256, 0:256] = 0.20
    mm[0:256, 0:256] = 0.78

    # [1,0] Brushed silver aluminum
    al_n = _noise(256, 256, 32, amp=0.025)
    streak = np.sin(np.linspace(0, 52 * math.pi, 256, dtype=np.float32))[None, :] * 9.0
    al_a = np.stack([(206.0 + streak + al_n * 110.0) * t for t in (0.98, 0.99, 1.02)], axis=-1)
    im_m.paste(Image.fromarray(np.clip(al_a, 0, 255).astype(np.uint8)), (256, 0))
    rm[0:256, 256:512] = 0.28
    mm[0:256, 256:512] = 0.92

    # [0,1] Carved laminated wood RC propeller (u=0 hub -> u=1 tip!)
    wd = np.zeros((256, 256, 3), dtype=np.float32)
    wn2 = _noise(256, 256, 33, amp=0.022)
    yy_w = np.linspace(0, 1, 256, dtype=np.float32)[:, None]
    xx_w = np.linspace(0, 1, 256, dtype=np.float32)[None, :]
    grain = np.sin(yy_w * 54.0 + np.sin(xx_w * 10.0) * 1.6) * 0.5 + 0.5
    # Alternating beech/walnut laminations like classic Menz / Graupner wooden RC props!
    wd[:, :, 0] = 152.0 + grain * 54.0 + wn2 * 80.0
    wd[:, :, 1] = 102.0 + grain * 42.0 + wn2 * 60.0
    wd[:, :, 2] = 54.0 + grain * 24.0 + wn2 * 40.0
    # Crisp red pinstripe + bright yellow safety tip (u >= 0.78)
    pin = (xx_w[0] >= 0.75) & (xx_w[0] < 0.79)
    tip = xx_w[0] >= 0.79
    wd[:, pin] = (196.0, 32.0, 32.0)
    wd[:, tip] = (242.0, 198.0, 28.0)
    im_m.paste(Image.fromarray(np.clip(wd, 0, 255).astype(np.uint8)), (0, 256))
    rm[256:512, 0:256] = 0.30
    mm[256:512, 0:256] = 0.04

    # [1,1] Dark gunmetal / nylon collars & horn
    dm.rectangle([256, 256, 512, 512], fill=(44, 48, 54))
    rm[256:512, 256:512] = 0.52
    mm[256:512, 256:512] = 0.45
    save_set("metall", "rcflug_metall.webp", im_m, None, rm, mm)

    # 5) rcflug_rad.webp (512x512)
    #    Left half (x 0..256): Ribbed dark matte RC foam/rubber balloon tire
    #    Right half (x 256..512): White/silver 5-spoke nylon RC wheel hub with red axle cap
    R = 512
    im_t = Image.new("RGB", (R, R), (32, 34, 38))
    rt = np.full((R, R), 0.78, dtype=np.float32)
    mt = np.zeros((R, R), dtype=np.float32)

    tn = _noise(R, 256, 41, amp=0.03)
    t_arr = np.full((R, 256, 3), 34.0, dtype=np.float32) + tn[:, :, None] * 90.0
    # Subtle circumferential tread ribs across center of tire
    for cx in (104, 128, 152):
        t_arr[:, cx - 4:cx + 4, :] -= 10.0
    im_t.paste(Image.fromarray(np.clip(t_arr, 0, 255).astype(np.uint8)), (0, 0))

    # Hub face (centered at (384, 256), radius 116)
    yy_h, xx_h = np.mgrid[0:R, 256:R]
    dx = (xx_h - 384.0) / 118.0
    dy = (yy_h - 256.0) / 118.0
    rr = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)
    hub = np.full((R, 256, 3), 232.0, dtype=np.float32)
    # Outer rim lip
    hub[rr > 0.88] = (188.0, 192.0, 198.0)
    hub[rr > 0.96] = (46.0, 48, 52)
    # 5 dark recessed spoke windows
    hole = (rr > 0.34) & (rr < 0.80) & (np.cos(5.0 * ang) > 0.18)
    hub[hole] = (34.0, 38.0, 44.0)
    # Inner aluminum collar + crimson axle cap
    hub[rr < 0.30] = (196.0, 200.0, 206.0)
    hub[rr < 0.19] = (196.0, 32.0, 34.0)
    im_t.paste(Image.fromarray(np.clip(hub, 0, 255).astype(np.uint8)), (256, 0))
    rt[:, 256:512] = 0.34
    mt[:, 256:512] = 0.18
    save_set("rad", "rcflug_rad.webp", im_t, None, rt, mt)

    return paths


# ---------------------------------------------------------------------------
# Materials & BMesh Helpers
# ---------------------------------------------------------------------------

def make_mat(name, tex_dir, files, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    webp_name, alb_png, nrm_png, rgh_png, met_png = files
    mat["os_tex"] = webp_name

    img_a = bpy.data.images.load(os.path.join(tex_dir, alb_png), check_existing=True)
    tn_a = nt.nodes.new("ShaderNodeTexImage")
    tn_a.image = img_a
    nt.links.new(tn_a.outputs["Color"], bsdf.inputs["Base Color"])

    if nrm_png:
        img_n = bpy.data.images.load(os.path.join(tex_dir, nrm_png), check_existing=True)
        img_n.colorspace_settings.name = "Non-Color"
        tn_n = nt.nodes.new("ShaderNodeTexImage")
        tn_n.image = img_n
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.85
        nt.links.new(tn_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if rgh_png:
        img_r = bpy.data.images.load(os.path.join(tex_dir, rgh_png), check_existing=True)
        img_r.colorspace_settings.name = "Non-Color"
        tn_r = nt.nodes.new("ShaderNodeTexImage")
        tn_r.image = img_r
        nt.links.new(tn_r.outputs["Color"], bsdf.inputs["Roughness"])

    if met_png:
        img_m = bpy.data.images.load(os.path.join(tex_dir, met_png), check_existing=True)
        img_m.colorspace_settings.name = "Non-Color"
        tn_m = nt.nodes.new("ShaderNodeTexImage")
        tn_m.image = img_m
        nt.links.new(tn_m.outputs["Color"], bsdf.inputs["Metallic"])

    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.09
    return mat


def finish_bmesh_obj(bm, name, mat, rolle, extra=None, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    obj.data.materials.append(mat)
    obj["os_name"] = name
    obj["os_rolle"] = rolle
    obj["os_gruppe"] = "auto"
    obj["os_tex"] = mat["os_tex"]
    obj["os_extra"] = json.dumps(extra or {})
    bpy.context.collection.objects.link(obj)
    return obj


def _uv_rect(face, uv_layer, u0, v0, u1, v1):
    for lp in face.loops:
        lp[uv_layer].uv = ((u0 + u1) * 0.5, (v0 + v1) * 0.5)


def _add_box(bm, uv_layer, center, size, uv_fn, bevel=0.0, rot_mat=None):
    sx, sy, sz = size
    M = Matrix.Translation(to_bl(center))
    if rot_mat is not None:
        M = M @ rot_mat
    # App (sx, sy, sz) -> Blender (sx, sz, sy)
    M = M @ Matrix.Diagonal((sx, sz, sy, 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=M)
    verts = res["verts"]
    faces_before = set(bm.faces)
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    new_faces = [f for f in bm.faces if f not in faces_before]
    old_faces = list({f for v in verts if v.is_valid for f in v.link_faces})
    for f in set(new_faces) | set(old_faces):
        f.smooth = bevel > 0.0
        for lp in f.loops:
            lp[uv_layer].uv = uv_fn(lp.vert.co)


def _add_tube(bm, uv_layer, pts_app, r, segs, uv_fn):
    rings = []
    n_p = len(pts_app)
    for i, p in enumerate(pts_app):
        pb = to_bl(p)
        if i == 0:
            t = (to_bl(pts_app[1]) - pb).normalized()
        elif i == n_p - 1:
            t = (pb - to_bl(pts_app[i - 1])).normalized()
        else:
            t = (to_bl(pts_app[i + 1]) - to_bl(pts_app[i - 1])).normalized()
        ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(ref).normalized()
        v = t.cross(u).normalized()
        ring = []
        for k in range(segs):
            a = 2.0 * math.pi * k / segs
            rr = r[i] if isinstance(r, (list, tuple)) else r
            ring.append(bm.verts.new(pb + (u * math.cos(a) + v * math.sin(a)) * rr))
        rings.append(ring)
    for i in range(n_p - 1):
        for k in range(segs):
            kn = (k + 1) % segs
            f = bm.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = uv_fn(i, k, lp.vert.co)
    # Caps
    c0 = bm.verts.new(to_bl(pts_app[0]))
    c1 = bm.verts.new(to_bl(pts_app[-1]))
    for k in range(segs):
        kn = (k + 1) % segs
        f0 = bm.faces.new((c0, rings[0][kn], rings[0][k]))
        f1 = bm.faces.new((c1, rings[-1][k], rings[-1][kn]))
        for f in (f0, f1):
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = uv_fn(0, k, lp.vert.co)


def _rounded_rect_ring(hx, hy_top, hy_bot, r_corner, n=28):
    """Superellipse cross-section for classic rounded balsa/Oracover trainer fuselage."""
    yc = (hy_top + hy_bot) * 0.5
    hy = (hy_top - hy_bot) * 0.5
    # Power p=3.0 gives crisp flat-bottomed/flat-sided RC box look with smooth chamfered corners!
    pw = 2.0 / max(2.2, min(4.2, r_corner))
    pts = []
    for k in range(n):
        a = 2.0 * math.pi * k / n
        ca, sa = math.cos(a), math.sin(a)
        px = math.copysign(abs(ca) ** pw, ca) * hx
        py = yc + math.copysign(abs(sa) ** pw, sa) * hy
        pts.append((px, py))
    return pts


def _clark_y_profile(n_side=14):
    """Closed Clark-Y cambered high-lift RC trainer airfoil (u: 0 LE -> 1 TE, returns list of (u, y_norm))."""
    pts = []
    # Upper surface LE -> TE
    for i in range(n_side):
        t = 0.5 * (1.0 - math.cos(math.pi * i / (n_side - 1)))
        yt = 0.14 * (2.969 * math.sqrt(max(0.0, t)) - 1.260 * t - 3.516 * t ** 2 + 2.843 * t ** 3 - 1.036 * t ** 4)
        yc = 0.045 * (1.0 - (2.0 * t - 1.0) ** 2)
        pts.append((t, yc + yt))
    # Lower surface TE -> LE (nearly flat bottom like real Clark-Y trainer wings!)
    for i in range(n_side - 2, 0, -1):
        t = 0.5 * (1.0 - math.cos(math.pi * i / (n_side - 1)))
        yt = 0.14 * (2.969 * math.sqrt(max(0.0, t)) - 1.260 * t - 3.516 * t ** 2 + 2.843 * t ** 3 - 1.036 * t ** 4)
        yc = 0.045 * (1.0 - (2.0 * t - 1.0) ** 2)
        pts.append((t, (yc - yt * 0.65) * 0.45))
    return pts


def _sym_airfoil(t_max=0.10, n_side=10):
    pts = []
    for i in range(n_side):
        t = 0.5 * (1.0 - math.cos(math.pi * i / (n_side - 1)))
        yt = t_max * 5.0 * (0.2969 * math.sqrt(max(0.0, t)) - 0.1260 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1036 * t ** 4)
        pts.append((t, yt))
    for i in range(n_side - 2, 0, -1):
        t = 0.5 * (1.0 - math.cos(math.pi * i / (n_side - 1)))
        yt = t_max * 5.0 * (0.2969 * math.sqrt(max(0.0, t)) - 0.1260 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1036 * t ** 4)
        pts.append((t, -yt))
    return pts


def _loft_airfoil_section(bm, uv_layer, xs, chord_fn, y_fn, z_le_fn, profile, uv_fn):
    rings = []
    for x in xs:
        c = chord_fn(x)
        yc = y_fn(x)
        zle = z_le_fn(x)
        ring = []
        for (u, yn) in profile:
            z = zle - u * c
            y = yc + yn * c
            ring.append(bm.verts.new(to_bl((x, y, z))))
        rings.append(ring)
    np_ = len(profile)
    for i in range(len(xs) - 1):
        for k in range(np_):
            kn = (k + 1) % np_
            f = bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][kn], rings[i][kn]))
            f.smooth = True
            for lp in f.loops:
                u_p = profile[k][0] if lp.vert in (rings[i][k], rings[i + 1][k]) else profile[kn][0]
                side_top = (k < np_ // 2)
                lp[uv_layer].uv = uv_fn(lp.vert.co, u_p, side_top)
    # Closed end caps (flat normals so wing skins stay silky smooth without normal-pinch highlights!)
    for idx_r, rev in ((0, True), (-1, False)):
        ring = rings[idx_r]
        xs_c = sum(v.co.x for v in ring) / np_
        ys_c = sum(v.co.y for v in ring) / np_
        zs_c = sum(v.co.z for v in ring) / np_
        vc = bm.verts.new(Vector((xs_c, ys_c, zs_c)))
        for k in range(np_):
            kn = (k + 1) % np_
            tri = (vc, ring[kn], ring[k]) if rev else (vc, ring[k], ring[kn])
            f = bm.faces.new(tri)
            f.smooth = False
            for lp in f.loops:
                lp[uv_layer].uv = uv_fn(lp.vert.co, 0.92, True)


def _clip_airfoil_z(profile, chord, z_le, z_min=None, z_max=None):
    """Slices a closed airfoil profile cleanly to keep aileron/wing or stab/elevator exact!"""
    out = []
    # Sample upper/lower height as function of u
    half = (len(profile) + 2) // 2
    upper = profile[:half]
    lower = list(reversed(profile[half - 1:])) + [profile[0]]

    def interp(arr, u):
        for i in range(len(arr) - 1):
            u0, y0 = arr[i]; u1, y1 = arr[i + 1]
            if (u0 <= u <= u1) or (u1 <= u <= u0):
                t = (u - u0) / (u1 - u0) if abs(u1 - u0) > 1e-9 else 0.0
                return y0 + t * (y1 - y0)
        return arr[-1][1]

    u_lo = 0.0 if z_max is None else max(0.0, min(1.0, (z_le - z_max) / chord))
    u_hi = 1.0 if z_min is None else max(0.0, min(1.0, (z_le - z_min) / chord))
    us = [u_lo + (u_hi - u_lo) * (i / 10.0) for i in range(11)]
    for u in us:
        out.append((u, interp(upper, u)))
    for u in reversed(us[1:-1]):
        out.append((u, interp(lower, u)))
    return out


# ---------------------------------------------------------------------------
# Build Classic High-Wing RC Trainer (EXACTLY 19 Parts!)
# ---------------------------------------------------------------------------

def build_rcflug(mats):
    objs = []

    # UV mappers (Blender UV space: v_bl = 1.0 - v_pil)
    def uv_fuse_side(co_bl):
        # app z = co_bl.y, app y = co_bl.z, app x = -co_bl.x
        u_raw = max(0.01, min(0.99, (co_bl.y + 4.8) / 8.05))
        v_band = max(0.02, min(0.98, (co_bl.z + 0.65) / 1.85))
        if co_bl.x < 0:  # Left side (+X in App): use flipped band y 256..512 (v_bl 0.50..0.75)
            return (1.0 - u_raw, 0.50 + v_band * 0.24)
        # Right side (-X in App): use band y 0..256 (v_bl 0.75..1.00)
        return (u_raw, 0.75 + v_band * 0.24)

    def uv_tail_fin(co_bl):
        u = max(0.01, min(0.99, (co_bl.y + 5.12) / 1.85))
        v_band = max(0.02, min(0.98, (co_bl.z - 0.22) / 1.85))
        return (u, 0.25 + v_band * 0.24)

    def uv_swatch(idx):
        u0 = idx * 0.25 + 0.02
        u1 = (idx + 1) * 0.25 - 0.02
        return lambda _co=None: ((u0 + u1) * 0.5, 0.125)

    uv_alu_f = uv_swatch(0)
    uv_blk_f = uv_swatch(1)
    uv_red_f = uv_swatch(2)
    uv_wht_f = uv_swatch(3)

    def make_uv_wing(is_left):
        def _uv(co_bl, u_c, is_top):
            t_span = max(0.01, min(0.99, abs(co_bl.x) / HALF_SPAN))
            v_ch = max(0.02, min(0.98, 1.0 - u_c))
            if is_top:
                if is_left:
                    # Band 2 (PIL y 340..680 -> v_bl 0.340..0.664): tip left -> root right
                    return (max(0.01, min(0.99, 1.0 - t_span)), 0.340 + v_ch * 0.324)
                # Band 1 (PIL y 0..340 -> v_bl 0.672..0.996): root left -> tip right
                return (t_span, 0.672 + v_ch * 0.324)
            # Band 3 (PIL y 680..1024 -> v_bl 0.006..0.332)
            return (t_span, 0.006 + v_ch * 0.326)
        return _uv

    def uv_stab(co_bl, u_c, is_top):
        # Map horizontal tail cleanly into stripe/tip region of Band 1 (zero text!)
        u_span = 0.56 + max(0.01, min(0.99, abs(co_bl.x) / 1.68)) * 0.43
        v_ch = max(0.02, min(0.98, 1.0 - u_c))
        if is_top:
            return (u_span, 0.672 + v_ch * 0.324)
        return (u_span, 0.006 + v_ch * 0.326)

    def uv_metal_tile(col, row, u=0.5, v=0.5):
        return (col * 0.5 + max(0.02, min(0.98, u)) * 0.5, 1.0 - (row * 0.5 + max(0.02, min(0.98, v)) * 0.5))

    # --- 1) RUMPF (Fuselage + Cowl + Glow Engine + Muffler + Rubber Bands + Wing Struts + Antenna) ---
    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    # Classic flat-bottomed high-wing RC trainer fuselage stations: (z, hx, y_top, y_bot, boxiness)
    stations = [
        (-4.62, 0.08, 0.48, 0.14, 3.2),
        (-4.35, 0.12, 0.50, 0.11, 3.2),
        (-3.60, 0.21, 0.54, 0.02, 3.3),
        (-2.40, 0.34, 0.62, -0.14, 3.4),
        (-1.20, 0.44, 0.72, -0.32, 3.5),
        (-0.38, 0.46, 0.74, -0.44, 3.6),   # rear wing saddle
        (0.55,  0.47, 0.75, -0.46, 3.6),   # mid wing saddle
        (1.42,  0.47, 0.74, -0.45, 3.5),   # front wing saddle / cabin
        (1.98,  0.45, 0.50, -0.42, 3.4),   # base of windscreen / firewall
        (2.38,  0.42, 0.48, -0.34, 3.2),   # cowling
        (2.85,  0.34, 0.46, -0.14, 2.8),   # tapered nose cowl
        (3.15,  0.24, 0.42,  0.02, 2.2),   # spinner backplate ring
    ]
    n_seg = 28
    rings = []
    for (zs, hx, yt, yb, bx) in stations:
        prof = _rounded_rect_ring(hx, yt, yb, bx, n_seg)
        rings.append([bm_f.verts.new(to_bl((px, py, zs))) for (px, py) in prof])
    for i in range(len(stations) - 1):
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            f = bm_f.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))
            f.smooth = True
            f.normal_update()
            on_dorsal = f.normal.z > 0.55 and all(v.co.y < -0.45 and abs(v.co.x) < 0.22 and v.co.z > 0.36 for v in f.verts)
            for lp in f.loops:
                lp[uv_f].uv = uv_wht_f() if on_dorsal else uv_fuse_side(lp.vert.co)
    # Tail & nose caps
    for idx_r, rev in ((0, True), (-1, False)):
        ring = rings[idx_r]
        cc = bm_f.verts.new(sum((v.co for v in ring), Vector()) / n_seg)
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            f = bm_f.faces.new((cc, ring[kn], ring[k]) if rev else (cc, ring[k], ring[kn]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_f].uv = uv_red_f() if idx_r == -1 else uv_wht_f()

    # Recessed dark cooling intake scoop under spinner chin
    _add_box(bm_f, uv_f, (0.0, -0.10, 3.02), (0.28, 0.14, 0.20), uv_blk_f, bevel=0.02)

    # Classic RC wing-mount dowel pegs & dark rubber bands across wing center (tight along wing root)
    for sx in (0.45, -0.45):
        _add_tube(bm_f, uv_f, [(sx * 0.85, 0.68, 1.44), (sx * 1.08, 0.68, 1.44)], 0.022, 10, lambda _i, _k, _c: uv_blk_f())
        _add_tube(bm_f, uv_f, [(sx * 0.85, 0.62, -0.42), (sx * 1.08, 0.62, -0.42)], 0.022, 10, lambda _i, _k, _c: uv_blk_f())
        band_pts = [
            (sx * 1.02, 0.68, 1.44),
            (sx * 1.02, 0.96, 1.24),
            (sx * 1.02, 1.02, 0.65),
            (sx * 1.02, 0.86, -0.02),
            (sx * 1.02, 0.62, -0.42),
        ]
        _add_tube(bm_f, uv_f, band_pts, 0.018, 8, lambda _i, _k, _c: uv_blk_f())

    # 2 Streamlined Diagonal Wing Struts + End Fittings (iconic high-wing trainer cue!)
    for sg in (1.0, -1.0):
        p_lo = (sg * 0.44, -0.35, 0.62)
        p_hi = (sg * 2.18, wing_y(2.18) - 0.02, 0.68)
        _add_tube(bm_f, uv_f, [p_lo, p_hi], [0.042, 0.042], 12, lambda _i, _k, _c: uv_wht_f())
        # Rear jury strut V-brace
        p_lo2 = (sg * 0.44, -0.35, 0.30)
        p_hi2 = (sg * 2.18, wing_y(2.18) - 0.02, 0.30)
        _add_tube(bm_f, uv_f, [p_lo2, p_hi2], [0.026, 0.026], 10, lambda _i, _k, _c: uv_wht_f())
        # Dark anodized mounting brackets
        _add_box(bm_f, uv_f, (sg * 0.46, -0.35, 0.46), (0.08, 0.10, 0.44), uv_blk_f, bevel=0.015)
        _add_box(bm_f, uv_f, (sg * 2.18, wing_y(2.18) - 0.04, 0.49), (0.12, 0.07, 0.50), uv_blk_f, bevel=0.015)

    # Side-mounted Finned CNC Aluminum 2-Stroke RC Glow Engine + Glow Plug + Tuned Muffler! (Right side -X)
    _add_tube(bm_f, uv_f, [(-0.34, 0.22, 2.66), (-0.72, 0.22, 2.66)], 0.15, 20, lambda _i, _k, _c: uv_alu_f())
    # 6 Stacked CNC Cooling Fins on cylinder head
    for fi in range(6):
        fx = -0.46 - fi * 0.046
        _add_tube(bm_f, uv_f, [(fx, 0.22, 2.66), (fx - 0.024, 0.22, 2.66)], 0.22, 20, lambda _i, _k, _c: uv_alu_f())
    # Blue/dark anodized cylinder cap & brass glow plug + carb intake stack
    _add_tube(bm_f, uv_f, [(-0.73, 0.22, 2.66), (-0.82, 0.22, 2.66)], 0.06, 12, lambda _i, _k, _c: uv_blk_f())
    _add_tube(bm_f, uv_f, [(-0.42, 0.44, 2.74), (-0.42, 0.56, 2.74)], 0.05, 12, lambda _i, _k, _c: uv_alu_f())
    # Side Tuned Expansion Muffler + Exhaust Stinger + Mounting Bracket
    _add_tube(bm_f, uv_f, [(-0.48, 0.12, 2.58), (-0.64, -0.02, 2.48)], 0.065, 14, lambda _i, _k, _c: uv_alu_f())
    _add_tube(bm_f, uv_f, [(-0.64, -0.02, 2.52), (-0.64, -0.02, 1.38)], [0.09, 0.135], 20, lambda _i, _k, _c: uv_alu_f())
    _add_tube(bm_f, uv_f, [(-0.64, -0.02, 1.38), (-0.64, -0.02, 1.05)], [0.135, 0.04], 20, lambda _i, _k, _c: uv_alu_f())
    _add_tube(bm_f, uv_f, [(-0.64, -0.02, 1.08), (-0.70, -0.14, 0.90)], 0.036, 12, lambda _i, _k, _c: uv_blk_f())
    _add_box(bm_f, uv_f, (-0.54, -0.02, 1.72), (0.24, 0.16, 0.08), uv_blk_f, bevel=0.012)

    # Dorsal 2.4 GHz whip antenna mast behind wing
    _add_tube(bm_f, uv_f, [(0.0, 0.66, -1.25), (0.0, 1.24, -1.48)], [0.022, 0.010], 10, lambda _i, _k, _c: uv_blk_f())

    objs.append(finish_bmesh_obj(bm_f, "Rumpf", mats["rumpf"], "karosserie", smooth=True))

    # --- 2..5) High Wing (Clark-Y, Dihedral) + Cutout Ailerons (links & rechts) ---
    clarky = _clark_y_profile(14)
    chord_w = WING_Z_LE - WING_Z_TE  # 1.80 m
    wing_main_prof = _clip_airfoil_z(clarky, chord_w, WING_Z_LE, z_min=AIL_Z_HINGE + 0.004)
    ail_prof = _clip_airfoil_z(clarky, chord_w, WING_Z_LE, z_max=AIL_Z_HINGE - 0.003)

    def build_wing_half(sg):
        side = "links" if sg > 0 else "rechts"
        uv_w_fn = make_uv_wing(sg > 0)
        bm_w = bmesh.new()
        uv_w = bm_w.loops.layers.uv.new("UVMap")
        # Inner full-chord section (x: 0.0..AIL_X0)
        xs_in = [sg * t for t in (0.0, 0.42, 0.95, 1.45, AIL_X0)]
        _loft_airfoil_section(bm_w, uv_w, xs_in, lambda _x: chord_w, lambda x: wing_y(abs(x)), lambda _x: WING_Z_LE, clarky, uv_w_fn)
        # Mid wing forward of aileron (x: AIL_X0..AIL_X1)
        xs_mid = [sg * (AIL_X0 + (AIL_X1 - AIL_X0) * (i / 6.0)) for i in range(7)]
        _loft_airfoil_section(bm_w, uv_w, xs_mid, lambda _x: chord_w, lambda x: wing_y(abs(x)), lambda _x: WING_Z_LE, wing_main_prof, uv_w_fn)
        # Outer tapered rounded wingtip (x: AIL_X1..HALF_SPAN)
        xs_tip = [sg * t for t in (AIL_X1, 4.74, 4.80, HALF_SPAN)]
        def tip_ch(x):
            ax = abs(x)
            if ax <= AIL_X1:
                return chord_w
            f = (ax - AIL_X1) / (HALF_SPAN - AIL_X1)
            return chord_w * max(0.32, math.sqrt(max(0.0, 1.0 - f ** 2 * 0.85)))
        def tip_zle(x):
            ax = abs(x)
            f = max(0.0, (ax - AIL_X1) / (HALF_SPAN - AIL_X1))
            return WING_Z_LE - f * 0.24
        _loft_airfoil_section(bm_w, uv_w, xs_tip, tip_ch, lambda x: wing_y(abs(x)) + (abs(x) - AIL_X1) * 0.12, tip_zle, clarky, uv_w_fn)
        # Underside aileron servo bulge & control pushrod fairing
        _add_box(bm_w, uv_w, (sg * 2.85, wing_y(2.85) - 0.05, 0.34), (0.20, 0.07, 0.26), lambda c, u=0.5, t=True: (0.62, 0.16), bevel=0.015)
        objs.append(finish_bmesh_obj(bm_w, f"Flaeche {side}", mats["fluegel"], "anbau", smooth=True))

        # Separate articulated Aileron strictly behind z <= AIL_Z_HINGE
        bm_a = bmesh.new()
        uv_a = bm_a.loops.layers.uv.new("UVMap")
        xs_a = [sg * (AIL_X0 + 0.02 + (AIL_X1 - AIL_X0 - 0.04) * (i / 5.0)) for i in range(6)]
        _loft_airfoil_section(bm_a, uv_a, xs_a, lambda _x: chord_w, lambda x: wing_y(abs(x)), lambda _x: WING_Z_LE, ail_prof, uv_w_fn)
        # White nylon control horn on underside of aileron
        _add_box(bm_a, uv_a, (sg * 2.85, wing_y(2.85) - 0.08, -0.05), (0.04, 0.14, 0.12), lambda c, u=0.5, t=True: (0.58, 0.22), bevel=0.008)
        ex_a = {
            "ruder": "quer",
            "scharnier": [
                [round(sg * AIL_X0, 4), round(wing_y(AIL_X0), 4), AIL_Z_HINGE],
                [round(sg * AIL_X1, 4), round(wing_y(AIL_X1), 4), AIL_Z_HINGE],
            ],
        }
        objs.append(finish_bmesh_obj(bm_a, f"Querruder {side}", mats["fluegel"], "anbau", extra=ex_a, smooth=True))

    build_wing_half(1.0)
    build_wing_half(-1.0)

    # --- 6..7) Horizontal Stabilizer & Elevator (z_hinge = -4.35; Elevator STRICTLY z <= -4.35!) ---
    naca10 = _sym_airfoil(0.10, 10)
    stab_z_le, stab_z_te = -3.62, -4.92
    stab_chord = stab_z_le - stab_z_te  # 1.30 m
    stab_prof = _clip_airfoil_z(naca10, stab_chord, stab_z_le, z_min=-4.34)
    elev_prof = _clip_airfoil_z(naca10, stab_chord, stab_z_le, z_max=-4.352)

    bm_hs = bmesh.new()
    uv_hs = bm_hs.loops.layers.uv.new("UVMap")
    xs_hs = [-1.64, -1.48, -1.0, 0.0, 1.0, 1.48, 1.64]
    def hs_ch(x):
        ax = abs(x)
        return stab_chord * (1.0 - max(0.0, (ax - 1.25) / 0.45) * 0.28)
    _loft_airfoil_section(bm_hs, uv_hs, xs_hs, hs_ch, lambda _x: 0.34, lambda x: stab_z_le - max(0.0, (abs(x) - 1.25) * 0.55), stab_prof, uv_stab)
    objs.append(finish_bmesh_obj(bm_hs, "Hoehenleitwerk", mats["fluegel"], "anbau", smooth=True))

    bm_ev = bmesh.new()
    uv_ev = bm_ev.loops.layers.uv.new("UVMap")
    xs_ev = [-1.58, -1.35, -0.75, -0.10, 0.10, 0.75, 1.35, 1.58]
    _loft_airfoil_section(bm_ev, uv_ev, xs_ev, lambda x: stab_chord * (1.0 - max(0.0, (abs(x) - 1.20) / 0.42) * 0.20), lambda _x: 0.34, lambda _x: stab_z_le, elev_prof, uv_stab)
    _add_box(bm_ev, uv_ev, (0.28, 0.40, -4.48), (0.04, 0.13, 0.12), lambda c: (0.4, 0.8), bevel=0.008)
    # Clamp strictly z <= -4.35 (Blender y <= -4.35)
    for v in bm_ev.verts:
        if v.co.y > -4.351:
            v.co.y = -4.351
    objs.append(finish_bmesh_obj(bm_ev, "Hoehenruder", mats["fluegel"], "anbau", extra={"ruder": "hoehe", "scharnier": [[0.0, 0.34, -4.35], [1.0, 0.34, -4.35]]}, smooth=True))

    # --- 8..9) Vertical Fin & Balanced Rudder (z_hinge = -4.50; Rudder STRICTLY z <= -4.50!) ---
    fin_z_le, fin_z_te = -3.45, -5.08
    fin_chord = fin_z_le - fin_z_te  # 1.63 m
    fin_prof = _clip_airfoil_z(naca10, fin_chord, fin_z_le, z_min=-4.49)
    rud_prof = _clip_airfoil_z(naca10, fin_chord, fin_z_le, z_max=-4.502)

    def build_vertical_surf(ys, z_le_fn, ch_fn, prof, name, extra=None, clamp_z=None):
        bm_v = bmesh.new()
        uv_v = bm_v.loops.layers.uv.new("UVMap")
        rings_v = []
        for y in ys:
            c = ch_fn(y)
            zle = z_le_fn(y)
            rings_v.append([bm_v.verts.new(to_bl((xn * c, y, zle - u * c))) for (u, xn) in prof])
        np_ = len(prof)
        for i in range(len(ys) - 1):
            for k in range(np_):
                kn = (k + 1) % np_
                f = bm_v.faces.new((rings_v[i][k], rings_v[i][kn], rings_v[i + 1][kn], rings_v[i + 1][k]))
                f.smooth = True
                for lp in f.loops:
                    lp[uv_v].uv = uv_tail_fin(lp.vert.co)
        for idx_r, rev in ((0, True), (-1, False)):
            ring = rings_v[idx_r]
            vc = bm_v.verts.new(sum((v.co for v in ring), Vector()) / np_)
            for k in range(np_):
                kn = (k + 1) % np_
                f = bm_v.faces.new((vc, ring[kn], ring[k]) if rev else (vc, ring[k], ring[kn]))
                f.smooth = True
                for lp in f.loops:
                    lp[uv_v].uv = uv_tail_fin(lp.vert.co)
        if clamp_z is not None:
            for v in bm_v.verts:
                if v.co.y > clamp_z:
                    v.co.y = clamp_z
        objs.append(finish_bmesh_obj(bm_v, name, mats["rumpf"], "anbau", extra=extra, smooth=True))

    ys_fin = [0.28, 0.56, 0.92, 1.38, 1.76, 1.94, 2.02]
    def fin_zle(y):
        t = (y - 0.28) / (2.02 - 0.28)
        return -3.28 - t * 0.98 - (0.16 if t > 0.85 else 0.0)
    def fin_ch(y):
        t = (y - 0.28) / (2.02 - 0.28)
        return 1.65 - t * 0.35
    build_vertical_surf(ys_fin, fin_zle, fin_ch, fin_prof, "Seitenleitwerk")

    ys_rud = [0.32, 0.72, 1.24, 1.70, 1.92, 2.00]
    build_vertical_surf(ys_rud, lambda y: fin_z_le, lambda y: fin_chord * (1.0 - max(0.0, (y - 1.55) / 0.52) * 0.22),
                        rud_prof, "Seitenruder", extra={"ruder": "seite", "scharnier": [[0.0, 0.35, -4.50], [0.0, 1.35, -4.50]]}, clamp_z=-4.501)

    # --- 10) Stepped Classic Trainer Cabin Glazing + Pillars (rolle='anbau'!) ---
    bm_k = bmesh.new()
    uv_k = bm_k.loops.layers.uv.new("UVMap")
    uv_glass = lambda c: (max(0.03, min(0.47, 0.25 + c.x * 0.25)), max(0.05, min(0.95, 0.5 + (c.z - 0.65) * 0.85)))
    uv_pillar = lambda _c: (0.76, 0.30)

    # Raked solid windshield rising cleanly above nose deck (watertight, zero backface culling!)
    w_outer = [(-0.43, 0.49, 2.00), (0.43, 0.49, 2.00), (0.45, 0.90, 1.34), (-0.45, 0.90, 1.34)]
    w_inner = [(-0.41, 0.48, 1.97), (0.41, 0.48, 1.97), (0.43, 0.87, 1.32), (-0.43, 0.87, 1.32)]
    vo = [bm_k.verts.new(to_bl(p)) for p in w_outer]
    vi = [bm_k.verts.new(to_bl(p)) for p in w_inner]
    f_front = bm_k.faces.new(vo)
    f_back = bm_k.faces.new(list(reversed(vi)))
    for lp, uvc in zip(f_front.loops, ((0.06, 0.82), (0.44, 0.82), (0.44, 0.14), (0.06, 0.14))):
        lp[uv_k].uv = uvc
    for lp, uvc in zip(f_back.loops, ((0.06, 0.82), (0.06, 0.14), (0.44, 0.14), (0.44, 0.82))):
        lp[uv_k].uv = uvc
    for k in range(4):
        kn = (k + 1) % 4
        fs_w = bm_k.faces.new((vo[k], vo[kn], vi[kn], vi[k]))
        for lp in fs_w.loops:
            lp[uv_k].uv = (0.76, 0.30)
    # Left/right cabin side windows (glossy tinted panes slightly proud of fuselage sides!)
    for sg in (1.0, -1.0):
        # Main side window under high wing
        q_side = [
            (sg * 0.472, 0.24, 1.76),
            (sg * 0.472, 0.24, 0.15),
            (sg * 0.474, 0.72, 0.15),
            (sg * 0.474, 0.72, 1.40),
        ]
        vs = [bm_k.verts.new(to_bl(p)) for p in (q_side if sg > 0 else list(reversed(q_side)))]
        f = bm_k.faces.new(vs)
        f.smooth = False
        for lp, uvc in zip(f.loops, ((0.05, 0.76), (0.45, 0.76), (0.45, 0.22), (0.05, 0.22))):
            lp[uv_k].uv = uvc
        # Rear quarter cabin window
        q_rear = [
            (sg * 0.466, 0.26, 0.04),
            (sg * 0.456, 0.28, -0.82),
            (sg * 0.456, 0.66, -0.82),
            (sg * 0.468, 0.72, 0.04),
        ]
        vs2 = [bm_k.verts.new(to_bl(p)) for p in (q_rear if sg > 0 else list(reversed(q_rear)))]
        f2 = bm_k.faces.new(vs2)
        f2.smooth = False
        for lp, uvc in zip(f2.loops, ((0.06, 0.72), (0.44, 0.72), (0.44, 0.26), (0.06, 0.26))):
            lp[uv_k].uv = uvc
        # Crisp white beveled A-pillars, B-pillars & window sill frame
        _add_tube(bm_k, uv_k, [(sg * 0.43, 0.48, 2.00), (sg * 0.46, 0.90, 1.34)], 0.032, 10, lambda _i, _k, c: uv_pillar(c))
        _add_tube(bm_k, uv_k, [(sg * 0.478, 0.22, 0.10), (sg * 0.478, 0.74, 0.10)], 0.024, 8, lambda _i, _k, c: uv_pillar(c))
        _add_tube(bm_k, uv_k, [(sg * 0.475, 0.23, 1.80), (sg * 0.46, 0.27, -0.84)], 0.024, 8, lambda _i, _k, c: uv_pillar(c))
        _add_tube(bm_k, uv_k, [(sg * 0.47, 0.73, 1.40), (sg * 0.46, 0.67, -0.84)], 0.024, 8, lambda _i, _k, c: uv_pillar(c))
    # Rear cabin window panel sloping behind wing trailing edge
    qr = [(-0.42, 0.72, -0.40), (0.42, 0.72, -0.40), (0.36, 0.60, -1.05), (-0.36, 0.60, -1.05)]
    vr = [bm_k.verts.new(to_bl(p)) for p in qr]
    fr = bm_k.faces.new(vr)
    for lp, uvc in zip(fr.loops, ((0.06, 0.22), (0.44, 0.22), (0.44, 0.78), (0.06, 0.78))):
        lp[uv_k].uv = uvc
    # Windshield center divider brace
    _add_tube(bm_k, uv_k, [(0.0, 0.48, 2.00), (0.0, 0.89, 1.35)], 0.020, 8, lambda _i, _k, c: uv_pillar(c))
    objs.append(finish_bmesh_obj(bm_k, "Kabine", mats["kabine"], "anbau", smooth=True))

    # --- 11) Anodized Red Aluminum RC Spinner (prop: true) ---
    bm_sp = bmesh.new()
    uv_sp = bm_sp.loops.layers.uv.new("UVMap")
    px, py, pz = PROP_HUB
    sp_n = 32
    # Silver backplate flange
    _add_tube(bm_sp, uv_sp, [(px, py, pz - 0.05), (px, py, pz + 0.02)], [0.26, 0.26], sp_n, lambda _i, _k, _c: uv_metal_tile(1, 0))
    # Smooth conical red spinner shell
    sp_prof = [(0.255, pz + 0.02), (0.242, pz + 0.10), (0.205, pz + 0.20), (0.145, pz + 0.30), (0.072, pz + 0.38), (0.0, pz + 0.43)]
    sp_rings = []
    for (rr, zz) in sp_prof[:-1]:
        sp_rings.append([bm_sp.verts.new(to_bl((px + rr * math.cos(2 * math.pi * k / sp_n), py + rr * math.sin(2 * math.pi * k / sp_n), zz))) for k in range(sp_n)])
    for i in range(len(sp_rings) - 1):
        for k in range(sp_n):
            kn = (k + 1) % sp_n
            f = bm_sp.faces.new((sp_rings[i][k], sp_rings[i + 1][k], sp_rings[i + 1][kn], sp_rings[i][kn]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_sp].uv = uv_metal_tile(0, 0)
    tip_v = bm_sp.verts.new(to_bl((px, py, sp_prof[-1][1])))
    for k in range(sp_n):
        kn = (k + 1) % sp_n
        f = bm_sp.faces.new((tip_v, sp_rings[-1][kn], sp_rings[-1][k]))
        f.smooth = True
        for lp in f.loops:
            lp[uv_sp].uv = uv_metal_tile(0, 0)
    objs.append(finish_bmesh_obj(bm_sp, "Spinner", mats["metall"], "anbau", extra={"prop": True}, smooth=True))

    # --- 12) Carved 2-Blade Wooden RC Propeller with Yellow Safety Tips (prop: true) ---
    bm_pr = bmesh.new()
    uv_pr = bm_pr.loops.layers.uv.new("UVMap")
    # Center wooden hub boss + silver prop nut
    _add_tube(bm_pr, uv_pr, [(px, py, pz + 0.03), (px, py, pz + 0.14)], [0.16, 0.15], 20, lambda _i, _k, _c: uv_metal_tile(0, 1, 0.1, 0.5))
    prop_af = _sym_airfoil(0.16, 8)
    for sg in (1.0, -1.0):
        b_rings = []
        n_r = 9
        for ir in range(n_r):
            tf = ir / (n_r - 1)
            rr = 0.12 + tf * (PROP_R - 0.12)
            ch = 0.14 + 0.12 * math.sin(math.pi * min(1.0, tf * 0.92 + 0.08))
            twist = math.radians(32.0 - 20.0 * tf) * sg
            ct, st = math.cos(twist), math.sin(twist)
            ring = []
            for (u, xn) in prop_af:
                ly = (u - 0.5) * ch * sg
                lz = xn * ch
                # Rotate around radial axis for authentic blade pitch!
                ry = ly * ct - lz * st
                rz = ly * st + lz * ct
                ring.append(bm_pr.verts.new(to_bl((px + sg * rr, py + ry, pz + 0.105 + rz))))
            b_rings.append((tf, ring))
        np_ = len(prop_af)
        for i in range(n_r - 1):
            t0, r0 = b_rings[i]
            t1, r1 = b_rings[i + 1]
            for k in range(np_):
                kn = (k + 1) % np_
                f = bm_pr.faces.new((r0[k], r1[k], r1[kn], r0[kn]))
                f.smooth = True
                for lp, u_r in zip(f.loops, (t0, t1, t1, t0)):
                    lp[uv_pr].uv = uv_metal_tile(0, 1, u_r, (k % np_) / max(1, np_))
        # Rounded blade tip cap (yellow!)
        r_tip = b_rings[-1][1]
        vc_t = bm_pr.verts.new(sum((v.co for v in r_tip), Vector()) / np_)
        for k in range(np_):
            kn = (k + 1) % np_
            f = bm_pr.faces.new((vc_t, r_tip[k], r_tip[kn]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_pr].uv = uv_metal_tile(0, 1, 0.95, 0.5)
    objs.append(finish_bmesh_obj(bm_pr, "Propeller", mats["metall"], "anbau", extra={"prop": True}, smooth=True))

    # --- 13) Bent Brushed-Aluminum Flat-Bar Main Landing Gear Bow + Wire Tailwheel Fork ---
    bm_fw = bmesh.new()
    uv_fw = bm_fw.loops.layers.uv.new("UVMap")
    hx, hy, hz = MAIN_NABE
    # Belly mounting plate (bolted under fuselage at y=-0.45)
    _add_box(bm_fw, uv_fw, (0.0, -0.45, hz), (0.82, 0.055, 0.42), lambda _c: uv_metal_tile(1, 0), bevel=0.012)
    for sg in (1.0, -1.0):
        # Swept flat-bar brushed aluminum leg
        leg_pts = [(sg * 0.36, -0.45, hz), (sg * 0.96, hy + 0.03, hz)]
        p0, p1 = Vector(leg_pts[0]), Vector(leg_pts[1])
        mid = (p0 + p1) * 0.5
        d = p1 - p0
        ln = d.length
        dir_bl = (to_bl(p1) - to_bl(p0)).normalized()
        rot = Vector((0, 0, 1)).rotation_difference(dir_bl).to_matrix().to_4x4()
        # Wide flat aluminum blade tapered visually
        _add_box(bm_fw, uv_fw, tuple(mid), (0.055, ln, 0.28), lambda _c: uv_metal_tile(1, 0), bevel=0.012, rot_mat=rot)
        # Steel stub axle + wheel collars
        _add_tube(bm_fw, uv_fw, [(sg * 0.94, hy, hz), (sg * (hx + MAIN_B * 0.55), hy, hz)], 0.036, 16, lambda _i, _k, _c: uv_metal_tile(1, 0))
        _add_tube(bm_fw, uv_fw, [(sg * (hx + MAIN_B * 0.52), hy, hz), (sg * (hx + MAIN_B * 0.58), hy, hz)], 0.062, 16, lambda _i, _k, _c: uv_metal_tile(1, 1))
    # Steerable spring-wire tailwheel fork
    tx, ty, tz = TAIL_NABE
    _add_tube(bm_fw, uv_fw, [(0.0, 0.14, tz + 0.24), (0.0, ty + 0.08, tz + 0.04)], 0.028, 12, lambda _i, _k, _c: uv_metal_tile(1, 0))
    for sg in (1.0, -1.0):
        _add_tube(bm_fw, uv_fw, [(sg * 0.025, ty + 0.09, tz + 0.04), (sg * (TAIL_B * 0.65), ty, tz)], 0.018, 10, lambda _i, _k, _c: uv_metal_tile(1, 0))
    _add_tube(bm_fw, uv_fw, [(-TAIL_B * 0.72, ty, tz), (TAIL_B * 0.72, ty, tz)], 0.016, 12, lambda _i, _k, _c: uv_metal_tile(1, 0))
    objs.append(finish_bmesh_obj(bm_fw, "Fahrwerk Streben", mats["metall"], "anbau", smooth=True))

    # --- 14..19) Chunky RC Balloon Tires & 5-Spoke White Nylon Wheel Hubs ---
    def build_wheel(name_base, center, r, b, n_seg=28):
        cx, cy, cz = center
        prof = [
            (-b * 0.50, r * 0.58), (-b * 0.54, r * 0.76), (-b * 0.45, r * 0.94),
            (-b * 0.22, r * 1.00), (0.0, r * 1.015), (b * 0.22, r * 1.00),
            (b * 0.45, r * 0.94), (b * 0.54, r * 0.76), (b * 0.50, r * 0.58),
        ]
        bm_t = bmesh.new()
        uv_t = bm_t.loops.layers.uv.new("UVMap")
        rings_t = []
        for k in range(n_seg):
            a = 2.0 * math.pi * k / n_seg
            ca, sa = math.cos(a), math.sin(a)
            rings_t.append([(cx + px_, cy + pr * ca, cz + pr * sa) for (px_, pr) in prof])
        vs = [[bm_t.verts.new(to_bl(p)) for p in row] for row in rings_t]
        np_ = len(prof)
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            for j in range(np_ - 1):
                f = bm_t.faces.new((vs[k][j], vs[kn][j], vs[kn][j + 1], vs[k][j + 1]))
                f.smooth = True
                for lp, uvc in zip(f.loops, (
                    (0.46 * (j / (np_ - 1)), 1.0 - (k / n_seg)),
                    (0.46 * (j / (np_ - 1)), 1.0 - ((k + 1) / n_seg)),
                    (0.46 * ((j + 1) / (np_ - 1)), 1.0 - ((k + 1) / n_seg)),
                    (0.46 * ((j + 1) / (np_ - 1)), 1.0 - (k / n_seg)),
                )):
                    lp[uv_t].uv = uvc
        w_extra = {"nabe": [round(cx, 4), round(cy, 4), round(cz, 4)], "radR": r}
        objs.append(finish_bmesh_obj(bm_t, f"{name_base} Reifen", mats["rad"], "anbau", extra=w_extra, smooth=True))

        bm_h = bmesh.new()
        uv_h = bm_h.loops.layers.uv.new("UVMap")
        rim_r = r * 0.60
        for sx in (1.0, -1.0):
            x_face = cx + sx * (b * 0.44)
            x_hub = cx + sx * (b * 0.54)
            vc = bm_h.verts.new(to_bl((x_hub, cy, cz)))
            ring = [bm_h.verts.new(to_bl((x_face, cy + rim_r * math.cos(2 * math.pi * k / n_seg), cz + rim_r * math.sin(2 * math.pi * k / n_seg)))) for k in range(n_seg)]
            for k in range(n_seg):
                kn = (k + 1) % n_seg
                tri = (vc, ring[kn], ring[k]) if sx > 0 else (vc, ring[k], ring[kn])
                f = bm_h.faces.new(tri)
                f.smooth = True
                a0 = 2.0 * math.pi * k / n_seg
                a1 = 2.0 * math.pi * kn / n_seg
                u_c, v_c = 0.75, 0.50
                u0, v0 = 0.75 + 0.22 * math.cos(a0), 0.50 + 0.22 * math.sin(a0)
                u1, v1 = 0.75 + 0.22 * math.cos(a1), 0.50 + 0.22 * math.sin(a1)
                uvs = [(u_c, v_c), (u1, v1), (u0, v0)] if sx > 0 else [(u_c, v_c), (u0, v0), (u1, v1)]
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_h].uv = uvc
        objs.append(finish_bmesh_obj(bm_h, f"{name_base} Felge", mats["rad"], "anbau", extra=dict(w_extra), smooth=True))

    build_wheel("Rad links", MAIN_NABE, MAIN_R, MAIN_B, 28)
    build_wheel("Rad rechts", (-MAIN_NABE[0], MAIN_NABE[1], MAIN_NABE[2]), MAIN_R, MAIN_B, 28)
    build_wheel("Spornrad", TAIL_NABE, TAIL_R, TAIL_B, 24)

    assert len(objs) == 19, f"Expected EXACTLY 19 parts for rcflug selftests, got {len(objs)}"
    return objs


# ---------------------------------------------------------------------------
# Export OmegaSim auto.bin + auto.json + LIZENZ.txt
# ---------------------------------------------------------------------------

def export_omegasim(objs):
    os.makedirs(OUT_DIR, exist_ok=True)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ecken_all, idx_all, teile = [], [], []
    e0 = i0 = 0
    lo_all = np.array([1e9, 1e9, 1e9], dtype=np.float32)
    hi_all = np.array([-1e9, -1e9, -1e9], dtype=np.float32)

    for obj in objs:
        obj_eval = obj.evaluated_get(depsgraph)
        me = obj_eval.to_mesh()
        me.calc_loop_triangles()
        uv_layer = me.uv_layers.active.data if me.uv_layers.active else None
        vert_map = {}
        verts = []
        tris = []
        for tri in me.loop_triangles:
            f_idx = []
            for li in tri.loops:
                loop = me.loops[li]
                v = me.vertices[loop.vertex_index]
                cn = loop.normal if hasattr(loop, "normal") else v.normal
                u, vv = (uv_layer[li].uv[0], 1.0 - uv_layer[li].uv[1]) if uv_layer else (0.5, 0.5)
                key = (
                    loop.vertex_index,
                    int(round(cn.x * 500)), int(round(cn.y * 500)), int(round(cn.z * 500)),
                    int(round(u * 2000)), int(round(vv * 2000)),
                )
                vi = vert_map.get(key)
                if vi is None:
                    vi = len(verts)
                    vert_map[key] = vi
                    verts.append((-v.co.x, v.co.z, v.co.y, -cn.x, cn.z, cn.y, u, vv))
                f_idx.append(vi)
            if f_idx[0] != f_idx[1] and f_idx[1] != f_idx[2] and f_idx[0] != f_idx[2]:
                tris.extend(f_idx)
        obj_eval.to_mesh_clear()

        E = np.asarray(verts, dtype="<f4")
        I = np.asarray(tris, dtype="<u2")
        lo_all = np.minimum(lo_all, E[:, :3].min(axis=0))
        hi_all = np.maximum(hi_all, E[:, :3].max(axis=0))
        ecken_all.append(E)
        idx_all.append(I)
        extra = json.loads(obj.get("os_extra", "{}"))
        t = {
            "name": obj.get("os_name", obj.name),
            "rolle": obj.get("os_rolle", "anbau"),
            "gruppe": obj.get("os_gruppe", "auto"),
            "tex": obj.get("os_tex", "rcflug_rumpf.webp"),
            "ecke0": int(e0),
            "ecken": int(len(E)),
            "index0": int(i0),
            "indizes": int(len(I)),
        }
        t.update(extra)
        teile.append(t)
        e0 += len(E)
        i0 += len(I)

    E_tot = np.concatenate(ecken_all, axis=0)
    I_tot = np.concatenate(idx_all, axis=0)
    with open(os.path.join(OUT_DIR, "auto.bin"), "wb") as f:
        f.write(E_tot.tobytes())
        f.write(I_tot.tobytes())

    laenge = float(hi_all[2] - lo_all[2])
    breite = float(hi_all[0] - lo_all[0])
    hoehe = float(hi_all[1] - lo_all[1])
    reifen = {"radius": 0.38, "breite": 0.24, "spur": 2.20, "bodenfreiheit": 0.0}
    meta = {
        "name": "RC Flugzeug",
        "kennung": "rcflug",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_rcflug.py)",
        "lizenz": "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_tot)),
        "indizes": int(len(I_tot)),
        "indexAb": int(E_tot.nbytes),
        "schritt": 32,
        "teile": teile,
        "flugzeug": True,
        "prop": list(PROP_HUB),
        "unten": round(float(lo_all[1]), 4),
        "fahrwerk": {
            "haupt": [MAIN_NABE[0], round(MAIN_NABE[1] - MAIN_R, 4), MAIN_NABE[2]],
            "heck": [TAIL_NABE[0], round(TAIL_NABE[1] - TAIL_R, 4), TAIL_NABE[2]],
            "rHaupt": MAIN_R,
            "rHeck": TAIL_R,
            "spitze": [round(HALF_SPAN, 3), round(wing_y(HALF_SPAN), 3), 0.50],
            "propR": PROP_R,
            "oben": [[0.0, round(wing_y(0.0) + 0.30, 3), 1.0], [0.0, round(float(hi_all[1]), 3), -4.5]],
        },
        "auspuff": [[-0.70, -0.14, 0.90]],
        "spitzen": [[4.84, round(wing_y(4.84), 3), 0.50], [-4.84, round(wing_y(4.84), 3), 0.50]],
        "flugLichter": [
            {"art": "nav", "pos": [4.84, round(wing_y(4.84), 3), 0.58], "farbe": [1.0, 0.12, 0.08], "gr": 0.24},
            {"art": "nav", "pos": [-4.84, round(wing_y(4.84), 3), 0.58], "farbe": [0.10, 1.0, 0.26], "gr": 0.24},
            {"art": "nav", "pos": [0.0, 0.92, -5.06], "farbe": [1.0, 0.96, 0.88], "gr": 0.18},
            {"art": "strobe", "pos": [4.84, round(wing_y(4.84), 3), 0.52], "farbe": [0.95, 0.98, 1.0], "gr": 0.34},
            {"art": "strobe", "pos": [-4.84, round(wing_y(4.84), 3), 0.52], "farbe": [0.95, 0.98, 1.0], "gr": 0.34},
            {"art": "beacon", "pos": [0.0, 2.02, -4.60], "farbe": [1.0, 0.10, 0.06], "gr": 0.24},
        ],
        "physik": {
            "masse": 1.0,
            "schwerpunktHoehe": 0.0,
            "radstand": round(laenge * 0.5, 3),
            "a": round(laenge * 0.25, 3),
            "b": round(laenge * 0.25, 3),
            "vorderachse": round(laenge * 0.25, 3),
            "hinterachse": round(-laenge * 0.25, 3),
            "laenge": round(laenge, 3),
            "breite": round(breite, 3),
            "hoehe": round(hoehe, 3),
            "reifen": {"vorn": dict(reifen), "hinten": dict(reifen)},
        },
        "steckbrief": {
            "charakter": {
                "de": "Klassischer Hochdecker-Modelltrainer im Balsa/Oracover-Stil mit offener Glühzünder-Attrappe, Resonanzrohr, Zweiblatt-Holzpropeller, V-Streben und Ballonrädern.",
                "en": "Classic high-wing balsa/Oracover RC trainer with exposed glow engine, tuned muffler, 2-blade wooden propeller, wing struts and balloon tires.",
                "es": "Clásico entrenador RC de ala alta en balsa y Oracover con motor glow visible, escape resonador, hélice de madera de dos palas, montantes y ruedas balón.",
            },
            "motor": {
                "de": "2-Takt-Glühzünder mit Resonanzrohr und Zweiblatt-Holzpropeller",
                "en": "2-stroke glow engine with tuned muffler and 2-blade wooden prop",
                "es": "Motor glow de 2 tiempos con resonador y hélice de madera de dos palas",
            },
        },
    }
    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("RC Flugzeug (rcflug)\nEigenbau fuer OmegaSim, erstellt in Blender 5.3 mit tools/blender_rcflug.py.\nLizenz: AGPL-3.0 (wie OmegaSim).\n")
    tex_kb = sum(os.path.getsize(os.path.join(OUT_DIR, tx)) for tx in set(t["tex"] for t in teile)) // 1024
    print(f"[rcflug] EXPORT OK: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(teile)} parts, span={breite:.2f}m, len={laenge:.2f}m, h={hoehe:.2f}m, tex={tex_kb}KB")


# ---------------------------------------------------------------------------
# Cycles Studio Renders (vorschau.webp + Hero + 2x2 Close-up Proof Sheet)
# ---------------------------------------------------------------------------

def _look_at(cam_obj, target):
    direction = Vector(target) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def _setup_studio_lighting(scene):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tex_c = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.16, 0.19, 0.24, 1.0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (0.76, 0.80, 0.86, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tex_c.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.15
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    def add_area(name, loc, target, energy, size, color):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        _look_at(lo, target)

    add_area("Key", (9.0, 9.5, 7.5), (0.0, 0.2, 0.0), 3200, 6.0, (1.0, 0.96, 0.90))
    add_area("Fill", (-10.0, 6.0, 3.5), (0.0, 0.0, 0.0), 1250, 7.5, (0.78, 0.88, 1.0))
    add_area("Rim", (-4.0, -9.5, 5.8), (0.0, 0.0, 0.0), 1900, 6.5, (0.95, 0.98, 1.0))


def render_showcases(objs):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=40, use_denoise=True, prefer_gpu=True)
    print("Cycles device:", dev)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.15
    _setup_studio_lighting(scene)

    # Rotate airplane into 3-point taildragger stance
    th = math.atan2((TAIL_NABE[1] - TAIL_R) - (MAIN_NABE[1] - MAIN_R), MAIN_NABE[2] - TAIL_NABE[2])
    ground_y = -(MAIN_NABE[1] - MAIN_R) * math.cos(th) - MAIN_NABE[2] * math.sin(th)
    rig = bpy.data.objects.new("StudioRig", None)
    scene.collection.objects.link(rig)
    for o in objs:
        o.parent = rig
    rig.rotation_euler = (th, 0.0, 0.0)
    rig.location = (0.0, 0.0, ground_y)
    bpy.context.view_layer.update()

    cam_d = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    bpy.ops.mesh.primitive_plane_add(size=80.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("StudioFloor")
    fmat.use_nodes = True
    fbsdf = fmat.node_tree.nodes.get("Principled BSDF")
    fbsdf.inputs["Base Color"].default_value = (0.28, 0.30, 0.33, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.62
    floor.data.materials.append(fmat)

    def shoot(path, loc, target, lens, w, h, transparent=False):
        cam_d.lens = lens
        cam.location = loc
        _look_at(cam, target)
        scene.render.resolution_x = w
        scene.render.resolution_y = h
        scene.render.film_transparent = transparent
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    # 1. Transparent garage preview (640x360) composited onto OmegaSim studio gradient
    # View from front-right (+X in Blender = right side of plane, showing off glow engine + muffler!)
    floor.hide_render = True
    prev_tmp = os.path.join(tempfile.gettempdir(), "rcflug_prev_rgba.png")
    shoot(prev_tmp, (9.6, 7.6, 3.2), (0.0, -0.3, 1.45), 44.0, 640, 360, transparent=True)
    rgba = Image.open(prev_tmp).convert("RGBA")
    sh = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    alpha_arr = np.asarray(rgba.getchannel("A"), dtype=np.float32)
    ys, xs = np.nonzero(alpha_arr > 25)
    if len(xs):
        x0, x1, yb = int(xs.min()), int(xs.max()), int(ys.max())
        m = Image.new("L", rgba.size, 0)
        ImageDraw.Draw(m).ellipse([x0 + 36, yb - 32, x1 - 24, yb + 2], fill=125)
        m = m.filter(ImageFilter.GaussianBlur(14))
        sh.putalpha(m)
    sh.alpha_composite(rgba)
    final_prev = vorschau_bilder.auf_hintergrund(sh)
    final_prev.save(os.path.join(OUT_DIR, "vorschau.webp"), "WEBP", quality=88, method=6)
    try:
        os.remove(prev_tmp)
    except OSError:
        pass

    if ARTIFACT_DIR:
        os.makedirs(ARTIFACT_DIR, exist_ok=True)
        floor.hide_render = False
        shoot(os.path.join(ARTIFACT_DIR, "rcflug_studio_hero.png"), (8.8, 7.4, 3.0), (0.0, -0.3, 1.45), 46.0, 1280, 720, transparent=False)

        tiles = [
            ((3.6, 4.9, 2.05), (0.2, 2.25, 1.80), 48.0),    # Glow engine, tuned muffler, wood prop & red spinner
            ((5.6, 2.2, 1.35), (0.0, 0.35, 1.90), 40.0),    # High wing, cabin glazing, struts & rubber bands
            ((-3.8, 2.6, 1.15), (0.0, 0.90, 0.70), 46.0),   # Bent aluminum landing gear & balloon tires
            ((-7.8, -7.4, 3.25), (0.0, -0.60, 1.45), 44.0), # 3/4 rear silhouette, tail, D-OMGA & wing striping
        ]
        imgs = []
        for idx, (cl, ct, ln) in enumerate(tiles):
            tp = os.path.join(tempfile.gettempdir(), f"rcflug_tile_{idx}.png")
            shoot(tp, cl, ct, ln, 640, 360, transparent=False)
            imgs.append(Image.open(tp).convert("RGB"))
            try:
                os.remove(tp)
            except OSError:
                pass
        sheet = Image.new("RGB", (1280, 720), (20, 22, 26))
        sheet.paste(imgs[0], (0, 0))
        sheet.paste(imgs[1], (640, 0))
        sheet.paste(imgs[2], (0, 360))
        sheet.paste(imgs[3], (640, 360))
        sheet.save(os.path.join(ARTIFACT_DIR, "rcflug_studio_closeup.png"))
        print("[rcflug] Saved hero + closeup proof sheet to", ARTIFACT_DIR)


def main():
    cycles_utils.clear_scene()
    with tempfile.TemporaryDirectory() as tex_dir:
        tex_files = generate_textures(tex_dir)
        mats = {
            "rumpf": make_mat("RC_Rumpf", tex_dir, tex_files["rumpf"], coat=0.40),
            "fluegel": make_mat("RC_Fluegel", tex_dir, tex_files["fluegel"], coat=0.38),
            "kabine": make_mat("RC_Kabine", tex_dir, tex_files["kabine"], coat=0.55),
            "metall": make_mat("RC_Metall", tex_dir, tex_files["metall"], coat=0.25),
            "rad": make_mat("RC_Rad", tex_dir, tex_files["rad"]),
        }
        objs = build_rcflug(mats)
        export_omegasim(objs)
        render_showcases(objs)


if __name__ == "__main__":
    main()
