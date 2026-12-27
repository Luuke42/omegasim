  // =========================================================================
  // EVOLUTIONARY LEARNING (v2.0.59, Entwicklertools -> #tab-evo)
  // =========================================================================
  // BESTELLT (27.12.2026): "Und baue in entwickleroptionen ein feature
  // 'Evolutionary Learning' und baue ein Programm, dass die bestmoeglichen
  // Rundenzeiten mit einem Auto auf einer Strecke und einem Fahrgefuehl faehrt.
  // Der Mensch stellt es dabei zurueck. Es soll Spieler an das maschinelle
  // lernen heranfuehren."
  //
  // Bauprinzip:
  //  - Kompaktes, lesbares Kachel-Genom (Zieltempo v[i], Brems-Vorwegnahme b[i],
  //    Querlage q[i] je Kachel + globale Stil-Gene brakeGain, lineGain) statt
  //    eines Black-Box-Netzes: so konvergiert es in 10-25 echten Runden auf
  //    einer physischen Bahn und der Spieler sieht auf der Strecken-Heatmap
  //    sofort, WAS die KI an welcher Kurve gelernt hat.
  //  - (1 + lambda) / (mu + lambda) Evolutionsstrategie mit Elitismus,
  //    optionalem Top-2-Crossover, Rechenbergs 1/5-Erfolgsregel fuer sigma und
  //    gezielter Crash-Kreditvergabe (Credit Assignment auf Kachel k und k-1).
  //  - Bindet das gewaehlte Fahrgefuehl (PRESETS) direkt an die CarreraPhysicsEngine
  //    und speichert Lernstaende je Kombination (Auto + Strecke + Fahrgefuehl).
  //  - Funktioniert sowohl mit einem echten BLE-Auto (Mensch stellt nach Abflug
  //    zurueck -> Ruttelerkennung oder Knopf/Leertaste -> naechster Kandidat)
  //    als auch im eingebauten Trockenlauf (Physik-Simulation zum schnellen
  //    Ausprobieren ohne Hardware).

  const EVO_STORE = 'omegasim-evo-learn-v1';
  const EVO_V_MIN = 0.36;
  const EVO_V_MAX = 1.00;
  const EVO_OFFTRACK_MS = 850;       // anhaltendes 0x00 -> Abflug erkannt
  const EVO_STALL_MS = 2400;         // kein Kachelwechsel trotz Gas -> haengt/Abflug
  const EVO_GRACE_MS = 3200;         // Anfahr-Gnadenfrist nach Start / Zurueckstellen
  const EVO_RAMP_MS = 1600;          // sanfte Anfahrrampe nach Zurueckstellen
  const EVO_RESUME_WAIT_MS = 1500;   // kurzer Countdown nach automatischer Ruettelerkennung
  const EVO_SIM_CAR_ID = '__sim__';

  const evo = {
    aktiv: false,
    pausiert: false,
    modus: 'train',            // 'train' | 'best'
    sim: true,
    car: null,
    carId: EVO_SIM_CAR_ID,
    carLabel: 'Trockenlauf (Simulation)',
    presetKey: 'propacejka',
    tiles: [],
    trackCode: '',
    // ML-Konfiguration
    lambda: 4,
    sigma: 0.10,
    adaptSigma: true,
    creditAssign: true,
    useCrossover: true,
    autoShake: true,
    simSpeed: 5,
    // Evolutionszustand
    gen: 0,
    candIdx: 0,
    pop: [],                   // [{ genome, origin, mutatedTiles }]
    genResults: [],            // Ergebnisse der laufenden Generation
    best: null,                // { genome, lapMs, fitness, gen, cand }
    parent: null,              // Basis-Genom fuer naechste Generation
    crashHeat: [],             // Abflugzaehler je Kachel
    history: [],               // [{ gen, cand, lapMs, fitness, crashTile, progress, status, sigma, origin }]
    cleanLaps: 0,
    crashes: 0,
    // Laufender Versuch (Echt-Auto oder Simulation)
    phase: 'idle',             // 'idle' | 'outlap' | 'timed' | 'waiting_human' | 'countdown' | 'paused'
    engine: null,
    physCfgScale: 1,
    tileIndex: 0,
    tilePhase: 0,
    tilesPassed: 0,
    lapStartMs: 0,
    lastTickMs: 0,
    graceUntil: 0,
    rampStartMs: 0,
    countdownUntil: 0,
    offSince: 0,
    lastTileChangeMs: 0,
    lastTileCount: null,
    lastSperre: false,
    sperreGesehen: false,
    lastStartCrossMs: 0,
    iTerm: 0,
    lastThrottle: 0,
    lastBrake: 0,
    querIst: 0,
    // Ruettelerkennung fuers Zurueckstellen (eigener Zustand, unabhaengig von car.parked)
    shakeBase: null,
    shakeQuiet: [],
    shakeArmedAt: 0,
    // Simulations-Zustand
    simS: 0,
    simTimer: null,
    simGripMul: 1,
    simDragMul: 1,
    simBrakeMul: 1,
    simSpeedMul: 1,
    simCrashCooldown: 0,
    uiLastPaint: 0,
  };

  function evoClamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function evoGauss() {
    // Box-Muller / dreifache Dreiecksnaeherung: kompakt, deterministisch-freundlich, keine Infinity
    return (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
  }

  function evoAktiveTiles() {
    const sel = $('evo-track-sample');
    const val = sel ? sel.value : 'current';
    if (val && val !== 'current' && typeof codeToTrack === 'function') {
      const tr = codeToTrack(val);
      if (tr && tr.tiles && tr.tiles.length >= 3) return { tiles: tr.tiles, code: val };
    }
    if (typeof currentTrackTiles !== 'undefined' && currentTrackTiles && currentTrackTiles.length >= 3) {
      const code = typeof trackToCode === 'function' ? trackToCode(currentTrackTiles) : ('T' + currentTrackTiles.length);
      return { tiles: currentTrackTiles, code };
    }
    if (typeof codeToTrack === 'function') {
      const def = 'SRG2R2GHLG2R2G';
      const tr = codeToTrack(def);
      if (tr && tr.tiles && tr.tiles.length >= 3) return { tiles: tr.tiles, code: def };
    }
    return {
      tiles: [
        { type: TILE_TYPE.START }, { type: TILE_TYPE.STRAIGHT }, { type: TILE_TYPE.CURVE_RIGHT },
        { type: TILE_TYPE.CURVE_RIGHT }, { type: TILE_TYPE.STRAIGHT }, { type: TILE_TYPE.HAIRPIN },
        { type: TILE_TYPE.STRAIGHT }, { type: TILE_TYPE.CURVE_RIGHT },
      ],
      code: 'DEFAULT8',
    };
  }

  function evoPresetProfil(presetKey) {
    const p = (typeof PRESETS !== 'undefined' && PRESETS && PRESETS[presetKey]) ? PRESETS[presetKey] : null;
    const v = p ? p.v : {};
    const grip = Number(v['setting-grip'] !== undefined ? v['setting-grip'] : 1.0);
    const brake = Number(v['setting-brakepower'] !== undefined ? v['setting-brakepower'] : 1.4);
    const top = Number(v['setting-topspeed'] !== undefined ? v['setting-topspeed'] : 1.2);
    const mode = v['phys-mode'] || 'physik';
    const pacejka = mode === 'pacejka' || mode === 'librecorsa';
    return {
      label: p ? p.label : 'Aktuelle Optionen',
      v,
      grip,
      brake,
      top,
      mode,
      pacejka,
    };
  }

  function evoEngineBauen(presetKey) {
    const e = new CarreraPhysicsEngine();
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.config) {
      Object.assign(e.config, physEngine.config);
      e.config.gears = physEngine.config.gears;
    }
    const prof = evoPresetProfil(presetKey);
    const v = prof.v || {};
    if (v['setting-grip'] !== undefined) e.config.gripScale = Number(v['setting-grip']);
    if (v['setting-brakepower'] !== undefined) {
      e.config.brakeDecelBase = 1.6 * Number(v['setting-brakepower']);
    }
    if (v['setting-steer-calib'] !== undefined) e.config.steerCalib = Number(v['setting-steer-calib']);
    if (v['phys-steerresp'] !== undefined) e.config.steerResponse = Number(v['phys-steerresp']);
    if (v['phys-accel'] !== undefined) e.config.accelFactor = Number(v['phys-accel']);
    if (v['setting-coast-drag'] !== undefined) e.config.coastDrag = Number(v['setting-coast-drag']);
    e.config.pacejka = prof.pacejka;
    e.config.autoShift = true;
    e.config.tyreWearRate = 0;
    e.config.fuelDrainRate = 0;
    e.config.brakeFadeRate = 0;
    e.config.speedLimitFactor = 1;
    e.state.tyreTemp = 75;
    e.state.tyreWear = 0;
    e.state.speedKmh = 0;
    e.state.virtualSpeed = 0;
    return { engine: e, prof };
  }

  function evoTileTight(tile) {
    if (!tile) return 0;
    return typeof tileTightness === 'function' ? tileTightness(tile.type) : 0;
  }

  function evoTileTurn(tile) {
    if (!tile) return 0;
    return typeof ghostTurnOf === 'function' ? ghostTurnOf(tile.type) : 0;
  }

  function evoTileName(tile) {
    if (!tile) return '?';
    if (typeof TILE_LABEL !== 'undefined' && TILE_LABEL[tile.type]) return TILE_LABEL[tile.type];
    return 'Teil ' + tile.type;
  }

  // ---- Genom: Erstellen, Klonen, Mutieren, Crossover, Fitness ----
  function evoBasisGenom(tiles) {
    const n = tiles.length;
    const v = [], b = [], q = [];
    for (let i = 0; i < n; i++) {
      const tight = evoTileTight(tiles[i]);
      const nextTight = evoTileTight(tiles[(i + 1) % n]);
      const turn = evoTileTurn(tiles[i]);
      const nextTurn = evoTileTurn(tiles[(i + 1) % n]);
      // Sicherer Startpunkt (Generation 0): kommt auf echten Bahnen i.d.R. ohne Abflug herum
      const vBase = tight >= 2 ? 0.38 : tight >= 1.2 ? 0.46 : tight >= 1 ? 0.50 : tight > 0 ? 0.58 : 0.68;
      const bBase = nextTight >= 2 ? 0.65 : nextTight >= 1 ? 0.35 : nextTight > 0 ? 0.15 : 0.05;
      // Einfache Aussen-Innen-Ideallinie als Startgen: in Kurven nach innen (+turn), vor Kurven leicht aussen (-nextTurn)
      const qBase = turn !== 0 ? turn * 0.55 : (nextTurn !== 0 ? -nextTurn * 0.35 : 0);
      v.push(Number(vBase.toFixed(3)));
      b.push(Number(bBase.toFixed(3)));
      q.push(Number(qBase.toFixed(3)));
    }
    return { v, b, q, brakeGain: 1.0, lineGain: 0.9 };
  }

  function evoCloneGenom(g) {
    return {
      v: g.v.slice(),
      b: g.b.slice(),
      q: g.q.slice(),
      brakeGain: g.brakeGain,
      lineGain: g.lineGain,
    };
  }

  function evoCrossover(gA, gB) {
    const n = gA.v.length;
    const cut = 1 + Math.floor(Math.random() * Math.max(1, n - 1));
    const out = evoCloneGenom(gA);
    for (let i = 0; i < n; i++) {
      // Segment-Crossover + leichte Mittelung an der Schnittstelle
      if (i >= cut) {
        out.v[i] = gB.v[i];
        out.b[i] = gB.b[i];
        out.q[i] = gB.q[i];
      }
    }
    out.brakeGain = Number(((gA.brakeGain + gB.brakeGain) * 0.5).toFixed(3));
    out.lineGain = Number(((gA.lineGain + gB.lineGain) * 0.5).toFixed(3));
    return out;
  }

  function evoMutate(parent, sigma, tiles, crashTiles, creditAssign) {
    const n = parent.v.length;
    const g = evoCloneGenom(parent);
    const mutatedTiles = [];
    const crashSet = new Set(creditAssign && Array.isArray(crashTiles) ? crashTiles : []);

    // Gezielte Kreditvergabe (Credit Assignment): Unfallkachel k und Vorgaenger k-1 bremsen/drosseln!
    if (creditAssign && crashSet.size > 0) {
      for (const k of crashSet) {
        const idx = ((k % n) + n) % n;
        const prev = (idx - 1 + n) % n;
        const drop = Math.max(0.035, sigma * 0.85);
        g.v[idx] = Number(evoClamp(g.v[idx] - drop * (0.7 + Math.random() * 0.6), EVO_V_MIN, EVO_V_MAX).toFixed(3));
        g.v[prev] = Number(evoClamp(g.v[prev] - drop * 0.65, EVO_V_MIN, EVO_V_MAX).toFixed(3));
        g.b[prev] = Number(evoClamp(g.b[prev] + drop * 1.4, 0, 1).toFixed(3));
        mutatedTiles.push(idx, prev);
      }
    }

    // Mutationen auf 2 bis max. ceil(n/3) Kacheln: lokal genug, damit man sieht, was wirkt
    const kCount = Math.max(2, Math.min(n, Math.ceil(n * 0.35)));
    for (let m = 0; m < kCount; m++) {
      const i = Math.floor(Math.random() * n);
      if (crashSet.has(i)) continue;
      // Leicht positiver Druck nach oben (+0.22 * sigma), damit die KI aktiv Bestzeiten sucht
      const dv = (evoGauss() + 0.22) * sigma;
      const db = evoGauss() * sigma * 0.9;
      const dq = evoGauss() * sigma * 1.4;
      g.v[i] = Number(evoClamp(g.v[i] + dv, EVO_V_MIN, EVO_V_MAX).toFixed(3));
      g.b[i] = Number(evoClamp(g.b[i] + db, 0, 1).toFixed(3));
      g.q[i] = Number(evoClamp(g.q[i] + dq, -0.92, 0.92).toFixed(3));
      if (mutatedTiles.indexOf(i) < 0) mutatedTiles.push(i);
    }
    g.brakeGain = Number(evoClamp(g.brakeGain + evoGauss() * sigma * 0.5, 0.6, 1.6).toFixed(3));
    g.lineGain = Number(evoClamp(g.lineGain + evoGauss() * sigma * 0.5, 0.4, 1.3).toFixed(3));
    return { genome: g, mutatedTiles };
  }

  function evoFitness(lapMs, crashed, progress) {
    if (!crashed && lapMs > 500) {
      return Number((1000 / (lapMs / 1000)).toFixed(2));
    }
    const p = evoClamp(progress || 0, 0, 1);
    return Number(Math.max(0.5, p * 25 - 8).toFixed(2));
  }

  function evoStoreKey(carId, trackCode, presetKey) {
    return [carId || EVO_SIM_CAR_ID, trackCode || 'T', presetKey || 'pro'].join('|');
  }

  function evoStoreRead() {
    try {
      const o = JSON.parse(localStorage.getItem(EVO_STORE) || '{}');
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    } catch (e) { return {}; }
  }

  function evoStoreSave() {
    if (!evo.best || !evo.tiles.length) return;
    try {
      const all = evoStoreRead();
      const key = evoStoreKey(evo.carId, evo.trackCode, evo.presetKey);
      all[key] = {
        savedAt: Date.now(),
        carId: evo.carId,
        carLabel: evo.carLabel,
        trackCode: evo.trackCode,
        presetKey: evo.presetKey,
        gen: evo.gen,
        sigma: evo.sigma,
        cleanLaps: evo.cleanLaps,
        crashes: evo.crashes,
        best: evo.best,
        crashHeat: evo.crashHeat,
        history: evo.history.slice(-60),
      };
      localStorage.setItem(EVO_STORE, JSON.stringify(all));
    } catch (e) { /* Speicher voll/privat */ }
  }

  function evoStoreLoad() {
    const all = evoStoreRead();
    const key = evoStoreKey(evo.carId, evo.trackCode, evo.presetKey);
    const saved = all[key];
    if (!saved || !saved.best || !saved.best.genome || !Array.isArray(saved.best.genome.v)
        || saved.best.genome.v.length !== evo.tiles.length) {
      return false;
    }
    evo.gen = saved.gen || 0;
    evo.sigma = evoClamp(saved.sigma || 0.10, 0.02, 0.28);
    evo.cleanLaps = saved.cleanLaps || 0;
    evo.crashes = saved.crashes || 0;
    evo.best = {
      genome: evoCloneGenom(saved.best.genome),
      lapMs: saved.best.lapMs,
      fitness: saved.best.fitness,
      gen: saved.best.gen || 0,
      cand: saved.best.cand || 1,
    };
    evo.parent = evoCloneGenom(saved.best.genome);
    evo.crashHeat = Array.isArray(saved.crashHeat) && saved.crashHeat.length === evo.tiles.length
      ? saved.crashHeat.slice() : new Array(evo.tiles.length).fill(0);
    evo.history = Array.isArray(saved.history) ? saved.history.slice(-60) : [];
    return true;
  }

  // ---- Population einer Generation bauen ----
  function evoBuildGeneration(prevResults) {
    const n = evo.tiles.length;
    if (!evo.parent) evo.parent = evoBasisGenom(evo.tiles);
    const crashTiles = [];
    if (Array.isArray(prevResults)) {
      for (const r of prevResults) {
        if (r.crashed && r.crashTile !== null && r.crashTile !== undefined) crashTiles.push(r.crashTile);
      }
    }
    evo.gen++;
    evo.candIdx = 0;
    evo.genResults = [];
    evo.pop = [];

    // Generation 1 startet mit dem sicheren Basis-Genom (oder geladenem Best-Genom) als Referenz
    if (evo.gen === 1 && !evo.best) {
      evo.pop.push({ genome: evoCloneGenom(evo.parent), origin: 'Basis', mutatedTiles: [] });
    } else if (evo.best) {
      // Elitismus: Referenz-Kind mit kleiner Fein-Exploration rund um den Champion
      const fine = evoMutate(evo.best.genome, evo.sigma * 0.55, evo.tiles, crashTiles, evo.creditAssign);
      evo.pop.push({ genome: fine.genome, origin: 'Fein-Mut.', mutatedTiles: fine.mutatedTiles });
    }

    // Optional Crossover der 2 besten sauberen Kandidaten aus der vorigen Generation
    const cleanPrev = (prevResults || []).filter((r) => !r.crashed).sort((a, b) => b.fitness - a.fitness);
    if (evo.useCrossover && cleanPrev.length >= 2 && evo.pop.length < evo.lambda) {
      const childX = evoCrossover(cleanPrev[0].genome, cleanPrev[1].genome);
      const mutX = evoMutate(childX, evo.sigma * 0.7, evo.tiles, crashTiles, evo.creditAssign);
      evo.pop.push({ genome: mutX.genome, origin: 'Crossover', mutatedTiles: mutX.mutatedTiles });
    }

    while (evo.pop.length < evo.lambda) {
      const base = evo.best ? evo.best.genome : evo.parent;
      const mut = evoMutate(base, evo.sigma, evo.tiles, crashTiles, evo.creditAssign);
      evo.pop.push({ genome: mut.genome, origin: crashTiles.length && evo.creditAssign ? 'Crash-Mut.' : 'Mutation', mutatedTiles: mut.mutatedTiles });
    }
  }

  function evoAktuellesGenom() {
    if (evo.modus === 'best' && evo.best) return evo.best.genome;
    const item = evo.pop[evo.candIdx];
    return item ? item.genome : (evo.best ? evo.best.genome : evo.parent);
  }

  function evoSollTempoUndQuer(genome, tileIdx, phase) {
    const n = evo.tiles.length;
    const i = ((tileIdx % n) + n) % n;
    const next = (i + 1) % n;
    const next2 = (i + 2) % n;
    let target = genome.v[i];
    // Brems-Vorwegnahme zum Ende der Kachel vor engerer Folge-Kachel
    const vNext = genome.v[next];
    const bAnt = genome.b[i] || 0;
    const bStart = evoClamp(1 - bAnt * 0.85, 0.15, 0.95);
    if (vNext < target && phase >= bStart) {
      const f = evoClamp((phase - bStart) / Math.max(0.08, 1 - bStart), 0, 1);
      target = target + (vNext - target) * f * evoClamp(genome.brakeGain, 0.6, 1.6);
      target = Math.max(vNext, target);
    }
    // Haarnadel 2 Kacheln voraus sanft mit einbeziehen
    if (evoTileTight(evo.tiles[next2]) >= 2 && genome.v[next2] < target && phase > 0.5) {
      target = Math.min(target, (target + genome.v[next2]) * 0.55);
    }
    target = evoClamp(target, EVO_V_MIN, EVO_V_MAX);
    const quer = evoClamp((genome.q[i] || 0) * (genome.lineGain || 1), -0.95, 0.95);
    return { target, quer };
  }

  // ---- Auswertung nach Runde oder Abflug ----
  function evoNarrate(html) {
    const el = $('evo-narration');
    if (el) el.innerHTML = '<b>ML-Erz\u00e4hler:</b> ' + html;
  }

  function evoBanner(cls, title, sub, showResume) {
    const b = $('evo-banner');
    if (b) b.className = 'evo-banner' + (cls ? ' ' + cls : '');
    if ($('evo-banner-title')) $('evo-banner-title').textContent = title;
    if ($('evo-banner-sub')) $('evo-banner-sub').textContent = sub;
    if ($('evo-resume-btn')) $('evo-resume-btn').hidden = !showResume;
  }

  function evoKandidatBewerten(lapMs, crashed, crashTile, progress) {
    const item = evo.pop[evo.candIdx];
    const genome = item ? item.genome : evoAktuellesGenom();
    const fit = evoFitness(lapMs, crashed, progress);
    const prevBestMs = evo.best ? evo.best.lapMs : null;
    const istNeuBest = !crashed && (evo.best === null || lapMs < evo.best.lapMs);

    if (crashed) {
      evo.crashes++;
      const k = ((crashTile || 0) % evo.tiles.length + evo.tiles.length) % evo.tiles.length;
      evo.crashHeat[k] = (evo.crashHeat[k] || 0) + 1;
    } else {
      evo.cleanLaps++;
    }

    let status = crashed ? 'Abflug' : (istNeuBest ? 'Neue Bestzeit' : 'Sauber');
    if (istNeuBest) {
      evo.best = {
        genome: evoCloneGenom(genome),
        lapMs,
        fitness: fit,
        gen: evo.gen,
        cand: evo.candIdx + 1,
      };
      evo.parent = evoCloneGenom(genome);
      if (!evo.sim && typeof playTone === 'function') {
        playTone(660, 0.11, 'sine', 0.16);
        setTimeout(() => playTone(880, 0.18, 'sine', 0.16), 110);
      }
    }

    const res = {
      gen: evo.gen,
      cand: evo.candIdx + 1,
      lapMs: crashed ? null : lapMs,
      fitness: fit,
      crashed: !!crashed,
      crashTile: crashed ? crashTile : null,
      progress: progress || 0,
      status,
      sigma: evo.sigma,
      origin: item ? item.origin : 'Best',
      deltaMs: (!crashed && prevBestMs !== null) ? (lapMs - prevBestMs) : null,
      genome: evoCloneGenom(genome),
    };
    evo.genResults.push(res);
    evo.history.push({
      gen: res.gen, cand: res.cand, lapMs: res.lapMs, fitness: res.fitness,
      crashTile: res.crashTile, progress: res.progress, status: res.status,
      sigma: res.sigma, origin: res.origin, deltaMs: res.deltaMs,
    });
    if (evo.history.length > 120) evo.history.shift();

    // ML-Erzaehler aktualisieren
    if (crashed) {
      const tName = evoTileName(evo.tiles[res.crashTile]);
      evoNarrate(
        '<b>Abflug auf Kachel #' + (res.crashTile + 1) + ' (' + tName + ')</b> nach '
        + Math.round(res.progress * 100) + '&nbsp;% der Runde (Fitness ' + fit.toFixed(1) + '). '
        + (evo.creditAssign
          ? '<b>Credit Assignment:</b> Die n\u00e4chste Generation drosselt gezielt Kachel #'
            + (((res.crashTile - 1 + evo.tiles.length) % evo.tiles.length) + 1)
            + ' &amp; #' + (res.crashTile + 1) + ' und bremst fr\u00fcher an.'
          : 'Kreditvergabe ist aus \u2013 die Mutation sucht blind weiter (deutlich langsamer!).')
      );
    } else if (istNeuBest) {
      const diffTxt = prevBestMs !== null ? ' (\u2212' + ((prevBestMs - lapMs) / 1000).toFixed(2) + ' s schneller!)' : ' (erste Referenzrunde)';
      evoNarrate(
        '<b>Neue Bestzeit: ' + (lapMs / 1000).toFixed(2) + ' s</b>' + diffTxt
        + ' \u2013 <b>Selektion &amp; Elitismus:</b> Dieses Genom (' + res.origin + ') wird neuer Champion f\u00fcr Generation '
        + (evo.gen + 1) + '.'
      );
    } else {
      evoNarrate(
        'Gen ' + evo.gen + ', Kandidat ' + res.cand + '/' + evo.lambda + ': saubere Runde in <b>'
        + (lapMs / 1000).toFixed(2) + ' s</b> (Fitness ' + fit.toFixed(1) + '). '
        + 'Das war etwas langsamer als der Champion \u2013 das Genom wird verworfen (<b>Selektion</b>).'
      );
    }

    // Naechster Kandidat oder Generationswechsel
    evo.candIdx++;
    if (evo.candIdx >= evo.pop.length) {
      // 1/5-Erfolgsregel nach Rechenberg
      if (evo.adaptSigma && evo.gen > 1) {
        const prevRefFit = evo.best ? evo.best.fitness : 0;
        const verbessert = evo.genResults.filter((r) => !r.crashed && (r.status === 'Neue Bestzeit' || r.fitness >= prevRefFit * 0.995)).length;
        const quote = verbessert / Math.max(1, evo.genResults.length);
        const altS = evo.sigma;
        if (quote > 0.22) evo.sigma = evoClamp(evo.sigma * 1.22, 0.025, 0.26);
        else if (quote < 0.18) evo.sigma = evoClamp(evo.sigma * 0.82, 0.025, 0.26);
        if (Math.abs(evo.sigma - altS) > 0.002) {
          evoNarrate(
            '<b>Generation ' + evo.gen + ' abgeschlossen</b> (' + verbessert + '/' + evo.genResults.length
            + ' erfolgreich). <b>1/5-Erfolgsregel:</b> Mutationsst\u00e4rke \u03c3 '
            + (evo.sigma > altS ? 'steigt' : 'sinkt') + ' von ' + Math.round(altS * 100)
            + '&nbsp;% auf <b>' + Math.round(evo.sigma * 100) + '&nbsp;%</b> ('
            + (evo.sigma > altS ? 'mehr Exploration' : 'feinere Exploitation') + ').'
          );
        }
      }
      evoBuildGeneration(evo.genResults);
    }
    evoStoreSave();
    evoPaintUi(true);
  }

  // ---- ECHT-AUTO: BLE-Sensoren, Abflug & Zurueckstellen durch den Menschen ----
  function evoOwnsCar(car) {
    return !!(evo.aktiv && !evo.sim && evo.car && car && evo.car === car);
  }

  function evoStopCarHard() {
    if (!evo.car || evo.sim) return;
    try {
      const bit = typeof trackModeBit === 'function' ? trackModeBit() : 0x20;
      if (typeof writeToCar === 'function') {
        writeToCar(evo.car, 0, 0, bit | LIGHT_BRAKE, null);
      }
    } catch (e) { /* egal */ }
  }

  function evoAbflugAusloesen(grund) {
    if (!evo.aktiv || evo.phase === 'waiting_human' || evo.phase === 'countdown') return;
    const progress = evo.tiles.length ? evoClamp(evo.tilesPassed / evo.tiles.length, 0, 0.99) : 0;
    const crashTile = evo.tileIndex || 0;
    evo.phase = 'waiting_human';
    evo.offSince = 0;
    evo.shakeBase = null;
    evo.shakeQuiet = [];
    evo.shakeArmedAt = rennZeitJetzt();
    evo.iTerm = 0;
    evo.lastThrottle = 0;
    evo.lastBrake = 0;
    if (evo.engine) { evo.engine.state.speedKmh = 0; evo.engine.state.virtualSpeed = 0; }
    evoStopCarHard();
    if (typeof playTone === 'function') {
      playTone(300, 0.16, 'sawtooth', 0.16);
      setTimeout(() => playTone(220, 0.24, 'sawtooth', 0.16), 170);
    }
    if (evo.modus === 'train') {
      evoKandidatBewerten(null, true, crashTile, progress);
    }
    const tName = evoTileName(evo.tiles[crashTile]);
    evoBanner(
      'crash',
      'ABFLUG auf Kachel #' + (crashTile + 1) + ' (' + tName + ') \u2013 ' + grund,
      'Bitte Auto wieder auf die Strecke stellen' + (evo.autoShake ? ' (kurz r\u00fctteln oder Knopf / Leertaste dr\u00fccken).' : ' und auf „Weiter“ dr\u00fccken.'),
      true
    );
    evoPaintUi(true);
  }

  function evoAutoZurueckgestellt(quelle) {
    if (!evo.aktiv || evo.sim) return false;
    if (evo.phase !== 'waiting_human' && evo.phase !== 'countdown') return false;
    const now = rennZeitJetzt();
    if (quelle === 'gerüttelt' || quelle === 'geruettelt') {
      if (!evo.autoShake || evo.phase === 'countdown') return false;
      evo.phase = 'countdown';
      evo.countdownUntil = now + EVO_RESUME_WAIT_MS;
      evoBanner('good', 'Auto erkannt (' + quelle + ') \u2013 startet in 1,5 s \u2026',
        'Naechster Versuch: Generation ' + evo.gen + ', Kandidat ' + (evo.candIdx + 1) + '/' + evo.lambda, true);
      if (typeof playTone === 'function') playTone(520, 0.10, 'sine', 0.14);
      evoPaintUi(true);
      return true;
    }
    // Sofort losfahren (Knopf / Leertaste)
    evoRundeNeuAnsetzen(now);
    return true;
  }

  function evoRundeNeuAnsetzen(now) {
    evo.phase = 'outlap';
    evo.tilesPassed = 0;
    evo.lapStartMs = 0;
    evo.offSince = 0;
    evo.lastTileChangeMs = now;
    evo.graceUntil = now + EVO_GRACE_MS;
    evo.rampStartMs = now;
    evo.iTerm = 0;
    evo.lastThrottle = 0;
    evo.lastBrake = 0;
    if (evo.engine) { evo.engine.state.speedKmh = 0; evo.engine.state.virtualSpeed = 0; }
    evoBanner(
      '',
      evo.modus === 'best'
        ? 'Bestzeit-Showlauf aktiv (' + (evo.best ? (evo.best.lapMs / 1000).toFixed(2) + ' s' : '–') + ')'
        : 'Gen ' + evo.gen + ' \u00b7 Kandidat ' + (evo.candIdx + 1) + '/' + evo.lambda + ' \u2013 Anfahrt bis Start/Ziel',
      'Das Auto rollt an und startet bei Start/Ziel die gezeitete Messrunde.',
      false
    );
    evoPaintUi(true);
  }

  function evoNotify(car, b) {
    if (!evoOwnsCar(car) || !b || b.length < 16) return;
    const now = rennZeitJetzt();
    const code = b[12];
    const count = b[11];

    // 1) Im Warten auf Zurueckstellen: Ruettel-/Hochheb-Erkennung ueber Beschleunigungsbytes b[2..7]
    if (evo.phase === 'waiting_human' && evo.autoShake) {
      if (now - evo.shakeArmedAt >= 1200) {
        const ax = (b[2] << 8 | b[3]) << 16 >> 16;
        const ay = (b[4] << 8 | b[5]) << 16 >> 16;
        const az = (b[6] << 8 | b[7]) << 16 >> 16;
        const mag = Math.hypot(ax, ay, az);
        if (evo.shakeBase === null) {
          evo.shakeQuiet.push(mag);
          if (evo.shakeQuiet.length >= 6) {
            evo.shakeBase = evo.shakeQuiet.reduce((s, x) => s + x, 0) / evo.shakeQuiet.length;
          }
        } else if (Math.abs(mag - evo.shakeBase) > Math.max(900, evo.shakeBase * 0.14)) {
          evoAutoZurueckgestellt('gerüttelt');
        }
      }
      return;
    }

    if (evo.phase !== 'outlap' && evo.phase !== 'timed') return;

    // 2) Kachelwechsel & Ortung auf evo.tiles
    if (evo.lastTileCount === null) {
      evo.lastTileCount = count;
      evo.lastTileChangeMs = now;
    } else if (count !== evo.lastTileCount) {
      const step = (count - evo.lastTileCount + 256) % 256;
      evo.lastTileCount = count;
      evo.lastTileChangeMs = now;
      evo.tilePhase = 0;
      if (step <= 4 && evo.tiles.length >= 3) {
        evo.tileIndex = (evo.tileIndex + step) % evo.tiles.length;
        evo.tilesPassed += step;
      }
      // Abgleich mit Start/Ziel-Code
      if (typeof isStartCode === 'function' && isStartCode(code)) {
        const sIdx = evo.tiles.findIndex((t) => t.type === TILE_TYPE.START);
        if (sIdx >= 0) evo.tileIndex = sIdx;
      }
    }

    // 3) Offtrack-Beobachtung (0x00 nach Gnadenfrist)
    if (code === TILE_OFFTRACK) {
      if (!evo.offSince) evo.offSince = now;
    } else if (code !== 0xff) {
      evo.offSince = 0;
    }

    // 4) Exakte Start/Ziel-Ueberfahrt (Byte 15 Bit 3 Sperre bevorzugt, Fallback isStartCode)
    const sperreJetzt = typeof ZIEL_SPERRE_BIT !== 'undefined' && (b[15] & ZIEL_SPERRE_BIT) !== 0;
    let startCross = false;
    if (sperreJetzt && !evo.lastSperre) {
      evo.sperreGesehen = true;
      if (now - evo.lastStartCrossMs >= 2500) { evo.lastStartCrossMs = now; startCross = true; }
    }
    evo.lastSperre = sperreJetzt;
    if (!startCross && !evo.sperreGesehen && typeof isStartCode === 'function' && isStartCode(code)) {
      if (now - evo.lastStartCrossMs >= 2500 && evo.tilesPassed >= Math.max(2, Math.floor(evo.tiles.length * 0.5))) {
        evo.lastStartCrossMs = now;
        startCross = true;
      }
    }

    if (startCross) {
      const sIdx = evo.tiles.findIndex((t) => t.type === TILE_TYPE.START);
      if (sIdx >= 0) evo.tileIndex = sIdx;
      if (evo.phase === 'outlap') {
        evo.phase = 'timed';
        evo.lapStartMs = now;
        evo.tilesPassed = 0;
        evoBanner(
          '',
          evo.modus === 'best'
            ? 'Bestzeit-Showlauf \u2013 Messrunde l\u00e4uft'
            : 'Gen ' + evo.gen + ' \u00b7 Kandidat ' + (evo.candIdx + 1) + '/' + evo.lambda + ' \u2013 Messrunde l\u00e4uft!',
          'Fliegender Start an Start/Ziel erfasst. Das Genom f\u00e4hrt jetzt auf Zeit.',
          false
        );
        evoPaintUi(true);
      } else if (evo.phase === 'timed' && evo.lapStartMs > 0) {
        const lapMs = now - evo.lapStartMs;
        if (lapMs >= 2500) {
          evo.lapStartMs = now;
          evo.tilesPassed = 0;
          if (evo.modus === 'train') {
            evoKandidatBewerten(lapMs, false, null, 1);
            evoBanner(
              'good',
              'Gen ' + evo.gen + ' \u00b7 Kandidat ' + (evo.candIdx + 1) + '/' + evo.lambda + ' gestartet (fliegender Wechsel)',
              'Letzte Runde: ' + (lapMs / 1000).toFixed(2) + ' s'
                + (evo.best ? ' \u00b7 Bestzeit: ' + (evo.best.lapMs / 1000).toFixed(2) + ' s' : ''),
              false
            );
          } else {
            evoBanner('good', 'Bestzeit-Showlauf: ' + (lapMs / 1000).toFixed(2) + ' s',
              'F\u00e4hrt das beste gelernte Genom ohne weitere Mutationen.', false);
          }
          evoPaintUi(true);
        }
      }
    }
  }

  function evoLookaheadBytes() {
    if (!evo.tiles.length) return {};
    const n = evo.tiles.length;
    const codeOf = (t) => {
      if (t === TILE_TYPE.START) return (typeof trackMode === 'string' && trackMode === 'on') ? START_CODE_RAIL : START_CODE_PRINT;
      if (t === TILE_TYPE.STRAIGHT || t === TILE_TYPE.CURVE_LEFT || t === TILE_TYPE.CURVE_RIGHT
          || t === TILE_TYPE.HAIRPIN_LEFT || t === TILE_TYPE.HAIRPIN
          || t === TILE_TYPE.WEIT_LEFT || t === TILE_TYPE.WEIT_RIGHT
          || t === TILE_TYPE.KLEIN_LEFT || t === TILE_TYPE.KLEIN_RIGHT) return t;
      if (t === TILE_TYPE.ENGE) return (typeof trackMode === 'string' && trackMode === 'on') ? CODE_ENGE : 0x02;
      return 0x02;
    };
    const at = (k) => codeOf(evo.tiles[(evo.tileIndex + k) % n].type);
    return { 16: at(0), 17: at(1), 18: at(2) };
  }

  // 45-ms-Herzschlag fuer das echte BLE-Auto (gerufen aus controlHeartbeat in 20-protocol.js)
  function evoHerzschlag() {
    if (!evo.aktiv || evo.sim || !evo.car) return;
    if (rennPauseAktiv()) return;
    const now = rennZeitJetzt();

    if (evo.pausiert) {
      evoStopCarHard();
      return;
    }

    if (evo.phase === 'waiting_human') {
      // Warnblinken im Stand, damit der Mensch das geparkte Auto sofort sieht
      const on = Math.floor(now / 260) % 2 === 0;
      const bit = typeof trackModeBit === 'function' ? trackModeBit() : 0x20;
      writeToCar(evo.car, 0, 0, bit | (on ? LIGHT_HEAD : LIGHT_BRAKE), null);
      return;
    }

    if (evo.phase === 'countdown') {
      const rest = evo.countdownUntil - now;
      if (rest <= 0) {
        evoRundeNeuAnsetzen(now);
      } else {
        const bit = typeof trackModeBit === 'function' ? trackModeBit() : 0x20;
        writeToCar(evo.car, 0, 0, bit | LIGHT_HEAD | LIGHT_BRAKE, null);
        return;
      }
    }

    if (evo.phase !== 'outlap' && evo.phase !== 'timed') return;

    // Abflug-Ueberwachung (nach Gnadenfrist)
    if (now >= evo.graceUntil) {
      if (evo.offSince && now - evo.offSince >= EVO_OFFTRACK_MS) {
        evoAbflugAusloesen('Bahn verlassen (0x00)');
        return;
      }
      if (evo.lastTileChangeMs && now - evo.lastTileChangeMs >= EVO_STALL_MS) {
        evoAbflugAusloesen('Kein Kachelwechsel (haengt / abseits)');
        return;
      }
    }

    const dt = evo.lastTickMs ? evoClamp((now - evo.lastTickMs) / 1000, 0.01, 0.2) : 0.045;
    evo.lastTickMs = now;
    const genome = evoAktuellesGenom();
    if (!genome || !evo.engine) return;

    // Geschaetzte Phase auf der aktuellen Kachel (0..1)
    const e = evo.engine, cfg = e.config;
    const vNorm = Math.abs(e.state.speedKmh) / cfg.topSpeedKmh;
    evo.tilePhase = evoClamp(evo.tilePhase + dt * Math.max(0.4, vNorm * 1.6), 0, 1);

    let { target, quer } = evoSollTempoUndQuer(genome, evo.tileIndex, evo.tilePhase);
    // Anfahrrampe nach Start / Zurueckstellen
    if (evo.rampStartMs && now - evo.rampStartMs < EVO_RAMP_MS) {
      const rf = (now - evo.rampStartMs) / EVO_RAMP_MS;
      target = Math.max(EVO_V_MIN, target * rf);
    }

    // PI-Temporegler (identische Struktur wie ghostSpeedControl)
    const err = target - vNorm;
    let iNeu = evoClamp(evo.iTerm + err * 0.45 * dt, 0, 1);
    const rohT = Math.abs(err) < 0.015 ? iNeu : evoClamp(iNeu + err * 2.2, 0, 1);
    const rohB = Math.abs(err) < 0.015 ? 0 : evoClamp(-err * 3.0, 0, 1);
    if (rohB > 0.02) iNeu = Math.max(0, evo.iTerm * (1 - Math.min(1, 2.5 * dt)));
    else if (rohT >= 1 && err > 0) iNeu = evo.iTerm;
    evo.iTerm = iNeu;
    const slew = (cur, dst, r) => dst > cur ? Math.min(dst, cur + r * dt) : Math.max(dst, cur - r * dt);
    const throttle = slew(evo.lastThrottle, rohT, 1.8);
    const brake = slew(evo.lastBrake, rohB, 4.0);
    evo.lastThrottle = throttle;
    evo.lastBrake = brake;

    // Sanfte Quertraegheit
    const qStep = 2.6 * dt;
    evo.querIst += evoClamp(quer - evo.querIst, -qStep, qStep);

    const out = e.update({ steering: evo.querIst, throttle, brake, headlights: true }, dt);
    const modeBytes = Object.assign({ 10: AUTO_MODE.b10, 15: AUTO_MODE.b15 }, evoLookaheadBytes());
    const lights = LIGHT_HEAD | RAIL_MODE.b14bit | (brake > 0.05 ? LIGHT_BRAKE : 0);
    writeToCar(evo.car, evo.querIst, Math.max(0, out.motorPWM), lights, modeBytes);

    if (now - evo.uiLastPaint >= 180) {
      evo.uiLastPaint = now;
      evoPaintHeatmap();
    }
  }

  // ---- TROCKENLAUF (PHYSIK-SIMULATION OHNE ECHTES AUTO) ----
  // Realistisches Kachel-Physikmodell mit Haftgrenze je Kurventyp, Fahrgefuehl-Einfluss
  // (Grip, Bremskraft, Tempo) und Ideallinien-Bonus, damit Spieler Evolution in Sekunden erleben!
  function evoSimTileLenM(tile) {
    if (!tile) return 0.43;
    const tight = evoTileTight(tile);
    if (tight >= 2) return 0.72;
    if (tight >= 1) return 0.46;
    if (tight > 0) return 0.56;
    return 0.43;
  }

  function evoSimKurvenLimit(tile, prevTile, genome, idx) {
    const tight = evoTileTight(tile);
    const turn = evoTileTurn(tile);
    // Physisches Haftlimit abhaengig von Kurventyp + Fahrgefuehl (Grip & Pacejka) + gewaehlter Ideallinie!
    const prof = evoPresetProfil(evo.presetKey);
    const gripBonus = 0.85 + 0.15 * evoClamp(prof.grip, 0.5, 1.3);
    const pacejkaPenalty = prof.pacejka ? 0.94 : 1.0;
    let baseLim = tight >= 2 ? 0.45 : tight >= 1.2 ? 0.56 : tight >= 1 ? 0.64 : tight > 0 ? 0.82 : 1.15;
    // Gute Ideallinie (innen in der Kurve, leicht aussen davor) bringt bis zu +10 % mehr Kurvenspeed!
    const qCur = (genome.q[idx] || 0) * (genome.lineGain || 1);
    const n = evo.tiles.length;
    const qPrev = (genome.q[(idx - 1 + n) % n] || 0) * (genome.lineGain || 1);
    let lineBonus = 1.0;
    if (turn !== 0) {
      const innenTreffer = evoClamp(qCur * turn, -1, 1);        // +1 = innen am Scheitel
      const anfahrtAussen = evoClamp(-qPrev * turn, -1, 1);     // +1 = aussen angefahren
      lineBonus = 0.93 + 0.08 * innenTreffer + 0.04 * anfahrtAussen;
    }
    return baseLim * gripBonus * pacejkaPenalty * lineBonus;
  }

  function evoSimStep(simDt) {
    if (!evo.aktiv || !evo.sim || evo.pausiert) return;
    if (evo.phase === 'waiting_human') {
      // Im Trockenlauf stellt der simulierte "Mensch" nach kurzer Pause selbst zurueck (oder sofort per Klick!)
      evo.simCrashCooldown -= simDt;
      if (evo.simCrashCooldown <= 0) {
        evoSimStartKandidat();
      }
      return;
    }
    const genome = evoAktuellesGenom();
    if (!genome || !evo.engine || !evo.tiles.length) return;
    const e = evo.engine, cfg = e.config;
    const n = evo.tiles.length;
    const curTile = evo.tiles[evo.tileIndex];
    const lenM = evoSimTileLenM(curTile);
    const vNorm = Math.abs(e.state.speedKmh) / cfg.topSpeedKmh;

    const { target, quer } = evoSollTempoUndQuer(genome, evo.tileIndex, evo.tilePhase);
    const err = target - vNorm;
    const throttle = err > 0.01 ? evoClamp(0.35 + err * 2.4, 0, 1) : 0;
    const brake = err < -0.01 ? evoClamp(-err * 3.2, 0, 1) : 0;
    e.update({ steering: quer, throttle, brake, headlights: true }, simDt);

    const vNow = Math.abs(e.state.speedKmh) / cfg.topSpeedKmh;
    const realMs = Math.max(0.18, vNow * 2.55 * evo.simSpeedMul); // ~2.55 m/s bei Vollgas
    const ds = realMs * simDt;
    evo.tilePhase += ds / lenM;
    evo.simS += simDt * 1000;

    // Haftungspruefung in Kurven (mit kleinem realistischem Rauschen)
    const tight = evoTileTight(curTile);
    if (tight > 0 && evo.tilePhase > 0.25 && evo.tilePhase < 0.85) {
      const lim = evoSimKurvenLimit(curTile, evo.tiles[(evo.tileIndex - 1 + n) % n], genome, evo.tileIndex);
      if (vNow > lim * (0.985 + Math.random() * 0.03)) {
        const progress = evoClamp((evo.tilesPassed + Math.min(1, evo.tilePhase)) / n, 0, 0.99);
        const crashTile = evo.tileIndex;
        if (evo.modus === 'train') evoKandidatBewerten(null, true, crashTile, progress);
        evo.phase = 'waiting_human';
        evo.simCrashCooldown = evo.simSpeed >= 15 ? 0.15 : 0.7;
        evoBanner('crash', 'Sim-Abflug auf Kachel #' + (crashTile + 1) + ' (' + evoTileName(curTile) + ')',
          'Zu schnell f\u00fcr die Haftgrenze (' + Math.round(vNow * 100) + '% > ' + Math.round(lim * 100)
          + '%). Im Trockenlauf wird automatisch zur\u00fcckgestellt \u2026', true);
        evoPaintUi(true);
        return;
      }
    }

    while (evo.tilePhase >= 1) {
      evo.tilePhase -= 1;
      evo.tileIndex = (evo.tileIndex + 1) % n;
      evo.tilesPassed++;
      if (evo.tilesPassed >= n) {
        const lapMs = Math.max(2000, Math.round(evo.simS));
        if (evo.modus === 'train') {
          evoKandidatBewerten(lapMs, false, null, 1);
          evoBanner('good',
            'Gen ' + evo.gen + ' \u00b7 Kandidat ' + (evo.candIdx + 1) + '/' + evo.lambda + ' l\u00e4uft (Trockenlauf)',
            'Letzte Runde: ' + (lapMs / 1000).toFixed(2) + ' s'
              + (evo.best ? ' \u00b7 Bestzeit: ' + (evo.best.lapMs / 1000).toFixed(2) + ' s' : ''),
            false);
        } else {
          evoBanner('good', 'Bestzeit-Showlauf (Simulation): ' + (lapMs / 1000).toFixed(2) + ' s',
            'Gelerntes Best-Genom ohne weitere Mutationen.', false);
        }
        evoSimStartKandidat();
        break;
      }
    }
  }

  function evoSimStartKandidat() {
    const startIdx = Math.max(0, evo.tiles.findIndex((t) => t.type === TILE_TYPE.START));
    evo.phase = 'timed';
    evo.tileIndex = startIdx;
    evo.tilePhase = 0;
    evo.tilesPassed = 0;
    evo.simS = 0;
    if (evo.engine) {
      // Fliegender Start mit typischem Start/Ziel-Tempo
      const g = evoAktuellesGenom();
      const v0 = g ? evoClamp(g.v[startIdx] * 0.88, 0.36, 0.92) : 0.55;
      evo.engine.state.speedKmh = evo.engine.config.topSpeedKmh * v0;
      evo.engine.state.virtualSpeed = v0;
    }
  }

  function evoSimLoopStart() {
    if (evo.simTimer) clearInterval(evo.simTimer);
    evo.simTimer = setInterval(() => {
      if (!evo.aktiv || !evo.sim || evo.pausiert) return;
      const mult = evo.simSpeed || 5;
      const steps = Math.max(1, Math.min(25, mult));
      for (let s = 0; s < steps; s++) evoSimStep(0.04);
      evoPaintHeatmap();
    }, 40);
  }

  function evoSimLoopStop() {
    if (evo.simTimer) { clearInterval(evo.simTimer); evo.simTimer = null; }
  }

  // ---- Start / Pause / Stop / Reset ----
  function evoConfigLesen() {
    evo.lambda = evoClamp(+$('evo-lambda').value || 4, 2, 8);
    evo.sigma = evoClamp((+$('evo-sigma').value || 10) / 100, 0.02, 0.28);
    evo.adaptSigma = !!$('evo-adapt').checked;
    evo.creditAssign = !!$('evo-credit').checked;
    evo.useCrossover = !!$('evo-cross').checked;
    evo.autoShake = !!$('evo-autoshake').checked;
    evo.simSpeed = evoClamp(+$('evo-simspeed').value || 5, 1, 20);
    evo.presetKey = $('evo-preset') ? ($('evo-preset').value || 'propacejka') : 'propacejka';

    const selId = $('evo-car') ? $('evo-car').value : EVO_SIM_CAR_ID;
    const found = (selId && selId !== EVO_SIM_CAR_ID && typeof garage !== 'undefined')
      ? garage.find((c) => c && c.device && c.device.id === selId) : null;
    if (found) {
      evo.sim = false;
      evo.car = found;
      evo.carId = found.device.id;
      evo.carLabel = typeof garageLabel === 'function' ? garageLabel(found) : (found.alias || found.device.id);
    } else {
      evo.sim = true;
      evo.car = null;
      evo.carId = EVO_SIM_CAR_ID;
      evo.carLabel = 'Trockenlauf (Simulation)';
    }

    const tr = evoAktiveTiles();
    evo.tiles = tr.tiles;
    evo.trackCode = tr.code;
  }

  function evoStarten(modus) {
    evoStoppen(true);
    evoConfigLesen();
    if (!evo.tiles || evo.tiles.length < 3) {
      evoBanner('crash', 'Keine gueltige Strecke', 'Bitte zuerst eine Strecke laden oder einen Lernkurs auswaehlen.', false);
      return false;
    }
    if (modus === 'best' && !evo.best && !evoStoreLoad()) {
      evoBanner('crash', 'Noch kein Best-Genom gelernt', 'Starte zuerst mindestens eine Generation Training.', false);
      return false;
    }

    // Gewaehltes Fahrgefuehl anwenden (echtes Auto bekommt genau das gewaehlte Preset)
    if (!evo.sim && typeof applyPreset === 'function' && typeof PRESETS !== 'undefined' && PRESETS[evo.presetKey]) {
      applyPreset(evo.presetKey);
    }
    const built = evoEngineBauen(evo.presetKey);
    evo.engine = built.engine;
    evo.simSpeedMul = evoClamp(0.85 + 0.15 * (built.prof.top || 1.1), 0.85, 1.25);

    const loaded = evoStoreLoad();
    if (!loaded) {
      evo.gen = 0;
      evo.cleanLaps = 0;
      evo.crashes = 0;
      evo.best = null;
      evo.parent = evoBasisGenom(evo.tiles);
      evo.crashHeat = new Array(evo.tiles.length).fill(0);
      evo.history = [];
    }

    evo.modus = modus === 'best' ? 'best' : 'train';
    evo.aktiv = true;
    evo.pausiert = false;
    evo.lastTickMs = rennZeitJetzt();
    evo.lastTileCount = null;
    evo.lastSperre = false;
    evo.sperreGesehen = false;
    evo.lastStartCrossMs = 0;

    if (evo.modus === 'train') {
      evoBuildGeneration(null);
      evoNarrate(
        (loaded ? 'Gespeicherten Lernstand geladen (Bestzeit ' + (evo.best.lapMs / 1000).toFixed(2) + ' s). ' : '')
        + '<b>Generation ' + evo.gen + '</b> gestartet mit \u03bb=' + evo.lambda + ' Kandidaten, \u03c3='
        + Math.round(evo.sigma * 100) + '&nbsp;% im Fahrgef\u00fchl <b>' + built.prof.label + '</b>.'
      );
    } else {
      evoNarrate('<b>Bestzeit-Showlauf:</b> Das Auto f\u00e4hrt das bisher schnellste gefundene Genom ('
        + (evo.best.lapMs / 1000).toFixed(2) + ' s) ohne weitere Mutationen.');
    }

    if (evo.sim) {
      evoSimStartKandidat();
      evoSimLoopStart();
      evoBanner('good',
        (evo.modus === 'best' ? 'Bestzeit-Showlauf' : 'Trockenlauf l\u00e4uft') + ' (' + evo.simSpeed + '\u00d7)',
        'Beobachte in Lernkurve & Strecken-Heatmap, wie die KI Kurve f\u00fcr Kurve schneller wird.',
        false);
    } else {
      evoRundeNeuAnsetzen(rennZeitJetzt());
    }
    evoButtonsSetzen();
    evoPaintUi(true);
    return true;
  }

  function evoStoppen(leise) {
    evoSimLoopStop();
    if (evo.aktiv && !evo.sim) evoStopCarHard();
    evo.aktiv = false;
    evo.pausiert = false;
    evo.phase = 'idle';
    if (!leise) {
      evoBanner('', 'Training gestoppt',
        evo.best ? ('Bisherige Bestzeit: ' + (evo.best.lapMs / 1000).toFixed(2) + ' s (gespeichert).')
          : 'Bereit fuer einen neuen Start.', false);
    }
    evoButtonsSetzen();
    evoPaintUi(true);
  }

  function evoReset() {
    evoStoppen(true);
    evoConfigLesen();
    try {
      const all = evoStoreRead();
      delete all[evoStoreKey(evo.carId, evo.trackCode, evo.presetKey)];
      localStorage.setItem(EVO_STORE, JSON.stringify(all));
    } catch (e) { /* egal */ }
    evo.gen = 0; evo.candIdx = 0; evo.pop = []; evo.genResults = [];
    evo.best = null; evo.parent = evoBasisGenom(evo.tiles);
    evo.crashHeat = new Array(evo.tiles.length).fill(0);
    evo.history = []; evo.cleanLaps = 0; evo.crashes = 0;
    evoNarrate('Lernstand f\u00fcr <b>' + evo.carLabel + '</b> + <b>' + evo.trackCode + '</b> + <b>'
      + evoPresetProfil(evo.presetKey).label + '</b> zur\u00fcckgesetzt. Generation 1 startet wieder frisch.');
    evoBanner('', 'Bereit f\u00fcr Generation 1', 'Alle gespeicherten Gene f\u00fcr diese Kombination wurden gel\u00f6scht.', false);
    evoPaintUi(true);
  }

  // ---- UI: Listen, Knoepfe, Lernkurve SVG, Strecken-Heatmap SVG ----
  function evoListenFuellen() {
    const cSel = $('evo-car');
    if (cSel) {
      const prev = cSel.value;
      cSel.textContent = '';
      const simOpt = document.createElement('option');
      simOpt.value = EVO_SIM_CAR_ID;
      simOpt.textContent = 'Trockenlauf (Physik-Simulation ohne echtes Auto)';
      cSel.appendChild(simOpt);
      if (typeof garage !== 'undefined' && Array.isArray(garage)) {
        for (const c of garage) {
          if (!c || !c.device) continue;
          const o = document.createElement('option');
          o.value = c.device.id;
          const lbl = typeof garageLabel === 'function' ? garageLabel(c) : (c.alias || c.device.id);
          o.textContent = 'Echtes Auto (BLE): ' + lbl;
          cSel.appendChild(o);
        }
      }
      if ([...cSel.options].some((o) => o.value === prev)) cSel.value = prev;
    }

    const pSel = $('evo-preset');
    if (pSel && !pSel.options.length && typeof PRESETS !== 'undefined' && PRESETS) {
      const keys = (typeof PRESETS_REIHENFOLGE !== 'undefined' && Array.isArray(PRESETS_REIHENFOLGE))
        ? PRESETS_REIHENFOLGE.filter((k) => PRESETS[k]) : Object.keys(PRESETS);
      for (const k of keys) {
        const o = document.createElement('option');
        o.value = k;
        o.textContent = PRESETS[k].label + (PRESETS[k].kurz ? ' \u2013 ' + PRESETS[k].kurz : '');
        pSel.appendChild(o);
      }
      if (typeof presetZuletzt === 'string' && PRESETS[presetZuletzt]) pSel.value = presetZuletzt;
      else if (PRESETS.propacejka) pSel.value = 'propacejka';
    }

    const tr = evoAktiveTiles();
    if ($('evo-track-info')) {
      const curves = tr.tiles.filter((t) => evoTileTight(t) > 0).length;
      const hair = tr.tiles.filter((t) => evoTileTight(t) >= 2).length;
      $('evo-track-info').textContent = tr.tiles.length + ' Teile (' + curves + ' Kurven' + (hair ? ', ' + hair + ' Haarn.' : '') + ')';
    }
  }

  function evoButtonsSetzen() {
    if ($('evo-start')) $('evo-start').disabled = evo.aktiv && evo.modus === 'train';
    if ($('evo-pause')) {
      $('evo-pause').disabled = !evo.aktiv;
      $('evo-pause').textContent = evo.pausiert ? 'Fortsetzen' : 'Pause';
    }
    if ($('evo-stop')) $('evo-stop').disabled = !evo.aktiv;
    if ($('evo-best-run')) $('evo-best-run').disabled = !evo.best || (evo.aktiv && evo.modus === 'best');
    if ($('evo-crash-btn')) $('evo-crash-btn').disabled = !evo.aktiv || evo.phase === 'waiting_human';
  }

  function evoPaintChart() {
    const host = $('evo-chart');
    if (!host) return;
    const W = 420, H = 175, pl = 42, pr = 12, pt = 14, pb = 24;
    const hist = evo.history;
    if (!hist.length) {
      host.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '"><text x="' + (W / 2) + '" y="' + (H / 2)
        + '" text-anchor="middle" fill="var(--muted)" font-size="12">Noch keine Versuche \u2013 starte Training f\u00fcr die Lernkurve.</text></svg>';
      return;
    }
    const cleanTimes = hist.filter((h) => h.lapMs !== null).map((h) => h.lapMs / 1000);
    const minT = cleanTimes.length ? Math.max(1, Math.min(...cleanTimes) * 0.92) : 4;
    const maxT = cleanTimes.length ? Math.max(minT + 1.5, Math.max(...cleanTimes) * 1.08) : 14;
    const xOf = (i) => pl + (hist.length <= 1 ? (W - pl - pr) * 0.5 : (i / (hist.length - 1)) * (W - pl - pr));
    const yOf = (s) => pt + ((maxT - evoClamp(s, minT, maxT)) / (maxT - minT)) * (H - pt - pb);

    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '">';
    // Rasterlinien
    for (let k = 0; k <= 3; k++) {
      const s = minT + (maxT - minT) * (k / 3);
      const y = yOf(s);
      svg += '<line x1="' + pl + '" y1="' + y.toFixed(1) + '" x2="' + (W - pr) + '" y2="' + y.toFixed(1) + '" stroke="var(--border)" stroke-dasharray="3,3"/>';
      svg += '<text x="' + (pl - 5) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" fill="var(--muted)" font-size="9.5">' + s.toFixed(1) + 's</text>';
    }
    // Bestzeit-Verlaufslinie
    let runBest = Infinity;
    const pts = [];
    for (let i = 0; i < hist.length; i++) {
      if (hist[i].lapMs !== null) {
        const s = hist[i].lapMs / 1000;
        if (s < runBest) runBest = s;
      }
      if (runBest < Infinity) pts.push(xOf(i).toFixed(1) + ',' + yOf(runBest).toFixed(1));
    }
    if (pts.length >= 2) {
      svg += '<polyline fill="none" stroke="var(--info)" stroke-width="2.4" points="' + pts.join(' ') + '"/>';
    }
    // Punkte & Abflug-Kreuze
    for (let i = 0; i < hist.length; i++) {
      const h = hist[i], x = xOf(i);
      if (h.lapMs !== null) {
        const y = yOf(h.lapMs / 1000);
        const col = h.status === 'Neue Bestzeit' ? 'var(--good)' : '#60a5fa';
        svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (h.status === 'Neue Bestzeit' ? 4 : 2.8) + '" fill="' + col + '"/>';
      } else {
        const y = pt + 7;
        svg += '<path d="M' + (x - 3.5).toFixed(1) + ' ' + (y - 3.5).toFixed(1) + 'L' + (x + 3.5).toFixed(1) + ' ' + (y + 3.5).toFixed(1)
          + 'M' + (x + 3.5).toFixed(1) + ' ' + (y - 3.5).toFixed(1) + 'L' + (x - 3.5).toFixed(1) + ' ' + (y + 3.5).toFixed(1)
          + '" stroke="var(--bad)" stroke-width="1.8"/>';
      }
    }
    svg += '<text x="' + (W / 2) + '" y="' + (H - 4) + '" text-anchor="middle" fill="var(--muted)" font-size="9.5">Versuche (gr\u00fcn = Bestzeit, blau = sauber, rotes \u00d7 = Abflug)</text>';
    svg += '</svg>';
    host.innerHTML = svg;
  }

  function evoSpeedColor(v) {
    // 0.36 (blau/langsam) -> 0.65 (gruen/gelb) -> 1.00 (rot/Vollgas)
    const f = evoClamp((v - EVO_V_MIN) / (EVO_V_MAX - EVO_V_MIN), 0, 1);
    const hue = Math.round(210 - f * 205); // 210 (blau) -> 110 (gruen) -> 45 (gelb) -> 5 (rot)
    return 'hsl(' + hue + ', 82%, 54%)';
  }

  function evoPaintHeatmap() {
    const host = $('evo-heatmap');
    if (!host) return;
    const tiles = evo.tiles && evo.tiles.length >= 3 ? evo.tiles : evoAktiveTiles().tiles;
    const genome = evo.best ? evo.best.genome : (evoAktuellesGenom() || evoBasisGenom(tiles));
    const W = 420, H = 175;
    if (typeof trackCenterline !== 'function') {
      host.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '"></svg>';
      return;
    }
    const pts = trackCenterline(tiles);
    if (!pts || pts.length < 4) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    const pad = 18;
    const sc = Math.min((W - 2 * pad) / Math.max(1, maxX - minX), (H - 2 * pad - 14) / Math.max(1, maxY - minY));
    const ox = (W - (maxX - minX) * sc) * 0.5 - minX * sc;
    const oy = (H - 14 - (maxY - minY) * sc) * 0.5 - minY * sc;
    const sx = (p) => (p.x * sc + ox).toFixed(1);
    const sy = (p) => (p.y * sc + oy).toFixed(1);

    const n = tiles.length;
    const perTile = pts.length / n;
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '">';
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * perTile);
      const b = Math.min(pts.length - 1, Math.ceil((i + 1) * perTile));
      const seg = [];
      for (let j = a; j <= b; j++) seg.push(sx(pts[j]) + ',' + sy(pts[j]));
      if (i === n - 1) seg.push(sx(pts[0]) + ',' + sy(pts[0]));
      const col = evoSpeedColor(genome.v[i] !== undefined ? genome.v[i] : 0.55);
      svg += '<polyline fill="none" stroke="' + col + '" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" points="' + seg.join(' ') + '"/>';
      // Crash-Markierung auf Kachelmitte
      const mid = pts[Math.min(pts.length - 1, Math.floor((a + b) * 0.5))];
      if (evo.crashHeat[i] > 0) {
        svg += '<circle cx="' + sx(mid) + '" cy="' + sy(mid) + '" r="6" fill="var(--bad)" stroke="#fff" stroke-width="1.2"/>';
        svg += '<text x="' + sx(mid) + '" y="' + (Number(sy(mid)) + 3).toFixed(1) + '" text-anchor="middle" fill="#fff" font-size="8.5" font-weight="700">' + evo.crashHeat[i] + '</text>';
      }
    }
    // Live-Autopunkt
    if (evo.aktiv && pts.length) {
      const pIdx = Math.min(pts.length - 1, Math.floor(((evo.tileIndex + evoClamp(evo.tilePhase, 0, 0.99)) / n) * pts.length));
      const cp = pts[pIdx];
      svg += '<circle cx="' + sx(cp) + '" cy="' + sy(cp) + '" r="5.5" fill="#ffffff" stroke="#0b1220" stroke-width="2"/>';
    }
    svg += '<text x="' + (W / 2) + '" y="' + (H - 3) + '" text-anchor="middle" fill="var(--muted)" font-size="9.5">Blau = langsam/bremst \u00b7 Gr\u00fcn/Gelb = mittel \u00b7 Rot = Vollgas \u00b7 roter Kreis = Abfl\u00fcge</text>';
    svg += '</svg>';
    host.innerHTML = svg;
  }

  function evoPaintUi(withTable) {
    if ($('evo-stat-gen')) $('evo-stat-gen').textContent = String(evo.gen);
    if ($('evo-stat-cand')) $('evo-stat-cand').textContent = evo.aktiv && evo.modus === 'train'
      ? (evo.candIdx + 1) + ' / ' + evo.lambda : (evo.modus === 'best' && evo.aktiv ? 'Best' : '\u2013');
    if ($('evo-stat-best')) $('evo-stat-best').textContent = evo.best ? (evo.best.lapMs / 1000).toFixed(2) + ' s' : '\u2013';
    if ($('evo-stat-sigma')) $('evo-stat-sigma').textContent = Math.round(evo.sigma * 100) + ' %';
    if ($('evo-stat-laps')) $('evo-stat-laps').textContent = String(evo.cleanLaps);
    if ($('evo-stat-crash')) $('evo-stat-crash').textContent = String(evo.crashes);
    evoButtonsSetzen();
    evoPaintChart();
    evoPaintHeatmap();

    if (withTable && $('evo-log')) {
      const rows = evo.history.slice(-24).reverse();
      let html = '';
      for (const r of rows) {
        const zeit = r.lapMs !== null ? (r.lapMs / 1000).toFixed(2) + ' s'
          : ('Abflug #' + ((r.crashTile || 0) + 1) + ' (' + Math.round((r.progress || 0) * 100) + '%)');
        const delta = r.deltaMs === null ? '\u2013' : ((r.deltaMs >= 0 ? '+' : '') + (r.deltaMs / 1000).toFixed(2) + ' s');
        const cls = r.status === 'Neue Bestzeit' ? 'best' : (r.status === 'Abflug' ? 'crash' : 'ok');
        html += '<tr><td>G' + r.gen + '</td><td>' + r.cand + '</td><td>' + zeit + '</td><td>'
          + r.fitness.toFixed(1) + '</td><td>' + delta + '</td><td><span class="evo-tag ' + cls + '">'
          + r.status + '</span></td></tr>';
      }
      $('evo-log').innerHTML = html || '<tr><td colspan="6" class="muted">Noch keine Versuche aufgezeichnet.</td></tr>';
    }
  }

  // ---- Events & Verdrahtung ----
  if ($('tab-evo')) {
    evoListenFuellen();
    evoConfigLesen();
    evoStoreLoad();
    evoPaintUi(true);

    if ($('evo-car-refresh')) $('evo-car-refresh').addEventListener('click', () => { evoListenFuellen(); evoConfigLesen(); evoStoreLoad(); evoPaintUi(true); });
    ['evo-car', 'evo-preset', 'evo-track-sample'].forEach((id) => {
      if ($(id)) $(id).addEventListener('change', () => {
        if (evo.aktiv) return;
        evoListenFuellen();
        evoConfigLesen();
        if (!evoStoreLoad()) {
          evo.gen = 0; evo.best = null; evo.parent = evoBasisGenom(evo.tiles);
          evo.crashHeat = new Array(evo.tiles.length).fill(0); evo.history = []; evo.cleanLaps = 0; evo.crashes = 0;
        }
        evoPaintUi(true);
      });
    });
    if ($('evo-lambda')) $('evo-lambda').addEventListener('input', () => {
      evo.lambda = +$('evo-lambda').value;
      if ($('evo-lambda-val')) $('evo-lambda-val').textContent = String(evo.lambda);
    });
    if ($('evo-sigma')) $('evo-sigma').addEventListener('input', () => {
      evo.sigma = (+$('evo-sigma').value) / 100;
      if ($('evo-sigma-val')) $('evo-sigma-val').textContent = Math.round(evo.sigma * 100) + ' %';
      if ($('evo-stat-sigma')) $('evo-stat-sigma').textContent = Math.round(evo.sigma * 100) + ' %';
    });
    if ($('evo-simspeed')) $('evo-simspeed').addEventListener('change', () => { evo.simSpeed = +$('evo-simspeed').value || 5; });
    if ($('evo-adapt')) $('evo-adapt').addEventListener('change', () => { evo.adaptSigma = $('evo-adapt').checked; });
    if ($('evo-credit')) $('evo-credit').addEventListener('change', () => { evo.creditAssign = $('evo-credit').checked; });
    if ($('evo-cross')) $('evo-cross').addEventListener('change', () => { evo.useCrossover = $('evo-cross').checked; });
    if ($('evo-autoshake')) $('evo-autoshake').addEventListener('change', () => { evo.autoShake = $('evo-autoshake').checked; });

    if ($('evo-start')) $('evo-start').addEventListener('click', () => evoStarten('train'));
    if ($('evo-best-run')) $('evo-best-run').addEventListener('click', () => evoStarten('best'));
    if ($('evo-stop')) $('evo-stop').addEventListener('click', () => evoStoppen(false));
    if ($('evo-reset')) $('evo-reset').addEventListener('click', evoReset);
    if ($('evo-pause')) $('evo-pause').addEventListener('click', () => {
      if (!evo.aktiv) return;
      evo.pausiert = !evo.pausiert;
      if (evo.pausiert) evoStopCarHard();
      evoButtonsSetzen();
    });
    if ($('evo-crash-btn')) $('evo-crash-btn').addEventListener('click', () => {
      if (!evo.aktiv) return;
      if (evo.sim) {
        const progress = evoClamp((evo.tilesPassed + evo.tilePhase) / Math.max(1, evo.tiles.length), 0, 0.99);
        evoKandidatBewerten(null, true, evo.tileIndex, progress);
        evo.phase = 'waiting_human';
        evo.simCrashCooldown = 0.7;
        evoBanner('crash', 'Manueller Abflug gemeldet (Kachel #' + (evo.tileIndex + 1) + ')', 'Kreditvergabe aktiv.', true);
        evoPaintUi(true);
      } else {
        evoAbflugAusloesen('vom Menschen gemeldet');
      }
    });
    if ($('evo-resume-btn')) $('evo-resume-btn').addEventListener('click', () => {
      if (evo.sim && evo.aktiv && evo.phase === 'waiting_human') {
        evoSimStartKandidat();
        evoBanner('good', 'Trockenlauf fortgesetzt', 'Naechster Kandidat faehrt.', false);
        evoPaintUi(true);
      } else {
        evoAutoZurueckgestellt('Knopf');
      }
    });
    if ($('evo-export')) $('evo-export').addEventListener('click', () => {
      const payload = {
        version: 'evo-1',
        trackCode: evo.trackCode,
        presetKey: evo.presetKey,
        carLabel: evo.carLabel,
        best: evo.best,
        gen: evo.gen,
        sigma: evo.sigma,
      };
      const txt = JSON.stringify(payload);
      if ($('evo-json')) $('evo-json').value = txt;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
      evoNarrate('Best-Genom als JSON exportiert (' + evo.tiles.length + ' Kacheln).');
    });
    if ($('evo-import-btn')) $('evo-import-btn').addEventListener('click', () => {
      try {
        const o = JSON.parse(($('evo-json').value || '').trim());
        const g = o && o.best && o.best.genome ? o.best.genome : o;
        if (!g || !Array.isArray(g.v) || g.v.length !== evo.tiles.length) {
          evoNarrate('Genom passt nicht zur Kachelzahl der aktuellen Strecke (' + evo.tiles.length + ' Teile).');
          return;
        }
        evo.best = {
          genome: evoCloneGenom(g),
          lapMs: (o.best && o.best.lapMs) || 10000,
          fitness: (o.best && o.best.fitness) || 100,
          gen: o.gen || evo.gen,
          cand: 1,
        };
        evo.parent = evoCloneGenom(g);
        evoStoreSave();
        evoPaintUi(true);
        evoNarrate('Genom erfolgreich uebernommen! Du kannst es direkt ueber „Bestzeit fahren“ oder als Startpunkt weitertrainieren.');
      } catch (e) {
        evoNarrate('JSON konnte nicht gelesen werden: ' + (e && e.message || e));
      }
    });

    // Leertaste setzt nach Abflug sofort fort, solange Tab #tab-evo offen ist
    document.addEventListener('keydown', (ev) => {
      if (ev.code !== 'Space') return;
      const tab = $('tab-evo');
      if (!tab || !tab.classList.contains('active')) return;
      if (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
      if (evo.aktiv && evo.phase === 'waiting_human') {
        ev.preventDefault();
        if (evo.sim) { evoSimStartKandidat(); evoPaintUi(true); }
        else evoAutoZurueckgestellt('Leertaste');
      }
    });

    // Beim Oeffnen des Tabs Garage & aktuelle Strecke frisch anzeigen
    document.addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest && ev.target.closest('[data-tab="evo"]');
      if (btn) {
        evoListenFuellen();
        if (!evo.aktiv) { evoConfigLesen(); evoStoreLoad(); evoPaintUi(true); }
      }
    });
  }
