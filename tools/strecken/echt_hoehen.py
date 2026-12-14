"""Hoehen fuer Hockenheim / Zolder (v1.8.70) von Open Topo Data (https://www.opentopodata.org, Datensatz eudem25m =
EU-DEM v1.1, 25 m, Copernicus). Gesendet werden NUR Koordinaten (lat,lon) der Strecke und ihres Umfelds: die Mittellinie
(alle ~15 m) und ein Raster (Weite RASTER_M) ueber Strecke plus Rand; je Anfrage hoechstens 100 Punkte, dazwischen Pausen
(oeffentliche API: 1 Anfrage je Sekunde, 1000 je Tag).
Aufruf: python echt_hoehen.py <name> <strecke.json> <osm.json> <ausgabe.json> [datensatz rasterweite_m]
  Hockenheim: bkg200m (DGM200 des BKG, Gelaendemodell ohne Baeume) mit 100 m Raster, weil EU-DEM ueber dem Wald die
  Baumkronen mitmisst (~17 m Buckel im Waldteil, die echte Strecke ist fast eben). Zolder: eudem25m, 32 m.
Ausgabe: {'linie': [[index, hoehe_m], ...], 'raster': {x0, y0, d, nx, ny, h (m)}, 'datensatz', 'abfragen'}"""
import sys, os, json, time, math, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from echt_lib import *

NAME, ST, OSM, AUS = sys.argv[1:5]
DATENSATZ = sys.argv[5] if len(sys.argv) > 5 else 'eudem25m'
RASTER_M = float(sys.argv[6]) if len(sys.argv) > 6 else 32.0
RAND_M = 330.0; LINIE_M = 24.0 if NAME == 'nordschleife' else 15.0
j, C = strecke_laden(ST)
if np.hypot(*(C[-1] - C[0])) < 0.5: C = C[:-1]
hin, zur = lokal(NAME)
el = lade_osm(OSM)
O = raceway_punkte(NAME, el, hin)
if NAME in ('zolder', 'sachsenring') or 'versatz' in j:
    V = np.array(j['versatz']); vor = lambda U: (np.asarray(U) + V) / SC; rueck = lambda M: np.asarray(M) * SC - V
else:
    vor, rueck, rms, _ = aehnlichkeit(C, O)
A = Abbildung(C, O, vor, rueck)
# Mittellinie: Index-Schritt so, dass ~15 m
seg = np.hypot(*np.diff(np.vstack([C, C[:1]]), axis=0).T).mean() / SC
k = max(1, int(round(LINIE_M / seg)))
li = list(range(0, len(C), k))
LM = np.array([A.osm_von_c(i) for i in li])
# Raster in Karteneinheiten (gleiche Lage wie das Raster der App)
d = RASTER_M * SC
lo = C.min(0) - RAND_M * SC; hi = C.max(0) + RAND_M * SC
x0, y0 = math.floor(lo[0] / d) * d, math.floor(lo[1] / d) * d
nx = int(math.ceil((hi[0] - x0) / d)) + 1; ny = int(math.ceil((hi[1] - y0) / d)) + 1
GX, GY = np.meshgrid(x0 + np.arange(nx) * d, y0 + np.arange(ny) * d)
GM = vor(np.c_[GX.ravel(), GY.ravel()])
alle = np.vstack([LM, GM])
lat, lon = zur(alle)
print(NAME, 'Linie', len(LM), 'Raster', nx, 'x', ny, '=', nx * ny, 'Punkte, Anfragen', math.ceil(len(alle) / 100))
cache = AUS + '.roh.json'
H = json.load(open(cache)) if os.path.exists(cache) else {}
n_abfr = 0
for s in range(0, len(alle), 100):
    key = str(s)
    if key in H and len(H[key]) == len(alle[s:s + 100]): continue
    loc = '|'.join('%.6f,%.6f' % (a, b) for a, b in zip(lat[s:s + 100], lon[s:s + 100]))
    url = 'https://api.opentopodata.org/v1/%s?locations=%s' % (DATENSATZ, loc)
    for versuch in range(6):
        try:
            r = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'track-builder/1.0'}), timeout=60).read())
            if r.get('status') == 'OK': break
            print('Status', r.get('status'), r.get('error')); time.sleep(5)
        except Exception as e:
            print('Fehler', e); time.sleep(6 + 4 * versuch)
    else:
        raise SystemExit('Abfrage scheitert')
    H[key] = [x['elevation'] for x in r['results']]
    n_abfr += 1
    json.dump(H, open(cache, 'w'))
    time.sleep(1.3)
werte = []
for s in range(0, len(alle), 100): werte += H[str(s)]
werte = np.array([np.nan if v is None else v for v in werte], float)
print('Abfragen jetzt', n_abfr, 'fehlende Werte', int(np.isnan(werte).sum()))
lw = werte[:len(LM)]; gw = werte[len(LM):]
if np.isnan(gw).any(): gw[np.isnan(gw)] = np.nanmean(gw)
json.dump({'datensatz': DATENSATZ, 'quelle': 'Open Topo Data, ' + {'eudem25m': 'EU-DEM v1.1 25 m (Copernicus)', 'bkg200m': 'DGM200 (BKG)'}.get(DATENSATZ, DATENSATZ), 'linie': [[int(i), float(h)] for i, h in zip(li, lw)],
           'raster': {'x0': x0, 'y0': y0, 'd': d, 'nx': nx, 'ny': ny, 'h': [round(float(v), 2) for v in gw]}}, open(AUS, 'w'))
print('Linie: min %.1f max %.1f m' % (np.nanmin(lw), np.nanmax(lw)), 'Raster: min %.1f max %.1f m' % (gw.min(), gw.max()))
