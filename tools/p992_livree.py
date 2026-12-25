#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lackierungen des Porsche 992 GT3 R (img/autos/p992gt3r/) wie bei den Carrera-HYBRID-Porsches.

v1.7.10 BESTELLT: "Porsche 992 Lackierung: wie bei Carrera-Hybrid-Porsches die Standardlackierung einbauen (Dach und
Motorhaube in anderer Farbe mit Streifen)." Vorlagen: photos/18056.jpg, 21657.jpg, 22588.jpg (schwarz mit einem roten
Mittelstreifen, rot und weiss mit zwei schwarzen Streifen; Motorhaube, Dach und Heckdeckel silbern).

Die Karosserie (Teile "EXT_Carpaint_Inst") hat eine echte UV-Abwicklung, ihre Textur war aber nur ein einfarbiges
4x4-Bild. Dieses Skript malt eine Textur, indem es jedes Dreieck der Karosserie in den UV-Raum rastert und jedes Texel
nach seinem Ort am Auto faerbt:
  - silbern: nach oben weisende Flaechen (Normale y > 0,72) im Mittelband (|x| < 0,6 m) ueber 0,5 m Hoehe,
    von der Fronthaube bis zum Heckdeckel (Motorhaube, Dach, Heck);
  - Streifen laengs in der Mitte darauf (schwarze Variante: ein roter, sonst zwei schwarze);
  - sonst die Wagenfarbe.
Ausserdem: die v-Koordinaten der Karosserie liegen im Modell bei -1..0; die App liest Modelltexturen mit CLAMP, also
landete bisher jedes Texel auf der ersten Zeile. Das Skript schiebt sie (einmalig) um +1 nach 0..1 - in auto.bin und
auto_perf.bin.

Schreibt: p992gt3r_ext_carpaint_inst.jpg (= schwarz, die Grundlackierung "Original"), die Lackierungen aus LIVREEN
(v1.8.95: Orange / Grau, Rot / Gold, Gelb / Schwarz, Weiss / Rot / Schwarz; Rot / Silber, Blau / Silber und Weiss / Rot
sind ersetzt) und den Eintrag "livree" in auto.json.
Aufruf (aus dem Repo): python tools/p992_livree.py
"""
import json
import os
import struct
import sys
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORDNER = os.path.join(REPO, 'img', 'autos', 'p992gt3r')
TEIL = 'EXT_Carpaint_Inst'
N = 1024
N_LOEWE = 2048

FARBEN = {
    'schwarz': {'wagen': (24, 24, 26), 'streifen': (200, 32, 26), 'doppelt': False},
    'rot': {'wagen': (214, 44, 28), 'streifen': (22, 22, 24), 'doppelt': True},
    # v1.7.10: Vorlage des Nutzers (blau von oben und von der Seite, Streifen ueber Haube, Dach und Heck)
    # v1.7.128 BESTELLT: "Nur ein Streifen statt 2 (wie beim schwarzen porsche mit silbernem dach)" - ein schwarzer Mittelstreifen.
    'blau': {'wagen': (28, 112, 214), 'streifen': (22, 22, 24), 'doppelt': False},
    # v1.7.10 GEMELDET: "the white car should have a red not silver top and black stripe. One stripe only, not two."
    'weiss': {'wagen': (236, 236, 233), 'oben': (214, 44, 28), 'streifen': (22, 22, 24), 'doppelt': False},
    # v1.7.97 / v2.0.32: Lionspeed GP #24 Weiss / Neon-Orangerot / Tiefschwarz (farbe_loewe)
    'loewe': {'wagen': (244, 245, 248)},
}
SILBER = (176, 179, 184)
GRAU = np.array([244, 245, 248], dtype=np.float32)
ORANGE = np.array([228, 39, 5], dtype=np.float32)
SCHWARZ = np.array([9, 10, 13], dtype=np.float32)
STAUB = np.array([186, 188, 194], dtype=np.float32)
BLAU_R = np.array([12, 48, 168], dtype=np.float32)
GELB_R = np.array([248, 214, 18], dtype=np.float32)
GRUEN_R = np.array([16, 140, 58], dtype=np.float32)
ROT_R = np.array([224, 26, 30], dtype=np.float32)


def lade(name):
    pj = os.path.join(ORDNER, name + '.json')
    pb = os.path.join(ORDNER, name + '.bin')
    last_err = None
    for _ in range(12):
        try:
            with open(pj, encoding='utf-8') as f:
                meta = json.load(f)
            with open(pb, 'rb') as f:
                daten = bytearray(f.read())
            return meta, daten
        except Exception as e:
            last_err = e
            time.sleep(0.2)
    raise last_err


def v_verschieben(meta, daten):
    """v der Karosserie-Ecken um +1, wenn sie noch negativ liegen. True, wenn geaendert."""
    if meta.get('format') == 'k16':
        return False          # v1.8.95: kompakte leichte Fassung (tools/bin_kompakt.py) ist laengst verschoben
    n = meta['ecken']
    v = np.frombuffer(bytes(daten[:n * 32]), dtype='<f4').reshape(n, 8).copy()
    geaendert = False
    for t in meta['teile']:
        if t.get('name') != TEIL:
            continue
        a, b = t['ecke0'], t['ecke0'] + t['ecken']
        if v[a:b, 7].max() <= 0.0001:
            v[a:b, 7] += 1.0
            geaendert = True
    if geaendert:
        daten[:n * 32] = v.astype('<f4').tobytes()
    return geaendert


def dreiecke(meta, daten, mit_teil=False):
    n = meta['ecken']
    v = np.frombuffer(bytes(daten[:n * 32]), dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    out = []
    pids = []
    sub_idx = 0
    for t in meta['teile']:
        if t.get('name') != TEIL:
            continue
        idx = np.frombuffer(bytes(daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2]), dtype='<u2').astype(np.int64) + t['ecke0']
        tris = v[idx].reshape(-1, 3, 8)
        out.append(tris)
        # Classify sub-part: small parts (<5000 tris) are doors+mirrors (0=right -X, 1=left +X), main body = 2
        if len(tris) < 5000:
            pid = 1 if float(tris[:, :, 0].mean()) > 0.0 else 0
        else:
            pid = 2
        pids.append(np.full(len(tris), pid, dtype=np.int8))
        sub_idx += 1
    D = np.concatenate(out)
    if mit_teil:
        return D, np.concatenate(pids)
    return D


def _catmull(pts, samples_per_seg=20, closed=False):
    P = np.asarray(pts, dtype=np.float64)
    if closed:
        P = np.vstack([P[-1:], P, P[:2]])
    else:
        P = np.vstack([P[:1] + (P[:1] - P[1:2]), P, P[-1:] + (P[-1:] - P[-2:-1])])
    out = []
    t = np.linspace(0.0, 1.0, samples_per_seg, endpoint=False)[:, None]
    t2 = t * t
    t3 = t2 * t
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        c = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
        out.append(c)
    if not closed:
        out.append(P[-2:-1])
    return np.vstack(out)


def _ribbon(draw, spine_pts, widths, fill, ss=2, cap_start=False, cap_end=False):
    pts = _catmull(spine_pts, samples_per_seg=18, closed=False)
    n = len(pts)
    w_src = np.asarray(widths, dtype=np.float64)
    w = np.interp(np.linspace(0.0, 1.0, n), np.linspace(0.0, 1.0, len(w_src)), w_src)
    tg = np.gradient(pts, axis=0)
    nv = np.stack([-tg[:, 1], tg[:, 0]], axis=1)
    nv /= np.linalg.norm(nv, axis=1, keepdims=True) + 1e-9
    left = (pts + nv * (w[:, None] * 0.5)) * ss
    right = (pts - nv * (w[:, None] * 0.5)) * ss
    poly = np.vstack([left, right[::-1]])
    draw.polygon([tuple(p) for p in poly], fill=fill)
    if cap_start:
        r = w[0] * 0.5 * ss; p = pts[0] * ss
        draw.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=fill)
    if cap_end:
        r = w[-1] * 0.5 * ss; p = pts[-1] * ss
        draw.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=fill)


def _poly_smooth(draw, pts, fill, ss=2, closed=True):
    c = _catmull(pts, samples_per_seg=16, closed=closed) * ss
    draw.polygon([tuple(p) for p in c], fill=fill)


def _swallow(draw, cx, cy, scale, angle_deg, fill, ss=2):
    """Graceful swept-wing racing swallow silhouette (points LEFT/-u when angle_deg=0)."""
    upper_wing = _catmull([(-0.95, 0.00), (-0.48, -0.14), (-0.12, -0.44), (0.30, -0.92)], 8, closed=False)
    wing_back_u = _catmull([(0.30, -0.92), (0.20, -0.48), (0.14, -0.15)], 8, closed=False)[1:]
    tail_u = np.array([[0.82, -0.26], [0.36, 0.00], [0.82, 0.26]])
    wing_back_l = _catmull([(0.14, 0.15), (0.20, 0.48), (0.30, 0.92)], 8, closed=False)
    lower_wing = _catmull([(0.30, 0.92), (-0.12, 0.44), (-0.48, 0.14), (-0.95, 0.00)], 8, closed=False)[1:]
    base = np.vstack([upper_wing, wing_back_u, tail_u, wing_back_l, lower_wing]) * scale
    r = np.radians(angle_deg)
    R = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]])
    p = (base @ R.T + np.array([cx, cy])) * ss
    draw.polygon([tuple(q) for q in p], fill=fill)


def _font(names, size):
    for name in list(names) + ['C:/Windows/Fonts/arialbd.ttf', 'DejaVuSans-Bold.ttf']:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def abtasten(bildm, u, v):
    H, W = bildm.shape
    iu = np.clip(u.astype(int), 0, W - 1); iv = np.clip(v.astype(int), 0, H - 1)
    innen = (u >= 0) & (u < W) & (v >= 0) & (v < H)
    return innen & (bildm[iv, iu] < 128)


def _sample_rgba(plate, u, v):
    """Fast bilinear vectorized RGBA sampling; returns (rgb float32 [N,3], alpha float32 [N])."""
    H, W = plate.shape[:2]
    ok = (u >= 0.0) & (u <= W - 1.001) & (v >= 0.0) & (v <= H - 1.001)
    out_rgb = np.zeros((len(u), 3), dtype=np.float32)
    out_a = np.zeros(len(u), dtype=np.float32)
    if not np.any(ok):
        return out_rgb, out_a
    uo = u[ok]; vo = v[ok]
    x0 = np.floor(uo).astype(np.int32)
    y0 = np.floor(vo).astype(np.int32)
    fx = (uo - x0).astype(np.float32)[:, None]
    fy = (vo - y0).astype(np.float32)[:, None]
    x1 = np.minimum(x0 + 1, W - 1)
    y1 = np.minimum(y0 + 1, H - 1)
    c00 = plate[y0, x0].astype(np.float32)
    c10 = plate[y0, x1].astype(np.float32)
    c01 = plate[y1, x0].astype(np.float32)
    c11 = plate[y1, x1].astype(np.float32)
    c = (c00 * (1.0 - fx) + c10 * fx) * (1.0 - fy) + (c01 * (1.0 - fx) + c11 * fx) * fy
    out_rgb[ok] = c[:, :3]
    out_a[ok] = c[:, 3] * (1.0 / 255.0)
    return out_rgb, out_a


def _sample_alpha(mask_u8, u, v):
    """Fast bilinear vectorized single-channel [0..1] alpha sampling."""
    H, W = mask_u8.shape
    ok = (u >= 0.0) & (u <= W - 1.001) & (v >= 0.0) & (v <= H - 1.001)
    out = np.zeros(len(u), dtype=np.float32)
    if not np.any(ok):
        return out
    uo = u[ok]; vo = v[ok]
    x0 = np.floor(uo).astype(np.int32)
    y0 = np.floor(vo).astype(np.int32)
    fx = (uo - x0).astype(np.float32)
    fy = (vo - y0).astype(np.float32)
    x1 = np.minimum(x0 + 1, W - 1)
    y1 = np.minimum(y0 + 1, H - 1)
    v00 = mask_u8[y0, x0].astype(np.float32)
    v10 = mask_u8[y0, x1].astype(np.float32)
    v01 = mask_u8[y1, x0].astype(np.float32)
    v11 = mask_u8[y1, x1].astype(np.float32)
    out[ok] = ((v00 * (1.0 - fx) + v10 * fx) * (1.0 - fy) + (v01 * (1.0 - fx) + v11 * fx) * fy) * (1.0 / 255.0)
    return out


def _blend(c, rgb, alpha, mask=None):
    if mask is not None:
        a = np.where(mask, alpha, 0.0)
    else:
        a = alpha
    nz = a > 1e-4
    if np.any(nz):
        an = a[nz, None]
        if np.ndim(rgb) == 1:
            c[nz] = c[nz] * (1.0 - an) + rgb * an
        else:
            c[nz] = c[nz] * (1.0 - an) + rgb[nz] * an


def loewe_seite():
    """Lionspeed GP #24 side tribal lion head + sleek tapered flame-mane ribbons (1 px = 1 mm, 2040 x 760, 2x SS).
    z in [-1.98, +0.06] -> u = (z + 1.98)*1000 (+Z forward right), y in [0.16, 0.92] -> v = (0.92 - y)*1000.
    Returns uint8 alpha mask (255 = lion graphic, 0 = background). Applied as JET BLACK on WHITE (left +X)
    and CRISP WHITE on ORANGE-RED (right -X), matching Carrera Hybrid Lionspeed GP #24 photos 33137-33139."""
    W, H, SS = 2040, 760, 2
    im = Image.new('L', (W * SS, H * SS), 0)
    d = ImageDraw.Draw(im)

    def zy(z, y):
        return ((z + 1.98) * 1000.0, (0.92 - y) * 1000.0)

    # 1. SLEEK UPPER HAUNCH FLAME-WAVE CREST + C-CURL (slim dynamic ribbons so rear fender paint shows cleanly in top-down 33137!)
    # Main upper crest flame sweeping gracefully along outer rear haunch over wheel arch and curving down tail
    upper_crest = [
        zy(-0.66, 0.720), zy(-0.84, 0.772), zy(-1.04, 0.812), zy(-1.28, 0.822),
        zy(-1.52, 0.796), zy(-1.72, 0.722), zy(-1.86, 0.618), zy(-1.95, 0.495),
    ]
    _ribbon(d, upper_crest, [22, 34, 38, 36, 32, 30, 24, 12], 255, ss=SS)

    # Iconic top-down hooked C-wave swirl directly over the rear haunch shoulder (33137.jpg landmark!)
    haunch_hook = [
        zy(-0.88, 0.805), zy(-1.02, 0.858), zy(-1.18, 0.862), zy(-1.26, 0.824),
        zy(-1.17, 0.792), zy(-1.06, 0.806),
    ]
    _ribbon(d, haunch_hook, [24, 30, 28, 22, 18, 12], 255, ss=SS, cap_end=True)

    # Second crisp upper-haunch flame spike tapering cleanly back behind the C-hook (visible in 33137 top-down!)
    haunch_spike2 = [
        zy(-1.24, 0.848), zy(-1.46, 0.845), zy(-1.66, 0.805), zy(-1.82, 0.730), zy(-1.92, 0.640),
    ]
    _ribbon(d, haunch_spike2, [18, 28, 26, 20, 10], 255, ss=SS)

    # 2. CURLED CHEEK / MANE SPIRAL directly behind side intake
    curl_spine = [
        zy(-0.68, 0.695), zy(-0.81, 0.742), zy(-0.95, 0.726), zy(-1.02, 0.664),
        zy(-0.97, 0.598), zy(-0.87, 0.580), zy(-0.80, 0.608), zy(-0.81, 0.650),
        zy(-0.86, 0.662),
    ]
    _ribbon(d, curl_spine, [38, 46, 44, 38, 34, 30, 26, 22, 18], 255, ss=SS, cap_end=True)

    # 3. FOUR RAZOR-SHARP TAPERING WHEEL-ARCH FLAME TONGUES arching over rear wheel & sweeping diagonally behind rear tire!
    flame_ribbons = [
        # Outer sweeping flame over rear wheel arch & tail corner
        ([zy(-1.02, 0.715), zy(-1.20, 0.760), zy(-1.42, 0.752), zy(-1.61, 0.688),
          zy(-1.76, 0.578), zy(-1.87, 0.455), zy(-1.95, 0.355)],
         [20, 36, 40, 38, 36, 30, 14]),
        # Mid wheel-arch flame hugging curve behind rear tire
        ([zy(-1.12, 0.665), zy(-1.30, 0.700), zy(-1.49, 0.678), zy(-1.64, 0.592),
          zy(-1.76, 0.468), zy(-1.86, 0.352), zy(-1.94, 0.262)],
         [16, 28, 30, 32, 32, 26, 12]),
        # Lower rear corner diagonal flame stripe behind rear wheel (matches 33138/33139 rear corner!)
        ([zy(-1.56, 0.525), zy(-1.68, 0.415), zy(-1.80, 0.312), zy(-1.93, 0.228)],
         [22, 30, 26, 12]),
        # Lowest tail flame accent behind rear wheel
        ([zy(-1.60, 0.390), zy(-1.72, 0.295), zy(-1.86, 0.215)],
         [18, 22, 10]),
    ]
    for sp, ws in flame_ribbons:
        _ribbon(d, sp, ws, 255, ss=SS)

    # 4. THREE SLEEK RADIATING FORWARD MANE BARS fanning ahead of rear wheel arch (slim, zero sill blobs!)
    fwd_bars = [
        ([zy(-0.98, 0.605), zy(-0.85, 0.542), zy(-0.73, 0.482)], [28, 32, 18]),
        ([zy(-0.92, 0.512), zy(-0.79, 0.445), zy(-0.66, 0.382)], [34, 38, 22]),
        ([zy(-0.86, 0.412), zy(-0.75, 0.348), zy(-0.65, 0.298)], [34, 36, 18]),
    ]
    for sp, ws in fwd_bars:
        _ribbon(d, sp, ws, 255, ss=SS)

    # 5. SLEEK COMPACT PREDATOR LION HEAD (tucked cleanly against dark carbon side intake, clear of door handle!)
    # Matches 33139.jpg & 33138.jpg: bold sweeping black/white silhouette with crisp geometric eye & cheek A-notch
    head_pts = [
        zy(-0.69, 0.672),  # crown rear meeting top of intake
        zy(-0.56, 0.696),  # bold arched brow crest
        zy(-0.43, 0.664),  # sleek curved forehead (sits right under/behind door handle)
        zy(-0.32, 0.586),  # nose bridge angle
        zy(-0.22, 0.506),  # upper snout ridge
        zy(-0.16, 0.464),  # sharp lion nose top
        zy(-0.15, 0.422),  # blunt angled lion nose front
        zy(-0.20, 0.388),  # upper lip tuck
        zy(-0.25, 0.374),  # mouth indent
        zy(-0.27, 0.342),  # sharp chin front
        zy(-0.40, 0.322),  # powerful curved lower jaw
        zy(-0.56, 0.342),  # rear jaw angle
        zy(-0.66, 0.412),  # cheek base meeting intake bottom
        zy(-0.70, 0.545),  # back cheek merging with dark intake lip
    ]
    head_mask = Image.new('L', (W * SS, H * SS), 0)
    _poly_smooth(ImageDraw.Draw(head_mask), head_pts, 255, ss=SS, closed=True)
    halo_mask = head_mask.filter(ImageFilter.GaussianBlur(radius=16 * SS)).point(lambda v: 255 if v > 12 else 0)
    im.paste(0, (0, 0), halo_mask)
    im.paste(255, (0, 0), head_mask)

    # Crisp sleek forward-angled EYE SLIT positioned BELOW door handle (y ~ 0.54..0.58)
    eye_slit = [
        zy(-0.495, 0.565), zy(-0.435, 0.584), zy(-0.365, 0.556),
        zy(-0.352, 0.540), zy(-0.412, 0.546), zy(-0.475, 0.552),
    ]
    _poly_smooth(d, eye_slit, 0, ss=SS, closed=True)

    # Razor-thin aerodynamic brow line above eye
    _ribbon(d, [zy(-0.540, 0.618), zy(-0.470, 0.632), zy(-0.400, 0.608)], [5, 8, 4], 0, ss=SS)

    # Iconic compact stylized 'A' / chevron cheek cutout visible on Carrera Hybrid side lion (33139.jpg!)
    cheek_a = [
        zy(-0.515, 0.455), zy(-0.460, 0.502), zy(-0.402, 0.455),
        zy(-0.428, 0.452), zy(-0.460, 0.478), zy(-0.490, 0.452),
    ]
    _poly_smooth(d, cheek_a, 0, ss=SS, closed=True)
    # Crisp slender jaw contour cut
    _ribbon(d, [zy(-0.525, 0.398), zy(-0.425, 0.384), zy(-0.335, 0.394)], [6, 8, 4], 0, ss=SS)

    return np.asarray(im.resize((W, H), Image.LANCZOS))


def loewe_dach():
    """Dedicated Roof RGB plate (1260 x 1120, 1 px = 1 mm, 2x SS) matching Carrera Hybrid top-down photo (33137.jpg):
    u = (0.34 - z)*1000 in [0, 1260] (left=+Z front, right=-Z rear)
    v = (x0 + 0.56)*1000 in [0, 1120] (top=-X passenger side, bottom=+X driver side)."""
    W, H, SS = 1260, 1120, 2
    WHITE = (244, 245, 248)
    BLACK = (9, 10, 13)
    GREY_SW = (186, 188, 194)
    RED = (218, 22, 24)

    im = Image.new('RGB', (W * SS, H * SS), WHITE)
    d = ImageDraw.Draw(im)

    # 1. Scattered light-grey swallows on white front-left roof (cleanly clear of lion head!)
    grey_swallows = [
        (215, 250, 40, -10),
        (235, 388, 42, -6),
        (292, 485, 44, -14),
        (230, 605, 44, -8),
        (240, 758, 48, -5),
        (368, 670, 38, -12),
        (385, 828, 44, -8),
        (500, 798, 50, -10),
        (565, 935, 30, -4),
        (718, 975, 38, -16),
    ]
    for cx, cy, sc, ang in grey_swallows:
        _swallow(d, cx, cy, sc, ang, GREY_SW, ss=SS)

    # 2. Six bold alternating black / white sweeping mane rays terminating sharply at u = 1012
    ray1 = [(645, 290), (825, 224), (1032, 160), (1032, 264), (835, 336), (675, 384)]
    _poly_smooth(d, ray1, BLACK, ss=SS, closed=True)
    _ribbon(d, [(675, 430), (845, 364), (1032, 312)], [70, 80, 88], BLACK, ss=SS)
    _ribbon(d, [(715, 524), (870, 468), (1032, 438)], [62, 70, 74], BLACK, ss=SS)
    _ribbon(d, [(760, 620), (890, 586), (1032, 560)], [58, 64, 68], BLACK, ss=SS)
    _ribbon(d, [(805, 718), (910, 680), (975, 698), (1032, 690)], [52, 60, 64, 68], BLACK, ss=SS)
    _ribbon(d, [(825, 822), (915, 794), (980, 816), (1032, 810)], [52, 58, 62, 64], BLACK, ss=SS)
    _ribbon(d, [(845, 916), (930, 894), (1032, 910)], [36, 42, 46], BLACK, ss=SS)

    # 3. Huge bold jet-black roof lion head + iconic calligraphic cheek spiral
    head_roof = [
        (252, 292), (278, 236), (318, 212), (432, 180), (560, 236),
        (652, 322), (666, 392), (600, 438), (670, 522), (782, 608),
        (860, 712), (868, 842), (848, 956), (732, 922), (600, 814),
        (482, 668), (372, 502), (292, 372),
    ]
    h_mask = Image.new('L', (W * SS, H * SS), 0)
    _poly_smooth(ImageDraw.Draw(h_mask), head_roof, 255, ss=SS, closed=True)
    halo_m = h_mask.filter(ImageFilter.GaussianBlur(radius=18 * SS)).point(lambda v: 255 if v > 12 else 0)
    im.paste(WHITE, (0, 0), halo_m)
    im.paste(BLACK, (0, 0), h_mask)

    # Crisp subtle nose-bridge notch
    _poly_smooth(d, [(282, 224), (315, 240), (305, 206)], WHITE, ss=SS, closed=True)
    # Iconic white swallow cutout on upper forehead
    _swallow(d, 468, 305, 60, -16, WHITE, ss=SS)
    # Sleek white almond eye cutout with tilted black inner pupil
    eye_w = [(412, 452), (472, 470), (542, 538), (562, 592), (502, 574), (440, 514)]
    _poly_smooth(d, eye_w, WHITE, ss=SS, closed=True)
    eye_b = [(445, 488), (492, 508), (532, 554), (484, 538)]
    _poly_smooth(d, eye_b, BLACK, ss=SS, closed=True)

    # Iconic calligraphic single-stroke white cheek spiral & outer cheek groove
    white_spiral = [
        (595, 442), (650, 522), (685, 608), (668, 698), (702, 768),
        (775, 780), (822, 728), (812, 658), (758, 635), (722, 675), (742, 718),
    ]
    _ribbon(d, white_spiral, [32, 38, 38, 34, 32, 30, 26, 22, 18, 16, 24], WHITE, ss=SS, cap_end=True)
    outer_groove = [(572, 752), (652, 832), (762, 862), (848, 822), (880, 748)]
    _ribbon(d, outer_groove, [14, 24, 30, 28, 22], WHITE, ss=SS)

    # Crisp white negative-space swallows flying across cheek & mane rays
    for cx, cy, sc, ang in ((692, 412, 40, -20), (625, 575, 30, -16), (578, 695, 26, -12),
                            (890, 470, 40, -14), (825, 632, 28, -10), (952, 745, 38, -14)):
        _swallow(d, cx, cy, sc, ang, WHITE, ss=SS)

    # 4. Razor-sharp straight transverse mane cutoff ahead of REMUS
    d.rectangle([1012 * SS, 0, W * SS, H * SS], fill=WHITE)

    # 5. LIFE CAPITAL GROUP across front white roof with bold mountain-peak 'A' (33137.jpg, tight crisp kerning!)
    f_lcg = _font(['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/bahnschrift.ttf'], int(58 * SS))
    txt_im = Image.new('RGBA', (int(940 * SS), int(146 * SS)), (0, 0, 0, 0))
    td = ImageDraw.Draw(txt_im)
    ink = (14, 16, 20, 255)
    p1 = 'LIFE  CAPIT'
    p2 = 'L  GROUP'
    x0 = int(38 * SS)
    y_txt = int(42 * SS)
    td.text((x0, y_txt), p1, font=f_lcg, fill=ink)
    x_a = x0 + f_lcg.getbbox(p1)[2] + int(2 * SS)
    aw = int(64 * SS)
    ah = int(68 * SS)
    yb = y_txt + int(48 * SS)
    yt = yb - ah
    td.polygon([
        (x_a, yb), (x_a + aw // 2, yt), (x_a + aw, yb),
        (x_a + aw - int(16 * SS), yb), (x_a + aw // 2, yt + int(24 * SS)), (x_a + int(16 * SS), yb),
    ], fill=ink)
    td.polygon([
        (x_a + int(22 * SS), yb), (x_a + aw // 2, yb - int(22 * SS)), (x_a + aw - int(22 * SS), yb),
    ], fill=(64, 68, 76, 255))
    td.text((x_a + aw + int(1 * SS), y_txt), p2, font=f_lcg, fill=ink)
    rot_lcg = txt_im.rotate(-90, expand=True)
    im.paste(rot_lcg, (int(42 * SS), int(92 * SS)), rot_lcg)

    # 6. REMUS rear roof strip (upright when viewed from rear!)
    f_rem = _font(['C:/Windows/Fonts/arialbi.ttf', 'C:/Windows/Fonts/arialbd.ttf'], int(86 * SS))
    f_sub = _font(['C:/Windows/Fonts/arialbd.ttf'], int(20 * SS))
    rem_im = Image.new('RGBA', (int(720 * SS), int(155 * SS)), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rem_im)
    rd.polygon([(18 * SS, 26 * SS), (96 * SS, 26 * SS), (112 * SS, 102 * SS), (26 * SS, 102 * SS)], fill=(*RED, 255))
    x_cur = int(128 * SS)
    for ch, col in (('R', (20, 22, 26, 255)), ('E', (*RED, 255)), ('M', (20, 22, 26, 255)), ('U', (20, 22, 26, 255)), ('S', (20, 22, 26, 255))):
        rd.text((x_cur, int(14 * SS)), ch, font=f_rem, fill=col)
        bb = f_rem.getbbox(ch)
        x_cur += (bb[2] - bb[0]) + int(14 * SS)
    rd.text((int(130 * SS), int(114 * SS)), 'PERFORMANCE SPORT EXHAUSTS', font=f_sub, fill=(40, 42, 46, 255))
    rot_rem = rem_im.rotate(90, expand=True)
    im.paste(rot_rem, (int(1042 * SS), int(200 * SS)), rot_rem)

    return np.asarray(im.resize((W, H), Image.LANCZOS))


def _build_number_plate(w_mm=340, h_mm=260):
    """Authentic Nuerburgring 24h RAVENOL (yellow/black) / 24 (white/black) / 24h DEKRA (green/white) plate (1 px = 1 mm, 2x SS)."""
    SS = 2
    W, H = 340 * SS, 260 * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Racing yellow outer border matching Carrera Hybrid photos 33137-33141
    d.rounded_rectangle([0, 0, W - 1, H - 1], radius=12 * SS, fill=(248, 214, 18, 255), outline=(24, 24, 26, 255), width=2 * SS)
    # Top RAVENOL bright yellow header with crisp black lettering
    d.rectangle([10 * SS, 10 * SS, W - 10 * SS, int(68 * SS)], fill=(248, 214, 18, 255))
    f_rav = _font(['C:/Windows/Fonts/arialbi.ttf', 'C:/Windows/Fonts/arialbd.ttf'], int(40 * SS))
    bb = f_rav.getbbox('RAVENOL')
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(38 * SS) - (bb[3] + bb[1]) // 2), 'RAVENOL', font=f_rav, fill=(14, 15, 18, 255))
    # Thin horizontal separator bar
    d.rectangle([10 * SS, int(68 * SS), W - 10 * SS, int(73 * SS)], fill=(18, 20, 24, 255))
    # Middle white box with huge bold '24'
    d.rectangle([10 * SS, int(73 * SS), W - 10 * SS, int(192 * SS)], fill=(246, 247, 250, 255))
    f_num = _font(['C:/Windows/Fonts/impact.ttf', 'C:/Windows/Fonts/arialbd.ttf'], int(112 * SS))
    bb2 = f_num.getbbox('24')
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(132 * SS) - (bb2[3] + bb2[1]) // 2), '24', font=f_num, fill=(14, 15, 18, 255))
    # Bottom DEKRA green bar with '24h' badge on left + bold white 'DEKRA'
    d.rectangle([10 * SS, int(192 * SS), W - 10 * SS, H - 10 * SS], fill=(16, 140, 58, 255))
    f_24h = _font(['C:/Windows/Fonts/arialbd.ttf'], int(24 * SS))
    d.rectangle([18 * SS, int(202 * SS), int(84 * SS), H - 18 * SS], outline=(244, 246, 248, 255), width=2 * SS)
    d.text((int(25 * SS), int(207 * SS)), '24h', font=f_24h, fill=(246, 248, 250, 255))
    f_dek = _font(['C:/Windows/Fonts/arialbd.ttf'], int(42 * SS))
    bb3 = f_dek.getbbox('DEKRA')
    d.text((int(96 * SS) - bb3[0], int(221 * SS) - (bb3[3] + bb3[1]) // 2), 'DEKRA', font=f_dek, fill=(246, 248, 250, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_hr_plate(w_mm=440, h_mm=104):
    """Crisp symmetrically centered silver-white H&R))) license/bumper plate RGBA (1 px = 1 mm, 2x SS)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, W - 1, H - 1], radius=7 * SS, fill=(238, 240, 244, 255), outline=(26, 28, 32, 255), width=4 * SS)
    f_hr = _font(['C:/Windows/Fonts/impact.ttf', 'C:/Windows/Fonts/arialbd.ttf'], int(h_mm * 0.72 * SS))
    txt = 'H&R'
    bb = f_hr.getbbox(txt)
    tw = bb[2] - bb[0]
    gap = int(20 * SS)
    sp_step = int(h_mm * 0.30 * SS)
    sp_w = sp_step * 2 + int(18 * SS)
    total_w = tw + gap + sp_w
    x0 = (W - total_w) // 2
    ty = H // 2 - (bb[3] + bb[1]) // 2
    d.text((x0 - bb[0], ty), txt, font=f_hr, fill=(14, 15, 18, 255))
    # Iconic 3 wavy coil-spring ribbons ')))' centered cleanly next to H&R
    x_sp = x0 + tw + gap
    y_top, y_bot = int(H * 0.16), int(H * 0.84)
    ym = (y_top + y_bot) * 0.5
    yh = (y_bot - y_top) * 0.25
    amp = int(h_mm * 0.14 * SS)
    for k in range(3):
        ox = x_sp + k * sp_step
        pts = [(ox, y_top), (ox + amp, y_top + yh), (ox - int(2 * SS), ym), (ox + amp, y_bot - yh), (ox, y_bot)]
        c = _catmull(pts, 12, closed=False)
        d.line([tuple(p) for p in c], fill=(14, 15, 18, 255), width=max(4, int(h_mm * 0.11 * SS)), joint='curve')
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_carlisle(w_mm=540, h_mm=78):
    """Crisp bold 'Carlisle MANAGEMENT' with underline RGBA (1 px = 1 mm, 2x SS)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(['C:/Windows/Fonts/georgiab.ttf', 'C:/Windows/Fonts/arialbd.ttf'], int(56 * SS))
    f2 = _font(['C:/Windows/Fonts/arialbd.ttf'], int(27 * SS))
    col = (14, 15, 18, 255)
    d.text((int(12 * SS), int(5 * SS)), 'Carlisle', font=f1, fill=col)
    bb1 = f1.getbbox('Carlisle')
    x2 = int(12 * SS) + (bb1[2] - bb1[0]) + int(16 * SS)
    d.text((x2, int(26 * SS)), 'MANAGEMENT', font=f2, fill=col)
    d.rectangle([int(12 * SS), int(64 * SS), W - int(14 * SS), int(71 * SS)], fill=col)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_air_asset(w_mm=380, h_mm=124):
    """Crisp 'AIR ASSET MANAGEMENT' + sleek leaping cougar/cat silhouette RGBA (1 px = 1 mm, 2x SS)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    col = (14, 15, 18, 255)
    cat_body = [(48, 56), (105, 42), (175, 34), (242, 42), (288, 36), (318, 44), (305, 56),
                (268, 56), (298, 74), (284, 80), (244, 62), (186, 56), (132, 62), (82, 82), (62, 78), (94, 58)]
    _poly_smooth(d, cat_body, col, ss=SS, closed=True)
    _ribbon(d, [(54, 54), (28, 44), (16, 30)], [9, 7, 4], col, ss=SS)
    d.rectangle([int(24 * SS), int(84 * SS), W - int(24 * SS), int(90 * SS)], fill=col)
    f = _font(['C:/Windows/Fonts/arialbd.ttf'], int(25 * SS))
    txt = 'AIR ASSET MANAGEMENT'
    bb = f.getbbox(txt)
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(94 * SS)), txt, font=f, fill=col)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_rocker_logos(w_mm=560, h_mm=52):
    """Crisp bright-white 'RIEDEL  SONIC  BILLING  CASEX' micro-logos on black (left) or orange-red (right) rocker."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font(['C:/Windows/Fonts/arialbd.ttf'], int(28 * SS))
    f_sm = _font(['C:/Windows/Fonts/arialbd.ttf'], int(18 * SS))
    wh = (252, 252, 255, 255)
    d.text((int(12 * SS), int(10 * SS)), 'RIEDEL', font=f, fill=wh)
    d.text((int(156 * SS), int(10 * SS)), 'SONIC', font=f, fill=wh)
    d.rectangle([int(284 * SS), int(12 * SS), int(374 * SS), int(39 * SS)], outline=wh, width=2 * SS)
    d.text((int(293 * SS), int(16 * SS)), 'BILLING', font=f_sm, fill=wh)
    d.text((int(398 * SS), int(10 * SS)), 'CASEX', font=f, fill=wh)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_carlisle_hood(w_mm=320, h_mm=132):
    """Stacked 2-line 'Carlisle / MANAGEMENT' hood decal matching Carrera Hybrid photos 33137 & 33141."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(['C:/Windows/Fonts/georgiab.ttf', 'C:/Windows/Fonts/arialbd.ttf'], int(70 * SS))
    f2 = _font(['C:/Windows/Fonts/arialbd.ttf'], int(32 * SS))
    col = (14, 15, 18, 255)
    bb1 = f1.getbbox('Carlisle')
    d.text(((W - (bb1[2] - bb1[0])) // 2 - bb1[0], int(6 * SS)), 'Carlisle', font=f1, fill=col)
    bb2 = f2.getbbox('MANAGEMENT')
    d.text(((W - (bb2[2] - bb2[0])) // 2 - bb2[0], int(86 * SS)), 'MANAGEMENT', font=f2, fill=col)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_lionspeed_hood(w_mm=490, h_mm=132):
    """Crisp 2-line italic white-outlined 'LIONSPEED / GP' for the orange side of the hood diagonal (33137 & 33141)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(['C:/Windows/Fonts/arialbi.ttf', 'C:/Windows/Fonts/impact.ttf'], int(58 * SS))
    f2 = _font(['C:/Windows/Fonts/arialbi.ttf', 'C:/Windows/Fonts/impact.ttf'], int(52 * SS))
    wh = (250, 251, 254, 255)
    og = (228, 39, 5, 255)
    for txt, fnt, ty in (('LIONSPEED', f1, int(8 * SS)), ('GP', f2, int(68 * SS))):
        bb = fnt.getbbox(txt)
        tx = (W - (bb[2] - bb[0])) // 2 - bb[0]
        d.text((tx, ty), txt, font=fnt, fill=og, stroke_width=int(4.0 * SS), stroke_fill=wh)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_falken(w_mm=360, h_mm=68, color=(12, 48, 168)):
    """Crisp bold solid FALKEN badge (deep royal blue on white right fender; jet black on orange left fender)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font(['C:/Windows/Fonts/arialbi.ttf', 'C:/Windows/Fonts/impact.ttf'], int(54 * SS))
    txt = 'FALKEN'
    bb = f.getbbox(txt)
    tx = (W - (bb[2] - bb[0])) // 2 - bb[0]
    ty = (H - (bb[3] - bb[1])) // 2 - bb[1]
    d.text((tx, ty), txt, font=f, fill=(*color, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_corner_badges(w_mm=200, h_mm=142, dark_text=False):
    """SCORPII (top) + deep-blue MICHELIN (bottom) front bumper corner badges (1 px = 1 mm, 2x SS)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    bg_s = (242, 244, 248, 255)
    fg_s = (24, 26, 30, 255) if dark_text else (228, 42, 16, 255)
    d.rounded_rectangle([4 * SS, 4 * SS, W - 4 * SS, int(68 * SS)], radius=6 * SS, fill=bg_s, outline=(28, 30, 34, 255) if dark_text else (244, 245, 248, 255), width=3 * SS)
    d.rectangle([12 * SS, 14 * SS, 54 * SS, 58 * SS], fill=fg_s)
    f_a = _font(['C:/Windows/Fonts/arialbd.ttf'], int(32 * SS))
    d.text((22 * SS, 18 * SS), 'a', font=f_a, fill=(246, 248, 250, 255))
    f_sc = _font(['C:/Windows/Fonts/arialbd.ttf'], int(28 * SS))
    d.text((64 * SS, 22 * SS), 'SCORPII', font=f_sc, fill=fg_s)
    d.rounded_rectangle([8 * SS, int(80 * SS), W - 8 * SS, H - 6 * SS], radius=6 * SS, fill=(14, 48, 156, 255), outline=(244, 246, 250, 255), width=3 * SS)
    f_mi = _font(['C:/Windows/Fonts/arialbi.ttf', 'C:/Windows/Fonts/arialbd.ttf'], int(30 * SS))
    bb = f_mi.getbbox('MICHELIN')
    d.text(((W - (bb[2] - bb[0])) // 2 - bb[0], int(108 * SS) - (bb[3] + bb[1]) // 2), 'MICHELIN', font=f_mi, fill=(248, 248, 252, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_nose_m(w_mm=440, h_mm=300):
    """Crisp geometric white twin-peak 'M' nose emblem wrapping cleanly around the 3D Porsche crest (uploaded_media_0 & 2)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Iconic sharp geometric white bowtie-M (/\/\) wrapping directly around the 3D Porsche crest at center (220, 150)!
    # Outer M legs + central diamond peak matching uploaded_media_2!
    pts_m = [(42, 258), (58, 42), (174, 194), (220, 96), (266, 194), (382, 42), (398, 258)]
    pts_v = [(58, 42), (220, 246), (382, 42)]
    d.line([(x * SS, y * SS) for x, y in pts_m], fill=(248, 249, 252, 255), width=int(22 * SS), joint='miter')
    d.line([(x * SS, y * SS) for x, y in pts_v], fill=(248, 249, 252, 255), width=int(16 * SS), joint='miter')
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_fender_louvers(w_mm=200, h_mm=300):
    """Compact sculpted 3D-shaded carbon-black front fender top louver vent plate (1 px = 1 mm, 2x SS).
    u = (ax - 0.64)*1000 in [0, 200], v = (1.49 - z)*1000 in [0, 300]."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    bezel = [(20, 14), (174, 22), (186, 276), (14, 286)]
    _poly_smooth(d, bezel, (12, 13, 16, 255), ss=SS, closed=True)
    inner = [(30, 26), (164, 34), (174, 264), (24, 274)]
    _poly_smooth(d, inner, (6, 7, 9, 255), ss=SS, closed=True)
    for k in range(5):
        vy = 46 + k * 44
        d.polygon([(28 * SS, (vy + 4) * SS), (166 * SS, (vy + 12) * SS), (166 * SS, (vy + 26) * SS), (28 * SS, (vy + 18) * SS)], fill=(20, 22, 26, 255))
        d.line([(32 * SS, (vy + 7) * SS), (162 * SS, (vy + 15) * SS)], fill=(48, 52, 60, 255), width=int(3 * SS))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_text_rgba(text, h_mm, fonts, color_rgba, pad=12):
    SS = 2
    f = _font(fonts, int(h_mm * SS))
    l, t, r, b = f.getbbox(text)
    tw, th = max(2, r - l + pad * 2 * SS), max(2, b - t + pad * 2 * SS)
    im = Image.new('RGBA', (tw, th), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((pad * SS - l, pad * SS - t), text, font=f, fill=color_rgba)
    return np.asarray(im.resize((max(2, tw // SS), max(2, th // SS)), Image.LANCZOS))


def _build_gt_badge(w_mm=120, h_mm=72):
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font(['C:/Windows/Fonts/arialbi.ttf', 'C:/Windows/Fonts/impact.ttf'], int(40 * SS))
    f2 = _font(['C:/Windows/Fonts/arialbd.ttf'], int(14 * SS))
    d.text((int(16 * SS), int(4 * SS)), 'GT', font=f1, fill=(215, 28, 28, 255))
    d.rectangle([int(12 * SS), int(46 * SS), W - int(12 * SS), int(51 * SS)], fill=(20, 22, 26, 255))
    d.text((int(14 * SS), int(53 * SS)), 'GT CHALLENGE', font=f2, fill=(22, 24, 28, 255))
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_driver_strip(w_mm=760, h_mm=34):
    """Tiny crisp driver names + colored nationality flags along the white roof cantrail."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font(['C:/Windows/Fonts/arialbd.ttf'], int(20 * SS))
    items = [
        ((215, 30, 30), 'A. Au'),
        ((24, 24, 24), 'P. Kolb'),
        ((220, 24, 28), 'P. Niederhauser'),
        ((24, 72, 185), 'L. Dontje'),
    ]
    x_c = int(14 * SS)
    for col, nm in items:
        d.rectangle([x_c, int(9 * SS), x_c + int(22 * SS), int(25 * SS)], fill=(*col, 255))
        x_c += int(28 * SS)
        d.text((x_c, int(6 * SS)), nm, font=f, fill=(22, 24, 28, 255))
        bb = f.getbbox(nm)
        x_c += (bb[2] - bb[0]) + int(22 * SS)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


def _build_hood_swallows(w_mm=1000, h_mm=900):
    """Scattered light-grey graceful swallows for white upper hood (u=(x0+0.50)*1000, v=(1.80-z)*1000)."""
    SS = 2
    W, H = w_mm * SS, h_mm * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    col = (190, 192, 198, 255)
    for cx, cy, sc, ang in ((420, 260, 36, -85), (560, 330, 42, -98), (350, 420, 38, -76),
                            (640, 470, 34, -92), (490, 560, 44, -84), (270, 590, 36, -95),
                            (600, 660, 38, -80), (410, 740, 34, -90), (220, 760, 32, -88)):
        _swallow(d, cx, cy, sc, ang, col, ss=SS)
    return np.asarray(im.resize((w_mm, h_mm), Image.LANCZOS))


_LOEWE_CACHE = None


def _loewe_assets():
    global _LOEWE_CACHE
    if _LOEWE_CACHE is None:
        _LOEWE_CACHE = {
            'side_lion': loewe_seite(),
            'roof': loewe_dach(),
            'plate_door': _build_number_plate(340, 260),
            'plate_hood': _build_number_plate(255, 200),
            'hr_front': _build_hr_plate(390, 72),
            'hr_rear': _build_hr_plate(460, 104),
            'carlisle': _build_carlisle(540, 78),
            'carlisle_hood': _build_carlisle_hood(320, 132),
            'air_asset': _build_air_asset(345, 114),
            'rocker': _build_rocker_logos(560, 52),
            'falken_blue': _build_falken(360, 68, color=(12, 48, 168)),
            'falken_black': _build_falken(360, 68, color=(14, 15, 18)),
            'corner_orange': _build_corner_badges(200, 142, dark_text=False),
            'corner_white': _build_corner_badges(200, 142, dark_text=True),
            'nose_m': _build_nose_m(440, 300),
            'gt_badge': _build_gt_badge(136, 80),
            'drivers': _build_driver_strip(760, 34),
            'hood_sw': _build_hood_swallows(1000, 900),
            'welcome_dark': _build_text_rgba('WELCOME FUNDS', 25, ['C:/Windows/Fonts/arialbd.ttf'], (22, 18, 18, 255)),
            'staloc_w': _build_text_rgba('STALOC', 28, ['C:/Windows/Fonts/arialbi.ttf'], (244, 246, 250, 255)),
            'predictive': _build_text_rgba('Predictive', 30, ['C:/Windows/Fonts/ariali.ttf', 'C:/Windows/Fonts/arialbd.ttf'], (244, 246, 250, 255)),
            'lionspeed_hood': _build_lionspeed_hood(490, 132),
        }
    return _LOEWE_CACHE


def _paint_front_grille_black(c, pos, nrm, is_shroud=None):
    """Paint the entire Porsche 992 GT3 R lower front grille shroud (ISLAND_A arch + outer cheeks,
    ISLAND_B lower chin bar, ISLAND_C vertical divider struts) + recessed panel-gap shadow seam deep carbon black."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    x0 = x - 0.0055
    ax = np.abs(x0)
    nx, ny = nrm[:, 0], nrm[:, 1]

    if is_shroud is not None:
        shroud = is_shroud.astype(bool)
    else:
        y_arch = np.interp(ax, [0.0, 0.44, 0.46, 0.66, 0.72, 0.785], [0.354, 0.354, 0.374, 0.370, 0.335, 0.145])
        shroud = (z > 2.02) & (ax < 0.785) & (y <= y_arch)

    # Tiny recessed panel-gap shadow walls on MAIN_BUMP directly bordering ISLAND_A + bottom splitter fold
    groove_top = (z > 2.02) & (ax < 0.775) & (y > 0.345) & (y < 0.382) & (ny < -0.55)
    groove_side = (z > 2.00) & (ax > 0.70) & (ax < 0.795) & (y < 0.375) & (nx * np.sign(x0) < -0.25)
    chin_under = (z > 1.70) & (y < 0.148)
    seam_shadow = groove_top | groove_side | chin_under

    if np.any(shroud):
        # Authentic satin motorsport dry-carbon black with subtle 45° twill micro-weave (±2.5 LSB)
        sx, sy, sz = x0[shroud], y[shroud], z[shroud]
        tw = np.sin((sx + sy * 1.1 + sz * 0.4) * 520.0) * np.sin((sx - sy * 1.1 + sz * 0.3) * 520.0)
        base = np.array([8.0, 9.0, 12.0], dtype=np.float32)
        c[shroud] = np.clip(base + (tw * 2.5)[:, None], 4.0, 18.0)
    if np.any(seam_shadow):
        c[seam_shadow] = np.array([6.0, 7.0, 10.0], dtype=np.float32)

    return shroud | seam_shadow


def farbe_loewe(pos, nrm, part_id=None, is_shroud=None):
    """Authentic asymmetric Lionspeed GP #24 Porsche 992 GT3 R livery matching all 5 Carrera Hybrid photos (33137-33141):
    - LEFT (+X, driver): orange front fender (black FALKEN) + orange lower front door, white mid/rear door & rear haunch
      with JET BLACK lion head & flame-mane ribbons, jet-black lower rocker, orange tail wrap.
    - RIGHT (-X, passenger): white front fender (blue FALKEN) + white front/mid door, diagonal sweep into VIBRANT ORANGE-RED
      lower rocker, rear door, C-pillar, rear fender & rear bumper with CRISP WHITE lion head & flame-mane ribbons."""
    A = _loewe_assets()
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    x0 = x - 0.0055  # exact mesh centerline symmetry offset
    ax = np.abs(x0)
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

    c = np.empty((len(x), 3), dtype=np.float32)
    c[:] = GRAU

    # ---- 1. ASYMMETRIC ORANGE-RED / WHITE BASE LAYOUT (smooth anti-aliased transitions) ----
    # Front diagonal split: right front bumper/headlight (-X) WHITE, sweeps straight across hood through central black
    # hood vent (x0 ~ -0.15, z ~ 1.60) back to left A-pillar base (x0 ~ +0.52, z ~ 0.84)!
    sd_front_diag = z - (1.42 - 1.12 * x0)
    z_rock_front = 0.350
    left_fender_full = (x0 > 0.54) & (z > 0.755)
    left_door_orange = (x0 > 0.54) & (z > z_rock_front) & (z <= 0.765) & (y < 0.448)
    a_front = np.clip(sd_front_diag / 0.005 + 0.5, 0.0, 1.0)
    a_front = np.where((z < 0.755) & (x0 <= 0.54), 0.0, a_front)
    a_front = np.where((x0 < -0.54) & (z < 2.02), 0.0, a_front)
    a_front = np.where(left_fender_full | left_door_orange, 1.0, a_front)

    # Rear orange zone: ASYMMETRIC!
    # - LEFT (+X): white rear haunch stays white back to tail corner (z_rear_L), where orange rear bumper wraps cleanly
    z_rear_L = np.interp(y, [0.28, 0.50, 0.68, 0.78, 0.90, 1.06], [-1.95, -1.90, -1.78, -1.52, -1.24, -0.95])
    # - RIGHT (-X): ONE smooth continuous diagonal sweep from bottom sill (z=+0.35 behind WELCOME FUNDS) smoothly up
    #   cleanly behind AIR ASSET MANAGEMENT into Carlisle on upper door (z=-0.02 at y=0.78), covering the entire right
    #   rear door, C-pillar behind/under quarter window, rear fender haunch, rear wheel arch & rear bumper (33138 & 33137)!
    z_right_split = np.interp(
        y,
        [0.15, 0.29, 0.40, 0.52, 0.64, 0.78, 0.84, 0.92, 1.06],
        [0.350, 0.340, 0.140, -0.015, -0.070, -0.025, -0.480, -0.560, -0.780],
    )
    a_rear_L = np.clip((z_rear_L - z) / 0.005 + 0.5, 0.0, 1.0)
    a_rear_R = np.where(x0 < -0.45, np.clip((z_right_split - z) / 0.005 + 0.5, 0.0, 1.0), a_rear_L)
    # Keep white roof panel (ax < 0.51, y > 1.04, z > -0.93) and right front-window cantrail cleanly white!
    roof_keep = (y > 1.04) & (z > -0.93) & (ax < 0.51)
    a_rear_R = np.where(roof_keep, 0.0, a_rear_R)
    a_rear_L = np.where((y > 1.04) & (z > -0.93), 0.0, a_rear_L)

    a_rear = np.where(x0 < 0.0, a_rear_R, a_rear_L)
    a_orange = np.maximum(a_front, a_rear)
    _blend(c, ORANGE, a_orange)
    is_white = a_orange < 0.35

    # ---- 2. SCATTERED LIGHT-GREY SWALLOWS ON WHITE HOOD ----
    hood_top = is_white & (ny > 0.52) & (z > 0.84) & (z < 1.80) & (ax < 0.52)
    if np.any(hood_top):
        rgb_sw, a_sw = _sample_rgba(A['hood_sw'], (x0[hood_top] + 0.50) * 1000.0, (1.80 - z[hood_top]) * 1000.0)
        c[hood_top] = c[hood_top] * (1.0 - a_sw[:, None]) + rgb_sw * a_sw[:, None]

    # ---- 3. DEDICATED ROOF LION HEAD + SWEEPING MANE RAYS + LIFE CAPITAL GROUP + REMUS ----
    dach = (y > 1.06) & (ny > 0.48) & (ax < 0.555) & (z > -0.92) & (z < 0.34)
    if np.any(dach):
        roof_p = A['roof']
        H_r, W_r = roof_p.shape[:2]
        u_r = (0.34 - z[dach]) * 1000.0
        v_r = (x0[dach] + 0.56) * 1000.0
        ok = (u_r >= 0) & (u_r <= W_r - 1.001) & (v_r >= 0) & (v_r <= H_r - 1.001)
        if np.any(ok):
            uo, vo = u_r[ok], v_r[ok]
            ix0, iy0 = np.floor(uo).astype(np.int32), np.floor(vo).astype(np.int32)
            fx, fy = (uo - ix0).astype(np.float32)[:, None], (vo - iy0).astype(np.float32)[:, None]
            ix1, iy1 = np.minimum(ix0 + 1, W_r - 1), np.minimum(iy0 + 1, H_r - 1)
            rgb_r = ((roof_p[iy0, ix0].astype(np.float32) * (1.0 - fx) + roof_p[iy0, ix1].astype(np.float32) * fx) * (1.0 - fy)
                     + (roof_p[iy1, ix0].astype(np.float32) * (1.0 - fx) + roof_p[iy1, ix1].astype(np.float32) * fx) * fy)
            idx_d = np.flatnonzero(dach)[ok]
            c[idx_d] = rgb_r

    # ---- 4. ASYMMETRIC SIDE TRIBAL LION HEAD & SWEEPING FLAME-MANE RIBBONS (BOTH FLANKS, FACING +Z) ----
    # Arc-length Y wrapping over curved upper rear haunch shoulder prevents horizontal pancake stretch in top-down view!
    seite = (ax > 0.62) & (np.abs(nx) > 0.24)
    y_wrap = y + np.maximum(0.0, 0.88 - ax) * 0.42 * np.clip((y - 0.72) / 0.12, 0.0, 1.0)
    lion_base = (ax > 0.62) & (z >= -1.97) & (z <= 0.04) & (y >= 0.17) & (y <= 0.88) & (y_wrap <= 0.91)
    lion_L = lion_base & (x0 > 0.0) & ~((z < -1.52) & (y > 0.78) & (ax < 0.76))
    if np.any(lion_L):
        a_lion = _sample_alpha(A['side_lion'], (z[lion_L] + 1.98) * 1000.0, (0.92 - y_wrap[lion_L]) * 1000.0)
        c[lion_L] = c[lion_L] * (1.0 - a_lion[:, None]) + SCHWARZ * a_lion[:, None]
    lion_R = lion_base & (x0 < 0.0) & (a_orange > 0.45) & ~((z < -1.52) & (y > 0.78) & (ax < 0.76))
    if np.any(lion_R):
        a_lion = _sample_alpha(A['side_lion'], (z[lion_R] + 1.98) * 1000.0, (0.92 - y_wrap[lion_R]) * 1000.0)
        c[lion_R] = c[lion_R] * (1.0 - a_lion[:, None]) + GRAU * a_lion[:, None]

    # Recessed side air intake funnel interior stays JET BLACK on BOTH sides
    intake_funnel = (ax > 0.68) & (z >= -0.74) & (z <= -0.49) & (y >= 0.36) & (y <= 0.71) & (nz > 0.25)
    c[intake_funnel] = SCHWARZ

    # ---- 5. GLOSS BLACK SIDE MIRRORS, DOOR WINDOW FRAMES, B-PILLAR, A-PILLAR & ROOF SEALS ----
    # Note: rear quarter window louver is its own separate dark part — keep surrounding C-pillar cleanly painted!
    y_belt = np.interp(z, [-0.52, 0.35, 0.56, 0.62, 0.76], [0.815, 0.778, 0.770, 0.796, 0.805])
    if part_id is not None:
        is_door = (part_id == 0) | (part_id == 1)
        is_body = part_id == 2
        door_trim = is_door & ((y > y_belt) | ((z > 0.20) & (z < 0.58) & (y > 0.745) & (ax > 0.82)))
    else:
        is_body = np.ones(len(x), dtype=bool)
        door_trim = (z > -0.51) & (z < 0.58) & (y > y_belt) & (ax > 0.55)
    mirror_cap = (z > 0.20) & (z < 0.58) & (y > 0.745) & (y < 0.94) & (ax > 0.76)
    a_pillar = is_body & (z > 0.28) & (z < 0.94) & (y > 0.805) & (ax > 0.535) & (ax < 0.74)
    roof_seals = is_body & (ny > 0.55) & (ax < 0.48) & (((z >= 0.315) & (z <= 0.365) & (y > 1.11)) | ((z >= -0.94) & (z <= -0.905) & (y > 1.07)))
    b_pillar = is_body & (z > -0.56) & (z < -0.46) & (y > 0.825) & (y < 1.090) & (ax > 0.55)

    black_upper = door_trim | mirror_cap | a_pillar | roof_seals | b_pillar
    c[black_upper] = SCHWARZ

    # Tiny crisp white 'M' emblem on top of BOTH gloss-black mirror caps (33137.jpg & 33141.jpg)
    mirror_top = mirror_cap & (y > 0.865) & (ny > 0.35) & (ax > 0.85) & (ax < 0.97) & (z > 0.29) & (z < 0.42)
    if np.any(mirror_top):
        um = (ax[mirror_top] - 0.875) / 0.070 * 440.0
        vm = (0.395 - z[mirror_top]) / 0.055 * 300.0
        rgb_m, a_m = _sample_rgba(A['nose_m'], um, vm)
        c[mirror_top] = c[mirror_top] * (1.0 - a_m[:, None]) + np.array([244, 245, 248], dtype=np.float32) * a_m[:, None]

    # ---- 6. ASYMMETRIC LOWER DOOR ROCKER BAR ----
    # LEFT (+X): JET BLACK lower rocker bar (33139.jpg); RIGHT (-X): stays VIBRANT ORANGE-RED (33138.jpg)!
    rocker_zone = (ax > 0.72) & (y >= 0.165) & (y <= 0.296) & (z >= -0.62) & (z <= z_rock_front)
    rocker_left_black = rocker_zone & (x0 > 0.0)
    c[rocker_left_black] = SCHWARZ

    # ---- 7. EXACT 3D CARBON-BLACK FRONT LOWER GRILLE SHROUD (ARCH + CHEEKS + STRUTS + CHIN) & REAR APRON ----
    front_grille_bk = _paint_front_grille_black(c, pos, nrm, is_shroud=is_shroud)
    hood_duct = (z > 1.46) & (z < 1.86) & (ax < 0.23) & (y < 0.66) & (ny < 0.58)
    c[hood_duct] = SCHWARZ
    front_black = front_grille_bk | hood_duct

    # Rear lower bumper apron / exhaust fascia / side corner vents (smooth anti-aliased horizontal cut, 33140.jpg!)
    y_rear_apron = np.interp(ax, [0.0, 0.62, 0.70, 1.0], [0.484, 0.484, 0.500, 0.500])
    a_rear_bk = np.where(z < -1.74, np.clip((y_rear_apron - y) / 0.005 + 0.5, 0.0, 1.0), 0.0)
    _blend(c, SCHWARZ, a_rear_bk)
    rear_black = a_rear_bk > 0.4

    # ---- 8. CRISP AUTHENTIC LIONSPEED GP #24 DECALS (UN-MIRRORED ON BOTH SIDES!) ----
    def paste_side(plate, zc, yc, mask_extra=None, flip_right=True):
        H_p, W_p = plate.shape[:2]
        m = seite if mask_extra is None else (seite & mask_extra)
        if not np.any(m):
            return
        xm, ym, zm = x0[m], y[m], z[m]
        if flip_right:
            u = np.where(xm > 0.0, zc - zm, zm - zc) * 1000.0 + W_p * 0.5
        else:
            u = (zc - zm) * 1000.0 + W_p * 0.5
        v = (yc - ym) * 1000.0 + H_p * 0.5
        rgb, a = _sample_rgba(plate, u, v)
        nz_m = a > 1e-4
        if np.any(nz_m):
            idx = np.flatnonzero(m)[nz_m]
            an = a[nz_m, None]
            c[idx] = c[idx] * (1.0 - an) + rgb[nz_m] * an

    paste_side(A['plate_door'], 0.545, 0.562, (y > 0.42) & (y < 0.72) & (z > 0.34) & (z < 0.75))
    # WELCOME FUNDS in dark ink directly below #24 on BOTH sides (orange left, white right — 33139 & 33138!)
    paste_side(A['welcome_dark'], 0.535, 0.312, (y > 0.22) & (y < 0.40) & (z > 0.36) & (z < 0.72))
    paste_side(A['gt_badge'], 0.635, 0.735, (y > 0.68) & (y < 0.79) & (z > 0.53) & (z < 0.75) & ~black_upper)
    paste_side(A['carlisle'], -0.01, 0.725, (y > 0.67) & (y < 0.78) & (z > -0.35) & (z < 0.32) & ~black_upper)
    # AIR ASSET MANAGEMENT cleanly ahead of the lion head & right-side orange sweep
    paste_side(A['air_asset'], 0.165, 0.535, (y > 0.45) & (y < 0.63) & (z > -0.05) & (z < 0.37))
    # Crisp white rocker sponsor strip on BOTH sides (over black on left +X, over orange-red on right -X!)
    paste_side(A['rocker'], -0.02, 0.244, rocker_zone)

    # FALKEN along outer upper front wheel arch crest: BLACK on left orange (+X), DEEP ROYAL BLUE on right white (-X)!
    for side_sign, falk_key in ((1.0, 'falken_black'), (-1.0, 'falken_blue')):
        falk_m = (side_sign * x0 > 0.74) & (ax < 0.99) & (z > 0.98) & (z < 1.56) & (y > 0.64) & (y < 0.80) & (ny > 0.30)
        if np.any(falk_m):
            xm, ym, zm = x0[falk_m], y[falk_m], z[falk_m]
            plate = A[falk_key]
            H_p, W_p = plate.shape[:2]
            u = np.where(xm > 0.0, 1.27 - zm, zm - 1.27) * 1000.0 + W_p * 0.5
            s_arc = (0.768 - ym) * 0.65 + (np.abs(xm) - 0.862) * 0.75
            v = s_arc * 1000.0 + H_p * 0.5
            rgb, a = _sample_rgba(plate, u, v)
            nz_m = a > 1e-4
            if np.any(nz_m):
                idx = np.flatnonzero(falk_m)[nz_m]
                c[idx] = c[idx] * (1.0 - a[nz_m, None]) + rgb[nz_m] * a[nz_m, None]

    corner_m = (ax > 0.68) & (z > 1.72) & (z < 2.12) & (y > 0.24) & (y < 0.49) & ~front_black
    paste_side(A['corner_orange'], 1.89, 0.370, corner_m & (x0 > 0.0))
    paste_side(A['corner_white'], 1.89, 0.370, corner_m & (x0 < 0.0))

    cantrail = is_body & (ax > 0.52) & (ax < 0.64) & (y > 1.08) & (y < 1.16) & (z > -0.58) & (z < 0.28) & ~black_upper
    if np.any(cantrail):
        xm, ym, zm = x0[cantrail], y[cantrail], z[cantrail]
        H_p, W_p = A['drivers'].shape[:2]
        u = np.where(xm > 0.0, -0.15 - zm, zm + 0.15) * 1000.0 + W_p * 0.5
        v = (1.115 - ym) * 1000.0 + H_p * 0.5
        rgb, a = _sample_rgba(A['drivers'], u, v)
        nz_m = a > 1e-4
        if np.any(nz_m):
            idx = np.flatnonzero(cantrail)[nz_m]
            c[idx] = c[idx] * (1.0 - a[nz_m, None]) + rgb[nz_m] * a[nz_m, None]

    # ---- FRONT NOSE & HOOD GRAPHICS (33137.jpg & 33141.jpg) ----
    nose_m_mask = (ny > 0.20) & (z > 1.89) & (z < 2.22) & (ax < 0.24) & (y > 0.46) & ~hood_duct
    if np.any(nose_m_mask):
        rgb, a = _sample_rgba(A['nose_m'], (x0[nose_m_mask] + 0.22) * 1000.0, (z[nose_m_mask] - 1.91) * 1000.0)
        c[nose_m_mask] = c[nose_m_mask] * (1.0 - a[:, None]) + rgb * a[:, None]

    hr_f_mask = (z > 2.12) & (nz > 0.55) & (ax < 0.215) & (y > 0.356) & (y < 0.436) & ~front_black
    if np.any(hr_f_mask):
        H_p, W_p = A['hr_front'].shape[:2]
        rgb, a = _sample_rgba(A['hr_front'], x0[hr_f_mask] * 1000.0 + W_p * 0.5, (0.396 - y[hr_f_mask]) * 1000.0 + H_p * 0.5)
        c[hr_f_mask] = c[hr_f_mask] * (1.0 - a[:, None]) + rgb * a[:, None]

    for sx in (-0.44, 0.44):
        st_m = (z > 1.98) & (nz > 0.22) & (np.abs(x0 - sx) < 0.12) & (y > 0.405) & (y < 0.515) & ~front_black
        if np.any(st_m):
            H_p, W_p = A['staloc_w'].shape[:2]
            rgb, a = _sample_rgba(A['staloc_w'], (x0[st_m] - sx) * 1000.0 + W_p * 0.5, (0.458 - y[st_m]) * 1000.0 + H_p * 0.5)
            c[st_m] = c[st_m] * (1.0 - a[:, None]) + rgb * a[:, None]

    # Hood #24 RAVENOL/DEKRA plate cleanly outboard on smooth white right hood — ZERO fuel-cap overlap (33137 & 33141!)
    hood_24 = (ny > 0.45) & (x0 > -0.74) & (x0 < -0.34) & (z > 1.18) & (z < 1.58) & ~hood_duct
    if np.any(hood_24):
        H_p, W_p = A['plate_hood'].shape[:2]
        dx = (x0[hood_24] + 0.54) * 1000.0
        dz = (z[hood_24] - 1.38) * 1000.0
        ca, sa = np.cos(np.radians(-10.0)), np.sin(np.radians(-10.0))
        u = ca * dx - sa * dz + W_p * 0.5
        v = sa * dx + ca * dz + H_p * 0.5
        rgb, a = _sample_rgba(A['plate_hood'], u, v)
        c[hood_24] = c[hood_24] * (1.0 - a[:, None]) + rgb * a[:, None]

    # Crisp GT badge on white right hood directly ahead of #24 plate (clear of fuel filler cap!)
    hood_gt = (ny > 0.42) & (x0 > -0.58) & (x0 < -0.34) & (z > 1.56) & (z < 1.76) & is_white & ~hood_duct
    if np.any(hood_gt):
        H_p, W_p = A['gt_badge'].shape[:2]
        u = (x0[hood_gt] + 0.46) * 1000.0 + W_p * 0.5
        v = (z[hood_gt] - 1.66) * 1000.0 + H_p * 0.5
        rgb, a = _sample_rgba(A['gt_badge'], u, v)
        c[hood_gt] = c[hood_gt] * (1.0 - a[:, None]) + rgb * a[:, None]

    # Stacked 2-line Carlisle / MANAGEMENT on white center-rear hood right behind hood duct (33137 & 33141!)
    hood_carl = (ny > 0.52) & (z > 0.96) & (z < 1.32) & (x0 > -0.22) & (x0 < 0.22) & is_white
    if np.any(hood_carl):
        H_p, W_p = A['carlisle_hood'].shape[:2]
        u = (x0[hood_carl] - 0.00) * 1000.0 + W_p * 0.5
        v = (z[hood_carl] - 1.14) * 1000.0 + H_p * 0.5
        rgb, a = _sample_rgba(A['carlisle_hood'], u, v)
        c[hood_carl] = c[hood_carl] * (1.0 - a[:, None]) + rgb * a[:, None]

    # Crisp 2-line white-outlined LIONSPEED / GP on the ORANGE-RED side of the hood diagonal split (33137 & 33141!)
    hood_ls = (ny > 0.45) & (z > 0.90) & (z < 1.58) & (x0 > 0.00) & (x0 < 0.60) & (a_orange > 0.65) & ~hood_duct
    if np.any(hood_ls):
        H_p, W_p = A['lionspeed_hood'].shape[:2]
        dx = (x0[hood_ls] - 0.28) * 1000.0
        dz = (z[hood_ls] - 1.24) * 1000.0
        ca, sa = np.cos(np.radians(48.0)), np.sin(np.radians(48.0))
        u = ca * dx - sa * dz + W_p * 0.5
        v = sa * dx + ca * dz + H_p * 0.5
        rgb, a = _sample_rgba(A['lionspeed_hood'], u, v)
        c[hood_ls] = c[hood_ls] * (1.0 - a[:, None]) + rgb * a[:, None]

    # ---- REAR BUMPER GRAPHICS (33140.jpg!) ----
    hr_r_mask = (z < -2.02) & (nz < -0.35) & (ax < 0.26) & (y > 0.492) & (y < 0.615) & ~rear_black
    if np.any(hr_r_mask):
        H_p, W_p = A['hr_rear'].shape[:2]
        rgb, a = _sample_rgba(A['hr_rear'], -x0[hr_r_mask] * 1000.0 + W_p * 0.5, (0.554 - y[hr_r_mask]) * 1000.0 + H_p * 0.5)
        c[hr_r_mask] = c[hr_r_mask] * (1.0 - a[:, None]) + rgb * a[:, None]

    for sx in (-0.48, 0.48):
        pr_m = (z < -1.94) & (nz < -0.32) & (np.abs(x0 - sx) < 0.14) & (y > 0.51) & (y < 0.60) & ~rear_black
        if np.any(pr_m):
            H_p, W_p = A['predictive'].shape[:2]
            rgb, a = _sample_rgba(A['predictive'], -(x0[pr_m] - sx) * 1000.0 + W_p * 0.5, (0.555 - y[pr_m]) * 1000.0 + H_p * 0.5)
            c[pr_m] = c[pr_m] * (1.0 - a[:, None]) + rgb * a[:, None]

    return np.clip(np.round(c), 0, 255).astype(np.uint8)




# ---- v1.8.95: drei neue Lackierungen statt Rot / Silber, Blau / Silber und Weiss / Rot ----------------------------------
# BESTELLT mit Fotos: "Replace the liveries of the ford and porsche cars with these. look up pictures from behind if needed.
# for each livery, you can replace a solid color." und "Orange/grau sollte der Default beim Porsche sein." Nach den Fotos
# (#25 rot mit goldenem Drachen, gelb mit zwei schwarzen Streifen, #14 weiss / rot / schwarz), ohne Marken, Nummern,
# Namen und Sponsoren; der Drache ist eine eigene, abstrakte Zeichnung (drache_seite).
from mustang_livree import rauschen, schraffur, _glatt   # noqa: E402

# v1.8.105 BESTELLT: "der rote Porsche mit Drachen sollte etwas dunkelroter sein, goldene Felgen haben, und sehr glänzend sein
# (glänzender Lack)". Tiefrot statt Orangerot (vorher 188, 24, 28); goldene Felgen und Glanz siehe LIVREE_EXTRA.
ROT25 = np.array([142, 10, 20]); GOLD25 = np.array([222, 176, 82]); GOLD25_D = np.array([150, 108, 40])
GELB_P = np.array([250, 184, 18]); WEISS14 = np.array([238, 238, 236]); ROT14 = np.array([208, 24, 32])
SCHWARZ14 = np.array([22, 22, 26])


def drache_seite():
    """Eigener Drache im Profil, Kopf nach rechts (+z = vorn), 1 px = 1 mm, 2700 x 820 (0 = Gold, 255 = frei).
    Koerper als Umriss mit Schuppen, Stacheln auf dem Ruecken, Kopf mit Hoernern und Barteln, einige Wolkenschnoerkel."""
    W, H = 2700, 820
    im = Image.new('L', (W, H), 255); d = ImageDraw.Draw(im)
    # Mittellinie des Koerpers (u = (z + 1.9) * 1000, v = (1.07 - y) * 1000)
    lauf = _glatt([(70, 260), (350, 520), (720, 560), (980, 330), (1320, 260), (1640, 470), (1950, 520), (2260, 380)], 24, zu=False)
    t = np.linspace(0, 1, len(lauf))
    breite = 22 + 165 * np.clip(t * 3, 0, 1) ** 0.8 * (1 - 0.3 * t)
    tg = np.gradient(lauf, axis=0); nv = np.stack([-tg[:, 1], tg[:, 0]], 1); nv /= np.linalg.norm(nv, axis=1, keepdims=True) + 1e-9
    a = lauf + nv * breite[:, None] / 2; b = lauf - nv * breite[:, None] / 2
    koerper = Image.new('L', (W, H), 0)
    ImageDraw.Draw(koerper).polygon([tuple(q) for q in np.vstack([a, b[::-1]])], fill=255)
    K = np.asarray(koerper) > 128
    # Schuppen im Koerper: versetzte Halbkreisboegen.
    vv, uu = np.mgrid[0:H, 0:W]
    reihe = np.floor(vv / 34.0)
    du = np.mod(uu + 22 * np.mod(reihe, 2), 44) - 22
    dv = np.mod(vv, 34) - 4
    r = np.hypot(du, dv)
    schuppe = (np.abs(r - 20) < 3.6) & (dv > 0)
    # Koerper golden, die Schuppen als rote Boegen darin (vom Rand etwas Abstand).
    from PIL import ImageFilter
    innen = np.asarray(koerper.filter(ImageFilter.MinFilter(31))) > 128
    gold = K & ~(innen & schuppe)
    out = np.where(gold, 0, 255).astype(np.uint8)
    im = Image.fromarray(out); d = ImageDraw.Draw(im)
    # Stacheln auf dem Ruecken (Seite -nv, oben im Bild).
    for i in range(20, len(lauf) - 12, 7):
        p, n_ = lauf[i], -nv[i] if nv[i][1] < 0 else nv[i]
        if n_[1] > 0:
            n_ = -n_
        rand = p + n_ * breite[i] / 2
        tang = tg[i] / (np.linalg.norm(tg[i]) + 1e-9)
        spitze = rand + n_ * (40 + 0.35 * breite[i]) - tang * 30
        d.polygon([tuple(rand - tang * 22), tuple(spitze), tuple(rand + tang * 22)], fill=0)
    # Kopf am vorderen Ende: Schaedel, offenes Maul, Hoerner, Barteln, Auge.
    hx, hy = lauf[-1]
    kopf = _glatt([(hx - 56, hy - 98), (hx + 84, hy - 133), (hx + 238, hy - 84), (hx + 350, hy - 42), (hx + 378, hy),
                   (hx + 238, hy + 14), (hx + 350, hy + 56), (hx + 322, hy + 98), (hx + 154, hy + 84), (hx - 14, hy + 98)])
    d.polygon([tuple(q) for q in kopf], fill=0)
    d.ellipse([hx + 112, hy - 77, hx + 157, hy - 35], fill=255)
    for k in range(2):
        hp = _glatt([(hx + 28, hy - 112 + 20 * k), (hx - 112, hy - 224 + 25 * k), (hx - 308, hy - 245 + 30 * k), (hx - 462, hy - 196 + 35 * k)], 12, zu=False)
        d.line([tuple(q) for q in hp], fill=0, width=30 - 8 * k, joint='curve')
    for k in range(2):
        bp = _glatt([(hx + 357, hy + 7 + 40 * k), (hx + 462, hy + 84 + 40 * k), (hx + 532, hy + 224 + 30 * k), (hx + 462, hy + 322 + 20 * k)], 12, zu=False)
        d.line([tuple(q) for q in bp], fill=0, width=16, joint='curve')
    # Krallen: zwei dreizehige Fuesse unter dem Koerper.
    for i in (int(len(lauf) * 0.3), int(len(lauf) * 0.72)):
        p = lauf[i] + np.array([0, breite[i] / 2 + 10])
        for k in (-1, 0, 1):
            d.line([tuple(p), (p[0] + 60 * k + 30, p[1] + 90)], fill=0, width=16)
    # Wolkenschnoerkel um den Drachen.
    for (cx, cy, rr) in ((520, 120, 60), (1180, 640, 55), (1830, 150, 65), (2450, 650, 50)):
        for k in range(3):
            q = rr - 18 * k
            d.arc([cx - q, cy - q, cx + q, cy + q], 180 + 40 * k, 360 + 160 - 30 * k, fill=0, width=12)
    return np.asarray(im)


DRACHE = drache_seite()


def wolken_kachel():
    """Wolkenspiralen, 360 x 360 mm (0 = Linie)."""
    im = Image.new('L', (360, 360), 255); d = ImageDraw.Draw(im)
    for (cx, cy) in ((90, 90), (270, 250)):
        for k in range(3):
            q = 70 - 20 * k
            d.arc([cx - q, cy - q, cx + q, cy + q], 160 + 30 * k, 420 - 20 * k, fill=0, width=9)
    return np.asarray(im)


WOLKEN = wolken_kachel()


def farbe_drache(pos, nrm, is_shroud=None):
    """Dunkelrot mit goldenem Drachen ueber Tuer und hinterem Kotfluegel (beide Seiten, Kopf nach vorn), goldene
    Wolkenspiralen vorn auf der Haube und an den Ecken des Stossfaengers, goldene Linie unten an der Seite (Foto #25),
    sowie komplett schwarzem unteren Front-Kuehlergrill-Rahmen (v2.0.33)."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x); nx, ny = nrm[:, 0], nrm[:, 1]
    c = np.empty((len(x), 3), np.float32); c[:] = ROT25
    seite = (ax > 0.6) & (np.abs(nx) > 0.3)
    c[seite & abtasten(DRACHE, (z + 1.9) * 1000, (1.07 - y) * 1000)] = GOLD25
    vorn = ((z > 1.55) & (ny > 0.4) & (ax > 0.3)) | ((z > 1.95) & (ax > 0.45) & (y < 0.62))
    u = np.mod(z * 1000, 360); v = np.where(np.abs(ny) > 0.5, np.mod(x * 1000, 360), np.mod(y * 1000, 360))
    c[vorn & abtasten(WOLKEN, u, v)] = GOLD25_D
    c[seite & (z > -1.6) & (z < 1.0) & (np.abs(y - 0.31) < 0.008)] = GOLD25
    # Unterer Front-Kuehlergrill komplett in tiefschwarzem Carbon (Rahmen, Wangen, Streben, Unterlippe)
    _paint_front_grille_black(c, pos, nrm, is_shroud=is_shroud)
    return np.clip(np.round(c), 0, 255).astype(np.uint8)


def farbe_gelb(pos, nrm):
    """Gelb mit zwei schwarzen Laengsstreifen ueber Front, Fronthaube, Dach und Heckdeckel."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x); ny, nz = nrm[:, 1], nrm[:, 2]
    c = np.empty((len(x), 3), np.float32); c[:] = GELB_P
    oben = (ny > 0.35) & (y > 0.55) & (ax < 0.6)
    front = (z > 1.9) & (nz > 0.25) & (y > 0.2)
    streifen = (ax > 0.04) & (ax < 0.115)
    c[(oben | front) & streifen] = SCHWARZ14
    return c.astype(np.uint8)


def farbe_wrs(pos, nrm):
    """Weiss / Rot / Schwarz nach Foto #14: weiss, Dach und Mitte der Fronthaube schwarz; unten rot, die rote Flaeche
    steigt von der Front ueber die Tuer nach hinten an und nimmt den hinteren Kotfluegel ein, mit einer schwarzen Kante
    zum Weiss; rote untere Ecken an Front und Heck."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x); nx, ny = nrm[:, 0], nrm[:, 1]
    c = np.empty((len(x), 3), np.float32); c[:] = WEISS14
    # Grenze rot/weiss an der Seite: vorn 0,5 m, an der Tuer tief (0,36 m), nach hinten ansteigend bis 0,86 m.
    zz = np.clip(z, -2.3, 2.4)
    grenze = np.interp(zz, [-2.3, -1.7, -1.0, -0.2, 0.55, 1.0, 1.6, 2.4], [0.70, 0.84, 0.84, 0.58, 0.36, 0.40, 0.50, 0.46])
    unten = y < grenze
    seite = (ax > 0.55) & (np.abs(nx) > 0.25)
    rot = unten & (seite | (z > 1.9) | (z < -1.9))
    c[rot] = ROT14
    kante = (y >= grenze) & (y < grenze + 0.035) & (seite | (z > 1.9) | (z < -1.9))
    c[kante] = SCHWARZ14
    # Front: Mitte oberhalb der Lippe weiss lassen (wie auf dem Foto nur die Ecken rot).
    c[(z > 1.9) & (ax < 0.42) & (y > 0.3) & ~seite] = WEISS14
    # Schwarz: Dach und Mitte der Fronthaube (keilfoermig nach vorn).
    dach = (ny > 0.6) & (ax < 0.62) & (z > -1.2) & (z <= 0.75) & (y > 0.9)
    haube = (ny > 0.45) & (z > 0.75) & (z < 2.05) & (y > 0.55) & (ax < 0.36 - 0.08 * (z - 0.75))
    c[dach | haube] = SCHWARZ14
    return c.astype(np.uint8)


FARBEN.update({'drache': {'wagen': tuple(ROT25)}, 'gelb': {'wagen': tuple(GELB_P)}, 'wrs': {'wagen': tuple(WEISS14)}})
NEUE_ARTEN = {'drache': farbe_drache, 'gelb': farbe_gelb, 'wrs': farbe_wrs}
# v1.8.95: die Lackierungen des Porsche (id, Name, Datei); Orange / Grau ist die Vorgabe (VF_LIVREE_VORGABE).
LIVREEN = [('loewe', 'Orange / Grau', 'p992gt3r_livree_loewe.jpg'),
           ('drache', 'Rot / Gold', 'p992gt3r_livree_drache.jpg'),
           ('gelb', 'Gelb / Schwarz', 'p992gt3r_livree_gelb.jpg'),
           ('wrs', 'Weiß / Rot / Schwarz', 'p992gt3r_livree_wrs.jpg')]


# v1.8.105: Zusaetze je Lackierung in auto.json (list[]): glanz = Faktor fuer den Klarlack der Karosserie (1 = wie alle Autos;
# Quality: klar 0,5 * glanz, Ultra: staerkere Kunststoffspiegelung, vfModellZeichnen), radTex = { Basis-Textur eines Radteils:
# Textur je Lackierung } wie anbauTex, aber auch fuer die Performance-Fassung (die Felgentexturen sind einfarbig 4 x 4, die
# ueberlappenden UV-Flaechen von auto_perf spielen keine Rolle). Gold wie GOLD25, etwas satter fuer Metall.
FELGE_GOLD = (214, 166, 58)
FELGE_GOLD_DATEI = 'p992gt3r_felge_gold.jpg'
FELGEN = ['p992gt3r_ext_rim.jpg', 'p992gt3r_ext_rim_0.jpg', 'p992gt3r_ext_rim_1.jpg', 'p992gt3r_ext_rim_2.jpg']
LIVREE_EXTRA = {'drache': {'glanz': 1.8, 'radTex': {f: FELGE_GOLD_DATEI for f in FELGEN}}}


def farbe_fuer(pos, nrm, art, part_id=None, is_shroud=None):
    """pos, nrm: (k,3). Liefert (k,3) uint8.

    v1.7.10 GEMELDET zum ersten Entwurf: "nicht die ganze Oberseite silbern, beim schwarzen nur das Dach und der vordere
    Teil, der nach unten geht. Achte mehr auf Front und Heck." Deshalb drei Zonen laengs (z: +vorn):
      - Dach: zwischen Windschutzscheibe und Heckscheibe (z -1,15 .. 0,75), oben (Normale y > 0,72), |x| < 0,6;
      - Fronthaube: der abfallende Teil hinter der Windschutzscheibe (z 0,75 .. 1,45), |x| < 0,5, Normale y > 0,5;
        v1.7.10 GEMELDET: "Der vordere Teil der Motorhaube sollte nicht bunt sein und nicht hervorgehoben sein" - der
        erhabene Teil vor dem Kuehlerauslass (z ab 1,45) bleibt Wagenfarbe;
      - Heckdeckel unter dem Fluegel (z -2,0 .. -1,15, y > 0,78), alle Varianten. GEMELDET: "Hinten unter dem Spoiler
        sollte ein Teil farbig sein (also rot beim weissen zB)". Nicht der Stossfaenger.
    """
    if art == 'loewe':
        return farbe_loewe(pos, nrm, part_id=part_id, is_shroud=is_shroud)
    if art == 'drache':
        return farbe_drache(pos, nrm, is_shroud=is_shroud)
    if art in NEUE_ARTEN:
        return NEUE_ARTEN[art](pos, nrm)
    F = FARBEN[art]
    x, y, z, ny = pos[:, 0], pos[:, 1], pos[:, 2], nrm[:, 1]
    ax = np.abs(x)
    dach = (ny > 0.72) & (ax < 0.6) & (z > -1.15) & (z <= 0.75) & (y > 0.9)
    haube = (ny > 0.5) & (ax < 0.5) & (z > 0.75) & (z < 1.45) & (y > 0.6)
    heck = (ny > 0.45) & (ax < 0.55) & (z > -2.0) & (z <= -1.15) & (y > 0.78)
    silber = dach | haube | heck
    streifen = silber & ((ax > 0.055) & (ax < 0.095) if F['doppelt'] else (ax < 0.045))
    c = np.empty((len(x), 3), dtype=np.float32)
    c[:] = F['wagen']
    c[silber] = F.get('oben', SILBER)
    c[streifen] = F['streifen']
    return c.astype(np.uint8)


def _raster_bake(D, pids, size):
    """Fast vectorized UV->(pos, nrm, pid, shroud, valid) bake for a given resolution."""
    pos_map = np.zeros((size, size, 3), dtype=np.float32)
    nrm_map = np.zeros((size, size, 3), dtype=np.float32)
    pid_map = np.full((size, size), -1, dtype=np.int8)
    shroud_map = np.zeros((size, size), dtype=bool)
    valid = np.zeros((size, size), dtype=bool)

    uv = D[:, :, 6:8]
    # Exact 3 isolated front lower grille shroud UV islands (0 non-front tris, 0 UV overlap in auto & auto_perf):
    #   A: arched grille surround + curved outer cheeks (374 tris)
    #   B: lower horizontal chin bar across all 3 grilles (100 tris)
    #   C: two vertical grille divider struts (78 tris)
    tri_uv = uv.mean(axis=1)
    tri_z = D[:, :, 2].mean(axis=1)
    shroud_tri = (tri_z > 1.95) & (
        ((tri_uv[:, 0] > 0.315) & (tri_uv[:, 0] < 0.555) & (tri_uv[:, 1] > 0.493) & (tri_uv[:, 1] < 0.530))
        | ((tri_uv[:, 0] > 0.065) & (tri_uv[:, 0] < 0.258) & (tri_uv[:, 1] > 0.615) & (tri_uv[:, 1] < 0.648))
        | ((tri_uv[:, 0] > 0.004) & (tri_uv[:, 0] < 0.028) & (tri_uv[:, 1] > 0.410) & (tri_uv[:, 1] < 0.466))
    )
    px_all = uv[:, :, 0] * (size - 1)
    v_min = np.floor(uv[:, :, 1].min(axis=1, keepdims=True))
    py_all = (uv[:, :, 1] - v_min) * (size - 1)

    ax_, bx, cx = px_all[:, 0], px_all[:, 1], px_all[:, 2]
    ay, by, cy = py_all[:, 0], py_all[:, 1], py_all[:, 2]
    den_all = (by - cy) * (ax_ - cx) + (cx - bx) * (ay - cy)
    x0_all = np.maximum(0, np.floor(px_all.min(axis=1)).astype(np.int32) - 1)
    x1_all = np.minimum(size - 1, np.ceil(px_all.max(axis=1)).astype(np.int32) + 1)
    y0_all = np.maximum(0, np.floor(py_all.min(axis=1)).astype(np.int32) - 1)
    y1_all = np.minimum(size - 1, np.ceil(py_all.max(axis=1)).astype(np.int32) + 1)
    inv_den = np.where(np.abs(den_all) >= 1e-9, 1.0 / np.where(np.abs(den_all) >= 1e-9, den_all, 1.0), 0.0)
    rand_all = -0.6 / np.maximum(1.0, np.sqrt(np.abs(den_all)))

    p_tris = D[:, :, 0:3]
    n_tris = D[:, :, 3:6]

    for i in range(len(D)):
        inv_d = float(inv_den[i])
        if inv_d == 0.0:
            continue
        x0, x1 = int(x0_all[i]), int(x1_all[i])
        y0, y1 = int(y0_all[i]), int(y1_all[i])
        if x1 < x0 or y1 < y0:
            continue
        xs = np.arange(x0, x1 + 1, dtype=np.float32) + 0.5
        ys = np.arange(y0, y1 + 1, dtype=np.float32) + 0.5
        dx = xs[None, :] - float(cx[i])
        dy = ys[:, None] - float(cy[i])
        l1 = ((float(by[i]) - float(cy[i])) * dx + (float(cx[i]) - float(bx[i])) * dy) * inv_d
        l2 = ((float(cy[i]) - float(ay[i])) * dx + (float(ax_[i]) - float(cx[i])) * dy) * inv_d
        l3 = 1.0 - l1 - l2
        r = float(rand_all[i])
        inn = (l1 >= r) & (l2 >= r) & (l3 >= r)
        if not inn.any():
            continue
        iy, ix = np.nonzero(inn)
        w1 = l1[iy, ix][:, None]; w2 = l2[iy, ix][:, None]; w3 = l3[iy, ix][:, None]
        pt = p_tris[i]; nt = n_tris[i]
        gy = y0 + iy; gx = x0 + ix
        pos_map[gy, gx] = w1 * pt[0] + w2 * pt[1] + w3 * pt[2]
        nrm_map[gy, gx] = w1 * nt[0] + w2 * nt[1] + w3 * nt[2]
        pid_map[gy, gx] = pids[i] if pids is not None else 2
        if shroud_tri[i]:
            shroud_map[gy, gx] = True
        valid[gy, gx] = True

    if np.any(valid):
        nm = nrm_map[valid]
        nm /= np.linalg.norm(nm, axis=1, keepdims=True) + 1e-9
        nrm_map[valid] = nm
    return pos_map, nrm_map, pid_map, shroud_map, valid


def _dilate_edges(bild, valid, passes=2):
    """Extend UV island borders outward by a few pixels so mipmaps/bilinear filtering never bleed background."""
    v = valid.copy()
    for _ in range(passes):
        nv = v.copy()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            src_y = slice(max(0, -dy), bild.shape[0] - max(0, dy))
            src_x = slice(max(0, -dx), bild.shape[1] - max(0, dx))
            dst_y = slice(max(0, dy), bild.shape[0] - max(0, -dy))
            dst_x = slice(max(0, dx), bild.shape[1] - max(0, -dx))
            fill = (~nv[dst_y, dst_x]) & v[src_y, src_x]
            if np.any(fill):
                bild[dst_y, dst_x][fill] = bild[src_y, src_x][fill]
                nv[dst_y, dst_x][fill] = True
        v = nv
    return bild


def malen(D, art, pids=None, _bake_cache=None):
    size = N_LOEWE if art == 'loewe' else N
    if _bake_cache is not None and size in _bake_cache:
        pos_map, nrm_map, pid_map, shroud_map, valid = _bake_cache[size]
    else:
        pos_map, nrm_map, pid_map, shroud_map, valid = _raster_bake(D, pids, size)
        if _bake_cache is not None:
            _bake_cache[size] = (pos_map, nrm_map, pid_map, shroud_map, valid)
    bild = np.empty((size, size, 3), dtype=np.uint8)
    bild[:] = FARBEN[art]['wagen']
    if np.any(valid):
        bild[valid] = farbe_fuer(pos_map[valid], nrm_map[valid], art, part_id=pid_map[valid], is_shroud=shroud_map[valid])
        _dilate_edges(bild, valid, passes=14 if art == 'loewe' else (8 if art == 'drache' else 1))
    return Image.fromarray(bild, 'RGB')


def main():
    args = sys.argv[1:]
    no_json = '--no-json' in args
    nur = {a for a in args if not a.startswith('--')}
    meta, daten = lade('auto')
    if not no_json:
        if v_verschieben(meta, daten):
            open(os.path.join(ORDNER, 'auto.bin'), 'wb').write(daten)
            print('auto.bin: v der Karosserie nach 0..1 verschoben')
        if os.path.exists(os.path.join(ORDNER, 'auto_perf.json')):
            mp, dp = lade('auto_perf')
            if v_verschieben(mp, dp):
                open(os.path.join(ORDNER, 'auto_perf.bin'), 'wb').write(dp)
                print('auto_perf.bin: v der Karosserie nach 0..1 verschoben')
    D, pids = dreiecke(meta, daten, mit_teil=True)
    print(len(D), 'Dreiecke')
    bake_cache = {}
    # v1.8.95: Rot / Silber, Blau / Silber und Weiss / Rot ersetzt (FARBEN behaelt ihre Farben, sie werden nicht mehr gemalt).
    for art, datei in [('schwarz', 'p992gt3r_ext_carpaint_inst.jpg')] + [(a, f) for a, _, f in LIVREEN]:
        if nur and art not in nur:
            continue
        im = malen(D, art, pids=pids, _bake_cache=bake_cache)
        out_path = os.path.join(ORDNER, datei)
        if art == 'loewe':
            im.save(out_path, quality=93, subsampling=0, optimize=True)
        else:
            im.save(out_path, quality=90, optimize=True)
        print(art, '->', datei, im.size)
    if no_json:
        return
    # v1.7.13 GEMELDET: "There is always the black grounding underneath them" - eine Lackfarbe faerbte die schwarze
    # Grundlackierung um (Shader: Helligkeit des Texels mal Farbe), das Auto wurde dunkel. Mit Lackfarbe nimmt die App
    # deshalb diese neutrale helle Textur (einfarbig, Helligkeit ueber der Kappe des Shaders).
    Image.new('RGB', (8, 8), (205, 205, 205)).save(os.path.join(ORDNER, 'p992gt3r_livree_neutral.jpg'), quality=95)
    # v1.8.105: goldene Felge (einfarbig 4 x 4 wie die Original-Felgentexturen)
    if not nur or 'drache' in nur:
        Image.new('RGB', (4, 4), FELGE_GOLD).save(os.path.join(ORDNER, FELGE_GOLD_DATEI), quality=95)
        print('drache ->', FELGE_GOLD_DATEI)
    # v1.7.128: anbauTex (Texturen der Anbauteile je Lackierung: { Basis-Textur: Lackierungs-Textur }) schreibt tools/p992_anbau.py.
    # v1.8.95: anbauTex gab es nur fuer Blau / Silber (tools/p992_anbau.py); vorschau = Garagenbild je Lackierung
    # (tools/vorschau_bilder.py).
    # v1.8.105: anbauTex (tools/p992_anbau.py) aus dem alten Eintrag behalten, LIVREE_EXTRA dazu.
    alt = {e['id']: e for e in (meta.get('livree') or {}).get('list', [])}
    liste = []
    for i, (a, n, f) in enumerate(LIVREEN):
        e = {'id': a, 'name': n, 'tex': f, 'vorschau': 'vorschau.webp' if i == 0 else 'vorschau_' + a + '.webp'}
        if alt.get(a, {}).get('anbauTex'):
            e['anbauTex'] = alt[a]['anbauTex']
        e.update(LIVREE_EXTRA.get(a, {}))
        liste.append(e)
    meta['livree'] = {'paint': 'p992gt3r_ext_carpaint_inst.jpg', 'neutral': 'p992gt3r_livree_neutral.jpg', 'list': liste}
    json.dump(meta, open(os.path.join(ORDNER, 'auto.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    print('auto.json: livree eingetragen')


if __name__ == '__main__':
    main()
