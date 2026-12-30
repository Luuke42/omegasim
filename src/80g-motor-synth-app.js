  // =========================================================================
  // DER LIVE GERECHNETE MOTORKLANG IN DER APP (v2.0.9, v2.0.12)
  // =========================================================================
  // 80f rechnet, hier haengt es am Ton der App: laden, Stimmen starten, Fahrzustand einspeisen, Rueckfall.
  //
  // EINE STIMME ist ein Stimmenspeicher wie bisher ({ master, nodes, car, ... } in 80-sound.js), nur dass statt der Schleifen
  // `store.kern` darin steckt: AudioWorkletNode -> ConvolverNode -> (Gegner: mono und Entfernungsfilter) -> store.master.
  // Alles, was am Speicher haengt (Lautstaerke, Stereoseite, Zusatzkette), bleibt; am Ende laufen alle Motoren durch
  // einen gemeinsamen weichen Begrenzer (motorAusgang).
  //
  // v2.0.12: DREI STUFEN. Das eigene Auto rechnet der Kern (80f). Gegner und - auf einem langsamen Geraet - auch das eigene Auto
  // spielen die Tafel desselben Motors (motorSynthSpieler, rund ein Zwanzigstel der Rechenzeit). Erst wenn auch das nicht geht:
  // RUECKFALL auf die Schleifen, ebenso ohne AudioWorklet, bei einem Fehler im Tonfaden und mit dem Schalter "Motorklang:
  // bisherige Schleifen". Motoren aus der alten Motorwerkstatt haben kein Datenblatt und spielen immer ihre Schleifen.
  const MS = { an: false, leicht: false, tafelOffen: Object.create(null), gesperrt: false, antwort: Object.create(null), offen: Object.create(null), arbeiter: null, stimmen: new Set(), bus: null, senke: null, fernMax: 8, langsam: 0, ruhig: 0, modulCtx: null, lauf: 0 };
  let motorKlangAlt = false;

  // ---- Laden -------------------------------------------------------------------------------------------------------
  // Der Text fuer den Tonfaden: der Kern und die Huelle, die ihn an die Knoten haengt. `rpm` und `last` kommen als
  // AudioParam (rampbar, ohne Muell), Ereignisse als Nachricht.
  function motorSynthFernDeckel() { return (typeof tonIstMobil === 'function' && tonIstMobil()) ? 4 : 8; }
  function motorSynthProzessorText() {
    return motorSynthKern.toString() + '\n' + motorSynthSpieler.toString() + '\n' + `registerProcessor('omegasim-motor', class extends AudioWorkletProcessor {
      static get parameterDescriptors() { return [['rpm', 1000, 30000], ['last', 0, 1]].map(([name, defaultValue, maxValue]) => ({ name, defaultValue, minValue: 0, maxValue, automationRate: 'k-rate' })); }
      constructor(o) {
        super(); const p = o.processorOptions, K = this.K = p.tafel ? motorSynthSpieler(sampleRate) : motorSynthKern(sampleRate); this.ms = this.n = this.vor = 0; this.an = this.wach = true;
        K.samen(p.samen); K.setze(p.P, p.tafel); K.start(p.rpm, 0, 1);   // ein Takt Vorlauf: mehr hielte den Tonfaden auf
        this.port.onmessage = (e) => { const d = e.data; if (d.ende) this.an = false; else if (d.wach !== undefined) { this.wach = d.wach; this.vor = 0; } else { if (d.innen !== undefined) this.innen = d.innen; K.ereignis(d); } };
      }
      process(ein, aus, p) {
        if (!this.an) return false;
        const a = aus[0]; if (!this.wach || !a || a.length < 2) { this.vor = 0; return true; }
        const jetzt = typeof performance !== 'undefined' && performance.now ? () => performance.now() : () => Date.now();
        const t = jetzt(), K = this.K, n = a[0].length, b = this.innen && aus[1] && aus[1].length > 1 ? aus[1] : null; K.rpmZ = p.rpm[0]; K.lastZ = p.last[0]; if (b) K.fuellen(a[0], a[1], n, b[0], b[1]); else K.fuellen(a[0], a[1], n);
        const dtW = this.vor ? t - this.vor : 0, sollMs = n / sampleRate * 1000; this.vor = t;
        const luecke = dtW > Math.max(28, sollMs * 4) && dtW < 250 ? Math.min(8, dtW - sollMs) * 0.35 : 0;
        this.ms += Math.max(0, jetzt() - t) + luecke; this.n += n;
        if (this.n > 2 * sampleRate) { this.port.postMessage(this.ms / 1000 / (this.n / sampleRate)); this.ms = this.n = 0; }
        return true;
      }
    });`;
  }
  // Gibt true zurueck, wenn die App live rechnen kann. Danach kennt jeder Motor sein Drehzahlband, ohne eine Datei.
  async function motorSynthLaden() {
    if (motorKlangAlt || MS.gesperrt || !audioCtx || !audioCtx.audioWorklet || typeof AudioWorkletNode !== 'function') return false;
    if (MS.modulCtx !== audioCtx) {
      const text = motorSynthProzessorText(), frist = (p) => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(new Error('Zeit')), 5000))]);
      let da = false;
      for (const mk of [
        () => ({ u: URL.createObjectURL(new Blob([text], { type: 'text/javascript' })), blob: true }),
        () => ({ u: 'data:text/javascript;charset=utf-8,' + encodeURIComponent(text), blob: false }),
      ]) {
        if (!da) {
          const { u, blob } = mk();
          try { await frist(audioCtx.audioWorklet.addModule(u)); da = true; } catch (e) { /* naechster Weg */ }
          finally { if (blob) try { URL.revokeObjectURL(u); } catch (e) { /* egal */ } }
        }
      }
      if (!da) return false;
      MS.modulCtx = audioCtx;
    }
    if (motorKlangAlt) return false;
    if (!MS.an) {
      Object.keys(MOTOR_SYNTH).forEach(motorSynthBand);
      MS.fernMax = Math.min(MS.fernMax, motorSynthFernDeckel());
      MS.an = true;
    }
    return true;
  }
  function motorSynthBand(k) {
    const P = motorSynthSatz(k);
    sampleEngine.band[k] = { idle: P.min, limiter: P.max }; sampleEngine.rpmScale[k] = 1; sampleEngine.crackle[k] = P.knall; sampleEngine.turbo[k] = P.turbo;
  }
  // Die Auspuffantworten (80f1) entpacken, je Name einmal.
  function motorAuspuffRoh(name) {
    const M = motorAuspuffRoh.fertig || (motorAuspuffRoh.fertig = Object.create(null));
    if (!M[name]) { const s = atob(AUSPUFF_IR[name] || AUSPUFF_IR.offen), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); M[name] = new Int16Array(b.buffer, 0, b.length >> 1); }
    return M[name];
  }
  // Die Pegelkarte ist der teure Teil der Vorbereitung und haengt nur am Datenblatt. Die mitgelieferten Motoren haben ihre schon
  // fertig dabei (80f3), eigene Motoren werden einmal gemessen und im Browser gemerkt.
  const MOTOR_KLANG_STORE = 'omegasim-motor-ausgleich';
  // Ueber 50 kHz Tonrate klingt der Kern oben etwas anders, dort wird immer gemessen.
  function motorPegelkarte(k, sr) {
    const w = sr < 50000 && MOTOR_SYNTH[k] && Object.prototype.hasOwnProperty.call(MOTOR_PEGEL, k) ? MOTOR_PEGEL[k].split(' ') : [];
    return w.length === 26 && w[0] === motorBlattStempel(MOTOR_SYNTH[k]) ? w.slice(1).map((x) => x / 10) : null;
  }
  function motorAusgleichSchluessel(k) { return k + ':' + motorBlattStempel(MOTOR_SYNTH[k]) + '-' + audioCtx.sampleRate; }
  function motorAusgleichLager() {
    if (!MS.lager) { try { MS.lager = JSON.parse(localStorage.getItem(MOTOR_KLANG_STORE) || 'null'); } catch (e) { MS.lager = null; } if (!MS.lager || MS.lager.stand !== MOTOR_KLANG_STAND) MS.lager = { stand: MOTOR_KLANG_STAND, w: {} }; }
    return MS.lager.w;
  }
  function motorAusgleichLesen(k) { if (!MOTOR_SYNTH[k]) return null; const fest = motorPegelkarte(k, audioCtx.sampleRate); if (fest) return fest; const v = motorAusgleichLager()[motorAusgleichSchluessel(k)]; return Array.isArray(v) && v.length === 25 && v.every((x) => Number.isFinite(x) && Math.abs(x) < 120) ? v : null; }
  function motorAusgleichMerken(k, a) {
    if (!MOTOR_SYNTH[k] || motorPegelkarte(k, audioCtx.sampleRate)) return;   // Probe der Motorwerkstatt oder schon dabei
    const L = motorAusgleichLager(), s = motorAusgleichSchluessel(k);
    for (const x of Object.keys(L)) if (x !== s && x.slice(0, x.lastIndexOf(':')) === k) delete L[x];   // altes Datenblatt
    L[s] = a.map((v) => +v.toPrecision(4));
    try { localStorage.setItem(MOTOR_KLANG_STORE, JSON.stringify(MS.lager)); } catch (e) { /* voll oder privat: dann eben neu rechnen */ }
  }
  // Die Antwort eines Motors ablegen: vierkanalig fuer Spieler (jede Bank auf beide Ohren), zweikanalig und kuerzer fuer Gegner.
  function motorSynthAblegen(k, erg) {
    const ir = erg.ir, P = motorSynthSatz(k); P.ausgleich = erg.ausgleich; motorAusgleichMerken(k, erg.ausgleich);
    const sr = audioCtx.sampleRate, n = ir[0].length, m = Math.min(n, Math.round(sr * 0.09)), voll = audioCtx.createBuffer(4, n, sr), klein = audioCtx.createBuffer(2, m, sr);
    ir.forEach((x, i) => voll.getChannelData(i).set(x));
    for (let b = 0; b < 2; b++) { const z = klein.getChannelData(b), l = ir[3 * b]; for (let i = 0; i < m; i++) z[i] = l[i] * (i > m - 600 ? (m - i) / 600 : 1); }
    MS.antwort[k] = { voll, klein };
  }
  function motorSynthArbeiter() {
    if (MS.arbeiter !== null) return MS.arbeiter;
    let url = null;
    try {
      url = URL.createObjectURL(new Blob([[motorSynthKern, motorSynthFFT, motorSynthAntwort, motorSynthTafel].map(String).join('\n')
        + '\nonmessage = (e) => { const { k, P, sr, roh, rate, tafel, gemerkt } = e.data; let erg = null; try { erg = tafel ? motorSynthTafel(P, motorSynthKern) : motorSynthAntwort(P, sr, roh, rate, motorSynthKern, motorSynthFFT, gemerkt); } catch (f) { /* der Hauptfaden rechnet */ } postMessage({ k, tafel, erg }); };'], { type: 'text/javascript' }));
      const w = new Worker(url);
      w.onmessage = (e) => { const auf = (e.data.tafel ? MS.tafelOffen : MS.offen)[e.data.k]; if (auf) auf.da(e.data.erg); };
      w.onerror = () => { MS.arbeiter = false; for (const m of [MS.offen, MS.tafelOffen]) for (const k of Object.keys(m)) m[k].da(null); };
      MS.arbeiter = w;
    } catch (e) { MS.arbeiter = false; }
    finally { if (url) try { URL.revokeObjectURL(url); } catch (e) { /* egal */ } }
    return MS.arbeiter;
  }
  // Einen Motor spielbereit machen (rund 20 ms im Web Worker, ohne Pegelkarte beim ersten Mal 300; auf dem Handy das Fuenffache). Mehrfach rufen schadet nicht.
  function motorKlangHolen(k) {
    const P = MS.an && audioCtx ? motorSynthSatz(k) : null;
    if (!P) return Promise.resolve(false);
    if (MS.antwort[k]) return Promise.resolve(true);
    if (MS.offen[k]) return MS.offen[k].p;
    const auf = {}, w = motorSynthArbeiter(), sr = audioCtx.sampleRate, roh = motorAuspuffRoh(P.irName), gemerkt = motorAusgleichLesen(k);
    let frist = 0;
    auf.p = new Promise((fertig) => {
      auf.da = (erg) => {
        if (MS.offen[k] !== auf) return;
        clearTimeout(frist); delete MS.offen[k];
        try { motorSynthAblegen(k, erg || motorSynthAntwort(P, sr, roh, AUSPUFF_IR_RATE, motorSynthKern, motorSynthFFT, gemerkt)); fertig(true); } catch (e) { motorSynthAusfall('Antwort: ' + e.message); fertig(false); }
      };
    });
    MS.offen[k] = auf;
    if (w) {
      frist = setTimeout(() => { if (MS.offen[k] === auf) { MS.arbeiter = false; auf.da(null); } }, 4000);
      w.postMessage({ k, P, sr, roh, rate: AUSPUFF_IR_RATE, gemerkt });
    } else setTimeout(() => auf.da(null), 0);
    return auf.p;
  }
  // Die Tafel eines Motors (Gegner, langsame Geraete): gibt sie zurueck oder null und laesst sie dann rechnen.
  function motorSynthTafelDa(k) {
    const A = MS.antwort[k];
    if (!A) return null;
    if (!A.tafel && !MS.tafelOffen[k]) {
      const P = motorSynthSatz(k), w = motorSynthArbeiter(), auf = MS.tafelOffen[k] = {};
      let frist = 0;
      auf.p = new Promise((fertig) => { auf.da = (T) => { if (MS.tafelOffen[k] !== auf) return; clearTimeout(frist); delete MS.tafelOffen[k]; try { A.tafel = T || motorSynthTafel(P, motorSynthKern); } catch (e) { motorSynthAusfall('Tafel: ' + e.message); } fertig(!!A.tafel); }; });
      if (w) {
        frist = setTimeout(() => { if (MS.tafelOffen[k] === auf) { MS.arbeiter = false; auf.da(null); } }, 4000);
        w.postMessage({ k, P, tafel: true });
      } else setTimeout(() => auf.da(null), 0);
    }
    return A.tafel || null;
  }
  // Wie motorKlangHolen, dazu die Tafel. Erst danach kann ein Gegner diesen Motor spielen.
  function motorKlangHolenFern(k) { return motorKlangHolen(k).then((da) => da && (!!motorSynthTafelDa(k) || (MS.tafelOffen[k] ? MS.tafelOffen[k].p : false))); }
  // ---- Neue Motoren anmelden (v2.0.12) ------------------------------------------------------------------------------
  // BESTELLT (23.12.2026): "baue die motorsound engine auch so, dass ich einfach neue sounds hinzufügen kann wenn neue autos
  // dazukommen". Ein Datenblatt im Katalog (80f2) oder aus der Motorwerkstatt (94a) genuegt: der Motor steht danach in jeder
  // Motorauswahl, hat sein Drehzahlband, und die Autos unter `autos` fahren mit ihm.
  const MOTOR_WAHLEN = ['sound-profile', 'sound-profile-2', 'sound-profile-3', 'sound-profile-4'];
  function motorAnmelden(k, D, gruppe) {
    if (D) { MOTOR_SYNTH[k] = D; delete motorSynthSaetze[k]; delete MS.antwort[k]; delete MS.offen[k]; delete MS.tafelOffen[k]; motorErsatzWeg(k); }
    motorAutosSammeln();
    if (MS.an) motorSynthBand(k);
    const name = MOTOR_SYNTH[k].name;
    if (!name) return;   // nur ueber `autos` erreichbar
    if (!SAMPLE_CARS.includes(k)) SAMPLE_CARS.push(k);
    for (const id of MOTOR_WAHLEN) {
      const sel = $(id); if (!sel) continue;
      let o = [...sel.options].find((x) => x.value === k);
      if (!o) {
        let g = [...sel.querySelectorAll('optgroup')].find((x) => x.dataset.motorgruppe === gruppe);
        if (!g) { g = document.createElement('optgroup'); g.label = t(gruppe); g.dataset.motorgruppe = gruppe; sel.appendChild(g); }
        o = document.createElement('option'); o.value = k; o.setAttribute('data-i18n-skip', ''); g.appendChild(o);
      } else if (!o.hasAttribute('data-i18n-skip')) continue;   // steht mit eigenem Text im Menue
      o.textContent = name;
    }
  }
  function motorAbmelden(k) {
    delete MOTOR_SYNTH[k]; delete motorSynthSaetze[k]; delete MS.antwort[k]; motorErsatzWeg(k); motorAutosSammeln();
    const i = SAMPLE_CARS.indexOf(k); if (i >= 0) SAMPLE_CARS.splice(i, 1);
    for (const id of MOTOR_WAHLEN) {
      const sel = $(id), o = sel && [...sel.options].find((x) => x.value === k); if (!o) continue;
      const g = o.parentElement, war = sel.value === k; o.remove(); if (g.tagName === 'OPTGROUP' && !g.children.length) g.remove();
      if (war) { sel.value = 'p992gt3r'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    }
  }
  // Auto -> Motor neu sammeln. Eigene Motoren kommen zuletzt und gehen deshalb vor.
  function motorAutosSammeln() {
    for (const id of Object.keys(MOTOR_SYNTH_AUTO)) delete MOTOR_SYNTH_AUTO[id];
    for (const k of Object.keys(MOTOR_SYNTH)) for (const id of MOTOR_SYNTH[k].autos || []) MOTOR_SYNTH_AUTO[id] = k;
  }
  // Mit den alten Schleifen hat ein neuer Motor keine Aufnahme: dann leiht er sich die des aehnlichsten (Zylinderzahl, dann
  // Hoechstdrehzahl), damit ein neues Auto nie stumm ist.
  // Seit v2.1.9 gilt das auch fuer vier aeltere Motoren (mustang2v, amg_gt3, amg_gt3_dunkel, huracan_gt3_evo): sie haben keine
  // Schleifen mehr. Von wem sie leihen, steht im Datenblatt (`schleifen`), damit sie auch dort verschieden klingen.
  const motorErsatzVon = Object.create(null);
  function motorErsatzFuer(k, von) {
    const P = motorSynthSatz(k), fest = MOTOR_SYNTH[k] && MOTOR_SYNTH[k].schleifen;
    if (!P) return null;
    if (fest && von.includes(fest)) return fest;
    let best = null, gut = 1e9;
    for (const x of von) {
      const Q = x !== k && motorSynthSatz(x); if (!Q) continue;
      const w = Math.abs(Q.zyl.length - P.zyl.length) * 3 + Math.abs(Math.log(Q.max / P.max)) * 10; if (w < gut) { gut = w; best = x; }
    }
    return best;
  }
  // Wessen Dateien braucht dieser Motor? Seine eigenen, sonst die des Motors, von dem er leiht.
  function motorSchleifenQuelle(k, manifest) { return !k || manifest[k] ? k : motorErsatzFuer(k, Object.keys(manifest)) || k; }
  function motorErsatzWeg(k) { if (motorErsatzVon[k]) { delete motorErsatzVon[k]; delete sampleEngine.buffers[k]; } }
  function motorErsatzSchleifen(k) {
    if (motorErsatzVon[k] || sampleEngine.buffers[k]) return;
    const man = typeof sampleManifestCache !== 'undefined' ? sampleManifestCache : null;
    if (man && man[k]) return;   // hat eigene Schleifen, sie sind nur noch nicht geladen
    const da = Object.keys(sampleEngine.buffers).filter((x) => x !== k && !motorErsatzVon[x] && powerBands(x).length);
    // Solange noch geladen wird, nur der richtige; danach zur Not der aehnlichste, der da ist.
    let best = man ? motorErsatzFuer(k, Object.keys(man)) : null;
    if (!best || !da.includes(best)) { if (sampleEngine.loading) return; best = motorErsatzFuer(k, da); }
    if (!best) return;
    motorErsatzVon[k] = best;
    for (const m of ['buffers', 'band', 'rpmScale', 'crackle', 'turbo']) sampleEngine[m][k] = sampleEngine[m][best];
  }
  for (const k of Object.keys(MOTOR_SYNTH)) if (MOTOR_SYNTH[k].name) motorAnmelden(k, null, 'Neue Motoren');

  // Kann dieser Motor jetzt spielen - live gerechnet oder aus geladenen Schleifen?
  function motorKlangDa(k) {
    if (!k) return false;
    if (MS.an && motorSynthSatz(k)) return !!MS.antwort[k] && (!MS.leicht || !!motorSynthTafelDa(k));
    if (!sampleEngine.buffers[k]) motorErsatzSchleifen(k);
    return !!(sampleEngine.buffers[k] && powerBands(k).length);
  }
  function motorKlangEchtDa(k) {
    if (!k) return false;
    if (!motorKlangDa(k)) return false;
    // Geliehene Schleifen sind nur dann der endgueltige Klang, wenn dieser Motor keine eigenen hat.
    const q = !(MS.an && motorSynthSatz(k)) && motorErsatzVon[k], man = q ? sampleManifestCache : null;
    return !q || !!(man && !man[k] && motorErsatzFuer(k, Object.keys(man)) === q);
  }
  // Laeuft der Ton gerade live gerechnet? Auch waehrend des Starts fragbar (die Dateien davor bauen schon ihre Seiten).
  function motorKlangLive() { try { return MS.an; } catch (e) { return false; } }
  function motorKlangListe() { return [...new Set([...(MS.an ? Object.keys(MS.antwort) : []), ...Object.keys(sampleEngine.buffers)])].filter(motorKlangDa); }

  // ---- Eine Stimme --------------------------------------------------------------------------------------------------
  // Weicher Begrenzer: bis 0,7 unveraendert, darueber rund auf 0,9 (Platz fuer Effekte und Ansagen). Ein Motor allein bleibt darunter (die Lautheit ist je Motor
  // gemessen); zwei Spieler oder ein Pulk Gegner kaemen zusammen ueber Vollpegel - dort schneidet der Browser hart ab.
  // Bis v2.0.10 lagen die Motoren 5 dB hoeher und er griff in jede einzelne Zuendung.
  function motorSynthKurveKlemme() { return Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) * 4, a = Math.abs(x); return Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.2 * Math.tanh((a - 0.7) / 0.2)); }); }
  // Der gemeinsame Ausgang aller Motorstimmen (80-sound.js), einmal je Tonkontext.
  function motorAusgang() {
    if (!MS.bus || MS.bus.context !== audioCtx) {
      // 0,25: die Kennlinie der Klemme reicht bis 4. 1,35: Abgleich mit Ansagen und Effekten.
      const klemme = audioCtx.createWaveShaper(); MS.bus = audioCtx.createGain(); MS.bus.gain.value = 0.25 * 1.35; klemme.curve = motorSynthKurveKlemme();
      MS.bus.connect(klemme).connect(tonZiel('motor'));   // v2.1.6: der gemeinsame Klangraum (80i)
    }
    return MS.bus;
  }
  // `fern`: Gegner - eine Quelle aus einer Richtung (mono), kuerzere Antwort, halber Aufwand.
  function motorSynthStimme(k, ziel, fern, rpm) {
    const P = motorSynthSatz(k), A = MS.antwort[k];
    const leicht = fern || MS.leicht, tafel = leicht ? motorSynthTafelDa(k) : null;
    if (!P || !A || (leicht && !tafel)) return null;
    const node = new AudioWorkletNode(audioCtx, 'omegasim-motor', { numberOfInputs: 0, numberOfOutputs: tafel ? 1 : 2, outputChannelCount: tafel ? [2] : [2, 2], processorOptions: { P: tafel ? { max: P.max, knall: P.knall, wandern: P.wandern, zyl: P.zyl } : P, tafel, samen: Math.floor(Math.random() * 2e9), rpm: rpm || P.min } });
    const conv = audioCtx.createConvolver(), aus = audioCtx.createGain();
    conv.normalize = false; conv.buffer = (fern || (typeof tonIstMobil === 'function' && tonIstMobil())) ? A.klein : A.voll;
    const K = { node, conv, aus, ziel, P, leicht: !!tafel, fern: null, knoten: [node, conv, aus], rpm: node.parameters.get('rpm'), last: node.parameters.get('last'), r: [P.min, 0, P.min, 0], l: [0, 0, 0, 0], ab: performance.now(), takt: 0.045, lastVor: 0, rpmVor: 0, schleif: 0, gang: undefined, begrAb: 0, begr: false, tc: 0, knallLaut: 1, stillAb: 0, wach: true, cpu: 0 };
    // v2.1.6: zweiter Ausgang = Ansaugung und Mechanik einzeln, fuer den Platz im Auto (80i). Erst dort wird er angeschlossen.
    if (!tafel) { K.stamm = audioCtx.createGain(); K.stamm.gain.value = 0; node.connect(K.stamm, 1); K.knoten.push(K.stamm); }
    node.port.onmessage = (e) => { K.cpu = +e.data || 0; motorSynthWaechter(); };
    node.onprocessorerror = () => motorSynthAusfall('Fehler im Tonfaden');
    if (fern) {
      const mono = audioCtx.createGain(), f = audioCtx.createBiquadFilter();
      mono.channelCount = 1; mono.channelCountMode = 'explicit'; mono.gain.value = 1.8;   // beide Baenke zusammen
      f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = 5000;   // steht hinter dem eigenen Auto; virtuell stellt es der Abstand
      node.connect(conv).connect(mono).connect(f).connect(aus).connect(ziel); K.fern = f; K.knoten.push(mono, f);
    } else node.connect(conv).connect(aus).connect(ziel);
    return K;
  }
  // Ausblenden, dann loesen: hart getrennt knackte jeder Motorwechsel. Der Speicher trennt seinen Ausgang sofort, deshalb klingt
  // die Stimme am gemeinsamen Ausgang aus. Danach muss der Tonfaden den Knoten noch einmal rechnen, um ihn freizugeben - an
  // einer stummen Senke.
  function motorSynthEnde(K, faktor) {
    try {
      const t = audioCtx.currentTime, v = K.ziel && K.ziel.gain ? K.ziel.gain.value * (faktor === undefined ? 1 : faktor) : 0;
      K.node.onprocessorerror = null; K.node.port.onmessage = null;
      K.aus.disconnect(); K.aus.gain.setValueAtTime(v, t); K.aus.gain.linearRampToValueAtTime(0, t + 0.05); K.aus.connect(motorAusgang());
      if (K.stamm) K.stamm.gain.setTargetAtTime(0, t, 0.015);
    } catch (e) { /* schon weg */ }
    setTimeout(() => motorSynthLoesen(K), 120);
  }
  function motorSynthLoesen(K) {
    if (!MS.senke) { MS.senke = audioCtx.createGain(); MS.senke.gain.value = 0; MS.senke.connect(audioCtx.destination); }
    try {
      K.node.port.postMessage({ ende: 1 });
      for (const x of K.knoten) x.disconnect();
      K.node.connect(MS.senke);
      setTimeout(() => { try { K.node.disconnect(); K.node.port.close(); } catch (e) { /* schon weg */ } }, 400);
    } catch (e) { /* schon weg */ }
  }
  function motorSynthStarten(store, k, fern) {
    let K = null;
    try { K = motorSynthStimme(k, store.master, fern); } catch (e) { motorSynthAusfall('Stimme: ' + e.message); }
    if (!K) return false;
    store.kern = K; store.nodes = []; store.over = null; store.car = k;
    MS.stimmen.add(store);
    if (store === sampleEngine) klangraumStamm(K);
    return true;
  }
  function motorSynthStoppen(store) {
    const K = store.kern;
    if (!K) return;
    store.kern = null; MS.stimmen.delete(store);
    motorSynthEnde(K, store.vol && store.vol.gain ? store.vol.gain.value : 1);   // vol: Entfernung eines virtuellen Gegners
  }
  // Ein Wert auf seiner Rampe: [von, abZeit, nach, bisZeit]. Selbst gefuehrt, weil AudioParam.value je Browser anders nachlaeuft.
  function motorSynthRampe(param, R, z, t, dauer) {
    const v = t >= R[3] ? R[2] : R[0] + (R[2] - R[0]) * Math.max(0, (t - R[1]) / Math.max(1e-6, R[3] - R[1]));
    param.cancelScheduledValues(t); param.setValueAtTime(v, t); param.linearRampToValueAtTime(z, t + dauer);
    R[0] = v; R[1] = t; R[2] = z; R[3] = t + dauer;
  }
  // DER TAKT, aus updateSampleEngineIn() gerufen (45 ms beim echten Fahren, je Bild virtuell): der Fahrzustand geht als Rampe
  // in Drehzahl und Last, was dazwischen passiert, als Ereignis.
  function motorSynthTakt(store, rpm, load, silent, motor, dop) {
    const K = store.kern, P = K.P, st = (motor && motor.state) || {}, t = audioCtx.currentTime, jetzt = performance.now(), sag = (e) => K.node.port.postMessage(e);
    const dt = Math.max(0.008, Math.min(0.1, (jetzt - K.ab) / 1000)); K.ab = jetzt; K.takt += (dt - K.takt) * 0.25;
    // Schlafen, solange nichts zu hoeren ist: kostet dann keine Rechenzeit.
    if (!silent) K.stillAb = 0; else if (!K.stillAb) K.stillAb = jetzt;
    const wach = !(K.stillAb && jetzt - K.stillAb > 1200);
    if (wach !== K.wach) { K.wach = wach; sag({ wach }); }
    let l = Number.isFinite(load) ? Math.max(0, Math.min(1, load)) : 0;
    const boxLimit = motor === physEngine ? boxBegrenzer() : 0;   // v2.1.6 (80j): am Limit der Boxengasse steht der Fahrer auf dem Gas und die Elektronik hält dagegen
    if (boxLimit) l = Math.max(l, 0.55);
    // GANGWECHSEL. Hoch unter Last: die Zuendung setzt gut 50 ms aus, dann knallt es; die Last bleibt fuer den Klang stehen
    // (die Physik meldet waehrend der Schaltpause 0). Runter: Zwischengas. Lange Schaltpausen (H-Schaltung) sind keine
    // Zuendunterbrechung, da geht der Fahrer vom Gas.
    const gang = st.anzGang !== undefined ? st.anzGang : st.currentGear, pause = (motor && motor.config && motor.config.shiftMs) || 0;
    if (gang !== undefined && K.gang !== undefined && gang !== K.gang && !silent) {
      // Je nach Takt kommt der neue Gang einen Schritt vor der neuen Drehzahl; dann haelt die Unterbrechung so lange an.
      if (gang > K.gang) { if (K.lastVor > 0.25 && pause <= 200) { sag({ schnitt: 48 + (rpm > K.rpmVor * 0.97 ? Math.min(60, K.takt * 1000) : 0), knall: P.knall * 0.95 * K.lastVor }); K.halt = jetzt + Math.max(140, pause + 40); } }
      else if (gang >= 0) sag({ gas: 120, last: 0.72 });
    }
    K.gang = gang; K.rpmVor = rpm;
    if (st.isShifting && jetzt < (K.halt || 0)) l = K.lastVor; else K.lastVor = l;
    // Der Begrenzer greift erst, wenn die Drehzahl wirklich ansteht (beim Runterschalten schiesst sie kurz darueber).
    if (!st.onLimiter) K.begrAb = 0; else if (!K.begrAb) K.begrAb = jetzt;
    const begr = !!K.begrAb && jetzt - K.begrAb > 80 && l > 0.1;
    if (begr !== K.begr) { K.begr = begr; sag({ begr }); }
    // Traktionskontrolle (LibreCorsa, nur Spieler 1): einzelne Zuendungen fallen aus.
    const tc = motor === physEngine && typeof VF !== 'undefined' && VF.aktiv && typeof vfHandling === 'function' && vfHandling() === 'librecorsa' && VF.dyn ? Math.round((VF.dyn.tcAktiv || 0) * 5) / 5 : boxLimit;
    if (tc !== K.tc) { K.tc = tc; sag({ tc }); }
    const laut = extrasOn ? knallVolume * (K.fern ? 0.8 : 1) : 0;
    if (laut !== K.knallLaut) { K.knallLaut = laut; sag({ knallLaut: laut }); }
    // ANFAHREN: im ersten Gang schleift die Kupplung sanft, bis das Auto die Drehzahl eingeholt hat.
    // v2.1.39: Simulation (LibreCorsa, st.lcAutoId) rechnet die Kupplung bereits physikalisch selbst - hier nicht
    // noch einmal kuenstlich anheben. Fuer 40-physics (Hybrid-Echt/echtes Auto) sanfteres Niveau (0,16 statt 0,38,
    // 220 ms statt 110 ms), damit der Klang beim Anfahren nicht schrill oben kleben bleibt, sondern natuerlich hochzieht.
    const lcKupplung = !!(st && st.lcAutoId);
    const vAbsKmh = st && Number.isFinite(st.speedKmh) ? Math.abs(st.speedKmh) : null;
    const tempoFade = vAbsKmh === null ? 1 : Math.max(0, Math.min(1, (42 - vAbsKmh) / 28));
    const schleift = !lcKupplung && gang === 0 && st.driveMode !== 'neutral' && st.driveMode !== 'reverse' && l > 0.25 && !st.isShifting && tempoFade > 0.01;
    K.schleif += ((schleift ? 0.16 * l * tempoFade : 0) - K.schleif) * (1 - Math.exp(-dt / 0.22));
    if (Number.isFinite(rpm)) rpm = Math.max(rpm, P.min + K.schleif * (P.max - P.min));
    if (wach) {
      const r = Number.isFinite(rpm) ? Math.max(P.min * 0.7, Math.min(P.max * 1.06, rpm)) * (Number.isFinite(dop) ? dop : 1) : P.min;
      motorSynthRampe(K.rpm, K.r, r, t, K.takt * 1.1); motorSynthRampe(K.last, K.l, l, t, K.takt * 0.6);
    }
    store.master.gain.setTargetAtTime(silent ? 0 : engineVolume * (store.laut || 1), t, silent ? 0.09 : 0.05);
    if (K.stamm) K.stamm.gain.setTargetAtTime(silent ? 0 : engineVolume * (store.laut || 1), t, silent ? 0.09 : 0.05);
  }
  // Was die Stimme gerade tut, in der Form von stimmeLage(): eine "Schleife", deren Rate die Drehzahl in Tausend ist.
  function motorSynthLage(store, pan) {
    const K = store.kern;
    return { baender: 1, modell: store.car, raten: [+(K.r[2] / 1000).toFixed(4)], verst: [1], master: store.master ? +store.master.gain.value.toFixed(4) : null, seite: pan ? +pan.pan.value.toFixed(3) : 0, puffer: K.conv.buffer, kern: true, cpu: K.cpu };
  }

  // ---- Waechter und Rueckfall -----------------------------------------------------------------------------------------
  // Jede Stimme meldet alle zwei Sekunden, welchen Anteil der Echtzeit sie rechnet. Wird es eng, spielen zuerst weniger Gegner
  // (sie nehmen dann den leichten Ersatzmotor), und wenn schon das eigene Auto zu teuer ist, gelten wieder die Schleifen.
  function motorSynthWaechter() {
    let summe = 0, eigen = 0, fern = 0;
    // Bekommt eine Stimme keinen Takt mehr (Ton aus, Helikopter, RC-Drift, Fenster verdeckt), schlaeft sie; der naechste Takt weckt sie.
    const jetzt = performance.now();
    for (const s of MS.stimmen) if (s.kern && s.kern.wach && jetzt - s.kern.ab > 2500) { s.kern.wach = false; s.kern.node.port.postMessage({ wach: false }); }
    for (const s of MS.stimmen) if (s.kern && s.kern.wach) { summe += s.kern.cpu; if (s.kern.fern) fern++; else eigen = Math.max(eigen, s.kern.cpu); }
    MS.cpu = summe;
    if (summe > 0.3 && fern > 0) {
      MS.fernMax = Math.max(0, fern - 1);
      let letzte = null; for (const s of MS.stimmen) if (s.kern && s.kern.fern) letzte = s;
      if (letzte) stopSampleEngineIn(letzte);
      MS.ruhig = 0;
    } else if (MS.fernMax < motorSynthFernDeckel() && summe < 0.12 && ++MS.ruhig > 20) { MS.fernMax++; MS.ruhig = 0; }   // es war nur ein Engpass
    MS.langsam = eigen > 0.35 ? MS.langsam + 1 : 0;
    if (MS.langsam < 3) return;
    // Zu langsam zum Rechnen: erst die Tafel desselben Motors, und nur wenn selbst die zu teuer ist, die Schleifen.
    if (MS.leicht) motorSynthAusfall('Gerät zu langsam (' + Math.round(eigen * 100) + ' %)'); else motorSynthLeicht(eigen);
  }
  function motorSynthLeicht(anteil) {
    MS.leicht = true; MS.langsam = 0;
    if (typeof klangraumLeicht === 'function') klangraumLeicht();
    log('Motorklang: Tafelbetrieb, das Gerät ist zum Rechnen zu langsam (' + Math.round(anteil * 100) + ' %).', 'info');
    for (const s of [...MS.stimmen]) if (s.kern && !s.kern.leicht) {
      const k = s.car;
      motorKlangHolenFern(k).then((da) => { if (!da || s.car !== k || !s.kern || s.kern.leicht) return; const alt = s.kern; MS.stimmen.delete(s); s.kern = null; if (motorSynthStarten(s, k, false)) motorSynthEnde(alt); });
    }
  }
  // Platz fuer noch einen Gegner? Stimmen, die seit Sekunden keinen Takt mehr bekamen (Rennen neu gestartet, Auto entfernt),
  // geben ihren frei; braucht ihr Auto sie doch noch, startet sein naechster Takt sie neu.
  function motorSynthPlatz() {
    const jetzt = performance.now(); let n = 0;
    for (const s of [...MS.stimmen]) if (s.kern && s.kern.fern) { if (jetzt - s.kern.ab > 4000) stopSampleEngineIn(s); else n++; }
    return n < MS.fernMax;
  }
  function motorSynthAusfall(warum) {
    if (MS.gesperrt) return;
    MS.gesperrt = true;
    log('Live gerechneter Motorklang aus (' + warum + '), es spielen die Schleifen.', 'warn');
    setTimeout(motorKlangNeu, 0);
  }
  // Alles neu starten - nach dem Umschalten in den Optionen oder einem Ausfall. Laufende Motoren spielen danach weiter.
  function motorKlangNeu() {
    const war = (sampleEngine.nodes || sampleEngine.kern) ? sampleEngine.car : null;
    stopSampleEngine();
    if (typeof garage !== 'undefined') for (const c of garage) if (c.ghost && c.ghost.stimme) ghostStimmeStoppen(c);
    if (typeof vfNpcStimmenAus === 'function') vfNpcStimmenAus();
    MS.an = false; MS.langsam = 0; MS.fernMax = motorSynthFernDeckel(); MS.lauf++;   // ein noch laufendes Laden hoert damit auf
    sampleEngine.ready = sampleEngine.loading = false;
    if (!audioCtx || !soundEnabled) return Promise.resolve(false);
    return loadEngineSamples().then(() => { const k = war && typeof VF !== 'undefined' && VF.aktiv ? vfMotorZiel() : war; return k && sampleEngine.car !== k ? motorKlangStarten(k) : true; });
  }
  // Einen Motor spielen, sobald er kann (Spieler 1).
  function motorKlangStarten(k) {
    if (startSampleEngine(k)) return Promise.resolve(true);
    return (MS.leicht ? motorKlangHolenFern(k) : motorKlangHolen(k)).then((da) => da && startSampleEngine(k));
  }
  function motorKlangVorbereiten(k, fern) {
    if (!soundEnabled || !audioCtx || !k) return Promise.resolve(false);
    if (MS.an && motorSynthSatz(k)) {
      return (fern || MS.leicht) ? motorKlangHolenFern(k) : motorKlangHolen(k);
    }
    if (motorKlangEchtDa(k)) return Promise.resolve(true);
    if (location.protocol === 'file:') return Promise.resolve(motorKlangDa(k));
    return sampleManifestLaden().then((m) => { const q = motorSchleifenQuelle(k, m || {}); return m && m[q] ? sampleAutoLaden(q, m).then(() => motorKlangDa(k)) : motorKlangDa(k); }).catch(() => motorKlangDa(k));
  }
  if ($('setting-motorklang-alt')) {
    const el = $('setting-motorklang-alt');
    motorKlangAlt = el.checked;
    el.addEventListener('change', () => { if (motorKlangAlt === el.checked) return; motorKlangAlt = el.checked; MS.gesperrt = false; motorKlangNeu(); });
  }

  // ---- Vorbeifahrt im Meisterschafts-Intro -------------------------------------------------------------------------------
  // Drei vorbeifahrende Autos (73-meisterschaft.js) spielten geladene Schleifen; live gerechnet sind es drei Stimmen, deren
  // Drehzahl der Doppler-Kurve folgt. `ziel` ist die Verstaerkung der Spur, `kurve` der Doppler-Faktor ueber `dauer` Sekunden.
  function motorSynthVorbei(ziel, nr, kurve, ab, dauer) {
    const L = motorKlangListe().filter((k) => MS.antwort[k] && motorSynthTafelDa(k));
    if (!MS.an || !L.length) return false;
    const k = L[nr % L.length], P = motorSynthSatz(k), rpm = P.min + (0.78 + 0.07 * nr) * (P.max - P.min), K = motorSynthStimme(k, ziel, true, rpm);
    if (!K) return false;
    K.last.setValueAtTime(1, audioCtx.currentTime); K.rpm.setValueAtTime(rpm * kurve[0], audioCtx.currentTime);
    K.rpm.setValueCurveAtTime(Float32Array.from(kurve, (v) => v * rpm), ab, dauer);
    setTimeout(() => motorSynthEnde(K), (ab - audioCtx.currentTime + dauer + 0.1) * 1000);
    return true;
  }

  // ---- v2.0.49: Kurzer Motorton beim Verbinden eines Autos ---------------------------------------------------------------
  // Spielt den zum verbundenen Auto gehoerenden Live-Motorklang ca. 1,15 s kurz aufheulend ab, ohne die laufende
  // Fahrstimme (sampleEngine) zu stoeren. Laedt den Worklet/Motor bei Bedarf nach; bei Ausfall ruft es `rueckfall`.
  function motorSynthVerbindenTon(k, rueckfall) {
    if (!soundEnabled || !audioCtx || !k || motorKlangAlt || MS.gesperrt || !motorSynthSatz(k)) return false;
    const spielen = () => {
      if (!soundEnabled || !audioCtx || !MS.an) { if (rueckfall) rueckfall(); return false; }
      const P = motorSynthSatz(k);
      if (!P || !MS.antwort[k]) { if (rueckfall) rueckfall(); return false; }
      const t0 = audioCtx.currentTime + 0.02;
      const dauer = 1.15;
      const g = audioCtx.createGain();
      const pegel = Math.max(0.2, Math.min(1, engineVolume || 0.7)) * 0.9;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(pegel, t0 + 0.06);
      g.gain.setValueAtTime(pegel, t0 + 0.72);
      g.gain.linearRampToValueAtTime(0.0001, t0 + dauer);
      g.connect(motorAusgang());
      const K = motorSynthStimme(k, g, false, P.min);
      if (!K) { try { g.disconnect(); } catch (e) { /* schon weg */ } if (rueckfall) rueckfall(); return false; }
      const span = Math.max(1000, P.max - P.min);
      const rHoch = P.min + span * 0.56;
      const rKurz = P.min + span * 0.14;
      K.rpm.setValueAtTime(P.min, t0);
      K.rpm.linearRampToValueAtTime(rHoch, t0 + 0.24);
      K.rpm.linearRampToValueAtTime(rKurz, t0 + 0.82);
      K.rpm.linearRampToValueAtTime(P.min, t0 + dauer);
      K.last.setValueAtTime(0.88, t0);
      K.last.setValueAtTime(0.88, t0 + 0.22);
      K.last.linearRampToValueAtTime(0.05, t0 + 0.42);
      K.last.setValueAtTime(0.0, t0 + dauer);
      setTimeout(() => {
        motorSynthEnde(K, 0);
        setTimeout(() => { try { g.disconnect(); } catch (e) { /* schon weg */ } }, 250);
      }, (dauer + 0.08) * 1000);
      return true;
    };
    const holenUndSpielen = () => {
      if (MS.antwort[k] && (!MS.leicht || motorSynthTafelDa(k))) return spielen();
      (MS.leicht ? motorKlangHolenFern(k) : motorKlangHolen(k))
        .then((da) => { if (da) spielen(); else if (rueckfall) rueckfall(); })
        .catch(() => { if (rueckfall) rueckfall(); });
      return true;
    };
    if (MS.an) return holenUndSpielen();
    motorSynthLaden()
      .then((ok) => { if (ok) holenUndSpielen(); else if (rueckfall) rueckfall(); })
      .catch(() => { if (rueckfall) rueckfall(); });
    return true;
  }
