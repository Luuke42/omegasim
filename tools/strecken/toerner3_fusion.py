"""Fusion-Modell des InDeQ-Rings (Gnen54, OBJ in mm, Z oben) in die Szene der Toernerschleife V3 Steilkurve.

Fusion: Ursprung Plattenmitte, X rechts, Y oben (Druckbild-Draufsicht), mm. JSON: x = X * E, y = -Y * E (y nach unten).
Hoehe: Randsteine folgen je Ecke der Bahnhoehe (Steilkurve), alle anderen Teile stehen als Ganzes auf der Hoehe ihrer Mitte.
Farben aus der MTL als kleine Palette (Textur 1). Die Startampel aus Fusion wird ausgelassen: sie kommt als schaltende
Ampel nach dem Add-on Startampel in die App.
Aufruf: python toerner3_fusion.py modell.obj modell.mtl zielordner toerner3steil.json
"""
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from toerner3_steilkurve import E_MM
from echt_lib import gel_aus_strecke, gel_wert

AUSLASSEN = ('StartAmpel', 'TörnSchleife')   # TörnSchleife = Grundplatte (18.12.2026): die Matte liegt schon dort
FOLGT_BODEN = ('Curb', 'Bande', 'CH-BandenHalter', 'Körper')   # Körper5..9 = Gelaende 1..5 (Gnen54, 18.12.2026)
# Fusion-Erscheinungsbilder (Holz, Beton) kommen nicht in die MTL: Farben je Bauteil nach Gnen54 (17.12.2026).
FARBE_TEIL = {'Dach': 'schwarz', 'Boden': 'schwarz', 'WandHinten': 'beton',
              'WandVorne': 'kiefer', 'WandLinks': 'kiefer', 'TrennwandLinks': 'kiefer', 'TrennwandRechts': 'kiefer', 'SS-Muschel': 'shellgelb',
              'Körper5': 'sandstein', 'Körper6': 'sandstein', 'Körper7': 'sandstein', 'Körper8': 'sandstein', 'Körper9': 'sandstein'}
# 18.12.2026 (abends) Gnen54: "bis auf den Zipfel links unten ... die anderen Gelaendeteile flacher ausfuehren und als Schotterbett
# uebernehmen" - Koerper5-7 nur noch als flaches Kiesbett der App (Belag 'kies', gezeichnet von Lukes Belag), kein Fusion-Koerper mehr.
# Der Zipfel links unten (Koerper8/9) bleibt als sandsteinfarbener Koerper. Koerper5-7: Hoehe auf ein Viertel (4 mm -> 1 mm),
# Textur schotter.jpg (Textur 2, wiederholt, Kachel SCHOTTER_KACHEL Einheiten), Kiesbett der App als Belag (bremst).
SCHOTTER = ('Körper5', 'Körper6', 'Körper7')
SCHOTTER_KACHEL = 6.0


def schotter_textur(pfad, W=512, seed=7):
    """Kachelbare Schotter-Textur: Kiesel in Grau-, Beige- und Brauntoenen mit Licht oben links und Schatten."""
    rnd = np.random.default_rng(seed)
    img = np.zeros((W, W, 3), np.float32) + np.array([0.42, 0.40, 0.36], np.float32)
    yy, xx = np.mgrid[0:W, 0:W]
    farben = np.array([[0.62, 0.60, 0.56], [0.55, 0.52, 0.47], [0.70, 0.66, 0.58], [0.48, 0.46, 0.44], [0.66, 0.58, 0.48], [0.58, 0.57, 0.55], [0.75, 0.73, 0.69]], np.float32)
    for _ in range(5200):
        cx, cy = rnd.uniform(0, W, 2); r = rnd.uniform(2.5, 8.0); el = rnd.uniform(0.6, 1.0); w = rnd.uniform(0, np.pi)
        f = farben[rnd.integers(len(farben))] * rnd.uniform(0.85, 1.1)
        x0, x1, y0, y1 = int(cx - r - 3), int(cx + r + 3), int(cy - r - 3), int(cy + r + 3)
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        dx, dy = X - cx, Y - cy
        u = (dx * np.cos(w) + dy * np.sin(w)) / r; v = (-dx * np.sin(w) + dy * np.cos(w)) / (r * el)
        d = u * u + v * v
        Xm, Ym = X % W, Y % W
        sch = (((dx - 1.5) * np.cos(w) + (dy - 1.5) * np.sin(w)) / r) ** 2 + ((-(dx - 1.5) * np.sin(w) + (dy - 1.5) * np.cos(w)) / (r * el)) ** 2
        ms = (sch < 1.0) & (d >= 1.0)
        img[Ym[ms], Xm[ms]] *= 0.6                       # Schatten unten rechts
        m = d < 1.0
        hl = 1.0 + 0.35 * (-(dx + dy) / (r * 1.41)) * (1 - d) - 0.25 * d
        img[Ym[m], Xm[m]] = (f[None, :] * hl[m][:, None])
    img += rnd.normal(0, 0.025, img.shape).astype(np.float32)
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(pfad, quality=88)
EIGENE = {'schwarz': [0.06, 0.06, 0.06], 'beton': [0.62, 0.62, 0.60], 'kiefer': [0.80, 0.63, 0.42], 'shellgelb': [1.0, 0.82, 0.0], 'sandstein': [0.80, 0.70, 0.52]}


def lies_mtl(p):
    farben, name = {}, None
    for z in open(p, encoding='utf-8', errors='replace'):
        if z.startswith('newmtl'): name = z.split(None, 1)[1].strip()
        elif z.startswith('Kd') and name: farben[name] = [float(v) for v in z.split()[1:4]]
    return farben


def lies_obj(p):
    V, gruppen, g, mat = [], [], None, None
    for z in open(p, encoding='utf-8', errors='replace'):
        if z.startswith('v '): V.append([float(v) for v in z.split()[1:4]])
        elif z.startswith('g '): g = {'name': z[2:].strip(), 'f': [], 'm': []}; gruppen.append(g)
        elif z.startswith('usemtl'): mat = z.split(None, 1)[1].strip()
        elif z.startswith('f ') and g is not None:
            ix = [int(t.split('/')[0]) - 1 for t in z.split()[1:]]
            for k in range(1, len(ix) - 1): g['f'].append((ix[0], ix[k], ix[k + 1])); g['m'].append(mat)
    return np.array(V), gruppen


def main(obj, mtl, ziel, strecke):
    farben = lies_mtl(mtl); farben.update(EIGENE)
    V, gruppen = lies_obj(obj)
    R = gel_aus_strecke(strecke)
    namen = sorted(farben)
    zelle = 16; spalten = 4; zeilen = 4          # 64 x 64 (Zweierpotenz, sonst bleibt die Textur in WebGL schwarz)
    assert len(namen) <= 16
    pal = Image.new('RGB', (spalten * zelle, max(1, zeilen) * zelle))
    uv = {}
    for k, n in enumerate(namen):
        cx, cy = k % spalten, k // spalten
        pal.paste(tuple(int(round(c * 255)) for c in farben[n]), (cx * zelle, cy * zelle, (cx + 1) * zelle, (cy + 1) * zelle))
        uv[n] = ((cx + 0.5) / spalten, (cy + 0.5) / max(1, zeilen))
    pal.save(os.path.join(ziel, 'palette.png'))
    vx, vy = json.load(open(strecke, encoding='utf-8')).get('_versatz', [0, 0])   # Platte = JSON + versatz (18.12.2026)
    P = np.c_[V[:, 0] * E_MM - vx, -V[:, 1] * E_MM - vy, V[:, 2] * E_MM]    # JSON x, y, Hoehe
    ecken, idx = [], []
    kies, kerb, curbs = [], set(), {}
    schotter = []
    matte = []   # 18.12.2026 BESTELLT (Gnen54): Gelaende 1-5 mit dem Druckbild der Matte statt Einheitsfarbe (Textur 0)
    from toerner3_steilkurve import BX, BY
    teile_aus, dreiecke = [], 0
    for g in gruppen:
        if any(g['name'].startswith(a) for a in AUSLASSEN) or not g['f']: teile_aus.append(g['name']); continue
        F = np.array(g['f'])
        basis = g['name'].split(' (')[0]
        if basis in FARBE_TEIL: g['m'] = [FARBE_TEIL[basis]] * len(g['m'])
        if any(g['name'].startswith(b) for b in FOLGT_BODEN):
            boden = gel_wert(R, P[:, 0], P[:, 1], 'h') if 'hb' not in locals() else hb
            hb = boden
            off = None
        else:
            u = np.unique(F); c = P[u, :2].mean(0)
            off = float(gel_wert(R, [c[0]], [c[1]], 'h')[0])
        rel = None
        if basis.startswith('Curb'):
            # 18.12.2026 BESTELLT (Gnen54): "Curbs ... auf der Fahrbahnflaeche, auf der Ebene, nur ruetteln, aber nicht
            # blockieren. Nur das, was hoch steht in die Z-Richtung, das gibt einen Crash." Jeder Curb = flache Platte
            # (~1 mm) + runder Wulst am Rand (~7 mm). Hoehe je Ecke ueber dem tiefsten Curb-Punkt im Umkreis 6 mm (Modell-mm).
            from scipy.spatial import cKDTree
            u = np.unique(F); baum = cKDTree(V[u, :2]); rel = {}
            for k, nb in zip(u, baum.query_ball_point(V[u, :2], 6.0)): rel[int(k)] = float(V[k, 2] - V[u[nb], 2].min())
        for (a, b, c), m in zip(g['f'], g['m']):
            pa, pb, pc = P[a].copy(), P[b].copy(), P[c].copy()
            for p, i in ((pa, a), (pb, b), (pc, c)): p[2] += (hb[i] if off is None else off) + 0.02
            n = np.cross(pb - pa, pc - pa)           # in (x, y, h): Rechtssystem gespiegelt durch y = -Y
            l = np.linalg.norm(n)
            if l < 1e-12: continue
            n = -n / l                                # Spiegelung y = -Y dreht den Umlaufsinn
            uu, vv = uv.get(m, uv[namen[0]])
            druck = False   # 18.12.: Druckbild auf dem Gelaende verworfen (Gnen54: "vorige Version war besser"), jetzt Sandstein
            if basis.startswith('Körper') and n[2] > 0.9:   # Oberseite: Kiesbett der App (Belag 'kies'), 2D in JSON-Koordinaten
                kies.extend([round(float(pa[0]), 2), round(float(pa[1]), 2), round(float(pb[0]), 2), round(float(pb[1]), 2), round(float(pc[0]), 2), round(float(pc[1]), 2)])
            if rel is not None and n[2] > 0.5:   # Oberseite: Wulst (> 3 mm) = Hindernislinie, flache Platte (< 1,5 mm) = Rattern
                ra = (rel[a] + rel[b] + rel[c]) / 3
                if ra > 3.0:
                    for p in (pa, pb, pc): curbs.setdefault(g['name'], set()).add((round(float(p[0]) * 2) / 2, round(float(p[1]) * 2) / 2))
                elif max(rel[a], rel[b], rel[c]) < 1.5:
                    for p in (pa, pb, pc, (pa + pb + pc) / 3): kerb.add((round(float(p[0])), round(float(p[1]))))
            if basis in SCHOTTER:                     # flach (Hoehe 1/4), Schottertextur nach Weltlage
                for p, i in ((pa, a), (pb, b), (pc, c)):
                    h = p[2] - 0.75 * P[i, 2]             # nur die Modellhoehe auf ein Viertel, Boden (Steilkurve) bleibt
                    schotter.append([p[0] / 100, h / 100, p[1] / 100, n[0], n[2], n[1], p[0] / SCHOTTER_KACHEL, p[1] / SCHOTTER_KACHEL])
                dreiecke += 1; continue
            for p in (pa, pb, pc):                    # Fusion (X,Y,Z) -> Welt (X, Z, -Y) ist eine Drehung: Umlaufsinn bleibt
                if druck:                             # u, v wie toerner3_matte (Platte = JSON + versatz)
                    matte.append([p[0] / 100, p[2] / 100, p[1] / 100, n[0], n[2], n[1], (p[0] + vx + BX) / (2 * BX), (p[1] + vy + BY) / (2 * BY)])
                else:
                    ecken.append([p[0] / 100, p[2] / 100, p[1] / 100, n[0], n[2], n[1], uu, vv])
            dreiecke += 1
    print('Dreiecke', dreiecke, 'ausgelassen', teile_aus, 'Kies-Dreiecke', len(kies) // 6, 'Curbs', len(curbs), 'Ratterpunkte', len(kerb))
    # 18.12.2026 BESTELLT (Gnen54): Gelaende 1-5 nicht befahrbar (Kiesbett der App, bremst auf dieser Strecke immer) und
    # Rattern auf den Curbs wie auf Lukes echten Strecken (vfEchtKerbBauen liest kerbPunkte).
    d = json.load(open(strecke, encoding='utf-8'))
    d['belag'] = [{'art': 'kies', 'tri': kies}] if kies else []
    # 18.12.2026 GEMELDET (Gnen54): "Curbs sind feste Hindernisse, da kann ich nicht drueber fahren" - statt Rattern
    # (kerbPunkte) je Curb ein Linienzug als unsichtbare Mauer (art 'curb', 60d3). Der Rand der Bahn rattert wie auf der V3.
    # 18.12.2026 (spaeter): nur der hochstehende Wulst ist Hindernis; die flache Platte rattert (kerbPunkte, 60d) zusaetzlich
    # zum Rumpeln am Bahnrand.
    d['kerbPunkte'] = sorted([list(k) for k in kerb])
    d['mauern'] = curb_mauern(d, curbs)
    json.dump(d, open(strecke, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    schotter_textur(os.path.join(ziel, 'schotter.jpg'))
    # 18.12.2026 (abends) Gnen54: Decals der Banden und der Dunlop-Bruecke (toerner3_decals.py)
    import toerner3_decals
    def nach_json(X, Y, Z, h0=None):
        x, y = X * E_MM - vx, -Y * E_MM - vy
        if h0 is None: h0 = nach_json.boden(x, y, json_xy=True)
        return x, y, Z * E_MM + h0 + 0.02
    def boden(a, b, json_xy=False):
        x, y = (a, b) if json_xy else (a * E_MM - vx, -b * E_MM - vy)
        return float(gel_wert(R, [x], [y], 'h')[0])
    nach_json.boden = boden
    dek = toerner3_decals.bauen(V, gruppen, ziel, nach_json)
    return np.array(ecken, dtype='<f4'), np.array(matte, dtype='<f4').reshape(-1, 8), np.array(schotter, dtype='<f4').reshape(-1, 8), dek


def curb_mauern(d, curbs):
    """Je Curb ein Linienzug entlang seiner bahnseitigen Kante (naechster Mittellinienpunkt, kleinster Seitenabstand)."""
    P = np.array([p[:2] for p in d['pts']], float); n = len(P)
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0); T /= np.linalg.norm(T, axis=1)[:, None] + 1e-9
    N = np.c_[-T[:, 1], T[:, 0]]
    out = []
    for name, pk in curbs.items():
        Q = np.array(sorted(pk), float)
        if len(Q) < 4: continue
        d2 = ((Q[:, None, :] - P[None, :, :]) ** 2).sum(-1); i = d2.argmin(1)
        lat = ((Q - P[i]) * N[i]).sum(1)
        bins = {}
        for k in range(len(Q)):
            b = int(i[k]); a = abs(lat[k])
            if b not in bins or a < bins[b][0]: bins[b] = (a, Q[k])
        keys = sorted(bins)
        # Lauf ueber den Rundenanfang zusammenhaengend sortieren
        if keys and keys[0] < 5 and keys[-1] > n - 5:
            cut = next((j for j in range(1, len(keys)) if keys[j] - keys[j - 1] > 5), None)
            if cut: keys = keys[cut:] + keys[:cut]
        zug = []
        for j, b in enumerate(keys):
            if zug and min(abs(b - keys[j - 1]), n - abs(b - keys[j - 1])) > 5:
                if len(zug) > 1: out.append({'art': 'curb', 'pts': zug})
                zug = []
            q = bins[b][1]; zug.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        if len(zug) > 1: out.append({'art': 'curb', 'pts': zug})
    return out


def anhaengen(ziel, E, EM=None, ES=None, DEK=()):
    m = json.load(open(os.path.join(ziel, 'szene.json'), encoding='utf-8'))
    bin_ = open(os.path.join(ziel, 'szene.bin'), 'rb').read()
    ne, ni = m['ecken'], m['indizes']
    alt_e = np.frombuffer(bin_[:ne * 32], dtype='<f4'); alt_i = np.frombuffer(bin_[ne * 32:ne * 32 + ni * 2], dtype='<u2')
    teile = [t for t in m['teile'] if t['name'] == 'matte']
    # nur die Matte behalten (sonst waechst szene.bin bei jedem Lauf um die alten Fusion-Ecken)
    me = max(t['ecke0'] + t['ecken'] for t in teile); mi = max(t['index0'] + t['indizes'] for t in teile)
    alt_e = alt_e[:me * 8]; alt_i = alt_i[:mi]; ne, ni = me, mi
    m['texturen'] = m['texturen'][:1] + [{'datei': 'palette.png', 'wdh': False}, {'datei': 'schotter.jpg', 'wdh': True}] + [{'datei': t, 'wdh': False} for t, _ in DEK]
    neu_e, neu_i = [alt_e], [alt_i]; e_ges, i_ges = ne, ni
    BL = 60000 // 3 * 3
    leer = np.zeros((0, 8), '<f4')
    for name, tex, A in [('fusion', 1, E), ('gelaende', 0, EM if EM is not None else leer), ('schotter', 2, ES if ES is not None else leer)] + [('decal', 3 + k, A_) for k, (_, A_) in enumerate(DEK)]:
        for s in range(0, len(A), BL):
            blk = A[s:s + BL]; k = len(blk)
            sub = np.arange(k, dtype='<u2')
            for st in ('q', 'p'):
                teile.append({'name': name, 'variante': 0, 'tex': tex, 'ecke0': e_ges, 'ecken': k, 'index0': i_ges, 'indizes': k, 'stufe': st})
            neu_e.append(blk.reshape(-1)); neu_i.append(sub); e_ges += k; i_ges += k
    m['teile'] = teile; m['ecken'] = e_ges; m['indizes'] = i_ges
    m['dreiecke'] = {'q': i_ges // 3, 'p': i_ges // 3}
    open(os.path.join(ziel, 'szene.bin'), 'wb').write(np.concatenate(neu_e).astype('<f4').tobytes() + np.concatenate(neu_i).astype('<u2').tobytes())
    json.dump(m, open(os.path.join(ziel, 'szene.json'), 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    E, EM, ES, DEK = main(*sys.argv[1:5])
    anhaengen(sys.argv[3], E, EM, ES, DEK)
