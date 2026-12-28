#!/usr/bin/env python3
"""Klaenge der Rennstrecke: Boxenstopp, Crash, Fanfare, Hubschrauber und Flugzeuge.

BESTELLT (28.12.2026): "alle anderen Sounds klingen noch nicht gut (Pitstop, Fanfaren, Crash,
Flugzeuge und Hubschrauber). Bitte verbessern. Pitstop sollte gut hoerbar sein wenn er beginnt und
aufhoert aber nur realistische Sounds, die man auf einer echten Rennstrecke erwarten wuerde."

Gebaut wird aus gemeinfreien Aufnahmen (CC0) der USC-Geraeuschbibliotheken auf archive.org
(Sunset Editorial "SSE_Library_*" und "GOLD_TAPE_*") und, fuer die Fanfare, aus der ebenfalls
gemeinfreien VSCO 2 Community Edition. Die Rohdateien liegen nicht im Repo; Quellen je Klang stehen
in audio/CREDITS.md. Geschnitten, gemischt und gefiltert wird hier, damit jeder Klang nachgebaut
werden kann.

Aufruf:  python strecken_klang.py <rohordner> [box|crash|flug|fanfare|glocke ...] [--wav <ordner>]
Mehrere Rohordner durch Komma getrennt. Boden, Randstein, Wetter und Natur baut tools/strecken_boden.py mit denselben Bausteinen.
"""
import glob
import json
import os
import subprocess
import sys

import numpy as np
from scipy import signal

SR = 44100
HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(HIER, '..', 'audio')
ROH = 'roh'
WAV = None
RNG = np.random.default_rng(20261228)


# ---- Lesen und Schreiben -----------------------------------------------------------------------
_lager = {}


def datei(muster):
    if muster not in _lager:
        p = [q for o in ROH.split(',') for q in sorted(glob.glob(os.path.join(o, '*' + muster + '*')))]
        if not p:
            raise SystemExit('Rohdatei fehlt: ' + muster)
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p[0], '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'],
                           stdout=subprocess.PIPE, check=True).stdout
        _lager[muster] = np.frombuffer(r, np.float32).astype(np.float64)
    return _lager[muster]


def roh(muster, von, bis, an=0.002, ab=0.02):
    """Ausschnitt in Sekunden, mit kurzen Blenden."""
    x = datei(muster)[int(von * SR):int(bis * SR)].copy()
    return blende(x, an, ab)


def schreibe(name, x, q='4'):
    x = np.clip(np.asarray(x), -1, 1)
    k = 1 if x.ndim == 1 else x.shape[1]
    roh16 = (x * 32767).astype('<i2').tobytes()
    ogg = os.path.join(ZIEL, name + '.ogg')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', str(k), '-i', '-',
                    '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
                    '-c:a', 'libvorbis', '-q:a', q, ogg], input=roh16, check=True)
    if WAV:
        import wave
        w = wave.open(os.path.join(WAV, name + '.wav'), 'wb')
        w.setnchannels(k); w.setsampwidth(2); w.setframerate(SR); w.writeframes(roh16); w.close()
    print('%-22s %5.2f s  %d Kanal  %4d KB  Spitze %.2f  laut %.1f dB(A)'
          % (name, len(x) / SR, k, os.path.getsize(ogg) // 1024, np.abs(x).max(), laut(x)))
    return round(len(x) / SR, 3)


# ---- Bausteine ---------------------------------------------------------------------------------
def blende(x, an=0.002, ab=0.02):
    x = x.copy(); n, m = int(an * SR), int(ab * SR)
    if n > 0:
        x[:n] = (x[:n].T * (0.5 - 0.5 * np.cos(np.pi * np.arange(n) / n))[:len(x)]).T
    if m > 0:
        x[-m:] = (x[-m:].T * (0.5 + 0.5 * np.cos(np.pi * np.arange(m) / m))[-len(x):]).T
    return x


def _biquad(art, f, q, db):
    a = 10 ** (db / 40); w = 2 * np.pi * min(f, SR * 0.47) / SR; c, s = np.cos(w), np.sin(w); al = s / (2 * q)
    if art == 'glocke':
        b = [1 + al * a, -2 * c, 1 - al * a]; n = [1 + al / a, -2 * c, 1 - al / a]
    else:
        r = 2 * np.sqrt(a) * al; v = 1 if art == 'tief' else -1
        b = [a * ((a + 1) - v * (a - 1) * c + r), v * 2 * a * ((a - 1) - v * (a + 1) * c), a * ((a + 1) - v * (a - 1) * c - r)]
        n = [(a + 1) + v * (a - 1) * c + r, -v * 2 * ((a - 1) + v * (a + 1) * c), (a + 1) + v * (a - 1) * c - r]
    return np.array(b) / n[0], np.array(n) / n[0]


def eq(x, *baender):
    """baender: ('hp', f), ('lp', f), ('glocke', f, q, db), ('tief', f, db), ('hoch', f, db)"""
    for b in baender:
        if b[0] in ('hp', 'lp'):
            sos = signal.butter(b[2] if len(b) > 2 else 2, min(b[1], SR * 0.47), 'high' if b[0] == 'hp' else 'low', fs=SR, output='sos')
            x = signal.sosfilt(sos, x, axis=0)
        else:
            z, n = _biquad(b[0], b[1], b[2] if b[0] == 'glocke' else 0.707, b[-1])
            x = signal.lfilter(z, n, x, axis=0)
    return x


def huell(x, *punkte):
    """Lautstaerke als Polygon: (t, g), (t, g), ..."""
    t = np.arange(len(x)) / SR
    return (x.T * np.interp(t, [p[0] for p in punkte], [p[1] for p in punkte])).T


def tempo(x, f):
    """Bandgeschwindigkeit: f > 1 schneller und hoeher."""
    n = int(len(x) / f); t = np.arange(n) * f
    y = eq(x, ('lp', SR * 0.45 / f, 4)) if f > 1.02 else x
    return np.interp(t, np.arange(len(y)), y)


def entrauschen(x, stille, staerke=1.0, boden=0.06):
    """Bandrauschen zwischen den Ereignissen wegnehmen; `stille` ist ein Ausschnitt nur mit Rauschen."""
    n, h = 1024, 256
    f, t, S = signal.stft(x, SR, nperseg=n, noverlap=n - h); _, _, N = signal.stft(stille, SR, nperseg=n, noverlap=n - h)
    p = np.sqrt((np.abs(N) ** 2).mean(1))[:, None] * (1.6 * staerke)
    g = np.clip(1 - (p / (np.abs(S) + 1e-12)) ** 2, boden, 1); g = signal.convolve2d(g, np.ones((3, 5)) / 15, 'same', 'symm')
    _, y = signal.istft(S * g, SR, nperseg=n, noverlap=n - h)
    return y[:len(x)]


def wumm(f, dauer, kurz=1.0, hart=0.5, seed=1):
    """Dumpfer Stoss einer schweren Masse: ein kurzer Kraftstoss regt mehrere stark gedaempfte Schwingungen an (Karosserie
    auf den Reifen, Blech, Boden). Kein einzelner Sinus - der klaenge nach Trommelmaschine."""
    r = np.random.default_rng(seed); n = int(dauer * SR); e = np.zeros(n); m = int(0.006 * SR)
    e[:m] = np.sin(np.pi * np.arange(m) / m) + hart * r.standard_normal(m) * np.exp(-np.arange(m) / (0.3 * m))
    k = int(0.05 * SR); e[:k] += 0.10 * hart * r.standard_normal(k) * np.exp(-np.arange(k) / (0.25 * k))
    y = np.zeros(n)
    for v, g, tau in ((1, 1, .050), (1.37, .8, .046), (1.83, .72, .036), (2.6, .55, .028), (3.7, .42, .021), (5.3, .30, .015), (7.9, .2, .010)):
        w = 2 * np.pi * f * v * (1 + 0.04 * (r.random() - .5)) / SR; q = np.exp(-1 / (tau * kurz * SR)); z = signal.lfilter([1], [1, -2 * q * np.cos(w), q * q], e); y += g * z / (np.abs(z).max() + 1e-12) * (1 if r.random() < .5 else -1)
    return y / np.abs(y).max()


def rauschen(dauer, neigung=0.5):
    """neigung 0 weiss, 0.5 rosa, 1 braun"""
    n = int(dauer * SR); F = np.fft.rfftfreq(n, 1 / SR); F[0] = F[1]
    y = np.fft.irfft(np.fft.rfft(RNG.standard_normal(n)) / F ** neigung, n)
    return y / (np.sqrt((y ** 2).mean()) + 1e-12)


def misch(dauer, *lagen, kanaele=1):
    """Lagen: (x, t, gain) oder (x, t, gain, seite -1..1)"""
    y = np.zeros((int(dauer * SR), kanaele))
    for L in lagen:
        x, t, g = L[0], int(L[1] * SR), L[2]
        s = L[3] if len(L) > 3 else 0
        m = min(len(x), len(y) - t)
        if m <= 0:
            continue
        if kanaele == 1:
            y[t:t + m, 0] += (x[:m] if x.ndim == 1 else x[:m].mean(1)) * g
        else:
            w = (s + 1) * np.pi / 4
            z = x[:m] if x.ndim == 2 else np.stack([x[:m] * np.cos(w), x[:m] * np.sin(w)], 1) * np.sqrt(2)
            y[t:t + m] += z * g
    return y[:, 0] if kanaele == 1 else y


def laut(x):
    """Lautester 100-ms-Abschnitt in dB(A)."""
    m = x if x.ndim == 1 else x.mean(1)
    f = np.fft.rfftfreq(len(m), 1 / SR); f[0] = 1
    a = 12194 ** 2 * f ** 4 / ((f ** 2 + 20.6 ** 2) * np.sqrt((f ** 2 + 107.7 ** 2) * (f ** 2 + 737.9 ** 2)) * (f ** 2 + 12194 ** 2)) * 1.2589
    y = np.fft.irfft(np.fft.rfft(m) * a, len(m)) ** 2; k = min(len(y), int(0.1 * SR))
    return 10 * np.log10(np.convolve(y, np.ones(k) / k, 'valid').max() + 1e-12)


def pegel(x, ziel=-14.0, spitze=0.95, druck=1.0):
    """Auf eine gemeinsame Lautheit, die Spitzen weich gefangen (tanh) statt abgeschnitten."""
    x = x - x.mean(0)
    for _ in range(4):
        x = x * 10 ** ((ziel - laut(x)) / 20)
        g = np.abs(x).max()
        if g > spitze:
            k = 0.55 * spitze
            a = np.abs(x); x = np.where(a > k, np.sign(x) * (k + (spitze - k) * np.tanh((a - k) / (spitze - k) * druck)), x)
    return x


def huellkurve(x, ms=5):
    k = int(ms / 1000 * SR); return np.sqrt(np.convolve(x ** 2, np.ones(k) / k, 'same'))


def einsatz(x, schwelle=0.25):
    """Erstes Sample, an dem ein Schlag beginnt (Bruchteil der Spitze)."""
    a = huellkurve(x, 1.5); return max(0, int(np.argmax(a > schwelle * a.max())) - int(0.002 * SR))


def rundschleife(x, dauer, ueber=0.25):
    """Nahtlose Schleife: das Ende blendet in den Anfang ueber (gleiche Leistung)."""
    n, m = int(dauer * SR), int(ueber * SR); y = x[:n + m].copy()
    w = np.sin(0.5 * np.pi * np.arange(m) / m); kopf = y[:m] * w + y[n:n + m] * np.cos(0.5 * np.pi * np.arange(m) / m)
    return np.concatenate([kopf, y[m:n]])


# ---- 1. BOXENSTOPP -----------------------------------------------------------------------------
# Was man an einer echten Box hoert: Pressluft in die eingebauten Heber (das Auto springt hoch), Schlagschrauber
# mit Zentralmutter, Raeder ab und an, die schwere Tankkupplung, Hammer, Ratsche und Klebeband am Blech - und zum
# Schluss den Knall, mit dem die Luft entweicht und das Auto auf die Raeder faellt.
def schlag(k, dauer=0.5, f=1.0):
    """Metallschlaege 'Metal hits against metal, foley': k = 0..6"""
    zeit = (0.40, 2.72, 5.00, 7.90, 10.25, 12.62, 15.12)
    x = datei('Metal hits against metal_'); a = int(zeit[k] * SR); x = x[a:a + int(1.4 * SR)]
    x = x[einsatz(x):][:int(dauer * SR * f) + 4]
    return blende(tempo(x, f), 0.0005, min(0.08, dauer * 0.4))


def schloss(k, dauer=0.16, f=1.0):
    """Riegel und Schloesser 'Lock opens': kurze mechanische Klicks"""
    zeit = (2.36, 2.86, 3.78, 5.42, 7.38, 8.52, 10.0)
    x = datei('Lock opens')[int(zeit[k] * SR):int((zeit[k] + 0.5) * SR)]
    return blende(tempo(x[einsatz(x):][:int(dauer * SR * f)], f), 0.0005, 0.04)


def tuer(k, dauer=0.5):
    """Tuerschlag 'Car door movement': 0 = bei 2,2 s (dumpf), 1 = bei 8,2 s (mit Nachklappern)"""
    x = datei('Car door movement'); a, b = ((2.2, 3.2), (8.15, 9.3))[k]; still = x[int(3.4 * SR):int(4.4 * SR)]
    y = entrauschen(x[int(a * SR):int(b * SR)], still, 1.2, 0.03)
    return blende(y[einsatz(y):][:int(dauer * SR)], 0.0005, 0.12)


def luftstoss(k, dauer):
    """Druckluft: 'Steam or fire extinguisher blasts' (Stoesse) - k = 0..4"""
    zeit = (1.18, 2.33, 3.36, 4.38, 5.40); x = datei('Steam or fire extinguisher blasts')
    return blende(x[int(zeit[k] * SR):int((zeit[k] + dauer) * SR)], 0.004, min(0.2, dauer * 0.5))


def luftstrom(von, dauer):
    return blende(datei('fire extinguisher_ long blast')[int(von * SR):int((von + dauer) * SR)], 0.003, 0.05)


def pneu(dauer, takt, seed, lauf=0.0):
    """Schlagschrauber: echte Metallschlaege im Takt des Hammerwerks (takt Hz), darunter der Luftmotor und die Abluft."""
    r = np.random.default_rng(seed); n = int((dauer + 0.25) * SR); y = np.zeros(n)
    arten = []
    for k, f in ((0, 1.25), (2, 1.1), (5, 1.35), (6, 1.15), (3, 1.3)):
        a = eq(schlag(k, 0.07, f), ('hp', 260)); a = a * np.exp(-np.arange(len(a)) / SR / 0.0085); arten.append(a / np.abs(a).max())
    t = lauf
    while t < dauer:
        fort = (t - lauf) / max(0.05, dauer - lauf); a = arten[r.integers(len(arten))]; i = int(t * SR); m = min(len(a), n - i)
        y[i:i + m] += a[:m] * (0.75 + 0.35 * r.random()) * min(1, 0.45 + 2.5 * fort)
        t += (1 + 0.10 * (r.random() - 0.5)) / (takt * (1 - 0.12 * fort))
    # Luftmotor: sechs Lamellen, laeuft in der Freilaufzeit hoch und wird von jedem Schlag gebremst
    s = np.arange(n) / SR; dreh = np.where(s < lauf, 118 * (1 - np.exp(-s / 0.045)), 84 + 6 * np.sin(2 * np.pi * takt * s)); dreh = eq(dreh - dreh[0], ('lp', 30, 1)) + dreh[0]
    ph = 2 * np.pi * np.cumsum(dreh * 6) / SR; motor = sum(np.sin(ph * k + 1.7 * k * k) / k ** 0.9 for k in range(1, 9)); g = np.interp(s, [0, 0.015, dauer - 0.02, dauer + 0.10], [0, 1, 1, 0])
    ab = np.resize(luftstrom(1.6, min(3.0, dauer + 0.25)), n); puls = 0.55 + 0.45 * np.cos(2 * np.pi * takt * (s - lauf)) * (s >= lauf)
    return y * 1.0 + eq(motor * (0.8 + 0.4 * eq(r.standard_normal(n), ('lp', 60)) * 8), ('hp', 420), ('lp', 5200)) * g * np.where(s < lauf, 0.12, 0.045) + eq(ab, ('hp', 800), ('glocke', 3400, 0.8, 4)) * g * puls * 0.30 / (np.abs(ab).max() + 1e-9)


def reifenfall(f=1.0, seed=3):
    """Ein Rad faellt auf Beton: dumpfer Gummischlag, die Felge klingt kurz nach."""
    x = wumm(84 * f, 0.4, 0.8, 0.35, seed); k = eq(schlag(3, 0.3, 0.55), ('lp', 1800), ('hp', 180)); x[:len(k)] += k / np.abs(k).max() * 0.35
    return x


def box():
    M = {}
    # Auto hoch: Lanze einstecken (Klack), Pressluft, vier Stempel laufen aus, am Anschlag ein doppelter Schlag, Rest entweicht.
    luft = glatt(eq(luftstrom(1.10, 1.1), ('hp', 260), ('glocke', 420, 0.8, 4), ('glocke', 2600, 0.7, 3), ('lp', 13000)), 0.06, 14)
    luft = huell(luft / np.sqrt((luft ** 2).mean()) * 0.09, (0, 1.0), (0.05, 1.5), (0.16, 1.1), (0.42, 1.0), (0.54, 0.5), (0.80, 0.18), (1.1, 0))
    klack = misch(0.5, (schloss(0, 0.16, 0.8), 0, 1.0), (eq(schlag(5, 0.22, 0.75), ('lp', 5200)), 0, 0.9), (wumm(112, 0.22, 0.6, 0.6, 4), 0, 0.5))
    anschlag = misch(0.7, (wumm(58, 0.45, 1, 0.5, 5), 0, 0.70), (eq(schlag(1, 0.30, 0.62), ('lp', 5200)), 0.002, 0.62), (eq(schlag(4, 0.3, 0.7), ('lp', 4800)), 0.085, 0.45), (wumm(66, 0.4, 0.9, 0.5, 6), 0.085, 0.42))
    x = misch(1.45, (klack, 0, 1.35), (luft, 0.012, 2.6), (wumm(49, 0.5, 1.2, 0.2, 7), 0.04, 0.30), (anschlag, 0.46, 1.6),
              (eq(luftstoss(2, 0.35), ('hp', 900)), 0.80, 0.45))
    M['box_hoch'] = dict(seconds=schreibe('box_hoch', pegel(x, -11.5)))
    # Auto runter: Ventil auf (scharfer Luftknall), das Auto faellt auf die Reifen, federt einmal nach, Blech und Diffusor klappern.
    k = luftstoss(1, 0.85); k = blende(k[einsatz(k, 0.35):][:int(0.55 * SR)], 0.001, 0.1)
    knall = huell(eq(k, ('hp', 220), ('glocke', 520, 0.9, 4), ('glocke', 3000, 0.7, 4)), (0, 1), (0.12, 1), (0.30, 0.5), (0.55, 0))
    fall = misch(0.9, (wumm(46, 0.6, 1.1, 0.5, 8), 0, 0.9), (wumm(52, 0.6, 1.1, 0.6, 9), 0.055, 1.0), (eq(tuer(0, 0.4), ('tief', 160, 5)), 0.052, 0.8 / 0.47), (eq(schlag(3, 0.4, 0.5), ('lp', 3200)), 0.004, 0.40), (eq(schlag(1, 0.4, 0.55), ('lp', 3600)), 0.058, 0.42))
    nach = misch(0.8, (wumm(47, 0.5, 1, 0.4, 10), 0, 0.5), (eq(tuer(1, 0.6), ('hp', 180)), 0.0, 0.45 / 0.45), (eq(schlag(6, 0.25, 0.8), ('hp', 500), ('lp', 5000)), 0.03, 0.12))
    x = misch(1.45, (schloss(3, 0.12, 0.9), 0, 0.9), (knall, 0.004, 2.2), (fall, 0.17, 1.0), (nach, 0.44, 0.65))
    M['box_runter'] = dict(seconds=schreibe('box_runter', pegel(x, -11.5)))
    # Schlagschrauber: loesen (kurz, hart), anziehen (Freilauf, dann laenger haemmern). Zwei Varianten je, damit links und rechts verschieden sind.
    alt = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(ZIEL, 'pit_wrench_paar.ogg'), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], stdout=subprocess.PIPE).stdout
    alt = np.frombuffer(alt, np.float32).astype(float); frei, hart = blende(alt[int(0.02 * SR):int(0.60 * SR)], 0.004, 0.06), blende(alt[int(1.25 * SR):int(1.64 * SR)], 0.004, 0.05)
    W = {'box_schrauber_auf_0': (0.42, 36, 11, 0.02, hart, 0.03), 'box_schrauber_auf_1': (0.50, 33, 12, 0.03, hart, 0.06),
         'box_schrauber_zu_0': (0.62, 37, 21, 0.17, frei, 0.0), 'box_schrauber_zu_1': (0.70, 34, 22, 0.20, frei, 0.02)}
    for name, (d, takt, seed, lauf, echt, ab) in W.items():
        p = pneu(d, takt, seed, lauf); lagen = [(p / np.abs(p).max(), 0, 1.0), (tempo(echt, 0.92 if seed % 2 else 1.0), ab, 0.55)]
        if 'zu' in name:
            lagen.append((tempo(hart, 0.95), lauf + 0.06, 0.6))
        x = eq(misch(d + 0.28, *lagen), ('hp', 110), ('tief', 260, 3), ('glocke', 1500, 0.8, 2.5), ('lp', 14000))
        M[name] = dict(seconds=schreibe(name, pegel(x, -12.5)))
    # Rad ab (von der Nabe gezogen, faellt auf den Boden) und Rad an (auf die Nabe, Mitnehmerstifte)
    x = misch(0.8, (eq(roh('Sliding metal scrapes', 0.75, 0.93, 0.02, 0.08), ('hp', 300)), 0, 1.6), (eq(schlag(2, 0.2, 0.7), ('lp', 4500)), 0.10, 0.5), (reifenfall(), 0.24, 1.0), (reifenfall(1.15), 0.40, 0.4))
    M['box_rad_ab'] = dict(seconds=schreibe('box_rad_ab', pegel(x, -17)))
    x = misch(0.6, (eq(schlag(0, 0.3, 0.6), ('lp', 4000), ('hp', 130)), 0, 0.9), (wumm(88, 0.3, 0.7, 0.4, 11), 0, 0.55), (eq(schlag(5, 0.16, 0.85), ('lp', 6000)), 0.10, 0.35), (schloss(1, 0.12, 0.8), 0.13, 0.35))
    M['box_rad_an'] = dict(seconds=schreibe('box_rad_an', pegel(x, -16)))
    # Tanken: die schwere Trockenkupplung rastet ein, das Ventil oeffnet, der Sprit schiesst; Schleife; abkuppeln mit Restdruck.
    def fluss(d):
        n = int(d * SR); s = np.arange(n) / SR; traeg = np.interp(s, np.linspace(0, d, 24), RNG.uniform(0.75, 1.25, 24))
        y = eq(rauschen(d, 0.55), ('hp', 160), ('glocke', 420, 0.8, 7), ('glocke', 1100, 0.9, 3), ('lp', 5200)) * 0.42 * traeg
        y += np.resize(eq(roh('Air nozzle spraying', 4.0, 5.8), ('hp', 1500), ('lp', 9000)), n) * 1.1
        for _ in range(int(34 * d)):                           # Blasen: kurze, steigende Resonanzen im Schlauch
            f = np.exp(RNG.uniform(np.log(260), np.log(1150))); m = int(RNG.uniform(0.018, 0.05) * SR); u = np.arange(m) / SR
            i = RNG.integers(0, max(1, n - m)); y[i:i + m] += np.sin(2 * np.pi * f * u * (1 + 3.5 * u)) * np.exp(-u * 95) * RNG.uniform(0.08, 0.42)
        return y
    kupp = misch(0.9, (eq(schlag(4, 0.35, 0.58), ('lp', 5200)), 0, 0.85), (wumm(82, 0.3, 0.8, 0.4, 12), 0, 0.45), (schloss(4, 0.16, 0.7), 0.13, 0.9), (eq(schlag(0, 0.2, 0.8), ('lp', 6000)), 0.15, 0.55))
    strom = fluss(1.6); x = misch(1.5, (kupp, 0, 1.0), (huell(strom, (0, 0), (0.05, 1.25), (0.25, 0.9), (0.9, 0.62), (1.15, 0)), 0.27, 0.8))
    M['box_tank_an'] = dict(seconds=schreibe('box_tank_an', pegel(x, -14.5)))
    x = rundschleife(fluss(4.4), 3.6, 0.5)
    M['box_tank'] = dict(seconds=schreibe('box_tank', pegel(x, -21), '3'), loop=True)
    x = misch(1.0, (eq(schlag(5, 0.3, 0.6), ('lp', 5200)), 0, 0.8), (schloss(5, 0.16, 0.75), 0.02, 0.8), (eq(luftstoss(3, 0.32), ('hp', 700)), 0.05, 0.9), (eq(schlag(3, 0.35, 0.62), ('lp', 3600)), 0.30, 0.6), (wumm(78, 0.3, 0.8, 0.4, 13), 0.30, 0.40))
    M['box_tank_ab'] = dict(seconds=schreibe('box_tank_ab', pegel(x, -14)))
    # Reparatur: Haube auf, dann Schleife mit Hammer auf Blech, Ratsche, Klebeband und kurzem Druckluftwerkzeug, Haube zu.
    x = misch(0.9, (schloss(2, 0.16, 0.8), 0, 0.9), (schloss(6, 0.16, 0.7), 0.10, 0.6), (eq(tempo(tuer(1, 0.7), 0.8), ('hp', 120), ('lp', 5000)), 0.24, 0.9 / 0.45))
    M['box_haube_auf'] = dict(seconds=schreibe('box_haube_auf', pegel(x, -17)))
    x = misch(1.0, (eq(tuer(0, 0.6), ('tief', 180, 4)), 0, 1.0 / 0.47), (wumm(64, 0.4, 0.9, 0.5, 14), 0, 0.6), (eq(tuer(1, 0.7), ('hp', 200)), 0.012, 0.8 / 0.45), (schloss(3, 0.12, 0.85), 0.16, 0.5))
    M['box_haube_zu'] = dict(seconds=schreibe('box_haube_zu', pegel(x, -13)))
    def ratsche(n, takt):
        return misch(n / takt + 0.2, *[(eq(schloss(i % 3, 0.045, 1.25 + 0.1 * (i % 2)), ('hp', 900)), i / takt, 0.55 + 0.12 * (i % 3)) for i in range(n)])
    def band(d):                                               # Klebeband abreissen: knisterndes, ansteigendes Rauschen
        n = int(d * SR); s = np.arange(n) / SR; k = eq(RNG.standard_normal(n) * (RNG.random(n) < 0.05), ('hp', 900), ('lp', 9000)); z = eq(k, ('glocke', 1700, 1.2, 8))
        return z / np.abs(z).max() * np.interp(s, [0, 0.03, d * 0.8, d], [0, 0.7, 1, 0])
    def ausklang(k, f, tau): x = eq(schlag(k, 0.42, f), ('hp', 170), ('lp', 6500)); return x * np.exp(-np.arange(len(x)) / SR / tau)
    klopf = lambda k, f: misch(0.6, (ausklang(k, f, 0.075), 0, 1.0), (wumm(140 * f, 0.2, 0.5, 0.4, 15 + k), 0, 0.4))
    niet = blende(eq(roh('TOOLPneu_Riveting gun', 2.36, 2.70, 0.002, 0.06), ('hp', 180)), 0.002, 0.08)
    x = misch(5.2, (klopf(3, 0.78), 0.10, 0.9), (klopf(3, 0.80), 0.42, 0.8), (klopf(2, 0.76), 0.72, 0.95), (ratsche(9, 15), 1.20, 0.55), (band(0.42), 1.98, 0.42), (klopf(6, 0.85), 2.62, 0.7),
              (niet, 2.98, 0.9), (klopf(3, 0.79), 3.55, 0.9), (klopf(2, 0.82), 3.80, 0.7), (ratsche(7, 13), 4.10, 0.5), (band(0.28), 4.78, 0.35))
    M['box_reparatur'] = dict(seconds=schreibe('box_reparatur', pegel(x, -16.5), '3'), loop=True)
    # Zwei Schlaege mit der flachen Hand aufs Dach: das Zeichen "fahr", wenn das Auto nicht aufgebockt war.
    patsch = lambda f, sd: misch(0.3, (wumm(118 * f, 0.25, 0.55, 1.3, sd), 0, 0.75), (eq(rauschen(0.05, 0.2), ('hp', 700), ('lp', 6500)) * np.exp(-np.arange(int(0.05 * SR)) / SR / 0.005), 0, 0.22), (eq(tuer(0, 0.2), ('hp', 160), ('lp', 3500)), 0, 0.7 / 0.47))
    x = misch(0.75, (patsch(1.0, 21), 0, 1.0), (patsch(1.06, 22), 0.21, 0.95))
    M['box_klaps'] = dict(seconds=schreibe('box_klaps', pegel(x, -13)))
    # Rueckmeldung im Boxen-Minigame: richtig = der Schrauber packt kurz zu, falsch = er rutscht ab und faellt auf den Boden (dumpf, nicht schrill)
    p = pneu(0.115, 36, 71); x = eq(misch(0.24, (p / np.abs(p).max(), 0, 1.0), (tempo(hart, 1.0)[:int(0.12 * SR)], 0, 0.5), (schloss(1, 0.1, 0.9), 0.125, 0.45)), ('hp', 140), ('tief', 260, 3), ('lp', 12000))
    M['box_spiel_gut'] = dict(seconds=schreibe('box_spiel_gut', pegel(x, -14.5)))
    x = misch(0.55, (eq(schlag(3, 0.3, 0.5), ('lp', 1700), ('hp', 120)), 0, 0.8), (wumm(92, 0.35, 0.7, 0.4, 72), 0, 0.8), (eq(schlag(5, 0.2, 0.55), ('lp', 1900)), 0.13, 0.42), (wumm(110, 0.25, 0.5, 0.4, 73), 0.13, 0.3))
    M['box_spiel_fehler'] = dict(seconds=schreibe('box_spiel_fehler', pegel(x, -14)))
    return M


# ---- 2. CRASH ----------------------------------------------------------------------------------
# Drei Stufen (leicht: Beruehrung, mittel: Einschlag, schwer: Unfall) mit je drei Fassungen, dazu Glas, Truemmer, ein
# Reifenstapel und das Schleifen an der Leitplanke. Die Aufnahmen bringen Blech und Kunststoff mit, der tiefe Stoss der
# Masse fehlt ihnen (Filmton aus Autowracks) und kommt aus wumm().
def crash():
    M = {}
    def S(name, x, ziel, q='4', **mehr):
        M[name] = dict(seconds=schreibe(name, pegel(x, ziel), q), **mehr)
    def ab(x, tau, von=0.0):                                    # ausklingen lassen statt abschneiden
        t = np.arange(len(x)) / SR; return x * np.where(t < von, 1, np.exp(-(t - von) / tau))
    def st(m, a, b, *f, s=0.4):                                 # Ausschnitt auf Spitze 1, Beginn auf den Schlag gelegt
        x = eq(datei(m)[int(a * SR):int(b * SR)], ('hp', 45), *f); x = blende(x[einsatz(x, s):], 0.0008, 0.06); return x / np.abs(x).max()
    seiten, vier, foley = 'Various side swipes', 'Car Crashes_ four versions', 'Two cars crash foley'
    S('crash_leicht_0', misch(0.75, (ab(st('Huge skid and good crash', 9.655, 10.35, ('lp', 11000)), 0.13, 0.05), 0, 0.8), (wumm(96, 0.4, 0.7, 0.7, 31), 0, 0.55)), -14.5)
    S('crash_leicht_1', misch(0.8, (ab(st(foley, 0.075, 0.80), 0.20, 0.18), 0, 0.9), (wumm(88, 0.4, 0.7, 0.6, 32), 0.01, 0.45)), -14.5)
    S('crash_leicht_2', misch(0.8, (ab(st('sideswiping fender', 1.155, 1.90, ('lp', 9000), ('glocke', 3000, 1, -4)), 0.22, 0.12), 0, 0.8), (wumm(104, 0.4, 0.6, 0.6, 33), 0.0, 0.5)), -14.5)
    S('crash_mittel_0', misch(1.5, (ab(st(seiten, 37.83, 39.0, ('glocke', 260, 0.8, 2), s=0.6), 0.35, 0.35), 0, 0.9), (ab(st('Car crash metal sweetener', 0.47, 1.35), 0.3, 0.2), 0.05, 0.45), (wumm(64, 0.6, 1.0, 0.8, 34), 0, 0.75), (ab(st(foley, 0.45, 1.15), 0.25), 0.45, 0.25)), -12.5)
    S('crash_mittel_1', misch(1.5, (ab(st(seiten, 42.52, 43.7, s=0.6), 0.35, 0.35), 0, 0.9), (ab(st('Huge skid and good crash', 7.33, 8.3, ('lp', 10000)), 0.25, 0.2), 0.03, 0.4), (wumm(70, 0.6, 1.0, 0.8, 35), 0, 0.7), (wumm(92, 0.4, 0.6, 0.6, 36), 0.16, 0.35)), -12.5)
    S('crash_mittel_2', misch(1.5, (ab(st('two phone booths', 6.88, 7.7), 0.25, 0.25), 0, 0.85), (ab(st(vier, 15.55, 16.35), 0.3, 0.3), 0.02, 0.6), (wumm(60, 0.6, 1.0, 0.8, 37), 0, 0.75), (ab(st(foley, 0.2, 1.0), 0.25), 0.55, 0.2)), -12.5)
    truemmer = ab(st('Small metal and glass objects fall', 0.42, 2.75, ('hp', 250)), 0.9, 0.9)
    S('crash_schwer_0', misch(2.6, (ab(st('Heavy short car crash', 0.305, 2.3, ('tief', 160, 2)), 0.55, 0.45), 0, 0.95), (ab(st(seiten, 39.85, 41.2), 0.4, 0.3), 0.03, 0.6), (wumm(47, 0.9, 1.5, 0.9, 38), 0, 0.9), (wumm(58, 0.6, 1.1, 0.7, 39), 0.21, 0.5), (truemmer, 0.35, 0.22)), -10.5)
    S('crash_schwer_1', misch(2.6, (ab(st(vier, 11.86, 14.0), 0.7, 0.8), 0.02, 0.8), (ab(st('Big heavy car crash', 0.79, 2.3), 0.5, 0.4), 0, 0.85), (wumm(50, 0.9, 1.4, 0.9, 40), 0, 0.8), (wumm(64, 0.6, 1.1, 0.7, 41), 0.33, 0.5), (truemmer, 0.6, 0.16)), -10.5)
    S('crash_schwer_2', misch(2.6, (ab(st('Heavy automobile crash', 0.30, 2.6), 0.6, 0.7), 0, 0.85), (st(seiten, 37.83, 38.9, s=0.6), 0, 0.7), (ab(st('Big auto car crash with glass', 0.02, 1.9), 0.5, 0.3), 0.04, 0.4), (wumm(45, 0.9, 1.6, 0.9, 42), 0, 0.9), (wumm(70, 0.6, 1.0, 0.7, 43), 0.27, 0.45)), -10.5)
    # Autoglas zerfaellt in Kruemel: viele kurze Koerner aus den Glas-Aufnahmen, erst dicht, dann einzeln (kein Klirren eines Trinkglases)
    glas = eq(datei('Small _ medium glass breaking'), ('hp', 1300)); h = huellkurve(glas, 3); spitzen = []
    for k in np.argsort(h[::200])[::-1] * 200:
        if all(abs(k - q) > 0.05 * SR for q in spitzen): spitzen.append(int(k))
        if len(spitzen) == 60: break
    for i in range(2):
        r = np.random.default_rng(61 + i); n = int(1.35 * SR); y = np.zeros(n); t = 0.0
        while t < 1.1:
            f = r.uniform(0.75, 1.5); a = spitzen[r.integers(60)] - int(0.0015 * SR); k = tempo(glas[a:a + int(r.uniform(0.012, 0.05) * SR)], f); k = blende(k * np.exp(-np.arange(len(k)) / SR / 0.012), 0.0004, 0.004); m = int(t * SR)
            y[m:m + len(k)] += k[:n - m] / (np.abs(k).max() + 1e-9) * (0.25 + 0.75 * r.random() ** 2) * np.exp(-t / 0.30); t += r.exponential(0.0035 + 0.055 * t)
        scheibe = ab(st('Large pane of glass breaks', 0.0, 1.0, ('hp', 500), s=0.3), 0.07, 0.02)
        S('crash_glas_%d' % i, eq(misch(1.35, (y / np.abs(y).max(), 0, 1.0), (scheibe, 0, 0.5)), ('glocke', 6000, 0.8, -3), ('lp', 14000)), -21)
    S('crash_truemmer_0', truemmer, -20)
    S('crash_truemmer_1', ab(st('Metal objects hitting and fall', 3.02, 5.2, ('hp', 160)), 0.8, 1.1), -20)
    S('crash_reifen', misch(0.9, (ab(st('pile of tires', 7.02, 7.75, ('lp', 460, 4), ('hp', 70)), 0.16, 0.08), 0, 0.6), (wumm(74, 0.6, 0.8, 0.3, 44), 0, 0.95), (wumm(108, 0.4, 0.6, 0.3, 45), 0.09, 0.45)), -14)
    # Schleifen: drei der Schabgeraeusche uebereinander, ohne das Pfeifen, als Schleife
    sch = 'Sliding metal scrapes'; n = int(3.4 * SR); y = np.zeros(n)
    for k, (a, b) in enumerate(((0.75, 1.65), (3.15, 4.2), (6.0, 7.0), (8.75, 9.5), (11.1, 11.95), (13.65, 14.3))):
        x = blende(datei(sch)[int(a * SR):int(b * SR)], 0.12, 0.18)
        for v in (0.0, 1.55): i = int(((k * 0.52 + v) % 2.35) * SR); m = min(len(x), n - i); y[i:i + m] += x[:m] / np.sqrt((x ** 2).mean()) * (0.8 + 0.3 * RNG.random())
    y = eq(y, ('hp', 180), ('glocke', 4600, 1.0, -5), ('tief', 420, 4), ('lp', 9500))
    S('crash_schleifen', rundschleife(y[int(0.4 * SR):], 2.4, 0.5), -19, '3', loop=True)
    return M


# ---- 3. FLUGZEUGE UND HUBSCHRAUBER ---------------------------------------------------------------
# Je Fluggeraet zwei Schleifen aus echten Aufnahmen: "leer" (Leerlauf) und "voll" (Volllast). Die App spielt beide
# gleichzeitig, blendet nach Gas und Last und stellt die Abspielgeschwindigkeit so, dass die Blattfolge zur Drehzahl passt:
# dafuer steht zu jeder Schleife "hz" (Takt der Blaetter bzw. des Motors) in strecke.json.
def takt(x, lo, hi):
    """Grundtakt der Welle (Autokorrelation, tiefpassgefiltert) in Hz und seine Deutlichkeit 0..1"""
    d = signal.decimate(x, 8); fs = SR / 8; d = d - d.mean(); n = len(d); c = np.fft.irfft(np.abs(np.fft.rfft(d, 2 * n)) ** 2)[:n]; c = c / c[0] * n / np.arange(n, 0, -1)
    i0, i1 = int(fs / hi), int(fs / lo); k = i0 + int(np.argmax(c[i0:i1])); a, b, e = c[k - 1], c[k], c[k + 1]; k = k + 0.5 * (a - e) / (a - 2 * b + e + 1e-12)
    return fs / k, float(b)


def glatt(x, fenster=0.35, grenze=8.0):
    """Langsame Pegelschwankungen ausgleichen, der Schlag der Blaetter bleibt."""
    k = np.hanning(int(fenster * SR)); k /= k.sum(); e = np.sqrt(signal.fftconvolve(np.pad(x ** 2, len(k), 'symmetric'), k, 'same')[len(k):-len(k)] + 1e-12)
    g = np.median(e) / e; return x * np.clip(g, 10 ** (-grenze / 20), 10 ** (grenze / 20))


def umlauf(x, dauer, such=0.3, ueber=0.4):
    """Nahtlose Schleife: sucht die Laenge, bei der Anfang und Ende am besten aufeinander passen, und blendet dort ueber."""
    m = int(ueber * SR); t = eq(x, ('hp', 30), ('lp', 900)); best = (-9, 0); a = t[:m] - t[:m].mean()
    von, bis = int((dauer - such) * SR), min(int((dauer + such) * SR), len(x) - m - 1); f = np.fft.rfft(a[::-1], 2 ** 18 if bis - von + 2 * m < 2 ** 18 else 2 ** 19); n = 2 * (len(f) - 1); stueck = t[von:bis + m]
    c = np.fft.irfft(np.fft.rfft(stueck, n) * f, n)[m - 1:m - 1 + bis - von]; q = np.sqrt(np.maximum(1e-12, np.convolve(stueck ** 2, np.ones(m), 'valid')[:len(c)]) * (a ** 2).sum()); r = c / q; k = int(np.argmax(r)); L = von + k; r = max(0.0, float(r[k]))
    w = np.arange(m) / m; nen = np.sqrt(w ** 2 + (1 - w) ** 2 + 2 * r * w * (1 - w)); y = x[:L].copy(); y[:m] = (x[:m] * w + x[L:L + m] * (1 - w)) / nen
    return y, r


def faerben(x, ziel, staerke=0.75, grenze=10.0):
    """Das Oktavspektrum einer Aufnahme sanft auf ein Ziel ziehen (dB je Band bei 40, 80, ... 10240 Hz)."""
    b = 40 * 2.0 ** np.arange(9); f, P = signal.welch(x, SR, nperseg=8192); ist = np.array([10 * np.log10(P[(f >= q / 1.41) & (f < q * 1.41)].sum() + 1e-16) for q in b])
    d = np.array(ziel, float) - ist; d -= np.average(d, weights=10 ** (np.array(ziel) / 20)); d = np.clip(d * staerke, -grenze, grenze)
    n = len(x); F = np.fft.rfftfreq(n, 1 / SR); F[0] = F[1]; g = np.interp(np.log2(F), np.log2(b), signal.convolve(np.pad(d, 1, 'edge'), [0.2, 0.6, 0.2], 'valid')); g = np.where(F < 28, g - 24 * np.log2(28 / np.maximum(F, 1)), g)
    return np.fft.irfft(np.fft.rfft(x) * 10 ** (g / 20), n)


def flug():
    M = {}
    def teil(m, a, b, f=1.0, *e):                                # Ausschnitt, geglaettet, auf Tempo f, Effektivwert 1
        x = glatt(datei(m)[int(a * SR):int(b * SR)]); x = eq(tempo(x, f), *e); return x / np.sqrt((x ** 2).mean())
    def lage(*L):                                                # Lagen gleicher Laenge mischen
        n = min(len(x) for x, _ in L); return sum(x[:n] * g for x, g in L)
    def passend(x, y, hz):                                       # y so verschieben, dass seine Schlaege auf denen von x liegen
        hx, hy = [signal.decimate(eq(np.abs(eq(z, ('lp', 2500))), ('lp', 90)), 40) for z in (x, y)]; n = min(len(hx), len(hy)) - int(1.2 * SR / 40 / hz) - 2; hx = hx[:n] - hx[:n].mean()
        c = [(hx * (hy[k:k + n] - hy[k:k + n].mean())).sum() for k in range(int(SR / 40 / hz) + 1)]; return y[int(np.argmax(c)) * 40:]
    def S(name, x, ziel, dauer, hz, laut_=-17.0, q='3'):
        x = faerben(glatt(x), ziel); y, r = umlauf(x, dauer); d = schreibe(name, pegel(y, laut_), q); t, k = takt(y, hz * 0.9, hz * 1.1) if 20 < hz != 100 else (hz, 0)
        hz = t if k > 0.25 else hz; M[name] = dict(seconds=d, loop=True, hz=round(hz, 2)); print('   Takt %.1f Hz (%.2f), Naht %.2f' % (hz, k, r))
    def blattschlag(hz, dauer, f, seed, n=4):                    # Druckstoss je Blatt: gibt dem Rotor die Brust, die das Band nicht hat. n Blaetter, jedes ein wenig anders
        r = np.random.default_rng(seed); arten = [wumm(f * v, 0.16, 0.45, 0.25, seed + i) for i, v in enumerate((0.98, 1.02, 0.96, 1.04)[:n])]; y = np.zeros(int((dauer + 0.3) * SR)); k = 0
        while k / hz < dauer: a = arten[k % n]; i = int((k / hz + r.normal(0, 0.0006)) * SR) + 200; y[i:i + len(a)] += a * (0.9 + 0.2 * r.random()); k += 1
        return y / np.sqrt((y ** 2).mean())
    prop = (-14, -4, 0, -1, -3, -6, -9, -13, -19); dreh = (-9, -2, 0, -1, -2, -5, -8, -12, -18)
    # Trainer (Modellflugzeug, Zweitakter): die echte Aufnahme, tiefer gelegt, mit dem Rumpfton eines kleinen Vierzylinders darunter
    x = teil('AERORadio', 21.0, 27.0, 0.78, ('glocke', 3758, 5, -9)); h = 152.1 * 0.78   # das Band pfeift um 3,8 kHz
    S('flug_trainer_voll', lage((x, 1.0), (teil('G03-04', 4.0, 13.5, h / 62.1), 1.5)), (-20, -8, 1, 0, -2, -4, -6, -9, -15), 3.0, h)
    S('flug_trainer_leer', lage((teil('G03-04', 4.0, 10.5, 1.12), 1.0), (teil('AERORadio', 21.0, 27.0, 0.45, ('glocke', 2168, 5, -9)), 0.35)), (-16, -5, 0, -1, -3, -5, -8, -11, -17), 3.0, 62.1 * 1.12, -19)
    # Warbird (P-51): Vorbeiflug mit Volllast, der Bass des Propellers aus einer TBF Avenger
    x = teil('G04-06', 4.8, 9.6); S('flug_p51_voll', lage((x, 1.0), (teil('G04-14', 3.0, 9.2, 95.9 / 83.2), 0.9)), (-12, -3, 0, 0, -2, -4, -7, -12, -19), 3.2, 95.9)
    S('flug_p51_leer', lage((teil('G04-25', 32.6, 36.4, 0.68), 1.0), (teil('G04-11', 2.0, 7.0, 0.9), 0.6)), (-8, -2, 0, -1, -3, -6, -10, -14, -21), 3.0, 76.0 * 0.68, -19)
    # Kunstflugzeug (Extra 330): Leichtflugzeug beim Start, das Schnarren der Blattspitzen aus einer Cessna
    h = 152.1 * 0.84; x = teil('G03-02', 12.4, 17.4, 0.84); S('flug_stunt_voll', lage((x, 1.0), (teil('G03-09', 15.0, 32.0, h / 47.4, ('hp', 700)), 1.0)), prop, 3.2, h)
    S('flug_stunt_leer', teil('G03-09', 23.6, 28.6), (-10, -3, 0, -1, -2, -4, -7, -11, -17), 3.2, 47.4, -19)
    # Jet: Singen der Turbine im Leerlauf (gedaempft, sonst pfeift es), Schubstrahl unter Volllast
    pfiff = (('glocke', 2915, 16, -9), ('glocke', 3023, 16, -9)); summen = (('glocke', 2100, 10, -10), ('glocke', 1772, 16, -5), ('glocke', 4183, 12, -6))
    S('flug_jet_voll', lage((teil('G09-07', 15.0, 20.0, 1.0, *pfiff), 1.0), (teil('G10-04', 50.6, 55.4, 1.0, *pfiff), 1.0)), (-6, -1, 0, 0, -1, -2, -4, -7, -13), 3.4, 100)
    S('flug_jet_leer', lage((teil('G08-27a', 30.0, 35.0, 1.0, *summen), 1.0), (teil('G08-26', 52.6, 57.4, 1.0, ('lp', 1500)), 1.2)), (-10, -4, 0, 0, -2, -4, -7, -8, -16), 3.4, 100, -20)
    # Hubschrauber (H135): Vorbeiflug mit vier Blaettern (25,9 Schlaege je Sekunde), darunter der Schlag einer schwebenden Maschine im selben Takt
    x = teil('AEROHeli_Helicopter fly by', 10.6, 15.6); tief = teil('G36-11', 13.0, 18.4, 25.9 / 21.0); S('heli_h135_voll', lage((x, 1.0), (passend(x, tief, 25.9), 1.0), (passend(x, blattschlag(25.9, 5.6, 64, 5), 25.9), 0.55)), dreh, 3.2, 25.9)
    x = teil('G36-06', 53.2, 58.0); S('heli_h135_leer', lage((x, 1.0), (passend(x, blattschlag(16.7, 5.4, 60, 15), 16.7), 0.4)), (-8, -3, 0, -1, -3, -6, -9, -12, -19), 3.2, 16.6, -19)
    # Modellhubschrauber: kleiner Rotor, also dieselben Schlaege rund zweimal so schnell und heller
    x = teil('AEROHeli_Helicopter fly by', 10.4, 16.8, 2.2); y = teil('G36-04', 8.4, 18.0, 57.0 / 22.1); S('heli_rc_voll', lage((x, 1.0), (passend(x, y, 57.0), 0.7), (passend(x, blattschlag(57.0, 3.4, 105, 25, 2), 57.0), 0.8)), (-16, -4, 0, 0, -1, -4, -7, -11, -17), 2.4, 57.0)
    S('heli_rc_leer', teil('G36-06', 50.6, 58.0, 2.2), (-18, -6, 0, -1, -2, -5, -8, -11, -17), 2.4, 16.6 * 2.2, -19)
    # Renndrohne: vier Rotoren mit je drei Blaettern, jeder vom Regler staendig nachgestellt. Keine Aufnahme, daher gerechnet;
    # Schwebungen und Zittern sind auf die Schleifenlaenge periodisch, sie hat keine Naht.
    d = 3.0; n = int(d * SR); s = np.arange(n) / SR; r = np.random.default_rng(77); y = np.zeros((n, 2)); grund = 210.0
    def zitter(fmax, seed):                                       # periodisches, weiches Zufallssignal
        q = np.random.default_rng(seed); F = np.zeros(n // 2 + 1, complex); m = int(fmax * d); F[1:m] = (q.standard_normal(m - 1) + 1j * q.standard_normal(m - 1)) / (1 + (np.arange(1, m) / (0.35 * m)) ** 2); z = np.fft.irfft(F, n); return z / z.std()
    luft = np.fft.irfft(np.fft.rfft(r.standard_normal(n)) / np.maximum(1, np.fft.rfftfreq(n, 1 / SR) / 900) ** 0.6, n); luft /= luft.std()
    for k, (v, seite) in enumerate(((0.965, -0.5), (0.99, 0.35), (1.015, 0.5), (1.045, -0.35))):
        w = 0.010 * zitter(9, 80 + k) + 0.006 * zitter(38, 90 + k); u = round(grund * v * d) / d; ph = 2 * np.pi * (u * s + np.cumsum(u * (w - w.mean())) / SR); a = 1 + 0.16 * zitter(24, 100 + k)
        ton = sum(np.sin(3 * h * ph + r.uniform(0, 6.28)) / h ** 0.85 for h in range(1, 15)) + 0.7 * sum(np.sin(h * ph + r.uniform(0, 6.28)) / h ** 0.6 for h in (1, 2, 4, 5, 7, 8)) + 0.22 * sum(np.sin(7 * h * ph + r.uniform(0, 6.28)) / h for h in (1, 2, 3))
        z = (ton * 0.5 + np.roll(luft, k * 7919) * (0.55 + 0.45 * np.cos(3 * ph)) * 1.4) * a; w = (seite + 1) * np.pi / 4; y += np.stack([z * np.cos(w), z * np.sin(w)], 1)
    y = eq(np.concatenate([y, y]), ('hp', 110), ('glocke', 640, 1.6, -5), ('glocke', 230, 0.8, 4), ('glocke', 3300, 0.9, -3), ('lp', 13500))[n:]; M['drohne'] = dict(seconds=schreibe('drohne', pegel(y, -17), '3'), loop=True, hz=grund * 3)
    return M


# ---- 4. FANFARE, JUBEL, GLOCKE -------------------------------------------------------------------
# Eigene kleine Komposition (B-Dur), gespielt mit den gemeinfreien Orchesterklaengen der VSCO 2 Community Edition:
# drei Trompeten, vier Hoerner, drei Posaunen, Tuba, Pauken, kleine und grosse Trommel, Becken. Platz und Tribuene
# kommen aus einer gerechneten Hallfahne im Freien.
_probe = {}


def vsco(name):
    if name not in _probe:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(ROH.split(',')[0], '..', 'vsco', name), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], stdout=subprocess.PIPE, check=True).stdout
        x = np.frombuffer(r, np.float32).astype(float); _probe[name] = x[einsatz(x, 0.06):]
    return _probe[name]


_ton = {}


def stimmton(instr, art):
    """alle Proben eines Instruments mit gemessener Tonhoehe (Hz)"""
    if (instr, art) not in _ton:
        L = []
        for p in sorted(glob.glob(os.path.join(ROH.split(',')[0], '..', 'vsco', instr + '__' + art + '__*.wav'))):
            n = os.path.basename(p); note = [t for t in n.replace('.wav', '').split('_') if t[:1] in 'ABCDEFG' and t[-1:].isdigit() and len(t) <= 3][0]
            st = {'C': 0, 'Cs': 1, 'D': 2, 'Ds': 3, 'E': 4, 'F': 5, 'Fs': 6, 'G': 7, 'Gs': 8, 'A': 9, 'As': 10, 'B': 11}[note[:-1]]; x = vsco(n); m = x[int(0.06 * SR):int((0.30 if art == 'stac' else 0.9) * SR)]
            f = 440 * 2 ** ((st + 12 * (int(note[-1]) + 2) - 69) / 12); f0, r = takt(m, f * 0.94, f * 1.06)  # die Sammlung zaehlt C3 als eingestrichenes C
            L.append((f0 if r > 0.5 and abs(np.log2(f0 / f)) < 0.045 else f, n))
        _ton[(instr, art)] = L
    return _ton[(instr, art)]


def blaeser(instr, note, dauer, art='sus', stimmen=2, seed=0, schwell=0.0):
    """Ein Ton (MIDI) einer Gruppe: naechste Probe, auf Tonhoehe gebracht, je Spieler leicht versetzt und verstimmt."""
    f = 440 * 2 ** ((note - 69) / 12); r = np.random.default_rng(1000 * note + seed); L = sorted(stimmton(instr, art), key=lambda k: abs(np.log2(k[0] / f))); aus = np.zeros(int((dauer + 0.35) * SR))
    for k in range(stimmen):
        f0, n = L[min(k % 2, len(L) - 1)] if stimmen > 1 and abs(np.log2(L[min(1, len(L) - 1)][0] / f)) < 0.35 else L[0]
        x = tempo(vsco(n)[:int((dauer + 0.5) * SR * 1.6)], f / f0 * 2 ** (r.normal(0, 4) / 1200)); t = np.arange(len(x)) / SR; g = np.where(t < dauer, 1 + schwell * t / dauer, (1 + schwell) * np.exp(-(t - dauer) / 0.055)); x = x * g; i = int(abs(r.normal(0, 0.007)) * SR) if k else 0; m = min(len(x), len(aus) - i); aus[i:i + m] += x[:m] / (np.abs(x[:int(0.4 * SR)]).max() + 1e-9)
    return blende(aus / stimmen ** 0.7, 0.0, 0.05)


def halle(x, zeit=1.5, anteil=0.22, seed=5, vor=0.018):
    """Hallfahne eines offenen Platzes mit Tribuene (stereo), Hoehen klingen schneller aus."""
    n = int(zeit * 1.1 * SR); r = np.random.default_rng(seed); t = np.arange(n) / SR; ir = np.zeros((n, 2))
    for band, z in (([('lp', 700)], 1.0), ([('hp', 700), ('lp', 3000)], 0.75), ([('hp', 3000), ('lp', 9000)], 0.42)):
        ir += eq(r.standard_normal((n, 2)), *band) * np.exp(-6.9 * t / (zeit * z))[:, None]
    ir[:int(0.03 * SR)] *= np.linspace(0, 1, int(0.03 * SR))[:, None]
    for d, g in ((0.021, .5), (0.034, .42), (0.047, .33), (0.071, .28), (0.118, .3), (0.193, .2)): ir[int(d * SR), r.integers(2)] += g * 8
    ir /= np.sqrt((ir ** 2).sum() / 2); y = np.zeros((len(x) + n + int(vor * SR), 2)); y[:len(x)] = x
    return y + anteil * np.stack([np.pad(signal.fftconvolve(np.pad(x[:, k], (int(vor * SR), 0)), ir[:, 1 - k] * 0.3 + ir[:, k] * 0.7), (0, 1))[:len(y)] for k in (0, 1)], 1)


def spiele(noten, schlagzeug, dauer):
    """noten: (t, instr, midi, dauer, gain, seite, art); schlagzeug: (t, datei, gain, seite, laenge, tempo)"""
    L = [(blaeser(i, m, d, a, 3 if i == 'Trumpet' else 2, k, 0.35 if d > 0.9 else 0), t, g * 0.30, s) for k, (t, i, m, d, g, s, a) in enumerate(noten)]
    for t, n, g, s, d, f in schlagzeug:
        x = tempo(vsco(n)[:int((d + 0.3) * SR * f)], f); L.append((blende(x[:int(d * SR)], 0, min(0.3, d * 0.5)) / np.abs(x).max(), t, g * 0.5, s))
    return misch(dauer, *L, kanaele=2)


def fanfare():
    M = {}; T, H, P, U = 'Trumpet', 'FHorn', 'TenorTrombone', 'Tuba'; q = 0.46; N = []
    def satz(t, d, tr, ho, po, tu, g=1.0, art='sus'):            # ein Akkord des ganzen Blechs
        for k, m in enumerate(tr): N.append((t, T, m, d, g * (1.0 if k == 0 else 0.62), -0.35 + 0.3 * k, art))
        for k, m in enumerate(ho): N.append((t, H, m, d, g * 0.62, -0.6 + 0.12 * k, 'sus' if art == 'sus' else 'stac'))
        for k, m in enumerate(po): N.append((t, P, m, d, g * 0.62, 0.45 + 0.15 * k, art))
        for m in tu: N.append((t, U, m, d, g * 0.72, 0.65, art))
    pauke = {'B': ('2_Hit_v4', 0.955), 'F': ('4_Hit_v4', 1.033), 'G': ('1_Hit_v3', 1.092), 'Es': ('4_Hit_v4', 0.920)}  # auf Tonhoehe gestimmt
    pk = lambda t, n, g: (t, 'Timpani__Timpani%s_rr1_Sum.wav' % pauke[n][0], g, -0.15, 1.3, pauke[n][1])
    # Sieg: Auftakt in Triolen, vier steigende Takte, gehaltener Schluss mit Triolen-Nachruf
    for k in range(3): N.append((k * q / 3, T, 65, 0.12, 0.75 + 0.1 * k, -0.2, 'stac')); N.append((k * q / 3, T, 62, 0.12, 0.5, 0.0, 'stac')); N.append((k * q / 3, H, 58, 0.12, 0.45, -0.5, 'stac'))
    satz(q, q * 1.45, (70, 65, 62), (58, 62, 65), (46, 53, 58), (34,))
    satz(q * 2.5, q * 0.42, (72, 65, 60), (57, 60, 65), (45, 53, 57), (41,), 0.9, 'stac')
    satz(q * 3, q * 0.92, (74, 70, 67), (55, 58, 62), (43, 50, 58), (31,))
    satz(q * 4, q * 0.44, (75, 70, 67), (55, 58, 63), (51, 55, 58), (39,), 0.95, 'stac'); satz(q * 4.5, q * 0.44, (77, 70, 67), (58, 63, 67), (51, 55, 58), (39,), 0.95, 'stac')
    satz(q * 5, q * 0.44, (79, 72, 69), (57, 60, 65), (53, 57, 60), (41,), 1.0, 'stac'); satz(q * 5.5, q * 0.44, (81, 77, 72), (60, 65, 69), (53, 57, 60), (41,), 1.0, 'stac')
    satz(q * 6, q * 2.35, (82, 77, 74), (58, 62, 65, 70), (46, 53, 58), (34, 46), 1.08)
    for k in range(3): satz(q * (7 + k / 3), 0.11, (74, 70), (65,), (58,), (), 0.55, 'stac')
    S = [pk(q, 'B', 0.8), pk(q * 2.5, 'F', 0.55), pk(q * 3, 'G', 0.75), pk(q * 4, 'Es', 0.7), pk(q * 5, 'F', 0.75), pk(q * 5.5, 'F', 0.7), pk(q * 6, 'B', 1.0), pk(q * 8, 'B', 0.8),
         (q, 'cymbal-crash1_ff_rr1.wav', 0.42, 0.25, 1.6, 1.0), (q * 6, 'cymbal-crash1_ff_rr2.wav', 0.55, 0.25, 2.6, 1.0), (q * 6, 'BDrumNewhit_v7_rr1_Sum.wav', 0.8, 0, 1.2, 1.0), (q, 'BDrumNewhit_v6_rr1_Sum.wav', 0.6, 0, 1.0, 1.0)]
    for t, d, g in ((0.0, q * 0.95, 0.30), (q * 5, q * 0.98, 0.36)): S.append((t, 'Snare2-rollSN_v5_rr1_Sum.wav', g, 0.1, d, 1.0))
    for t in (1, 2.5, 3, 4, 4.5, 5, 6): S.append((q * t, 'Snare2-HitSN_v9_rr1_Sum.wav', 0.34, 0.1, 0.5, 1.0))
    x = halle(spiele(N, S, 4.3)); M['fanfare_sieg'] = dict(seconds=schreibe('fanfare_sieg', pegel(blende(eq(x, ('hp', 40), ('tief', 120, 1.5), ('hoch', 7000, 1.5))[:int(5.3 * SR)], 0, 0.8), -11), '4'), musik=round(q * 8.4, 2))
    # Zieleinlauf ohne Sieg: drei Akkorde
    N.clear(); q = 0.40
    satz(0, q * 0.8, (75, 70, 67), (55, 58, 63), (51, 58, 63), (39,), 0.9, 'stac'); satz(q, q * 0.8, (77, 72, 69), (57, 60, 65), (53, 60, 65), (41,), 0.95, 'stac'); satz(q * 2, q * 4.0, (74, 70, 65), (58, 62, 65), (46, 53, 58), (34, 46), 1.0)
    S = [pk(0, 'Es', 0.6), pk(q, 'F', 0.65), pk(q * 2, 'B', 0.9), (q * 2, 'cymbal-crash1_ff_rr1.wav', 0.42, 0.25, 2.0, 1.0), (q * 2, 'BDrumNewhit_v6_rr1_Sum.wav', 0.7, 0, 1.0, 1.0)] + [(q * t, 'Snare2-HitSN_v7_rr1_Sum.wav', 0.3, 0.1, 0.5, 1.0) for t in (0, 1, 2)]
    x = halle(spiele(N, S, 2.7)); M['fanfare_ziel'] = dict(seconds=schreibe('fanfare_ziel', pegel(blende(eq(x, ('hp', 40), ('tief', 120, 1.5), ('hoch', 7000, 1.5))[:int(3.6 * SR)], 0, 0.7), -12), '4'), musik=round(q * 6, 2))
    # Jubel der Tribuene: zwei Aufnahmen links und rechts versetzt
    def menge(m, a, d): return glatt(eq(datei(m)[int(a * SR):int((a + d) * SR)], ('hp', 140), ('glocke', 2850, 1.1, -7), ('lp', 12000)), 0.8, 5)   # 2,9 kHz: die Pfiffe auf zwei Fingern
    a, b, c = [z / np.sqrt((z ** 2).mean()) for z in (menge('Outdoor crowd reactions', 14.2, 6.6), menge('G29-38', 6.0, 6.6), menge('Outdoor crowd reactions', 41.6, 6.6))]; n = min(len(a), len(b), len(c))
    x = np.stack([a[:n] + 0.55 * b[:n] + 0.3 * c[:n], 0.3 * a[:n] + 0.55 * np.roll(b[:n], 9000) + c[:n]], 1); x = huell(x, (0, 0), (0.35, 0.7), (1.0, 1), (3.6, 0.8), (6.4, 0))
    M['jubel'] = dict(seconds=schreibe('jubel', pegel(x, -17), '3'))
    return M


def glocke():
    """Letzte Runde: eine von Hand gelaeutete Messingglocke, gerechnet aus ihren Eigentoenen (je zwei dicht beieinander, daher das Schweben)."""
    M = {}; r = np.random.default_rng(9); n = int(4.2 * SR); y = np.zeros(n); f = 640.0
    eigen = ((0.502, .30, 1.9), (1.0, .85, 1.35), (1.19, .55, .95), (1.505, .30, .70), (2.0, 1.0, .85), (2.51, .45, .42), (2.66, .36, .36), (3.01, .5, .34), (4.02, .42, .22), (5.1, .3, .14), (6.2, .22, .10), (7.6, .16, .07), (9.3, .10, .045))
    for k in range(8):
        t0 = int((0.02 + 0.245 * k + r.normal(0, 0.008)) * SR); staerke = (1.0 if k % 2 == 0 else 0.72) * (0.92 + 0.16 * r.random()); m = n - t0; s = np.arange(m) / SR; z = np.zeros(m)
        for v, g, tau in eigen:
            for w in (-1, 1): z += g * 0.5 * np.sin(2 * np.pi * f * v * (1 + w * 0.0009) * s + r.uniform(0, 6.28)) * np.exp(-s / tau) * (0.8 + 0.4 * r.random())
        i = int(0.004 * SR); z[:i] += r.standard_normal(i) * np.exp(-np.arange(i) / (0.25 * i)) * 1.2; y[t0:] += z * staerke
    y = eq(y, ('hp', 220), ('hoch', 6000, -3)); x = halle(np.stack([y, y], 1) / np.abs(y).max(), 1.2, 0.16, 8)
    M['glocke_letzte'] = dict(seconds=schreibe('glocke_letzte', pegel(blende(x[:int(3.6 * SR)], 0, 1.0), -14), '3'))
    return M


TEILE = {'box': box, 'crash': crash, 'flug': flug, 'fanfare': fanfare, 'glocke': glocke}


def bauen(teile, hilfe):
    global ROH, WAV
    a = sys.argv[1:]
    if '--wav' in a:
        i = a.index('--wav'); WAV = a[i + 1]; os.makedirs(WAV, exist_ok=True); del a[i:i + 2]
    if not a:
        raise SystemExit(hilfe)
    ROH = a[0]
    p = os.path.join(ZIEL, 'strecke.json')
    alles = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
    for t in (a[1:] or list(teile)):
        alles[t] = {k: dict(v, file=k + '.ogg') for k, v in teile[t]().items()}
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(alles, f, indent=1, sort_keys=True); f.write('\n')


if __name__ == '__main__':
    bauen(TEILE, __doc__)
