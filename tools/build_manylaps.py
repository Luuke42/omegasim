#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ManyLaps-Ausgabe bauen: manylaps/index.html aus denselben src/ wie OmegaSim.

    python tools/build_manylaps.py

Was anders ist als in tools/build.py (OmegaSim selbst bleibt unberuehrt, index.html wird nicht angefasst):
- Titel "ManyLaps", kein Manifest (keine Installation als OmegaSim-App), kein GoatCounter (keine Analytik);
- eine Content-Security-Policy (Verbindungen nur zur eigenen Adresse) und editions/manylaps/vor.js als erstes Skript:
  setzt window.OMEGA_EDITION = 'manylaps', sperrt Senden, eigener Speicher (manylaps:...), kein Service Worker;
- editions/manylaps/98y-*.js (Lernteil: Rechnen, Bilder, Inhalte, Seiten) und 98z-manylaps.js (Studien) kommen in den
  gemeinsamen Gueltigkeitsbereich, direkt vor 99-index.tail.html.
Die Dateien, die die Ausgabe laedt, kopiert tools/manylaps_export.py in den manylaps-Ordner.
"""
import io
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import build  # noqa: E402

AUSGABE = os.path.join(REPO, 'editions', 'manylaps')
ZIEL = os.path.join(REPO, 'manylaps', 'index.html')
CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; "
       "worker-src 'self' blob:; frame-src 'none'; form-action 'none'; base-uri 'self'")


def lesen(p):
    with io.open(p, encoding='utf-8', newline='') as f:
        return f.read()


def ersetze_einmal(s, alt, neu, was):
    n = s.count(alt)
    if n != 1:
        raise SystemExit('FEHLER: %s %d-mal gefunden (erwartet 1)' % (was, n))
    return s.replace(alt, neu)


def bauen():
    teile = build.pieces()
    namen = [os.path.basename(p) for p in teile]
    if namen[0] != '00-index.head.html' or namen[-1] != '99-index.tail.html':
        raise SystemExit('FEHLER: unerwartete Reihenfolge in src/ (%s ... %s)' % (namen[0], namen[-1]))
    kopf = lesen(teile[0])
    # v1.8.188 BESTELLT: OmegaSim-Titelbild, Kopfzeile, Hauptinhalt und Frage-Dialog (#k-frage) in ManyLaps schon vor
    # dem ersten Zeichnen von <body> ausblenden, damit weder beim Start noch beim Fahrtwechsel jemals ein OmegaSim-Bild aufblitzt.
    vor_css = ('<style id="ml-vor-css">'
               'html,body{background:#0d1117!important}'
               '#k-bg,header#k-kopf,.k-titel,#tab-home,#k-frage,#k-pause,#home-patchnotes,#home-patchnotes-ueber,#app-update,#lang-toggle,#setting-sprache{display:none!important}'
               'body:not(.vf-an)>main{display:none!important}'
               '</style>\n')
    kopf = ersetze_einmal(kopf, '<title>OmegaSim</title>',
                          '<title>ManyLaps</title>\n<meta http-equiv="Content-Security-Policy" content="' + CSP + '">\n'
                          + vor_css + '<script>\n' + lesen(os.path.join(AUSGABE, 'vor.js')) + '</script>', 'Titel')
    kopf = ersetze_einmal(kopf, '<link rel="manifest" href="manifest.webmanifest">', '', 'Manifest')
    # GoatCounter: das ganze Skript-Element (zwei Zeilen) entfernen.
    kopf, n = re.subn(r'<script data-goatcounter="[^"]*"\s+async src="https://gc\.zgo\.at/count\.js"></script>', '', kopf)
    if n != 1:
        raise SystemExit('FEHLER: GoatCounter-Element %d-mal gefunden' % n)
    # Ladebild von ManyLaps gleich nach <body>: sichtbar, waehrend das grosse Skript laedt (98z blendet es aus).
    kopf = ersetze_einmal(kopf, '<body>', '<body>\n' + lesen(os.path.join(AUSGABE, 'lade.html')), 'body')
    mitte = ''.join(lesen(p) for p in teile[1:-1])
    # Lernteil (98y-1 bis 98y-4) und Studien (98z), der Reihe nach.
    studie = ''.join(lesen(os.path.join(AUSGABE, n)) for n in sorted(os.listdir(AUSGABE)) if re.match(r'98[yz]-.*\.js$', n))
    html = kopf + mitte + studie + lesen(teile[-1])
    if '<script data-goatcounter' in html:
        raise SystemExit('FEHLER: GoatCounter steht noch drin')
    # Dieselbe Klammerpruefung wie im OmegaSim-Bau (eine Klammer zu viel bricht die ganze IIFE ab).
    js_teile = re.findall(r'<script>(.*?)</script>', html, re.S)
    ok_kl, meld_kl = build.check_klammern(chr(10).join(js_teile), 'manylaps/index.html')
    if not ok_kl:
        raise SystemExit('FEHLER Klammern: %s' % meld_kl)
    os.makedirs(os.path.dirname(ZIEL), exist_ok=True)
    with io.open(ZIEL, 'w', encoding='utf-8', newline='') as f:
        f.write(html)
    print('manylaps/index.html gebaut (%d KB)' % (len(html.encode('utf-8')) // 1024))


if __name__ == '__main__':
    bauen()
