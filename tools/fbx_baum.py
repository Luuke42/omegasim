#!/usr/bin/env python3
"""Baeume aus einer binaeren FBX-Datei (7.x, z. B. Sketchfab-Download "source/*.fbx") fuer die virtuelle Fahrt umwandeln.

    python tools/fbx_baum.py <datei.fbx> <textur.png> <Kennung> --quelle "..." --lizenz "CC BY 4.0" --autor "..."

v1.7.88: zuerst fuer "Tree low poly lowpoly" von 00amza (Sketchfab, CC BY 4.0, zwei Baeume in einer Datei).
Geschrieben wird nach img/baeume/<Kennung>/:
  baum.bin   je Baum alle Ecken (Float32: x y z nx ny nz u v) und danach alle Indizes (Uint16, je Baum ab 0)
  baum.json  Baeume (Name, Bereiche in baum.bin, Radius), Quelle, Lizenz
  baum.png   die Textur (Blattkarten mit Alpha, Rinde), unveraendert
Massstab: jeder Baum ist auf Hoehe 1 normiert (Fuss bei y = 0, Mitte der Grundflaeche im Ursprung); die App skaliert
ihn auf die gewuenschte Hoehe. FBX hat +y oben (GlobalSettings UpAxis 1) wie die App. Die Lcl Translation der Modelle
(die zwei Baeume stehen nebeneinander) faellt weg. v wird gespiegelt (FBX: v nach oben, WebGL ohne FLIP_Y: Zeile 0 oben).
Nur ein kleiner Leser fuer binaeres FBX (keine Abhaengigkeit): Knoten, Eigenschaften, zlib-gepackte Felder.
"""
import io, json, os, shutil, struct, sys, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)


def fbx_lesen(pfad):
    b = open(pfad, 'rb').read()
    if b[:20] != b'Kaydara FBX Binary  ':
        raise SystemExit('keine binaere FBX-Datei')
    ver = struct.unpack_from('<I', b, 23)[0]
    breit = ver >= 7500

    def prop(pos):
        t = chr(b[pos]); pos += 1
        if t == 'Y': return struct.unpack_from('<h', b, pos)[0], pos + 2
        if t == 'C': return b[pos] != 0, pos + 1
        if t == 'I': return struct.unpack_from('<i', b, pos)[0], pos + 4
        if t == 'F': return struct.unpack_from('<f', b, pos)[0], pos + 4
        if t == 'D': return struct.unpack_from('<d', b, pos)[0], pos + 8
        if t == 'L': return struct.unpack_from('<q', b, pos)[0], pos + 8
        if t in 'SR':
            n = struct.unpack_from('<I', b, pos)[0]; pos += 4
            raw = b[pos:pos + n]
            return (raw.decode('utf-8', 'replace') if t == 'S' else raw), pos + n
        if t in 'fdlib':
            n, enc, clen = struct.unpack_from('<III', b, pos); pos += 12
            raw = b[pos:pos + clen]
            if enc == 1: raw = zlib.decompress(raw)
            fmt = {'f': 'f', 'd': 'd', 'l': 'q', 'i': 'i', 'b': 'b'}[t]
            return list(struct.unpack('<%d%s' % (n, fmt), raw)), pos + clen
        raise ValueError('FBX-Typ ' + t)

    def knoten(pos):
        if breit: end, nprops, _ = struct.unpack_from('<QQQ', b, pos); pos += 24
        else: end, nprops, _ = struct.unpack_from('<III', b, pos); pos += 12
        nl = b[pos]; pos += 1
        name = b[pos:pos + nl].decode(); pos += nl
        if end == 0: return None, pos
        props = []
        for _ in range(nprops):
            v, pos = prop(pos); props.append(v)
        kinder = []
        while pos < end:
            k, pos2 = knoten(pos)
            if k is None: pos = pos2; break
            kinder.append(k); pos = pos2
        return {'n': name, 'p': props, 'k': kinder}, end

    wurzel, pos = [], 27
    while pos < len(b) - 160:
        k, pos = knoten(pos)
        if k is None: break
        wurzel.append(k)
    return wurzel


def kind(k, name):
    return [c for c in k['k'] if c['n'] == name]


def schicht(g, name, feld):
    L = kind(g, name)
    if not L: return None
    L = L[0]
    f = {c['n']: c['p'][0] for c in L['k'] if c['p']}
    return f['MappingInformationType'], f['ReferenceInformationType'], f[feld], f.get(feld + 'Index', f.get('UVIndex' if feld == 'UV' else feld + 'Index'))


def main():
    a = sys.argv[1:]
    if len(a) < 3: raise SystemExit(__doc__)
    fbx, png, kennung = a[0], a[1], a[2]
    opt = {}
    i = 3
    while i < len(a):
        opt[a[i].lstrip('-')] = a[i + 1]; i += 2
    W = fbx_lesen(fbx)
    obj = [k for k in W if k['n'] == 'Objects'][0]
    con = [k for k in W if k['n'] == 'Connections'][0]
    modelle = {o['p'][0]: o['p'][1].split('\x00')[0] for o in obj['k'] if o['n'] == 'Model'}
    geo_zu_model = {c['p'][1]: c['p'][2] for c in con['k'] if c['p'][0] == 'OO' and c['p'][2] in modelle}
    ecken_alle, idx_alle, teile = [], [], []
    for g in [o for o in obj['k'] if o['n'] == 'Geometry']:
        V = kind(g, 'Vertices')[0]['p'][0]
        P = kind(g, 'PolygonVertexIndex')[0]['p'][0]
        nm, nr, N, NI = schicht(g, 'LayerElementNormal', 'Normals')
        um, ur, UV, UI = schicht(g, 'LayerElementUV', 'UV')
        assert nm == 'ByPolygonVertex' and um == 'ByPolygonVertex', (nm, um)
        ys = V[1::3]; xs = V[0::3]; zs = V[2::3]
        y0, h = min(ys), max(ys) - min(ys)
        cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2
        eck, idx, schl = [], [], {}
        poly = []
        for pv, vi in enumerate(P):
            ende = vi < 0
            if ende: vi = -vi - 1
            ni = NI[pv] if nr == 'IndexToDirect' else pv
            ui = UI[pv] if ur == 'IndexToDirect' else pv
            key = (vi, ni, ui)
            if key not in schl:
                schl[key] = len(eck)
                nx, ny, nz = N[ni * 3:ni * 3 + 3]
                l = (nx * nx + ny * ny + nz * nz) ** 0.5 or 1
                eck.append(((V[vi * 3] - cx) / h, (V[vi * 3 + 1] - y0) / h, (V[vi * 3 + 2] - cz) / h, nx / l, ny / l, nz / l, UV[ui * 2], 1 - UV[ui * 2 + 1]))
            poly.append(schl[key])
            if ende:
                for k in range(1, len(poly) - 1): idx += [poly[0], poly[k], poly[k + 1]]
                poly = []
        assert len(eck) < 65536
        r = max((e[0] ** 2 + e[2] ** 2) ** 0.5 for e in eck)
        name = modelle.get(geo_zu_model.get(g['p'][0]), g['p'][1].split('\x00')[0])
        teile.append({'name': name, 'ecke0': len(ecken_alle), 'ecken': len(eck), 'index0': len(idx_alle), 'indizes': len(idx), 'radius': round(r, 4)})
        ecken_alle += eck; idx_alle += idx
    ziel = os.path.join(REPO, 'img', 'baeume', kennung)
    os.makedirs(ziel, exist_ok=True)
    with open(os.path.join(ziel, 'baum.bin'), 'wb') as f:
        for e in ecken_alle: f.write(struct.pack('<8f', *e))
        f.write(struct.pack('<%dH' % len(idx_alle), *idx_alle))
    meta = {'v': 1, 'teile': sorted(teile, key=lambda t: t['name']), 'ecken': len(ecken_alle), 'indizes': len(idx_alle),
            'quelle': opt.get('quelle', ''), 'autor': opt.get('autor', ''), 'lizenz': opt.get('lizenz', '')}
    with io.open(os.path.join(ziel, 'baum.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    shutil.copyfile(png, os.path.join(ziel, 'baum.png'))
    print('ok', [(t['name'], t['ecken'], t['indizes'] // 3) for t in teile])


if __name__ == '__main__':
    main()
