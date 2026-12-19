#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""1981 Ford Capri Zakspeed Gruppe 5 (Tiaan.Pretorius, CC BY 4.0) fuer OmegaSim konvertieren.

Quelle: zakspeed-ford-capri-gr5-wwwvecarzcom.zip -> source/ford_capri_group_b.glb
Ziel:   img/autos/capri_gr5/ (normales virtuelles Auto, NICHT in Infinite Rallye).

Aufruf (aus btsr-repo):
    python tools/capri_auto.py
"""
import io
import json
import os
import struct
import sys
import zipfile

import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import modell_perf  # noqa: E402

CAPRI_ZIP = r'C:\Users\lroesele.IVV5NET\.t3\userdata\attachments\1abbe1d0-9469-43ba-80c1-0a930676cf92-33cf31d8-1426-41ba-938c-ea916d96ef07-zip.zip'
KENNUNG = 'capri_gr5'
ZIEL = os.path.join(REPO, 'img', 'autos', KENNUNG)
BODEN = 0.05


def schatten_bauen(ziel):
    w, h = 128, 256
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([18, 16, w - 18, h - 16], radius=28, fill=205)
    im = im.filter(ImageFilter.GaussianBlur(12))
    Image.merge('RGBA', (Image.new('L', (w, h), 0),) * 3 + (im,)).save(os.path.join(ziel, 'shadow.png'), optimize=True)


def speichere_webp(pil_im, pfad, max_px=512, alpha=False, quality=84):
    if max(pil_im.size) > max_px:
        s = max_px / max(pil_im.size)
        pil_im = pil_im.resize((max(1, int(pil_im.size[0] * s)), max(1, int(pil_im.size[1] * s))), Image.LANCZOS)
    if alpha:
        pil_im.convert('RGBA').save(pfad, 'WEBP', quality=quality, method=6)
    else:
        pil_im.convert('RGB').save(pfad, 'WEBP', quality=quality, method=6)


def main():
    os.makedirs(ZIEL, exist_ok=True)
    with zipfile.ZipFile(CAPRI_ZIP) as z:
        data = z.read('source/ford_capri_group_b.glb')

    clen, _ = struct.unpack('<II', data[12:20])
    j = json.loads(data[20:20 + clen].decode('utf-8'))
    blen, _ = struct.unpack('<II', data[20 + clen:28 + clen])
    blob = data[28 + clen:28 + clen + blen]

    imgs = []
    for im in j.get('images', []):
        bv = j['bufferViews'][im['bufferView']]
        raw = blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        imgs.append(Image.open(io.BytesIO(raw)))

    # KHR_texture_transform und Image-Zuordnung je Material lesen
    mat_khr = {}
    mat_img = {}
    for m in j.get('materials', []):
        bct = (m.get('pbrMetallicRoughness') or {}).get('baseColorTexture') or {}
        ext = (bct.get('extensions') or {}).get('KHR_texture_transform')
        if ext:
            mat_khr[m['name']] = ext
        if bct:
            mat_img[m['name']] = j['textures'][bct['index']]['source']

    # Behaltene Aussen-/Strukturmaterialien (verdeckte Cockpit-Knoepfe/Sitze/Leder & schwebende Decal-Huellen BADGES entfallen)
    TEX_CFG = {
        'PAINT':                ('karosserie', 'paint.webp', 1024),
        'MISC':                 ('anbau', 'misc.webp', 512),
        'MISC_SKIN':            ('anbau', 'misc.webp', 512),
        'PAINT_FLAT1_CPIT.001': ('anbau', 'cpit_flat.webp', 256),
        'PAINT_FLAT1_CPIT':     ('anbau', 'cpit_flat.webp', 256),
        'FIBERGLASS':           ('anbau', 'fiberglass.webp', 128),
        'LIGHTS':               ('licht', 'lights.webp', 256),
        'WHEEL':                ('rad', 'wheel.webp', 512),
        'TIRE':                 ('rad', 'tire.webp', 512),
        'TREAD':                ('rad', 'tread.webp', 128),
    }

    written_tex = set()
    for mn, (_, tname, maxpx) in TEX_CFG.items():
        if tname not in written_tex and mn in mat_img:
            speichere_webp(imgs[mat_img[mn]], os.path.join(ZIEL, tname), max_px=maxpx, quality=85)
            written_tex.add(tname)
    Image.new('RGBA', (16, 16), (18, 24, 30, 145)).save(os.path.join(ZIEL, 'glas.webp'), 'WEBP', quality=85)
    Image.new('RGBA', (16, 16), (210, 224, 240, 88)).save(os.path.join(ZIEL, 'lglas.webp'), 'WEBP', quality=85)

    sc = trimesh.load(io.BytesIO(data), file_type='glb', force='scene')
    RAD_MATS = {'WHEEL', 'TIRE', 'TREAD'}
    stuecke = []
    wheel_all = []

    for k in sc.graph.nodes_geometry:
        T, gn = sc.graph[k]
        m = sc.geometry[gn]
        mn = getattr(m.visual.material, 'name', '')
        if mn == 'GLASS':
            rolle, tex = 'glas', 'glas.webp'
        elif mn == 'LIGHTSGLASS':
            rolle, tex = 'scheinwerferglas', 'lglas.webp'
        elif mn in TEX_CFG:
            rolle, tex = TEX_CFG[mn][:2]
        else:
            continue

        v = trimesh.transform_points(m.vertices, T).astype(np.float64)
        M3 = T[:3, :3]
        det = np.linalg.det(M3)
        invT = np.linalg.inv(M3).T
        n = np.asarray(m.vertex_normals, dtype=np.float64) @ invT.T
        n = n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
        f = np.asarray(m.faces, dtype=np.int64).copy()
        if det < 0:
            f = f[:, [0, 2, 1]]

        if getattr(m.visual, 'uv', None) is not None:
            uv_raw = np.asarray(m.visual.uv, dtype=np.float64)
            u = uv_raw[:, 0].copy()
            vv = 1.0 - uv_raw[:, 1]
            if mn in mat_khr:
                sc_uv = mat_khr[mn].get('scale', [1.0, 1.0])
                off_uv = mat_khr[mn].get('offset', [0.0, 0.0])
                u = u * sc_uv[0] + off_uv[0]
                vv = vv * sc_uv[1] + off_uv[1]
            uv = np.column_stack([u, vv])
        else:
            uv = np.zeros((len(v), 2), dtype=np.float64)

        item = {'node': k, 'mn': mn, 'rolle': rolle, 'tex': tex, 'v': v, 'n': n, 'uv': uv, 'f': f}
        if mn in RAD_MATS:
            # Raeder koennen alle 4 Exemplare in einem Mesh oder pro Node haben; per Achsenbox sauber aufteilen
            wheel_all.append(item)
        else:
            stuecke.append(item)

    # Achsen aus TIRE-Punkten bestimmen (gestaffelte Gruppe-5-Bereifung vorn R~0.295 / hinten R~0.345)
    rv = np.vstack([s['v'] for s in wheel_all if s['mn'] == 'TIRE'])
    cx = float((rv[:, 0].min() + rv[:, 0].max()) * 0.5)
    y_boden = float(rv[:, 1].min())
    achsen = {}
    for ax, sel in (('vorn', (rv[:, 0] > cx + 0.25) & (rv[:, 2] > 0)), ('hinten', (rv[:, 0] > cx + 0.25) & (rv[:, 2] < 0))):
        p = rv[sel]
        lo, hi = p.min(0), p.max(0)
        mid = (lo + hi) / 2.0
        achsen[ax] = {'mitte': mid.copy(), 'radius': float((hi[1] - lo[1]) / 2.0), 'breite': float(hi[0] - lo[0])}

    cz = 0.5 * (achsen['vorn']['mitte'][2] + achsen['hinten']['mitte'][2])

    for s in stuecke:
        s['v'][:, 0] -= cx
        s['v'][:, 2] -= cz
        s['v'][:, 1] -= (y_boden + BODEN)
    for s in wheel_all:
        s['v'][:, 0] -= cx
        s['v'][:, 2] -= cz
        s['v'][:, 1] -= y_boden
    for ax in achsen:
        achsen[ax]['mitte'][0] -= cx
        achsen[ax]['mitte'][2] -= cz
        achsen[ax]['mitte'][1] -= y_boden

    def unter(s, maske):
        fm = maske[s['f']].all(axis=1)
        f = s['f'][fm]
        if not len(f):
            return None
        ben = np.unique(f)
        neu = -np.ones(len(s['v']), dtype=np.int64)
        neu[ben] = np.arange(len(ben))
        return s['v'][ben], s['n'][ben], s['uv'][ben], neu[f]

    # Linkes Vorder- und Hinterrad (alle WHEEL/TIRE/TREAD in den linken Radkaesten)
    teile_roh = []
    for s in wheel_all:
        for ax, A in achsen.items():
            c, R, B = A['mitte'], A['radius'], A['breite']
            v = s['v']
            m = (np.abs(v[:, 0] - c[0]) < B * 1.25) & (np.abs(v[:, 1] - c[1]) < R * 1.25) & (np.abs(v[:, 2] - c[2]) < R * 1.25)
            res = unter(s, m)
            if res is None:
                continue
            vv, nn, uu, ff = res
            einh = np.column_stack(((vv[:, 0] - c[0]) / B, (vv[:, 1] - c[1]) / (2.0 * R), (vv[:, 2] - c[2]) / (2.0 * R)))
            nn = np.column_stack((nn[:, 0] * B, nn[:, 1] * 2.0 * R, nn[:, 2] * 2.0 * R))
            nn = nn / np.maximum(1e-9, np.linalg.norm(nn, axis=1, keepdims=True))
            teile_roh.append((f"{s['node']}_{s['mn']}_{ax}", 'rad', 'rad', s['tex'], einh, nn, uu, ff, ax))

    lights_front, lights_rear = [], []
    for s in stuecke:
        if s['rolle'] == 'licht':
            v = s['v']
            for suf, rol, maske, dst in (
                ('_vorn', 'scheinwerfer', v[:, 2] > 0, lights_front),
                ('_hinten', 'ruecklicht', v[:, 2] <= 0, lights_rear),
            ):
                res = unter(s, maske)
                if res is not None:
                    vv, nn, uu, ff = res
                    dst.append(vv)
                    teile_roh.append((s['node'] + suf, rol, 'auto', s['tex'], vv, nn, uu, ff, None))
        else:
            teile_roh.append((s['node'] + '_' + s['mn'], s['rolle'], 'auto', s['tex'], s['v'], s['n'], s['uv'], s['f'], None))

    # Grosse Teile mit UV-erhaltendem Halbkanten-Kollaps auf ~42.000 Dreiecke fuer ultra-fluessiges auto.bin bringen
    tot_f = sum(len(x[7]) for x in teile_roh)
    anteil = min(1.0, 42000.0 / max(1, tot_f))

    ecken, indizes, teile = [], [], []
    for tname, rol, grp, tex, vv, nn, uu, ff, ax in teile_roh:
        V8 = np.column_stack([vv, nn, uu]).astype(np.float32)
        T = ff.astype(np.int64)
        if len(T) > 1500 and rol not in ('karosserie', 'glas', 'scheinwerferglas', 'scheinwerfer', 'ruecklicht'):
            a_t = max(0.32 if not ax else 0.35, anteil)
            V8, T = modell_perf.vereinfache_teil(V8, T, a_t)
        assert len(V8) <= 65535, f'Part too large: {tname} ({len(V8)})'
        e0, i0 = len(ecken), len(indizes)
        for row in V8:
            ecken.append(tuple(float(x) for x in row))
        indizes.extend(int(x) for x in T.reshape(-1))
        t = {'name': tname, 'rolle': rol, 'gruppe': grp, 'tex': tex,
             'ecke0': e0, 'ecken': len(V8), 'index0': i0, 'indizes': len(T) * 3}
        if ax:
            t['achse'] = ax
        teile.append(t)

    aufbau = np.vstack([s['v'] for s in stuecke if s['rolle'] not in ('glas', 'scheinwerferglas')])
    lo, hi = aufbau.min(0), aufbau.max(0)
    laenge, breite, hoehe = float(hi[2] - lo[2]), float(hi[0] - lo[0]), float(hi[1] - lo[1])
    vz, hz = float(achsen['vorn']['mitte'][2]), float(achsen['hinten']['mitte'][2])
    radstand = vz - hz

    def leuchten(arrs, vorne):
        arr = np.vstack(arrs) if arrs else np.zeros((0, 3))
        out = []
        for sg in (1, -1):
            p = arr[arr[:, 0] * sg > 0.25] if len(arr) else arr
            if len(p):
                m = (p.min(0) + p.max(0)) / 2.0
                z_edge = float(p[:, 2].max() if vorne else p[:, 2].min())
                out.append([round(float(m[0]), 3), round(float(m[1]), 3), round(z_edge, 3), 0.14])
        return out

    front = leuchten(lights_front, True)
    rueck = leuchten(lights_rear, False)
    rv, rh = achsen['vorn'], achsen['hinten']

    physik = {
        'masse': 890.0,
        'schwerpunktHoehe': 0.31,
        'radstand': round(radstand, 4),
        'a': round(radstand * 0.50, 4),
        'b': round(radstand * 0.50, 4),
        'vorderachse': round(vz, 4),
        'hinterachse': round(hz, 4),
        'laenge': round(laenge, 3),
        'breite': round(breite, 3),
        'hoehe': round(hoehe, 3),
        'massenVerteilung': 0.68,
        'lenkGrad': 30.0,
        'bremsVorn': 0.58,
        'cx': 0.41,
        'stirnflaeche': 2.02,
        'auftriebVorn': 0.34,
        'auftriebHinten': 0.62,
        'fluegelVorn': 0.26,
        'fluegelHinten': 0.58,
        'leerlauf': 1400.0,
        'begrenzer': 9000.0,
        'reifen': {
            'vorn': {'radius': round(rv['radius'], 4), 'breite': round(rv['breite'], 4), 'spur': round(2.0 * float(rv['mitte'][0]), 4), 'bodenfreiheit': BODEN, 'mu': 1.32},
            'hinten': {'radius': round(rh['radius'], 4), 'breite': round(rh['breite'], 4), 'spur': round(2.0 * float(rh['mitte'][0]), 4), 'bodenfreiheit': BODEN, 'mu': 1.34},
        },
        'feder': {
            'vorn': {'k': 115000.0, 'druck': 10500.0, 'zug': 15500.0, 'weg': 0.075, 'stab': 42000.0},
            'hinten': {'k': 110000.0, 'druck': 10000.0, 'zug': 15000.0, 'weg': 0.075, 'stab': 30000.0},
        },
        'gefedert': 810.0,
    }

    meta = {
        'name': 'Ford Capri Zakspeed Gr. 5',
        'kennung': KENNUNG,
        'quelle': '"Ford Capri Group B" (https://skfb.ly/oRSqT / https://sketchfab.com/3d-models/ford-capri-group-b-a8821371a98a4ccbad0beee12fd4f3e9) by Tiaan.Pretorius; konvertiert mit tools/capri_auto.py',
        'lizenz': 'CC BY 4.0, siehe LIZENZ.txt',
        'koordinaten': 'm; +x links, +y oben, +z vorn',
        'ecken': len(ecken),
        'indizes': len(indizes),
        'indexAb': len(ecken) * 32,
        'schritt': 32,
        'schatten': 'shadow.png',
        'lichter': {'front': front, 'rueck': rueck, 'brems': [l[:3] + [0.16] for l in rueck]},
        'haube': {'vor': 0.55, 'hoch': 0.96},
        'physik': physik,
        'steckbrief': {
            'charakter': {
                'de': 'Ultrabreiter Zakspeed-Gruppe-5-Renntourenwagen mit massivem Turboschub und riesigem Heckflügel',
                'en': 'Ultra-wide Zakspeed Group 5 silhouette racer with ferocious turbo boost and huge rear wing',
                'es': 'Turismo silueta Zakspeed Grupo 5 ultraancho con enorme empuje turbo y gran alerón',
            },
            'motor': {
                'de': '1,7 l R4 Zakspeed-Turbo (ca. 560 PS)',
                'en': '1.7 L I4 Zakspeed Turbo (~560 hp)',
                'es': '1,7 L L4 Zakspeed Turbo (~560 CV)',
            },
        },
        'teile': teile,
    }

    with open(os.path.join(ZIEL, 'auto.bin'), 'wb') as f:
        f.write(b''.join(struct.pack('<8f', *e) for e in ecken))
        f.write(struct.pack('<%dH' % len(indizes), *indizes))
    with io.open(os.path.join(ZIEL, 'auto.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    schatten_bauen(ZIEL)
    liz = """Ford Capri Zakspeed Gr. 5 (img/autos/capri_gr5/) - Modell fuer die virtuelle Fahrt in OmegaSim

"Ford Capri Group B" (https://sketchfab.com/3d-models/ford-capri-group-b-a8821371a98a4ccbad0beee12fd4f3e9)
by Tiaan.Pretorius (https://sketchfab.com/Tiaan.Pretorius) is licensed under Creative Commons Attribution 4.0
International (CC BY 4.0), http://creativecommons.org/licenses/by/4.0/

Aenderungen (OmegaSim, 18.12.2026):
- Aus source/ford_capri_group_b.glb konvertiert mit tools/capri_auto.py (auto.json, auto.bin) sowie
  Performance-Fassung (auto_perf.json, auto_perf.bin, k16).
- Texturen als kompakte WebP gespeichert (hoechstens 1024 px), gestaffelte Raeder normiert,
  Bodenschatten (shadow.png) und Vorschaubild (vorschau.webp) neu gerendert.
"""
    with io.open(os.path.join(ZIEL, 'LIZENZ.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(liz)
    print(f'capri_gr5: Ecken={len(ecken)} Dreiecke={len(indizes)//3} Teile={len(teile)} L={laenge:.3f} B={breite:.3f} H={hoehe:.3f} Rv={rv["radius"]:.3f} Rh={rh["radius"]:.3f}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
