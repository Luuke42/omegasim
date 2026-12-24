#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA / Film-Reference Blender 5.3 generator for the P-51D Mustang RC airplane
in OmegaSim (img/autos/rcflug_p51/).

Exports:
  - img/autos/rcflug_p51/auto.bin   (float32 <8f verts + uint16 <H indices)
  - img/autos/rcflug_p51/auto.json  (OmegaSim metadata, flugzeug=True, prop, fahrwerk, physik, steckbrief)
  - img/autos/rcflug_p51/*.webp     (compact runtime albedo textures with panel lines, rivets, markings)
  - img/autos/rcflug_p51/vorschau.webp (640x360 Cycles 3/4 hero on OmegaSim studio gradient)
  - img/autos/rcflug_p51/LIZENZ.txt
  - <artifact_dir>/p51_studio_hero.png    (1280x720 Cycles hero render)
  - <artifact_dir>/p51_studio_closeup.png (1280x720 2x2 Cycles close-up proof sheet)

Coordinate contract (determinant +1, preserves winding and normals):
  App (+X left, +Y up, +Z front) <-> Blender (-X right, +Y front, +Z up)
    bl = (-ax, az, ay)
    app = (-bx, bz, by)
    v_app = 1.0 - v_bl

Usage:
  blender --background --python tools/blender_rcflug_p51.py -- [artifact_dir]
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

OUT_DIR = os.path.join(REPO, "img", "autos", "rcflug_p51")
ARTIFACT_DIR = None
if "--" in sys.argv:
    _args = sys.argv[sys.argv.index("--") + 1:]
    if _args:
        ARTIFACT_DIR = _args[0]

# Exact flight envelope / landing gear contract (app meters)
SPAN = 9.68
HALF_SPAN = SPAN * 0.5
PROP_HUB = (0.0, 0.24, 3.12)
PROP_R = 1.32
MAIN_NABE = (1.25, -1.28, 1.05)
MAIN_R = 0.38
MAIN_B = 0.20
TAIL_NABE = (0.0, -0.22, -4.20)
TAIL_R = 0.16
TAIL_B = 0.09
MAX_VERTS_PER_PART = 65535


def to_bl(p):
    """App (ax, ay, az) -> Blender (bx, by, bz) = (-ax, az, ay)."""
    return Vector((-float(p[0]), float(p[2]), float(p[1])))


def bl_to_app_arr(P):
    out = np.empty_like(P, dtype=np.float32)
    out[:, 0] = -P[:, 0]
    out[:, 1] = P[:, 2]
    out[:, 2] = P[:, 1]
    return out


# ---------------------------------------------------------------------------
# Procedural PBR Texture Generators (Albedo + Normal + Roughness + Metallic)
# ---------------------------------------------------------------------------

def _fbm(h, w, freqs=(4, 12, 32, 64), seed=42):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp, tot = 0.5, 0.0
    yy = np.arange(h, dtype=np.float32)
    xx = np.arange(w, dtype=np.float32)
    for f in freqs:
        g = rng.random((f, f), dtype=np.float32)
        fy, fx = yy * (f / h), xx * (f / w)
        yi, xi = np.floor(fy).astype(np.int32), np.floor(fx).astype(np.int32)
        ty, tx = fy - yi, fx - xi
        sy, sx = ty * ty * (3.0 - 2.0 * ty), tx * tx * (3.0 - 2.0 * tx)
        y0, y1 = yi % f, (yi + 1) % f
        x0, x1 = xi % f, (xi + 1) % f
        a = g[np.ix_(y0, x0)] + (g[np.ix_(y0, x1)] - g[np.ix_(y0, x0)]) * sx[None, :]
        b = g[np.ix_(y1, x0)] + (g[np.ix_(y1, x1)] - g[np.ix_(y1, x0)]) * sx[None, :]
        acc += (a + (b - a) * sy[:, None]) * amp
        tot += amp
        amp *= 0.5
    return acc / max(tot, 1e-6)


def _height_to_normal(height, strength=3.0):
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv_l * 0.5 + 0.5, ny * inv_l * 0.5 + 0.5, nz * inv_l * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _load_font(size):
    for fp in (
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\seguisb.ttf",
        r"C:\Windows\Fonts\consolab.ttf",
    ):
        if os.path.isfile(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _draw_rivet_row(hdr, adr, pts, radius=1.2, dark=(135, 140, 146)):
    for (x, y) in pts:
        hdr.ellipse([x - radius, y - radius, x + radius, y + radius], fill=82)
        adr.ellipse([x - radius * 0.8, y - radius * 0.8, x + radius * 0.8, y + radius * 0.8], fill=dark)


def generate_textures(tex_dir):
    """Creates runtime WebP albedos in OUT_DIR and full PBR maps in tex_dir."""
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(tex_dir, exist_ok=True)
    paths = {}

    # 1. Fuselage skin (1024x1024)
    # UV mapping on fuselage loft:
    #   u = longitudinal station: 0.0 = tail (z=-4.85) .. 1.0 = nose (z=3.06)
    #   v_app = circumferential: 0.0 = top centerline, 0.25 = side (+X left), 0.50 = bottom, 0.75 = side (-X right), 1.0 = top
    W, H = 1024, 1024
    noise_lo = _fbm(H, W, (4, 8, 20, 48), seed=101)
    noise_hi = _fbm(H, W, (24, 64, 128), seed=102)
    # Brushed aluminum grain running along u (lengthwise)
    brush = np.mean(_fbm(H, W, (8, 32, 96), seed=103), axis=1, keepdims=True)
    brush = brush * 0.35 + noise_hi * 0.65

    base = np.full((H, W, 3), [198.0, 204.0, 212.0], dtype=np.float32)
    rough = np.full((H, W), 0.26, dtype=np.float32)
    metal = np.full((H, W), 0.90, dtype=np.float32)
    height = np.full((H, W), 140.0, dtype=np.float32)

    # Subtle per-panel aluminum tonal variation (characteristic natural-metal P-51 look)
    u_seams = [0, 96, 190, 286, 382, 478, 574, 668, 756, 842, 922, 1024]
    v_seams = [0, 120, 256, 388, 512, 636, 768, 904, 1024]
    rng = np.random.default_rng(77)
    for iu in range(len(u_seams) - 1):
        for iv in range(len(v_seams) - 1):
            tone = rng.uniform(-16.0, 14.0)
            r_shift = rng.uniform(-0.04, 0.05)
            u0, u1 = u_seams[iu], u_seams[iu + 1]
            v0, v1 = v_seams[iv], v_seams[iv + 1]
            base[v0:v1, u0:u1] += tone
            rough[v0:v1, u0:u1] = np.clip(rough[v0:v1, u0:u1] + r_shift, 0.16, 0.38)

    base += (brush[..., None] - 0.5) * 18.0 + (noise_lo[..., None] - 0.5) * 12.0
    alb_img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB")
    h_img = Image.fromarray(np.clip(height, 0, 255).astype(np.uint8), "L")
    r_img = Image.fromarray(np.clip(rough * 255.0, 0, 255).astype(np.uint8), "L")
    m_img = Image.fromarray(np.clip(metal * 255.0, 0, 255).astype(np.uint8), "L")

    adr, hdr, rdr, mdr = ImageDraw.Draw(alb_img), ImageDraw.Draw(h_img), ImageDraw.Draw(r_img), ImageDraw.Draw(m_img)

    # Painted livery elements
    # Checkered red/yellow nose band (u: 0.87..1.00)
    cs = 32
    x_nose = int(W * 0.865)
    for iy, y in enumerate(range(0, H, cs)):
        for ix, x in enumerate(range(x_nose, W, cs)):
            col = (196, 30, 28) if ((ix + iy) % 2 == 0) else (238, 194, 34)
            adr.rectangle([x, y, x + cs, y + cs], fill=col)
            rdr.rectangle([x, y, x + cs, y + cs], fill=72)
            mdr.rectangle([x, y, x + cs, y + cs], fill=28)

    # Forward red nose cowl trim stripe (u: 0.845..0.865)
    adr.rectangle([int(W * 0.845), 0, x_nose, H], fill=(182, 24, 24))
    rdr.rectangle([int(W * 0.845), 0, x_nose, H], fill=68)
    mdr.rectangle([int(W * 0.845), 0, x_nose, H], fill=25)

    # Olive-drab matte anti-glare strip on upper nose spine (near v=0 and v=1, u=0.66..0.98)
    for y0, y1 in ((0, 92), (H - 92, H)):
        adr.rectangle([int(W * 0.65), y0, W, y1], fill=(54, 62, 42))
        rdr.rectangle([int(W * 0.65), y0, W, y1], fill=195)
        mdr.rectangle([int(W * 0.65), y0, W, y1], fill=10)

    # Rear black/white D-Day invasion stripes (lower half rear fuselage, u: 0.25..0.41)
    stripes = [(0.250, 0.282, (240, 240, 236)), (0.282, 0.314, (22, 24, 26)),
               (0.314, 0.346, (240, 240, 236)), (0.346, 0.378, (22, 24, 26)),
               (0.378, 0.410, (240, 240, 236))]
    for u0, u1, col in stripes:
        xa, xb = int(W * u0), int(W * u1)
        # Wrap around full lower-to-mid rear fuselage
        adr.rectangle([xa, 210, xb, 814], fill=col)
        rdr.rectangle([xa, 210, xb, 814], fill=115)
        mdr.rectangle([xa, 210, xb, 814], fill=12)

    # Red theatre tail stripe & bold dark racing accent stripe along mid fuselage
    adr.rectangle([int(W * 0.08), 0, int(W * 0.14), H], fill=(192, 28, 28))
    rdr.rectangle([int(W * 0.08), 0, int(W * 0.14), H], fill=78)
    mdr.rectangle([int(W * 0.08), 0, int(W * 0.14), H], fill=20)
    for yc in (256, 768):
        adr.rectangle([int(W * 0.14), yc - 14, int(W * 0.845), yc + 14], fill=(192, 28, 28))
        adr.rectangle([int(W * 0.14), yc - 19, int(W * 0.845), yc - 15], fill=(238, 194, 34))
        adr.rectangle([int(W * 0.14), yc + 15, int(W * 0.845), yc + 19], fill=(238, 194, 34))
        rdr.rectangle([int(W * 0.14), yc - 19, int(W * 0.845), yc + 19], fill=75)
        mdr.rectangle([int(W * 0.14), yc - 19, int(W * 0.845), yc + 19], fill=22)

    # Squadron / Race Numeral "42" on both rear sides (correctly oriented left-to-right on each flank!)
    # On left side (+X, v~0.25): nose is RIGHT (+u), tail LEFT (-u) -> text drawn upright normally reads RIGHT-to-LEFT?
    # Wait: viewing left (+X) flank from outside (+X looking -X), forward (+Z, +u) is on the LEFT, tail (-Z, -u) is on the RIGHT!
    # So +u runs RIGHT->LEFT visually on +X side -> FLIP_LEFT_RIGHT needed on +X side so text reads left-to-right!
    # Viewing right (-X) flank from outside (-X looking +X), forward (+Z, +u) is on the RIGHT -> normal upright text reads left-to-right,
    # and since v goes top(0)->left(0.25)->bot(0.5)->right(0.75)->top(1.0), +v runs DOWN on +X and UP on -X -> FLIP_TOP_BOTTOM needed on -X!
    font_big = _load_font(86)
    font_sm = _load_font(20)
    num_base = Image.new("RGBA", (220, 120), (0, 0, 0, 0))
    nb_d = ImageDraw.Draw(num_base)
    nb_d.text((16, 8), "42", font=font_big, fill=(24, 26, 30, 255), stroke_width=4, stroke_fill=(242, 244, 246, 255))
    num_left = num_base.transpose(Image.FLIP_LEFT_RIGHT)
    alb_img.paste(num_left, (int(W * 0.315) - 65, 256 - 102), num_left)
    num_right = num_base.transpose(Image.FLIP_TOP_BOTTOM)
    alb_img.paste(num_right, (int(W * 0.315) - 65, 768 - 18), num_right)

    # Rescue stencil near cockpit (oriented cleanly left-to-right on both flanks!)
    res_base = Image.new("RGBA", (110, 32), (0, 0, 0, 0))
    ImageDraw.Draw(res_base).text((4, 4), "RESCUE", font=font_sm, fill=(180, 28, 26, 255))
    res_left = res_base.transpose(Image.FLIP_LEFT_RIGHT)
    alb_img.paste(res_left, (int(W * 0.60), 192), res_left)
    res_right = res_base.transpose(Image.FLIP_TOP_BOTTOM)
    alb_img.paste(res_right, (int(W * 0.60), 800), res_right)

    # Crisp panel seams & rivet rows
    for x in u_seams[1:-1]:
        adr.line([(x, 0), (x, H)], fill=(86, 90, 96), width=2)
        hdr.line([(x, 0), (x, H)], fill=48, width=2)
        rdr.line([(x, 0), (x, H)], fill=150, width=2)
        pts = [(x - 7, y) for y in range(12, H, 18)] + [(x + 7, y) for y in range(12, H, 18)]
        _draw_rivet_row(hdr, adr, pts, radius=1.2)
    for y in v_seams[1:-1]:
        adr.line([(0, y), (W, y)], fill=(96, 100, 108), width=2)
        hdr.line([(0, y), (W, y)], fill=58, width=2)
        pts = [(x, y - 7) for x in range(12, W, 20)] + [(x, y + 7) for x in range(12, W, 20)]
        _draw_rivet_row(hdr, adr, pts, radius=1.1)

    # Exhaust soot streaking behind exhaust channels (u: 0.56..0.77, around v=0.22 and 0.78)
    soot = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(soot)
    for yc in (225, 799):
        sd.polygon([
            (int(W * 0.78), yc - 22),
            (int(W * 0.78), yc + 22),
            (int(W * 0.52), yc + 42),
            (int(W * 0.52), yc - 42),
        ], fill=(38, 32, 26, 95))
    soot = soot.filter(ImageFilter.GaussianBlur(14))
    alb_img = Image.alpha_composite(alb_img.convert("RGBA"), soot).convert("RGB")

    # Apply subtle baked AO along belly / radiator junction
    alb_np = np.asarray(alb_img, dtype=np.float32)
    yy = np.linspace(0, 1, H)[:, None]
    belly_ao = 1.0 - 0.14 * np.exp(-((yy - 0.5) / 0.12) ** 2)
    alb_np *= belly_ao[..., None]
    alb_img = Image.fromarray(np.clip(alb_np, 0, 255).astype(np.uint8), "RGB")

    h_arr = np.asarray(h_img, dtype=np.float32) / 255.0 + (brush - 0.5) * 0.03
    nrm_img = Image.fromarray(_height_to_normal(h_arr, strength=4.2), "RGB")

    alb_img.save(os.path.join(OUT_DIR, "p51_rumpf.webp"), "WEBP", quality=88, method=6)
    alb_img.save(os.path.join(tex_dir, "p51_rumpf_alb.png"))
    nrm_img.save(os.path.join(tex_dir, "p51_rumpf_nrm.png"))
    r_img.save(os.path.join(tex_dir, "p51_rumpf_rgh.png"))
    m_img.save(os.path.join(tex_dir, "p51_rumpf_met.png"))
    paths["rumpf"] = ("p51_rumpf.webp", "p51_rumpf_alb.png", "p51_rumpf_nrm.png", "p51_rumpf_rgh.png", "p51_rumpf_met.png")

    # 2. Wing / Tailplane skin (1024x1024)
    # UV mapping: u = span fraction (0=root, 1=tip), v_app = chord (0=leading edge, 0.5=trailing edge top, 1=bottom LE)
    # Or simple 0=LE .. 1=TE with v in [0,0.49] top, [0.51,1.0] bottom!
    wn_lo = _fbm(H, W, (6, 16, 48), seed=201)
    wn_hi = _fbm(H, W, (24, 64, 128), seed=202)
    wbase = np.full((H, W, 3), [202.0, 207.0, 214.0], dtype=np.float32)
    wrough = np.full((H, W), 0.25, dtype=np.float32)
    wmetal = np.full((H, W), 0.90, dtype=np.float32)
    wh = np.full((H, W), 140.0, dtype=np.float32)

    w_u_seams = [0, 128, 256, 384, 512, 640, 768, 896, 1024]
    w_v_seams = [0, 140, 270, 390, 512, 640, 768, 890, 1024]
    for iu in range(len(w_u_seams) - 1):
        for iv in range(len(w_v_seams) - 1):
            t = rng.uniform(-14.0, 12.0)
            wbase[w_v_seams[iv]:w_v_seams[iv + 1], w_u_seams[iu]:w_u_seams[iu + 1]] += t
            wrough[w_v_seams[iv]:w_v_seams[iv + 1], w_u_seams[iu]:w_u_seams[iu + 1]] += rng.uniform(-0.04, 0.04)
    wbase += (wn_lo[..., None] - 0.5) * 14.0 + (wn_hi[..., None] - 0.5) * 10.0

    wa_img = Image.fromarray(np.clip(wbase, 0, 255).astype(np.uint8), "RGB")
    wh_img = Image.fromarray(np.clip(wh, 0, 255).astype(np.uint8), "L")
    wr_img = Image.fromarray(np.clip(wrough * 255.0, 0, 255).astype(np.uint8), "L")
    wm_img = Image.fromarray(np.clip(wmetal * 255.0, 0, 255).astype(np.uint8), "L")
    wadr, whdr, wrdr, wmdr = ImageDraw.Draw(wa_img), ImageDraw.Draw(wh_img), ImageDraw.Draw(wr_img), ImageDraw.Draw(wm_img)

    # D-Day black/white invasion stripes on inner wing (u: 0.14..0.42, both top & bottom)
    wstripes = [(0.14, 0.196, (240, 240, 236)), (0.196, 0.252, (22, 24, 26)),
                (0.252, 0.308, (240, 240, 236)), (0.308, 0.364, (22, 24, 26)),
                (0.364, 0.420, (240, 240, 236))]
    for u0, u1, col in wstripes:
        wadr.rectangle([int(W * u0), 0, int(W * u1), H], fill=col)
        wrdr.rectangle([int(W * u0), 0, int(W * u1), H], fill=112)
        wmdr.rectangle([int(W * u0), 0, int(W * u1), H], fill=14)

    # Red racing wingtip accent band (u: 0.89..1.00)
    wadr.rectangle([int(W * 0.89), 0, W, H], fill=(192, 28, 28))
    wrdr.rectangle([int(W * 0.89), 0, W, H], fill=72)
    wmdr.rectangle([int(W * 0.89), 0, W, H], fill=24)

    # Yellow leading-edge recognition stripe on outer wing (u: 0.42..0.89)
    for y0, y1 in ((0, 38), (512, 550)):
        wadr.rectangle([int(W * 0.42), y0, int(W * 0.89), y1], fill=(238, 194, 34))
        wrdr.rectangle([int(W * 0.42), y0, int(W * 0.89), y1], fill=76)
        wmdr.rectangle([int(W * 0.42), y0, int(W * 0.89), y1], fill=20)

    # Crisp panel lines, gun bay access hatches, rivet rows
    for x in w_u_seams[1:-1]:
        wadr.line([(x, 0), (x, H)], fill=(86, 90, 96), width=2)
        whdr.line([(x, 0), (x, H)], fill=48, width=2)
        _draw_rivet_row(whdr, wadr, [(x - 6, y) for y in range(16, H, 22)] + [(x + 6, y) for y in range(16, H, 22)], 1.0)
    for y in w_v_seams[1:-1]:
        wadr.line([(0, y), (W, y)], fill=(88, 92, 98), width=2)
        whdr.line([(0, y), (W, y)], fill=52, width=2)
    # Dark control-surface hinge shadow line at c ~ 0.74
    for y_hinge in (int(512 * 0.74), int(512 + 512 * 0.74)):
        wadr.line([(0, y_hinge), (W, y_hinge)], fill=(45, 48, 52), width=3)
        whdr.line([(0, y_hinge), (W, y_hinge)], fill=18, width=3)

    wnrm_img = Image.fromarray(_height_to_normal(np.asarray(wh_img, np.float32) / 255.0 + (wn_hi - 0.5) * 0.025, 4.0), "RGB")
    wa_img.save(os.path.join(OUT_DIR, "p51_fluegel.webp"), "WEBP", quality=88, method=6)
    wa_img.save(os.path.join(tex_dir, "p51_fluegel_alb.png"))
    wnrm_img.save(os.path.join(tex_dir, "p51_fluegel_nrm.png"))
    wr_img.save(os.path.join(tex_dir, "p51_fluegel_rgh.png"))
    wm_img.save(os.path.join(tex_dir, "p51_fluegel_met.png"))
    paths["fluegel"] = ("p51_fluegel.webp", "p51_fluegel_alb.png", "p51_fluegel_nrm.png", "p51_fluegel_rgh.png", "p51_fluegel_met.png")

    # 3. Detail / Metal / Cockpit / Prop / Spinner Atlas (512x512, 4x4 grid of materials)
    # Tile (col, row) where row=0 is top of image (v_app in [row*0.25, (row+1)*0.25]):
    #   (0,0): Brushed steel / oleo strut         (1,0): Bright chrome piston
    #   (2,0): Dark anodized gunmetal / frame     (3,0): Burnt bronze/iron exhaust stack
    #   (0,1): Matte black prop blade             (1,1): Prop yellow safety tip stripe
    #   (2,1): Red painted spinner                (3,1): White spinner back band
    #   (0,2): Dark cockpit interior / olive seat (1,2): Instrument panel dial cluster
    #   (2,2): Recessed dark radiator matrix      (3,2): Wingtip nav red lens
    #   (0,3): Wingtip nav green lens             (1,3): Leather seat / headrest
    #   (2,3): Aluminum strut bay door            (3,3): Dark rubber / boot
    D = 512
    da = Image.new("RGB", (D, D), (80, 82, 86))
    dr_m = Image.new("L", (D, D), 120)
    dm_m = Image.new("L", (D, D), 128)
    dh_m = Image.new("L", (D, D), 128)
    dd, drd, dmd, dhd = ImageDraw.Draw(da), ImageDraw.Draw(dr_m), ImageDraw.Draw(dm_m), ImageDraw.Draw(dh_m)

    tiles = {
        (0, 0): ((165, 170, 178), 75, 225),
        (1, 0): ((232, 236, 240), 22, 250),
        (2, 0): ((42, 45, 50), 115, 170),
        (3, 0): ((72, 50, 38), 168, 165),
        (0, 1): ((26, 28, 32), 148, 40),
        (1, 1): ((238, 194, 30), 82, 20),
        (2, 1): ((194, 26, 26), 62, 28),
        (3, 1): ((238, 240, 242), 68, 24),
        (0, 2): ((38, 44, 36), 210, 18),
        (1, 2): ((22, 24, 28), 140, 40),
        (2, 2): ((28, 30, 34), 190, 180),
        (3, 2): ((225, 28, 28), 32, 10),
        (0, 3): ((28, 210, 56), 32, 10),
        (1, 3): ((84, 52, 34), 210, 0),
        (2, 3): ((196, 202, 210), 66, 230),
        (3, 3): ((24, 25, 28), 225, 0),
    }
    ts = D // 4
    for (cx, cy), (rgb, rg, mt) in tiles.items():
        x0, y0 = cx * ts, cy * ts
        dd.rectangle([x0, y0, x0 + ts, y0 + ts], fill=rgb)
        drd.rectangle([x0, y0, x0 + ts, y0 + ts], fill=rg)
        dmd.rectangle([x0, y0, x0 + ts, y0 + ts], fill=mt)
    # Add instrument dials in (1,2)
    ix0, iy0 = 1 * ts, 2 * ts
    for dy_i in (28, 66, 102):
        for dx_i in (28, 64, 100):
            dd.ellipse([ix0 + dx_i - 13, iy0 + dy_i - 13, ix0 + dx_i + 13, iy0 + dy_i + 13], fill=(14, 16, 18), outline=(145, 150, 156), width=2)
            dd.line([(ix0 + dx_i, iy0 + dy_i), (ix0 + dx_i + 7, iy0 + dy_i - 6)], fill=(235, 238, 220), width=2)
    # Radiator louver grille lines in (2,2)
    rx0, ry0 = 2 * ts, 2 * ts
    for gy in range(ry0 + 6, ry0 + ts, 8):
        dd.line([(rx0, gy), (rx0 + ts, gy)], fill=(10, 11, 13), width=4)
        dhd.line([(rx0, gy), (rx0 + ts, gy)], fill=40, width=4)

    dnrm = Image.fromarray(_height_to_normal(np.asarray(dh_m, np.float32) / 255.0, 4.0), "RGB")
    da.save(os.path.join(OUT_DIR, "p51_metall.webp"), "WEBP", quality=88, method=6)
    da.save(os.path.join(tex_dir, "p51_metall_alb.png"))
    dnrm.save(os.path.join(tex_dir, "p51_metall_nrm.png"))
    dr_m.save(os.path.join(tex_dir, "p51_metall_rgh.png"))
    dm_m.save(os.path.join(tex_dir, "p51_metall_met.png"))
    paths["metall"] = ("p51_metall.webp", "p51_metall_alb.png", "p51_metall_nrm.png", "p51_metall_rgh.png", "p51_metall_met.png")

    # 4. Wheel / Tire Texture (512x512): left half = tire rubber tread, right half = multi-hole warbird wheel rim
    tw = 512
    ta = Image.new("RGB", (tw, tw), (28, 29, 32))
    th_img = Image.new("L", (tw, tw), 130)
    tr_img = Image.new("L", (tw, tw), 215)
    tm_img = Image.new("L", (tw, tw), 0)
    tad, thd, trd, tmd = ImageDraw.Draw(ta), ImageDraw.Draw(th_img), ImageDraw.Draw(tr_img), ImageDraw.Draw(tm_img)
    # Tread diamonds on left half (u: 0..0.5)
    for y in range(0, tw, 24):
        for x in (20, 62, 104, 146, 188, 224):
            tad.rectangle([x, y, x + 22, y + 12], fill=(16, 17, 19))
            thd.rectangle([x, y, x + 22, y + 12], fill=55)
    # Warbird diamond-pattern / 8-hole metallic rim centered in right half (cx=384, cy=256, r=120)
    tad.rectangle([256, 0, 512, 512], fill=(176, 182, 190))
    trd.rectangle([256, 0, 512, 512], fill=72)
    tmd.rectangle([256, 0, 512, 512], fill=228)
    rcx, rcy = 384, 256
    tad.ellipse([rcx - 118, rcy - 118, rcx + 118, rcy + 118], outline=(98, 102, 110), width=6)
    tad.ellipse([rcx - 92, rcy - 92, rcx + 92, rcy + 92], fill=(162, 168, 176), outline=(80, 84, 90), width=4)
    # 4 high-contrast oval cooling slots so rotation is unmistakable!
    for k in range(4):
        ang = k * (math.pi * 0.5)
        hx = rcx + math.cos(ang) * 58
        hy = rcy + math.sin(ang) * 58
        tad.ellipse([hx - 20, hy - 20, hx + 20, hy + 20], fill=(32, 34, 38), outline=(72, 76, 82), width=3)
        thd.ellipse([hx - 20, hy - 20, hx + 20, hy + 20], fill=30)
    # Center grease cap + bolt ring
    tad.ellipse([rcx - 24, rcy - 24, rcx + 24, rcy + 24], fill=(120, 126, 134), outline=(58, 60, 66), width=3)
    for k in range(8):
        ang = k * (math.pi * 0.25)
        bx = rcx + math.cos(ang) * 32
        by = rcy + math.sin(ang) * 32
        tad.ellipse([bx - 3, by - 3, bx + 3, by + 3], fill=(48, 50, 56))
    tnrm = Image.fromarray(_height_to_normal(np.asarray(th_img, np.float32) / 255.0, 5.0), "RGB")
    ta.save(os.path.join(OUT_DIR, "p51_rad.webp"), "WEBP", quality=88, method=6)
    ta.save(os.path.join(tex_dir, "p51_rad_alb.png"))
    tnrm.save(os.path.join(tex_dir, "p51_rad_nrm.png"))
    tr_img.save(os.path.join(tex_dir, "p51_rad_rgh.png"))
    tm_img.save(os.path.join(tex_dir, "p51_rad_met.png"))
    paths["rad"] = ("p51_rad.webp", "p51_rad_alb.png", "p51_rad_nrm.png", "p51_rad_rgh.png", "p51_rad_met.png")

    # 5. Tinted bubble canopy glass texture (128x128)
    ga = Image.new("RGB", (128, 128), (168, 198, 218))
    ga.save(os.path.join(OUT_DIR, "p51_glas.webp"), "WEBP", quality=85, method=6)
    ga.save(os.path.join(tex_dir, "p51_glas_alb.png"))
    paths["glas"] = ("p51_glas.webp", "p51_glas_alb.png", None, None, None)

    # 6. RGBA Propeller Motion-Blur Disc (512x512)
    P = 512
    yy_p, xx_p = np.mgrid[0:P, 0:P].astype(np.float32)
    nx_p = (xx_p - (P - 1) * 0.5) / ((P - 1) * 0.5)
    ny_p = (yy_p - (P - 1) * 0.5) / ((P - 1) * 0.5)
    rad_p = np.sqrt(nx_p * nx_p + ny_p * ny_p)
    ang_p = np.arctan2(ny_p, nx_p)
    streak = 0.5 + 0.5 * np.cos(ang_p * 4.0)
    streak_w = 0.5 + 0.5 * np.cos(ang_p * 4.0 + 0.65)
    rgb_p = np.zeros((P, P, 3), dtype=np.float32)
    alp_p = np.zeros((P, P), dtype=np.float32)
    # Dark blurred blade sweep (r: 0.14..0.85)
    in_blade = (rad_p >= 0.14) & (rad_p <= 0.855)
    rgb_p[in_blade] = (np.array([28.0, 30.0, 34.0]) + streak[in_blade, None] * 14.0)
    fade_in = np.clip((rad_p - 0.14) / 0.04, 0.0, 1.0)
    fade_mid = np.clip(1.0 - (rad_p - 0.45) * 0.35, 0.68, 1.0)
    alp_p[in_blade] = (0.35 + 0.16 * streak[in_blade] + 0.04 * streak_w[in_blade]) * fade_in[in_blade] * fade_mid[in_blade]
    # Crisp yellow safety tip ring (r: 0.85..0.99)
    in_tip = (rad_p >= 0.848) & (rad_p <= 0.992)
    t_fade_in = np.clip((rad_p - 0.848) / 0.015, 0.0, 1.0)
    t_fade_out = np.clip((0.992 - rad_p) / 0.025, 0.0, 1.0)
    tip_mask = t_fade_in * t_fade_out
    tip_rgb = np.array([238.0, 194.0, 30.0], dtype=np.float32)
    rgb_p[in_tip] = rgb_p[in_tip] * (1.0 - tip_mask[in_tip, None]) + tip_rgb * tip_mask[in_tip, None]
    alp_p[in_tip] = np.maximum(alp_p[in_tip], (0.62 + 0.14 * streak[in_tip]) * tip_mask[in_tip])
    # Subtle outer metallic highlight gleam along blades
    rgba_p = np.concatenate([np.clip(rgb_p, 0, 255), np.clip(alp_p * 255.0, 0, 255)[..., None]], axis=-1).astype(np.uint8)
    pd_img = Image.fromarray(rgba_p, "RGBA")
    pd_img.save(os.path.join(OUT_DIR, "p51_propdisk.webp"), "WEBP", quality=92, method=6)
    pd_img.save(os.path.join(tex_dir, "p51_propdisk_alb.png"))
    paths["propdisk"] = ("p51_propdisk.webp", "p51_propdisk_alb.png", None, None, None)

    return paths


# ---------------------------------------------------------------------------
# BMesh Builders (in app coords converted cleanly to Blender via to_bl)
# ---------------------------------------------------------------------------

def tile_uv(col, row, u=0.5, v=0.5):
    """Map local tile [0,1] into 4x4 atlas in Blender UV space (v_bl = 1 - v_app)."""
    ua = (col + u) * 0.25
    va = (row + v) * 0.25
    return (ua, 1.0 - va)


def make_mat(name, tex_dir, files, metallic_default=0.0, roughness_default=0.4, coat=0.0, is_glass=False):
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
    else:
        bsdf.inputs["Roughness"].default_value = roughness_default

    if met_png:
        img_m = bpy.data.images.load(os.path.join(tex_dir, met_png), check_existing=True)
        img_m.colorspace_settings.name = "Non-Color"
        tn_m = nt.nodes.new("ShaderNodeTexImage")
        tn_m.image = img_m
        nt.links.new(tn_m.outputs["Color"], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Metallic"].default_value = metallic_default

    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if is_glass:
        bsdf.inputs["Alpha"].default_value = 0.34
        bsdf.inputs["Roughness"].default_value = 0.06
        bsdf.inputs["Metallic"].default_value = 0.05
        if "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = 0.72
        if "IOR" in bsdf.inputs:
            bsdf.inputs["IOR"].default_value = 1.49
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
    return mat


def finish_bmesh_obj(bm, name, mat, rolle, extra=None, smooth=True, sharp_angle_deg=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if sharp_angle_deg is not None:
        mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
        mod.use_edge_angle = True
        mod.split_angle = math.radians(sharp_angle_deg)
        mod.use_edge_sharp = False
    obj["os_name"] = name
    obj["os_rolle"] = rolle
    obj["os_gruppe"] = "auto"
    obj["os_tex"] = mat["os_tex"]
    if extra:
        obj["os_extra"] = json.dumps(extra)
    return obj


def _superellipse_ring(z, rx, y_top, y_bot, n_seg=32, power_top=2.2, power_bot=2.1, chin_bulge=0.0):
    """Build closed ring of points in app coords starting at top centerline (theta=0) going +X (left), bottom, -X (right)."""
    pts = []
    yc = 0.5 * (y_top + y_bot)
    ry_top = max(0.01, y_top - yc)
    ry_bot = max(0.01, yc - y_bot)
    for k in range(n_seg):
        th = 2.0 * math.pi * k / n_seg
        sx = math.sin(th)
        cy = math.cos(th)
        pw = power_top if cy >= 0.0 else power_bot
        ry = ry_top if cy >= 0.0 else ry_bot
        ax = math.copysign(abs(sx) ** (2.0 / pw), sx) * rx
        ay = yc + math.copysign(abs(cy) ** (2.0 / pw), cy) * ry
        if cy < -0.55 and chin_bulge > 0.0:
            f = (-cy - 0.55) / 0.45
            ay -= chin_bulge * (f * f)
        pts.append((ax, ay, z))
    return pts


def _add_loft(bm, uv_layer, rings, uv_fn, cap_start=True, cap_end=True, smooth=True):
    """Connect sequence of rings (each list of app-coord 3-tuples) with quads & UVs."""
    n_r = len(rings)
    n_s = len(rings[0])
    v_grid = [[bm.verts.new(to_bl(p)) for p in r] for r in rings]
    for ir in range(n_r - 1):
        for j in range(n_s):
            jn = (j + 1) % n_s
            f = bm.faces.new((v_grid[ir][j], v_grid[ir][jn], v_grid[ir + 1][jn], v_grid[ir + 1][j]))
            f.smooth = smooth
            uvs = [
                uv_fn(ir, j, n_r, n_s),
                uv_fn(ir, j + 1, n_r, n_s),
                uv_fn(ir + 1, j + 1, n_r, n_s),
                uv_fn(ir + 1, j, n_r, n_s),
            ]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
    if cap_start:
        c0 = sum((Vector(p) for p in rings[0]), Vector((0, 0, 0))) / n_s
        vc = bm.verts.new(to_bl(c0))
        for j in range(n_s):
            jn = (j + 1) % n_s
            f = bm.faces.new((vc, v_grid[0][jn], v_grid[0][j]))
            f.smooth = False
            for loop, uv in zip(f.loops, (uv_fn(0, j, n_r, n_s), uv_fn(0, j + 1, n_r, n_s), uv_fn(0, j, n_r, n_s))):
                loop[uv_layer].uv = uv
    if cap_end:
        c1 = sum((Vector(p) for p in rings[-1]), Vector((0, 0, 0))) / n_s
        vc = bm.verts.new(to_bl(c1))
        for j in range(n_s):
            jn = (j + 1) % n_s
            f = bm.faces.new((vc, v_grid[-1][j], v_grid[-1][jn]))
            f.smooth = False
            for loop, uv in zip(f.loops, (uv_fn(n_r - 1, j, n_r, n_s), uv_fn(n_r - 1, j, n_r, n_s), uv_fn(n_r - 1, j + 1, n_r, n_s))):
                loop[uv_layer].uv = uv


def _add_box_uv(bm, uv_layer, p0, p1, uv_rect, smooth=False):
    """Axis-aligned box in app coords from p0 to p1 with tiled UV."""
    x0, y0, z0 = p0
    x1, y1, z1 = p1
    corners = [
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
    ]
    vs = [bm.verts.new(to_bl(c)) for c in corners]
    faces = [
        (0, 3, 2, 1), (4, 5, 6, 7),
        (0, 1, 5, 4), (2, 3, 7, 6),
        (1, 2, 6, 5), (0, 4, 7, 3),
    ]
    u0, v0, u1, v1 = uv_rect
    for idx in faces:
        f = bm.faces.new([vs[i] for i in idx])
        f.smooth = smooth
        for lp, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
            lp[uv_layer].uv = uv


def _add_tube(bm, uv_layer, pts, radii, n_seg, uv_fn, cap_start=True, cap_end=True):
    """Extrude circular tube along polyline of app coords with twist-free parallel-transport frames."""
    rings = []
    n_p = len(pts)
    if n_p < 2:
        return
    T_prev = (Vector(pts[1]) - Vector(pts[0])).normalized()
    up = Vector((0, 0, 1)) if abs(T_prev.z) < 0.85 else Vector((0, 1, 0))
    U = T_prev.cross(up).normalized()
    V = T_prev.cross(U).normalized()
    for i, p in enumerate(pts):
        P = Vector(p)
        if i == 0:
            T = T_prev
        elif i == n_p - 1:
            T = (P - Vector(pts[-2])).normalized()
        else:
            T = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        if i > 0:
            q = T_prev.rotation_difference(T)
            U = (q @ U).normalized()
            U = (U - T * U.dot(T)).normalized()
            V = T.cross(U).normalized()
            T_prev = T
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        ring = []
        for k in range(n_seg):
            a = 2.0 * math.pi * k / n_seg
            q = P + (U * math.cos(a) + V * math.sin(a)) * r
            ring.append((q.x, q.y, q.z))
        rings.append(ring)
    _add_loft(bm, uv_layer, rings, uv_fn, cap_start=cap_start, cap_end=cap_end, smooth=True)


def _add_plate(bm, uv_layer, quad_pts, thickness, normal_dir, uv_rect):
    """Extruded beveled-feeling flat panel from 4 ordered app coords."""
    n = Vector(normal_dir).normalized()
    v0 = [bm.verts.new(to_bl(Vector(p) - n * (thickness * 0.5))) for p in quad_pts]
    v1 = [bm.verts.new(to_bl(Vector(p) + n * (thickness * 0.5))) for p in quad_pts]
    u0, v_0, u1, v_1 = uv_rect
    for vs in (v1, v0[::-1]):
        f = bm.faces.new(vs)
        f.smooth = False
        for lp, uv in zip(f.loops, ((u0, v_0), (u1, v_0), (u1, v_1), (u0, v_1))):
            lp[uv_layer].uv = uv
    for i in range(4):
        inext = (i + 1) % 4
        f = bm.faces.new((v0[i], v0[inext], v1[inext], v1[i]))
        f.smooth = False
        for lp in f.loops:
            lp[uv_layer].uv = (0.5 * (u0 + u1), 0.5 * (v_0 + v_1))


def naca_airfoil(n_half=14, thickness=0.14, camber=0.018, p_camber=0.40):
    """Returns closed airfoil points (c in [0,1], z_norm thickness) from LE -> upper -> TE -> lower -> LE."""
    # Cosine clustering for smooth leading edge & crisp trailing edge
    betas = [math.pi * i / n_half for i in range(n_half + 1)]
    xs = [0.5 * (1.0 - math.cos(b)) for b in betas]
    upper, lower = [], []
    for x in xs:
        yt = 5.0 * thickness * (0.2969 * math.sqrt(max(x, 0.0)) - 0.1260 * x - 0.3516 * x**2 + 0.2843 * x**3 - 0.1015 * x**4)
        if x < p_camber:
            yc = camber / (p_camber**2) * (2.0 * p_camber * x - x**2)
        else:
            yc = camber / ((1.0 - p_camber)**2) * ((1.0 - 2.0 * p_camber) + 2.0 * p_camber * x - x**2)
        upper.append((x, yc + yt))
        lower.append((x, yc - yt))
    return upper, lower


def _airfoil_slice_pts(upper, lower, c0, c1, x_pos, y_mid, z_le, z_te, thickness_scale=1.0, twist_deg=0.0):
    """Interpolate airfoil slice spanning chord fraction [c0, c1]. Returns list of (ax, ay, az)."""
    chord = z_le - z_te
    tw = math.radians(twist_deg)
    ct, st = math.cos(tw), math.sin(tw)
    zc = z_le - 0.25 * chord

    def interp(curve, c):
        for i in range(len(curve) - 1):
            x0, y0 = curve[i]
            x1, y1 = curve[i + 1]
            if x0 <= c <= x1 or i == len(curve) - 2:
                t = (c - x0) / max(1e-6, x1 - x0)
                return y0 + (y1 - y0) * max(0.0, min(1.0, t))
        return curve[-1][1]

    def xform(c, yn):
        z0 = z_le - c * chord
        y0 = yn * chord * thickness_scale
        dz = z0 - zc
        return (x_pos, y_mid + y0 * ct + dz * st, zc + dz * ct - y0 * st)

    # Fixed vertex count loop across [c0, c1]: LE(c0) -> upper -> TE(c1) -> lower -> LE(c0)
    n_c = 14 if (c1 - c0) > 0.5 else 8
    cs = [c0 + (c1 - c0) * (0.5 * (1.0 - math.cos(math.pi * i / n_c))) for i in range(n_c + 1)]
    pts = [xform(c, interp(upper, c)) for c in cs]
    pts += [xform(c, interp(lower, c)) for c in reversed(cs[1:-1])]
    return pts


def build_p51(tex_dir, mats):
    objs = []
    Z_MIN, Z_MAX = -4.85, 3.06

    def fus_uv(z_val, j, n_s):
        u = max(0.0, min(1.0, (z_val - Z_MIN) / (Z_MAX - Z_MIN)))
        v_app = j / float(n_s)
        return (u, 1.0 - v_app)

    # 1. Rumpf (sculpted 32-segment P-51D fuselage + Meredith radiator belly scoop + chin scoop + wing fillets)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # (z, rx, y_top, y_bot, p_top, p_bot, chin_bulge)
    stations = [
        (-4.85, 0.055, 0.44, 0.24, 2.0, 2.0, 0.00),
        (-4.35, 0.145, 0.56, 0.12, 2.0, 2.0, 0.00),
        (-3.60, 0.245, 0.64, -0.02, 2.1, 2.1, 0.00),
        (-2.70, 0.340, 0.69, -0.18, 2.2, 2.1, 0.02),
        (-1.85, 0.405, 0.72, -0.34, 2.3, 2.2, 0.04),
        (-1.22, 0.445, 0.73, -0.44, 2.4, 2.3, 0.06),
        (-0.80, 0.465, 0.69, -0.49, 2.4, 2.4, 0.05),
        (-0.35, 0.480, 0.62, -0.52, 2.3, 2.4, 0.04),
        (0.18,  0.485, 0.63, -0.52, 2.3, 2.4, 0.03),
        (0.68,  0.480, 0.73, -0.50, 2.3, 2.4, 0.03),
        (1.25,  0.465, 0.74, -0.44, 2.2, 2.3, 0.05),
        (1.90,  0.432, 0.69, -0.34, 2.1, 2.2, 0.09),
        (2.48,  0.382, 0.62, -0.22, 2.0, 2.1, 0.11),
        (2.86,  0.335, 0.57, -0.11, 2.0, 2.0, 0.06),
        (3.04,  0.305, 0.545, -0.065, 2.0, 2.0, 0.00),
    ]
    rings = [_superellipse_ring(z, rx, yt, yb, 32, pt, pb, cb) for (z, rx, yt, yb, pt, pb, cb) in stations]
    _add_loft(bm, uv, rings, lambda ir, j, nr, ns: fus_uv(stations[ir][0], j, ns), cap_start=True, cap_end=True)

    # Iconic Meredith under-belly radiator scoop (sculpted duct offset slightly below keel for boundary-layer gap)
    scoop_stations = [
        (-2.22, 0.14, -0.28, -0.36, 2.5, 2.4, 0.0),
        (-1.75, 0.25, -0.35, -0.60, 2.8, 2.6, 0.0),
        (-1.12, 0.29, -0.42, -0.78, 3.0, 2.8, 0.0),
        (-0.48, 0.30, -0.48, -0.85, 3.2, 2.8, 0.0),
        (-0.08, 0.29, -0.51, -0.84, 3.2, 2.8, 0.0),
        (0.06,  0.27, -0.54, -0.80, 3.4, 2.8, 0.0),
    ]
    scoop_rings = [_superellipse_ring(z, rx, yt, yb, 24, pt, pb, cb) for (z, rx, yt, yb, pt, pb, cb) in scoop_stations]
    # Map radiator scoop cleanly to bare natural-metal belly skin (avoid pulling fuselage red side stripe!)
    _add_loft(bm, uv, scoop_rings, lambda ir, j, nr, ns: (0.48 + 0.22 * (ir / max(1, nr - 1)), 0.44 + 0.12 * (j / ns)), cap_start=True, cap_end=True)

    # Wing-root leading-edge fillet fairings (blended cleanly behind leading edge left & right)
    for sx in (1.0, -1.0):
        f_rings = []
        f_st = [
            (-0.82, 0.43, -0.22, 0.08),
            (-0.36, 0.52, -0.25, 0.14),
            (0.22,  0.54, -0.22, 0.16),
            (0.76,  0.49, -0.17, 0.13),
            (1.10,  0.44, -0.12, 0.07),
        ]
        for z, xr, yb, h in f_st:
            ring = []
            for k in range(16):
                a = 2.0 * math.pi * k / 16
                ax = sx * (0.34 + (xr - 0.34) * (0.5 + 0.5 * math.cos(a)))
                ay = yb + h * (0.5 + 0.5 * math.sin(a))
                ring.append((ax, ay, z))
            f_rings.append(ring)
        _add_loft(bm, uv, f_rings, lambda ir, j, nr, ns: (0.45 + 0.18 * (ir / max(1, nr - 1)), 0.42 + 0.10 * (j / ns)), cap_start=True, cap_end=True)

    objs.append(finish_bmesh_obj(bm, "Rumpf", mats["rumpf"], "karosserie", smooth=True, sharp_angle_deg=55))

    # 2. Details on fuselage: radiator grille recess, exhaust stacks, chin carb grille, cockpit interior, guns, nav lights
    bm_d = bmesh.new()
    uv_d = bm_d.loops.layers.uv.new("UVMap")

    # Recessed radiator dark matrix face & splitter lip
    _add_box_uv(bm_d, uv_d, (-0.23, -0.78, 0.01), (0.23, -0.56, 0.07), (*tile_uv(2, 2, 0.05, 0.05), *tile_uv(2, 2, 0.95, 0.95)))
    # Chin intake dark grille under nose
    _add_box_uv(bm_d, uv_d, (-0.17, -0.24, 2.75), (0.17, -0.09, 2.88), (*tile_uv(2, 2, 0.05, 0.05), *tile_uv(2, 2, 0.95, 0.95)))

    # 12 curved exhaust stacks (6 per side) in recessed fairing channels
    for sx in (1.0, -1.0):
        # Dark recessed exhaust shroud plate
        _add_plate(
            bm_d, uv_d,
            [(sx * 0.43, 0.25, 1.50), (sx * 0.43, 0.37, 1.50), (sx * 0.36, 0.34, 2.70), (sx * 0.36, 0.23, 2.70)],
            0.04, (sx, 0.0, 0.0), (*tile_uv(2, 0, 0.1, 0.1), *tile_uv(2, 0, 0.9, 0.9)),
        )
        for i in range(6):
            z0 = 1.62 + i * 0.18
            x0 = sx * (0.44 - i * 0.008)
            y0 = 0.295 - i * 0.008
            pts = [
                (x0, y0, z0),
                (x0 + sx * 0.092, y0 - 0.004, z0 - 0.025),
                (x0 + sx * 0.118, y0 - 0.010, z0 - 0.082),
            ]
            _add_tube(bm_d, uv_d, pts, [0.032, 0.029, 0.025], 14, lambda ir, j, nr, ns: tile_uv(3, 0, j / ns, ir / max(1, nr - 1)), cap_start=True, cap_end=True)

    # Exterior-only legacy cockpit interior separated into Cockpit_Alt (hidden in cockpit view via cockpitAusblenden)
    bm_ca = bmesh.new()
    uv_ca = bm_ca.loops.layers.uv.new("UVMap")
    _add_box_uv(bm_ca, uv_ca, (-0.28, 0.48, -0.78), (0.28, 0.54, 0.42), (*tile_uv(0, 2, 0.1, 0.1), *tile_uv(0, 2, 0.9, 0.9)))
    # Instrument panel face (facing pilot at -Z)
    _add_box_uv(bm_ca, uv_ca, (-0.26, 0.54, 0.34), (0.26, 0.80, 0.42), (*tile_uv(1, 2, 0.05, 0.05), *tile_uv(1, 2, 0.95, 0.95)))
    # Glare shield lip
    _add_box_uv(bm_ca, uv_ca, (-0.28, 0.79, 0.26), (0.28, 0.84, 0.48), (*tile_uv(2, 0, 0.1, 0.1), *tile_uv(2, 0, 0.9, 0.9)))
    # Pilot seat back + headrest armor
    _add_box_uv(bm_ca, uv_ca, (-0.20, 0.54, -0.45), (0.20, 0.86, -0.34), (*tile_uv(1, 3, 0.1, 0.1), *tile_uv(1, 3, 0.9, 0.9)))
    _add_box_uv(bm_ca, uv_ca, (-0.14, 0.82, -0.48), (0.14, 0.98, -0.36), (*tile_uv(2, 0, 0.1, 0.1), *tile_uv(2, 0, 0.9, 0.9)))
    # Reflector gunsight (fixed inside windscreen; control stick is separated below!)
    _add_box_uv(bm_ca, uv_ca, (-0.05, 0.84, 0.29), (0.05, 0.92, 0.37), (*tile_uv(2, 0, 0.1, 0.1), *tile_uv(2, 0, 0.9, 0.9)))
    objs.append(finish_bmesh_obj(bm_ca, "Cockpit_Alt", mats["metall"], "anbau", smooth=False))

    # Fixed windscreen sill rails (z >= 0.32) — upgraded to >=24 smooth segments
    for sx in (1.0, -1.0):
        _add_tube(bm_d, uv_d, [
            (sx * 0.21, 0.72, 0.68),
            (sx * 0.33, 0.72, 0.32),
        ], 0.016, 24, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    # Front windscreen curved arch frame (32 smooth chords x 28 radial segs matching canopy z=0.32: rx=0.335, yt=1.11, yb=0.72)
    arch_pts = []
    for k in range(33):
        a = math.pi * k / 32.0
        arch_pts.append((math.cos(a) * 0.337, 0.72 + math.sin(a) * 0.392, 0.32))
    _add_tube(bm_d, uv_d, arch_pts, 0.017, 28, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    # Windscreen side raked pillars hugging glass edge from nose to top arch
    for sx in (1.0, -1.0):
        _add_tube(bm_d, uv_d, [(sx * 0.21, 0.725, 0.68), (sx * 0.165, 0.99, 0.46), (sx * 0.11, 1.09, 0.32)], 0.015, 24, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))

    # 6 wing machine gun blast tubes (3 per wing) protruding subtly from leading edge
    for sx in (1.0, -1.0):
        for xg in (1.82, 2.04, 2.26):
            yg = -0.02 + xg * 0.055
            zg = 0.88 - (xg / HALF_SPAN) * 0.24
            _add_tube(bm_d, uv_d, [(sx * xg, yg, zg - 0.10), (sx * xg, yg, zg + 0.14)], 0.024, 12, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))

    # Sculpted flush teardrop wingtip navigation lights (left +X = red, right -X = green)
    for sx, tc in ((1.0, (3, 2)), (-1.0, (0, 3))):
        u0, v0 = tile_uv(tc[0], tc[1], 0.5, 0.5)
        n_pts = [
            (sx * 4.81, 0.29, 0.34),
            (sx * 4.84, 0.29, 0.26),
            (sx * 4.81, 0.29, 0.16),
        ]
        _add_tube(bm_d, uv_d, n_pts, [0.018, 0.032, 0.014], 14, lambda ir, j, nr, ns, uv_=(u0, v0): uv_)

    # Pitot tube under right wing (-X) & dorsal antenna mast
    _add_tube(bm_d, uv_d, [(-2.65, 0.04, 0.32), (-2.65, -0.14, 0.34), (-2.65, -0.14, 0.62)], 0.015, 10, lambda ir, j, nr, ns: tile_uv(0, 0, 0.5, 0.5))
    _add_tube(bm_d, uv_d, [(0.0, 0.70, -1.35), (0.0, 1.06, -1.48)], 0.018, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))

    objs.append(finish_bmesh_obj(bm_d, "Kabinenrahmen", mats["metall"], "anbau", smooth=True, sharp_angle_deg=45))

    # 2b. Articulated cockpit control stick (pivots around base [0, 0.53, 0.02])
    bm_st = bmesh.new()
    uv_st = bm_st.loops.layers.uv.new("UVMap")
    _add_tube(bm_st, uv_st, [(0.0, 0.53, 0.02), (0.0, 0.75, -0.02)], 0.018, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    _add_box_uv(bm_st, uv_st, (-0.024, 0.73, -0.042), (0.024, 0.79, 0.008), (*tile_uv(3, 3, 0.1, 0.1), *tile_uv(3, 3, 0.9, 0.9)))
    objs.append(finish_bmesh_obj(bm_st, "Steuerknueppel", mats["metall"], "anbau", extra={"knueppel": True, "pivot": [0.0, 0.53, 0.02]}, smooth=True))

    # 2c. Hinged Belly Radiator Cooling Flap (Meredith scoop exit door)
    bm_kk = bmesh.new()
    uv_kk = bm_kk.loops.layers.uv.new("UVMap")
    _add_plate(
        bm_kk, uv_kk,
        [(-0.17, -0.57, -1.78), (0.17, -0.57, -1.78), (0.14, -0.38, -2.20), (-0.14, -0.38, -2.20)],
        0.024, (0.0, -0.92, -0.39), (*tile_uv(2, 3, 0.1, 0.1), *tile_uv(2, 3, 0.9, 0.9)),
    )
    objs.append(finish_bmesh_obj(
        bm_kk, "Kuehlerklappe", mats["metall"], "anbau",
        extra={"kuehler": True, "scharnier": [[-0.17, -0.57, -1.78], [0.17, -0.57, -1.78]]},
        smooth=False,
    ))

    # 2d. Sliding Canopy Rear Frame Rails & Bow Arch (z <= 0.32) — upgraded to >=28 smooth segments
    bm_sr_f = bmesh.new()
    uv_sr_f = bm_sr_f.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        _add_tube(bm_sr_f, uv_sr_f, [
            (sx * 0.33, 0.72, 0.32),
            (sx * 0.345, 0.71, 0.00),
            (sx * 0.328, 0.71, -0.45),
            (sx * 0.235, 0.70, -0.88),
            (sx * 0.06, 0.69, -1.16),
        ], 0.016, 24, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    arch_r = []
    for k in range(33):
        a = math.pi * k / 32.0
        arch_r.append((math.cos(a) * 0.332, 0.71 + math.sin(a) * 0.402, -0.45))
    _add_tube(bm_sr_f, uv_sr_f, arch_r, 0.015, 28, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    objs.append(finish_bmesh_obj(
        bm_sr_f, "Kabine Schieberahmen", mats["metall"], "anbau",
        extra={"canopy": True, "canopyWeg": [0.0, -0.015, -0.38]},
        smooth=True, sharp_angle_deg=45,
    ))

    # 3. Split Bubble Canopy Glass: Fixed Frontscheibe (z >= 0.32) + Sliding Kabine (z <= 0.32)
    # Open-arch shell (no bottom horizontal pane and cap_start=False, cap_end=False at z=0.32 seam!)
    def _add_canopy_shell(bm_c, uv_c, st_list, n_arc=32):
        v_grid = []
        for z, rx, yt, yb in st_list:
            row = []
            for k in range(n_arc + 1):
                th = math.pi * k / float(n_arc)
                row.append(bm_c.verts.new(to_bl((math.cos(th) * rx, yb + math.sin(th) * (yt - yb), z))))
            v_grid.append(row)
        nr = len(v_grid)
        for ir in range(nr - 1):
            for j in range(n_arc):
                f = bm_c.faces.new((v_grid[ir][j], v_grid[ir][j + 1], v_grid[ir + 1][j + 1], v_grid[ir + 1][j]))
                f.smooth = True
                uvs = (
                    (j / float(n_arc), ir / float(max(1, nr - 1))),
                    ((j + 1) / float(n_arc), ir / float(max(1, nr - 1))),
                    ((j + 1) / float(n_arc), (ir + 1) / float(max(1, nr - 1))),
                    (j / float(n_arc), (ir + 1) / float(max(1, nr - 1))),
                )
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_c].uv = uvc

    bm_fs = bmesh.new()
    uv_fs = bm_fs.loops.layers.uv.new("UVMap")
    front_st = [
        (0.32,  0.335, 1.11, 0.72),
        (0.58,  0.29, 0.92, 0.72),
        (0.76,  0.14, 0.77, 0.73),
        (0.79,  0.03, 0.735, 0.73),
    ]
    _add_canopy_shell(bm_fs, uv_fs, front_st, n_arc=32)
    objs.append(finish_bmesh_obj(bm_fs, "Frontscheibe", mats["glas"], "glas", smooth=True))

    bm_g = bmesh.new()
    uv_g = bm_g.loops.layers.uv.new("UVMap")
    canopy_st = [
        (-1.18, 0.04, 0.76, 0.69),
        (-0.88, 0.24, 0.94, 0.70),
        (-0.45, 0.33, 1.11, 0.71),
        (0.00,  0.345, 1.16, 0.71),
        (0.32,  0.335, 1.11, 0.72),
    ]
    _add_canopy_shell(bm_g, uv_g, canopy_st, n_arc=32)
    objs.append(finish_bmesh_obj(
        bm_g, "Kabine", mats["glas"], "glas",
        extra={"canopy": True, "canopyWeg": [0.0, -0.015, -0.38]},
        smooth=True,
    ))

    # 4. Wings & Ailerons (NACA laminar airfoil, P-51 leading-edge root kink, 4.5 deg dihedral, rounded tips)
    upper, lower = naca_airfoil(n_half=14, thickness=0.145, camber=0.020, p_camber=0.40)

    def wing_planform(u):
        """Return (x_abs, y_mid, z_le, z_te, th_scale, twist) for span fraction u in [0,1]."""
        x = HALF_SPAN * u
        # Characteristic P-51D leading-edge root kink at inner wing
        kink = max(0.0, 0.28 - u) / 0.28
        z_le = 0.96 + 0.34 * (kink ** 1.35) - 0.42 * u
        z_te = -0.82 + 0.46 * u
        if u > 0.92:
            # Sculpted rounded wingtip taper
            t = (u - 0.92) / 0.08
            shrink = math.sqrt(max(0.04, 1.0 - t * t))
            zm = 0.5 * (z_le + z_te)
            hw = 0.5 * (z_le - z_te) * shrink
            z_le, z_te = zm + hw, zm - hw
            th_s = 0.85 * shrink
        else:
            th_s = 1.05 - 0.20 * u
        y_mid = -0.10 + x * math.tan(math.radians(4.6))
        twist = -1.8 * u
        return x, y_mid, z_le, z_te, th_s, twist

    CHORD_H = 0.74
    AIL_U0, AIL_U1 = 0.50, 0.92

    for wname, qname, sx in (("Flaeche links", "Querruder links", 1.0), ("Flaeche rechts", "Querruder rechts", -1.0)):
        bm_w = bmesh.new()
        uv_w = bm_w.loops.layers.uv.new("UVMap")

        def wing_uv(u_val, p_idx, n_p):
            half = n_p // 2
            if p_idx <= half:
                v_app = (p_idx / float(max(1, half))) * 0.49
            else:
                v_app = 0.51 + ((p_idx - half) / float(max(1, n_p - half))) * 0.49
            return (u_val, 1.0 - v_app)

        # Main wing forward section across full span [0.06..1.0]
        us_full = [0.05, 0.14, 0.22, 0.30, 0.42, 0.50, 0.62, 0.74, 0.86, 0.92, 0.96, 0.99, 1.00]
        rings_w = []
        for u in us_full:
            x, ym, zle, zte, ths, tw = wing_planform(u)
            sl = _airfoil_slice_pts(upper, lower, 0.0, CHORD_H, sx * x, ym, zle, zte, ths, tw)
            rings_w.append(sl)
        # Keep outward winding when mirroring sx=-1 by reversing slice order
        if sx < 0:
            rings_w = [r[::-1] for r in rings_w]
        _add_loft(bm_w, uv_w, rings_w, lambda ir, j, nr, ns: wing_uv(us_full[ir], j % ns, ns), cap_start=True, cap_end=True)

        # Fixed inner trailing edge fillet [0.05..0.11] (flaps occupy [0.11..0.49])
        us_in = [0.05, 0.11]
        rings_in = []
        for u in us_in:
            x, ym, zle, zte, ths, tw = wing_planform(u)
            sl = _airfoil_slice_pts(upper, lower, CHORD_H, 1.0, sx * x, ym, zle, zte, ths, tw)
            rings_in.append(sl)
        if sx < 0:
            rings_in = [r[::-1] for r in rings_in]
        _add_loft(bm_w, uv_w, rings_in, lambda ir, j, nr, ns: wing_uv(us_in[ir], j % ns, ns), cap_start=True, cap_end=True)

        # Fixed outer tip trailing edge [AIL_U1..1.00]
        us_out = [AIL_U1, 0.96, 0.99, 1.00]
        rings_out = []
        for u in us_out:
            x, ym, zle, zte, ths, tw = wing_planform(u)
            sl = _airfoil_slice_pts(upper, lower, CHORD_H, 1.0, sx * x, ym, zle, zte, ths, tw)
            rings_out.append(sl)
        if sx < 0:
            rings_out = [r[::-1] for r in rings_out]
        _add_loft(bm_w, uv_w, rings_out, lambda ir, j, nr, ns: wing_uv(us_out[ir], j % ns, ns), cap_start=True, cap_end=True)

        objs.append(finish_bmesh_obj(bm_w, wname, mats["fluegel"], "karosserie", smooth=True, sharp_angle_deg=50))

        # Articulated inner landing flap [0.11..0.49] (no 'ruder' key so ruder count stays 4!)
        kl_name = "Klappe links" if sx > 0 else "Klappe rechts"
        bm_kl = bmesh.new()
        uv_kl = bm_kl.loops.layers.uv.new("UVMap")
        us_kl = [0.11, 0.22, 0.34, 0.49]
        rings_kl = []
        for u in us_kl:
            x, ym, zle, zte, ths, tw = wing_planform(u)
            sl = _airfoil_slice_pts(upper, lower, CHORD_H, 1.0, sx * x, ym, zle, zte, ths, tw)
            rings_kl.append(sl)
        if sx < 0:
            rings_kl = [r[::-1] for r in rings_kl]
        _add_loft(bm_kl, uv_kl, rings_kl, lambda ir, j, nr, ns: wing_uv(us_kl[ir], j % ns, ns), cap_start=True, cap_end=True)
        xka, ymka, zleka, zteka, _, _ = wing_planform(0.11)
        xkb, ymkb, zlekb, ztekb, _, _ = wing_planform(0.49)
        pka = [round(sx * xka, 4), round(ymka, 4), round(zleka + CHORD_H * (zteka - zleka), 4)]
        pkb = [round(sx * xkb, 4), round(ymkb, 4), round(zlekb + CHORD_H * (ztekb - zlekb), 4)]
        # Always orient scharnier in +X direction so negative angle deflects BOTH flaps DOWN
        kl_hinge = [pka, pkb] if sx > 0 else [pkb, pka]
        objs.append(finish_bmesh_obj(bm_kl, kl_name, mats["fluegel"], "karosserie", extra={"klappe": True, "scharnier": kl_hinge}, smooth=True, sharp_angle_deg=45))

        # Aileron (hinged)
        bm_q = bmesh.new()
        uv_q = bm_q.loops.layers.uv.new("UVMap")
        us_ail = [AIL_U0, 0.62, 0.74, 0.86, AIL_U1]
        rings_q = []
        for u in us_ail:
            x, ym, zle, zte, ths, tw = wing_planform(u)
            sl = _airfoil_slice_pts(upper, lower, CHORD_H, 1.0, sx * x, ym, zle, zte, ths, tw)
            rings_q.append(sl)
        if sx < 0:
            rings_q = [r[::-1] for r in rings_q]
        _add_loft(bm_q, uv_q, rings_q, lambda ir, j, nr, ns: wing_uv(us_ail[ir], j % ns, ns), cap_start=True, cap_end=True)

        xa, yma, zlea, ztea, _, _ = wing_planform(AIL_U0)
        xb, ymb, zleb, zteb, _, _ = wing_planform(AIL_U1)
        pa = [round(sx * xa, 4), round(yma, 4), round(zlea + CHORD_H * (ztea - zlea), 4)]
        pb = [round(sx * xb, 4), round(ymb, 4), round(zleb + CHORD_H * (zteb - zleb), 4)]
        objs.append(finish_bmesh_obj(bm_q, qname, mats["fluegel"], "karosserie", extra={"ruder": "quer", "scharnier": [pa, pb]}, smooth=True, sharp_angle_deg=45))

    # 5. Horizontal Tailplane & Elevator
    t_up, t_lo = naca_airfoil(n_half=10, thickness=0.10, camber=0.0, p_camber=0.40)

    def tail_h_plan(u):
        x = 1.84 * u
        z_le = -3.62 - 0.36 * u
        z_te = -4.82 + 0.14 * u
        if u > 0.86:
            t = (u - 0.86) / 0.14
            sh = math.sqrt(max(0.06, 1.0 - t * t))
            zm = 0.5 * (z_le + z_te)
            hw = 0.5 * (z_le - z_te) * sh
            z_le, z_te = zm + hw, zm - hw
        return x, 0.35 + 0.02 * u, z_le, z_te

    bm_hl = bmesh.new()
    uv_hl = bm_hl.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        us_t = [0.0, 0.25, 0.55, 0.82, 0.94, 1.0]
        rings_t = []
        for u in us_t:
            x, ym, zle, zte = tail_h_plan(u)
            sl = _airfoil_slice_pts(t_up, t_lo, 0.0, 0.62, sx * x, ym, zle, zte, 0.95)
            rings_t.append(sl)
        if sx < 0:
            rings_t = [r[::-1] for r in rings_t]
        _add_loft(bm_hl, uv_hl, rings_t, lambda ir, j, nr, ns: (0.48 + 0.38 * us_t[ir], 1.0 - (j / ns) * 0.45), cap_start=True, cap_end=True)
    objs.append(finish_bmesh_obj(bm_hl, "Hoehenleitwerk", mats["fluegel"], "karosserie", smooth=True, sharp_angle_deg=45))

    bm_hr = bmesh.new()
    uv_hr = bm_hr.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        us_e = [0.03, 0.35, 0.72, 0.92, 1.0]
        rings_e = []
        for u in us_e:
            x, ym, zle, zte = tail_h_plan(u)
            sl = _airfoil_slice_pts(t_up, t_lo, 0.62, 1.0, sx * x, ym, zle, zte, 0.95)
            rings_e.append(sl)
        if sx < 0:
            rings_e = [r[::-1] for r in rings_e]
        # Clean bare-metal elevator finish (consistent with tailplane)
        _add_loft(bm_hr, uv_hr, rings_e, lambda ir, j, nr, ns: (0.55 + 0.25 * us_e[ir], 0.75), cap_start=True, cap_end=True)
    objs.append(finish_bmesh_obj(bm_hr, "Hoehenruder", mats["fluegel"], "karosserie", extra={"ruder": "hoehe", "scharnier": [[0.0, 0.35, -4.34], [1.0, 0.35, -4.34]]}, smooth=True, sharp_angle_deg=45))

    # 6. Vertical Tailplane (with iconic P-51D dorsal fin fillet) & Rudder
    def vtail_plan(u):
        # u: 0=fuselage top .. 1=fin tip
        y = 0.46 + u * 1.56
        # Forward dorsal fillet curve for u < 0.25
        fillet = max(0.0, 0.28 - u) / 0.28
        z_le = -3.45 + 1.05 * (fillet ** 1.65) - 0.76 * u
        z_hinge = -4.46 - 0.08 * u
        z_te = -4.95 + 0.16 * u
        if u > 0.88:
            t = (u - 0.88) / 0.12
            sh = math.sqrt(max(0.08, 1.0 - t * t))
            zm = 0.5 * (z_le + z_te)
            z_le = zm + (z_le - zm) * sh
            z_te = zm + (z_te - zm) * sh
        return y, z_le, min(z_hinge, z_le - 0.1), z_te

    def v_slice(y, z_le, z_hinge, z_te, c0, c1, thick=0.085, n_c=10):
        chord = z_le - z_te
        pts = []
        cs = [c0 + (c1 - c0) * (0.5 * (1.0 - math.cos(math.pi * i / n_c))) for i in range(n_c + 1)]
        def iy(curve, c):
            for i in range(len(curve) - 1):
                if curve[i][0] <= c <= curve[i + 1][0]:
                    t = (c - curve[i][0]) / max(1e-6, curve[i + 1][0] - curve[i][0])
                    return curve[i][1] + (curve[i + 1][1] - curve[i][1]) * t
            return curve[-1][1]
        for c in cs:
            pts.append((iy(t_up, c) * chord * thick / 0.10, y, z_le - c * chord))
        for c in reversed(cs[1:-1]):
            pts.append((iy(t_lo, c) * chord * thick / 0.10, y, z_le - c * chord))
        return pts

    bm_sl = bmesh.new()
    uv_sl = bm_sl.loops.layers.uv.new("UVMap")
    us_v = [0.0, 0.08, 0.18, 0.30, 0.52, 0.78, 0.90, 0.97, 1.0]
    rings_v = []
    for u in us_v:
        y, zle, zh, zte = vtail_plan(u)
        ch = (zle - zh) / max(1e-4, zle - zte)
        rings_v.append(v_slice(y, zle, zh, zte, 0.0, max(0.2, min(0.95, ch))))
    _add_loft(bm_sl, uv_sl, rings_v, lambda ir, j, nr, ns: (0.48 + 0.38 * us_v[ir], 1.0 - (j / ns) * 0.45), cap_start=True, cap_end=True)
    objs.append(finish_bmesh_obj(bm_sl, "Seitenleitwerk", mats["fluegel"], "karosserie", smooth=True, sharp_angle_deg=45))

    bm_sr = bmesh.new()
    uv_sr = bm_sr.loops.layers.uv.new("UVMap")
    us_r = [0.04, 0.25, 0.55, 0.85, 0.95, 1.0]
    rings_r = []
    for u in us_r:
        y, zle, zh, zte = vtail_plan(u)
        ch = (zle - zh) / max(1e-4, zle - zte)
        rings_r.append(v_slice(y, zle, zh, zte, max(0.2, min(0.92, ch)), 1.0))
    _add_loft(bm_sr, uv_sr, rings_r, lambda ir, j, nr, ns: (0.93, 0.70), cap_start=True, cap_end=True)
    objs.append(finish_bmesh_obj(bm_sr, "Seitenruder", mats["fluegel"], "karosserie", extra={"ruder": "seite", "scharnier": [[0.0, 0.46, -4.46], [0.0, 1.46, -4.51]]}, smooth=True, sharp_angle_deg=45))

    # 7. Spinner (32-segment ogive cone, red nose / white rear stripe, prop=True)
    bm_sp = bmesh.new()
    uv_sp = bm_sp.loops.layers.uv.new("UVMap")
    sp_st = [
        (3.04, 0.305),
        (3.16, 0.292),
        (3.28, 0.258),
        (3.40, 0.205),
        (3.52, 0.132),
        (3.60, 0.055),
        (3.64, 0.008),
    ]
    sp_rings = []
    for z, r in sp_st:
        ring = []
        for k in range(32):
            a = 2.0 * math.pi * k / 32
            ring.append((math.sin(a) * r, PROP_HUB[1] + math.cos(a) * r, z))
        sp_rings.append(ring)
    _add_loft(
        bm_sp, uv_sp, sp_rings,
        lambda ir, j, nr, ns: tile_uv(2 if ir >= 2 else 3, 1, 0.5, 0.5),
        cap_start=True, cap_end=True,
    )
    objs.append(finish_bmesh_obj(bm_sp, "Spinner", mats["metall"], "karosserie", extra={"prop": True, "spinner": True}, smooth=True, sharp_angle_deg=50))

    # 8. 4-Blade Hamilton Standard Propeller (twisted airfoil cuffed blades + yellow tip stripes, prop=True, blatt=True)
    bm_pr = bmesh.new()
    uv_pr = bm_pr.loops.layers.uv.new("UVMap")
    # Hub flange disc
    _add_tube(bm_pr, uv_pr, [(0.0, PROP_HUB[1], 3.04), (0.0, PROP_HUB[1], 3.22)], 0.15, 20, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    b_up, b_lo = naca_airfoil(n_half=8, thickness=0.14, camber=0.025, p_camber=0.35)
    blade_rs = [(0.16, 0.08, 42.0), (0.34, 0.125, 36.0), (0.62, 0.148, 28.0), (0.94, 0.132, 22.0), (1.16, 0.105, 18.0), (1.30, 0.068, 15.0), (PROP_R, 0.036, 14.0)]
    for ib in range(4):
        ang = ib * (math.pi * 0.5) + math.radians(22.0)
        ca, sa = math.cos(ang), math.sin(ang)
        rings_b = []
        for rad, ch, pitch in blade_rs:
            tp = math.radians(pitch)
            cp, sp = math.cos(tp), math.sin(tp)
            sl = []
            prof = b_up + b_lo[1:-1]
            for xn, yn in prof:
                lx = (xn - 0.35) * ch
                lz = yn * ch * 1.15
                rx = lx * cp - lz * sp
                rz = lx * sp + lz * cp
                ax = rad * ca - rx * sa
                ay = PROP_HUB[1] + rad * sa + rx * ca
                az = PROP_HUB[2] + 0.02 + rz
                sl.append((ax, ay, az))
            rings_b.append(sl)
        _add_loft(
            bm_pr, uv_pr, rings_b,
            lambda ir, j, nr, ns: tile_uv(1 if ir >= 4 else 0, 1, 0.5, 0.5),
            cap_start=True, cap_end=True,
        )
    objs.append(finish_bmesh_obj(bm_pr, "Propeller", mats["metall"], "anbau", extra={"prop": True, "blatt": True}, smooth=True, sharp_angle_deg=45))

    # 8b. Propeller Motion-Blur Disc (32-segment annular ring; hidden during Cycles studio renders)
    bm_pd = bmesh.new()
    uv_pd = bm_pd.loops.layers.uv.new("UVMap")
    n_pd = 32
    r_in_pd = 0.18
    z_pd = PROP_HUB[2] + 0.02
    v_in = []
    v_out = []
    for k in range(n_pd):
        a = 2.0 * math.pi * k / n_pd
        ca, sa = math.cos(a), math.sin(a)
        v_in.append(bm_pd.verts.new(to_bl((ca * r_in_pd, PROP_HUB[1] + sa * r_in_pd, z_pd))))
        v_out.append(bm_pd.verts.new(to_bl((ca * PROP_R, PROP_HUB[1] + sa * PROP_R, z_pd))))
    for k in range(n_pd):
        kn = (k + 1) % n_pd
        f = bm_pd.faces.new((v_in[k], v_out[k], v_out[kn], v_in[kn]))
        f.smooth = False
        a0 = 2.0 * math.pi * k / n_pd
        a1 = 2.0 * math.pi * kn / n_pd
        u_in0, v_in0 = 0.5 + 0.5 * (r_in_pd / PROP_R) * math.cos(a0), 0.5 + 0.5 * (r_in_pd / PROP_R) * math.sin(a0)
        u_ou0, v_ou0 = 0.5 + 0.5 * math.cos(a0), 0.5 + 0.5 * math.sin(a0)
        u_ou1, v_ou1 = 0.5 + 0.5 * math.cos(a1), 0.5 + 0.5 * math.sin(a1)
        u_in1, v_in1 = 0.5 + 0.5 * (r_in_pd / PROP_R) * math.cos(a1), 0.5 + 0.5 * (r_in_pd / PROP_R) * math.sin(a1)
        for lp, uvc in zip(f.loops, ((u_in0, v_in0), (u_ou0, v_ou0), (u_ou1, v_ou1), (u_in1, v_in1))):
            lp[uv_pd].uv = uvc
    prop_disk_obj = finish_bmesh_obj(bm_pd, "Propeller Scheibe", mats["propdisk"], "rotordisk", extra={"propDisk": True}, smooth=False)
    objs.append(prop_disk_obj)

    # 9. Split Retractable Landing Gear Struts, Scissor Links, Outer Clamshell Gear Doors & Tailwheel Fork
    mx, my, mz = MAIN_NABE
    fw_links = {"fahrwerk": "links", "fwPivot": [1.11, -0.02, 0.89], "fwAxis": [0, 0, 1], "fwMax": -1.48, "fwTuck": 0.22}
    fw_rechts = {"fahrwerk": "rechts", "fwPivot": [-1.11, -0.02, 0.89], "fwAxis": [0, 0, 1], "fwMax": 1.48, "fwTuck": 0.22}
    fw_heck = {"fahrwerk": "heck", "fwPivot": [0.0, 0.08, -4.04], "fwAxis": [1, 0, 0], "fwMax": 1.75, "fwTuck": 0.0}

    for fw_name, sx, fw_ex in (("Fahrwerk links", 1.0, fw_links), ("Fahrwerk rechts", -1.0, fw_rechts)):
        bm_fw = bmesh.new()
        uv_fw = bm_fw.loops.layers.uv.new("UVMap")
        top_p = (sx * (mx - 0.14), -0.02, mz - 0.16)
        mid_p = (sx * (mx - 0.14), my + 0.36, mz - 0.04)
        bot_p = (sx * (mx - 0.14), my, mz)
        axle_in = (sx * (mx - MAIN_B * 0.65), my, mz)
        axle_out = (sx * (mx + MAIN_B * 0.58), my, mz)
        _add_tube(bm_fw, uv_fw, [top_p, mid_p], [0.070, 0.062], 24, lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir))
        _add_tube(bm_fw, uv_fw, [mid_p, bot_p], [0.048, 0.048], 24, lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir))
        _add_tube(bm_fw, uv_fw, [axle_in, axle_out], 0.042, 16, lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir))
        _add_tube(bm_fw, uv_fw, [(sx * 0.72, -0.08, mz - 0.24), (sx * (mx - 0.14), my + 0.60, mz - 0.08)], 0.030, 12, lambda ir, j, nr, ns: tile_uv(0, 0, 0.5, 0.5))
        knuckle = (sx * (mx - 0.16), my + 0.24, mz + 0.14)
        _add_tube(bm_fw, uv_fw, [(sx * (mx - 0.14), my + 0.42, mz - 0.01), knuckle], 0.020, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
        _add_tube(bm_fw, uv_fw, [knuckle, (sx * (mx - 0.14), my + 0.08, mz + 0.02)], 0.020, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
        dx_d = sx * (mx + 0.135)
        _add_plate(
            bm_fw, uv_fw,
            [(dx_d, -0.06, mz - 0.08), (dx_d, -0.06, mz - 0.42), (dx_d + sx * 0.015, my + 0.14, mz - 0.22), (dx_d + sx * 0.015, my + 0.14, mz + 0.06)],
            0.026, (sx, 0.0, 0.0), (*tile_uv(2, 3, 0.1, 0.1), *tile_uv(2, 3, 0.9, 0.9)),
        )
        objs.append(finish_bmesh_obj(bm_fw, fw_name, mats["metall"], "anbau", extra=fw_ex, smooth=True, sharp_angle_deg=45))

    # Tailwheel oleo + fork
    bm_tw = bmesh.new()
    uv_tw = bm_tw.loops.layers.uv.new("UVMap")
    tx, ty, tz = TAIL_NABE
    _add_tube(bm_tw, uv_tw, [(0.0, 0.10, tz + 0.16), (0.0, ty + 0.06, tz)], 0.032, 16, lambda ir, j, nr, ns: tile_uv(0, 0, 0.5, 0.5))
    for sx in (1.0, -1.0):
        _add_tube(bm_tw, uv_tw, [(sx * 0.025, ty + 0.08, tz + 0.04), (sx * (TAIL_B * 0.68), ty, tz)], 0.018, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    _add_tube(bm_tw, uv_tw, [(-TAIL_B * 0.72, ty, tz), (TAIL_B * 0.72, ty, tz)], 0.016, 12, lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
    objs.append(finish_bmesh_obj(bm_tw, "Spornrad Gabel", mats["metall"], "anbau", extra=fw_heck, smooth=True, sharp_angle_deg=45))

    # 10. Rounded-shoulder Tires & Detailed Warbird Wheel Hubs (28 segments)
    def build_wheel(name_base, center, r, b, fw_extra=None):
        cx, cy, cz = center
        n_seg = 28
        prof = [
            (-b * 0.50, r * 0.60), (-b * 0.52, r * 0.76), (-b * 0.44, r * 0.93),
            (-b * 0.24, r * 1.00), (0.0, r * 1.01), (b * 0.24, r * 1.00),
            (b * 0.44, r * 0.93), (b * 0.52, r * 0.76), (b * 0.50, r * 0.60),
        ]
        bm_t = bmesh.new()
        uv_t = bm_t.loops.layers.uv.new("UVMap")
        rings_t = []
        for k in range(n_seg):
            a = 2.0 * math.pi * k / n_seg
            ca, sa = math.cos(a), math.sin(a)
            rings_t.append([(cx + px, cy + pr * ca, cz + pr * sa) for (px, pr) in prof])
        vs = [[bm_t.verts.new(to_bl(p)) for p in row] for row in rings_t]
        np_ = len(prof)
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            for j in range(np_ - 1):
                f = bm_t.faces.new((vs[k][j], vs[kn][j], vs[kn][j + 1], vs[k][j + 1]))
                f.smooth = True
                for lp, uv_c in zip(f.loops, (
                    (0.46 * (j / (np_ - 1)), 1.0 - (k / n_seg)),
                    (0.46 * (j / (np_ - 1)), 1.0 - ((k + 1) / n_seg)),
                    (0.46 * ((j + 1) / (np_ - 1)), 1.0 - ((k + 1) / n_seg)),
                    (0.46 * ((j + 1) / (np_ - 1)), 1.0 - (k / n_seg)),
                )):
                    lp[uv_t].uv = uv_c
        w_extra = {"nabe": [round(cx, 4), round(cy, 4), round(cz, 4)], "radR": r}
        if fw_extra:
            w_extra.update(fw_extra)
        objs.append(finish_bmesh_obj(bm_t, f"{name_base} Reifen", mats["rad"], "anbau", extra=w_extra, smooth=True))

        bm_h = bmesh.new()
        uv_h = bm_h.loops.layers.uv.new("UVMap")
        rim_r = r * 0.62
        for sx in (1.0, -1.0):
            x_face = cx + sx * (b * 0.42)
            x_hub = cx + sx * (b * 0.50)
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
                u0, v0 = 0.75 + 0.21 * math.cos(a0), 0.50 + 0.21 * math.sin(a0)
                u1, v1 = 0.75 + 0.21 * math.cos(a1), 0.50 + 0.21 * math.sin(a1)
                uvs = [(u_c, v_c), (u1, v1), (u0, v0)] if sx > 0 else [(u_c, v_c), (u0, v0), (u1, v1)]
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_h].uv = uvc
        objs.append(finish_bmesh_obj(bm_h, f"{name_base} Felge", mats["rad"], "anbau", extra=dict(w_extra), smooth=True))

    build_wheel("Rad links", MAIN_NABE, MAIN_R, MAIN_B, fw_links)
    build_wheel("Rad rechts", (-MAIN_NABE[0], MAIN_NABE[1], MAIN_NABE[2]), MAIN_R, MAIN_B, fw_rechts)
    build_wheel("Spornrad", TAIL_NABE, TAIL_R, TAIL_B, fw_heck)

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
                # Use loop normal if split/sharp exists, else vertex normal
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

        if len(verts) > MAX_VERTS_PER_PART:
            raise RuntimeError(f"Part {obj.name} exceeds uint16 limit: {len(verts)} verts")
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
            "tex": obj.get("os_tex", "p51_metall.webp"),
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
    reifen = {"radius": 0.38, "breite": 0.20, "spur": 2.50, "bodenfreiheit": 0.0}
    meta = {
        "name": "P-51D Mustang RC",
        "kennung": "rcflug_p51",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_rcflug_p51.py)",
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
            "spitze": [round(HALF_SPAN, 3), 0.32, 0.15],
            "propR": PROP_R,
            "oben": [[0.0, 1.18, 0.65], [0.0, round(float(hi_all[1]), 3), -4.55]],
        },
        "auspuff": [[0.52, 0.27, 2.05], [-0.52, 0.27, 2.05]],
        "spitzen": [[4.84, 0.29, 0.16], [-4.84, 0.29, 0.16]],
        "flugLichter": [
            {"art": "nav", "pos": [4.84, 0.29, 0.26], "farbe": [1.0, 0.12, 0.08], "gr": 0.28},
            {"art": "nav", "pos": [-4.84, 0.29, 0.26], "farbe": [0.10, 1.0, 0.26], "gr": 0.28},
            {"art": "nav", "pos": [0.0, 1.48, -4.86], "farbe": [1.0, 0.96, 0.88], "gr": 0.20},
            {"art": "strobe", "pos": [4.84, 0.29, 0.20], "farbe": [0.95, 0.98, 1.0], "gr": 0.42},
            {"art": "strobe", "pos": [-4.84, 0.29, 0.20], "farbe": [0.95, 0.98, 1.0], "gr": 0.42},
            {"art": "beacon", "pos": [0.0, 2.04, -4.52], "farbe": [1.0, 0.10, 0.06], "gr": 0.30},
            {"art": "scheinwerfer", "pos": [1.45, -0.02, 0.92], "farbe": [1.0, 0.95, 0.82], "gr": 0.34, "dir": [0.0, -0.18, 1.0], "kegel": [8.5, 2.2], "mitFahrwerk": True},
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
                "de": "Klassischer Tiefdecker-Warbird im Naturmetall-Look mit Invasionsstreifen, Vierblattpropeller, Bauchkühler und glasklarer Tropfenhaube.",
                "en": "Classic natural-metal low-wing warbird with invasion stripes, 4-blade propeller, belly radiator scoop and clear bubble canopy.",
                "es": "Clásico avión de ala baja en metal natural con franjas de invasión, hélice de cuatro palas, radiador ventral y cabina burbuja.",
            },
            "motor": {
                "de": "Modell-Glühzünder mit Vierblatt-Luftschraube",
                "en": "RC glow engine with 4-blade propeller",
                "es": "Motor glow RC con hélice de cuatro palas",
            },
        },
    }
    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("P-51D Mustang RC (rcflug_p51)\nEigenbau fuer OmegaSim, erstellt in Blender 5.3 mit tools/blender_rcflug_p51.py.\nLizenz: AGPL-3.0 (wie OmegaSim).\n")
    print(f"P-51D EXPORT: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(teile)} parts, span={breite:.2f} m, len={laenge:.2f} m, h={hoehe:.2f} m")


# ---------------------------------------------------------------------------
# Cycles Studio Renders (Hero + 2x2 Close-up Proof + Garage Preview WebP)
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
        return lo

    add_area("Key", (-9.0, 9.5, 7.5), (0.0, 0.2, 0.0), 3200, 6.0, (1.0, 0.96, 0.90))
    add_area("Fill", (10.0, 6.0, 3.5), (0.0, 0.0, 0.0), 1150, 7.5, (0.78, 0.88, 1.0))
    add_area("Rim", (4.0, -9.5, 5.8), (0.0, 0.0, 0.0), 1850, 6.5, (0.95, 0.98, 1.0))


def render_showcases(objs):
    for o in objs:
        if o.get("os_rolle") == "rotordisk":
            o.hide_render = True
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=48, use_denoise=True, prefer_gpu=True)
    print("Cycles device:", dev)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.15
    _setup_studio_lighting(scene)

    # Rotate airplane parent empty into 3-point taildragger stance for studio photography!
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
    cam_d.lens = 50.0
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # Floor plane (studio matte grey, transparent for preview)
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
    floor.hide_render = True
    prev_tmp = os.path.join(tempfile.gettempdir(), "p51_prev_rgba.png")
    shoot(prev_tmp, (-9.8, 7.6, 3.0), (0.0, -0.3, 1.05), 44.0, 640, 360, transparent=True)
    rgba = Image.open(prev_tmp).convert("RGBA")
    # Add soft elliptical contact shadow under landing gear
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
        # 2. Full 1280x720 Hero render (3/4 front-left)
        shoot(os.path.join(ARTIFACT_DIR, "p51_studio_hero.png"), (-8.6, 7.4, 2.75), (0.0, -0.35, 1.15), 46.0, 1280, 720, transparent=False)

        # 3. 2x2 Close-up proof sheet
        tiles = [
            ((-2.8, 1.4, 2.45), (0.0, 0.35, 1.65), 45.0),     # cockpit, windscreen & exhausts
            ((-3.2, -1.6, 0.85), (0.0, -0.35, 0.85), 46.0),   # belly radiator scoop & wingroot fillet
            ((-3.6, 5.2, 1.50), (-0.4, 1.95, 1.25), 50.0),    # 4-blade prop, spinner & landing gear
            ((8.2, -7.8, 2.95), (0.0, -0.45, 1.05), 46.0),    # 3/4 rear silhouette & dorsal fin
        ]
        imgs = []
        for idx, (cl, ct, ln) in enumerate(tiles):
            tp = os.path.join(tempfile.gettempdir(), f"p51_tile_{idx}.png")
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
        sheet.save(os.path.join(ARTIFACT_DIR, "p51_studio_closeup.png"))
        print("Saved hero + closeup proof sheet to", ARTIFACT_DIR)


def main():
    cycles_utils.clear_scene()
    with tempfile.TemporaryDirectory() as tex_dir:
        tex_files = generate_textures(tex_dir)
        mats = {
            "rumpf": make_mat("P51_Rumpf", tex_dir, tex_files["rumpf"], coat=0.35),
            "fluegel": make_mat("P51_Fluegel", tex_dir, tex_files["fluegel"], coat=0.35),
            "metall": make_mat("P51_Metall", tex_dir, tex_files["metall"], coat=0.20),
            "rad": make_mat("P51_Rad", tex_dir, tex_files["rad"]),
            "glas": make_mat("P51_Glas", tex_dir, tex_files["glas"], is_glass=True),
            "propdisk": make_mat("P51_PropDisk", tex_dir, tex_files["propdisk"]),
        }
        objs = build_p51(tex_dir, mats)
        export_omegasim(objs)
        render_showcases(objs)


if __name__ == "__main__":
    main()
