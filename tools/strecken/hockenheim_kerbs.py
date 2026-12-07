"""Randsteine aus den Kerb-Materialien (12, 16, 17) des Modells: Breite je Seite entlang der Mittellinie (1 m Punkte)."""
import numpy as np, os, pickle
from scipy.spatial import cKDTree
from scipy import ndimage as ndi
T = os.path.dirname(os.path.abspath(__file__))
tri = pickle.load(open(T + '/tracktri.pkl', 'rb'))
P1, info, nr, tg = pickle.load(open(T + '/prep.pkl', 'rb'))
N = len(P1); kd = cKDTree(P1)
MATS = [12, 16, 17]
W = np.zeros((2, N))   # [rechts, links] Flaeche je Punkt (m2)
for m in MATS:
    t = tri[m]; c = t[:, :, [0, 2]].mean(1); a = t[:, :, [0, 2]]
    ar = np.abs(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])) / 2
    d, j = kd.query(c)
    lat = np.einsum('ij,ij->i', c - P1[j], nr[j])
    ok = (np.abs(lat) > 5.5) & (np.abs(lat) < 9.5) & (d < 10)
    for s, sg in enumerate([1, -1]):
        k = ok & (np.sign(lat) == sg)
        np.add.at(W[s], j[k], ar[k])
Wf = np.array([ndi.uniform_filter1d(w, 9, mode='wrap') for w in W])  # Breite in m (Flaeche je 1 m Punkt)
np.save(T + '/kerbw.npy', Wf)
for s, nm in enumerate(['rechts', 'links']):
    w = Wf[s]
    print(nm, 'Perzentile Breite m', np.percentile(w, [10, 25, 50, 75, 90, 95]).round(2))
    for th in (0.5, 0.7, 0.9, 1.2):
        print('  Schwelle', th, 'Anteil %.1f %%' % (100 * (w > th).mean()))
