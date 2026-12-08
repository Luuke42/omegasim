  // ============================ NPC-VERBRAUCH: TANK UND REIFEN DER ECHTEN NPCs (v1.8.105, WIP) ============================
  //
  // BESTELLT: "Real NPCs: Move the pitstop settings into their own NPC pitstop section. Default should be that NPC fuel and
  // tyres is depleted at approximately the speed of player cars' fuel, so that the cars go for a pit stop in time or slow
  // down when the box is blocked and they are out of fuel."
  //
  // Bis v1.8.104 hatten die echten NPCs weder Tank noch Reifenverschleiss (startGhost: fuelWeightEffect 0, tyreEffect 0);
  // sie pitteten nach einem gezogenen Rundenband (ghost-pit-min/-max). Jetzt traegt jeder NPC einen Tank und einen
  // Verschleisswert, nach DEMSELBEN Modell wie das Spielerauto:
  //   - Sprit: |Antrieb| x dt x fuelDrainPerSec (Prozent je Sekunde bei Vollgas, wie fuelTankTick() in 70-race.js). Der
  //     Antrieb ist das Byte, das ans Auto geht (out.motorPWM nach scGegenschubDrive), wie beim Spieler das gesendete Gas.
  //   - Reifen: tyreWearRate x Mischung (tyreWearMix) x tyreEffect x Arbeit x dt (wie 40-physics.js); die Arbeit aus Quer-
  //     und Laengsausnutzung mal Tempo durch Hoechsttempo aus dem Motor des NPCs. Ohne Temperatur und Reifendruck: der
  //     NPC-Motor hat kein Reifenmodell (sein Griff bleibt so abgestimmt wie bisher), dafuer der Faktor NPC_VB.waerme,
  //     abgeglichen auf das Spielermodell in derselben Fahrt (Selbsttest "NPC v1.8.105: Verbrauch wie Spieler").
  //   - Faktor aus der Option "NPC: Verbrauch" (npc-verbrauch): Wie Spieler 1 (Vorgabe), Weniger 0,5, Mehr 1,5, Aus 0.
  //     Ist der Tankverbrauch oder das Reifenmodell des Spielers aus, ist es das auch fuer die NPCs.
  // Folgen:
  //   - Entscheidung einmal je Runde auf der Kachel vor der Box (dort, wo schon der Plan- und der Reifenstopp angesetzt
  //     werden): npcBoxGrund(). Tank reicht nicht bis ins Ziel UND nicht mehr fuer eine weitere Runde mit Reserve ->
  //     'sprit'; Reifen ueber 70 % oder in der naechsten Runde ueber 90 % und halten nicht bis ins Ziel -> 'verschleiss'.
  //     In der Zielrunde (Rest unter 0,3 Runden) nie. Kurzes Rennen: der Tank reicht, also kein Stopp.
  //   - Box besetzt (pitErlaubt() falsch: Platz belegt, Gelb, Einfuehrungsrunde): weiterfahren, naechste Runde erneut.
  //   - Leerer Tank: das Zieltempo geht wie beim Spieler ueber FUEL_CUT_TAU zurueck, aber nur bis zur Leseschwelle
  //     (GHOST_READ_MIN): darunter liest das echte Auto die Bahn nicht mehr und der Abgangsmelder stellte es ab.
  //   - Abgefahrene Reifen: in Kurven Tempo mal Wurzel aus (1 - tyreWearPenalty x Verschleiss), wie die Kurvengriff-
  //     Rechnung der virtuellen NPCs (60d-virtuell.js, vfNpcBoxRennen).
  //   - Beim Stopp (Phase 'raus' in pitTick) voller Tank und neue Reifen; beim Rennstart voller Tank wie der Spieler.
  //   - Rundenband: im Verbrauchsmodus gilt es nur, wenn es nicht auf der Werkseinstellung 5 bis 9 steht (also selbst
  //     verstellt wurde) - dann bleibt die alte Wahl des Nutzers wirksam. Mit Verbrauch "Aus" gilt es wie bisher.

  const NPC_VERBRAUCH_STUFEN = { spieler: 1, weniger: 0.5, mehr: 1.5, aus: 0 };
  const NPC_BOX_BAND_WERK = [5, 9];   // Markup ghost-pit-min / ghost-pit-max und ghostCfg
  const NPC_VB = {
    reserve: 0.35,          // Runden Reserve: weniger als 1 + reserve Runden im Tank -> jetzt herein
    ziel: 0.15,             // Runden Reserve fuer die Zielankunft
    reifenMax: 0.7,         // Verschleiss, ab dem gewechselt wird
    reifenNaechste: 0.9,    // ... oder wenn er in der naechsten Runde darueber laege
    notTank: 3,             // Prozent: ohne Rundenmessung herein, wenn so wenig drin ist
    zielRest: 0.3,          // weniger Runden Rest: Zielrunde, kein Stopp mehr
    waerme: 0.87,           // Abgleich auf das Spielermodell: gleiche Fahrt, NPC-Motor ohne Faktor 1,148-mal so viel (Selbsttest)
  };

  function npcVerbrauchFaktor() {
    const el = typeof document !== 'undefined' ? document.getElementById('npc-verbrauch') : null;
    const v = el ? NPC_VERBRAUCH_STUFEN[el.value] : undefined;
    return v === undefined ? 1 : v;
  }
  function npcSpritAn() { return typeof fuelSimOn === 'function' ? fuelSimOn() : fuelDrainPerSec > 0; }
  function npcReifenAn() {
    return physEngine.config.tyreEffect > 0 && physEngine.config.tyreWearRate > 0;
  }
  // Gilt der Verbrauch fuer dieses Auto gerade? Dieselben Geltungen wie der Boxenstopp (reifenWechselMoeglich): wer
  // nicht an die Box KANN, verbraucht auch nichts - sonst kroeche er mit leerem Tank ohne Ausweg.
  function npcVerbrauchGilt(car) {
    const g = car && car.ghost;
    if (!g || car.role !== 'ghost' || g.challenger) return false;
    if (npcVerbrauchFaktor() <= 0 || !ghostCfg.pitAn) return false;
    if (raceMode === 'derby' || raceMode === 'knockout') return false;
    const imRennen = raceState === 'racing' || raceState === 'finishing';
    return imRennen || (!!g.freeRun && !!ghostCfg.pitFrei);
  }
  // Wirkt der Verbrauch tatsaechlich (mindestens Sprit oder Reifen an)? Sonst gilt das Rundenband wie bisher.
  function npcVerbrauchAktiv(car) { return npcVerbrauchGilt(car) && (npcSpritAn() || npcReifenAn()); }
  // Gilt das Rundenband? Ohne Verbrauch immer, mit Verbrauch nur selbst verstellt (oder vom Pruefstand erzwungen).
  function npcBandEigen() {
    return Math.round(ghostCfg.pitRundenMin) !== NPC_BOX_BAND_WERK[0] || Math.round(ghostCfg.pitRundenMax) !== NPC_BOX_BAND_WERK[1];
  }
  function npcBandGilt(car) {
    const g = car && car.ghost;
    if (g && g.pitPlanFest) return true;
    return !npcVerbrauchAktiv(car) || npcBandEigen();
  }

  function npcTankStart() {
    let t = 100;
    try { t = (typeof setupStartTankL === 'function' ? setupStartTankL() : raceFuelStartL) / FUEL_TANK_LITERS * 100; } catch (e) { t = 100; }
    return Math.max(5, Math.min(100, t || 100));
  }
  function npcVerbrauchInit(g, tank) {
    if (!g) return;
    g.npcTank = tank === undefined ? npcTankStart() : tank;
    g.npcReifen = 0;
    g.npcCut = 1;
    g.npcStopps = 0;
    g.npcRundeTank = 0; g.npcRundeReifen = 0; g.npcRundeMs = 0;
    g.npcMessTank = g.npcTank; g.npcMessReifen = 0; g.npcMessAb = 0; g.npcMessGueltig = false;
    g.npcWartet = 0;
  }
  // startGhost() legt jedes Mal einen frischen Ghost an. Mitten im Rennen (Neustart nach einem Abflug, erneutes
  // Losfahren) bleiben Tank, Reifen und Stoppzahl des alten - sonst waere ein Neustart ein Gratis-Boxenstopp.
  function npcVerbrauchUebernehmen(alt, neu) {
    if (!alt || !neu || alt === neu || alt.npcTank === undefined) return;
    if (raceState !== 'racing' && raceState !== 'finishing') return;
    for (const k of ['npcTank', 'npcReifen', 'npcStopps', 'npcRundeTank', 'npcRundeReifen', 'npcRundeMs']) neu[k] = alt[k];
    neu.npcMessGueltig = false;
  }
  // Beim Rennstart (70-race.js, neben dem Ruecksetzen der Rundenlisten): alle NPCs voll und auf neuen Reifen.
  function npcVerbrauchRennstart() {
    if (typeof garage === 'undefined') return;
    for (const c of garage) if (c && c.ghost) npcVerbrauchInit(c.ghost);
  }

  // Ein Takt Verbrauch, NACH e.update(): `antrieb` ist das Byte, das hinausgeht.
  function npcVerbrauchTakt(car, antrieb, dt) {
    const g = car && car.ghost;
    if (!g) return;
    if (g.npcTank === undefined) npcVerbrauchInit(g);
    if (!npcVerbrauchGilt(car) || !(dt > 0)) return;
    if (g.pit && g.pit.phase === 'stand') return;          // in der Box laeuft der Motor nicht
    const f = npcVerbrauchFaktor();
    if (npcSpritAn()) {
      const vorher = g.npcTank;
      g.npcTank = Math.max(0, g.npcTank - Math.abs(antrieb || 0) * dt * fuelDrainPerSec * f
        * (typeof vfSpritFaktor === 'function' ? vfSpritFaktor() : 1));
      if (vorher > 0 && g.npcTank <= 0) log(garageLabel(car) + ': Tank leer, fährt langsam bis zur Box.', 'warn');
    }
    if (npcReifenAn() && g.engine && g.engine.state) {
      const st = g.engine.state, top = (g.engine.config && g.engine.config.topSpeedKmh) || 1, c = physEngine.config;
      const arbeit = Math.min(1, (Math.abs(st.latUse || 0) + Math.abs(st.longUse || 0)) * (Math.abs(st.speedKmh || 0) / top));
      g.npcReifen = Math.min(1, g.npcReifen + c.tyreWearRate * (c.tyreWearMix || 1) * c.tyreEffect * arbeit * NPC_VB.waerme * dt * f);
    }
  }

  // Das Zieltempo: leerer Tank (Rampe bis zur Leseschwelle) und abgefahrene Reifen in Kurven. `kurve` ist der
  // Kurvenabzug aus ghostTick (tight > 0).
  function npcVerbrauchTempo(car, target, kurve, dt) {
    const g = car && car.ghost;
    if (!g || g.npcTank === undefined || !npcVerbrauchGilt(car)) { if (g) g.npcCut = 1; return target; }
    const ziel = (npcSpritAn() && g.npcTank <= 0) ? 0 : 1;
    if (ziel > (g.npcCut === undefined ? 1 : g.npcCut)) g.npcCut = 1;                // Tanken wirkt sofort
    else g.npcCut += (ziel - g.npcCut) * (1 - Math.exp(-Math.max(0, dt || 0) / FUEL_CUT_TAU));
    if (g.npcCut < 0.999) target = Math.min(target, GHOST_READ_MIN + (1 - GHOST_READ_MIN) * g.npcCut);
    if (kurve && npcReifenAn() && g.npcReifen > 0) {
      const strafe = (physEngine.config.tyreWearPenalty || 0) * Math.min(1, physEngine.config.tyreEffect || 0);
      target *= Math.sqrt(Math.max(0.05, 1 - strafe * g.npcReifen));
    }
    return target;
  }

  // Wie viele Runden faehrt dieser NPC noch? Unendlich im freien Fahren und ohne Grenze.
  function npcRestRunden(car) {
    const g = car.ghost;
    if (raceState === 'finishing') return 0;
    if (raceState !== 'racing') return Infinity;
    const gefahren = car.race && car.race.laps ? car.race.laps.length : (g.laps || 0);
    if (raceMode === 'laps') return raceLimit > 0 ? Math.max(0, raceLimit - gefahren) : Infinity;
    if (raceLimit > 0 && raceStartedAt !== null) {
      const restMs = Math.max(0, raceLimit * 60000 - (rennZeitJetzt() - raceStartedAt));
      return g.npcRundeMs > 0 ? restMs / g.npcRundeMs : Infinity;
    }
    return Infinity;
  }

  // Die Entscheidung (rein, fuer den Selbsttest): '' = weiterfahren, 'sprit' oder 'verschleiss'.
  function npcBoxGrund(car, rest) {
    const g = car && car.ghost;
    if (!g || g.npcTank === undefined || !npcVerbrauchGilt(car)) return '';
    if (rest === undefined) rest = npcRestRunden(car);
    if (!(rest > NPC_VB.zielRest)) return '';
    if (npcSpritAn()) {
      const f = g.npcRundeTank;
      if (f > 0) {
        const reicht = g.npcTank / f;                       // Runden, die der Tank noch hergibt
        if (reicht < rest + NPC_VB.ziel && reicht < 1 + NPC_VB.reserve) return 'sprit';
      } else if (g.npcTank < NPC_VB.notTank) return 'sprit';
    }
    if (npcReifenAn()) {
      const w = Math.max(0, g.npcRundeReifen || 0);
      const haelt = g.npcReifen + w * rest < 0.95;          // reicht bis ins Ziel: kein Stopp
      if (!haelt && (g.npcReifen >= NPC_VB.reifenMax || g.npcReifen + w > NPC_VB.reifenNaechste)) return 'verschleiss';
    }
    return '';
  }

  // Rundenschluss (ghostTick, g.laps++): Verbrauch der Runde messen. Die erste Runde nach einem Stopp oder nach dem
  // Start zaehlt nicht (sie ist angebrochen oder enthaelt die Standzeit), sie setzt nur die Basis.
  function npcVerbrauchRunde(car, now) {
    const g = car && car.ghost;
    if (!g || g.npcTank === undefined) return;
    if (g.npcMessGueltig && g.npcMessAb > 0) {
      const t = Math.max(0, g.npcMessTank - g.npcTank), r = Math.max(0, g.npcReifen - g.npcMessReifen), ms = now - g.npcMessAb;
      g.npcRundeTank = g.npcRundeTank > 0 ? (g.npcRundeTank + t) / 2 : t;
      g.npcRundeReifen = g.npcRundeReifen > 0 ? (g.npcRundeReifen + r) / 2 : r;
      if (ms > 0) g.npcRundeMs = g.npcRundeMs > 0 ? (g.npcRundeMs + ms) / 2 : ms;
    }
    g.npcMessTank = g.npcTank; g.npcMessReifen = g.npcReifen; g.npcMessAb = now; g.npcMessGueltig = true;
  }

  // Beim Verlassen der Box (pitTick, Phase 'raus'): voller Tank, neue Reifen.
  function npcBoxDienst(car) {
    const g = car && car.ghost;
    if (!g) return;
    if (g.npcTank === undefined) npcVerbrauchInit(g);
    const war = { tank: g.npcTank, reifen: g.npcReifen };
    g.npcStopps = (g.npcStopps || 0) + 1;
    if (!npcVerbrauchGilt(car)) return war;
    g.npcTank = 100; g.npcReifen = 0; g.npcCut = 1; g.npcWartet = 0;
    g.npcMessGueltig = false;
    if (war.tank < 99 || war.reifen > 0.01) {
      log(garageLabel(car) + ': getankt (' + Math.round(war.tank) + ' auf 100 %), neue Reifen (' + Math.round(war.reifen * 100)
          + ' % abgefahren).', 'info');
    }
    return war;
  }

  // Kurz fuer die Rennuebersicht: Tank und Reifenrest in Prozent, oder '' wenn der Verbrauch nicht gilt.
  function npcVerbrauchKurz(car) {
    const g = car && car.ghost;
    if (!g || g.npcTank === undefined || !npcVerbrauchAktiv(car)) return '';
    const teile = [];
    if (npcSpritAn()) teile.push(t('Tank') + ' ' + Math.round(g.npcTank) + ' %');
    if (npcReifenAn()) teile.push(t('Reifen') + ' ' + Math.round((1 - g.npcReifen) * 100) + ' %');
    return teile.join(' · ');
  }
