"""Szenerie des Hockenheimrings aus dem Sketchfab-Modell (SidewalkNZ, CC BY 4.0) -> img/strecken/hockenheim/szene.{json,bin,*}
Format wie tools/gltf_modell.py (v2), eine Variante, ein Teil je Material und Stufe ('q' Quality, 'p' Performance).
Alle Koordinaten sind schon Karteneinheiten (Meter mal Massstab minus Versatz der Strecke), durch 100 geteilt (die App
zeichnet das Modell mit Instanz-Skalierung 100 am Ursprung).
Aufruf: szene.py <rohordner> <zielordner> [versatz.json [hockenheim.json]]
v1.8.70 (echte Strecke): mit hockenheim.json (echt-Daten) steht jedes Objekt auf dem Gelaende (gleiches Raster wie die App,
echt_lib.gel_aus_strecke): kleine Objekte (bis 60 m) als Ganzes auf der tiefsten Bodenhoehe ihres Grundrisses (kein Schweben, der
Rest steckt als Fundament im Boden), lange (Tribuenen, Boxengebaeude) folgen dem Boden je Ecke. Leitplanken, Betonmauern,
Reifenstapel und Bandenreifen des Modells entfallen dann: die Begrenzungen kommen aus OSM (hockenheim.json 'mauern')."""
import sys, re, os, json, collections, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from gl import G
except ImportError:
    from hockenheim_gl import G
from PIL import Image
R, ZIEL = sys.argv[1], sys.argv[2]
T = os.path.dirname(os.path.abspath(__file__))
vj = json.load(open(sys.argv[3] if len(sys.argv) > 3 else T + '/versatz.json')); SC = vj['sc']; VX, VZ = vj['versatz']
GEL = None
if len(sys.argv) > 4:
    from echt_lib import gel_aus_strecke, gel_wert
    GEL = gel_aus_strecke(sys.argv[4])
g = G(R); d = g.d
os.makedirs(ZIEL, exist_ok=True)
# Auswahl: (Regex auf den Namen, Stufe: 'pq' beide, 'q' nur Quality, Ziel-Anteil Quality, Ziel-Anteil Performance)
REGELN = [
    (r'^hoc_grandstand', 'pq', 0.45, 0.22), (r'^hoc_mercedes', 'pq', 0.5, 0.25), (r'^hoc_pit_garages', 'pq', 0.5, 0.35),
    (r'^hoc_pit_wall', 'q', 0.45, 0.0), (r'^hoc_pit_fence', 'q', 0.6, 1.0), (r'^hoc_gantry|^hoc_clock_gantry', 'pq', 0.5, 0.3),
    (r'^hoc_radio_(mast|tower)', 'pq', 0.6, 0.35), (r'^jumbotron_b', 'pq', 0.5, 0.25), (r'^marquee_[bc]($|[^a-z])', 'pq', 0.45, 0.22),
    (r'^marquee_lrg', 'q', 0.5, 1.0), (r'^hoc_marshall_hut', 'q', 0.3, 1.0),
    (r'^hoc_portacabin', 'q', 0.5, 1.0), (r'^hoc_toilet_block', 'q', 0.5, 1.0), (r'^crane_platform', 'q', 0.4, 1.0),
    (r'^camera_stand', 'q', 0.4, 1.0), (r'^recovery_crane', 'q', 0.5, 1.0), (r'^hoc_track_lights', 'q', 0.5, 1.0),
] + ([] if len(sys.argv) > 4 else [
    (r'^armco_white|^hoc_armco', 'q', 0.45, 1.0), (r'^concrete_base|^concrete_end|^fence_concrete', 'q', 0.4, 1.0),
    (r'^tyrewall', 'q', 0.4, 1.0), (r'^hoc_sponsor_tyre', 'q', 0.5, 1.0),
])
def regel(n):
    for rx, st, fq, fp in REGELN:
        if re.search(rx, n): return st, fq, fp
    return None
# Instanzen sammeln
inst = collections.OrderedDict()
for nm, path, mat, V, F, uv, N in g.prims(normals=True):
    if not path[3].startswith(('objects', 'ornaments')) or len(path) < 5: continue
    r = regel(path[4])
    if not r: continue
    if mat is None or uv is None: continue
    I = inst.setdefault(path[4], {'r': r, 'prims': []}); I['prims'].append((mat, V, F, uv, N))
print('Instanzen', len(inst))

def cluster(V, N, UV, F, ziel_dreiecke):
    """Eckenverschmelzung im Raster; Zellgroesse per Halbierung bis ziel_dreiecke erreicht sind."""
    if len(F) <= ziel_dreiecke: return V, N, UV, F
    ext = (V.max(0) - V.min(0)).max()
    lo, hi = ext / 2000.0, ext / 2.0
    best = None
    for _ in range(14):
        c = (lo * hi) ** 0.5
        key = np.floor((V - V.min(0)) / c).astype(np.int64)
        _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1)
        F2 = inv[F]
        ok = (F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])
        n = int(ok.sum())
        best = (inv, F2[ok])
        if n > ziel_dreiecke: lo = c
        else: hi = c
    inv, F2 = best
    nn = inv.max() + 1
    cnt = np.bincount(inv, minlength=nn).astype(float)
    V2 = np.stack([np.bincount(inv, V[:, a], nn) / cnt for a in range(3)], 1)
    N2 = np.stack([np.bincount(inv, N[:, a], nn) for a in range(3)], 1); N2 /= np.linalg.norm(N2, axis=1)[:, None] + 1e-9
    first = np.full(nn, -1); first[inv[::-1]] = np.arange(len(inv))[::-1]
    UV2 = UV[first]
    # doppelte Dreiecke entfernen
    srt = np.sort(F2, axis=1); _, ui = np.unique(srt, axis=0, return_index=True)
    return V2, N2, UV2, F2[np.sort(ui)]

teile = {}   # (stufe, mat) -> Listen
def anhaengen(stufe, mat, V, N, UV, F):
    t = teile.setdefault((stufe, mat), {'v': [], 'n': [], 'uv': [], 'f': [], 'z': 0})
    t['v'].append(V); t['n'].append(N); t['uv'].append(UV); t['f'].append(F + t['z']); t['z'] += len(V)

gesamt = {'q': 0, 'p': 0}
kat = collections.Counter(); katn = collections.Counter()
for name, I in inst.items():
    st, fq, fp = I['r']
    allV = np.concatenate([p[1] for p in I['prims']]); ymin = allV[:, 1].min()
    # v1.8.70: Bodenhoehe (Karteneinheiten) je Objekt bzw. je Ecke
    fest = None
    if GEL is not None:
        gx = allV[:, 0] * SC - VX; gz = allV[:, 2] * SC - VZ
        ausd = max(np.ptp(allV[:, 0]), np.ptp(allV[:, 2]))
        fest = float(gel_wert(GEL, gx, gz).min()) if ausd < 60 else None
    # Instanz auf den Boden (die Karte ist flach)
    tris = sum(len(p[2]) for p in I['prims'])
    for stufe, anteil in (('q', fq), ('p', fp)):
        if stufe == 'q' and 'q' not in st and 'p' not in st: continue
        if stufe == 'p' and 'p' not in st: continue
        if anteil <= 0: continue
        for mat, V, F, uv, N in I['prims']:
            if N is None: N = np.tile([0.0, 1.0, 0.0], (len(V), 1))
            Vw = V.copy(); Vw[:, 1] -= ymin
            if GEL is not None:
                # Bodenhoehe in Modell-Metern dazu (Karteneinheiten / SC)
                Vw[:, 1] += (fest if fest is not None else gel_wert(GEL, V[:, 0] * SC - VX, V[:, 2] * SC - VZ)) / SC
            ziel = max(2, int(round(len(F) * anteil)))
            V2, N2, UV2, F2 = cluster(Vw, N, uv.astype(float), F, ziel) if anteil < 0.98 and len(F) > 60 else (Vw, N, uv.astype(float), F)
            # Karteneinheiten, geteilt durch 100
            A = np.empty_like(V2)
            A[:, 0] = (V2[:, 0] * SC - VX) / 100.0; A[:, 1] = (V2[:, 1] * SC) / 100.0; A[:, 2] = (V2[:, 2] * SC - VZ) / 100.0
            anhaengen(stufe, mat, A, N2, UV2, F2)
            gesamt[stufe] += len(F2)
            kat[(stufe, re.sub(r'[~_]?[0-9].*$', '', name))] += len(F2)
for k, v in sorted(kat.items(), key=lambda kv: -kv[1])[:40]: print(k, v)
print('Dreiecke Quality', gesamt['q'], 'Performance', gesamt['p'])
# Texturen
TEX_MAX = {44: 256, 49: 256, 45: 256, 46: 256, 34: 256}
texliste, texnr = [], {}
def textur(mat):
    if mat in texnr: return texnr[mat]
    mt = d['materials'][mat]; ti = mt['pbrMetallicRoughness'].get('baseColorTexture', {}).get('index')
    if ti is None:
        im = Image.new('RGB', (4, 4), (184, 184, 180)); alpha = False; wdh = False
    else:
        im = Image.open(R + '/' + d['images'][d['textures'][ti]['source']]['uri']); im.load()
        alpha = mt.get('alphaMode') == 'MASK' and im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250
    hoechst = TEX_MAX.get(mat, 128)
    def pot(n):
        p = 1
        while p * 2 <= min(n, hoechst): p *= 2
        return max(4, p)
    im = im.convert('RGBA' if alpha else 'RGB').resize((pot(im.size[0]), pot(im.size[1])), Image.LANCZOS)
    datei = 'm%d.%s' % (mat, 'png' if alpha else 'jpg')
    if alpha: im.save(ZIEL + '/' + datei, optimize=True)
    else: im.save(ZIEL + '/' + datei, quality=80, optimize=True)
    texnr[mat] = len(texliste); texliste.append({'datei': datei, 'wdh': True})
    return texnr[mat]
ecken, idx, meta_teile = [], [], []
for (stufe, mat), t in sorted(teile.items(), key=lambda kv: (kv[0][0], kv[0][1])):
    V = np.concatenate(t['v']); N = np.concatenate(t['n']); UV = np.concatenate(t['uv']); F = np.concatenate(t['f'])
    # in Teile mit hoechstens 65000 Ecken schneiden (Dreiecke nach erster Ecke sortiert)
    ordn = np.argsort(F[:, 0]); F = F[ordn]
    start = 0
    while start < len(F):
        ende = start
        lo = F[start, 0]
        while ende < len(F) and F[ende].max() - lo < 64000 and ende - start < 400000: ende += 1
        if ende == start: ende = start + 1
        sub = F[start:ende]; benutzt, neu = np.unique(sub.reshape(-1), return_inverse=True)
        neu = neu.reshape(-1, 3)
        if len(benutzt) > 65535: raise SystemExit('Teil zu gross')
        e0 = len(ecken) // 8
        # v1.8.45: glTF-v zaehlt von oben wie die hochgeladenen Bildzeilen (kein 1 - v): sonst stehen Tafeln und Banden auf dem Kopf
        ecken.extend(np.column_stack((V[benutzt], N[benutzt], UV[benutzt][:, 0], UV[benutzt][:, 1])).astype('<f4').reshape(-1).tolist())
        i0 = len(idx); idx.extend(neu.reshape(-1).tolist())
        tt = {'name': 'm%d' % mat, 'variante': 0, 'tex': textur(mat), 'ecke0': e0, 'ecken': len(benutzt), 'index0': i0, 'indizes': len(neu) * 3}
        if stufe == 'q' and ('q', mat) in teile and False: pass
        tt['stufe'] = stufe
        meta_teile.append(tt)
        start = ende
open(ZIEL + '/szene.bin', 'wb').write(np.array(ecken, dtype='<f4').tobytes() + np.array(idx, dtype='<u2').tobytes())
meta = {'v': 2, 'titel': 'Hockenheimring Szenerie', 'texturen': texliste, 'varianten': 1, 'teile': meta_teile,
        'ecken': len(ecken) // 8, 'indizes': len(idx), 'groesse': {'breite': 1, 'tiefe': 1, 'hoehe': 1},
        'quelle': 'https://sketchfab.com/3d-models/hockenheimring-baaf504a7b8b4a2aa04e0fde5d6f9866', 'autor': 'SidewalkNZ', 'lizenz': 'CC BY 4.0',
        'dreiecke': {'q': gesamt['q'], 'p': gesamt['p']}}
json.dump(meta, open(ZIEL + '/szene.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('Teile', len(meta_teile), 'Ecken', meta['ecken'], 'Indizes', meta['indizes'], 'bin KB', (len(ecken) * 4 + len(idx) * 2) // 1024)
