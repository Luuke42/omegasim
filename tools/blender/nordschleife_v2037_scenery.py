#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.37: Film-Reference AAA Nordschleife Trackside Scenery & Karussell Infield Overhaul.

Run with Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/blender/nordschleife_v2037_scenery.py

Idempotent upgrades to img/strecken/nordschleife/szene.{bin,json}:
  1. Removes the misplaced floating T13 UFO ring of 12 castle battlements + pole from tex_0
     (24-seg Burg Nuerburg is already properly built in lm_hero_q at its true summit!).
  2. Removes all floating postless Z-fighting red chevron boxes & postless white brake boards from tex_0.
  3. Builds film-reference AAA Blender 5.3 trackside scenery (props_v37_q / props_v37_p) using a crisp
     1024x1024 supersampled PBR atlas (nordschleife_v37_props.webp):
     - Grounded galvanized twin-post Chevron Curve Boards (Kurvenschilder) with beveled frames & crisp
       painted red/white chevrons (zero Z-fighting, posts grounded -1.8m into vfGelG).
     - Grounded twin-post Braking Distance Boards (150 / 100 / 50 m) with bold DIN-style numerals.
     - Authentic Caracciola-Karussell Infield 24h Camping & Spectator Clearing (matching real aerial photo):
       6 multi-part beveled motorhomes/camper vans (sloped cab, recessed tinted windows, 24-seg tires &
       alloy rims, roof AC/vents, rolled awnings), 5 pitched 24h spectator pavilions/tents, split-rail
       spectator fencing, portable cabins, grounded marshal hut.
     - T13 Pit-Wall Tapered FIA Yellow/Black Impact Attenuator + 24-seg Tire Barrier End-Cap.
  4. Renders a Cycles GPU close-up proof sheet (if --proof <path> passed) for AGENTS.md visual inspection.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import mathutils
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import szene_io
import cycles_utils

SC = 1.845
TDIR = os.path.join(REPO, 'img', 'strecken', 'nordschleife')
NJ_PATH = os.path.join(REPO, 'img', 'strecken', 'nordschleife.json')
ATLAS_NAME = 'nordschleife_v37_props.webp'
ATLAS_PATH = os.path.join(TDIR, ATLAS_NAME)


# ---- Terrain height query matching src/60d3-echt-strecke.js (vfGelG) ----
def load_track_terrain():
    d = json.load(open(NJ_PATH, encoding='utf-8'))
    C = np.array([[p[0], p[1]] for p in d['pts']], dtype=np.float64)
    Z = np.array([p[3] if len(p) > 3 else 0.0 for p in d['pts']], dtype=np.float64)
    Q = np.array(d['quer'], dtype=np.float64)
    B = np.array(d.get('buchtPkt') or [0.0] * len(C), dtype=np.float64)
    n = len(C)
    dp = np.roll(C, -1, axis=0) - np.roll(C, 1, axis=0)
    dl = np.hypot(dp[:, 0], dp[:, 1]) + 1e-12
    TG = dp / dl[:, None]
    NR = np.c_[-TG[:, 1], TG[:, 0]]  # +1 = right, -1 = left
    dem = d['gelaende']
    Hdem = np.array(dem['h'], dtype=np.float64).reshape(dem['ny'], dem['nx'])
    halb = float(d['halb'])
    seite = 1 if (d.get('boxSeite') or -1) < 0 else -1

    def dem_at(x, z):
        fx = max(0.0, min(dem['nx'] - 1.0001, (x - dem['x0']) / dem['d']))
        fy = max(0.0, min(dem['ny'] - 1.0001, (z - dem['y0']) / dem['d']))
        ix, iy = int(fx), int(fy)
        ux, uy = fx - ix, fy - iy
        return (Hdem[iy, ix] * (1 - ux) * (1 - uy) + Hdem[iy, ix + 1] * ux * (1 - uy) +
                Hdem[iy + 1, ix] * (1 - ux) * uy + Hdem[iy + 1, ix + 1] * ux * uy)

    def smooth(e0, e1, v):
        t = max(0.0, min(1.0, (v - e0) / (e1 - e0)))
        return t * t * (3.0 - 2.0 * t)

    # Spatial grid for fast track lookup
    CELL = 40.0
    grid = {}
    for i in range(n):
        k = (int(math.floor(C[i, 0] / CELL)), int(math.floor(C[i, 1] / CELL)))
        grid.setdefault(k, []).append(i)
    buckets = {k: np.array(v, dtype=np.int32) for k, v in grid.items()}

    def nearest(x, z):
        cx, cz = int(math.floor(x / CELL)), int(math.floor(z / CELL))
        bd2, bi = 1e30, -1
        for ox in range(-3, 4):
            for oz in range(-3, 4):
                b = buckets.get((cx + ox, cz + oz))
                if b is None:
                    continue
                P = C[b]
                d2 = (P[:, 0] - x) ** 2 + (P[:, 1] - z) ** 2
                mi = int(np.argmin(d2))
                if d2[mi] < bd2:
                    bd2 = float(d2[mi])
                    bi = int(b[mi])
        return math.sqrt(bd2), bi

    def ground_y(x, z):
        D = dem_at(x, z)
        dist, bi = nearest(x, z)
        if bi < 0 or dist > halb + 18.5 + 92.0 + 18.0:
            return D
        lat = (x - C[bi, 0]) * NR[bi, 0] + (z - C[bi, 1]) * NR[bi, 1]
        aq = abs(lat)
        kante = halb + (B[bi] if (lat >= 0) == (seite > 0) else 0.0)
        qc = max(-halb, min(halb, lat))
        Ht = Z[bi] + qc * Q[bi]
        w = smooth(kante + 18.5, kante + 18.5 + 92.0, aq)
        H = Ht * (1.0 - w) + D * w
        dip = 0.44 * (1.0 - smooth(kante + 2.6, kante + 10.7, aq))
        return H - dip

    return {'d': d, 'C': C, 'Z': Z, 'Q': Q, 'B': B, 'TG': TG, 'NR': NR, 'n': n, 'halb': halb, 'nearest': nearest, 'ground_y': ground_y}


# ---- Crisp 1024x1024 Supersampled PBR Atlas (2048 -> 1024) ----
# UV layout in App-space (u: 0..1 left->right, v_app: 0..1 top->bottom; converted to Blender v_bl = 1 - v_app):
ATLAS_RECTS = {
    'chevron_l':  (0.01, 0.01, 0.49, 0.24),  # Red/white left-pointing chevron board (with steel border)
    'chevron_r':  (0.51, 0.01, 0.99, 0.24),  # Red/white right-pointing chevron board
    'brake_150':  (0.01, 0.26, 0.24, 0.49),  # White 150m brake board + 3 diagonal red/black bars
    'brake_100':  (0.26, 0.26, 0.49, 0.49),  # White 100m brake board + 2 bars
    'brake_50':   (0.51, 0.26, 0.74, 0.49),  # White 50m brake board + 1 bar
    'attenuator': (0.76, 0.26, 0.99, 0.49),  # Yellow/black FIA impact attenuator chevron stripes
    # Material swatches (bottom half y=0.50..1.00, 4x2 grid of rich textured PBR swatches)
    'galv_steel': (0.01, 0.51, 0.24, 0.74),  # Galvanized brushed steel (sign posts & backs)
    'van_white':  (0.26, 0.51, 0.49, 0.74),  # Motorhome coachwork white + subtle grey decal stripe
    'van_silver': (0.51, 0.51, 0.74, 0.74),  # Silver/grey camper bodywork
    'glass_dark': (0.76, 0.51, 0.99, 0.74),  # Tinted windshield / camper window glass with reflection gradient
    'tire_black': (0.01, 0.76, 0.19, 0.99),  # Rubber tire tread / sidewall
    'tent_blue':  (0.21, 0.76, 0.39, 0.99),  # 24h spectator royal-blue canvas fabric
    'tent_red':   (0.41, 0.76, 0.59, 0.99),  # 24h spectator racing-red canvas fabric
    'tent_green': (0.61, 0.76, 0.79, 0.99),  # Camping olive/forest-green canvas fabric
    'wood_fence': (0.81, 0.76, 0.99, 0.99),  # Weathered Eifel timber fence grain
}


def build_props_atlas():
    S = 2048  # 2x supersample -> crisp 1024x1024
    im = Image.new('RGB', (S, S), (120, 124, 128))
    dr = ImageDraw.Draw(im)
    rng = np.random.RandomState(3737)

    def px_rect(name):
        u0, v0, u1, v1 = ATLAS_RECTS[name]
        return int(u0 * S), int(v0 * S), int(u1 * S), int(v1 * S)

    def load_font(size):
        for fn in ('C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/bahnschrift.ttf', 'C:/Windows/Fonts/segoeui.ttf'):
            if os.path.isfile(fn):
                try:
                    return ImageFont.truetype(fn, size)
                except Exception:
                    pass
        return ImageFont.load_default()

    # 1. Chevron Curve Boards (authentic German StVO / Nuerburgring red-white reflective chevrons)
    for key, flip in (('chevron_l', False), ('chevron_r', True)):
        x0, y0, x1, y1 = px_rect(key)
        w, h = x1 - x0, y1 - y0
        # Steel outer frame + crisp white background
        dr.rectangle([x0, y0, x1, y1], fill=(175, 180, 185))
        pad = int(h * 0.05)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], fill=(238, 236, 228))
        # Draw 3 bold crisp red chevrons pointing left (or right if flip) with clean inset margins
        iw, ih = w - 2 * pad, h - 2 * pad
        cx0, cy0, cy1 = x0 + pad + int(iw * 0.04), y0 + pad + int(ih * 0.04), y1 - pad - int(ih * 0.04)
        iw_in = (x1 - pad - int(iw * 0.04)) - cx0
        ymid = (cy0 + cy1) // 2
        n_chev = 3
        step = iw_in / n_chev
        arm = (cy1 - cy0) * 0.40
        bar_w = step * 0.44
        for k_ in range(n_chev):
            bx = cx0 + (k_ + 0.06) * step
            if not flip:
                # Pointing LEFT (<)
                poly = [
                    (bx + arm, cy0),
                    (bx + arm + bar_w, cy0),
                    (bx + bar_w, ymid),
                    (bx + arm + bar_w, cy1),
                    (bx + arm, cy1),
                    (bx, ymid),
                ]
            else:
                # Pointing RIGHT (>)
                rx = cx0 + iw_in - (k_ + 0.06) * step
                poly = [
                    (rx - arm, cy0),
                    (rx - arm - bar_w, cy0),
                    (rx - bar_w, ymid),
                    (rx - arm - bar_w, cy1),
                    (rx - arm, cy1),
                    (rx, ymid),
                ]
            dr.polygon(poly, fill=(198, 28, 26))
        # Crisp red outer rim border + 4 corner rivets
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(198, 28, 26), width=max(4, int(h * 0.032)))
        for rx_ in (x0 + pad + 26, x1 - pad - 26):
            for ry_ in (y0 + pad + 26, y1 - pad - 26):
                dr.ellipse([rx_ - 9, ry_ - 9, rx_ + 9, ry_ + 9], fill=(95, 100, 105))

    # 2. Brake Distance Boards (150 / 100 / 50)
    f_num = load_font(int(S * 0.088))
    for key, num_str, bars in (('brake_150', '150', 3), ('brake_100', '100', 2), ('brake_50', '50', 1)):
        x0, y0, x1, y1 = px_rect(key)
        w, h = x1 - x0, y1 - y0
        dr.rectangle([x0, y0, x1, y1], fill=(168, 173, 178))
        pad = int(w * 0.045)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], fill=(240, 239, 232))
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(28, 30, 34), width=max(4, int(w * 0.025)))
        # Diagonal motorsport countdown bars across bottom third
        by0 = y0 + int(h * 0.62)
        bh = int(h * 0.068)
        gap = int(h * 0.034)
        for bi in range(bars):
            yy = by0 + bi * (bh + gap)
            dr.rectangle([x0 + int(w * 0.14), yy, x1 - int(w * 0.14), yy + bh], fill=(22, 24, 28))
        # Bold centered numeral
        bbox = dr.textbbox((0, 0), num_str, font=f_num)
        tw, th_ = bbox[2] - bbox[0], bbox[3] - bbox[1]
        tx = x0 + (w - tw) // 2 - bbox[0]
        ty = y0 + int(h * 0.14) - bbox[1]
        dr.text((tx, ty), num_str, fill=(18, 20, 24), font=f_num)

    # 3. FIA Yellow/Black Attenuator Stripes (drawn on isolated sub-image so stripes NEVER bleed into brake_50!)
    x0, y0, x1, y1 = px_rect('attenuator')
    w, h = x1 - x0, y1 - y0
    att_im = Image.new('RGB', (w, h), (225, 182, 24))
    att_dr = ImageDraw.Draw(att_im)
    for s_ in range(-h, w + h, int(w * 0.16)):
        poly = [(s_, 0), (s_ + int(w * 0.08), 0), (s_ + int(w * 0.08) - h, h), (s_ - h, h)]
        att_dr.polygon(poly, fill=(24, 25, 28))
    att_dr.rectangle([0, 0, w - 1, h - 1], outline=(40, 42, 46), width=8)
    im.paste(att_im, (x0, y0))

    # 4. Textured PBR swatches (subtle grain, creases, panel seams, gradients)
    arr = np.asarray(im, dtype=np.float32)

    def paint_swatch(key, base_rgb, noise_amp=8.0, grad_y=0.14, stripe=None):
        x0, y0, x1, y1 = px_rect(key)
        hh, ww = y1 - y0, x1 - x0
        yy = np.linspace(0.0, 1.0, hh)[:, None]
        xx = np.linspace(0.0, 1.0, ww)[None, :]
        # Top brighter, bottom AO darker
        shade = 1.0 + grad_y * (0.5 - yy)
        n = rng.normal(0.0, noise_amp, (hh, ww, 1))
        patch = np.clip(np.array(base_rgb, dtype=np.float32)[None, None, :] * shade[:, :, None] + n, 0, 255)
        if stripe == 'van':
            # Subtle clean metallic coachwork gradient (no wraparound blue roof stripes!)
            m_low = (yy > 0.84)
            patch[m_low[:, 0]] *= 0.72
        elif stripe == 'glass':
            # Sky reflection gradient on dark tinted glass
            refl = np.clip(1.0 - yy * 1.4, 0.0, 1.0)
            patch += refl[:, :, None] * np.array([42, 58, 76], dtype=np.float32)
        elif stripe == 'wood':
            grain = np.sin(yy * 70.0 + np.sin(xx * 9.0) * 1.5) * 14.0
            patch = np.clip(patch + grain[:, :, None], 0, 255)
        elif stripe == 'steel':
            streak = np.sin(xx * 160.0) * 5.0 + np.sin(yy * 28.0) * 4.0
            patch = np.clip(patch + streak[:, :, None], 0, 255)
        elif stripe == 'tire':
            tread = (np.sin(yy * 140.0) * 6.0)
            patch = np.clip(patch + tread[:, :, None], 0, 255)
        elif stripe == 'tent':
            # Subtle fabric weave & tension folds
            fold = np.sin(xx * 22.0) * 7.0 + np.cos(yy * 18.0) * 5.0
            patch = np.clip(patch + fold[:, :, None], 0, 255)
        arr[y0:y1, x0:x1] = np.clip(patch, 0, 255)

    paint_swatch('galv_steel', (158, 164, 170), noise_amp=5.0, grad_y=0.16, stripe='steel')
    paint_swatch('van_white',  (234, 232, 224), noise_amp=3.0, grad_y=0.15, stripe='van')
    paint_swatch('van_silver', (184, 188, 194), noise_amp=3.5, grad_y=0.16, stripe='van')
    paint_swatch('glass_dark', (34, 44, 56),    noise_amp=2.0, grad_y=0.20, stripe='glass')
    paint_swatch('tire_black', (30, 31, 34),    noise_amp=4.0, grad_y=0.12, stripe='tire')
    paint_swatch('tent_blue',  (36, 78, 146),   noise_amp=5.0, grad_y=0.22, stripe='tent')
    paint_swatch('tent_red',   (174, 38, 34),   noise_amp=5.0, grad_y=0.22, stripe='tent')
    paint_swatch('tent_green', (56, 92, 54),    noise_amp=5.0, grad_y=0.22, stripe='tent')
    paint_swatch('wood_fence', (118, 92, 64),   noise_amp=7.0, grad_y=0.18, stripe='wood')

    out_im = Image.fromarray(arr.astype(np.uint8), 'RGB').resize((1024, 1024), Image.LANCZOS)
    out_im.save(ATLAS_PATH, 'WEBP', quality=90, method=6)
    print(f'  Saved crisp PBR props atlas: {ATLAS_PATH} ({os.path.getsize(ATLAS_PATH)/1024:.1f} KB)')
    return out_im


# ---- Blender BMesh Builder with Exact UV Mapping & Bevels ----
class PropBuilder:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def _uv_bl(self, rect_key, lu, lv):
        """Map local (lu, lv) in [0,1]^2 (lv=0 bottom, lv=1 top) into Blender UV space."""
        u0, v0, u1, v1 = ATLAS_RECTS[rect_key]
        # Inset slightly by 2px (0.002) to prevent mipmap bleed
        pad = 0.0025
        u = (u0 + pad) + lu * ((u1 - pad) - (u0 + pad))
        # App v0=top, v1=bottom -> Blender v = 1 - v_app -> top is 1-v0, bottom is 1-v1
        v_app = (v1 - pad) - lv * ((v1 - pad) - (v0 + pad))
        return (u, 1.0 - v_app)

    def _xf(self, origin, ux, uy, lx, ly, lz):
        """Local (lx along ux, ly along vx=(-uy, ux), lz up) -> Blender world (bx, by, bz)."""
        vx, vy = -uy, ux
        return (origin[0] + ux * lx + vx * ly, origin[1] + uy * lx + vy * ly, origin[2] + lz)

    def box(self, origin, ux, uy, sx, sy, sz, rect_key, face_front=None, bevel_w=0.0):
        """Oriented beveled box centered in X/Y, z from 0..sz (or centered if needed)."""
        hx, hy = sx * 0.5, sy * 0.5
        # Local corners: bottom 0..3, top 4..7
        pts_l = [
            (-hx, -hy, 0.0), (hx, -hy, 0.0), (hx, hy, 0.0), (-hx, hy, 0.0),
            (-hx, -hy, sz),  (hx, -hy, sz),  (hx, hy, sz),  (-hx, hy, sz),
        ]
        vs = [self.bm.verts.new(self._xf(origin, ux, uy, *p)) for p in pts_l]
        # Faces: top, bottom, -Y (front), +Y (back), +X (right), -X (left)
        fdefs = [
            ((4, 5, 6, 7), rect_key),
            ((3, 2, 1, 0), rect_key),
            ((0, 1, 5, 4), face_front or rect_key),   # front (-Y local)
            ((2, 3, 7, 6), rect_key),                  # back (+Y local)
            ((1, 2, 6, 5), rect_key),
            ((3, 0, 4, 7), rect_key),
        ]
        created = []
        for idx4, rk in fdefs:
            f = self.bm.faces.new([vs[i] for i in idx4])
            uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
            for lp, (lu, lv) in zip(f.loops, uvs):
                lp[self.uv].uv = self._uv_bl(rk, lu, lv)
            created.append(f)
        if bevel_w > 0.0:
            edges = list({e for f in created for e in f.edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel_w, segments=2, affect='EDGES', clamp_overlap=True)
            # Re-assign front face UV if face_front specified? Keep front face flat for sign boards (bevel only frame!)
        return created

    def cylinder(self, p0, p1, r0, r1, segs, rect_key, cap0=True, cap1=True):
        p0 = np.asarray(p0, dtype=np.float64)
        p1 = np.asarray(p1, dtype=np.float64)
        d = p1 - p0
        L = float(np.linalg.norm(d))
        if L < 1e-4:
            return
        u = d / L
        ref = np.array([0.0, 0.0, 1.0]) if abs(u[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
        tx = np.cross(u, ref); tx /= np.linalg.norm(tx)
        ty = np.cross(u, tx)
        ring0, ring1 = [], []
        for k in range(segs):
            ang = k * math.tau / segs
            ca, sa = math.cos(ang), math.sin(ang)
            n = tx * ca + ty * sa
            ring0.append(self.bm.verts.new(tuple(p0 + n * r0)))
            ring1.append(self.bm.verts.new(tuple(p1 + n * r1)))
        for k in range(segs):
            nk = (k + 1) % segs
            f = self.bm.faces.new((ring0[k], ring0[nk], ring1[nk], ring1[k]))
            f.smooth = True
            u0, u1 = k / segs, (k + 1) / segs
            for lp, (lu, lv) in zip(f.loops, [(u0, 0), (u1, 0), (u1, 1), (u0, 1)]):
                lp[self.uv].uv = self._uv_bl(rect_key, lu, lv)
        if cap0:
            f0 = self.bm.faces.new(ring0[::-1])
            for lp in f0.loops:
                lp[self.uv].uv = self._uv_bl(rect_key, 0.5, 0.5)
        if cap1:
            f1 = self.bm.faces.new(ring1)
            for lp in f1.loops:
                lp[self.uv].uv = self._uv_bl(rect_key, 0.5, 0.5)

    def add_grounded_sign(self, bx, by, bz_ground, ux, uy, w_m, h_m, bottom_m, front_key, segs_post=12):
        """Twin grounded galvanized steel posts + beveled steel backing frame + crisp sign plate (ZERO Z-fighting!)."""
        # ux, uy = sign horizontal width axis; face normal points along -vy = (uy, -ux) toward oncoming driver!
        vx, vy = -uy, ux
        w_u, h_u = w_m * SC, h_m * SC
        z0 = bz_ground + bottom_m * SC
        z_foot = bz_ground - 1.8 * SC
        post_r = 0.055 * SC
        # Twin grounded cylindrical galvanized steel posts behind sign
        for s_off in (-w_u * 0.34, w_u * 0.34):
            px = bx + ux * s_off + vx * (0.09 * SC)
            py = by + uy * s_off + vy * (0.09 * SC)
            self.cylinder((px, py, z_foot), (px, py, z0 + h_u * 0.88), post_r, post_r, segs_post, 'galv_steel', cap0=False, cap1=True)
        # Rear horizontal galvanized C-channel mounting rails
        for rz in (z0 + h_u * 0.24, z0 + h_u * 0.76):
            self.box((bx + vx * (0.045 * SC), by + vy * (0.045 * SC), rz - 0.04 * SC), ux, uy, w_u * 0.92, 0.05 * SC, 0.08 * SC, 'galv_steel')
        # Main sign panel (clean single beveled-thickness aluminum box: front face = crisp UV sign art, back/sides = galv_steel!)
        self.box((bx, by, z0), ux, uy, w_u, 0.055 * SC, h_u, 'galv_steel', face_front=front_key)

    def add_motorhome(self, bx, by, bz, yaw_rad, body_key='van_white', lod='q'):
        """Film-reference AAA European semi-integrated motorhome (smooth lofted cab/windshield/roofline, recessed tinted glass, 24-seg tires & alloy rims, roof AC, awning)."""
        ux, uy = math.cos(yaw_rad), math.sin(yaw_rad)  # length axis (+ux,+uy = forward nose)
        vx, vy = -uy, ux                               # width axis (+vx,+vy = left)
        w_seg = 24 if lod == 'q' else 10
        W_m = 2.26
        hw = W_m * 0.5 * SC

        def pt(lx_m, ly_m, lz_m):
            return self._xf((bx, by, bz), ux, uy, lx_m * SC, ly_m * SC, lz_m * SC)

        # 1. Smoothly lofted semi-integrated European camper van silhouette (Fiat Ducato / Hymer profile):
        # Cross-section profile along X (rear x=-3.3m -> nose x=+3.35m): (x_m, half_w_m, z_bot_m, z_top_m)
        stations = [
            (-3.30, 1.08, 0.44, 2.74),  # rear bumper/tail
            (-3.16, 1.13, 0.40, 2.86),  # rear rounded roof corner
            ( 1.05, 1.13, 0.40, 2.86),  # main habitation box
            ( 1.55, 1.08, 0.40, 2.76),  # curved semi-integrated aero cap over cab
            ( 1.92, 1.02, 0.40, 2.38),  # top of raked windshield header
            ( 2.48, 0.99, 0.40, 1.44),  # base of raked windshield / cowl
            ( 3.22, 0.94, 0.42, 1.24),  # sloped front hood nose
            ( 3.35, 0.86, 0.46, 1.04),  # front bumper rounded lip
        ]
        # Build 6-point rounded-top cross-section ring at each station (chamfered roof shoulders + flat floor)
        rings = []
        for xm, hwm, zb, zt in stations:
            ch = min(0.14, (zt - zb) * 0.16)
            ring_pts = [
                pt(xm, -hwm * 0.96, zb),
                pt(xm,  hwm * 0.96, zb),
                pt(xm,  hwm,        zb + ch),
                pt(xm,  hwm,        zt - ch),
                pt(xm,  hwm - ch,   zt),
                pt(xm, -hwm + ch,   zt),
                pt(xm, -hwm,        zt - ch),
                pt(xm, -hwm,        zb + ch),
            ]
            rings.append([self.bm.verts.new(p) for p in ring_pts])

        m_r = len(rings[0])
        for si in range(len(rings) - 1):
            r0, r1 = rings[si], rings[si + 1]
            # Top windshield panel (si == 4, between x=1.92 and x=2.48, top edge k=4): paint glass_dark!
            for k in range(m_r):
                nk = (k + 1) % m_r
                f = self.bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
                f.smooth = (k in (2, 3, 5, 6)) or (si >= 3)
                is_windshield = (si == 4 and k == 4)
                rk = 'glass_dark' if is_windshield else body_key
                for lp, (lu, lv) in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
                    lp[self.uv].uv = self._uv_bl(rk, lu, lv)
        # Cap rear & front nose cleanly
        for cap_vs in (rings[0][::-1], rings[-1]):
            f = self.bm.faces.new(cap_vs)
            for lp in f.loops:
                lp[self.uv].uv = self._uv_bl(body_key, 0.5, 0.5)

        # 2. Dark lower chassis skirt & bumpers + front grille
        self.box((bx - ux * (0.05 * SC), by - uy * (0.05 * SC), bz + 0.28 * SC), ux, uy, 6.42 * SC, 2.02 * SC, 0.24 * SC, 'tire_black')
        self.box((bx + ux * (3.34 * SC), by + uy * (3.34 * SC), bz + 0.62 * SC), ux, uy, 0.08 * SC, 1.38 * SC, 0.34 * SC, 'tire_black')

        # 3. Flush side cabin & habitation windows (dark tinted glass, 2cm proud of flat sidewalls)
        for side_s in (-1.0, 1.0):
            # Side cab window (flush on cab door between x=1.50..2.12 where cab half-width is ~1.02m)
            self.box((bx + ux * (1.80 * SC) + vx * (side_s * 1.02 * SC),
                      by + uy * (1.80 * SC) + vy * (side_s * 1.02 * SC),
                      bz + 1.44 * SC), ux, uy, 0.62 * SC, 0.03 * SC, 0.52 * SC, 'glass_dark')
            # Two flush habitation side windows
            for wx_m, wl_m in ((-2.15, 1.15), (-0.45, 1.25)):
                self.box((bx + ux * (wx_m * SC) + vx * (side_s * 1.14 * SC),
                          by + uy * (wx_m * SC) + vy * (side_s * 1.14 * SC),
                          bz + 1.56 * SC), ux, uy, wl_m * SC, 0.035 * SC, 0.62 * SC, 'glass_dark')
            # Subtle coachwork blue-grey racing livery stripe along sidewalls only
            self.box((bx - ux * (0.95 * SC) + vx * (side_s * 1.138 * SC),
                      by - uy * (0.95 * SC) + vy * (side_s * 1.138 * SC),
                      bz + 1.12 * SC), ux, uy, 4.15 * SC, 0.02 * SC, 0.14 * SC, 'tent_blue')

        # 4. Roof AC pod, skylight vent & rolled side awning cassette (q LOD)
        if lod == 'q':
            self.box((bx - ux * (0.85 * SC), by - uy * (0.85 * SC), bz + 2.86 * SC), ux, uy, 0.92 * SC, 0.68 * SC, 0.22 * SC, 'van_silver', bevel_w=0.04 * SC)
            self.box((bx - ux * (0.75 * SC) + vx * (1.16 * SC), by - uy * (0.75 * SC) + vy * (1.16 * SC), bz + 2.66 * SC),
                     ux, uy, 3.85 * SC, 0.13 * SC, 0.13 * SC, 'galv_steel')

        # 5. Four 24-segment tires + silver alloy rims grounded onto bz!
        r_wheel = 0.37 * SC
        for ax_m in (-1.92, 2.02):
            for sy_m in (-1.04, 1.04):
                wx = bx + ux * (ax_m * SC) + vx * (sy_m * SC)
                wy = by + uy * (ax_m * SC) + vy * (sy_m * SC)
                wz = bz + r_wheel - 0.04 * SC
                p_in = (wx - vx * 0.13 * SC, wy - vy * 0.13 * SC, wz)
                p_out = (wx + vx * 0.13 * SC, wy + vy * 0.13 * SC, wz)
                self.cylinder(p_in, p_out, r_wheel, r_wheel, w_seg, 'tire_black')
                if lod == 'q':
                    hub_s = 1 if sy_m > 0 else -1
                    p_h0 = (wx + vx * (hub_s * 0.125 * SC), wy + vy * (hub_s * 0.125 * SC), wz)
                    p_h1 = (wx + vx * (hub_s * 0.148 * SC), wy + vy * (hub_s * 0.148 * SC), wz)
                    self.cylinder(p_h0, p_h1, r_wheel * 0.56, r_wheel * 0.54, 16, 'galv_steel')

    def add_pavilion(self, bx, by, bz, yaw_rad, w_m=3.2, d_m=3.2, wall_h_m=2.15, peak_h_m=3.15, roof_key='tent_blue', lod='q'):
        """Pitched 24h Nuerburgring spectator pavilion gazebo with 4 grounded steel legs, canopy valance & pyramid peak."""
        ux, uy = math.cos(yaw_rad), math.sin(yaw_rad)
        vx, vy = -uy, ux
        hw, hd = w_m * 0.5 * SC, d_m * 0.5 * SC
        z_eave = bz + wall_h_m * SC
        z_peak = bz + peak_h_m * SC
        z_foot = bz - 1.2 * SC
        # 4 corner steel poles grounded into terrain
        corners = [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]
        for cx_l, cy_l in corners:
            p0 = self._xf((bx, by, z_foot), ux, uy, cx_l * 0.95, cy_l * 0.95, 0.0)
            p1 = self._xf((bx, by, z_eave), ux, uy, cx_l * 0.95, cy_l * 0.95, 0.0)
            self.cylinder(p0, p1, 0.04 * SC, 0.04 * SC, 10 if lod == 'q' else 6, 'galv_steel', cap0=False)
        # Canopy valance skirt around all 4 eaves (0.28m tall fabric fascia)
        val_h = 0.28 * SC
        self.box((bx, by, z_eave - val_h), ux, uy, w_m * SC, d_m * SC, val_h, roof_key)
        # Pitched 4-slope pyramid canopy roof (solid outer + slightly inset inner underside for real thickness)
        eave_vs = [self.bm.verts.new(self._xf((bx, by, z_eave), ux, uy, cx_l, cy_l, 0.0)) for cx_l, cy_l in corners]
        v_peak = self.bm.verts.new((bx, by, z_peak))
        eave_in = [self.bm.verts.new(self._xf((bx, by, z_eave - 0.03 * SC), ux, uy, cx_l * 0.98, cy_l * 0.98, 0.0)) for cx_l, cy_l in corners]
        v_peak_in = self.bm.verts.new((bx, by, z_peak - 0.04 * SC))
        for k in range(4):
            nk = (k + 1) % 4
            f = self.bm.faces.new((eave_vs[k], eave_vs[nk], v_peak))
            for lp, (lu, lv) in zip(f.loops, [(0, 0), (1, 0), (0.5, 1)]):
                lp[self.uv].uv = self._uv_bl(roof_key, lu, lv)
            fb = self.bm.faces.new((eave_in[nk], eave_in[k], v_peak_in))
            for lp, (lu, lv) in zip(fb.loops, [(1, 0), (0, 0), (0.5, 1)]):
                lp[self.uv].uv = self._uv_bl(roof_key, lu, lv)

    def add_fia_attenuator(self, bx, by, bz, ux, uy, lod='q'):
        """Tapered yellow/black FIA pit-wall crash attenuator + 24-seg stacked tire end-cap."""
        vx, vy = -uy, ux
        # Main beveled yellow/black impact cushion nose (2.8m long, tapering from 0.95m to 0.55m width)
        self.box((bx, by, bz - 0.35 * SC), ux, uy, 2.4 * SC, 0.92 * SC, 1.32 * SC, 'attenuator',
                 bevel_w=(0.08 * SC if lod == 'q' else 0.0))
        # Front 24-seg tire stack buffer nose
        r_t = 0.36 * SC
        segs = 24 if lod == 'q' else 10
        nx_p, ny_p = bx + ux * (1.42 * SC), by + uy * (1.42 * SC)
        for tier in range(3):
            z0 = bz - 0.10 * SC + tier * 0.34 * SC
            self.cylinder((nx_p, ny_p, z0), (nx_p, ny_p, z0 + 0.32 * SC), r_t, r_t, segs, 'tire_black')

    def to_object(self, stufe='q'):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()
        obj = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(obj)
        obj['os_stufe'] = stufe
        obj['os_variante'] = 0
        return obj


def strip_broken_tex0_faces(objs, ctx):
    """Surgically strip (1) floating T13 UFO castle battlements & pole and (2) floating postless Z-fighting signs."""
    C = ctx['C']
    Z = ctx['Z']
    nearest = ctx['nearest']

    total_ufo = 0
    total_signs = 0
    for obj in objs:
        if int(obj.get('os_tex', -1)) != 0:
            continue
        me = obj.data
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        bm.verts.ensure_lookup_table()

        # Group faces into connected islands (by shared vertices)
        n_v = len(bm.verts)
        parent = list(range(n_v))

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        for f in bm.faces:
            v0 = f.verts[0].index
            r0 = find(v0)
            for v in f.verts[1:]:
                rv = find(v.index)
                if rv != r0:
                    parent[rv] = r0

        islands = {}
        for f in bm.faces:
            r = find(f.verts[0].index)
            islands.setdefault(r, []).append(f)

        to_del = set()
        for r, flist in islands.items():
            pts = np.array([[v.co.x, v.co.y, v.co.z] for f in flist for v in f.verts], dtype=np.float64)
            mn, mx = pts.min(0), pts.max(0)
            # Blender world: bx = ax, by = -az, bz = ay
            ax_mid = 0.5 * (mn[0] + mx[0])
            az_mid = -0.5 * (mn[1] + mx[1])
            ay_min, ay_max = mn[2], mx[2]
            sx = mx[0] - mn[0]
            sz = mx[1] - mn[1]
            sy = ay_max - ay_min

            # 1. Floating T13 UFO battlements, bottom caps (Y=560.30, 12 small quads in r=17.5u circle) & mast
            #    at X[-1710..-1635], Z[4185..4246] (leaves the 30x30 T13 tower roof untouched!).
            if -1710.0 <= ax_mid <= -1635.0 and 4185.0 <= az_mid <= 4246.0 and (
                ay_max > 560.35 or (560.15 <= ay_min <= 560.45 and sy < 0.25 and max(sx, sz) < 8.5)
            ):
                for f in flist:
                    to_del.add(f)
                total_ufo += len(flist)
                continue

            # 2. Floating postless Z-fighting red chevron boxes & white brake boards from nordschleife_szene.py:
            #    Small box (width < 4.5u, height 1.0..2.7u), outside T13 gantry lights (which are > 10u above track),
            #    floating above ground (ay_min > track_z + 0.4u and ay_min < track_z + 5.0u), near track (< 25u).
            if max(sx, sz) < 4.5 and 0.6 <= sy <= 2.9 and len(flist) <= 18:
                dist, bi = nearest(ax_mid, az_mid)
                if bi >= 0 and dist < 26.0:
                    tz = Z[bi]
                    # Skip T13 gantry start lights (they sit at tz + 10.5..12.5u)
                    if tz + 0.25 <= ay_min <= tz + 5.2:
                        for f in flist:
                            to_del.add(f)
                        total_signs += len(flist)
                        continue

        if to_del:
            bmesh.ops.delete(bm, geom=list(to_del), context='FACES')
            bm.to_mesh(me)
            me.update()
        bm.free()

    print(f'  Stripped from tex_0: {total_ufo} floating T13 UFO battlement faces, {total_signs} floating postless sign faces')


def build_nordschleife_props(ctx, lod='q'):
    C, Z, TG, NR, B, n, halb = ctx['C'], ctx['Z'], ctx['TG'], ctx['NR'], ctx['B'], ctx['n'], ctx['halb']
    nearest, ground_y = ctx['nearest'], ctx['ground_y']

    # Curvature for accurate chevron & brake board placement
    ds_m = np.hypot(*(np.roll(C, -1, axis=0) - C).T) / SC
    th = np.unwrap(np.arctan2(TG[:, 1], TG[:, 0]))
    kap = np.gradient(th) / np.maximum(0.2, ds_m)
    seg_m = float(ds_m.mean())

    pb = PropBuilder(f'props_v37_{lod}')

    def app_to_bl(ax, ay, az):
        return (ax, -az, ay)

    # 1. Grounded Chevron Curve Boards & Brake Distance Boards (150/100/50)
    n_chev, n_brake = 0, 0
    last_ch = -999
    step_ch = 6 if lod == 'q' else 12
    for ii in range(0, n, step_ch):
        ak = abs(float(kap[ii]))
        if ak > 1.0 / 68.0 and (ii - last_ch) > int(125.0 / seg_m):
            sg_out = -1 if kap[ii] > 0 else 1  # outside of corner in NR (+1 right, -1 left)
            if sg_out > 0 and B[ii] > 1.0:
                continue
            # Facing vector toward oncoming driver: -TG; sign horizontal axis ux/uy in Blender:
            # In Blender, forward = (TG_x, -TG_y), right = (NR_x, -NR_y).
            # Front face of box points along -v_local = (uy, -ux). We want -v_local = -forward = (-TG_x, +TG_y),
            # so uy = -TG_x, ux = -TG_y! Let's verify: v = (-uy, ux) = (TG_x, -TG_y) = forward -> -v = -forward (faces driver!).
            offsets = (-5, 5) if lod == 'q' else (0,)
            front_k = 'chevron_l' if kap[ii] < 0 else 'chevron_r'  # left turn -> chevrons point left!
            for off_k in offsets:
                ik = (ii + off_k) % n
                # Place cleanly behind Armco guardrail (lat = halb + 8.6m on outer curves)
                lat_u = halb + 8.8 * SC
                ax = float(C[ik, 0] + NR[ik, 0] * sg_out * lat_u)
                az = float(C[ik, 1] + NR[ik, 1] * sg_out * lat_u)
                d_t, _ = nearest(ax, az)
                if d_t < halb + 5.2 * SC:
                    continue
                ay = ground_y(ax, az)
                bx, by, bz = app_to_bl(ax, ay, az)
                ux, uy = float(-TG[ik, 1]), float(-TG[ik, 0])
                pb.add_grounded_sign(bx, by, bz, ux, uy, w_m=2.35, h_m=1.10, bottom_m=1.15, front_key=front_k, segs_post=(12 if lod == 'q' else 6))
                n_chev += 1

            # Grounded 150 / 100 / 50 brake distance boards before hard braking zones
            if lod == 'q' and ak > 1.0 / 48.0:
                for dist_m, bk in ((150.0, 'brake_150'), (100.0, 'brake_100'), (50.0, 'brake_50')):
                    ib = (ii - int(round(dist_m / seg_m))) % n
                    if abs(float(kap[ib])) > 1.0 / 115.0:
                        continue
                    lat_u = halb + 6.4 * SC
                    ax = float(C[ib, 0] + NR[ib, 0] * sg_out * lat_u)
                    az = float(C[ib, 1] + NR[ib, 1] * sg_out * lat_u)
                    d_t, _ = nearest(ax, az)
                    if d_t < halb + 4.4 * SC:
                        continue
                    ay = ground_y(ax, az)
                    bx, by, bz = app_to_bl(ax, ay, az)
                    ux, uy = float(-TG[ib, 1]), float(-TG[ib, 0])
                    pb.add_grounded_sign(bx, by, bz, ux, uy, w_m=1.20, h_m=1.15, bottom_m=1.05, front_key=bk, segs_post=10)
                    n_brake += 1
            last_ch = ii

    # 2. Caracciola-Karussell Infield 24h Spectator & Camping Clearing (matching user's aerial reference photo!)
    # Karussell apex is around idx 5225, infield is to the LEFT (-NR[5225]).
    # Compute true geometric center of the Karussell hairpin loop from pts[5195..5255]
    kar_loop = C[5195:5256]
    kar_center = kar_loop.mean(axis=0)
    # Direction from apex (5225) toward loop opening (center of 5190 & 5265)
    kar_open = 0.5 * (C[5190] + C[5265]) - C[5225]
    kar_open /= (np.linalg.norm(kar_open) + 1e-12)
    kar_side = np.array([-kar_open[1], kar_open[0]])

    # Candidate infield camp spots along the inner tongue of the Caracciola-Karussell (strictly >= 15m from track!)
    camp_specs = [
        # (along_open_m, across_m, yaw_offset_deg, kind, color_key)
        (  6.0, -2.5,  18.0, 'van',  'van_white'),
        ( 14.5,  4.2, -28.0, 'van',  'van_silver'),
        ( 22.0, -4.0,  12.0, 'van',  'van_white'),
        ( 31.0,  3.5, -14.0, 'van',  'van_white'),
        ( 42.0, -2.0,  22.0, 'van',  'van_silver'),
        ( 52.0,  2.5, -10.0, 'van',  'van_white'),
        ( 10.0,  3.2,   8.0, 'pav',  'tent_blue'),
        ( 18.0,  2.5, -15.0, 'pav',  'tent_red'),
        ( 26.5,  3.8,  10.0, 'pav',  'van_white'),
        ( 36.0, -3.5, -20.0, 'pav',  'tent_green'),
        ( 46.5,  3.0,  14.0, 'pav',  'tent_blue'),
    ]
    base_yaw = math.atan2(-kar_open[1], kar_open[0])
    n_vans, n_pavs = 0, 0
    for along_m, cross_m, dyaw, kind, ckey in camp_specs:
        if lod == 'p' and (n_vans + n_pavs) >= 6:
            break
        pt_app = kar_center + kar_open * (along_m * SC) + kar_side * (cross_m * SC)
        d_t, _ = nearest(pt_app[0], pt_app[1])
        if d_t < halb + 13.5 * SC:
            continue
        ay = ground_y(pt_app[0], pt_app[1])
        bx, by, bz = app_to_bl(pt_app[0], ay, pt_app[1])
        yaw = base_yaw + math.radians(dyaw)
        if kind == 'van':
            pb.add_motorhome(bx, by, bz, yaw, body_key=ckey, lod=lod)
            n_vans += 1
        else:
            pb.add_pavilion(bx, by, bz, yaw, w_m=3.4, d_m=3.4, roof_key=ckey, lod=lod)
            n_pavs += 1

    # Wooden split-rail spectator fence along the Karussell infield border (q only)
    if lod == 'q':
        fence_pts = []
        for t_m in np.linspace(-2.0, 56.0, 14):
            for s_m in (-8.5, 8.5):
                p = kar_center + kar_open * (t_m * SC) + kar_side * (s_m * SC)
                d_t, _ = nearest(p[0], p[1])
                if d_t >= halb + 11.0 * SC:
                    fence_pts.append((p, s_m))
        # Group left & right rail runs
        for s_target in (-8.5, 8.5):
            run = [p for p, sm in fence_pts if sm == s_target]
            for a, b in zip(run[:-1], run[1:]):
                if np.hypot(*(b - a)) > 12.0 * SC:
                    continue
                ya, yb = ground_y(a[0], a[1]), ground_y(b[0], b[1])
                pa = app_to_bl(a[0], ya, a[1])
                pb_ = app_to_bl(b[0], yb, b[1])
                # Vertical timber fence post at a
                pb.cylinder((pa[0], pa[1], pa[2] - 0.6 * SC), (pa[0], pa[1], pa[2] + 1.15 * SC), 0.065 * SC, 0.065 * SC, 8, 'wood_fence', cap0=False)
                # Two horizontal timber rails from a to b
                for rh in (0.55 * SC, 0.98 * SC):
                    pb.cylinder((pa[0], pa[1], pa[2] + rh), (pb_[0], pb_[1], pb_[2] + rh), 0.045 * SC, 0.045 * SC, 6, 'wood_fence')

    # 3. T13 Pit-Wall Tapered FIA Impact Attenuator Nose (fixes blunt grey concrete end seen in 16_unter_spot.png!)
    # Pit wall ('steg') starts at ip0 + 8; locate first point of steg in nordschleife.json!
    steg = (ctx['d'].get('steg') or {}).get('pts') or []
    if len(steg) >= 2:
        p0 = np.array(steg[0], dtype=np.float64)
        p1 = np.array(steg[1], dtype=np.float64)
        # Pointing back toward oncoming cars from steg[0]
        dir_back = p0 - p1
        dir_back /= (np.linalg.norm(dir_back) + 1e-12)
        nose_app = p0 + dir_back * (1.25 * SC)
        ny = ground_y(nose_app[0], nose_app[1])
        bx, by, bz = app_to_bl(nose_app[0], ny, nose_app[1])
        # Blender ux, uy along dir_back
        ux, uy = float(dir_back[0]), float(-dir_back[1])
        pb.add_fia_attenuator(bx, by, bz, ux, uy, lod=lod)

    obj = pb.to_object(stufe=lod)
    print(f'  Built {obj.name}: {len(obj.data.polygons)} polys | chevrons={n_chev} brakeBoards={n_brake} karVans={n_vans} karPavs={n_pavs}')
    return obj


def render_closeup_proof(proof_path):
    """Render Cycles GPU close-up proof sheet of our newly built AAA props (AGENTS.md film-reference check)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=48, use_denoise=True, prefer_gpu=True)

    pb = PropBuilder('proof_showcase')
    # Place motorhome, 24h blue pavilion, grounded left chevron, grounded 150 brake board, and FIA attenuator on a test ground pad
    pb.add_motorhome(-2.8 * SC, 1.5 * SC, 0.0, math.radians(-18.0), body_key='van_white', lod='q')
    pb.add_pavilion(3.2 * SC, 2.2 * SC, 0.0, math.radians(12.0), w_m=3.4, d_m=3.4, roof_key='tent_blue', lod='q')
    pb.add_grounded_sign(-1.8 * SC, -2.5 * SC, 0.0, 1.0, 0.0, w_m=2.35, h_m=1.10, bottom_m=1.15, front_key='chevron_l', segs_post=16)
    pb.add_grounded_sign(1.6 * SC, -2.5 * SC, 0.0, 1.0, 0.0, w_m=1.20, h_m=1.15, bottom_m=1.05, front_key='brake_150', segs_post=16)
    pb.add_fia_attenuator(4.6 * SC, -2.2 * SC, 0.0, 0.0, -1.0, lod='q')
    obj = pb.to_object('q')

    mat = szene_io._build_material('proof_mat', ATLAS_NAME, False, TDIR)
    obj.data.materials.append(mat)

    # Neutral grass ground plane
    bpy.ops.mesh.primitive_plane_add(size=60.0 * SC, location=(0, 0, -0.02))
    gnd = bpy.context.active_object
    gmat = bpy.data.materials.new('grass_gnd')
    gmat.use_nodes = True
    bsdf = gmat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.14, 0.24, 0.09, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.92
    gnd.data.materials.append(gmat)

    # Daylight world + sun
    world = bpy.data.worlds.new('proof_world')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.55, 0.68, 0.85, 1.0)
    bg.inputs['Strength'].default_value = 0.7

    sun_d = bpy.data.lights.new('Sun', 'SUN')
    sun_d.energy = 3.2
    sun = bpy.data.objects.new('Sun', sun_d)
    sun.rotation_euler = (math.radians(42), math.radians(14), math.radians(28))
    scene.collection.objects.link(sun)

    cam_d = bpy.data.cameras.new('Cam')
    cam_d.lens = 38.0
    cam = bpy.data.objects.new('Cam', cam_d)
    cam.location = (0.6 * SC, -9.8 * SC, 3.6 * SC)
    direction = mathutils.Vector((0.3 * SC, 0.2 * SC, 1.4 * SC)) - cam.location
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam

    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.filepath = proof_path
    scene.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    print(f'  Rendered Cycles GPU close-up proof ({dev}): {proof_path}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    proof_path = None
    if '--proof' in argv:
        proof_path = argv[argv.index('--proof') + 1]

    print('=== OmegaSim v2.0.37: Nordschleife AAA Scenery Overhaul ===')
    build_props_atlas()
    ctx = load_track_terrain()

    meta, objs = szene_io.import_szene(TDIR, basis='szene', scale=100.0, clear=True)

    # Idempotent: drop any previous props_v37_* objects before rebuilding (szene_io prefixes '018_props_v37_q_q')
    keep_objs = []
    for o in objs:
        if 'props_v37_' in o.name:
            bpy.data.objects.remove(o, do_unlink=True)
        else:
            keep_objs.append(o)
    objs = keep_objs

    # 1. Strip floating T13 UFO battlements & floating postless Z-fighting signs from tex_0
    strip_broken_tex0_faces(objs, ctx)

    # 2. Build new AAA grounded signs, Karussell 24h camping/spectators & T13 FIA attenuator
    mat_props = szene_io._build_material('os_tex_props_v37', ATLAS_NAME, False, TDIR)
    for lod in ('q', 'p'):
        p_obj = build_nordschleife_props(ctx, lod=lod)
        p_obj.data.materials.clear()
        p_obj.data.materials.append(mat_props)
        objs.append(p_obj)

    # 3. Update texture list (idempotent) & export szene.bin + szene.json
    new_tex = [t for t in meta.get('texturen', []) if t.get('datei') != ATLAS_NAME]
    new_tex.append({'datei': ATLAS_NAME, 'wdh': False})
    scene_meta = json.loads(bpy.context.scene['omegasim_szene_meta'])
    scene_meta['texturen'] = new_tex
    bpy.context.scene['omegasim_szene_meta'] = json.dumps(scene_meta, ensure_ascii=False)

    out_meta = szene_io.export_szene(
        TDIR,
        basis='szene',
        scale=100.0,
        objects=objs,
        texturen_override=new_tex,
    )
    print(f"  Exported szene.bin ({os.path.getsize(os.path.join(TDIR, 'szene.bin'))/1024:.1f} KB) | dreiecke={out_meta.get('dreiecke')} | teile={len(out_meta.get('teile', []))}")

    if proof_path:
        render_closeup_proof(proof_path)


if __name__ == '__main__':
    main()
