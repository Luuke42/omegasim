#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Den Formelwagen "NEW F1 CAR 2026 NEW CAR" (Abu Saif, Sketchfab, CC BY 4.0) fuer die virtuelle Fahrt umwandeln.

BESTELLT (04.12.2026): "Add the F1 car" (Zip mit scene.gltf, scene.bin, license.txt).

    python tools/f1_auto.py <ordner mit scene.gltf> [--kennung formel26]

Das Modell bringt keine Texturen mit, nur drei Materialien (zwei Carbon, ein Gummi) und 1,6 Mio. Dreiecke in 112 Teilen.
tools/glb_auto.py passt dafuer nicht (Rollen nach Materialnamen, Texturen aus dem Modell). Dieses Skript:
  - laesst die Lage (die Nase zeigt im glTF nach +z, +x links; die breiteren Reifen sind die hinteren), skaliert mit SKAL auf Formel-Masse (Radstand ~3,4 m, Breite
    ~1,9 m wie das Reglement 2026) und setzt den Ursprung in die Mitte der Laenge, die Reifen-Unterkante auf y = 0;
  - laesst Kleinteile weg (Schrauben, Radnaben-Innenleben, die Kamera an der Nasenspitze mit 90 000 Dreiecken) und
    vereinfacht jedes Teil nach seiner Flaeche (fast_simplification, Quadrik) auf zusammen ~ZIEL Dreiecke;
  - teilt den Aufbau in Lack (Rolle karosserie, eigene Textur mit eigenen UVs, also Lackfarbe und Lackierungen) und
    Carbon (Rolle anbau, dunkel): Carbon sind der Unterboden, Stangen (Querlenker, Spiegelarme) und die Flaechen dicht
    ueber dem Boden; der Rest ist Lack. Die Lackierung selbst darf weitere Flaechen schwarz malen;
  - baut die UVs des Lacks neu (Atlas): Dreiecke nach der Hauptrichtung ihrer Normale in Karten, jede Karte flach
    projiziert und in eine quadratische Textur gepackt. Gemalt wird je Texel nach dem Ort am Auto (wie
    tools/mustang_livree.py), deshalb sind die Lackierungen hier Funktionen von x, y, z;
  - nimmt das linke Rad jeder Achse (Reifen und Radabdeckung) als Einheitsrad (siehe tools/glb_auto.py); die Reifen
    bekommen eine eigene Flanken-Textur mit dem Fantasie-Schriftzug FRANELLI (wie beim Porsche, 1.7.102);
  - Leuchten: Formelwagen haben keine Scheinwerfer. Die Regenleuchte hinten an der Crashstruktur ist das Ruecklicht und
    Bremslicht; die Punkte fuer "Scheinwerfer" liegen in der Nasenspitze (verdeckt), damit der Lichtkegel nachts bleibt.
Schreibt img/autos/<kennung>/: auto.json, auto.bin, formel26_*.jpg, shadow.png. Danach:
    python tools/modell_perf.py img/autos/formel26 28000
    python tools/vorschau_bilder.py img/autos/formel26
Keine Markennamen, keine Team-Logos; die Farben der Lackierungen sind frei erfunden bzw. nur grob an Farbschemen angelehnt.
"""
import io
import json
import os
import struct
import sys

import numpy as np
import fast_simplification
import trimesh
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from glb_auto import schatten_bauen  # noqa: E402

SKAL = 1.17          # Modell -> Meter: Radstand 2,93 -> 3,43 m, Breite 1,62 -> 1,90 m
ZIEL = 150000        # Dreiecke gesamt (volle Fassung)
N_LACK = 2048        # Kantenlaenge der Lack-Textur
UEBER = 2            # Ueberabtastung beim Malen
KNICK = np.cos(np.radians(38))   # Normalen glaetten bis zu diesem Knickwinkel


# ---- Laden ------------------------------------------------------------------------------------------
def lade(ordner):
    sc = trimesh.load(os.path.join(ordner, 'scene.gltf'), force='scene', process=False)
    roh = []
    for knoten in sc.graph.nodes_geometry:
        T, g = sc.graph[knoten]
        m = sc.geometry[g]
        v = trimesh.transform_points(m.vertices, T) * SKAL   # Nase zeigt schon nach +z (die breiteren Reifen sind hinten)
        roh.append({'name': knoten.split('_')[0], 'mat': m.visual.material.name, 'v': v, 'f': np.asarray(m.faces, np.int64)})
    alle = np.vstack([s['v'] for s in roh])
    zc = (alle[:, 2].min() + alle[:, 2].max()) / 2
    y0 = alle[:, 1].min()
    out = []
    for s in roh:
        v = s['v'] - np.array([0.0, y0, zc])
        if np.linalg.norm(v.max(0) - v.min(0)) < 0.06:
            continue   # Schrauben, Ventile
        P = np.round(v / 1e-5).astype(np.int64)
        _, idx, inv = np.unique(P, axis=0, return_index=True, return_inverse=True)
        f = inv.ravel()[s['f']]
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        # Im Modell zeigen viele Dreiecke verkehrt herum (Normale nach innen): je zusammenhaengendem Stueck einheitlich
        # drehen und nach aussen richten, sonst werden sie im Licht schwarz und die Normalen heben sich auf.
        tm = trimesh.Trimesh(v[idx], f, process=False)
        trimesh.repair.fix_normals(tm, multibody=True)
        f = np.asarray(tm.faces, np.int64)
        out.append({'name': s['name'], 'mat': s['mat'], 'v': v[idx], 'f': f})
    return out


def flaeche(v, f):
    return float(np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1).sum() / 2)


def vereinfache(v, f, ziel):
    if ziel >= len(f) * 0.9:
        return v, f
    p, fa = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_reduction=1 - ziel / len(f))
    return p.astype(np.float64), fa.astype(np.int64)


# ---- Normalen mit Knickkanten -------------------------------------------------------------------------
def ecken_normalen(v, f):
    """Je Dreiecksecke eine Normale: geglaettet, ausser an Kanten schaerfer als der Knickwinkel."""
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    vn = np.zeros_like(v)
    for k in range(3):
        np.add.at(vn, f[:, k], fn)
    vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12
    fnn = fn / (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12)
    cn = np.zeros((len(f), 3, 3))
    flach = np.zeros((len(f), 3), bool)
    for k in range(3):
        d = (vn[f[:, k]] * fnn).sum(1)
        flach[:, k] = d < KNICK
        cn[:, k] = np.where(flach[:, k, None], fnn, vn[f[:, k]])
    return cn, flach, fnn


def indiziert(pos, nrm, uv, schluessel):
    """Ecken je Dreieck (n,3,...) mit gleichem Schluessel zusammenlegen -> (V(8 Werte), F)."""
    s = schluessel.reshape(len(schluessel) * 3, -1)
    _, idx, inv = np.unique(s, axis=0, return_index=True, return_inverse=True)
    V = np.concatenate([pos.reshape(-1, 3), nrm.reshape(-1, 3), uv.reshape(-1, 2)], axis=1)[idx]
    return V, inv.ravel().reshape(-1, 3)


# ---- Lack / Carbon --------------------------------------------------------------------------------------
def ist_stange(v):
    e = np.sort(v.max(0) - v.min(0))
    return e[1] < 0.1 and e[2] > 0.3


def lack_maske(teil, fnn, mitte):
    """True = Lack. Unterboden, Stangen und bodennahe Flaechen (Mitte unter 13 cm) sind Carbon."""
    if teil['name'] == 'floor' or ist_stange(teil['v']):
        return np.zeros(len(fnn), bool)
    return mitte[:, 1] > 0.13


# ---- UV-Atlas ---------------------------------------------------------------------------------------------
def karten(f, fnn):
    """Dreiecke in Karten: gleiche Hauptrichtung der Normale (6 Richtungen) und ueber Kanten verbunden."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    achse = np.argmax(np.abs(fnn), axis=1)
    richt = achse * 2 + (np.take_along_axis(fnn, achse[:, None], 1)[:, 0] < 0)
    # Nachbarn ueber gemeinsame Kanten
    kanten = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    kanten.sort(axis=1)
    dreieck = np.tile(np.arange(len(f)), 3)
    _, kid = np.unique(kanten, axis=0, return_inverse=True)
    kid = kid.ravel()
    o = np.argsort(kid, kind='stable')
    ks, ds = kid[o], dreieck[o]
    gleich = ks[1:] == ks[:-1]
    a, b = ds[:-1][gleich], ds[1:][gleich]
    # Glaetten: einzelne Dreiecke mit anderer Richtung als alle Nachbarn uebernehmen die haeufigste Nachbarrichtung
    for _ in range(3):
        zaehl = np.zeros((len(f), 6), np.int32)
        np.add.at(zaehl, (a, richt[b]), 1)
        np.add.at(zaehl, (b, richt[a]), 1)
        eigen = zaehl[np.arange(len(f)), richt]
        best = zaehl.argmax(1)
        wechsel = (eigen == 0) & (zaehl.max(1) >= 2)
        richt = np.where(wechsel, best, richt)
    zus = richt[a] == richt[b]
    g = coo_matrix((np.ones(int(zus.sum())), (a[zus], b[zus])), shape=(len(f), len(f)))
    _, lab = connected_components(g, directed=False)
    return richt, lab


def projiziere(p, richt):
    """3D -> 2D je Hauptrichtung (Meter)."""
    ax = richt // 2
    if ax == 0:
        return p[..., [2, 1]]
    if ax == 1:
        return p[..., [0, 2]]
    return p[..., [0, 1]]


def atlas(pos, richt, lab, N):
    """UVs (n,3,2) fuer die Dreiecke: jede Karte flach projiziert, Regal-Packen in [0,1]^2."""
    karten_ids = np.unique(lab)
    q = np.zeros(pos.shape[:2] + (2,))
    boxen = []
    for k in karten_ids:
        sel = np.where(lab == k)[0]
        p2 = projiziere(pos[sel], richt[sel[0]])
        lo = p2.reshape(-1, 2).min(0)
        p2 = p2 - lo
        q[sel] = p2
        hi = p2.reshape(-1, 2).max(0)
        boxen.append((k, sel, hi[0], hi[1]))
    rand = 3.0   # Texel Abstand zwischen den Karten
    gesamt = sum((w + 1e-3) * (h + 1e-3) for _, _, w, h in boxen)

    def packen(s):
        reihen = sorted(boxen, key=lambda b: -b[3])
        x = y = hoehe = 0.0
        lage = {}
        for k, sel, w, h in reihen:
            bw, bh = w * s + rand, h * s + rand
            if bw > N:
                return None
            if x + bw > N:
                x, y, hoehe = 0.0, y + hoehe, 0.0
            if y + bh > N:
                return None
            lage[k] = (x + rand / 2, y + rand / 2)
            x += bw
            hoehe = max(hoehe, bh)
        return lage
    s = N / np.sqrt(gesamt) * 0.98
    lage = packen(s)
    while lage is None:
        s *= 0.97
        lage = packen(s)
    for k, sel, w, h in boxen:
        ox, oy = lage[k]
        q[sel] = (q[sel] * s + np.array([ox, oy])) / N
    print('Atlas: %d Karten, %.0f Texel je Meter' % (len(boxen), s))
    return q, s


# ---- Malen -----------------------------------------------------------------------------------------------
def karte_raster(pos, nrm, uv, N):
    """Fuer jedes Texel Ort und Normale am Auto (wie tools/mustang_livree.py karte)."""
    P = np.zeros((N, N, 3), np.float32)
    Nn = np.zeros((N, N, 3), np.float32)
    m = np.zeros((N, N), bool)
    for t in range(len(pos)):
        px = uv[t, :, 0] * N - 0.5
        py = uv[t, :, 1] * N - 0.5
        x0, x1 = max(0, int(np.floor(px.min())) - 1), min(N - 1, int(np.ceil(px.max())) + 1)
        y0, y1 = max(0, int(np.floor(py.min())) - 1), min(N - 1, int(np.ceil(py.max())) + 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1, dtype=np.float64), np.arange(y0, y1 + 1, dtype=np.float64))
        (ax, bx, cx), (ay, by, cy) = px, py
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-12:
            continue
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
        l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
        l3 = 1 - l1 - l2
        r = -0.6 / max(1.0, abs(den) ** 0.5)
        inn = (l1 >= r) & (l2 >= r) & (l3 >= r)
        if not inn.any():
            continue
        w = np.stack([l1[inn], l2[inn], l3[inn]], axis=1)
        yy, xx = ys[inn].astype(int), xs[inn].astype(int)
        P[yy, xx] = w @ pos[t]
        qn = w @ nrm[t]
        Nn[yy, xx] = qn / (np.linalg.norm(qn, axis=1, keepdims=True) + 1e-9)
        m[yy, xx] = True
    return P, Nn, m


def auffuellen(bild, m):
    """Leere Texel bekommen die Farbe des naechsten gemalten Texels (gegen Naehte bei Mipmaps)."""
    from scipy.ndimage import distance_transform_edt
    _, (iy, ix) = distance_transform_edt(~m, return_indices=True)
    return bild[iy, ix]


def malen(P, Nn, m, farbfn, N):
    bild = np.zeros(P.shape, np.float32)
    bild[:] = (40, 40, 44)
    bild[m] = farbfn(P[m], Nn[m])
    bild = auffuellen(bild, m)
    return Image.fromarray(np.clip(bild, 0, 255).astype(np.uint8)).resize((N, N), Image.LANCZOS)


def hex3(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)


def glatt(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mischen(c, maske, farbe):
    """maske 0..1 (weich) -> c Richtung farbe."""
    return c * (1 - maske[:, None]) + farbe[None, :] * maske[:, None]


# Orte am Wagen (nach dem Umwandeln, Meter; +z vorn, Ursprung Mitte der Laenge, Boden y = 0):
#   Nasenspitze z +2.7 (y ~0.3), Frontfluegel z +1.95..+2.78 (y < 0.46), Vorderachse z +1.52, Spiegel z +0.3..+0.6,
#   Cockpit z 0..+0.6, Ueberrollbuegel/Airbox z -0.3..-0.5 (y bis 1.12), Haifischflosse x ~0, z -0.45..-1.75,
#   Hinterachse z -1.91, Diffusor z -1.8..-2.5, Heckfluegel z -2.1..-2.78 (y 0.6..0.9), Seitenkaesten |x| 0.3..0.75.
def zonen(p, n):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    ax = np.abs(x)
    Z = {}
    Z['oben'] = n[:, 1] > 0.55
    Z['seite'] = np.abs(n[:, 0]) > 0.55
    Z['fluegelV'] = (z > 1.9) & (y < 0.47) & (ax > 0.16)          # Frontfluegel ohne die Nase
    Z['endplatteV'] = Z['fluegelV'] & (ax > 0.8)
    Z['fluegelH'] = (z < -2.05) & (y > 0.5)                        # Heckfluegel samt Endplatten
    Z['endplatteH'] = Z['fluegelH'] & (ax > 0.45)
    Z['nase'] = (z > 0.9) & (ax < 0.2) & (y > 0.2)
    Z['finne'] = (ax < 0.03) & (z < -0.55) & (z > -1.8) & (y > 0.72)
    Z['airbox'] = (z < -0.15) & (z > -0.65) & (y > 0.86) & (ax < 0.22)
    Z['seitenkasten'] = (ax > 0.28) & (z > -1.5) & (z < 0.75) & (y < 0.8)
    return Z


def farbe_original(p, n):
    """Nachtblau mit roten Flaechen und gelber Nasenspitze (frei erfunden, nur grob an 2026er Farbschemen angelehnt)."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    Z = zonen(p, n)
    navy, rot, gelb = hex3('#18204a'), hex3('#cf1230'), hex3('#f3c21a')
    c = np.tile(navy, (len(p), 1))
    # breiter roter Pfeil am Seitenkasten, nach hinten spitz zulaufend
    breite = 0.03 + 0.10 * glatt(-1.4, 0.4, z)
    c = mischen(c, glatt(0.012, 0.0, np.abs(y - 0.45 - 0.08 * z) - breite) * Z['seitenkasten'], rot)
    # gelbe Nasenspitze, dahinter eine rote Kante
    c = mischen(c, glatt(2.36, 2.4, z) * Z['nase'], gelb)
    c = mischen(c, (glatt(2.26, 2.29, z) - glatt(2.33, 2.36, z)).clip(0, 1) * Z['nase'], rot)
    # rote Endplatten hinten und vorn, gelbe Oberkante an der Airbox, rote Kante der Flosse
    c = mischen(c, Z['endplatteH'].astype(np.float32), rot)
    c = mischen(c, Z['endplatteV'].astype(np.float32), rot)
    c = mischen(c, (Z['airbox'] & (y > 1.02)).astype(np.float32), gelb)
    c = mischen(c, (Z['finne'] & (y > 0.96 + 0.06 * (z + 0.55))).astype(np.float32), rot)
    return c


def farbe_papaya(p, n):
    """Papaya mit dunkelblauen Flaechen (frei erfunden)."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    Z = zonen(p, n)
    papaya, blau = hex3('#ff7f0e'), hex3('#0d1d3b')
    c = np.tile(papaya, (len(p), 1))
    c = mischen(c, glatt(0.47, 0.42, y + 0.05 * z) * Z['seitenkasten'], blau)      # Seitenkasten unten blau
    c = mischen(c, (Z['fluegelH'] & ~Z['endplatteH']).astype(np.float32), blau)
    c = mischen(c, Z['fluegelV'].astype(np.float32) * (1 - Z['endplatteV']), blau)
    c = mischen(c, Z['airbox'].astype(np.float32), blau)
    c = mischen(c, glatt(0.03, 0.02, np.abs(x)) * Z['nase'] * Z['oben'], blau)     # Mittellinie der Nase
    c = mischen(c, glatt(2.5, 2.55, z) * Z['nase'], blau)
    return c


def farbe_rosso(p, n):
    """Rot mit weissen Akzenten und schwarzem Fluegel (frei erfunden)."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    Z = zonen(p, n)
    rot, weiss, schwarz = hex3('#c41230'), hex3('#f1f1ee'), hex3('#151516')
    c = np.tile(rot, (len(p), 1))
    c = mischen(c, glatt(0.02, 0.0, np.abs(z + 0.25 * (y - 0.5) - 0.62) - 0.04) * Z['seitenkasten'], weiss)
    c = mischen(c, Z['endplatteH'].astype(np.float32), weiss)
    c = mischen(c, (Z['fluegelH'] & ~Z['endplatteH']).astype(np.float32), schwarz)
    c = mischen(c, glatt(2.45, 2.5, z) * Z['nase'], weiss)
    c = mischen(c, Z['finne'].astype(np.float32), weiss)
    return c


def farbe_silber(p, n):
    """Silber mit tuerkisem Band und schwarzem Heck (frei erfunden)."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    Z = zonen(p, n)
    silber, schwarz, tuerkis = hex3('#9ba1a8'), hex3('#141516'), hex3('#00b5a5')
    c = np.tile(silber, (len(p), 1))
    k = z + 0.9 * (y - 0.5)                                   # schraege Grenze, oben weiter hinten
    c = mischen(c, glatt(-0.55, -0.7, k), schwarz)
    c = mischen(c, glatt(0.025, 0.0, np.abs(k + 0.45) - 0.05), tuerkis)
    c = mischen(c, Z['endplatteH'].astype(np.float32), tuerkis)
    c = mischen(c, Z['endplatteV'].astype(np.float32), tuerkis)
    return c


def farbe_neutral(p, n):
    return np.full((len(p), 3), 225, np.float32)


LIVREES = [('papaya', 'Papaya / Blau', farbe_papaya), ('rosso', 'Rot / Weiß', farbe_rosso), ('silber', 'Silber / Türkis', farbe_silber)]


# ---- Reifen ---------------------------------------------------------------------------------------------------
def reifen_uv(e, nrm):
    """Einheitsrad-Ecken (n,3,3), Normalen (n,3,3) -> UV (n,3,2). u laeuft um den Umfang (zweimal in der Textur,
    damit Dreiecke an der Naht nicht zurueckspringen), v: Aussenflanke 0..0,45 nach dem Radius, sonst 0,75."""
    r = np.hypot(e[..., 1], e[..., 2])
    u = (np.arctan2(e[..., 1], e[..., 2]) / (2 * np.pi)) % 1.0 * 0.5
    spring = (u.max(1) - u.min(1)) > 0.25
    versetzt = np.zeros(u.shape, bool)
    versetzt[spring] = u[spring] < 0.25
    u[versetzt] += 0.5
    aussen = (nrm[..., 0] > 0.5) & (e[..., 0] > 0)
    v = np.where(aussen, np.clip((0.5 - r) / 0.2, 0, 1) * 0.45, 0.75)
    return np.stack([u, v], axis=-1), versetzt


def reifen_textur(pfad, schrift):
    W, H = 2048, 256
    im = Image.new('RGB', (W, H), (22, 22, 24))
    d = ImageDraw.Draw(im)
    d.rectangle([0, int(H * 0.5), W, H], fill=(26, 26, 27))
    try:
        font = ImageFont.truetype('arialbd.ttf', 34)
    except OSError:
        font = ImageFont.load_default()
    # Flanke: v 0 = Lauffläche aussen (r 0,5), v 0,45 = r 0,3. Schrift im Band r 0,44..0,48 (v 0,045..0,135)
    for k in range(4):   # zwei Umlaeufe je Haelfte der Textur
        for j, txt in enumerate(schrift):
            x = (k * 2 + j) * W / 8 + 40
            d.text((x, int(H * 0.035)), txt, fill=(236, 196, 40), font=font)
    d.line([0, int(H * 0.16), W, int(H * 0.16)], fill=(200, 168, 36), width=3)
    im.save(pfad, quality=90)


# ---- Hauptteil -------------------------------------------------------------------------------------------------
def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    quelle = sys.argv[1]
    kennung = sys.argv[sys.argv.index('--kennung') + 1] if '--kennung' in sys.argv else 'formel26'
    ziel = os.path.join(REPO, 'img', 'autos', kennung)
    if quelle == '--farben':
        z = np.load(os.environ['F1_ZWISCHEN'])
        texturen(ziel, kennung, z['P'].astype(np.float32), z['N'].astype(np.float32), z['M'])
        return 0
    os.makedirs(ziel, exist_ok=True)
    teile_roh = lade(quelle)

    # Raeder: Reifen (Gummi) je Achse, linke Seite; Radabdeckungen (Carbon, ganz aussen in der Radmitte)
    gummi = [t for t in teile_roh if 'Rubber' in t['mat']]
    achsen = {}
    for t in gummi:
        v = t['v'][t['v'][:, 0] > 0]
        lo, hi = v.min(0), v.max(0)
        ax = 'vorn' if (lo[2] + hi[2]) / 2 > 0 else 'hinten'
        achsen[ax] = {'mitte': (lo + hi) / 2, 'radius': float((hi[1] - lo[1]) / 2), 'breite': float(hi[0] - lo[0])}

    def im_rad(v):
        for ax, A in achsen.items():
            c, R = A['mitte'], A['radius']
            d = np.hypot(v[:, 1] - c[1], v[:, 2] - c[2])
            if (d < R * 1.02).all() and (np.abs(np.abs(v[:, 0]) - abs(c[0])) < A['breite'] * 0.7).all():
                return ax
        return None

    aufbau, raeder, weg = [], [], 0
    for t in teile_roh:
        if 'Rubber' in t['mat']:
            raeder.append(('reifen', t))
            continue
        ax = im_rad(t['v'])
        if ax is not None:
            lo, hi = t['v'].min(0), t['v'].max(0)
            if hi[0] > 0.8 and lo[0] < -0.8:      # Radabdeckung (beide Seiten in einem Teil)
                raeder.append(('abdeckung', t))
            else:
                weg += len(t['f'])               # Naben, Bremsen, Muttern: drehen nicht mit, kaum sichtbar
            continue
        aufbau.append(t)
    print('Weggelassen (Radinneres):', weg, 'Dreiecke')

    A = sum(flaeche(t['v'], t['f']) for t in aufbau)
    budget = ZIEL - 16000
    ecken, indizes, teile = [], [], []

    def anhaengen(name, rolle, gruppe, tex, V, F, achse=None):
        # Grosse Teile in Stuecke <= 65535 Ecken teilen (Uint16-Indizes je Teil ab ecke0)
        start = 0
        while start < len(F):
            ende = len(F)
            while True:
                benutzt = np.unique(F[start:ende])
                if len(benutzt) <= 65535:
                    break
                ende = start + (ende - start) * 2 // 3
            Fs = F[start:ende]
            benutzt = np.unique(Fs)
            neu = -np.ones(len(V), np.int64)
            neu[benutzt] = np.arange(len(benutzt))
            e0, i0 = sum(len(e) for e in ecken), sum(len(i) for i in indizes)
            ecken.append(V[benutzt].astype(np.float32))
            indizes.append(neu[Fs].reshape(-1).astype(np.uint16))
            tt = {'name': name, 'rolle': rolle, 'gruppe': gruppe, 'tex': tex, 'ecke0': int(e0), 'ecken': int(len(benutzt)),
                  'index0': int(i0), 'indizes': int(Fs.size)}
            if achse:
                tt['achse'] = achse
            teile.append(tt)
            start = ende

    # Aufbau vereinfachen und in Lack / Carbon teilen
    L_pos, L_nrm, L_fnn = [], [], []
    C_pos, C_nrm = [], []
    for t in aufbau:
        n = len(t['f'])
        z = max(min(n, 260), int(budget * flaeche(t['v'], t['f']) / A))
        v, f = vereinfache(t['v'], t['f'], z)
        cn, flach, fnn = ecken_normalen(v, f)
        pos = v[f]
        mitte = pos.mean(1)
        lm = lack_maske(t, fnn, mitte)
        L_pos.append(pos[lm]); L_nrm.append(cn[lm]); L_fnn.append(fnn[lm])
        C_pos.append(pos[~lm]); C_nrm.append(cn[~lm])
    L_pos, L_nrm, L_fnn = np.concatenate(L_pos), np.concatenate(L_nrm), np.concatenate(L_fnn)
    C_pos, C_nrm = np.concatenate(C_pos), np.concatenate(C_nrm)
    print('Lack', len(L_pos), 'Carbon', len(C_pos), 'Dreiecke')

    # Lack: Karten ueber gemeinsame Ecken (Positionen zusammenlegen fuer die Nachbarschaft)
    P = np.round(L_pos.reshape(-1, 3) / 1e-5).astype(np.int64)
    _, pinv = np.unique(P, axis=0, return_inverse=True)
    Lf = pinv.ravel().reshape(-1, 3)
    richt, lab = karten(Lf, L_fnn)
    uv, dichte = atlas(L_pos, richt, lab, N_LACK)
    schl = np.concatenate([np.repeat(lab[:, None], 3, 1)[..., None], Lf[..., None],
                           np.round(L_nrm * 1000).astype(np.int64)], axis=2)
    V, F = indiziert(L_pos, L_nrm, uv, schl)
    anhaengen('F1_Lack', 'karosserie', 'auto', kennung + '_lack.jpg', V, F)

    # Carbon: UV 0 (einfarbige Textur)
    P = np.round(C_pos.reshape(-1, 3) / 1e-5).astype(np.int64)
    _, cinv = np.unique(P, axis=0, return_inverse=True)
    Cf = cinv.ravel().reshape(-1, 3)
    schl = np.concatenate([Cf[..., None], np.round(C_nrm * 1000).astype(np.int64)], axis=2)
    V, F = indiziert(C_pos, C_nrm, np.zeros(C_pos.shape[:2] + (2,)), schl)
    anhaengen('F1_Carbon', 'anbau', 'auto', kennung + '_carbon.jpg', V, F)

    # Raeder als Einheitsrad (linke Seite, Aussenseite +x)
    for art, t in raeder:
        for ax, Aa in achsen.items():
            c, R, B = Aa['mitte'], Aa['radius'], Aa['breite']
            v = t['v']
            sel = (v[:, 0] > 0) & (np.abs(v[:, 2] - c[2]) < R * 1.3)
            fm = sel[t['f']].all(1)
            if not fm.any():
                continue
            f = t['f'][fm]
            benutzt = np.unique(f)
            neu = -np.ones(len(v), np.int64)
            neu[benutzt] = np.arange(len(benutzt))
            vv, ff = v[benutzt], neu[f]
            vv, ff = vereinfache(vv, ff, 3600 if art == 'reifen' else 700)
            e = np.column_stack(((vv[:, 0] - c[0]) / B, (vv[:, 1] - c[1]) / (2 * R), (vv[:, 2] - c[2]) / (2 * R)))
            cn, flach, fnn = ecken_normalen(vv, ff)       # Normalen in Metern, dann gegen die Skalierung
            cn = cn * np.array([B, 2 * R, 2 * R])
            cn /= np.linalg.norm(cn, axis=2, keepdims=True) + 1e-12
            pos = e[ff]
            if art == 'reifen':
                uvr, versetzt = reifen_uv(pos, cn)
                # Ecken teilen, nur an der Naht (versetzt) und an Knickkanten getrennt: so bleibt der Reifen ein Netz
                schl = np.concatenate([ff[..., None], np.round(cn * 1000).astype(np.int64), versetzt[..., None]], axis=2)
                Vr, Fr = indiziert(pos, cn, uvr, schl)
                anhaengen('Reifen ' + ax, 'rad', 'rad', kennung + '_reifen.jpg', Vr, Fr, ax)
            else:
                schl = np.concatenate([ff[..., None], np.round(cn * 1000).astype(np.int64)], axis=2)
                Vr, Fr = indiziert(pos, cn, np.zeros(pos.shape[:2] + (2,)), schl)
                anhaengen('Radabdeckung ' + ax, 'rad', 'rad', kennung + '_felge.jpg', Vr, Fr, ax)

    # Regenleuchte: kleines Kaestchen hinten an der Crashstruktur
    allep = np.concatenate([L_pos.reshape(-1, 3), C_pos.reshape(-1, 3)])
    mitte = allep[(np.abs(allep[:, 0]) < 0.06) & (allep[:, 1] > 0.15) & (allep[:, 1] < 0.45)]
    zh = float(mitte[:, 2].min())
    yh = float(np.median(mitte[mitte[:, 2] < zh + 0.04][:, 1]))
    box = trimesh.creation.box(extents=(0.07, 0.045, 0.012))
    bv = box.vertices + np.array([0, yh, zh - 0.004])
    bf = np.asarray(box.faces)
    cn, _, _ = ecken_normalen(bv, bf)
    schl = np.concatenate([bf[..., None], np.round(cn * 1000).astype(np.int64)], axis=2)
    Vb, Fb = indiziert(bv[bf], cn, np.full(bf.shape + (2,), 0.5), schl)
    anhaengen('Regenleuchte', 'ruecklicht', 'auto', kennung + '_regenlicht.jpg', Vb, Fb)

    E = np.concatenate(ecken)
    I = np.concatenate(indizes)

    # Masse
    lo, hi = allep.min(0), allep.max(0)
    vz, hz = float(achsen['vorn']['mitte'][2]), float(achsen['hinten']['mitte'][2])
    radstand = vz - hz
    rv_, rh_ = achsen['vorn'], achsen['hinten']
    nase = float(allep[(np.abs(allep[:, 0]) < 0.05)][:, 2].max())
    yn = float(np.median(allep[(np.abs(allep[:, 0]) < 0.05) & (allep[:, 2] > nase - 0.15)][:, 1]))
    physik = {
        # Formelwagen 2026: 768 kg Mindestgewicht samt Fahrer, Abtrieb ~3,5 m^2 (ClA), Gewicht 45 / 55
        'masse': 800.0, 'schwerpunktHoehe': 0.27, 'radstand': round(radstand, 4),
        'a': round(radstand * 0.55, 4), 'b': round(radstand * 0.45, 4),
        'vorderachse': round(vz, 4), 'hinterachse': round(hz, 4),
        'laenge': round(float(hi[2] - lo[2]), 3), 'breite': round(float(hi[0] - lo[0]), 3), 'hoehe': round(float(hi[1] - lo[1]), 3),
        'massenVerteilung': 0.75, 'lenkGrad': 22.0, 'bremsVorn': 0.56, 'cx': 0.85, 'stirnflaeche': 1.45,
        'auftriebVorn': 0.9, 'auftriebHinten': 1.05, 'fluegelVorn': 0.65, 'fluegelHinten': 0.9,
        'leerlauf': 4500.0, 'begrenzer': 15000.0,
        'reifen': {
            'vorn': {'radius': round(rv_['radius'], 4), 'breite': round(rv_['breite'], 4), 'spur': round(2 * float(rv_['mitte'][0]), 4), 'bodenfreiheit': 0.01, 'mu': 1.4},
            'hinten': {'radius': round(rh_['radius'], 4), 'breite': round(rh_['breite'], 4), 'spur': round(2 * float(rh_['mitte'][0]), 4), 'bodenfreiheit': 0.01, 'mu': 1.4},
        },
        'feder': {'vorn': {'k': 200000.0, 'druck': 9000.0, 'zug': 14000.0, 'weg': 0.03, 'stab': 90000.0},
                  'hinten': {'k': 180000.0, 'druck': 8500.0, 'zug': 13000.0, 'weg': 0.03, 'stab': 60000.0}},
        'gefedert': 700.0,
    }
    regen = [[0.012, round(yh, 3), round(zh - 0.01, 3), 0.05], [-0.012, round(yh, 3), round(zh - 0.01, 3), 0.05]]
    meta = {
        'name': 'Formel 2026 (Abu Saif, WIP)', 'kennung': kennung,
        'quelle': '"NEW F1 CAR 2026 NEW CAR" (https://sketchfab.com/3d-models/new-f1-car-2026-new-car-a5bd945a823e43ea958edb930548bd3b) '
                  'von Abu Saif, Sketchfab; umgewandelt mit tools/f1_auto.py (vereinfacht, eigene UVs und Lackierungen)',
        'lizenz': 'CC BY 4.0, siehe LIZENZ.txt',
        'koordinaten': 'm; +x links, +y oben, +z vorn',
        'ecken': int(len(E)), 'indizes': int(len(I)), 'indexAb': int(len(E) * 32), 'schritt': 32,
        'schatten': 'shadow.png',
        # Keine Scheinwerfer: die Punkte liegen in der Nasenspitze (verdeckt), der Lichtkegel bleibt fuer die Nacht.
        'lichter': {'front': [[0.02, round(yn, 3), round(nase - 0.06, 3), 0.03], [-0.02, round(yn, 3), round(nase - 0.06, 3), 0.03]],
                    'rueck': regen, 'brems': [l[:3] + [0.07] for l in regen]},
        # Blick wie die Onboard-Kamera ueber der Airbox (hinter dem Fahrerkopf, Halo und Nase im Bild)
        'haube': {'vor': -0.3, 'hoch': 1.24},
        'physik': physik,
        'livree': {'paint': kennung + '_lack.jpg', 'neutral': kennung + '_lack_neutral.jpg',
                   'list': [{'id': i, 'name': nm, 'tex': kennung + '_livree_' + i + '.jpg'} for i, nm, _ in LIVREES]},
        'teile': teile,
    }
    with open(os.path.join(ziel, 'auto.bin'), 'wb') as f:
        f.write(E.astype('<f4').tobytes())
        f.write(I.astype('<u2').tobytes())
    with io.open(os.path.join(ziel, 'auto.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    schatten_bauen(ziel)

    # Texturen
    Pm, Nm, Mm = karte_raster(L_pos, L_nrm, uv, N_LACK * UEBER)
    if os.environ.get('F1_ZWISCHEN'):   # zum Abstimmen der Lackierungen: Raster merken (python tools/f1_auto.py --farben)
        np.savez(os.environ['F1_ZWISCHEN'], P=Pm.astype(np.float16), N=Nm.astype(np.float16), M=Mm)
    texturen(ziel, kennung, Pm, Nm, Mm)
    print('Ecken', len(E), 'Dreiecke', len(I) // 3, 'Teile', len(teile), 'Laenge', physik['laenge'], 'Radstand', round(radstand, 3),
          'Rad vorn', rv_['radius'], rv_['breite'], 'Rad hinten', rh_['radius'], rh_['breite'])
    return 0


def texturen(ziel, kennung, Pm, Nm, Mm):
    print('Lack-Texel', int(Mm.sum()))
    malen(Pm, Nm, Mm, farbe_original, N_LACK).save(os.path.join(ziel, kennung + '_lack.jpg'), quality=88)
    malen(Pm, Nm, Mm, farbe_neutral, N_LACK).save(os.path.join(ziel, kennung + '_lack_neutral.jpg'), quality=88)
    for i, nm, fn in LIVREES:
        malen(Pm, Nm, Mm, fn, N_LACK).save(os.path.join(ziel, kennung + '_livree_' + i + '.jpg'), quality=88)
    Image.new('RGB', (8, 8), (34, 34, 37)).save(os.path.join(ziel, kennung + '_carbon.jpg'), quality=95)
    Image.new('RGB', (8, 8), (24, 24, 26)).save(os.path.join(ziel, kennung + '_felge.jpg'), quality=95)
    Image.new('RGB', (8, 8), (255, 40, 30)).save(os.path.join(ziel, kennung + '_regenlicht.jpg'), quality=95)
    reifen_textur(os.path.join(ziel, kennung + '_reifen.jpg'), ['FRANELLI', 'F NULLA'])


if __name__ == '__main__':
    sys.exit(main())
