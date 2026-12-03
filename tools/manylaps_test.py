#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Den exportierten ManyLaps-Ordner pruefen (Chromium ohne Kopf, Playwright).

    python tools/manylaps_test.py --ordner ../manylaps [--bilder ordner] [--groesse 1280x800]

Laeuft die ganze Studie durch (Runden ueber VF.rundeHook, ein Abbruch mit Escape) und bricht ab, wenn:
etwas an eine andere Adresse geht oder irgendetwas gesendet (POST) wird, ein Speicherschluessel nicht mit "manylaps:"
beginnt, die Seite einen Fehler wirft, eine Datei fehlt (404), das Auto kein Vulture ist, NPCs oder Geist fahren,
oder der Datensatz unvollstaendig ist. Mit --bilder je Schritt ein Bildschirmfoto.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time

PORT = 9141
KLANG_JS = '''(() => {
  const herkunft = new WeakMap(); window.__klaenge = [];
  const ab = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = function () { const url = this.url; return ab.call(this).then((b) => { herkunft.set(b, url); return b; }); };
  const dec = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (b, ...r) {
    const url = herkunft.get(b) || '?';
    return dec.call(this, b, ...r).then((buf) => { try { buf.__url = url; } catch (e) { /* egal */ } return buf; });
  };
  const st = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...r) { window.__klaenge.push((this.buffer && this.buffer.__url) || ('puffer-ohne-datei ' + String(new Error().stack).split('\\n').slice(2, 5).map((z) => z.trim().split(' ')[1]).join('<'))); return st.apply(this, r); };
  const pl = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__klaenge.push('audio-element ' + this.currentSrc); return pl.call(this); };
})();'''
EINST_JS = '''() => ({
  knoepfe: [...document.querySelectorAll('.vf-knoepfe [data-vf]')].filter((b) => getComputedStyle(b).display !== 'none' && !b.hidden).map((b) => b.dataset.vf),
  reifen: !!document.querySelector('.vf-acc-reifen') && getComputedStyle(document.querySelector('.vf-acc-reifen')).display !== 'none',
  tank: !!document.querySelector('.vf-acc-tank') && getComputedStyle(document.querySelector('.vf-acc-tank')).display !== 'none',
  werte: ['setting-fuel-drain', 'setting-tyres', 'setting-announce', 'amb-enable', 'setting-crash-schaden'].map((id) => { const e = document.getElementById(id); return e ? (e.type === 'checkbox' ? e.checked : e.value) : 'fehlt'; }) })'''
ALT = 'function stAdd(name, fn) { ST_TESTS.push({ name, fn }); }'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ordner', required=True)
    ap.add_argument('--bilder')
    ap.add_argument('--groesse', default='1280x800')
    a = ap.parse_args()
    W, H = (int(x) for x in a.groesse.split('x'))
    ordner = os.path.abspath(a.ordner)
    html = open(os.path.join(ordner, 'index.html'), encoding='utf-8').read()
    if html.count(ALT) != 1:
        raise SystemExit('FEHLER: Einhaengepunkt fuer den Testzugriff nicht gefunden')
    # Nur im Test (die Datei bleibt unveraendert): Zugriff auf VF und eine echte Ziel-Ueberfahrt (wie vfPaket sie meldet -
    # die App zaehlt die Runde dann ueber dieselbe Kette wie beim echten Auto, mit allen Ansagen und Glocken).
    html = html.replace(ALT, ALT + ' window.__x = { vf: () => VF, ziel: () => { const j = rennZeitJetzt(); VF.zielAt = j; VF.fort = 0; vfRundeAnLinie(j); },'
                        + ' ton: () => (typeof audioCtx !== "undefined" && audioCtx ? audioCtx.state : "kein"),'
                        + ' ohneBox: () => !!VF.tiles && VF.tiles.length > 0 && VF.tiles.every((x) => x.type !== TILE_TYPE.PIT),'
                        + ' rand: () => { const R = vfRandTexturDaten(), i = (40 * R.w + 4) * 4; return [R.d[i], R.d[i + 1], R.d[i + 2]]; } };')
    if a.bilder:
        os.makedirs(a.bilder, exist_ok=True)
    from playwright.sync_api import sync_playwright
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ordner],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    fehler, fremd, fehlt, nr = [], [], [], [0]
    basis = 'http://localhost:%d/' % PORT
    try:
        time.sleep(1)
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            ctx = br.new_context(viewport={'width': W, 'height': H}, locale='de-DE')
            p = ctx.new_page()
            p.on('request', lambda r: fremd.append(r.method + ' ' + r.url) if (not r.url.startswith(basis) and not r.url.startswith(('data:', 'blob:'))) or r.method not in ('GET', 'HEAD') else None)
            p.on('response', lambda r: fehlt.append(r.url) if r.status == 404 else None)
            p.on('pageerror', lambda e: fehler.append('Seitenfehler: ' + str(e)[:300]))
            p.on('console', lambda m: fehler.append('Konsole: ' + m.text[:200]) if m.type == 'error' and 'ManyLaps: kein Senden' not in m.text else None)
            p.route('**/index.html', lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=html))
            # Klang-Protokoll: welche Datei hinter jedem gestarteten Puffer steckt, und jedes <audio>.play().
            p.add_init_script(KLANG_JS)

            def bild(name):
                if a.bilder:
                    p.screenshot(path=os.path.join(a.bilder, '%02d_%s.png' % (nr[0], name)))
                nr[0] += 1

            def fahrt_bereit():
                for _ in range(90):
                    time.sleep(0.5)
                    if p.evaluate('() => { const V = window.__x.vf(); return !!V.aktiv && !V.laedt && !!V.pts; }'):
                        return True
                raise SystemExit('FEHLER: Fahrt laedt nicht')

            def regler(wert):
                p.wait_for_selector('#ml-regler', timeout=20000)
                if not p.is_disabled('#ml-weiter'):
                    raise SystemExit('FEHLER: Weiter ohne Einschaetzung moeglich')
                p.evaluate("(v) => { const r = document.getElementById('ml-regler'); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); }", wert)
                time.sleep(0.2)

            # Ladebild: sichtbar, solange das Skript laedt, danach weg.
            p.goto(basis + 'index.html', wait_until='commit')
            time.sleep(0.4)
            lade_da = p.evaluate("() => !!document.getElementById('ml-lade')")
            bild('ladebild')
            p.wait_for_load_state('load')
            time.sleep(3)
            lade_weg = p.evaluate("() => !document.getElementById('ml-lade')")
            p.click('[data-ml-sprache="de"]')
            bild('portal_angaben')
            # Portal: Angaben einmal (Einwilligung, 18+, Alter, Geschlecht).
            if not p.is_disabled('#ml-weiter'):
                raise SystemExit('FEHLER: Weiter ohne Einwilligung moeglich')
            p.check('#ml-18'); p.check('#ml-ok')
            p.fill('#ml-alter', '17'); time.sleep(0.2)
            if not p.is_disabled('#ml-weiter'):
                raise SystemExit('FEHLER: Alter 17 angenommen')
            p.fill('#ml-alter', '34'); p.select_option('#ml-geschlecht', 'w'); p.click('#ml-weiter')
            p.wait_for_selector('[data-ml="start"][data-studie="btae"]', timeout=10000)
            motto = p.inner_text('.ml-motto')
            bild('portal')
            p.click('[data-ml="start"][data-studie="btae"]')
            # Modellwahl statt Lackfarbe: nur Speed-Dreams-Modelle; alle fahren gleich.
            p.wait_for_selector('[data-ml-auto="nsx"]', timeout=10000)
            autos = p.evaluate("() => [...document.querySelectorAll('[data-ml-auto]')].map((b) => b.dataset.mlAuto)")
            autos_namen = p.evaluate("() => [...document.querySelectorAll('[data-ml-auto]')].map((b) => b.innerText.trim()).filter(Boolean)")
            p.click('[data-ml-auto="nsx"]'); time.sleep(0.5); bild('auto'); p.click('[data-ml="weiter"]')
            bild('steuerung'); p.click('[data-ml="uebung"]'); fahrt_bereit(); time.sleep(1.5); bild('fahrt')
            strecke_ohne_box = p.evaluate("() => window.__x.ohneBox()")
            f = p.evaluate("() => { const V = window.__x.vf(); return { auto: V.modell && V.modell.meta && V.modell.meta.kennung, masse: V.P && V.P.m, npcs: (V.npcs || []).length, geist: !!(V.geist && V.geist.an), ohneKerb: !!V.ohneKerb, rand: window.__x.rand() }; }")
            if f['auto'] != 'nsx' or f['npcs'] or f['geist']:
                raise SystemExit('FEHLER: Fahrbedingungen %s' % f)
            # Keine Einstellungen: Knopfleiste nur Zuruecksetzen und Beenden, kein Reifen/Tank, Taste C ohne Wirkung.
            ein = p.evaluate(EINST_JS)
            kam0 = p.evaluate('() => JSON.stringify(window.__x.vf().kam || null)')
            p.keyboard.press('c'); p.keyboard.press('p'); time.sleep(0.4)
            ein['kamera_gleich'] = p.evaluate('() => JSON.stringify(window.__x.vf().kam || null)') == kam0
            p.keyboard.down('ArrowUp'); time.sleep(3); p.keyboard.up('ArrowUp')
            p.keyboard.press('Escape'); p.wait_for_selector('[data-ml="nochmal"]', timeout=20000); bild('abbruch')
            time.sleep(0.5)
            ton_nach_fahrt = p.evaluate('() => window.__x.ton()')
            # Uebung ueber die echte Ziel-Kette: erste Ueberfahrt startet die Uhr, die zweite ist die Runde.
            p.click('[data-ml="nochmal"]'); fahrt_bereit()
            p.keyboard.down('ArrowUp'); time.sleep(1.5)
            p.evaluate('() => window.__x.ziel()'); time.sleep(1.5)
            p.evaluate('() => window.__x.ziel()'); time.sleep(0.5); p.keyboard.up('ArrowUp')
            regler(72); bild('vorher'); p.click('#ml-weiter')
            p.click('[data-ml="messung"]'); fahrt_bereit()
            for ms, n in ((68100, 1), (66543, 2), (67012, 3)):
                p.evaluate('(x) => window.__x.vf().rundeHook(x[0], x[1])', [ms, n]); time.sleep(0.2)
            regler(61); bild('nachher'); p.click('#ml-weiter')
            time.sleep(0.6)
            ton_ergebnis = p.evaluate('() => window.__x.ton()')
            bild('ergebnis'); p.click('[data-ml="portal"]')
            # Portal: Ergebnisse ansehen, dann nochmal spielen (zaehlt nicht).
            p.wait_for_selector('[data-ml="meine"][data-studie="btae"]', timeout=10000); bild('portal_gespielt')
            p.click('[data-ml="meine"][data-studie="btae"]'); time.sleep(0.4); bild('meine')
            meine = p.inner_text('#ml-app')
            p.click('[data-ml="portal"]')
            p.click('[data-ml="start"][data-studie="btae"]'); p.click('[data-ml="weiter"]')
            p.click('[data-ml="uebung"]'); fahrt_bereit()
            p.evaluate('() => window.__x.vf().rundeHook(70000, 1)')
            regler(55); p.click('#ml-weiter')
            p.click('[data-ml="messung"]'); fahrt_bereit()
            for ms, n in ((65000, 1), (64000, 2), (63000, 3)):
                p.evaluate('(x) => window.__x.vf().rundeHook(x[0], x[1])', [ms, n]); time.sleep(0.2)
            regler(58); p.click('#ml-weiter'); time.sleep(0.4)
            zweiter = p.inner_text('#ml-app'); bild('zweiter')
            texte = p.evaluate("() => document.getElementById('ml-app').innerText")
            # Studie 2: Anker (niedrig 0,7 oder hoch 1,5 mal die Uebungsrunde von 60 s), Schaetzung, drei Runden.
            p.click('[data-ml="portal"]')
            p.click('[data-ml="start"][data-studie="anker"]'); p.click('[data-ml="weiter"]')
            p.click('[data-ml="uebung"]'); fahrt_bereit()
            p.evaluate('() => window.__x.vf().rundeHook(60000, 1)')
            p.wait_for_selector('[data-ml="anker"]', timeout=20000); bild('anker')
            anker_text = p.inner_text('#ml-app')
            p.click('[data-ml="anker"][data-wert="schneller"]')
            p.wait_for_selector('#ml-schaetzung', timeout=10000)
            schaetz_gesperrt = p.is_disabled('#ml-weiter')
            p.fill('#ml-schaetzung', '55,5'); time.sleep(0.2); bild('schaetzung'); p.click('#ml-weiter')
            p.click('[data-ml="messung"]'); fahrt_bereit()
            for ms, n in ((58000, 1), (57000, 2), (56500, 3)):
                p.evaluate('(x) => window.__x.vf().rundeHook(x[0], x[1])', [ms, n]); time.sleep(0.2)
            p.wait_for_selector('[data-ml="portal"]', timeout=20000); time.sleep(0.4); bild('anker_ergebnis')
            # Studie 3: allein oder mit Gegner (ein Vulture als NPC nur in den gewerteten Runden).
            p.click('[data-ml="portal"]')
            p.click('[data-ml="start"][data-studie="gegner"]'); p.click('[data-ml="weiter"]')
            p.click('[data-ml="uebung"]'); fahrt_bereit()
            npc_uebung = p.evaluate('() => (window.__x.vf().npcs || []).length')
            p.evaluate('() => window.__x.vf().rundeHook(61000, 1)')
            p.wait_for_selector('[data-ml="messung"]', timeout=20000); bild('gegner_info')
            gegner_info = p.inner_text('#ml-app')
            p.click('[data-ml="messung"]'); fahrt_bereit(); time.sleep(2)
            npc_messung = p.evaluate("() => (window.__x.vf().npcs || []).map((n) => n.auto)")
            bild('gegner_fahrt')
            for ms, n in ((60000, 1), (59000, 2), (58500, 3)):
                p.evaluate('(x) => window.__x.vf().rundeHook(x[0], x[1])', [ms, n]); time.sleep(0.2)
            p.wait_for_selector('[data-ml="portal"]', timeout=20000); time.sleep(0.4); bild('gegner_ergebnis')
            # Studie 4: Zielzeit (90 % der Uebungsrunde von 60 s = 54 s) oder "Gib dein Bestes".
            p.click('[data-ml="portal"]')
            p.click('[data-ml="start"][data-studie="ziel"]'); p.click('[data-ml="weiter"]')
            p.click('[data-ml="uebung"]'); fahrt_bereit()
            p.evaluate('() => window.__x.vf().rundeHook(60000, 1)')
            p.wait_for_selector('#ml-ziel', timeout=20000); bild('ziel_info')
            ziel_info = p.inner_text('#ml-ziel')
            p.click('[data-ml="messung"]'); fahrt_bereit(); time.sleep(0.5)
            ziel_hud = p.inner_text('#ml-hud')
            for ms, n in ((55000, 1), (53500, 2), (53000, 3)):
                p.evaluate('(x) => window.__x.vf().rundeHook(x[0], x[1])', [ms, n]); time.sleep(0.2)
            p.wait_for_selector('[data-ml="portal"]', timeout=20000); time.sleep(0.4); bild('ziel_ergebnis')
            ziel_ergebnis = p.inner_text('#ml-app')
            # Studie 5: Auto selbst gewaehlt oder zugelost, Gefallen, Tauschangebot (hier: tauschen).
            p.click('[data-ml="portal"]')
            p.click('[data-ml="start"][data-studie="wahl"]'); time.sleep(0.3)
            wahl_los = p.evaluate("() => !!document.getElementById('ml-auto-los')")
            wahl_gitter = p.evaluate("() => document.querySelectorAll('[data-ml-auto]').length")
            bild('wahl_auto')
            if not wahl_los:
                p.click('[data-ml-auto="kongei"]')
            p.click('[data-ml="weiter"]')
            p.click('[data-ml="uebung"]'); fahrt_bereit()
            p.evaluate('() => window.__x.vf().rundeHook(61000, 1)')
            regler(80); bild('wahl_gefallen'); p.click('#ml-weiter')
            p.wait_for_selector('[data-ml="tausch"][data-wert="tauschen"]', timeout=10000); bild('wahl_tausch')
            p.click('[data-ml="tausch"][data-wert="tauschen"]'); time.sleep(0.3)
            wahl_info = p.inner_text('#ml-app')
            p.click('[data-ml="messung"]'); fahrt_bereit()
            wahl_modell = p.evaluate("() => localStorage.getItem('omegasim-vf-auto')")
            for ms, n in ((60000, 1), (59000, 2), (58500, 3)):
                p.evaluate('(x) => window.__x.vf().rundeHook(x[0], x[1])', [ms, n]); time.sleep(0.2)
            p.wait_for_selector('[data-ml="portal"]', timeout=20000); time.sleep(0.4); bild('wahl_ergebnis')
            wahl_ergebnis = p.inner_text('#ml-app')
            p.click('[data-ml="portal"]'); time.sleep(1.5); bild('portal_alle')
            karten_bilder = p.evaluate("() => [...document.querySelectorAll('.ml-studie-bild')].map((i) => i.complete && i.naturalWidth > 0)")
            portal_alle = p.evaluate("() => document.querySelectorAll('[data-ml=\"meine\"]').length")
            kv = {it['name']: it['value'] for o in ctx.storage_state()['origins'] for it in o['localStorage']}
            fremde_schluessel = [k for k in kv if not k.startswith('manylaps:')]
            rec = json.loads(kv.get('manylaps:manylaps.v1', '[]'))
            blockiert = p.evaluate('() => window.__mlBlockiert')
            klaenge = p.evaluate('() => window.__klaenge')
            br.close()
    finally:
        srv.terminate()
    probleme = []
    if fremd:
        probleme.append('Anfragen nach aussen oder Senden: %s' % fremd[:5])
    if fehlt:
        probleme.append('fehlende Dateien (404): %s' % fehlt[:10])
    if fehler:
        probleme.append('Fehler: %s' % fehler[:5])
    if fremde_schluessel:
        probleme.append('Speicherschluessel ausserhalb von manylaps: %s' % fremde_schluessel[:5])
    if karten_bilder != [True] * 5:
        probleme.append('Bilder der Studienkarten: %r' % karten_bilder)
    if len(rec) != 6:
        probleme.append('%d Datensaetze statt 6' % len(rec))
    else:
        d = rec[0]
        a_, g_ = rec[2], rec[3]
        z_, w_ = rec[4], rec[5]
        # Studie 4: Zielzeit
        if z_.get('studie') != 'ziel' or z_.get('bedingung') not in ('bestes', 'ziel'):
            probleme.append('Ziel-Datensatz: %r' % {k: z_.get(k) for k in ('studie', 'bedingung')})
        elif z_['bedingung'] == 'ziel':
            if z_.get('ziel_s') != 54 or '54' not in ziel_info or 'Ziel 54 s' not in ziel_hud or 'in 2 von 3 Runden' not in ziel_ergebnis:
                probleme.append('Zielzeit: %r, Info %r, HUD %r' % (z_.get('ziel_s'), ziel_info, ziel_hud))
        else:
            if z_.get('ziel_s') is not None or 'Gib dein Bestes' not in ziel_info or 'Ziel' in ziel_hud or 'keine (Gib dein Bestes)' not in ziel_ergebnis:
                probleme.append('Ohne Ziel: %r, Info %r, HUD %r' % (z_.get('ziel_s'), ziel_info, ziel_hud))
        # Studie 5: Wahl oder Los, Gefallen, Tausch
        if w_.get('studie') != 'wahl' or w_.get('bedingung') not in ('gewaehlt', 'zugelost'):
            probleme.append('Wahl-Datensatz: %r' % {k: w_.get(k) for k in ('studie', 'bedingung')})
        else:
            if (w_['bedingung'] == 'zugelost') != wahl_los or (wahl_gitter > 0) == wahl_los:
                probleme.append('Autowahl bei %s: Los-Bild %r, Gitter %r' % (w_['bedingung'], wahl_los, wahl_gitter))
            if w_['bedingung'] == 'gewaehlt' and w_.get('auto_vorher') != 'kongei':
                probleme.append('gewaehltes Auto %r' % w_.get('auto_vorher'))
            if w_.get('gefallen') != 80 or w_.get('tausch') is not True or not w_.get('auto_vorher') or w_.get('auto') == w_.get('auto_vorher'):
                probleme.append('Wahl-Werte: %r' % {k: w_.get(k) for k in ('gefallen', 'tausch', 'auto', 'auto_vorher')})
            if wahl_modell != w_.get('auto'):
                probleme.append('gefahrenes Modell %r statt %r' % (wahl_modell, w_.get('auto')))
            if 'Du fährst jetzt dieses Auto.' not in wahl_info or '80 von 100' not in wahl_ergebnis or 'getauscht' not in wahl_ergebnis:
                probleme.append('Wahl-Texte fehlen')
            if 'Deine Einschätzung vorher' in wahl_ergebnis or 'Deine Einschätzung vorher' in ziel_ergebnis:
                probleme.append('Einschaetzung aus Studie 1 in Studie 4 oder 5')
        if a_.get('studie') != 'anker' or a_.get('bedingung') not in ('niedrig', 'hoch'):
            probleme.append('Anker-Datensatz: %r' % {k: a_.get(k) for k in ('studie', 'bedingung')})
        else:
            soll_anker = 42 if a_['bedingung'] == 'niedrig' else 90
            if a_.get('anker_s') != soll_anker or str(soll_anker) not in anker_text:
                probleme.append('Anker %r statt %r' % (a_.get('anker_s'), soll_anker))
            if a_.get('schaetzung_s') != 55.5 or a_.get('anker_antwort') != 'schneller' or a_.get('beste_ms') != 56500 or a_.get('gewertet') is not True:
                probleme.append('Anker-Werte: %r' % {k: a_.get(k) for k in ('schaetzung_s', 'anker_antwort', 'beste_ms', 'gewertet')})
        if not schaetz_gesperrt:
            probleme.append('Schaetzung ohne Zahl moeglich')
        if g_.get('studie') != 'gegner' or g_.get('bedingung') not in ('allein', 'gegner'):
            probleme.append('Gegner-Datensatz: %r' % {k: g_.get(k) for k in ('studie', 'bedingung')})
        else:
            soll = ['v5r'] if g_['bedingung'] == 'gegner' else []
            if npc_messung != soll or npc_uebung != 0:
                probleme.append('Gegner in der Fahrt: Uebung %r, Messung %r bei %s' % (npc_uebung, npc_messung, g_['bedingung']))
            hinweis = 'Ein zweites Auto fährt mit.' if g_['bedingung'] == 'gegner' else 'Du fährst die drei Runden allein.'
            if hinweis not in gegner_info:
                probleme.append('Hinweis zur Bedingung fehlt')
        if portal_alle != 5:
            probleme.append('Portal zeigt %r Studien mit Ergebnis statt 5' % portal_alle)
        # (vor 0.4 standen die folgenden Pruefungen versehentlich unter der Ladebild-Bedingung und liefen nie)
        if rec[1].get('gewertet') is not False:
            probleme.append('zweiter Durchgang gewertet')
        if 'Dieser Durchgang zählt nicht' not in zweiter:
            probleme.append('zweiter Durchgang ohne Hinweis')
        if not (1000 <= (d.get('uebung_ms') or 0) <= 4000):
            probleme.append('Uebungsrunde ueber die Ziel-Kette: %r ms' % d.get('uebung_ms'))
        soll = {'studie': 'btae', 'alter': 34, 'geschlecht': 'w', 'auto': 'nsx', 'einschaetzung_vorher': 72, 'einschaetzung_nachher': 61,
                'runden_ms': [68100, 66543, 67012], 'beste_ms': 66543, 'mittel_ms': 67218,
                'abbrueche': 1, 'fahrbahn': 'asphalt', 'randsteine': 'beidseitig', 'gewertet': True, 'gesendet': False}
        for k, v in soll.items():
            if d.get(k) != v:
                probleme.append('Datensatz %s = %r statt %r' % (k, d.get(k), v))
        if not str(d.get('code', '')).startswith('ML-'):
            probleme.append('Code %r' % d.get('code'))
    if not lade_da or not lade_weg:
        probleme.append('Ladebild: da %r, danach weg %r' % (lade_da, lade_weg))
    # Nur Klaenge des Autos: Vulture-Motor (c5r/sd_v5r) mit Start, Schalten, Bremse, Reifen, Gelaende, Aufprall, Auspuff.
    auto = re.compile(r'/audio/(c5r_|sd_v5r_|shift_|brake_squeal|tyre_squeal|sd_offroad|crash_|sd_crash_|sd_backfire)')
    # Gerechnete Puffer (ohne Datei) zaehlen, wenn sie aus den Klaengen des Autos kommen: Motor-Extras, Schaltschlag,
    # Reifen, Bremse, Gelaende, Randstein, Aufprall.
    gerechnet = re.compile(r'^puffer-ohne-datei .*(updateEngineSound|extrasTick|playShiftSound|xSchaltSchlag|xKnall|xAbblasen|'
                           r'setTyreSqueal|setBrakeSqueal|setOffroad|randsteinKlang|vfRattern|vfRandsteinTon|playCrash)')
    fremde_klaenge = sorted({k for k in klaenge if not auto.search(k) and not gerechnet.search(k)})
    if fremde_klaenge:
        probleme.append('Klaenge, die nicht vom Auto sind: %s' % fremde_klaenge[:8])
    if not any('c5r_' in k or 'sd_v5r_' in k for k in klaenge):
        probleme.append('kein Motorklang gespielt')
    if sorted(ein['knoepfe']) != ['reset', 'zu']:
        probleme.append('Knopfleiste: %s' % ein['knoepfe'])
    if ein['reifen'] or ein['tank']:
        probleme.append('Reifen/Tank sichtbar')
    if ein['werte'] != ['0', '0', False, False, False]:
        probleme.append('feste Werte (Tank, Reifen, Ansagen, Umgebung, Schaden): %s' % ein['werte'])
    # Portal, Modelle, Physik, Randsteine, Stille, Schrift.
    if autos_namen:
        probleme.append('Modellnamen sichtbar: %s' % autos_namen[:3])
    if strecke_ohne_box is not True:
        probleme.append('Strecke mit Boxengasse')
    if motto.strip() != 'ManyLaps: Spiel ein virtuelles Rennspiel für die Wissenschaft!':
        probleme.append('Motto: %r' % motto)
    if 'v5r' not in autos or 'p992gt3r' in autos or 'caravelle' in autos or len(autos) < 10:
        probleme.append('Modellwahl: %s' % autos)
    if f['masse'] != 1180:
        probleme.append('Fahrdaten nicht vom Vulture (Masse %r)' % f['masse'])
    if f['ohneKerb']:
        probleme.append('Randsteine nicht beidseitig')
    r_, g_, b_ = f['rand']
    if not (r_ > 200 and g_ > 150 and b_ < 90):
        probleme.append('Randstein nicht gelb: %s' % f['rand'])
    if ton_nach_fahrt == 'running' or ton_ergebnis == 'running':
        probleme.append('Ton laeuft auf den Studienseiten (%s, %s)' % (ton_nach_fahrt, ton_ergebnis))
    if '68,100' not in meine and '68.100' not in meine:
        probleme.append('Meine Ergebnisse ohne Runde 1')
    if '\u00b7' in texte or '\u2014' in texte or '\u2013' in texte or '\u00b7' in zweiter:
        probleme.append('Mittelpunkt oder Gedankenstrich im Text')
    if not ein['kamera_gleich']:
        probleme.append('Taste C wechselt die Kamera')
    print('Klaenge:', sorted({k.split('/')[-1] for k in klaenge}))
    print('blockiert (erwartet, nur GET nach aussen):', [b['art'] + ' ' + b['url'][:60] for b in blockiert])
    if probleme:
        print('ROT')
        for x in probleme:
            print('  ' + x)
        sys.exit(1)
    print('GRUEN: Ablauf vollstaendig, nichts gesendet, Speicher getrennt, keine fehlenden Dateien, keine Fehler,'
          ' nur Klaenge des Autos, keine Einstellungen')


if __name__ == '__main__':
    main()
