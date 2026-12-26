"""Baeume nur rund um die Platte (nicht auf der Matte) fuer die flachen Toernerschleifen (Gnen54, 18.12.2026).

Wie toerner3_steilkurve: 260 feste Orte [x, y, Hoehe] ausserhalb der Platte 3,60 x 1,80 m, App-Modus baeume: 'osm'.
Platte = JSON + _versatz, andere Plattengroesse ueber platteMm (toerner_band.platte). Aufruf: python toerner_baeume.py strecke.json [...]
"""
import json, random, sys
from toerner_band import platte

for pfad in sys.argv[1:]:
    d = json.load(open(pfad, encoding='utf-8'))
    vx, vy = d.get('_versatz', [0, 0]); BX, BY = platte(d)
    rnd = random.Random(7); orte = []
    while len(orte) < 260:
        x, y = rnd.uniform(-BX - 90, BX + 90), rnd.uniform(-BY - 90, BY + 90)
        if max(abs(x) - BX, abs(y) - BY) < 14: continue
        orte.append([round(x - vx, 1), round(y - vy, 1), round(rnd.uniform(12, 28), 1)])
    d['baeume'] = orte
    json.dump(d, open(pfad, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(pfad, len(orte))
