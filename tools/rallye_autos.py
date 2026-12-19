#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Importiert alle 18 historischen Rallye-Autos (1965-2002, supercarmodels, CC BY 4.0) sowie den
Toyota GR Yaris Rally1 WRC (vecarz, CC BY 4.0) in das OmegaSim-Format unter img/autos/<id>/.

Aufruf (aus btsr-repo):
    python tools/rallye_autos.py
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
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import modell_perf  # noqa: E402

PACK_GLB = r'C:\Users\lroesele.IVV5NET\.t3\userdata\attachments\1abbe1d0-9469-43ba-80c1-0a930676cf92-4e1bc660-0fc5-4cf4-aaab-aadaded1b1b5-glb.glb'
YARIS_GLB = r'C:\Users\lroesele.IVV5NET\.t3\userdata\attachments\1abbe1d0-9469-43ba-80c1-0a930676cf92-34ec956c-6489-4439-8915-97fe9268bf9c-glb.glb'

BODEN = 0.05

# glTF image index -> Fahrzeug-Metadaten (exakt 18 Fahrzeuge im Paket 1965-2002_rally_cars.glb)
PACK_AUTOS = {
    0:  dict(id='rally_quattro',    name='Audi Sport Quattro S1 (1985)',      masse=1090, h=0.49, drive='AWD', power=350, char_de='Kurzer Radstand, aggressiver 5-Zylinder-Turbo-Allrad der Gruppe B', char_en='Short wheelbase, fierce Group B 5-cyl turbo AWD', char_es='Batalla corta, agresivo 5 cilindros turbo AWD Grupo B', motor_de='2,1 l R5 Turbo (ca. 475 PS)', motor_en='2.1 L I5 Turbo (~475 hp)', motor_es='2,1 L L5 Turbo (~475 CV)'),
    1:  dict(id='rally_e30',        name='BMW M3 E30 Rally (1988)',           masse=1060, h=0.46, drive='RWD', power=220, char_de='Präzises Hecktriebler-Chassis, drehfreudiger Sauger, herrlich zum Anstellen', char_en='Sharp RWD tarmac & gravel chassis with high-revving nat-asp four', char_es='Chasis preciso de propulsión trasera y motor atmosférico', motor_de='2,3 l R4 16V S14 (ca. 300 PS)', motor_en='2.3 L I4 16V S14 (~300 hp)', motor_es='2,3 L L4 16V S14 (~300 CV)'),
    2:  dict(id='rally_fiat131',    name='Fiat 131 Abarth Rally (1978)',      masse=980,  h=0.47, drive='RWD', power=175, char_de='Leichtes kantiges Hecktriebler-Coupé mit gutmütigen Querwinkeln', char_en='Nimble classic RWD boxer coupe with progressive slip angles', char_es='Coupé clásico ligero de propulsión trasera muy noble', motor_de='2,0 l R4 16V DOHC (ca. 235 PS)', motor_en='2.0 L I4 16V DOHC (~235 hp)', motor_es='2,0 L L4 16V DOHC (~235 CV)'),
    3:  dict(id='rally_cosworth',   name='Ford Escort RS Cosworth (1993)',    masse=1230, h=0.50, drive='AWD', power=245, char_de='Satter Gruppe-A-Allrad mit ikonischem Doppel-Heckflügel und viel Traktion', char_en='Planted Group A AWD icon with whale-tail wing and strong traction', char_es='Tracción total Grupo A con gran alerón trasero', motor_de='2,0 l R4 Turbo YBT (ca. 330 PS)', motor_en='2.0 L I4 Turbo YBT (~330 hp)', motor_es='2,0 L L4 Turbo YBT (~330 CV)'),
    4:  dict(id='rally_rs200',      name='Ford RS200 (1986)',                 masse=1050, h=0.46, drive='AWD', power=330, char_de='Mittelmotor-Gruppe-B-Prototyp mit blitzschnellem Einlenken', char_en='Mid-engine Group B silhouette weapon with instant turn-in', char_es='Prototipo Grupo B de motor central muy ágil', motor_de='1,8 l R4 Turbo BDT (ca. 450 PS)', motor_en='1.8 L I4 Turbo BDT (~450 hp)', motor_es='1,8 L L4 Turbo BDT (~450 CV)'),
    5:  dict(id='rally_delta',      name='Lancia Delta HF Integrale (1992)',  masse=1120, h=0.48, drive='AWD', power=250, char_de='Sechsfacher Marken-Weltmeister, neutraler Allrad auf jedem Untergrund', char_en='Six-time WRC champion, balanced AWD composure on every surface', char_es='Seis veces campeón del mundo, equilibrado en todo terreno', motor_de='2,0 l R4 16V Turbo (ca. 340 PS)', motor_en='2.0 L I4 16V Turbo (~340 hp)', motor_es='2,0 L L4 16V Turbo (~340 CV)'),
    6:  dict(id='rally_celica',     name='Toyota Celica GT-Four (1993)',      masse=1200, h=0.49, drive='AWD', power=245, char_de='Kraftvoller Castrol-Allrad-Klassiker mit hoher Stabilität über Kuppen', char_en='Powerful AWD legend with strong crest stability and turbo punch', char_es='Clásico AWD muy estable en rasantes y fuerte empuje turbo', motor_de='2,0 l R4 Turbo 3S-GTE (ca. 330 PS)', motor_en='2.0 L I4 Turbo 3S-GTE (~330 hp)', motor_es='2,0 L L4 Turbo 3S-GTE (~330 CV)'),
    7:  dict(id='rally_impreza',    name='Subaru Impreza 555 WRC (1998)',     masse=1230, h=0.48, drive='AWD', power=240, char_de='Legendärer 555-Boxer-Allrad mit tiefem Schwerpunkt und satten Drifts', char_en='Iconic 555 boxer AWD with low CG and effortless long drifts', char_es='Icónico bóxer AWD 555 de centro de gravedad bajo', motor_de='2,0 l F4 Boxer Turbo (ca. 320 PS)', motor_en='2.0 L Flat-4 Turbo (~320 hp)', motor_es='2,0 L Bóxer 4 Turbo (~320 CV)'),
    8:  dict(id='rally_r5turbo',    name='Renault 5 Turbo (1982)',            masse=970,  h=0.48, drive='RWD', power=210, char_de='Giftiger Mittelmotor-Hecktriebler, kurz, breit und extrem wendig', char_en='Snappy mid-engine RWD pocket rocket, ultra-wide rear track', char_es='Pequeño cohete de motor central y vía trasera ancha', motor_de='1,4 l R4 Turbo (ca. 285 PS)', motor_en='1.4 L I4 Turbo (~285 hp)', motor_es='1,4 L L4 Turbo (~285 CV)'),
    9:  dict(id='rally_205t16',     name='Peugeot 205 Turbo 16 (1985)',       masse=940,  h=0.46, drive='AWD', power=335, char_de='Federleichtes Mittelmotor-Allrad-Biest der späten Gruppe B', char_en='Featherweight mid-engine AWD Group B evolution', char_es='Ligero monstruo de motor central y tracción total Grupo B', motor_de='1,8 l R4 Turbo XU8T (ca. 455 PS)', motor_en='1.8 L I4 Turbo XU8T (~455 hp)', motor_es='1,8 L L4 Turbo XU8T (~455 CV)'),
    10: dict(id='rally_alpine',     name='Alpine A110 1600S (1973)',          masse=710,  h=0.42, drive='RWD', power=130, char_de='Fliegengewicht-Heckmotor-Klassiker, tänzelt spielend durch Serpentinen', char_en='Featherlight rear-engine pioneer built for tight hairpins', char_es='Clásico ultraligero de motor trasero para horquillas', motor_de='1,6 l R4 (ca. 175 PS)', motor_en='1.6 L I4 (~175 hp)', motor_es='1,6 L L4 (~175 CV)'),
    11: dict(id='rally_porsche911', name='Porsche 911 SC RS Rally (1984)',    masse=980,  h=0.44, drive='RWD', power=215, char_de='Heckmotor-Traktion am Ausgang und typisches Anbrems-Einlenken', char_en='Signature rear-engine exit traction and late braking rotation', char_es='Gran tracción de salida por motor trasero', motor_de='3,0 l F6 Boxer (ca. 290 PS)', motor_en='3.0 L Flat-6 (~290 hp)', motor_es='3,0 L Bóxer 6 (~290 CV)'),
    12: dict(id='rally_mini',       name='Mini Cooper S 1275 (1965)',         masse=680,  h=0.42, drive='FWD', power=95,  char_de='Monte-Carlo-Legende mit Frontantrieb, ultrakurz und erstaunlich zäh auf Eis', char_en='Monte Carlo FWD giant-killer with uncanny ice agility', char_es='Leyenda de Montecarlo tracción delantera muy ágil en hielo', motor_de='1,3 l R4 A-Serie (ca. 125 PS)', motor_en='1.3 L I4 A-Series (~125 hp)', motor_es='1,3 L L4 (~125 CV)'),
    13: dict(id='rally_evo6',       name='Mitsubishi Lancer Evo VI (1999)',   masse=1230, h=0.49, drive='AWD', power=245, char_de='Präzisions-Allrad mit aktiver Gierregelung und starkem Durchzug', char_en='Razor-sharp AWD chassis with fierce midrange punch', char_es='Chasis AWD afilado con gran empuje en medios', motor_de='2,0 l R4 Turbo 4G63 (ca. 330 PS)', motor_en='2.0 L I4 Turbo 4G63 (~330 hp)', motor_es='2,0 L L4 Turbo 4G63 (~330 CV)'),
    14: dict(id='rally_fulvia',     name='Lancia Fulvia HF (1972)',           masse=825,  h=0.45, drive='FWD', power=115, char_de='Schmaler klassischer Fronttriebler, ruhig und fehlerverzeihend', char_en='Graceful classic FWD coupe, steady and forgiving on loose gravel', char_es='Coupé clásico tracción delantera suave en grava', motor_de='1,6 l V4 (ca. 155 PS)', motor_en='1.6 L V4 (~155 hp)', motor_es='1,6 L V4 (~155 CV)'),
    15: dict(id='rally_s4',         name='Lancia Delta S4 (1986)',            masse=960,  h=0.47, drive='AWD', power=360, char_de='Kompressor + Turbo Twincharger-Wahnsinn ohne Turboloch', char_en='Twincharged supercharger + turbo Group B rocket with instant boost', char_es='Grupo B con compresor y turbo sin retardo', motor_de='1,8 l R4 Kompressor+Turbo (ca. 490 PS)', motor_en='1.8 L I4 Twincharged (~490 hp)', motor_es='1,8 L L4 Twincharged (~490 CV)'),
    16: dict(id='rally_escort1800', name='Ford Escort RS1800 Mk2 (1979)',     masse=940,  h=0.47, drive='RWD', power=195, char_de='Der Inbegriff des Schotter-Drifts auf der Hinterachse', char_en='Pure opposite-lock gravel sideways icon', char_es='El rey clásico de los derrapes en grava', motor_de='2,0 l R4 BDA (ca. 265 PS)', motor_en='2.0 L I4 BDA (~265 hp)', motor_es='2,0 L L4 BDA (~265 CV)'),
    17: dict(id='rally_stratos',    name='Lancia Stratos HF (1976)',          masse=980,  h=0.44, drive='RWD', power=210, char_de='Keilförmige Dino-V6-Mittelmotor-Legende, extrem flink und herausfordernd', char_en='Wedge-shaped Ferrari Dino V6 mid-engine icon', char_es='Leyenda en cuña con motor central V6 Dino', motor_de='2,4 l V6 Dino (ca. 285 PS)', motor_en='2.4 L V6 Dino (~285 hp)', motor_es='2,4 L V6 Dino (~285 CV)'),
}

YARIS_META = dict(
    id='rally_yaris', name='Toyota GR Yaris Rally1 WRC',
    masse=1260, h=0.49, drive='AWD', power=280,
    char_de='Moderner Rally1-WRC-Bolide mit maximalem Abtrieb und Traktion',
    char_en='Modern Rally1 WRC challenger with huge aero grip and hybrid-grade traction',
    char_es='Rally1 WRC moderno con gran carga aerodinámica y tracción',
    motor_de='1,6 l R3 Turbo WRC (ca. 380 PS)',
    motor_en='1.6 L I3 Turbo WRC (~380 hp)',
    motor_es='1,6 L L3 Turbo WRC (~380 CV)',
)


def schatten_bauen(ziel):
    w, h = 128, 256
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([18, 16, w - 18, h - 16], radius=28, fill=205)
    im = im.filter(ImageFilter.GaussianBlur(12))
    Image.merge('RGBA', (Image.new('L', (w, h), 0),) * 3 + (im,)).save(os.path.join(ziel, 'shadow.png'), optimize=True)


def speichere_webp(pil_im, pfad, max_px=512, alpha=False, quality=84, factor=None):
    if max(pil_im.size) > max_px:
        s = max_px / max(pil_im.size)
        pil_im = pil_im.resize((max(1, int(pil_im.size[0] * s)), max(1, int(pil_im.size[1] * s))), Image.LANCZOS)
    if factor is not None:
        arr = np.asarray(pil_im.convert('RGB'), dtype=np.float32)
        mul = np.power(np.clip(np.asarray(factor[:3], dtype=np.float32), 0.05, 1.0), 1.0 / 2.2)
        arr = np.clip(arr * mul[None, None, :], 0, 255).astype(np.uint8)
        pil_im = Image.fromarray(arr, 'RGB')
    if alpha:
        pil_im.convert('RGBA').save(pfad, 'WEBP', quality=quality, method=6)
    else:
        pil_im.convert('RGB').save(pfad, 'WEBP', quality=quality, method=6)


def parse_glb_raw(path):
    with open(path, 'rb') as f:
        f.read(12)
        clen, _ = struct.unpack('<II', f.read(8))
        j = json.loads(f.read(clen).decode('utf-8'))
        blen, _ = struct.unpack('<II', f.read(8))
        blob = f.read(blen)
    return j, blob


def read_glb_images(j, blob):
    out = []
    for im in j.get('images', []):
        bv = j['bufferViews'][im['bufferView']]
        raw = blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        out.append(Image.open(io.BytesIO(raw)))
    return out


def xf_geom(sc, node_name):
    T, gn = sc.graph[node_name]
    m = sc.geometry[gn]
    v = trimesh.transform_points(m.vertices, T).astype(np.float64)
    M3 = T[:3, :3]
    det = np.linalg.det(M3)
    invT = np.linalg.inv(M3).T
    n = np.asarray(m.vertex_normals, dtype=np.float64) @ invT.T
    n = n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
    faces = np.asarray(m.faces, dtype=np.int64).copy()
    if det < 0:
        faces = faces[:, [0, 2, 1]]
    if getattr(m.visual, 'uv', None) is not None:
        uv_raw = np.asarray(m.visual.uv, dtype=np.float64)
        uv = np.column_stack([uv_raw[:, 0], 1.0 - uv_raw[:, 1]])
    else:
        uv = np.zeros((len(v), 2), dtype=np.float64)
    return v, n, uv, faces


def build_physik(spec, achsen, lo_all, hi_all):
    laenge = float(hi_all[2] - lo_all[2])
    breite = float(hi_all[0] - lo_all[0])
    hoehe = float(hi_all[1] - lo_all[1])
    vz = float(achsen['vorn']['mitte'][2])
    hz = float(achsen['hinten']['mitte'][2])
    radstand = max(1.6, vz - hz)
    a = round(radstand * (0.48 if spec['drive'] == 'AWD' else (0.54 if spec['drive'] == 'RWD' else 0.40)), 4)
    b = round(radstand - a, 4)
    rv, rh = achsen['vorn'], achsen['hinten']
    return {
        'masse': float(spec['masse']),
        'schwerpunktHoehe': float(spec['h']),
        'radstand': round(radstand, 4),
        'a': a,
        'b': b,
        'vorderachse': round(vz, 4),
        'hinterachse': round(hz, 4),
        'laenge': round(laenge, 3),
        'breite': round(breite, 3),
        'hoehe': round(hoehe, 3),
        'massenVerteilung': 0.65,
        'lenkGrad': 31.0,
        'bremsVorn': 0.62,
        'cx': 0.38,
        'stirnflaeche': round(breite * hoehe * 0.82, 2),
        'auftriebVorn': 0.14,
        'auftriebHinten': 0.18,
        'fluegelVorn': 0.08,
        'fluegelHinten': 0.18,
        'leerlauf': 1100.0,
        'begrenzer': 7800.0,
        'reifen': {
            'vorn': {'radius': round(rv['radius'], 4), 'breite': round(rv['breite'], 4), 'spur': round(abs(2.0 * float(rv['mitte'][0])), 4), 'bodenfreiheit': BODEN, 'mu': 1.15},
            'hinten': {'radius': round(rh['radius'], 4), 'breite': round(rh['breite'], 4), 'spur': round(abs(2.0 * float(rh['mitte'][0])), 4), 'bodenfreiheit': BODEN, 'mu': 1.15},
        },
        'feder': {
            'vorn': {'k': 48000.0, 'druck': 4200.0, 'zug': 5600.0, 'weg': 0.18, 'stab': 16000.0},
            'hinten': {'k': 46000.0, 'druck': 4000.0, 'zug': 5400.0, 'weg': 0.19, 'stab': 14000.0},
        },
        'gefedert': round(spec['masse'] * 0.88, 1),
    }


def write_car_files(ziel, name, kennung, quelle, lizenz_txt, ecken, indizes, teile, spec, achsen, lo_all, hi_all, haube_v=0.45, haube_h=0.95):
    os.makedirs(ziel, exist_ok=True)
    with open(os.path.join(ziel, 'auto.bin'), 'wb') as f:
        f.write(b''.join(struct.pack('<8f', *e) for e in ecken))
        f.write(struct.pack('<%dH' % len(indizes), *indizes))
    ph = build_physik(spec, achsen, lo_all, hi_all)
    b, h, L = ph['breite'], ph['hoehe'], ph['laenge']
    front = [[round(b * 0.34 * sg, 3), round(h * 0.40, 3), round(hi_all[2] - 0.03, 3), 0.13] for sg in (1, -1)]
    rueck = [[round(b * 0.34 * sg, 3), round(h * 0.46, 3), round(lo_all[2] + 0.03, 3), 0.12] for sg in (1, -1)]
    meta = {
        'name': name,
        'kennung': kennung,
        'quelle': quelle,
        'lizenz': 'CC BY 4.0, siehe LIZENZ.txt',
        'koordinaten': 'm; +x links, +y oben, +z vorn',
        'ecken': len(ecken),
        'indizes': len(indizes),
        'indexAb': len(ecken) * 32,
        'schritt': 32,
        'schatten': 'shadow.png',
        'lichter': {'front': front, 'rueck': rueck, 'brems': [l[:3] + [0.15] for l in rueck]},
        'haube': {'vor': haube_v, 'hoch': haube_h},
        'physik': ph,
        'steckbrief': {
            'charakter': {'de': spec['char_de'], 'en': spec['char_en'], 'es': spec['char_es']},
            'motor': {'de': spec['motor_de'], 'en': spec['motor_en'], 'es': spec['motor_es']},
        },
        'teile': teile,
    }
    with io.open(os.path.join(ziel, 'auto.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    schatten_bauen(ziel)
    with io.open(os.path.join(ziel, 'LIZENZ.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(lizenz_txt)


def convert_pack():
    j, blob = parse_glb_raw(PACK_GLB)
    imgs = read_glb_images(j, blob)
    mat_to_img = {}
    for m in j.get('materials', []):
        bct = (m.get('pbrMetallicRoughness') or {}).get('baseColorTexture')
        if bct is not None:
            mat_to_img[m['name']] = j['textures'][bct['index']]['source']

    sc = trimesh.load(PACK_GLB, force='scene')
    by_img = {}
    for k in sc.graph.nodes_geometry:
        _, gn = sc.graph[k]
        mn = getattr(sc.geometry[gn].visual.material, 'name', '')
        im_idx = mat_to_img[mn]
        v, n, uv, f = xf_geom(sc, k)
        by_img.setdefault(im_idx, []).append({'node': k, 'v': v, 'n': n, 'uv': uv, 'f': f, 'wheel': 'wheel' in k.lower()})

    lizenz_tpl = """{name} (img/autos/{id}/) - Rallye-Modell fuer Infinite Rallye in OmegaSim

"1965-2002 Rally Cars" (https://skfb.ly/oRV67 / https://sketchfab.com/3d-models/1965-2002-rally-cars-2146acc1e3de409baf46d03a070d0526)
by supercarmodels (https://sketchfab.com/supercarmodels) is licensed under Creative Commons Attribution 4.0
International (CC BY 4.0), http://creativecommons.org/licenses/by/4.0/

Aenderungen (OmegaSim, 18.12.2026):
- Einzelnes Fahrzeug aus dem 18-Auto-Paket mit tools/rallye_autos.py extrahiert und auf OmegaSim-Achsen/Radstand normiert.
- Textur als 512px WebP gespeichert, Bodenschatten (shadow.png) und Garagen-Vorschau neu gerendert.
"""

    for im_idx, spec in PACK_AUTOS.items():
        cid = spec['id']
        ziel = os.path.join(REPO, 'img', 'autos', cid)
        parts = by_img[im_idx]
        wheels = [p for p in parts if p['wheel']]
        bodies = [p for p in parts if not p['wheel']]
        assert len(wheels) == 4, f'{cid}: expected 4 wheels, got {len(wheels)}'

        w_ctrs = np.array([(p['v'].min(0) + p['v'].max(0)) / 2.0 for p in wheels])
        cx = float(w_ctrs[:, 0].mean())
        cz = float(w_ctrs[:, 2].mean())
        y_boden = float(min(p['v'][:, 1].min() for p in wheels))

        # Zentrieren auf (cx, y_boden, cz)
        for p in parts:
            p['v'] = p['v'].copy()
            p['v'][:, 0] -= cx
            p['v'][:, 2] -= cz
            p['v'][:, 1] -= (y_boden if p['wheel'] else (y_boden + BODEN))

        # Linkes Vorderrad (x > 0, z > 0) und linkes Hinterrad (x > 0, z < 0)
        achsen = {}
        wheel_norm = []
        for p in wheels:
            lo, hi = p['v'].min(0), p['v'].max(0)
            mid = (lo + hi) / 2.0
            if mid[0] > 0:
                ax = 'vorn' if mid[2] > 0 else 'hinten'
                R = float((hi[1] - lo[1]) / 2.0)
                B = float(hi[0] - lo[0])
                achsen[ax] = {'mitte': mid.copy(), 'radius': R, 'breite': B}
                vv = p['v']
                einh = np.column_stack(((vv[:, 0] - mid[0]) / B, (vv[:, 1] - mid[1]) / (2.0 * R), (vv[:, 2] - mid[2]) / (2.0 * R)))
                nn = np.column_stack((p['n'][:, 0] * B, p['n'][:, 1] * 2.0 * R, p['n'][:, 2] * 2.0 * R))
                nn = nn / np.maximum(1e-9, np.linalg.norm(nn, axis=1, keepdims=True))
                wheel_norm.append((p['node'].split('_Default')[0] + '_' + ax, einh, nn, p['uv'], p['f'], ax))
        assert 'vorn' in achsen and 'hinten' in achsen, f'{cid}: missing front/rear left wheels'

        os.makedirs(ziel, exist_ok=True)
        speichere_webp(imgs[im_idx], os.path.join(ziel, 'tex.webp'), max_px=512, alpha=False, quality=85)

        ecken, indizes, teile = [], [], []

        def add_teil(tname, rolle, gruppe, v, n, uv, f, achse=None):
            e0, i0 = len(ecken), len(indizes)
            for k in range(len(v)):
                ecken.append((float(v[k, 0]), float(v[k, 1]), float(v[k, 2]),
                              float(n[k, 0]), float(n[k, 1]), float(n[k, 2]),
                              float(uv[k, 0]), float(uv[k, 1])))
            indizes.extend(int(x) for x in f.reshape(-1))
            t = {'name': tname, 'rolle': rolle, 'gruppe': gruppe, 'tex': 'tex.webp',
                 'ecke0': e0, 'ecken': len(v), 'index0': i0, 'indizes': len(f) * 3}
            if achse:
                t['achse'] = achse
            teile.append(t)

        for p in bodies:
            add_teil(p['node'].split('_Default')[0], 'anbau', 'auto', p['v'], p['n'], p['uv'], p['f'])
        for tname, einh, nn, uv, f, ax in wheel_norm:
            add_teil(tname, 'rad', 'rad', einh, nn, uv, f, ax)

        all_v = np.vstack([p['v'] for p in bodies])
        write_car_files(
            ziel, spec['name'], cid,
            '"1965-2002 Rally Cars" (supercarmodels, Sketchfab); tools/rallye_autos.py',
            lizenz_tpl.format(name=spec['name'], id=cid),
            ecken, indizes, teile, spec, achsen, all_v.min(0), all_v.max(0),
        )
        print(f'  {cid:16s}: tris={len(indizes)//3:4d} parts={len(teile)} Rv={achsen["vorn"]["radius"]:.3f} L={all_v[:,2].max()-all_v[:,2].min():.2f}')


def convert_yaris():
    cid = YARIS_META['id']
    ziel = os.path.join(REPO, 'img', 'autos', cid)
    os.makedirs(ziel, exist_ok=True)
    j, blob = parse_glb_raw(YARIS_GLB)
    imgs = read_glb_images(j, blob)

    # Sichtbare Aussenmaterialien + Scheiben + Cockpit-Rahmen (schwere verdeckte Motor-/Innenraum-Meshes aussparen)
    KEEP_MATS = {
        'yaris_rally1_23_external_car_paint':   ('anbau', 'car_paint.webp', 1024, [0.516573, 0.516573, 0.516573]),
        'yaris_rally1_23_external_dynamic':     ('anbau', 'external_dyn.webp', 512, [0.80305, 0.80305, 0.80305]),
        'yaris_rally1_23_external':             ('anbau', 'external.webp', 512, None),
        'yaris_rally1_23_mat_carbon':           ('anbau', 'carbon.webp', 512, None),
        'yaris_rally1_23_external_transparent': ('glas',  'glas.webp', 16, None),
        'yaris_rally1_23_cockpit.001':          ('anbau', 'cockpit.webp', 256, None),
        'yaris_rally1_23_cabin2':               ('anbau', 'cabin.webp', 256, [0.681145, 0.681145, 0.681145]),
    }
    mat_img_idx = {}
    for m in j['materials']:
        bct = (m.get('pbrMetallicRoughness') or {}).get('baseColorTexture')
        if bct is not None:
            mat_img_idx[m['name']] = j['textures'][bct['index']]['source']

    for mn, (rolle, tname, maxpx, fac) in KEEP_MATS.items():
        if rolle == 'glas':
            Image.new('RGBA', (16, 16), (18, 24, 30, 145)).save(os.path.join(ziel, tname), 'WEBP', quality=85)
        else:
            speichere_webp(imgs[mat_img_idx[mn]], os.path.join(ziel, tname), max_px=maxpx, alpha=False, quality=84, factor=fac)

    sc = trimesh.load(YARIS_GLB, force='scene')
    WHEEL_LEFT = {'Object_11': 'vorn', 'Object_14': 'hinten'}
    WHEEL_RIGHT = {'Object_17', 'Object_20'}
    ALL_WHEELS = set(WHEEL_LEFT.keys()) | WHEEL_RIGHT

    raw_parts = []
    wheel_boxes = []
    for k in sc.graph.nodes_geometry:
        _, gn = sc.graph[k]
        mn = getattr(sc.geometry[gn].visual.material, 'name', '')
        if k in ALL_WHEELS:
            v, n, uv, f = xf_geom(sc, k)
            wheel_boxes.append((v.min(0), v.max(0)))
            if k in WHEEL_LEFT:
                raw_parts.append({'node': k, 'mn': mn, 'rolle': 'rad', 'tex': 'external_dyn.webp', 'ax': WHEEL_LEFT[k], 'v': v, 'n': n, 'uv': uv, 'f': f})
        elif mn in KEEP_MATS:
            rolle, tex, _, _ = KEEP_MATS[mn]
            v, n, uv, f = xf_geom(sc, k)
            raw_parts.append({'node': k, 'mn': mn, 'rolle': rolle, 'tex': tex, 'ax': None, 'v': v, 'n': n, 'uv': uv, 'f': f})

    w_ctrs = np.array([(lo + hi) / 2.0 for lo, hi in wheel_boxes])
    cx = float(w_ctrs[:, 0].mean())
    cz = float(w_ctrs[:, 2].mean())
    y_boden = float(min(lo[1] for lo, _ in wheel_boxes))

    for p in raw_parts:
        p['v'] = p['v'].copy()
        p['v'][:, 0] -= cx
        p['v'][:, 2] -= cz
        p['v'][:, 1] -= (y_boden if p['rolle'] == 'rad' else (y_boden + BODEN))

    achsen = {}
    ecken, indizes, teile = [], [], []

    # UV-erhaltende Halbkanten-Reduktion fuer grosses WRC-Mesh auf ~38.000 Dreiecke (scharfe Lackierung & hohe Ultra-FPS)
    tot_f = sum(len(p['f']) for p in raw_parts)
    ziel_f = 38000.0
    anteil = min(1.0, ziel_f / max(1, tot_f))

    for p in raw_parts:
        v, n, uv, f = p['v'], p['n'], p['uv'], p['f']
        ax = p['ax']
        if ax:
            lo, hi = v.min(0), v.max(0)
            mid = (lo + hi) / 2.0
            R = float((hi[1] - lo[1]) / 2.0)
            B = float(hi[0] - lo[0])
            achsen[ax] = {'mitte': mid.copy(), 'radius': R, 'breite': B}
            v = np.column_stack(((v[:, 0] - mid[0]) / B, (v[:, 1] - mid[1]) / (2.0 * R), (v[:, 2] - mid[2]) / (2.0 * R)))
            n = np.column_stack((n[:, 0] * B, n[:, 1] * 2.0 * R, n[:, 2] * 2.0 * R))
            n = n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))

        V8 = np.column_stack([v, n, uv]).astype(np.float32)
        T = f.astype(np.int64)
        if len(T) > 1200 and p['rolle'] != 'glas':
            a_t = max(0.32 if not ax else 0.42, anteil)
            V8, T = modell_perf.vereinfache_teil(V8, T, a_t)
        assert len(V8) <= 65535, f'Yaris part too big: {p["node"]} {len(V8)}'

        e0, i0 = len(ecken), len(indizes)
        for row in V8:
            ecken.append(tuple(float(x) for x in row))
        indizes.extend(int(x) for x in T.reshape(-1))
        t = {'name': p['node'] + '_' + p['mn'].replace('yaris_rally1_23_', ''),
             'rolle': p['rolle'], 'gruppe': 'rad' if ax else 'auto', 'tex': p['tex'],
             'ecke0': e0, 'ecken': len(V8), 'index0': i0, 'indizes': len(T) * 3}
        if ax:
            t['achse'] = ax
        teile.append(t)

    all_v = np.vstack([p['v'] for p in raw_parts if not p['ax']])
    liz = """Toyota GR Yaris Rally1 WRC (img/autos/rally_yaris/) - Rallye-Modell fuer Infinite Rallye in OmegaSim

"Toyota GR Yaris Rally WRC | www.vecarz.com" (https://sketchfab.com/3d-models/toyota-gr-yaris-rally-wrc-wwwvecarzcom-1c2ce5ff548f4ab49d72183d1e0f2afe)
by vecarz (https://sketchfab.com/heynic) is licensed under Creative Commons Attribution 4.0
International (CC BY 4.0), http://creativecommons.org/licenses/by/4.0/

Aenderungen (OmegaSim, 18.12.2026):
- Mit tools/rallye_autos.py konvertiert, versteckte Innenraum-/Motorraum-Teile entfernt, Texturen auf kompakte WebP skaliert,
  per Halbkanten-Kollaps auf Ultra-taugliche Dreieckszahl sowie Performance-LOD (auto_perf, k16) verkleinert und Bodenschatten/Vorschau gerendert.
"""
    write_car_files(
        ziel, YARIS_META['name'], cid,
        '"Toyota GR Yaris Rally WRC | www.vecarz.com" (vecarz, Sketchfab); tools/rallye_autos.py',
        liz, ecken, indizes, teile, YARIS_META, achsen, all_v.min(0), all_v.max(0),
        haube_v=0.55, haube_h=0.98,
    )
    print(f'  {cid:16s}: tris={len(indizes)//3:5d} parts={len(teile)} Rv={achsen["vorn"]["radius"]:.3f} L={all_v[:,2].max()-all_v[:,2].min():.2f}')


if __name__ == '__main__':
    print('Konvertiere 1965-2002 Rallye-Paket...')
    convert_pack()
    print('Konvertiere Toyota GR Yaris Rally1 WRC...')
    convert_yaris()
    print('Fertig.')
