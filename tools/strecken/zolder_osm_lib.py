"""Gemeinsame OSM-Helfer fuer Zolder (v1.8.63): Projektion, Polygone, Baumorte aus Wald und Baumreihen.
Daten: (c) OpenStreetMap contributors, ODbL. Abfrage (Overpass, bbox 50.975,5.235,51.005,5.285, out geom):
  way/relation natural=wood und landuse=forest, way natural=tree_row, node natural=tree, way barrier, way building,
  way landuse/natural Flaechen (Wasser, Wiese)."""
import json, math
import numpy as np


def lade(pfad):
    return json.load(open(pfad, encoding='utf-8'))['elements']


def projektion(KX, KY, LAT0, LON0, SC, VERS):
    """lat/lon-Liste -> Karteneinheiten (wie die Mittellinie: Meter mal SC minus Versatz)."""
    def f(g):
        return np.array([((p['lon'] - LON0) * KX * SC - VERS[0], -(p['lat'] - LAT0) * KY * SC - VERS[1]) for p in g])
    return f


def im_polygon(P, poly):
    """Ray-Casting, P: (n,2), poly: (m,2); gibt bool-Feld zurueck."""
    x, y = P[:, 0], P[:, 1]
    inside = np.zeros(len(P), bool)
    px, py = poly[:, 0], poly[:, 1]
    j = len(poly) - 1
    for i in range(len(poly)):
        cond = ((py[i] > y) != (py[j] > y)) & (x < (px[j] - px[i]) * (y - py[i]) / (py[j] - py[i] + 1e-12) + px[i])
        inside ^= cond
        j = i
    return inside


def flaechen(elems, proj, filt):
    """Liste von (aussen, [innen...]) Ringen (Karteneinheiten) fuer Elemente, die filt(tags) erfuellen."""
    res = []
    for e in elems:
        t = e.get('tags', {})
        if not filt(t):
            continue
        if e['type'] == 'way' and 'geometry' in e and len(e['geometry']) > 3:
            res.append((proj(e['geometry']), []))
        elif e['type'] == 'relation':
            aussen = []; innen = []
            for m in e.get('members', []):
                g = m.get('geometry')
                if not g or len(g) < 4 or (g[0]['lat'], g[0]['lon']) != (g[-1]['lat'], g[-1]['lon']):
                    continue
                (innen if m.get('role') == 'inner' else aussen).append(proj(g))
            for a in aussen:
                res.append((a, innen))
    return res


def wald_baeume(pfad, P1, pit0, pit1, SC, VERS, HALB_M, KX, KY, LAT0, LON0, n_max=450, weit_m=130.0):
    """Baumorte [x, y, hoch] in Karteneinheiten aus Waldflaechen und Baumreihen; Abstand zur Mittellinie mindestens 19 m
    (30 m an der Boxengasse), nicht in Gebaeuden, nicht in Wasser; die naechsten zur Bahn zuerst (Dichtedeckel n_max)."""
    elems = lade(pfad)
    proj = projektion(KX, KY, LAT0, LON0, SC, VERS)
    rng = np.random.RandomState(1845)
    wald = flaechen(elems, proj, lambda t: t.get('landuse') == 'forest' or t.get('natural') == 'wood')
    haus = flaechen(elems, proj, lambda t: 'building' in t)
    wasser = flaechen(elems, proj, lambda t: t.get('natural') == 'water')
    M = P1 * SC - VERS                       # Mittellinie in Karteneinheiten (1 m Abstand)
    pitm = np.zeros(len(M), bool)
    pitm[max(0, pit0 - 25):pit1 + 25] = True
    cand = []
    step = 12.0 * SC                           # Gitterweite (Einheiten)
    lo = M.min(0) - weit_m * SC; hi = M.max(0) + weit_m * SC
    for aussen, innen in wald:
        mn = np.maximum(aussen.min(0), lo); mx = np.minimum(aussen.max(0), hi)
        if mx[0] <= mn[0] or mx[1] <= mn[1]:
            continue
        gx, gy = np.meshgrid(np.arange(mn[0], mx[0], step), np.arange(mn[1], mx[1], step))
        Q = np.c_[gx.ravel(), gy.ravel()] + rng.uniform(-0.4, 0.4, (gx.size, 2)) * step
        if not len(Q):
            continue
        ok = im_polygon(Q, aussen)
        for h in innen:
            ok &= ~im_polygon(Q, h)
        cand.append(Q[ok])
    # Baumreihen
    for e in elems:
        t = e.get('tags', {})
        if e['type'] == 'way' and t.get('natural') == 'tree_row' and 'geometry' in e:
            L = proj(e['geometry']); s = np.r_[0, np.cumsum(np.hypot(*np.diff(L, axis=0).T))]
            if s[-1] < 1:
                continue
            u = np.arange(0, s[-1], 8.0 * SC)
            cand.append(np.c_[np.interp(u, s, L[:, 0]), np.interp(u, s, L[:, 1])])
    if not cand:
        return []
    Q = np.vstack(cand)
    # Abstand zur Mittellinie
    d = np.full(len(Q), 1e9); pit = np.zeros(len(Q), bool)
    for i in range(0, len(M), 2):
        dd = np.hypot(Q[:, 0] - M[i, 0], Q[:, 1] - M[i, 1])
        better = dd < d
        d = np.where(better, dd, d); pit = np.where(better, pitm[i], pit)
    dm = d / SC
    ok = (dm >= np.where(pit, 30.0, 19.0)) & (dm <= weit_m)
    for a, _ in haus + wasser:
        pad = 6 * SC
        sel = np.nonzero(ok & (Q[:, 0] > a[:, 0].min() - pad) & (Q[:, 0] < a[:, 0].max() + pad) & (Q[:, 1] > a[:, 1].min() - pad) & (Q[:, 1] < a[:, 1].max() + pad))[0]
        if len(sel):
            nah = im_polygon(Q[sel], a)
            for k in range(0, len(a), 1):   # Abstand zu den Ecken: Baeume nicht dicht an Waenden
                nah |= np.hypot(Q[sel, 0] - a[k, 0], Q[sel, 1] - a[k, 1]) < pad
            ok[sel[nah]] = False
    Q = Q[ok]; dm = dm[ok]
    if len(Q) > n_max:
        order = np.argsort(dm * (0.6 + rng.uniform(0, 0.8, len(dm))))
        Q = Q[order[:n_max]]
    hoch = (9.0 + rng.uniform(0, 8.0, len(Q))) * SC
    return [[round(float(x), 1), round(float(y), 1), round(float(h), 1)] for (x, y), h in zip(Q, hoch)]
