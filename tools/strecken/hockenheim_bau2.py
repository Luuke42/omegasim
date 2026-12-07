"""Hockenheimring v2: Mittellinie (kruemmungsabhaengig geglaettet), Start/Ziel, Boxengasse mit Steg, Randsteine -> JSON.
Aufruf: bau2.py <massstab> <ausgabe.json>   (liest trace.pkl, m05.npy, kerbw.npy, tracktri.pkl im Skriptordner)"""
import numpy as np, pickle, os, sys, json
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
T = os.path.dirname(os.path.abspath(__file__))
SC = float(sys.argv[1]); OUT = sys.argv[2]
path, wd = pickle.load(open(T + '/trace.pkl', 'rb'))
M = np.load(T + '/m05.npy'); x0, z0, res = pickle.load(open(T + '/m05.org', 'rb'))
tri = pickle.load(open(T + '/tracktri.pkl', 'rb'))
H, W = M.shape
def inside(p):
    c = int((p[0] - x0) / res); r = int((p[1] - z0) / res)
    return 0 <= r < H and 0 <= c < W and M[r, c]
def resamp(P, step):
    Q = np.vstack([P, P[:1]]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    n = int(round(s[-1] / step)); u = np.linspace(0, s[-1], n, endpoint=False)
    return np.c_[np.interp(u, s, Q[:, 0]), np.interp(u, s, Q[:, 1])], s[-1]
def gs(P, sig): return np.c_[ndi.gaussian_filter1d(P[:, 0], sig, mode='wrap'), ndi.gaussian_filter1d(P[:, 1], sig, mode='wrap')]
P0, L0 = resamp(path[:-1], 1.0)
# Kruemmung (1/m) aus stark geglaetteter Linie; Kurven bekommen weniger, Geraden mehr Glaettung
Ps = gs(P0, 8.0)
d1 = np.gradient(Ps, axis=0); d2 = np.gradient(d1, axis=0)
kr = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) / (np.hypot(d1[:, 0], d1[:, 1]) ** 3 + 1e-9)
w = np.clip(ndi.gaussian_filter1d(kr, 6, mode='wrap') * 55.0, 0, 1)    # 1 bei Radius <= 55 m
P1 = gs(P0, 3.5) * w[:, None] + gs(P0, 9.0) * (1 - w[:, None])
dev = np.hypot(*(P1 - P0).T)
print('Abweichung zur Rohlinie: max %.2f m, mittel %.2f m' % (dev.max(), dev.mean()))
x, y = P1[:, 0], P1[:, 1]
A = 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)
if A < 0: P1 = P1[::-1].copy(); w = w[::-1]
N0 = len(P1)
tg = np.roll(P1, -1, axis=0) - np.roll(P1, 1, axis=0); tg /= np.linalg.norm(tg, axis=1)[:, None]
nr = np.c_[-tg[:, 1], tg[:, 0]]     # rechts der Fahrtrichtung (Bildschirm, y nach unten)
HALB = 6.75
# ---- Start/Ziel: vor der Haupttribuene / Boxenturm, z = 200 m auf der Boxengeraden
# v1.8.45 BESTELLT: "Hockenheim start/ziel siehe referenzfoto": Start/Ziel auf der Hauptgeraden ca. 41 % von der Suedkurve (OSM-Index 2884)
# bis Kurve 1 (OSM-Index 3340), laut offiziellem Streckenplan etwas ueber dem Beginn der Boxengasse
START = 2884 + int(round(0.41 * (3340 - 2884)))
print('Start/Ziel Index', START, P1[START].round(1))
# ---- Boxengasse: Laeufe der Fahrbahnmaske rechts der Linie
KA, KB = 2985, 3375   # Boxengasse wie im Modell (rund 390 m, deckt sich mit dem Streckenplan)
ds = np.arange(0, 40, 0.25)
s1 = np.full(N0, np.nan); e1 = np.full(N0, np.nan)
for k in range(KA, KB + 1):
    a = np.array([inside(P1[k] + nr[k] * s) for s in ds]); runs = []; i = 0
    while i < len(a):
        if a[i]:
            e = i
            while e + 1 < len(a) and a[e + 1]: e += 1
            runs.append((ds[i], ds[e])); i = e + 1
        else: i += 1
    if len(runs) >= 2:
        r = [q for q in runs[1:] if q[0] > runs[0][1] + 0.6]
        if r: s1[k] = r[0][0]; e1[k] = r[0][1]
idx = np.arange(KA, KB + 1)
ok = ~np.isnan(s1[idx]) & (idx >= 2985)   # v1.8.45: vor 2985 liefert die Maske die Suedkurve, dort nur auslaufen lassen
s1i = np.interp(idx, idx[ok], s1[idx][ok]); e1i = np.interp(idx, idx[ok], e1[idx][ok])
s1i = ndi.median_filter(s1i, 15, mode='nearest'); s1i = ndi.gaussian_filter1d(s1i, 6, mode='nearest')
e1i = np.minimum(e1i, s1i + 8.5); e1i = ndi.median_filter(e1i, 15, mode='nearest'); e1i = ndi.gaussian_filter1d(e1i, 6, mode='nearest')
# an den Enden auf die Fahrbahnkante zulaufen (Ein- und Ausfahrt)
ramp = np.minimum(1.0, np.minimum(idx - KA, KB - idx) / 70.0); ramp = ramp * ramp * (3 - 2 * ramp)
s_in = HALB + (s1i - HALB) * ramp
e_out = s_in + (e1i - s1i) * (0.35 + 0.65 * ramp)
print('Boxengasse innen %.1f..%.1f m, aussen %.1f..%.1f m' % (s_in.min(), s_in.max(), e_out.min(), e_out.max()))
# ---- Randsteine aus den Kerb-Materialien
Wk = np.load(T + '/kerbw.npy')       # [rechts, links] Breite (m) je Punkt der VOR-Umkehr-Linie? -> siehe kerbs.py (nutzt prep.pkl, gleiche Richtung)
Pp = pickle.load(open(T + '/prep.pkl', 'rb'))[0]
assert len(Pp) == N0, (len(Pp), N0)
# kerbs.py rechnete auf prep.pkl (ebenfalls im Uhrzeigersinn, Sigma 5): Index gleich bis auf Glaettung
kerb_segs = []
for s, sg in enumerate([1, -1]):
    m = Wk[s] > 0.45
    m = ndi.binary_closing(np.r_[m, m, m], np.ones(13))[N0:2 * N0]
    m = ndi.binary_opening(m, np.ones(9))
    lab, n = ndi.label(np.r_[m, m, m])
    for l in range(1, n + 1):
        ii = np.nonzero(lab == l)[0]
        if len(ii) < 15 or not (N0 <= ii[0] < 2 * N0): continue
        if ii[-1] - ii[0] > N0: continue
        kerb_segs.append((sg, int(ii[0]), int(ii[-1])))
# Doppelte durch Dreifachkopie entfernen (nur Mittelkopie behalten)
kerb_segs = [(sg, a - N0, b - N0) for sg, a, b in kerb_segs if N0 <= a < 2 * N0]
print('Randstein-Abschnitte', len(kerb_segs), 'Laenge %.0f m' % sum(b - a for _, a, b in kerb_segs))
KB_W = 1.2   # m
# ---- Umrechnen: Start nach vorn, Einheiten
def roll(v): return np.roll(v, -START, axis=0)
Pr = roll(P1); nrr = roll(nr)
shift = lambda k: (k - START) % N0
Q = Pr * SC; Qc = np.vstack([Q, Q[:1]]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(Qc, axis=0).T))]
Ltot = s[-1]; STEP = 2.857; N = int(round(Ltot / STEP)); u = np.linspace(0, Ltot, N, endpoint=False)
E = np.c_[np.interp(u, s, Qc[:, 0]), np.interp(u, s, Qc[:, 1])]
vers = (E.max(0) + E.min(0)) / 2
json.dump({'versatz': [float(vers[0]), float(vers[1])], 'sc': SC}, open(T + '/versatz.json', 'w'))
E = E - vers
def U(p):   # Modellmeter (x, z) -> Karteneinheiten
    return (np.asarray(p) * SC - vers)
# Pit: Index im neuen Raster
mper = Ltot / N / SC   # Meter je neuem Punkt
pit0 = shift(KA); pit1 = shift(KB)
ipA = int(round(pit0 / mper)); ipB = int(round(pit1 / mper))
# Kacheln: START (0..13), STRAIGHT..., PIT = Eingang bis vor der Linie (Ende der Liste)
tiles = []; tile_of = np.zeros(N, int); i = 0
while i < N:
    if i == ipA:
        tiles.append('PIT'); tile_of[ipA:] = len(tiles) - 1; break
    jj = min(i + 14, ipA)
    tiles.append('START' if i == 0 else 'STRAIGHT'); tile_of[i:jj] = len(tiles) - 1; i = jj
# Boxengasse als Dreiecke (Meter -> Einheiten)
tri_l = []; inn = []; out_ = []
pk = []
for j, k in enumerate(idx):
    p = P1[k]; n = nr[k]
    pk.append((U(p + n * s_in[j]), U(p + n * e_out[j])))
for j in range(len(pk) - 1):
    a0, b0 = pk[j]; a1, b1 = pk[j + 1]
    tri_l += [a0, a1, b1, a0, b1, b0]
box_tri = [round(float(v), 2) for q in tri_l for v in q]
box_rand = [[[round(float(v), 2) for v in q[1]] for q in pk[::2]], [[round(float(v), 2) for v in q[0]] for q in pk[::2]]]
# Steg (Mauer zwischen Bahn und Gasse): dort, wo eine Luecke da ist
gap = s_in - HALB
st = np.nonzero(gap > 0.8)[0]
steg = None
if len(st) > 10:
    j0, j1 = st[0], st[-1]
    pts = []
    for j in range(j0, j1 + 1, 2):
        k = idx[j]; pts.append(U(P1[k] + nr[k] * (HALB + 0.45 + (s_in[j] - HALB - 0.45) / 2 if False else HALB + gap[j] / 2)))
    steg = {'b': round(float(np.median(gap[st]) * SC), 2), 'pts': [[round(float(v), 2) for v in q] for q in pts]}
    print('Steg', len(pts), 'Punkte, Breite', steg['b'])
# Bucht je Punkt (Einheiten jenseits der halben Bahn) im neuen Raster
bp = np.zeros(N)
newk = (np.arange(N) * mper)   # Meter-Index (nach Rotation)
for j, k in enumerate(idx):
    pass
b_m = np.zeros(N0)
for j, k in enumerate(idx): b_m[shift(k)] = e_out[j] - HALB
bp = np.interp(newk, np.arange(N0), b_m) * SC
# Randsteine als Streifenlinien
marks = []
for sg, a, b in kerb_segs:
    ks = np.arange(a, b + 1, 2)
    lat = HALB + KB_W / 2 - 0.1
    pts = [U(P1[k % N0] + nr[k % N0] * lat * sg) for k in ks]
    marks.append({'b': round(KB_W * SC, 2), 'farbe': [0.16, 0.45, 0.82], 'farbe2': [0.93, 0.93, 0.93], 'streifen': round(1.0 * SC, 2),
                  'pts': [[round(float(v), 2) for v in q] for q in pts]})
out = {'name': 'Hockenheimring', 'quelle': 'Hockenheimring von SidewalkNZ (CC BY 4.0), Mittellinie, Breite, Boxengasse und Randsteine aus dem 3D-Modell, 1 m = %.3f Einheiten' % SC,
       'breiteMm': round(2 * HALB * SC * 10.76, 1), 'halb': round(HALB * SC, 3), 'kacheln': tiles,
       'pts': [[round(float(x), 2), round(float(y), 2), int(t)] for (x, y), t in zip(E, tile_of)],
       'boxBucht': round(float(np.max(bp)), 2), 'boxSeite': -1, 'buchtPkt': [round(float(b), 2) for b in bp],
       'boxDreiecke': box_tri, 'boxRand': box_rand, 'markierungen': marks}
if steg: out['steg'] = steg
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print('N', N, 'Laenge', round(Ltot), 'PIT-Kachel ab Punkt', ipA, 'Pit bis', ipB, 'Bucht max', out['boxBucht'], 'Groesse KB', os.path.getsize(OUT) // 1024)
