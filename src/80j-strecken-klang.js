  // =========================================================================
  // STRECKENKLANG (v2.1.6, WIP): Boxenstopp, Crash, Fanfare, Glocke, Flugzeuge und Hubschrauber aus echten Aufnahmen
  // =========================================================================
  // BESTELLT (28.12.2026): "alle anderen Sounds klingen noch nicht gut (Pitstop, Fanfaren, Crash, Flugzeuge und Hubschrauber). Bitte
  // verbessern. Pitstop sollte gut hörbar sein wenn er beginnt und aufhört aber nur realistische Sounds, die man auf einer echten
  // Rennstrecke erwarten würde."
  //
  // Die Klänge baut tools/strecken_klang.py aus gemeinfreien Aufnahmen (Quellen in audio/CREDITS.md), die Liste steht in
  // audio/strecke.json. Diese Datei sagt, WANN welcher Klang kommt, wie laut und von wo. Geladen wird im Hintergrund, nach Motor und
  // Schaltgeräusch; solange eine Datei fehlt (oder in einem alten audio/ gar nicht da ist), gilt der bisherige Ton.
  var SK = { ctx: null, info: null, infoP: null, fehltBis: 0, puffer: {}, laedt: {}, staende: {}, luft: {}, crash: { ab: 0, ms: 0, letzter: {} }, schleif: null, flare: 0 };

  // ---- Laden ----------------------------------------------------------------------------------------------------------------
  function skFrisch() {   // neuer Tonkontext: alles, was an ihm hing, gilt nicht mehr
    if (SK.ctx === audioCtx) return;
    SK.ctx = audioCtx; SK.puffer = {}; SK.laedt = {}; SK.staende = {}; SK.luft = {}; SK.schleif = null;
  }
  function skKatalog() {
    if (SK.info) return Promise.resolve(SK.info);
    if (SK.infoP) return SK.infoP;
    if (Date.now() < SK.fehltBis) return Promise.resolve(null);
    return SK.infoP = fetch('audio/strecke.json', { cache: 'reload' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((j) => (SK.info = j)).catch(() => { SK.infoP = null; SK.fehltBis = Date.now() + 60000; return null; });
  }
  // was: Gruppe ('box', 'crash', 'fanfare', 'glocke', 'flug') oder Liste von Namen. Höchstens drei Dateien gleichzeitig.
  async function skLaden(was) {
    if (!audioCtx || typeof fetch !== 'function' || (typeof tonKannOgg === 'function' && !tonKannOgg())) return false;
    skFrisch();
    const c = audioCtx, kat = await skKatalog();
    if (!kat || SK.ctx !== c) return false;
    const datei = {}; for (const g of Object.keys(kat)) for (const n of Object.keys(kat[g])) datei[n] = kat[g][n].file;
    const namen = (Array.isArray(was) ? was : Object.keys(kat[was] || {})).filter((n) => datei[n]);
    let i = 0;
    const holen = (n) => SK.laedt[n] || (SK.laedt[n] = fetch('audio/' + datei[n]).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
      .then((b) => c.decodeAudioData(b)).then((b) => { if (SK.ctx === c) SK.puffer[n] = b; }).catch(() => { delete SK.laedt[n]; }));
    const reihe = async () => { while (i < namen.length) await holen(namen[i++]); };
    await Promise.all([reihe(), reihe(), reihe()]);
    return namen.every((n) => !!SK.puffer[n]);
  }
  // Nach den Grundgeräuschen (80-sound.js): was beim Fahren jederzeit vorkommen kann.
  async function streckenKlangLaden() {
    for (const g of ['crash', 'boden', 'reifen', 'box', 'glocke', 'fanfare']) await skLaden(g);
  }
  function skDa(n) { return !!SK && SK.ctx === audioCtx && !!SK.puffer[n]; }

  // ---- Spielen ----------------------------------------------------------------------------------------------------------------
  const skZufall = (a, b) => a + (b - a) * Math.random();
  // Wo hört man eine Stelle der Strecke? Vom eigenen Auto oder von der Kamera am Rand aus (klangraumOhr).
  function skHoeren(x, y) {
    const o = klangraumOhr() || { x: VF.x, y: VF.y, h: VF.h || 0 }, E = VF_EINHEITEN_JE_M / klangZoom(), dx = (x - o.x) / E, dy = (y - o.y) / E, d = Math.hypot(dx, dy), h = o.h * Math.PI / 180, s = Math.sin(h), c = Math.cos(h);
    return { d, rechts: dx * c + dy * s, vorn: dx * s - dy * c, laut: Math.pow(6 / Math.max(6, d), 1.05), hz: Math.max(900, Math.min(20000, 17000 * Math.pow(14 / Math.max(14, d), 0.9))) };
  }
  // Der Weg zum Ohr. o.am = Stelle am eigenen Auto [x rechts, y oben, z hinten] in Metern vom Kopf des Fahrers aus: im Cockpit ein fester
  // Platz um den Kopf (HRTF), sonst links/rechts. o.welt = () => ({x, y}): eine Stelle der Strecke, mit Entfernung. Sonst o.seite (-1..1).
  function skWeg(o) {
    const c = audioCtx, ziel = tonZiel(o.art || 'fx'), g = c.createGain(), R = KR, W = { g, teile: [g] };
    let z = g;
    if (o.welt) { W.f = c.createBiquadFilter(); W.f.type = 'lowpass'; W.f.frequency.value = klangHz(c, 20000); W.l = c.createGain(); z = z.connect(W.f).connect(W.l); W.teile.push(W.f, W.l); }
    if ((o.am || o.welt) && R && R.ctx === c && R.kann && (R.art === 'innen' || R.vr)) { const p = klangPlatz(c, ...(o.am || [0, 0, -3])); z = z.connect(p); W.teile.push(p); if (o.welt) W.ort = p; }
    else if (c.createStereoPanner) { W.p = c.createStereoPanner(); W.p.pan.value = Math.max(-1, Math.min(1, (o.seite || 0) + (o.am ? (o.am[0] - 0.3) * 0.55 : 0))); z = z.connect(W.p); W.teile.push(W.p); }
    z.connect(ziel);
    W.stellen = () => {
      if (!o.welt) return; let H = null; try { const q = o.welt(); H = q && skHoeren(q.x, q.y); } catch (e) { H = null; } if (!H) return;
      const t = c.currentTime, k = W.ab ? 0.05 : 0; W.ab = true; if (W.ort) klangOrt(W.ort, H.rechts / Math.max(1, H.d) * 3, -0.2, -H.vorn / Math.max(1, H.d) * 3, k ? t : undefined);
      if (k) { W.l.gain.setTargetAtTime(H.laut, t, k); W.f.frequency.setTargetAtTime(klangHz(c, H.hz), t, k); if (W.p) W.p.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, H.rechts / Math.max(1.5, H.d))), t, k); }
      else { W.l.gain.value = H.laut; W.f.frequency.value = klangHz(c, H.hz); if (W.p) W.p.pan.value = Math.max(-0.9, Math.min(0.9, H.rechts / Math.max(1.5, H.d))); }
    };
    W.stellen(); W.weg = () => { for (const n of W.teile) { try { n.disconnect(); } catch (e) { /* schon weg */ } } };
    return W;
  }
  // Ein Klang. o: laut, tempo, in (Sekunden bis zum Beginn), an (Einblenden), schleife, ab, dauer (nur dieses Stück der Datei), hz (dumpfer:
  // Tiefpass), dazu der Weg (art, am, welt, seite) oder ein fertiger Weg (weg). Zurück kommt { ende(s) } oder null, wenn es ihn nicht gibt - dann ist der alte Ton dran.
  function skSpiel(name, o) {
    o = o || {}; const b = SK.puffer[name];
    if (!b || !audioCtx || !soundEnabled || SK.ctx !== audioCtx) return null;
    const c = audioCtx, t = c.currentTime + Math.max(0, o.in || 0), q = c.createBufferSource(), g = c.createGain(), laut = o.laut === undefined ? 1 : o.laut, W = o.weg || skWeg(o);
    q.buffer = b; if (o.tempo) q.playbackRate.value = o.tempo; q.loop = !!o.schleife;
    if (o.an) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(laut, t + o.an); } else g.gain.value = laut;
    let f = null; if (o.hz) { f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = klangHz(c, o.hz); q.connect(f).connect(g); } else q.connect(g);
    g.connect(W.g);
    q.onended = () => { try { g.disconnect(); if (f) f.disconnect(); } catch (e) { /* egal */ } if (!o.weg) W.weg(); };
    const ab = o.ab === undefined && o.schleife ? skZufall(0, b.duration * 0.9) : o.ab || 0; if (o.dauer) q.start(t, ab, o.dauer); else q.start(t, ab);
    return { q, g, W, laut, ende(s) { try { if (c.currentTime < t) { g.gain.cancelScheduledValues(0); g.gain.value = 0; q.stop(); return; }   // noch nicht begonnen: bleibt still
      const j = c.currentTime; g.gain.cancelScheduledValues(j); g.gain.setTargetAtTime(0, j, (s || 0.1) / 4); q.stop(j + (s || 0.1) + 0.05); } catch (e) { /* schon aus */ } } };
  }

  // ---- 1. BOXENSTOPP ------------------------------------------------------------------------------------------------------------
  // So klingt ein Stopp an der Rennstrecke: Pressluft hebt das Auto (Klack, Zischen, Anschlag), vier Schlagschrauber lösen und ziehen
  // an, erst hinten, dann vorn, im selben Takt wie das Bild (vfBoxAnim); die Tankkupplung rastet ein und der Sprit rauscht, der Motor ist
  // dabei aus; am Schluss knallt die Luft aus den Hebern und das Auto fällt auf die Räder: losfahren. Stand es auf den Rädern, gibt es
  // zwei Schläge aufs Dach. Keine Signaltöne. Jeder Stand ist für sich: 'p1', 2, 3, 'npc:<id>' (echt), 'vf:<id>' (virtuell).
  const BOX_STELLE = { rad: [[-0.5, -0.6, -1.5], [1.1, -0.6, -1.5], [-0.5, -0.6, 1.3], [1.1, -0.6, 1.3]], heber: [0.3, -0.9, 0.4], tank: [1.1, -0.1, 0.8], haube: [0.3, -0.2, -1.7], dach: [0.3, 0.6, 0] };
  // Anteile am Fenster eines Radpaars, passend zum Bild (pitRadRaus). Beim ersten Paar wartet der Schrauber, bis das Auto steht und steigt:
  // so hört man den Beginn, statt dass beides zugleich losgeht.
  const BOX_FOLGE = [[0.03, 'auf'], [0.21, 'ab'], [0.57, 'an'], [0.66, 'zu']], BOX_ERSTES = { auf: 0.15, ab: 0.28 };
  function boxNeu() { return skDa('box_hoch') && skDa('box_runter') && !pitAlteSignale(); }
  function boxStand(id) { return SK.staende[id] || (SK.staende[id] = { id, hoch: false, unten: 0, an: {}, k: 0, fort: null, laut: 1, seite: typeof id === 'number' && typeof spielerPan === 'function' ? spielerPan(id) : 0, weg: null, motorAus: false }); }
  function boxTon(S, name, stelle, o) {
    const p = Object.assign({ art: 'fx' }, o, { laut: ((o && o.laut) || 1) * S.laut });
    if (S.weg) p.weg = S.weg; else { p.am = stelle; p.seite = S.seite; }
    return skSpiel(name, p);
  }
  function boxHoch(S) { if (S.hoch) return; S.hoch = true; S.hochAb = performance.now(); boxTon(S, 'box_hoch', BOX_STELLE.heber, { art: S.id === 'p1' ? 'chassis' : 'fx' }); }
  function boxRunter(S) { if (!S.hoch) return; S.hoch = false; S.unten = performance.now(); boxTon(S, 'box_runter', BOX_STELLE.heber, { art: S.id === 'p1' ? 'chassis' : 'fx' }); }
  // Reifenwechsel: a = Fortschritt 0..1. Springt er (Boxen-Minigame), rücken die Geräusche zusammen, statt sich zu überdecken.
  function boxRadTakt(S, a) {
    const n = PIT_RAD_PAARE.length; let spaeter = 0;
    while (S.k < n * BOX_FOLGE.length) {
      const paar = Math.floor(S.k / BOX_FOLGE.length), [u, was] = BOX_FOLGE[S.k % BOX_FOLGE.length];
      if (a < (paar + (!paar && BOX_ERSTES[was] || u)) / n) return;
      S.k++;
      const raeder = Math.random() < 0.5 ? PIT_RAD_PAARE[paar] : [...PIT_RAD_PAARE[paar]].reverse();
      raeder.forEach((r, i) => {
        const wo = BOX_STELLE.rad[r], ab = spaeter + (i ? skZufall(0.05, 0.16) : 0), v = r % 2;
        if (was === 'auf') boxTon(S, 'box_schrauber_auf_' + v, wo, { in: ab, laut: 0.7, tempo: skZufall(0.96, 1.05) });
        else if (was === 'zu') boxTon(S, 'box_schrauber_zu_' + v, wo, { in: ab, laut: 0.7, tempo: skZufall(0.96, 1.05) });
        else boxTon(S, was === 'ab' ? 'box_rad_ab' : 'box_rad_an', wo, { in: ab, laut: 0.8, tempo: skZufall(0.94, 1.08), art: S.id === 'p1' ? 'chassis' : 'fx' });
      });
      spaeter += 0.09;
    }
  }
  // Eine Arbeit beginnt oder endet. was: 'wrench' | 'fuel' | 'repair' wie PIT_LOOP_SPEC, dazu 'leer' (nichts zu tun: die Crew sieht nach).
  // fort: Fortschritt des Reifenwechsels als Funktion. true = der neue Klang spielt.
  function boxKlang(id, was, an, fort) {
    if (an ? !boxNeu() || !soundEnabled : !SK || !SK.staende[id]) return false;
    const S = boxStand(id);
    if (!!S.an[was] === !!an) return true;
    if (an) {
      const erstes = !S.hoch && !Object.keys(S.an).some((k) => S.an[k]);
      if (was === 'wrench' || was === 'leer') { boxHoch(S); S.k = 0; S.fort = fort || null; S.an[was] = true; }
      else if (was === 'fuel') {
        const w = erstes ? 0 : 0.35; boxTon(S, 'box_tank_an', BOX_STELLE.tank, { in: w });
        S.an.fuel = boxTon(S, 'box_tank', BOX_STELLE.tank, { in: w + 0.7, an: 0.4, schleife: true, laut: 0.9 }) || true; S.motorAus = true;
      } else {
        const w = erstes ? 0 : 0.9; boxTon(S, 'box_haube_auf', BOX_STELLE.haube, { in: w, laut: 1.2 });
        S.an.repair = boxTon(S, 'box_reparatur', BOX_STELLE.haube, { in: w + 0.75, an: 0.1, schleife: true, laut: 0.85 }) || true;
      }
    } else {
      const L = S.an[was]; S.an[was] = null;
      if (L && L.ende) L.ende(0.12);
      if (was === 'fuel') boxTon(S, 'box_tank_ab', BOX_STELLE.tank, {});
      else if (was === 'repair') boxTon(S, 'box_haube_zu', BOX_STELLE.haube, {});
      else { S.fort = null; if (!S.bisEnde && !S.an.wrench && !S.an.leer) boxRunter(S); }
    }
    return true;
  }
  // Fertig, losfahren: das Auto fällt von den Hebern (oder ist es gerade), sonst zwei Schläge aufs Dach. War der Motor aus, springt er an.
  function boxFertig(id) {
    if (!boxNeu() || !soundEnabled) return false;
    const S = boxStand(id); for (const k of Object.keys(S.an)) if (S.an[k]) boxKlang(id, k, false);
    if (S.hoch) boxRunter(S); else if (performance.now() - S.unten > 900) boxTon(S, 'box_klaps', BOX_STELLE.dach, { art: S.id === 'p1' ? 'chassis' : 'fx' });
    if (S.motorAus && id === 'p1') boxAnlassen();
    S.motorAus = false;
    return true;
  }
  // Der Motor springt an und dreht einmal hoch (boxMotor). Danach läuft er im Leerlauf, statt gleich wieder als abgestellt zu gelten.
  function boxAnlassen() { SK.flare = performance.now(); engineIdleSince = null; }
  // Losgefahren oder abgebrochen: steht es noch oben, fällt es jetzt.
  function boxRaus(id) {
    const S = SK && SK.staende[id]; if (!S) return boxNeu();
    for (const k of Object.keys(S.an)) if (S.an[k]) boxKlang(id, k, false);
    boxRunter(S); if (S.motorAus && id === 'p1') boxAnlassen(); S.motorAus = false;
    return boxNeu();
  }
  // Der Stopp eines Gegners läuft nach der Uhr. o: { dauer, reifenS, tankS, seite, laut, ort: () => ({x, y}), bisEnde: erst beim Losfahren ablassen }
  function boxNpc(id, an, o) {
    if (!an) { const S = SK.staende[id]; if (!S) return false; boxRaus(id); S.endeAb = performance.now(); return true; }
    if (!boxNeu() || !soundEnabled) return false;
    const alt = SK.staende[id]; if (alt && alt.weg) alt.weg.weg(); delete SK.staende[id];
    const S = boxStand(id), t0 = rennZeitJetzt(); S.laut = o.laut === undefined ? 0.6 : o.laut; S.seite = o.seite || 0; S.bisEnde = !!o.bisEnde; S.uhr = { t0, tankS: o.tankS || 0, reifenS: o.reifenS || 0, ende: (o.dauer || 60) + 3 };
    if (o.ort) S.weg = skWeg({ art: 'umgebung', welt: o.ort });
    if (o.reifenS > 0) boxKlang(id, 'wrench', true, () => (rennZeitJetzt() - t0) / 1000 / o.reifenS); else if (!(o.tankS > 0)) boxKlang(id, 'leer', true);
    if (o.tankS > 0.4) boxKlang(id, 'fuel', true);
    return true;
  }
  // Alles aus: Ton abgeschaltet, virtuelle Fahrt beendet (praefix 'vf:').
  function boxStille(praefix) {
    if (!SK) return;
    for (const id of Object.keys(SK.staende)) {
      if (praefix && id.indexOf(praefix) !== 0) continue;
      const S = SK.staende[id]; delete SK.staende[id]; for (const k of Object.keys(S.an)) if (S.an[k] && S.an[k].ende) S.an[k].ende(0.05);
      if (S.weg) setTimeout(() => S.weg.weg(), 200);
    }
  }
  // Der Takt (45 ms, updateEngineSound): Räder nach dem Fortschritt, Gegner nach der Uhr, Entfernung nachführen, Verlassenes abräumen.
  function boxKlangTakt() {
    const jetzt = performance.now();
    for (const id of Object.keys(SK.staende)) {
      const S = SK.staende[id];
      if (S.weg) S.weg.stellen();
      if (S.uhr && !S.endeAb) {
        const t = (rennZeitJetzt() - S.uhr.t0) / 1000;
        if (S.an.fuel && t >= S.uhr.tankS) boxKlang(id, 'fuel', false);
        if (S.an.wrench && t >= S.uhr.reifenS) boxKlang(id, 'wrench', false);
        if (t > S.uhr.ende) boxNpc(id, false);   // niemand hat das Ende gemeldet (Rennen neu gestartet)
      }
      if (S.an.wrench && S.fort) { let a = 0; try { a = S.fort(); } catch (e) { a = 0; } boxRadTakt(S, Math.max(0, Math.min(1, a || 0))); }
      if (S.endeAb && jetzt - S.endeAb > 4000) { if (S.weg) S.weg.weg(); delete SK.staende[id]; }
    }
  }
  // Boxen-Minigame: richtig = der Schrauber packt zu (mit jedem Knopf ein wenig höher), falsch = er rutscht ab und fällt hin.
  function boxSpielTon(gut, i) {
    if (!boxNeu()) return false;
    return !!skSpiel(gut ? 'box_spiel_gut' : 'box_spiel_fehler', { art: 'ui', laut: gut ? 0.75 : 0.9, tempo: gut ? 0.94 + 0.05 * (i || 0) : skZufall(0.95, 1.05) });
  }
  // Beim Tanken steht der Motor, wie es die Regeln in WEC und GT3 verlangen (abschaltbar: Optionen, Ton).
  function boxMotorAus() {
    const S = SK.staende.p1; if (!S || !S.motorAus) return false;
    const el = $('setting-pit-motor-aus'); if (el && !el.checked) return false;
    return pitState === 'servicing' && !pitReady;
  }
  // Drehzahl, Last und Stille des eigenen Motors rund um den Stopp: aus, und beim Loslassen einmal kräftig hochgedreht.
  function boxMotor(rpm, load, silent) {
    if (boxMotorAus()) return { rpm: 0, load: 0, silent: true };
    const t = SK.flare ? (performance.now() - SK.flare) / 1000 : 9;
    // Ein Motor, der beim Stopp anbleibt, verstummt nicht nach vier Sekunden wie ein abgestelltes Auto.
    if (t > 1.15) return { rpm, load, silent: silent && !(boxNeu() && pitState === 'servicing' && pitServiceStart !== null && rennZeitJetzt() - pitServiceStart < 45000) };
    const b = sampleEngine.band[sampleEngine.car] || {}, leer = b.idle || 1200, voll = b.limiter || 7500, hub = t < 0.08 ? t / 0.08 * 0.12 : t < 0.32 ? 0.12 + 0.36 * (t - 0.08) / 0.24 : 0.48 * Math.exp(-(t - 0.32) / 0.24);
    return { rpm: Math.max(rpm || 0, leer + (voll - leer) * hub), load: Math.max(load || 0, t < 0.32 ? 0.6 : 0), silent: false };
  }
  // Der Tempobegrenzer der Boxengasse: die Elektronik lässt Zündungen aus, sobald das Auto am Limit hängt. Das ist an jeder Rennstrecke
  // das Zeichen dafür, dass einer in die Box kommt. 0..1
  function boxBegrenzer() {
    if (!(limitPit < 1 || limitBoxExit < 1) || pitAlteSignale()) return 0;
    const st = physEngine.state, C = physEngine.config, v = Math.abs(st.speedKmh || 0), grenze = C.topSpeedKmh * Math.min(limitPit, limitBoxExit);
    return throttleY > 0.15 && v > grenze * 0.9 && v < grenze * 1.15 ? 1 : 0;
  }

  // ---- 2. CRASH -------------------------------------------------------------------------------------------------------------------
  // ms: Aufprall in m/s. Drei Stufen (Berührung, Einschlag, Unfall) mit je drei Aufnahmen, dazu Trümmer und Glas, wenn es schwer war.
  // o: { eigen, richtung ('vorn' | 'hinten' | 'seite' | 'links' | 'rechts'), woran ('reifen' | 'baum' | 'schild' | 'schiene'), welt, seite, laut }
  function crashKlang(ms, o) {
    if (!skDa('crash_leicht_0') || !skDa('crash_schwer_0')) return false;
    o = o || {}; const C = o.welt ? SK.crashFern || (SK.crashFern = { ab: 0, ms: 0, letzter: {} }) : SK.crash, jetzt = performance.now(), v = Math.max(0, Number(ms) || 0);
    if (jetzt - C.ab < (v < 2 ? 160 : 90) && v < C.ms * 1.6) return true;   // derselbe Stoß meldet sich oft mehrmals
    C.ab = jetzt; C.ms = v;
    const stufe = v < 2 ? 0 : v < 6 ? 1 : 2, rel = Math.min(1, stufe === 0 ? v / 2 : stufe === 1 ? (v - 2) / 4 : (v - 6) / 10), art = ['leicht', 'mittel', 'schwer'][stufe];
    let nr = Math.floor(Math.random() * 3); if (nr === C.letzter[art]) nr = (nr + 1) % 3; C.letzter[art] = nr;
    const laut = [0.3 + 0.5 * rel, 0.62 + 0.3 * rel, 0.88 + 0.12 * rel][stufe] * (o.laut === undefined ? 1 : o.laut), tempo = skZufall(0.95, 1.07) * (1 - 0.05 * rel);
    const r = o.richtung, wo = o.eigen === false ? null : [r === 'links' ? -0.9 : r === 'rechts' ? 1.5 : 0.3, -0.4, r === 'hinten' ? 2.2 : r === 'links' || r === 'rechts' || r === 'seite' ? 0 : -2.2];
    const W = { art: wo ? 'chassis' : 'fx', am: wo, welt: o.welt, seite: o.seite };
    const weich = o.woran === 'reifen' ? 0.45 : o.woran === 'baum' ? 0.7 : 1;
    if (o.woran === 'baum') skSpiel('laub_durch_' + Math.floor(Math.random() * 3), Object.assign({ laut: Math.min(1.1, 0.4 + 0.1 * v), tempo: skZufall(0.85, 1.1) }, W));   // v2.1.9: die Zweige (80k), sobald sie geladen sind
    if (weich < 1) skSpiel('crash_reifen', Object.assign({ laut: Math.min(1, laut * 1.05), tempo: tempo * (o.woran === 'baum' ? 1.12 : 1) }, W));
    skSpiel('crash_' + art + '_' + nr, Object.assign({ laut: laut * weich, tempo: tempo * (o.woran === 'schild' ? 1.15 : 1) }, W));
    if (v > 4) skSpiel('crash_truemmer_' + (Math.random() < 0.5 ? 0 : 1), Object.assign({ in: skZufall(0.15, 0.4), laut: Math.min(0.9, 0.25 + 0.05 * v) * weich, tempo: skZufall(0.92, 1.1) }, W));
    if (v > 7 && Math.random() < 0.65 && o.woran !== 'reifen') skSpiel('crash_glas_' + (Math.random() < 0.5 ? 0 : 1), Object.assign({ in: skZufall(0.02, 0.09), laut: 0.75, tempo: skZufall(0.92, 1.08) }, W));
    return true;
  }
  // Ein Teil eines zerlegten Fluggeräts schlägt auf: staerke 0..1,4, art 'metall', 'dumpf' oder 'reifen' (Räder setzen auf).
  function crashStueck(staerke, art) {
    if (!skDa('crash_leicht_0') || !skDa('crash_reifen')) return false;
    if (performance.now() - (SK.crash.stueck || 0) < 70) return true;   // viele Teile fallen zugleich
    SK.crash.stueck = performance.now();
    const st = Math.max(0.1, Math.min(1.4, staerke || 0.5)), nr = Math.floor(Math.random() * 3);
    if (art === 'metall') return !!skSpiel('crash_leicht_' + nr, { laut: 0.2 + 0.45 * st, tempo: skZufall(1.1, 1.45), seite: skZufall(-0.3, 0.3) });
    skSpiel('crash_reifen', { laut: 0.3 + 0.45 * st, tempo: skZufall(0.85, 1) * (art === 'reifen' ? 1.15 : 1), seite: skZufall(-0.2, 0.2) });
    if (art === 'reifen') return true;
    return !!skSpiel('crash_leicht_' + nr, { laut: 0.12 + 0.3 * st, tempo: skZufall(0.8, 0.95) });
  }
  // Blech schleift an der Leitplanke: jeder Aufruf hält das Geräusch kurz am Leben, tempo in m/s längs der Planke, seite -1..1.
  function schleifKlang(tempo, seite) {
    if (!skDa('crash_schleifen') || !soundEnabled) return false;
    if (performance.now() - (SK.schleifAt || 0) < 25) return true; SK.schleifAt = performance.now();   // je Rechenschritt gerufen, je Bild genügt
    const c = audioCtx, t = c.currentTime, v = Math.max(0, Math.min(1, (tempo - 1.5) / 25)); let L = SK.schleif;
    if (!L) { if (v <= 0) return true; L = SK.schleif = skSpiel('crash_schleifen', { schleife: true, laut: 0, art: 'chassis', seite: seite || 0 }); if (!L) return false; }
    L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(0.45 + 0.85 * v, t, 0.02); L.g.gain.setTargetAtTime(0, t + 0.12, 0.05); L.q.playbackRate.setTargetAtTime(0.75 + 0.5 * v, t, 0.05);
    clearTimeout(SK.schleifUhr); SK.schleifUhr = setTimeout(() => { if (SK.schleif) { SK.schleif.ende(0.05); SK.schleif = null; } }, 700);
    return true;
  }

  // ---- 3. RENNENDE UND LETZTE RUNDE ----------------------------------------------------------------------------------------------------
  // Blechbläser, Pauken und Becken statt Rechtecktönen, danach jubelt die Tribüne. { noten, dauer } wie bei der alten Fanfare: so lange
  // wartet der Streckensprecher.
  function fanfareKlang(sieg) {
    const n = sieg ? 'fanfare_sieg' : 'fanfare_ziel', F = SK.fanfare; if (!skDa(n)) return null;
    if (F && performance.now() - F.ab < 3000) return F.wert;   // ein Rennende meldet sich mitunter zweimal (Knockout und Rennen)
    if (!skSpiel(n, { art: 'ui', laut: sieg ? 0.68 : 0.75 })) return null;
    skSpiel('jubel', { art: 'ui', laut: sieg ? 0.7 : 0.4, in: sieg ? 2.3 : 0.7 });
    const I = SK.info && SK.info.fanfare && SK.info.fanfare[n]; return (SK.fanfare = { ab: performance.now(), wert: { noten: sieg ? 150 : 60, dauer: I && I.musik || 3 } }).wert;
  }
  // Hat ein Mensch gewonnen? Nach der Ergebnistabelle; allein auf der Strecke gibt es keinen Sieg, nur die Zielflagge.
  function fanfareSieg() {
    try { const r = rennstandErgebnisDaten(), c = r.length > 1 && raceAllCars().find((x) => x.id === r[0].id); return !!c && /^player/.test(c.role); } catch (e) { return false; }
  }
  function glockeKlang() { return !!skSpiel('glocke_letzte', { art: 'ui', laut: 0.85 }); }

  // ---- 4. FLUGZEUGE UND HUBSCHRAUBER ------------------------------------------------------------------------------------------------------
  // Je Gerät zwei Schleifen aus echten Aufnahmen, Leerlauf und Volllast. Beide laufen gleichzeitig und im selben Takt: hz sagt, wie viele
  // Blattschläge (oder Zündungen) je Sekunde zur Drehzahl r (0..1,2) gehören, die Aufnahme wird entsprechend schneller oder langsamer.
  // Vorher kam alles aus einem Synthesizer, der über 3 kHz nichts mehr hatte.
  const LUFT = {
    trainer: { leer: 'flug_trainer_leer', voll: 'flug_trainer_voll', hz: (r) => 44 + 74 * r },
    p51: { leer: 'flug_p51_leer', voll: 'flug_p51_voll', hz: (r) => 36 + 58 * r },
    stunt: { leer: 'flug_stunt_leer', voll: 'flug_stunt_voll', hz: (r) => 42 + 84 * r },
    jet: { leer: 'flug_jet_leer', voll: 'flug_jet_voll', hz: (r) => 64 + 38 * r, traege: 0.35 },
    h135: { leer: 'heli_h135_leer', voll: 'heli_h135_voll', hz: (r) => 26 * r, rotor: 1 },
    rc: { leer: 'heli_rc_leer', voll: 'heli_rc_voll', hz: (r) => 57 * r, rotor: 1 },
    drohne: { voll: 'drohne', hz: (r, g) => 280 + 330 * r + 70 * g, rotor: 0.4 },
  };
  function luftBauen(key, art) {
    const c = audioCtx, D = LUFT[art], L = { art, ctx: c, q: [] }, gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    L.g = gain(0); L.f = c.createBiquadFilter(); L.f.type = 'lowpass'; L.f.frequency.value = klangHz(c, 16000); L.brust = c.createBiquadFilter(); L.brust.type = 'peaking'; L.brust.frequency.value = 130; L.brust.Q.value = 0.7; L.brust.gain.value = 0;
    L.p = c.createStereoPanner ? c.createStereoPanner() : null; const e = L.brust.connect(L.f).connect(L.g); (L.p ? e.connect(L.p) : e).connect(tonZiel('fx'));
    for (const k of ['leer', 'voll']) {
      const n = D[k]; if (!n) continue; const q = c.createBufferSource(), g = gain(0); q.buffer = SK.puffer[n]; q.loop = true; q.connect(g).connect(L.brust); q.start(0, skZufall(0, 1));
      L[k] = { q, g, hz: (SK.info.flug[n] || {}).hz || 100 };
    }
    // Fahrtwind und Abwind
    L.wind = gain(0); L.wf = c.createBiquadFilter(); L.wf.type = 'bandpass'; L.wf.Q.value = 0.5; L.wf.frequency.value = 500; L.wq = c.createBufferSource(); L.wq.buffer = SK.windPuffer && SK.windPuffer.ctx === c ? SK.windPuffer.b : (SK.windPuffer = { ctx: c, b: klangRauschen(c, 2) }).b; L.wq.loop = true;
    L.wq.connect(L.wf).connect(L.wind).connect(L.f); L.wq.start();
    return SK.luft[key] = L;
  }
  // key: Platz ('flug', 'flug2', 'heli', 'heli2'). true = die Aufnahme spielt; false = noch nicht geladen, der alte Ton ist dran.
  function luftTakt(key, art, o) {
    const D = LUFT[art]; if (!D || !audioCtx || !soundEnabled || audioCtx.createPanner === undefined) return false;
    const namen = [D.leer, D.voll].filter(Boolean);
    if (!namen.every(skDa)) {   // zwei Dateien, meist in einem Augenblick da: so lange lieber still als erst der alte Ton
      if (typeof tonKannOgg === 'function' && !tonKannOgg()) return false;
      let L = SK.luftLaedt; if (!L || L.art !== art || L.ctx !== audioCtx) { L = SK.luftLaedt = { art, ctx: audioCtx, ab: performance.now(), fertig: false }; const M = L; skLaden(namen).then(() => { M.fertig = true; }); }
      return !L.fertig && performance.now() - L.ab < 2500;
    }
    let L = SK.luft[key]; if (L && (L.art !== art || L.ctx !== audioCtx)) { luftWeg(key); L = null; } if (!L) L = luftBauen(key, art);
    clearTimeout(L.uhr); L.uhr = 0; const neu = !L.lief; L.lief = true;
    const t = audioCtx.currentTime, z = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : a)), r = z(o.rpm, 0, 1.3), gas = z(o.gas, 0, 1), last = z(o.load, 0, 1.5), tempo = z(o.speed, 0, 1.5), dop = z(o.dop === undefined ? 1 : o.dop, 0.7, 1.4), an = o.active !== 0 && o.active !== false && r > 0.01;
    const hz = D.hz(r, gas) * dop, k = D.traege || 0.06; for (const s of [L.leer, L.voll]) if (s) { const f = z(hz / s.hz, 0.12, 3); if (neu) s.q.playbackRate.value = f; else s.q.playbackRate.setTargetAtTime(f, t, k); }
    let m = z(D.rotor ? 0.45 * r + 0.6 * last : 0.25 * r + 0.85 * gas, 0, 1); m = m * m * (3 - 2 * m);
    if (L.leer) { L.leer.g.gain.setTargetAtTime(Math.cos(m * Math.PI / 2), t, 0.09); L.voll.g.gain.setTargetAtTime(Math.sin(m * Math.PI / 2), t, 0.09); } else L.voll.g.gain.setTargetAtTime(1, t, 0.09);
    L.brust.gain.setTargetAtTime(D.rotor ? 5 * D.rotor * Math.min(1, last) : 2 * gas, t, 0.1);
    const d = z(o.dist / VF_EINHEITEN_JE_M, 0, 400), hochlauf = D.rotor === 1 ? Math.min(1, r / 0.3) : 1;
    L.f.frequency.setTargetAtTime(klangHz(audioCtx, z(16000 * Math.pow(18 / Math.max(18, d), 0.9), 900, 16000)), t, 0.08);
    L.g.gain.setTargetAtTime(an ? z(o.vol, 0, 1.3) * hochlauf * (0.62 + 0.38 * m) * Math.pow(9 / Math.max(9, d), 0.85) : 0, t, an ? 0.05 : 0.12);
    L.wf.frequency.setTargetAtTime(330 + 1100 * tempo, t, 0.1); L.wind.gain.setTargetAtTime(0.2 * tempo * tempo + (D.rotor ? 0.05 * last : 0), t, 0.1);
    if (L.p) L.p.pan.setTargetAtTime(z(o.pan, -1, 1), t, 0.03);
    return true;
  }
  function luftWeg(key) {
    const L = SK.luft[key]; if (!L) return; delete SK.luft[key]; clearTimeout(L.uhr);
    try { L.g.gain.cancelScheduledValues(0); L.g.gain.setTargetAtTime(0, L.ctx.currentTime, 0.03); } catch (e) { /* egal */ }
    setTimeout(() => { for (const q of [L.leer && L.leer.q, L.voll && L.voll.q, L.wq]) { try { q && q.stop(); } catch (e) { /* schon aus */ } } for (const n of [L.g, L.f, L.brust, L.p, L.wind]) { try { n && n.disconnect(); } catch (e) { /* egal */ } } }, 200);
  }
  function luftAus(key) {   // ausblenden; bleibt es still, werden die Quellen freigegeben
    const L = SK.luft[key]; if (!L || L.uhr) return;
    try { L.g.gain.setTargetAtTime(0, L.ctx.currentTime, 0.07); } catch (e) { /* egal */ } L.uhr = setTimeout(() => { L.uhr = 0; if (SK.luft[key] === L) luftWeg(key); }, 2500);
  }
  // ---- "Töne": jede Aufnahme zum Anhören, erst beim Aufklappen gebaut. Der Dateiname steht dabei, damit man sagen kann, welche stört. ------------
  const SK_GRUPPEN = { boden: 'Boden, Randstein, Rallye', reifen: 'Reifen und Bremsen', wetter: 'Regen und Donner', natur: 'Wind, Laub, Vögel', box: 'Boxenstopp', crash: 'Crash', flug: 'Flugzeuge und Hubschrauber', fanfare: 'Fanfare und Jubel', glocke: 'Glocke der letzten Runde' };
  function skListe(ziel) {
    return skKatalog().then((kat) => {
      ziel.textContent = kat ? '' : t('Liste nicht erreichbar.'); if (!kat) return 0; let zahl = 0;
      for (const g of [...Object.keys(SK_GRUPPEN).filter((x) => kat[x]), ...Object.keys(kat).filter((x) => !SK_GRUPPEN[x])]) {
        const h = document.createElement('h4'), z = document.createElement('div'); h.textContent = SK_GRUPPEN[g] ? t(SK_GRUPPEN[g]) : g; h.style.cssText = 'font-size:12.5px; margin:12px 0 6px 0'; z.className = 'snd-grid';
        for (const n of Object.keys(kat[g])) { const r = document.createElement('div'), a = document.createElement('audio'), d = document.createElement('div'), b = document.createElement('b'); r.className = 'snd-row'; a.controls = true; a.preload = 'none'; a.src = 'audio/' + kat[g][n].file; b.textContent = n; b.dataset.i18nSkip = ''; d.appendChild(b); r.append(a, d); z.appendChild(r); zahl++; }
        ziel.append(h, z);
      }
      return zahl;
    });
  }
  { const d = $('strecken-klaenge'); if (d) d.addEventListener('toggle', () => { if (d.open && !d.lastElementChild.childElementCount) skListe(d.lastElementChild); }); }
  function streckenKlangZustand() { return { da: Object.keys(SK.puffer), staende: Object.keys(SK.staende).map((k) => ({ id: k, hoch: SK.staende[k].hoch, k: SK.staende[k].k, an: Object.keys(SK.staende[k].an).filter((w) => SK.staende[k].an[w]), motorAus: SK.staende[k].motorAus })), luft: Object.keys(SK.luft).map((k) => k + ':' + SK.luft[k].art) }; }
