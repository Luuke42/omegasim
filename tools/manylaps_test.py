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
    html = html.replace(ALT, ALT + ' window.__x = { vf: () => VF, ziel: () => { const j = rennZeitJetzt(); VF.zielAt = j; VF.fort = 0; vfRundeAnLinie(j); } };')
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

            p.goto(basis + 'index.html', wait_until='load')
            time.sleep(3)
            p.click('[data-ml-sprache="de"]')
            bild('willkommen')
            if not p.is_disabled('#ml-weiter'):
                raise SystemExit('FEHLER: Weiter ohne Einwilligung moeglich')
            p.check('#ml-18'); p.check('#ml-ok'); p.click('#ml-weiter')
            p.fill('#ml-alter', '17'); time.sleep(0.2)
            if not p.is_disabled('#ml-weiter'):
                raise SystemExit('FEHLER: Alter 17 angenommen')
            p.fill('#ml-alter', '34'); p.select_option('#ml-geschlecht', 'w'); bild('person'); p.click('#ml-weiter')
            p.click('[data-ml-farbe="gelb"]'); bild('farbe'); p.click('[data-ml="weiter"]')
            bild('steuerung'); p.click('[data-ml="uebung"]'); fahrt_bereit(); time.sleep(1); bild('fahrt')
            f = p.evaluate("() => { const V = window.__x.vf(); return { auto: V.modell && V.modell.meta && V.modell.meta.kennung, npcs: (V.npcs || []).length, geist: !!(V.geist && V.geist.an), innen: !!V.ohneKerb || true }; }")
            if f['auto'] != 'v5r' or f['npcs'] or f['geist']:
                raise SystemExit('FEHLER: Fahrbedingungen %s' % f)
            # Keine Einstellungen: Knopfleiste nur Zuruecksetzen und Beenden, kein Reifen/Tank, Taste C ohne Wirkung.
            ein = p.evaluate(EINST_JS)
            kam0 = p.evaluate('() => JSON.stringify(window.__x.vf().kam || null)')
            p.keyboard.press('c'); p.keyboard.press('p'); time.sleep(0.4)
            ein['kamera_gleich'] = p.evaluate('() => JSON.stringify(window.__x.vf().kam || null)') == kam0
            p.keyboard.down('ArrowUp'); time.sleep(3); p.keyboard.up('ArrowUp')
            p.keyboard.press('Escape'); p.wait_for_selector('[data-ml="nochmal"]', timeout=20000); bild('abbruch')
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
            bild('ergebnis'); p.click('[data-ml="weiter"]'); bild('danke')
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
    if len(rec) != 1:
        probleme.append('%d Datensaetze statt 1' % len(rec))
    else:
        d = rec[0]
        if not (1000 <= (d.get('uebung_ms') or 0) <= 4000):
            probleme.append('Uebungsrunde ueber die Ziel-Kette: %r ms' % d.get('uebung_ms'))
        soll = {'alter': 34, 'geschlecht': 'w', 'farbe': 'gelb', 'einschaetzung_vorher': 72, 'einschaetzung_nachher': 61,
                'runden_ms': [68100, 66543, 67012], 'beste_ms': 66543, 'mittel_ms': 67218,
                'abbrueche': 1, 'randsteine': 'aussen', 'gesendet': False}
        for k, v in soll.items():
            if d.get(k) != v:
                probleme.append('Datensatz %s = %r statt %r' % (k, d.get(k), v))
        if not str(d.get('code', '')).startswith('ML-'):
            probleme.append('Code %r' % d.get('code'))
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
