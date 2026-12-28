  // =========================================================================
  // Der Ton
  // =========================================================================
  // Motorklang aus Zuendereignissen (nach ange-yaghi/engine-sim, MIT), die
  // geschnittenen Schleifen, Einmal-Effekte und die Streckenkulisse.
  //
  // Woher jede Datei kommt, steht in audio/CREDITS.md - synthetisch gegen aus
  // Aufnahmen geschnitten, und das wird auseinandergehalten.

  // ---- Synthesized engine sound (Web Audio API, no external audio files — avoids any
  // question of reusing the real game's actual audio assets) ----
  let audioCtx = null, engineOsc = null, engineGain = null;
  let soundEnabled = true; // checkbox is checked by default now
  let tonErstGeladen = false, tonGesteWeckP = null;

  // v2.1.17: Handy- und Tablet-Erkennung fuer Ton (inkl. iPadOS im Desktop-Modus "Macintosh" mit Touch).
  function tonIstMobil() {
    if (typeof vfHandy === 'function') return vfHandy();
    const ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    const plat = String((typeof navigator !== 'undefined' && navigator.platform) || '');
    const tp = (typeof navigator !== 'undefined' && navigator.maxTouchPoints) || 0;
    return /Android|iPhone|iPad|iPod|Mobile|Quest|Oculus/i.test(ua) || (plat === 'MacIntel' && tp > 1);
  }
  function tonIstWebKit() {
    const ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    const plat = String((typeof navigator !== 'undefined' && navigator.platform) || '');
    const tp = (typeof navigator !== 'undefined' && navigator.maxTouchPoints) || 0;
    return /(iPad|iPhone|iPod)/i.test(ua) || (plat === 'MacIntel' && tp > 1)
      || (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|Android|Firefox/i.test(ua));
  }
  let _tonOggOk = null;
  function tonKannOgg() {
    if (_tonOggOk !== null) return _tonOggOk;
    try {
      const a = document.createElement('audio');
      const r = a && typeof a.canPlayType === 'function' ? a.canPlayType('audio/ogg; codecs="vorbis"') : '';
      if (r && r !== 'no') { _tonOggOk = true; return true; }
      _tonOggOk = !tonIstWebKit();
    } catch (e) { _tonOggOk = true; }
    return _tonOggOk;
  }
  function tonHz(c, f) {
    const nyq = ((c && c.sampleRate) || 48000) * 0.47;
    return Math.max(20, Math.min(Number(f) || 20, nyq));
  }
  function tonWecken(ausGeste) {
    if (!soundEnabled) return Promise.resolve(false);
    if (ausGeste && !audioCtx) initEngineSound();
    const c = audioCtx;
    if (!c) return Promise.resolve(false);
    if (c.state === 'running') {
      if (!tonErstGeladen) { tonErstGeladen = true; klangDateienLaden(); }
      return Promise.resolve(true);
    }
    if (ausGeste && tonIstMobil()) {
      // iOS/iPadOS WebKit weckt die Audio-Hardware oft erst nach einem stummen 1-Sample-Puffer in derselben Geste.
      try {
        const b = c.createBuffer(1, 1, c.sampleRate || 44100);
        const s = c.createBufferSource();
        s.buffer = b; s.connect(c.destination); s.start(0);
      } catch (e) { /* egal */ }
    }
    if (tonGesteWeckP) return tonGesteWeckP;
    let p;
    try { p = typeof c.resume === 'function' ? Promise.resolve(c.resume()) : Promise.resolve(); } catch (e) { p = Promise.resolve(); }
    tonGesteWeckP = p.then(() => {
      tonGesteWeckP = null;
      const ok = audioCtx === c && c.state === 'running';
      if (ok) {
        if (!tonErstGeladen) { tonErstGeladen = true; klangDateienLaden(); }
        else if (!sampleEngine.ready && !sampleEngine.loading) loadEngineSamples();
        refreshAmbienceGains();
      }
      return ok;
    }).catch(() => { tonGesteWeckP = null; return false; });
    return tonGesteWeckP;
  }

  function initEngineSound() {
    if (audioCtx) return;
    // v0.10.4 / v2.0.12 / v2.1.17: Am PC 45 ms Puffer gegen Ultra-Knacken; auf Handy/Tablet 85 ms
    // (Rueckfall 'balanced'), damit schwaechere Tablet-CPUs & Bluetooth-Lautsprecher nicht knacken/aussetzen.
    const AC = window.AudioContext || window.webkitAudioContext;
    const mobil = tonIstMobil();
    try { audioCtx = new AC({ latencyHint: mobil ? 0.085 : 0.045 }); }
    catch (e) {
      try { audioCtx = new AC({ latencyHint: mobil ? 'balanced' : 'interactive' }); }
      catch (e2) { audioCtx = new AC(); }
    }
    if (audioCtx && typeof audioCtx.addEventListener === 'function') {
      audioCtx.addEventListener('statechange', () => {
        if (!audioCtx || !soundEnabled) return;
        if (audioCtx.state === 'running') {
          if (!sampleEngine.ready && !sampleEngine.loading && tonErstGeladen) loadEngineSamples();
          refreshAmbienceGains();
        }
      });
    }
    engineOsc = audioCtx.createOscillator();
    engineOsc.type = soundProfile.wave;
    engineOsc.frequency.value = soundProfile.baseFreq;
    engineGain = audioCtx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineGain).connect(tonZiel('chassis'));   // v2.1.6: alle Toene durch den Klangraum (80i)
    engineOsc.start();
  }

  // Browsers refuse to start audio without a user gesture, so even though sound is on by
  // default we can only actually create the AudioContext once the user interacts. This
  // listener also recovers 'suspended' and iPadOS 'interrupted' states on touch/click/key.
  // Alle Klangdateien laden (Motor, Effekte, Stimmen, Ansagen, Umgebung). v1.3.5: als EIN
  // Vorgang fuer die Ladeanimation auf dem Startschirm (ladeAnzeigeMit, 59-lade.js) - sie
  // laeuft, bis alles da oder gescheitert ist. Reihenfolge wie bisher.
  function klangDateienLaden() {
    // v1.3.31: je Gruppe ein eigener Grund, damit die Anzeige sagt, was gerade laedt.
    const mit = (grund, p) => (typeof ladeAnzeigeMit === 'function' ? ladeAnzeigeMit(grund, p) : p);
    const laeufe = [mit('klang-motor', loadEngineSamples()), mit('klang-effekte', loadFxSamples()),
                    mit('klang-stimmen', loadVoiceSamples()), mit('klang-ansagen', rennstandClipsLaden(lang))];
    if (!('speechSynthesis' in window)) laeufe.push(mit('klang-zahlen', zahlenClipsLaden(lang)));
    laeufe.push(mit('klang-umgebung', loadAmbience()));
    // PR #11 (Playdater1974): die Rennereignis-Clips nur laden, wenn eine Ereignisansage an ist.
    if (Object.values(rennEreignisAn).some(Boolean)) {
      laeufe.push(mit('klang-ereignisse', Promise.allSettled([rennEreignisClipsLaden(lang), rennstandClipsLaden(lang, true)])));
    }
    mit('klang', Promise.allSettled(laeufe));
  }
  function unlockAudioOnFirstGesture() {
    if (!soundEnabled) return;
    if (audioCtx && audioCtx.state === 'running' && tonErstGeladen) return;
    initEngineSound();
    if (!tonErstGeladen) {
      tonErstGeladen = true;
      klangDateienLaden(); // needs the AudioContext, so it can only start from here
    }
    if (audioCtx && audioCtx.state !== 'running') tonWecken(true);
  }
  // v2.1.17: Capture-Phase + touchend/click zusaetzlich zu pointerdown/keydown: auf iPads (WebKit)
  // entsperrt pointerdown allein oft nicht, stopPropagation() auf Touch-Elementen blockiert sonst das
  // Entsperren, und nach 'interrupted'/Tab-Wechsel weckt die naechste Geste den Ton sofort wieder auf.
  for (const ev of ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown']) {
    document.addEventListener(ev, unlockAudioOnFirstGesture, { capture: true, passive: true });
  }

  $('sound-enable').addEventListener('change', (e) => {
    soundEnabled = e.target.checked;
    if (soundEnabled) {
      initEngineSound(); // lazy-start on this user gesture, per browser autoplay policy
      tonWecken(true);
      tonErstGeladen = true;
      klangDateienLaden();
      refreshAmbienceGains();
    } else if (engineGain) {
      ansagenReset();
      rennstandAbbrechen();
      refreshAmbienceGains();
      engineGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
      if (sampleEngine.master) sampleEngine.master.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
    }
    // v1.7.116: Brems-, Reifen- und Offroad-Schleifen laufen sonst nach "Ton aus" weiter.
    if (!soundEnabled) {
      schleifenStoppen(); boxStille(); bodenStille();
      if (typeof ghostStartHeulenStoppen === 'function') ghostStartHeulenStoppen();
    }
  });

  // Der ERSATZMOTOR, seit v0.5 nicht mehr im Menue. Vier Oszillator-Charaktere, live
  // erzeugt, ohne Datei - und genau deshalb bleiben sie: per file:// ohne den Ordner audio/
  // sind sie die einzige Tonquelle, und ein Auto, das lautlos fährt, sieht kaputt aus.
  //
  // Waehlbar sind sie nicht mehr. Wer sie hoert, hoert einen Rueckfall, und der wird jetzt
  // protokolliert statt still zu passieren: dass er still war, hat den Porsche-Fehler
  // vier Wochen lang versteckt.
  const SOUND_PROFILES = {
    v8:    { wave: 'sawtooth', baseFreq: 50,  freqSpan: 190, gainBase: 0.03, gainSpan: 0.13 },
    v10:   { wave: 'sawtooth', baseFreq: 110, freqSpan: 520, gainBase: 0.02, gainSpan: 0.11 },
    ev:    { wave: 'sine',     baseFreq: 180, freqSpan: 900, gainBase: 0.01, gainSpan: 0.09 },
    turbo: { wave: 'square',   baseFreq: 60,  freqSpan: 240, gainBase: 0.02, gainSpan: 0.12 },
  };
  let soundProfile = SOUND_PROFILES.v8;

  // ---- Sample-based engine ----
  // Three looping buffers per car (idle/mid/high), pitch-shifted by playbackRate and
  // crossfaded by RPM. The loops are fully synthetic — generated by tools/engine_synth.py
  // from a firing-event model, no recorded material — see audio/CREDITS.md.
  const SAMPLE_CARS = [
    // NEUN GERECHNETE MOTOREN, und jeder gehoert zu einem wirklichen Auto.
    //
    // Bis v0.4.52 waren es siebzehn: acht Rennmotoren nach technischen Angaben, sechs
    // generische (ein Strassen-Porsche, ein Turbo-Reihensechser, ein Flat-Plane-V8, ein
    // V10, ein Dreizylinder, ein V12-Formel-1) und zwei Aufnahmen. Das waren 68
    // Schleifendateien, von denen die meisten kein Auto benannten, das man kennt.
    //
    // Geblieben sind die acht nach Angaben gerechneten, der Mustang - der ist ebenfalls
    // gerechnet, siehe audio/CREDITS.md - und neu ein Formel 1 nach dem Reglement 2026.
    // Die zwei Aufnahmen sind mit heraus; damit ist ALLES hier synthetisch, und der
    // Unterschied, den CREDITS.md aufmacht, betrifft nur noch die Umgebungsgeraeusche.
    // DIESELBE REIHENFOLGE WIE IM MENUE. Fuer die Funktion ist sie belanglos - diese Liste
    // ist nur eine Mitgliedschaftspruefung -, aber zwei Listen derselben Sache in
    // unterschiedlicher Ordnung sind die naechste Verwechslung.
    'p992gt3r',
    'm4gt3', 'mustang', 'mustang2v', 'f296gt3',
    'amggt3', 'c6r', 'c5r', 'z06gt3r', 'vantagegt3', 'huracan', 'f1_2026',
    // Vier historische Rennwagen, dazugekommen in v0.4.54 und als WIP gekennzeichnet: nach
    // Gehoer geprueft ist keiner von ihnen.
    'gt40', 'lolat70', 'f330p4', 'mc12',
    // Zwei Strassen- und Rallyeklassiker, dazugekommen in v0.5.18, ebenfalls WIP und
    // ebenfalls nicht nach Gehoer geprueft. Damit sind es sechzehn Motoren und 85 Schleifen -
    // die zwei neuen haben SIEBEN Baender statt fuenf, weil zwischen ihrem Leerlauf und
    // ihrem Mittelband mehr als der Faktor 2,2 liegt und band_ladder() dann Zwischenstufen
    // einzieht.
    'countach', 'impreza99',
    // ---- NEUN NEUE, v0.5.49, alle WIP ------------------------------------------------
    //
    // Nach denselben technischen Angaben gerechnet wie die uebrigen: Zylinderzahl, Bauart,
    // Zuendfolge, Bankaufteilung und Drehzahl kommen aus den Daten, die sieben Klangregler
    // sind gesetzt. Nach Gehoer geprueft ist keiner - deshalb WIP.
    //
    // Ein Prototyp, zwei Tourenwagen, zwei Gruppe-5-Wagen von 1981 und drei amerikanische
    // Strassenmotoren. Der C5-R steht oben bei den GT-Motoren, wo er hingehoert.
    'listerstorm', 'rs5dtm', 'impalanascar',
    'capri_zakspeed', 'p935k4',
    'demon', 'mustang68', 'blazer90',
    // ---- ZWEI ALLTAGSKLASSIKER VOR 1970, WIP -----------------------------------------
    //
    // BESTELLT: "motorsounds: ford tudor slantback 1937 und vw käfer 1300 (herbie)."
    // Anders als alle bisherigen WIP-Motoren ist hier nicht nur der Klang ungehoert,
    // sondern auch die Geometrie (Zylinderzahl, Zuendfolge, Bankaufteilung) recherchiert
    // statt einer mitgelieferten technischen Tabelle entnommen - siehe audio/CREDITS.md.
    'fordtudor37', 'kaefer1300',
    // BESTELLT 13.11.2026: Porsche-Boxster-Klang fuer den getunten Kaefer (1303 RS mit Boxster-Motor), WIP.
    'boxster986',
    // ---- SECHS AUFNAHMEN AUS SPEED DREAMS, v1.0.13, WIP ------------------------------
    //
    // BESTELLT: Motorklaenge aus Speed Dreams. Nur die CC0-Proben aus data/sound (siehe
    // audio/CREDITS.md); tools/sd_engines.py rechnet aus jeder Schleife die Baender. Damit
    // spielt die App zum ersten Mal wieder Aufnahmen statt gerechneter Motoren.
    'sd_v8gt', 'sd_v10', 'sd_v8muscle', 'sd_v8alt', 'sd_v12', 'sd_v12weich',
    // v1.0.18 BESTELLT: "Toro R-GT einbauen" - aus den Speed-Dreams-Spieldaten, Free Art License.
    'sd_toro',
    // v1.1.9 BESTELLT: der Vulture V5R aus Speed Dreams (virtuelle Fahrt), sein eigener V8 (Free Art License 1.3).
    'sd_v5r',
    // v1.1.45 BESTELLT: die Lynx 220 (Jaguar XJ220), ihr eigener V6-Turbo (Free Art).
    'sd_lynx',
    // v1.1.45 BESTELLT: Ford GT40 Mk1 (FMC GT4, V8) und Porsche 911 GT3 (Boxer 96, Boxer-6).
    'sd_fmc',
    'sd_boxer',
    // PR von gnen54: Boxer 96 tiefer gestimmt fuer den Porsche 911 GT3 (Gnen54).
    'sd_boxer_dunkel',
    // v1.6.92 BESTELLT: die drei neuen Speed-Dreams-Autos (virtuelle Fahrt) mit ihrem eigenen
    // Klang statt der Ersatzmotoren: Cavallo 360 (V8), Murasama NSX (V6), Spirit 300 (V6).
    'sd_cavallo', 'sd_nsx', 'sd_spirit',
    // v1.6.96 BESTELLT: der Archer R-9 (Aston Martin DBR9, V12) aus Speed Dreams, sein eigener Klang.
    'sd_archer',
    // v1.6.99 BESTELLT: drei weitere Speed-Dreams-Motoren (virtuelle Fahrt) mit ihrem eigenen
    // Klang: Vortex GT (V6), Kongei KK8S (V8) und Boxer 96 Carson Tuners Edition (Boxer-6).
    'sd_vortex', 'sd_kongei', 'sd_carson',
    // ---- MOTOREN OHNE EIGENE SCHLEIFEN --------------------------------------------
    // Wie 'mustang2v' oben nur live gerechnet (Datenblatt in 80f2). Mit den alten Schleifen leihen sie sich die eines
    // aehnlichen Motors (motorErsatzFuer, 80g). DIESELBE REIHENFOLGE wie im Menue (am Ende der Liste).
    'amg_gt3', 'huracan_gt3_evo',
    // PR von gnen54: AMG GT3 tiefer, mehr Grummeln, fuer den Mercedes-AMG GT (Gnen54).
    'amg_gt3_dunkel',
    // PR von gnen54 (08.12.2026): Boxer-4 fuer den VW Fusca 1500 Oettinger, Schleifen von impreza99 ohne Turbo, wenig Schubknallen.
    'fusca1500',
  ];
  // KEINE FESTE LISTE MEHR. Bis v0.4.55 stand hier ['idle','mid','high'], und genau diese
  // Liste war die Annahme, die den Ton kaputt gemacht hat: sie kannte drei Namen, also konnte
  // es kein viertes Band geben - waehrend die Rate nur eine Oktave erlaubt und die drei
  // Baender 2,2 Oktaven auseinanderlagen.
  //
  // Jetzt sagt loops.json, welche Leistungsbaender ein Motor hat, und der Generator rechnet
  // die Leiter so, dass kein Nachbarabstand zu gross wird. Verschiedene Motoren duerfen
  // damit verschieden VIELE Baender haben - der F1 braucht eines mehr, weil er bei 4200
  // leerlaeuft und der Drehzahlmesser trotzdem auf 1500 faellt.
  //
  // 'over' ist das einzige, was hier NICHT dazugehoert: es laeuft parallel nach Last und
  // nicht in der Drehzahl-Ueberblendung.
  const OVER_BAND = 'over';
  function powerBands(car) {
    const b = sampleEngine.buffers[car];
    if (!b) return [];
    return Object.keys(b).filter(k => k !== OVER_BAND)
      .sort((x, y) => b[x].baseRpm - b[y].baseRpm);
  }
  let engineVolume = 0.7;
  const sampleEngine = { buffers: {}, rpmScale: {}, crackle: {}, turbo: {},
                         // Das DREHZAHLBAND des Vorbilds, je Motor: { idle, limiter }.
                         // Siehe motorDrehzahl() - es ist die Skala, auf der Anzeige und
                         // Ton gemeinsam laufen.
                         band: {},
                          nodes: null, over: null, car: null,
                          master: null, ready: false, loading: false, loadPromise: null };

  // ====================================================================================
  // DIE DREHZAHL DES GEWAEHLTEN MOTORS
  // ====================================================================================
  //
  // GEMELDET: "Der Ton klingt etwas zu hoch" zum BMW M4 GT3. Der Befund ist nachrechenbar.
  //
  // Die Physik hat EIN Drehzahlband fuer alle Motoren: IDLE_RPM 1500 bis REDLINE_RPM 9000
  // (30-input.js). Eine Schleife, die bei baseRpm gerechnet wurde, wird mit rpm/baseRpm
  // abgespielt - bei Vollgas also mit 9000/high. Fuer die hochdrehenden Motoren ist das
  // nichts, fuer die anderen viel:
  //
  //     Porsche 911 GT3 R    oberstes Band 8800   ->  1,02 x   unhoerbar
  //     Corvette Z06 GT3.R                 8600   ->  1,05 x
  //     BMW M4 GT3                         7200   ->  1,25 x   knapp vier Halbtoene
  //     Ford GT40                          6500   ->  1,38 x
  //     Formel 1 2026                     12500   ->  0,72 x   und der klingt zu TIEF
  //
  // Der M4 GT3 ist der tiefstdrehende Motor der GT3-Gruppe, also faellt er dort am meisten
  // auf: wer zwischen ihm und dem Porsche umschaltet, hoert bei gleicher Nadelstellung eine
  // andere Tonhoehe.
  //
  // ---- WARUM NICHT AN GETRIEBE UND HANDLING ---------------------------------------
  //
  // Naheliegend waere, REDLINE_RPM vom gewaehlten Motor abhaengig zu machen. Das ist die
  // schlechtere Loesung, und der Grund steckt in rpmFrac: es ist (rpm - idle)/(redline -
  // idle) und geht in den Drehmomentverlauf ein. Ein motorabhaengiger Begrenzer wuerde also
  // Beschleunigung, Schaltpunkte und Rundenzeiten aendern - die Wahl eines KLANGS bestimmte
  // dann, wie schnell das Auto ist. Genau die Sorte stiller Verbindung, die bei steerCalib
  // schon einmal dafuer gesorgt hat, dass ein Regler fuer das Spielerauto heimlich die
  // Ghosts verstellte.
  //
  // ---- WAS STATTDESSEN GEHT: DIE SKALA MITFUEHREN ---------------------------------
  //
  // Genau ZWEI Stellen lesen die absolute Drehzahl - diese Anzeige (50-drive.js) und der
  // Ton hier. Alles andere rechnet mit rpmFrac, also dimensionslos. Also bekommen beide
  // dieselbe abgebildete Zahl:
  //
  //     Drehzahl = idleRpm + rpmFrac * (limiterRpm - idleRpm)
  //
  // Damit stimmen Anzeige und Ton immer ueberein, weil es EINE Quelle ist; die Physik bleibt
  // unberuehrt, also keine Neukalibrierung und keine anderen Rundenzeiten; die Abspielrate
  // liegt oben bei 1,03 bis 1,16 statt bei 1,25 bis 1,80; und der Drehzahlmesser zeigt beim
  // Blazer 5000 und beim NASCAR 9800, also das, was dort wirklich steht.
  //
  // Die Nadel erreicht die rote Linie im selben Moment wie vorher, weil rpmFrac und die
  // Schaltpunkte unveraendert sind. Es aendert sich eine SKALA und kein Fahrverhalten.
  //
  // NUR AUS EINER SCHLEIFE ODER EINEM ZEITGEBER RUFEN. Diese Funktion liest sampleEngine,
  // ein const in DIESER Datei, und 50-drive.js ist eine frueher gebaute - ein Aufruf zur
  // Aufbauzeit von dort traefe die temporale Todeszone und nimmt die ganze IIFE mit. Die
  // Funktionsdeklaration selbst ist hochgezogen und damit von ueberall erreichbar; der
  // Rumpf braucht nur, dass der Aufbau durch ist. Aus einer Anzeigeschleife ist er das.
  // `modell` optional: ohne ihn gilt Auto 1s Motor, wie schon immer. Auto 2s eigener Ton
  // (updateEngineSound2()) uebergibt stimmeZwei.car, seit Auto 2 einen ANDEREN Motor als
  // Auto 1 spielen darf - sonst wuerde seine Drehzahl auf Auto 1s Leerlauf/Begrenzer-Band
  // abgebildet und nicht auf ihr eigenes.
  function motorDrehzahl(st, modell) {
    const b = sampleEngine.band[modell || sampleEngine.car || $('sound-profile').value];
    if (!b || !(b.limiter > b.idle)) return st.rpm;
    const f = Math.max(0, Math.min(1, anzRpmFrac(st) || 0));   // v1.8.12: Anzeigewert im Pacejka-Modus
    return b.idle + f * (b.limiter - b.idle);
  }

  // v1.8.78 (zu BESTELLT: "the new app is over 100mb big ... Should be less than 50 mb ideally"): Chrome/WebView
  // dekodiert Ogg Vorbis sampleidentisch zu ffmpeg, kuerzt aber den letzten Block nicht auf die Laenge, die in der Datei
  // steht - jede Motorschleife bekam 100-450 Samples Fuellung angehaengt, die beim Schleifen jedes Mal mitspielten (schon
  // vor v1.8.78). loops.json nennt je Schleife die genaue Laenge ("samples" bei "rate" Hz, tools/audio_klein.py); der Puffer
  // wird darauf gekuerzt. Ohne Angabe bleibt er, wie er ist.
  function tonSchleifeKuerzen(buf, loop, ctx) {
    if (!buf || !loop || !(loop.samples > 0)) return buf;
    const soll = Math.round(loop.samples * buf.sampleRate / (loop.rate || 22050));
    if (!(soll > 0 && soll < buf.length)) return buf;
    const neu = (ctx || audioCtx).createBuffer(buf.numberOfChannels, soll, buf.sampleRate);
    for (let k = 0; k < buf.numberOfChannels; k++) neu.getChannelData(k).set(buf.getChannelData(k).subarray(0, soll));
    return neu;
  }
  let sampleManifestCache = null, sampleManifestPromise = null;
  const npcLadeVersprechen = Object.create(null);
  function sampleManifestLaden() {
    if (sampleManifestCache) return Promise.resolve(sampleManifestCache);
    if (sampleManifestPromise) return sampleManifestPromise;
    sampleManifestPromise = fetch('audio/loops.json', { cache: 'reload' })
      .then((res) => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then((m) => { sampleManifestCache = m; return m; })
      .catch((err) => { sampleManifestPromise = null; throw err; });
    return sampleManifestPromise;
  }
  async function sampleAutoLaden(car, manifest) {
    if (!audioCtx || !car || !manifest || !manifest[car]) return false;
    if (sampleEngine.buffers[car] && powerBands(car).length && !(typeof motorErsatzVon !== 'undefined' && motorErsatzVon[car])) return true;
    if (npcLadeVersprechen[car]) return npcLadeVersprechen[car];
    const p = (async () => {
      const info = manifest[car];
      const fertig = {};
      sampleEngine.rpmScale[car] = info.rpmScale || 1;
      sampleEngine.crackle[car] = info.crackle;
      sampleEngine.turbo[car] = !!info.turbo;
      if (info.idleRpm && info.limiterRpm) {
        sampleEngine.band[car] = { idle: info.idleRpm, limiter: info.limiterRpm };
      }
      for (const band of Object.keys(info.loops || {})) {
        const loop = info.loops[band];
        if (!loop) continue;
        const r = await fetch('audio/' + loop.file);
        if (!r.ok) throw new Error(loop.file);
        fertig[band] = {
          buffer: tonSchleifeKuerzen(await audioCtx.decodeAudioData(await r.arrayBuffer()), loop),
          baseRpm: loop.baseRpm,
        };
      }
      const warErsatz = typeof motorErsatzVon !== 'undefined' && !!motorErsatzVon[car];
      if (warErsatz) delete motorErsatzVon[car];
      sampleEngine.buffers[car] = fertig;
      if (warErsatz && sampleEngine.car === car && !sampleEngine.kern) startSampleEngine(car);
      return true;
    })().finally(() => { delete npcLadeVersprechen[car]; });
    npcLadeVersprechen[car] = p;
    return p;
  }
  // v1.9.52: Eigene Motorklaenge aktiver Gegner gezielt vorladen (ohne 50 andere Autos abzuwarten).
  function vfNpcStimmeVorladen(cars) {
    if (!audioCtx || !Array.isArray(cars) || !cars.length) return;
    const liste = cars.filter((c, i, a) => c && a.indexOf(c) === i && !motorKlangDa(c) && !npcLadeVersprechen[c]);
    if (!liste.length) return;
    // v2.0.9: live gerechnet braucht kein Motor eine Datei. Solange noch offen ist, womit gespielt wird, nichts laden - der
    // Takt fragt ohnehin wieder.
    if (MS.an) { liste.forEach(motorKlangHolenFern); return; }
    if (sampleEngine.loading && !sampleEngine.ready) return;
    sampleManifestLaden().then((manifest) => {
      let idx = 0;
      const arbeiter = async () => {
        while (idx < liste.length) {
          const car = motorSchleifenQuelle(liste[idx++], manifest);   // ohne eigene Schleifen: die des aehnlichen Motors
          if (!manifest[car]) continue;
          try {
            await sampleAutoLaden(car, manifest);
            if (!sampleEngine.ready) sampleEngine.ready = true;
          } catch (e) { /* Einzelmotor-Fehler bricht andere Gegner nicht ab */ }
        }
      };
      const parallel = Math.min(3, liste.length);
      for (let k = 0; k < parallel; k++) arbeiter();
    }).catch(() => { /* offline / ohne audio/ -> Synth-Rueckfall greift */ });
  }
  function loadEngineSamples() {
    if (sampleEngine.ready || !audioCtx) return Promise.resolve();
    if (sampleEngine.loadPromise) return sampleEngine.loadPromise;
    if (sampleEngine.loading) return Promise.resolve();
    sampleEngine.loading = true;
    const p = (async () => {
    const lauf = ++MS.lauf;
    const imVirt = (typeof VF !== 'undefined' && VF.aktiv) || (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell());
    const wahl = $('sound-profile') ? $('sound-profile').value : '';
    const virt = typeof vfMotorZiel === 'function' ? vfMotorZiel() : '';
    const ziel = (imVirt && virt) ? virt : (wahl || virt || 'p992gt3r');
    // v2.0.9 BESTELLT (22.12.2026): "Danach die Motortöne verbessern." Zuerst der live gerechnete Klang (80f/80g): er braucht
    // keine Tondatei und ist nach einem Augenblick da. Nur wenn das Geraet ihn nicht kann, laden darunter die Schleifen.
    try {
      if (await motorSynthLaden()) {
        const erst = [ziel, virt, wahl, 'p992gt3r'].filter((k, i, a) => motorSynthSatz(k) && a.indexOf(k) === i);
        const hole = (k) => (MS.leicht ? motorKlangHolenFern(k) : motorKlangHolen(k));
        const da = await hole(erst[0]);
        if (lauf !== MS.lauf) return;
        if (da) {
          sampleEngine.ready = true; sampleEngine.loading = false;
          erst.slice(1).forEach(hole);
          const aktVirt = typeof VF !== 'undefined' && VF.aktiv && !VF.hubschrauber && !VF.zuschauer;
          const jetzt = aktVirt && typeof vfMotorZiel === 'function' ? vfMotorZiel() : ($('sound-profile') ? $('sound-profile').value : '');
          if (jetzt && (SAMPLE_CARS.includes(jetzt) || motorSynthSatz(jetzt)) && (!(sampleEngine.nodes || sampleEngine.kern) || (aktVirt && sampleEngine.car !== jetzt))) {
            motorKlangStarten(jetzt);
          }
          log('Motorklang: live gerechnet, ' + Object.keys(MOTOR_SYNTH).length + ' Motoren.', 'info');
          return;
        }
      }
    } catch (e) { log('Live gerechneter Motorklang geht hier nicht (' + e.message + '), es laden die Schleifen.', 'info'); }
    if (lauf !== MS.lauf) return;
    try {
      // cache: 'reload' nur fuer das Verzeichnis, nicht fuer die Tondateien. Die Datei ist
      // zwei Kilobyte, die Toene sind Megabytes - und ein veraltetes Verzeichnis laesst
      // Funktionen still verschwinden, statt einen Fehler zu zeigen. Genau das ist zweimal
      // passiert: ein zwischengespeichertes loops.json ohne die neuen Motoren und ein
      // fx.json ohne die Hupen. In beiden Faellen sah es wie ein Fehler im Code aus.
      const manifest = await sampleManifestLaden();
      // BESTELLT: "sounds brauchen sehr lange zum laden. Wenigstens den porsche sound
      // irgendwie schneller verfuegbar machen." sampleEngine.ready war bisher EIN Schalter
      // fuer alle ~27 Autos zusammen - er kippte erst, NACHDEM die letzte Schleife des
      // letzten Autos geladen war, auch wenn das gewaehlte Auto (Vorgabe: Porsche) laengst
      // fertig war. Jetzt zuerst das GEWAEHLTE Auto laden, und sampleEngine.ready faellt
      // schon nach IHM, nicht erst nach allen 27 - der Rest laedt im selben Durchlauf
      // weiter, nur eben im Hintergrund, waehrend das gewaehlte Auto schon spielt.
      // Ein Motor ohne eigene Schleifen leiht sich die eines aehnlichen (80g): dann dessen Dateien zuerst.
      const quelle = (k) => motorSchleifenQuelle(k, manifest);
      const prio = [quelle(ziel), quelle(virt), quelle(wahl), 'sd_v5r', 'sd_lynx', 'sd_fmc', 'sd_boxer', 'p992gt3r'].filter((c, i, a) => c && manifest[c] && a.indexOf(c) === i);
      const reihenfolge = prio.length
        ? [...prio, ...Object.keys(manifest).filter((c) => !prio.includes(c))]
        : Object.keys(manifest);
      for (const car of reihenfolge) {
        await sampleAutoLaden(car, manifest);
        if (lauf !== MS.lauf) return;   // inzwischen umgeschaltet
        // Nach dem ERSTEN Auto (per reihenfolge das gewaehlte, siehe oben) faellt der
        // Schalter schon - die uebrigen laden im selben Durchlauf weiter, aber niemand
        // muss mehr auf sie warten, um ueberhaupt Sample-Ton zu hoeren.
        if (!sampleEngine.ready) sampleEngine.ready = true;
        const aktVirt = typeof VF !== 'undefined' && VF.aktiv && !VF.hubschrauber && !VF.zuschauer;
        const soll = aktVirt ? (typeof vfMotorZiel === 'function' ? vfMotorZiel() : '') : ($('sound-profile') ? $('sound-profile').value : '');
        if (soll && quelle(soll) === car && sampleEngine.car !== soll) startSampleEngine(soll);
      }
      log('Motorsamples geladen: ' + Object.keys(manifest).join(', '), 'info');
    } catch (err) {
      // Entirely expected wherever audio/ is not deployed. The synthesized engine keeps
      // working, so this must NOT surface as an error the user has to react to.
      if (lauf !== MS.lauf) return;
      sampleEngine.ready = false;
      log('Keine Motorsamples gefunden, synthetischer Motor bleibt aktiv.', 'info');
    }
    sampleEngine.loading = false;
    })();
    sampleEngine.loadPromise = p;
    p.finally(() => { if (sampleEngine.loadPromise === p) sampleEngine.loadPromise = null; });
    return p;
  }

  // ---- One-shot and looping effect samples ----
  const fxBuffers = { crash: [], brake: null, pit: null, pitFuel: null, pitRepair: null,
                      start: {}, shift: {}, horns: {}, backfire: [] };
  let brakeNode = null, brakeGain = null;

  // v1.7.116: das Laden nur einmal je AudioContext anstossen; bei einem Fehler wird es zurueckgesetzt.
  let fxLadeP = null, fxLadeCtx = null;
  function loadFxSamples() {
    if (!audioCtx) return Promise.resolve();
    if (fxLadeP && fxLadeCtx === audioCtx) return fxLadeP;
    fxLadeCtx = audioCtx;
    fxLadeP = fxSamplesLaden();
    return fxLadeP;
  }
  async function fxSamplesLaden() {
    if (!audioCtx) return;
    if (!tonKannOgg()) return;
    try {
      const res = await fetch('audio/fx.json', { cache: 'reload' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const fx = await res.json();
      const grab = async (file) => {
        const r = await fetch('audio/' + file);
        if (!r.ok) throw new Error(file);
        return audioCtx.decodeAudioData(await r.arrayBuffer());
      };
      // BESTELLT: "Wenigstens den porsche sound irgendwie schneller verfuegbar machen."
      // Der Zuendton des gewaehlten Autos stand bisher HINTER Crash/Bremse/Reifen/Box/
      // Hupen/Schaltton und ALLEN anderen ~27 Zuendtoenen in dieser einen sequenziellen
      // Kette - das gewaehlte Auto wartete auf jede fremde Datei mit. Jetzt zuerst er,
      // der Rest bleibt unveraendert (die spaetere Schleife ueberspringt ihn einfach).
      const vorrangAuto = $('sound-profile') ? $('sound-profile').value : null;
      if (fx.start && vorrangAuto && fx.start[vorrangAuto]) {
        fxBuffers.start[vorrangAuto] = await grab(fx.start[vorrangAuto].file);
      }
      streckenKlangLaden();   // v2.1.6: Crash, Box, Glocke, Fanfare (80j) nebenher, der Rest hier wartet nicht darauf
      fxBuffers.crash = await Promise.all(fx.crash.map(c => grab(c.file)));
      // v1.0.21 (WIP), BESTELLT: "Weitere Speed-Dreams-Sounds? Auspuffblubbern vielleicht?
      // Crash?" Echte Aufprall-Aufnahmen (CC0) statt der gerechneten, wenn vorhanden; und ein
      // Auspuffknall (Free Art License) fuer die Schubknaller. Duldsam: ein aelteres audio/ hat
      // die Eintraege nicht, dann bleibt es bei den gerechneten Klaengen.
      if (fx.crash_sd && fx.crash_sd.files) {
        const echt = await Promise.all(fx.crash_sd.files.map(c => grab(c.file)));
        if (echt.length) fxBuffers.crash = echt;
      }
      if (fx.backfire && fx.backfire.files) {
        fxBuffers.backfire = await Promise.all(fx.backfire.files.map(c => grab(c.file)));
      }
      fxBuffers.brake = await grab(fx.brake.file);
      // Duldsam gegenueber einem aelteren audio/: fehlt der Eintrag, bleibt der Ton weg und
      // der Ladevorgang laeuft weiter. Genau daran hing schon einmal der Schaltton.
      if (fx.tyre) fxBuffers.tyre = await grab(fx.tyre.file);
      // v1.0.13: Rollen ueber Gras/Schotter neben der Bahn (Speed Dreams, CC0). Duldsam: ein
      // aelteres audio/ hat den Eintrag nicht.
      if (fx.offroad) fxBuffers.offroad = await grab(fx.offroad.file);
      fxBuffers.pit = await grab(fx.pit.file);
      // v1.1.42: der Schrauber je Radpaar (Pixabay-Aufnahme, tools/pit_wrench_pixabay.py). Duldsam: fehlt er,
      // laeuft die alte, gerechnete Schleife.
      if (fx.pit_paar) fxBuffers.pitPaar = await grab(fx.pit_paar.file);
      // Both are loops: they run for as long as their job does. Missing files are tolerated
      // (grab returns null) and the sound is simply absent rather than the load failing.
      if (fx.pit_fuel) fxBuffers.pitFuel = await grab(fx.pit_fuel.file);
      if (fx.pit_repair) fxBuffers.pitRepair = await grab(fx.pit_repair.file);
      // Hupen. Optional, wie die Schubschleifen: ein aelteres audio/ hat sie nicht, und ein
      // fehlender Eintrag darf den ganzen Ladevorgang nicht abbrechen - genau daran hing
      // schon einmal der Schaltton.
      if (fx.horns) {
        for (const k of Object.keys(fx.horns)) fxBuffers.horns[k] = await grab(fx.horns[k].file);
      }
      // Optional: older audio bundles predate the shift sounds, and a missing file must
      // not take the whole effects load down with it.
      if (fx.shift) {
        for (const dir of Object.keys(fx.shift)) fxBuffers.shift[dir] = await grab(fx.shift[dir].file);
      }
      for (const car of Object.keys(fx.start)) {
        if (car === vorrangAuto) continue; // schon oben geladen, siehe dort
        fxBuffers.start[car] = await grab(fx.start[car].file);
      }
      log('Effektsounds geladen (' + fxBuffers.crash.length + ' Crash-Varianten).', 'info');
    } catch (err) {
      log('Keine Effektsounds gefunden, synthetische Töne bleiben aktiv.', 'info');
      fxLadeP = null; // v1.7.116: ein spaeterer Aufruf darf es erneut versuchen
    }
  }

  // ---- Vorab aufgenommene Ansagen, fuer Browser ohne speechSynthesis ----------------
  //
  // BESTELLT: "die englischen und deutschen Ansagen zu Regen usw. aufnehmen und einen
  // Funk-Filter draufsetzen, sodass es auch klappt, wenn ein Browser es nicht
  // unterstuetzt." Aufgenommen im Sinn von tools/voice_synth.py: eine Windows-Stimme
  // (nicht der Nutzer), gerendert und band-begrenzt VOR dem Ausliefern - siehe die
  // Begruendung dort und den Kommentar ueber ansage() weiter unten. Fuenf Meldungen
  // ('damage', 'fuel', 'tyre', 'rainstart', 'rainstop'), keine mit 'lap': Rundenzeiten
  // tragen eine Zahl, die sich jede Runde aendert, eine feste Aufnahme kann sie nicht
  // sagen - das bleibt live speechSynthesis und faellt ohne sie einfach aus, wie bisher.
  const voiceBuffers = {};

  // v1.7.116: wie loadFxSamples, nur einmal je AudioContext laden.
  let voiceLadeP = null, voiceLadeCtx = null;
  function loadVoiceSamples() {
    if (!audioCtx) return Promise.resolve();
    if (voiceLadeP && voiceLadeCtx === audioCtx) return voiceLadeP;
    voiceLadeCtx = audioCtx;
    voiceLadeP = voiceSamplesLaden();
    return voiceLadeP;
  }
  async function voiceSamplesLaden() {
    if (!audioCtx) return;
    if (!tonKannOgg()) return;
    try {
      const res = await fetch('audio/voice.json', { cache: 'reload' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const manifest = await res.json();
      for (const key of Object.keys(manifest)) {
        voiceBuffers[key] = {};
        for (const spr of Object.keys(manifest[key])) {
          const r = await fetch('audio/' + manifest[key][spr]);
          if (!r.ok) throw new Error(manifest[key][spr]);
          voiceBuffers[key][spr] = await audioCtx.decodeAudioData(await r.arrayBuffer());
        }
      }
    } catch (err) {
      // Duldsam wie loadFxSamples(): ohne audio/voice.json bleibt der Funk-Ersatz einfach
      // aus, und Browser MIT speechSynthesis sind davon ohnehin nicht betroffen.
      log('Keine Ansage-Aufnahmen gefunden, Funk-Ersatz bleibt aus.', 'info');
      voiceLadeP = null; // v1.7.116
    }
  }

  // ---- RUNDENZEIT AUS CLIPS (v0.8.43) ----
  // BESTELLT: "kannst du die ganzen Zahlen von 1 bis 60 und 'Minute' selbst aufnehmen oder
  // gibt es dafuer nicht einen MIT lizenzierten Katalog". Die Android-WebView der App hat
  // kein speechSynthesis, dort blieb die Rundenzeit stumm. tools/voice_zahlen.py erzeugt mit
  // Piper (Stimmen Thorsten / LJ Speech) je Sprache 0-60 und vier Woerter; hier werden sie
  // lueckenlos im AudioContext aneinandergereiht. Geladen wird nur die gerade gewaehlte
  // Sprache, und erst wenn es kein speechSynthesis gibt - der Browser braucht sie nicht.
  const zahlenBuffers = { de: null, en: null };
  let zahlenManifest = null, zahlenLaden = {}, zahlenQuellen = [];
  async function zahlenClipsLaden(spr) {
    if (!audioCtx || zahlenBuffers[spr] || zahlenLaden[spr] || !tonKannOgg()) return;
    zahlenLaden[spr] = true;
    try {
      if (!zahlenManifest) {
        const res = await fetch('audio/zahlen.json');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        zahlenManifest = await res.json();
      }
      // Spanisch hat keine eigenen Aufnahmen: die englischen als Platzhalter.
      const sprQuelle = spr === 'es' ? 'en' : spr;
      const satz = {};
      for (const [k, datei] of Object.entries(zahlenManifest[sprQuelle] || {})) {
        const r = await fetch('audio/' + datei);
        if (!r.ok) throw new Error(datei);
        satz[k] = await audioCtx.decodeAudioData(await r.arrayBuffer());
      }
      zahlenBuffers[spr] = satz;
    } catch (err) {
      log('Rundenzeit-Aufnahmen nicht ladbar (' + err.message + '), die Rundenansage bleibt aus.', 'info');
    } finally {
      zahlenLaden[spr] = false;
    }
  }
  // Rundenzeit -> Clip-Schluessel, gleicher Wortlaut wie lapSpeechText(). Gerundet wird
  // EINMAL auf Zehntel, damit 59,96 s nicht "59 Komma 10" wird, sondern "eine Minute null Komma null".
  function lapClipFolge(ms, istBest) {
    const z = Math.max(0, Math.round(ms / 100));
    const m = Math.min(60, Math.floor(z / 600));
    const s = Math.floor((z % 600) / 10);
    const folge = [];
    if (m === 1) folge.push('minute');
    else if (m > 1) folge.push(String(m), 'minuten');
    folge.push(String(s), 'komma', String(z % 10));
    if (istBest) folge.push('bestzeit');
    return folge;
  }
  function lapClipsSpielen(ms, istBest) {
    if (!rennstandVorRundenzeit()) return false;
    const satz = zahlenBuffers[lang];
    if (!satz) { zahlenClipsLaden(lang); return false; }
    if (!audioCtx || !soundEnabled) return false;
    const folge = lapClipFolge(ms, istBest);
    if (folge.some((k) => !satz[k])) return false;
    // Abbrechen vor dem Sprechen, wie bei speechSynthesis in ansage().
    for (const q of zahlenQuellen) { try { q.stop(); } catch (e) {} }
    zahlenQuellen = [];
    let t0 = audioCtx.currentTime + 0.03;
    for (const k of folge) {
      const src = audioCtx.createBufferSource();
      src.buffer = satz[k];
      const g = audioCtx.createGain();
      g.gain.value = 1.0;
      src.connect(g).connect(tonZiel('ui'));
      src.onended = () => {
        const warAktiv = zahlenQuellen.includes(src);
        zahlenQuellen = zahlenQuellen.filter((q) => q !== src);
        if (warAktiv && !zahlenQuellen.length) lapAnsageBeendet();
      };
      src.start(t0);
      zahlenQuellen.push(src);
      t0 += satz[k].duration + (k === 'komma' ? 0.02 : 0.06);
    }
    announceCancels++;
    announceCalls++;
    return true;
  }

  // Die aufgenommene Ansage abspielen, wenn es sie gibt - sonst false, genau wie ein
  // gescheiterter ansage()-Aufruf. `key` ist meist gleich `art` (siehe ansage()), nur
  // 'rain' hat zwei Aufnahmen (an/aus) und braucht den spezifischeren Schluessel.
  function playAnsageClip(key) {
    const satz = voiceBuffers[key];
    // Spanisch hat keine eigene Aufnahme: die englische als Platzhalter.
    const puffer = satz && (satz[lang] || satz.en);
    if (!puffer) return false;
    return playFx(puffer, 1.0, 0, 0, 'ui');
  }

  // `seite` ist -1..1 und optional. Sie dient EINEM Zweck: einen Einmalklang dem Auto
  // zuzuordnen, das ihn erzeugt hat. Ohne Angabe bleibt er mittig, also genau wie bisher.
  function playFx(buffer, gainVal, seite, ab, art) {
    if (!buffer || !audioCtx || !soundEnabled) return false;
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const g = audioCtx.createGain();
    g.gain.value = gainVal === undefined ? 0.9 : gainVal;
    // Der Panner wird je Klang angelegt und mit ihm weggeworfen - bei einem Einmalklang ist
    // das richtig: er lebt ein paar Zehntelsekunden, und ein dauerhafter Knoten je Seite
    // waere Buchfuehrung fuer nichts. Beim MOTOR ist es umgekehrt, deshalb hat der einen
    // festen (siehe stimmeZweiAusgang).
    if (seite && audioCtx.createStereoPanner) {
      const pan = audioCtx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, seite));
      src.connect(g).connect(pan).connect(tonZiel(art || 'fx'));
    } else {
      src.connect(g).connect(tonZiel(art || 'fx'));   // v2.1.6: `art` = Weg durch den Klangraum (80i)
    }
    // `ab` (Sekunden, optional): erst ab dieser Stelle im Puffer spielen.
    src.start(0, ab > 0 && ab < buffer.duration ? ab : 0);
    return true;
  }

  // v1.1.39 GEMELDET: "Es kommt immer erst ein Piepen. Mach das weg." Jeder Anlassklang in
  // audio/fx.json beginnt mit 0,95 s Anlasser - bei den meisten Autos ein 1150-Hz-Surren aus
  // tools/engine_fx.py (bei Mustang und Blazer die echte Aufnahme, die genauso piepsig klingt).
  // Wir springen an die Stelle, an der der Motor anspringt (crank_end dort), statt alle
  // Dateien neu zu erzeugen.
  // v2.0.49: Beim Verbinden eines Autos wird kurz der EIGENE Motorklang genau dieses Autos
  // gespielt (live gerechnet ueber motorSynthVerbindenTon, sonst Schleifen-Aufheulen, sonst
  // fxBuffers.start ab START_FX_AB als Rueckfall).
  const START_FX_AB = 0.95;
  function verbindeMotorFuer(carOrMotor) {
    if (typeof carOrMotor === 'string' && carOrMotor) return carOrMotor;
    if (carOrMotor && typeof echtTonMotorFuerAuto === 'function') return echtTonMotorFuerAuto(carOrMotor);
    return ($('sound-profile') && $('sound-profile').value) || 'p992gt3r';
  }
  function playSampleVerbindenTon(motor) {
    if (!soundEnabled || !audioCtx || !motor) return false;
    const baender = powerBands(motor);
    if (!baender.length) return false;
    const info = sampleEngine.buffers[motor][baender[Math.min(1, baender.length - 1)]] || sampleEngine.buffers[motor][baender[0]];
    if (!info || !info.buffer) return false;
    const t0 = audioCtx.currentTime + 0.02, dauer = 1.15;
    const src = audioCtx.createBufferSource();
    src.buffer = info.buffer;
    src.loop = true;
    const b = sampleEngine.band[motor];
    const idleRpm = (b && b.idle) || 1200, limRpm = (b && b.limiter) || 8000;
    const scale = sampleEngine.rpmScale[motor] || 1;
    const rate = (r) => Math.max(0.5, Math.min(2.0, r * scale / Math.max(500, info.baseRpm || 2500)));
    src.playbackRate.setValueAtTime(rate(idleRpm), t0);
    src.playbackRate.linearRampToValueAtTime(rate(idleRpm + (limRpm - idleRpm) * 0.52), t0 + 0.24);
    src.playbackRate.linearRampToValueAtTime(rate(idleRpm + (limRpm - idleRpm) * 0.12), t0 + 0.82);
    src.playbackRate.linearRampToValueAtTime(rate(idleRpm), t0 + dauer);
    const g = audioCtx.createGain();
    const pegel = Math.max(0.2, Math.min(1, engineVolume || 0.7)) * 0.75;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(pegel, t0 + 0.06);
    g.gain.setValueAtTime(pegel, t0 + 0.72);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dauer);
    src.connect(g).connect(tonZiel('fx'));
    src.start(t0);
    src.stop(t0 + dauer + 0.05);
    return true;
  }
  function playStartFx(carOrMotor) {
    if (!soundEnabled) return false;
    if (!audioCtx) initEngineSound();
    if (audioCtx && audioCtx.state !== 'running') {
      try { tonWecken(true); } catch (e) { /* Autoplay-Sperre */ }
    }
    const motor = verbindeMotorFuer(carOrMotor);
    const fxFallback = () => playFx(fxBuffers.start[motor] || fxBuffers.start.p992gt3r, 0.85, 0, START_FX_AB);
    if (typeof motorSynthVerbindenTon === 'function' && motorSynthVerbindenTon(motor, () => {
      if (!playSampleVerbindenTon(motor)) fxFallback();
    })) return true;
    if (playSampleVerbindenTon(motor)) return true;
    return fxFallback();
  }

  // Fuel warning, built like a modern seatbelt reminder rather than like a falling chime.
  // The difference is not decoration: a seatbelt reminder is two SHORT pulses at a FIXED
  // pitch, and that is why it reads as a reminder instead of as an alarm or as a jingle. A
  // falling glide - what this was - reads as "something is winding down", which is wrong for
  // a level that will keep dropping until you do something.
  const FUEL_TONE_HZ = 660;       // squarely in the band a small speaker reproduces
  const FUEL_PULSE_S = 0.075;     // short. A long pulse turns into a note.
  const FUEL_GAP_S = 0.115;
  function fuelPulse(when, gainVal) {
    if (!audioCtx) return;
    const o1 = audioCtx.createOscillator();
    const o2 = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    const g2 = audioCtx.createGain();
    o1.type = 'sine';
    o2.type = 'sine';
    o1.frequency.value = FUEL_TONE_HZ;
    // A fifth above, quietly. One sine alone sounds like a test tone; the interval is what
    // makes it read as a fitted buzzer.
    o2.frequency.value = FUEL_TONE_HZ * 1.5;
    g2.gain.value = 0.3;
    // Soft edges on purpose. A rectangular gate on a sine clicks, and the click is the part
    // people find unpleasant - not the tone.
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gainVal, when + 0.008);
    g.gain.setValueAtTime(gainVal, when + FUEL_PULSE_S - 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + FUEL_PULSE_S);
    o1.connect(g);
    o2.connect(g2).connect(g);
    g.connect(tonZiel('ui'));
    o1.start(when); o2.start(when);
    o1.stop(when + FUEL_PULSE_S + 0.02);
    o2.stop(when + FUEL_PULSE_S + 0.02);
  }

  // One double pulse at 20 %, two at 10 %. The COUNT carries the urgency, so the driver does
  // not have to look away from the track to learn which mark went by.
  function playFuelWarning(count) {
    if (!audioCtx || !soundEnabled) return;
    let t = audioCtx.currentTime + 0.02;
    for (let i = 0; i < count; i++) {
      fuelPulse(t, 0.26);
      fuelPulse(t + FUEL_PULSE_S + FUEL_GAP_S, 0.26);
      t += 2 * (FUEL_PULSE_S + FUEL_GAP_S) + 0.16;   // a beat of silence between groups
    }
  }

  // Picking at random matters: a series of contacts with one identical sample reads as a
  // glitch rather than as several separate impacts.
  function playCrashFx() {
    if (!fxBuffers.crash.length) return false;
    const i = Math.floor(Math.random() * fxBuffers.crash.length);
    return playFx(fxBuffers.crash[i], 0.95);
  }

  // ---- ZWEI NOTEN FUER MEHRSPIELER: Beitritt und Abschied ------------------------------
  // BESTELLT: "subtle join and leave sound (like two notes, medium-high for join and
  // high-medium for leave) when another player is joining, for all players already part of a
  // multiplayer session." Aufwaerts (mittel -> hoch) fuer einen Neuzugang, abwaerts
  // (hoch -> mittel) fuer einen Abschied. Kurz und leise, damit es nicht nach Alarm klingt.
  const MP_JOIN_TONE = [587.33, 783.99];   // D5 -> G5
  const MP_LEAVE_TONE = [783.99, 587.33];  // G5 -> D5
  function spielerWechselTon(join) {
    if (!audioCtx || !soundEnabled) return;
    const t0 = audioCtx.currentTime + 0.02;
    const folge = join ? MP_JOIN_TONE : MP_LEAVE_TONE;
    const dauer = 0.09, pause = 0.05, laut = 0.13;
    folge.forEach((hz, i) => {
      const t = t0 + i * (dauer + pause);
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(laut, t + 0.008);
      g.gain.setValueAtTime(laut, t + dauer - 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
      o.connect(g).connect(tonZiel('ui'));
      o.start(t);
      o.stop(t + dauer + 0.02);
    });
  }

  // The brake squeal is a sustained loop faded by pressure, the way a real squeal swells
  // and dies rather than being retriggered.
  // Pneumatic paddle shift. Up and down are distinct samples because they really do
  // sound different — the downshift carries a longer air release. If the samples are
  // missing, a two-tone stands in rather than nothing happening at all.
  // ============================== RUNDENZEIT ANSAGEN ==============================
  //
  // Die erste Sprachausgabe im Projekt. Eingebaute Stimme des Browsers: kein Dienst, kein
  // Netz, nichts verlaesst das Geraet.
  //
  // WARUM EIN EIGENER FORMATIERER und nicht formatLapTime(). Das liefert "62.43s", und
  // vorgelesen ist das falsch - eine Stimme sagt daraus "zweiundsechzig Punkt vier drei
  // Sekunden", und ueber einer Minute ist eine Sekundenzahl ohnehin keine Rundenzeit mehr.
  // Also Minute und Rest getrennt, und eine Nachkommastelle statt zwei: die zweite hoert
  // im Fahren niemand, kostet aber eine halbe Sekunde Ansage.
  //
  // KUERZE IST HIER DIE EIGENTLICHE ANFORDERUNG. Die Ansage muss vor der naechsten Kurve
  // fertig sein, sonst redet sie in die Stelle hinein, an der man sie gebrauchen koennte.
  // Deshalb kein "deine Rundenzeit betraegt", kein Einheitenwort unter einer Minute - auf
  // einer Rennstrecke braucht eine Zeit keine Einheit - und rate 1,15.
  let announceOn = true;
  let announceCalls = 0, announceCancels = 0, announceFailLogged = false;
  let lapAnsageAktuell = null, lapAnsageRuheBis = 0;
  const LAP_ANSAGE_ABSTAND_MS = 300;

  function lapAnsageBeendet(u) {
    if (u && lapAnsageAktuell !== u) return;
    lapAnsageAktuell = null;
    lapAnsageRuheBis = performance.now() + LAP_ANSAGE_ABSTAND_MS;
  }
  function lapAnsageBeschaeftigt() {
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
    return !!(lapAnsageAktuell || zahlenQuellen.length
      || (synth && (synth.speaking || synth.pending)));
  }

  function lapSpeechText(ms, istBest) {
    const s = ms / 1000;
    const m = Math.floor(s / 60);
    const rest = s - m * 60;
    const de = lang === 'de';
    // Das Dezimalzeichen gehoert zur Sprache und nicht zur Zahl: eine deutsche Stimme
    // liest "58.3" als "achtundfuenfzig Punkt drei".
    const zahl = de ? rest.toFixed(1).replace('.', ',') : rest.toFixed(1);
    let text;
    if (m <= 0) {
      text = zahl;
    } else if (de) {
      text = m + (m === 1 ? ' Minute ' : ' Minuten ') + zahl;
    } else {
      text = m + (m === 1 ? ' minute ' : ' minutes ') + zahl;
    }
    if (istBest) text += de ? ', Bestzeit' : ', best lap';
    return text;
  }


  // ============================ ANSAGEN =============================================
  //
  // SECHS MELDUNGEN AN SECHS SCHALTERN, dazu ein Funkfilter. Sie teilen sich einen Kern:
  // eine Stimme, eine Abbruchregel, eine Fehlerzeile. Sechs eigene Sprechfunktionen waeren
  // sechs Orte, an denen der naechste Schalter vergessen wird.
  //
  // JEDE MELDUNG IST EINE FLANKE, kein Zustand. Ein Tank unter 10 % bleibt minutenlang
  // unter 10 %, und eine Ansage je Takt waere unbenutzbar. Gemeldet wird deshalb der
  // UEBERGANG, und die Sperre faellt erst, wenn der Wert wieder ueber die Hysterese
  // steigt - beim Tank also nach dem Tanken, beim Schaden nach der Reparatur.
  const ANSAGE_SCHWELLE = 0.10;   // 10 %, wie in der Aufgabe
  const ANSAGE_HYSTERESE = 0.18;  // erst darueber ist die Meldung wieder scharf
  // Akku: BESTELLT "Akku-Ansage < 25 %" - eine eigene Schwelle, nicht die 10 % oben.
  const AKKU_SCHWELLE = 0.25;
  const AKKU_HYSTERESE = 0.32;
  const ansageAn = { lap: true, damage: false, fuel: false, tyre: false, rain: false, pit: true, battery: false, status: true, meister: true, sektor: false, start: false,
                     batterycrit: true };
  const ansageLatch = { damage: false, fuel: false, tyre: false, rain: null, battery: false, batterycrit: false };
  // v1.6.60 (aus Gnen54s Fork, Zweig akku-kritisch) BESTELLT: "Bei Unterschreiten der 5 % Schwelle eine Ansage: Session
  // abbrechen, Box anfahren!" Eine ZWEITE Stufe unter der 25-%-Meldung, mit eigenem Schalter und ab Werk an: darunter
  // bleibt das Auto bald stehen. AUFLOESUNG: batteryPercent() hat nur 17 Stufen (rund 6 % je Stufe) - mit 5 % fiel die
  // Meldung erst bei 0 %, und "bei 0 % stehen die Fahrzeuge schon". Deshalb 6 %: die letzte Stufe, auf der das Auto
  // noch faehrt. Erst nach dem Laden (ueber 15 %) wieder scharf.
  const AKKU_KRITISCH = 0.06;
  const AKKU_KRITISCH_HYSTERESE = 0.15;
  // Je Auto ein Latch fuer die kritische Stufe (wie batteryLatchSet fuer 25 %).
  const batteryKritLatchSet = new Set();
  // Hinweis im Cockpit immer; dann die eigene Aufnahme ('batterycrit', sobald tools/voice_synth.py sie gerendert hat),
  // sonst die Live-Stimme, und ohne beides (App-WebView) wenigstens die Aufnahme "Akku fast leer".
  function akkuKritischMelden(name) {
    if (!ansageAn.batterycrit) return false;
    const de = lang === 'de';
    const satz = de ? 'Session abbrechen, Box anfahren!' : 'Abort session, box now!';
    const text = name ? name + ': ' + satz : satz;
    if (typeof showHudToast === 'function') showHudToast(text);
    if (ansage('batterycrit', text)) return true;
    return playAnsageClip('battery');
  }
  // JE Auto ein Latch fuer die Akku-Meldung: jedes Auto meldet unter 25 % einmal, erst nach
  // der Erholung wieder scharf. Ein gemeinsames Latch wuerde nur das ERSTE Auto melden.
  const batteryLatchSet = new Set();

  // HIER STAND DER FUNKFILTER als Live-Effekt auf der Browserstimme, und er ist auf Bitte
  // des Nutzers wieder heraus. Was er konnte: Knacken beim Aufschalten, ein Rauschteppich
  // darunter, Knacken beim Loslassen, eine Stimme, die schneller und flacher spricht. Was
  // er NICHT konnte, und was ihn am Ende halbherzig machte: die Stimme selbst
  // bandbegrenzen - speechSynthesis liefert keinen Audioknoten, es gibt also nichts, wo
  // ein Filter dazwischen koennte.
  //
  // DESHALB VORAB GERENDERT statt live gefiltert (tools/voice_synth.py): eine Datei ist
  // ein ganz normaler AudioBuffer, genau wie Motor- und Effektton, und der Funk-Filter
  // wirkt dort direkt auf die Stimme.
  //
  // BESTELLT (Korrektur): zuerst nur als Fallback fuer Browser ohne speechSynthesis
  // gedacht - "damit es auch klappt, wenn ein Browser es nicht unterstuetzt". Gemessen
  // hat fast jeder Browser speechSynthesis, also waere der Funk-Klang praktisch nie zu
  // hoeren gewesen. Die Aufnahme hat jetzt IMMER Vorrang vor der Live-Stimme, fuer die
  // fuenf Meldungen, die eine besitzen; live bleibt nur 'lap' (die Rundenzeit aendert
  // sich jede Runde, eine feste Aufnahme kann sie nicht sagen) und der seltene Fall, dass
  // die Aufnahme selbst fehlt (Datei nicht geladen, Sprache ohne Aufnahme).
  function ansage(art, text, klangSchluessel) {
    if (art === 'pit' && rennEreignisAn.pit) return false;
    // v1.3.39: "Ansagen in Warteschlange" (80a-ansagen.js). An = Schlange aus PR #11,
    // aus = der Weg von vorher, unten unveraendert als ansageSofort().
    if (!ansageWarteschlange) return ansageSofort(art, text, klangSchluessel);
    return ansagenEinreihen(art, text, klangSchluessel);
  }
  // Der Weg vor PR #11 (Stand 1.3.38): jede Meldung bricht die laufende ab, nichts wartet.
  // Einzige Ergaenzung: eine laufende Rennereignis-Meldung (die es vorher nicht gab) endet
  // genauso (ansagenAllesStill bzw. ansagenEreignisStill).
  function ansageSofort(art, text, klangSchluessel) {
    if (!ansageAn[art]) return false;
    // Waehrend einer Rennstand-/Ergebnisansage entfaellt diese Spielerzeit.
    if (art === 'lap' && !rennstandVorRundenzeit()) return false;
    if (art !== 'lap') ansagenAllesStill();
    else ansagenEreignisStill();
    if (art !== 'lap' && playAnsageClip(klangSchluessel || art)) return true;
    if (!('speechSynthesis' in window)) return false;
    try {
      // ABBRECHEN VOR DEM SPRECHEN. Zwei Meldungen kurz hintereinander duerfen sich nicht
      // stapeln - sonst laeuft die Stimme der Gegenwart nach und meldet den Tank, waehrend
      // man schon in der naechsten Runde ist.
      window.speechSynthesis.cancel();
      lapAnsageBeendet();
      announceCancels++;
      const u = new SpeechSynthesisUtterance(text);
      if (art === 'lap') lapAnsageAktuell = u;
      u.onend = () => { if (art === 'lap') lapAnsageBeendet(u); };
      u.lang = lang === 'de' ? 'de-DE' : 'en-US';
      // Funk spricht schneller und flacher. Beides ist an der Stimme einstellbar, und mehr
      // gibt die Schnittstelle nicht her.
      u.rate = 1.15;
      u.onerror = (ev) => {
        if (art === 'lap') lapAnsageBeendet(u);
        if (announceFailLogged) return;
        announceFailLogged = true;
        log('Ansage: keine Stimme verfuegbar (' + (ev && ev.error ? ev.error : '?')
            + '). Die Ansage bleibt aus, alles andere laeuft weiter.', 'info');
      };
      window.speechSynthesis.speak(u);
      announceCalls++;
      return true;
    } catch (e) {
      lapAnsageBeendet();
      if (!announceFailLogged) {
        announceFailLogged = true;
        log('Ansage nicht moeglich: ' + e.message, 'info');
      }
      return false;
    }
  }

  // ---- Die vier Zustandsmeldungen --------------------------------------------------
  //
  // EINE Stelle, die alle vier prueft, und sie haengt am Fahrtakt. Vier eigene Zeitgeber
  // waeren vier Orte fuer denselben Fehler - und der Fahrtakt hat die Werte ohnehin.
  //
  // Die Argumente kommen herein statt aus dem Zustand gelesen zu werden: so ist die
  // Funktion ohne laufendes Rennen pruefbar, und der Test muss nicht fuenf Variablen in
  // einer fremden Datei stellen.
  function ansagenPruefen(w) {
    rennEreignisSchadenErholen();
    const raus = [];
    const de = lang === 'de';
    // Schaden: der Balken zeigt GESUNDHEIT, gemeldet wird also, wenn nur noch 10 % steht.
    if (!rennEreignisAn.damage && w.health !== null && w.health !== undefined) {
      if (w.health <= ANSAGE_SCHWELLE && !ansageLatch.damage) {
        ansageLatch.damage = true;
        if (ansage('damage', de ? 'Achtung, Schaden kritisch' : 'Warning, damage critical')) {
          raus.push('damage');
        }
      } else if (w.health > ANSAGE_HYSTERESE) {
        ansageLatch.damage = false;
      }
    }
    if (w.fuel !== null && w.fuel !== undefined) {
      if (w.fuel <= ANSAGE_SCHWELLE && !ansageLatch.fuel) {
        ansageLatch.fuel = true;
        if (ansage('fuel', de ? 'Tank fast leer' : 'Fuel almost empty')) raus.push('fuel');
      } else if (w.fuel > ANSAGE_HYSTERESE) {
        ansageLatch.fuel = false;
      }
    }
    // Reifen: der SCHLECHTESTE zaehlt. Ein Auto mit drei guten und einem abgefahrenen
    // Reifen faehrt nicht drei Viertel gut, sondern schlecht.
    if (w.tyre !== null && w.tyre !== undefined) {
      if (w.tyre <= ANSAGE_SCHWELLE && !ansageLatch.tyre) {
        ansageLatch.tyre = true;
        if (ansage('tyre', de ? 'Reifen abgefahren' : 'Tyres worn out')) raus.push('tyre');
      } else if (w.tyre > ANSAGE_HYSTERESE) {
        ansageLatch.tyre = false;
      }
    }
    // Regen: eine FLANKE in beide Richtungen. null heisst "noch nie gesehen", und der
    // erste Blick darf nicht melden - sonst sagt die App beim Laden "es regnet nicht".
    if (w.rain !== null && w.rain !== undefined) {
      if (ansageLatch.rain === null) {
        ansageLatch.rain = !!w.rain;
      } else if (!!w.rain !== ansageLatch.rain) {
        ansageLatch.rain = !!w.rain;
        // ECHTE UMLAUTE, und das ist kein Stilbruch: in Kommentaren schreibt dieses
        // Projekt ASCII, aber dieser Satz wird VORGELESEN. Eine deutsche Stimme spricht
        // "hoert" nicht wie "hört".
        const t = w.rain ? (de ? 'Es regnet' : 'Rain has started')
                         : (de ? 'Der Regen hört auf' : 'The rain is stopping');
        // Zwei Aufnahmen fuer eine Meldung: 'rain' hat einen Text an und einen aus, der
        // Fallback braucht den spezifischeren Schluessel, um die richtige zu waehlen.
        if (ansage('rain', t, w.rain ? 'rainstart' : 'rainstop')) raus.push('rain');
      }
    }
    // Akku: unter 25 % einmal JE Auto melden, erst ueber der Hysterese wieder scharf.
    // `batteries` ist die Liste aller Autos mit Akku (BESTELLT "Akku-Ansage < 25 % mit
    // Autonummer"); ohne sie (Selbsttest/alter Aufrufer) der einzelne `battery`-Wert.
    const bts = w.batteries;
    if (Array.isArray(bts) && bts.length) {
      for (const b of bts) {
        // v1.6.60 KRITISCH (6 %) zuerst. Faellt der Akku in einem Schritt von ueber 25 % auf unter 6 %, wird nur die
        // kritische Meldung gesagt - die 25-%-Sperre wird dabei still mitgesetzt, sonst kaemen zwei Saetze uebereinander.
        if (b.value <= AKKU_KRITISCH && !batteryKritLatchSet.has(b.car)) {
          batteryKritLatchSet.add(b.car);
          batteryLatchSet.add(b.car);
          // Den Namen nur, wenn mehrere Autos einen Akku melden - allein ist klar, wer gemeint ist.
          if (akkuKritischMelden(bts.length > 1 ? (b.label || '') : '')) raus.push('batterycrit');
          continue;
        } else if (b.value > AKKU_KRITISCH_HYSTERESE) {
          batteryKritLatchSet.delete(b.car);
        }
        if (b.value <= AKKU_SCHWELLE && !batteryLatchSet.has(b.car)) {
          batteryLatchSet.add(b.car);
          // Ansage UND Blinken haengen an demselben Kaestchen: ausgeschaltet heisst keine
          // Meldung. Ohne Stimme (App-WebView) faellt ansage() auf die Aufnahme zurueck.
          if (ansageAn.battery) {
            const name = b.label || '';
            const text = de ? name + ': Akku fast leer' : name + ': battery low';
            // Die Aufnahme "Akku fast leer" kennt das Auto nicht. Mit Stimme wird der Name
            // mitgesagt; ohne (App-WebView) faellt die Meldung auf die Aufnahme zurueck.
            const ok = ('speechSynthesis' in window)
              ? ansage('battery', text, 'battery-named')
              : ansage('battery', text);
            if (ok) raus.push('battery');
            // Lichter des Autos zehn Mal blinken lassen. Das Fahrerauto ueber die
            // Lichtaufloesung (nur Lichter, kein Gas), andere Autos ueber blinkCar().
            if (typeof blinkCar === 'function') {
              if (typeof playerCar !== 'undefined' && b.car === playerCar
                  && typeof lichtBatterieBlink === 'function') lichtBatterieBlink();
              else if (typeof akkuBlinken === 'function') akkuBlinken(b.car);
              else blinkCar(b.car);
            }
          }
        } else if (b.value > AKKU_HYSTERESE) {
          batteryLatchSet.delete(b.car);
        }
      }
    } else if (w.battery !== null && w.battery !== undefined) {
      if (w.battery <= AKKU_KRITISCH && !ansageLatch.batterycrit) {
        ansageLatch.batterycrit = true;
        ansageLatch.battery = true;
        if (akkuKritischMelden('')) raus.push('batterycrit');
      } else if (w.battery > AKKU_KRITISCH_HYSTERESE) {
        ansageLatch.batterycrit = false;
      }
      if (w.battery <= AKKU_SCHWELLE && !ansageLatch.battery) {
        ansageLatch.battery = true;
        if (ansage('battery', de ? 'Akku fast leer' : 'Battery low')) raus.push('battery');
      } else if (w.battery > AKKU_HYSTERESE) {
        ansageLatch.battery = false;
      }
    }
    return raus;
  }

  function speakLap(ms, istBest) {
    if (!Number.isFinite(ms) || ms < 0) return;
    if (ansageWarteschlange) {
      ansagenEinreihen('lap', lapSpeechText(ms, istBest), null, ms, istBest);
      return;
    }
    // "Ansagen in Warteschlange" aus: der Weg vor PR #11.
    if (!ansageAn.lap || !rennstandVorRundenzeit()) return;
    // Ohne Sprachausgabe (App-WebView): die Zahlen-Clips.
    if (!('speechSynthesis' in window)) {
      if (ansageAn.lap) { ansagenEreignisStill(); lapClipsSpielen(ms, istBest); }
      return;
    }
    ansage('lap', lapSpeechText(ms, istBest));
  }

  // ---- L3-STATUSANSAGE (v1.3.119) ----------------------------------------------------
  //
  // BESTELLT: "L3 ansage" - ein Druck auf den linken Stick sagt den aktuellen Stand. Der
  // Inhalt ist in den Optionen waehlbar (Bestzeit als Vorgabe, Restzeit/-runden, Tank,
  // Schaden, Reifen). Eine Ansage ist ein Ereignis und keine Flanke: sie wird beim Druck
  // einmal gebaut und gesprochen, nicht im Takt geprueft.
  //
  // Die Inhalte lesen den Stand an DER STELLE, an der der Knopf gedrueckt wird: ein
  // Zwischenstand in der Runde ist ehrlicher als der letzte vollendete.
  function statusAn(id) {
    const el = document.getElementById(id);
    return !!(el && el.checked);
  }
  function statusBestZeit() {
    const zeiten = (typeof raceLapTimes !== 'undefined' && raceLapTimes.length)
      ? raceLapTimes.map((l) => l.ms)
      : ((typeof dashLapTimes !== 'undefined' && dashLapTimes) || []);
    const ms = zeiten.map((z) => (typeof z === 'number' ? z : (z && z.ms)))
      .filter((x) => Number.isFinite(x));
    return ms.length ? Math.min.apply(null, ms) : null;
  }
  function statusRest() {
    const de = lang === 'de';
    if (typeof raceState === 'undefined' || typeof raceMode === 'undefined') return null;
    if (raceState !== 'racing' && raceState !== 'finishing') return null;
    if (raceMode === 'laps') {
      const gefahren = (typeof raceLapTimes !== 'undefined' ? raceLapTimes.length : 0);
      const rest = Math.max(0, raceLimit + (typeof fruehstartZielPlus === 'function' ? fruehstartZielPlus(1) : 0) - gefahren);
      return de ? 'Noch ' + rest + ' Runden' : rest + ' laps to go';
    }
    // Zeitlimit gilt bei den timed-Modi und bei Training/Time Attack mit Limit > 0.
    const zeitlimit = (RACE_MODES[raceMode] && RACE_MODES[raceMode].timed)
      || (raceLimit > 0 && (raceMode === 'practice' || raceMode === 'bestzeit'));
    if (zeitlimit && raceStartedAt !== null) {
      const restMs = Math.max(0, raceLimit * 60000 - (rennZeitJetzt() - raceStartedAt));
      const s = Math.floor(restMs / 1000), m = Math.floor(s / 60), sec = s % 60;
      return de ? 'Noch ' + m + ' Minuten ' + sec + ' Sekunden'
                : m + ' minutes ' + sec + ' seconds to go';
    }
    return null;
  }
  // v1.8.13 BESTELLT: "Real driving: the left stick should announce status (exact choice in the advanced options
  // menu)." Neue Bausteine: Position, letzte Runde, Abstand vorn/hinten. Die Rangfolge kommt aus rennstandWerten()
  // (80c-rennstand.js), derselben Rechnung wie die Rennstandansage; der Abstand ist die gemessene Zeit zwischen
  // den Orten (ghostAbstandSek) und faellt auf die Rundenzeit-Differenz zurueck, wenn beide dieselbe Rundenzahl haben.
  function statusFeld() {
    if (typeof rennstandRohdaten !== 'function' || typeof rennstandWerten !== 'function') return null;
    if (typeof raceState === 'undefined' || (raceState !== 'racing' && raceState !== 'finishing')) return null;
    let cars;
    try { cars = rennstandRohdaten(); } catch (e) { return null; }
    const rows = rennstandWerten(cars);
    const ich = rows.findIndex((r) => r.role === 'player');
    if (ich < 0 || rows.length < 2) return null;
    return { rows, ich };
  }
  function statusAutoVon(row) {
    if (!row || typeof garage === 'undefined') return null;
    if (row.role === 'player') return (typeof playerCar !== 'undefined' && playerCar) || null;
    return garage.find((c) => String(c.device && c.device.id) === String(row.id)) || null;
  }
  // Sekunden, wie der Satz sie spricht: eine Nachkommastelle.
  function statusSekText(s, de) {
    const t = (Math.round(Math.abs(s) * 10) / 10).toFixed(1);
    return (de ? t.replace('.', ',') + ' Sekunden' : t + ' seconds');
  }
  // Zeitabstand von Zeile a (vorne) zu Zeile b (hinten) in Sekunden, oder null.
  function statusAbstand(a, b) {
    const ca = statusAutoVon(a), cb = statusAutoVon(b);
    if (ca && cb && typeof ghostAbstandSek === 'function' && typeof ghostOrtRate === 'function') {
      try {
        const oa = a.ort, ob = b.ort, ra = ghostOrtRate(ca), rb = ghostOrtRate(cb);
        if (Number.isFinite(oa) && Number.isFinite(ob) && ra > 0 && rb > 0) return Math.max(0, (oa - ob) / ((ra + rb) / 2));
      } catch (e) { /* Rueckfall unten */ }
    }
    if (a.rundenZurueck === b.rundenZurueck && Number.isFinite(a.msZurueck) && Number.isFinite(b.msZurueck)) {
      return Math.max(0, (b.msZurueck - a.msZurueck) / 1000);
    }
    return null;
  }
  function statusAnsageText() {
    const de = lang === 'de';
    const teile = [];
    const feld = (statusAn('setting-status-position') || statusAn('setting-status-vorn') || statusAn('setting-status-hinten'))
      ? statusFeld() : null;
    if (feld && statusAn('setting-status-position')) {
      teile.push(de ? 'Platz ' + (feld.ich + 1) + ' von ' + feld.rows.length
                    : 'Position ' + (feld.ich + 1) + ' of ' + feld.rows.length);
    }
    if (statusAn('setting-status-letzte')) {
      const l = (typeof raceLapTimes !== 'undefined' && raceLapTimes.length) ? raceLapTimes[raceLapTimes.length - 1] : null;
      if (l && Number.isFinite(l.ms)) teile.push(de ? 'Letzte Runde ' + formatLapTime(l.ms) : 'Last lap ' + formatLapTime(l.ms));
    }
    if (statusAn('setting-status-best')) {
      const best = statusBestZeit();
      if (best !== null) teile.push(de ? 'Bestzeit ' + formatLapTime(best)
                                       : 'Best lap ' + formatLapTime(best));
    }
    if (feld && statusAn('setting-status-vorn') && feld.ich > 0) {
      const s = statusAbstand(feld.rows[feld.ich - 1], feld.rows[feld.ich]);
      if (s !== null) teile.push(de ? 'Vorne ' + statusSekText(s, de) : 'Ahead ' + statusSekText(s, de));
    }
    if (feld && statusAn('setting-status-hinten') && feld.ich < feld.rows.length - 1) {
      const s = statusAbstand(feld.rows[feld.ich], feld.rows[feld.ich + 1]);
      if (s !== null) teile.push(de ? 'Hinten ' + statusSekText(s, de) : 'Behind ' + statusSekText(s, de));
    }
    if (statusAn('setting-status-rest')) {
      const rest = statusRest();
      if (rest) teile.push(rest);
    }
    if (statusAn('setting-status-tank') && typeof fuel === 'number') {
      teile.push(de ? 'Tank ' + fuelLiters(fuel) + ' Liter'
                    : 'Fuel ' + fuelLiters(fuel) + ' litres');
    }
    if (statusAn('setting-status-schaden') && typeof damage === 'number') {
      const p = Math.round(Math.max(0, Math.min(100, damage)));
      teile.push(de ? 'Schaden ' + p + ' Prozent' : 'Damage ' + p + ' percent');
    }
    if (statusAn('setting-status-reifen')) {
      const z = (typeof ansagenZustand === 'function') ? ansagenZustand() : null;
      const name = (typeof mischungName === 'function' && typeof tyres === 'string')
        ? mischungName(tyres) : '';
      const pct = (z && z.tyre !== null && z.tyre !== undefined)
        ? Math.round(z.tyre * 100) : null;
      let s = de ? 'Reifen' : 'Tyres';
      if (name) s += ' ' + name;
      if (pct !== null) s += (de ? ', ' : ', ') + pct + (de ? ' Prozent' : ' percent');
      teile.push(s);
    }
    // v1.3.129: ohne jeden Baustein blieb L3 stumm (kein Inhalt gewaehlt oder noch keine
    // Daten, etwa vor der ersten Rundenzeit). Damit der Druck immer eine Antwort gibt,
    // faellt er auf den Stand zurueck.
    if (!teile.length) {
      const rs = (typeof raceState !== 'undefined') ? raceState : null;
      if (rs === 'racing' || rs === 'finishing') teile.push(de ? 'Rennen läuft' : 'Race running');
      else if (rs === 'finished') teile.push(de ? 'Rennen beendet' : 'Race finished');
      else teile.push(de ? 'Keine Daten' : 'No data');
    }
    return teile.join('. ') + (teile.length ? '.' : '');
  }
  function statusAnsageAusloesen() {
    if (!ansageAn.status || !soundEnabled) return false;
    const text = statusAnsageText();
    if (!text) return false;
    return ansage('status', text);
  }

  // Die fuenf Schalter und der Funkfilter. Alle lesen ihren Anfangswert AUS DEM MARKUP -
  // dasselbe Muster wie bei setting-vibration, wo der fehlende Abgleich schon einmal einen
  // toten Schalter ergeben hat.
  const ANSAGE_KAESTCHEN = { 'setting-announce': 'lap', 'setting-announce-damage': 'damage',
                             'setting-announce-fuel': 'fuel', 'setting-announce-tyre': 'tyre',
                             'setting-announce-rain': 'rain', 'setting-announce-pit': 'pit',
                             'setting-announce-battery': 'battery',
                             'setting-announce-battery-crit': 'batterycrit',
                             'setting-announce-meister': 'meister',
                             'setting-announce-sektor': 'sektor',
                             'setting-announce-start': 'start',
                             'setting-status-announce': 'status' };
  Object.keys(ANSAGE_KAESTCHEN).forEach((id) => {
    const el = $(id);
    if (!el) return;
    const art = ANSAGE_KAESTCHEN[id];
    ansageAn[art] = el.checked;
    // announceOn bleibt der Spiegel des Rundenschalters: der Selbsttest und die
    // Zusammenfassung lesen ihn, und zwei Wahrheiten waeren eine zuviel.
    if (art === 'lap') announceOn = el.checked;
    el.addEventListener('change', (e) => {
      ansageAn[art] = e.target.checked;
      if (art === 'lap') announceOn = e.target.checked;
      // Wartende Meldungen entfallen beim Ausschalten (ihr erlaubt() fragt den Schalter).
      if (e.target.checked) return;
      // v1.3.39: Mit Warteschlange wird nur eine laufende Ansage DIESER Art sofort still,
      // laufende Saetze anderer Arten sprechen zu Ende.
      if (ansageWarteschlange) { ansagenArtStoppen(art); return; }
      // Ohne Warteschlange wie vor PR #11: beim Ausschalten sofort still sein und nicht
      // den Satz noch beenden.
      ansagenArtStoppen(art);
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel(); lapAnsageBeendet();
      }
      if (art === 'lap') {
        for (const q of zahlenQuellen) { try { q.stop(); } catch (e2) {} }
        zahlenQuellen = []; lapAnsageBeendet();
      }
    });
  });

  // `spieler` kommt aus der Physikinstanz (siehe schaltTon() in 40-physics.js). Er
  // entscheidet nur ueber die Stereoseite: ein Schaltvorgang, den man nicht ausgeloest hat,
  // soll von der anderen Seite kommen, sonst haelt man ihn fuer den eigenen.
  // v1.2.24 BESTELLT (Variante C aus drei Hoerproben): tiefer Schlag plus Auspuffknall statt des
  // hellen "Klack" (tools/shift_tief.py). Mit "Schaltklang: alt" die bisherigen Dateien.
  function schaltPuffer(direction) {
    const s = fxBuffers.shift, alt = typeof schaltKlangAlt !== 'undefined' && schaltKlangAlt;
    if (!alt && (direction >= 0 ? s.upTief : s.downTief)) return direction >= 0 ? s.upTief : s.downTief;
    return direction >= 0 ? s.up : s.down;
  }
  function playShiftSound(direction, spieler) {
    const buf = schaltPuffer(direction);
    const seite = (typeof zweiSpieler !== 'undefined' && zweiSpieler)
      ? (spieler >= 2 ? spielerPan(spieler) : -PAN_ZWEI) : 0;
    // v1.1.3: am Regler "Knaller & Schalten" (knallVolume) und mit dem Schaltschlag darunter.
    const kv = typeof knallVolume === 'number' ? knallVolume : 1;
    if (typeof xSchaltSchlag === 'function') xSchaltSchlag(direction, seite, kv);
    if (playFx(buf, 0.35 * kv, seite, 0, 'chassis')) return;   // quieter: the shift should be felt, not announced
    if (kv <= 0) return;
    const f = direction >= 0 ? 900 : 620;
    playTone(f, 0.05, 'square', 0.06);
    setTimeout(() => playTone(f * 0.6, 0.05, 'triangle', 0.05), 35);
  }

  function setBrakeSqueal(amount) {
    if (!fxBuffers.brake || !audioCtx || !soundEnabled) return;
    if (amount > 0.01 && !brakeNode) {
      brakeNode = audioCtx.createBufferSource();
      brakeNode.buffer = fxBuffers.brake;
      brakeNode.loop = true;
      brakeGain = audioCtx.createGain();
      brakeGain.gain.value = 0;
      brakeNode.connect(brakeGain).connect(tonZiel('reifen'));
      brakeNode.start();
    }
    if (!brakeGain) return;
    // Eigener Regler, nicht mehr engineVolume. Es hing am Motorregler, und damit war das
    // Quietschen nur zusammen mit dem Motor leiser zu bekommen - also gar nicht.
    // Vorgabe 0,6, also etwas leiser als die 1,0, die es faktisch vorher hatte.
    brakeGain.gain.setTargetAtTime(Math.min(0.25, amount * 0.25) * brakeVolume,
                                   audioCtx.currentTime, 0.06);
    if (amount <= 0.01 && brakeNode) {
      const node = brakeNode;
      brakeNode = null; brakeGain = null;
      setTimeout(() => { try { node.stop(); } catch (e) { /* already stopped */ } }, 400);
    }
  }

  // ---- Reifenquietschen am Grenzbereich ------------------------------------------------
  //
  // Nach dem Muster des Bremsenquietschens: eine gehaltene Schleife, deren Lautstaerke
  // eingeblendet wird - so wie ein echtes Quietschen anschwillt und abklingt, statt neu
  // angestossen zu werden.
  //
  // ZWEI UNTERSCHIEDE zum Bremsenquietschen, und beide sind Absicht:
  //
  // 1. Die TONHOEHE laeuft mit. Ein Reifen wird hoeher, wenn er sich der Grenze naehert.
  //    Umgesetzt ueber playbackRate und nicht als Sweep in der Datei: ein eingebackener
  //    Sweep wuerde gegen die Modulation arbeiten und die Naht der Schleife hoerbar machen.
  //
  // 2. Es setzt erst SPAET ein, bei 85 Prozent Ausnutzung. Ein Quietschen, das bei jeder
  //    Kurve mitlaeuft, ist ein Dauergeraeusch und keine Rueckmeldung - und die Aussage
  //    "du bist am Limit" ist nur etwas wert, wenn sie nicht immer gilt.
  let tyreNode = null, tyreGain = null;
  // DAS GESETZ, analytisch und gemessen deckungsgleich. latUse ist |Lenkung| mal
  // Tempoanteil mal corneringLoad, und corneringLoad ist 1,8 - gerade so gewaehlt, dass
  // Vollausschlag bei Hoechstgeschwindigkeit das Reibkreisbudget saettigt. Bei vollem
  // Ausschlag gilt damit
  //
  //     latUse = kmh / 295 * 1,8 = kmh * 0,0061
  //
  // und die Messung trifft das genau: 80 km/h 0,49 | 120 0,73 | ab 164 gesaettigt bei 1,0.
  //
  // DIE SCHWELLE STAND AUF 0,85. Das heisst 139 km/h bei vollem Ausschlag - klingt
  // erreichbar, ist es aber nicht: speedSteerReduction schneidet den Ausschlag mit dem Tempo,
  // sodass oben gar kein Vollausschlag mehr ankommt. Gemessen wurde 0,85 erst bei 265 km/h.
  // Deshalb hat es nie gequietscht.
  //
  // 0,6 heisst: ab etwa 98 km/h bei vollem Ausschlag, ab 197 km/h bei halbem, und bei einem
  // Viertel Ausschlag nie (dort ist das Maximum 0,45). Eine Haarnadel quietscht, eine lange
  // schnelle Kurve nicht. Ein Selbsttest haelt fest, dass die Schwelle ERREICHBAR bleibt -
  // das Fehlen genau dieser Pruefung war der eigentliche Fehler.
  const TYRE_SQUEAL_START = 0.6;
  const TYRE_SQUEAL_DECKEL = 0.225;   // v1.6.83: Lautstaerke-Deckel, vorher 0,45
  // v1.1.42 BESTELLT: "leichtes Rumbling beim Reifenquietschen". Dieselbe Menge wie der Ton, aber auch ohne
  // Ton (Vibrationsart 'quietschen', Kachel Vibration): leicht und im schwachen Motor, alle 250 ms erneuert.
  // v1.6.83 GEMELDET: "Im virtuellen Fahren quietschen die Reifen die ganze Zeit bei Pacejka und GT3 (und anderen evtl.
  // auch). Mach insgesamt die Quietschlautstaerke niedriger (auf 50% des aktuellen Levels), nimm das hohe Quietschen
  // raus, und mach, dass es nicht bei jedem Lenkvorgang quietscht." Gemessen (Bot, 90 s, Vulture V5.R): die
  // Reifenausnutzung der virtuellen Fahrt (Schraeglauf / Scheitel-Schraeglauf) liegt schon bei ruhigem Fahren oft ueber
  // 0,6 - jeder Lenkeinschlag gab ein kurzes Quietschen (GT3: 23 in 90 s). Jetzt in der virtuellen Fahrt:
  //   - Schwelle 0,95 bis voll bei 1,25 (erst am Scheitel der Reifenkurve, also wenn die Achse wirklich rutscht),
  //   - die Ausnutzung steigt mit 0,3 s Zeitkonstante (faellt schnell): ein kurzer Lenkstoss quietscht nicht, eine
  //     gehaltene Rutschphase schon. Ruhig gefahren: 0 Quietscher in 90 s; am Limit 2- bis 5-mal seltener.
  // Ueberall: Lautstaerke halbiert (Deckel 0,45 -> 0,225), Tonhoehe steigt nicht mehr mit (war bis +18 %), das
  // Bremsenquietschen (hoher Ton, 2,8 bis 5,6 kHz) ist in der virtuellen Fahrt aus.
  const TYRE_SQUEAL_VF = { start: 0.95, voll: 1.25, aufS: 0.3, abS: 0.08 };
  let tyreVfGlatt = 0, tyreVfAt = 0;
  function tyreVfNutzung(roh, jetzt) {
    const dt = tyreVfAt ? Math.max(0, Math.min(0.25, (jetzt - tyreVfAt) / 1000)) : 0;
    tyreVfAt = jetzt;
    const tau = roh > tyreVfGlatt ? TYRE_SQUEAL_VF.aufS : TYRE_SQUEAL_VF.abS;
    tyreVfGlatt += (roh - tyreVfGlatt) * (1 - Math.exp(-dt / tau));
    return tyreVfGlatt;
  }
  function tyreSquealMenge(nutzung, start, voll) {
    const s = start === undefined ? TYRE_SQUEAL_START : start, v = voll === undefined ? 1 : voll;
    return Math.max(0, Math.min(1, (Math.max(0, Math.min(1.5, nutzung)) - s) / (v - s)));
  }
  let quietschRuettelnAt = 0;
  function quietschRuetteln(nutzung, start, voll) {
    const menge = tyreSquealMenge(nutzung, start, voll);
    if (menge <= 0.05 || typeof padRumble !== 'function') return false;
    const jetzt = performance.now();
    if (jetzt - quietschRuettelnAt < 250) return false;
    quietschRuettelnAt = jetzt;
    return padRumble(0, 0.12 + 0.28 * menge, 280, 'quietschen', 1);
  }
  function setTyreSqueal(nutzung, start, voll) {
    quietschRuetteln(nutzung, start, voll);
    if (!fxBuffers.tyre || !audioCtx || !soundEnabled) return;
    // Unterhalb der Schwelle auf null abbilden, statt die Schwelle im Nenner zu vergessen:
    // sonst faengt es bei 0 an und ist bei 0,85 schon laut.
    const menge = tyreSquealMenge(nutzung, start, voll);
    if (menge > 0.01 && !tyreNode) {
      tyreNode = audioCtx.createBufferSource();
      tyreNode.buffer = fxBuffers.tyre;
      tyreNode.loop = true;
      tyreGain = audioCtx.createGain();
      tyreGain.gain.value = 0;
      tyreNode.connect(tyreGain).connect(tonZiel('reifen'));
      tyreNode.start();
    }
    if (!tyreGain) return;
    // LAUTER: Deckel 0,3 -> 0,45. BESTELLT: "nimm die aktuellen, aber mach sie noch etwas
    // hoerbarer; evtl. einfach Lautstaerke etwas hoeher". Gilt in allen Modi.
    // v1.6.83: halbiert (0,45 -> 0,225), BESTELLT "Quietschlautstaerke ... auf 50% des aktuellen Levels".
    tyreGain.gain.setTargetAtTime(Math.min(TYRE_SQUEAL_DECKEL, menge * TYRE_SQUEAL_DECKEL) * tyreVolume,
                                  audioCtx.currentTime, 0.05);
    // v1.6.83: keine mitlaufende Tonhoehe mehr (war 1,0 bis 1,18) - BESTELLT "nimm das hohe Quietschen raus".
    if (tyreNode) tyreNode.playbackRate.setTargetAtTime(1, audioCtx.currentTime, 0.08);
    if (menge <= 0.01 && tyreNode) {
      const node = tyreNode;
      tyreNode = null; tyreGain = null;
      setTimeout(() => { try { node.stop(); } catch (e) { /* schon gestoppt */ } }, 400);
    }
  }

  // ---- REIFENQUIETSCHEN JE REIFEN, LIBRECORSA (v1.8.13, WIP) ---------------------------------------------------
  // BESTELLT: "Reifenquietschen soll im LibreCorsa-Modus moeglich sein, die Tonhoehe an die Rutschgeschwindigkeit koppeln,
  // und zwar je Reifen." Vier Stimmen (VL, VR, HL, HR), jede aus gefiltertem Rauschen (zwei Bandpaesse, Grundton und
  // Oberton), ohne Sampledatei. Je Reifen aus dem Zweispurmodell (VF.dyn.rad[i], vfLcDynamik):
  //   - Lautstaerke aus dem Quietschmass sq (Schraeglauf in Einheiten von 5,5 Grad, mit Laengsschlupf in Einheiten von 0,12): unter LC_QUIETSCH.start still,
  //     bis LC_QUIETSCH.voll ansteigend und dann saettigend (quadratisch eingeblendet, damit der Einsatz weich ist);
  //   - Tonhoehe aus der Gleitgeschwindigkeit der Aufstandsflaeche gleit (m/s): schneller rutschen = hoeher, saettigend;
  //   - Pan links/rechts nach Radlage (vorn naeher an der Mitte), neben der Bahn auf Gras leiser (x0,25), auf dem
  //     Randstein etwas leiser (x0,8).
  // Der Regler "Reifen" (tyreVolume) und "Ton aus" gelten, Pause und Ende der Fahrt stoppen alle Stimmen (lcQuietschStopp).
  const LC_QUIETSCH = { start: 1.0, voll: 1.6, deckel: 0.2, fMin: 650, fMax: 2300, gleitMax: 12, grund: { bahn: 1, kerb: 0.8, gras: 0.25 } };
  const LC_QUIETSCH_PAN = [-0.45, 0.45, -0.65, 0.65];
  let lcStimmen = null, lcRauschen = null;
  function lcQuietschParam(w, grund) {
    const m = Math.max(0, Math.min(1, (((w.sq !== undefined ? w.sq : w.nutz) || 0) - LC_QUIETSCH.start) / (LC_QUIETSCH.voll - LC_QUIETSCH.start)));
    const gl = Math.max(0, Math.min(1, (w.gleit || 0) / LC_QUIETSCH.gleitMax));
    return {
      gain: m * m * (3 - 2 * m) * LC_QUIETSCH.deckel * (LC_QUIETSCH.grund[grund] === undefined ? 1 : LC_QUIETSCH.grund[grund]),
      freq: LC_QUIETSCH.fMin + (LC_QUIETSCH.fMax - LC_QUIETSCH.fMin) * Math.sqrt(gl),
    };
  }
  function lcRauschenBauen() {
    if (lcRauschen || !audioCtx) return lcRauschen;
    const n = Math.floor(audioCtx.sampleRate * 2), b = audioCtx.createBuffer(1, n, audioCtx.sampleRate), d = b.getChannelData(0);
    let l = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; l = 0.6 * l + w; d[i] = l * 0.5; }   // leicht tiefpassgefaerbt
    lcRauschen = b; return b;
  }
  function lcStimmeBauen(i) {
    const src = audioCtx.createBufferSource(); src.buffer = lcRauschenBauen(); src.loop = true; src.playbackRate.value = 0.9 + 0.07 * i;
    const bp1 = audioCtx.createBiquadFilter(); bp1.type = 'bandpass'; bp1.Q.value = 10; bp1.frequency.value = LC_QUIETSCH.fMin;
    const bp2 = audioCtx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.Q.value = 7; bp2.frequency.value = LC_QUIETSCH.fMin * 1.5;
    const g2 = audioCtx.createGain(); g2.gain.value = 0.5;
    const gain = audioCtx.createGain(); gain.gain.value = 0;
    src.connect(bp1); src.connect(bp2); bp2.connect(g2); bp1.connect(gain); g2.connect(gain);
    let ausgang = gain;
    if (audioCtx.createStereoPanner) { const pan = audioCtx.createStereoPanner(); pan.pan.value = LC_QUIETSCH_PAN[i]; gain.connect(pan); ausgang = pan; }
    ausgang.connect(tonZiel('reifen'));
    src.start(0, Math.random() * 1.5);
    return { src, bp1, bp2, gain, ausgang };
  }
  // rad: VF.dyn.rad; grund: 'bahn' | 'kerb' | 'gras'. Gibt die berechneten Stimmenwerte zurueck (auch ohne Ton, fuer Tests).
  function lcQuietschTick(rad, grund) {
    const werte = [];
    for (let i = 0; i < 4; i++) werte.push(rad && rad[i] ? lcQuietschParam(rad[i], grund) : { gain: 0, freq: LC_QUIETSCH.fMin });
    const lautst = typeof tyreVolume === 'number' ? tyreVolume / 0.35 : 1;
    const an = audioCtx && soundEnabled && lautst > 0 && werte.some((w) => w.gain > 0.002);
    if (!an && !lcStimmen) return werte;
    if (!audioCtx || !soundEnabled || lautst <= 0) { lcQuietschStopp(); return werte; }
    if (!lcStimmen) lcStimmen = [0, 1, 2, 3].map(lcStimmeBauen);
    const t = audioCtx.currentTime;
    let still = true;
    for (let i = 0; i < 4; i++) {
      const v = lcStimmen[i], w = werte[i];
      v.gain.gain.setTargetAtTime(w.gain * lautst, t, 0.04);
      v.bp1.frequency.setTargetAtTime(w.freq, t, 0.03);
      v.bp2.frequency.setTargetAtTime(w.freq * 1.5, t, 0.03);
      if (w.gain > 0.002) still = false;
    }
    // Alle still: die Stimmen nach einer Weile abbauen, statt vier Rauschquellen dauernd laufen zu lassen.
    if (still) { if (!lcStimmen.stillSeit) lcStimmen.stillSeit = performance.now(); else if (performance.now() - lcStimmen.stillSeit > 1500) lcQuietschStopp(); }
    else lcStimmen.stillSeit = 0;
    return werte;
  }
  function lcQuietschStopp() {
    const v = lcStimmen; lcStimmen = null;
    if (!v) return;
    for (const s of v) {
      try { s.gain.gain.cancelScheduledValues(0); s.gain.gain.value = 0; } catch (e) { /* egal */ }
      try { s.src.stop(); } catch (e) { /* schon gestoppt */ }
      try { s.ausgang.disconnect(); s.gain.disconnect(); s.src.disconnect(); } catch (e) { /* schon getrennt */ }
    }
  }

  // ---- NEBEN DER BAHN (v1.0.13) ---------------------------------------------------------
  // BESTELLT: Klaenge aus Speed Dreams. Solange das eigene Auto neben der Bahn faehrt (die
  // Schiene meldet 0xff), rollt es hoerbar ueber Gras und Schotter; lauter mit dem Tempo.
  // Lautstaerke mit dem Reifenregler, weil es dasselbe ist: Reifen auf Untergrund.
  let offroadNode = null, offroadGain = null;
  function setOffroad(menge) {
    if (!fxBuffers.offroad || !audioCtx || !soundEnabled) return;
    menge = bodenDa() ? 0 : Math.max(0, Math.min(1, menge || 0));   // v2.1.9: Gras und Kies kommen aus 80k, sobald sie geladen sind
    if (menge > 0.02 && !offroadNode) {
      offroadNode = audioCtx.createBufferSource();
      offroadNode.buffer = fxBuffers.offroad;
      offroadNode.loop = true;
      offroadGain = audioCtx.createGain();
      offroadGain.gain.value = 0;
      offroadNode.connect(offroadGain).connect(tonZiel('reifen'));
      offroadNode.start();
    }
    if (!offroadGain) return;
    offroadGain.gain.setTargetAtTime(menge * 0.9 * tyreVolume / 0.35, audioCtx.currentTime, 0.06);
    if (offroadNode) offroadNode.playbackRate.setTargetAtTime(0.8 + 0.4 * menge, audioCtx.currentTime, 0.1);
    if (menge <= 0.02 && offroadNode) {
      const node = offroadNode;
      offroadNode = null; offroadGain = null;
      setTimeout(() => { try { node.stop(); } catch (e) { /* schon gestoppt */ } }, 500);
    }
  }

  // v1.7.116: die drei Dauerschleifen (Bremse, Reifen, Offroad) sofort beenden, z. B. bei "Ton aus".
  function schleifenStoppen() {
    lcQuietschStopp();   // v1.8.13
    const knoten = [brakeNode, tyreNode, offroadNode];
    brakeNode = null; brakeGain = null;
    tyreNode = null; tyreGain = null;
    offroadNode = null; offroadGain = null;
    for (const n of knoten) {
      if (!n) continue;
      try { n.stop(); } catch (e) { /* schon gestoppt */ }
      try { n.disconnect(); } catch (e) { /* schon getrennt */ }
    }
  }

  // ---- RANDSTEIN-KLANG IM VIRTUELLEN FAHREN (v1.3.39, WIP) ------------------------------------
  // BESTELLT: "Verbessere den Randstein-Sound. Aktuell ist es ein hohes Klicken. Das ist ein Problem
  // wie mit den urspruenglichen Schaltgeraeuschen. Es soll dumpf sein, eher wie bei Assetto Corsa
  // Competizione klingen." Bisher (vfRattern, 60d-virtuell.js) alle ~83 ms ein 60-ms-Puffer weisses
  // Rauschen: Schwerpunkt um 12 kHz, also ein helles Klicken. Neu ein rhythmisches Rumpeln wie in ACC:
  //   Quelle  = Rauschen tiefpass 95 Hz (Grundrumpeln) + Rauschen bandpass 190 Hz (Karosserie)
  //             + Sinus 38 + 1,2 * Takt Hz (Grundton 48..86 Hz)
  //   Huelle  = ((1 + cos(2 pi Takt t)) / 2)^3 je Rippe, als PeriodicWave (DC 0,3125 im Gain)
  //   danach sanfter Waveshaper tanh(1,6 x), Tiefpass 700 Hz, Pegel 0,55 * menge * Reifenregler.
  //   Takt = Tempo / Rippenabstand (60d-virtuell.js, vfRandsteinTakt), 8..40 Schlaege/s.
  // Synthetisch statt einer Datei wie beim Schaltklang (tools/shift_tief.py): eine Aufnahme haette
  // EINEN Takt; per playbackRate nachgezogen wandert die ganze Klangfarbe mit (wie beim Reifenquietschen
  // die Schleifennaht), und eine Schleife wiederholt sich hoerbar. Hier laufen Takt und Klangfarbe
  // getrennt, und es kostet nichts im Bildtakt.
  // LATENZ: die Kette wird EINMAL je AudioContext angelegt (beim ersten Randstein) und laeuft weiter;
  // je Bild nur ein Vergleich, und hoechstens alle 100 ms (oder bei merklicher Aenderung) zwei bis
  // vier setTargetAtTime. Kein Knoten und kein Puffer je Kontakt. Ein- und Ausblenden mit 30-35 ms
  // Zeitkonstante, also kein Knacken. Ein "Totmann" (Ziel 0 nach 250 ms) blendet aus, falls keine
  // Aufrufe mehr kommen (Pause, Fahrt beendet). Ist die Kette 0,4 s still, wird sie vom Ausgang
  // getrennt (dann rechnet der Audio-Thread sie nicht mehr). Hoerproben: tools/randstein_proben.py
  // (dieselben Zahlen wie RS hier).
  // Schalter "Randstein-Klang: alt" (Optionen -> Ton) bringt das alte Rattern zurueck.
  let randsteinKlangAlt = false;
  if ($('setting-randstein-alt')) {
    const el = $('setting-randstein-alt');
    randsteinKlangAlt = el.checked;
    el.addEventListener('change', () => { randsteinKlangAlt = el.checked; });
  }
  const RS = { tiefHz: 95, tiefQdB: 0, tiefG: 6.0, koerperHz: 190, koerperQ: 2.0, koerperG: 3.5, tonG: 0.28,
               huelle: [0.3125, 0.46875, 0.1875, 0.03125], formK: 1.6, glattHz: 700, glattQdB: -3, pegel: 0.55 };
  function randsteinKlangBauen(ctx) {
    const sr = ctx.sampleRate, n = Math.max(1, Math.floor(sr));
    const buf = ctx.createBuffer(1, n, sr);           // 1 s Rauschen als Schleife, einmal
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const rausch = ctx.createBufferSource();
    rausch.buffer = buf; rausch.loop = true;
    const tief = ctx.createBiquadFilter();
    tief.type = 'lowpass'; tief.frequency.value = RS.tiefHz; tief.Q.value = RS.tiefQdB;
    const tiefG = ctx.createGain(); tiefG.gain.value = RS.tiefG;
    const koerper = ctx.createBiquadFilter();
    koerper.type = 'bandpass'; koerper.frequency.value = RS.koerperHz; koerper.Q.value = RS.koerperQ;
    const koerperG = ctx.createGain(); koerperG.gain.value = RS.koerperG;
    const ton = ctx.createOscillator();
    ton.type = 'sine'; ton.frequency.value = 48;
    const tonG = ctx.createGain(); tonG.gain.value = RS.tonG;
    // Huelle je Rippe: das Gain traegt den Gleichanteil, die LFO-Welle die Obertoene.
    const am = ctx.createGain(); am.gain.value = RS.huelle[0];
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 8;
    let lfoZiel = am.gain;
    try {
      const re = new Float32Array([0, RS.huelle[1], RS.huelle[2], RS.huelle[3]]);
      lfo.setPeriodicWave(ctx.createPeriodicWave(re, new Float32Array(4), { disableNormalization: true }));
    } catch (e) {
      lfo.type = 'sine'; am.gain.value = 0.5;       // ohne PeriodicWave: weiche Sinus-Huelle 0..1
      const tiefe = ctx.createGain(); tiefe.gain.value = 0.5;
      tiefe.connect(am.gain); lfoZiel = tiefe;
    }
    lfo.connect(lfoZiel);
    const form = ctx.createWaveShaper();
    const kurve = new Float32Array(257), th = Math.tanh(RS.formK);
    for (let i = 0; i < 257; i++) kurve[i] = Math.tanh(RS.formK * (i / 128 - 1)) / th;
    form.curve = kurve;
    const glatt = ctx.createBiquadFilter();
    glatt.type = 'lowpass'; glatt.frequency.value = RS.glattHz; glatt.Q.value = RS.glattQdB;
    const aus = ctx.createGain(); aus.gain.value = 0;
    rausch.connect(tief); tief.connect(tiefG); tiefG.connect(am);
    rausch.connect(koerper); koerper.connect(koerperG); koerperG.connect(am);
    ton.connect(tonG); tonG.connect(am);
    am.connect(form); form.connect(glatt); glatt.connect(aus);
    rausch.start(); ton.start(); lfo.start();
    return { ctx, aus, lfo, ton, verbunden: false, ziel: 0, takt: 8, gesetzt: -1, stillAb: 0, setzungen: 0 };
  }
  // menge 0..1 (0 = kein Randstein), takt in Schlaegen je Sekunde. Billig, wenn nichts zu tun ist.
  function randsteinKlangSetzen(g, menge, takt, jetzt) {
    menge = menge > 0 ? Math.min(1, menge) : 0;
    if (menge <= 0) {
      if (g.ziel > 0) {
        g.aus.gain.cancelScheduledValues(jetzt);
        g.aus.gain.setTargetAtTime(0, jetzt, 0.035);
        g.ziel = 0; g.stillAb = jetzt + 0.4; g.setzungen++;
      } else if (g.verbunden && jetzt > g.stillAb) {
        try { g.aus.disconnect(); } catch (e) { /* schon getrennt */ }
        g.verbunden = false;
      }
      return;
    }
    if (Math.abs(menge - g.ziel) < 0.03 && Math.abs(takt - g.takt) < g.takt * 0.04 && jetzt - g.gesetzt < 0.1) return;
    if (!g.verbunden) { g.aus.connect(g.ctx === audioCtx ? tonZiel('chassis') : g.ctx.destination); g.verbunden = true; }
    const vol = typeof tyreVolume === 'number' ? tyreVolume / 0.35 : 1;
    const p = g.aus.gain;
    p.cancelScheduledValues(jetzt);
    p.setTargetAtTime(menge * RS.pegel * vol, jetzt, 0.03);
    p.setTargetAtTime(0, jetzt + 0.25, 0.05);       // Totmann, vom naechsten Aufruf wieder aufgehoben
    if (Math.abs(takt - g.takt) > 0.01 || g.gesetzt < 0) {
      g.lfo.frequency.setTargetAtTime(takt, jetzt, 0.05);
      g.ton.frequency.setTargetAtTime(38 + 1.2 * takt, jetzt, 0.08);
    }
    g.ziel = menge; g.takt = takt; g.gesetzt = jetzt; g.setzungen++;
  }
  let rsKette = null;
  function randsteinKlang(menge, takt) {
    if (!audioCtx || kerbKlang(menge, takt)) return;   // v2.1.9: Schläge aus Aufnahmen (80k); die Kette hier ist der Ersatz, solange sie fehlen
    if (!soundEnabled) menge = 0;
    if (!rsKette || rsKette.ctx !== audioCtx) {
      if (!(menge > 0)) return;
      try { rsKette = randsteinKlangBauen(audioCtx); } catch (e) { return; }
    }
    randsteinKlangSetzen(rsKette, menge, takt, audioCtx.currentTime);
  }

  // ---- Ambience: a quiet bed plus scattered one-off events ----
  // One bed (trackside) loops continuously behind its own gain, and a single timer sprinkles pass-bys at random
  // intervals. A lone loop, however long, becomes recognisable within minutes; scattered distinct events do not.
  // Rain, thunder and wind live in 80k-boden-wetter.js since v2.1.9; only their LEVEL still passes through here.
  const ambience = { bed: null, passby: [], bedNode: null, bedGain: null, ready: false, rainOn: false, rainLevel: 0, busy: false };
  let ambienceVolume = 0.10;   // track bed and pass-bys: quiet, the engine leads
  let rainVolume = 0.25;
  // Eigene Lautstaerke fuer das Bremsenquietschen. Sie hing vorher an engineVolume.
  // 0,3 statt 0,6: halbiert. Der Startwert steht hier UND im Markup - zwei Orte fuer
  // eine Zahl, und beim Nachziehen muessen beide mit. Genau diese Klasse hat bei den
  // Voreinstellungen siebzehn Abweichungen ergeben.
  let brakeVolume = 0.2;      // v0.10.5: leiser (BESTELLT "Bremse noch etwas leiser")       // rain and thunder: own control, weather stays audible
  // Eigene Lautstaerke, aus demselben Grund wie beim Bremsenquietschen: an engineVolume
  // gehaengt liesse es sich nur zusammen mit dem Motor leiser stellen, also gar nicht.
  // Der Startwert steht hier UND im Markup - beim Nachziehen muessen beide mit.
  let tyreVolume = 0.35;
  let ambienceEnabled = true;   // on, but quiet enough to sit under the engine

  async function loadAmbience() {
    if (ambience.ready || !audioCtx || !tonKannOgg()) return;
    try {
      const res = await fetch('audio/ambience.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const m = await res.json();
      const grab = async (file) => {
        const r = await fetch('audio/' + file);
        if (!r.ok) throw new Error(file);
        return audioCtx.decodeAudioData(await r.arrayBuffer());
      };
      ambience.bed = await grab(m.bed.file);
      ambience.passby = await Promise.all((m.passby || []).map(p => grab(p.file)));
      ambience.ready = true;
      startAmbienceBeds();
      scheduleAmbienceEvent();
      log('Ambience geladen (' + ambience.passby.length + ' Vorbeifahrten).', 'info');
    } catch (err) {
      // Expected wherever audio/ is not deployed — stay silent, exactly like the engines.
      ambience.ready = false;
      log('Keine Ambience gefunden.', 'info');
    }
  }

  function loopBed(buffer, gainVal) {
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const g = audioCtx.createGain();
    g.gain.value = gainVal;
    src.connect(g).connect(tonZiel('umgebung'));
    src.start();
    return { src, g };
  }

  function stopAmbienceBeds() {
    // Muting is not enough — a looping source keeps running for as long as the page lives,
    // and a page can easily outlive the user's attention in a background tab. So tear the
    // nodes down; startAmbienceBeds() rebuilds them when the switch goes back on.
    if (ambience.bedNode) {
      try { ambience.bedNode.stop(); } catch (e) { /* already stopped */ }
      try { ambience.bedNode.disconnect(); } catch (e) { /* not connected */ }
      ambience.bedNode = null;
    }
    ambience.bedGain = null;
  }

  // v1.6.46: waehrend einer virtuellen Fahrt gilt deren eigener Schalter (vfAmbienceAn, Optionen > Virtuell).
  function ambienceAktiv() {
    try { if (typeof VF !== 'undefined' && VF.aktiv && typeof vfAmbienceAn === 'function') return vfAmbienceAn(); } catch (e) { /* weiter */ }
    return ambienceEnabled;
  }
  function startAmbienceBeds() {
    if (!ambience.ready || !ambienceAktiv() || ambience.bedNode) return;
    const a = loopBed(ambience.bed, 0);
    ambience.bedNode = a.src; ambience.bedGain = a.g;
    refreshAmbienceGains();
  }

  function refreshAmbienceGains() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    const live = soundEnabled && ambienceAktiv();
    const on = live ? ambienceVolume : 0;
    if (ambience.bedGain) ambience.bedGain.gain.setTargetAtTime(on * 0.7, t, 0.4);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAmbienceBeds();
    else {
      if (soundEnabled && audioCtx && audioCtx.state !== 'running') tonWecken(false);
      if (ambienceAktiv()) startAmbienceBeds();
    }
    refreshAmbienceGains();
  });

  // The visual side of the weather. Tied to the WEATHER, not to the volume: muting the
  // ambience must not also stop the rain from being visible, or a silent storm becomes an
  // invisible one.
  // v1.1.45: nur bei spuerbarer Aenderung schreiben (jede Aenderung von --rain-lvl am <html> rechnet die ganze Seite
  // neu - vorher alle 80 ms), und die Nass-Klasse mit Hysterese, damit sie an der Schwelle nicht flattert.
  let regenSichtbarWert = -1;
  function setRainVisuals(lvl) {
    const v = typeof lvl === 'number' ? lvl : (lvl ? 1 : 0);
    const nass = document.body.classList.contains('race-wet');
    if (!nass && v > 0.03) document.body.classList.add('race-wet');
    else if (nass && v < 0.01) document.body.classList.remove('race-wet');
    if (Math.abs(v - regenSichtbarWert) < 0.02 && !(v === 0 && regenSichtbarWert !== 0) && !(v === 1 && regenSichtbarWert !== 1)) return;
    regenSichtbarWert = v;
    // Die Staerke geht als CSS-Variable hinaus, und das Stylesheet entscheidet, was daraus
    // wird: erst wenige Tropfen, dann viele. Die Alternative waere, hier Tropfen zu zaehlen
    // und einzeln zu erzeugen - dann stuende die Gestaltung im Programm.
    document.documentElement.style.setProperty('--rain-lvl', v.toFixed(3));
  }

  // Lightning: two flashes, the second weaker, because real strikes usually double up.
  // Kept very short — 90 ms and 55 ms — so it registers without washing the dash out.
  function triggerLightning() {
    const dash = $('race-dash');
    if (!dash) return;
    if ($('setting-blitz') && !$('setting-blitz').checked) return;
    const flash = (ms) => {
      dash.classList.add('race-flash');
      setTimeout(() => dash.classList.remove('race-flash'), ms);
    };
    flash(90);
    setTimeout(() => flash(55), 190);
  }

  // STUFE statt Schalter. Vorher war rainOn ein Boolean und die Lautstaerke sprang auf
  // ihren Wert (mit 0,6 s Glaettung im Gain-Knoten); jetzt traegt sie die Staerke der
  // Wetterfront, und der Regen schwillt ueber fuenf Sekunden an.
  //
  // rainOn bleibt als Boolean daneben, weil refreshAmbienceGains() es liest und von
  // mehreren Stellen gerufen wird (Sichtbarkeitswechsel, Lautstaerkeregler). Es ist jetzt
  // "es regnet ueberhaupt", die Staerke steht in rainLevel.
  function setAmbienceRainLevel(lvl) {
    // v1.8.13: bei Schnee (virtuell) kein Regenrauschen, nur ein Hauch
    const v = Math.max(0, Math.min(1, lvl || 0)) * (typeof vfSchneeAktiv === 'function' && vfSchneeAktiv() ? 0.12 : 1);
    ambience.rainLevel = v;
    ambience.rainOn = v > 0.001;
    refreshAmbienceGains();
  }

  // HIER STAND EIN DURCHREICHER setAmbienceRain(on), und die Begruendung daneben war
  // falsch: "der alte Name stand an mehreren Stellen". Er stand an EINER, und die ist bei
  // der Umstellung auf setAmbienceRainLevel mitgezogen. Die Durchsicht auf nicht
  // verdrahtete Teile hat ihn als einzige Funktion ohne Aufruf von 480 gefunden.
  //
  // Eine Behauptung ueber den Code, die man nicht nachgesehen hat, ist schlechter als
  // keine: sie haelt genau die Sache am Leben, die sie rechtfertigt.

  function playAmbienceOneShot(buffer, gain) {
    if (!buffer || !audioCtx || !soundEnabled || !ambienceAktiv() || ambience.busy) return;   // v2.1.9: in der virtuellen Fahrt gilt deren Schalter
    ambience.busy = true;                      // never let an event overlap itself
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const g = audioCtx.createGain();
    g.gain.value = gain * ambienceVolume;
    const pan = audioCtx.createStereoPanner
      ? audioCtx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = Math.random() * 1.6 - 0.8;
      src.connect(g).connect(pan).connect(tonZiel('umgebung'));
    } else {
      src.connect(g).connect(tonZiel('umgebung'));
    }
    src.onended = () => { ambience.busy = false; };
    src.start();
  }

  function scheduleAmbienceEvent() {
    // Thunder every 20-30s while it rains (user's spec); otherwise a pass-by every 8-25s.
    // Timing follows the WEATHER, not the audio: the storm exists whether or not the
    // ambience is audible, so the interval must not depend on loaded buffers either.
    const storm = weather === 'rain' && !(typeof vfSchneeAktiv === 'function' && vfSchneeAktiv());   // v1.8.13: Schnee ohne Donner
    const wait = storm ? 20000 + Math.random() * 10000 : 8000 + Math.random() * 17000;
    setTimeout(() => {
      if (storm) {
        // Light before sound, the way it actually arrives: the flash fires now, the clap comes with the speed of
        // sound, after one to six seconds (v2.1.9, blitzDonner in 80k). The FLASH is outside the audio gate on
        // purpose: muting the ambience must not turn the lightning off as well, or a silent storm becomes an
        // invisible one.
        blitzDonner(false);
      } else if (ambience.ready && ambienceAktiv() && ambience.passby.length) {
        playAmbienceOneShot(ambience.passby[Math.floor(Math.random() * ambience.passby.length)],
                            0.35 + Math.random() * 0.45);
      }
      scheduleAmbienceEvent();
    }, wait);
  }

  function stopSampleEngine() {
    stopSampleEngineIn(sampleEngine);
    stopSampleEngineIn(stimmeZwei);
    for (let n = 3; n <= SPIELER_MAX; n++) stopSampleEngineIn(zusatzPlatz(n).stimme);
  }

  // ---- DIE ZWEITE MOTORSTIMME, fuer Auto 2 -------------------------------------------
  //
  // EIN ABLAGEORT DERSELBEN FORM, und die PUFFER WERDEN GETEILT: sie liegen in
  // sampleEngine.buffers und sind je MOTORMODELL, nicht je Auto - derselbe Satz Schleifen
  // zweimal zu laden waere die Verdopplung von 132 Dateien fuer nichts.
  //
  // Was die zweite Stimme NICHT hat, und beides steht im Hilfetext der Kachel:
  //
  //   keine Zusatzkette   Turbopfeifen, Knaller, Begrenzer-Takt und der lastabhaengige
  //                       Tiefpass haengen an EINEM Bus (xs, 15 Felder). Ein zweiter Bus
  //                       waere ein eigenes Vorhaben; die Stimme geht deshalb direkt auf
  //                       den Ausgang.
  //   keinen Doppler      dopplerFactor() haengt an der Runde des Fahrerautos.
  //
  // Was sie HAT, und das ist der Punkt: eine eigene STEREOSEITE. Zwei Motoren im selben
  // Drehzahlband aus einem Lautsprecher klingen wie ein verstimmter Motor, nicht wie zwei
  // Autos - das ist keine Programmier-, sondern eine Mischungsfrage, und die Trennung ist
  // ihre Antwort. Auto 1 sitzt links, Auto 2 rechts, und nur solange es zwei gibt.
  const stimmeZwei = { master: null, pan: null, nodes: null, over: null, car: null };
  const PAN_ZWEI = 0.55;          // nicht 1,0: ganz aussen klingt es abgeschnitten
  let panEins = null;

  // Der Ausgang von Auto 1. Ohne Zwei-Spieler-Modus geht er wie immer durch die
  // Zusatzkette und bleibt mittig; mit Modus kommt ein Panner dazwischen.
  function stimmeEinsAusgang() {
    const bus = xBus();
    if (typeof zweiSpieler === 'undefined' || !zweiSpieler) return bus;
    if (!audioCtx.createStereoPanner) return bus;
    if (!panEins) {
      panEins = audioCtx.createStereoPanner();
      panEins.connect(bus);
    }
    panEins.pan.value = -PAN_ZWEI;
    return panEins;
  }

  function stopSampleEngineIn(store) {
    if (!store.nodes) return;
    motorSynthStoppen(store);   // v2.0.9: live gerechnete Stimme (80g), sonst nichts
    for (const n of store.nodes) {
      try { n.src.stop(); } catch (e) { /* already stopped */ }
      // v0.9.64: auch die Band-Verstaerkung vom master LOESEN. Vorher blieben die gain-Knoten
      // mit dem master verbunden, und weil startSampleEngineIn() denselben master weiter
      // benutzt (nur der Ausgang wird neu verbunden), sammelten sich bei jedem Neustart
      // (Motorenwechsel, Ghost-Sound an/aus) die alten gains am master an - eine immer
      // laengere Kette, die im Hintergrund weiter rechnet. Der master ist bei einem
      // Rennstart ohnehin ein frisches Objekt (startGhost), aber ein Neustart DERSELBEN
      // Stimme haette sonst weiter gewachsen.
      try { n.gain.disconnect(); } catch (e) { /* war nicht verbunden */ }
    }
    if (store.over) {
      try { store.over.src.stop(); } catch (e) { /* already stopped */ }
      try { store.over.gain.disconnect(); } catch (e) { /* war nicht verbunden */ }
    }
    store.nodes = null;
    store.over = null;
    store.car = null;
    if (store.master) {
      // v0.9.64: den Ausgang LOESEN, sonst bleibt eine verwaiste Gain-Kette am Ziel haengen.
      // startGhost() ersetzt car.ghost.stimme bei jedem Rennstart durch ein frisches Objekt;
      // ohne disconnect blieben die alten master/pan-Knoten verbunden und sammelten sich
      // ueber viele Rennen im Audiographen an - die Ruckler nach langer Laufzeit.
      try { store.master.disconnect(); } catch (e) { /* war nicht verbunden */ }
      store.master.gain.setTargetAtTime(0, audioCtx.currentTime, 0.03);
    }
  }

  // `modell` ist der Motorname aus dem Menue (die Schluessel von loops.json), NICHT ein
  // Auto aus der Garage. Der Parameter hiess schon immer `car`; beim Verallgemeinern waere
  // genau das die Verwechslung, die man einbaut.
  // `fern` (v2.0.9): die Stimme eines Gegners - der live gerechnete Klang spart dort.
  function startSampleEngineIn(store, modell, ausgang, fern) {
    if (!sampleEngine.ready || !motorKlangDa(modell)) return false;
    stopSampleEngineIn(store);
    const live = MS.an && !!motorSynthSatz(modell);
    if (live && fern && !(motorSynthTafelDa(modell) && motorSynthPlatz())) return false;   // v2.0.12: Gegner spielen die Tafel ihres Motors
    if (!store.master) {
      store.master = audioCtx.createGain();
      store.master.gain.value = 0;
      store.master.connect(ausgang());
    } else {
      // Der Ausgang kann sich geaendert haben - der Panner von Auto 1 entsteht erst, wenn
      // es zwei Spieler gibt. Neu verbinden statt eine zweite Kette aufzubauen.
      try { store.master.disconnect(); } catch (e) { /* war nicht verbunden */ }
      store.master.connect(ausgang());
    }
    if (live) return motorSynthStarten(store, modell, !!fern);
    // ALLE Leistungsbaender starten zusammen, damit sie die ganze Sitzung phasengleich
    // bleiben - wieviele es sind, sagt der Motor selbst. Aufsteigend nach Basisdrehzahl,
    // weil sampleWeights genau das voraussetzt.
    const t0 = audioCtx.currentTime + 0.04;
    store.nodes = powerBands(modell).map(band => {
      const info = sampleEngine.buffers[modell][band];
      const src = audioCtx.createBufferSource();
      src.buffer = info.buffer;
      src.loop = true;
      const g = audioCtx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(store.master);
      src.start(t0);
      return { src, gain: g, baseRpm: info.baseRpm };
    });
    // The overrun voice runs in PARALLEL to the three power bands, not as a fourth rpm
    // anchor: it is a different operating state, not a different engine speed. One file per
    // engine is enough because it is pitched by rpm exactly like the others.
    const ov = sampleEngine.buffers[modell].over;
    if (ov) {
      const src = audioCtx.createBufferSource();
      src.buffer = ov.buffer;
      src.loop = true;
      const g = audioCtx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(store.master);
      src.start(t0);
      store.over = { src, gain: g, baseRpm: ov.baseRpm };
    }
    store.car = modell;
    return true;
  }

  function startSampleEngine(car) {
    if (!sampleEngine.ready || !motorKlangDa(car)) return false;
    // Die Motorkunde in den Zusatzzustand: der Takt liest sie jeden Frame und soll dafuer
    // nicht ins Manifest greifen.
    xs.crackle = sampleEngine.crackle[car];
    xs.turbo = !!sampleEngine.turbo[car];
    // DURCH DIE ZUSATZKETTE, nicht direkt zum Ausgang: dort sitzen der lastabhaengige
    // Tiefpass und die getaktete Verstaerkung des Begrenzers. Ist der Schalter aus, stehen
    // beide neutral - derselbe Weg, keine Wirkung.
    if (!startSampleEngineIn(sampleEngine, car, stimmeEinsAusgang)) return false;
    if (engineGain) engineGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05); // hush the oscillator
    // BESTELLT: "Spieler 1 und Spieler 2 sollen verschiedene Motorsounds haben duerfen."
    // stimmeZweiStarten() liest seither #sound-profile-2 (ein Klon von #sound-profile,
    // erzeugt in 50-drive.js) statt zwingend sampleEngine.car - Auto 2 DARF also
    // abweichen, faehrt aber ohne eigene Wahl weiter denselben Motor wie Auto 1, weil der
    // Klon mit derselben Vorgabe startet.
    if (typeof zweiSpieler !== 'undefined' && zweiSpieler) stimmeZweiStarten();
    return true;
  }

  function stimmeZweiAusgang() {
    if (!audioCtx.createStereoPanner) return motorAusgang();
    if (!stimmeZwei.pan) {
      stimmeZwei.pan = audioCtx.createStereoPanner();
      stimmeZwei.pan.connect(motorAusgang());
    }
    stimmeZwei.pan.pan.value = PAN_ZWEI;
    return stimmeZwei.pan;
  }

  function stimmeZweiStarten() {
    if (!audioCtx || !sampleEngine.car) return false;
    // #sound-profile-2, wenn vorhanden (siehe 50-drive.js), sonst Auto 1s Motor - so
    // faehrt Auto 2 ohne eigene Wahl weiter denselben Motor, statt stumm zu bleiben.
    const sel2 = typeof $ === 'function' ? $('sound-profile-2') : null;
    const modell = (sel2 && motorKlangDa(sel2.value)) ? sel2.value : sampleEngine.car;
    // v2.0.9: ist sein Motor noch nicht gerechnet, faehrt er so lange (einen Augenblick) den von Auto 1.
    if (sel2 && sel2.value !== modell) (MS.leicht ? motorKlangHolenFern(sel2.value) : motorKlangHolen(sel2.value)).then((da) => { if (da && (stimmeZwei.nodes || stimmeZwei.kern) && stimmeZwei.car === modell && sel2.value !== modell) stimmeZweiStarten(); });
    return startSampleEngineIn(stimmeZwei, modell, stimmeZweiAusgang);
  }

  function stimmeZweiStoppen() { if (audioCtx) stopSampleEngineIn(stimmeZwei); }

  // ---- WEITERE STIMMEN (v0.9.17), fuer Spieler 3 ------------------------------------
  //
  // Dieselbe Form wie die zweite Stimme, nur im Spielerplatz (z.stimme) und mit eigener
  // Stereoseite (spielerPan). Gestartet wird sie erst, wenn der Platz ein Auto faehrt - beim
  // ersten Takt seines Motortons (updateEngineSoundVon), nicht beim Einschalten des Modus.
  function stimmeAusgangVon(z) {
    if (!audioCtx.createStereoPanner) return motorAusgang();
    if (!z.stimme.pan) {
      z.stimme.pan = audioCtx.createStereoPanner();
      z.stimme.pan.connect(motorAusgang());
    }
    z.stimme.pan.pan.value = spielerPan(z.nr);
    return z.stimme.pan;
  }
  function stimmeStartenVon(z) {
    if (!audioCtx || !sampleEngine.car) return false;
    const sel = $('sound-profile-' + z.nr) || $('sound-profile-2');
    const modell = (sel && motorKlangDa(sel.value)) ? sel.value : sampleEngine.car;
    if (sel && sel.value !== modell) (MS.leicht ? motorKlangHolenFern(sel.value) : motorKlangHolen(sel.value)).then((da) => { if (da && (z.stimme.nodes || z.stimme.kern) && z.stimme.car === modell && sel.value !== modell) stimmeStartenVon(z); });
    return startSampleEngineIn(z.stimme, modell, () => stimmeAusgangVon(z));
  }
  function stimmeStoppenVon(z) { if (audioCtx) stopSampleEngineIn(z.stimme); }
  function updateEngineSoundVon(z) {
    if (!soundEnabled || !audioCtx) return;
    if (!z.stimme.nodes && !z.stimme.kern && !stimmeStartenVon(z)) return;
    const st = z.motor.state;
    const load = Math.max(0, Math.min(1, st.engineLoad || 0));
    const leise = load <= 0.01 && (st.virtualSpeed || 0) <= 0.01
                  && Math.abs(st.speedKmh || 0) < 0.05;
    updateSampleEngineIn(z.stimme, motorDrehzahl(st, z.stimme.car), load, leise, z.motor, 1);
    if (!z.knallMerk) z.knallMerk = {};
    if (physicsEnabled && !z.stimme.kern) fremdKnallTick(z.knallMerk, st, load, z.stimme.pan || tonZiel('fx'), 0.8);   // der live gerechnete Motor knallt selbst
  }

  // ---- GHOST-MOTORSOUND (v0.9.61, D8) ---------------------------------------------
  //
  // Die Ghosts hatten bisher keinen eigenen Motorsound - nur die Fahrerautos. Diese Stimme
  // gibt jedem Ghost einen eigenen Klang nach dem Muster von z.stimme: dieselben Schleifen
  // (geteilt, keine zweite Kopie von 132 Dateien), aber ein eigener Ausgang mit eigener
  // Stereoseite und 40 % leiser. So klingt ein Feld aus mehreren Motoren nicht wie ein
  // ver-stimmter Motor aus der Mitte.
  let ghostSound = false;   // Standard: aus (Optionen -> Ton)
  const GHOST_LEISE = 0.6;  // 40 % leiser als das Fahrerauto
  function ghostStimmePan(car) {
    // Stereoseite nach Garagenplatz: das Feld breitet sich ueber die Buehne aus statt aus
    // der Mitte zu klingen. Gezaehlt wird unter den GHOSTS, damit Leerplaetze (Spieler-
    // autos) keine Luecke reissen.
    if (typeof garage === 'undefined') return 0;
    const ghosts = garage.filter((c) => c.role === 'ghost');
    const n = ghosts.length;
    if (n <= 1) return 0;
    const i = ghosts.indexOf(car);
    return -0.8 + 1.6 * (i / (n - 1));
  }
  function ghostStimmeAusgang(car) {
    if (!audioCtx || !audioCtx.createStereoPanner) return motorAusgang();
    const st = car.ghost.stimme;
    if (!st.pan) {
      st.pan = audioCtx.createStereoPanner();
      st.pan.connect(motorAusgang());
    }
    st.pan.pan.value = ghostStimmePan(car);
    return st.pan;
  }
  // v1.0.22: der NPC-Motor - je Auto (Garage), sonst die Vorgabe in Optionen -> Ton, sonst
  // wie Spieler 1. Ein noch nicht geladenes Modell faellt bis zum Laden auf den Rueckfall.
  function ghostMotorWunsch(car) {
    if (car && car.ghostMotor) return car.ghostMotor;
    const el = $('ghost-motor');
    return el && el.value ? el.value : '';
  }
  function ghostStimmeStarten(car) {
    if (!ghostSound || !soundEnabled || !audioCtx || !car.ghost) return false;
    // v0.9.64: je Ghost abschaltbar (der Schalter in Optionen -> Ton bleibt der Hauptschalter).
    if (car.ghostSound === false) return false;
    // v0.9.64: nur ein laufender Ghost bekommt eine Stimme. Ein geparkter hat keinen Takt,
    // der sie aktualisiert - er startete sonst stille Sources, die im Hintergrund weiterrechnen.
    if (!car.ghost.running) return false;
    const modell = ghostStimmeModell(car);
    if (!modell) return false;
    return startSampleEngineIn(car.ghost.stimme, modell, () => ghostStimmeAusgang(car), true);
  }
  // v0.9.87: DAS MODELL HAENGT NICHT MEHR AM SPIELER-SAMPLE. GEMELDET: "Ghost-Sound geht
  // nicht." Die Stimme nahm sampleEngine.car - das ist null, solange das Fahrerauto ein
  // gerechnetes Profil faehrt oder sein Sample noch nicht spielt, und dann blieb jeder
  // Ghost stumm. Jetzt: das Fahrer-Sample, sonst das gewaehlte Profil, sonst das erste
  // vollstaendig geladene Modell. Geladen wird dafuer bei Bedarf.
  function ghostStimmeModell(car) {
    const geladen = motorKlangDa;
    const wunsch = ghostMotorWunsch(car);
    if (geladen(wunsch)) return wunsch;
    if (wunsch) motorKlangHolen(wunsch);
    if (geladen(sampleEngine.car)) return sampleEngine.car;
    const sel = $('sound-profile');
    if (sel && geladen(sel.value)) return sel.value;
    for (const k of motorKlangListe()) return k;
    if (!sampleEngine.ready && !sampleEngine.loading && typeof loadEngineSamples === 'function') loadEngineSamples();
    return null;
  }
  // v1.0.30 BESTELLT: "Wenn das Rennen beendet wird, stoppe auch die Ghost-Sounds." Alle
  // NPC-Stimmen aus, auch bei denen, die noch ihre Auslaufrunde fahren oder abstellen.
  function ghostStimmenRennende() {
    ghostStartHeulenStoppen();
    for (const c of garage) {
      if (!c.ghost || c.ghost.nurOrt) continue;
      c.ghost.stumm = true;
      ghostStimmeStoppen(c);
    }
  }
  function ghostStimmeStoppen(car) {
    if (!audioCtx || !car.ghost || !car.ghost.stimme) return;
    const st = car.ghost.stimme;
    stopSampleEngineIn(st);
    // v0.9.64: auch den Panner loesen, sonst bleibt er (verbunden mit dem Ziel) als Leiche
    // im Graphen, wenn startGhost() das stimme-Objekt beim naechsten Rennstart ersetzt.
    if (st.pan) { try { st.pan.disconnect(); } catch (e) { /* egal */ } st.pan = null; }
  }
  function updateGhostSound(car) {
    if (!ghostSound || !soundEnabled || !audioCtx || !car.ghost || !car.ghost.stimme) return;
    // v1.0.30: nach dem Rennende stumm (ghostStimmenRennende), bis startGhost einen neuen
    // Zustand anlegt.
    if (car.ghost.stumm) return;
    // v0.9.64: ein je Auto abgeschalteter Ghost soll auch still sein.
    if (car.ghostSound === false) { ghostStimmeStoppen(car); return; }
    const st = car.ghost.stimme;
    // Folgt dem Motor des Fahrerautos: hat der Fahrer umgestellt, startet die Ghost-Stimme
    // mit dem neuen Modell neu (st.car wird von ghostStimmeStarten gesetzt).
    // Neu starten nur, wenn sich das Modell wirklich aendert - nicht, weil das Fahrer-Sample
    // gerade fehlt (dann blieb die alte Stimme vorher stehen oder brach ab).
    const soll = ghostStimmeModell(car);
    if (!st.nodes || (soll && st.car !== soll)) { if (!ghostStimmeStarten(car)) return; }
    const eng = car.ghost.engine;
    if (!eng || !eng.state) return;
    const load = Math.max(0, Math.min(1, eng.state.engineLoad || 0));
    const leise = load <= 0.01 && (eng.state.virtualSpeed || 0) <= 0.01
                  && Math.abs(eng.state.speedKmh || 0) < 0.05;
    // v1.2.5 (WIP) BESTELLT: "NPC-Motorsound-Ueberarbeitungsvorschlag: aktuell nur niedrig und hoch, keine Gaenge, kein
    // Auspuffblubbern." Die Gaenge kommen aus dem Motormodell (frueheres Zurueckschalten, ghostMaxMotor in
    // 90-ghosts.js - Physik, nicht vom Tonschalter abhaengig). Hier: Knaller auch, wenn der NPC anbremst (sein Gas ist
    // ratenbegrenzt, ein Lastabfall von 0,15 je Takt kam nie vor), und die Knaller etwas lauter.
    const neu = !npcKlangAlt;
    updateSampleEngineIn(st, motorDrehzahl(eng.state, st.car), load, leise, eng, 1);
    if (st.kern) return;   // v2.0.9: Schaltknall, Blubbern und Knaller gehoeren zum live gerechneten Motor
    if (!st.knallMerk) st.knallMerk = {};
    const faktor = (neu ? 0.8 : 0.45) * GHOST_LEISE;
    fremdKnallTick(st.knallMerk, eng.state, load, st.pan || tonZiel('fx'), faktor);
    if (neu) {
      // Bremsflanke: der NPC geht vom Gas in die Bremse - ein Schub kurzer Knaller wie beim Lupfen.
      const bremse = car.ghost.lastBrake || 0;
      const vorher = st.bremsMerk || 0;
      st.bremsMerk = bremse;
      if (extrasOn && bremse > 0.25 && vorher <= 0.05 && (eng.state.rpmFrac || 0) > 0.35) {
        const ziel = st.pan || tonZiel('fx');
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) xKnallAn(ziel, 0.12 * knallVolume * faktor, Math.random() * 0.2);
      }
    }
  }
  // ---- v1.7.10 / v1.9.52: MOTORSTIMMEN DER VIRTUELLEN NPCs & GEGNER ------------------------------------------------
  // BESTELLT (v1.9.52): "Gegner sollen auch eigene sounds haben, die man hoert, wenn sie nah bei einem sind".
  // Jeder Gegner laedt gezielt seine eigene Motorschleife (VF_MOTOR_FEST) nach; solange sie noch dekodiert wird
  // (oder im reinen Synth-Modus), uebernimmt sofort ein leichter WebAudio-Ersatzmotor mit individueller Klangfarbe,
  // damit Gegner schon ab dem ersten Frame in der Startaufstellung und im Vorbeifahren klar hoerbar sind.
  function vfNpcStimmeModell(wunsch) {
    if (motorKlangDa(wunsch)) return wunsch;
    if (MS.an && motorSynthSatz(wunsch)) return null;   // v2.0.12: kommt gleich - nicht solange den Motor des Spielers leihen
    if (motorKlangDa(sampleEngine.car)) return sampleEngine.car;
    for (const k of motorKlangListe()) return k;
    return null;
  }
  function vfNpcSynthStopp(st) {
    if (!st || !st.synth) return;
    try { st.synth.o1.stop(); st.synth.o2.stop(); } catch (e) { /* egal */ }
    try { st.synth.o1.disconnect(); st.synth.o2.disconnect(); st.synth.flt.disconnect(); st.synth.g.disconnect(); } catch (e) { /* egal */ }
    st.synth = null;
  }
  function vfNpcTonFaktor(wunsch) {
    if (!wunsch) return 1.0;
    let h = 0;
    for (let i = 0; i < wunsch.length; i++) h = ((h * 31) + wunsch.charCodeAt(i)) | 0;
    return 0.84 + ((Math.abs(h) % 37) / 36) * 0.36;
  }
  // v2.1.6: `vorn` = Anteil nach vorn (1 = genau voraus, -1 = dahinter); im Innenraum und in VR kommt der Gegner damit aus seiner Richtung (80i).
  function vfNpcStimmeTick(npc, wunsch, nah, pan, dop, vorn) {
    if (!soundEnabled || !audioCtx || !npc || !npc.motor || !npc.motor.state) return;
    const st = npc.stimme || (npc.stimme = { master: null, pan: null, nodes: null, over: null, car: null, vol: null, synth: null });
    if (!st.vol) {
      st.vol = audioCtx.createGain(); st.vol.gain.value = 0; st.vol.connect(motorAusgang());
      st.pan = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;
      if (st.pan) st.pan.connect(st.vol);
    }
    if (wunsch && !motorKlangDa(wunsch)) vfNpcStimmeVorladen([wunsch]);
    const imRaum = klangraumGegner(st, pan || 0, vorn || 0);
    const t = audioCtx.currentTime;
    const nahG = Math.max(0, Math.min(1, nah || 0));
    const dopF = Math.max(0.74, Math.min(1.36, Number.isFinite(dop) ? dop : 1));
    const eng = npc.motor, load = Math.max(0, Math.min(1, eng.state.engineLoad || 0));
    const leerlauf = load <= 0.04 && Math.abs(eng.state.speedKmh || 0) < 1.0;
    const modell = vfNpcStimmeModell(wunsch);
    if (st.pan) st.pan.pan.setTargetAtTime(imRaum ? 0 : Math.max(-0.92, Math.min(0.92, pan || 0)), t, 0.06);
    // v2.0.9: kein Platz fuer noch eine live gerechnete Stimme (langsames Geraet) -> der leichte Ersatzmotor darunter.
    if (modell && ((st.nodes && st.car === modell) || startSampleEngineIn(st, modell, () => st.pan || st.vol, true))) {
      if (st.synth) vfNpcSynthStopp(st);
      // Entfernung ist nicht nur leiser: die Luft schluckt die Hoehen.
      if (st.kern && st.kern.fern) st.kern.fern.frequency.setTargetAtTime(1400 + 14600 * nahG, t, 0.08);
      // updateSampleEngineIn skaliert store.master bereits mit engineVolume - hier daher NICHT noch einmal quadrieren!
      const pegel = nahG * (leerlauf ? 0.52 : 0.92);
      st.vol.gain.setTargetAtTime(pegel, t, 0.06);
      const leise = nahG <= 0.004;
      updateSampleEngineIn(st, motorDrehzahl(eng.state, st.car), load, leise, eng, dopF);
      return;
    }
    // v2.0.12: live gerechnet ist der eigene Motor des Gegners in einem Augenblick da; bis dahin lieber still als ein Summton.
    const kommt = MS.an && !st.synth ? wunsch || modell : null;
    if (kommt && motorSynthSatz(kommt) && !(MS.antwort[kommt] && MS.antwort[kommt].tafel)) return;
    // Sofortiger leichter WebAudio-Ersatzmotor, bis das eigene Sample-Paket geladen ist (oder ohne audio/).
    const ziel = st.pan || st.vol;
    if (!st.synth) {
      const o1 = audioCtx.createOscillator(), o2 = audioCtx.createOscillator();
      const flt = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
      o1.type = 'sawtooth'; o2.type = 'triangle';
      flt.type = 'lowpass'; flt.Q.value = 2.2;
      g.gain.value = 0;
      o1.connect(flt); o2.connect(flt); flt.connect(g); g.connect(ziel);
      o1.start(); o2.start();
      st.synth = { o1, o2, flt, g, klang: vfNpcTonFaktor(wunsch) };
    }
    const rpm = Math.max(900, Math.min(11000, eng.state.rpm || 1400));
    const f0 = (rpm / 60) * 1.65 * st.synth.klang * dopF;
    st.synth.o1.frequency.setTargetAtTime(f0, t, 0.05);
    st.synth.o2.frequency.setTargetAtTime(f0 * 0.502, t, 0.05);
    st.synth.flt.frequency.setTargetAtTime(Math.min(2600, 260 + f0 * (2.4 + 2.2 * load)), t, 0.06);
    const ev = typeof engineVolume === 'number' ? engineVolume : 1;
    st.synth.g.gain.setTargetAtTime(0.16 * (0.45 + 0.55 * load) * ev, t, 0.06);
    st.vol.gain.setTargetAtTime(nahG * (leerlauf ? 0.55 : 0.95), t, 0.06);
  }
  function vfNpcStimmeStopp(npc) {
    const st = npc && npc.stimme;
    if (!st) return;
    vfNpcSynthStopp(st);
    if (audioCtx) {
      stopSampleEngineIn(st);
      if (st.pan) { try { st.pan.disconnect(); } catch (e) { /* egal */ } }
      if (st.vol) { try { st.vol.disconnect(); } catch (e) { /* egal */ } }
      if (st.ort) { try { st.ort.disconnect(); } catch (e) { /* egal */ } }
    }
    npc.stimme = null;
  }
  // v1.7.10 BESTELLT: "bei Beruehrungen bitte noch Crash-Sounds einbauen". Lautstaerke nach Aufprallstaerke (m/s).
  // v2.1.6: `o` sagt, was wo getroffen hat (crashKlang, 80j). v2.1.17: Rueckfall auf playCrashSound(), wenn keine Ogg-Puffer da sind (z. B. iPad/Safari).
  function playCrashFxStaerke(ms, o) {
    if (!soundEnabled || !audioCtx) return false;
    if (crashKlang(ms, o)) return true;
    if (!fxBuffers.crash.length) {
      playCrashSound(Math.max(0.2, Math.min(0.95, 0.25 + (ms || 0) * 0.07)));
      return true;
    }
    const i = Math.floor(Math.random() * fxBuffers.crash.length);
    return playFx(fxBuffers.crash[i], Math.max(0.2, Math.min(0.95, 0.25 + (ms || 0) * 0.07)));
  }
  let npcKlangAlt = false;
  if ($('setting-npc-klang-alt')) {
    const el = $('setting-npc-klang-alt');
    npcKlangAlt = el.checked;
    el.addEventListener('change', () => { npcKlangAlt = el.checked; });
  }
  // Die Liste des NPC-Motors: dieselben Gruppen wie #sound-profile, nur Motoren mit Schleifen.
  function ghostMotorListeFuellen() {
    const el = $('ghost-motor'), quelle = $('sound-profile');
    if (!el || !quelle || el.options.length > 1) return;
    const merk = el.getAttribute('data-wert') || '';
    for (const kind of quelle.children) {
      if (kind.tagName === 'OPTGROUP') {
        const g = document.createElement('optgroup');
        g.label = kind.label;
        for (const o of kind.children) if (SAMPLE_CARS.indexOf(o.value) >= 0) g.appendChild(o.cloneNode(true));
        if (g.children.length) el.appendChild(g);
      } else if (kind.tagName === 'OPTION' && SAMPLE_CARS.indexOf(kind.value) >= 0) {
        el.appendChild(kind.cloneNode(true));
      }
    }
    [...el.querySelectorAll('option')].forEach((o) => { o.selected = false; o.removeAttribute('selected'); });
    el.value = merk;
  }
  ghostMotorListeFuellen();
  // Die NPC-Motoren, die die Garage durchblaettert: "" (wie Spieler 1) und jeder Motor der Liste.
  function ghostMotorWerte() {
    const el = $('ghost-motor');
    return el ? [...el.options].map((o) => ({ v: o.value, name: o.value ? motorNamen(o) : t('Wie Spieler 1') })) : [{ v: '', name: '' }];
  }
  if ($('ghost-motor')) $('ghost-motor').addEventListener('change', () => {
    if (typeof garage === 'undefined') return;
    for (const c of garage) if (c.role === 'ghost' && c.ghost && c.ghost.stimme && c.ghost.stimme.nodes && !c.ghostMotor) ghostStimmeStoppen(c);
  });
  // Der Schalter in Optionen -> Ton. Anschalten startet jede laufende Ghost-Stimme,
  // Abschalten haelt sie an.
  $('ghost-sound').addEventListener('change', (e) => {
    ghostSound = e.target.checked;
    if (typeof garage === 'undefined') return;
    for (const c of garage) {
      if (c.role !== 'ghost' || !c.ghost) continue;
      // v0.9.64: nur laufende Ghosts besorgen sich eine Stimme. Ein geparkter Ghost hat
      // keine Stimme, die jemand aktualisiert (updateGhostSound haengt am Sendetakt) - er
      // wuerde sonst stille Buffer-Sources starten, die im Hintergrund weiterrechnen.
      if (ghostSound && c.ghost.running) ghostStimmeStarten(c);
      else ghostStimmeStoppen(c);
    }
  });

  // ---- v2.0.45: MOTORHEULEN BEIM START (SPIELER + NPCs, ECHT & VIRTUELL) --------------------------------------------
  // BESTELLT: "Erlaube motorheulen beim start auch von npcs".
  // An der roten Startampel bleiben alle Autos sicher auf ihrem Startplatz (speedKmh = 0, motorPWM = 0),
  // aber Spieler und NPCs duerfen die Motoren im Stand frei hochdrehen: Spieler ueber das Gaspedal,
  // NPCs ueber gestaffelte, natuerliche Gasstoesse (Lichter 1-3) und Launch-Drehzahl-Halten (Lichter 4-5).
  let startHeulenAn = true;
  if ($('setting-start-heulen')) {
    const elH = $('setting-start-heulen');
    startHeulenAn = elH.checked;
    elH.addEventListener('change', () => {
      startHeulenAn = elH.checked;
      if (!startHeulenAn) ghostStartHeulenStoppen();
    });
  }
  function startHeulPlanNeu(idx) {
    const k = Math.max(0, idx | 0);
    const r = () => Math.random();
    const b1t = 0.28 + (k % 5) * 0.27 + r() * 0.34;
    const b1d = 0.24 + r() * 0.18;
    const b1g = 0.62 + r() * 0.26;
    const b2t = b1t + b1d + 0.68 + r() * 0.72;
    const b2d = 0.22 + r() * 0.17;
    const b2g = 0.58 + r() * 0.26;
    const doppel = r() < 0.40;
    return {
      b1t, b1d, b1g,
      b2t, b2d, b2g,
      b3t: doppel ? (b2t + b2d + 0.16) : 99,
      b3d: 0.16 + r() * 0.10,
      b3g: 0.66 + r() * 0.22,
      holdAb: 3.15 + (k % 4) * 0.18 + r() * 0.42,
      holdGas: 0.58 + r() * 0.22,
      f1: 3.4 + r() * 2.8, p1: r() * Math.PI * 2,
      f2: 7.2 + r() * 4.4, p2: r() * Math.PI * 2,
    };
  }
  function startHeulNpcGas(plan, tSek, stufe) {
    if (!plan || !Number.isFinite(tSek) || tSek < 0) return 0;
    const s = Number(stufe) || 0;
    let g = 0;
    const blip = (t0, dur, amp) => {
      if (tSek < t0 || tSek > t0 + dur) return 0;
      const u = (tSek - t0) / Math.max(0.05, dur);
      return amp * Math.sin(u * Math.PI);
    };
    g = Math.max(g, blip(plan.b1t, plan.b1d, plan.b1g));
    g = Math.max(g, blip(plan.b2t, plan.b2d, plan.b2g));
    g = Math.max(g, blip(plan.b3t, plan.b3d, plan.b3g));
    if (s >= 4 || tSek >= plan.holdAb) {
      const ramp = Math.min(1, Math.max(0, (tSek - Math.min(plan.holdAb, 3.35)) / 0.45));
      const mod = 0.045 * Math.sin(tSek * plan.f1 + plan.p1) + 0.025 * Math.sin(tSek * plan.f2 + plan.p2);
      const hold = Math.max(0.42, Math.min(0.92, plan.holdGas + mod)) * Math.max(0.55, ramp);
      g = Math.max(g, hold);
    }
    return Math.max(0, Math.min(1, g));
  }
  function startHeulenAnwenden(eng, gasEingabe, dt) {
    if (!eng || !eng.state) return;
    const st = eng.state;
    const dtS = Math.max(0.004, Math.min(0.12, Number(dt) || 0.045));
    const gas = Math.max(0, Math.min(1, Number(gasEingabe) || 0));
    const cur = Number.isFinite(st.startHeulRpm) ? st.startHeulRpm : 0;
    const tau = gas > cur ? 0.13 : 0.28;
    const a = 1 - Math.exp(-dtS / tau);
    let next = cur + (gas - cur) * a;
    if (next < 0.002 && gas < 0.02) next = 0;
    next = Math.max(0, Math.min(1, next));
    // Sanftes Begrenzer-Stottern bei Vollgas im Stand, wie an einem echten Drehzahlbegrenzer
    const onLim = next > 0.955 && gas > 0.88;
    const eff = onLim ? (0.945 + 0.045 * (0.5 + 0.5 * Math.sin(performance.now() * 0.15))) : next;
    st.startHeulRpm = next;
    st.speedKmh = 0;
    st.virtualSpeed = 0;
    st.rpmFrac = eff;
    st.rpm = IDLE_RPM + eff * (REDLINE_RPM - IDLE_RPM);
    if (st.anzRpmFrac !== undefined) st.anzRpmFrac = eff;
    st.engineLoad = gas > 0.03 ? Math.max(0.22, gas) : 0;
    st.onLimiter = onLim;
    st.isShifting = false;
  }
  function startHeulenAus(eng) {
    if (!eng || !eng.state) return;
    eng.state.startHeulRpm = 0;
  }
  let ghostStartHeulTimer = null, ghostStartHeulListe = [], ghostStartHeulAb = 0, ghostStartHeulStufeWert = 0;
  function ghostStartHeulenStufe(stufe) {
    ghostStartHeulStufeWert = Math.max(0, Math.min(5, Number(stufe) || 0));
  }
  function ghostStartHeulenStoppen() {
    if (ghostStartHeulTimer) { clearInterval(ghostStartHeulTimer); ghostStartHeulTimer = null; }
    for (const e of ghostStartHeulListe) {
      if (audioCtx && e && e.stimme) {
        stopSampleEngineIn(e.stimme);
        if (e.stimme.pan) { try { e.stimme.pan.disconnect(); } catch (err) { /* egal */ } e.stimme.pan = null; }
      }
    }
    ghostStartHeulListe = [];
    ghostStartHeulAb = 0;
    ghostStartHeulStufeWert = 0;
  }
  function ghostStartHeulenStarten() {
    ghostStartHeulenStoppen();
    if (!startHeulenAn || !soundEnabled || !audioCtx || typeof garage === 'undefined') return 0;
    const ghosts = garage.filter((c) => c && c.role === 'ghost' && c.ghostSound !== false).slice(0, 3);
    if (!ghosts.length) return 0;
    ghostStartHeulAb = performance.now();
    ghostStartHeulStufeWert = 1;
    ghostStartHeulListe = ghosts.map((car, i) => ({
      car,
      plan: startHeulPlanNeu(i),
      engine: {
        state: {
          rpm: IDLE_RPM, rpmFrac: 0, engineLoad: 0, speedKmh: 0, virtualSpeed: 0,
          onLimiter: false, isShifting: false, currentGear: 0, startHeulRpm: 0,
        },
        config: { shiftMs: 120 },
      },
      stimme: { master: null, pan: null, nodes: null, over: null, car: null, knallMerk: {} },
      letzt: ghostStartHeulAb,
    }));
    const schritt = () => {
      if (!startHeulenAn || !soundEnabled || !audioCtx || (typeof raceState !== 'undefined' && raceState !== 'countdown')) {
        ghostStartHeulenStoppen();
        return;
      }
      if (typeof rennPauseAktiv === 'function' && rennPauseAktiv()) return;
      const jetzt = performance.now();
      const tSek = (jetzt - ghostStartHeulAb) / 1000;
      for (const e of ghostStartHeulListe) {
        const dt = Math.max(0.01, Math.min(0.12, (jetzt - e.letzt) / 1000));
        e.letzt = jetzt;
        const gas = startHeulNpcGas(e.plan, tSek, ghostStartHeulStufeWert);
        startHeulenAnwenden(e.engine, gas, dt);
        const st = e.stimme;
        const soll = ghostStimmeModell(e.car);
        if (!soll) continue;
        if (!st.nodes || st.car !== soll) {
          const aus = () => {
            if (!audioCtx || !audioCtx.createStereoPanner) return motorAusgang();
            if (!st.pan) { st.pan = audioCtx.createStereoPanner(); st.pan.connect(motorAusgang()); }
            st.pan.pan.value = ghostStimmePan(e.car);
            return st.pan;
          };
          if (!startSampleEngineIn(st, soll, aus, true)) continue;
        }
        const load = Math.max(0, Math.min(1, e.engine.state.engineLoad || 0));
        updateSampleEngineIn(st, motorDrehzahl(e.engine.state, st.car), load, false, e.engine, 1);
        if (!st.kern) {
          const faktor = (!npcKlangAlt ? 0.8 : 0.45) * GHOST_LEISE;
          fremdKnallTick(st.knallMerk, e.engine.state, load, st.pan || tonZiel('fx'), faktor);
        }
      }
    };
    schritt();
    ghostStartHeulTimer = setInterval(schritt, 45);
    return ghostStartHeulListe.length;
  }

  // ---- Was die Knoten gerade tun, fuer den Pruefstand ------------------------------
  //
  // Herausgegeben werden ZAHLEN und keine Knoten: ein Prueflauf, der einen GainNode in die
  // Hand bekommt, kann ihn verstellen, und dann misst der naechste Lauf den Schaden des
  // vorigen. `puffer` ist die IDENTITAET des ersten Puffers - damit ist pruefbar, dass die
  // beiden Stimmen wirklich dieselben Schleifen benutzen und nicht zwei Kopien.
  function stimmeLage(store, pan) {
    if (store.kern) return motorSynthLage(store, pan);
    const n = store.nodes || [];
    return {
      baender: n.length,
      modell: store.car,
      raten: n.map((x) => +x.src.playbackRate.value.toFixed(4)),
      verst: n.map((x) => +x.gain.gain.value.toFixed(4)),
      master: store.master ? +store.master.gain.value.toFixed(4) : null,
      seite: pan ? +pan.pan.value.toFixed(3) : 0,
      puffer: n.length ? n[0].src.buffer : null,
    };
  }
  function stimmeZweiLage() { return stimmeLage(stimmeZwei, stimmeZwei.pan); }
  function stimmeEinsLage() { return stimmeLage(sampleEngine, panEins); }

  // Triangular crossfade between the three anchors. The weights always sum to exactly 1,
  // so moving through the rev range can never produce a hole or a bulge in loudness.
  // BELIEBIG VIELE BAENDER, nicht mehr genau drei. Seit v0.4.55 gibt es vier, und die
  // Zahl fest zu verdrahten war der Grund, warum ein viertes vorher nicht ging.
  //
  // Die Regel bleibt dieselbe: unterhalb des ersten und oberhalb des letzten Bandes gilt
  // dieses allein, dazwischen ueberblenden genau die zwei Nachbarn linear. Damit hat in
  // jedem Abschnitt nur ein Paar Gewicht - und an den Raendern, wo die Abspielrate an ihren
  // Anschlag kommt, ist das Gewicht des fernen Bandes null.
  //
  // `b` MUSS aufsteigend sein. Die Reihenfolge kommt aus loops.json, also aus der
  // Reihenfolge im Generator; verlassen wird sich darauf nicht - der Aufrufer sortiert.
  function sampleWeights(rpm, b) {
    const w = b.map(() => 0);
    if (!b.length) return w;
    if (rpm <= b[0]) { w[0] = 1; return w; }
    if (rpm >= b[b.length - 1]) { w[b.length - 1] = 1; return w; }
    for (let i = 1; i < b.length; i++) {
      if (rpm <= b[i]) {
        const t = (rpm - b[i - 1]) / (b[i] - b[i - 1]);
        w[i - 1] = 1 - t; w[i] = t;
        return w;
      }
    }
    return w;
  }

  // Doppler at the line. A trackside listener hears an approaching car high and a
  // departing one low, and the crossing is where the sign flips. The physical ratio at
  // scale speed would be about 1.6 either way, which is what a real flyby sounds like and
  // completely absurd for a sound the driver hears continuously — so the swing is scaled by
  // speed and capped well below the physical value. It is a cue, not a simulation.
  const DOPPLER_MAX = 0.10;      // +-10 % at the top of the speed range
  const DOPPLER_S = 0.45;        // how long the sweep takes
  let dopplerStart = 0;
  function triggerDoppler() {
    if (!sampleEngine.nodes || !audioCtx) return;
    dopplerStart = audioCtx.currentTime;
  }
  function dopplerFactor() {
    const amRand = klangraumDoppler(); if (amRand) return amRand;   // v2.1.6: TV-Kamera und Fahrer am Rand hoeren die echte Vorbeifahrt (80i)
    if (!dopplerStart || !audioCtx) return 1;
    const u = (audioCtx.currentTime - dopplerStart) / DOPPLER_S;
    if (u < 0 || u > 1) { dopplerStart = 0; return 1; }
    const frac = Math.min(1, Math.abs(physEngine.state.speedKmh) / physEngine.config.topSpeedKmh);
    // cos over the window: starts high, passes through unity at the middle, ends low.
    return 1 + Math.cos(u * Math.PI) * DOPPLER_MAX * frac;
  }

  function updateSampleEngine(rpm, load, silent) {
    updateSampleEngineIn(sampleEngine, rpm, load, silent, physEngine, dopplerFactor());
  }

  // `store` ist die Stimme, `motor` die Physikinstanz (nur fuer den Begrenzer-Flacker),
  // `dop` der Dopplerfaktor. Auto 2 bekommt 1: dopplerFactor() haengt an der Runde des
  // Fahrerautos, und ein Doppler, der zur falschen Runde gehoert, ist schlechter als
  // keiner.
  // ---- SCHALTKLANG (v1.2.5, WIP) ----------------------------------------------------------
  // BESTELLT: "Der Schaltton ist bei der Mustang-GT3-Aufnahme gut, aber ueberall sonst soll er auch so gut sein. Bitte
  // Vorschlag fuer globalen Schaltton." Beim Schalten steht die Last 120 ms auf 0, und bisher blendete der Klang dann
  // aufs Schubband (over) ueber - beim Mustang ist das dieselbe Aufnahme, nur dunkler, und klingt wie eine echte
  // Zuendunterbrechung; bei den uebrigen ist es ein anderer Klang, oft sogar am 2x-Anschlag der Abspielrate (Piepsen).
  // Neu fuer ALLE Motoren: waehrend des Schaltens bleibt die Mischung stehen (kein Wechsel aufs Schubband), der Pegel
  // bricht kurz ein (die Unterbrechung), und die Tonhoehe gleitet ueber die Schaltzeit statt zu springen. Dazu nie ein
  // Schubband nahe dem 2x-Anschlag. Schalter "Schaltklang: alt" stellt das alte Verhalten wieder her.
  let schaltKlangAlt = false;
  if ($('setting-schaltklang-alt')) {
    const el = $('setting-schaltklang-alt');
    schaltKlangAlt = el.checked;
    el.addEventListener('change', () => { schaltKlangAlt = el.checked; });
  }
  const SCHALT_EINBRUCH = 0.4;     // Pegel waehrend der Unterbrechung
  function updateSampleEngineIn(store, rpm, load, silent, motor, dop) {
    const nodes = store.nodes;
    if (!nodes) return;
    if (store.kern) { motorSynthTakt(store, rpm, load, silent, motor, dop); return; }   // v2.0.9: live gerechnet (80g)
    const schaltet = !schaltKlangAlt && !!(motor && motor.state && motor.state.isShifting);
    const scale = sampleEngine.rpmScale[store.car] || 1;
    // The crossfade has to see the same scaled rpm as the playback rate does, otherwise the
    // band boundaries and the pitch disagree and you hear the wrong loop at the wrong speed.
    const w = sampleWeights(rpm * scale, nodes.map(n => n.baseRpm));
    const t = audioCtx.currentTime;
    // How much of the power sound against the overrun sound. Closed at a trace of throttle
    // rather than at exactly zero, because a real engine is back on the gas well before the
    // pedal is fully down, and a crossfade that only completes at load = 0 spends most of
    // its travel doing nothing audible.
    const over = store.over;
    let powerMix = over ? Math.min(1, Math.max(0, (load - 0.06) / 0.30)) : 1;
    if (!schaltKlangAlt && over) {
      // Nie das Schubband nahe seinem 2x-Anschlag: dort piepst es. Ab 1,7x geht der Anteil an die Lastschleifen.
      const roh = rpm * scale / over.baseRpm * dop;
      if (roh > 1.7) powerMix = Math.max(powerMix, Math.min(1, (roh - 1.7) / 0.3));
    }
    // Waehrend des Schaltens die Mischung von vorher halten.
    if (schaltet) {
      if (store.schaltMix === undefined) store.schaltMix = store.letzterMix !== undefined ? store.letzterMix : powerMix;
      powerMix = store.schaltMix;
    } else {
      store.schaltMix = undefined;
      store.letzterMix = powerMix;
    }
    const tonZeit = schaltet ? Math.max(0.04, ((motor.config && motor.config.shiftMs) || 120) / 3000) : 0.04;
    nodes.forEach((n, i) => {
      // A loop generated at baseRpm played back at rpm/baseRpm IS that engine speed.
      // Clamped because resampling much beyond an octave stops sounding like an engine —
      // past that the neighbouring loop has taken over anyway.
      const rate = Math.max(0.5, Math.min(2.0, rpm * scale / n.baseRpm * dop));
      n.src.playbackRate.setTargetAtTime(rate, t, tonZeit);
      n.gain.gain.setTargetAtTime(w[i] * powerMix, t, 0.05);
    });
    if (over) {
      const rate = Math.max(0.5, Math.min(2.0, rpm * scale / over.baseRpm * dop));
      over.src.playbackRate.setTargetAtTime(rate, t, tonZeit);
      over.gain.gain.setTargetAtTime(1 - powerMix, t, 0.05);
    }
    // With a real overrun loop the master no longer has to fake off-throttle by turning
    // down — the quieter, crackling sound does that itself. Ducking it as hard as before
    // would just hide the loop that was made for this.
    let vol = engineVolume * (over ? 0.55 + 0.45 * load : 0.25 + 0.75 * load);
    // v0.9.61 (D8): eine Stimme darf leiser sein als die Fahrerauto-Stimme (Ghosts: 0.6).
    if (store.laut) vol *= store.laut;
    if (motor.state.onLimiter) vol *= 0.8 + 0.2 * Math.sign(Math.sin(Date.now() / 18));
    // v1.8.273 (ACC): GT3-Traktionskontrolle stottert ueber Zuendunterbrechung (~23 Hz), wenn LibreCorsa-TC eingreift.
    const lcTc = motor === physEngine && typeof VF !== 'undefined' && VF.aktiv && typeof vfHandling === 'function' && vfHandling() === 'librecorsa' && VF.dyn ? (VF.dyn.tcAktiv || 0) : motor === physEngine ? 0.9 * boxBegrenzer() : 0;
    if (lcTc > 0.14 && !schaltet) vol *= 1 - 0.30 * lcTc * (0.5 + 0.5 * Math.sin(Date.now() * 0.145));
    // v1.2.5: die Zuendunterbrechung - kurz und hart hinein, weich wieder heraus.
    if (schaltet) vol *= SCHALT_EINBRUCH;
    store.master.gain.setTargetAtTime(silent ? 0 : vol, t, (schaltet || lcTc > 0.14) ? 0.015 : 0.05);
  }

  // ---- Der Takt der zweiten Stimme ---------------------------------------------------
  //
  // Gerufen aus physicsStep2() in 50-drive.js, also im selben 45-ms-Takt wie das Paket von
  // Auto 2. Absichtlich schmal: Drehzahl und Last, sonst nichts. Der Begrenzer-Flacker
  // kommt aus SEINEM Motor, der Doppler ist 1 (siehe oben).
  //
  // motorDrehzahl() ist DIESELBE Zahl, die die Anzeige bekommt - die Begruendung steht
  // dort: die Physik rechnet fuer alle Motoren von 1500 bis 9000, das Vorbild dreht aber
  // bis 5000 oder 12500. Zwei Zahlen fuer dieselbe Sache waeren ein Ton, der der Anzeige
  // widerspricht.
  function updateEngineSound2() {
    if (!soundEnabled || !audioCtx || (!stimmeZwei.nodes && !stimmeZwei.kern)) return;
    const st = physEngine2.state;
    const load = Math.max(0, Math.min(1, st.engineLoad || 0));
    const leise = load <= 0.01 && (st.virtualSpeed || 0) <= 0.01
                  && Math.abs(st.speedKmh || 0) < 0.05;
    updateSampleEngineIn(stimmeZwei, motorDrehzahl(st, stimmeZwei.car), load, leise, physEngine2, 1);
  }

  // An- und abschalten, gerufen aus zweiSpielerSetzen(). Zwei Wege und nicht einer mit
  // Schalter: beim Anschalten muss die Stimme STARTEN (und dabei den Ausgang von Auto 1
  // auf die linke Seite umhaengen), beim Abschalten nur aufhoeren.
  function stimmeZweiSetzen(an) {
    if (!audioCtx) return false;
    if (an) {
      // Auto 1 zuerst: sein Panner entsteht hier, und danach muss seine Stimme neu
      // verbunden werden - sonst sitzt sie weiter mittig und die Trennung fehlt.
      if (sampleEngine.car) startSampleEngine(sampleEngine.car);
      return !!(stimmeZwei.nodes || stimmeZwei.kern);
    }
    stimmeZweiStoppen();
    for (let n = 3; n <= SPIELER_MAX; n++) stimmeStoppenVon(zusatzPlatz(n));
    // Und Auto 1 zurueck in die Mitte.
    if (panEins) { try { panEins.disconnect(); } catch (e) { /* war nicht verbunden */ } }
    panEins = null;
    if (sampleEngine.car) startSampleEngine(sampleEngine.car);
    return false;
  }

  $('sound-profile').addEventListener('change', (e) => {
    const v = e.target.value;
    if (SAMPLE_CARS.includes(v)) {
      if (!startSampleEngine(v)) {
        // v2.0.9: live gerechnet ist der neue Motor in einem Augenblick da; bis dahin laeuft der alte weiter.
        if (MS.an && motorSynthSatz(v)) { (MS.leicht ? motorKlangHolenFern(v) : motorKlangHolen(v)).then((da) => { if (da && $('sound-profile').value === v) startSampleEngine(v); }); return; }
        if (!MS.an) {
          sampleManifestLaden().then((m) => { const q = motorSchleifenQuelle(v, m || {}); return m && m[q] ? sampleAutoLaden(q, m) : false; }).then((da) => { if (da && $('sound-profile').value === v) startSampleEngine(v); }).catch(() => {});
        }
        // Schleifen noch nicht geladen: das ist normal und kein Fehler, sie kommen
        // asynchron. Der Rueckfall ist hier voruebergehend.
        soundProfile = SOUND_PROFILES.v8;
        if (engineOsc) engineOsc.type = soundProfile.wave;
      }
      return;
    }
    // HIERHER darf ein Menueeintrag nicht mehr kommen. Seit v0.5 sind alle 17 Eintraege
    // Schleifenmotoren, und wer hier landet, hat einen Wert ohne Schleifen - genau der
    // Fehler, der den Porsche 911 GT3 R vier Wochen lang als Saegezahn spielen liess.
    // Still zurueckzufallen hat ihn versteckt, also wird es jetzt gemeldet.
    stopSampleEngine();
    soundProfile = SOUND_PROFILES[v] || SOUND_PROFILES.v8;
    if (engineOsc) engineOsc.type = soundProfile.wave;
    log('Motorprofil "' + v + '" hat keine Schleifen, Ersatzmotor laeuft. Das ist ein '
        + 'Fehler, wenn der Eintrag im Menue steht.', 'warn');
  });

  // BESTELLT: "Spieler 1 und Spieler 2 sollen verschiedene Motorsounds haben duerfen."
  // #sound-profile-2 existiert erst, sobald 50-drive.js ihn geklont hat - dieselbe
  // Absicherung wie ueberall, wo eine Datei auf eine andere angewiesen ist.
  for (let nr = 3; nr <= SPIELER_MAX; nr++) {
    const selN = $('sound-profile-' + nr);
    if (selN) {
      selN.addEventListener('change', () => {
        const z = zusatzPlatz(nr);
        if (typeof zweiSpieler !== 'undefined' && zweiSpieler && z && (z.stimme.nodes || z.stimme.kern)) stimmeStartenVon(z);
      });
    }
  }
  if ($('sound-profile-2')) {
    $('sound-profile-2').addEventListener('change', () => {
      // Nur neu starten, wenn Auto 2 gerade wirklich spielt - sonst greift die naechste
      // stimmeZweiStarten() (beim naechsten Motorwechsel oder Anschalten) von selbst zu.
      if (typeof zweiSpieler !== 'undefined' && zweiSpieler && (stimmeZwei.nodes || stimmeZwei.kern)) {
        stimmeZweiStarten();
      }
    });
  }

  $('cm-start').addEventListener('click', () => {
    cmOn = !cmOn;
    $('cm-start').textContent = cmOn ? 'Z\u00e4hlen stoppen' : 'Z\u00e4hlen starten';
    $('cm-start').classList.toggle('warn', cmOn);
    if (cmOn) cmReset();
    log('Rohcode-Monitor ' + (cmOn ? 'an' : 'aus') + '.', 'info');
  });
  $('cm-reset').addEventListener('click', cmReset);

  $('lat-hold').addEventListener('change', (e) => {
    $('lat-hold-lbl').textContent = String(parseInt(e.target.value, 10) / 1000);
  });
  $('lat-start').addEventListener('click', () => {
    if (lat.on) { latStop('von Hand beendet'); return; }
    const car = playerCar || garage.find(c => c.rx);
    if (!car) { log('Querablage-Messung: kein Auto verbunden.', 'err'); return; }
    // Der Ghost-Fahrer wuerde gegen die Messung senden. Er wird angehalten, nicht
    // uebertoent - zwei Sender auf einem Auto heisst, dass jedes zweite Paket etwas
    // anderes will.
    stopGhost(car);
    lat.on = true; lat.car = car; lat.step = 0; lat.tiles = 0; lat.lastCount = null;
    lat.rows = [];
    lat.dir = parseInt($('lat-dir').value, 10);
    lat.steer = 0;
    lat.stepAt = Date.now();
    $('lat-start').textContent = 'Messung stoppen';
    $('lat-start').classList.add('warn');
    latRender();
    log('Querablage-Messung laeuft mit ' + garageLabel(car) + '. Gas '
        + $('lat-throttle').value + ', Stufe ' + $('lat-inc').value + ', Haltezeit '
        + (parseInt($('lat-hold').value, 10) / 1000) + ' s.', 'info');
    if (lat.timer) clearInterval(lat.timer);
    lat.timer = setInterval(latTick, CONTROL_SEND_INTERVAL_MS);
  });
  $('lat-off').addEventListener('click', () => latCommit(false));
  $('lat-hold-here').addEventListener('click', () => { lat.stepAt = Date.now(); latRender(); });
  $('lat-reset').addEventListener('click', () => { lat.rows = []; lat.tiles = 0; latRender(); });

  // ---- Die fuenf Wuerz-Schalter -------------------------------------------------------
  //
  // Aus einem Regler sind fuenf Kaestchen geworden. Die Liste steht hier und nicht als fuenf
  // gleiche Bloecke: ein sechster Baustein ist dann eine Zeile, und die Zuordnung
  // Element-id zu Modellfeld ist an einer Stelle nachzulesen.
  //
  // DER ANFANGSABGLEICH STEHT NICHT HIER, und das ist eine Berichtigung mit Blutspur:
  // `ghostCfg` ist ein const in 90-ghosts.js, also in einer SPAETEREN Datei derselben IIFE.
  // Zur Aufbauzeit dieser Zeilen liegt es in seiner temporalen Todeszone - ein Schreibzugriff
  // darauf wirft, und der Wurf nimmt den ganzen Rest der IIFE mit. Gemeldet wird er an
  // voelig anderer Stelle ("Cannot access 'padConnected' before initialization"), weil dort
  // der erste Zeitgeber auf eine Variable trifft, die nie angelegt wurde. Genau diese Falle
  // hat in diesem Projekt schon einmal einen Regler gekostet.
  //
  // Die Zuhoerer sind unbedenklich: sie laufen erst, wenn jemand klickt. Der Abgleich steht
  // bei ghostCfg selbst, siehe dort.
  const WUERZE_SCHALTER = [
    ['ghost-w-pass', 'wuerzeUeberholen'],
    ['ghost-w-gap', 'wuerzeAbstand'],
    ['ghost-w-form', 'wuerzeForm'],
    ['ghost-w-fehler', 'wuerzeFehler'],
    ['ghost-w-slip', 'wuerzeWindschatten'],
    ['ghost-w-defend', 'wuerzeVerteidigen'],
    ['ghost-w-blau', 'wuerzeBlau'],
    ['ghost-charakter', 'charakter'],
    ['ghost-w-start', 'wuerzeStart'],
    ['ghost-w-recovery', 'wuerzeRecovery'],
    ['ghost-w-recovery-lenk', 'rueckwegLenkung'],
    ['ghost-staffel', 'staffelStart'],
    ['ghost-paar-kurve', 'paarKurve'],
    // Die Boxenstopp-Schalter. Sie gehoeren in dieselbe Liste, weil sie dieselbe Form
    // haben - Kaestchen an, Feld true - und nicht, weil sie mit der Wuerze zu tun haetten.
    ['ghost-pit', 'pitAn'],
    ['ghost-pit-free', 'pitFrei'],
    ['ghost-pit-boxengasse', 'pitBoxengasse'],
  ];
  for (const [id, feld] of WUERZE_SCHALTER) {
    const el = $(id);
    if (el) el.addEventListener('change', (e) => { ghostCfg[feld] = e.target.checked; });
  }

  // Der Kurvenausgang liegt in 60-track.js (setLineExit), nicht in ghostCfg: gezeichnete
  // und gefahrene Linie muessen dieselbe sein, und beide gehen durch buildLine(). Ein
  // zweiter Wert in ghostCfg waere ein zweiter Ort fuer eine Zahl, die beide brauchen.
  if ($('ghost-exit')) {
    const exitSetzen = (v) => {
      setLineExit(v);
      // DEN ZWISCHENSPEICHER DER GHOSTS FALLEN LASSEN, sonst fahren sie die alte Linie
      // weiter. lineCache ist ein let in 90-ghosts.js, also in einer SPAETEREN Datei
      // derselben IIFE - deshalb ueber ghostLineCacheLeeren() und nicht direkt. Ein
      // Schreibzugriff von hier aus traf die temporale Todeszone und nahm den Rest der IIFE
      // mit; genau das ist mir beim Bauen der Wuerz-Schalter schon passiert.
      ghostLineCacheLeeren();
      refreshTrackPreview();            // und der Editor zeigt sie sofort
      $('ghost-exit-val').textContent = Math.round(v * 100) + '%';
    };
    $('ghost-exit').addEventListener('input', (e) => exitSetzen(parseFloat(e.target.value)));
    // KEIN Aufruf beim Aufbau. Markup und 60-track.js tragen beide 0,5, und der Selbsttest
    // "Regler und Modell sagen beim Laden dasselbe" prueft das nach - ein Aufruf hier waere
    // ein Schreibzugriff in eine noch nicht angelegte Variable.
  }

  // ---- Die drei Boxenstopp-Regler ---------------------------------------------------
  //
  // Die zwei Rundengrenzen SCHIEBEN SICH GEGENSEITIG, statt ein ungueltiges Paar zuzulassen.
  // min ueber max waere ein leeres Band, und pitFaelligZiehen() muesste es abfangen - zwei
  // Orte fuer eine Regel. Hier ist es sichtbar: der andere Regler wandert mit.
  if ($('ghost-pit-sec')) {
    const ps = (v) => {
      ghostCfg.pitSek = v;
      $('ghost-pit-sec-val').textContent = v.toFixed(1) + ' s';
    };
    $('ghost-pit-sec').addEventListener('input', (e) => ps(parseFloat(e.target.value)));
  }
  if ($('ghost-pit-min') && $('ghost-pit-max')) {
    const grenzen = (welches) => {
      const lo = $('ghost-pit-min'), hi = $('ghost-pit-max');
      let a = parseInt(lo.value, 10), b = parseInt(hi.value, 10);
      if (a > b) {
        if (welches === 'min') { b = a; hi.value = String(b); }
        else { a = b; lo.value = String(a); }
      }
      ghostCfg.pitRundenMin = a;
      ghostCfg.pitRundenMax = b;
      $('ghost-pit-min-val').textContent = String(a);
      $('ghost-pit-max-val').textContent = String(b);
    };
    $('ghost-pit-min').addEventListener('input', () => grenzen('min'));
    $('ghost-pit-max').addEventListener('input', () => grenzen('max'));
  }

  if ($('ghost-quertempo')) {
    const qt = (v) => {
      ghostCfg.querTempo = v;
      $('ghost-quertempo-val').textContent = v.toFixed(1);
    };
    $('ghost-quertempo').addEventListener('input', (e) => qt(parseFloat(e.target.value)));
  }

  if ($('ghost-gasdyn')) {
    const gd = (v) => {
      ghostCfg.gasDynamik = v;
      // Die Aufbauzeit dazu, denn die ist die Groesse, die man vergleichen kann: bei 1,0
      // sind es 0,63 s, ein Trigger liegt bei etwa 0,15 s.
      $('ghost-gasdyn-val').textContent = v.toFixed(1) + ' \u00b7 ' + (1 / (1.6 * v)).toFixed(2) + ' s';
    };
    $('ghost-gasdyn').addEventListener('input', (e) => gd(parseFloat(e.target.value)));
  }

  $('ghost-line').addEventListener('input', (e) => {
    ghostCfg.line = parseFloat(e.target.value);
    $('ghost-line-val').textContent = ghostCfg.line === 0
      ? 'aus' : Math.round(ghostCfg.line * 100) + '%';
  });

  $('tyre-volume').addEventListener('input', (e) => {
    tyreVolume = parseFloat(e.target.value);
    $('tyre-volume-val').textContent = tyreVolume === 0
      ? 'aus' : Math.round(tyreVolume * 100) + '%';
  });

  $('setting-tyre-blankets').addEventListener('change', (e) => {
    physEngine.config.tyreBlankets = e.target.checked;
    log('Reifenwaermer ' + (e.target.checked ? 'an: Start und Wechsel auf '
        + physEngine.config.tyreOptimalC + ' Grad' : 'aus: Start und Wechsel kalt') + '.', 'info');
  });

  $('ghost-lanes').addEventListener('input', (e) => {
    ghostCfg.lanes = parseFloat(e.target.value);
    $('ghost-lanes-val').textContent = ghostCfg.lanes === 0
      ? 'aus' : Math.round(ghostCfg.lanes * 100) + '%';
  });

  $('ghost-learn').addEventListener('change', (e) => {
    ghostCfg.learn = e.target.checked;
    if (!e.target.checked) learnReset();
    log('Streckenlernen ' + (e.target.checked ? 'an' : 'aus') + '.', 'info');
  });

  $('ghost-needcode').addEventListener('change', (e) => {
    ghostCfg.needCode = e.target.checked;
    log('NPC ' + (e.target.checked ? 'braucht' : 'braucht keinen') + ' Streckencode.', 'info');
  });

  $('setting-rain').addEventListener('change', (e) => {
    setWeather(e.target.checked ? 'rain' : 'dry');
  });

  $('amb-enable').addEventListener('change', (e) => {
    ambienceEnabled = e.target.checked;
    if (ambienceEnabled) startAmbienceBeds(); else stopAmbienceBeds();
    refreshAmbienceGains();
  });

  $('amb-volume').addEventListener('input', (e) => {
    ambienceVolume = parseFloat(e.target.value);
    $('amb-volume-val').textContent = Math.round(ambienceVolume * 100) + '%';
    refreshAmbienceGains();
  });

  // renderGarage() wird mitgerufen: sonst zeigt die Garagenzeile weiter die alte Zahl,
  // obwohl die Vorgabe sich geaendert hat - und die Zeile ist genau die Stelle, an der man
  // nachsieht, ob es gewirkt hat.
  $('ghost-speed').addEventListener('input', (e) => {
    ghostCfg.speed = parseFloat(e.target.value);
    $('ghost-speed-val').textContent = Math.round(ghostCfg.speed * 100) + '%';
    if (typeof renderGarage === 'function') renderGarage();
  });
  // Ein Regler fuer fuenf Werte - siehe ghostRennhaerteAnwenden() in 90-ghosts.js fuer die
  // Skalierung und die Begruendung, warum 50 % genau die bisherige Abstimmung ergibt.
  $('ghost-hardness').addEventListener('input', (e) => {
    ghostRennhaerteAnwenden(parseFloat(e.target.value) / 100);
    $('ghost-hardness-val').textContent = e.target.value + '%';
  });
  $('ghost-curve').addEventListener('input', (e) => {
    ghostCfg.curveSlow = parseFloat(e.target.value);
    $('ghost-curve-val').textContent = Math.round(ghostCfg.curveSlow * 100) + '%';
  });
  if ($('ghost-haarnadel-max')) $('ghost-haarnadel-max').addEventListener('input', (e) => {
    ghostCfg.haarnadelMax = parseFloat(e.target.value);
    $('ghost-haarnadel-max-val').textContent = Math.round(ghostCfg.haarnadelMax * 100) + '%';
  });
  // BESTELLT: Feld auffächern + Überholmanöver je Runde (experimentell).
  $('ghost-feld').addEventListener('input', (e) => {
    ghostCfg.feldAbstand = parseFloat(e.target.value);
    $('ghost-feld-val').textContent = e.target.value + '%';
  });
  if ($('ghost-streuung')) $('ghost-streuung').addEventListener('input', (e) => {
    ghostCfg.tempoStreuung = parseFloat(e.target.value);
    $('ghost-streuung-val').textContent = e.target.value + '%';
  });
  if ($('ghost-staffel-ms')) $('ghost-staffel-ms').addEventListener('input', (e) => {
    ghostCfg.staffelMs = parseFloat(e.target.value);
    $('ghost-staffel-ms-val').textContent = e.target.value + ' ms';
  });
  $('ghost-ueber').addEventListener('input', (e) => {
    ghostCfg.ueberholRate = parseFloat(e.target.value);
    $('ghost-ueber-val').textContent = e.target.value;
  });
  $('ghost-lateral').addEventListener('input', (e) => {
    ghostCfg.lateral = parseFloat(e.target.value);
    $('ghost-lateral-val').textContent = ghostCfg.lateral === 0
      ? 'aus' : Math.round(ghostCfg.lateral * 100) + '%';
  });
  $('ghost-leader').addEventListener('change', (e) => {
    ghostCfg.leaderBrake = e.target.checked;
  });

  $('ghost-leader-pct').addEventListener('input', (e) => {
    ghostCfg.leaderBrakePct = parseFloat(e.target.value);
    $('ghost-leader-pct-val').textContent = Math.round(ghostCfg.leaderBrakePct * 100) + '%';
  });

  // AUS DEM MARKUP LESEN, dasselbe Muster wie nebenan. GEFUNDEN vom Spiegeltest fuer
  // Regler in v0.5.18: der Regler stand auf 0 ("aus"), das Modell auf 1,0 - das Tankgewicht
  // wirkte also voll, waehrend die Oberflaeche "aus" zeigte, und ein einziges Antippen
  // haette es abgeschaltet statt eingeschaltet.
  function tankgewichtAnwenden(v) {
    physEngine.config.fuelWeightEffect = v;
    $('setting-fuelweight-val').textContent = v === 0 ? 'aus' : Math.round(v * 100) + '%';
  }
  $('setting-fuelweight').addEventListener('input', (e) => {
    tankgewichtAnwenden(parseFloat(e.target.value));
  });
  tankgewichtAnwenden(parseFloat($('setting-fuelweight').value));

  // AUS DEM MARKUP LESEN, nicht nur auf Aenderungen hoeren - dasselbe Muster wie bei
  // setting-vibration. GEMESSEN am 0.5.17: der Regler stand auf 0 ("aus"), das Modell auf
  // 2,0, und die Anzeige daneben behauptete "200 %". Ein einziges Antippen liess das
  // Fahrverhalten von 200 auf 0 Prozent springen. Der Spiegel-Selbsttest hat es nicht
  // gefunden, weil er nur Kaestchen verglich und dieser hier ein Schieberegler ist.
  function reifenReglerAnwenden(v) {
    physEngine.config.tyreEffect = v;
    $('setting-tyres-val').textContent = v === 0 ? 'aus' : Math.round(v * 100) + '%';
    if (v === 0) resetTyres();   // leave nothing stale behind when switching off
    // Die Mischungsstaerke haengt an dieser Zahl (ohne Reifensimulation fahren alle den
    // Mittelreifen), also muss der Untergrund neu gerechnet werden.
    if (typeof applySurface === 'function') applySurface();
  }
  if ($('ghost-quer-test')) {
    const quer = (v) => {
      ghostQuerTest = v;
      // DER GESENDETE WERT und nicht der Reglerstand: gefragt ist, was am Auto ankommt.
      // Byte 7 ist round(anteil * 127) und vorzeichenbehaftet, also -127 bis +127.
      const byte = Math.round(v * 127);
      $('ghost-quer-test-val').textContent = Math.abs(v) < 0.001 ? 'aus'
        : (byte > 0 ? 'rechts ' : 'links ') + Math.abs(byte) + ' von 127';
    };
    $('ghost-quer-test').addEventListener('input', (e) => quer(parseFloat(e.target.value)));
    quer(parseFloat($('ghost-quer-test').value));
  }

  $('setting-tyres').addEventListener('input', (e) => {
    reifenReglerAnwenden(parseFloat(e.target.value));
  });
  reifenReglerAnwenden(parseFloat($('setting-tyres').value));

  if ($('setting-tyre-mix')) {
    const mixAnwenden = (v) => {
      tyreMixStaerke = v;
      $('setting-tyre-mix-val').textContent = v === 0 ? 'gleich' : Math.round(v * 100) + '%';
      if (typeof applySurface === 'function') applySurface();
    };
    $('setting-tyre-mix').addEventListener('input', (e) => {
      mixAnwenden(parseFloat(e.target.value));
    });
    mixAnwenden(parseFloat($('setting-tyre-mix').value));
  }

  $('brake-volume').addEventListener('input', (e) => {
    brakeVolume = parseFloat(e.target.value);
    $('brake-volume-val').textContent = Math.round(brakeVolume * 100) + '%';
  });

  $('rain-volume').addEventListener('input', (e) => {
    rainVolume = parseFloat(e.target.value);
    $('rain-volume-val').textContent = Math.round(rainVolume * 100) + '%';
    refreshAmbienceGains();
  });

  $('sound-volume').addEventListener('input', (e) => {
    engineVolume = parseFloat(e.target.value);
    $('sound-volume-val').textContent = Math.round(engineVolume * 100) + '%';
  });

  // Pitch follows engine RPM, volume follows pedal opening. Because triggerShift() moves
  // the gear immediately while isShifting only clears later, the revs drop on the very
  // same tick — so the note audibly falls at each upshift and climbs again, instead of
  // rising monotonically with road speed as it used to.
  // v2.0.49: Mit 0 statt null starten, damit beim App-Start kein 4-s-Leerlauf-Motorton loslaeuft,
  // solange noch kein Gas gegeben wurde (erst beim Fahren/Aufheulen setzt busy=true ihn zurueck).
  let engineIdleSince = 0;
  // ============================== MOTORTON-ZUSAETZE [WIP] ==============================
  //
  // SECHS ZUSAETZE, und alle sechs haengen an Zustandsfeldern, die es schon gibt - keiner
  // braucht eine neue Tondatei:
  //
  //   1. Lastabhaengige Helligkeit   engineLoad    -> Tiefpass auf dem Motorbus
  //   2. Begrenzer-Stottern          onLimiter     -> getaktete Verstaerkung
  //   3. Schubknaller                Lastabfall    -> Rauschstoesse durch ein Rohr
  //   4. Schaltknall                 isShifting    -> ein lauterer Knaller
  //   5. Getriebeheulen              Tempo x Gang  -> Saegezahn, RADdrehzahl
  //   6. Lader: Pfeifen und Abblasen Ladedruck     -> Sinus und Rauschflattern
  //   7. Abrollgeraeusch (v0.9.46)   Tempo         -> langes Rauschen durch Tief-/Hochpass
  //
  // ALLE AN EINEM SCHALTER, damit man den Unterschied hoeren kann. "Aus" heisst dabei
  // NEUTRAL und nicht umgangen: der Tiefpass geht auf 20 kHz, die Zusatzquellen auf Null.
  // Ein zweiter Signalweg, der nur beim Umschalten benutzt wird, waere ein zweiter Weg, auf
  // dem etwas anders klingen kann.
  //
  // WAS DIESE SECHS ABSICHTLICH NICHT SIND: eine Hoerposition. Cockpit gegen Verfolgerkamera
  // aendert nicht den Klang, sondern die BALANCE zwischen Auspuff, Ansaugung und Mechanik -
  // und die stecken beim Generator alle drei in einer Schleife. Dafuer braucht es zwei Stems
  // je Band, also 71 weitere Dateien. Das ist die naechste Entscheidung, nicht diese.
  let extrasOn = true;
  // v1.0.44: Lautstaerke der Auspuffknaller (Schubknaller + Schaltknall), Regler in den
  // Tonoptionen. 0 schaltet sie aus, ohne die uebrigen Zusatzquellen anzufassen.
  let knallVolume = 1;
  const xs = { gebaut: false, ein: null, ton: null, cut: null, add: null,
               lfo: null, lfoTiefe: null, rausch: null,
               whine: null, whineGain: null, whineFilter: null,
               pfeif: null, pfeifGain: null,
               pfeifQuelle: null,
               roll: null, rollGain: null, rollQuelle: null, rauschLang: null,
               letzteLast: 0, schaltAn: false, ladedruck: 0, letzterTakt: 0,
               cutTiefe: 0,
               // v1.0.44: Abklingzeit des Ausroll-Burbles, damit es kein Dauerfeuer wird.
               ausrollCd: 0,
               knaller: 0, boGezaehlt: 0 };

  // Ein Rauschpuffer, EINMAL. Jeder Knaller ist derselbe Puffer mit anderem Ausschnitt und
  // anderer Huellkurve - hundert Puffer je Runde waeren hundert Zuteilungen im Fahrtakt.
  function xRausch() {
    if (xs.rausch) return xs.rausch;
    const n = Math.floor(audioCtx.sampleRate * 0.5);
    const b = audioCtx.createBuffer(1, n, audioCtx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    xs.rausch = b;
    return b;
  }

  // EIN LANGES RAUSCHEN fuer das Abrollgeraeusch. Nicht der halbe Sekunde lange Puffer der
  // Knaller: ein Rauschen, das zweimal je Sekunde dieselben Werte wiederholt, hoert man als
  // Takt, sobald es ununterbrochen laeuft. 2,7 s liegen weit genug auseinander.
  function xRauschLang() {
    if (xs.rauschLang) return xs.rauschLang;
    const n = Math.floor(audioCtx.sampleRate * 2.7);
    const b = audioCtx.createBuffer(1, n, audioCtx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    xs.rauschLang = b;
    return b;
  }

  // Der Bus. EINMAL gebaut und danach nur noch in seinen Parametern verstellt: Web Audio
  // rechnet auf eigenem Faden, ein Filter kostet den 45-ms-Sendetakt also nichts - Knoten
  // anzulegen und wegzuwerfen kostet ihn etwas.
  function xBus() {
    if (xs.gebaut) return xs.ein;
    xs.ton = audioCtx.createBiquadFilter();
    xs.ton.type = 'lowpass';
    xs.ton.frequency.value = tonHz(audioCtx, 20000);
    xs.cut = audioCtx.createGain();
    xs.cut.gain.value = 1;
    xs.ton.connect(xs.cut).connect(tonEigen());   // v2.1.6: der eigene Motor, aussen oder innen gehoert (80i), danach der gemeinsame Begrenzer (80g)
    // Die getaktete Verstaerkung des Begrenzers. Ein Rechteck bei 28 Hz ist die
    // Zuendunterbrechung - der wiedererkennbarste Motorklang ueberhaupt, und er kostet einen
    // Oszillator. Die Tiefe steht auf 0, solange der Begrenzer nicht anliegt.
    xs.lfo = audioCtx.createOscillator();
    xs.lfo.type = 'square';
    xs.lfo.frequency.value = 28;
    xs.lfoTiefe = audioCtx.createGain();
    xs.lfoTiefe.gain.value = 0;
    xs.lfo.connect(xs.lfoTiefe).connect(xs.cut.gain);
    xs.lfo.start();
    // Der Bus fuer die Zusatzquellen: Knaller, Heulen, Pfeifen. Ein Punkt, an dem der
    // Schalter sie alle stumm stellt.
    xs.add = audioCtx.createGain();
    xs.add.gain.value = 1;
    xs.add.connect(tonZiel('reifen'));
    // Getriebeheulen: ein Saegezahn durch einen schmalen Bandpass. Ein geradverzahntes
    // Renngetriebe heult mit der RADdrehzahl mal der Zahnzahl, nicht mit der Motordrehzahl -
    // deshalb Tempo mal Uebersetzung und nicht rpm. Die Zahnzahl kennt dieses Modell nicht,
    // also ist der Faktor gewaehlt: bei Hoechstgeschwindigkeit im letzten Gang knapp 2 kHz.
    xs.whine = audioCtx.createOscillator();
    xs.whine.type = 'sawtooth';
    xs.whine.frequency.value = 400;
    xs.whineFilter = audioCtx.createBiquadFilter();
    xs.whineFilter.type = 'bandpass';
    xs.whineFilter.Q.value = 6;
    xs.whineFilter.frequency.value = 400;
    xs.whineGain = audioCtx.createGain();
    xs.whineGain.gain.value = 0;
    xs.whine.connect(xs.whineFilter).connect(xs.whineGain).connect(xs.add);
    xs.whine.start();
    // LADERPFEIFEN: RAUSCHEN DURCH EINEN SCHMALEN BANDPASS, kein Oszillator.
    //
    // Hier stand bis v0.5.7 ein einzelner Sinus, und der Kommentar daneben behauptete "zwei
    // Sinus, leicht verstimmt, damit es lebt statt zu piepen" - gebaut war einer. Ein reiner
    // Sinus zwischen 1,7 und 7 kHz IST ein Piepsen, und genau so wurde es gemeldet: beim
    // Formel 1 und beim M4 GT3, also zwei der drei aufgeladenen Motoren.
    //
    // Ein Verdichterpfeifen ist auch in Wirklichkeit kein Sinus. Es ist ein Ton, der in
    // breitbandigem Rauschen sitzt und dessen Amplitude staendig schwankt - die Schaufeln
    // schlagen nicht gleichmaessig, und der Ansaugtrakt rauscht dazu. Rauschen durch einen
    // Bandpass mit hoher Guete gibt genau das: dieselbe Tonhoehe, aber ein GERAEUSCH.
    //
    // Q = 14 und nicht hoeher: darueber wird aus dem Bandpass wieder ein Oszillator, und
    // dann ist das Piepsen zurueck.
    xs.pfeifQuelle = audioCtx.createBufferSource();
    xs.pfeifQuelle.buffer = xRausch();
    xs.pfeifQuelle.loop = true;
    xs.pfeif = audioCtx.createBiquadFilter();
    xs.pfeif.type = 'bandpass';
    xs.pfeif.Q.value = 14;
    xs.pfeif.frequency.value = 2000;
    xs.pfeifGain = audioCtx.createGain();
    xs.pfeifGain.gain.value = 0;
    xs.pfeifQuelle.connect(xs.pfeif).connect(xs.pfeifGain).connect(xs.add);
    xs.pfeifQuelle.start();
    // ABROLLGERAEUSCH (v0.9.46): Reifen auf Asphalt und Fahrtwind, ein Rauschen, das mit dem
    // Tempo lauter und heller wird. Bisher war ein rollendes Auto ohne Gas stumm bis auf den
    // Motor - und genau dieses Bett unter allem anderen macht eine Aufnahme nach "Fahren"
    // klingen. Die Referenz (eine Abroll-Aufnahme, nur lokal vermessen) hat ihren
    // Schwerpunkt bei 1,5-2,2 kHz; der Hochpass nimmt das Brummen, das ein Handylautsprecher
    // ohnehin nicht spielt.
    xs.rollQuelle = audioCtx.createBufferSource();
    xs.rollQuelle.buffer = xRauschLang();
    xs.rollQuelle.loop = true;
    const rollHoch = audioCtx.createBiquadFilter();
    rollHoch.type = 'highpass';
    rollHoch.frequency.value = 160;
    xs.roll = audioCtx.createBiquadFilter();
    xs.roll.type = 'lowpass';
    xs.roll.Q.value = 0.5;
    xs.roll.frequency.value = 400;
    xs.rollGain = audioCtx.createGain();
    xs.rollGain.gain.value = 0;
    xs.rollQuelle.connect(rollHoch).connect(xs.roll).connect(xs.rollGain).connect(xs.add);
    xs.rollQuelle.start();
    xs.gebaut = true;
    xs.ein = xs.ton;
    return xs.ein;
  }

  // Pegel der Knall-Aufnahme je Einheit Knallstaerke (0,05-0,21 aus extrasWerte).
  const KNALL_AUFNAHME = 1.6;
  // Ein Knaller: ein kurzer Rauschstoss durch ein Rohr. Breitbandig mit Tiefmittenbetonung,
  // wie ein Auspuffschlag - kein Klick und kein Zischen.
  function xKnall(staerke, verzoegerung) {
    if (!audioCtx || !extrasOn) return;
    xBus();
    xKnallAn(xs.add, staerke, verzoegerung);
  }
  // v1.1.3: derselbe Knall auf ein beliebiges Ziel (Panner von Spieler 2/3 oder eines NPC).
  function xKnallAn(ziel, staerke, verzoegerung) {
    if (!audioCtx || !extrasOn || !(staerke > 0)) return;
    const t = audioCtx.currentTime + (verzoegerung || 0);
    // v1.0.21 (WIP): mit geladenem Speed-Dreams-Knall die Aufnahme statt des Rauschstosses, je
    // Knaller leicht verstimmt (0,8-1,25), damit eine Serie nicht wie ein Echo klingt.
    if (fxBuffers.backfire.length) {
      const q = audioCtx.createBufferSource();
      q.buffer = fxBuffers.backfire[Math.floor(Math.random() * fxBuffers.backfire.length)];
      q.playbackRate.value = 0.8 + Math.random() * 0.45;
      const gq = audioCtx.createGain();
      gq.gain.value = Math.min(1, staerke * KNALL_AUFNAHME);
      q.connect(gq).connect(ziel);
      q.start(t);
      xs.knaller++;
      return;
    }
    const src = audioCtx.createBufferSource();
    src.buffer = xRausch();
    // Zufaelliger Ausschnitt: derselbe Puffer klingt sonst bei jedem Knaller gleich.
    const off = Math.random() * 0.4;
    const bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass';
    // v0.9.46 nach einer Referenz vermessen (Hochschalt-Knaller eines GT3, nur lokal
    // angehoert): 45-120 ms lang, Schwerpunkt 120-290 Hz, Anstieg 6-11 ms. Vorher 170-300 Hz
    // und 35-80 ms mit 4 ms Anstieg - das war eher ein Klopfen als ein Knall.
    bp.frequency.value = 120 + Math.random() * 170;
    bp.Q.value = 1.1;
    const g = audioCtx.createGain();
    const dauer = 0.045 + Math.random() * 0.07;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(staerke, t + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dauer);
    src.connect(bp).connect(g).connect(ziel);
    src.start(t, off, dauer + 0.02);
    src.stop(t + dauer + 0.03);
    xs.knaller++;
  }

  // ---- SCHALTSCHLAG (v1.1.3) --------------------------------------------------------------
  // BESTELLT: "Schaltgeraeusch aus ACC nachbauen/synthetisieren" und "gute Schaltgeraeusche
  // ueberall". Nachgebaut aus dem, was man bei einem sequenziellen Renngetriebe hoert (keine
  // Aufnahme uebernommen): ein metallischer Schlag (kurzer Rauschstoss, Bandpass um 1,6 kHz,
  // 18 ms), darunter ein tiefer Stoss durch das Chassis (Sinus 95 -> 45 Hz, 70 ms). Beim
  // Runterschalten etwas dumpfer und mit einem Zwischengas-"Blip" (Saegezahn 180 -> 320 Hz,
  // 90 ms, leise). Lautstaerke am Regler "Knaller & Schalten".
  const SCHALT_SCHLAG = { metallHz: 1600, metallMs: 18, stossVon: 95, stossBis: 45, stossMs: 70,
    laut: 0.16, blipVon: 180, blipBis: 320, blipMs: 90, blipLaut: 0.05 };
  const SCHALT_METALL_NEU = 0.15;
  function xSchaltSchlag(richtung, pan, kv) {
    if (!audioCtx || !extrasOn || !soundEnabled || !(kv > 0)) return null;
    const S = SCHALT_SCHLAG, t = audioCtx.currentTime + 0.005;
    let ziel = tonZiel('chassis');
    if (pan && audioCtx.createStereoPanner) { const p = audioCtx.createStereoPanner(); p.pan.value = pan; p.connect(ziel); ziel = p; }
    const runter = richtung < 0;
    // Metall
    const src = audioCtx.createBufferSource();
    src.buffer = xRausch();
    const bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 2.2; bp.frequency.value = runter ? S.metallHz * 0.75 : S.metallHz;
    const g = audioCtx.createGain();
    // v1.2.24: der Metallteil ist die helle Haelfte des "Klack" - im neuen Schaltklang nur noch ein Hauch.
    const lautM = S.laut * kv * (runter ? 0.8 : 1) * (schaltKlangAlt ? 1 : SCHALT_METALL_NEU);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(lautM, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0006, t + S.metallMs / 1000);
    src.connect(bp).connect(g).connect(ziel);
    src.start(t, Math.random() * 0.3, S.metallMs / 1000 + 0.02);
    // Stoss
    const o = audioCtx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(S.stossVon, t);
    o.frequency.exponentialRampToValueAtTime(S.stossBis, t + S.stossMs / 1000);
    const go = audioCtx.createGain();
    go.gain.setValueAtTime(0, t);
    go.gain.linearRampToValueAtTime(S.laut * 1.4 * kv, t + 0.004);
    go.gain.exponentialRampToValueAtTime(0.0006, t + S.stossMs / 1000);
    o.connect(go).connect(ziel);
    o.start(t); o.stop(t + S.stossMs / 1000 + 0.02);
    // Zwischengas beim Runterschalten
    // v2.0.9: der live gerechnete Motor gibt selbst Zwischengas, der Saegezahn waere ein zweiter Motor.
    if (runter && !sampleEngine.kern) {
      const b = audioCtx.createOscillator();
      b.type = 'sawtooth';
      b.frequency.setValueAtTime(S.blipVon, t + 0.02);
      b.frequency.exponentialRampToValueAtTime(S.blipBis, t + 0.02 + S.blipMs / 1000);
      const lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 900;
      const gb = audioCtx.createGain();
      gb.gain.setValueAtTime(0, t + 0.02);
      gb.gain.linearRampToValueAtTime(S.blipLaut * kv, t + 0.035);
      gb.gain.exponentialRampToValueAtTime(0.0006, t + 0.02 + S.blipMs / 1000);
      b.connect(lp).connect(gb).connect(ziel);
      b.start(t + 0.02); b.stop(t + 0.04 + S.blipMs / 1000);
    }
    return { runter };
  }

  // ---- KNALLER FUER SPIELER 2/3 UND NPCs (v1.1.3) ------------------------------------------
  // BESTELLT: "Auspuffknaller und gute Schaltgeraeusche ueberall". Bisher knallte nur Spieler 1.
  // Dieselbe Regel wie extrasWerte (Gas weg bei Drehzahl, nicht beim Schalten; Hochschalten
  // unter Last), auf den Zustand eines anderen Motors, leiser (faktor) und auf seiner Stereoseite.
  function fremdKnallWerte(merk, st, load) {
    const rpmFrac = Math.max(0, Math.min(1, st.rpmFrac || 0));
    const dLast = load - (merk.letzteLast === undefined ? load : merk.letzteLast);
    merk.letzteLast = load;
    const knallStark = xs.crackle === undefined ? 0.4 : xs.crackle;
    let knaller = 0, staerke = 0;
    if (dLast < -0.15 && rpmFrac > 0.4 && knallStark > 0.02 && !st.isShifting) {
      knaller = 1 + Math.floor(2 * knallStark * rpmFrac);
      staerke = (0.05 + 0.16 * knallStark * rpmFrac) * knallVolume;
    }
    const schalt = (st.isShifting && !merk.schaltAn && load > 0.45) ? (0.13 + 0.1 * knallStark) * knallVolume : 0;
    merk.schaltAn = !!st.isShifting;
    return { knaller, staerke, schalt };
  }
  function fremdKnallTick(merk, st, load, ziel, faktor) {
    if (!audioCtx || !extrasOn || !ziel || !st) return;
    const w = fremdKnallWerte(merk, st, load);
    for (let i = 0; i < w.knaller; i++) xKnallAn(ziel, w.staerke * faktor, Math.random() * 0.22);
    if (w.schalt) xKnallAn(ziel, w.schalt * faktor, 0.012);
  }

  // Abblasen: Rauschen, flatternd, wie ein Schubumluftventil.
  //
  // v0.9.46 NACH EINER REFERENZ VERMESSEN (das Abblasen eines M4 GT3, nur lokal angehoert):
  // 0,74 s lang, -20 dB erst nach knapp einer halben Sekunde, Energie breit von 1 bis 16 kHz
  // mit Schwerpunkt 1,6-3 kHz, und ein Flattern von etwa 14 Hz - drei, vier deutliche
  // Stoesse, kein Schnarren. Vorher: 0,22 s mit 34 Hz Rechteck, also ein kurzes Zischen.
  // Das Flattern jetzt als DREIECK: ein Rechteck schaltet hart und ist der Klick, der hier
  // schon einmal als Fehler gemeldet wurde.
  function xAbblasen(staerke) {
    if (!audioCtx || !extrasOn) return;
    xBus();
    const t = audioCtx.currentTime;
    const dauer = 0.6;
    const src = audioCtx.createBufferSource();
    src.buffer = xRauschLang();
    const bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.6;
    // Die Luft rauscht beim Auslaufen dunkler: der Bandpass faellt mit.
    bp.frequency.setValueAtTime(2600, t);
    bp.frequency.exponentialRampToValueAtTime(1500, t + dauer);
    const g = audioCtx.createGain();
    const flat = audioCtx.createOscillator();
    flat.type = 'triangle';
    flat.frequency.setValueAtTime(14, t);
    flat.frequency.linearRampToValueAtTime(11, t + dauer);
    const flatG = audioCtx.createGain();
    flatG.gain.setValueAtTime(staerke * 0.45, t);
    flatG.gain.exponentialRampToValueAtTime(0.0004, t + dauer);
    flat.connect(flatG).connect(g.gain);
    g.gain.setValueAtTime(0.0008, t);
    g.gain.exponentialRampToValueAtTime(staerke, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dauer);
    src.connect(bp).connect(g).connect(xs.add);
    src.start(t, Math.random() * 2);
    flat.start(t);
    src.stop(t + dauer + 0.02);
    flat.stop(t + dauer + 0.02);
    xs.boGezaehlt++;
  }

  // DIE WERTE, ohne einen einzigen Tonknoten. Sie haengen an nichts als am Fahrzustand,
  // also lassen sie sich ohne AudioContext pruefen - und den gibt es erst nach einer
  // Nutzergeste. Ein Test, der ohne Klick immer ueberspringt, prueft nie.
  //
  // `dt` kommt herein statt aus Date.now(): in einer synchronen Testschleife ist die
  // Uhrdifferenz null, und dann kaeme der Ladedruck nie an - dieselbe Falle, die in diesem
  // Projekt schon beim Schaltvorgang zu einem falschen Schluss gefuehrt hat.
  function extrasWerte(st, load, dt) {
    const rpmFrac = Math.max(0, Math.min(1, st.rpmFrac || 0));
    const dLast = load - xs.letzteLast;
    xs.letzteLast = load;
    const knallStark = xs.crackle === undefined ? 0.4 : xs.crackle;

    if (!extrasOn) {
      xs.ladedruck = 0;
      xs.cutTiefe = 0;
      // NEUTRAL, nicht umgangen: derselbe Signalweg, nur ohne Wirkung.
      return { aus: true, tonHz: 20000, cutTiefe: 0, addGain: 0,
               whineHz: 140, whineGain: 0, pfeifHz: 2000, pfeifGain: 0,
               rollHz: 400, rollGain: 0,
               knaller: 0, knallStaerke: 0, abblasen: 0, ladedruck: 0 };
    }

    // 1. Lastabhaengige Helligkeit. Ein Motor im Schub ist dunkler als einer am Gas, und
    //    zwar nicht nur leiser: die hohen Teiltoene kommen aus der Verbrennung.
    const tonHz = 2200 + 9000 * Math.max(0, Math.min(1, load));

    // 2. Begrenzer-Stottern: die Zuendunterbrechung, 28 Hz, siehe xBus().
    //
    //    MIT ZEITKONSTANTE, und das ist der dritte Teil des gemeldeten Klickens. Ein
    //    Runterschalten mit zu hoher Drehzahl schiebt die Drehzahl ueber REDLINE - 60, also
    //    greift onLimiter fuer ein bis zwei Takte. Eine Rechteck-Torschaltung, die innerhalb
    //    eines Taktes auf volle Tiefe geht, ist dann ein Klick und kein Stottern.
    //
    //    90 ms sind rund zwei Takte: ein Aufblitzen von einem Takt erreicht damit unter ein
    //    Drittel der Tiefe und bleibt unhoerbar, waehrend ein echtes Anstehen am Begrenzer
    //    nach einer Zehntelsekunde voll da ist. Und beim Verschwinden gilt dieselbe
    //    Zeitkonstante - ein hart abgeschnittenes Stottern klickt genauso.
    const cutZiel = st.onLimiter ? 0.34 : 0;
    xs.cutTiefe += (cutZiel - xs.cutTiefe) * (1 - Math.exp(-Math.max(0, dt) / 0.09));
    const cutTiefe = xs.cutTiefe;

    // 3. Schubknaller beim Lastwechsel. Nicht bei konstantem Gas: ein Knaller ist ein
    //    EREIGNIS, und das Ereignis ist das Gaswegnehmen bei Drehzahl.
    //
    //    NICHT WAEHREND EINES GANGWECHSELS, und das war der Fehler hinter dem gemeldeten
    //    Klicken: in 40-physics.js steht engineLoad = isShifting ? 0 : throttle, also faellt
    //    die Last bei JEDEM Gangwechsel auf null. Ein bis vier Rauschstoesse kurz
    //    hintereinander sind ein Klicken - und beim Runterschalten mit hoher Drehzahl waren
    //    es die meisten, weil ihre Zahl mit rpmFrac waechst.
    //
    //    Der Lastabfall beim Schalten ist die Zuendunterbrechung und kein Gaswegnehmen. Fuer
    //    den Schaltvorgang gibt es den Schaltknall darunter, und der ist EINER.
    let knaller = 0, knallStaerke = 0;
    if (dLast < -0.15 && rpmFrac > 0.4 && knallStark > 0.02 && !st.isShifting) {
      knaller = 1 + Math.floor(3 * knallStark * rpmFrac);
      knallStaerke = (0.05 + 0.16 * knallStark * rpmFrac) * knallVolume;
    }

    // 3b. Ausroll-Burble (v1.0.44): ein Auspuff knallt nicht nur beim Gaswegnehmen, sondern
    //     auch im Schub bei Drehzahl - das Gemisch verbrennt im Rohr. Damit es kein
    //     Maschinengewehr wird, feuert es hoechstens alle ~0,45 s und nur, wenn die Last
    //     schon unten ist (Schub), die Drehzahl hoch ist und kein Gangwechsel laeuft. Der
    //     Abfallknaller oben bleibt das lautere Ereignis, das Burble das leisere Dauerfeuer.
    xs.ausrollCd = (xs.ausrollCd || 0) - Math.max(0, dt || 0);
    if (load < 0.08 && rpmFrac > 0.5 && knallStark > 0.02
        && !st.isShifting && xs.ausrollCd <= 0) {
      knaller += 1;
      knallStaerke += (0.03 + 0.05 * knallStark * rpmFrac) * knallVolume;
      xs.ausrollCd = 0.45;
    }

    // 4. Schaltknall: die FLANKE von isShifting, und nur unter Last. Ein sequenzielles
    //    Getriebe knallt beim Hochschalten unter Vollgas - beim Ausrollen nicht.
    const flanke = st.isShifting && !xs.schaltAn;
    // v1.1.3: auch beim Runterschalten (Gang kleiner als beim letzten Takt) ein Knall, leiser.
    const runter = flanke && xs.letzterGang !== undefined && (st.currentGear || 0) < xs.letzterGang;
    // v1.2.24: im neuen Schaltklang knallt das Runterschalten so tief wie das Hochschalten unter Last.
    const schaltKnall = (flanke && (load > 0.45 || (runter && !schaltKlangAlt))) ? (0.13 + 0.1 * knallStark) * knallVolume
      : runter ? (0.07 + 0.06 * knallStark) * knallVolume : 0;
    xs.schaltAn = !!st.isShifting;
    xs.letzterGang = st.currentGear || 0;

    // 5. Getriebeheulen. RADdrehzahl mal Uebersetzung und nicht rpm: ein geradverzahntes
    //    Renngetriebe heult mit der Zahneingriffsfrequenz. Die Zahnzahl kennt dieses Modell
    //    nicht, also ist der Faktor GEWAEHLT - bei Vmax im letzten Gang knapp 2 kHz.
    const cfg = physEngine.config;
    const vAnteil = Math.min(1, Math.abs(st.speedKmh || 0) / Math.max(0.01, cfg.topSpeedKmh));
    const gang = Math.max(0, Math.min(cfg.gears.length - 1, st.currentGear || 0));
    const uebs = cfg.gears[gang] ? cfg.gears[gang].ratio / Math.max(0.01, cfg.ratioRef) : 1;
    const whineHz = 140 + 1850 * vAnteil * Math.min(2.2, uebs);
    // Leise: es soll UNTER dem Motor liegen und nicht neben ihm.
    // v1.6.114 GEMELDET: "beim Motorsound ist ein nerviges Pfeifen, bitte entfernen". Das Getriebesingen (Saegezahn bis
    // ~4 kHz, mit dem Tempo) ist in der virtuellen Fahrt aus; beim echten Fahren bleibt es (Optionen > Ton > Extras).
    const whineGain = (vAnteil > 0.03 && !(typeof vfAktiv === 'function' && vfAktiv())) ? 0.028 * (0.4 + 0.6 * load) : 0;

    // 6. Der Lader. Ein Ladedruck baut sich AUF und faellt nicht mit dem Gas zusammen -
    //    genau diese Verzoegerung ist das Turboloch, und ohne sie klingt es nach Sirene.
    let pfeifHz = 2000, pfeifGain = 0, abblasen = 0;
    if (xs.turbo) {
      // DER DRUCK VOR DEM ABBAU entscheidet ueber das Abblasen. Ein Wastegate laesst den
      // Druck heraus, der beim Gaswegnehmen NOCH DA WAR - nicht den Rest, der nach einem
      // Takt Abbau uebrig ist. Bei 0,45 s Zeitkonstante und einem groben Takt ist der Rest
      // schon zu klein, und dann blaest nichts ab: genau so hat der Test es gefunden.
      const bVor = xs.ladedruck;
      const ziel = Math.max(0, Math.min(1, load * (0.35 + 0.65 * rpmFrac)));
      xs.ladedruck += (ziel - xs.ladedruck) * (1 - Math.exp(-Math.max(0, dt) / 0.45));
      const b = xs.ladedruck;
      // v0.9.46: bis 5,8 kHz statt 7. Die Referenz (ein M4-GT3-Lader, nur lokal vermessen)
      // pfeift unter vollem Druck bei 5,7 kHz; darueber wurde es duenn und spitz.
      pfeifHz = 2000 + 3800 * b;
      // Leiser als der frueher hier stehende Sinus: Bandpass-Rauschen traegt Energie
      // ueber eine Bandbreite und nicht auf einer Linie, klingt bei gleicher Verstaerkung
      // also lauter.
      pfeifGain = 0.032 * b * b;
      // Und auch das Abblasen nicht beim Schalten: derselbe falsche Ausloeser wie beim
      // Knaller, dazu mit 34 Hz Rechteck moduliert - das war der zweite Teil des Klickens.
      if (dLast < -0.2 && bVor > 0.25 && !st.isShifting) abblasen = 0.05 + 0.09 * bVor;
    } else {
      xs.ladedruck = 0;
    }

    // 7. Abrollgeraeusch: Tempo allein, kein Gas. Heller mit dem Tempo, weil Profil und
    //    Fahrtwind mit ihm nach oben wandern, und lauter mit gut der 1,3. Potenz - im Stand
    //    nichts, bei Schritttempo kaum etwas, bei Vmax ein Bett unter dem Motor.
    const rollHz = 400 + 2600 * vAnteil;
    const rollGain = vAnteil > 0.03 ? 0.034 * Math.pow(vAnteil, 1.3) : 0;

    return { aus: false, tonHz, cutTiefe, addGain: 1, whineHz, whineGain,
             pfeifHz, pfeifGain, rollHz, rollGain, knaller, knallStaerke, schaltKnall, abblasen,
             ladedruck: xs.ladedruck, dLast };
  }

  // Der Takt: er LEGT die Werte an die Knoten und rechnet keinen einzigen selbst.
  // Gerufen aus updateEngineSound(), also VOR dem fruehen Ausstieg des Schleifenzweigs -
  // die sechs gelten in beiden Tonarten.
  function extrasTick(st, load) {
    if (!audioCtx) return;
    xBus();
    const now = Date.now();
    const dt = xs.letzterTakt ? Math.min(0.25, (now - xs.letzterTakt) / 1000) : 0.045;
    xs.letzterTakt = now;
    const w = extrasWerte(st, load, dt);
    const t = audioCtx.currentTime;
    // v2.0.9: beim live gerechneten Motor gehoeren Helligkeit nach Last, Begrenzer und Knaller zum Motor selbst. Lader,
    // Abblasen und Abrollen kommen weiter von hier.
    const live = !!sampleEngine.kern;
    xs.ton.frequency.setTargetAtTime(tonHz(audioCtx, live ? 20000 : w.tonHz), t, 0.08);
    xs.lfoTiefe.gain.setTargetAtTime(live ? 0 : w.cutTiefe, t, 0.02);
    xs.add.gain.setTargetAtTime(w.addGain, t, 0.05);
    xs.whine.frequency.setTargetAtTime(tonHz(audioCtx, w.whineHz), t, 0.05);
    xs.whineFilter.frequency.setTargetAtTime(tonHz(audioCtx, w.whineHz), t, 0.05);
    xs.whineGain.gain.setTargetAtTime(w.whineGain, t, 0.08);
    xs.pfeif.frequency.setTargetAtTime(tonHz(audioCtx, w.pfeifHz), t, 0.06);
    xs.pfeifGain.gain.setTargetAtTime(w.pfeifGain, t, 0.08);
    xs.roll.frequency.setTargetAtTime(tonHz(audioCtx, w.rollHz), t, 0.15);
    xs.rollGain.gain.setTargetAtTime(bodenDa() ? 0 : w.rollGain, t, 0.15);   // v2.1.9: das Abrollen kommt aus Aufnahmen (80k)
    if (w.aus) return;
    if (!live) for (let i = 0; i < w.knaller; i++) xKnall(w.knallStaerke, Math.random() * 0.22);
    if (w.schaltKnall && !live) xKnall(w.schaltKnall, 0.012);
    if (w.abblasen) xAbblasen(w.abblasen);
  }

  // DER SCHALTER STEHT HIER und nicht oben bei den anderen Tonschaltern, und das ist keine
  // Ordnungsfrage: extrasOn ist ein let in diesem Abschnitt, und eine Zuweisung von weiter
  // OBEN in derselben Datei laeuft in seine temporale Todeszone. Der Wurf nimmt die ganze
  // IIFE mit - danach fehlt OMEGA_TEST, der Selbsttest zeigt null Zeilen, und der Sendetakt
  // spammt die Konsole mit einem ANDEREN Todeszonenfehler zu, weil auch 30-input.js nie
  // durchgelaufen ist. Genau so ist es mir hier passiert.
  if ($('setting-engine-extras')) {
    extrasOn = $('setting-engine-extras').checked;
    $('setting-engine-extras').addEventListener('change', (e) => { extrasOn = e.target.checked; });
  }
  if ($('setting-knall-volume')) {
    knallVolume = +$('setting-knall-volume').value;
    const knallVal = $('setting-knall-volume-val');
    // v1.1.3: die Anzeige lief beim Schieben nicht mit.
    const aus = () => {
      knallVolume = +$('setting-knall-volume').value;
      if (knallVal) knallVal.textContent = Math.round(knallVolume * 100) + '%';
    };
    $('setting-knall-volume').addEventListener('input', aus);
    $('setting-knall-volume').addEventListener('change', aus);
    // Anzeige in Prozent, wie die uebrigen Regler.
    if (knallVal) knallVal.textContent = Math.round(knallVolume * 100) + '%';
  }

  // ---- STARTANSAGE: "Gentlemen, start your engines" (v1.6.46, aus gnen54s Startampel-Zweig, 67061f7) ----
  // Beim Start-Knopf im Fenster "Bringe die Autos in Position" (raceGridStart, 70-race.js) und an der Startampel der
  // virtuellen Fahrt. IMMER ENGLISCH: ein feststehender Ruf (Indianapolis), eine deutsche Stimme spricht ihn falsch aus.
  // `beginn` wird gerufen, sobald die Ansage wirklich zu hoeren ist (Chrome/Android meldet onstart nicht immer, deshalb
  // zusaetzlich speechSynthesis.speaking). Die Stimme wird beim Oeffnen des Fensters vorgewaermt (sonst kaeme der Satz
  // beim ersten Start erst nach der Ampel).
  const START_ANSAGE = 'Gentlemen, start your engines';
  let startAnsageAktuell = null, startAnsageWarm = false;
  function startAnsageEnglisch() {
    const st = window.speechSynthesis && window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    return st.find((v) => /^en[-_]US/i.test(v.lang)) || st.find((v) => /^en/i.test(v.lang)) || null;
  }
  function startAnsageVorwaermen() {
    if (startAnsageWarm || !ansageAn.start || !soundEnabled || !('speechSynthesis' in window)) return;
    startAnsageWarm = true;
    try { window.speechSynthesis.getVoices(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'en-US'; window.speechSynthesis.speak(u); } catch (e) { /* egal */ }
  }
  function startAnsageSprechen(beginn) {
    if (!ansageAn.start || !soundEnabled || !('speechSynthesis' in window)) return false;
    try {
      const u = new SpeechSynthesisUtterance(START_ANSAGE);
      startAnsageAktuell = u;
      u.lang = 'en-US'; u.rate = 0.95;
      const en = startAnsageEnglisch();
      if (en) u.voice = en;
      if (beginn) {
        let einmal = false, abfrage = null;
        const los = () => { if (abfrage) { clearInterval(abfrage); abfrage = null; } if (!einmal) { einmal = true; beginn(); } };
        u.onstart = los; u.onerror = los;
        abfrage = setInterval(() => { try { if (window.speechSynthesis.speaking) los(); } catch (e) { los(); } }, 100);
        setTimeout(() => { if (abfrage) { clearInterval(abfrage); abfrage = null; } }, 15000);
      }
      u.onend = () => { if (startAnsageAktuell === u) startAnsageAktuell = null; };
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  }
  function updateEngineSound(throttleMagnitude) {
    if (!soundEnabled || !engineOsc) return;
    klangraumTakt(physicsEnabled ? Math.min(1, Math.abs(physEngine.state.speedKmh || 0) / Math.max(0.01, physEngine.config.topSpeedKmh)) : Math.abs(throttleMagnitude || 0));   // v2.1.6 (80i)
    boxKlangTakt();   // v2.1.6 (80j): Radwechsel nach dem Fortschritt, Stopps der Gegner nach der Uhr
    bodenWetterTakt();   // v2.1.9 (80k): Boden, Regen, Wind
    // v1.6.27 (Issue #15): Der RC Stunt Copter hat keinen Motor, nur den Rotor-Ton (vfHubTon). Der
    // Motor-Ton darf dann weder laufen noch weiterspielen, auch wenn dieser Takt ihn treibt (W drueckt
    // im Helikopter das Gas, und ohne den Ausstieg hoerte man den Motor-Ton mitlaufen).
    // v1.7.6: RC DRIFT hat statt des Motors den Brushless-Ton (vfRcTon, 60d-virtuell.js).
    if (typeof VF !== 'undefined' && VF && (VF.hubschrauber || (VF.aktiv && typeof vfHandling === 'function' && vfHandling() === 'rcdrift')) && audioCtx) {
      const t = audioCtx.currentTime;
      engineGain.gain.setTargetAtTime(0, t, 0.05);
      if (sampleEngine && sampleEngine.master) sampleEngine.master.gain.setTargetAtTime(0, t, 0.05);
      return;
    }
    const st = physEngine.state, p = soundProfile;
    let pitchNorm, load;
    if (physicsEnabled) {
      pitchNorm = anzRpmFrac(st);   // v1.8.12: Pacejka virtuell: Tonhoehe zur angezeigten Drehzahl
      load = st.engineLoad;
    } else {
      pitchNorm = load = Math.abs(throttleMagnitude); // raw mode: unchanged behaviour
    }
    // RPM never drops below idle, so without this the engine would hum forever after load.
    const busy = load > 0.01 || st.virtualSpeed > 0.01;
    const now = Date.now();
    if (busy) engineIdleSince = null;
    else if (engineIdleSince === null) engineIdleSince = now;
    const silent = !busy && engineIdleSince !== null && now - engineIdleSince > 4000;

    // Sample engine takes over when a car is loaded and playing; the oscillator path below
    // stays intact as the fallback for the synthetic profiles and for missing audio/.
    // Squeal only under real braking above walking pace, so it does not chirp on every
    // light touch of the trigger.
    // v1.6.83: in der virtuellen Fahrt kein Bremsenquietschen (hoher Ton, BESTELLT "nimm das hohe Quietschen raus").
    const vfFuerBremse = typeof vfAktiv === 'function' && vfAktiv();
    const brakeAmt = (physicsEnabled && !vfFuerBremse && st.speedKmh > physEngine.config.topSpeedKmh * 0.12)
      ? Math.max(0, Math.min(1, (Math.max(0, -throttleY) - 0.25) / 0.55)) : 0;
    setBrakeSqueal(reifenDa() ? 0 : brakeAmt);   // v2.1.9: Beläge, ABS und das Quietschen beim Anhalten macht 80l, sobald die Aufnahmen da sind
    // Der Reibkreis-Querbedarf treibt es. Er steht im Zustand, weil er hier gebraucht wird.
    // Im Pacejka-Modus zusaetzlich aus der Ausnutzung der staerker belasteten Achse: 1 ist
    // dort der Scheitel, und 0,8 bildet ihn auf eine halbe Lautstaerke ab (Schwelle 0,6,
    // voll bei 1,0). Wer ueber den Scheitel schiebt oder rutscht, HOERT es also.
    const pst = physEngine.state;
    const pacQuietsch = physEngine.config.pacejka
      ? Math.max(pst.pacNutzV || 0, pst.pacNutzH || 0) * 0.8 : 0;
    // v1.5.155: In der virtuellen Fahrt treibt der echte Schraeglauf der Achsen (vfDynamik) das
    // Reifenquietschen - physEngine.state.vfNutzung, 0..~1, 1 = am Scheitel der Reifenkurve
    // (max. Seitenkraft), darueber rutscht die Achse (Unter-/Uebersteuern). Der Eingabe-basierte
    // latUse des Einspurmodells faengt das Rutschen nicht und wuerde auch bei normalem Kurven
    // faden quietschen. Ausserhalb der virtuellen Fahrt bleibt alles wie bisher.
    const vfAktivJetzt = typeof vfAktiv === 'function' && vfAktiv();
    // v1.6.91 BESTELLT: "in virtual driving with drift mode, disable the tyre screeching sound."
    // Im Fahrgefuehl Drift liegt das Auto die ganze Zeit quer, der Schraeglauf ist also dauerhaft
    // ueber der Schwelle - das Quietschen waere ein Dauergeraeusch, kein Signal. Darum ist es im
    // Drift komplett aus (kein Ton, kein Rumpeln).
    const vfDriftJetzt = vfAktivJetzt && typeof vfIstDrift === 'function' && vfIstDrift();
    // v1.6.114 BESTELLT: "im virtuellen Fahren komplett das Reifenquietschen ausschalten" - in jedem Fahrgefuehl,
    // auch kein Quietsch-Rumpeln. (vfDriftJetzt bleibt fuer die Lesbarkeit der Geschichte stehen.)
    if (vfAktivJetzt || vfDriftJetzt) { tyreVfGlatt = 0; tyreVfAt = 0; setTyreSqueal(0); }
    else {
      tyreVfGlatt = 0; tyreVfAt = 0; const q = Math.max(pst.latUse || 0, pacQuietsch);
      if (reifenDa()) { quietschRuetteln(q); setTyreSqueal(0); } else setTyreSqueal(q);   // v2.1.9: das Rütteln bleibt, den Ton macht 80l
    }
    // v1.8.13: Quietschen je Reifen nur im virtuellen LibreCorsa (dort liefert das Zweispurmodell den Schlupf je Rad).
    {
      const lcAn = vfAktivJetzt && typeof vfHandling === 'function' && vfHandling() === 'librecorsa' && VF.dyn && VF.dyn.rad
        && !(typeof rennPauseAktiv === 'function' && rennPauseAktiv());
      if (lcAn && !reifenDa() && reifenVirtuell() !== 'aus') lcQuietschTick(VF.dyn.rad, VF.abseits ? 'gras' : (VF.kerbJetzt ? 'kerb' : 'bahn'));
      else lcQuietschStopp();
    }
    // Neben der Bahn: nur auf der Bahn messbar (Schiene meldet 0xff), lauter mit dem Tempo.
    const neben = typeof trackMode !== 'undefined' && trackMode === 'on'
      && typeof abseitsJetzt === 'function' && abseitsJetzt();
    setOffroad(neben ? Math.min(1, Math.abs(st.speedKmh) / (physEngine.config.topSpeedKmh * 0.5)) : 0);

    // VOR dem fruehen Ausstieg: die Zusaetze gelten in beiden Tonarten, nicht nur im
    // Schleifenzweig.
    if (physicsEnabled) extrasTick(st, load);

    // DIE DREHZAHL DES MOTORS, nicht die der Physik - siehe motorDrehzahl().
    if (sampleEngine.nodes && physicsEnabled) {
      const M = boxMotor(motorDrehzahl(st), load, silent);   // v2.1.6: beim Tanken steht der Motor (80j)
      updateSampleEngine(M.rpm, M.load, M.silent);
      return;
    }

    const freq = p.baseFreq + Math.max(0, Math.min(1, pitchNorm)) * p.freqSpan;
    let gain = p.gainBase * (0.35 + 0.65 * pitchNorm) + load * p.gainSpan;
    if (st.onLimiter) gain *= 0.75 + 0.25 * Math.sign(Math.sin(now / 18)); // limiter flutter
    const lcTcS = vfAktivJetzt && typeof vfHandling === 'function' && vfHandling() === 'librecorsa' && VF.dyn ? (VF.dyn.tcAktiv || 0) : 0;
    if (lcTcS > 0.14) gain *= 1 - 0.30 * lcTcS * (0.5 + 0.5 * Math.sin(now * 0.145)); // v1.8.273 ACC TC ignition-cut stutter
    if (silent) gain = 0;
    const t = audioCtx.currentTime;
    engineOsc.frequency.setTargetAtTime(freq, t, 0.03); // 0.03: don't smear the shift drop
    engineGain.gain.setTargetAtTime(gain, t, 0.05);
  }

  // Short synthesized impact: a burst of white noise through a fast decay envelope.
  const crashPufferCache = {};
  function playCrashSound(pegel) {
    if (!soundEnabled || !audioCtx) return;
    const dur = 0.45;
    // v1.7.116: den Rauschpuffer je Abtastrate einmal anlegen statt bei jedem Crash neu zu fuellen.
    let buffer = crashPufferCache[audioCtx.sampleRate];
    if (!buffer) {
      buffer = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * dur), audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / data.length); // noise, decaying
      }
      crashPufferCache[audioCtx.sampleRate] = buffer;
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const g = audioCtx.createGain();
    const t = audioCtx.currentTime;
    g.gain.setValueAtTime(Math.max(0.08, Math.min(0.95, pegel === undefined ? 0.5 : pegel)), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(tonHz(audioCtx, 1200), t);
    src.connect(lp).connect(g).connect(tonZiel('chassis'));
    src.start();
    src.stop(t + dur);
  }

  let hudToastTimer = null;
  function showHudToast(msg) {
    const el = $('hud-toast');
    if (!el) return;
    el.textContent = msg;
    clearTimeout(hudToastTimer);
    if (msg) hudToastTimer = setTimeout(() => { el.textContent = ''; }, 1500);
  }

  refreshTrackPreview();

