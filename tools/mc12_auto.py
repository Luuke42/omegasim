#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""2005 Maserati MC12 GT1 (CC BY 4.0, Dave Love SketchFab) fuer OmegaSim umwandeln.

Aufruf (aus dem Repo):
    python tools/mc12_auto.py <pfad/zu/scene.gltf>

Erzeugt img/autos/mc12gt1/ im App-Format (auto.json, auto.bin, bereinigte WebP-Texturen,
shadow.png, LIZENZ.txt). Behandelt KHR_texture_transform der Karosserie-UVs (body.007 /
body_2.007), dreht die V-Koordinate auf App-Konvention (Zeile 0 = v 0), entfernt alle
Marken-/Sponsoren-Logos auf Reifen, Felgen, Sonnenblendstreifen und Kleinteilen und
schreibt realistische FIA-GT1-Fahrdaten (6.0 l V12, 1150 kg, Mittelmotor-Balance).

Danach ausfuehren:
    python tools/mc12_livree.py
    python tools/modell_perf.py img/autos/mc12gt1 35000
    python tools/bin_kompakt.py img/autos/mc12gt1
    python tools/vorschau_bilder.py img/autos/mc12gt1
"""
import io
import json
import os
import struct
import sys

import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
KENNUNG = 'mc12gt1'
ZIEL = os.path.join(REPO, 'img', 'autos', KENNUNG)
MAX_TEX = 1024

# Materialname -> Rolle; None = weglassen (Innenraum-Kleinteile, unscharfe Felgen, Marken-Embleme).
ROLLEN = {
    'body.007': 'karosserie',
    'body_2.007': 'karosserie',
    'window.005': 'glas',
    'glass.005': 'scheinwerferglas',
    'detail_glass_clear.005': 'scheinwerferglas',
    'head_light.005': 'licht',
    'detail_glass_amber.005': 'licht',
    'tail_light_lod0.005': 'licht',
    'detail_glass_red.005': 'licht',
    'reverse_light_lod0.003': 'licht',
    'textured_reflector.005': 'licht',
    'reflector.003': 'licht',
    'maserati_mc12_rim.007': 'rad',
    'generic_tyre.007': 'rad',
    'generic_tread.007': 'rad',
    'misc.007': 'anbau',
    'chrome.007': 'anbau',
    'matte_colors.007': 'anbau',
    'black.007': 'anbau',
    'rubber_trim.007': 'anbau',
    'frame.007': 'anbau',
    'grille1_alpha.005': 'anbau',
    'undercarriage.007': 'anbau',
    'carbon_fiber.007': 'anbau',
    'black_glass.007': 'anbau',
    'plastic2.007': 'anbau',
    'banner_ext.007': 'anbau',
    'mirrorLeft.005': 'anbau',
    'mirrorRight.005': 'anbau',
    # Minimaler dunkler Cockpit-/Motorraum-Kern, damit bei transparenten Scheiben nichts hohl wirkt
    'carbon_fiber_no_env.005': 'anbau',
    'headliner.005': 'anbau',
    'top.003': 'anbau',
}


def kette_khr_transform(gltf_path):
    """Liest KHR_texture_transform je Materialname aus scene.gltf."""
    g = json.load(open(gltf_path, encoding='utf-8'))
    out = {}
    for m in g.get('materials', []):
        pbr = m.get('pbrMetallicRoughness') or {}
        bct = pbr.get('baseColorTexture') or {}
        ext = (bct.get('extensions') or {}).get('KHR_texture_transform')
        if ext:
            out[m['name']] = ext
    return out


def schatten_bauen(ziel):
    w, h = 128, 256
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([18, 16, w - 18, h - 16], radius=28, fill=205)
    im = im.filter(ImageFilter.GaussianBlur(12))
    rgba = Image.merge('RGBA', (Image.new('L', (w, h), 0),) * 3 + (im,))
    rgba.save(os.path.join(ziel, 'shadow.png'), optimize=True)


def bild_skalieren(im, max_px=MAX_TEX):
    if max(im.size) > max_px:
        s = max_px / max(im.size)
        im = im.resize((max(1, int(im.size[0] * s)), max(1, int(im.size[1] * s))), Image.LANCZOS)
    return im


def speichere_webp(im, pfad, alpha=False, quality=86):
    im = bild_skalieren(im)
    if alpha:
        im.convert('RGBA').save(pfad, 'WEBP', quality=quality, method=6)
    else:
        im.convert('RGB').save(pfad, 'WEBP', quality=quality, method=6)


def reifen_bereinigen(im):
    """Entfernt MICHELIN-Schriftzug und Figur von der Reifenflanke; dezenter dunkler Rennreifen."""
    arr = np.asarray(im.convert('RGB')).astype(np.float32)
    # Helle/farbige Aufdrucke auf der dunklen Flanke (RGB-Durchschnitt > 42 oder Farbstich) uebermalen
    hell = (arr.mean(axis=2) > 40) | ((arr.max(axis=2) - arr.min(axis=2)) > 14)
    # Mit sauberem dunklem Reifengummi + leichtem radialen Verlauf ersetzen
    gummi = np.array([22.0, 22.0, 24.0], dtype=np.float32)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.hypot((xx - w * 0.5) / (w * 0.5), (yy - h * 0.5) / (h * 0.5))
    # Sehr dezente, unbeschriftete Seitenwand-Rippe
    rippe = np.where((r > 0.72) & (r < 0.80), 4.0, 0.0)[..., None]
    sauber = np.clip(gummi + rippe, 0, 255)
    arr[hell] = sauber[hell]
    out = Image.fromarray(arr.astype(np.uint8), 'RGB')
    return out.filter(ImageFilter.GaussianBlur(0.6))


def felge_bereinigen(im):
    """Entfernt O-Z RACING / FORGED Schrift von der Felgen-Textur (sauberes dunkles Gunmetal)."""
    im = im.convert('RGB')
    arr = np.asarray(im).astype(np.float32)
    h, w = arr.shape[:2]
    # Schrift liegt als dunkle Buchstaben auf grauem Felgenkranz/Nabenring:
    # Felgenkranz ist einheitliches Grau (~64..74); kleine dunkle Schriftpixel glaetten wir lokal.
    # Bereich der Felgenfront (oben/links/Mitte), Nabe (Zentrum) und Zentralverschluss unten rechts bleiben erhalten.
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.hypot((xx - w * 0.5) / (w * 0.5), (yy - h * 0.5) / (h * 0.5))
    # Nabenring-Schrift (r 0.22..0.38) und Aussenkranz-Schrift (r 0.80..0.96, links unten)
    schriftring = ((r > 0.21) & (r < 0.39)) | ((r > 0.78) & (r < 0.96) & (xx < w * 0.45) & (yy > h * 0.62))
    dunkel = arr.mean(axis=2) < 56
    # Felgenspeichen-Zwischenraeume sind fast schwarz (< 12), die Schrift liegt bei 18..55 auf ~68 Grau
    schrift = schriftring & dunkel & (arr.mean(axis=2) > 10)
    # In der Nabenring-Zone sanft auf den umgebenden Felgenton heben
    felgenton = np.array([70.0, 72.0, 76.0], dtype=np.float32)
    arr[schrift] = felgenton
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB')


def misc_bereinigen(im):
    """Behaelt nur echte Hardware-Elemente (Carbon-Gitter, Auspuff, Abschlepphaken, Tankstutzen,
    Nieten) in misc.007 und uebermalt alle Marken-/Sponsoren-Logos sauber dunkel."""
    im = im.convert('RGBA')
    w, h = im.size
    arr = np.asarray(im).copy()
    # Alles auf dunkles Anthrazit/Carbon als saubere Basis setzen, dann nur reine Hardware-Ausschnitte kopieren
    sauber = np.zeros_like(arr)
    sauber[:, :, :3] = (24, 25, 28)
    sauber[:, :, 3] = 255

    # Erhaltene Hardware-Zonen (normierte Koordinaten u0, v0, u1, v1 in 0..1 auf misc.007_baseColor.png):
    # - Dunkle Metall-/Gummiflecken oben links (0.00..0.32, 0.19..0.30)
    # - Lufteinlass / runder Ring (0.32..0.52, 0.19..0.30)
    # - Heckdiffusor/Carbon-Streifen (0.60..0.98, 0.23..0.30)
    # - Auspuff-Endrohre + Chrom-Rohr (0.12..0.35, 0.42..0.49)
    # - Schnappverschluesse / Nieten (0.08..0.17, 0.47..0.54)
    # - Rotes Abschleppauge (0.10..0.155, 0.79..0.90)
    # - Tankdeckel rechts unten (0.74..0.82, 0.87..0.95) und Verschluss links unten (0.01..0.09, 0.91..0.99)
    # - Scheinwerfer-Bezel-Streifen (0.31..0.36, 0.00..0.06)
    zonen = [
        (0.00, 0.19, 0.31, 0.30),
        (0.32, 0.19, 0.51, 0.30),
        (0.60, 0.23, 0.98, 0.30),
        (0.12, 0.42, 0.35, 0.49),
        (0.08, 0.47, 0.17, 0.54),
        (0.10, 0.79, 0.155, 0.90),
        (0.74, 0.87, 0.82, 0.95),
        (0.01, 0.91, 0.09, 0.99),
        (0.31, 0.00, 0.36, 0.06),
        (0.83, 0.42, 0.89, 0.48),
    ]
    for u0, v0, u1, v1 in zonen:
        x0, y0 = int(u0 * w), int(v0 * h)
        x1, y1 = int(u1 * w), int(v1 * h)
        sauber[y0:y1, x0:x1] = arr[y0:y1, x0:x1]
    return Image.fromarray(sauber, 'RGBA')


def bau_texturen(sc, ziel):
    """Erstellt kompakte, markenfreie WebP-Texturen fuer alle genutzten Materialien."""
    tex_map = {}

    def fest_farbe(name, rgb, alpha=255):
        fn = f'{KENNUNG}_{name}.webp'
        pfad = os.path.join(ziel, fn)
        if alpha < 255:
            Image.new('RGBA', (8, 8), (*rgb, alpha)).save(pfad, 'WEBP', lossless=True)
        else:
            Image.new('RGB', (8, 8), rgb).save(pfad, 'WEBP', lossless=True)
        return fn

    # Feste saubere Texturen fuer Kleinteile & Glas
    fn_schwarz = fest_farbe('schwarz', (22, 23, 26))
    fn_matt = fest_farbe('matt', (32, 34, 38))
    fn_chrom = fest_farbe('chrom', (205, 210, 216))
    fn_spiegel = fest_farbe('spiegel', (185, 195, 208))
    fn_gitter = fest_farbe('gitter', (18, 19, 22))
    fn_innen = fest_farbe('innen', (26, 27, 30))
    fn_glas = fest_farbe('glas', (26, 34, 46), alpha=175)
    fn_swglas = fest_farbe('swglas', (220, 228, 238), alpha=55)
    fn_banner = fest_farbe('banner', (18, 20, 24))
    fn_body = f'{KENNUNG}_body.webp'

    # Ausgangstexturen aus der glTF nach Materialname sammeln
    mat_im = {}
    for k in sc.graph.nodes_geometry:
        _, gn = sc.graph[k]
        mat = sc.geometry[gn].visual.material
        if mat.name not in mat_im and getattr(mat, 'baseColorTexture', None) is not None:
            mat_im[mat.name] = mat.baseColorTexture

    # Platzhalter-Karosserietextur (neutrales Weiss; mc12_livree.py malt danach alle 4 Lackierungen + Default)
    Image.new('RGB', (64, 64), (235, 237, 242)).save(os.path.join(ziel, fn_body), 'WEBP', quality=86)

    # Lichter (detail_glass_amber.005_baseColor.png: klare Scheinwerfer & rote Ruecklichter)
    fn_licht = f'{KENNUNG}_licht.webp'
    if 'detail_glass_amber.005' in mat_im:
        speichere_webp(mat_im['detail_glass_amber.005'], os.path.join(ziel, fn_licht), alpha=False, quality=86)
    else:
        fn_licht = fn_chrom

    # Reifen (ohne MICHELIN-Schrift)
    fn_reifen = f'{KENNUNG}_reifen.webp'
    if 'generic_tyre.007' in mat_im:
        speichere_webp(reifen_bereinigen(mat_im['generic_tyre.007']), os.path.join(ziel, fn_reifen), alpha=False, quality=84)
    else:
        fn_reifen = fn_schwarz

    # Laufflaeche
    fn_profil = f'{KENNUNG}_profil.webp'
    if 'generic_tread.007' in mat_im:
        speichere_webp(mat_im['generic_tread.007'], os.path.join(ziel, fn_profil), alpha=False, quality=82)
    else:
        fn_profil = fn_schwarz

    # Felge (ohne OZ-Schrift)
    fn_felge = f'{KENNUNG}_felge.webp'
    if 'maserati_mc12_rim.007' in mat_im:
        speichere_webp(felge_bereinigen(mat_im['maserati_mc12_rim.007']), os.path.join(ziel, fn_felge), alpha=False, quality=88)
    else:
        fn_felge = fn_chrom

    # Carbon-Muster (Splitter, Diffusor, Cockpit)
    fn_carbon = f'{KENNUNG}_carbon.webp'
    if 'carbon_fiber.007' in mat_im:
        im_c = mat_im['carbon_fiber.007'].convert('RGB').resize((256, 256), Image.LANCZOS)
        im_c.save(os.path.join(ziel, fn_carbon), 'WEBP', quality=84, method=6)
    else:
        fn_carbon = fn_matt

    # Bereinigte Hardware-Textur (misc.007)
    fn_misc = f'{KENNUNG}_misc.webp'
    if 'misc.007' in mat_im:
        speichere_webp(misc_bereinigen(mat_im['misc.007']), os.path.join(ziel, fn_misc), alpha=False, quality=84)
    else:
        fn_misc = fn_matt

    # Unterboden
    fn_boden = f'{KENNUNG}_boden.webp'
    if 'undercarriage.007' in mat_im:
        im_u = mat_im['undercarriage.007'].convert('RGB').resize((512, 512), Image.LANCZOS)
        im_u.save(os.path.join(ziel, fn_boden), 'WEBP', quality=80, method=6)
    else:
        fn_boden = fn_schwarz

    mapping = {
        'body.007': fn_body,
        'body_2.007': fn_body,
        'window.005': fn_glas,
        'glass.005': fn_swglas,
        'detail_glass_clear.005': fn_swglas,
        'head_light.005': fn_licht,
        'detail_glass_amber.005': fn_licht,
        'tail_light_lod0.005': fn_licht,
        'detail_glass_red.005': fn_licht,
        'reverse_light_lod0.003': fn_licht,
        'textured_reflector.005': fn_licht,
        'reflector.003': fn_licht,
        'maserati_mc12_rim.007': fn_felge,
        'generic_tyre.007': fn_reifen,
        'generic_tread.007': fn_profil,
        'misc.007': fn_misc,
        'chrome.007': fn_chrom,
        'matte_colors.007': fn_matt,
        'black.007': fn_schwarz,
        'rubber_trim.007': fn_schwarz,
        'frame.007': fn_schwarz,
        'grille1_alpha.005': fn_gitter,
        'undercarriage.007': fn_boden,
        'carbon_fiber.007': fn_carbon,
        'black_glass.007': fn_schwarz,
        'plastic2.007': fn_schwarz,
        'banner_ext.007': fn_banner,
        'mirrorLeft.005': fn_spiegel,
        'mirrorRight.005': fn_spiegel,
        'carbon_fiber_no_env.005': fn_carbon,
        'headliner.005': fn_innen,
        'top.003': fn_innen,
    }
    return mapping


def schreibe_lizenz(ziel):
    text = """Maserati MC12 GT1 2005 (img/autos/mc12gt1/) - Modell fuer die virtuelle Fahrt in OmegaSim

"2005 Maserati MC12 GT1 Redbull" (https://skfb.ly/pMuzJ) by Dave Love SketchFab
(https://sketchfab.com/Tyler_Dave) is licensed under Creative Commons Attribution 4.0
International (CC BY 4.0), http://creativecommons.org/licenses/by/4.0/

Aenderungen (OmegaSim, 12.12.2026):
- Aus der Sketchfab-glTF umgewandelt mit tools/mc12_auto.py in das Format der App
  (auto.json, auto.bin) sowie Performance-Fassung (auto_perf.json, auto_perf.bin, k16).
- Texturen als kompakte WebP gespeichert (hoechstens 1024 px).
- Alle Sponsoren-, Marken- und Reifenlogos sowie Startnummern vollstaendig entfernt und durch
  vier eigene markenfreie Rennlackierungen (tools/mc12_livree.py) ersetzt.
- Innenraum-Kleinteile, Anzeigen, unscharfe Felgen, Bremsscheiben und Marken-Embleme
  weggelassen; je Achse ein linkes Rad als Einheitsrad normiert; Scheinwerfer und
  Ruecklichter getrennt; Bodenschatten (shadow.png) und Vorschaubilder (vorschau*.webp)
  neu gerendert.
- Die Fahrdaten in auto.json (physik) sind nach FIA-GT1-Eckdaten geschaetzt (WIP) und
  nicht Teil des Originalmodells.
"""
    with io.open(os.path.join(ziel, 'LIZENZ.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    gltf_path = sys.argv[1]
    os.makedirs(ZIEL, exist_ok=True)
    khr = kette_khr_transform(gltf_path)
    sc = trimesh.load(gltf_path, force='scene')
    tex_map = bau_texturen(sc, ZIEL)

    stuecke = []
    for knoten in sc.graph.nodes_geometry:
        T, gn = sc.graph[knoten]
        m = sc.geometry[gn]
        mat = m.visual.material
        mn = mat.name
        rolle = ROLLEN.get(mn)
        if rolle is None:
            continue
        v = trimesh.transform_points(m.vertices, T)
        n = m.vertex_normals @ T[:3, :3].T
        n = n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
        if getattr(m.visual, 'uv', None) is not None:
            uv_raw = np.asarray(m.visual.uv, dtype=np.float64)
            # trimesh spiegelt v auf 1 - v_gltf; zurueck auf glTF-Konvention (Zeile 0 = v 0 = App-Konvention)
            u = uv_raw[:, 0].copy()
            vv = 1.0 - uv_raw[:, 1]
            if mn in khr:
                sc_uv = khr[mn].get('scale', [1.0, 1.0])
                off_uv = khr[mn].get('offset', [0.0, 0.0])
                u = u * sc_uv[0] + off_uv[0]
                vv = vv * sc_uv[1] + off_uv[1]
                # Ganzzahlige Verschiebung, damit alle body-UVs sauber in [0..1] liegen
                vv = vv - np.floor(vv.min())
            uv = np.column_stack([u, vv])
        else:
            uv = np.zeros((len(v), 2), dtype=np.float64)
        stuecke.append({
            'mn': mn, 'rolle': rolle, 'tex': tex_map[mn],
            'v': v, 'n': n, 'uv': uv, 'f': np.asarray(m.faces, dtype=np.int64),
        })

    # Achsen aus dem Reifenband (generic_tyre + generic_tread, linke Seite x > 0)
    rv = np.vstack([s['v'] for s in stuecke if 'tyre' in s['mn'].lower() or 'tread' in s['mn'].lower()])
    achsen = {}
    for ax, sel in (('vorn', (rv[:, 0] > 0) & (rv[:, 2] > 0)), ('hinten', (rv[:, 0] > 0) & (rv[:, 2] < 0))):
        p = rv[sel]
        lo, hi = p.min(0), p.max(0)
        mitte = (lo + hi) / 2.0
        achsen[ax] = {'mitte': mitte, 'radius': float((hi[1] - lo[1]) / 2.0), 'breite': float(hi[0] - lo[0])}

    # Boden-Offset: Im Spiel (und vorschau_bilder.py) stehen die Raeder auf y = 0 (Mitte bei y = radius),
    # waehrend der Aufbau um bodenfreiheit (0.05 m) angehoben wird. Wir verschieben den Aufbau um
    # -(y_boden + 0.05), damit Karosserie und Radhaeuser im Spiel exakt buendig zu den Raedern sitzen!
    BODEN = 0.05
    y_boden = min(achsen['vorn']['mitte'][1] - achsen['vorn']['radius'],
                  achsen['hinten']['mitte'][1] - achsen['hinten']['radius'])
    for s in stuecke:
        s['v'] = s['v'].copy()
        s['v'][:, 1] -= (y_boden if s['rolle'] == 'rad' else y_boden + BODEN)
    for ax in achsen:
        achsen[ax]['mitte'] = achsen[ax]['mitte'].copy()
        achsen[ax]['mitte'][1] -= y_boden

    ecken, indizes, teile = [], [], []

    def teil_anhaengen(name, rolle, gruppe, tex, v, n, uv, f, achse=None):
        if len(v) > 65535:
            raise SystemExit(f'Teil zu gross ({len(v)} Ecken): {name}')
        e0, i0 = len(ecken), len(indizes)
        for k in range(len(v)):
            ecken.append((
                float(v[k, 0]), float(v[k, 1]), float(v[k, 2]),
                float(n[k, 0]), float(n[k, 1]), float(n[k, 2]),
                float(uv[k, 0]), float(uv[k, 1]),
            ))
        indizes.extend(int(x) for x in f.reshape(-1))
        t = {
            'name': name, 'rolle': rolle, 'gruppe': gruppe, 'tex': tex,
            'ecke0': e0, 'ecken': len(v), 'index0': i0, 'indizes': len(f) * 3,
        }
        if achse:
            t['achse'] = achse
        teile.append(t)

    def unter(s, maske):
        fm = maske[s['f']].all(axis=1)
        f = s['f'][fm]
        if not len(f):
            return np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 2)), np.zeros((0, 3), dtype=np.int64)
        benutzt = np.unique(f)
        neu = -np.ones(len(s['v']), dtype=np.int64)
        neu[benutzt] = np.arange(len(benutzt))
        return s['v'][benutzt], s['n'][benutzt], s['uv'][benutzt], neu[f]

    for s in stuecke:
        name = s['mn'].split('.')[0]
        if s['rolle'] == 'rad':
            for ax, A in achsen.items():
                c, R, B = A['mitte'], A['radius'], A['breite']
                v = s['v']
                maske = (
                    (np.abs(v[:, 0] - c[0]) < B * 1.25)
                    & (np.abs(v[:, 1] - c[1]) < R * 1.25)
                    & (np.abs(v[:, 2] - c[2]) < R * 1.25)
                )
                vv, nn, uu, ff = unter(s, maske)
                if not len(ff):
                    continue
                einh = np.column_stack((
                    (vv[:, 0] - c[0]) / B,
                    (vv[:, 1] - c[1]) / (2.0 * R),
                    (vv[:, 2] - c[2]) / (2.0 * R),
                ))
                nn = np.column_stack((nn[:, 0] * B, nn[:, 1] * 2.0 * R, nn[:, 2] * 2.0 * R))
                nn = nn / np.maximum(1e-9, np.linalg.norm(nn, axis=1, keepdims=True))
                teil_anhaengen(name + ' ' + ax, 'rad', 'rad', s['tex'], einh, nn, uu, ff, ax)
        elif s['rolle'] == 'licht':
            v = s['v']
            for teilname, rolle, maske in (
                (name + '_vorn', 'scheinwerfer', v[:, 2] > 0),
                (name + '_hinten', 'ruecklicht', v[:, 2] <= 0),
            ):
                vv, nn, uu, ff = unter(s, maske)
                if len(ff):
                    teil_anhaengen(teilname, rolle, 'auto', s['tex'], vv, nn, uu, ff)
        else:
            teil_anhaengen(name, s['rolle'], 'auto', s['tex'], s['v'], s['n'], s['uv'], s['f'])

    aufbau = np.vstack([s['v'] for s in stuecke if s['rolle'] != 'rad'])
    lo, hi = aufbau.min(0), aufbau.max(0)
    laenge, breite, hoehe = float(hi[2] - lo[2]), float(hi[0] - lo[0]), float(hi[1] - lo[1])
    vz, hz = float(achsen['vorn']['mitte'][2]), float(achsen['hinten']['mitte'][2])
    radstand = vz - hz

    # Scheinwerfer- & Ruecklicht-Positionen fuer Lichtkegel / Bremslicht
    hl_v = np.vstack([s['v'] for s in stuecke if s['mn'] == 'head_light.005'])
    tl_v = np.vstack([s['v'] for s in stuecke if s['mn'] in ('detail_glass_red.005', 'tail_light_lod0.005')])

    def leuchten(arr, vorne):
        out = []
        for seite in (1, -1):
            p = arr[arr[:, 0] * seite > 0.25]
            if len(p):
                m = (p.min(0) + p.max(0)) / 2.0
                z_edge = float(p[:, 2].max() if vorne else p[:, 2].min())
                out.append([round(float(m[0]), 3), round(float(m[1]), 3), round(z_edge, 3), 0.14])
        return out

    front = leuchten(hl_v, True)
    rueck = leuchten(tl_v, False)

    rv_, rh_ = achsen['vorn'], achsen['hinten']
    # Realistische 2005 Maserati MC12 GT1 Eckdaten (6.0 l V12, 1150 kg, Mittelmotor 44/56, hoher GT1-Abtrieb)
    physik = {
        'masse': 1150.0,
        'schwerpunktHoehe': 0.26,
        'radstand': round(radstand, 4),
        'a': round(radstand * 0.56, 4),
        'b': round(radstand * 0.44, 4),
        'vorderachse': round(vz, 4),
        'hinterachse': round(hz, 4),
        'laenge': round(laenge, 3),
        'breite': round(breite, 3),
        'hoehe': round(hoehe, 3),
        'massenVerteilung': 0.72,
        'lenkGrad': 32.0,
        'bremsVorn': 0.54,
        'cx': 0.44,
        'stirnflaeche': 1.95,
        'auftriebVorn': 0.52,
        'auftriebHinten': 0.62,
        'fluegelVorn': 0.36,
        'fluegelHinten': 0.68,
        'leerlauf': 1500.0,
        'begrenzer': 8500.0,
        'reifen': {
            'vorn': {
                'radius': round(rv_['radius'], 4),
                'breite': round(rv_['breite'], 4),
                'spur': round(2.0 * float(rv_['mitte'][0]), 4),
                'bodenfreiheit': 0.05,
                'mu': 1.38,
            },
            'hinten': {
                'radius': round(rh_['radius'], 4),
                'breite': round(rh_['breite'], 4),
                'spur': round(2.0 * float(rh_['mitte'][0]), 4),
                'bodenfreiheit': 0.05,
                'mu': 1.38,
            },
        },
        'feder': {
            'vorn': {'k': 145000.0, 'druck': 13000.0, 'zug': 19500.0, 'weg': 0.07, 'stab': 58000.0},
            'hinten': {'k': 135000.0, 'druck': 12000.0, 'zug': 18500.0, 'weg': 0.07, 'stab': 34000.0},
        },
        'gefedert': 1050.0,
    }

    meta = {
        'name': 'Maserati MC12 GT1 (Dave Love)',
        'kennung': KENNUNG,
        'quelle': '"2005 Maserati MC12 GT1 Redbull" (https://skfb.ly/pMuzJ) von Dave Love SketchFab; umgewandelt mit tools/mc12_auto.py',
        'lizenz': 'CC BY 4.0, siehe LIZENZ.txt',
        'koordinaten': 'm; +x links, +y oben, +z vorn',
        'ecken': len(ecken),
        'indizes': len(indizes),
        'indexAb': len(ecken) * 32,
        'schritt': 32,
        'schatten': 'shadow.png',
        'lichter': {'front': front, 'rueck': rueck, 'brems': [l[:3] + [0.16] for l in rueck]},
        'haube': {'vor': 0.65, 'hoch': 0.94},
        'physik': physik,
        'teile': teile,
    }

    with open(os.path.join(ZIEL, 'auto.bin'), 'wb') as f:
        f.write(b''.join(struct.pack('<8f', *e) for e in ecken))
        f.write(struct.pack('<%dH' % len(indizes), *indizes))
    with io.open(os.path.join(ZIEL, 'auto.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    schatten_bauen(ZIEL)
    schreibe_lizenz(ZIEL)
    print(
        f'mc12gt1: Ecken={len(ecken)} Dreiecke={len(indizes)//3} Teile={len(teile)} '
        f'L={laenge:.3f} B={breite:.3f} H={hoehe:.3f} Radstand={radstand:.3f} '
        f'Rv={rv_["radius"]:.3f} Rh={rh_["radius"]:.3f} y_boden={y_boden:.4f}'
    )
    return 0


if __name__ == '__main__':
    sys.exit(main())
