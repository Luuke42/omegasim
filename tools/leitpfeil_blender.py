#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generates AAA/film-reference 1:50 motorsport track guidance props in Blender 5.3
for OmegaSim (InDeQ-Ring / roll-out racing circuits).

Exports img/deko/leitpfeil/{modell.json, modell.bin, atlas.webp, atlas_n.webp, LIZENZ.txt}
in exact OmegaSim VF_KMODELLE v2 format (<8f verts + <H uint16 indices,
visible base at y=0, top at y=1, ballast skirt down to y=-0.10 to prevent slope gaps).

Variants (front faces +Z for chevrons, divider block aligned along local X):
  0: Leitpfeil_Links       - Single red/white reflective '<<<' chevron board on twin steel posts
  1: Leitpfeil_Rechts      - Single red/white reflective '>>>' chevron board on twin steel posts
  2: Leitpfeil_DoppelLinks - Wide double-bay '<<< <<<' hairpin chevron on 3-post A-frame truss + beacons
  3: Leitkegel_Trenner     - Low-profile beveled FIA red/white interlocking lane divider block + delineators

Also renders a studio close-up proof sheet to an optional path passed after `--`:
    blender --background --python tools/leitpfeil_blender.py -- <closeup_png_path>
"""
import io
import json
import math
import os
import struct
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT_DIR = os.path.join(REPO, "img", "deko", "leitpfeil")

# Parse optional close-up render path after "--"
CLOSEUP_PATH = None
if "--" in sys.argv:
    _rest = sys.argv[sys.argv.index("--") + 1:]
    if _rest:
        CLOSEUP_PATH = _rest[0]

# Atlas layout (1024x1024, 2x2 major tiles + sub-quads in (0,1)):
#   (0,0): Chevron Left  '<<<'  (u: 0..0.5, v: 0..0.5)
#   (1,0): Chevron Right '>>>'  (u: 0.5..1, v: 0..0.5)
#   (0,1): Structural materials 2x2 sub-atlas (u: 0..0.5, v: 0.5..1.0):
#       sub (0,0) = galvanized steel
#       sub (1,0) = cast concrete ballast
#       sub (0,1) = dark anodized aluminum / rubber
#       sub (1,1) = amber safety beacon / red reflector
#   (1,1): FIA red/white molded HDPE divider + reflector strip (u: 0.5..1, v: 0.5..1)
UV_CHEV_L = (0.0, 0.0, 0.5, 0.5)
UV_CHEV_R = (0.5, 0.0, 1.0, 0.5)
UV_STEEL = (0.0, 0.5, 0.25, 0.75)
UV_CONCRETE = (0.25, 0.5, 0.5, 0.75)
UV_DARK_ALU = (0.0, 0.75, 0.25, 1.0)
UV_AMBER = (0.25, 0.75, 0.5, 1.0)
UV_DIVIDER = (0.5, 0.5, 1.0, 1.0)
UV_RED_SOLID = (0.54, 0.56, 0.62, 0.64)
UV_WHITE_SOLID = (0.72, 0.56, 0.78, 0.64)


def _fbm_noise(h, w, freqs=(4, 12, 32, 64), seed=7):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    tot = 0.0
    yy = np.arange(h, dtype=np.float32)
    xx = np.arange(w, dtype=np.float32)
    for f in freqs:
        gh, gw = max(2, f), max(2, f)
        g = rng.random((gh, gw), dtype=np.float32)
        fy = yy * (gh / h)
        fx = xx * (gw / w)
        yi = np.floor(fy).astype(np.int32)
        xi = np.floor(fx).astype(np.int32)
        ty = fy - yi
        tx = fx - xi
        sy = ty * ty * (3.0 - 2.0 * ty)
        sx = tx * tx * (3.0 - 2.0 * tx)
        y0, y1 = yi % gh, (yi + 1) % gh
        x0, x1 = xi % gw, (xi + 1) % gw
        a = g[np.ix_(y0, x0)] + (g[np.ix_(y0, x1)] - g[np.ix_(y0, x0)]) * sx[None, :]
        b = g[np.ix_(y1, x0)] + (g[np.ix_(y1, x1)] - g[np.ix_(y1, x0)]) * sx[None, :]
        acc += (a + (b - a) * sy[:, None]) * amp
        tot += amp
        amp *= 0.52
    return acc / max(1e-6, tot)


def _height_to_normal(height, strength=2.6):
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv_l * 0.5 + 0.5, ny * inv_l * 0.5 + 0.5, nz * inv_l * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _draw_chevron_tile(size, point_left=True, seed=11):
    """512x512 vivid FIA motorsport chevron board with micro-prismatic texture, rivets & bezel."""
    img = Image.new("RGB", (size, size), (242, 244, 247))
    h_img = Image.new("L", (size, size), 128)
    dr = ImageDraw.Draw(img)
    hd = ImageDraw.Draw(h_img)

    # Outer dark anodized margin & crisp white inner surround
    border = int(size * 0.045)
    dr.rectangle([0, 0, size - 1, size - 1], fill=(28, 30, 34))
    dr.rectangle([border // 2, border // 2, size - 1 - border // 2, size - 1 - border // 2], fill=(246, 247, 250))

    # Crisp diagonal chevrons pointing LEFT ('<<<') or RIGHT ('>>>')
    # A chevron pointing LEFT has its vertex on the left at mid-height (y = size/2)
    red = (206, 22, 26)
    n_chev = 3
    band = size / n_chev
    cy = size * 0.5
    slant = size * 0.29
    inner_top = border
    inner_bot = size - border

    for k in range(-2, n_chev + 3):
        x0 = k * band + (band * 0.14 if point_left else -band * 0.14)
        w = band * 0.52
        if point_left:
            poly = [
                (x0 + slant, inner_top),
                (x0 + slant + w, inner_top),
                (x0 + w, cy),
                (x0 + slant + w, inner_bot),
                (x0 + slant, inner_bot),
                (x0, cy),
            ]
        else:
            poly = [
                (x0 - slant, inner_top),
                (x0 - slant + w, inner_top),
                (x0 + w, cy),
                (x0 - slant + w, inner_bot),
                (x0 - slant, inner_bot),
                (x0, cy),
            ]
        dr.polygon(poly, fill=red)
        hd.polygon(poly, fill=146)

    # Re-stamp clean crisp outer dark aluminum rim around inner graphic
    dr.rectangle([0, 0, size - 1, border - 1], fill=(28, 30, 34))
    dr.rectangle([0, size - border, size - 1, size - 1], fill=(28, 30, 34))
    dr.rectangle([0, 0, border - 1, size - 1], fill=(28, 30, 34))
    dr.rectangle([size - border, 0, size - 1, size - 1], fill=(28, 30, 34))
    # Subtle silver inner chamfer line
    dr.rectangle([border, border, size - border - 1, size - border - 1], outline=(182, 188, 196), width=3)
    hd.rectangle([border, border, size - border - 1, size - border - 1], outline=96, width=4)

    # Corner & edge rivets
    riv_pts = []
    for rx in (int(border * 0.5), size - int(border * 0.5)):
        for ry in (int(size * 0.15), int(size * 0.5), int(size * 0.85)):
            riv_pts.append((rx, ry))
    for rx in (int(size * 0.2), int(size * 0.5), int(size * 0.8)):
        for ry in (int(border * 0.5), size - int(border * 0.5)):
            riv_pts.append((rx, ry))
    for rx, ry in riv_pts:
        dr.ellipse([rx - 4, ry - 4, rx + 4, ry + 4], fill=(168, 174, 182), outline=(45, 48, 54), width=1)
        hd.ellipse([rx - 4, ry - 4, rx + 4, ry + 4], fill=215)

    # Micro-prismatic retroreflective diamond sparkle + subtle weathering
    arr = np.asarray(img, dtype=np.float32)
    harr = np.asarray(h_img, dtype=np.float32) / 255.0
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    prism = np.sin((xx + yy) * (math.tau / 8.0)) * np.sin((xx - yy) * (math.tau / 8.0))
    n_weath = _fbm_noise(size, size, freqs=(6, 18, 48), seed=seed)
    # Slight dirt gradient near lower bezel
    dirt = np.clip((yy / size - 0.72) / 0.28, 0.0, 1.0) * (0.25 + 0.75 * n_weath) * 0.14
    arr = arr * (1.0 - dirt[..., None]) + np.array([78.0, 74.0, 66.0]) * dirt[..., None]
    arr += prism[..., None] * 4.5 + (n_weath[..., None] - 0.5) * 9.0
    harr = np.clip(harr + prism * 0.04 + (n_weath - 0.5) * 0.03, 0.0, 1.0)

    return np.clip(arr, 0, 255).astype(np.uint8), harr


def build_atlas():
    os.makedirs(OUT_DIR, exist_ok=True)
    S = 1024
    H = S // 2
    Q = S // 4
    albedo = np.zeros((S, S, 3), dtype=np.uint8)
    height = np.full((S, S), 0.5, dtype=np.float32)

    # (0,0): Chevron Left '<<<'
    albedo[0:H, 0:H], height[0:H, 0:H] = _draw_chevron_tile(H, point_left=True, seed=101)
    # (1,0): Chevron Right '>>>'
    albedo[0:H, H:S], height[0:H, H:S] = _draw_chevron_tile(H, point_left=False, seed=202)

    # (0,1) sub (0,0): Brushed galvanized steel
    n_st = _fbm_noise(Q, Q, freqs=(8, 24, 64), seed=303)
    streak = _fbm_noise(Q, Q, freqs=(4, 48), seed=304)
    streak = np.repeat(streak[:, ::8], 8, axis=1)[:Q, :Q]
    st_val = 148.0 + (n_st - 0.5) * 34.0 + (streak - 0.5) * 26.0
    st_rgb = np.stack([st_val * 0.98, st_val * 1.00, st_val * 1.04], axis=-1)
    # Subtle zinc spangle flecks
    rng = np.random.default_rng(305)
    spangle = rng.normal(0.0, 6.0, (Q, Q))
    st_rgb += spangle[..., None]
    albedo[H:H + Q, 0:Q] = np.clip(st_rgb, 0, 255).astype(np.uint8)
    height[H:H + Q, 0:Q] = np.clip(0.5 + (streak - 0.5) * 0.25 + (n_st - 0.5) * 0.15, 0.0, 1.0)

    # (0,1) sub (1,0): Cast architectural concrete ballast
    n_c1 = _fbm_noise(Q, Q, freqs=(6, 18, 48, 96), seed=404)
    pits = (rng.random((Q, Q)) > 0.982).astype(np.float32)
    c_val = 152.0 + (n_c1 - 0.5) * 44.0 - pits * 38.0
    c_rgb = np.stack([c_val * 1.02, c_val * 1.00, c_val * 0.95], axis=-1)
    albedo[H:H + Q, Q:H] = np.clip(c_rgb, 0, 255).astype(np.uint8)
    height[H:H + Q, Q:H] = np.clip(0.5 + (n_c1 - 0.5) * 0.40 - pits * 0.35, 0.0, 1.0)

    # (0,1) sub (0,1): Dark anodized aluminum / charcoal trim / rubber
    n_d = _fbm_noise(Q, Q, freqs=(10, 32, 64), seed=505)
    d_val = 44.0 + (n_d - 0.5) * 16.0
    albedo[H + Q:S, 0:Q] = np.clip(np.stack([d_val, d_val * 1.02, d_val * 1.06], axis=-1), 0, 255).astype(np.uint8)
    height[H + Q:S, 0:Q] = np.clip(0.5 + (n_d - 0.5) * 0.18, 0.0, 1.0)

    # (0,1) sub (1,1): Amber safety beacon / Fresnel dome lenses
    yy, xx = np.mgrid[0:Q, 0:Q].astype(np.float32)
    ribs = 0.5 + 0.5 * np.sin(yy * (math.tau / 14.0))
    am_rgb = np.stack([
        245.0 - ribs * 22.0,
        158.0 + ribs * 38.0,
        18.0 + ribs * 20.0,
    ], axis=-1)
    albedo[H + Q:S, Q:H] = np.clip(am_rgb, 0, 255).astype(np.uint8)
    height[H + Q:S, Q:H] = 0.38 + ribs * 0.34

    # (1,1): FIA red/white molded HDPE divider block with reflective strip & skirt wear
    div = Image.new("RGB", (H, H), (236, 238, 241))
    dh = Image.new("L", (H, H), 128)
    dd = ImageDraw.Draw(div)
    dhd = ImageDraw.Draw(dh)
    # 2 bold alternating blocks along U (red left half, white right half) + dark recessed panel seam
    dd.rectangle([0, 0, H // 2 - 1, H - 1], fill=(208, 24, 28))
    dd.rectangle([H // 2, 0, H - 1, H - 1], fill=(242, 244, 246))
    # Subtle horizontal mold ribs & bottom dark scuff skirt
    for ry in (int(H * 0.22), int(H * 0.72)):
        dd.rectangle([0, ry - 3, H - 1, ry + 3], fill=(120, 120, 125))
        dhd.rectangle([0, ry - 3, H - 1, ry + 3], fill=82)
    # Center vertical interlocking seam groove
    dd.rectangle([H // 2 - 5, 0, H // 2 + 5, H - 1], fill=(86, 86, 92))
    dhd.rectangle([H // 2 - 5, 0, H // 2 + 5, H - 1], fill=68)
    # High-vis reflective band across mid-waist
    dd.rectangle([0, int(H * 0.44), H // 2 - 6, int(H * 0.56)], fill=(250, 248, 242))
    dd.rectangle([H // 2 + 6, int(H * 0.44), H - 1, int(H * 0.56)], fill=(224, 34, 30))
    darr = np.asarray(div, dtype=np.float32)
    dharr = np.asarray(dh, dtype=np.float32) / 255.0
    n_hdpe = _fbm_noise(H, H, freqs=(12, 36, 80), seed=606)
    yy2 = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    scuff = np.clip((yy2 - 0.76) / 0.24, 0.0, 1.0) * (0.4 + 0.6 * n_hdpe) * 0.34
    darr = darr * (1.0 - scuff[..., None]) + np.array([58.0, 56.0, 52.0]) * scuff[..., None]
    darr += (n_hdpe[..., None] - 0.5) * 14.0
    albedo[H:S, H:S] = np.clip(darr, 0, 255).astype(np.uint8)
    height[H:S, H:S] = np.clip(dharr + (n_hdpe - 0.5) * 0.09, 0.0, 1.0)

    # Save WebP albedo + tangent-space normal map
    atlas_path = os.path.join(OUT_DIR, "atlas.webp")
    norm_path = os.path.join(OUT_DIR, "atlas_n.webp")
    Image.fromarray(albedo, mode="RGB").save(atlas_path, "WEBP", quality=92, method=6)
    norm_rgb = _height_to_normal(height, strength=3.0)
    Image.fromarray(norm_rgb, mode="RGB").save(norm_path, "WEBP", quality=90, method=6)
    return atlas_path, norm_path


def _apply_uv_rect(faces, uv_layer, rect, mode="box", pad=0.008, u_scale=1.0, v_scale=1.0, face_axis="Z"):
    if not faces:
        return
    u0, v0, u1, v1 = rect
    u0 += pad
    v0 += pad
    u1 -= pad
    v1 -= pad
    du = max(1e-5, u1 - u0)
    dv = max(1e-5, v1 - v0)

    if mode == "planar_front":
        xs = [v.co.x for f in faces for v in f.verts]
        ys = [v.co.y for f in faces for v in f.verts]
        zs = [v.co.z for f in faces for v in f.verts]
        x0, xr = min(xs), max(1e-5, max(xs) - min(xs))
        y0, yr = min(ys), max(1e-5, max(ys) - min(ys))
        z0, zr = min(zs), max(1e-5, max(zs) - min(zs))
        for f in faces:
            for loop in f.loops:
                co = loop.vert.co
                lu = (co.x - x0) / xr if face_axis == "Z" else (co.z - z0) / zr
                # Image row 0 (v=0) is TOP (+Y) in WebGL ImageTexture / atlas layout
                lv = 1.0 - (co.y - y0) / yr
                loop[uv_layer].uv = (u0 + max(0.0, min(1.0, lu)) * du, v0 + max(0.0, min(1.0, lv)) * dv)
    else:
        for f in faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                if ay >= ax and ay >= az:
                    su, sv = co.x * u_scale, co.z * v_scale
                elif ax >= az:
                    su, sv = co.z * u_scale, co.y * v_scale
                else:
                    su, sv = co.x * u_scale, co.y * v_scale
                fu = su - math.floor(su)
                fv = sv - math.floor(sv)
                loop[uv_layer].uv = (u0 + fu * du, v0 + fv * dv)


class AAAPropBuilder:
    def __init__(self, name, variante):
        self.name = name
        self.variante = variante
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, uv_rect, rot_euler=(0.0, 0.0, 0.0), bevel=0.015, segs=2, uv_mode="box", u_scale=1.2, v_scale=1.2, pad=0.010):
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot_euler[2], 4, "Z")
            @ Matrix.Rotation(rot_euler[1], 4, "Y")
            @ Matrix.Rotation(rot_euler[0], 4, "X")
            @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        )
        before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        vset = set(res["verts"])
        if bevel > 0.0:
            edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            if edges:
                bmesh.ops.bevel(
                    self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                    segments=segs, affect="EDGES", clamp_overlap=True,
                )
        new_faces = [f for f in self.bm.faces if f not in before]
        self.bm.normal_update()
        _apply_uv_rect(new_faces, self.uv_layer, uv_rect, mode=uv_mode, pad=pad, u_scale=u_scale, v_scale=v_scale)
        return new_faces

    def add_cyl(self, p0, p1, r0, r1, uv_rect, segs=24, pad=0.012, u_scale=2.0, v_scale=2.0):
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-5:
            return []
        mid = (v0 + v1) * 0.5
        rot = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized()).to_matrix().to_4x4()
        mat = Matrix.Translation(mid) @ rot
        before = set(self.bm.faces)
        bmesh.ops.create_cone(
            self.bm, cap_ends=True, cap_tris=True, segments=segs,
            radius1=r0, radius2=r1, depth=length, matrix=mat,
        )
        new_faces = [f for f in self.bm.faces if f not in before]
        self.bm.normal_update()
        _apply_uv_rect(new_faces, self.uv_layer, uv_rect, mode="box", pad=pad, u_scale=u_scale, v_scale=v_scale)
        return new_faces

    def add_plate_with_bezel(self, cx, cy, cz, w, h, d, face_uv):
        """Extruded beveled aluminum sign cabinet with recessed front chevron plate (+Z),
        beveled perimeter molding, rear horizontal channels, and stainless corner bolts."""
        # Rear aluminum cabinet backing
        self.add_box((cx, cy, cz - d * 0.45), (w, h, d * 0.72), UV_STEEL, bevel=0.018, segs=2, u_scale=1.1, v_scale=1.1)
        # Beveled dark anodized outer bezel frame (4 perimeter rails)
        bw = 0.042
        fd = 0.042
        fz = cz + d * 0.06
        self.add_box((cx, cy + h * 0.5 - bw * 0.5, fz), (w + 0.03, bw, fd), UV_DARK_ALU, bevel=0.010, segs=2)
        self.add_box((cx, cy - h * 0.5 + bw * 0.5, fz), (w + 0.03, bw, fd), UV_DARK_ALU, bevel=0.010, segs=2)
        self.add_box((cx - w * 0.5 + bw * 0.5, cy, fz), (bw, h - bw * 1.4, fd), UV_DARK_ALU, bevel=0.010, segs=2)
        self.add_box((cx + w * 0.5 - bw * 0.5, cy, fz), (bw, h - bw * 1.4, fd), UV_DARK_ALU, bevel=0.010, segs=2)
        # Recessed front reflective sign graphic panel (facing +Z, planar UV fit)
        inner_w = w - bw * 1.75
        inner_h = h - bw * 1.75
        before = set(self.bm.faces)
        bmesh.ops.create_grid(
            self.bm, x_segments=1, y_segments=1, size=0.5,
            matrix=Matrix.Translation(Vector((cx, cy, cz + d * 0.045))) @ Matrix.Diagonal((inner_w, inner_h, 1.0, 1.0)),
        )
        new_faces = [f for f in self.bm.faces if f not in before]
        self.bm.normal_update()
        for f in new_faces:
            if f.normal.z < 0:
                f.normal_flip()
        self.bm.normal_update()
        _apply_uv_rect(new_faces, self.uv_layer, face_uv, mode="planar_front", pad=0.012, face_axis="Z")

        # Rear extruded horizontal C-channel mounting rails
        for ry in (cy - h * 0.27, cy + h * 0.27):
            self.add_box((cx, ry, cz - d * 0.96), (w * 0.92, 0.048, 0.046), UV_DARK_ALU, bevel=0.008, segs=2)

        # Corner rubber bumper guards
        for sx in (-1, 1):
            for sy in (-1, 1):
                self.add_box(
                    (cx + sx * (w * 0.5 - 0.01), cy + sy * (h * 0.5 - 0.01), cz + d * 0.04),
                    (0.065, 0.065, d * 0.95), UV_DARK_ALU, bevel=0.016, segs=2,
                )

    def add_post_assembly(self, px, z_front, z_rear, sign_top_y, foot_w=0.22, add_beacon=False):
        """24-seg galvanized post, flange plate with 6 hex bolts, concrete ballast foot w/ skirt,
        rear diagonal A-frame brace, sliding clamp collars & top cap/beacon."""
        # Stepped cast-concrete ballast block (skirt extends down to -0.10 below ground!)
        self.add_box((px, 0.04, (z_front + z_rear) * 0.5), (foot_w, 0.10, abs(z_front - z_rear) + 0.28), UV_CONCRETE, bevel=0.022, segs=2)
        self.add_box((px, -0.055, (z_front + z_rear) * 0.5), (foot_w * 0.94, 0.09, abs(z_front - z_rear) + 0.24), UV_CONCRETE, bevel=0.014, segs=1)
        # Raised plinth collar beneath front post
        self.add_box((px, 0.105, z_front), (0.17, 0.036, 0.17), UV_CONCRETE, bevel=0.010, segs=2)

        # Circular bolted steel flange plate (24 segments) + 6 bolt heads
        self.add_cyl((px, 0.118, z_front), (px, 0.140, z_front), 0.072, 0.068, UV_DARK_ALU, segs=24)
        for bi in range(6):
            ang = bi * math.tau / 6.0
            bx = px + math.cos(ang) * 0.054
            bz = z_front + math.sin(ang) * 0.054
            self.add_cyl((bx, 0.136, bz), (bx, 0.156, bz), 0.0085, 0.0085, UV_STEEL, segs=6)

        # Main vertical galvanized tubular steel post (24 segs)
        self.add_cyl((px, 0.135, z_front), (px, sign_top_y + 0.035, z_front), 0.034, 0.034, UV_STEEL, segs=24)

        # Rear mounting clamp collars (24 segs)
        for cy in (sign_top_y - 0.14, sign_top_y - 0.44):
            self.add_cyl((px, cy - 0.022, z_front), (px, cy + 0.022, z_front), 0.044, 0.044, UV_DARK_ALU, segs=24)

        # Diagonal rear A-frame steel strut anchored to rear ballast bracket
        self.add_cyl((px, 0.115, z_rear), (px, 0.138, z_rear), 0.052, 0.048, UV_DARK_ALU, segs=24)
        self.add_cyl((px, 0.13, z_rear), (px, sign_top_y - 0.22, z_front - 0.015), 0.022, 0.022, UV_STEEL, segs=24)
        # Short horizontal lower tie brace
        self.add_cyl((px, 0.22, z_rear + (z_front - z_rear) * 0.16), (px, 0.22, z_front - 0.02), 0.018, 0.018, UV_DARK_ALU, segs=24)

        # Post top weather cap or amber safety beacon dome (24 segs)
        if add_beacon:
            self.add_cyl((px, sign_top_y + 0.028, z_front), (px, sign_top_y + 0.068, z_front), 0.052, 0.048, UV_DARK_ALU, segs=24)
            self.add_cyl((px, sign_top_y + 0.066, z_front), (px, sign_top_y + 0.128, z_front), 0.044, 0.038, UV_AMBER, segs=24)
            self.add_cyl((px, sign_top_y + 0.128, z_front), (px, sign_top_y + 0.145, z_front), 0.038, 0.014, UV_AMBER, segs=24)
        else:
            self.add_cyl((px, sign_top_y + 0.028, z_front), (px, sign_top_y + 0.052, z_front), 0.039, 0.035, UV_DARK_ALU, segs=24)

    def add_extruded_divider_profile(self, half_len=1.70):
        """Sweeps a realistic curved/beveled FIA lane divider cross-section along X."""
        # Cross-section in (z, y) plane: skirt goes down to -0.10, visible body 0..0.58
        profile = [
            (-0.40, -0.10),
            (-0.42, 0.02),
            (-0.40, 0.10),
            (-0.34, 0.17),
            (-0.23, 0.27),
            (-0.18, 0.44),
            (-0.15, 0.54),
            (-0.10, 0.58),
            (0.10, 0.58),
            (0.15, 0.54),
            (0.18, 0.44),
            (0.23, 0.27),
            (0.34, 0.17),
            (0.40, 0.10),
            (0.42, 0.02),
            (0.40, -0.10),
        ]
        # 5 longitudinal bays along X for crisp red/white UV alternation
        xs = [-half_len, -half_len * 0.6, -half_len * 0.2, half_len * 0.2, half_len * 0.6, half_len]
        rings = []
        for x in xs:
            ring = [self.bm.verts.new(Vector((x, y, z))) for (z, y) in profile]
            rings.append(ring)

        n_p = len(profile)
        new_faces = []
        for bi in range(len(xs) - 1):
            ra, rb = rings[bi], rings[bi + 1]
            # Alternating red/white band per bay via UV sub-range
            u_a = 0.51 if bi % 2 == 0 else 0.76
            u_b = 0.73 if bi % 2 == 0 else 0.98
            for j in range(n_p):
                jn = (j + 1) % n_p
                f = self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn]))
                new_faces.append(f)
                va = 0.98 - max(0.0, min(1.0, (profile[j][1] + 0.10) / 0.68)) * 0.46
                vb = 0.98 - max(0.0, min(1.0, (profile[jn][1] + 0.10) / 0.68)) * 0.46
                for loop in f.loops:
                    co = loop.vert.co
                    lu = u_a if abs(co.x - xs[bi]) < 1e-4 else u_b
                    lv = va if abs(co.y - profile[j][1]) < 1e-4 and abs(co.z - profile[j][0]) < 1e-4 else vb
                    loop[self.uv_layer].uv = (lu, lv)

        # End caps with solid red/white UV
        f0 = self.bm.faces.new(list(reversed(rings[0])))
        f1 = self.bm.faces.new(rings[-1])
        self.bm.normal_update()
        _apply_uv_rect([f0], self.uv_layer, UV_RED_SOLID, mode="box", pad=0.004)
        _apply_uv_rect([f1], self.uv_layer, UV_RED_SOLID, mode="box", pad=0.004)

        # Interlocking steel connector pins & socket collars at both ends (24 segs)
        self.add_cyl((half_len - 0.02, 0.24, 0.0), (half_len + 0.16, 0.24, 0.0), 0.048, 0.044, UV_STEEL, segs=24)
        self.add_cyl((-half_len - 0.10, 0.24, 0.0), (-half_len + 0.02, 0.24, 0.0), 0.068, 0.068, UV_DARK_ALU, segs=24)
        # Forklift recessed side pocket pads on both flanks
        for sx in (-half_len * 0.42, half_len * 0.42):
            for sz in (-0.33, 0.33):
                self.add_box((sx, 0.09, sz), (0.36, 0.075, 0.08), UV_DARK_ALU, bevel=0.010, segs=1)
        # Side reflector lenses (amber/white) facing both lanes
        for sx in (-half_len * 0.72, 0.0, half_len * 0.72):
            for sz in (-0.215, 0.215):
                self.add_box((sx, 0.33, sz), (0.16, 0.06, 0.036), UV_AMBER, bevel=0.008, segs=1)
        # 2 flexible top delineator bollards with collar bases & reflective sleeves (24 segs -> top at y=1.00)
        for sx in (-half_len * 0.48, half_len * 0.48):
            self.add_cyl((sx, 0.56, 0.0), (sx, 0.61, 0.0), 0.076, 0.068, UV_DARK_ALU, segs=24)
            self.add_cyl((sx, 0.60, 0.0), (sx, 0.74, 0.0), 0.044, 0.040, UV_RED_SOLID, segs=24)
            self.add_cyl((sx, 0.74, 0.0), (sx, 0.85, 0.0), 0.040, 0.038, UV_WHITE_SOLID, segs=24)
            self.add_cyl((sx, 0.85, 0.0), (sx, 0.96, 0.0), 0.038, 0.034, UV_RED_SOLID, segs=24)
            self.add_cyl((sx, 0.96, 0.0), (sx, 1.00, 0.0), 0.034, 0.016, UV_DARK_ALU, segs=24)

    def finalize(self):
        """Scale uniformly so top Y = 1.0 while ground plane stays at y = 0.0 (skirt stays below 0)."""
        ys = [v.co.y for v in self.bm.verts]
        y_max = max(ys)
        scale = 1.0 / max(1e-5, y_max)
        for v in self.bm.verts:
            v.co = v.co * scale

        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(46.0)]
        if sharp:
            bmesh.ops.split_edges(self.bm, edges=sharp)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)

        me = bpy.data.meshes.new("tmp_" + self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()
        uv_data = me.uv_layers.active.data

        verts_out = []
        idx_out = []
        v_map = {}
        for poly in me.polygons:
            if len(poly.loop_indices) != 3:
                continue
            tri = []
            for li in poly.loop_indices:
                loop = me.loops[li]
                v = me.vertices[loop.vertex_index]
                co, n = v.co, v.normal
                uv = uv_data[li].uv
                key = (
                    round(co.x, 5), round(co.y, 5), round(co.z, 5),
                    round(n.x, 4), round(n.y, 4), round(n.z, 4),
                    round(uv[0], 4), round(uv[1], 4),
                )
                oi = v_map.get(key)
                if oi is None:
                    oi = len(verts_out)
                    v_map[key] = oi
                    verts_out.append((co.x, co.y, co.z, n.x, n.y, n.z, uv[0], uv[1]))
                tri.append(oi)
            idx_out.extend(tri)
        bpy.data.meshes.remove(me)
        return verts_out, idx_out


def build_var_0_left():
    pb = AAAPropBuilder("Leitpfeil_Links", 0)
    # Twin posts at x=+-0.58, cabinet width 1.92, height 0.72, top at 0.94 (+ cap -> 1.00)
    for px in (-0.58, 0.58):
        pb.add_post_assembly(px, z_front=0.0, z_rear=-0.46, sign_top_y=0.948, foot_w=0.22, add_beacon=False)
    pb.add_plate_with_bezel(0.0, 0.60, 0.068, w=1.96, h=0.70, d=0.078, face_uv=UV_CHEV_L)
    # Rear cross-brace linking both posts
    pb.add_cyl((-0.58, 0.24, -0.32), (0.58, 0.24, -0.32), 0.016, 0.016, UV_DARK_ALU, segs=24)
    return pb


def build_var_1_right():
    pb = AAAPropBuilder("Leitpfeil_Rechts", 1)
    for px in (-0.58, 0.58):
        pb.add_post_assembly(px, z_front=0.0, z_rear=-0.46, sign_top_y=0.948, foot_w=0.22, add_beacon=False)
    pb.add_plate_with_bezel(0.0, 0.60, 0.068, w=1.96, h=0.70, d=0.078, face_uv=UV_CHEV_R)
    pb.add_cyl((-0.58, 0.24, -0.32), (0.58, 0.24, -0.32), 0.016, 0.016, UV_DARK_ALU, segs=24)
    return pb


def build_var_2_double_left():
    pb = AAAPropBuilder("Leitpfeil_DoppelLinks", 2)
    # Wide 3-post A-frame hairpin chevron gantry with twin amber top safety beacons
    for px in (-1.32, 0.0, 1.32):
        pb.add_post_assembly(px, z_front=0.0, z_rear=-0.56, sign_top_y=0.855, foot_w=0.24, add_beacon=(px != 0.0))
    # Two adjacent crisp '<<<' panels side-by-side inside unified truss framing
    pb.add_plate_with_bezel(-0.88, 0.54, 0.072, w=1.74, h=0.62, d=0.082, face_uv=UV_CHEV_L)
    pb.add_plate_with_bezel(0.88, 0.54, 0.072, w=1.74, h=0.62, d=0.082, face_uv=UV_CHEV_L)
    # Horizontal rear truss crossbars uniting all 3 stanchions
    pb.add_cyl((-1.32, 0.22, -0.39), (1.32, 0.22, -0.39), 0.018, 0.018, UV_DARK_ALU, segs=24)
    pb.add_cyl((-1.32, 0.44, -0.22), (1.32, 0.44, -0.22), 0.016, 0.016, UV_STEEL, segs=24)
    # Center gusset brace diagonal
    pb.add_cyl((-1.32, 0.22, -0.39), (0.0, 0.44, -0.22), 0.013, 0.013, UV_STEEL, segs=24)
    pb.add_cyl((1.32, 0.22, -0.39), (0.0, 0.44, -0.22), 0.013, 0.013, UV_STEEL, segs=24)
    return pb


def build_var_3_divider():
    pb = AAAPropBuilder("Leitkegel_Trenner", 3)
    pb.add_extruded_divider_profile(half_len=1.70)
    return pb


def render_closeup(export_parts, atlas_path, norm_path, out_png):
    """Builds a clean Blender Cycles/Workbench-free EEVEE studio showcase image of all 4 exported meshes."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = out_png
    scene.view_settings.view_transform = "AgX"

    # Studio gradient world
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.16, 0.19, 0.23, 1.0)
        bg.inputs[1].default_value = 0.9

    # Shared PBR material from exported atlas + normal map
    mat = bpy.data.materials.new("Leitpfeil_PBR")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Metallic"].default_value = 0.18
    tex_col = nt.nodes.new("ShaderNodeTexImage")
    tex_col.image = bpy.data.images.load(atlas_path)
    nt.links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = bpy.data.images.load(norm_path)
    tex_nrm.image.colorspace_settings.name = "Non-Color"
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.65
    nt.links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    # Studio floor plane at Z=0 (remember: OmegaSim Y-up -> Blender Z-up for render!)
    floor_mat = bpy.data.materials.new("Floor")
    floor_mat.use_nodes = True
    fbsdf = floor_mat.node_tree.nodes.get("Principled BSDF")
    fbsdf.inputs["Base Color"].default_value = (0.11, 0.12, 0.135, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.72
    bpy.ops.mesh.primitive_plane_add(size=30.0, location=(0.0, 0.0, 0.0))
    bpy.context.active_object.data.materials.append(floor_mat)

    # Place all 4 variants on the studio floor (OmegaSim (x, y, z) -> Blender (x, -z, y))
    placements = [
        (0, (-2.6, 1.0, 0.0), 0.22),    # Leitpfeil_Links front-ish facing -Y (Blender cam side)
        (1, (0.0, 1.0, 0.0), -0.18),    # Leitpfeil_Rechts front facing -Y
        (2, (-1.1, -1.35, 0.0), 0.12),  # Leitpfeil_DoppelLinks front showcase row
        (3, (2.6, -1.05, 0.0), 0.35),   # Leitkegel_Trenner angled 3/4
        (0, (2.6, 1.15, 0.0), math.pi + 0.38),  # Rear structural view of Leitpfeil_Links!
    ]
    for var_id, loc, yaw in placements:
        name, vs, idxs = export_parts[var_id]
        me = bpy.data.meshes.new(f"show_{name}_{len(bpy.data.objects)}")
        # Convert OmegaSim (x, y_up, z_fwd) -> Blender (x, -z_fwd, y_up), flipping V so image top matches
        bverts = [(v[0], -v[2], v[1]) for v in vs]
        faces = [(idxs[i], idxs[i + 1], idxs[i + 2]) for i in range(0, len(idxs), 3)]
        me.from_pydata(bverts, [], faces)
        uv_layer = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                u, v = vs[vi][6], 1.0 - vs[vi][7]
                uv_layer.data[li].uv = (u, v)
        me.update()
        obj = bpy.data.objects.new(me.name, me)
        obj.location = loc
        obj.rotation_euler = (0.0, 0.0, yaw)
        obj.data.materials.append(mat)
        scene.collection.objects.link(obj)

    # 3-point studio lighting
    def add_area(name, loc, rot, energy, size, col=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)

    add_area("Key", (-4.5, -5.8, 5.2), (0.85, 0.0, -0.62), 680.0, 4.5, (1.0, 0.96, 0.90))
    add_area("Fill", (5.0, -4.5, 3.0), (1.05, 0.0, 0.72), 260.0, 5.0, (0.80, 0.89, 1.0))
    add_area("Rim", (0.5, 5.5, 4.5), (-0.82, 0.0, 0.0), 420.0, 6.0, (0.92, 0.96, 1.0))

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 42
    cam = bpy.data.objects.new("Cam", cam_d)
    cam.location = (0.25, -6.9, 2.35)
    direction = Vector((0.1, -0.1, 0.45)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam

    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED close-up: {out_png}")


def main():
    atlas_path, norm_path = build_atlas()
    builders = [
        build_var_0_left(),
        build_var_1_right(),
        build_var_2_double_left(),
        build_var_3_divider(),
    ]

    ecken = []
    indizes = []
    teile = []
    export_parts = []
    for pb in builders:
        vs, idxs = pb.finalize()
        assert vs and idxs, f"{pb.name}: empty mesh"
        assert len(vs) < 65536, f"{pb.name}: >65535 verts ({len(vs)})"
        ys = [v[1] for v in vs]
        assert -0.20 <= min(ys) <= 0.01 and abs(max(ys) - 1.0) < 1e-4, f"{pb.name}: unexpected y bounds [{min(ys)}, {max(ys)}]"
        for v in vs:
            if not all(math.isfinite(c) for c in v):
                raise AssertionError(f"{pb.name}: NaN/Inf vertex")
        ecke0 = len(ecken)
        index0 = len(indizes)
        ecken.extend(vs)
        indizes.extend(idxs)
        teile.append({
            "name": pb.name,
            "variante": pb.variante,
            "tex": 0,
            "ecke0": ecke0,
            "ecken": len(vs),
            "index0": index0,
            "indizes": len(idxs),
        })
        export_parts.append((pb.name, vs, idxs))
        print(f"  OK var={pb.variante} {pb.name:24s} verts={len(vs):5d} tris={len(idxs)//3:5d} y=[{min(ys):.3f},{max(ys):.3f}]")

    bin_path = os.path.join(OUT_DIR, "modell.bin")
    json_path = os.path.join(OUT_DIR, "modell.json")
    index_ab = len(ecken) * 32
    with open(bin_path, "wb") as f:
        for e in ecken:
            f.write(struct.pack("<8f", *e))
        f.write(struct.pack("<%dH" % len(indizes), *indizes))

    meta = {
        "v": 2,
        "titel": "Motorsport-Streckenfuehrung 1:50 (Leitpfeile & Trennbloecke)",
        "texturen": [{"datei": "atlas.webp", "wdh": False}],
        "normal": "atlas_n.webp",
        "varianten": len(builders),
        "teile": teile,
        "ecken": len(ecken),
        "indizes": len(indizes),
        "indexAb": index_ab,
        "autor": "OmegaSim",
        "lizenz": "AGPL-3.0",
    }
    with io.open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    lic_path = os.path.join(OUT_DIR, "LIZENZ.txt")
    with io.open(lic_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Motorsport-Streckenfuehrung 1:50 (img/deko/leitpfeil/)\n"
            "Modelle und prozedurale PBR-Texturen (atlas.webp, atlas_n.webp): erstellt fuer OmegaSim mit Blender 5.3.\n"
            "Skript: tools/leitpfeil_blender.py\n"
            "Lizenz: AGPL-3.0 (wie OmegaSim).\n"
        )

    sz = os.path.getsize(bin_path)
    assert sz == index_ab + len(indizes) * 2
    print(f"\nDONE: {len(builders)} leitpfeil variants | verts={len(ecken)} tris={len(indizes)//3} | bin={sz/1024:.1f} KB")

    if CLOSEUP_PATH:
        render_closeup(export_parts, atlas_path, norm_path, CLOSEUP_PATH)


if __name__ == "__main__":
    main()
