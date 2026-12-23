"""Wolkenhimmel fuer die Ultra-Grafik rechnen (himmel.js, kopfloser Chromium mit der echten Grafikkarte).

Aufruf: python himmel.py <ausgabeordner> [--nur heiter,bedeckt] [--gr 4096x1024] [--klein]
Schreibt <name>.png (r Wurzel Sonnenanteil, g Durchsicht, b Himmelsanteil; oberste Zeile = Zenit) und Ansichten <name>_a.jpg.
"""
import argparse
import base64
import os

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from ansehen import kamera

HIER = os.path.dirname(os.path.abspath(__file__))
SATZ = {
    'heiter': dict(deck=0.32, dicke=1.5, saat=0.13, cirrus=1.0, dichte=26.0, hoch=0.8),
    'bedeckt': dict(deck=0.97, dicke=1.6, saat=0.57, cirrus=0.0, dichte=20.0, hoch=0.7),
}
S = np.array([0.350995, 0.902557, 0.250710])


def himmel(d, sonne, h, hz, z, dz):
    """Klarer Himmel (linear) fuer Richtungen d (...,3), wie im Spiel (vfU3HimmelGlsl)."""
    y = np.clip(d[..., 1], 0, 1)
    f = np.exp(-y * 5.2) * 0.82 + np.exp(-y * 26.0) * 0.18
    c = z[None, None] * (1 - f[..., None]) + hz[None, None] * f[..., None]
    g = np.clip((d * S).sum(-1), 0, 1)
    c = c * (0.86 + 0.30 * g[..., None] ** 2) + dz * (g[..., None] ** 32 * 0.28 + g[..., None] ** 350 * 1.5)
    return c


def ansicht(p, az, el, w=1306, h=734, fov=52):
    H, W = p.shape[:2]
    t = np.tan(np.radians(fov / 2))
    x, y = np.meshgrid((np.arange(w) + 0.5) / w * 2 - 1, 1 - (np.arange(h) + 0.5) / h * 2)
    a, e = np.radians(az), np.radians(el)
    f = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
    r = np.array([-np.cos(a), 0, np.sin(a)])   # rechts wie im Spiel (f x oben)
    o = np.cross(r, f)
    d = f + r * (x * t * w / h)[..., None] + o * (y * t)[..., None]
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    u = (np.arctan2(d[..., 0], d[..., 2]) / (2 * np.pi)) % 1
    ev = np.degrees(np.arcsin(np.clip(d[..., 1], 0, 1)))
    v = 1 - np.sqrt(ev / 90)
    X, Y = u * W - 0.5, np.clip(v * H - 0.5, 0, H - 1.001)
    x0, y0 = np.floor(X).astype(int), np.floor(Y).astype(int)
    fx, fy = (X - x0)[..., None], (Y - y0)[..., None]
    P = p.astype(np.float64) / 255
    q = lambda i, j: P[np.clip(j, 0, H - 1), i % W]
    c = (q(x0, y0) * (1 - fx) + q(x0 + 1, y0) * fx) * (1 - fy) + (q(x0, y0 + 1) * (1 - fx) + q(x0 + 1, y0 + 1) * fx) * fy
    sonne, him, hz, z, dz = [np.array(v) for v in ([1.10, 1.01, 0.88], [0.185, 0.245, 0.345], [0.60, 0.72, 0.86], [0.075, 0.175, 0.42], [0.92, 0.90, 0.86])]
    bg = himmel(d, sonne, him, hz, z, dz)
    so, T, hi = c[..., 0:1] ** 2 / 3.2, c[..., 1:2], c[..., 2:3]
    L = bg * T + so * sonne * 9.0 + hi * him * 1.15
    dun = 1 - np.exp(-0.075 / np.maximum(d[..., 1:2], 0.004))
    L = L * (1 - dun * 0.85) + (hz * 0.98) * dun * 0.85
    L = np.where(d[..., 1:2] < 0, np.array([0.09, 0.13, 0.05]), L)
    return (kamera(L) * 255 + 0.5).astype(np.uint8)


def packen(a, pfad, q):
    """Grau untereinander: Sonnenanteil, Durchsicht (volle Groesse), Himmelsanteil (halbe Groesse, links)."""
    H, W = a.shape[:2]
    z = np.zeros((H * 2 + H // 2, W), np.uint8)
    z[:H] = a[..., 0]
    z[H:2 * H] = a[..., 1]
    z[2 * H:, :W // 2] = np.array(Image.fromarray(a[..., 2]).resize((W // 2, H // 2), Image.BOX))
    z[2 * H:, W // 2:] = z[2 * H:, W // 2 - 1:W // 2]
    Image.fromarray(np.repeat(z[..., None], 3, 2)).save(pfad, quality=q, method=6)
    print(pfad, os.path.getsize(pfad) // 1024, 'KB')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('aus')
    ap.add_argument('--nur')
    ap.add_argument('--gr', default='4096x1024')
    ap.add_argument('--klein', action='store_true')
    ap.add_argument('--setze', default='')
    ap.add_argument('--packen', help='Zielordner fuer himmel_<name>.webp')
    ap.add_argument('--q', type=int, default=62)
    A = ap.parse_args()
    os.makedirs(A.aus, exist_ok=True)
    W, H = [int(x) for x in ('1024x256' if A.klein else A.gr).split('x')]
    with sync_playwright() as p:
        br = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])
        s = br.new_page()
        s.set_default_timeout(580000)
        s.on('pageerror', lambda e: print('  FEHLER', e))
        s.goto('about:blank')
        s.add_script_tag(content=open(os.path.join(HIER, 'himmel.js'), encoding='utf-8').read())
        for name in (A.nur.split(',') if A.nur else SATZ):
            o = dict(SATZ[name])
            for kv in A.setze.split(','):
                if '=' in kv:
                    k, v = kv.split('=')
                    o[k] = float(v)
            r = s.evaluate('([w, h, o]) => rechne(w, h, o)', [W, H, o])
            a = np.frombuffer(base64.b64decode(r['d']), np.uint8).reshape(H, W, 4)[::-1, :, :3]
            Image.fromarray(a).save(os.path.join(A.aus, name + '.png'))
            print(name, W, H, r['ms'], 'ms err', r['err'], 'Durchsicht %.2f' % (a[..., 1].mean() / 255), flush=True)
            e = np.degrees(np.arcsin(S[1]))
            su, sv = int(np.arctan2(S[0], S[2]) / (2 * np.pi) * W), int((1 - np.sqrt(e / 90)) * H)
            print('  Durchsicht zur Sonne %.2f' % (a[sv - H // 60:sv + H // 60, su - W // 90:su + W // 90, 1].mean() / 255))
            if A.packen:
                os.makedirs(A.packen, exist_ok=True)
                packen(a, os.path.join(A.packen, 'himmel_%s.webp' % name), A.q)
            B = [ansicht(a, az, 9) for az in (20, 145, 235, 320)]
            Image.fromarray(np.concatenate([np.concatenate(B[:2], 1), np.concatenate(B[2:], 1)], 0)).save(os.path.join(A.aus, name + '_a.jpg'), quality=92)
        br.close()


if __name__ == '__main__':
    main()
