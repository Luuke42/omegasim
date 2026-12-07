import sys, numpy as np, os, pickle
from scipy import ndimage as ndi
T = os.path.dirname(os.path.abspath(__file__))
M = np.load(T + '/m05.npy'); x0, z0, res = pickle.load(open(T + '/m05.org', 'rb'))
M = ndi.binary_closing(M, iterations=1)
H, W = M.shape
def inside(p):
    c = int((p[0] - x0) / res); r = int((p[1] - z0) / res)
    return 0 <= r < H and 0 <= c < W and M[r, c]
# start: near world (x,z) guess given as args
sx, sz = float(sys.argv[1]), float(sys.argv[2])
dt = ndi.distance_transform_edt(M)
# find ridge point near start
r0, c0 = int((sz - z0) / res), int((sx - x0) / res)
R = int(30 / res)
sub = dt[r0 - R:r0 + R, c0 - R:c0 + R]
i = np.unravel_index(np.argmax(sub), sub.shape)
p = np.array([x0 + (c0 - R + i[1]) * res, z0 + (r0 - R + i[0]) * res])
print('start', p, 'halfwidth', dt[r0 - R + i[0], c0 - R + i[1]] * res)
# direction by PCA of mask pixels in radius 12 m
rr = int(12 / res); pr, pc = r0 - R + i[0], c0 - R + i[1]
ys, xs = np.nonzero(M[pr - rr:pr + rr, pc - rr:pc + rr])
pts = np.c_[xs, ys].astype(float); pts -= pts.mean(0)
w, v = np.linalg.eigh(pts.T @ pts); d = v[:, 1]
if len(sys.argv) > 3 and float(sys.argv[3]) < 0: d = -d
STEP = 2.0
def scan(p, n, maxd=22.0):
    """interval around p along normal n inside mask -> (lo, hi) offsets"""
    ds = np.arange(0, maxd, 0.25)
    def edge(sg):
        last = 0
        miss = 0
        for s in ds:
            if inside(p + sg * n * s):
                last = s; miss = 0
            else:
                miss += 1
                if miss > 3: break   # 0.75 m gaps are tolerated
        return last
    return -edge(-1), edge(1)
path = [p.copy()]; widths = []
travel = 0; prev = p.copy(); cur = p.copy()
for it in range(6000):
    q = cur + d * STEP
    n = np.array([-d[1], d[0]])
    lo, hi = scan(q, n)
    wd = hi - lo
    mid = (lo + hi) / 2
    mid = np.clip(mid, -1.0, 1.0)
    qn = q + n * mid
    nd = qn - cur; nd /= np.linalg.norm(nd)
    d = 0.6 * d + 0.4 * nd; d /= np.linalg.norm(d)
    cur = qn; path.append(cur.copy()); widths.append(wd)
    travel += STEP
    if travel > 600 and np.linalg.norm(cur - p) < 3.5:
        print('closed after', travel); break
else:
    print('not closed', np.linalg.norm(cur - p))
path = np.array(path); widths = np.array(widths)
pickle.dump((path, widths), open(T + '/trace.pkl', 'wb'))
print(len(path), 'len', np.sum(np.linalg.norm(np.diff(path, axis=0), axis=1)), 'width med', np.median(widths), 'min', widths.min(), 'max', widths.max())
