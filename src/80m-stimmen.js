  // ============================ STIMMEN (v2.1.21, WIP) ==================================================================
  // BESTELLT (28.12.2026): "Rennansagen (alles gesprochene) auch verbessern".
  // VORHER: 710 einzeln gesprochene Woerter von drei verschiedenen Computerstimmen, aneinandergesetzt. Rundenzeiten und Status sagte die Stimme
  // des Geraets (auf jedem Geraet eine andere, in der Android-App keine).
  // JETZT: feste Stimmen, die ganze Saetze gesprochen haben: Streckensprecher ('sprecher'), Renningenieur ('funk') und Rallye-Beifahrer
  // ('beifahrer'). tools/stimme.py hat die Saetze an den Wortgrenzen zerschnitten, tools/stimme_texte.py ist die Liste der Bausteine.
  //
  // DIE ANSAGEN BAUEN NUR NOCH IHREN SATZ ("24,3. Neue Bestzeit!"). stimmeFolge() sucht dazu die Bausteine. Fehlt einer (ein eigener Name),
  // spricht die Stimme des Geraets den GANZEN Satz: zwei Stimmen in einem Satz klingen nach Fehler. Hat das Geraet keine, kommt der Satz ohne Namen.
  // Eine Datei je Stimme und Sprache (audio/stimme_*.ogg, alle Bausteine hintereinander), dekodiert wird nur, was gerade gebraucht wird.
  var ST = { pakete: {}, laden: {}, puffer: new Map(), zuletzt: {}, spricht: 0, funkAn: true, laut: 1, senkDb: 5, bus: null, log: [] };
  const STIMME_ZAHL = { de: ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'],
    en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'] };
  const STIMME_PAUSE = { '.': 0.3, ':': 0.22, ',': 0.1, '': 0 };   // Sekunden hinter einem Baustein
  const STIMME_LUFT = { funk: 0.8, beifahrer: 0.4, sprecher: 1 };   // der Beifahrer hat keine Zeit fuer Pausen, der Sprecher schon
  const STIMME_PUFFER = 160;   // so viele dekodierte Bausteine bleiben im Speicher

  function stimmeSprache(spr) { return spr === 'de' ? 'de' : 'en'; }   // Spanisch: englische Stimmen, wie bisher
  // Safari auf iPad und iPhone spielt Ogg erst seit 18.4. Kann das Geraet es nicht, spricht gleich seine eigene Stimme, auch bei "nur Aufnahmen".
  function stimmeKannOgg() {
    if (ST.ogg === undefined) { ST.ogg = true; try { ST.ogg = !!document.createElement('audio').canPlayType('audio/ogg; codecs="opus"') || !tonIstWebKit(); } catch (e) { /* dann versuchen */ } }
    return ST.ogg;
  }
  // Nur die Geraetestimme? (Option "Ansagestimme")
  function stimmeNurGeraet() { return (rennstandStimmenModus === 'browser' || !stimmeKannOgg()) && rennstandWebSpeechVerfuegbar(); }
  function stimmeGeraetDarf() { return (rennstandStimmenModus !== 'clips' || !stimmeKannOgg()) && rennstandWebSpeechVerfuegbar(); }

  // ---- Satz -> Bausteine ------------------------------------------------------------------------------------------------
  // Woerter und das Satzzeichen dahinter. Dieselbe Regel wie norm() in tools/stimme_texte.py: klein, Zahlwoerter bis zwoelf als Ziffern, "24,3" =
  // "24 komma 3". Zahlen ueber 100 bestehen aus zwei Bausteinen ("zweihundert" + "vierunddreissig"), wenn das Paket sie nicht am Stueck hat.
  function stimmeWorte(text, spr, P) {
    const de = stimmeSprache(spr) === 'de', Z = STIMME_ZAHL[de ? 'de' : 'en'], l = [], re = /([\p{L}\p{N}]+)([^\p{L}\p{N}]*)/gu;
    const s = String(text || '').toLowerCase().replace(/(\d+)[.,](\d)(?!\d)/g, de ? '$1 komma $2' : '$1 point $2'); let m;
    while ((m = re.exec(s))) {
      const nach = /[.!?]/.test(m[2]) ? '.' : m[2].includes(':') ? ':' : /[,;]/.test(m[2]) ? ',' : '', z = Z.indexOf(m[1]), w = z >= 0 ? String(z) : m[1], n = /^\d{3}$/.test(w) ? +w : 0;
      if (n > 100 && n !== 200 && n !== 300 && !(P && (P.k.has(w) || P.k.has(w + '.')))) {
        if (n >= 400) l.push({ w: String(Math.floor(n / 100)), nach: '' }, { w: '100', nach: '' }); else l.push({ w: String(Math.floor(n / 100) * 100), nach: '' });
        if (n % 100) l.push({ w: String(n % 100), nach: '' });
        l[l.length - 1].nach = nach;
      } else l.push({ w, nach });
    }
    if (l.length) l[l.length - 1].nach = '.';
    return l;
  }
  // -> [{ key, pause }] oder null, wenn ein Wort fehlt. So wenige Bausteine wie moeglich; "3." (Satzende) und "3" (es geht weiter) sind zwei
  // Aufnahmen, die falsche wird nur genommen, wenn es die richtige nicht gibt.
  function stimmeFolge(text, spr, wer, paket) {
    const P = paket || ST.pakete[wer + '_' + stimmeSprache(spr)], W = stimmeWorte(text, spr, P), n = W.length;
    if (!P || !n) return null;
    const kosten = new Array(n + 1).fill(Infinity), weg = new Array(n); kosten[n] = 0;
    for (let i = n - 1; i >= 0; i--) {
      let k = '';
      for (let j = i; j < n && j - i < P.max; j++) {
        k += (k ? ' ' : '') + W[j].w;
        const ende = W[j].nach === '.', gut = ende ? k + '.' : k, sonst = ende ? k : k + '.', key = P.k.has(gut) ? gut : P.k.has(sonst) ? sonst : '';
        const c = kosten[j + 1] + 1 + (key === gut ? 0 : 1.2);   // lieber ein Schnitt mehr als die falsche Satzmelodie
        if (key && c < kosten[i]) { kosten[i] = c; weg[i] = { key, bis: j }; }
        if (ende) break;   // kein Baustein geht ueber ein Satzende
      }
    }
    if (!(kosten[0] < Infinity)) return null;
    const folge = [];
    for (let i = 0; i < n;) { const { key, bis } = weg[i]; folge.push({ key: stimmeFassung(P, key), pause: STIMME_PAUSE[W[bis].nach] }); i = bis + 1; }
    return folge;
  }
  // Gibt es das als Aufnahme? Ist das Paket (noch) nicht da oder spricht ohnehin das Geraet, gilt: ja.
  function stimmeKennt(text, spr, wer) { return !ST.pakete[wer + '_' + stimmeSprache(spr)] || stimmeNurGeraet() || !!stimmeFolge(text, spr, wer); }
  // Von manchen Saetzen gibt es mehrere Fassungen; nie zweimal hintereinander dieselbe.
  function stimmeFassung(P, key) {
    const n = P.v.get(key) || 1; if (n < 2) return key;
    let i; do i = 1 + Math.floor(Math.random() * n); while (i === ST.zuletzt[key]); ST.zuletzt[key] = i;
    return i > 1 ? key + '#' + i : key;
  }

  // ---- Laden und dekodieren ----------------------------------------------------------------------------------------------
  function stimmePaket(k, daten) {
    const P = { k: new Map(Object.entries(k)), v: new Map(), max: 1, daten };
    for (const s of P.k.keys()) { const [a, nr] = s.split('#'); if (nr) P.v.set(a, Math.max(P.v.get(a) || 1, +nr)); P.max = Math.max(P.max, a.split(' ').length); }
    return P;
  }
  // Verzeichnis und Ton gehoeren zusammen. Kurz nach einer neuen Fassung liefert ein Zwischenspeicher (Browser, sw.js) leicht das neue
  // Verzeichnis zum alten Ton; dann kaemen falsche Woerter. Erkennbar an der Laenge -> beide frisch holen.
  async function stimmeHolen(n, neu) {
    const [j, o] = await Promise.all(['json', 'ogg'].map(async (e) => { const r = await fetch('audio/stimme_' + n + '.' + e, neu ? { cache: 'reload' } : {}); if (!r.ok) throw new Error(e + ' HTTP ' + r.status); return e === 'json' ? r.json() : r.arrayBuffer(); }));
    let bis = 0; for (const [a, l] of Object.values(j.k)) bis = Math.max(bis, a + l);
    if (bis === o.byteLength) return stimmePaket(j.k, o);
    if (neu) throw new Error(o.byteLength + ' Bytes statt ' + bis);
    return stimmeHolen(n, true);
  }
  function stimmeLaden(wer, spr) {
    const n = wer + '_' + stimmeSprache(spr);
    if (ST.pakete[n]) return Promise.resolve(ST.pakete[n]);
    return ST.laden[n] || (ST.laden[n] = (async () => {
      try {
        return ST.pakete[n] = await stimmeHolen(n);
      } catch (e) { log('Stimme ' + n + ' nicht ladbar (' + e.message + ').', 'info'); return null; } finally { delete ST.laden[n]; }
    })());
  }
  function stimmePuffer(n, key) {
    const id = n + '|' + key, da = ST.puffer.get(id);
    if (da) { ST.puffer.delete(id); ST.puffer.set(id, da); return da; }
    const P = ST.pakete[n], [a, l] = P.k.get(key), p = audioCtx.decodeAudioData(P.daten.slice(a, a + l));
    p.catch(() => ST.puffer.delete(id)); ST.puffer.set(id, p);
    while (ST.puffer.size > STIMME_PUFFER) ST.puffer.delete(ST.puffer.keys().next().value);
    return p;
  }
  // -> [{ buffer, pause }] oder null. warteMs: so lange darf das Laden des Pakets dauern (danach laedt es fuer das naechste Mal weiter).
  async function stimmeSatz(text, spr, wer, warteMs = 2500) {
    if (!text || !audioCtx || stimmeNurGeraet()) return null;
    const n = wer + '_' + stimmeSprache(spr); let uhr = null;
    const P = ST.pakete[n] || await Promise.race([stimmeLaden(wer, spr), new Promise((r) => { uhr = setTimeout(r, warteMs, null); })]); clearTimeout(uhr);
    const folge = P && stimmeFolge(text, spr, wer);
    if (!folge) return null;
    try { return await Promise.all(folge.map(async (x) => ({ buffer: await stimmePuffer(n, x.key), pause: x.pause, key: x.key }))); } catch (e) { log('Stimme: ' + e.message, 'info'); return null; }
  }

  // ---- Wohin und wie laut --------------------------------------------------------------------------------------------------
  // Der Streckensprecher behaelt seinen Weg (Lautstaerke, Hall, Tempo und Tonhoehe der Rennstand-Regler, 80c). Ingenieur und Beifahrer kommen ueber
  // Helmfunk: Baesse und Hoehen weg, 2 kHz vor, leicht angezerrt. OHNE Knacken und Rauschen, das hatte der Nutzer schon einmal abbestellt.
  function stimmeZiel(wer) {
    if (wer === 'sprecher') return rennstandGain();
    if (!ST.bus || ST.bus.ctx !== audioCtx) {
      const c = audioCtx, B = ST.bus = { ctx: c, ein: c.createGain(), aus: c.createGain(), klar: c.createGain(), funk: c.createGain() }; B.aus.connect(tonZiel('ui')); B.ein.connect(B.klar).connect(B.aus);
      if (c.createBiquadFilter && c.createWaveShaper) {
        const f = (type, hz, q, g) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = hz; b.Q.value = q; if (g) b.gain.value = g; return b; }, z = c.createWaveShaper(), k = new Float32Array(513);
        for (let i = 0; i < 513; i++) k[i] = Math.tanh(1.8 * (i / 256 - 1)) / 1.8;
        z.curve = k; B.ein.connect(f('highpass', 270, 0.7)).connect(f('peaking', 1900, 0.8, 5)).connect(z).connect(f('lowpass', 4600, 0.7)).connect(B.funk).connect(B.aus);
      } else B.funk = null;
      stimmeBusStellen();
    }
    return ST.bus.ein;
  }
  function stimmeBusStellen() {
    const B = ST.bus; if (!B) return;
    const an = ST.funkAn && !!B.funk; B.klar.gain.value = an ? 0 : 1; if (B.funk) B.funk.gain.value = an ? 1.25 : 0; B.aus.gain.value = ST.laut;
  }
  // Solange gesprochen wird, sind Motor, Reifen und Umgebung leiser (80i: K.unter liegt vor dem gemeinsamen Ausgang, die Stimme geht daran
  // vorbei). -> Funktion, die das wieder aufhebt. Der Beifahrer redet fast ununterbrochen, dort nur etwa die Haelfte.
  function stimmeSenken(anteil = 1) {
    let fertig = false; ST.spricht++; stimmeSenkStellen(anteil);
    const auf = () => { if (fertig) return; fertig = true; clearTimeout(uhr); ST.spricht = Math.max(0, ST.spricht - 1); if (!ST.spricht) stimmeSenkStellen(0); }, uhr = setTimeout(auf, 60000);
    return auf;
  }
  function stimmeSenkStellen(anteil) {
    const K = KR && KR.kette, c = audioCtx; if (!K || !K.unter || !c || KR.ctx !== c) return;
    const t = c.currentTime, g = K.unter.gain; g.cancelScheduledValues(t); g.setTargetAtTime(Math.pow(10, -ST.senkDb * anteil / 20), t, anteil ? 0.07 : 0.28);
  }

  // Bausteine hintereinander einplanen -> { quellen, ende } (ende = Zeit im Tonkontext, wenn der letzte verklungen ist)
  function stimmePlanen(teile, wer, ab) {
    const spr = wer === 'sprecher', hoehe = spr ? rennstandTonhoeheWert(rennstandTonhoehe) : 0, tempo = spr ? rennstandTempoWert(rennstandTempo) : 1;
    const ziel = stimmeZiel(wer), rate = tempo * rennstandPitchRatio(hoehe), quellen = []; let t = ab || audioCtx.currentTime + 0.03;
    const puffer = teile.map((x) => rennstandPitchBuffer(x.buffer, hoehe));   // erst rechnen, dann einplanen
    if (!ab) t = audioCtx.currentTime + 0.03;
    teile.forEach((x, i) => {
      const q = audioCtx.createBufferSource(); q.buffer = puffer[i]; q.playbackRate.value = rate; q.connect(ziel); q.start(t); quellen.push(q);
      t += (x.buffer.duration + (x.pause || 0) * (STIMME_LUFT[wer] || 1)) / tempo;
    });
    return { quellen, ende: t };
  }

  // ---- Sprechen: Aufnahmen, sonst die Geraetestimme, sonst der Ersatzsatz (ohne Namen) ---------------------------------------
  // o: { ersatz, gueltig, warteMs }. Loest erst auf, wenn zu Ende gesprochen ist (fuer die Warteschlange, 80a).
  async function ansagenSprechen(text, spr, wer, o = {}) {
    const gueltig = o.gueltig || (() => true); let satz = await stimmeSatz(text, spr, wer, o.warteMs);
    if (!satz && o.ersatz && !stimmeGeraetDarf()) satz = await stimmeSatz(o.ersatz, spr, wer, o.warteMs);
    if (!gueltig()) return false;
    ST.log.push({ text, wer, art: satz ? 'aufnahme' : 'geraet', keys: satz ? satz.map((x) => x.key) : null }); if (ST.log.length > 40) ST.log.shift();
    if (satz) return ansagenPufferSpielen(satz, { wer });
    return ansagenTextSpielen(text, spr, undefined, wer);
  }
  // Beide Pakete der Sprache holen, sobald es Ton gibt (klangDateienLaden, 80) und nach einem Sprachwechsel.
  function stimmenLaden() { return audioCtx && !stimmeNurGeraet() ? Promise.all(['funk', 'sprecher'].map((w) => stimmeLaden(w, lang))) : Promise.resolve(); }
  i18nOnLangChange(() => { if (soundEnabled) stimmenLaden(); });

  // ---- Optionen (Ansagen) ------------------------------------------------------------------------------------------------------
  { const el = $('setting-voice-funk'); if (el) { ST.funkAn = el.checked; el.addEventListener('change', () => { ST.funkAn = el.checked; stimmeBusStellen(); }); } }
  for (const [id, setzen, text] of [['setting-voice-volume', (v) => { ST.laut = v; stimmeBusStellen(); }, (v) => Math.round(v * 100) + '%'], ['setting-voice-duck', (v) => { ST.senkDb = v; }, (v) => v + ' dB']]) {
    const el = $(id), val = $(id + '-val'); if (!el) continue;
    const lesen = () => { setzen(+el.value); if (val) val.textContent = text(+el.value); };
    el.addEventListener('input', lesen); el.addEventListener('change', lesen); lesen();
  }
  // Probehoeren: je Stimme ein Satz mit den jetzigen Reglern.
  const STIMME_PROBE = { funk: { de: '24,3. Bestzeit! Platz 2 von 6.', en: '24.3. Best lap! Position 2 of 6.' }, beifahrer: { de: 'Links 4, macht zu. 80. Haarnadel rechts.', en: 'Left 4, tightens. 80. Hairpin right.' } };
  for (const wer of Object.keys(STIMME_PROBE)) {
    const el = $('voice-test-' + wer); if (!el) continue;
    el.addEventListener('click', async () => {
      if (!soundEnabled || el.disabled) return;
      if (!audioCtx) initEngineSound(); if (!audioCtx) return;
      if (audioCtx.state !== 'running') tonWecken(true);
      el.disabled = true; try { ansagenAllesStill(); await ansagenSprechen(STIMME_PROBE[wer][stimmeSprache(lang)], lang, wer, { warteMs: 15000 }); } finally { el.disabled = false; }
    });
  }
