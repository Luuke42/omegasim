  // ===== SELBSTTESTS: ALLES GESPROCHENE (80m, 80a, 80c, 80d, 80e, 73, 74, 74b, 60d4), v2.1.21 =====
  // Jeder Satz, den die App sagen kann, je Stimme. Ruft dieselben Textfunktionen wie das Spiel; kommt ein neuer Satz dazu, muss er hier hinein.
  function stimmenAlleSaetze(spr) {
    const de = spr === 'de', S = { funk: new Set(), sprecher: new Set(), beifahrer: new Set() }, F = (s) => S.funk.add(s), N = (s) => S.sprecher.add(s), B = (s) => S.beifahrer.add(s);
    const m = { lang, einr: ansagenEinreihen, an: Object.assign({}, ansageAn), statusAn, statusFeld, statusAbstand, statusBestZeit, zustand: ansagenZustand, uhr: rennZeitJetzt, latch: Object.assign({}, ansageLatch), q: ansageWarteschlange, ev: rennEreignisAn.damage,
      pakete: ST.pakete, rs: raceState, rm: raceMode, rl: raceLimit, rt: raceLapTimes, ab: raceStartedAt, dmg: damage, ty: tyres, fu: fuel, hud: showHudToast, batt: new Set(batteryLatchSet), krit: new Set(batteryKritLatchSet), blink: typeof blinkCar === 'function' ? blinkCar : null,
      fm: fahrModusVirtuell, va: vfAktiv };
    try {
      lang = spr; ST.pakete = {};   // sonst stuende fuer eine Marke ohne Aufnahme schon "Wagen" im Satz (stimmeKennt), und der Test saehe sie nicht
      // Renningenieur: Runden, Sektoren, Warnungen, Status
      for (let z = 0; z < 36000; z += z < 2100 ? 1 : 37) F(lapSpeechText(z * 100, z % 3 === 0));
      for (let nr = 1; nr <= 10; nr++) for (let z = nr; z < 2500; z += 11) F(sektorAnsageText(nr, z * 100));
      F(de ? 'Boxenstopp eingeleitet' : 'Pit stop initiated'); for (const x of CAR_TAGS) F(x.wort + (de ? ': Akku fast leer' : ': battery low'));   // die Namen, die jedes Auto von allein bekommt
      ansagenEinreihen = (art, text, ersatz) => { (ansageStimme(art) === 'funk' ? F : N)(ersatz || text); return true; }; ansageWarteschlange = true; rennEreignisAn.damage = false; showHudToast = () => {}; if (m.blink) blinkCar = () => {};
      for (const k in ansageAn) ansageAn[k] = true; Object.assign(ansageLatch, { damage: false, fuel: false, tyre: false, rain: null, battery: false, batterycrit: false }); batteryLatchSet.clear(); batteryKritLatchSet.clear();
      const c1 = { blinking: true }, c2 = { blinking: true };
      for (const w of [{ rain: false }, { rain: true }, { rain: false }, { health: 0.05 }, { fuel: 0.05 }, { tyre: 0.05 }, { battery: 0.2 }, { battery: 0.03 }, { batteries: [{ car: c1, label: 'Max', value: 0.2 }, { car: c2, label: 'Eva', value: 0.05 }] }]) ansagenPruefen(w);
      statusFeld = () => null; statusAn = () => false; for (const s of ['racing', 'finished', 'idle']) { raceState = s; F(statusAnsageText()); }
      let i = 0; raceState = 'racing'; statusAn = () => true; statusFeld = () => ({ rows: Array(2 + i % 19).fill({}), ich: (i / 19 | 0) % (2 + i % 19) }); statusAbstand = () => (i * 7 % 1300) / 10; statusBestZeit = () => i * 1370 % 200000; ansagenZustand = () => ({ tyre: (i % 101) / 100 }); rennZeitJetzt = () => 0;
      for (; i < 3700; i++) {
        raceMode = i % 2 ? 'laps' : 'endurance'; raceLimit = i % 2 ? i % 400 : 90; raceStartedAt = i % 2 ? null : i * 1000 - 90 * 60000; raceLapTimes = i % 2 ? [] : [{ ms: i * 730 % 400000 }]; damage = i % 101; fuel = i % 101; tyres = MISCHUNG_FOLGE[i % 4]; F(statusAnsageText());
      }
      // Streckensprecher: Rennstand, Ergebnis, Intro, Ereignisse, Zufallsereignisse, gelbe Flagge, Meisterschaft, Startruf
      N(START_ANSAGE); N(RENNSTAND_PROBE[spr]);
      const autos = []; for (const f of CAR_COLORS.map((c) => c.id).concat('unbekannt')) for (const k of Object.keys(RENNSTAND_MODELLWORT.de)) for (const role of ['ghost', 'player', 'player2', 'player3', 'player4']) autos.push({ farbeId: f, modellId: k, role });
      for (const virt of [false, true]) {
        fahrModusVirtuell = () => virt; vfAktiv = () => virt;
        autos.forEach((x, k) => {
          for (const erg of [false, true]) N(rennstandText([1, 2, 3].map((platz) => Object.assign({ platz, rundenZurueck: 0, msZurueck: (platz - 1) * 1200 }, autos[(k + platz * 101) % autos.length])), 5, erg, spr));
          const nr = rennstandSpielerNr(x.role); N(rennEreignisText('damage', Object.assign({ nr }, x), 0, spr)); N(autoGelbText(Object.assign({ nr, sektor: k % 11 }, x), spr)); N(meisterAnsageSatz('sieger', { nr: k % 10 + 1, x: Object.assign({ rolle: x.role }, x) }, spr)); N(meisterAnsageSatz('abschluss', { x: Object.assign({ rolle: x.role }, x), pkt: k % 260 }, spr));
          N(meisterAnsageSatz('ende', { nr: k % 10 + 1, x: Object.assign({ rolle: x.role }, x), von: k % 9 + 2, kg: k % 101, naechstes: { format: MEISTER_FORMATE[k % 4].id, umfang: 5 } }, spr));
        });
      }
      fahrModusVirtuell = m.fm; vfAktiv = m.va;
      const x0 = { farbeId: 'rot', modellId: 'bmw', role: 'ghost' };
      for (let z = 0; z < 9000; z += z < 700 ? 1 : 13) N(rennstandText([1, 2, 3].map((platz) => Object.assign({ platz, rundenZurueck: 0, msZurueck: platz === 1 ? 0 : platz === 2 ? z * 100 : z * 170 }, x0)), 1 + z % 300, false, spr));
      for (let k = 0; k <= 130; k++) { N(rennstandText([{ platz: 2, rundenZurueck: k + 1 }, { platz: 3, rundenZurueck: 0, msZurueck: null }].map((q) => Object.assign(q, x0)), 5, k % 2 > 0, spr)); N(rennEreignisText('penalty', { nr: k % 4 + 1 }, k / (k % 3 ? 1 : 2) + 1, spr)); }
      for (const nr of [1, 2, 3, 4]) N(rennEreignisText('pit', { nr }, 0, spr));
      for (const mo of Object.keys(RENNINTRO_MODUS)) for (let k = 0; k <= 300; k += k < 60 ? 1 : 7) for (const s of rennintroSaetze(mo, k, k % 2 ? 'rain' : 'dry', k % 21, Array(k % 13).fill(x0), spr)) N(s);
      for (const k of zevAnsageSchluessel()) N(zevAnsageText(k, spr)); for (let k = 0; k <= 10; k++) N(autoGelbText({ text: 'Fremder', sektor: k }, spr, true));
      for (let k = 1; k <= 10; k++) N(meisterAnsageSatz('willkommen', { n: k }, spr)); for (let k = 1; k <= 200; k++) MEISTER_FORMATE.forEach((f, j) => N(meisterAnsageSatz('intro', { nr: k % 10 + 1, von: (k / 10 | 0) % 10 + 1, ev: { format: f.id, umfang: k, wetter: MEISTER_WETTER[(k + j) % 3][0] }, ballast: k % 2 > 0 }, spr)));
      N(meisterAnsageSatz('ende', { fertig: true, von: 3, nr: 3 }, spr));
      // Beifahrer: alle Noten, die der Streckenbau schreiben kann (vfRallyeVorausBauen, 60d4), die Meter dahinter, und zwei echte Etappen
      const MOD = { 1: ['', 'eng'], 2: ['', 'lang', 'machtZu', 'machtAuf'], 3: ['', 'lang', 'machtZu', 'machtAuf', 'kuppe'], 4: ['', 'lang', 'machtZu', 'machtAuf', 'kuppe'], 5: ['', 'machtZu', 'machtAuf', 'kuppe'], 6: ['', 'kuppe'] };
      for (const dir of [-1, 1]) for (let grad = 1; grad <= 6; grad++) for (const mod of MOD[grad]) B(vfRallyeSprechText({ typ: 'kurve', dir, grad, mod }, spr) + ' ' + vfRallyeSprechText({ typ: 'kurve', dir: -dir, grad: (grad - 1) % 4 + 1, mod: 'in' }, spr));
      for (const seed of [11, 4711]) { const R = vfRallyeStageNeu(seed); vfRallyeVorausBauen(R, 9000); for (const n of R.noten) { const tx = vfRallyeSprechText(n, spr); if (tx) B(tx); } }
      for (const w of VF_RALLYE_WEITEN) B(w + '.'); for (const surf of Object.keys(VF_RALLYE_BELAGWORT)) B(vfRallyeSprechText({ typ: 'belag', surf }, spr)); for (const n of [{ typ: 'wetter', mod: 'schnee' }, { typ: 'wetter' }, { typ: 'kuppe' }]) B(vfRallyeSprechText(n, spr));
      for (const w of ['funk', 'beifahrer']) S[w].add(STIMME_PROBE[w][spr]);
    } finally {
      ST.pakete = m.pakete; lang = m.lang; ansagenEinreihen = m.einr; Object.assign(ansageAn, m.an); statusAn = m.statusAn; statusFeld = m.statusFeld; statusAbstand = m.statusAbstand; statusBestZeit = m.statusBestZeit; ansagenZustand = m.zustand; rennZeitJetzt = m.uhr; Object.assign(ansageLatch, m.latch); ansageWarteschlange = m.q; rennEreignisAn.damage = m.ev;
      raceState = m.rs; raceMode = m.rm; raceLimit = m.rl; raceLapTimes = m.rt; raceStartedAt = m.ab; damage = m.dmg; tyres = m.ty; fuel = m.fu; showHudToast = m.hud; if (m.blink) blinkCar = m.blink;
      batteryLatchSet.clear(); batteryKritLatchSet.clear(); for (const c of m.batt) batteryLatchSet.add(c); for (const c of m.krit) batteryKritLatchSet.add(c);
      fahrModusVirtuell = m.fm; vfAktiv = m.va;
    }
    return S;
  }

  stAdd('Stimmen v2.1.21: jeder Satz der App hat Aufnahmen, deutsch und englisch, und die Dateien sind heil', async () => {
    if (location.protocol === 'file:') return { skip: true, mass: 'ohne Server keine Aufnahmen' };
    const f = [], mass = []; let kb = 0;
    for (const spr of ['de', 'en']) {
      const S = stimmenAlleSaetze(spr);
      for (const wer of ['funk', 'sprecher', 'beifahrer']) {
        const n = 'stimme_' + wer + '_' + spr, j = await (await fetch('audio/' + n + '.json', { cache: 'no-store' })).json(), o = new Uint8Array(await (await fetch('audio/' + n + '.ogg', { cache: 'no-store' })).arrayBuffer());
        const P = stimmePaket(j.k, null), fehlt = new Set(), genutzt = new Set(); let schief = 0, ohne = 0, stueck = 0;
        for (const s of S[wer]) {
          const F = stimmeFolge(s, spr, wer, P);
          if (!F) { ohne++; for (const w of stimmeWorte(s, spr, P)) if (![...P.k.keys()].some((k) => (' ' + k.replace(/\.?(#\d)?$/, '') + ' ').indexOf(' ' + w.w + ' ') >= 0)) fehlt.add(w.w); if (ohne <= 3) fehlt.add('„' + s.slice(0, 90) + '“'); continue; }
          stueck += F.length; const W = stimmeWorte(s, spr, P); let p = 0;
          for (const x of F) { const k = x.key.split('#')[0]; genutzt.add(k); p += k.replace(/\.$/, '').split(' ').length; if ((W[p - 1].nach === '.') !== k.endsWith('.')) schief++; }
        }
        if (ohne) f.push(n + ': ' + ohne + ' Sätze ohne Aufnahme (' + [...fehlt].slice(0, 12).join(', ') + ')');
        const tot = [...P.k.keys()].filter((k) => !genutzt.has(k.split('#')[0])); if (tot.length) f.push(n + ': nie gebraucht: ' + tot.slice(0, 8).join(', ') + (tot.length > 8 ? ' (' + tot.length + ')' : ''));
        // Die Datei: Bausteine lückenlos hintereinander, jeder ein eigener Ogg-Anfang.
        let bis = 0; for (const [k, [a, l]] of Object.entries(j.k).sort((x, y) => x[1][0] - y[1][0])) { if (a !== bis || l < 200 || String.fromCharCode(o[a], o[a + 1], o[a + 2], o[a + 3]) !== 'OggS') { f.push(n + ': ' + k + ' beschädigt'); break; } bis = a + l; }
        if (bis !== o.length) f.push(n + ': ' + o.length + ' Bytes statt ' + bis); kb += o.length / 1024;
        if (schief > S[wer].size * 0.02) f.push(n + ': ' + schief + ' Bausteine mit falscher Betonung (Satzmitte statt Satzende)');
        mass.push(wer + ' ' + spr + ' ' + S[wer].size + ' Sätze aus ' + P.k.size + ' Bausteinen, ' + (stueck / S[wer].size).toFixed(1) + ' je Satz');
      }
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + mass.join('; ') + '; ' + Math.round(kb) + ' KB' };
  });

  // ---- Die Regeln, mit einem kleinen erfundenen Paket ----------------------------------------------------------------------
  const stimmeTestPaket = (...l) => stimmePaket(Object.fromEntries(l.map((k, i) => [k, [i * 4, 4]])), new ArrayBuffer(l.length * 4));

  stAdd('Stimmen v2.1.21: so wenige Aufnahmen wie möglich, richtige Satzmelodie, nie dieselbe Fassung zweimal, ein unbekanntes Wort = kein Satz', () => {
    const f = [], P = stimmeTestPaket('24 komma', '18 komma', '100', '3', '3.', '4.', '6.', 'platz 2', 'platz 2 von', 'von', 'sektor', 'sektor 3.', 'frei.', 'bestzeit.', 'bestzeit.#2', 'bestzeit.#3', '24 point', '250.');
    const pruef = (satz, soll, spr = 'de') => { const F = stimmeFolge(satz, spr, 'x', P), ist = F ? F.map((x) => x.key.replace(/#\d/, '')).join(' | ') : 'nichts'; if (ist !== soll) f.push('„' + satz + '“: ' + ist + ' statt ' + soll); return F; };
    pruef('24,3.', '24 komma | 3.'); pruef('118,4', '100 | 18 komma | 4.'); pruef('24.3', '24 point | 3.', 'en'); pruef('250.', '250.');
    pruef('Platz zwei von sechs!', 'platz 2 von | 6.'); pruef('Sektor 3.', 'sektor 3.'); pruef('Sektor 3 frei.', 'sektor | 3 | frei.');
    pruef('Platz 2. Von 6.', 'platz 2 | von | 6.');   // nie über ein Satzende hinweg
    pruef('Bestzeit, 3.', 'bestzeit. | 3.');          // lieber mit der falschen Melodie als gar nicht
    pruef('Max auf Platz 2.', 'nichts');
    const p = pruef('Sektor: 3, frei.', 'sektor | 3 | frei.'); if (p && p.map((x) => x.pause).join() !== '0.22,0.1,0.3') f.push('Pausen ' + p.map((x) => x.pause).join());
    let vor = '', gleich = 0; const arten = new Set(); for (let i = 0; i < 60; i++) { const k = stimmeFolge('Bestzeit!', 'de', 'x', P)[0].key; if (k === vor) gleich++; vor = k; arten.add(k); }
    if (gleich || arten.size !== 3) f.push('Fassungen: ' + arten.size + ', ' + gleich + ' mal dieselbe hintereinander');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Zahlen, Zahlwörter, Satzende, Satzmitte, Pausen, drei Fassungen' };
  });

  stAdd('Stimmen v2.1.21: erst die Aufnahmen, eigene Namen mit der Stimme des Geräts, ohne sie derselbe Satz ohne Namen', async () => {
    const f = [], m = { ctx: audioCtx, pakete: ST.pakete, puffer: ST.puffer, log: ST.log, modus: rennstandStimmenModus, da: rennstandWebSpeechVerfuegbar, spiel: ansagenPufferSpielen, text: ansagenTextSpielen };
    try {
      audioCtx = { decodeAudioData: async () => ({ duration: 1 }) }; ST.puffer = new Map(); ST.log = []; ST.pakete = { funk_de: stimmeTestPaket('akku fast leer.') };
      const ohne = 'Akku fast leer.', mit = 'Max: Akku fast leer.', A = 'Aufnahme akku fast leer.';
      for (const [modus, geraet, text, soll, o] of [['auto', true, ohne, A], ['auto', true, mit, 'Gerät ' + mit], ['auto', false, mit, A], ['clips', true, mit, A], ['browser', true, ohne, 'Gerät ' + ohne], ['browser', false, ohne, A],
        ['auto', true, ohne, 'still', { gueltig: () => false }]]) {
        let ist = 'still'; rennstandStimmenModus = modus; rennstandWebSpeechVerfuegbar = () => geraet;
        ansagenPufferSpielen = async (t) => { ist = 'Aufnahme ' + t.map((x) => x.key).join('+'); return true; }; ansagenTextSpielen = async (t) => { ist = 'Gerät ' + t; return true; };
        await ansagenSprechen(text, 'de', 'funk', Object.assign({ ersatz: ohne }, o)); if (ist !== soll) f.push(modus + (geraet ? '' : ' ohne Gerätestimme') + ', „' + text + '“: ' + ist + ' statt ' + soll);
      }
    } finally { audioCtx = m.ctx; ST.pakete = m.pakete; ST.puffer = m.puffer; ST.log = m.log; rennstandStimmenModus = m.modus; rennstandWebSpeechVerfuegbar = m.da; ansagenPufferSpielen = m.spiel; ansagenTextSpielen = m.text; }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'automatisch, nur Aufnahmen, nur Gerätestimme, mit und ohne Stimme im Gerät, abgebrochen = still' };
  });

  stAdd('Stimmen v2.1.25: eine Marke ohne Aufnahme heißt „Wagen“, statt den ganzen Satz der Gerätestimme zu geben', () => {
    const f = [], m = { p: ST.pakete, modus: rennstandStimmenModus, da: rennstandWebSpeechVerfuegbar, fm: fahrModusVirtuell, va: vfAktiv }, x = { farbeId: 'rot', modellId: 'ferrari' }, marke = RENNSTAND_MODELLWORT.de.ferrari;
    const pruef = (was, soll) => { const ist = ansageAuto(x, 'de', true); if (ist !== soll) f.push(was + ': ' + ist + ' statt ' + soll); };
    try {
      fahrModusVirtuell = () => true; vfAktiv = () => false;
      rennstandStimmenModus = 'auto'; rennstandWebSpeechVerfuegbar = () => true;
      ST.pakete = {}; pruef('Paket noch nicht da', 'der rote ' + marke);
      ST.pakete = { sprecher_de: stimmeTestPaket('der rote ' + marke.toLowerCase() + '.', 'der rote wagen.') }; pruef('mit Aufnahme', 'der rote ' + marke);
      ST.pakete = { sprecher_de: stimmeTestPaket('der rote ferrari.', 'der rote wagen.') }; pruef('umbenannt, nicht gesprochen', 'der rote Wagen');
      rennstandStimmenModus = 'browser'; pruef('nur Gerätestimme', 'der rote ' + marke);
    } finally { ST.pakete = m.p; rennstandStimmenModus = m.modus; rennstandWebSpeechVerfuegbar = m.da; fahrModusVirtuell = m.fm; vfAktiv = m.va; }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'mit Aufnahme, ohne Aufnahme, Paket fehlt noch, nur Gerätestimme' };
  });

  stAdd('Stimmen v2.1.42: echte Autos nutzen echte Markennamen (DE/EN), virtuelles Fahren bleibt neutral', () => {
    const f = [], m = { p: ST.pakete, modus: rennstandStimmenModus, da: rennstandWebSpeechVerfuegbar, fm: fahrModusVirtuell, va: vfAktiv };
    const x = { farbeId: 'gruen', modellId: 'bmw' }, k = { farbeId: 'rot', modellId: 'vwkaefer' };
    try {
      rennstandStimmenModus = 'auto'; rennstandWebSpeechVerfuegbar = () => true; ST.pakete = {};
      fahrModusVirtuell = () => false; vfAktiv = () => false;
      if (ansageAuto(x, 'de', true) !== 'der grüne BMW') f.push('echt DE bmw: ' + ansageAuto(x, 'de', true));
      if (ansageAuto(x, 'en', true) !== 'the green BMW') f.push('echt EN bmw: ' + ansageAuto(x, 'en', true));
      if (ansageAuto(k, 'de', true) !== 'der rote VW Käfer') f.push('echt DE kaefer: ' + ansageAuto(k, 'de', true));
      if (ansageAuto(k, 'en', true) !== 'the red Volkswagen Beetle') f.push('echt EN kaefer: ' + ansageAuto(k, 'en', true));
      fahrModusVirtuell = () => true; vfAktiv = () => false;
      if (ansageAuto(x, 'de', true) !== 'der grüne Bavaria') f.push('virtuell DE bmw: ' + ansageAuto(x, 'de', true));
      if (ansageAuto(x, 'en', true) !== 'the green Bavaria') f.push('virtuell EN bmw: ' + ansageAuto(x, 'en', true));
    } finally { ST.pakete = m.p; rennstandStimmenModus = m.modus; rennstandWebSpeechVerfuegbar = m.da; fahrModusVirtuell = m.fm; vfAktiv = m.va; }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'echt: BMW/VW Käfer/Volkswagen Beetle, virtuell: Bavaria' };
  });

  stAdd('Stimmen v2.1.21: passt das Verzeichnis nicht zum Ton (Zwischenspeicher nach einem Update), wird beides frisch geholt', async () => {
    const f = [], echt = window.fetch, j = { k: { 'eins.': [0, 5], 'zwei.': [5, 3] } };
    const probe = async (alt, neu) => {
      const l = []; window.fetch = async (u, o) => { const r = !!o && o.cache === 'reload'; l.push(u.split('.').pop() + (r ? ' frisch' : '')); return { ok: true, json: async () => j, arrayBuffer: async () => new ArrayBuffer(r ? neu : alt) }; };
      try { const P = await stimmeHolen('test'); return P.k.size + ' Bausteine, ' + P.daten.byteLength + ' Bytes, ' + l.join('+'); } catch (e) { return e.message + ', ' + l.join('+'); } finally { window.fetch = echt; }
    };
    for (const [a, b, soll] of [[8, 0, '2 Bausteine, 8 Bytes, json+ogg'], [7, 8, '2 Bausteine, 8 Bytes, json+ogg+json frisch+ogg frisch'], [7, 9, '9 Bytes statt 8, json+ogg+json frisch+ogg frisch']]) { const ist = await probe(a, b); if (ist !== soll) f.push(ist + ' statt ' + soll); }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'passt = einmal laden, passt nicht = einmal frisch, dann aufgeben' };
  });

  stAdd('Stimmen v2.1.21: solange jemand spricht, ist der Motor leiser, auch bei zwei Stimmen zugleich', () => {
    const f = [], m = { ctx: audioCtx, kr: KR, n: ST.spricht, db: ST.senkDb }; let ziel = 1;
    try {
      audioCtx = { currentTime: 0 }; ST.spricht = 0; ST.senkDb = 5;
      KR = { ctx: audioCtx, kette: { unter: { gain: { cancelScheduledValues() {}, setTargetAtTime(v) { ziel = v; } } } } };
      const a = stimmeSenken(); if (Math.abs(ziel - 0.562) > 0.01) f.push('5 dB: ' + ziel.toFixed(3));
      const b = stimmeSenken(0.6); a(); a(); if (ziel > 0.9) f.push('wieder laut, obwohl die zweite Stimme noch spricht');
      b(); if (ziel !== 1 || ST.spricht !== 0) f.push('danach nicht wieder laut: ' + ziel + ', ' + ST.spricht);
      ST.senkDb = 0; stimmeSenken()(); if (ziel !== 1) f.push('Option 0 dB senkt trotzdem');
    } finally { audioCtx = m.ctx; KR = m.kr; ST.spricht = m.n; ST.senkDb = m.db; }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : '5 dB leiser, erst nach der letzten Stimme wieder normal, 0 dB = aus' };
  });

  stAdd('Stimmen v2.1.21: Funkklang nimmt Bässe und Höhen weg, ohne Knacken und Rauschen, und lässt sich abschalten', async () => {
    if (!window.OfflineAudioContext) return { skip: true, mass: 'kein OfflineAudioContext' };
    const ton = async (hz, an) => {
      const [x] = await klangProbe(0.4, 'alt', (C) => {
        const m = { b: ST.bus, a: ST.funkAn, l: ST.laut }; ST.bus = null; ST.funkAn = an; ST.laut = 1;
        try { const g = C.createGain(); g.gain.value = 0.2; if (hz) { const o = C.createOscillator(); o.frequency.value = hz; o.connect(g); o.start(0); } g.connect(stimmeZiel('funk')); } finally { ST.bus = m.b; ST.funkAn = m.a; ST.laut = m.l; }
      });
      return klangRms(x, 0.15, 0.4);
    };
    const f = [], db = (a, b) => 20 * Math.log10(a / b), mitte = await ton(1000, true), tief = db(await ton(100, true), mitte), hoch = db(await ton(8000, true), mitte), still = await ton(0, true), aus = [await ton(100, false), await ton(8000, false)];
    if (!(tief < -12)) f.push('100 Hz nur ' + tief.toFixed(1) + ' dB'); if (!(hoch < -8)) f.push('8 kHz nur ' + hoch.toFixed(1) + ' dB'); if (still > 1e-7) f.push('rauscht ohne Stimme: ' + still);
    if (aus.some((x) => Math.abs(x - 0.2 / Math.SQRT2) > 0.004)) f.push('ausgeschaltet verändert: ' + aus.map((x) => x.toFixed(3)));
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + '100 Hz ' + tief.toFixed(0) + ' dB, 8 kHz ' + hoch.toFixed(0) + ' dB gegen 1 kHz, Stille bleibt still, aus = unverändert' };
  });

  stAdd('Stimmen v2.1.21: Optionen auf der Ansagen-Seite (Funkklang, Funk-Lautstärke, Motor leiser, Probehören), WIP, Vorgaben, verdrahtet', () => {
    const f = [], seite = $('sub-opt-ansagen'), m = { a: ST.funkAn, l: ST.laut, d: ST.senkDb };
    for (const [id, vorgabe, probe, lies] of [['setting-voice-funk', true, false, () => ST.funkAn], ['setting-voice-volume', '1', '0.5', () => String(ST.laut)], ['setting-voice-duck', '5', '9', () => String(ST.senkDb)]]) {
      const el = $(id), zeile = el && el.closest('.opt-row'), haken = el && el.type === 'checkbox'; if (!el || !zeile || !seite.contains(el)) { f.push(id + ' fehlt auf der Seite'); continue; }
      if (!zeile.querySelector('.wip-tag')) f.push(id + ' ohne WIP'); if ((haken ? el.defaultChecked : el.getAttribute('value')) !== vorgabe) f.push(id + ' Vorgabe');
      const alt = haken ? el.checked : el.value, setze = (v) => { if (haken) el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      try { setze(probe); if (lies() !== probe) f.push(id + ' wirkt nicht: ' + lies()); } finally { setze(alt); }
    }
    for (const wer of Object.keys(STIMME_PROBE)) if (!$('voice-test-' + wer) || !seite.contains($('voice-test-' + wer))) f.push('Probehören fehlt: ' + wer);
    if (ST.funkAn !== m.a || ST.laut !== m.l || ST.senkDb !== m.d) f.push('Einstellung nicht zurück');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'drei Zeilen und zwei Probeknöpfe, Regler wirken sofort' };
  });

  stAdd('Rallye v2.1.21: der Beifahrer spricht zu Ende, hängt direkt folgende Kurven und die Meter an und holt auf, wenn das Auto schneller ist', () => {
    const f = [], gesagt = [], m = { s: vfRallyeSprechen, an: vfRallyeStimmeAn, ton: soundEnabled, p: rennPauseAktiv, l: lang };
    const kurve = (s, sEnd, dir, grad, mod) => ({ typ: 'kurve', s, sEnd, dir, grad, mod }), R = { s: 0, beifahrer: { bis: 0, ort: 0, nr: 0, quellen: null, auf: null, uhr: 0, geladen: true },
      noten: [kurve(100, 130, -1, 4), kurve(132, 150, 1, 3, 'in'), kurve(250, 280, -1, 2, 'machtZu'), { typ: 'belag', surf: 'eis', s: 300, sEnd: 300 }, { typ: 'kuppe', s: 330, sEnd: 330 }] };
    const pruef = (was, s, v, soll) => { const n = gesagt.length; R.s = s; vfRallyeAnsageSchritt(R, v); const ist = gesagt.slice(n).join(' / '); if (ist !== soll) f.push(was + ': „' + ist + '“ statt „' + soll + '“'); };
    try {
      lang = 'de'; rennPauseAktiv = () => false; vfRallyeStimmeAn = () => true; vfRallyeSprechen = (r, text) => { gesagt.push(text); r.beifahrer.bis = performance.now() + 1e6; };   // redet, bis man ihn unterbricht
      soundEnabled = false; pruef('Ton aus', 15, 30, ''); soundEnabled = true;
      pruef('noch weit weg', 0, 10, ''); pruef('erste Note', 15, 30, 'Links 4. Direkt rechts 3. 100.');
      pruef('redet noch', 130, 30, ''); pruef('fast in der nächsten Kurve', 232, 30, 'Links 2, macht zu.'); pruef('Belag', 290, 30, 'Achtung, Eis!'); pruef('vorbei', 400, 30, '');
      if (R.noten.some((n) => !n.gesprochen)) f.push('verpasste Note bleibt offen');
    } finally { vfRallyeSprechen = m.s; vfRallyeStimmeAn = m.an; soundEnabled = m.ton; rennPauseAktiv = m.p; lang = m.l; }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : gesagt.join(' / ') };
  });
