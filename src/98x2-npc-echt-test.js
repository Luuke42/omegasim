  // ===== SELBSTTESTS: ECHTE NPCs, VORSCHLAEGE 2.1 BIS 2.7 (29.12.2026), v2.1.35 =====
  // BESTELLT: "Beinechten NPC Vorschlägen nicht den rückweg ab werk an, sonst dort auch alles umsetzen".
  // Ein kleines Feld ohne Funk, mit gestellter Uhr; danach steht alles wieder wie vorher.
  // o: { code: Streckencode, cfg: Werte fuer ghostCfg }
  function nePruefstand(o, fn) {
    const M = { g: garage.splice(0, garage.length), t: currentTrackTiles, c: Object.assign({}, ghostCfg), z: rennZeitJetzt, r: Math.random, rs: raceState, fs: flagState, fl: raceFormationLap, p: playerCar, hud: showHudToast, log }, u = { T: 9000000, autos: [], log: [] };
    try {
      currentTrackTiles = codeToTrack(o.code).tiles; lineCache = null; Object.assign(ghostCfg, WUERZE_AUS, { wuerzeUeberholen: true }, o.cfg || {});
      rennZeitJetzt = () => u.T; showHudToast = () => {}; log = (x) => u.log.push(x); raceState = 'idle'; flagState = 'green'; raceFormationLap = false; playerCar = null; u.n = currentTrackTiles.length;
      // Ein Auto auf Teil `teil`, `frueher` Sekunden vor der gestellten Uhr dort angekommen, je Teil `dauer` Sekunden (Zahl oder Funktion).
      u.auto = (name, teil, frueher, dauer) => {
        const c = OMEGA_TEST.attrappeGhost(name), g = c.ghost, d = (i) => (typeof dauer === 'function' ? dauer(i) : dauer); garage.push(c); u.autos.push(c); g.running = true;
        g.tileIndex = teil; g.tilesTotal = teil; g.querSoll = 0; g.dauerTeil = teil; g.dauerBahn = currentTrackTiles; g.dauerSeit = u.T - frueher * 1000; g.tempoVerh = 1;
        g.kachelDauer = []; g.kachelFrei = []; g.kachelQuer = []; g.kachelZeit = []; for (let i = 0; i < u.n && dauer; i++) { g.kachelDauer[i] = g.kachelFrei[i] = d(i); g.kachelQuer[i] = 0; } g.kachelZeit[teil] = u.T - frueher * 1000; return c;
      };
      return fn(u);
    } finally {
      for (const c of u.autos) stopGhost(c);
      garage.splice(0, garage.length); for (const c of M.g) garage.push(c);
      Math.random = M.r; rennZeitJetzt = M.z; showHudToast = M.hud; log = M.log; raceState = M.rs; flagState = M.fs; raceFormationLap = M.fl; playerCar = M.p; currentTrackTiles = M.t; lineCache = null; Object.assign(ghostCfg, M.c);
    }
  }
  // Ein Rennen in der Rennsimulation der App, mit festem Zufall. o: { code, saat, sekunden, cfg, tempo: [je Auto Prozent mehr oder weniger auf der Geraden], start: [Sekunden, je Auto], jeTakt(st) }
  function neRennen(o) {
    const M = { r: Math.random, t: currentTrackTiles, c: Object.assign({}, ghostCfg), rs: raceState, fs: flagState, fl: raceFormationLap, hud: showHudToast, log, g: $('sim-ghosts').value, l: $('sim-laps').value, f: $('sim-fast').checked, k: Object.assign({}, ueberholKonto) }, L = [];
    let s = (o.saat || 1) * 7919 + 13; const n = o.tempo.length;
    try {
      Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; showHudToast = () => {}; log = (x) => L.push(x); raceState = 'idle'; flagState = 'green'; raceFormationLap = false; Object.assign(ueberholKonto, { at: 0, guthaben: 0, stand: null });
      currentTrackTiles = codeToTrack(o.code).tiles; lineCache = null; Object.assign(ghostCfg, WUERZE_AUS, { wuerzeUeberholen: true, wuerzeAbstand: true, pitAn: false }, o.cfg || {});
      $('sim-ghosts').value = String(n); $('sim-laps').value = '10'; $('sim-fast').checked = false; simStart(); const st = simState; if (!st) return null; clearInterval(st.timer); st.runden = 1e9;
      const alle = st.autos.slice(); ghostCfg.tempoStreuung = 100; alle.forEach((a, i) => { a.car.ghost.tempoZ = o.tempo[i] / 100; }); st.autos.length = 0; const erg = { st, alle, log: L, hinten: 0, vorn: null };
      for (let k = 0; k * SIM_TAKT_MS < o.sekunden * 1000 && simState; k++) {
        while (st.autos.length < n && k * SIM_TAKT_MS >= (o.start ? o.start[st.autos.length] : 0) * 1000) { const a = alle[st.autos.length]; a.rundenStart = st.uhr; st.autos.push(a); }
        simSchritt(SIM_TAKT_MS); if (o.jeTakt) o.jeTakt(st, k);
      }
      erg.ort = alle.map((a) => ghostProgress(a.car)); erg.kontakte = st.kontakte; erg.runden = alle.map((a) => a.zeiten.slice(1).map((x) => x / 1000)); return erg;
    } finally {
      if (simState) simStop('Selbsttest');
      Math.random = M.r; showHudToast = M.hud; log = M.log; raceState = M.rs; flagState = M.fs; raceFormationLap = M.fl; currentTrackTiles = M.t; lineCache = null; Object.assign(ghostCfg, M.c); Object.assign(ueberholKonto, M.k); $('sim-ghosts').value = M.g; $('sim-laps').value = M.l; $('sim-fast').checked = M.f;
    }
  }

  // ---- 2.4 UEBERHOLEN NACH RECHNUNG (90a2-npc-ueberholplan.js) ----
  stAdd('Echte NPCs v2.1.35: Ueberholplan - schneller ja, gleich schnell nein, vor der Haarnadel nur wenn es reicht, die kuerzere Seite', () => {
    const f = [], m = [], beide = { '-1': true, '1': true }, OHNE = 'SG8R3G9R3';
    // Der Hintere 0,6 s zurueck auf Teil 1; `a` und `b` sind die Sekunden je Teil des Hinteren und des Vorderen.
    const plan = (code, a, b, o) => nePruefstand({ code }, (u) => { const x = o || {}, hi = u.auto('H', 1, 0, a), vo = u.auto('V', 1, 0.6, b); if (x.fn) x.fn(hi.ghost, vo.ghost, u); return ghostUeberPlan(hi, vo, x.seiten || beide, 1.15, false); });
    const p = plan(OHNE, 0.70, 0.84), GERADE = 'SG14R3G15R3', gleich = plan(GERADE, 0.76, 0.76), langsamer = plan(GERADE, 0.84, 0.70);
    if (!p || !(p.zeit > 2.5 && p.zeit < 8)) f.push('20 % schneller: ' + JSON.stringify(p)); else m.push('20 % schneller: ' + p.zeit.toFixed(1) + ' s, ' + p.teile + ' Teile');
    if (gleich !== false) f.push('gleich schnell: ' + JSON.stringify(gleich)); if (langsamer !== false) f.push('langsamer: ' + JSON.stringify(langsamer));
    // Dieselben Autos, aber eine Haarnadel nach fuenf Teilen: es reicht nicht mehr. Nach zwoelf reicht es.
    const nah = plan('SG5HG5H', 0.70, 0.84), weit = plan('SG12HG12H', 0.70, 0.84); if (nah !== false) f.push('Haarnadel in fuenf Teilen: ' + JSON.stringify(nah)); if (!weit) f.push('Haarnadel in zwoelf Teilen: kein Plan');
    // Die Innenseite der ersten Kurven ist kuerzer. Ist sie belegt, bleibt die andere oder keine.
    const re = plan('SGR3G9R3G9', 0.70, 0.80), li = plan('SGL3G9L3G9', 0.70, 0.80), zu = plan('SGR3G9R3G9', 0.70, 0.80, { seiten: { '-1': true, '1': false } });
    if (!re || re.seite !== 1) f.push('Rechtskurve: ' + JSON.stringify(re)); if (!li || li.seite !== -1) f.push('Linkskurve: ' + JSON.stringify(li)); if (zu && zu.seite !== -1) f.push('belegte Seite gewaehlt'); if (re && zu && !(zu.zeit > re.zeit)) f.push('aussen herum nicht laenger: ' + zu.zeit + ' / ' + re.zeit);
    if (plan('SGR3G9R3G9', 0.70, 0.80, { seiten: { '-1': false, '1': false } }) !== false) f.push('keine Seite frei, trotzdem ein Plan');
    // Ein stehendes Auto und ein Verbremser sind Gelegenheiten, auch bei gleichem Tempo.
    const steht = plan(GERADE, 0.76, 0.76, { fn: (h, v, u) => { v.dauerSeit = u.T - 4000; } }), ohneFehler = plan(OHNE, 0.70, 0.80), mitFehler = plan(OHNE, 0.70, 0.80, { fn: (h, v, u) => { v.mistakeUntil = u.T + 900; } });
    if (!steht) f.push('stehendes Auto: kein Plan'); if (!ohneFehler || !mitFehler || !(mitFehler.zeit < ohneFehler.zeit)) f.push('Verbremser hilft nicht: ' + JSON.stringify([ohneFehler, mitFehler]));
    // Ohne Zeiten je Teil weiss die App nichts: dann gilt der alte Wuerfel (null), und ohne Strecke auch.
    if (plan(OHNE, 0.70, null, { fn: (h, v) => { v.kachelDauer = null; } }) !== null) f.push('ohne Teilzeiten kein null'); if (plan(OHNE, 0.70, 0.84, { fn: () => { currentTrackTiles = []; } }) !== null) f.push('ohne Strecke kein null');
    // Mutige Fahrer und viel Rennhaerte verlangen weniger Reserve.
    const r = nePruefstand({ code: OHNE }, (u) => [0.75, 1, 1.25].map((x) => { const c = u.auto('R' + x, 1, 0, 0.7); c.ghost.charakter = Object.assign({}, CHARAKTER_EINS, { angriff: x }); return ghostUeberReserve(c); }));
    if (!(r[0] > r[1] && r[1] > r[2] && r[2] >= 0.9)) f.push('Reserve ' + r.map((x) => x.toFixed(2)).join('/'));
    return { ok: !f.length, mass: f.length ? f.join(' | ') : m.join(', ') + '; Reserve vorsichtig/mittel/mutig ' + r.map((x) => x.toFixed(2)).join('/') };
  });

  stAdd('Echte NPCs v2.1.35: laufendes Manoever - Abbruch vor der Haarnadel nur von hinten, Plaetze bleiben stehen, nur ein Angriff je Paar', () => {
    const f = [];
    nePruefstand({ code: 'SG5HG5H' }, (u) => {
      const h = u.auto('H', 4, 0, 0.7), v = u.auto('V', 4, 0.5, 0.8); h.ghost.passPlan = { seite: 1, zeit: 4, teile: 5 }; h.ghost.attackSide = 1; h.ghost.passZiel = v; h.ghost.tilesTotal = 4; v.ghost.tilesTotal = 4.6;
      if (ghostUeberAbbruch(h, v) !== 'die Haarnadel kommt') f.push('zwei Teile vor der Haarnadel: "' + ghostUeberAbbruch(h, v) + '"');
      h.ghost.tilesTotal = 5.2; if (ghostUeberAbbruch(h, v)) f.push('Abbruch, obwohl er schon vorn liegt'); h.ghost.tilesTotal = 4; h.ghost.passPlan = null; if (ghostUeberAbbruch(h, v)) f.push('Abbruch ohne Plan');
    });
    // Die Feldstaffel: solange der Angriff laeuft, bleibt der Angreifer der Hintere, auch eine Nasenlaenge vorn.
    nePruefstand({ code: 'SG8R3G9R3', cfg: { leaderBrake: true } }, (u) => {
      const h = u.auto('H', 4, 0, 0.7), v = u.auto('V', 4, 0.5, 0.8); h.ghost.tilesTotal = 4; v.ghost.tilesTotal = 5; h.ghost.laps = v.ghost.laps = 0; v.ghost.tileIndex = 5; const st = () => [ghostFeldStaffel(h), ghostFeldStaffel(v)];
      const vorher = st(); if (!(vorher[0] > 1 && vorher[1] < 1)) f.push('Staffel vorher ' + vorher.map((x) => x.toFixed(3)).join('/'));
      h.ghost.tileIndex = 6; v.ghost.tileIndex = 5; h.ghost.tilesTotal = 6; const frei = st(); h.ghost.attackUntil = u.T + 9000; h.ghost.passZiel = v; const im = st();
      if (!(frei[0] < 1 && frei[1] > 1)) f.push('ohne Angriff tauschen die Plaetze nicht: ' + frei.map((x) => x.toFixed(3)).join('/')); if (!(im[0] > 1 && im[1] < 1)) f.push('im Angriff getauscht: ' + im.map((x) => x.toFixed(3)).join('/'));
    });
    // Acht Autos: zwei Angriffe zugleich, aber nie zwei auf dasselbe Auto und keiner von einem, der gerade ueberholt wird.
    nePruefstand({ code: 'SG8R3G9R3' }, (u) => {
      const a = []; for (let i = 0; i < 8; i++) a.push(u.auto('A' + i, 2 * i, 0, 0.7)); a[0].ghost.attackUntil = u.T + 9000; a[0].ghost.passZiel = a[1]; a[0].ghost.passPhase = 'ansage';
      if (ghostAttackeErlaubt(a[2], a[1])) f.push('zweiter Angriff auf dasselbe Auto'); if (ghostAttackeErlaubt(a[1], a[3])) f.push('der Ueberholte greift an'); if (ghostAttackeErlaubt(a[2], a[0])) f.push('Angriff auf den Angreifer');
      if (!ghostAttackeErlaubt(a[4], a[5])) f.push('ein zweites Paar bei acht Autos gesperrt'); a[4].ghost.attackUntil = u.T + 9000; a[4].ghost.passZiel = a[5]; a[4].ghost.passPhase = 'vorbei'; if (ghostAttackeErlaubt(a[6], a[7])) f.push('dritter Angriff bei acht Autos'); a[0].ghost.passPhase = 'rein'; if (!ghostAttackeErlaubt(a[6], a[7])) f.push('Einordnen zaehlt noch als Angriff');
      // Neben dem Vordermann faehrt schon ein Drittes: kein Platz zum Ausweichen.
      a[0].ghost.attackUntil = a[4].ghost.attackUntil = 0; if (!ghostAttackeErlaubt(a[1], a[2])) f.push('ohne Nachbarn gesperrt'); a[3].ghost.tileIndex = a[2].ghost.tileIndex; a[3].ghost.tilesTotal = a[2].ghost.tilesTotal; if (ghostAttackeErlaubt(a[1], a[2])) f.push('Angriff auf ein Auto, neben dem schon eines faehrt');
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Abbruch nur von hinten, Staffel steht waehrend des Angriffs, bei acht Autos zwei getrennte Paare' };
  });

  stAdd('Echte NPCs v2.1.35: Ueberholen in der Rennsimulation - der Schnellere kommt ohne Abbruch und ohne Beruehrung vorbei, gleich schnelle bleiben hintereinander', () => {
    const f = [], m = [], zahl = (e, re) => e.log.filter((x) => re.test(x)).length;
    // Die dritte Strecke hat alle paar Teile eine Haarnadel: der Schnellere kommt nur langsam heran, und innen ist der Weg kuerzer, die Plaetze
    // wechseln dort auch ohne Manoever. Deshalb mehr Zeit und keine Aussage, wer am Ende vorn liegt.
    for (const [code, tempo, sekunden, wendig] of [['SR3GLR2GR2G2', 10, 90], ['SG8R3G9R3', 5, 90], ['SG2RLGR3LGHLGLJR4G3R2', 8, 150, true]]) {
      const e = neRennen({ code, saat: 1, sekunden, tempo: [-tempo, tempo], start: [0, 1.2], cfg: { leaderBrake: false } }); if (!e) { f.push('keine Simulation'); break; }
      const an = zahl(e, /setzt zum/), gut = zahl(e, /vorbei an/), ab = zahl(e, /bricht ab|kommt nicht vorbei/); m.push(code + ' ' + an + '/' + gut + '/' + ab + ', ' + e.kontakte + ' Beruehrungen');
      if (!(gut >= 1) || ab || an - gut > 1 || (an !== gut && !e.alle.some((a) => a.car.ghost.attackUntil))) f.push(code + ': ' + an + ' Versuche, ' + gut + ' geschafft, ' + ab + ' abgebrochen'); if (e.kontakte > 1) f.push(code + ': ' + e.kontakte + ' Beruehrungen'); if (!wendig && !(e.ort[1] > e.ort[0])) f.push(code + ': der Schnellere liegt hinten');
      // Jeder misst seine Zeiten je Teil.
      const d = e.alle.map((a) => (a.car.ghost.kachelFrei || []).filter((x) => x > 0.2).length); if (d.some((x) => x < codeToTrack(code).tiles.length - 1)) f.push(code + ': Teilzeiten ' + d.join('/'));
    }
    const g = neRennen({ code: 'SG8R3G9R3', saat: 4, sekunden: 60, tempo: [0, 0], start: [0, 1.2], cfg: { leaderBrake: false } }); if (g && zahl(g, /setzt zum/)) f.push('gleich schnell, trotzdem ' + zahl(g, /setzt zum/) + ' Versuche');
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + 'Versuche/geschafft/abgebrochen: ' + m.join('; ') + '; gleich schnell 0 Versuche' };
  });

  stAdd('Echte NPCs v2.1.35: auch die Zeiten der Spielerautos je Teil werden gemessen, Stillstand und Box zaehlen nicht als Rundenzeit', () => nePruefstand({ code: 'SG8R3G9R3' }, (u) => {
    const f = [], c = { role: 'player', alias: 'Fahrer', tileCount: 0, tileCode: 0x02, tileAt: 0, device: { id: 'ne-spieler', name: 'P' } }; c.ghost = null; garage.push(c); const alt = playerCar; playerCar = c;
    try {
      spielerOrtTick(c); const g = c.ghost; if (!g) return { ok: false, mass: 'keine Ortung' };
      const weiter = (ms) => { for (let t = 0; t < ms; t += 45) { u.T += 45; spielerOrtTick(c); } c.tileCount = (c.tileCount + 1) & 0xff; c.tileAt = u.T; spielerOrtTick(c); };
      for (let i = 0; i < 2 * u.n + 2; i++) weiter(720); const z = (g.kachelDauer || []).filter((x) => x > 0.6 && x < 0.85).length; if (z < u.n - 1) f.push('nur ' + z + ' von ' + u.n + ' Teilen gemessen: ' + (g.kachelDauer || []).map((x) => (x || 0).toFixed(2)).join(' ')); if (!(g.kachelZeit && g.kachelZeit.filter(Boolean).length >= u.n - 1)) f.push('Zeitstempel fehlen');
      const i = g.tileIndex, vor = g.kachelDauer[i]; weiter(5000); if (g.kachelDauer[i] !== vor) f.push('Stillstand als Rundenzeit gespeichert'); if (!(g.tempoVerh > 1.5)) f.push('Stillstand nicht als langsam gemerkt: ' + g.tempoVerh);
      for (let k = 0; k < 4; k++) weiter(720); if (!(Math.abs(g.tempoVerh - 1) < 0.02)) f.push('danach nicht wieder normal: ' + g.tempoVerh); currentTrackTiles = codeToTrack('SG4R3G5R3').tiles; weiter(720); if ((g.kachelDauer || []).some(Boolean)) f.push('Zeiten der alten Strecke behalten');
    } finally { playerCar = alt; const i = garage.indexOf(c); if (i >= 0) garage.splice(i, 1); }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : u.n + ' Teile gemessen, Stillstand zaehlt nicht, neue Strecke faengt neu an' };
  }));

  // ---- 2.7 EIN FEHLER KOSTET NUR TEMPO ----
  stAdd('Echte NPCs v2.1.35: ein Fahrfehler kostet Tempo und nie die Spur (Rennsimulation: gleiche Querlage mit und ohne Fehler)', () => {
    const f = [], lauf = (fehler) => { const q = [], v = []; neRennen({ code: 'SR3GLR2GR2G2', saat: 5, sekunden: 14, tempo: [0, 0], start: [0, 60], cfg: { leaderBrake: false, wuerzeFehler: true, wuerzeUeberholen: false }, jeTakt: (st, k) => { const g = st.autos[0].car.ghost; g.mistakeArmed = 'x'; g.mistakeUntil = fehler && k >= 180 ? st.uhr + 500 : 0; if (k >= 180) { q.push([st.autos[0].s, g.querSoll]); v.push(g.engine.state.speedKmh); } } }); return { q, v }; };
    const ohne = lauf(false), mit = lauf(true), mi = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), vo = mi(ohne.v), vm = mi(mit.v); if (!(vm < vo * 0.93)) f.push('kein Tempoverlust: ' + vm.toFixed(2) + ' gegen ' + vo.toFixed(2));
    // Gleicher Ort auf der Bahn, gleiche Querlage: je Bahnabschnitt das Mittel beider Fahrten.
    const ort = (r) => { const b = {}; for (const [s, q] of r.q) { const k = Math.floor(s / 20); (b[k] = b[k] || []).push(q); } return b; }, A = ort(ohne), B = ort(mit); let gr = 0, n = 0; for (const k of Object.keys(A)) if (B[k]) { n++; gr = Math.max(gr, Math.abs(mi(A[k]) - mi(B[k]))); }
    if (n < 5) f.push('nur ' + n + ' gemeinsame Abschnitte'); if (gr > 0.2) f.push('Querlage bis ' + gr.toFixed(2) + ' anders');
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + 'Tempo ' + vo.toFixed(2) + ' -> ' + vm.toFixed(2) + ', Querlage je Abschnitt hoechstens ' + gr.toFixed(2) + ' anders (' + n + ' Abschnitte)' };
  });

  // ---- SPORT (EHEM. PACEJKA): BESCHLEUNIGUNG 100 % (3,2 s AUF 100) ----
  stAdd('Sport-Modus v2.1.35: Beschleunigung 100 % (3,2 s auf 100, phys-accel 1.0)', () => {
    const f = [], pv = PRESETS.propacejka && PRESETS.propacejka.v;
    if (!pv) return { ok: false, mass: 'PRESETS.propacejka fehlt' };
    if (pv['setting-zero-to-top'] !== 3.2) f.push('setting-zero-to-top=' + pv['setting-zero-to-top']);
    if (pv['phys-accel'] !== 1.0) f.push('phys-accel=' + pv['phys-accel']);
    const lbl = typeof accelLabel === 'function' ? accelLabel(pv['setting-zero-to-top']) : '';
    if (lbl !== '100 % (3,2 s auf 100)') f.push('accelLabel=' + lbl);
    if (PRESETS.propacejka.text.indexOf('3,2 s auf 100') < 0) f.push('Text nennt nicht 3,2 s');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : lbl + ', phys-accel=' + pv['phys-accel'] };
  });

  // ---- 2.2 DIESELBEN FAHRER WIE IM VIRTUELLEN FAHREN (98j-ki-persoenlichkeit.js, 60d6-npc-fahrer.js) ----
  stAdd('Echte NPCs v2.1.36: ein Auto, ein Fahrer - Typ und Werte aus dem Namen, dieselbe Tabelle wie virtuell, Wahl von Hand', () => {
    let m = ''; const f = kiTestRahmen((f, car) => {
      const auto = (i) => ({ role: 'ghost', device: { id: 'fahrer-' + i, name: 'Hybrid ' + (i % 7) } }), zahl = {}; let falsch = 0, weit = 0, gleich = true;
      for (let i = 0; i < 2000; i++) {
        const c = auto(i), P = kiPerson(c), typ = kiTypAusName(kiName(c)), g = kiTypGrund(typ); zahl[P.typ.id] = (zahl[P.typ.id] || 0) + 1; if (P.typ.id !== typ) falsch++;
        for (const k of Object.keys(g)) weit = Math.max(weit, Math.abs(P[k] - g[k])); if (i < 50 && JSON.stringify(kiPerson(auto(i))) !== JSON.stringify(P)) gleich = false;
      }
      if (falsch) f.push(falsch + ' Autos mit anderem Typ als ihrem Namen'); if (weit > 0.131) f.push('Werte bis ' + weit.toFixed(2) + ' neben dem Typ'); if (!gleich) f.push('derselbe Name, anderer Fahrer');
      const an = KI_TYPEN.map((x) => (zahl[x.id] || 0) / 20); if (an.some((x) => x < 14 || x > 26)) f.push('Typen ungleich verteilt: ' + an.map((x) => x.toFixed(0)).join('/') + ' %'); m = 'je Typ ' + an.map((x) => x.toFixed(0)).join('/') + ' %';
      // Von Hand: ein anderer Typ setzt alle Werte, ein einzelner Wert noch keinen anderen Typ, viele schon.
      for (const x of KI_TYPEN) { kiPersonSetzen(car, null); kiPersonSetzen(car, { typ: x.id }); const P = kiPerson(car); if (P.typ.id !== x.id) f.push('gewaehlt ' + x.id + ', angezeigt ' + P.typ.id); }
      kiPersonSetzen(car, null); kiPersonSetzen(car, { typ: 'veteran' }); kiPersonSetzen(car, { mut: Math.round((kiPerson(car).mut + 0.1) * 10) / 10 }); if (kiPerson(car).typ.id !== 'veteran') f.push('ein Schritt Mut macht einen anderen Typ');
      kiPersonSetzen(car, { mut: 0.9, konstanz: 0.2, nerven: 0.2, lern: 0.3, pflege: 0.3 }); if (kiPerson(car).typ.id !== 'rookie') f.push('Werte eines Neulings heissen ' + kiPerson(car).typ.id); kiPersonSetzen(car, { typ: 'gibtsnicht' }); if (!kiPerson(car).typ) f.push('unbekannter Typ');
      // Im Fenster: die Zeile Fahrertyp geht alle fuenf durch und kommt wieder an.
      kiPersonSetzen(car, null); const erst = kiPerson(car).typ.id, folge = []; kiOeffnen(car); for (let i = 0; i < 5; i++) { $('ki-dialog').querySelector('.ki-fahrertyp [data-d="1"]').click(); folge.push(kiPerson(car).typ.id); }
      if (new Set(folge).size !== 5 || folge[4] !== erst || kiEigen(car).typ !== undefined) f.push('Zeile Fahrertyp: ' + folge.join(',')); if (!$('ki-dialog').querySelector('.ki-wirkung')) f.push('keine Zeile zur Wirkung im Rennen');
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : '2000 Namen: Typ immer wie der Name, ' + m + ', Werte hoechstens 0,13 neben dem Typ, Zeile Fahrertyp geht alle fuenf durch' };
  });

  stAdd('Echte NPCs v2.1.36: NPC-Fahrer dezent nie schneller als die Stufe, ausgepraegt bis 104 %, aus und unter Gelb genau 1; Charakter in der Spanne', () => {
    const merkF = ghostCfg.fahrer, merkZ = rennZeitJetzt, merkR = Math.random, m = [];
    const f = kiTestRahmen((f, car) => {
      let T0 = 5000000, s = 11; rennZeitJetzt = () => T0; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
      currentTrackTiles = codeToTrack('SG8R3G9R3').tiles; raceState = 'racing'; flagState = 'green'; const n = currentTrackTiles.length;
      const lauf = (typ, stufe) => { kiPersonSetzen(car, null); kiPersonSetzen(car, { typ }); ghostCfg.fahrer = stufe; car.kiZ = null; car.race = { offLap: 0 }; const w = []; for (let k = 0; k < 6000; k++) { T0 += 45; car.ghost.tileIndex = Math.floor(k / 16) % n; car.ghost.laps = Math.floor(k / 16 / n); if (k === 3000) car.race.offLap = 1; w.push(kiTempo(car)); } return w; };
      for (const x of KI_TYPEN) {
        const d = lauf(x.id, 1), v = lauf(x.id, 2), a = lauf(x.id, 0), mi = (l) => l.reduce((p, q) => p + q, 0) / l.length; if (a.some((y) => y !== 1)) f.push(x.id + ': aus, aber nicht 1');
        if (Math.max(...d) > 1 || Math.min(...d) < 0.85) f.push(x.id + ' dezent ' + Math.min(...d).toFixed(3) + ' bis ' + Math.max(...d).toFixed(3)); if (!(mi(d) > 0.955)) f.push(x.id + ' dezent im Mittel ' + mi(d).toFixed(3)); if (Math.max(...v) > KI_GRENZE[1] + 1e-9 || Math.min(...v) < KI_GRENZE[0] - 1e-9) f.push(x.id + ' ausgepraegt ausserhalb');
        if (!(mi(d.slice(3000, 3060)) < mi(d.slice(2900, 2960)) - 0.02)) f.push(x.id + ': nach dem Abflug nicht vorsichtiger'); m.push(x.name + ' ' + (mi(d) * 100).toFixed(1) + '/' + (mi(v) * 100).toFixed(1));
      }
      ghostCfg.fahrer = 1; flagState = 'yellow'; if (kiTempo(car) !== 1) f.push('wirkt unter Gelb'); flagState = 'green'; raceState = 'idle'; if (kiTempo(car) !== 1) f.push('wirkt ohne Rennen');
      // Der Charakter im Rennen: Spanne, Richtung und der Boxenversatz, und dezent keine Kurve schneller als eingestellt.
      const c = {}; for (const x of KI_TYPEN) { kiPersonSetzen(car, null); kiPersonSetzen(car, { typ: x.id }); ghostCfg.fahrer = 1; const d = kiCharakter(car); ghostCfg.fahrer = 2; c[x.id] = kiCharakter(car); if (d.kurvenAbzug < 1) f.push(x.id + ' dezent in Kurven schneller'); for (const k of ['angriff', 'verteidigung', 'fehler', 'kurvenAbzug']) if (!(c[x.id][k] >= 0.75 && c[x.id][k] <= 1.25)) f.push(x.id + ' ' + k + ' ' + c[x.id][k]); if (Math.abs(c[x.id].pitVersatz) > 2) f.push(x.id + ' Box ' + c[x.id].pitVersatz); }
      if (!(c.aggressor.angriff > c.metronom.angriff && c.rookie.fehler > c.veteran.fehler && c.aggressor.kurvenAbzug < c.metronom.kurvenAbzug && c.stratege.pitVersatz >= c.aggressor.pitVersatz)) f.push('Charakter passt nicht zum Typ: ' + JSON.stringify(c));
      // Im Rennen umgestellt: der laufende NPC bekommt es sofort.
      car.ghost.charakter = null; ghostFahrerSetzen(0); if (JSON.stringify(ghostCharakter(car)) !== JSON.stringify(CHARAKTER_EINS)) f.push('aus, aber mit Charakter'); ghostFahrerSetzen(2); if (JSON.stringify(ghostCharakter(car)) !== JSON.stringify(kiCharakter(car))) f.push('umgestellt, aber alter Charakter');
    });
    ghostCfg.fahrer = merkF; rennZeitJetzt = merkZ; Math.random = merkR;
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + 'Tempo im Mittel dezent/ausgepraegt in %: ' + m.join(', ') };
  });

  stAdd('Echte NPCs v2.1.36: der virtuelle Gegner hat denselben Fahrer - fest je Auto und Lackierung, vom NPC in der Garage, wenn das Modell passt', () => {
    const f = kiTestRahmen((f, car) => {
      const a = kiFahrerVirtuell('bmwm4gt3', 'x'), b = kiFahrerVirtuell('bmwm4gt3', 'x'); if (JSON.stringify(a) !== JSON.stringify(b)) f.push('zweimal dasselbe Auto, zwei Fahrer');
      const viele = new Set(); for (let i = 0; i < 40; i++) viele.add(kiFahrerVirtuell('bmwm4gt3', 'l' + i).typ); if (viele.size < 4) f.push('40 Lackierungen, nur ' + viele.size + ' Typen');
      // Der NPC in der Garage ist ein BMW: sein Fahrer sitzt im ersten virtuellen BMW, der zweite hat seinen eigenen.
      car.modellId = 'bmw'; kiPersonSetzen(car, { typ: 'rookie', mut: 0.7 }); const belegt = new Set(), e = kiFahrerVirtuell('bmwm4gt3', 'x', belegt), z = kiFahrerVirtuell('bmwm4gt3', 'x', belegt), an = kiFahrerVirtuell('p992gt3r', 'x', belegt);
      if (e.echt !== car || e.typ !== 'rookie' || e.werte.mut !== 0.7) f.push('Garagenfahrer: ' + e.typ + ' ' + e.werte.mut); if (z.echt || JSON.stringify(z) !== JSON.stringify(a)) f.push('zweiter BMW: ' + z.typ); if (an.echt) f.push('Porsche mit dem Fahrer des BMW');
      car.role = 'player'; if (kiFahrerVirtuell('bmwm4gt3', 'x').echt) f.push('Spielerauto als Gegner'); car.role = 'ghost';
      // Startfeld: der Typ bleibt beim Auto, auch wenn das Qualifying die Reihenfolge mischt; die Werte kommen an.
      for (let r = 0; r < 20; r++) { const typen = ['rookie', 'veteran', 'aggressor', 'stratege', 'metronom', 'rookie'], l = nfStartfeld(6, typen); if (l.map((x) => x.nr).sort().join() !== '0,1,2,3,4,5' || l.some((x) => x.typ !== typen[x.nr])) { f.push('Startfeld vertauscht: ' + JSON.stringify(l)); break; } }
      const F = nfFahrer('stratege', { mut: 0.3, konstanz: 0.9, nerven: 0.8, pflege: 1 }); if (F.mut !== 0.3 || F.konstanz !== 0.9 || F.pflege !== 0.98 || Math.abs(F.abrieb - (1.15 - 0.30 * 0.98)) > 1e-9) f.push('Werte nicht uebernommen: ' + JSON.stringify([F.mut, F.konstanz, F.pflege, F.abrieb]));
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'fest je Auto und Lackierung, erster BMW mit dem Fahrer aus der Garage, Startfeld laesst Typ und Auto zusammen' };
  });

  stAdd('Echte NPCs v2.1.36: der Fahrertyp steht in der Rennuebersicht und in der Startaufstellung, nicht ohne Fahrer', () => {
    const f = [], merkO = JSON.stringify(raceGridOrder || null);
    nePruefstand({ code: 'SG8R3G9R3', cfg: { fahrer: 1 } }, (u) => {
      const a = u.auto('A', 3, 0, 0.7), b = u.auto('B', 1, 0, 0.7); for (const c of [a, b]) c.race = { laps: [{ ms: 9100 }, { ms: 9000 }] }; raceState = 'racing';
      const zeigt = () => { ovScreenRender(); return [...$('ov-tab').querySelectorAll('.ov-npc-typ')].map((x) => x.textContent); }, soll = [a, b].map((c) => t(kiPerson(c).typ.name)).sort().join();
      const mit = zeigt(); if (mit.slice().sort().join() !== soll) f.push('Uebersicht: ' + mit.join() + ' statt ' + soll); ghostCfg.fahrer = 0; if (zeigt().length) f.push('Typ ohne Fahrer');
      const h = document.createElement('div'); raceGridZeilen(h); if (/ · (Angreifer|Aggressor)/.test(h.textContent)) f.push('Aufstellung zeigt den Typ ohne Fahrer'); ghostCfg.fahrer = 1; raceGridZeilen(h); for (const c of [a, b]) if (h.textContent.indexOf(' · ' + t(kiPerson(c).typ.name)) < 0) f.push('Aufstellung ohne ' + kiPerson(c).typ.name);
    });
    try { ovScreenRender(); } catch (e) { /* ohne Rennen leer */ }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Typ unter dem Namen und in der Aufstellung, ohne NPC-Fahrer nicht' };
  });

  stAdd('Echte NPCs v2.1.36: in der Rennsimulation fahren die Fahrer verschieden schnell, dezent keiner schneller als ohne', () => {
    const f = [], lauf = (fahrer) => { const e = neRennen({ code: 'SR3GLR2GR2G2', saat: 3, sekunden: 100, tempo: [0, 0, 0, 0], start: [0, 3, 6, 9], cfg: { fahrer, leaderBrake: false, wuerzeUeberholen: false } }); return e.runden.map((l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)); };
    const o = lauf(0), d = lauf(1), v = lauf(2), sp = (l) => Math.max(...l) - Math.min(...l), typ = [1, 2, 3, 4].map((i) => kiPerson({ role: 'ghost', device: { name: 'Sim ' + i, id: 'sim-' + i } }).typ.name);
    d.forEach((x, i) => { if (!(x > o[i] * 0.997 && x < o[i] * 1.07)) f.push('Auto ' + (i + 1) + ' dezent ' + x.toFixed(2) + ' s, ohne ' + o[i].toFixed(2) + ' s'); }); if (!(sp(d) > sp(o) + 0.04)) f.push('dezent alle gleich schnell: ' + d.map((x) => x.toFixed(2)).join('/'));
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + typ.join(', ') + ': ohne ' + o.map((x) => x.toFixed(2)).join('/') + ' s, dezent ' + d.map((x) => x.toFixed(2)).join('/') + ' s, ausgepraegt ' + v.map((x) => x.toFixed(2)).join('/') + ' s' };
  });

  // ---- 2.1 SCHALTER RENNVERHALTEN & RENN-ZAEHLER (v2.1.37) ----
  stAdd('Echte NPCs v2.1.37: Rennverhalten-Schalter (Ruhig/Rennen/Realistisch/Eigene Einstellungen), Rueckweg unberuehrt, Rennzaehler', () => {
    const f = [], sel = $('ghost-verhalten'), rec = $('ghost-w-recovery'), recL = $('ghost-w-recovery-lenk');
    if (!sel) return { ok: false, mass: '#ghost-verhalten fehlt' };
    const ids = Object.keys(GHOST_VERHALTEN.rennen);
    const merk = { cfg: Object.assign({}, ghostCfg), rec: rec ? rec.checked : false, recL: recL ? recL.checked : false, z: Object.assign({}, npcRennZaehler), vals: {} };
    for (const id of ids) { const el = $(id); if (el) merk.vals[id] = el.type === 'checkbox' ? el.checked : el.value; }
    try {
      // Erste Zeile direkt unter dem Kopf "NPCs"
      const kopf = [...document.querySelectorAll('#sub-opt-ghosts .opt-head')].find((h) => h.textContent.trim() === 'NPCs');
      if (!kopf || !kopf.nextElementSibling || !kopf.nextElementSibling.contains(sel)) f.push('nicht erste Zeile unter NPCs');
      if (!sel.closest('.opt-row').querySelector('.wip-tag')) f.push('WIP-Marke fehlt');
      if (sicherungRegler().some((el) => el.id === 'ghost-verhalten')) f.push('ghost-verhalten in sicherungRegler');
      // Vorgabe entspricht exakt "Rennen"
      ghostVerhaltenAnwenden('rennen');
      if (sel.value !== 'rennen' || ghostVerhaltenErkennen() !== 'rennen') f.push('Vorgabe nicht rennen: ' + sel.value);
      // Rueckweg bleibt in jeder Stufe unberuehrt (an wie aus)
      for (const rWert of [false, true]) {
        if (rec) { rec.checked = rWert; ghostCfg.wuerzeRecovery = rWert; }
        if (recL) { recL.checked = rWert; ghostCfg.rueckwegLenkung = rWert; }
        for (const stufe of ['ruhig', 'realistisch', 'rennen']) {
          sel.value = stufe; sel.dispatchEvent(new Event('change', { bubbles: true }));
          if (sel.value !== stufe || ghostVerhaltenErkennen() !== stufe) f.push('Stufe ' + stufe + ' nicht erkannt: ' + sel.value);
          if (rec && (rec.checked !== rWert || ghostCfg.wuerzeRecovery !== rWert)) f.push('ghost-w-recovery bei ' + stufe + ' verstellt');
          if (recL && (recL.checked !== rWert || ghostCfg.rueckwegLenkung !== rWert)) f.push('ghost-w-recovery-lenk bei ' + stufe + ' verstellt');
          const soll = GHOST_VERHALTEN[stufe];
          for (const [id, w] of Object.entries(soll)) {
            const el = $(id);
            const ist = el.type === 'checkbox' ? el.checked : String(el.value);
            if (ist !== w) f.push(stufe + ' ' + id + '=' + ist + ' statt ' + w);
          }
          if (ghostCfg.fahrer !== parseInt(soll['ghost-fahrer'], 10)) f.push(stufe + ' ghostCfg.fahrer=' + ghostCfg.fahrer);
        }
      }
      // Einzelschalter aendern -> Eigene Einstellungen; Blaetter-Pfeil ueberspringt die versteckte Option
      const slip = $('ghost-w-slip');
      slip.checked = true; slip.dispatchEvent(new Event('change', { bubbles: true }));
      if (sel.value !== 'eigen' || ghostVerhaltenErkennen() !== 'eigen') f.push('Einzelschalter ergibt nicht eigen: ' + sel.value);
      const pf = sel.nextElementSibling && sel.nextElementSibling.querySelectorAll('.ob-pf');
      if (pf && pf.length === 2) {
        pf[1].click();
        if (sel.value === 'eigen') f.push('Weiter-Pfeil blieb auf eigen');
        const gesehen = new Set();
        for (let i = 0; i < 6; i++) { pf[1].click(); gesehen.add(sel.value); }
        if (gesehen.has('eigen') || gesehen.size !== 3) f.push('Pfeile zeigen falsche Stufen: ' + [...gesehen].join(','));
      }
      // Rennzaehler in der Rennsimulation (Versuche/geschafft/abgebrochen/Beruehrungen)
      const sim = neRennen({ code: 'SR3GLR2GR2G2', saat: 1, sekunden: 90, tempo: [-10, 10], start: [0, 1.2], cfg: { leaderBrake: false } });
      const rz = OMEGA_TEST.npcRennZaehler ? OMEGA_TEST.npcRennZaehler() : null;
      if (!sim || !rz || !(rz.versuche >= 1 && rz.geschafft >= 1)) f.push('Rennzaehler nach Sim: ' + JSON.stringify(rz));
      const txt = npcRennZaehlerText();
      if (txt.indexOf('NPC-Bilanz') < 0 || txt.indexOf('Versuche') < 0) f.push('Bilanztext: ' + txt);
    } finally {
      for (const [id, v] of Object.entries(merk.vals)) {
        const el = $(id); if (!el) continue;
        if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
      }
      if (rec) rec.checked = merk.rec;
      if (recL) recL.checked = merk.recL;
      Object.assign(ghostCfg, merk.cfg);
      Object.assign(npcRennZaehler, merk.z);
      ghostVerhaltenSync();
    }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Ruhig/Rennen/Realistisch/Eigene Einstellungen, Rueckweg unberuehrt, Blaetterpfeile sauber, Rennzaehler aktiv' };
  });

  // ---- SIMULATION ECHT: MASSSTABS-PRESET 1:50 / 1:43 / 1:36 (v2.1.37) ----
  stAdd('Simulation Echt v2.1.37: Massstabs-Preset (1:50 Standard, 1:43, 1:36) skaliert BLE-PWM und Schnellfahr-Lenkung, virtuell unveraendert', () => {
    const f = [], sel = $('setting-lc-echt-massstab');
    if (!sel) return { ok: false, mass: '#setting-lc-echt-massstab fehlt' };
    const merkVal = sel.value, merkM1 = physEngine.config.lcEchtMassstab, merkM2 = physEngine2.config.lcEchtMassstab;
    const merkT1 = physEngine.config.lcEchtTempo, merkT2 = physEngine2.config.lcEchtTempo;
    const merkFh = typeof fahrhilfeModus !== 'undefined' ? fahrhilfeModus : null;
    try {
      if (sel.value !== '50' && merkVal === '50') f.push('Standard nicht 50');
      const opts = [...sel.options].map((o) => o.value).join(',');
      if (opts !== '50,43,36') f.push('Optionen: ' + opts);
      if (!sel.hasAttribute('data-preset-skip')) f.push('data-preset-skip fehlt');
      if (!sel.closest('.opt-row').querySelector('.wip-tag')) f.push('WIP-Marke fehlt');
      if (!sicherungRegler().some((el) => el.id === 'setting-lc-echt-massstab')) f.push('nicht in sicherungRegler');
      // UI -> Engine-Konfiguration
      sel.value = '43'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      if (physEngine.config.lcEchtMassstab !== 43 || physEngine2.config.lcEchtMassstab !== 43) f.push('UI 43 nicht uebernommen');
      sel.value = '36'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      if (physEngine.config.lcEchtMassstab !== 36 || physEngine2.config.lcEchtMassstab !== 36) f.push('UI 36 nicht uebernommen');
      sel.value = '50'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      if (physEngine.config.lcEchtMassstab !== 50) f.push('UI 50 nicht uebernommen');
      // Exakte Faktoren & Komposition mit Simulation Echt-Tempo
      const v50 = lcEchtVollKmh({ lcEchtTempo: 1, lcEchtMassstab: 50 });
      const v43 = lcEchtVollKmh({ lcEchtTempo: 1, lcEchtMassstab: 43 });
      const v36 = lcEchtVollKmh({ lcEchtTempo: 1, lcEchtMassstab: 36 });
      if (Math.abs(v50 - LC_ECHT_VOLL_KMH) > 1e-6) f.push('1:50 vollKmh=' + v50);
      if (Math.abs(v43 - LC_ECHT_VOLL_KMH * 43 / 50) > 1e-6) f.push('1:43 vollKmh=' + v43);
      if (Math.abs(v36 - LC_ECHT_VOLL_KMH * 36 / 50) > 1e-6) f.push('1:36 vollKmh=' + v36);
      const v43T = lcEchtVollKmh({ lcEchtTempo: 1.1, lcEchtMassstab: 43 });
      if (Math.abs(v43T - v43 / 1.1) > 1e-6) f.push('Komposition mit Echt-Tempo falsch');
      // Reale Schrittprobe bei 120 km/h: 1:36 liefert hoeheres BLE-PWM und flacheren Ackermann-Lenkwinkel als 1:43 und 1:50
      if (typeof fahrhilfeModus === 'string') fahrhilfeModus = 'aus';
      const probe = (m) => {
        const eng = new CarreraPhysicsEngine();
        Object.assign(eng.config, physEngine.config, { gran: true, granArt: 'librecorsa', lcEchtTempo: 1, lcEchtMassstab: m, steerExpo: 1, steerResponse: 3 });
        eng.lcAutoId = 'p992gt3r';
        eng.state.driveMode = 'forward';
        eng.state.speedKmh = 120 / TACHO_SCALE;
        let out = null;
        for (let i = 0; i < 6; i++) out = lcEchtSchritt(eng, { throttle: 0.4, brake: 0, steering: 0.5 }, 0.045);
        return { pwm: out.motorPWM, servo: Math.abs(out.servoAngle), kmh: eng.state.speedKmh * TACHO_SCALE };
      };
      const p50 = probe(50), p43 = probe(43), p36 = probe(36);
      if (!(p50.pwm < p43.pwm && p43.pwm < p36.pwm)) f.push('BLE-PWM nicht monoton: ' + [p50.pwm, p43.pwm, p36.pwm].map((x) => x.toFixed(3)).join('/'));
      if (!(p50.servo > p43.servo && p43.servo > p36.servo)) f.push('Lenkkurve nicht ruhiger bei groesserem Massstab: ' + [p50.servo, p43.servo, p36.servo].map((x) => x.toFixed(3)).join('/'));
      if (Math.abs(p50.kmh - p36.kmh) > 0.5) f.push('Tacho-Tempo verschoben: ' + p50.kmh.toFixed(1) + ' vs ' + p36.kmh.toFixed(1));
      return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + '120 km/h PWM 1:50/1:43/1:36=' + [p50.pwm, p43.pwm, p36.pwm].map((x) => (x * 100).toFixed(1) + '%').join('/') + ', Servo=' + [p50.servo, p43.servo, p36.servo].map((x) => x.toFixed(3)).join('/') };
    } finally {
      if (merkFh !== null && typeof fahrhilfeModus === 'string') fahrhilfeModus = merkFh;
      sel.value = merkVal;
      physEngine.config.lcEchtMassstab = merkM1;
      physEngine2.config.lcEchtMassstab = merkM2;
      physEngine.config.lcEchtTempo = merkT1;
      physEngine2.config.lcEchtTempo = merkT2;
    }
  });

  // ---- SIMULATION v2.1.38: 100 % ECHTES AUTO (ECHT & VIRTUELL), 45-GRAD-GRENZE & ECHT-VMAX-DECKEL ----
  stAdd('Simulation v2.1.38: 100 % echtes Auto (Echt & Virtuell), 1:1 Beschleunigung/Bremse/Tacho, 1:50-Geometrie, 45-Grad-Grenze & Echt-Vmax-Deckel', () => {
    const f = [], mass = [];
    const merkFh = typeof fahrhilfeModus !== 'undefined' ? fahrhilfeModus : null;
    const merkHilfen = typeof vfLcHilfenModus === 'function' ? vfLcHilfenModus() : 'realistisch';
    const merkVf = {
      aktiv: VF.aktiv, x: VF.x, y: VF.y, h: VF.h, pts: VF.pts, nrm: VF.nrm, idx: VF.idx,
      frei: VF.frei, gel: VF.gel, lp: VF.lp, P: VF.P, dyn: VF.dyn, tempoFaktor: VF.tempoFaktor,
      rallye: VF.rallye, hub: VF.hubschrauber, feder: VF.feder,
    };
    const merkHand = typeof vfHandling === 'function' ? vfHandling() : 'librecorsa';
    const merkThr = typeof throttleY === 'number' ? throttleY : 0;
    const merkSt = Object.assign({}, physEngine.state);
    const merkCfg = Object.assign({}, physEngine.config);
    try {
      // 1. Keine kuenstlichen Faktoren mehr; identische Pedalrampen und 45-Grad-Anschlag
      if (LC_ECHT_VOLL_KMH !== 4.0) f.push('LC_ECHT_VOLL_KMH=' + LC_ECHT_VOLL_KMH);
      if (LC_ECHT_LEISTUNG_FAKTOR !== 1.0) f.push('LC_ECHT_LEISTUNG_FAKTOR=' + LC_ECHT_LEISTUNG_FAKTOR);
      if (LC_ECHT_BREMS_FAKTOR !== 1.0) f.push('LC_ECHT_BREMS_FAKTOR=' + LC_ECHT_BREMS_FAKTOR);
      if (LC_ECHT_GAS_AUF !== 11 || LC_ECHT_GAS_AB !== 16 || LC_ECHT_BREMS_AUF !== 15 || LC_ECHT_BREMS_AB !== 18) {
        f.push('Pedalrampen abweichend: ' + [LC_ECHT_GAS_AUF, LC_ECHT_GAS_AB, LC_ECHT_BREMS_AUF, LC_ECHT_BREMS_AB].join('/'));
      }
      if (Math.abs(LC_CH_LOCK_RAD - 25 * Math.PI / 180) > 1e-6) f.push('LC_CH_LOCK_RAD != 25 deg');

      // 2. 45-Grad-Grenze auch im 4-Rad-Modell (vfLpLenkung) strikt erzwungen
      const wTest = Object.assign(vfLpWagen('p992gt3r', 0), { lenk: 65 });
      const zTest = vfLpNeu(wTest);
      for (let i = 0; i < 400; i++) vfLpLenkung(zTest, 1, zTest.E, false, 0.002, false);
      const maxDeg = Math.abs(zTest.delta) * 180 / Math.PI;
      if (!(maxDeg <= 45.01 && maxDeg > 40)) f.push('vfLpLenkung 45-Grad-Deckel verletzt: ' + maxDeg.toFixed(2));
      mass.push('Max-Lenkwinkel=' + maxDeg.toFixed(1) + ' deg');

      // 3. Virtuelles Simulation (1:50 gebaute Bahn): exakte Tacho-Paritaet & exakte 1:50 Weg-Skala (VF_EINHEITEN_JE_M)
      vfHandlingSetzen('librecorsa');
      VF.aktiv = true; VF.rallye = false; VF.hubschrauber = false; VF.frei = null; VF.gel = null;
      VF.pts = null; VF.nrm = null; VF.lp = null; VF.dyn = { vy: 0, r: 0 };
      VF.P = vfLpProfil(VF_GT3, 'p992gt3r'); VF.tempoFaktor = 1;
      VF.x = 0; VF.y = 0; VF.h = 0;
      Object.assign(physEngine.config, { gran: true, pacejka: true, tyreBlankets: true, tyreEffect: 1, speedLimitFactor: 1, throttleGamma: 1, brakeGamma: 1, autoShift: true, topSpeedKmh: 4 });
      physEngine.state.driveMode = 'forward';
      physEngine.state.speedKmh = 100 / TACHO_SCALE;
      throttleY = 0;
      const y0 = VF.y;
      for (let i = 0; i < 50; i++) vfLpTeil(0.002, physEngine.state, 0); // 0.1 s bei ~100 km/h
      const distUnits = -(VF.y - y0);
      const vRealMs = VF.lp.vx;
      const erwartUnits = vRealMs * VF_EINHEITEN_JE_M * 0.1;
      const tachoKmh = physEngine.state.speedKmh * TACHO_SCALE;
      if (Math.abs(distUnits - erwartUnits) / Math.max(0.1, erwartUnits) > 0.025) {
        f.push('Virtuell 1:50 Weg falsch: ' + distUnits.toFixed(3) + ' vs ' + erwartUnits.toFixed(3));
      }
      if (Math.abs(tachoKmh - vRealMs * 3.6) > 0.2) {
        f.push('Virtuell Tacho-Abweichung: ' + tachoKmh.toFixed(2) + ' vs ' + (vRealMs * 3.6).toFixed(2));
      }
      mass.push('Virtuell 1:50 Weg=' + distUnits.toFixed(2) + '/' + erwartUnits.toFixed(2) + ' Einh, Tacho=' + tachoKmh.toFixed(1) + ' km/h');

      // 4. Technischer Echt-Vmax-Deckel (272.5 / 234.4 / 196.2 km/h) + sofortiges Bremsansprechen ohne Totzone,
      //    waehrend virtuelles F1 unbegrenzt ueber 315 km/h laeuft
      if (typeof fahrhilfeModus === 'string') fahrhilfeModus = 'aus';
      if (typeof vfLcHilfenModusSetzen === 'function') vfLcHilfenModusSetzen('realistisch');
      const laufVmax = (m) => {
        const eng = new CarreraPhysicsEngine();
        Object.assign(eng.config, GRAN_WERTE.librecorsa, { gran: true, pacejka: true, tyreBlankets: true, tyreEffect: 0, brakeFadeEffect: 0, fuelWeightEffect: 0, accelerationFactor: 1, brakeDecelBase: 0.72, steerResponse: 3.0, lcEchtTempo: 1, lcEchtMassstab: m, autoShift: true, topSpeedKmh: 4, speedLimitFactor: 1 });
        eng.setLcAuto('redbull');
        eng.state.driveMode = 'forward';
        let out = null;
        for (let i = 0; i < 320; i++) out = lcEchtSchritt(eng, { throttle: 1, brake: 0, steering: 0 }, 0.045); // 14.4 s Vollgas
        const vmax = eng.state.speedKmh * TACHO_SCALE;
        const pwmTop = out.motorPWM;
        // 3 Brems-Takte (135 ms): PWM muss sofort deutlich fallen (keine Totzone ueber Hardware-Vmax)
        let outB = null;
        for (let i = 0; i < 3; i++) outB = lcEchtSchritt(eng, { throttle: 0, brake: 1, steering: 0 }, 0.045);
        return { vmax, pwmTop, pwmAfterBrake: outB.motorPWM, abs: eng.state.lcAbsLvl, tc: eng.state.lcTcLvl };
      };
      const r50 = laufVmax(50), r43 = laufVmax(43), r36 = laufVmax(36);
      if (Math.abs(r50.vmax - 272.5) > 1.5 || r50.pwmTop < 0.99) f.push('Echt 1:50 Vmax-Deckel: ' + r50.vmax.toFixed(1) + ' PWM=' + r50.pwmTop.toFixed(3));
      if (Math.abs(r43.vmax - 234.35) > 1.5 || r43.pwmTop < 0.99) f.push('Echt 1:43 Vmax-Deckel: ' + r43.vmax.toFixed(1));
      if (Math.abs(r36.vmax - 196.2) > 1.5 || r36.pwmTop < 0.99) f.push('Echt 1:36 Vmax-Deckel: ' + r36.vmax.toFixed(1));
      if (!(r50.pwmAfterBrake < 0.96)) f.push('Echt Vmax Brems-Totzone: pwmAfterBrake=' + r50.pwmAfterBrake.toFixed(3));
      if (r50.abs !== 0 || r50.tc !== 0) f.push('Echt F1 hat serienwidrig ABS/TC: ' + r50.abs + '/' + r50.tc);

      // Virtuell F1 ohne Hardware-Vmax-Deckel: erreicht > 315 km/h
      VF.lp = null; VF.P = vfLpProfil(VF_GT3, 'formel26');
      physEngine.state.driveMode = 'forward'; physEngine.state.speedKmh = 0; throttleY = 1;
      for (let i = 0; i < 6000; i++) vfLpTeil(0.002, physEngine.state, 0); // 12 s Vollgas
      const virtF1Vmax = physEngine.state.speedKmh * TACHO_SCALE;
      if (!(virtF1Vmax > 315)) f.push('Virtuell F1 faelschlich gedeckelt: ' + virtF1Vmax.toFixed(1) + ' km/h');
      mass.push('Echt Vmax 1:50/1:43/1:36=' + [r50.vmax, r43.vmax, r36.vmax].map((x) => x.toFixed(1)).join('/') + ' km/h (Bremse->' + (r50.pwmAfterBrake * 100).toFixed(0) + '%), Virt F1=' + virtF1Vmax.toFixed(0) + ' km/h');

      // 5. Echte 1:50 Stand-Kinematik mit kalibrierter CH-Servo-Kennlinie (25 Grad CH-Volleinschlag)
      const eKin = new CarreraPhysicsEngine();
      Object.assign(eKin.config, GRAN_WERTE.librecorsa, { gran: true, pacejka: true, tyreBlankets: true, tyreEffect: 0, steerResponse: 3.0, lcEchtMassstab: 50, lcEchtTempo: 1 });
      eKin.setLcAuto('porsche911');
      eKin.state.driveMode = 'forward'; eKin.state.speedKmh = 0;
      let sStand = 0;
      for (let i = 0; i < 20; i++) sStand = lcEchtSchritt(eKin, { throttle: 0, brake: 0, steering: 1 }, 0.045).servoAngle;
      const deltaStand = Math.atan((0.054 * 50 / 2.507) * Math.tan(20 * Math.PI / 180));
      const erwStand = lcEchtServoAusWinkel(deltaStand, 0);
      if (Math.abs(sStand - erwStand) > 0.03 || sStand < 0.85) f.push('Stand-CH-Lenkung falsch: ' + sStand.toFixed(3) + ' vs ' + erwStand.toFixed(3));
      mass.push('Stand-CH-Servo=' + sStand.toFixed(3) + ' (soll ' + erwStand.toFixed(3) + ')');
    } finally {
      if (typeof vfLpEnde === 'function') vfLpEnde();
      if (merkFh !== null && typeof fahrhilfeModus === 'string') fahrhilfeModus = merkFh;
      if (typeof vfLcHilfenModusSetzen === 'function') vfLcHilfenModusSetzen(merkHilfen);
      if (typeof vfHandlingSetzen === 'function') vfHandlingSetzen(merkHand);
      Object.assign(VF, merkVf);
      throttleY = merkThr;
      Object.assign(physEngine.state, merkSt);
      Object.assign(physEngine.config, merkCfg);
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + mass.join('; ') };
  });

  // ---- VIRTUELL v2.1.39: KONTEXTABHAENGIGES HANDLING (RALLYE NUR RALLYE/OFFROAD, DRIFT NUR SPORTWAGEN) ----
  stAdd('Virtuell v2.1.39: Kontextabhaengiges Handling (Rallye nur auf Rallye/Gravel Park, Drift nur fuer Sportwagen, sonst Simulation & Hybrid-Echt)', () => {
    const f = [], mass = [];
    const lies = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const setz = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* egal */ } };
    const merkH = lies(VF_HANDLING_STORE), merkA = lies(VF_AUTO_STORE), merkS = lies(VF_STRECKE_STORE), merkAkt = VF.aktiv;
    try {
      VF.aktiv = false;
      const ids = (a, s) => vfHandlingModiFuer(a, s).map((m) => m.id).join(',');
      if (ids('corvettec8r', '') !== 'librecorsa,schnell') f.push('GT-Cup auf Bahn: ' + ids('corvettec8r', ''));
      if (ids('formel26', 'hockenheim') !== 'librecorsa,schnell') f.push('F1 auf Hockenheim: ' + ids('formel26', 'hockenheim'));
      if (ids('p917k', 'nordschleife') !== 'librecorsa,schnell') f.push('Classic Race auf Nordschleife: ' + ids('p917k', 'nordschleife'));
      if (ids('gtr_r34', '') !== 'librecorsa,schnell,drift') f.push('Sportwagen auf Bahn: ' + ids('gtr_r34', ''));
      if (ids('countach89', 'hockenheim') !== 'librecorsa,schnell,drift') f.push('Countach auf Hockenheim: ' + ids('countach89', 'hockenheim'));
      if (ids('rally_quattro', 'gravelpark') !== 'librecorsa,schnell,rallye') f.push('Gravel Park: ' + ids('rally_quattro', 'gravelpark'));
      if (ids('rally_quattro', 'rallye') !== 'rallye') f.push('Infinite Rallye: ' + ids('rally_quattro', 'rallye'));
      // Gespeicherte Wahl 'drift' faellt bei GT3 sauber auf 'schnell' (Hybrid-Echt, Standard ab v2.1.54) zurueck, gilt aber sofort wieder bei Sportwagen
      setz(VF_STRECKE_STORE, '');
      setz(VF_AUTO_STORE, 'gtr_r34'); vfHandlingSetzen('drift');
      if (vfHandling() !== 'drift') f.push('Sportwagen + drift -> ' + vfHandling());
      setz(VF_AUTO_STORE, 'corvettec8r'); vfHandlingCache = null;
      if (vfHandling() !== 'schnell') f.push('GT-Cup + gespeichertes drift fiel nicht auf schnell: ' + vfHandling());
      setz(VF_STRECKE_STORE, 'gravelpark'); vfHandlingSetzen('rallye');
      if (vfHandling() !== 'rallye') f.push('Gravel Park + rallye -> ' + vfHandling());
      setz(VF_STRECKE_STORE, 'hockenheim'); vfHandlingCache = null;
      if (vfHandling() !== 'schnell') f.push('Hockenheim + gespeichertes rallye fiel nicht auf schnell: ' + vfHandling());
      mass.push('GT=' + ids('corvettec8r', '') + ', Supercar=' + ids('gtr_r34', '') + ', Gravel=' + ids('rally_quattro', 'gravelpark') + ', Rallye=' + ids('rally_quattro', 'rallye'));
    } finally {
      VF.aktiv = merkAkt;
      setz(VF_HANDLING_STORE, merkH); setz(VF_AUTO_STORE, merkA); setz(VF_STRECKE_STORE, merkS);
      vfHandlingCache = null;
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + mass.join('; ') };
  });

  // ---- VIRTUELL v2.1.54: STANDARD-HANDLING HYBRID-ECHT (SCHNELL) STATT SIMULATION ----
  stAdd('Virtuell v2.1.54: Standard-Handling ist Hybrid-Echt (schnell) statt Simulation, echtes Fahren bleibt Sport', () => {
    const f = [], mass = [];
    const lies = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const setz = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* egal */ } };
    const merkH = lies(VF_HANDLING_STORE), merkA = lies(VF_AUTO_STORE), merkS = lies(VF_STRECKE_STORE), merkAkt = VF.aktiv;
    try {
      VF.aktiv = false;
      setz(VF_AUTO_STORE, 'corvettec8r');
      setz(VF_STRECKE_STORE, '');
      setz(VF_HANDLING_STORE, null);
      vfHandlingCache = null;
      if (vfHandling() !== 'schnell') f.push('Ohne Wahl nicht schnell: ' + vfHandling());
      if (vfHandlingName('schnell') !== t('Hybrid-Echt')) f.push('Name geaendert: ' + vfHandlingName('schnell'));
      if (vfHandlingName('unbekannt') !== t('Hybrid-Echt')) f.push('Fallback-Name nicht Hybrid-Echt: ' + vfHandlingName('unbekannt'));
      // Simulation bleibt direkt waehlbar, altes gt3 mappt weiter auf librecorsa
      vfHandlingSetzen('librecorsa');
      if (vfHandling() !== 'librecorsa') f.push('Simulation nicht waehlbar: ' + vfHandling());
      vfHandlingSetzen('gt3');
      if (vfHandling() !== 'librecorsa') f.push('Alt-gt3 nicht librecorsa: ' + vfHandling());
      // Echtes Fahren: Standard bleibt Sport (pacejka)
      const pm = $('phys-mode');
      const selOpt = pm && [...pm.options].find((o) => o.defaultSelected);
      if (!selOpt || selOpt.value !== 'pacejka') f.push('Echt-Default nicht pacejka/Sport: ' + (selOpt && selOpt.value));
      mass.push('Virtuell Default=schnell (' + vfHandlingName('schnell') + '), Simulation waehlbar, Echt Default=Sport');
    } finally {
      VF.aktiv = merkAkt;
      setz(VF_HANDLING_STORE, merkH); setz(VF_AUTO_STORE, merkA); setz(VF_STRECKE_STORE, merkS);
      vfHandlingCache = null;
    }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : mass.join('; ') };
  });

  // ---- TON v2.1.39: NATUERLICHES ANFAHREN OHNE HOHES DREHZAHL-PLATEAU ----
  stAdd('Ton v2.1.39: Natuerliches Anfahren ohne hohes Drehzahl-Plateau (LibreCorsa-Kupplung & Motor-Synth, 0-100 km/h intakt)', () => {
    const f = [], mass = [];
    const alt = { ctx: audioCtx, an: extrasOn, kl: knallVolume };
    try {
      // 1. LibreCorsa GT3 Vollgas-Start: kein 5800-RPM-CVT-Plateau bei 10-40 km/h, 0-100 bleibt ~2,7-3,8 s
      const w = vfLpWagen('p992gt3r', 0), z = vfLpNeu(w);
      let rpm20 = 0, rpm60 = 0, t100 = null;
      const eVoll = Object.assign({}, z.E, { gas: 1, bremse: 0, abs: 5, tc: 5, autoShift: true, leer: false, rueck: false });
      for (let i = 1; i <= 2500; i++) {
        vfLpSchritt(z, eVoll, 0.002);
        const kmh = z.vx * 3.6;
        if (!rpm20 && kmh >= 20) rpm20 = z.n;
        if (!rpm60 && kmh >= 60) rpm60 = z.n;
        if (t100 === null && kmh >= 100) t100 = i * 0.002;
      }
      if (!(rpm20 > 2000 && rpm20 < 4300)) f.push('GT3 Anfahr-Drehzahl bei 20 km/h zu hoch/tief: ' + Math.round(rpm20));
      if (!(rpm60 > rpm20 + 600)) f.push('GT3 Drehzahl steigt nicht deutlich von 20 auf 60 km/h: ' + Math.round(rpm20) + ' -> ' + Math.round(rpm60));
      if (t100 === null || t100 < 2.3 || t100 > 4.2) f.push('GT3 0-100 km/h unplausibel: ' + (t100 ? t100.toFixed(2) : '>5') + ' s');
      mass.push('GT3 20/60 km/h=' + Math.round(rpm20) + '/' + Math.round(rpm60) + ' norm, 0-100=' + (t100 ? t100.toFixed(2) : '?') + ' s');

      // 2. Motor-Synth: bei aktivem LibreCorsa (st.lcAutoId) kein kuenstlicher K.schleif-Boden
      const param = () => { const p = { ziel: null, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime(v) { p.ziel = v; }, setTargetAtTime(v) { p.ziel = v; } }; return p; };
      audioCtx = { currentTime: 1 }; extrasOn = true; knallVolume = 0.5;
      const P = motorSynthSatz('p992gt3r');
      const S = { laut: 1, master: { gain: param() }, nodes: [], kern: { node: { port: { postMessage() {} } }, P, fern: null, rpm: param(), last: param(), r: [P.min, 0, P.min, 0], l: [0, 0, 0, 0], ab: performance.now(), takt: 0.045, lastVor: 0, rpmVor: 0, schleif: 0, gang: 0, begrAb: 0, begr: false, tc: 0, knallLaut: 0.5, stillAb: 0, wach: true, cpu: 0 } };
      const M = { state: { currentGear: 0, isShifting: false, onLimiter: false, driveMode: 'forward', lcAutoId: 'p992gt3r', speedKmh: 0.2 }, config: { shiftMs: 120 } };
      for (let i = 0; i < 30; i++) { S.kern.ab = performance.now() - 45; motorSynthTakt(S, P.min + 400, 1, false, M, 1); }
      if (Math.abs(S.kern.rpm.ziel - (P.min + 400)) > 5) f.push('LibreCorsa-RPM vom Synth kuenstlich angehoben: ' + Math.round(S.kern.rpm.ziel) + ' statt ' + Math.round(P.min + 400));
      mass.push('Synth LC-Durchreichung=' + Math.round(S.kern.rpm.ziel) + ' RPM');
    } finally {
      audioCtx = alt.ctx; extrasOn = alt.an; knallVolume = alt.kl;
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + mass.join('; ') };
  });

  // ---- ONLINE v2.1.39: GESCANNTE STRECKE + TRAINING (ECHT & VIRTUELL) + TAGES-ANONYMISIERUNG ----
  stAdd('Online v2.1.39: Gescannte Strecke + Training (Echt & Virtuell) speichert online & anonymisiert Zeitstempel auf Tag (YYYY-MM-DD)', () => {
    const f = [], mass = [];
    const m = stSkMerken();
    const merkTiles = currentTrackTiles, merkState = raceState, merkMode = raceMode, merkTm = trackMode;
    const merkSend = typeof chAusgangSenden === 'function' ? chAusgangSenden : null;
    const merkSkStrecke = localStorage.getItem(VF_STRECKE_STORE);
    const merkVF = { aktiv: VF.aktiv, extern: VF.extern, mpZeiten: VF.mpZeiten, studie: VF.studie, freiId: VF.freiId, gegen: VF.gegen, tiles: VF.tiles, zeitLauf: VF.zeitLauf, modus: VF.modus };
    const merkScan = Object.assign({}, garageScan);
    try {
      // 1. Tages-Anonymisierung: niemals Stunden/Minuten/Sekunden in ISO, ms oder Anzeige
      const probeIso = '2026-12-30T14:37:52.123Z';
      if (zeitTagIso(probeIso) !== '2026-12-30') f.push('zeitTagIso: ' + zeitTagIso(probeIso));
      const msTag = zeitTagMs(probeIso);
      if (msTag !== Date.UTC(2026, 11, 30) || (msTag % 86400000) !== 0) f.push('zeitTagMs nicht Mitternacht UTC: ' + msTag);
      const anz = zeitTagAnzeige(probeIso);
      if (!anz || /:/.test(anz) || anz.indexOf('14') >= 0 || anz.indexOf('37') >= 0) f.push('zeitTagAnzeige enthaelt Uhrzeit: ' + anz);

      // 2. Gescannte Strecke (garageScanTick) setzt currentTrackTiles & virtuelle Strecke auf gebaute Bahn, ohne Scan-Kacheln zu verschleppen
      localStorage.setItem(VF_STRECKE_STORE, 'hockenheim');
      garageScan.aktiv = true; garageScan.car = null; garageScan.seq = []; garageScan.roh = [];
      garageScan.boxPaarOffen = false; garageScan.started = false; garageScan.sperreVor = false;
      garageScan.sperreFlanke = false; garageScan.versuch = 1; garageScan.lastCount = null; garageScan.votes = {};
      const scanPaket = (cnt, code) => { const b = new Uint8Array(19); b[0] = 0xaf; b[2] = 0x9c; b[11] = cnt & 0xff; b[12] = code; return b; };
      const scanCodes = [0x02, 0x01, 0x02, 0x04, 0x04, 0x04, 0x02, 0x02, 0x04, 0x04, 0x04, 0x01, 0x02];
      let sc = 1;
      for (const c of scanCodes) { for (let k = 0; k < 3; k++) garageScanTick(scanPaket(sc, c)); sc++; }
      if (!currentTrackTiles || currentTrackTiles.length < 7) f.push('Scan-Strecke nicht uebernommen: ' + (currentTrackTiles && currentTrackTiles.length));
      if (vfStreckeWahl() !== '') f.push('Scan schaltet virtuelle Strecke nicht auf gebaute Bahn: ' + vfStreckeWahl());
      const key = skSchluessel(currentTrackTiles);
      const minMs = chMinRundeMs({ code: trackToCode(currentTrackTiles, 0), runden: 1 });
      const gelesen = currentTrackTiles.slice(1).map((x) => x.type);

      // 3. Echtes Training (practice) auf der gescannten Strecke: Online-Upload + Tages-Anonymisierung
      let sends = 0;
      chAusgangSenden = () => { sends++; };
      localStorage.setItem(CH_AUSGANG, '[]');
      localStorage.removeItem(SK_STORE);
      localStorage.removeItem(SK_V_STORE);
      skOptSetzen({ sync: true });
      trackMode = 'on'; raceMode = 'practice'; raceState = 'racing';
      VF.aktiv = false; skLauf = null; skFreiLauf = null; skGelesenLeeren();
      // Simuliere verschmutzte Anlauf-Kacheln + Reset via skGelesenLeeren (wie nach Scan/Anlauf)
      skTeilGelesen(0x02); skTeilGelesen(0x02); skGelesenLeeren();
      gelesen.forEach((c) => skTeilGelesen(c));
      const rEchtMs = Math.round(minMs * 1.45);
      skRunde(0, rEchtMs, false);
      const ergEcht = skTrainAbschliessen(true);
      if (!ergEcht || !ergEcht.gesendet) f.push('Echtes Training auf gescannter Strecke nicht online gesendet');
      if (ergEcht && (ergEcht.eintrag.datum % 86400000) !== 0) f.push('Echtes Training Datum nicht tagesanonym: ' + ergEcht.eintrag.datum);

      // 4. Freie Fahrt nach beendeter Sitzung (raceState === 'finished') sammelt Kacheln weiter sauber ein
      raceState = 'finished'; skGelesenLeeren();
      gelesen.forEach((c) => skTeilGelesen(c));
      if (skGelesen.length !== gelesen.length) f.push('raceState=finished ignoriert Kacheln: ' + skGelesen.length + '/' + gelesen.length);

      // 5. Virtuelles Training auf derselben gescannten Strecke: Online-Upload + Tages-Anonymisierung
      VF.aktiv = true; VF.extern = null; VF.mpZeiten = false; VF.studie = false; VF.freiId = ''; VF.gegen = false;
      VF.tiles = currentTrackTiles.slice(); VF.modus = 'practice';
      const rVirtMs = Math.round(minMs * 1.85);
      VF.zeitLauf = { runden: [rVirtMs], minMs };
      vfZeitenAbschluss(true);
      const qV = chAusgangLesen().filter((x) => x.art === 'strecke-zeit' && x.fahrt === 'virtuell' && x.strecke === key);
      if (qV.length !== 1 || qV[0].zeit_ms !== rVirtMs) f.push('Virtuelles Training auf gescannter Strecke nicht online: ' + JSON.stringify(qV));
      const vLok = skVLokalAlle()[key] || [];
      if (!vLok.length || (vLok[0].datum % 86400000) !== 0) f.push('Virtuelles Training Datum nicht tagesanonym: ' + JSON.stringify(vLok));
      if (!VF.zeitLauf || VF.zeitLauf.runden.length !== 0) f.push('vfZeitenAbschluss(true) setzt zeitLauf nicht sauber zurueck');

      // 6. Bestenlisten-Anzeige zeigt nur Tag (kein HH:MM)
      const host = document.createElement('div');
      skOnline.zeiten[key] = { at: Date.now(), stand: Date.now(), zeiten: [{ zeitpunkt: probeIso, zeit_ms: rEchtMs, fahrer: 'Lukas', geraet: 'gTest', runden_ms: [rEchtMs], fahrgefuehl: skFgAktuell() }] };
      skFgWahl = skFgAktuell();
      skZeichnen(host, key);
      if (host.textContent.indexOf(anz) < 0 || /14:37/.test(host.textContent)) f.push('skZeichnen zeigt falschen Tag/Uhrzeit: ' + host.textContent.slice(0, 180));
      if (sends < 2) f.push('Online-Versand nicht fuer Echt + Virtuell angestossen: sends=' + sends);
      mass.push('Key=' + key + ', Tag=' + anz + ', Echt+Virtuell=' + sends + ' Uploads');
    } finally {
      Object.assign(garageScan, merkScan);
      Object.assign(VF, merkVF);
      if (merkSend) chAusgangSenden = merkSend;
      currentTrackTiles = merkTiles; raceState = merkState; raceMode = merkMode; trackMode = merkTm;
      if (merkSkStrecke === null) localStorage.removeItem(VF_STRECKE_STORE); else localStorage.setItem(VF_STRECKE_STORE, merkSkStrecke);
      stSkZurueck(m);
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + mass.join('; ') };
  });

  // ---- VIRTUELL v2.1.40: GARAGE RECHTS BEREINIGT & GRUPPIERT + 2D-CONTROLLER-NAVIGATION MIT X-AKTIVIERUNG ----
  stAdd('Virtuell v2.1.40: Garage ohne Auto/Lackierung/Strecke rechts, Auto vor Umgebung gruppiert, 2D-Controller-Navigation & X zum Aendern', () => {
    const f = [], mass = [];
    const merkTab = typeof kAktiverTab === 'function' ? kAktiverTab() : '';
    const merkFm = localStorage.getItem(FAHR_MODUS_STORE);
    const merkSt = localStorage.getItem(VF_STRECKE_STORE);
    const merkTz = typeof vfTageszeit === 'function' ? vfTageszeit().id : null;
    const merkHand = typeof vfHandling === 'function' ? vfHandling() : null;
    try {
      localStorage.setItem(VF_STRECKE_STORE, '');
      vfHandlingSetzen('librecorsa');
      vfGarageZeigen();
      const opt = $('vg-optionen'), vor = $('vg-vorschau');
      if (!opt || !vor) return { ok: false, mass: 'Garage DOM fehlt' };
      // 1. Rechts kein Auto, Lackierung, Strecke
      const titel = [...opt.querySelectorAll('.gk-zeile')].map((z) => vfZeileTitel(z));
      for (const weg of ['Auto', 'Lackierung', 'Strecke']) {
        if (titel.indexOf(t(weg)) >= 0) f.push('Verbotene Zeile rechts noch vorhanden: ' + weg);
      }
      if (!vor.querySelector('.vf-vorschau[data-vf-auto-wahl]')) f.push('Vorschaubild-Wahl links fehlt');
      // 2. Gruppen: erst Auto, darunter Umgebung
      const koepfe = [...opt.querySelectorAll('.vg-gruppe-titel')].map((h) => h.dataset.vgGruppe);
      if (koepfe.join(',') !== 'auto,umgebung') f.push('Gruppenkoepfe falsch: ' + koepfe.join(','));
      const gruppenFolge = [...opt.querySelectorAll('.gk-zeile, .vf-opt-weiter')].map((el) => el.dataset.vgGruppe);
      const ersterUmg = gruppenFolge.indexOf('umgebung');
      const letzterAuto = gruppenFolge.lastIndexOf('auto');
      if (ersterUmg < 0 || letzterAuto < 0 || !(letzterAuto < ersterUmg)) {
        f.push('Auto- und Umgebungspunkte gemischt: ' + gruppenFolge.join(','));
      }
      const zSprit = opt.querySelector('[data-feld="sprit"]');
      const zReif = opt.querySelector('[data-feld="reifen-verschleiss"]');
      if (!zSprit || !zReif || zSprit.dataset.vgGruppe !== 'auto' || zReif.dataset.vgGruppe !== 'auto') {
        f.push('Tankverbrauch/Reifenverschleiss nicht in Gruppe Auto');
      }
      // 3. 2D-Controller-Navigation & X-Aktivierung
      menuNavEnsureContext();
      const rows = () => menuNavRows();
      const cur = () => rows()[menuNavIndex] || null;
      const seite = (dir) => { menuNavSeitwaerts(dir, true); menuNavAdjustGehalten(dir, false); };
      // Kopfzeile erreichbar und links <-> rechts schaltbar
      const iZur = rows().findIndex((r) => r.vgKey === 'vg-zurueck');
      const iEin = rows().findIndex((r) => r.vgKey === 'vg-einstellungen');
      if (iZur < 0 || iEin < 0) f.push('Kopfzeile nicht in menuNavRows');
      else {
        menuNavIndex = iZur; menuNavGezeigt = true; menuNavArmed = false; menuNavRender();
        seite('right');
        if (!cur() || cur().vgKey !== 'vg-einstellungen') f.push('Kopf rechts springt nicht auf Optionen Virtuell: ' + (cur() && cur().vgKey));
        seite('left');
        if (!cur() || cur().vgKey !== 'vg-zurueck') f.push('Kopf links springt nicht auf Fahren: ' + (cur() && cur().vgKey));
      }
      // Links <-> Rechts zwischen Vorschau und Optionen ohne versehentliche Wertaenderung
      const iVor = rows().findIndex((r) => r.vgKey === 'vf-vorschau');
      if (iVor < 0) f.push('Vorschau nicht in menuNavRows');
      else if (menuNavVGarageZweispaltig()) {
        menuNavIndex = iVor; menuNavGezeigt = true; menuNavArmed = false; menuNavRender();
        const tzVorher = vfTageszeit().id;
        seite('right');
        if (!cur() || cur().vgZone !== 'rechts') f.push('Rechts von Vorschau bleibt in Zone ' + (cur() && cur().vgZone));
        seite('left');
        if (!cur() || cur().vgZone !== 'links') f.push('Links von Optionen (unbewaffnet) wechselt nicht nach links: ' + (cur() && cur().vgZone));
        if (vfTageszeit().id !== tzVorher) f.push('Unbewaffnetes Links/Rechts hat Tageszeit veraendert');
      }
      // X bewaffnet eine Einstellungszeile, erst dann aendert Rechts den Wert und haelt Fokus + Armed-Zustand
      const iTz = rows().findIndex((r) => r.el && r.el.dataset && r.el.dataset.feld === 'tageszeit');
      if (iTz < 0) f.push('Tageszeit nicht in menuNavRows');
      else {
        menuNavIndex = iTz; menuNavGezeigt = true; menuNavArmed = false; menuNavRender();
        const tz0 = vfTageszeit().id;
        seite('right');
        if (vfTageszeit().id !== tz0) f.push('Rechts ohne X hat Tageszeit verstellt');
        // X druecken -> armed
        menuNavIndex = rows().findIndex((r) => r.el && r.el.dataset && r.el.dataset.feld === 'tageszeit');
        menuNavActivate();
        if (!menuNavArmed) f.push('X bewaffnet Tageszeit nicht');
        if (!cur() || !cur().el.classList.contains('menu-nav-armed')) f.push('menu-nav-armed Klasse fehlt');
        seite('right');
        if (vfTageszeit().id === tz0) f.push('Rechts nach X verstellt Tageszeit nicht');
        if (!menuNavArmed) f.push('Armed-Zustand ging beim Neuzeichnen verloren');
        if (!cur() || cur().el.dataset.feld !== 'tageszeit') f.push('Fokus sprang beim Aendern weg: ' + (cur() && cur().vgKey));
        // Kreis (konsoleZurueck) beendet Aendern statt die Garage zu verlassen
        if (!konsoleZurueck() || !vfGarageSeiteOffen() || menuNavArmed) f.push('Kreis im Armed-Modus verlaesst Garage oder loest nicht ab');
        // X erneut: bewaffnen und wieder abwaehlen
        menuNavActivate();
        if (!menuNavArmed) f.push('Zweites X bewaffnet nicht');
        menuNavActivate();
        if (menuNavArmed) f.push('X loest Armed-Modus nicht wieder auf');
      }
      mass.push('Gruppen=' + koepfe.join('/') + ', Zeilen=' + titel.length + ', 2D+X ok');
    } finally {
      menuNavArmed = false;
      if (merkSt === null) localStorage.removeItem(VF_STRECKE_STORE); else localStorage.setItem(VF_STRECKE_STORE, merkSt);
      if (merkTz !== null && typeof vfTageszeitSetzen === 'function') vfTageszeitSetzen(merkTz);
      if (merkHand) vfHandlingSetzen(merkHand);
      if (merkFm === null) localStorage.removeItem(FAHR_MODUS_STORE); else fahrModusSetzen(merkFm);
      if (merkTab) showTab(merkTab);
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + mass.join('; ') };
  });

  // ---- DRIVATAR v2.1.40: STRECKENUEBERGREIFENDE DRIVATARE & AUSWAHL-POPUP MIT GESCHAETZTER ZEIT ----
  stAdd('Drivatar v2.1.40: Streckenuebergreifende Drivatare (Transfer-Modell) & Auswahl-Popup mit geschaetzter Zeit', () => {
    const f = [], mass = [];
    let roh = null;
    try { roh = localStorage.getItem(DV_STORE); } catch (e) { roh = null; }
    const merkVfDv = localStorage.getItem(VF_DV_STORE);
    const merkVfWahl = localStorage.getItem(VF_DV_WAHL_STORE);
    const merkTiles = currentTrackTiles;
    const fKi = kiTestRahmen((fe, car) => {
      localStorage.removeItem(DV_STORE); dvDaten = null;
      localStorage.removeItem(VF_DV_STORE); localStorage.removeItem(VF_DV_WAHL_STORE);
      // Strecke A: schnelle Person (Faktor ~0,82 zur Referenz) mit Brems-/Gas-Proben & Runden
      const tilesA = codeToTrack('SG2RLGR3LGHLGLJR4G3R2').tiles;
      const rzA = dvRefZeiten(tilesA), tA = [0];
      const hA = rzA.ref.map((rf, k) => Math.round(rf * (rzA.kats[k] === 'haarnadel' ? 0.92 : 0.80)));
      for (let k = 1; k < tilesA.length; k++) tA.push(tA[k - 1] + hA[k - 1]);
      const msA = tA[tilesA.length - 1] + hA[tilesA.length - 1];
      const spA = { v: 1, code: trackToCode(tilesA, 0), n: tilesA.length, ms: msA, teile: tA, proben: dvTestProben(tA, msA, 0.14, 12) };
      const xSchnell = dvAusSpur(spA, 'Lukas', 'gLukas', 'online', { liste: 'community|c1', runden: [msA, msA + 120, msA - 90, msA + 60] });
      // Strecke B: langsamere Person (Faktor ~1,12 zur Referenz) auf einem Oval ohne Haarnadeln
      const tilesB = codeToTrack('SR3G2R3G').tiles;
      const rzB = dvRefZeiten(tilesB), tB = [0];
      const hB = rzB.ref.map((rf) => Math.round(rf * 1.12));
      for (let k = 1; k < tilesB.length; k++) tB.push(tB[k - 1] + hB[k - 1]);
      const msB = tB[tilesB.length - 1] + hB[tilesB.length - 1];
      dvAusSpur({ v: 1, code: trackToCode(tilesB, 0), n: tilesB.length, ms: msB, teile: tB }, 'Mira', 'gMira', 'online', { liste: 'strecke|b' });
      // Strecke C: fuer beide komplett UNBEKANNTE Strecke mit Geraden, Kurven und Haarnadel
      const tilesC = codeToTrack('SG3HG2R3G2R3').tiles;
      currentTrackTiles = tilesC;
      // 1. dvFuerStrecke bleibt exakt-only, dvAlleFuerStrecke liefert beide uebertragen & sortiert
      if (dvFuerStrecke(tilesC).length !== 0) fe.push('dvFuerStrecke enthaelt fremde Strecken');
      const alleC = dvAlleFuerStrecke(tilesC);
      if (alleC.length !== 2) { fe.push('dvAlleFuerStrecke(C): ' + alleC.length + ' statt 2'); return; }
      const pLukas = alleC.find((x) => x.fahrer === 'Lukas'), pMira = alleC.find((x) => x.fahrer === 'Mira');
      if (!pLukas || !pMira || !pLukas.geschaetzt || !pMira.geschaetzt) fe.push('Uebertragene Drivatare nicht als geschaetzt markiert');
      if (!(pLukas.ms < pMira.ms)) fe.push('Schnellere Person nicht schneller geschaetzt: ' + pLukas.ms + ' vs ' + pMira.ms);
      if (alleC[0].fahrer !== 'Lukas') fe.push('Reihenfolge nicht schnellster zuerst');
      if (pLukas.teile.length !== tilesC.length || pLukas.teile[0] !== 0) fe.push('Uebertragene Teilzeiten ungueltig');
      if (!pLukas.ch || !(pLukas.ch.streu > 0)) fe.push('Streuung wurde nicht uebertragen');
      // 2. Selbstkonsistenz: Projektion von Lukas auf seine eigene Strecke A trifft innerhalb 5 %
      const selbstA = dvUebertragen([xSchnell], tilesA);
      const abwSelbst = Math.abs(selbstA.ms / msA - 1);
      if (!(abwSelbst < 0.05)) fe.push('Selbstkonsistenz ' + (abwSelbst * 100).toFixed(1) + ' % daneben');
      // 3. Streckenwechsel behaelt gewaehlte Person (A -> C ueber Personenschluessel)
      dvWahlSetzen(car, xSchnell.id);
      const wC = dvWahl(car, tilesC);
      if (!wC || wC.fahrer !== 'Lukas' || !wC.geschaetzt) fe.push('dvWahl folgt Person beim Streckenwechsel nicht');
      // 4. Virtuelle NPCs nutzen uebertragene Drivatare auf unbekannter Strecke C
      const vL = vfDvListe(tilesC, false, '');
      if (vL.length !== 2 || !vL[0].geschaetzt) fe.push('vfDvListe liefert keine uebertragenen Drivatare: ' + vL.length);
      const vZ = vfDvZustand(vL[0], tilesC);
      if (!vZ || vZ.h.length !== tilesC.length) fe.push('vfDvZustand scheitert bei uebertragenem Drivatar');
      // 5. Klick auf Drivatar im KI-Fenster oeffnet Auswahl-Popup mit geschaetzter Zeit
      dvWahlSetzen(car, null);
      kiOeffnen(car);
      const zDv = $('ki-dialog').querySelector('[data-feld="drivatar"]');
      if (!zDv) { fe.push('Drivatar-Zeile im KI-Fenster fehlt'); return; }
      zDv.querySelector('b').click();
      if (!dvAuswahlOffen()) fe.push('Klick auf Drivatar oeffnet Auswahl-Popup nicht');
      const pop = $('dv-wahl-popup');
      const eintraege = pop ? [...pop.querySelectorAll('.dv-wahl-eintrag[data-dv-pk]')] : [];
      if (eintraege.length !== 2) fe.push('Popup zeigt ' + eintraege.length + ' statt 2 Drivatare');
      if (eintraege.some((b) => b.textContent.indexOf('~') < 0 || b.textContent.indexOf(t('Geschätzt')) < 0)) {
        fe.push('Popup zeigt geschaetzte Zeit/Badge nicht');
      }
      if (menuNavContainer() !== pop) fe.push('menuNavContainer nicht auf dv-wahl-popup');
      // Mira im Popup waehlen -> uebernommen & Popup zu
      const bMira = eintraege.find((b) => b.textContent.indexOf('Mira') >= 0);
      if (!bMira) fe.push('Mira fehlt im Popup');
      else {
        bMira.click();
        if (dvAuswahlOffen()) fe.push('Popup schliesst nach Wahl nicht');
        const gew = dvWahl(car, tilesC);
        if (!gew || gew.fahrer !== 'Mira' || !gew.geschaetzt) fe.push('Popup-Wahl nicht uebernommen');
        if ($('ki-dialog').querySelector('[data-feld="drivatar"] b').textContent.indexOf('~') < 0) fe.push('KI-Zeile zeigt ~Zeit nicht');
      }
      // Escape / Kreis schliesst Popup
      zDv.querySelector('b').click();
      if (!konsoleZurueck() || dvAuswahlOffen()) fe.push('Kreis schliesst Drivatar-Popup nicht');
      // 6. Virtuelles Popup: Drivatar anpinnen wirkt auf vfDvListe
      dvAuswahlOeffnen(null);
      if (!dvAuswahlOffen()) fe.push('Virtuelles Drivatar-Popup oeffnet nicht');
      const bVirtMira = [...$('dv-wahl-popup').querySelectorAll('.dv-wahl-eintrag[data-dv-pk]')].find((b) => b.textContent.indexOf('Mira') >= 0);
      if (bVirtMira) bVirtMira.click();
      const vPin = vfDvListe(tilesC, false, '');
      if (vPin.length !== 1 || vPin[0].fahrer !== 'Mira') fe.push('Virtuelles Anpinnen greift nicht: ' + vPin.map((x) => x.fahrer).join(','));
      dvAuswahlSchliessen();
      mass.push('Lukas ~' + dvZeitText(pLukas.ms) + ', Mira ~' + dvZeitText(pMira.ms) + ', Selbst-Abw ' + (abwSelbst * 100).toFixed(1) + '%');
    });
    f.push(...fKi);
    try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
    if (merkVfDv === null) localStorage.removeItem(VF_DV_STORE); else localStorage.setItem(VF_DV_STORE, merkVfDv);
    if (merkVfWahl === null) localStorage.removeItem(VF_DV_WAHL_STORE); else localStorage.setItem(VF_DV_WAHL_STORE, merkVfWahl);
    currentTrackTiles = merkTiles;
    dvDaten = null;
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + mass.join('; ') };
  });

  // ---- SIMULATION ECHT v2.1.41: CH-SERVO-KALIBRIERUNG (KEIN ABFALL AB 30 KM/H), TANKMASSE & RUNDENZEIT-PARITAET ----
  stAdd('Simulation Echt v2.1.41: Kalibrierte CH-Lenkung (>30 km/h steuerbar, ABS=0/Nass/F1>Kaefer), Tankmasse 6,5% & Rundenzeit-Paritaet zu Virtuell', () => {
    const f = [], mass = [];
    const merkFh = typeof fahrhilfeModus !== 'undefined' ? fahrhilfeModus : null;
    const merkVf = VF.aktiv;
    try {
      VF.aktiv = false;
      if (typeof fahrhilfeModus === 'string') fahrhilfeModus = 'aus';
      // 1. Tankmassen-Paritaet (fuelLoad=1, fuelWeightEffect=1 -> E.masse = 1.065 wie virtuell, nicht 1.30)
      const eVoll = new CarreraPhysicsEngine();
      Object.assign(eVoll.config, GRAN_WERTE.librecorsa, { gran: true, pacejka: true, tyreBlankets: true, tyreEffect: 0, brakeFadeEffect: 0, fuelWeightEffect: 1, accelerationFactor: 1, brakeDecelBase: 0.72, steerResponse: 3.0, steerExpo: 1, lcEchtTempo: 1, lcEchtMassstab: 50, autoShift: true, topSpeedKmh: 4, speedLimitFactor: 1 });
      eVoll.setLcAuto('porsche911');
      eVoll.state.driveMode = 'forward';
      eVoll.state.fuelLoad = 1.0;
      let t100Real = null;
      for (let i = 1; i <= 160; i++) {
        lcEchtSchritt(eVoll, { throttle: 1, brake: 0, steering: 0, headlights: false }, 0.045);
        if (t100Real === null && eVoll.state.speedKmh * TACHO_SCALE >= 100) t100Real = i * 0.045;
      }
      if (Math.abs(eVoll.lcEcht.E.masse - 1.065) > 1e-4) f.push('E.masse bei vollem Tank falsch: ' + eVoll.lcEcht.E.masse.toFixed(3));
      // Virtueller Referenz-Start mit derselben Tankmasse 1.065
      const Wv = vfLpWagen('p992gt3r', 0), zv = vfLpNeu(Wv);
      zv.T.fill(83); zv.Tk.fill(83);
      zv.E.warm = false; zv.E.grip = 1; zv.E.masse = 1.065; zv.E.tc = 5; zv.E.abs = 5;
      const fakeSt = { driveMode: 'forward', currentGear: 0 }, fakeEng = { config: { autoShift: true }, ruck() {}, schaltTon() {} };
      let t100Virt = null;
      for (let i = 1; i <= 3600; i++) {
        zv.E.gas += Math.max(-0.002 * 16, Math.min(0.002 * 11, 1 - zv.E.gas));
        vfLpGetriebe(zv, zv.E, fakeSt, fakeEng, 0.002);
        zv.gangAus = zv.gang;
        vfLpSchritt(zv, zv.E, 0.002);
        if (t100Virt === null && zv.vx * 3.6 >= 100) t100Virt = i * 0.002;
      }
      if (!t100Real || !t100Virt || Math.abs(t100Real - t100Virt) > 0.15) {
        f.push('0-100 Voll-Tank abweichend: echt=' + (t100Real || 0).toFixed(2) + 's vs virt=' + (t100Virt || 0).toFixed(2) + 's');
      }
      mass.push('0-100 Voll-Tank=' + (t100Real || 0).toFixed(2) + '/' + (t100Virt || 0).toFixed(2) + 's');

      // 2. Lenkautoritaet 30..200 km/h (kein Zusammenbruch ab 30 km/h, streng monoton ab 40 km/h, ABS=0 ohne Gegenlenken, Nass spuerbar)
      const mess = (lcId, kmh, opts) => {
        const o = opts || {};
        const e = new CarreraPhysicsEngine();
        Object.assign(e.config, GRAN_WERTE.librecorsa, {
          gran: true, pacejka: true, tyreBlankets: true, tyreEffect: 0, brakeFadeEffect: 0, fuelWeightEffect: 0,
          accelerationFactor: 1, brakeDecelBase: 0.72, steerResponse: 3.0, steerExpo: 1, lcEchtTempo: 1,
          lcEchtMassstab: o.M || 50, lcAbsStufe: o.abs !== undefined ? o.abs : 5, gripScale: o.grip || 1,
          autoShift: true, topSpeedKmh: 4, speedLimitFactor: 1,
        });
        e.setLcAuto(lcId);
        e.state.driveMode = 'forward';
        let out = null;
        for (let i = 0; i < 16; i++) {
          e.state.speedKmh = kmh / TACHO_SCALE;
          out = lcEchtSchritt(e, { throttle: o.brake ? 0 : 0.35, brake: o.brake || 0, steering: o.steer !== undefined ? o.steer : 1, headlights: false }, 0.045);
        }
        return out.servoAngle;
      };
      const s30 = mess('porsche911', 30), s40 = mess('porsche911', 40), s60 = mess('porsche911', 60), s100 = mess('porsche911', 100), s150 = mess('porsche911', 150), s200 = mess('porsche911', 200);
      if (!(s30 >= 0.95 && s40 >= 0.95)) f.push('Haarnadel 30/40 km/h zu schwach: ' + s30.toFixed(2) + '/' + s40.toFixed(2));
      if (!(s60 >= 0.65 && s60 < s40 && s100 >= 0.45 && s100 < s60 && s150 >= 0.32 && s150 < s100 && s200 >= 0.25 && s200 < s150)) {
        f.push('Lenkkurve 40..200 nicht stimmig/monoton: ' + [s40, s60, s100, s150, s200].map((v) => v.toFixed(3)).join('>'));
      }
      const sWet60 = mess('porsche911', 60, { grip: 0.65 });
      if (!(sWet60 < s60 - 0.08)) f.push('Nass-Untersteuern zu schwach: dry=' + s60.toFixed(3) + ' wet=' + sWet60.toFixed(3));
      const sAbs0 = mess('porsche911', 100, { abs: 0, brake: 1, steer: 0.5 });
      if (!(sAbs0 >= -0.005 && sAbs0 <= 0.08)) f.push('ABS=0 Blockier-Lenkung falsch: ' + sAbs0.toFixed(3));
      mass.push('Servo 40/60/100/150/200=' + [s40, s60, s100, s150, s200].map((v) => v.toFixed(2)).join('/') + ', Wet60=' + sWet60.toFixed(2) + ', ABS0=' + sAbs0.toFixed(3));

      // 3. Geschlossene Rundenzeit-Paritaet auf derselben Carrera-Hybrid-Bahn (SR3GLR2GR2G2) zwischen Virtuell und Echt (CH-Plant)
      const invChPlant = (servo, vf) => {
        const sg = Math.sign(servo), s = Math.min(1, Math.abs(servo));
        let lo = 0, hi = 1;
        for (let i = 0; i < 20; i++) {
          const m = 0.5 * (lo + hi);
          if (m + LC_CH_TOT * Math.tanh(m / LC_CH_KNIE) * (1 - m) < s) lo = m; else hi = m;
        }
        return sg * Math.min(LC_CH_LOCK_RAD, (0.5 * (lo + hi) * LC_CH_LOCK_RAD) / (1 + LC_CH_FW_K * vf));
      };
      const tr = codeToTrack('SR3GLR2GR2G2'), pts = vfSchliessstelle(trackCenterline(tr.tiles)), nrm = trackNormals(pts), nP = pts.length;
      const seg = new Float64Array(nP), kReal = new Float64Array(nP);
      for (let i = 0; i < nP; i++) seg[i] = Math.hypot(pts[(i + 1) % nP].x - pts[i].x, pts[(i + 1) % nP].y - pts[i].y);
      for (let i = 0; i < nP; i++) {
        const p0 = pts[(i - 2 + nP) % nP], p1 = pts[i], p2 = pts[(i + 2) % nP];
        const a = Math.hypot(p1.x - p0.x, p1.y - p0.y), b = Math.hypot(p2.x - p1.x, p2.y - p1.y), c = Math.hypot(p2.x - p0.x, p2.y - p0.y);
        const area = Math.abs((p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x)) * 0.5;
        kReal[i] = VF_EINHEITEN_JE_M / (area > 1e-6 ? (a * b * c) / (4 * area) : 1e6);
      }
      const runde = (echt, vid, rid) => {
        const W = vfLpWagen(vid, 0), vProf = new Float64Array(nP);
        const aLat = (W.gQuer || 1.6) * 9.81 * 0.90, aBrk = Math.min(18, (W.bremsG || 2.0) * 9.81 * 0.72);
        for (let i = 0; i < nP; i++) vProf[i] = Math.min(72, Math.sqrt(aLat / Math.max(1e-4, kReal[i])));
        for (let p = 0; p < 2; p++) for (let i = nP - 1; i >= 0; i--) {
          const vn = Math.sqrt(vProf[(i + 1) % nP] * vProf[(i + 1) % nP] + 2 * aBrk * (seg[i] / VF_EINHEITEN_JE_M));
          if (vn < vProf[i]) vProf[i] = vn;
        }
        let x = pts[0].x, y = pts[0].y, hd = Math.atan2(pts[1].x - pts[0].x, -(pts[1].y - pts[0].y)), idx = 0, lap = 0, t0 = 0, t = 0;
        let z0 = null, eng = null;
        if (!echt) { z0 = vfLpNeu(W); z0.T.fill(83); z0.Tk.fill(83); z0.E.warm = false; z0.E.grip = 1; z0.E.masse = 1.065; z0.E.tc = W.hatTc === false ? 0 : 5; z0.E.abs = W.hatAbs === false ? 0 : 5; }
        else {
          eng = new CarreraPhysicsEngine();
          Object.assign(eng.config, GRAN_WERTE.librecorsa, { gran: true, pacejka: true, tyreBlankets: true, tyreEffect: 0, brakeFadeEffect: 0, fuelWeightEffect: 1, accelerationFactor: 1, brakeDecelBase: 0.72, steerResponse: 3.0, steerExpo: 1, lcEchtTempo: 1, lcEchtMassstab: 50, autoShift: true, topSpeedKmh: 4, speedLimitFactor: 1 });
          eng.setLcAuto(rid); eng.state.driveMode = 'forward'; eng.state.fuelLoad = 1.0;
        }
        const dt = echt ? 0.045 : 0.002;
        while (t < 45 && lap < 2) {
          let bi = idx, bd = 1e18;
          for (let k = -6; k <= 14; k++) { const j = (idx + k + nP) % nP, d = (pts[j].x - x) ** 2 + (pts[j].y - y) ** 2; if (d < bd) { bd = d; bi = j; } }
          if (idx > nP * 0.75 && bi < nP * 0.25) { lap++; if (lap === 1) t0 = t; else return t - t0; }
          idx = bi;
          const vc = echt ? (eng.state.speedKmh * TACHO_SCALE / 3.6) : Math.hypot(z0.vx, z0.vy);
          let acc = 0, li = idx; const look = Math.max(12, Math.min(40, 12 + vc * 0.45));
          while (acc < look) { acc += seg[li]; li = (li + 1) % nP; }
          const tx = pts[li].x - x, ty = pts[li].y - y, fx = Math.sin(hd), fy = -Math.cos(hd), rx = Math.cos(hd), ry = Math.sin(hd);
          const uS = Math.max(-1, Math.min(1, Math.atan2(tx * rx + ty * ry, tx * fx + ty * fy) * 3.0));
          let vt = vProf[idx]; for (let k = 1; k <= 6; k++) vt = Math.min(vt, vProf[(idx + k) % nP]);
          const thr = vc < vt - 0.3 ? Math.min(1, (vt - vc) * 0.6 + 0.35) : 0;
          const brk = vc > vt + 0.5 ? Math.min(1, (vc - vt) * 0.25) : 0;
          if (!echt) {
            const E = z0.E; E.gas += Math.max(-dt * 16, Math.min(dt * 11, thr - E.gas)); E.bremse += Math.max(-dt * 18, Math.min(dt * 15, brk - E.bremse));
            vfLpGetriebe(z0, E, fakeSt, fakeEng, dt); z0.gangAus = z0.gang; vfLpLenkung(z0, uS, E, false, dt, false); vfLpSchritt(z0, E, dt);
            const s = Math.sin(hd), c = Math.cos(hd); x += (s * z0.vx + c * z0.vy) * VF_EINHEITEN_JE_M * dt; y += (s * z0.vy - c * z0.vx) * VF_EINHEITEN_JE_M * dt; hd += z0.r * dt;
          } else {
            const out = lcEchtSchritt(eng, { throttle: thr, brake: brk, steering: uS, headlights: false }, dt);
            const vf = out.motorPWM * 1.514, dEff = invChPlant(out.servoAngle, out.motorPWM), rF = vf * Math.tan(dEff) / LC_CH_RADSTAND_M;
            for (let k = 0; k < 10; k++) { x += Math.sin(hd) * vf * 100 * TRACK_UNITS_PER_CM * (dt / 10); y -= Math.cos(hd) * vf * 100 * TRACK_UNITS_PER_CM * (dt / 10); hd += rF * (dt / 10); }
          }
          t += dt;
        }
        return null;
      };
      const tVP = runde(false, 'p992gt3r', 'porsche911'), tEP = runde(true, 'p992gt3r', 'porsche911');
      const tVK = runde(false, 'kaefer', 'vwkaefer'), tEK = runde(true, 'kaefer', 'vwkaefer');
      if (!tVP || !tEP || Math.abs(tEP / tVP - 1) > 0.025) f.push('Porsche Rundenzeit-Paritaet verletzt: virt=' + (tVP || 0).toFixed(2) + 's vs echt=' + (tEP || 0).toFixed(2) + 's');
      if (!tVK || !tEK || Math.abs(tEK / tVK - 1) > 0.025) f.push('Kaefer Rundenzeit-Paritaet verletzt: virt=' + (tVK || 0).toFixed(2) + 's vs echt=' + (tEK || 0).toFixed(2) + 's');
      mass.push('Runde Porsche=' + (tVP || 0).toFixed(2) + '/' + (tEP || 0).toFixed(2) + 's, Kaefer=' + (tVK || 0).toFixed(2) + '/' + (tEK || 0).toFixed(2) + 's');
    } finally {
      if (merkFh !== null && typeof fahrhilfeModus === 'string') fahrhilfeModus = merkFh;
      VF.aktiv = merkVf;
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + mass.join('; ') };
  });
