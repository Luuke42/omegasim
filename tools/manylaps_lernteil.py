# -*- coding: utf-8 -*-
"""ManyLaps: Pruefung des Lernteils ("What was it about?", Seiten hinter den Studien, seit 0.7.0).

Wird von manylaps_test.py aufgerufen, nachdem alle sechs Studien gespielt sind:
  lernteil(p, ordner, rec, bild)   Kurs aller Studien (sechs Schritte, alle Knoepfe), Rechnung gegen die Werte aus R
                                   (study/reference_values.json), Downloads, Woerter, Pass, Lauf loeschen; gibt Probleme zurueck
  vorwissen(...)                   frischer Browser: erst lesen, dann spielen zaehlt nicht
Geprueft wird auch das Aussehen, soweit es messbar ist: nichts ragt hinaus (vier Bildschirmgroessen), in keinem Bild liegen
zwei Beschriftungen uebereinander, keine leeren oder kaputten Zahlen, nur Englisch, keine Gedankenstriche im Fliesstext.
"""
import json
import os
import re
import time

STUDIEN = {'btae': 'btae', 'anker': 'anchoring', 'gegner': 'competition', 'ziel': 'goal-setting', 'wahl': 'illusion-of-control', 'bigfive': 'big-five'}
GROESSEN = [(412, 915), (360, 740), (915, 412)]   # Handy hoch, kleines Handy hoch, Handy quer
# Zugriff fuer den Test (kommt in window.__x).
LERN_JS = (' lern: { loesung: (id) => MLW_KURS[id].prognose.loesung, quiz: (id) => MLW_KURS[id].quiz.map((q) => q.a.map((x) => !!x[1])),'
           ' E: (id) => mlwDaten(id).E, wissen: () => mlwWissen(), grund: (id) => mlwNichtGewertet(id), vor: (id) => mlwVorwissen(id), gelernt: (id) => MLW_KURS[id].gelernt[0],'
           ' zufall: (n) => { mlw.zufall = mlsZufall(n); mlw.sim = {}; },'
           ' inhalt: () => ({ woerter: Object.keys(MLW_WOERTER), quellen: Object.keys(MLW_QUELLEN), kurse: Object.keys(MLW_KURS).map((id) => ({ id, quellen: MLW_KURS[id].quellen, antworten: MLW_KURS[id].quiz.map((q) => q.a.map((x) => [x[0], x[1], x[2]])) })) }),'
           # Simulationen ohne Oberflaeche, viele Male: stimmen die Aussagen im Text (Macht, Fehlalarme, Streuung)?
           ' viele: () => { mlw.zufall = mlsZufall(4711); const m = (a) => a.reduce((x, y) => x + y, 0) / a.length, sd = (a) => { const q = m(a); return Math.sqrt(m(a.map((x) => (x - q) * (x - q)))); }, wieder = (n, f) => Array.from({ length: n }, f);'
           '   const G = (n, wahr) => m(wieder(30, () => { const s = { n, wahr }; MLW_SIM.gegner.laufen(s); return s.treffer; }));'
           '   return { macht20: G(20, "ja"), macht150: G(150, "ja"), alarm20: G(20, "nein"), alarm150: G(150, "nein"), streu10: sd(wieder(3000, () => MLW_SIM.btae.studie(10))), streu200: sd(wieder(1000, () => MLW_SIM.btae.studie(200))),'
           '     gedruckt: m(wieder(30, () => { const s = {}; MLW_SIM.wahl.runde(s); return s.erst.filter((x) => x.p < 0.05).length; })) }; } }')
# Alles, was sich auf einer Seite messen laesst.
MASS_JS = r'''() => {
  const app = document.getElementById('ml-app'), karte = app.querySelector('.ml-karte'), kopie = karte.cloneNode(true);
  kopie.querySelectorAll('.mlw-quellen, textarea').forEach((e) => e.remove());
  const hinaus = [...app.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > app.clientWidth + 1 || r.left < -1) && !e.closest('.mlw-tabelle') && !e.closest('.ml-studie-bild'); }).slice(0, 3).map((e) => e.tagName + '.' + (e.className.baseVal === undefined ? e.className : e.className.baseVal));
  const stoss = [], rand = [];
  app.querySelectorAll('.mlw-bild').forEach((f) => {
    const svg = f.querySelector('svg'); if (!svg) return;
    const W = +svg.getAttribute('width'), H = +svg.getAttribute('height'), T = [...svg.querySelectorAll('text')].map((t) => { const b = t.getBBox(); return { s: t.textContent, x: b.x, y: b.y + 3, r: b.x + b.width, u: b.y + b.height - 3 }; });
    T.forEach((a, i) => { if (a.x < -1 || a.r > W + 1 || a.y < -1 || a.u > H + 1) rand.push(f.dataset.bild + ': ' + a.s); T.slice(i + 1).forEach((c) => { if (Math.min(a.r, c.r) - Math.max(a.x, c.x) > 1 && Math.min(a.u, c.u) - Math.max(a.y, c.y) > 1) stoss.push(f.dataset.bild + ': "' + a.s + '" / "' + c.s + '"'); }); });
  });
  return { text: kopie.textContent, breite: app.scrollWidth - app.clientWidth, hinaus, stoss: stoss.slice(0, 3), rand: rand.slice(0, 3),
    bilder: [...app.querySelectorAll('.mlw-bild')].map((f) => [f.dataset.bild, !f.hidden && !!f.querySelector('svg')]), h1: [...app.querySelectorAll('h1')].map((h) => h.textContent),
    ohneName: [...app.querySelectorAll('button, a')].filter((e) => !e.textContent.trim() && !e.getAttribute('aria-label')).length };
}'''


def texte_pruefen(ort, m):
    pr, t = [], m['text']
    for name, muster in (('kaputte Zahl oder Vorlage', r'NaN|undefined|\bnull\b|Infinity|\[\[|\]\]|\*\*|\{[a-z]\}|\?\?'), ('Mittelpunkt oder Gedankenstrich', '[·–—]'),
                         ('Umlaut', '[äöüÄÖÜß]'), ('Leerzeichen vor %', r'(?<!\.\.\.)[0-9] %')):
        f = re.search(muster, t)
        if f:
            pr.append('%s: %s: %r' % (ort, name, t[max(0, f.start() - 30):f.end() + 20]))
    if m['breite'] > 0 or m['hinaus']:
        pr.append('%s: ragt hinaus (%d px): %s' % (ort, m['breite'], m['hinaus']))
    if m['stoss']:
        pr.append('%s: Beschriftungen uebereinander: %s' % (ort, m['stoss']))
    if m['rand']:
        pr.append('%s: Beschriftung abgeschnitten: %s' % (ort, m['rand']))
    if not all(da for _n, da in m['bilder']):
        pr.append('%s: Bild fehlt: %s' % (ort, m['bilder']))
    if len(m['h1']) != 1:
        pr.append('%s: %d Hauptueberschriften' % (ort, len(m['h1'])))
    if m['ohneName']:
        pr.append('%s: Knopf ohne Namen' % ort)
    return pr


def zahlen_pruefen(E, R, sid):
    """Rechnung im Browser gegen reference_values.json (aus R)."""
    r, pr = R[STUDIEN[sid]], []

    def nah(name, a, b, tol=1e-6):
        if a is None or b is None or abs(a - b) > tol * max(1e-9, abs(b)):
            pr.append('Rechnung %s %s: %r statt %r (R)' % (sid, name, a, b))
    nah('alle', E['alle'], r['rows']); nah('n', E['n'], r['n']); nah('t', E['t'], r['t']); nah('p', E['p'], r['p'], 1e-5)
    if [s[1] for s in E['schritte']] != r['steps']:
        pr.append('Aussortiert %s: %r statt %r' % (sid, E['schritte'], r['steps']))
    if sid == 'btae':
        nah('Mittel', E['mittel'], r['mean']); nah('unten', E['ki'][0], r['ci'][0]); nah('oben', E['ki'][1], r['ci'][1]); nah('Fehler vorher', E['fehlerVorher'], r['h2']['before']); nah('Fehler nachher', E['fehlerNachher'], r['h2']['after'])
    elif sid in ('anker', 'wahl'):
        nah('Unterschied', E['diff'], r['diff']); nah('unten', E['ki'][0], r['ci'][0]); nah('oben', E['ki'][1], r['ci'][1]); nah('d', E['d'], r['d'])
        if sid == 'wahl':
            nah('Tausch gewaehlt', E['tausch']['gewaehlt'], r['swap_chosen']); nah('Tausch Los', E['tausch']['zugelost'], r['swap_drawn'])
    else:
        nah('Prozent', E['prozent'], r['percent']); nah('unten', E['kiProzent'][0], r['ci_percent'][0]); nah('oben', E['kiProzent'][1], r['ci_percent'][1])
        nah('roh', E['rohProzent'], r['raw_percent']); nah('roh unten', E['rohKiProzent'][0], r['raw_ci_percent'][0]); nah('roh oben', E['rohKiProzent'][1], r['raw_ci_percent'][1], 1e-5)
    return pr


def lernteil(p, ordner, rec, bild):
    pr, start = [], p.viewport_size
    R = json.load(open(os.path.join(ordner, 'study', 'reference_values.json'), encoding='utf-8'))

    def messen(ort, alle_groessen=False):
        for w, h in [(start['width'], start['height'])] + (GROESSEN if alle_groessen else []):
            if p.viewport_size != {'width': w, 'height': h}:
                p.set_viewport_size({'width': w, 'height': h}); time.sleep(0.3)
            pr.extend(texte_pruefen('%s (%dx%d)' % (ort, w, h), p.evaluate(MASS_JS)))
        if alle_groessen:
            p.set_viewport_size(start); time.sleep(0.3)

    def zum_portal():
        p.evaluate("() => window.__x.zumPortal()"); p.wait_for_selector('.ml-motto', timeout=10000)

    # ---- Inhalte: Woerter, Quellen, genau eine richtige Antwort je Frage ----
    I = p.evaluate('() => window.__x.lern.inhalt()')
    for k in I['kurse']:
        fehlt = [q for q in k['quellen'] if q not in I['quellen']]
        if fehlt:
            pr.append('Quelle fehlt: %s %s' % (k['id'], fehlt))
        for i, a in enumerate(k['antworten']):
            if len(a) != 3 or sum(1 for x in a if x[1]) != 1 or any(not x[2] for x in a):
                pr.append('Frage %d von %s: nicht genau eine richtige Antwort oder Rueckmeldung fehlt' % (i + 1, k['id']))
    if len(I['kurse']) != 6:
        pr.append('Kurse: %r' % [k['id'] for k in I['kurse']])
    V = p.evaluate('() => window.__x.lern.viele()')
    for k, lo, hi in (('macht20', 26, 38), ('macht150', 90, 98), ('alarm20', 3, 7), ('alarm150', 3, 7), ('streu10', 5.5, 6.5), ('streu200', 1.2, 1.5), ('gedruckt', 3, 7)):
        if not lo <= V[k] <= hi:
            pr.append('Simulation %s: %.2f (erwartet %s bis %s)' % (k, V[k], lo, hi))
    p.evaluate('() => window.__x.lern.zufall(7)')

    # ---- Portal nach dem Spielen ----
    zum_portal(); messen('Portal', True)
    if p.locator('.ml-studie [data-mlw="kurs"]').count() != 6 or p.locator('.mlw-karten [data-mlw="seite"]').count() != 4:
        pr.append('Portal: Knoepfe des Lernteils: %d Kurse, %d Seiten' % (p.locator('.ml-studie [data-mlw="kurs"]').count(), p.locator('.mlw-karten [data-mlw="seite"]').count()))

    # ---- Kurs jeder Studie ----
    for sid, sordner in STUDIEN.items():
        ort = 'Kurs ' + sid
        zum_portal(); p.click('.ml-studie [data-mlw="kurs"][data-studie="%s"]' % sid); p.wait_for_selector('#mlw-prognose', timeout=10000)
        # Schritt 1: erst selbst schaetzen, die Loesung steht vorher nirgends
        loesung = p.evaluate('(id) => window.__x.lern.loesung(id)', sid)
        if p.locator('#mlw-loesung').count() or p.locator('#mlw-nach').count():
            pr.append(ort + ': Loesung schon vor der eigenen Schaetzung sichtbar')
        messen(ort + ' 1 vorher', True)
        p.evaluate("() => { const r = document.getElementById('mlw-prognose'); r.value = r.max; r.dispatchEvent(new Event('input', { bubbles: true })); }")
        p.click('[data-mlw="raten"]'); p.wait_for_selector('#mlw-loesung', timeout=5000)
        if p.inner_text('#mlw-loesung') != loesung:
            pr.append(ort + ': Loesung %r statt %r' % (p.inner_text('#mlw-loesung'), loesung))
        messen(ort + ' 1', True); bild('lern_%s_1' % sid)
        for n in (2, 3, 4, 5, 6):
            p.click('.mlw-weiter [data-mlw="schritt"][data-n="%d"]' % n)
            p.wait_for_function("() => !document.getElementById('ml-app').innerText.includes('Loading the numbers')", timeout=20000)
            if p.evaluate("() => document.getElementById('ml-app').scrollTop") > 1:
                pr.append('%s %d: Seite beginnt nicht oben' % (ort, n))
            messen('%s %d' % (ort, n), True); bild('lern_%s_%d' % (sid, n))
            if n == 2 and 'You have not played' in p.inner_text('#ml-app'):
                pr.append(ort + ' 2: eigener Lauf fehlt')
            if n == 3 and sid != 'bigfive':
                pr.extend(zahlen_pruefen(p.evaluate('(id) => window.__x.lern.E(id)', sid), R, sid))
                if 'Simulated data' not in p.inner_text('#ml-app') or p.locator('a[href="study/%s/preregistration.html"]' % sordner).count() != 1:
                    pr.append(ort + ' 3: Hinweis auf simulierte Daten oder Plan fehlt')
            if n == 4:
                # alle Knoepfe der Simulation, zweimal (dann auch in den Zustaenden nach "1,000 times" und so weiter)
                for runde in (1, 2):
                    knoepfe = p.evaluate("() => [...document.querySelectorAll('#mlw-sim [data-mlw]')].map((b) => [b.dataset.mlw, b.dataset.art || '', b.dataset.wert || ''])")
                    if sid == 'wahl':
                        knoepfe = [['sim', '', '']] * 4
                    for a, art, wert in knoepfe:
                        s = '#mlw-sim [data-mlw="%s"]' % a + ('[data-art="%s"]' % art if art else '') + ('[data-wert="%s"]' % wert if wert else '')
                        if p.locator(s).count() == 0 or a == 'wort':
                            continue
                        p.click(s + ' >> nth=0')
                        if not p.locator('#mlw-sim .mlw-ergebnis').inner_text().strip():
                            pr.append('%s 4: kein Ergebnis nach %s %s' % (ort, art, wert))
                        messen('%s 4 nach %s %s (Runde %d)' % (ort, art or a, wert, runde))
                messen(ort + ' 4 am Ende', True); bild('lern_%s_4b' % sid)
            if n == 5:
                r = [x for x in rec if x['studie'] == sid][0]
                with p.expect_download(timeout=15000) as dl:
                    p.click('[data-mlw="csv"]')
                zeilen = open(dl.value.path(), encoding='utf-8').read().strip().split('\n')
                if sid != 'bigfive':
                    kopf = open(os.path.join(ordner, 'study', sordner, 'mock_data.csv'), encoding='utf-8').readline().strip()
                    if zeilen[0] != kopf:
                        pr.append('%s: CSV-Kopf %r statt %r' % (ort, zeilen[0], kopf))
                w = dict(zip([x.strip('"') for x in zeilen[0].split(',')], [x.strip('"') for x in zeilen[1].split(',')]))
                if len(zeilen) != 2 or w.get('code') != r['code'] or w.get('gewertet') != 'TRUE' or (sid != 'bigfive' and w.get('runde1_ms') != str(r['runden_ms'][0])):
                    pr.append('%s: CSV-Zeile %r' % (ort, zeilen[1:]))
                with p.expect_download(timeout=15000) as dl:
                    p.click('[data-mlw="json"]')
                if json.load(open(dl.value.path(), encoding='utf-8')) != r or not dl.value.suggested_filename.endswith('.json'):
                    pr.append(ort + ': JSON ist nicht der gespeicherte Datensatz')
            if n == 6:
                for q, richtig in enumerate(p.evaluate('(id) => window.__x.lern.quiz(id)', sid)):
                    falsch, gut = richtig.index(False), richtig.index(True)
                    for a, zeichen in ((falsch, '✗'), (gut, '✓')):
                        p.click('[data-mlw="antwort"][data-q="%d"][data-a="%d"]' % (q, a))
                        t = p.locator('.mlw-frage >> nth=%d' % q).locator('.mlw-antwort').inner_text()
                        if not t.startswith(zeichen):
                            pr.append('%s: Frage %d, Antwort %d: %r' % (ort, q + 1, a + 1, t[:60]))
                p.evaluate("() => { const r = document.getElementById('mlw-sicher'); r.value = 80; r.dispatchEvent(new Event('input', { bubbles: true })); }")
                p.click('[data-mlw="vorhersage"]')
                if '80% yes' not in p.inner_text('#mlw-vorhersage-da'):
                    pr.append(ort + ': Vorhersage nicht gespeichert')
                p.fill('#mlw-idee', 'Test idea & more: 100% (' + sid + ')')
                href = p.get_attribute('#mlw-idee-link', 'href')
                if not href.startswith('https://github.com/LukasRoeseler/manylaps/issues/new?title=Idea') or 'Test%20idea%20%26%20more%3A%20100%25' not in href:
                    pr.append(ort + ': Link zur Idee %r' % href)
                messen(ort + ' 6 beantwortet', True)
                p.click('[data-mlw="fertig"]'); p.wait_for_selector('.mlw-stempel', timeout=5000)
                if p.evaluate('(id) => window.__x.lern.gelernt(id)', sid) not in p.inner_text('#mlw-neu'):
                    pr.append(ort + ': Abschluss fehlt im Pass')
    k = p.evaluate('() => window.__x.lern.wissen()')['kurs']
    if len(k) != 6 or not all(x['fertig'] and x['prognose'] is not None and x['vorhersage']['wert'] == 80 and len(x['quiz']) == 3 and x['idee'] for x in k.values()):
        pr.append('Gespeicherter Lernstand unvollstaendig: %r' % k)
    messen('Pass', True); bild('lern_pass')
    if '6 of 6' not in p.inner_text('#ml-app') or p.locator('.mlw-stempel-karte.mlw-voll').count() != 6:
        pr.append('Pass zaehlt nicht sechs Ideen')

    # ---- Seiten und Woerter ----
    for s in ('weg', 'daten', 'woerter'):
        p.click('.mlw-seiten [data-seite="%s"]' % s); messen('Seite ' + s, True); bild('lern_seite_' + s)
    p.click('.mlw-seiten [data-seite="weg"]')
    p.click('.mlw-wort >> nth=0'); p.wait_for_selector('#mlw-blatt[open]', timeout=5000)
    if not p.inner_text('#mlw-blatt p').strip():
        pr.append('Worterklaerung leer')
    p.keyboard.press('Escape'); time.sleep(0.2)
    if p.locator('#mlw-blatt[open]').count():
        pr.append('Escape schliesst die Worterklaerung nicht')
    if not p.evaluate("() => document.activeElement && document.activeElement.classList.contains('mlw-wort')"):
        pr.append('Fokus nach der Worterklaerung nicht zurueck am Wort')
    # Hinweis beim Zeigen auf ein Bild
    p.locator('.mlw-zeig >> nth=0').scroll_into_view_if_needed(); p.hover('.mlw-zeig >> nth=0')
    if not p.locator('#mlw-tipp').is_visible() or not p.inner_text('#mlw-tipp').strip():
        pr.append('kein Hinweis beim Zeigen auf ein Bild')

    # ---- Eigenen Lauf loeschen: zweimal tippen, danach zaehlt ein neuer Lauf nicht ----
    zum_portal(); p.click('.ml-studie [data-mlw="kurs"][data-studie="ziel"]'); p.wait_for_selector('.mlw-schritte', timeout=5000)
    p.click('.mlw-schritte [data-n="5"]'); p.click('[data-mlw="lauf-weg"]')
    liste = lambda: json.loads(p.evaluate("() => localStorage.getItem('manylaps.v1')") or '[]')
    if len([x for x in liste() if x['studie'] == 'ziel']) != 1:
        pr.append('Lauf schon nach dem ersten Tippen geloescht')
    p.click('[data-mlw="lauf-weg"]'); time.sleep(0.2)
    if [x for x in liste() if x['studie'] == 'ziel'] or 'Your run is deleted' not in p.inner_text('#ml-app') or p.evaluate("() => window.__x.lern.grund('ziel')") != 'entfernt':
        pr.append('Lauf loeschen: %r' % p.evaluate("() => window.__x.lern.grund('ziel')"))
    messen('Nach dem Loeschen', True)
    zum_portal()
    if 'Play (not counted)' not in p.inner_text('.ml-studie[data-studie="ziel"]'):
        pr.append('Karte nach dem Loeschen: %r' % p.inner_text('.ml-studie[data-studie="ziel"]')[-80:])

    # ---- Alles loeschen nimmt auch den Lernstand mit ----
    p.click('[data-ml="loeschen"]'); p.click('[data-ml="loeschen"]'); time.sleep(0.3)
    rest = p.evaluate("() => ['manylaps.v1', 'manylaps.wissen', 'manylaps.profil'].filter((k) => localStorage.getItem(k) !== null)")
    if rest:
        pr.append('nach "Delete all my data" noch da: %r' % rest)
    return pr


def vorwissen(br, basis, vorbereiten, bild):
    """Frischer Browser mit Angaben, aber ohne Laeufe: Studie 3 erst lesen, dann spielen."""
    pr = []
    ctx = br.new_context(viewport={'width': 412, 'height': 915}, locale='de-DE')
    ctx.add_init_script("""try { if (!localStorage.getItem('manylaps:manylaps.profil')) localStorage.setItem('manylaps:manylaps.profil', JSON.stringify({ code: 'ML-TEST2345', alter: 40, geschlecht: 'd', volljaehrig: true, einwilligung: true, zeit: '2026-12-22T20:00:00Z' })); } catch (e) { }""")
    p = ctx.new_page(); vorbereiten(p)
    p.goto(basis + 'index.html'); p.wait_for_selector('.ml-studie', timeout=60000); time.sleep(0.5)

    def fahrt():
        for _ in range(90):
            time.sleep(0.5)
            if p.evaluate('() => { const V = window.__x.vf(); return !!V.aktiv && !V.laedt && !!V.pts; }'):
                return
        raise SystemExit('FEHLER: Fahrt laedt nicht (Vorwissen)')
    p.click('.ml-studie[data-studie="gegner"] [data-mlw="kurs"]'); time.sleep(0.2)
    pr.extend(texte_pruefen('Vorab-Seite', p.evaluate(MASS_JS))); bild('vorab', p)
    if 'Read first or play first?' not in p.inner_text('#ml-app') or p.evaluate("() => window.__x.lern.grund('gegner')"):
        pr.append('Vorab-Seite fehlt oder zaehlt schon als gelesen')
    p.click('[data-mlw="lesen"]'); p.wait_for_selector('#mlw-prognose', timeout=5000)
    p.click('.mlw-schritte [data-n="2"]')
    if 'You have not played this study' not in p.inner_text('#ml-app'):
        pr.append('Kurs ohne eigenen Lauf ohne Hinweis')
    for n in (3, 4, 5, 6):
        p.click('.mlw-schritte [data-n="%d"]' % n); p.wait_for_function("() => !document.getElementById('ml-app').innerText.includes('Loading the numbers')", timeout=20000)
        pr.extend(texte_pruefen('Kurs ohne Lauf %d' % n, p.evaluate(MASS_JS)))
    p.evaluate('() => window.__x.zumPortal()')
    if 'Play (not counted)' not in p.inner_text('.ml-studie[data-studie="gegner"]'):
        pr.append('Karte nach dem Lesen ohne "Play (not counted)"')
    p.click('.ml-studie[data-studie="gegner"] [data-ml="start"]'); p.click('[data-ml="weiter"]'); p.click('[data-ml="uebung"]'); fahrt()
    p.evaluate('() => window.__x.vf().rundeHook(61000, 1)'); p.wait_for_selector('[data-ml="messung"]', timeout=20000); p.click('[data-ml="messung"]'); fahrt()
    for ms, n in ((60000, 1), (59000, 2), (58500, 3)):
        p.evaluate('(x) => window.__x.vf().rundeHook(x[0], x[1])', [ms, n]); time.sleep(0.2)
    p.wait_for_selector('.mlw-einladung', timeout=20000); time.sleep(0.3); bild('vorwissen_ergebnis', p)
    t = p.inner_text('#ml-app')
    if 'because you read the explanation first' not in t:
        pr.append('Ergebnis nach dem Lesen ohne Grund: %r' % t[:200])
    r = json.loads(p.evaluate("() => localStorage.getItem('manylaps.v1')"))
    if len(r) != 1 or r[0].get('gewertet') is not False or r[0].get('vorwissen') is not True or r[0].get('kurse_vorher') != 1:
        pr.append('Datensatz nach dem Lesen: %r' % [{k: x.get(k) for k in ('gewertet', 'vorwissen', 'kurse_vorher')} for x in r])
    if p.evaluate("() => window.__x.lern.vor('ziel')") != {'vorwissen': False, 'kurse_vorher': 1} or p.evaluate("() => window.__x.lern.grund('ziel')"):
        pr.append('Andere Studie gilt nach dem Lesen auch als gelesen')
    ctx.close()
    return pr
