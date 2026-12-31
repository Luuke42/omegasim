  // ===== SELBSTTESTS: BOXENSTOPP (70-race.js, 90-ghosts.js), v2.1.22 =====
  // BESTELLT (28.12.2026): "prüf die Implementierung des Pitstops im verschiedenen Varianten mit dem Pitstop Bahnelement (bzw den beiden elementen)".
  // Gestellte Uhr und gestellte Autos auf einer Strecke mit Boxengasse (Teil 3: 0x0e Einfahrt/Hauptspur, 0x0f Bucht); danach steht alles wieder wie vorher.
  function boxUmgebung(fn) {
    const P = zusatzPlaetze(), e = physEngine, tiefe = (x) => JSON.parse(JSON.stringify(x));
    const m = { zeit: rennZeitJetzt, pause: rennPauseAktiv, hud: showHudToast, sound: soundEnabled, garage: garage.slice(), tiles: currentTrackTiles, tm: trackMode, vf: VF.aktiv, vp2: VF.p2, boxN: VF.boxN, trig: pitTrigger, an: pitLaneEnabled, modus: pitModus,
      fh: fahrhilfeModus, plq: pitLimiterQuer, zwei: zweiSpieler, auto: playerCar, kmh: e.state.speedKmh, thr: throttleY, sx: steerX, fuel, dmg: damage, ty: tyres, mw: mischungWunsch, vor: pitVorwahl, rearm: pitRearmBlockedUntil, tick: pitLastTick, phys: physicsEnabled, crash: crashDetectionEnabled,
      drain: fuelDrainPerSec, eff: e.config.tyreEffect, rs: raceState, flag: flagState, form: raceFormationLap, box: ghostCfg.pitBoxengasse, pAn: ghostCfg.pitAn, wetter: weather,
      z: P.map((z) => ({ car: z.car, thr: z.throttle, st: z.steer, box: tiefe(z.box), tank: z.tank.stand, ziel: z.tankZiel, rf: z.reifen, mw: z.mischungWunsch, dmg: z.schaden.wert, kmh: z.motor.state.speedKmh, eff: z.motor.config.tyreEffect, lt: z.lastTime })) };
    const u = { T: 5000000, hud: [], gesagt: (x) => u.hud.filter((h) => h.indexOf(x) >= 0).length };
    // Rechnet s Sekunden in Schritten von 50 ms; bricht ab, sobald schritt() wahr zurueckgibt. Rueckgabe: vergangene Sekunden.
    u.lauf = (s, schritt) => { for (let i = 1; i <= Math.round(s * 20); i++) { u.T += 50; if (schritt()) return i / 20; } return s; };
    try {
      rennZeitJetzt = () => u.T; rennPauseAktiv = () => false; showHudToast = (x) => { u.hud.push(String(x)); }; soundEnabled = false;
      setPitState('off'); dashBoxZuruecksetzen(); pitRearmBlockedUntil = 0; pitLastTick = null; pitPlaetze.fill(null);
      const tiles = codeToTrack('SGR2G2R2').tiles.map((x) => Object.assign({}, x)); tiles.splice(3, 0, { type: TILE_TYPE.PIT });
      currentTrackTiles = tiles; trackMode = 'on'; VF.aktiv = false; pitTrigger = 'anywhere'; pitLaneEnabled = true; pitModus = 'standard'; fahrhilfeModus = 'aus'; pitLimiterQuer = false; zweiSpieler = false; raceState = 'idle'; flagState = 'green'; raceFormationLap = false;
      physicsEnabled = true; crashDetectionEnabled = true; fuelDrainPerSec = 1; e.config.tyreEffect = 1; damage = 0; fuel = 100; weather = 'dry'; tyres = 'mittel'; mischungWunsch = null; pitVorwahl = { refuel: null, tyres: null, repair: null };
      e.state.speedKmh = 0; throttleY = 0; steerX = 0; ghostCfg.pitAn = true; ghostCfg.pitBoxengasse = true; garage.length = 0;
      playerCar = { role: 'player', alias: 'Eins', device: { id: 'box-1' }, ghost: { tileIndex: 0 } }; garage.push(playerCar);
      for (const z of P) { z.car = null; z.throttle = 0; z.steer = 0; boxLeeren(z, 'aus'); Object.assign(z.box, { drin: false, buchtSeit: 0, stehtSeit: 0, fremd: 0, erledigt: false, sperreBis: 0 }); z.motor.state.speedKmh = 0; z.motor.config.tyreEffect = 1; z.tankZiel = 100; z.reifen = 'mittel'; z.mischungWunsch = null; tankFuellenVon(z, 100); schadenSetzenVon(z, 0); }
      // Spieler nr bekommt ein Auto: kachel = Kachelcode, teil = Teil der Strecke, hilfe = Fahrhilfe.
      u.auto = (nr, kachel, teil, hilfe) => { const z = zusatzPlatz(nr); z.car = { role: 'player' + nr, alias: 'P' + nr, device: { id: 'box-' + nr }, tileCode: kachel, fahrhilfe: hilfe || 'aus', ghost: { tileIndex: teil }, testSenke: [] }; garage.push(z.car); zweiSpieler = true; z.throttle = 0; z.motor.state.speedKmh = 0; return z; };
      return fn(u);
    } finally {
      for (const z of P) { boxLeeren(z, 'aus'); stopPitLoopsFuer(z.nr); }
      setPitState('off'); dashBoxZuruecksetzen(); pitPlaetze.fill(null); garage.length = 0; m.garage.forEach((c) => garage.push(c));
      rennZeitJetzt = m.zeit; rennPauseAktiv = m.pause; showHudToast = m.hud; soundEnabled = m.sound; currentTrackTiles = m.tiles; trackMode = m.tm; VF.aktiv = m.vf; VF.p2 = m.vp2; VF.boxN = m.boxN; pitTrigger = m.trig; pitLaneEnabled = m.an; pitModus = m.modus;
      fahrhilfeModus = m.fh; pitLimiterQuer = m.plq; zweiSpieler = m.zwei; playerCar = m.auto; e.state.speedKmh = m.kmh; throttleY = m.thr; steerX = m.sx; fuel = m.fuel; damage = m.dmg; tyres = m.ty; mischungWunsch = m.mw; pitVorwahl = m.vor; pitRearmBlockedUntil = m.rearm; pitLastTick = m.tick; physicsEnabled = m.phys; crashDetectionEnabled = m.crash;
      fuelDrainPerSec = m.drain; e.config.tyreEffect = m.eff; raceState = m.rs; flagState = m.flag; raceFormationLap = m.form; ghostCfg.pitBoxengasse = m.box; ghostCfg.pitAn = m.pAn; weather = m.wetter;
      P.forEach((z, i) => { const a = m.z[i]; z.car = a.car; z.throttle = a.thr; z.steer = a.st; Object.assign(z.box, a.box); z.tank.stand = a.tank; z.tankZiel = a.ziel; z.reifen = a.rf; z.mischungWunsch = a.mw; schadenSetzenVon(z, a.dmg); z.motor.state.speedKmh = a.kmh; z.motor.config.tyreEffect = a.eff; z.lastTime = a.lt; });
      applySurface(); applySpeedLimit(); refreshPitThrottleLock(); updatePitUI();
    }
  }

  stAdd('Boxenstopp v2.1.22: mitten im Stopp umgewaehlt - Reifen werden montiert, Tanken laeuft wieder an, im Minigame kostet es seine Zeit', () => boxUmgebung((u) => {
    const f = [], mass = [], los = () => { pitTrigger = 'anywhere'; currentTrackTiles = codeToTrack('SGR2G2R2').tiles; setPitState('off'); setPitState('limited'); pitLaneTick(); return pitState === 'servicing'; };
    // 1. Standard: nur Tanken geplant, nach 1 s kommen harte Reifen dazu.
    pitVorwahl = { refuel: 100, tyres: false, repair: false }; fuel = 50; mischungWunsch = 'hart'; physEngine.state.tyreWear = 0.6; physEngine.state.tyreWear4.fill(0.6);
    if (!los()) f.push('Stopp beginnt nicht');
    u.lauf(1, () => { pitLaneTick(); });
    if (tyres !== 'mittel') f.push('Reifen ohne Auftrag gewechselt'); pitToggle('tyres', true);
    if (tyres !== 'hart') f.push('mitten im Stopp gewaehlte Reifen nicht montiert (' + tyres + ')'); if (physEngine.state.tyreWear4.some((x) => x > 0)) f.push('neue Reifen abgenutzt');
    requestPitStop(); if (pitState !== 'servicing') f.push('Abbruch, obwohl Raeder ab sind');
    const s1 = 1 + u.lauf(12, () => { pitLaneTick(); return pitReady; });
    if (!(s1 > 1 + pitTyreTarget - 0.1 && s1 < 1 + pitTyreTarget + 0.2)) f.push('Reifen ab 1 s: fertig nach ' + s1.toFixed(2) + ' s, erwartet ' + (1 + pitTyreTarget).toFixed(2));
    if (Math.abs(fuel - 100) > 0.1) f.push('Tank ' + fuel.toFixed(1));
    // 2. Fertig ist fertig: ab da aendert Umwaehlen nichts mehr.
    pitToggle('tyres'); pitToggle('refuel'); if (!pitReady || !pitPlan.tyres || pitPlan.refuel !== 100 || pitThrottleLock) f.push('nach "Fertig" noch umwaehlbar');
    // 3. Tanken wieder aufgemacht und wieder zu: kein Abtanken, die Pumpe laeuft nur, wenn etwas fehlt.
    pitVorwahl = { refuel: 0, tyres: true, repair: false }; fuel = 40; if (!los()) f.push('zweiter Stopp beginnt nicht');
    u.lauf(1, () => { pitLaneTick(); }); if (fuel !== 40) f.push('ungefragt getankt'); pitToggle('refuel', 100); u.lauf(1, () => { pitLaneTick(); });
    if (!(fuel > 58 && fuel < 64)) f.push('nach 1 s Tanken ' + fuel.toFixed(1) + ' statt 62'); pitToggle('refuel', 50);
    if (!pitDone.refuel) f.push('ueber dem Ziel laeuft die Pumpe weiter'); const vorher = fuel; u.lauf(1, () => { pitLaneTick(); }); if (fuel !== vorher) f.push('abgetankt');
    // 4. Minigame: erst nach 2,5 s Tanken dazu. Vorher lief es anteilig mit und kostete fast nichts; jetzt dauert es ab da so lange wie im Standardmodus.
    pitModus = 'minigame'; pitVorwahl = { refuel: 0, tyres: true, repair: false }; fuel = 10; if (!los() || !pitSpiel) f.push('Minigame beginnt nicht');
    u.lauf(2.5, () => { pitLaneTick(); }); if (pitReady) f.push('Minigame zu frueh fertig'); pitToggle('refuel', 100); let steil = 0, alt = fuel;
    const s4 = 2.5 + u.lauf(20, () => { pitLaneTick(); steil = Math.max(steil, (fuel - alt) / 0.05); alt = fuel; return pitReady; }), soll = 2.5 + 90 / PIT_FUEL_PER_SEC;
    if (Math.abs(s4 - soll) > 0.25) f.push('Minigame fertig nach ' + s4.toFixed(2) + ' s statt ' + soll.toFixed(2)); if (steil > PIT_FUEL_PER_SEC * 1.4) f.push('tankt mit ' + steil.toFixed(0) + ' %/s'); if (Math.abs(fuel - 100) > 0.1) f.push('Minigame-Tank ' + fuel.toFixed(1));
    // 5. v2.1.29 (Vorschlag 1.4): ohne Knopf so lange wie im Standardmodus (Tanken, Reifen), gut gespielt kuerzer, mit Fehlern laenger, nie unter 3 s.
    const spiel = (vor, tank, druck, mitte) => { pitVorwahl = vor; fuel = tank; damage = 0; los(); let i = 0; return u.lauf(30, () => { pitLaneTick(); if (druck && pitSpiel && !pitSpiel.vorbei && pitStandElapsed >= 0.3 * (i + 1)) { const s = pitSpiel.folge[pitSpiel.i]; pitSpielTaste(druck > 0 ? s : s === 'quad' ? 'kreis' : 'quad'); i++; } if (mitte) mitte(); return pitReady; }); };
    const nurTank = { refuel: 100, tyres: false, repair: false }, nurReifen = { refuel: 0, tyres: true, repair: false }, nichts = { refuel: 0, tyres: false, repair: false };
    const paar = (name, ist, soll2, tol) => { if (Math.abs(ist - soll2) > (tol || 0.12)) f.push(name + ' ' + ist.toFixed(2) + ' s statt ' + soll2.toFixed(2)); };
    paar('Tanken ohne Knopf', spiel(nurTank, 12), 4); const r0 = spiel(nurReifen, 50); paar('Reifen ohne Knopf', r0, Math.max(3, pitTyreTarget)); const r1 = spiel(nurReifen, 50, 1); if (!(r1 >= 2.95 && r1 < Math.max(3.1, pitTyreTarget - 0.6))) f.push('Reifen gut gespielt ' + r1.toFixed(2) + ' s bei ' + pitTyreTarget.toFixed(2));
    const r2 = spiel(nurReifen, 50, -1); paar('Reifen mit vier Fehlern', r2, Math.max(3, (pitTyreTarget - 1) * 1.4 + 1 + 4 * PIT_ERHOL_PRO_FEHLER)); paar('wenig Tanken', spiel(nurTank, 90), 3); paar('nichts zu tun', spiel(nichts, 100), PIT_EMPTY_STOP_S);
    // Die erspielte Zeit bleibt nach dem Umwaehlen erhalten, und Ab- und wieder Anwaehlen bringt nichts.
    const lang0 = { refuel: 100, tyres: false, repair: false }, w0 = spiel(lang0, 1, 1); let k = 0; const w1 = spiel(lang0, 1, 1, () => { if (!k && pitStandElapsed >= 1.4) { k = 1; damage = 0.5; pitToggle('repair', true); } }); paar('erspielte Zeit nach dem Umwaehlen', w1, w0, 0.2);
    k = 0; const w2 = spiel(lang0, 1, 0, () => { if (k < 6 && pitStandElapsed >= 1 + k * 0.4) { pitToggle('refuel', k & 1 ? 100 : 0); k++; } }); if (w2 < 99 / PIT_FUEL_PER_SEC - 0.1) f.push('Hin- und Herwaehlen spart ' + (99 / PIT_FUEL_PER_SEC - w2).toFixed(2) + ' s');
    if (pitSpielRest() !== 0) f.push('Restanzeige nach dem Ende ' + pitSpielRest()); los(); const rest0 = pitSpielRest(); if (Math.abs(rest0 - (pitSpiel.T + PIT_ERHOL_BASE)) > 0.06) f.push('Restanzeige am Anfang ' + rest0.toFixed(2)); mass.push('Minigame Reifen ' + r0.toFixed(1) + ' s ohne Knopf, ' + r1.toFixed(1) + ' s gut, ' + r2.toFixed(1) + ' s mit vier Fehlern');
    mass.push('Reifen ab 1 s montiert, fertig nach ' + s1.toFixed(1) + ' s', 'Minigame mit spaetem Tanken ' + s4.toFixed(1) + ' s');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : mass.join('; ') };
  }));

  stAdd('Boxenstopp v2.1.22: Spieler 2 bis 4 in der Boxengasse - Service nur in der Bucht 0x0f, Reifen kosten Zeit, ein Stopp je Besuch, Fahrhilfe haelt und gibt sanft frei', () => boxUmgebung((u) => {
    const f = [], mass = [];
    for (const nr of [2, 3]) {
      const z = u.auto(nr, 0x02, 1), B = z.box, tick = () => { boxTickVon(z); }, P = 'P' + nr + ' ';
      const fahr = (kachel, teil) => { z.car.tileCode = kachel; z.car.ghost.tileIndex = teil; z.motor.state.speedKmh = 1; z.throttle = 0.5; u.lauf(0.2, tick); }, halt = () => { z.motor.state.speedKmh = 0; z.throttle = 0; };
      // 1. Auf der normalen Bahn (0x02) gibt es nichts, und es wird gesagt, wohin; auf dem 1. Pit-Teil (0x0e, v2.1.57) klappt der Halt bereits.
      tankFuellenVon(z, 30); schadenSetzenVon(z, 20); z.mischungWunsch = 'hart'; u.hud.length = 0; boxAnfordernVon(z); u.lauf(2, tick);
      if (B.lage !== 'angefordert') f.push(P + 'Service auf 0x02: ' + B.lage); if (u.gesagt(t('In die Boxengasse fahren')) !== 1) f.push(P + 'Hinweis Boxengasse ' + u.gesagt(t('In die Boxengasse fahren')) + 'x');
      if (z.tank.stand !== 30) f.push(P + 'ausserhalb getankt');
      fahr(0x0e, 3); u.lauf(0.4, tick); if (B.lage !== 'angefordert') f.push(P + 'Service beim Durchfahren auf 0x0e: ' + B.lage);
      // 2. In der Bucht alles, und zwar gleichzeitig; die Raeder sind so lange ab wie bei Auto 1, solange geht weder Gas noch Abbruch.
      fahr(0x0f, 3); halt(); const s = u.lauf(15, () => { tick(); if (B.lage === 'service' && !B.reifenFertig) { if (boxDeckelVon(z) !== 0) { f.push(P + 'Gas trotz Reifenwechsel'); return true; } if (boxAnfordernVon(z) || B.lage !== 'service') { f.push(P + 'Abbruch beim Reifenwechsel'); return true; } } return B.fertig; });
      const reif = B.reifenS, soll = Math.max(reif, 70 / PIT_FUEL_PER_SEC); if (!(B.reifenS > 3 && B.reifenS < 5)) f.push(P + 'Reifenwechsel ' + B.reifenS); if (!B.fertig || s < soll - 0.05 || s > soll + 1.2) f.push(P + 'fertig nach ' + s.toFixed(2) + ' s, erwartet ab ' + soll.toFixed(2));
      if (z.reifen !== 'hart' || Math.abs(z.tank.stand - 100) > 0.1 || schadenVon(nr) > 0.05) f.push(P + 'Reifen ' + z.reifen + ', Tank ' + z.tank.stand.toFixed(1) + ', Schaden ' + schadenVon(nr).toFixed(1));
      // 3. Losgefahren und noch einmal in der Bucht gehalten: kein zweiter Stopp. Erst beim naechsten Besuch wieder, dann auch ohne Knopf.
      z.throttle = 0.6; z.motor.state.speedKmh = 0.6; u.lauf(0.2, tick); if (B.lage !== 'aus') f.push(P + 'endet beim Losfahren nicht'); halt(); u.lauf(8, tick); if (B.lage !== 'aus') f.push(P + 'zweiter Stopp im selben Besuch');
      fahr(0x02, 4); fahr(0x02, 0); fahr(0x0e, 3); fahr(0x0f, 3); u.lauf(1, tick); if (B.lage !== 'aus') f.push(P + 'Stopp beim Durchfahren'); halt(); const auto = u.lauf(2, () => { tick(); return B.lage === 'service'; });
      if (!(auto >= 0.2 && auto < 0.4)) f.push(P + 'Stopp ohne Knopf nach ' + auto.toFixed(2) + ' s');
      u.lauf(8, tick); fahr(0x02, 4); if (B.lage !== 'aus' || B.drin) f.push(P + 'Bucht verlassen, Stopp laeuft weiter');
      // 4. Nichts zu tun (Reifen nicht simuliert, Tank voll, heil): 5 s stehen wie Auto 1.
      const eff = physEngine.config.tyreEffect; physEngine.config.tyreEffect = 0; u.T += 9000; fahr(0x0f, 3); halt(); boxAnfordernVon(z); const leer = u.lauf(9, () => { tick(); return B.fertig; }); physEngine.config.tyreEffect = eff;
      if (Math.abs(leer - PIT_EMPTY_STOP_S) > 0.2) f.push(P + 'leerer Stopp ' + leer.toFixed(2) + ' s'); boxEndeVon(z, 'fertig'); fahr(0x02, 4);
      if (nr === 2) mass.push('Service nur auf 0x0f, ' + s.toFixed(1) + ' s mit ' + reif.toFixed(1) + ' s Reifen'); else mass.push('ohne Knopf nach ' + auto.toFixed(2) + ' s'); garage.pop(); z.car = null;
    }
    // 5. Mit Fahrhilfe haelt die Firmware das Auto in der Bucht: v2.1.34 NUR bei aktiviertem Pit-Limiter! Ohne Limiter kein ungewollter Stopp.
    const z = u.auto(2, 0x02, 0, 'voll'), B = z.box, tick = () => { boxTickVon(z); }; tankFuellenVon(z, 60); z.throttle = 0.5; z.motor.state.speedKmh = 1; u.T += 9000; u.lauf(0.2, tick);
    z.car.tileCode = 0x0f; z.car.ghost.tileIndex = 3; u.lauf(0.5, tick); if (B.lage !== 'aus') f.push('Fahrhilfe: stoppte ohne Pit-Limiter (' + B.lage + ')');
    boxAnfordernVon(z); const an = u.lauf(2, () => { tick(); return B.lage === 'service'; }); if (!(an >= 0.0 && an < 0.4)) f.push('Fahrhilfe: Stopp nach ' + an.toFixed(2) + ' s'); if (z.motor.state.speedKmh !== 0) f.push('Fahrhilfe: Tacho laeuft weiter');
    let auf = 0; u.lauf(12, () => { tick(); if (!B.fertig) auf = Math.max(auf, boxDeckelVon(z)); return B.fertig; }); if (auf !== 0 || !B.fertig) f.push('Fahrhilfe: Gas im Stopp ' + auf + ', fertig ' + B.fertig);
    z.motor.state.speedKmh = 0.6; tick(); if (B.lage !== 'aus') f.push('Fahrhilfe: endet nicht'); const r0 = boxDeckelVon(z); u.T += PIT_BOX_EXIT_RAMPE_MS / 2; const r1 = boxDeckelVon(z); u.T += PIT_BOX_EXIT_RAMPE_MS; const r2 = boxDeckelVon(z);
    if (!(r0 < 0.4 && r1 > r0 + 0.2 && r1 < 0.9 && r2 === 1)) f.push('Rampe ' + [r0, r1, r2].map((x) => x.toFixed(2)).join('/')); mass.push('Rampe ' + r0.toFixed(2) + ' > ' + r1.toFixed(2) + ' > 1');
    // 6. Lenkung mit Fahrhilfe: mit Boxenwunsch hinein, ohne vorbei, im Stand und hinaus gerade.
    const L = (hilfe, lage, kachel, teil, st, mehr) => { boxLeeren(z, lage); Object.assign(B, { drin: false, buchtSeit: 0, erledigt: false }, mehr); z.car.fahrhilfe = hilfe; z.car.tileCode = kachel; z.car.ghost.tileIndex = teil; z.steer = st; if (kachel === 0x0e || kachel === 0x0f) B.drin = true; if (kachel === 0x0f && !B.buchtSeit) B.buchtSeit = u.T; return boxMitlenkLenkVon(z, st); };
    for (const [soll, ...a] of [[0.1, 'aus', 'angefordert', 0x0e, 3, 0.1], [1, 'voll', 'angefordert', 0x02, 2, 0], [0, 'voll', 'angefordert', 0x02, 5, 0], [1, 'voll', 'angefordert', 0x0e, 3, 0], [0, 'voll', 'angefordert', 0x0f, 3, 0], [0, 'voll', 'angefordert', 0x0f, 3, 0, { buchtSeit: 1 }], [0, 'voll', 'service', 0x0f, 3, 0.8],
      [-0.2, 'voll', 'aus', 0x0e, 3, 0], [-0.2, 'voll', 'aus', 0x0e, 3, 0.6], [0, 'voll', 'aus', 0x0f, 3, 0.6, { erledigt: true }], [1, 'quer', 'angefordert', 0x0e, 3, 0.3], [0.1, 'quer', 'angefordert', 0x0e, 3, 0.1], [0, 'quer', 'service', 0x0f, 3, 0.7], [-0.5, 'quer', 'service', 0x0f, 3, -0.5], [-0.2, 'quer', 'aus', 0x0e, 3, 0.4], [-0.5, 'quer', 'aus', 0x0e, 3, -0.5]]) {
      const ist = L(...a); if (Math.abs(ist - soll) > 1e-9) f.push('Lenkung ' + a.slice(0, 5).join('/') + ': ' + ist + ' statt ' + soll);
    }
    // 7. Ohne Auto, im Derby und mit Ausloeser "ueberall": Auto 3 wird auch auf der Bahn bedient, wie bisher.
    z.car = null; boxLeeren(z, 'aus'); if (boxAnfordernVon(z)) f.push('Stopp ohne Auto'); currentTrackTiles = codeToTrack('SGR2G2R2').tiles; const z3 = u.auto(3, 0x02, 1); boxAnfordernVon(z3); u.lauf(0.2, () => { boxTickVon(z3); }); if (z3.box.lage !== 'service') f.push('"ueberall" beginnt nicht: ' + z3.box.lage);
    return { ok: !f.length, mass: f.length ? f.join(' | ') : mass.join('; ') };
  }));

  stAdd('Boxenstopp v2.1.22: eine Bucht, mehrere Autos - NPC und Spieler fahren nicht gleichzeitig hinein, "Box belegt" mit Namen', () => boxUmgebung((u) => {
    const f = [], npc = { role: 'ghost', alias: 'Max', device: { id: 'box-npc' }, sim: false, tileCode: 0x02, tileCount: 3, testSenke: [], ghost: { running: true, tileIndex: 1, pit: null } }; garage.push(npc);
    if (npcTankort() !== 'boxengasse') return { ok: false, mass: 'NPC-Tankort ' + npcTankort() };
    // 1. Der NPC steht in der Bucht: der Spieler hoert es, bleibt mit Fahrhilfe auf der Bahn und behaelt seinen Wunsch.
    npc.ghost.pit = { phase: 'stand', platz: 0 }; pitPlatzBelegen(npc, 0); const name = garageLabel(npc), wo = pitKachelFuer(0);
    if (wo !== 3 || boxNaechste(playerCar) !== 3) f.push('Bucht ' + wo + '/' + boxNaechste(playerCar)); if (boxBelegtVon(3, 1) !== name) f.push('belegt von "' + boxBelegtVon(3, 1) + '"');
    requestPitStop(); if (!u.gesagt(t('Box belegt') + ': ' + name)) f.push('Hinweis fehlt: ' + u.hud.join('/')); fahrhilfeModus = 'voll'; playerCar.ghost.tileIndex = 3; if (pitBoxMitlenkLenk(0) !== -0.2) f.push('faehrt mit Fahrhilfe in die belegte Bucht (' + pitBoxMitlenkLenk(0) + ')');
    if (pitState !== 'limited') f.push('Boxenwunsch weg'); const z = u.auto(2, 0x02, 3, 'voll'); u.hud.length = 0; boxAnfordernVon(z); if (!u.gesagt('P2: ' + t('Box belegt') + ': ' + name)) f.push('P2 ohne Hinweis: ' + u.hud.join('/')); if (boxMitlenkLenkVon(z, 0.1) !== -0.2) f.push('P2 faehrt in die belegte Bucht');
    // 2. Der NPC faehrt weg: beide duerfen wieder; Spieler 1 steht darin, dann ist sie fuer Spieler 2 belegt, und umgekehrt.
    npc.ghost.pit = null; if (boxBelegtVon(3, 1)) f.push('nach dem NPC noch belegt'); if (pitBoxMitlenkLenk(0) !== 1) f.push('freie Bucht wird nicht angefahren'); dashBoxCodePruefen(0x0f, 5); dashBoxCodePruefen(0x0f, 5);
    if (boxBelegtVon(3, 2) !== 'P1' || boxBelegtVon(3, 1)) f.push('P1 in der Bucht: "' + boxBelegtVon(3, 2) + '"/"' + boxBelegtVon(3, 1) + '"'); dashBoxZuruecksetzen(); z.car.tileCode = 0x0f; z.car.ghost.tileIndex = 3; z.motor.state.speedKmh = 1; z.throttle = 0.4; boxTickVon(z); if (boxBelegtVon(3, 1) !== 'P2') f.push('P2 in der Bucht: "' + boxBelegtVon(3, 1) + '"');
    // 3. Ein Spieler will hinein: der NPC bekommt keinen Platz, und eine laufende Anfahrt bricht er ab. Danach geht es wieder.
    z.box.lage = 'aus'; z.box.drin = false; z.box.buchtSeit = 0; z.car.tileCode = 0x02; if (pitPlatzFrei(npc)) f.push('NPC bekommt den Platz, obwohl Spieler 1 hinein will'); npc.ghost.pit = { phase: 'anfahrt', platz: 0, laenge: 4000, at: u.T, grund: 'sprit' }; pitPlatzBelegen(npc, 0); pitTick(npc);
    if (npc.ghost.pit) f.push('NPC faehrt trotzdem an'); setPitState('off'); if (!pitPlatzFrei(npc)) f.push('Platz bleibt gesperrt'); npc.ghost.pit = { phase: 'anfahrt', platz: 0, laenge: 4000, at: u.T, grund: 'sprit' }; pitPlatzBelegen(npc, 0); npc.ghost.tileIndex = 2; pitTick(npc);
    if (!npc.ghost.pit || npc.ghost.pit.phase !== 'box_einfahrt') f.push('NPC faehrt die freie Bucht nicht an');
    // 4. Zwei Buchten: jeder sieht die naechste in Fahrtrichtung.
    currentTrackTiles = currentTrackTiles.slice(); currentTrackTiles.splice(6, 0, { type: TILE_TYPE.PIT }); playerCar.ghost.tileIndex = 4; if (boxNaechste(playerCar) !== 6) f.push('naechste Bucht ab Teil 4: ' + boxNaechste(playerCar)); playerCar.ghost.tileIndex = 7; if (boxNaechste(playerCar) !== 3) f.push('naechste Bucht ab Teil 7: ' + boxNaechste(playerCar));
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'belegt von ' + name + ' > Hinweis, vorbei, Wunsch bleibt; Spieler haben Vorrang vor NPCs; zwei Buchten richtig' };
  }));

  stAdd('Boxenstopp v2.1.29: zwei Boxen - wer zuerst fragt, bekommt die naechste freie, die anderen warten der Reihe nach, NPCs nehmen, was uebrig bleibt', () => boxUmgebung((u) => {
    const f = [], G = garage, frei = (n) => t('Box {n} ist frei').replace('{n}', n), voll = t('Alle Boxen besetzt'), erster = t('du bist als Nächster dran'), platz = (n) => t('Platz {n} in der Warteschlange').replace('{n}', n);
    const sagt = (x, was) => { const l = u.hud[u.hud.length - 1] || ''; if (l !== x) f.push(was + ': "' + l + '" statt "' + x + '"'); }, tick = (s) => u.lauf(s, () => { pitLaneTick(); for (const z of zusatzPlaetze()) if (z.car) boxTickVon(z); });
    // Teil 3 und Teil 6 sind Boxengassen: S G R [Box 1] R G [Box 2] G R R. Spieler 1 ist schon hinter Box 1.
    currentTrackTiles = currentTrackTiles.slice(); currentTrackTiles.splice(6, 0, { type: TILE_TYPE.PIT }); if (pitBoxIndizes().join() !== '3,6') f.push('Buchten ' + pitBoxIndizes().join());
    fahrhilfeModus = 'voll'; playerCar.ghost.tileIndex = 4; physEngine.state.speedKmh = 1; throttleY = 0.4; u.hud.length = 0; requestPitStop(); sagt(frei(2), 'Spieler 1 ab Teil 4'); if (boxKurz(1) !== 'BOX 2') f.push('Anzeige ' + boxKurz(1));
    const zs = [2, 3, 4].map((nr) => { const z = u.auto(nr, 0x02, 1, 'voll'); z.throttle = 0.4; z.motor.state.speedKmh = 1; return z; }), [z2, z3, z4] = zs;
    u.T += 500; boxAnfordernVon(z2); sagt('P2: ' + frei(1), 'Spieler 2 ab Teil 1'); u.T += 500; boxAnfordernVon(z3); sagt('P3: ' + voll + ', ' + erster, 'Spieler 3'); u.T += 500; boxAnfordernVon(z4); sagt('P4: ' + voll + ', ' + platz(2), 'Spieler 4');
    if (boxKurz(4) !== t('WARTEN: PLATZ {n}').replace('{n}', 2)) f.push('Anzeige P4 ' + boxKurz(4));
    // Lenkhilfe: jeder nur in seine Box, wer wartet, bleibt links.
    const lenk = (z, teil, kachel) => { z.car.ghost.tileIndex = teil; z.car.tileCode = kachel; return boxMitlenkLenkVon(z, 0); }, eins = (teil) => { playerCar.ghost.tileIndex = teil; return pitBoxMitlenkLenk(0); };
    const soll = (was, ist, s) => { if (ist !== s) f.push(was + ' lenkt ' + ist + ' statt ' + s); };
    soll('P1 vor Box 2', eins(5), 1); soll('P2 vor Box 1', lenk(z2, 2, 0x02), 1); soll('P3 an Box 1', lenk(z3, 3, 0x02), -0.2); soll('P3 an Box 2', lenk(z3, 6, 0x02), -0.2); z3.car.ghost.tileIndex = 1; z3.car.fahrhilfe = 'quer'; z3.box.drin = true; z3.steer = 0.3; z3.car.ghost.tileIndex = 3; soll('P3 waehlt mit quer selbst eine freie Box', boxMitlenkLenkVon(z3, 0.3), 1); z3.box.drin = false; z3.steer = 0; z3.car.fahrhilfe = 'voll'; z3.car.ghost.tileIndex = 1;
    // Beide stehen in ihrer Box; faehrt Spieler 2 los, ist Spieler 3 dran, danach rueckt Spieler 4 auf. Nichts verschwindet hinter der naechsten Meldung.
    lenk(z2, 3, 0x0f); z2.throttle = 0; z2.motor.state.speedKmh = 0; tick(1); if (z2.box.lage !== 'service') f.push('P2 wird nicht bedient: ' + z2.box.lage);
    if (boxLeitung[3].ziel !== -1 || boxLeitung[1].ziel !== 6) f.push('Zuteilung waehrend des Stopps ' + JSON.stringify(boxLeitung)); u.hud.length = 0; tick(8); z2.throttle = 0.6; z2.motor.state.speedKmh = 1; tick(0.2); z2.car.tileCode = 0x02; z2.car.ghost.tileIndex = 4; tick(4);
    const wo = u.hud.indexOf('P3: ' + frei(1)), wo4 = u.hud.indexOf('P4: ' + voll + ', ' + erster); if (!(wo >= 0 && wo4 > wo) || u.hud.filter((x) => x.indexOf(frei(1)) >= 0).length !== 1) f.push('Meldungen nach dem Freiwerden: ' + u.hud.join(' / '));
    soll('P3 jetzt vor Box 1', lenk(z3, 2, 0x02), 1); soll('P4 weiter vorbei', lenk(z4, 3, 0x02), -0.2);
    // Spieler 1 faehrt an Box 2 vorbei: sie ist frei fuer Spieler 4, er selbst bekommt wieder die naechste freie, sobald es eine gibt.
    z4.car.ghost.tileIndex = 1; eins(6); eins(7); if (boxLeitung[1].ziel !== 6 || boxLeitung[4].ziel !== -1) f.push('vorbeigefahren: ' + JSON.stringify(boxLeitung));
    // Steht jemand anders in seiner Box (hier ein NPC), bekommt er die andere.
    for (const z of zs) boxEndeVon(z, 'abgebrochen'); const npc = (n, teil) => { const c = { role: 'ghost', alias: n, device: { id: 'zb-' + n }, sim: false, tileCode: 0x02, tileCount: 3, testSenke: [], ghost: { running: true, tileIndex: teil, pit: null } }; G.push(c); return c; }, A = npc('Max', 1), B = npc('Eva', 5);
    playerCar.ghost.tileIndex = 5; boxVergeben(); const v = boxLeitung[1].ziel; A.ghost.pit = { phase: 'stand', platz: 1 }; pitPlatzBelegen(A, 1); boxVergeben(); if (v !== 6 || boxLeitung[1].ziel !== 3) f.push('Box vom NPC besetzt: ' + v + ' > ' + boxLeitung[1].ziel); A.ghost.pit = null; pitPlaetzeAufraeumen();
    // Rollt er nach dem Stopp erst an, ist sie noch besetzt; faehrt er wirklich, ist sie frei.
    A.ghost.engine = { state: { speedKmh: 0.3 } }; A.ghost.tileIndex = 6; A.tileCode = 0x0f; const an = [boxBelegtVon(6, 1), (A.ghost.engine.state.speedKmh = 1.1, boxBelegtVon(6, 1))]; if (an[0] !== garageLabel(A) || an[1]) f.push('anrollender NPC: ' + JSON.stringify(an)); delete A.ghost.engine; A.ghost.tileIndex = 1; A.tileCode = 0x02;
    // NPCs: Box 1 gehoert jetzt Spieler 1, also Box 2; ein zweiter NPC wartet; ohne Spieler die naechste in Fahrtrichtung, auf ihrem Teil erst eine Runde spaeter.
    if (pitPlatzSuchen(A) !== 1 || pitKachelVor(A) !== 6) f.push('NPC neben Spieler 1: Platz ' + pitPlatzSuchen(A) + ', Kachel ' + pitKachelVor(A)); A.ghost.pit = { phase: 'anfahrt', platz: 1, ort: 'boxengasse', laenge: 4000, at: u.T }; pitPlatzBelegen(A, 1); if (pitPlatzSuchen(B) !== -1) f.push('zwei NPCs zugleich');
    setPitState('off'); setPitState('limited'); boxVergeben(); if (boxLeitung[1].ziel !== 3) f.push('Spieler 1 bekommt die Box, auf die ein NPC zufaehrt'); setPitState('off'); A.ghost.pit = null; pitPlaetzeAufraeumen(); for (const [teil, p] of [[1, 0], [3, 1], [5, 1], [6, 0], [8, 0]]) { B.ghost.tileIndex = teil; if (pitPlatzSuchen(B) !== p) f.push('NPC auf Teil ' + teil + ': Platz ' + pitPlatzSuchen(B)); }
    // Zwei Boxengassen direkt hintereinander (Teil 3 und 4): zur hinteren erst an der vorderen vorbei, sonst zieht es in die falsche.
    const T2 = currentTrackTiles.filter((x, i) => i !== 6); T2.splice(4, 0, { type: TILE_TYPE.PIT }); currentTrackTiles = T2; if (pitBoxIndizes().join() !== '3,4') f.push('Buchten hintereinander ' + pitBoxIndizes().join());
    B.ghost.pit = { phase: 'stand', platz: 0 }; pitPlatzBelegen(B, 0); playerCar.ghost.tileIndex = 1; setPitState('limited'); boxVergeben(); if (boxLeitung[1].ziel !== 4) f.push('hintereinander: Ziel ' + boxLeitung[1].ziel); soll('P1 auf dem Teil von Box 1', eins(3), -0.2); soll('P1 auf dem Teil von Box 2', eins(4), 1); setPitState('off'); B.ghost.pit = null; pitPlaetzeAufraeumen();
    A.ghost.pit = { phase: 'anfahrt', platz: 1, ort: 'boxengasse', laenge: 4000, at: u.T }; pitPlatzBelegen(A, 1); const lage = (teil, code) => { A.ghost.tileIndex = teil; A.tileCode = code; u.T += 600; pitTick(A); return (A.ghost.pit ? A.ghost.pit.phase : 'weg') + (pitBoxengasseMeiden(A) ? ' links' : ''); };
    const weg = [lage(2, 0x04), lage(3, 0x0e), lage(4, 0x0e)].join(' > '); if (weg !== 'anfahrt > anfahrt links > box_einfahrt') f.push('NPC zur hinteren Box: ' + weg);
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'P1 Box 2, P2 Box 1, P3 und P4 warten und ruecken nach; NPC nimmt die andere, nie zwei zugleich; hintereinander: ' + weg };
  }));

  stAdd('Boxenstopp v2.1.29: Ortung auf dem Boxenelement - Hauptspur und Bucht zaehlen beide doppelt, auch zwei Elemente hintereinander und mit verlorener Meldung', () => boxUmgebung((u) => {
    const f = [], TY = { S: TILE_TYPE.START, G: TILE_TYPE.STRAIGHT, R: TILE_TYPE.CURVE_RIGHT, P: TILE_TYPE.PIT }, E = 0x0e, B = 0x0f, G = 0x02, R = 0x04, mCount = trackMode; let faelle = 0;
    // codes: je Schritt des Kachelzaehlers der gemeldete Code; null = Meldung verloren (der Zaehler springt beim naechsten um 2).
    const fahr = (was, strecke, start, codes, soll) => {
      currentTrackTiles = strecke.split('').map((x) => ({ type: TY[x] })); lineCache = null; faelle++;
      const c = { role: 'player', alias: 'Eins', device: { id: 'ort-1' }, tileCount: 250, tileCode: TY[strecke[start]] & 0xff, testSenke: [], ghost: { nurOrt: true, tileIndex: start, lastCount: 250, tileStart: 0, tileRing: [], tilesTotal: 0, laps: 0, ortStimmen: null, kurveMix: 0 } }; playerCar = c;
      const ist = codes.map((x) => { u.T += 400; c.tileCount = (c.tileCount + 1) & 0xff; if (x === null) return '-'; c.tileCode = x; spielerOrtTick(c); return c.ghost.tileIndex; }).join(' '); if (ist !== soll) f.push(was + ': ' + ist + ' statt ' + soll); return c;
    };
    fahr('vorbei auf der Hauptspur', 'SGRPRGRR', 2, [E, G, R, G, R], '3 3 4 5 6'); fahr('durch die Bucht', 'SGRPRGRR', 2, [E, B, R, G, R], '3 3 4 5 6'); fahr('danach Geraden', 'SGRPGGRR', 2, [E, G, G, G, R], '3 3 4 5 6');
    fahr('zwei hintereinander, beide vorbei', 'SGRPPRGR', 2, [E, G, E, G, R, G], '3 3 4 4 5 6'); fahr('zwei hintereinander, die zweite Bucht', 'SGRPPRGR', 2, [E, G, E, B, R], '3 3 4 4 5'); fahr('zwei hintereinander, die erste Bucht', 'SGRPPRGR', 2, [E, B, E, G, R], '3 3 4 4 5');
    fahr('Einfahrt nicht gemeldet', 'SGRPRGRR', 2, [null, G, R, G], '- 3 4 5'); fahr('Bucht ohne Einfahrt', 'SGRPRGRR', 2, [null, B, R, G], '- 3 4 5'); fahr('zweite Haelfte nicht gemeldet', 'SGRPRGRR', 2, [E, null, R, G], '3 - 4 5'); fahr('steht schon auf der Einfahrt', 'SGRPRGRR', 3, [G, R, G], '3 4 5');
    fahr('ueber Start/Ziel', 'SGRPRGRR', 6, [R, 0x0a, G, R, E, G, R], '7 0 1 2 3 3 4');
    // Der Vorausblick bleibt auf der zweiten Haelfte an: sie meldet "Gerade" und passt trotzdem zum Boxenelement.
    if (!ortPasst(TILE_TYPE.PIT, G) || !ortPasst(TILE_TYPE.PIT, E) || ortPasst(TILE_TYPE.PIT, R) || ortPasst(TILE_TYPE.STRAIGHT, E)) f.push('ortPasst');
    // Dasselbe beim NPC, mit dem echten Takt.
    currentTrackTiles = 'SGRPPRGR'.split('').map((x) => ({ type: TY[x] })); lineCache = null; const n = OMEGA_TEST.attrappeGhost('Ort'); n.sim = false; n.ghost.freeRun = true; n.ghost.tileIndex = 2; n.ghost.lastCount = 7; n.tileCount = 7; garage.push(n);
    const weg = [E, G, E, G, R, G].map((x) => { u.T += 60; n.tileCount++; n.tileCode = x; n.tileAt = n.lastCodeAt = u.T; ghostTick(n); return n.ghost.tileIndex; }).join(' '); if (n.timer) clearInterval(n.timer); if (weg !== '3 3 4 4 5 6') f.push('NPC: ' + weg);
    lineCache = null; trackMode = mCount;
    return { ok: !f.length, mass: f.length ? f.join(' | ') : faelle + ' Fahrten des Spielerautos, NPC ' + weg };
  }));

  stAdd('Boxenstopp v2.1.29: doppelter Ausdruck auch fuer Spieler 2 bis 4 - eigenes Paar, 60 km/h, 4 s Fenster, der Knopf loest nichts aus', () => boxUmgebung((u) => {
    const f = [], M = { fenster: PIT_DOUBLE_WINDOW_MS, runden: pitDoubleRunden, state: raceState }, aktiv = t('BOXENGASSE AKTIV'); let n = 0;
    try {
      PIT_DOUBLE_WINDOW_MS = 3000; pitDoubleRunden = 1; pitTrigger = 'double'; currentTrackTiles = codeToTrack('SGR2G2R2').tiles;
      for (const modus of ['off', 'on']) for (const nr of [2, 3, 4]) {
        trackMode = modus; n++; const w = modus + ' P' + nr + ': '; for (const y of zusatzPlaetze()) { y.car = null; boxLeeren(y, 'aus'); y.box.doppeltAb = 0; }
        const z = u.auto(nr, 0x02, 1), c = z.car, B = z.box, andere = u.auto(nr === 4 ? 2 : nr + 1, 0x02, 4), npc = { role: 'ghost', alias: 'Npc', device: { id: 'dp-npc' }, testSenke: [], ghost: null }; let zahl = 3; z.throttle = 0.4; z.motor.state.speedKmh = 1;
        // Ein Kontakt durch die echte Paketauswertung: der Zielstreifen steigt (Byte 15, Bit 3) und faellt wieder, der Kachelzaehler laeuft.
        const paket = (car, ziel) => { const a = new Array(19).fill(0); a[10] = 140; a[11] = zahl & 0xff; a[12] = 0x0a; a[14] = modus === 'off' ? 0x80 : 0x22; a[15] = ziel ? 0x08 : 0; OMEGA_TEST.feedNotify(a, { car }); };
        const ueber = (car) => { zahl++; paket(car, false); paket(car, true); paket(car, false); }, warte = (s) => { u.lauf(s, () => { boxTickVon(z); }); };
        const neu = (stand) => { raceState = stand; for (const x of [c, andere.car, npc]) x.race = null; boxLeeren(z, 'aus'); B.doppeltAb = 0; u.hud.length = 0; u.T += 20000; ueber(c); u.T += 9000; B.doppeltAb = 0; };
        // 1. Im Rennen: eine Runde, dann 1,5 s spaeter das zweite Muster: Boxengasse, keine zweite Runde.
        neu('racing'); ueber(c); const r = c.race; if (r.laps.length !== 1) f.push(w + 'erste Ueberfahrt: ' + r.laps.length + ' Runden'); const start = r.lapStart; warte(1.5); ueber(c);
        if (r.laps.length !== 1 || r.lapStart !== start) f.push(w + 'Paar zaehlt Runden: ' + r.laps.length); if (B.lage !== 'angefordert' || !u.gesagt('P' + nr + ': ' + aktiv + ', 60 KM/H')) f.push(w + 'Paar loest nichts aus: ' + B.lage + ' ' + u.hud.join('/'));
        if (Math.abs(boxDeckelVon(z) * 4 * REAL_SCALE - 60) > 0.5) f.push(w + 'Tempolimit ' + (boxDeckelVon(z) * 4 * REAL_SCALE).toFixed(1)); if (andere.box.lage !== 'aus' || pitState !== 'off') f.push(w + 'auch ein anderer Spieler im Boxenmodus');
        // 2. Nicht angehalten: nach 4 s vorbei. Angehalten: Service.
        warte(3.8); if (B.lage !== 'angefordert') f.push(w + 'Fenster zu kurz'); warte(0.4); if (B.lage !== 'aus' || boxDeckelVon(z) !== 1 || !u.gesagt(t('BOXENGASSE VORBEI'))) f.push(w + 'Fenster endet nicht: ' + B.lage);
        u.T += 9000; ueber(c); warte(1.5); ueber(c); z.throttle = 0; z.motor.state.speedKmh = 0; warte(6); if (B.lage !== 'service') f.push(w + 'Anhalten startet keinen Service: ' + B.lage); warte(4); z.throttle = 0.5; z.motor.state.speedKmh = 1; warte(0.2); if (B.lage !== 'aus') f.push(w + 'Stopp endet nicht: ' + B.lage); if (r.laps.length !== 2) f.push(w + 'Runden nach zwei Paaren ' + r.laps.length);
        // 3. Kein Paar: zu spaet, spaeter als eine halbe beste Runde, zwei verschiedene Autos, ein NPC.
        neu('racing'); ueber(c); warte(3.3); ueber(c); if (B.lage !== 'aus' || c.race.laps.length !== 2) f.push(w + 'nach 3,3 s: ' + B.lage + ', ' + c.race.laps.length + ' Runden');
        neu('racing'); c.race.laps.push({ lap: 1, ms: 2600, off: 0 }); ueber(c); warte(1.5); ueber(c); if (B.lage !== 'aus' || c.race.laps.length !== 3) f.push(w + 'kurze Runde: ' + B.lage + ', ' + c.race.laps.length + ' Runden');
        neu('racing'); ueber(c); warte(1.5); ueber(andere.car); ueber(npc); warte(0.1); if (B.lage !== 'aus' || andere.box.lage !== 'aus') f.push(w + 'Muster zweier Autos als Paar gelesen');
        // 4. "0 Runden": auch die erste Ueberfahrt wird zurueckgenommen, die Uhr laeuft von der vorigen Linie weiter.
        pitDoubleRunden = 0; neu('racing'); const vor = c.race.lapStart; ueber(c); warte(1.5); ueber(c); if (B.lage !== 'angefordert' || c.race.laps.length !== 0 || c.race.lapStart !== vor) f.push(w + '0 Runden: ' + B.lage + ', ' + c.race.laps.length + ' Runden, Uhr ' + (c.race.lapStart - vor)); pitDoubleRunden = 1;
        // 5. Freies Fahren, und der Knopf: er loest nichts aus, bricht aber ab.
        neu('idle'); ueber(c); warte(1.5); ueber(c); if (B.lage !== 'angefordert') f.push(w + 'freies Fahren: ' + B.lage); boxAnfordernVon(z); if (B.lage !== 'aus') f.push(w + 'Knopf bricht nicht ab'); u.hud.length = 0; if (boxAnfordernVon(z) || B.lage !== 'aus' || !u.gesagt('P' + nr + ': ' + t('NUR ÜBER DEN DOPPELTEN AUSDRUCK'))) f.push(w + 'Knopf loest aus: ' + B.lage);
        pitTrigger = 'anywhere'; neu('racing'); ueber(c); warte(1.5); ueber(c); if (B.lage !== 'aus') f.push(w + 'Paar gilt auch bei "ueberall halten"'); pitTrigger = 'double';
      }
    } finally { PIT_DOUBLE_WINDOW_MS = M.fenster; pitDoubleRunden = M.runden; raceState = M.state; for (const y of zusatzPlaetze()) y.box.doppeltAb = 0; }
    return { ok: !f.length, mass: f.length ? f.slice(0, 6).join(' | ') : n + ' Faelle (Ausdruck und Bahn, je drei Spieler): Paar nach 1,5 s = Boxengasse mit 60 km/h, nach 3,3 s = Runde' };
  }));

  stAdd('Boxenstopp v2.1.29: zu schnell in die Boxenbucht - eine Strafe je Besuch, im selben Stopp abgesessen, sonst zaehlt sie nach dem Ziel zur Zeit', () => boxUmgebung((u) => {
    const f = [], feld = $('race-pit-tempo'), M = { opt: feld ? feld.value : null, state: raceState, stand: rammStand, einf: raceFormationLap }, text = t('Zu schnell in der Boxengasse'), KMH = (x) => x / TACHO_SCALE; let zahl = 3;
    try {
      if (!feld || feld.value !== '5') f.push('Option ab Werk nicht 5 s: ' + (feld && feld.value)); if (imRegelnLesen().bt !== 5) f.push('Regel fehlt im Internet-Rennen');
      // Einfahrt von Spieler nr mit kmh auf dem Tacho: Hauptspur, 0x0e, 0x0f, mit einem Flackern dazwischen. Danach steht das Auto noch in der Bucht.
      const rein = (nr, kmh, codes) => {
        const z = nr > 1 ? zusatzPlatz(nr) : null; raceState = 'racing'; raceFormationLap = false; rammReset(); u.hud.length = 0; if (!z) { setPitState('off'); dashBoxZuruecksetzen(); pitRearmBlockedUntil = 0; playerCar.ghost.tileIndex = 3; } else boxLeeren(z, 'aus');
        for (const c of codes || [0x02, 0x0e, 0x0f, 0x0e, 0x0f]) for (let i = 0; i < 4; i++) { u.T += 45; if (z) { z.motor.state.speedKmh = KMH(kmh); z.throttle = 0.5; z.car.tileCode = c; boxTickVon(z); } else { physEngine.state.speedKmh = KMH(kmh); throttleY = 0.5; dashBoxCodePruefen(c, ++zahl); pitLaneTick(); } }
        return rammStrafeOffen(z ? z.car : playerCar);
      };
      for (const nr of [1, 2, 3, 4]) {
        const w = 'P' + nr + ': ', z = nr > 1 ? u.auto(nr, 0x02, 2) : null, auto = z ? z.car : playerCar, zeit = () => strafeMsVon(nr);
        for (const [kmh, soll] of [[80, 0], [90, 0], [99, 0], [102, 5], [160, 5]]) { const s = rein(nr, kmh); if (s !== soll) f.push(w + kmh + ' km/h gibt ' + s + ' s'); if (u.gesagt(text) !== (soll ? 1 : 0)) f.push(w + kmh + ' km/h: ' + u.gesagt(text) + ' Hinweise'); }
        if (zeit() !== 5000 || rammTempoOffen(auto) !== 5 || rammerLabel(auto)) f.push(w + 'offene Strafe zaehlt ' + zeit() + ' ms, Zeichen "' + rammerLabel(auto) + '"');
        if (rein(nr, 160, [0x02, 0x0e, 0x02, 0x04]) !== 0) f.push(w + 'Strafe auf der Hauptspur');
        raceFormationLap = false; feld.value = '0'; if (rein(nr, 160) !== 0) f.push(w + 'Strafe trotz "aus"'); feld.value = '10'; if (rein(nr, 160) !== 10) f.push(w + '10 s'); feld.value = '5';
        // Im selben Stopp abgesessen: er dauert so viel laenger, danach ist das Konto leer.
        const dauer = [0, 5].map((s) => {
          rein(nr, s ? 160 : 80); if (z) { z.throttle = 0; z.motor.state.speedKmh = 0; tankFuellenVon(z, 100); schadenSetzenVon(z, 0); } else { pitModus = 'standard'; pitVorwahl = { refuel: 0, tyres: true, repair: false }; throttleY = 0; physEngine.state.speedKmh = 0; }
          return u.lauf(25, () => { if (z) boxTickVon(z); else { dashBoxCodePruefen(0x0f, zahl); pitLaneTick(); } return z ? z.box.fertig : pitReady; });
        });
        if (!(dauer[1] - dauer[0] > 3 && dauer[1] - dauer[0] < 7) || dauer[1] > 20) f.push(w + 'Stopp ' + dauer.map((x) => x.toFixed(1)).join(' s, mit Strafe ') + ' s'); if (rammStrafeOffen(auto) !== 0 || zeit() !== 0) f.push(w + 'Konto nicht leer'); if (!u.gesagt(t('zu schnell in der Boxengasse'))) f.push(w + 'Grund nicht genannt');
        if (z) { boxLeeren(z, 'aus'); z.car = null; }
      }
      // Ausserhalb des Rennens, in der Einfuehrungsrunde und ohne Boxenelement gibt es keine; ein einzelner Fehlleser der Bucht zaehlt nicht.
      const z = u.auto(2, 0x02, 2); rein(2, 160, [0x02]); z.car.tileCode = 0x0f; u.T += 20; boxTickVon(z); for (let i = 0; i < 4; i++) { z.car.tileCode = 0x02; u.T += 20; boxTickVon(z); } if (rammStrafeOffen(z.car)) f.push('Fehlleser bestraft');
      physEngine.state.speedKmh = KMH(160); raceState = 'idle'; if (boxTempoPruefen(1)) f.push('Strafe im freien Fahren'); raceState = 'racing'; raceFormationLap = true; if (boxTempoPruefen(1)) f.push('Strafe in der Einfuehrungsrunde'); raceFormationLap = false; physicsEnabled = false; if (boxTempoPruefen(1)) f.push('Strafe im RC-Modus'); physicsEnabled = true;
      // Rammstrafe und Tempostrafe auf einem Konto: RAMMER steht nur fuer das Rammen.
      rammReset(); rammEintrag(playerCar).offen = 5; if (!/RAMMER/.test(rammerLabel(playerCar))) f.push('RAMMER fehlt'); boxTempoPruefen(1); if (rammStrafeOffen(playerCar) !== 10 || rammTempoOffen(playerCar) !== 5 || strafeMsVon(1) !== 5000 || rammStrafeText(playerCar) !== t('STRAFE') + ' 10 s') f.push('beide Strafen: ' + rammStrafeText(playerCar));
      // Virtuelle Fahrt: nur in einer echten Boxengasse, einmal je Besuch, auch ohne echtes Auto.
      const V = { a: VF.aktiv, f: VF.frei, m: VF.modus, e: VF.rennenEnde, t: VF.boxTempo, auto: playerCar }; try {
        rammReset(); raceState = 'idle'; VF.aktiv = true; VF.modus = 'laps'; VF.rennenEnde = false; VF.boxTempo = null; playerCar = null; VF.frei = null; vfBoxTempo(1, { quer: 99 }, true); if (rammStrafeOffen(null)) f.push('Strafe in der Haltebucht');
        VF.frei = { raster: {} }; for (const drin of [true, true, false, false, true]) vfBoxTempo(1, { quer: 0 }, drin); if (rammStrafeOffen(null) !== 10) f.push('virtuell zwei Besuche: ' + rammStrafeOffen(null) + ' s'); rammStrafeAbsitzen(null); if (rammStrafeOffen(null)) f.push('virtuell nicht abgesessen');
      } finally { VF.aktiv = V.a; VF.frei = V.f; VF.modus = V.m; VF.rennenEnde = V.e; VF.boxTempo = V.t; playerCar = V.auto; }
    } finally { if (feld) feld.value = M.opt; raceState = M.state; rammStand = M.stand; raceFormationLap = M.einf; }
    return { ok: !f.length, mass: f.length ? f.slice(0, 7).join(' | ') : 'ab 100 km/h 5 s, bis 99 km/h und mit Limiter nichts; vier Spieler, einmal je Besuch' };
  }));

  stAdd('Boxenstopp v2.1.29: Ampel beim Losfahren - rot, solange ein Auto auf der Hauptspur kommt, danach gruen, alle vier Spieler', () => boxUmgebung((u) => {
    const f = [], el = $('race-board'), alt = el ? [el.className, el.textContent] : null, npc = { role: 'ghost', alias: 'Max', device: { id: 'amp-npc' }, tileCode: 0x02, tileCount: 3, testSenke: [], ghost: { running: true, tileIndex: 0, tileStart: 0, tileRing: [500, 520, 6000], pit: null } }; garage.push(npc);
    // Der NPC ist auf Teil i, dort seit "seit" ms.
    const npcAn = (i, seit, code) => { npc.ghost.tileIndex = i; npc.ghost.tileStart = u.T - seit; npc.tileCode = code || 0x02; }, rot = t('Fertig, aber Auto kommt'), los = t('Fertig, losfahren!'), frei = t('Frei, losfahren!');
    try {
      for (const nr of [1, 2, 3, 4]) {
        const w = 'P' + nr + ': ', z = nr > 1 ? u.auto(nr, 0x0f, 3) : null; let zahl = 9;
        const takt = () => { if (z) boxTickVon(z); else { dashBoxCodePruefen(0x0f, zahl); pitLaneTick(); pitBoard(); } }, fertig = () => (z ? z.box.fertig : pitReady), schild = () => (z ? '' : el.className.replace('gt3-board', '').trim() + ' ' + el.textContent);
        const stopp = () => { u.hud.length = 0; if (z) { boxLeeren(z, 'aus'); Object.assign(z.box, { drin: false, buchtSeit: 0, erledigt: false, sperreBis: 0 }); z.throttle = 0; z.motor.state.speedKmh = 0; } else { setPitState('off'); dashBoxZuruecksetzen(); pitRearmBlockedUntil = 0; playerCar.ghost.tileIndex = 3; pitVorwahl = { refuel: 0, tyres: true, repair: false }; throttleY = 0; physEngine.state.speedKmh = 0; } u.lauf(20, () => { npcAn(stoppTeil[0], stoppTeil[1], stoppTeil[2]); takt(); return fertig(); }); if (!fertig()) f.push(w + 'Stopp wird nicht fertig'); };
        let stoppTeil = [1, 100]; stopp();   // zwei Teile vor der Box, in 0,9 s da
        if (!u.gesagt(rot) || u.gesagt(los)) f.push(w + 'Auto kommt nicht gemeldet: ' + u.hud.slice(-2).join('/')); if (!z && schild() !== 'on halt STOP') f.push(w + 'Schild ' + schild()); if (z && boxFertigZeile(nr) !== t('P{n} Boxenstopp: fertig, aber Auto kommt').replace('{n}', nr)) f.push(w + boxFertigZeile(nr));
        for (const [i, seit, code, soll, was] of [[3, 50, 0x0e, 'rot', 'neben der Box'], [3, 300, 0x02, 'rot', 'zweite Haelfte'], [4, 20, 0x02, 'rot', 'eben vorbei'], [4, 400, 0x02, 'gruen', 'vorbei']]) { u.T += was === 'vorbei' ? 300 : 40; npcAn(i, seit, code); takt(); const a = boxVerkehr(nr); if ((a ? 'rot' : 'gruen') !== soll) f.push(w + was + ': ' + (a || 'frei')); }
        takt(); if (u.gesagt(frei) !== 1) f.push(w + u.gesagt(frei) + 'x "' + frei + '"'); if (!z && schild() !== 'on go GO') f.push(w + 'Schild nach Gruen ' + schild());
        for (const [i, seit, soll, was] of [[8, 100, '', 'vier Teile weg'], [2, 3000, '', 'steht vor der Box'], [2, 100, 'Max', 'ein Teil davor']]) { u.T += 1000; npcAn(i, seit); const a = boxVerkehr(nr); if (a !== soll) f.push(w + was + ': "' + a + '"'); }
        stoppTeil = [5, 100]; stopp(); if (!u.gesagt(los) || u.gesagt(rot) || u.gesagt(frei)) f.push(w + 'freie Bahn: ' + u.hud.slice(-2).join('/')); if (!z && schild() !== 'on go GO') f.push(w + 'Schild frei ' + schild());
        // Ohne Boxenelement bleibt alles wie bisher.
        const T0 = currentTrackTiles; currentTrackTiles = codeToTrack('SGR2G2R2').tiles; pitTrigger = 'anywhere'; npcAn(2, 100); if (boxVerkehr(nr) !== null) f.push(w + 'Ampel ohne Boxenelement'); currentTrackTiles = T0;
        if (z) { boxLeeren(z, 'aus'); z.car = null; } else { setPitState('off'); dashBoxZuruecksetzen(); }
      }
    } finally { if (el && alt) { el.className = alt[0]; el.textContent = alt[1]; } boxAmpelRot = {}; pitGoUntil = 0; }
    return { ok: !f.length, mass: f.length ? f.slice(0, 7).join(' | ') : 'rot ab 1,5 s vor der Box bis zum Vorbeifahren, dann gruen; stehende und ferne Autos zaehlen nicht' };
  }));

  stAdd('Boxenstopp v2.1.22: jede Meldung beim Boxenstopp in der Sprache der App (Englisch und Spanisch uebersetzt)', () => boxUmgebung((u) => {
    const f = [], m = lang; let n = 0;
    try {
      for (const fn of [setPitState, pitDoubleCheck, retractLap, boxDoppeltVon, boxTempoPruefen, boxAmpel, boxFertigSagen, boxFertigZeile, rammStrafeText, onPitMarkerCrossed, pitLaneTick, pitFertig, pitSpielStart, pitOrtText, boxText, boxKurz, boxSagen, boxAnfordernVon, boxEndeVon, boxTickVon, pitUmgewaehlt, pitToggle, pitPlanWorte, requestPitStop, fitTyresForWeather, dashBoxVerlassen]) {
        const q = fn.toString(); for (const x of q.matchAll(/showHudToast\(\s*(['"`])((?:(?!\1).)*)\1/g)) if (/[A-Za-z]{4}/.test(x[2].replace(/\$\{[^}]*\}/g, ''))) f.push(fn.name + ' ohne t(): ' + x[2]);
        for (const x of q.matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)) { n++; const k = i18nNorm(x[1]); if (!I18N_EN[k] || !I18N_ES[k]) f.push('fehlt: ' + k); }
      }
      lang = 'en'; pitVorwahl = { refuel: 50, tyres: true, repair: true }; if (/[Tt]anken|Reifen|epari/.test(pitPlanWorte({ refuel: 50, tyres: true, repair: true }))) f.push('Plan deutsch: ' + pitPlanWorte({ refuel: 50, tyres: true, repair: true }));
    } finally { lang = m; }
    return { ok: !f.length && n > 20, mass: f.length ? f.join(' | ') : n + ' Meldungen uebersetzt' };
  }));

  stAdd('Boxenstopp v2.1.22: geteilter Bildschirm - Spieler 2 ohne echtes Auto wird in der virtuellen Boxenbucht bedient', () => boxUmgebung((u) => {
    const f = [], z = zusatzPlatz(2), B = z.box; VF.aktiv = true; VF.p2 = { inBox: false }; VF.boxN = 12; zweiSpieler = true; tankFuellenVon(z, 40);
    if (!boxAnfordernVon(z)) f.push('abgelehnt: ' + u.hud.join('/')); u.lauf(1, () => { boxTickVon(z); }); if (B.lage !== 'angefordert') f.push('Service neben der Bucht'); if (u.gesagt(t('In die Boxengasse fahren')) !== 1) f.push('kein Hinweis: ' + u.hud.join('/'));
    VF.p2.inBox = true; const s = u.lauf(12, () => { boxTickVon(z); return B.fertig; }); if (!B.fertig || Math.abs(z.tank.stand - 100) > 0.1) f.push('nicht bedient: ' + B.lage + ', Tank ' + z.tank.stand.toFixed(1)); z.throttle = 1; z.motor.state.speedKmh = 1; u.lauf(0.1, () => { boxTickVon(z); }); if (B.lage !== 'aus') f.push('endet nicht');
    z.throttle = 0; z.motor.state.speedKmh = 0; VF.boxN = 0; VF.p2.inBox = false; tankFuellenVon(z, 40); boxAnfordernVon(z); u.lauf(0.2, () => { boxTickVon(z); }); if (B.lage !== 'service') f.push('Strecke ohne Bucht: ' + B.lage);
    tankFuellenVon(z, 7); schadenSetzenVon(z, 60); z.motor.state.tyreWear4.fill(0.5); vfSplitFrisch(); if (z.tank.stand !== 100 || schadenVon(2) || z.motor.state.tyreWear4[0] || B.lage !== 'aus') f.push('neue Fahrt mit altem Tank, Schaden oder Reifen');
    if (vfRennenFrisch.toString().indexOf('vfSplitFrisch') < 0 || vfSplitStarten.toString().indexOf('vfSplitFrisch') < 0) f.push('vfSplitFrisch wird nicht gerufen');
    VF.p2 = null; if (boxAnfordernVon(z)) f.push('ohne Auto und ohne geteilten Bildschirm angenommen');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'in der Bucht ' + s.toFixed(1) + ' s, ohne Bucht ueberall' };
  }));

  stAdd('Boxenstopp v2.1.53: Pit-Limiter wechselt echte Autos optional in Querlage-Modus (ab Werk aus)', () => boxUmgebung((u) => {
    const f = [], mass = [], el = $('pit-limiter-quer'), altChk = el ? el.checked : null;
    try {
      if (!el) f.push('#pit-limiter-quer fehlt');
      else if (el.defaultChecked) f.push('#pit-limiter-quer ab Werk angehakt');
      // 1. Ab Werk (aus): Pit-Limiter laesst Fahrhilfe auf 'aus' und modeBytes null.
      playerCar.ghost = { nurOrt: true, tileIndex: 2, lastCount: 10, tileStart: u.T, tileRing: [], tilesTotal: 0, laps: 0, ortStimmen: null, kurveMix: 0 };
      playerCar.tileCount = 10; playerCar.tileCode = 0x04; playerCar.modeBytes = null;
      pitLimiterQuer = false; fahrhilfeModus = 'aus'; setPitState('limited'); spielerOrtTick(playerCar);
      if (fahrhilfeModusVon(playerCar) !== 'aus' || driverAssistAktiv(playerCar) || playerCar.modeBytes) {
        f.push('Option aus aendert Fahrhilfe: ' + fahrhilfeModusVon(playerCar));
      }
      setPitState('off');
      // 2. Option an: im freien Fahren weiter 'aus'; mit Pit-Limiter sofort 'quer' + Spurhalte-Bytes + Querlage-Stick!
      pitLimiterQuer = true; spielerOrtTick(playerCar);
      if (fahrhilfeModusVon(playerCar) !== 'aus' || playerCar.modeBytes) f.push('ohne Limiter schon quer');
      setPitState('limited'); spielerOrtTick(playerCar);
      if (fahrhilfeModusVon(playerCar) !== 'quer' || !driverAssistAktiv(playerCar) || fahrhilfeVollGilt(playerCar)) {
        f.push('mit Limiter nicht quer: fh=' + fahrhilfeModusVon(playerCar) + ' voll=' + fahrhilfeVollGilt(playerCar));
      }
      if (!playerCar.modeBytes || playerCar.modeBytes[10] !== AUTO_MODE.b10 || playerCar.modeBytes[15] !== AUTO_MODE.b15 || !playerCar.modeBytes[16]) {
        f.push('modeBytes fehlen bei Limiter+Quer: ' + JSON.stringify(playerCar.modeBytes));
      }
      // Auf 0x0E hilft pitBoxMitlenkLenk bei Rechtslenken in die Bucht (+1.0), und LibreCorsa nutzt Querlage statt Radwinkel.
      dashBoxCodePruefen(0x0e, 11); dashBoxCodePruefen(0x0e, 11); steerX = 0.4;
      if (pitBoxMitlenkLenk(0.4) !== 1) f.push('0x0E Rechtslenken in quer=' + pitBoxMitlenkLenk(0.4));
      const mGran = physEngine.config.granArt, mSpeed = physEngine.state.speedKmh, mExpo = physEngine.config.steerExpo;
      physEngine.config.granArt = 'librecorsa'; physEngine.config.steerExpo = 1.0; physEngine.state.speedKmh = 1.8;
      const lcOut = lcEchtSchritt(physEngine, { throttle: 0.25, brake: 0, steering: 0.65, headlights: false }, 0.045);
      physEngine.config.granArt = mGran; physEngine.config.steerExpo = mExpo; physEngine.state.speedKmh = mSpeed;
      if (!(lcOut && Math.abs(lcOut.servoAngle - 0.65) < 0.08)) f.push('LibreCorsa nicht in Querlage: ' + (lcOut && lcOut.servoAngle));
      // Abschalten stellt sofort 'aus' und modeBytes = null wieder her (auch nach Abbruch in 0x0E).
      requestPitStop(); spielerOrtTick(playerCar);
      if (pitState !== 'off' || fahrhilfeModusVon(playerCar) !== 'aus' || playerCar.modeBytes !== null) {
        f.push('nach Abschalten nicht wieder aus: pit=' + pitState + ' fh=' + fahrhilfeModusVon(playerCar) + ' mb=' + JSON.stringify(playerCar.modeBytes));
      }
      // 3. Vollstaendiger Boxenstopp auf 0x0F: bleibt in servicing und beim Herausfahren aus der Bucht 'quer', danach sofort 'aus'.
      dashBoxZuruecksetzen(); pitRearmBlockedUntil = 0; fuel = 60; pitVorwahl = { refuel: 100, tyres: false, repair: false };
      setPitState('limited'); dashBoxCodePruefen(0x0f, 12); dashBoxCodePruefen(0x0f, 12);
      u.lauf(0.4, () => { dashBoxCodePruefen(0x0f, 12); pitLaneTick(); });
      if (pitState !== 'servicing' || fahrhilfeModusVon(playerCar) !== 'quer') f.push('servicing nicht quer: ' + pitState + '/' + fahrhilfeModusVon(playerCar));
      u.lauf(6, () => { dashBoxCodePruefen(0x0f, 12); pitLaneTick(); return pitReady; });
      throttleY = 0.5; physEngine.state.speedKmh = 0.7; pitLaneTick();
      if (pitState !== 'off' || fahrhilfeModusVon(playerCar) !== 'quer') f.push('Ausfahrt aus Bucht nicht mehr quer: ' + pitState + '/' + fahrhilfeModusVon(playerCar));
      dashBoxCodePruefen(0x02, 13); dashBoxCodePruefen(0x02, 13); spielerOrtTick(playerCar);
      if (fahrhilfeModusVon(playerCar) !== 'aus' || playerCar.modeBytes !== null) f.push('nach Bucht verlassen nicht wieder aus: ' + fahrhilfeModusVon(playerCar));
      // 4. Kein Downgrade von 'voll', nicht in VF oder Ausdruck-Modus, aber fuer P2 auf Bahn aktiv.
      fahrhilfeModus = 'voll'; setPitState('limited');
      if (fahrhilfeModusVon(playerCar) !== 'voll') f.push('voll herabgestuft auf ' + fahrhilfeModusVon(playerCar));
      fahrhilfeModus = 'aus'; VF.aktiv = true;
      if (fahrhilfeModusVon(playerCar) !== 'aus') f.push('greift im virtuellen Fahren');
      VF.aktiv = false; trackMode = 'off';
      if (fahrhilfeModusVon(playerCar) !== 'aus') f.push('greift im Ausdruck-Modus');
      trackMode = 'on'; setPitState('off');
      const z2 = u.auto(2, 0x02, 1, 'aus'); boxAnfordernVon(z2);
      if (fahrhilfeModusVon(z2.car) !== 'quer') f.push('P2 mit Limiter nicht quer: ' + fahrhilfeModusVon(z2.car));
      boxEndeVon(z2, 'abgebrochen');
      if (fahrhilfeModusVon(z2.car) !== 'aus') f.push('P2 nach Abbruch nicht aus');
      mass.push('default=aus; Limiter->quer+modeBytes(0x' + AUTO_MODE.b10.toString(16) + '/0x' + AUTO_MODE.b15.toString(16) + ')+LC-Querlage; Aus/Ausfahrt->aus; P2 ok');
    } finally {
      if (el && altChk !== null) el.checked = altChk;
    }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : mass.join('; ') };
  }));

  stAdd('Boxenstopp v2.1.54: Selbstfahrend (voll) trifft schon 1. Pit-Schiene (<100 km/h auch bei Gasfaktor 1,8) & NPC haelt sofort auf 0x0F ohne Weiterfahren', () => boxUmgebung((u) => {
    const f = [], mass = [];
    // Zwei Pit-Schienen direkt hintereinander: Index 3 (1. Pit-Schiene) und Index 4 (2. Pit-Schiene).
    const T2 = currentTrackTiles.slice(); T2.splice(4, 0, { type: TILE_TYPE.PIT }); currentTrackTiles = T2;
    fahrhilfeModus = 'voll'; pitTrigger = 'boxengasse';
    // 1) Selbstfahrend (voll) mit Pit-Limiter: schon 3 Teile vor 1. Pit-Schiene (+1,0), Deckel <= 0,31 (< 100 km/h),
    //    schnelles Herunterbremsen von Vollgas (in ~0,5 s < 100 km/h) und auf 0x0F sofort servicing + Gas 0 + Lenkung 0!
    playerCar.ghost.tileIndex = 0; playerCar.tileCode = 0x01;
    setPitState('limited');
    if (boxLeitung[1] && boxLeitung[1].ziel !== 3) f.push('Ziel nicht 1. Pit-Schiene (3): ' + boxLeitung[1].ziel);
    if (pitBoxMitlenkLenk(0) !== 1) f.push('voll 3 Teile vor 1. Pit-Schiene nicht +1,0: ' + pitBoxMitlenkLenk(0));
    playerCar.ghost.tileIndex = 2; playerCar.tileCode = 0x04;
    if (pitBoxMitlenkLenk(0) !== 1) f.push('voll 1 Teil vor 1. Pit-Schiene nicht +1,0: ' + pitBoxMitlenkLenk(0));
    const einD = pitBoxEinfahrtThrottleDeckel();
    if (!(einD > 0.25 && einD <= 0.32)) f.push('BLE-Einfahrtdeckel nicht unter 100 km/h: ' + einD);
    // Auch mit hohem Tempo (Vollgas 3,8) bremst der Pit-Limiter fuer die Boxengasse binnen 0,6 s unter 100 km/h ab!
    physEngine.state.speedKmh = 3.8; physEngine.state.driveMode = 'forward'; physEngine.state.currentGear = 4;
    for (let i = 0; i < 14; i++) physEngine.update({ throttle: 1, brake: 0, steering: 0 }, 0.045);
    const kmhNach = physEngine.state.speedKmh * TACHO_SCALE;
    if (!(kmhNach < 96)) f.push('voll nach 0,63 s Pit-Limiter noch zu schnell: ' + kmhNach.toFixed(1) + ' km/h');
    // Sofortige Reaktion auf Roh-0x0E (ohne 90-ms-Entprellverzug) und sofortiger Stopp auf 0x0F (0 ms Nachschub-Gas)!
    playerCar.ghost.tileIndex = 3; playerCar.tileCode = CODE_BOX_EIN;
    if (pitBoxMitlenkLenk(0) !== 1) f.push('voll auf Roh-0x0E nicht +1,0');
    playerCar.tileCode = CODE_BOX_BUCHT;
    if (pitBoxMitlenkLenk(0) !== 0 || pitBoxEinfahrtThrottleDeckel() !== 0) f.push('voll auf Roh-0x0F nicht 0/0: ' + pitBoxMitlenkLenk(0) + '/' + pitBoxEinfahrtThrottleDeckel());
    dashBoxCodePruefen(0x0f, 70); dashBoxCodePruefen(0x0f, 70);
    throttleY = 1.0; pitLaneTick();
    if (pitState !== 'servicing' || !pitThrottleLock) f.push('voll auf 0x0F der 1. Pit-Schiene nicht sofort in servicing+Lock: ' + pitState + '/' + pitThrottleLock);
    setPitState('off'); dashBoxZuruecksetzen();
    // 2) NPC auf 0x0F: sofort stand (0 ms, PIT_BOX_BAY_ROLL === 0, PIT_BOX_BAY_SETTLE_MS === 0) ohne Nachschieben zum Ausgang!
    if (PIT_BOX_BAY_ROLL !== 0 || PIT_BOX_BAY_SETTLE_MS !== 0) f.push('NPC 0x0F Nachschub noch aktiv: ' + PIT_BOX_BAY_ROLL + '/' + PIT_BOX_BAY_SETTLE_MS);
    const npc = { device: { id: 'npc54' }, role: 'ghost', alias: 'N54', sim: false, tileCode: CODE_BOX_EIN, tileCount: 20, testSenke: [],
      ghost: { running: true, tileIndex: 3, pit: { phase: 'box_einfahrt', ort: 'boxengasse', platz: 0, laenge: 4000, at: u.T, boxGesehen: true, grund: 'sprit' } } };
    garage.push(npc); pitPlatzBelegen(npc, 0);
    npc.tileCode = CODE_BOX_BUCHT; npc.tileCount = 21;
    pitTick(npc);
    if (!npc.ghost.pit || npc.ghost.pit.phase !== 'stand') f.push('NPC auf 0x0F nicht sofort in stand: ' + (npc.ghost.pit && npc.ghost.pit.phase));
    if (pitZiel(npc) !== 0 || pitQuer(npc) !== 0 || pitBremse(npc) !== 1) f.push('NPC im 0x0F-Stand nicht hart gestoppt: z=' + pitZiel(npc) + ' q=' + pitQuer(npc) + ' b=' + pitBremse(npc));
    pitPlatzRaeumen(npc);
    mass.push('voll(1.Pit:+1.0 ab 3 Teile, Deckel=' + einD + ', nach 0.63s=' + kmhNach.toFixed(0) + 'km/h, 0x0F sofort Lock); NPC(0x0F sofort stand/0/0)');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : mass.join('; ') };
  }));

  stAdd('v2.1.57: Mehrspieler 2s Laden, echtes Tanken auf 1. Pit-Teil (0x0E) & NPC-Einfahrt ohne Zwischenstopp', () => boxUmgebung((u) => {
    const f = [], mass = [];
    // 1) Spieler 1: Tanken/Service auf dem 1. Pit-Teil (0x0E) bei Stillstand (manuell mit & ohne Limiter, sowie quer/voll mit Limiter).
    fahrhilfeModus = 'aus'; pitTrigger = 'boxengasse'; fuel = 40;
    dashBoxZuruecksetzen(); setPitState('off');
    // Durchfahren auf 0x0E (in Bewegung) loest KEINEN Boxenstopp aus!
    physEngine.state.speedKmh = 1.5; throttleY = 0.5;
    dashBoxCodePruefen(0x0e, 10); dashBoxCodePruefen(0x0e, 10);
    u.lauf(0.4, () => { pitLaneTick(); });
    if (pitState !== 'off') f.push('Durchfahren auf 0x0E loeste Stopp aus: ' + pitState);
    // Anhalten auf 0x0E ohne Limiter (manuell) startet Service nach 220 ms Stillstand.
    physEngine.state.speedKmh = 0; throttleY = 0;
    const tAuto = u.lauf(1.0, () => { pitLaneTick(); return pitState === 'servicing'; });
    if (pitState !== 'servicing' || !(tAuto >= 0.2 && tAuto < 0.45)) f.push('0x0E manuell ohne Limiter kein Service (' + pitState + ', ' + tAuto.toFixed(2) + 's)');
    // Mit Pit-Limiter in 'quer': Stillstand auf 0x0E startet Service sofort; OHNE Limiter kein Stopp!
    setPitState('off'); dashBoxZuruecksetzen(); pitRearmBlockedUntil = 0; fahrhilfeModus = 'quer';
    dashBoxCodePruefen(0x0e, 11); dashBoxCodePruefen(0x0e, 11);
    u.lauf(0.5, () => { pitLaneTick(); });
    if (pitState !== 'off') f.push('quer ohne Limiter auf 0x0E startete Service');
    setPitState('limited'); pitLaneTick();
    if (pitState !== 'servicing') f.push('quer mit Limiter + Stillstand auf 0x0E kein Service: ' + pitState);
    // Selbstfahrend ('voll') + Limiter: Firmware-Halt auf 0x0E (>= PIT_BOX_EIN_HALT_MS ohne Zaehlerwechsel) startet Service + Lock!
    setPitState('off'); dashBoxZuruecksetzen(); pitRearmBlockedUntil = 0; fahrhilfeModus = 'voll';
    physEngine.state.speedKmh = 1.0; throttleY = 0.8;
    setPitState('limited');
    dashBoxCodePruefen(0x0e, 12); dashBoxCodePruefen(0x0e, 12);
    pitLaneTick();
    if (pitState !== 'limited') f.push('voll auf 0x0E stoppte sofort statt erst bei Halt');
    u.T += PIT_BOX_EIN_HALT_MS + 40; pitLaneTick();
    if (pitState !== 'servicing' || !pitThrottleLock) f.push('voll Firmware-Halt auf 0x0E kein Service+Lock: ' + pitState + '/' + pitThrottleLock);
    setPitState('off'); dashBoxZuruecksetzen();
    // 2) Spieler 2: Stillstand auf 0x0E (1. Pit-Teil) startet Service mit & ohne Limiter (manuell).
    const z2 = u.auto(2, 0x0e, 3, 'aus'); tankFuellenVon(z2, 50);
    boxAnfordernVon(z2); u.lauf(0.3, () => { boxTickVon(z2); return z2.box.lage === 'service'; });
    if (z2.box.lage !== 'service') f.push('P2 mit Limiter auf 0x0E kein Service: ' + z2.box.lage);
    boxEndeVon(z2, 'fertig'); z2.car = null;
    // 3) NPC: 0-ms-Soforthalt direkt in onCarNotify auf 0x0F + Firmware-Halt auf 0x0E nach PIT_BOX_EIN_HALT_MS + Mindestvorschub >= 0,28.
    if (!(PIT_BOX_EIN_FLOOR >= 0.25 && PIT_BOX_EIN_FLOOR <= 0.30)) f.push('PIT_BOX_EIN_FLOOR ausser Bereich: ' + PIT_BOX_EIN_FLOOR);
    const npc = { device: { id: 'npc57a' }, role: 'ghost', alias: 'N57A', sim: false, tileCode: CODE_BOX_EIN, tileCount: 40, yaw: 0, testSenke: [],
      ghost: { running: true, tileIndex: 3, engine: { state: { speedKmh: 1.2, virtualSpeed: 0.3 } }, pit: { phase: 'box_einfahrt', ort: 'boxengasse', platz: 0, laenge: 4000, at: u.T, boxGesehen: true, boxEinSeit: u.T, boxCodeSeit: u.T, boxZaehler: 40, grund: 'sprit' } } };
    garage.push(npc); pitPlatzBelegen(npc, 0);
    // 3a) onCarNotify auf 0x0F schaltet sofort (0 ms) in stand + speedKmh=0!
    const pkt = new Uint8Array(16); pkt[10] = 80; pkt[11] = 41; pkt[12] = CODE_BOX_BUCHT;
    onCarNotify(npc, { target: { value: new DataView(pkt.buffer) } });
    if (!npc.ghost.pit || npc.ghost.pit.phase !== 'stand' || npc.ghost.engine.state.speedKmh !== 0) {
      f.push('NPC onCarNotify 0x0F kein 0ms-Stand: ' + (npc.ghost.pit && npc.ghost.pit.phase) + '/' + npc.ghost.engine.state.speedKmh);
    }
    pitPlatzRaeumen(npc);
    // 3b) Firmware-Halt auf 0x0E (Zaehler unveraendert >= PIT_BOX_EIN_HALT_MS, yaw=0) -> direkt stand ohne Nachschieben!
    const npcB = { device: { id: 'npc57b' }, role: 'ghost', alias: 'N57B', sim: false, tileCode: CODE_BOX_EIN, tileCount: 50, yaw: 0, testSenke: [],
      ghost: { running: true, tileIndex: 3, pit: { phase: 'box_einfahrt', ort: 'boxengasse', platz: 0, laenge: 4000, at: u.T, boxGesehen: true, boxEinSeit: u.T, boxCodeSeit: u.T, boxZaehler: 50, grund: 'sprit' } } };
    garage.push(npcB); pitPlatzBelegen(npcB, 0);
    u.T += 500; pitTick(npcB);
    if (npcB.ghost.pit.phase !== 'box_einfahrt') f.push('NPC auf 0x0E zu frueh gestoppt bei 500ms');
    u.T += PIT_BOX_EIN_HALT_MS; pitTick(npcB);
    if (npcB.ghost.pit.phase !== 'stand') f.push('NPC Firmware-Halt auf 0x0E nicht erkannt: ' + npcB.ghost.pit.phase);
    pitPlatzRaeumen(npcB);
    // 4) Mehrspieler-Tab: zeigt mindestens 2 s "Lädt …" statt direkt "Keine offenen Räume.", aber echte Raeume sofort!
    const tb = $('im-liste');
    if (!tb) {
      f.push('#im-liste fehlt');
    } else {
      const mIm = { raeume: imBrowser.raeume.slice(), fehler: imBrowser.fehler, laeuft: imBrowser.laeuft, ladeBis: imBrowser.ladeBis, ladeTimer: imBrowser.ladeTimer };
      try {
        imBrowser.raeume = []; imBrowser.fehler = ''; imBrowser.laeuft = false;
        imBrowserLadeFensterStarten();
        imBrowserZeichnen([]);
        if (tb.textContent.indexOf(t('Lädt …')) < 0) f.push('MP-Liste zeigt waehrend 2s-Fenster nicht Laedt: "' + tb.textContent + '"');
        imBrowserZeichnen([{ code: 'TEST99', host: 'Luuke', n: 1, max: 8, m: 'v', phase: 'lobby', alterS: 5 }]);
        if (tb.textContent.indexOf('Luuke') < 0) f.push('MP-Liste zeigt eingegangenen Raum nicht sofort');
        imBrowser.ladeBis = Date.now() - 10; imBrowser.laeuft = false;
        imBrowserZeichnen([]);
        if (tb.textContent.indexOf(t('Keine offenen Räume.')) < 0) f.push('MP-Liste zeigt nach 2s nicht Keine offenen Raeume: "' + tb.textContent + '"');
      } finally {
        if (imBrowser.ladeTimer) { clearTimeout(imBrowser.ladeTimer); imBrowser.ladeTimer = null; }
        imBrowser.raeume = mIm.raeume; imBrowser.fehler = mIm.fehler; imBrowser.laeuft = mIm.laeuft; imBrowser.ladeBis = mIm.ladeBis;
        imBrowserZeichnen(imBrowser.raeume);
      }
    }
    mass.push('0x0E Spieler(manuell/quer/voll+P2)=ok; NPC(floor=' + PIT_BOX_EIN_FLOOR + ', 0ms-0x0F, 0x0E-Halt=' + PIT_BOX_EIN_HALT_MS + 'ms)=ok; MP 2s-Laden=ok');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : mass.join('; ') };
  }));
