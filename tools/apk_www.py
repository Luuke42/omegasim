#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""android-app/www fuellen: die EINGEBAUTE Fassung der Web-App in der APK.

    python tools/apk_www.py

Kopiert genau die Dateien aus app-update.json, mit denselben Bytes, die dort gehasht sind
(Textdateien mit LF). index.html wird NICHT veraendert - BESTELLT war eine APK, "die identisch
zur HTML-App ist". Was die App nativ anders macht (Bluetooth-Bruecke, Host, Aktualisierung),
steht in index.html selbst hinter `window.Capacitor` und schlaeft im Browser.

Die eingebaute app-update.json kommt mit: aus ihr weiss OmegaUpdate, welche Dateien es bei
einer Aktualisierung nicht neu laden muss (gleiche Pruefsumme -> aus der APK kopieren).
"""
import hashlib
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import app_update  # noqa: E402

ZIEL = os.path.join(REPO, 'android-app', 'www')
# v1.7.43: GitHub nimmt keine Datei ueber 100 MB (Luuke42/omegasim traegt apk/OmegaSim.apk), die APK war mit 1.7.42
# 112 MB. Volle Automodelle ueber dieser Groesse, die eine leichte Fassung haben (auto.json "perf"), bleiben draussen:
# die App faehrt diese Autos bis zur naechsten Aktualisierung mit der leichten Fassung (vfModellDaten), und OmegaUpdate
# laedt jede Datei herunter, die es nicht aus der laufenden Fassung kopieren kann. app-update.json bleibt vollstaendig.
# v1.8.78 BESTELLT: "the new app is over 100mb big ... Can you not simplify it? Should be less than 50 mb ideally".
# Jetzt bleibt JEDE volle Fassung draussen, die eine leichte hat (bisher nur ueber 4 MB; drin war noch der Audi RS5 mit
# 3,3 MB). Nach der ersten Aktualisierung laedt die App die volle Fassung nach.
APK_OHNE_AB = 0


def ohne_in_apk(pfad):
    teile = pfad.split('/')
    if len(teile) != 4 or teile[:2] != ['img', 'autos'] or teile[3] != 'auto.bin':
        return False
    voll = os.path.join(REPO, *teile)
    meta = os.path.join(REPO, 'img', 'autos', teile[2], 'auto.json')
    try:
        with open(meta, encoding='utf-8') as f:
            perf = json.load(f).get('perf')
    except (OSError, ValueError):
        return False
    return bool(perf) and os.path.isfile(os.path.join(REPO, 'img', 'autos', teile[2], perf + '.bin')) \
        and os.path.getsize(voll) >= APK_OHNE_AB


def main():
    with open(os.path.join(REPO, 'app-update.json'), encoding='utf-8') as f:
        liste = json.load(f)
    if os.path.isdir(ZIEL):
        shutil.rmtree(ZIEL)
    falsch, draussen = [], []
    for e in liste['dateien']:
        if ohne_in_apk(e['p']):
            draussen.append(e['p'])
            continue
        b = app_update.inhalt(e['p'])
        if hashlib.sha256(b).hexdigest() != e['h']:
            falsch.append(e['p'])
        ziel = os.path.join(ZIEL, *e['p'].split('/'))
        os.makedirs(os.path.dirname(ziel), exist_ok=True)
        with open(ziel, 'wb') as f:
            f.write(b)
    shutil.copyfile(os.path.join(REPO, 'app-update.json'), os.path.join(ZIEL, 'app-update.json'))
    if falsch:
        print('app-update.json passt nicht zu den Dateien (erst tools/build.py laufen lassen): '
              + ', '.join(falsch[:5]), file=sys.stderr)
        return 1
    print('android-app/www: %d Dateien, Version %s' % (len(liste['dateien']) - len(draussen), liste['version']))
    if draussen:
        print('nicht in der APK (leichte Fassung bis zur Aktualisierung): ' + ', '.join(draussen))
    return 0


if __name__ == '__main__':
    sys.exit(main())
