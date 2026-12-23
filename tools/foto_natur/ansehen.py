"""Gerechnete Baeume ansehen: Licht wie im Spiel (Mittag), Tonwertkurve wie 60o-kamera.js, vor Himmel und Wiese.
Aufruf: python ansehen.py <ordner> <aus.jpg> name_ansicht [name_ansicht ...] [--gross 2]"""
import argparse
import os

import numpy as np
from PIL import Image

LAUB = np.array([0.062, 0.098, 0.026])
LAUB_D = np.array([0.105, 0.155, 0.022])   # durchscheinend
RINDE = np.array([0.115, 0.092, 0.070])
SONNE = np.array([1.10, 1.01, 0.88])
HIMMEL = np.array([0.185, 0.245, 0.345])


def kamera(c):
    ev, kraft, satt = 1.32, 1.16, 1.2
    k = [15.5, -40.14, 31.96, -6.868, 0.4298, 0.1191, -0.00232]
    m = np.array([[0.842479, 0.078434, 0.079224], [0.042328, 0.878469, 0.079166], [0.042376, 0.078434, 0.879143]])
    c = np.maximum(c, 0) @ m.T * ev
    c = np.clip(np.log2(np.maximum(c, 1e-6)) * 0.0606066 + 0.756006, 0, 1)
    c = k[0] * c**6 + k[1] * c**5 + k[2] * c**4 + k[3] * c**3 + k[4] * c * c + k[5] * c + k[6]
    c = np.maximum(c, 0) ** kraft
    l = (c @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    c = l + (c - l) * satt
    z = np.array([[1.196879, -0.098021, -0.099030], [-0.052897, 1.151903, -0.098961], [-0.052972, -0.098043, 1.151074]])
    return np.clip(c @ z.T, 0, 1)


def baum(a, laub=LAUB, laub_d=LAUB_D):
    f = a.astype(np.float64) / 255
    s, h, b, al = f[..., 0] ** 2 * 1.25, f[..., 1] ** 2 * 1.25, f[..., 2], f[..., 3]
    r = np.clip(1 - b / 0.3, 0, 1)[..., None]
    d = np.clip((b - 0.3) / 0.7, 0, 1)[..., None]
    alb = laub * (1 - d) + laub_d * d
    alb = alb * (1 - r) + RINDE * r
    hi = laub * 1.15 * (1 - r) + RINDE * r
    return alb * s[..., None] * SONNE + hi * h[..., None] * HIMMEL, al[..., None]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('ordner')
    ap.add_argument('aus')
    ap.add_argument('namen', nargs='+')
    ap.add_argument('--gross', type=int, default=1)
    A = ap.parse_args()
    teile = []
    for n in A.namen:
        a = np.array(Image.open(os.path.join(A.ordner, n + '.png')))
        c, al = baum(a)
        h, w = al.shape[:2]
        y = np.linspace(1, 0, h)[:, None, None]
        bg = np.array([0.60, 0.72, 0.86]) * (1 - y) + np.array([0.16, 0.30, 0.62]) * y
        bg = np.where(y < 0.035, np.array([0.09, 0.14, 0.045]), bg)
        teile.append(kamera(bg * (1 - al) + c * al) * np.ones((h, w, 3)))
    H = max(t.shape[0] for t in teile)
    teile = [np.pad(t, ((H - t.shape[0], 0), (0, 6), (0, 0))) for t in teile]
    b = Image.fromarray((np.concatenate(teile, 1) * 255 + 0.5).astype(np.uint8))
    if A.gross > 1:
        b = b.resize((b.width * A.gross, b.height * A.gross), Image.BICUBIC)
    b.save(A.aus, quality=93)
    print(A.aus, b.size)


if __name__ == '__main__':
    main()
