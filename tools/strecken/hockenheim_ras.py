import sys, numpy as np, os, pickle
from PIL import Image, ImageDraw
T = os.path.dirname(os.path.abspath(__file__))
tri = pickle.load(open(T + '/tracktri.pkl', 'rb'))
mats = [int(a) for a in sys.argv[1].split(',')]
res = float(sys.argv[2])  # m per px
out = sys.argv[3]
t = np.concatenate([tri[m] for m in mats])
x0, z0 = t[:, :, 0].min() - 5, t[:, :, 2].min() - 5
W = int((t[:, :, 0].max() + 5 - x0) / res) + 1; H = int((t[:, :, 2].max() + 5 - z0) / res) + 1
im = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(im)
for q in t:
    dr.polygon([((p[0] - x0) / res, (p[2] - z0) / res) for p in q], fill=255)
np.save(out + '.npy', np.asarray(im) > 0)
pickle.dump((x0, z0, res), open(out + '.org', 'wb'))
im.save(out + '.png'); print(im.size)
