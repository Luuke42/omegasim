#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generates crisp PBR WebP textures + tangent-space normal maps for the
Blender 1:50 Rollrennstrecken-Teppich (roll-out miniature track mat) environment:
  - img/tex/teppich.webp & img/tex/teppich_n.webp (seamless 512x512 felt mat)
  - img/deko/teppich/atlas.webp & img/deko/teppich/atlas_n.webp (1024x1024 4x4 prop atlas)

Run via:
    .playwright-venv/Scripts/python.exe tools/teppich_textures.py
"""
import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
TEX_DIR = os.path.join(REPO, "img", "tex")
PROP_DIR = os.path.join(REPO, "img", "deko", "teppich")


def _periodic_noise(h, w, gh, gw, seed=1):
    rng = np.random.default_rng(seed)
    grid = rng.random((gh, gw), dtype=np.float32)
    y = np.linspace(0, gh, h, endpoint=False, dtype=np.float32)
    x = np.linspace(0, w, w, endpoint=False, dtype=np.float32)
    yi = np.floor(y).astype(np.int32)
    xi = np.floor(x).astype(np.int32)
    yf = y - yi
    xf = x - xi
    sy = yf * yf * (3.0 - 2.0 * yf)
    sx = xf * xf * (3.0 - 2.0 * xf)
    y0 = yi % gh
    y1 = (yi + 1) % gh
    x0 = xi % gw
    x1 = (xi + 1) % gw
    g00 = grid[np.ix_(y0, x0)]
    g10 = grid[np.ix_(y0, x1)]
    g01 = grid[np.ix_(y1, x0)]
    g11 = grid[np.ix_(y1, x1)]
    a = g00 + (g10 - g00) * sx[None, :]
    b = g01 + (g11 - g01) * sx[None, :]
    return a + (b - a) * sy[:, None]


def _height_to_normal(height, strength=2.2, periodic=True):
    """height in [0,1] float32 -> RGB uint8 tangent-space normal map."""
    if periodic:
        dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
        dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    else:
        dx = np.gradient(height, axis=1)
        dy = np.gradient(height, axis=0)
    nx = -dx * strength
    ny = dy * strength  # OpenGL +Y up
    nz = np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([(nx * inv_l * 0.5 + 0.5), (ny * inv_l * 0.5 + 0.5), (nz * inv_l * 0.5 + 0.5)], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def build_teppich_mat():
    os.makedirs(TEX_DIR, exist_ok=True)
    S = 512
    rng = np.random.default_rng(1950)
    # Multi-octave needle-punch felt / diorama turf variation
    n1 = _periodic_noise(S, S, 4, 4, seed=11)
    n2 = _periodic_noise(S, S, 12, 12, seed=23)
    n3 = _periodic_noise(S, S, 32, 32, seed=37)
    n4 = _periodic_noise(S, S, 64, 64, seed=53)
    # Woven carpet tuft cross-hatch micro-grain
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    weave_x = 0.5 + 0.5 * np.sin(xx * (math.tau * 128.0 / S))
    weave_y = 0.5 + 0.5 * np.sin(yy * (math.tau * 128.0 / S))
    weave = 0.5 * weave_x + 0.5 * weave_y
    fibers = rng.normal(0.0, 1.0, (S, S)).astype(np.float32)
    # Subtle horizontal roll-out crease lines (authentic rolled mat!)
    crease = (
        np.exp(-((yy - S * 0.25) / 5.5) ** 2) * 0.14
        + np.exp(-((yy - S * 0.75) / 4.2) ** 2) * 0.11
    )
    # Soft printed grass-mat base with subtle dry/olive patches
    base_mix = np.clip(0.45 * n1 + 0.30 * n2 + 0.15 * n3 + 0.10 * n4, 0.0, 1.0)
    # Rich scale model railroad / Rollrennstrecken green
    dark_g = np.array([46.0, 82.0, 39.0], dtype=np.float32)
    mid_g = np.array([72.0, 114.0, 52.0], dtype=np.float32)
    dry_g = np.array([112.0, 124.0, 62.0], dtype=np.float32)

    col = np.where(
        base_mix[..., None] < 0.62,
        dark_g + (mid_g - dark_g) * (base_mix[..., None] / 0.62),
        mid_g + (dry_g - mid_g) * ((base_mix[..., None] - 0.62) / 0.38),
    )
    # Subtle speckled flock & carpet tuft shading
    tuft = (weave - 0.5) * 14.0 + fibers * 8.5 + (n4 - 0.5) * 18.0
    col += tuft[..., None]
    # Faint roll crease darkening & highlight ridge
    col *= (1.0 - crease[..., None] * 0.55)
    # Subtle printed dirt/soil flecks near dry zones
    speck = (rng.random((S, S)) > 0.965).astype(np.float32)
    col = col * (1.0 - speck[..., None] * 0.35) + np.array([138.0, 118.0, 78.0]) * (speck[..., None] * 0.35)

    albedo = np.clip(col, 0, 255).astype(np.uint8)
    height = np.clip(0.42 * weave + 0.25 * n4 + 0.18 * n3 + 0.15 * np.clip(fibers * 0.25 + 0.5, 0, 1) - crease * 0.6, 0.0, 1.0)
    normal = _height_to_normal(height, strength=3.4, periodic=True)

    ap = os.path.join(TEX_DIR, "teppich.webp")
    np_ = os.path.join(TEX_DIR, "teppich_n.webp")
    Image.fromarray(albedo, "RGB").save(ap, "WEBP", quality=72, method=6)
    Image.fromarray(normal, "RGB").save(np_, "WEBP", quality=68, method=6)
    print(f"Wrote {ap} ({os.path.getsize(ap)//1024}KB) and {np_} ({os.path.getsize(np_)//1024}KB)")


def _make_tile_height(sz, mode, seed=1):
    rng = np.random.default_rng(seed)
    n2 = _periodic_noise(sz, sz, 10, 10, seed=seed)
    n3 = _periodic_noise(sz, sz, 28, 28, seed=seed + 7)
    fib = rng.random((sz, sz)).astype(np.float32)
    if mode == "bark":
        yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32)
        ridge = 0.5 + 0.5 * np.sin(xx * 0.26 + n2 * 4.5)
        return np.clip(0.55 * ridge + 0.25 * n3 + 0.20 * fib, 0, 1)
    if mode == "flock":
        return np.clip(0.40 * n2 + 0.35 * n3 + 0.25 * fib, 0, 1)
    if mode == "tire":
        yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32)
        rib = 0.5 + 0.5 * np.sin(yy * 0.45 + np.sin(xx * 0.25) * 1.1)
        return np.clip(0.72 * rib + 0.28 * n3, 0, 1)
    if mode == "plastic":
        return np.clip(0.6 + 0.2 * n2 + 0.1 * fib, 0, 1)
    if mode == "fabric":
        yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32)
        wv = 0.5 + 0.25 * np.sin(xx * 0.9) + 0.25 * np.sin(yy * 0.9)
        return np.clip(0.7 * wv + 0.3 * n2, 0, 1)
    return np.clip(0.5 * n2 + 0.5 * n3, 0, 1)


def _paint_tile(draw_fn, sz):
    img = Image.new("RGB", (sz, sz))
    draw_fn(img)
    return np.array(img, dtype=np.uint8)


def _put_tile(atlas_c, atlas_h, col, row, sz, rgb, hmap):
    y0, x0 = row * sz, col * sz
    atlas_c[y0:y0 + sz, x0:x0 + sz] = rgb
    atlas_h[y0:y0 + sz, x0:x0 + sz] = hmap


def _load_font(size):
    for fp in ("C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/calibrib.ttf"):
        if os.path.isfile(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_prop_atlas():
    """4x4 grid, 256x256 per tile -> 1024x1024 atlas.
    Row 0: (0,0) Bark | (1,0) Deciduous Flock | (2,0) Pine Needles | (3,0) Shrub/Moss
    Row 1: (0,1) Baseplate Plastic | (1,1) Granite Rock | (2,1) Barrier Red/White Decal | (3,1) Barrier Molded Back
    Row 2: (0,2) Tire Rubber Tread | (1,2) Tire Painted Red | (2,2) Tire Painted White | (3,2) Marshal Metal Frame
    Row 3: (0,3) Marshal Flag Yellow/Check | (1,3) Paddock Tent Blue/White | (2,3) Safety Cone Orange | (3,3) Brake Board 50/100m
    """
    os.makedirs(PROP_DIR, exist_ok=True)
    T = 256
    atlas_c = np.zeros((T * 4, T * 4, 3), dtype=np.uint8)
    atlas_h = np.full((T * 4, T * 4), 0.5, dtype=np.float32)

    def noise_rgb(base_a, base_b, hmap, seed, spk=0.0):
        rng = np.random.default_rng(seed)
        c = base_a[None, None, :] + (base_b - base_a)[None, None, :] * hmap[..., None]
        if spk > 0:
            c += rng.normal(0.0, spk, c.shape)
        return np.clip(c, 0, 255).astype(np.uint8)

    # (0,0) Bark
    hb = _make_tile_height(T, "bark", 101)
    _put_tile(atlas_c, atlas_h, 0, 0, T, noise_rgb(np.array([62, 46, 33]), np.array([118, 92, 68]), hb, 102, 7.0), hb)
    # (1,0) Flocked deciduous summer green (Noch/Busch foam look)
    hf = _make_tile_height(T, "flock", 111)
    _put_tile(atlas_c, atlas_h, 1, 0, T, noise_rgb(np.array([34, 72, 24]), np.array([118, 158, 52]), hf, 112, 16.0), hf)
    # (2,0) Dark pine needle tufts
    hp = _make_tile_height(T, "flock", 121)
    _put_tile(atlas_c, atlas_h, 2, 0, T, noise_rgb(np.array([22, 48, 24]), np.array([68, 108, 52]), hp, 122, 15.0), hp)
    # (3,0) Shrub / moss blend with tiny bright tips
    hs = _make_tile_height(T, "flock", 131)
    _put_tile(atlas_c, atlas_h, 3, 0, T, noise_rgb(np.array([42, 74, 28]), np.array([128, 148, 60]), hs, 132, 18.0), hs)

    # (0,1) Dark-green molded plastic diorama baseplate
    hpl = _make_tile_height(T, "plastic", 141)
    _put_tile(atlas_c, atlas_h, 0, 1, T, noise_rgb(np.array([34, 56, 30]), np.array([52, 78, 42]), hpl, 142, 3.0), hpl)
    # (1,1) Miniature granite rock
    hr = _make_tile_height(T, "bark", 151)
    _put_tile(atlas_c, atlas_h, 1, 1, T, noise_rgb(np.array([86, 84, 78]), np.array([162, 158, 146]), hr, 152, 9.0), hr)
    # (2,1) Clip-on 1:50 red/white racing barrier with decal band
    def _barrier_front(img):
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, T, T], fill=(238, 238, 236))
        # Red top and bottom stripes + angled blocks
        d.rectangle([0, 0, T, 34], fill=(208, 30, 28))
        d.rectangle([0, T - 44, T, T], fill=(195, 28, 26))
        # Molded vertical stiffening ribs
        for rx in range(24, T, 48):
            d.rectangle([rx, 34, rx + 5, T - 44], fill=(210, 210, 208))
        # Sponsor stripe center
        d.rectangle([0, 92, T, 158], fill=(18, 52, 122))
        fnt = _load_font(34)
        d.text((18, 106), "OMEGASIM", fill=(246, 248, 250), font=fnt)
        fnt2 = _load_font(18)
        d.text((98, 216), "1:50", fill=(246, 246, 244), font=fnt2)
    hbr = _make_tile_height(T, "plastic", 161)
    _put_tile(atlas_c, atlas_h, 2, 1, T, _paint_tile(_barrier_front, T), hbr)
    # (3,1) Barrier molded red/white clip-on reverse
    def _barrier_red(img):
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, T, T], fill=(202, 34, 30))
        d.rectangle([0, 0, T, 28], fill=(238, 238, 236))
        d.rectangle([0, T - 32, T, T], fill=(165, 24, 22))
        for rx in range(20, T, 40):
            d.rectangle([rx, 28, rx + 8, T - 32], fill=(176, 24, 22))
    _put_tile(atlas_c, atlas_h, 3, 1, T, _paint_tile(_barrier_red, T), hbr)

    # (0,2) Molded black rubber tire tread
    ht = _make_tile_height(T, "tire", 171)
    _put_tile(atlas_c, atlas_h, 0, 2, T, noise_rgb(np.array([26, 27, 29]), np.array([56, 58, 62]), ht, 172, 4.0), ht)
    # (1,2) Tire wall painted red
    _put_tile(atlas_c, atlas_h, 1, 2, T, noise_rgb(np.array([150, 28, 26]), np.array([208, 42, 38]), ht, 173, 6.0), ht)
    # (2,2) Tire wall painted white
    _put_tile(atlas_c, atlas_h, 2, 2, T, noise_rgb(np.array([196, 196, 192]), np.array([238, 238, 234]), ht, 174, 5.0), ht)
    # (3,2) Galvanized tubular metal booth frame / roof
    hm = _make_tile_height(T, "plastic", 181)
    _put_tile(atlas_c, atlas_h, 3, 2, T, noise_rgb(np.array([138, 146, 156]), np.array([192, 198, 206]), hm, 182, 4.0), hm)

    # (0,3) Marshal flag (bright safety yellow + checkered corner)
    def _flag(img):
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, T, T], fill=(242, 206, 28))
        cs = 32
        for r in range(3):
            for c in range(3):
                col = (24, 26, 28) if (r + c) % 2 == 0 else (248, 248, 246)
                d.rectangle([c * cs, r * cs, (c + 1) * cs, (r + 1) * cs], fill=col)
    hfb = _make_tile_height(T, "fabric", 191)
    _put_tile(atlas_c, atlas_h, 0, 3, T, _paint_tile(_flag, T), hfb)
    # (1,3) Paddock tent striped white/blue/red motorsport canvas
    def _tent(img):
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, T, T], fill=(242, 244, 246))
        d.rectangle([0, 0, T, 56], fill=(20, 68, 148))
        d.rectangle([0, 56, T, 74], fill=(214, 34, 32))
        d.rectangle([0, T - 52, T, T], fill=(20, 68, 148))
        fnt = _load_font(36)
        d.text((28, 108), "PADDOCK", fill=(20, 68, 148), font=fnt)
    _put_tile(atlas_c, atlas_h, 1, 3, T, _paint_tile(_tent, T), hfb)
    # (2,3) Safety cone bright orange with white reflective collar
    def _cone(img):
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, T, T], fill=(238, 92, 22))
        d.rectangle([0, 88, T, 134], fill=(244, 244, 246))
        d.rectangle([0, 166, T, 190], fill=(244, 244, 246))
    _put_tile(atlas_c, atlas_h, 2, 3, T, _paint_tile(_cone, T), hpl)
    # (3,3) Checkered 100m brake marker board
    def _board(img):
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, T, T], fill=(246, 246, 244))
        d.rectangle([0, 0, T, T], outline=(24, 24, 26), width=14)
        d.rectangle([18, 18, T - 18, 52], fill=(208, 30, 28))
        fnt = _load_font(104)
        d.text((34, 72), "100", fill=(18, 20, 24), font=fnt)
        d.rectangle([18, T - 46, T - 18, T - 18], fill=(24, 24, 26))
    _put_tile(atlas_c, atlas_h, 3, 3, T, _paint_tile(_board, T), hpl)

    # Save atlas & normal map (clamp non-periodic tile edges softly by computing normal per atlas)
    normal = _height_to_normal(atlas_h, strength=2.6, periodic=False)
    ap = os.path.join(PROP_DIR, "atlas.webp")
    np_ = os.path.join(PROP_DIR, "atlas_n.webp")
    Image.fromarray(atlas_c, "RGB").save(ap, "WEBP", quality=72, method=6)
    Image.fromarray(normal, "RGB").save(np_, "WEBP", quality=62, method=6)
    print(f"Wrote {ap} ({os.path.getsize(ap)//1024}KB) and {np_} ({os.path.getsize(np_)//1024}KB)")


def main():
    build_teppich_mat()
    build_prop_atlas()


if __name__ == "__main__":
    main()
