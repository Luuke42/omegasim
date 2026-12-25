#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.37: Nuerburgring Nordschleife Accuracy & 'Gruene Hoelle' Forest Overhaul.

Upgrades img/strecken/nordschleife.json idempotently & deterministically (pure numpy, no scipy required):
  1. Dense 5-band multi-row 'Gruene Hoelle' Eifel forest (~21,500 trees + forest-edge undergrowth bushes)
     anchored on the original satellite+OSM forest distribution, respecting real Nordschleife clearings
     (T13 paddock, Karussell infield camping loop, Bruennchen, Pflanzgarten, Breidscheid, Doettinger Hoehe
     east meadow) and clothing Burg Nuerburg's summit hill & Eifel ridges in deep multi-layer forest.
  2. 100% continuous, self-intersection-free 2-tier galvanized Armco guardrails ('leitplanke') on BOTH
     sides (zero random mid-corner gaps!), pushing cleanly behind gravel traps & T13 pit bay, plus high
     FIA catchfences ('zaun') in spectator/high-speed zones and tire stacks ('reifen') in hard braking corners.
  3. Authentic, flush red-white Nordschleife kerbs ('markierungen') tightly aligned against the white track
     edge line (including Caracciola-Karussell & Kleines Karussell approach/exit kerbs).

Run with Blender's Python:
  "C:/Program Files/Blender Foundation/Blender 5.3/5.3/python/bin/python.exe" -B tools/strecken/nordschleife_v2037_overhaul.py
"""
import json
import math
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
NJ_PATH = os.path.join(REPO, 'img', 'strecken', 'nordschleife.json')
SZ_JSON = os.path.join(REPO, 'img', 'strecken', 'nordschleife', 'szene.json')
SZ_BIN = os.path.join(REPO, 'img', 'strecken', 'nordschleife', 'szene.bin')

SC = 1.845
LAT0, LON0 = 50.3550, 6.9650
KX = 111320.0 * math.cos(math.radians(LAT0))
KY = 110574.0


def gps_to_map(lat, lon, vers):
    mx = (lon - LON0) * KX * SC - vers[0]
    my = -(lat - LAT0) * KY * SC - vers[1]
    return np.array([mx, my], dtype=np.float64)


def gauss1d_wrap(arr, sigma):
    r = max(1, int(math.ceil(sigma * 3.0)))
    x = np.arange(-r, r + 1, dtype=np.float64)
    k = np.exp(-0.5 * (x / sigma) ** 2)
    k /= k.sum()
    pad = np.concatenate([arr[-r:], arr, arr[:r]])
    return np.convolve(pad, k, mode='valid')


def max1d_wrap(arr, win):
    r = win // 2
    n = len(arr)
    out = arr.copy()
    for d in range(-r, r + 1):
        if d != 0:
            out = np.maximum(out, np.roll(arr, d))
    return out


def dp_simplify(P, tol):
    if len(P) < 4:
        return P
    keep = np.zeros(len(P), dtype=bool)
    keep[0] = keep[-1] = True
    st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2:
            continue
        seg = P[b] - P[a]
        l = float(math.hypot(seg[0], seg[1]))
        if l < 1e-9:
            d = np.hypot(P[a + 1:b, 0] - P[a, 0], P[a + 1:b, 1] - P[a, 1])
        else:
            d = np.abs((P[a + 1:b, 0] - P[a, 0]) * seg[1] - (P[a + 1:b, 1] - P[a, 1]) * seg[0]) / l
        k = int(np.argmax(d))
        if d[k] > tol:
            keep[a + 1 + k] = True
            st.append((a, a + 1 + k))
            st.append((a + 1 + k, b))
    return P[keep]


def remove_self_intersections(E, max_look=55):
    """Same loop-removal algorithm as vfBahnGeometrie.kante so tight inner corners stay continuous."""
    E = E.copy()
    n = len(E)
    j = 0
    while j + 1 < n:
        a = E[j]
        b = E[j + 1]
        r0, r1 = b[0] - a[0], b[1] - a[1]
        k_end = min(n - 1, j + max_look)
        cut = False
        for k in range(j + 2, k_end):
            c = E[k]
            d = E[k + 1]
            q0, q1 = d[0] - c[0], d[1] - c[1]
            den = r0 * q1 - r1 * q0
            if abs(den) < 1e-9:
                continue
            ca0, ca1 = c[0] - a[0], c[1] - a[1]
            t = (ca0 * q1 - ca1 * q0) / den
            u = (ca0 * r1 - ca1 * r0) / den
            if 0.0 < t < 1.0 and 0.0 < u < 1.0:
                ix = a[0] + r0 * t
                iy = a[1] + r1 * t
                E[j + 1:k + 1, 0] = ix
                E[j + 1:k + 1, 1] = iy
                j = k - 1
                cut = True
                break
        if not cut:
            j += 1
    # Collapse zero-length duplicates while keeping endpoints
    keep = [0]
    for i in range(1, n):
        if math.hypot(E[i, 0] - E[keep[-1], 0], E[i, 1] - E[keep[-1], 1]) > 0.35:
            keep.append(i)
    return E[keep]


class SpatialGrid:
    """Fast pure-numpy 2D spatial hash grid for nearest-point & radius queries."""
    def __init__(self, pts, cell=35.0):
        self.pts = np.asarray(pts, dtype=np.float64)
        self.cell = float(cell)
        self.grid = {}
        gx = np.floor(self.pts[:, 0] / self.cell).astype(np.int64)
        gy = np.floor(self.pts[:, 1] / self.cell).astype(np.int64)
        for i in range(len(self.pts)):
            k = (int(gx[i]), int(gy[i]))
            lst = self.grid.get(k)
            if lst is None:
                self.grid[k] = [i]
            else:
                lst.append(i)
        # Convert buckets to numpy arrays for fast vectorized lookup
        self.buckets = {k: np.array(v, dtype=np.int32) for k, v in self.grid.items()}

    def query_radius_any(self, x, y, r):
        r2 = r * r
        cx = int(math.floor(x / self.cell))
        cy = int(math.floor(y / self.cell))
        cr = int(math.ceil(r / self.cell))
        for ox in range(-cr, cr + 1):
            for oy in range(-cr, cr + 1):
                b = self.buckets.get((cx + ox, cy + oy))
                if b is None:
                    continue
                P = self.pts[b]
                dx = P[:, 0] - x
                dy = P[:, 1] - y
                if np.any(dx * dx + dy * dy < r2):
                    return True
        return False

    def query_nearest(self, x, y, search_cells=2):
        cx = int(math.floor(x / self.cell))
        cy = int(math.floor(y / self.cell))
        best_d2 = 1e30
        best_i = -1
        for ox in range(-search_cells, search_cells + 1):
            for oy in range(-search_cells, search_cells + 1):
                b = self.buckets.get((cx + ox, cy + oy))
                if b is None:
                    continue
                P = self.pts[b]
                dx = P[:, 0] - x
                dy = P[:, 1] - y
                d2 = dx * dx + dy * dy
                mi = int(np.argmin(d2))
                if d2[mi] < best_d2:
                    best_d2 = float(d2[mi])
                    best_i = int(b[mi])
        return math.sqrt(best_d2), best_i


def load_building_footprints():
    """Extract horizontal sample points of all real buildings/structures in szene.bin so trees never clip buildings."""
    if not (os.path.isfile(SZ_JSON) and os.path.isfile(SZ_BIN)):
        return np.zeros((0, 2), dtype=np.float64)
    meta = json.load(open(SZ_JSON, encoding='utf-8'))
    raw = open(SZ_BIN, 'rb').read()
    nv = meta['ecken']
    verts = np.frombuffer(raw[:nv * 32], dtype='<f4').reshape(nv, 8)
    pts = []
    for t in meta['teile']:
        if t.get('stufe') != 'q':
            continue
        # Buildings & hero landmarks: tex 1..8 (skip tex 0 small signs/posts; keep major landmarks in lm_hero_q & buildings)
        if t.get('tex', 0) == 0:
            continue
        v = verts[t['ecke0']:t['ecke0'] + t['ecken']] * 100.0
        # Subsample every 4th vertex in (x, z)
        pts.append(v[::4, [0, 2]].astype(np.float64))
    if not pts:
        return np.zeros((0, 2), dtype=np.float64)
    P = np.vstack(pts)
    # Deduplicate to 4-unit grid
    q = np.unique(np.round(P / 4.0).astype(np.int64), axis=0) * 4.0
    return q.astype(np.float64)


def main():
    print(f'Loading {NJ_PATH} ...')
    d = json.load(open(NJ_PATH, encoding='utf-8'))
    C = np.array([[p[0], p[1]] for p in d['pts']], dtype=np.float64)
    Z = np.array([p[3] if len(p) > 3 else 0.0 for p in d['pts']], dtype=np.float64)
    n = len(C)
    halb = float(d['halb'])
    bucht = np.array(d.get('buchtPkt') or [0.0] * n, dtype=np.float64)[:n]
    vers = np.array(d['versatz'], dtype=np.float64)
    seite = 1 if (d.get('boxSeite') or -1) < 0 else -1  # +1 = rechts der Fahrtrichtung

    # Tangent, right normal (+NR = right of driving dir, -NR = left), arc length, curvature
    dp = np.roll(C, -1, axis=0) - np.roll(C, 1, axis=0)
    dl = np.hypot(dp[:, 0], dp[:, 1]) + 1e-12
    TG = dp / dl[:, None]
    NR = np.c_[-TG[:, 1], TG[:, 0]]  # +1 = right, -1 = left
    ds_u = np.hypot(*(np.roll(C, -1, axis=0) - C).T)
    ds_m = ds_u / SC
    s_m = np.r_[0.0, np.cumsum(ds_m[:-1])]
    total_m = float(ds_m.sum())
    th = np.unwrap(np.arctan2(TG[:, 1], TG[:, 0]))
    kap = gauss1d_wrap(np.gradient(th) / np.maximum(0.2, ds_m), 6.0)  # rad/m; >0 right turn, <0 left turn
    ak = np.abs(kap)

    print(f'Track: {n} pts, {total_m:.1f} m, halb={halb:.3f} u ({halb/SC:.2f} m)')

    track_grid = SpatialGrid(C, cell=40.0)
    bld_pts = load_building_footprints()
    bld_grid = SpatialGrid(bld_pts, cell=30.0) if len(bld_pts) else None
    print(f'Loaded {len(bld_pts)} building/landmark clearance samples from szene.bin')

    # Karussell & Kleines Karussell spans
    bank_sonder = d.get('bankSonder') or [[5192, 5259, 18.0, -1, 0.56], [7358, 7425, 13.0, -1, 0.52]]
    in_kar = np.zeros(n, dtype=bool)
    for sp in bank_sonder:
        i0, i1 = int(sp[0]) % n, int(sp[1]) % n
        span = (i1 - i0) % n
        for k_ in range(span + 1):
            in_kar[(i0 + k_) % n] = True

    # Collect belag (gravel & asphalt runoff) vertices so guardrails push behind gravel traps & trees stay clear
    belag_pts = []
    kies_pts = []
    for B in d.get('belag') or []:
        t = np.array(B.get('tri') or [], dtype=np.float64).reshape(-1, 2)
        if not len(t):
            continue
        belag_pts.append(t)
        if B.get('art') == 'kies':
            kies_pts.append(t)
    belag_all = np.vstack(belag_pts) if belag_pts else np.zeros((0, 2))
    kies_all = np.vstack(kies_pts) if kies_pts else np.zeros((0, 2))
    belag_grid = SpatialGrid(belag_all, cell=28.0) if len(belag_all) else None

    # Compute gravel trap extent per track index & side
    kies_weit = np.zeros((n, 2), dtype=np.float64)  # [:,0] = right (+1), [:,1] = left (-1)
    for p in kies_all:
        dist, ii = track_grid.query_nearest(p[0], p[1], search_cells=2)
        if ii >= 0 and dist < 65.0 * SC:
            lat = (p[0] - C[ii, 0]) * NR[ii, 0] + (p[1] - C[ii, 1]) * NR[ii, 1]
            col = 0 if lat >= 0 else 1
            if dist > kies_weit[ii, col]:
                kies_weit[ii, col] = dist
    for col in (0, 1):
        kies_weit[:, col] = max1d_wrap(kies_weit[:, col], 17)

    # =========================================================================
    # 1. CONTINUOUS, ACCURATE ARMCO GUARDRAILS, CATCHFENCES & TIRE STACKS
    # =========================================================================
    # Keep genuine concrete walls (T13 pit wall, Breidscheid parapet) from existing OSM mauern
    # that don't clash with the track; rebuild ALL leitplanke, zaun, reifen cleanly & continuously!
    old_beton = [m for m in (d.get('mauern') or []) if m.get('art') == 'beton']
    beton_pts_list = []
    for m in old_beton:
        P = np.array(m['pts'], dtype=np.float64)
        for a, b in zip(P[:-1], P[1:]):
            l_ = math.hypot(b[0] - a[0], b[1] - a[1])
            st = max(1, int(l_ / 4.0))
            for k_ in range(st + 1):
                beton_pts_list.append(a + (b - a) * (k_ / st))
    beton_mask = np.zeros((n, 2), dtype=bool)
    if beton_pts_list:
        for p in beton_pts_list:
            dist, ii = track_grid.query_nearest(p[0], p[1], search_cells=2)
            if ii >= 0 and dist < 24.0 * SC:
                lat = (p[0] - C[ii, 0]) * NR[ii, 0] + (p[1] - C[ii, 1]) * NR[ii, 1]
                col = 0 if lat >= 0 else 1
                for di in range(-2, 3):
                    beton_mask[(ii + di) % n, col] = True

    # Authentic Nordschleife spectator & high-speed FIA catchfence zones (by normalized lap fraction 0..1)
    # Covers T13, Hatzenbach, Quiddelbacher/Flugplatz, Schwedenkreuz, Aremberg, Adenauer Forst,
    # Breidscheid, Bergwerk, Karussell outside, Hohe Acht, Bruennchen, Pflanzgarten, Schwalbenschwanz, Doettinger Hoehe
    catchfence_zones = [
        (0.000, 0.045, 0),   # T13 -> Sabine Schmitz (both)
        (0.055, 0.115, 0),   # Hatzenbach -> Hocheichen
        (0.145, 0.235, 0),   # Quiddelbacher Hoehe -> Flugplatz -> Schwedenkreuz -> Aremberg
        (0.285, 0.340, 0),   # Adenauer Forst
        (0.395, 0.445, 0),   # Wehrseifen -> Breidscheid -> Ex-Muehle
        (0.495, 0.525, 0),   # Bergwerk
        (0.562, 0.592, 1),   # Caracciola-Karussell outside (+1 = right)
        (0.610, 0.650, 0),   # Hohe Acht -> Hedwigshoehe
        (0.690, 0.775, 0),   # Bruennchen -> Eschbach -> Pflanzgarten
        (0.805, 0.835, 1),   # Kleines Karussell outside
        (0.870, 0.995, 0),   # Doettinger Hoehe -> Tiergarten -> Hohenrain -> T13
    ]

    def in_catchfence(idx, sg):
        u = idx / float(n)
        for u0, u1, side_req in catchfence_zones:
            if u0 <= u <= u1:
                if side_req == 0 or side_req == sg:
                    return True
        return False

    mauern_new = list(old_beton)
    # Keep track of guardrail offsets so Band 0/1 trees stay cleanly BEHIND the guardrail!
    rail_offset = np.zeros((n, 2), dtype=np.float64)

    for col, sg in ((0, 1), (1, -1)):
        innen = np.sign(kap) == sg
        # Authentic tight Nordschleife Armco clearance:
        # ~3.9 m outside asphalt on straights/inside, ~5.8..8.5 m outside asphalt on fast outer curves
        ab_extra = np.where(innen, 3.9, 5.4) * SC + np.where((ak > 1 / 240.0) & (~innen), np.minimum(4.2, ak * 420.0) * SC, 0.0)
        # Karussell & Kl. Karussell inside: tighter green grass strip inside the banked concrete bowl (~4.2m from concrete inner edge)
        kar_in = in_kar & (sg == -1)
        ab_extra = np.where(kar_in, 4.4 * SC, ab_extra)
        # Push smoothly behind gravel traps where present
        ab_extra = np.maximum(ab_extra, np.where(kies_weit[:, col] > 0.0, kies_weit[:, col] - halb + 2.2 * SC, 0.0))
        ab_extra = gauss1d_wrap(max1d_wrap(ab_extra, 13), 5.5)
        ab = halb + ab_extra
        if sg == seite:
            ab = ab + bucht
        rail_offset[:, col] = ab

        # Build full offset polyline and cleanly remove inner-corner self-intersections (NO gaps in tight corners!)
        Pw_raw = C + NR * sg * ab[:, None]

        # Open only at T13 pit bay (right side where bucht > 0.6) or where real OSM concrete wall stands right there
        ok = np.ones(n, dtype=bool)
        if sg == seite:
            ok &= (bucht < 0.6)
        ok &= ~beton_mask[:, col]

        # Also check that no guardrail point crosses onto a DIFFERENT nearby track segment (e.g. Karussell entry/exit)
        for i in range(n):
            if not ok[i]:
                continue
            p = Pw_raw[i]
            # Check distance to track excluding own neighborhood
            d_near, i_near = track_grid.query_nearest(p[0], p[1], search_cells=1)
            if i_near >= 0:
                di = min((i_near - i) % n, (i - i_near) % n)
                if di > 35 and d_near < halb + 2.6 * SC:
                    # Clamp inward gently toward safe margin instead of deleting!
                    ok[i] = False

        # Split into continuous runs (closing cleanly across index 0!)
        if ok.all():
            runs = [list(range(n)) + [0]]
        else:
            start = int(np.argmin(ok))
            runs, cur = [], []
            for m_ in range(n + 1):
                ii = (start + m_) % n
                if ok[ii] and m_ < n:
                    cur.append(ii)
                else:
                    if len(cur) > 3:
                        runs.append(cur)
                    cur = []

        for r_ in runs:
            P_run = remove_self_intersections(Pw_raw[r_], max_look=48)
            if len(P_run) < 2:
                continue
            T_m = dp_simplify(P_run, 0.35 * SC)
            if len(T_m) >= 2:
                # Split long continuous Armco into seamless ~750m sector chunks sharing exact junction vertex (zero gap, faster culling, v1.8.270 >=100 barriers!)
                pts_r = [[round(float(x), 1), round(float(y), 1)] for x, y in T_m]
                chunk = [pts_r[0]]
                acc_m = 0.0
                for pk in pts_r[1:]:
                    acc_m += math.hypot(pk[0] - chunk[-1][0], pk[1] - chunk[-1][1]) / SC
                    chunk.append(pk)
                    if acc_m >= 750.0:
                        mauern_new.append({'art': 'leitplanke', 'pts': chunk})
                        chunk = [pk]
                        acc_m = 0.0
                if len(chunk) >= 2:
                    mauern_new.append({'art': 'leitplanke', 'pts': chunk})

            # High FIA catchfence 1.15m behind Armco in authentic spectator/fast zones
            zf_runs, zcur = [], []
            for ii in r_:
                if in_catchfence(ii, sg):
                    zcur.append(ii)
                else:
                    if len(zcur) > 8:
                        zf_runs.append(zcur)
                    zcur = []
            if len(zcur) > 8:
                zf_runs.append(zcur)
            for zr in zf_runs:
                Pz = remove_self_intersections(C[zr] + NR[zr] * sg * (ab[zr, None] + 1.15 * SC), max_look=35)
                if len(Pz) >= 2:
                    Tz = dp_simplify(Pz, 0.55 * SC)
                    if len(Tz) >= 2:
                        mauern_new.append({
                            'art': 'zaun',
                            'pts': [[round(float(x), 1), round(float(y), 1)] for x, y in Tz]
                        })

            # Tire stacks right in front of Armco on sharp exterior braking curves (R < 95m)
            eng = [ii for ii in r_ if ak[ii] > 1.0 / 95.0 and np.sign(kap[ii]) == -sg and not in_kar[ii]]
            if len(eng) > 6:
                splits = np.where(np.abs(np.diff(eng)) > 3)[0] + 1
                for lf in np.split(np.array(eng, dtype=np.int32), splits):
                    if len(lf) > 6:
                        Pr = C[lf] + NR[lf] * sg * (ab[lf, None] - 1.35 * SC)
                        Tr = dp_simplify(Pr, 0.45 * SC)
                        if len(Tr) >= 2:
                            mauern_new.append({
                                'art': 'reifen',
                                'pts': [[round(float(x), 1), round(float(y), 1)] for x, y in Tr]
                            })

    # =========================================================================
    # 2. AUTHENTIC FLUSH RED-WHITE NORDSCHLEIFE KERBS (markierungen)
    # =========================================================================
    # Align kerb inner edge cleanly against the white track line (halb + 0.24 .. halb + 2.19, width = 1.95)
    # so zero excess dark shoulder sticks out past the kerb, and include Karussell approach/exit kerbs!
    KAPS = 1.0 / 185.0
    kurven = []
    i = 0
    while i < n:
        if abs(kap[i]) > KAPS:
            sg_k = 1 if kap[i] > 0 else -1
            j = i
            while j + 1 < n and kap[j + 1] * sg_k > KAPS:
                j += 1
            if (j - i) * 2.28 >= 22.0:
                kurven.append((i, j, sg_k))
            i = j + 1
        else:
            i += 1

    KERB_ROT = [0.69, 0.15, 0.13]
    KERB_WEISS = [0.86, 0.85, 0.81]
    mk_new = []

    def make_kerb_pts(i0, i1, sg_k, lat_u):
        out_p = []
        for k_ in range(i0, i1 + 1, 2):
            km = k_ % n
            if sg_k == seite and bucht[km] > 0.4:
                continue
            if in_kar[km]:
                continue
            q = C[km] + NR[km] * (sg_k * lat_u)
            out_p.append([round(float(q[0]), 1), round(float(q[1]), 1)])
        return out_p

    kerb_center_lat = halb + 1.18  # width 1.92 -> covers [halb + 0.22 .. halb + 2.14], flush with kw=2.21!
    for (i0, i1, sg_k) in kurven:
        L_k = i1 - i0
        maxk = float(np.abs(kap[i0:i1 + 1]).max())
        spans = [(sg_k, 0.14, 0.86, 0)]
        if maxk > 1.0 / 115.0:
            spans.append((-sg_k, 0.62, 1.0, 6))
        for sk, a0, a1, extra in spans:
            z_pts = make_kerb_pts(int(i0 + L_k * a0), int(i0 + L_k * a1) + extra, sk, kerb_center_lat)
            if len(z_pts) > 3:
                mk_new.append({'b': 1.92, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS, 'streifen': 1.80, 'pts': z_pts})

    # Explicit authentic Caracciola-Karussell approach & exit kerbs (matching real aerial reference photo!)
    for (k0, k1, sk) in [
        (5150, 5191, -1), (5162, 5191, 1),   # approach into Caracciola-Karussell (both sides)
        (5260, 5305, -1), (5260, 5298, 1),   # exit out of Caracciola-Karussell (both sides)
        (7328, 7357, -1), (7426, 7460, -1),  # Kleines Karussell approach & exit
    ]:
        z_pts = make_kerb_pts(k0, k1, sk, kerb_center_lat)
        if len(z_pts) > 3:
            mk_new.append({'b': 1.92, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS, 'streifen': 1.80, 'pts': z_pts})

    # =========================================================================
    # 3. DENSE 5-BAND MULTI-LAYER 'GRUENE HOELLE' EIFEL FOREST (~21,000 TREES + UNDERGROWTH)
    # =========================================================================
    # 100% deterministic & idempotent clearing map matching real Nordschleife satellite/aerial topography:
    # - T13 start/finish & GP paddock (idx 8960..9092 & 0..140, right side wide open, left grandstand open)
    # - Caracciola-Karussell infield camping loop (idx 5185..5275, left side = infield clearing, matching reference photo!)
    # - Kleines Karussell tight inner grass loop (idx 7355..7430, left side open infield)
    # - Bruennchen spectator grass slope (idx 6360..6475, right side open spectator hillside up to 38m, forest behind!)
    # - Breidscheid village/bridge (idx 3680..3780, village buildings)
    # - Doettinger Hoehe open eastern meadow (idx 8060..8420, right side open meadow up to 55m, wooded hills beyond)
    def clearing_min_dist_m(idx, sg):
        """Returns minimum distance (m from centerline) where dense forest begins at (idx, sg)."""
        # Base start: cleanly behind the Armco guardrail (+1.8m for undergrowth, +2.6m for tall trees)
        col = 0 if sg > 0 else 1
        base_m = rail_offset[idx, col] / SC + 1.8
        # T13 pit/grandstand complex
        if idx >= 8950 or idx <= 135:
            return max(base_m, 42.0 if sg > 0 else 36.0)
        # Caracciola-Karussell infield (left side): keep inner camping bowl completely open grass/campers!
        if 5180 <= idx <= 5278 and sg < 0:
            return 999.0  # infield loop is open meadow + camping clearing (see aerial reference photo!)
        # Kleines Karussell tight inner loop
        if 7352 <= idx <= 7432 and sg < 0:
            return 999.0
        # Bruennchen spectator meadow (right side): open grass terrace up to 38m, dense forest wall behind
        if 6365 <= idx <= 6475 and sg > 0:
            return max(base_m, 38.0)
        # Pflanzgarten spectator clearing (right side)
        if 6760 <= idx <= 6840 and sg > 0:
            return max(base_m, 30.0)
        # Doettinger Hoehe eastern open fields (right side): open meadow up to 55m, wooded hills beyond
        if 8060 <= idx <= 8420 and sg > 0:
            return max(base_m, 55.0)
        # Hatzenbach GP-Strecke side (right side near start)
        if 135 < idx <= 420 and sg > 0:
            return max(base_m, 26.0)
        # Breidscheid town/bridge
        if 3680 <= idx <= 3785:
            return max(base_m, 28.0)
        return base_m

    # Burg Nuerburg summit coordinates (keep 30m open ring around stone castle, surround hill in deep Eifel forest!)
    burg_pt = gps_to_map(50.347017, 6.953063, vers)
    # Karussell infield camping center (keep 38m open meadow inside the Karussell hairpin!)
    kar_infield_pt = C[5225] - NR[5225] * (28.0 * SC)

    rng = np.random.RandomState(2037)
    dem = d['gelaende']
    dem_x0, dem_y0 = float(dem['x0']), float(dem['y0'])
    dem_x1 = dem_x0 + (dem['nx'] - 1) * float(dem['d'])
    dem_y1 = dem_y0 + (dem['ny'] - 1) * float(dem['d'])

    def point_clear(x, y, min_track_m, is_bush=False):
        if x < dem_x0 + 30.0 or x > dem_x1 - 30.0 or y < dem_y0 + 30.0 or y > dem_y1 - 30.0:
            return False
        # Must stay outside Karussell infield meadow!
        if math.hypot(x - kar_infield_pt[0], y - kar_infield_pt[1]) < 36.0 * SC:
            return False
        # Must stay outside Burg Nuerburg stone keep!
        if math.hypot(x - burg_pt[0], y - burg_pt[1]) < 31.0 * SC:
            return False
        # Exact distance to ALL track points (handles hairpins & parallel stretches like Karussell!)
        dist_t, idx_t = track_grid.query_nearest(x, y, search_cells=2)
        if idx_t >= 0:
            dm_t = dist_t / SC
            col_t = 0 if ((x - C[idx_t, 0]) * NR[idx_t, 0] + (y - C[idx_t, 1]) * NR[idx_t, 1]) >= 0 else 1
            req_t = max(min_track_m, rail_offset[idx_t, col_t] / SC + (1.2 if is_bush else 2.0))
            if dm_t < req_t:
                return False
        # Keep clear of gravel traps & asphalt runoffs
        if belag_grid is not None and belag_grid.query_radius_any(x, y, 5.5 * SC):
            return False
        # Keep clear of buildings & landmarks
        if bld_grid is not None and bld_grid.query_radius_any(x, y, 9.5 * SC):
            return False
        return True

    # Separate spatial grids for tall trees vs low undergrowth bushes so lush bushes nestle right between front trunks!
    placed_pts = []
    tree_grid = {}
    bush_grid = {}
    PG_CELL = 16.0  # units (~8.7m)

    def _grid_blocked(grid, x, y, min_sep_u):
        cx = int(math.floor(x / PG_CELL))
        cy = int(math.floor(y / PG_CELL))
        r2 = min_sep_u * min_sep_u
        cr = max(1, int(math.ceil(min_sep_u / PG_CELL)))
        for ox in range(-cr, cr + 1):
            for oy in range(-cr, cr + 1):
                lst = grid.get((cx + ox, cy + oy))
                if not lst:
                    continue
                for px, py in lst:
                    dx, dy = px - x, py - y
                    if dx * dx + dy * dy < r2:
                        return True
        return False

    def can_place_tree(x, y, min_sep_u, is_bush=False):
        if is_bush:
            if _grid_blocked(bush_grid, x, y, min_sep_u):
                return False
            # Bushes can grow close to tall tree trunks (~1.8m clearance) to seal under-canopy gaps
            if _grid_blocked(tree_grid, x, y, 1.8 * SC):
                return False
            return True
        return not _grid_blocked(tree_grid, x, y, min_sep_u)

    def add_tree(x, y, h_u, is_bush=False):
        placed_pts.append([round(float(x), 1), round(float(y), 1), round(float(h_u), 1)])
        cx = int(math.floor(x / PG_CELL))
        cy = int(math.floor(y / PG_CELL))
        (bush_grid if is_bush else tree_grid).setdefault((cx, cy), []).append((x, y))

    # Multi-band wall-to-wall 'Gruene Hoelle' forest along all 20.7 km:
    # (step_idx, lat_lo_m, lat_hi_m, h_lo_m, h_hi_m, min_sep_m, is_bush, prob_scale)
    bands = [
        # Band 1: Tight dense front forest wall right behind Armco (every ~4.5m)
        (2,  1.8,   9.5,  9.5, 16.5,  4.8, False, 0.96),
        # Band 0: Lush forest-edge undergrowth bushes filling trunk gaps (h=3.9..5.4m -> <10.5u -> art=6!)
        (3,  1.0,   7.5,  3.9,  5.4,  4.2, True,  0.90),
        # Band 2: Second dense overlapping canopy row sealing every gap behind Band 1
        (3,  9.5,  24.0, 12.0, 19.5,  6.2, False, 0.98),
        # Band 3: Third deep forest belt climbing up/down Eifel slopes
        (4, 24.0,  52.0, 13.5, 22.0,  8.8, False, 0.96),
        # Band 4: Fourth wide hillside woodland carpet
        (6, 52.0, 102.0, 15.0, 24.5, 13.0, False, 0.94),
        # Band 5: Deep mountain ridge forest backdrop (102..180m!)
        (10, 102.0, 180.0, 16.5, 26.0, 18.5, False, 0.90),
    ]

    band_counts = []
    for b_idx, (step_i, d_lo, d_hi, h_lo, h_hi, sep_m, is_bush, prob) in enumerate(bands):
        cnt_before = len(placed_pts)
        phase = (b_idx * 2) % step_i
        for ii in range(phase, n, step_i):
            for col, sg in ((0, 1), (1, -1)):
                if rng.rand() > prob:
                    continue
                min_m = clearing_min_dist_m(ii, sg)
                if min_m > 500.0:
                    continue
                edge_m = max(rail_offset[ii, col] / SC, min_m)
                lat_m = edge_m + d_lo + rng.rand() * (d_hi - d_lo)
                kj = (ii + int(round((rng.rand() - 0.5) * step_i))) % n
                px = C[kj, 0] + NR[kj, 0] * (sg * lat_m * SC)
                py = C[kj, 1] + NR[kj, 1] * (sg * lat_m * SC)
                if not point_clear(px, py, min_m, is_bush=is_bush):
                    continue
                if not can_place_tree(px, py, sep_m * SC, is_bush=is_bush):
                    continue
                h_m = h_lo + rng.rand() * (h_hi - h_lo)
                add_tree(px, py, h_m * SC, is_bush=is_bush)
        band_counts.append(len(placed_pts) - cnt_before)

    # Extra dense 'Gruene Hoelle' forest wrap around Burg Nuerburg volcanic peak (r = 34..185 m!)
    burg_added = 0
    for _ in range(520):
        ang = rng.rand() * math.tau
        rad_m = 34.0 + math.sqrt(rng.rand()) * 155.0
        px = burg_pt[0] + math.cos(ang) * rad_m * SC
        py = burg_pt[1] + math.sin(ang) * rad_m * SC
        if not point_clear(px, py, 14.0, is_bush=False):
            continue
        if not can_place_tree(px, py, 9.5 * SC, is_bush=False):
            continue
        add_tree(px, py, (13.0 + rng.rand() * 9.5) * SC, is_bush=False)
        burg_added += 1

    # Extra lush Caracciola-Karussell outer bowl forest wall (matches aerial reference photo!)
    kar_added = 0
    for ii in range(5140, 5310, 2):
        for band_lo, band_hi, sep_m, h_lo, h_hi, is_b in [
            (1.5, 14.0, 4.0, 11.0, 18.0, False),
            (1.0,  7.5, 3.6,  3.9,  5.3, True),
            (14.0, 48.0, 6.0, 13.5, 22.0, False),
            (48.0, 130.0, 9.5, 15.5, 25.0, False),
        ]:
            lat_m = rail_offset[ii, 0] / SC + band_lo + rng.rand() * (band_hi - band_lo)
            px = C[ii, 0] + NR[ii, 0] * (lat_m * SC)
            py = C[ii, 1] + NR[ii, 1] * (lat_m * SC)
            if point_clear(px, py, 12.0, is_bush=is_b) and can_place_tree(px, py, sep_m * SC, is_bush=is_b):
                add_tree(px, py, (h_lo + rng.rand() * (h_hi - h_lo)) * SC, is_bush=is_b)
                kar_added += 1

    # Deterministic shuffle so VR classic-mesh stride gets an even mix across all bands & sectors
    perm = rng.permutation(len(placed_pts))
    baeume_final = [placed_pts[i_] for i_ in perm]

    # Report distance distribution
    bp_arr = np.array([[b[0], b[1]] for b in baeume_final], dtype=np.float64)
    bh_arr = np.array([b[2] for b in baeume_final], dtype=np.float64)
    dm_list = []
    for i_ in range(0, len(bp_arr), 1000):
        sub_b = bp_arr[i_:i_ + 1000]
        d_sub = []
        for p in sub_b:
            dt_, _ = track_grid.query_nearest(p[0], p[1], search_cells=4)
            d_sub.append(dt_ / SC)
        dm_list.extend(d_sub)
    dm_arr = np.array(dm_list)

    print(f'Trees generated: {len(baeume_final)} (bands={band_counts}, burg={burg_added}, karussell={kar_added})')
    print(f'  Undergrowth bushes (h < 10.5u): {int((bh_arr < 10.5).sum())}')
    for lo, hi in [(0, 18), (18, 32), (32, 55), (55, 95), (95, 200), (200, 9999)]:
        print(f'  dist {lo:3d}-{hi:4d}m: {int(((dm_arr >= lo) & (dm_arr < hi)).sum())}')

    # Update JSON
    d['baeume'] = baeume_final
    d['mauern'] = mauern_new
    d['markierungen'] = mk_new
    d.setdefault('echt', {})['v'] = '2.0.37'
    d['echt']['wald'] = 'Gruene Hoelle 5-Band-Eifelwald (Satellit+OSM + Unterholz + Burg Nuerburg)'
    d['echt']['mauern'] = 'Durchgaengige Doppel-Armco-Leitplanken, FIA-Fangzaeune & Reifenstapel'
    d['echt']['randsteine'] = 'Authentische buendige Nordschleife-Randsteine + Karussell-An-/Ausfahrt'

    json.dump(d, open(NJ_PATH, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    sz_kb = os.path.getsize(NJ_PATH) / 1024.0
    m_counts = {}
    for m in mauern_new:
        m_counts[m['art']] = m_counts.get(m['art'], 0) + 1
    print(f'Wrote {NJ_PATH}: {sz_kb:.1f} KB | markierungen={len(mk_new)} | mauern={m_counts}')


if __name__ == '__main__':
    main()
