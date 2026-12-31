#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.58: Nuerburgring Nordschleife 1-fps Data-Driven Track, Barriers, Terrain & Forest Overhaul.

Run with Blender's bundled Python:
  "C:/Program Files/Blender Foundation/Blender 5.3/5.3/python/bin/python.exe" -B tools/strecken/nordschleife_v2158_overhaul.py

Reads the complete 421-second 1-fps video audit (`audit_merged.json`, all 8 sectors of the real
Porsche 911 GT3 RS 6:56.4 lap) and transforms `img/strecken/nordschleife.json` idempotently from
its preserved v2.1.57 baseline backup:
  1. Targeted Elevation Audit Fix (C2-smooth Gaussian recovery of Schwedenkreuz crest & Fuchsroehre
     compression/climb to Adenauer Forst, updating both `pts[i][3]` and surrounding `gelaende.h`).
  2. Karussell & Kleines Karussell `bankSonder` refinement (both top-level & `echt.bankSonder`).
  3. All 129 audited Kerbs (`hoch`, `mittel`, `flach`, `rinne`) with strict zero-overlap occupancy.
  4. Crisp T13 pit lane markings, Doettinger Hoehe & Breidscheid TF dashed slip lines, Hohenrain GP
     merge markings, and weathered brand-free Eifel fan asphalt chalk graffiti at all 21 zones.
  5. Exact `echt.asphaltZonen` across all 20.7 km from all 62 audited asphalt tone zones.
  6. Complete 1-fps Guardrails (`leitplanke`, `leitplanke3`, `leitplanke4`, `leitplanke_rw`,
     `leitplanke_bw`, `leitplanke_bunt`), all 63 Catchfences (`zaun_ueber`, `zaun`), and all 30
     Concrete Walls & Tire Barriers (`beton`, `beton_graffiti`, `reifen`, `reifen_rw`) with
     custom heights/colors, loop-cut self-intersection removal, and pit/runoff clearance.
  7. Exact 1-fps Runoffs (`belag`) finely triangulated (`max_edge <= 14.0 * SC`) with organic tapers.
  8. Complete 1-fps Forest & Open-Meadow Rebuild (`baeume`) from all 141 `forest_clearings` with
     strict global spatial clearance against all 9,093 centerline points, runoffs, barriers & pit bay.
"""
import collections
import json
import math
import os
import shutil
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
NJ_PATH = os.path.join(REPO, 'img', 'strecken', 'nordschleife.json')
SCRATCH_DIR = (
    r'C:\Users\roese\.t3\userdata\providers\antigravity'
    r'\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32'
    r'\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\nord_ref'
)
AUDIT_PATH = os.path.join(SCRATCH_DIR, 'audit_merged.json')
BACKUP_PATH = os.path.join(SCRATCH_DIR, 'nordschleife_backup_v2157.json')

SC = 1.845
N_PTS = 9093


# =============================================================================
# 0. MATH, SPLINE, SPATIAL HASH & GEOMETRY UTILITIES
# =============================================================================
def gauss1d_wrap(arr, sigma):
    arr = np.asarray(arr, dtype=np.float64)
    if sigma <= 0.0:
        return arr.copy()
    r = max(1, int(math.ceil(sigma * 3.0)))
    x = np.arange(-r, r + 1, dtype=np.float64)
    k = np.exp(-0.5 * (x / sigma) ** 2)
    k /= k.sum()
    return np.convolve(np.concatenate([arr[-r:], arr, arr[:r]]), k, mode='valid')


def smoothstep(e0, e1, v):
    if e1 == e0:
        return 1.0 if v >= e1 else 0.0
    t = max(0.0, min(1.0, (v - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def remove_self_intersections(pts, max_look=55):
    """2D polyline loop-cut identical to vfGelKante: removes bow-ties on tight inner hairpins."""
    E = [[float(p[0]), float(p[1])] for p in pts]
    n = len(E)
    if n < 4:
        return E
    j = 0
    while j + 1 < n:
        ax, ay = E[j]
        bx, by = E[j + 1]
        rx, ry = bx - ax, by - ay
        found = False
        lim = min(n - 1, j + max_look)
        for k in range(j + 2, lim):
            cx, cy = E[k]
            dx, dy = E[k + 1]
            qx, qy = dx - cx, dy - cy
            den = rx * qy - ry * qx
            if abs(den) < 1e-9:
                continue
            cax, cay = cx - ax, cy - ay
            t = (cax * qy - cay * qx) / den
            u = (cax * ry - cay * rx) / den
            if 0.0 < t < 1.0 and 0.0 < u < 1.0:
                ix, iy = ax + rx * t, ay + ry * t
                for m in range(j + 1, k + 1):
                    E[m] = [ix, iy]
                j = k
                found = True
                break
        if not found:
            j += 1
    # Collapse consecutive near-duplicate vertices
    out = [E[0]]
    for p in E[1:]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= 0.15:
            out.append(p)
    if len(out) < 2 and len(E) >= 2:
        out = [E[0], E[-1]]
    return out


def subdivide_tris_max_edge(tri_flat, max_edge_u):
    if not tri_flat:
        return []
    t = np.asarray(tri_flat, dtype=np.float64).reshape(-1, 3, 2)
    out = []

    def rec(a, b, c, depth=0):
        e = max(
            math.hypot(b[0] - a[0], b[1] - a[1]),
            math.hypot(c[0] - b[0], c[1] - b[1]),
            math.hypot(a[0] - c[0], a[1] - c[1]),
        )
        if e <= max_edge_u or depth >= 3:
            out.extend([
                round(a[0], 1), round(a[1], 1),
                round(b[0], 1), round(b[1], 1),
                round(c[0], 1), round(c[1], 1),
            ])
            return
        ab = ((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5)
        bc = ((b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5)
        ca = ((c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5)
        rec(a, ab, ca, depth + 1)
        rec(ab, b, bc, depth + 1)
        rec(ca, bc, c, depth + 1)
        rec(ab, bc, ca, depth + 1)

    for q in t:
        rec(tuple(q[0]), tuple(q[1]), tuple(q[2]))
    return out


def build_track_ctx(nj):
    """Build spline kinematics, right normal nr (+1 = RIGHT, -1 = LEFT), and fast spatial hash."""
    C = np.array([[p[0], p[1]] for p in nj['pts']], dtype=np.float64)
    Z = np.array([p[3] if len(p) > 3 else 0.0 for p in nj['pts']], dtype=np.float64)
    Q = np.array(nj['quer'], dtype=np.float64)
    B = np.array(nj.get('buchtPkt') or [0.0] * len(C), dtype=np.float64)
    n = len(C)
    dp = np.roll(C, -1, axis=0) - np.roll(C, 1, axis=0)
    tg = dp / (np.linalg.norm(dp, axis=1, keepdims=True) + 1e-12)
    # Verified right normal: +nr (+1) = driver's RIGHT, -nr (-1) = driver's LEFT
    nr = np.c_[-tg[:, 1], tg[:, 0]]
    ds_u = np.hypot(*(np.roll(C, -1, axis=0) - C).T)
    ds_m = ds_u / SC
    th = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
    kap = gauss1d_wrap(np.gradient(th) / np.maximum(0.2, ds_m), 4.0)
    halb = float(nj['halb'])
    seite = 1 if (nj.get('boxSeite') or -1) < 0 else -1

    CELL = 40.0
    grid = {}
    for i in range(n):
        k = (int(math.floor(C[i, 0] / CELL)), int(math.floor(C[i, 1] / CELL)))
        grid.setdefault(k, []).append(i)
    buckets = {k: np.array(v, dtype=np.int32) for k, v in grid.items()}

    def nearest(x, z, search_r=3):
        cx, cz = int(math.floor(x / CELL)), int(math.floor(z / CELL))
        bd2, bi = 1e30, -1
        for ox in range(-search_r, search_r + 1):
            for oz in range(-search_r, search_r + 1):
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

    def nearest_batch(pts_xy, search_r=4):
        """Fast spatial-hash nearest centerline lookup for N query points."""
        pts_xy = np.asarray(pts_xy, dtype=np.float64)
        m = len(pts_xy)
        out_d = np.full(m, 1e9, dtype=np.float64)
        out_i = np.full(m, -1, dtype=np.int32)
        cx = np.floor(pts_xy[:, 0] / CELL).astype(np.int32)
        cz = np.floor(pts_xy[:, 1] / CELL).astype(np.int32)
        # Group query points by cell for vectorized bucket queries
        cell_q = {}
        for qi in range(m):
            cell_q.setdefault((int(cx[qi]), int(cz[qi])), []).append(qi)
        for (gx, gz), qlist in cell_q.items():
            cand = []
            for ox in range(-search_r, search_r + 1):
                for oz in range(-search_r, search_r + 1):
                    b = buckets.get((gx + ox, gz + oz))
                    if b is not None:
                        cand.append(b)
            if not cand:
                continue
            c_idx = np.concatenate(cand)
            P = C[c_idx]
            q_arr = np.array(qlist, dtype=np.int32)
            Q_xy = pts_xy[q_arr]
            dx = Q_xy[:, 0:1] - P[None, :, 0]
            dz = Q_xy[:, 1:2] - P[None, :, 1]
            d2 = dx * dx + dz * dz
            mi = np.argmin(d2, axis=1)
            out_d[q_arr] = np.sqrt(d2[np.arange(len(q_arr)), mi])
            out_i[q_arr] = c_idx[mi]
        return out_d, out_i

    return {
        'C': C, 'Z': Z, 'Q': Q, 'B': B, 'tg': tg, 'nr': nr,
        'ds_u': ds_u, 'ds_m': ds_m, 'kap': kap, 'n': n, 'halb': halb, 'seite': seite,
        'nearest': nearest, 'nearest_batch': nearest_batch,
    }


# =============================================================================
# 1. TARGETED ELEVATION AUDIT FIX (SCHWEDENKREUZ CREST & FUCHSROEHRE CLIMB)
# =============================================================================
def refine_elevation(nj, ctx):
    """Recover the EU-DEM 25th-percentile-shaved Schwedenkreuz crest & Fuchsroehre compression/climb.

    Both adjustments are infinitely smooth (C2 Gaussian kernels), preserve global max slope
    (<= 15.27%, modified zones stay within -11.1% .. +8.1%), and apply the matching smooth radial
    offset to nearby `gelaende.h` DEM grid cells so off-track hillsides move seamlessly with the road.
    """
    C = ctx['C']
    ds_m = ctx['ds_m']
    n = ctx['n']
    Z_old_m = np.array([p[3] for p in nj['pts']], dtype=np.float64) / SC
    idx = np.arange(n, dtype=np.float64)

    # 1) Schwedenkreuz (s066-s075, idx 1350..1570):
    #    Subtle dip at idx 1380 (-2.4 m, sig=42) -> blind crest peaking near idx 1475-1495 (+8.2 m at 1500, sig=48)
    dz_sk = (
        -2.4 * np.exp(-0.5 * ((idx - 1380.0) / 42.0) ** 2)
        + 8.2 * np.exp(-0.5 * ((idx - 1500.0) / 48.0) ** 2)
    )
    # 2) Fuchsroehre Compression & Uphill Climb to Adenauer Forst (s095-s106, idx 1940..2240):
    #    True compression trough at idx 2002 (-5.8 m, sig=36) -> steep +18m blind climb to idx 2152 (+9.2 m, sig=58)
    dz_fr = (
        -5.8 * np.exp(-0.5 * ((idx - 2002.0) / 36.0) ** 2)
        + 9.2 * np.exp(-0.5 * ((idx - 2152.0) / 58.0) ** 2)
    )
    dz_m = dz_sk + dz_fr
    Z_new_m = Z_old_m + dz_m

    grade_old = (np.roll(Z_old_m, -1) - Z_old_m) / np.maximum(0.1, ds_m) * 100.0
    grade_new = (np.roll(Z_new_m, -1) - Z_new_m) / np.maximum(0.1, ds_m) * 100.0
    assert abs(grade_new[1250:1650]).max() <= 13.5, f'Schwedenkreuz grade too steep: {abs(grade_new[1250:1650]).max():.2f}%'
    assert abs(grade_new[1850:2350]).max() <= 13.5, f'Fuchsroehre grade too steep: {abs(grade_new[1850:2350]).max():.2f}%'

    # Apply to pts[i][3] (world units)
    for i in range(n):
        nj['pts'][i][3] = round(float(Z_new_m[i] * SC), 3)

    # Smoothly update nearby gelaende['h'] DEM grid cells (only where |dz_m| > 0.05m)
    dem = nj['gelaende']
    nx, ny = int(dem['nx']), int(dem['ny'])
    x0, y0, d = float(dem['x0']), float(dem['y0']), float(dem['d'])
    Hdem = np.array(dem['h'], dtype=np.float64).reshape(ny, nx)
    gx, gy = np.meshgrid(x0 + np.arange(nx) * d, y0 + np.arange(ny) * d)
    Gxy = np.c_[gx.ravel(), gy.ravel()]
    # Nearest track index for each DEM node (only 3933 nodes -> fast!)
    act = np.where(np.abs(dz_m) > 0.04)[0]
    C_act = C[act]
    dz_act_u = dz_m[act] * SC
    # Compute distance of each DEM node to nearest active spline point
    dx = Gxy[:, 0:1] - C_act[None, :, 0]
    dz_xy = Gxy[:, 1:2] - C_act[None, :, 1]
    d2 = dx * dx + dz_xy * dz_xy
    mi = np.argmin(d2, axis=1)
    d_min_m = np.sqrt(d2[np.arange(len(Gxy)), mi]) / SC
    # Smooth radial Gaussian falloff over 185m so hillside terrain moves organically with the road
    w_dem = np.exp(-0.5 * (d_min_m / 185.0) ** 2)
    mask_dem = d_min_m < 520.0
    delta_dem_u = np.where(mask_dem, dz_act_u[mi] * w_dem, 0.0).reshape(ny, nx)
    Hdem_new = Hdem + delta_dem_u
    dem['h'] = [round(float(v), 2) for v in Hdem_new.ravel()]

    span_m = float(Z_new_m.max() - Z_new_m.min())
    nj.setdefault('echt', {})['hoeheSpanneM'] = round(span_m, 1)
    return {
        'grade_old_min': float(grade_old.min()), 'grade_old_max': float(grade_old.max()),
        'grade_new_min': float(grade_new.min()), 'grade_new_max': float(grade_new.max()),
        'sk_crest_m': float(Z_new_m[1460:1510].max()),
        'sk_dip_m': float(Z_new_m[1360:1410].min()),
        'fr_climb_m': float(Z_new_m[2120:2180].max() - Z_new_m[1980:2030].min()),
        'dem_cells_updated': int(mask_dem.sum()),
    }


# =============================================================================
# 2. CARACCIOLA-KARUSSELL ALIGNMENT HELPER
# =============================================================================
# Actual spline banked 180-deg Caracciola-Karussell hairpin is idx 5192..5259 (quer=+18 deg, -221 deg turn).
# Audit sector 5 linear 1fps interpolation stretched s248..s252 across 5211..5307; we align the bowl,
# inner gutter, inner Armco gap, outer fan wall, and exit features cleanly onto 5192..5259!
KAR_I0, KAR_I1 = 5192, 5259
MKAR_I0, MKAR_I1 = 7362, 7420


# =============================================================================
# 3. KERBS, TRACK MARKINGS & WEATHERED EIFEL FAN ASPHALT GRAFFITI
# =============================================================================
def build_kerbs_markings_graffiti(nj, ctx, audit):
    C, tg, nr, B, n, halb, seite = (
        ctx['C'], ctx['tg'], ctx['nr'], ctx['B'], ctx['n'], ctx['halb'], ctx['seite']
    )

    KERB_ROT = [0.74, 0.13, 0.12]
    KERB_WEISS = [0.88, 0.87, 0.83]
    RINNE_C1 = [0.44, 0.44, 0.42]
    RINNE_C2 = [0.38, 0.38, 0.36]
    BETON_C1 = [0.50, 0.49, 0.47]
    BETON_C2 = [0.43, 0.42, 0.40]

    # Strict per-(idx, side) occupancy prevents ANY two kerbs from ever overlapping or Z-fighting
    used = {-1: np.zeros(n, dtype=bool), 1: np.zeros(n, dtype=bool)}

    # Prepare audited kerbs with Caracciola-Karussell spline alignment & inter-sector gap fixes
    kerb_specs = []
    for k in audit['kerbs']:
        spec = dict(k)
        i0, i1, side = int(spec['idx0']), int(spec['idx1']), int(spec['side'])
        # Align Caracciola-Karussell inner concrete drainage gutter (5211..5307 -> 5192..5259)
        if side == -1 and spec.get('style') == 'rinne' and 5200 <= i0 <= 5225 and 5290 <= i1 <= 5320:
            spec['idx0'], spec['idx1'] = KAR_I0, KAR_I1
        # Align Post-Karussell exit right kink apex kerb (5328..5368 -> actual right kink 5266..5298)
        elif side == 1 and spec.get('style') == 'hoch' and 5320 <= i0 <= 5335 and 5355 <= i1 <= 5375:
            spec['idx0'], spec['idx1'] = 5266, 5298
        # Fix Adenauer Forst right apex kerb (s108): close S2/S3 inter-sector gap -> continuous 2208..2262 hoch 13cm
        elif side == 1 and 2205 <= i0 <= 2212 and 2212 <= i1 <= 2220:
            spec['idx0'], spec['idx1'] = 2208, 2262
            spec['style'], spec['height_cm'], spec['width_m'] = 'hoch', 13, 1.05
        elif side == 1 and 2230 <= i0 <= 2240 and 2250 <= i1 <= 2265:
            continue  # merged seamlessly into continuous 2208..2262 kerb above
        # Fix Post-Kleines-Karussell right kerb (s368): extend & upgrade to tall hoch 13cm across 7465..7515
        elif side == 1 and 7460 <= i0 <= 7472 and 7478 <= i1 <= 7490:
            spec['idx0'], spec['idx1'] = 7465, 7515
            spec['style'], spec['height_cm'], spec['width_m'] = 'hoch', 13, 1.05
        kerb_specs.append(spec)

    # Sort so higher-priority profiles win any single-index endpoint touch (hoch > mittel > flach > rinne)
    prio = {'hoch': 0, 'mittel': 1, 'flach': 2, 'rinne': 3}
    kerb_specs.sort(key=lambda x: (prio.get(x.get('style', 'mittel'), 2), int(x['idx0'])))

    mk = []
    kerb_stats = collections.Counter()

    for spec in kerb_specs:
        i0 = max(0, min(n - 1, int(spec['idx0'])))
        i1 = max(0, min(n - 1, int(spec['idx1'])))
        if i1 <= i0:
            continue
        side = 1 if int(spec['side']) >= 0 else -1
        style = str(spec.get('style') or 'mittel')
        if style not in ('hoch', 'mittel', 'flach', 'rinne'):
            style = 'mittel'
        color = str(spec.get('color') or 'rw')
        h_cm = float(spec.get('height_cm') or 8.0)
        w_m = max(0.65, min(1.35, float(spec.get('width_m') or 0.95)))
        w_u = w_m * SC

        if style == 'rinne':
            h_u = 0.045
            c1, c2 = RINNE_C1, RINNE_C2
            stripe_u = 2.20
        elif color == 'beton':
            # Concrete apron/curb without red-white paint
            if style == 'mittel':
                h_u = max(0.13, min(0.19, (h_cm / 100.0) * SC))
                c1, c2 = BETON_C1, BETON_C2
                stripe_u = 2.20
            else:
                style = 'rinne'
                h_u = 0.045
                c1, c2 = RINNE_C1, RINNE_C2
                stripe_u = 2.20
        else:
            c1, c2 = KERB_ROT, KERB_WEISS
            stripe_u = 1.85
            if style == 'hoch':
                h_u = max(0.20, min(0.28, (h_cm / 100.0) * SC))
            elif style == 'mittel':
                h_u = max(0.13, min(0.19, (h_cm / 100.0) * SC))
            else:
                h_u = max(0.055, min(0.095, (h_cm / 100.0) * SC))

        # Flush against white edge line: inner edge at halb + 0.16
        # On Caracciola-Karussell inner edge, engine draws a 0.65u drainage edge so flush at halb + 0.24
        if side == -1 and style == 'rinne' and i0 == KAR_I0 and i1 == KAR_I1:
            lat_u = halb + 0.22 + w_u * 0.5
        else:
            lat_u = halb + 0.16 + w_u * 0.5

        # Collect contiguous unclaimed sub-runs (zero-overlap guarantee; skip T13 right pit bay)
        runs = []
        cur = []
        for km in range(i0, i1 + 1):
            blocked = (side == seite and B[km] > 0.35) or used[side][km]
            if blocked:
                if len(cur) >= 3:
                    runs.append(cur)
                cur = []
            else:
                cur.append(km)
        if len(cur) >= 3:
            runs.append(cur)

        for run in runs:
            for km in run:
                used[side][km] = True
            step = 1 if len(run) < 14 else 2
            idxs = run[::step]
            if idxs[-1] != run[-1]:
                idxs.append(run[-1])
            raw_pts = [C[km] + nr[km] * (side * lat_u) for km in idxs]
            clean_pts = remove_self_intersections(raw_pts, max_look=25)
            if len(clean_pts) < 3:
                continue
            mk.append({
                'b': round(w_u, 2),
                'h': round(h_u, 3),
                'profil': style,
                'farbe': c1,
                'farbe2': c2,
                'streifen': stripe_u,
                'pts': [[round(p[0], 1), round(p[1], 1)] for p in clean_pts],
            })
            kerb_stats[style] += 1

    # ---- TRACK MARKINGS (T13 pit lane, TF dashed exits, Hohenrain GP merge) ----
    def line_pts(i0, i1, lat_fn, step=2):
        out_p = []
        span = (i1 - i0) % n
        for k in range(0, span + 1, step):
            km = (i0 + k) % n
            q = C[km] + nr[km] * lat_fn(km)
            out_p.append([round(float(q[0]), 1), round(float(q[1]), 1)])
        if span % step != 0:
            km = i1 % n
            q = C[km] + nr[km] * lat_fn(km)
            out_p.append([round(float(q[0]), 1), round(float(q[1]), 1)])
        return out_p

    pit_nz = np.where(B > 0.2)[0]
    ip0, ip1 = int(pit_nz[0]), int(pit_nz[-1])

    # T13 pit-entry & pit-exit solid white blend lines (right side +nr)
    mk.append({'b': 0.34, 'farbe': [0.94, 0.94, 0.91],
               'pts': line_pts(ip0 - 20, ip0 + 14, lambda k: +(halb + max(0.0, B[k] * 0.22) + 0.35), step=2)})
    mk.append({'b': 0.34, 'farbe': [0.94, 0.94, 0.91],
               'pts': line_pts(ip1 - 10, (ip1 + 26) % n, lambda k: +(halb + max(0.0, B[k] * 0.22) + 0.35), step=2)})
    # Dashed pit fast-lane / working-lane separator
    mk.append({'b': 0.26, 'farbe': [0.93, 0.93, 0.90], 'strich': [3.0, 2.6],
               'pts': line_pts(ip0 + 10, ip1 - 10, lambda k: +(halb + B[k] * 0.60), step=2)})
    # 8 crisp T13 pit-box stalls
    for bi, fidx in enumerate(np.linspace(ip0 + 14, ip1 - 14, 8)):
        ii = int(round(fidx)) % n
        lat_in, lat_out = +(halb + B[ii] * 0.62), +(halb + B[ii] - 0.55)
        p_c, t_v, n_v, hl = C[ii], tg[ii], nr[ii], 2.2 * SC
        pts_box = [
            p_c + n_v * lat_out - t_v * hl,
            p_c + n_v * lat_in - t_v * hl,
            p_c + n_v * lat_in + t_v * hl,
            p_c + n_v * lat_out + t_v * hl,
        ]
        mk.append({
            'b': 0.22,
            'farbe': [0.93, 0.93, 0.90] if (bi % 2 == 0) else [0.80, 0.14, 0.12],
            'pts': [[round(float(q[0]), 1), round(float(q[1]), 1)] for q in pts_box],
        })

    # Doettinger Hoehe Touristenfahrten exit/merge dashed line (idx 8371..8505, right side +1)
    mk.append({
        'b': 0.28, 'farbe': [0.90, 0.90, 0.87], 'strich': [4.2, 4.2],
        'pts': line_pts(8371, 8505, lambda k: +(halb + 0.14), step=3),
    })
    # Outer white edge of Doettinger Hoehe TF parallel slip lane
    mk.append({
        'b': 0.24, 'farbe': [0.86, 0.86, 0.83],
        'pts': line_pts(8376, 8500, lambda k: +(halb + 3.45 * SC * smoothstep(8376, 8392, k) * (1.0 - smoothstep(8484, 8500, k))), step=3),
    })

    # Breidscheid Touristenfahrten entry/exit dashed line (idx 3470..3515, right side +1)
    mk.append({
        'b': 0.26, 'farbe': [0.90, 0.90, 0.87], 'strich': [3.4, 3.4],
        'pts': line_pts(3470, 3515, lambda k: +(halb + 0.14), step=2),
    })

    # Hohenrain GP-circuit link dashed merge line (idx 9012..9034, left side -1)
    mk.append({
        'b': 0.28, 'farbe': [0.90, 0.90, 0.87], 'strich': [3.2, 3.0],
        'pts': line_pts(9012, 9034, lambda k: -(halb + 0.14), step=2),
    })

    # ---- FLAECHEN: T13 gore chevrons + Hohenrain GP merge chevron ----
    flaechen = []
    white_tris = []
    steg_pts = (nj.get('steg') or {}).get('pts') or []
    if len(steg_pts) >= 4:
        for pa, pb in ((np.array(steg_pts[0]), np.array(steg_pts[1])), (np.array(steg_pts[-1]), np.array(steg_pts[-2]))):
            d_v = pa - pb
            d_v /= (np.linalg.norm(d_v) + 1e-12)
            perp = np.array([-d_v[1], d_v[0]])
            tip = pa + d_v * (4.8 * SC)
            wL, wR = pa + perp * 1.15, pa - perp * 1.15
            white_tris.append([
                round(float(wL[0]), 1), round(float(wL[1]), 1),
                round(float(wR[0]), 1), round(float(wR[1]), 1),
                round(float(tip[0]), 1), round(float(tip[1]), 1),
            ])
    # Hohenrain GP-circuit white merge chevron triangle on left runoff (idx 9022)
    p_hr, t_hr, n_hr = C[9022], tg[9022], nr[9022]
    h_tip = p_hr - n_hr * (halb + 0.6) + t_hr * (7.5 * SC)
    h_a = p_hr - n_hr * (halb + 0.8) - t_hr * (4.0 * SC)
    h_b = p_hr - n_hr * (halb + 4.8 * SC) - t_hr * (4.0 * SC)
    white_tris.append([
        round(float(h_a[0]), 1), round(float(h_a[1]), 1),
        round(float(h_b[0]), 1), round(float(h_b[1]), 1),
        round(float(h_tip[0]), 1), round(float(h_tip[1]), 1),
    ])
    flaechen.append({'farbe': [0.91, 0.91, 0.88], 'dreiecke': white_tris})

    # ---- AUTHENTIC WEATHERED EIFEL FAN ASPHALT GRAFFITI (BRAND-FREE, ABSTRACT ONLY!) ----
    # Muted weathered chalk tones that blend organically into dark basalt asphalt (NO bright stickers!)
    CHALK_COLORS = [
        [0.52, 0.52, 0.50],  # faded chalk white (primary)
        [0.57, 0.57, 0.54],  # brighter chalk white accent
        [0.56, 0.53, 0.39],  # weathered yellow chalk
        [0.52, 0.40, 0.39],  # muted dusty red chalk
        [0.42, 0.48, 0.53],  # faded slate-blue chalk
    ]
    graf_tri_buckets = [[] for _ in CHALK_COLORS]
    rng = np.random.RandomState(21581)
    graf_strokes = 0
    graf_zones_done = 0

    def add_quad_tri(bucket_idx, p0, p1, p2, p3):
        b = graf_tri_buckets[bucket_idx]
        b.append([round(float(p0[0]), 1), round(float(p0[1]), 1),
                  round(float(p1[0]), 1), round(float(p1[1]), 1),
                  round(float(p2[0]), 1), round(float(p2[1]), 1)])
        b.append([round(float(p0[0]), 1), round(float(p0[1]), 1),
                  round(float(p2[0]), 1), round(float(p2[1]), 1),
                  round(float(p3[0]), 1), round(float(p3[1]), 1)])

    def paint_abstract_motif(center_i, lat_center, width_u, motif_kind, col_i):
        """Paint strictly abstract chalk motif (chevron / arrow / heart-arc / zigzag / band / ring)
        strictly inside asphalt (|lat| <= halb - 0.85)."""
        nonlocal graf_strokes
        ci = center_i % n
        pc, tv, nv = C[ci], tg[ci], nr[ci]
        max_lat = halb - 0.90

        def pt(s_off, q_off):
            qc = max(-max_lat, min(max_lat, lat_center + q_off))
            return pc + tv * s_off + nv * qc

        if motif_kind == 'band':
            # Transverse weathered chalk paint stripe/band across lane (iconic Karussell exit / Adenauer Forst)
            hw = width_u * 0.5
            ht = float(rng.uniform(0.35, 0.72))
            skew = float(rng.uniform(-0.8, 0.8))
            add_quad_tri(col_i, pt(-ht, -hw), pt(ht, -hw), pt(ht + skew, hw), pt(-ht + skew, hw))
        elif motif_kind == 'chevron':
            # Bold racing chevron / arrow pointing forward along track
            hw = width_u * 0.5
            L_c = float(rng.uniform(2.0, 3.6))
            pL, pT, pR = pt(-L_c * 0.5, -hw), pt(L_c * 0.5, 0.0), pt(-L_c * 0.5, hw)
            mk.append({
                'b': round(float(rng.uniform(0.24, 0.36)), 2),
                'farbe': CHALK_COLORS[col_i],
                'pts': [[round(float(q[0]), 1), round(float(q[1]), 1)] for q in (pL, pT, pR)],
            })
            graf_strokes += 1
        elif motif_kind == 'heart':
            # Abstract racing fan heart/loop silhouette (strictly geometric, zero letters)
            sc_h = min(width_u * 0.42, 2.2)
            pts_h = []
            for t_a in np.linspace(0.0, math.tau, 13):
                hx = 0.55 * (math.sin(t_a) ** 3) * sc_h * 1.4
                hy = (0.45 * math.cos(t_a) - 0.18 * math.cos(2 * t_a) - 0.08 * math.cos(3 * t_a)) * sc_h * 1.5
                pts_h.append(pt(hy, hx))
            mk.append({
                'b': round(float(rng.uniform(0.20, 0.28)), 2),
                'farbe': CHALK_COLORS[col_i],
                'pts': [[round(float(q[0]), 1), round(float(q[1]), 1)] for q in pts_h],
            })
            graf_strokes += 1
        elif motif_kind == 'ring':
            # Abstract chalk circle / oval (e.g. Eschbach s289/s295)
            rx = min(width_u * 0.45, 2.5)
            ry = float(rng.uniform(1.6, 2.8))
            pts_r = [pt(math.sin(a) * ry, math.cos(a) * rx) for a in np.linspace(0.0, math.tau, 11)]
            mk.append({
                'b': round(float(rng.uniform(0.22, 0.30)), 2),
                'farbe': CHALK_COLORS[col_i],
                'pts': [[round(float(q[0]), 1), round(float(q[1]), 1)] for q in pts_r],
            })
            graf_strokes += 1
        else:
            # Abstract jagged chalk blocks / streak cluster (evokes dense Nordschleife tarmac chalk without any words!)
            n_seg = int(rng.randint(3, 6))
            hw = width_u * 0.5
            pts_z = []
            for s_i in range(n_seg):
                frac = -1.0 + 2.0 * s_i / max(1, n_seg - 1)
                so = float(rng.uniform(-1.1, 1.1)) + (0.65 if s_i % 2 else -0.65)
                pts_z.append(pt(so, frac * hw))
            mk.append({
                'b': round(float(rng.uniform(0.24, 0.38)), 2),
                'farbe': CHALK_COLORS[col_i],
                'pts': [[round(float(q[0]), 1), round(float(q[1]), 1)] for q in pts_z],
            })
            graf_strokes += 1

    # Walk all audited graffiti zones
    for az in audit['asphalt_zones']:
        if not az.get('graffiti'):
            continue
        i0, i1 = int(az['idx0']), int(az['idx1'])
        # Extend Post-Karussell iconic full-width chalk graffiti right up to actual Karussell exit (5265)
        if 5300 <= i0 <= 5315:
            i0 = KAR_I1 + 6
        span = max(1, i1 - i0)
        desc = str(az.get('markings') or '').lower()
        is_heavy = any(w in desc for w in ('heavy', 'starker', 'grossflaechig', 'volle fahrbahnbreite', 'sehr grosse', 'ausgedehntes', 'dichtes', 'large'))
        n_motifs = min(9, max(3, int(round(span / (10.0 if is_heavy else 18.0)))))
        graf_zones_done += 1

        # Determine preferred lateral bias if note mentions left/right, otherwise spread across track
        is_s380_zone = (7770 <= i0 <= 7865)
        for mi in range(n_motifs):
            frac = (mi + 0.5 + rng.uniform(-0.22, 0.22)) / n_motifs
            ci = int(round(i0 + frac * span))
            # Never draw graffiti inside Caracciola-Karussell concrete bowl
            if KAR_I0 <= ci <= KAR_I1:
                continue
            if is_s380_zone:
                # Real s381 has only subtle faded vertical/diagonal chalk markings in the left lane (NO solid crossbar!)
                lat_c = float(rng.uniform(-halb * 0.52, -halb * 0.14))
                w_u = float(rng.uniform(1.8, 3.2))
                kind = 'chevron' if (mi % 2 == 0) else 'zigzag'
                col_i = 0
                paint_abstract_motif(ci, lat_c, w_u, kind, col_i)
                continue
            if is_heavy and mi % 2 == 0:
                lat_c = float(rng.uniform(-1.5, 1.5))
                w_u = float(rng.uniform(8.0, 13.5))
                kind = 'band' if (mi % 4 == 0) else ('zigzag' if (mi % 4 == 2) else 'chevron')
            else:
                lat_c = float(rng.uniform(-halb * 0.48, halb * 0.48))
                w_u = float(rng.uniform(3.2, 6.8))
                if 'herz' in desc and mi == 1:
                    kind = 'heart'
                elif ('kreis' in desc or 'oval' in desc) and mi % 3 == 1:
                    kind = 'ring'
                elif ('pfeil' in desc or 'zielflagge' in desc) and mi % 2 == 0:
                    kind = 'chevron'
                else:
                    kind = ('band', 'zigzag', 'chevron', 'heart', 'ring')[int(rng.choice([0, 0, 1, 1, 2, 3, 4]))]

            # Authentic color mix: mostly faded chalk white, occasional muted yellow/red/blue
            if 'gelb' in desc and mi % 3 == 1:
                col_i = 2
            else:
                col_i = int(rng.choice([0, 0, 0, 1, 1, 2, 3, 4]))
            paint_abstract_motif(ci, lat_c, w_u, kind, col_i)

    graf_tri_total = 0
    for col_i, tris in enumerate(graf_tri_buckets):
        if tris:
            flaechen.append({'farbe': CHALK_COLORS[col_i], 'dreiecke': tris})
            graf_tri_total += len(tris)

    return mk, flaechen, {
        'kerb_total': sum(kerb_stats.values()),
        'kerb_by_style': dict(kerb_stats),
        'non_kerb_markierungen': len(mk) - sum(kerb_stats.values()),
        'graffiti_zones': graf_zones_done,
        'graffiti_strokes': graf_strokes,
        'graffiti_tris': graf_tri_total,
    }


# =============================================================================
# 4. ASPHALT TONE ZONES (nj['echt']['asphaltZonen'])
# =============================================================================
def build_asphalt_zones(audit, n=N_PTS):
    tone_map = {
        'dark_fresh': 0,
        'medium': 1,
        'patched': 2,
        'light_weathered': 3,
    }
    raw = []
    for az in audit['asphalt_zones']:
        tname = az.get('tone')
        if tname == 'concrete_bowl' or tname not in tone_map:
            continue
        i0 = max(0, min(n - 1, int(az['idx0'])))
        i1 = max(0, min(n - 1, int(az['idx1'])))
        if i1 < i0:
            continue
        # Ensure concrete bowl spans don't get overridden by adjacent asphalt zone
        raw.append([i0, i1, tone_map[tname]])
    raw.sort(key=lambda x: x[0])

    # Bridge tiny inter-sector gaps (10..26 indices) smoothly so there are zero unzoned patches
    bridged = []
    for z in raw:
        if not bridged:
            bridged.append(list(z))
            continue
        prev = bridged[-1]
        if z[0] > prev[1] + 1 and (z[0] - prev[1]) <= 40:
            # Do not bridge across Caracciola-Karussell or Kleines Karussell bowls
            if not (prev[1] <= KAR_I0 and z[0] >= KAR_I1) and not (prev[1] <= MKAR_I0 and z[0] >= MKAR_I1):
                prev[1] = z[0] - 1
        if z[2] == prev[2] and z[0] <= prev[1] + 1:
            prev[1] = max(prev[1], z[1])
        else:
            if z[0] <= prev[1]:
                z[0] = prev[1] + 1
            if z[0] <= z[1]:
                bridged.append(list(z))
    return bridged


# =============================================================================
# 5. EXACT 1-FPS RUNOFFS (belag)
# =============================================================================
def build_runoffs(nj, ctx, audit):
    C, nr, n, halb = ctx['C'], ctx['nr'], ctx['n'], ctx['halb']

    # Track per-index runoff width per side so Armco & Trees automatically clear every runoff!
    runoff_w_m = {-1: np.zeros(n, dtype=np.float64), 1: np.zeros(n, dtype=np.float64)}
    runoff_tris_all = []  # for global tree-inside-runoff check

    # 1) Preserve distant clean satellite/OSM GP-circuit & TF paddock polygons (dist > 22m from track)
    #    Keep at least 2 entries with quelle='satellit' for v1.8.275 selftest compatibility!
    kept_sat_kies = []
    kept_sat_asph = []
    kept_osm_kies = []

    for bel in nj.get('belag') or []:
        art = bel.get('art')
        quelle = bel.get('quelle')
        tris = np.asarray(bel.get('tri') or [], dtype=np.float64).reshape(-1, 3, 2)
        if not len(tris):
            continue
        cens = tris.mean(axis=1)
        dists, bis = ctx['nearest_batch'](cens, search_r=4)
        for ti in range(len(tris)):
            bi = int(bis[ti])
            d_m = dists[ti] / SC
            # Replace near-track old Aremberg (1590..1710), Bruennchen (6270..6400), Pflanzgarten (6630..6735)
            # with our exact audited high-res tapered ribbons; preserve distant GP circuit & TF paddock!
            is_replaced_gravel = (
                art == 'kies' and d_m < 24.0 and (
                    (1585 <= bi <= 1715) or (6270 <= bi <= 6405) or (6630 <= bi <= 6735)
                )
            )
            if is_replaced_gravel:
                continue
            flat = [round(float(v), 1) for v in tris[ti].ravel()]
            if quelle == 'satellit' and art == 'kies':
                kept_sat_kies.extend(flat)
            elif quelle == 'satellit' and art == 'asphalt':
                kept_sat_asph.extend(flat)
            elif art == 'kies':
                kept_osm_kies.extend(flat)

    # 2) Build finely triangulated, organically tapered ribbons for ALL audited runoffs
    new_by_art = {'kies': [], 'asphalt': [], 'beton': []}
    runoff_specs = list(audit['runoffs'])
    runoff_count = 0

    for rf in runoff_specs:
        i0 = max(0, min(n - 1, int(rf['idx0'])))
        i1 = max(0, min(n - 1, int(rf['idx1'])))
        if i1 <= i0:
            continue
        side = 1 if int(rf['side']) >= 0 else -1
        art = str(rf.get('art') or 'asphalt')
        if art not in new_by_art:
            art = 'asphalt'
        w_m = float(rf.get('width_m') or 2.5)
        note = str(rf.get('note') or '').lower()

        # Skip the two Caracciola-Karussell notes describing the 10m road's own asphalt bands
        # (already rendered natively by bankSonder concrete/asphalt split!)
        if 'caracciola-karussell' in note and 5190 <= i0 <= 5230:
            continue
        # Skip T13 pit bay (idx 0..10 right) — already covered by T13 pit lane geometry
        if i0 <= 2 and i1 <= 15 and side == 1 and w_m >= 6.0:
            runoff_w_m[side][i0:i1 + 1] = np.maximum(runoff_w_m[side][i0:i1 + 1], w_m)
            continue

        # Refine Pflanzgarten 1 gravel to full audited 10m width (6640..6725) & Aremberg to 15.5m (1596..1672)
        if art == 'kies' and side == -1 and 6640 <= i0 <= 6670 and 6710 <= i1 <= 6735:
            i0, i1, w_m = 6640, 6725, 9.6
        elif art == 'kies' and side == -1 and 1590 <= i0 <= 1610 and 1660 <= i1 <= 1680:
            w_m = 15.5

        span = i1 - i0
        step = 2 if span < 50 else 3
        idxs = list(range(i0, i1 + 1, step))
        if idxs[-1] != i1:
            idxs.append(i1)
        if len(idxs) < 2:
            continue

        # Number of radial bands across wide runoffs so triangles conform smoothly to Eifel slopes
        n_rad = max(1, min(4, int(math.ceil(w_m / 4.2))))
        taper_frac = 0.22 if w_m >= 6.0 else 0.14

        rings = [[] for _ in range(n_rad + 1)]
        for km in idxs:
            u = (km - i0) / float(max(1, span))
            env = smoothstep(0.0, taper_frac, u) * (1.0 - smoothstep(1.0 - taper_frac, 1.0, u))
            eff_w_m = max(1.1, w_m * (0.18 + 0.82 * env))
            runoff_w_m[side][km] = max(runoff_w_m[side][km], eff_w_m)
            lat_in = halb + 1.8
            lat_out = lat_in + eff_w_m * SC
            for rb in range(n_rad + 1):
                f = rb / float(n_rad)
                q = C[km] + nr[km] * (side * (lat_in + (lat_out - lat_in) * f))
                rings[rb].append(q)

        # Fill runoff_w_m smoothly for intermediate indices
        for km in range(i0, i1 + 1):
            u = (km - i0) / float(max(1, span))
            env = smoothstep(0.0, taper_frac, u) * (1.0 - smoothstep(1.0 - taper_frac, 1.0, u))
            runoff_w_m[side][km] = max(runoff_w_m[side][km], w_m * (0.18 + 0.82 * env))

        # Apply loop-cut to each radial ring to guarantee zero bow-ties on tight corners
        for rb in range(n_rad + 1):
            if len(rings[rb]) >= 4:
                # Only loop-cut if vertices don't shrink count (so quad grid stays 1-to-1)
                raw = rings[rb]
                E = [[float(p[0]), float(p[1])] for p in raw]
                m_e = len(E)
                j = 0
                while j + 1 < m_e:
                    ax, ay = E[j]
                    bx, by = E[j + 1]
                    rx, ry = bx - ax, by - ay
                    hit = False
                    for k_e in range(j + 2, min(m_e - 1, j + 25)):
                        cx, cy = E[k_e]
                        dx, dy = E[k_e + 1]
                        qx, qy = dx - cx, dy - cy
                        den = rx * qy - ry * qx
                        if abs(den) < 1e-9:
                            continue
                        t = ((cx - ax) * qy - (cy - ay) * qx) / den
                        u_ = ((cx - ax) * ry - (cy - ay) * rx) / den
                        if 0.0 < t < 1.0 and 0.0 < u_ < 1.0:
                            ix, iy = ax + rx * t, ay + ry * t
                            for mm in range(j + 1, k_e + 1):
                                E[mm] = [ix, iy]
                            j = k_e
                            hit = True
                            break
                    if not hit:
                        j += 1
                rings[rb] = E

        # Emit clean quad-pair triangles
        tri_buf = new_by_art[art]
        for rb in range(n_rad):
            R0, R1 = rings[rb], rings[rb + 1]
            for j in range(len(R0) - 1):
                a, b, c, d = R0[j], R0[j + 1], R1[j + 1], R1[j]
                # Skip degenerate collapsed triangles
                if abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 0.25:
                    tri_buf.extend([a[0], a[1], b[0], b[1], c[0], c[1]])
                if abs((c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0])) > 0.25:
                    tri_buf.extend([a[0], a[1], c[0], c[1], d[0], d[1]])
        runoff_count += 1

    # Subdivide ALL runoff triangles cleanly to max_edge <= 14.0 * SC for silky Eifel slope conformance
    max_e = 14.0 * SC
    belag_out = []
    # 1) Combined audited + kept OSM gravel ('kies')
    kies_main = subdivide_tris_max_edge(kept_osm_kies + new_by_art['kies'], max_e)
    if kies_main:
        belag_out.append({'art': 'kies', 'tri': kies_main})
    # 2) Preserved satellite gravel ('quelle': 'satellit' — required by v1.8.275 selftest!)
    kies_sat = subdivide_tris_max_edge(kept_sat_kies, max_e)
    if kies_sat:
        belag_out.append({'art': 'kies', 'quelle': 'satellit', 'tri': kies_sat})
    # 3) Combined satellite + audited asphalt runoffs ('quelle': 'satellit')
    asph_sat = subdivide_tris_max_edge(kept_sat_asph + new_by_art['asphalt'], max_e)
    if asph_sat:
        belag_out.append({'art': 'asphalt', 'quelle': 'satellit', 'tri': asph_sat})
    if new_by_art['beton']:
        belag_out.append({'art': 'beton', 'tri': subdivide_tris_max_edge(new_by_art['beton'], max_e)})

    for b in belag_out:
        arr = np.asarray(b['tri'], dtype=np.float64).reshape(-1, 3, 2)
        runoff_tris_all.append(arr)
    all_tris_np = np.vstack(runoff_tris_all) if runoff_tris_all else np.zeros((0, 3, 2), dtype=np.float64)

    return belag_out, runoff_w_m, all_tris_np, {
        'audited_runoffs_added': runoff_count,
        'belag_groups': len(belag_out),
        'total_tris': int(len(all_tris_np)),
        'kies_tris': int((len(kies_main) + len(kies_sat)) // 6),
        'asphalt_tris': int(len(asph_sat) // 6),
    }


# =============================================================================
# 6. EXACT 1-FPS GUARDRAILS, CATCHFENCES, CONCRETE WALLS & TIRE BARRIERS (mauern)
# =============================================================================
def build_mauern(nj, ctx, audit, runoff_w_m):
    C, nr, B, kap, n, halb, seite = (
        ctx['C'], ctx['nr'], ctx['B'], ctx['kap'], ctx['n'], ctx['halb'], ctx['seite']
    )

    # ---- A. Per-index, per-side Armco profile (tiers, color, dist_m) ----
    tiers = {-1: np.full(n, 3, dtype=np.int32), 1: np.full(n, 3, dtype=np.int32)}
    color = {-1: np.full(n, 'galv', dtype=object), 1: np.full(n, 'galv', dtype=object)}
    dist_m = {-1: np.full(n, 2.5, dtype=np.float64), 1: np.full(n, 2.5, dtype=np.float64)}

    # 1) Initialize from sector defaults (bridging ~18-idx inter-sector gaps seamlessly)
    sec_list = sorted(audit['sectors'], key=lambda s: int(s['idx_range'][0]))
    for si, sec in enumerate(sec_list):
        i0 = int(sec['idx_range'][0])
        i1 = int(sec['idx_range'][1])
        # Bridge up to next sector start
        if si + 1 < len(sec_list):
            i1 = int(sec_list[si + 1]['idx_range'][0]) - 1
        else:
            i1 = n - 1
        if si == 0:
            i0 = 0
        ad = audit['armco_defaults'][str(sec['sector'])]
        tiers[-1][i0:i1 + 1] = int(ad['left_tiers'])
        tiers[1][i0:i1 + 1] = int(ad['right_tiers'])
        dist_m[-1][i0:i1 + 1] = float(ad['left_dist_m'])
        dist_m[1][i0:i1 + 1] = float(ad['right_dist_m'])

    # 2) Apply all 106 audited armco_overrides (with exact Caracciola-Karussell spline alignment
    #    and strict video-verified RW/galv color rules: ZERO leitplanke_bw, RW only where real video has RW!)
    def is_verified_rw(side_v, a0, a1):
        """Strict allow-list of video-verified red-white painted Armco sections on Nordschleife."""
        # 1. Sabine-Schmitz outside right (s006-s008, starting after s005 pit lane at idx 19..40)
        if side_v == 1 and a0 <= 25 and a1 >= 30 and a0 >= 10:
            return True
        # 2. Schwedenkreuz / Aremberg outside right (s073-s077, idx 1520..1592)
        if side_v == 1 and 1510 <= a0 <= 1530 and 1580 <= a1 <= 1605:
            return True
        # 3. Kallenhard outside left (s131-s137, idx 2725..2802)
        if side_v == -1 and 2715 <= a0 <= 2735 and 2790 <= a1 <= 2815:
            return True
        # 4. Bergwerk outer left (s190-s191, idx 3822..3846)
        if side_v == -1 and 3815 <= a0 <= 3830 and 3840 <= a1 <= 3855:
            return True
        # 5. Klostertal inner right (s238, idx 5028..5058)
        if side_v == 1 and 5020 <= a0 <= 5038 and 5050 <= a1 <= 5068:
            return True
        # 6. Hohenrain emergency access cut-through left (s413, idx 8880..8892)
        if side_v == -1 and 8870 <= a0 <= 8888 and 8886 <= a1 <= 8900:
            return True
        return False

    for ov in audit['armco_overrides']:
        i0 = max(0, min(n - 1, int(ov['idx0'])))
        i1 = max(0, min(n - 1, int(ov['idx1'])))
        side = 1 if int(ov['side']) >= 0 else -1
        t_val = int(ov['tiers'])
        c_val = str(ov.get('color') or 'galv')
        d_val = float(ov.get('dist_m') or 2.5)
        note = str(ov.get('note') or '').lower()

        # Caracciola-Karussell exact spline alignment (5192..5259)
        if side == -1 and t_val == 0 and 5200 <= i0 <= 5225 and 5285 <= i1 <= 5310:
            i0, i1 = KAR_I0, KAR_I1
        elif side == -1 and t_val == 4 and 5295 <= i0 <= 5315 and 5450 <= i1 <= 5485:
            i0 = KAR_I1 + 1
        elif side == 1 and 5050 <= i0 <= 5075 and 5195 <= i1 <= 5220:
            i1 = KAR_I0 - 1
        elif side == 1 and 5200 <= i0 <= 5220 and 5235 <= i1 <= 5255:
            i0, i1 = KAR_I0, 5218
            c_val = 'galv'  # Clean 4-tier galvanized into Karussell outer fan wall
        elif side == 1 and 5240 <= i0 <= 5255 and 5265 <= i1 <= 5280:
            i0, i1 = 5219, 5248
            c_val = 'bunt'  # Iconic Karussell outer colorful fan wall!
        elif side == 1 and 5268 <= i0 <= 5285 and 5305 <= i1 <= 5325:
            i0, i1 = 5249, 5280

        if 'bunt bemalte' in note or 'fan-leitplanken' in note:
            c_val = 'bunt'
        elif c_val == 'bw':
            # Real Nordschleife has ZERO blue-white striped Armco (s306 Bruennchen etc. is weathered galvanized!)
            c_val = 'galv'
        elif c_val == 'rw':
            if not is_verified_rw(side, i0, i1):
                c_val = 'galv'

        tiers[side][i0:i1 + 1] = t_val
        color[side][i0:i1 + 1] = c_val
        if t_val > 0:
            dist_m[side][i0:i1 + 1] = max(1.4, d_val)

    # 3) Explicit authentic gaps & T13 s005 right pit-divider Armco:
    #    - At s005 (idx 0..18) right side: low 3-tier galvanized Armco separating track from T13 pit bay & E-Unit SUV!
    tiers[1][0:19] = 3
    color[1][0:19] = 'galv'
    dist_m[1][0:19] = 1.6
    #    - Hohenrain GP-circuit wide asphalt link (s421, idx 9012..9033, left side -1): GAP (tire wall borders far left!)
    tiers[-1][9012:9034] = 0
    #    - T13 pit bay (idx 8999..9092, right side +1): GAP on track edge (pit bay + T13 painted pit wall handle this;
    #      we add an outer pit-lane retaining Armco behind the pit bay separately!)
    tiers[1][8999:9093] = 0

    # 4) Push Armco cleanly behind every runoff (especially Aremberg, Pflanzgarten 1, Bruennchen 2, TF slip lanes)
    for side in (-1, 1):
        has_run = runoff_w_m[side] > 0.5
        # Keep s005 (idx 0..18 right) divider Armco tight at 1.6m IN FRONT of the T13 pit lane!
        if side == 1:
            has_run = has_run.copy()
            has_run[:19] = False
        dist_m[side][has_run] = np.maximum(dist_m[side][has_run], runoff_w_m[side][has_run] + 1.0)

    # 5) Preprocess walls_tires (merge Flugplatz left reifen_rw across S1/S2 gap 1062..1156!)
    #    and push Armco behind any audited tire barrier (`reifen` / `reifen_rw`)
    wt_specs = []
    for wt in audit['walls_tires']:
        w_copy = dict(wt)
        wi0, wi1 = int(w_copy['idx0']), int(w_copy['idx1'])
        wside = 1 if int(w_copy['side']) >= 0 else -1
        wart = str(w_copy.get('art') or 'beton')
        # Merge Flugplatz left reifen_rw (1062..1118 & 1140..1156) into continuous 1062..1156 (s056 visible!)
        if wart == 'reifen_rw' and wside == -1 and 1055 <= wi0 <= 1070 and 1110 <= wi1 <= 1125:
            w_copy['idx0'], w_copy['idx1'], w_copy['dist_m'] = 1062, 1156, 2.2
        elif wart == 'reifen_rw' and wside == -1 and 1135 <= wi0 <= 1145 and 1150 <= wi1 <= 1165:
            continue  # merged into continuous 1062..1156 Flugplatz tire wall above
        wt_specs.append(w_copy)

    wall_dist_m = {-1: np.zeros(n, dtype=np.float64), 1: np.zeros(n, dtype=np.float64)}
    for wt in wt_specs:
        i0 = max(0, min(n - 1, int(wt['idx0'])))
        i1 = max(0, min(n - 1, int(wt['idx1'])))
        side = 1 if int(wt['side']) >= 0 else -1
        art = str(wt.get('art') or 'beton')
        d_wt = float(wt.get('dist_m') or 2.5)
        # Align Pflanzgarten 1 white tire wall behind our 9.6m tapered gravel trap
        if art == 'reifen' and side == -1 and 6645 <= i0 <= 6670 and 6710 <= i1 <= 6730:
            d_wt = 10.2
        if art in ('reifen', 'reifen_rw'):
            # Tire wall stands IN FRONT of Armco -> push Armco >= 1.15m behind tire wall
            dist_m[side][i0:i1 + 1] = np.maximum(dist_m[side][i0:i1 + 1], d_wt + 1.15)
        wall_dist_m[side][i0:i1 + 1] = np.maximum(wall_dist_m[side][i0:i1 + 1], d_wt)

    # 6) Smooth dist_m over +-12 indices (~27 m, sigma=5.0) without letting gap zones pull distances down
    for side in (-1, 1):
        d_sm = gauss1d_wrap(np.maximum(1.4, dist_m[side]), 5.0)
        # Preserve mandatory clearance outside wide gravel traps / runoffs after smoothing
        run_mask = runoff_w_m[side] > 2.0
        if side == 1:
            run_mask = run_mask.copy()
            run_mask[:19] = False
        d_sm = np.maximum(d_sm, np.where(run_mask, runoff_w_m[side] + 0.85, 1.4))
        dist_m[side] = np.maximum(1.4, d_sm)
    # Keep s005 right pit divider crisp & tight at 1.6m
    dist_m[1][0:16] = 1.6

    # Helper: generate clean, loop-cut, track-clearance-verified polyline along idx range
    def build_barrier_polyline(i0, i1, side, lat_u_arr, force_step=None):
        span = i1 - i0
        if span < 1:
            return []
        raw_idxs = [i0]
        k = i0
        while k < i1:
            step = force_step if force_step else (2 if abs(kap[k]) > 0.011 else 4)
            k = min(i1, k + step)
            raw_idxs.append(k)
        # Check global nearest distance so no barrier point in a tight hairpin crosses onto adjacent track!
        pts_raw = []
        for idx_k in raw_idxs:
            lat = float(lat_u_arr[idx_k]) if hasattr(lat_u_arr, '__len__') else float(lat_u_arr)
            p = C[idx_k] + nr[idx_k] * (side * lat)
            d_near, _ = ctx['nearest'](p[0], p[1], search_r=2)
            if d_near < halb + 1.05 * SC:
                # Pull back safely outside track edge
                p = C[idx_k] + nr[idx_k] * (side * (halb + 1.35 * SC))
            pts_raw.append(p)
        clean = remove_self_intersections(pts_raw, max_look=40)
        if len(clean) < 2:
            return []
        return [[round(p[0], 1), round(p[1], 1)] for p in clean]

    mauern = []
    stats_art = collections.Counter()
    armco_len_m = 0.0

    # ---- B. Emit continuous Armco polylines per side ----
    armco_lat_u = {-1: halb + dist_m[-1] * SC, 1: halb + dist_m[1] * SC}

    def armco_key(t_val, c_val):
        if t_val <= 0:
            return None
        if c_val == 'bunt':
            return ('leitplanke_bunt', 3)
        if c_val == 'rw':
            return ('leitplanke_rw', max(3, min(4, int(t_val))))
        if c_val == 'bw':
            return ('leitplanke_bw', max(3, min(4, int(t_val))))
        if t_val >= 4:
            return ('leitplanke4', 4)
        if t_val == 3:
            return ('leitplanke3', 3)
        return ('leitplanke', 2)

    for side in (-1, 1):
        i = 0
        while i < n:
            key = armco_key(int(tiers[side][i]), str(color[side][i]))
            if key is None:
                i += 1
                continue
            j = i
            while j + 1 < n and armco_key(int(tiers[side][j + 1]), str(color[side][j + 1])) == key:
                j += 1
            # Seamless 1-index overlap with adjacent non-gap Armco segment
            j_end = j + 1 if (j + 1 < n and armco_key(int(tiers[side][j + 1]), str(color[side][j + 1])) is not None) else j
            pts = build_barrier_polyline(i, j_end, side, armco_lat_u[side])
            if len(pts) >= 2:
                art, t_num = key
                entry = {'art': art, 'pts': pts}
                if art in ('leitplanke_rw', 'leitplanke_bw', 'leitplanke_bunt'):
                    entry['tiers'] = t_num
                mauern.append(entry)
                stats_art[art] += 1
                for p0, p1 in zip(pts[:-1], pts[1:]):
                    armco_len_m += math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / SC
            i = j + 1

    # Add outer retaining Armco behind T13 pit bay (idx 8999..9086, right side outside B[i])
    pit_outer_lat = halb + B + 2.1 * SC
    pts_pit_out = build_barrier_polyline(8999, 9086, 1, pit_outer_lat, force_step=3)
    if len(pts_pit_out) >= 2:
        mauern.append({'art': 'leitplanke3', 'pts': pts_pit_out})
        stats_art['leitplanke3'] += 1

    # ---- C. Emit ALL audited Concrete Walls & Tire Barriers ----
    wall_lat_u = {-1: np.zeros(n, dtype=np.float64), 1: np.zeros(n, dtype=np.float64)}
    for wt in wt_specs:
        i0 = max(0, min(n - 1, int(wt['idx0'])))
        i1 = max(0, min(n - 1, int(wt['idx1'])))
        if i1 <= i0:
            continue
        side = 1 if int(wt['side']) >= 0 else -1
        art = str(wt.get('art') or 'beton')
        d_wt = float(wt.get('dist_m') or 2.5)
        note = str(wt.get('note') or '').lower()

        extra = {}
        # Specific architectural heights, colors & painted stripes from 1-fps audit & Agent A contract:
        if art == 'beton_graffiti' and side == -1 and 3395 <= i0 <= 3525:
            # Breidscheid / Ex-Muehle iconic ~3.7m tall graffiti concrete noise wall directly behind Armco
            extra['hoch'] = round(3.7 * SC, 2)
            d_wt = max(d_wt, float(dist_m[side][i0:i1 + 1].mean()) + 0.85)
        elif art == 'beton_graffiti' and side == 1 and 3420 <= i0 <= 3435:
            # Breidscheid Bridge right concrete parapet (~1.55m) directly along outer edge of bridge apron
            extra['hoch'] = round(1.55 * SC, 2)
            d_wt = 3.55
        elif side == 1 and 8 <= i0 <= 12 and 18 <= i1 <= 24:
            # T13 braking zone tall ribbed acoustic wall right (starts at idx 17 so s005 pit bay & E-Unit SUV stay 100% open!)
            i0, i1 = 17, 25
            extra['hoch'] = round(3.4 * SC, 2)
            d_wt = max(d_wt, float(dist_m[side][i0:i1 + 1].mean()) + 0.85)
        elif side == 1 and i0 == 0 and i1 <= 12:
            # T13 pit lane back retaining concrete wall behind parked rescue SUV (d=9.5m)
            extra['hoch'] = round(2.2 * SC, 2)
            d_wt = 9.5
        elif 930 <= i0 <= 940 and 950 <= i1 <= 960:
            # Quiddelbacher Bridge concrete parapets (~1.15m)
            extra['hoch'] = round(1.15 * SC, 2)
        elif 1680 <= i0 <= 1686 and 1686 <= i1 <= 1692:
            # Aremberg concrete overpass bridge abutments
            extra['hoch'] = round(4.6 * SC, 2)
            d_wt = max(d_wt, float(dist_m[side][i0:i1 + 1].mean()) + 0.8)
        elif side == -1 and 5785 <= i0 <= 5795:
            # Hohe Acht marshal plinth
            extra['hoch'] = round(1.15 * SC, 2)
        elif side == 1 and 6644 <= i0 <= 6654 and 6660 <= i1 <= 6670:
            # Pflanzgarten 1 iconic tall WHITE concrete wall right (s325)
            extra['hoch'] = round(4.3 * SC, 2)
            extra['farbe'] = [0.88, 0.88, 0.86]
            d_wt = max(d_wt, float(dist_m[side][i0:i1 + 1].mean()) + 0.90)
        elif art == 'reifen' and side == -1 and 6645 <= i0 <= 6670:
            # Pflanzgarten 1 bright white conveyor-wrapped tire wall at outer edge of 9.6m gravel
            i0, i1 = 6644, 6724
            d_wt = 10.1
            extra['farbe'] = [0.86, 0.86, 0.84]
        elif side == 1 and 7260 <= i0 <= 7270:
            # Schwalbenschwanz right concrete plinth under Armco
            extra['hoch'] = round(1.25 * SC, 2)
            d_wt = max(d_wt, float(dist_m[side][i0:i1 + 1].mean()) + 0.65)
        elif side == 1 and 9030 <= i0 <= 9040 and i1 >= 9085:
            # T13 Finish right painted concrete pit/banner wall (s422-s425)
            # Ends strictly at idx 9090 (NEVER wraps past idx 0!) & split cleanly around T13 pit-exit opening (9074..9082)!
            extra['hoch'] = round(1.85 * SC, 2)
            extra['streifenFarben'] = [[0.88, 0.88, 0.86], [0.78, 0.14, 0.14], [0.14, 0.34, 0.68]]
            lat_t13 = halb + 1.8 * SC
            for seg_a, seg_b in ((9034, 9073), (9083, 9090)):
                pts_w = build_barrier_polyline(seg_a, seg_b, side, lat_t13, force_step=2)
                if len(pts_w) >= 2:
                    ent = {'art': 'beton', 'pts': pts_w}
                    ent.update(extra)
                    mauern.append(ent)
                    stats_art['beton'] += 1
                    wall_lat_u[side][seg_a:seg_b + 1] = np.maximum(wall_lat_u[side][seg_a:seg_b + 1], lat_t13)
            continue

        # Smooth lateral profile for wide curved tire walls (e.g. Pflanzgarten 1 gravel outer curve)
        if art == 'reifen' and side == -1 and i0 == 6644 and i1 == 6724:
            lat_arr = halb + np.maximum(2.8, runoff_w_m[side] + 0.7) * SC
            pts_w = build_barrier_polyline(i0, i1, side, lat_arr, force_step=2)
            wall_lat_u[side][i0:i1 + 1] = np.maximum(wall_lat_u[side][i0:i1 + 1], lat_arr[i0:i1 + 1])
        else:
            lat_val = halb + max(1.35, d_wt) * SC
            pts_w = build_barrier_polyline(i0, i1, side, lat_val, force_step=2 if (i1 - i0) < 35 else 3)
            wall_lat_u[side][i0:i1 + 1] = np.maximum(wall_lat_u[side][i0:i1 + 1], lat_val)

        if len(pts_w) >= 2:
            ent = {'art': art, 'pts': pts_w}
            ent.update(extra)
            mauern.append(ent)
            stats_art[art] += 1

    # ---- D. Emit ALL 63 audited Catchfences (`zaun_ueber` / `zaun`) ----
    # Placed cleanly 0.75 * SC behind the Armco (or directly behind Breidscheid concrete bridge parapet!)
    for cf in audit['catchfences']:
        i0 = max(0, min(n - 1, int(cf['idx0'])))
        i1 = max(0, min(n - 1, int(cf['idx1'])))
        if i1 <= i0:
            continue
        side = 1 if int(cf['side']) >= 0 else -1
        art = 'zaun_ueber' if cf.get('overhang') else 'zaun'

        # Align Caracciola-Karussell outer catchfence & Post-Karussell left catchfence to exact hairpin
        if side == 1 and 5205 <= i0 <= 5220 and 5230 <= i1 <= 5248:
            i0, i1 = KAR_I0, 5232
        elif side == -1 and 5295 <= i0 <= 5315 and 5460 <= i1 <= 5485:
            i0 = KAR_I1 + 2

        # T13 s006 right catchfence atop tall ribbed acoustic wall (starts at idx 17 so s005 pit bay stays 100% open!)
        if side == 1 and 8 <= i0 <= 12 and 18 <= i1 <= 24:
            i0, i1 = 17, 25

        # Breidscheid Bridge right overhang catchfence (s171): extend to 3426..3530 and mount tightly atop/behind right parapet!
        if side == 1 and 3420 <= i0 <= 3445 and 3500 <= i1 <= 3525:
            i0, i1 = 3426, 3530
            art = 'zaun_ueber'
            cf_lat = np.maximum(armco_lat_u[side], wall_lat_u[side]) + 0.75 * SC
            # Mount directly atop/behind the 3.55m bridge parapet across 3426..3476, then smoothly transition over 3477..3505
            cf_lat[3426:3477] = halb + 3.75 * SC
            for k_r in range(3477, 3506):
                t_r = smoothstep(3476, 3506, k_r)
                cf_lat[k_r] = (halb + 3.75 * SC) * (1.0 - t_r) + cf_lat[k_r] * t_r
            pts_cf = build_barrier_polyline(i0, i1, side, cf_lat, force_step=2)
            if len(pts_cf) >= 2:
                mauern.append({'art': art, 'pts': pts_cf})
                stats_art[art] += 1
            continue

        base_lat = np.maximum(armco_lat_u[side], wall_lat_u[side])
        # Push outside T13 pit bay if on right side
        if side == 1:
            base_lat = np.maximum(base_lat, halb + np.where(B > 0.2, B + 2.2 * SC, 0.0))
        cf_lat = base_lat + 0.75 * SC
        pts_cf = build_barrier_polyline(i0, i1, side, cf_lat)
        if len(pts_cf) >= 2:
            mauern.append({'art': art, 'pts': pts_cf})
            stats_art[art] += 1

    return mauern, armco_lat_u, wall_lat_u, {
        'total_mauern': len(mauern),
        'by_art': dict(stats_art),
        'armco_len_m': round(armco_len_m, 1),
    }


# =============================================================================
# 7. COMPLETE 1-FPS FOREST & OPEN-MEADOW REBUILD (baeume)
# =============================================================================
def build_forest(nj, ctx, audit, armco_lat_u, wall_lat_u, runoff_w_m, all_runoff_tris):
    """Data-driven 1-fps Eifel forest & open-meadow generator with strict global spatial clearance."""
    C, nr, B, n, halb, seite = (
        ctx['C'], ctx['nr'], ctx['B'], ctx['n'], ctx['halb'], ctx['seite']
    )

    # 1) Build per-index, per-side tree_dist_m & forest_type across all 9,093 points
    td_raw = {-1: np.full(n, np.nan, dtype=np.float64), 1: np.full(n, np.nan, dtype=np.float64)}
    ft_arr = {-1: np.full(n, 'mixed_eifel', dtype=object), 1: np.full(n, 'mixed_eifel', dtype=object)}

    for fc in audit['forest_clearings']:
        i0 = max(0, min(n - 1, int(fc['idx0'])))
        i1 = max(0, min(n - 1, int(fc['idx1'])))
        side = 1 if int(fc['side']) >= 0 else -1
        d_m = float(fc.get('tree_dist_m') or 12.0)
        ftype = str(fc.get('type') or 'mixed_eifel')
        # Align Caracciola-Karussell inner open meadow to start cleanly at KAR_I0 (5192)
        if side == -1 and ftype == 'open_meadow' and 5200 <= i0 <= 5215 and 5300 <= i1 <= 5320:
            i0 = KAR_I0
        if ftype in ('open_meadow', 'paddock'):
            d_m = max(32.0, d_m)
        elif ftype == 'town':
            d_m = max(18.0, d_m)
        td_raw[side][i0:i1 + 1] = d_m
        ft_arr[side][i0:i1 + 1] = ftype

    # Tighten & extend Fuchsröhre RIGHT dark spruce canyon wall (idx 1750..2080, side +1 -> s088 & s098!)
    td_raw[1][1750:2081] = 4.6
    ft_arr[1][1750:2081] = 'dense_spruce'

    # Interpolate any small inter-sector uncovered gaps cleanly & smooth over ~16m (sigma = 7.0 idx)
    td_smooth = {}
    for side in (-1, 1):
        arr = td_raw[side]
        valid = np.where(~np.isnan(arr))[0]
        if len(valid) == 0:
            arr[:] = 14.0
        else:
            # Periodic wrap interpolation
            xp = np.concatenate([valid - n, valid, valid + n])
            fp = np.concatenate([arr[valid], arr[valid], arr[valid]])
            arr = np.interp(np.arange(n, dtype=np.float64), xp, fp)
            # Fill forest_type on uncovered gaps from nearest covered index
            nan_idx = np.where(np.isnan(td_raw[side]))[0]
            for ni in nan_idx:
                pos = int(np.searchsorted(valid, ni))
                src = valid[min(pos, len(valid) - 1)]
                ft_arr[side][ni] = ft_arr[side][src]
        td_smooth[side] = gauss1d_wrap(arr, 7.0)
        # Ensure open_meadow / paddock zones stay genuinely wide open (>= 32m!) even near edges
        is_open = np.array([ft in ('open_meadow', 'paddock') for ft in ft_arr[side]], dtype=bool)
        td_smooth[side] = np.where(is_open, np.maximum(td_smooth[side], 32.0), td_smooth[side])
    # Keep Fuchsröhre right spruce canyon wall tight behind catchfence (4.5..5.6m)
    td_smooth[1][1750:2081] = np.minimum(td_smooth[1][1750:2081], 5.0)

    # Compute minimum physically safe treeline distance per (side, idx) in world units from centerline
    min_safe_lat_u = {}
    for side in (-1, 1):
        bar_lat = np.maximum(armco_lat_u[side], wall_lat_u[side])
        run_lat = halb + np.where(runoff_w_m[side] > 0.3, (runoff_w_m[side] + 2.4) * SC, 0.0)
        pit_lat = halb + (B + 6.0 * SC if side == seite else 0.0) * (B > 0.2)
        min_safe_lat_u[side] = np.maximum.reduce([
            np.full(n, halb + 4.8, dtype=np.float64),
            bar_lat + 2.0 * SC,
            run_lat,
            pit_lat,
        ])

    # Effective start distance from centerline (world units)
    start_lat_u = {
        side: np.maximum(halb + td_smooth[side] * SC, min_safe_lat_u[side])
        for side in (-1, 1)
    }

    # 2) Organic Multi-Band Eifel Woodland & Open-Meadow Candidate Generation
    #    Species hint o[3]: 0 = broad deciduous (beech/oak/birch), 1 = dense dark Eifel spruce (ONLY dense_spruce zones!), 2 = shrub (h < 10.5u)
    rng = np.random.RandomState(21582)
    cand_x = []
    cand_z = []
    cand_h = []
    cand_art = []

    def emit(i_f, side, dist_edge_m, h_u, ftype_here):
        ii = int(round(i_f)) % n
        lat_u = halb + dist_edge_m * SC
        p = C[ii] + nr[ii] * (side * lat_u)
        art_hint = 2 if h_u < 10.5 else (1 if ftype_here == 'dense_spruce' else 0)
        cand_x.append(float(p[0]))
        cand_z.append(float(p[1]))
        cand_h.append(float(h_u))
        cand_art.append(art_hint)

    # Walk the 20.7 km loop with organic clumping modulation (no straight soldier lines!)
    for side in (-1, 1):
        phase_s = 0.0 if side < 0 else 2.31
        for i in range(n):
            ftype = str(ft_arr[side][i])
            s_m = float((start_lat_u[side][i] - halb) / SC)
            # Organic clumping factor 0.55..1.45 along spline
            clump = 1.0 + 0.32 * math.sin(i * 0.043 + phase_s) + 0.18 * math.cos(i * 0.117 - phase_s * 1.4)

            if ftype == 'dense_spruce':
                is_fuchs_r = (side == 1 and 1750 <= i <= 2080)
                if is_fuchs_r:
                    # Iconic dense towering Fuchsroehre right dark spruce canyon wall right behind catchfence (s088/s098!)
                    if rng.rand() < 0.78:
                        dm = s_m + rng.uniform(0.1, 4.2)
                        h = rng.uniform(7.5, 10.2) if rng.rand() < 0.14 else rng.uniform(16.2, 26.8)
                        emit(i + rng.uniform(-0.8, 0.8), side, dm, h, ftype)
                    if rng.rand() < 0.82:
                        dm = s_m + rng.uniform(4.0, 18.0)
                        h = rng.uniform(17.5, 28.5)
                        emit(i + rng.uniform(-1.2, 1.2), side, dm, h, ftype)
                    if i % 2 == 0 and rng.rand() < 0.85:
                        dm = s_m + rng.uniform(17.0, 68.0)
                        h = rng.uniform(18.0, 30.0)
                        emit(i + rng.uniform(-1.8, 1.8), side, dm, h, ftype)
                else:
                    # Band 1: Forest edge + realistic shrubs/understory (s_m .. s_m + 7m)
                    if i % 2 == 0 and rng.rand() < 0.84 * clump:
                        dm = s_m + rng.uniform(0.2, 7.0)
                        h = rng.uniform(7.4, 10.2) if rng.rand() < 0.28 else rng.uniform(13.2, 23.5)
                        emit(i + rng.uniform(-1.0, 1.0), side, dm, h, ftype)
                    # Band 2: Mid dense spruce forest (s_m + 6 .. s_m + 28m)
                    if rng.rand() < 0.68 * clump:
                        dm = s_m + rng.uniform(6.0, 28.0)
                        h = rng.uniform(7.5, 10.2) if rng.rand() < 0.18 else rng.uniform(15.2, 27.2)
                        emit(i + rng.uniform(-1.4, 1.4), side, dm, h, ftype)
                    # Band 3: Deep Eifel hillside woods (s_m + 26 .. s_m + 104m)
                    if i % 2 == 0 and rng.rand() < 0.88 * clump:
                        dm = s_m + rng.uniform(26.0, 104.0)
                        h = rng.uniform(16.5, 30.0)
                        emit(i + rng.uniform(-2.0, 2.0), side, dm, h, ftype)

            elif ftype == 'mixed_eifel':
                # Band 1: Organic mixed deciduous forest edge & edge bushes (s_m .. s_m + 9m)
                if i % 2 == 0 and rng.rand() < 0.72 * clump:
                    dm = s_m + rng.uniform(0.3, 9.0)
                    h = rng.uniform(7.4, 10.2) if rng.rand() < 0.32 else rng.uniform(11.8, 22.5)
                    emit(i + rng.uniform(-1.2, 1.2), side, dm, h, ftype)
                # Band 2: Mid mixed beech/oak/birch woodland (s_m + 8 .. s_m + 34m)
                if rng.rand() < 0.60 * clump:
                    dm = s_m + rng.uniform(8.0, 34.0)
                    h = rng.uniform(7.5, 10.2) if rng.rand() < 0.21 else rng.uniform(14.2, 26.2)
                    emit(i + rng.uniform(-1.6, 1.6), side, dm, h, ftype)
                # Band 3: Distant rolling hilltop forest (s_m + 32 .. s_m + 112m)
                if i % 2 == 0 and rng.rand() < 0.84 * clump:
                    dm = s_m + rng.uniform(32.0, 112.0)
                    h = rng.uniform(16.0, 29.5)
                    emit(i + rng.uniform(-2.2, 2.2), side, dm, h, ftype)

            elif ftype == 'grass_embankment':
                # Grassy slope stays 100% clear up to s_m; deciduous crest hedgerow + woodland behind!
                if i % 2 == 0 and rng.rand() < 0.64 * clump:
                    dm = s_m + rng.uniform(0.5, 11.5)
                    h = rng.uniform(7.4, 10.2) if rng.rand() < 0.38 else rng.uniform(11.5, 21.5)
                    emit(i + rng.uniform(-1.3, 1.3), side, dm, h, ftype)
                if i % 2 == 0 and rng.rand() < 0.78 * clump:
                    dm = s_m + rng.uniform(11.0, 42.0)
                    h = rng.uniform(7.6, 10.2) if rng.rand() < 0.20 else rng.uniform(14.5, 26.0)
                    emit(i + rng.uniform(-2.0, 2.0), side, dm, h, ftype)
                if i % 2 == 0 and rng.rand() < 0.62 * clump:
                    dm = s_m + rng.uniform(40.0, 108.0)
                    h = rng.uniform(16.0, 29.0)
                    emit(i + rng.uniform(-2.5, 2.5), side, dm, h, ftype)

            elif ftype in ('open_meadow', 'paddock'):
                # ZERO near-track trees! Only distant broad deciduous Eifel treeline / oaks BEYOND s_m (>= 32m)!
                base_far = max(32.0, s_m)
                if i % 3 == 0 and rng.rand() < 0.58 * clump:
                    dm = base_far + rng.uniform(1.8, 30.0)
                    h = rng.uniform(7.5, 10.2) if rng.rand() < 0.32 else rng.uniform(12.5, 22.5)
                    emit(i + rng.uniform(-2.0, 2.0), side, dm, h, ftype)
                if i % 2 == 0 and rng.rand() < 0.60 * clump:
                    dm = base_far + rng.uniform(28.0, 96.0)
                    h = rng.uniform(14.5, 26.5)
                    emit(i + rng.uniform(-2.5, 2.5), side, dm, h, ftype)

            else:  # 'town' (Breidscheid)
                base_t = max(18.0, s_m)
                if i % 4 == 0 and rng.rand() < 0.50 * clump:
                    dm = base_t + rng.uniform(1.0, 52.0)
                    h = rng.uniform(7.6, 10.2) if rng.rand() < 0.30 else rng.uniform(11.0, 19.5)
                    emit(i + rng.uniform(-2.0, 2.0), side, dm, h, ftype)

    Qxy = np.c_[np.array(cand_x, dtype=np.float64), np.array(cand_z, dtype=np.float64)]
    Qh = np.array(cand_h, dtype=np.float64)
    Qart = np.array(cand_art, dtype=np.int32)

    # 3) STRICT GLOBAL SPATIAL CLEARANCE FILTER against ALL 9,093 centerline points (catches hairpins & parallel loops!)
    d_near, bi_near = ctx['nearest_batch'](Qxy, search_r=5)
    # Determine which side of the nearest road segment each tree falls on
    lat_near = (
        (Qxy[:, 0] - C[bi_near, 0]) * nr[bi_near, 0]
        + (Qxy[:, 1] - C[bi_near, 1]) * nr[bi_near, 1]
    )
    is_right = lat_near >= 0.0
    # Strict minimum clearance: NEVER closer than barrier+2.0u, halb+4.8u, pit bay, OR nearest segment's clearing!
    req_safe_L = min_safe_lat_u[-1][bi_near]
    req_safe_R = min_safe_lat_u[1][bi_near]
    req_safe = np.where(is_right, req_safe_R, req_safe_L)

    # Also enforce the nearest segment's open-meadow / embankment treeline (with small 1.2m organic feathering)
    req_clear_L = halb + np.maximum(0.0, td_smooth[-1][bi_near] - 1.2) * SC
    req_clear_R = halb + np.maximum(0.0, td_smooth[1][bi_near] - 1.2) * SC
    req_clear = np.where(is_right, req_clear_R, req_clear_L)

    req_total = np.maximum(req_safe, req_clear)
    ok = (bi_near >= 0) & (d_near >= req_total) & (d_near <= 185.0 * SC)

    Qxy = Qxy[ok]
    Qh = Qh[ok]
    Qart = Qart[ok]
    d_near = d_near[ok]
    bi_near = bi_near[ok]
    is_right = is_right[ok]

    # Reconcile species hint with NEAREST track segment so ZERO stray spruces ever appear in open meadows/deciduous zones!
    is_spruce_L = np.array([ft == 'dense_spruce' for ft in ft_arr[-1]], dtype=bool)
    is_spruce_R = np.array([ft == 'dense_spruce' for ft in ft_arr[1]], dtype=bool)
    near_is_spruce = np.where(is_right, is_spruce_R[bi_near], is_spruce_L[bi_near])
    Qart = np.where(Qh < 10.5, 2, np.where(near_is_spruce, 1, 0)).astype(np.int32)

    # 4) Reject ANY tree inside ANY runoff triangle (`belag`) with a 2.2u safety pad!
    if len(all_runoff_tris) and len(Qxy):
        pad = 2.2
        in_runoff = np.zeros(len(Qxy), dtype=bool)
        tmin = all_runoff_tris.min(axis=1) - pad
        tmax = all_runoff_tris.max(axis=1) + pad
        # Fast spatial grid over Qxy for triangle culling
        TC = 35.0
        qgrid = {}
        qgx = np.floor(Qxy[:, 0] / TC).astype(np.int32)
        qgz = np.floor(Qxy[:, 1] / TC).astype(np.int32)
        for qi in range(len(Qxy)):
            qgrid.setdefault((int(qgx[qi]), int(qgz[qi])), []).append(qi)
        qgrid = {k: np.array(v, dtype=np.int32) for k, v in qgrid.items()}

        for ti in range(len(all_runoff_tris)):
            gx0 = int(math.floor(tmin[ti, 0] / TC))
            gx1 = int(math.floor(tmax[ti, 0] / TC))
            gz0 = int(math.floor(tmin[ti, 1] / TC))
            gz1 = int(math.floor(tmax[ti, 1] / TC))
            cands = []
            for gx in range(gx0, gx1 + 1):
                for gz in range(gz0, gz1 + 1):
                    b = qgrid.get((gx, gz))
                    if b is not None:
                        cands.append(b)
            if not cands:
                continue
            sel = np.concatenate(cands)
            sel = sel[~in_runoff[sel]]
            if not len(sel):
                continue
            P = Qxy[sel]
            # BBox filter
            m_bb = (
                (P[:, 0] >= tmin[ti, 0]) & (P[:, 0] <= tmax[ti, 0])
                & (P[:, 1] >= tmin[ti, 1]) & (P[:, 1] <= tmax[ti, 1])
            )
            sel = sel[m_bb]
            if not len(sel):
                continue
            P = Qxy[sel]
            ax, ay = all_runoff_tris[ti, 0]
            bx, by = all_runoff_tris[ti, 1]
            cx, cy = all_runoff_tris[ti, 2]
            den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(den) < 1e-9:
                continue
            l1 = ((by - cy) * (P[:, 0] - cx) + (cx - bx) * (P[:, 1] - cy)) / den
            l2 = ((cy - ay) * (P[:, 0] - cx) + (ax - cx) * (P[:, 1] - cy)) / den
            l3 = 1.0 - l1 - l2
            # Small negative tolerance expands triangle by ~pad units
            tol = -0.14
            hit = (l1 >= tol) & (l2 >= tol) & (l3 >= tol)
            if hit.any():
                in_runoff[sel[hit]] = True

        Qxy = Qxy[~in_runoff]
        Qh = Qh[~in_runoff]
        Qart = Qart[~in_runoff]
        d_near = d_near[~in_runoff]

    # 5) Minimum inter-tree spacing deduplication (4.4u) via spatial hash so no stacked/overlapping trees!
    MIN_SEP = 4.4
    MIN_SEP2 = MIN_SEP * MIN_SEP
    # Shuffle deterministically before dedup so ordering has zero directional bias
    perm = rng.permutation(len(Qxy))
    Qxy = Qxy[perm]
    Qh = Qh[perm]
    Qart = Qart[perm]
    d_near = d_near[perm]

    kept_idx = []
    occ = {}
    for qi in range(len(Qxy)):
        x, z = float(Qxy[qi, 0]), float(Qxy[qi, 1])
        gx, gz = int(math.floor(x / MIN_SEP)), int(math.floor(z / MIN_SEP))
        too_close = False
        for ox in (-1, 0, 1):
            for oz in (-1, 0, 1):
                cell = occ.get((gx + ox, gz + oz))
                if cell is None:
                    continue
                for px, pz in cell:
                    dx, dz = x - px, z - pz
                    if dx * dx + dz * dz < MIN_SEP2:
                        too_close = True
                        break
                if too_close:
                    break
            if too_close:
                break
        if not too_close:
            occ.setdefault((gx, gz), []).append((x, z))
            kept_idx.append(qi)

    kept_idx = np.array(kept_idx, dtype=np.int32)
    Qxy = Qxy[kept_idx]
    Qh = Qh[kept_idx]
    Qart = Qart[kept_idx]
    d_near = d_near[kept_idx]

    # Cap cleanly at 19,200 if over target ceiling (preserving near/mid/far proportions & Fuchsröhre spruce wall!)
    TARGET_MAX = 19200
    if len(Qxy) > TARGET_MAX:
        sel = rng.choice(len(Qxy), size=TARGET_MAX, replace=False)
        Qxy = Qxy[sel]
        Qh = Qh[sel]
        Qart = Qart[sel]
        d_near = d_near[sel]

    baeume = [
        [round(float(Qxy[k, 0]), 1), round(float(Qxy[k, 1]), 1), round(float(Qh[k]), 1), int(Qart[k])]
        for k in range(len(Qxy))
    ]
    understory = int(np.sum(Qh < 10.5))
    min_clr_u = float(d_near.min()) if len(d_near) else 999.0
    species_counts = {
        'deciduous_0': int(np.sum(Qart == 0)),
        'dense_spruce_1': int(np.sum(Qart == 1)),
        'shrub_2': int(np.sum(Qart == 2)),
    }

    # Verify open-meadow clarity & Fuchsroehre right dense spruce canyon density
    d_c, b_c = ctx['nearest_batch'](Qxy, search_r=4)
    lat_c = (Qxy[:, 0] - C[b_c, 0]) * nr[b_c, 0] + (Qxy[:, 1] - C[b_c, 1]) * nr[b_c, 1]
    open_checks = {}
    for label, idx_lo, idx_hi, side_chk, max_near_m in (
        ('T13_Paddock_L', 0, 18, -1, 28.0),
        ('Schwedenkreuz_L', 1420, 1580, -1, 28.0),
        ('AdenauerForst_L', 2210, 2310, -1, 28.0),
        ('Karussell_Infield_L', 5192, 5259, -1, 28.0),
        ('Doettinger_Open_R', 7840, 8240, 1, 28.0),
        ('Hohenrain_L', 8900, 9034, -1, 28.0),
    ):
        in_z = (b_c >= idx_lo) & (b_c <= idx_hi) & ((lat_c >= 0) if side_chk > 0 else (lat_c < 0)) & (d_c < halb + max_near_m * SC)
        open_checks[label] = int(in_z.sum())

    fuchs_r_spruce = int(np.sum(
        (b_c >= 1750) & (b_c <= 2080) & (lat_c > 0) & (d_c < halb + 22.0 * SC) & (Qart == 1)
    ))

    return baeume, {
        'total_trees': len(baeume),
        'understory_lt_10_5u': understory,
        'species_counts': species_counts,
        'fuchsroehre_r_spruce_lt22m': fuchs_r_spruce,
        'h_min': round(float(Qh.min()), 1),
        'h_med': round(float(np.median(Qh)), 1),
        'h_p90': round(float(np.percentile(Qh, 90)), 1),
        'h_max': round(float(Qh.max()), 1),
        'min_clearance_u': round(min_clr_u, 2),
        'min_clearance_above_halb_u': round(min_clr_u - halb, 2),
        'open_meadow_near_trees_lt28m': open_checks,
    }


# =============================================================================
# 8. MAIN PIPELINE & FULL QA VERIFICATION
# =============================================================================
def main():
    print('=== OmegaSim v2.1.58: NORDSCHLEIFE 1-FPS DATA-DRIVEN TRACK OVERHAUL ===')

    # Step 0: Backup safety & idempotent baseline load
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    if not os.path.isfile(BACKUP_PATH):
        shutil.copy2(NJ_PATH, BACKUP_PATH)
        print(f'  Created pristine v2.1.57 backup: {BACKUP_PATH}')
    else:
        print(f'  Reading pristine v2.1.57 baseline from: {BACKUP_PATH}')

    with open(BACKUP_PATH, encoding='utf-8') as f:
        nj = json.load(f)
    with open(AUDIT_PATH, encoding='utf-8') as f:
        audit = json.load(f)

    assert len(nj['pts']) == N_PTS, f'Expected {N_PTS} pts, got {len(nj["pts"])}'

    # Build initial spline context
    ctx = build_track_ctx(nj)

    # 1. Targeted elevation audit fix (Schwedenkreuz crest & Fuchsroehre compression/climb)
    elev_stats = refine_elevation(nj, ctx)
    # Rebuild context with refined Z
    ctx = build_track_ctx(nj)

    # 2. Karussell & Kleines Karussell bankSonder refinement (update BOTH top-level & echt.bankSonder!)
    bank_sonder = [
        [KAR_I0, KAR_I1, 18.0, -1, 0.46],
        [MKAR_I0, MKAR_I1, 13.0, -1, 0.36],
    ]
    nj['bankSonder'] = bank_sonder
    nj.setdefault('echt', {})['bankSonder'] = bank_sonder

    # 3. Exact 1-fps Kerbs, Track Markings & Weathered Fan Asphalt Graffiti
    mk, flaechen, kerb_stats = build_kerbs_markings_graffiti(nj, ctx, audit)
    nj['markierungen'] = mk
    nj['flaechen'] = flaechen

    # 4. Exact 1-fps Asphalt Tone Zones
    asphalt_zonen = build_asphalt_zones(audit, n=ctx['n'])
    nj['echt']['belagStil'] = 'nordschleife'
    nj['echt']['asphaltZonen'] = asphalt_zonen

    # 5. Exact 1-fps Runoffs (belag)
    belag_out, runoff_w_m, all_runoff_tris, runoff_stats = build_runoffs(nj, ctx, audit)
    nj['belag'] = belag_out

    # 6. Exact 1-fps Guardrails, Catchfences, Concrete Walls & Tire Barriers (mauern)
    mauern_out, armco_lat_u, wall_lat_u, mauer_stats = build_mauern(nj, ctx, audit, runoff_w_m)
    nj['mauern'] = mauern_out

    # 7. Complete 1-fps Forest & Open-Meadow Rebuild (baeume)
    baeume_out, tree_stats = build_forest(
        nj, ctx, audit, armco_lat_u, wall_lat_u, runoff_w_m, all_runoff_tris
    )
    nj['baeume'] = baeume_out

    # Update metadata cleanly
    nj['echt']['v'] = '2.1.58'
    nj['echt']['randsteine'] = (
        f"v2.1.58: 1-fps Audit ({kerb_stats['kerb_total']} profilierte Eifel-Kerbs hoch/mittel/flach/rinne) "
        f"+ T13/TF Markierungen + verwittertes Fan-Graffiti"
    )
    nj['echt']['mauern'] = (
        f"v2.1.58: 1-fps Audit 3/4-fach Armco (galv/RW/BW/Karussell bunt), 63 FIA-Fangzaeune & 30 Waende/Reifenstapel"
    )
    nj['echt']['wald'] = (
        f"v2.1.58: 1-fps Audit Eifelwald & offene Wiesen ({tree_stats['total_trees']} Baeume/Unterholz, 141 Sektoren)"
    )

    # Save compact valid JSON
    with open(NJ_PATH, 'w', encoding='utf-8') as f:
        json.dump(nj, f, separators=(',', ':'), ensure_ascii=False)

    # Reload to verify 100% valid JSON
    with open(NJ_PATH, encoding='utf-8') as f:
        verify = json.load(f)
    size_kb = os.path.getsize(NJ_PATH) / 1024.0

    # ---- FULL QA REPORT ----
    print('\n================ QA VERIFICATION REPORT (v2.1.58) ================')
    print(f"  JSON valid: YES | Size: {size_kb:.1f} KB ({size_kb/1024:.2f} MB)")
    print(f"  Elevation : old grade [{elev_stats['grade_old_min']:.2f}%, {elev_stats['grade_old_max']:.2f}%] "
          f"-> new [{elev_stats['grade_new_min']:.2f}%, {elev_stats['grade_new_max']:.2f}%]")
    print(f"              Schwedenkreuz dip={elev_stats['sk_dip_m']:.1f}m -> crest={elev_stats['sk_crest_m']:.1f}m "
          f"| Fuchsroehre climb=+{elev_stats['fr_climb_m']:.1f}m | DEM cells updated={elev_stats['dem_cells_updated']}")
    print(f"  bankSonder: {verify['bankSonder']} (echt match={verify['echt']['bankSonder'] == verify['bankSonder']})")
    print(f"  Kerbs     : total={kerb_stats['kerb_total']} | by style={kerb_stats['kerb_by_style']}")
    print(f"  Markings  : non-kerb={kerb_stats['non_kerb_markierungen']} | flaechen groups={len(verify['flaechen'])}")
    print(f"  Graffiti  : zones={kerb_stats['graffiti_zones']} | strokes={kerb_stats['graffiti_strokes']} | tris={kerb_stats['graffiti_tris']}")
    print(f"  AsphaltZ  : {len(asphalt_zonen)} merged zones | belagStil={verify['echt']['belagStil']}")
    print(f"  Mauern    : total={mauer_stats['total_mauern']} | armco_len={mauer_stats['armco_len_m']:.0f} m")
    print(f"              by art={mauer_stats['by_art']}")
    print(f"  Runoffs   : audited_added={runoff_stats['audited_runoffs_added']} | groups={runoff_stats['belag_groups']} "
          f"| total_tris={runoff_stats['total_tris']} (kies={runoff_stats['kies_tris']}, asphalt={runoff_stats['asphalt_tris']})")
    print(f"  Trees     : total={tree_stats['total_trees']} | understory(<10.5u)={tree_stats['understory_lt_10_5u']} "
          f"| species={tree_stats['species_counts']} | Fuchsroehre_R_spruce(<22m)={tree_stats['fuchsroehre_r_spruce_lt22m']}")
    print(f"              h={tree_stats['h_min']}..{tree_stats['h_max']}u (med={tree_stats['h_med']}u, p90={tree_stats['h_p90']}u) "
          f"| MIN clearance={tree_stats['min_clearance_u']:.2f}u (halb + {tree_stats['min_clearance_above_halb_u']:.2f}u; required >= halb + 4.80u)")
    print(f"              Open-meadow near-track (<28m) tree check: {tree_stats['open_meadow_near_trees_lt28m']}")

    # Hard QA Assertions
    assert tree_stats['min_clearance_u'] >= ctx['halb'] + 4.8, (
        f"Tree clearance violation: {tree_stats['min_clearance_u']:.2f} < {ctx['halb'] + 4.8:.2f}"
    )
    assert 18000 <= tree_stats['total_trees'] <= 19500, (
        f"Tree count {tree_stats['total_trees']} outside 18,000..19,500 target!"
    )
    assert mauer_stats['by_art'].get('leitplanke_bw', 0) == 0, "leitplanke_bw must be 0 on Nordschleife!"
    assert kerb_stats['kerb_total'] >= 115, f"Too few kerbs: {kerb_stats['kerb_total']}"
    assert sum(1 for b in verify['belag'] if b.get('quelle') == 'satellit') >= 2, "Need >=2 satellit belag entries!"
    print('  ALL HARD QA ASSERTIONS PASSED!')
    print('==================================================================')


if __name__ == '__main__':
    main()
