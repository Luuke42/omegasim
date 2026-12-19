"""Toernerschleife V3 mit Steilkurve (Gnen54, 16.12.2026).

Echte Platte 3,60 x 1,80 m. In der Draufsicht (Dunlop-Bruecke unten) ist die rechte untere Ecke der hoechste Punkt:
50 mm. Von dort laeuft die Flaeche weich auf null aus: 110 cm an der rechten Kante nach oben, 80 cm nach links zur
Bruecke. Die Kurveninnenseite bleibt unten, die Aussenseite steigt - die Fahrbahn bekommt so Hoehe und Querneigung.

Die Draufsicht ist die App-Welt um 180 Grad gedreht (y der JSON nach unten): rechts unten = (-x, -y) der JSON.
Ausgabe nutzt die Echt-Daten von 60d3 (pts[i][3] Hoehe, quer[i], gelaende), sonst bleibt alles wie toerner3.json.
"""
import json, math, random, sys

E_MM = 12.465 * 2 / 268.0          # Einheiten je mm (halbe Breite 12,465 = 134 mm)
H = 50 * E_MM                       # 50 mm
BX, BY = 1800 * E_MM, 900 * E_MM    # halbe Platte
CX, CY = -BX, -BY                   # rechte untere Ecke der Draufsicht in JSON-Koordinaten
RX, RY = 800 * E_MM, 1100 * E_MM    # Auslauf nach links (zur Bruecke) und nach oben


def hoehe(x, y):
    r = math.hypot((x - CX) / RX, (y - CY) / RY)
    if r >= 1: return 0.0
    s = r * r * (3 - 2 * r)
    return H * (1 - s)


def main(src, dst):
    d = json.load(open(src, encoding='utf-8'))
    # 18.12.2026: die JSON ist um _versatz gegen die Platte verschoben (toerner3_bau: Bahnmitte = Ursprung). Platte (DXF,
    # Fusion, Druckbild: Ursprung Plattenmitte) = JSON + versatz. Ohne diese Verschiebung standen die Fusion-Boxengebaeude
    # in den Boxenfeldern (GEMELDET Gnen54).
    vx, vy = d.get('_versatz', [0, 0])
    hoehe_j = lambda x, y: hoehe(x + vx, y + vy)
    P = d['pts']; n = len(P)
    if n > 3 and math.hypot(P[-1][0] - P[0][0], P[-1][1] - P[0][1]) < 0.5: n_off = n - 1
    else: n_off = n
    quer = []
    for i, p in enumerate(P):
        a, b = P[(i - 1) % n_off], P[(i + 1) % n_off]
        ex, ey = b[0] - a[0], b[1] - a[1]; l = math.hypot(ex, ey) or 1; ex, ey = ex / l, ey / l
        rx, ry = -ey, ex                                   # rechts der Fahrtrichtung (wie 60d3)
        e = 0.5
        q = (hoehe_j(p[0] + rx * e, p[1] + ry * e) - hoehe_j(p[0] - rx * e, p[1] - ry * e)) / (2 * e)
        quer.append(round(q, 4))
        z = round(hoehe_j(p[0], p[1]), 3)
        P[i] = [p[0], p[1], p[2] if len(p) > 2 else 0, z]
    d['quer'] = quer
    dg = 4.0
    x0, y0 = -BX - 60 - vx, -BY - 60 - vy
    nx, ny = int((2 * BX + 120) / dg) + 1, int((2 * BY + 120) / dg) + 1
    d['gelaende'] = {'x0': x0, 'y0': y0, 'd': dg, 'nx': nx, 'ny': ny,
                     'h': [round(hoehe_j(x0 + ix * dg, y0 + iy * dg), 3) for iy in range(ny) for ix in range(nx)]}
    d['echt'] = {'v': 'toerner3-steil', 'hoehe': 'Steilkurve rechts unten (Draufsicht): 50 mm, Auslauf 110 cm / 80 cm (Gnen54)',
                 'quer': 'aus der Hoehenflaeche', 'hoeheSpanneMm': 50}
    # Baeume nur rund um die Platte (nicht auf der Matte): feste Orte [x, y, Hoehe], App-Modus baeume: 'osm'
    rnd = random.Random(7); orte = []
    while len(orte) < 260:
        x, y = rnd.uniform(-BX - 90, BX + 90), rnd.uniform(-BY - 90, BY + 90)
        rand = max(abs(x) - BX, abs(y) - BY)
        if rand < 14: continue
        orte.append([round(x - vx, 1), round(y - vy, 1), round(rnd.uniform(12, 28), 1)])
    d['baeume'] = orte
    # Startampel an der Dunlop-Bruecke: Lage aus dem Fusion-Modell (mm), Lampen schauen zur Startaufstellung (+x)
    d['bahnAmpel'] = {'x0': round(-711.2 * E_MM - vx, 3), 'x1': round(-704.8 * E_MM - vx, 3), 'y0': round(-689.3 * E_MM - vy, 3), 'y1': round(-744.3 * E_MM - vy, 3),
                      'z0': round(54 * E_MM, 3), 'z1': round(90 * E_MM, 3), 'blick': 1}
    d['name'] = 'InDeQ-Ring by Ingo Törner'
    json.dump(d, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    zs = [p[3] for p in P]
    print('max z %.2f E (%.1f mm), Punkte mit Hoehe %d, max quer %.3f' % (max(zs), max(zs) / E_MM, sum(1 for z in zs if z > 0.01), max(map(abs, quer))))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
