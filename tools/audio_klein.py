#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Klaenge der App verkleinern: audio/*.ogg mit niedrigerer Vorbis-Qualitaet neu kodieren.

v1.8.78 BESTELLT: "the new app is over 100mb big ... Can you not simplify it? Should be less than 50 mb ideally".
Die 1111 Dateien lagen schon bei 22 050 Hz mono, etwa 40 kbit/s (zusammen 18 MB). Neu kodiert mit libvorbis
Qualitaet 0 (etwa 28 kbit/s) bei DERSELBEN Abtastrate: die Motorschleifen (audio/loops.json, "seconds") werden als
ganzer Puffer geschleift (80-sound.js, kein loopStart/loopEnd), sie behalten so genau ihre Sampleanzahl. Eine andere
Abtastrate haette am Schleifenende einen Knacks durch den Resampler gegeben.

Was neu kodiert wird:
- Sprachansagen (Dateien aus den SPRACHE-Listen). Ihre Laenge darf sich um bis zu 1 % oder 600 Samples (27 ms) aendern
  (Vorbis-Rahmen am Anfang/Ende), bei Sprache hoert man das nicht.
- Motorschleifen (audio/loops.json). Sampleanzahl (ffmpeg) muss gleich bleiben, und der Schritt an der Schleifennaht
  (letztes -> erstes Sample) darf nicht groesser sein als der groessere von: alter Nahtschritt, 99. Perzentil der
  Schritte innerhalb der Datei. Dazu schreibt das Werkzeug je Schleife "samples" (genaue Laenge bei "rate" Hz) in
  loops.json: Chrome dekodiert sampleidentisch zu ffmpeg, haengt aber den ganzen letzten Vorbis-Block an (100-450 Samples,
  das war schon VOR v1.8.78 so und gab je Schleifendurchlauf ein Stueck Muell an der Naht). 80-sound.js kuerzt den
  Puffer jetzt auf "samples" (tonSchleifeKuerzen), damit spielt jede Schleife genau so wie ffmpeg sie dekodiert.
- Geraeusche aus fx.json und ambience.json (Bremse, Reifen, Gras, Boxen, Publikum) bleiben unberuehrt: sie werden
  ohne Kuerzung geschleift.
Jede Datei muss mindestens 15 % kleiner werden, sonst bleibt das Original.

Aufruf: python tools/audio_klein.py [--probe]   (braucht ffmpeg im PATH)
"""
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import json
import re

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUDIO = os.path.join(REPO, 'audio')
PROBE = '--probe' in sys.argv
# Sprachansagen: werden einmal abgespielt, nie geschleift
SPRACHE = ('meisterschaft.json', 'rennereignisse.json', 'rennintro.json', 'rennstand-erweitert.json', 'tutorial.json',
           'voice.json', 'zahlen.json', 'zufallsevents.json')


def sprachdateien():
    out = set()
    for n in SPRACHE:
        p = os.path.join(AUDIO, n)
        if os.path.isfile(p):
            out.update(re.findall(r'[A-Za-z0-9_.-]+\.ogg', open(p, encoding='utf-8').read()))
    return out


SPRACH = sprachdateien()
LOOPS_JSON = os.path.join(AUDIO, 'loops.json')
SCHLEIFEN = {x['file'] for e in json.load(open(LOOPS_JSON, encoding='utf-8')).values() for x in e.get('loops', {}).values()}


def naht_ok(a, b):
    """Schritt an der Naht der neuen Datei b nicht groesser als alter Nahtschritt oder 99. Perzentil der Schritte."""
    alt = abs(float(a[-1]) - float(a[0]))
    neu = abs(float(b[-1]) - float(b[0]))
    p99 = float(np.percentile(np.abs(np.diff(b)), 99))
    return neu <= max(alt, p99) + 1e-4, alt, neu, p99


def pcm(pfad):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', pfad, '-f', 'f32le', '-acodec', 'pcm_f32le', '-'],
                       capture_output=True, timeout=120)
    return np.frombuffer(r.stdout, dtype=np.float32)


def eine(n):
    p = os.path.join(AUDIO, n)
    g = os.path.getsize(p)
    a = pcm(p)
    fd, tmp = tempfile.mkstemp(suffix='.ogg')
    os.close(fd)
    try:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-map_metadata', '-1', '-c:a', 'libvorbis', '-q:a', '0', tmp],
                       check=True, timeout=120)
        g2 = os.path.getsize(tmp)
        b = pcm(tmp)
        if not len(a) or (len(a) != len(b) and not (n in SPRACH and abs(len(a) - len(b)) <= max(0.01 * len(a), 600))):
            return n, g, g, 'Laenge %d -> %d, bleibt' % (len(a), len(b))
        if n in SCHLEIFEN:
            ok, alt, neu, p99 = naht_ok(a, b)
            if not ok:
                return n, g, g, 'Naht %.3f -> %.3f (99. Perzentil %.3f), bleibt' % (alt, neu, p99)
            # Gleichanteil: der Selbsttest "Tonschleifen heil" verlangt hoechstens 0,01 (sonst knackt das Einsetzen).
            # Vorbis q0 hebt ihn bei bassigen Schleifen an (amggt3_low 0,0008 -> 0,0096, sd_toro_low2 0,0082 -> 0,0108);
            # steigt er um mehr als 0,002, bleibt die alte Datei.
            dc_a, dc_b = abs(float(np.mean(a))), abs(float(np.mean(b)))
            if dc_b > dc_a + 0.002:
                return n, g, g, 'Gleichanteil %.4f -> %.4f, bleibt' % (dc_a, dc_b)
        if g2 > g * 0.85:
            return n, g, g, ''
        if not PROBE:
            os.replace(tmp, p)
        return n, g, g2, ''
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def samples_eintragen():
    """Genaue Laenge jeder Schleife (wie ffmpeg dekodiert) in loops.json: "samples" bei "rate" Hz."""
    L = json.load(open(LOOPS_JSON, encoding='utf-8'))
    def laenge(x):
        r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0',
                            os.path.join(AUDIO, x['file'])], capture_output=True, text=True, timeout=60)
        return x, len(pcm(os.path.join(AUDIO, x['file']))), int(r.stdout.strip())
    xs = [x for e in L.values() for x in e.get('loops', {}).values()]
    with ThreadPoolExecutor(8) as ex:
        for x, n, rate in ex.map(laenge, xs):
            x['samples'], x['rate'] = n, rate
    with open(LOOPS_JSON, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(L, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('loops.json: samples/rate fuer %d Schleifen' % len(xs))


def main():
    namen = sorted(n for n in os.listdir(AUDIO) if n.endswith('.ogg') and (n in SPRACH or n in SCHLEIFEN))
    with ThreadPoolExecutor(8) as ex:
        erg = list(ex.map(eine, namen))
    for n, g, g2, msg in erg:
        if msg:
            print('  %s: %s' % (n, msg))
    print('audio: %d Dateien, %.1f MB -> %.1f MB%s' % (len(erg), sum(e[1] for e in erg) / 1e6, sum(e[2] for e in erg) / 1e6,
                                                      ' (nur gezaehlt)' if PROBE else ''))
    if not PROBE:
        samples_eintragen()
    return 0


if __name__ == '__main__':
    sys.exit(main())
