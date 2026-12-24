#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Leichte Automodelle (auto_perf.bin) in ein kompaktes Eckenformat packen - und zurueck.

v1.8.78 BESTELLT: "the new app is over 100mb big ... Can you not simplify it? Should be less than 50 mb ideally".
Die Modelle lagen als float32 x 8 je Ecke (Lage, Normale, Texturkoordinate = 32 Byte) vor, gefolgt von uint16-Indizes.
Format "k16" (Merker "format": "k16" und "quant" in auto_perf.json), 14 Byte je Ecke, drei Bloecke hintereinander:
  - Lage    int16 x 3 (ab Byte 0):      x = quant.pos[0] + q * quant.pos[3] (y, z entsprechend mit [1]/[4], [2]/[5])
  - Normale int8  x 4 (ab 6 * ecken):   n = q / 127 (das vierte Byte ist 0)
  - Textur  int16 x 2 (ab 10 * ecken):  u = quant.uv[0] + q * quant.uv[2], v = quant.uv[1] + q * quant.uv[3]
  - Indizes uint16 ab indexAb (= 14 * ecken), wie bisher; indexAb + indizes * 2 ist weiter die Dateilaenge.
Genauigkeit: ein Auto ist etwa 5 m lang, eine Lage-Stufe also unter 0,1 mm; eine Texturstufe unter 0,1 Pixel bei 1024 px.
Die App entpackt beim Laden in das alte Float-Format (vfBinEntpacken in src/60d-virtuell.js), die Grafikkarte sieht
dasselbe wie vorher.

Nur auto_perf.bin wird gepackt (sie kommt in die APK); auto.bin bleibt float32, damit die Werkzeuge (modell_perf.py,
modell_klein.py, p992_*.py, mustang_livree.py) und die Selbsttests sie weiter direkt lesen. Wer eine leichte Fassung mit
einem dieser Werkzeuge bearbeiten will, packt sie erst aus (--zurueck) und danach wieder ein.

Aufruf: python tools/bin_kompakt.py [<ordner> ...] [--zurueck]
        ohne Ordner: alle img/autos/*/ mit "perf" in auto.json
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)


def lesen(pfad_json, pfad_bin):
    """-> (meta, E float32 (n,8), I uint16) fuer beide Formate."""
    meta = json.load(open(pfad_json, encoding='utf-8'))
    raw = open(pfad_bin, 'rb').read()
    n = meta['ecken']
    I = np.frombuffer(raw, dtype=np.uint16, count=meta['indizes'], offset=meta['indexAb'])
    if meta.get('format') != 'k16':
        return meta, np.frombuffer(raw, dtype=np.float32, count=n * 8).reshape(-1, 8).copy(), I
    q = meta['quant']
    P = np.frombuffer(raw, dtype=np.int16, count=n * 3, offset=0).reshape(-1, 3).astype(np.float64)
    N = np.frombuffer(raw, dtype=np.int8, count=n * 4, offset=n * 6).reshape(-1, 4).astype(np.float64)
    U = np.frombuffer(raw, dtype=np.int16, count=n * 2, offset=n * 10).reshape(-1, 2).astype(np.float64)
    E = np.empty((n, 8), dtype=np.float32)
    E[:, 0:3] = np.array(q['pos'][:3]) + P * np.array(q['pos'][3:6])
    E[:, 3:6] = N[:, :3] / 127.0
    E[:, 6:8] = np.array(q['uv'][:2]) + U * np.array(q['uv'][2:4])
    return meta, E, I


def stufen(werte):
    lo, hi = werte.min(axis=0).astype(np.float64), werte.max(axis=0).astype(np.float64)
    s = np.maximum((hi - lo) / 65534.0, 1e-12)
    o = lo + 32767.0 * s
    q = np.clip(np.round((werte - o) / s), -32767, 32767).astype(np.int16)
    return q, o, s


def packen(meta, E, I):
    E = E.astype(np.float64)
    P, po, ps = stufen(E[:, 0:3])
    nrm = E[:, 3:6] / np.maximum(1e-12, np.linalg.norm(E[:, 3:6], axis=1))[:, None]
    N = np.zeros((len(E), 4), dtype=np.int8)
    N[:, :3] = np.clip(np.round(nrm * 127), -127, 127).astype(np.int8)
    U, uo, us = stufen(E[:, 6:8])
    n = len(E)
    daten = P.tobytes() + N.tobytes() + U.tobytes()
    assert len(daten) == 14 * n
    meta = dict(meta)
    meta.update({'format': 'k16', 'indexAb': 14 * n,
                 'quant': {'pos': [float(x) for x in po] + [float(x) for x in ps],
                           'uv': [float(x) for x in uo] + [float(x) for x in us]}})
    return meta, daten + np.asarray(I, dtype=np.uint16).tobytes()


def float_bytes(meta, E, I):
    meta = dict(meta)
    meta.pop('format', None); meta.pop('quant', None)
    meta['indexAb'] = int(len(E) * 32)
    return meta, E.astype(np.float32).tobytes() + np.asarray(I, dtype=np.uint16).tobytes()


def ordner(d, zurueck):
    voll = json.load(open(os.path.join(d, 'auto.json'), encoding='utf-8'))
    name = voll.get('perf')
    if not name:
        return
    pj, pb = os.path.join(d, name + '.json'), os.path.join(d, name + '.bin')
    if not (os.path.isfile(pj) and os.path.isfile(pb)):
        return
    meta, E, I = lesen(pj, pb)
    alt = os.path.getsize(pb)
    if zurueck:
        if meta.get('format') != 'k16':
            return
        meta, b = float_bytes(meta, E, I)
    else:
        if meta.get('format') == 'k16':
            return
        meta, b = packen(meta, E, I)
        # Probe: zurueckgelesen weicht keine Lage mehr als eine halbe Stufe ab
        _, E2, I2 = lesen_aus(meta, b)
        assert np.abs(E2[:, :3] - E[:, :3]).max() <= np.max(meta['quant']['pos'][3:]) * 0.51 + 1e-6
        assert np.array_equal(I2, I)
    open(pb, 'wb').write(b)
    json.dump(meta, open(pj, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('%s: %.2f MB -> %.2f MB%s' % (pb, alt / 1e6, len(b) / 1e6, ' (float32)' if zurueck else ' (k16)'))


def ordner_cockpit(d, zurueck):
    pj, pb = os.path.join(d, 'cockpit.json'), os.path.join(d, 'cockpit.bin')
    if not (os.path.isfile(pj) and os.path.isfile(pb)):
        return
    meta, E, I = lesen(pj, pb)
    alt = os.path.getsize(pb)
    if zurueck:
        if meta.get('format') != 'k16':
            return
        meta, b = float_bytes(meta, E, I)
        meta['schritt'] = 32
    else:
        if meta.get('format') == 'k16':
            return
        meta, b = packen(meta, E, I)
        meta.pop('schritt', None)
        _, E2, I2 = lesen_aus(meta, b)
        assert np.abs(E2[:, :3] - E[:, :3]).max() <= np.max(meta['quant']['pos'][3:]) * 0.51 + 1e-6
        assert np.array_equal(I2, I)
    open(pb, 'wb').write(b)
    json.dump(meta, open(pj, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('%s: %.2f MB -> %.2f MB%s' % (pb, alt / 1e6, len(b) / 1e6, ' (float32)' if zurueck else ' (k16)'))


def lesen_aus(meta, b):
    import tempfile
    fd, tj = tempfile.mkstemp(suffix='.json'); os.close(fd)
    fd, tb = tempfile.mkstemp(suffix='.bin'); os.close(fd)
    try:
        json.dump(meta, open(tj, 'w', encoding='utf-8'))
        open(tb, 'wb').write(b)
        return lesen(tj, tb)
    finally:
        os.remove(tj); os.remove(tb)


def main():
    arg = [a for a in sys.argv[1:] if not a.startswith('--')]
    zurueck = '--zurueck' in sys.argv
    cockpit = '--cockpit' in sys.argv
    if not arg:
        basis = os.path.join(REPO, 'img', 'autos')
        arg = [os.path.join(basis, n) for n in sorted(os.listdir(basis)) if os.path.isfile(os.path.join(basis, n, 'auto.json'))]
    fn = ordner_cockpit if cockpit else ordner
    for d in arg:
        fn(d, zurueck)
    return 0


if __name__ == '__main__':
    sys.exit(main())
