  // ---- ManyLaps, Lernteil: Kurs in sechs Schritten, Seiten hinter den Studien, Speicher, Klicks ----
  // Der Kurs einer Studie oeffnet sich erst nach dem eigenen Durchgang. Wer vorher lesen will, wird gefragt (Seite "vorab"); ein
  // spaeterer Durchgang zaehlt dann nicht (Vorwissen). Alles bleibt im Speicher des Geraets (manylaps:manylaps.wissen).
  // ml.schritt: 'wissen' (Kurs, ml.studie), 'vorab' (Lesen vor dem Spielen, ml.studie), 'seite' (mlw.seite).
  const MLW_STORE = 'manylaps.wissen';
  const MLW_SCHRITTE = ['The question', 'Your run', 'The analysis', 'The idea', 'Your data', 'Your turn'];
  const MLW_SEITEN = [['weg', 'How a study becomes knowledge', 'Eight steps from a question to an answer we can rely on.'], ['daten', 'What happens to your data', 'What is stored, what for, and who can see it.'],
    ['pass', 'My research passport', ''], ['woerter', 'Words', 'Research words, each explained in a few sentences.']];
  const MLW_GITHUB = 'https://github.com/LukasRoeseler/manylaps';
  let mlw = mlwNeu();
  function mlwNeu() { return { id: null, r: null, E: null, seite: 'weg', sim: {}, b5f: 'E', raten: {}, sicher: {}, weg: false, zuletzt: '', meldung: '', zufall: null }; }

  // ---- Speicher ----
  function mlwWissen() { const w = mlLesen(MLW_STORE, null) || {}; return { kurs: w.kurs || {}, vorab: w.vorab || {}, entfernt: w.entfernt || {} }; }
  function mlwKurs(id) { return Object.assign({ schritt: 1, bis: 1, fertig: null, prognose: null, quiz: {}, vorhersage: null, idee: '' }, mlwWissen().kurs[id]); }
  function mlwKursSetzen(id, o) { const w = mlwWissen(); w.kurs[id] = Object.assign(mlwKurs(id), o); mlSchreiben(MLW_STORE, w); return w.kurs[id]; }
  // Zaehlt ein neuer Durchgang? Nur der erste, nur ohne die Erklaerung vorher, und nicht nach dem Loeschen eines frueheren.
  function mlwNichtGewertet(studie) {
    const w = mlwWissen();
    if (mlErster(studie)) return 'schon';
    if (w.entfernt[studie]) return 'entfernt';
    return w.vorab[studie] || w.kurs[studie] ? 'gelesen' : '';
  }
  const MLW_GRUND = { schon: 'This run does not count. Only your first run is counted.', entfernt: 'This run does not count, because you played this study before.', gelesen: 'This run does not count, because you read the explanation first.' };
  // Zusatz im Datensatz (mlSpeichern): ob und wie viele Erklaerungen vor diesem Durchgang schon offen waren.
  function mlwVorwissen(studie) { const w = mlwWissen(); return { vorwissen: !!(w.vorab[studie] || w.kurs[studie]), kurse_vorher: Object.keys(w.kurs).length }; }

  // ---- Bausteine ----
  function mlwText(s) {
    return mlEsc(s).replace(/\*\*([^*]+)\*\*/g, (m, a) => '<b>' + a + '</b>')
      .replace(/(\(?)\[\[(\w+)\|([^\]]+)\]\]([).,:;!?]*)/g, (m, vor, k, a, nach) => {
        const knopf = '<button type="button" class="mlw-wort" data-mlw="wort" data-wort="' + k + '" aria-haspopup="dialog">' + a + '</button>';
        return vor || nach ? '<span class="mlw-fest">' + vor + knopf + nach + '</span>' : knopf;   // Klammer und Satzzeichen brechen nicht allein um
      });
  }
  function mlwP(s) { return '<p>' + mlwText(s) + '</p>'; }
  function mlwH2(s) { return '<h2>' + mlEsc(s) + '</h2>'; }
  function mlwMehr(titel, html) { return '<details class="mlw-mehr"><summary>' + mlEsc(titel) + '</summary>' + html + '</details>'; }
  function mlwTitel(id) { return t((ML_STUDIEN.find((x) => x.id === id) || {}).titel || ''); }
  function mlwLink(url, text) { return '<a href="' + mlEsc(url) + '" target="_blank" rel="noopener noreferrer">' + mlEsc(text) + '</a>'; }
  function mlwQuellenHtml(liste) {
    return mlwMehr('Sources', '<ul class="mlw-quellen">' + liste.map((k) => '<li>' + mlEsc(MLW_QUELLEN[k][0]).replace(/_([^_]+)_/g, '<i>$1</i>') + (MLW_QUELLEN[k][1] ? ' ' + mlwLink(MLW_QUELLEN[k][1], MLW_QUELLEN[k][1].replace(/^https:\/\//, '')) : '') + '</li>').join('') + '</ul>');
  }
  // Zwei Gruppen nebeneinander: [[Name, Text, eigene Gruppe]]
  function mlwGruppen(g) {
    return '<div class="mlw-gruppen">' + g.map(([name, text, du]) => '<div class="mlw-gruppe' + (du ? ' mlw-du' : '') + '"><b>' + mlEsc(name) + (du ? ' <span class="mlw-marke">You</span>' : '') + '</b><span>' + mlwText(text) + '</span></div>').join('') + '</div>';
  }
  function mlwBild(name, titel) {
    return '<figure class="mlw-bild" data-bild="' + name + '"><figcaption>' + mlEsc(titel) + '</figcaption><div class="mlw-flaeche"></div>'
      + '<details class="mlw-zahlen"><summary>Numbers as a table</summary><div class="mlw-tabelle"></div></details></figure>';
  }
  function mlwLegende(l) { return '<p class="mlw-legende">' + l.map(([farbe, text]) => '<span><i style="background:' + farbe + '"></i>' + mlEsc(text) + '</span>').join('') + '</p>'; }
  // Knoepfe einer Auswahl: [[Wert, Text]]; der gewaehlte ist gedrueckt.
  function mlwWahl(titel, art, l, an) {
    return '<div class="mlw-wahl" role="group" aria-label="' + mlEsc(titel) + '"><span>' + mlEsc(titel) + '</span>'
      + l.map(([w, text]) => '<button type="button" data-mlw="sim" data-art="' + art + '" data-wert="' + w + '" aria-pressed="' + (String(w) === String(an)) + '"' + (String(w) === String(an) ? ' class="ml-an"' : '') + '>' + mlEsc(text) + '</button>').join('') + '</div>';
  }
  function mlwTun(l) { return '<div class="mlw-tun">' + l.map(([art, text, los]) => '<button type="button" data-mlw="sim" data-art="' + art + '"' + (los ? ' class="ml-los"' : '') + '>' + mlEsc(text) + '</button>').join('') + '</div>'; }
  function mlwErgebnis(s) { return '<p class="mlw-ergebnis">' + mlwText(s) + '</p>'; }
  function mlwNotiz(s) { return '<p class="mlw-notiz">' + mlwText(s) + '</p>'; }
  const mlwNichtGespielt = () => mlwNotiz('You have not played this study, so your own numbers are missing here.');

  // ---- Daten (simulierte Zeilen der Praeregistrierung) ----
  const MLW_DATEN = {};
  function mlwDaten(id) {
    if (id === 'bigfive') return { stand: 'da', E: null };
    if (MLW_DATEN[id]) return MLW_DATEN[id];
    const d = MLW_DATEN[id] = { stand: 'laedt', E: null };
    fetch('study/' + MLW_ORDNER[id] + '/mock_data.csv').then((a) => { if (!a.ok) throw new Error('HTTP ' + a.status); return a.text(); })
      .then((text) => { d.E = mlwRechnen(id, mlwCsv(text)); d.stand = 'da'; }).catch(() => { d.stand = 'fehler'; })
      .then(() => { if (ml && ml.schritt === 'wissen' && ml.studie === id) mlwNeuZeichnen(); });
    return d;
  }
  function mlwLadenHtml(d) {
    return d.stand === 'fehler' ? '<p class="ml-hinweis">The numbers could not be loaded. Please check your connection.</p><div class="ml-knoepfe"><button type="button" data-mlw="laden">Try again</button></div>' : '<p class="ml-leise">Loading the numbers.</p>';
  }

  // ---- Bilder ----
  const mlwGruppenName = { niedrig: 'After the low number', hoch: 'After the high number', allein: 'Alone', gegner: 'With an opponent', bestes: 'Do your best', ziel: 'With a target time', gewaehlt: 'Car chosen', zugelost: 'Car by lot' };
  const mlwPlus = (v) => mlwZ(v, 0, true) + '%';
  const mlwBereichText = (w, ki, n, einheit) => mlwZ(w, n, true) + einheit + ' (' + mlwZ(ki[0], n, true) + ' to ' + mlwZ(ki[1], n, true) + ')';
  const mlwEigenerTipp = (id, text) => { const p = mlwKurs(id).prognose; return p === null ? null : { wert: p, text: 'Your guess: ' + text(p) }; };
  const MLW_BILDER = {
    // -- Schritt 1: was die erste Studie fand --
    btaeOriginal: (b) => {
      const o = MLW_ORIGINAL.btae;
      return mlcBalken(b, { max: 100, ticks: [0, 25, 50, 75, 100], ref: { wert: 50, text: '50: the most that can be right' }, spalten: ['Group', 'Of 100 people'], sagt: 'Bar chart: 93 of 100 people in the USA and 69 of 100 in Sweden placed themselves in the better half in 1981. In the replication it was 91 with the old scale and 78 with a scale with a true middle.',
        reihen: [{ name: '1981, USA', wert: o.usa, farbe: MLC.blau, text: String(o.usa), ich: mlwEigenerTipp('btae', String) }, { name: '1981, Sweden', wert: o.schweden, farbe: MLC.blau, text: String(o.schweden) },
          { name: '2023, USA, old scale', wert: o.neuGleich, farbe: MLC.gruen, text: String(o.neuGleich) }, { name: '2023, USA, scale with a true middle', wert: o.neuMitte, farbe: MLC.gruen, text: String(o.neuMitte) }] });
    },
    ankerOriginal: (b) => {
      const o = MLW_ORIGINAL.anker;
      return mlcBalken(b, { max: 100, ticks: [0, 25, 50, 75, 100], tick: (v) => v + '%', spalten: ['Group', 'Typical guess'], sagt: 'Bar chart: with the 10 on the wheel the typical guess was 25 percent, with the 65 it was 45 percent.',
        reihen: [{ name: 'The wheel showed ' + o.klein[0], wert: o.klein[1], farbe: MLC.blau, text: 'guess: ' + o.klein[1] + '%' }, { name: 'The wheel showed ' + o.gross[0], wert: o.gross[1], farbe: MLC.orange, text: 'guess: ' + o.gross[1] + '%', ich: mlwEigenerTipp('anker', (v) => v + '%') }] });
    },
    gegnerOriginal: (b) => {
      const o = MLW_ORIGINAL.gegner;
      return mlcLeute(b, { spalten: 10, was: 'Children', sagt: 'Of 40 children, 20 were faster in the race, 10 were slower and 10 were about the same.', teile: [{ n: o.schneller, name: 'faster', farbe: MLC.gruen }, { n: o.langsamer, name: 'slower', farbe: MLC.orange }, { n: o.gleich, name: 'about the same', farbe: MLC.grau }] });
    },
    zielOriginal: (b) => {
      const o = MLW_ORIGINAL.ziel, a = mlwU3(o.d[0]), e = mlwU3(o.d[1]), n = mlwU3(o.dNeu);
      return mlcBalken(b, { max: 100, ticks: [0, 25, 50, 75, 100], ref: { wert: 50, text: '50: the goal changes nothing' }, spalten: ['Summary', 'Of 100 people'], sagt: 'Bar chart: the typical person with a goal beats ' + a + ' to ' + e + ' of 100 people without a goal in the summary of 2002, and ' + n + ' in the summary of 2017.',
        reihen: [{ name: '2002, summary of 35 years', wert: a, bis: e, farbe: MLC.blau, text: a + ' to ' + e, ich: mlwEigenerTipp('ziel', String) }, { name: '2017, summary of 141 papers', wert: n, farbe: MLC.gruen, text: String(n) }] });
    },
    wahlOriginal: (b) => {
      const o = MLW_ORIGINAL.wahl;
      return mlcBalken(b, { max: 10, ticks: [0, 2, 4, 6, 8, 10], tick: (v) => '$' + v, ref: { wert: o.preis, text: '$1: what the ticket cost' }, spalten: ['Group', 'Price'], sagt: 'Bar chart: people who were handed a ticket wanted 1.96 dollars, people who had chosen it wanted 8.67 dollars.',
        reihen: [{ name: 'Ticket handed out', wert: o.bekommen, farbe: MLC.blau, text: '$1.96' }, { name: 'Ticket chosen', wert: o.gewaehlt, farbe: MLC.orange, text: '$8.67', ich: (() => { const p = mlwKurs('wahl').prognose; return p === null ? null : { wert: Math.min(10, p), text: 'Your guess: $' + mlwZ(p, 2) }; })() }] });
    },
    // -- Schritt 2: der eigene Lauf --
    btaeLauf: (b) => mlcStrahl(b, { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], tick: (v) => v + '%', titel: 'Better than', sagt: 'Your rating before the laps: ' + mlw.r.einschaetzung_vorher + ' percent, after the laps: ' + mlw.r.einschaetzung_nachher + ' percent.',
      marken: [{ wert: 50, text: 'average', art: 'strich' }, { wert: mlw.r.einschaetzung_vorher, text: 'before: ' + mlw.r.einschaetzung_vorher + '%', art: 'hohl', farbe: MLC.ich, fett: true }, { wert: mlw.r.einschaetzung_nachher, text: 'after: ' + mlw.r.einschaetzung_nachher + '%', art: 'ich' }] }),
    ankerLauf: (b) => {
      const r = mlw.r, u = (r.uebung_ms || 0) / 1000, be = (r.beste_ms || 0) / 1000, w = [u, be, r.anker_s, r.schaetzung_s].filter((x) => x > 0), lo = Math.min(...w), hi = Math.max(...w), pad = Math.max(3, (hi - lo) * 0.12), ti = mlcTicks(lo - pad, hi + pad, 5);
      return mlcStrahl(b, { min: lo - pad, max: hi + pad, ticks: ti, tick: (v) => mlwZ(v) + ' s', titel: 'Seconds', sagt: 'Your numbers in seconds on a line.',
        marken: [{ wert: r.anker_s, text: 'number you got: ' + r.anker_s, art: 'strich' }, { wert: r.schaetzung_s, text: 'your estimate: ' + mlwZ(r.schaetzung_s, 1), art: 'ich' }].concat(u ? [{ wert: u, text: 'practice lap: ' + mlwZ(u, 1), art: 'hohl' }] : [], be ? [{ wert: be, text: 'best lap: ' + mlwZ(be, 1), art: 'voll', farbe: MLC.blau }] : []) });
    },
    rundenLauf: (b) => {
      const r = mlw.r, p = (r.uebung_ms ? [{ name: 'Practice', wert: r.uebung_ms / 1000, uebung: true }] : []).concat((r.runden_ms || []).map((ms, i) => ({ name: 'Lap ' + (i + 1), wert: ms / 1000 })));
      const x = r.studie === 'ziel' ? r.ziel_s || Math.max(5, Math.round((r.uebung_ms || 60000) / 1000 * ML_ZIEL_FAKTOR)) : null;
      return mlcRunden(b, { punkte: p, ziel: x ? { wert: x, text: (r.ziel_s ? 'your target: ' : 'target in the other group: ') + x + ' s' } : null, sagt: 'Your lap times: ' + p.map((q) => q.name + ' ' + mlwZ(q.wert, 1) + ' seconds').join(', ') });
    },
    wahlLauf: (b) => mlcStrahl(b, { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], titel: 'Points', sagt: 'You gave your car ' + mlw.r.gefallen + ' of 100 points.', marken: [{ wert: mlw.r.gefallen, text: 'you: ' + mlw.r.gefallen, art: 'ich' }] }),
    // -- Schritt 3: die simulierten Daten --
    btaeDaten: (b) => mlcPunkte(b, { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], tick: (v) => mlwZ(v) + '%', refs: [{ wert: 50, text: '50: if everyone was right' }, { wert: mlw.E.mittel, text: 'mean ' + mlwZ(mlw.E.mittel, 1), voll: true }], achse: 'I drive better than ... % of the others', sagt: 'Dot plot of ' + mlw.E.n + ' simulated ratings. The mean is ' + mlwZ(mlw.E.mittel, 1) + '.',
      gruppen: [{ werte: mlw.E.werte, farbe: MLC.blau, mittel: mlw.E.mittel, ki: mlw.E.ki, ich: mlw.r ? { wert: mlw.r.einschaetzung_vorher, text: 'you' } : null }] }),
    ankerDaten: (b) => {
      const E = mlw.E, r = mlw.r, q = (a) => a.map((x) => 100 * Math.exp(x)), g = (name, a, m, farbe, bed) => ({ name: mlwGruppenName[name], rechts: 'typical: ' + mlwZ(100 * Math.exp(m), 0) + '%', werte: q(a), farbe, mittel: 100 * Math.exp(m), ich: r && r.bedingung === bed && r.uebung_ms ? { wert: 100 * r.schaetzung_s * 1000 / r.uebung_ms, text: 'you' } : null });
      return mlcPunkte(b, { min: 50, max: 150, ticks: [50, 75, 100, 125, 150], tick: (v) => mlwZ(v) + '%', refs: [{ wert: 100, text: '100%: same as the practice lap' }], achse: 'Estimate, in percent of the practice lap', sagt: 'Two dot plots. The estimates after the high number are a little longer.',
        gruppen: [g('niedrig', E.niedrig, E.mb, MLC.blau, 'niedrig'), g('hoch', E.hoch, E.ma, MLC.orange, 'hoch')] });
    },
    ankerBereich: (b) => mlcBereiche(b, { min: -5, max: 20, ticks: [-5, 0, 5, 10, 15, 20], tick: mlwPlus, ref: { wert: 0, text: '0: no difference' }, sagt: 'The estimates are ' + mlwZ(mlw.E.prozent, 1) + ' percent longer after the high number.', reihen: [{ name: 'Longer after the high number by', wert: mlw.E.prozent, ki: mlw.E.kiProzent, farbe: MLC.orange, text: mlwBereichText(mlw.E.prozent, mlw.E.kiProzent, 1, '%') }] }),
    rundenDaten: (b) => {
      const E = mlw.E, r = mlw.r, mit = ml.studie === 'gegner' ? 'gegner' : 'ziel', ohne = ml.studie === 'gegner' ? 'allein' : 'bestes', eigen = r && r.uebung_ms && r.mittel_ms ? 100 * (r.mittel_ms / r.uebung_ms - 1) : null;
      const g = (name, a, farbe) => ({ name: mlwGruppenName[name], rechts: 'mean ' + mlwZ(mlsMittel(a), 1, true) + '%', werte: a, farbe, mittel: mlsMittel(a), ich: eigen !== null && r.bedingung === name ? { wert: eigen, text: 'you' } : null });
      return mlcPunkte(b, { min: -30, max: 20, ticks: [-30, -20, -10, 0, 10, 20], tick: mlwPlus, refs: [{ wert: 0, text: '0: like the practice lap' }], achse: 'Faster (left) or slower (right) than the practice lap', sagt: 'Two dot plots of the change from the practice lap to the timed laps.', gruppen: [g(ohne, E.ohneAenderung, MLC.blau), g(mit, E.mitAenderung, MLC.orange)] });
    },
    rundenBereich: (b) => mlcBereiche(b, { min: -4, max: 4, ticks: [-4, -2, 0, 2, 4], tick: mlwPlus, ref: { wert: 0, text: '0: no difference' }, sagt: 'The difference between the groups is ' + mlwZ(mlw.E.prozent, 1) + ' percent.',
      reihen: [{ name: ml.studie === 'gegner' ? 'Lap time with an opponent' : 'Lap time with a target', wert: mlw.E.prozent, ki: mlw.E.kiProzent, farbe: MLC.orange, text: mlwBereichText(mlw.E.prozent, mlw.E.kiProzent, 1, '%') }] }),
    wahlDaten: (b) => {
      const E = mlw.E, r = mlw.r, g = (name, a, m, farbe) => ({ name: mlwGruppenName[name], rechts: 'mean ' + mlwZ(m, 1), werte: a, farbe, mittel: m, ich: r && r.bedingung === name ? { wert: r.gefallen, text: 'you' } : null });
      return mlcPunkte(b, { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], achse: 'How much people like driving their car', sagt: 'Two dot plots. People who chose their car give it a few points more on average.', hoehe: 110, gruppen: [g('zugelost', E.zugelost, E.mb, MLC.blau), g('gewaehlt', E.gewaehlt, E.ma, MLC.orange)] });
    },
    wahlBereich: (b) => mlcBereiche(b, { min: -5, max: 20, ticks: [-5, 0, 5, 10, 15, 20], tick: (v) => mlwZ(v, 0, true), ref: { wert: 0, text: '0: no difference' }, sagt: 'People who chose their car give it ' + mlwZ(mlw.E.diff, 1) + ' points more.', reihen: [{ name: 'Extra points for a chosen car', wert: mlw.E.diff, ki: mlw.E.ki, farbe: MLC.orange, text: mlwBereichText(mlw.E.diff, mlw.E.ki, 1, '') }] }),
    b5Norm: (b) => mlwB5Kurve(b, null),
    // -- Schritt 4: die Simulationen --
    simBtae: (b) => {
      const s = mlw.sim.btae;
      return mlcPunkte(b, { min: 20, max: 80, ticks: [20, 30, 40, 50, 60, 70, 80], was: ['study', 'studies'], hoehe: 120, klassen: 12, refs: [{ wert: 50, text: '50: the truth' }, { wert: MLW_GRENZE, text: MLW_GRENZE + ': as in our data' }], achse: 'Mean rating found by the study', sagt: 'Dot plot of ' + s.werte.length + ' simulated studies with ' + s.n + ' people each.', gruppen: [{ werte: s.werte, farbe: MLC.blau, farben: (i) => (s.werte[i] >= MLW_GRENZE ? MLC.orange : MLC.blau) }] });
    },
    simAnker: (b) => {
      const s = mlw.sim.anker, refs = [{ wert: mlw.E.prozent, text: mlwZ(mlw.E.prozent, 1, true) + '%: the real groups' }], x = { min: -30, max: 30, ticks: [-30, -20, -10, 0, 10, 20, 30], tick: mlwPlus, refs, achse: 'Difference between two groups made by chance', sagt: s.werte.length + ' random shuffles.' };
      return s.werte.length > 60 ? mlcSaeulen(b, Object.assign(x, { werte: s.werte, klassen: 60, ab: mlw.E.prozent, was: 'shuffles' })) : mlcPunkte(b, Object.assign(x, { was: ['shuffle', 'shuffles'], hoehe: 60, gruppen: [{ werte: s.werte, farbe: MLC.blau, farben: (i) => (s.werte[i] >= mlw.E.prozent ? MLC.orange : MLC.blau) }] }));
    },
    simGegner: (b) => {
      const s = mlw.sim.gegner, da = s.wahr === 'ja';
      return mlcLeute(b, { spalten: b > 520 ? 20 : 10, was: 'Studies', sagt: s.treffer + ' of 100 simulated studies find an effect.', teile: da ? [{ n: s.treffer, name: 'found it', farbe: MLC.gruen }, { n: 100 - s.treffer, name: 'missed it', farbe: MLC.orange }].filter((x) => x.n) : [{ n: s.treffer, name: s.treffer === 1 ? 'false alarm' : 'false alarms', farbe: MLC.orange }, { n: 100 - s.treffer, name: 'found nothing', farbe: MLC.grau }].filter((x) => x.n) });
    },
    simZiel: (b) => {
      const E = mlw.E, s = mlw.sim.ziel, w = mlwZielWolke(E, s.sicht === 'mit');
      return mlcPunkte(b, { min: -40, max: 40, ticks: [-40, -20, 0, 20, 40], tick: mlwPlus, achse: s.sicht === 'mit' ? 'Faster (left) or slower (right) than the practice lap predicts' : 'Faster (left) or slower (right) than the average player', sagt: 'Two dot plots. With the practice lap taken out, the dots are much closer together.',
        gruppen: [{ name: mlwGruppenName.bestes, werte: w.ohne, farbe: MLC.blau, mittel: mlsMittel(w.ohne) }, { name: mlwGruppenName.ziel, werte: w.mit, farbe: MLC.orange, mittel: mlsMittel(w.mit) }] });
    },
    simZielBereich: (b) => {
      const E = mlw.E, s = mlw.sim.ziel, zeile = (name, w, ki, an) => ({ name, wert: w, ki, farbe: an ? MLC.orange : MLC.grau, text: mlwBereichText(w, ki, 1, '%') });
      return mlcBereiche(b, { min: -8, max: 4, ticks: [-8, -6, -4, -2, 0, 2, 4], tick: mlwPlus, ref: { wert: 0, text: '0: no difference' }, sagt: 'The range without the practice lap is much wider.', reihen: [zeile('Lap times only', E.rohProzent, E.rohKiProzent, s.sicht !== 'mit')].concat(s.gesehen ? [zeile('With the practice lap', E.prozent, E.kiProzent, s.sicht === 'mit')] : []) });
    },
    simWahl: (b) => {
      const s = mlw.sim.wahl, gedruckt = (i) => s.erst[i].p < 0.05;
      return mlcPunkte(b, { min: -25, max: 25, ticks: [-20, -10, 0, 10, 20], tick: (v) => mlwZ(v, 0, true), was: ['study', 'studies'], hoehe: 84, klassen: 10, refs: [{ wert: 0, text: '0: the truth' }], achse: 'Extra points for a chosen car', sagt: 'Dot plot of simulated studies in a world without an effect.',
        gruppen: [{ name: 'First studies, 20 people per group', werte: s.erst.map((x) => x.diff), farbe: s.stufe > 1 ? MLC.orange : MLC.blau, farben: (i) => (s.stufe === 1 ? MLC.blau : gedruckt(i) ? MLC.orange : MLC.matt) }].concat(s.stufe > 2 ? [{ name: 'Repeated, 200 people per group', werte: s.neu, farbe: MLC.gruen }] : []) });
    },
    simB5: (b) => mlwB5Kurve(b, mlw.sim.bigfive),
    osc: (b) => mlcBalken(b, { max: 100, ticks: [0, 25, 50, 75, 100], tick: (v) => v + '%', spalten: ['', 'Studies with a clear effect'], sagt: 'Bar chart: 97 percent of the original studies found a clear effect, but only 36 percent of the repeated ones.', reihen: [{ name: 'First studies', wert: 97, farbe: MLC.blau, text: '97%' }, { name: 'The same studies, repeated', wert: 36, farbe: MLC.gruen, text: '36%' }] }),
  };
  function mlwBilderMalen(wo) {
    (wo || $('ml-app')).querySelectorAll('.mlw-bild').forEach((f) => {
      const fl = f.querySelector('.mlw-flaeche'), fn = MLW_BILDER[f.dataset.bild];
      let e = null;
      f.hidden = false;
      try { e = fn(Math.max(240, Math.floor(fl.clientWidth))); } catch (err) { console.error('ManyLaps, Bild ' + f.dataset.bild + ': ' + err); }
      if (!e) { f.hidden = true; return; }
      fl.innerHTML = e.svg;
      const zeig = fl.querySelectorAll('.mlw-zeig');
      zeig.forEach((z) => { if (zeig.length > 8) z.removeAttribute('tabindex'); else { z.setAttribute('role', 'img'); z.setAttribute('aria-label', z.dataset.tipp); } });
      const T = e.tabelle, zelle = (art) => (x) => '<' + art + '>' + mlEsc(x) + '</' + art + '>';
      f.querySelector('.mlw-zahlen').hidden = !T;
      if (T) f.querySelector('.mlw-tabelle').innerHTML = '<table class="ml-tab mlw-tab"><thead><tr>' + T[0].map(zelle('th')).join('') + '</tr></thead><tbody>' + T.slice(1).map((z) => '<tr>' + z.map(zelle('td')).join('') + '</tr>').join('') + '</tbody></table>';
    });
  }

  // ---- Big Five: Eigenschaft waehlen, Rechnung, Kurve ----
  function mlwB5Name(f) { return t((ML_B5_FAKTOREN.find((x) => x[0] === f) || [])[1] || ''); }
  function mlwB5Wahl() {
    return '<div class="mlw-wahl" role="group" aria-label="Trait"><span>Trait</span>' + ML_B5_FAKTOREN.map(([f]) => '<button type="button" data-mlw="b5f" data-wert="' + f + '" aria-pressed="' + (f === mlw.b5f) + '"' + (f === mlw.b5f ? ' class="ml-an"' : '') + '>' + mlEsc(mlwB5Name(f)) + '</button>').join('') + '</div>';
  }
  // Der eigene Wert, ohne eigenen Lauf ein Beispiel (etwas ueber dem Mittel der Vergleichsgruppe).
  function mlwB5Wert() {
    const f = mlw.b5f, N = ML_B5_NORM[f], w = mlw.r && mlw.r.b5 && mlw.r.b5.werte && mlw.r.b5.werte[f];
    return { f, N, eigen: !!w, wert: w ? w.roh : Math.round((N.M + 0.5 * N.SD) * 4) / 4 };
  }
  // Messfehler bei n Aussagen je Eigenschaft (Spearman-Brown aus dem Alpha der vier Aussagen).
  function mlwB5Fehler(N, n) { const k = n / 4, a = k * N.a / (1 + (k - 1) * N.a); return N.SD * Math.sqrt(1 - a); }
  const mlwB5Rang = (N, x) => Math.round(100 * mlB5Phi((x - N.M) / N.SD));
  function mlwB5Bereich(N, x, n) { const sem = mlwB5Fehler(N, n || 4); return [Math.max(1, x - 1.96 * sem), Math.min(5, x + 1.96 * sem)]; }
  function mlwB5Kurve(b, s) {
    const W = mlwB5Wert(), N = W.N, ki = mlwB5Bereich(N, W.wert, s ? s.n : 4);
    return mlcKurve(b, { m: N.M, sd: N.SD, min: 1, max: 5, wert: W.wert, ki, ticks: [1, 2, 3, 4, 5], achse: mlwB5Name(W.f) + ', score from 1 to 5', text: (W.eigen ? 'you: ' : 'example: ') + mlwZ(W.wert, 2), punkte: s && s.werte ? s.werte : null,
      sagt: 'Curve of the comparison group with the score ' + mlwZ(W.wert, 2) + ' and its 95 percent range from ' + mlwZ(ki[0], 2) + ' to ' + mlwZ(ki[1], 2) + '.',
      tabelle: [['', 'Score', 'Percentile'], [W.eigen ? 'You' : 'Example', mlwZ(W.wert, 2), String(mlwB5Rang(N, W.wert))], ['Lower end of the 95% range', mlwZ(ki[0], 2), String(mlwB5Rang(N, ki[0]))], ['Upper end of the 95% range', mlwZ(ki[1], 2), String(mlwB5Rang(N, ki[1]))], ['Mean of the comparison group', mlwZ(N.M, 2), '50']] });
  }
  function mlwB5Rechnung(r) {
    const f = mlw.b5f, ant = (r.b5 || {}).antworten || [], it = ML_B5_ITEMS.filter((x) => x.f === f), w = ((r.b5 || {}).werte || {})[f];
    return mlwB5Wahl() + '<table class="ml-tab mlw-tab"><thead><tr><th>Statement</th><th>Your gate</th><th>Counts as</th></tr></thead><tbody>'
      + it.map((x) => { const a = ant[x.nr - 1]; return '<tr><td>' + mlEsc(mlB5ItemText(x)) + (x.plus ? '' : ' <span class="mlw-marke mlw-dreh">turned</span>') + '</td><td>' + mlEsc(a) + '</td><td>' + mlEsc(x.plus ? a : a ? 6 - a : '') + '</td></tr>'; }).join('')
      + '<tr class="mlw-summe"><td>Mean: your score for ' + mlEsc(mlwB5Name(f)) + '</td><td></td><td>' + mlwZ(w ? w.roh : NaN, 2) + '</td></tr></tbody></table>'
      + mlwP('For a turned statement we calculate 6 minus your gate.');
  }

  // ---- Die Simulationen (Schritt 4) ----
  const MLW_GRENZE = 62;   // Mittel der simulierten Daten von Studie 1, gerundet
  function mlwWuerfel() {
    if (!mlw.zufall) { let s = 1; try { s = crypto.getRandomValues(new Uint32Array(1))[0]; } catch (e) { s = Math.floor(Math.random() * 4294967296); } mlw.zufall = mlsZufall(s); }
    return mlw.zufall;
  }
  function mlwZiehen(n, m, sd) { const r = mlwWuerfel(), a = new Array(n); for (let i = 0; i < n; i++) a[i] = m + sd * mlsNormal(r); return a; }
  // Lap times ohne und mit Uebungsrunde: Abweichung in Prozent vom Mittel aller bzw. von dem, was die Uebungsrunde erwarten laesst.
  function mlwZielWolke(E, mitUebung) {
    const y = (ms) => ms.map(Math.log), x = (ms, ae) => ms.map((v, i) => Math.log(v / (1 + ae[i] / 100)));
    const ym = y(E.mitMs), yo = y(E.ohneMs), xm = x(E.mitMs, E.mitAenderung), xo = x(E.ohneMs, E.ohneAenderung), k = mitUebung ? E.steigung : 0, my = mlsMittel(ym.concat(yo)), mx = mlsMittel(xm.concat(xo));
    const rest = (a, b) => a.map((v, i) => mlwProzent(v - my - k * (b[i] - mx)));
    return { mit: rest(ym, xm), ohne: rest(yo, xo) };
  }
  const MLW_SIM = {
    btae: {
      studie: (n) => mlsMittel(mlwZiehen(n, 50, 19).map((v) => Math.max(0, Math.min(100, Math.round(v))))),
      start(s) { s.n = 10; s.werte = [this.studie(s.n)]; },
      tun(s, art, wert) {
        const viele = s.werte.length > 1;
        if (art === 'n') s.n = +wert;
        s.werte = Array.from({ length: art === 'hundert' || (art === 'n' && viele) ? 100 : 1 }, () => this.studie(s.n));
      },
      html(s) {
        const w = s.werte, k = w.filter((x) => x >= MLW_GRENZE).length;
        return mlwWahl('People per study', 'n', [5, 10, 20, 50, 200].map((n) => [n, String(n)]), s.n) + mlwTun([['eine', 'Run one study'], ['hundert', 'Run 100 studies', true]])
          + mlwBild('simBtae', w.length > 1 ? 'Each dot is one study (simulated)' : 'The dot is one study (simulated)')
          + mlwErgebnis(w.length > 1 ? 'With ' + s.n + ' people per study the results go from ' + mlwZ(Math.min(...w), 0) + ' to ' + mlwZ(Math.max(...w), 0) + '. **' + k + ' of 100** studies find ' + MLW_GRENZE + ' or more, although the truth is 50.' + (k ? '' : ' So with this many people a ' + MLW_GRENZE + ' is hardly ever just luck.')
            : 'This study asked ' + s.n + ' people. Their mean is **' + mlwZ(w[0], 1) + '**. The truth is 50. Now run 100 studies.');
      },
    },
    anker: {
      braucht: true,
      // Alle (oder nur wenige zufaellig gezogene) Schaetzungen zufaellig auf zwei gleich grosse Gruppen verteilen.
      mischen(s) { const E = mlw.E, a = mlsMischen(E.hoch.concat(E.niedrig), mlwWuerfel()), n = s.wer === 'alle' ? a.length : +s.wer, h = Math.floor(n / 2); return mlwProzent(mlsMittel(a.slice(0, h)) - mlsMittel(a.slice(h, n))); },
      start(s) { s.wer = 'alle'; s.werte = [this.mischen(s)]; },
      tun(s, art, wert) {
        const viele = s.werte.length > 60;
        if (art === 'wer') s.wer = wert;
        if (art === 'einmal') s.werte = (viele ? [] : s.werte).concat(this.mischen(s)).slice(-60);
        else s.werte = Array.from({ length: art === 'tausend' || viele ? 1000 : 1 }, () => this.mischen(s));
      },
      html(s) {
        const E = mlw.E, w = s.werte, k = w.filter((x) => x >= E.prozent).length, echt = mlwZ(E.prozent, 1) + '%', l = w[w.length - 1];
        return mlwWahl('How many people?', 'wer', [['10', 'Only 10'], ['20', 'Only 20'], ['alle', 'All ' + E.n]], s.wer) + mlwTun([['einmal', 'Shuffle once'], ['tausend', 'Shuffle 1,000 times', true]])
          + mlwBild('simAnker', w.length > 60 ? '1,000 shuffles (simulated)' : 'Each dot is one shuffle (simulated)')
          + mlwErgebnis(w.length > 60 ? 'In **' + mlwZ(k) + ' of 1,000** shuffles chance alone makes a difference of ' + echt + ' or more. ' + (k > 25 ? 'With so few people luck does this quite often. The same result would tell us much less.' : k > 5 ? 'That is rare, but it happens.' : 'So pure luck is a very bad explanation for our result.')
            : 'In this shuffle the two random groups differ by **' + mlwZ(l, 1, true) + '%**. The real groups differ by **' + mlwZ(E.prozent, 1, true) + '%**. Now shuffle 1,000 times.');
      },
    },
    gegner: {
      // 100 Studien mit zwei Gruppen; Streuung wie in den simulierten Daten nach Abzug der Uebungsrunde (5,3 %).
      laufen(s) { let k = 0; for (let i = 0; i < 100; i++) { const mit = mlwZiehen(s.n, s.wahr === 'ja' ? -0.02 : 0, 0.053), ohne = mlwZiehen(s.n, 0, 0.053); if (mlsWelch(ohne, mit).p < 0.05) k++; } s.treffer = k; },
      start(s) { s.n = 20; s.wahr = 'ja'; this.laufen(s); },
      tun(s, art, wert) { if (art === 'n') s.n = +wert; if (art === 'wahr') s.wahr = wert; this.laufen(s); },
      html(s) {
        const k = s.treffer, da = s.wahr === 'ja';
        return mlwWahl('People in each group', 'n', [10, 20, 50, 150, 300].map((n) => [n, String(n)]), s.n) + mlwWahl('The truth in this world', 'wahr', [['ja', 'An opponent makes people 2% faster'], ['nein', 'An opponent changes nothing']], s.wahr) + mlwTun([['nochmal', 'Run 100 new studies', true]])
          + mlwBild('simGegner', 'Each dot is one study (simulated)')
          + mlwErgebnis(da ? 'With ' + s.n + ' people in each group **' + k + ' of 100** studies find the effect. ' + (100 - k ? '**' + (100 - k) + '** [[uebersehen|miss]] it.' : 'None of them misses it.') + (s.n === 150 ? ' This is the size of our plan. So the study with the simulated data was one of the few unlucky ones.' : '')
            : '**' + k + ' of 100** studies find an effect that does not exist. This is a [[fehlalarm|false alarm]]. About 5 of 100 is the usual limit, no matter how many people take part.');
      },
    },
    ziel: {
      braucht: true,
      start(s) { s.sicht = 'ohne'; s.gesehen = false; },
      tun(s, art, wert) { s.sicht = wert; if (wert === 'mit') s.gesehen = true; },
      html(s) {
        const E = mlw.E, mit = s.sicht === 'mit';
        return mlwWahl('What do we compare?', 'sicht', [['ohne', 'Lap times only'], ['mit', 'With the practice lap']], s.sicht)
          + mlwBild('simZiel', mit ? 'Lap times after taking out the practice lap (simulated data)' : 'Lap times (simulated data)') + mlwBild('simZielBereich', 'Lap time with a target, compared with "do your best"')
          + mlwErgebnis(mit ? 'The dots move together, and the range becomes much narrower: from ' + mlwZ(E.kiProzent[0], 1) + ' to ' + mlwZ(E.kiProzent[1], 1) + '%. Now zero is outside. Same people, same laps, but a clear answer.'
            : 'The dots spread over a wide area. The range goes from ' + mlwZ(E.rohKiProzent[0], 1) + ' to ' + mlwZ(E.rohKiProzent[1], 1, true) + '%. Zero is inside, so we cannot say anything for sure.');
      },
    },
    wahl: {
      runde(s) { do { s.erst = Array.from({ length: 100 }, () => { const w = mlsWelch(mlwZiehen(20, 64, 22), mlwZiehen(20, 64, 22)); return { diff: w.diff, p: w.p }; }); } while (s.erst.filter((x) => x.p < 0.05).length < 3); },
      start(s) { s.stufe = 1; s.neu = []; this.runde(s); },
      tun(s, art) {
        if (art === 'neu') { this.start(s); return; }
        if (art === 'drucken') s.stufe = 2;
        if (art === 'wiederholen') { s.stufe = 3; s.neu = s.erst.filter((x) => x.p < 0.05).map(() => mlsMittel(mlwZiehen(200, 64, 22)) - mlsMittel(mlwZiehen(200, 64, 22))); }
      },
      html(s) {
        const g = s.erst.filter((x) => x.p < 0.05).map((x) => x.diff), n = g.length, knopf = [['drucken', 'Publish only the exciting ones'], ['wiederholen', 'Repeat the published ones'], ['neu', 'Start again']][s.stufe - 1];
        return mlwTun([knopf.concat(s.stufe < 3)]) + mlwBild('simWahl', 'Each dot is one study (simulated)')
          + (s.stufe > 1 ? mlwLegende([[MLC.orange, 'published'], [MLC.matt, 'in the drawer']].concat(s.stufe > 2 ? [[MLC.gruen, 'repeated']] : [])) : '')
          + mlwErgebnis(s.stufe === 1 ? '100 teams, 100 results. In this world choosing changes nothing, so the results spread around 0. Some are far away from it, just by luck.'
            : s.stufe === 2 ? 'Only **' + n + ' of 100** teams found a clear effect in the expected direction. Their articles are printed. The other ' + (100 - n) + ' results stay in a drawer. Whoever reads the ' + n + ' articles thinks: people like a chosen car **' + mlwZ(mlsMittel(g), 0) + ' points** more. The truth is 0.'
            : 'Now other teams repeat the ' + n + ' published studies with 200 people in each group. On average they find **' + mlwZ(Math.abs(mlsMittel(s.neu)), 1) + ' points** instead of ' + mlwZ(mlsMittel(g), 0) + '. The famous effect is gone. We do not know whether this is what happened with the lottery tickets, but it shows how it can happen.');
      },
    },
    bigfive: {
      start(s) { s.n = 4; s.werte = null; },
      tun(s, art, wert) { if (art === 'n') s.n = +wert; if (art === 'n' && !s.werte) return; const W = mlwB5Wert(), sem = mlwB5Fehler(W.N, s.n); s.werte = mlwZiehen(100, W.wert, sem).map((x) => Math.max(1, Math.min(5, x))); },
      html(s) {
        const W = mlwB5Wert(), N = W.N, [lo, hi] = mlwB5Bereich(N, W.wert, s.n);
        return mlwB5Wahl() + mlwWahl('Statements for each trait', 'n', [4, 8, 16, 32].map((n) => [n, String(n)]), s.n) + mlwTun([['hundert', 'Answer again 100 times', true]])
          + mlwBild('simB5', 'Comparison group and ' + (W.eigen ? 'your score' : 'the score of an example person') + ' (the ranges are calculated)')
          + (s.werte ? mlwLegende([[MLC.gruen, 'the same person, answering again (simulated)']]) : '')
          + mlwErgebnis('With **' + s.n + ' statements** the [[ki|95% range]] goes from [[prozentrang|percentile]] ' + mlwB5Rang(N, lo) + ' to ' + mlwB5Rang(N, hi) + '.' + (s.werte ? ' If the score was exactly right, answering again would give the green dots. ' + s.werte.filter((x) => x >= lo - 1e-9 && x <= hi + 1e-9).length + ' of these 100 are inside the range.' : s.n === 4 ? ' That is a lot. Now try more statements.' : ''));
      },
    },
  };
  function mlwSim(id) { if (!mlw.sim[id]) { mlw.sim[id] = {}; MLW_SIM[id].start(mlw.sim[id]); } return mlw.sim[id]; }
  function mlwSimHtml(id) { return MLW_SIM[id].html(mlwSim(id)); }

  // ---- Der Kurs ----
  function mlwKursHtml(id) {
    const K = MLW_KURS[id], k = mlwKurs(id), n = k.schritt, r = mlErster(id), D = mlwDaten(id);
    if (mlw.id !== id) { mlw.id = id; mlw.sim = {}; mlw.weg = false; }
    mlw.r = r; mlw.E = D.E;
    const titel = [K.frage, r ? 'Your run' : 'What people do in this study', id === 'bigfive' ? 'From answers to knowledge' : 'What we do with the data', K.idee.titel, 'Your data', 'Your turn'][n - 1];
    const inhalt = [mlwSchrittFrage, mlwSchrittLauf, mlwSchrittAuswertung, mlwSchrittIdee, mlwSchrittDaten, mlwSchrittDu][n - 1](id, K, k, r, D);
    return '<p class="mlw-wo">' + mlEsc(mlwTitel(id)) + ' <span>Step ' + n + ' of 6</span></p><ol class="mlw-schritte">'
      + MLW_SCHRITTE.map((s, i) => '<li><button type="button" data-mlw="schritt" data-n="' + (i + 1) + '"' + (i + 1 === n ? ' aria-current="step"' : '') + (i + 1 <= k.bis ? ' class="mlw-war"' : '') + ' aria-label="Step ' + (i + 1) + ': ' + s + '"><b>' + (i + 1) + '</b><span>' + s + '</span></button></li>').join('') + '</ol>'
      + '<h1 id="mlw-titel" tabindex="-1">' + mlEsc(titel) + '</h1>' + inhalt
      + '<div class="ml-knoepfe mlw-weiter">' + (n > 1 ? '<button type="button" data-mlw="schritt" data-n="' + (n - 1) + '">Back</button>' : '<button type="button" data-ml="portal">Back to overview</button>')
      + (n < 6 ? '<button type="button" class="ml-los" data-mlw="schritt" data-n="' + (n + 1) + '">Next: ' + MLW_SCHRITTE[n] + '</button>' : '<button type="button" class="ml-los" data-mlw="fertig">Done</button>') + '</div>';
  }
  // Schritt 1: die Frage. Erst selbst schaetzen, dann das Ergebnis der ersten Studie.
  function mlwSchrittFrage(id, K, k, r) {
    const p = K.prognose, hat = k.prognose !== null, w = hat ? k.prognose : mlw.raten[id] === undefined ? p.start : mlw.raten[id];
    const nah = hat && w >= p.antwort() - (p.max - p.min) * 0.05 && w <= (p.bis ? p.bis() : p.antwort()) + (p.max - p.min) * 0.05;
    return (id === 'bigfive' ? '' : mlwP((r ? 'You took part in a [[replikation|replication]].' : 'This study is a [[replikation|replication]].') + ' That means: we repeat a study that is already published and look whether the same thing happens again.'))
      + K.vor() + '<div class="mlw-raten" id="mlw-raten">'
      + (hat ? '<p class="mlw-ergebnis">Your guess: <b>' + mlEsc(p.text(w)) + '</b>. The answer: <b id="mlw-loesung">' + mlEsc(p.loesung) + '</b>.' + (nah ? ' Very close!' : '') + '</p>'
        : '<label for="mlw-prognose">' + mlEsc(p.frage) + '</label><input type="range" id="mlw-prognose" min="' + p.min + '" max="' + p.max + '" step="' + p.schritt + '" value="' + w + '"><div class="mlw-raten-zeile"><output id="mlw-prognose-wert" for="mlw-prognose">' + mlEsc(p.text(w)) + '</output><button type="button" class="ml-los" data-mlw="raten">Show the answer</button></div>')
      + '</div>' + (hat ? '<div id="mlw-nach">' + K.nach() + mlwQuellenHtml(K.quellen) + '</div>' : '');
  }
  // Schritt 2: der eigene Lauf.
  function mlwSchrittLauf(id, K, k, r) { return r ? K.lauf(r) : mlwNichtGespielt() + K.gruppen(); }
  // Schritt 3: die Auswertung mit den simulierten Daten.
  function mlwTeil(n, titel, html) { return '<section class="mlw-teil"><h2><span class="mlw-nr">' + n + '</span>' + mlEsc(titel) + '</h2>' + html + '</section>'; }
  function mlwSimuliertHtml(was) { return '<div class="mlw-simuliert"><b>Simulated data</b><span>' + mlwText(was) + '</span></div>'; }
  function mlwSchrittAuswertung(id, K, k, r, D) {
    if (id === 'bigfive') return mlwAuswertungB5(r);
    const o = 'study/' + MLW_ORDNER[id] + '/', kopf = mlwSimuliertHtml('There are no real data yet. We collect them only after the [[ethik|ethics approval]]. Until then we test the analysis with numbers made by a computer. They say nothing about real people.');
    if (D.stand !== 'da') return kopf + mlwLadenHtml(D);
    const E = D.E, A = K.auswertung(E, r), grund = r && !r.gewertet;
    return kopf
      + mlwTeil(1, 'Fix the rules first', mlwP('Before anybody plays, we write down the plan. So nobody can change the rules later to get a nicer result. This is called [[plan|preregistration]].') + mlwP(K.plan) + '<p>' + mlwLink(o + 'preregistration.html', 'Read the plan (draft)') + '</p>')
      + mlwTeil(2, 'Sort out', mlwP('Not every run can be used. The rules for this are part of the plan. In the simulated data this happens:')
        + '<table class="ml-tab mlw-tab" id="mlw-aussortiert"><tbody><tr><td>All runs</td><td>' + mlwZ(E.alle) + '</td></tr>' + E.schritte.map(([name, weg]) => '<tr class="ml-leise"><td>' + mlEsc(name) + '</td><td>' + (weg ? '−' + weg : '0') + '</td></tr>').join('') + '<tr class="mlw-summe"><td>Runs we use</td><td>' + mlwZ(E.n) + '</td></tr></tbody></table>'
        + (r ? mlwP(grund ? 'Your run would be left out here, because it was not your first one or you already knew the explanation.' : 'Your run would stay in. It was your first one, and nothing is missing.') : ''))
      + mlwTeil(3, 'Look at the data', A.bild) + mlwTeil(4, 'Calculate', A.rechnen) + mlwTeil(5, 'Say what it means', A.heisst)
      + mlwMehr('Do it yourself', mlwP('You can calculate all this again. The data and the code are public. The code is written in R, a free program for statistics.') + '<ul><li>' + mlwLink(o + 'mock_data.csv', 'The simulated data (table)') + '</li><li>' + mlwLink(o + 'analysis.R', 'The code of the analysis') + '</li></ul>');
  }
  function mlwAuswertungB5(r) {
    const W = mlwB5Wert();
    return mlwTeil(1, 'Compare the score', mlwP('A score of ' + mlwZ(W.wert, 2) + ' says little on its own. So we compare it with other people: 2,663 first-year students in the USA who rated the same statements for the study of Donnellan and colleagues.')
        + '<div id="mlw-b5-norm">' + mlwB5NormHtml() + '</div>')
      + mlwTeil(2, 'Be careful', mlwP('Almost all of these students were 18 or 19 years old, and they did not drive through gates. So the comparison is only rough. And this is not a diagnosis.'))
      + mlwTeil(3, 'What we want to find out', mlwP('One person is not enough to test a questionnaire. With many players we can check:') + '<ul><li>' + mlwText('Do people hit the gate they want? This is what the practice run is for.') + '</li><li>' + mlwText('Do the four statements of a trait fit together? This is called [[reliabel|reliability]].') + '</li><li>' + mlwText('Do the scores look like those from the usual questionnaire?') + '</li></ul>')
      + mlwTeil(4, 'Where we are', mlwP('The other studies already have a written [[plan|plan]] and [[simuliert|simulated data]]. For this one we still have to write them. Real data come only after that and after the [[ethik|ethics approval]].') + '<p>' + mlwLink(MLW_GITHUB + '/blob/main/study/big-five/README.md', 'Read the description (draft)') + '</p>');
  }
  function mlwB5NormHtml() {
    const W = mlwB5Wert(), p = mlwB5Rang(W.N, W.wert), [lo, hi] = mlwB5Bereich(W.N, W.wert);
    return mlwB5Wahl() + mlwBild('b5Norm', 'Comparison group and ' + (W.eigen ? 'your score' : 'the score of an example person'))
      + mlwP('The blue area shows the people with a lower score' + (W.eigen ? ' than you' : '') + '. This is [[prozentrang|percentile]] **' + p + '**. The bar below the curve is the [[ki|95% range]]. It goes from percentile ' + mlwB5Rang(W.N, lo) + ' to ' + mlwB5Rang(W.N, hi) + '.');
  }
  // Schritt 4: die Idee dahinter, zum Ausprobieren.
  function mlwSchrittIdee(id, K, k, r, D) {
    if (MLW_SIM[id].braucht && D.stand !== 'da') return mlwLadenHtml(D);
    return K.idee.text(D.E) + '<div class="mlw-sim" id="mlw-sim">' + mlwSimHtml(id) + '</div><div class="mlw-merke">' + mlwText(K.idee.merke) + '</div>';
  }
  // Schritt 5: die eigenen Daten.
  const mlwJa = (v) => (v ? 'yes' : 'no'), mlwSek = (ms) => (ms > 0 ? mlwZ(ms / 1000, 3) + ' s' : 'none');
  const MLW_WERTNAMEN = { niedrig: 'low number', hoch: 'high number', allein: 'alone', gegner: 'with an opponent', bestes: 'do your best', ziel: 'target time', gewaehlt: 'car chosen', zugelost: 'car by lot', schneller: 'faster', langsamer: 'slower', tastatur: 'keyboard', touch: 'touch', gamepad: 'gamepad', unbekannt: 'unknown', klein: 'small', mittel: 'medium', gross: 'large' };
  const mlwWert = (v) => String(v).split('+').map((x) => MLW_WERTNAMEN[x] || x).join(' and ');
  const MLW_FELDER = [
    ['bedingung', 'Your group', mlwWert], ['einschaetzung_vorher', 'Rating before', (v) => 'better than ' + v + '%'], ['einschaetzung_nachher', 'Rating after', (v) => 'better than ' + v + '%'],
    ['anker_s', 'The number you got', (v) => v + ' s'], ['anker_antwort', 'Faster or slower?', mlwWert], ['schaetzung_s', 'Your estimate', (v) => v + ' s'], ['ziel_s', 'Target time', (v) => v + ' s'],
    ['gefallen', 'How much you like the car', (v) => v + ' of 100'], ['tausch', 'Car swapped', mlwJa], ['uebung_ms', 'Practice lap', mlwSek], ['runden_ms', 'Timed laps', (v) => (v.length ? v.map(mlwSek).join(', ') : null)],
    ['b5', '20 answers', (v) => (v.antworten || []).join(' ')], ['b5', 'Practice run', (v) => (v.probefahrt || []).map((x) => x.tor).join(' ')],
    ['alter', 'Age', String], ['geschlecht', 'Gender', (v) => t((ML_GESCHLECHT.find((g) => g[0] === v) || ['', 'keine Angabe'])[1])], ['eingabe', 'Input device', mlwWert], ['bildschirm', 'Screen size', mlwWert],
    ['bilder_s', 'Pictures per second', String], ['abbrueche', 'Drives stopped early', String], ['kurse_vorher', 'Explanations opened before', String], ['gewertet', 'Counts as first run', mlwJa], ['zeit', 'Date', (v) => mlDatum(v)], ['code', 'Random code', String],
  ];
  function mlwSchrittDaten(id, K, k, r) {
    const weg = [[true, r ? 'You played this study on ' + mlDatum(r.zeit) + '.' : 'You play the study.'], [!!r, (id === 'bigfive' ? 'Your answers are' : 'Your answers and lap times are') + ' saved on this device, under a random code' + (r ? ' (' + String(r.code).replace(/-/g, '\u2011') + ')' : '') + '.'],
      [null, 'Ethics approval. We are waiting for it. Until then nothing is sent.'], [false, 'People take part and agree that their data are sent without their name.'], [false, 'We calculate as planned.'], [false, 'We plan to make the data public without names, so everyone can check them.'], [false, 'The result. We want to show it here, too.']];
    if (!r) weg[0][0] = false;
    let h = mlwP(r ? 'This is what happens to the data of your run.' : 'This is what happens to the data of a run.') + '<ol class="mlw-weg">' + weg.map(([da, text]) => '<li class="' + (da ? 'mlw-da' : da === null ? 'mlw-hier' : 'mlw-dann') + '">' + (da === null ? '<b>Now: </b>' : '') + mlEsc(text) + '</li>').join('') + '</ol>';
    if (!r) return h + mlwNichtGespielt() + '<div class="mlw-reihe"><button type="button" data-mlw="seite" data-seite="daten">What is stored, and what for</button></div>';
    const zeilen = MLW_FELDER.map(([f, name, wie]) => { const v = r[f]; if (v === null || v === undefined || v === '') return ''; const x = wie(v); return x === null || x === '' ? '' : '<tr><td>' + mlEsc(name) + '</td><td>' + mlEsc(x) + '</td></tr>'; }).join('');
    return h + mlwH2('What is stored') + '<table class="ml-tab mlw-tab" id="mlw-felder"><tbody>' + zeilen + '</tbody></table>' + mlwP('The file "Download everything" also has technical entries, such as the version of the game. Not stored: your name, your e-mail address, your location.')
      + mlwH2('Take a look yourself') + mlwP('You can download your run. The table opens in any spreadsheet program.' + (id === 'bigfive' ? '' : ' It has the same columns as our simulated data, so our code can read it.'))
      + '<div class="mlw-reihe"><button type="button" data-mlw="csv">Download as a table (CSV)</button><button type="button" data-mlw="json">Download everything (JSON)</button></div>'
      + mlwH2('Changed your mind?') + mlwP('Now you know what the study was about. If you do not want your run to be used, delete it. You do not have to say why.')
      + '<div class="mlw-reihe"><button type="button" class="ml-warn" data-mlw="lauf-weg">' + (mlw.weg ? 'Tap again to delete your run' : 'Delete my run') + '</button></div>';
  }
  // Schritt 6: Fragen, Vorhersage, eigene Idee.
  function mlwQuizHtml(id) {
    const Q = MLW_KURS[id].quiz, k = mlwKurs(id).quiz;
    return Q.map((q, i) => {
      const w = k[i], a = w === undefined ? null : q.a[w];
      return '<fieldset class="mlw-frage" data-q="' + i + '"><legend>' + (i + 1) + '. ' + mlEsc(q.f) + '</legend><div class="mlw-antworten">'
        + q.a.map((x, j) => '<button type="button" data-mlw="antwort" data-q="' + i + '" data-a="' + j + '" aria-pressed="' + (w === j) + '"' + (w === j ? ' class="' + (x[1] ? 'mlw-ja' : 'mlw-nein') + '"' : '') + '>' + mlEsc(x[0]) + '</button>').join('')
        + '</div><p class="mlw-antwort" aria-live="polite">' + mlwAntwortText(a) + '</p></fieldset>';
    }).join('');
  }
  function mlwAntwortText(a) { return a ? '<b>' + (a[1] ? '✓' : '✗') + '</b> ' + mlEsc(a[2]) + (a[1] ? '' : ' Try again.') : ''; }
  // Nach einer Antwort nur diese Frage auffrischen (Fokus und Vorlesen bleiben heil).
  function mlwQuizAntwort(feld, q, w) {
    feld.querySelectorAll('button').forEach((e, j) => { e.setAttribute('aria-pressed', String(j === w)); e.className = j === w ? (q.a[j][1] ? 'mlw-ja' : 'mlw-nein') : ''; });
    feld.querySelector('.mlw-antwort').innerHTML = mlwAntwortText(q.a[w]);
  }
  const mlwSicherText = (v) => (v === 50 ? 'no idea' : v > 50 ? v + '% yes' : (100 - v) + '% no');
  function mlwSchrittDu(id, K, k) {
    const v = mlw.sicher[id] !== undefined ? mlw.sicher[id] : k.vorhersage ? k.vorhersage.wert : 50;
    return mlwH2('Three questions') + '<div id="mlw-quiz">' + mlwQuizHtml(id) + '</div>'
      + mlwH2('Your forecast') + mlwP(K.vorhersage)
      + '<div class="mlw-raten"><label for="mlw-sicher">Move the slider: 0 is a certain no, 100 is a certain yes.</label><input type="range" id="mlw-sicher" min="0" max="100" step="5" value="' + v + '"><div class="mlw-raten-zeile"><output id="mlw-sicher-wert" for="mlw-sicher">' + mlwSicherText(v) + '</output><button type="button" data-mlw="vorhersage">' + (k.vorhersage ? 'Change my forecast' : 'Save my forecast') + '</button></div>'
      + '<p class="ml-leise" id="mlw-vorhersage-da" aria-live="polite">' + (k.vorhersage ? 'Saved on this device: ' + mlwSicherText(k.vorhersage.wert) + '. You find it in your research passport.' : '') + '</p></div>'
      + mlwP('Can people without a degree in psychology do this? In a study from 2020, 233 of them judged 27 findings: will a repetition work or not? They were right in 59% of the cases. That is better than guessing.')
      + mlwH2('Your idea') + '<label for="mlw-idee">What would you do differently in this study? What should we test next?</label><textarea id="mlw-idee" rows="4" maxlength="1000">' + mlEsc(k.idee) + '</textarea>'
      + '<p class="ml-leise">Your idea stays on this device. If you like, copy it or post it on GitHub. There it is public, and you need an account.</p>'
      + '<div class="mlw-reihe"><button type="button" data-mlw="kopieren">Copy</button><a class="mlw-knopf" id="mlw-idee-link" href="' + mlEsc(mlwIdeeLink(id, k.idee)) + '" target="_blank" rel="noopener noreferrer">Post it on GitHub</a><span class="ml-leise" id="mlw-kopiert" aria-live="polite"></span></div>'
      + mlwH2('What you learned') + '<div class="mlw-merke"><b>' + mlEsc(K.gelernt[0]) + '.</b> ' + mlEsc(K.gelernt[1]) + '</div>' + mlwQuellenHtml(['hoogeveen'].concat(K.quellen));
  }
  function mlwIdeeLink(id, text) { return MLW_GITHUB + '/issues/new?title=' + encodeURIComponent('Idea: ' + mlwTitel(id)) + '&body=' + encodeURIComponent(text || ''); }

  // ---- Vor dem Spielen lesen ----
  function mlwVorabHtml(id) {
    const st = ML_STUDIEN.find((x) => x.id === id);
    return '<p class="mlw-wo">' + mlEsc(mlwTitel(id)) + '</p><h1 id="mlw-titel" tabindex="-1">Read first or play first?</h1>'
      + mlwP('If you know what a study is about, you may play differently, even if you do not want to. So your run can only count if you play first.')
      + mlwP('Playing takes about ' + st.dauer + ' minutes. After that you can read everything.')
      + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="start" data-studie="' + id + '">Play first</button><button type="button" data-mlw="lesen" data-studie="' + id + '">Read now (my run will not count)</button><button type="button" data-ml="portal">Back to overview</button></div>';
  }

  // ---- Seiten hinter den Studien ----
  function mlwAllgemeinHtml(s) {
    const S = MLW_SEITEN.find((x) => x[0] === s) || MLW_SEITEN[0];
    return '<nav class="mlw-wahl mlw-seiten" aria-label="Behind the studies">' + MLW_SEITEN.map(([id, name]) => '<button type="button" data-mlw="seite" data-seite="' + id + '"' + (id === S[0] ? ' class="ml-an" aria-current="page"' : '') + '>' + mlEsc(name) + '</button>').join('') + '</nav>'
      + '<h1 id="mlw-titel" tabindex="-1">' + mlEsc(S[1]) + '</h1>' + { weg: mlwSeiteWeg, daten: mlwSeiteDaten, pass: mlwSeitePass, woerter: mlwSeiteWoerter }[S[0]]()
      + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="portal">Back to overview</button></div>';
  }
  function mlwSeiteWeg() {
    return mlwP('A single number in a newspaper often has a long way behind it. These are the steps.')
      + '<ol class="mlw-weg mlw-lang">' + MLW_WEG.map(([name, text, stand]) => '<li class="' + ({ fertig: 'mlw-da', jetzt: 'mlw-hier', spaeter: 'mlw-dann' })[stand] + '"><b>' + mlEsc(name) + '</b>' + (stand === 'jetzt' ? ' <span class="mlw-marke">ManyLaps is here</span>' : '') + '<br>' + mlwText(text) + '</li>').join('') + '</ol>'
      + mlwH2('Why repeat studies?') + mlwP('In 2015 a large team of researchers published [[replikation|repetitions]] of 100 studies from psychology. Almost all of the first studies had found a clear effect. In the new studies it was only about a third.')
      + mlwBild('osc', 'Studies with a clear effect') + mlwP('The effects were also smaller, on average about half as big. This does not mean that all the other studies are wrong. A new study can also miss an effect. But it shows: one study is not enough. That is why ManyLaps repeats studies.')
      + mlwH2('Where does the name come from?') + mlwP('ManyLaps plays on Many Labs, a project in which 36 groups repeated psychological studies together. They had many labs. We have many laps.')
      + mlwH2('Why a racing game?') + mlwP('Most studies in psychology use short texts and questions. In a game people really do something, and they can be better or worse at it. So we can see whether an old result also holds in a new situation.')
      + mlwQuellenHtml(['osc', 'klein', 'ecsa']);
  }
  function mlwSeiteDaten() {
    return mlwH2('Now: test mode') + mlwP('Everything you enter and drive is stored only on this device. Nobody else can see it, not even we. You can download it or delete it at any time.') + mlwP('Your guesses, forecasts and ideas from the explanations stay on this device, too. They are not part of a study.')
      + mlwH2('Later: the real study') + mlwP('Real data come only after the [[ethik|ethics approval]]. Before anything is sent, there will be a new consent text, and you decide again. Then this will happen:')
      + '<ol class="mlw-weg">' + ['Your runs are sent under a random code, without your name.', 'Runs that cannot be used are left out, by rules that were fixed before.', 'We calculate as planned.', 'We plan to make the data public without names, so everyone can check the result.'].map((x) => '<li class="mlw-dann">' + mlEsc(x) + '</li>').join('') + '</ol>'
      + mlwH2('What is stored, and what for') + '<table class="ml-tab mlw-tab mlw-links"><tbody>' + MLW_WOZU.map(([a, b]) => '<tr><td><b>' + mlEsc(a) + '</b></td><td>' + mlEsc(b) + '</td></tr>').join('') + '</tbody></table>'
      + mlwP('Not stored: your name, your e-mail address, your location.')
      + mlwH2('Your rights') + mlwP('Taking part is voluntary. You can stop at any time, and you can delete your data on the start page. How this works after data were sent will be in the final consent text.');
  }
  function mlwPassStand() {
    const w = mlwWissen(), kurs = (id) => w.kurs[id] || {};
    return { gespielt: ML_STUDIEN.filter((s) => mlErster(s.id)).length, gelernt: ML_STUDIEN.filter((s) => kurs(s.id).fertig).length, vorhersagen: ML_STUDIEN.filter((s) => kurs(s.id).vorhersage).length };
  }
  function mlwSeitePass() {
    const S = mlwPassStand(), n = ML_STUDIEN.length, ideen = ML_STUDIEN.map((s) => [s.id, mlwKurs(s.id).idee]).filter((x) => x[1]), offen = ML_STUDIEN.find((s) => !mlErster(s.id) && !mlwNichtGewertet(s.id));
    const haken = (da, text) => '<span class="' + (da ? 'mlw-ok' : 'mlw-offen') + '">' + (da ? '✓ ' : '') + mlEsc(text) + '</span>', neu = mlw.zuletzt && MLW_KURS[mlw.zuletzt];
    return (neu ? '<div class="mlw-merke" id="mlw-neu"><b>New in your passport: ' + mlEsc(neu.gelernt[0]) + '.</b> ' + mlEsc(neu.gelernt[1]) + '</div>' : '')
      + mlwP('You played **' + S.gespielt + ' of ' + n + '** studies, learned **' + S.gelernt + ' of ' + n + '** ideas and made **' + S.vorhersagen + '** ' + (S.vorhersagen === 1 ? 'forecast' : 'forecasts') + '.')
      + '<div class="mlw-stempel">' + ML_STUDIEN.map((s) => {
        const k = mlwKurs(s.id), r = mlErster(s.id), K = MLW_KURS[s.id], fertig = !!k.fertig;
        return '<div class="mlw-stempel-karte' + (fertig ? ' mlw-voll' : '') + '" data-studie="' + s.id + '"><b>' + mlEsc(mlwTitel(s.id)) + '</b>' + haken(!!r, r ? 'Played on ' + mlDatum(r.zeit) : 'Not played yet') + haken(fertig, fertig ? 'Idea: ' + K.gelernt[0] : 'Idea: still open')
          + haken(!!k.vorhersage, k.vorhersage ? 'Forecast: ' + mlwSicherText(k.vorhersage.wert) : 'No forecast yet') + (r || mlwWissen().kurs[s.id] ? '<button type="button" data-mlw="kurs" data-studie="' + s.id + '">' + (fertig ? 'Read again' : 'What was it about?') + '</button>' : '') + '</div>';
      }).join('') + '</div>'
      + (offen ? '<p>Next study: <b>' + mlEsc(mlwTitel(offen.id)) + '</b></p><div class="mlw-reihe"><button type="button" class="ml-los" data-ml="start" data-studie="' + offen.id + '">Start</button></div>' : '')
      + (ideen.length ? mlwH2('Your ideas') + '<ul>' + ideen.map(([id, x]) => '<li><b>' + mlEsc(mlwTitel(id)) + '</b> ' + mlEsc(x) + '</li>').join('') + '</ul>' : '')
      + mlwH2('Four ways to join in') + '<div class="mlw-gruppen">' + MLW_MITMACHEN.map(([name, text, wohin, knopf]) => '<div class="mlw-gruppe"><b>' + mlEsc(name) + '</b><span>' + mlEsc(text) + '</span>' + (knopf ? wohin === 'portal' ? '' : '<span>' + mlwLink(wohin, knopf) + '</span>' : '') + '</div>').join('') + '</div>'
      + '<p class="ml-leise">Research with volunteers who do more than fill in forms is called citizen science. We try to follow the ' + mlwLink(MLW_QUELLEN.ecsa[1], 'ten principles of citizen science') + '.</p>';
  }
  function mlwSeiteWoerter() {
    return mlwP('Tap on an underlined word anywhere in ManyLaps to see its meaning.')
      + '<dl class="mlw-woerter">' + Object.keys(MLW_WOERTER).map((k) => MLW_WOERTER[k]).sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' })).map(([w, text]) => '<div><dt>' + mlEsc(w) + '</dt><dd>' + mlEsc(text) + '</dd></div>').join('') + '</dl>'
      + '<p>' + mlEsc('More words: ') + mlwLink(MLW_QUELLEN.forrt[1], 'glossary of FORRT') + ', written by a large community of researchers.</p>';
  }

  // ---- Stellen im Portal und auf der Ergebnisseite ----
  // Knoepfe einer Studienkarte (98z ruft das im Portal): gespielt, nur gelesen oder neu.
  function mlwKartenKnoepfe(id) {
    const erst = mlErster(id), W = mlwWissen(), k = W.kurs[id], kurs = (los) => '<button type="button"' + (los ? ' class="ml-los"' : '') + ' data-mlw="kurs" data-studie="' + id + '">' + (!k || k.fertig || !(k.schritt > 1) ? 'What was it about?' : 'Continue: What was it about?') + '</button>';
    if (erst) return kurs(!(k && k.fertig)) + '<button type="button" data-ml="meine" data-studie="' + id + '">' + mlEsc(t('Meine Ergebnisse')) + '</button><button type="button" data-ml="start" data-studie="' + id + '">' + mlEsc(t('Nochmal spielen (zählt nicht)')) + '</button>';
    if (mlwNichtGewertet(id)) return '<button type="button" class="ml-los" data-ml="start" data-studie="' + id + '">Play (not counted)</button>' + kurs(false);
    return '<button type="button" class="ml-los" data-ml="start" data-studie="' + id + '">' + mlEsc(t('Starten')) + '</button><button type="button" class="mlw-leise-knopf" data-mlw="kurs" data-studie="' + id + '">Just read about it</button>';
  }
  function mlwPortalHtml() {
    const S = mlwPassStand(), n = ML_STUDIEN.length;
    return '<h2>Behind the studies</h2><div class="mlw-karten">' + MLW_SEITEN.map(([id, name, text]) => '<button type="button" data-mlw="seite" data-seite="' + id + '"><b>' + mlEsc(name) + '</b><span>' + mlEsc(id === 'pass' ? S.gespielt + ' of ' + n + ' studies played, ' + S.gelernt + ' of ' + n + ' ideas learned.' : text) + '</span></button>').join('') + '</div>';
  }
  function mlwEinladung(id) {
    return '<div class="mlw-einladung"><b>Find out what is behind it</b><span>You took part in research. In a few minutes you can see how it works: the old study, your own run, how we analyse the data, and one idea behind it to try out.</span><button type="button" class="ml-los" data-mlw="kurs" data-studie="' + id + '">What was it about?</button></div>';
  }

  // ---- Zeichnen, Klicks, Eingaben ----
  function mlwHtml() { return ml.schritt === 'vorab' ? mlwVorabHtml(ml.studie) : ml.schritt === 'seite' ? mlwAllgemeinHtml(mlw.seite) : mlwKursHtml(ml.studie); }
  // Ganze Seite neu, ohne zu springen (nach dem Laden der Zahlen oder nach dem eigenen Tipp).
  function mlwNeuZeichnen() { const app = $('ml-app'), y = app ? app.scrollTop : 0; mlZeichnen(); if (app) app.scrollTop = y; }
  // Nur einen Teil neu; der gedrueckte Knopf behaelt den Fokus.
  function mlwErsetzen(id, html, knopf) {
    const el = $(id);
    if (!el) return;
    const merk = knopf ? Object.keys(knopf.dataset).map((k) => '[data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()) + '="' + knopf.dataset[k] + '"]').join('') : '', h = el.offsetHeight;
    el.style.minHeight = h + 'px';   // sonst springt die Seite, waehrend das Bild neu gezeichnet wird
    el.innerHTML = html;
    mlwBilderMalen(el);
    el.style.minHeight = '';
    const neu = knopf && (el.querySelector(merk) || el.querySelector('.mlw-tun button')), sagt = el.querySelector('.mlw-ergebnis');
    if (neu) neu.focus({ preventScroll: true });
    if (sagt) mlwAnsagen(sagt.textContent);
  }
  // Fuer Vorleseprogramme: ein ersetzter Text wird nicht von selbst vorgelesen.
  function mlwAnsagen(text) {
    let e = $('mlw-ansage');
    if (!e) { e = document.createElement('div'); e.id = 'mlw-ansage'; e.setAttribute('aria-live', 'polite'); e.setAttribute('data-i18n-skip', ''); document.body.appendChild(e); }
    e.textContent = text;
  }
  function mlwZeigen(schritt, studie) {
    ml.schritt = schritt;
    if (studie) ml.studie = studie;
    mlw.weg = false;
    mlwTippWeg();
    mlZeichnen();
    const app = $('ml-app'), h = $('mlw-titel');
    if (app) app.scrollTop = 0;
    if (h) h.focus({ preventScroll: true });
  }
  function mlwKlick(b) {
    const a = b.dataset.mlw, id = b.dataset.studie || ml.studie;
    ml.loeschen = false;
    if (a !== 'lauf-weg') mlw.weg = false;
    if (a === 'wort') { mlwBlatt(b.dataset.wort); return; }
    if (a === 'seite') { mlw.seite = b.dataset.seite; if (mlw.seite !== 'pass') mlw.zuletzt = ''; mlwZeigen('seite'); return; }
    if (a === 'kurs') {
      if (!mlErster(id) && !mlwNichtGewertet(id)) { mlwZeigen('vorab', id); return; }
      const k = mlwKurs(id);
      mlwKursSetzen(id, k.fertig ? { schritt: 1 } : {});
      mlwZeigen('wissen', id);
      return;
    }
    if (a === 'lesen') { const w = mlwWissen(); w.vorab[id] = new Date().toISOString(); mlSchreiben(MLW_STORE, w); mlwKursSetzen(id, {}); mlwZeigen('wissen', id); return; }
    if (a === 'schritt') { const n = Math.max(1, Math.min(6, +b.dataset.n || 1)); mlwKursSetzen(id, { schritt: n, bis: Math.max(n, mlwKurs(id).bis) }); mlwZeigen('wissen', id); return; }
    if (a === 'fertig') { const k = mlwKurs(id); mlw.zuletzt = k.fertig ? '' : id; mlwKursSetzen(id, { fertig: k.fertig || new Date().toISOString() }); mlw.seite = 'pass'; mlwZeigen('seite'); return; }
    if (a === 'raten') { const e = $('mlw-prognose'); if (e) mlwKursSetzen(id, { prognose: +e.value }); mlwNeuZeichnen(); const l = $('mlw-raten'); if (l) { l.setAttribute('tabindex', '-1'); l.focus({ preventScroll: true }); mlwAnsagen(l.textContent); } return; }
    if (a === 'laden') { delete MLW_DATEN[id]; mlwNeuZeichnen(); return; }
    if (a === 'sim') { MLW_SIM[id].tun(mlwSim(id), b.dataset.art, b.dataset.wert); mlwErsetzen('mlw-sim', mlwSimHtml(id), b); return; }
    if (a === 'b5f') {
      mlw.b5f = b.dataset.wert;
      if (mlw.sim.bigfive) mlw.sim.bigfive.werte = null;
      if ($('mlw-b5-rechnung')) mlwErsetzen('mlw-b5-rechnung', mlwB5Rechnung(mlw.r), b);
      if ($('mlw-b5-norm')) mlwErsetzen('mlw-b5-norm', mlwB5NormHtml(), b);
      if ($('mlw-sim')) mlwErsetzen('mlw-sim', mlwSimHtml('bigfive'), b);
      return;
    }
    if (a === 'antwort') { const q = Object.assign({}, mlwKurs(id).quiz); q[b.dataset.q] = +b.dataset.a; mlwKursSetzen(id, { quiz: q }); mlwQuizAntwort(b.closest('.mlw-frage'), MLW_KURS[id].quiz[+b.dataset.q], +b.dataset.a); return; }
    if (a === 'vorhersage') { const e = $('mlw-sicher'); mlwKursSetzen(id, { vorhersage: { wert: +e.value, zeit: new Date().toISOString() } }); mlwNeuZeichnen(); const n = document.querySelector('[data-mlw="vorhersage"]'); if (n) n.focus({ preventScroll: true }); return; }
    if (a === 'kopieren') { mlwKopieren(); return; }
    if (a === 'csv') { mlwDatei('manylaps_' + MLW_ORDNER[id] + '.csv', mlwCsvText(mlErster(id)), 'text/csv'); return; }
    if (a === 'json') { mlwDatei('manylaps_' + MLW_ORDNER[id] + '.json', JSON.stringify(mlErster(id), null, 2), 'application/json'); return; }
    if (a === 'lauf-weg') {
      if (!mlw.weg) { mlw.weg = true; mlwNeuZeichnen(); const n = document.querySelector('[data-mlw="lauf-weg"]'); if (n) n.focus({ preventScroll: true }); return; }
      const w = mlwWissen(); w.entfernt[id] = new Date().toISOString(); mlSchreiben(MLW_STORE, w);
      mlSchreiben(ML_STORE, mlListe().filter((x) => x.studie !== id));
      mlwZeigen('wissen', id);
      const app = $('ml-app'), h = app && app.querySelector('h1');
      if (h) h.insertAdjacentHTML('afterend', '<p class="mlw-notiz" role="status">Your run is deleted. Only a note stays on this device that you played before, because a second run would not be a first one.</p>');
    }
  }
  function mlwEingabe(e) {
    if (e.id === 'mlw-prognose') { mlw.raten[ml.studie] = +e.value; const o = $('mlw-prognose-wert'); if (o) o.textContent = MLW_KURS[ml.studie].prognose.text(+e.value); return true; }
    if (e.id === 'mlw-sicher') { mlw.sicher[ml.studie] = +e.value; const o = $('mlw-sicher-wert'); if (o) o.textContent = mlwSicherText(+e.value); return true; }
    if (e.id === 'mlw-idee') { mlwKursSetzen(ml.studie, { idee: e.value.slice(0, 1000) }); const l = $('mlw-idee-link'); if (l) l.href = mlwIdeeLink(ml.studie, e.value); return true; }
    return false;
  }
  function mlwKopieren() {
    const e = $('mlw-idee'), m = $('mlw-kopiert'), sagen = (s) => { if (m) m.textContent = s; };
    if (!e || !e.value.trim()) { sagen('Write something first.'); return; }
    const alt = () => { e.focus(); e.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (x) { ok = false; } sagen(ok ? 'Copied.' : 'Please copy the text by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(e.value).then(() => sagen('Copied.'), alt); else alt();
  }
  // Eine Zeile wie in mock_data.csv (Spalten, Anfuehrungszeichen, NA, TRUE und FALSE wie write.csv in R).
  function mlwCsvText(r) {
    if (!r) return '';
    const l = r.runden_ms || [], z = Object.assign({}, r, { runde1_ms: l[0], runde2_ms: l[1], runde3_ms: l[2] }), kopf = ['code', 'zeit', 'alter', 'geschlecht'], rund = ['uebung_ms', 'runde1_ms', 'runde2_ms', 'runde3_ms'];
    ((r.b5 || {}).antworten || []).forEach((x, i) => { z['antwort' + (i + 1)] = x; });
    const S = { btae: ['auto', 'eingabe', 'einschaetzung_vorher', 'einschaetzung_nachher'].concat(rund, ['mittel_ms', 'beste_ms', 'abbrueche', 'gewertet', 'kurse_vorher']),
      anker: ['auto', 'eingabe', 'bedingung', 'uebung_ms', 'anker_s', 'anker_antwort', 'schaetzung_s', 'runde1_ms', 'runde2_ms', 'runde3_ms', 'beste_ms', 'mittel_ms', 'gewertet', 'kurse_vorher'],
      gegner: ['auto', 'eingabe', 'bedingung'].concat(rund, ['beste_ms', 'mittel_ms', 'abbrueche', 'gewertet', 'kurse_vorher']),
      ziel: ['auto', 'eingabe', 'bedingung', 'uebung_ms', 'ziel_s', 'runde1_ms', 'runde2_ms', 'runde3_ms', 'beste_ms', 'mittel_ms', 'abbrueche', 'gewertet', 'kurse_vorher'],
      wahl: ['eingabe', 'bedingung', 'auto_vorher', 'auto', 'gefallen', 'tausch'].concat(rund, ['beste_ms', 'mittel_ms', 'abbrueche', 'gewertet', 'kurse_vorher']),
      bigfive: ['auto', 'eingabe'].concat(ML_B5_ITEMS.map((it) => 'antwort' + it.nr), ['abbrueche', 'gewertet', 'kurse_vorher']) }[r.studie || 'btae'];
    const wert = (v) => (v === null || v === undefined || v === '' ? 'NA' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? String(v) : '"' + String(v).replace(/"/g, '""') + '"'), sp = kopf.concat(S);
    return sp.map((x) => '"' + x + '"').join(',') + '\n' + sp.map((x) => wert(z[x])).join(',') + '\n';
  }
  function mlwDatei(name, text, art) {
    const url = URL.createObjectURL(new Blob([text], { type: art + ';charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  // Ein Wort erklaeren: Blatt am unteren Rand. <dialog>, weil vor.js Tasten auf den Studienseiten schluckt (Escape schliesst
  // einen modalen Dialog trotzdem, und der Fokus kehrt danach zum Wort zurueck).
  function mlwBlatt(k) {
    const w = MLW_WOERTER[k];
    if (!w) return;
    let d = $('mlw-blatt');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'mlw-blatt'; d.setAttribute('data-i18n-skip', ''); d.setAttribute('lang', 'en'); d.setAttribute('aria-labelledby', 'mlw-blatt-wort');
      d.addEventListener('click', (ev) => { if (ev.target === d || ev.target.closest('button')) d.close(); });
      document.body.appendChild(d);
    }
    d.innerHTML = '<div><b id="mlw-blatt-wort">' + mlEsc(w[0]) + '</b><p>' + mlEsc(w[1]) + '</p><button type="button" autofocus>Close</button></div>';
    if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
  }
  // Hinweis beim Zeigen auf ein Bild (data-tipp), mit Maus, Finger oder Tastatur.
  function mlwTippWeg() { const e = $('mlw-tipp'); if (e) e.hidden = true; }
  function mlwTipp(z, x, y) {
    let e = $('mlw-tipp');
    if (!e) { e = document.createElement('div'); e.id = 'mlw-tipp'; e.setAttribute('data-i18n-skip', ''); e.setAttribute('aria-hidden', 'true'); document.body.appendChild(e); }
    e.textContent = z.dataset.tipp;
    e.hidden = false;
    const w = e.offsetWidth, h = e.offsetHeight;
    e.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, x - w / 2)) + 'px';
    e.style.top = (y - h - 14 > 6 ? y - h - 14 : y + 20) + 'px';
  }
  function mlwAufbauen(app) {
    const zeig = (ev) => (ev.target && ev.target.closest ? ev.target.closest('[data-tipp]') : null);
    ['pointermove', 'pointerdown'].forEach((art) => app.addEventListener(art, (ev) => { const z = zeig(ev); if (z) mlwTipp(z, ev.clientX, ev.clientY); else mlwTippWeg(); }, { passive: true }));
    app.addEventListener('pointerleave', mlwTippWeg);
    app.addEventListener('scroll', mlwTippWeg, { passive: true });
    app.addEventListener('focusin', (ev) => { const z = zeig(ev); if (z && z.matches(':focus-visible')) { const r = z.getBoundingClientRect(); mlwTipp(z, r.left + r.width / 2, r.top + r.height / 2); } });
    app.addEventListener('focusout', mlwTippWeg);
    let breit = window.innerWidth, spaeter = 0;
    window.addEventListener('resize', () => { if (window.innerWidth === breit) return; breit = window.innerWidth; clearTimeout(spaeter); spaeter = setTimeout(() => { if (!app.hidden) mlwBilderMalen(app); }, 120); });
  }

  const MLW_CSS = `
.ml-karte a{color:#8fb4e3}
/* Lange Fragen als Ueberschrift: normale Schreibweise (OmegaSim setzt h1 und h2 in Grossbuchstaben) */
.mlw h1,.mlw h2{text-transform:none;letter-spacing:0}
.mlw h1{font-size:26px}
.mlw h2{font-size:19px}
.mlw-wo{color:#9aa7b4;font-size:14px;display:flex;justify-content:space-between;gap:12px}
.mlw-schritte{display:flex;gap:6px;list-style:none;margin:6px 0 16px}
.ml-karte ol.mlw-schritte{padding:0}
.ml-karte .mlw-schritte li{flex:1 1 0;min-width:0;margin:0}
#ml-app .mlw-schritte button{width:100%;height:100%;min-height:48px;padding:5px 2px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:12px;line-height:1.25;background:transparent;border-color:#263041;color:#9aa7b4}
#ml-app .mlw-schritte button b{font-size:15px}
#ml-app .mlw-schritte button.mlw-war{color:#e6edf3;border-color:#33425a}
#ml-app .mlw-schritte button[aria-current]{background:#e6edf3;border-color:#e6edf3;color:#0d1117}
#ml-app h1:focus{outline:none}
#ml-app button.mlw-wort{display:inline;min-height:0;padding:2px 0;margin:0;border:0;border-radius:3px;background:none;color:inherit;font:inherit;text-align:inherit;text-decoration:underline dotted #8fb4e3 2px;text-underline-offset:4px;cursor:help}
.mlw-fest{white-space:nowrap}
#ml-app .mlw-fest button.mlw-wort{white-space:normal}
#ml-app button.mlw-wort:hover{color:#fff;text-decoration-style:solid}
#ml-app button:focus-visible,#ml-app a:focus-visible,#ml-app summary:focus-visible,#ml-app input:focus-visible,#ml-app textarea:focus-visible{outline:2px solid #8fb4e3;outline-offset:2px}
.mlw-bild{margin:16px 0;padding:14px 14px 8px;background:#111821;border:1px solid #263041;border-radius:12px}
.mlw-bild figcaption{font-weight:700;font-size:15px;line-height:1.35;margin:0 0 10px}
.mlw-svg{display:block;max-width:100%;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.mlw-zeig{outline:none}
.mlw-zeig:hover,.mlw-zeig:focus-visible{fill:#ffffff12}
.mlw-bild summary{color:#9aa7b4;font-size:13px;cursor:pointer;padding:8px 0;width:max-content}
.mlw-tabelle{overflow-x:auto}
.mlw-tab th{padding:6px 8px;border-bottom:1px solid #33425a;text-align:right;font-size:13px;color:#9aa7b4;font-weight:600}
.mlw-tab th:first-child{text-align:left}
.mlw-tab td:not(:first-child){text-align:right;font-variant-numeric:tabular-nums}
.mlw-links td:not(:first-child),.mlw-links td:last-child{text-align:left}
.mlw-tab tr.mlw-summe td{font-weight:700;border-bottom:0}
.mlw-legende{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px;color:#9aa7b4;margin:-6px 0 8px!important}
.mlw-legende i{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px;vertical-align:-1px}
.mlw-gruppen{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin:14px 0}
.mlw-gruppe{display:flex;flex-direction:column;gap:4px;padding:12px 14px;background:#111821;border:1px solid #263041;border-radius:10px;font-size:15px}
.mlw-gruppe.mlw-du{border-color:#e6edf3}
.mlw-marke{display:inline-block;padding:0 8px;border-radius:10px;background:#e6edf3;color:#0d1117;font-size:12px;font-weight:700;line-height:19px;vertical-align:1px;white-space:nowrap}
.mlw-marke.mlw-dreh{background:#2b3a50;color:#e6edf3}
.mlw-raten{margin:16px 0;padding:14px;background:#111821;border:1px solid #263041;border-radius:12px}
.mlw-raten label{display:block;font-weight:600}
.mlw-raten input[type=range]{width:100%;height:44px;margin:4px 0;accent-color:#c8102e}
.mlw-raten-zeile{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.mlw-raten output{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}
.mlw-raten p{margin:6px 0 0}
.mlw-raten:focus{outline:none}
#mlw-ansage{position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.mlw-ergebnis{font-size:17px;min-height:3em}
.mlw-raten .mlw-ergebnis{min-height:0;margin:0}
.mlw-wahl{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.mlw-wahl>span{flex-basis:100%;font-size:14px;color:#9aa7b4}
#ml-app .mlw-wahl button{padding:8px 14px;min-width:52px}
.mlw-tun,.mlw-reihe{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:12px 0}
.mlw-merke{margin:18px 0;padding:14px 16px;background:#16263a;border-radius:12px;font-size:17px}
.mlw-notiz{padding:10px 14px;background:#1c2633;border-radius:10px;font-size:15px}
.mlw-simuliert{display:flex;flex-wrap:wrap;gap:4px 12px;margin:12px 0;padding:12px 14px;background:#2b2208;border:1px solid #5c4710;border-radius:12px;font-size:15px}
.mlw-simuliert b{color:#f8dd8b;flex-basis:100%}
.mlw-teil{margin:26px 0 0}
.mlw-teil h2{display:flex;align-items:center;gap:10px}
.mlw-nr{flex:none;width:28px;height:28px;border-radius:50%;background:#e6edf3;color:#0d1117;font-size:15px;line-height:28px;text-align:center}
.mlw-mehr{margin:16px 0;border-top:1px solid #263041;border-bottom:1px solid #263041}
.mlw-mehr summary{cursor:pointer;padding:12px 0;font-weight:600}
.mlw-quellen{font-size:14px;overflow-wrap:anywhere}
.ml-karte ol.mlw-weg{list-style:none;padding:0;margin:14px 0}
.ml-karte .mlw-weg li{position:relative;margin:0;padding:0 0 14px 32px}
.mlw-weg li::before{content:"";position:absolute;left:5px;top:6px;width:10px;height:10px;border-radius:50%;border:2px solid #5d6c80;background:#0d1117}
.mlw-weg li::after{content:"";position:absolute;left:11px;top:22px;bottom:-4px;width:2px;background:#263041}
.mlw-weg li:last-child::after{display:none}
.mlw-weg li.mlw-da::before{background:#e6edf3;border-color:#e6edf3}
.mlw-weg li.mlw-hier::before{background:#c8102e;border-color:#c8102e;box-shadow:0 0 0 4px #c8102e40}
.mlw-weg li.mlw-dann{color:#b3bec9}
.mlw-frage{border:0;padding:0;margin:20px 0;min-width:0}
.mlw-frage legend{font-weight:600;padding:0;margin-bottom:8px}
#ml-app .mlw-antworten button{display:block;width:100%;text-align:left;margin:8px 0}
#ml-app .mlw-antworten button.mlw-ja{border-color:#3fb950;background:#12261a}
#ml-app .mlw-antworten button.mlw-nein{border-color:#e76624;background:#2a190f}
.mlw-antwort{min-height:1.5em}
#ml-app textarea{width:100%;font:inherit;color:#e6edf3;background:#0d1117;border:1px solid #33425a;border-radius:8px;padding:10px;margin-top:8px;resize:vertical}
.ml-karte a.mlw-knopf{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;color:#e6edf3;background:#1c2633;border:1px solid #33425a;border-radius:8px;text-decoration:none}
.ml-karte a.mlw-knopf:hover{border-color:#5b7398}
.mlw-karten{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin:12px 0}
#ml-app .mlw-karten button{display:flex;flex-direction:column;justify-content:flex-start;gap:2px;text-align:left;padding:12px 14px;background:#111821;border-color:#263041}
#ml-app .mlw-karten button:hover{border-color:#5b7398}
.mlw-karten span{font-size:14px;color:#9aa7b4}
#ml-app button.mlw-leise-knopf{background:none;border-color:transparent;text-decoration:underline;text-underline-offset:3px;color:#b3bec9}
.mlw-einladung{display:flex;flex-direction:column;align-items:flex-start;gap:8px;margin:22px 0;padding:16px;background:#16263a;border-radius:12px}
.mlw-einladung b{font-size:18px}
.mlw-stempel{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:14px 0}
.mlw-stempel-karte{display:flex;flex-direction:column;gap:3px;padding:12px 14px;border:1px dashed #33425a;border-radius:10px;font-size:14px}
.mlw-stempel-karte.mlw-voll{border:1px solid #3fb950;background:#101d17}
.mlw-stempel-karte b{font-size:15px;line-height:1.3;margin-bottom:4px}
#ml-app .mlw-stempel-karte button{margin-top:auto;align-self:flex-start;padding:6px 12px}
.mlw-offen{color:#8b98a6}
.mlw-woerter dt{font-weight:700;margin-top:14px}
.mlw-woerter dd{margin:2px 0 0;color:#cfd8e3}
#mlw-blatt{position:fixed;inset:auto 0 0 0;width:100%;max-width:680px;margin:0 auto;padding:0;border:1px solid #33425a;border-bottom:0;border-radius:16px 16px 0 0;background:#16202c;color:#e6edf3;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
#mlw-blatt>div{padding:18px 20px max(18px,env(safe-area-inset-bottom))}
#mlw-blatt b{font-size:19px}
#mlw-blatt p{margin:6px 0 14px}
#mlw-blatt button{font:inherit;color:#e6edf3;background:#1c2633;border:1px solid #33425a;border-radius:8px;padding:10px 16px;min-height:44px;cursor:pointer}
#mlw-blatt button:focus-visible{outline:2px solid #8fb4e3;outline-offset:2px}
#mlw-blatt::backdrop{background:#000a}
#mlw-tipp{position:fixed;z-index:2147483100;max-width:260px;padding:6px 10px;border-radius:8px;background:#e6edf3;color:#0d1117;font:600 13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;pointer-events:none}
#mlw-tipp[hidden]{display:none}
@media (max-width:600px){#ml-app .mlw-schritte button{min-height:44px}.mlw-schritte button span{display:none}.mlw-bild{padding:12px 10px 6px;margin-left:-6px;margin-right:-6px}.mlw-merke,.mlw-ergebnis{font-size:16px}}
`;
