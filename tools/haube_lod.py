#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Erzeugt hochaufloesende Motorhauben-LODs (haube.json / haube.bin in k16) per
kantenbewusster Curved-PN-Triangle-Unterteilung sowie geschaerfte 1024px-Texturen
fuer alle Low-Poly- / Low-Res-Bodenfahrzeuge in OmegaSim.

Aufruf:
    python -B tools/haube_lod.py [--tex] [--force-tex] [<auto-id> ...]
"""
import io
import json
import math
import os
import re
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, 'img', 'autos')
sys.path.insert(0, HERE)
import bin_kompakt as K  # noqa: E402

RALLY_CARS = [
    'rally_205t16', 'rally_alpine', 'rally_celica', 'rally_cosworth', 'rally_delta',
    'rally_e30', 'rally_escort1800', 'rally_evo6', 'rally_fiat131', 'rally_fulvia',
    'rally_impreza', 'rally_mini', 'rally_porsche911', 'rally_quattro', 'rally_r5turbo',
    'rally_rs200', 'rally_s4', 'rally_stratos',
]
SD_CARS = [
    'archerr9', 'boxer96', 'carson96', 'cavallo360', 'fmccentre04', 'fmcgt4',
    'kongei', 'lynx220', 'morley900', 'nsx', 'saxxon', 'spirit300', 'v5r', 'vortexgt',
]
TARGET_CARS = RALLY_CARS + SD_CARS

TEX_TARGETS = (
    [(cid, 'tex.webp') for cid in RALLY_CARS]
    + [('kongei', 'sc-kongei-kk8s.webp'), ('morley900', 'ls2-morley-r900.webp')]
)

INTERIOR_RE = re.compile(r'^INT_|^INTERIOR|^SEAT|^STEER', re.IGNORECASE)
CREASE_COS = math.cos(math.radians(36.0))
CURVATURE_DAMP = 0.75
MAX_VERTS_PER_PART = 60000


def _qkey_pos(p):
    return (int(round(float(p[0]) * 10000.0)),
            int(round(float(p[1]) * 10000.0)),
            int(round(float(p[2]) * 10000.0)))


def _norm3(v):
    ln = float(np.linalg.norm(v))
    if ln < 1e-12:
        return np.array([0.0, 1.0, 0.0], dtype=np.float64)
    return v / ln


def _ekey(ka, kb):
    return (ka, kb) if ka <= kb else (kb, ka)


def _compute_crease_normals(V, T):
    """Flaechennormalen je Dreieck + kantenbewusst verschweisste Ecknormalen (< 36 Grad)."""
    pos = V[:, 0:3].astype(np.float64)
    vn_orig = V[:, 3:6].astype(np.float64)
    f_raw = np.cross(pos[T[:, 1]] - pos[T[:, 0]], pos[T[:, 2]] - pos[T[:, 0]])
    f_area = np.linalg.norm(f_raw, axis=1)
    f_norm = np.where(
        f_area[:, None] > 1e-12,
        f_raw / np.maximum(f_area[:, None], 1e-12),
        np.array([[0.0, 1.0, 0.0]]),
    )
    # Orientierung an vorhandenen Vertexnormalen abgleichen (kein Umklappen bei doppelseitigen Teilen)
    vn_sum = vn_orig[T[:, 0]] + vn_orig[T[:, 1]] + vn_orig[T[:, 2]]
    flip = np.sum(f_norm * vn_sum, axis=1) < 0.0
    f_norm[flip] = -f_norm[flip]

    qpos = [_qkey_pos(p) for p in pos]
    adj = {}
    for fi in range(len(T)):
        if f_area[fi] <= 1e-12:
            continue
        fn = f_norm[fi]
        fa = f_area[fi]
        for k in range(3):
            qk = qpos[int(T[fi, k])]
            adj.setdefault(qk, []).append((fn, fa))

    tri_n = np.empty((len(T), 3, 3), dtype=np.float64)
    for fi in range(len(T)):
        fn = f_norm[fi]
        for k in range(3):
            vi = int(T[fi, k])
            qk = qpos[vi]
            acc = np.zeros(3, dtype=np.float64)
            for ofn, ofa in adj.get(qk, ()):
                if float(np.dot(fn, ofn)) >= CREASE_COS:
                    acc += ofn * ofa
            if np.linalg.norm(acc) < 1e-12:
                acc = vn_orig[vi]
            tri_n[fi, k] = _norm3(acc)
    return qpos, f_norm, f_area, tri_n


def _pn_eval_edge_pos(p0, p1, n0, n1, t, damping=CURVATURE_DAMP):
    """Kubische Bezier-Kurve entlang einer einzelnen PN-Kante (t in [0,1])."""
    w10 = float(np.dot(p1 - p0, n0))
    w01 = float(np.dot(p0 - p1, n1))
    b21 = (2.0 * p0 + p1 - w10 * n0) / 3.0
    b12 = (2.0 * p1 + p0 - w01 * n1) / 3.0
    b21 = (1.0 - damping) * ((2.0 * p0 + p1) / 3.0) + damping * b21
    b12 = (1.0 - damping) * ((2.0 * p1 + p0) / 3.0) + damping * b12
    mt = 1.0 - t
    return (mt * mt * mt) * p0 + 3.0 * (mt * mt * t) * b21 + 3.0 * (mt * t * t) * b12 + (t * t * t) * p1


def _pn_eval_edge_norm(p0, p1, n0, n1, t):
    d = p1 - p0
    denom = float(np.dot(d, d))
    if denom < 1e-10:
        return _norm3((1.0 - t) * n0 + t * n1)
    v = 2.0 * float(np.dot(d, n0 + n1)) / denom
    n11 = _norm3(n0 + n1 - v * d)
    mt = 1.0 - t
    return _norm3((mt * mt) * n0 + 2.0 * (mt * t) * n11 + (t * t) * n1)


def _clamp_y(p_pn, p_lin, tri_max_y, y_lim):
    dy = float(p_pn[1] - p_lin[1])
    out = p_pn.copy()
    if dy < -0.015:
        out[1] = p_lin[1] - 0.015
    elif dy > 0.010:
        out[1] = p_lin[1] + 0.010
    if tri_max_y <= y_lim and out[1] > y_lim:
        out[1] = y_lim
    return out


def _subdivide_part(V, T, z_cam, y_cam, sub_n):
    """Unterteilt Hauben-Zone mit 1-Ring-Uebergangsfaecher ohne T-Junctions oder Risse."""
    n_tris = len(T)
    if n_tris == 0:
        return [(V.astype(np.float32), T.astype(np.int64))]

    y_lim = y_cam - 0.145
    pos = V[:, 0:3].astype(np.float64)
    uvs = V[:, 6:8].astype(np.float64)
    qpos, f_norm, f_area, tri_n = _compute_crease_normals(V, T)

    # Kanten-zu-Dreiecks-Karte fuer rissfreie PN-Kanten (scharfe Falze bleiben linear!)
    edge_faces = {}
    for fi in range(n_tris):
        ks = (qpos[int(T[fi, 0])], qpos[int(T[fi, 1])], qpos[int(T[fi, 2])])
        for a, b in ((0, 1), (1, 2), (2, 0)):
            ek = _ekey(ks[a], ks[b])
            edge_faces.setdefault(ek, []).append((fi, a, b))

    # Bestimme glatte Kanten und gemittelte Kantennormalen
    edge_smooth = {}
    edge_end_n = {}
    for ek, lst in edge_faces.items():
        if len(lst) < 2:
            edge_smooth[ek] = False
            continue
        f0 = lst[0][0]
        fn0 = f_norm[f0]
        ok = True
        for fi, _, _ in lst[1:]:
            if float(np.dot(fn0, f_norm[fi])) < CREASE_COS:
                ok = False
                break
        edge_smooth[ek] = ok
        if ok:
            na = np.zeros(3, dtype=np.float64)
            nb = np.zeros(3, dtype=np.float64)
            for fi, a, b in lst:
                ka = qpos[int(T[fi, a])]
                fa = max(f_area[fi], 1e-12)
                if ka == ek[0]:
                    na += f_norm[fi] * fa
                    nb += f_norm[fi] * fa
                else:
                    nb += f_norm[fi] * fa
                    na += f_norm[fi] * fa
            # Endpunkt-Normalen ueber die Kante hinweg mischen (identisch fuer beide Seiten!)
            n_sum_a = np.zeros(3, dtype=np.float64)
            n_sum_b = np.zeros(3, dtype=np.float64)
            for fi, a, b in lst:
                ka = qpos[int(T[fi, a])]
                if ka == ek[0]:
                    n_sum_a += tri_n[fi, a]
                    n_sum_b += tri_n[fi, b]
                else:
                    n_sum_b += tri_n[fi, a]
                    n_sum_a += tri_n[fi, b]
            edge_end_n[ek] = (_norm3(n_sum_a), _norm3(n_sum_b))

    # Initiale Hauben-Zonen-Maske
    hood_mask = np.zeros(n_tris, dtype=bool)
    for fi in range(n_tris):
        p0, p1, p2 = pos[int(T[fi, 0])], pos[int(T[fi, 1])], pos[int(T[fi, 2])]
        if max(p0[2], p1[2], p2[2]) <= z_cam - 0.55:
            continue
        if max(p0[1], p1[1], p2[1]) <= 0.20:
            continue
        e0 = float(np.linalg.norm(p1 - p0))
        e1 = float(np.linalg.norm(p2 - p1))
        e2 = float(np.linalg.norm(p0 - p2))
        if max(e0, e1, e2) > 0.035:
            hood_mask[fi] = True

    if not np.any(hood_mask):
        return [(V.astype(np.float32), T.astype(np.int64))]

    # Iterativ Dreiecke hochstufen, die >= 2 unterteilte Kanten beruehren (sauberer 1-Ring-Uebergang!)
    sub_edges = set()
    changed = True
    while changed:
        changed = False
        sub_edges.clear()
        for fi in range(n_tris):
            if not hood_mask[fi]:
                continue
            ks = (qpos[int(T[fi, 0])], qpos[int(T[fi, 1])], qpos[int(T[fi, 2])])
            for a, b in ((0, 1), (1, 2), (2, 0)):
                sub_edges.add(_ekey(ks[a], ks[b]))
        for fi in range(n_tris):
            if hood_mask[fi]:
                continue
            ks = (qpos[int(T[fi, 0])], qpos[int(T[fi, 1])], qpos[int(T[fi, 2])])
            cnt = 0
            for a, b in ((0, 1), (1, 2), (2, 0)):
                if _ekey(ks[a], ks[b]) in sub_edges:
                    cnt += 1
            if cnt >= 2:
                hood_mask[fi] = True
                changed = True

    # Vorberechnete Kantenpunkte je unterteilter Kante (garantiert 0 Risse / 0 Spalten!)
    def edge_pts_for(p_a, p_b, n_a, n_b, ka, kb, tri_max_y):
        ek = _ekey(ka, kb)
        flipped = ka > kb
        if edge_smooth.get(ek, False) and ek in edge_end_n:
            ea_n, eb_n = edge_end_n[ek]
            if flipped:
                ea_n, eb_n = eb_n, ea_n
            # Nur an glatten Kanten woelbbar; Endpunkte bleiben exakt p_a/p_b
            pts = []
            for s in range(1, sub_n):
                t = s / sub_n
                p_lin = (1.0 - t) * p_a + t * p_b
                p_pn = _pn_eval_edge_pos(p_a, p_b, ea_n, eb_n, t)
                pts.append(_clamp_y(p_pn, p_lin, tri_max_y, y_lim))
            return pts, True
        return [(1.0 - s / sub_n) * p_a + (s / sub_n) * p_b for s in range(1, sub_n)], False

    # Position+Normale+UV Ausgabebuffer mit Deduplizierung
    chunks = []
    out_v = []
    out_f = []
    vmap = {}

    def flush_chunk():
        nonlocal out_v, out_f, vmap
        if out_f:
            chunks.append((np.asarray(out_v, dtype=np.float32), np.asarray(out_f, dtype=np.int64)))
        out_v = []
        out_f = []
        vmap = {}

    def get_v(p, n, uv):
        key = (
            int(round(float(p[0]) * 10000.0)),
            int(round(float(p[1]) * 10000.0)),
            int(round(float(p[2]) * 10000.0)),
            int(round(float(n[0]) * 1000.0)),
            int(round(float(n[1]) * 1000.0)),
            int(round(float(n[2]) * 1000.0)),
            int(round(float(uv[0]) * 10000.0)),
            int(round(float(uv[1]) * 10000.0)),
        )
        idx = vmap.get(key)
        if idx is not None:
            return idx
        idx = len(out_v)
        vmap[key] = idx
        out_v.append((float(p[0]), float(p[1]), float(p[2]),
                      float(n[0]), float(n[1]), float(n[2]),
                      float(uv[0]), float(uv[1])))
        return idx

    def emit_tri(pa, na, uva, pb, nb, uvb, pc, nc, uvc):
        out_f.append((get_v(pa, na, uva), get_v(pb, nb, uvb), get_v(pc, nc, uvc)))

    for fi in range(n_tris):
        if len(out_v) > MAX_VERTS_PER_PART - (sub_n + 2) * (sub_n + 2):
            flush_chunk()

        i0, i1, i2 = int(T[fi, 0]), int(T[fi, 1]), int(T[fi, 2])
        p0, p1, p2 = pos[i0], pos[i1], pos[i2]
        n0, n1, n2 = tri_n[fi, 0], tri_n[fi, 1], tri_n[fi, 2]
        uv0, uv1, uv2 = uvs[i0], uvs[i1], uvs[i2]
        k0, k1, k2 = qpos[i0], qpos[i1], qpos[i2]
        tri_max_y = max(float(p0[1]), float(p1[1]), float(p2[1]))

        if not hood_mask[fi]:
            # Pruefe 1-Ring-Uebergang: genau 1 Kante unterteilt -> sauber auffaechern
            sub_k = None
            for e_idx, (a, b, c) in enumerate(((0, 1, 2), (1, 2, 0), (2, 0, 1))):
                ka, kb = (k0, k1, k2)[a], (k0, k1, k2)[b]
                if _ekey(ka, kb) in sub_edges:
                    sub_k = (a, b, c)
                    break
            if sub_k is None:
                emit_tri(p0, n0, uv0, p1, n1, uv1, p2, n2, uv2)
            else:
                a, b, c = sub_k
                ps = (p0, p1, p2); ns = (n0, n1, n2); us = (uv0, uv1, uv2); ks = (k0, k1, k2)
                pa, pb, pc = ps[a], ps[b], ps[c]
                na, nb, nc = ns[a], ns[b], ns[c]
                ua, ub, uc = us[a], us[b], us[c]
                mid_pts, _ = edge_pts_for(pa, pb, na, nb, ks[a], ks[b], tri_max_y)
                ring_p = [pa] + mid_pts + [pb]
                ring_n = [na] + [_pn_eval_edge_norm(pa, pb, na, nb, s / sub_n) for s in range(1, sub_n)] + [nb]
                ring_u = [ua] + [(1.0 - s / sub_n) * ua + (s / sub_n) * ub for s in range(1, sub_n)] + [ub]
                for s in range(sub_n):
                    emit_tri(ring_p[s], ring_n[s], ring_u[s],
                             ring_p[s + 1], ring_n[s + 1], ring_u[s + 1],
                             pc, nc, uc)
            continue

        # Vollstaendiges Curved PN-Dreieck mit exakt rissfreien Kantenpunkten!
        e01_p, sm01 = edge_pts_for(p0, p1, n0, n1, k0, k1, tri_max_y)
        e12_p, sm12 = edge_pts_for(p1, p2, n1, n2, k1, k2, tri_max_y)
        e20_p, sm20 = edge_pts_for(p2, p0, n2, n0, k2, k0, tri_max_y)

        # Kubische Kontrollpunkte fuer das Innere (gedaempft, damit flache Hauben nicht aufblaehen)
        def bcp(pa, pb, na, sm):
            if not sm:
                return (2.0 * pa + pb) / 3.0
            w = float(np.dot(pb - pa, na))
            bp = (2.0 * pa + pb - w * na) / 3.0
            return (1.0 - CURVATURE_DAMP) * ((2.0 * pa + pb) / 3.0) + CURVATURE_DAMP * bp

        b210 = bcp(p0, p1, n0, sm01); b120 = bcp(p1, p0, n1, sm01)
        b021 = bcp(p1, p2, n1, sm12); b012 = bcp(p2, p1, n2, sm12)
        b102 = bcp(p2, p0, n2, sm20); b201 = bcp(p0, p2, n0, sm20)
        E_avg = (b210 + b120 + b021 + b012 + b102 + b201) / 6.0
        V_avg = (p0 + p1 + p2) / 3.0
        b111 = E_avg + (E_avg - V_avg) * 0.5

        def ncp(pa, pb, na, nb, sm):
            if not sm:
                return _norm3(na + nb)
            d = pb - pa
            denom = float(np.dot(d, d))
            if denom < 1e-10:
                return _norm3(na + nb)
            v = 2.0 * float(np.dot(d, na + nb)) / denom
            return _norm3(na + nb - v * d)

        n110 = ncp(p0, p1, n0, n1, sm01)
        n011 = ncp(p1, p2, n1, n2, sm12)
        n101 = ncp(p2, p0, n2, n0, sm20)

        # Baryzentrisches Gitter (i + j <= sub_n), i entlang v1, j entlang v2
        grid_v = {}
        for i in range(sub_n + 1):
            for j in range(sub_n + 1 - i):
                k = sub_n - i - j
                w = k / sub_n; u = i / sub_n; v = j / sub_n
                p_lin = w * p0 + u * p1 + v * p2
                uv = w * uv0 + u * uv1 + v * uv2
                if j == 0 and 0 < i < sub_n:
                    p = e01_p[i - 1]
                    n = _pn_eval_edge_norm(p0, p1, n0, n1, u) if sm01 else _norm3(w * n0 + u * n1)
                elif k == 0 and 0 < j < sub_n:
                    p = e12_p[j - 1]
                    n = _pn_eval_edge_norm(p1, p2, n1, n2, v) if sm12 else _norm3(u * n1 + v * n2)
                elif i == 0 and 0 < k < sub_n:
                    p = e20_p[k - 1]
                    n = _pn_eval_edge_norm(p2, p0, n2, n0, w) if sm20 else _norm3(v * n2 + w * n0)
                elif i == 0 and j == 0:
                    p, n = p0, n0
                elif j == 0 and k == 0:
                    p, n = p1, n1
                elif i == 0 and k == 0:
                    p, n = p2, n2
                else:
                    p_pn = (
                        (w * w * w) * p0 + (u * u * u) * p1 + (v * v * v) * p2
                        + 3.0 * (w * w * u) * b210 + 3.0 * (w * u * u) * b120
                        + 3.0 * (u * u * v) * b021 + 3.0 * (u * v * v) * b012
                        + 3.0 * (v * v * w) * b102 + 3.0 * (v * w * w) * b201
                        + 6.0 * (w * u * v) * b111
                    )
                    p = _clamp_y(p_pn, p_lin, tri_max_y, y_lim)
                    n = _norm3(
                        (w * w) * n0 + (u * u) * n1 + (v * v) * n2
                        + 2.0 * (w * u) * n110 + 2.0 * (u * v) * n011 + 2.0 * (v * w) * n101
                    )
                grid_v[(i, j)] = get_v(p, n, uv)

        for i in range(sub_n):
            for j in range(sub_n - i):
                v00 = grid_v[(i, j)]
                v10 = grid_v[(i + 1, j)]
                v01 = grid_v[(i, j + 1)]
                out_f.append((v00, v10, v01))
                if i + j + 1 < sub_n:
                    v11 = grid_v[(i + 1, j + 1)]
                    out_f.append((v10, v11, v01))

    flush_chunk()
    return chunks


def _count_hood_tris(meta, E, I):
    z_cam = meta.get('haube', {}).get('vor', 0.5)
    cnt = 0
    for t in meta.get('teile', []):
        if t.get('gruppe') != 'auto':
            continue
        if INTERIOR_RE.search(t.get('name', '')):
            continue
        e0, ec, i0, ic = t['ecke0'], t['ecken'], t['index0'], t['indizes']
        V = E[e0:e0 + ec]
        T = I[i0:i0 + ic].astype(np.int64).reshape(-1, 3)
        for fi in range(len(T)):
            p0, p1, p2 = V[T[fi, 0], :3], V[T[fi, 1], :3], V[T[fi, 2], :3]
            if max(p0[2], p1[2], p2[2]) > z_cam - 0.55 and max(p0[1], p1[1], p2[1]) > 0.20:
                if max(float(np.linalg.norm(p1 - p0)), float(np.linalg.norm(p2 - p1)), float(np.linalg.norm(p0 - p2))) > 0.035:
                    cnt += 1
    return cnt


def process_car(cid):
    cdir = os.path.join(AUTOS, cid)
    aj = os.path.join(cdir, 'auto.json')
    ab = os.path.join(cdir, 'auto.bin')
    if not (os.path.isfile(aj) and os.path.isfile(ab)):
        print(f'SKIP {cid}: missing auto.json/bin')
        return 0

    meta, E, I = K.lesen(aj, ab)
    z_cam = float(meta.get('haube', {}).get('vor', 0.5))
    y_cam = float(meta.get('haube', {}).get('hoch', 1.1))
    ht = _count_hood_tris(meta, E, I)
    sub_n = 4 if ht < 420 else (3 if ht < 1400 else 2)

    all_E = []
    all_I = []
    new_teile = []
    e_off = 0
    i_off = 0

    for t in meta.get('teile', []):
        e0, ec, i0, ic = t['ecke0'], t['ecken'], t['index0'], t['indizes']
        V = E[e0:e0 + ec]
        T = I[i0:i0 + ic].astype(np.int64).reshape(-1, 3)
        is_ext_auto = (t.get('gruppe') == 'auto') and not INTERIOR_RE.search(t.get('name', ''))
        if is_ext_auto and len(T) > 0:
            chunks = _subdivide_part(V, T, z_cam, y_cam, sub_n)
        else:
            chunks = [(V.astype(np.float32), T.astype(np.int64))]

        for ci, (cV, cT) in enumerate(chunks):
            nt = dict(t)
            if len(chunks) > 1:
                nt['name'] = f"{t['name']}_h{ci}"
            nt['ecke0'] = int(e_off)
            nt['ecken'] = int(len(cV))
            nt['index0'] = int(i_off)
            nt['indizes'] = int(len(cT) * 3)
            all_E.append(cV)
            all_I.append(cT.reshape(-1).astype(np.uint16))
            e_off += len(cV)
            i_off += len(cT) * 3
            new_teile.append(nt)

    E_out = np.vstack(all_E)
    I_out = np.concatenate(all_I)
    h_meta = {
        'ecken': int(len(E_out)),
        'indizes': int(len(I_out)),
        'indexAb': int(len(E_out) * 14),
        'teile': new_teile,
    }
    h_meta, h_bytes = K.packen(h_meta, E_out, I_out)

    hj = os.path.join(cdir, 'haube.json')
    hb = os.path.join(cdir, 'haube.bin')
    old_sz = os.path.getsize(hb) if os.path.isfile(hb) else 0
    with io.open(hb, 'wb') as f:
        f.write(h_bytes)
    with io.open(hj, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(h_meta, f, ensure_ascii=False, indent=1)

    if meta.get('haubeLod') != 'haube':
        raw_meta = json.load(io.open(aj, encoding='utf-8'))
        raw_meta['haubeLod'] = 'haube'
        with io.open(aj, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(raw_meta, f, ensure_ascii=False, indent=1)

    delta = len(h_bytes) - old_sz
    print(f'  {cid:<18} hood_src={ht:>4} N={sub_n} | tris: {len(I)//3:>5} -> {len(I_out)//3:>6} | haube.bin={len(h_bytes)/1024:>6.1f} KB (delta={delta/1024:+.1f} KB)')
    return delta


def upscale_texture(cid, fname, force=False):
    path = os.path.join(AUTOS, cid, fname)
    if not os.path.isfile(path):
        print(f'  TEX SKIP {cid}/{fname}: missing')
        return 0
    im = Image.open(path)
    orig_size = im.size
    old_bytes = os.path.getsize(path)
    if max(orig_size) >= 1024 and not force:
        print(f'  TEX OK   {cid}/{fname}: already {orig_size[0]}x{orig_size[1]} ({old_bytes/1024:.1f} KB)')
        return 0

    has_alpha = (im.mode in ('RGBA', 'LA'))
    alpha = im.split()[-1] if has_alpha else None
    rgb = im.convert('RGB')

    w, h = rgb.size
    while max(w, h) < 1024:
        nw = min(1024, w * 2)
        nh = min(1024, h * 2)
        rgb = rgb.resize((nw, nh), Image.LANCZOS)
        if alpha is not None:
            alpha = alpha.resize((nw, nh), Image.LANCZOS)
        w, h = nw, nh

    # Nur Luminanz-Kanal sanft schaerfen (keine Farbsaeume oder Ringe!)
    ycbcr = rgb.convert('YCbCr')
    y, cb, cr = ycbcr.split()
    y = y.filter(ImageFilter.UnsharpMask(radius=1.1, percent=115, threshold=4))
    rgb_out = Image.merge('YCbCr', (y, cb, cr)).convert('RGB')

    if alpha is not None:
        rgb_out = Image.merge('RGBA', rgb_out.split() + (alpha,))
    rgb_out.save(path, 'WEBP', quality=86, method=6)
    new_bytes = os.path.getsize(path)
    delta = new_bytes - old_bytes
    print(f'  TEX UP   {cid}/{fname}: {orig_size[0]}x{orig_size[1]} -> {w}x{h} | {old_bytes/1024:.1f} KB -> {new_bytes/1024:.1f} KB (delta={delta/1024:+.1f} KB)')
    return delta


def main():
    args = sys.argv[1:]
    do_tex = '--tex' in args
    force_tex = '--force-tex' in args
    cars = [a for a in args if not a.startswith('--')]
    if not cars:
        cars = TARGET_CARS

    print(f'Building curved PN-Triangle haube.bin LODs for {len(cars)} cars...')
    mesh_delta = 0
    for cid in cars:
        mesh_delta += process_car(cid)
    print(f'Total haube.bin delta: {mesh_delta / (1024 * 1024):+.2f} MB')

    tex_delta = 0
    if do_tex:
        print(f'Upscaling low-res livery base textures ({len(TEX_TARGETS)} targets)...')
        for cid, fname in TEX_TARGETS:
            if cid in cars:
                tex_delta += upscale_texture(cid, fname, force=force_tex)
        print(f'Total texture delta: {tex_delta / (1024 * 1024):+.2f} MB')

    print(f'GRAND TOTAL DELTA: {(mesh_delta + tex_delta) / (1024 * 1024):+.2f} MB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
