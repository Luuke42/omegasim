#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Den exportierten ManyLaps-Ordner pruefen (Chromium ohne Kopf, Playwright).

    python tools/manylaps_test.py --ordner ../manylaps [--bilder ordner] [--groesse 1280x800]

Laeuft die ganze Studie durch (Runden ueber VF.rundeHook, ein Abbruch mit Escape) und bricht ab, wenn:
etwas an eine andere Adresse geht oder irgendetwas gesendet (POST) wird, ein Speicherschluessel nicht mit "manylaps:"
beginnt, die Seite einen Fehler wirft, eine Datei fehlt (404), das Auto kein Vulture ist, NPCs oder Geist fahren,
oder der Datensatz unvollstaendig ist. Mit --bilder je Schritt ein Bildschirmfoto.
Studie 6 (Big Five, v1.8.126): Fragen und Polung gegen die Quelle, Auswertung gegen Handrechnung, Zaehlung der Probefahrt,
Torerkennung (Tor k, zwischen zwei Toren, daneben), Abbruch und Fortsetzen, Stoss an einen Pfosten, Datensatz.
Lernteil (0.7.0, manylaps_lernteil.py): Kurs aller Studien, Rechnung gegen R, Simulationen, Downloads, Pass, erst lesen und dann
spielen, vier Bildschirmgroessen.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from manylaps_lernteil import LERN_JS, lernteil, vorwissen   # noqa: E402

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
  // Seit OmegaSim 2.0.9 wird der Motor live berechnet (AudioWorklet): auch das ist ein Klang.
  if (typeof AudioWorkletNode === 'function') { const A = AudioWorkletNode; window.AudioWorkletNode = class extends A { constructor(c, name, o) { super(c, name, o); window.__klaenge.push('worklet ' + name); } }; }
})();'''
EINST_JS = '''() => ({
  knoepfe: [...document.querySelectorAll('.vf-knoepfe [data-vf]')].filter((b) => getComputedStyle(b).display !== 'none' && !b.hidden).map((b) => b.dataset.vf),
  reifen: !!document.querySelector('.vf-acc-reifen') && getComputedStyle(document.querySelector('.vf-acc-reifen')).display !== 'none',
  tank: !!document.querySelector('.vf-acc-tank') && getComputedStyle(document.querySelector('.vf-acc-tank')).display !== 'none',
  werte: ['setting-fuel-drain', 'setting-tyres', 'setting-announce', 'amb-enable', 'setting-crash-schaden'].map((id) => { const e = document.getElementById(id); return e ? (e.type === 'checkbox' ? e.checked : e.value) : 'fehlt'; }) })'''
# v1.8.136 BESTELLT: "nicht das streckenteil sondern eine sich drehende felge": was das Ladebild der Fahrt (.vf-laden) zeigt.
FELGE_JS = '''(() => {
  window.__lade = { felge: 0, teil: 0, text: '' };
  const pruefen = () => {
    const b = document.querySelector('#ml-lade #ml-lade-felge svg.ml-felge');   // Ladebild beim Start (lade.html)
    if (b && !window.__lade.boot) window.__lade.boot = { speichen: b.querySelectorAll('polygon').length, text: b.textContent.trim() };
    const l = document.querySelector('.vf-laden .lade-dreh');
    if (!l) return;
    if (l.querySelector('svg.ml-felge')) window.__lade.felge++;
    if (l.querySelector('.tp-karte, [class*="lade-teil"]')) window.__lade.teil++;
  };
  new MutationObserver(pruefen).observe(document, { subtree: true, childList: true });
})();'''
ALT = 'function stAdd(name, fn) { ST_TESTS.push({ name, fn }); }'
# Studie 6: Zugriff auf Zustand und reine Funktionen; durch(q) faehrt von 2 Einheiten vor bis 2 hinter die aktuelle Reihe,
# q Einheiten rechts der Mitte (so wie VF.bildHook es mit dem echten Ort tut).
B5_JS = (' b5: () => ml && ml.b5, b5takt: () => ML_B5_TAKT, b5o: () => ML_B5_TOR.o,'
         ' b5durch: (q) => { const R = ml.b5.reihe; const a = [R.x - R.f[0] * 2 + R.r[0] * q, R.y - R.f[1] * 2 + R.r[1] * q],'
         ' b = [R.x + R.f[0] * 2 + R.r[0] * q, R.y + R.f[1] * 2 + R.r[1] * q]; return mlB5Schritt(a, b); },'
         # v1.8.136: nur Englisch (Sprache von OmegaSim, Versuch sie zu wechseln, ManyLaps-Sprache)
         ' sprache: () => ({ lang, ml: mlSpr(), html: document.documentElement.lang, versuch: (() => { setLang("de"); const a = lang; setLang("es"); return [a, lang]; })() }),'
         ' ladehtml: () => ladeAnimationHtml("x"),'
         ' b5abstand: () => [ML_B5_ABSTAND, ML_B5_MELDUNG_MS, ML_B5_KMH], b5tafel: () => mlB5Tafel(), b5item: (i) => mlB5ItemText(ML_B5_ITEMS[i]),'
         ' studien: () => ML_STUDIEN.map((x) => x.id), kal: () => ML_B5_KAL, vcap: () => ML_B5_KMH / TACHO_SCALE * vfPfadK(),'
         # Zaehler der 2-ms-Teilschritte der Fahrphysik: Weg je SIMULIERTER Sekunde (unabhaengig von der Bildrate des Testrechners)
         ' teilzaehler: () => { if (!window.__teil) { window.__teil = { n: 0 }; const o = vfFahrTeilschritt; vfFahrTeilschritt = function () { window.__teil.n++; return o.apply(this, arguments); }; } return window.__teil.n; },'
         ' b5items: () => ML_B5_ITEMS.map((x) => [x.nr, x.f, x.plus, x.en]), b5norm: () => ML_B5_NORM,'
         ' b5werten: (a) => mlB5Werten(a), b5phi: (z) => mlB5Phi(z), b5kal: (k) => mlB5KalFehler(k), b5tor: (q) => mlB5Tor(q),'
         ' kmh: () => vfAnzeigeKmh(physEngine.state.speedKmh), tempo: (v) => { physEngine.state.speedKmh = v; },'
         # v1.8.188: Physik-/Lenk-Pruefung (Masse, Bremse, Reisetempo-Last, Querlenken, Getriebe-Faktor)
         ' phys1: () => ({ mass: physEngine.state.massFactor, bKalt: physEngine.state.brakeKalt, bFade: physEngine.state.brakeFade, b5Leak: !!(VF.P && VF.P._mlB5) }),'
         ' b5gangK: () => ML_B5_GANG_K,'
         ' b5lenk: () => { const kmhW = physEngine.state.speedKmh * (VF.tempoFaktor || 1); const mx = VF.x, my = VF.y, mh = VF.h, md = VF.dyn, mlk = VF.lenkIst;'
         '   VF.x = 0; VF.y = 0; VF.h = 90; VF.dyn = { vy: 0, r: 0 }; VF.lenkIst = 0; let maxN = 0, dy18 = 0;'
         '   for (let i = 0; i < 2000; i++) { steerX = (VF.h < 125 && VF.y < 14) ? 1 : (VF.h > 90.5 ? -1 : 0); vfFahrTeilschritt(0.002, kmhW, physEngine.state, vfHandling(), false);'
         '     maxN = Math.max(maxN, (VF.dyn && VF.dyn.nutzung) || 0); if (!dy18 && VF.y >= 18.8) { dy18 = VF.x; break; } }'
         '   steerX = 0; VF.x = mx; VF.y = my; VF.h = mh; VF.dyn = md; VF.lenkIst = mlk;'
         '   return { maxN: +maxN.toFixed(2), dx18: +dy18.toFixed(1), lUse: +((physEngine.state.longUse || 0).toFixed(2)) }; },'
         # v1.8.136: Gang und Getriebe (Big Five: hoehere Gaenge trotz Tempogrenze, danach das alte Getriebe zurueck)
         ' gang: () => ({ gang: physEngine.state.currentGear + 1, rpm: Math.round(physEngine.state.rpm), r1: physEngine.config.gears[0].ratio, rr: physEngine.config.ratioRef, n: physEngine.config.gears.length })')
# 0.7.0: der Gegner von Studie 3 (auch wenn gerade allein gefahren wird). Startplaetze, dann gut drei Runden direkt gerechnet, waehrend
# der Spieler auf seinem Startplatz im Weg steht: der Gegner faehrt vorbei, bleibt auf der Bahn und haelt sein Tempo.
GEGNER_JS = (' gegner: () => { const V = VF, P = V.pts, alt = V.npcs, I = vfNpcIdeallinie(P, V.nrm), lage = (o, i) => { const j = vfNpcProjizieren(I, o.x, o.y, i, {}); return [j.s, j.q]; };'
             ' vfNpcFest = 1; vfNpcStarten(V.gl, V.startIdx); const N = V.npcs[0], a = lage(V, V.idx), b = lage({ x: N.startX, y: N.startY }, N.startIdx);'
             ' N.P = vfHandlingProfil(Object.assign({}, VF_GT3, { lenkGrad: 21 })); let t = 0, letzt = N.s, neben = 0, quer = 0; const z = [];'
             ' for (let i = 0; i < 60 * 135; i++) { vfNpcVerkehrPlanen(1 / 60); vfNpcSteuern(N, 1 / 60, P, V.nrm); t += 1 / 60; if (N.s < letzt - I.runde / 2) z.push(t); letzt = N.s;'
             ' quer = Math.max(quer, Math.abs(N.qIst)); if (Math.abs(N.qIst) > vfHalbW()) neben += 1 / 60; }'
             ' V.npcs = alt; vfNpcFest = alt.length; const d = ((b[0] - a[0]) % I.runde + 1.5 * I.runde) % I.runde - I.runde / 2;'
             ' return { laengs: d, spieler: a[1], quer: b[1] - a[1], runden: z.slice(1).map((x, i) => x - z[i]), neben, querMax: quer }; }')
# Mini-IPIP: Wortlaut und Polung wie im Schluessel der IPIP-Seite (ipip.ori.org MiniIPIPKey.htm), Reihenfolge des Fragebogens.
B5_SOLL = [(1, 'E', True, 'Am the life of the party.'), (2, 'A', True, "Sympathize with others' feelings."),
           (3, 'C', True, 'Get chores done right away.'), (4, 'N', True, 'Have frequent mood swings.'),
           (5, 'I', True, 'Have a vivid imagination.'), (6, 'E', False, "Don't talk a lot."),
           (7, 'A', False, "Am not interested in other people's problems."),
           (8, 'C', False, 'Often forget to put things back in their proper place.'), (9, 'N', False, 'Am relaxed most of the time.'),
           (10, 'I', False, 'Am not interested in abstract ideas.'), (11, 'E', True, 'Talk to a lot of different people at parties.'),
           (12, 'A', True, "Feel others' emotions."), (13, 'C', True, 'Like order.'), (14, 'N', True, 'Get upset easily.'),
           (15, 'I', False, 'Have difficulty understanding abstract ideas.'), (16, 'E', False, 'Keep in the background.'),
           (17, 'A', False, 'Am not really interested in others.'), (18, 'C', False, 'Make a mess of things.'),
           (19, 'N', False, 'Seldom feel blue.'), (20, 'I', False, 'Do not have a good imagination.')]


def b5_erwartet(ant, norm):
    # Unabhaengige Rechnung (Python, math.erf) fuer den Vergleich mit mlB5Werten.
    import math
    aus = {}
    for f in 'EACNI':
        w = [(a if plus else 6 - a) for (nr, ff, plus, _t), a in zip(B5_SOLL, ant) if ff == f]
        N = norm[f]
        roh = sum(w) / 4.0
        sem = N['SD'] * math.sqrt(1 - N['a'])
        phi = lambda x: 50 * (1 + math.erf((x - N['M']) / N['SD'] / math.sqrt(2)))
        lo, hi = max(1, roh - 1.96 * sem), min(5, roh + 1.96 * sem)
        aus[f] = {'roh': roh, 'z': (roh - N['M']) / N['SD'], 'prozentrang': phi(roh), 'sem': sem, 'ki': [lo, hi], 'ki_prozentrang': [phi(lo), phi(hi)]}
    return aus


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
                        + ' rand: () => { const R = vfRandTexturDaten(), i = (40 * R.w + 4) * 4; return [R.d[i], R.d[i + 1], R.d[i + 2]]; },'
                        + ' zumPortal: () => { ml.schritt = "portal"; mlZeichnen(); },' + LERN_JS + ',' + GEGNER_JS + ',' + B5_JS + ' };')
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
            # v1.8.136 BESTELLT: "Make all of manylaps only available in english": Browser auf Deutsch UND eine gespeicherte
            # deutsche OmegaSim-Sprache (im ManyLaps-Speicher): ManyLaps muss trotzdem Englisch zeigen.
            ctx = br.new_context(viewport={'width': W, 'height': H}, locale='de-DE')
            # v1.8.188 BESTELLT: navigator.webdriver = false vortaeuschen (damit skErsteStartFrage ohne Schutz ausloesen wuerde!)
            # und pruefen, dass #k-frage ("Save times online?"), .k-titel und #k-bg (OmegaSim-Bild) zu KEINEM Zeitpunkt sichtbar sind.
            ctx.add_init_script("""
              try { localStorage.setItem('manylaps:omegasim-lang', 'de'); } catch (e) { }
              try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch (e) { }
              window.__mlFlash = [];
              const _mlVis = (sel) => {
                const el = document.querySelector(sel);
                if (!el || el.hidden) return false;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
              };
              setInterval(() => {
                const f = _mlVis('#k-frage'), ti = _mlVis('.k-titel'), bg = _mlVis('#k-bg');
                if (f || ti || bg) window.__mlFlash.push({ t: Math.round(performance.now()), f, ti, bg });
              }, 50);
            """)
            p = ctx.new_page()
            p.on('request', lambda r: fremd.append(r.method + ' ' + r.url) if (not r.url.startswith(basis) and not r.url.startswith(('data:', 'blob:'))) or r.method not in ('GET', 'HEAD') else None)
            p.on('response', lambda r: fehlt.append(r.url) if r.status == 404 else None)
            p.on('pageerror', lambda e: fehler.append('Seitenfehler: ' + str(e)[:300]))
            p.on('console', lambda m: fehler.append('Konsole: ' + m.text[:200]) if m.type == 'error' and 'ManyLaps: kein Senden' not in m.text else None)
            p.route('**/index.html', lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=html))
            # Klang-Protokoll: welche Datei hinter jedem gestarteten Puffer steckt, und jedes <audio>.play().
            p.add_init_script(KLANG_JS)
            p.add_init_script(FELGE_JS)

            def bild(name, seite=None):
                if a.bilder:
                    (seite or p).screenshot(path=os.path.join(a.bilder, '%02d_%s.png' % (nr[0], name)))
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
            # v1.8.136: gepollt statt fester 0,4 s - aus dem Zwischenspeicher war die Seite unter Last schon vorher fertig
            # (Ladebild in 0,1 s da, gemessen mit pruef/ladebild_pruef.py), und die feste Wartezeit sah es nie.
            lade_da = False
            for _i in range(80):
                try:
                    lade_da = p.evaluate("() => !!document.getElementById('ml-lade')")
                except Exception:
                    lade_da = False
                if lade_da:
                    break
                time.sleep(0.025)
            bild('ladebild')
            p.wait_for_load_state('load')
            # v1.8.188: ueber die 4-s-Frist von skErsteStartFrage warten (mit webdriver=false oben)
            time.sleep(4.5)
            lade_weg = p.evaluate("() => !document.getElementById('ml-lade')")
            # Kein Sprachknopf (ManyLaps und OmegaSim), alles Englisch, ein Wechselversuch bleibt wirkungslos.
            sprache = p.evaluate('() => window.__x.sprache()')
            sprachknoepfe = p.evaluate("""() => ({ ml: document.querySelectorAll('[data-ml-sprache]').length,
                os: [...document.querySelectorAll('#lang-toggle, #setting-sprache')].filter((e) => e.offsetParent !== null || getComputedStyle(e).display !== 'none').length })""")
            portal_text = p.inner_text('#ml-app')
            felge_html = p.evaluate('() => window.__x.ladehtml()')
            anim = p.evaluate('''() => { const d = document.createElement('div'); d.className = 'lade-dreh'; d.innerHTML = '<div class="lade-ebene lade-a"></div>'; document.body.appendChild(d);
                const n = getComputedStyle(d.firstChild).animationName; d.remove(); return n; }''')
            p.emulate_media(reduced_motion='reduce')
            anim_ruhig = p.evaluate('''() => { const d = document.createElement('div'); d.className = 'lade-dreh'; d.innerHTML = '<div class="lade-ebene lade-a"></div>'; document.body.appendChild(d);
                const n = getComputedStyle(d.firstChild).animationName; d.remove(); return n; }''')
            p.emulate_media(reduced_motion='no-preference')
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
            s1_phys = p.evaluate("() => window.__x.phys1()")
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
            gegner_lauf = p.evaluate('() => window.__x.gegner()')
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
            # ---- Studie 6: Big Five (v1.8.126) ----
            b5 = {}
            p.click('[data-ml="portal"]'); p.wait_for_selector('[data-ml="start"][data-studie="bigfive"]', timeout=10000)
            b5['items'] = p.evaluate('() => window.__x.b5items()')
            b5['norm'] = p.evaluate('() => window.__x.b5norm()')
            takt = p.evaluate('() => window.__x.b5takt()'); oeff = p.evaluate('() => window.__x.b5o()')
            # Handrechnung Extraversion (Fragen 1, 6, 11, 16 mit 4, 2, 4, 1; 6 und 16 umgekehrt): (4 + 4 + 4 + 5) / 4 = 4,25;
            # mit M 3,28, SD 0,90, Alpha 0,77: z = 0,97 / 0,90 = 1,078, Phi = 85,9 %; SEM = 0,90 * Wurzel(0,23) = 0,432;
            # Bereich 4,25 +- 0,846 = 3,404 bis 5 (5,096 begrenzt), als Prozentrang 55,5 bis 97,2.
            b5_hand = p.evaluate('() => window.__x.b5werten([4, 3, 3, 3, 3, 2, 3, 3, 3, 3, 4, 3, 3, 3, 3, 1, 3, 3, 3, 3]).E')
            b5['phi'] = p.evaluate('() => [window.__x.b5phi(0), window.__x.b5phi(1.959964), window.__x.b5phi(-1)]')
            b5['kal_fehler'] = p.evaluate('() => [window.__x.b5kal([{ ziel: 1, tor: 1 }, { ziel: 5, tor: 4 }, { ziel: 3, tor: 3 }]), window.__x.b5kal([])]')
            b5['tore'] = p.evaluate('(x) => { const T = x[0], o = x[1], r = []; for (let k = 1; k <= 5; k++) r.push([window.__x.b5tor((k - 3) * T), window.__x.b5tor((k - 3) * T + o / 2 - 0.05), window.__x.b5tor((k - 3) * T - o / 2 + 0.05)]);'
                                    ' return { tore: r, zwischen: [1.5, 2.5, 3.5, 4.5].map((k) => window.__x.b5tor((k - 3) * T)), aussen: [window.__x.b5tor(-3.2 * T), window.__x.b5tor(3.2 * T)] }; }', [takt, oeff])
            p.click('[data-ml="start"][data-studie="bigfive"]')
            p.wait_for_selector('[data-ml-auto="nsx"]', timeout=10000); p.click('[data-ml-auto="saxxon"]'); p.click('[data-ml="weiter"]')
            p.wait_for_selector('[data-ml="b5"]', timeout=10000); bild('b5_info')
            b5['info'] = p.inner_text('#ml-app')
            p.click('[data-ml="b5"]'); fahrt_bereit(); time.sleep(1.5); bild('b5_probefahrt')
            b5['start'] = p.evaluate('''() => { const V = window.__x.vf(), B = window.__x.b5(); const r = document.getElementById('ml-b5').getBoundingClientRect();
                const kn = document.querySelector('.vf-knoepfe'); const kr = kn ? kn.getBoundingClientRect() : null;
                return { frei: V.freiId, links: document.getElementById('ml-b5-tore').dataset.links,
                tafel: document.getElementById('ml-b5').innerText, pfosten: V.dekoKasten.filter((k) => k.mlB5 === 'tor').length, mauern: V.dekoKasten.filter((k) => k.mlB5 === 'mauer').length,
                ziel: B.reihe.ziel, hud: getComputedStyle(document.querySelector('.vf-hud')).display, auto: localStorage.getItem('omegasim-vf-auto'),
                tafelTop: Math.round(r.top), tafelBottom: Math.round(r.bottom), vh: window.innerHeight,
                knBottom: kr ? Math.round(kr.bottom) : 0 }; }''')
            # Echt fahren: Vollgas, das Tempo bleibt begrenzt, das Auto kommt voran.
            x0 = p.evaluate('() => window.__x.vf().x')
            p.evaluate('() => window.__x.teilzaehler()')
            p.keyboard.down('ArrowUp'); time.sleep(4.5)
            xy1 = p.evaluate('() => [window.__x.vf().x, window.__x.vf().y]'); t1 = p.evaluate('() => window.__x.teilzaehler()') * 0.002
            b5['kmh'] = p.evaluate('() => window.__x.kmh()'); b5['weg'] = p.evaluate('() => window.__x.vf().x') - x0
            b5['gang'] = p.evaluate('() => window.__x.gang()')   # v1.8.136
            b5['gang_k'] = p.evaluate('() => window.__x.b5gangK()')   # v1.8.188
            b5['lenk'] = p.evaluate('() => window.__x.b5lenk()')      # v1.8.188
            time.sleep(1.5)
            xy2 = p.evaluate('() => [window.__x.vf().x, window.__x.vf().y]'); t2 = p.evaluate('() => window.__x.teilzaehler()') * 0.002
            b5['v_einh_s'] = ((xy2[0] - xy1[0]) ** 2 + (xy2[1] - xy1[1]) ** 2) ** 0.5 / (t2 - t1)   # Bahneinheiten je s an der Tempogrenze
            b5['abstand'] = p.evaluate('() => window.__x.b5abstand()'); b5['v_cap'] = p.evaluate('() => window.__x.vcap()'); b5['kal_soll'] = p.evaluate('() => window.__x.kal()')
            p.keyboard.up('ArrowUp')
            # Stoss an einen Pfosten (Tor 3, linker Pfosten): das Auto wird herausgeschoben, nichts stuerzt ab.
            b5['stoss'] = p.evaluate('''() => new Promise((ok) => { const V = window.__x.vf(), R = window.__x.b5().reihe, k = V.dekoKasten.filter((x) => x.mlB5 === 'tor')[4];
                V.x = k.x - R.f[0] * 3; V.y = k.y - R.f[1] * 3; V.h = Math.atan2(R.f[0], -R.f[1]) * 180 / Math.PI; window.__x.tempo(0);
                setTimeout(() => ok({ abstand: Math.hypot(V.x - k.x, V.y - k.y), aktiv: !!V.aktiv, phase: window.__x.b5().phase }), 1500); })''')
            p.evaluate('() => { const V = window.__x.vf(), R = window.__x.b5().reihe; V.x = R.x - R.f[0] * 40; V.y = R.y - R.f[1] * 40; window.__x.tempo(0); }')
            time.sleep(0.5)
            # Probefahrt 1, 5, 3 (v1.8.136): Tor 1, dann Tor 2 statt 5 (ein Fehler), dann Abbruch mit Escape und Fortsetzen.
            r1 = p.evaluate('() => window.__x.b5durch(-2 * window.__x.b5takt())')
            r2 = p.evaluate('() => window.__x.b5durch(-1 * window.__x.b5takt())')
            p.keyboard.press('Escape'); p.wait_for_selector('[data-ml="nochmal"]', timeout=20000); bild('b5_abbruch')
            b5['abbruch'] = p.inner_text('#ml-app')
            p.click('[data-ml="nochmal"]'); fahrt_bereit(); time.sleep(0.8)
            b5['fortsetzen'] = p.evaluate('() => ({ kal: window.__x.b5().kal.length, tafel: document.getElementById("ml-b5").innerText })')
            r3 = p.evaluate('() => window.__x.b5durch(-1.5 * window.__x.b5takt())')   # zwischen Tor 1 und 2: dieselbe Aufgabe nochmal
            b5['nach_zwischen'] = p.evaluate('() => ({ kal: window.__x.b5().kal.length, ziel: window.__x.b5().reihe.ziel, tafel: document.getElementById("ml-b5").innerText })')
            p.evaluate('(k) => window.__x.b5durch((k - 3) * window.__x.b5takt())', 3)   # Tor 3: Probefahrt fertig
            b5['durch'] = [r1, r2, r3]
            p.wait_for_function('() => document.getElementById("ml-b5").innerText.includes("Statement 1 of 20")', timeout=20000)
            b5['aussage'] = p.evaluate('() => document.getElementById("ml-b5").innerText')
            bild('b5_aussage')
            b5_ant = [4, 2, 5, 1, 3, 2, 4, 1, 5, 3, 4, 2, 5, 2, 1, 2, 1, 2, 4, 1]
            for i, a_ in enumerate(b5_ant):
                if i == 2:
                    p.evaluate('() => window.__x.b5durch(3.3 * window.__x.b5takt())')   # daneben (aussen): Aussage 3 nochmal
                p.evaluate('(k) => window.__x.b5durch((k - 3) * window.__x.b5takt())', a_)
            # v1.8.136 BESTELLT (f): nach der 20. Antwort steht ein grosses gruenes Zieltor; erst die Durchfahrt beendet die Studie.
            # Erst die Bestaetigung (1,3 s) ablaufen lassen; unter Last kommen Bilder spaet, daher warten statt fester Pause.
            try:
                p.wait_for_function('() => document.getElementById("ml-b5").innerText.includes("finish gate")', timeout=10000)
            except Exception:
                pass   # die Pruefung unten meldet es
            b5['vor_ziel'] = p.evaluate('() => ({ phase: window.__x.b5().phase, finish: window.__x.b5().reihe.finish, tafel: document.getElementById("ml-b5").innerText, aktiv: !!window.__x.vf().aktiv })')
            bild('b5_zieltor')
            p.evaluate('() => window.__x.b5durch(0)')
            b5['nach_ziel'] = p.evaluate('() => ({ phase: window.__x.b5().phase, tafel: document.getElementById("ml-b5").innerText })')
            p.wait_for_selector('[data-ml="portal"]', timeout=20000); time.sleep(0.6); bild('b5_ergebnis')
            b5['ergebnis'] = p.inner_text('#ml-app')
            b5['gang_nach'] = p.evaluate('() => window.__x.gang()')   # v1.8.136: Getriebe nach der Studie
            p.click('[data-ml="portal"]'); time.sleep(1.5); bild('portal_alle')
            karten_bilder = p.evaluate("() => [...document.querySelectorAll('.ml-studie-bild')].map((i) => i.complete && i.naturalWidth > 0)")
            studien_reihe = p.evaluate("() => [...document.querySelectorAll('.ml-studie')].map((e) => e.dataset.studie)")
            portal_alle = p.evaluate("() => document.querySelectorAll('[data-ml=\"meine\"]').length")
            kv = {it['name']: it['value'] for o in ctx.storage_state()['origins'] for it in o['localStorage']}
            fremde_schluessel = [k for k in kv if not k.startswith('manylaps:')]
            rec = json.loads(kv.get('manylaps:manylaps.v1', '[]'))
            blockiert = p.evaluate('() => window.__mlBlockiert')
            flash_liste = p.evaluate('() => window.__mlFlash')
            klaenge = p.evaluate('() => window.__klaenge')
            lade_fahrt = p.evaluate('() => window.__lade')
            felge_boot = lade_fahrt.get('boot')
            # ---- Lernteil (0.7.0): alle Kurse durchgehen, dann im frischen Browser erst lesen und danach spielen ----
            lern = lernteil(p, ordner, rec, bild)
            fremde_schluessel += [it['name'] for o in ctx.storage_state()['origins'] for it in o['localStorage'] if not it['name'].startswith('manylaps:')]

            def vorbereiten(q):
                q.on('request', lambda r: fremd.append(r.method + ' ' + r.url) if (not r.url.startswith(basis) and not r.url.startswith(('data:', 'blob:'))) or r.method not in ('GET', 'HEAD') else None)
                q.on('response', lambda r: fehlt.append(r.url) if r.status == 404 else None)
                q.on('pageerror', lambda e: fehler.append('Seitenfehler (Vorwissen): ' + str(e)[:300]))
                q.on('console', lambda m: fehler.append('Konsole (Vorwissen): ' + m.text[:200]) if m.type == 'error' and 'ManyLaps: kein Senden' not in m.text else None)
                q.route('**/index.html', lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=html))
            lern += vorwissen(br, basis, vorbereiten, bild)
            br.close()
    finally:
        srv.terminate()
    probleme = list(lern)
    if fremd:
        probleme.append('Anfragen nach aussen oder Senden: %s' % fremd[:5])
    if fehlt:
        probleme.append('fehlende Dateien (404): %s' % fehlt[:10])
    if fehler:
        probleme.append('Fehler: %s' % fehler[:5])
    if fremde_schluessel:
        probleme.append('Speicherschluessel ausserhalb von manylaps: %s' % fremde_schluessel[:5])
    if karten_bilder != [True] * 6:
        probleme.append('Bilder der Studienkarten: %r' % karten_bilder)
    if len(rec) != 7:
        probleme.append('%d Datensaetze statt 7' % len(rec))
    else:
        d = rec[0]
        a_, g_ = rec[2], rec[3]
        z_, w_ = rec[4], rec[5]
        # Studie 4: Zielzeit
        if z_.get('studie') != 'ziel' or z_.get('bedingung') not in ('bestes', 'ziel'):
            probleme.append('Ziel-Datensatz: %r' % {k: z_.get(k) for k in ('studie', 'bedingung')})
        elif z_['bedingung'] == 'ziel':
            if z_.get('ziel_s') != 54 or '54' not in ziel_info or 'goal 54 s' not in ziel_hud or 'in 2 of 3 laps' not in ziel_ergebnis:
                probleme.append('Zielzeit: %r, Info %r, HUD %r' % (z_.get('ziel_s'), ziel_info, ziel_hud))
        else:
            if z_.get('ziel_s') is not None or 'Do your best' not in ziel_info or 'goal' in ziel_hud or 'none (do your best)' not in ziel_ergebnis:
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
            if 'You now drive this car.' not in wahl_info or '80 of 100' not in wahl_ergebnis or 'swapped' not in wahl_ergebnis:
                probleme.append('Wahl-Texte fehlen')
            if 'Your rating before' in wahl_ergebnis or 'Your rating before' in ziel_ergebnis:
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
            hinweis = 'A second car drives with you.' if g_['bedingung'] == 'gegner' else 'You drive the three laps alone.'
            if hinweis not in gegner_info:
                probleme.append('Hinweis zur Bedingung fehlt')
        G_ = gegner_lauf
        if abs(G_['laengs']) > 1.5 or abs(G_['spieler']) > 0.5 or not 6 < G_['quer'] < 8:
            probleme.append('Startplaetze in Studie 3: Gegner %.1f laengs, %.1f quer, Spieler %.1f quer' % (G_['laengs'], G_['quer'], G_['spieler']))
        if len(G_['runden']) < 2 or any(abs(x - 42.4) > 0.6 for x in G_['runden']) or G_['neben'] > 0:
            probleme.append('Gegner von Studie 3: Runden %r statt 42,4 s, %.1f s neben der Bahn' % ([round(x, 2) for x in G_['runden']], G_['neben']))
        if portal_alle != 6:
            probleme.append('Portal zeigt %r Studien mit Ergebnis statt 6' % portal_alle)
        # Studie 6: Big Five
        soll_items = [list(x) for x in B5_SOLL]
        if b5['items'] != soll_items:
            probleme.append('Big Five Fragen/Polung: %r' % [x for x, y in zip(b5['items'], soll_items) if x != y][:3])
        hand = {'roh': 4.25, 'z': 1.078, 'prozentrang': 85.9, 'sem': 0.432, 'ki': [3.404, 5], 'ki_prozentrang': [55.5, 97.2]}
        if b5_hand != hand:
            probleme.append('Big Five Handrechnung E: %r statt %r' % (b5_hand, hand))
        if abs(b5['phi'][0] - 0.5) > 1e-7 or abs(b5['phi'][1] - 0.975) > 1e-6 or abs(b5['phi'][2] - 0.158655) > 1e-6:
            probleme.append('Phi: %r' % b5['phi'])
        if b5['kal_fehler'] != [1, 0]:
            probleme.append('Probefahrt-Fehler gezaehlt: %r' % b5['kal_fehler'])
        T = b5['tore']
        if T['tore'] != [[k, k, k] for k in range(1, 6)] or T['zwischen'] != [0, 0, 0, 0] or T['aussen'] != [0, 0]:
            probleme.append('Torerkennung: %r' % T)
        st_ = b5['start']
        if st_['frei'] != 'mlkorridor' or st_['links'] != 'ja' or 'Drive through gate 1' not in st_['tafel'] or st_['pfosten'] != 10 or st_['mauern'] < 100 or st_['ziel'] != 1 or st_['hud'] != 'none' or st_['auto'] != 'saxxon':
            probleme.append('Big Five Start: %r' % st_)
        # v1.8.188 BESTELLT: Aussage unten am Schirm (kein Konflikt mit Vollbild-Hinweis/Knopfleiste oben)
        if not (st_['tafelTop'] > st_['vh'] * 0.5 and st_['tafelTop'] > max(120, st_['knBottom'] + 40) and st_['tafelBottom'] <= st_['vh']):
            probleme.append('Big Five Tafel nicht unten oder ueberlappt oben: %r' % {k: st_[k] for k in ('tafelTop', 'tafelBottom', 'vh', 'knBottom')})
        if flash_liste:
            probleme.append('OmegaSim-Popup (#k-frage) oder Titelbild (#k-titel/#k-bg) sichtbar trotz ManyLaps: %r' % flash_liste[:5])
        if s1_phys['mass'] != 1 or s1_phys['bKalt'] != 0 or s1_phys['bFade'] != 0 or s1_phys['b5Leak']:
            probleme.append('Studie 1 Physik-Einstellung fehlerhaft: %r' % s1_phys)
        # v1.8.136 BESTELLT (a, b, f, h)
        if b5['kal_soll'] != [1, 5, 3]:
            probleme.append('Probefahrt nicht 1, 5, 3: %r' % b5['kal_soll'])
        if studien_reihe[0] != 'bigfive' or sorted(studien_reihe) != sorted(['btae', 'anker', 'gegner', 'ziel', 'wahl', 'bigfive']):
            probleme.append('Big Five nicht als erste Karte im Portal: %r' % studien_reihe)
        # v1.8.188 Reihenabstand: deutlich naeher als vorher (110, davor 150), etwa 2,0-3,0 s je Reihe bei Reisetempo; Aussage sofort sichtbar.
        abst, meld_ms, kmh_max = b5['abstand']
        v_cap = b5['v_cap']   # Einheiten je s bei Reisetempo (ML_B5_KMH, vfPfadK)
        reihe_s = abst / v_cap if v_cap > 1 else 0
        if not (55 <= abst <= 85) or not (2.0 <= reihe_s <= 3.2):
            probleme.append('Reihenabstand %r Einheiten, %.1f Einheiten/s: %.2f s je Reihe (erwartet 55..85 Einheiten, 2,0..3,2 s)' % (abst, v_cap, reihe_s))
        print('Big Five: Reihenabstand %r Einheiten, %.1f Einheiten/s, %.2f s je Reihe' % (abst, v_cap, reihe_s))
        if b5['vor_ziel']['phase'] != 'ziel' or b5['vor_ziel']['finish'] is not True or not b5['vor_ziel']['aktiv'] or 'finish gate' not in b5['vor_ziel']['tafel']:
            probleme.append('Zieltor nach der 20. Antwort: %r' % b5['vor_ziel'])
        if b5['nach_ziel']['phase'] != 'fertig':
            probleme.append('Zieltor: Durchfahrt beendet die Studie nicht: %r' % b5['nach_ziel'])
        if not (b5['kmh'] <= kmh_max + 2) or not (b5['weg'] > 1):
            probleme.append('Big Five Fahrt: %r km/h (max %r), Weg %r' % (b5['kmh'], kmh_max, b5['weg']))
        # v1.8.136/188: hoehere Gaenge genutzt, sanfter Regler (longUse < 0,5 bei Reisetempo), sauberes Lenken ohne Untersteuern, Getriebe danach zurueck.
        g5, gn, gk = b5['gang'], b5['gang_nach'], b5['gang_k']
        if not (g5['gang'] >= 3 and g5['rpm'] < 8800 and g5['r1'] > 5):
            probleme.append('Big Five Gang an der Tempogrenze: %r' % g5)
        if not (gn['r1'] < 5 and abs(gn['rr'] - g5['rr'] / gk) < 1e-9 and gn['n'] == g5['n']):
            probleme.append('Big Five Getriebe danach nicht zurueck: %r / %r (k=%r)' % (gn, g5, gk))
        lk = b5['lenk']
        if not (lk['dx18'] > 0 and lk['dx18'] < 50 and lk['maxN'] < 1.05 and lk['lUse'] < 0.5):
            probleme.append('Big Five Lenken/Regler auffaellig: %r' % lk)
        if not b5['stoss']['aktiv'] or b5['stoss']['abstand'] < 3.5 or b5['stoss']['phase'] != 'kal':
            probleme.append('Stoss an den Pfosten: %r' % b5['stoss'])
        if b5['durch'] != [1, 2, 0] or b5['fortsetzen']['kal'] != 2 or 'Practice run 3 of 3' not in b5['fortsetzen']['tafel'] or 'Drive through gate 3' not in b5['fortsetzen']['tafel']:
            probleme.append('Probefahrt/Fortsetzen: %r %r' % (b5['durch'], b5['fortsetzen']))
        if b5['nach_zwischen']['kal'] != 2 or b5['nach_zwischen']['ziel'] != 3 or 'Missed' not in b5['nach_zwischen']['tafel']:
            probleme.append('Zwischen zwei Toren nicht wiederholt: %r' % b5['nach_zwischen'])
        if 'the big five by car' not in b5['abbruch'].lower() or 'Statement 1 of 20' not in b5['aussage'] or 'Practice run: 2 of 3 correct' not in b5['aussage'] or 'I am the life of the party.' not in b5['aussage']:
            probleme.append('Big Five Texte: %r / %r' % (b5['abbruch'][:80], b5['aussage']))
        b_ = rec[6]
        d5 = b_.get('b5') or {}
        if b_.get('studie') != 'bigfive' or b_.get('gewertet') is not True or b_.get('abbrueche') != 1 or b_.get('strecke') != 'mlkorridor' or b_.get('auto') != 'saxxon':
            probleme.append('Big-Five-Datensatz: %r' % {k: b_.get(k) for k in ('studie', 'gewertet', 'abbrueche', 'strecke', 'auto')})
        if d5.get('antworten') != b5_ant or d5.get('probefahrt_fehler') != 1 or d5.get('probefahrt_daneben') != 1 \
                or [x['tor'] for x in d5.get('probefahrt', [])] != [1, 2, 3] or [x['ziel'] for x in d5.get('probefahrt', [])] != [1, 5, 3] \
                or d5.get('wiederholungen') != [0, 0, 1] + [0] * 17 or len(d5.get('zeiten_ms') or []) != 20:
            probleme.append('Big-Five-Antworten: %r' % {k: d5.get(k) for k in ('antworten', 'probefahrt', 'probefahrt_fehler', 'probefahrt_daneben', 'wiederholungen')})
        erw = b5_erwartet(b5_ant, b5['norm'])
        for fk, e in erw.items():
            w = (d5.get('werte') or {}).get(fk) or {}
            for k in ('roh', 'z', 'sem'):
                if abs((w.get(k) or 0) - e[k]) > 0.0011:
                    probleme.append('Big Five %s %s: %r statt %.4f' % (fk, k, w.get(k), e[k]))
            if abs((w.get('prozentrang') or 0) - e['prozentrang']) > 0.051:
                probleme.append('Big Five %s Prozentrang: %r statt %.2f' % (fk, w.get('prozentrang'), e['prozentrang']))
            for j in (0, 1):
                if abs(((w.get('ki') or [0, 0])[j]) - e['ki'][j]) > 0.0011 or abs(((w.get('ki_prozentrang') or [0, 0])[j]) - e['ki_prozentrang'][j]) > 0.051:
                    probleme.append('Big Five %s Bereich: %r / %r' % (fk, w.get('ki'), w.get('ki_prozentrang')))
        if d5.get('norm', {}).get('geprueft') is not True or (d5.get('norm', {}).get('werte') or {}).get('E') != {'M': 3.28, 'SD': 0.9, 'a': 0.77}:
            probleme.append('Normwerte nicht die aus Donnellan et al. (2006), Tabelle 1, Studie 1: %r' % d5.get('norm'))
        for wort in ('2 of 3 gates correct', 'Extraversion', 'Agreeableness', 'Conscientiousness', 'Neuroticism', 'Intellect/Imagination', 'Percentile', '95% range', 'first-year'):
            if wort not in b5['ergebnis']:
                probleme.append('Big-Five-Ergebnis ohne %r' % wort)
        if '\u00b7' in b5['ergebnis'] or '\u2014' in b5['ergebnis'] or '\u2013' in b5['ergebnis'] or '\u2013' in b5['info']:
            probleme.append('Mittelpunkt oder Gedankenstrich im Big-Five-Text')
        # (vor 0.4 standen die folgenden Pruefungen versehentlich unter der Ladebild-Bedingung und liefen nie)
        if rec[1].get('gewertet') is not False:
            probleme.append('zweiter Durchgang gewertet')
        if 'This run does not count' not in zweiter:
            probleme.append('zweiter Durchgang ohne Hinweis')
        if not (1000 <= (d.get('uebung_ms') or 0) <= 4000):
            probleme.append('Uebungsrunde ueber die Ziel-Kette: %r ms' % d.get('uebung_ms'))
        soll = {'studie': 'btae', 'alter': 34, 'geschlecht': 'w', 'auto': 'nsx', 'einschaetzung_vorher': 72, 'einschaetzung_nachher': 61,
                'runden_ms': [68100, 66543, 67012], 'beste_ms': 66543, 'mittel_ms': 67218,
                'abbrueche': 1, 'fahrbahn': 'asphalt', 'randsteine': 'beidseitig', 'gewertet': True, 'gesendet': False}
        for k, v in soll.items():
            if d.get(k) != v:
                probleme.append('Datensatz %s = %r statt %r' % (k, d.get(k), v))
        # 0.7.0: neue Felder. Vor diesen Laeufen war keine Erklaerung offen.
        for r_ in rec:
            if r_.get('vorwissen') is not False or r_.get('kurse_vorher') != 0 or not isinstance(r_.get('grafik_stufe'), int) or not (r_.get('bilder_s') is None or 0 < r_.get('bilder_s') < 400):
                probleme.append('neue Felder %s: %r' % (r_.get('studie'), {k: r_.get(k) for k in ('vorwissen', 'kurse_vorher', 'grafik_stufe', 'bilder_s')}))
        if not str(d.get('code', '')).startswith('ML-'):
            probleme.append('Code %r' % d.get('code'))
    # v1.8.136 BESTELLT: "Make all of manylaps only available in english"
    if sprache['lang'] != 'en' or sprache['ml'] != 'en' or sprache['html'] != 'en' or sprache['versuch'] != ['en', 'en']:
        probleme.append('Sprache nicht nur Englisch: %r' % sprache)
    if sprachknoepfe != {'ml': 0, 'os': 0}:
        probleme.append('Sprachknopf sichtbar: %r' % sprachknoepfe)
    if re.search(r'[äöüÄÖÜß]', portal_text + ' ' + zweiter + ' ' + b5['info'] + ' ' + b5['ergebnis'] + ' ' + b5['aussage'] + ' ' + gegner_info + ' ' + wahl_info + ' ' + ziel_ergebnis):
        probleme.append('Deutsche Umlaute in den Texten (Sprache nicht nur Englisch)')
    if any(r_.get('sprache') != 'en' for r_ in rec):
        probleme.append('Datensatz mit Sprache %r statt en' % [r_.get('sprache') for r_ in rec])
    if not felge_boot or felge_boot['speichen'] < 10 or felge_boot['text']:
        probleme.append('Ladebild beim Start ohne Felge (mindestens 10 Speichenformen, kein Text): %r' % felge_boot)
    if 'ml-felge' not in felge_html or 'lade-a' not in felge_html or 'tp-karte' in felge_html:
        probleme.append('Ladeanimation (ladeAnimationHtml) zeigt keine Felge: %r' % felge_html[:120])
    if anim != 'ladeDreh' or anim_ruhig != 'none':
        probleme.append('Felge dreht sich nicht (%r) oder steht bei reduzierter Bewegung nicht still (%r)' % (anim, anim_ruhig))
    if lade_fahrt['felge'] < 1 or lade_fahrt['teil']:
        probleme.append('Ladebild der Fahrt: Felge %d mal, Streckenteil %d mal gesehen' % (lade_fahrt['felge'], lade_fahrt['teil']))
    if not lade_da or not lade_weg:
        probleme.append('Ladebild: da %r, danach weg %r' % (lade_da, lade_weg))
    # Nur Klaenge des Autos: Vulture-Motor (c5r/sd_v5r) mit Start, Schalten, Bremse, Reifen, Gelaende, Aufprall, Auspuff.
    auto = re.compile(r'/audio/(c5r_|sd_v5r_|shift_|brake_squeal|tyre_squeal|sd_offroad|crash_|sd_crash_|sd_backfire)')
    # Gerechnete Puffer (ohne Datei) zaehlen, wenn sie aus den Klaengen des Autos kommen: Motor-Extras, Schaltschlag,
    # Reifen, Bremse, Gelaende, Randstein, Aufprall.
    gerechnet = re.compile(r'^puffer-ohne-datei .*(startSampleEngineIn|updateEngineSound|extrasTick|playShiftSound|xSchaltSchlag|xKnall|xAbblasen|'
                           r'setTyreSqueal|setBrakeSqueal|setOffroad|randsteinKlang|vfRattern|vfRandsteinTon|playCrash)')
    fremde_klaenge = sorted({k for k in klaenge if not auto.search(k) and not gerechnet.search(k) and k != 'worklet omegasim-motor'})
    if fremde_klaenge:
        probleme.append('Klaenge, die nicht vom Auto sind: %s' % fremde_klaenge[:8])
    # Motor: live berechnet (seit OmegaSim 2.0.9) oder als Ersatz die Schleifen (Datei des Vulture-Motors, Proben aus startSampleEngineIn).
    if not any(k == 'worklet omegasim-motor' or 'c5r_' in k or 'sd_v5r_' in k or 'startSampleEngineIn' in k for k in klaenge):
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
    if motto.strip() != 'ManyLaps: Play a virtual racing game for science!':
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
    print('Gegner von Studie 3: %.1f laengs, %.1f quer neben dem Spieler, Runden %s s' % (gegner_lauf['laengs'], gegner_lauf['quer'], ' '.join('%.2f' % x for x in gegner_lauf['runden'])))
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
