# -*- coding: utf-8 -*-
"""Auspuffantworten fuer den live gerechneten Motorklang nach src/80f1-auspuff-ir.js schreiben.

  python tools/auspuff_ir.py <ordner>            alle in QUELLEN genannten WAV-Dateien neu packen
  python tools/auspuff_ir.py <datei.wav> <name>  EINE weitere Antwort dazulegen (Mono/Stereo, 16 Bit, gern 44,1 kHz)

Eine Auspuffantwort (Impulsantwort) ist der Klang, den ein einzelner kurzer Druckstoss hinter dem Auspuff hat. Der Name ist
danach im Datenblatt eines Motors (src/80f2-motorenkatalog.js) unter `auspuff` waehlbar.
Quelle der mitgelieferten Dateien: ange-yaghi/engine-sim, es/sound-library, MIT-Lizenz (siehe audio/CREDITS.md).
"""
import base64, json, os, re, sys, wave
import numpy as np

HIER = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ZIEL = os.path.join(HIER, 'src', '80f1-auspuff-ir.js')
RATE = 44100
QUELLEN = {'offen': 'new/minimal_muffling_01.wav', 'renn': 'archive/test_engine_16_eq_adjusted_16.wav', 'sport': 'archive/test_engine_14_eq_adjusted_16.wav',
           'kernig': 'archive/test_engine_15_eq_adjusted_16.wav', 'dumpf': 'new/minimal_muffling_02.wav', 'serie': 'new/mild_exhaust.wav', 'weich': 'smooth/smooth_39.wav'}
KOPF = """  // ==== AUSPUFFANTWORTEN (v2.0.x) - von tools/auspuff_ir.py geschrieben, nicht von Hand aendern ====
  // Wie ein einzelner Druckstoss hinter verschiedenen Auspuffanlagen klingt: 16 Bit, mono, %d Hz, base64.
  // Aus ange-yaghi/engine-sim (es/sound-library), Copyright (c) 2022 AngeTheGreat (Ange Yaghi), MIT-Lizenz.
  const AUSPUFF_IR_RATE = %d;
  const AUSPUFF_IR = {
""" % (RATE, RATE)


def lies(pfad):
    with wave.open(pfad, 'rb') as w:
        assert w.getsampwidth() == 2, 'bitte 16 Bit'
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).mean(1); r = w.getframerate()
    if r != RATE: x = np.interp(np.arange(int(len(x) * RATE / r)) * r / RATE, np.arange(len(x)), x)
    e = np.cumsum(x[::-1] ** 2)[::-1]; n = min(9000, int(np.argmax(e < e[0] * 10 ** -4.2)) or len(x)); x = x[:n].copy()   # bis -42 dB Restenergie
    vor = max(0, int(np.argmax(abs(x) > 0.05 * abs(x).max())) - 24); x = x[vor:]                                          # Stille davor weg: weniger Verzug
    k = min(400, len(x) // 4); x[-k:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(k) / k); return np.round(x / abs(x).max() * 32000).astype('<i2')


def main():
    alt = {}
    if os.path.exists(ZIEL): alt = dict(re.findall(r"^    (\w+): '([^']+)'", open(ZIEL, encoding='utf-8').read(), re.M))
    if len(sys.argv) == 3: alt[re.sub(r'\W', '', sys.argv[2])] = base64.b64encode(lies(sys.argv[1]).tobytes()).decode()
    else:
        for name, pfad in QUELLEN.items(): alt[name] = base64.b64encode(lies(os.path.join(sys.argv[1], pfad)).tobytes()).decode()
    with open(ZIEL, 'w', encoding='utf-8', newline='\n') as f: f.write(KOPF + ''.join("    %s: '%s',\n" % kv for kv in alt.items()) + '  };\n')
    print(', '.join('%s %d' % (k, len(v) * 3 // 8) for k, v in alt.items()), '->', os.path.getsize(ZIEL) // 1024, 'KB')


main()
