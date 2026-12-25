"""Beachflag im Gravel Park: rundes Logo InDeQ Racing Team vollstaendig im oberen, breiten Teil des Tuchs.

26.12.2026 BESTELLT (Gnen54): "bei der Beachflag das Logo nur im oberen Teil als komplett runde Ansicht einbauen". Vorher lag es als
weisser Kasten ueber der ganzen Breite und wurde von der Tropfenform beschnitten. Wird von gravelpark_panzer.py aufgerufen; aendert
nur die Bildkoordinaten des Teils "beachflag" und schreibt beachflag.jpg (linke Haelfte Vorderseite, rechte Haelfte Rueckseite).
"""
import os
import numpy as np, cv2
from scipy import ndimage as ndi

HIER = os.path.dirname(os.path.abspath(__file__))
ROT = (232, 64, 40)
RAND = 0.05          # Einheiten rotes Tuch rings um das Logo
HOCH = 1.7           # Einheiten Tuch im Bild (ab Spitze); darunter ist alles rot
N = 1024


def anpassen(szene, ecken, ziel):
    """ecken: float32 (n, 8), wird an Ort und Stelle geaendert."""
    from PIL import Image
    t = next(t for t in szene['teile'] if t['name'] == 'beachflag'); v = ecken[t['ecke0']:t['ecke0'] + t['ecken']]
    P = v[:, :3].astype(float) * 100; c = P[:, [0, 2]].mean(0)
    _, _, vt = np.linalg.svd(P[:, [0, 2]] - c, full_matrices=False); a, q = vt[0], vt[1]
    s, h = (P[:, [0, 2]] - c) @ a, P[:, 1]
    D3 = P.reshape(-1, 3, 3); n = np.cross(D3[:, 1] - D3[:, 0], D3[:, 2] - D3[:, 0]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12
    flach = np.abs(n[:, [0, 2]] @ q) > 0.7
    # Tuch rastern (ohne Mast: der ist nur Rand) und groessten Kreis im oberen Teil suchen
    f = 200.0; s0, s1, h1 = s.min(), s.max(), h.max(); W = int((s1 - s0) * f) + 5, int(h1 * f) + 5
    M = np.zeros((W[1], W[0]), np.uint8)
    for k in np.flatnonzero(flach):
        cv2.fillPoly(M, [np.round(np.c_[(s[3 * k:3 * k + 3] - s0) * f + 2, (h1 - h[3 * k:3 * k + 3]) * f + 2]).astype(np.int32)], 1)
    d = ndi.distance_transform_edt(cv2.morphologyEx(M, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))) / f; iy, ix = np.unravel_index(np.argmax(d), d.shape)
    sm, hm, r = (ix - 2) / f + s0, h1 - (iy - 2) / f, d.max() - RAND - 0.04      # 0,04 = Mastbogen
    print('Beachflag: Logo Mitte', round(sm, 2), round(hm, 2), 'Durchmesser', round(2 * r, 2), 'Einheiten')
    # Lage im Bild: je Seite eine Haelfte; Vorderseite = Bildrechts entlang +a. Rechts vom Betrachter = oben x Normale
    vorn = (n[:, 2] * a[0] - n[:, 0] * a[1]) > 0; vorn = np.repeat(vorn, 3)
    u = (s - s0) / (s1 - s0); u = np.where(vorn, u, 1 - u) * 0.48 + 0.01 + np.where(vorn, 0, 0.5)
    v[:, 6] = u; v[:, 7] = (h1 - h) / HOCH                                       # > 1: Randzeile (rot)
    im = np.empty((N, N, 3), np.float32); im[:] = ROT
    lg = Image.open(os.path.join(HIER, 'toerner3_decals', 'InDeQ_Racing_Team_Logo.png')).convert('RGBA'); lg = lg.crop(lg.getbbox())
    gu, gh = int(round(2 * r / (s1 - s0) * 0.48 * N)), int(round(2 * r / HOCH * N))
    L = np.asarray(lg.resize((gu, gh), Image.LANCZOS), np.float32)
    al = L[..., 3:] / 255
    for v0 in (True, False):
        x = (sm - s0) / (s1 - s0); x = ((x if v0 else 1 - x) * 0.48 + 0.01 + (0 if v0 else 0.5)) * N; y = (h1 - hm) / HOCH * N
        i, j = int(round(y - gh / 2)), int(round(x - gu / 2)); im[i:i + gh, j:j + gu] = im[i:i + gh, j:j + gu] * (1 - al) + L[..., :3] * al
    Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(os.path.join(ziel, 'beachflag.jpg'), quality=92)
