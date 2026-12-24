#!/usr/bin/env python3
"""Leichte Automodelle (auto_perf.bin) auf Splitter und Loecher pruefen und die betroffenen Flaechen neu vereinfachen.

v2.0.14: Beim Porsche 992 GT3 R ragte in Performance ein schwarzes Dreieck aus dem Dach, der Fluegel war verzogen. Beim starken Vereinfachen hatten sich
einzelne Dreiecke quer durchs Auto gespannt (beim Porsche 130 im Teil EXT_Mechanics, zusammen 7 m2). Dieses Werkzeug misst je Dreieck den Abstand zur
Oberflaeche desselben Teils im vollen Modell (auto.bin). Zusammenhaengende Flaechen mit Ausreissern ueber GRENZE werden aus dem vollen Teil neu
vereinfacht (Halbkanten-Kollaps aus modell_perf.py: jede Ecke bleibt eine Originalecke); rund um Splitter und Loecher bleiben die Ecken stehen, bis nichts mehr
absteht oder fehlt. Alles andere bleibt, wie es war.

Aufruf: python tools/perf_ausreisser.py [<ordner> ...] [--nur-pruefen]
        ohne Ordner: alle img/autos/*/ mit auto_perf.json
"""
import glob
import json
import os
import sys

import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bin_kompakt as K   # noqa: E402

GRENZE = 0.045   # m: so weit darf ein Dreieck hoechstens von der Originalflaeche weg sein
LOCH = 0.01        # m2: so viel Flaeche darf einer zusammenhaengenden Flaeche hoechstens fehlen
ANTEILE = (1.0, 1.25, 1.6, 2.0, 2.6, 3.4)   # Vielfaches des bisherigen Anteils


def punkte(E, T, d=0.015):
    """Dichte Punkte auf den Dreiecken (Abstand hoechstens etwa d)."""
    P = E[T][:, :, :3].astype(np.float64)
    out = [P.reshape(-1, 3)]
    l = np.max([np.linalg.norm(P[:, i] - P[:, (i + 1) % 3], axis=1) for i in range(3)], axis=0)
    stufe = np.clip(np.ceil(l / d), 1, 60).astype(int)
    for n in np.unique(stufe):
        if n < 2:
            continue
        Q = P[stufe == n]
        for i in range(n + 1):
            for j in range(n + 1 - i):
                a, b = i / n, j / n
                out.append(Q[:, 0] * (1 - a - b) + Q[:, 1] * a + Q[:, 2] * b)
    return np.concatenate(out)


def abstaende(E, T, baum):
    P = E[T][:, :, :3].astype(np.float64)
    proben = [P.mean(axis=1)] + [(P[:, i] + P[:, (i + 1) % 3]) / 2 for i in range(3)] + [P[:, i] * 0.6 + P[:, (i + 1) % 3] * 0.2 + P[:, (i + 2) % 3] * 0.2 for i in range(3)]
    return np.max([baum.query(q)[0] for q in proben], axis=0)


def teil(meta, E, I, t):
    return E[t['ecke0']:t['ecke0'] + t['ecken']], I[t['index0']:t['index0'] + t['indizes']].astype(np.int64).reshape(-1, 3)


def flaechen(V, T, rund=5):
    """Nummer der zusammenhaengenden Flaeche je Dreieck (ueber gemeinsame Lage, damit Texturnaehte nichts zerteilen)."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _, lage = np.unique(np.round(V[:, :3].astype(np.float64), rund), axis=0, return_inverse=True)
    TL = lage.reshape(-1)[T]
    n = int(TL.max()) + 1
    z = np.concatenate([TL[:, 0], TL[:, 1]]); s = np.concatenate([TL[:, 1], TL[:, 2]])
    return connected_components(coo_matrix((np.ones(len(z)), (z, s)), shape=(n, n)), directed=False)[1][TL[:, 0]]


def nur(V, T):
    """Nur die benutzten Ecken."""
    e = np.unique(T)
    neu = np.full(len(V), -1, dtype=np.int64); neu[e] = np.arange(len(e))
    return np.asarray(V[e], dtype=np.float32), neu[T]


def zusammen(V, T):
    """Gleiche Ecken nur einmal (manche Originale fuehren jede Ecke je Dreieck eigens)."""
    V = np.asarray(V, dtype=np.float32)
    _, erst, wo = np.unique(np.round(V, 5), axis=0, return_index=True, return_inverse=True)
    return V[erst], wo.reshape(-1)[T]


def groesse(E, T):
    q = E[T][:, :, :3].astype(np.float64)
    return np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1) / 2


def fehlt(Vv, Tv, netz):
    """Welche Dreiecke des vollen Teils haben im leichten Netz nichts in ihrer Naehe?"""
    return netz.query(Vv[Tv][:, :, :3].astype(np.float64).mean(axis=1))[0] > GRENZE


def flaeche_neu(Vf, Tf, anteil, baum):
    """Eine volle Flaeche auf den bisherigen Anteil vereinfachen. Wo dabei ein Splitter oder ein Loch entsteht, bleiben die Ecken stehen (neuer
    Versuch); hilft das nicht, steigt der Anteil. Am Ende steht nichts mehr ab und nichts fehlt, notfalls bleibt die volle Flaeche."""
    from modell_perf import halbkanten
    if len(Tf) <= 60:
        return Vf, Tf
    beste, gf = (Vf, Tf), groesse(Vf, Tf)
    for m in ANTEILE:
        a = min(1.0, anteil * m)
        if a >= 0.98:
            break
        fest = np.zeros(len(Vf), dtype=bool)
        for _ in range(10):
            V2, T2 = halbkanten(Vf, Tf, a, fest)
            if len(T2) < 4 or len(T2) >= len(beste[1]):
                break
            s = np.nonzero(abstaende(V2, T2, baum) > GRENZE)[0]
            w = fehlt(Vf, Tf, cKDTree(punkte(V2, T2)))
            loch = gf[w].sum() > LOCH
            if not len(s) and not loch:
                beste = (V2, T2)
                break
            for q in V2[T2[s]][:, :, :3].astype(np.float64):   # alles rund um den Splitter bleibt
                r = max(0.06, np.linalg.norm(q - q.mean(axis=0), axis=1).max() * 1.15)
                fest |= np.linalg.norm(Vf[:, :3] - q.mean(axis=0), axis=1) < r
            if loch:
                fest[Tf[w].reshape(-1)] = True
    return beste


def flicken(V, T, Vv, Tv, baum, D, W):
    """Nur die zusammenhaengenden Flaechen mit Splittern (D) oder Loechern (W) werden aus dem vollen Teil neu gebaut, der Rest bleibt."""
    fp, fv = flaechen(V, T), flaechen(Vv, Tv)
    # jede volle Flaeche gehoert zu der leichten, die ihren Dreiecken am naechsten liegt (Mehrheit)
    M = V[T][:, :, :3].astype(np.float64)
    nah = cKDTree(np.concatenate([M.mean(axis=1), M[:, 0], M[:, 1], M[:, 2]]))
    wem = np.tile(fp, 4)[nah.query(Vv[Tv][:, :, :3].astype(np.float64).mean(axis=1))[1]]
    gv = groesse(Vv, Tv)
    zu = {f: np.bincount(wem[fv == f]).argmax() for f in np.unique(fv)}
    loch = [f for f in zu if gv[(fv == f) & W].sum() > LOCH]
    # eine Flaeche, die fast ganz fehlt, kommt dazu; ist nur ein Stueck weg, wird auch die leichte Flaeche ersetzt
    ganz = {f for f in loch if gv[(fv == f) & W].sum() > 0.8 * gv[fv == f].sum()}
    kaputt = set(np.unique(fp[D > GRENZE])) | {zu[f] for f in loch if f not in ganz}
    neu = [f for f in zu if zu[f] in kaputt or f in ganz]
    bleibt = ~np.isin(fp, list(kaputt))
    alt = (~bleibt).sum() / max(1, sum((fv == f).sum() for f in neu if f not in ganz))
    anteil = min(1.0, alt) if kaputt else len(T) / len(Tv)
    aus = [nur(V, T[bleibt])] if bleibt.any() else []
    for f in neu:
        aus.append(flaeche_neu(*nur(Vv, Tv[fv == f]), anteil, baum))
    ab, off = [], 0
    for v, t in aus:
        ab.append(t + off); off += len(v)
    if sum(len(t) for t in ab) >= len(Tv):   # dann gleich das volle Teil
        return zusammen(np.asarray(Vv, dtype=np.float32), Tv)
    return zusammen(np.concatenate([v for v, _ in aus]), np.concatenate(ab))


def main():
    pruefen = '--nur-pruefen' in sys.argv
    orte = [a for a in sys.argv[1:] if not a.startswith('--')] or [os.path.dirname(p) for p in sorted(glob.glob(os.path.join(os.path.dirname(HERE), 'img', 'autos', '*', 'auto_perf.json')))]
    schlecht = 0
    for d in orte:
        mv, Ev, Iv = K.lesen(os.path.join(d, 'auto.json'), os.path.join(d, 'auto.bin'))
        mp, Ep, Ip = K.lesen(os.path.join(d, 'auto_perf.json'), os.path.join(d, 'auto_perf.bin'))
        voll = {}
        for t in mv['teile']:
            voll.setdefault((t.get('name'), t.get('tex'), t.get('achse')), []).append(t)
        ganz = cKDTree(np.concatenate([punkte(*teil(mp, Ep, Ip, t)) for t in mp['teile'] if t['indizes']]))
        ecken, indizes, teile, e0, i0, neu, schon = [], [], [], 0, 0, [], {}
        for t in mp['teile']:
            V, T = teil(mp, Ep, Ip, t)
            V0 = V
            q = voll.get((t.get('name'), t.get('tex'), t.get('achse')))
            if q and len(T):
                Q = [teil(mv, Ev, Iv, x) for x in q]
                baum = cKDTree(np.concatenate([punkte(a, b) for a, b in Q]))
                D = abstaende(V, T, baum)
                m = int((D > GRENZE).sum())
                loch = 0.0
                if len(Q) == 1:
                    Vv, Tv = Q[0]
                    W, gv, fv = fehlt(Vv, Tv, ganz), groesse(Vv, Tv), flaechen(Vv, Tv)
                    loch = sum(x for x in np.bincount(fv, weights=gv * W) if x > LOCH)
                if m or loch:
                    schlecht += 1
                    was = ' und '.join((['%d Splitter bis %.2f m' % (m, D.max())] if m else []) + (['%.2f m2 fehlen' % loch] if loch else []))
                    if not pruefen and len(Q) == 1:
                        alt = len(T)
                        V, T = flicken(V, T, Vv, Tv, baum, D, W)
                        was += ', %d -> %d Dreiecke' % (alt, len(T))
                    neu.append('%s: %s' % (t.get('name'), was))
            n, block = dict(t), (t['ecke0'], t['ecken'])
            gleich = V is V0 and block in schon   # zwei Teile auf denselben Ecken (Porsche: schwarzer Schweller und Karosserie) teilen sie weiter
            if V is V0 and not gleich:
                schon[block] = e0
            n.update({'ecke0': schon[block] if gleich else e0, 'ecken': int(len(V)), 'index0': i0, 'indizes': int(T.size)})
            teile.append(n); indizes.append(T.reshape(-1).astype(np.uint16)); i0 += T.size
            if not gleich:
                ecken.append(np.asarray(V, dtype=np.float32)); e0 += len(V)
        print('%-12s %s' % (os.path.basename(os.path.normpath(d)), '; '.join(neu) if neu else 'sauber'))
        if pruefen or not neu:
            continue
        E, I = np.concatenate(ecken), np.concatenate(indizes)
        meta = {k: v for k, v in mp.items() if k not in ('format', 'quant')}
        meta.update({'ecken': int(len(E)), 'indizes': int(len(I)), 'indexAb': int(len(E) * 32), 'teile': teile})
        if '%d statt' % (mp['indizes'] // 3) in str(meta.get('lod', '')):
            meta['lod'] = meta['lod'].replace('%d statt' % (mp['indizes'] // 3), '%d statt' % (len(I) // 3))
        if mp.get('format') == 'k16':
            meta, daten = K.packen(meta, E, I)
        else:
            daten = E.tobytes() + I.tobytes()
        with open(os.path.join(d, 'auto_perf.bin'), 'wb') as f:
            f.write(daten)
        with open(os.path.join(d, 'auto_perf.json'), 'w', encoding='utf-8', newline='\n') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        print('             %d -> %d Dreiecke, %.0f KB' % (mp['indizes'] // 3, len(I) // 3, len(daten) / 1024))
    return 1 if pruefen and schlecht else 0


if __name__ == '__main__':
    sys.exit(main())
