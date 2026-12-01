#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Druckbare AR-Marker 0..3 (ArUco ARUCO_MIP_36h12) fuer die Marker-AR mit mehreren Markern (v1.7.15, Paket 6).

Liest die Codes aus lib/js-aruco2/aruco.js (36 Bit, zeilenweise, hoechstes Bit zuerst, 1 = weiss) und zeichnet je
Marker ein A4-Blatt wie ar-marker-a4.svg (schwarzes Quadrat 160 mm, 8x8 Zellen mit schwarzem Rand). Prueft, dass
Marker 0 genau die weissen Zellen von ar-marker-a4.svg ergibt. Schreibt ar-marker-1-a4.svg .. ar-marker-3-a4.svg und
ar-marker-satz.html (alle vier Blaetter, je eine Seite, mit Anleitung).
Aufruf (aus dem Repo): python tools/ar_marker_satz.py
"""
import os
import re

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ZELLE = 20.05


def codes():
    s = open(os.path.join(REPO, 'lib', 'js-aruco2', 'aruco.js'), encoding='utf-8').read()
    i = s.index('ARUCO_MIP_36h12: {')
    liste = s[s.index('codeList: [', i) + len('codeList: ['):s.index(']', s.index('codeList: [', i))]
    return [int(x, 16) for x in liste.split(',')]


def weisse_zellen(code):
    bits = format(code, '036b')
    return [(r, c) for r in range(6) for c in range(6) if bits[r * 6 + c] == '1']


def rechtecke(code):
    return ''.join('<rect x="%g" y="%g" width="20.05" height="20.05" fill="#fff"/>\n' % (45 + 20 * c, 80 + 20 * r) for r, c in weisse_zellen(code))


def blatt(nr, code):
    zusatz = ('Start/Ziel. Die Strecke geht nach oben auf dem Blatt los.' if nr == 0
              else 'Mittig auf die Strecke legen, Oberkante in Fahrtrichtung (Ort: Marker-Plan in der App).')
    zusatz_en = ('Start/finish. The track starts towards the top of the sheet.' if nr == 0
                 else 'Place it centred on the track, top edge in driving direction (position: marker plan in the app).')
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">\n'
            '<!-- OmegaSim Marker-AR (v1.7.15): ArUco ARUCO_MIP_36h12, Nummer %d. Erzeugt von tools/ar_marker_satz.py. -->\n'
            '<rect width="210" height="297" fill="#fff"/>\n'
            '<text x="105" y="18" font-family="Arial, sans-serif" font-size="7" text-anchor="middle">OmegaSim AR-Marker %d</text>\n'
            '<text x="105" y="28" font-family="Arial, sans-serif" font-size="4.2" text-anchor="middle">In Originalgr&#246;&#223;e drucken (100 %%), flach auf den Boden legen. Schwarzes Quadrat: 16 cm.</text>\n'
            '<path d="M105 38 l8 10 h-16 z" fill="#000"/>\n'
            '<rect x="25" y="60" width="160" height="160" fill="#000"/>\n%s'
            '<text x="105" y="254" font-family="Arial, sans-serif" font-size="4.2" text-anchor="middle">%s</text>\n'
            '<text x="105" y="262" font-family="Arial, sans-serif" font-size="4.2" text-anchor="middle">%s</text>\n'
            '<text x="105" y="270" font-family="Arial, sans-serif" font-size="4.2" text-anchor="middle">Print at 100 %% (not "fit to page"), lay flat on the floor. Black square: 16 cm.</text>\n'
            '<text x="105" y="285" font-family="Arial, sans-serif" font-size="3.2" text-anchor="middle" fill="#666">ArUco ARUCO_MIP_36h12 #%d &#183; js-aruco2 (MIT)</text>\n'
            '</svg>\n') % (nr, nr, rechtecke(code), zusatz, zusatz_en, nr)


def main():
    c = codes()
    # Gegenprobe mit dem vorhandenen Blatt fuer Marker 0.
    alt = open(os.path.join(REPO, 'ar-marker-a4.svg'), encoding='utf-8').read()
    weiss_alt = sorted(re.findall(r'<rect x="([\d.]+)" y="([\d.]+)" width="20.05"', alt))
    weiss_neu = sorted(re.findall(r'<rect x="([\d.]+)" y="([\d.]+)" width="20.05"', rechtecke(c[0])))
    assert weiss_alt == weiss_neu, 'Marker 0 passt nicht zu ar-marker-a4.svg'
    seiten = []
    for nr in range(4):
        svg = blatt(nr, c[nr])
        if nr:
            open(os.path.join(REPO, 'ar-marker-%d-a4.svg' % nr), 'w', encoding='utf-8', newline='\n').write(svg)
        seiten.append(svg.split('\n', 1)[1].rsplit('</svg>', 1)[0])
    html = ('<!doctype html>\n<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n'
            '<title>OmegaSim AR-Marker 0-3</title>\n<style>\n'
            '  body { margin: 0; font-family: Arial, sans-serif; background: #eee; }\n'
            '  .hinweis { max-width: 720px; margin: 16px auto; padding: 0 16px; }\n'
            '  .seite { width: 210mm; height: 297mm; margin: 12px auto; background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.2); }\n'
            '  .seite svg { width: 210mm; height: 297mm; display: block; }\n'
            '  @page { size: A4; margin: 0; }\n'
            '  @media print { body { background: #fff; } .hinweis { display: none; } .seite { margin: 0; box-shadow: none; page-break-after: always; } }\n'
            '</style></head><body>\n'
            '<div class="hinweis"><h1>OmegaSim AR-Marker 0&ndash;3</h1>\n'
            '<p>Vier Seiten in Originalgr&ouml;&szlig;e (100&nbsp;%) drucken. Marker 0 liegt auf Start/Ziel, die anderen nach dem '
            'Marker-Plan in der App mittig auf der Strecke, Oberkante (Pfeil) in Fahrtrichtung. Sind zwei Marker zugleich im Bild, '
            'lernt die App ihre echte Lage zueinander.</p>\n'
            '<p>Print the four pages at 100&nbsp;%. Marker 0 goes on start/finish, the others centred on the track as shown in the '
            'marker plan in the app, top edge (arrow) in driving direction. When two markers are in view together, the app learns '
            'their real placement.</p></div>\n')
    for s in seiten:
        html += '<div class="seite"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297">' + s + '</svg></div>\n'
    html += '</body></html>\n'
    open(os.path.join(REPO, 'ar-marker-satz.html'), 'w', encoding='utf-8', newline='\n').write(html)
    print('ar-marker-1..3-a4.svg und ar-marker-satz.html geschrieben')


if __name__ == '__main__':
    main()
