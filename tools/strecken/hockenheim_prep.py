"""Mittellinie glaetten, auf 1 m resamplen, im Uhrzeigersinn (Bildschirm, y nach unten), Boxengasse messen."""
import numpy as np, pickle, os
from scipy import ndimage as ndi
T = os.path.dirname(os.path.abspath(__file__))
path, wd = pickle.load(open(T + '/trace.pkl', 'rb'))
M = np.load(T + '/m05.npy'); x0, z0, res = pickle.load(open(T + '/m05.org', 'rb'))
P = path[:-1]
def resamp(P, step, closed=True):
    Q = np.vstack([P, P[:1]]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    n = int(round(s[-1] / step)); u = np.linspace(0, s[-1], n, endpoint=False)
    return np.c_[np.interp(u, s, Q[:, 0]), np.interp(u, s, Q[:, 1])], s[-1]
def smooth(P, sig):
    return np.c_[ndi.gaussian_filter1d(P[:, 0], sig, mode='wrap'), ndi.gaussian_filter1d(P[:, 1], sig, mode='wrap')]
P1, L = resamp(P, 1.0)
P1 = smooth(P1, 5.0)
x, y = P1[:, 0], P1[:, 1]
A = 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)
print('L', L, 'shoelace', A)
if A < 0: P1 = P1[::-1].copy(); print('reversed -> clockwise')
tg = np.roll(P1, -1, axis=0) - np.roll(P1, 1, axis=0); tg /= np.linalg.norm(tg, axis=1)[:, None]
# rechts der Fahrtrichtung auf dem Bildschirm (y nach unten): rechte Normale = (-ty, tx)?? Pruefen: Fahrt nach oben (0,-1) -> rechts = (+1,0)
nr = np.c_[-tg[:, 1], tg[:, 0]]
print('check right normal for heading up:', np.array([-(-1), 0]))
H, W = M.shape
def inside(p):
    c = int((p[0] - x0) / res); r = int((p[1] - z0) / res)
    return 0 <= r < H and 0 <= c < W and M[r, c]
# Breite (Rand zu Rand) und Boxengasse: Segmente entlang der rechten Normalen
ds = np.arange(0, 45, 0.25)
info = []
for i in range(len(P1)):
    pr = np.array([inside(P1[i] + nr[i] * s) for s in ds]); pl = np.array([inside(P1[i] - nr[i] * s) for s in ds])
    def first_gap(a):
        # Ende der zusammenhaengenden Strecke vom Mittelpunkt aus (Luecken bis 0.75 m)
        miss = 0; last = 0
        for k, v in enumerate(a):
            if v: last = k; miss = 0
            else:
                miss += 1
                if miss > 3: break
        return last * 0.25
    er = first_gap(pr); el = first_gap(pl)
    # weiteres Segment rechts hinter der Luecke
    k0 = int(er / 0.25) + 4; far = 0; lane0 = 0
    seg = np.nonzero(pr[k0:])[0]
    if len(seg):
        a = k0 + seg[0]; lane0 = a * 0.25
        b = a
        while b + 1 < len(pr) and (pr[b + 1] or (b + 5 < len(pr) and pr[b + 2:b + 6].any())): b += 1
        far = b * 0.25
    info.append((el, er, lane0, far))
info = np.array(info)
pickle.dump((P1, info, nr, tg), open(T + '/prep.pkl', 'wb'))
for i in range(0, len(P1), 50):
    print(i, P1[i].round(0), 'L %.1f R %.1f lane %.1f-%.1f' % tuple(info[i]))
