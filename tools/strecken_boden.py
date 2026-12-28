#!/usr/bin/env python3
"""Boden, Randstein, Wetter und Natur: wie die Strecke unter und um das Auto klingt.

BESTELLT (28.12.2026): "Ueberarbeite beim Sound auch Streckensound (Wind, Randstreifenboppern, Rallyeboeden,
Regenprasseln, Blitz und Donner, Rascheln der Baumkronen beim Durchfliegen, etc)".

Gebaut aus gemeinfreien Aufnahmen (CC0) der USC-Geraeuschbibliotheken auf archive.org ("Red_Library_*", "GOLD_TAPE_*",
"SSE_Library_*"); Quellen je Klang stehen in audio/CREDITS.md. Die Rohdateien liegen nicht im Repo.

Fahrgeraeusche auf losem Boden gibt es dort nicht ohne Motor. Sie entstehen deshalb aus den Einzelgeraeuschen echter
Aufnahmen: aus Schritten im Kies, im Schnee, im Laub werden viele hundert einzelne Koerner geschnitten und so dicht
gestreut, wie Reifen sie bei einem bestimmten Tempo treffen. Alle Schleifen werden im Kreis gerechnet, sie haben keine Naht.

Reifen und Bremsen (28.12.2026: "Reifenrutschen und Bremstoene machst du auch oder hast du schon?") kommen aus echten Rutschern derselben
Sammlung. Ton und Reibgeraeusch werden getrennt: das dumpfe Schaben laesst sich so ohne das Quietschen spielen.

Aufruf:  python strecken_boden.py <rohordner>[,<rohordner>] [boden|wetter|natur|reifen ...] [--wav <ordner>]
"""
import numpy as np
from scipy import ndimage, signal

from strecken_klang import (SR, bauen, blende, datei, einsatz, entrauschen, eq, faerben, glatt, huell, huellkurve, misch, pegel,
                            rauschen, roh, rundschleife, schlag, schreibe, tempo, tuer, umlauf, wumm)


# ---- Bausteine ---------------------------------------------------------------------------------
def koerner(muster, von, bis, laenge, n, hp=60, abstand=0.7, krest=7.5):
    """Die deutlichsten Einzelgeraeusche eines Ausschnitts: dort, wo der Pegel am schnellsten steigt. Je Effektivwert 1. Knackser des
    Bands (Spitze weit ueber dem Effektivwert) bleiben draussen: in einer Schleife kaemen sie alle paar Sekunden wieder."""
    x = eq(datei(muster)[int(von * SR):int(bis * SR)], ('hp', hp)); e = huellkurve(x, 2.5); d = int(0.004 * SR); m = int(laenge * SR)
    a = np.zeros(len(e)); a[d:] = np.maximum(0, e[d:] - e[:-d]); s = max(1, int(0.001 * SR)); g = a[:len(a) // s * s].reshape(-1, s).max(1)
    frei = np.ones(len(g), bool); w = max(1, int(abstand * m / s)); L = []
    for j in np.argsort(g)[::-1]:
        if len(L) >= n:
            break
        i = j * s - int(0.004 * SR)
        if not frei[j] or i < 0 or i + m >= len(x):
            continue
        frei[max(0, j - w):j + w] = False; k = eins(blende(x[i:i + m], 0.0008, laenge * 0.55))
        if np.abs(k).max() < krest:
            L.append(k)
    return L


def ring(y, x, i, g=1.0):
    """x ab Stelle i in den Ring y legen: was hinten uebersteht, kommt vorn wieder heraus."""
    n = len(y); i = int(i) % n; k = 0
    while k < len(x):
        m = min(len(x) - k, n - i); y[i:i + m] += x[k:k + m] * g; k += m; i = 0


def ringeq(x, *b):
    return eq(np.concatenate([x, x]), *b)[len(x):]


def streuen(dauer, K, rate, f=(0.8, 1.2), dyn=0.5, seed=1, form=None):
    """`rate` Koerner je Sekunde, zufaellig verteilt, je verschieden schnell abgespielt und verschieden laut (dyn: Streuung)."""
    r = np.random.default_rng(seed); n = int(dauer * SR); y = np.zeros(n); N = int(rate * dauer); A = [tempo(k, np.exp(r.uniform(np.log(f[0]), np.log(f[1])))) for k in K for _ in range(3)]
    for k in range(N):
        t = (k + r.random()) / N; ring(y, A[r.integers(len(A))], t * n, np.exp(r.normal(0, dyn)) * (1 if form is None else form(t)))
    return y / (np.sqrt((y ** 2).mean()) + 1e-12)


def ringrauschen(dauer, neigung, seed, *b):
    """Rauschen, das in den Ring passt (im Spektrum gerechnet). neigung wie bei rauschen()."""
    r = np.random.default_rng(seed); n = int(dauer * SR); F = np.fft.rfftfreq(n, 1 / SR); F[0] = F[1]
    y = np.fft.irfft(np.fft.rfft(r.standard_normal(n)) / F ** neigung, n); y = ringeq(y, *b) if b else y
    return y / (np.sqrt((y ** 2).mean()) + 1e-12)


def welle(dauer, fmax, seed):
    """Langsamer Zufall ohne Naht, Mittel 0, Streuung 1: Boeen, unebene Bahn."""
    r = np.random.default_rng(seed); n = int(dauer * SR); m = max(3, int(fmax * dauer)); F = np.zeros(n // 2 + 1, complex)
    F[1:m] = (r.standard_normal(m - 1) + 1j * r.standard_normal(m - 1)) / (1 + (np.arange(1, m) / (0.4 * m)) ** 2); z = np.fft.irfft(F, n)
    return z / z.std()


def eins(x):
    return x / (np.sqrt((x ** 2).mean()) + 1e-12)


def zahm(x, k=4.0):
    """Einzelne Ausreisser weich auf das k-fache des Effektivwerts begrenzen (Tropfen aufs Mikrofon)."""
    k = k * np.sqrt((x ** 2).mean()); return k * np.tanh(x / k)


def spitz(x):
    return x / (np.abs(x).max() + 1e-12)


def aus(x, tau, von=0.0):
    t = np.arange(len(x)) / SR; return x * np.where(t < von, 1, np.exp(-(t - von) / tau))


def hub(x, takt):
    """Wie deutlich hoert man die einzelnen Schlaege? Pegel auf dem Schlag gegen den Pegel dazwischen, in dB."""
    e = huellkurve(eq(x, ('hp', 90), ('lp', 2500)), 1000 / takt / 6); n = int(SR / takt); m = e[:len(e) // n * n].reshape(-1, n); return float(20 * np.log10(np.median(m.max(1)) / (np.median(m.min(1)) + 1e-9)))


def stueck(muster, von, bis, *f, s=0.3):
    """Ausschnitt, Beginn auf den Schlag gelegt, Spitze 1."""
    x = eq(datei(muster)[int(von * SR):int(bis * SR)], ('hp', 40), *f); return spitz(blende(x[einsatz(x, s):], 0.0008, 0.05))


# ---- 1. BODEN ----------------------------------------------------------------------------------
KIES, KIES2, SCHNEE, LAUB, ERDE, ERDE2 = 'Footsteps on Gravel', 'Running On Gravel', 'Footsteps in Deep Snow', 'Footsteps in Leaves', 'Slow Footsteps Deep Dirt', 'Much Movement in Dirt'


def stoesse(dauer, rate, f, seed, kurz=0.8, hart=0.35):
    """Die Raeder auf unebenem Grund: dumpfe Stoesse in unregelmaessiger Folge."""
    r = np.random.default_rng(seed); n = int(dauer * SR); y = np.zeros(n); A = [wumm(f * v, 0.22, kurz, hart, seed + i) for i, v in enumerate((0.8, 0.9, 1.0, 1.12, 1.25, 1.4))]
    for k in range(int(rate * dauer)):
        ring(y, A[r.integers(6)], (k + r.random()) / (rate * dauer) * n, 0.25 + 0.75 * r.random() ** 2)
    return eins(y)


def boden():
    M = {}

    def S(name, x, ziel, laut, q='3', staerke=0.8, **mehr):
        x = faerben(x, ziel, staerke, 14); M[name] = dict(seconds=schreibe(name, pegel(x, laut), q), loop=True, **mehr)
    # Asphalt: Reifen und Abrollen. Ein breiter Berg um 700 Hz, darunter das Droehnen der Bahn, nach oben schnell dunkler (kein Zischen).
    d = 3.0; x = ringrauschen(d, 0.45, 11, ('hp', 60), ('glocke', 760, 0.7, 6)) * (1 + 0.10 * welle(d, 22, 12)) + 0.8 * ringrauschen(d, 0.9, 13, ('hp', 45), ('lp', 240)) * (1 + 0.25 * welle(d, 7, 14)) + 0.25 * stoesse(d, 9, 74, 15)
    S('boden_asphalt', x, (-9, -4, -2, -1, 0, -2, -9, -17, -28), -19)
    # Nasse Bahn: das Zischen des verdraengten Wassers und Tropfen im Radkasten, aus Regen auf hartem Boden
    tropfen = koerner('R22-16', 2.5, 27, 0.018, 60, 700); d = 3.2
    nass = eins(rundschleife(eq(datei('R30-25a')[int(8 * SR):int(13.5 * SR)], ('hp', 500)), d, 0.8))[:int(d * SR)]
    x = 1.0 * nass * (1 + 0.12 * welle(d, 14, 21)) + 0.55 * streuen(d, tropfen, 240, (0.7, 1.3), 0.6, 22) + 0.30 * ringrauschen(d, 0.6, 23, ('hp', 160), ('lp', 900)) * (1 + 0.3 * welle(d, 6, 24))
    S('boden_nass', x, (-24, -15, -7, -2, 0, -1, -2, -7, -16), -19)
    # Kies: langsam hoert man einzelne Steine, schnell prasselt es. Darunter waehlt sich der Reifen durch.
    A = koerner(KIES, 3, 60, 0.055, 70, 180) + koerner(KIES2, 1, 14, 0.055, 30, 180); B = koerner(KIES, 3, 60, 0.03, 90, 300) + koerner(KIES2, 1, 14, 0.03, 40, 300)
    d = 3.4; x = streuen(d, A, 42, (0.62, 1.15), 0.55, 31) + 0.30 * ringrauschen(d, 0.8, 32, ('hp', 50), ('lp', 260)) * (1 + 0.45 * welle(d, 6, 33)) + 0.35 * stoesse(d, 4, 62, 34)
    S('boden_kies_l', x, (-12, -7, -5, -3, -1, 0, -3, -10, -19), -19)
    d = 3.0; x = streuen(d, B, 330, (0.6, 1.3), 0.6, 35) * (1 + 0.16 * welle(d, 16, 36)) + 0.45 * streuen(d, A, 30, (0.5, 0.8), 0.6, 37) + 0.55 * ringrauschen(d, 0.8, 38, ('hp', 50), ('lp', 320)) * (1 + 0.35 * welle(d, 8, 39)) + 0.35 * stoesse(d, 11, 66, 40)
    S('boden_kies_s', x, (-10, -5, -3, -2, -1, 0, -4, -12, -22), -18)
    # Erde: weich und dumpf, Schlagloecher, dazwischen kleine Brocken
    E = koerner(ERDE, 0.6, 23, 0.07, 60, 90) + koerner(ERDE2, 0.2, 7.2, 0.05, 40, 90); d = 3.2
    x = streuen(d, E, 85, (0.5, 0.95), 0.5, 41) + 0.8 * ringrauschen(d, 0.9, 42, ('hp', 40), ('lp', 300)) * (1 + 0.4 * welle(d, 8, 43)) + 0.7 * stoesse(d, 10, 60, 44) + 0.12 * streuen(d, B, 40, (0.7, 1.1), 0.6, 45)
    S('boden_erde', x, (-6, -1, 0, -2, -5, -9, -14, -21, -30), -19)
    # Matsch: es schmatzt und klatscht an die Radkaesten
    Q = koerner('R25-21', 8, 33, 0.09, 40, 120); d = 3.4
    x = streuen(d, Q, 26, (0.45, 0.85), 0.5, 51) + 0.6 * streuen(d, E, 45, (0.4, 0.7), 0.5, 52) + 0.55 * ringrauschen(d, 0.9, 53, ('hp', 45), ('lp', 420)) * (1 + 0.5 * welle(d, 7, 54)) + 0.4 * streuen(d, tropfen, 60, (0.35, 0.7), 0.7, 55) + 0.4 * stoesse(d, 6, 58, 56)
    S('boden_matsch', x, (-7, -2, 0, -1, -3, -6, -10, -15, -23), -19)
    # Schnee: das Knirschen der gepressten Decke, weich, ohne Spitzen
    W = koerner(SCHNEE, 1, 60, 0.10, 90, 150); d = 3.4
    x = streuen(d, W, 46, (0.6, 1.0), 0.4, 61) + 0.35 * ringrauschen(d, 0.8, 62, ('hp', 60), ('lp', 500)) * (1 + 0.3 * welle(d, 7, 63)) + 0.25 * stoesse(d, 5, 58, 64, 1.0, 0.1)
    S('boden_schnee', x, (-13, -7, -3, -1, 0, -3, -7, -13, -22), -20)
    # Eis: die Spikes kratzen, dazwischen hartes Rumpeln
    K = [aus(eq(k, ('hp', 900), ('lp', 7000)), 0.006) for k in koerner(KIES, 3, 60, 0.02, 60, 900)]; d = 3.0
    x = streuen(d, K, 420, (0.8, 1.35), 0.5, 71) * (1 + 0.2 * welle(d, 18, 72)) + 0.5 * streuen(d, W, 30, (0.9, 1.3), 0.4, 73) + 0.5 * ringrauschen(d, 0.8, 74, ('hp', 60), ('lp', 420)) + 0.4 * stoesse(d, 9, 82, 75)
    S('boden_eis', x, (-13, -7, -4, -3, -2, -1, -4, -10, -20), -20)
    # Gras: Halme streifen am Unterboden, der Boden ist wellig
    H = koerner(LAUB, 1, 60, 0.07, 80, 250) + koerner('R18-06', 0.5, 23, 0.06, 40, 250); d = 3.2
    x = streuen(d, H, 70, (0.7, 1.2), 0.5, 81) + 0.5 * ringrauschen(d, 0.7, 82, ('hp', 60), ('lp', 700)) * (1 + 0.4 * welle(d, 9, 83)) + 0.55 * stoesse(d, 9, 58, 84, 1.0, 0.2)
    S('boden_gras', x, (-9, -4, -2, -1, -1, -2, -5, -11, -20), -19)
    # Steine an den Unterboden und in die Radkaesten: zehn dumpfe Toks in einer Datei, alle 0,25 s einer
    y = np.zeros(int(2.5 * SR)); r = np.random.default_rng(91)
    for k in range(10):
        a = aus(eq(schlag(k % 7, 0.14, r.uniform(0.75, 1.25)), ('hp', 160), ('lp', r.uniform(1800, 4200))), r.uniform(0.012, 0.028)); i = int(k * 0.25 * SR) + 40
        y[i:i + len(a)] += spitz(a) * 0.55; b = aus(wumm(r.uniform(150, 290), 0.16, 0.30, 0.6, 92 + k), 0.035); y[i:i + len(b)] += b * 0.6
    M['boden_steine'] = dict(seconds=schreibe('boden_steine', pegel(eq(y, ('lp', 6000)), -14)), stueck=0.25)
    # Durch eine Pfuetze: der Schwall trifft den Radkasten
    for k, (m, a, b, f) in enumerate((('R23-09', *PLATSCH[0]), ('R23-09', *PLATSCH[1]))):
        x = eq(tempo(datei(m)[int(a * SR):int(b * SR)], f), ('hp', 110), ('lp', 8000)); x = aus(blende(x[einsatz(x, 0.2):], 0.004, 0.2), 0.22, 0.12)
        M['boden_platsch_%d' % k] = dict(seconds=schreibe('boden_platsch_%d' % k, pegel(misch(0.8, (spitz(x), 0, 1.0), (wumm(70, 0.3, 0.7, 0.3, 95 + k), 0, 0.5)), -15)))
    # RANDSTEIN: je Rippe ein dumpfer Schlag, vorn und kurz darauf hinten ("bopp-bopp"). Drei Schleifen fuer 10, 20 und 40 Rippen je Sekunde;
    # je schneller, desto kuerzer die Schlaege, sonst verschmieren sie zu einem Brummen. Dazu klappert leise das Auto.
    def rippe(f, tau, seed):                                    # Karosserie auf hartem Gummi: Brust um f, wenig darunter, ein matter Gummiklatsch
        x = wumm(f, 0.16, 0.30, 0.7, seed); k = eq(rauschen(0.05, 0.35), ('hp', 220), ('lp', 1500)); y = np.zeros(len(x)); y[:len(k)] = k * np.exp(-np.arange(len(k)) / SR / 0.004)
        return spitz(aus(x + 0.45 * spitz(aus(wumm(f * 2.3, 0.16, 0.2, 0.8, seed + 50), tau * 0.6)) + 0.22 * spitz(y), tau))
    for takt, d, f, tau in ((10, 2.0, 104, 0.019), (20, 1.6, 118, 0.012), (40, 1.2, 142, 0.0072)):
        r = np.random.default_rng(takt); n = int(d * SR); y = np.zeros(n); N = int(round(takt * d)); klapp = np.zeros(n)
        A = [rippe(f * v, tau, takt * 10 + i) for i, v in enumerate((0.9, 0.95, 1.0, 1.05, 1.1, 1.16, 0.86, 1.02))]
        C = [aus(eq(tuer(1, 0.18), ('hp', 420), ('lp', 2600)), 0.016), aus(eq(schlag(3, 0.12, 0.6), ('hp', 350), ('lp', 2200)), 0.012), aus(eq(schlag(6, 0.12, 0.7), ('hp', 350), ('lp', 2400)), 0.010)]
        for k in range(N):
            i = (k + r.normal(0, 0.02)) / N * n; ring(y, A[r.integers(8)], i, 0.8 + 0.3 * r.random()); ring(y, A[r.integers(8)], i + (0.36 if takt < 40 else 0.5) / N * n, (0.5 if takt < 20 else 0.34 if takt < 40 else 0.2) * (0.7 + 0.5 * r.random()))
            if r.random() < 0.7: ring(klapp, spitz(C[r.integers(3)]), i + r.uniform(0, 0.004) * SR, 0.25 + 0.5 * r.random())
        x = spitz(y) + 0.16 * spitz(klapp); x = ringeq(x, ('hp', 42), ('lp', 2600, 1)); name = 'kerb_%d' % takt
        M[name] = dict(seconds=schreibe(name, pegel(x, -19), '4'), loop=True, takt=takt); print('   Hub %.1f dB' % hub(x, takt))
    x = misch(0.55, (wumm(58, 0.5, 0.9, 0.5, 101), 0, 1.0), (wumm(84, 0.4, 0.6, 0.7, 102), 0.028, 0.7), (aus(eq(tuer(1, 0.4), ('hp', 220), ('lp', 3000)), 0.06), 0.008, 0.6), (aus(eq(schlag(3, 0.3, 0.5), ('lp', 1900)), 0.05), 0.004, 0.35))
    M['kerb_stoss'] = dict(seconds=schreibe('kerb_stoss', pegel(x, -13)))
    # RALLYE: Landung nach einem Sprung (Fahrwerk schlaegt durch, der Aufbau setzt nach, Steine prasseln), Pfosten, Flatterband, Schild
    x = misch(1.5, (wumm(46, 0.7, 1.3, 0.5, 111), 0, 1.0), (wumm(63, 0.6, 1.0, 0.7, 112), 0.045, 0.8), (aus(eq(tuer(0, 0.5), ('tief', 160, 5)), 0.10), 0.006, 1.4), (aus(eq(tuer(1, 0.9), ('hp', 180)), 0.22), 0.05, 1.0), (aus(eq(schlag(1, 0.4, 0.5), ('lp', 2600)), 0.07), 0.002, 0.5), (wumm(50, 0.5, 1, 0.3, 113), 0.34, 0.30))
    M['rally_landung'] = dict(seconds=schreibe('rally_landung', pegel(x, -11.5)))
    p = streuen(1.1, B, 150, (0.6, 1.2), 0.7, 114, lambda t: np.exp(-t * 4.0)); M['rally_steine'] = dict(seconds=schreibe('rally_steine', pegel(blende(eq(misch(1.2, (p, 0, 1.0), (streuen(1.1, A, 24, (0.5, 0.9), 0.6, 115, lambda t: np.exp(-t * 3.2)), 0, 0.6)), ('hp', 140), ('lp', 7000)), 0.003, 0.25), -18)))
    ast = lambda k, *f: stueck('Break Sticks and Twigs', *AST[k], *f)
    x = misch(0.5, (aus(ast(0, ('lp', 5200), ('hp', 260)), 0.05), 0, 0.55), (wumm(168, 0.25, 0.4, 0.7, 121), 0, 0.9), (aus(eq(schlag(2, 0.2, 0.55), ('lp', 2600)), 0.04), 0.002, 0.35), (wumm(96, 0.3, 0.5, 0.4, 122), 0, 0.5))
    M['rally_pfosten'] = dict(seconds=schreibe('rally_pfosten', pegel(x, -14)))
    flatter = eq(datei('Heavy Cloth Fluttering')[int(FLATTER[0] * SR):int(FLATTER[1] * SR)], ('hp', 300), ('hoch', 3500, 5)); wisch = eq(datei('Tent or Tarp Whoosh')[int(WISCH[0] * SR):int(WISCH[1] * SR)], ('hp', 350))
    x = misch(1.0, (aus(ast(1, ('hp', 700)), 0.012), 0, 0.5), (huell(spitz(wisch), (0, 1), (0.25, 0.8), (0.5, 0)), 0.004, 0.55), (huell(spitz(tempo(flatter, 1.5)), (0, 0), (0.05, 1), (0.6, 0.5), (0.95, 0)), 0.03, 0.8))
    M['rally_band'] = dict(seconds=schreibe('rally_band', pegel(x, -18)))
    x = misch(0.9, (aus(eq(schlag(3, 0.7, 0.62), ('lp', 5200)), 0.16), 0, 0.7), (aus(eq(schlag(1, 0.6, 0.7), ('lp', 4200)), 0.10), 0.05, 0.35), (wumm(104, 0.3, 0.6, 0.6, 131), 0, 0.9), (aus(ast(2, ('lp', 4000)), 0.03), 0.004, 0.4))
    M['rally_schild'] = dict(seconds=schreibe('rally_schild', pegel(x, -13.5)))
    return M


# Fundstellen in den Rohaufnahmen (Sekunden)
PLATSCH = [(0.42, 1.60, 0.72), (2.11, 3.30, 0.80)]
AST = [(3.76, 4.16), (6.19, 6.59), (9.34, 9.74), (13.86, 14.26), (17.26, 17.66), (24.25, 24.65), (31.90, 32.30), (33.21, 33.60)]
FLATTER, WISCH = (2.0, 4.0), (11.74, 12.50)


# ---- 2. WETTER ---------------------------------------------------------------------------------
def wetter():
    M = {}

    def S(name, x, laut, q='3', **mehr):
        M[name] = dict(seconds=schreibe(name, pegel(x, laut), q), **mehr)
    # Leichter Regen: einzelne Tropfen auf hartem Boden. Starker Regen: ein dichtes Rauschen mit Brust. Die App spielt jede Schleife zweimal
    # versetzt, links und rechts: so ist es breit, und die Datei bleibt klein.
    x = zahm(glatt(eq(datei('R22-16')[int(2.6 * SR):int(12 * SR)], ('hp', 260), ('glocke', 360, 2, -6), ('lp', 9500)), 0.8, 4))
    y = streuen(7.0, koerner('R22-16', 2.5, 27, 0.05, 80, 300), 26, (0.6, 1.1), 0.7, 201)
    S('regen_leicht', faerben(eins(rundschleife(x, 7.0, 1.0)) + 0.55 * y[:int(7.0 * SR)], (-30, -22, -13, -8, -3, 0, -1, -4, -11), 0.7, 12), -22, loop=True)
    x = glatt(eq(datei('R30-25a')[int(4 * SR):int(14 * SR)], ('hp', 90), ('lp', 10500)), 0.8, 4); z = glatt(eq(datei('R23-32')[int(8 * SR):int(18 * SR)], ('hp', 90), ('lp', 10500)), 0.8, 4)
    S('regen_stark', faerben(eins(rundschleife(x, 7.4, 1.2)) + 0.8 * eins(rundschleife(z, 7.4, 1.2)), (-20, -13, -8, -5, -2, 0, -1, -5, -12), 0.6, 12), -20, loop=True)
    # Auf dem Dach: das Trommeln von innen, dumpf, mit einzelnen dicken Tropfen
    x = glatt(eq(datei('Rain on a flat roof')[int(3 * SR):int(13 * SR)], ('hp', 70)), 0.8, 4); T = [aus(wumm(f, 0.09, 0.35, 0.7, 210 + i), 0.02) for i, f in enumerate((210, 260, 320, 390, 470, 560, 180, 300))]
    S('regen_dach', faerben(eins(rundschleife(x, 6.6, 1.2)) + 0.45 * streuen(6.6, T, 60, (0.8, 1.3), 0.7, 220), (-16, -9, -4, -1, 0, -2, -5, -10, -18), 0.6, 12), -20, loop=True)
    # Donner: nah ein Krachen, das in Rollen uebergeht, fern nur das Rollen
    def donner(m, a, d, tief, *f, an=0.004, ab=1.6):
        x = blende(eq(datei(m)[int(a * SR):int((a + d) * SR)], ('hp', 24), ('tief', 90, tief), *f), an, ab); return eins(x)
    def krach(x):                                               # der Schlag, dann rollt es aus
        return huell(x, (0, 1.35), (0.5, 1.2), (1.1, 0.75), (2.4, 0.5), (4.5, 0.34), (7.5, 0.1))
    for name, x, laut in (
            ('donner_nah_0', misch(7.8, (krach(donner('G46-06', *DONNER[0], 4, ('lp', 11000))), 0, 1.0), (huell(donner('strong but dull', 0.0, 7.6, 3, ('lp', 1400), an=0.05), (0, 0.9), (2.0, 0.6), (7.6, 0.25)), 0.25, 0.42)), -11.5),
            ('donner_nah_1', misch(7.4, (krach(donner('G46-10', *DONNER[1], 5, ('lp', 11000))), 0, 1.0), (huell(donner('strong_ distant', 0.0, 7.0, 3, ('lp', 900), an=0.05), (0, 0.9), (2.4, 0.6), (7.0, 0.2)), 0.3, 0.40)), -11.5),
            ('donner_fern_0', donner('strong_ distant', 0.0, 7.6, 3, ('lp', 1500), an=0.25, ab=2.4), -15),
            ('donner_fern_1', donner('G46-11', *DONNER[2], 4, ('lp', 1300), an=0.35, ab=2.6), -15),
            ('donner_fern_2', donner('G46-05', *DONNER[3], 4, ('lp', 1000), an=0.6, ab=2.8), -16)):
        S(name, x, laut, '1')
    return M


DONNER = [(120.62, 7.2), (1.93, 5.9), (0.70, 8.0), (6.80, 8.0)]


# ---- 3. NATUR ----------------------------------------------------------------------------------
def halle_wald(x):
    """Ein wenig Wald um den Vogel: kurze, dunkler werdende Rueckwuerfe."""
    r = np.random.default_rng(401); n = int(0.5 * SR); t = np.arange(n) / SR; ir = eq(r.standard_normal(n), ('hp', 900), ('lp', 5000)) * np.exp(-t / 0.11) * np.minimum(1, t / 0.02); ir /= np.sqrt((ir ** 2).sum())
    return x + 0.35 * np.fft.irfft(np.fft.rfft(x, 2 * len(x)) * np.fft.rfft(ir, 2 * len(x)))[:len(x)]


def natur():
    M = {}

    def S(name, x, laut, q='3', **mehr):
        M[name] = dict(seconds=schreibe(name, pegel(x, laut), q), **mehr)
    # Wind in Baeumen, mit Boeen
    x = eq(datei('G55-03')[int(WIND[0] * SR):int(WIND[1] * SR)], ('hp', 70), ('lp', 9000)); S('wind_baeume', faerben(rundschleife(glatt(x, 1.6, 7), WIND[1] - WIND[0] - 2.2, 2.0), (-14, -8, -4, -1, 0, -2, -5, -10, -19), 0.45, 9), -21, '2', loop=True)
    # Fahrtwind: verwirbelte Luft. Mehrere Baender, jedes flattert fuer sich; ein gleichmaessiges Rauschen klaenge nach altem Fernseher.
    d = 5.0; x = 0
    for k, (a, b, g, fl) in enumerate(((45, 130, 1.0, 9), (130, 320, 0.95, 11), (320, 800, 0.7, 14), (800, 2000, 0.42, 18), (2000, 5200, 0.2, 24))):
        x = x + g * ringrauschen(d, 0.5, 300 + k, ('hp', a), ('lp', b)) * np.clip(1 + 0.42 * welle(d, fl, 310 + k) + 0.28 * welle(d, 1.2, 320), 0.1, 3)
    S('wind_fahrt', x, -19, '3', loop=True)
    # Laub: Schleife fuer das Rascheln in der Krone, drei Durchfluege (anschwellen, Zweige peitschen, vorbei) und brechende Aeste
    L = koerner(LAUB, 1, 62, 0.06, 120, 500) + koerner('Crush Leaves and Twigs', 5, 17, 0.05, 40, 700); G = koerner(LAUB, 1, 62, 0.14, 50, 300); d = 3.6
    x = streuen(d, L, 210, (0.8, 1.35), 0.6, 331) * (1 + 0.3 * welle(d, 5, 332)) + 0.6 * streuen(d, G, 24, (0.7, 1.1), 0.5, 333)
    S('laub', faerben(x, (-30, -22, -14, -8, -4, -1, 0, -2, -9), 0.6, 10), -20, loop=True)
    ast = lambda k, *f: stueck('Break Sticks and Twigs', *AST[k], *f); peitsche = koerner('Crush Leaves and Twigs', 5, 17, 0.05, 30, 900) + koerner('R18-06', 0.5, 23, 0.05, 30, 900)
    for i, (d, tief) in enumerate(((0.75, 1.0), (0.95, 0.9), (0.60, 1.12))):
        glocke = lambda t: np.exp(-((t - 0.32) / 0.24) ** 2); a = streuen(d, L, 420, (0.7, 1.4), 0.7, 340 + i, glocke); b = streuen(d, peitsche, 60, (0.7, 1.2), 0.7, 350 + i, glocke); n = int(d * SR); t = np.arange(n) / n
        w = eins(ringrauschen(d, 0.6, 360 + i, ('hp', 220), ('lp', 3000)) * np.exp(-((t - 0.36) / 0.2) ** 2))
        x = misch(d + 0.1, (a[:n], 0, 1.0), (b[:n], 0, 0.7), (w, 0, 0.55), (aus(ast(i % len(AST), ('hp', 200)), 0.03), 0.18 * d, 1.6), (aus(ast((i + 1) % len(AST), ('hp', 300)), 0.02), 0.42 * d, 1.1), (wumm(90, 0.3, 0.6, 0.4, 370 + i), 0.2 * d, 0.9))
        S('laub_durch_%d' % i, blende(eq(tempo(x, tief), ('hp', 90), ('lp', 11000)), 0.01, 0.12), -15)
    # Voegel am Waldrand: sechs Rufe in einer Datei, alle 2,2 s einer; die App streut sie. Grillen in der Nacht als Schleife.
    y = np.zeros(int(2.2 * len(VOEGEL) * SR))
    for k, (m, a, d) in enumerate(VOEGEL):
        x = eq(datei(m)[int(a * SR):int((a + d) * SR)], ('hp', 1700, 4), ('lp', 9500)); x = spitz(blende(x, 0.05, 0.25)); i = int(2.2 * k * SR); y[i:i + len(x)] += x * 0.8
    M['voegel'] = dict(seconds=schreibe('voegel', pegel(halle_wald(y), -19), '2'), stueck=2.2)
    x = eq(datei(GRILLEN[0])[int(GRILLEN[1] * SR):int(GRILLEN[2] * SR)], ('hp', 2600, 4), ('lp', 9000)); S('grillen', rundschleife(x, GRILLEN[2] - GRILLEN[1] - 0.8, 0.6), -24, '2', loop=True)
    return M


WIND = (12.0, 24.0)
VOEGEL, GRILLEN = [('R04-34', 6.4, 1.9), ('R04-34', 1.0, 1.9), ('R30-38', 3.2, 1.7), ('R04-34', 18.2, 2.0), ('R30-35', 3.0, 1.6), ('R04-34', 9.2, 1.9)], ('G16-06', 2.0, 8.0)


# ---- 4. REIFEN UND BREMSEN ---------------------------------------------------------------------
# Rutscher mit klarem Ton: Aufnahme, von, bis (Sekunden)
RUTSCH = [('Big optical', 17.1, 21.2), ('skids around corner', 8.2, 9.8), ('Ford fast in', 11.6, 15.6), ('Dull car skids', 3.35, 6.1), ('Big optical', 12.0, 15.0), ('Several skids in parking', 0.55, 2.1)]
# Rutscher mit viel Reibgeraeusch
REIB = [('Choice heavy', 22.4, 27.8), ('Choice heavy', 33.3, 36.9), ('Big optical', 12.0, 15.0), ('skids around corner', 6.7, 9.6), ('Ford fast in', 11.6, 15.6)]


def trennen(x):
    """Ton (waagerechte Linien im Spektrogramm) und Reibgeraeusch (der Rest) einer Aufnahme."""
    n, h = 4096, 512; f, z, S = signal.stft(x, SR, nperseg=n, noverlap=n - h); A = np.abs(S)
    w, q = ndimage.median_filter(A, (1, 17)), ndimage.median_filter(A, (41, 1)); m = w ** 4 / (w ** 4 + (1.6 * q) ** 4 + 1e-20)
    return [signal.istft(S * k, SR, nperseg=n, noverlap=n - h)[1][:len(x)] for k in (m, 1 - m)]


def grundton(x, von=520, bis=1250):
    """Tonhoehe eines Stuecks: die staerkste Linie, auf Bruchteile einer Linie genau."""
    n = 2 ** 15; A = np.abs(np.fft.rfft(x * np.hanning(len(x)), n)); f = np.fft.rfftfreq(n, 1 / SR); a, b = np.searchsorted(f, (von, bis)); i = a + int(np.argmax(A[a:b])); l, m, r = np.log(A[i - 1:i + 2] + 1e-12)
    return f[1] * (i + 0.5 * (l - r) / (l - 2 * m + r - 1e-12)), float(A[i] / np.median(A[a:b]))


def quietschen(d, hz, seed, dichte=13, lang=0.30, schwank=0.045):
    """Quietschen aus vielen kurzen Stuecken echter Rutscher, alle auf dieselbe, langsam schwankende Tonhoehe gezogen. Mehrere liegen
    uebereinander und schweben gegeneinander, wie die Stollen eines Reifens. Im Kreis gerechnet, also ohne Naht."""
    r = np.random.default_rng(seed); n = int(d * SR); y = np.zeros(n); L = []
    for m, a, b in RUTSCH:
        x = eq(datei(m)[int(a * SR):int(b * SR)], ('hp', 420, 4), ('lp', 7000)); k = int(lang * 1.7 * SR)
        for i in range(0, len(x) - k, k // 3):
            f, klar = grundton(x[i:i + k])
            if klar > 9:
                L.append((x[i:i + k], f))
    lauf = 1 + schwank * welle(d, 2.2, seed + 1) + 0.25 * schwank * welle(d, 9, seed + 2); N = int(dichte * d)
    for k in range(N):
        i = (k + r.random()) / N * n; x, f = L[r.integers(len(L))]; z = hz * lauf[int(i + lang * SR / 2) % n] * (1 + 0.006 * r.standard_normal()) / f
        if not 0.5 < z < 1.6:
            continue
        g = eins(tempo(x, z)[:int(lang * SR)]); ring(y, g * np.hanning(len(g)) ** 0.8, i, 0.7 + 0.6 * r.random())
    return eins(y), len(L)


def schaben(d, seed, f=(0.42, 0.72), dichte=95, lang=0.11):
    """Gummi schabt ueber Asphalt: das Reibgeraeusch echter Rutscher ohne den Ton, dunkler abgespielt, im Rhythmus von Haften und Gleiten."""
    K = []
    for m, a, b in REIB:
        x = trennen(eq(datei(m)[int(a * SR):int(b * SR)], ('hp', 350)))[1]; x = glatt(x, 0.25, 9); k = int(lang * SR)
        K += [eins(x[i:i + k] * np.hanning(k)) for i in range(0, len(x) - k, k // 2)]
    n = int(d * SR); ruck = np.clip(0.5 + 0.5 * welle(d, 46, seed + 1), 0, 2.2)                  # Haften und Gleiten, unregelmaessig um 30 je Sekunde
    return eins(streuen(d, K, dichte, f, 0.35, seed)[:n] * (0.45 + 0.55 * ruck)), len(K)


def reifen():
    M = {}

    def S(name, x, laut, q='3', **mehr):
        M[name] = dict(seconds=schreibe(name, pegel(x, laut), q), **mehr)
    d = 3.2; x, k = schaben(d, 401); print('   Schaben aus %d Stuecken' % k)
    x = x + 0.45 * ringrauschen(d, 0.8, 402, ('hp', 70), ('lp', 420)) * (1 + 0.35 * welle(d, 12, 403)) + 0.22 * stoesse(d, 12, 78, 404)
    S('reifen_schub', faerben(x, (-20, -10, -4, -1, 0, -3, -10, -20, -32), 0.8, 14), -19, loop=True)
    # Quietschen: vorn etwas tiefer als hinten, damit man hoert, welche Achse rutscht. Nichts Schrilles: oben sanft gedeckelt.
    for i, (hz, seed) in enumerate(((640, 411), (760, 421))):
        d = 3.4; x, k = quietschen(d, hz, seed); y, _ = schaben(d, seed + 5, (0.6, 0.95)); print('   Quietschen aus %d Stuecken' % k)
        x = ringeq(x + 0.30 * eins(ringeq(y, ('hp', 380))), ('hp', 330), ('lp', 3600), ('glocke', 2600, 1.0, -4)); S('reifen_quietsch_%d' % i, x, -19, loop=True, ton=hz)
    # ABS: vierzehnmal je Sekunde loest die Bremse, der Reifen ratscht kurz, die Ventile klopfen im Block
    d = 1.0; n = int(d * SR); y = np.zeros(n); r = np.random.default_rng(431); g, _ = schaben(1.0, 432, (0.6, 0.9), 160, 0.05)
    for k in range(14):
        i = int((k + 0.04 * r.standard_normal()) / 14 * n); a = int(r.uniform(0, 0.9) * SR); m = int(0.05 * SR); ring(y, g[a:a + m] * np.exp(-np.arange(min(m, len(g) - a)) / SR / 0.016), i, 0.55 * (0.8 + 0.4 * r.random()))
        ring(y, spitz(aus(wumm(150 * r.uniform(0.94, 1.06), 0.09, 0.3, 0.7, 440 + k), 0.014)), i, 1.5); ring(y, spitz(aus(eq(schlag(k % 7, 0.06, 0.8), ('hp', 300), ('lp', 2400)), 0.007)), i + 0.012 * SR, 0.5)
    S('reifen_abs', ringeq(y, ('hp', 70), ('lp', 3000)), -19, loop=True, takt=14)
    # Belaege an der Scheibe: ein dumpfes Mahlen, einmal je Umdrehung etwas staerker (14 Umdrehungen je Sekunde = 108 km/h)
    d = 3.0; n = int(d * SR); x = eq(datei('Sliding metal scrapes')[int(0.3 * SR):int(12 * SR)], ('hp', 200), ('lp', 5000)); k = int(0.09 * SR); K = [eins(x[i:i + k] * np.hanning(k)) for i in range(0, len(x) - k, k)]; K = [q for q in K if np.abs(q).max() < 6]
    x = streuen(d, K, 120, (0.32, 0.6), 0.35, 451)[:n] + 0.9 * ringrauschen(d, 0.6, 452, ('hp', 120), ('lp', 1500)) * (1 + 0.2 * welle(d, 30, 453)); x = x * (1 + 0.22 * np.sin(2 * np.pi * 42 * np.arange(n) / n) + 0.1 * welle(d, 5, 454))
    S('bremse_reib', faerben(x, (-26, -14, -5, -1, 0, -3, -9, -18, -30), 0.8, 14), -20, loop=True)
    # Kurz vor dem Stehen quietschen die kalten Belaege: drei echte, nicht zu hoch
    for i, (m, a, b, f, hp) in enumerate((('G13.1-20', 14.9, 16.02, 0.95, 480), ('R03-34', 34.5, 35.5, 0.9, 640), ('G13-37', 9.28, 10.2, 0.72, 1000))):
        x = eq(datei(m)[int(a * SR):int(b * SR)], ('hp', hp, 6), ('lp', 5200)); w = trennen(np.concatenate([np.zeros(4096), x, np.zeros(4096)]))[0][4096:-4096]; x = tempo(eq(w, ('hp', hp, 4)), f)
        S('bremse_quietsch_%d' % i, blende(x, 0.03, 0.18), -18)
    return M


TEILE = {'boden': boden, 'wetter': wetter, 'natur': natur, 'reifen': reifen}

if __name__ == '__main__':
    bauen(TEILE, __doc__)
