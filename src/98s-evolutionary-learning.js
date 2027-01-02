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

  const EVO_STORE = 'omegasim-evo-learn-v2';
  const EVO_V_MIN = 0.20;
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
      const next2Tight = evoTileTight(tiles[(i + 2) % n]);
      const turn = evoTileTurn(tiles[i]);
      const nextTurn = evoTileTurn(tiles[(i + 1) % n]);
      // Sicherer Startpunkt (Phase 1): kommt bereits in Generation 1 zuverlaessig ohne Abflug herum,
      // bevor Phase 2 gezielt Tempo hochzieht und die Seitenlage (Ideallinie) variiert.
      const vBase = tight >= 2 ? 0.29 : tight >= 1.2 ? 0.37 : tight >= 1 ? 0.44 : tight > 0 ? 0.54 : 0.62;
      const bBase = nextTight >= 2 ? 0.86 : nextTight >= 1 ? 0.58 : (next2Tight >= 2 ? 0.48 : (nextTight > 0 ? 0.26 : 0.08));
      // Milder Startwert fuer die Seitenlage, damit Evolution die Aussen-Innen-Aussen-Linie aktiv erlernt
      const qBase = turn !== 0 ? turn * 0.24 : (nextTurn !== 0 ? -nextTurn * 0.16 : 0);
      v.push(Number(vBase.toFixed(3)));
      b.push(Number(bBase.toFixed(3)));
      q.push(Number(qBase.toFixed(3)));
    }
    return { v, b, q, brakeGain: 1.08, lineGain: 0.95 };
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
    const cut1 = 1 + Math.floor(Math.random() * Math.max(1, n - 2));
    const cut2 = cut1 + 1 + Math.floor(Math.random() * Math.max(1, n - cut1));
    const out = evoCloneGenom(gA);
    for (let i = 0; i < n; i++) {
      // Sektor-Crossover (erhaelt zusammenhaengende Kurvenkombinationen)
      if (i >= cut1 && i < cut2) {
        out.v[i] = gB.v[i];
        out.b[i] = gB.b[i];
        out.q[i] = gB.q[i];
      }
    }
    out.brakeGain = Number(((gA.brakeGain + gB.brakeGain) * 0.5).toFixed(3));
    out.lineGain = Number(((gA.lineGain + gB.lineGain) * 0.5).toFixed(3));
    return out;
  }

  // Dauerhafte Fehler-Korrektur fuer Unfallkachel k (und die 2 Anbrems-Kacheln davor)
  function evoApplyCrashCredit(g, crashTiles, sigma, tiles, aggressive) {
    const n = g.v.length;
    const touched = [];
    const drop = Math.max(aggressive ? 0.065 : 0.038, sigma * (aggressive ? 1.15 : 0.85));
    for (const k of crashTiles) {
      const idx = ((k % n) + n) % n;
      const prev = (idx - 1 + n) % n;
      const prev2 = (idx - 2 + n) % n;
      const turn = evoTileTurn(tiles[idx]);
      g.v[idx] = Number(evoClamp(g.v[idx] - drop * (0.85 + Math.random() * 0.4), EVO_V_MIN, EVO_V_MAX).toFixed(3));
      g.v[prev] = Number(evoClamp(g.v[prev] - drop * 0.72, EVO_V_MIN, EVO_V_MAX).toFixed(3));
      g.v[prev2] = Number(evoClamp(g.v[prev2] - drop * 0.35, EVO_V_MIN, EVO_V_MAX).toFixed(3));
      g.b[prev] = Number(evoClamp(g.b[prev] + drop * 1.9, 0, 1).toFixed(3));
      g.b[prev2] = Number(evoClamp(g.b[prev2] + drop * 1.1, 0, 1).toFixed(3));
      // Bei Kurven-Abflug sofort kluge Aussen-Innen-Seitenlage nachsteuern!
      if (turn !== 0) {
        g.q[idx] = Number(evoClamp(g.q[idx] + turn * 0.22, -0.92, 0.92).toFixed(3));
        if (evoTileTurn(tiles[prev]) === 0) {
          g.q[prev] = Number(evoClamp(g.q[prev] - turn * 0.24, -0.92, 0.92).toFixed(3));
        }
      }
      if (touched.indexOf(idx) < 0) touched.push(idx);
      if (touched.indexOf(prev) < 0) touched.push(prev);
    }
    if (aggressive) {
      g.brakeGain = Number(evoClamp(g.brakeGain + 0.08, 0.65, 1.65).toFixed(3));
    }
    return touched;
  }

  function evoMutate(parent, sigma, tiles, crashTiles, creditAssign, mode) {
    const n = parent.v.length;
    const g = evoCloneGenom(parent);
    const mutatedTiles = [];
    const crashSet = new Set(creditAssign && Array.isArray(crashTiles) ? crashTiles : []);

    // Gezielte Kreditvergabe (Credit Assignment): Unfallkachel k und Anbremszone k-1/k-2 korrigieren
    if (creditAssign && crashSet.size > 0) {
      const touched = evoApplyCrashCredit(g, crashSet, sigma, tiles, mode === 'safe');
      for (const tIdx of touched) if (mutatedTiles.indexOf(tIdx) < 0) mutatedTiles.push(tIdx);
    }

    if (mode === 'safe') {
      // Phase 1 (noch keine saubere Runde): Kurven gezielt entschaerfen & sauber durchkommen
      for (let i = 0; i < n; i++) {
        const tight = evoTileTight(tiles[i]);
        const turn = evoTileTurn(tiles[i]);
        if (tight > 0) {
          g.v[i] = Number(evoClamp(g.v[i] - (0.025 + Math.random() * 0.045) * Math.min(2, tight), EVO_V_MIN, EVO_V_MAX).toFixed(3));
          const prev = (i - 1 + n) % n;
          g.b[prev] = Number(evoClamp(g.b[prev] + 0.12, 0, 1).toFixed(3));
          if (turn !== 0) {
            g.q[i] = Number(evoClamp(g.q[i] * 0.6 + turn * 0.35, -0.90, 0.90).toFixed(3));
            if (evoTileTurn(tiles[prev]) === 0) g.q[prev] = Number(evoClamp(g.q[prev] * 0.6 - turn * 0.28, -0.90, 0.90).toFixed(3));
          }
          if (mutatedTiles.indexOf(i) < 0) mutatedTiles.push(i);
        }
      }
      return { genome: g, mutatedTiles };
    }

    if (mode === 'line') {
      // Phase 2 — Kluge Seitenlagen-Suche: variiert Kurven-Triplets (Anfahrt -> Scheitel -> Ausgang) & S-Kurven
      const curveIdxs = [];
      for (let i = 0; i < n; i++) if (evoTileTurn(tiles[i]) !== 0) curveIdxs.push(i);
      const picks = Math.max(1, Math.min(3, Math.ceil(curveIdxs.length * 0.45)));
      for (let p = 0; p < picks && curveIdxs.length; p++) {
        const c = curveIdxs[Math.floor(Math.random() * curveIdxs.length)];
        const prev = (c - 1 + n) % n;
        const next = (c + 1) % n;
        const turn = evoTileTurn(tiles[c]);
        const prevTurn = evoTileTurn(tiles[prev]);
        const nextTurn = evoTileTurn(tiles[next]);
        const stepQ = Math.max(0.10, sigma * 1.9);
        // Scheitel nach innen (+turn) mit gezielter Variation
        const qApex = turn * (0.58 + Math.random() * 0.34);
        g.q[c] = Number(evoClamp(g.q[c] * 0.45 + qApex * 0.55 + evoGauss() * stepQ * 0.4, -0.92, 0.92).toFixed(3));
        // Anfahrt: vor Einzelkurve weit aussen (-turn); bei S-Kurve fliessender Uebergang!
        if (prevTurn === 0) {
          const qIn = -turn * (0.45 + Math.random() * 0.42);
          g.q[prev] = Number(evoClamp(g.q[prev] * 0.45 + qIn * 0.55 + evoGauss() * stepQ * 0.35, -0.92, 0.92).toFixed(3));
        } else if (prevTurn === -turn) {
          // S-Kurve / Schikane: Uebergang glaetten statt wild hin-und-her
          g.q[prev] = Number(evoClamp(prevTurn * (0.35 + Math.random() * 0.30), -0.88, 0.88).toFixed(3));
        }
        // Ausgang: weit raus tragen lassen (-turn), ausser naechste Kurve geht in Gegenrichtung
        if (nextTurn === 0) {
          const qOut = -turn * (0.38 + Math.random() * 0.42);
          g.q[next] = Number(evoClamp(g.q[next] * 0.5 + qOut * 0.5 + evoGauss() * stepQ * 0.35, -0.92, 0.92).toFixed(3));
        }
        // Bessere Linie erlaubt direkt etwas mehr Kurventempo!
        if (!crashSet.has(c) && (evo.crashHeat[c] || 0) < 3) {
          g.v[c] = Number(evoClamp(g.v[c] + (0.28 + Math.random() * 0.55) * sigma, EVO_V_MIN, EVO_V_MAX).toFixed(3));
        }
        if (mutatedTiles.indexOf(c) < 0) mutatedTiles.push(c);
        if (mutatedTiles.indexOf(prev) < 0) mutatedTiles.push(prev);
      }
      g.lineGain = Number(evoClamp(g.lineGain + (0.04 + evoGauss() * sigma * 0.45), 0.55, 1.30).toFixed(3));
      return { genome: g, mutatedTiles };
    }

    if (mode === 'pace') {
      // Phase 2 — Tempo-Schub: zieht gezielt Geraden & sichere Kurven (wenig Crash-Hitze) an
      const kCount = Math.max(2, Math.min(n, Math.ceil(n * 0.42)));
      for (let m = 0; m < kCount; m++) {
        const i = Math.floor(Math.random() * n);
        if (crashSet.has(i)) continue;
        const heat = evo.crashHeat[i] || 0;
        const tight = evoTileTight(tiles[i]);
        const bias = tight === 0 ? 0.85 : (heat === 0 ? 0.55 : 0.18);
        const dv = (Math.abs(evoGauss()) * 0.65 + bias) * sigma * (heat > 2 ? 0.45 : 1.0);
        g.v[i] = Number(evoClamp(g.v[i] + dv, EVO_V_MIN, EVO_V_MAX).toFixed(3));
        // Bremspunkt etwas spaeter setzen, wenn sicher
        if (heat === 0 && Math.random() < 0.55) {
          g.b[i] = Number(evoClamp(g.b[i] - Math.abs(evoGauss()) * sigma * 0.65, 0, 1).toFixed(3));
        }
        // Kleine Seitenlagen-Anpassung mitnehmen
        if (Math.random() < 0.45) {
          g.q[i] = Number(evoClamp(g.q[i] + evoGauss() * sigma * 1.1, -0.92, 0.92).toFixed(3));
        }
        if (mutatedTiles.indexOf(i) < 0) mutatedTiles.push(i);
      }
      return { genome: g, mutatedTiles };
    }

    // Standard-Mutation (Fein-Exploration rund um Champion)
    const kCount = Math.max(2, Math.min(n, Math.ceil(n * 0.35)));
    for (let m = 0; m < kCount; m++) {
      const i = Math.floor(Math.random() * n);
      if (crashSet.has(i)) continue;
      const heat = evo.crashHeat[i] || 0;
      const dv = (evoGauss() + (heat === 0 ? 0.32 : 0.08)) * sigma;
      const db = evoGauss() * sigma * 0.85;
      const dq = evoGauss() * sigma * 1.5;
      g.v[i] = Number(evoClamp(g.v[i] + dv, EVO_V_MIN, EVO_V_MAX).toFixed(3));
      g.b[i] = Number(evoClamp(g.b[i] + db, 0, 1).toFixed(3));
      g.q[i] = Number(evoClamp(g.q[i] + dq, -0.92, 0.92).toFixed(3));
      if (mutatedTiles.indexOf(i) < 0) mutatedTiles.push(i);
    }
    g.brakeGain = Number(evoClamp(g.brakeGain + evoGauss() * sigma * 0.45, 0.65, 1.65).toFixed(3));
    g.lineGain = Number(evoClamp(g.lineGain + evoGauss() * sigma * 0.45, 0.55, 1.30).toFixed(3));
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
    if (!evo.parent) evo.parent = evoBasisGenom(evo.tiles);
    const crashTiles = [];
    if (Array.isArray(prevResults)) {
      for (const r of prevResults) {
        if (r.crashed && r.crashTile !== null && r.crashTile !== undefined) crashTiles.push(r.crashTile);
      }
    }
    // Phase 1 (noch keine saubere Runde): Eltern-Genom IMMER dauerhaft aus dem weitesten Versuch
    // + Crash-Kreditvergabe weiterentwickeln, damit das Auto nie in einer Abflug-Schleife haengenbleibt!
    if (!evo.best && Array.isArray(prevResults) && prevResults.length) {
      const furthest = prevResults.slice().sort((a, b) => (b.progress || 0) - (a.progress || 0))[0];
      if (furthest && furthest.genome) {
        evo.parent = evoCloneGenom(furthest.genome);
      }
      if (crashTiles.length) {
        evoApplyCrashCredit(evo.parent, new Set(crashTiles), Math.max(evo.sigma, 0.08), evo.tiles, true);
      }
    }

    evo.gen++;
    evo.candIdx = 0;
    evo.genResults = [];
    evo.pop = [];

    // Phase 1: Erst sicher um die Strecke kommen!
    if (!evo.best) {
      evo.pop.push({
        genome: evoCloneGenom(evo.parent),
        origin: evo.gen === 1 ? 'Basis' : 'Sicher-Korr.',
        mutatedTiles: [],
      });
      while (evo.pop.length < evo.lambda) {
        const idxSlot = evo.pop.length;
        const mut = evoMutate(evo.parent, Math.max(evo.sigma, 0.08), evo.tiles, crashTiles, true, idxSlot === 1 ? 'safe' : 'line');
        evo.pop.push({
          genome: mut.genome,
          origin: idxSlot === 1 ? 'Sicherheits-Lauf' : 'Linien-Check',
          mutatedTiles: mut.mutatedTiles,
        });
      }
      return;
    }

    // Phase 2 (saubere Runde geschafft!): Tempo gezielt anziehen + Seitenlage klug variieren!
    // Slot 1: Tempo-Schub auf sicheren Kacheln & Geraden
    const pace = evoMutate(evo.best.genome, evo.sigma, evo.tiles, crashTiles, evo.creditAssign, 'pace');
    evo.pop.push({ genome: pace.genome, origin: 'Tempo-Schub', mutatedTiles: pace.mutatedTiles });

    // Slot 2: Kluge Seitenlagen-Variation (Aussen-Innen-Aussen & S-Kurven)
    if (evo.pop.length < evo.lambda) {
      const line = evoMutate(evo.best.genome, evo.sigma * 0.9, evo.tiles, crashTiles, evo.creditAssign, 'line');
      evo.pop.push({ genome: line.genome, origin: 'Linien-Suche', mutatedTiles: line.mutatedTiles });
    }

    // Slot 3: Sektor-Crossover der 2 besten sauberen Kandidaten (falls verfuegbar)
    const cleanPrev = (prevResults || []).filter((r) => !r.crashed).sort((a, b) => b.fitness - a.fitness);
    if (evo.useCrossover && cleanPrev.length >= 2 && evo.pop.length < evo.lambda) {
      const childX = evoCrossover(cleanPrev[0].genome, cleanPrev[1].genome);
      const mutX = evoMutate(childX, evo.sigma * 0.65, evo.tiles, crashTiles, evo.creditAssign, 'std');
      evo.pop.push({ genome: mutX.genome, origin: 'Crossover', mutatedTiles: mutX.mutatedTiles });
    }

    // Restliche Slots: Fein-Mutation & Exploration rund um den Champion
    while (evo.pop.length < evo.lambda) {
      const isFine = evo.pop.length === evo.lambda - 1;
      const mut = evoMutate(evo.best.genome, isFine ? evo.sigma * 0.55 : evo.sigma, evo.tiles, crashTiles, evo.creditAssign, isFine ? 'std' : 'pace');
      evo.pop.push({
        genome: mut.genome,
        origin: crashTiles.length && evo.creditAssign ? 'Crash-Mut.' : (isFine ? 'Fein-Mut.' : 'Mutation'),
        mutatedTiles: mut.mutatedTiles,
      });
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
    let target = genome.v[i];
    const bGain = evoClamp(genome.brakeGain || 1.0, 0.65, 1.65);

    // Kinematische Mehrkachel-Bremsvorschau (1..3 Kacheln voraus): verhindert Verbremsen vor Haarnadeln!
    const lenCur = evoSimTileLenM(evo.tiles[i]);
    let distM = Math.max(0, (1 - evoClamp(phase, 0, 1)) * lenCur);
    for (let k = 1; k <= 3 && k < n; k++) {
      const j = (i + k) % n;
      const vAhead = genome.v[j];
      if (vAhead < target) {
        const bPrev = evoClamp(genome.b[(j - 1 + n) % n] || 0.25, 0, 1);
        // Hohes b = frueher anbremsen (kleinere erlaubte Verzoegerung = mehr Reserve)
        const aEnv = (0.52 - 0.34 * bPrev) / bGain;
        const vAllow = Math.sqrt(vAhead * vAhead + 2 * Math.max(0.08, aEnv) * distM);
        if (vAllow < target) target = vAllow;
      }
      distM += evoSimTileLenM(evo.tiles[j]);
    }
    target = evoClamp(target, EVO_V_MIN, EVO_V_MAX);
    // Weicher Seitenlagen-Uebergang in die Folge-Kachel fuer fliessende Ideallinie
    const q0 = genome.q[i] || 0;
    const q1 = genome.q[(i + 1) % n] || 0;
    const blend = evoClamp((phase - 0.65) / 0.35, 0, 1);
    const qSmooth = q0 + (q1 - q0) * blend * 0.45;
    const quer = evoClamp(qSmooth * (genome.lineGain || 1), -0.95, 0.95);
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
      // 1/5-Erfolgsregel nach Rechenberg — erst aktiv sobald mindestens eine saubere Runde steht
      // (sonst wuerde sigma in Phase 1 verhungern, bevor der erste Durchlauf steht!)
      if (evo.adaptSigma && evo.gen > 1 && evo.best) {
        const prevRefFit = evo.best.fitness || 0;
        const verbessert = evo.genResults.filter((r) => !r.crashed && (r.status === 'Neue Bestzeit' || r.fitness >= prevRefFit * 0.995)).length;
        const quote = verbessert / Math.max(1, evo.genResults.length);
        const altS = evo.sigma;
        if (quote > 0.22) evo.sigma = evoClamp(evo.sigma * 1.22, 0.03, 0.26);
        else if (quote < 0.18) evo.sigma = evoClamp(evo.sigma * 0.85, 0.03, 0.26);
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
    // Physisches Haftlimit abhaengig von Kurventyp + Fahrgefuehl (Grip & LibreCorsa) + gewaehlter Seitenlage!
    const prof = evoPresetProfil(evo.presetKey);
    const gripBonus = 0.86 + 0.14 * evoClamp(prof.grip, 0.5, 1.3);
    const pacejkaPenalty = prof.pacejka ? 0.94 : 1.0;
    let baseLim = tight >= 2 ? 0.46 : tight >= 1.2 ? 0.57 : tight >= 1 ? 0.65 : tight > 0 ? 0.83 : 1.15;
    // Kluge Seitenlage (Aussen anfahren -> innen am Scheitel -> weit raus tragen) vergroessert den Kurvenradius
    // und bringt bis zu +16 % mehr Kurventempo; zackiges Hin-und-Her kostet Haftung!
    const n = evo.tiles.length;
    const lg = genome.lineGain || 1;
    const qCur = evoClamp((genome.q[idx] || 0) * lg, -0.95, 0.95);
    const qPrev = evoClamp((genome.q[(idx - 1 + n) % n] || 0) * lg, -0.95, 0.95);
    const qNext = evoClamp((genome.q[(idx + 1) % n] || 0) * lg, -0.95, 0.95);
    const nextTurn = evoTileTurn(evo.tiles[(idx + 1) % n]);
    let lineBonus = 1.0;
    if (turn !== 0) {
      const innenTreffer = evoClamp(qCur * turn, -1, 1);        // +1 = innen am Scheitel
      const anfahrtAussen = evoClamp(-qPrev * turn, -1, 1);     // +1 = aussen angefahren
      const ausgangWeit = nextTurn === 0 ? evoClamp(-qNext * turn, -1, 1) : evoClamp(qNext * nextTurn, -1, 1) * 0.6;
      lineBonus = 0.91 + 0.105 * innenTreffer + 0.065 * anfahrtAussen + 0.045 * ausgangWeit;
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
    const throttle = err > 0.008 ? evoClamp(0.35 + err * 2.5, 0, 1) : 0;
    const brake = err < -0.008 ? evoClamp(-err * 4.2, 0, 1) : 0;
    e.update({ steering: quer, throttle, brake, headlights: true }, simDt);

    const vNow = Math.abs(e.state.speedKmh) / cfg.topSpeedKmh;
    // Geometrischer Wegvorteil am Scheitel + leichter Scrub-Verlust bei unnoetigem Zickzack auf Geraden
    const turn = evoTileTurn(curTile);
    const qPrev = (genome.q[(evo.tileIndex - 1 + n) % n] || 0) * (genome.lineGain || 1);
    const qCur = (genome.q[evo.tileIndex] || 0) * (genome.lineGain || 1);
    const apexShort = turn !== 0 ? (1 - 0.045 * evoClamp(qCur * turn, -0.8, 1)) : 1;
    const scrubSlow = turn === 0 ? (1 - 0.025 * Math.min(1, Math.abs(qCur - qPrev))) : 1;
    const realMs = Math.max(0.18, vNow * 2.55 * evo.simSpeedMul * scrubSlow); // ~2.55 m/s bei Vollgas
    const ds = realMs * simDt;
    evo.tilePhase += ds / Math.max(0.25, lenM * apexShort);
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
      const v0 = g ? evoClamp(g.v[startIdx] * 0.85, EVO_V_MIN, 0.90) : 0.48;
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
        ? PRESETS_REIHENFOLGE.filter((k) => PRESETS[k] && !PRESETS[k].nurOptionen) : Object.keys(PRESETS);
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
      svg += '<polyline fill="none" stroke="' + col + '" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" opacity="0.88" points="' + seg.join(' ') + '"/>';
    }
    // Gelernte Ideallinie (Seitenlage q[i]) als feine weisse Spur auf dem Band einzeichnen!
    const linePts = [];
    for (let j = 0; j < pts.length; j++) {
      const pPrev = pts[(j - 1 + pts.length) % pts.length];
      const pCur = pts[j];
      const pNext = pts[(j + 1) % pts.length];
      const tx = pNext.x - pPrev.x, ty = pNext.y - pPrev.y;
      const tl = Math.hypot(tx, ty) || 1;
      // Rechts-Normale in SVG-Koordinaten (y nach unten: Rechtskurve -> +y bei +x)
      const nx = -ty / tl, ny = tx / tl;
      const tf = (j / pts.length) * n;
      const ti = Math.floor(tf) % n;
      const ph = tf - Math.floor(tf);
      const qA = (genome.q[ti] || 0), qB = (genome.q[(ti + 1) % n] || 0);
      const qVal = evoClamp((qA + (qB - qA) * ph) * (genome.lineGain || 1), -0.95, 0.95);
      const lx = (pCur.x * sc + ox) + nx * qVal * 4.5;
      const ly = (pCur.y * sc + oy) + ny * qVal * 4.5;
      linePts.push(lx.toFixed(1) + ',' + ly.toFixed(1));
    }
    if (linePts.length >= 4) {
      linePts.push(linePts[0]);
      svg += '<polyline fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round" opacity="0.92" points="' + linePts.join(' ') + '"/>';
    }
    // Crash-Markierungen ueber dem Band
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * perTile);
      const b = Math.min(pts.length - 1, Math.ceil((i + 1) * perTile));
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
    svg += '<text x="' + (W / 2) + '" y="' + (H - 3) + '" text-anchor="middle" fill="var(--muted)" font-size="9.5">Blau = bremst \u00b7 Gr\u00fcn/Gelb = mittel \u00b7 Rot = Vollgas \u00b7 wei\u00dfe Linie = Seitenlage \u00b7 Kreis = Abfl\u00fcge</text>';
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
