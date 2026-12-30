  // ============================ NPC-VERBRAUCH, BOXENSTRATEGIEN & STANDZEIT (v1.8.105 / v2.0.43) ============================
  //
  // BESTELLT (v1.8.105): "Real NPCs: Move the pitstop settings into their own NPC pitstop section. Default should be that NPC fuel and
  // tyres is depleted at approximately the speed of player cars' fuel, so that the cars go for a pit stop in time or slow
  // down when the box is blocked and they are out of fuel."
  // BESTELLT (v2.0.43): "Baue auch verschiedene NPC Boxenstrategien ein mit Reifenmischung usw. Wie voll die NPCs tanken,
  // soll sich auch auf die Standzeit auswirken."
  //
  // Jeder NPC traegt einen Tank, Reifenverschleiss, eine Reifenmischung (weich / mittel / hart / regen aus TYRE_MIX)
  // und eine Boxenstrategie (ausgewogen / aggressiv / ausdauer / spritsparer):
  //   - Sprit: |Antrieb| x dt x fuelDrainPerSec x Verbrauchsfaktor x Strategie-Faktor (wie fuelTankTick()).
  //   - Reifen: tyreWearRate x Mischung (npcMischungVerschleiss) x tyreEffect x Arbeit x NPC_VB.waerme x dt x Faktor.
  //   - Strategien (bei #npc-strategie = 'gemischt' ueber das Feld verteilt; Platz 0 bleibt 'ausgewogen'/Mittel fuer
  //     bitgleiche Einzelauto-Basis):
  //       ausgewogen  : Mittel -> Mittel/Weich, mittlere Stints, tankt Restbedarf + 14 % Reserve
  //       aggressiv   : Weich -> Weich/Mittel (Undercut), kuerzere Stints, leichterer Tank
  //       ausdauer    : Hart -> Hart/Mittel (Overcut / 1-Stopp), lange Stints, vollerer Tank
  //       spritsparer : Mittel -> Hart, spart ~10 % Sprit, praezises Nachtanken (+8 % Reserve) -> kurze Endstopps
  //   - Standzeit (npcBoxDauerMs): Reifenwechsel (PIT_TYRE_CHANGE_S, skaliert mit ghostCfg.pitSek / 5) und Tanken (nachfuellPct /
  //     PIT_FUEL_PER_SEC) laufen GLEICHZEITIG wie beim Spieler, die laengere Arbeit zaehlt. BESTELLT (29.12.2026): "Vorschläge: nicht 1.1, aber
  //     alle anderen unter 1.", darin 1.2 "Gleiche Zeitregel für alle. Beim Spieler laufen Tanken und Reifenwechsel gleichzeitig, bei echten
  //     NPCs nacheinander. Dadurch steht ein NPC bei gleicher Arbeit länger." Die Tankmenge verlaengert den Stopp damit noch, wenn keine Reifen
  //     gewechselt werden (+20 % ~ 0,9 s, +60 % ~ 2,7 s), mit neuen Reifen erst ab rund 88 %.
  //   - 2.3 "Boxenstopps menschlicher": der Radwechsel streut wie beim Spieler, und selten klemmt eine Radmutter (npcReifenwechsel).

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

  // Vier Rennstrategien fuer echte NPCs.
  // Slot 0 in 'gemischt' ist immer 'ausgewogen' (Start auf 'mittel', 1.0x Verschleiss), damit
  // Einzelauto-Messungen und bestehende Paritaetstests exakt ihre Grundlinie behalten.
  // v2.0.58: KEINE Strategie darf tempoFaktor > 1.000 tragen! Echte 1:50-Reifen haben ein festes
  // physikalisches Kurvenlimit (1,00); jeder Aufschlag darueber schiesst MAX- und schnelle NPCs
  // aus normalen Kurven. Aggressiv gewinnt ueber weiche Reifen (1,00 statt 0,96/0,90).
  const NPC_STRATEGIEN = {
    ausgewogen:  { name: 'Ausgewogen',  mischungen: ['mittel', 'mittel', 'weich'], reifenMax: 0.70, reserve: 0.35,
                   tankReserve: 1.14, tankBasis: 85, maxStintTank: 88, minStintTank: 60, verbrauchsFaktor: 1.00, tempoFaktor: 1.000 },
    aggressiv:   { name: 'Aggressiv',   mischungen: ['weich', 'weich', 'mittel'],  reifenMax: 0.62, reserve: 0.45,
                   tankReserve: 1.10, tankBasis: 62, maxStintTank: 70, minStintTank: 48, verbrauchsFaktor: 1.04, tempoFaktor: 1.000 },
    ausdauer:    { name: 'Ausdauer',    mischungen: ['hart', 'hart', 'mittel'],    reifenMax: 0.78, reserve: 0.25,
                   tankReserve: 1.18, tankBasis: 100, maxStintTank: 100, minStintTank: 85, verbrauchsFaktor: 0.97, tempoFaktor: 0.990 },
    spritsparer: { name: 'Spritsparer', mischungen: ['mittel', 'hart', 'mittel'],  reifenMax: 0.75, reserve: 0.22,
                   tankReserve: 1.08, tankBasis: 74, maxStintTank: 80, minStintTank: 52, verbrauchsFaktor: 0.90, tempoFaktor: 0.985 },
  };
  const NPC_STRATEGIE_FOLGE = ['ausgewogen', 'aggressiv', 'ausdauer', 'spritsparer'];

  function npcVerbrauchFaktor() {
    const el = typeof document !== 'undefined' ? document.getElementById('npc-verbrauch') : null;
    const v = el ? NPC_VERBRAUCH_STUFEN[el.value] : undefined;
    return v === undefined ? 1 : v;
  }
  function npcStrategieModus() {
    const el = typeof document !== 'undefined' ? document.getElementById('npc-strategie') : null;
    const v = el ? el.value : 'gemischt';
    return (v === 'aus' || v === 'gemischt' || NPC_STRATEGIEN[v]) ? v : 'gemischt';
  }
  function npcStrategieAktiv() { return npcStrategieModus() !== 'aus'; }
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

  function npcMischungErlaubt(m) {
    if (m === 'regen') return 'regen';
    if (typeof mischungErlaubt === 'function') return mischungErlaubt(m || 'mittel');
    return (m === 'weich' || m === 'mittel' || m === 'hart') ? m : 'mittel';
  }
  function npcSlotIndex(car) {
    if (!car || typeof garage === 'undefined') return 0;
    let idx = 0;
    for (const c of garage) {
      if (c === car) return idx;
      if (c && c.role === 'ghost') idx++;
    }
    return idx;
  }
  function npcStrategieKeyFuer(car, slotIdx) {
    const modus = npcStrategieModus();
    if (modus === 'aus') return 'ausgewogen';
    if (NPC_STRATEGIEN[modus]) return modus;
    // Im freien Fahren (ohne Rennstart / ohne explizite Slot-Zuweisung) bleibt 'gemischt' neutral ('ausgewogen'/Mittel),
    // damit freie Testfahrten und Wetter-Proben bitgleich auf 1,00 Grundlinie bleiben; beim Rennstart verteilt
    // npcVerbrauchRennstart() alle vier Strategien ueber das Feld.
    const imRennen = raceState === 'racing' || raceState === 'finishing';
    if (!imRennen && slotIdx === undefined) return 'ausgewogen';
    const i = slotIdx !== undefined ? slotIdx : npcSlotIndex(car);
    return NPC_STRATEGIE_FOLGE[((i % NPC_STRATEGIE_FOLGE.length) + NPC_STRATEGIE_FOLGE.length) % NPC_STRATEGIE_FOLGE.length];
  }
  function npcStrategieVon(car) {
    const g = car && car.ghost;
    const key = (g && g.npcStrategie && NPC_STRATEGIEN[g.npcStrategie]) ? g.npcStrategie : 'ausgewogen';
    return NPC_STRATEGIEN[key];
  }
  function npcStrategieZuweisen(car, slotIdx) {
    const g = car && car.ghost;
    if (!g) return null;
    const key = npcStrategieKeyFuer(car, slotIdx);
    const strat = NPC_STRATEGIEN[key] || NPC_STRATEGIEN.ausgewogen;
    g.npcStrategie = key;
    const regenJetzt = typeof reifenPassend === 'function' && reifenPassend() === 'regen';
    g.npcMischung = regenJetzt ? 'regen' : npcMischungErlaubt(strat.mischungen[0]);
    if (typeof ghostOberflaecheSetzen === 'function' && car.ghost && car.ghost.engine) {
      ghostOberflaecheSetzen(car);
    }
    return key;
  }
  function npcMischungVon(car) {
    const g = car && car.ghost;
    if (!g) return 'mittel';
    const gef = typeof reifenGefahren === 'function' ? reifenGefahren(car) : (g.reifen || 'trocken');
    if (gef === 'regen') return 'regen';
    if (!npcStrategieAktiv() || !g.npcMischung || g.npcMischung === 'regen') return 'mittel';
    return npcMischungErlaubt(g.npcMischung);
  }
  function npcMischungVerschleiss(car) {
    const g = car && car.ghost;
    if (!npcStrategieAktiv() || !g || !g.npcMischung) return (physEngine.config.tyreWearMix || 1);
    const mix = npcMischungVon(car);
    if (typeof TYRE_MIX !== 'undefined' && TYRE_MIX[mix]) {
      // Wenn der NPC auf der Standardmischung 'mittel' faehrt und der Spieler selbst eine andere Mischung gewaehlt hat,
      // bleibt die NPC-Mischung eigenstaendig (1.0 fuer mittel, 1.6 fuer weich, 0.55 fuer hart, 0.85 fuer regen).
      return TYRE_MIX[mix].verschleiss;
    }
    return 1;
  }
  // v2.0.58: Echte 1:50-NPC-Reifen duerfen das kalibrierte physikalische Limit (dry <= 1.00) NIEMALS ueberschreiten!
  // Bis v2.0.57 nahm 'weich' TYRE_MIX.weich.griff = 1.20 -> +9,54 % Kurventempo + 1,5 % tempoFaktor = +11,2 % ueber
  // dem Kurvenlimit und gripScale = 1,20 (zu spaetes Bremsen). Jetzt liegt 'weich' exakt auf 1,00 (kalibrierte v1.9.91-
  // Grenze), 'mittel' im Strategie-Rennen auf 0,96 (-2 % Tempo, laengere Haltbarkeit), 'hart' auf 0,90 (-5 % Tempo,
  // sehr lange Haltbarkeit). Ohne Strategie / im freien Fahren bleibt 'mittel' exakt 1,00 (bitgleich zu v1.9.91).
  const NPC_REIFEN_GRIFF = {
    weich:  { dry: 1.00, rain: 0.45 },
    mittel: { dry: 0.96, rain: 0.45 },
    hart:   { dry: 0.90, rain: 0.45 },
    regen:  { dry: 0.88, rain: 0.80 },
  };
  function npcReifenGriffZeile(car) {
    const gef = typeof reifenGefahren === 'function' ? reifenGefahren(car) : 'trocken';
    if (gef === 'regen') return NPC_REIFEN_GRIFF.regen;
    const mix = npcMischungVon(car);
    if (mix === 'weich') return NPC_REIFEN_GRIFF.weich;
    if (mix === 'hart') return NPC_REIFEN_GRIFF.hart;
    const g = car && car.ghost;
    const imRennen = raceState === 'racing' || raceState === 'finishing';
    if (imRennen && npcStrategieAktiv() && g && g.npcMischung === 'mittel') {
      return NPC_REIFEN_GRIFF.mittel;
    }
    return { dry: 1.00, rain: 0.45 };
  }

  function npcTankStart() {
    let t = 100;
    try { t = (typeof setupStartTankL === 'function' ? setupStartTankL() : raceFuelStartL) / FUEL_TANK_LITERS * 100; } catch (e) { t = 100; }
    return Math.max(5, Math.min(100, t || 100));
  }
  function npcVerbrauchInit(g, tank, car, slotIdx) {
    if (!g) return;
    g.npcTank = tank === undefined ? npcTankStart() : tank;
    g.npcReifen = 0;
    g.npcCut = 1;
    g.npcStopps = 0;
    g.npcRundeTank = 0; g.npcRundeReifen = 0; g.npcRundeMs = 0;
    g.npcMessTank = g.npcTank; g.npcMessReifen = 0; g.npcMessAb = 0; g.npcMessGueltig = false;
    g.npcWartet = 0;
    if (car) {
      npcStrategieZuweisen(car, slotIdx);
    } else {
      const stratKey = npcStrategieModus() === 'aus' ? 'ausgewogen'
        : (NPC_STRATEGIEN[npcStrategieModus()] ? npcStrategieModus() : 'ausgewogen');
      g.npcStrategie = stratKey;
      const regenJetzt = typeof reifenPassend === 'function' && reifenPassend() === 'regen';
      g.npcMischung = regenJetzt ? 'regen' : npcMischungErlaubt(NPC_STRATEGIEN[stratKey].mischungen[0]);
    }
  }
  // startGhost() legt jedes Mal einen frischen Ghost an. Mitten im Rennen (Neustart nach einem Abflug, erneutes
  // Losfahren) bleiben Tank, Reifen, Mischung, Strategie und Stoppzahl des alten - sonst waere ein Neustart ein Gratis-Stopp.
  function npcVerbrauchUebernehmen(alt, neu) {
    if (!alt || !neu || alt === neu || alt.npcTank === undefined) return;
    if (raceState !== 'racing' && raceState !== 'finishing') return;
    for (const k of ['npcTank', 'npcReifen', 'npcStopps', 'npcRundeTank', 'npcRundeReifen', 'npcRundeMs', 'npcStrategie', 'npcMischung']) {
      if (alt[k] !== undefined) neu[k] = alt[k];
    }
    neu.npcMessGueltig = false;
  }
  // Beim Rennstart (70-race.js, neben dem Ruecksetzen der Rundenlisten): alle NPCs voll, auf frischer Strategie-Mischung.
  function npcVerbrauchRennstart() {
    if (typeof garage === 'undefined') return;
    let slot = 0;
    for (const c of garage) {
      if (c && c.ghost) {
        const sIdx = c.role === 'ghost' ? slot++ : 0;
        npcVerbrauchInit(c.ghost, undefined, c, sIdx);
      }
    }
  }

  // Ein Takt Verbrauch, NACH e.update(): `antrieb` ist das Byte, das hinausgeht.
  function npcVerbrauchTakt(car, antrieb, dt) {
    const g = car && car.ghost;
    if (!g) return;
    if (g.npcTank === undefined) npcVerbrauchInit(g, undefined, car);
    if (!npcVerbrauchGilt(car) || !(dt > 0)) return;
    if (g.pit && g.pit.phase === 'stand') return;          // in der Box laeuft der Motor nicht
    const f = npcVerbrauchFaktor();
    const strat = npcStrategieAktiv() ? npcStrategieVon(car) : NPC_STRATEGIEN.ausgewogen;
    if (npcSpritAn()) {
      const vorher = g.npcTank;
      g.npcTank = Math.max(0, g.npcTank - Math.abs(antrieb || 0) * dt * fuelDrainPerSec * f
        * (strat.verbrauchsFaktor || 1)
        * (typeof vfSpritFaktor === 'function' ? vfSpritFaktor() : 1));
      if (vorher > 0 && g.npcTank <= 0) log(garageLabel(car) + ': Tank leer, fährt langsam bis zur Box.', 'warn');
    }
    if (npcReifenAn() && g.engine && g.engine.state) {
      const st = g.engine.state, top = (g.engine.config && g.engine.config.topSpeedKmh) || 1, c = physEngine.config;
      const arbeit = Math.min(1, (Math.abs(st.latUse || 0) + Math.abs(st.longUse || 0)) * (Math.abs(st.speedKmh || 0) / top));
      const mixWear = npcMischungVerschleiss(car);
      g.npcReifen = Math.min(1, g.npcReifen + c.tyreWearRate * mixWear * c.tyreEffect * arbeit * NPC_VB.waerme * dt * f);
    }
  }

  // Das Zieltempo: leerer Tank (Rampe bis zur Leseschwelle), Strategie-Grundtempo und abgefahrene Reifen in Kurven.
  function npcVerbrauchTempo(car, target, kurve, dt) {
    const g = car && car.ghost;
    if (!g || g.npcTank === undefined || !npcVerbrauchGilt(car)) { if (g) g.npcCut = 1; return target; }
    const ziel = (npcSpritAn() && g.npcTank <= 0) ? 0 : 1;
    if (ziel > (g.npcCut === undefined ? 1 : g.npcCut)) g.npcCut = 1;                // Tanken wirkt sofort
    else g.npcCut += (ziel - g.npcCut) * (1 - Math.exp(-Math.max(0, dt || 0) / FUEL_CUT_TAU));
    if (g.npcCut < 0.999) target = Math.min(target, GHOST_READ_MIN + (1 - GHOST_READ_MIN) * g.npcCut);
    if (npcStrategieAktiv()) {
      const strat = npcStrategieVon(car);
      if (strat.tempoFaktor && strat.tempoFaktor !== 1) target *= strat.tempoFaktor;
    }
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
    const strat = npcStrategieAktiv() ? npcStrategieVon(car) : NPC_STRATEGIEN.ausgewogen;
    const reserve = strat.reserve !== undefined ? strat.reserve : NPC_VB.reserve;
    const reifenMax = strat.reifenMax !== undefined ? strat.reifenMax : NPC_VB.reifenMax;
    if (npcSpritAn()) {
      const f = g.npcRundeTank;
      if (f > 0) {
        const reicht = g.npcTank / f;                       // Runden, die der Tank noch hergibt
        if (reicht < rest + NPC_VB.ziel && reicht < 1 + reserve) return 'sprit';
      } else if (g.npcTank < NPC_VB.notTank) return 'sprit';
    }
    if (npcReifenAn()) {
      const w = Math.max(0, g.npcRundeReifen || 0);
      const haelt = g.npcReifen + w * rest < 0.95;          // reicht bis ins Ziel: kein Stopp
      if (!haelt && (g.npcReifen >= reifenMax || g.npcReifen + w > NPC_VB.reifenNaechste)) return 'verschleiss';
    }
    return '';
  }

  // Welche Reifenmischung zieht dieser NPC beim naechsten Stopp auf?
  function npcNaechsteMischung(car, rest) {
    const willRegen = typeof reifenPassend === 'function' && reifenPassend() === 'regen';
    if (willRegen) return 'regen';
    if (!npcStrategieAktiv()) return 'mittel';
    const imRennen = raceState === 'racing' || raceState === 'finishing';
    if (!imRennen && npcStrategieModus() === 'gemischt') return 'mittel';
    const g = car && car.ghost;
    const strat = npcStrategieVon(car);
    const r = rest === undefined ? npcRestRunden(car) : rest;
    const stoppNr = (g && g.npcStopps ? g.npcStopps : 0) + 1;
    // Kurzer Schlussstint im Rennen: Weich lohnt sich (falls erlaubt) fuer maximale Schluss-Pace.
    const w = Math.max(0, (g && g.npcRundeReifen) || 0);
    if (Number.isFinite(r) && r > 0 && w > 0) {
      const weichRate = (typeof TYRE_MIX !== 'undefined' && TYRE_MIX.weich) ? TYRE_MIX.weich.verschleiss : 1.6;
      const altRate = Math.max(0.2, npcMischungVerschleiss(car));
      const weichRestVerschleiss = w * (weichRate / altRate) * r;
      if (weichRestVerschleiss < 0.55) return npcMischungErlaubt('weich');
      const mittelRestVerschleiss = w * (1.0 / altRate) * r;
      if (mittelRestVerschleiss > 0.85) return 'hart';
    }
    const folge = strat.mischungen || ['mittel'];
    return npcMischungErlaubt(folge[stoppNr % folge.length]);
  }

  // Wie voll tankt der NPC beim Stopp (in Prozent, 0..100)?
  // Im freien Fahren ohne Rundenbegrenzung: 100 % (kompatibel zu v1.8.105).
  // Im Rennen mit gemessener Verbrauchsrate: nur so viel, wie der verbleibende Stint + Sicherheitsreserve braucht!
  function npcTankZiel(car, rest) {
    const g = car && car.ghost;
    if (!g) return 100;
    const aktuell = Math.max(0, Math.min(100, g.npcTank === undefined ? 100 : g.npcTank));
    if (!npcSpritAn() || !npcVerbrauchGilt(car) || !npcStrategieAktiv()) return 100;
    const strat = npcStrategieVon(car);
    const r = rest === undefined ? npcRestRunden(car) : rest;
    const f = g.npcRundeTank || 0;
    if (!Number.isFinite(r)) {
      // Freies Fahren ohne Rennende: immer voll tanken (erwartet auch der v1.8.105-Test).
      return 100;
    }
    if (!(f > 0)) {
      return Math.max(aktuell, Math.min(100, strat.tankBasis || 100));
    }
    const bedarf = r * f * (strat.tankReserve || 1.14) + Math.min(5, 0.35 * f);
    let ziel;
    if (bedarf <= 100) {
      // Reicht mit einem Stopp bis ins Ziel: punktgenau nachtanken (Splash-and-Dash spart Standzeit!).
      ziel = Math.ceil(bedarf);
    } else {
      // Noch mindestens ein weiterer Stopp noetig: Stint-Fuellung nach Strategie aufteilen.
      const stints = Math.max(2, Math.ceil(bedarf / (strat.maxStintTank || 90)));
      ziel = Math.ceil(Math.max(strat.minStintTank || 55, Math.min(strat.maxStintTank || 100, bedarf / stints)));
    }
    return Math.max(aktuell, Math.min(100, ziel));
  }

  // Wie lange die Crew dieses Mal fuer die vier Raeder braucht (Sekunden bei Reglerstand 5): gestreut wie beim Spieler (pitTyreTarget), und
  // selten klemmt eine Radmutter, so oft und so lange wie bei den virtuellen Gegnern (vfNpcBoxDienst, 60d-virtuell.js).
  const NPC_KLEMMT_P = 0.07;
  function npcReifenwechsel() {
    const klemmt = Math.random() < NPC_KLEMMT_P;
    return { s: Math.max(1.5, gaussian(PIT_TYRE_CHANGE_S, PIT_TYRE_CHANGE_SD)) * (klemmt ? 1.25 + 0.45 * Math.random() : 1), klemmt };
  }
  // Standzeit in Millisekunden: Raeder und Tanken laufen gleichzeitig wie beim Spieler, die laengere Arbeit zaehlt. Der Regler "Boxenstopp-Laenge"
  // macht die Crew schneller oder langsamer (5 s = wie die des Spielers), die Pumpe laeuft immer gleich schnell.
  function npcBoxDauerMs(car, plan) {
    const basisRegler = Math.max(1, ghostCfg.pitSek || 5);
    if (!plan || !npcStrategieAktiv() || !npcVerbrauchAktiv(car)) {
      return Math.round(basisRegler * 1000);
    }
    const handSek = plan.reifenWechsel ? (plan.reifenS > 0 ? plan.reifenS : PIT_TYRE_CHANGE_S * basisRegler / 5) : 1.2;
    return Math.round(Math.max(handSek, Math.max(0, plan.nachfuellPct || 0) / PIT_FUEL_PER_SEC) * 1000);
  }

  // Vollstaendiger Boxenstopp-Plan eines NPCs (berechnet beim Ansetzen des Stopps).
  function npcBoxPlan(car, grund, rest) {
    const g = car && car.ghost;
    const r = rest === undefined ? npcRestRunden(car) : rest;
    const tankVor = (g && g.npcTank !== undefined) ? Math.max(0, Math.min(100, g.npcTank)) : 100;
    const zielMischung = npcNaechsteMischung(car, r);
    const aktMischung = npcMischungVon(car);
    const wetterWechsel = (zielMischung === 'regen') !== ((g && g.reifen) === 'regen');
    const reifenWechsel = wetterWechsel || grund === 'reifen' || grund === 'verschleiss' || grund === 'plan'
      || zielMischung !== aktMischung || !g || (g.npcReifen || 0) >= 0.25 || !Number.isFinite(r) || r > 3;
    const tankZiel = npcTankZiel(car, r);
    const nachfuellPct = (npcSpritAn() && npcVerbrauchGilt(car)) ? Math.max(0, tankZiel - tankVor) : 0;
    const strat = npcStrategieVon(car);
    const plan = {
      grund: grund || 'plan',
      strategie: (g && g.npcStrategie) || 'ausgewogen',
      strategieName: strat.name,
      zielMischung,
      reifenWechsel,
      tankVor,
      tankZiel,
      nachfuellPct,
      reifenS: 0,
      klemmt: false,
      dauerMs: 0,
    };
    if (reifenWechsel && npcStrategieAktiv() && npcVerbrauchAktiv(car)) {
      const r4 = npcReifenwechsel();
      plan.reifenS = r4.s * Math.max(1, ghostCfg.pitSek || 5) / 5; plan.klemmt = r4.klemmt;
    }
    plan.dauerMs = npcBoxDauerMs(car, plan);
    return plan;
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

  // Beim Verlassen der Box (pitTick, Phase 'raus'): geplante Tankmenge und neue Reifenmischung uebernehmen.
  function npcBoxDienst(car, planArg) {
    const g = car && car.ghost;
    if (!g) return;
    if (g.npcTank === undefined) npcVerbrauchInit(g, undefined, car);
    const plan = planArg || (g.pit && g.pit.plan) || null;
    const war = { tank: g.npcTank, reifen: g.npcReifen, mischung: g.npcMischung };
    g.npcStopps = (g.npcStopps || 0) + 1;
    if (plan && plan.zielMischung) {
      g.npcMischung = plan.zielMischung;
    }
    if (!npcVerbrauchGilt(car)) return war;
    const zielTank = (plan && typeof plan.tankZiel === 'number') ? Math.max(g.npcTank, Math.min(100, plan.tankZiel)) : 100;
    const wechseltReifen = !plan || plan.reifenWechsel !== false;
    g.npcTank = zielTank;
    if (wechseltReifen) g.npcReifen = 0;
    g.npcCut = 1; g.npcWartet = 0;
    g.npcMessGueltig = false;
    if (war.tank < zielTank - 0.5 || (wechseltReifen && war.reifen > 0.01) || (plan && plan.zielMischung !== war.mischung)) {
      const mName = typeof mischungName === 'function' ? mischungName(npcMischungVon(car)) : npcMischungVon(car);
      const sName = npcStrategieAktiv() ? ' (' + npcStrategieVon(car).name + ')' : '';
      log(garageLabel(car) + sName + ': getankt (' + Math.round(war.tank) + ' auf ' + Math.round(zielTank) + ' %)'
          + (wechseltReifen ? ', neue Reifen ' + mName + ' (' + Math.round(war.reifen * 100) + ' % abgefahren).' : ', ohne Reifenwechsel.'), 'info');
    }
    return war;
  }

  // Kurz fuer die Rennuebersicht: Tank und Reifenrest (inkl. Mischung) in genau zwei mit ' · ' getrennten Teilen.
  function npcVerbrauchKurz(car) {
    const g = car && car.ghost;
    if (!g || g.npcTank === undefined || !npcVerbrauchAktiv(car)) return '';
    const teile = [];
    if (npcSpritAn()) teile.push(t('Tank') + ' ' + Math.round(g.npcTank) + ' %');
    if (npcReifenAn()) {
      const mix = npcMischungVon(car);
      const raw = npcStrategieAktiv() && typeof mischungName === 'function' ? mischungName(mix) : '';
      const mKurz = raw ? (' ' + raw.charAt(0).toUpperCase() + raw.slice(1)) : '';
      teile.push(t('Reifen') + mKurz + ' ' + Math.round((1 - g.npcReifen) * 100) + ' %');
    }
    return teile.join(' · ');
  }
