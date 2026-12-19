"""Endstuecke des Steg-Curbs (Toernerschleifen 2.0, 2.0 Bruecke, V3) aus dem Fusion-Modell des InDeQ-Rings.

18.12.2026 BESTELLT (Gnen54): "Am Anfang und Ende des Curbs zwischen Boxengasse und Startziel ... sind die Endstuecke nicht
integriert ... Die Teile kannst du im Prinzip aus dem InDeQ-Ring nehmen."
Aus dem OBJ werden CurbV2EML und CurbV2EMR (Spiegelbilder) gelesen: Wulst (Hoehe > 3 mm ueber der Platte), Zapfen (das Stueck
Wulst ueber die Platte hinaus, steckt im Curb) und Platte. Je Steg-Ende wird die Variante gewaehlt, deren Wulst auf derselben
Seite liegt wie beim Steg-Curb (Boxenseite, wie auf dem InDeQ-Ring), gedreht (nicht gespiegelt) und mit der Plattenkante an das
Curb-Ende gesetzt. Masse: Modell-mm * E_MM wie alle Toerner-Strecken.
Ergebnis in der Strecken-JSON: stegCurbSeite (+1/-1 zur Steg-Normalen (-dy, dx)), stegEnden = [{tri: [x,h,y]*3 + Helligkeit, ...],
wulst: [[x0,y0],[x1,y1]]}].
Aufruf: python steg_curb_enden.py modell.obj strecke.json [strecke2.json ...]
"""
import json, os, sys
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(__file__))
from toerner3_steilkurve import E_MM
from toerner3_fusion import lies_obj

KUERZEN = 0.6   # wie VF_STEG_CURB.kurz in 60d-virtuell.js


def teil(V, g):
    F = np.array(g['f']); u = np.unique(F)
    baum = cKDTree(V[u, :2]); rel = np.zeros(len(V))
    for k, nb in zip(u, baum.query_ball_point(V[u, :2], 6.0)): rel[k] = V[k, 2] - V[u[nb], 2].min()
    wul = u[rel[u] > 3.0]; pla = u[rel[u] < 1.5]
    c = V[wul, :2].mean(0); w, ev = np.linalg.eigh(np.cov((V[wul, :2] - c).T)); ax = ev[:, 1]
    sw = (V[wul, :2] - c) @ ax; sp = (V[pla, :2] - c) @ ax
    # Zapfen: Ende, an dem der Wulst ueber die Platte hinausragt -> a zeigt vom Zapfen weg (nach aussen)
    if sw.max() - sp.max() > sp.min() - sw.min(): ax = -ax; sw, sp = -sw, -sp
    a = ax; n = np.array([-a[1], a[0]])
    kante = sp.min()                          # Plattenkante am Zapfen (liegt am Curb-Ende an)
    seite = np.sign(((V[wul, :2] - c) @ n).mean() - ((V[pla, :2] - c) @ n).mean())
    wl = (V[wul, :2] - c) @ n
    return {'F': F, 'c': c, 'a': a, 'n': n, 'kante': kante, 'seite': seite, 'wq': float(np.median(wl)), 'z0': V[u, 2].min(),
            'ws': (sw.min(), sw.max())}


def main(obj, strecken):
    V, G = lies_obj(obj)
    T = {}
    for g in G:
        b = g['name'].split(' (')[0]
        if b in ('CurbV2EML', 'CurbV2EMR') and b not in T: T[b] = teil(V, g)
    for st in strecken:
        d = json.load(open(st, encoding='utf-8'))
        P = np.array([p[:2] for p in d['pts']], float); S = np.array([q[:2] for q in d['steg']['pts']], float)
        hb = d['steg'].get('b', 2) / 2
        # Boxenseite des Stegs: weg von der Fahrbahn (naechster Mittellinienpunkt)
        m = S[len(S) // 2]; t = S[len(S) // 2 + 1] - S[len(S) // 2 - 1]; t /= np.linalg.norm(t); ns = np.array([-t[1], t[0]])
        i = ((P - m) ** 2).sum(1).argmin(); sseite = 1.0 if (m - P[i]) @ ns > 0 else -1.0
        d['stegCurbSeite'] = sseite
        enden = []
        for anf, (e, q) in ((True, (S[0], S[1])), (False, (S[-1], S[-2]))):
            r = e - q; L = np.linalg.norm(r); r /= L; e = e - r * KUERZEN          # gekuerztes Curb-Ende wie im JS
            nw = np.array([-r[1], r[0]])
            # Steg-Normale an diesem Ende (Richtung der Polylinie) -> Boxenseite in Weltrichtung
            tt = (S[1] - S[0]) if anf else (S[-1] - S[-2]); tt = tt / np.linalg.norm(tt)
            box = np.array([-tt[1], tt[0]]) * sseite
            welt = np.sign(nw @ box)               # Wulst links (+) oder rechts (-) von der Aussenrichtung r
            print('  Ende', 'Anfang' if anf else 'Ende', 'welt', welt, {n: K['seite'] for n, K in T.items()})
            k = next(K for K in T.values() if K['seite'] == welt)
            # Abbildung: Teil-Achse a -> r, n -> nw (Drehung, da beide rechtshaendig gewaehlt)
            wulstQ = hb - 0.45 / 2                 # Wulstmitte des Steg-Curbs (VF_STEG_CURB.wulstB) quer zur Mitte
            def abb(p):
                s_ = (p[:2] - k['c']) @ k['a'] - k['kante']; q_ = (p[:2] - k['c']) @ k['n'] - k['wq']
                xy = e + r * s_ * E_MM + nw * (q_ * E_MM + welt * wulstQ)
                return [float(xy[0]), float((p[2] - k['z0']) * E_MM), float(xy[1])]
            tri = []
            for f in k['F']:
                A, B, C = (np.array(abb(V[j])) for j in f)
                nn = np.cross(B - A, C - A); l = np.linalg.norm(nn)
                if l < 1e-9: continue
                hell = 0.74 + 0.26 * abs(nn[1] / l)
                tri.append([round(v, 3) for v in (*A, *B, *C)] + [round(hell, 3)])
            w0 = e + nw * welt * wulstQ; w1 = w0 + r * (k['ws'][1] - k['kante']) * E_MM
            enden.append({'tri': tri, 'wulst': [[round(float(w0[0]), 3), round(float(w0[1]), 3)], [round(float(w1[0]), 3), round(float(w1[1]), 3)]]})
        d['stegEnden'] = enden
        json.dump(d, open(st, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(st, 'Seite', sseite, 'Dreiecke', [len(x['tri']) for x in enden])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
