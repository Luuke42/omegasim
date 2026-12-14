#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Welche Dateien laedt die ManyLaps-Ausgabe? Schreibt editions/manylaps/dateien.txt.

    python tools/build_manylaps.py
    python tools/manylaps_dateien.py

Nicht raten (MANYLAPS.md 2.3): die Ausgabe einmal ganz durchlaufen lassen (Chromium ohne Kopf, Playwright) -
Einwilligung, Angaben, Farbe, Uebungsfahrt, gewertete Fahrt (Runden ueber VF.rundeHook), Rueckmeldung - und jede
Anfrage an die eigene Adresse mitschreiben. Dazu kommen die Lizenztexte der Ordner, aus denen etwas geladen wird. audio/ steht nicht in der Liste:
das schreibt tools/manylaps_export.py nach editions/manylaps/klang.json (nur Klaenge des Autos).
tools/manylaps_export.py kopiert genau diese Liste.
"""
import os
import subprocess
import sys
import time
from urllib.parse import urlparse, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
LISTE = os.path.join(REPO, 'editions', 'manylaps', 'dateien.txt')
PORT = 9131


def main():
    from playwright.sync_api import sync_playwright
    html = open(os.path.join(REPO, 'manylaps', 'index.html'), encoding='utf-8').read()
    alt = 'function stAdd(name, fn) { ST_TESTS.push({ name, fn }); }'
    if html.count(alt) != 1:
        raise SystemExit('FEHLER: Einhaengepunkt fuer den Testzugriff nicht gefunden')
    html = html.replace(alt, alt + ' window.__x = { vf: () => VF };')
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', REPO],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    pfade = set()
    try:
        time.sleep(1)
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            # v1.8.136: ManyLaps ist nur Englisch (BESTELLT), also nur ein Durchlauf; de/es-Ansagen werden nicht mehr geladen.
            for sprache in ('en',):
                durchlauf(br, html, sprache, pfade)
            br.close()
    finally:
        srv.terminate()
    ausgeben(pfade)


def durchlauf(br, html, sprache, pfade):
    # Je Sprache ein Durchlauf: die Ansagen (Rundenzeiten, Zahlen) liegen je Sprache in audio/.
    p = br.new_context(viewport={'width': 1000, 'height': 640}, locale={'de': 'de-DE', 'en': 'en-US', 'es': 'es-ES'}[sprache]).new_page()

    def merken(r):
        u = urlparse(r.url)
        if u.netloc == 'localhost:%d' % PORT and u.path not in ('/ml.html',):
            pfade.add(unquote(u.path.lstrip('/')))
    p.on('request', merken)
    p.route('**/ml.html', lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=html))
    p.goto('http://localhost:%d/ml.html' % PORT, wait_until='load')
    time.sleep(3)

    def fahrt(runden):
        for _ in range(80):
            time.sleep(0.5)
            if p.evaluate('() => { const V = window.__x.vf(); return !!V.aktiv && !V.laedt && !!V.pts; }'):
                break
        time.sleep(3)   # Motorklang, Rattern, Reifen: was waehrend der Fahrt nachlaedt
        p.keyboard.down('ArrowUp'); time.sleep(2); p.keyboard.up('ArrowUp')
        for k in range(runden):
            p.evaluate('(n) => window.__x.vf().rundeHook(70000 + n, n)', k + 1)
        time.sleep(3)
    p.check('#ml-18'); p.check('#ml-ok')
    p.fill('#ml-alter', '30'); p.select_option('#ml-geschlecht', 'k'); p.click('#ml-weiter')
    p.click('[data-ml="start"][data-studie="btae"]')
    p.click('[data-ml-auto="archerr9"]'); p.click('[data-ml="weiter"]')
    p.click('[data-ml="uebung"]'); fahrt(1)
    p.evaluate("() => { const r = document.getElementById('ml-regler'); r.value = 50; r.dispatchEvent(new Event('input', { bubbles: true })); }")
    p.click('#ml-weiter'); p.click('[data-ml="messung"]'); fahrt(3)
    p.evaluate("() => { const r = document.getElementById('ml-regler'); r.value = 50; r.dispatchEvent(new Event('input', { bubbles: true })); }")
    p.click('#ml-weiter'); p.click('[data-ml="portal"]')
    time.sleep(1)
    p.context.close()


def ausgeben(pfade):
    # audio/ schreibt tools/manylaps_export.py selbst (nur Klaenge des Autos, editions/manylaps/klang.json).
    pfade = {x for x in pfade if not x.startswith('audio/')}
    fehlt = [x for x in sorted(pfade) if not os.path.isfile(os.path.join(REPO, x))]
    dateien = [x for x in sorted(pfade) if os.path.isfile(os.path.join(REPO, x))]
    # Lizenztexte der Ordner, aus denen geladen wird (LIZENZ.txt, LICENSE*, README mit Quellenangabe).
    ordner = sorted({os.path.dirname(x) for x in dateien})
    for o in ordner:
        for n in os.listdir(os.path.join(REPO, o) if o else REPO):
            if n.upper().startswith(('LIZENZ', 'LICENSE', 'LICENCE', 'CREDITS', 'QUELLEN')):
                rel = (o + '/' + n) if o else n
                if rel not in dateien and os.path.isfile(os.path.join(REPO, rel)):
                    dateien.append(rel)
    if 'LICENSE' not in dateien and os.path.isfile(os.path.join(REPO, 'LICENSE')):
        dateien.append('LICENSE')
    dateien.sort()
    with open(LISTE, 'w', encoding='utf-8', newline='\n') as f:
        f.write('# Von tools/manylaps_dateien.py geschrieben: was manylaps/index.html laedt, plus Lizenztexte.\n')
        for x in dateien:
            f.write(x + '\n')
    groesse = sum(os.path.getsize(os.path.join(REPO, x)) for x in dateien)
    print('%d Dateien, %.1f MB -> %s' % (len(dateien), groesse / 1e6, os.path.relpath(LISTE, REPO)))
    if fehlt:
        print('angefragt, aber nicht vorhanden (404, wird nicht kopiert):')
        for x in fehlt:
            print('  ' + x)


if __name__ == '__main__':
    main()
